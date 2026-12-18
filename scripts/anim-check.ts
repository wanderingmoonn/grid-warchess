/**
 * 验证 8 级七彩**真的在动**：在同一位置隔 200ms 截两帧，比对像素差异。
 * 静态的东西两帧应该几乎一样；动的应该有明显差异。
 */
import fs from 'node:fs';
import { spawn } from 'node:child_process';

const PORT = 9421;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
function findBrowser(): string {
  for (const p of ['/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
                   '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
                   '/usr/bin/google-chrome']) if (fs.existsSync(p)) return p;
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
async function main(): Promise<void> {
  await connect();
  await cdp('Runtime.enable');
  await cdp('Page.navigate', { url: 'http://127.0.0.1:5188/?home=1&debug=point' });
  await sleep(2500);
  // 从开局面板开一局修真 + 上帝模式
  await ev(`(() => { const b=document.querySelector('[data-act="play"], .title-actions .btn-primary, [data-title="new"]'); if(b) b.dispatchEvent(new MouseEvent('click',{bubbles:true})); })()`);
  await sleep(900);
  await ev(`(() => { document.querySelector('[data-tab="expansions"]')?.click(); const b=document.querySelector('[data-exp="cultivation"]'); if(b && !b.checked) b.click(); document.querySelector('[data-tab="battle"]')?.click(); })()`);
  await ev(`(() => { const b=document.querySelector('[data-role="god"]'); if(b) b.dispatchEvent(new MouseEvent('click',{bubbles:true})); })()`);
  await sleep(300);
  await ev(`(() => { const b=document.querySelector('[data-act="start"]'); if(b) b.dispatchEvent(new MouseEvent('click',{bubbles:true})); })()`);
  await sleep(3000);
  // 摆一个修士，调到 8 级
  await ev(`(() => { const b=document.querySelector('[data-act="god-pick"][data-unit="qi-cultivator"]'); if(b) b.dispatchEvent(new MouseEvent('click',{bubbles:true})); })()`);
  await sleep(400);
  const placed = await ev<string>(`(() => {
    const p = window.__boardPoint; if(!p) return 'no point';
    const pt = p.of(4, 6); if(!pt) return 'no pt';
    const board = document.querySelector('#board');
    const o = { bubbles:true, cancelable:true, clientX:pt.clientX, clientY:pt.clientY, button:0, pointerId:1, pointerType:'mouse', isPrimary:true };
    board.dispatchEvent(new PointerEvent('pointerdown', o));
    board.dispatchEvent(new PointerEvent('pointerup', o));
    return 'ok';
  })()`);
  console.log('[1] 摆兵:', placed);
  await sleep(500);
  await ev(`(() => { const b=document.querySelector('[data-act="god-brush"][data-brush="none"]'); if(b) b.dispatchEvent(new MouseEvent('click',{bubbles:true})); })()`);
  await sleep(300);
  const ranks = await ev<string>(`JSON.stringify(window.__boardPoint.ranks())`);
  console.log('[2] 修士:', ranks);
  // 选中并调到 8 级
  const hit = await ev<string>(`(() => {
    const rs = window.__boardPoint.ranks(); if(!rs.length) return 'none';
    const p = window.__boardPoint; const pt = p.of(rs[0].x, rs[0].y); if(!pt) return 'no pt';
    const board = document.querySelector('#board');
    const o = { bubbles:true, cancelable:true, clientX:pt.clientX, clientY:pt.clientY, button:0, pointerId:1, pointerType:'mouse', isPrimary:true };
    board.dispatchEvent(new PointerEvent('pointerdown', o));
    board.dispatchEvent(new PointerEvent('pointerup', o));
    return JSON.stringify(rs[0]);
  })()`);
  console.log('[3] 选中:', hit);
  await sleep(500);
  const has = await ev<number>(`document.querySelectorAll('[data-act="god-rank"]').length`);
  console.log('[4] 境界按钮:', has);
  if (has > 0) {
    await ev(`(() => { const b=document.querySelector('[data-act="god-rank"][data-rank="8"]'); if(b) b.dispatchEvent(new MouseEvent('click',{bubbles:true})); })()`);
    await sleep(600);
  }
  console.log('[5] 改后:', await ev<string>(`JSON.stringify(window.__boardPoint.ranks())`));

  /*
   * 关键验证：把**同一个格子**的像素在 0 级和 8 级下各连拍两帧。
   *   · 0 级：该格子应该几乎不变（静止的人）
   *   · 8 级：应该明显在变（七彩流光）
   * 这样能排除水面在动的干扰——两次采的是同一块地方。
   */
  const cropAt = (x: number, y: number) => ev<string>(`(() => {
    const c = document.querySelector('.angled-board');
    const p = window.__boardPoint; const pt = p ? p.of(${x}, ${y}) : null;
    if (!c || !pt) return '';
    const box = c.getBoundingClientRect();
    const sx = (pt.clientX - box.left) / box.width * c.width;
    const sy = (pt.clientY - box.top) / box.height * c.height;
    const t = document.createElement('canvas'); t.width = 40; t.height = 40;
    t.getContext('2d').drawImage(c, sx - 20, sy - 30, 40, 40, 0, 0, 40, 40);
    return t.toDataURL('image/png');
  })()`);

  // 先把两个修士都设成 0 级（当前就是），采两帧
  const rs0 = JSON.parse(await ev<string>('JSON.stringify(window.__boardPoint.ranks())')) as Array<{x:number;y:number}>;
  const [ux, uy] = [rs0[0].x, rs0[0].y];
  const z1 = await cropAt(ux, uy); await sleep(400); const z2 = await cropAt(ux, uy);
  console.log('[6] 0 级 两帧对比:', z1 === z2 ? '相同（静止，符合预期）' : '不同（意外）');

  // 调 8 级：走调试钩子（点界面的路在脚本里太脆）
  const n8 = await ev<number>('window.__boardPoint.setRanks(8)');
  await sleep(700);
  const r8 = await ev<string>(`JSON.stringify(window.__boardPoint.ranks())`);
  console.log('[7] 设成 8 级的修士数:', n8, ' 等级:', r8);

  const rs1 = JSON.parse(await ev<string>('JSON.stringify(window.__boardPoint.ranks())')) as Array<{x:number;y:number}>;
  const [ex, ey] = [rs1[0].x, rs1[0].y];
  console.log('[7.5] 采样格:', ex, ey);
  const e1 = await cropAt(ex, ey); await sleep(400); const e2 = await cropAt(ex, ey);
  console.log('[8] 8 级 两帧对比:', e1 === e2 ? '相同（没在动 ✗）' : '不同（在动 ✓）');
  if (e1) fs.writeFileSync('.tmp/anim-f1.png', Buffer.from(e1.split(',')[1], 'base64'));
  if (e2) fs.writeFileSync('.tmp/anim-f2.png', Buffer.from(e2.split(',')[1], 'base64'));
  console.log('    两帧已存 .tmp/anim-f1.png / anim-f2.png');

  // 深挖：问页面几件事
  const diag = await ev<string>(`(() => {
    const c = document.querySelector('.angled-board');
    return JSON.stringify({
      hasCanvas: !!c,
      hidden: c ? c.hidden : null,
      motion: document.documentElement.dataset.motion ?? '(undefined)',
      reduced: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      raf: typeof requestAnimationFrame,
    });
  })()`);
  console.log('[9] 诊断:', diag);
  const probe = await ev<string>(String.raw`window.__animProbe ? window.__animProbe() : "no probe"`);
  console.log('[10] artId 检查:', probe);
  const glow = await ev<string>(String.raw`window.__glowProbe ? JSON.stringify(window.__glowProbe) : 'no glow probe'`);
  console.log('[11] glow 探针:', glow);
  const tick = await ev<string>(String.raw`window.__tickProbe ? JSON.stringify(window.__tickProbe) : 'no tick probe'`);
  console.log('[12] tick 探针:', tick);
  ws?.close(); chrome.kill();
}
void main().catch(e => { console.error('失败:', e); ws?.close(); chrome.kill(); process.exit(1); });
