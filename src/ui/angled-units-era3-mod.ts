import { breathe, flutter } from './idle.ts';
import { reactRank } from './combat-reaction.ts';
/**
 * 时代军备（`era-arms`）· **时代 3（火器时代）**全 15 个补充兵种与工事的贴图注册表。
 *
 * 严格独立于原版 `ERA3_UNIT_SPECS`（不改动 `angled-units-era3.ts` 一行），
 * 本文件包含 8 个步兵/非战斗/小工事画法，并合入 `angled-units-era3-mod-a.ts` 的 7 个舰炮/火箭/棱堡/骑兵单位。
 */
import { walkingLegs, type Step } from './march.ts';
import { hand, hinge, type LimbPose } from './combat-joints.ts';
import { shoulder } from './combat-powder.ts';

import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';
import type { Era1UnitSpec } from './angled-units-era1.ts';
import {
  getGunpowderModMat,
  gpoly,
  gseg,
  gshadow,
  drawArtilleryWheel,
  paintGpShipOfLine,
  paintGpSiegeCannon,
  paintGpCulverin,
  paintGpRocket,
  paintGpBastion,
  paintGpCuirassier,
  paintGpDragoon,
} from './angled-units-era3-mod-a.ts';
import type { GunpowderModMat } from './angled-units-era3-mod-a.ts';

function drawGpLegs(ctx: CanvasRenderingContext2D, m: GunpowderModMat, stride = 0.9, whiteGaiters = true, kneel = false, walk?: Step): void {
  const cBack = whiteGaiters ? m.clothMid : m.leatherDark;
  const cFront = whiteGaiters ? m.clothLit : m.leatherMid;
  if (walk) return walkingLegs(ctx, walk, m.edge, cFront, cBack, m.ironDark, 8.5);
  if (kneel) {
    gpoly(ctx, [[-2.6, -8.2], [-0.4, -8.2], [-3.8, -0.2], [-5.4, -0.8]], cBack, m.edge, 0.46);
    gpoly(ctx, [[0.2, -8.2], [2.6, -8.0], [4.2, -4.4], [3.6, 0.0], [1.6, 0.0], [2.0, -4.2], [0.0, -5.8]], cFront, m.edge, 0.46);
  } else {
    gpoly(ctx, [[-2.4, -9.6], [-0.4, -9.6], [-1.8 - stride, -0.2], [-3.6 - stride, -0.4]], cBack, m.edge, 0.46);
    gpoly(ctx, [[0.4, -9.6], [2.4, -9.4], [3.4 + stride, 0.0], [1.4 + stride, 0.0]], cFront, m.edge, 0.46);
    // 黑色长筒皮靴脚部
    gpoly(ctx, [[-3.8 - stride, -2.0], [-1.6 - stride, -2.0], [-1.6 - stride, 0.0], [-3.8 - stride, 0.0]], m.ironDark);
    gpoly(ctx, [[1.4 + stride, -2.0], [3.6 + stride, -2.0], [3.6 + stride, 0.2], [1.4 + stride, 0.2]], m.ironDark);
  }
}

function drawGpFace(ctx: CanvasRenderingContext2D, m: GunpowderModMat, hx: number, hy: number): void {
  gpoly(ctx, [[hx - 0.75, hy + 1.1], [hx + 0.75, hy + 1.1], [hx + 0.85, hy + 2.4], [hx - 0.85, hy + 2.4]], m.skinShade);
  gpoly(ctx, [
    [hx - 1.45, hy - 1.3], [hx + 1.45, hy - 1.3], [hx + 1.55, hy + 0.4],
    [hx + 0.65, hy + 1.7], [hx - 0.65, hy + 1.7], [hx - 1.55, hy + 0.4],
  ], m.skinLit, m.edge, 0.44);
}

/* =========================================================================
   3-5a. 线列步兵（gp_lineinfantry · 150 金 · 3甲 / 射程 4 / 破甲 / 盾墙）
   双人拿破仑线列齐射阵：高筒军帽（Shako）+ 阵营燕尾军服与白斜十字背带 + 平端刺刀燧发长枪
   ========================================================================= */
function drawOneLineInfantry(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, m: GunpowderModMat, front: boolean, j?: LimbPose, walk?: Step): void {
  gshadow(ctx, 1.2, 0.6, 4.6, 1.8);
  drawGpLegs(ctx, m, front ? 1.0 : 0.85, true, false, walk);

  if (j) hinge(ctx, 0, -7, 0.08 * j.pull - 0.07 * j.kick);
  // 燕尾军服下摆与阵营军礼服 + 标志性白色斜十字背带！
  gpoly(ctx, [[-3.4, -10.2], [3.2, -10.0], [3.8, -6.2], [-3.8, -6.4]], pal.shade, m.edge, 0.44);
  gpoly(ctx, [[-3.0, -16.4], [3.0, -16.2], [2.8, -9.6], [-2.8, -9.8]], pal.mid, m.edge, 0.5);
  gpoly(ctx, [[-2.8, -16.2], [0.2, -16.1], [0.0, -9.8], [-2.6, -9.9]], pal.lit);
  gseg(ctx, -2.4, -15.8, 2.4, -10.2, m.clothLit, 0.92);
  gseg(ctx, 2.4, -15.8, -2.4, -10.2, m.clothLit, 0.92);

  // 高筒军帽（Shako）+ 铜帽徽 + 小绒球
  const hy = -18.4;
  drawGpFace(ctx, m, 0.2, hy);
  gpoly(ctx, [[-1.9, hy - 0.8], [-2.2, hy - 4.4], [2.2, hy - 4.4], [1.9, hy - 0.8]], m.ironDark, m.edge, 0.46);
  gseg(ctx, -1.8, hy - 0.9, 2.8, hy - 0.9, m.ironDark, 0.95);
  gpoly(ctx, [[-0.6, hy - 3.4], [0.8, hy - 3.4], [0.6, hy - 2.0], [-0.4, hy - 2.0]], m.brassLit);
  ctx.beginPath();
  ctx.arc(0.0, hy - 5.0, 0.85, 0, Math.PI * 2);
  ctx.fillStyle = pal.lit;
  ctx.fill();

  // 平端长管燧发枪 + 闪亮三角钢刺刀！
  const my = front ? -13.2 : -14.8;
  if (j) shoulder(ctx, j, -12.5);
  gseg(ctx, -2.6, my + 0.8, 12.6, my - 1.4, m.edge, 1.9);
  gseg(ctx, -2.6, my + 0.8, 5.4, my - 0.4, m.woodLit, 1.1);
  gseg(ctx, 5.4, my - 0.4, 12.6, my - 1.4, m.steelLit, 1.0);
  // 枪口细长钢刺刀
  gpoly(ctx, [[11.8, my - 2.0], [17.4, my - 2.4], [12.0, my - 0.8]], m.steelLit, m.edge, 0.36);
  gpoly(ctx, [[1.8, -14.8], [5.4, my - 0.2], [4.6, my + 0.8], [1.2, -13.6]], pal.lit, m.edge, 0.38);
  if (j) ctx.restore();
  if (j) ctx.restore();
}

function paintGpLineInfantry(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getGunpowderModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);
  ctx.save();
  ctx.translate(-3.4, -2.6);
  ctx.scale(0.92, 0.92);
  reactRank(ctx, opts, true);
  breathe(ctx, opts.idle, true);
  drawOneLineInfantry(ctx, pal, m, false, opts.pose?.joints?.back, opts.march?.back);
  ctx.restore();
  ctx.save();
  ctx.translate(3.0, 1.4);
  ctx.scale(0.98, 0.98);
  reactRank(ctx, opts, false);
  breathe(ctx, opts.idle, false);
  drawOneLineInfantry(ctx, pal, m, true, opts.pose?.joints?.front, opts.march?.front);
  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   3-5b. 掷弹兵（gp_grenadier · 165 金 · 4甲 / 26攻 / 射程 3）
   标志性高耸黑毛熊皮大帽（一眼认出掷弹兵！）+ 阵营肩穗白十字背带 + 高抛点火黑铁手榴弹
   ========================================================================= */
function drawOneGrenadier(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, m: GunpowderModMat, front: boolean, j?: LimbPose, walk?: Step): void {
  gshadow(ctx, 1.2, 0.6, 4.8, 1.9);
  drawGpLegs(ctx, m, front ? 1.05 : 0.85, true, false, walk);
if (j) hinge(ctx, 0, -7, front ? 0.34 * j.strike - 0.32 * j.load : -0.12 * j.load);

  gpoly(ctx, [[-3.4, -10.2], [3.2, -10.0], [3.8, -6.2], [-3.8, -6.4]], pal.shade, m.edge, 0.44);
  gpoly(ctx, [[-3.2, -16.6], [3.2, -16.4], [2.8, -9.6], [-3.0, -9.8]], pal.mid, m.edge, 0.5);
  gpoly(ctx, [[-3.0, -16.4], [0.2, -16.3], [0.0, -9.8], [-2.8, -9.9]], pal.lit);
  // 白色斜十字背带 + 醒目黄铜大肩章
  gseg(ctx, -2.5, -16.0, 2.5, -10.2, m.clothLit, 0.95);
  gseg(ctx, 2.5, -16.0, -2.5, -10.2, m.clothLit, 0.95);
  gpoly(ctx, [[-4.4, -16.6], [-2.0, -16.6], [-2.2, -14.8], [-4.4, -15.0]], m.brassLit, m.edge, 0.36);
  gpoly(ctx, [[2.0, -16.4], [4.4, -16.2], [4.4, -14.6], [2.0, -14.8]], m.brassLit, m.edge, 0.36);

  // 标志性超高黑毛熊皮大帽（Bearskin，高至 hy - 8.2，一眼区分线列步兵！）
  const hy = -18.4;
  drawGpFace(ctx, m, 0.2, hy);
  ctx.beginPath();
  ctx.moveTo(-2.3, hy - 0.6);
  ctx.lineTo(-2.5, hy - 6.8);
  ctx.quadraticCurveTo(0.2, hy - 9.2, 2.7, hy - 6.8);
  ctx.lineTo(2.4, hy - 0.6);
  ctx.closePath();
  ctx.fillStyle = '#1f1c1a';
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.52;
  ctx.stroke();
  // 熊皮帽前金盾牌徽
  gpoly(ctx, [[-1.1, hy - 4.4], [1.3, hy - 4.4], [1.1, hy - 1.6], [-0.9, hy - 1.6]], m.brassLit, m.edge, 0.36);

  if (front) {
    // 前排：右手高举正欲抛出的点火黑铁手榴弹（橘红火星醒目！）
    if (j) hinge(ctx, 2.4, -15, -1.38 * j.load + 0.53 * j.strike + 0.74 * j.follow, j.strike);
    gpoly(ctx, [[2.2, -15.2], [3.6, -15.0], [7.0, -19.2], [5.4, -20.0]], pal.lit, m.edge, 0.42);
    if (!j?.empty) {
      ctx.beginPath();
      ctx.arc(7.4, -20.4, 2.1, 0, Math.PI * 2);
      ctx.fillStyle = m.ironDark;
      ctx.fill();
      ctx.strokeStyle = m.edge;
      ctx.lineWidth = 0.45;
      ctx.stroke();
      // 燃烧导火索火花
      ctx.beginPath();
      ctx.arc(8.8, -22.6, 1.4, 0, Math.PI * 2);
      ctx.fillStyle = '#ff9824';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(8.8, -22.6, 0.7, 0, Math.PI * 2);
      ctx.fillStyle = '#fff7b0';
      ctx.fill();
    }
    if (j) ctx.restore();
    // 左手背负短步枪
    gseg(ctx, -3.4, -10.8, -5.8, -20.4, m.woodLit, 1.0);
  } else {
    // 后排：斜端刺刀火枪护卫
    if (j) hinge(ctx, 1, -14, 0.31 * j.pull);
    gseg(ctx, -2.0, -11.4, 11.4, -17.6, m.woodLit, 1.1);
    gpoly(ctx, [[10.8, -18.2], [15.0, -19.4], [11.6, -16.8]], m.steelLit, m.edge, 0.34);
    gpoly(ctx, [[1.8, -15.0], [4.6, -14.2], [4.0, -13.0], [1.4, -13.8]], pal.mid, m.edge, 0.38);
    if (j) ctx.restore();
  }
  if (j) ctx.restore();
}

function paintGpGrenadier(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getGunpowderModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);
  ctx.save();
  ctx.translate(-3.4, -2.6);
  ctx.scale(0.92, 0.92);
  reactRank(ctx, opts, true);
  breathe(ctx, opts.idle, true);
  drawOneGrenadier(ctx, pal, m, false, opts.pose?.joints?.back, opts.march?.back);
  ctx.restore();
  ctx.save();
  ctx.translate(3.0, 1.4);
  ctx.scale(0.98, 0.98);
  reactRank(ctx, opts, false);
  breathe(ctx, opts.idle, false);
  drawOneGrenadier(ctx, pal, m, true, opts.pose?.joints?.front, opts.march?.front);
  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   3-6. 猎兵（gp_sharpshooter · 140 金 · 1甲 / 射程 4 / stealth）
   森绿散兵猎装（显著区别红/蓝线列军服！）+ 宽檐羽帽 + 前排单膝半跪精确瞄准短线膛枪
   ========================================================================= */
function drawOneSharpshooter(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, m: GunpowderModMat, front: boolean, j?: LimbPose, walk?: Step): void {
  gshadow(ctx, 1.0, 0.6, 4.6, 1.8);
  drawGpLegs(ctx, m, front ? 1.0 : 0.85, false, front, walk);

  const yOff = front ? 1.4 * (1 - (walk?.weight ?? 0)) : 0;
  if (j) hinge(ctx, 0, -7, 0.08 * j.pull - 0.07 * j.kick);
  // 深森绿猎兵短夹克 + 阵营翻领肩带
  gpoly(ctx, [[-3.0, -16.2 + yOff], [2.8, -16.0 + yOff], [2.6, -9.4 + yOff], [-2.8, -9.6 + yOff]], m.greenMid, m.edge, 0.5);
  gpoly(ctx, [[-2.8, -16.0 + yOff], [0.2, -15.9 + yOff], [0.0, -9.6 + yOff], [-2.6, -9.7 + yOff]], m.greenLit);
  gpoly(ctx, [[-3.2, -16.4 + yOff], [3.0, -16.2 + yOff], [2.8, -14.4 + yOff], [-3.0, -14.6 + yOff]], pal.mid, m.edge, 0.4);
  gseg(ctx, -2.2, -15.6 + yOff, 2.2, -10.0 + yOff, m.leatherDark, 0.9);

  // 宽檐猎兵游侠帽 + 阵营短羽
  const hy = -18.2 + yOff;
  drawGpFace(ctx, m, 0.2, hy);
  gpoly(ctx, [[-3.6, hy - 0.8], [3.8, hy - 1.0], [2.2, hy - 2.8], [-2.0, hy - 2.8]], m.greenDark, m.edge, 0.46);
  gseg(ctx, -1.0, hy - 2.6, -3.2, hy - 5.4, pal.lit, 1.05);

  // 精准线膛短步枪（Baker Rifle，前排半跪稳瞄，无长刺刀，短悍利落！）
  const gy = front ? -14.8 + yOff : -13.6;
  if (j) shoulder(ctx, j, -13.4);
  gseg(ctx, -1.8, gy + 0.6, 10.6, gy - 0.8, m.edge, 1.85);
  gseg(ctx, -1.8, gy + 0.6, 4.8, gy - 0.1, m.woodLit, 1.05);
  gseg(ctx, 4.8, gy - 0.1, 10.6, gy - 0.8, m.ironDark, 0.95);
  gpoly(ctx, [[1.8, -14.6 + yOff], [5.4, gy - 0.2], [4.6, gy + 0.8], [1.2, -13.4 + yOff]], m.greenLit, m.edge, 0.38);
  if (j) ctx.restore();
  if (j) ctx.restore();
}

function paintGpSharpshooter(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getGunpowderModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);
  ctx.save();
  ctx.translate(-3.4, -2.6);
  ctx.scale(0.92, 0.92);
  reactRank(ctx, opts, true);
  breathe(ctx, opts.idle, true);
  drawOneSharpshooter(ctx, pal, m, false, opts.pose?.joints?.back, opts.march?.back);
  ctx.restore();
  ctx.save();
  ctx.translate(3.0, 1.4);
  ctx.scale(0.98, 0.98);
  reactRank(ctx, opts, false);
  breathe(ctx, opts.idle, false);
  drawOneSharpshooter(ctx, pal, m, true, opts.pose?.joints?.front, opts.march?.front);
  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   3-8a. 坑道工兵（gp_sapper · 135 金 · 3甲 · 建造/坑道）
   厚皮围裙 + 熊皮工兵帽 + 高扛长柄大镐斧 + 脚边柳条土筐（Gabion）
   ========================================================================= */
function paintGpSapper(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getGunpowderModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  gshadow(ctx, 1.0, 0.8, 6.4, 2.3);

  // 脚边火器时代典型工程竹条土筐（Gabion）
  gpoly(ctx, [[-8.6, -5.8], [-4.0, -5.8], [-3.8, 0.2], [-8.8, 0.2]], m.woodMid, m.edge, 0.52);
  for (const gy of [-4.2, -2.4, -0.8]) gseg(ctx, -8.6, gy, -4.0, gy, m.woodDark, 0.55);
  gpoly(ctx, [[-8.4, -6.2], [-4.2, -6.2], [-4.8, -5.4], [-7.8, -5.4]], m.earthLit);

  const j = opts.pose?.joints?.front;
  drawGpLegs(ctx, m, 0.9, false, false, opts.march?.front);
  gpoly(ctx, [[-3.2, -16.6], [3.2, -16.4], [2.8, -9.6], [-3.0, -9.8]], pal.mid, m.edge, 0.52);
  breathe(ctx, opts.idle);
  if (j) hinge(ctx, 0, -7, j.lean);
  // 长及膝盖的标志性白色/浅革工兵围裙！
  gpoly(ctx, [[-2.6, -15.4], [2.6, -15.4], [3.0, -5.4], [-2.8, -5.4]], m.clothLit, m.edge, 0.48);
  gpoly(ctx, [[-2.4, -15.2], [0.2, -15.2], [0.0, -5.6], [-2.6, -5.6]], '#ffffff');

  const hy = -18.6;
  drawGpFace(ctx, m, 0.2, hy);
  gpoly(ctx, [[-2.2, hy - 0.8], [-2.4, hy - 5.4], [2.4, hy - 5.4], [2.2, hy - 0.8]], '#24201e', m.edge, 0.48);

  // 右手高扛重铁工兵镐（与工兵的铁锹+地雷剪影严格区分！）
  if (j) hand(ctx, j, 4.2, -13.4, 1.47, 0.91, 1.5, (x, y) => gseg(ctx, 1.8, -14.4, x, y, pal.lit, 1.66));
  gseg(ctx, 2.4, -10.4, 8.0, -22.8, m.edge, 2.1);
  gseg(ctx, 2.4, -10.4, 8.0, -22.8, m.woodLit, 1.2);
  ctx.beginPath();
  ctx.moveTo(2.4, -23.6);
  ctx.quadraticCurveTo(8.0, -25.0, 13.0, -19.8);
  ctx.lineTo(11.2, -19.4);
  ctx.quadraticCurveTo(7.4, -22.8, 3.4, -22.0);
  ctx.closePath();
  ctx.fillStyle = m.steelLit;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.52;
  ctx.stroke();
  if (j) ctx.restore();
  if (!j) gpoly(ctx, [[2.0, -15.2], [5.2, -13.4], [4.2, -12.2], [1.4, -14.0]], pal.lit, m.edge, 0.44);
  if (j) ctx.restore();

  ctx.restore();
}

/* =========================================================================
   3-8b. 工兵（combat-engineer · 130 金 · 2甲 / 移速 3 / lay-mines 埋雷）
   宽檐工兵帽 + 阵营马甲 + 右手举铁锹 + 左手拎带导火索的黑铁地雷/炸药桶（点题 lay-mines！）
   ========================================================================= */
function paintGpCombatEngineer(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getGunpowderModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  gshadow(ctx, 1.2, 0.8, 6.2, 2.3);
  const j = opts.pose?.joints?.front;
  drawGpLegs(ctx, m, 1.0, false, false, opts.march?.front);
  breathe(ctx, opts.idle);
if (j) hinge(ctx, 0, -7, j.lean);

  gpoly(ctx, [[-3.2, -16.4], [3.2, -16.2], [2.8, -9.6], [-3.0, -9.8]], pal.mid, m.edge, 0.52);
  gpoly(ctx, [[-2.8, -16.2], [0.2, -16.1], [0.0, -9.8], [-2.6, -9.9]], pal.lit);
  gseg(ctx, -2.4, -15.8, 2.4, -10.2, m.leatherDark, 0.95);

  const hy = -18.6;
  drawGpFace(ctx, m, 0.2, hy);
  gpoly(ctx, [[-3.4, hy - 0.8], [3.4, hy - 0.8], [2.0, hy - 3.2], [-2.0, hy - 3.2]], m.ironDark, m.brassLit, 0.48);

  // 右手竖持大号冷钢铁锹（Shovel）
  if (j) hand(ctx, j, 6.5, -12.8, 1.52, 0.66, 2.2, (x, y) => gseg(ctx, 1.8, -14.4, x, y, pal.lit, 1.88));
  gseg(ctx, 5.4, -2.4, 7.6, -20.6, m.edge, 2.0);
  gseg(ctx, 5.4, -2.4, 7.6, -20.6, m.woodLit, 1.15);
  gpoly(ctx, [[5.0, -20.4], [10.4, -20.8], [10.0, -25.4], [7.6, -26.8], [5.4, -25.2]], m.steelLit, m.edge, 0.55);
  if (j) ctx.restore();
  if (!j) gpoly(ctx, [[2.0, -15.2], [6.6, -13.2], [5.8, -12.0], [1.4, -13.8]], pal.lit, m.edge, 0.44);

  // 左手拎着显眼的黑铁圆球地雷 + 红热导火索（直观体现 lay-mines！）
  if (j) hinge(ctx, -2.4, -14, 0.22 * j.load - 0.45 * j.strike);
  gpoly(ctx, [[-3.4, -15.0], [-1.8, -14.8], [-5.2, -10.4], [-6.4, -11.2]], pal.shade, m.edge, 0.44);
  ctx.beginPath();
  ctx.arc(-6.4, -8.2, 2.8, 0, Math.PI * 2);
  ctx.fillStyle = m.ironDark;
  ctx.fill();
  ctx.strokeStyle = m.steelMid;
  ctx.lineWidth = 0.55;
  ctx.stroke();
  // 地雷角柱与火星
  gseg(ctx, -6.4, -11.0, -8.2, -13.0, m.brassLit, 0.9);
  ctx.beginPath();
  ctx.arc(-8.4, -13.2, 1.1, 0, Math.PI * 2);
  ctx.fillStyle = '#ff9824';
  ctx.fill();
  if (j) ctx.restore();
  if (j) ctx.restore();

  ctx.restore();
}

/* =========================================================================
   3-8c. 军需官（gp_quartermaster · 150 金 · 2甲 · 经济后勤）
   三角帽军需官手持账本 + 身旁装满补给木箱与火药桶的双轮补给车（与工兵完全拉开剪影！）
   ========================================================================= */
function paintGpQuartermaster(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getGunpowderModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  gshadow(ctx, 0.6, 1.4, 12.8, 4.0);

  const p = opts.pose?.joints;
  const j = p?.front;
  // 左侧满载补给的双轮军需车（木箱 + 补给麻袋 + 铜箍酒/粉桶）
  if (p) hinge(ctx, -8.2, -3.4, p.travel / 3.8);
  drawArtilleryWheel(ctx, m, -8.2, -3.4, 3.8);
  if (p) ctx.restore();
  gpoly(ctx, [[-12.6, -9.8], [-1.2, -9.8], [-1.6, -4.4], [-12.2, -4.4]], m.woodMid, m.edge, 0.58);
  gpoly(ctx, [[-12.2, -9.6], [-6.8, -9.6], [-6.8, -4.6], [-11.8, -4.6]], m.woodLit);
  // 车上堆叠补给箱与鼓囊粮袋
  gpoly(ctx, [[-11.4, -14.8], [-6.4, -14.8], [-6.4, -9.8], [-11.4, -9.8]], m.woodLit, m.edge, 0.5);
  gseg(ctx, -11.4, -14.8, -6.4, -9.8, m.woodDark, 0.55);
  gpoly(ctx, [[-6.2, -15.6], [-2.0, -15.6], [-1.8, -9.8], [-6.4, -9.8]], m.clothLit, m.edge, 0.48);
  // 车侧阵营补给帆布旗
  gpoly(ctx, flutter(opts.idle, [[-9.8, -9.2], [-3.8, -9.2], [-4.2, -5.2], [-9.4, -5.2]], true), pal.mid, m.brassLit, 0.45);
  if (p) hinge(ctx, -5.8, -2.6, p.travel / 4.2);
  drawArtilleryWheel(ctx, m, -5.8, -2.6, 4.2);
  if (p) ctx.restore();

  // 右侧身穿三角帽大衣、手捧白色军需账本的军需官
  ctx.save();
  ctx.translate(6.6, 0.6);
  ctx.scale(0.92, 0.92);
  drawGpLegs(ctx, m, 0.75, true, false, opts.march?.front);
  breathe(ctx, opts.idle);
  if (j) hinge(ctx, 0, -7, j.lean);
  gpoly(ctx, [[-3.2, -16.4], [3.0, -16.2], [3.6, -6.2], [-3.6, -6.4]], pal.mid, m.brassLit, 0.52);
  gpoly(ctx, [[-2.8, -16.2], [0.2, -16.1], [0.0, -6.4], [-3.2, -6.5]], pal.lit);
  drawGpFace(ctx, m, 0.2, -18.4);
  // 三角官帽
  gpoly(ctx, [[-3.4, -19.2], [3.4, -19.2], [2.0, -21.8], [-2.0, -21.8]], m.ironDark, m.brassLit, 0.48);
  // 手捧展开的白色军需账本
  if (j) gseg(ctx, 1.4, -14, 2.3 + 2.6 * j.strike, -13 - 1.85 * j.load, pal.lit, 1.8);
  if (j) hinge(ctx, 1.4, -14, -0.78 * j.load + 0.28 * j.strike, 2.6 * j.strike, -1.85 * j.load);
  gpoly(ctx, [[1.4, -14.4], [6.4, -13.6], [5.8, -9.8], [0.8, -10.6]], m.clothLit, m.edge, 0.46);
  gseg(ctx, 2.2, -13.2, 5.2, -12.8, m.ironDark, 0.4);
  gseg(ctx, 2.0, -11.8, 5.0, -11.4, m.ironDark, 0.4);
  if (j) ctx.restore();
  if (j) ctx.restore();
  ctx.restore();

  ctx.restore();
}

/* =========================================================================
   3-9a. 防马桩（gp_chevaux · 70 金 · 6甲 · 建筑）
   经典火器时代拒马防马桩（Chevaux-de-frise）：粗横梁 + 6 根交叉铁尖锐刺木桩 + 花岗岩锚墩
   ========================================================================= */
function paintGpChevaux(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getGunpowderModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  gpoly(ctx, [[-12.6, 1.4], [12.8, 0.6], [15.4, 3.8], [-9.4, 4.4]], 'rgba(24, 24, 22, 0.30)');

  // 两侧冷灰花岗岩压脚石墩（呼应棱堡冷灰石材）
  gpoly(ctx, [[-12.4, 1.8], [-11.4, -3.2], [-7.4, -3.2], [-6.8, 1.8]], m.graniteLit, m.edge, 0.55);
  gpoly(ctx, [[6.8, 1.8], [7.4, -3.2], [11.4, -3.2], [12.4, 1.8]], m.graniteMid, m.edge, 0.55);

  // 6 根交叉穿插的削尖包铁长木刺（后排斜刺先画）
  for (const sx of [-7.6, -2.6, 2.4, 7.4]) {
    gseg(ctx, sx - 2.2, 1.6, sx + 3.0, -16.8, m.edge, 2.4);
    gseg(ctx, sx - 2.2, 1.6, sx + 3.0, -16.8, m.woodDark, 1.35);
    gpoly(ctx, [[sx + 2.2, -16.4], [sx + 3.8, -19.6], [sx + 3.8, -16.0]], m.steelLit, m.edge, 0.36);
  }

  // 中央粗厚铁箍横木主梁
  gpoly(ctx, [[-11.4, -9.8], [11.4, -9.8], [11.4, -6.2], [-11.4, -6.2]], m.woodMid, m.edge, 0.64);
  gpoly(ctx, [[-11.2, -9.6], [11.2, -9.6], [11.2, -8.0], [-11.2, -8.0]], m.woodLit);
  for (const ix of [-8.8, 0.0, 8.8]) {
    gpoly(ctx, [[ix - 0.8, -10.0], [ix + 0.8, -10.0], [ix + 0.8, -6.0], [ix - 0.8, -6.0]], m.steelShade, m.edge, 0.38);
  }

  // 前倾铁尖锐刺（交错成 X 形！）
  for (const sx of [-7.6, -2.6, 2.4, 7.4]) {
    gseg(ctx, sx + 2.2, 2.0, sx - 2.8, -15.8, m.edge, 2.4);
    gseg(ctx, sx + 2.2, 2.0, sx - 2.8, -15.8, m.woodLit, 1.35);
    gpoly(ctx, [[sx - 2.0, -15.4], [sx - 3.8, -18.6], [sx - 3.6, -15.0]], m.steelLit, m.edge, 0.36);
  }

  // 中央警示阵营小旗
  gseg(ctx, 0.0, -9.8, 0.0, -21.2, m.ironDark, 1.25);
  gpoly(ctx, flutter(opts.idle, [[0.3, -20.8], [6.4, -19.6], [5.0, -17.8], [6.4, -16.4], [0.3, -17.0]]), pal.lit, m.edge, 0.42);

  ctx.restore();
}

/* =========================================================================
   3-9b. 土垒胸墙（gp_earthwork · 120 金 · 10甲 · 建筑）
   斜坡抗炮土垒 + 柳条筐笼（Gabions）护胸 + 顶部冷灰花岗岩盖石与沙袋 + 阵营旗
   ========================================================================= */
function paintGpEarthwork(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getGunpowderModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  gpoly(ctx, [[-12.8, 1.6], [12.8, 0.8], [16.6, 4.6], [-8.8, 5.0]], 'rgba(24, 24, 22, 0.34)');

  // 1. 宽厚防炮击斜坡土垒本体（Glacis 缓坡设计，区别于垂直城墙！）
  gpoly(ctx, [[-12.6, 2.4], [-9.2, -12.6], [9.4, -12.6], [12.6, 2.4]], m.earthMid, m.edge, 0.68);
  gpoly(ctx, [[-12.2, 2.1], [-9.0, -12.2], [0.0, -12.2], [-0.4, 2.1]], m.earthLit);
  // 坡底冷灰花岗岩护脚石砌（与棱堡统一材质语言！）
  gpoly(ctx, [[-12.8, 2.6], [-12.0, -1.6], [12.0, -1.6], [12.8, 2.6]], m.graniteMid, m.edge, 0.56);
  gpoly(ctx, [[-12.5, 2.3], [-11.8, -1.3], [-0.4, -1.3], [-0.6, 2.3]], m.graniteLit);

  // 2. 胸墙顶排五只编织柳条土筐（Gabions，火器时代野战工事标志！）
  for (let i = 0; i < 5; i++) {
    const gx = -8.6 + i * 4.3;
    gpoly(ctx, [[gx - 1.8, -17.4], [gx + 1.8, -17.4], [gx + 2.0, -11.6], [gx - 2.0, -11.6]], m.woodMid, m.edge, 0.5);
    gpoly(ctx, [[gx - 1.6, -17.2], [gx, -17.2], [gx, -11.8], [gx - 1.8, -11.8]], m.woodLit);
    gseg(ctx, gx - 1.8, -15.4, gx + 1.8, -15.4, m.woodDark, 0.5);
    gseg(ctx, gx - 1.8, -13.6, gx + 1.8, -13.6, m.woodDark, 0.5);
    // 筐顶露土与沙袋
    gpoly(ctx, [[gx - 1.7, -17.4], [gx, -18.6], [gx + 1.7, -17.4]], m.clothLit, m.edge, 0.4);
  }

  // 3. 坡面阵营防炮垂旗与旗杆
  gseg(ctx, 0.0, -18.2, 0.0, -25.4, m.ironDark, 1.3);
  gpoly(ctx, flutter(opts.idle, [[0.3, -25.0], [7.2, -23.6], [5.6, -21.8], [7.2, -20.2], [0.3, -20.8]]), pal.lit, m.edge, 0.44);
  gpoly(ctx, flutter(opts.idle, [[-3.0, -11.6], [3.0, -11.6], [2.8, -3.2], [0.0, -4.8], [-2.8, -3.2]], true), pal.mid, m.brassLit, 0.46);

  ctx.restore();
}

export const ERA3_MOD_UNIT_SPECS: Readonly<Record<string, Era1UnitSpec>> = {
  // 3-1 ~ 3-4 水面战列舰、火炮、火箭、星形棱堡
  gp_shipofline: { paint: paintGpShipOfLine, waterUnit: true, barY: 10.6, hitTop: 36 },
  gp_siegecannon: { paint: paintGpSiegeCannon, ringRx: 13.0, ringRy: 5.3, barY: 5.8, hitTop: 26 },
  gp_culverin: { paint: paintGpCulverin, ringRx: 13.6, ringRy: 5.4, barY: 5.8, hitTop: 27 },
  gp_rocket: { paint: paintGpRocket, ringRx: 12.6, ringRy: 5.2, barY: 5.8, hitTop: 28 },
  gp_bastion: { paint: paintGpBastion, ringRx: 13.8, ringRy: 5.8, barY: 7.4, hitTop: 30 },
  // 3-5 ~ 3-7 线列步兵、掷弹兵、猎兵、胸甲骑兵、法国龙骑兵
  gp_lineinfantry: { paint: paintGpLineInfantry, ringRx: 10.4, ringRy: 4.4, hitTop: 27 },
  gp_grenadier: { paint: paintGpGrenadier, ringRx: 10.6, ringRy: 4.5, hitTop: 30 },
  gp_sharpshooter: { paint: paintGpSharpshooter, ringRx: 10.2, ringRy: 4.4, hitTop: 26 },
  gp_cuirassier: { paint: paintGpCuirassier, ringRx: 12.4, ringRy: 5.1, barY: 5.4, hitTop: 28 },
  gp_dragoon: { paint: paintGpDragoon, ringRx: 12.4, ringRy: 5.1, barY: 5.4, hitTop: 30 },
  // 3-8 ~ 3-9 非战斗与小工事
  gp_sapper: { paint: paintGpSapper, ringRx: 10.4, ringRy: 4.4, hitTop: 28 },
  'combat-engineer': { paint: paintGpCombatEngineer, ringRx: 10.4, ringRy: 4.4, hitTop: 29 },
  gp_quartermaster: { paint: paintGpQuartermaster, ringRx: 12.8, ringRy: 5.2, barY: 5.8, hitTop: 26 },
  gp_chevaux: { paint: paintGpChevaux, ringRx: 12.2, ringRy: 5.0, barY: 5.8, hitTop: 25 },
  gp_earthwork: { paint: paintGpEarthwork, ringRx: 12.6, ringRy: 5.2, barY: 5.8, hitTop: 28 },
};
