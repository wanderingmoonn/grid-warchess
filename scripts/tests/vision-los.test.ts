// @ts-nocheck
/**
 * 核心视野更新 · 视线遮挡的几何用例（2026-12-16，第 1 步）。
 *
 * 这一步只做**超覆盖直线**（`src/core/sight.ts` 的 `visionLineCells`）：
 * 从观察者到目标格，线经过哪些格子、按什么顺序。不碰规则、不碰局面。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/vision-los.test.ts`
 */
import { pathToFileURL } from 'node:url';
import { test, assert, stats } from './support.ts';
import { visionLineCells } from '../../src/core/sight.ts';

const fmt = (cells) => cells.map((c) => `${c.x},${c.y}`).join(' ');

export function run() {
  console.log('\n视野遮挡 · 超覆盖直线');

  test('起点＝终点：只剩这一格', () => {
    assert.deepEqual(visionLineCells(3, 4, 3, 4), [{ x: 3, y: 4 }]);
  });

  test('水平 / 竖直：一条直线，首尾都在', () => {
    assert.equal(fmt(visionLineCells(1, 2, 5, 2)), '1,2 2,2 3,2 4,2 5,2');
    assert.equal(fmt(visionLineCells(2, 5, 2, 1)), '2,5 2,4 2,3 2,2 2,1');
  });

  test('45° 对角：正好穿格角，对角格全都算经过', () => {
    assert.equal(fmt(visionLineCells(0, 0, 3, 3)), '0,0 1,1 2,2 3,3');
    assert.equal(fmt(visionLineCells(0, 0, 2, 2)), '0,0 1,1 2,2');
    assert.equal(fmt(visionLineCells(3, 3, 0, 0)), '3,3 2,2 1,1 0,0', '反向也一样');
  });

  test('不穿夹角：两格夹角处两侧的格子都算经过（超覆盖，不是只挑一格）', () => {
    /*
     * 从 (0,0) 到 (2,1)：线在跨 x=1.5 的同一刻也跨过 y 的 1 那条格界 → 穿格角。
     * 超覆盖要把夹角两侧的 (1,0) 和 (1,1) 都算进来（普通 Bresenham 只挑一格）。
     */
    const cells = visionLineCells(0, 0, 2, 1);
    const set = new Set(cells.map((c) => `${c.x},${c.y}`));
    assert.ok(set.has('1,0') && set.has('1,1'), `穿格角的两格都要算：${fmt(cells)}`);
    assert.equal(cells.length, 4, `从 (0,0) 到 (2,1) 超覆盖是 4 格：${fmt(cells)}`);
    assert.deepEqual(cells[0], { x: 0, y: 0 });
    assert.deepEqual(cells[cells.length - 1], { x: 2, y: 1 });
  });

  test('不是格角的地方：经过的格子连着的、不跳过', () => {
    // (0,0) → (4,2)：斜率 1/2，经过 (1,0)、(1,1)、(2,1)、(3,1)、(3,2)、(4,2)
    const cells = visionLineCells(0, 0, 4, 2);
    const keys = new Set(cells.map((c) => `${c.x},${c.y}`));
    assert.ok(keys.has('1,0') && keys.has('1,1'), `(1,0) 和 (1,1) 都得经过：${fmt(cells)}`);
    assert.equal(cells.length, 7, `(0,0)→(4,2) 超覆盖 7 格：${fmt(cells)}`);
    for (let i = 1; i < cells.length; i++) {
      const a = cells[i - 1], b = cells[i];
      assert.ok(Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)) === 1, `第 ${i} 步跳格了`);
    }
  });

  test('往回走 / 斜着走：方向对称，正反互为倒序', () => {
    const a = visionLineCells(5, 7, 1, 3);
    const b = visionLineCells(1, 3, 5, 7);
    assert.deepEqual(a[0], { x: 5, y: 7 });
    assert.deepEqual(a[a.length - 1], { x: 1, y: 3 });
    assert.equal(a.length, b.length, '正反两条线经过的格子数一样');
    assert.equal(fmt(a), fmt([...b].reverse()), '正反两条线互为倒序');
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
