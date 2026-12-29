/**
 * 第 17 只收容物「绝对排斥动力装甲」的模块出口——**物品型收容物**。
 *
 *   · 物品 `absolute-repulse-power-armor`（不占槽、被动：进背包即生效；不加任何属性）
 *   · 能力 `power-armor-repulse`「异常排斥」（信息深度 5000）
 *   · 钩子 `rejectEffect`：这一下影响到穿着装甲的单位 → 深度 < 5000（含 0）且不是内生损耗 → 无效化
 */
import type { ContainmentModule } from '../index.ts';
import type { ExpansionHooks } from '../../expansions.ts';
import type { AbilityDef } from '../../abilities.ts';
import { POWER_ARMOR_ITEM } from './data.ts';
import { POWER_ARMOR_ABILITY_DEF, powerArmorReject } from './abilities.ts';

export * from './data.ts';
export { POWER_ARMOR_ITEM } from './data.ts';
export { POWER_ARMOR_ABILITY_DEF, powerArmorReject, isPowerArmorWearer } from './abilities.ts';
export * from './invisible.ts';

/** 装甲的钩子：只有统一闸门（属性不加 → 没有 modify* 钩子） */
export const POWER_ARMOR_HOOKS: ExpansionHooks = {
  rejectEffect: (c) => powerArmorReject(c),
};

export const POWER_ARMOR_MODULE: ContainmentModule = {
  units: [],
  items: [POWER_ARMOR_ITEM],
  abilities: [POWER_ARMOR_ABILITY_DEF] as AbilityDef[],
  hooks: POWER_ARMOR_HOOKS,
};
