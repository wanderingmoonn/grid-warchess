/**
 * 「奇想」（Fantasy）时代 2（铁器进阶）前 11 个单位（骑士团 5 + 秘法与召唤物 6）的斜俯视 3D 微缩绘制模块。
 *
 * 严格卡在时代 2（铁器链甲 / 锻铁冷兵 / 轻皮革 / 经典法袍）科技阶梯：
 * - 较时代 1 的木棒、骨石、兽皮明显进阶为链甲、铁盔、盾牌、反曲弓与基础光暗法术；
 * - 绝不越级使用时代 3~4 的全覆哥特亮钢板甲、巨型羽翼光环或高阶炫光法阵，为高阶兵种留足升级空间。
 *
 * 覆盖单位（11）：
 *   骑士团：swordsman / elite-cavalry / ranger / priest / thief
 *   秘法与召唤：bard / witch / skeleton / slimelet / phantom / earth-wall
 */

import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';
import type { Era1UnitSpec } from './angled-units-era1.ts';
import { hasGroundProjection, reactRank } from './combat-reaction.ts';
import { walkingLegs, type Step } from './march.ts';
import { breathe, flutter, settle } from './idle.ts';
import type { LimbPose } from './combat-joints.ts';
import { drawQuadrupedLeg, flapPhase, magicGlow, quadrupedGait, slimeSquash } from './combat-fantasy.ts';

export interface FantasyEra2Mat {
  edge: string;
  edgeSoft: string;
  steelLit: string;
  steelMid: string;
  steelShade: string;
  ironDark: string;
  goldLit: string;
  goldMid: string;
  goldShade: string;
  clothLit: string;
  clothMid: string;
  clothShade: string;
  leatherLit: string;
  leatherMid: string;
  leatherDark: string;
  skinLit: string;
  skinShade: string;
  hairDark: string;
  woodLit: string;
  woodMid: string;
  woodDark: string;
  boneLit: string;
  boneMid: string;
  boneShade: string;
  horseLit: string;
  horseMid: string;
  horseShade: string;
  greenLit: string;
  greenMid: string;
  greenShade: string;
  purpleLit: string;
  purpleMid: string;
  purpleDark: string;
  slimeLit: string;
  slimeMid: string;
  slimeShade: string;
  stoneLit: string;
  stoneMid: string;
  stoneShade: string;
  earthLit: string;
  earthMid: string;
  earthShade: string;
  lightGlow: string;
  hexGlow: string;
  phantomFill: string;
  phantomEdge: string;
}

export function getEra2FantasyMat(dim: boolean): FantasyEra2Mat {
  return {
    edge: dim ? 'rgba(40, 38, 35, 0.62)' : 'rgba(30, 26, 22, 0.76)',
    edgeSoft: dim ? 'rgba(44, 42, 38, 0.42)' : 'rgba(36, 31, 25, 0.50)',
    steelLit: dim ? '#bfc5ca' : '#dfe6ec',
    steelMid: dim ? '#979da3' : '#a3b0bc',
    steelShade: dim ? '#696e74' : '#657380',
    ironDark: dim ? '#484c52' : '#3a424b',
    goldLit: dim ? '#c6bc9e' : '#eed17e',
    goldMid: dim ? '#9e957b' : '#c49638',
    goldShade: dim ? '#6d6755' : '#7b5a1b',
    clothLit: dim ? '#cac5ba' : '#eae2cf',
    clothMid: dim ? '#aba599' : '#c8bc9f',
    clothShade: dim ? '#817c72' : '#94876e',
    leatherLit: dim ? '#8e887e' : '#936741',
    leatherMid: dim ? '#6f6960' : '#6b482b',
    leatherDark: dim ? '#4c4842' : '#402917',
    skinLit: dim ? '#c9bfb2' : '#e7bf98',
    skinShade: dim ? '#a3998d' : '#bc8f66',
    hairDark: dim ? '#4c4843' : '#35281e',
    woodLit: dim ? '#a1988a' : '#b28653',
    woodMid: dim ? '#81796d' : '#886138',
    woodDark: dim ? '#585249' : '#553a20',
    boneLit: dim ? '#d2cdc3' : '#eee5d0',
    boneMid: dim ? '#b1aca2' : '#cdc0a3',
    boneShade: dim ? '#837f77' : '#8e826b',
    horseLit: dim ? '#9e968d' : '#94623d',
    horseMid: dim ? '#7e776f' : '#704527',
    horseShade: dim ? '#5a554f' : '#4a2c17',
    greenLit: dim ? '#8d9b89' : '#648d55',
    greenMid: dim ? '#6f7b6c' : '#476b3d',
    greenShade: dim ? '#4f574d' : '#2d4727',
    purpleLit: dim ? '#92889b' : '#8d6ea8',
    purpleMid: dim ? '#6f6778' : '#5c4273',
    purpleDark: dim ? '#4b4652' : '#362447',
    slimeLit: dim ? '#9ab5a8' : '#7ce0b2',
    slimeMid: dim ? '#779184' : '#44b584',
    slimeShade: dim ? '#51665c' : '#277a58',
    stoneLit: dim ? '#b5b2aa' : '#b8b0a1',
    stoneMid: dim ? '#928f88' : '#8c8476',
    stoneShade: dim ? '#696762' : '#5f594f',
    earthLit: dim ? '#a3998b' : '#b08e60',
    earthMid: dim ? '#837a6f' : '#866742',
    earthShade: dim ? '#5e5850' : '#584128',
    lightGlow: dim ? 'rgba(210, 200, 170, 0.24)' : 'rgba(255, 224, 130, 0.42)',
    hexGlow: dim ? 'rgba(150, 135, 165, 0.22)' : 'rgba(176, 108, 226, 0.38)',
    phantomFill: dim ? 'rgba(155, 172, 184, 0.56)' : 'rgba(130, 208, 232, 0.62)',
    phantomEdge: dim ? 'rgba(92, 108, 120, 0.65)' : 'rgba(54, 138, 172, 0.78)',
  };
}

export function poly(
  ctx: CanvasRenderingContext2D,
  pts: ReadonlyArray<readonly [number, number]>,
  fill: string | CanvasGradient,
  stroke?: string,
  lw = 0.56,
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

export function strokeSeg(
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

export function drawGroundShadow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  alpha = 0.33,
): void {
  if (hasGroundProjection(ctx)) return;
  ctx.fillStyle = `rgba(26, 22, 16, ${alpha})`;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0.12, 0, Math.PI * 2);
  ctx.fill();
}

function drawHumanHead(ctx: CanvasRenderingContext2D, m: FantasyEra2Mat, hx: number, hy: number): void {
  // 实心脖颈（严禁浮空头）
  poly(ctx, [[hx - 0.9, hy + 1.2], [hx + 0.9, hy + 1.2], [hx + 1.0, hy + 2.8], [hx - 1.0, hy + 2.8]], m.skinShade);
  poly(ctx, [
    [hx - 1.6, hy - 1.3], [hx + 1.5, hy - 1.3], [hx + 1.8, hy + 0.5],
    [hx + 0.9, hy + 2.0], [hx - 1.1, hy + 2.0], [hx - 1.7, hy + 0.5],
  ], m.skinLit, m.edge, 0.54);
  poly(ctx, [[hx + 0.2, hy - 1.1], [hx + 1.4, hy - 1.1], [hx + 1.6, hy + 0.5], [hx + 0.8, hy + 1.8], [hx + 0.1, hy + 1.8]], m.skinShade);
}

/* =========================================================================
   1. 剑士（swordsman · 70 金 · 甲 4 / 盾墙）
   双人严整铁器正规军：链甲短袍 + 护鼻铁盔 + 阵营鸢形盾 + 直刃铁长剑（无全板甲）
   ========================================================================= */
function drawSwordsmanSoldier(
  ctx: CanvasRenderingContext2D,
  pal: TeamClothPalette,
  m: FantasyEra2Mat,
  front: boolean,
  opts: AngledUnitPaintOpts,
  step?: Step,
  j?: LimbPose,
): void {
  drawGroundShadow(ctx, 1.8, 0.6, 4.7, 1.9);
  const stride = front ? 1.0 : 0.78;
  // 链甲腿裤与皮战靴
  if (step?.weight) {
    walkingLegs(ctx, step, m.edge, m.steelMid, m.steelShade, m.leatherDark, 7.6);
  } else {
    poly(ctx, [[-2.0, -7.8], [-0.4, -7.8], [-1.3 * stride - 1.1, -0.4], [-2.7 * stride - 0.9, -0.5]], m.steelShade, m.edge, 0.5);
    poly(ctx, [[0.1, -7.8], [1.9, -7.6], [2.1 * stride + 0.5, -0.2], [0.5 * stride + 0.4, -0.2]], m.steelMid, m.edge, 0.5);
    poly(ctx, [[-2.9 * stride - 0.9, -0.8], [-1.0 * stride - 0.9, -0.6], [-0.9 * stride - 0.8, 0.5], [-3.0 * stride - 0.9, 0.4]], m.leatherDark);
    poly(ctx, [[0.5 * stride + 0.4, -0.6], [2.6 * stride + 0.6, -0.4], [2.8 * stride + 0.6, 0.7], [0.5 * stride + 0.4, 0.7]], m.leatherDark);
  }

  ctx.save();
  breathe(ctx, opts.idle, !front);
  if (j?.lean) settle(ctx, 0, -9.2, j.lean);

  const lean = front ? 0.6 : 0.25;
  // 链甲下摆 + 阵营战袍罩衣
  poly(ctx, [[-2.7, -9.8], [2.5, -9.6], [2.9, -6.2], [-2.8, -6.5]], m.steelShade, m.edge, 0.54);
  poly(ctx, [[-2.7 + lean, -15.4], [2.5 + lean, -15.1], [2.5, -9.4], [-2.6, -9.6]], pal.mid, m.edge, 0.58);
  poly(ctx, [[-2.5 + lean, -15.2], [0.3 + lean, -15.1], [0.1, -9.6], [-2.4, -9.7]], pal.lit);
  // 肩部链甲衬边与皮腰带
  poly(ctx, [[-2.9 + lean, -15.5], [2.6 + lean, -15.2], [2.5 + lean, -14.0], [-2.8 + lean, -14.2]], m.steelMid, m.edgeSoft, 0.44);
  poly(ctx, [[-2.6, -10.3], [2.5, -10.1], [2.5, -9.2], [-2.6, -9.4]], m.leatherDark);

  // 头部 + 护鼻铁盔（半覆面，区别于高阶全覆封闭战盔）
  const hx = lean * 1.1;
  const hy = -17.9;
  drawHumanHead(ctx, m, hx, hy);
  poly(ctx, [
    [hx - 2.1, hy - 0.8], [hx - 1.9, hy - 2.7], [hx + 0.1, hy - 3.6], [hx + 2.0, hy - 2.6], [hx + 2.0, hy - 0.8],
  ], m.steelMid, m.edge, 0.56);
  poly(ctx, [[hx - 1.9, hy - 2.6], [hx + 0.1, hy - 3.4], [hx + 0.2, hy - 1.0], [hx - 1.9, hy - 1.0]], m.steelLit);
  strokeSeg(ctx, hx + 0.5, hy - 1.1, hx + 0.6, hy + 0.7, m.steelLit, 0.72);

  // 铁直剑（斜前举斩，干练利落）
  ctx.save();
  const slash = (j?.strike ?? 0) * 1.15 - (j?.load ?? 0) * 0.65;
  if (slash) settle(ctx, 2.0 + lean, -14.2, slash);
  poly(ctx, [[1.4 + lean, -14.6], [2.6 + lean, -14.2], [4.6, -11.4], [3.4, -10.8]], m.steelMid, m.edge, 0.48);
  const bx0 = 3.9;
  const by0 = -11.4;
  const bx1 = front ? 10.2 : 8.6;
  const by1 = front ? -19.6 : -21.2;
  strokeSeg(ctx, bx0 - 1.0, by0 + 1.2, bx0 + 0.4, by0 - 0.4, m.leatherDark, 1.35);
  strokeSeg(ctx, bx0 - 1.4, by0 - 1.1, bx0 + 1.6, by0 + 1.1, m.ironDark, 1.15);
  poly(ctx, [
    [bx0 - 0.4, by0 - 0.6], [bx1, by1], [bx0 + 0.8, by0 + 0.4],
  ], m.steelLit, m.edge, 0.48);
  ctx.restore();

  // 阵营中号鸢形盾（近侧稳持，体现盾墙防御）
  poly(ctx, [
    [-3.6, -15.0], [0.8, -14.8], [0.5, -8.4], [-1.5, -6.2], [-3.8, -8.6],
  ], pal.mid, m.steelLit, 0.85);
  poly(ctx, [
    [-3.3, -14.7], [-1.3, -14.7], [-1.5, -6.8], [-3.5, -8.7],
  ], pal.lit);
  strokeSeg(ctx, -1.4, -14.2, -1.5, -7.2, m.steelLit, 0.55);
  strokeSeg(ctx, -3.2, -11.8, 0.3, -11.7, m.steelLit, 0.55);
  ctx.restore();
}

function paintSwordsman(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);
  ctx.save();
  ctx.translate(-3.6, -2.6);
  reactRank(ctx, opts, true);
  ctx.scale(0.94, 0.94);
  drawSwordsmanSoldier(ctx, pal, m, false, opts, opts.march?.back, opts.pose?.joints?.back);
  ctx.restore();
  ctx.save();
  ctx.translate(3.4, 1.5);
  reactRank(ctx, opts, false);
  ctx.scale(1.01, 1.01);
  drawSwordsmanSoldier(ctx, pal, m, true, opts, opts.march?.front, opts.pose?.joints?.front);
  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   2. 精英骑兵（elite-cavalry · 125 金 · 冲锋）
   披阵营战马披衣的精锐骑兵：铁护额战马 + 链甲半胸甲骑士 + 短羽铁盔 + 带小三角旗骑枪
   （高于原版无披衣骑士，仍保留全覆板甲马铠给时代 3 皇家骑兵/超级重骑）
   ========================================================================= */
function paintEliteCavalry(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  const q = quadrupedGait(opts, { style: 'horse', hipX: [-7.2, -5.3, 4.9, 5.9], hipY: -6.4, groundY: [-0.6, 1.0] });
  const j = opts.pose?.joints?.front;

  drawGroundShadow(ctx, 1.0 + q.surgeX * 0.4, 1.2, 11.2 * q.shadowScale, 4.2 * q.shadowScale);

  const beginBody = () => {
    ctx.save();
    if (q.active) {
      ctx.translate(q.surgeX, q.bob);
      settle(ctx, 0, -9, q.pitch);
    } else if (opts.idle) {
      settle(ctx, 0, -9, opts.idle.sway * 0.018, -opts.idle.breath * 0.3);
    }
  };

  // 马尾（奔袭时随风向后猎猎扬起）
  beginBody();
  ctx.save();
  if (q.tailSwing) settle(ctx, -9.4, -11.6, q.tailSwing);
  poly(ctx, flutter(opts.idle, [[-9.4, -11.6], [-13.6, -9.4], [-14.2, -5.8], [-11.8, -6.6], [-10.0, -9.4]]), m.hairDark, m.edge, 0.52);
  ctx.restore();
  ctx.restore();

  // 远侧马腿（奔袭时走真四拍双节关节腿，待机保留原立体造型）
  if (q.active) {
    drawQuadrupedLeg(ctx, q.legs[0], m.edge, m.horseShade, m.hairDark, 2.25, 1.45);
    drawQuadrupedLeg(ctx, q.legs[2], m.edge, m.horseShade, m.hairDark, 2.25, 1.45);
  } else {
    poly(ctx, [[-8.2, -6.6], [-6.2, -6.6], [-8.2, -1.0], [-9.7, -1.2]], m.horseShade, m.edge, 0.52);
    poly(ctx, [[3.8, -6.6], [6.0, -6.6], [9.2, -2.4], [7.4, -1.5]], m.horseShade, m.edge, 0.52);
  }

  // 战马躯干 + 阵营马披衣（与原版裸背骑士拉开明显精锐档次）
  beginBody();
  poly(ctx, [
    [-9.8, -12.8], [-3.0, -13.6], [5.6, -13.2], [8.8, -10.6],
    [7.6, -6.2], [-8.0, -6.0], [-10.2, -9.0],
  ], m.horseMid, m.edge, 0.62);
  // 阵营半马衣（前后披垂 + 金边，露出健壮栗棕马腿与马腹）
  poly(ctx, [
    [-9.4, -12.6], [7.8, -12.2], [8.6, -8.2], [3.6, -7.8], [-4.8, -7.8], [-9.8, -8.8],
  ], pal.mid, m.edge, 0.54);
  poly(ctx, [
    [-9.0, -12.4], [0.4, -12.4], [-0.4, -8.0], [-9.4, -8.7],
  ], pal.lit);
  strokeSeg(ctx, -9.5, -8.7, 8.2, -8.2, m.goldLit, 0.6);
  ctx.restore();

  // 近侧马腿（四拍强力伸展与后蹬）
  if (q.active) {
    drawQuadrupedLeg(ctx, q.legs[1], m.edge, m.horseLit, m.hairDark, 2.35, 1.52);
    drawQuadrupedLeg(ctx, q.legs[3], m.edge, m.horseLit, m.hairDark, 2.35, 1.52);
  } else {
    poly(ctx, [[-6.4, -6.2], [-4.2, -6.2], [-4.6, 0.8], [-6.6, 0.8]], m.horseLit, m.edge, 0.54);
    poly(ctx, [[-6.7, 0.5], [-4.5, 0.5], [-4.4, 1.6], [-6.7, 1.6]], m.hairDark);
    poly(ctx, [[4.8, -6.4], [7.0, -6.6], [10.0, -3.4], [8.3, -2.0], [6.6, 0.7], [5.1, 0.5], [6.4, -2.9]], m.horseLit, m.edge, 0.54);
  }

  // 马颈、马头与骑手（随躯干起伏俯仰，并叠加颈部前伸与骑手冲锋前倾！）
  beginBody();
  ctx.save();
  if (q.neckPitch) settle(ctx, 6.2, -12.4, q.neckPitch);
  poly(ctx, [[4.2, -12.8], [7.6, -19.2], [11.2, -18.4], [9.6, -11.4]], m.horseLit, m.edge, 0.58);
  poly(ctx, [[4.4, -12.8], [7.4, -19.0], [8.8, -18.6], [6.6, -12.4]], m.hairDark);
  poly(ctx, [[7.6, -19.2], [11.0, -18.8], [13.4, -15.2], [11.6, -14.2], [8.6, -15.8]], m.horseMid, m.edge, 0.56);
  poly(ctx, [[8.6, -19.0], [11.1, -18.6], [12.9, -15.6], [11.2, -15.8]], m.steelLit, m.edge, 0.46);
  strokeSeg(ctx, 10.8, -15.4, 2.4, -15.4, m.leatherDark, 0.68);
  ctx.restore();

  // 骑手（随冲锋前倾压身 + 滞后缓冲）
  poly(ctx, [[-1.6, -12.8], [1.4, -12.8], [2.0, -7.2], [-0.4, -7.2]], m.steelShade, m.edge, 0.5);
  ctx.save();
  if (q.riderLean || q.riderBob) settle(ctx, 0.0, -12.8, q.riderLean, q.riderBob);
  poly(ctx, flutter(opts.idle, [[-2.4, -19.4], [-6.4, -17.2], [-5.8, -14.0], [-2.4, -14.2]]), pal.shade, m.edgeSoft, 0.44);
  poly(ctx, [[-2.8, -19.8], [2.5, -19.4], [2.2, -12.6], [-2.6, -12.6]], m.steelMid, m.edge, 0.6);
  poly(ctx, [[-2.6, -19.6], [0.5, -19.4], [0.3, -12.8], [-2.4, -12.8]], m.steelLit);
  poly(ctx, [[-1.6, -19.2], [1.6, -19.0], [1.4, -13.0], [-1.5, -13.1]], pal.mid);
  poly(ctx, [[-1.5, -19.1], [0.1, -19.0], [0.0, -13.1], [-1.4, -13.1]], pal.lit);

  // 实心护颈 + 露鼻铁圆盔 + 阵营短顶翎
  drawHumanHead(ctx, m, 0.4, -21.8);
  poly(ctx, flutter(opts.idle, [[-1.6, -24.4], [-4.8, -23.6], [-3.8, -22.2], [-1.4, -22.8]]), pal.lit, m.edgeSoft, 0.38);
  poly(ctx, [[-2.0, -22.2], [-1.9, -24.3], [0.3, -26.0], [2.3, -24.2], [2.2, -22.2]], m.steelMid, m.edge, 0.58);
  poly(ctx, [[-1.8, -24.2], [0.3, -25.8], [0.5, -22.4], [-1.8, -22.4]], m.steelLit);

  // 夹持长骑枪 + 小型三角阵营枪旗（冲锋压枪突刺）
  ctx.save();
  const couch = (j?.strike ?? 0) * 0.42 - (j?.load ?? 0) * 0.25;
  if (couch) settle(ctx, 1.0, -16.8, couch);
  if (j?.strike) ctx.translate(j.strike * 3.8, 0);
  const lx0 = -6.0;
  const ly0 = -14.8;
  const lx1 = 15.2;
  const ly1 = -22.2;
  poly(ctx, flutter(opts.idle, [[13.2, -21.5], [8.6, -22.2], [10.0, -20.2], [13.0, -20.8]]), pal.lit, m.edgeSoft, 0.4);
  strokeSeg(ctx, lx0, ly0, lx1, ly1, m.edge, 2.0);
  strokeSeg(ctx, lx0, ly0, lx1, ly1, m.woodLit, 1.12);
  poly(ctx, [[lx1 - 0.5, ly1 - 0.4], [lx1 + 3.8, ly1 - 1.5], [lx1 + 0.5, ly1 + 0.8]], m.steelLit, m.edge, 0.46);
  ctx.restore();

  // 骑士鸢形盾
  poly(ctx, [[0.4, -17.0], [3.6, -16.8], [3.3, -13.4], [1.8, -11.4], [0.2, -13.6]], pal.mid, m.steelLit, 0.8);
  poly(ctx, [[0.6, -16.7], [1.9, -16.7], [1.8, -11.9], [0.4, -13.7]], pal.lit);
  ctx.restore();

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   3. 游侠（ranger · 95 金 · 穿林 / 林地之主 · 射程 3）
   双人林间披风猎手：深林绿风帽斗篷 + 轻皮甲 + 阵营围巾 + 反曲猎弓与背箭筒
   ========================================================================= */
function drawRangerScout(
  ctx: CanvasRenderingContext2D,
  pal: TeamClothPalette,
  m: FantasyEra2Mat,
  aiming: boolean,
  opts: AngledUnitPaintOpts,
  step?: Step,
  j?: LimbPose,
): void {
  drawGroundShadow(ctx, 1.6, 0.6, 4.4, 1.8);
  // 稳健林地皮裤与皮靴（大腿实心伸入腰胯至 -9.8，彻底消除上下半身断层）
  if (step?.weight) {
    walkingLegs(ctx, step, m.edge, m.leatherMid, m.leatherDark, m.ironDark, 8.2);
  } else {
    poly(ctx, [[-2.2, -9.8], [-0.3, -9.8], [-1.9, -0.4], [-3.3, -0.5]], m.leatherDark, m.edge, 0.48);
    poly(ctx, [[0.1, -9.8], [2.0, -9.6], [2.7, -0.2], [1.0, -0.2]], m.leatherMid, m.edge, 0.48);
    poly(ctx, [[-3.4, -2.6], [-1.7, -2.4], [-1.8, 0.4], [-3.5, 0.3]], m.ironDark);
    poly(ctx, [[0.9, -2.5], [2.7, -2.3], [2.9, 0.6], [0.9, 0.6]], m.ironDark);
  }

  ctx.save();
  breathe(ctx, opts.idle, !aiming);
  if (j?.lean) settle(ctx, 0, -9.0, j.lean);

  // 背箭筒
  poly(ctx, [[-4.4, -16.0], [-2.2, -15.6], [-1.2, -10.2], [-3.4, -10.6]], m.leatherDark, m.edge, 0.48);
  strokeSeg(ctx, -3.6, -15.8, -4.6, -17.8, m.clothLit, 0.7);
  strokeSeg(ctx, -2.7, -15.6, -3.5, -17.8, pal.lit, 0.7);

  // 飘逸林绿游侠斗篷（后摆）
  poly(ctx, flutter(opts.idle, [[-3.4, -15.6], [-5.2, -7.4], [-1.6, -7.0], [1.8, -9.4], [1.6, -15.2]], true), m.greenShade, m.edge, 0.52);

  const lean = aiming ? 0.8 : 0.35;
  // 林绿猎装下摆（完整包覆腰胯，无缝衔接大腿与胸甲）
  poly(ctx, [[-2.6, -10.0], [2.5, -9.8], [3.0, -6.4], [-2.9, -6.6]], m.greenMid, m.edge, 0.52);
  poly(ctx, [[-2.4, -9.9], [0.2, -9.8], [0.0, -6.5], [-2.7, -6.7]], m.greenLit);
  // 轻皮胸甲 + 皮腰带 + 阵营游侠围巾
  poly(ctx, [[-2.5 + lean, -15.2], [2.4 + lean, -14.9], [2.4, -9.3], [-2.5, -9.5]], m.leatherMid, m.edge, 0.54);
  poly(ctx, [[-2.3 + lean, -15.0], [0.3 + lean, -14.9], [0.1, -9.5], [-2.3, -9.6]], m.leatherLit);
  poly(ctx, [[-2.6, -10.2], [2.5, -10.0], [2.5, -9.1], [-2.6, -9.3]], m.leatherDark);
  poly(ctx, [[-2.6 + lean, -15.3], [2.4 + lean, -15.0], [2.0 + lean, -13.0], [-2.4 + lean, -13.3]], pal.mid, m.edgeSoft, 0.42);
  poly(ctx, [[-2.4 + lean, -15.2], [0.3 + lean, -15.1], [0.1 + lean, -13.2], [-2.2 + lean, -13.4]], pal.lit);

  // 兜帽游侠头颅（实心入领，无浮空）
  const hx = lean * 1.1;
  const hy = -17.7;
  drawHumanHead(ctx, m, hx, hy);
  poly(ctx, [
    [hx - 2.6, hy + 0.6], [hx - 2.4, hy - 2.6], [hx + 0.2, hy - 3.3],
    [hx + 2.1, hy - 1.9], [hx + 1.6, hy - 0.8], [hx - 1.0, hy - 1.0], [hx - 1.4, hy + 1.2],
  ], m.greenMid, m.edge, 0.54);
  poly(ctx, [[hx - 2.3, hy - 2.4], [hx + 0.2, hy - 3.1], [hx + 0.4, hy - 1.4], [hx - 2.0, hy - 0.8]], m.greenLit);

  // 反曲猎弓与搭弦箭矢（拉满放箭）
  const bx = aiming ? 5.6 : 4.6;
  const by = aiming ? -14.6 : -13.8;
  const pull = (j?.pull ?? 0) * 2.2;
  ctx.save();
  if (j?.aim) settle(ctx, 1.4 + lean, -14.2, j.aim * 0.45);
  ctx.beginPath();
  ctx.moveTo(bx - 1.4, by - 5.2);
  ctx.quadraticCurveTo(bx + 2.8 - pull * 0.35, by, bx - 1.4, by + 5.2);
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 2.0;
  ctx.stroke();
  ctx.strokeStyle = m.woodLit;
  ctx.lineWidth = 1.05;
  ctx.stroke();
  // 弓弦与搭弦箭
  strokeSeg(ctx, bx - 1.4, by - 5.0, bx - 2.6 - pull, by, m.clothLit, 0.45);
  strokeSeg(ctx, bx - 1.4, by + 5.0, bx - 2.6 - pull, by, m.clothLit, 0.45);
  if (!j?.empty) {
    strokeSeg(ctx, bx - 2.6 - pull, by, bx + 4.4 - pull * 0.6, by - 0.6, m.woodLit, 0.78);
    poly(ctx, [[bx + 4.0 - pull * 0.6, by - 1.1], [bx + 6.0 - pull * 0.6, by - 0.7], [bx + 4.1 - pull * 0.6, by]], m.steelLit);
  }
  // 拉弓双臂（左拉弦臂 + 右持弓臂）
  poly(ctx, [[-2.0 + lean, -14.4], [-0.8 + lean, -14.2], [bx - 2.4 - pull, by + 0.5], [bx - 3.0 - pull, by - 0.6]], m.greenMid, m.edge, 0.44);
  poly(ctx, [[1.0 + lean, -14.4], [2.2 + lean, -14.0], [bx + 0.6, by + 0.5], [bx - 0.4, by - 0.5]], m.greenLit, m.edge, 0.46);
  ctx.restore();
  ctx.restore();
}

function paintRanger(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);
  ctx.save();
  ctx.translate(-3.8, -2.6);
  reactRank(ctx, opts, true);
  ctx.scale(0.94, 0.94);
  drawRangerScout(ctx, pal, m, false, opts, opts.march?.back, opts.pose?.joints?.back);
  ctx.restore();
  ctx.save();
  ctx.translate(3.2, 1.5);
  reactRank(ctx, opts, false);
  ctx.scale(1.0, 1.0);
  drawRangerScout(ctx, pal, m, true, opts, opts.march?.front, opts.pose?.joints?.front);
  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   4. 牧师（priest · 105 金 · 光系魔攻 6 / 治疗光环 / 净化）
   单体圣职长袍牧师：素白鎏金长袍 + 阵营披肩领巾 + 铜制日轮权杖（克制暖光）
   ========================================================================= */
function paintPriest(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.4, 0.7, 6.4, 2.5);
  const j = opts.pose?.joints?.front;
  ctx.save();
  breathe(ctx, opts.idle, false);
  if (j?.lean) settle(ctx, 0, -8.0, j.lean);

  // 素白垂地圣职长袍（宽稳端庄）
  poly(ctx, [
    [-3.4, -15.8], [3.2, -15.6], [4.6, -0.2], [-4.8, -0.2],
  ], m.clothMid, m.edge, 0.58);
  poly(ctx, [[-3.2, -15.6], [0.4, -15.5], [0.2, -0.4], [-4.5, -0.4]], m.clothLit);
  poly(ctx, [[1.2, -15.5], [3.0, -15.4], [4.3, -0.4], [1.6, -0.4]], m.clothShade);
  // 中央阵营圣带垂饰（鎏金滚边）
  poly(ctx, [[-1.4, -15.6], [1.4, -15.6], [1.8, -0.4], [-1.8, -0.4]], pal.mid, m.goldMid, 0.45);
  poly(ctx, [[-1.2, -15.5], [0.0, -15.5], [-0.1, -0.5], [-1.6, -0.5]], pal.lit);

  // 阵营教士披肩（环绕双肩，增强敌我辨识）
  poly(ctx, [
    [-4.2, -15.8], [4.0, -15.6], [4.6, -11.8], [2.2, -10.6], [-2.4, -10.8], [-4.6, -12.0],
  ], pal.mid, m.edge, 0.52);
  poly(ctx, [[-4.0, -15.6], [0.3, -15.5], [0.1, -10.8], [-4.3, -12.0]], pal.lit);
  strokeSeg(ctx, -4.4, -12.0, 4.4, -11.8, m.goldLit, 0.58);

  // 实心圣领与头颅 + 素白教士软帽
  const hx = 0.0;
  const hy = -18.2;
  drawHumanHead(ctx, m, hx, hy);
  poly(ctx, [
    [hx - 2.3, hy - 0.8], [hx - 2.0, hy - 3.1], [hx + 0.1, hy - 3.7], [hx + 2.2, hy - 2.9], [hx + 2.1, hy - 0.8],
  ], m.clothLit, m.edge, 0.52);
  poly(ctx, [[hx - 2.1, hy - 1.4], [hx + 2.0, hy - 1.4], [hx + 2.0, hy - 0.6], [hx - 2.1, hy - 0.6]], m.goldMid);

  // 铜木圣光日轮杖（暖金微晕，克制典雅）
  ctx.save();
  const cast = (j?.release ?? 0) * 0.46 - (j?.pull ?? 0) * 0.28;
  if (cast) settle(ctx, 5.0, -12.0, cast);
  const sx = 5.6;
  strokeSeg(ctx, sx - 0.4, 0.2, sx + 0.3, -21.8, m.edge, 2.1);
  strokeSeg(ctx, sx - 0.4, 0.2, sx + 0.3, -21.8, m.woodMid, 1.2);
  ctx.beginPath();
  ctx.arc(sx + 0.3, -22.6, 3.6, 0, Math.PI * 2);
  ctx.fillStyle = m.lightGlow;
  ctx.fill();
  magicGlow(ctx, opts, sx + 0.3, -22.6, 4.6, m.lightGlow, 0.4);
  ctx.beginPath();
  ctx.arc(sx + 0.3, -22.6, 2.2, 0, Math.PI * 2);
  ctx.strokeStyle = m.goldLit;
  ctx.lineWidth = 1.15;
  ctx.stroke();
  strokeSeg(ctx, sx + 0.3, -25.4, sx + 0.3, -19.8, m.goldLit, 0.72);
  strokeSeg(ctx, sx - 2.4, -22.6, sx + 3.0, -22.6, m.goldLit, 0.72);

  // 持杖手
  poly(ctx, [[2.6, -14.8], [4.0, -14.4], [5.8, -12.0], [4.6, -11.2], [2.4, -13.4]], m.clothLit, m.edge, 0.48);
  ctx.restore();
  // 捧典左手
  poly(ctx, [[-3.8, -14.6], [-2.4, -14.4], [-2.0, -11.4], [-3.6, -11.6]], m.clothLit, m.edge, 0.46);
  // 左手圣典
  poly(ctx, [[-4.0, -12.2], [-1.4, -12.0], [-1.2, -9.6], [-3.8, -9.8]], m.leatherDark, m.goldMid, 0.48);

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   5. 盗贼（thief · 85 金 · 隐匿 / 窃掠）
   双人潜行伏击轻装贼：暗皮紧身衣 + 阵营蒙面巾 + 双短匕 + 腰间鼓囊钱袋
   ========================================================================= */
function drawThiefRogue(
  ctx: CanvasRenderingContext2D,
  pal: TeamClothPalette,
  m: FantasyEra2Mat,
  front: boolean,
  opts: AngledUnitPaintOpts,
  step?: Step,
  j?: LimbPose,
): void {
  drawGroundShadow(ctx, 1.5, 0.5, 4.3, 1.7);
  // 低伏疾行步态（实心衔接至腰胯 -8.6，零断层）
  if (step?.weight) {
    walkingLegs(ctx, step, m.edge, m.leatherDark, m.ironDark, m.ironDark, 7.6);
  } else {
    poly(ctx, [[-2.1, -8.6], [-0.3, -8.6], [-2.4, -0.4], [-3.8, -0.6]], m.ironDark, m.edge, 0.48);
    poly(ctx, [[0.1, -8.6], [1.9, -8.4], [2.8, -0.2], [1.2, -0.3]], m.leatherDark, m.edge, 0.48);
  }

  ctx.save();
  breathe(ctx, opts.idle, !front);
  if (j?.lean) settle(ctx, 0, -8.0, j.lean);

  const lean = front ? 1.2 : 0.85;
  // 紧身暗褐皮甲 + 束腰下摆 + 腰间鼓囊金币袋（呼应「窃掠」！）
  poly(ctx, [[-2.5, -8.8], [2.4, -8.6], [2.6, -5.8], [-2.6, -6.0]], m.ironDark, m.edge, 0.48);
  poly(ctx, [[-2.4 + lean, -13.8], [2.4 + lean, -13.4], [2.3, -7.8], [-2.5, -8.0]], m.leatherDark, m.edge, 0.54);
  poly(ctx, [[-2.2 + lean, -13.6], [0.4 + lean, -13.5], [0.2, -8.0], [-2.2, -8.1]], m.leatherMid);
  // 阵营斜肩束带
  poly(ctx, [[-2.2 + lean, -13.6], [-0.4 + lean, -13.5], [2.1, -8.3], [0.8, -8.2]], pal.mid);
  // 腰间金色小钱袋
  ctx.beginPath();
  ctx.arc(-1.8, -7.8, 1.35, 0, Math.PI * 2);
  ctx.fillStyle = m.goldMid;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.45;
  ctx.stroke();

  // 实心脖颈 + 暗帽与阵营蒙面巾
  const hx = lean + 0.5;
  const hy = -15.8;
  drawHumanHead(ctx, m, hx, hy);
  poly(ctx, [[hx - 1.8, hy + 0.1], [hx + 1.8, hy + 0.1], [hx + 1.4, hy + 1.9], [hx - 1.4, hy + 1.9]], pal.mid, m.edgeSoft, 0.36);
  poly(ctx, [
    [hx - 2.3, hy - 0.5], [hx - 2.0, hy - 2.7], [hx + 0.4, hy - 3.1], [hx + 2.0, hy - 1.7], [hx + 1.7, hy - 0.5],
  ], m.ironDark, m.edge, 0.52);

  // 反握双短匕（突刺挥砍）
  const stab = (j?.strike ?? 0) * 1.05 - (j?.load ?? 0) * 0.55;
  ctx.save();
  if (stab) settle(ctx, 1.6 + lean, -12.6, stab);
  poly(ctx, [[1.2 + lean, -13.0], [2.4 + lean, -12.6], [4.6, -10.8], [3.6, -10.0]], m.leatherMid, m.edge, 0.44);
  poly(ctx, [[4.1, -10.5], [7.6, -12.6], [4.8, -9.8]], m.steelLit, m.edge, 0.42);
  ctx.restore();
  poly(ctx, [[-2.2 + lean, -12.6], [-1.0 + lean, -12.4], [-3.2, -10.0], [-4.2, -10.8]], m.leatherDark, m.edge, 0.44);
  poly(ctx, [[-3.7, -10.5], [-6.8, -9.6], [-3.8, -9.5]], m.steelMid, m.edge, 0.42);
  ctx.restore();
}

function paintThief(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);
  ctx.save();
  ctx.translate(-3.8, -2.5);
  reactRank(ctx, opts, true);
  ctx.scale(0.94, 0.94);
  drawThiefRogue(ctx, pal, m, false, opts, opts.march?.back, opts.pose?.joints?.back);
  ctx.restore();
  ctx.save();
  ctx.translate(3.4, 1.5);
  reactRank(ctx, opts, false);
  ctx.scale(1.0, 1.0);
  drawThiefRogue(ctx, pal, m, true, opts, opts.march?.front, opts.pose?.joints?.front);
  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   6. 吟游诗人（bard · 115 金 · 鼓舞 / 疾行光环）
   单体优雅羽帽乐师：阵营短斗篷与精致礼服 + 怀抱梨形木鲁特琴 + 鎏金音律点缀
   ========================================================================= */
function paintBard(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.4, 0.6, 5.8, 2.3);
  const step = opts.march?.front;
  const j = opts.pose?.joints?.front;

  // 修长轻快双腿与长靴
  if (step?.weight) {
    walkingLegs(ctx, step, m.edge, m.clothMid, m.clothShade, m.leatherMid, 8.2);
  } else {
    poly(ctx, [[-2.2, -8.4], [-0.4, -8.4], [-1.4, -0.4], [-3.0, -0.5]], m.clothShade, m.edge, 0.5);
    poly(ctx, [[0.3, -8.4], [2.1, -8.2], [2.8, -0.2], [1.1, -0.2]], m.clothMid, m.edge, 0.5);
    poly(ctx, [[-3.1, -3.2], [-1.2, -3.0], [-1.2, 0.5], [-3.2, 0.4]], m.leatherMid, m.edge, 0.46);
    poly(ctx, [[0.9, -3.1], [2.8, -2.9], [3.0, 0.7], [0.9, 0.7]], m.leatherLit, m.edge, 0.46);
  }

  ctx.save();
  breathe(ctx, opts.idle, false);
  if (j?.lean) settle(ctx, 0, -8.5, j.lean);

  // 飘逸阵营半身披风
  poly(ctx, flutter(opts.idle, [[-2.8, -16.0], [-6.8, -12.0], [-5.2, -6.2], [-1.2, -8.8], [0.8, -15.6]], true), pal.shade, m.edge, 0.5);
  poly(ctx, flutter(opts.idle, [[-2.6, -15.8], [-5.8, -12.0], [-4.8, -8.2], [-1.8, -10.0]], true), pal.lit);

  // 阵营紧身礼服上衣 + 金线滚边
  poly(ctx, [[-2.8, -16.0], [2.8, -15.8], [2.6, -8.4], [-2.8, -8.6]], pal.mid, m.edge, 0.56);
  poly(ctx, [[-2.6, -15.8], [0.4, -15.7], [0.2, -8.6], [-2.6, -8.7]], pal.lit);
  strokeSeg(ctx, 0.0, -15.6, 0.0, -8.6, m.goldLit, 0.65);

  // 实心脖颈 + 潇洒羽帽头颅
  const hx = 0.2;
  const hy = -18.6;
  drawHumanHead(ctx, m, hx, hy);
  poly(ctx, [
    [hx - 3.2, hy - 1.0], [hx - 2.2, hy - 3.0], [hx + 0.6, hy - 3.2], [hx + 2.8, hy - 1.2], [hx - 3.2, hy - 0.6],
  ], pal.mid, m.edge, 0.52);
  // 标志性高挑白色长羽
  ctx.beginPath();
  ctx.moveTo(hx - 1.6, hy - 2.4);
  ctx.quadraticCurveTo(hx - 4.4, hy - 5.4, hx - 6.0, hy - 4.2);
  ctx.quadraticCurveTo(hx - 3.6, hy - 3.0, hx - 1.2, hy - 1.8);
  ctx.closePath();
  ctx.fillStyle = m.clothLit;
  ctx.fill();
  ctx.strokeStyle = m.edgeSoft;
  ctx.lineWidth = 0.4;
  ctx.stroke();

  // 怀抱梨形原木鲁特琴（一眼认出吟游诗人！）
  ctx.save();
  const strum = (j?.release ?? 0) * 0.24 + (opts.idle ? Math.sin(opts.idle.wheel * 3.4) * 0.045 : 0);
  if (strum) settle(ctx, 0, -12.0, strum);
  ctx.beginPath();
  ctx.ellipse(-0.4, -11.4, 3.0, 2.4, -0.35, 0, Math.PI * 2);
  ctx.fillStyle = m.woodLit;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.54;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(-0.6, -11.4, 0.9, 0, Math.PI * 2);
  ctx.fillStyle = m.woodDark;
  ctx.fill();
  // 双臂抱弹鲁特琴（左臂托琴身拨弦 + 右臂按琴颈）
  poly(ctx, [[-3.2, -14.8], [-1.8, -14.6], [-1.0, -11.6], [-2.4, -11.2]], pal.lit, m.edge, 0.44);
  poly(ctx, [[2.0, -14.8], [3.2, -14.4], [5.0, -14.0], [4.2, -12.8]], pal.mid, m.edge, 0.44);
  // 琴颈与弦轴
  strokeSeg(ctx, 1.8, -12.4, 6.4, -15.6, m.edge, 1.7);
  strokeSeg(ctx, 1.8, -12.4, 6.4, -15.6, m.woodMid, 0.95);
  strokeSeg(ctx, 6.2, -15.5, 7.2, -14.6, m.woodDark, 1.0);
  ctx.restore();
  // 克制的金色飞扬音符弧线（随待机漂浮）
  const noteBob = opts.idle ? Math.sin(opts.idle.wheel * 3.2) * 1.2 : 0;
  ctx.save();
  ctx.translate(0, noteBob);
  ctx.beginPath();
  ctx.arc(6.6, -19.2, 1.1, 0, Math.PI * 2);
  ctx.fillStyle = m.goldLit;
  ctx.fill();
  strokeSeg(ctx, 7.5, -19.2, 7.5, -22.2, m.goldLit, 0.72);
  strokeSeg(ctx, 7.5, -22.2, 9.2, -21.4, m.goldLit, 0.72);
  magicGlow(ctx, opts, 7.5, -20.4, 2.8, m.lightGlow, 1.2);
  ctx.restore();

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   7. 女巫（witch · 115 金 · 暗系魔攻 9 / 虚咒）
   单体经典宽檐尖顶帽女巫：深紫暗袍 + 阵营束腰披肩 + 扭曲枯木咒杖与紫晶瓶
   ========================================================================= */
function paintWitch(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.4, 0.7, 6.4, 2.5);
  const j = opts.pose?.joints?.front;
  ctx.save();
  breathe(ctx, opts.idle, false);
  if (j?.lean) settle(ctx, 0, -8.0, j.lean);

  // 宽摆深紫暗裙袍
  poly(ctx, [[-3.2, -15.4], [3.0, -15.2], [4.8, -0.2], [-4.8, -0.2]], m.purpleMid, m.edge, 0.58);
  poly(ctx, [[-3.0, -15.2], [0.2, -15.1], [0.0, -0.4], [-4.4, -0.4]], m.purpleLit);
  poly(ctx, [[1.2, -15.1], [2.9, -15.0], [4.5, -0.4], [1.6, -0.4]], m.purpleDark);
  // 阵营束腰与披肩饰带
  poly(ctx, [[-3.6, -15.4], [3.4, -15.2], [3.8, -12.0], [-3.8, -12.2]], pal.mid, m.edge, 0.48);
  poly(ctx, [[-3.4, -15.3], [0.2, -15.2], [0.0, -12.1], [-3.6, -12.3]], pal.lit);
  poly(ctx, [[-3.3, -10.2], [3.2, -10.0], [3.4, -8.8], [-3.4, -9.0]], pal.mid);

  // 实心脖颈 + 脸庞 + 标志性宽檐弯尖女巫帽
  const hx = 0.0;
  const hy = -17.8;
  drawHumanHead(ctx, m, hx, hy);
  // 宽帽檐
  ctx.beginPath();
  ctx.ellipse(hx, hy - 1.3, 4.6, 1.35, -0.06, 0, Math.PI * 2);
  ctx.fillStyle = m.purpleDark;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.54;
  ctx.stroke();
  // 弯尖帽锥 + 阵营帽带
  poly(ctx, [
    [hx - 2.6, hy - 1.4], [hx - 1.4, hy - 4.8], [hx - 3.2, hy - 6.8], [hx + 0.6, hy - 5.2], [hx + 2.5, hy - 1.4],
  ], m.purpleMid, m.edge, 0.54);
  poly(ctx, [[hx - 2.4, hy - 1.8], [hx + 2.3, hy - 1.8], [hx + 2.4, hy - 1.0], [hx - 2.4, hy - 1.0]], pal.lit);

  // 扭曲黑木咒杖 + 垂挂暗紫魔药瓶（克制淡紫雾晕）
  ctx.save();
  const cast = (j?.release ?? 0) * 0.46 - (j?.pull ?? 0) * 0.28;
  if (cast) settle(ctx, 4.8, -12.0, cast);
  const sx = 5.4;
  ctx.beginPath();
  ctx.moveTo(sx - 0.6, 0.2);
  ctx.quadraticCurveTo(sx + 0.6, -10.0, sx - 0.2, -18.0);
  ctx.quadraticCurveTo(sx - 1.0, -22.2, sx + 1.6, -23.0);
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 2.1;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.strokeStyle = m.woodDark;
  ctx.lineWidth = 1.15;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(sx + 1.6, -20.8, 3.0, 0, Math.PI * 2);
  ctx.fillStyle = m.hexGlow;
  ctx.fill();
  magicGlow(ctx, opts, sx + 1.6, -20.8, 4.0, m.hexGlow, 1.5);
  ctx.beginPath();
  ctx.arc(sx + 1.6, -20.8, 1.3, 0, Math.PI * 2);
  ctx.fillStyle = m.purpleLit;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.42;
  ctx.stroke();

  // 握杖右臂
  poly(ctx, [[2.4, -14.6], [3.8, -14.2], [5.4, -12.0], [4.2, -11.2], [2.2, -13.2]], m.purpleLit, m.edge, 0.46);
  ctx.restore();

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   8. 骷髅（skeleton · 45 金 · 召唤亡灵）
   双具白骨骷髅兵：清晰肋骨脊柱（实心颈椎，零浮空头）+ 破旧圆铁木盾 + 锯齿锈剑
   ========================================================================= */
function drawSkeletonWarrior(
  ctx: CanvasRenderingContext2D,
  pal: TeamClothPalette,
  m: FantasyEra2Mat,
  front: boolean,
  opts: AngledUnitPaintOpts,
  step?: Step,
  j?: LimbPose,
): void {
  drawGroundShadow(ctx, 1.5, 0.5, 4.2, 1.7);
  // 细瘦胫骨与股骨
  if (step?.weight) {
    walkingLegs(ctx, step, m.edge, m.boneLit, m.boneMid, m.boneShade, 7.6);
  } else {
    strokeSeg(ctx, -1.3, -7.8, -2.0, -0.2, m.edge, 1.85);
    strokeSeg(ctx, -1.3, -7.8, -2.0, -0.2, m.boneMid, 1.05);
    strokeSeg(ctx, 1.2, -7.8, 2.0, -0.1, m.edge, 1.85);
    strokeSeg(ctx, 1.2, -7.8, 2.0, -0.1, m.boneLit, 1.05);
  }

  ctx.save();
  breathe(ctx, opts.idle, !front);
  if (j?.lean) settle(ctx, 0, -8.2, j.lean);

  // 骨盆与破烂阵营腰布
  poly(ctx, [[-2.2, -8.6], [2.1, -8.5], [2.4, -5.8], [-2.3, -6.0]], pal.mid, m.edge, 0.48);
  poly(ctx, [[-2.0, -8.4], [0.1, -8.4], [0.0, -6.0], [-2.1, -6.1]], pal.lit);

  // 实心脊柱与清晰胸肋笼（区别于血肉僵尸）
  const lean = front ? 0.6 : 0.25;
  strokeSeg(ctx, 0.0, -8.4, lean, -16.4, m.edge, 2.0);
  strokeSeg(ctx, 0.0, -8.4, lean, -16.4, m.boneMid, 1.15);
  poly(ctx, [[-2.2 + lean, -14.8], [2.1 + lean, -14.6], [1.7, -10.2], [-1.8, -10.4]], m.boneLit, m.edge, 0.5);
  strokeSeg(ctx, -1.7 + lean, -13.4, 1.6 + lean, -13.3, m.edgeSoft, 0.6);
  strokeSeg(ctx, -1.5 + lean, -12.0, 1.4 + lean, -11.9, m.edgeSoft, 0.6);
  // 阵营肩布条
  poly(ctx, [[-2.3 + lean, -15.0], [-0.4 + lean, -14.9], [1.6, -10.5], [0.5, -10.4]], pal.mid);

  // 骷髅头颅（紧扣实心颈椎，深黑眼窝 + 齿颌）
  const hx = lean * 1.1;
  const hy = -17.4;
  poly(ctx, [
    [hx - 1.7, hy - 1.5], [hx + 1.5, hy - 1.5], [hx + 1.8, hy + 0.3],
    [hx + 1.1, hy + 1.9], [hx - 1.0, hy + 1.9], [hx - 1.8, hy + 0.4],
  ], m.boneLit, m.edge, 0.54);
  ctx.fillStyle = m.edge;
  ctx.fillRect(hx - 0.9, hy - 0.5, 0.85, 0.75);
  ctx.fillRect(hx + 0.45, hy - 0.5, 0.85, 0.75);

  // 骨臂 + 锯齿锈短剑（挥斩）
  ctx.save();
  const slash = (j?.strike ?? 0) * 1.12 - (j?.load ?? 0) * 0.6;
  if (slash) settle(ctx, 1.6 + lean, -14.2, slash);
  strokeSeg(ctx, 1.6 + lean, -14.2, 4.4, -11.6, m.edge, 1.7);
  strokeSeg(ctx, 1.6 + lean, -14.2, 4.4, -11.6, m.boneLit, 0.95);
  poly(ctx, [[4.1, -11.8], [8.8, -17.6], [5.2, -11.0]], m.steelShade, m.edge, 0.45);
  ctx.restore();

  // 残破小圆盾
  ctx.beginPath();
  ctx.ellipse(-2.6, -12.2, 2.8, 3.2, -0.1, 0, Math.PI * 2);
  ctx.fillStyle = m.woodMid;
  ctx.fill();
  ctx.strokeStyle = m.steelShade;
  ctx.lineWidth = 0.85;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(-2.6, -12.2, 1.1, 0, Math.PI * 2);
  ctx.fillStyle = pal.mid;
  ctx.fill();
  ctx.restore();
}

function paintSkeleton(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);
  ctx.save();
  ctx.translate(-3.6, -2.5);
  reactRank(ctx, opts, true);
  ctx.scale(0.94, 0.94);
  drawSkeletonWarrior(ctx, pal, m, false, opts, opts.march?.back, opts.pose?.joints?.back);
  ctx.restore();
  ctx.save();
  ctx.translate(3.3, 1.5);
  reactRank(ctx, opts, false);
  ctx.scale(1.0, 1.0);
  drawSkeletonWarrior(ctx, pal, m, true, opts, opts.march?.front, opts.pose?.joints?.front);
  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   9. 小史莱姆（slimelet · 20 金 · 史莱姆分裂小体）
   两团小巧晶莹胶质果冻滴（体积明显小于大史莱姆，内带气泡与阵营色核）
   ========================================================================= */
function drawTinySlime(
  ctx: CanvasRenderingContext2D,
  pal: TeamClothPalette,
  m: FantasyEra2Mat,
  opts: AngledUnitPaintOpts,
  offset: number,
): void {
  drawGroundShadow(ctx, 0.6, 0.6, 5.4, 2.1, 0.26);
  ctx.save();
  slimeSquash(ctx, opts, offset);
  const grad = ctx.createRadialGradient(-1.6, -5.2, 0.8, 0, -3.2, 6.2);
  grad.addColorStop(0, m.slimeLit);
  grad.addColorStop(0.58, m.slimeMid);
  grad.addColorStop(1, m.slimeShade);

  ctx.beginPath();
  ctx.moveTo(-5.2, 0.0);
  ctx.bezierCurveTo(-5.4, -5.6, -2.4, -8.2, 0.2, -8.0);
  ctx.bezierCurveTo(3.0, -7.8, 5.4, -5.0, 5.2, 0.0);
  ctx.quadraticCurveTo(0, 1.6, -5.2, 0.0);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.52;
  ctx.stroke();

  // 内部阵营色晶核与高光水珠
  ctx.beginPath();
  ctx.arc(0.2, -3.2, 1.7, 0, Math.PI * 2);
  ctx.fillStyle = pal.mid;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(-1.8, -5.4, 1.4, 0.75, -0.45, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.fill();
  ctx.restore();
}

function paintSlimelet(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);
  ctx.save();
  ctx.translate(-4.0, -2.2);
  ctx.scale(0.84, 0.84);
  drawTinySlime(ctx, pal, m, opts, 1.7);
  ctx.restore();
  ctx.save();
  ctx.translate(3.8, 1.6);
  ctx.scale(0.96, 0.96);
  drawTinySlime(ctx, pal, m, opts, 0);
  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   10. 幻象（phantom · 40 金 · 幻术师召唤）
   半透明青蓝灵雾幻影剑士：虚化飘散下摆 + 阵营光边兜帽 + 虚影光刃
   ========================================================================= */
function paintPhantom(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 0.8, 0.8, 6.2, 2.2, 0.16);
  const floatY = opts.idle || opts.march ? Math.sin(flapPhase(opts, 2.6, 0.4)) * 1.3 : 0;
  const shimmer = opts.idle ? 0.78 + 0.12 * Math.sin(opts.idle.wheel * 3.1) : 0.84;
  const j = opts.pose?.joints?.front;

  ctx.save();
  ctx.translate(0, floatY);
  if (j?.lean) settle(ctx, 0, -10.0, j.lean);
  ctx.globalAlpha *= shimmer;

  // 虚化飘散的幽蓝灵雾斗篷下摆（悬空飘动，无实体双脚）
  const bodyGrad = ctx.createLinearGradient(0, -21, 0, 0);
  bodyGrad.addColorStop(0, m.phantomFill);
  bodyGrad.addColorStop(0.65, 'rgba(116, 190, 224, 0.44)');
  bodyGrad.addColorStop(1, 'rgba(116, 190, 224, 0.06)');

  ctx.beginPath();
  ctx.moveTo(-3.4, -16.8);
  ctx.quadraticCurveTo(0.2, -18.2, 3.6, -16.4);
  ctx.quadraticCurveTo(5.2, -9.2, 3.8, -1.6);
  ctx.lineTo(1.6, -4.2);
  ctx.lineTo(0.0, -0.6);
  ctx.lineTo(-2.0, -4.4);
  ctx.lineTo(-4.4, -1.4);
  ctx.quadraticCurveTo(-5.0, -9.6, -3.4, -16.8);
  ctx.closePath();
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  ctx.strokeStyle = m.phantomEdge;
  ctx.lineWidth = 0.65;
  ctx.stroke();

  // 阵营幻光肩带（清晰识阵营）
  poly(ctx, [[-3.4, -16.6], [3.4, -16.2], [2.4, -12.6], [-2.8, -12.8]], pal.lit, m.phantomEdge, 0.45);

  // 实心连领兜帽头颅与亮眼
  poly(ctx, [
    [-2.4, -16.4], [-2.2, -20.6], [0.2, -22.2], [2.4, -20.4], [2.3, -16.4],
  ], m.phantomFill, m.phantomEdge, 0.6);
  poly(ctx, [[-1.3, -19.8], [1.4, -19.8], [1.6, -17.2], [-1.3, -17.2]], 'rgba(24, 48, 66, 0.72)');
  ctx.fillStyle = '#e8fbff';
  ctx.fillRect(-0.7, -18.8, 0.85, 0.6);
  ctx.fillRect(0.55, -18.8, 0.85, 0.6);

  // 幻光长剑（透明晶刃挥斩）
  ctx.save();
  const slash = (j?.strike ?? 0) * 1.12 - (j?.load ?? 0) * 0.58;
  if (slash) settle(ctx, 2.8, -13.2, slash);
  poly(ctx, [[2.6, -13.6], [10.6, -21.8], [9.6, -18.4], [3.6, -12.2]], 'rgba(210, 246, 255, 0.86)', m.phantomEdge, 0.55);
  ctx.restore();

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   11. 土墙（earth-wall · 40 金 · 建筑 · 甲 8 · 土元素召唤）
   拔地而起的粗犷岩土掩体壁垒：多层黄土岩块交错叠起 + 阵营石刻旗标
   ========================================================================= */
function paintEarthWall(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.2, 1.4, 13.0, 5.2, 0.34);

  // 底部翻起土丘基座
  poly(ctx, [
    [-12.2, 1.6], [-10.6, -2.8], [10.4, -2.8], [12.4, 1.6], [6.0, 3.4], [-6.2, 3.4],
  ], m.earthShade, m.edge, 0.58);
  poly(ctx, [[-11.8, 1.4], [-10.2, -2.4], [0.4, -2.4], [-0.4, 3.1], [-6.0, 3.2]], m.earthMid);

  // 三块参差拔地而起的主体厚岩土壁（厚实硬朗，呼应 8 甲障碍）
  // 左侧大岩柱
  poly(ctx, [
    [-10.4, 1.4], [-9.2, -13.4], [-4.2, -15.6], [-1.8, -12.0], [-2.2, 2.4],
  ], m.stoneMid, m.edge, 0.62);
  poly(ctx, [[-10.2, 1.2], [-9.0, -13.2], [-4.2, -15.3], [-4.8, 2.0]], m.stoneLit);
  // 中央最高主岩壁
  poly(ctx, [
    [-4.6, 2.6], [-3.8, -17.2], [1.6, -19.0], [5.4, -15.4], [4.8, 2.6],
  ], m.earthMid, m.edge, 0.64);
  poly(ctx, [[-4.4, 2.4], [-3.6, -17.0], [1.4, -18.7], [0.6, 2.5]], m.earthLit);
  poly(ctx, [[1.4, -18.7], [5.2, -15.2], [4.6, 2.4], [0.8, 2.4]], m.earthShade);
  // 右侧错落岩墩
  poly(ctx, [
    [3.4, 2.2], [4.2, -11.8], [8.8, -13.4], [10.6, -9.8], [10.2, 1.6],
  ], m.stoneMid, m.edge, 0.6);
  poly(ctx, [[3.6, 2.0], [4.4, -11.6], [8.6, -13.1], [7.2, 1.9]], m.stoneLit);
  poly(ctx, [[8.6, -13.1], [10.4, -9.7], [10.0, 1.5], [7.4, 1.8]], m.stoneShade);

  // 岩壁裂纹与阵营标识布条（微风轻拂）
  strokeSeg(ctx, -2.0, -14.2, -0.4, -9.2, m.earthShade, 0.65);
  strokeSeg(ctx, 2.4, -12.4, 3.2, -6.2, m.edgeSoft, 0.6);
  poly(ctx, flutter(opts.idle, [[-1.6, -12.8], [2.4, -12.6], [2.0, -7.2], [0.4, -5.8], [-1.4, -7.4]], true), pal.mid, m.edgeSoft, 0.45);
  poly(ctx, flutter(opts.idle, [[-1.4, -12.6], [0.4, -12.6], [0.3, -6.1], [-1.2, -7.4]], true), pal.lit);

  ctx.restore();
}

export const FANTASY_ERA2A_UNIT_SPECS: Readonly<Record<string, Era1UnitSpec>> = {
  swordsman: { paint: paintSwordsman, ringRx: 10.4, ringRy: 4.5, barY: 4.6, hitTop: 26 },
  'elite-cavalry': { paint: paintEliteCavalry, ringRx: 12.6, ringRy: 5.3, barY: 5.4, hitTop: 29 },
  ranger: { paint: paintRanger, ringRx: 10.4, ringRy: 4.5, barY: 4.6, hitTop: 26 },
  priest: { paint: paintPriest, ringRx: 10.8, ringRy: 4.7, barY: 4.8, hitTop: 28 },
  thief: { paint: paintThief, ringRx: 10.2, ringRy: 4.4, barY: 4.5, hitTop: 24 },
  bard: { paint: paintBard, ringRx: 10.6, ringRy: 4.6, barY: 4.8, hitTop: 27 },
  witch: { paint: paintWitch, ringRx: 10.8, ringRy: 4.7, barY: 4.8, hitTop: 28 },
  skeleton: { paint: paintSkeleton, ringRx: 10.2, ringRy: 4.4, barY: 4.5, hitTop: 24 },
  slimelet: { paint: paintSlimelet, ringRx: 9.8, ringRy: 4.1, barY: 4.2, hitTop: 15 },
  phantom: { paint: paintPhantom, ringRx: 10.2, ringRy: 4.4, barY: 4.6, hitTop: 26 },
  'earth-wall': { paint: paintEarthWall, ringRx: 12.8, ringRy: 5.5, barY: 6.0, hitTop: 24 },
};
