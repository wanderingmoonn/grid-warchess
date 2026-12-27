import { settle, flutter } from './idle.ts';
import { hasGroundProjection } from './combat-reaction.ts';
/**
 * 时代军备（`era-arms`）· 时代 2（铁器 / 中世纪）前半部分（7 个大型/器械/骑兵/水面单位）：
 * 投石机、战象、攻城塔、齿轮帆船、骑射手、弩炮、战车堡。
 *
 * 严格独立于原版 `angled-units-era2.ts`，共享同源冷铁锻钢 + 黄砂岩石砌 + 暖赤陶瓦顶色板。
 */

import { hand, hinge } from './combat-joints.ts';
import { trebuchetSling, drawPort } from './combat-iron.ts';
import { drawQuadrupedLeg, quadrupedGait } from './combat-fantasy.ts';
import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';

export interface IronModMat {
  edge: string;
  steelLit: string;
  steelMid: string;
  steelShade: string;
  ironDark: string;
  bronzeLit: string;
  bronzeMid: string;
  bronzeShade: string;
  clothLit: string;
  clothMid: string;
  clothShade: string;
  leatherLit: string;
  leatherMid: string;
  leatherDark: string;
  skinLit: string;
  skinShade: string;
  woodLit: string;
  woodMid: string;
  woodDark: string;
  sandTop: string;
  sandLit: string;
  sandMid: string;
  sandShade: string;
  tileLit: string;
  tileMid: string;
  tileShade: string;
  horseLit: string;
  horseMid: string;
  horseShade: string;
}

export function getIronModMat(dim: boolean): IronModMat {
  return {
    edge: dim ? 'rgba(40, 38, 35, 0.64)' : 'rgba(32, 28, 24, 0.76)',
    steelLit: dim ? '#bfc4c8' : '#dde4ea',
    steelMid: dim ? '#969ca1' : '#a0adb8',
    steelShade: dim ? '#696e73' : '#63707b',
    ironDark: dim ? '#484c50' : '#39424b',
    bronzeLit: dim ? '#c7bfa8' : '#e0c078',
    bronzeMid: dim ? '#a69d88' : '#bd964c',
    bronzeShade: dim ? '#7a7363' : '#85652c',
    clothLit: dim ? '#c7c2b7' : '#e0d8c6',
    clothMid: dim ? '#a8a296' : '#c0b59e',
    clothShade: dim ? '#807b72' : '#8c806a',
    leatherLit: dim ? '#8c867c' : '#8d6440',
    leatherMid: dim ? '#6e685f' : '#66462b',
    leatherDark: dim ? '#4c4842' : '#3f2a18',
    skinLit: dim ? '#c9bfb2' : '#e6be96',
    skinShade: dim ? '#a3998d' : '#bc8f66',
    woodLit: dim ? '#9c9487' : '#ae8452',
    woodMid: dim ? '#7d7569' : '#845f38',
    woodDark: dim ? '#585249' : '#53381f',
    sandTop: dim ? '#c2bcaf' : '#d8c8a7',
    sandLit: dim ? '#afa99d' : '#c0ab84',
    sandMid: dim ? '#969085' : '#a4906b',
    sandShade: dim ? '#767168' : '#7d6c4d',
    tileLit: dim ? '#a69689' : '#c87d45',
    tileMid: dim ? '#8d7f73' : '#a46030',
    tileShade: dim ? '#6b6058' : '#78431e',
    horseLit: dim ? '#9c948b' : '#8f5e39',
    horseMid: dim ? '#7d766e' : '#6e4426',
    horseShade: dim ? '#59544e' : '#482b16',
  };
}

export function ipoly(
  ctx: CanvasRenderingContext2D,
  pts: ReadonlyArray<readonly [number, number]>,
  fill: string,
  stroke?: string,
  lw = 0.58,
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

export function iseg(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  stroke: string,
  lw: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.stroke();
}

export function ishadow(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, alpha = 0.34): void {
  if (hasGroundProjection(ctx)) return;
  ctx.fillStyle = `rgba(26, 22, 16, ${alpha})`;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0.1, 0, Math.PI * 2);
  ctx.fill();
}

export function drawIronWheel(ctx: CanvasRenderingContext2D, m: IronModMat, cx: number, cy: number, r: number, angle = 0): void {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = m.woodDark;
  ctx.fill();
  ctx.strokeStyle = m.steelShade;
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.55;
  ctx.stroke();
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 4 + angle;
    iseg(ctx, cx - Math.cos(a) * (r - 0.8), cy - Math.sin(a) * (r - 0.8), cx + Math.cos(a) * (r - 0.8), cy + Math.sin(a) * (r - 0.8), m.woodLit, 0.72);
  }
  ctx.beginPath();
  ctx.arc(cx, cy, 1.3, 0, Math.PI * 2);
  ctx.fillStyle = m.steelLit;
  ctx.fill();
}

/* =========================================================================
   2-1. 投石机（med_trebuchet · 128 金 · 射程 5 / 攻城大师）
   大三角木架 + 悬吊石料配重箱 + 斜指高空的长投石臂 + 后拖投石索与石弹
   ========================================================================= */
export function paintIronTrebuchet(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getIronModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);
  const motion = opts.pose?.joints;
  const j = motion?.front;

  ishadow(ctx, 1.0, 1.8, 14.2, 4.4);

  // 远侧木底座与 A 形支架
  ipoly(ctx, [[-12.6, -2.4], [11.2, -2.4], [11.6, -0.4], [-12.2, -0.4]], m.woodDark, m.edge, 0.55);
  iseg(ctx, -9.2, -2.2, 0.4, -18.2, m.woodDark, 2.2);
  iseg(ctx, 8.6, -2.2, 0.4, -18.2, m.woodDark, 2.2);

  const sling = j && trebuchetSling(j.strike, j.load, j.kick);
  const stoneX = sling?.stone[0] ?? -10.4;
  const stoneY = sling?.stone[1] ?? -4.8;
  // 投石索（从长臂尖端回荡至底部石弹槽）
  ctx.beginPath();
  ctx.moveTo(sling?.x ?? -13.8, sling?.y ?? -28.6);
  if (sling && j) {
    const fall = j.empty ? j.follow : 0;
    const endX = stoneX + (sling.x - stoneX + 3) * fall;
    const endY = stoneY + (sling.y - stoneY + 16) * fall;
    ctx.quadraticCurveTo((sling.x + endX) / 2 - 5.7 * (1 - j.strike),
      (sling.y + endY) / 2 + 0.5 + 3 * fall, endX, endY);
  } else ctx.quadraticCurveTo(-17.8 + 1.6 * (opts.idle?.sway ?? 0), -16.2, -10.8, -5.2);
  ctx.strokeStyle = m.leatherDark;
  ctx.lineWidth = 0.95;
  ctx.stroke();
  // 石弹
  if (!j?.empty) {
    ctx.beginPath();
    ctx.arc(stoneX, stoneY, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = m.sandMid;
    ctx.fill();
    ctx.strokeStyle = m.edge;
    ctx.lineWidth = 0.5;
    ctx.stroke();
  }

  if (sling) hinge(ctx, 1.2, -17.4, sling.angle, 0, 0);
  // 长投石臂（穿过大轴斜指左上高空，末端带铁钩）
  iseg(ctx, 7.6, -13.2, -14.0, -28.8, m.edge, 3.0);
  iseg(ctx, 7.6, -13.2, -14.0, -28.8, m.woodLit, 1.85);
  iseg(ctx, -12.6, -27.8, -14.8, -29.4, m.steelLit, 1.2);

  if (sling) hinge(ctx, 7.2, -13.2, -sling.angle, 0, 0);
  // 悬吊配重箱（铁箍木箱装满石块，核心识别特征！）
  iseg(ctx, 7.2, -13.2, 7.2, -9.6, m.ironDark, 1.5);
  ipoly(ctx, [[3.6, -10.4], [10.8, -10.4], [11.6, -3.4], [2.8, -3.4]], m.woodMid, m.edge, 0.65);
  ipoly(ctx, [[3.8, -10.2], [7.2, -10.2], [7.2, -3.6], [3.1, -3.6]], m.woodLit);
  // 配重箱铁箍与顶部露石
  ipoly(ctx, [[3.2, -7.4], [11.2, -7.4], [11.3, -6.2], [3.1, -6.2]], m.steelShade, m.edge, 0.42);
  ipoly(ctx, [[4.4, -10.4], [6.8, -12.2], [9.8, -10.4]], m.sandLit, m.edge, 0.44);
  if (sling) ctx.restore();
  if (sling) ctx.restore();

  // 近侧重型底座、滑橇与 A 形支架
  ipoly(ctx, [[-12.2, -0.4], [12.0, -0.4], [12.4, 2.0], [-12.6, 2.0]], m.woodMid, m.edge, 0.65);
  ipoly(ctx, [[-12.0, -0.2], [11.8, -0.2], [11.8, 0.8], [-12.0, 0.8]], m.woodLit);
  iseg(ctx, -8.8, 0.4, 1.2, -17.6, m.edge, 3.1);
  iseg(ctx, -8.8, 0.4, 1.2, -17.6, m.woodLit, 1.9);
  iseg(ctx, 9.2, 0.4, 1.2, -17.6, m.edge, 3.1);
  iseg(ctx, 9.2, 0.4, 1.2, -17.6, m.woodMid, 1.9);
  // 中轴铁毂与支架阵营旗
  ctx.beginPath();
  ctx.arc(1.2, -17.4, 1.9, 0, Math.PI * 2);
  ctx.fillStyle = m.steelMid;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.55;
  ctx.stroke();
  ipoly(ctx, flutter(opts.idle, [[-3.8, -8.6], [4.6, -8.6], [4.0, -2.4], [0.4, -4.2], [-3.4, -2.4]], true), pal.mid, m.edge, 0.45);
  ipoly(ctx, flutter(opts.idle, [[-3.5, -8.4], [0.4, -8.4], [0.4, -4.0], [-3.2, -2.7]], true), pal.lit);

  ctx.restore();
}

/* =========================================================================
   2-2. 战象（anc_elephant · 75 金 · 4甲 / 30攻 · 铁器时代巨兽）
   厚重灰岩巨象 + 象耳弯牙扬鼻 + 阵营华丽战毯 + 背上木铜象轿与战兵象夫
   ========================================================================= */
export function paintIronElephant(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getIronModMat(opts.dim);
  const eleLit = opts.dim ? '#9fa3a6' : '#8c949c';
  const eleMid = opts.dim ? '#7e8285' : '#6b737b';
  const eleDark = opts.dim ? '#595c5e' : '#4a5159';
  ctx.save();
  ctx.scale(opts.facing, 1);
  const motion = opts.pose?.joints;
  const j = motion?.front;

  ishadow(ctx, 0.8, 1.8, 13.8, 4.8, 0.38);

  // 象腿轮流承重，负重的肩胛和象轿只做很小的起伏。
  const step = (phase: number) => motion ? Math.sin(motion.stride * Math.PI * 2 - phase) * motion.pulse : 0;
  // 远侧前后巨柱象腿
  if (j) hinge(ctx, -7.5, -7.8, 0.32 * step(0), 0, -1.5 * Math.max(0, step(0 + 1.57)));
  ipoly(ctx, [[-9.6, -7.8], [-5.4, -7.8], [-6.2, -0.2], [-10.2, -0.2]], eleDark, m.edge, 0.58);
  if (j) ctx.restore();
  if (j) hinge(ctx, 5.6, -7.8, 0.32 * step(1.55), 0, -1.5 * Math.max(0, step(1.55 + 1.57)));
  ipoly(ctx, [[3.6, -7.8], [7.8, -7.8], [8.8, -0.4], [4.4, -0.2]], eleDark, m.edge, 0.58);
  if (j) ctx.restore();

  // 细小象尾
  iseg(ctx, -11.4, -12.6, -14.2, -7.4, eleDark, 1.3);

  // 庞大拱背象躯
  ipoly(ctx, [
    [-11.8, -14.2], [-6.4, -18.8], [3.6, -18.6], [9.8, -15.4],
    [10.2, -7.2], [-10.6, -7.2], [-12.0, -10.8],
  ], eleMid, m.edge, 0.72);
  ipoly(ctx, [[-11.2, -13.8], [-6.2, -18.2], [3.4, -18.0], [8.4, -15.2], [6.6, -11.8], [-10.6, -11.6]], eleLit);

  // 华丽垂地阵营战毯（鎏金滚边）
  ipoly(ctx, [[-8.6, -18.4], [5.8, -18.2], [6.6, -9.2], [2.4, -10.4], [-2.0, -9.0], [-6.4, -10.4], [-9.4, -9.4]], pal.mid, m.bronzeLit, 0.62);
  ipoly(ctx, [[-8.2, -18.1], [-1.0, -18.0], [-1.4, -9.3], [-8.8, -9.6]], pal.lit);

  // 近侧粗壮象腿与白趾甲
  if (j) hinge(ctx, -5.5, -7.8, 0.32 * step(3.14), 0, -1.5 * Math.max(0, step(3.14 + 1.57)));
  ipoly(ctx, [[-7.6, -8.2], [-3.2, -8.2], [-3.8, 1.4], [-8.2, 1.4]], eleLit, m.edge, 0.6);
  if (j) ctx.restore();
  if (j) hinge(ctx, 7.2, -7.8, 0.32 * step(4.69), 0, -1.5 * Math.max(0, step(4.69 + 1.57)));
  ipoly(ctx, [[5.0, -8.4], [9.4, -8.4], [10.4, 1.2], [5.8, 1.4]], eleLit, m.edge, 0.6);
  if (j) ctx.restore();
  for (const fx of [-7.4, -5.6, 6.6, 8.4]) {
    if (j) hinge(ctx, fx < 0 ? -5.5 : 7.2, -7.8, 0.32 * step(fx < 0 ? 3.14 : 4.69), 0, -1.5 * Math.max(0, step(fx < 0 ? 4.71 : 6.26)));
    ipoly(ctx, [[fx, 0.4], [fx + 1.4, 0.4], [fx + 1.4, 1.5], [fx, 1.5]], m.clothLit);
    if (j) ctx.restore();
  }

  if (j) hinge(ctx, -2, -18, 0.12 * j.lean, 0, 0.6 * step(0));
  // 背上木铜象轿（Howdah）与站立其中的象兵
  ipoly(ctx, [[-6.8, -24.2], [3.6, -24.2], [4.2, -18.0], [-7.4, -18.0]], m.woodMid, m.edge, 0.62);
  ipoly(ctx, [[-6.4, -24.0], [-1.4, -24.0], [-1.6, -18.2], [-7.0, -18.2]], m.woodLit);
  ipoly(ctx, [[-7.2, -24.6], [4.0, -24.6], [4.0, -23.4], [-7.2, -23.4]], m.bronzeLit, m.edge, 0.45);
  // 轿中战兵上半身与长矛
  ipoly(ctx, [[-3.4, -27.4], [-0.4, -27.4], [-0.2, -24.2], [-3.6, -24.2]], pal.lit, m.edge, 0.44);
  ctx.beginPath();
  ctx.arc(-1.8, -28.6, 1.5, 0, Math.PI * 2);
  ctx.fillStyle = m.steelLit;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.42;
  ctx.stroke();
  if (j) iseg(ctx, -1, -25, 1 + j.strike - j.load, -25 - 0.6 * j.load, m.steelMid, 1.4);
  if (j) hand(ctx, j, 1, -25, 1.28, 0.26, 1);
  iseg(ctx, 0.6, -24.2, 2.2, -32.4, m.woodLit, 1.0);
  ipoly(ctx, [[1.6, -32.2], [2.4, -34.8], [3.0, -32.0]], m.steelLit, m.edge, 0.35);
  if (j) ctx.restore();
  if (j) ctx.restore();

  if (j) hinge(ctx, 8, -14, 0.24 * j.load - 0.2 * j.strike, 1.25 * j.strike, 0.7 * step(0));
  // 威猛象头 + 青铜额甲 + 大象耳 + 高卷长鼻 + 双弯象牙！
  ipoly(ctx, [[7.6, -17.8], [13.4, -17.6], [15.4, -13.0], [13.2, -8.8], [8.6, -9.4]], eleLit, m.edge, 0.62);
  // 象额青铜护甲
  ipoly(ctx, [[10.6, -17.6], [13.8, -17.2], [15.2, -13.2], [12.4, -13.4]], m.bronzeMid, m.edge, 0.48);
  // 宽大象耳
  if (opts.idle) { ctx.save(); settle(ctx, 10, -16, opts.idle.wind * 0.16); }
  ipoly(ctx, [[6.4, -16.8], [10.4, -16.4], [10.0, -10.4], [5.8, -11.4]], eleMid, m.edge, 0.52);
  if (opts.idle) ctx.restore();
  if (opts.idle) { ctx.save(); settle(ctx, 14, -12.6, opts.idle.sway * 0.22); }
  if (j) hinge(ctx, 14, -12.6, -0.75 * j.strike + 0.34 * j.load, 0, 0);
  // 高扬弯曲象鼻
  ctx.beginPath();
  ctx.moveTo(14.0, -12.6);
  ctx.quadraticCurveTo(18.6, -11.4, 18.8, -6.4);
  ctx.quadraticCurveTo(18.6, -3.4, 21.2, -5.2);
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.strokeStyle = eleLit;
  ctx.lineWidth = 2.0;
  ctx.stroke();
  if (j) ctx.restore();
  if (opts.idle) ctx.restore();
  // 锋利上弯象牙
  ctx.beginPath();
  ctx.moveTo(13.2, -10.2);
  ctx.quadraticCurveTo(17.8, -9.4, 20.4, -12.6);
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 2.0;
  ctx.stroke();
  ctx.strokeStyle = '#f8f2dc';
  ctx.lineWidth = 1.15;
  ctx.stroke();
  // 象眼
  ctx.fillStyle = m.edge;
  ctx.fillRect(11.6, -14.8, 1.0, 0.8);

  if (j) ctx.restore();
  ctx.restore();
}

/* =========================================================================
   2-3. 攻城塔（med_siegetower · 100 金 · 7甲 · 攻城大师）
   显著高耸于建筑的三层带轮木塔 + 防火湿兽皮护板 + 顶部前倾铁链吊桥 + 阵营长旗
   ========================================================================= */
export function paintIronSiegeTower(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getIronModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);
  const motion = opts.pose?.joints;
  const j = motion?.front;

  ishadow(ctx, 1.8, 1.8, 13.0, 4.4);

  // 底部四轮重型底座
  drawIronWheel(ctx, m, -7.8, -3.2, 3.8, (motion?.travel ?? 0) / 4);
  drawIronWheel(ctx, m, 6.2, -3.2, 3.8, (motion?.travel ?? 0) / 4);
  ipoly(ctx, [[-10.4, -6.2], [9.4, -6.2], [9.8, -3.8], [-10.8, -3.8]], m.woodDark, m.edge, 0.65);

  // 高耸三层收分木塔身（塔顶达 y = -33.5，视觉压迫感拉满！）
  // 侧面厚度（右暗面）
  ipoly(ctx, [[5.4, -32.6], [8.6, -31.2], [9.2, -5.6], [5.8, -5.6]], m.woodDark, m.edge, 0.62);
  // 正面收分塔壁
  ipoly(ctx, [[-8.6, -5.6], [-7.2, -32.6], [5.6, -32.6], [6.0, -5.6]], m.woodMid, m.edge, 0.68);
  ipoly(ctx, [[-8.2, -5.8], [-6.9, -32.2], [-0.4, -32.2], [-0.6, -5.8]], m.woodLit);

  // 三层水平木梁与防火湿皮护板
  for (const ly of [-14.2, -23.0]) {
    ipoly(ctx, [[-8.4, ly - 0.9], [6.2, ly - 0.9], [6.2, ly + 0.9], [-8.4, ly + 0.9]], m.woodDark, m.edge, 0.46);
  }
  // 射孔
  for (const wy of [-27.8, -18.8, -10.2]) {
    ipoly(ctx, [[-4.4, wy - 1.6], [-2.8, wy - 1.6], [-2.8, wy + 1.2], [-4.4, wy + 1.2]], '#1d1712');
    ipoly(ctx, [[1.4, wy - 1.6], [3.0, wy - 1.6], [3.0, wy + 1.2], [1.4, wy + 1.2]], '#1d1712');
  }

  // 顶部垛口护栏
  for (const mx of [-7.4, -3.0, 1.4, 5.2]) {
    ipoly(ctx, [[mx, -32.6], [mx, -35.6], [mx + 2.6, -35.6], [mx + 2.6, -32.6]], m.woodLit, m.edge, 0.48);
  }

  const ramp = j ? -0.56 * j.strike - 1.49 * j.load : 0;
  // 标志性顶部前倾吊桥（悬于铁链，随时搭上城头！）
  if (j) hinge(ctx, 6, -31, ramp, 0, 0);
  ipoly(ctx, [[6.0, -32.2], [14.8, -24.8], [13.6, -23.0], [5.8, -29.6]], m.woodLit, m.edge, 0.6);
  iseg(ctx, 6 - 0.2 * Math.cos(ramp) - 4.2 * Math.sin(ramp), -31 + 0.2 * Math.sin(ramp) - 4.2 * Math.cos(ramp), 13.8, -25.4, m.steelMid, 1.0);
  // 吊桥铁抓钩
  iseg(ctx, 14.4, -24.2, 15.8, -22.2, m.ironDark, 1.1);
  if (j) ctx.restore();

  if (j) hinge(ctx, 0, -24, 0.07 * j.load - 0.16 * j.strike, 0, 0);
  // 塔身正面阵营大垂旗
  ipoly(ctx, flutter(opts.idle, [[-3.8, -22.2], [2.4, -22.2], [2.4, -10.2], [-0.7, -12.4], [-3.8, -10.2]], true), pal.mid, m.edge, 0.48);
  ipoly(ctx, flutter(opts.idle, [[-3.5, -22.0], [-0.7, -22.0], [-0.7, -12.2], [-3.5, -10.5]], true), pal.lit);

  if (j) ctx.restore();
  // 近侧双大木轮
  drawIronWheel(ctx, m, -6.2, -2.4, 4.2, (motion?.travel ?? 0) / 4);
  drawIronWheel(ctx, m, 6.8, -2.4, 4.2, (motion?.travel ?? 0) / 4);

  ctx.restore();
}

/* =========================================================================
   2-4. 齿轮帆船（med_cog · 98 金 · 水面单位 · 单桅方帆 + 高尾楼 + 侧桨）
   ========================================================================= */
export function paintIronCog(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getIronModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);
  const motion = opts.pose?.joints;
  const j = motion?.front;

  // 水面双层涟漪（水面单位专用，与格心对齐）
  ctx.beginPath();
  ctx.ellipse(0, 1.8, 17.0, 5.4, 0, 0, Math.PI * 2);
  ctx.strokeStyle = opts.selected ? '#1f6c96' : opts.target ? '#c4322b' : 'rgba(240, 248, 252, 0.60)';
  ctx.lineWidth = opts.selected || opts.target ? 1.8 : 1.0;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, 1.5, 14.2, 4.4, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(20, 44, 58, 0.34)';
  ctx.fill();
  ctx.strokeStyle = pal.ring;
  ctx.lineWidth = 0.9;
  ctx.stroke();

  // 中央粗桅杆 + 顶部瞭望斗
  iseg(ctx, 0.4, -6.0, 0.4, -31.8, m.edge, 2.4);
  iseg(ctx, 0.4, -6.0, 0.4, -31.8, m.woodLit, 1.35);
  ipoly(ctx, [[-2.0, -29.2], [2.8, -29.2], [2.2, -26.4], [-1.4, -26.4]], m.woodDark, m.edge, 0.45);
  if (motion) hinge(ctx, -2, -29, 0.16 * motion.wave, 0, 0);
  // 桅顶长三角阵营风旗
  ipoly(ctx, [[0.8, -32.2], [-7.4, -31.0], [-5.2, -29.6], [0.8, -29.8]], pal.lit, m.edge, 0.4);

  if (motion) ctx.restore();
  // 鼓风大方帆（中世纪 Cog 灵魂剪影！）
  iseg(ctx, -8.2, -24.6, 8.8, -25.4, m.woodDark, 1.6);
  ctx.beginPath();
  ctx.moveTo(-7.8, -24.4);
  ctx.lineTo(8.2, -25.2);
  ctx.quadraticCurveTo(11.4 + 3.4 * (j?.pull ?? 0), -17.4, 8.0, -10.8);
  ctx.lineTo(-7.4, -10.4);
  ctx.quadraticCurveTo(-5.0 + 1.8 * (j?.pull ?? 0), -17.4, -7.8, -24.4);
  ctx.closePath();
  ctx.fillStyle = m.clothLit;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.58;
  ctx.stroke();
  // 帆面阵营十字徽章
  ipoly(ctx, [[-6.8, -18.8], [9.0, -19.2], [9.2, -16.2], [-6.6, -15.8]], pal.mid);
  ipoly(ctx, [[-0.2, -24.6], [2.6, -24.8], [2.8, -10.6], [0.0, -10.5]], pal.mid);
  ipoly(ctx, [[0.0, -24.4], [1.4, -24.5], [1.6, -10.7], [0.2, -10.6]], pal.lit);

  // 圆腹高舷 Cog 船体 + 高耸船尾楼（Sterncastle）与船首楼（Forecastle）
  ipoly(ctx, [[-14.2, -12.8], [-7.2, -12.8], [-6.4, -8.4], [7.2, -8.4], [8.4, -11.6], [14.2, -11.6], [12.4, 0.6], [-11.8, 0.6]], m.woodMid, m.edge, 0.72);
  ipoly(ctx, [[-13.8, -12.4], [-7.4, -12.4], [-6.6, -8.2], [0.4, -8.2], [0.0, 0.2], [-11.4, 0.2]], m.woodLit);
  // 船舷阵营彩带与船板木缝
  ipoly(ctx, [[-13.2, -6.2], [13.2, -6.2], [12.8, -4.0], [-12.8, -4.0]], pal.mid);
  iseg(ctx, -12.2, -2.0, 12.6, -2.0, m.woodDark, 0.45);
  // 尾楼与首楼垛口
  for (const cx of [-13.6, -10.8, -8.0, 9.2, 11.8]) {
    ipoly(ctx, [[cx, -12.8], [cx, -14.8], [cx + 2.0, -14.8], [cx + 2.0, -12.8]], m.woodLit, m.edge, 0.42);
  }
  // 四根侧桨与船尾舵桨
  for (let i = 0; i < 4; i++) {
    const ox = -5.6 + i * 3.8;
    if (motion) hinge(ctx, ox, -3.4, motion.wave * 0.48, 0, 0);
    iseg(ctx, ox, -3.4, ox - 3.0, 3.2, m.edge, 1.5);
    iseg(ctx, ox, -3.4, ox - 3.0, 3.2, m.woodLit, 0.85);
    if (motion) ctx.restore();
  }
  iseg(ctx, -12.4, -4.2, -16.2, 2.8, m.woodDark, 1.4);
  drawPort(ctx, j, 8, -10.4, 1);

  ctx.restore();
}

/* =========================================================================
   2-7. 骑射手（med_horsearcher · 125 金 · 射程 3 / 移速 5 / 先攻）
   疾驰战马 + 铁锥盔游牧/铁器骑手回身满弓射击
   ========================================================================= */
export function paintIronHorseArcher(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getIronModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);
  const motion = opts.pose?.joints;
  const j = motion?.front;
  const collapsing = (motion?.collapse ?? 0) > 0.01;
  const q = quadrupedGait(opts, { style: 'horse', hipX: [-7.0, -5.4, 5.1, 6.0], hipY: -5.8, groundY: [-0.55, 0.9], reach: 1.0 });
  const useQuad = q.active && !collapsing;

  ishadow(ctx, 1.0 + (useQuad ? q.surgeX * 0.4 : 0), 1.2, 11.6 * (useQuad ? q.shadowScale : 1), 3.8 * (useQuad ? q.shadowScale : 1), 0.34);

  const beginBody = () => {
    ctx.save();
    if (useQuad) {
      ctx.translate(q.surgeX, q.bob);
      ctx.translate(0, -9.0);
      ctx.rotate(q.pitch);
      ctx.translate(0, 9.0);
    }
  };

  const gait = (phase: number) => motion ? motion.pulse * Math.sin(phase - 2 * Math.PI * motion.stride) : 0;

  // 飘扬马尾
  beginBody();
  if (useQuad) {
    ctx.save();
    settle(ctx, -9.4, -10.2, q.tailSwing);
    ipoly(ctx, [[-9.4, -10.8], [-14.2, -9.2], [-14.8, -5.6], [-11.8, -6.8], [-9.8, -9.0]], m.horseShade, m.edge, 0.46);
    ctx.restore();
  } else {
    if (motion) hinge(ctx, -8.8, -10, 0.32 * motion.swing, 0, 0);
    ipoly(ctx, [[-9.4, -10.8], [-14.2, -9.2], [-14.8, -5.6], [-11.8, -6.8], [-9.8, -9.0]], m.horseShade, m.edge, 0.46);
    if (motion) ctx.restore();
  }
  ctx.restore();

  // 远侧前后飞驰马腿
  if (useQuad) {
    drawQuadrupedLeg(ctx, q.legs[0], m.edge, m.horseShade, m.leatherDark, 2.2, 1.44);
    drawQuadrupedLeg(ctx, q.legs[2], m.edge, m.horseShade, m.leatherDark, 2.2, 1.44);
  } else {
    if (j) hinge(ctx, -7, -6, 0.33 * gait(0) + (-1.68) * (motion?.collapse ?? 0), 0, -1.6 * Math.max(0, gait(0 + 1.57)));
    ipoly(ctx, [[-8.0, -6.0], [-6.2, -6.0], [-8.8, -0.6], [-10.0, -1.0]], m.horseShade, m.edge, 0.48);
    if (j) ctx.restore();
    if (j) hinge(ctx, 5, -6, 0.33 * gait(2.5) + (1.68) * (motion?.collapse ?? 0), 0, -1.6 * Math.max(0, gait(2.5 + 1.57)));
    ipoly(ctx, [[4.2, -6.0], [6.0, -6.0], [9.4, -1.8], [7.8, -0.8]], m.horseShade, m.edge, 0.48);
    if (j) ctx.restore();
  }

  // 矫健战马躯干 + 阵营马鞍垫
  beginBody();
  ipoly(ctx, [[-9.6, -11.6], [-2.2, -12.4], [5.8, -11.8], [8.8, -9.2], [7.4, -5.4], [-8.2, -5.4], [-10.0, -8.2]], m.horseMid, m.edge, 0.58);
  ipoly(ctx, [[-9.0, -11.2], [-2.0, -12.0], [4.8, -11.4], [6.6, -9.4], [-8.6, -8.6]], m.horseLit);
  ipoly(ctx, [[-5.4, -12.2], [3.6, -12.0], [3.2, -7.2], [-5.8, -7.4]], pal.mid, m.bronzeLit, 0.5);
  ipoly(ctx, [[-5.0, -12.0], [-0.6, -11.9], [-0.8, -7.4], [-5.4, -7.5]], pal.lit);
  ctx.restore();

  // 近侧飞驰马腿
  if (useQuad) {
    drawQuadrupedLeg(ctx, q.legs[1], m.edge, m.horseLit, m.leatherDark, 2.3, 1.5);
    drawQuadrupedLeg(ctx, q.legs[3], m.edge, m.horseLit, m.leatherDark, 2.3, 1.5);
  } else {
    if (j) hinge(ctx, -5.4, -6, 0.33 * gait(1.07) + (-1.68) * (motion?.collapse ?? 0), 0, -1.6 * Math.max(0, gait(1.07 + 1.57)));
    ipoly(ctx, [[-6.4, -5.6], [-4.4, -5.6], [-5.2, 0.8], [-7.0, 0.8]], m.horseLit, m.edge, 0.5);
    if (j) ctx.restore();
    if (j) hinge(ctx, 6, -6, 0.33 * gait(3.58) + (1.68) * (motion?.collapse ?? 0), 0, -1.6 * Math.max(0, gait(3.58 + 1.57)));
    ipoly(ctx, [[5.0, -5.8], [7.0, -5.8], [10.4, -2.2], [8.8, -0.8], [7.2, 0.8], [5.6, 0.6], [6.8, -2.2]], m.horseLit, m.edge, 0.5);
    if (j) ctx.restore();
  }

  // 马颈马首 + 骑手（随奔袭躯干起伏与前倾联动）
  beginBody();
  if (useQuad) {
    ctx.save();
    settle(ctx, 6, -11, q.neckPitch);
    ipoly(ctx, [[4.6, -11.6], [7.6, -18.0], [10.8, -17.4], [9.2, -10.2]], m.horseLit, m.edge, 0.52);
    ipoly(ctx, [[7.6, -18.0], [10.8, -17.6], [13.2, -14.0], [11.6, -12.8], [8.4, -14.8]], m.horseMid, m.edge, 0.5);
    ctx.restore();
  } else {
    if (opts.idle) { ctx.save(); settle(ctx, 6, -11, opts.idle.nod * 0.21); }
    if (motion) hinge(ctx, 6, -11, 0.15 * motion.swing + 0.1 * motion.pulse + (motion.collapse ?? 0), 0, 0);
    // 高昂马颈与马首
    ipoly(ctx, [[4.6, -11.6], [7.6, -18.0], [10.8, -17.4], [9.2, -10.2]], m.horseLit, m.edge, 0.52);
    ipoly(ctx, [[7.6, -18.0], [10.8, -17.6], [13.2, -14.0], [11.6, -12.8], [8.4, -14.8]], m.horseMid, m.edge, 0.5);
    if (motion) ctx.restore();
    if (opts.idle) ctx.restore();
  }
  // 骑手：铁扎甲骑射衣 + 尖顶铁盔 + 腰间箭壶 + 满拉复合反曲弓！
  if (!useQuad && opts.idle) settle(ctx, 0, -12, 0.05 * opts.idle.breath);
  if (useQuad) settle(ctx, 0, -12, q.riderLean * 0.72, q.riderBob * 0.65);
  ipoly(ctx, [[-2.4, -12.4], [0.8, -12.2], [1.4, -6.8], [-1.0, -6.8]], m.leatherMid, m.edge, 0.45);
  if (j) hinge(ctx, 0, -12, -j.pull * 0.16 + j.kick * 0.19 - 1.48 * (motion?.collapse ?? 0), 0, -0.4 * gait(0));
  ipoly(ctx, [[-3.0, -19.2], [2.4, -18.8], [2.0, -11.8], [-2.8, -12.0]], m.steelShade, m.edge, 0.54);
  ipoly(ctx, [[-1.2, -18.8], [1.2, -18.6], [1.0, -12.0], [-1.2, -12.2]], pal.lit);
  // 尖顶铁锥盔（Spangenhelm）与护耳
  ipoly(ctx, [[-1.4, -20.6], [1.4, -20.6], [1.4, -18.8], [-1.4, -18.8]], m.skinLit, m.edge, 0.42);
  ipoly(ctx, [[-2.0, -21.0], [0.0, -24.6], [2.0, -21.0]], m.steelLit, m.edge, 0.48);
  // 背后箭囊
  ipoly(ctx, [[-4.8, -17.6], [-2.6, -18.4], [-2.0, -13.4], [-4.2, -12.8]], m.leatherDark, m.edge, 0.42);
  // 满拉复合反曲弓与铁簇箭
  const { pull = 0, slack = 0, kick = 0 } = j ?? {};
  const nock = 1.4 - 3.7 * pull + 8.1 * slack;
  const tip = 4.2 + 1.5 * slack;
  ctx.beginPath();
  ctx.moveTo(tip, -22.2);
  ctx.quadraticCurveTo(9.0 + 4 * pull, -17.4, tip, -12.6);
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 2.0;
  ctx.stroke();
  ctx.strokeStyle = m.woodLit;
  ctx.lineWidth = 1.1;
  ctx.stroke();
  iseg(ctx, tip, -22.0, nock, -17.4, m.clothLit, 0.55);
  iseg(ctx, tip, -12.8, nock, -17.4, m.clothLit, 0.55);
  if (!j?.empty) {
    iseg(ctx, nock, -17.4, 11.4 + 5 * slack, -17.4, m.woodLit, 0.9);
    ctx.save();
    ctx.translate(5 * slack, 0);
    ipoly(ctx, [[10.6, -18.2], [13.2, -17.4], [10.6, -16.6]], m.steelLit, m.edge, 0.35);
    ctx.restore();
  }
  // 拉弓双臂
  ipoly(ctx, [[1.6, -17.8], [6.4 + pull * 2, -17.8], [6.4 + pull * 2, -16.6], [1.6, -16.6]], m.steelLit, m.edge, 0.42);
  if (pull > 0) iseg(ctx, -1, -17.2, -1 - 4 * pull, -17.4 - kick, m.steelLit, 1.4);
  if (j) ctx.restore();
  ctx.restore();

  ctx.restore();
}

/* =========================================================================
   2-8. 弩炮（anc_ballista · 100 金 · 射程 4 / 破甲）
   重型双扭力绳绞盘木弩机 + 大张弩臂 + 槽中粗铁矢 + 旁立炮手
   ========================================================================= */
export function paintIronBallista(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getIronModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);
  const motion = opts.pose?.joints;
  const j = motion?.front;

  ishadow(ctx, 0.8, 1.5, 13.0, 4.2);

  if (j) hinge(ctx, -10, 0, j.pull * 0.14 - j.kick * 0.18, 0, 0);
  // 炮手（站于弩架左后方操绞盘）
  ipoly(ctx, [[-11.2, -6.2], [-9.2, -6.2], [-9.6, -0.4], [-11.4, -0.4]], m.leatherDark, m.edge, 0.44);
  ipoly(ctx, [[-8.6, -6.2], [-6.8, -6.2], [-6.6, -0.4], [-8.4, -0.4]], m.leatherMid, m.edge, 0.44);
  if (opts.idle) { ctx.save(); settle(ctx, -9, -6, opts.idle.sway * 0.068); }
  ipoly(ctx, [[-11.4, -13.0], [-6.6, -12.8], [-6.8, -6.0], [-11.2, -6.2]], pal.mid, m.edge, 0.48);
  ipoly(ctx, [[-10.2, -15.4], [-7.8, -15.4], [-7.8, -13.0], [-10.2, -13.0]], m.skinLit, m.edge, 0.42);
  ipoly(ctx, [[-10.6, -15.4], [-9.0, -17.4], [-7.4, -15.4]], m.steelLit, m.edge, 0.44);
  if (opts.idle) ctx.restore();

  if (j) ctx.restore();
  // 三角木支架与双小木轮
  drawIronWheel(ctx, m, -2.8, -2.6, 3.4, (opts.march?.travel ?? 0) / 3.4);
  drawIronWheel(ctx, m, 5.4, -2.6, 3.4, (opts.march?.travel ?? 0) / 3.4);
  ipoly(ctx, [[-6.2, -5.6], [7.8, -5.6], [7.8, -3.6], [-6.2, -3.6]], m.woodDark, m.edge, 0.55);
  iseg(ctx, 1.4, -4.6, 1.4, -12.6, m.woodMid, 2.4);

  if (j) hinge(ctx, 0, -12, -0.13 * j.pull - 0.09 * j.kick, -1.3 * j.kick, 0);
  // 标志性斜置长木弩床（Stock）与后部铁绞盘
  iseg(ctx, -6.8, -9.8, 10.6, -14.8, m.edge, 3.6);
  iseg(ctx, -6.8, -9.8, 10.6, -14.8, m.woodLit, 2.2);
  // 后部铁绞盘手柄
  ctx.beginPath();
  ctx.arc(-6.6, -9.8, 1.8, 0, Math.PI * 2);
  ctx.fillStyle = m.steelMid;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.5;
  ctx.stroke();

  // 双扭力箱（Torsion Boxes）+ 宽大展开双弩臂 + 紧绷弓弦！
  ipoly(ctx, [[3.2, -19.2], [7.2, -19.2], [7.6, -10.6], [3.6, -10.6]], m.woodDark, m.bronzeLit, 0.55);
  // 扭力麻绳卷
  iseg(ctx, 5.4, -18.6, 5.4, -11.2, m.clothMid, 1.5);
  // 上下展开重型木弩臂
  iseg(ctx, 5.4, -18.4, 2.2, -25.4, m.edge, 2.4);
  iseg(ctx, 5.4, -18.4, 2.2, -25.4, m.woodLit, 1.35);
  iseg(ctx, 5.4, -11.2, 2.6, -5.8, m.edge, 2.4);
  iseg(ctx, 5.4, -11.2, 2.6, -5.8, m.woodLit, 1.35);
  // 紧绷弦索
  iseg(ctx, 2.2, -25.2, -4.4 + 7.2 * (j?.slack ?? 0), -10.4 - 2.1 * (j?.slack ?? 0), m.clothLit, 0.72);
  iseg(ctx, 2.6, -6.0, -4.4 + 7.2 * (j?.slack ?? 0), -10.4 - 2.1 * (j?.slack ?? 0), m.clothLit, 0.72);

  // 槽中待发巨型破甲重铁矢（突出前方！）
  if (!j?.empty) iseg(ctx, -4.4, -10.4, 15.6, -16.2, m.edge, 2.0);
  if (!j?.empty) iseg(ctx, -4.4, -10.4, 15.6, -16.2, m.steelLit, 1.05);
  if (!j?.empty) ipoly(ctx, [[14.4, -17.4], [18.8, -17.2], [15.2, -14.8]], m.steelLit, m.edge, 0.46);
  if (j) ctx.restore();

  ctx.restore();
}

/* =========================================================================
   2-10. 战车堡（med_wagon · 130 金 · 8甲 / 射程 2 / 移速 2 / 盾墙）
   胡斯派移动铁木战车堡：厚重四轮包铁木车体 + 斜置带射孔巨盾护板 + 探出弩矛与阵营大旗
   ========================================================================= */
export function paintIronWarWagon(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getIronModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);
  const motion = opts.pose?.joints;
  const j = motion?.front;

  ishadow(ctx, 0.8, 1.8, 14.0, 4.5, 0.36);

  // 远侧双车轮
  drawIronWheel(ctx, m, -8.8, -4.0, 4.4, (motion?.travel ?? 0) / 4);
  drawIronWheel(ctx, m, 6.8, -4.0, 4.4, (motion?.travel ?? 0) / 4);

  // 车内探出的长矛与弩箭（体现射程 2 与 8 甲移动堡垒！）
  if (j) hinge(ctx, 4, -16, 0.65 * j.pull - 0.14 * j.kick, 1.6 * j.pull, 0);
  iseg(ctx, 4.2, -16.2, 13.8, -22.2, m.woodLit, 1.1);
  ipoly(ctx, [[13.2, -22.8], [16.0, -23.6], [14.0, -21.2]], m.steelLit, m.edge, 0.36);
  if (j) ctx.restore();
  iseg(ctx, -4.2, -16.2, -9.8, -23.6, m.woodLit, 1.1);
  if (j) hinge(ctx, -8, -15, -0.15 * j.pull, 0, 0);
  // 车厢旗杆与阵营战旗
  iseg(ctx, -2.0, -16.6, -2.0, -28.6, m.edge, 1.8);
  iseg(ctx, -2.0, -16.6, -2.0, -28.6, m.steelLit, 0.95);
  ipoly(ctx, flutter(opts.idle, [[-1.6, -28.2], [6.6, -26.8], [4.8, -24.6], [6.8, -22.8], [-1.6, -23.4]]), pal.mid, m.edge, 0.45);
  ipoly(ctx, flutter(opts.idle, [[-1.3, -27.8], [4.2, -26.8], [3.6, -23.6], [-1.3, -23.6]]), pal.lit);

  if (j) ctx.restore();
  // 厚重包铁斜置木护墙（胡斯战车堡核心剪影！）
  ipoly(ctx, [[-11.8, -5.2], [-12.6, -16.8], [11.6, -16.8], [10.8, -5.2]], m.woodMid, m.edge, 0.72);
  ipoly(ctx, [[-11.4, -5.5], [-12.2, -16.4], [-0.4, -16.4], [-0.4, -5.5]], m.woodLit);
  // 三道横向冷铁加固箍条与铆钉
  for (const iy of [-15.8, -10.8, -6.2]) {
    ipoly(ctx, [[-12.4, iy - 0.7], [11.4, iy - 0.7], [11.4, iy + 0.7], [-12.4, iy + 0.7]], m.steelShade, m.edge, 0.44);
  }
  // 三块并排挂在车侧的阵营大盾护板（带射击孔）
  for (const sx of [-7.6, -0.4, 6.8]) {
    ipoly(ctx, [[sx - 2.6, -15.4], [sx + 2.6, -15.4], [sx + 2.4, -7.4], [sx - 2.4, -7.4]], pal.mid, m.steelLit, 0.55);
    ipoly(ctx, [[sx - 2.3, -15.1], [sx, -15.1], [sx, -7.7], [sx - 2.1, -7.7]], pal.lit);
    // 射击孔
    ipoly(ctx, [[sx - 0.9, -13.6], [sx + 0.9, -13.6], [sx + 0.9, -12.0], [sx - 0.9, -12.0]], '#1c1712');
  }
  drawPort(ctx, motion?.back, 6.8, -12.8, 1);
  drawPort(ctx, j, -0.4, -12.8, 1);

  // 近侧双铁箍重型车轮
  drawIronWheel(ctx, m, -7.2, -3.2, 4.8, (motion?.travel ?? 0) / 4);
  drawIronWheel(ctx, m, 7.6, -3.2, 4.8, (motion?.travel ?? 0) / 4);

  ctx.restore();
}
