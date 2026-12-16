/**
 * 视线遮挡：纯几何（2026-12-16，「核心视野更新」第 1 步）。
 *
 * ── 这个文件是干什么的 ─────────────────────────────────────────────
 *
 * 以前的视野是**纯圆**：`query.ts` 的 `inVisionRange` 一算，圆里全亮。
 * 这一版开始要「被挡住就看不见」：从观察者拉一条线到目标格，线上的格子
 * 按高度挡住视线。这个文件只放**格子直线怎么画**（超覆盖），
 * 不碰规则、不碰局面，谁都能 import。
 *
 * ── 超覆盖（supercover）是什么 ──────────────────────────────────────
 *
 * 格子直线只保证"线经过的格子"是连着的；**超覆盖**再多保证一件事：
 * 线从哪两格的夹角穿过去，那两格**都算经过**。
 *
 * 不超覆盖的写法（普通 Bresenham）在两格夹角处只挑其中一格，于是
 * "对角线上的墙"会漏挡——线从两堵墙的夹缝里穿过去了。超覆盖把夹角
 * 两侧的格子都算进来，就不会漏。
 *
 * 做法是沿线上参数 t 逐格前进（Amanatides–Woo 的格子遍历）：
 *   · 每走一步只跨过一条格边（横边或竖边）；
 *   · 横竖两条边在同一刻跨过（正好穿过格角）→ 这一次把**对角线那一格**
 *     也加进来，这就是超覆盖多出来的那一格。
 *
 * 比较"先跨哪条边"全用整数交叉相乘，**不用浮点**——否则正好穿格角的那种
 * 情况会被舍入误差判成不相等（超覆盖就丢了）。
 *
 * 返回的格子**按从起点到终点的顺序**，首尾都包含。
 */

/** 一格坐标 */
export interface SightCell {
  x: number;
  y: number;
}

/**
 * 从 (x0, y0) 到 (x1, y1) 的**超覆盖**格子直线（首尾都包含、按顺序）。
 *
 * 纯函数，不读局面。起点＝终点返回只剩这一格。
 * 允许负坐标 / 任意方向（调用方自己保证在图内）。
 */
export function visionLineCells(x0: number, y0: number, x1: number, y1: number): SightCell[] {
  const out: SightCell[] = [{ x: x0, y: y0 }];
  if (x0 === x1 && y0 === y1) return out;

  const dx = x1 - x0;
  const dy = y1 - y0;
  const adx = Math.abs(dx);
  const ady = Math.abs(dy);
  const sx = dx > 0 ? 1 : dx < 0 ? -1 : 0;
  const sy = dy > 0 ? 1 : dy < 0 ? -1 : 0;

  // 纯横 / 纯竖：直线就是两步之内各自走一格
  if (ady === 0) {
    for (let x = x0 + sx; x !== x1 + sx; x += sx) out.push({ x, y: y0 });
    return out;
  }
  if (adx === 0) {
    for (let y = y0 + sy; y !== y1 + sy; y += sy) out.push({ x: x0, y });
    return out;
  }

  /*
   * 一般情形：从格子中心 (x0+0.5, y0+0.5) 走到 (x1+0.5, y1+0.5)。
   *
   * 跨竖边的参数：tx = (2*xStep + 1) / (2*adx)   （xStep 从 1 起）
   * 跨横边的参数：ty = (2*yStep + 1) / (2*ady)
   * 比较 tx 与 ty ⇔ 比较 (2*xStep+1)*ady 与 (2*yStep+1)*adx —— 全是整数。
   */
  let x = x0;
  let y = y0;
  let xStep = 0;
  let yStep = 0;

  while (x !== x1 || y !== y1) {
    const tx = (2 * xStep + 1) * ady;
    const ty = (2 * yStep + 1) * adx;
    const canX = x !== x1;
    const canY = y !== y1;

    let doX: boolean;
    let doY: boolean;
    if (!canY) {
      doX = true;
      doY = false;
    } else if (!canX) {
      doX = false;
      doY = true;
    } else if (tx < ty) {
      doX = true;
      doY = false;
    } else if (tx > ty) {
      doX = false;
      doY = true;
    } else {
      // 正好穿过格角：横竖两条边一起跨，对角那一格自然落在中间
      doX = true;
      doY = true;
    }

    if (doX) {
      x += sx;
      xStep += 1;
    }
    if (doY) {
      y += sy;
      yStep += 1;
    }
    out.push({ x, y });
  }
  return out;
}
