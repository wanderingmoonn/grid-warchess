/**
 * 增殖蜡像 · 「同化」。
 *
 * 口径：
 *   · 被蜡像**造成伤害并破防**的单位（非建筑、非蜡像），不再当场变蜡像——而是被贴上
 *     1 层负面状态「蜡像化」（信息深度 99）；
 *   · 「蜡像化」倒数到 0 时：造成**最大生命 101%** 的无视护甲伤害；若因此死亡 →
 *     原地变成一只新的增殖蜡像（见 `petrify.ts`）；
 *   · 同化能力信息深度 99（和蜡像化状态同档）：走「状态施加前」裁决——
 *     雕像状态抗性 100 更深 → 挡得住；卵壳 1 更浅 → 挡不住。
 *
 * 「破防」= 实际扣了血（`hp` 下降）——挂在 `ExpansionHooks.onUnitDamaged` 上
 * （`amount` 是实际写进 hp 的数，`toHp`；0 不来 / 被甲吃光不算）。
 * 对城市 / 建筑不生效；来源必须是蜡像（`source.type === WAX`）；目标不能是蜡像自己。
 */
import type { GameState, Unit } from '../../types.ts';
import type { AbilityApi } from '../../ability-hooks.ts';
import { WAX } from './data.ts';
import { applyWaxPetrify } from './petrify.ts';

/** 这个单位算不算"建筑/城市"（不同化）。 */
function isBuilding(s: GameState, u: Unit): boolean {
  return s.unitTypes[u.type]?.category === 'building';
}

/**
 * S3 同化钩子（`CONTAINMENT.hooks.onUnitDamaged`）：
 * 蜡像打出了实际伤害 → 给目标（非建筑、非蜡像）贴 1 层「蜡像化」。
 */
export function assimilateOnWaxDamage(c: {
  state: GameState;
  unit: Unit;
  amount: number;
  source?: Unit;
  api: AbilityApi;
}): void {
  const { state, unit, amount, source } = c;
  if (!source || source.type !== WAX) return;   // 只有蜡像打出来的才同化
  if (amount <= 0) return;                       // 没实际掉血（被甲吃光 / 0 伤）→ 不算破防
  if (unit.type === WAX) return;                 // 蜡像打蜡像不触发（同类不互相同化）
  if (unit.hp <= 0) return;                      // 已死的单位不贴（没意义）
  if (isBuilding(state, unit)) return;           // 城市 / 建筑不被同化
  const idx = state.units.findIndex((u) => u.id === unit.id);
  if (idx < 0) return;

  /* 贴「蜡像化」：走统一入口（免疫 / 状态施加前裁决都过；深度 99 比雕像 100 浅 → 雕像挡得住） */
  applyWaxPetrify(state, unit, source);
}
