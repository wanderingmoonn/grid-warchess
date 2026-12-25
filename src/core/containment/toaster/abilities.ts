/**
 * 「烤面包机」的能力定义（物品授予）：`toaster-aura`，信息深度 26。
 *
 * 能力本身不挂钩子——光环的结算在 `aura.ts` 的 `settleToasterOnTurnStart`（走
 * `CONTAINMENT.hooks.onTurnStart` 显式串），「深度 26」由这条能力的 `infoDepth` 承载：
 *   · 它被现实稳定锚 (0, 锚当前深度) 无效化（光环的深度 26 < 锚深度 且 > 0 → 被稳定锚压掉）；
 *   · 它贴出的状态「我是一个烤面包机」的深度也是 26（`diffStatusEffect` 比较用）。
 */
import type { AbilityDef } from '../../abilities.ts';
import { TOASTER_AURA_ABILITY, TOASTER_AURA_DEPTH, TOASTER_AURA_RADIUS } from './data.ts';

export const TOASTER_AURA_ABILITY_DEF: AbilityDef = {
  id: TOASTER_AURA_ABILITY,
  name: '烤面包机光环',
  summary:
    `半径 ${TOASTER_AURA_RADIUS} 格：每个单位的回合开始时，光环内的单位被贴 2 层「我是一个烤面包机」` +
    '（层数 = 剩余回合数）；层数超过 10 时改属「烤面包机」阵营（随机乱走、不攻击）。信息深度 26。',
  group: 'support',
  infoDepth: TOASTER_AURA_DEPTH,
};
