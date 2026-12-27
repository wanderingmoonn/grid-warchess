// @ts-nocheck
/**
 * 「卡片能拖到旁边」（2026-12-05 步 8）。
 *
 * 纯逻辑部分用 jsdom 验：位置存的对不对、屏幕边界会不会夹住、
 * 拖过之后会不会被当成"点了一下"（剧情卡的遮罩上就靠这个不误关）。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/draggable.test.ts`
 */
import { JSDOM } from 'jsdom';
import { pathToFileURL } from 'node:url';
import { test, assert, stats } from './support.ts';
import { makeDraggable } from '../../src/ui/draggable.ts';

/** 造一个有尺寸的窗口（jsdom 默认所有元素都是 0×0，拖动的边界判断全靠它） */
function makeEnv(w = 1000, h = 800) {
  /*
   * `url` 不能省：不传的话 jsdom 是 opaque origin，`localStorage` 直接抛
   * "not available for opaque origins"，而位置记忆全靠它。
   */
  const dom = new JSDOM('<!doctype html><html><body></body></html>', {
    url: 'http://localhost/',
    pretendToBeVisual: true,
  });
  const win = dom.window;
  Object.defineProperty(win, 'innerWidth', { value: w, configurable: true });
  Object.defineProperty(win, 'innerHeight', { value: h, configurable: true });
  const el = win.document.createElement('div');
  win.document.body.appendChild(el);
  // jsdom 里 getBoundingClientRect 恒返回 0，这里按 CSS 的 left/top 自己算
  Object.defineProperty(el, 'getBoundingClientRect', {
    value: () => {
      const l = parseFloat(el.style.left) || 0;
      const t = parseFloat(el.style.top) || 0;
      return { left: l, top: t, right: l + 300, bottom: t + 100, width: 300, height: 100, x: l, y: t };
    },
  });
  return { dom, win, el };
}

/** 发一个指针事件（jsdom 没有 PointerEvent，用 MouseEvent 顶上，字段够用） */
function pointer(win, type, x, y, id = 1) {
  const e = new win.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 });
  Object.defineProperty(e, 'pointerId', { value: id });
  return e;
}

export function run() {
  console.log('\n卡片拖动');

  test('拖过之后位置留在新地方，并且记住了', () => {
    const { win, el } = makeEnv();
    el.style.left = '100px';
    el.style.top = '600px';
    const h = makeDraggable(el, 'k1');

    el.dispatchEvent(pointer(win, 'pointerdown', 150, 610));
    el.dispatchEvent(pointer(win, 'pointermove', 250, 400));
    el.dispatchEvent(pointer(win, 'pointerup', 250, 400));

    /*
     * 按下时指针在卡片顶部下方 10px（610 - 600），所以松手在 y=400 时
     * 卡片顶部 = 400 - 10 = 390。拖动的"抓住点"要一直跟着指针，不然会跳一下。
     */
    assert.equal(el.style.left, '200px', '往右 100 就该右移 100');
    assert.equal(el.style.top, '390px', '抓住点跟着指针走');
    const saved = JSON.parse(win.localStorage.getItem('k1'));
    assert.equal(saved.fromTop, 390, '记住的位置要跟着走');
    h.destroy();
  });

  test('拖不出屏幕：往左上角猛拖会被夹住', () => {
    const { win, el } = makeEnv();
    el.style.left = '100px';
    el.style.top = '300px';
    const h = makeDraggable(el, 'k2');
    el.dispatchEvent(pointer(win, 'pointerdown', 150, 310));
    el.dispatchEvent(pointer(win, 'pointermove', -500, -900));
    el.dispatchEvent(pointer(win, 'pointerup', -500, -900));
    /*
     * 卡在 8px 边距上，不会跑到视口外——跑出去就再也点不到它了
     * （手机上尤其要命，没有"把窗口拉回来"这一说）。
     */
    assert.equal(el.style.left, '8px');
    assert.equal(el.style.top, '8px');
    h.destroy();
  });

  test('拖动会清掉 CSS 的居中变换（不然位置会偏半个卡片宽）', () => {
    const { win, el } = makeEnv();
    el.style.left = '50%';
    el.style.transform = 'translateX(-50%)';
    el.style.bottom = '16px';
    const h = makeDraggable(el, 'k3');
    el.dispatchEvent(pointer(win, 'pointerdown', 500, 700));
    el.dispatchEvent(pointer(win, 'pointermove', 520, 500));
    el.dispatchEvent(pointer(win, 'pointerup', 520, 500));
    assert.equal(el.style.transform, 'none', 'transform 必须清掉');
    assert.equal(el.style.bottom, 'auto', 'bottom 必须清掉，否则和 top 打架');
    h.destroy();
  });

  test('按在按钮上不算拖动（否则按钮就点不动了）', () => {
    const { win, el } = makeEnv();
    el.style.left = '100px';
    el.style.top = '300px';
    el.innerHTML = '<button data-x="1">继续</button>';
    const h = makeDraggable(el, 'k4');
    const btn = el.querySelector('button');
    btn.dispatchEvent(pointer(win, 'pointerdown', 150, 310));
    btn.dispatchEvent(pointer(win, 'pointermove', 400, 200));
    btn.dispatchEvent(pointer(win, 'pointerup', 400, 200));
    assert.equal(el.style.left, '100px', '按在按钮上拖不该动卡片');
    h.destroy();
  });

  test('手抖 1~2px 不算拖动（手机上点一下还点得动）', () => {
    const { win, el } = makeEnv();
    el.style.left = '100px';
    el.style.top = '300px';
    const h = makeDraggable(el, 'k5');
    el.dispatchEvent(pointer(win, 'pointerdown', 150, 310));
    el.dispatchEvent(pointer(win, 'pointermove', 151, 311));
    el.dispatchEvent(pointer(win, 'pointerup', 151, 311));
    assert.equal(el.style.left, '100px', '1px 的位移不该把卡片挪走');
    h.destroy();
  });

  test('记住的位置能读回来', () => {
    const { win, el } = makeEnv();
    win.localStorage.setItem('k6', JSON.stringify({ fromRight: 100, fromTop: 200, vh: 800 }));
    const h = makeDraggable(el, 'k6');
    h.apply();
    // 视口 1000 宽、卡片 300 宽、离右 100 => left = 1000 - 100 - 300 = 600
    assert.equal(el.style.left, '600px');
    assert.equal(el.style.top, '200px');
    h.destroy();
  });

  test('视口高度差太多时，放弃记住的位置（换设备/转屏）', () => {
    const { win, el } = makeEnv(1000, 800);
    // 记的是 1400 高的屏，现在只有 800——硬按老坐标放可能整张卡在视口外
    win.localStorage.setItem('k7', JSON.stringify({ fromRight: 100, fromTop: 1200, vh: 1400 }));
    const h = makeDraggable(el, 'k7');
    h.apply();
    assert.equal(el.style.left, '', '该放弃，不该乱摆');
    h.destroy();
  });

  test('位置存不下时（隐私模式）不抛，只是回原位', () => {
    const { el } = makeEnv();
    const h = makeDraggable(el, 'k8-never-saved');
    h.apply();
    assert.equal(el.style.left, '', '没有记住的位置就什么都不摆');
    h.destroy();
  });

  test('不传 dragFrom 时整张卡都能拖', () => {
    const { win, el } = makeEnv();
    el.style.left = '100px';
    el.style.top = '300px';
    el.innerHTML = '<p>正文</p>';
    const h = makeDraggable(el, 'k9');
    el.querySelector('p').dispatchEvent(pointer(win, 'pointerdown', 150, 310));
    el.querySelector('p').dispatchEvent(pointer(win, 'pointermove', 250, 210));
    el.querySelector('p').dispatchEvent(pointer(win, 'pointerup', 250, 210));
    assert.equal(el.style.left, '200px', '按在正文上也能拖');
    h.destroy();
  });

  test('销毁之后不再响应拖动', () => {
    const { win, el } = makeEnv();
    el.style.left = '100px';
    el.style.top = '300px';
    const h = makeDraggable(el, 'k10');
    h.destroy();
    el.dispatchEvent(pointer(win, 'pointerdown', 150, 310));
    el.dispatchEvent(pointer(win, 'pointermove', 400, 100));
    el.dispatchEvent(pointer(win, 'pointerup', 400, 100));
    assert.equal(el.style.left, '100px', '解绑之后不该再动');
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
