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
  regolith: 0, crater: 6, deck: 2, void: -1, wreck: 1,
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
    if (t === 'deck') {
      // 分块接缝 + 铆钉 + 边缘警示条（和 `paintDeckArt` 同构的简化版）
      const [a1x, a1y] = proj(x + 0.5, y + 0.06, z);
      const [a2x, a2y] = proj(x + 0.5, y + 0.94, z);
      const [b1x, b1y] = proj(x + 0.06, y + 0.5, z);
      const [b2x, b2y] = proj(x + 0.94, y + 0.5, z);
      parts.push(`<line x1="${a1x}" y1="${a1y}" x2="${a2x}" y2="${a2y}" stroke="#666e7b" stroke-width="0.7"/>`);
      parts.push(`<line x1="${b1x}" y1="${b1y}" x2="${b2x}" y2="${b2y}" stroke="#666e7b" stroke-width="0.7"/>`);
      for (const [u, v] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
        const [rx, ry] = proj(x + u, y + v, z);
        parts.push(`<circle cx="${rx}" cy="${ry}" r="0.9" fill="#5b636f"/><circle cx="${rx - 0.2}" cy="${ry - 0.25}" r="0.45" fill="#a9b3c0"/>`);
      }
      // 边缘警示条：这一格哪边是虚空
      const sideOf = (nx: number, ny: number): boolean => {
        const t2 = rows[y + ny]?.[x + nx]?.t;
        return t2 === 'void' || t2 === undefined;
      };
      const bands: Array<[number, number, number, number, number, number]> = [
        [0, 0, 1, 0, 0, -1], [0, 1, 1, 1, 0, 1], [0, 0, 0, 1, -1, 0], [1, 0, 1, 1, 1, 0],
      ];
      for (const [au, av, bu, bv, nx, ny] of bands) {
        if (!sideOf(nx, ny)) continue;
        const insetU = nx === -1 ? 0.1 : nx === 1 ? -0.1 : 0;
        const insetV = ny === -1 ? 0.1 : ny === 1 ? -0.1 : 0;
        const p0 = proj(x + au, y + av, z), p1 = proj(x + bu, y + bv, z);
        const p2 = proj(x + bu + insetU, y + bv + insetV, z), p3 = proj(x + au + insetU, y + av + insetV, z);
        parts.push(`<polygon points="${[p0, p1, p2, p3].map((q) => q.join(',')).join(' ')}" fill="#2f2c26"/>`);
        for (let k = 0; k < 3; k += 1) {
          const t0 = (k + 0.15) / 3, t1 = (k + 0.55) / 3;
          const lu = (a: number, b: number, tt: number) => a + (b - a) * tt;
          const q0 = proj(x + lu(au, bu, t0), y + lu(av, bv, t0), z);
          const q1 = proj(x + lu(au, bu, t1), y + lu(av, bv, t1), z);
          const q2 = proj(x + lu(au, bu, t1) + insetU, y + lu(av, bv, t1) + insetV, z);
          const q3 = proj(x + lu(au, bu, t0) + insetU, y + lu(av, bv, t0) + insetV, z);
          parts.push(`<polygon points="${[q0, q1, q2, q3].map((q) => q.join(',')).join(' ')}" fill="#c9a520"/>`);
        }
      }
    }
    if (t === 'void' && (hh % 100) < 15) {
      const [sx, sy] = proj(x + 0.5, y + 0.5, z);
      parts.push(`<circle cx="${sx}" cy="${sy}" r="0.6" fill="rgba(190,205,225,0.55)"/>`);
    }
    if (t === 'crater') {
      // 照抄丘陵的"缓坡山脊"：五块面拼一个凸起的小丘
      const w = proj(x + 0.14, y + 0.58, z), nw = proj(x + 0.28, y + 0.24, z);
      const n = proj(x + 0.64, y + 0.16, z), e = proj(x + 0.86, y + 0.44, z);
      const s2 = proj(x + 0.52, y + 0.82, z);
      const c1 = proj(x + 0.38, y + 0.50, z + 2.4), c2 = proj(x + 0.58, y + 0.36, z + 2.6);
      const tri = (pts: Array<[number, number]>, fill: string): string =>
        `<polygon points="${pts.map((q) => q.join(',')).join(' ')}" fill="${fill}" stroke="#00000000"/>`;
      parts.push(tri([w, nw, c2, c1], '#c8c3b9'));
      parts.push(tri([nw, n, c2], '#c1bcb2'));
      parts.push(tri([w, c1, s2], '#a8a39a'));
      parts.push(tri([c1, c2, e, s2], '#9b968d'));
      parts.push(tri([n, e, c2], '#948f86'));
      parts.push(`<line x1="${c1[0]}" y1="${c1[1]}" x2="${c2[0]}" y2="${c2[1]}" stroke="#e3dfd5" stroke-width="0.9"/>`);
    }
    if (t === 'wreck') {
      const pts = [proj(x + 0.18, y + 0.46, z), proj(x + 0.40, y + 0.30, z),
                   proj(x + 0.35, y + 0.44, z), proj(x + 0.22, y + 0.54, z)];
      parts.push(`<polygon points="${pts.map((q) => q.join(',')).join(' ')}" fill="#7d7268"/>`);
      const [h1x, h1y] = proj(x + 0.14, y + 0.76, z + 0.6);
      const [h2x, h2y] = proj(x + 0.74, y + 0.26, z + 0.6);
      parts.push(`<line x1="${h1x}" y1="${h1y}" x2="${h2x}" y2="${h2y}" stroke="#e8b84a" stroke-width="1.8"/>`);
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
// 3b) 破损舱段（敌方站上的登船入口）
const damaged = makeBoard(9, 9, (x, y) => {
  if (x >= 2 && x <= 6 && y >= 2 && y <= 6) {
    return (x === 4 && y === 4) || (x === 3 && y === 5) ? 'wreck' : 'deck';
  }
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
${renderBoard(craters, '环形山 · 高度 6（抄丘陵的凸起）')}
${renderBoard(station, '空间站 · 甲板 2 / 虚空 -4')}
${renderBoard(damaged, '破损舱段（黄线＝能从这里登船）')}
</div>`;

mkdirSync(join(ROOT, '.tmp'), { recursive: true });
const out = join(ROOT, '.tmp', 'moon-preview.html');
writeFileSync(out, html);
console.log('已生成', out);
