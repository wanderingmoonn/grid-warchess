import { breathe, flutter } from './idle.ts';
import { reactRank } from './combat-reaction.ts';
/**
 * 时代军备（`era-arms`）· **时代 2（铁器 / 中世纪）**全 15 个补充兵种与工事的贴图注册表。
 *
 * 严格独立于原版 `ERA2_UNIT_SPECS`（不改动 `angled-units-era2.ts` 一行），
 * 本文件包含 8 个步兵/掘城兵/石砌工事画法，并合入 `angled-units-era2-mod-a.ts` 的 7 个大型/器械/水军单位。
 */

import { walkingLegs, type Step } from './march.ts';
import { hand, hinge, type LimbPose } from './combat-joints.ts';
import { drawPort } from './combat-iron.ts';
import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';
import type { Era1UnitSpec } from './angled-units-era1.ts';
import {
  getIronModMat,
  ipoly,
  iseg,
  ishadow,
  paintIronTrebuchet,
  paintIronElephant,
  paintIronSiegeTower,
  paintIronCog,
  paintIronHorseArcher,
  paintIronBallista,
  paintIronWarWagon,
} from './angled-units-era2-mod-a.ts';
import type { IronModMat } from './angled-units-era2-mod-a.ts';

function drawIronLegs(ctx: CanvasRenderingContext2D, m: IronModMat, stride = 0.9, armored = true, walk?: Step): void {
  const cBack = armored ? m.steelShade : m.leatherDark;
  const cFront = armored ? m.steelLit : m.leatherMid;
  if (walk) return walkingLegs(ctx, walk, m.edge, cFront, cBack, m.leatherDark, 9);
  ipoly(ctx, [[-2.6, -9.8], [-0.4, -9.8], [-1.8 - stride, -0.2], [-3.8 - stride, -0.4]], cBack, m.edge, 0.5);
  ipoly(ctx, [[0.4, -9.8], [2.6, -9.6], [3.6 + stride, 0.0], [1.4 + stride, 0.0]], cFront, m.edge, 0.5);
}

function drawIronFace(ctx: CanvasRenderingContext2D, m: IronModMat, hx: number, hy: number): void {
  ipoly(ctx, [[hx - 0.8, hy + 1.2], [hx + 0.8, hy + 1.2], [hx + 0.9, hy + 2.6], [hx - 0.9, hy + 2.6]], m.skinShade);
  ipoly(ctx, [
    [hx - 1.5, hy - 1.4], [hx + 1.5, hy - 1.4], [hx + 1.6, hy + 0.4],
    [hx + 0.7, hy + 1.8], [hx - 0.7, hy + 1.8], [hx - 1.6, hy + 0.4],
  ], m.skinLit, m.edge, 0.46);
}

/* =========================================================================
   2-5a. 重装军士（med_manatarms · 78 金 · 6甲 / 盾墙）
   冷铁重甲步骑：锁板重铠 + 尖顶面甲盆盔 + 标志性尖底鸢形大盾 + 棱瓣铁钉锤
   ========================================================================= */
// 前臂从原画的肩点连接到新握点，避免挥动时武器脱手。
function armedHand(
  ctx: CanvasRenderingContext2D, m: IronModMat, j: LimbPose,
  sx: number, sy: number, color: string, x: number, y: number, base: number, wind: number, push: number,
) {
  hand(ctx, j, x, y, base, wind, push, (gripX, gripY) => {
    iseg(ctx, sx, sy, gripX, gripY, m.edge, 2.12);
    iseg(ctx, sx, sy, gripX, gripY, color, 1.55);
  });
}

function paintIronManAtArms(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getIronModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);
  const j = opts.pose?.joints?.front;

  ishadow(ctx, 1.4, 0.8, 5.8, 2.2);
  drawIronLegs(ctx, m, 0.9, true, opts.march?.front);

breathe(ctx, opts.idle);
  if (j) hinge(ctx, 0, -7, j.lean, 0, 0);
  // 铁板胸铠 + 阵营罩袍裙摆
  ipoly(ctx, [[-3.6, -10.4], [3.4, -10.2], [4.0, -5.2], [-4.0, -5.4]], pal.mid, m.edge, 0.52);
  ipoly(ctx, [[-3.4, -10.2], [0.0, -10.1], [-0.2, -5.4], [-3.7, -5.5]], pal.lit);
  ipoly(ctx, [[-3.4, -17.0], [3.4, -16.8], [3.0, -9.8], [-3.2, -10.0]], m.steelMid, m.edge, 0.56);
  ipoly(ctx, [[-3.1, -16.8], [0.4, -16.7], [0.2, -10.0], [-2.9, -10.1]], m.steelLit);
  // 宽厚铁肩甲
  ipoly(ctx, [[-4.8, -17.2], [-1.6, -17.2], [-1.8, -14.4], [-4.6, -14.8]], m.steelLit, m.edge, 0.48);
  ipoly(ctx, [[1.6, -17.0], [4.8, -16.8], [4.6, -14.4], [1.6, -14.6]], m.steelMid, m.edge, 0.48);

  // 尖顶护面铁盔（Bascinet）
  ipoly(ctx, [[-2.0, -19.8], [0.0, -23.0], [2.2, -19.8], [2.0, -17.0], [-2.0, -17.0]], m.steelLit, m.edge, 0.52);
  iseg(ctx, -0.4, -19.4, 2.0, -19.4, m.ironDark, 0.72);

  if (j) armedHand(ctx, m, j, 3, -15, m.steelLit, 5.2, -12.5, 1.55, 0.79, 1.4);
  // 右手高举中世纪棱瓣重铁钉锤（Flanged Mace）
  if (!j) ipoly(ctx, [[2.4, -15.6], [4.0, -15.2], [6.2, -12.6], [4.8, -11.6]], m.steelLit, m.edge, 0.46);
  iseg(ctx, 5.2, -11.4, 8.8, -21.8, m.edge, 2.0);
  iseg(ctx, 5.2, -11.4, 8.8, -21.8, m.woodMid, 1.15);
  ipoly(ctx, [[6.8, -21.8], [9.2, -24.4], [11.2, -21.4], [8.8, -19.2]], m.steelLit, m.edge, 0.5);
  if (j) ctx.restore();

  if (j) hinge(ctx, 0, -10, 0.2 * j.load, 2.4 * j.load - j.strike, -1.8 * j.load);
  // 左手标志性尖底鸢形大盾（Kite Shield，与军团兵方盾严格区分！）
  ipoly(ctx, [[-7.2, -15.6], [-0.8, -15.4], [-1.2, -9.2], [-4.0, -4.0], [-6.8, -9.4]], m.steelLit, m.edge, 0.64);
  ipoly(ctx, [[-6.4, -14.6], [-1.6, -14.4], [-2.0, -9.4], [-4.0, -5.6], [-6.0, -9.6]], pal.mid);
  ipoly(ctx, [[-6.2, -14.4], [-4.0, -14.4], [-4.0, -5.8], [-5.8, -9.6]], pal.lit);
  // 盾面铁十字筋
  iseg(ctx, -4.0, -14.4, -4.0, -6.4, m.steelLit, 0.78);
  iseg(ctx, -6.0, -11.6, -2.0, -11.6, m.steelLit, 0.78);

  if (j) ctx.restore();
  if (j) ctx.restore();
  ctx.restore();
}

/* =========================================================================
   2-5b. 军团兵（anc_legionary · 50 金 · 3甲 / 盾墙 / 号令）
   罗马双人方阵军团兵：铁条甲 + 横冠罗马盔 + 标志性巨型弧面方盾（Scutum）+ 短剑标枪
   ========================================================================= */
function drawOneLegionary(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, m: IronModMat, front: boolean, j?: LimbPose, walk?: Step): void {
  ishadow(ctx, 1.4, 0.6, 4.8, 1.9);
  drawIronLegs(ctx, m, front ? 0.9 : 0.75, false, walk);

  if (j) hinge(ctx, 0, -7, j.lean, 0, 0);
  // 阵营军袍 + 罗马分段铁条甲（Lorica Segmentata）
  ipoly(ctx, [[-3.2, -10.2], [3.0, -10.0], [3.6, -6.4], [-3.6, -6.6]], pal.mid, m.edge, 0.46);
  ipoly(ctx, [[-3.0, -16.4], [3.0, -16.2], [2.8, -9.8], [-2.8, -10.0]], m.steelMid, m.edge, 0.5);
  ipoly(ctx, [[-2.8, -16.2], [0.2, -16.1], [0.0, -10.0], [-2.6, -10.1]], m.steelLit);
  for (const ly of [-14.2, -12.2]) iseg(ctx, -2.6, ly, 2.6, ly, m.ironDark, 0.45);

  // 罗马盔（Galea）+ 醒目阵营色高冠羽
  const hy = -18.4;
  drawIronFace(ctx, m, 0.2, hy);
  ipoly(ctx, [[-2.0, hy - 0.6], [-1.8, hy - 2.6], [0.4, hy - 3.0], [2.2, hy - 1.6], [2.2, hy - 0.6]], m.steelLit, m.edge, 0.46);
  ipoly(ctx, [[-2.4, hy - 2.4], [0.2, hy - 5.2], [2.4, hy - 2.4]], pal.lit, m.edge, 0.4);

  if (j) armedHand(ctx, m, j, 2.4, -14.4, m.skinLit, 5, -12.2, front ? 0.08 : Math.atan2(18.2, 1.2), 0.22, front ? 3.1 : 1.8);
  // 右手短剑/投枪
  if (!j) ipoly(ctx, [[2.0, -14.8], [3.4, -14.6], [5.8, -12.6], [4.6, -11.6]], m.skinLit, m.edge, 0.4);
  if (front) {
    ipoly(ctx, [[4.8, -12.4], [11.0, -13.4], [9.8, -11.6], [4.8, -11.2]], m.steelLit, m.edge, 0.45);
  } else {
    iseg(ctx, 4.6, -4.0, 5.8, -22.2, m.woodLit, 1.0);
    ipoly(ctx, [[5.2, -22.0], [6.0, -25.0], [6.6, -21.8]], m.steelLit, m.edge, 0.35);
  }
  if (j) ctx.restore();

  if (j) hinge(ctx, 0, -11, -0.23 * j.load, 1.8 * j.load - 0.66 * j.strike, -j.load);
  // 左手标志性罗马矩形弧面大盾（Scutum，方方正正，与重装军士鸢形盾完全区分！）
  ipoly(ctx, [[-5.6, -15.8], [1.4, -15.6], [1.2, -5.2], [-5.8, -5.4]], pal.mid, m.bronzeLit, 0.72);
  ipoly(ctx, [[-5.3, -15.4], [-2.0, -15.4], [-2.2, -5.6], [-5.5, -5.6]], pal.lit);
  // 盾心黄金凸脐与翼纹
  ctx.beginPath();
  ctx.arc(-2.1, -10.5, 1.3, 0, Math.PI * 2);
  ctx.fillStyle = m.bronzeLit;
  ctx.fill();
  iseg(ctx, -4.6, -13.2, 0.4, -7.8, m.bronzeLit, 0.65);
  iseg(ctx, -4.6, -7.8, 0.4, -13.2, m.bronzeLit, 0.65);
  if (j) ctx.restore();
  if (j) ctx.restore();
}

function paintIronLegionary(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getIronModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);
  ctx.save();
  ctx.translate(-3.4, -2.6);
  ctx.scale(0.92, 0.92);
  reactRank(ctx, opts, true);
  breathe(ctx, opts.idle, true);
  drawOneLegionary(ctx, pal, m, false, opts.pose?.joints?.back, opts.march?.back);
  ctx.restore();
  ctx.save();
  ctx.translate(3.0, 1.4);
  ctx.scale(0.98, 0.98);
  reactRank(ctx, opts, false);
  breathe(ctx, opts.idle, false);
  drawOneLegionary(ctx, pal, m, true, opts.pose?.joints?.front, opts.march?.front);
  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   2-6a. 瑞士长矛兵（med_pikeman · 74 金 · 4甲 / 盾墙）
   双人瑞士超长枪方阵：铁胸甲 + 阵营彩条灯笼袖 + 极长斜指前上方精钢长枪
   ========================================================================= */
function drawOnePikeman(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, m: IronModMat, front: boolean, j?: LimbPose, walk?: Step): void {
  ishadow(ctx, 1.2, 0.6, 4.6, 1.8);
  drawIronLegs(ctx, m, (front ? 1.05 : 0.85) + (j?.strike ?? 0) * 1.35, false, walk);

  if (j) hinge(ctx, 0, -7, j.lean, 0, 0);
  ipoly(ctx, [[-3.0, -10.2], [2.8, -10.0], [3.4, -6.2], [-3.4, -6.4]], pal.mid, m.edge, 0.44);
  ipoly(ctx, [[-3.0, -16.4], [2.8, -16.2], [2.6, -9.8], [-2.8, -10.0]], m.steelMid, m.edge, 0.5);
  ipoly(ctx, [[-2.8, -16.2], [0.2, -16.1], [0.0, -10.0], [-2.6, -10.1]], m.steelLit);
  // 瑞士佣兵标志性蓬松阵营彩袖
  ipoly(ctx, [[-4.4, -16.4], [-1.8, -16.4], [-2.0, -13.6], [-4.2, -13.8]], pal.lit, m.edge, 0.4);
  ipoly(ctx, [[1.8, -16.2], [4.4, -16.0], [4.2, -13.4], [1.8, -13.6]], pal.mid, m.edge, 0.4);

  const hy = -18.4;
  drawIronFace(ctx, m, 0.2, hy);
  // 宽檐铁盔（Kettle Hat / Sallet）
  ipoly(ctx, [[-2.8, hy - 0.6], [3.0, hy - 0.6], [2.0, hy - 2.6], [-1.8, hy - 2.6]], m.steelLit, m.edge, 0.48);

  // 超长瑞士精钢长枪（Pike，极长斜伸是核心剪影！）
  const x0 = front ? -6.4 : -5.6;
  const y0 = front ? -7.8 : -6.2;
  const x1 = front ? 17.8 : 13.4;
  const y1 = front ? -23.6 : -27.8;
  if (j) armedHand(ctx, m, j, 2, -14.7, m.skinLit, 2.1, -13.3, Math.atan2(y0 - y1, x1 - x0), 0.18, 3.4);
  iseg(ctx, x0, y0, x1, y1, m.edge, 1.9);
  iseg(ctx, x0, y0, x1, y1, m.woodLit, 1.05);
  // 菱形钢枪尖
  const dx = x1 - x0;
  const dy = y1 - y0;
  const L = Math.hypot(dx, dy) || 1;
  const ux = dx / L;
  const uy = dy / L;
  ipoly(ctx, [
    [x1 - uy * 1.0, y1 + ux * 1.0],
    [x1 + ux * 4.4, y1 + uy * 4.4],
    [x1 + uy * 1.0, y1 - ux * 1.0],
  ], m.steelLit, m.edge, 0.4);
  // 双手压握枪杆
  ipoly(ctx, [[2.2, -14.8], [4.8, -13.6], [4.0, -12.4], [1.6, -13.6]], m.skinLit, m.edge, 0.38);
  ipoly(ctx, [[-2.4, -14.6], [-0.4, -11.4], [-1.6, -10.6], [-3.4, -13.8]], m.skinShade, m.edge, 0.38);
  if (j) ctx.restore();
  if (j) ctx.restore();
}

function paintIronPikeman(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getIronModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);
  ctx.save();
  ctx.translate(-3.4, -2.6);
  ctx.scale(0.92, 0.92);
  reactRank(ctx, opts, true);
  breathe(ctx, opts.idle, true);
  drawOnePikeman(ctx, pal, m, false, opts.pose?.joints?.back, opts.march?.back);
  ctx.restore();
  ctx.save();
  ctx.translate(3.2, 1.4);
  ctx.scale(0.98, 0.98);
  reactRank(ctx, opts, false);
  breathe(ctx, opts.idle, false);
  drawOnePikeman(ctx, pal, m, true, opts.pose?.joints?.front, opts.march?.front);
  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   2-6b. 双手剑士（med_doppelsoldner · 88 金 · 3甲 / 28攻）
   德意志双薪剑士：宽檐插羽帽 + 阵营彩条胸甲 + 标志性巨型波刃双手大剑（Zweihänder）
   ========================================================================= */
function paintIronDoppelsoldner(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getIronModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);
  const j = opts.pose?.joints?.front;

  ishadow(ctx, 1.4, 0.8, 5.8, 2.2);
  drawIronLegs(ctx, m, 1.15, false, opts.march?.front);
  // 德意志彩条紧身裤护腿
  ipoly(ctx, [[0.8, -8.8], [2.6, -8.6], [3.6, -3.2], [1.8, -3.2]], pal.lit);

breathe(ctx, opts.idle);
  if (j) hinge(ctx, 0, -7, 1.16 * j.lean, 0, 0);
  // 华丽阵营紧身衣 + 半身亮钢胸甲
  ipoly(ctx, [[-3.6, -10.4], [3.4, -10.2], [4.2, -5.8], [-4.2, -6.0]], pal.mid, m.edge, 0.48);
  ipoly(ctx, [[-3.2, -16.8], [3.2, -16.6], [2.8, -9.8], [-3.0, -10.0]], m.steelMid, m.edge, 0.56);
  ipoly(ctx, [[-3.0, -16.6], [0.4, -16.5], [0.2, -10.0], [-2.8, -10.1]], m.steelLit);
  // 华丽蓬松双肩彩袖
  ipoly(ctx, [[-5.2, -17.0], [-2.0, -17.0], [-2.2, -13.6], [-5.0, -14.0]], pal.lit, m.edge, 0.46);
  ipoly(ctx, [[2.0, -16.8], [5.2, -16.6], [5.0, -13.4], [2.0, -13.6]], pal.mid, m.edge, 0.46);

  // 面庞 + 标志性德意志宽檐大羽帽
  const hy = -19.0;
  drawIronFace(ctx, m, 0.2, hy);
  ipoly(ctx, [[-4.0, hy - 1.0], [4.2, hy - 1.4], [2.6, hy - 3.0], [-2.4, hy - 2.6]], pal.mid, m.edge, 0.48);
  // 飘扬大白羽饰
  ctx.beginPath();
  ctx.moveTo(-1.2, hy - 2.6);
  ctx.quadraticCurveTo(-5.8, hy - 6.6, -8.8, hy - 3.6);
  ctx.quadraticCurveTo(-5.2, hy - 4.0, -1.0, hy - 1.8);
  ctx.closePath();
  ctx.fillStyle = m.clothLit;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.4;
  ctx.stroke();

  if (j) {
    const x = 1.4 + 1.42 * j.strike - j.load;
    iseg(ctx, -2.8, -14.2, x - 1, -12.9, m.steelShade, 1.7);
    iseg(ctx, 3.1, -14.2, x, -13.1, m.steelLit, 1.6);
  }
  if (j) hand(ctx, j, 1.4, -13.1, 1.03, 1.26, 1.42);
  // 标志性超长巨型双手大剑（Zweihänder：宽大十字护手 + 双小护角 + 宽长精钢剑身！）
  // 剑柄（左下）→ 护手 → 巨刃（斜指右上高空，与瑞士长矛细杆截然不同！）
  iseg(ctx, -4.4, -9.2, 2.2, -13.6, m.edge, 2.0);
  iseg(ctx, -4.4, -9.2, 2.2, -13.6, m.leatherLit, 1.1);
  // 宽大十字铁护手
  iseg(ctx, -0.4, -16.8, 5.0, -10.4, m.steelLit, 1.55);
  // 巨型精钢大剑刃（宽厚耀眼）
  ipoly(ctx, [
    [1.4, -14.6], [13.2, -25.4], [15.4, -26.2], [14.2, -23.6], [3.2, -12.6],
  ], m.steelMid, m.edge, 0.62);
  ipoly(ctx, [[1.8, -14.2], [14.6, -25.6], [13.6, -24.0], [2.6, -13.4]], m.steelLit);
  if (j && j.strike > 0 && j.strike < 1) {
    ctx.save();
    ctx.globalAlpha *= Math.sin(j.strike * Math.PI) * 0.76;
    iseg(ctx, 3.4, -15.6, 15, -25.8, '#fff9d8', 1.25);
    ctx.restore();
  }
  // 双手握柄
  if (!j) ipoly(ctx, [[-2.4, -14.2], [-1.0, -10.6], [-2.4, -10.0], [-3.8, -13.6]], m.steelShade, m.edge, 0.44);
  ipoly(ctx, [[2.2, -14.8], [3.6, -13.2], [2.4, -12.0], [1.0, -13.6]], m.steelLit, m.edge, 0.44);
  if (j) ctx.restore();
  if (j) ctx.restore();

  ctx.restore();
}

/* =========================================================================
   2-8a. 重装步兵（anc_hoplite · 65 金 · 5甲 / 盾墙）
   希腊古典双人重装方阵：科林斯高冠头盔 + 肌肉胸甲 + 巨型圆阿斯庇斯盾（Aspis）+ 长矛
   ========================================================================= */
function drawOneHoplite(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, m: IronModMat, front: boolean, j?: LimbPose, walk?: Step): void {
  ishadow(ctx, 1.4, 0.6, 4.8, 1.9);
  drawIronLegs(ctx, m, (front ? 0.95 : 0.8) + (j?.strike ?? 0) * 1.1, true, walk);
  if (j) hinge(ctx, 0, -7, j.lean, 0, 0);

  ipoly(ctx, [[-3.0, -10.2], [3.0, -10.0], [3.4, -6.4], [-3.4, -6.6]], pal.mid, m.edge, 0.44);
  ipoly(ctx, [[-3.0, -16.4], [3.0, -16.2], [2.8, -9.8], [-2.8, -10.0]], m.bronzeMid, m.edge, 0.52);
  ipoly(ctx, [[-2.8, -16.2], [0.2, -16.1], [0.0, -10.0], [-2.6, -10.1]], m.bronzeLit);

  // 标志性科林斯青铜高冠头盔（高耸马鬃纵冠！）
  const hy = -18.4;
  ctx.beginPath();
  ctx.moveTo(-2.6, hy - 2.0);
  ctx.quadraticCurveTo(0.2, hy - 7.4, 2.8, hy - 2.4);
  ctx.quadraticCurveTo(0.0, hy - 3.4, -2.6, hy - 2.0);
  ctx.closePath();
  ctx.fillStyle = pal.lit;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.42;
  ctx.stroke();
  ipoly(ctx, [[-1.8, hy - 2.2], [1.8, hy - 2.2], [2.0, hy + 1.4], [-1.8, hy + 1.4]], m.bronzeLit, m.edge, 0.48);
  // T 形护面缝
  iseg(ctx, -0.2, hy - 0.6, 1.6, hy - 0.6, m.edge, 0.65);
  iseg(ctx, 0.7, hy - 0.6, 0.7, hy + 1.2, m.edge, 0.65);

  // 上手长矛（Dory，高举平刺）
  const sy = front ? -16.6 : -17.8;
  if (j) armedHand(ctx, m, j, 1.4, -15.1, m.skinLit, 2.5, sy - 0.1, Math.atan2(2.8, 21), 0.17, 3.5);
  iseg(ctx, -7.2, sy + 1.2, 13.8, sy - 1.6, m.edge, 1.85);
  iseg(ctx, -7.2, sy + 1.2, 13.8, sy - 1.6, m.woodLit, 1.0);
  ipoly(ctx, [[13.2, sy - 2.4], [17.2, sy - 2.0], [13.4, sy - 0.6]], m.steelLit, m.edge, 0.38);
  if (!j) ipoly(ctx, [[1.8, -15.6], [3.6, sy + 0.6], [2.2, sy + 1.2], [0.6, -14.8]], m.skinLit, m.edge, 0.38);
  if (j) ctx.restore();

  if (j) hinge(ctx, 0, -10, 0.22 * j.load, 2 * j.load - 1.1 * j.strike, -j.load);
  // 巨型希腊圆铜盾（Aspis，带阵营色 Λ 徽记！）
  ctx.beginPath();
  ctx.arc(-1.8, -10.8, 5.4, 0, Math.PI * 2);
  ctx.fillStyle = m.bronzeLit;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.62;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(-1.8, -10.8, 4.1, 0, Math.PI * 2);
  ctx.fillStyle = pal.mid;
  ctx.fill();
  // 斯巴达式 Λ 盾徽
  iseg(ctx, -3.6, -8.4, -1.8, -13.2, m.bronzeLit, 1.15);
  iseg(ctx, -1.8, -13.2, 0.0, -8.4, m.bronzeLit, 1.15);
  if (j) ctx.restore();
  if (j) ctx.restore();
}

function paintIronHoplite(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getIronModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);
  ctx.save();
  ctx.translate(-3.4, -2.6);
  ctx.scale(0.92, 0.92);
  reactRank(ctx, opts, true);
  breathe(ctx, opts.idle, true);
  drawOneHoplite(ctx, pal, m, false, opts.pose?.joints?.back, opts.march?.back);
  ctx.restore();
  ctx.save();
  ctx.translate(3.0, 1.4);
  ctx.scale(0.98, 0.98);
  reactRank(ctx, opts, false);
  breathe(ctx, opts.idle, false);
  drawOneHoplite(ctx, pal, m, true, opts.pose?.joints?.front, opts.march?.front);
  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   2-9. 掘城兵（med_sapper · 95 金 · 2甲 / 掘城建造）
   中世纪地道工兵（与青铜工匠木锤彻底拉开）：铁瓜皮盔 + 扛肩大铁镐 + 脚边坑道木撑与油灯
   ========================================================================= */
function paintIronSapper(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getIronModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);
  const j = opts.pose?.joints?.front;

  ishadow(ctx, 1.2, 0.8, 6.2, 2.3);

  // 脚边火药/碎石木桶 + 发光坑道矿灯（一眼识别掘城兵！）
  ipoly(ctx, [[-8.4, -5.2], [-4.2, -5.2], [-3.8, 0.4], [-8.8, 0.4]], m.woodMid, m.edge, 0.52);
  ipoly(ctx, [[-8.6, -3.4], [-4.0, -3.4], [-4.0, -2.4], [-8.6, -2.4]], m.steelShade);
  // 暖光坑道油灯
  ipoly(ctx, [[4.8, -4.4], [7.8, -4.4], [8.2, 0.2], [4.4, 0.2]], m.ironDark, m.edge, 0.48);
  ipoly(ctx, [[5.4, -3.6], [7.2, -3.6], [7.2, -0.8], [5.4, -0.8]], opts.dim ? '#d8cfad' : '#ffe270');

  drawIronLegs(ctx, m, 0.95, false, opts.march?.front);
  breathe(ctx, opts.idle);
  if (j) hinge(ctx, 0, -7, j.lean, 0, 0);
  ipoly(ctx, [[-3.2, -16.4], [3.0, -16.2], [3.4, -9.2], [-3.4, -9.4]], m.leatherMid, m.edge, 0.54);
  ipoly(ctx, [[-3.0, -16.2], [0.2, -16.1], [0.0, -9.4], [-3.2, -9.5]], m.leatherLit);
  // 阵营肩巾与腰带
  ipoly(ctx, [[-3.4, -16.6], [3.2, -16.4], [3.4, -14.2], [-3.4, -14.4]], pal.mid, m.edge, 0.44);
  ipoly(ctx, [[-3.2, -10.4], [3.2, -10.2], [3.2, -9.0], [-3.2, -9.2]], m.steelShade);

  const hy = -18.6;
  drawIronFace(ctx, m, 0.2, hy);
  // 铁瓜皮工兵盔
  ipoly(ctx, [[-2.2, hy - 0.8], [-1.8, hy - 3.0], [0.4, hy - 3.4], [2.2, hy - 2.6], [2.4, hy - 0.8]], m.steelMid, m.edge, 0.48);

  if (j) armedHand(ctx, m, j, 1.8, -14.6, m.leatherLit, 3.8, -13.4, 1.47, 0.76, 2.3);
  // 右手高举弯弧双头大铁镐（Pickaxe，核心识别道具！）
  iseg(ctx, 2.2, -10.4, 7.6, -22.2, m.edge, 2.1);
  iseg(ctx, 2.2, -10.4, 7.6, -22.2, m.woodLit, 1.2);
  // 弧形双尖精钢镐头
  ctx.beginPath();
  ctx.moveTo(2.0, -23.0);
  ctx.quadraticCurveTo(7.4, -24.4, 12.6, -19.2);
  ctx.lineTo(10.8, -18.8);
  ctx.quadraticCurveTo(7.0, -22.4, 3.0, -21.6);
  ctx.closePath();
  ctx.fillStyle = m.steelLit;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.55;
  ctx.stroke();

  if (!j) ipoly(ctx, [[2.0, -15.2], [4.6, -13.6], [3.6, -12.4], [1.2, -14.0]], m.leatherLit, m.edge, 0.44);
  if (j) ctx.restore();
  ipoly(ctx, [[-3.6, -14.8], [-2.0, -14.6], [-4.4, -10.6], [-5.6, -11.4]], m.leatherDark, m.edge, 0.44);
  if (j) ctx.restore();

  ctx.restore();
}

/* =========================================================================
   2-10a. 主楼（med_donjon · 160 金 · 9甲 / 射程 3 · 石砌城堡主楼）
   与 E2 铁器城池同源的黄砂岩方堡主楼 + 暖赤陶角顶 + 射孔垛口 + 阵营大王旗
   ========================================================================= */
function paintIronDonjon(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getIronModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);
  const j = opts.pose?.joints?.front;

  ipoly(ctx, [[-11.2, 1.8], [11.6, 0.6], [16.8, 5.2], [-6.8, 5.8]], 'rgba(26, 21, 15, 0.36)');

  // 厚重斜坡石砌基座（Batter Base）
  ipoly(ctx, [[-11.4, 2.6], [-9.8, -4.0], [9.8, -4.0], [11.4, 2.6]], m.sandMid, m.edge, 0.68);
  ipoly(ctx, [[-11.0, 2.4], [-9.5, -3.8], [0.0, -3.8], [0.0, 2.4]], m.sandLit);

  // 巍峨方形黄砂岩主塔身（正面 + 右侧厚度）
  ipoly(ctx, [[7.8, -24.2], [11.4, -26.4], [11.6, -3.6], [8.8, -2.0]], m.sandShade, m.edge, 0.65);
  ipoly(ctx, [[-9.2, -3.6], [-8.8, -24.2], [8.0, -24.2], [8.8, -3.6]], m.sandMid, m.edge, 0.72);
  ipoly(ctx, [[-8.9, -3.8], [-8.5, -23.8], [-0.4, -23.8], [-0.6, -3.8]], m.sandLit);

  // 石砌水平灰缝 + 箭孔 + 拱形铁栅门
  for (const sy of [-18.8, -13.6, -8.4]) iseg(ctx, -8.8, sy, 8.0, sy, m.sandShade, 0.55);
  ipoly(ctx, [[-5.6, -17.6], [-4.0, -17.6], [-4.0, -13.8], [-5.6, -13.8]], '#1e1914');
  ipoly(ctx, [[3.4, -17.6], [5.0, -17.6], [5.0, -13.8], [3.4, -13.8]], '#1e1914');
  const dir = opts.combat && opts.combat.target.x < opts.x ? -opts.facing : opts.facing;
  drawPort(ctx, j, dir * 4.5, -15.8, dir);
  // 拱形铁栅堡门
  ipoly(ctx, [[-3.2, -3.6], [-3.2, -9.8], [0.0, -11.4], [3.2, -9.8], [3.2, -3.6]], '#241d16', m.ironDark, 0.6);
  for (const gx of [-1.4, 0.0, 1.4]) iseg(ctx, gx, -10.4, gx, -3.8, m.steelShade, 0.55);

  // 顶部外挑石垛口（Machicolations）+ 暖赤陶四坡尖顶
  for (const mx of [-9.4, -4.4, 0.6, 5.4]) {
    ipoly(ctx, [[mx, -24.2], [mx, -27.4], [mx + 3.2, -27.4], [mx + 3.2, -24.2]], m.sandTop, m.edge, 0.52);
  }
  ipoly(ctx, [[-7.2, -27.2], [0.0, -34.0], [7.6, -27.2]], m.tileMid, m.edge, 0.62);
  ipoly(ctx, [[-6.8, -27.4], [0.0, -33.6], [0.0, -27.4]], m.tileLit);

  // 塔顶阵营大旗 + 正面纹章挂旗
  iseg(ctx, 0.0, -33.8, 0.0, -40.2, m.ironDark, 1.3);
  if (j) hinge(ctx, 0, -38, 0.24 * j.pull - 0.41 * j.kick, 0, 0);
  ipoly(ctx, flutter(opts.idle, [[0.4, -39.8], [7.8, -38.4], [6.2, -36.4], [7.8, -34.8], [0.4, -35.4]]), pal.lit, m.edge, 0.44);
  if (j) ctx.restore();
  ipoly(ctx, [[-2.6, -23.2], [2.4, -23.2], [2.4, -14.8], [-0.1, -16.6], [-2.6, -14.8]], pal.mid, m.bronzeLit, 0.48);

  ctx.restore();
}

/* =========================================================================
   2-10b. 石砌城墙（med_wall · 90 金 · 8甲 · 明显升级于时代 1 夯土墙）
   整砌黄砂岩大块石墙 + 石块交错缝 + 粗厚石堞垛口 + 铁箍箭孔与阵营垂旗
   ========================================================================= */
function paintIronWall(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getIronModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  ipoly(ctx, [[-12.4, 1.6], [12.4, 0.6], [16.6, 4.4], [-8.8, 4.8]], 'rgba(26, 21, 15, 0.36)');

  // 右侧石墙厚度暗面 + 顶部石走道
  ipoly(ctx, [[9.6, -16.8], [13.0, -19.2], [13.2, 1.0], [10.4, 2.4]], m.sandShade, m.edge, 0.65);
  ipoly(ctx, [[-10.4, -16.8], [-7.2, -19.2], [13.0, -19.2], [9.6, -16.8]], m.sandTop, m.edge, 0.6);

  // 正面整砌垂直大石墙（比夯土墙更垂直厚重、高一截）
  ipoly(ctx, [[-11.2, 2.4], [-10.4, -16.8], [9.6, -16.8], [10.4, 2.4]], m.sandMid, m.edge, 0.72);
  ipoly(ctx, [[-10.9, 2.1], [-10.1, -16.5], [-0.4, -16.5], [-0.6, 2.1]], m.sandLit);

  // 整齐大石块交错灰缝（明确石砌升级感！）
  for (const sy of [-12.6, -8.2, -3.8]) iseg(ctx, -10.6, sy, 9.8, sy, m.sandShade, 0.6);
  for (const [vx, y0, y1] of [
    [-6.2, -16.6, -12.6], [0.8, -16.6, -12.6], [5.8, -16.6, -12.6],
    [-8.2, -12.6, -8.2], [-3.0, -12.6, -8.2], [3.6, -12.6, -8.2],
    [-6.0, -8.2, -3.8], [0.6, -8.2, -3.8], [6.2, -8.2, -3.8],
  ] as const) {
    iseg(ctx, vx, y0, vx, y1, m.sandShade, 0.5);
  }
  // 两侧箭孔
  ipoly(ctx, [[-7.6, -11.4], [-6.4, -11.4], [-6.4, -8.4], [-7.6, -8.4]], '#1c1712');
  ipoly(ctx, [[5.4, -11.4], [6.6, -11.4], [6.6, -8.4], [5.4, -8.4]], '#1c1712');

  // 顶部三座粗厚石砌垛口（带顶盖石板）
  for (const mx of [-9.6, -2.0, 5.4]) {
    ipoly(ctx, [[mx, -16.8], [mx, -21.8], [mx + 4.4, -21.8], [mx + 4.4, -16.8]], m.sandTop, m.edge, 0.58);
    ipoly(ctx, [[mx + 3.0, -21.6], [mx + 4.2, -21.6], [mx + 4.2, -17.0], [mx + 3.0, -17.0]], m.sandMid);
    ipoly(ctx, [[mx - 0.3, -22.2], [mx + 4.7, -22.2], [mx + 4.7, -21.2], [mx - 0.3, -21.2]], m.steelMid, m.edge, 0.42);
  }

  // 中央铁横杆 + 阵营长垂旗
  iseg(ctx, -3.6, -15.8, 3.2, -15.8, m.steelLit, 1.4);
  ipoly(ctx, flutter(opts.idle, [[-2.8, -15.4], [2.4, -15.4], [2.4, -4.0], [-0.2, -6.2], [-2.8, -4.0]], true), pal.mid, m.edge, 0.5);
  ipoly(ctx, flutter(opts.idle, [[-2.5, -15.2], [-0.2, -15.2], [-0.2, -6.0], [-2.5, -4.4]], true), pal.lit);

  ctx.restore();
}

export const ERA2_MOD_UNIT_SPECS: Readonly<Record<string, Era1UnitSpec>> = {
  // 2-1 ~ 2-4 四大新形态与水面单位
  med_trebuchet: { paint: paintIronTrebuchet, ringRx: 13.4, ringRy: 5.4, barY: 6.2, hitTop: 32 },
  anc_elephant: { paint: paintIronElephant, ringRx: 13.8, ringRy: 5.6, barY: 6.2, hitTop: 34 },
  med_siegetower: { paint: paintIronSiegeTower, ringRx: 12.6, ringRy: 5.2, barY: 6.0, hitTop: 37 },
  med_cog: { paint: paintIronCog, waterUnit: true, barY: 10.6, hitTop: 34 },
  // 2-5 ~ 2-9 步兵、骑兵、弩炮与掘城兵
  med_manatarms: { paint: paintIronManAtArms, ringRx: 10.6, ringRy: 4.5, hitTop: 27 },
  anc_legionary: { paint: paintIronLegionary, ringRx: 10.6, ringRy: 4.5, hitTop: 27 },
  med_pikeman: { paint: paintIronPikeman, ringRx: 10.4, ringRy: 4.4, hitTop: 30 },
  med_doppelsoldner: { paint: paintIronDoppelsoldner, ringRx: 10.6, ringRy: 4.5, hitTop: 29 },
  med_horsearcher: { paint: paintIronHorseArcher, ringRx: 12.2, ringRy: 5.1, barY: 5.4, hitTop: 28 },
  anc_hoplite: { paint: paintIronHoplite, ringRx: 10.6, ringRy: 4.5, hitTop: 28 },
  anc_ballista: { paint: paintIronBallista, ringRx: 12.8, ringRy: 5.2, barY: 5.8, hitTop: 28 },
  med_sapper: { paint: paintIronSapper, ringRx: 10.4, ringRy: 4.4, hitTop: 27 },
  // 2-10 三件工事（主楼 / 城墙 / 战车堡）
  med_donjon: { paint: paintIronDonjon, ringRx: 12.6, ringRy: 5.4, barY: 6.2, hitTop: 40 },
  med_wall: { paint: paintIronWall, ringRx: 12.4, ringRy: 5.2, barY: 5.8, hitTop: 26 },
  med_wagon: { paint: paintIronWarWagon, ringRx: 13.4, ringRy: 5.4, barY: 6.2, hitTop: 31 },
};
