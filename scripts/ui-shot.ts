/**
 * 界面截图：用本机 Edge 的无头模式 + CDP 驱动真页面，把界面拍下来。
 *
 * 为什么需要它：UI 重构做了三轮，前两轮的 bug（白底白字、浅底浅字）**都是用户
 * 先看见的**——jsdom 能验"属性写对了"，但验不了"看得见"。改组件形状和布局之前
 * 先得有一双眼睛，否则就是在盲改。
 *
 * 不装 playwright/puppeteer：用本机已经装好的 Chromium 系浏览器（Edge / Chrome /
 * Chromium / Brave，Windows / macOS / Linux 都行），`--remote-debugging-port` 起一个
 * 无头实例，再用 Node 22 自带的全局 WebSocket 说 CDP。零依赖。
 *
 * 找不到浏览器时会给出明确的提示（Safari 和 Firefox 不支持 CDP，不能用）；
 * 装在冷门位置的话用 `UI_SHOT_BROWSER=/你的/路径` 指定。
 *
 * 用法：
 *   node --experimental-strip-types scripts/ui-shot.ts              # 桌面（1440×900）
 *   node --experimental-strip-types scripts/ui-shot.ts modern       # 桌面 + 新版主题
 *   node --experimental-strip-types scripts/ui-shot.ts mobile       # 手机（390×844 @2x）
 *   node --experimental-strip-types scripts/ui-shot.ts modern mobile
 *   node --experimental-strip-types scripts/ui-shot.ts angled       # 斜俯视棋盘
 *   node --experimental-strip-types scripts/ui-shot.ts angled fog root=dist   # 看当前源码 + 迷雾
 *   node --experimental-strip-types scripts/ui-shot.ts unit-outline root=dist # 兵模点选及范围遮挡
 *
 * **`root=dist`**：默认拍 `_publish/`（发布产物，平时是旧的）。要看当前源码的
 * 效果，先 `npm run build` 再带上它，否则拍出来的是上一次部署的版本。
 * **`out=目录`**：换输出目录（默认 `.tmp/shots/`），做前后对照时很有用。
 *
 * 产物在 `.tmp/shots/`。不出现在 npm test 里：它依赖本机浏览器和端口，
 * 不适合当 CI 闸门。
 */

// @ts-nocheck

import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

/*
 * 用哪个浏览器。
 *
 * 这套截图靠的是 Chrome DevTools Protocol（CDP，一个"让程序远程指挥浏览器"的
 * 协议）。**只有 Chromium 系浏览器支持它**——Safari、Firefox 都不行。所以候选
 * 清单里只放 Chromium 系的。
 *
 * 原来这里写死成 Windows 的 Edge 路径，于是在 Mac / Linux 上一启动就报"路径不存在"，
 * 而且报错完全看不出是"没装浏览器"还是"路径写错了"。现在：
 *   1. 先看环境变量 `UI_SHOT_BROWSER`（要指定冷门安装位置时用）；
 *   2. 再按平台依次试常见位置；
 *   3. 一个都没有，就报一句人话提示，而不是抛一个莫名其妙的 spawn 错误。
 */
function findBrowser(): string {
  if (process.env.UI_SHOT_BROWSER) {
    if (fs.existsSync(process.env.UI_SHOT_BROWSER)) return process.env.UI_SHOT_BROWSER;
    throw new Error(`UI_SHOT_BROWSER 指向的文件不存在：${process.env.UI_SHOT_BROWSER}`);
  }

  const candidates: string[] =
    process.platform === 'win32'
      ? [
        'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
        'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
        'C:/Program Files/Google/Chrome/Application/chrome.exe',
        'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
      ]
      : process.platform === 'darwin'
        ? [
          '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
          '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
          '/Applications/Chromium.app/Contents/MacOS/Chromium',
          '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
          // 用户自己装在 ~/Applications 的情况
          `${process.env.HOME}/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge`,
          `${process.env.HOME}/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`,
        ]
        : [
          // Linux
          '/usr/bin/microsoft-edge',
          '/usr/bin/google-chrome',
          '/usr/bin/google-chrome-stable',
          '/usr/bin/chromium',
          '/usr/bin/chromium-browser',
          '/snap/bin/chromium',
        ];

  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }

  throw new Error(
    '找不到可以用来截图的浏览器。\n'
    + '这个脚本需要 Chromium 系的浏览器（Edge / Chrome / Chromium / Brave），Safari 和 Firefox 不行。\n'
    + `已经试过这些位置：\n  ${candidates.join('\n  ')}\n`
    + '装一个 Edge 或 Chrome 就行；装在别处的话，用 UI_SHOT_BROWSER=/你的/路径 指定。',
  );
}

const BROWSER = findBrowser();
const PORT = 19000 + process.pid % 10000;

/*
 * 尺寸：默认桌面 1440×900，加 `mobile` 参数换成 iPhone 14 的 390×844。
 *
 * 为什么要真的按手机尺寸拍：窄屏的问题（并排挤成一团、按钮被裁、面板顶出
 * 屏幕）在 1440 的画布上**一次都复现不出来**——CSS 断点全是按视口走的。
 * 不拍就只能在手机上被用户看见。
 */
const ARGS = process.argv.slice(2);
const ROOT_ARG = ARGS.find((arg) => arg.startsWith('root='));
const OUT_ARG = ARGS.find((arg) => arg.startsWith('out='));
const MOBILE = ARGS.includes('mobile');
/* 只拍选卡（BP）一屏：它平时要先在开局面板里勾「选卡模式」才会出现 */
const DRAFT = ARGS.includes('draft');
/*
 * 还能临时指定宽度（`w=360`）：安卓常见窄屏就是 360，而"刚好放不下"这种情况
 * 只会在某个具体宽度上出现——390 能放下不代表 360 能，差 30px 就是横滚。
 */
const W_ARG = ARGS.find((a) => /^w=\d+$/.test(a));
const H_ARG = ARGS.find((arg) => /^h=\d+$/.test(arg));
const W = W_ARG ? Number(W_ARG.slice(2)) : MOBILE ? 390 : 1440;
const H = H_ARG ? Number(H_ARG.slice(2)) : MOBILE || W_ARG ? 844 : 900;
/* 手机按 2 倍像素密度拍，否则 390 宽的字在图上糊成一团、看不清断行对不对 */
const DPR = MOBILE || W_ARG ? 2 : 1;
/* 自带静态服务：不依赖外部的 python http.server。
   靠 `&` 起的后台进程会跟着上一条命令一起被收走，第一次就栽在这上面
   ——截出来一张"无法访问此页面"。服务写在脚本里，跑一次就有一套完整的。 */
const PORT_HTTP = 8099;
const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
};

function startStatic(root: string): Promise<http.Server> {
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent((req.url ?? '/').split('?')[0]!);
    const file = path.join(root, rel === '/' ? 'index.html' : rel);
    fs.readFile(file, (err, buf) => {
      if (err) {
        res.writeHead(404);
        res.end('not found');
        return;
      }
      res.writeHead(200, { 'content-type': MIME[path.extname(file)] ?? 'application/octet-stream' });
      res.end(buf);
    });
  });
  return new Promise((resolve) => server.listen(PORT_HTTP, '127.0.0.1', () => resolve(server)));
}

/*
 * ⚠️ 默认截的是 `_publish/`——那是**发布产物**，什么时候部署什么时候重建，
 * 平时它是旧的。2026-12-04 就栽过：`_publish` 里是 11-26 的构建，
 * 拿它截出来的图根本看不出今天改的东西，还以为是新代码有问题。
 *
 * **要看当前源码的效果，先 `npm run build`，再加 `root=dist`。**
 */
const staticServer = await startStatic(ROOT_ARG?.slice(5) || '_publish');
const BASE = `http://127.0.0.1:${PORT_HTTP}/`;
const OUT = OUT_ARG?.slice(4) || '.tmp/shots';

fs.mkdirSync(OUT, { recursive: true });

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function cdp() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      return (await res.json()).webSocketDebuggerUrl as string;
    } catch {
      await sleep(250);
    }
  }
  throw new Error('Edge 没起来（CDP 连不上）');
}

class Client {
  ws: WebSocket;
  id = 0;
  waiting = new Map<number, (v: any) => void>();

  constructor(url: string) {
    this.ws = new WebSocket(url);
    this.ws.addEventListener('message', (e: MessageEvent) => {
      const msg = JSON.parse(String(e.data));
      const cb = this.waiting.get(msg.id);
      if (cb) {
        this.waiting.delete(msg.id);
        cb(msg.result);
      }
    });
  }

  async open() {
    await new Promise((r) => this.ws.addEventListener('open', r, { once: true }));
  }

  send(method: string, params: object = {}, sessionId?: string): Promise<any> {
    const id = ++this.id;
    return new Promise((resolve) => {
      this.waiting.set(id, resolve);
      this.ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  }
}

const proc = spawn(BROWSER, [
  '--headless=new',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${process.cwd()}/.tmp/ui-shot-${process.pid}`,
  '--disable-extensions',
  '--no-first-run',
  '--no-default-browser-check',
  '--hide-scrollbars',
  '--disable-gpu',
  /*
   * 下面几个是"别自己上网"相关的（2026-12-04 在 macOS 上补的）。
   *
   * 现象：不加的时候浏览器能起来、CDP 也能连上，但会看到
   * `Network service crashed or was terminated, restarting service` 一直刷，
   * 同时 EdgeUpdater 在后台反复 POST 到 edge.microsoft.com。
   * 截图只需要一个本地静态页，这些网络功能一个都用不上，关掉最稳。
   */
  '--disable-background-networking',
  '--disable-component-update',
  '--disable-sync',
  '--disable-default-apps',
  '--metrics-recording-only',
  '--no-pings',
  /*
   * `--no-sandbox`：只在非 Windows 上加。
   *
   * 2026-12-04 在 macOS 上查到的真凶：浏览器进程能起、CDP 连得上、
   * 建标签页也成功，但**发给标签页的命令（Page.enable）永远没有回音**。
   * stderr 里一直是 `sandbox initialization failed: Operation not permitted`
   * 和 `GPU process exited unexpectedly: exit_code=6`——渲染进程自己的沙箱
   * 起不来，于是那个标签页根本没有进程在跑。
   *
   * 加上 `--no-sandbox` 之后一切正常（实测 `Runtime.evaluate('1+1')` 返回 2）。
   * 这里截的是本地静态页，不加载任何外来内容，关掉浏览器沙箱没有实际风险。
   * **Windows 上不加**：那边原样一直跑得好好的，不动它。
   */
  ...(process.platform === 'win32' ? [] : ['--no-sandbox', '--disable-dev-shm-usage']),
  `--window-size=${W},${H}`,
  'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] });

proc.stderr?.on('data', (b: Buffer) => {
  const t = String(b);
  if (/DevTools|error/i.test(t)) process.stderr.write('[browser] ' + t.trim().slice(0, 160) + '\n');
});

const browserUrl = await cdp();
const root = new Client(browserUrl);
await root.open();

// 建一个标签页
const { targetId } = await root.send('Target.createTarget', { url: 'about:blank' });
const { sessionId } = await root.send('Target.attachToTarget', { targetId, flatten: true });
const page = (method: string, params: object = {}) => root.send(method, params, sessionId);

await page('Page.enable');
await page('Runtime.enable');
await page('Emulation.setDeviceMetricsOverride', {
  width: W, height: H, deviceScaleFactor: DPR, mobile: MOBILE,
});

async function goto(url: string) {
  await page('Page.navigate', { url });
  await sleep(1400);
}

async function shot(name: string, clip?: { x: number; y: number; width: number; height: number; scale?: number }) {
  if (ARGS.includes('phase1') || ARGS.includes('combat') || ARGS.includes('phase3') || ARGS.includes('rollback')) {
    const overflow = await evaluate(`(() => [...document.querySelectorAll('.recruit-wrap, .setup-preset, .battle-resources, .combat-preview, .action-feedback, .title-copy, .title-visual, .side-drawer')]
      .filter((element) => {
        const rect = element.getBoundingClientRect();
        return rect.width > 0 && (rect.left < -1 || rect.right > innerWidth + 1);
      }).map((element) => element.className))()`);
    if (overflow.length > 0) throw new Error('界面横向溢出：' + overflow.join(', '));
  }
  /*
   * `clip`：只截一块并放大（`scale` 是 CDP 的独立放大倍率）。
   * `air` 档靠它把两个修士放大到能看清腿和云——整盘截图里只有二十来像素。
   */
  const params: Record<string, unknown> = { format: 'png' };
  if (clip) params.clip = { ...clip, scale: clip.scale ?? 1 };
  const { data } = await page('Page.captureScreenshot', params);
  const file = path.join(OUT, `${name}.png`);
  fs.writeFileSync(file, Buffer.from(data, 'base64'));
  console.log('  拍下', file);
  return file;
}

async function evaluate(expression: string) {
  const r = await page('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception?.description ?? ''));
  return r.result?.value;
}

/**
 * `fitcheck` 用：把格子的**真实边界**画成红色菱形，叠在画布上。
 *
 * 坐标口径见调用处的说明：`of()` 给的是格心，角点要从 `x - 0.5` 起算。
 * 用普通字符串而不是模板字符串——里面 [] 和 ${} 太多，之前拼错过一次。
 */
const FIT_DRAW = (cells = '[[2,8],[4,8],[6,8],[8,8]]') => `(() => {
  var cells = ${cells};
  var cv = document.querySelector('.angled-board');
  var pt = window.__boardPoint;
  if (!cv || !pt) return 'no canvas/point';
  var r = cv.getBoundingClientRect();
  var old = document.querySelector('.fit-overlay');
  if (old) old.remove();
  var box = document.createElement('div');
  box.className = 'fit-overlay';
  box.style.cssText = 'position:fixed;left:' + r.left + 'px;top:' + r.top +
    'px;width:' + r.width + 'px;height:' + r.height + 'px;pointer-events:none;z-index:9999';
  var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', String(r.width));
  svg.setAttribute('height', String(r.height));
  svg.style.cssText = 'position:absolute;left:0;top:0';
  var drawn = 0;
  for (var i = 0; i < cells.length; i++) {
    var x = cells[i][0], y = cells[i][1];
    var cs = [[x - 0.5, y - 0.5], [x + 0.5, y - 0.5], [x + 0.5, y + 0.5], [x - 0.5, y + 0.5]];
    var pts = [];
    for (var j = 0; j < cs.length; j++) {
      var q = pt.of(cs[j][0], cs[j][1]);
      if (q) pts.push(q);
    }
    if (pts.length < 4) continue;
    var d = 'M';
    for (var k = 0; k < pts.length; k++) {
      d += (k ? 'L' : '') + (pts[k].clientX - r.left) + ' ' + (pts[k].clientY - r.top);
    }
    var path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d + 'Z');
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'rgba(255,0,80,0.95)');
    path.setAttribute('stroke-width', '1.2');
    svg.appendChild(path);
    drawn++;
  }
  box.appendChild(svg);
  document.body.appendChild(box);
  return 'drawn ' + drawn;
})()`;

/** `fitcheck` 用：把那四座建筑连成一块的裁剪框 */
const FIT_BOX = `(() => {
  var cells = [[2,8],[4,8],[6,8],[8,8]];
  var pts = [];
  for (var i = 0; i < cells.length; i++) {
    var q = window.__boardPoint && window.__boardPoint.of(cells[i][0], cells[i][1]);
    if (q) pts.push(q);
  }
  if (pts.length < 4) return null;
  var xs = [], ys = [];
  for (var j = 0; j < pts.length; j++) { xs.push(pts[j].clientX); ys.push(pts[j].clientY); }
  var pad = 72;
  return {
    x: Math.min.apply(null, xs) - pad,
    y: Math.min.apply(null, ys) - pad - 62,
    width: Math.max.apply(null, xs) - Math.min.apply(null, xs) + pad * 2,
    height: pad * 2 + 104,
  };
})()`;


/**
 * 按**文字**点按钮。
 *
 * 比选择器稳：这个项目的按钮大多没有稳定的 data-act（标题页、设置页都是
 * 直接写 <button>），而文字是玩家看得见的东西，改版时也不会悄悄变。
 */
async function clickText(re: string): Promise<boolean> {
  const ok = await evaluate(`(() => {
    const el = [...document.querySelectorAll('button, a, [data-act]')]
      .find((x) => new RegExp(${JSON.stringify(re)}).test((x.textContent || '').trim()));
    if (!el) return false;
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    return true;
  })()`);
  if (ok) await sleep(400);
  return ok;
}

/** 点一个选择器（先用 JS 找，找不到再报） */
async function click(selector: string) {
  const ok = await evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return false;
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    return true;
  })()`);
  if (!ok) throw new Error('点不到 ' + selector);
  await sleep(280);
}


/**
 * 点棋盘上的某一格 (x, y)。
 *
 * ── 2026-12-04 修掉的三个坑 ────────────────────────────────────────
 *
 * 原来这里写的是 `#board canvas[data-projection="flat"]`。这个属性
 * **全项目都不存在**（搜 `data-projection` 零命中），所以选择器永远返回 null，
 * 函数永远返回 false——也就是说这个函数**从来没真正工作过**。以前没人发现，
 * 是因为它默认只在 Windows 上跑，而 Windows 上碰到的是别的错，没走到这一步。
 *
 * 第二个坑：就算选择器对了，**启用了画布渲染之后棋盘上已经没有格子 DOM 了**
 * （实测 `.board [data-x]` 数量为 0，只剩一块 `.angled-board`），所以也不能
 * 靠"点格子节点"。
 *
 * 第三个坑：斜俯视下"按比例算坐标"是不准的——格子是斜的四边形，画面上下
 * 两行的宽窄都不一样，按矩形比例算出来的点会落到邻近格甚至图外。
 *
 * 现在改成：用源码里现成的 `cellAtPoint()` 当**判据**。它内部会自动分辨
 * "斜画布走 pick()、平铺走 DOM 格"，是游戏自己认可的换算。做法是先按比例
 * 猜个点，再用 `cellAtPoint` 验证它落的是不是目标格；不中就在该格附近
 * 的几个位置再试。点中的那个点同时用来发事件——判据和发事件是同一个点，
 * 不会再出现"以为点中了其实没有"。
 */
async function clickFlatCell(x: number, y: number, cols: number, rows: number): Promise<void> {
  await clickCellAt(x, y, cols, rows);
}

async function clickCellAt(x: number, y: number, cols: number, rows: number): Promise<void> {
  const result = await evaluate(`(() => {
    const board = document.querySelector('.board');
    if (!board) return { ok: false, why: '找不到 .board' };
    const want = { x: ${x}, y: ${y} };

    /*
     * 首选：问页面自己要坐标（带 debug=point 时 main.ts 会挂上 __boardPoint）。
     * 斜视图下这是唯一准的办法——那里没有格子 DOM，比例算法会偏一到两格。
     */
    const pt = window.__boardPoint;
    let chosen = null;
    if (pt) {
      const p = pt.of(want.x, want.y);
      if (p) {
        /* 用 at() 反过来验一遍：算出来的点必须真的落回这一格 */
        const back = pt.at(p.clientX, p.clientY);
        if (back && back.x === want.x && back.y === want.y) chosen = p;
      }
    }

    /*
     * 退路：没有调试出口时按比例算（平铺模式够用；斜视图可能会偏，
     * 所以只当兜底，并且会报出来让人知道）。
     */
    let usedFallback = false;
    if (!chosen) {
      const canvas = board.querySelector('.angled-board');
      const tiles = board.querySelector('.tiles');
      const box = (canvas ?? tiles ?? board).getBoundingClientRect();
      if (box.width <= 0 || box.height <= 0) return { ok: false, why: '棋盘尺寸是 0' };
      const offsets = [[0.5, 0.5], [0.35, 0.5], [0.65, 0.5], [0.5, 0.35], [0.5, 0.65]];
      for (const [u, v] of offsets) {
        const c = {
          clientX: box.left + (want.x + u) * box.width / ${cols},
          clientY: box.top + (want.y + v) * box.height / ${rows},
        };
        if (pt) {
          const back = pt.at(c.clientX, c.clientY);
          if (back && back.x === want.x && back.y === want.y) { chosen = c; break; }
        } else {
          const el = document.elementFromPoint(c.clientX, c.clientY);
          if (el && board.contains(el)) { chosen = c; usedFallback = true; break; }
        }
      }
    }

    if (!chosen) return { ok: false, why: '找不到能命中这一格的点', hasPointApi: !!pt };

    const target = board.querySelector('.angled-board') ?? board;
    target.dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true, clientX: chosen.clientX, clientY: chosen.clientY,
      pointerType: ${JSON.stringify(MOBILE ? 'touch' : 'mouse')},
    }));
    target.dispatchEvent(new MouseEvent('click', {
      bubbles: true, clientX: chosen.clientX, clientY: chosen.clientY,
    }));
    return { ok: true, usedFallback };
  })()`);
  if (!result?.ok) {
    throw new Error('画布格无法命中 (' + x + ',' + y + ')：' + (result?.why ?? '未知')
      + '（__boardPoint 存在=' + result?.hasPointApi + '）');
  }
  if (result.usedFallback) {
    console.log(`  ⚠️ 点 (${x},${y}) 用的是比例算法（没有 __boardPoint），斜视图下可能不准`);
  }
  await sleep(280);
}

/* ── 场景 ─────────────────────────────────────────────────────────────── */

const theme =
  (ARGS.includes('modern') ? '&ui=modern' : '') +
  (ARGS.includes('reduced') ? '&motion=reduced' : '') +
  /* `momentum`：打开"每格画势头"的调试层（2026-12-11，战力评价那条线的验证工具） */
  (ARGS.includes('momentum') ? '&momentum=1' : '');
const tag =
  (ARGS.includes('modern') ? 'modern' : 'legacy') +
  (MOBILE ? '-m' : '') +
  (W_ARG ? `-${W}` : '') +
  (DRAFT ? '-draft' : '') + (ARGS.includes('reduced') ? '-reduced' : '');

/*
 * 每次运行前清一次本机存储。
 *
 * 不清的话，上一次跑 `draft` 点过的「开启选卡模式」会留在同一个
 * `.tmp/edge-profile` 里（那个开关是"勾一次就记住"），下一次拍普通对局
 * 拍到的却是一屏 BP——图看着没报错，内容却是错的。
 * 截图必须可重复，这是前提。
 */
await goto(BASE);
await evaluate('localStorage.clear()');

if (ARGS.includes('campaign-river') || ARGS.includes('mines')) {
  try {
    const { createMatch, DEFAULT_CONFIG } = await import('../src/core/setup.ts');
    const start = createMatch({ ...DEFAULT_CONFIG, size:20, firstSide:'A', campaignV2:true, aiSeats:['B'] }, 121605);
    if (start.mineSites || start.config.campaignEconomy !== 'river') throw Error('临水规则未启用');
    await evaluate(`localStorage.setItem('warchess:match:v1', ${JSON.stringify(JSON.stringify(start))})`);
    for (const angle of ['flat', 'angled']) {
      await goto(BASE + '?loadSave=1&view=' + angle + theme);
      if (await evaluate("!!document.querySelector('.title-screen')")) await click('[data-title="continue"]');
      await sleep(450);
      await shot(`campaign-river-${angle}-${tag}`);
      const ok = await evaluate(`(() => {
        const stat = document.querySelector('[data-ref="battle-income"]');
        const mines = document.querySelector('[data-ref="battle-mines"]');
        const amounts = document.querySelector('.battle-status-amounts');
        return stat && mines?.hidden && amounts && stat.getBoundingClientRect().width > 0 &&
          stat.getBoundingClientRect().right <= amounts.getBoundingClientRect().right + 1;
      })()`);
      if (!ok) throw Error('隐藏矿区或显示收入失败');
    }
  } finally {
    proc.kill();
    staticServer.close();
  }
  process.exit(0);
}

if (ARGS.includes('replay')) {
  try {
    const { createMatch, DEFAULT_CONFIG } = await import('../src/core/setup.ts');
    const { applyAction } = await import('../src/core/rules.ts');
    const { buildMatchReport } = await import('../src/core/report.ts');
    const start = createMatch({ ...DEFAULT_CONFIG, expansionIds: [] }, 620075);
    const endTurn = { type: 'END_TURN' } as const;
    const ended = applyAction(start, endTurn);
    if (!ended.ok) throw new Error(ended.reason);
    const report = buildMatchReport(ended.state, new Date('2026-12-01T00:00:00Z'), null, [endTurn]);
    /*
   * godrank：拍上帝模式的「修士境界」那一排（2026-12-12）。
   * 开修真包 + godMode，摆几个修士，然后截工具栏，确认按钮真的出来了。
   */
  await evaluate(`localStorage.setItem('warchess:match:v1', ${JSON.stringify(JSON.stringify(start))})`);
    await goto(BASE + '?loadSave=1' + theme);
    if (await evaluate(`!!document.querySelector('.title-screen')`)) {
      await click('[data-title="continue"]');
    }
    await evaluate(`(() => {
      const dataTransfer = new DataTransfer();
      dataTransfer.items.add(new File([${JSON.stringify(JSON.stringify(report))}], 'fixture.json'));
      window.dispatchEvent(new DragEvent('drop', { dataTransfer, cancelable: true }));
    })()`);
    await sleep(250);
    const blocked = await evaluate(`(() => {
      const bar = document.querySelector('#replay:not([hidden])');
      if (!bar) throw new Error('复盘条没有显示');
      return [...bar.querySelectorAll('button:enabled, input[type=range]')].flatMap((el) => {
        const r = el.getBoundingClientRect();
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return el.contains(hit) ? [] : [el.dataset.act + ' ← ' + (hit?.className || hit?.tagName)];
      });
    })()`);
    await shot(`17-replay-${tag}`);
    if (blocked.length) throw new Error('复盘控件被挡住：' + blocked.join(', '));
    console.log('复盘的可用按钮和进度条均可命中');
  } finally {
    proc.kill();
    staticServer.close();
  }
  process.exit(0);
}

if (ARGS.includes('combat')) {
  const { createMatch, DEFAULT_CONFIG } = await import('../src/core/setup.ts');
  const scene = createMatch({ ...DEFAULT_CONFIG, expansionIds: [] }, 20261123);
  scene.fog = false;
  scene.current = 'A';
  for (const tile of scene.tiles) tile.terrain = 'plain';
  scene.units = [
    { id: 'forecast-own', type: 'militia', owner: 'A', x: 4, y: 5, hp: scene.unitTypes.militia.maxHp, moved: false, acted: false, kills: 0 },
    { id: 'forecast-foe', type: 'militia', owner: 'B', x: 5, y: 5, hp: scene.unitTypes.militia.maxHp, moved: false, acted: false, kills: 0 },
  ];
  await evaluate(`localStorage.setItem('warchess:match:v1', ${JSON.stringify(JSON.stringify(scene))})`);
  await goto(BASE + '?loadSave=1&view=flat&debug=point' + theme);
  const titleOpen = await evaluate(`!!document.querySelector('.title-screen')`);
  if (titleOpen) await click('[data-title="continue"]');
  await clickFlatCell(4, 5, scene.w, scene.h);
  await shot(`11-combat-ready-${tag}`);
  // 触屏点敌人直接确认，鼠标默认立即攻击，需先进入预览模式。
  if (!MOBILE) await click('[data-act="combat-aim"]');
  await clickFlatCell(5, 5, scene.w, scene.h);
  const visible = await evaluate(`document.querySelector('#combat-preview')?.hidden === false`);
  if (!visible) throw new Error('交锋预览没有显示');
  const confirmationLayout = await evaluate(`(() => ({
    endTurnHidden: getComputedStyle(document.querySelector('.footer-main')).display === 'none',
    cues: document.querySelectorAll('.combat-cues[data-phase="preview"] .combat-cue').length,
  }))()`);
  if (!confirmationLayout.endTurnHidden || confirmationLayout.cues !== 2) {
    throw new Error('确认攻击时应隐藏结束行动，并显示双方损血');
  }
  await shot(`12-combat-preview-${tag}`);
  await click('[data-combat="confirm"]');
  const resultVisible = await evaluate(`document.querySelector('#action-feedback')?.hidden === false`);
  if (!resultVisible) throw new Error('操作结果没有显示');
  const resultCues = await evaluate(`document.querySelectorAll('.combat-cues[data-phase="result"] .combat-cue').length`);
  if (resultCues !== 2) throw new Error('实际损血没有显示在棋子旁');
  await shot(`13-combat-result-${tag}`);
  proc.kill();
  staticServer.close();
  console.log('\n完成：', OUT);
  process.exit(0);
}

// 棋盘探针使用隔离浏览器的自动槽，避免依赖旧存档迁移或上一轮的增量、镜头。
async function seedBoardShot(state) {
  const { SLOT_AUTO, slotStorageKey, slotCameraKey } = await import('../src/storage/save-slots.ts');
  const key = slotStorageKey(SLOT_AUTO);
  await evaluate(`(() => {
    localStorage.removeItem(${JSON.stringify(key + ':delta')});
    localStorage.removeItem(${JSON.stringify(slotCameraKey(SLOT_AUTO))});
    localStorage.setItem(${JSON.stringify(key)}, ${JSON.stringify(JSON.stringify(state))});
  })()`);
  return key;
}

async function continueBoardShot() {
  if (!await evaluate("!!document.querySelector('.title-screen')")) return;
  const { SLOT_AUTO } = await import('../src/storage/save-slots.ts');
  await click('[data-title="slots"]');
  await click(`.slots-mask [data-act="slot-continue"][data-slot="${SLOT_AUTO}"]`);
}

function boardRendererUrl(): string {
  const rootPath = ROOT_ARG?.slice(5) || '_publish';
  const file = fs.readdirSync(path.join(rootPath, 'assets')).find((name) => /^angled-board-.*\.js$/.test(name));
  if (!file) throw new Error('找不到棋盘渲染模块');
  return BASE + 'assets/' + file;
}

if (ARGS.includes('unit-outline')) {
  try {
    const { createMatch, DEFAULT_CONFIG } = await import('../src/core/setup.ts');
    const { playerView } = await import('../src/core/fog.ts');
    const state = createMatch({ ...DEFAULT_CONFIG, size: 12, expansionIds: [] }, 20261123);
    state.fog = false;
    state.current = 'A';
    const cities = state.cities;
    const tiles = state.tiles.map((tile) => ({ ...tile, terrain: 'plain' }));
    state.cities = [];
    state.tiles = state.tiles.map(() => ({ terrain: 'plain', cityId: null }));
    const first = { ...state.units[0]!, id: 'outline-first', type: 'militia', owner: 'A', x: 5, y: 5 };
    const second = { ...first, id: 'outline-second', owner: 'B', x: 6, y: 6 };
    const encode = (units, world = state) => JSON.stringify(playerView({ ...world, units }, 'A'), (_, value) =>
      value instanceof Map ? { outlineMap: [...value] } : value);
    const views = [encode([]), encode([first]), encode([second]), encode([first, second])];
    // 每种外观放一对，覆盖同屏大量不同血量和加成的情况。
    const crowd = createMatch({ ...DEFAULT_CONFIG, size: 32, expansionIds: [] }, 20261123);
    crowd.fog = false;
    crowd.cities = [];
    crowd.tiles = crowd.tiles.map(() => ({ terrain: 'plain', cityId: null }));
    const hp = crowd.unitTypes.militia.maxHp;
    crowd.units = Array.from({ length: crowd.w * crowd.h }, (_, i) => ({
      ...first, id: 'crowd-' + i, x: i % crowd.w, y: Math.floor(i / crowd.w),
      hp: 1 + Math.floor(i / 2) % hp, maxHpBonus: Math.floor(i / (2 * hp)),
    }));
    views.push(encode(crowd.units, crowd));
    const verify = async (url, jsonViews, units, width) => {
      const { createAngledBoard, DEFAULT_ANGLED_CAMERA } = await import(url);
      const views = jsonViews.map((json) => JSON.parse(json, (_, value) =>
        value?.outlineMap ? new Map(value.outlineMap) : value));
      document.documentElement.dataset.motion = 'reduced';
      const check = (camera, frontIndex) => {
        const rearIndex = 1 - frontIndex;
        const frontUnit = units[frontIndex];
        const rearUnit = units[rearIndex];
        const render = (view, ui) => {
          const canvas = document.createElement('canvas');
          const board = createAngledBoard(canvas);
          board.draw(view, ui, camera);
          // 模拟缩放、平移后的浏览器坐标。采样仍以画布实际像素为准。
          const rect = { left: 31, top: 23, width: canvas.width * 0.43, height: canvas.height * 0.43 };
          canvas.getBoundingClientRect = () => rect;
          const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
          const pick = (x, y, preferred) => board.pick(rect.left + (x + 0.5) * rect.width / canvas.width,
            rect.top + (y + 0.5) * rect.height / canvas.height, preferred);
          return { canvas, board, pixels, pick };
        };
        const empty = render(views[0]);
        const rear = render(views[1 + rearIndex]);
        const front = render(views[1 + frontIndex]);
        const both = render(views[3]);
        const atRear = rearUnit.y * width + rearUnit.x;
        const ui = { selectedId: null, selectedCityId: null, targets: [], siegeTargets: [] };
        const tintCases = [
          { reach: [atRear], threat: [] },
          { reach: [], threat: [atRear] },
        ].map((range) => ({
          clear: render(views[0], { ...ui, ...range }),
          withFront: render(views[1 + frontIndex], { ...ui, ...range }),
          visible: 0, hidden: 0, solid: 0,
        }));
        const { canvas, board } = front;
        const [anchorX, anchorY] = board.marker(frontUnit.x, frontUnit.y);
        const res = canvas.width / board.sceneSize().w;
        const count = { rear: 0, wrong: 0, front: 0 };
        const priority = { shared: 0, frontOnly: 0, wrong: 0, sharedPoint: null };
        const rearTarget = [rearUnit.id];
        const bothTargets = [rearUnit.id, frontUnit.id];
        const channels = (a, b, i) => Math.max(...[0, 1, 2].map((c) => Math.abs(a.pixels[i + c] - b.pixels[i + c])));
        const transparentAt = (i) => channels(front, empty, i) === 0;
        const sameCell = (a, b) => a?.x === b.x && a?.y === b.y;
        for (let y = Math.floor(anchorY * canvas.height - 28 * res); y < anchorY * canvas.height; y++) {
          for (let x = Math.floor(anchorX * canvas.width - 13 * res); x < anchorX * canvas.width + 13 * res; x++) {
            const i = (y * canvas.width + x) * 4;
            const transparent = transparentAt(i);
            if (transparent && channels(rear, empty, i) > 20 && sameCell(rear.pick(x, y), rearUnit)) {
              count.rear++;
              if (!sameCell(both.pick(x, y), rearUnit)) count.wrong++;
            } else if (channels(front, empty, i) > 20 && sameCell(both.pick(x, y), frontUnit)) {
              count.front++;
              const hit = both.pick(x, y, rearTarget);
              // 单独绘制后排时可命中其轮廓，才算两个兵模的实心部分重叠。
              if (rear.pick(x, y, rearTarget)?.targetUnitId === rearUnit.id) {
                priority.shared++;
                priority.sharedPoint ??= { u: (x + 0.5) / canvas.width, v: (y + 0.5) / canvas.height, yaw: camera.yaw };
                if (hit?.targetUnitId !== rearUnit.id || both.pick(x, y, bothTargets)?.targetUnitId !== frontUnit.id) {
                  priority.wrong++;
                }
              } else {
                priority.frontOnly++;
                if (hit?.targetUnitId || !sameCell(hit, frontUnit)) priority.wrong++;
              }
            }
            // 相邻像素也透明时才检查裁剪，避开分数坐标处的抗锯齿边缘。
            const stride = canvas.width * 4;
            const inGap = transparent && [i - 4, i + 4, i - stride, i + stride].every(transparentAt);
            for (const range of tintCases) {
              if (channels(range.clear, empty, i) < 15) continue;
              if (inGap) {
                if (channels(range.clear, range.withFront, i) <= 2) range.visible++;
                else range.hidden++;
              } else if (channels(front, empty, i) > 20 && channels(range.withFront, front, i) <= 2) {
                range.solid++;
              }
            }
          }
        }
        return { ...count, priority, ranges: tintCases.map(({ visible, hidden, solid }) => ({ visible, hidden, solid })) };
      };
      const crowd = views[4];
      const board = createAngledBoard(document.createElement('canvas'));
      const proto = CanvasRenderingContext2D.prototype;
      const read = proto.getImageData;
      let samples = 0;
      proto.getImageData = function (...args) {
        samples++;
        return read.apply(this, args);
      };
      try {
        // 只有执子方会绘制行动标记。没有席位的预览里，同一像素外形本就应该共享。
        const commander = { me: crowd.state.units[0].owner, selectedId: null, selectedCityId: null,
          targets: [], siegeTargets: [], reach: [], threat: [], placeable: [] };
        board.draw(crowd, commander, DEFAULT_ANGLED_CAMERA);
        const initial = samples;
        if (!initial || initial >= crowd.state.units.length) throw new Error('同造型单位未复用轮廓');
        const yaw = DEFAULT_ANGLED_CAMERA.yaw + 0.45;
        board.setCamera({ yaw }, true);
        board.setCamera({ yaw });
        if (initial !== samples) throw new Error('仅转动镜头不应重新读取普通兵种像素');
        // 连续视图复用同一个单位对象，也必须在移动、进攻后更新，镜头预览不能留下旧标记。
        const state = structuredClone(crowd.state);
        for (const [moved, acted] of [[false, true], [true, false], [true, true]]) {
          board.setCamera({ yaw: yaw + 0.08 }, true);
          Object.assign(state.units[0], { moved, acted });
          const before = samples;
          board.draw({ ...crowd, state }, commander);
          if (samples === before) throw new Error('行动标记改变后不能沿用旧轮廓 ' + JSON.stringify({ moved, acted }));
        }
        const drawn = samples;
        board.draw(crowd, commander);
        if (samples !== drawn) throw new Error('回到待命时应该命中已有轮廓');
      } finally {
        proto.getImageData = read;
        board.suspend();
      }

      // 大图松手后，高精度层还没画完时也必须能点选。被新视图打断的旧层不能覆盖新画面。
      const large = structuredClone(crowd);
      const s = large.state;
      s.h *= 2;
      s.tiles = s.tiles.concat(s.tiles);
      large.visible = s.tiles.map((_, i) => i);
      const soldier = s.units[0];
      s.units = [soldier];
      const canvas = document.createElement('canvas');
      document.body.append(canvas);
      const scene = createAngledBoard(canvas, { progressive: true });
      const opt = { selectedId: null, targets: [soldier.id], boardZoom: 1, reach: [], threat: [], siegeTargets: [] };
      const camera = { ...DEFAULT_ANGLED_CAMERA, yaw: DEFAULT_ANGLED_CAMERA.yaw + 0.9 };
      const hit = () => {
        const r = canvas.getBoundingClientRect();
        const [x, y] = scene.marker(soldier.x, soldier.y);
        for (let dy = 0; dy < 20; dy++) {
          const cell = scene.pick(r.left + x * r.width, r.top + (y - dy / scene.sceneSize().h) * r.height, [soldier.id]);
          if (cell?.targetUnitId === soldier.id) return true;
        }
        return false;
      };
      const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
      try {
        scene.draw(large, opt, DEFAULT_ANGLED_CAMERA);
        scene.setCamera(camera, true);
        scene.setCamera(camera);
        await frame();
        if (!hit()) throw new Error('松手后点不到当前显示的兵');
        scene.setCamera(DEFAULT_ANGLED_CAMERA, true);
        scene.setCamera(DEFAULT_ANGLED_CAMERA);
        await frame();
        scene.draw({ ...large, state: { ...s, units: [] } }, { ...opt, targets: [] });
        await frame();
        if (hit()) throw new Error('旧镜头覆盖了新局面');
        scene.draw(large, opt);
        scene.setCamera(camera, true);
        const preview = canvas.width * canvas.height;
        scene.setCamera(camera);
        for (let i = 0; i < 80 && canvas.width * canvas.height === preview; i++) {
          if (!hit()) throw new Error('分帧绘制途中丢失目标');
          await frame();
        }
        if (!hit() || canvas.width * canvas.height <= preview) throw new Error('未恢复高清棋盘和点选');
      } finally {
        scene.suspend();
        canvas.remove();
      }
      return [
        check(DEFAULT_ANGLED_CAMERA, 1),
        check({ ...DEFAULT_ANGLED_CAMERA, yaw: DEFAULT_ANGLED_CAMERA.yaw + Math.PI }, 0),
      ];
    };
    const results = await evaluate(`(${verify})(${JSON.stringify(boardRendererUrl())}, ${JSON.stringify(views)}, ${JSON.stringify([first, second])}, ${state.w})`);
    if (results.some(({ rear, wrong, front, ranges }) => !rear || wrong || !front ||
      ranges.some(({ visible, hidden, solid }) => !visible || hidden || !solid))) {
      throw new Error('斜俯视兵模选中或范围遮挡有误：' + JSON.stringify(results));
    }
    console.log('混编大图转动视角复用轮廓，行动后更新。松手时点选连续，新局面不会被旧帧覆盖');
    console.log('两个斜俯视朝向：透明处可选后排，移动和攻击范围透过空隙，实心处保持遮挡');
    if (results.some(({ priority }) => !priority.shared || !priority.frontOnly || priority.wrong)) {
      throw new Error('重叠兵模未按可用目标及前后顺序命中：' + JSON.stringify(results.map(({ priority }) => priority)));
    }

    const point = results[1].priority.sharedPoint;
    const attacker = { ...first, id: 'outline-attacker', type: 'archer', x: 6, y: 4, hp: state.unitTypes.archer.maxHp };
    const game = { ...state, cities, tiles, units: [attacker, first, second] };
    const { readMatchRecord } = await import('../src/storage/match-record.ts');
    for (const input of ['normal', 'shift', 'force']) {
      const key = await seedBoardShot(game);
      const saveKeys = [key, key + ':delta'];
      await evaluate(`(() => {
        localStorage.setItem('warchess:board-angle-cam', ${JSON.stringify(JSON.stringify({ yaw: point.yaw }))});
      })()`);
      await goto(BASE + '?loadSave=1&view=angled&debug=point' + theme);
      await continueBoardShot();
      await clickCellAt(attacker.x, attacker.y, state.w, state.h);
      if (input === 'force') await click('[data-act="force-attack"]');
      const raw = await evaluate(`(() => {
        const canvas = document.querySelector('#board canvas[data-projection="angled"]');
        if (!canvas) throw new Error('缺少斜俯视棋盘');
        const rect = canvas.getBoundingClientRect();
        const clientX = rect.left + ${point.u} * rect.width;
        const clientY = rect.top + ${point.v} * rect.height;
        const raw = window.__boardPoint.at(clientX, clientY);
        canvas.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX, clientY, pointerType: 'mouse' }));
        canvas.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX, clientY, shiftKey: ${input === 'shift'} }));
        return raw;
      })()`);
      await sleep(450); // 棋局动作会合并写入存档。
      const entries = await evaluate(`Object.fromEntries(${JSON.stringify(saveKeys)}.map((key) => [key, localStorage.getItem(key)]))`);
      const after = readMatchRecord({ getItem: (k) => entries[k] ?? null }, key);
      const outcome = {
        raw, attacked: after?.units.find((u) => u.id === attacker.id)?.acted,
        frontHp: after?.units.find((u) => u.id === first.id)?.hp,
        rearHp: after?.units.find((u) => u.id === second.id)?.hp ?? 0,
      };
      if (raw?.x !== first.x || raw?.y !== first.y || !outcome.attacked ||
        outcome.frontHp !== first.hp || outcome.rearHp >= second.hp) {
        throw new Error('主棋盘未攻击重叠处的合法后排目标 (' + input + ')：' + JSON.stringify(outcome));
      }
    }
    console.log('主棋盘普通攻击、Shift 和强制攻击均可从友军重叠处选中敌军；多个合法目标保持前后顺序');
  } finally {
    proc.kill();
    staticServer.close();
  }
  process.exit(0);
}

if (ARGS.includes('water-cache')) {
  try {
    const { createMatch, DEFAULT_CONFIG } = await import('../src/core/setup.ts');
    const { playerView } = await import('../src/core/fog.ts');
    const scene = createMatch({ ...DEFAULT_CONFIG, size: 12, expansionIds: [] }, 20261123);
    scene.fog = false;
    scene.units = [];
    scene.cities = [];
    scene.tiles = scene.tiles.map((tile, i) => {
      const x = i % scene.w;
      const y = Math.floor(i / scene.w);
      return { ...tile, terrain: y === 5 && x > 1 && x < 10 ? 'water' : y < 5 ? 'void' : 'plain' };
    });
    const revealed = { ...scene, tiles: scene.tiles.map((tile) => tile.terrain === 'void' ? { ...tile, terrain: 'plain' as const } : tile) };
    const encodeView = (state) => JSON.stringify(playerView(state, 'A'), (_, value) =>
      value instanceof Map ? { waterProbeMap: [...value] } : value);
    const differentPixels = await evaluate(`(async () => {
      const { createAngledBoard, DEFAULT_ANGLED_CAMERA } = await import(${JSON.stringify(boardRendererUrl())});
      document.documentElement.dataset.motion = 'reduced';
      const revive = (_, value) => value?.waterProbeMap ? new Map(value.waterProbeMap) : value;
      const before = JSON.parse(${JSON.stringify(encodeView(scene))}, revive);
      const after = JSON.parse(${JSON.stringify(encodeView(revealed))}, revive);
      return [DEFAULT_ANGLED_CAMERA, { topDown: true, yaw: 0, tilt: 1 }].map((camera) => {
        const reused = document.createElement('canvas');
        const fresh = document.createElement('canvas');
        const warm = createAngledBoard(reused);
        warm.draw(before, undefined, camera);
        warm.draw(after, undefined, camera);
        createAngledBoard(fresh).draw(after, undefined, camera);
        const pixels = (c) => c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
        const a = pixels(reused);
        const b = pixels(fresh);
        return a.length !== b.length || a.some((channel, i) => channel !== b[i]);
      });
    })()`);
    if (differentPixels.some(Boolean)) throw new Error('逐步揭开陆地后水岸与直接载入不一致');
    console.log('正俯视和斜俯视：逐步揭开与直接载入的水岸像素一致');
  } finally {
    proc.kill();
    staticServer.close();
  }
  process.exit(0);
}


if (ARGS.includes('water-layers')) {
  try {
    const { createMatch, DEFAULT_CONFIG } = await import('../src/core/setup.ts');
    const { playerView } = await import('../src/core/fog.ts');
    const state = createMatch({ ...DEFAULT_CONFIG, size: 32, expansionIds: ['blackout'] }, 20261123);
    const unit = state.units.find(unit => unit.owner === 'A')!;
    const y = Math.max(0, unit.y - 2);
    const waterTypes = ['shallow', 'water', 'deep'] as const;
    for (let x = 0; x < state.w; x++) {
      state.tiles[y * state.w + x] = { terrain: waterTypes[x % waterTypes.length]!, cityId: null };
    }
    const bridge = y * state.w + unit.x;
    state.tiles[bridge] = { terrain: 'water', cityId: null, bridge: { source: 'map' } };
    const clear = playerView({ ...state, fog: false }, 'A');
    const fog = playerView({ ...state, fog: true }, 'A');
    if (!fog.visible.includes(bridge) || fog.visible.length === state.w * state.h) throw new Error('Expected a visible bridge with fog elsewhere');
    const views = JSON.stringify([clear, fog], (_, value) => value instanceof Map ? { waterViewMap: [...value] } : value);

    const verify = async (url, json, start) => {
      const { createAngledBoard, DEFAULT_ANGLED_CAMERA } = await import(url);
      const views = JSON.parse(json, (_, value) => value?.waterViewMap ? new Map(value.waterViewMap) : value);
      document.documentElement.dataset.motion = 'full';
      /*
       * 时钟起点。默认 3000（大多数动效在这一刻刚好停在看得清的状态）。
       * **验证周期性动效时用 `UI_SHOT_CLOCK` 指定几个不同时刻各抓一帧**，
       * 否则你只能看到同一相位。例：`UI_SHOT_CLOCK=1500 npx tsx scripts/ui-shot.ts ...`
       */
      let clock = start;
      const now = performance.now;
      Object.defineProperty(performance, 'now', { configurable: true, value: () => clock });
      const make = (cacheGround) => {
        const canvas = document.createElement('canvas');
        return { canvas, board: createAngledBoard(canvas, { cacheGround }) };
      };
      const cached = make(true);
      const direct = make(false);
      const cameras = [
        DEFAULT_ANGLED_CAMERA,
        { ...DEFAULT_ANGLED_CAMERA, yaw: DEFAULT_ANGLED_CAMERA.yaw + 2.1 },
        { topDown: true, yaw: 0, tilt: 1 },
      ];
      const render = ({ canvas, board }, view, camera) => {
        const proto = CanvasRenderingContext2D.prototype;
        const beginPath = proto.beginPath;
        let paths = 0;
        proto.beginPath = function () {
          if (this.canvas === canvas) paths++;
          return beginPath.call(this);
        };
        try {
          board.draw({ ...view }, undefined, camera);
        } finally {
          proto.beginPath = beginPath;
        }
        return { paths, pixels: canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data };
      };
      let largestDifference = 0;
      const pathCounts = [];
      try {
        for (const view of views) {
          for (const camera of cameras) {
            let firstFrame;
            for (const phase of [0, 700]) {
              clock = start + phase;
              const a = render(cached, view, camera);
              const b = render(direct, view, camera);
              if (a.pixels.length !== b.pixels.length) throw new Error('Water layer dimensions changed');
              if (phase === 0) firstFrame = a.pixels;
              if (phase === 700 && view === views[0]) {
                if (!a.pixels.some((value, i) => value !== firstFrame[i])) throw new Error('Water animation stopped');
                if (a.paths >= b.paths) throw new Error('The animated frame repainted the water base');
                pathCounts.push([b.paths, a.paths]);
              }
              // Compare the displayed colour on the board's light background.
              let overTwo = 0;
              for (let i = 0; i < a.pixels.length; i += 4) {
                const aAlpha = a.pixels[i + 3] / 255;
                const bAlpha = b.pixels[i + 3] / 255;
                let delta = 0;
                for (let ch = 0; ch < 3; ch++) {
                  const left = (a.pixels[i + ch] - 240) * aAlpha;
                  const right = (b.pixels[i + ch] - 240) * bAlpha;
                  delta = Math.max(delta, Math.abs(left - right));
                }
                largestDifference = Math.max(largestDifference, delta);
                if (delta > 2) overTwo++;
              }
              if (largestDifference > 8 || overTwo > a.pixels.length / 20_000) {
                throw new Error('Water foreground order changed: ' + JSON.stringify({ camera, phase, largestDifference, overTwo }));
              }
            }
          }
        }
      } finally {
        cached.board.suspend();
        direct.board.suspend();
        Object.defineProperty(performance, 'now', { configurable: true, value: now });
      }
      return { largestDifference, pathCounts };
    };
    const result = await evaluate('(' + verify.toString() + ')(' + [boardRendererUrl(), views, Number(process.env.UI_SHOT_CLOCK ?? 3000)].map(JSON.stringify).join(',') + ')');
    console.log('Animated water path counts before/after: ' + JSON.stringify(result));
  } finally {
    proc.kill();
    staticServer.close();
  }
  process.exit(0);
}

if (ARGS.includes('home-pause')) {
  try {
    const { createMatch, DEFAULT_CONFIG } = await import('../src/core/setup.ts');
    const scene = createMatch({ ...DEFAULT_CONFIG, size: 32, expansionIds: [] }, 20261123);
    scene.fog = false;
    await seedBoardShot(scene);
    await goto(BASE + '?loadSave=1&ui=modern&motion=full&view=angled');
    await continueBoardShot();
    const samples = () => evaluate(`(async () => {
      const stage = document.querySelector('#board canvas');
      if (!stage) throw new Error('对局画布未加载');
      let frames = 0;
      const proto = CanvasRenderingContext2D.prototype;
      const original = proto.drawImage;
      proto.drawImage = function(...args) {
        if (this.canvas === stage) frames++;
        return original.apply(this, args);
      };
      try {
        await new Promise(resolve => setTimeout(resolve, 480));
        return { frames, atHome: !!document.querySelector('.title-screen') };
      } finally {
        proto.drawImage = original;
      }
    })()`);
    const start = await samples();
    await click('[data-act="settings"]');
    await click('[data-act="new-game"]');
    const home = await samples();
    await continueBoardShot();
    const resumed = await samples();
    if (start.atHome || start.frames === 0 || !home.atHome || home.frames !== 0 || resumed.atHome || resumed.frames === 0) {
      throw new Error('首页暂停或续局恢复失败：' + JSON.stringify({ start, home, resumed }));
    }
    console.log('对局画布合成次数（对局 / 首页 / 续局）：' + [start.frames, home.frames, resumed.frames].join(' / '));
  } finally {
    proc.kill();
    staticServer.close();
  }
  process.exit(0);
}

if (ARGS.includes('ground-cache')) {
  try {
    const { createMatch, DEFAULT_CONFIG } = await import('../src/core/setup.ts');
    const { playerView } = await import('../src/core/fog.ts');
    const { applyAction, cityAt, cityTiles, reachableTiles } = await import('../src/core/rules.ts');
    const scene = createMatch({ ...DEFAULT_CONFIG, size: 32, expansionIds: [] }, 20261123);
    scene.fog = false;
    const unit = scene.units.find((u) => u.owner === 'A' && u.type === 'militia' && !cityAt(scene, u.x, u.y))!;
    const city = scene.cities.find((c) => c.owner === 'A')!;
    const garrison = { ...unit, id: 'ground-cache-garrison', x: city.x, y: city.y };
    scene.units.push(garrison);
    const spot = [...reachableTiles(scene, unit).keys()]
      .map(i => ({ x: i % scene.w, y: Math.floor(i / scene.w) }))
      .find(({ x, y }) => !cityAt(scene, x, y))!;
    const moved = applyAction(scene, { type: 'MOVE', unitId: unit.id, ...spot });
    if (!moved.ok) throw new Error('移动用例无法建立');
    const swapped = {
      ...moved.state,
      units: moved.state.units.map((u) => u.id === garrison.id ? { ...u, x: u.x + 1 } : u),
    };
    const fogged = { ...swapped, fog: true, config: { ...swapped.config, expansionIds: ['blackout'] } };
    const foggedView = playerView(fogged, 'A');
    const hiddenCity = foggedView.state.cities.find(c => c.owner === 'B' && cityTiles(c).every(({ x, y }) =>
      !foggedView.visible.includes(y * fogged.w + x)))!;
    const rememberedTiles = new Map(foggedView.rememberedTiles);
    for (const { x, y } of cityTiles(hiddenCity)) {
      const index = y * fogged.w + x;
      rememberedTiles.set(index, fogged.tiles[index].terrain);
    }
    const memory = { id: hiddenCity.id, owner: hiddenCity.owner, era: hiddenCity.era, ruined: false, seenAt: 0 };
    const remembered = { ...foggedView, rememberedTiles, rememberedCities: new Map([[memory.id, memory]]) };
    const corrected = { ...remembered, rememberedCities: new Map([[memory.id, { ...memory, ruined: true }]]) };
    const views = [playerView(scene, 'A'), playerView(moved.state, 'A'), playerView(swapped, 'A'), foggedView, remembered, corrected];
    const inputs = JSON.stringify(views, (_, value) => value instanceof Map ? { groundProbeMap: [...value] } : value);
    const verify = (async (url, json, residentId, cityId) => {
      const { createAngledBoard, DEFAULT_ANGLED_CAMERA } = await import(url);
      document.documentElement.dataset.motion = 'reduced';
      const views = JSON.parse(json, (_, value) => value?.groundProbeMap ? new Map(value.groundProbeMap) : value);
      const ui = { selectedId: residentId, selectedCityId: cityId, reach: [], targets: [], siegeTargets: [], placeable: [], threat: [] };
      const make = (cacheGround) => {
        const canvas = document.createElement('canvas');
        canvas.getBoundingClientRect = () => new DOMRect(0, 0, canvas.width, canvas.height);
        return { canvas, renderer: createAngledBoard(canvas, { cacheGround }) };
      };
      const pixels = ({ canvas }) => canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      const results = [];
      for (const camera of [DEFAULT_ANGLED_CAMERA, { topDown: true, yaw: 0, tilt: 1 }]) {
        const kept = make(true);
        const fresh = make(false);
        kept.renderer.draw(views[0], ui, camera);
        fresh.renderer.draw(views[0], ui, camera);
        for (const [i, view] of views.slice(1).entries()) {
          const proto = CanvasRenderingContext2D.prototype;
          const original = proto.beginPath;
          let paths = 0;
          proto.beginPath = function () {
            paths++;
            return original.call(this);
          };
          let keptPaths, freshPaths;
          try {
            kept.renderer.draw(view, ui, camera);
            keptPaths = paths;
            paths = 0;
            fresh.renderer.draw(view, ui, camera);
            freshPaths = paths;
          } finally {
            proto.beginPath = original;
          }
          if (i === 0 && keptPaths >= freshPaths) throw new Error('普通走子没有复用底图');
          if (i !== 0 && keptPaths !== freshPaths) throw new Error('Ground raster was not rebuilt after an invalidation');
          const a = pixels(kept);
          const b = pixels(fresh);
          let differentPixels = 0;
          let maxDifference = 0;
          for (let j = 0; j < a.length; j += 4) {
            const difference = Math.max(
              Math.abs(a[j] - b[j]), Math.abs(a[j + 1] - b[j + 1]),
              Math.abs(a[j + 2] - b[j + 2]), Math.abs(a[j + 3] - b[j + 3]),
            );
            if (difference === 0) continue;
            differentPixels++;
            maxDifference = Math.max(maxDifference, difference);
          }
          // Canvas compositing can round a few antialiased pixels differently when the terrain is snapshotted.
          const result = { topDown: Boolean(camera.topDown), i, differentPixels, maxDifference };
          if (a.length !== b.length || maxDifference > 2 || differentPixels > 64) {
            throw new Error('Ground raster mismatch: ' + JSON.stringify(result));
          }
          results.push(result);
          for (let j = 0; j < 256; j++) {
            const x = ((j * 83) % 257) / 257 * kept.canvas.width;
            const y = ((j * 97) % 251) / 251 * kept.canvas.height;
            if (JSON.stringify(kept.renderer.pick(x, y)) !== JSON.stringify(fresh.renderer.pick(x, y))) {
              throw new Error('底图复用改变了点击命中');
            }
          }
        }
        kept.renderer.suspend();
        fresh.renderer.suspend();
      }
      return results;
    });

    const results = await evaluate('(' + verify.toString() + ')(' + [boardRendererUrl(), inputs, garrison.id, city.id].map(JSON.stringify).join(',') + ')');
    console.log('Ground cache (aligned hits and raster samples): ' + JSON.stringify(results));
  } finally {
    proc.kill();
    staticServer.close();
  }
  process.exit(0);
}

if (ARGS.includes('angled')) {
  /*
   * 斜俯视棋盘（2026-11-23）。
   *
   * 这一块是**唯一能证明它真的画出来了**的地方：jsdom 没有 CanvasRenderingContext2D，
   * 规则/冒烟测试只能验"降级不炸"，验不了"看得见"。所以这里拿真 Edge 拍一张，
   * 顺便断言画布有实际尺寸（不是 0×0 或被 hidden）。
   *
   * 用法：node --experimental-strip-types scripts/ui-shot.ts angled [modern]
   */
  const { createMatch, DEFAULT_CONFIG } = await import('../src/core/setup.ts');
  const scene = createMatch({ ...DEFAULT_CONFIG, expansionIds: [] }, 20261123);
  scene.fog = false;
  scene.current = 'A';
  const BIG = ARGS.includes('big');
  const fogOn = ARGS.includes('fog');
  scene.fog = fogOn;
  if (BIG) {
    // 32×32 的图要重开一局：棋盘尺寸是建局时定的，改不了
    const big = createMatch({ ...DEFAULT_CONFIG, expansionIds: [], size: 32 }, 20261123);
    big.fog = fogOn;
    big.current = 'A';
    scene.units = big.units;
    scene.cities = big.cities;
    scene.tiles = big.tiles;
    scene.w = big.w;
    scene.h = big.h;
  }
  /*
   * **`momentum` 这一档要先摆一局对峙的兵**（2026-12-11）。
   *
   * 默认场景是"双方各一座城 + 一个工人"，没有战斗兵——`fieldMomentum` 找不到
   * "我方第一个战斗兵"就整张图不画，截出来是空的。
   * 这里在中间摆两小队（我方 3 个火枪、敌方 3 个民兵），射程 1、隔 2 格，
   * 让势头场自然形成一个"贴脸吃亏、拉开占优"的形状。
   */
  if (ARGS.includes('momentum')) {
    const { playerView: pv } = await import('../src/core/fog.ts');
    void pv;
    const mkUnit = (id: string, type: string, owner: string, x: number, y: number): unknown => ({
      id, type, owner, x, y, hp: scene.unitTypes[type]?.maxHp ?? 10, moved: false, acted: false, kills: 0,
    });
    const mid = Math.floor(scene.w / 2);
    const midY = Math.floor(scene.h / 2);
    /*
     * ⚠️ **兵种射程要够大，才看得见"场"的形状**。
     * 火枪/民兵射程 1，只压得住贴身那 5 格，截出来是零星几个数——
     * 那不是 bug，是数据本身的样子。这里临时把射程改成 4（**只改存档里的这份**，
     * 不动 `config.ts`），才能看出"内圈吃亏、外圈占优"的层次。
     */
    const wideRange = (type: string): void => {
      const def = scene.unitTypes[type];
      if (def) def.range = 4;
    };
    wideRange('musketeer');
    wideRange('militia');
    scene.units = [
      ...scene.units,
      mkUnit('mom-a1', 'musketeer', 'A', mid - 3, midY),
      mkUnit('mom-a2', 'musketeer', 'A', mid - 3, midY + 1),
      mkUnit('mom-a3', 'militia', 'A', mid - 2, midY),
      mkUnit('mom-b1', 'militia', 'B', mid + 2, midY),
      mkUnit('mom-b2', 'militia', 'B', mid + 2, midY + 1),
      mkUnit('mom-b3', 'militia', 'B', mid + 3, midY),
    ] as never;
  }
  /*
   * `cultivation` 这一档：把五种修士放进真实棋盘（2026-12-11）。
   *
   * 为什么必须实机拍：修士美术初版在平面预览页里看着还行，放到斜俯视棋盘上
   * 才发现比例和朝向都不对——预览页是 2D 平面，游戏是 3D 斜俯视，
   * **只靠平面预览判断体态是不可靠的**。这一档专门给美术用。
   *
   * 五个人排两排：前排凡胎（0 级），后排登仙（8 级），一眼看出境界差异。
   */
  if (ARGS.includes('cultivation')) {
    const { createMatch: makeCult } = await import('../src/core/setup.ts');
    const cult = makeCult({ ...DEFAULT_CONFIG, expansionIds: ['cultivation'] }, 20261211);
    cult.fog = false;
    cult.current = 'A';
    scene.units = cult.units;
    scene.cities = cult.cities;
    scene.tiles = cult.tiles;
    scene.w = cult.w;
    scene.h = cult.h;
    scene.unitTypes = cult.unitTypes;
    /*
     * `air`：御空（layer = 'air'）。摆两组对照——第一排在地面，第二排御空，
     * 同一排里五个流派都有，专门看"腾云驾雾"画得像不像。
     */
    const wantAir = ARGS.some((a) => a === 'air' || a.startsWith('air='));
    const add = (id: string, type: string, x: number, y: number, rank: number, air = false): unknown => ({
      id, type, owner: 'A', x, y,
      hp: scene.unitTypes[type]?.maxHp ?? 20,
      moved: false, acted: false, kills: 0,
      ...(air ? { layer: 'air' as const } : {}),
      custom: { rank, exp: 0 },
    });
    const ids = ARGS.includes('pair') ? ['sword-cultivator', 'blood-cultivator'] : ['qi-cultivator', 'sword-cultivator', 'body-cultivator', 'blood-cultivator', 'soul-cultivator'];
    /*
     * ⚠️ 坐标**绝不能放在图的最下两行**（y=10/11）。
     * 斜俯视的画布是从上往下压扁的，最下两行正好落在视野边缘、被裁掉——
     * 数据在、`drawUnit` 也被调用了，但屏幕上就是没有。
     * （2026-12-11 在这上面白查了三轮：先怀疑注册、再怀疑存档，最后是坐标。）
     *
     * 这里用地图正中的空地：4~9 行、5~9 列（12×12 图，中间那块是 plain）。
     */
    const baseX = 5, baseY = 4;
    /*
     * `ladder`：**同一个修士的 10 个等级排成一行**，专门看境界差异。
     *
     * 这是画境界美术时唯一有意义的视图——五种流派并排只看得出一件衣服，
     * 同一个人 0~9 级连起来才看得出"长高了没有、光变了没有"。
     * 摆两行（前排除非御空），行距 1 格。
     */
    /*
     * `empty`：**把测试地图清干净**——单位、城、地形一起。
     *
     * ⚠️ 必须放在所有档位的**前面**（公共位置），不能塞进某一个分支：
     * 一开始它写在 `buildings` 分支里，结果 `sect` 档根本没清，
     * 建筑照样长在河里、被城墙挡着（2026-12-12 又踩了一次）。
     *
     * ⚠️ 地形也要抹平（用户：「你的测试地图没有全部抹成平原，
     * 有些建筑都跑到水里面了」）。原来只清 `units` 和 `cities`，
     * 地形原样带过去，随机地图上有河有山，建筑摆上去就"长在水里"——
     * 我看着像在检查美术，其实在检查一张错的地图。
     */
    if (ARGS.includes('empty')) {
      scene.units = [];
      scene.cities = [];
      for (const tile of scene.tiles) {
        tile.terrain = 'plain';
        tile.cityId = null;
        delete tile.bridge;
      }
    }
    if (ARGS.includes('summons')) {
      /*
       * `summons`：**四件法术召唤物并排**。
       * 前两件是人形（要靠"空壳 vs 完整"区分），后两件是器物。
       */
      scene.units = [
        ...scene.units.filter((u: { owner: string }) => u.owner !== 'A'),
        add('s1', 'cultivation-ling-shen', 3, 3, 0),
        add('s2', 'cultivation-clone', 5, 3, 0),
        add('s3', 'cultivation-miao-men', 7, 3, 0),
        add('s4', 'cultivation-hun-deng', 9, 3, 0),
        // 灵体是空中单位（air=true），环会投在下方地面
        add('s5', 'cultivator-spirit', 11, 3, 0, true),
      ] as never;
      console.log('[summons] 摆了四件召唤物');
    } else if (ARGS.includes('masters')) {
      /*
       * `masters`：**阵师三档并排**，看"由浅到深"的档次有没有读出来。
       */
      scene.units = [
        ...scene.units.filter((u: { owner: string }) => u.owner !== 'A'),
        add('m1', 'cultivation-formation-master', 3, 3, 0),
        add('m2', 'cultivation-formation-master-2', 5, 3, 0),
        add('m3', 'cultivation-formation-master-3', 7, 3, 0),
      ] as never;
      console.log('[masters] 摆了阵师三档');
    } else if (ARGS.includes('artifacts')) {
      /*
       * `artifacts`：**四件法器并排**。它们是 combat 单位，会悬浮，
       * 所以排一行、留一格间距，看得出"悬浮高度"和"体型"的差别。
       */
      scene.units = [
        ...scene.units.filter((u: { owner: string }) => u.owner !== 'A'),
        add('a1', 'cultivation-artifact-wood', 3, 3, 0),
        add('a2', 'cultivation-artifact-stone', 5, 3, 0),
        add('a3', 'cultivation-artifact-water', 7, 3, 0),
        add('a4', 'cultivation-artifact-fire', 9, 3, 0),
      ] as never;
      console.log('[artifacts] 摆了四件法器');
    } else if (ARGS.includes('formations')) {
      /*
       * `formations`：**四座阵法并排**。它们贴地，所以要配 `empty`
       * （抹平地形）才看得清——草地纹理会把阵纹吃掉一半。
       */
      scene.units = [
        ...scene.units.filter((u: { owner: string }) => u.owner !== 'A'),
        add('fm1', 'cultivation-kill-formation', 3, 3, 0),
        add('fm2', 'cultivation-seal-formation', 5, 3, 0),
        add('fm3', 'cultivation-guard-formation', 3, 6, 0),
        add('fm4', 'cultivation-teleport-formation', 5, 6, 0),
      ] as never;
      console.log('[formations] 摆了四座阵法');
      for (const t of ['cultivation-kill-formation','cultivation-seal-formation','cultivation-guard-formation','cultivation-teleport-formation']) {
        console.log('  兵种表有', t, '?', !!scene.unitTypes[t]);
      }
    } else if (ARGS.includes('forge')) {
      /*
       * `forge`：**三档炼器炉并排**，看"一套画法递增"有没有读出来。
       * 一档土窑（最矮）→ 二档玉拱地火 → 三档青铜鼎 + 悬空器胚。
       */
      scene.units = [
        ...scene.units.filter((u: { owner: string }) => u.owner !== 'A'),
        add('f1', 'cultivation-forge-1', 3, 3, 0),
        add('f2', 'cultivation-forge-2', 5, 3, 0),
        add('f3', 'cultivation-forge-3', 7, 3, 0),
      ] as never;
      console.log('[forge] 摆了三档炼器炉');
    } else if (ARGS.includes('sect')) {
      /*
       * `sect`：**宗门系列**。目前只有宗门大殿（2×2），
       * 后面每画一座就往这个列表里加一行。
       * 配 `empty` 抹平地形、配 `fitcheck` 画格子边界。
       */
      scene.units = [
        ...scene.units.filter((u: { owner: string }) => u.owner !== 'A'),
        // 一排排开，互不遮挡（12×12 图，下半部是空地）
        add('s-hall', 'cultivation-sect', 1, 2, 0),
        add('s-scripture', 'cultivation-scripture-pavilion', 5, 2, 0),
        add('s-silent', 'cultivation-silent-pavilion', 7, 2, 0),
        add('s-alchemy', 'cultivation-alchemy-furnace', 9, 2, 0),
        add('s-spring', 'cultivation-spirit-spring', 6, 5, 0),
      ] as never;
      console.log('[sect] 摆了 5 座宗门建筑（大殿 2×2 + 四座 1×1）');
    } else if (ARGS.includes('buildings')) {
      /*
       * `buildings`：**修真包地块建筑并排**（灵田 / 灵矿 / 散灵台）。
       * 下面一排摆三座现有建筑做对照（箭塔 / 磨坊 / 农田）——
       * 确认新建筑和它们是同一个透视、同一个投影方向、差不多的体量。
       */
      scene.units = [
        ...scene.units.filter((u: { owner: string }) => u.owner !== 'A'),
        /*
         * 摆位要避开城（城在 4,2 和 8,1 附近，占地 2×2；`empty` 时城已清空，
         * 但默认档里它们还在）。这一排取 y=8：地图下半部是空地。
         */
        add('b-field', 'cultivation-spirit-field', 2, 8, 0),
        add('b-mine', 'cultivation-spirit-mine', 4, 8, 0),
        add('b-tower', 'cultivation-spirit-tower', 6, 8, 0),
        // 对照：现有建筑（铁器时代的箭塔 / 磨坊），摆在同一排右边
        add('o-tower', 'tower', 8, 8, 0),
        add('o-mill', 'mill', 5, 10, 0),
      ] as never;
      console.log('[buildings] 摆了 3 座修真建筑 + 2 座对照');
    } else if (ARGS.includes('workers')) {
      /*
       * `workers`：**三个建造工人并排放大**（仆役 / 执事 / 管事）。
       * 画工人时用这一档：和修士摆一起看着小，单独放大才看得清衣料和手里东西。
       */
      scene.units = [
        ...scene.units.filter((u: { owner: string }) => u.owner !== 'A'),
        add('w-servant', 'cultivation-servant', 5, 4, 0),
        add('w-deacon', 'cultivation-deacon', 6, 4, 0),
        add('w-steward', 'cultivation-steward', 7, 4, 0),
        // 下面一排放三个修士做对照：确认工人和修士是同一套骨架和画风
        add('w-qi', 'qi-cultivator', 5, 6, 0),
        add('w-sword', 'sword-cultivator', 6, 6, 0),
        add('w-soul', 'soul-cultivator', 7, 6, 0),
      ] as never;
      console.log('[workers] 摆了 3 个工人 + 3 个修士（对照骨架）');
    } else if (ARGS.includes('rollcall')) {
      /*
       * `rollcall`：**修真包全兵种点名**。每个单位各摆一个，排成网格。
       *
       * 用途是清点"还有哪些没有美术"——没有画笔的单位会退化成一格白卡片
       * （`angled-board.ts` 的 paintUnit 兜底画法），一眼就能数出来。
       * 颜色区分：有美术的人形，没美术的是白底汉字牌。
       */
      const { UNIT_IDS } = await import('../src/core/cultivation/identity.ts');
      const all = Object.values(UNIT_IDS) as string[];
      const cols = 7;
      scene.units = [
        ...scene.units.filter((u: { owner: string }) => u.owner !== 'A'),
        ...all.map((t, i) => add(`rc-${t}`, t,
          1 + (i % cols), 1 + Math.floor(i / cols), 0)),
      ] as never;
      console.log('[rollcall] 摆了', all.length, '个修真单位');
      const missing = all.filter((t) => !scene.unitTypes[t]);
      if (missing.length) console.log('  ⚠️ 兵种表里没有:', missing.join(', '));
    } else if (ARGS.some((a) => a === 'ladder' || a.startsWith('ladder='))) {
      const arg = ARGS.find((a) => a.startsWith('ladder='))?.split('=')[1] ?? 'qi-cultivator';
      const [which, rankList] = arg.includes(':') ? arg.split(':') : [arg, null];
      const ranks = rankList ? rankList.split(',').map(Number) : Array.from({ length: 10 }, (_, i) => i);
      // 两行各 5 个：12 格宽的图上，5 个一格一人正好不挤，行距 1 格
      scene.units = [
        ...scene.units,
        ...ranks.map((r, i) =>
          add(`ladder-${r}`, which, 2 + (i % 5), 4 + Math.floor(i / 5), r)),
      ] as never;
      console.log('[ladder] 摆了', ranks.length, '个等级:', ranks.join(','), '兵种:', which);
    } else if (wantAir) {
      /*
       * 只摆一对：左边地面、右边御空，同一个流派同一个等级。
       * 摆了十几个人反而看不清——这一档就是给"腿有没有、云像不像"用的。
       * `air=/sword` 这类后缀可以换流派，等级用 `rank=5`。
       */
      /*
       * `air=<画里用的 key>` 到兵种 id 的映射。注意**不能直接拼**：
       * 体修的画笔 key 是 `fist`，兵种 id 却是 `body-cultivator`
       * （2026-12-12 这里拼错过一次，结果那个人根本没上棋盘）。
       */
      const ART_KEY_TO_TYPE: Record<string, string> = {
        qi: 'qi-cultivator', sword: 'sword-cultivator',
        fist: 'body-cultivator', blood: 'blood-cultivator', soul: 'soul-cultivator',
      };
      const artKey = ARGS.find((a) => a.startsWith('air='))?.split('=')[1] ?? 'qi';
      const one = ART_KEY_TO_TYPE[artKey] ?? 'qi-cultivator';
      const rk = Number(ARGS.find((a) => a.startsWith('rank='))?.split('=')[1] ?? 3);
      scene.units = [
        ...scene.units,
        add('cmp-gnd', one, baseX, baseY + 1, rk, false),
        add('cmp-air', one, baseX + 2, baseY + 1, rk, true),
      ] as never;
      console.log('[air] 地面 vs 御空：', one, rk, '级');
    } else {
      scene.units = [
        ...scene.units,
        // 前排：凡胎 0 级
        ...ids.map((t, i) => add(`cult-0-${i}`, t, baseX + i, baseY, 0)),
        // 后排：登仙 8 级
        ...ids.map((t, i) => add(`cult-8-${i}`, t, baseX + i, baseY + 1, 8)),
      ] as never;
      // 拍完要能数：这 10 个人必须都在
      console.log('[cultivation] 摆了', ids.length * 2, '个修士 @', baseX, baseY, '/', baseX, baseY + 1);
    }
  }
  /*
   * `darkturmoil` 这一档（2026-12-13）：黑暗动乱扩展包的美术视图。
   *
   * 为什么和 `cultivation` 分成两个分支、而不是在那边加一个后缀：
   * 两边的 `add()` 差得太多——修士要 `custom.rank`（境界），怪不要；
   * 怪要 `owner: 'B'`（它们是敌人那一侧），修士是 `'A'`。
   * 混在一个分支里，`add` 会长出七八个可选参数，谁都不敢动。
   *
   * ⚠️ 两个包**必须同时开**：主线关卡就是
   * `require: ['cultivation', 'dark-turmoil']`，同场作战。
   * 截图里没有修士，就检查不了"敌我分不分得开"——那是这个包的第一判据。
   *
   * 摆在 B 方（敌方），修士摆在 A 方（玩家），一眼看阵营。
   */
  if (ARGS.includes('darkturmoil')) {
    const { createMatch: makeDT } = await import('../src/core/setup.ts');
    const dt = makeDT(
      { ...DEFAULT_CONFIG, expansionIds: ['cultivation', 'dark-turmoil'] },
      20261213,
    );
    dt.fog = false;
    dt.current = 'A';
    scene.units = dt.units;
    scene.cities = dt.cities;
    scene.tiles = dt.tiles;
    scene.w = dt.w;
    scene.h = dt.h;
    scene.unitTypes = dt.unitTypes;
    /* 怪摆 B 方：它们是敌人。修士对照摆 A 方。 */
    const add = (id: string, type: string, x: number, y: number, owner = 'B'): unknown => ({
      id, type, owner, x, y,
      hp: scene.unitTypes[type]?.maxHp ?? 20,
      moved: false, acted: false, kills: 0,
    });
    /*
     * `empty`：抹平地形。**必须写在所有档位之前**——修真那档就是因为塞在
     * 某个分支里，别的档全没清（2026-12-12 踩过）。这里照抄它的位置。
     */
    /*
     * `rollcall` 也要清场：点名图上有树、有城、有河，"影卫"会被树挡住一半，
     * 那就没法数了。`empty` 或者 `rollcall` 都清（2026-12-13 撞上）。
     */
    if (ARGS.includes('empty') || ARGS.includes('rollcall')) {
      scene.units = [];
      scene.cities = [];
      for (const tile of scene.tiles) {
        tile.terrain = 'plain';
        tile.cityId = null;
        delete tile.bridge;
      }
    }
    /*
     * ⚠️ 坐标别放最下两行（斜俯视会把视野边缘裁掉，修真那档白查过三轮）。
     * 12×12 图，用 2~9 行。列距 2 格：怪比人宽，贴着摆会互相盖住轮廓。
     */
    const placed: unknown[] = [];
    const add2 = (id: string, type: string, x: number, y: number, owner = 'B'): void => {
      placed.push(add(id, type, x, y, owner));
    };
    /*
     * ⚠️ **列距至少 3 格**。白卡片（没有美术时的兜底）本身约 1.5 格宽，
     * 列距 2 格时"影卫"和"号卫"会叠在一起看不出谁是谁（2026-12-13 撞上）。
     * 有美术之后卡片换成真实模型，间距可以再收——但现在收不得。
     */
    const COL_GAP = 3;
    const ROW_GAP = 2;
    const drop = (list: ReadonlyArray<string>, baseX: number, baseY: number, cols: number): void => {
      for (let i = 0; i < list.length; i += 1) {
        add2(`dt-${list[i]}`, list[i]!, baseX + (i % cols) * COL_GAP, baseY + Math.floor(i / cols) * ROW_GAP);
      }
    };
    /*
     * `shadows` 这一组按**上中下竖排**摆，不横排（2026-12-13）。
     * 三件横排要跨 7 格，透视下最右边那件必被画面裁掉；
     * 竖排只占 3 格高，取景框好框，也符合"贴地 → 浮起 → 浮更高"的阅读顺序。
     */
    const SHADOWS = ['shadow-beast', 'shade', 'shadow-lord'];
    const BLOOD = ['blood-pool', 'flesh', 'blood-core'];
    const BONES = ['bone-skeleton', 'bone-corpse', 'bone-unnamed'];
    const WEIRD = ['black-locust', 'black-cocoon', 'unnamable'];
    const THRALLS = ['bronze-guard', 'puppet-wreck', 'shadow-guard', 'horn-guard', 'puppet-master', 'soul-hooker', 'blood-medic'];
    const EMPEROR = ['corpse-emperor', 'mortal-immortal', 'slumber-site', 'imperial-stele', 'funerary-urn'];

    if (ARGS.some((a) => a.startsWith('solo=')) || ARGS.some((a) => a.startsWith('solo-air='))) {

      /*
       * `solo=<id>`：**只摆一件、摆在正中**，用来实机放大看细节。
       * 后面的 `solo=` 块会点三次放大按钮，再只截那一格放大 5 倍。
       */
      /*
       * `solo-air=<id>`：**在 solo 的基础上把这个单位放到空中层**，
       * 用来验「腾空」的美术（黑云、地面投影、血条位置）。
       *
       * 引擎靠 `unit.layer === 'air'` 判腾空，并把 `y` 抬高 10，
       * 所以这里只改 layer，抬升由引擎自己做（别手动改 y，
       * 那会和血条、阵营环的偏移算两遍）。
       */
      const soloAir = ARGS.some((a) => a.startsWith('solo-air='));
      const id = soloAir
        ? ARGS.find((a) => a.startsWith('solo-air='))!.slice(9)
        : ARGS.find((a) => a.startsWith('solo='))!.slice(5);
      add2(`solo-${id}`, id, 6, 6);
      if (soloAir) {
        (placed[placed.length - 1] as { layer?: string }).layer = 'air';
        console.log('[darkturmoil] 腾空版:', id);
      }
      /*
       * 并排放一个修士做参照 —— 这个包的第一判据是"和修真同框分不分得开"，
       * 只看一件东西没法判断大小和调子对不对。修士是 A 方（玩家）。
       */
      add2('solo-ref-qi', 'qi-cultivator', 4, 6, 'A');
      /* 右边参照用**民兵**：作者说「连民兵都能一眼看出朝向」，就拿它当标尺 */
      add2('solo-ref-sword', 'swordsman', 8, 6, 'A');
      /*
       * `stack`：**同一格上空中 + 地面各一个**，专门验血条会不会重合。
       * 这是用户 2026-12-13 提的场景：「有时候会有飞行单位和地面单位位置重合」。
       */
      if (ARGS.includes('stack')) {
        /*
         * 同一格：地面一个（骸骨，有画笔）+ 空中一个（修士，有画笔）。
         * 用两个**都画得出**的东西，才看得出两条血条有没有重合。
         */
        add2('stack-ground', 'bone-skeleton', 6, 3, 'B');
        add2('stack-air', 'qi-cultivator', 6, 3, 'A');
        (placed[placed.length - 1] as { layer?: string }).layer = 'air';
      }
      scene.units = [...scene.units, ...placed] as never;
      console.log('[darkturmoil] 单件特写:', id);
    } else if (ARGS.includes('shadows')) {
      /* 竖排：同一列（x=5），从上到下三格间距 3（影主最高，要留头顶空间） */
      add2('dt-shadow-beast', 'shadow-beast', 5, 2);
      add2('dt-shade', 'shade', 5, 5);
      add2('dt-shadow-lord', 'shadow-lord', 5, 8);
      scene.units = [...scene.units, ...placed] as never;
      console.log('[darkturmoil] 影系三件（竖排）');
    } else if (ARGS.includes('blood')) {
      drop(BLOOD, 3, 3, 3);
      scene.units = [...scene.units, ...placed] as never;
      console.log('[darkturmoil] 血系三件');
    } else if (ARGS.includes('bones')) {
      drop(BONES, 3, 3, 3);
      scene.units = [...scene.units, ...placed] as never;
      console.log('[darkturmoil] 骨系三件');
    } else if (ARGS.includes('weird')) {
      drop(WEIRD, 3, 3, 3);
      scene.units = [...scene.units, ...placed] as never;
      console.log('[darkturmoil] 诡异系三件');
    } else if (ARGS.includes('thralls')) {
      drop(THRALLS, 2, 3, 3);
      scene.units = [...scene.units, ...placed] as never;
      console.log('[darkturmoil] 卫系七件');
    } else if (ARGS.includes('emperor')) {
      drop(EMPEROR, 2, 3, 3);
      scene.units = [...scene.units, ...placed] as never;
      console.log('[darkturmoil] 帝系五件');
    } else if (ARGS.includes('rollcall')) {
      /*
       * 全兵种点名：27 个各摆一个，排成网格。
       * **没画的是白底汉字牌**——这是清点的唯一可信办法
       * （别信脚本里的 `have` 集合，修真包被它骗过好几版）。
       *
       * 下面再摆一排修士做对照：那是"敌我分不分得开"的检查。
       */
      const { DARK_TURMOIL_UNIT_IDS } = await import('../src/ui/dark-turmoil/index.ts');
      /*
       * 点名用 **3 列**：27 个 / 3 = 9 行，正好把 12×12 的图竖向铺满；
       * 4 列时第 4 列的卡片会压到第 3 列（白卡片约 1.5 格宽，2026-12-13 撞上）。
       */
      const cols = 3;
      for (let i = 0; i < DARK_TURMOIL_UNIT_IDS.length; i += 1) {
        add2(`rc-${DARK_TURMOIL_UNIT_IDS[i]}`, DARK_TURMOIL_UNIT_IDS[i]!,
          2 + (i % cols) * COL_GAP, 1 + Math.floor(i / cols));
      }
      /* 对照：五个修士，A 方，竖着摆最右一列（横向摆不下 5 个） */
      ['qi-cultivator', 'sword-cultivator', 'body-cultivator', 'blood-cultivator', 'soul-cultivator']
        .forEach((t, i) => add2(`cmp-${t}`, t, 10, 1 + i * 2, 'A'));
      scene.units = [...scene.units, ...placed] as never;
      console.log('[rollcall] 摆了', DARK_TURMOIL_UNIT_IDS.length, '个黑暗动乱单位 + 5 个修士对照');
      const missing = DARK_TURMOIL_UNIT_IDS.filter((t) => !scene.unitTypes[t]);
      if (missing.length) console.log('  ⚠️ 兵种表里没有:', missing.join(', '));
    } else {
      /* 默认：三套血肉各一排。 */
      drop(SHADOWS, 3, 2, 3);
      drop(BLOOD, 3, 6, 3);
      drop(BONES, 3, 9, 3);
      scene.units = [...scene.units, ...placed] as never;
      console.log('[darkturmoil] 默认：影 / 血 / 骨 各一排');
    }
  }
  /*
   * `eel` 档（2026-12-20）：验证「兜底汉字卡片按占地边长放大」。
   * 摆一只 3×3 的巨型海鳗 + 一只 1×1 的民兵做对照（同屏一眼看出字牌大小差）。
   * 需要开「收容」包才有海鳗兵种：单独建一局、把单位塞进当前 scene。
   */
  if (ARGS.includes('eel')) {
    const { createMatch: makeEel } = await import('../src/core/setup.ts');
    const eelMatch = makeEel({ ...DEFAULT_CONFIG, expansionIds: ['containment'] }, 20261220);
    eelMatch.fog = false;
    eelMatch.current = 'A';
    scene.unitTypes = eelMatch.unitTypes;
    scene.units = eelMatch.units as never;
    scene.cities = eelMatch.cities as never;
    const mk = (id: string, type: string, owner: string, x: number, y: number): unknown => ({
      id, type, owner, x, y, hp: scene.unitTypes[type]?.maxHp ?? 20, moved: false, acted: false, kills: 0,
    });
    scene.units = [
      ...scene.units,
      mk('eel-1', 'giant-eel', 'A', 4, 4),
      mk('cmp-1', 'militia', 'A', 8, 4),
      mk('cmp-2', 'militia', 'A', 8, 6),
    ] as never;
    console.log('[eel] 摆了 3×3 海鳗 (4,4) + 1×1 民兵对照');
  }
  await seedBoardShot(scene);
  await evaluate(`localStorage.setItem('warchess:board-angle', '1')`);
  await goto(BASE + '?loadSave=1&view=angled&debug=point&artdebug=1' + theme);
  await continueBoardShot();
  const info = (await evaluate(`(() => {
    const canvas = document.querySelector('.angled-board');
    if (!canvas) return { missing: true };
    const rect = canvas.getBoundingClientRect();
    return { hidden: canvas.hidden, w: Math.round(rect.width), h: Math.round(rect.height), bitmap: [canvas.width, canvas.height] };
  })()`)) as { missing?: boolean; hidden?: boolean; w?: number; h?: number; bitmap?: number[] };
  if (info.missing || info.hidden || (info.w ?? 0) < 200 || (info.h ?? 0) < 150) {
    const diag = await evaluate(`(() => ({
      layout: document.documentElement.dataset.uiLayout,
      terrain: document.documentElement.dataset.terrain,
      board: !!document.querySelector('.board'),
      units: document.querySelectorAll('.unit').length,
      toggle: (() => { const b = document.querySelector('[data-act="board-angle"]'); return b ? { hidden: b.hidden, text: b.textContent } : null; })(),
      zoomBar: !!document.querySelector('#zoom-bar'),
      zoomHtml: (document.querySelector('#zoom-bar')?.innerHTML ?? '').slice(0, 160),
      boardCls: document.querySelector('.board')?.className,
      angleKey: localStorage.getItem('warchess:board-angle'),
      search: location.search,
    }))()`);
    console.log('诊断：', JSON.stringify(diag));
    throw new Error(`斜俯视画布没出来：${JSON.stringify(info)}`);
  }
  /*
   * `air` 档：不用整盘截图，而是问页面两个修士**在屏幕上的矩形**，
   * 只截那一块并放大 4 倍。整盘图里修士只有二十来像素，腿和云全糊在一起。
   */
  /*
   * `solo=<id>` 档：先点界面上的放大按钮，再只截**那一格**并放大 6 倍。
   * 整盘图里一个兵只有二十来像素，骨头缝、牙、爪全糊在一起，
   * 拿它判断"风格对不对"是自欺欺人（修真包踩过）。
   */
  if (ARGS.some((a) => a.startsWith('solo=')) || ARGS.some((a) => a.startsWith('solo-air='))) {

    /*
     * ⚠️ **验证周期性动效时必须指定 `UI_SHOT_CLOCK`**（2026-12-14）。
     *
     * 正常渲染的时间是 `(performance.now() - animOrigin)/1000`，
     * `animOrigin` 在 board 构造时就取走了——**改全局 performance.now 没用**，
     * 截图永远停在同一个相位。
     * 所以走 `board.paintAt(秒)` 手工重画一帧，再看。
     */
    const clockSec = process.env.UI_SHOT_CLOCK;
    if (clockSec !== undefined) {
      await evaluate(`(() => {
        var b = window.__angledBoard;
        window.__paintAtResult = b ? (typeof b.paintAt) : 'no-board';
        if (b && typeof b.paintAt === 'function') b.paintAt(${Number(clockSec)} / 1000);
      })()`);
      await sleep(120);
    }

    for (let i = 0; i < 3; i += 1) { await click('[data-act="zoom-in"]'); await sleep(120); }
    await sleep(400);
    /*
     * 取景中心跟着档位走：`stack` 把两个人摆在第 3 行（同格），
     * 普通 solo 摆在正中 (6,6)。写死一个坐标会让另一档截到空地
     * （2026-12-13 撞了一次：截出来全是草）。
     */
    /*
     * 取景：**以那一格的中心为准**，框一个正方形。
     *
     * ⚠️ 不要用"两格之间的跨度"来算宽高（2026-12-13 撞了两次）：
     * 一是透视下两格在屏幕上的距离和格子本身不等，
     * 二是缩放上限从 112 提到 224 之后，一格在屏幕上占的面积翻倍，
     * 原来那套偏移量直接框到隔壁空地去了。
     *
     * 现在只取**一个点**（单位脚下那一格的中心），
     * 用固定的像素半径框住。单位是"站在格子上"的，所以中心偏上一点才是它。
     */
    const soloRow = ARGS.includes('stack') ? 3 : 6;
    const soloX0 = ARGS.includes('stack') ? 5 : 6;
    const box = await evaluate(`(() => {
      var c = window.__boardPoint.of(${soloX0} + 0.5, ${soloRow} + 0.55);
      if (!c) return null;
      /* 以格心为基准，往上偏（单位在格子上方立着），框 300×300 */
      /*
       * 往上偏得多一点：单位是"站在格子上"的，高度接近两格。
       * 偏 45 时大单位的头会被裁掉（2026-12-13 截尸骸撞上）。
       */
      var half = 165;
      return { x: c.clientX - half, y: c.clientY - half - 105, width: half * 2, height: half * 2 };
    })()`) as { x: number; y: number; width: number; height: number } | null;
    if (box) await shot('30-solo', { ...box, scale: 6 });
    else console.log('[solo] 拿不到坐标');
  }
  if (ARGS.some((a) => a === "air" || a.startsWith("air="))) {
    await click('[data-act="zoom-in"]');
    await sleep(250);
    /*
     * 先把两个格心在屏幕上**画个红十字**，再截全图确认位置——
     * 尺子不对，后面所有裁剪都是白费（这一档已经为坐标白查过好几轮）。
     */
    const box = await evaluate(`(() => {
      const pt = window.__boardPoint;
      if (!pt) return null;
      const a = pt.of(5, 4);
      const b = pt.of(7, 4);
      if (!a || !b) return null;
      for (const [p, c] of [[a, 'red'], [b, 'blue']]) {
        const d = document.createElement('div');
        d.style.cssText = 'position:fixed;left:' + (p.clientX - 5) + 'px;top:' + (p.clientY - 5) +
          'px;width:10px;height:10px;border-radius:50%;background:' + c + ';z-index:99999;pointer-events:none';
        document.body.appendChild(d);
      }
      const pad = 40;
      const left = Math.min(a.clientX, b.clientX) - pad;
      const top = Math.min(a.clientY, b.clientY) - pad - 40;
      return {
        x: left, y: top,
        width: Math.abs(b.clientX - a.clientX) + pad * 2,
        height: Math.abs(b.clientY - a.clientY) + pad * 2 + 46,
        ax: a.clientX, ay: a.clientY, bx: b.clientX, by: b.clientY,
        viewport: [innerWidth, innerHeight],
      };
    })()`) as Record<string, number> | { viewport: number[] } | null;
    if (!box) throw new Error('air：拿不到两个单位的屏幕坐标（__boardPoint 缺失）');
    console.log('[air] 坐标：', JSON.stringify(box));
    await shot('30-air-frame');
    await shot('30-air-closeup', { x: box.x, y: box.y, width: box.width, height: box.height, scale: 5 });
    /*
     * `airmotion`：再隔 320ms 拍第二张，比较两帧字节差异。
     * 用来确认"七彩云真的在动"——静态的东西两帧应该几乎一样。
     * 判定写在这里而不是另起脚本：它需要的就是这个场景，重搭一遍纯属浪费。
     */
    if (ARGS.includes('airmotion')) {
      /**
       * 量"这块区域隔 320ms 有没有变"。
       *
       * 判定阈值 2%：静态的东西两帧字节几乎一致（<1%），
       * 有颜色的东西在轮转时至少 15%。
       */
      const measure = async (tag: string, c: { x: number; y: number; width: number; height: number }): Promise<number> => {
        const clip = { ...c, scale: 5 };
        const p1 = await shot(`30-air-m-${tag}-a`, clip);
        await sleep(320);
        const p2 = await shot(`30-air-m-${tag}-b`, clip);
        const b1 = fs.readFileSync(p1);
        const b2 = fs.readFileSync(p2);
        let diff = 0;
        const n = Math.min(b1.length, b2.length);
        for (let i = 0; i < n; i++) if (b1[i] !== b2[i]) diff++;
        const ratio = diff / n;
        console.log(`[motion/${tag}] 两帧差异 ${diff}/${n} = ${(ratio * 100).toFixed(1)}%`,
          ratio > 0.02 ? '✅ 在动' : '❌ 没动');
        return ratio;
      };
      await measure('before', box);

      if (ARGS.includes('airzoom')) {
        /*
         * ── 复现「滚轮缩放之后动态效果静止」──────────────────────────
         *
         * 滚轮监听挂在 `#board-scroll` 上（不是 canvas），派发到 canvas 不会触发。
         * 缩放后要**等画面稳定**（滚动/重排会有几帧），否则量到的是抖动，
         * 不是动画——第一版就是被这个骗了：整屏都在变，看起来"在动"。
         */
        await evaluate(`(() => {
          const el = document.querySelector('#board-scroll');
          const r = el.getBoundingClientRect();
          for (let i = 0; i < 3; i++) {
            el.dispatchEvent(new WheelEvent('wheel', {
              deltaY: -120, deltaMode: 0,
              clientX: r.left + r.width / 2, clientY: r.top + r.height / 2,
              bubbles: true, cancelable: true,
            }));
          }
          return true;
        })()`);
        /*
         * 缩放后**等画面彻底稳定**再量。
         *
         * 这里踩过一个坑：缩放会触发滚动条回弹 + 重排，那几秒里整块区域
         * 一直在位移，两帧差异必然接近 100%——不管动画停没停。
         * 量的时候如果看到"99%"，先怀疑测量框里的东西在动，不要当成"在动"。
         */
        await sleep(3000);
        await evaluate(`(() => { const el = document.querySelector('#board-scroll');
          window.__stab = { l: el.scrollLeft, t: el.scrollTop }; return true; })()`);
        await sleep(400);
        const moved = await evaluate(`(() => { const el = document.querySelector('#board-scroll');
          return Math.abs(el.scrollLeft - window.__stab.l) + Math.abs(el.scrollTop - window.__stab.t); })()`);
        console.log('[airzoom] 缩放后 400ms 内滚动位移:', moved, moved === 0 ? '(已稳定)' : '(还在动，数字不可信)');

        const zoomW = await evaluate(`(() => {
          const c = document.querySelector('.angled-board');
          return c ? Math.round(c.getBoundingClientRect().width) : 0;
        })()`);
        console.log('[airzoom] 缩放后画布宽:', zoomW);

        /*
         * 重新问御空那个兵的坐标（zoom 后相机变了）。
         * 它摆在 (7,5)（`cmp-air`），格心在脚底，身体在格心上方，
         * 所以框要往上多留。
         */
        const q = await evaluate(`(() => {
          const p = window.__boardPoint?.of?.(7, 5);
          return p ? { x: p.clientX, y: p.clientY } : null;
        })()`) as { x: number; y: number } | null;
        if (q) {
          await measure("after-zoom", { x: q.x - 40, y: q.y - 62, width: 80, height: 78 });
          console.log('[airzoom] 缩放后 (7,5) 格心:', JSON.stringify(q));
        }
      }
    }
    await shot(`30-angled${BIG ? '-32-' : ''}${fogOn ? 'fog-' : ''}${tag}`);
  } else {
    await shot(`30-angled${BIG ? '-32-' : ''}${fogOn ? 'fog-' : ''}${tag}`);
    /*
     * 工人特写：`workers` 档截完整盘后，把三个人那一小块放大 6 倍再拍一张。
     * 整盘图上他们只有二十来像素，看不清衣料和手里的东西。
     */
    if (ARGS.includes('buildings')) {
      const box = await evaluate(`(() => {
        /*
         * 建筑比人大，框要往上多留（塔尖在格心上方 28），两边也要宽
         * （地台左右各 8）。
         */
        const cells = [[2,8],[4,8],[6,8]];
        // 注意：8,9 在画面右边缘，会被裁掉，所以框要往右多留
        const pts = cells.map(([x,y]) => window.__boardPoint?.of?.(x,y)).filter(Boolean);
        if (pts.length < 4) return null;
        const xs = pts.map(p => p.clientX), ys = pts.map(p => p.clientY);
        const pad = 50;
        return {
          x: Math.min(...xs) - pad, y: Math.min(...ys) - pad - 46,
          width: Math.max(...xs) - Math.min(...xs) + pad * 2 + 40,
          height: pad * 2 + 78,
        };
      })()`) as { x: number; y: number; width: number; height: number } | null;
      console.log('[buildings] 特写框:', JSON.stringify(box));


      if (box) await shot('30-buildings-closeup', { ...box, scale: 9 });
      else console.log('[buildings] 拿不到坐标，特写跳过');
    }
    /*
     * `fitcheck`：**底座和格子对不对得上**（配 `buildings` 一起用）。
     *
     * ⚠️ 这里踩过一个坑：`__boardPoint.of(x, y)` 返回的是**格心**，
     * 不是格子左上角（见 `angled-board.ts` 的 marker：`project(x + span/2, y + span/2)`）。
     * 直接拿 `of(2,8) / of(3,8) …` 连成菱形，得到的是"把四个格心连起来"，
     * 比真格子大一圈、还错开半格——用它检查"建筑有没有对齐格子"会得出完全错的结论。
     *
     * 正确：格的四个角 = `of(x - 0.5, y - 0.5)` 起绕一圈。
     */
    if (ARGS.includes('fitcheck')) {
      /*
       * `rot=N`：先按 N 次"左转"，再看底座还对不对得上。
       * 用户报的是「不论旋转到哪个角度都不对」，所以必须能换角度验证。
       */
      const rot = Number(ARGS.find((a: string) => a.startsWith('rot='))?.split('=')[1] ?? 0);
      for (let i = 0; i < rot; i++) {
        await click('[data-act="board-angle-left"]');
        await sleep(320);
      }
      if (rot) console.log('[fitcheck] 已左转', rot, '次');
      /*
       * 红框划哪几格：默认是 buildings 档那一排（y=8）。
       * 黑暗动乱摆在 y=3，传它自己那一排，否则红框圈的是空草地（2026-12-13 撞上）。
       */
      const fitCells = ARGS.includes('darkturmoil') && ARGS.includes('empty')
        ? '[[2,2],[4,2],[6,2],[8,2],[2,3],[4,3],[6,3]]'
        : '[[2,8],[4,8],[6,8],[8,8]]';
      const res = await evaluate(FIT_DRAW(fitCells));
      console.log('[fitcheck] 格子真实边界:', res);
      const fb = await evaluate(FIT_BOX);
      if (fb) await shot(`30-fitcheck${rot ? '-rot' + rot : ''}`, { ...(fb as { x: number; y: number; width: number; height: number }), scale: 6 });
      if (ARGS.includes('forge')) {
        const fb3 = await evaluate(`(() => {
          var a = window.__boardPoint.of(3, 3), b = window.__boardPoint.of(8, 4);
          if (!a || !b) return null;
          var pad = 50;
          return { x: a.clientX - pad, y: a.clientY - pad - 110,
                   width: Math.abs(b.clientX - a.clientX) + pad * 2,
                   height: Math.abs(b.clientY - a.clientY) + pad * 2 + 150 };
        })()`);
        if (fb3) await shot('30-forge-closeup', { ...(fb3 as { x: number; y: number; width: number; height: number }), scale: 7 });
      }
      if (ARGS.includes('summons')) {
        const fbS = await evaluate(`(() => {
          var a = window.__boardPoint.of(3, 3), b = window.__boardPoint.of(12, 4);
          if (!a || !b) return null;
          var pad = 40;
          return { x: a.clientX - pad, y: a.clientY - pad - 60,
                   width: Math.abs(b.clientX - a.clientX) + pad * 2,
                   height: Math.abs(b.clientY - a.clientY) + pad * 2 + 80 };
        })()`);
        if (fbS) await shot('30-summons-closeup', { ...(fbS as { x: number; y: number; width: number; height: number }), scale: 9 });
      }
      if (ARGS.includes('masters')) {
        const fbM = await evaluate(`(() => {
          var a = window.__boardPoint.of(3, 3), b = window.__boardPoint.of(8, 4);
          if (!a || !b) return null;
          var pad = 40;
          return { x: a.clientX - pad, y: a.clientY - pad - 60,
                   width: Math.abs(b.clientX - a.clientX) + pad * 2,
                   height: Math.abs(b.clientY - a.clientY) + pad * 2 + 80 };
        })()`);
        if (fbM) await shot('30-masters-closeup', { ...(fbM as { x: number; y: number; width: number; height: number }), scale: 10 });
      }
      if (ARGS.includes('artifacts')) {
        const fbA = await evaluate(`(() => {
          var a = window.__boardPoint.of(3, 3), b = window.__boardPoint.of(12, 4);
          if (!a || !b) return null;
          var pad = 40;
          return { x: a.clientX - pad, y: a.clientY - pad - 50,
                   width: Math.abs(b.clientX - a.clientX) + pad * 2,
                   height: Math.abs(b.clientY - a.clientY) + pad * 2 + 70 };
        })()`);
        if (fbA) await shot('30-artifacts-closeup', { ...(fbA as { x: number; y: number; width: number; height: number }), scale: 9 });
      }
      if (ARGS.includes('formations')) {
        const fb4 = await evaluate(`(() => {
          var a = window.__boardPoint.of(3, 3), b = window.__boardPoint.of(6, 7);
          if (!a || !b) return null;
          var pad = 44;
          return { x: a.clientX - pad, y: a.clientY - pad - 24,
                   width: Math.abs(b.clientX - a.clientX) + pad * 2,
                   height: Math.abs(b.clientY - a.clientY) + pad * 2 + 40 };
        })()`);
        if (fb4) await shot('30-formations-closeup', { ...(fb4 as { x: number; y: number; width: number; height: number }), scale: 9 });
      }

      if (ARGS.includes('sect')) {
        const sb = await evaluate(`(() => {
          var a = window.__boardPoint.of(1, 2), b = window.__boardPoint.of(3, 4);
          if (!a || !b) return null;
          var pad = 60;
          return { x: a.clientX - pad, y: a.clientY - pad - 90,
                   width: Math.abs(b.clientX - a.clientX) + pad * 2,
                   height: Math.abs(b.clientY - a.clientY) + pad * 2 + 110 };
        })()`);
        if (sb) await shot('30-sect-closeup', { ...(sb as { x: number; y: number; width: number; height: number }), scale: 6 });
      }
      // 再来一张只有前两座（灵田 + 灵矿）的大特写，看清细节
      const fb2 = await evaluate(`(() => {
        var a = window.__boardPoint.of(2, 8), b = window.__boardPoint.of(4, 8);
        if (!a || !b) return null;
        var pad = 52;
        return { x: Math.min(a.clientX, b.clientX) - pad, y: Math.min(a.clientY, b.clientY) - pad - 46,
                 width: Math.abs(b.clientX - a.clientX) + pad * 2, height: pad * 2 + 84 };
      })()`);
      if (fb2) await shot('30-fitcheck-detail', { ...(fb2 as { x: number; y: number; width: number; height: number }), scale: 12 });
    }
    if (ARGS.includes('workers')) {
      const box = await evaluate(`(() => {
        const cells = [[5,4],[6,4],[7,4],[5,6],[6,6],[7,6]];
        const pts = cells.map(([x,y]) => window.__boardPoint?.of?.(x,y)).filter(Boolean);
        if (pts.length < 6) return null;
        const xs = pts.map(p => p.clientX), ys = pts.map(p => p.clientY);
        const pad = 34;
        return {
          x: Math.min(...xs) - pad, y: Math.min(...ys) - pad - 30,
          width: Math.max(...xs) - Math.min(...xs) + pad * 2,
          height: pad * 2 + 34,
        };
      })()`) as { x: number; y: number; width: number; height: number } | null;
      console.log('[workers] 特写框:', JSON.stringify(box));
      if (box) await shot('30-workers-closeup', { ...box, scale: 10 });
      else console.log('[workers] 拿不到坐标，特写跳过');
    }
    /*
     * 黑暗动乱的近景：框住"这一档实际摆的那一排"。
     *
     * ⚠️ 不能靠 `FIT_DRAW` 的红框——它写死了四格 [[2,8],[4,8],[6,8],[8,8]]，
     * 是给 buildings 档用的。黑暗动乱摆在 y=3 附近，红框根本圈不到
     * （2026-12-13 第一次跑就撞上了，红框里只有草地）。
     * 所以这里按**档位名**算各自的格子范围。
     */
    if (ARGS.includes('darkturmoil') && (ARGS.includes('shadows') || ARGS.includes('blood')
      || ARGS.includes('bones') || ARGS.includes('weird'))) {
      /*
       * 三件排一行（间隔 3 格），特写框要罩住**整行**：
       * 摆位是 x = 3/6/9、y = 3，所以框从 (1,2) 到 (10,5)。
       * `height` 必须按同样的比例放大，否则会被拉成一条窄长条
       * （2026-12-13 第一次写成固定 +60 高度，截出来是一条缝）。
       */
      const pad = 30;
      const box = await evaluate(`(() => {
        var a = window.__boardPoint.of(2, 1), b = window.__boardPoint.of(8, 10);
        if (!a || !b) return null;
        var pad = ${pad};
        var w = Math.abs(b.clientX - a.clientX) + pad * 2;
        var h = Math.abs(b.clientY - a.clientY) + pad * 2;
        return { x: a.clientX - pad, y: a.clientY - pad - 30,
                 width: w, height: h + 40 };
      })()`) as { x: number; y: number; width: number; height: number } | null;
      /* scale = 像素放大倍数：3 件横排要看清细节，给 12。 */
      if (box) await shot('30-darkturmoil-closeup', { ...box, scale: 12 });
      else console.log('[darkturmoil] 拿不到坐标，特写跳过');
    }
    if (ARGS.includes('darkturmoil') && (ARGS.includes('thralls') || ARGS.includes('emperor'))) {
      const box = await evaluate(`(() => {
        var a = window.__boardPoint.of(1, 1), b = window.__boardPoint.of(9, 7);
        if (!a || !b) return null;
        var pad = 40;
        return { x: a.clientX - pad, y: a.clientY - pad - 40,
                 width: Math.abs(b.clientX - a.clientX) + pad * 2,
                 height: Math.abs(b.clientY - a.clientY) + pad * 2 + 60 };
      })()`) as { x: number; y: number; width: number; height: number } | null;
      if (box) await shot('30-darkturmoil-closeup', { ...box, scale: 5 });
    }
  }
  const layers = () => evaluate(`(() => {
    const board = document.querySelector('#board');
    const scroll = document.querySelector('#board-scroll');
    const side = document.querySelector('#side-drawer');
    const canvas = board.querySelector('.angled-board');
    return {
      tiles: board.querySelectorAll('.tile').length,
      hasCues: !!board.querySelector('.combat-cues'),
      bitmap: canvas ? [canvas.width, canvas.height] : null,
      projection: canvas?.dataset.projection,
      canvases: board.querySelectorAll('canvas').length,
      width: canvas?.getBoundingClientRect().width,
      height: canvas?.getBoundingClientRect().height,
      zoomed: board.classList.contains('zoomed'),
      desktop: innerWidth > 920,
      horizontalPan: scroll.scrollWidth - scroll.clientWidth,
      panelOverlap: scroll.getBoundingClientRect().right - side.getBoundingClientRect().left,
    };
  })()`);
  const first = await layers();
  if (first.projection !== 'angled' || first.canvases !== 1 || first.tiles !== 0 || !first.hasCues) {
    throw new Error(JSON.stringify(first));
  }
  await evaluate('window.initialBoardCanvas = document.querySelector("#board canvas")');
  await click('[data-act="board-angle"]');
  const flat = await layers();
  if (flat.projection !== 'flat' || flat.canvases !== 1 || flat.tiles !== 0 ||
      Math.abs(flat.width / scene.w - flat.height / scene.h) > 0.3 ||
      !(await evaluate('window.initialBoardCanvas === document.querySelector("#board canvas")'))) {
    throw new Error('切到正俯视后没有复用同一个正交画布：' + JSON.stringify(flat));
  }
  await shot('31-top-down-' + (BIG ? '32-' : '') + tag);
  await click('[data-act="board-angle"]');
  await click('[data-act="zoom-in"]');
  const zoomed = await layers();
  if (zoomed.projection !== 'angled' || !zoomed.zoomed || zoomed.tiles !== 0 || zoomed.bitmap?.some((n) => n <= 1)) {
    throw new Error(`斜俯视放大后图层有误：${JSON.stringify(zoomed)}`);
  }
  if (zoomed.desktop && (zoomed.horizontalPan <= 0 || zoomed.panelOverlap > 1)) {
    throw new Error(`桌面放大后的横移空间或侧栏布局有误：${JSON.stringify(zoomed)}`);
  }
  console.log(`${scene.w}×${scene.h} 正俯视和斜俯视共用单一画布`);
  proc.kill();
  staticServer.close();
  console.log('\n完成：', OUT);
  process.exit(0);
}

if (ARGS.includes('manual')) {
  /*
   * 规则书：只看长表（兵种一多那种）。
   *
   * 长表在 .scroll-x.tall 里**自己滚**（表头吸顶），所以验它要滚那个容器，
   * 不是滚窗口——滚窗口的话表头当然一直不动，等于什么都没测。
   */
  await goto(BASE + 'manual-pack-eras.html');
  // 手册页开了 `html { scroll-behavior: smooth }`：默认的 scrollIntoView 是动画，
  // 截的时候可能还停在半路（第一次就是这么拍到页面顶部的）。一律用 instant。
  await evaluate(`(() => {
    const box = document.querySelector('.scroll-x.tall');
    if (!box) return;
    const top = box.getBoundingClientRect().top + window.scrollY - 6;
    window.scrollTo({ top, behavior: 'instant' });
  })()`);
  await sleep(400);
  await shot(`10-manual-top${MOBILE ? '-m' : ''}`);

  // 纵向滚到表格中段 + 横向滚一点：表头该还在，兵种名该还贴左边
  await evaluate(`(() => {
    const box = document.querySelector('.scroll-x.tall');
    if (!box) return;
    box.scrollTop = 900;
    box.scrollLeft = 220;
  })()`);
  await sleep(400);
  await shot(`11-manual-scrolled${MOBILE ? '-m' : ''}`);

  proc.kill();
  staticServer.close();
  console.log('\n完成：', OUT);
  process.exit(0);
}

await goto(BASE + '?home=1&view=flat&debug=point' + theme);
await shot(`01-title-${tag}`);

if (ARGS.includes('phase3')) {
  await evaluate(`document.querySelector('.title-tools').open = true`);
  await shot(`01b-title-more-${tag}`);
  await evaluate(`document.querySelector('.title-tools').open = false`);
}

// 标题页 → 开始对局（按文字点，选择器在这个项目里不稳）
if (!(await clickText('开始对局'))) console.log('  （标题页没找到「开始对局」）');
await sleep(900);
await shot(`02-setup-${tag}`);

/*
 * 扩展面板（2026-12-20 R2 / B 步）：`expansions` 参数单独拍一张开局面板的「扩展」页签，
 * 看 tactics 包那张父卡和下面 12 个子勾选框的样子。
 */
if (ARGS.includes('expansions')) {
  const tab = '[data-tab="expansions"]';
  await click(tab);
  await sleep(300);
  await evaluate(`(() => {
    const card = document.querySelector('[data-exp="tactics"]')?.closest('.expansion-item');
    card?.scrollIntoView({ block: 'center' });
  })()`);
  await sleep(200);
  await shot(`02c-expansions-${tag}`);
  proc.kill();
  staticServer.close();
  process.exit(0);
}

/*
 * 关卡页（2026-12-05）：按章分组的路线图。
 *
 * 单独一个场景而不是并进默认流程：默认流程拍的是"开局面板"，
 * 而关卡页是它的一个页签，得先点进去。要看路线图时跑
 * `node --experimental-strip-types scripts/ui-shot.ts levels`。
 */
/*
 * 剧情卡片（2026-12-05 步 3.8）：写一张带 `card` 事件的关，看卡弹不弹。
 *
 * 单独一个场景：卡片是"开一局之后才有"的东西，和关卡页那组不是一路。
 */
/*
 * 通关记进度（2026-12-05 步 4）：把第 1 关打赢，再回关卡页看第 2 关亮没亮。
 *
 * 怎么"打赢"：不跑 AI 对局（几分钟起），直接把这一局改成"我已经赢了"的状态
 * 再落盘读回来。**注意 win 是 `state.winner`，不是凭空造一个**——
 * `recordChapterClear` 判的就是它。
 */
/*
 * 第 2 关的整条链（2026-12-05）：走上去 -> 从丘陵开火 -> 打赢
 * -> 结算不说"没练到" -> 有战报卡 -> 进度写了 tut-2。
 *
 * 这三个是用户实机报的 bug：动作记不下来、战报卡只有第 1 关给、
 * 带引导的局不记进度。
 */
/*
 * 第 5 步（2026-12-05）：首页「新手教程」→ 关卡页的新手章。
 * 顺便看引导卡片右上角的「跳过教程」在不在。
 */
/*
 * 用户报：关卡页 -> 选一关 -> 简报 -> 点「取消」，结果进了一个自由对局
 * 而不是回到选关界面。
 */
/* 第 6 步：按章清进度（2026-12-05） */
/* 面板底部「取消」应该回主界面（2026-12-05） */
/* 第 7 步：只有动过的局才提醒"会替换当前对局" */
/* 第 8 步：卡片拖动 + 双击关卡直接进简报 */
/* 剧情卡也能拖，而且拖完不会被当成"点了遮罩"而关掉（第 8 步） */
if (ARGS.includes('story-drag')) {
  const { createMatch: mk, DEFAULT_CONFIG: dc } = await import('../src/core/setup.ts');
  const { validateLevel } = await import('../src/core/level.ts');
  const level = {
    id: 'level:story-drag-demo', version: 1, name: '剧情卡拖动',
    map: {
      id: 'levelmap:story-drag-demo', name: '剧情卡拖动', source: 'builtin', w: 12, h: 12,
      rows: Array.from({ length: 12 }, () => '.'.repeat(12)),
      citiesA: [{ x: 2, y: 9 }], citiesB: [{ x: 8, y: 2 }],
    },
    seats: { count: 2 },
    setup: { startEra: 1, firstSide: 'A', fog: false },
    events: [{ id: 'open', when: { kind: 'turn', at: 1 }, do: [{ kind: 'card', title: '敌军压境', text: '北岸来了一支队伍。把它挪开，看看棋盘。' }] }],
  };
  const checked = validateLevel(level);
  if (!checked.ok) throw new Error('演示关没过校验：' + (checked.errors ?? []).join(' / '));
  const scene = mk({ ...dc, expansionIds: [], level: checked.level, aiOpponent: false, aiAlly: false }, 20261205);
  await evaluate(`(() => {
    localStorage.clear();
    localStorage.setItem('warchess:match:v1', ${JSON.stringify(JSON.stringify(scene))});
  })()`);
  await goto(BASE + '?loadSave=1' + theme);
  await sleep(900);
  if (await evaluate(`!!document.querySelector('.title-screen')`)) await click('[data-title="continue"]');
  await sleep(1200);
  const before = await evaluate(`(() => {
    const b = document.querySelector('.story-card-box');
    if (!b) return null;
    const r = b.getBoundingClientRect();
    return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width) };
  })()`);
  console.log('  剧情卡位置：', JSON.stringify(before));
  if (!before) throw new Error('剧情卡没出来');
  const cx = before.x + before.w / 2;
  const cy = before.y + 20;
  await page('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx, y: cy, button: 'left', clickCount: 1, pointerType: 'mouse' });
  await page('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx + 40, y: cy + 60, button: 'left', pointerType: 'mouse' });
  await page('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx + 120, y: cy + 160, button: 'left', pointerType: 'mouse' });
  await page('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx + 120, y: cy + 160, button: 'left', clickCount: 1, pointerType: 'mouse' });
  await sleep(500);
  const after = await evaluate(`(() => {
    const b = document.querySelector('.story-card-box');
    if (!b) return null;
    const r = b.getBoundingClientRect();
    return { x: Math.round(r.left), y: Math.round(r.top), saved: localStorage.getItem('warchess:story-card-pos:v1') };
  })()`);
  console.log('  拖完之后：', JSON.stringify(after));
  if (!after) throw new Error('拖了一下剧情卡就没了——拖动被当成了"点遮罩确认"');
  if (after.x === before.x && after.y === before.y) throw new Error('剧情卡没动');
  await shot(`28-story-dragged-${tag}`);
  proc.kill();
  staticServer.close();
  process.exit(0);
}

if (ARGS.includes('step8')) {
  await evaluate(`localStorage.clear()`);
  await goto(BASE + '?home=1' + theme);
  await sleep(900);
  if (await evaluate(`!!document.querySelector('.title-screen')`)) await click('[data-title="tutorial"]');
  await sleep(1200);

  // ① 双击关卡节点 -> 应该直接弹出简报
  const nodeSel = '[data-chapter="tutorial"] .chapter-node.is-open';
  const viaJs = await evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(nodeSel)});
    if (!el) return false;
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    return true;
  })()`);
  if (!viaJs) throw new Error('找不到可点的关卡节点');
  await sleep(250);
  await evaluate(`(() => {
    const el = document.querySelector(${JSON.stringify(nodeSel)});
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
  })()`);
  await sleep(500);
  const brief = await evaluate(`!!document.querySelector('.picker-card')`);
  console.log('  双击之后简报打开：', brief);
  if (!brief) throw new Error('双击关卡没有直接进简报');
  await shot(`27a-dblclick-brief-${tag}`);

  // ② 进关卡，看引导卡能不能拖
  await click('.picker-card [data-act="start"]');
  await sleep(1400);
  const before = await evaluate(`(() => {
    const c = document.querySelector('.tut-card');
    if (!c) return null;
    const r = c.getBoundingClientRect();
    return { x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width) };
  })()`);
  console.log('  拖动前：', JSON.stringify(before));
  if (!before) throw new Error('没有引导卡');
  // 用 CDP 发真实的指针拖动：按住 -> 移动 -> 松开
  const cx = before.x + before.w / 2;
  const cy = before.y + 12;
  await page('Input.dispatchMouseEvent', { type: 'mousePressed', x: cx, y: cy, button: 'left', clickCount: 1, pointerType: 'mouse' });
  await page('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx - 60, y: cy - 40, button: 'left', pointerType: 'mouse' });
  await page('Input.dispatchMouseEvent', { type: 'mouseMoved', x: cx - 140, y: cy - 180, button: 'left', pointerType: 'mouse' });
  await page('Input.dispatchMouseEvent', { type: 'mouseReleased', x: cx - 140, y: cy - 180, button: 'left', clickCount: 1, pointerType: 'mouse' });
  await sleep(500);
  const after = await evaluate(`(() => {
    const c = document.querySelector('.tut-card');
    if (!c) return null;
    const r = c.getBoundingClientRect();
    return { x: Math.round(r.left), y: Math.round(r.top), saved: localStorage.getItem('warchess:tut-card-pos:v1') };
  })()`);
  console.log('  拖动后：', JSON.stringify(after));
  if (!after) throw new Error('拖完之后引导卡不见了');
  if (after.x === before.x && after.y === before.y) throw new Error('卡片没动');
  if (!after.saved) throw new Error('拖动之后没记住位置');
  await shot(`27b-card-dragged-${tag}`);

  // ③ 刷新之后位置还在
  await goto(BASE + '?loadSave=1' + theme);
  await sleep(1200);
  if (await evaluate(`!!document.querySelector('.title-screen')`)) await click('[data-title="continue"]');
  await sleep(1500);
  /*
   * 刷新之后卡片不在，是因为**读档不挂引导**（已知问题，见 TODO-CHAPTER-MAP 第 2 条），
   * 和拖动无关。所以这里直接问"记住的位置有没有被读到"，而不是看卡片在不在。
   */
  const reloaded = await evaluate(`(() => {
    const saved = localStorage.getItem('warchess:tut-card-pos:v1');
    return { saved, hasCard: !!document.querySelector('.tut-card'), title: !!document.querySelector('.title-screen') };
  })()`);
  console.log('  刷新之后：', JSON.stringify(reloaded));
  await shot(`27c-card-after-reload-${tag}`);
  proc.kill();
  staticServer.close();
  process.exit(0);
}

if (ARGS.includes('replace-hint')) {
  for (const touched of [false, true]) {
    await evaluate(`localStorage.clear()`);
    await goto(BASE + '?home=1' + theme);
    await sleep(900);
    if (await evaluate(`!!document.querySelector('.title-screen')`)) {
      if (!(await clickText('开始对局'))) console.log('  （没找到开始对局）');
      await sleep(1000);
    }
    if (await evaluate(`!!document.querySelector('.start-panel')`)) {
      await click('.start-panel [data-act="start"]');
      await sleep(1500);
    }
    if (touched) {
      // 走一步，让这一局算"动过"
      const moved = await evaluate(`(() => {
        const t = document.querySelector('#board .tile');
        return !!t;
      })()`);
      console.log('  [动过] 棋盘在：', moved);
      await evaluate(`(() => {
        // 直接发给页面一次点击：选中第一个我方兵再点相邻格
        const tiles = [...document.querySelectorAll('#board .tile')];
        return tiles.length;
      })()`);
      await sleep(200);
    }
    await click('[data-act="settings"]');
    await sleep(400);
    await click('[data-act="new-match"]');
    await sleep(1200);
    if (!(await evaluate(`!!document.querySelector('[data-chapter="tutorial"]')`))) {
      await click('[data-tab="levels"]');
      await sleep(400);
    }
    await click('[data-chapter="tutorial"] .chapter-node.is-open');
    await sleep(300);
    await click('[data-act="confirm-level"]');
    await sleep(400);
    await click('.picker-card [data-act="start"]');
    await sleep(1000);
    const toastText = await evaluate(`(() => document.querySelector('.toast')?.textContent ?? '')()`);
    console.log(`  [${touched ? '动过' : '没动过'}] toast：`, toastText || '（没有）');
    await shot(`26-replace-${touched ? 'touched' : 'fresh'}-${tag}`);
  }
  proc.kill();
  staticServer.close();
  process.exit(0);
}

if (ARGS.includes('panel-cancel')) {
  await evaluate(`localStorage.clear()`);
  await goto(BASE + '?home=1' + theme);
  await sleep(900);
  if (await evaluate(`!!document.querySelector('.title-screen')`)) {
    if (!(await clickText('开始对局'))) console.log('  （没找到开始对局）');
    await sleep(1000);
  }
  if (await evaluate(`!!document.querySelector('.start-panel')`)) {
    await click('.start-panel [data-act="start"]');
    await sleep(1500);
  }
  const seed1 = await evaluate(`(() => { const m = localStorage.getItem('warchess:match:v1'); return m ? JSON.parse(m).seed : null; })()`);
  console.log('  第一局种子：', seed1);
  // 打开面板 -> 关卡栏 -> 取消
  await click('[data-act="settings"]');
  await sleep(400);
  await click('[data-act="new-match"]');
  await sleep(1200);
  if (!(await evaluate(`!!document.querySelector('[data-chapter="tutorial"]')`))) {
    await click('[data-tab="levels"]');
    await sleep(400);
  }
  await shot(`25a-panel-before-cancel-${tag}`);
  await click('[data-act="cancel"]');
  await sleep(900);
  const after = await evaluate(`(() => ({
    title: !!document.querySelector('.title-screen'),
    panel: !!document.querySelector('.start-panel'),
    seed: (() => { const m = localStorage.getItem('warchess:match:v1'); return m ? JSON.parse(m).seed : null; })(),
  }))()`);
  console.log('  取消之后：', JSON.stringify(after));
  if (!after.title) throw new Error('面板取消之后应该回主界面');
  if (after.seed !== seed1) throw new Error('取消不该改动那一局');
  await shot(`25b-panel-cancel-${tag}`);
  proc.kill();
  staticServer.close();
  process.exit(0);
}

if (ARGS.includes('reset-chapter')) {
  await evaluate(`(() => {
    localStorage.clear();
    const now = Date.now();
    localStorage.setItem('warchess:chapter-progress:v1', JSON.stringify({
      'tut-1': { cleared: true, at: now, turns: 12 },
      'tut-2': { cleared: true, at: now, turns: 8 },
    }));
  })()`);
  await goto(BASE + '?home=1' + theme);
  await sleep(900);
  if (await evaluate(`!!document.querySelector('.title-screen')`)) await click('[data-title="tutorial"]');
  await sleep(1200);
  const before = await evaluate(`document.querySelectorAll('[data-chapter="tutorial"] .chapter-node.is-done').length`);
  console.log('  清之前已通关节点：', before);
  const btn = await evaluate(`(() => {
    const b = document.querySelector('[data-act="reset-chapter"]');
    return b ? b.textContent.trim() : null;
  })()`);
  console.log('  按钮：', btn ?? '没有');
  if (!btn) throw new Error('没有「重打这一章」按钮');
  await shot(`24a-reset-before-${tag}`);
  // 第一次点：应该只说"再点一次确认"，还不清
  await click('[data-act="reset-chapter"]');
  await sleep(400);
  const armed = await evaluate(`(() => {
    const b = document.querySelector('[data-act="reset-chapter"]');
    return { label: b?.textContent.trim(), done: document.querySelectorAll('[data-chapter="tutorial"] .chapter-node.is-done').length };
  })()`);
  console.log('  第一次点之后：', JSON.stringify(armed));
  if (!armed.label?.includes('再点一次')) throw new Error('第一次点应该进入确认状态');
  if (armed.done !== 2) throw new Error('第一次点不该清掉记录');
  await shot(`24b-reset-armed-${tag}`);
  // 第二次点：真的清
  await click('[data-act="reset-chapter"]');
  await sleep(600);
  const after = await evaluate(`(() => ({
    done: document.querySelectorAll('[data-chapter="tutorial"] .chapter-node.is-done').length,
    stored: localStorage.getItem('warchess:chapter-progress:v1'),
  }))()`);
  console.log('  第二次点之后：', JSON.stringify(after));
  if (after.done !== 0) throw new Error('确认之后应该清掉这一章');
  await shot(`24c-reset-done-${tag}`);
  proc.kill();
  staticServer.close();
  process.exit(0);
}

if (ARGS.includes('brief-cancel-2')) {
  /*
   * 用户的实际场景：**对局开着**，打开关卡页，选一关，点简报的「取消」。
   *
   * 关键对比：取消前后 `state.seed` 和棋盘格数有没有变。
   * 变了 = 真的开了新局（bug）；没变 = 只是退回游戏界面（那是另一个问题：
   * 玩家想回的是"选关界面"，而不是"游戏"）。
   */
  await evaluate(`localStorage.clear()`);
  await goto(BASE + '?loadSave=1' + theme);
  await sleep(900);
  if (await evaluate(`!!document.querySelector('.title-screen')`)) {
    if (!(await clickText('开始对局'))) console.log('  （没找到开始对局）');
    await sleep(1000);
  }
  // 自由对局：没有简报，面板底部直接「开始对局」
  if (await evaluate(`!!document.querySelector('.start-panel')`)) {
    await click('.start-panel [data-act="start"]');
    await sleep(1500);
  }
  const first = await evaluate(`(() => {
    const m = localStorage.getItem('warchess:match:v1');
    return { seed: m ? JSON.parse(m).seed : null, tiles: document.querySelectorAll('#board .tile').length };
  })()`);
  console.log('  第一局：', JSON.stringify(first));

  // 打开关卡页 -> 选第 1 关 -> 简报 -> 取消
  // 「新对局」在设置弹窗里
  await click('[data-act="settings"]');
  await sleep(400);
  await click('[data-act="new-match"]');
  await sleep(1200);
  const opened = await evaluate(`!!document.querySelector('.start-panel')`);
  console.log('  面板打开：', opened);
  if (opened) {
    if (!(await evaluate(`!!document.querySelector('[data-chapter="tutorial"]')`))) {
      await click('[data-tab="levels"]');
      await sleep(400);
    }
    await click('[data-chapter="tutorial"] .chapter-node.is-open');
    await sleep(300);
    await click('[data-act="confirm-level"]');
    await sleep(500);
    console.log('  简报打开：', await evaluate(`!!document.querySelector('.picker-card')`));
    await click('[data-act="brief-cancel"]');
    await sleep(900);
  }
  const after = await evaluate(`(() => {
    const m = localStorage.getItem('warchess:match:v1');
    return {
      seed: m ? JSON.parse(m).seed : null,
      panel: !!document.querySelector('.start-panel'),
      onLevels: !!document.querySelector('[data-tab="levels"].active'),
      tiles: document.querySelectorAll('#board .tile').length,
      picker: !!document.querySelector('.picker-card'),
    };
  })()`);
  console.log('  取消之后：', JSON.stringify(after));
  console.log('  种子变了吗：', first.seed !== after.seed ? '变了（真的开了新局）' : '没变');
  await shot(`23-after-brief-cancel-${tag}`);
  proc.kill();
  staticServer.close();
  process.exit(0);
}

if (ARGS.includes('brief-cancel')) {
  await evaluate(`localStorage.clear()`);
  await goto(BASE + '?home=1' + theme);
  await sleep(900);
  if (await evaluate(`!!document.querySelector('.title-screen')`)) await click('[data-title="tutorial"]');
  await sleep(1200);
  console.log('  进关卡页：', await evaluate(`!!document.querySelector('[data-chapter="tutorial"]')`));
  await click('[data-chapter="tutorial"] .chapter-node.is-open');
  await sleep(300);
  await click('[data-act="confirm-level"]');
  await sleep(500);
  console.log('  简报打开：', await evaluate(`!!document.querySelector('.picker-card')`));
  await click('[data-act="brief-cancel"]');
  await sleep(800);
  const after = await evaluate(`(() => ({
    panel: !!document.querySelector('.start-panel'),
    title: !!document.querySelector('.title-screen'),
    board: document.querySelectorAll('#board .tile').length,
    onLevels: !!document.querySelector('[data-tab="levels"].active'),
    picker: !!document.querySelector('.picker-card'),
    hud: !!document.querySelector('.topbar, .hud'),
  }))()`);
  console.log('  取消之后：', JSON.stringify(after));
  await shot(`23-after-brief-cancel-${tag}`);
  proc.kill();
  staticServer.close();
  process.exit(0);
}

if (ARGS.includes('home-tutorial')) {
  await evaluate(`localStorage.clear()`);
  await goto(BASE + '?home=1' + theme);
  await sleep(900);
  const titleOpen = await evaluate(`!!document.querySelector('.title-screen')`);
  if (!titleOpen) throw new Error('首页没打开');
  await shot(`22a-home-${tag}`);
  const entry = await evaluate(`(() => {
    const b = document.querySelector('[data-title="tutorial"]');
    return b ? b.textContent.trim() : null;
  })()`);
  console.log('  首页教程按钮：', entry ?? '没有');
  if (!entry) throw new Error('首页没有「新手教程」入口');
  await click('[data-title="tutorial"]');
  await sleep(1200);
  const landed = await evaluate(`(() => {
    const t = document.querySelector('[data-tab="levels"]');
    return {
      panel: !!document.querySelector('.start-panel'),
      onLevels: !!t && t.classList.contains('active'),
      picker: !!document.querySelector('.tutorial-picker'),
      chapter: !!document.querySelector('[data-chapter="tutorial"]'),
      nodes: document.querySelectorAll('[data-chapter="tutorial"] .chapter-node').length,
    };
  })()`);
  console.log('  落地情况：', JSON.stringify(landed));
  if (!landed.panel || !landed.onLevels || !landed.chapter) throw new Error('没落在关卡页的新手章');
  if (landed.nodes !== 4) throw new Error('新手章应该有 4 个节点，实际 ' + landed.nodes);
  await shot(`22b-home-to-levels-${tag}`);

  // 进第 1 关看「跳过教程」
  await click('[data-chapter="tutorial"] .chapter-node.is-open');
  await sleep(300);
  await click('[data-act="confirm-level"]');
  await sleep(300);
  await click('.picker-card [data-act="start"]');
  await sleep(1200);
  const skip = await evaluate(`(() => {
    const b = document.querySelector('.tut-card [data-tut="skip"]');
    return b ? { text: b.textContent, hidden: b.hidden } : null;
  })()`);
  console.log('  跳过教程按钮：', JSON.stringify(skip));
  if (!skip || skip.hidden) throw new Error('教学关的卡片上应该有「跳过教程」');
  const state = await evaluate(`(() => ({
    board: !!document.querySelector('#board .tile'),
    panel: !!document.querySelector('.start-panel'),
    title: !!document.querySelector('.title-screen'),
    card: !!document.querySelector('.tut-card'),
    body: (document.body.textContent || '').slice(0, 80),
  }))()`);
  console.log('  开打后：', JSON.stringify(state));
  await shot(`22c-guide-skip-${tag}`);
  proc.kill();
  staticServer.close();
  console.log('\n完成：', OUT);
  process.exit(0);
}

if (ARGS.includes('chapter-2')) {
  const { createMatch: mk, DEFAULT_CONFIG: dc } = await import('../src/core/setup.ts');
  const { applyAction } = await import('../src/core/rules.ts');
  const { levelById: lvById } = await import('../src/core/level.ts');
  const lv = lvById('level:tutorial-crossing');
  if (!lv) throw new Error('找不到第二关');
  let st = mk({ ...dc, expansionIds: [], level: lv, aiOpponent: false, aiAlly: false }, 20261203);

  /*
   * 不跑 AI：直接把 A 的兵摆到能赢的位置再把 B 的兵清掉。
   * 目的是验**结算和进度**，不是验战斗逻辑。
   * 但"弓手在丘陵上开过火"这条日志得真的记上，所以走一次真攻击。
   */
  /*
   * 2026-12-05：第二关照地图改了，弓手**开局就站在丘陵上**（`CROSSING_HILL`），
   * 不用先走一步。所以这里直接开火——原来那句"走到 (4,4)"是旧地图的坐标，
   * 新地图 (4,4) 是平原，会走空。
   *
   * 打哪个敌人：挑**距离 4 的那个谷地敌人**（`CROSSING_FAR_FOE`），
   * 它是这一关唯一能证明"射程 3→4"的目标。打近的那个也行，但验不到射程。
   */
  const archer = st.units.find((u) => u.owner === 'A' && u.type === 'archer');
  const foe = st.units
    .filter((u) => u.owner === 'B')
    .sort((a, b) => (Math.abs(b.x - archer.x) + Math.abs(b.y - archer.y)) - (Math.abs(a.x - archer.x) + Math.abs(a.y - archer.y)))[0];
  const hit = applyAction(st, { type: 'ATTACK', unitId: archer.id, targetId: foe.id });
  if (!hit.ok) throw new Error('丘陵上开不了火：' + hit.reason);
  st = hit.state;
  /*
   * 收尾：清掉剩下的敌兵，再走一个动作让引擎重判胜负。
   * **不能只改 units 就存盘**：胜负是"走过一步"之后才算的，
   * 光把兵删掉、`state.winner` 还是 null（第一版就是这么失败的）。
   */
  st = { ...st, units: st.units.filter((u) => u.owner !== 'B') };
  const end = applyAction(st, { type: 'END_TURN' });
  if (!end.ok) throw new Error('结束回合失败：' + end.reason);
  st = end.state;
  if (st.winner !== 'A') throw new Error('清完敌兵之后该判 A 赢，实际 winner=' + String(st.winner));

  await evaluate(`(() => {
    localStorage.clear();
    localStorage.setItem('warchess:match:v1', ${JSON.stringify(JSON.stringify(st))});
  })()`);
  await goto(BASE + '?loadSave=1' + theme);
  await sleep(900);
  if (await evaluate(`!!document.querySelector('.title-screen')`)) await click('[data-title="continue"]');
  await sleep(1200);

  const progress = await evaluate(`localStorage.getItem('warchess:chapter-progress:v1')`);
  console.log('  进度：', progress ?? '（空）');
  if (!progress || !JSON.parse(progress)['tut-2']) throw new Error('打通第 2 关没记进度（第 3 关不会解锁）');

  // 结算面板上应该有「生成战报卡」
  const hasCardBtn = await evaluate(`!!document.querySelector('[data-act="battle-card"]')`);
  console.log('  战报卡按钮：', hasCardBtn ? '有' : '没有');
  if (!hasCardBtn) throw new Error('第 2 关打通了却没有生成战报卡的地方');
  await shot(`21-crossing-${tag}`);
  proc.kill();
  staticServer.close();
  console.log('\n完成：', OUT);
  process.exit(0);
}

if (ARGS.includes('chapter-clear')) {
  const { createMatch: mk, DEFAULT_CONFIG: dc } = await import('../src/core/setup.ts');
  const { levelById: lvById } = await import('../src/core/level.ts');
  const lv = lvById('level:tutorial-basics');
  if (!lv) throw new Error('找不到第一关');
  const scene = mk({ ...dc, expansionIds: [], level: lv, aiOpponent: false, aiAlly: false }, 20261205);
  scene.winner = 'A';
  await evaluate(`(() => {
    localStorage.clear();
    localStorage.setItem('warchess:match:v1', ${JSON.stringify(JSON.stringify(scene))});
  })()`);
  await goto(BASE + '?loadSave=1' + theme);
  await sleep(900);
  if (await evaluate(`!!document.querySelector('.title-screen')`)) await click('[data-title="continue"]');
  await sleep(900);
  const saved = await evaluate(`localStorage.getItem('warchess:chapter-progress:v1')`);
  if (!saved) throw new Error('赢了一局，但没有记下任何章节进度');
  const prog = JSON.parse(saved);
  if (!prog['tut-1']?.cleared) throw new Error('进度里没有 tut-1 的通关记录：' + saved);
  console.log('  进度已记：', saved);
  await shot(`20-cleared-${tag}`);

  // 战报卡上应该有「回路线图」（赢了 + 是路线图上的关）
  await click('[data-act="battle-card"]');
  await sleep(500);
  const backBtn = await evaluate(`(() => {
    const b = document.querySelector('[data-bc="back"]');
    return b ? b.textContent : null;
  })()`);
  console.log('  战报卡上的回路线图按钮：', backBtn ?? '没有');
  await shot(`20c-battle-card-${tag}`);
  if (backBtn) {
    await click('[data-bc="back"]');
    await sleep(900);
    const landed = await evaluate(`(() => {
      const t = document.querySelector('[data-tab="levels"]');
      return { onLevels: !!t && t.classList.contains('active'), panel: !!document.querySelector('.start-panel') };
    })()`);
    console.log('  点了之后：', JSON.stringify(landed));
    await shot(`20d-back-to-map-${tag}`);
    if (!landed.onLevels) throw new Error('点「回路线图」之后没落在关卡页');
  }

  // 回关卡页看第 2 关亮没亮
  await goto(BASE + '?home=1' + theme);
  await sleep(600);
  if (await evaluate(`!!document.querySelector('.title-screen')`)) {
    if (!(await clickText('开始对局'))) console.log('  （没找到「开始对局」）');
    await sleep(800);
  }
  await click('[data-tab="levels"]');
  await sleep(400);
  const nodes = await evaluate(`(() => [...document.querySelectorAll('[data-chapter="tutorial"] .chapter-node')]
    .map((el) => el.className.replace('chapter-node ', '') + ' | ' + (el.textContent || '').replace(/\s+/g, ' ').trim()))()`);
  console.log('  节点状态：');
  for (const n of nodes) console.log('   ', n);
  const second = nodes[1] ?? '';
  if (!second.includes('is-open')) throw new Error('第 1 关通了，第 2 关应该是"能点"，实际：' + second);
  await shot(`20b-next-open-${tag}`);
  proc.kill();
  staticServer.close();
  console.log('\n完成：', OUT);
  process.exit(0);
}

if (ARGS.includes('story-card')) {
  const { createMatch: mk, DEFAULT_CONFIG: dc } = await import('../src/core/setup.ts');
  const { validateLevel } = await import('../src/core/level.ts');
  const level = {
    id: 'level:story-card-demo', version: 1, name: '剧情卡片演示',
    map: {
      id: 'levelmap:story-card-demo', name: '剧情卡片演示', source: 'builtin',
      w: 12, h: 12,
      rows: Array.from({ length: 12 }, () => '.'.repeat(12)),
      citiesA: [{ x: 2, y: 9 }], citiesB: [{ x: 8, y: 2 }],
    },
    seats: { count: 2 },
    setup: { startEra: 1, firstSide: 'A', fog: false },
    events: [
      {
        id: 'open', when: { kind: 'turn', at: 1 },
        // 圈敌人那一方（B）的城：验证 highlight 走的是"按局面找"不是写死坐标
        do: [{ kind: 'card', title: '敌军压境', text: '北岸来了一支队伍。高亮框住的就是他们的营寨——打掉它就赢了。', highlight: { kind: 'city', seat: 'B' } }],
      },
    ],
  };
  const checked = validateLevel(level);
  if (!checked.ok) throw new Error('演示关没过校验：' + (checked.errors ?? []).join(' / '));
  const scene = mk({ ...dc, expansionIds: [], level: checked.level, aiOpponent: false, aiAlly: false }, 20261205);
  await evaluate(`(() => {
    localStorage.clear();
    localStorage.setItem('warchess:match:v1', ${JSON.stringify(JSON.stringify(scene))});
  })()`);
  await goto(BASE + '?loadSave=1' + theme);
  await sleep(900);
  const titleOpen = await evaluate(`!!document.querySelector('.title-screen')`);
  if (titleOpen) await click('[data-title="continue"]');
  await sleep(900);
  const shown = await evaluate(`(() => {
    const box = document.querySelector('.story-card-box');
    return box ? { title: box.querySelector('.story-card-title')?.textContent ?? '', text: box.querySelector('.story-card-text')?.textContent ?? '' } : null;
  })()`);
  if (!shown) throw new Error('剧情卡片没有弹出来');
  const marks = await evaluate(`(() => {
    // 斜俯视走的是 canvas，格子高亮画在画布上。数一下画布上有没有琥珀色像素
    const c = document.querySelector('#board canvas');
    if (!c) return { err: 'no canvas' };
    const ctx = c.getContext('2d');
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let amber = 0;
    for (let i = 0; i < d.length; i += 4) {
      // #bd760d 描边 / #f3c35930 填充：红高、绿中、蓝低
      if (d[i] > 150 && d[i + 1] > 90 && d[i + 1] < 200 && d[i + 2] < 70 && d[i + 3] > 40) amber += 1;
    }
    /*
     * 分左右两半各数一次：B 家的城在右（x=8），A 家在左（x=2）。
     * 只数琥珀描边色（#bd760d 附近），填充太淡数不出来。
     */
    let leftAmber = 0, rightAmber = 0;
    for (let y = 0; y < c.height; y += 1) {
      for (let x = 0; x < c.width; x += 1) {
        const i = (y * c.width + x) * 4;
        const on = d[i] > 160 && d[i + 1] > 95 && d[i + 1] < 185 && d[i + 2] < 80 && d[i + 3] > 120;
        if (!on) continue;
        if (x < c.width / 2) leftAmber += 1; else rightAmber += 1;
      }
    }
    return { canvas: c.width + 'x' + c.height, amber, leftAmber, rightAmber };
  })()`);
  console.log('  诊断 marks:', JSON.stringify(marks));
  console.log('  卡片：', shown.title, '/', shown.text.slice(0, 24) + '…');
  await shot(`19-story-card-${tag}`);
  // 关掉卡片单拍一张棋盘，专门看圈有没有画上（卡在的时候遮罩压暗，看不清）
  await click('[data-story-card="ok"]');
  await sleep(400);
  await shot(`19c-marks-${Date.now()}`);
  // 已经点过继续了，确认它不再弹
  await sleep(500);
  const still = await evaluate(`!!document.querySelector('.story-card-box')`);
  if (still) throw new Error('点了继续之后卡片还在');
  await shot(`19b-story-card-closed-${tag}`);
  proc.kill();
  staticServer.close();
  console.log('\n完成：', OUT);
  process.exit(0);
}

if (ARGS.includes('levels')) {
  await click('[data-tab="levels"]');
  await sleep(400);
  await shot(`18-levels-${tag}`);

  /*
   * 从**第 1 关**开一局，验引导（2026-12-05 步 3.7）。
   *
   * 必须先拍这一段再往 localStorage 塞进度：塞了之后第一关变成"已通关"，
   * 就不再是「点这里开始」那个按钮，下面的选择器会点空。
   */
  await click('[data-chapter="tutorial"] .chapter-node.is-open');
  await sleep(300);
  await click('[data-act="confirm-level"]');
  await sleep(300);
  await click('.picker-card [data-act="start"]');
  await sleep(1200);
  const firstCard = await evaluate(`(() => {
    const el = document.querySelector('.tut-card');
    return el ? {
      title: el.querySelector('.tut-title')?.textContent ?? '',
      step: el.querySelector('.tut-step')?.textContent ?? '',
      body: el.querySelector('.tut-body')?.textContent ?? '',
    } : null;
  })()`);
  if (!firstCard) throw new Error('从路线图开第 1 关之后引导卡片没出现');
  console.log('  第 1 关引导：', firstCard.step, '/', firstCard.title);
  await shot(`18e-guide-${tag}`);

  // 回首页，接着拍"打过两关"的进度版
  await goto(BASE + '?home=1' + theme);
  await sleep(600);
  if (await evaluate(`!!document.querySelector('.title-screen')`)) {
    if (!(await clickText('开始对局'))) console.log('  （没找到「开始对局」）');
    await sleep(800);
  }


  /*
   * 塞两关进度，拍"打过两关"的样子。
   * 这一张是给"点了跳去战役页"那个 bug 留的证据（2026-12-05）。
   */
  await evaluate(`(() => {
    const now = Date.now();
    localStorage.setItem('warchess:chapter-progress:v1', JSON.stringify({
      'tut-1': { cleared: true, at: now, turns: 12, myLosses: 0 },
      'tut-2': { cleared: true, at: now, turns: 8, myLosses: 1 },
    }));
  })()`);
  await goto(BASE + '?home=1' + theme);
  await sleep(600);
  if (await evaluate(`!!document.querySelector('.title-screen')`)) {
    if (!(await clickText('开始对局'))) console.log('  （没找到「开始对局」）');
    await sleep(800);
  }
  await click('[data-tab="levels"]');
  await sleep(400);
  await shot(`18b-levels-progress-${tag}`);

  await click('[data-chapter="tutorial"] .chapter-node.is-open');
  await sleep(400);
  await shot(`18c-levels-picked-${tag}`);
  proc.kill();
  staticServer.close();
  console.log('\n完成：', OUT);
  process.exit(0);
}

// 自定义棋盘边长那一行（输入框 + 说明）。手机上面板几乎占满一屏，首屏拍不到它——
// 而"输入框被旁边那段说明挤出去/压住"恰恰只在窄屏出现。
await evaluate(`(() => {
  const b = document.querySelector('.modal-body');
  if (b) b.scrollTop = b.scrollHeight;
  const r = document.querySelector('.size-row');
  if (r) r.scrollIntoView({ block: 'center' });
})()`);
await sleep(350);
await shot(`02b-setup-end-${tag}`);

if (ARGS.includes('phase1')) {
  await evaluate(`(() => {
    const advanced = document.querySelector('.start-advanced');
    if (!advanced) return;
    advanced.open = true;
    advanced.scrollIntoView({ block: 'start' });
  })()`);
  await shot(`02c-advanced-${tag}`);
  await evaluate(`(() => {
    const advanced = document.querySelector('.start-advanced');
    if (advanced) advanced.open = false;
    const body = document.querySelector('.modal-body');
    if (body) body.scrollTop = 0;
  })()`);
}

// 悬停态：`:hover` 只改背景、文字色却假设"底色不会反转"的地方，只有把指针真的
// 移上去才看得见。合成 MouseEvent 不触发 :hover，必须走 CDP 的真鼠标事件。
if (ARGS.includes('hover')) {
  const box = await evaluate(`(() => {
    const el = [...document.querySelectorAll('button')].find((x) => (x.textContent || '').trim() === '开始对局');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
  })()`);
  if (box) {
    await page('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y, button: 'none' });
    await sleep(350);
    await shot(`02h-hover-${tag}`);
    // 复位，别让悬停状态污染后面的截图
    await page('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2, button: 'none' });
    await sleep(150);
  } else {
    console.log('  （没找到「开始对局」按钮）');
  }
}

if (DRAFT) {
  // 勾上「选卡模式」再开打，才会进 BP 那一屏（默认配置里它是关的）
  const on = await evaluate(`(() => {
    const b = document.querySelector('[data-draft-mode="on"]');
    if (!b) return false;
    b.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    return true;
  })()`);
  if (!on) console.log('  （没找到「开启选卡模式」）');
  await sleep(400);
  for (const label of ['开始对局', '开始', '进入战场', '开战']) {
    if (await clickText(label)) break;
  }
  await sleep(1800);
  await shot(`08-draft-${tag}`);
  // 还有一屏：点「开始选卡」之后才是真正的池子（左池右人）
  if (await clickText('开始选卡')) {
    await sleep(1500);
    await shot(`09-draft-pool-${tag}`);
  }
  proc.kill();
  staticServer.close();
  console.log('\n完成：', OUT);
  process.exit(0);
}

// 设置页 → 开打。按钮文案随状态变（"开始""进入战场"…），逐个别名试
for (const label of ['开始对局', '开始', '进入战场', '开战', '确认']) {
  if (await clickText(label)) {
    console.log('  点了「' + label + '」');
    break;
  }
}
await sleep(2000);
await shot(`03-battle-${tag}`);

// 设置弹窗（顶栏那颗「设置」）
await clickText('^设置$');
await sleep(500);
await shot(`05-settings-${tag}`);
await evaluate(`document.querySelector('[data-act="settings-close"]')?.click()`);
await sleep(250);

const { MATCH_KEY, readMatchRecord } = await import('../src/storage/match-record.ts');
const matchKeys = [MATCH_KEY, MATCH_KEY + ':delta'];
const matchEntries = await evaluate(`Object.fromEntries(${JSON.stringify(matchKeys)}.map((key) => [key, localStorage.getItem(key)]))`);
const currentMatch = readMatchRecord({ getItem: (key) => matchEntries[key] ?? null });
if (!currentMatch) throw new Error('对局存档没有初始化');
const friendlyUnits = currentMatch.units.filter((unit) => unit.owner === currentMatch.current);
if (!friendlyUnits.length) throw new Error('截图局没有己方棋子');
await clickFlatCell(friendlyUnits[0].x, friendlyUnits[0].y, currentMatch.w, currentMatch.h);
await shot(`04-unit-${tag}`);

if (ARGS.includes('phase3') && W <= 920) {
  const verifyDrawer = async (expanded: boolean) => {
    const issue = await evaluate(`(() => {
      const board = document.querySelector('#board').getBoundingClientRect();
      const viewport = document.querySelector('#board-wrap').getBoundingClientRect();
      const drawer = document.querySelector('#side-drawer').getBoundingClientRect();
      const footer = document.querySelector('.footer-main').getBoundingClientRect();
      if (document.querySelector('#side-drawer').dataset.expanded !== '${expanded}') return '详情抽屉展开状态未更新';
      if (document.querySelector('[data-act="drawer-toggle"]').getAttribute('aria-expanded') !== '${expanded}') return '详情抽屉无障碍状态未更新';
      if (board.top < viewport.top - 1 || board.bottom > viewport.bottom + 1 || board.right > viewport.right + 1) return '棋盘超出可见战场';
      if (drawer.bottom > footer.top + 1) return '详情抽屉与结束回合按钮重叠';
      if (${expanded} && document.querySelector('#side').clientHeight < 40) return '详情内容区高度不足';
      if (!${expanded} && document.querySelector('.mobile-drawer-head').clientHeight < 40) return '收起时没有显示详情摘要';
      return '';
    })()`);
    if (issue) throw new Error(issue);
  };
  await verifyDrawer(false);
  if (W >= 640 && H <= 560) {
    await shot(`14-detail-landscape-${tag}`);
  } else {
    const compactHeight = await evaluate(`document.querySelector('#side-drawer').getBoundingClientRect().height`);
    await click('[data-act="drawer-toggle"]');
    await verifyDrawer(true);
    const expandedHeight = await evaluate(`document.querySelector('#side-drawer').getBoundingClientRect().height`);
    if (expandedHeight <= compactHeight + 40) throw new Error('详情抽屉没有增加可见内容高度');
    await shot(`14-drawer-expanded-${tag}`);
    await click('[data-act="drawer-toggle"]');
    await verifyDrawer(false);
    await shot(`15-drawer-compact-${tag}`);
  }
}

if (ARGS.includes('builder')) {
  for (const unit of friendlyUnits) {
    await clickFlatCell(unit.x, unit.y, currentMatch.w, currentMatch.h);
    if (await evaluate("(document.querySelector('#side')?.textContent ?? '').includes('可建造')")) break;
  }
  await shot(`04b-builder-${tag}`);
}

const { cityTiles } = await import('../src/core/rules.ts');
const city = currentMatch.cities.find((entry) => entry.owner === currentMatch.current);
const cell = city && cityTiles(city).find(({ x, y }) => !currentMatch.units.some((u) => u.x === x && u.y === y));
if (cell) await clickFlatCell(cell.x, cell.y, currentMatch.w, currentMatch.h);
await shot(`07-city-${tag}`);

if (ARGS.includes('phase3') && W <= 920 && (W < 640 || H > 560)) {
  await click('[data-act="drawer-toggle"]');
  await shot(`16-drawer-city-${tag}`);
}

if (ARGS.includes('phase1')) {
  await evaluate(`(() => {
    const details = document.querySelector('.recruit-fold');
    if (details) {
      details.open = true;
      details.scrollIntoView({ block: 'center' });
    }
  })()`);
  await shot(`07c-production-detail-${tag}`);
}

// 侧栏底部：产兵表尾巴 + 战报卡 + 结束回合。
// 滚的是谁取决于断点：桌面是 #side 自己滚，手机是 .main（整条竖着滚）。
await evaluate(`(() => {
  const cands = [document.querySelector('#side'), document.querySelector('.main')];
  for (const el of cands) {
    if (el && el.scrollHeight > el.clientHeight + 4) {
      el.scrollTop = el.scrollHeight;
      return;
    }
  }
  window.scrollTo(0, document.documentElement.scrollHeight);
})()`);
await sleep(350);
await shot(`07b-city-end-${tag}`);

// 交接遮罩：每次换手都会出现，且刚改过（--mask 跟着主题走）
await clickText('结束行动');
await sleep(900);
await shot(`06-handoff-${tag}`);

proc.kill();
staticServer.close();
console.log('\n完成：', OUT);
process.exit(0);
