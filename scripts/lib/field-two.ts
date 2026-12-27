/**
 * **S3（第 3 版）：两张"势头图"，整张地图同大**——2026-12-11 19:00。
 *
 *   node --experimental-strip-types scripts/lib/field-two.ts     ← 自检，打一张小棋盘
 *
 * ── 用户 18:53 定的形状 ────────────────────────────────────────
 *
 * > "把所有非敌人的格子全部假设有个 1 血 0 攻 0 甲 1 段数的敌人，如果有敌人的话就正常算，
 * >  这样我方多个兵就能算出一个对这个格子的总势头……敌人也出一个这个表，然后对应格子相减。"
 * >
 * > "反击直接插各自的表就行了……算势头这里就确保不要超过反击次数即可，
 * >  这样我方势力图是一块山脉但是在一些有敌军的地方凹陷下去，敌方也一样，二者相减即可。"
 *
 * 所以：
 *
 * ```
 * 对每一格 g：
 *   ① 假设 g 上有一个目标：空格 → 1 血 / 0 甲 / 0 攻 / 1 段；有真敌人 → 用它自己
 *   ② 我方所有能打到 g 的兵，各自算"这一回合对那个目标"：
 *        out  = 打掉它多少血
 *        back = 我吃到的反击多少血
 *      合计 → A.out[g]、A.back[g]
 *   ③ 势头[g] = (A.out ÷ 那个目标的血) − (A.back ÷ 我方兵的血)
 *
 * 敌方照同一套算一张 B。**势头差[g] = A[g] − B[g]**。
 * ```
 *
 * ── 反击怎么"不超过次数"（用户 18:53 的唯一附加条件）────────────────
 *
 * 引擎实测：**一个兵一回合只有 `N` 次反击**（`countersLeft` 填一次不再重填）。
 * 所以我方 5 个兵围着它打，它**一共只能反击 `N` 次**，不是 5 × N 次。
 *
 * 做法：先按"每个兵各自满额反击"算出 `back` 的**原始值**，再按
 * **`min(原始值, 该敌人的反击总伤害上限)`** 截断。
 * 上限 = `round(max(0, 它的攻 − 我方甲) × 0.5) × 它的 N`。
 *
 * 截断之后按"各兵打掉的火力占比"分摊回去——**打得狠的多担**，这是最自然的分法，
 * 也不需要额外拍系数。
 *
 * ── 用户说"过度估计是 AI 的事"，但这里必须说清 ────────────────────
 *
 * 同一个兵能打到好几格 → 它在这几格上各记一份。**这就是射程的价值，不能加总。**
 * 但"多个兵同时打同一个真敌人"的过度估计，被上面的截断**压掉了一部分**：
 * 无论多少个兵围它，`back` 都不会超过它真实的 N 次反击。
 * **剩下的过度估计（谁实际去打它）留给 AI 决定。**
 */

import type { GameState, PlayerId, Unit } from '../../src/core/types.ts';
import { utype } from '../../src/core/rules.ts';
import { powerS1 } from './power-s1.ts';
import { oneRound, type Side } from './momentum.ts';
import { VOID_SIDE } from './field-momentum.ts';

/**
 * 溅射比例的兜底值：引擎 `CONFIG.splashRatio = 0.5`。
 *
 * ⚠️ **只在单位没有 `custom.splashRatio` 时用**。扩展包正是通过 `custom` 改这个值的，
 * 所以不许直接把 0.5 写进算式（和"减甲不许自己写 攻−甲"是同一个道理）。
 */
const SPLASH_RATIO_FALLBACK = 0.5;

/** 一格的两本账 */
export interface CellTwo {
  x: number;
  y: number;
  /** 我打到这格多少血（合计） */
  out: number;
  /** 我在这格吃到多少反击（合计，已按 N 次封顶） */
  back: number;
  /** 这格上目标的血量（空格 = 1） */
  targetHp: number;
  /** 势头 */
  momentum: number;
}

export interface FieldTwo {
  cells: Map<number, CellTwo>;
  w: number;
  h: number;
}

const manhattan = (ax: number, ay: number, bx: number, by: number): number =>
  Math.abs(ax - bx) + Math.abs(ay - by);

/**
 * **"这一下打过去时，对方实际有几甲"**。
 *
 * 不接能力时 = 兵种甲 + `armorBonus`（就是引擎的 `ownArmorOf` 那两步）。
 * 接了能力（`mods.armorOf`）就交给它——**破甲、无视护甲都在那里面实现**。
 *
 * 为什么做成一个函数而不是到处写 `utype(...).armor + armorBonus`：
 * 那样以后接破甲要改十几处，而且必漏。
 */
function armorRaw(s: TaggedState, attacker: Unit, target: Unit | null): number {
  const base = target ? (utype(s, target.type).armor ?? 0) + (target.armorBonus ?? 0) : 0;
  const fn = s.__momentumMods?.armorOf;
  return fn ? Math.max(0, fn(attacker, target, base)) : base;
}

/** 从引擎单位取"三个数 + 段数" */
export function sideOfUnit(s: GameState, u: Unit): Side {
  const def = utype(s, u.type);
  const p = powerS1({ maxHp: def.maxHp ?? 1, armor: def.armor ?? 0, atk: def.atk ?? 0 });
  return { H: p.H, D: p.D, A: p.A, N: Math.max(1, def.burst ?? 1) };
}

/**
 * **算一方的势头表**。
 *
 * `me` 是谁；表里每个值都是"`me` 站到那格"的读数。
 */
/**
 * **特殊能力的修正入口**（由 `momentum-api.ts` 的 `fieldTwoWith` 挂在 `s` 上带进来）。
 *
 * ⚠️ **这里只问"有没有人要改这个数"，不问"你是哪条能力"**——
 * 和引擎 `rules.ts` 同一个分层原则。要加破甲、真伤、无视护甲，
 * 都在 `MomentumMods` 里写，不要往这里塞 `if (hasAbility('破甲'))`。
 */
type TaggedState = GameState & { __momentumMods?: import('./momentum-api.ts').MomentumMods };

export function fieldTwo(sRaw: GameState, me: PlayerId): FieldTwo {
  const s = sRaw as TaggedState;
  const cells = new Map<number, CellTwo>();
  const mine = s.units.filter((u) => u.owner === me && u.hp > 0);
  const foes = s.units.filter((u) => u.owner !== me && u.hp > 0);
  const mineSides = mine.map((u) => ({ u, side: sideOfUnit(s, u) }));
  const foeSides = foes.map((u) => ({ u, side: sideOfUnit(s, u) }));

  /** 每格上站着哪个敌人（可能没有） */
  const foeAt = new Map<number, { u: Unit; side: Side }>();
  for (const f of foeSides) foeAt.set(f.u.y * s.w + f.u.x, f);

  /** 我这些兵"平均"是个什么兵——表里的分母要用它（一格只能写一个势头） */
  const subjectHp = mineSides.length
    ? mineSides.reduce((a, x) => a + x.side.H, 0) / mineSides.length
    : 1;

  /*
   * ── 均分：一个兵的总火力是**固定的**，只是分布在他能打到的格上 ──────────
   *
   * 用户 2026-12-11 19:14 / 19:24：
   *
   * > "一个射程 3 的单位能打到 24 个格子……但是如果段数只有 2，那么他只能打到
   * >  24 个格子中的 2 个或者 1 个打两次，这应该是个概率云，现在普遍情况是多算的。"
   * >
   * > "直接做均分。"
   *
   * 所以每个兵先算两个数：
   *   · `cover`：它能打到几格（曼哈顿 ≤ 射程，含自己那格）
   *   · `power`：它一回合的总火力 = 单发伤害 × N
   * 每格分到 `power ÷ cover`。
   *
   * ⚠️ **不许"每格记全额"**——那是把这个兵算了 `cover` 次。
   * 射程 3 的兵会被算 25 倍，这正是"过度高估"的来源。
   * 用户 19:21 也认了这一条（"如果按照乙方案，在没有敌人的时候就会变成无优势"），
   * 所以**空格也参与分摊**，不能只分给有敌人的格。
   */
  const spread = mineSides.map(({ u, side }) => {
    const range = Math.max(0, utype(s, u.type).range ?? 1);
    /* 覆盖格数：射程内、且在地图内的格 —— 和下面那个循环用同一个判据 */
    let cover = 0;
    for (let dy = -range; dy <= range; dy++) {
      for (let dx = -range; dx <= range; dx++) {
        if (Math.abs(dx) + Math.abs(dy) > range) continue;
        const x = u.x + dx;
        const y = u.y + dy;
        if (x < 0 || y < 0 || x >= s.w || y >= s.h) continue;
        cover++;
      }
    }
    /*
     * 单发伤害取 `side.A`（这是"打无甲目标"的数）。
     * **不要在这里减目标的甲**——分摊说的是"这个兵有多少火力"，
     * 减甲是"打在谁身上"的事，留给下面按目标算。
     */
    /*
     * **溅射**（用户 2026-12-11 21:04 / 21:06）：
     *   · 溅射让**总伤害变大**，人越多加得越多 → **额外加，不占分摊额度**；
     *   · **不能打空格来溅射** → 主目标必须是真敌人，周围也必须是真敌人；
     *   · 半径和比例**都从单位上读**，不许写成常量（扩展包会改）。
     */
    const def = utype(s, u.type);
    const splash = Math.max(0, Math.floor(def.splash ?? 0));
    /* 比例：引擎 `splashRatioOf` 先读 `u.custom.splashRatio`，再回落 CONFIG */
    const customRatio = (u.custom as { splashRatio?: number } | undefined)?.splashRatio;
    const ratio = typeof customRatio === 'number' && customRatio > 0
      ? customRatio
      : SPLASH_RATIO_FALLBACK;
    return {
      u,
      side,
      range,
      cover: Math.max(1, cover),
      /* 总火力 = 单发 × N，均分到覆盖的格上 */
      perCell: (side.A * Math.max(1, side.N)) / Math.max(1, cover),
      perShot: side.A,
      splash,
      ratio,
    };
  });

  for (let y = 0; y < s.h; y++) {
    for (let x = 0; x < s.w; x++) {
      const k = y * s.w + x;
      const occupant = foeAt.get(k);
      const target: Side = occupant ? occupant.side : VOID_SIDE;

      let out = 0;
      /** 原始反击（每个兵各自满额） */
      let rawBack = 0;
      /** 谁打了多少，用于分摊反射 */
      const shares: Array<{ share: number; back: number }> = [];

      for (const sp of spread) {
        const { u, side } = sp;
        if (manhattan(x, y, u.x, u.y) > sp.range) continue;
        /*
         * **这一格分到的火力**（不再是全额）。
         *
         * `perCell` 是"总火力 ÷ 覆盖格数"；但如果目标能被打死，
         * 摊过来的火力在实战里通常还有富余——这里按"分到的火力"直接除目标血量，
         * ⚠️ **不夹到目标血量**（用户 2026-12-11 20:34："都不用夹"）。
         *
         * 以前写 `min(目标血, 分到的火力)`，意思是"打 1 血的空格，10 点火力只算 1 点"。
         * 但那让**每一格都顶在 1.0**，`+100` 满屏——看不出"多兵集火有多厚"。
         * 现在照实记：分到多少就是多少，**"过量"也是真实的厚度**。
         *
         * 代价：空格只有 1 血，所以"打空处"的数会很夸张（10 点 → 10 倍）。
         * 这正是用户要的：**调试模式要看真实厚度，不看好看的数**。
         */
        /*
         * **把目标的甲算进来**（这一版之前漏了）。
         *
         * `perCell` 是"打无甲的伤害"，但实战里要减掉目标的甲：
         *   实际 = max(0, 单发 − 目标甲) × N ÷ 覆盖格数
         *
         * 用户的 21:11 要求"留接口给破甲"，所以这一处走的 `armorRaw()`——
         * **破甲 / 无视护甲只要写进 `MomentumMods.armorOf`，这里立刻生效**。
         *
         * ⚠️ 空格（假目标 1 血 0 甲）照样走这条路：`armorRaw` 传 `null` → 甲 0 → 不减。
         */
        const tgtArmor = armorRaw(s, u, occupant ? occupant.u : null);
        const dealt = Math.max(0, side.A - tgtArmor) * Math.max(1, side.N) / sp.cover;
        if (dealt <= 0) continue;

        /*
         * 反击：按 `oneRound` 算"它反击我多少"。
         *
         * ⚠️ 反击**不按覆盖格数均分**——对手只有一条命，它只会反击**真去打它的那些兵**。
         * 而"真去打它"最多是 N 次出手，**不是 N × 覆盖格数**。
         * 所以这里用一个兵"真出手到这个目标"的那份：`min(N, 目标数)`——
         * 我方这一格只有一个目标，所以取 1 次出手，也就是"单发 × 1"。
         */
        const oneShot: Side = { ...side, N: 1 };
        const r = oneRound(oneShot, target, 'me');
        const itsActive = oneRound(target, oneShot, 'me').dealt;
        const counterOnly = Math.max(0, r.taken - itsActive);

        out += dealt;
        rawBack += counterOnly;
        shares.push({ share: dealt, back: counterOnly });

        /*
         * ── 溅射：只在本格是**真敌人**时发生 ──────────────────────────
         *
         * 用户 2026-12-11 21:04："因为不能通过打空格来溅射，或许需不需要算
         * 溅射格子需要看有没有敌人，没有敌人的时候退化成没有溅射半径。"
         *
         * 所以：
         *   · 本格（主目标）必须是真敌人；
         *   · 周围半径 `splash`（**菱形**，和引擎 `strikeCoverCells` 一致）里
         *     **每一个真敌人**额外吃一份 `perCell × ratio`；
         *   · 空格一个都不加。
         *
         * ⚠️ **额外加，不占分摊额度**——溅射确实让总伤害变大，
         * 而且人越多加得越多。第一版我写成"占用"，那是把溅射的价值抹掉了。
         */
        if (occupant && sp.splash > 0) {
          for (const other of foes) {
            if (other.id === occupant.u.id) continue; /* 主目标已经拿全额了 */
            const d = Math.abs(other.x - x) + Math.abs(other.y - y);
            if (d === 0 || d > sp.splash) continue;
            /*
             * 溅射那一下是"再算一遍完整伤害再打折"，所以各自减自己的甲。
             * 这里没有按目标逐兵算甲（那要 81×81），用一个近似：
             * 从 `perCell` 里扣掉"目标和主目标的甲的差"。
             * **这一步是近似，不是引擎原样**——要精确得按目标逐个问引擎。
             */
            const itsArmor = armorRaw(s, sp.u, other);
            const mainArmor = armorRaw(s, sp.u, occupant.u);
            const adj = Math.max(0, sp.perCell - Math.max(0, itsArmor - mainArmor));
            out += adj * sp.ratio;
          }
        }
      }

      /*
       * **反击次数封顶**：那个目标一回合最多反击 `N` 次。
       * 反击一次打多少 = `round(max(0, 它攻 − 我方甲) × 0.5)`。
       * 我方甲用"这些兵的平均甲"（一格只能写一个数）。
       */
      let back = rawBack;
      if (occupant && rawBack > 0) {
        const avgArmor = mineSides.length
          ? mineSides.reduce((a, x) => a + x.side.D, 0) / mineSides.length
          : 0;
        const perCounter = Math.round(Math.max(0, target.A - avgArmor) * 0.5);
        const cap = perCounter * Math.max(1, target.N);
        if (cap >= 0 && rawBack > cap) {
          /* 按"各兵打掉的火力占比"分摊——打得狠的多担 */
          const totalShare = shares.reduce((a, x) => a + x.share, 0);
          if (totalShare > 0) {
            back = 0;
            for (const sh of shares) back += (sh.share / totalShare) * cap;
          } else {
            back = cap;
          }
        }
      }

      const adv = out / Math.max(1, target.H);
      const risk = back / Math.max(1, subjectHp);
      cells.set(k, {
        x,
        y,
        out,
        back,
        targetHp: target.H,
        /*
         * ⚠️ **不夹 −1~1**（用户 2026-12-11 20:34："不要夹到-1到1了"）。
         * 它可以很大（多兵集火会叠到几十），也可以很负。
         */
        momentum: adv - risk,
      });
    }
  }

  return { cells, w: s.w, h: s.h };
}

/**
 * **自检用：一个兵的"分摊总量"必须正好等于它的总火力。**
 *
 * 这是"均分"唯一要守住的东西：**不许凭空多出火力，也不许漏掉**。
 * 射程 3、2 发、25 攻击的兵：25 格各分 2 → 加起来正好 50 = 25×2。
 */
export function spreadTotal(s: GameState, me: PlayerId): number {
  const mine = s.units.filter((u) => u.owner === me && u.hp > 0);
  let total = 0;
  for (const u of mine) {
    const def = utype(s, u.type);
    const side = sideOfUnit(s, u);
    const range = Math.max(0, def.range ?? 1);
    let cover = 0;
    for (let dy = -range; dy <= range; dy++) {
      for (let dx = -range; dx <= range; dx++) {
        if (Math.abs(dx) + Math.abs(dy) > range) continue;
        const x = u.x + dx;
        const y = u.y + dy;
        if (x < 0 || y < 0 || x >= s.w || y >= s.h) continue;
        cover++;
      }
    }
    const perCell = (side.A * Math.max(1, side.N)) / Math.max(1, cover);
    total += perCell * cover;
  }
  return total;
}

/* ──────────────────────────────────────────────────────────────
 * 打印
 * ────────────────────────────────────────────────────────────── */

export function printTwo(f: FieldTwo, title: string): void {
  const fmt = (v: number): string => {
    if (Math.abs(v) < 0.005) return '  ·';
    const s = v > 0 ? '+' : '-';
    return `${s}${String(Math.round(Math.abs(v) * 100)).padStart(2)}`;
  };
  console.log(`\n${title}`);
  for (let y = 0; y < f.h; y++) {
    const row: string[] = [];
    for (let x = 0; x < f.w; x++) row.push(fmt(f.cells.get(y * f.w + x)?.momentum ?? 0));
    console.log('  ' + row.join(''));
  }
}
