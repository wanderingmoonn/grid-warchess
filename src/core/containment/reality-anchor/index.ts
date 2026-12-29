/**
 * 第 18 只收容物「现实稳定锚」的模块出口。
 *
 * 三种形态（同一个收容物）：
 *   · 建筑 `reality-anchor`（光环半径 2，初始信息深度 90，可提升）
 *   · 可移动形态 `reality-anchor-cart`（「装车」变来；移动力 3、陆地、光环半径 1）
 *   · 物品 `personal-reality-anchor`（携带者光环半径 1）
 * 另外：建筑被打死 → 废墟（中立、走上去重建）；`装车/变成建筑` 两个单位动作；
 * 统一闸门 `rejectEffect` 里判「光环内来源深度 (0, 锚当前深度) 的机制 → 无效化」。
 */
import type { ContainmentModule } from '../index.ts';
import type { AbilityDef } from '../../abilities.ts';
import type { ExpansionHooks } from '../../expansions.ts';
import {
  REALITY_ANCHOR_DEF,
  REALITY_ANCHOR_CART_DEF,
  PERSONAL_ANCHOR_ITEM,
} from './data.ts';
import {
  ANCHOR_AURA_ABILITY_DEF,
  ANCHOR_CART_AURA_ABILITY_DEF,
  PERSONAL_ANCHOR_AURA_ABILITY_DEF,
} from './abilities.ts';
import { ANCHOR_AI, absorbDeadlyAnchorDamage, absorbDeadlyAnchorDamageDepth, tryRebuildAnchorAt, anchorUnitActions, anchorOnUnitAction } from './ruin.ts';
import { realityAnchorReject } from './aura.ts';

export * from './data.ts';
export { REALITY_ANCHOR_DEF, REALITY_ANCHOR_CART_DEF, PERSONAL_ANCHOR_ITEM } from './data.ts';
export {
  ANCHOR_AURA_ABILITY_DEF,
  ANCHOR_CART_AURA_ABILITY_DEF,
  PERSONAL_ANCHOR_AURA_ABILITY_DEF,
} from './abilities.ts';
export {
  isAnchorBuilding,
  isAnchorCart,
  isAnchorRuined,
  turnIntoRuin,
  absorbDeadlyAnchorDamage,
  tryRebuildAnchorAt,
  packAnchor,
  unpackAnchor,
  anchorUnitActions,
  anchorOnUnitAction,
  ANCHOR_AI,
  ANCHOR_ABSORB_DEPTH,
  absorbDeadlyAnchorDamageDepth,
} from './ruin.ts';
export { realityAnchorReject, inRealityAnchorAura, inRealityAnchorAuraAt, anchorDepthAtCell, ANCHOR_AURA_ABILITY_IDS } from './aura.ts';
export { anchorOwnerNearest, settleAnchorOwner } from './placement.ts';
export {
  anchorDepthOf,
  anchorItemDepthOf,
  anchorUpgradeCost,
  upgradeAnchorDepth,
  anchorOnUpgradeAction,
  inheritAnchorDepth,
} from './depth.ts';
export { craftPersonalAnchor } from './craft.ts';

/** 锚的钩子：统一闸门（稳定锚光环）+ 吞伤害（被打死变废墟） */
export const REALITY_ANCHOR_HOOKS: ExpansionHooks = {
  rejectEffect: (c) => realityAnchorReject(c),
  absorbDamage: (c) => absorbDeadlyAnchorDamage(c),
  absorbDamageDepth: (c) => absorbDeadlyAnchorDamageDepth(c),
  /* 走上去重建：单位每走一格（`onUnitStep`）查落点格上是不是锚废墟；是 → 变回建筑归重建者 */
  onUnitStep: (c) => { tryRebuildAnchorAt(c.state, c.unit, c.toX, c.toY); },
  /* 单位动作按钮：建筑「装车」/ 可移动形态「变成建筑」 */
  unitActions: (c) => anchorUnitActions(c) as never,
  onUnitAction: (c) => anchorOnUnitAction(c),
};

export const REALITY_ANCHOR_MODULE: ContainmentModule = {
  units: [REALITY_ANCHOR_DEF, REALITY_ANCHOR_CART_DEF],
  items: [PERSONAL_ANCHOR_ITEM],
  abilities: [
    ANCHOR_AURA_ABILITY_DEF,
    ANCHOR_CART_AURA_ABILITY_DEF,
    PERSONAL_ANCHOR_AURA_ABILITY_DEF,
  ] as AbilityDef[],
  unitAi: [ANCHOR_AI],
  hooks: REALITY_ANCHOR_HOOKS,
};
