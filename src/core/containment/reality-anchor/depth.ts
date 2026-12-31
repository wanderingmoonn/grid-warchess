/**
 * 现实稳定锚 · 可见深度（2026-12-25 用户定）：
 *
 *   · 所属阵营的玩家可以花费 **5 × n** 金币**永久提高**现实稳定锚的信息深度，
 *     每次 +5（n = 提高前的深度）；
 *   · **只要有钱，可以在一回合内多次提高**（每次都用新的 n 算价钱）；
 *   · **装车后的可移动状态** 深度和母体相同（同一个 custom，天然成立）；
 *   · **升级后制造出来的单兵现实稳定锚物品** 深度也和母体相同（制造时记到物品实例上）；
 *     **此前生产出来的物品不变**（旧实例没这个键 → 按默认初始深度算）。
 */
import type { GameState, Unit } from '../../types.ts';
import {
  ANCHOR_DEPTH_COST_PER,
  ANCHOR_DEPTH_KEY,
  ANCHOR_DEPTH_STEP,
  ANCHOR_AURA_DEPTH,
  REALITY_ANCHOR,
  REALITY_ANCHOR_CART,
} from './data.ts';

/** 这个建筑/可移动形态单位自己的光环深度（没提升过 = 初始深度 ANCHOR_AURA_DEPTH） */
export function anchorDepthOf(u: { custom?: Record<string, unknown> }): number {
  const v = u.custom?.[ANCHOR_DEPTH_KEY];
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : ANCHOR_AURA_DEPTH;
}

/** 这个物品实例（单兵现实稳定锚）自己的光环深度（没升级过 = 初始深度 ANCHOR_AURA_DEPTH） */
export function anchorItemDepthOf(it: { custom?: Record<string, unknown> }): number {
  const v = it.custom?.[ANCHOR_DEPTH_KEY];
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : ANCHOR_AURA_DEPTH;
}

/** 升级一次的花费：5 × n（n = 提高前的深度） */
export function anchorUpgradeCost(depth: number): number {
  return ANCHOR_DEPTH_COST_PER * depth;
}

/**
 * 给这个锚提升一次深度：把金币扣掉、深度 +5。
 * 返回 null = 成功，否则 = 拒绝理由（给玩家看的）。
 * 只要有钱可以一回合内多次调用（没有次数上限）。
 */
export function upgradeAnchorDepth(s: GameState, u: Unit): string | null {
  if (u.type !== REALITY_ANCHOR && u.type !== REALITY_ANCHOR_CART) return '只有现实稳定锚才能提升现实稳定度';
  if (u.hp <= 0) return '现实稳定锚已经报废了';
  const depth = anchorDepthOf(u);
  const cost = anchorUpgradeCost(depth);
  const player = s.players[u.owner];
  if (!player) return '找不到所属阵营';
  if (player.gold < cost) return `金币不足（需要 ${cost} 金）`;
  player.gold -= cost;
  const next: Record<string, unknown> = { ...(u.custom ?? {}) };
  next[ANCHOR_DEPTH_KEY] = depth + ANCHOR_DEPTH_STEP;
  u.custom = next;
  return null;
}

/** 单位动作处理：`ANCHOR_ACT_UPGRADE` */
export function anchorOnUpgradeAction(s: GameState, u: Unit): string | null {
  return upgradeAnchorDepth(s, u);
}

/**
 * 制造一件「单兵现实稳定锚」物品时用：把母体深度写进物品实例的 custom。
 * （`addItem` 之后调用；旧的物品实例不动 → 「此前生产出来的物品不变」。）
 */
export function inheritAnchorDepth(item: { custom?: Record<string, unknown> }, motherDepth: number): void {
  item.custom = { ...(item.custom ?? {}), [ANCHOR_DEPTH_KEY]: motherDepth };
}

export { ANCHOR_DEPTH_KEY, ANCHOR_DEPTH_STEP, ANCHOR_DEPTH_COST_PER };
