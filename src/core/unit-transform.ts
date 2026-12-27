/**
 * 单位**换兵种**的唯一实现（2026-12-11 从三处重复代码里收拢）。
 *
 * 这个动作在库里原本有三份：黑暗动乱的 `transform()`、奇想「国王」的
 * 精英骑兵晋升、以及规则层的魔龙卵孵化。三份都写着同一句注释——
 * **血量按比例换算**，而且都对：一具 70 血的骸骨满血变成 150 血的尸骸应该是 150，
 * 半血（35）就该变成 75。简单 `min(hp, newMax)` 会让"变形"白送一堆血。
 *
 * 无双模式的"进化"是第四处，所以先把它抽出来，四家共用一份。
 *
 * 这里**只改 type 和 hp**，不动坐标、击杀数、状态、行动标记——
 * 那些属于调用方的语义（晋升不该让兵罚站，进化则可能占掉一次行动）。
 */

import type { GameState, Unit } from './types.ts';

/**
 * 把 `unit` 换成本局兵种表里的 `toType`，血量按比例带过去。
 *
 * 返回 `false` 表示目标兵种不在本局（没开那个扩展包 / 关卡没定义它），
 * 此时**什么都不改**——调用方应当把它当成前置条件失败，而不是静默放行。
 */
export function transformUnitType(state: GameState, unit: Unit, toType: string): boolean {
  const to = state.unitTypes[toType];
  if (!to) return false;
  const from = state.unitTypes[unit.type];
  const oldMax = from?.maxHp ?? 1;
  /* 比例夹在 0~1：残血不返满，超血（某些能力会临时加血）也不放大 */
  const ratio = oldMax > 0 ? Math.max(0, Math.min(1, unit.hp / oldMax)) : 0;
  unit.type = toType;
  unit.hp = Math.max(1, Math.round(to.maxHp * ratio));
  return true;
}
