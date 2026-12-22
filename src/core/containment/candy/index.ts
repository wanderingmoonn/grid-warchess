/**
 * 第 14 只收容物「甜味空气糖」（2026-12-22 R4 / C 步）的模块出口——**物品型收容物**，四件里第三只。
 *
 * 物品：`sweet-air-candy`（不占槽、主动吃、消耗品——吃掉后 `onUse` 在别处再放一颗）
 * 能力：`air-candy-biofield`「生物力场」（信息深度 37；数值翻倍 + 减伤 10 + 附带技能「踏空」）
 * 技能：`air-candy-sky-step`「踏空」（仿御空 `sky-step`，在 `sky-step.ts` 里 `registerSkill`）
 * 钩子：`CANDY_HOOKS`（维护费 / 数值翻倍 / 即将掉血前减 10）
 *
 * 对外导出 `useAirCandy` / `pickCandyDropSpot` / `isCandyFieldOn` 供测试与别的模块用。
 */
import type { ContainmentModule } from '../index.ts';
import type { AbilityDef } from '../../abilities.ts';
import type { ItemDef } from '../../types.ts';
import type { ExpansionHooks } from '../../expansions.ts';
import { SWEET_AIR_CANDY_DEF } from './data.ts';
import { airCandyUseProblem, useAirCandy } from './effect.ts';
import { CANDY_FIELD_ABILITY_DEF } from './abilities.ts';
import { CANDY_HOOKS } from './hooks.ts';

export * from './data.ts';
export { airCandyUseProblem, useAirCandy, pickCandyDropSpot } from './effect.ts';
export { CANDY_FIELD_ABILITY_DEF } from './abilities.ts';
export { CANDY_HOOKS, isCandyFieldOn, hasCandyField, settleCandyUpkeep, candyEatCountOf, bumpCandyEatCount, candyDamageCutOf, candyAbilityDisplayName } from './hooks.ts';
export { AIR_CANDY_SKY_STEP_SKILL } from './sky-step.ts';

/** 带上效果函数的完整物品定义（`data.ts` 只有数据，这里挂上 `onUse` / `useProblem`） */
export const SWEET_AIR_CANDY_ITEM: ItemDef = {
  ...SWEET_AIR_CANDY_DEF,
  useProblem: airCandyUseProblem,
  onUse: useAirCandy,
};

/** 本模块的能力（生物力场，附带踏空技能） */
export const CANDY_ABILITIES: AbilityDef[] = [CANDY_FIELD_ABILITY_DEF];

/**
 * 本模块的钩子（维护费 / 数值翻倍 / 即将掉血前减 10）。
 *
 * 注意：`CANDY_MODULE.hooks` **不含 onTurnStart**——维护费（`settleCandyUpkeep`）由
 * 收容包 `CONTAINMENT.hooks.onTurnStart` 的显式串联统一调（和别的收容物的 onTurnStart 一样，
 * 免得 `mergeHooks` 的体积钩子和显式串联重复调用）。这里只放「数值/减伤」那几条。
 */
export const CANDY_MODULE_HOOKS: ExpansionHooks = {
  modifyRange: CANDY_HOOKS.modifyRange,
  modifyVision: CANDY_HOOKS.modifyVision,
  modifyMove: CANDY_HOOKS.modifyMove,
  modifyAttacks: CANDY_HOOKS.modifyAttacks,
  modifyArmor: CANDY_HOOKS.modifyArmor,
  onBeforeLoseHp: CANDY_HOOKS.onBeforeLoseHp,
  onBeforeLoseHpDepth: CANDY_HOOKS.onBeforeLoseHpDepth,
};

/** 本模块：一件物品 + 一条能力 + 一组钩子 */
export const CANDY_MODULE: ContainmentModule = {
  units: [],
  items: [SWEET_AIR_CANDY_ITEM],
  abilities: CANDY_ABILITIES,
  hooks: CANDY_MODULE_HOOKS,
};
