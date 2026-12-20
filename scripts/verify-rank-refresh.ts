/**
 * 实机复现：改修士境界后，右侧属性卡和棋盘有没有刷新。
 *
 * 为什么单独写：这条路必须从开局面板真开一局。`godMode` **不存进存档**，
 * 用 ui-shot 造场景再读档会把上帝模式弄丢（踩过，浪费两轮）。
 *
 * 前置：npm run build && npx vite preview --port 5188
 * 运行：node --experimental-strip-types scripts/verify-rank-refresh.ts
 */
import fs from 'node:fs';
import { spawn } from 'node:child_process';

const PORT = 9411;
const URL_APP = 'http://127.0.0.1:5188/?home=1&debug=point';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function findBrowser(): string {
  const cands =
    process.platform === 'win32'
      ? ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
         'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
         'C:/Program Files/Google/Chrome/Application/chrome.exe']
      : process.platform === 'darwin'
        ? ['/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
           '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
           '/Applications/Chromium.app/Contents/MacOS/Chromium',
           '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser']
        : ['/usr/bin/microsoft-edge', '/usr/bin/google-chrome', '/usr/bin/chromium'];
  for (const p of cands) if (fs.existsSync(p)) return p;
  throw new Error('找不到 Chromium 系浏览器');
}

const chrome = spawn(findBrowser(), [
  '--headless=new',
  `--remote-debugging-port=${PORT}`,
  '--no-sandbox',
  '--disable-gpu',
  '--window-size=1400,900',
  'about:blank',
], { stdio: 'ignore' });

let ws: WebSocket | null = null;
let seq = 0;
const pending = new Map<number, { ok: (v: unknown) => void; fail: (e: Error) => void }>();

async function connect(): Promise<void> {
  for (let i = 0; i < 40; i++) {
    try {
      const list = await fetch(`http://127.0.0.1:${PORT}/json/list`).then((r) => r.json());
      const page = list.find((t: { type: string }) => t.type === 'page');
      if (page) {
        ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise<void>((res, rej) => {
          ws!.onopen = () => res();
          ws!.onerror = () => rej(new Error('ws fail'));
        });
        ws.onmessage = (ev) => {
          const msg = JSON.parse(String(ev.data));
          if (msg.method === 'Runtime.consoleAPICalled') {
            const args = (msg.params.args ?? [])
              .map((a: { value?: unknown }) => String(a.value ?? ''))
              .join(' ');
            if (args.includes('[god-rank')) console.log('   [页面]', args.slice(0, 240));
          }
          if (msg.method === 'Runtime.exceptionThrown') {
            const d = msg.params.exceptionDetails;
            console.log('   [页面异常]', String(d?.exception?.description ?? d?.text ?? '').slice(0, 240));
          }
          const p = pending.get(msg.id);
          if (!p) return;
          pending.delete(msg.id);
          if (msg.error) p.fail(new Error(JSON.stringify(msg.error)));
          else p.ok(msg.result);
        };
        return;
      }
    } catch {
      /* 还没起来 */
    }
    await sleep(250);
  }
  throw new Error('连不上 Chrome');
}

function cdp(method: string, params: Record<string, unknown> = {}): Promise<unknown> {
  const id = ++seq;
  return new Promise((ok, fail) => {
    pending.set(id, { ok, fail });
    ws!.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate<T = unknown>(expr: string): Promise<T> {
  const r = (await cdp('Runtime.evaluate', {
    expression: expr,
    returnByValue: true,
    awaitPromise: true,
  })) as { result: { value: T }; exceptionDetails?: unknown };
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails));
  return r.result.value;
}

async function clickSel(sel: string): Promise<boolean> {
  return evaluate<boolean>(`(() => {
    const el = document.querySelector(${JSON.stringify(sel)});
    if (!el) return false;
    el.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
    return true;
  })()`);
}

type RankSnap = Array<{ id: string; type: string; rank: number; hp: number; x: number; y: number }>;

async function snap(): Promise<{ side: string; ranks: RankSnap; rankBtns: number; reach: { reach: number; targets: number } }> {
  return JSON.parse(await evaluate<string>(`(() => {
    const norm = (t) => (t || '').replace(/\\s+/g, ' ').trim();
    return JSON.stringify({
      side: norm(document.querySelector('#side')?.textContent).slice(0, 400),
      ranks: window.__boardPoint.ranks(),
      reach: window.__boardPoint.reachInfo(),
      rankBtns: document.querySelectorAll('[data-act="god-rank"]').length,
    });
  })()`));
}

async function main(): Promise<void> {
  await connect();
  await cdp('Page.enable');
  await cdp('Runtime.enable');

  await cdp('Page.navigate', { url: URL_APP });
  await sleep(3000);
  console.log('[0] 页面:', await evaluate<string>(`location.href`));

  console.log('[1] 打开开局面板:', await evaluate<boolean>(`(() => {
    const btn = document.querySelector('[data-act="play"], .title-actions .btn-primary, [data-title="new"]');
    if (!btn) return false;
    btn.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    return true;
  })()`));
  await sleep(900);

  await clickSel('[data-tab="expansions"]');
  console.log('[2] 勾修真:', await evaluate<boolean>(`(() => {
    const b = document.querySelector('[data-exp="cultivation"]');
    if (!b) return false;
    if (!b.checked) b.click();
    return b.checked;
  })()`));
  await clickSel('[data-tab="battle"]');
  console.log('[3] 点上帝模式:', await clickSel('[data-role="god"]'));
  await sleep(400);
  console.log('[4] 开始:', await clickSel('[data-act="start"]'));
  await sleep(3200);

  console.log('[5] 上帝模式:', await evaluate<string>(`(() => {
    const c = document.querySelector('#commander');
    return JSON.stringify({ hidden: c ? c.hidden : null, hasGod: !!c && c.textContent.includes('上帝模式') });
  })()`));

  const ranks0 = JSON.parse(
    await evaluate<string>(`JSON.stringify(window.__boardPoint.ranks())`),
  ) as RankSnap;
  console.log('[6] 场上修士:', JSON.stringify(ranks0));
  if (!ranks0.length) {
    console.log('!! 场上没有修士');
    ws?.close();
    chrome.kill();
    return;
  }

  // 直接用 __boardPoint 找修士坐标：扫全图，找哪一格点下去会选中它
  const t0 = ranks0[0];
  const hit = await evaluate<string>(`(() => {
    const p = window.__boardPoint;
    const pt = p.of(${t0.x}, ${t0.y});
    if (!pt) return JSON.stringify({ err: 'no screen pt' });
    const board = document.querySelector('#board');
    const opts = { bubbles: true, cancelable: true, clientX: pt.clientX, clientY: pt.clientY,
                   button: 0, pointerId: 1, pointerType: 'mouse', isPrimary: true };
    board.dispatchEvent(new PointerEvent('pointerdown', opts));
    board.dispatchEvent(new PointerEvent('pointerup', opts));
    board.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: pt.clientX, clientY: pt.clientY }));
    return JSON.stringify({ ok: true, x: ${t0.x}, y: ${t0.y} });
  })()`);
  console.log('[7] 点修士:', hit);
  await sleep(600);

  const before = await snap();
  console.log('[8] 改前: rankBtns=' + before.rankBtns);
  console.log('    修士:', JSON.stringify(before.ranks));
  console.log('    蓝格/红格:', JSON.stringify(before.reach));
  console.log('    面板:', before.side.slice(0, 160));

  if (!before.rankBtns) {
    console.log('!! 境界按钮没出现');
    ws?.close();
    chrome.kill();
    return;
  }

  console.log('[9] 点 7 合体:', await clickSel('[data-act="god-rank"][data-rank="7"]'));
  await sleep(900);

  const after = await snap();
  console.log('[10] 改后 修士:', JSON.stringify(after.ranks));
  console.log('     面板:', after.side.slice(0, 160));
  console.log('     蓝格/红格:', JSON.stringify(after.reach));

  console.log();
  console.log('=== 结论 ===');
  const rankChanged = JSON.stringify(before.ranks) !== JSON.stringify(after.ranks);
  const panelChanged = before.side !== after.side;
  console.log('数据里的等级变了:', rankChanged ? '是 ✓' : '否 ✗');
  console.log('属性面板变了:', panelChanged ? '是 ✓' : '否 ✗');
  console.log('蓝格数变了:', before.reach.reach !== after.reach.reach ? '是 ✓' : '否 ✗');
  console.log('蓝格: ' + before.reach.reach + ' → ' + after.reach.reach);
  if (rankChanged && !panelChanged) console.log('>>> 复现了用户报的问题');

  ws?.close();
  chrome.kill();
}

void main().catch((e) => {
  console.error('失败:', e);
  ws?.close();
  chrome.kill();
  process.exit(1);
});
