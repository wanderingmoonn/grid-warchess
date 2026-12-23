/**
 * 现实稳定锚的能力定义（三条，信息深度都是 100）：
 *   · `reality-anchor-aura`          建筑「现实稳定锚」——光环半径 2
 *   · `reality-anchor-cart-aura`     可移动形态「可移动现实稳定锚」——光环半径 1
 *   · `personal-reality-anchor-aura` 物品「单兵现实稳定锚」——携带者光环半径 1
 *
 * 效果的实现在 `aura.ts` 的 `realityAnchorReject`（走核心统一闸门 `rejectEffect`）；
 * 能力本身只是「深度 100 + 名字/说明」的载体。
 */
import type { AbilityDef } from '../../abilities.ts';
import {
  ANCHOR_AURA_ABILITY,
  ANCHOR_AURA_DEPTH,
  ANCHOR_AURA_RADIUS,
  ANCHOR_CART_AURA_ABILITY,
  ANCHOR_CART_AURA_RADIUS,
  PERSONAL_ANCHOR_AURA_ABILITY,
  PERSONAL_ANCHOR_AURA_RADIUS,
} from './data.ts';

const summaryOf = (radius: number): string =>
  `半径 ${radius} 格：光环内所有信息深度大于 0 且小于 ${ANCHOR_AURA_DEPTH} 的机制被无效化` +
  '（深度 0 的普通攻击/普通状态照常；深度 ≥ 100 的不受影响）。';

export const ANCHOR_AURA_ABILITY_DEF: AbilityDef = {
  id: ANCHOR_AURA_ABILITY,
  name: '现实稳定光环',
  summary: summaryOf(ANCHOR_AURA_RADIUS),
  group: 'support',
  infoDepth: ANCHOR_AURA_DEPTH,
};

export const ANCHOR_CART_AURA_ABILITY_DEF: AbilityDef = {
  id: ANCHOR_CART_AURA_ABILITY,
  name: '现实稳定光环 · 可移动',
  summary: summaryOf(ANCHOR_CART_AURA_RADIUS),
  group: 'support',
  infoDepth: ANCHOR_AURA_DEPTH,
};

export const PERSONAL_ANCHOR_AURA_ABILITY_DEF: AbilityDef = {
  id: PERSONAL_ANCHOR_AURA_ABILITY,
  name: '现实稳定光环 · 单兵',
  summary: summaryOf(PERSONAL_ANCHOR_AURA_RADIUS),
  group: 'support',
  infoDepth: ANCHOR_AURA_DEPTH,
};
