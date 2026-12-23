/**
 * 第 12 只收容物「万能药瓶」（2026-12-22 R4 / C 步）的总出口——**物品型收容物**。
 *
 * 只有 `items`、没有兵种（`units: []`）。效果走能力 `omnipotent-potion-cleanse` 的 `onUse` / `canUse`（`ItemDef.ability`，2026-12-23 起；物品定义上不再写函数）。
 */
import type { ContainmentModule } from '../index.ts';
import type { AbilityDef } from '../../abilities.ts';
import type { ItemDef } from '../../types.ts';
import { OMNIPOTENT_POTION_DEF } from './data.ts';
import { POTION_CLEANSE_ABILITY_DEF } from './ability.ts';

export * from './data.ts';
export { potionUseProblem, usePotion } from './effect.ts';
export { POTION_CLEANSE_ABILITY_DEF } from './ability.ts';

/** 物品定义：2026-12-23 起**不带函数**——使用效果挂在能力 `omnipotent-potion-cleanse` 的 `onUse` / `canUse` 上（`ItemDef.ability`）。 */
export const OMNIPOTENT_POTION_ITEM: ItemDef = { ...OMNIPOTENT_POTION_DEF };

/** 药瓶的能力（清负面，信息深度 10000——给「状态移除前」裁决用） */
export const POTION_ABILITIES: AbilityDef[] = [POTION_CLEANSE_ABILITY_DEF];

/** 本模块：一件物品 + 一条能力（能力只作数据载体，不挂兵种） */
export const POTION_MODULE: ContainmentModule = {
  units: [],
  items: [OMNIPOTENT_POTION_ITEM],
  abilities: POTION_ABILITIES,
};
