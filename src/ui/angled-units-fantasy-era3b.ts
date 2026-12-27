/**
 * 「奇想」（Fantasy）时代 3 后 18 个单位：
 * 秘法施法者与异兽（10）+ 四大元素（4）+ 时代 3 英雄与大史莱姆（4）的斜俯视 3D 微缩绘制模块。
 *
 * 覆盖单位（18）：
 *   druid / necromancer / witch-doctor / cursed-knight / curser / illusionist /
 *   ghost / hellhound / elf-archer / imp /
 *   fire-elemental / water-elemental / earth-elemental / air-elemental /
 *   dwarf-king / slime-giant / slime-boss / night-necromancer
 */

import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';
import type { Era1UnitSpec } from './angled-units-era1.ts';
import { walkingLegs } from './march.ts';
import { breathe } from './idle.ts';
import { drawQuadrupedLeg, drawWingGust, flapPhase, frontWingPt, magicGlow, quadrupedGait, slimeSquash, wingStroke, type WingKinematics } from './combat-fantasy.ts';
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
   1. 德鲁伊（druid · 155 金 · 自然魔 15 / 穿林）
   鹿角橡叶林地贤者：苔绿叶纹长袍 + 阵营披肩 + 开花活木法杖与自然翠光
   ========================================================================= */
function paintDruid(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const f = opts.pose?.joints?.front;
  const cast = f ? f.aim * 0.18 + f.release * 0.24 - f.load * 0.12 : 0;
  ctx.save();
  ctx.scale(opts.facing, 1);
  drawGroundShadow(ctx, 1.4, 0.7, 6.4, 2.5);

  ctx.save();
  breathe(ctx, opts.idle);
  if (opts.march) ctx.rotate(Math.sin(opts.march.front.phase) * 0.05 * opts.march.front.weight);

  poly(ctx, [[-3.4, -15.8], [3.4, -15.6], [4.8, -0.2], [-4.8, -0.2]], m.greenMid, m.edge, 0.56);
  poly(ctx, [[-3.2, -15.6], [0.4, -15.5], [0.2, -0.4], [-4.4, -0.4]], m.greenLit);
  poly(ctx, [[-4.2, -16.0], [4.0, -15.8], [4.6, -11.6], [2.0, -10.6], [-2.4, -10.8], [-4.6, -11.8]], pal.mid, m.edge, 0.5);
  poly(ctx, [[-4.0, -15.8], [0.2, -15.7], [0.0, -10.8], [-4.3, -11.8]], pal.lit);

  const hx = 0.0;
  const hy = -18.2;
  drawFaceNeck(ctx, m, hx, hy);
  poly(ctx, [[hx - 2.2, hy - 0.8], [hx - 1.8, hy - 3.0], [hx + 0.2, hy - 3.4], [hx + 2.2, hy - 2.6], [hx + 2.0, hy - 0.8]], m.greenShade, m.edge, 0.5);
  // 对称优雅分叉白鹿角
  strokeSeg(ctx, hx - 1.4, hy - 2.4, hx - 4.2, hy - 6.2, m.boneLit, 1.0);
  strokeSeg(ctx, hx - 2.8, hy - 4.4, hx - 1.6, hy - 5.8, m.boneLit, 0.75);
  strokeSeg(ctx, hx + 1.4, hy - 2.4, hx + 4.2, hy - 6.2, m.boneLit, 1.0);
  strokeSeg(ctx, hx + 2.8, hy - 4.4, hx + 1.6, hy - 5.8, m.boneLit, 0.75);

  // 活木枝叶法杖 + 柔和翡翠自然光晕
  const sx = 5.8;
  ctx.save();
  ctx.translate(3.4, -13.6);
  ctx.rotate(cast);
  ctx.translate(-3.4, 13.6);
  strokeSeg(ctx, sx - 0.5, 0.2, sx + 0.3, -21.8, m.edge, 2.0);
  strokeSeg(ctx, sx - 0.5, 0.2, sx + 0.3, -21.8, m.woodLit, 1.15);
  ctx.beginPath();
  ctx.arc(sx + 0.4, -22.6, 3.6, 0, Math.PI * 2);
  ctx.fillStyle = opts.dim ? 'rgba(130, 175, 130, 0.24)' : 'rgba(104, 224, 132, 0.38)';
  ctx.fill();
  magicGlow(ctx, opts, sx + 0.4, -22.6, 4.4, opts.dim ? '#82af82' : '#68e084', 0.3);
  poly(ctx, [[sx - 1.2, -21.8], [sx - 3.0, -24.0], [sx - 0.2, -23.2]], m.greenLit, m.edgeSoft, 0.36);
  poly(ctx, [[sx + 1.4, -21.8], [sx + 3.4, -23.8], [sx + 0.6, -23.0]], m.greenLit, m.edgeSoft, 0.36);
  ctx.beginPath();
  ctx.arc(sx + 0.4, -22.8, 1.3, 0, Math.PI * 2);
  ctx.fillStyle = m.slimeLit;
  ctx.fill();
  poly(ctx, [[2.6, -14.8], [4.0, -14.4], [5.8, -12.0], [4.6, -11.2], [2.4, -13.4]], m.greenLit, m.edge, 0.46);
  ctx.restore();
  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   2. 死灵法师（necromancer · 175 金 · 暗魔 12 / 召唤骷髅）
   深灰黑兜帽亡灵长袍 + 阵营破损领披 + 骷髅提灯死灵杖与幽绿魂火
   ========================================================================= */
function paintNecromancer(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const soulCol = opts.dim ? '#8eb0a6' : '#5ef2c8';
  const f = opts.pose?.joints?.front;
  const cast = f ? f.aim * 0.2 + f.release * 0.24 - f.load * 0.12 : 0;
  ctx.save();
  ctx.scale(opts.facing, 1);
  drawGroundShadow(ctx, 1.4, 0.7, 6.4, 2.5);

  ctx.save();
  breathe(ctx, opts.idle);
  if (opts.march) ctx.rotate(Math.sin(opts.march.front.phase) * 0.05 * opts.march.front.weight);

  poly(ctx, [[-3.4, -15.8], [3.2, -15.6], [4.8, -0.2], [-4.8, -0.2]], m.ironDark, m.edge, 0.58);
  poly(ctx, [[-3.2, -15.6], [0.2, -15.5], [0.0, -0.4], [-4.4, -0.4]], m.steelShade);
  poly(ctx, [[-1.6, -15.4], [1.6, -15.4], [2.2, -0.6], [0.8, -2.2], [-0.4, -0.4], [-2.0, -2.0]], pal.mid);
  poly(ctx, [[-4.2, -15.8], [4.0, -15.6], [4.4, -12.4], [-4.4, -12.6]], pal.shade, m.edge, 0.48);

  // 兜帽深暗帽影与幽绿双目（实心连肩）
  poly(ctx, [[-2.6, -15.6], [-2.4, -20.2], [0.1, -22.0], [2.5, -20.0], [2.4, -15.6]], m.ironDark, m.edge, 0.56);
  poly(ctx, [[-1.4, -19.2], [1.5, -19.2], [1.6, -16.4], [-1.4, -16.4]], '#15181c');
  ctx.fillStyle = soulCol;
  ctx.fillRect(-0.8, -18.2, 0.85, 0.6);
  ctx.fillRect(0.45, -18.2, 0.85, 0.6);

  // 骷髅头骨权杖 + 幽绿魂火
  const sx = 5.8;
  ctx.save();
  ctx.translate(3.4, -13.6);
  ctx.rotate(cast);
  ctx.translate(-3.4, 13.6);
  strokeSeg(ctx, sx - 0.5, 0.2, sx + 0.3, -21.2, m.edge, 2.0);
  strokeSeg(ctx, sx - 0.5, 0.2, sx + 0.3, -21.2, m.woodDark, 1.1);
  ctx.beginPath();
  ctx.arc(sx + 0.3, -23.0, 3.6, 0, Math.PI * 2);
  ctx.fillStyle = opts.dim ? 'rgba(130, 170, 160, 0.22)' : 'rgba(94, 242, 200, 0.32)';
  ctx.fill();
  magicGlow(ctx, opts, sx + 0.3, -23.0, 4.4, soulCol, 1.4);
  poly(ctx, [[sx - 1.3, -23.8], [sx + 1.9, -23.8], [sx + 1.4, -21.0], [sx - 0.8, -21.0]], m.boneLit, m.edge, 0.48);
  ctx.fillStyle = soulCol;
  ctx.fillRect(sx - 0.7, -23.0, 0.7, 0.6);
  ctx.fillRect(sx + 0.6, -23.0, 0.7, 0.6);
  poly(ctx, [[2.6, -14.8], [4.0, -14.4], [5.8, -12.0], [4.6, -11.2], [2.4, -13.4]], m.ironDark, m.edge, 0.46);
  ctx.restore();
  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   3. 巫医（witch-doctor · 185 金 · 自然魔 10 / 治疗光环）
   部落彩绘大木面具祭司：羽冠彩绘面具 + 骨饰阵营披风 + 摇铃药葫芦法杖
   ========================================================================= */
function paintWitchDoctor(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const f = opts.pose?.joints?.front;
  const cast = f ? f.aim * 0.2 + f.release * 0.24 - f.load * 0.12 : 0;
  const fl = (opts.idle?.wind ?? 0);
  ctx.save();
  ctx.scale(opts.facing, 1);
  drawGroundShadow(ctx, 1.4, 0.7, 6.4, 2.5);

  if (opts.march) {
    walkingLegs(ctx, opts.march.front, m.edge, m.leatherMid, m.leatherDark, m.ironDark, 9.8);
  } else {
    poly(ctx, [[-2.4, -9.8], [-0.4, -9.8], [-1.6, -0.4], [-3.2, -0.5]], m.leatherDark, m.edge, 0.48);
    poly(ctx, [[0.3, -9.8], [2.3, -9.6], [3.0, -0.2], [1.2, -0.2]], m.leatherMid, m.edge, 0.48);
  }

  ctx.save();
  breathe(ctx, opts.idle);
  poly(ctx, [[-3.4, -10.8], [3.2, -10.6], [3.8, -5.6], [-3.6, -5.8]], pal.mid, m.edge, 0.52);
  poly(ctx, [[-3.2, -10.6], [0.2, -10.5], [0.0, -5.8], [-3.4, -5.9]], pal.lit);
  poly(ctx, [[-3.2, -16.4], [3.0, -16.0], [2.9, -10.0], [-3.0, -10.2]], m.leatherMid, m.edge, 0.54);
  poly(ctx, [[-3.8, -16.6], [3.6, -16.2], [4.0, -13.6], [-4.0, -13.8]], pal.mid, m.edge, 0.46);

  // 标志性大型彩绘部落木面具 + 对称五彩羽冠（实心盖住颈部）
  const hx = 0.2;
  const hy = -18.8;
  // 扇形羽冠
  for (const ang of [-0.6, -0.3, 0, 0.3, 0.6]) {
    const a = ang + fl * 0.05;
    const fx = hx + Math.sin(a) * 5.2;
    const fy = hy - 2.2 - Math.cos(a) * 4.2;
    strokeSeg(ctx, hx + Math.sin(ang) * 1.4, hy - 2.0, fx, fy, Math.abs(ang) > 0.4 ? pal.lit : m.goldLit, 1.25);
  }
  poly(ctx, [[hx - 2.5, hy - 2.6], [hx + 2.5, hy - 2.6], [hx + 2.0, hy + 2.4], [hx - 2.0, hy + 2.4]], m.woodLit, m.edge, 0.54);
  poly(ctx, [[hx - 2.2, hy - 0.6], [hx + 2.2, hy - 0.6], [hx + 2.0, hy + 0.6], [hx - 2.0, hy + 0.6]], pal.lit);
  ctx.fillStyle = m.slimeLit;
  ctx.fillRect(hx - 1.4, hy - 1.7, 0.9, 0.75);
  ctx.fillRect(hx + 0.5, hy - 1.7, 0.9, 0.75);

  // 药葫芦摇铃图腾杖 + 淡绿灵光
  const sx = 5.8;
  ctx.save();
  ctx.translate(3.4, -13.6);
  ctx.rotate(cast);
  ctx.translate(-3.4, 13.6);
  strokeSeg(ctx, sx - 0.5, 0.2, sx + 0.3, -21.8, m.woodMid, 1.25);
  ctx.beginPath();
  ctx.arc(sx + 0.5, -22.2, 3.2, 0, Math.PI * 2);
  ctx.fillStyle = opts.dim ? 'rgba(130, 175, 130, 0.24)' : 'rgba(110, 224, 146, 0.38)';
  ctx.fill();
  magicGlow(ctx, opts, sx + 0.5, -22.2, 4.0, opts.dim ? '#82af82' : '#6ee092', 2.2);
  ctx.beginPath();
  ctx.ellipse(sx + 0.4, -22.2, 1.8, 2.3, 0.15, 0, Math.PI * 2);
  ctx.fillStyle = m.goldMid;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.48;
  ctx.stroke();

  // 右臂握持药葫芦法杖
  poly(ctx, [[2.6, -15.4], [4.0, -15.0], [5.8, -12.4], [4.6, -11.6]], m.leatherLit, m.edge, 0.46);
  ctx.beginPath();
  ctx.arc(5.4, -12.2, 0.9, 0, Math.PI * 2);
  ctx.fillStyle = m.skinLit;
  ctx.fill();
  ctx.restore();

  // 左臂与部落骨羽摇铃
  ctx.save();
  ctx.translate(-3.2, -15.2);
  ctx.rotate(fl * 0.14 - cast * 0.6);
  ctx.translate(3.2, 15.2);
  poly(ctx, [[-3.8, -15.4], [-2.4, -15.0], [-5.2, -12.6], [-6.2, -13.6]], m.leatherMid, m.edge, 0.46);
  ctx.beginPath();
  ctx.arc(-5.6, -13.2, 0.85, 0, Math.PI * 2);
  ctx.fillStyle = m.skinLit;
  ctx.fill();
  strokeSeg(ctx, -5.6, -13.2, -7.2, -16.6, m.woodLit, 0.9);
  ctx.beginPath();
  ctx.arc(-7.4, -17.2, 1.45, 0, Math.PI * 2);
  ctx.fillStyle = m.boneLit;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.42;
  ctx.stroke();
  strokeSeg(ctx, -7.4, -18.4, -8.8, -19.8, pal.lit, 0.72);
  strokeSeg(ctx, -7.4, -18.4, -6.2, -20.0, m.slimeLit, 0.72);
  ctx.restore();
  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   4. 诅咒骑士（cursed-knight · 195 金 · 冲锋 / 诅咒光环）
   暗铁亡灵战马 + 紫眸双角暗甲死骑 + 破损阵营披风 + 符文紫光双手暗剑
   ========================================================================= */
function paintCursedKnight(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const vio = opts.dim ? '#9a8ca8' : '#c06eff';
  const q = quadrupedGait(opts, { style: 'horse', hipX: [-7.6, -5.7, 5.1, 6.1], hipY: -6.0, groundY: [-0.55, 1.0], reach: 1.02 });
  const f = opts.pose?.joints?.front;
  const slash = f ? f.strike * 1.05 - f.load * 0.48 : 0;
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

  // 暗影战马远腿
  if (q.active) {
    drawQuadrupedLeg(ctx, q.legs[0], m.edge, m.ironDark, m.purpleDark, 2.3, 1.48);
    drawQuadrupedLeg(ctx, q.legs[2], m.edge, m.ironDark, m.purpleDark, 2.3, 1.48);
  } else {
    poly(ctx, [[-8.6, -6.2], [-6.6, -6.2], [-8.4, -0.8], [-9.8, -1.0]], m.ironDark, m.edge, 0.5);
    poly(ctx, [[4.0, -6.2], [6.2, -6.2], [9.4, -2.0], [7.8, -1.2]], m.ironDark, m.edge, 0.5);
  }

  // 黑曜重甲暗马身 + 撕裂锯齿阵营马披衣
  beginBody();
  poly(ctx, [[-10.2, -13.0], [8.6, -12.6], [8.0, -5.8], [-8.6, -5.8]], m.ironDark, m.edge, 0.6);
  poly(ctx, [
    [-10.2, -12.8], [8.4, -12.4], [9.0, -6.0], [6.0, -7.8], [2.8, -5.6], [-0.8, -7.6], [-4.6, -5.6], [-8.0, -7.4], [-10.6, -5.8],
  ], pal.shade, m.edge, 0.52);
  poly(ctx, [[-9.8, -12.6], [0.2, -12.5], [-0.6, -7.4], [-4.6, -5.8], [-8.0, -7.4], [-10.2, -6.0]], pal.mid);
  ctx.restore();

  // 近腿
  if (q.active) {
    drawQuadrupedLeg(ctx, q.legs[1], m.edge, m.steelShade, m.ironDark, 2.4, 1.54);
    drawQuadrupedLeg(ctx, q.legs[3], m.edge, m.steelShade, m.ironDark, 2.4, 1.54);
  } else {
    poly(ctx, [[-6.8, -5.8], [-4.6, -5.8], [-5.0, 0.9], [-7.0, 0.9]], m.steelShade, m.edge, 0.52);
    poly(ctx, [[5.0, -5.8], [7.2, -5.8], [10.2, -2.6], [8.6, -1.2], [7.0, 0.8], [5.4, 0.6], [6.6, -2.4]], m.steelShade, m.edge, 0.52);
  }

  // 骨感暗马颈 + 暗铁角盔诅咒死骑
  beginBody();
  ctx.save();
  ctx.translate(7.4, -12.6);
  ctx.rotate(q.neckPitch + (!q.active && opts.idle ? Math.sin(opts.idle.wheel * 1.4) * 0.035 : 0));
  ctx.translate(-7.4, 12.6);
  poly(ctx, [[4.6, -12.8], [8.0, -19.6], [11.6, -18.6], [9.8, -11.4]], m.ironDark, m.edge, 0.56);
  poly(ctx, [[8.0, -19.6], [11.4, -19.0], [13.8, -15.2], [11.8, -14.0], [9.0, -15.8]], m.steelShade, m.edge, 0.54);
  ctx.fillStyle = vio;
  ctx.fillRect(10.6, -17.6, 1.0, 0.7);
  ctx.restore();

  poly(ctx, [[-1.8, -13.0], [1.6, -12.8], [2.0, -7.2], [-0.4, -7.2]], m.ironDark, m.edge, 0.48);
  ctx.save();
  if (q.riderLean || q.riderBob) {
    ctx.translate(0, -13.0 + q.riderBob);
    ctx.rotate(q.riderLean);
    ctx.translate(0, 13.0);
  }
  ctx.save();
  ctx.translate(-2.6, -19.8);
  ctx.rotate(fl * 0.14 + q.tailSwing * 0.6);
  ctx.translate(2.6, 19.8);
  poly(ctx, [[-2.6, -19.8], [-8.6, -16.8], [-7.2, -12.4], [-2.6, -13.4]], m.purpleDark, m.edge, 0.48);
  ctx.restore();
  poly(ctx, [[-3.0, -20.0], [2.8, -19.6], [2.4, -12.6], [-2.8, -12.8]], m.ironDark, m.edge, 0.58);
  poly(ctx, [[-1.6, -19.2], [1.6, -19.0], [1.4, -13.0], [-1.6, -13.2]], pal.mid);
  poly(ctx, [[-1.2, -21.0], [1.6, -20.8], [1.8, -19.4], [-1.4, -19.6]], m.ironDark);
  poly(ctx, [[-2.0, -22.4], [-1.6, -24.8], [0.3, -25.8], [2.2, -24.4], [2.4, -22.2], [1.4, -20.8], [-1.4, -20.8]], m.steelShade, m.edge, 0.54);
  poly(ctx, [[-1.4, -24.2], [-4.2, -27.2], [-0.8, -25.0]], m.boneMid, m.edge, 0.42);
  poly(ctx, [[1.4, -24.2], [4.2, -27.2], [0.8, -25.0]], m.boneMid, m.edge, 0.42);
  ctx.fillStyle = vio;
  ctx.fillRect(0.6, -22.8, 1.1, 0.65);

  ctx.save();
  ctx.translate(2.0, -16.8);
  ctx.rotate(slash);
  ctx.translate(-2.0, 16.8);
  strokeSeg(ctx, 2.0, -16.8, 14.8, -25.6, m.edge, 2.4);
  strokeSeg(ctx, 2.0, -16.8, 14.8, -25.6, m.steelMid, 1.35);
  strokeSeg(ctx, 4.4, -18.4, 13.8, -24.8, vio, 0.68);
  strokeSeg(ctx, 1.0, -18.2, 4.0, -15.4, m.steelLit, 1.2);
  magicGlow(ctx, opts, 11.2, -23.0, 3.0, vio, 1.1);
  ctx.restore();
  ctx.restore();

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   5. 诅咒师（curser · 145 金 · 暗魔 12 / 咒缚 / 威吓）
   紫黑高领蒙面咒术士：手捧发光紫咒魔典 + 扭曲黑曜咒刃杖
   ========================================================================= */
function paintCurser(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const vio = opts.dim ? '#9a8ca8' : '#c672ff';
  const f = opts.pose?.joints?.front;
  const cast = f ? f.aim * 0.22 + f.release * 0.24 - f.load * 0.12 : 0;
  ctx.save();
  ctx.scale(opts.facing, 1);
  drawGroundShadow(ctx, 1.4, 0.7, 6.2, 2.4);

  ctx.save();
  breathe(ctx, opts.idle);
  if (opts.march) ctx.rotate(Math.sin(opts.march.front.phase) * 0.05 * opts.march.front.weight);

  poly(ctx, [[-3.4, -15.8], [3.2, -15.6], [4.6, -0.2], [-4.6, -0.2]], m.purpleDark, m.edge, 0.56);
  poly(ctx, [[-3.2, -15.6], [0.2, -15.5], [0.0, -0.4], [-4.2, -0.4]], m.purpleMid);
  poly(ctx, [[-4.0, -16.0], [3.8, -15.8], [4.2, -12.0], [-4.2, -12.2]], pal.mid, m.edge, 0.48);

  // 高领兜帽面纱头颅
  poly(ctx, [[-2.4, -15.6], [-2.2, -20.2], [0.1, -21.8], [2.4, -20.0], [2.2, -15.6]], m.purpleDark, m.edge, 0.54);
  ctx.fillStyle = vio;
  ctx.fillRect(-0.8, -18.2, 0.8, 0.6);
  ctx.fillRect(0.5, -18.2, 0.8, 0.6);

  // 左手托发光咒术魔典 + 右手紫晶短咒杖
  poly(ctx, [[-5.6, -13.6], [-1.8, -13.2], [-1.6, -9.8], [-5.4, -10.2]], m.ironDark, vio, 0.6);
  ctx.save();
  ctx.translate(3.8, -12.0);
  ctx.rotate(cast);
  ctx.translate(-3.8, 12.0);
  ctx.beginPath();
  ctx.arc(5.4, -17.4, 3.0, 0, Math.PI * 2);
  ctx.fillStyle = m.hexGlow;
  ctx.fill();
  magicGlow(ctx, opts, 5.4, -17.4, 3.8, vio, 0.5);
  strokeSeg(ctx, 3.8, -11.4, 5.6, -17.6, m.ironDark, 1.25);
  poly(ctx, [[5.6, -19.2], [6.8, -17.4], [5.6, -15.6], [4.4, -17.4]], vio, m.edge, 0.42);
  ctx.restore();
  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   6. 幻术师（illusionist · 160 金 · 召唤幻象）
   银面宫廷幻术师：双色分割礼袍 + 悬浮棱镜晶镜与环绕镜片
   ========================================================================= */
function paintIllusionist(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const cyan = opts.dim ? '#96b4c0' : '#7ae6ff';
  const f = opts.pose?.joints?.front;
  const cast = f ? f.aim * 0.2 + f.release * 0.24 - f.load * 0.1 : 0;
  const bob = opts.idle ? Math.sin(opts.idle.wheel * 2.4) * 1.1 : 0;
  ctx.save();
  ctx.scale(opts.facing, 1);
  drawGroundShadow(ctx, 1.4, 0.7, 6.2, 2.4);

  ctx.save();
  breathe(ctx, opts.idle);
  if (opts.march) ctx.rotate(Math.sin(opts.march.front.phase) * 0.05 * opts.march.front.weight);

  // 双色宫廷幻术长袍（左阵营色、右青银色）
  poly(ctx, [[-3.4, -15.8], [3.2, -15.6], [4.6, -0.2], [-4.6, -0.2]], m.steelMid, m.edge, 0.56);
  poly(ctx, [[-3.2, -15.6], [0.2, -15.5], [0.0, -0.4], [-4.4, -0.4]], pal.mid);
  poly(ctx, [[-3.2, -15.6], [-1.2, -15.6], [-1.6, -0.4], [-4.4, -0.4]], pal.lit);
  // 高立银边礼领
  poly(ctx, [[-4.0, -17.2], [0.0, -15.2], [4.0, -17.2], [3.6, -13.0], [-3.6, -13.2]], pal.mid, m.steelLit, 0.52);

  // 实心脖颈 + 银质半面具头颅
  const hx = 0.0;
  const hy = -18.2;
  drawFaceNeck(ctx, m, hx, hy);
  poly(ctx, [[hx - 1.8, hy - 1.5], [hx + 1.8, hy - 1.5], [hx + 1.8, hy + 0.5], [hx - 1.8, hy + 0.5]], m.steelLit, m.edge, 0.48);
  poly(ctx, [[hx - 2.0, hy - 1.5], [hx - 1.4, hy - 3.6], [hx + 1.4, hy - 3.6], [hx + 2.0, hy - 1.5]], m.purpleMid, m.edge, 0.46);

  // 悬浮棱镜晶镜（右侧主棱镜 + 左侧小镜片，一眼认出幻术师）
  ctx.save();
  ctx.translate(cast * 5, bob - cast * 2.2);
  ctx.beginPath();
  ctx.arc(6.0, -16.8, 3.4, 0, Math.PI * 2);
  ctx.fillStyle = opts.dim ? 'rgba(140, 175, 190, 0.22)' : 'rgba(122, 230, 255, 0.34)';
  ctx.fill();
  magicGlow(ctx, opts, 6.0, -16.8, 4.2, cyan, 0.9);
  poly(ctx, [[6.0, -20.2], [8.0, -16.8], [6.0, -13.4], [4.0, -16.8]], cyan, m.steelLit, 0.6);
  ctx.restore();
  ctx.save();
  ctx.translate(0, -bob * 0.85);
  poly(ctx, [[-6.0, -18.2], [-4.8, -16.0], [-6.0, -13.8], [-7.2, -16.0]], cyan, m.steelLit, 0.5);
  ctx.restore();
  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   7. 幽灵（ghost · 130 金 · 穿行）
   半透明青白怨灵：飘忽残破殓衣 + 空洞亮眼 + 前伸幽爪 + 胸口阵营魂火
   ========================================================================= */
function paintGhost(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const f = opts.pose?.joints?.front;
  const ph = flapPhase(opts, 3.4, 0.5);
  const hover = Math.sin(ph) * 1.45;
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 0.8, 1.0, 6.2, 2.1, 0.16);

  ctx.save();
  ctx.translate(f ? (f.strike - f.load) * 2.8 : 0, hover);
  ctx.rotate(Math.cos(ph * 0.7) * 0.045 + (f ? (f.strike - f.load) * 0.14 : 0));
  ctx.globalAlpha *= 0.86;
  const gGrad = ctx.createLinearGradient(0, -22, 0, -1);
  gGrad.addColorStop(0, opts.dim ? 'rgba(205, 220, 218, 0.92)' : 'rgba(218, 252, 244, 0.92)');
  gGrad.addColorStop(0.6, opts.dim ? 'rgba(155, 180, 178, 0.65)' : 'rgba(138, 226, 206, 0.68)');
  gGrad.addColorStop(1, 'rgba(138, 226, 206, 0.08)');

  ctx.beginPath();
  ctx.moveTo(-4.0, -17.2);
  ctx.quadraticCurveTo(0.2, -22.6, 4.4, -17.0);
  ctx.quadraticCurveTo(6.0, -10.2, 4.4, -2.2);
  ctx.lineTo(2.0, -5.2);
  ctx.lineTo(-0.2, -1.0);
  ctx.lineTo(-2.4, -5.4);
  ctx.lineTo(-5.0, -2.0);
  ctx.quadraticCurveTo(-5.8, -10.2, -4.0, -17.2);
  ctx.closePath();
  ctx.fillStyle = gGrad;
  ctx.fill();
  ctx.strokeStyle = opts.dim ? 'rgba(100, 120, 118, 0.6)' : 'rgba(60, 152, 136, 0.72)';
  ctx.lineWidth = 0.62;
  ctx.stroke();

  // 胸口阵营魂火核（1x 清晰分红蓝）
  ctx.beginPath();
  ctx.arc(0.4, -12.2, 2.2, 0, Math.PI * 2);
  ctx.fillStyle = pal.mid;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0.2, -12.6, 1.1, 0, Math.PI * 2);
  ctx.fillStyle = pal.lit;
  ctx.fill();
  magicGlow(ctx, opts, 0.4, -12.2, 3.2, pal.lit, 1.2);

  // 空洞暗眼与惊嚎口
  ctx.fillStyle = '#1b302c';
  ctx.fillRect(-1.0, -18.2, 1.0, 1.2);
  ctx.fillRect(0.9, -18.2, 1.0, 1.2);
  ctx.beginPath();
  ctx.ellipse(0.4, -15.8, 0.9, 1.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // 前伸苍白怨爪
  poly(ctx, [[3.2, -14.8], [8.4, -14.0], [7.8, -12.2], [3.0, -12.8]], gGrad, opts.dim ? '#6d8280' : '#409e8d', 0.48);
  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   8. 地狱犬（hellhound · 155 金 · 移 5 / 撕咬）
   炭黑熔岩烈鬃魔犬（对称四足飞奔）+ 炽焰脊鬃与火焰尾 + 铁刺阵营项圈
   ========================================================================= */
function paintHellhound(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const fireLit = opts.dim ? '#d1be9f' : '#ffcf52';
  const fireMid = opts.dim ? '#a8896f' : '#eb5e28';
  const q = quadrupedGait(opts, { style: 'wolf', hipX: [-6.2, -4.8, 5.3, 5.7], hipY: -5.5, groundY: [-0.5, 0.9], reach: 1.04 });
  const f = opts.pose?.joints?.front;
  const fl = (opts.idle?.wind ?? 0);
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.0 + q.surgeX * 0.4, 1.1, 10.6 * q.shadowScale, 3.6 * q.shadowScale);

  const beginBody = () => {
    ctx.save();
    if (q.active) {
      ctx.translate(q.surgeX, q.bob);
      ctx.translate(0, -8.2);
      ctx.rotate(q.pitch + (f ? (f.strike - f.load) * 0.14 : 0));
      ctx.translate(0, 8.2);
    } else {
      breathe(ctx, opts.idle);
      if (f) {
        ctx.translate(0, -8.2);
        ctx.rotate((f.strike - f.load) * 0.14);
        ctx.translate(0, 8.2);
      }
    }
  };

  // 烈焰魔尾（随跃扑劲风猛甩）
  beginBody();
  ctx.save();
  ctx.translate(-8.6, -8.4);
  ctx.rotate(fl * 0.18 + q.tailSwing);
  ctx.translate(8.6, 8.4);
  poly(ctx, [[-8.6, -9.2], [-14.2, -11.6], [-15.8, -9.2], [-12.6, -7.8], [-8.4, -7.4]], fireMid, m.edgeSoft, 0.42);
  poly(ctx, [[-9.2, -9.0], [-13.6, -10.8], [-12.4, -8.8]], fireLit);
  ctx.restore();
  ctx.restore();

  // 远侧炭黑奔袭关节腿
  if (q.active) {
    drawQuadrupedLeg(ctx, q.legs[0], m.edge, m.ironDark, m.ironDark, 2.1, 1.38);
    drawQuadrupedLeg(ctx, q.legs[2], m.edge, m.ironDark, m.ironDark, 2.1, 1.38);
  } else {
    poly(ctx, [[-7.2, -5.8], [-5.2, -5.8], [-8.6, -0.6], [-10.0, -1.0]], m.ironDark, m.edge, 0.5);
    poly(ctx, [[4.2, -5.8], [6.4, -5.8], [10.0, -1.8], [8.4, -0.8]], m.ironDark, m.edge, 0.5);
  }

  // 炭黑熔岩肌肉犬躯 + 背部烈焰鬃脊 + 阵营铁刺项圈
  beginBody();
  poly(ctx, [[-9.0, -10.0], [-1.8, -11.0], [5.8, -10.8], [8.8, -8.0], [7.2, -5.0], [-7.2, -5.0], [-9.2, -7.4]], m.ironDark, m.edge, 0.6);
  const maneWhip = fl * 0.7 + q.weight * 0.85;
  poly(ctx, [[-6.8, -10.4], [-4.8 - maneWhip * 0.5, -13.6 + fl * 0.5], [-2.2, -10.8], [0.4 - maneWhip * 0.5, -14.2 - fl * 0.5], [3.0, -10.8], [5.8 - maneWhip * 0.5, -14.0 + fl * 0.5], [7.6, -10.4]], fireMid);
  poly(ctx, [[-4.8 - maneWhip * 0.4, -12.8 + fl * 0.4], [-3.2, -10.8], [0.4 - maneWhip * 0.4, -13.4 - fl * 0.4], [2.2, -10.8], [5.6 - maneWhip * 0.4, -13.2 + fl * 0.4], [6.6, -10.6]], fireLit);
  poly(ctx, [[5.6, -11.4], [8.4, -10.6], [7.8, -7.4], [5.0, -8.2]], pal.lit, m.edge, 0.48);
  ctx.restore();

  // 近侧奔跃犬腿
  if (q.active) {
    drawQuadrupedLeg(ctx, q.legs[1], m.edge, m.steelShade, m.ironDark, 2.2, 1.44);
    drawQuadrupedLeg(ctx, q.legs[3], m.edge, m.steelShade, m.ironDark, 2.2, 1.44);
  } else {
    poly(ctx, [[-5.8, -5.4], [-3.8, -5.4], [-5.8, 0.9], [-7.4, 0.8]], m.steelShade, m.edge, 0.52);
    poly(ctx, [[4.6, -5.4], [6.8, -5.4], [10.8, -1.4], [9.4, 0.6], [8.0, 0.3], [8.6, -1.4], [5.2, -3.4]], m.steelShade, m.edge, 0.52);
  }

  // 炽眼獠牙恶犬头颅（扑击前伸低头撕咬）
  beginBody();
  ctx.save();
  ctx.translate(8.4, -10.6);
  ctx.rotate((f ? f.strike * 0.22 - f.load * 0.14 : 0) + q.neckPitch);
  ctx.translate(-8.4, 10.6);
  poly(ctx, [[6.8, -11.2], [11.2, -14.2], [15.4, -11.2], [14.2, -9.8], [10.4, -10.4]], m.ironDark, m.edge, 0.56);
  poly(ctx, [[10.4, -10.2], [14.6, -8.6], [13.6, -7.6], [9.8, -9.0]], m.steelShade, m.edge, 0.46);
  poly(ctx, [[12.6, -9.8], [13.2, -8.6], [12.0, -9.8]], m.boneLit);
  poly(ctx, [[8.6, -13.0], [8.8, -16.2], [10.6, -13.6]], m.ironDark, m.edge, 0.44);
  ctx.fillStyle = fireLit;
  ctx.fillRect(11.4, -12.6, 1.1, 0.7);
  ctx.restore();

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   9. 精灵弓手（elf-archer · 175 金 · 射程 5 / 穿隙）
   单体修长银绿轻甲精灵神射手：长金发尖耳 + 飘逸阵营披风 + 高大鎏金精灵反曲长弓
   ========================================================================= */
function paintElfArcher(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const f = opts.pose?.joints?.front;
  const pull = f ? f.pull * 2.8 - f.release * 1.4 : 0;
  const aim = f ? f.aim * 0.12 - f.kick * 0.14 : 0;
  const fl = (opts.idle?.wind ?? 0);
  ctx.save();
  ctx.scale(opts.facing, 1);
  drawGroundShadow(ctx, 1.4, 0.6, 5.8, 2.2);

  // 修长优雅精灵轻甲双腿（实心连至腰摆 -10.4）
  if (opts.march) {
    walkingLegs(ctx, opts.march.front, m.edge, m.greenMid, m.greenShade, m.ironDark, 10.4);
  } else {
    poly(ctx, [[-2.0, -10.4], [-0.3, -10.4], [-1.8, -0.4], [-3.2, -0.5]], m.greenShade, m.edge, 0.48);
    poly(ctx, [[0.3, -10.4], [2.0, -10.2], [2.8, -0.2], [1.1, -0.2]], m.greenMid, m.edge, 0.48);
    poly(ctx, [[-3.3, -3.4], [-1.5, -3.2], [-1.6, 0.5], [-3.4, 0.4]], m.steelMid);
    poly(ctx, [[1.0, -3.4], [2.8, -3.2], [3.0, 0.6], [1.0, 0.6]], m.steelLit);
  }

  ctx.save();
  breathe(ctx, opts.idle);

  // 飘逸阵营长披风与银绿轻甲衣摆
  ctx.save();
  ctx.translate(-2.8, -16.6);
  ctx.rotate(fl * 0.12);
  ctx.translate(2.8, 16.6);
  poly(ctx, [[-2.8, -16.6], [-7.2, -10.6], [-6.0, -2.4], [-1.4, -6.2], [1.2, -16.0]], pal.mid, m.edge, 0.5);
  poly(ctx, [[-2.6, -16.4], [-6.2, -10.6], [-5.2, -4.4], [-2.0, -7.2]], pal.lit);
  ctx.restore();
  poly(ctx, [[-2.6, -10.8], [2.4, -10.6], [2.8, -6.4], [-2.8, -6.6]], m.greenLit, m.goldMid, 0.46);
  poly(ctx, [[-2.4, -16.6], [2.4, -16.2], [2.2, -10.0], [-2.4, -10.2]], m.steelLit, m.edge, 0.54);
  poly(ctx, [[-1.4, -16.2], [1.4, -16.0], [1.2, -10.2], [-1.4, -10.4]], m.greenMid);
  strokeSeg(ctx, -2.2, -16.2, 2.2, -16.0, m.goldLit, 0.65);

  // 实心脖颈 + 长金发尖耳精灵头颅
  const hx = 0.2;
  const hy = -19.0;
  drawFaceNeck(ctx, m, hx, hy);
  poly(ctx, [[hx - 2.2, hy - 1.2], [hx - 1.6, hy - 3.0], [hx + 1.4, hy - 2.8], [hx + 1.8, hy - 1.2], [hx - 1.0, hy - 1.2], [hx - 2.8, hy + 2.4], [hx - 3.6, hy + 0.6]], m.goldLit, m.edgeSoft, 0.42);
  poly(ctx, [[hx - 1.4, hy - 0.2], [hx - 3.4, hy - 1.0], [hx - 2.4, hy + 0.4]], m.skinLit);

  // 高大修长鎏金精灵长弓（射程 5 的标志性高弓剪影）
  const bx = 6.2;
  const by = -14.6;
  ctx.save();
  ctx.translate(2.0, -15.0);
  ctx.rotate(aim);
  ctx.translate(-2.0, 15.0);
  ctx.beginPath();
  ctx.moveTo(bx - 1.8, by - 8.2);
  ctx.quadraticCurveTo(bx + 3.6 - pull * 0.2, by, bx - 1.8, by + 8.2);
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 2.0;
  ctx.stroke();
  ctx.strokeStyle = m.goldLit;
  ctx.lineWidth = 1.05;
  ctx.stroke();
  const nockX = bx - 3.4 - pull;
  strokeSeg(ctx, bx - 1.7, by - 7.8, nockX, by, m.clothLit, 0.42);
  strokeSeg(ctx, bx - 1.7, by + 7.8, nockX, by, m.clothLit, 0.42);
  if (!f?.empty) {
    strokeSeg(ctx, nockX, by, bx + 5.6 - pull * 0.7, by - 0.4, m.edge, 1.15);
    strokeSeg(ctx, nockX, by, bx + 5.6 - pull * 0.7, by - 0.4, m.steelLit, 0.62);
    poly(ctx, [[bx + 5.0 - pull * 0.7, by - 1.2], [bx + 7.6 - pull * 0.7, by - 0.4], [bx + 5.0 - pull * 0.7, by + 0.4]], m.steelLit, m.edge, 0.42);
  }
  // 双臂张弓搭箭（左拉弦臂 + 右持弓臂）
  poly(ctx, [[-2.4, -15.6], [-1.0, -15.4], [nockX + 0.2, by + 0.5], [nockX - 0.4, by - 0.6]], m.greenMid, m.edge, 0.44);
  poly(ctx, [[1.4, -15.6], [2.6, -15.2], [bx + 0.6, by + 0.5], [bx - 0.4, by - 0.5]], m.greenLit, m.edge, 0.44);
  ctx.restore();

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   10. 小恶魔（imp · 55 金 · 空 · 召唤）
   顽皮暗红小恶魔：左右对称展开小蝠翼 + 双小角 + 桃心尖尾 + 小铁叉与火星
   ========================================================================= */
function drawImpWing(ctx: CanvasRenderingContext2D, m: FantasyEra2Mat, side: -1 | 1, w: WingKinematics): void {
  const s = side === -1 ? 1.0 : 0.92;
  const ox = side * 1.4;
  const oy = -11.4;
  const tx = side * 10.0 * s;
  const ty = -17.4;
  const p = (x: number, y: number): [number, number] => frontWingPt(ox, oy, x, y, side, w, 11, 1.15);
  ctx.beginPath();
  ctx.moveTo(...p(ox, oy));
  ctx.lineTo(...p(ox + side * 2.8 * s, ty - 0.6));
  ctx.quadraticCurveTo(...p(tx - side * 1.4 * s, ty - 1.2), ...p(tx, ty + 1.2));
  ctx.quadraticCurveTo(...p(tx - side * 2.6 * s, ty + 3.6), ...p(ox + side * 0.6, oy + 0.8));
  ctx.closePath();
  ctx.fillStyle = side === -1 ? '#8a3535' : '#572020';
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.44;
  ctx.stroke();
}

function paintImp(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const impRed = opts.dim ? '#967c78' : '#c24d42';
  const impDark = opts.dim ? '#6e5c59' : '#852e27';
  const f = opts.pose?.joints?.front;
  const w = wingStroke(opts, 5.2, 1.4, 0.9);
  const cast = f ? f.aim * 0.2 + f.release * 0.28 - f.load * 0.14 : 0;
  ctx.save();
  ctx.scale(opts.facing, 1);

  const sy = opts.airborne ? 10.2 : 0.8;
  drawGroundShadow(ctx, 0.8, sy, 6.2 * w.shadowScale, 2.2 * w.shadowScale, opts.airborne ? 0.2 : 0.3);

  ctx.save();
  ctx.translate(f ? (f.release - f.load) * 1.8 : 0, w.lift);
  ctx.rotate(w.pitch * 0.85);

  // 背后左右对称展翼（三段关节快拍收折）
  drawImpWing(ctx, m, 1, w);
  drawImpWing(ctx, m, -1, w);
  if (w.gust > 0.15) drawWingGust(ctx, 0, -9.2, 5.8, 1.6, w.gust * 0.7, 'rgba(255, 168, 130, 0.65)');
  // 桃心尖尾
  ctx.beginPath();
  ctx.moveTo(-2.4, -8.2);
  ctx.quadraticCurveTo(-7.2, -6.2, -8.8, -9.8);
  ctx.strokeStyle = impDark;
  ctx.lineWidth = 0.95;
  ctx.stroke();
  poly(ctx, [[-8.6, -9.6], [-10.4, -10.8], [-8.8, -11.4]], impRed);

  // 小巧身躯与收拢双爪
  poly(ctx, [[-1.6, -8.4], [-0.4, -8.4], [-1.4, -4.6], [-2.4, -4.8]], impDark, m.edge, 0.44);
  poly(ctx, [[0.4, -8.4], [1.6, -8.2], [2.2, -4.4], [1.0, -4.4]], impRed, m.edge, 0.44);
  poly(ctx, [[-2.2, -13.0], [2.2, -12.8], [1.8, -8.0], [-2.0, -8.2]], impRed, m.edge, 0.5);
  poly(ctx, [[-2.1, -9.4], [2.0, -9.2], [2.0, -7.8], [-2.1, -8.0]], pal.lit);

  // 实心脖颈 + 双角坏笑恶魔头
  const hx = 0.4;
  const hy = -14.8;
  poly(ctx, [[hx - 0.8, -13.4], [hx + 0.8, -13.4], [hx + 0.8, -12.4], [hx - 0.8, -12.4]], impDark);
  poly(ctx, [[hx - 1.6, hy - 1.3], [hx + 1.6, hy - 1.3], [hx + 1.8, hy + 0.6], [hx + 0.8, hy + 1.7], [hx - 1.0, hy + 1.7], [hx - 1.7, hy + 0.5]], impRed, m.edge, 0.48);
  poly(ctx, [[hx - 1.2, hy - 1.2], [hx - 2.6, hy - 3.4], [hx - 0.5, hy - 1.6]], m.boneLit, m.edge, 0.36);
  poly(ctx, [[hx + 1.2, hy - 1.2], [hx + 2.6, hy - 3.4], [hx + 0.5, hy - 1.6]], m.boneLit, m.edge, 0.36);
  ctx.fillStyle = m.goldLit;
  ctx.fillRect(hx + 0.3, hy - 0.4, 0.8, 0.55);

  // 顽皮双小爪臂 + 小三叉戟
  poly(ctx, [[-2.6, -12.2], [-1.6, -12.0], [-4.2, -10.2], [-4.8, -11.0]], impDark, m.edge, 0.4);
  ctx.save();
  ctx.translate(2.4, -12.0);
  ctx.rotate(cast);
  ctx.translate(-2.4, 12.0);
  poly(ctx, [[1.4, -12.2], [2.4, -11.8], [4.2, -12.4], [3.6, -13.2]], impRed, m.edge, 0.4);
  strokeSeg(ctx, 2.2, -9.6, 6.8, -17.0, m.ironDark, 1.0);
  strokeSeg(ctx, 5.4, -17.6, 8.2, -16.4, m.steelLit, 0.8);
  strokeSeg(ctx, 5.4, -17.6, 6.2, -19.2, m.steelLit, 0.72);
  strokeSeg(ctx, 6.8, -17.0, 7.6, -18.8, m.steelLit, 0.72);
  strokeSeg(ctx, 8.2, -16.4, 9.0, -18.0, m.steelLit, 0.72);
  ctx.restore();

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   11. 火元素（fire-elemental · 170 金 · 火系 / 燃焰）
   炽烈烈焰风暴巨人：旋涡火尾底座 + 熔岩黑曜护臂 + 阵营符文腰环
   ========================================================================= */
function paintFireElemental(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const f1 = opts.dim ? '#d4c3a7' : '#fff08a';
  const f2 = opts.dim ? '#ba9e7c' : '#ff982b';
  const f3 = opts.dim ? '#8f725c' : '#d93d1a';
  const f = opts.pose?.joints?.front;
  const ph = flapPhase(opts, 4.4, 0.2);
  const pulse = Math.sin(ph) * 0.045;
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 0.8, 1.0, 8.2, 3.0, 0.28);

  ctx.save();
  ctx.scale(1 - pulse * 0.7, 1 + pulse);
  if (f) ctx.rotate((f.release - f.load) * 0.14);

  const grad = ctx.createLinearGradient(0, -25, 0, 0);
  grad.addColorStop(0, f1);
  grad.addColorStop(0.45, f2);
  grad.addColorStop(1, f3);

  // 旋转火焰躯体剪影
  ctx.beginPath();
  ctx.moveTo(0.0, 0.8);
  ctx.quadraticCurveTo(-5.8, -3.6, -3.8, -9.2);
  ctx.quadraticCurveTo(-8.4, -13.6, -5.8, -19.4);
  ctx.lineTo(-2.6, -18.2);
  ctx.lineTo(-0.4, -26.2);
  ctx.lineTo(2.4, -20.8);
  ctx.lineTo(5.6, -23.6);
  ctx.quadraticCurveTo(8.0, -14.8, 4.2, -9.0);
  ctx.quadraticCurveTo(5.6, -3.4, 0.0, 0.8);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = f3;
  ctx.lineWidth = 0.65;
  ctx.stroke();

  // 核心炽白火心
  ctx.beginPath();
  ctx.ellipse(0.2, -13.6, 2.8, 5.2, 0, 0, Math.PI * 2);
  ctx.fillStyle = f1;
  ctx.fill();
  magicGlow(ctx, opts, 0.2, -14.2, 6.2, f2, 0.4);

  // 黑曜岩腕环 + 阵营约束符文腰环（清晰辨识阵营归属）
  poly(ctx, [[-4.8, -9.8], [4.8, -9.6], [4.0, -7.6], [-4.0, -7.8]], pal.mid, m.goldLit, 0.55);
  poly(ctx, [[-9.6, -14.8], [-5.2, -15.4], [-5.0, -12.4], [-9.2, -11.8]], m.ironDark, f2, 0.55);
  poly(ctx, [[5.2, -15.4], [9.8, -14.6], [9.4, -11.6], [5.0, -12.4]], m.ironDark, f2, 0.55);

  // 炽白怒目（焦炭眼眶 + 炽白瞳光，高对比度清晰可读）
  ctx.fillStyle = '#5c1808';
  ctx.fillRect(-2.3, -19.0, 1.9, 1.3);
  ctx.fillRect(0.6, -19.0, 1.9, 1.3);
  ctx.fillStyle = '#fffef0';
  ctx.fillRect(-1.9, -18.7, 1.1, 0.75);
  ctx.fillRect(1.0, -18.7, 1.1, 0.75);

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   12. 水元素（water-elemental · 160 金 · 水系 / 霜缚）
   半透明碧蓝巨浪水灵：浪花旋涡基座 + 拱起浪肩 + 冰白双目与阵营珊瑚护环
   ========================================================================= */
function paintWaterElemental(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const w1 = opts.dim ? '#bed0d8' : '#b8f3ff';
  const w2 = opts.dim ? '#8aa3b0' : '#3ea4d8';
  const w3 = opts.dim ? '#5a707c' : '#1b5f94';
  const f = opts.pose?.joints?.front;
  const ph = flapPhase(opts, 3.6, 1.0);
  const wave = Math.sin(ph) * 0.045;
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 0.8, 1.0, 8.8, 3.2, 0.24);
  ctx.beginPath();
  ctx.ellipse(0, 0.8, 9.2 + Math.sin(ph) * 0.6, 3.2, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(62, 164, 216, 0.26)';
  ctx.fill();

  ctx.save();
  ctx.scale(1 + wave, 1 - wave * 0.8);
  if (f) ctx.rotate((f.release - f.load) * 0.14);

  const grad = ctx.createLinearGradient(-4, -24, 4, 1);
  grad.addColorStop(0, w1);
  grad.addColorStop(0.45, w2);
  grad.addColorStop(1, w3);

  ctx.beginPath();
  ctx.moveTo(-6.2, 0.4);
  ctx.quadraticCurveTo(-5.8, -6.4, -4.4, -10.8);
  ctx.quadraticCurveTo(-9.2, -13.6, -7.8, -18.4);
  ctx.quadraticCurveTo(-4.4, -20.2, -2.4, -18.4);
  ctx.quadraticCurveTo(0.0, -24.8, 3.6, -22.2);
  ctx.quadraticCurveTo(6.2, -20.4, 4.4, -17.6);
  ctx.quadraticCurveTo(9.4, -15.4, 7.6, -11.4);
  ctx.quadraticCurveTo(5.6, -6.2, 6.2, 0.4);
  ctx.quadraticCurveTo(0.0, 2.2, -6.2, 0.4);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = w3;
  ctx.lineWidth = 0.62;
  ctx.stroke();

  // 阵营约束水环与浪花高光
  poly(ctx, [[-4.8, -10.4], [4.8, -10.2], [4.2, -8.2], [-4.2, -8.4]], pal.mid, m.steelLit, 0.5);
  magicGlow(ctx, opts, 0.0, -14.8, 5.2, w1, 1.3);
  ctx.beginPath();
  ctx.ellipse(-2.6, -16.4, 1.8, 3.2, -0.2, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-1.4, -19.2, 1.2, 0.75);
  ctx.fillRect(1.0, -19.2, 1.2, 0.75);

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   13. 土元素（earth-elemental · 190 金 · 甲 9 / 筑墙）
   厚重花岗岩巨像傀儡：巨型块石双肩与巨拳 + 发光琥珀岩心裂缝 + 阵营石带
   ========================================================================= */
function paintEarthElemental(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const f = opts.pose?.joints?.front;
  const slam = f ? f.strike * 1.1 - f.load * 0.55 : 0;
  const step = opts.march ? Math.sin(opts.march.front.phase) * opts.march.front.weight : 0;
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.4, 1.2, 10.8, 4.0, 0.36);

  // 粗重石柱双腿
  ctx.save();
  ctx.translate(-3.4, -9.2);
  ctx.rotate(step * 0.22);
  ctx.translate(3.4, 9.2);
  poly(ctx, [[-5.6, -9.2], [-1.2, -9.2], [-1.8, 0.6], [-6.2, 0.6]], m.stoneShade, m.edge, 0.58);
  ctx.restore();
  ctx.save();
  ctx.translate(3.4, -9.1);
  ctx.rotate(-step * 0.22);
  ctx.translate(-3.4, 9.1);
  poly(ctx, [[1.2, -9.2], [5.6, -9.0], [6.2, 0.8], [1.8, 0.8]], m.stoneMid, m.edge, 0.58);
  ctx.restore();

  ctx.save();
  breathe(ctx, opts.idle);
  if (f) ctx.rotate((f.strike - f.load) * 0.1);

  // 块状花岗岩巨躯 + 琥珀地脉矿石核 + 阵营缠石布带
  poly(ctx, [[-6.8, -19.8], [0.2, -21.4], [6.8, -19.2], [5.8, -8.8], [-5.8, -9.0]], m.stoneMid, m.edge, 0.64);
  poly(ctx, [[-6.4, -19.5], [0.2, -21.0], [0.4, -9.0], [-5.5, -9.2]], m.stoneLit);
  // 阵营束腰石带
  poly(ctx, [[-6.0, -11.4], [6.0, -11.2], [5.8, -9.0], [-5.8, -9.2]], pal.mid, m.edgeSoft, 0.48);
  // 胸口琥珀矿晶核心
  poly(ctx, [[0.0, -16.8], [2.2, -14.6], [0.0, -12.4], [-2.2, -14.6]], m.goldLit, m.edge, 0.45);
  magicGlow(ctx, opts, 0.0, -14.6, 3.2, m.goldLit, 0.6);
  // 嵌于双肩之间的岩石头颅
  poly(ctx, [[-2.6, -23.4], [2.6, -23.4], [3.0, -19.2], [-3.0, -19.2]], m.stoneLit, m.edge, 0.58);
  ctx.fillStyle = m.goldLit;
  ctx.fillRect(-1.5, -21.6, 1.1, 0.75);
  ctx.fillRect(0.6, -21.6, 1.1, 0.75);

  // 巨型岩石双拳（垂落身侧，9 甲厚重压迫感！）
  ctx.save();
  ctx.translate(-7.0, -17.6);
  ctx.rotate(-slam * 0.55);
  ctx.translate(7.0, 17.6);
  poly(ctx, [[-10.4, -17.6], [-6.2, -18.2], [-5.8, -8.2], [-10.6, -8.6]], m.stoneLit, m.edge, 0.6);
  ctx.restore();
  ctx.save();
  ctx.translate(7.0, -17.6);
  ctx.rotate(slam);
  ctx.translate(-7.0, 17.6);
  poly(ctx, [[6.2, -18.0], [10.6, -17.2], [10.8, -7.8], [5.8, -8.2]], m.stoneMid, m.edge, 0.6);
  ctx.restore();

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   14. 风元素（air-elemental · 165 金 · 空 · 移 5 / 击退）
   轻盈银白青风旋涡精灵：螺旋气流尾 + 对称回旋风带 + 阵营风纹肩环 + 空中投影
   ========================================================================= */
function paintAirElemental(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const a1 = opts.dim ? '#d8e2e6' : '#f2fdff';
  const a2 = opts.dim ? '#9eb2bc' : '#8fdcf0';
  const f = opts.pose?.joints?.front;
  const ph = flapPhase(opts, 4.8, 2.0);
  const hover = Math.sin(ph) * 1.4;
  ctx.save();
  ctx.scale(opts.facing, 1);

  const sy = opts.airborne ? 10.2 : 1.0;
  drawGroundShadow(ctx, 0.6, sy, 8.2, 2.8, opts.airborne ? 0.16 : 0.24);

  ctx.save();
  ctx.translate(0, hover);
  ctx.rotate(Math.cos(ph * 0.7) * 0.05 + (f ? (f.release - f.load) * 0.14 : 0));

  // 螺旋疾风旋涡尾锥
  const grad = ctx.createLinearGradient(0, -25, 0, -2);
  grad.addColorStop(0, a1);
  grad.addColorStop(0.6, a2);
  grad.addColorStop(1, 'rgba(143, 220, 240, 0.12)');
  ctx.beginPath();
  ctx.moveTo(0.0, -2.0);
  ctx.quadraticCurveTo(-5.8, -7.6, -3.4, -12.8);
  ctx.quadraticCurveTo(-8.2, -16.6, -4.6, -20.8);
  ctx.quadraticCurveTo(0.0, -25.4, 4.8, -20.6);
  ctx.quadraticCurveTo(8.2, -16.4, 3.6, -12.6);
  ctx.quadraticCurveTo(5.8, -7.4, 0.0, -2.0);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = a2;
  ctx.lineWidth = 0.62;
  ctx.stroke();

  // 对称双层环形气流风带
  ctx.beginPath();
  ctx.ellipse(0, -8.8, 7.6 + Math.sin(ph) * 0.7, 2.0, -0.1 + Math.cos(ph) * 0.08, 0, Math.PI * 2);
  ctx.strokeStyle = a1;
  ctx.lineWidth = 1.05;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, -15.4, 9.8 - Math.sin(ph) * 0.7, 2.6, 0.12 - Math.cos(ph) * 0.08, 0, Math.PI * 2);
  ctx.strokeStyle = a2;
  ctx.lineWidth = 1.15;
  ctx.stroke();

  // 阵营风纹胸带与青亮双目
  poly(ctx, [[-4.2, -16.6], [4.2, -16.4], [3.4, -14.2], [-3.4, -14.4]], pal.lit, m.steelLit, 0.45);
  ctx.fillStyle = '#24667a';
  ctx.fillRect(-1.5, -20.2, 1.1, 0.7);
  ctx.fillRect(0.8, -20.2, 1.1, 0.7);

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   15. 矮人王（dwarf-king · 360 金 · 时代 3 英雄 · 甲 8 / 护甲光环 / 盾墙）
   敦厚威严金冠长须矮人君主：鎏金符文全钢重甲 + 阵营王者披风 + 巨型符文金锤与金边大盾
   ========================================================================= */
function paintDwarfKing(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const axeReady = (((opts.unit as { status?: Record<string, number> } | undefined)?.status?.['hero-throw-axe'] ?? 0) > 0);
  const f = opts.pose?.joints?.front;
  const swing = f ? f.strike * 1.16 - f.load * 0.52 : (axeReady ? -0.26 : 0);
  const fl = (opts.idle?.wind ?? 0);
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.2, 1.0, 9.2, 3.6, 0.36);

  // 投斧蓄势态：脚下鎏金符文充能环（一眼认出射程 3 免费投斧已就绪！）
  if (axeReady && !opts.dim) {
    const p = opts.idle ? Math.sin(opts.idle.wheel * 3.0) * 0.6 : 0;
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0.6, 1.0, 10.2 + p, 3.6 + p * 0.32, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 214, 72, 0.85)';
    ctx.lineWidth = 1.25;
    ctx.stroke();
    ctx.restore();
  }

  // 王者长披风
  ctx.save();
  ctx.translate(-5.0, -16.8);
  ctx.rotate(fl * 0.09);
  ctx.translate(5.0, 16.8);
  poly(ctx, [[-5.0, -16.8], [-8.8, -8.8], [-7.2, -0.8], [4.6, -1.2], [5.4, -16.2]], pal.shade, m.goldLit, 0.56);
  ctx.restore();

  // 敦厚矮人重钢护腿
  if (opts.march) {
    walkingLegs(ctx, opts.march.front, m.edge, m.steelLit, m.steelShade, m.ironDark, 8.4);
  } else {
    poly(ctx, [[-4.2, -8.4], [-0.8, -8.4], [-1.4, 0.4], [-4.8, 0.4]], m.steelShade, m.edge, 0.56);
    poly(ctx, [[0.8, -8.4], [4.2, -8.2], [4.8, 0.6], [1.4, 0.6]], m.steelLit, m.edge, 0.56);
  }

  ctx.save();
  breathe(ctx, opts.idle);
  if (f) ctx.rotate((f.strike - f.load) * 0.09);

  // 宽阔鎏金全钢板甲胸铠与对称金边重肩铠
  poly(ctx, [[-4.8, -9.2], [4.6, -9.0], [5.2, -4.8], [-5.0, -5.0]], pal.mid, m.goldLit, 0.56);
  poly(ctx, [[-5.0, -17.0], [4.8, -16.8], [4.6, -8.6], [-4.8, -8.8]], m.steelLit, m.edge, 0.62);
  poly(ctx, [[-6.0, -17.2], [-2.2, -17.4], [-2.2, -13.8], [-6.0, -14.0]], m.steelLit, m.goldLit, 0.58);
  poly(ctx, [[2.2, -17.2], [6.0, -16.8], [5.8, -13.6], [2.2, -13.8]], m.steelMid, m.goldLit, 0.58);

  // 实心金领 + 标志性雪白/金褐编辫长须 + 黄金尖顶矮人王冠盔
  const hx = 0.0;
  const hy = -18.8;
  drawFaceNeck(ctx, m, hx, hy);
  // 宏伟双金扣长胡须（一直垂到胸甲！）
  poly(ctx, [[hx - 2.6, hy + 0.6], [hx + 2.6, hy + 0.6], [hx + 2.0, -10.8], [hx, -9.2], [hx - 2.0, -10.8]], m.clothLit, m.edge, 0.52);
  strokeSeg(ctx, hx - 1.4, -12.6, hx + 1.4, -12.6, m.goldLit, 0.85);
  // 金冠重钢王盔
  poly(ctx, [[hx - 2.6, hy - 0.8], [hx - 2.4, hy - 3.6], [hx + 2.4, hy - 3.6], [hx + 2.6, hy - 0.8]], m.steelLit, m.edge, 0.56);
  poly(ctx, [[hx - 2.8, hy - 2.8], [hx - 2.4, hy - 5.2], [hx - 1.0, hy - 3.6], [hx, hy - 5.8], [hx + 1.0, hy - 3.6], [hx + 2.4, hy - 5.2], [hx + 2.8, hy - 2.8]], m.goldLit, m.edge, 0.46);

  // 右手巨型鎏金符文矮人王战锤（投斧蓄势时高举发光；掷斧出手飞行期间离手仅保留挥臂余势！）
  ctx.save();
  ctx.translate(4.8, -15.0);
  ctx.rotate(swing);
  ctx.translate(-4.8, 15.0);
  poly(ctx, [[3.4, -15.8], [5.2, -15.4], [7.2, -12.2], [5.6, -11.2], [3.2, -14.0]], m.steelLit, m.edge, 0.5);
  if (!f?.empty) {
    strokeSeg(ctx, 5.4, -2.0, 8.0, -23.6, m.edge, 2.4);
    strokeSeg(ctx, 5.4, -2.0, 8.0, -23.6, m.woodMid, 1.35);
    if (axeReady && !opts.dim) {
      magicGlow(ctx, opts, 8.0, -22.6, 7.2, '#ffcf33', 0.4);
    }
    poly(ctx, [[4.2, -25.4], [12.0, -24.6], [11.6, -19.6], [3.8, -20.4]], axeReady && !opts.dim ? '#ffe270' : m.steelLit, m.goldLit, axeReady ? 1.05 : 0.72);
    poly(ctx, [[6.8, -24.4], [9.0, -24.2], [8.8, -20.2], [6.6, -20.4]], axeReady && !opts.dim ? '#fff9d6' : pal.mid);
    if (axeReady && !opts.dim && opts.idle) {
      ctx.save();
      for (let i = 0; i < 3; i++) {
        const ang = opts.idle.wheel * 3.8 + i * 2.1;
        ctx.fillStyle = i === 0 ? '#ffffff' : '#ffcf38';
        ctx.beginPath();
        ctx.arc(8.0 + Math.cos(ang) * 5.2, -22.5 + Math.sin(ang) * 3.8, 0.95, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }
  ctx.restore();

  // 左手黄金纹章矮人重盾
  poly(ctx, [[-7.2, -15.6], [-1.8, -15.4], [-2.2, -7.2], [-4.6, -5.2], [-7.4, -7.4]], pal.mid, m.goldLit, 0.95);
  poly(ctx, [[-6.8, -15.2], [-4.5, -15.2], [-4.6, -5.8], [-7.0, -7.6]], pal.lit);
  ctx.beginPath();
  ctx.arc(-4.6, -11.0, 1.4, 0, Math.PI * 2);
  ctx.fillStyle = m.goldLit;
  ctx.fill();

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   16. 大史莱姆（slime-giant · 130 金 · 血 50 / 移 5 · 召唤）
   比时代 2 史莱姆更硕大尖跃的深翠胶质体：带动态跃动凝胶顶刺与多面阵营晶核
   ========================================================================= */
function paintSlimeGiant(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.0, 1.4, 12.6, 4.8, 0.30);
  ctx.save();
  slimeSquash(ctx, opts, 0.8);
  const grad = ctx.createRadialGradient(-4.0, -13.0, 1.6, 0, -8.0, 14.0);
  grad.addColorStop(0, m.slimeLit);
  grad.addColorStop(0.55, m.slimeMid);
  grad.addColorStop(1, m.slimeShade);

  ctx.beginPath();
  ctx.moveTo(-11.6, 0.6);
  ctx.bezierCurveTo(-12.4, -10.8, -7.4, -18.8, -1.6, -18.2);
  ctx.lineTo(0.8, -21.2);
  ctx.lineTo(3.4, -17.6);
  ctx.bezierCurveTo(8.8, -16.8, 12.2, -9.8, 11.6, 0.6);
  ctx.quadraticCurveTo(0, 3.6, -11.6, 0.6);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.64;
  ctx.stroke();

  // 菱形阵营大晶核
  poly(ctx, [[0.6, -12.6], [4.4, -8.2], [0.6, -3.8], [-3.2, -8.2]], pal.mid, pal.lit, 0.6);
  ctx.beginPath();
  ctx.ellipse(-4.8, -12.8, 3.4, 1.6, -0.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.68)';
  ctx.fill();

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   17. 史莱姆牢大（slime-boss · 520 金 · 时代 3 英雄 · 血 222）
   霸气又传神的巨无霸金冠史莱姆魔王：巨型满溢胶质穹体 + 头顶黄金王冠 + 腹内吞噬骑士剑盾
   ========================================================================= */
function paintSlimeBoss(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.2, 1.8, 15.2, 5.8, 0.34);

  // 溢出黏液底裙
  ctx.beginPath();
  ctx.ellipse(0, 1.2, 14.4, 5.2, 0, 0, Math.PI * 2);
  ctx.fillStyle = m.slimeShade;
  ctx.fill();

  ctx.save();
  slimeSquash(ctx, opts, 1.7);

  const grad = ctx.createRadialGradient(-4.8, -16.6, 2.0, 0, -10.0, 17.5);
  grad.addColorStop(0, m.slimeLit);
  grad.addColorStop(0.52, m.slimeMid);
  grad.addColorStop(1, m.slimeShade);

  // 巨硕饱满胶质魔王体
  ctx.beginPath();
  ctx.moveTo(-13.8, 1.0);
  ctx.bezierCurveTo(-15.0, -13.6, -8.8, -23.4, 0.0, -23.0);
  ctx.bezierCurveTo(9.0, -22.6, 14.8, -13.0, 13.8, 1.0);
  ctx.quadraticCurveTo(0, 4.6, -13.8, 1.0);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.72;
  ctx.stroke();

  // 腹内悬浮的璀璨多面阵营大王核 + 半消化铁剑与气泡（纯晶核史莱姆美学，无多余小眼避免大王核幻视成嘴！）
  strokeSeg(ctx, -8.8, -5.0, -4.4, -12.0, 'rgba(223, 230, 236, 0.62)', 1.25);
  strokeSeg(ctx, -9.6, -6.6, -7.2, -5.0, 'rgba(223, 230, 236, 0.62)', 1.1);
  // 悬浮气泡
  ctx.beginPath();
  ctx.arc(7.4, -11.2, 1.45, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.36)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(6.0, -5.2, 1.0, 0, Math.PI * 2);
  ctx.fill();
  // 多面体鎏金镶边王者大晶核（居中稳重，通透宝石质感）
  poly(ctx, [
    [0.0, -16.8], [3.8, -14.2], [5.0, -9.8], [3.2, -5.4],
    [0.0, -3.8], [-3.2, -5.4], [-5.0, -9.8], [-3.8, -14.2],
  ], pal.mid, m.goldLit, 0.72);
  poly(ctx, [[0.0, -16.2], [2.4, -13.6], [0.0, -9.8], [-2.8, -13.6]], pal.lit);
  poly(ctx, [[-3.4, -13.8], [0.0, -9.8], [-4.4, -9.8]], pal.lit);
  poly(ctx, [[0.0, -9.8], [4.4, -9.8], [2.8, -5.8], [0.0, -4.4]], pal.shade);
  poly(ctx, [[0.0, -12.8], [1.8, -10.2], [0.0, -7.8], [-1.8, -10.2]], '#fff7dc');

  // 高光水弧
  ctx.beginPath();
  ctx.ellipse(-6.4, -16.6, 4.4, 1.9, -0.52, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.74)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(-9.2, -12.6, 1.15, 0, Math.PI * 2);
  ctx.fill();

  // 标志性歪戴黄金大王冠（坐稳在胶质头顶）
  poly(ctx, [
    [-5.4, -21.8], [-6.2, -28.0], [-2.6, -24.8], [0.2, -29.2],
    [2.8, -24.8], [6.2, -27.8], [5.4, -21.8],
  ], m.goldLit, m.edge, 0.58);
  poly(ctx, [[-5.2, -22.6], [5.2, -22.6], [5.4, -21.4], [-5.4, -21.4]], pal.mid, m.edgeSoft, 0.4);
  ctx.beginPath();
  ctx.arc(0.2, -25.2, 1.2, 0, Math.PI * 2);
  ctx.fillStyle = pal.lit;
  ctx.fill();

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   18. 暗夜死灵法师（night-necromancer · 320 金 · 时代 3 英雄 · 元素护壁）
   凌空悬浮亡灵君主：高耸新月角黑曜王冠 + 宽幅紫红阵营王者披风 + 冥光死神巨镰与环绕魂火
   ========================================================================= */
function paintNightNecromancer(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const soul = opts.dim ? '#96b6b2' : '#5af5d2';
  const vio = opts.dim ? '#9b8ca8' : '#c674ff';
  const f = opts.pose?.joints?.front;
  const ph = flapPhase(opts, 3.2, 0.7);
  const hover = Math.sin(ph) * 1.4;
  const cast = f ? f.aim * 0.2 + f.release * 0.28 - f.load * 0.14 : 0;
  ctx.save();
  ctx.scale(opts.facing, 1);

  // 悬浮暗影法阵基座
  drawGroundShadow(ctx, 0.8, 1.4, 9.6, 3.4, 0.30);
  ctx.beginPath();
  ctx.ellipse(0.4, 1.0, 9.8, 3.3, 0, 0, Math.PI * 2);
  ctx.strokeStyle = vio;
  ctx.lineWidth = 0.85;
  ctx.stroke();

  ctx.save();
  ctx.translate(0, hover);

  // 宽大悬浮撕裂王者死灵斗篷
  poly(ctx, [
    [-5.2, -19.2], [5.0, -18.8], [7.8, -2.2], [4.2, -4.8], [1.2, -1.6],
    [-1.8, -4.6], [-4.8, -1.8], [-8.0, -3.4],
  ], m.purpleDark, m.edge, 0.6);
  poly(ctx, [[-3.8, -19.0], [3.6, -18.8], [4.8, -3.2], [-4.8, -3.2]], m.ironDark);
  // 阵营鎏金高领护肩与王者垂带
  poly(ctx, [[-6.2, -20.2], [6.0, -19.8], [5.4, -14.8], [-5.6, -15.0]], pal.mid, m.goldLit, 0.58);
  poly(ctx, [[-1.8, -18.6], [1.8, -18.6], [2.4, -3.0], [-2.4, -3.0]], pal.mid, m.goldMid, 0.45);

  // 实心黑曜领 + 新月角亡灵王冠与冥火双目
  poly(ctx, [[-2.4, -18.8], [-2.2, -23.0], [0.0, -24.6], [2.2, -22.8], [2.4, -18.8]], m.ironDark, m.edge, 0.54);
  // 标志性巨大新月角黑曜王冠
  poly(ctx, [[-2.4, -22.8], [-5.4, -28.6], [-1.2, -24.2]], m.ironDark, m.goldLit, 0.5);
  poly(ctx, [[2.4, -22.8], [5.4, -28.6], [1.2, -24.2]], m.ironDark, m.goldLit, 0.5);
  ctx.fillStyle = soul;
  ctx.fillRect(-1.1, -21.2, 0.95, 0.7);
  ctx.fillRect(0.55, -21.2, 0.95, 0.7);

  // 右手冥光死神巨镰（英雄辨识核心！）
  ctx.save();
  ctx.translate(6.0, -14.8);
  ctx.rotate(cast);
  ctx.translate(-6.0, 14.8);
  strokeSeg(ctx, 5.4, -2.0, 8.4, -26.8, m.edge, 2.2);
  strokeSeg(ctx, 5.4, -2.0, 8.4, -26.8, m.ironDark, 1.25);
  ctx.beginPath();
  ctx.moveTo(8.2, -26.6);
  ctx.quadraticCurveTo(16.6, -25.4, 15.6, -17.6);
  ctx.quadraticCurveTo(13.0, -22.4, 7.6, -23.6);
  ctx.closePath();
  ctx.fillStyle = soul;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.52;
  ctx.stroke();
  magicGlow(ctx, opts, 12.0, -23.0, 3.6, soul, 0.6);
  ctx.restore();

  // 左手环绕悬浮魂火球（元素护壁）
  ctx.beginPath();
  ctx.arc(-7.4, -14.2 - hover * 0.5, 3.2, 0, Math.PI * 2);
  ctx.fillStyle = m.hexGlow;
  ctx.fill();
  magicGlow(ctx, opts, -7.4, -14.2 - hover * 0.5, 4.0, soul, 2.1);
  ctx.beginPath();
  ctx.arc(-7.4, -14.2 - hover * 0.5, 1.5, 0, Math.PI * 2);
  ctx.fillStyle = soul;
  ctx.fill();

  ctx.restore();
  ctx.restore();
}

export const FANTASY_ERA3B_UNIT_SPECS: Readonly<Record<string, Era1UnitSpec>> = {
  druid: { paint: paintDruid, ringRx: 10.8, ringRy: 4.7, barY: 4.8, hitTop: 29 },
  necromancer: { paint: paintNecromancer, ringRx: 10.8, ringRy: 4.7, barY: 4.8, hitTop: 28 },
  'witch-doctor': { paint: paintWitchDoctor, ringRx: 10.8, ringRy: 4.7, barY: 4.8, hitTop: 28 },
  'cursed-knight': { paint: paintCursedKnight, ringRx: 12.8, ringRy: 5.4, barY: 5.5, hitTop: 30 },
  curser: { paint: paintCurser, ringRx: 10.6, ringRy: 4.6, barY: 4.8, hitTop: 26 },
  illusionist: { paint: paintIllusionist, ringRx: 10.8, ringRy: 4.7, barY: 4.8, hitTop: 27 },
  ghost: { paint: paintGhost, ringRx: 10.4, ringRy: 4.4, barY: 4.6, hitTop: 26 },
  hellhound: { paint: paintHellhound, ringRx: 12.2, ringRy: 5.0, barY: 5.2, hitTop: 22 },
  'elf-archer': { paint: paintElfArcher, ringRx: 10.8, ringRy: 4.7, barY: 4.8, hitTop: 28 },
  imp: { paint: paintImp, ringRx: 9.8, ringRy: 4.1, barY: 3.4, hitTop: 24 },
  'fire-elemental': { paint: paintFireElemental, ringRx: 11.4, ringRy: 4.8, barY: 5.0, hitTop: 29 },
  'water-elemental': { paint: paintWaterElemental, ringRx: 11.4, ringRy: 4.8, barY: 5.0, hitTop: 28 },
  'earth-elemental': { paint: paintEarthElemental, ringRx: 12.6, ringRy: 5.4, barY: 5.6, hitTop: 28 },
  'air-elemental': { paint: paintAirElemental, ringRx: 11.4, ringRy: 4.7, barY: 3.6, hitTop: 29 },
  'dwarf-king': { paint: paintDwarfKing, ringRx: 12.2, ringRy: 5.2, barY: 5.5, hitTop: 30 },
  'slime-giant': { paint: paintSlimeGiant, ringRx: 12.4, ringRy: 5.2, barY: 5.5, hitTop: 24 },
  'slime-boss': { paint: paintSlimeBoss, ringRx: 14.2, ringRy: 6.0, barY: 6.4, hitTop: 32 },
  'night-necromancer': { paint: paintNightNecromancer, ringRx: 12.4, ringRy: 5.2, barY: 5.6, hitTop: 32 },
};
