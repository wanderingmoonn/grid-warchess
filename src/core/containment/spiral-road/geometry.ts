/**
 * 螺旋路 · 几何（2026-12-21 R4 / B 步）：纯函数，不碰局面、不 import rules。
 *
 * 判「顺时针 / 逆时针」的口径（作者 2026-12-21 定）：
 *   · 一片**连续**（上下左右相连）的螺旋路 → 它的**最小外接正方形**的中心当圆心；
 *   · 单位从 A 格走到 B 格：看 A→B 绕圆心转过的方位角差——逆时针 +1、顺时针 −1；
 *   · 跨圆心那一步（方位角差接近 180°，左右分不出来）→ **沿用这个单位上一次判出的方向**；
 *     第一次走、没有上次方向时算 0。
 */
export interface Cell {
  x: number;
  y: number;
}

/** 两个格是不是上下左右相邻 */
function adjacent(a: Cell, b: Cell): boolean {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) === 1;
}

/** 从 `start` 出发、在 `all` 里按上下左右连成一片的那一片（BFS） */
export function connectedSpiralRoad(all: readonly Cell[], start: Cell): Cell[] {
  const key = (c: Cell) => `${c.x},${c.y}`;
  const pool = new Map<string, Cell>();
  for (const c of all) pool.set(key(c), c);
  if (!pool.has(key(start))) return [];
  const out: Cell[] = [];
  const seen = new Set<string>([key(start)]);
  const queue: Cell[] = [start];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    out.push(cur);
    for (const nb of pool.values()) {
      const k = key(nb);
      if (seen.has(k)) continue;
      if (adjacent(cur, nb)) {
        seen.add(k);
        queue.push(nb);
      }
    }
  }
  return out;
}

/** 一片格子的**最小外接正方形**的中心（格中心坐标，可落在半格）：取 x、y 的最小/最大，取大的边长，居中 */
export function minSquareCenter(cells: readonly Cell[]): { cx: number; cy: number } | null {
  if (cells.length === 0) return null;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const c of cells) {
    minX = Math.min(minX, c.x); maxX = Math.max(maxX, c.x);
    minY = Math.min(minY, c.y); maxY = Math.max(maxY, c.y);
  }
  // 每格占 [x, x+1]；外接矩形的中心（以格中心为基准：x+0.5）
  const cx = (minX + maxX + 1) / 2;
  const cy = (minY + maxY + 1) / 2;
  return { cx, cy };
}

/**
 * 从 `from` 走到 `to`，绕圆心是逆时针(+1)还是顺时针(-1)还是分不出(0)。
 *
 * 屏幕坐标 y 向下（和棋盘一致）：用方位角 `atan2(dy, dx)`，从 from 到 to 的角差
 * 在 (-π, π] 里——正 = 逆时针（数学正方向，y 向下时视觉上……见下）。
 *
 * 注意屏幕坐标系 y 向下，atan2(dy, dx) 会翻转视觉旋转感：y 向下时"屏幕上逆时针"
 * = 数学上顺时针。这里按**棋盘视觉**定：从中心看，单位在右 → 上 → 左 → 下 = 逆时针。
 * 校验：right(1,0) → up(0,-1)：atan2 从 0 到 -π/2 = -π/2（负）→ 屏幕逆时针 → 应 +1，
 * 所以 `-dAngle` 才是"屏幕逆时针为正"。实现里取 `sign = dAngle > 0 ? -1 : +1`。
 */
export function turnDirection(
  from: Cell,
  to: Cell,
  center: { cx: number; cy: number },
  lastDir: number,
): number {
  const a0 = Math.atan2(from.y + 0.5 - center.cy, from.x + 0.5 - center.cx);
  const a1 = Math.atan2(to.y + 0.5 - center.cy, to.x + 0.5 - center.cx);
  let d = a1 - a0;
  // 归到 (-π, π]
  while (d <= -Math.PI) d += Math.PI * 2;
  while (d > Math.PI) d -= Math.PI * 2;
  // 跨中心 / 太接近 180°（或 0，比如一步跨过中心）：分不出左右 → 沿用上次方向
  if (Math.abs(d) > Math.PI * 0.75) return lastDir;
  if (Math.abs(d) < 1e-6) return 0;
  // 屏幕视觉：y 向下 → 逆时针 = 数学 d < 0
  return d < 0 ? 1 : -1;
}

/** 直线一步（曼哈顿 1）才会经过的「这一格」上下左右方向 */
export function dirOfStep(from: Cell, to: Cell): { dx: number; dy: number } | null {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) + Math.abs(dy) !== 1) return null;
  return { dx, dy };
}
