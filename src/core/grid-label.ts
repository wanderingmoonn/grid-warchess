/** 坐标从左上角 A1 起，超过 26 列的宽地图继续用 AA、AB。 */
export function gridLabel(x: number, y: number): string {
  let column = '';
  for (let n = x + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    column = String.fromCharCode(65 + (n - 1) % 26) + column;
  }
  return column + (y + 1);
}

/** 目标描述、旗标与格子提示共用 A1 坐标。 */
export function gridRange({ x0, y0, x1, y1 }: { x0: number; y0: number; x1: number; y1: number }): string {
  const start = gridLabel(x0, y0);
  return x0 === x1 && y0 === y1 ? start : start + '–' + gridLabel(x1, y1);
}
