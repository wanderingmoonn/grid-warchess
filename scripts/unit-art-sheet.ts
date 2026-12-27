/**
 * 兵种贴图对照图：把几个画法函数直接跑一遍，输出一张 SVG 排排看。
 *
 * 为什么不用 `ui-shot.ts`：那个脚本硬编码了 Windows 的 Edge 路径，
 * 在 macOS 上跑不起来（这机器只有 Safari 和 WorkBuddy）。而改它有风险——
 * 它是别人在用的工具。
 *
 * 这里换个思路：画法函数的画布 API（`beginPath/moveTo/lineTo/fill/ellipse/
 * roundRect/translate/scale/save/restore`）就那么十来个，我写一个
 * **最小 2D 上下文**把它们记成 SVG 的 `<path>`。于是：
 *
 * - 同一份画法代码，浏览器画什么、这里就导出什么（几何完全一致）；
 * - 不依赖浏览器、不依赖 canvas 原生模块、CI 里也能跑；
 * - 产物是 SVG，用户直接能看，也能拖进 Figma。
 *
 * 已知差异（都是有意为之）：
 * - 不支持文字（`fillText` 直接忽略）——兵种美术里本来也没字；
 * - `roundRect` 按直角处理（只影响血条底框，不影响兵种本身）；
 * - 不做抗锯齿差异。
 *
 * 用法：
 *   node --experimental-strip-types scripts/unit-art-sheet.ts
 *   node --experimental-strip-types scripts/unit-art-sheet.ts --out=.tmp/fig/sheet.svg
 *
 * 产物默认在 `.tmp/figs/`（该目录 gitignore）。
 */

// @ts-nocheck

import fs from 'node:fs';
import path from 'node:path';

/* ───────────────────────── 最小 2D → SVG 上下文 ───────────────────────── */

interface Style {
  fill: string;
  stroke: string;
  lw: number;
  alpha: number;
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

class SvgCtx {
  els: string[] = [];
  /** 当前变换：屏幕 = T + S * 局部 */
  tx = 0;
  ty = 0;
  sx = 1;
  sy = 1;
  stack: Array<[number, number, number, number, number]> = [];
  fillStyle = '#000';
  strokeStyle = '#000';
  lineWidth = 1;
  globalAlpha = 1;
  lineCap = 'butt';
  lineJoin = 'miter';
  font = '';

  px(x: number): number { return this.tx + this.sx * x; }
  py(y: number): number { return this.ty + this.sy * y; }

  save() { this.stack.push([this.tx, this.ty, this.sx, this.sy, this.globalAlpha]); }
  restore() {
    const s = this.stack.pop();
    if (!s) return;
    [this.tx, this.ty, this.sx, this.sy, this.globalAlpha] = s;
  }
  translate(x: number, y: number) { this.tx += this.sx * x; this.ty += this.sy * y; }
  scale(x: number, y: number) { this.sx *= x; this.sy *= y; }
  setLineDash() {}
  setTransform() {}

  private strokeAttrs(sw: number): string {
    return `stroke="${esc(this.strokeStyle)}" stroke-width="${(sw * Math.abs(this.sx)).toFixed(3)}" stroke-linecap="${this.lineCap === 'round' ? 'round' : 'butt'}" stroke-linejoin="${this.lineJoin === 'round' ? 'round' : 'miter'}"`;
  }

  private emit(d: string, closed: boolean) {
    const a = this.globalAlpha;
    const fill = closed ? `fill="${esc(this.fillStyle)}" fill-opacity="${a}"` : 'fill="none"';
    const st = this.lineWidth > 0 ? ` ${this.strokeAttrs(this.lineWidth)}` : '';
    this.els.push(`<path d="${d}" ${fill}${st}/>`);
  }

  beginPath() { this._d = ''; this._first = null; this._cur = null; this._closed = false; }
  _d = '';
  _first: [number, number] | null = null;
  _cur: [number, number] | null = null;
  _closed = false;

  moveTo(x: number, y: number) {
    this._first = [x, y];
    this._cur = [x, y];
    this._d += `M${this.px(x).toFixed(2)},${this.py(y).toFixed(2)} `;
  }
  lineTo(x: number, y: number) {
    this._cur = [x, y];
    this._d += `L${this.px(x).toFixed(2)},${this.py(y).toFixed(2)} `;
  }
  closePath() {
    if (this._first) this._d += 'Z ';
    this._closed = true;
  }
  /**
   * 椭圆。第 5 个参数 `rot` 是**旋转角**（画布的 `ctx.ellipse` 就有它）。
   *
   * 2026-12-03 补上：推进器喷口的口沿是**斜切椭圆**，
   * 靠这个倾斜角才读得出"口朝左下方"的立体感。
   * 之前这里忽略了 rot，斜切会被画成正椭圆，立体感全丢。
   */
  ellipse(cx: number, cy: number, rx: number, ry: number, rot = 0) {
    const k = 0.5522847498;
    const ax = rx * Math.abs(this.sx);
    const ay = ry * Math.abs(this.sy);
    const cs = Math.cos(rot);
    const sn = Math.sin(rot);
    // 椭圆的四个极值点，按 rot 旋转后再平移到中心
    const pt = (ux: number, uy: number): [number, number] => [
      this.px(cx) + ux * ax * cs - uy * ay * sn,
      this.py(cy) + ux * ax * sn + uy * ay * cs,
    ];
    const p0 = pt(1, 0);
    const p1 = pt(0, 1);
    const p2 = pt(-1, 0);
    const p3 = pt(0, -1);
    // 控制点沿切线方向
    const c = (p: [number, number], ux: number, uy: number, s: number): [number, number] => [
      p[0] + (ux * ax * cs - uy * ay * sn) * s * k,
      p[1] + (ux * ax * sn + uy * ay * cs) * s * k,
    ];
    const c01a = c(p0, 0, 1, 1);
    const c01b = c(p1, 1, 0, -1);
    const c12a = c(p1, -1, 0, -1);
    const c12b = c(p2, 0, 1, -1);
    const c23a = c(p2, 0, -1, -1);
    const c23b = c(p3, -1, 0, 1);
    const c30a = c(p3, 1, 0, 1);
    const c30b = c(p0, 0, -1, 1);
    const f = (n: number) => n.toFixed(2);
    this._first = [cx, cy];
    this._d +=
      `M${f(p0[0])},${f(p0[1])} ` +
      `C${f(c01a[0])},${f(c01a[1])} ${f(c01b[0])},${f(c01b[1])} ${f(p1[0])},${f(p1[1])} ` +
      `C${f(c12a[0])},${f(c12a[1])} ${f(c12b[0])},${f(c12b[1])} ${f(p2[0])},${f(p2[1])} ` +
      `C${f(c23a[0])},${f(c23a[1])} ${f(c23b[0])},${f(c23b[1])} ${f(p3[0])},${f(p3[1])} ` +
      `C${f(c30a[0])},${f(c30a[1])} ${f(c30b[0])},${f(c30b[1])} ${f(p0[0])},${f(p0[1])} Z `;
    this._closed = true;
  }
  arc(cx: number, cy: number, r: number, _a0: number, _a1: number) {
    this.ellipse(cx, cy, r, r);
  }
  roundRect(x: number, y: number, w: number, h: number) {
    this.moveTo(x, y);
    this.lineTo(x + w, y);
    this.lineTo(x + w, y + h);
    this.lineTo(x, y + h);
    this.closePath();
  }
  rect(x: number, y: number, w: number, h: number) {
    this.moveTo(x, y);
    this.lineTo(x + w, y);
    this.lineTo(x + w, y + h);
    this.lineTo(x, y + h);
    this.closePath();
  }
  fill() { if (this._d) this.emit(this._d, true); this._d = ''; }
  stroke() { if (this._d) this.emit(this._d, false); this._d = ''; }
  fillRect(x: number, y: number, w: number, h: number) {
    this.beginPath();
    this.rect(x, y, w, h);
    this.fill();
  }
  fillText() {}
  measureText(t: string) { return { width: t.length * 7 }; }
}

/* ───────────────────────── 渲染一张对照图 ───────────────────────── */

import { paintAngledUnit } from '../src/ui/angled-units.ts';
import { paintRocketSilo } from '../src/ui/angled-units-space-parts.ts';
import { ANGLE_TEST_IDS } from './unit-art-sheet-ids.ts';

const OUT = (process.argv.find((a) => a.startsWith('--out='))?.slice(6) ?? '.tmp/figs/space-step1.svg');
const CELL = 190;

/** 背景：一块通用的草地格，用来判断"站在沙盘上顺不顺眼" */
function drawGround(ctx, x, y, w, h) {
  ctx.fillStyle = '#8fa878';
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = 'rgba(0,0,0,0.055)';
  for (let i = 0; i < 26; i++) {
    const rx = x + ((i * 37) % w);
    const ry = y + ((i * 61) % h);
    ctx.beginPath();
    ctx.ellipse(rx, ry, 7, 3.2);
    ctx.fill();
  }
}

function renderCell(spec, scale, label) {
  const ctx = new SvgCtx();
  const cx = CELL / 2;
  const cy = CELL * 0.70;
  ctx.tx = cx;
  ctx.ty = cy;
  ctx.sx = scale;
  ctx.sy = scale;
  return ctx;
}

/**
 * 画一格，并**把这格在整张图里的偏移加进去**。
 *
 * 2026-12-03 踩过：这里原来只按格内位置平移（`CELL/2`），忘了加 `originX/originY`，
 * 结果 16 格全画在同一个点上、全叠在一起。用户连着两轮说"图看不清，只能去实机看"，
 * 我前两次都误判成 CSS 压缩问题——**其实是这里少了两个参数**。
 */
function cellSvg(opts, scale, originX, originY) {
  const ctx = new SvgCtx();
  ctx.translate(originX + CELL / 2, originY + CELL * 0.70);
  ctx.scale(scale, scale);
  try {
    paintAngledUnit(ctx, opts);
  } catch (e) {
    return `<text x="10" y="20" fill="#c00" font-size="12">${esc(String(e).slice(0, 60))}</text>`;
  }
  return ctx.els.join('');
}

/* ───────────────────────── 主 ───────────────────────── */

const cells = ANGLE_TEST_IDS;
const n = cells.length;
/** 每行摆几格：4 个时代/组各一行，看着更像"一览表"而不是一堆堆 */
const COLS = 4;
const W = CELL * COLS;
const rows = Math.ceil(n / COLS);
const H = CELL * rows + 46;

const parts = [];
parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img">`);
parts.push(`<title>太空扩展 第 2 期贴图对照</title>`);
parts.push(`<rect width="${W}" height="${H}" fill="#e9e4d8"/>`);
parts.push(`<text x="14" y="26" font-family="Helvetica, Arial, sans-serif" font-size="15" fill="#2b2b26">太空扩展 · 第 2 期：五座井 + 六种舱格 · 按真实棋盘比例（虚线 = 一格 26.9px）</text>`);

cells.forEach((c, i) => {
  const col = i % COLS;
  const row = Math.floor(i / COLS);
  const x = col * CELL;
  const y = 40 + row * CELL;
  const cx = x + CELL / 2;
  const cy = y + CELL * 0.70;
  parts.push(`<g>`);
  // 甲板色（空间站模块站在冷钢灰甲板上，不能拿草地当背景，否则会误判亮度）
  const isStation = c.opts.typeId.startsWith('station-');
  parts.push(`<rect x="${x}" y="${y}" width="${CELL}" height="${CELL}" fill="${isStation ? '#7c8592' : '#9aae82'}"/>`);
  if (isStation) {
    // 甲板缝，让背景可辨认
    parts.push(
      `<line x1="${cx}" y1="${y}" x2="${cx}" y2="${y + CELL}" stroke="#666e7b" stroke-width="1"/>`,
      `<line x1="${x}" y1="${cy}" x2="${x + CELL}" y2="${cy}" stroke="#666e7b" stroke-width="1"/>`,
    );
  }

  // 脚下参考格：按真实棋盘尺寸画，1×1 一格、2×2 四格。
  // 这是这张图唯一的"尺子"——模型大不大，和它比才有意义。
  const unit = 26.9;
  const span = c.footprint * unit;
  parts.push(
    `<rect x="${cx - span / 2}" y="${cy - span / 2}" width="${span}" height="${span}" fill="none" stroke="rgba(255,255,255,0.55)" stroke-width="1" stroke-dasharray="3 2"/>`,
  );
  if (c.footprint === 2) {
    parts.push(
      `<line x1="${cx - span / 2}" y1="${cy}" x2="${cx + span / 2}" y2="${cy}" stroke="rgba(255,255,255,0.35)" stroke-width="1"/>`,
      `<line x1="${cx}" y1="${cy - span / 2}" x2="${cx}" y2="${cy + span / 2}" stroke="rgba(255,255,255,0.35)" stroke-width="1"/>`,
    );
  }
  parts.push(cellSvg(c.opts, c.scale, x, y));
  // 标签底板，压在地面色上也要能读
  parts.push(`<rect x="${x + 6}" y="${y + CELL - 26}" width="${CELL - 12}" height="20" rx="4" fill="rgba(20,22,20,0.62)"/>`);
  parts.push(
    `<text x="${x + CELL / 2}" y="${y + CELL - 12}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="12" fill="#f4f1e9">${esc(c.label)}</text>`,
  );
  parts.push(`</g>`);
});

parts.push(`</svg>`);

fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, parts.join('\n'), 'utf8');
console.log(`写好 ${OUT}（${n} 格 / ${W}×${H}）`);
