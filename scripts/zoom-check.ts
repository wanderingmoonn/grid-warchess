/** 验证滚轮缩放后贴图是否还在（用 canvas 像素非空率判断）。 */
import fs from 'node:fs';
import { spawn } from 'node:child_process';
const PORT = 9431;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
function findBrowser(): string {
  for (const p of ['/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
                   '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome']) if (fs.existsSync(p)) return p;
  throw new Error('no browser');
}
const chrome = spawn(findBrowser(), ['--headless=new', `--remote-debugging-port=${PORT}`,
  '--no-sandbox', '--disable-gpu', '--window-size=1400,900', 'about:blank'], { stdio: 'ignore' });
let ws: WebSocket | null = null; let seq = 0;
const pending = new Map<number, { ok: (v: unknown) => void; fail: (e: Error) => void }>();
async function connect(): Promise<void> {
  for (let i = 0; i < 40; i++) {
    try {
      const list = await fetch(`http://127.0.0.1:${PORT}/json/list`).then(r => r.json());
      const page = list.find((t: { type: string }) => t.type === 'page');
      if (page) {
        ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise<void>((res, rej) => { ws!.onopen = () => res(); ws!.onerror = () => rej(new Error('ws')); });
        ws.onmessage = (ev) => { const m = JSON.parse(String(ev.data)); const p = pending.get(m.id);
          if (!p) return; pending.delete(m.id); if (m.error) p.fail(new Error(JSON.stringify(m.error))); else p.ok(m.result); };
        return;
      }
    } catch { /* retry */ }
    await sleep(200);
  }
  throw new Error('connect fail');
}
function cdp(method: string, params: Record<string, unknown> = {}): Promise<unknown> {
  const id = ++seq;
  return new Promise((ok, fail) => { pending.set(id, { ok, fail }); ws!.send(JSON.stringify({ id, method, params })); });
}
async function ev<T>(expr: string): Promise<T> {
  const r = (await cdp('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })) as
    { result: { value: T }; exceptionDetails?: unknown };
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 300));
  return r.result.value;
}
/** canvas 里"有内容"的像素占比 */
const inkRatio = () => ev<number>(`(() => {
  const c = document.querySelector('.angled-board');
  if (!c) return -1;
  const t = document.createElement('canvas'); t.width = 80; t.height = 80;
  const g = t.getContext('2d'); g.drawImage(c, 0, 0, 80, 80);
  const d = g.getImageData(0, 0, 80, 80).data;
  let n = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] > 8) n++;
  return +(n / (80 * 80)).toFixed(3);
})()`);
async function main(): Promise<void> {
  await connect();
  await cdp('Runtime.enable');
  await cdp('Page.navigate', { url: 'http://127.0.0.1:5188/?home=1' });
  await sleep(2500);
  await ev(`(() => { const b=document.querySelector('[data-act="play"], .title-actions .btn-primary, [data-title="new"]'); if(b) b.dispatchEvent(new MouseEvent('click',{bubbles:true})); })()`);
  await sleep(900);
  await ev(`(() => { const b=document.querySelector('[data-role="god"]'); if(b) b.dispatchEvent(new MouseEvent('click',{bubbles:true})); })()`);
  await sleep(300);
  await ev(`(() => { const b=document.querySelector('[data-act="start"]'); if(b) b.dispatchEvent(new MouseEvent('click',{bubbles:true})); })()`);
  await sleep(3000);
  console.log('[1] 开局后 有内容占比:', await inkRatio());

  // 滚轮缩放：在棋盘上滚
  await ev(`(() => {
    const c = document.querySelector('.angled-board') || document.querySelector('#board');
    if (!c) return 'no board';
    const r = c.getBoundingClientRect();
    c.dispatchEvent(new WheelEvent('wheel', { deltaY: -240, ctrlKey: true, bubbles: true, cancelable: true,
      clientX: r.left + r.width/2, clientY: r.top + r.height/2 }));
    return 'wheeled';
  })()`);
  await sleep(700);
  const z = await ev<string>(`(() => {
    const c = document.querySelector('.angled-board');
    const b = document.querySelector('#board');
    return JSON.stringify({ canvasW: c ? c.width : null, canvasH: c ? c.height : null, cls: b ? b.className : null });
  })()`);
  console.log('[2] 缩放后 有内容占比:', await inkRatio(), ' canvas:', z);

  // 再滚一次
  await ev(`(() => {
    const c = document.querySelector('.angled-board') || document.querySelector('#board');
    const r = c.getBoundingClientRect();
    c.dispatchEvent(new WheelEvent('wheel', { deltaY: -240, ctrlKey: true, bubbles: true, cancelable: true,
      clientX: r.left + r.width/2, clientY: r.top + r.height/2 }));
  })()`);
  await sleep(700);
  console.log('[3] 再缩放 有内容占比:', await inkRatio());

  ws?.close(); chrome.kill();
}
void main().catch(e => { console.error('失败:', e); ws?.close(); chrome.kill(); process.exit(1); });
