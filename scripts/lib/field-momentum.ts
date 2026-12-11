/**
 * **S3（接上势头）：站在这格上，这一回合占多少便宜**——2026-12-11 17:00。
 *
 *   node --experimental-strip-types scripts/lib/field-momentum.ts     ← 自检，打一张小棋盘
 *
 * ── 这一版把两样东西接起来 ────────────────────────────────────
 *
 * 用户 16:43：**"这个'站 g 上'的思路对，应该把二者结合一下，
 * 结合我们现在这个带穿透率闸门的 A，来做 S3。"**
 *
 * | 原来 | 现在 |
 * |---|---|
 * | S3 记"火力"（攻 − 甲 × 次数，不算反击） | **S3 记"这一回合掉多少血"（`momentum.ts` 的 `oneRound`，含反击）** |
 * | 势头全是加法（投送 − 承受） | **势头 = 两个比例相减**：`打掉它的比例 − 我掉的比例` |
 *
 * ── 三本账（"站 g 上"的核心）──────────────────────────────────
 *
 * 对**每一格 g**，问三件事：
 *
 * ```
 * ① 我站 g 上能打到谁：这一回合对每个够得着的敌人各能打掉多少
 * ② 我站 g 上会挨谁：这一回合会被谁打掉多少（含它们的反击）
 * ③ 势头[g] = (① 里最好的那个 ÷ 它的血) − (② 合计 ÷ 我的血)
 * ```
 *
 * **为什么 ① 取"最好的那个"而不是"全部加起来"**：一个兵一回合的攻击次数 `N` 是
 * **一份预算**（用户 15:44），只能集中打一个，或者分散打几个——所以取**上限**。
 * （用户 14:24：偏乐观是战斗风格，以后调。）
 *
 * **为什么 ② 要合计而不是取一个**：挨打没有"预算"这回事，**能打到我的都会打**。
 *
 * ── 空格（0 攻 / 0 甲 / 1 血，用户 16:05 定）────────────────────
 *
 * ```
 * 空格的人：攻 0 → 打不动我（我掉 0）
 * 我打空格：它只有 1 血 → 我一回合就能清掉 → 单兵那一层势头是满的
 * ```
 *
 * 但**在格子上，"打不到人"应该是 0，不是 +1**：
 * 一格如果既打不到敌人、也不挨打，那这一格**什么都没发生**——
 * 那是"这里没仗打"，不是"这里很占优"。**站在那儿不会让我赢。**
 *
 * ── 和 `field-s3.ts` 的关系 ─────────────────────────────────────
 *
 * `field-s3.ts` 是上一版（记火力，不含反击），验收 17 项还在。
 * 这一版**不删它**，两者并存一段时间，对比看差异。
 *
 * ── 还没做的 ──────────────────────────────────────────────────
 *
 * 1. **视野**（S3-d，用户说还没想好）；
 * 2. **移动力**（S4）；
 * 3. **多兵围攻同一个目标时的反击额度**——现在每个兵各自按 1v1 算，
 *    真实情况是"被围攻的那个兵一回合只有 N 次反击，要分给所有打它的人"。
 *    **这一条会影响结果，但先不做**（S3-e）。
 */

import type { GameState, PlayerId, Unit } from '../../src/core/types.ts';
import { utype } from '../../src/core/rules.ts';
import { powerS1 } from './power-s1.ts';
import { oneRound, type Side } from './momentum.ts';

/** 空格的样子（用户 2026-12-11 16:05 定） */
export const VOID_SIDE: Side = { H: 1, D: 0, A: 0, N: 1 };

/** 一格上的读数 */
export interface CellMomentum {
  x: number;
  y: number;
  /** 我站这格，这一回合能打掉某个敌人的最大值（血） */
  bestDealt: number;
  /** 那个最大值是打谁打出来的（调试用，空格是 `null`） */
  bestTarget: string | null;
  /** 我站这格，这一回合会被打掉多少（血，含它们的反击） */
  taken: number;
  /** 势头 = (bestDealt ÷ 它的血) − (taken ÷ 我的血) */
  momentum: number;
}

export interface FieldMomentum {
  cells: Map<number, CellMomentum>;
  w: number;
  h: number;
}

/** 从一个引擎单位取"三个数 + 段数" */
export function sideOf(s: GameState, u: Unit): Side {
  const def = utype(s, u.type);
  const p = powerS1({ maxHp: def.maxHp ?? 1, armor: def.armor ?? 0, atk: def.atk ?? 0 });
  return { H: p.H, D: p.D, A: p.A, N: Math.max(1, def.burst ?? 1) };
}

const manhattan = (ax: number, ay: number, bx: number, by: number): number =>
  Math.abs(ax - bx) + Math.abs(ay - by);

/**
 * **算"我站在每一格上"的势头**。
 *
 * `me` 是"我"这个玩家；`subject` 是"哪一类兵在问"（用它的三个数）。
 * 现在只支持"同一个兵种"，因为真实局面里每个兵的血可能不一样，
 * 那要按单位算（下一版）。这一版先用兵种的平均值。
 */
export function fieldMomentum(s: GameState, me: PlayerId, subject: Side): FieldMomentum {
  const cells = new Map<number, CellMomentum>();
  const ally = s.units.filter((u) => u.owner === me && u.hp > 0);
  const foes = s.units.filter((u) => u.owner !== me && u.hp > 0);

  const foeSides = foes.map((f) => ({ u: f, side: sideOf(s, f) }));

  for (let y = 0; y < s.h; y++) {
    for (let x = 0; x < s.w; x++) {
      /* ① 我站 (x,y) 能打到谁 */
      let bestDealt = 0;
      let bestTarget: string | null = null;
      let bestFoeH = 1;
      for (const { u, side } of foeSides) {
        const range = Math.max(0, utype(s, u.type).range ?? 1);
        if (manhattan(x, y, u.x, u.y) > range) continue;
        const r = oneRound(subject, side, 'me');
        if (r.dealt > bestDealt) {
          bestDealt = r.dealt;
          bestTarget = u.id;
          bestFoeH = Math.max(1, side.H);
        }
      }

      /*
       * ② 我站 (x,y) 会挨谁 —— 能打到这格的敌人都算。
       *
       * ⚠️ **用 `oneRound(side, subject, 'me')` 的 `dealt`**（"它打我，它打掉多少"），
       * 不能用 `oneRound(subject, side, 'me').taken`——后者含"我打它时吃到的反击"，
       * 而那一部分**只有在 ① 里我真的选择打它时才发生**。两处都算会重复。
       */
      let taken = 0;
      for (const { u, side } of foeSides) {
        const range = Math.max(0, utype(s, u.type).range ?? 1);
        if (manhattan(x, y, u.x, u.y) > range) continue;
        const r = oneRound(side, subject, 'me');
        taken += r.dealt;
      }

      /*
       * ③ 势头：两个比例相减。
       *   · 打得到人 → `bestDealt ÷ 它的血`
       *   · **打不到人 → 两边都是 0**
       *
       * ⚠️ "打不到人"原来是"当它对着空格算一个 +1"，**那是错的**：
       * 空格的意思不是"白送 100%"，是"我这一格既打不到人、也不挨打"——
       * 一个什么都没发生的格子，势头就该是 0。实测那一版整张图全是 +100%。
       */
      let adv: number;
      if (bestTarget) {
        adv = bestDealt / bestFoeH;
      } else {
        adv = 0;
      }
      const risk = taken / Math.max(1, subject.H);
      /*
       * ⚠️ **不夹 −1~1**（用户 2026-12-11 20:34 / 21:48）。和 `field-two.ts` 同一口径：
       * 多兵集火、分母小的时候它本来就该大于 1；夹平会抹掉"被两倍火力压着"这件事。
       */
      const momentum = adv - risk;
      cells.set(y * s.w + x, { x, y, bestDealt, bestTarget, taken, momentum });
    }
  }

  void ally;
  return { cells, w: s.w, h: s.h };
}

/* ──────────────────────────────────────────────────────────────
 * 打印
 * ────────────────────────────────────────────────────────────── */

export function printMomentum(f: FieldMomentum, title: string): void {
  const fmt = (v: number): string => {
    if (v === 0) return '   ·';
    const s = v > 0 ? '+' : '-';
    const pct = Math.round(Math.abs(v) * 100);
    return `${s}${String(pct).padStart(2)}%`;
  };
  console.log(`\n${title}（投送 − 承受，百分点）`);
  for (let y = 0; y < f.h; y++) {
    const row: string[] = [];
    for (let x = 0; x < f.w; x++) row.push(fmt(f.cells.get(y * f.w + x)?.momentum ?? 0));
    console.log('  ' + row.join(''));
  }
}
