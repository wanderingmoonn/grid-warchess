/**
 * 留痕通用小工具（收容包里多只收容物都要用的——目前是粉末雨，以后别的也可能用）。
 *
 * 只放纯函数（不碰 `rules.ts`、不碰 `state` 的写入）。
 */

import type { BoardGrid } from '../../board.ts';

/** 格子的合并键（x,y → 一个数）——用来做「站着的那一格有没有某留痕」的集合。 */
export function tileKey(x: number, y: number): number {
  return y * 1024 + x;
}

/**
 * 从某格开始按曼哈顿距离逐圈找「能站人」的格子。
 *
 * 给"在指定格复活/生成一个单位、但那格被占了"用（P6 粉末雨复活落点）。
 * 逐圈找：r=0（自己）→ r=1 → r=2 → …
 *
 * `board` 要让调用方传（`canStandAt(s, board, x, y, type)` 的签名）。
 */
export function nearestStandable(
  grid: BoardGrid,
  canStandAt: (x: number, y: number, type: string) => boolean,
  cx: number,
  cy: number,
  unitType: string,
): { x: number; y: number } | null {
  for (let r = 0; r <= 13; r += 1) {
    for (let dy = -r; dy <= r; dy += 1) {
      for (let dx = -r; dx <= r; dx += 1) {
        if (Math.abs(dx) + Math.abs(dy) !== r) continue;
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || y < 0 || x >= grid.w || y >= grid.h) continue;
        if (!canStandAt(x, y, unitType)) continue;
        return { x, y };
      }
    }
  }
  return null;
}
