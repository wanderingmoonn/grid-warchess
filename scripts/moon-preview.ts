/**
 * 月球/空间站斜俯视**离线预览**：直接把真实的高度表和投影算出来，输出 SVG。
 *
 * 为什么需要它：本机没浏览器、没 canvas 依赖，`ui-shot.ts` 又是 Windows 版。
 * 但这个改动要看的只是"高度表和地形色对不对"，那部分是纯几何 + 纯颜色，
 * 用真实函数算出来画成 SVG 就足够判断，不需要真跑一遍浏览器。
 *
 * 用法：
 *   node --experimental-strip-types scripts/moon-preview.ts
 * 产物：`.tmp/moon-preview.html`（三张对照图并排）
 *
 * **注意**：这里的高度数值是从 `angled-board.ts` 抄过来的**副本**。
 * 改那边的时候记得同步，否则预览会说谎。（写在脚本顶部，方便一眼看到。）
 */
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { projectRaw, computePerspectiveMetrics, DEFAULT_ANGLED_CAMERA } from '../src/ui/angled-camera.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

/* ── 从 angled-board.ts 抄来的数值（改那边要同步这里）────────────────── */
const BOARD_FLOOR = -13;
const WATER_SURFACE = -3.5;
const HEIGHTS: Record<string, number> = {
  deep: WATER_SURFACE, water: WATER_SURFACE, shallow: WATER_SURFACE,
  valley: -3, marsh: -2.2, bridge: 2, hill: 8, plateau: 15, mountain: 25,
  regolith: 0, crater: 11, deck: 2, void: BOARD_FLOOR, wreck: 1,
};
const COLORS: Record<string, string> = {
  plain: '#dce4c7', forest: '#a8bd86', hill: '#d6c08f', mountain: '#8694a3',
  water: '#8cb9d0', shallow: '#abd3c8', deep: '#4f7fa1', bridge: '#ba9a6d',
  city: '#c5cbb1', plateau: '#ddd9c4', valley: '#bfcca4', marsh: '#9aa884', dune: '#e8d9a8',
  void: '#262824', regolith: '#d8d4ca', crater: '#b6b1a7', deck: '#7c8592', wreck: '#4b413a',
};
/** 侧面剖面色：和 `faceColors()` 同构（这里只取"朝向光"的那一档） */
const FACE: Record<string, string> = {
  mountain: '#6e7d8d', plateau: '#a9a390', hill: '#b69968', valley: '#879279',
  marsh: '#6a735d', regolith: '#c2beb4', crater: '#9a958b', deck: '#6a727e',
  void: '#1d1f1c', wreck: '#3d352f', plain: '#b49a69', forest: '#b49a69',
};

type Cell = { x: number; y: number; t: string };

/** 造一张小棋盘：给一个"地形配方"函数 */
function makeBoard(w: number, h: number, pick: (x: number, y: number) => string): Cell[][] {
  const rows: Cell[][] = [];
  for (let y = 0; y < h; y++) {
    const row: Cell[] = [];
    for (let x = 0; x < w; x++) row.push({ x, y, t: pick(x, y) });
    rows.push(row);
  }
  return rows;
}

/** 伪随机（和 `tileHash` 同族，够用即可） */
function hash(x: number, y: number, salt = 0): number {
  let v = Math.imul(x + 37, 0x9e3779b1) ^ Math.imul(y + 73, 0x85ebca6b) ^ Math.imul(salt + 19, 0xc2b2ae35);
  v ^= v >>> 15;
  v = Math.imul(v, 0x2c1b3c6d);
  v ^= v >>> 12;
  return v >>> 0;
}

function renderBoard(rows: Cell[][], title: string): string {
  const h = rows.length;
  const w = rows[0]!.length;
  const cam = DEFAULT_ANGLED_CAMERA;
  const m = computePerspectiveMetrics(w, h, cam);
  const proj = (x: number, y: number, lift: number): [number, number] => {
    const [px, py] = projectRaw(x, y, lift, m.cx, m.cy, m.cosY, m.sinY, m.sinP, m.cosP, m.focal);
    return [px + m.originX, py + m.originY];
  };
  const hAt = (x: number, y: number): number => {
    if (x < 0 || y < 0 || x >= w || y >= h) return BOARD_FLOOR;
    return HEIGHTS[rows[y]![x]!.t] ?? 0;
  };

  const parts: string[] = [];
  parts.push(`<rect width="${m.w}" height="${m.h}" fill="#0f1216"/>`);

  // 画家算法：从远（小 y）到近
  const order: Cell[] = [];
  for (const row of rows) for (const c of row) order.push(c);
  order.sort((a, b) => a.y - b.y || a.x - b.x);

  for (const c of order) {
    const { x, y, t } = c;
    const z = hAt(x, y);
    const top = [proj(x, y, z), proj(x + 1, y, z), proj(x + 1, y + 1, z), proj(x, y + 1, z)];
    // 两个可见侧面（西 / 南）：长方体在 yaw=45° 时看得到这两面
    const zW = hAt(x - 1, y);
    const zS = hAt(x, y + 1);
    if (z > zW) {
      const p = [proj(x, y, z), proj(x, y + 1, z), proj(x, y + 1, zW), proj(x, y, zW)];
      parts.push(`<polygon points="${p.map((q) => q.join(',')).join(' ')}" fill="${FACE[t] ?? '#695c4d'}"/>`);
    }
    if (z > zS) {
      const p = [proj(x, y + 1, z), proj(x + 1, y + 1, z), proj(x + 1, y + 1, zS), proj(x, y + 1, zS)];
      parts.push(`<polygon points="${p.map((q) => q.join(',')).join(' ')}" fill="${shade(FACE[t] ?? '#695c4d', 0.82)}"/>`);
    }
    parts.push(`<polygon points="${top.map((q) => q.join(',')).join(' ')}" fill="${COLORS[t] ?? '#888'}" stroke="#00000022" stroke-width="0.6"/>`);

    // 顶面细节：月壤撒石子 / 环形山画坑底
    const hh = hash(x, y, t === 'crater' ? 31 : 23);
    if (t === 'regolith' && (hh % 100) < 30) {
      const u = 0.3 + ((hh >>> 6) % 40) * 0.01;
      const v = 0.3 + ((hh >>> 11) % 38) * 0.01;
      const [cx, cy] = proj(x + u, y + v, z);
      parts.push(`<ellipse cx="${cx}" cy="${cy}" rx="2.4" ry="1.5" fill="#b9b4a9"/>`);
      parts.push(`<ellipse cx="${cx - 0.6}" cy="${cy - 0.9}" rx="1.2" ry="0.7" fill="#e4e0d7"/>`);
    }
    if (t === 'crater') {
      const du = 0.5, dv = 0.5, rr = 0.24;
      const [dx, dy] = proj(x + du, y + dv, z + 0.4);
      parts.push(`<ellipse cx="${dx}" cy="${dy}" rx="${rr * 42}" ry="${rr * 22}" fill="#9a958b"/>`);
      if (rows[y - 1]?.[x - 1]?.t !== 'crater') {
        parts.push(`<ellipse cx="${dx}" cy="${dy}" rx="${rr * 48}" ry="${rr * 26}" fill="none" stroke="#ded9cf" stroke-width="1.4" stroke-dasharray="7 5"/>`);
      }
    }
  }

  return `
  <figure>
    <svg viewBox="0 0 ${m.w} ${m.h}" width="520" height="${Math.round((520 * m.h) / m.w)}">${parts.join('')}</svg>
    <figcaption>${title}</figcaption>
  </figure>`;
}

function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(((n >> 16) & 255) * k);
  const g = Math.round(((n >> 8) & 255) * k);
  const b = Math.round((n & 255) * k);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

/* ── 三张对照图 ───────────────────────────────────────────────────── */
// 1) 纯月壤（平的，只验证顶面色和石子）
const moonFlat = makeBoard(9, 9, () => 'regolith');
// 2) 环形山群（验证高度 11 的起伏和坑沿）
const craters = makeBoard(9, 9, (x, y) => {
  const d = Math.hypot(x - 4, y - 4);
  if (d < 2.2) return 'crater';
  if (d < 3.4 && (x + y) % 3 !== 0) return 'crater';
  return 'regolith';
});
// 3) 空间站（甲板浮在虚空中，验证 deck 2 / void -13 的落差）
const station = makeBoard(9, 9, (x, y) => {
  if (x >= 3 && x <= 5 && y >= 3 && y <= 5) return 'deck';
  if (x >= 3 && x <= 5 && y >= 6 && y <= 6) return 'deck';
  return 'void';
});
// 4) 地球对照（证明配色没被改坏）
const earth = makeBoard(9, 9, (x, y) => {
  const d = Math.hypot(x - 4, y - 4);
  if (d < 1) return 'mountain';
  if (d < 2) return 'hill';
  if (x === 8) return 'water';
  return 'plain';
});

const html = `<!doctype html><meta charset="utf-8">
<title>月球 / 空间站 斜俯视对照</title>
<style>
  body { background:#1a1d21; color:#d6dbe1; font:14px/1.6 system-ui,sans-serif; margin:24px; }
  h1 { font-size:17px; font-weight:600; margin:0 0 6px; }
  p.note { color:#8b939c; margin:0 0 20px; }
  .row { display:flex; flex-wrap:wrap; gap:18px; }
  figure { margin:0; background:#0a0c0f; border:1px solid #2b3037; border-radius:10px; padding:10px; }
  figcaption { text-align:center; color:#9aa3ad; font-size:12px; margin-top:8px; }
</style>
<h1>月球 / 空间站 斜俯视（第 3 步）</h1>
<p class="note">高度表和投影用的都是真实数值，只是把 canvas 换成 SVG 画出来。</p>
<div class="row">
${renderBoard(earth, '地球（对照：配色没被改坏）')}
${renderBoard(moonFlat, '月壤 · 高度 0（平的，但有石子）')}
${renderBoard(craters, '环形山 · 高度 11（坑缘的坡）')}
${renderBoard(station, '空间站 · 甲板 2 / 虚空 -13')}
</div>`;

mkdirSync(join(ROOT, '.tmp'), { recursive: true });
const out = join(ROOT, '.tmp', 'moon-preview.html');
writeFileSync(out, html);
console.log('已生成', out);
