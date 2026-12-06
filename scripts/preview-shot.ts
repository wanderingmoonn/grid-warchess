/**
 * 画一张「预览图」：用真浏览器打开一个 HTML 页面，等它画完，整页截图。
 *
 * 为什么不复用 `ui-shot.ts`：那个脚本是一整套"开一局、点按钮、拍棋盘"的流程，
 * 这里只需要"打开一张自己写的验收页、等 canvas 画完、拍下来"。逻辑差得远，
 * 硬塞进去会把两边都搞乱。CDP 那几十行照抄它（同样是 Edge 无头 + 零依赖）。
 *
 * 跑法：
 *   node --experimental-strip-types scripts/preview-shot.ts .tmp/bronze-parts-preview.html .tmp/shots/bronze-parts.png
 *
 * 为什么不用 build + `vite preview`：`/src/*.ts` 这种路径是 Vite 开发服务器
 * 在运行时现编译的，构建产物里没有这个文件。为此跑一次 `npm run build`
 * （几分钟）只为看一张图不划算，所以这里自带一个极小的转译中间件。
 */
// @ts-nocheck

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const [, , PAGE_ARG, OUT_ARG] = process.argv;
if (!PAGE_ARG || !OUT_ARG) {
  console.error('用法：node --experimental-strip-types scripts/preview-shot.ts <页面.html> <输出.png> [宽] [高]');
  process.exit(2);
}
const PAGE = path.resolve(PAGE_ARG);
const OUT = path.resolve(OUT_ARG);
const W = Number(process.argv[5] ?? 1120);
const H = Number(process.argv[6] ?? 1400);

function findBrowser() {
  if (process.env.UI_SHOT_BROWSER) return process.env.UI_SHOT_BROWSER;
  const cands = process.platform === 'win32'
    ? ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe']
    : process.platform === 'darwin'
      ? ['/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Chromium.app/Contents/MacOS/Chromium']
      : ['/usr/bin/microsoft-edge', '/usr/bin/google-chrome', '/usr/bin/chromium'];
  for (const c of cands) if (fs.existsSync(c)) return c;
  throw new Error('找不到 Chromium 系浏览器，可用 UI_SHOT_BROWSER=路径 指定');
}

// ---- 极小的 Vite 替身：把 /src/*.ts 现编成浏览器能跑的 JS ----
async function serve() {
  const { transform } = await import('esbuild');
  const ROOT = process.cwd();
  const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json' };
  const server = http.createServer(async (req, res) => {
    const url = decodeURIComponent((req.url ?? '/').split('?')[0]);
    // 页面本身（按相对工程根的路径访问，比如 /.tmp/xxx.html）
    const pageRel = '/' + path.relative(process.cwd(), PAGE).split(path.sep).join('/');
    if (url === '/' || url === pageRel || url === path.basename(PAGE)) {
      res.writeHead(200, { 'content-type': MIME['.html'] });
      res.end(fs.readFileSync(PAGE));
      return;
    }
    const file = path.join(ROOT, url);
    if (!fs.existsSync(file)) { res.writeHead(404); res.end('not found'); return; }
    const ext = path.extname(file);
    if (ext === '.ts') {
      try {
        const out = await transform(fs.readFileSync(file, 'utf8'), { loader: 'ts', format: 'esm', target: 'es2022' });
        res.writeHead(200, { 'content-type': MIME['.js'] });
        res.end(out.code);
      } catch (e) {
        res.writeHead(500, { 'content-type': 'text/plain' });
        res.end(String(e));
      }
      return;
    }
    res.writeHead(200, { 'content-type': MIME[ext] ?? 'application/octet-stream' });
    res.end(fs.readFileSync(file));
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r(server)));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const server = await serve();
const httpPort = server.address().port;
const BROWSER = findBrowser();
const PORT = 19500 + (process.pid % 400);

const proc = spawn(BROWSER, [
  '--headless=new', `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${process.cwd()}/.tmp/preview-shot-${process.pid}`,
  '--disable-extensions', '--no-first-run', '--hide-scrollbars', '--disable-gpu',
  '--disable-background-networking', '--disable-component-update', '--disable-sync',
  '--no-pings', '--force-device-scale-factor=2',
  ...(process.platform === 'win32' ? [] : ['--no-sandbox', '--disable-dev-shm-usage']),
  `--window-size=${W},${H}`, 'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] });
proc.stderr?.on('data', () => {});

let wsUrl = '';
for (let i = 0; i < 60; i++) {
  try {
    const r = await fetch(`http://127.0.0.1:${PORT}/json/version`);
    wsUrl = (await r.json()).webSocketDebuggerUrl;
    break;
  } catch { await sleep(250); }
}
if (!wsUrl) throw new Error('浏览器没起来');

class Client {
  id = 0;
  waiting = new Map();
  constructor(url) {
    this.ws = new WebSocket(url);
    this.ws.addEventListener('message', (e) => {
      const msg = JSON.parse(String(e.data));
      const cb = this.waiting.get(msg.id);
      if (cb) { this.waiting.delete(msg.id); cb(msg.result); }
    });
  }
  open() { return new Promise((r) => this.ws.addEventListener('open', r, { once: true })); }
  send(method, params = {}, sessionId) {
    const id = ++this.id;
    return new Promise((resolve) => {
      this.waiting.set(id, resolve);
      this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }
}

const root = new Client(wsUrl);
await root.open();
const { targetId } = await root.send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await root.send('Target.attachToTarget', { targetId, flatten: true });
const page = (m, p = {}) => root.send(m, p, sessionId);

await page('Page.enable');
await page('Runtime.enable');
await page('Log.enable');
const consoleErrors = [];
root.ws.addEventListener('message', (e) => {
  const msg = JSON.parse(String(e.data));
  if (msg.method === 'Log.entryAdded' && msg.params?.entry?.level === 'error') {
    consoleErrors.push(msg.params.entry.text);
  }
});

await page('Page.navigate', { url: `http://127.0.0.1:${httpPort}/${path.relative(process.cwd(), PAGE).split(path.sep).join('/')}` });
await sleep(1800);

const evalJs = async (expr) => {
  const r = await page('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception?.description ?? ''));
  return r.result?.value;
};

const height = await evalJs('Math.max(document.body.scrollHeight, document.documentElement.scrollHeight)');
await page('Emulation.setDeviceMetricsOverride', {
  width: W, height: Math.max(H, Math.ceil(height)), deviceScaleFactor: 2, mobile: false,
});
await sleep(500);

const { data } = await page('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, Buffer.from(data, 'base64'));
console.log('拍下', OUT);
if (consoleErrors.length) {
  console.log('页面报错：');
  for (const e of consoleErrors.slice(0, 10)) console.log('  ', e);
}

proc.kill();
server.close();
process.exit(consoleErrors.length ? 1 : 0);
