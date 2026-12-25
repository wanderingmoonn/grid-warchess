/**
 * 现实稳定锚 · 制造单兵现实稳定锚（2026-12-25 用户定）：
 *
 *   · **建筑形态**（`reality-anchor`）的单位动作「制造单兵现实稳定锚」：花 **500 金**，
 *     造出一件「单兵现实稳定锚」物品；
 *   · 物品**自动放进「相邻格子」的某个单位的背包**里（上下左右四邻，按顺序取第一个能装的单位）；
 *   · 如果相邻格子**没有单位** → 把物品**丢在相邻格子的空陆地上**（`state.drops` 里 `item:<id>`）；
 *   · 造出来的物品**信息深度继承母体**（`anchorDepthOf(u)` → `ItemInstance.custom`）。
 *   · 只建筑形态能做（可移动形态没有这个动作）。
 */
import type { GameState, Unit } from '../../types.ts';
import { boardIdOf, boardOf } from '../../board.ts';
import { surfaceTerrain } from '../../bridges.ts';
import { terrainPassable } from '../../terrain-defs.ts';
import { coversTile } from '../../query.ts';
import { addItem, itemDefIn } from '../../items.ts';
import {
  ANCHOR_CRAFT_COST,
  ANCHOR_DEPTH_KEY,
  PERSONAL_ANCHOR,
  REALITY_ANCHOR,
} from './data.ts';
import { anchorDepthOf } from './depth.ts';

/** 相邻格（上下左右四邻） */
function adjacentCells(u: Unit): Array<{ x: number; y: number }> {
  return [
    { x: u.x, y: u.y - 1 },
    { x: u.x, y: u.y + 1 },
    { x: u.x - 1, y: u.y },
    { x: u.x + 1, y: u.y },
  ];
}

/** 这一格上有没有单位（任意一方、还活着、覆盖这一格） */
function unitAtCell(s: GameState, board: string, x: number, y: number): Unit | undefined {
  for (const o of s.units) {
    if (o.hp <= 0) continue;
    if (boardIdOf(o) !== board) continue;
    if (coversTile(s, o, x, y)) return o;
  }
  return undefined;
}

/** 这一格是不是「空陆地」（陆地可通行、没有单位） */
function isEmptyLand(s: GameState, board: string, x: number, y: number): boolean {
  const g = boardOf(s, board);
  if (x < 0 || y < 0 || x >= g.w || y >= g.h) return false;
  const tile = g.tiles[y * g.w + x];
  if (!tile) return false;
  if (!terrainPassable(surfaceTerrain(tile) ?? tile.terrain)) return false;
  return !unitAtCell(s, board, x, y);
}

/**
 * 制造一件单兵现实稳定锚：花 500 金。
 * 返回 null = 成功；否则 = 拒绝理由。
 * 物品去处：相邻格子的某个单位背包 → 都没有就丢到相邻格子的空陆地。
 */
export function craftPersonalAnchor(s: GameState, u: Unit): string | null {
  if (u.type !== REALITY_ANCHOR) return '只有现实稳定锚（建筑形态）才能制造单兵现实稳定锚';
  if (u.hp <= 0) return '现实稳定锚已经报废了';
  const player = s.players[u.owner];
  if (!player) return '找不到所属阵营';
  if (player.gold < ANCHOR_CRAFT_COST) return `金币不足（需要 ${ANCHOR_CRAFT_COST} 金）`;
  const def = itemDefIn(s, PERSONAL_ANCHOR);
  if (!def) return '本局没有「单兵现实稳定锚」这种物品';

  const board = boardIdOf(u);
  const cells = adjacentCells(u);

  /* ① 相邻格子有单位 → 放进它背包（按四邻顺序找第一个能装的） */
  for (const c of cells) {
    const o = unitAtCell(s, board, c.x, c.y);
    if (!o) continue;
    const r = addItem(s, o, PERSONAL_ANCHOR, { custom: { [ANCHOR_DEPTH_KEY]: anchorDepthOf(u) } });
    if (typeof r !== 'string') {
      player.gold -= ANCHOR_CRAFT_COST;
      return null;
    }
    /* 这个单位背包放不下 → 看下一个相邻格的单位 */
  }

  /* ② 相邻没有单位（或单位都装不下）→ 丢到相邻格子的空陆地上 */
  for (const c of cells) {
    if (!isEmptyLand(s, board, c.x, c.y)) continue;
    s.drops = s.drops ?? [];
    s.drops.push({ x: c.x, y: c.y, board, fromType: `item:${PERSONAL_ANCHOR}` });
    player.gold -= ANCHOR_CRAFT_COST;
    return null;
  }

  return '相邻格子没有能放的位置（没有单位、也没有空陆地）';
}
