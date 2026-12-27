/**
 * 瘦长鬼影 · 与目标直线连线（2026-12-19）。
 *
 * 作者口径：「与目标的直线连线上挡路的都会被顺手打掉」。
 *
 * 怎么做"直线"：用**超覆盖线段**（supercover Bresenham）把从鬼影所在格到目标所在格
 * 穿过的所有格子列出来。和引擎的视线判定（`sight.ts`）是同一个思路的思路；
 * 只算格子，不管地形——连线上的格子里**有挡路的单位（建筑/城市/别的占位单位）**，
 * 就算"挡路者"。
 */
import type { GameState, Unit } from '../../types.ts';
import { boardIdOf } from '../../board.ts';
import { isCityUnit } from '../../query.ts';
import { pickLiveState } from './targets.ts';

export interface Cell {
  x: number;
  y: number;
}

/**
 * 超覆盖直线：返回从 (x0,y0) 到 (x1,y1) 经过的所有格（含两端）。
 * 对角/横竖精确；任意斜率时格子有重叠都算。
 */
export function supercoverLine(x0: number, y0: number, x1: number, y1: number): Cell[] {
  const cells: Cell[] = [];
  let x = x0;
  let y = y0;
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;
  const push = (px: number, py: number): void => {
    const last = cells[cells.length - 1];
    if (!last || last.x !== px || last.y !== py) cells.push({ x: px, y: py });
  };
  push(x, y);
  while (x !== x1 || y !== y1) {
    const e2 = 2 * err;
    const stepX = e2 > -dy;
    const stepY = e2 < dx;
    if (stepX && stepY) {
      // 斜着穿过一个角：把相邻的两格都算上（超覆盖）
      push(x + sx, y);
      push(x, y + sy);
      x += sx;
      y += sy;
      err += dx - dy;
    } else if (stepX) {
      x += sx;
      err -= dy;
    } else {
      y += sy;
      err += dx;
    }
    push(x, y);
  }
  return cells;
}

/** 连线上、介于「鬼影」和「目标」之间（不含两端）的格子。 */
export function lineBetween(
  from: { x: number; y: number },
  to: { x: number; y: number },
): Cell[] {
  const all = supercoverLine(from.x, from.y, to.x, to.y);
  return all.slice(1, -1);
}

/**
 * 连线上挡路的单位（按离鬼影从近到远 → 返回"**第一个**挡路的"）。
 *
 * 什么算挡路：那格上有活着的单位（建筑 / 城市 / 其它单位都算；不分敌我——
 * 作者说「挡路者全都顺手打」，挡路就是挡路）。
 * 返回 `{ kind: 'unit' | 'city', unit?, city?, x, y }`，没有返回 null。
 */
export type LineBlocker =
  | { kind: 'unit'; unit: Unit; x: number; y: number }
  | { kind: 'city'; city: GameState['cities'][number]; x: number; y: number };

export function firstBlockerOnLine(
  s: GameState,
  u: Unit,
  target: { x: number; y: number },
  targetUnitId?: string,
): LineBlocker | null {
  // 2026-12-19：AI 的 `c.state` 是雾图投影（被裁掉了看不见的敌人/建筑）——挡路者要在**真局**里找
  s = pickLiveState(s, u);
  const board = boardIdOf(u);
  const cells = lineBetween(u, target);
  for (const c of cells) {
    // 城市占 2×2：城格也算挡路
    const city = s.cities.find(
      (ci) => ci.owner && !ci.ruined && boardIdOf(ci) === board && c.x >= ci.x && c.x < ci.x + ci.size && c.y >= ci.y && c.y < ci.y + ci.size,
    );
    if (city) return { kind: 'city', city, x: c.x, y: c.y };
    // 连线上活着的单位（不含鬼影自己/目标本身）
    const hit = s.units.find(
      (o) => o.hp > 0 && o.id !== u.id && o.id !== targetUnitId && boardIdOf(o) === board && o.x === c.x && o.y === c.y,
    );
    if (hit) return { kind: 'unit', unit: hit, x: c.x, y: c.y };
  }
  return null;
}

export { isCityUnit };
