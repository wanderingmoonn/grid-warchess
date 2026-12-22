/**
 * 第 12 只收容物「万能药瓶」（2026-12-22 R4 / C 步）的总出口——**物品型收容物**。
 *
 * 只有 `items`、没有兵种（`units: []`）。效果走 `ItemDef.onUse` / `useProblem`。
 */
import type { ContainmentModule } from '../index.ts';
import type { ItemDef } from '../../types.ts';
import { OMNIPOTENT_POTION_DEF } from './data.ts';
import { potionUseProblem, usePotion } from './effect.ts';

export * from './data.ts';
export { potionUseProblem, usePotion } from './effect.ts';

/** 带上效果函数的完整物品定义（`data.ts` 只有数据，这里挂上 `onUse` / `useProblem`） */
export const OMNIPOTENT_POTION_ITEM: ItemDef = {
  ...OMNIPOTENT_POTION_DEF,
  useProblem: potionUseProblem,
  onUse: usePotion,
};

/** 本模块：只有一件物品 */
export const POTION_MODULE: ContainmentModule = {
  units: [],
  items: [OMNIPOTENT_POTION_ITEM],
};
