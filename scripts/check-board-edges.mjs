/**
 * node --experimental-strip-types scripts/check-board-edges.mjs dist [截图目录] [宽x高@倍率 ...]
 * 在空浏览器中读取人工布阵。只通过鼠标或触屏下棋，调试钩子仅用来核对操作结果。
 */
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { createMatch, DEFAULT_CONFIG } from '../src/core/setup.ts';
import { encodeGameState } from '../src/core/state-file.ts';
import { playBrowser } from './lib/play-browser.mjs';

const [folder = 'dist', shots, ...cases] = process.argv.slice(2);
if (shots && shots !== '-') mkdirSync(shots, { recursive: true });
if (!cases.length) cases.push('1366x768@2.78', '1024x768@1', '360x800@1', '390x844@2.78', '844x390@2.78');
const size = 64, seed = 77711;
const s = createMatch({ ...DEFAULT_CONFIG, size, aiOpponent: false, firstSide: 'A', aiSeats: [] }, seed);
const u = s.units.find(unit => unit.type === 'militia' && unit.owner === 'A');
assert(u && s.w === size && s.h === size);
s.fog = false;
s.units = [];
for (const t of s.tiles) { t.terrain = 'plain'; delete t.bridge; }
const spawn = (x, y, id, owner = 'A') => s.units.push({ ...u, id, owner, x, y, moved: false, acted: false });
for (let i = 0; i < 107; i++) spawn(1 + i % 62, 57 + Math.floor(i / 62), 'line' + i);
for (const x of [0, 63]) for (const y of [0, 63]) spawn(x, y, 'p' + x + 'y' + y);
spawn(3, 62, 'soldier');
spawn(5, 62, 'enemy', 'B');

await playBrowser(async ({ client, version }) => {
  const tests = [];
  for (const sample of cases) {
    const [width, height, zoom] = sample.split(/[x@]/).map(Number);
    const touch = width <= 920;
    const { page, base, context, errors } = await client(folder, { width, height, touch });
    const shot = async name => {
      if (shots && shots !== '-') await page.screenshot({ type: 'jpeg', quality: 93, animations: 'disabled',
        path: resolve(shots, sample + '-' + name + '.jpg') });
    };
    const press = async selector => {
      const target = page.locator(selector).first();
      if (touch) await target.tap({ timeout: 3200 });
      else await target.click({ timeout: 3200 });
      await page.waitForTimeout(310);
    };
    const scroll = async (x, y) => {
      await page.locator('#board-scroll').evaluate((el, [x, y]) => el.scrollTo(el.scrollWidth * x, el.scrollHeight * y), [x, y]);
      await page.waitForTimeout(195);
    };
    async function tap(x, y) {
      const box = await page.locator('#board').boundingBox();
      const px = box.x + box.width * (x + .5) / size, py = box.y + box.height * (y + .5) / size;
      if (touch) await page.touchscreen.tap(px, py);
      else await page.mouse.click(px, py);
      await page.waitForTimeout(385);
    }
    const selected = () => page.evaluate(() => window.__rogueTest.sel());
    const unit = id => page.evaluate(id => window.__rogueTest.state().units.find(u => u.id === id), id);
    const stats = { sample, touch, probes: 0, hidden: 0, corners: 0, controls: 0 };
    async function check() {
      const result = await page.evaluate(size => {
        const b = document.querySelector('#board'), r = b.getBoundingClientRect();
        const l = document.querySelector('#board-scroll').getBoundingClientRect();
        let count = 0;
        const blocked = [], buttons = [], missed = [];
        for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
          const X = r.x + (x + .5) * r.width / size, Y = r.y + (y + .5) * r.height / size;
          if (X < l.left || Y < l.top || X >= l.right || Y >= l.bottom) continue;
          count++;
          // Chrome 会把 359.625 四舍五入到 360，360 宽的视口最后一个可测像素仍是 359。
          const hit = document.elementFromPoint(Math.min(innerWidth - 1, X), Math.min(innerHeight - 1, Y));
          if (!b.contains(hit)) blocked.push([x, y, hit?.className, X, Y, innerWidth, innerHeight]);
        }
        for (const btn of document.querySelectorAll('#zoom-bar button,.mm-toggle,.bl-current,.drawer-toggle,.end-turn-btn')) {
          const rect = btn.getBoundingClientRect();
          if (!rect.width || !rect.height || getComputedStyle(btn).visibility === 'hidden') continue;
          const name = btn.dataset.act || btn.className;
          const target = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
          if (!btn.contains(target)) missed.push([name, target?.className]);
          buttons.push(name);
        }
        return { count, hidden: blocked.length, at: blocked.slice(0, 4), missed, buttons };
      }, size);
      assert.ok(result.count > 0);
      stats.probes += result.count;
      stats.hidden += result.hidden;
      stats.controls += result.buttons.length;
      assert.equal(result.hidden, 0, sample + ' 格心被挡 ' + JSON.stringify(result.at));
      assert.deepEqual(result.missed, [], sample + ' 控件被挡 ' + JSON.stringify(result.missed));
    }
    try {
      const key = 'warchess:match:v1:slot:0';
      await page.addInitScript(seed => {
        if (sessionStorage.getItem('edges')) return;
        Object.entries(seed).forEach(([k, v]) => localStorage.setItem(k, v));
        sessionStorage.setItem('edges', '1');
      }, {
        'warchess:seen-tips:v1': JSON.stringify(['idle-tab', 'space', 'fog', 'containment']),
        'warchess:slots:v1': JSON.stringify({ v: 1, current: 0, savedAt: { 0: 134 } }),
        [key]: JSON.stringify(encodeGameState(s)), 'warchess:motion': 'reduced',
        [key + ':camera']: JSON.stringify({ board: 'earth', zoom, x: 0, y: 1, w: size, h: size, seed }),
      });
      await page.goto(base + '/?view=flat&roguedebug=1&ui=modern');
      await press('[data-title=continue]');
      await page.waitForSelector('.title-screen', { state: 'detached' });
      assert.equal(await page.locator('#board-scroll.zoomed').count(), zoom > 1 ? 1 : 0);
      await page.waitForFunction(() => window.__rogueTest?.state()?.seed === 77711 && document.querySelector('#board canvas')?.clientWidth);
      await page.waitForTimeout(520);
      await shot('start');
      await check();
      for (const [x, y] of [[0, 1], [1, 1], [1, 0], [0, 0]]) {
        await scroll(x, y);
        await check();
        const id = 'p' + x * 63 + 'y' + y * 63;
        await tap(x * 63, y * 63);
        assert.equal(await selected(), id, sample + ' 角格 ' + id + ' 选中 ' + await selected());
        stats.corners++;
        await check();
      }
      await scroll(.5, .5);
      await check();
      await scroll(0, 1);
      await tap(3, 62);
      assert.equal(await selected(), 'soldier');
      await shot('move');
      await tap(4, 62);
      assert.equal((await unit('soldier')).x, 4);
      if (await selected() !== 'soldier') await tap(4, 62);
      const hp = (await unit('enemy')).hp;
      await tap(5, 62);
      if (await page.locator('[data-combat=confirm]').first().isVisible()) await press('[data-combat=confirm]');
      stats.damage = hp - ((await unit('enemy'))?.hp ?? 0);
      assert.ok(stats.damage > 0, '原遮挡区的攻击没有结算');
      await shot('attack');
      await check();
      await press('[data-act=zoom-in]');
      await press('[data-act=zoom-out]');
      await press('[data-act=zoom-fit]');
      await check();
      await press('[data-act=board-angle]');
      assert.equal(await page.locator('[data-act=board-angle]').first().getAttribute('aria-pressed'), 'true');
      await press('[data-act=board-angle]');
      await check();
      if (!await page.locator('.mm-body').isVisible()) await press('.mm-toggle');
      await press('.mm-canvas');
      await page.waitForSelector('#board-scroll.zoomed', { timeout: 2000 });
      await check();
      if (touch) {
        await page.setViewportSize({ width: height, height: width });
        await page.waitForTimeout(650);
        await scroll(0, 1);
        await check();
        await page.setViewportSize({ width, height });
        await page.waitForTimeout(500);
        await check();
      }
      await page.reload();
      await press('[data-title=continue]');
      await page.waitForTimeout(500);
      assert.equal((await unit('soldier')).x, 4);
      assert.equal((await unit('enemy'))?.hp ?? 0, hp - stats.damage);
      await check();
      assert.deepEqual(errors, []);
      console.error('通过', JSON.stringify(stats));
      tests.push(stats);
    } catch (error) {
      await shot('error');
      throw error;
    } finally { await context.close(); }
  }
  console.log(JSON.stringify({ version, seed, size, tests }, null, 2));
});
