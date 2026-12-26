/** 本地构建验收。浏览器每个席位独立，外部请求一律拦截，房间 API 只转发到临时服务。 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { preview } from 'vite';
import { localRoomLab } from './local-room-lab.mjs';

export async function playBrowser(test) {
  const { chromium } = createRequire(import.meta.url)(process.env.WARCHESS_PLAYWRIGHT || 'playwright');
  const service = await localRoomLab();
  const builds = new Map();
  let browser;
  async function serve(folder) {
    const outDir = resolve(folder);
    assert.ok(existsSync(resolve(outDir, 'index.html')), '找不到构建目录 ' + outDir);
    if (!builds.has(outDir)) {
      const host = '127.0.0.1';
      const app = await preview({ configFile: false, logLevel: 'error', build: { outDir },
        preview: { host, port: 0, proxy: { '/api/rooms': service.url } } });
      builds.set(outDir, app);
    }
    return 'http://127.0.0.1:' + builds.get(outDir).httpServer.address().port;
  }
  async function client(folder, { width = 1440, height = 900, throttle = 1, touch = false, measureCamera = false } = {}) {
    const base = await serve(folder);
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, locale: 'zh-CN', serviceWorkers: 'block' });
    const page = await context.newPage();
    const errors = [];
    let build = base;
    page.on('pageerror', error => errors.push(error.message));
    page.setDefaultTimeout(15000);
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== base) return route.abort();
      if (url.pathname.startsWith('/api/')) {
        if (!url.pathname.startsWith('/api/rooms/')) return route.fulfill({ json: [] });
      } else if (build !== base) {
        return route.continue({ url: build + url.pathname + url.search });
      }
      return route.continue();
    });
    if (throttle !== 1) {
      const session = await context.newCDPSession(page);
      await session.send('Emulation.setCPUThrottlingRate', { rate: throttle });
    }
    async function join({ code, tokens }, seat, turn = 1) {
      await page.addInitScript(data => {
        const key = 'warchess:seat:' + data.code;
        if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(data));
      }, { code, seat, token: tokens[seat] });
      await page.goto(base + '/?room=' + code + '&ui=modern&roguedebug=1&view=angled&motion=full' + (measureCamera ? '&debug=point' : ''));
      await page.waitForFunction(([t, code]) => {
        const slots = JSON.parse(localStorage.getItem('warchess:slots:v1') ?? 'null');
        return slots?.room?.[String(slots.current ?? 0)]?.code === code &&
          window.__rogueTest?.state()?.turn === t && document.querySelector('canvas.angled-board')?.clientWidth;
      }, [turn, code]);
      await page.waitForSelector('[data-act=end-turn]', { state: 'attached' });
    }
    return { page, base, context, errors, join, async use(next) { build = await serve(next); } };
  }
  try {
    browser = await chromium.launch({ headless: true, executablePath: process.env.UI_SHOT_BROWSER || undefined,
      args: ['--mute-audio', '--disable-background-networking', '--disable-extensions',
        '--disable-component-update', '--no-default-browser-check', '--no-first-run', '--disable-sync'] });
    return await test({ client, service, version: browser.version() });
  } finally {
    await browser?.close();
    for (const app of builds.values()) await app.close();
    await service.close();
  }
}
