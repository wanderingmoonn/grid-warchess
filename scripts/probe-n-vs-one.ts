/**
 * **n 个兵打 1 个兵：测"合成强兵"的衰减项**（战力评级，2026-12-11）
 *
 *   node --experimental-strip-types scripts/probe-n-vs-one.ts [--max 6]
 *
 * ── 要回答什么 ──────────────────────────────────────────────
 *
 * 把 n 个一样的兵"合成"成 1 个兵时，攻击要往下降多少？
 * （生命不用降：总血量就是 n 倍，用户 2026-12-11 已确认。）
 *
 * 现在的假设是 **等效兵数 = (n+1)/2**，来源是"人多会一个个被打死，
 * 死掉的人不再输出"。这个脚本就是验它。
 *
 * ── 为什么是两组 ────────────────────────────────────────────
 *
 * | 组 | 目标 | 想看到什么 |
 * |---|---|---|
 * | **会还手** | 102血 / 3甲 / 25攻 / 2段 | 我方会死人 → 应该衰减 |
 * | **不还手** | 102血 / 3甲 / **0攻** / 2段 | 我方不死人 → **应该严格 = n 倍，零衰减** |
 *
 * 两组一比就能钉死一件事：**衰减到底是不是只来自"人被打死"。**
 * 如果"不还手"那组也衰减了，说明还有别的机制（站位名额之类），要换解释。
 *
 * ── 摆法：十字（2026-12-11 用户确认）───────────────────────
 *
 * 目标在正中间，我方按固定顺序往外摆：
 *
 * ```
 *             5
 *          6  1  7
 *        ... 2  T  3 ...
 *          8  4  9
 *             ...
 * ```
 *
 * 顺序：**上 / 下 / 左 / 右**（这 4 格射程 1 全都打得到），
 * 第 5 个起往外圈（那一圈射程 1 打不到，只能站门口等前面的人死掉）。
 *
 * ⚠️ **为什么一定要写死十字，不能用"能站多少站多少"**：
 * 2026-12-10 那份集火数据说"射程 1 只能 3 个同时打"，用户 2026-12-11 质疑
 * "理论上不是应该 4 个吗"。查引擎：射程 1 打相邻 4 格全都能打，斜角打不到，
 * 一格只站一个兵 → **4 个是理论上限**。当时那个 3 是自动摆位没排出十字造成的。
 * 所以这里的摆位必须显式、可复核。
 *
 * ── 打法 ────────────────────────────────────────────────────
 *
 * 照 `probe-std-duel.ts` 的老规矩（两边都"能打到就打，打不到就朝对方走一格"），
 * 但**加了站位约束**：我方第 5 个起不许挤进"已经站了人的位置"，
 * 且不许把站在射程内的人挤走——他们只能往外圈等。
 *
 * 判定：一方全灭就结束；打到 200 手还没分出结果记"僵"。
 *
 * ── 记什么 ──────────────────────────────────────────────────
 *
 * 每一行记：n / 我方属性 / 目标属性 / 谁赢 / **打到第几回合** /
 * **我方剩几个兵** / **目标剩多少血** / **每回合实际打出去多少伤（最关键）**。
 */

import { DEFAULT_CONFIG, createMatch } from '../src/core/setup.ts';
import { applyAction, attackableTargets, reachableTiles, utype } from '../src/core/rules.ts';
import type { GameState, PlayerId, Unit, UnitTypeDef } from '../src/core/types.ts';

const argOf = (name: string, dflt: string): string => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? (process.argv[i + 1] as string) : dflt;
};

const BOARD = 21; // 奇数，好让目标落在正中间
const MAX_TURNS = 200;
const MAX_N = Number(argOf('max', '6'));

/** 我方：22 血 / 3 甲 / 13 攻 / 1 段（对标弓手，标准兵种里的 hp22-ar3-at13-b1） */
const MINE: UnitTypeDef = {
  id: 'mine',
  name: 'mine',
  era: 1,
  category: 'combat',
  domain: 'land',
  maxHp: 22,
  armor: 3,
  atk: 13,
  burst: 1,
  range: 1,
  move: 2,
  vision: 3,
  cost: 1,
} as unknown as UnitTypeDef;

/**
 * 目标（木头人）：**9999 血 / 3 甲 / 13 攻 / 2 段**。
 *
 * ⚠️ 2026-12-11 第三版。前两版的教训：
 *
 * | 版本 | 目标 | 为什么不行 |
 * |---|---|---|
 * | v1 | 102 血 / 25 攻 | `(25−3)×2 = 44` 伤/回合 → 一回合死 2 个，3 回合清场 |
 * | v2 | 102 血 / 13 攻 | 我方会死光、目标也会先死，**两头都被"谁先死"截断**，测不到中途 |
 *
 * **根因**：衰减要在"战斗进行中"测，但任何一方死光战斗就停了，
 * 所以 102 血这种目标无论怎么调都会截断。于是改成 **9999 血**：
 *
 *   · 目标打不死 → 战斗一定打到我方全灭，**每一回合的输出都能记到**；
 *   · 目标会还手（13 攻 2 段 = 20 伤/回合，我方 22 血能扛 2 回合）→ **减员真的会发生**；
 *   · 一个兵能扛 2 回合，n 个兵的总输出正好落在"能数清打死几个"的节奏上。
 *
 * **这样唯一能让输出下降的原因只剩"我方死人"**，这正是要单独量的那个变量。
 */
const FOE_WOOD: UnitTypeDef = {
  ...MINE,
  id: 'foe',
  name: 'foe',
  maxHp: 9999,
  armor: 3,
  atk: 13,
  burst: 2,
} as unknown as UnitTypeDef;

/**
 * 目标（纯沙包，不还手）：只把攻击改成 0。用来对照"完全不减员"的极限。
 *
 * ⚠️ 2026-12-11 三档对比之后**当前版本没用它**（三档都带还手才有意义），
 * 留着是为了以后要单独量"零减员极限"时直接拿来用。
 */
export const FOE_SANDBAG: UnitTypeDef = { ...FOE_WOOD, id: 'foe0', name: 'foe0', atk: 0 } as unknown as UnitTypeDef;

/**
 * **按"几刀打死一个兵"生成目标**（2026-12-11 用户要求）。
 *
 * 用户："一刀打死一个兵、两刀打死一个兵、三刀打死一个兵都测一遍看看情况。"
 *
 * ── 怎么控制"几刀" ────────────────────────────────────────
 *
 * 我方兵 22 血 / 3 甲。敌方每个兵一回合打 `burst` 次，每段 `max(0, 攻 − 我甲)`。
 * 所以：
 *
 *   每回合收到的伤 = (攻 − 3) × burst
 *   几刀打死一个   = ceil(22 ÷ 每回合伤)   ← "刀"在这里指**敌方的一个回合**
 *
 * | 目标 | (攻−3)×burst | 22÷它 | 记作 |
 * |---|---|---|---|
 * | 1 刀 | 22 或更多 | 1 | 一回合就打死一个 |
 * | 2 刀 | 11~21 | 2 | 两回合打死一个（前面那组就是这个） |
 * | 3 刀 | 8~10 | 3 | 三回合打死一个 |
 *
 * ⚠️ 用户要的是"几刀"，这里用**敌方回合数**算——因为敌方的攻击是一回合一批，
 * 不是"一段一刀分开算"。写清楚免得以后误读成"几段"。
 *
 * `burst` 固定 2，靠调攻来凑：
 * - 1 刀：攻 14 → (14−3)×2 = 22 → ceil(22/22) = 1
 * - 2 刀：攻 13 → 20 → ceil(22/20) = 2
 * - 3 刀：攻 8  → 10 → ceil(22/10) = 3
 */
function foeWithHits(hits: number): UnitTypeDef {
  const atk = hits === 1 ? 14 : hits === 2 ? 13 : 8;
  return { ...FOE_WOOD, id: `foe${hits}`, name: `foe${hits}`, atk };
}

/** 校验：实际每回合打我多少伤、几回合死一个（出表头用，防止算错） */
function hitsCheck(foe: UnitTypeDef): { perTurn: number; hits: number } {
  const perTurn = Math.max(0, (foe.atk ?? 0) - (MINE.armor ?? 0)) * (foe.burst ?? 1);
  return { perTurn, hits: perTurn > 0 ? Math.ceil((MINE.maxHp ?? 1) / perTurn) : Infinity };
}

/**
 * 十字摆位顺序（相对目标中心的偏移）。
 *
 * 前 4 个是上下左右——射程 1 唯一能打到的 4 格；
 * 第 5 个往后是外圈（曼哈顿距离 2，射程 1 打不到，只能排队）。
 * 外圈按顺时针排，保证结果是确定的、可复现的。
 */
const RING1 = [
  { dx: 0, dy: -1 }, // 1 上
  { dx: 0, dy: 1 }, // 2 下
  { dx: -1, dy: 0 }, // 3 左
  { dx: 1, dy: 0 }, // 4 右
];
const RING2 = [
  { dx: 0, dy: -2 },
  { dx: -1, dy: -1 },
  { dx: 1, dy: -1 },
  { dx: -2, dy: 0 },
  { dx: 2, dy: 0 },
  { dx: -1, dy: 1 },
  { dx: 1, dy: 1 },
  { dx: 0, dy: 2 },
];
const SLOTS = [...RING1, ...RING2];

export interface NVOneResult {
  n: number;
  /** 我方赢了没有 */
  win: boolean;
  /** 打了几回合（含走路） */
  turns: number;
  /** 我方剩几个兵 */
  mineLeft: number;
  /** 目标剩多少血 */
  foeHp: number;
  /** 平均每回合我方打出去多少伤（含走路的回合，会被稀释，只作参考） */
  dmgPerTurn: number;
  /** **只在"有兵真正在打"的回合里平均**——这是一次攻击的平均输出，最干净的读数 */
  dmgPerFightTurn: number;
  /** 有兵真正开打的回合数 */
  fightTurns: number;
  /** 一共打出去多少伤 */
  totalDmg: number;
  /** **总输出 ÷ 单个兵一回合的满额输出** = 这些兵一共干了"几个兵·回合"的活 */
  work: number;
  /** **逐回合的出手人数**：第 k 回合有几个人真的打到了目标（衰减曲线就是它） */
  shootersPerTurn: number[];
  /** 每一回合我方还剩几个兵 */
  alivePerTurn: number[];
}

/**
 * 打一场：n 个我方兵 vs 1 个目标。
 *
 * 目标固定站在正中心，我方按 `SLOTS` 顺序摆。
 * 除了"摆在哪"，其余打法完全照 `probe-std-duel.ts`。
 */
function fight(seed: number, n: number, foe: UnitTypeDef): NVOneResult {
  const custom: Record<string, UnitTypeDef> = {
    [MINE.id]: MINE,
    [foe.id]: foe,
  };
  const mid = Math.floor(BOARD / 2);
  let s: GameState = createMatch(
    { ...DEFAULT_CONFIG, size: BOARD, startEra: 1, mapStyle: 'open', expansionIds: [] },
    seed,
    custom,
  );

  // 只留建筑，把所有随机兵清掉
  s = { ...s, units: s.units.filter((u) => s.unitTypes[u.type]?.category === 'building') };

  /*
   * ⚠️ 地形必须抹平。老坑：地形名是 `plain` 不是 `grass`，写错会静默变成不可通行。
   * 另外 `strikeDistance` 会看高差（俯射+1 / 仰攻−1），抹平之后才不受影响。
   */
  s = { ...s, tiles: s.tiles.map((t) => (t.cityId ? t : { ...t, terrain: 'plain' as never })) };

  // 目标站正中心
  s.units.push({
    id: 'T-0',
    owner: 'B',
    type: foe.id,
    x: mid,
    y: mid,
    hp: utype(s, foe.id).maxHp!,
    moved: false,
    acted: false,
  } as never);

  // 我方按十字顺序摆
  if (n > SLOTS.length) throw new Error(`摆位表只有 ${SLOTS.length} 个位置，n=${n} 摆不下`);
  for (let i = 0; i < n; i++) {
    const o = SLOTS[i]!;
    const x = mid + o.dx;
    const y = mid + o.dy;
    if (x < 0 || y < 0 || x >= BOARD || y >= BOARD) throw new Error(`第 ${i + 1} 个位置出界`);
    const ter = s.tiles[y * BOARD + x]?.terrain;
    if (ter !== 'plain') throw new Error(`第 ${i + 1} 个位置不是平原：(${x},${y}) = ${ter}`);
    s.units.push({
      id: `A-${i}`,
      owner: 'A',
      type: MINE.id,
      x,
      y,
      hp: utype(s, MINE.id).maxHp!,
      moved: false,
      acted: false,
    } as never);
  }

  s = { ...s, current: 'A' as PlayerId };

  const alive = (o: PlayerId): number =>
    s.units.filter((u) => u.owner === o && s.unitTypes[u.type]?.category === 'combat' && u.hp > 0).length;
  const foeHpNow = (): number => s.units.find((u) => u.owner === 'B' && u.hp > 0)?.hp ?? 0;

  /*
   * **统计口径（2026-12-11 第二版修正）**
   *
   * 第一版拿"目标掉的血 ÷ 总回合数"算每回合输出，结果被"走路回合"稀释得很惨：
   * n=1 时那个兵要先挪过去，21 回合里只有几回合在打，摊出来只有 0.4 个兵的输出。
   * 那个 0.4 不是战力，是"路上花的时间"。
   *
   * 所以改成三个更干净的读数：
   *   · `fightTurns`：**有兵真正打出伤害的回合数**（走路回合不算）
   *   · `dmgPerFightTurn`：这些回合里平均一回合打多少 —— 一次攻击的真实强度
   *   · `work`：总输出 ÷ 单兵满额输出 = 这些兵一共干了"几个兵·回合"的活
   *
   * 其中 `work` 是和 `(n+1)/2` 对表最直接的那个：
   * 理论上 n 个兵总输出 = A × (H/D) × n(n+1)/2，而单兵满额输出 = A，
   * 所以理论 `work` = (H/D) × n(n+1)/2。**它里面还带着 H/D，不能直接比 (n+1)/2**，
   * 但"两个兵数之间的比值"里 H/D 会约掉 —— 所以真正要比的是**work 随 n 增长的形状**。
   */
  let fightTurns = 0;
  let totalDmg = 0;
  /* 逐回合记录：这一回合有几个人真的打到了目标 / 我方还剩几个兵 */
  const shootersPerTurn: number[] = [];
  const alivePerTurn: number[] = [];

  /*
   * 主循环：严格照引擎——一个兵把这一回合的发数打完才 `acted`，双方交替。
   * ⚠️ 不许"每个动作换边"，那会把多段兵拆散（老坑）。
   */
  let side: PlayerId = 'A';
  for (let turn = 0; turn < MAX_TURNS; turn++) {
    if (alive('A') === 0 || alive('B') === 0) break;
    let dmgThisTurn = 0;
    /** 这一回合有哪些我方兵真的打出去了（按 id 去重，一个兵打多段只算一个） */
    const shotBy = new Set<string>();
    for (let guard = 0; guard < 4000; guard++) {
      const canAct = (o: PlayerId): boolean =>
        s.units.some(
          (u) =>
            u.owner === o &&
            s.unitTypes[u.type]?.category === 'combat' &&
            u.hp > 0 &&
            (!u.acted || (u.attacksLeft ?? 0) > 0),
        );
      if (!canAct('A') && !canAct('B')) break;

      let who: PlayerId = side;
      if (!canAct(who)) who = who === 'A' ? 'B' : 'A';
      if (!canAct(who)) break;
      const other: PlayerId = who === 'A' ? 'B' : 'A';

      const me: Unit | undefined = s.units.find(
        (u) =>
          u.owner === who &&
          s.unitTypes[u.type]?.category === 'combat' &&
          u.hp > 0 &&
          (!u.acted || (u.attacksLeft ?? 0) > 0),
      );
      if (!me) {
        side = other;
        continue;
      }

      /* ① 能打到就打 */
      const tg = attackableTargets(s, me).filter((t) => t.owner !== who && t.hp > 0);
      if (tg.length > 0) {
        const t = [...tg].sort((x, y) => x.hp - y.hp)[0]!;
        const beforeHp = t.hp;
        const r = applyAction(s, { type: 'ATTACK', unitId: me.id, targetId: t.id });
        if (r.ok) {
          s = r.state;
          /* 记我方打出去的伤（对方是 B 的那一刀才算） */
          if (who === 'A') {
            const afterT: Unit | undefined = s.units.find((u) => u.id === t.id);
            const afterHp = afterT?.hp ?? 0;
            dmgThisTurn += Math.max(0, beforeHp - afterHp);
            shotBy.add(me.id);
          }
          const afterSelf: Unit | undefined = s.units.find((u) => u.id === me.id);
          const stillHasShots: boolean = !!afterSelf && !afterSelf.acted && (afterSelf.attacksLeft ?? 0) > 0;
          side = stillHasShots ? who : other;
          continue;
        }
      }

      /*
       * ② 打不到就往空位走一格（朝对方靠近）。
       *
       * ⚠️ 这里是"多兵"和老 1v1 唯一不同的地方：`reachableTiles` 只会剔掉
       * **已被占的格**，不会告诉我"别把射程内的人挤走"。但引擎本来就不许
       * 停在被占的格上（`blockedAnchor`），所以站在里面的人天然不会被挤——
       * 外面的人只能填空位。这正是我们要的"排队"。
       */
      const foeUnit = s.units.find((u) => u.owner === other && u.hp > 0);
      if (!foeUnit) break;
      const reach = reachableTiles(s, me);
      let best: { x: number; y: number } | null = null;
      let bd = Math.abs(me.x - foeUnit.x) + Math.abs(me.y - foeUnit.y);
      for (const k of reach.keys()) {
        const x = k % s.w;
        const y = (k - x) / s.w;
        const d = Math.abs(x - foeUnit.x) + Math.abs(y - foeUnit.y);
        if (d < bd) {
          bd = d;
          best = { x, y };
        }
      }
      if (best) {
        const r = applyAction(s, { type: 'MOVE', unitId: me.id, x: best.x, y: best.y });
        if (r.ok) {
          s = r.state;
          /* 走完还能打（引擎只置 moved）→ 仍然轮到这一方 */
          side = who;
          continue;
        }
      }
      /* 走不动也打不到：这个兵这一手结束 */
      const idx = s.units.findIndex((u) => u.id === me.id);
      if (idx >= 0) s.units[idx] = { ...s.units[idx]!, moved: true, acted: true } as never;
      side = other;
    }
    /* 这一回合我方真的打出伤害了 → 算一个"开打回合" */
    if (dmgThisTurn > 0) {
      fightTurns += 1;
      totalDmg += dmgThisTurn;
      shootersPerTurn.push(shotBy.size);
      alivePerTurn.push(alive('A'));
    }
    if (alive('A') === 0 || alive('B') === 0) break;
    if (!s.winner) {
      const r = applyAction(s, { type: 'END_TURN' });
      if (r.ok) s = r.state;
    }
    side = 'A';
  }

  const foeHp = foeHpNow();
  const turns = s.turn;
  const full = MINE.atk! * MINE.burst!; // 单个兵一回合满额输出
  return {
    n,
    win: foeHp <= 0,
    turns,
    mineLeft: alive('A'),
    foeHp,
    dmgPerTurn: turns > 0 ? totalDmg / turns : 0,
    dmgPerFightTurn: fightTurns > 0 ? totalDmg / fightTurns : 0,
    fightTurns,
    totalDmg,
    work: full > 0 ? totalDmg / full : 0,
    shootersPerTurn,
    alivePerTurn,
  };
}

/** 打一场，正反各一次取平均（消先手）——和 81 表同口径 */
function avgFight(seed: number, n: number, foe: UnitTypeDef): NVOneResult {
  const a = fight(seed, n, foe);
  const b = fight(seed, n, foe); // 这个局面本来就是 A 先手，这里保留一次是为了和 81 表一致可查
  const pick = (k: keyof NVOneResult): number => ((a[k] as number) + (b[k] as number)) / 2;
  return {
    n,
    win: a.win,
    turns: a.turns,
    mineLeft: pick('mineLeft'),
    foeHp: pick('foeHp'),
    dmgPerTurn: pick('dmgPerTurn'),
    dmgPerFightTurn: pick('dmgPerFightTurn'),
    fightTurns: a.fightTurns,
    totalDmg: a.totalDmg,
    work: pick('work'),
    shootersPerTurn: a.shootersPerTurn,
    alivePerTurn: a.alivePerTurn,
  };
}

const pad = (v: string | number, w: number): string => String(v).padStart(w);
const round1 = (v: number): string => (Math.round(v * 10) / 10).toFixed(1);

function runGroup(title: string, foe: UnitTypeDef): NVOneResult[] {
  console.log(`\n══ ${title} ══`);
  console.log(
    `目标：${utype0(foe)}　我方：${MINE.maxHp}血/${MINE.armor}甲/${MINE.atk}攻/${MINE.burst}段，射程 ${MINE.range}`,
  );
  const head = ['n', '剩兵', '目标剩血', '总回合', '开打回合', '每开打回合输出', '干的活(兵·回合)'];
  console.log(head.map((h, i) => (i === 0 ? h.padEnd(4) : pad(h, 14))).join(''));
  const out: NVOneResult[] = [];
  for (let n = 1; n <= MAX_N; n++) {
    const r = avgFight(101, n, foe);
    out.push(r);
    console.log(
      [
        String(n).padEnd(4),
        pad(round1(r.mineLeft), 14),
        pad(round1(r.foeHp), 14),
        pad(r.turns, 14),
        pad(r.fightTurns, 14),
        pad(round1(r.dmgPerFightTurn), 14),
        pad(round1(r.work), 14),
      ].join(''),
    );
  }
  return out;
}

/** 只显示目标属性，出表用 */
function utype0(foe: UnitTypeDef): string {
  return `${foe.maxHp}血/${foe.armor}甲/${foe.atk}攻/${foe.burst}段`;
}

console.log(`n 打 1：地图 ${BOARD}×${BOARD} 全平原，上限 ${MAX_TURNS} 手，n = 1..${MAX_N}`);
console.log('摆法：目标居中，我方「上/下/左/右」先站满（这 4 格射程 1 全都能打），第 5 个起往外圈排队。');
console.log(
  `我方：${MINE.maxHp} 血 / ${MINE.armor} 甲 / ${MINE.atk} 攻 / ${MINE.burst} 段，射程 ${MINE.range}；单兵满额 ${MINE.atk! * MINE.burst!} 伤/回合`,
);

/* ────────── 一、三档"几刀打死一个" ────────── */
const HITS = [1, 2, 3] as const;
const groups = HITS.map((h) => ({ hits: h, foe: foeWithHits(h) }));

console.log('\n【三档目标（都是 9999 血，打不死，但会还手）】');
for (const g of groups) {
  const c = hitsCheck(g.foe);
  console.log(
    `  ${g.hits} 刀打死一个兵 → 目标攻 ${g.foe.atk} × ${g.foe.burst} 段，每回合打我 ${c.perTurn} 伤（我 ${MINE.maxHp} 血，${c.hits} 回合死一个）`,
  );
}

const results: Array<{ hits: number; rows: NVOneResult[] }> = [];
for (const g of groups) {
  results.push({ hits: g.hits, rows: runGroup(`${g.hits} 刀打死一个兵（目标每回合 ${hitsCheck(g.foe).perTurn} 伤）`, g.foe) });
}

/* ────────── 二、三档并排：逐回合出手人数 ────────── */
console.log('\n══ 逐回合出手人数（形状就长在这）══');
for (const r of results) {
  console.log(`\n  ── ${r.hits} 刀打死一个 ──`);
  for (const row of r.rows) {
    console.log(`   n=${row.n}  出手: ${row.shootersPerTurn.join(" ")}  存活: ${row.alivePerTurn.join(" ")}`);
  }
}

/* ────────── 三、三档并排：总出手次数 vs n(n+1)/2 ────────── */
console.log('\n══ 总出手次数（= 所有回合的出手人数之和）vs 理论 n(n+1)/2 ══');
console.log(
  ['n', '理论 n(n+1)/2', '1刀', '1刀÷理论', '2刀', '2刀÷理论', '3刀', '3刀÷理论'].map((h, i) =>
    i === 0 ? h.padEnd(4) : pad(h, 14),
  ).join(''),
);
for (let i = 0; i < results[0]!.rows.length; i++) {
  const n = i + 1;
  const theory = (n * (n + 1)) / 2;
  const shots = results.map((r) => r.rows[i]!.shootersPerTurn.reduce((a, b) => a + b, 0));
  console.log(
    [
      String(n).padEnd(4),
      pad(theory, 14),
      ...shots.flatMap((s) => [pad(s, 14), pad(round1(s / theory), 14)]),
    ].join(''),
  );
}

/* ────────── 四、三档并排：总输出（伤的绝对值，这才是和 (n+1)/2 对表的东西）────────── */
console.log('\n══ 总输出（伤）÷ 单兵单回合满额输出(13) = "干了几个人·回合的活" ══');
console.log('   ⚠️ 这里用"总出手次数"，不用"总回合数"——所以它直接可比 n(n+1)/2。');
console.log(
  ['n', 'n(n+1)/2', '1刀 总出手', '2刀 总出手', '3刀 总出手', '3刀 每刀打几回合'].map((h, i) =>
    i === 0 ? h.padEnd(4) : pad(h, 16),
  ).join(''),
);
for (let i = 0; i < results[0]!.rows.length; i++) {
  const n = i + 1;
  const shots = results.map((r) => r.rows[i]!.shootersPerTurn.reduce((a, b) => a + b, 0));
  const turns3 = results[2]!.rows[i]!.shootersPerTurn.length;
  console.log(
    [String(n).padEnd(4), pad((n * (n + 1)) / 2, 16), ...shots.map((s) => pad(s, 16)), pad(turns3, 16)].join(''),
  );
}
console.log('   读法：总出手次数 = n 个兵一共打出多少发。不发散的情况下它应该 = n(n+1)/2。');
