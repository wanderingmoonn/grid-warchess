/**
 * 斜俯视棋盘：**真的跑一遍 draw()**。
 *
 * ── 为什么需要这个文件 ──────────────────────────────────────
 *
 * 2026-12-03 实机报错 `Cannot access 'FACE_SECTION' before initialization`，
 * 而 1103 条规则测试 + 385 条界面测试**全绿**。原因是：jsdom 没有
 * `CanvasRenderingContext2D`，`createAngledBoard` 会直接 return null，
 * 于是冒烟测试只验到"降级不炸"，**一行绘制代码都没跑过**。
 *
 * 这里造一个极简的 2D 上下文替身，让 `draw()` 真的从头跑到尾：
 *   · TDZ、初始化顺序、闭包引用错这类错，只有真跑才会暴露；
 *   · 用一局**故意有高差**的地图（一半台地），保证"侧面剖面"那条路径被走到——
 *     那就是本次出问题的那条路。
 *
 * 跑法：`node --experimental-strip-types scripts/tests/ui/angled-smoke.ts`，
 * 或者由 `scripts/test-rules.ts` 一起跑（那里调 `run()`）。
 */

import { JSDOM } from 'jsdom';
import assert from 'node:assert/strict';
import { createAngledBoard } from '../../../src/ui/angled-board.ts';
import { createMatch, DEFAULT_CONFIG } from '../../../src/core/setup.ts';
import { playerView } from '../../../src/core/fog.ts';

/**
 * 什么都吞的画布上下文：只需要"不抛错"，不需要真画。
 *
 * `fills` 传进来时，每次 `fill()` 都把当时的 `fillStyle` 记一笔——
 * 用来数"雾罩了几次"（见文件末尾的迷雾回归用例）。不传就完全不记录。
 */
function makeCanvas(doc: Document, fills?: string[]): HTMLCanvasElement {
  const noop = (): void => {};
  // 画布和路径都只替换当前测试窗口的实现。像素、轮廓和选中顺序由浏览器 unit-outline 用例检查。
  const win = doc.defaultView!;
  Object.assign(win, {
    CanvasRenderingContext2D: function () {},
    Path2D: class {
      roundRect = noop;
      rect = noop;
      moveTo = noop;
      lineTo = noop;
      closePath = noop;
      addPath = noop;
    },
  });
  // 离屏画布没有像素缓冲，继续走直接绘制路径，避免 jsdom 对每张画布输出未实现警告。
  Object.defineProperty(win.HTMLCanvasElement.prototype, 'getContext', { value: () => null, writable: true });
  const canvas = doc.createElement('canvas');
  let fillStyle = '';
  const ctx = new Proxy(
    {},
    {
      get: (_t, key) => {
        if (key === 'canvas') return canvas;
        if (key === 'fillStyle') return fillStyle;
        if (key === 'measureText') return () => ({ width: 10 });
        if (key === 'createLinearGradient' || key === 'createRadialGradient' || key === 'createPattern') {
          return () => ({ addColorStop: noop });
        }
        if (key === 'getImageData' || key === 'createImageData') {
          return () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 });
        }
        if (key === 'fill' && fills) return () => { fills.push(fillStyle); };
        return noop;
      },
      set: (_t, key, value) => {
        if (key === 'fillStyle') fillStyle = value as string;
        return true;
      },
    },
  ) as unknown as CanvasRenderingContext2D;
  (canvas as unknown as { getContext: () => CanvasRenderingContext2D }).getContext = () => ctx;
  Object.defineProperty(canvas, 'width', { value: 800, writable: true });
  Object.defineProperty(canvas, 'height', { value: 600, writable: true });
  Object.defineProperty(canvas, 'isConnected', { value: true });
  (canvas as unknown as { getBoundingClientRect: () => DOMRect }).getBoundingClientRect = () =>
    ({ x: 0, y: 0, width: 800, height: 600, top: 0, left: 0, right: 800, bottom: 600, toJSON: () => ({}) }) as DOMRect;
  return canvas;
}

export function run(): void {
  const dom = new JSDOM('<!doctype html><div></div>');
  const canvas = makeCanvas(dom.window.document);

  const board = createAngledBoard(canvas);
  assert.ok(board, '画布有了，就不该降级成 null');

  /* 建一局：故意把左半边抬成台地 → 相邻格有 2 层落差 → 一定会走"侧面剖面" */
  function sceneWithCliffs() {
    const s = createMatch({ ...DEFAULT_CONFIG, expansionIds: [] }, 4242);
    s.fog = false;
    s.current = 'A';
    const half = Math.floor(s.w / 2);
    for (let i = 0; i < s.tiles.length; i += 1) {
      if (i % s.w < half) s.tiles[i]!.terrain = 'plateau';
    }
    return s;
  }

  const view = playerView(sceneWithCliffs(), 'A');
  assert.doesNotThrow(
    () => board.draw(view),
    'draw() 不该抛错——这里跑的是真实绘制路径，包括侧面剖面',
  );

  /* 再画一遍"同一张图"：第二次走缓存分支，也要稳 */
  assert.doesNotThrow(() => board.draw(view), '第二次 draw 也不该抛');

  console.log('  ok   斜俯视棋盘：真实跑一遍 draw()（含斜面剖面）不抛错');

  /*
   * ── 迷雾：看不见的格子必须真的被罩上雾 ──────────────────────────
   *
   * 2026-12-04 用户报"平原和丘陵的迷雾没了"。根因是 2026-12-03 步 6
   * （e4ec71c5）把 if-else 链搬成 `TERRAIN_ART` 表时，链尾那句
   * `if (dark) polygon(...FOG_SHADE)` 被搬成表里的 `after: paintFogShade`，
   * **但绘制主循环里从来没调用过 `after`**。
   *
   * 上面那条 `doesNotThrow` 抓不住它：少罩一层雾不会抛错，测试照样绿。
   * 所以这里**数次数**——这才是"雾还在不在"。
   *
   * 判据不写死绝对数（场景一改就得跟着改），而是：
   *   · 整图铺一种地形、只留 1 格可见 → 每个暗格都得罩一层；
   *   · 所以"罩雾次数"必须 ≥ 暗格数，且跟亮着的格数无关。
   * 修前是 24（只剩侧壁），修后是 167（远超 143 个暗格）。
   */
  const FOG_RE = /13,\s*20,\s*28,\s*0\.54/; // FOG_SHADE 的 rgba
  function fogCount(terrain: string): { shades: number; dark: number } {
    const fills: string[] = [];
    const c = makeCanvas(new JSDOM('<!doctype html><div></div>').window.document, fills);
    const b = createAngledBoard(c, { cacheGround: false })!;
    const s = createMatch({ ...DEFAULT_CONFIG, expansionIds: [] }, 4242);
    s.fog = true;
    s.current = 'A';
    for (const tile of s.tiles) tile.terrain = terrain as never;
    const v = playerView(s, 'A');
    // 只留第 0 格可见，其余全在雾里（playerView 的别名字段也要一起改）
    v.visible = [0];
    (v as { visibleByBoard: Record<string, number[]> }).visibleByBoard = { earth: [0] } as never;
    b.draw(v);
    return { shades: fills.filter((f) => FOG_RE.test(f)).length, dark: s.w * s.h - 1 };
  }

  for (const terrain of ['plain', 'hill', 'plateau', 'valley', 'marsh']) {
    const { shades, dark } = fogCount(terrain);
    assert.ok(
      shades >= dark,
      `迷雾回归：${terrain} 有 ${dark} 个暗格，却只罩了 ${shades} 层雾——`
      + '是不是 TERRAIN_ART 表里的 `after: paintFogShade` 又没被调用了？',
    );
  }
  console.log('  ok   斜俯视棋盘：雾里的平原/丘陵/台地/谷地/沼泽顶面都罩了雾');

  /*
   * ── 城内驻军点选优先（2026-12-13）───────────────────────────────
   * 城内有驻军的格必须返回该格且不带 cityId（选中驻军、悬停不跳格），
   * 空城格返回该空城格坐标且带 cityId（点开城市，悬停跟随实际格位）。
   */
  {
    const c = makeCanvas(new JSDOM('<!doctype html><div></div>').window.document);
    const b = createAngledBoard(c, { cacheGround: false })!;
    const s = createMatch({ ...DEFAULT_CONFIG, expansionIds: [] }, 4242);
    s.fog = false;
    s.current = 'A';
    const city = s.cities.find((entry) => entry.owner === 'A')!;
    const occ = { x: city.x, y: city.y };
    const emp = { x: city.x + 1, y: city.y + 1 };
    s.units = [{ id: 'g1', owner: 'A', type: 'militia', x: occ.x, y: occ.y, hp: 20, kills: 0, moved: false, acted: false }];
    b.draw(playerView(s, 'A'));
    const [ox, oy] = b.marker(occ.x, occ.y);
    const [ex, ey] = b.marker(emp.x, emp.y);
    const hitOcc = b.pick(ox * 800, oy * 600);
    const hitEmp = b.pick(ex * 800, ey * 600);
    assert.deepEqual(hitOcc, { x: occ.x, y: occ.y }, '点选城内驻军格不应误命中 cityId 或跳格');
    assert.deepEqual(hitEmp, { x: emp.x, y: emp.y, cityId: city.id }, '点选空城格应精确命中该格并带 cityId');
    console.log('  ok   斜俯视棋盘：城内驻军格与空城格命中分离，不误选城市');
  }

  /*
   * ── 旋转视角时 overlay 不该对每个遮挡面各调一次 clip（2026-12-15）──
   *
   * 用户报：射程内有很多敌方单位时，旋转视角会变得很卡。
   * 根因：高亮/威胁格每个 overlay 都把身前每个遮挡面（兵模轮廓/地块/城）
   * 拆成一个 Path2D 再各调一次 ctx.clip()。射程格一多、身前又压着兵模，
   * 一帧上千次 clip。现在合并成一个裁剪路径，一次 clip。
   *
   * 回归判据：512 个威胁格 + 全部敌方单位 → 一次 setCamera（重绘）里
   * `clip` 的调用次数应当 ≤ overlay 数（一次一个），而不是随遮挡面数爆炸。
   * 数 clip 调用的同时也要确认画面还画了东西（fill 次数 > 0）。
   */
  {
    let clipCalls = 0;
    let fillCalls = 0;
    const noop = (): void => {};
    const win = new JSDOM('<!doctype html><div></div>').window;
    Object.assign(win, {
      CanvasRenderingContext2D: function () {},
      Path2D: class { roundRect = noop; rect = noop; moveTo = noop; lineTo = noop; closePath = noop; addPath = noop; },
    });
    Object.defineProperty(win.HTMLCanvasElement.prototype, 'getContext', { value: () => null, writable: true });
    const canvas = win.document.createElement('canvas');
    const ctx = new Proxy({}, {
      get: (_t, key) => {
        if (key === 'canvas') return canvas;
        if (key === 'measureText') return () => ({ width: 10 });
        if (key === 'createLinearGradient' || key === 'createRadialGradient' || key === 'createPattern') return () => ({ addColorStop: noop });
        if (key === 'getImageData' || key === 'createImageData') return () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 });
        if (key === 'clip') return () => { clipCalls += 1; };
        if (key === 'fill') return () => { fillCalls += 1; };
        return noop;
      },
      set: () => true,
    }) as unknown as CanvasRenderingContext2D;
    (canvas as unknown as { getContext: () => CanvasRenderingContext2D }).getContext = () => ctx;
    Object.defineProperty(canvas, 'width', { value: 800, writable: true });
    Object.defineProperty(canvas, 'height', { value: 600, writable: true });
    Object.defineProperty(canvas, 'isConnected', { value: true });
    (canvas as unknown as { getBoundingClientRect: () => DOMRect }).getBoundingClientRect =
      () => ({ x: 0, y: 0, width: 800, height: 600, top: 0, left: 0, right: 800, bottom: 600, toJSON: () => ({}) }) as DOMRect;

    const b = createAngledBoard(canvas)!;
    const s = createMatch({ ...DEFAULT_CONFIG, expansionIds: [], size: 16 }, 7);
    s.fog = false;
    s.current = 'A';
    const mine = s.units.find((u) => u.owner === 'A')!;
    const ui = {
      selectedId: mine.id,
      reach: Array.from({ length: 80 }, (_, i) => i),
      targets: s.units.filter((u) => u.owner === 'B').map((u) => u.id),
      threat: Array.from({ length: 512 }, (_, i) => i),
      siegeTargets: [] as string[],
      selectedCityId: null,
      placeable: [], tutorialTiles: [], marqueeTiles: [],
      me: 'A',
    } as unknown as Parameters<typeof b.draw>[1];
    b.draw(playerView(s, 'A'), ui);
    clipCalls = 0;
    fillCalls = 0;
    b.setCamera({ yaw: 0.7 });
    const overlays = 512 + 80 + s.units.length + 1;
    assert.ok(clipCalls > 0, '重绘时应当仍有裁剪（遮挡面存在）');
    assert.ok(clipCalls <= overlays + 8, `一次旋转里 clip 调用 ${clipCalls} 次，超过 overlay 数（${overlays}）——遮挡面又被逐个裁了`);
    assert.ok(fillCalls > 0, '重绘后应当画了东西');
    console.log('  ok   斜俯视棋盘：射程内很多敌方单位时，旋转重绘的 clip 合并成每个 overlay 一次');
  }

  /*
   * ── 合并裁剪路径里 rect 只能加一次（2026-12-15 用户实机）────────────────
   *
   * 用户报：「旋转停下来之后地上显示的可移动格子和可攻击格子消失了很多格子」。
   *
   * 上一版把每个遮挡面的 rect + 轮廓都 `addPath` 进同一个 evenodd 路径——于是
   * 同一个 rect 被加了 N 次（N = 该格前面的遮挡面数）。evenodd 数穿越次数：
   * rect 内、轮廓外的点穿越 N 次，N 为偶数时（格子前面正好 2 个/4 个兵模）
   * 判成「在裁剪区外」→ **整个格子的高亮被裁掉、消失**。
   *
   * 判据：任何用来 clip 的 Path2D，`rect()` 最多只能调用一次（那一个外框），
   * 其余都是遮挡轮廓。原来会看到 rectCalls = blockers 数（2、3、4…）。
   */
  {
    const noop = (): void => {};
    const win = new JSDOM('<!doctype html><div></div>').window;
    const allPaths: Array<{ rectCalls: number; addPaths: number }> = [];
    class FakePath2D {
      rectCalls = 0;
      addPaths = 0;
      constructor() { allPaths.push(this as unknown as { rectCalls: number; addPaths: number }); }
      roundRect = noop; rect = () => { this.rectCalls += 1; };
      moveTo = noop; lineTo = noop; closePath = noop;
      addPath = () => { this.addPaths += 1; };
    }
    Object.assign(win, { CanvasRenderingContext2D: function () {}, Path2D: FakePath2D });
    Object.defineProperty(win.HTMLCanvasElement.prototype, 'getContext', { value: () => null, writable: true });
    const canvas = win.document.createElement('canvas');
    const ctx = new Proxy({}, {
      get: (_t, key) => {
        if (key === 'canvas') return canvas;
        if (key === 'measureText') return () => ({ width: 10 });
        if (key === 'createLinearGradient' || key === 'createRadialGradient' || key === 'createPattern') return () => ({ addColorStop: noop });
        if (key === 'getImageData' || key === 'createImageData') return () => ({ data: new Uint8ClampedArray(4), width: 1, height: 1 });
        return noop;
      },
      set: () => true,
    }) as unknown as CanvasRenderingContext2D;
    (canvas as unknown as { getContext: () => CanvasRenderingContext2D }).getContext = () => ctx;
    Object.defineProperty(canvas, 'width', { value: 800, writable: true });
    Object.defineProperty(canvas, 'height', { value: 600, writable: true });
    Object.defineProperty(canvas, 'isConnected', { value: true });
    (canvas as unknown as { getBoundingClientRect: () => DOMRect }).getBoundingClientRect =
      () => ({ x: 0, y: 0, width: 800, height: 600, top: 0, left: 0, right: 800, bottom: 600, toJSON: () => ({}) }) as DOMRect;

    const b = createAngledBoard(canvas)!;
    const s = createMatch({ ...DEFAULT_CONFIG, expansionIds: [], size: 16 }, 7);
    s.fog = false;
    s.current = 'A';
    const mine = s.units.find((u) => u.owner === 'A')!;
    const ui = {
      selectedId: mine.id,
      reach: Array.from({ length: 80 }, (_, i) => i),
      targets: s.units.filter((u) => u.owner === 'B').map((u) => u.id),
      threat: Array.from({ length: 200 }, (_, i) => i),
      siegeTargets: [] as string[],
      selectedCityId: null,
      placeable: [], tutorialTiles: [], marqueeTiles: [],
      me: 'A',
    } as unknown as Parameters<typeof b.draw>[1];
    allPaths.length = 0;
    b.draw(playerView(s, 'A'), ui);
    // clip 用的路径 = 被 ctx.clip 的那个 blob：只能有一次外框 rect（+ N 个轮廓）
    const clipBlobs = allPaths.filter((p) => p.addPaths > 0);
    assert.ok(clipBlobs.length > 0, '应当存在合并裁剪路径');
    const bad = clipBlobs.filter((p) => p.rectCalls > 1);
    assert.equal(
      bad.length, 0,
      `合并裁剪路径里有 ${bad.length} 个把 rect 加了好几次（rectCalls 最大 ${Math.max(...bad.map((p) => p.rectCalls))}）——偶数个遮挡面会把整格挖空`,
    );
    console.log('  ok   斜俯视棋盘：合并裁剪路径的外框 rect 只加一次（不再把整格挖空）');
  }

  /*
   * ── 动态待机棋子（如扇翼单位）不得按静止剪影挖空红蓝移动/攻击格（2027-01-02）──
   *
   * 用户报：「翅膀动起来了但是后面透明静态翅膀会遮挡红蓝移动攻击判定框」。
   * 根因：overlay() 里只对 dynamic=true 的后排棋子跳过动态前排单位的静态 outline 裁剪，
   * 对 dynamic=false 的地面红蓝高亮格却照常按静态姿态（伸展静态翅膀）挖 evenodd 洞；
   * 翅膀扇动离开静止姿态后，红蓝格上留出透明静态翅膀形状的缺口。
   *
   * 修复：凡 unitSymbols.get(unitId)?.dynamic 为真的单位都在前景 overlays 按顺序自绘，
   * 任何下层 overlay（含红蓝地格）都不再对其裁静态轮廓；静态建筑仍保留遮挡裁剪。
   */
  {
    const noop = (): void => {};
    const win = new JSDOM('<!doctype html><div></div>').window;
    // 只有兵模静态 outline.path 加入 clipPath 时会传入仿射矩阵 `{ a, d, e, f }`；地形菱形面不传矩阵。
    let spriteOutlineClips = 0;
    class FakePath2D {
      roundRect = noop; rect = noop; moveTo = noop; lineTo = noop; closePath = noop;
      addPath = (_path?: unknown, matrix?: unknown) => {
        if (matrix) spriteOutlineClips += 1;
      };
    }
    const makeCtx = (owner: HTMLCanvasElement): CanvasRenderingContext2D =>
      new Proxy({}, {
        get: (_t, key) => {
          if (key === 'canvas') return owner;
          if (key === 'getTransform') return () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 });
          if (key === 'measureText') return () => ({ width: 10 });
          if (key === 'createLinearGradient' || key === 'createRadialGradient' || key === 'createPattern') return () => ({ addColorStop: noop });
          if (key === 'getImageData') return (_x: number, _y: number, w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4).fill(255), width: w, height: h });
          if (key === 'createImageData') return (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
          return noop;
        },
        set: () => true,
      }) as unknown as CanvasRenderingContext2D;
    Object.assign(win, { CanvasRenderingContext2D: function () {}, Path2D: FakePath2D });
    const mainCanvas = win.document.createElement('canvas');
    Object.defineProperty(win.HTMLCanvasElement.prototype, 'getContext', {
      value(this: HTMLCanvasElement) { return makeCtx(this); },
      writable: true,
    });
    Object.defineProperty(mainCanvas, 'width', { value: 640, writable: true });
    Object.defineProperty(mainCanvas, 'height', { value: 480, writable: true });
    Object.defineProperty(mainCanvas, 'isConnected', { value: true });
    (mainCanvas as unknown as { getBoundingClientRect: () => DOMRect }).getBoundingClientRect =
      () => ({ x: 0, y: 0, width: 640, height: 480, top: 0, left: 0, right: 640, bottom: 480, toJSON: () => ({}) }) as DOMRect;

    const b = createAngledBoard(mainCanvas)!;
    const s = createMatch({ ...DEFAULT_CONFIG, expansionIds: ['gate-of-the-gods'], size: 8 }, 9);
    for (const t of s.tiles) { t.terrain = 'plain'; t.cityId = null; }
    s.cities = [];
    s.fog = false;
    s.current = 'A';
    s.units = [{
      id: 'cth1', type: 'deity-eris', owner: 'A', x: 4, y: 4,
      hp: s.unitTypes['deity-eris']!.maxHp, kills: 0, moved: false, acted: false,
    }];
    const allCells = Array.from({ length: s.w * s.h }, (_, i) => i);
    const ui = {
      selectedId: 'cth1',
      reach: allCells,
      targets: [] as string[],
      threat: allCells,
      siegeTargets: [] as string[],
      selectedCityId: null,
      placeable: [], tutorialTiles: [], marqueeTiles: [],
      me: 'A',
    } as unknown as Parameters<typeof b.draw>[1];
    spriteOutlineClips = 0;
    b.draw(playerView(s, 'A'), ui);
    assert.equal(spriteOutlineClips, 0, `动态扇翼单位不应把静态 outline.path 加入红蓝格裁剪路径，实际 ${spriteOutlineClips} 次`);

    // 切到减少动画（静态底图模式）后，棋子直接烘进静态底图，后方红蓝地格仍应按静态 outline.path 裁剪防遮盖
    win.document.documentElement.dataset.motion = 'reduced';
    spriteOutlineClips = 0;
    b.draw(playerView(s, 'A'), ui);
    assert.ok(spriteOutlineClips > 0, '静态底图模式下，棋子遮挡后方红蓝地格时仍应按静态 outline.path 执行裁剪');
    b.setPaused(true);
    win.close();
    console.log('  ok   斜俯视棋盘：动态扇翼单位不再在红蓝移动/攻击格上留下透明静态翅膀挖洞，静态模式遮挡照常');
  }
}
