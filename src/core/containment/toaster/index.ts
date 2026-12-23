/**
 * 第 16 只收容物「烤面包机」的模块出口——**物品型收容物**。
 *
 *   · 物品 `toaster`（不占槽、被动：在地上或背包里都带光环）
 *   · 能力 `toaster-aura`（信息深度 56，光环）
 *   · 状态 `toaster-im-a-toaster`（「我是一个烤面包机」：层数 = 剩余回合数，深度 56）
 *   · 单兵 AI `toaster-wander`（随机乱走、不攻击）
 *   · 阵营：变成烤面包机个单位 → 独立席位 `@toaster`（`custom['toaster:taken']` 记原主）
 *   · 结算：`settleToasterOnTurnStart`（挂进 `CONTAINMENT.hooks.onTurnStart` 显式串）
 */
import type { ContainmentModule } from '../index.ts';
import type { AbilityDef } from '../../abilities.ts';
import { TOASTER_ITEM } from './data.ts';
import { TOASTER_AURA_ABILITY_DEF } from './abilities.ts';
import { TOASTER_AI } from './ai.ts';

export * from './data.ts';
export { TOASTER_ITEM } from './data.ts';
export { TOASTER_AURA_ABILITY_DEF } from './abilities.ts';
export { TOASTER_AI } from './ai.ts';
export { TOASTER_STATUS_DEF, toasterStacksOf, toasterStacksOverLimit } from './status.ts';
export { settleToasterOnTurnStart, inToasterAura, becomeToaster, isToasterFaction, toasterDisplayName, TOASTER_AURA_INFO_DEPTH } from './aura.ts';

/** 本模块：一件物品 + 一条能力 + 一个状态 + 单兵 AI */
export const TOASTER_MODULE: ContainmentModule = {
  units: [],
  items: [TOASTER_ITEM],
  abilities: [TOASTER_AURA_ABILITY_DEF] as AbilityDef[],
  unitAi: [TOASTER_AI],
};
