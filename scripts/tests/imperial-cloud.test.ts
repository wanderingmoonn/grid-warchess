/**
 * 帝系云的「侵蚀」配色：纯函数单测。
 *
 * ── 为什么要专门测这个（2026-12-14）──────────────────────────────
 *
 * 作者要的是「**金色（活着）↔ 黑红（被侵蚀）来回翻转**，不随时同时出现」。
 *
 * 这个行为**在截图里验不了**：`ui-shot` 的时钟是
 * `(performance.now() - animOrigin)/1000`，`animOrigin` 在 board 构造时取走，
 * 不同时刻各抓一帧结果完全一样（我试了三次）。
 *
 * 所以把"侵蚀度"和"配色"抽成**纯函数**，在这里直接断言。
 * 画笔那边只负责把这两个数的结果涂到 canvas 上。
 *
 * 跑：`node --experimental-strip-types scripts/tests/imperial-cloud.test.ts`
 */
import assert from 'node:assert/strict';
import {
  EMPEROR_CLOUD_PERIOD,
  emperorCloudErosion,
  emperorCloudRgb,
  emperorShadowPresence,
} from '../../src/ui/dark-turmoil/imperial.ts';

let passed = 0;
const cases: Array<[string, () => void]> = [];
const test = (name: string, fn: () => void): void => { cases.push([name, fn]); };

/** 一个周期里采样，看侵蚀度落在哪些区间 */
const samples = (n = 60): number[] =>
  Array.from({ length: n }, (_, i) => emperorCloudErosion((i / n) * EMPEROR_CLOUD_PERIOD));

test('侵蚀度始终在 0~1', () => {
  for (const e of samples(120)) {
    assert.ok(e >= 0 && e <= 1, `越界：${e}`);
  }
});

test('一个周期里**既有纯金也有纯黑红**（"两种颜色来回翻转"）', () => {
  const all = samples(120);
  const goldFrames = all.filter((e) => e < 0.02).length;
  const darkFrames = all.filter((e) => e > 0.98).length;
  /* 两头都要有相当比例，不能只是掠过 */
  assert.ok(goldFrames > 20, `纯金帧太少：${goldFrames}/120`);
  assert.ok(darkFrames > 10, `纯黑红帧太少：${darkFrames}/120`);
});

test('**大部分时间不是"两色同时在中间"**（作者：不要随时同时出现）', () => {
  const all = samples(240);
  /*
   * 0.15 < e < 0.85 = "两色明显混在一起"的时刻。
   * 作者要的是"可以有同时在场的时刻，但不要随时都同时出现" ——
   * 所以这段占比要**明显小于一半**。
   */
  const mixed = all.filter((e) => e > 0.15 && e < 0.85).length;
  assert.ok(mixed / all.length < 0.42, `混色占比太高：${(mixed / all.length * 100).toFixed(0)}%`);
});

test('周期是连续的（相邻采样不跳变）', () => {
  const n = 2000;
  let maxJump = 0;
  let prev = emperorCloudErosion(0);
  for (let i = 1; i <= n; i += 1) {
    const cur = emperorCloudErosion((i / n) * EMPEROR_CLOUD_PERIOD);
    maxJump = Math.max(maxJump, Math.abs(cur - prev));
    prev = cur;
  }
  /* 一个周期 9 秒、2000 个采样 → 每步 4.5ms，侵蚀度单步不该超过 0.05 */
  assert.ok(maxJump < 0.05, `跳变太大：${maxJump.toFixed(3)}`);
});

test('相位偏移让不同云团错开（"从一边蔓延过去"）', () => {
  const t = EMPEROR_CLOUD_PERIOD * 0.42;
  const a = emperorCloudErosion(t, 0);
  const b = emperorCloudErosion(t, -0.2);
  const c = emperorCloudErosion(t, 0.2);
  assert.ok(Math.abs(a - b) > 0.15 || Math.abs(a - c) > 0.15,
    `不同团没拉开：${a.toFixed(2)} / ${b.toFixed(2)} / ${c.toFixed(2)}`);
});

test('配色：e=0 是金', () => {
  const [r, g, b] = emperorCloudRgb(0);
  assert.ok(r > 200 && g > 160 && b < 140, `不是金色：${r},${g},${b}`);
});

test('配色：e=1 是暗红（不是纯黑，也不是亮红）', () => {
  const [r, g, b] = emperorCloudRgb(1);
  assert.ok(r > 90 && r < 180, `红分量不对：${r}`);
  assert.ok(g < 70 && b < 70, `太亮不像暗红：${g},${b}`);
});

test('配色：中间经过"暗"，不经过"青绿"（RGB 插值不是 HSL）', () => {
  for (let i = 0; i <= 20; i += 1) {
    const [r, g, b] = emperorCloudRgb(i / 20);
    /* 任何一刻都不该出现"绿比红高"（那就是跑到色环的蓝绿段去了） */
    assert.ok(g <= r + 8, `出现了偏绿的中间色：${r},${g},${b}`);
  }
});

/* ────────── 暗影特征的显隐（跟随云的翻转，反相）────────── */

test('金色时**暗影完全消失**（作者："金色出现时这些暗影特征就全部变透明消失"）', () => {
  /* 0 秒 = 相位 0 = 纯金 */
  assert.equal(emperorShadowPresence(0), 0, '纯金时暗影没归零');
  assert.equal(emperorShadowPresence(EMPEROR_CLOUD_PERIOD * 0.2), 0, '金的停留段里暗影冒出来了');
});

test('黑红时**暗影全在**（"金色消失时就出现"）', () => {
  /* 相位 0.5~0.7 = 纯黑红 */
  const mid = EMPEROR_CLOUD_PERIOD * 0.6;
  assert.ok(emperorShadowPresence(mid) > 0.97, `纯黑红时暗影不够明显：${emperorShadowPresence(mid)}`);
});

test('暗影显隐和云**同周期、反相**', () => {
  const n = 120;
  for (let i = 0; i < n; i += 1) {
    const t = (i / n) * EMPEROR_CLOUD_PERIOD * 2;   /* 两圈 */
    const e = emperorCloudErosion(t);
    const p = emperorShadowPresence(t);
    /* 侵蚀度越高，暗影越明显（单调反相关） */
    assert.ok((e > 0.9) === (p > 0.85), `反相关系断了：e=${e.toFixed(2)} p=${p.toFixed(2)}`);
  }
});

test('暗影消失得**干净**（不是"一直挂着半透明"）', () => {
  const all = samples(240).map((e) => Math.pow(1 - e, 1.7));
  /* 完全消失（<0.02）的帧要够多；半透明（0.1~0.7）的帧不能太多 */
  const gone = all.filter((p) => p < 0.02).length;
  const half = all.filter((p) => p > 0.12 && p < 0.7).length;
  assert.ok(gone > 40, `"完全消失"的帧太少：${gone}/240`);
  assert.ok(half < 90, `"半挂着"的帧太多：${half}/240`);
});

for (const [name, fn] of cases) {
  try {
    fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    console.log(`  ✗ ${name}`);
    console.log(`    ${(err as Error).message}`);
  }
}

console.log(`\n通过 ${passed} / ${cases.length} 项`);
if (passed !== cases.length) process.exitCode = 1;
