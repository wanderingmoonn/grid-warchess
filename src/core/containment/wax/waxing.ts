/**
 * 增殖蜡像 · 「熔甲」+「蜡化」状态（S4，2026-12-17）。
 *
 * 口径（作者 2026-12-17 10:58 定）：
 *   · **熔甲**：被蜡像**攻击到**的单位，**不论是否破防**都获得 1 层「蜡化」；
 *   · **蜡化**：护甲减半；**持续 3 回合**；**多次命中叠层并重置持续时间**；
 *     高层按**叠乘**计算：n 层 → 护甲 × 0.5^n；
 *   · 蜡像没有溅射 → 只对主目标。
 *
 * 实现：
 *   · 状态值 `unit.status['waxing']` = **剩余回合数**（引擎每回合倒计时）；
 *   · **层数**放 `unit.statusData['waxing']`（数字）；用 `putStatusFromExtension`
 *     走统一门（判免疫）；
 *   · 护甲：`StatusDef.modifyArmor(s,u,val,armor)` 返回 `armor * Math.pow(0.5, 层数)`；
 *   · 叠层：每次命中 → 层数 +1，回合数重置为 3（`putStatusFromExtension` 取大值
 *     ——已经是 3 时返回 false，所以这里层数 +1 自己写、回合数单独重置）。
 */
import type { GameState, Unit } from '../../types.ts';
import { registerStatus, putStatusFromExtension, type StatusDef } from '../../statuses.ts';
import { WAX_MELT_ARMOR } from './data.ts';

/** 蜡化状态 id */
export const WAXING_STATUS = 'waxing';

/** 蜡化持续回合数 */
export const WAXING_TURNS = 3;

/** 蜡化状态定义 */
export const WAXING_STATUS_DEF: StatusDef = {
  id: WAXING_STATUS,
  name: '蜡化',
  summary: '护甲减半；叠层时按叠乘（× 0.5^n）计算，持续 3 回合',
  polarity: 'debuff',
  tier: 2,
  from: 'containment',
  order: 600,
  /* 信息深度 103（作者 2026-12-22 定） */
  traits: { 'containment:infoDepth': 103 },
  modifyArmor: (_s, u, val, armor) => {
    if (val <= 0) return armor;
    const stacks = waxingStacksOf(u);
    if (stacks <= 0) return armor;
    return armor * Math.pow(0.5, stacks);
  },
  detail: (val, data) => {
    const stacks = typeof data === 'number' ? data : 0;
    return stacks > 0 ? `蜡化 ${stacks} 层（护甲 ×0.5^${stacks}）· ${val} 回合` : undefined;
  },
};

registerStatus(WAXING_STATUS_DEF);

/** 这个单位身上蜡化的层数（读 statusData）。 */
export function waxingStacksOf(u: Unit): number {
  if ((u.status?.[WAXING_STATUS] ?? 0) <= 0) return 0;
  const n = u.statusData?.[WAXING_STATUS];
  return typeof n === 'number' && n > 0 ? n : 0;
}

/**
 * 给目标叠 1 层蜡化（第一次：1 层 + 3 回合；再次：层数 +1、回合重置回 3）。
 * 返回叠完后的层数（0 = 没贴上，比如免疫）。
 */
export function applyWaxing(s: GameState, target: Unit, source?: Unit, sourceAbility?: string): number {
  const prev = waxingStacksOf(target);
  const next = prev + 1;
  // 贴状态：回合数 3。带上施加来源（蜡像 + 熔甲能力），「状态施加前」的信息深度裁决要用它。
  //
  // 返回值不能丢（2026-12-19）：已有 3 回合时 `putStatusFromExtension` 返回 false 是
  // 「不用刷新、但早就贴上了」；而目标被挡掉（免疫 / 状态抗性压过）时它同样返回
  // false、目标身上并没有蜡化——两者靠「目标此刻有没有蜡化」区分。
  const alreadyOn = (target.status?.[WAXING_STATUS] ?? 0) > 0;
  const ok = putStatusFromExtension(s, target, WAXING_STATUS, WAXING_TURNS, source, sourceAbility);
  if (!ok && !alreadyOn) return 0; // 被挡掉了：不叠层、不写状态
  // 贴上（或刷新）：回合数重置回 3、层数 +1（"多次命中…重置持续时间"）
  target.status = { ...(target.status ?? {}), [WAXING_STATUS]: WAXING_TURNS };
  target.statusData = { ...(target.statusData ?? {}), [WAXING_STATUS]: next };
  return next;
}

/**
 * S4 熔甲的能力钩子（挂在蜡像 `wax-melt-armor` 能力的 `onStrike` 上，2026-12-17）：
 * 蜡像**打到了**谁（不论是否破防——`onStrike` 在 `doAttack` 里无论 dmg 是 0 还是 >0 都会跑）
 * → 给那个目标叠 1 层「蜡化」。
 *
 * 为什么不用 `onUnitDamaged`：那个只在"真的掉了血"时来（被甲吃光 0 伤害不来），
 * 而熔甲要**不论是否破防**都给目标上蜡化。`onStrike` 是攻击方能力钩子，每一下都在。
 */
export function meltArmorOnStrike(c: {
  state: GameState;
  self: Unit;
  target: Unit;
  damage: number;
}): void {
  const { state, self, target } = c;
  if (self.type !== 'wax-effigy') return;
  if (!target || target.hp <= 0) return;      // 已经死了的目标不再叠
  // 不论是否破防：叠 1 层蜡化（目标是建筑/城市？先不排除——蜡化对城市读不读护甲是另一回事）。
  // 把施加来源传给核心：收容物「信息深度」比较要靠它（熔甲深度 200 vs 目标「状态抗性」深度 100）。
  applyWaxing(state, target, self, WAX_MELT_ARMOR);
}
