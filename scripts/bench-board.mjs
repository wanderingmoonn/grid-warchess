/**
 * node --experimental-strip-types scripts/bench-board.mjs [dist] [16|64] [采样帧数] [CPU 倍率]
 * Playwright 可选安装。UI_SHOT_BROWSER 指向 Chromium 系浏览器，WARCHESS_PLAYWRIGHT 可指定本地依赖路径。
 * 记录浏览器 rAF 间隔与同步输入分开计时，独立于服务器 bench-room-turns。不要并行跑构建。
 */
import assert from 'node:assert/strict';
import { cpus } from 'node:os';
import { playBrowser } from './lib/play-browser.mjs';
import { playSample, quantiles } from './lib/play-sample.mjs';

const [folder = 'dist', geometry = '64', frames = '60', rate = '1'] = process.argv.slice(2);
const size = Number(geometry), count = Number(frames), throttle = Number(rate);
assert.ok(Number.isInteger(count) && count >= 10);
assert.ok(throttle >= 1 && throttle <= 8);
const sample = playSample(size);
await playBrowser(async ({ client, service, version }) => {
  const room = await service.open(sample);
  const { page, join, errors } = await client(folder, { throttle, measureCamera: true });
  await join(room, 'A');
  const shadow = page.locator('[data-act=board-view][data-id=shadow]').first();
  if (size === 64) {
    await shadow.evaluate(button => button.click());
    await page.waitForSelector('[data-act=board-view][data-id=shadow].pinned');
  }
  await page.waitForTimeout(600);
  const report = await page.evaluate(async count => {
    const scroll = document.querySelector('#board-scroll'), canvas = document.querySelector('canvas.angled-board');
    const state = window.__rogueTest.state();
    const before = JSON.stringify(state.overlays?.shadow);
    const next = () => new Promise(resolve => requestAnimationFrame(() => resolve(performance.now())));
    const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
    const capture = scroll.setPointerCapture.bind(scroll);
    scroll.setPointerCapture = id => { if (id !== 999) capture(id); };
    function pointer(type, button, x, y = 360) {
      const target = button < 0 ? canvas : scroll;
      target.dispatchEvent(new PointerEvent('pointer' + type, { button,
        buttons: type === 'up' || button < 0 ? 0 : button === 2 ? 2 : 1,
        clientX: x, clientY: y, pointerId: 999, bubbles: true, cancelable: true, pointerType: 'mouse' }));
      // 合成的 PointerEvent 不自动派发兼容鼠标事件。游戏用 mousemove 做格心命中和悬停提示。
      if (button < 0) canvas.dispatchEvent(new MouseEvent('mousemove', { clientX: x, clientY: y, bubbles: true }));
    }
    const ctx = CanvasRenderingContext2D.prototype;
    let stamps = 0, paints = 0;
    const clear = ctx.clearRect;
    ctx.clearRect = function (...args) {
      if (this.canvas === canvas) paints++;
      else if (this.canvas.width < 350) stamps++;
      return clear.apply(this, args);
    };
    const records = {};
    const pos = () => window.__boardPoint.of(Math.floor(state.w / 2) + 2, Math.floor(state.h / 2));
    const dims = () => [canvas.width, canvas.height, canvas.clientWidth, canvas.clientHeight];
    const initial = dims();
    async function measure(name, button) {
      const base = scroll.scrollLeft, before = pos(), frame = [], dispatch = [];
      if (button >= 0) pointer('down', button, 480);
      let last = await next(), x = 480, changed = false;
      const sign = base > 124 ? 1 : -1;
      // 边缘往返，保持指针在视区内，预热四帧。
      for (let i = 1; i <= count + 4; i++) {
        const travel = 48 - Math.abs((i % 96) - 48);
        x = 480 + sign * 6 * travel;
        const t = performance.now();
        if (button >= 0) pointer('move', button, x);
        if (name === 'hover') pointer('move', -1, 380 + 7 * travel, 355 + Math.round(Math.sin(i / 3) * 40));
        const cost = performance.now() - t, now = await next();
        if (i === 4) {
          stamps = paints = 0;
          if (button >= 0) changed = JSON.stringify(before) !== JSON.stringify(pos());
        }
        if (i > 4) {
          frame.push(now - last);
          if (button >= 0 || name === 'hover') dispatch.push(cost);
        }
        last = now;
      }
      const distance = scroll.scrollLeft - base;
      const result = { frame, dispatch, stamps, paints, distance };
      if (button >= 0) {
        pointer('up', button, x);
        result.settle = Math.round((await next()) - last);
      }
      await delay(350);
      result.pointChanged = changed || JSON.stringify(before) !== JSON.stringify(pos());
      records[name] = result;
    }
    await measure('idle', -1);
    document.querySelector('[data-act=zoom-in]').click();
    await delay(600);
    const zoomed = dims();
    await measure('zoomed', -1);
    await measure('hover', -1);
    await measure('pan', 0);
    await measure('orbit', 2);
    await measure('settled', -1);
    ctx.clearRect = clear;
    return { initial, zoomed, viewport: [innerWidth, innerHeight], motion: document.documentElement.dataset.motion,
      visible: state.units.length, fog: state.fog, shadow: state.overlays?.shadow?.length ?? 0,
      shadowUnchanged: before === JSON.stringify(window.__rogueTest.state().overlays?.shadow),
      records };
  }, count);
  const { records, ...info } = report;
  for (const [name, row] of Object.entries(records)) {
    row.frame = quantiles(row.frame);
    row.dispatch = quantiles(row.dispatch);
    console.error(name, row.frame.p50, row.frame.p95, row.stamps, row.distance, row.pointChanged);
  }
  console.error(JSON.stringify(info));
  assert.deepEqual(errors, []);
  assert.equal(report.fog, true);
  assert.equal(report.motion, 'full');
  assert.ok(report.zoomed[2] > report.initial[2]);
  if (size === 64) {
    assert.ok(await shadow.evaluate(button => button.classList.contains('pinned')));
    assert.ok(report.shadow && report.shadowUnchanged);
    assert.ok(records.pan.pointChanged && records.orbit.pointChanged);
  }
  console.log(JSON.stringify({ version, size, seed: sample.seed, units: sample.units.length,
    throttle, cpu: cpus()[0]?.model, ...info, records }, null, 2));
});
