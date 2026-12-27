/**
 * 「奇想」（Fantasy）时代 2 后 9 个单位（荒兽 / 绿皮 / 矮人 / 兽人酋长英雄）的斜俯视 3D 微缩绘制模块。
 *
 * 严格遵守 3/4 透视解剖对称、无浮空头颅与时代 2 铁器阶梯：
 * - 兽人/哥布林/荒兽以灰狼、巨蛛、锻铁砍斧、铆钉兽皮甲与铁箍橡木战车为主，
 *   为时代 3~4 的食人魔/巨魔/牛头人/双头巨人/机关傀儡/九头蛇留足体量与工艺空间；
 * - 兽人酋长（300金英雄）体格显著魁梧于兽人步兵，配角骨肩铠、背旗图腾与巨型双刃铁战斧。
 *
 * 覆盖单位（9）：
 *   wolf-rider / spider-rider / centaur / slime / goblin-trapper /
 *   goblin-kayak / dwarf-siegecart / orc-grunt / orc-chieftain
 */

import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';
import type { Era1UnitSpec } from './angled-units-era1.ts';
import { reactRank } from './combat-reaction.ts';
import { walkingLegs, type Step } from './march.ts';
import { breathe, flutter, settle } from './idle.ts';
import type { LimbPose } from './combat-joints.ts';
import { drawQuadrupedLeg, quadrupedGait, slimeSquash } from './combat-fantasy.ts';
import {
  drawGroundShadow,
  getEra2FantasyMat,
  poly,
  strokeSeg,
  type FantasyEra2Mat,
} from './angled-units-fantasy-era2a.ts';

interface BeastExtraMat {
  orcLit: string;
  orcMid: string;
  orcShade: string;
  gobLit: string;
  gobMid: string;
  gobShade: string;
  wolfLit: string;
  wolfMid: string;
  wolfShade: string;
  spiderLit: string;
  spiderMid: string;
  spiderDark: string;
  waterLit: string;
  waterMid: string;
  eyeRed: string;
  eyeGold: string;
}

function getBeastExtra(dim: boolean): BeastExtraMat {
  return {
    orcLit: dim ? '#959a89' : '#7f9656',
    orcMid: dim ? '#777b6d' : '#5e733b',
    orcShade: dim ? '#54574e' : '#3d4e24',
    gobLit: dim ? '#9ea38c' : '#96ad5a',
    gobMid: dim ? '#828773' : '#738c3e',
    gobShade: dim ? '#5d6153' : '#4a5e25',
    wolfLit: dim ? '#aba69e' : '#9e978e',
    wolfMid: dim ? '#86827c' : '#736d66',
    wolfShade: dim ? '#5e5b57' : '#4a4641',
    spiderLit: dim ? '#757178' : '#5e5166',
    spiderMid: dim ? '#565359' : '#3e3445',
    spiderDark: dim ? '#39373b' : '#251e2b',
    waterLit: dim ? '#9bb0b8' : '#8ac2d8',
    waterMid: dim ? '#758c96' : '#5693b2',
    eyeRed: dim ? '#b8827a' : '#e64938',
    eyeGold: dim ? '#c7b88b' : '#f5c542',
  };
}

/* =========================================================================
   1. 兽人狼骑士（wolf-rider · 55 金 · 穿林轻骑）
   凶猛灰褐林狼奔跃 + 佝偻兽人轻骑（皮肩带 + 阵营狼鞍巾 + 单手缺口铁斧）
   ========================================================================= */
function paintWolfRider(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const b = getBeastExtra(opts.dim);
  const q = quadrupedGait(opts, { style: 'wolf', hipX: [-6.4, -5.0, 5.1, 5.7], hipY: -5.4, groundY: [-0.5, 0.85] });
  const j = opts.pose?.joints?.front;
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.0 + q.surgeX * 0.4, 1.1, 10.6 * q.shadowScale, 3.8 * q.shadowScale);

  const beginBody = () => {
    ctx.save();
    if (q.active) {
      ctx.translate(q.surgeX, q.bob);
      ctx.translate(0, -7.8);
      ctx.rotate(q.pitch);
      ctx.translate(0, 7.8);
    } else if (opts.idle) {
      settle(ctx, 0, -7, opts.idle.sway * 0.02, -opts.idle.breath * 0.32);
    }
  };

  // 蓬松灰狼尾（奔跃时随步态水平甩动）
  beginBody();
  ctx.save();
  if (q.tailSwing) settle(ctx, -8.8, -8.0, q.tailSwing);
  poly(ctx, flutter(opts.idle, [[-8.8, -8.8], [-14.2, -7.2], [-15.2, -4.8], [-12.2, -5.0], [-8.6, -6.8]]), b.wolfMid, m.edge, 0.52);
  poly(ctx, flutter(opts.idle, [[-9.2, -8.4], [-13.6, -7.0], [-12.0, -6.0], [-8.8, -7.4]]), b.wolfLit);
  ctx.restore();
  ctx.restore();

  // 远侧狼腿（四拍旋转跃扑双节关节）
  if (q.active) {
    drawQuadrupedLeg(ctx, q.legs[0], m.edge, b.wolfShade, m.edge, 2.05, 1.35);
    drawQuadrupedLeg(ctx, q.legs[2], m.edge, b.wolfShade, m.edge, 2.05, 1.35);
  } else {
    poly(ctx, [[-7.4, -5.6], [-5.4, -5.6], [-8.6, -0.6], [-10.0, -1.0]], b.wolfShade, m.edge, 0.5);
    poly(ctx, [[4.0, -5.6], [6.2, -5.6], [9.6, -2.0], [8.0, -1.0]], b.wolfShade, m.edge, 0.5);
  }

  // 精瘦健壮灰狼躯干 + 阵营狼鞍毯与皮肚带
  beginBody();
  poly(ctx, [
    [-9.2, -9.8], [-2.2, -10.8], [5.4, -10.6], [8.6, -8.2],
    [7.4, -5.2], [-7.4, -5.0], [-9.4, -7.2],
  ], b.wolfMid, m.edge, 0.58);
  poly(ctx, [[-8.8, -9.6], [-2.0, -10.5], [5.0, -10.3], [7.2, -8.4], [5.4, -7.0], [-8.0, -7.4]], b.wolfLit);
  poly(ctx, [[-4.2, -10.8], [3.2, -10.7], [3.0, -6.6], [-4.2, -6.8]], pal.mid, m.edge, 0.48);
  poly(ctx, [[-4.0, -10.6], [-0.2, -10.6], [-0.4, -6.9], [-4.0, -7.0]], pal.lit);
  strokeSeg(ctx, -0.2, -10.6, -0.4, -5.2, m.leatherDark, 0.9);
  ctx.restore();

  // 近侧狼腿（有力奔跑）
  if (q.active) {
    drawQuadrupedLeg(ctx, q.legs[1], m.edge, b.wolfLit, b.wolfShade, 2.15, 1.42);
    drawQuadrupedLeg(ctx, q.legs[3], m.edge, b.wolfLit, b.wolfShade, 2.15, 1.42);
  } else {
    poly(ctx, [[-6.0, -5.2], [-4.0, -5.2], [-5.8, 0.8], [-7.4, 0.7]], b.wolfLit, m.edge, 0.52);
    poly(ctx, [[4.6, -5.4], [6.8, -5.4], [10.4, -1.6], [9.2, 0.4], [7.8, 0.2], [8.4, -1.6], [5.2, -3.4]], b.wolfLit, m.edge, 0.52);
  }

  // 蓬松灰狼颈毛 + 尖耳獠牙狼头 + 兽人骑手
  beginBody();
  ctx.save();
  if (q.neckPitch) settle(ctx, 7.2, -10.2, q.neckPitch);
  poly(ctx, [[4.6, -10.6], [7.8, -14.2], [11.6, -13.6], [9.4, -7.8]], b.wolfLit, m.edge, 0.56);
  poly(ctx, [[7.8, -14.2], [8.4, -16.8], [9.8, -14.0]], b.wolfMid, m.edge, 0.44);
  poly(ctx, [[9.6, -14.0], [10.6, -16.5], [11.4, -13.6]], b.wolfLit, m.edge, 0.44);
  poly(ctx, [[8.4, -14.0], [12.0, -13.4], [14.8, -10.6], [13.6, -9.6], [10.4, -10.4]], b.wolfMid, m.edge, 0.54);
  poly(ctx, [[10.6, -10.2], [13.8, -9.0], [13.0, -8.3], [10.2, -9.3]], b.wolfShade, m.edge, 0.44);
  ctx.fillStyle = b.eyeGold;
  ctx.fillRect(10.8, -12.6, 0.9, 0.65);
  ctx.restore();

  // 轻装兽人狼骑手（随奔袭前倾伏鞍 + 阵营皮肩布 + 单手铁斧）
  poly(ctx, [[-1.6, -10.6], [1.2, -10.6], [1.8, -6.2], [-0.6, -6.2]], m.leatherMid, m.edge, 0.48);
  ctx.save();
  if (q.riderLean || q.riderBob) settle(ctx, 0.0, -10.6, q.riderLean, q.riderBob);
  const lean = 1.0;
  poly(ctx, [[-2.6 + lean, -16.2], [2.4 + lean, -15.8], [2.1, -10.2], [-2.5, -10.4]], b.orcMid, m.edge, 0.56);
  poly(ctx, [[-2.4 + lean, -16.0], [0.4 + lean, -15.9], [0.2, -10.4], [-2.3, -10.5]], b.orcLit);
  poly(ctx, [[-2.4 + lean, -16.1], [-0.4 + lean, -16.0], [2.2, -10.8], [0.8, -10.6]], pal.mid);
  // 兽人头 + 獠牙 + 皮头带
  const hx = lean + 0.5;
  const hy = -18.2;
  poly(ctx, [[hx - 1.2, -16.6], [hx + 1.0, -16.4], [hx + 0.8, -15.2], [hx - 1.2, -15.4]], b.orcShade);
  poly(ctx, [
    [hx - 1.7, hy - 1.4], [hx + 1.6, hy - 1.4], [hx + 1.9, hy + 0.6],
    [hx + 1.0, hy + 1.9], [hx - 1.1, hy + 1.9], [hx - 1.8, hy + 0.5],
  ], b.orcLit, m.edge, 0.52);
  poly(ctx, [[hx - 1.9, hy - 1.3], [hx + 1.7, hy - 1.3], [hx + 1.7, hy - 0.5], [hx - 1.9, hy - 0.5]], pal.lit);
  poly(ctx, [[hx + 0.6, hy + 1.4], [hx + 1.1, hy + 0.4], [hx + 0.2, hy + 1.3]], m.boneLit);

  // 高举前劈单手缺口铁战斧
  ctx.save();
  const chop = (j?.strike ?? 0) * 1.18 - (j?.load ?? 0) * 0.62;
  if (chop) settle(ctx, 2.0 + lean, -15.0, chop);
  poly(ctx, [[1.4 + lean, -15.2], [2.6 + lean, -14.8], [5.4, -17.6], [4.2, -18.4]], b.orcLit, m.edge, 0.46);
  strokeSeg(ctx, 3.8, -16.4, 7.2, -23.0, m.edge, 1.9);
  strokeSeg(ctx, 3.8, -16.4, 7.2, -23.0, m.woodMid, 1.05);
  poly(ctx, [
    [5.8, -20.8], [7.2, -22.8], [10.2, -21.8], [9.4, -18.8], [6.4, -19.6],
  ], m.steelMid, m.edge, 0.5);
  poly(ctx, [[7.2, -22.6], [10.0, -21.7], [9.3, -19.1], [8.2, -20.6]], m.steelLit);
  ctx.restore();
  ctx.restore();

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   2. 蜘蛛骑士（spider-rider · 78 金 · 跳跃）
   八足对称洞穴巨蛛（左右严格各 4 条节肢）+ 敏捷哥布林夜袭骑手与钩矛
   ========================================================================= */
function drawSpiderLeg(
  ctx: CanvasRenderingContext2D,
  m: FantasyEra2Mat,
  sx: number,
  sy: number,
  kx: number,
  ky: number,
  fx: number,
  fy: number,
  col: string,
): void {
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(kx, ky);
  ctx.lineTo(fx, fy);
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 2.15;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.strokeStyle = col;
  ctx.lineWidth = 1.15;
  ctx.stroke();
}

function paintSpiderRider(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const b = getBeastExtra(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 0.6, 1.4, 12.2, 4.4);
  const j = opts.pose?.joints?.front;
  const moveW = opts.march ? opts.march.front.weight : (opts.pose?.joints?.pulse ?? 0);
  const movePh = opts.march ? opts.march.front.phase : (opts.pose?.joints ? opts.pose.joints.stride * Math.PI * 2 : 0);
  const crouch = opts.idle ? opts.idle.breath * 0.45 : 0;
  // 八足异相交替迈步波（抬足离地圆弧 + 支撑期贴地推进，告别同频滑行）
  const legStep = (phaseOff: number) => {
    if (moveW <= 0.02) return { dx: 0, lift: 0 };
    const a = movePh + phaseOff;
    return {
      dx: -Math.cos(a) * 2.55 * moveW,
      lift: Math.max(0, Math.sin(a)) * 2.65 * moveW,
    };
  };
  const f0 = legStep(0.0);
  const f1 = legStep(Math.PI);
  const f2 = legStep(0.45);
  const f3 = legStep(Math.PI + 0.45);
  const bodyBob = moveW > 0.02 ? -Math.abs(Math.sin(movePh)) * 0.85 * moveW : 0;

  // 1. 远侧 4 条对称蜘蛛节肢（严格异相波浪抬足爬行）
  drawSpiderLeg(ctx, m, -1.6, -7.8 + crouch + bodyBob, -6.2 + f0.dx * 0.45, -13.4 - f0.lift * 0.85, -11.4 + f0.dx, -3.4 - f0.lift, b.spiderDark);
  drawSpiderLeg(ctx, m, 0.4, -8.0 + crouch + bodyBob, -1.8 + f1.dx * 0.45, -14.2 - f1.lift * 0.85, -5.6 + f1.dx, -4.4 - f1.lift, b.spiderDark);
  drawSpiderLeg(ctx, m, 2.4, -8.0 + crouch + bodyBob, 4.4 + f2.dx * 0.45, -14.2 - f2.lift * 0.85, 8.2 + f2.dx, -4.2 - f2.lift, b.spiderDark);
  drawSpiderLeg(ctx, m, 4.4, -7.6 + crouch + bodyBob, 9.2 + f3.dx * 0.45, -13.0 - f3.lift * 0.85, 12.8 + f3.dx, -3.0 - f3.lift, b.spiderDark);

  ctx.save();
  ctx.translate(moveW > 0.02 ? Math.cos(movePh) * 0.55 * moveW : 0, crouch + bodyBob);
  if (moveW > 0.02) settle(ctx, 0, -8.2, 0.055 * moveW + Math.sin(movePh) * 0.03 * moveW);

  // 2. 饱满圆润巨蛛腹囊（带阵营警告斑纹）与头胸部
  const abdGrad = ctx.createRadialGradient(-6.2, -10.8, 1.0, -5.2, -8.8, 6.4);
  abdGrad.addColorStop(0, b.spiderLit);
  abdGrad.addColorStop(0.55, b.spiderMid);
  abdGrad.addColorStop(1, b.spiderDark);
  ctx.beginPath();
  ctx.ellipse(-5.4, -8.6, 5.6, 4.4, -0.18, 0, Math.PI * 2);
  ctx.fillStyle = abdGrad;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.58;
  ctx.stroke();
  // 腹背阵营沙漏斑纹（1x 极高辨识）
  poly(ctx, [[-7.6, -10.4], [-4.2, -10.2], [-5.8, -8.6], [-4.0, -7.2], [-7.4, -7.4], [-6.2, -8.6]], pal.lit);

  // 头胸部与多对猩红复眼 + 毒螯
  ctx.beginPath();
  ctx.ellipse(2.6, -7.6, 4.4, 3.1, 0.08, 0, Math.PI * 2);
  ctx.fillStyle = b.spiderMid;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.56;
  ctx.stroke();
  // 毒螯牙
  poly(ctx, [[6.2, -7.4], [8.4, -6.2], [7.4, -4.8], [5.8, -6.2]], m.boneMid, m.edge, 0.42);
  // 猩红复眼簇
  ctx.fillStyle = b.eyeRed;
  ctx.fillRect(5.2, -8.6, 0.9, 0.7);
  ctx.fillRect(6.3, -8.2, 0.8, 0.65);
  ctx.fillRect(5.5, -7.6, 0.75, 0.6);

  // 3. 敏捷哥布林蜘蛛骑手（坐于蛛背绳鞍 + 阵营披巾 + 钩刃长矛）
  poly(ctx, [[-2.0, -10.4], [4.2, -10.2], [3.6, -8.0], [-1.8, -8.2]], pal.mid, m.edgeSoft, 0.42);
  const rx = 1.2;
  poly(ctx, [[rx - 2.0, -15.6], [rx + 2.2, -15.3], [rx + 1.8, -10.2], [rx - 2.0, -10.3]], m.leatherMid, m.edge, 0.5);
  poly(ctx, [[rx - 2.0, -15.6], [rx + 2.0, -15.3], [rx + 1.6, -13.6], [rx - 1.9, -13.8]], pal.lit);
  // 实心脖颈 + 尖耳哥布林头
  const hx = rx + 0.5;
  const hy = -17.4;
  poly(ctx, [[hx - 1.0, -16.0], [hx + 0.8, -15.8], [hx + 0.6, -14.8], [hx - 1.0, -15.0]], b.gobShade);
  poly(ctx, [[hx - 1.5, hy - 1.2], [hx + 0.9, hy - 1.5], [hx + 2.4, hy + 0.2], [hx + 1.2, hy + 1.4], [hx - 1.2, hy + 1.4]], b.gobLit, m.edge, 0.48);
  poly(ctx, [[hx - 1.1, hy - 0.3], [hx - 4.2, hy - 1.3], [hx - 3.1, hy + 0.4], [hx - 1.0, hy + 0.5]], b.gobLit, m.edge, 0.42);
  poly(ctx, [[hx - 1.6, hy - 1.2], [hx + 1.5, hy - 1.4], [hx + 1.6, hy - 0.5], [hx - 1.6, hy - 0.4]], pal.mid);
  // 钩刃长矛（突刺动作）
  ctx.save();
  const thrust = (j?.strike ?? 0) * 4.5 - (j?.load ?? 0) * 2.2;
  if (thrust) ctx.translate(thrust, -thrust * 0.22);
  strokeSeg(ctx, -4.6, -12.6, 13.4, -18.8, m.edge, 1.75);
  strokeSeg(ctx, -4.6, -12.6, 13.4, -18.8, m.woodLit, 0.95);
  poly(ctx, [[12.6, -18.6], [16.4, -19.8], [13.8, -17.2]], m.steelLit, m.edge, 0.44);
  ctx.restore();
  ctx.restore();

  // 4. 近侧 4 条对称蜘蛛节肢（与远侧反相错步，落地有弹性抬弧）
  const n0 = legStep(Math.PI);
  const n1 = legStep(0.0);
  const n2 = legStep(Math.PI + 0.45);
  const n3 = legStep(0.45);
  drawSpiderLeg(ctx, m, -1.8, -6.6 + crouch + bodyBob, -7.4 + n0.dx * 0.45, -10.8 - n0.lift * 0.85, -12.2 + n0.dx, 1.4 - n0.lift, b.spiderLit);
  drawSpiderLeg(ctx, m, 0.0, -6.4 + crouch + bodyBob, -3.0 + n1.dx * 0.45, -11.4 - n1.lift * 0.85, -5.8 + n1.dx, 2.4 - n1.lift, b.spiderLit);
  drawSpiderLeg(ctx, m, 2.2, -6.4 + crouch + bodyBob, 3.6 + n2.dx * 0.45, -11.4 - n2.lift * 0.85, 6.2 + n2.dx, 2.4 - n2.lift, b.spiderLit);
  drawSpiderLeg(ctx, m, 4.4, -6.6 + crouch + bodyBob, 8.8 + n3.dx * 0.45, -10.6 - n3.lift * 0.85, 12.6 + n3.dx, 1.2 - n3.lift, b.spiderLit);

  ctx.restore();
}

/* =========================================================================
   3. 半人马（centaur · 105 金 · 游骑 / 射程 3）
   栗棕骏马下半身无缝衔接古铜精壮弓手上半身 + 阵营斜肩布 + 驰骋拉满反曲马弓
   ========================================================================= */
function paintCentaur(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const q = quadrupedGait(opts, { style: 'horse', hipX: [-6.6, -4.8, 4.4, 5.4], hipY: -6.2, groundY: [-0.55, 0.9], reach: 0.96 });
  const j = opts.pose?.joints?.front;
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.0 + q.surgeX * 0.4, 1.1, 10.6 * q.shadowScale, 4.0 * q.shadowScale);

  const beginBody = () => {
    ctx.save();
    if (q.active) {
      ctx.translate(q.surgeX, q.bob);
      ctx.translate(0, -9.2);
      ctx.rotate(q.pitch);
      ctx.translate(0, 9.2);
    } else if (opts.idle) {
      settle(ctx, 0, -9, opts.idle.sway * 0.018, -opts.idle.breath * 0.3);
    }
  };

  // 马尾
  beginBody();
  ctx.save();
  if (q.tailSwing) settle(ctx, -8.6, -10.6, q.tailSwing);
  poly(ctx, flutter(opts.idle, [[-8.6, -11.2], [-13.0, -9.0], [-13.4, -5.6], [-11.2, -6.4], [-9.2, -9.2]]), m.hairDark, m.edge, 0.5);
  ctx.restore();
  ctx.restore();

  // 远侧马腿（四拍驰骋关节腿）
  if (q.active) {
    drawQuadrupedLeg(ctx, q.legs[0], m.edge, m.horseShade, m.leatherDark, 2.2, 1.42);
    drawQuadrupedLeg(ctx, q.legs[2], m.edge, m.horseShade, m.leatherDark, 2.2, 1.42);
  } else {
    poly(ctx, [[-7.6, -6.4], [-5.6, -6.4], [-7.4, -1.0], [-8.8, -1.2]], m.horseShade, m.edge, 0.5);
    poly(ctx, [[3.4, -6.4], [5.4, -6.4], [8.2, -2.4], [6.8, -1.5]], m.horseShade, m.edge, 0.5);
  }

  // 骏马下半躯干 + 阵营护毯
  beginBody();
  poly(ctx, [
    [-9.0, -12.2], [-2.4, -13.0], [5.2, -12.6], [7.6, -10.0],
    [6.8, -6.2], [-7.4, -6.0], [-9.4, -8.8],
  ], m.horseMid, m.edge, 0.6);
  poly(ctx, [[-8.6, -12.0], [-2.2, -12.8], [4.8, -12.4], [6.6, -10.2], [5.4, -8.4], [-8.2, -8.8]], m.horseLit);
  poly(ctx, [[-4.4, -12.9], [4.2, -12.6], [4.0, -8.4], [-4.2, -8.6]], pal.mid, m.edge, 0.48);
  poly(ctx, [[-4.2, -12.7], [0.0, -12.7], [-0.2, -8.7], [-4.0, -8.8]], pal.lit);
  ctx.restore();

  // 近侧马腿
  if (q.active) {
    drawQuadrupedLeg(ctx, q.legs[1], m.edge, m.horseLit, m.leatherDark, 2.3, 1.48);
    drawQuadrupedLeg(ctx, q.legs[3], m.edge, m.horseLit, m.leatherDark, 2.3, 1.48);
  } else {
    poly(ctx, [[-5.8, -6.0], [-3.8, -6.0], [-4.2, 0.8], [-6.0, 0.8]], m.horseLit, m.edge, 0.52);
    poly(ctx, [[4.4, -6.2], [6.4, -6.4], [9.2, -3.4], [7.6, -2.0], [6.2, 0.6], [4.7, 0.4], [6.0, -2.8]], m.horseLit, m.edge, 0.52);
  }

  // 无缝衔接的人形精壮上半身（驰骋时略前倾稳控长弓）
  beginBody();
  ctx.save();
  if (q.riderLean || q.riderBob) settle(ctx, 4.2, -12.2, q.riderLean * 0.72, q.riderBob * 0.6);
  const tx = 4.2;
  poly(ctx, [[tx - 2.6, -18.8], [tx + 2.4, -18.4], [tx + 2.6, -12.0], [tx - 2.6, -12.2]], m.skinLit, m.edge, 0.56);
  poly(ctx, [[tx + 0.4, -18.5], [tx + 2.2, -18.3], [tx + 2.4, -12.1], [tx + 0.5, -12.1]], m.skinShade);
  // 阵营皮肩甲与斜跨箭袋
  poly(ctx, [[tx - 2.6, -18.8], [tx - 0.6, -18.7], [tx + 2.4, -12.6], [tx + 1.0, -12.5]], pal.mid);
  poly(ctx, [[tx - 4.4, -18.2], [tx - 2.4, -18.0], [tx - 1.8, -13.2], [tx - 3.6, -13.4]], m.leatherDark, m.edge, 0.46);
  // 实心脖颈 + 束发半人马头颅
  const hx = tx + 0.2;
  const hy = -21.2;
  poly(ctx, [[hx - 0.9, -19.8], [hx + 0.9, -19.8], [hx + 1.0, -18.2], [hx - 1.0, -18.2]], m.skinShade);
  poly(ctx, [[hx - 1.6, hy - 1.3], [hx + 1.5, hy - 1.3], [hx + 1.7, hy + 0.6], [hx + 0.8, hy + 1.9], [hx - 1.1, hy + 1.9], [hx - 1.7, hy + 0.5]], m.skinLit, m.edge, 0.52);
  poly(ctx, [[hx - 2.2, hy - 0.8], [hx - 1.8, hy - 2.6], [hx + 0.6, hy - 2.9], [hx + 1.8, hy - 1.6], [hx - 0.8, hy - 1.0]], m.hairDark);
  poly(ctx, [[hx - 1.9, hy - 1.4], [hx + 1.7, hy - 1.4], [hx + 1.7, hy - 0.5], [hx - 1.9, hy - 0.5]], pal.lit);

  // 驰骋拉满的反曲马弓
  const bx = tx + 6.4;
  const by = -17.4;
  const pull = (j?.pull ?? 0) * 2.2;
  ctx.save();
  if (j?.aim) settle(ctx, tx + 2.0, -17.8, j.aim * 0.45);
  ctx.beginPath();
  ctx.moveTo(bx - 1.6, by - 5.2);
  ctx.quadraticCurveTo(bx + 2.8 - pull * 0.35, by, bx - 1.6, by + 5.2);
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 2.0;
  ctx.stroke();
  ctx.strokeStyle = m.woodLit;
  ctx.lineWidth = 1.05;
  ctx.stroke();
  strokeSeg(ctx, bx - 1.5, by - 5.0, bx - 3.2 - pull, by, m.clothLit, 0.45);
  strokeSeg(ctx, bx - 1.5, by + 5.0, bx - 3.2 - pull, by, m.clothLit, 0.45);
  if (!j?.empty) {
    strokeSeg(ctx, bx - 3.2 - pull, by, bx + 4.4 - pull * 0.6, by - 0.4, m.woodLit, 0.82);
    poly(ctx, [[bx + 4.0 - pull * 0.6, by - 1.0], [bx + 6.0 - pull * 0.6, by - 0.5], [bx + 4.1 - pull * 0.6, by + 0.2]], m.steelLit);
  }
  // 持弓臂
  poly(ctx, [[tx + 1.4, -18.0], [tx + 2.6, -17.6], [bx + 0.4, by + 0.5], [bx - 0.6, by - 0.5]], m.skinLit, m.edge, 0.46);
  ctx.restore();
  ctx.restore();
  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   4. 史莱姆（slime · 60 金 · 血 50 / 分裂）
   饱满硕大晶莹胶质大球体（明显大于小史莱姆）：内含悬浮气泡、半消化残骨与阵营晶核
   ========================================================================= */
function paintSlime(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.0, 1.2, 11.4, 4.4, 0.30);

  // 底部黏液扩散外裙
  ctx.beginPath();
  ctx.ellipse(0, 0.6, 10.6, 3.8, 0, 0, Math.PI * 2);
  ctx.fillStyle = m.slimeShade;
  ctx.fill();

  ctx.save();
  slimeSquash(ctx, opts, 0.2);

  const grad = ctx.createRadialGradient(-3.6, -11.4, 1.4, 0, -7.2, 12.6);
  grad.addColorStop(0, m.slimeLit);
  grad.addColorStop(0.55, m.slimeMid);
  grad.addColorStop(1, m.slimeShade);

  // 饱满富有弹性的大胶质穹体
  ctx.beginPath();
  ctx.moveTo(-10.2, 0.4);
  ctx.bezierCurveTo(-11.0, -9.8, -5.8, -16.2, 0.2, -16.0);
  ctx.bezierCurveTo(6.4, -15.8, 10.8, -9.4, 10.2, 0.4);
  ctx.quadraticCurveTo(0, 3.2, -10.2, 0.4);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.62;
  ctx.stroke();

  // 内部悬浮阵营晶核 + 半消化白骨剪影 + 气泡（丰富大史莱姆质感）
  ctx.beginPath();
  ctx.ellipse(0.6, -6.2, 3.6, 2.8, -0.15, 0, Math.PI * 2);
  ctx.fillStyle = pal.mid;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(-0.2, -6.8, 2.0, 1.4, -0.2, 0, Math.PI * 2);
  ctx.fillStyle = pal.lit;
  ctx.fill();

  // 悬浮小骨头与气泡
  strokeSeg(ctx, -4.8, -4.2, -2.6, -2.6, 'rgba(238, 229, 208, 0.55)', 1.2);
  ctx.beginPath();
  ctx.arc(4.8, -8.8, 1.3, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(3.4, -4.0, 0.9, 0, Math.PI * 2);
  ctx.fill();

  // 左上西北主光晶莹弧形高光
  ctx.beginPath();
  ctx.ellipse(-4.0, -11.4, 3.2, 1.5, -0.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.68)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(-6.4, -8.6, 0.9, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   5. 哥布林陷阱师（goblin-trapper · 80 金 · 陷阱）
   双人狡黠工兵哥布林：厚皮工兵围裙 + 阵营尖顶皮帽 + 锯齿铁捕兽夹与木槌盘绳
   ========================================================================= */
function drawGoblinTrapperBody(
  ctx: CanvasRenderingContext2D,
  pal: TeamClothPalette,
  m: FantasyEra2Mat,
  b: BeastExtraMat,
  front: boolean,
  opts: AngledUnitPaintOpts,
  step?: Step,
  j?: LimbPose,
): void {
  drawGroundShadow(ctx, 1.5, 0.5, 4.4, 1.7);
  if (step?.weight) {
    walkingLegs(ctx, step, m.edge, m.leatherMid, m.leatherDark, m.leatherDark, 5.8);
  } else {
    poly(ctx, [[-1.9, -5.8], [-0.4, -5.8], [-1.8, -0.4], [-3.0, -0.5]], m.leatherDark, m.edge, 0.46);
    poly(ctx, [[0.2, -5.8], [1.7, -5.6], [2.4, -0.2], [1.0, -0.3]], m.leatherMid, m.edge, 0.46);
  }

  ctx.save();
  breathe(ctx, opts.idle, !front);
  if (j?.lean) settle(ctx, 0, -6.5, j.lean);

  // 背后盘绳与工具包
  ctx.beginPath();
  ctx.arc(-2.8, -9.8, 1.8, 0, Math.PI * 2);
  ctx.strokeStyle = m.woodLit;
  ctx.lineWidth = 1.05;
  ctx.stroke();

  const lean = front ? 1.0 : 0.6;
  // 厚皮工兵围裙 + 阵营领巾（专业化明显高于一代哥布林）
  poly(ctx, [[-2.3 + lean, -12.0], [2.4 + lean, -11.6], [2.5, -4.8], [-2.5, -5.0]], m.leatherMid, m.edge, 0.52);
  poly(ctx, [[-2.1 + lean, -11.8], [0.4 + lean, -11.6], [0.3, -5.0], [-2.3, -5.1]], m.leatherLit);
  poly(ctx, [[-2.4 + lean, -12.0], [2.4 + lean, -11.7], [2.0 + lean, -10.2], [-2.3 + lean, -10.4]], pal.mid);

  // 实心脖颈 + 哥布林头 + 阵营软尖工兵帽与护目镜带
  const hx = lean + 0.5;
  const hy = -13.6;
  poly(ctx, [[hx - 1.0, -12.4], [hx + 0.8, -12.2], [hx + 0.6, -11.0], [hx - 1.0, -11.2]], b.gobShade);
  poly(ctx, [[hx - 1.6, hy - 1.1], [hx + 0.9, hy - 1.4], [hx + 2.5, hy + 0.3], [hx + 1.2, hy + 1.4], [hx - 1.2, hy + 1.4]], b.gobLit, m.edge, 0.48);
  poly(ctx, [[hx - 1.2, hy - 0.2], [hx - 4.2, hy - 1.0], [hx - 3.2, hy + 0.5], [hx - 1.0, hy + 0.5]], b.gobLit, m.edge, 0.42);
  poly(ctx, [[hx - 2.0, hy - 1.0], [hx - 2.8, hy - 3.2], [hx + 0.4, hy - 3.0], [hx + 1.9, hy - 1.0]], pal.mid, m.edge, 0.46);
  // 简易铜框护目镜（工兵特色）
  ctx.beginPath();
  ctx.arc(hx + 0.8, hy - 1.3, 0.9, 0, Math.PI * 2);
  ctx.fillStyle = m.goldLit;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.4;
  ctx.stroke();

  // 前排双手提着一张醒目的锯齿铁捕兽夹，后排双手扛打桩木槌
  ctx.save();
  const act = (j?.strike ?? 0) * 0.95 - (j?.load ?? 0) * 0.52;
  if (act) settle(ctx, 1.4 + lean, -10.8, act);
  if (front) {
    poly(ctx, [[-2.2 + lean, -11.0], [-1.0 + lean, -10.8], [-2.8, -8.2], [-3.8, -8.8]], b.gobShade, m.edge, 0.42);
    poly(ctx, [[0.8 + lean, -11.0], [2.0 + lean, -10.6], [4.6, -8.8], [3.6, -7.8]], b.gobLit, m.edge, 0.44);
    // 锯齿铁捕兽夹（双半圆铁颚 + 锐齿）
    ctx.beginPath();
    ctx.ellipse(5.8, -7.8, 3.0, 2.2, 0.25, 0, Math.PI * 2);
    ctx.strokeStyle = m.steelLit;
    ctx.lineWidth = 1.25;
    ctx.stroke();
    ctx.strokeStyle = m.edge;
    ctx.lineWidth = 0.45;
    ctx.stroke();
    strokeSeg(ctx, 3.6, -8.4, 8.0, -7.2, m.ironDark, 0.95);
    // 锯齿尖
    poly(ctx, [[4.8, -9.6], [5.4, -8.4], [6.0, -9.6]], m.steelLit);
    poly(ctx, [[6.4, -9.3], [6.8, -8.1], [7.4, -9.0]], m.steelLit);
  } else {
    poly(ctx, [[-2.0 + lean, -11.0], [-0.8 + lean, -10.8], [-2.4, -8.4], [-3.4, -9.0]], b.gobShade, m.edge, 0.42);
    poly(ctx, [[1.0 + lean, -11.0], [2.2 + lean, -10.6], [4.2, -12.0], [3.2, -12.8]], b.gobLit, m.edge, 0.42);
    strokeSeg(ctx, 2.2, -10.4, 5.4, -17.2, m.woodLit, 1.05);
    poly(ctx, [[3.4, -17.4], [7.4, -18.8], [8.0, -16.6], [4.0, -15.2]], m.woodDark, m.edge, 0.48);
  }
  ctx.restore();
  ctx.restore();
}

function paintGoblinTrapper(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const b = getBeastExtra(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);
  ctx.save();
  ctx.translate(-4.0, -2.5);
  reactRank(ctx, opts, true);
  ctx.scale(0.93, 0.93);
  drawGoblinTrapperBody(ctx, pal, m, b, false, opts, opts.march?.back, opts.pose?.joints?.back);
  ctx.restore();
  ctx.save();
  ctx.translate(3.2, 1.5);
  reactRank(ctx, opts, false);
  ctx.scale(0.99, 0.99);
  drawGoblinTrapperBody(ctx, pal, m, b, true, opts, opts.march?.front, opts.pose?.joints?.front);
  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   6. 哥布林皮划艇（goblin-kayak · 60 金 · 水军 / 游骑）
   缝皮漂木轻快尖头独木舟（自带水纹，无陆地环）+ 划桨哥布林与船首短标枪架
   ========================================================================= */
function paintGoblinKayak(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const b = getBeastExtra(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  // 水面波纹（水上单位不画陆地圆环）
  ctx.beginPath();
  ctx.ellipse(0, 1.4, 15.6, 4.6, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(86, 147, 178, 0.28)';
  ctx.fill();
  ctx.strokeStyle = b.waterLit;
  ctx.lineWidth = 0.85;
  ctx.stroke();

  const j = opts.pose?.joints?.front;
  const rowPhase = opts.march ? opts.march.front.phase : opts.idle ? opts.idle.wheel * 2.2 : 0;
  ctx.save();
  if (opts.idle) settle(ctx, 0, 0, opts.idle.sway * 0.028, opts.idle.breath * 0.45);

  // 后排操桨哥布林（露上半身于舱内）
  const gx = -3.4;
  poly(ctx, [[gx - 1.8, -8.8], [gx + 1.8, -8.6], [gx + 1.6, -4.4], [gx - 1.8, -4.4]], b.gobMid, m.edge, 0.48);
  poly(ctx, [[gx - 1.8, -8.8], [gx + 1.8, -8.6], [gx + 1.4, -7.2], [gx - 1.7, -7.4]], pal.lit);
  poly(ctx, [[gx - 1.4, -11.4], [gx + 1.2, -11.6], [gx + 2.4, -10.2], [gx + 1.2, -9.0], [gx - 1.2, -9.0]], b.gobLit, m.edge, 0.48);
  poly(ctx, [[gx - 1.2, -10.5], [gx - 3.8, -11.4], [gx - 2.9, -9.9], [gx - 1.0, -9.8]], b.gobLit, m.edge, 0.4);
  poly(ctx, [[gx - 1.5, -11.5], [gx + 1.5, -11.6], [gx + 1.5, -10.8], [gx - 1.5, -10.8]], pal.mid);

  // 前排掷矛哥布林
  const fx = 3.6;
  poly(ctx, [[fx - 1.7, -8.6], [fx + 1.7, -8.4], [fx + 1.5, -4.4], [fx - 1.7, -4.4]], m.leatherMid, m.edge, 0.48);
  poly(ctx, [[fx - 1.4, -11.2], [fx + 1.2, -11.4], [fx + 2.4, -10.0], [fx + 1.2, -8.8], [fx - 1.2, -8.8]], b.gobLit, m.edge, 0.48);
  poly(ctx, [[fx - 1.1, -10.3], [fx - 3.6, -11.2], [fx - 2.7, -9.7], [fx - 0.9, -9.6]], b.gobLit, m.edge, 0.4);
  poly(ctx, [[fx - 1.5, -11.3], [fx + 1.5, -11.4], [fx + 1.5, -10.6], [fx - 1.5, -10.6]], pal.lit);
  // 船首轻标枪（蓄力投出）
  if (!j?.empty) {
    ctx.save();
    const cast = (j?.release ?? 0) * 0.55 - (j?.pull ?? 0) * 0.35;
    if (cast) settle(ctx, 3.6, -10.8, cast);
    strokeSeg(ctx, 1.0, -10.2, 13.8, -13.2, m.edge, 1.35);
    strokeSeg(ctx, 1.0, -10.2, 13.8, -13.2, m.woodLit, 0.72);
    poly(ctx, [[13.2, -13.4], [15.8, -13.7], [13.5, -12.5]], m.boneLit, m.edge, 0.36);
    ctx.restore();
  }

  // 狭长尖头缝皮皮划艇船身（翘起首尾 + 阵营船舷涂装）
  poly(ctx, [
    [-14.6, -6.4], [-9.2, -4.8], [9.4, -4.8], [14.8, -6.8],
    [10.8, 0.4], [-10.8, 0.4],
  ], m.leatherMid, m.edge, 0.62);
  poly(ctx, [[-13.8, -6.0], [-8.8, -4.6], [8.8, -4.6], [13.8, -6.2], [9.6, -2.4], [-9.6, -2.4]], m.leatherLit);
  // 船舷阵营色条
  poly(ctx, [[-11.2, -4.4], [11.2, -4.4], [10.0, -2.6], [-10.0, -2.6]], pal.mid);
  poly(ctx, [[-11.0, -4.3], [0.4, -4.3], [0.0, -2.7], [-10.0, -2.7]], pal.lit);
  // 船尾小三角阵营尾旗
  strokeSeg(ctx, -12.6, -5.6, -13.4, -12.4, m.woodDark, 0.95);
  poly(ctx, flutter(opts.idle, [[-13.4, -12.2], [-8.8, -11.2], [-13.1, -9.6]]), pal.lit, m.edgeSoft, 0.38);

  // 斜插入水的双头木浆（划水摆动）
  ctx.save();
  if (rowPhase) settle(ctx, -3.2, -4.2, Math.sin(rowPhase) * (opts.march ? 0.36 : 0.12));
  strokeSeg(ctx, -6.2, -9.8, -0.2, 2.8, m.edge, 1.5);
  strokeSeg(ctx, -6.2, -9.8, -0.2, 2.8, m.woodLit, 0.85);
  poly(ctx, [[-1.0, 1.2], [0.4, 1.0], [1.2, 3.8], [-0.4, 4.0]], m.woodDark, m.edgeSoft, 0.36);
  ctx.restore();

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   7. 矮人攻城车（dwarf-siegecart · 150 金 · 甲 4 / 攻城大师）
   矮壮铁箍橡木顶棚冲车：大铁箍木轮 + 斜顶铁铆钉护棚 + 羊头重铁撞锤 + 车尾铁盔胡须矮人
   ========================================================================= */
function paintDwarfSiegecart(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.2, 1.4, 14.0, 5.2, 0.36);
  const travel = opts.march?.travel ?? opts.pose?.joints?.travel ?? 0;
  const j = opts.pose?.joints?.front;
  const ramPush = (j?.strike ?? 0) * 4.8 - (j?.load ?? 0) * 2.6;

  // 车尾推车的铁盔长须矮人工兵
  const dx = -10.8;
  ctx.save();
  breathe(ctx, opts.idle, true);
  poly(ctx, [[dx - 2.0, -10.6], [dx + 1.8, -10.4], [dx + 1.6, -4.4], [dx - 2.0, -4.6]], pal.mid, m.edge, 0.5);
  poly(ctx, [[dx - 1.6, -12.8], [dx + 1.6, -12.8], [dx + 1.8, -10.4], [dx - 1.6, -10.4]], m.skinLit, m.edge, 0.46);
  // 浓密棕色矮人胡须 + 圆铁盔
  poly(ctx, [[dx - 1.4, -11.0], [dx + 1.8, -11.0], [dx + 1.2, -7.8], [dx - 0.8, -7.8]], m.leatherLit, m.edgeSoft, 0.38);
  poly(ctx, [[dx - 2.1, -12.6], [dx - 1.8, -14.8], [dx + 0.2, -15.4], [dx + 2.0, -14.6], [dx + 2.0, -12.6]], m.steelMid, m.edge, 0.5);
  poly(ctx, [[dx - 1.6, -5.0], [dx - 0.1, -5.0], [dx - 0.2, 0.4], [dx - 1.8, 0.4]], m.leatherDark);
  poly(ctx, [[dx + 0.2, -5.0], [dx + 1.7, -5.0], [dx + 1.8, 0.5], [dx + 0.1, 0.5]], m.leatherDark);
  ctx.restore();

  // 远侧大木轮（对称露出下缘）
  for (const wx of [-5.8, 5.4]) {
    ctx.beginPath();
    ctx.arc(wx + 1.6, -4.2, 3.6, 0, Math.PI * 2);
    ctx.fillStyle = m.woodDark;
    ctx.fill();
    ctx.strokeStyle = m.ironDark;
    ctx.lineWidth = 1.0;
    ctx.stroke();
  }

  // 厚实橡木斜顶攻城棚（防箭木板 + 锻铁加固箍条）
  poly(ctx, [
    [-9.2, -3.2], [-8.8, -13.6], [0.4, -17.6], [9.4, -13.2], [9.6, -3.2],
  ], m.woodMid, m.edge, 0.62);
  // 西北受光斜屋顶坡面
  poly(ctx, [[-8.8, -13.6], [0.4, -17.6], [9.4, -13.2], [7.8, -10.8], [-8.8, -11.0]], m.woodLit, m.edge, 0.56);
  // 锻铁斜箍与铜铆钉
  strokeSeg(ctx, -4.6, -15.4, -4.6, -3.4, m.steelShade, 1.35);
  strokeSeg(ctx, 4.4, -15.4, 4.4, -3.4, m.steelShade, 1.35);
  strokeSeg(ctx, -9.0, -10.8, 9.4, -10.8, m.ironDark, 1.15);
  // 侧面阵营盾牌饰板
  poly(ctx, [[-3.4, -10.0], [3.2, -10.0], [3.2, -5.2], [-3.4, -5.2]], pal.mid, m.goldMid, 0.55);
  poly(ctx, [[-3.2, -9.8], [-0.1, -9.8], [-0.1, -5.4], [-3.2, -5.4]], pal.lit);

  // 车头重型锻铁冲城撞锤（蓄力后拉 -> 猛撞突进）
  ctx.save();
  if (ramPush) ctx.translate(ramPush, 0);
  poly(ctx, [[5.4, -9.2], [11.6, -9.0], [11.6, -6.2], [5.4, -6.4]], m.woodDark, m.edge, 0.5);
  poly(ctx, [
    [10.8, -10.0], [15.4, -9.4], [16.4, -7.6], [15.4, -5.8], [10.8, -5.4],
  ], m.steelMid, m.edge, 0.58);
  poly(ctx, [[11.0, -9.8], [15.2, -9.2], [16.0, -7.7], [11.0, -7.6]], m.steelLit);
  // 撞锤鎏金饰纹
  strokeSeg(ctx, 11.4, -9.6, 11.4, -5.6, m.goldLit, 0.85);
  ctx.restore();

  // 近侧一对厚重铁箍大木轮（随行进滚转辐条）
  const wheelAngle = travel / 4.0;
  for (const wx of [-6.0, 5.2]) {
    ctx.beginPath();
    ctx.arc(wx, -2.4, 4.0, 0, Math.PI * 2);
    ctx.fillStyle = m.woodMid;
    ctx.fill();
    ctx.strokeStyle = m.steelMid;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.strokeStyle = m.edge;
    ctx.lineWidth = 0.5;
    ctx.stroke();
    ctx.save();
    ctx.translate(wx, -2.4);
    if (wheelAngle) ctx.rotate(wheelAngle);
    strokeSeg(ctx, -3.2, 0, 3.2, 0, m.woodDark, 0.85);
    strokeSeg(ctx, 0, -3.2, 0, 3.2, m.woodDark, 0.85);
    ctx.restore();
    ctx.beginPath();
    ctx.arc(wx, -2.4, 1.2, 0, Math.PI * 2);
    ctx.fillStyle = m.goldMid;
    ctx.fill();
  }

  ctx.restore();
}

/* =========================================================================
   8. 兽人步兵（orc-grunt · 55 金 · 酋长召唤 · 血 45 / 甲 3）
   双人粗壮獠牙绿皮战卒：铁钉皮肩甲 + 阵营战裙 + 粗重缺口铁砍斧与铁钉木圆盾
   ========================================================================= */
function drawOrcGruntWarrior(
  ctx: CanvasRenderingContext2D,
  pal: TeamClothPalette,
  m: FantasyEra2Mat,
  b: BeastExtraMat,
  front: boolean,
  opts: AngledUnitPaintOpts,
  step?: Step,
  j?: LimbPose,
): void {
  drawGroundShadow(ctx, 1.6, 0.6, 5.0, 2.0);
  // 粗壮兽人双腿与皮护胫
  if (step?.weight) {
    walkingLegs(ctx, step, m.edge, b.orcMid, b.orcShade, m.leatherDark, 7.6);
  } else {
    poly(ctx, [[-2.6, -7.6], [-0.5, -7.6], [-1.5, -0.4], [-3.4, -0.5]], b.orcShade, m.edge, 0.52);
    poly(ctx, [[0.3, -7.6], [2.4, -7.4], [2.8, -0.2], [0.9, -0.2]], b.orcMid, m.edge, 0.52);
    poly(ctx, [[-3.5, -2.8], [-1.3, -2.6], [-1.3, 0.5], [-3.6, 0.4]], m.leatherDark);
    poly(ctx, [[0.7, -2.8], [2.8, -2.6], [3.0, 0.7], [0.7, 0.7]], m.leatherDark);
  }

  ctx.save();
  breathe(ctx, opts.idle, !front);
  if (j?.lean) settle(ctx, 0, -9.0, j.lean);

  const lean = front ? 0.7 : 0.35;
  // 阵营战裙 + 宽阔兽人肌肉胸膛 + 铁钉皮护肩
  poly(ctx, [[-3.2, -9.8], [3.0, -9.6], [3.4, -5.8], [-3.2, -6.0]], pal.mid, m.edge, 0.54);
  poly(ctx, [[-3.0, -9.6], [0.2, -9.5], [0.0, -6.0], [-3.0, -6.1]], pal.lit);
  poly(ctx, [[-3.2 + lean, -15.4], [3.0 + lean, -15.0], [2.9, -9.4], [-3.0, -9.6]], b.orcMid, m.edge, 0.58);
  poly(ctx, [[-3.0 + lean, -15.2], [0.4 + lean, -15.1], [0.2, -9.6], [-2.8, -9.7]], b.orcLit);
  // 铁钉厚皮肩甲与斜皮带
  poly(ctx, [[-3.7 + lean, -15.6], [-0.8 + lean, -15.4], [-0.9 + lean, -13.0], [-3.8 + lean, -13.3]], m.ironDark, m.edge, 0.5);
  strokeSeg(ctx, -2.8 + lean, -14.8, 2.6, -10.0, m.leatherDark, 1.15);

  // 粗实脖颈 + 方颚獠牙兽人头 + 简易铁额箍
  const hx = lean + 0.35;
  const hy = -17.4;
  poly(ctx, [[hx - 1.4, -16.0], [hx + 1.3, -15.8], [hx + 1.2, -14.4], [hx - 1.5, -14.6]], b.orcShade);
  poly(ctx, [
    [hx - 1.9, hy - 1.5], [hx + 1.8, hy - 1.5], [hx + 2.1, hy + 0.6],
    [hx + 1.2, hy + 2.0], [hx - 1.2, hy + 2.0], [hx - 2.0, hy + 0.5],
  ], b.orcLit, m.edge, 0.54);
  poly(ctx, [[hx + 0.2, hy - 1.3], [hx + 1.6, hy - 1.3], [hx + 1.9, hy + 0.6], [hx + 1.1, hy + 1.8], [hx + 0.1, hy + 1.8]], b.orcShade);
  poly(ctx, [[hx - 2.1, hy - 1.5], [hx + 1.9, hy - 1.5], [hx + 1.9, hy - 0.5], [hx - 2.1, hy - 0.5]], m.steelMid, m.edge, 0.44);
  poly(ctx, [[hx + 0.6, hy + 1.5], [hx + 1.2, hy + 0.4], [hx + 0.2, hy + 1.4]], m.boneLit);

  // 粗重缺口铁砍斧（重劈）
  ctx.save();
  const chop = (j?.strike ?? 0) * 1.18 - (j?.load ?? 0) * 0.66;
  if (chop) settle(ctx, 2.4 + lean, -14.4, chop);
  poly(ctx, [[1.8 + lean, -14.6], [3.2 + lean, -14.2], [5.4, -12.0], [4.2, -11.0]], b.orcLit, m.edge, 0.48);
  strokeSeg(ctx, 4.0, -10.8, 7.6, -20.2, m.edge, 2.0);
  strokeSeg(ctx, 4.0, -10.8, 7.6, -20.2, m.woodMid, 1.15);
  poly(ctx, [[6.0, -17.8], [7.6, -20.0], [10.8, -18.8], [9.8, -15.6], [6.6, -16.4]], m.steelMid, m.edge, 0.5);
  poly(ctx, [[7.6, -19.8], [10.6, -18.7], [9.7, -16.0], [8.5, -17.6]], m.steelLit);
  ctx.restore();

  // 铁钉粗木圆盾
  ctx.beginPath();
  ctx.ellipse(-2.8, -12.0, 3.2, 3.8, -0.08, 0, Math.PI * 2);
  ctx.fillStyle = m.woodMid;
  ctx.fill();
  ctx.strokeStyle = m.steelMid;
  ctx.lineWidth = 0.95;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(-2.8, -12.0, 1.3, 0, Math.PI * 2);
  ctx.fillStyle = pal.mid;
  ctx.fill();
  ctx.restore();
}

function paintOrcGrunt(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const b = getBeastExtra(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);
  ctx.save();
  ctx.translate(-3.9, -2.5);
  reactRank(ctx, opts, true);
  ctx.scale(0.92, 0.92);
  drawOrcGruntWarrior(ctx, pal, m, b, false, opts, opts.march?.back, opts.pose?.joints?.back);
  ctx.restore();
  ctx.save();
  ctx.translate(3.4, 1.6);
  reactRank(ctx, opts, false);
  ctx.scale(0.99, 0.99);
  drawOrcGruntWarrior(ctx, pal, m, b, true, opts, opts.march?.front, opts.pose?.joints?.front);
  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   9. 兽人酋长（orc-chieftain · 300 金 · 时代 2 英雄 · 血 120 / 攻 22 / 甲 6）
   魁梧英雄级霸主：显著高于普通步兵的巨硕体格 + 兽皮鎏金阵营披风 +
   双角重铁骨肩铠 + 背后战旗图腾 + 巨型双刃大铁战斧与铁刺重盾
   ========================================================================= */
function paintOrcChieftain(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra2FantasyMat(opts.dim);
  const b = getBeastExtra(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 1.6, 1.0, 9.8, 3.8, 0.36);
  const step = opts.march?.front;
  const j = opts.pose?.joints?.front;

  // 3. 粗壮如柱双腿与重铁铆钉护胫（先画双腿，上半身随呼吸与劈砍联动）
  if (step?.weight) {
    walkingLegs(ctx, step, m.edge, m.steelMid, m.steelShade, m.steelShade, 9.6);
  } else {
    poly(ctx, [[-4.4, -9.8], [-1.0, -9.8], [-2.2, -0.6], [-5.2, -0.8]], b.orcShade, m.edge, 0.58);
    poly(ctx, [[0.6, -9.8], [4.0, -9.6], [4.8, -0.4], [1.6, -0.4]], b.orcMid, m.edge, 0.58);
    poly(ctx, [[-5.4, -5.0], [-1.8, -4.8], [-1.9, 0.6], [-5.6, 0.5]], m.steelShade, m.edge, 0.54);
    poly(ctx, [[1.4, -4.8], [4.8, -4.6], [5.1, 0.8], [1.4, 0.8]], m.steelMid, m.edge, 0.54);
  }

  ctx.save();
  breathe(ctx, opts.idle, false);
  if (j?.lean) settle(ctx, 0, -11.5, j.lean);

  // 1. 英雄背插部落战旗（高耸于左肩后，1x 实战一眼认出英雄领袖！）
  strokeSeg(ctx, -4.6, -15.4, -6.2, -29.2, m.edge, 2.0);
  strokeSeg(ctx, -4.6, -15.4, -6.2, -29.2, m.woodMid, 1.1);
  poly(ctx, flutter(opts.idle, [
    [-6.1, -28.4], [-13.4, -27.4], [-11.8, -24.4], [-13.8, -21.8], [-5.6, -22.6],
  ]), pal.mid, m.goldLit, 0.62);
  poly(ctx, flutter(opts.idle, [[-6.0, -28.2], [-10.6, -27.5], [-10.0, -22.4], [-5.7, -22.8]]), pal.lit);
  // 旗顶白骨狼首饰
  poly(ctx, [[-7.2, -29.6], [-5.2, -29.6], [-5.6, -28.0], [-6.8, -28.0]], m.boneLit, m.edge, 0.42);

  // 2. 豪迈兽皮毛边阵营长披风（后摆）
  poly(ctx, flutter(opts.idle, [[-4.8, -19.8], [-9.2, -11.0], [-7.4, -1.6], [4.2, -2.0], [5.4, -18.8]], true), pal.shade, m.edge, 0.58);

  // 4. 阵营重战裙 + 巨硕肌肉胸铠（鎏金铁带）
  poly(ctx, [[-5.2, -12.0], [5.0, -11.8], [5.8, -6.0], [-5.4, -6.4]], pal.mid, m.goldMid, 0.58);
  poly(ctx, [[-5.0, -11.8], [0.2, -11.7], [0.0, -6.2], [-5.2, -6.5]], pal.lit);

  poly(ctx, [[-5.4, -20.2], [5.2, -19.8], [4.8, -11.6], [-5.0, -11.8]], b.orcMid, m.edge, 0.64);
  poly(ctx, [[-5.2, -20.0], [0.6, -19.9], [0.4, -11.8], [-4.8, -11.9]], b.orcLit);
  // 重锻铁胸腹护甲带 + 金扣
  poly(ctx, [[-5.1, -15.6], [4.9, -15.4], [4.8, -11.6], [-5.0, -11.8]], m.steelShade, m.edge, 0.54);
  poly(ctx, [[-4.9, -15.4], [0.4, -15.3], [0.2, -11.8], [-4.8, -11.9]], m.steelMid);
  poly(ctx, [[-1.6, -14.8], [1.6, -14.7], [1.6, -12.0], [-1.6, -12.1]], m.goldLit, m.edge, 0.45);

  // 5. 成对对称双角重铁肩铠（酋长威严轮廓核心！）
  // 远侧右肩铠
  poly(ctx, [[2.6, -20.4], [6.8, -19.8], [6.4, -16.0], [2.4, -16.6]], m.steelShade, m.edge, 0.56);
  poly(ctx, [[5.4, -19.6], [8.6, -22.2], [6.4, -18.0]], m.boneMid, m.edge, 0.44);
  // 近侧左肩铠（受光亮面 + 尖弯骨角）
  poly(ctx, [[-6.8, -20.2], [-2.4, -20.6], [-2.2, -16.4], [-6.6, -16.2]], m.steelMid, m.edge, 0.58);
  poly(ctx, [[-6.6, -20.0], [-3.8, -20.3], [-3.8, -16.6], [-6.4, -16.5]], m.steelLit);
  poly(ctx, [[-5.6, -19.8], [-8.8, -22.6], [-6.6, -18.2]], m.boneLit, m.edge, 0.46);

  // 6. 实心粗壮斜方肌颈 + 霸气角盔獠牙兽人头颅
  const hx = 0.2;
  const hy = -22.2;
  poly(ctx, [[-2.4, -20.8], [2.6, -20.6], [3.0, -18.6], [-2.8, -18.8]], b.orcShade);
  poly(ctx, [
    [hx - 2.5, hy - 1.8], [hx + 2.4, hy - 1.8], [hx + 2.8, hy + 0.9],
    [hx + 1.6, hy + 2.6], [hx - 1.6, hy + 2.6], [hx - 2.6, hy + 0.8],
  ], b.orcLit, m.edge, 0.6);
  poly(ctx, [[hx + 0.3, hy - 1.6], [hx + 2.2, hy - 1.6], [hx + 2.6, hy + 0.9], [hx + 1.5, hy + 2.4], [hx + 0.2, hy + 2.4]], b.orcShade);
  // 一对硕大上翘白獠牙
  poly(ctx, [[hx - 1.0, hy + 1.9], [hx - 1.6, hy + 0.2], [hx - 0.3, hy + 1.7]], m.boneLit);
  poly(ctx, [[hx + 1.3, hy + 1.9], [hx + 2.0, hy + 0.2], [hx + 0.7, hy + 1.7]], m.boneLit);
  // 酋长鎏金双角铁战盔
  poly(ctx, [
    [hx - 2.8, hy - 0.8], [hx - 2.4, hy - 3.4], [hx + 0.1, hy - 4.0], [hx + 2.6, hy - 3.2], [hx + 2.7, hy - 0.8],
  ], m.steelMid, m.edge, 0.58);
  poly(ctx, [[hx - 2.6, hy - 1.4], [hx + 2.6, hy - 1.4], [hx + 2.6, hy - 0.6], [hx - 2.6, hy - 0.6]], m.goldLit);
  poly(ctx, [[hx - 2.2, hy - 2.6], [hx - 5.2, hy - 5.6], [hx - 1.4, hy - 3.4]], m.boneLit, m.edge, 0.46);
  poly(ctx, [[hx + 2.2, hy - 2.6], [hx + 5.2, hy - 5.6], [hx + 1.4, hy - 3.4]], m.boneLit, m.edge, 0.46);

  // 7. 巨型双刃铁战斧（高举蓄力 -> 雷霆重劈）
  ctx.save();
  const cleave = (j?.strike ?? 0) * 1.24 - (j?.load ?? 0) * 0.72;
  if (cleave) settle(ctx, 4.8, -18.2, cleave);
  poly(ctx, [[3.8, -18.8], [5.8, -18.0], [8.2, -14.2], [6.4, -13.0]], b.orcLit, m.edge, 0.54);
  strokeSeg(ctx, 5.4, -7.8, 10.2, -26.8, m.edge, 2.5);
  strokeSeg(ctx, 5.4, -7.8, 10.2, -26.8, m.woodMid, 1.45);
  // 双面月牙巨斧刃
  poly(ctx, [
    [8.2, -23.6], [10.4, -26.2], [15.0, -24.8], [13.4, -19.2], [9.2, -20.8],
  ], m.steelMid, m.edge, 0.56);
  poly(ctx, [[10.4, -26.0], [14.6, -24.7], [13.2, -19.6], [11.6, -22.2]], m.steelLit);
  poly(ctx, [
    [9.4, -25.8], [6.6, -26.6], [5.4, -22.4], [8.4, -21.2],
  ], m.steelShade, m.edge, 0.52);
  // 斧顶锋刺
  poly(ctx, [[9.6, -26.4], [10.8, -29.2], [11.2, -26.0]], m.goldLit, m.edge, 0.44);
  ctx.restore();

  // 8. 铁刺阵营大圆战盾（护于左身侧，呼应甲 6 + 盾墙）
  ctx.beginPath();
  ctx.ellipse(-4.6, -13.2, 4.4, 5.4, -0.08, 0, Math.PI * 2);
  ctx.fillStyle = pal.mid;
  ctx.fill();
  ctx.strokeStyle = m.steelLit;
  ctx.lineWidth = 1.35;
  ctx.stroke();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.52;
  ctx.stroke();
  // 盾心尖铁凸钉与金纹
  ctx.beginPath();
  ctx.arc(-4.6, -13.2, 1.8, 0, Math.PI * 2);
  ctx.fillStyle = m.goldLit;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.46;
  ctx.stroke();

  ctx.restore();
  ctx.restore();
}

export const FANTASY_ERA2B_UNIT_SPECS: Readonly<Record<string, Era1UnitSpec>> = {
  'wolf-rider': { paint: paintWolfRider, ringRx: 12.2, ringRy: 5.1, barY: 5.2, hitTop: 26 },
  'spider-rider': { paint: paintSpiderRider, ringRx: 13.0, ringRy: 5.4, barY: 5.6, hitTop: 24 },
  centaur: { paint: paintCentaur, ringRx: 12.2, ringRy: 5.1, barY: 5.2, hitTop: 28 },
  slime: { paint: paintSlime, ringRx: 11.4, ringRy: 4.8, barY: 5.0, hitTop: 20 },
  'goblin-trapper': { paint: paintGoblinTrapper, ringRx: 10.4, ringRy: 4.5, barY: 4.6, hitTop: 22 },
  'goblin-kayak': { paint: paintGoblinKayak, waterUnit: true, barY: 5.8, hitTop: 18 },
  'dwarf-siegecart': { paint: paintDwarfSiegecart, ringRx: 13.6, ringRy: 5.8, barY: 6.2, hitTop: 22 },
  'orc-grunt': { paint: paintOrcGrunt, ringRx: 10.8, ringRy: 4.6, barY: 4.8, hitTop: 24 },
  'orc-chieftain': { paint: paintOrcChieftain, ringRx: 12.4, ringRy: 5.3, barY: 5.6, hitTop: 32 },
};
