/** 坐标从左上角 A1 起，超过 26 列的宽地图继续用 AA、AB。 */
export function gridLabel(x: number, y: number): string {
  let column = '';
  for (let n = x + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    column = String.fromCharCode(65 + (n - 1) % 26) + column;
  }
  return column + (y + 1);
}
