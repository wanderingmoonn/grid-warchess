/**
 * 时代军备（era-arms）· 时代 5（机械化时代）扩展兵种斜俯视 3D 微缩绘制（重装 / 舰船 / 炮兵篇，6 个）。
 *
 * 与 E5 本体 `angled-units-era5.ts` 共用军绿装甲钢 / 粗粝暖灰混凝土 / 海军灰 / 重枪钢材质体系，不改动本体一像素。
 */

import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';
import { hasGroundProjection, reactRank } from './combat-reaction.ts';
import { walkingLegs, type Step } from './march.ts';
import { breathe, flutter, settle } from './idle.ts';
import { trainGun, wheelMark, steamCloud } from './combat-steam.ts';
import { tread } from './combat-modern.ts';

export interface Era5ModMat {
  edge: string;
  oliveLit: string;
  oliveMid: string;
  oliveShade: string;
  oliveDark: string;
  concTop: string;
  concLit: string;
  concMid: string;
  concShade: string;
  steelLit: string;
  steelMid: string;
  steelShade: string;
  navalLit: string;
  navalMid: string;
  navalShade: string;
  gunDark: string;
  gunMid: string;
  khakiLit: string;
  khakiMid: string;
  khakiShade: string;
  dozerLit: string;
  dozerMid: string;
  dozerShade: string;
  brassLit: string;
  skinLit: string;
  skinShade: string;
  woodMid: string;
  woodDark: string;
  canopyWhite: string;
  canopyShade: string;
  foam: string;
}

export function getEra5ModMat(dim: boolean): Era5ModMat {
  return {
    edge: dim ? 'rgba(36, 36, 34, 0.64)' : 'rgba(26, 28, 26, 0.78)',
    oliveLit: dim ? '#8c9088' : '#85947b',
    oliveMid: dim ? '#6f736c' : '#616f59',
    oliveShade: dim ? '#4f534d' : '#424e3c',
    oliveDark: dim ? '#3b3e3a' : '#2f382b',
    concTop: dim ? '#b5b2aa' : '#c7c0b2',
    concLit: dim ? '#a09d96' : '#afa898',
    concMid: dim ? '#888680' : '#948d7e',
    concShade: dim ? '#6c6a65' : '#736d60',
    steelLit: dim ? '#bcc1c5' : '#d5dde3',
    steelMid: dim ? '#90969c' : '#9aa5ae',
    steelShade: dim ? '#666b70' : '#636e78',
    navalLit: dim ? '#aeb3b8' : '#b8c5cf',
    navalMid: dim ? '#858a90' : '#8595a3',
    navalShade: dim ? '#5e6368' : '#556573',
    gunDark: dim ? '#3a3d40' : '#282c31',
    gunMid: dim ? '#565a5e' : '#4a5159',
    khakiLit: dim ? '#bdb9ae' : '#d8ca9f',
    khakiMid: dim ? '#9e9a90' : '#b7a87d',
    khakiShade: dim ? '#7a776f' : '#877a57',
    dozerLit: dim ? '#bfb89e' : '#e0ba56',
    dozerMid: dim ? '#9d9781' : '#be9636',
    dozerShade: dim ? '#757161' : '#86671e',
    brassLit: dim ? '#c7c0ac' : '#e8cb72',
    skinLit: dim ? '#c9bfb2' : '#e6be96',
    skinShade: dim ? '#a3998d' : '#bc8f66',
    woodMid: dim ? '#787166' : '#7d5b37',
    woodDark: dim ? '#524d46' : '#4e3720',
    canopyWhite: dim ? '#b8b8b4' : '#ecebe2',
    canopyShade: dim ? '#969692' : '#cbc9bc',
    foam: dim ? 'rgba(210, 214, 218, 0.52)' : 'rgba(236, 248, 255, 0.78)',
  };
}

export function e5Poly(
  ctx: CanvasRenderingContext2D,
  pts: ReadonlyArray<readonly [number, number]>,
  fill: string,
  stroke?: string,
  lw = 0.62,
): void {
  ctx.beginPath();
  ctx.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i]![0], pts[i]![1]);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
}

export function e5Seg(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: string,
  width: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.stroke();
}

export function e5Shadow(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number): void {
  if (hasGroundProjection(ctx)) return;
  ctx.fillStyle = 'rgba(22, 23, 20, 0.36)';
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0.14, 0, Math.PI * 2);
  ctx.fill();
}

export function drawE5SoldierLegs(ctx: CanvasRenderingContext2D, m: Era5ModMat, stride = 0.85, kneel = false, step?: Step): void {
  if (step?.weight) return walkingLegs(ctx, step, m.edge, m.oliveMid, m.oliveShade, m.gunDark, 7);
  if (kneel) {
    e5Poly(ctx, [[-2.1, -5.6], [-0.4, -5.6], [-2.0, -1.8], [-3.7, -2.0]], m.oliveShade, m.edge, 0.5);
    e5Poly(ctx, [[-3.7, -2.0], [-2.0, -1.8], [-1.3, 0.4], [-3.1, 0.3]], m.gunDark);
    e5Poly(ctx, [[0.1, -5.4], [2.1, -5.2], [2.9, -1.8], [1.1, -2.0]], m.oliveMid, m.edge, 0.5);
    e5Poly(ctx, [[1.1, -2.0], [2.9, -1.8], [3.4, 0.7], [1.3, 0.7]], m.gunDark);
    return;
  }
  e5Poly(ctx, [[-1.9, -7.6], [-0.4, -7.6], [-1.2 * stride - 1.0, -2.4], [-2.5 * stride - 0.8, -2.6]], m.oliveShade, m.edge, 0.5);
  e5Poly(ctx, [[-2.5 * stride - 0.8, -2.7], [-1.2 * stride - 1.0, -2.5], [-1.4 * stride - 1.0, 0.3], [-2.8 * stride - 0.9, 0.2]], m.gunDark);
  e5Poly(ctx, [[0.0, -7.4], [1.8, -7.4], [2.0 * stride + 0.5, -2.2], [0.5 * stride + 0.4, -2.4]], m.oliveMid, m.edge, 0.5);
  e5Poly(ctx, [[0.5 * stride + 0.4, -2.4], [2.0 * stride + 0.5, -2.2], [2.4 * stride + 0.5, 0.7], [0.6 * stride + 0.4, 0.7]], m.gunDark);
}

/** 时代 5 通用 M1 圆锅钢盔士兵头部 */
export function drawE5Head(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, m: Era5ModMat, hx: number, hy: number): void {
  e5Poly(ctx, [[hx - 0.7, hy + 1.9], [hx + 0.8, hy + 1.9], [hx + 0.8, hy + 2.9], [hx - 0.7, hy + 2.9]], m.skinShade);
  e5Poly(ctx, [
    [hx - 1.5, hy - 1.2], [hx + 1.4, hy - 1.2], [hx + 1.6, hy + 0.5],
    [hx + 0.8, hy + 2.0], [hx - 1.0, hy + 2.0], [hx - 1.6, hy + 0.5],
  ], m.skinLit, m.edge, 0.55);
  e5Poly(ctx, [[hx + 0.2, hy - 1.0], [hx + 1.3, hy - 1.0], [hx + 1.4, hy + 0.5], [hx + 0.7, hy + 1.8], [hx + 0.1, hy + 1.8]], m.skinShade);
  e5Poly(ctx, [
    [hx - 2.6, hy - 0.5], [hx - 2.3, hy - 2.6], [hx - 0.4, hy - 3.6],
    [hx + 1.6, hy - 3.0], [hx + 2.5, hy - 1.2], [hx + 2.2, hy - 0.4], [hx - 1.4, hy - 0.3],
  ], m.oliveMid, m.edge, 0.62);
  e5Poly(ctx, [[hx - 2.2, hy - 2.4], [hx - 0.4, hy - 3.4], [hx + 0.6, hy - 3.1], [hx + 0.2, hy - 0.8], [hx - 2.1, hy - 0.7]], m.oliveLit);
  e5Poly(ctx, [[hx - 2.3, hy - 1.3], [hx + 2.2, hy - 1.3], [hx + 2.3, hy - 0.6], [hx - 2.4, hy - 0.6]], pal.mid);
}

function drawE5WaterWake(
  ctx: CanvasRenderingContext2D,
  rx: number,
  ry: number,
  pal: TeamClothPalette,
  selected: boolean,
  target: boolean,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0, 2.0, rx + 2.6, ry + 1.3, 0, 0, Math.PI * 2);
  ctx.strokeStyle = selected ? '#1f6c96' : target ? '#c4322b' : 'rgba(242, 250, 255, 0.66)';
  ctx.lineWidth = selected || target ? 1.85 : 1.05;
  ctx.stroke();

  ctx.beginPath();
  ctx.ellipse(0, 1.7, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = selected ? 'rgba(210, 236, 248, 0.48)' : target ? 'rgba(248, 224, 214, 0.48)' : 'rgba(18, 38, 52, 0.38)';
  ctx.fill();
  ctx.strokeStyle = pal.ring;
  ctx.lineWidth = 0.95;
  ctx.stroke();
  ctx.restore();
}

/* =========================================================================
   1. 重型坦克（mod_heavytank · 638 金 · 攻 75 · 甲 20 · 射程 4 · 移 3）
   ========================================================================= */
export function paintModHeavyTank(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra5ModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  e5Shadow(ctx, 0.8, 2.3, 15.6, 5.8);

  // 远侧超宽履带
  e5Poly(ctx, [[-13.8, -5.8], [7.2, -9.8], [10.4, -7.0], [-11.4, -2.8]], m.gunDark, m.edge, 0.7);

  // 近侧重型超宽履带 + 6 枚交错负重轮
  e5Poly(ctx, [
    [-14.2, -1.8], [11.2, -5.6], [14.8, -2.0], [12.4, 2.8],
    [-11.6, 5.2], [-15.2, 1.8],
  ], m.gunDark, m.edge, 0.78);
  e5Poly(ctx, [[-13.6, -1.1], [11.0, -4.8], [13.6, -2.0], [11.6, 1.8], [-11.2, 4.2], [-14.2, 1.3]], m.gunMid);
  for (let i = 0; i < 6; i++) {
    const t = i / 5;
    const wx = -11.2 + t * 22.0;
    const wy = 2.0 - t * 2.5;
    ctx.beginPath();
    ctx.arc(wx, wy, 1.95, 0, Math.PI * 2);
    ctx.fillStyle = i % 2 === 0 ? m.oliveShade : m.oliveDark;
    ctx.fill();
    ctx.strokeStyle = m.gunDark;
    ctx.lineWidth = 0.75;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(wx, wy, 0.65, 0, Math.PI * 2);
    ctx.fillStyle = m.steelMid;
    ctx.fill();
    wheelMark(ctx, wx, wy, 1.95, opts.march?.travel ?? 0);
  }
  tread(ctx, opts, -12, 3.7, 23.5, -2.5);

  // 超厚大倾角车体 + 车首备用履带挂块
  e5Poly(ctx, [
    [-14.4, -3.4], [-6.6, -10.0], [10.8, -9.2], [15.2, -3.8],
    [11.4, -1.6], [-12.6, 0.6],
  ], m.oliveMid, m.edge, 0.78);
  e5Poly(ctx, [[-13.8, -3.6], [-6.6, -9.8], [10.4, -9.0], [7.6, -5.4], [-11.4, -3.0]], m.oliveLit);
  e5Poly(ctx, [[10.6, -7.8], [13.2, -6.2], [12.6, -4.2], [10.0, -5.8]], m.gunDark, m.edge, 0.5);
  e5Seg(ctx, 10.6, -6.8, 12.6, -5.6, m.steelShade, 0.65);

  // 分段式重装甲侧裙板 + 阵营识别斜块
  e5Poly(ctx, [[-13.8, -3.2], [11.2, -5.4], [14.6, -3.6], [11.4, -1.2], [-12.8, 1.0]], m.oliveShade, m.edge, 0.65);
  for (const sx of [-7.8, -1.6, 4.6]) {
    e5Seg(ctx, sx, -3.8 - (sx + 13) * 0.08, sx - 0.6, 0.2 - (sx + 13) * 0.08, m.edge, 0.65);
  }
  e5Poly(ctx, [[-4.8, -3.8], [1.6, -4.4], [0.4, -1.0], [-6.0, -0.4]], pal.mid);
  e5Poly(ctx, [[-4.4, -3.7], [-1.2, -4.0], [-2.2, -0.9], [-5.4, -0.6]], pal.lit);
  e5Seg(ctx, -12.2, -5.2, -7.6, -7.8, m.gunDark, 0.95);
  e5Seg(ctx, -10.2, -5.0, -5.6, -7.6, m.gunDark, 0.95);

  ctx.save();
  const turn = opts.pose?.turn ?? (opts.idle?.sway ?? 0) * 0.09;
  const recoil = opts.pose?.kick ?? 0;
  const yaw = 0.47 * Math.sin(turn);
  settle(ctx, 0, -9.2, yaw);
  ctx.translate(-0.72 * recoil, 0);
    // 巨型方棱长炮塔（虎王/重坦特征：棱角长尾舱 + 车长塔高射机枪）
    e5Poly(ctx, [
      [-8.6, -7.4], [-7.4, -14.2], [4.6, -14.4], [7.2, -9.4],
      [4.4, -6.0], [-7.2, -5.4],
    ], m.oliveMid, m.edge, 0.78);
    e5Poly(ctx, [[-7.2, -14.0], [4.4, -14.2], [5.8, -11.2], [-5.8, -10.8]], m.oliveLit);
    e5Poly(ctx, [[-8.4, -7.4], [-7.2, -13.8], [-5.6, -10.8], [-7.0, -5.6]], m.oliveLit);
    e5Poly(ctx, [[4.4, -6.2], [7.0, -9.4], [4.4, -14.0], [3.2, -11.0]], m.oliveShade);
    e5Poly(ctx, [[-7.8, -10.6], [6.0, -11.0], [6.4, -8.6], [-7.6, -8.2]], pal.mid, m.edge, 0.48);
    e5Poly(ctx, [[-7.6, -10.5], [-0.4, -10.7], [-0.6, -8.5], [-7.4, -8.3]], pal.lit);
    e5Poly(ctx, [[-6.8, -8.0], [-3.8, -8.1], [-3.8, -6.0], [-6.8, -5.9]], m.gunDark, m.edge, 0.45);
    e5Poly(ctx, [[-4.8, -14.2], [-4.2, -16.6], [0.6, -16.6], [1.2, -14.2]], m.oliveLit, m.edge, 0.58);
    e5Seg(ctx, -1.0, -16.4, 3.6, -18.2, m.gunDark, 1.0);
    settle(ctx, -6.6, -13.8, -yaw + 0.042 * (opts.idle?.wind ?? 0));
    e5Seg(ctx, -6.6, -13.8, -9.2, -24.4, m.gunDark, 0.8);
  ctx.restore();

  ctx.save();
  trainGun(ctx, opts);
    // 厚重猪鼻炮盾 + 88mm 超长粗管主炮 + 双室制退器
    e5Poly(ctx, [[4.6, -12.8], [8.2, -12.6], [8.6, -8.8], [4.8, -8.6]], m.oliveShade, m.edge, 0.62);
    e5Seg(ctx, 7.2, -10.8, 21.8, -14.2, m.edge, 4.1);
    e5Seg(ctx, 7.2, -10.8, 21.8, -14.2, m.oliveMid, 2.8);
    e5Seg(ctx, 7.6, -11.4, 21.0, -14.6, m.oliveLit, 0.95);
    e5Poly(ctx, [[19.6, -15.4], [23.2, -16.2], [23.8, -13.4], [20.2, -12.6]], m.gunDark, m.edge, 0.58);
    e5Seg(ctx, 21.4, -15.6, 21.8, -13.2, m.steelMid, 0.7);
  ctx.restore();

  ctx.restore();
}

/* =========================================================================
   2. 驱逐舰（mod_destroyer · 396 金 · 攻 60 · 射程 7 · 移 5 · 水面单位）
   ========================================================================= */
export function paintModDestroyer(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra5ModMat(opts.dim);
  drawE5WaterWake(ctx, 16.0, 5.4, pal, opts.selected, opts.target);

  ctx.save();
  ctx.scale(opts.facing, 1);

  // 舰艏白色破浪与尾迹泡沫
  e5Seg(ctx, 13.8, 1.2, 18.4, -1.8, m.foam, 1.4);
  e5Seg(ctx, 13.8, 1.2, 17.6, 3.0, m.foam, 1.3);
  e5Seg(ctx, -14.6, 2.6, -18.2, 3.8, m.foam, 1.2);

  // 细长飞剪艏海军灰钢船体
  e5Poly(ctx, [
    [-15.6, -1.6], [11.0, -4.4], [17.8, -3.2], [14.2, 1.8], [-14.2, 3.4],
  ], m.navalMid, m.edge, 0.72);
  e5Poly(ctx, [
    [-15.2, -1.6], [-12.0, -3.8], [10.4, -5.2], [17.6, -3.4],
    [12.2, -1.2], [-14.0, 0.6],
  ], m.navalLit, m.edge, 0.58);
  e5Poly(ctx, [[-14.8, 0.6], [12.4, -1.4], [16.8, -3.0], [14.2, 1.6], [-14.2, 3.2]], m.navalShade, m.edge, 0.62);
  e5Poly(ctx, [[-14.2, 2.2], [14.6, 0.6], [14.2, 1.8], [-14.0, 3.4]], m.gunDark);
  e5Poly(ctx, [[-9.6, 0.2], [8.8, -1.0], [8.6, 0.4], [-9.4, 1.6]], pal.mid);
  e5Poly(ctx, [[-9.4, 0.3], [-1.0, -0.3], [-1.2, 1.0], [-9.2, 1.5]], pal.lit);

  // 尾甲板双联舰炮塔
  ctx.save();
  settle(ctx, -10, -3, (opts.idle?.sway ?? 0) * 0.08);
  e5Poly(ctx, [[-12.6, -1.6], [-11.8, -5.2], [-7.6, -5.4], [-7.0, -2.0]], m.navalLit, m.edge, 0.58);
  e5Seg(ctx, -11.8, -3.8, -16.8, -5.8, m.gunDark, 1.45);
  e5Seg(ctx, -11.4, -3.1, -16.4, -5.0, m.gunMid, 1.25);
  ctx.restore();

  // 舰舯甲板室与五联装鱼雷发射管
  e5Poly(ctx, [[-5.6, -2.4], [-5.2, -6.2], [0.8, -6.6], [1.2, -2.8]], m.navalMid, m.edge, 0.58);
  e5Seg(ctx, -4.4, -5.0, -0.4, -5.4, m.gunDark, 1.5);
  e5Seg(ctx, -4.2, -4.0, -0.2, -4.4, m.steelLit, 1.1);

  // 双倾角黑顶蒸汽烟囱 + 尾烟
  for (const [fx, fy, h] of [[-4.4, -6.0, 7.2], [0.2, -6.6, 8.2]] as const) {
    e5Poly(ctx, [[fx - 1.5, fy], [fx - 2.2, fy - h], [fx + 0.6, fy - h - 0.3], [fx + 1.3, fy - 0.3]], m.navalMid, m.edge, 0.58);
    e5Poly(ctx, [[fx - 1.4, fy], [fx - 2.1, fy - h], [fx - 0.7, fy - h - 0.1], [fx, fy - 0.1]], m.navalLit);
    e5Poly(ctx, [[fx - 2.2, fy - h], [fx + 0.6, fy - h - 0.3], [fx + 0.8, fy - h + 1.8], [fx - 2.0, fy - h + 2.0]], m.gunDark);
    e5Poly(ctx, [[fx - 1.9, fy - h + 2.2], [fx + 0.8, fy - h + 2.0], [fx + 0.9, fy - h + 3.2], [fx - 1.8, fy - h + 3.4]], pal.mid);
  }
  if (opts.idle || opts.march) steamCloud(ctx, opts, -2.4, -14.6, -1);
  else {
    ctx.fillStyle = 'rgba(232, 238, 242, 0.52)';
    ctx.beginPath();
    ctx.arc(-2.6, -15.6, 1.7, 0, Math.PI * 2);
    ctx.arc(-5.6, -16.8, 2.2, 0, Math.PI * 2);
    ctx.arc(-9.0, -17.4, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // 阶梯式舰桥 + 火控塔 + 雷达桅杆 + 海军战旗
  e5Poly(ctx, [[1.6, -3.2], [2.0, -10.8], [7.8, -11.2], [8.6, -3.6]], m.navalMid, m.edge, 0.62);
  e5Poly(ctx, [[1.8, -3.2], [2.2, -10.6], [5.2, -10.9], [4.8, -3.4]], m.navalLit);
  e5Poly(ctx, [[4.6, -9.8], [7.8, -10.0], [8.0, -8.4], [4.8, -8.2]], m.gunDark);
  e5Poly(ctx, [[3.0, -10.8], [3.4, -14.2], [6.6, -14.4], [7.0, -11.0]], m.navalLit, m.edge, 0.55);
  e5Seg(ctx, 4.4, -14.0, 3.6, -24.8, m.gunDark, 1.25);
  e5Seg(ctx, 5.8, -14.0, 4.0, -21.2, m.gunMid, 0.85);
  e5Seg(ctx, 1.4, -20.6, 6.2, -21.0, m.steelLit, 1.0);
  e5Seg(ctx, 2.2, -23.6, 5.2, -23.8, m.steelLit, 0.9);
  e5Poly(ctx, flutter(opts.idle, [[3.6, -24.2], [-3.2, -22.8], [-2.0, -21.2], [-3.4, -19.8], [3.6, -20.8]]), pal.mid, m.edge, 0.45);
  e5Poly(ctx, flutter(opts.idle, [[3.6, -24.0], [-0.4, -23.2], [-0.2, -20.4], [3.6, -21.0]]), pal.lit);

  ctx.save();
  trainGun(ctx, opts);
    // 前甲板主炮塔（双联高仰角主炮）
    e5Poly(ctx, [[8.6, -3.4], [9.2, -7.2], [13.4, -7.0], [13.8, -3.6]], m.navalLit, m.edge, 0.6);
    e5Poly(ctx, [[11.6, -7.0], [13.4, -7.0], [13.8, -3.6], [12.0, -3.6]], m.navalShade);
    e5Seg(ctx, 12.6, -5.8, 18.8, -8.6, m.edge, 2.1);
    e5Seg(ctx, 12.6, -5.8, 18.8, -8.6, m.gunMid, 1.2);
    e5Seg(ctx, 12.8, -4.9, 18.4, -7.4, m.gunDark, 1.2);
  ctx.restore();

  ctx.restore();
}

/* =========================================================================
   3. 自行火炮（mod_spg · 374 金 · 攻 49 · 甲 9 · 射程 5 · 移 3）
   ========================================================================= */
export function paintModSpg(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra5ModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  e5Shadow(ctx, 0.6, 2.0, 14.0, 5.2);

  // 远侧与近侧履带 + 5 负重轮
  e5Poly(ctx, [[-12.0, -4.8], [6.4, -8.2], [8.8, -5.8], [-10.0, -2.4]], m.gunDark, m.edge, 0.65);
  e5Poly(ctx, [
    [-12.6, -1.4], [9.6, -4.8], [12.8, -1.6], [10.6, 2.4],
    [-10.2, 4.6], [-13.4, 1.6],
  ], m.gunDark, m.edge, 0.72);
  e5Poly(ctx, [[-12.0, -0.8], [9.4, -4.0], [11.8, -1.6], [10.0, 1.4], [-9.8, 3.6], [-12.4, 1.2]], m.gunMid);
  for (let i = 0; i < 5; i++) {
    const t = i / 4;
    const wx = -9.6 + t * 18.8;
    const wy = 1.6 - t * 2.2;
    ctx.beginPath();
    ctx.arc(wx, wy, 1.75, 0, Math.PI * 2);
    ctx.fillStyle = m.oliveShade;
    ctx.fill();
    ctx.strokeStyle = m.gunDark;
    ctx.lineWidth = 0.7;
    ctx.stroke();
    wheelMark(ctx, wx, wy, 1.75, opts.march?.travel ?? 0);
  }
  tread(ctx, opts, -10, 3.1, 20, -2.3);

  // 前低后高履带底盘 + 行军炮管支架
  e5Poly(ctx, [[-12.8, -2.8], [-4.8, -8.0], [10.4, -7.2], [13.2, -3.0], [9.6, -1.4], [-11.0, 0.2]], m.oliveMid, m.edge, 0.72);
  e5Poly(ctx, [[-12.2, -3.0], [-4.8, -7.8], [10.0, -7.0], [7.2, -4.4], [-10.0, -2.4]], m.oliveLit);
  e5Seg(ctx, 8.2, -5.8, 10.2, -9.8, m.gunDark, 1.15);

  // 后置开放式装甲战斗室远侧壁 + 探头炮手
  e5Poly(ctx, [[-11.8, -5.6], [-10.2, -13.4], [1.8, -14.2], [3.6, -7.2]], m.oliveDark, m.edge, 0.65);
  ctx.save();
  ctx.translate(-5.8, -9.8);
  ctx.scale(0.76, 0.76);
  settle(ctx, 0, 0, (opts.idle?.sway ?? 0) * 0.07 - 0.34 * (opts.pose?.kick ?? 0));
  e5Poly(ctx, [[-2.0, -4.0], [2.0, -4.0], [2.2, 0.5], [-2.2, 0.5]], m.oliveMid, m.edge, 0.5);
  drawE5Head(ctx, pal, m, 0.2, -6.6);
  ctx.restore();

  ctx.save();
  trainGun(ctx, opts);
    // 高仰角（42°）150mm 重型榴弹炮管 + 下挂复进筒 + 制退器
    e5Seg(ctx, -2.2, -10.0, 15.8, -24.2, m.edge, 4.4);
    e5Seg(ctx, -2.2, -10.0, 15.8, -24.2, m.oliveMid, 3.1);
    e5Seg(ctx, -1.8, -10.7, 15.2, -24.6, m.oliveLit, 1.0);
    e5Seg(ctx, 0.4, -9.4, 9.6, -16.8, m.gunMid, 2.2);
    e5Poly(ctx, [[14.2, -24.6], [17.2, -27.0], [18.8, -24.8], [15.8, -22.4]], m.gunDark, m.edge, 0.58);
  ctx.restore();

  // 近侧战斗室护壁 + 阵营识别大条 + 车尾弹药箱
  e5Poly(ctx, [
    [-11.8, -2.4], [-10.4, -12.6], [2.6, -13.6], [5.4, -7.6],
    [3.8, -3.4], [-10.6, -1.2],
  ], m.oliveMid, m.edge, 0.74);
  e5Poly(ctx, [[-11.4, -2.6], [-10.2, -12.2], [-3.8, -12.8], [-4.6, -2.0]], m.oliveLit);
  e5Poly(ctx, [[-10.6, -8.8], [3.6, -9.8], [4.2, -7.2], [-10.8, -6.2]], pal.mid, m.edge, 0.46);
  e5Poly(ctx, [[-10.4, -8.7], [-3.4, -9.2], [-3.6, -6.8], [-10.6, -6.3]], pal.lit);
  e5Poly(ctx, [[-13.4, -2.6], [-10.8, -2.8], [-10.6, -6.2], [-13.2, -6.0]], m.khakiShade, m.edge, 0.48);
  e5Seg(ctx, -11.2, -6.2, -11.2, -9.4, m.brassLit, 1.25);

  ctx.restore();
}

/* =========================================================================
   4. 高射炮（mod_flak · 319 金 · 攻 53 · 射程 5 · 移 1）
   ========================================================================= */
export function paintModFlak(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra5ModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  e5Shadow(ctx, 0.4, 1.4, 13.4, 4.8);

  // 标志性十字展开重钢底盘（四支臂 + 驻地脚盘）
  const legs: ReadonlyArray<readonly [number, number]> = [
    [-12.8, 0.6],
    [12.8, -1.6],
    [-4.8, -5.2],
    [6.6, 5.2],
  ];
  if (opts.march) {
    ctx.save();
    ctx.scale(1 - 0.34 * opts.march.front.weight, 1 - 0.42 * opts.march.front.weight);
  }
  for (const [lx, ly] of legs) {
    e5Seg(ctx, 0, -0.4, lx, ly, m.edge, 3.6);
    e5Seg(ctx, 0, -0.4, lx, ly, m.oliveMid, 2.3);
    e5Seg(ctx, 0, -0.8, lx * 0.9, ly - 0.4, m.oliveLit, 0.75);
    e5Poly(ctx, [[lx - 1.8, ly + 0.4], [lx, ly - 0.8], [lx + 1.8, ly + 0.4], [lx, ly + 1.4]], m.gunDark, m.edge, 0.5);
  }
  if (opts.march) ctx.restore();

  // 中央圆形旋转基座
  ctx.beginPath();
  ctx.ellipse(0, -0.8, 5.6, 2.8, 0, 0, Math.PI * 2);
  ctx.fillStyle = m.oliveShade;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.72;
  ctx.stroke();
  e5Poly(ctx, [[-4.2, -1.2], [-3.4, -7.2], [3.4, -7.2], [4.2, -1.2]], m.oliveMid, m.edge, 0.68);
  e5Poly(ctx, [[-4.0, -1.4], [-3.2, -7.0], [0.2, -7.0], [0.0, -1.4]], m.oliveLit);

  // 侧坐高炮手
  ctx.save();
  ctx.translate(-5.8, -1.8);
  ctx.scale(0.84, 0.84);
  drawE5SoldierLegs(ctx, m, 0.7, true, opts.march?.back);
  reactRank(ctx, opts, true);
  breathe(ctx, opts.idle, true);
  settle(ctx, 0, -6, 0.19 * (opts.pose?.joints?.front.load ?? 0) - 0.21 * (opts.pose?.kick ?? 0));
  e5Poly(ctx, [[-2.2, -12.0], [2.2, -11.6], [2.2, -6.8], [-2.2, -7.0]], m.oliveMid, m.edge, 0.56);
  e5Poly(ctx, [[-2.1, -11.8], [2.1, -11.5], [1.9, -9.8], [-2.0, -10.0]], pal.mid);
  drawE5Head(ctx, pal, m, 0.8, -14.4);
  ctx.restore();

  if (opts.pose || opts.idle) {
    ctx.save();
    trainGun(ctx, opts);
  }
  // 双联大仰角指天高射炮管 + 喇叭口消焰器 + 黄铜弹夹
  e5Seg(ctx, -1.4, -7.6, 10.6, -28.0, m.edge, 3.0);
  e5Seg(ctx, -1.4, -7.6, 10.6, -28.0, m.gunMid, 1.8);
  e5Seg(ctx, 1.0, -6.8, 13.8, -27.2, m.edge, 3.4);
  e5Seg(ctx, 1.0, -6.8, 13.8, -27.2, m.oliveMid, 2.2);
  e5Seg(ctx, 1.2, -7.4, 13.2, -27.4, m.oliveLit, 0.75);
  e5Poly(ctx, [[9.6, -27.6], [11.6, -29.8], [12.4, -29.0], [10.6, -26.8]], m.gunDark, m.edge, 0.45);
  e5Poly(ctx, [[12.6, -26.8], [14.8, -29.2], [15.8, -28.2], [13.8, -26.0]], m.gunDark, m.edge, 0.48);
  e5Poly(ctx, [[-1.6, -12.0], [1.2, -13.6], [0.2, -15.4], [-2.6, -13.8]], m.brassLit, m.edge, 0.45);
  if (opts.pose || opts.idle) ctx.restore();

  // 倾斜炮盾 + 阵营色条 + 弹药箱
  e5Poly(ctx, [[0.6, -12.6], [6.8, -11.6], [7.8, -3.4], [1.2, -4.4]], m.oliveMid, m.edge, 0.68);
  e5Poly(ctx, [[0.8, -12.4], [3.8, -11.9], [4.4, -3.9], [1.4, -4.4]], m.oliveLit);
  e5Poly(ctx, [[1.0, -9.8], [7.0, -8.9], [7.4, -6.6], [1.2, -7.5]], pal.mid);
  e5Poly(ctx, [[1.1, -9.7], [4.0, -9.2], [4.2, -7.0], [1.3, -7.5]], pal.lit);
  e5Poly(ctx, [[6.8, 0.8], [11.0, 0.0], [11.4, 2.4], [7.2, 3.2]], m.oliveShade, m.edge, 0.5);

  ctx.restore();
}

/* =========================================================================
   5. 反坦克炮（mod_atgun · 286 金 · 攻 63 · 射程 5 · 移 1）
   ========================================================================= */
export function paintModAtGun(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra5ModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  e5Shadow(ctx, 1.0, 1.8, 12.6, 4.0);

  // 跪姿伏击炮手
  ctx.save();
  ctx.translate(-5.8, -0.4);
  ctx.scale(0.86, 0.86);
  drawE5SoldierLegs(ctx, m, 0.85, true, opts.march?.back);
  reactRank(ctx, opts, true);
  breathe(ctx, opts.idle, true);
  settle(ctx, 0, -6, 0.19 * (opts.pose?.joints?.front.load ?? 0) - 0.21 * (opts.pose?.kick ?? 0));
  e5Poly(ctx, [[-2.3, -12.2], [2.4, -11.8], [2.4, -7.0], [-2.3, -7.2]], m.oliveMid, m.edge, 0.58);
  e5Poly(ctx, [[-2.2, -12.0], [2.3, -11.7], [2.0, -10.0], [-2.1, -10.2]], pal.mid);
  drawE5Head(ctx, pal, m, 0.8, -14.4);
  ctx.restore();

  // 宽叉低矮开脚双大架 + 远侧轮
  e5Seg(ctx, 1.8, -2.0, -11.6, 0.0, m.edge, 2.7);
  e5Seg(ctx, 1.8, -2.0, -11.6, 0.0, m.oliveShade, 1.6);
  e5Seg(ctx, 1.8, -0.8, -8.8, 3.8, m.edge, 2.9);
  e5Seg(ctx, 1.8, -0.8, -8.8, 3.8, m.oliveMid, 1.7);
  ctx.beginPath();
  ctx.arc(0.4, -3.2, 3.6, 0, Math.PI * 2);
  ctx.fillStyle = m.gunDark;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.65;
  ctx.stroke();

  ctx.save();
  trainGun(ctx, opts);
    // 标志性「贴地水平超长平射高速穿甲炮管 + 多室制退器」
    e5Seg(ctx, -2.2, -5.6, 19.6, -7.2, m.edge, 3.4);
    e5Seg(ctx, -2.2, -5.6, 19.6, -7.2, m.oliveMid, 2.2);
    e5Seg(ctx, -1.6, -6.1, 18.8, -7.6, m.oliveLit, 0.75);
    e5Poly(ctx, [[18.0, -8.4], [21.6, -8.6], [21.6, -6.0], [18.0, -5.8]], m.gunDark, m.edge, 0.55);
    e5Seg(ctx, 19.8, -8.4, 19.8, -6.0, m.steelMid, 0.65);
  ctx.restore();

  // 低矮大倾角 PaK-40 防弹炮盾 + 阵营带
  e5Poly(ctx, [[0.8, -10.2], [7.2, -9.4], [9.4, -1.6], [2.4, -2.2]], m.oliveMid, m.edge, 0.72);
  e5Poly(ctx, [[1.0, -10.0], [4.6, -9.6], [6.2, -1.9], [2.6, -2.2]], m.oliveLit);
  e5Poly(ctx, [[1.5, -7.8], [7.8, -7.0], [8.4, -4.6], [2.0, -5.4]], pal.mid);
  e5Poly(ctx, [[1.6, -7.7], [4.8, -7.3], [5.2, -5.0], [2.1, -5.4]], pal.lit);

  // 近侧重型橡胶轮
  ctx.beginPath();
  ctx.arc(3.4, -0.2, 4.1, 0, Math.PI * 2);
  ctx.fillStyle = m.gunDark;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.78;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(3.4, -0.2, 2.3, 0, Math.PI * 2);
  ctx.fillStyle = m.oliveLit;
  ctx.fill();
  ctx.strokeStyle = m.gunDark;
  ctx.lineWidth = 0.65;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(3.4, -0.2, 0.85, 0, Math.PI * 2);
  ctx.fillStyle = m.steelLit;
  ctx.fill();
  wheelMark(ctx, 3.4, -0.2, 4.1, opts.march?.travel ?? 0);

  if (!opts.march) {
    // 炮尾旁两枚修长尖头穿甲弹
    e5Poly(ctx, [[-3.8, 2.6], [0.8, 2.2], [2.2, 2.8], [0.8, 3.4], [-3.8, 3.4]], m.brassLit, m.edge, 0.45);
    e5Poly(ctx, [[-2.6, 3.8], [2.0, 3.4], [3.4, 4.0], [2.0, 4.6], [-2.6, 4.6]], m.brassLit, m.edge, 0.45);
  }

  ctx.restore();
}

/* =========================================================================
   6. 重型迫击炮（mod_heavy_mortar · 286 金 · 攻 44 · 射程 5 · 移 2）
   ========================================================================= */
export function paintModHeavyMortar(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra5ModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  e5Shadow(ctx, 0.6, 1.8, 12.2, 4.4);

  // 后左跪姿装填手（托举尾翼迫击炮弹）
  ctx.save();
  ctx.translate(-6.8, -0.6);
  ctx.scale(0.88, 0.88);
  drawE5SoldierLegs(ctx, m, 0.8, true, opts.march?.back);
  reactRank(ctx, opts, true);
  breathe(ctx, opts.idle, true);
  settle(ctx, 0, -6, 0.19 * (opts.pose?.joints?.front.load ?? 0) - 0.21 * (opts.pose?.kick ?? 0));
  e5Poly(ctx, [[-2.3, -12.4], [2.4, -12.0], [2.4, -7.0], [-2.3, -7.2]], m.oliveMid, m.edge, 0.58);
  e5Poly(ctx, [[-2.2, -12.2], [2.3, -11.9], [2.1, -10.2], [-2.1, -10.4]], pal.mid);
  drawE5Head(ctx, pal, m, 0.7, -14.8);
  ctx.save();
  settle(ctx, 2, -11, -0.73 * (opts.pose?.joints?.front.load ?? 0));
    e5Poly(ctx, [[1.4, -10.8], [5.4, -12.2], [6.4, -11.2], [2.4, -9.8]], m.oliveLit, m.edge, 0.45);
    e5Poly(ctx, [[4.6, -13.4], [7.6, -14.8], [8.2, -13.6], [5.2, -12.2]], m.dozerLit, m.edge, 0.45);
  ctx.restore();
  ctx.restore();

  // 超大圆形加强筋钢座板
  ctx.beginPath();
  ctx.ellipse(-1.2, 2.0, 6.2, 2.7, 0.08, 0, Math.PI * 2);
  ctx.fillStyle = m.gunMid;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.75;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(-1.2, 1.6, 4.6, 1.8, 0.08, 0, Math.PI * 2);
  ctx.fillStyle = m.oliveShade;
  ctx.fill();

  // 远侧牵引车轮 + 重型两脚支架
  ctx.beginPath();
  ctx.arc(3.8, -1.6, 3.0, 0, Math.PI * 2);
  ctx.fillStyle = m.gunDark;
  ctx.fill();
  e5Seg(ctx, 5.2, -12.4, 2.6, 1.8, m.edge, 2.5);
  e5Seg(ctx, 5.2, -12.4, 2.6, 1.8, m.oliveMid, 1.4);
  e5Seg(ctx, 5.2, -12.4, 8.2, 1.2, m.edge, 2.5);
  e5Seg(ctx, 5.2, -12.4, 8.2, 1.2, m.oliveLit, 1.4);
  e5Poly(ctx, [[3.2, -9.4], [7.6, -9.4], [7.8, -7.2], [3.0, -7.2]], pal.mid, m.edge, 0.48);

  ctx.save();
  trainGun(ctx, opts);
    // 粗壮 120mm 重型迫击炮筒 + 液压避震筒 + 炮口缓冲环
    e5Seg(ctx, -1.2, 1.2, 9.8, -19.8, m.edge, 5.2);
    e5Seg(ctx, -1.2, 1.2, 9.8, -19.8, m.oliveMid, 3.8);
    e5Seg(ctx, -0.6, 0.4, 9.2, -20.2, m.oliveLit, 1.2);
    e5Seg(ctx, 3.4, -10.0, 7.6, -17.6, m.steelMid, 1.6);
    e5Poly(ctx, [[8.0, -19.4], [11.2, -21.0], [12.0, -19.4], [8.8, -17.8]], m.gunDark, m.edge, 0.55);
  ctx.restore();

  // 近侧橡胶牵引轮 + 弹药箱与重迫击炮弹
  ctx.beginPath();
  ctx.arc(6.2, 0.6, 3.3, 0, Math.PI * 2);
  ctx.fillStyle = m.gunDark;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.72;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(6.2, 0.6, 1.7, 0, Math.PI * 2);
  ctx.fillStyle = m.oliveLit;
  ctx.fill();
  wheelMark(ctx, 6.2, 0.6, 3.3, opts.march?.travel ?? 0);

  if (!opts.march) {
    e5Poly(ctx, [[9.6, 1.2], [13.6, 0.4], [13.8, 2.8], [9.8, 3.6]], m.oliveShade, m.edge, 0.5);
    e5Poly(ctx, [[10.2, 0.8], [10.4, -2.6], [11.0, -4.0], [11.6, -2.6], [11.8, 0.8]], m.dozerLit, m.edge, 0.45);
    e5Poly(ctx, [[12.0, 0.6], [12.2, -2.4], [12.8, -3.8], [13.4, -2.4], [13.6, 0.6]], m.brassLit, m.edge, 0.45);
  }

  ctx.restore();
}
