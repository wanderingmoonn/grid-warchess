/**
 * 描边两种画法的性能对比。
 *
 * 背景（2026-12-12）：8 级大乘要做「七彩流动的描边+光效」，需要每帧重画。
 * 而现在的描边是「八方向 × 三层 = 递归画 24 遍人」，每帧跑会很重。
 *
 * 这个脚本量三件事，用数据决定要不要换画法：
 *   A. 八向 × 三层（现状）
 *   B. shadowBlur 发光壳（一遍人 + 模糊光晕）
 *   C. 只画一遍人（基准，用来算出"描边占了多少"）
 *
 * 跑法：node --experimental-strip-types scripts/bench-outline.ts
 * 输出：每种画法画 200 次的平均耗时（毫秒/次）
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';

const PORT = 9419;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function findBrowser(): string {
  const cands =
    process.platform === 'darwin'
      ? ['/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
         '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
         '/Applications/Chromium.app/Contents/MacOS/Chromium']
      : ['/usr/bin/google-chrome', '/usr/bin/chromium'];
  for (const p of cands) if (fs.existsSync(p)) return p;
  throw new Error('找不到 Chromium');
}

const chrome = spawn(findBrowser(), [
  '--headless=new', `--remote-debugging-port=${PORT}`, '--no-sandbox', '--disable-gpu',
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
          const m = JSON.parse(String(ev.data));
          const p = pending.get(m.id);
          if (!p) return;
          pending.delete(m.id);
          if (m.error) p.fail(new Error(JSON.stringify(m.error)));
          else p.ok(m.result);
        };
        return;
      }
    } catch { /* 还没起来 */ }
    await sleep(200);
  }
  throw new Error('连不上');
}

function cdp(method: string, params: Record<string, unknown> = {}): Promise<unknown> {
  const id = ++seq;
  return new Promise((ok, fail) => {
    pending.set(id, { ok, fail });
    ws!.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate<T>(expr: string): Promise<T> {
  const r = (await cdp('Runtime.evaluate', {
    expression: expr, returnByValue: true, awaitPromise: true,
  })) as { result: { value: T }; exceptionDetails?: unknown };
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 300));
  return r.result.value;
}

async function main(): Promise<void> {
  await connect();
  await cdp('Runtime.enable');
  await cdp('Page.navigate', { url: 'http://127.0.0.1:5188/?home=1' });
  await sleep(2000);

  const result = await evaluate<string>(`(() => {
    const W = 400, H = 400;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');

    // 一段"像人形"的绘制：40 多个不同颜色的小块
    function paintFigure(cx, cy, s) {
      const colors = ['#7fa8c9','#6b91b0','#8fbcd9','#5d8aa8','#a8c8de','#4a7590'];
      for (let i = 0; i < 44; i++) {
        const a = (i / 44) * Math.PI * 2;
        ctx.fillStyle = colors[i % colors.length];
        ctx.beginPath();
        ctx.ellipse(cx + Math.cos(a) * 6 * s, cy - 14 * s + Math.sin(a) * 14 * s, 2.2 * s, 2.6 * s, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const N = 200;
    const CX = 200, CY = 260, S = 8;   // 接近实机：一格 ~20px、透视 ~1

    // C：基准——画一遍
    let t0 = performance.now();
    for (let n = 0; n < N; n++) {
      ctx.clearRect(0, 0, W, H);
      paintFigure(CX, CY, S);
    }
    const base = (performance.now() - t0) / N;

    // A：八向 × 三层 = 24 遍
    const dirs = [[-1,0],[1,0],[0,-1],[0,1],[-0.707,-0.707],[0.707,-0.707],[-0.707,0.707],[0.707,0.707]];
    const octaves = [[1.9,0.18],[1.15,0.38],[0.85,0.95]];
    t0 = performance.now();
    for (let n = 0; n < N; n++) {
      ctx.clearRect(0, 0, W, H);
      for (const [r, a] of octaves) {
        ctx.globalAlpha = a;
        for (const [ux, uy] of dirs) {
          ctx.save();
          ctx.translate(ux * r * 6, uy * r * 6);
          paintFigure(CX, CY, S);
          ctx.restore();
        }
      }
      ctx.globalAlpha = 1;
    }
    const outline24 = (performance.now() - t0) / N;

    // B：shadowBlur 发光壳——画一遍人，带发光
    t0 = performance.now();
    for (let n = 0; n < N; n++) {
      ctx.clearRect(0, 0, W, H);
      ctx.save();
      ctx.shadowColor = 'rgba(232,194,90,0.95)';
      ctx.shadowBlur = 14;
      paintFigure(CX, CY, S);
      ctx.restore();
    }
    const glow = (performance.now() - t0) / N;

    // B2：发光壳画两遍（一次亮一次淡，模拟"外层更淡的晕"）
    t0 = performance.now();
    for (let n = 0; n < N; n++) {
      ctx.clearRect(0, 0, W, H);
      ctx.save();
      ctx.shadowColor = 'rgba(232,194,90,0.5)';
      ctx.shadowBlur = 26;
      paintFigure(CX, CY, S);
      ctx.restore();
      ctx.save();
      ctx.shadowColor = 'rgba(232,194,90,0.95)';
      ctx.shadowBlur = 10;
      paintFigure(CX, CY, S);
      ctx.restore();
    }
    const glow2 = (performance.now() - t0) / N;

    return JSON.stringify({
      base: +base.toFixed(3),
      outline24: +outline24.toFixed(3),
      glow: +glow.toFixed(3),
      glow2: +glow2.toFixed(3),
      '24遍是基准的几倍': +(outline24 / base).toFixed(1),
      '发光是基准的几倍': +(glow / base).toFixed(1),
      '发光x2是基准的几倍': +(glow2 / base).toFixed(1),
    }, null, 2);
  })()`);

  console.log(result);

  // 顺便导出三种画法的样子，看发光壳够不够好看
  const png = await evaluate<string>(`(() => {
    const cell = 150;
    const cv = document.createElement('canvas');
    cv.width = cell * 3; cv.height = cell;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#cdc2a8'; ctx.fillRect(0, 0, cv.width, cv.height);
    const colors = ['#7fa8c9','#6b91b0','#8fbcd9','#5d8aa8','#a8c8de','#4a7590'];
    function fig(cx, cy, s) {
      for (let i = 0; i < 44; i++) {
        const a = (i / 44) * Math.PI * 2;
        ctx.fillStyle = colors[i % colors.length];
        ctx.beginPath();
        ctx.ellipse(cx + Math.cos(a) * 6 * s, cy - 14 * s + Math.sin(a) * 14 * s, 2.2 * s, 2.6 * s, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const S = 2.4;
    // 左：现状 24 遍
    let cx = 75, cy = 120;
    for (const [r, a] of [[1.9,0.18],[1.15,0.38],[0.85,0.95]]) {
      ctx.globalAlpha = a;
      for (const [ux, uy] of [[-1,0],[1,0],[0,-1],[0,1],[-0.707,-0.707],[0.707,-0.707],[-0.707,0.707],[0.707,0.707]]) {
        ctx.save(); ctx.translate(ux*r*3, uy*r*3); fig(cx, cy, S); ctx.restore();
      }
    }
    ctx.globalAlpha = 1;
    // 中：发光壳当底 + 正常人盖上去（人不变色，光只在外面）
    cx = cell + 75;
    ctx.save(); ctx.shadowColor = 'rgba(240,200,90,1)'; ctx.shadowBlur = 26; fig(cx, cy, S); ctx.restore();
    fig(cx, cy, S);   // 正常的人盖住中间
    // 右：双色发光当底 + 正常的人（模拟七彩流动的一帧）
    cx = cell * 2 + 75;
    ctx.save(); ctx.shadowColor = 'rgba(120,200,255,0.75)'; ctx.shadowBlur = 32; fig(cx, cy, S); ctx.restore();
    ctx.save(); ctx.shadowColor = 'rgba(255,140,90,1)'; ctx.shadowBlur = 16; fig(cx, cy, S); ctx.restore();
    fig(cx, cy, S);   // 正常的人盖住中间
    return cv.toDataURL('image/png');
  })()`);
  fs.writeFileSync('.tmp/outline-compare.png', Buffer.from(png.split(',')[1], 'base64'));
  // 加亮档位对比：现在 vs 更亮 vs 最亮
  const png3 = await evaluate<string>(`(() => {
    const cell = 200;
    const cv = document.createElement('canvas');
    cv.width = cell * 4; cv.height = cell;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#cdc2a8'; ctx.fillRect(0, 0, cv.width, cv.height);
    const colors = ['#7fa8c9','#6b91b0','#8fbcd9','#5d8aa8','#a8c8de','#4a7590'];
    function fig(cx, cy, s) {
      for (let i = 0; i < 44; i++) {
        const a = (i / 44) * Math.PI * 2;
        ctx.fillStyle = colors[i % colors.length];
        ctx.beginPath();
        ctx.ellipse(cx + Math.cos(a) * 6 * s, cy - 14 * s + Math.sin(a) * 14 * s, 2.2 * s, 2.6 * s, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const S = 3.0, cy = 128;
    const gold = '232,194,90';
    const draw = (cx, layers) => {
      for (const [b, a] of layers) {
        ctx.save(); ctx.shadowColor = 'rgba(' + gold + ',' + a + ')'; ctx.shadowBlur = b; fig(cx, cy, S); ctx.restore();
      }
      fig(cx, cy, S);
    };
    // 1 现在
    draw(100, [[46,0.55],[22,0.9],[10,1]]);
    // 2 更亮（多一层、半径更大）
    draw(cell+100, [[64,0.7],[38,0.9],[20,1],[11,1]]);
    // 3 最亮（再加一层最外的柔晕）
    draw(cell*2+100, [[80,0.6],[54,0.85],[32,1],[18,1],[10,1]]);
    // 4 最亮 + 白色芯
    draw(cell*3+100, [[80,0.6],[54,0.85],[32,1],[16,1]]);
    ctx.save(); ctx.shadowColor = 'rgba(255,246,200,1)'; ctx.shadowBlur = 8; fig(cell*3+100, cy, S); ctx.restore();
    fig(cell*3+100, cy, S);
    return cv.toDataURL('image/png');
  })()`);
  fs.writeFileSync('.tmp/glow-levels.png', Buffer.from(png3.split(',')[1], 'base64'));
  console.log('已导出 .tmp/glow-levels.png');
  // 五层发光的真实开销
  const perf5 = await evaluate<string>(`(() => {
    const cv = document.createElement('canvas'); cv.width = 400; cv.height = 400;
    const ctx = cv.getContext('2d');
    const colors = ['#7fa8c9','#6b91b0','#8fbcd9','#5d8aa8'];
    function fig(cx, cy, s) {
      for (let i = 0; i < 44; i++) {
        const a = (i / 44) * Math.PI * 2;
        ctx.fillStyle = colors[i % colors.length];
        ctx.beginPath();
        ctx.ellipse(cx + Math.cos(a) * 6 * s, cy - 14 * s + Math.sin(a) * 14 * s, 2.2 * s, 2.6 * s, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    const N = 100, S = 3.0, CX = 200, CY = 260;
    const layers = [[80,0.6],[54,0.85],[32,1],[16,1],[8,1]];
    const t0 = performance.now();
    for (let n = 0; n < N; n++) {
      ctx.clearRect(0, 0, 400, 400);
      for (const [b, a] of layers) {
        ctx.save(); ctx.shadowColor = 'rgba(232,194,90,' + a + ')'; ctx.shadowBlur = b; fig(CX, CY, S); ctx.restore();
      }
      fig(CX, CY, S);
    }
    const ms = (performance.now() - t0) / N;
    return JSON.stringify({ perCall: +ms.toFixed(3), for10: +(ms*10).toFixed(2), for20: +(ms*20).toFixed(2) });
  })()`);
  console.log('五层发光开销:', perf5);
  ws?.close();
  chrome.kill();
}

void main().catch((e) => { console.error('失败:', e); ws?.close(); chrome.kill(); process.exit(1); });
