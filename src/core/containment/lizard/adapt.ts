/**
 * 不灭孽蜥 · 「无限适应」（2026-12-17）。
 *
 * 数值全部**永久成长、无上限**，存 `unit.custom['lizard:adapt']`：
 *   { hpMul, armorMul, atkMul, movePlus, rangePlus, visionPlus, attacksPlus, splashPlus,
 *     resist: { [attackerType]: 0..4 } }   ← resist 4 次 = 完全免疫
 *
 * 九条触发（作者口径）：
 *   1 死亡 → 血量翻倍、原地复活（无限次、成长保留）—— l1 的 revive 里做
 *   2 单次受伤损失血量 > 当前护甲 → 护甲翻倍
 *   3 自己单次攻击不造成伤害 → 攻击翻倍
 *   4 被 移动力 ≥ 自己 的单位攻击 → 移动力 +1（比来源当前数值）
 *   5 被 射程 ≥ 自己 的单位攻击 → 射程 +1
 *   6 被 视野外 的攻击 → 视野 +1
 *   7 单次攻击没杀死单位 → 下回合攻击次数 +1
 *   8 视野内可攻击单位数 > n² → 溅射半径 +1（n = 当前溅射半径 + 1，上限 n；
 *     用户改口径：原为「射程内可攻击单位数 ≥ ceil(射程面积/4)」）
 *   9 每次被攻击导致坏血 → 对来源兵种伤害抗性 +25%，4 次完全免疫
 *   另（2026-12-18 用户新增，不是成长条目）：每回合初，射程 > 视野时，视野提到射程 + 1
 */
import type { GameState, Unit } from '../../types.ts';
import { LIZARD_ADAPT } from './data.ts';

/** custom 键 */
export const ADAPT_KEY = 'lizard:adapt';

export interface LizardAdapt {
  hpMul: number;
  armorMul: number;
  atkMul: number;
  movePlus: number;
  rangePlus: number;
  visionPlus: number;
  attacksPlus: number;
  splashPlus: number;
  /** 对来源兵种的抗性次数（0..4；4=完全免疫） */
  resist: Record<string, number>;
}

export function adaptOf(u: Unit): LizardAdapt {
  const a = (u.custom as Record<string, unknown> | undefined)?.[ADAPT_KEY] as LizardAdapt | undefined;
  if (a && typeof a === 'object') {
    return {
      hpMul: a.hpMul ?? 1,
      armorMul: a.armorMul ?? 1,
      atkMul: a.atkMul ?? 1,
      movePlus: a.movePlus ?? 0,
      rangePlus: a.rangePlus ?? 0,
      visionPlus: a.visionPlus ?? 0,
      attacksPlus: a.attacksPlus ?? 0,
      splashPlus: a.splashPlus ?? 0,
      resist: a.resist ?? {},
    };
  }
  return { hpMul: 1, armorMul: 1, atkMul: 1, movePlus: 0, rangePlus: 0, visionPlus: 0, attacksPlus: 0, splashPlus: 0, resist: {} };
}

export function setAdapt(u: Unit, a: LizardAdapt): void {
  u.custom = { ...(u.custom ?? {}), [ADAPT_KEY]: a };
}

/** 这个单位是不是「不灭孽蜥」（挂了 `lizard-adapt` 能力） */
export function isLizard(s: GameState, u: Pick<Unit, 'type'>): boolean {
  return s.unitTypes[u.type]?.abilities?.includes(LIZARD_ADAPT) === true;
}

/** 射程覆盖的格子数：|dx|+|dy| ≤ range 的格数（曼哈顿，和 inVisionRange 同口径）。 */
export function rangeAreaOf(range: number): number {
  const r = Math.max(0, Math.floor(range));
  if (r === 0) return 1;
  return 1 + 2 * r * (r + 1);
}

/**
 * 第 8 条：视野内可攻击目标数量一旦**大于 n²**，就把溅射半径
 * 增加到 n（n 是目标半径）。
 *
 * n 取「当前溅射半径 + 1」——现有溅射是 s 时只往上长到 n = s + 1：
 *   · 溅射 0（初始）→ 需要视野内可攻击目标 > 1² = 1（即 ≥ 2 个）才长到 1；
 *   · 溅射 1 → 需要 > 2² = 4（即 ≥ 5 个）才长到 2；
 *   · 依次类推。
 * 返回「要长到哪个 n」；没到阈值返回 null。
 */
export function splashUpgradeN(splashNow: number, targetCount: number): number | null {
  const n = Math.max(0, Math.floor(splashNow)) + 1;
  return targetCount > n * n ? n : null;
}

/* ══════════════════════════════════════════════════════════════════
 * 九条触发（都在这里，钩子里调）
 * ══════════════════════════════════════════════════════════════════ */

/** 第 2 条：单次受伤损失血量 > 当前护甲 → 护甲翻倍。 */
export function onDamagedLoseOverArmor(s: GameState, u: Unit, lossHp: number, curArmor: number): void {
  if (!isLizard(s, u)) return;
  if (lossHp > curArmor) {
    const a = adaptOf(u);
    a.armorMul *= 2;
    setAdapt(u, a);
  }
}

/** 第 3 条：自己单次攻击不造成伤害 → 攻击翻倍。 */
export function onOwnAttackZeroDamage(s: GameState, u: Unit, dealt: number): void {
  if (!isLizard(s, u)) return;
  if (dealt <= 0) {
    const a = adaptOf(u);
    a.atkMul *= 2;
    setAdapt(u, a);
  }
}

/** 第 4 条：被移动力 ≥ 自己的单位攻击 → 移动力 +1（比来源当前数值）。 */
export function onAttackedByMoveGe(s: GameState, u: Unit, sourceMove: number, myMove: number): void {
  if (!isLizard(s, u)) return;
  if (sourceMove >= myMove) {
    const a = adaptOf(u);
    a.movePlus += 1;
    setAdapt(u, a);
  }
}

/** 第 5 条：被射程 ≥ 自己的单位攻击 → 射程 +1。 */
export function onAttackedByRangeGe(s: GameState, u: Unit, sourceRange: number, myRange: number): void {
  if (!isLizard(s, u)) return;
  if (sourceRange >= myRange) {
    const a = adaptOf(u);
    a.rangePlus += 1;
    setAdapt(u, a);
  }
}

/** 第 6 条：受到视野外的攻击 → 视野 +1。 */
export function onAttackedFromOutOfVision(s: GameState, u: Unit): void {
  if (!isLizard(s, u)) return;
  const a = adaptOf(u);
  a.visionPlus += 1;
  setAdapt(u, a);
}

/**
 * 第 7 条：单次攻击没杀死单位 → **下回合**攻击次数 +1（作者口径）。
 *
 * 扣在哪一回合、补在哪一回合：
 *   · 这一刀的「回合标记」：已经出手过的单位 `attacksLeft` 一定被 `finishStrike` 填过
 *     （第一次攻击时 `attacksLeft ??= attacksPerTurn` 然后 -1），而 `s.turn` 就是当前回合序号，
 *     所以"这一刀发生在第几回合" = `s.turn`。
 *   · 先记进 `custom['lizard:nextTurnAttacks']`（待下回合生效的数），
 *     **下回合开始**（`flushNextTurnAttacks`，由 `onTurnStart` 调）再把待生效的转到 `attacksPlus`。
 *     这样同一回合里连砍 N 刀只算 N 个"下回合 +1"，本回合次数不变——
 *     以前是立即 `attacksPlus += 1`，连砍时次数当场翻倍、越砍越多（作者："成长速度太快"）。
 */
export const NEXT_TURN_ATTACKS_KEY = 'lizard:nextTurnAttacks';

interface PendingAttacks { turn: number; n: number; }

function pendingOf(u: Unit): PendingAttacks {
  const r = (u.custom as Record<string, unknown> | undefined)?.[NEXT_TURN_ATTACKS_KEY] as PendingAttacks | undefined;
  if (r && typeof r === 'object' && typeof r.turn === 'number' && typeof r.n === 'number') return { turn: r.turn, n: r.n };
  return { turn: 0, n: 0 };
}

/**
 * 第 7 条：单次攻击没杀死单位 → 记一笔「下回合攻击次数 +1」。本回合有效次数不变。
 * `atTurn`：打这一刀时是第几回合（`state.turn`）——**待生效账记的是"哪一回合打的"**，
 * 下回合（`turn > atTurn`）才转正。不传 = 0（旧调用方），下一回合（turn ≥ 1）就生效。
 */
export function onOwnAttackNoKill(s: GameState, u: Unit, targetHp: number, atTurn = 0): void {
  if (!isLizard(s, u)) return;
  if (targetHp <= 0) return;
  const p = pendingOf(u);
  // 同一回合里连砍：累加；跨了回合还没清掉的旧账先归到"之前那回合"，避免被新回合吃掉
  p.turn = p.n > 0 ? Math.min(p.turn, atTurn) : atTurn;
  p.n += 1;
  u.custom = { ...(u.custom ?? {}), [NEXT_TURN_ATTACKS_KEY]: p };
}

/**
 * 回合开始：把这个单位身上「待下回合生效」的攻击次数转到 `attacksPlus`。
 * 返回真正加上去的次数（给测试/日志用）；没到新回合就原样不动。
 *
 * `atTurn` 是当前回合序号（`state.turn`）。待生效的 `turn` 存的是**记下这一笔时的回合**：
 * 只要 `atTurn > pending.turn` 就说明已经跨过一回合，该生效了。
 */
export function flushNextTurnAttacks(s: GameState, u: Unit, atTurn: number): number {
  if (!isLizard(s, u)) return 0;
  const p = pendingOf(u);
  // 回合号 0 是"不知道哪一回合"（旧调用方）：只要已经进入正式回合（atTurn ≥ 1）就该生效
  const from = p.turn <= 0 ? 0 : p.turn;
  if (p.n <= 0 || atTurn <= from) return 0;
  const a = adaptOf(u);
  a.attacksPlus += p.n;
  const rest: PendingAttacks = { turn: atTurn, n: 0 };
  u.custom = { ...(u.custom ?? {}), [ADAPT_KEY]: a, [NEXT_TURN_ATTACKS_KEY]: rest };
  return p.n;
}

/** 这个单位下回合开始时还会多出来几次攻击（面板/测试用）。 */
export function pendingAttacksOf(s: GameState, u: Unit): number {
  return isLizard(s, u) ? pendingOf(u).n : 0;
}

/**
 * 第 8 条：视野内可攻击目标数 > (溅射半径+1)² → 溅射半径长到那个 n。
 * `inVisionTargets` = 视野内可攻击目标数（不是射程内）。
 * 返回值：这次新长到的 n（没到阈值返回 null）。
 */
export function onSplashCountReached(s: GameState, u: Unit, inVisionTargets: number): number | null {
  if (!isLizard(s, u)) return null;
  const a = adaptOf(u);
  const n = splashUpgradeN(a.splashPlus, inVisionTargets);
  if (n === null) return null;
  // 溅射半径是「最终半径」：base 溅射 0 + splashPlus，所以 splashPlus = n
  a.splashPlus = n;
  setAdapt(u, a);
  return n;
}

/** 第 9 条：每次被攻击导致掉血 → 对来源兵种抗性 +1（4 次 = 完全免疫）。 */
export function onDamagedBySourceType(s: GameState, u: Unit, sourceType: string): void {
  if (!isLizard(s, u)) return;
  const a = adaptOf(u);
  const n = a.resist[sourceType] ?? 0;
  if (n >= 4) return;
  a.resist[sourceType] = n + 1;
  setAdapt(u, a);
}

/** 对来源兵种此时伤害倍率：1 - 0.25×层（4 层=0 免疫） */
export function resistMulAgainst(u: Unit, attackerType: string): number {
  const n = adaptOf(u).resist[attackerType] ?? 0;
  return Math.max(0, 1 - 0.25 * Math.min(4, n));
}
