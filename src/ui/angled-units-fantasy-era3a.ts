/**
 * 「奇想」（Fantasy）时代 3（精锐高魔/重装冷兵阶）前 14 个单位：
 * 骑士团精锐（8）+ 荒兽巨怪与空兽（6）的斜俯视 3D 微缩绘制模块。
 *
 * 严格遵循：
 * - 较时代 2 链甲明显升级为精钢半板甲/全马铠、奥术水晶杖与巨型荒兽体格，同时仍为时代 4~6 的
 *   国王、皇家守卫、神圣骑士长、至尊法师、天使、圣剑勇者与巨龙预留顶阶华丽度；
 * - 所有人形腰胯与腿部实心衔接、头盔与护颈紧扣零悬空；
 * - 狮鹫骑士、石像鬼、鹰身女妖的双翼严格遵守 3/4 透视同向对称规律。
 */

import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';
import type { Era1UnitSpec } from './angled-units-era1.ts';
import { reactRank } from './combat-reaction.ts';
import { walkingLegs } from './march.ts';
import { breathe } from './idle.ts';
import { drawQuadrupedLeg, drawWingGust, frontWingPt, magicGlow, quadrupedGait, sideWingPt, wingStroke, type WingKinematics } from './combat-fantasy.ts';
import {
  drawGroundShadow,
  getEra2FantasyMat,
  poly,
  strokeSeg,
  type FantasyEra2Mat,
} from './angled-units-fantasy-era2a.ts';

function drawFaceNeck(ctx: CanvasRenderingContext2D, m: FantasyEra2Mat, hx: number, hy: number): void {
  poly(ctx, [[hx - 0.9, hy + 1.0], [hx + 0.9, hy + 1.0], [hx + 1.0, hy + 3.0], [hx - 1.0, hy + 3.0]], m.skinShade);
  poly(ctx, [
    [hx - 1.6, hy - 1.3], [hx + 1.5, hy - 1.3], [hx + 1.8, hy + 0.5],
    [hx + 0.9, hy + 2.0], [hx - 1.1, hy + 2.0], [hx - 1.7, hy + 0.5],
  ], m.skinLit, m.edge, 0.52);
  poly(ctx, [[hx + 0.2, hy - 1.1], [hx + 1.4, hy - 1.1], [hx + 1.6, hy + 0.5], [hx + 0.8, hy + 1.8], [hx + 0.1, hy + 1.8]], m.skinShade);
}

/* =========================================================================
   1. 皇家骑兵（royal-cavalry · 235 金 · 攻 38 / 甲 8 / 冲锋）
   全幅鎏金阵营锦缎马衣 + 亮钢马铠护额 + 封闭尖顶羽盔重骑 + 鎏金长骑枪与双尾王旗
   ========================================================================= */
function paintRoyalCavalry(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const q = quadrupedGait(opts, { style: 'horse', hipX: [-7.6, -5.7, 5.1, 6.1], hipY: -6.0, groundY: [-0.55, 1.0], reach: 1.02 });
  const f = opts.pose?.joints?.front;
  const thrust = f ? f.strike * 7.2 - f.load * 3.0 : 0;
  const fl = (opts.idle?.wind ?? 0);
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.0 + q.surgeX * 0.4, 1.3, 12.2 * q.shadowScale, 4.5 * q.shadowScale);

  const beginBody = () => {
    ctx.save();
    if (q.active) {
      ctx.translate(q.surgeX, q.bob);
      ctx.translate(0, -9.5);
      ctx.rotate(q.pitch);
      ctx.translate(0, 9.5);
    } else {
      breathe(ctx, opts.idle);
    }
  };

  // 马尾
  beginBody();
  ctx.save();
  ctx.translate(-9.8, -11.8);
  ctx.rotate(fl * 0.14 + q.tailSwing);
  ctx.translate(9.8, 11.8);
  poly(ctx, [[-9.8, -11.8], [-14.2, -9.4], [-14.8, -5.6], [-12.2, -6.6], [-10.4, -9.6]], m.hairDark, m.edge, 0.5);
  ctx.restore();
  ctx.restore();

  // 远侧马腿（真四拍双节奔袭腿）
  if (q.active) {
    drawQuadrupedLeg(ctx, q.legs[0], m.edge, m.horseShade, m.hairDark, 2.3, 1.48);
    drawQuadrupedLeg(ctx, q.legs[2], m.edge, m.horseShade, m.hairDark, 2.3, 1.48);
  } else {
    poly(ctx, [[-8.6, -6.4], [-6.6, -6.4], [-8.4, -0.8], [-9.8, -1.0]], m.horseShade, m.edge, 0.5);
    poly(ctx, [[4.0, -6.4], [6.2, -6.4], [9.6, -2.2], [7.8, -1.3]], m.horseShade, m.edge, 0.5);
  }

  // 战马躯干 + 华丽垂地皇家阵营大马衣
  beginBody();
  poly(ctx, [[-10.2, -13.0], [8.8, -12.6], [8.0, -5.8], [-8.6, -5.8]], m.horseMid, m.edge, 0.58);
  poly(ctx, [
    [-10.4, -12.8], [8.6, -12.4], [9.6, -5.6], [5.4, -4.6], [2.4, -6.6], [-3.2, -6.6], [-6.2, -4.6], [-10.8, -5.8],
  ], pal.mid, m.edge, 0.56);
  poly(ctx, [[-10.0, -12.6], [0.4, -12.6], [-0.4, -6.5], [-6.0, -4.8], [-10.5, -5.9]], pal.lit);
  // 马衣鎏金流苏滚边
  ctx.beginPath();
  ctx.moveTo(-10.6, -5.9);
  ctx.lineTo(-6.2, -4.8);
  ctx.lineTo(-3.2, -6.8);
  ctx.lineTo(2.4, -6.8);
  ctx.lineTo(5.4, -4.8);
  ctx.lineTo(9.4, -5.7);
  ctx.strokeStyle = m.goldLit;
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.restore();

  // 近侧马腿
  if (q.active) {
    drawQuadrupedLeg(ctx, q.legs[1], m.edge, m.horseLit, m.hairDark, 2.4, 1.54);
    drawQuadrupedLeg(ctx, q.legs[3], m.edge, m.horseLit, m.hairDark, 2.4, 1.54);
  } else {
    poly(ctx, [[-6.8, -5.6], [-4.6, -5.6], [-5.0, 0.9], [-7.0, 0.9]], m.horseLit, m.edge, 0.52);
    poly(ctx, [[5.0, -5.6], [7.2, -5.8], [10.4, -2.8], [8.6, -1.4], [7.0, 0.8], [5.4, 0.6], [6.6, -2.4]], m.horseLit, m.edge, 0.52);
  }

  // 亮钢马颈护甲与皇家全板甲骑士
  beginBody();
  ctx.save();
  ctx.translate(7.4, -12.6);
  ctx.rotate(q.neckPitch + (!q.active && opts.idle ? Math.sin(opts.idle.wheel * 1.4) * 0.035 : 0));
  ctx.translate(-7.4, 12.6);
  poly(ctx, [[4.6, -13.0], [8.0, -19.8], [11.8, -18.8], [10.0, -11.4]], m.steelMid, m.edge, 0.56);
  poly(ctx, [[5.0, -13.0], [8.0, -19.4], [9.8, -18.8], [7.6, -12.2]], m.steelLit);
  poly(ctx, [[8.0, -19.8], [11.6, -19.2], [14.0, -15.4], [12.0, -14.2], [9.0, -16.0]], m.steelLit, m.edge, 0.54);
  strokeSeg(ctx, 10.6, -19.0, 13.6, -15.5, m.goldLit, 0.65);
  // 马额小羽冠
  poly(ctx, [[8.6, -19.6], [7.2, -22.2], [9.6, -20.6]], pal.lit, m.edgeSoft, 0.36);
  ctx.restore();

  // 皇家全板甲骑士（冲锋前倾压枪）
  poly(ctx, [[-1.8, -13.2], [1.6, -13.0], [2.2, -7.2], [-0.4, -7.2]], m.steelLit, m.edge, 0.5);
  ctx.save();
  if (q.riderLean || q.riderBob) {
    ctx.translate(0, -13.0 + q.riderBob);
    ctx.rotate(q.riderLean);
    ctx.translate(0, 13.0);
  }
  ctx.save();
  ctx.translate(-2.6, -20.0);
  ctx.rotate(fl * 0.16 + q.tailSwing * 0.6);
  ctx.translate(2.6, 20.0);
  poly(ctx, [[-2.6, -20.0], [-8.4, -17.4], [-7.4, -12.8], [-2.6, -13.6]], pal.mid, m.edge, 0.48);
  poly(ctx, [[-2.6, -19.8], [-7.6, -17.4], [-4.8, -15.6], [-2.5, -16.2]], pal.lit);
  ctx.restore();
  poly(ctx, [[-3.0, -20.2], [2.8, -19.6], [2.4, -12.6], [-2.8, -12.8]], m.steelLit, m.edge, 0.58);
  poly(ctx, [[-1.6, -19.4], [1.6, -19.2], [1.4, -13.0], [-1.6, -13.2]], pal.mid);
  strokeSeg(ctx, -1.6, -19.2, 1.4, -13.2, m.goldLit, 0.6);

  // 实心钢护颈 + 封闭全盔 + 华丽高羽缨
  poly(ctx, [[-1.2, -21.0], [1.6, -20.8], [1.8, -19.4], [-1.4, -19.6]], m.steelShade, m.edge, 0.44);
  ctx.save();
  ctx.translate(-0.2, -25.4);
  ctx.rotate(fl * 0.18 + q.tailSwing * 0.5);
  ctx.translate(0.2, 25.4);
  poly(ctx, [[-0.2, -25.4], [-4.8, -26.4], [-6.6, -23.4], [-3.6, -23.0], [-0.8, -23.6]], pal.lit, m.edge, 0.44);
  ctx.restore();
  poly(ctx, [
    [-1.9, -22.6], [-1.5, -24.8], [0.4, -26.0], [2.2, -24.4], [2.8, -22.4], [1.4, -20.8], [-1.4, -20.8],
  ], m.steelLit, m.edge, 0.56);
  strokeSeg(ctx, 0.6, -22.8, 2.4, -22.5, m.ironDark, 0.72);
  strokeSeg(ctx, -0.2, -25.6, 1.8, -24.4, m.goldLit, 0.5);

  // 鎏金圆锥护手皇家重骑枪 + 双尾王旗
  ctx.save();
  ctx.translate(thrust, -thrust * 0.28);
  if (f) {
    ctx.translate(2.6, -17.6);
    ctx.rotate(f.strike * 0.14 - f.load * 0.12);
    ctx.translate(-2.6, 17.6);
  }
  const lx0 = -6.2;
  const ly0 = -15.4;
  const lx1 = 17.6;
  const ly1 = -23.0;
  poly(ctx, [[15.2, -22.2], [9.6, -23.4 + fl * 1.1], [11.2, -21.8 + fl * 0.7], [9.2, -20.4 + fl * 1.2], [14.8, -21.2]], pal.lit, m.goldLit, 0.48);
  strokeSeg(ctx, lx0, ly0, lx1, ly1, m.edge, 2.1);
  strokeSeg(ctx, lx0, ly0, lx1, ly1, m.steelLit, 1.15);
  poly(ctx, [[1.8, -19.2], [5.4, -18.8], [2.6, -16.2]], m.goldLit, m.edge, 0.48);
  poly(ctx, [[lx1 - 0.5, ly1 - 0.4], [lx1 + 4.4, ly1 - 1.6], [lx1 + 0.5, ly1 + 0.9]], m.steelLit, m.edge, 0.48);
  ctx.restore();

  // 皇家鎏金纹章大盾
  poly(ctx, [[0.2, -17.4], [3.8, -17.2], [3.5, -13.4], [1.8, -11.2], [0.0, -13.6]], pal.mid, m.goldLit, 0.85);
  poly(ctx, [[0.5, -17.0], [1.9, -17.0], [1.8, -11.8], [0.3, -13.7]], pal.lit);
  ctx.restore();

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   2. 超级重骑（cataphract · 205 金 · 甲 9 / 重甲难行）
   全身铁鳞重马铠（铁甲包覆马身、马胸与马首，重装坦克感，显著区别于华丽羽饰皇家骑兵）
   ========================================================================= */
function paintCataphract(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const q = quadrupedGait(opts, { style: 'heavy', hipX: [-7.5, -5.4, 5.6, 6.2], hipY: -5.8, groundY: [-0.45, 1.05] });
  const f = opts.pose?.joints?.front;
  const thrust = f ? f.strike * 6.8 - f.load * 2.8 : 0;
  const fl = (opts.idle?.wind ?? 0);
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.0 + q.surgeX * 0.35, 1.3, 12.6 * q.shadowScale, 4.7 * q.shadowScale);

  const beginBody = () => {
    ctx.save();
    if (q.active) {
      ctx.translate(q.surgeX, q.bob);
      ctx.translate(0, -9.5);
      ctx.rotate(q.pitch);
      ctx.translate(0, 9.5);
    } else {
      breathe(ctx, opts.idle);
    }
  };

  // 远侧粗壮重战马腿（沉重有力四拍铁蹄踏地）
  if (q.active) {
    drawQuadrupedLeg(ctx, q.legs[0], m.edge, m.steelShade, m.ironDark, 2.55, 1.75);
    drawQuadrupedLeg(ctx, q.legs[2], m.edge, m.steelShade, m.ironDark, 2.55, 1.75);
  } else {
    poly(ctx, [[-8.6, -6.0], [-6.4, -6.0], [-7.8, -0.6], [-9.4, -0.8]], m.steelShade, m.edge, 0.52);
    poly(ctx, [[4.4, -6.0], [6.8, -6.0], [8.8, -1.0], [7.0, -0.8]], m.steelShade, m.edge, 0.52);
  }

  // 全覆铁甲重装马铠躯干
  beginBody();
  poly(ctx, [
    [-10.8, -13.4], [9.4, -12.8], [10.4, -5.2], [-10.8, -5.4],
  ], m.steelMid, m.edge, 0.64);
  poly(ctx, [[-10.4, -13.0], [1.4, -13.0], [0.8, -5.6], [-10.4, -5.8]], m.steelLit);
  for (const ry of [-10.6, -8.4, -6.6]) {
    strokeSeg(ctx, -10.2, ry, 9.6, ry + 0.2, m.ironDark, 0.52);
  }
  poly(ctx, [[-4.8, -13.4], [3.6, -13.2], [3.4, -8.4], [-4.8, -8.6]], pal.mid, m.edge, 0.52);
  poly(ctx, [[-4.6, -13.2], [-0.4, -13.2], [-0.6, -8.6], [-4.6, -8.8]], pal.lit);
  ctx.restore();

  // 近侧重战马腿
  if (q.active) {
    drawQuadrupedLeg(ctx, q.legs[1], m.edge, m.steelMid, m.ironDark, 2.65, 1.82);
    drawQuadrupedLeg(ctx, q.legs[3], m.edge, m.steelLit, m.ironDark, 2.65, 1.82);
  } else {
    poly(ctx, [[-6.6, -5.4], [-4.2, -5.4], [-4.6, 1.0], [-6.8, 1.0]], m.steelMid, m.edge, 0.54);
    poly(ctx, [[5.0, -5.4], [7.4, -5.4], [8.2, 1.0], [6.0, 1.0]], m.steelLit, m.edge, 0.54);
  }

  // 厚重全钢马颈甲与具装骑手
  beginBody();
  ctx.save();
  ctx.translate(7.8, -12.6);
  ctx.rotate(q.neckPitch * 0.8 + (!q.active && opts.idle ? Math.sin(opts.idle.wheel * 1.2) * 0.025 : 0));
  ctx.translate(-7.8, 12.6);
  poly(ctx, [[5.0, -13.2], [8.6, -19.6], [12.4, -18.4], [10.6, -11.2]], m.steelMid, m.edge, 0.58);
  poly(ctx, [[8.6, -19.6], [12.4, -18.8], [14.2, -14.8], [12.0, -13.8], [9.2, -15.6]], m.steelLit, m.edge, 0.56);
  ctx.restore();

  // 重甲具装骑手
  poly(ctx, [[-2.0, -13.0], [1.8, -13.0], [2.2, -7.0], [-0.8, -7.0]], m.steelShade, m.edge, 0.5);
  ctx.save();
  if (q.riderLean || q.riderBob) {
    ctx.translate(0, -13.0 + q.riderBob);
    ctx.rotate(q.riderLean);
    ctx.translate(0, 13.0);
  }
  poly(ctx, [[-3.6, -20.4], [3.4, -19.8], [2.8, -12.4], [-3.2, -12.6]], m.steelMid, m.edge, 0.62);
  poly(ctx, [[-3.4, -20.2], [0.4, -20.0], [0.2, -12.6], [-3.0, -12.8]], m.steelLit);
  poly(ctx, [[-4.4, -20.4], [-1.0, -20.2], [-1.0, -16.8], [-4.4, -17.2]], m.steelLit, m.edge, 0.54);
  poly(ctx, [[-1.6, -18.8], [2.0, -18.6], [1.8, -13.4], [-1.6, -13.6]], pal.mid);

  // 实心重钢护颈 + 具装铁面圆顶尖盔
  poly(ctx, [[-1.6, -21.2], [1.8, -21.0], [2.2, -19.4], [-2.0, -19.6]], m.ironDark, m.edge, 0.48);
  poly(ctx, [
    [-2.2, -22.2], [-2.0, -24.8], [0.2, -26.8], [2.2, -24.6], [2.3, -22.2], [1.4, -20.6], [-1.4, -20.6],
  ], m.steelMid, m.edge, 0.58);
  poly(ctx, [[-1.9, -24.6], [0.2, -26.4], [0.4, -21.0], [-1.8, -21.2]], m.steelLit);
  strokeSeg(ctx, -0.6, -22.6, 1.8, -22.6, m.ironDark, 0.72);
  poly(ctx, [[0.1, -26.6], [-2.8, -25.4 + fl * 0.8], [-2.2, -24.2 + fl * 0.8], [0.2, -25.6]], pal.lit);

  // 重型全铁具装长矛（Kontos）+ 身侧重型方形铁盾
  ctx.save();
  ctx.translate(thrust, -thrust * 0.25);
  if (f) {
    ctx.translate(2.0, -17.4);
    ctx.rotate(f.strike * 0.14 - f.load * 0.12);
    ctx.translate(-2.0, 17.4);
  }
  strokeSeg(ctx, -7.2, -14.8, 17.8, -21.4, m.edge, 2.25);
  strokeSeg(ctx, -7.2, -14.8, 17.8, -21.4, m.steelMid, 1.25);
  poly(ctx, [[17.2, -21.8], [21.6, -22.6], [18.0, -20.4]], m.steelLit, m.edge, 0.48);
  ctx.restore();

  poly(ctx, [[-0.6, -17.8], [3.6, -17.6], [3.6, -11.4], [-0.6, -11.6]], m.steelMid, m.edge, 0.58);
  poly(ctx, [[0.0, -17.2], [3.0, -17.0], [3.0, -12.0], [0.0, -12.2]], pal.mid);
  strokeSeg(ctx, 1.5, -17.2, 1.5, -12.0, m.steelLit, 0.65);
  ctx.restore();

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   3. 法师（mage · 150 金 · 奥术魔攻 18）
   单体优雅奥术长袍学者：阵营金纹法袍 + 星蓝披肩 + 银蓝奥术晶球法杖（克制星环微晕）
   ========================================================================= */
function paintMage(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const f = opts.pose?.joints?.front;
  const cast = f ? f.aim * 0.2 + f.release * 0.24 - f.load * 0.12 : 0;
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.4, 0.7, 6.4, 2.5);

  ctx.save();
  breathe(ctx, opts.idle);
  if (opts.march) ctx.rotate(Math.sin(opts.march.front.phase) * 0.05 * opts.march.front.weight);

  // 飘逸层叠奥术长袍（外层深蓝灰 + 内衬阵营金纹）
  poly(ctx, [[-3.4, -15.8], [3.4, -15.6], [5.0, -0.2], [-5.0, -0.2]], pal.mid, m.edge, 0.58);
  poly(ctx, [[-3.2, -15.6], [0.3, -15.5], [0.1, -0.4], [-4.6, -0.4]], pal.lit);
  poly(ctx, [[1.4, -15.5], [3.2, -15.4], [4.6, -0.4], [1.8, -0.4]], pal.shade);
  // 中央星蓝法袍内衬与金边
  poly(ctx, [[-1.5, -15.6], [1.5, -15.6], [2.1, -0.4], [-2.1, -0.4]], m.clothLit, m.goldMid, 0.45);
  // 宽大金边法袍高领披肩
  poly(ctx, [[-4.5, -16.0], [4.3, -15.8], [4.8, -12.2], [2.2, -11.0], [-2.4, -11.2], [-4.8, -12.4]], m.purpleMid, m.goldLit, 0.52);

  // 实心高领脖颈 + 学者头颅 + 优雅尖顶奥术帽（区别于女巫暗弯帽）
  const hx = 0.0;
  const hy = -18.2;
  drawFaceNeck(ctx, m, hx, hy);
  poly(ctx, [[-3.8, hy - 1.2], [3.8, hy - 1.2], [2.6, hy - 2.0], [-2.6, hy - 2.0]], pal.shade, m.edge, 0.48);
  poly(ctx, [[-2.3, hy - 1.6], [0.2, hy - 6.8], [2.3, hy - 1.6]], pal.mid, m.edge, 0.52);
  poly(ctx, [[-2.1, hy - 2.0], [2.1, hy - 2.0], [2.2, hy - 1.3], [-2.1, hy - 1.3]], m.goldLit);

  // 银蓝奥术晶球法杖（顶部悬浮晶球 + 清晰淡青星环）
  const sx = 6.0;
  ctx.save();
  ctx.translate(3.4, -13.6);
  ctx.rotate(cast);
  ctx.translate(-3.4, 13.6);
  strokeSeg(ctx, sx - 0.5, 0.2, sx + 0.3, -21.4, m.edge, 2.0);
  strokeSeg(ctx, sx - 0.5, 0.2, sx + 0.3, -21.4, m.steelMid, 1.15);
  // 托爪
  strokeSeg(ctx, sx - 1.2, -21.6, sx + 0.3, -20.2, m.goldLit, 0.75);
  strokeSeg(ctx, sx + 1.8, -21.6, sx + 0.3, -20.2, m.goldLit, 0.75);
  // 奥术晶球微晕
  ctx.beginPath();
  ctx.arc(sx + 0.3, -22.6, 3.8, 0, Math.PI * 2);
  ctx.fillStyle = opts.dim ? 'rgba(130, 170, 190, 0.24)' : 'rgba(92, 198, 255, 0.36)';
  ctx.fill();
  magicGlow(ctx, opts, sx + 0.3, -22.6, 4.6, opts.dim ? '#82aabe' : '#5cc6ff', 0.6);
  ctx.beginPath();
  ctx.ellipse(sx + 0.3, -22.6, 3.5, 1.3, -0.35 + (opts.idle ? Math.sin(opts.idle.wheel * 1.8) * 0.16 : 0), 0, Math.PI * 2);
  ctx.strokeStyle = opts.dim ? '#9eb8c4' : '#9ee6ff';
  ctx.lineWidth = 0.65;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(sx + 0.3, -22.6, 1.55, 0, Math.PI * 2);
  ctx.fillStyle = opts.dim ? '#b2cad4' : '#d6f5ff';
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.42;
  ctx.stroke();
  poly(ctx, [[2.6, -15.0], [4.2, -14.6], [6.0, -12.2], [4.8, -11.4], [2.4, -13.6]], pal.lit, m.edge, 0.46);
  ctx.restore();

  // 左手抬起凝聚微光
  poly(ctx, [[-3.8, -14.8], [-2.4, -14.6], [-4.8, -12.6], [-5.8, -13.6]], pal.mid, m.edge, 0.46);
  ctx.beginPath();
  ctx.arc(-5.6, -13.6, 1.4, 0, Math.PI * 2);
  ctx.fillStyle = opts.dim ? 'rgba(140, 175, 195, 0.4)' : 'rgba(110, 215, 255, 0.72)';
  ctx.fill();
  magicGlow(ctx, opts, -5.6, -13.6, 2.2, opts.dim ? '#8cafc3' : '#6ed7ff', 2.4);

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   4. 刺客（assassin · 135 金 · 攻 26 / 隐身）
   单体凌厉影刃刺客：黑曜暗甲风衣 + 飞扬阵营围巾 + 寒光双曲影刃（腰腿严密实心衔接）
   ========================================================================= */
function paintAssassin(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const f = opts.pose?.joints?.front;
  const slash = f ? f.strike * 1.15 - f.load * 0.48 : 0;
  const fl = (opts.idle?.wind ?? 0);
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.4, 0.6, 6.2, 2.2);

  // 猎豹般疾掠双腿（实心连至腰胯 -10.0）
  if (opts.march) {
    walkingLegs(ctx, opts.march.front, m.edge, m.steelShade, m.ironDark, m.ironDark, 10.0);
  } else {
    poly(ctx, [[-2.4, -10.0], [-0.4, -10.0], [-4.6, -0.4], [-6.2, -0.8]], m.ironDark, m.edge, 0.52);
    poly(ctx, [[0.2, -9.8], [2.4, -9.6], [4.8, -0.2], [2.8, -0.2]], m.steelShade, m.edge, 0.52);
  }

  ctx.save();
  breathe(ctx, opts.idle);
  if (f) ctx.rotate((f.strike - f.load) * 0.14);

  // 飘舞阵营长围巾（尾端高扬，强化高速隐杀动感）
  ctx.save();
  ctx.translate(-1.2, -16.2);
  ctx.rotate(fl * 0.16);
  ctx.translate(1.2, 16.2);
  ctx.beginPath();
  ctx.moveTo(-1.2, -16.2);
  ctx.quadraticCurveTo(-5.8, -18.2, -10.4, -15.6);
  ctx.quadraticCurveTo(-8.2, -14.0, -9.6, -12.2);
  ctx.quadraticCurveTo(-5.4, -13.8, -1.4, -14.0);
  ctx.closePath();
  ctx.fillStyle = pal.mid;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.48;
  ctx.stroke();
  ctx.restore();

  // 修身黑曜暗甲风衣下摆与劲装上身（实心连贯）
  const lean = 1.4;
  poly(ctx, [[-3.0, -10.4], [2.8, -10.0], [3.4, -6.0], [-3.8, -6.6]], m.ironDark, m.edge, 0.52);
  poly(ctx, [[-2.8 + lean, -16.4], [2.8 + lean, -15.8], [2.6, -9.6], [-2.8, -9.8]], m.ironDark, m.edge, 0.56);
  poly(ctx, [[-2.4 + lean, -16.0], [0.4 + lean, -15.8], [0.2, -9.8], [-2.5, -9.9]], m.steelShade);
  // 阵营束腰与斜胸带
  poly(ctx, [[-2.8, -10.6], [2.7, -10.3], [2.7, -9.2], [-2.8, -9.5]], pal.mid);
  poly(ctx, [[-2.4 + lean, -16.2], [2.6 + lean, -15.8], [2.2 + lean, -14.2], [-2.4 + lean, -14.6]], pal.lit);

  // 尖兜帽蒙面头颅（实心入领）
  const hx = lean + 0.5;
  const hy = -18.4;
  drawFaceNeck(ctx, m, hx, hy);
  poly(ctx, [[hx - 1.8, hy + 0.0], [hx + 1.8, hy + 0.0], [hx + 1.5, hy + 2.0], [hx - 1.5, hy + 2.0]], m.ironDark);
  poly(ctx, [
    [hx - 2.6, hy + 0.6], [hx - 2.4, hy - 2.6], [hx + 0.3, hy - 3.6], [hx + 2.2, hy - 1.6], [hx + 1.8, hy - 0.3], [hx - 1.0, hy - 0.6],
  ], m.ironDark, m.edge, 0.54);
  // 锐利目光
  ctx.fillStyle = '#e8f6ff';
  ctx.fillRect(hx + 0.4, hy - 0.3, 0.9, 0.5);

  // 双手寒光反曲刺客长刃（一前一后划出凌厉交叉剪影！）
  ctx.save();
  ctx.translate(2.4 + lean, -14.8);
  ctx.rotate(slash);
  ctx.translate(-(2.4 + lean), 14.8);
  poly(ctx, [[1.6 + lean, -15.2], [3.0 + lean, -14.6], [5.8, -12.6], [4.6, -11.4]], m.steelShade, m.edge, 0.48);
  poly(ctx, [[5.0, -12.4], [12.4, -15.8], [10.8, -13.4], [5.4, -11.4]], m.steelLit, m.edge, 0.46);
  ctx.restore();
  ctx.save();
  ctx.translate(-1.9 + lean, -14.5);
  ctx.rotate(-slash * 0.65);
  ctx.translate(1.9 - lean, 14.5);
  poly(ctx, [[-2.6 + lean, -14.6], [-1.2 + lean, -14.4], [-4.2, -11.4], [-5.4, -12.4]], m.ironDark, m.edge, 0.48);
  poly(ctx, [[-4.8, -12.2], [-11.4, -9.8], [-9.2, -8.6], [-4.2, -11.2]], m.steelLit, m.edge, 0.46);
  ctx.restore();

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   5. 狂战士（berserker · 120 金 · 血 44 / 狂暴）
   双人北欧式赤膊战纹狂战：兽皮毛肩 + 阵营战裙 + 双手持巨型双刃阔斧冲锋
   ========================================================================= */
function drawBerserkerWarrior(
  ctx: CanvasRenderingContext2D,
  pal: TeamClothPalette,
  m: FantasyEra2Mat,
  front: boolean,
  opts: AngledUnitPaintOpts,
): void {
  const limb = front ? opts.pose?.joints?.front : opts.pose?.joints?.back;
  const step = front ? opts.march?.front : opts.march?.back;
  const swing = limb ? limb.strike * 1.16 - limb.load * 0.54 : 0;
  drawGroundShadow(ctx, 1.6, 0.6, 4.9, 1.9);
  ctx.save();
  reactRank(ctx, opts, !front);
  if (step) {
    walkingLegs(ctx, step, m.edge, m.leatherLit, m.leatherMid, m.ironDark, 9.6);
  } else {
    poly(ctx, [[-2.4, -9.6], [-0.4, -9.6], [-2.0, -0.4], [-3.6, -0.5]], m.leatherMid, m.edge, 0.5);
    poly(ctx, [[0.2, -9.6], [2.2, -9.4], [3.0, -0.2], [1.2, -0.2]], m.leatherLit, m.edge, 0.5);
  }

  ctx.save();
  breathe(ctx, opts.idle, !front);
  if (limb) ctx.rotate((limb.strike - limb.load) * 0.12);

  const lean = front ? 0.9 : 0.45;
  // 兽皮战裙（完整包覆腰胯）
  poly(ctx, [[-3.0, -10.2], [2.9, -10.0], [3.3, -6.2], [-3.1, -6.4]], pal.mid, m.edge, 0.54);
  poly(ctx, [[-2.8, -10.0], [0.2, -9.9], [0.0, -6.3], [-2.9, -6.5]], pal.lit);
  // 精壮赤膊肌肉上身 + 阵营战纹 + 兽毛披肩
  poly(ctx, [[-3.1 + lean, -15.6], [2.9 + lean, -15.2], [2.7, -9.4], [-2.8, -9.6]], m.skinLit, m.edge, 0.56);
  poly(ctx, [[0.4 + lean, -15.3], [2.7 + lean, -15.1], [2.5, -9.5], [0.3, -9.5]], m.skinShade);
  strokeSeg(ctx, -2.2 + lean, -14.8, 2.0, -10.4, pal.lit, 1.05);
  poly(ctx, [[-3.6 + lean, -15.8], [3.2 + lean, -15.4], [3.6 + lean, -13.6], [-3.6 + lean, -13.9]], m.leatherDark, m.edge, 0.48);

  const hx = lean + 0.3;
  const hy = -18.0;
  drawFaceNeck(ctx, m, hx, hy);
  // 蓬松狂发 + 阵营战带 + 胡须
  poly(ctx, [[hx - 2.3, hy - 0.8], [hx - 2.2, hy - 3.0], [hx + 0.4, hy - 3.4], [hx + 2.2, hy - 2.0], [hx + 1.8, hy - 0.8]], m.hairDark, m.edge, 0.48);
  poly(ctx, [[hx - 2.1, hy - 1.5], [hx + 1.9, hy - 1.5], [hx + 1.9, hy - 0.7], [hx - 2.1, hy - 0.7]], pal.lit);
  poly(ctx, [[hx - 1.0, hy + 1.0], [hx + 1.6, hy + 1.0], [hx + 0.8, hy + 2.8], [hx - 0.6, hy + 2.6]], m.hairDark);

  // 双臂紧握双阔斧（肌肉双臂实心衔接肩部与斧柄）
  ctx.save();
  ctx.translate(2.4 + lean, -14.6);
  ctx.rotate(swing);
  ctx.translate(-(2.4 + lean), 14.6);
  poly(ctx, [[1.6 + lean, -14.8], [3.0 + lean, -14.4], [4.6, -12.2], [3.4, -11.4]], m.skinLit, m.edge, 0.46);
  strokeSeg(ctx, 2.6, -12.0, 6.8, -21.2, m.woodMid, 1.2);
  poly(ctx, [[5.4, -19.0], [6.8, -21.0], [9.8, -19.8], [8.8, -16.8], [6.0, -17.6]], m.steelLit, m.edge, 0.48);
  ctx.restore();
  ctx.save();
  ctx.translate(-2.4 + lean, -14.6);
  ctx.rotate(-swing * 0.72);
  ctx.translate(2.4 - lean, 14.6);
  poly(ctx, [[-3.2 + lean, -14.8], [-1.8 + lean, -14.6], [-3.4, -12.2], [-4.6, -12.8]], m.skinShade, m.edge, 0.46);
  strokeSeg(ctx, -3.4, -12.6, -6.2, -19.6, m.woodDark, 1.15);
  poly(ctx, [[-5.0, -17.4], [-6.2, -19.4], [-8.8, -18.2], [-7.8, -15.4], [-5.4, -16.2]], m.steelMid, m.edge, 0.48);
  ctx.restore();

  ctx.restore();
  ctx.restore();
}

function paintBerserker(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);
  ctx.save();
  ctx.translate(-3.8, -2.5);
  ctx.scale(0.93, 0.93);
  drawBerserkerWarrior(ctx, pal, m, false, opts);
  ctx.restore();
  ctx.save();
  ctx.translate(3.4, 1.5);
  ctx.scale(1.0, 1.0);
  drawBerserkerWarrior(ctx, pal, m, true, opts);
  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   6. 圣骑士（paladin · 215 金 · 甲 7 / 光系 / 护甲+治疗光环）
   单体银白全覆板甲圣骑：鎏金十字阵营战袍 + 圣洁披风 + 鎏金圣锤与暖光圣盾
   ========================================================================= */
function paintPaladin(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const f = opts.pose?.joints?.front;
  const swing = f ? f.strike * 1.14 - f.load * 0.5 : 0;
  const fl = (opts.idle?.wind ?? 0);
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.4, 0.8, 7.6, 3.0);

  // 圣洁长披风
  ctx.save();
  ctx.translate(-3.6, -18.0);
  ctx.rotate(fl * 0.09);
  ctx.translate(3.6, 18.0);
  poly(ctx, [[-3.6, -18.0], [-7.6, -9.6], [-6.2, -1.0], [3.6, -1.4], [4.2, -17.4]], pal.shade, m.edge, 0.54);
  ctx.restore();

  // 银白全钢护腿（实心连至腰裙 -10.8）
  if (opts.march) {
    walkingLegs(ctx, opts.march.front, m.edge, m.steelLit, m.steelShade, m.ironDark, 10.8);
  } else {
    poly(ctx, [[-3.2, -10.8], [-0.6, -10.8], [-1.8, -0.4], [-4.0, -0.5]], m.steelShade, m.edge, 0.54);
    poly(ctx, [[0.5, -10.8], [3.1, -10.6], [3.8, -0.2], [1.4, -0.2]], m.steelLit, m.edge, 0.54);
  }

  ctx.save();
  breathe(ctx, opts.idle);
  if (f) ctx.rotate((f.strike - f.load) * 0.1);

  // 鎏金滚边阵营战袍裙 + 银白全钢板甲胸铠
  poly(ctx, [[-3.8, -11.4], [3.6, -11.2], [4.2, -5.6], [-4.0, -5.8]], pal.mid, m.goldLit, 0.54);
  poly(ctx, [[-3.6, -11.2], [0.2, -11.1], [0.0, -5.8], [-3.8, -5.9]], pal.lit);

  poly(ctx, [[-3.8, -18.4], [3.6, -18.0], [3.4, -10.8], [-3.6, -11.0]], m.steelLit, m.edge, 0.6);
  poly(ctx, [[-2.0, -17.6], [2.0, -17.4], [1.8, -11.2], [-2.0, -11.4]], pal.mid);
  strokeSeg(ctx, 0.0, -17.2, 0.0, -11.4, m.goldLit, 0.85);
  strokeSeg(ctx, -1.6, -15.2, 1.6, -15.1, m.goldLit, 0.85);

  // 对称银金肩铠
  poly(ctx, [[-4.8, -18.4], [-1.6, -18.6], [-1.6, -15.4], [-4.8, -15.6]], m.steelLit, m.goldMid, 0.54);
  poly(ctx, [[1.6, -18.4], [4.8, -18.0], [4.6, -15.0], [1.6, -15.4]], m.steelMid, m.goldMid, 0.54);

  // 实心钢护颈 + 圣洁金冠全覆战盔 + 淡金光环弧
  poly(ctx, [[-1.5, -19.4], [1.6, -19.2], [1.9, -17.8], [-1.8, -18.0]], m.steelShade, m.edge, 0.46);
  ctx.beginPath();
  ctx.arc(0.0, -21.2, 4.4, 0, Math.PI * 2);
  ctx.fillStyle = m.lightGlow;
  ctx.fill();
  magicGlow(ctx, opts, 0.0, -21.2, 4.8, m.goldLit, 0.4);
  poly(ctx, [
    [-2.1, -21.2], [-1.8, -23.6], [0.1, -24.8], [2.0, -23.4], [2.2, -21.2], [1.4, -19.2], [-1.4, -19.2],
  ], m.steelLit, m.edge, 0.56);
  strokeSeg(ctx, -1.2, -21.4, 1.4, -21.4, m.ironDark, 0.72);
  strokeSeg(ctx, 0.1, -24.4, 0.1, -19.6, m.goldLit, 0.65);

  // 鎏金圣光大战锤（带钢甲护臂握持）
  ctx.save();
  ctx.translate(4.2, -16.4);
  ctx.rotate(swing);
  ctx.translate(-4.2, 16.4);
  poly(ctx, [[2.6, -17.2], [4.2, -16.8], [6.4, -13.4], [5.0, -12.4], [2.4, -15.4]], m.steelLit, m.edge, 0.48);
  strokeSeg(ctx, 4.4, -1.2, 6.8, -22.2, m.edge, 2.2);
  strokeSeg(ctx, 4.4, -1.2, 6.8, -22.2, m.woodMid, 1.25);
  poly(ctx, [[3.6, -24.2], [10.4, -23.4], [10.0, -19.4], [3.2, -20.2]], m.steelLit, m.goldLit, 0.68);
  strokeSeg(ctx, 6.8, -23.8, 6.6, -19.8, m.goldLit, 0.75);
  ctx.restore();

  // 圣骑士金边大鸢形盾
  poly(ctx, [[-5.8, -16.2], [-1.0, -16.0], [-1.4, -9.2], [-3.5, -6.6], [-6.0, -9.4]], pal.mid, m.goldLit, 0.92);
  poly(ctx, [[-5.5, -15.8], [-3.4, -15.8], [-3.5, -7.2], [-5.7, -9.5]], pal.lit);
  strokeSeg(ctx, -3.5, -15.2, -3.5, -7.8, m.goldLit, 0.72);
  strokeSeg(ctx, -5.4, -12.4, -1.5, -12.3, m.goldLit, 0.72);

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   7. 符文守卫（rune-guardian · 165 金 · 甲 6 / 修缮 / 盾墙）
   厚实敦重石铁矮甲守卫：发光青蓝符文塔盾 + 锻造符文石锤
   ========================================================================= */
function paintRuneGuardian(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const runeCol = opts.dim ? '#8eb4c0' : '#4ce0ff';
  const f = opts.pose?.joints?.front;
  const swing = f ? f.strike * 1.1 - f.load * 0.48 : 0;
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.2, 0.8, 7.6, 3.0);

  // 敦厚铁甲双腿与方铁靴（实心接腰）
  if (opts.march) {
    walkingLegs(ctx, opts.march.front, m.edge, m.steelMid, m.steelShade, m.ironDark, 9.8);
  } else {
    poly(ctx, [[-3.6, -9.8], [-0.6, -9.8], [-1.4, -0.4], [-4.2, -0.4]], m.steelShade, m.edge, 0.54);
    poly(ctx, [[0.6, -9.8], [3.6, -9.6], [4.2, -0.2], [1.4, -0.2]], m.steelMid, m.edge, 0.54);
  }

  ctx.save();
  breathe(ctx, opts.idle);
  if (f) ctx.rotate((f.strike - f.load) * 0.08);

  // 宽厚重铁胸甲 + 阵营护裙
  poly(ctx, [[-4.0, -10.4], [3.8, -10.2], [4.2, -5.8], [-4.2, -6.0]], pal.mid, m.edge, 0.54);
  poly(ctx, [[-4.2, -17.4], [4.0, -17.2], [3.8, -9.8], [-4.0, -10.0]], m.stoneMid, m.edge, 0.6);
  poly(ctx, [[-4.0, -17.2], [0.4, -17.1], [0.2, -10.0], [-3.8, -10.1]], m.stoneLit);
  // 胸口发光青蓝符文菱印
  poly(ctx, [[0.0, -15.6], [1.5, -13.8], [0.0, -12.0], [-1.5, -13.8]], runeCol);
  magicGlow(ctx, opts, 0.0, -13.8, 2.8, runeCol, 0.4);

  // 实心重铁领 + 平顶符文桶盔
  poly(ctx, [[-1.8, -18.4], [1.8, -18.2], [2.2, -17.0], [-2.2, -17.2]], m.ironDark);
  poly(ctx, [[-2.4, -22.6], [2.4, -22.6], [2.5, -17.8], [-2.5, -17.8]], m.steelMid, m.edge, 0.58);
  poly(ctx, [[-2.2, -22.4], [0.2, -22.4], [0.1, -18.0], [-2.2, -18.0]], m.steelLit);
  strokeSeg(ctx, -1.6, -20.4, 1.8, -20.4, runeCol, 0.8);

  // 右手锻造符文修缮重锤（带重甲臂衔接）
  ctx.save();
  ctx.translate(4.2, -15.6);
  ctx.rotate(swing);
  ctx.translate(-4.2, 15.6);
  poly(ctx, [[2.8, -16.2], [4.4, -15.8], [6.2, -12.4], [4.8, -11.6], [2.6, -14.4]], m.steelMid, m.edge, 0.48);
  strokeSeg(ctx, 4.6, -5.0, 6.4, -19.6, m.woodDark, 1.35);
  poly(ctx, [[3.8, -21.2], [9.2, -20.8], [9.0, -17.4], [3.6, -17.8]], m.stoneLit, m.edge, 0.54);
  strokeSeg(ctx, 5.2, -19.4, 7.6, -19.2, runeCol, 0.72);
  ctx.restore();

  // 近侧巨型发光符文矩形塔盾（城防修缮守护视觉核心！）
  poly(ctx, [[-6.8, -16.8], [-1.0, -16.6], [-1.2, -3.4], [-6.6, -3.6]], m.stoneMid, m.steelLit, 0.9);
  poly(ctx, [[-6.4, -16.4], [-3.8, -16.3], [-3.9, -3.8], [-6.2, -3.9]], m.stoneLit);
  poly(ctx, [[-5.6, -14.8], [-2.2, -14.7], [-2.3, -5.2], [-5.5, -5.3]], pal.mid);
  // 塔盾发光符文铭刻
  strokeSeg(ctx, -3.9, -13.6, -3.9, -6.4, runeCol, 0.82);
  strokeSeg(ctx, -5.0, -11.4, -2.8, -9.2, runeCol, 0.75);
  strokeSeg(ctx, -2.8, -11.4, -5.0, -9.2, runeCol, 0.75);
  magicGlow(ctx, opts, -3.9, -10.2, 3.0, runeCol, 2.0);

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   8. 狮鹫骑士（griffin-rider · 190 金 · 空 · 移 5 / 视 6）
   四足双翼金狮白鹰狮鹫（严格 3/4 对称高扬羽翼！）+ 轻板甲长枪骑士（清晰区别于黑曜战龙）
   ========================================================================= */
function drawFeatheredWing(ctx: CanvasRenderingContext2D, m: FantasyEra2Mat, near: boolean, w: WingKinematics): void {
  const ox = near ? -1.4 : 0.8;
  const oy = near ? -11.6 : -13.4;
  const ex = near ? -6.6 : -2.6;
  const ey = near ? -20.2 : -22.6;
  const tx = near ? -19.6 : -14.4;
  const ty = near ? -25.8 : -29.2;
  const p = (x: number, y: number): [number, number] => sideWingPt(ox, oy, x, y, w, 24, near ? 1.0 : 0.86);
  const fillTop = near ? m.clothLit : m.clothMid;
  const fillBot = near ? m.goldMid : m.leatherMid;

  const g0 = p(tx, ty);
  const g1 = p(ox, oy);
  const grad = ctx.createLinearGradient(g0[0], g0[1], g1[0], g1[1]);
  grad.addColorStop(0, fillTop);
  grad.addColorStop(0.65, near ? m.clothMid : m.clothShade);
  grad.addColorStop(1, fillBot);

  // 飞羽下拍外展张开、上抬收拢贴合
  const splay = w.animated ? w.spread * (near ? 1.15 : 0.85) : 0;
  ctx.beginPath();
  ctx.moveTo(...p(ox, oy));
  ctx.lineTo(...p(ex, ey));
  ctx.quadraticCurveTo(...p((ex + tx) * 0.5, ty - 2.6 - Math.max(0, splay) * 0.9), ...p(tx, ty));
  ctx.lineTo(...p(tx + 2.6, ty + 4.4 + splay * 0.6));
  ctx.lineTo(...p(tx + 4.4, ty + 4.0));
  ctx.lineTo(...p(tx + 5.6, ty + 7.6 + splay * 0.7));
  ctx.lineTo(...p(tx + 7.8, ty + 7.2));
  ctx.lineTo(...p(tx + 9.2, ty + 10.6 + splay * 0.5));
  ctx.quadraticCurveTo(...p(ox - 4.0, oy - 0.6), ...p(ox - 2.4, oy + 0.6));
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.48;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // 羽毛分层弧纹（随三段关节同步弯曲）
  const e1 = p(ex, ey);
  const f1 = p(tx + 2.4, ty + 3.8 + splay * 0.5);
  const e2 = p(ex + 0.6, ey + 1.8);
  const f2 = p(tx + 5.4, ty + 7.0 + splay * 0.6);
  strokeSeg(ctx, e1[0], e1[1], f1[0], f1[1], m.edgeSoft, 0.42);
  strokeSeg(ctx, e2[0], e2[1], f2[0], f2[1], m.edgeSoft, 0.42);

  if (near && w.gust > 0.08) {
    const tip = p(tx + 4.0, ty + 7.2);
    drawWingGust(ctx, tip[0] + 3.2, tip[1] + 2.4, 6.4, 2.2, w.gust, 'rgba(255, 245, 215, 0.85)', -0.15);
  }
}

function paintGriffinRider(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const f = opts.pose?.joints?.front;
  const w = wingStroke(opts, 3.4, 0.8, 1.0);
  const thrust = f ? f.strike * 6.4 - f.load * 2.6 : 0;
  const fl = (opts.idle?.wind ?? 0);
  ctx.save();
  ctx.scale(opts.facing, 1);

  // 空中展翼投影（随振翅升力动态缩放）
  const sy = opts.airborne ? 10.2 : 1.0;
  drawGroundShadow(ctx, 1.2, sy, 10.8 * w.shadowScale, 3.6 * w.shadowScale, opts.airborne ? 0.22 : 0.32);

  ctx.save();
  ctx.translate(f ? (f.strike - f.load) * 2.8 : 0, w.lift);
  ctx.rotate((f ? (f.strike - f.load) * 0.12 : 0) + w.pitch);

  // 1. 远侧白金羽翼（三段关节同步振翅）
  drawFeatheredWing(ctx, m, false, w);

  // 2. 狮尾 + 远侧后狮腿与前鹰爪
  ctx.save();
  ctx.translate(-6.6, -10.8);
  ctx.rotate(fl * 0.14);
  ctx.translate(6.6, 10.8);
  ctx.beginPath();
  ctx.moveTo(-6.6, -10.8);
  ctx.quadraticCurveTo(-12.6, -9.8, -15.8, -13.4);
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.strokeStyle = m.goldMid;
  ctx.lineWidth = 0.9;
  ctx.stroke();
  poly(ctx, [[-15.2, -13.0], [-17.4, -14.8], [-16.6, -12.2]], m.leatherDark);
  ctx.restore();

  poly(ctx, [[-6.0, -9.0], [-4.2, -9.0], [-6.8, -4.2], [-8.0, -4.6]], m.goldShade, m.edge, 0.46);
  poly(ctx, [[4.6, -9.4], [6.4, -9.2], [8.6, -5.0], [7.2, -4.4]], m.goldShade, m.edge, 0.46);

  // 3. 金褐狮身 + 素白鹰胸羽领 + 阵营鞍毯
  poly(ctx, [
    [-7.4, -11.8], [-1.0, -13.2], [5.8, -12.8], [7.8, -9.8], [6.0, -7.2], [-6.6, -7.8],
  ], m.goldMid, m.edge, 0.58);
  poly(ctx, [[0.8, -13.0], [6.4, -12.6], [8.0, -9.8], [5.6, -7.4], [1.4, -8.2]], m.clothLit, m.edgeSoft, 0.45);
  poly(ctx, [[-4.4, -13.0], [2.6, -12.8], [2.4, -8.4], [-4.4, -8.6]], pal.mid, m.edge, 0.48);
  poly(ctx, [[-4.2, -12.8], [-0.4, -12.8], [-0.6, -8.6], [-4.2, -8.7]], pal.lit);

  // 4. 素白猛禽鹰首 + 金黄弯钩鹰喙 + 竖耳羽簇
  poly(ctx, [[5.4, -12.8], [8.2, -17.6], [11.4, -16.8], [9.2, -10.8]], m.clothLit, m.edge, 0.54);
  poly(ctx, [[7.8, -17.6], [6.4, -19.8], [9.2, -17.8]], m.clothLit, m.edge, 0.42);
  poly(ctx, [[10.6, -17.2], [14.6, -15.6], [13.8, -13.6], [10.4, -14.8]], m.goldLit, m.edge, 0.48);
  ctx.fillStyle = m.ironDark;
  ctx.fillRect(10.0, -16.4, 0.85, 0.65);

  // 5. 近侧狮后爪与金黄前鹰爪
  poly(ctx, [[-4.0, -8.8], [-2.0, -8.8], [-4.4, -4.0], [-5.8, -4.4]], m.goldLit, m.edge, 0.48);
  poly(ctx, [[3.4, -9.2], [5.4, -9.0], [7.2, -4.8], [5.8, -4.2]], m.goldLit, m.edge, 0.48);

  // 6. 狮鹫轻板甲骑士（与龙骑兵拉开档次：露面半盔 + 简洁战矛）
  poly(ctx, [[-1.6, -13.0], [1.4, -12.8], [1.8, -8.6], [-0.6, -8.6]], m.steelMid, m.edge, 0.46);
  poly(ctx, [[-2.4, -19.2], [2.4, -18.8], [2.0, -12.8], [-2.2, -13.0]], m.steelLit, m.edge, 0.54);
  poly(ctx, [[-1.4, -18.6], [1.4, -18.4], [1.2, -13.0], [-1.4, -13.2]], pal.mid);
  drawFaceNeck(ctx, m, 0.4, -21.0);
  poly(ctx, [[-1.7, -21.6], [-1.5, -23.6], [0.5, -24.8], [2.2, -23.2], [2.1, -21.4]], m.steelLit, m.edge, 0.52);
  // 骑矛与小燕尾旗（避开鹰头）
  ctx.save();
  ctx.translate(thrust, -thrust * 0.25);
  strokeSeg(ctx, -3.6, -16.0, 16.4, -21.8, m.edge, 1.85);
  strokeSeg(ctx, -3.6, -16.0, 16.4, -21.8, m.woodLit, 1.0);
  poly(ctx, [[14.8, -21.4], [10.4, -22.2 + fl * 0.9], [11.6, -20.8 + fl * 0.6], [10.0, -19.8 + fl * 0.9], [14.4, -20.6]], pal.lit, m.edgeSoft, 0.38);
  poly(ctx, [[16.0, -22.1], [19.6, -22.8], [16.6, -21.0]], m.steelLit, m.edge, 0.44);
  ctx.restore();

  // 7. 近侧高扬白金羽翼（与远翼同向同步，爆发下拍横扫）
  drawFeatheredWing(ctx, m, true, w);

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   9. 树人（treant · 175 金 · 血 70 / 甲 6 / 攻城大师）
   威武凝练的古木守卫（体量与沙盘松林树协调整洁）：
   修长倒三角苍劲古橡木身躯 + 鹿角古枝王冠与层次针叶簇 + 幽邃琥珀双目苔须 + 阵营符文腰带 + 盘根战臂
   ========================================================================= */
function paintTreant(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const barkLit = opts.dim ? '#948a7e' : '#8d6640';
  const barkMid = opts.dim ? '#746c62' : '#68482a';
  const barkDark = opts.dim ? '#4e4942' : '#422c18';
  const pineLit = opts.dim ? '#8aa387' : '#588c4c';
  const pineMid = opts.dim ? '#6b8068' : '#3d6d3b';
  const pineDark = opts.dim ? '#4d5c4b' : '#264b29';
  const amber = opts.dim ? '#d4c38e' : '#ffcf48';
  const f = opts.pose?.joints?.front;
  const slam = f ? f.strike * 1.15 - f.load * 0.55 : 0;
  const step = opts.march ? Math.sin(opts.march.front.phase) * opts.march.front.weight : 0;
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.0, 0.8, 7.8, 2.9, 0.34);

  // 1. 稳健迈步盘根双腿（收紧宽幅，与地图树木协调）
  ctx.save();
  ctx.translate(-2.4, -8.8);
  ctx.rotate(step * 0.24);
  ctx.translate(2.4, 8.8);
  poly(ctx, [[-3.8, -8.8], [-0.9, -8.8], [-2.4, -0.2], [-5.0, 0.2], [-4.2, -3.6]], barkDark, m.edge, 0.54);
  ctx.restore();
  ctx.save();
  ctx.translate(2.2, -8.7);
  ctx.rotate(-step * 0.24);
  ctx.translate(-2.2, 8.7);
  poly(ctx, [[0.8, -8.8], [3.6, -8.6], [4.8, 0.4], [2.0, 0.4], [1.6, -3.8]], barkMid, m.edge, 0.54);
  poly(ctx, [[0.8, -8.6], [2.4, -8.5], [3.2, 0.2], [2.0, 0.3]], barkLit);
  ctx.restore();

  ctx.save();
  breathe(ctx, opts.idle);
  if (f) ctx.rotate((f.strike - f.load) * 0.11);

  // 2. 威武倒三角古木守卫躯干（硬朗木铠肩峰 + 收腰盘根）
  poly(ctx, [
    [-4.8, -17.6], [-2.0, -19.2], [2.2, -19.0], [4.8, -17.0],
    [3.4, -8.6], [-3.6, -8.8],
  ], barkMid, m.edge, 0.58);
  poly(ctx, [
    [-4.5, -17.4], [-1.8, -18.9], [0.4, -18.8], [0.0, -8.8], [-3.3, -8.9],
  ], barkLit);
  // 树皮硬朗纵纹与胸口自然裂纹微光
  strokeSeg(ctx, -2.0, -17.6, -1.8, -9.6, barkDark, 0.65);
  strokeSeg(ctx, 2.0, -17.2, 1.6, -9.6, barkDark, 0.65);
  poly(ctx, [[0.0, -14.8], [1.0, -13.2], [0.0, -11.4], [-1.0, -13.2]], amber);
  magicGlow(ctx, opts, 0.0, -13.2, 2.4, amber, 0.9);

  // 缠腰阵营战布垂带（清晰辨识敌我）
  poly(ctx, [[-3.6, -10.8], [3.5, -10.6], [3.4, -8.8], [-3.6, -9.0]], pal.mid, m.edgeSoft, 0.44);
  poly(ctx, [[-1.6, -9.0], [1.4, -8.9], [0.9, -4.6], [-1.3, -5.0]], pal.lit, m.edge, 0.46);

  // 3. 威严深邃古树面容（厚木眉脊 + 锐利琥珀守卫双目 + 垂坠翠苔长须）
  poly(ctx, [[-2.6, -19.0], [2.6, -18.8], [2.8, -15.4], [-2.8, -15.6]], barkDark, m.edge, 0.48);
  // 怒眉与发光琥珀双目
  strokeSeg(ctx, -2.2, -18.2, -0.4, -17.6, barkLit, 0.85);
  strokeSeg(ctx, 2.2, -18.2, 0.4, -17.6, barkLit, 0.85);
  ctx.fillStyle = amber;
  ctx.fillRect(-1.8, -17.4, 1.1, 0.68);
  ctx.fillRect(0.8, -17.4, 1.1, 0.68);
  // 垂挂松苔胡须
  poly(ctx, [[-2.0, -15.6], [2.0, -15.5], [1.2, -13.0], [0.0, -12.0], [-1.3, -13.2]], pineMid, m.edgeSoft, 0.36);

  // 4. 贴合头顶的苍翠层次松叶树冠 + 破冠而出的对称鹿角古橡枝（紧密自然不架空，与沙盘松林完美融合）
  poly(ctx, [[-6.8, -19.2], [-4.2, -23.6], [-0.8, -20.0]], pineDark, m.edge, 0.46);
  poly(ctx, [[0.8, -20.0], [4.2, -23.4], [6.6, -19.0]], pineDark, m.edge, 0.46);
  poly(ctx, [[-4.8, -19.6], [0.0, -24.8], [4.8, -19.4]], pineMid, m.edge, 0.48);
  poly(ctx, [[-3.4, -20.2], [-0.2, -24.2], [1.8, -20.0]], pineLit);
  // 威严破叶而出的对称鹿角古木枝
  strokeSeg(ctx, -2.4, -20.4, -6.2, -25.4, barkDark, 1.5);
  strokeSeg(ctx, -4.4, -23.0, -2.8, -25.6, barkLit, 0.95);
  strokeSeg(ctx, 2.4, -20.4, 6.0, -25.2, barkDark, 1.5);
  strokeSeg(ctx, 4.2, -22.8, 2.8, -25.6, barkLit, 0.95);

  // 5. 双肩苍翠苔藓肩甲 + 威猛树枝战臂（左盾木前臂 + 右手高扬盘根巨木拳）
  poly(ctx, [[-5.6, -18.2], [-2.2, -18.6], [-2.4, -15.6], [-5.8, -16.0]], pineMid, m.edge, 0.48);
  poly(ctx, [[2.2, -18.4], [5.6, -17.8], [5.4, -15.2], [2.2, -15.6]], pineDark, m.edge, 0.48);
  // 左木盾护臂
  poly(ctx, [[-5.4, -16.2], [-3.8, -15.8], [-5.2, -9.4], [-7.4, -10.2]], barkLit, m.edge, 0.52);
  poly(ctx, [[-7.6, -12.4], [-4.8, -12.0], [-5.2, -7.8], [-7.4, -8.4]], barkMid, m.edge, 0.48);
  // 右手苍劲古木战臂（带分叉木爪）
  ctx.save();
  ctx.translate(4.8, -15.8);
  ctx.rotate(slam);
  ctx.translate(-4.8, 15.8);
  poly(ctx, [[4.2, -16.0], [5.8, -15.6], [8.0, -10.4], [6.0, -9.4]], barkMid, m.edge, 0.52);
  poly(ctx, [[6.0, -10.4], [8.6, -10.8], [9.4, -7.8], [7.4, -7.0], [5.8, -8.8]], barkLit, m.edge, 0.48);
  ctx.restore();

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   10. 食人魔（ogre · 190 金 · 血 72 / 攻 27 / 吸血）
   硕大圆腹肉山巨汉：铁腹甲嵌阵营纹章 + 兽骨项链 + 巨型铁钉大木棒
   ========================================================================= */
function paintOgre(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const f = opts.pose?.joints?.front;
  const swing = f ? f.strike * 1.18 - f.load * 0.54 : 0;
  const step = opts.march ? Math.sin(opts.march.front.phase) * opts.march.front.weight : 0;
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.4, 1.0, 10.2, 3.8);

  // 粗短柱状巨腿与裹皮大脚
  ctx.save();
  ctx.translate(-3.2, -9.2);
  ctx.rotate(step * 0.24);
  ctx.translate(3.2, 9.2);
  poly(ctx, [[-5.2, -9.2], [-1.2, -9.2], [-2.2, 0.4], [-5.8, 0.4]], m.skinShade, m.edge, 0.58);
  poly(ctx, [[-6.0, -3.2], [-2.0, -3.0], [-2.0, 0.8], [-6.2, 0.6]], m.leatherDark);
  ctx.restore();
  ctx.save();
  ctx.translate(3.0, -9.1);
  ctx.rotate(-step * 0.24);
  ctx.translate(-3.0, 9.1);
  poly(ctx, [[1.0, -9.2], [5.0, -9.0], [5.8, 0.6], [2.0, 0.6]], m.skinLit, m.edge, 0.58);
  poly(ctx, [[1.8, -3.2], [5.8, -3.0], [6.0, 0.9], [1.8, 0.9]], m.leatherDark);
  ctx.restore();

  ctx.save();
  breathe(ctx, opts.idle);
  if (f) ctx.rotate((f.strike - f.load) * 0.1);

  // 庞大鼓腹巨汉躯干 + 阵营皮裙 + 标志性铁腹甲圆盾（Gutplate）
  ctx.beginPath();
  ctx.ellipse(0.0, -14.2, 6.8, 6.4, 0, 0, Math.PI * 2);
  ctx.fillStyle = m.skinLit;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.62;
  ctx.stroke();
  poly(ctx, [[-6.2, -10.8], [6.2, -10.6], [6.6, -6.0], [-6.4, -6.2]], pal.mid, m.edge, 0.54);
  poly(ctx, [[-6.0, -10.6], [0.2, -10.5], [0.0, -6.2], [-6.2, -6.3]], pal.lit);
  // 铁制护肚圆盘
  ctx.beginPath();
  ctx.ellipse(0.4, -12.0, 4.0, 3.1, 0, 0, Math.PI * 2);
  ctx.fillStyle = m.steelMid;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.56;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0.4, -12.0, 1.5, 0, Math.PI * 2);
  ctx.fillStyle = pal.lit;
  ctx.fill();

  // 粗短埋肩厚颈 + 凶悍食人魔头颅与小角
  const hx = 0.2;
  const hy = -21.2;
  poly(ctx, [[-2.6, -19.8], [2.8, -19.6], [3.2, -17.4], [-3.0, -17.6]], m.skinShade);
  poly(ctx, [
    [hx - 2.6, hy - 2.0], [hx + 2.5, hy - 2.0], [hx + 2.9, hy + 0.8],
    [hx + 1.8, hy + 2.6], [hx - 1.8, hy + 2.6], [hx - 2.7, hy + 0.8],
  ], m.skinLit, m.edge, 0.58);
  poly(ctx, [[hx - 1.2, hy + 1.9], [hx - 1.6, hy + 0.6], [hx - 0.5, hy + 1.7]], m.boneLit);
  poly(ctx, [[hx + 1.4, hy + 1.9], [hx + 1.9, hy + 0.6], [hx + 0.8, hy + 1.7]], m.boneLit);
  poly(ctx, [[hx - 2.6, hy - 1.5], [hx + 2.6, hy - 1.5], [hx + 2.6, hy - 0.6], [hx - 2.6, hy - 0.6]], pal.lit);

  // 右手肩扛巨型铁钉树干大木棒
  ctx.save();
  ctx.translate(6.0, -17.2);
  ctx.rotate(swing);
  ctx.translate(-6.0, 17.2);
  poly(ctx, [[4.6, -18.2], [7.2, -17.4], [8.8, -13.2], [6.4, -12.2]], m.skinLit, m.edge, 0.54);
  poly(ctx, [
    [5.8, -12.2], [8.4, -12.8], [13.2, -26.8], [8.6, -28.0], [5.2, -13.0],
  ], m.woodMid, m.edge, 0.6);
  poly(ctx, [[6.4, -12.6], [10.4, -27.2], [8.8, -27.6], [5.6, -13.0]], m.woodLit);
  // 铁箍与铁刺
  strokeSeg(ctx, 8.2, -23.6, 12.2, -22.6, m.steelMid, 1.4);
  poly(ctx, [[11.8, -25.2], [14.2, -25.8], [12.4, -23.8]], m.steelLit, m.edge, 0.4);
  poly(ctx, [[8.4, -26.4], [6.4, -27.6], [8.0, -24.8]], m.steelLit, m.edge, 0.4);
  ctx.restore();

  // 左粗臂
  poly(ctx, [[-6.8, -17.8], [-4.6, -17.6], [-6.4, -11.4], [-8.8, -12.2]], m.skinShade, m.edge, 0.54);

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   11. 牛头人（minotaur · 155 金 · 冲锋 / 群势）
   红褐健硕巨角牛头战神：对称外展弯牛角 + 铜鼻环 + 阵营战裙 + 巨型双刃大铁斧
   ========================================================================= */
function paintMinotaur(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const f = opts.pose?.joints?.front;
  const swing = f ? f.strike * 1.18 - f.load * 0.56 : 0;
  const step = opts.march ? Math.sin(opts.march.front.phase) * opts.march.front.weight : 0;
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.4, 0.9, 9.2, 3.4);

  // 健壮反曲牛蹄双腿
  ctx.save();
  ctx.translate(-2.6, -9.8);
  ctx.rotate(step * 0.28);
  ctx.translate(2.6, 9.8);
  poly(ctx, [[-4.2, -9.8], [-1.0, -9.8], [-2.4, -0.4], [-4.8, -0.5]], m.horseShade, m.edge, 0.54);
  poly(ctx, [[-5.0, -1.0], [-2.2, -0.8], [-2.1, 0.6], [-5.2, 0.6]], m.ironDark);
  ctx.restore();
  ctx.save();
  ctx.translate(2.4, -9.7);
  ctx.rotate(-step * 0.28);
  ctx.translate(-2.4, 9.7);
  poly(ctx, [[0.8, -9.8], [4.0, -9.6], [4.6, -0.2], [2.0, -0.2]], m.horseMid, m.edge, 0.54);
  poly(ctx, [[1.8, -0.8], [4.8, -0.6], [5.0, 0.8], [1.8, 0.8]], m.ironDark);
  ctx.restore();

  ctx.save();
  breathe(ctx, opts.idle);
  if (f) ctx.rotate((f.strike - f.load) * 0.12);

  // 阵营战裙 + 倒三角巨硕肌肉胸背
  poly(ctx, [[-4.6, -10.8], [4.4, -10.6], [5.0, -5.8], [-4.8, -6.0]], pal.mid, m.goldMid, 0.54);
  poly(ctx, [[-4.4, -10.6], [0.2, -10.5], [0.0, -6.0], [-4.6, -6.1]], pal.lit);
  poly(ctx, [[-5.4, -19.2], [5.2, -18.8], [4.4, -10.4], [-4.6, -10.6]], m.horseMid, m.edge, 0.62);
  poly(ctx, [[-5.2, -19.0], [0.4, -18.9], [0.2, -10.6], [-4.4, -10.7]], m.horseLit);
  // 交叉皮带与铜扣
  strokeSeg(ctx, -4.4, -18.4, 3.8, -11.0, m.leatherDark, 1.3);
  strokeSeg(ctx, 4.2, -18.2, -3.8, -11.0, m.leatherDark, 1.3);

  // 粗厚隆起牛背肩峰 + 凶猛牛首 + 对称大弯白角 + 金鼻环
  const hx = 0.6;
  const hy = -20.6;
  poly(ctx, [[-3.0, -19.6], [3.2, -19.4], [3.8, -17.2], [-3.4, -17.4]], m.horseShade);
  poly(ctx, [
    [hx - 2.4, hy - 2.2], [hx + 2.4, hy - 2.2], [hx + 3.4, hy + 1.0],
    [hx + 2.0, hy + 2.8], [hx - 1.6, hy + 2.6], [hx - 2.6, hy + 0.6],
  ], m.horseLit, m.edge, 0.58);
  // 对称大幅外展弯曲牛角
  ctx.beginPath();
  ctx.moveTo(hx - 2.2, hy - 1.6);
  ctx.quadraticCurveTo(hx - 6.6, hy - 2.4, hx - 7.6, hy - 6.4);
  ctx.quadraticCurveTo(hx - 5.2, hy - 4.0, hx - 1.8, hy - 2.4);
  ctx.closePath();
  ctx.fillStyle = m.boneLit;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.48;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(hx + 2.2, hy - 1.6);
  ctx.quadraticCurveTo(hx + 6.6, hy - 2.4, hx + 7.6, hy - 6.4);
  ctx.quadraticCurveTo(hx + 5.2, hy - 4.0, hx + 1.8, hy - 2.4);
  ctx.closePath();
  ctx.fillStyle = m.boneLit;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.48;
  ctx.stroke();

  // 金鼻环
  ctx.beginPath();
  ctx.arc(hx + 1.6, hy + 2.2, 1.05, 0, Math.PI * 2);
  ctx.strokeStyle = m.goldLit;
  ctx.lineWidth = 0.72;
  ctx.stroke();

  // 双手持巨型双刃牛头战斧
  ctx.save();
  ctx.translate(2.4, -16.8);
  ctx.rotate(swing);
  ctx.translate(-2.4, 16.8);
  strokeSeg(ctx, -4.6, -9.8, 9.6, -24.8, m.edge, 2.3);
  strokeSeg(ctx, -4.6, -9.8, 9.6, -24.8, m.woodMid, 1.3);
  poly(ctx, [[7.0, -21.6], [9.6, -24.4], [13.8, -22.2], [11.4, -17.4], [7.8, -19.4]], m.steelLit, m.edge, 0.54);
  poly(ctx, [[7.4, -24.2], [4.8, -25.4], [3.6, -21.2], [6.8, -19.8]], m.steelMid, m.edge, 0.52);
  ctx.restore();

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   12. 巨魔（troll · 170 金 · 再生 / 石肤）
   驼背长臂青灰石皮巨魔：肩背岩壳凸起 + 尖耳獠牙 + 粗重裂石战锤
   ========================================================================= */
function paintTroll(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const trollLit = opts.dim ? '#8fa6a8' : '#6fa0a8';
  const trollMid = opts.dim ? '#6f8284' : '#4a757d';
  const trollShade = opts.dim ? '#4e5c5e' : '#2e4e54';
  const f = opts.pose?.joints?.front;
  const swing = f ? f.strike * 1.14 - f.load * 0.52 : 0;
  const step = opts.march ? Math.sin(opts.march.front.phase) * opts.march.front.weight : 0;
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.4, 0.9, 9.4, 3.5);

  // 细长屈膝巨魔双腿
  ctx.save();
  ctx.translate(-2.8, -10.2);
  ctx.rotate(step * 0.28);
  ctx.translate(2.8, 10.2);
  poly(ctx, [[-4.2, -10.2], [-1.4, -10.2], [-2.8, 0.4], [-5.2, 0.4]], trollShade, m.edge, 0.54);
  ctx.restore();
  ctx.save();
  ctx.translate(2.2, -10.1);
  ctx.rotate(-step * 0.28);
  ctx.translate(-2.2, 10.1);
  poly(ctx, [[0.8, -10.2], [3.6, -10.0], [4.4, 0.6], [1.8, 0.6]], trollMid, m.edge, 0.54);
  ctx.restore();

  ctx.save();
  breathe(ctx, opts.idle);
  if (f) ctx.rotate((f.strike - f.load) * 0.11);

  // 破布阵营腰裙 + 驼背青灰肌肉躯干 + 肩背岩石硬壳（石肤特性！）
  poly(ctx, [[-4.2, -11.0], [4.0, -10.8], [4.4, -6.2], [-4.4, -6.4]], pal.mid, m.edge, 0.52);
  poly(ctx, [[-4.8, -19.4], [3.8, -18.8], [4.0, -10.4], [-4.2, -10.6]], trollMid, m.edge, 0.6);
  poly(ctx, [[-4.4, -19.2], [0.4, -19.0], [0.2, -10.6], [-4.0, -10.7]], trollLit);
  // 石肤岩壳凸肩
  poly(ctx, [[-5.6, -18.8], [-3.4, -22.2], [0.6, -21.2], [1.4, -18.4], [-4.4, -17.2]], m.stoneMid, m.edge, 0.54);
  poly(ctx, [[-5.2, -18.8], [-3.3, -21.8], [-0.8, -21.2], [-1.6, -18.0]], m.stoneLit);

  // 前探驼背头颅（长鼻、长尖耳、上翘双牙）
  const hx = 2.0;
  const hy = -19.8;
  poly(ctx, [[hx - 2.4, -18.8], [hx + 0.6, -18.6], [hx + 0.4, -16.8], [hx - 2.6, -17.0]], trollShade);
  poly(ctx, [[hx - 1.8, hy - 1.6], [hx + 1.8, hy - 1.8], [hx + 3.4, hy + 0.4], [hx + 1.8, hy + 2.2], [hx - 1.4, hy + 2.0]], trollLit, m.edge, 0.54);
  poly(ctx, [[hx - 1.4, hy - 0.6], [hx - 4.6, hy - 1.8], [hx - 3.4, hy + 0.4], [hx - 1.2, hy + 0.4]], trollMid, m.edge, 0.44);
  poly(ctx, [[hx + 1.2, hy + 1.8], [hx + 2.0, hy + 0.4], [hx + 0.6, hy + 1.6]], m.boneLit);

  // 超长垂臂 + 巨型绑藤岩石战锤
  ctx.save();
  ctx.translate(3.6, -17.0);
  ctx.rotate(swing);
  ctx.translate(-3.6, 17.0);
  poly(ctx, [[2.6, -17.6], [4.6, -17.0], [6.6, -9.8], [4.6, -9.2]], trollLit, m.edge, 0.52);
  strokeSeg(ctx, 4.4, -9.0, 10.6, -21.4, m.woodMid, 1.35);
  poly(ctx, [[7.6, -23.6], [13.8, -22.4], [14.4, -18.2], [8.2, -19.2]], m.stoneLit, m.edge, 0.58);
  poly(ctx, [[10.8, -23.0], [13.6, -22.4], [14.2, -18.4], [11.2, -18.8]], m.stoneShade);
  strokeSeg(ctx, 9.2, -23.2, 11.4, -18.8, pal.lit, 0.8);
  ctx.restore();

  poly(ctx, [[-4.8, -17.8], [-3.0, -17.4], [-5.2, -9.4], [-7.2, -10.2]], trollShade, m.edge, 0.52);

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   13. 石像鬼（gargoyle · 150 金 · 空 · 甲 5 / 狂暴）
   暗花岗岩双角魔像：左右对称展开双石蝠翼 + 琥珀亮眼 + 阵营石刻胸带 + 地面投影
   ========================================================================= */
function drawStoneWing(ctx: CanvasRenderingContext2D, m: FantasyEra2Mat, side: -1 | 1, w: WingKinematics): void {
  // 左右对称 3/4 透视：右侧微收 8% 匹配 3/4 朝向，双翼高度完全齐平
  const s = side === -1 ? 1.0 : 0.92;
  const ox = side * 2.2;
  const oy = -14.2;
  const ex = side * 6.2 * s;
  const ey = -20.4;
  const wx = side * 4.4 * s;
  const wy = -26.8;
  const tx = side * 15.8 * s;
  const ty = -21.6;
  const p = (x: number, y: number): [number, number] => frontWingPt(ox, oy, x, y, side, w, 17, 0.96);

  ctx.beginPath();
  ctx.moveTo(...p(ox, oy));
  ctx.lineTo(...p(ex, ey));
  ctx.lineTo(...p(wx, wy));
  ctx.quadraticCurveTo(...p((wx + tx) * 0.5, wy - 0.8), ...p(tx, ty));
  ctx.quadraticCurveTo(...p(tx - side * 2.6 * s, ty + 3.4), ...p(tx - side * 2.4 * s, ty + 5.8));
  ctx.quadraticCurveTo(...p(tx - side * 6.0 * s, ty + 5.6), ...p(tx - side * 6.4 * s, ty + 8.4));
  ctx.quadraticCurveTo(...p(ox + side * 2.8 * s, oy - 0.2), ...p(ox + side * 0.4, oy + 1.2));
  ctx.closePath();
  ctx.fillStyle = side === -1 ? m.stoneMid : m.stoneShade;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.52;
  ctx.stroke();

  const pw = p(wx, wy);
  const pt1 = p(tx - side * 0.4, ty + 0.4);
  const pt2 = p(tx - side * 2.6 * s, ty + 5.6);
  strokeSeg(ctx, pw[0], pw[1], pt1[0], pt1[1], side === -1 ? m.stoneLit : m.stoneMid, 0.72);
  strokeSeg(ctx, pw[0], pw[1], pt2[0], pt2[1], m.edgeSoft, 0.58);
}

function paintGargoyle(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const f = opts.pose?.joints?.front;
  const w = wingStroke(opts, 3.2, 0.4, 1.0);
  ctx.save();
  ctx.scale(opts.facing, 1);

  const sy = opts.airborne ? 10.2 : 1.0;
  drawGroundShadow(ctx, 1.0, sy, 9.6 * w.shadowScale, 3.4 * w.shadowScale, opts.airborne ? 0.22 : 0.34);

  ctx.save();
  ctx.translate(f ? (f.strike - f.load) * 2.8 : 0, w.lift);
  ctx.rotate((f ? (f.strike - f.load) * 0.14 : 0) + w.pitch * 0.75);

  // 1. 背后左右对称展开的双石质蝠翼（沉重石翼三段关节强力下拍）
  drawStoneWing(ctx, m, 1, w);
  drawStoneWing(ctx, m, -1, w);
  if (w.gust > 0.1) drawWingGust(ctx, 0, -10.0, 10.2, 2.3, w.gust * 0.85, 'rgba(210, 214, 224, 0.65)');

  // 2. 蜷缩掠空石腿与尖尾
  poly(ctx, [[-3.4, -10.0], [-7.8, -7.8], [-9.2, -10.2], [-6.8, -9.6], [-3.4, -8.8]], m.stoneShade, m.edge, 0.46);
  poly(ctx, [[-3.2, -9.6], [-1.0, -9.6], [-2.6, -4.4], [-4.4, -4.8]], m.stoneShade, m.edge, 0.5);
  poly(ctx, [[0.6, -9.6], [2.8, -9.4], [3.6, -4.2], [1.6, -4.2]], m.stoneMid, m.edge, 0.5);

  // 3. 雕凿棱角石像魔躯 + 阵营胸带
  poly(ctx, [[-3.8, -16.8], [3.8, -16.4], [3.2, -9.2], [-3.4, -9.4]], m.stoneMid, m.edge, 0.58);
  poly(ctx, [[-3.6, -16.6], [0.4, -16.5], [0.2, -9.4], [-3.2, -9.5]], m.stoneLit);
  poly(ctx, [[-3.4, -15.8], [-1.0, -15.8], [3.0, -9.8], [1.2, -9.6]], pal.mid);
  poly(ctx, [[-3.4, -10.2], [3.2, -10.0], [3.0, -8.8], [-3.3, -9.0]], pal.lit);

  // 4. 实心粗颈 + 双角凶面石像头 + 琥珀亮眼
  const hx = 0.4;
  const hy = -18.8;
  poly(ctx, [[hx - 1.4, -17.4], [hx + 1.4, -17.2], [hx + 1.4, -15.6], [hx - 1.4, -15.8]], m.stoneShade);
  poly(ctx, [[hx - 2.0, hy - 1.6], [hx + 2.0, hy - 1.6], [hx + 2.4, hy + 0.8], [hx + 1.2, hy + 2.2], [hx - 1.2, hy + 2.2], [hx - 2.0, hy + 0.6]], m.stoneLit, m.edge, 0.54);
  poly(ctx, [[hx - 1.6, hy - 1.4], [hx - 4.0, hy - 4.4], [hx - 0.8, hy - 2.2]], m.stoneMid, m.edge, 0.44);
  poly(ctx, [[hx + 1.6, hy - 1.4], [hx + 4.0, hy - 4.4], [hx + 0.8, hy - 2.2]], m.stoneLit, m.edge, 0.44);
  ctx.fillStyle = m.goldLit;
  ctx.fillRect(hx + 0.4, hy - 0.4, 1.0, 0.7);

  // 5. 左右利爪双臂
  poly(ctx, [[-4.2, -15.6], [-2.6, -15.4], [-4.8, -11.4], [-6.2, -12.0]], m.stoneShade, m.edge, 0.46);
  poly(ctx, [[2.6, -15.6], [4.2, -15.0], [6.6, -11.8], [5.2, -10.8]], m.stoneLit, m.edge, 0.48);

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   14. 鹰身女妖（harpy · 120 金 · 空 · 移 6 / 射程 2）
   优雅凌厉的魅影羽翼女妖：
   多层扇形飞羽对称双翼 + 飘逸乌紫长发与魅惑羽冠头饰 + 修身束腰战衣与羽裙 + 弯钩金爪双足 + 疾射风刃双臂
   ========================================================================= */
function drawHarpyWing(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, m: FantasyEra2Mat, side: -1 | 1, w: WingKinematics): void {
  const s = side === -1 ? 1.0 : 0.93;
  const ox = side * 1.8;
  const oy = -14.8;
  const ax = side * 6.4 * s;
  const ay = -21.2;
  const tx = side * 16.4 * s;
  const ty = -23.6;
  const p = (x: number, y: number): [number, number] => frontWingPt(ox, oy, x, y, side, w, 17, 1.08);
  const splay = w.animated ? w.spread * 0.95 : 0;

  // 外层飞羽（三段关节展折 + 5 瓣飞羽梢随下拍张开）
  const g0 = p(ox, oy);
  const g1 = p(tx, ty);
  const wingGrad = ctx.createLinearGradient(g0[0], g0[1], g1[0], g1[1]);
  wingGrad.addColorStop(0, side === -1 ? pal.mid : pal.shade);
  wingGrad.addColorStop(0.35, side === -1 ? m.leatherLit : m.leatherMid);
  wingGrad.addColorStop(1, side === -1 ? m.clothLit : m.clothMid);

  ctx.beginPath();
  ctx.moveTo(...p(ox, oy));
  ctx.quadraticCurveTo(...p(side * 3.4 * s, -19.8), ...p(ax, ay));
  ctx.quadraticCurveTo(...p(side * 11.4 * s, -24.4 - Math.max(0, splay) * 0.6), ...p(tx, ty));
  // 5 根舒展飞羽羽梢
  ctx.lineTo(...p(side * 14.0 * s, -19.8 + splay * 0.4));
  ctx.lineTo(...p(side * 15.2 * s, -19.2 + splay * 0.6));
  ctx.lineTo(...p(side * 11.8 * s, -16.4 + splay * 0.4));
  ctx.lineTo(...p(side * 12.8 * s, -15.8 + splay * 0.5));
  ctx.lineTo(...p(side * 9.0 * s, -13.6 + splay * 0.3));
  ctx.lineTo(...p(side * 9.6 * s, -13.0 + splay * 0.3));
  ctx.lineTo(...p(side * 5.8 * s, -11.8));
  ctx.quadraticCurveTo(...p(ox + side * 1.6 * s, oy + 1.0), ...p(ox, oy + 1.4));
  ctx.closePath();
  ctx.fillStyle = wingGrad;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.48;
  ctx.stroke();

  // 上层翼覆羽层次线 + 阵营金纹翼肩
  ctx.beginPath();
  ctx.moveTo(...p(ox, oy - 0.2));
  ctx.quadraticCurveTo(...p(side * 6.2 * s, -20.0), ...p(side * 12.6 * s, -21.4));
  ctx.quadraticCurveTo(...p(side * 7.8 * s, -16.6), ...p(ox, oy + 1.0));
  ctx.closePath();
  ctx.fillStyle = side === -1 ? pal.lit : pal.mid;
  ctx.fill();
  const pa = p(ax, ay);
  const pf1 = p(side * 14.0 * s, -19.8 + splay * 0.4);
  const pa2 = p(ax, ay + 1.2);
  const pf2 = p(side * 11.8 * s, -16.4 + splay * 0.4);
  strokeSeg(ctx, pa[0], pa[1], pf1[0], pf1[1], m.edgeSoft, 0.42);
  strokeSeg(ctx, pa2[0], pa2[1], pf2[0], pf2[1], m.edgeSoft, 0.42);
}

function paintHarpy(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const hairCol = opts.dim ? '#5a525e' : '#352242';
  const hairLit = opts.dim ? '#7a7080' : '#593b6b';
  const windCol = opts.dim ? '#b6ccd4' : '#b8f4ff';
  const f = opts.pose?.joints?.front;
  const w = wingStroke(opts, 4.0, 1.1, 1.0);
  const cast = f ? f.aim * 0.18 + f.release * 0.24 - f.load * 0.12 : 0;
  ctx.save();
  ctx.scale(opts.facing, 1);

  const sy = opts.airborne ? 10.2 : 1.0;
  drawGroundShadow(ctx, 0.8, sy, 8.6 * w.shadowScale, 2.9 * w.shadowScale, opts.airborne ? 0.2 : 0.32);

  ctx.save();
  ctx.translate(f ? (f.release - f.load) * 2.2 : 0, w.lift);
  ctx.rotate(w.pitch * 0.85);

  // 1. 背后左右对称展翼（三段关节猛禽羽翼）
  drawHarpyWing(ctx, pal, m, 1, w);
  drawHarpyWing(ctx, pal, m, -1, w);
  if (w.gust > 0.1) drawWingGust(ctx, 0, -10.8, 10.4, 2.2, w.gust * 0.85, 'rgba(184, 244, 255, 0.72)');

  // 2. 飘逸长波浪魅紫长发（后层发尾，一眼确立女性妖魅辨识度！）
  ctx.beginPath();
  ctx.moveTo(-1.8, -19.2);
  ctx.quadraticCurveTo(-5.8, -17.0, -7.4, -12.6);
  ctx.quadraticCurveTo(-5.4, -11.4, -6.2, -9.0);
  ctx.quadraticCurveTo(-2.8, -11.0, -1.6, -15.4);
  ctx.closePath();
  ctx.fillStyle = hairCol;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.44;
  ctx.stroke();

  // 3. 标志性猛禽弯爪双足（金色鳞胫 + 三趾钩爪，无缝连接羽裙）
  poly(ctx, [[-1.9, -10.2], [-0.5, -10.2], [-2.0, -5.2], [-3.0, -5.6]], m.goldMid, m.edge, 0.44);
  poly(ctx, [[0.5, -10.2], [1.9, -10.0], [2.8, -5.0], [1.6, -5.2]], m.goldLit, m.edge, 0.44);
  // 锋利弯钩三爪
  strokeSeg(ctx, -2.5, -5.4, -3.8, -3.8, m.ironDark, 0.72);
  strokeSeg(ctx, -2.3, -5.4, -2.2, -3.4, m.ironDark, 0.72);
  strokeSeg(ctx, -1.8, -5.4, -1.0, -4.0, m.ironDark, 0.65);
  strokeSeg(ctx, 2.2, -5.0, 3.6, -3.6, m.ironDark, 0.72);
  strokeSeg(ctx, 2.1, -5.0, 2.0, -3.2, m.ironDark, 0.72);
  strokeSeg(ctx, 1.7, -5.0, 0.8, -3.8, m.ironDark, 0.65);

  // 4. 纤细沙漏女性身段 + 羽瓣短裙 + 阵营金边束胸
  // 尾羽花瓣短裙
  poly(ctx, [
    [-2.4, -11.6], [2.4, -11.4], [3.6, -7.8], [1.8, -8.6], [0.2, -7.2], [-1.4, -8.6], [-3.4, -7.8],
  ], pal.mid, m.edge, 0.48);
  poly(ctx, [[-2.2, -11.4], [0.2, -11.4], [0.2, -7.6], [-3.0, -8.0]], pal.lit);
  // 纤细收腰女性躯干
  poly(ctx, [[-2.2, -16.2], [2.2, -16.0], [1.6, -11.2], [-1.7, -11.4]], m.skinLit, m.edge, 0.48);
  // 阵营V领金边束胸战衣
  poly(ctx, [[-2.2, -15.6], [2.2, -15.4], [1.8, -12.6], [0.0, -11.8], [-1.9, -12.8]], pal.mid, m.goldLit, 0.46);
  poly(ctx, [[-2.0, -15.4], [0.0, -15.4], [0.0, -12.0], [-1.8, -12.9]], pal.lit);

  // 5. 精致鹅蛋脸庞 + 魅惑眉眼 + 乌紫刘海与双角金羽冠（女妖/魅巫气质核心！）
  const hx = 0.2;
  const hy = -18.4;
  // 纤细实心脖颈
  poly(ctx, [[hx - 0.7, -17.2], [hx + 0.7, -17.2], [hx + 0.8, -15.8], [hx - 0.8, -15.8]], m.skinShade);
  poly(ctx, [
    [hx - 1.5, hy - 1.4], [hx + 1.5, hy - 1.4], [hx + 1.6, hy + 0.3],
    [hx + 0.7, hy + 1.7], [hx - 0.7, hy + 1.7], [hx - 1.6, hy + 0.3],
  ], m.skinLit, m.edge, 0.46);
  // 魅惑紫亮眼与尖下巴
  ctx.fillStyle = hairCol;
  ctx.fillRect(hx - 0.9, hy - 0.2, 0.65, 0.5);
  ctx.fillRect(hx + 0.4, hy - 0.2, 0.65, 0.5);
  // 飘逸刘海与冠饰
  poly(ctx, [
    [hx - 2.0, hy - 0.4], [hx - 1.8, hy - 2.4], [hx + 0.2, hy - 2.8],
    [hx + 1.9, hy - 2.0], [hx + 1.8, hy - 0.6], [hx + 0.6, hy - 1.3], [hx - 1.0, hy - 0.9],
  ], hairLit, m.edge, 0.44);
  // 鎏金羽翼王冠头饰（强化妖艳女妖辨识）
  poly(ctx, [[hx - 1.8, hy - 1.7], [hx - 3.6, hy - 3.8], [hx - 0.8, hy - 2.2]], m.goldLit, m.edgeSoft, 0.34);
  poly(ctx, [[hx + 1.6, hy - 1.7], [hx + 3.4, hy - 3.8], [hx + 0.7, hy - 2.2]], m.goldLit, m.edgeSoft, 0.34);
  strokeSeg(ctx, hx - 1.6, hy - 1.6, hx + 1.6, hy - 1.6, m.goldLit, 0.65);

  // 6. 灵动双臂（左臂掠空平衡 + 右臂扬手疾射三道月牙风刃羽翎）
  poly(ctx, [[-2.0, -15.4], [-3.2, -15.0], [-5.4, -12.6], [-4.4, -11.8]], m.skinLit, m.edge, 0.42);
  ctx.save();
  ctx.translate(2.4, -15.0);
  ctx.rotate(cast);
  ctx.translate(-2.4, 15.0);
  poly(ctx, [[1.8, -15.4], [3.0, -15.0], [5.8, -13.2], [4.8, -12.2]], m.skinLit, m.edge, 0.42);
  // 疾射风刃羽翎弧
  strokeSeg(ctx, 5.6, -13.8, 10.6, -15.8, windCol, 1.1);
  strokeSeg(ctx, 5.8, -13.0, 11.0, -13.4, pal.lit, 0.95);
  strokeSeg(ctx, 5.6, -12.2, 10.0, -11.4, windCol, 0.95);
  ctx.restore();

  ctx.restore();
  ctx.restore();
}

export const FANTASY_ERA3A_UNIT_SPECS: Readonly<Record<string, Era1UnitSpec>> = {
  'royal-cavalry': { paint: paintRoyalCavalry, ringRx: 13.0, ringRy: 5.5, barY: 5.6, hitTop: 30 },
  cataphract: { paint: paintCataphract, ringRx: 13.2, ringRy: 5.6, barY: 5.8, hitTop: 30 },
  mage: { paint: paintMage, ringRx: 10.8, ringRy: 4.7, barY: 4.8, hitTop: 29 },
  assassin: { paint: paintAssassin, ringRx: 10.6, ringRy: 4.5, barY: 4.6, hitTop: 26 },
  berserker: { paint: paintBerserker, ringRx: 10.8, ringRy: 4.6, barY: 4.8, hitTop: 26 },
  paladin: { paint: paintPaladin, ringRx: 11.4, ringRy: 4.9, barY: 5.0, hitTop: 29 },
  'rune-guardian': { paint: paintRuneGuardian, ringRx: 11.4, ringRy: 4.9, barY: 5.0, hitTop: 26 },
  'griffin-rider': { paint: paintGriffinRider, ringRx: 12.6, ringRy: 5.0, barY: 3.6, hitTop: 32 },
  treant: { paint: paintTreant, ringRx: 11.4, ringRy: 4.9, barY: 5.0, hitTop: 26 },
  ogre: { paint: paintOgre, ringRx: 12.4, ringRy: 5.3, barY: 5.6, hitTop: 30 },
  minotaur: { paint: paintMinotaur, ringRx: 11.8, ringRy: 5.0, barY: 5.2, hitTop: 30 },
  troll: { paint: paintTroll, ringRx: 12.0, ringRy: 5.1, barY: 5.2, hitTop: 29 },
  gargoyle: { paint: paintGargoyle, ringRx: 11.6, ringRy: 4.8, barY: 3.6, hitTop: 32 },
  harpy: { paint: paintHarpy, ringRx: 11.4, ringRy: 4.7, barY: 3.6, hitTop: 30 },
};
