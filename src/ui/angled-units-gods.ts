/**
 * 《从天而降的诸神之门》全 21 个单位（13 位真神 + 2 个圣职/天兵单位 + 6 座神圣建筑）的
 * 斜俯视 3D 微缩沙盘绘制模块。
 *
 * 与本体（青铜至信息化）及奇想/修真/黑暗动乱扩展保持 100% 统一的美术语言：
 * - 写实英雄比例（约 4.8 头身）、实心脖颈与清晰肩腰结构、克制深褐微轮廓（0.44~0.64px），彻底去除 Q 版大头与平涂粗描边；
 * - 严格西北受光 / 东南背光的 3~4 阶立体块面与渐变塑形，全部材质与光效完整响应 `opts.dim` 暗化；
 * - 翼展神明（乌尔列、奈芙蒂斯、克苏鲁）接入 `wingStroke` / `frontWingPt` 三段关节翼展与气浪；
 *   奇美拉接入 `quadrupedGait` 四足奔袭步态；步行单位（祈祷牧师、天兵）接入 `drawHumanLegs` 行军步态；
 *   全部作战神明接入 `opts.pose?.joints?.front` 挥斩/突刺/施法骨骼联动与 `magicGlow` 神圣微尘。
 */
import {
  ASCEND,
  HEAVEN,
  PRAYER,
  SEND,
  SHRINE,
  SUMMON,
  TEMPLE,
  TREASURY,
  godType,
  type PatronKey,
} from '../core/gods/data.ts';
import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';
import { drawHumanLegs, getMat, type Era1UnitSpec } from './angled-units-era1.ts';
import { drawGroundShadow } from './angled-units-fantasy-era2a.ts';
import {
  drawQuadrupedLeg,
  drawWingGust,
  magicGlow,
  quadrupedGait,
  solveWing3D,
  wingStroke,
  type WingKinematics,
} from './combat-fantasy.ts';
import { breathe } from './idle.ts';

type Ctx = CanvasRenderingContext2D;

interface GodsMat {
  edge: string;
  edgeSoft: string;
  goldLit: string;
  goldMid: string;
  goldShade: string;
  silverLit: string;
  silverMid: string;
  silverShade: string;
  steelDark: string;
  bronzeLit: string;
  bronzeMid: string;
  bronzeShade: string;
  stoneLit: string;
  stoneMid: string;
  stoneShade: string;
  marble: string;
  jadeLit: string;
  jadeMid: string;
  jadeShade: string;
  obsidianLit: string;
  obsidianMid: string;
  obsidianDark: string;
  clothLit: string;
  clothMid: string;
  clothShade: string;
  skinWarmLit: string;
  skinWarmShade: string;
  skinFairLit: string;
  skinFairShade: string;
  skinBronzeLit: string;
  skinBronzeShade: string;
  skinAzureLit: string;
  skinAzureShade: string;
  skinAshLit: string;
  skinAshShade: string;
  hairDark: string;
  hairSilver: string;
  hairAuburn: string;
  gleam: string;
}

function getGodsMat(dim: boolean): GodsMat {
  return {
    edge: dim ? 'rgba(38, 36, 33, 0.62)' : 'rgba(28, 22, 18, 0.76)',
    edgeSoft: dim ? 'rgba(44, 41, 37, 0.42)' : 'rgba(34, 27, 22, 0.50)',
    goldLit: dim ? '#c7bd9d' : '#f5d97e',
    goldMid: dim ? '#9e957a' : '#cfa03c',
    goldShade: dim ? '#6e6754' : '#7e591c',
    silverLit: dim ? '#cdd2d6' : '#eff5f9',
    silverMid: dim ? '#a0a6ac' : '#b2c2cf',
    silverShade: dim ? '#70757b' : '#6b7b8a',
    steelDark: dim ? '#464a50' : '#35404b',
    bronzeLit: dim ? '#b5a996' : '#d2a264',
    bronzeMid: dim ? '#8e8474' : '#9c6e38',
    bronzeShade: dim ? '#5e574d' : '#5d3d1c',
    stoneLit: dim ? '#c2bdb3' : '#ded6c4',
    stoneMid: dim ? '#9e9990' : '#b5aa95',
    stoneShade: dim ? '#726e66' : '#7c7260',
    marble: dim ? '#d7d3cb' : '#f7f0e0',
    jadeLit: dim ? '#8ea8a0' : '#62d9b8',
    jadeMid: dim ? '#678079' : '#329d84',
    jadeShade: dim ? '#455752' : '#1b5a52',
    obsidianLit: dim ? '#686772' : '#4a475e',
    obsidianMid: dim ? '#4a4952' : '#2a2838',
    obsidianDark: dim ? '#313036' : '#171522',
    clothLit: dim ? '#d2cec6' : '#f3ebd8',
    clothMid: dim ? '#b1ada5' : '#cfc3ab',
    clothShade: dim ? '#807c75' : '#94866e',
    skinWarmLit: dim ? '#c8bfb3' : '#e6bd95',
    skinWarmShade: dim ? '#a1988d' : '#bc8f66',
    skinFairLit: dim ? '#d2cbc4' : '#f5ddd0',
    skinFairShade: dim ? '#aba49e' : '#cfb09f',
    skinBronzeLit: dim ? '#aa9f92' : '#c89265',
    skinBronzeShade: dim ? '#837a6f' : '#966541',
    skinAzureLit: dim ? '#8ea0b2' : '#7fb4e0',
    skinAzureShade: dim ? '#697886' : '#4f7ea8',
    skinAshLit: dim ? '#9ba39c' : '#8cab95',
    skinAshShade: dim ? '#727973' : '#587464',
    hairDark: dim ? '#3e3d42' : '#221e28',
    hairSilver: dim ? '#c6cbd0' : '#e4edf4',
    hairAuburn: dim ? '#8c7260' : '#b45a28',
    gleam: dim ? '#dedad0' : '#fff7cf',
  };
}

function poly(
  ctx: Ctx,
  pts: ReadonlyArray<readonly [number, number]>,
  fill: string | CanvasGradient,
  stroke?: string,
  lw = 0.54,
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

function strokeSeg(
  ctx: Ctx,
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

function drawGem(ctx: Ctx, m: GodsMat, x: number, y: number, r: number, fill: string): void {
  poly(
    ctx,
    [
      [x, y - r],
      [x + r * 0.72, y],
      [x, y + r],
      [x - r * 0.72, y],
    ],
    fill,
    m.edge,
    0.42,
  );
  strokeSeg(ctx, x - r * 0.36, y - r * 0.06, x, y - r * 0.62, m.gleam, 0.44);
}

/** 写实 4.8 头身面部与实心脖颈（与奇想时代 5–6 英雄完全同源，去 Q 版大头）。 */
function drawGodFaceNeck(
  ctx: Ctx,
  m: GodsMat,
  hx: number,
  hy: number,
  skinLit = m.skinWarmLit,
  skinShade = m.skinWarmShade,
): void {
  poly(
    ctx,
    [
      [hx - 0.9, hy + 1.0],
      [hx + 0.9, hy + 1.0],
      [hx + 1.05, hy + 3.0],
      [hx - 1.05, hy + 3.0],
    ],
    skinShade,
  );
  poly(
    ctx,
    [
      [hx - 1.65, hy - 1.35],
      [hx + 1.55, hy - 1.35],
      [hx + 1.85, hy + 0.45],
      [hx + 0.95, hy + 2.05],
      [hx - 1.1, hy + 2.05],
      [hx - 1.75, hy + 0.45],
    ],
    skinLit,
    m.edge,
    0.5,
  );
  poly(
    ctx,
    [
      [hx + 0.25, hy - 1.15],
      [hx + 1.45, hy - 1.15],
      [hx + 1.65, hy + 0.45],
      [hx + 0.85, hy + 1.85],
      [hx + 0.1, hy + 1.85],
    ],
    skinShade,
  );
}

/** 悬浮神明脚下的柔和光环（随呼吸微弱脉动，与天使/至尊法师/圣剑勇者同源）。 */
function drawSacredGroundRing(
  ctx: Ctx,
  opts: AngledUnitPaintOpts,
  sy: number,
  rx: number,
  ry: number,
  outerCol: string,
  innerCol?: string,
): void {
  if (opts.dim) return;
  const pulse = opts.idle ? Math.sin(opts.idle.wheel * 2.1) * 0.42 : 0;
  ctx.save();
  ctx.globalAlpha = 0.52;
  ctx.beginPath();
  ctx.ellipse(0.3, sy, rx + pulse, ry + pulse * 0.32, 0, 0, Math.PI * 2);
  ctx.strokeStyle = outerCol;
  ctx.lineWidth = 0.9;
  ctx.stroke();
  if (innerCol) {
    ctx.globalAlpha = 0.42;
    ctx.beginPath();
    ctx.ellipse(0.3, sy, rx * 0.64 + pulse * 0.4, ry * 0.64 + pulse * 0.14, 0, 0, Math.PI * 2);
    ctx.strokeStyle = innerCol;
    ctx.lineWidth = 0.65;
    ctx.stroke();
  }
  ctx.restore();
}

/** 环身缓慢上升的神圣微尘/灵火/花瓣（静止或暗化时自动收起）。 */
function drawRisingMotes(
  ctx: Ctx,
  opts: AngledUnitPaintOpts,
  colA: string,
  colB: string,
  count = 4,
  radius = 8.4,
  height = 18.0,
): void {
  if (!opts.idle || opts.dim) return;
  ctx.save();
  for (let i = 0; i < count; i++) {
    const cyc = (opts.idle.smoke * 0.78 + i / count) % 1;
    const ang = opts.idle.wheel * 1.35 + i * ((Math.PI * 2) / count);
    const mx = Math.cos(ang) * (radius + (i % 2) * 2.4);
    const my = -6.5 - cyc * height;
    ctx.globalAlpha = Math.sin(cyc * Math.PI) * 0.78;
    ctx.fillStyle = i % 2 === 0 ? colA : colB;
    ctx.beginPath();
    ctx.arc(mx, my, 0.82, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function hoverLift(opts: AngledUnitPaintOpts, amp = 1.05, speed = 2.1): number {
  if (opts.idle) return -1.5 + Math.sin(opts.idle.wheel * speed) * amp;
  return -1.4;
}

function drawFlame(ctx: Ctx, opts: AngledUnitPaintOpts, x: number, y: number, s = 1): void {
  const fl = opts.idle ? Math.sin(opts.idle.wheel * 6.5 + x) * 0.7 : 0;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  magicGlow(ctx, opts, 0, -3.2, 5.2, '#ff8e2b', 0.45);
  poly(
    ctx,
    [
      [-1.1, 0],
      [-2.7, -2.0],
      [-1.8, -5.6],
      [-0.7, -4.0],
      [0.3 + fl * 0.45, -8.4],
      [1.8, -3.8],
      [2.8, -4.8],
      [2.4, -1.2],
      [1.0, 0],
    ],
    opts.dim ? '#9d6a56' : '#e64c1e',
    opts.dim ? 'rgba(40,36,33,0.45)' : 'rgba(60,22,12,0.55)',
    0.4,
  );
  poly(
    ctx,
    [
      [-1.3, -0.8],
      [-0.3 + fl * 0.25, -5.4],
      [0.5, -3.2],
      [1.3, -3.8],
      [1.3, -0.8],
      [0, 0],
    ],
    opts.dim ? '#c8a87a' : '#ffca44',
  );
  ctx.beginPath();
  ctx.ellipse(0, -1.2, 0.75, 1.0, 0, 0, Math.PI * 2);
  ctx.fillStyle = opts.dim ? '#ddd6c8' : '#fff8d4';
  ctx.fill();
  ctx.restore();
}

/**
 * 真实 3D 刚体三关节分层羽翼（大天使乌尔列 & 奈芙蒂斯）：
 * - 肩→肘→腕刚体骨骼在三维空间折肘回抬、顶点弹直、前扫下拍，杜绝 2D 平面橡胶蠕动；
 * - 6 根独立主飞羽片按深度叠加绘制（带羽轴线），上抬收拢贴合、下拍如鹰翼扇形张开；
 * - 随 3D 翻面系数 `rig.faceLit` 实时切换受光面（下拍亮金/象牙迎阳，上抬压暗呈腹面暗影）。
 */
function drawFeatheredWing(
  ctx: Ctx,
  m: GodsMat,
  side: -1 | 1,
  w: WingKinematics,
  topCol: string,
  midCol: string,
  tipCol: string,
  covertLit: string,
  covertShade: string,
  ridgeCol: string,
  span = 1.0,
): void {
  const ox = side * 2.4;
  const oy = -15.8;
  const rig = solveWing3D(ox, oy, side, w, {
    humerus: 8.4,
    forearm: 7.4,
    count: 6,
    primaryLen: 12.6,
    innerChord: 7.8,
    scale: span,
  });
  const [sx, sy] = rig.shoulder;
  const [ex, ey] = rig.elbow;
  const [wx, wy] = rig.wrist;
  const [rbx, rby] = rig.rootBack;
  const [ebx, eby] = rig.elbowBack;
  const lastF = rig.feathers[rig.feathers.length - 1]!;
  const firstF = rig.feathers[0]!;

  // 1. 内翼次级飞羽底膜（肩-肘-背脊之间的厚实连羽）
  const innerGrad = ctx.createLinearGradient(sx, sy, ebx, eby);
  innerGrad.addColorStop(0, topCol);
  innerGrad.addColorStop(1, midCol);
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(ex, ey);
  ctx.lineTo(wx, wy);
  ctx.lineTo(lastF.trailing[0], lastF.trailing[1]);
  ctx.quadraticCurveTo(ebx, eby, rbx, rby);
  ctx.closePath();
  ctx.fillStyle = innerGrad;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.48;
  ctx.stroke();

  // 2. 6 根独立叠层主飞羽（从最内侧叠向最外侧主羽，扇形张合 + 独立羽轴！）
  for (let i = rig.feathers.length - 1; i >= 0; i--) {
    const f = rig.feathers[i]!;
    const frac = i / Math.max(1, rig.feathers.length - 1);
    const [rx, ry] = f.root;
    const [tx, ty] = f.tip;
    const [bx, by] = f.trailing;
    // 羽片前缘略微外凸，形成真实硬挺的弧形飞羽刃
    const mx = rx * 0.48 + tx * 0.52 + (tx - bx) * 0.14;
    const my = ry * 0.48 + ty * 0.52 + (ty - by) * 0.14;
    const fGrad = ctx.createLinearGradient(rx, ry, tx, ty);
    fGrad.addColorStop(0, frac > 0.5 ? midCol : topCol);
    fGrad.addColorStop(0.62, midCol);
    fGrad.addColorStop(1, tipCol);

    ctx.beginPath();
    ctx.moveTo(rx, ry);
    ctx.quadraticCurveTo(mx, my, tx, ty);
    ctx.lineTo(bx, by);
    ctx.closePath();
    ctx.fillStyle = fGrad;
    ctx.fill();
    ctx.strokeStyle = m.edge;
    ctx.lineWidth = 0.44;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // 清晰羽轴高光
    strokeSeg(ctx, rx, ry, rx * 0.2 + tx * 0.8, ry * 0.2 + ty * 0.8, i === 0 ? ridgeCol : topCol, i === 0 ? 0.65 : 0.42);
  }

  // 3. 上层翼肩覆羽甲（紧贴刚体肩-肘-腕前缘）
  const covMidX = ex * 0.62 + ebx * 0.38;
  const covMidY = ey * 0.62 + eby * 0.38;
  const covWrX = wx * 0.66 + firstF.trailing[0] * 0.34;
  const covWrY = wy * 0.66 + firstF.trailing[1] * 0.34;
  poly(
    ctx,
    [
      [sx, sy - 0.3],
      [ex, ey],
      [wx, wy],
      [covWrX, covWrY],
      [covMidX, covMidY],
      [sx * 0.5 + rbx * 0.5, sy * 0.5 + rby * 0.5],
    ],
    rig.faceLit > 0.55 ? covertLit : covertShade,
    m.edgeSoft,
    0.42,
  );

  // 4. 3D 翻面明暗遮罩（上抬呈暗腹面，下拍迎阳闪耀，立体感立竿见影！）
  if (w.animated && rig.faceLit < 0.72) {
    const shadeAlpha = (0.72 - rig.faceLit) * 0.42;
    ctx.save();
    ctx.globalAlpha = shadeAlpha;
    ctx.fillStyle = '#18141e';
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(ex, ey);
    ctx.lineTo(wx, wy);
    ctx.lineTo(firstF.tip[0], firstF.tip[1]);
    ctx.lineTo(lastF.tip[0], lastF.tip[1]);
    ctx.lineTo(ebx, eby);
    ctx.lineTo(rbx, rby);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // 5. 刚体前缘翼骨高光脊（肩→肘→腕清晰关节转折！）
  strokeSeg(ctx, sx, sy, ex, ey, ridgeCol, 1.15);
  strokeSeg(ctx, ex, ey, wx, wy, ridgeCol, 0.95);
}

/* =========================================================================
   1. 大天使乌尔列（deity-agni · 神之火 · 炽焰圣剑 + 烈阳四翼 + 神圣火球）
   ========================================================================= */
function paintUriel(ctx: Ctx, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getGodsMat(opts.dim);
  const f = opts.pose?.joints?.front;
  const w = wingStroke(opts, 2.8, 0.28, 1.1);
  const slash = f ? f.strike * 1.12 - f.load * 0.52 : 0;
  const fireLit = opts.dim ? '#d8c296' : '#ffe47a';
  const fireMid = opts.dim ? '#ba9668' : '#f48c32';
  const fireDeep = opts.dim ? '#8f6c56' : '#cc411f';

  ctx.save();
  ctx.scale(opts.facing, 1);
  const sy = opts.airborne ? 10.2 : 1.0;
  drawGroundShadow(ctx, 0.6, sy, 11.4 * w.shadowScale, 3.8 * w.shadowScale, opts.airborne ? 0.22 : 0.34);
  drawSacredGroundRing(ctx, opts, sy, 10.6, 3.5, '#ffca66', '#fff2b0');

  ctx.save();
  ctx.translate(f ? (f.strike - f.load) * 2.5 : 0, hoverLift(opts, 0.9, 2.2) + w.lift);
  ctx.rotate((f ? (f.strike - f.load) * 0.08 : 0) + w.pitch * 0.68);

  // 烈阳炽天使双翼（金白向暖橙渐变的羽翼 + 圣火气浪）
  drawFeatheredWing(
    ctx,
    m,
    1,
    w,
    opts.dim ? '#d8d3c8' : '#fff8de',
    opts.dim ? '#c2bcb2' : '#ffdf9e',
    opts.dim ? '#9a8f84' : '#e68c48',
    opts.dim ? '#d2c9b8' : '#fff0be',
    opts.dim ? '#b6ae9e' : '#e4c788',
    m.goldLit,
    1.02,
  );
  drawFeatheredWing(
    ctx,
    m,
    -1,
    w,
    opts.dim ? '#d8d3c8' : '#fff8de',
    opts.dim ? '#c2bcb2' : '#ffdf9e',
    opts.dim ? '#9a8f84' : '#e68c48',
    opts.dim ? '#d2c9b8' : '#fff0be',
    opts.dim ? '#b6ae9e' : '#e4c788',
    m.goldLit,
    1.02,
  );
  if (w.gust > 0.1) drawWingGust(ctx, 0, -11.2, 14.5, 3.0, w.gust, 'rgba(255, 206, 110, 0.85)');

  // 背后飘扬的阵营圣披风
  const fl = opts.idle?.wind ?? 0;
  poly(
    ctx,
    [
      [-3.8, -17.4],
      [3.6, -17.4],
      [5.4 + fl * 0.6, -3.2],
      [0, -1.6],
      [-5.6 + fl * 0.8, -3.0],
    ],
    pal.shade,
    m.edge,
    0.48,
  );

  // 凌空圣甲下摆 + 金边战裙
  poly(ctx, [[-2.4, -10.8], [-0.4, -10.8], [-1.8, -2.6], [-3.5, -3.0]], m.clothLit, m.goldMid, 0.46);
  poly(ctx, [[0.4, -10.8], [2.4, -10.6], [3.3, -2.4], [1.6, -2.4]], m.marble, m.goldMid, 0.46);
  poly(ctx, [[-3.5, -11.6], [3.5, -11.4], [4.5, -5.2], [0, -3.6], [-4.5, -5.2]], pal.mid, m.goldLit, 0.54);
  poly(ctx, [[-3.2, -11.4], [0, -11.4], [0, -4.0], [-4.0, -5.3]], pal.lit);

  // 白金圣火胸铠 + 对称雕金肩甲
  poly(ctx, [[-3.5, -18.2], [3.5, -18.0], [3.0, -11.0], [-3.2, -11.2]], m.silverLit, m.goldLit, 0.56);
  poly(ctx, [[-1.5, -17.6], [1.5, -17.6], [1.2, -11.4], [-1.4, -11.4]], pal.mid);
  drawGem(ctx, m, 0, -14.8, 1.35, fireDeep);
  poly(ctx, [[-4.7, -18.4], [-1.6, -18.6], [-1.6, -15.4], [-4.6, -15.8]], m.goldLit, m.edge, 0.48);
  poly(ctx, [[1.6, -18.4], [4.7, -18.0], [4.4, -15.4], [1.6, -15.4]], m.goldMid, m.edge, 0.48);

  // 实心脖颈 + 琥珀红发 + 烈阳光环
  const hx = 0;
  const hy = -20.4;
  drawGodFaceNeck(ctx, m, hx, hy, m.skinFairLit, m.skinFairShade);
  poly(
    ctx,
    [
      [hx - 2.3, hy - 0.5],
      [hx - 2.1, hy - 3.0],
      [hx, hy - 3.5],
      [hx + 2.1, hy - 2.8],
      [hx + 2.2, hy - 0.4],
    ],
    m.hairAuburn,
    m.edgeSoft,
    0.42,
  );
  strokeSeg(ctx, hx - 2.0, hy - 1.5, hx + 2.0, hy - 1.6, m.goldLit, 0.9);
  drawGem(ctx, m, hx, hy - 1.7, 0.95, fireDeep);

  magicGlow(ctx, opts, hx, hy - 4.7, 4.8, '#ffcf6e', 0.55);
  ctx.beginPath();
  ctx.ellipse(hx, hy - 4.7, 4.2, 1.25, 0, 0, Math.PI * 2);
  ctx.strokeStyle = fireLit;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.strokeStyle = m.goldMid;
  ctx.lineWidth = 0.65;
  ctx.stroke();

  // 左手托神圣圣火球
  poly(ctx, [[-4.4, -16.8], [-2.8, -16.4], [-5.2, -13.2], [-6.6, -14.2]], m.silverLit, m.edge, 0.46);
  drawFlame(ctx, opts, -6.6, -14.0, 0.85);

  // 右臂高举炽焰巨剑（随攻击蓄力/挥斩）
  ctx.save();
  ctx.translate(3.4, -16.4);
  ctx.rotate(slash);
  ctx.translate(-3.4, 16.4);
  poly(ctx, [[2.5, -17.0], [4.0, -16.6], [6.6, -13.4], [5.2, -12.4]], m.silverLit, m.edge, 0.46);
  strokeSeg(ctx, 5.0, -11.2, 6.2, -13.8, m.goldShade, 1.35);
  strokeSeg(ctx, 3.8, -14.2, 8.6, -12.4, m.goldLit, 1.4);
  poly(
    ctx,
    [
      [5.5, -13.6],
      [8.2, -21.2],
      [11.2, -28.6],
      [12.0, -25.0],
      [9.8, -18.8],
      [7.1, -12.8],
    ],
    fireDeep,
    m.edge,
    0.5,
  );
  poly(
    ctx,
    [
      [6.1, -13.8],
      [10.8, -26.8],
      [10.4, -22.2],
      [7.2, -13.4],
    ],
    fireMid,
  );
  strokeSeg(ctx, 6.4, -14.0, 10.6, -26.0, fireLit, 0.85);
  magicGlow(ctx, opts, 10.4, -25.4, 4.6, '#ff9838', 0.46);
  ctx.restore();

  drawRisingMotes(ctx, opts, '#fff4ba', '#ff9d3b', 4, 8.6, 19);
  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   2. 奥丁（deity-odin · 贯界之矛 · 北欧众神之父 + 独眼银须 + 双渡鸦 + 昆古尼尔）
   ========================================================================= */
function paintOdin(ctx: Ctx, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getGodsMat(opts.dim);
  const f = opts.pose?.joints?.front;
  const thrust = f ? f.strike * 5.8 - f.load * 2.6 : 0;
  const aimRot = f ? f.strike * 0.16 - f.load * 0.14 : 0;
  const fl = opts.idle?.wind ?? 0;
  const cloakLit = opts.dim ? '#6a707a' : '#4a607c';
  const cloakMid = opts.dim ? '#50555e' : '#31425a';
  const cloakDark = opts.dim ? '#35383e' : '#1d2738';
  const spearGlow = opts.dim ? '#c7be9e' : '#ffea8a';

  ctx.save();
  ctx.scale(opts.facing, 1);
  const sy = opts.airborne ? 10.2 : 1.0;
  drawGroundShadow(ctx, 0.8, sy, 11.2, 3.8, opts.airborne ? 0.22 : 0.36);
  drawSacredGroundRing(ctx, opts, sy, 11.2, 3.7, '#e8c468', '#89c4ff');

  ctx.save();
  ctx.translate(f ? (f.strike - f.load) * 2.2 : 0, hoverLift(opts, 0.95, 1.8));
  breathe(ctx, opts.idle, false);

  // 宽阔飘扬的北欧风暴长斗篷（暗钢蓝外层 + 阵营内衬）
  poly(
    ctx,
    [
      [-5.6, -18.8],
      [4.2, -18.6],
      [7.0 + fl * 0.4, -1.8],
      [0.6, -0.8],
      [-8.8 + fl * 1.1, -2.0],
      [-7.8 + fl * 0.6, -11.4],
    ],
    cloakDark,
    m.edge,
    0.58,
  );
  poly(
    ctx,
    [
      [-5.2, -18.2],
      [-0.6, -18.2],
      [-2.0, -1.4],
      [-8.0 + fl * 0.9, -2.4],
    ],
    cloakMid,
  );
  poly(ctx, [[-4.2, -17.6], [3.6, -17.6], [4.6, -2.4], [-4.8, -2.6]], pal.shade, m.goldMid, 0.5);
  poly(ctx, [[-3.4, -17.2], [0.8, -17.2], [0.4, -2.6], [-4.0, -2.8]], pal.mid);

  // 雕金鳞甲战袍 + 狼毛领披肩
  poly(ctx, [[-4.2, -18.6], [4.0, -18.4], [3.5, -10.8], [-3.8, -11.0]], cloakLit, m.goldLit, 0.58);
  poly(ctx, [[-1.6, -18.0], [1.6, -18.0], [1.4, -10.8], [-1.6, -11.0]], pal.lit);
  poly(
    ctx,
    [
      [-5.8, -19.2],
      [-2.2, -17.2],
      [2.2, -17.2],
      [5.4, -19.0],
      [4.8, -15.4],
      [-5.2, -15.6],
    ],
    m.silverMid,
    m.edge,
    0.5,
  );
  strokeSeg(ctx, -3.6, -11.2, 3.4, -11.0, m.goldLit, 1.35);
  drawGem(ctx, m, 0, -11.1, 1.25, m.jadeLit);

  // 实心脖颈 + 苍劲面庞 + 独眼眼罩 + 飘逸长银须
  const hx = 0;
  const hy = -20.8;
  drawGodFaceNeck(ctx, m, hx, hy, m.skinWarmLit, m.skinWarmShade);
  // 独眼黑带与眼罩
  strokeSeg(ctx, hx - 1.5, hy - 0.8, hx + 1.5, hy - 0.3, m.obsidianDark, 0.72);
  ctx.beginPath();
  ctx.ellipse(hx + 0.55, hy - 0.45, 0.62, 0.48, 0, 0, Math.PI * 2);
  ctx.fillStyle = m.obsidianDark;
  ctx.fill();
  // 雄伟长银须（分股雕琢）
  poly(
    ctx,
    [
      [hx - 1.8, hy + 0.6],
      [hx + 1.7, hy + 0.6],
      [hx + 2.0, hy + 3.6],
      [hx + 0.7, hy + 6.4],
      [hx - 0.3, hy + 5.2],
      [hx - 1.4, hy + 6.0],
      [hx - 2.1, hy + 3.2],
    ],
    m.hairSilver,
    m.edgeSoft,
    0.44,
  );
  strokeSeg(ctx, hx - 0.3, hy + 1.8, hx + 0.4, hy + 5.2, m.silverShade, 0.5);

  // 宽檐北欧渡鸦翼战盔
  poly(
    ctx,
    [
      [hx - 5.4, hy - 1.1],
      [hx - 2.6, hy - 2.6],
      [hx + 2.8, hy - 2.5],
      [hx + 5.2, hy - 1.0],
      [hx, hy - 0.4],
    ],
    cloakDark,
    m.goldLit,
    0.5,
  );
  poly(
    ctx,
    [
      [hx - 2.4, hy - 1.8],
      [hx - 1.8, hy - 4.8],
      [hx + 0.2, hy - 5.6],
      [hx + 2.1, hy - 4.6],
      [hx + 2.3, hy - 1.8],
    ],
    cloakLit,
    m.goldLit,
    0.52,
  );
  // 双侧金翼盔饰
  poly(ctx, [[hx - 2.1, hy - 3.2], [hx - 6.4, hy - 6.4], [hx - 4.4, hy - 2.4]], m.goldLit, m.edge, 0.44);
  poly(ctx, [[hx + 2.0, hy - 3.2], [hx + 5.8, hy - 6.2], [hx + 4.0, hy - 2.4]], m.goldMid, m.edge, 0.44);

  // 双渡鸦：福金与雾尼（一只停落左肩，一只盘旋翼侧）
  const rBob = opts.idle ? Math.sin(opts.idle.wheel * 3.1) * 0.9 : 0;
  poly(
    ctx,
    [
      [-5.6, -16.8],
      [-7.8, -18.0],
      [-9.8, -20.2],
      [-7.2, -19.4],
      [-5.6, -19.8],
      [-4.4, -18.6],
      [-5.0, -17.0],
    ],
    m.obsidianDark,
    m.edge,
    0.42,
  );
  ctx.beginPath();
  ctx.arc(-6.0, -18.8, 0.42, 0, Math.PI * 2);
  ctx.fillStyle = spearGlow;
  ctx.fill();
  // 翱翔渡鸦
  ctx.save();
  ctx.translate(-10.4, -24.4 + rBob);
  poly(
    ctx,
    [
      [-4.2, -1.6],
      [-1.0, 0.2],
      [1.4, -0.4],
      [4.0, -2.0],
      [1.8, 1.0],
      [-1.2, 1.2],
    ],
    m.obsidianDark,
    m.edgeSoft,
    0.38,
  );
  ctx.restore();

  // 左臂微扬护符
  poly(ctx, [[-4.8, -16.8], [-3.2, -16.6], [-5.2, -12.6], [-6.6, -13.4]], cloakMid, m.edge, 0.46);

  // 右臂紧握神枪「昆古尼尔 (Gungnir)」（随攻击突刺并闪耀金蓝雷光！）
  ctx.save();
  ctx.translate(thrust * 0.65, -thrust * 0.12);
  ctx.translate(4.0, -15.6);
  ctx.rotate(aimRot);
  ctx.translate(-4.0, 15.6);
  poly(ctx, [[3.0, -16.8], [4.6, -16.4], [7.2, -13.2], [5.8, -12.0]], cloakLit, m.goldLit, 0.48);
  // 枪杆
  strokeSeg(ctx, 4.6, -1.0, 10.6, -24.6, m.edge, 2.25);
  strokeSeg(ctx, 4.6, -1.0, 10.6, -24.6, m.goldLit, 1.22);
  // 阵营战旗流苏
  poly(
    ctx,
    [
      [9.4, -20.8],
      [5.4 + fl * 0.8, -20.0],
      [6.8 + fl * 0.6, -18.4],
      [5.2 + fl * 0.9, -17.0],
      [8.8, -18.4],
    ],
    pal.lit,
    m.goldLit,
    0.42,
  );
  // 昆古尼尔星辉符文枪锋
  magicGlow(ctx, opts, 11.4, -27.8, 5.8, '#ffe278', 0.56);
  poly(
    ctx,
    [
      [9.4, -24.2],
      [11.8, -32.2],
      [12.4, -23.8],
      [10.7, -22.2],
    ],
    m.silverLit,
    m.goldLit,
    0.54,
  );
  strokeSeg(ctx, 10.6, -23.4, 11.6, -30.2, spearGlow, 0.9);
  ctx.restore();

  drawRisingMotes(ctx, opts, '#ffec99', '#8fd6ff', 4, 9.2, 20);
  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   3. 药师佛（deity-medicine · 琉璃净光 · 莲台跏趺坐 + 黄金背光 + 琉璃药钵）
   ========================================================================= */
function paintMedicineBuddha(ctx: Ctx, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getGodsMat(opts.dim);
  const saffronLit = opts.dim ? '#c7b58e' : '#f7c552';
  const saffronMid = opts.dim ? '#9f8f71' : '#d27c2e';
  const saffronDark = opts.dim ? '#6d624f' : '#894022';
  const lotusLit = opts.dim ? '#c7b2b4' : '#f5a0ab';
  const lotusMid = opts.dim ? '#9c8688' : '#d96e7d';
  const lapis = opts.dim ? '#6e8499' : '#2a78c4';

  ctx.save();
  ctx.scale(opts.facing, 1);
  const sy = opts.airborne ? 10.2 : 1.0;
  drawGroundShadow(ctx, 0.4, sy, 11.4, 3.8, opts.airborne ? 0.22 : 0.34);
  drawSacredGroundRing(ctx, opts, sy, 11.4, 3.8, '#72e6c0', '#ffe384');

  ctx.save();
  ctx.translate(0, hoverLift(opts, 0.85, 1.7));

  // 背后双层黄金莲纹头光与身光（Mandorla）
  const haloSpin = opts.idle ? opts.idle.wheel * 0.4 : 0;
  magicGlow(ctx, opts, 0, -17.5, 12.2, '#ffe07d', 0.34);
  ctx.beginPath();
  ctx.arc(0, -17.8, 9.6, 0, Math.PI * 2);
  ctx.fillStyle = opts.dim ? 'rgba(182, 174, 148, 0.28)' : 'rgba(255, 222, 118, 0.34)';
  ctx.fill();
  ctx.strokeStyle = m.goldLit;
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, -17.8, 7.6, 0, Math.PI * 2);
  ctx.strokeStyle = m.gleam;
  ctx.lineWidth = 0.65;
  ctx.stroke();
  // 光轮 8 道细光芒
  if (!opts.dim) {
    ctx.save();
    ctx.translate(0, -17.8);
    ctx.rotate(haloSpin);
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      strokeSeg(ctx, Math.cos(a) * 7.8, Math.sin(a) * 7.8, Math.cos(a) * 10.6, Math.sin(a) * 10.6, '#fff4b8', 0.72);
    }
    ctx.restore();
  }

  // 浮空多层粉金莲花宝座
  for (let i = -3; i <= 3; i++) {
    const px = i * 2.55;
    const py = -3.8 + Math.abs(i) * 0.35;
    poly(
      ctx,
      [
        [px - 2.1, py],
        [px, py - 3.2],
        [px + 2.1, py],
        [px * 0.65, py + 2.4],
      ],
      i % 2 === 0 ? lotusLit : lotusMid,
      m.goldMid,
      0.46,
    );
  }
  ctx.beginPath();
  ctx.ellipse(0, -4.4, 8.2, 2.2, 0, 0, Math.PI * 2);
  ctx.fillStyle = m.goldMid;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.52;
  ctx.stroke();

  // 跏趺坐膝部与藏红鎏金袈裟
  poly(ctx, [[-7.6, -5.6], [7.6, -5.6], [6.4, -9.8], [-6.4, -9.8]], saffronDark, m.edge, 0.54);
  poly(ctx, [[-6.8, -6.2], [6.8, -6.2], [5.4, -9.4], [-5.4, -9.4]], saffronMid, m.goldLit, 0.48);
  // 上身庄严宝躯（袒右肩袈裟 + 阵营金边披帛）
  poly(ctx, [[-4.2, -16.8], [4.0, -16.6], [4.6, -9.2], [-4.6, -9.2]], saffronMid, m.edge, 0.56);
  poly(ctx, [[-4.0, -16.6], [0.4, -16.4], [1.2, -9.4], [-4.4, -9.4]], saffronLit);
  poly(ctx, [[-4.4, -16.6], [-1.6, -17.0], [4.2, -10.2], [2.2, -9.0]], pal.mid, m.goldLit, 0.5);
  poly(ctx, [[-3.8, -16.4], [-1.8, -16.6], [2.6, -10.2], [1.6, -9.6]], pal.lit);

  // 双手端托琉璃药钵（钵中碧光袅袅）
  poly(ctx, [[-4.8, -15.4], [-3.2, -15.0], [-4.2, -10.8], [-1.8, -9.8], [-2.2, -8.8], [-5.6, -10.2]], m.skinAzureLit, m.edge, 0.46);
  poly(ctx, [[3.2, -15.0], [4.8, -15.2], [5.4, -10.2], [2.2, -8.8], [1.8, -9.8], [4.0, -10.8]], m.skinAzureShade, m.edge, 0.46);
  magicGlow(ctx, opts, 0, -10.6, 5.2, '#62f2c8', 0.55);
  ctx.beginPath();
  ctx.ellipse(0, -9.2, 3.4, 2.0, 0, 0, Math.PI * 2);
  ctx.fillStyle = lapis;
  ctx.fill();
  ctx.strokeStyle = m.goldLit;
  ctx.lineWidth = 0.65;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, -10.2, 3.4, 1.05, 0, 0, Math.PI * 2);
  ctx.fillStyle = m.jadeLit;
  ctx.fill();
  ctx.strokeStyle = m.goldLit;
  ctx.lineWidth = 0.52;
  ctx.stroke();

  // 实心脖颈 + 慈悲宝相（青蓝佛身 + 螺发肉髻 + 白毫光）
  const hx = 0;
  const hy = -19.2;
  drawGodFaceNeck(ctx, m, hx, hy, m.skinAzureLit, m.skinAzureShade);
  poly(
    ctx,
    [
      [hx - 2.1, hy - 1.0],
      [hx - 1.9, hy - 3.0],
      [hx, hy - 3.8],
      [hx + 1.9, hy - 3.0],
      [hx + 2.1, hy - 1.0],
    ],
    opts.dim ? '#454a54' : '#243454',
    m.edge,
    0.46,
  );
  ctx.beginPath();
  ctx.arc(hx, hy - 4.1, 1.25, 0, Math.PI * 2);
  ctx.fillStyle = opts.dim ? '#454a54' : '#243454';
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.44;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(hx, hy - 0.55, 0.45, 0, Math.PI * 2);
  ctx.fillStyle = m.gleam;
  ctx.fill();

  drawRisingMotes(ctx, opts, '#7effd4', '#ffe994', 5, 9.5, 20);
  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   4. 克苏鲁（deity-eris · 不可名状 · 深渊巨翼 + 蠕动触须 + 旧印星芒）
   ========================================================================= */
/**
 * 克苏鲁真实 3D 刚体深渊蝠龙巨翼：
 * 4 片绷紧的内凹膜翼逐片张拉在刚体 肩→肘→腕→4 根细长翼指骨之间，
 * 上抬时腕部折肘收拢呈深紫黑暗面，下拍时指骨轰然张开并透出深渊碧绿背膜反光！
 */
function drawAbyssalWing(ctx: Ctx, pal: TeamClothPalette, m: GodsMat, side: -1 | 1, w: WingKinematics): void {
  const isLeft = side === -1;
  const ox = side * 2.8;
  const oy = -15.6;
  const rig = solveWing3D(ox, oy, side, w, {
    humerus: 9.2,
    forearm: 8.6,
    count: 4,
    primaryLen: 13.8,
    innerChord: 8.6,
    scale: 1.04,
  });
  const [sx, sy] = rig.shoulder;
  const [ex, ey] = rig.elbow;
  const [wx, wy] = rig.wrist;
  const [rbx, rby] = rig.rootBack;
  const [ebx, eby] = rig.elbowBack;
  const tips = rig.feathers.map((f) => f.tip);

  // 1. 绷紧的内凹蝠龙翼膜（由刚体肩-肘-腕与 4 根翼指张拉出 4 道尖锐弧扇）
  const grad = ctx.createLinearGradient(sx, sy, tips[0]![0], wy);
  const litBoost = rig.faceLit > 0.62;
  grad.addColorStop(0, litBoost ? (isLeft ? m.jadeMid : m.jadeShade) : m.obsidianMid);
  grad.addColorStop(0.52, isLeft ? '#1f4e56' : '#153640');
  grad.addColorStop(1, '#0d1d26');

  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(ex, ey);
  ctx.lineTo(wx, wy);
  ctx.lineTo(tips[0]![0], tips[0]![1]);
  for (let i = 0; i < tips.length - 1; i++) {
    const a = tips[i]!;
    const b = tips[i + 1]!;
    // 内凹弧弦（向腕关节微收），呈现绷紧皮革翼膜张力
    const cx = (a[0] + b[0]) * 0.5 + (wx - (a[0] + b[0]) * 0.5) * 0.28;
    const cy = (a[1] + b[1]) * 0.5 + (wy - (a[1] + b[1]) * 0.5) * 0.28;
    ctx.quadraticCurveTo(cx, cy, b[0], b[1]);
  }
  const lastTip = tips[tips.length - 1]!;
  ctx.quadraticCurveTo((lastTip[0] + ebx) * 0.5, (lastTip[1] + eby) * 0.5 - 1.2, ebx, eby);
  ctx.quadraticCurveTo((ebx + rbx) * 0.5, (eby + rby) * 0.5 - 1.4, rbx, rby);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.58;
  ctx.stroke();

  // 2. 3D 翻面明暗压层（上抬收折暗沉、下拍展膜透绿光）
  if (w.animated && rig.faceLit < 0.7) {
    ctx.save();
    ctx.globalAlpha = (0.7 - rig.faceLit) * 0.45;
    ctx.fillStyle = '#091118';
    ctx.fill();
    ctx.restore();
  }

  // 3. 刚体暗青骨架（粗壮肩→肘→腕主骨 + 4 根清晰放射翼指骨 + 腕部弯爪）
  const boneCol = isLeft ? m.jadeMid : m.jadeShade;
  strokeSeg(ctx, sx, sy, ex, ey, m.edge, 2.7);
  strokeSeg(ctx, sx, sy, ex, ey, boneCol, 1.85);
  strokeSeg(ctx, ex, ey, wx, wy, m.edge, 2.3);
  strokeSeg(ctx, ex, ey, wx, wy, boneCol, 1.55);
  for (let i = 0; i < tips.length; i++) {
    const t = tips[i]!;
    const root = i < 3 ? [wx, wy] : [ex * 0.5 + wx * 0.5, ey * 0.5 + wy * 0.5];
    strokeSeg(ctx, root[0]!, root[1]!, t[0], t[1], i === 0 ? (isLeft ? pal.lit : pal.mid) : i === 1 ? m.jadeLit : boneCol, i === 0 ? 1.05 : 0.8);
  }
  // 腕关节骨刺爪
  poly(
    ctx,
    [
      [wx - side * 0.5, wy + 0.4],
      [wx + side * 1.4, wy - 3.2],
      [wx + side * 1.8, wy + 0.8],
    ],
    m.clothLit,
    m.edge,
    0.42,
  );
}

function paintCthulhu(ctx: Ctx, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getGodsMat(opts.dim);
  const f = opts.pose?.joints?.front;
  const w = wingStroke(opts, 2.2, 0.22, 1.24);
  const cast = f ? f.strike * 0.42 - f.load * 0.28 : 0;
  const eldritchGlow = opts.dim ? '#9eb8a8' : '#78ff9c';
  const skinLit = opts.dim ? '#728580' : '#3d8f82';
  const skinMid = opts.dim ? '#556561' : '#26635e';
  const skinDark = opts.dim ? '#384340' : '#163842';

  ctx.save();
  ctx.scale(opts.facing, 1);
  const sy = opts.airborne ? 10.4 : 1.1;
  drawGroundShadow(ctx, 0.6, sy, 13.0 * w.shadowScale, 4.4 * w.shadowScale, opts.airborne ? 0.24 : 0.36);
  drawSacredGroundRing(ctx, opts, sy, 11.4, 3.8, '#4be3a8', '#8d68d8');

  ctx.save();
  ctx.translate(f ? (f.strike - f.load) * 2.2 : 0, hoverLift(opts, 0.9, 1.85) + w.lift);
  ctx.rotate(w.pitch * 0.72);

  // 撕裂深渊蝠龙巨翼（三段关节沉重下拍 + 碧绿深渊气浪）
  drawAbyssalWing(ctx, pal, m, 1, w);
  drawAbyssalWing(ctx, pal, m, -1, w);
  if (w.gust > 0.1) drawWingGust(ctx, 0, -10.8, 15.8, 3.4, w.gust, 'rgba(72, 224, 168, 0.72)');

  // 魁梧古神躯干 + 阵营深渊祭袍肩带
  poly(
    ctx,
    [
      [-5.6, -17.6],
      [5.4, -17.4],
      [6.2, -9.2],
      [3.8, -2.6],
      [-4.2, -2.6],
      [-6.4, -9.4],
    ],
    skinDark,
    m.edge,
    0.62,
  );
  poly(
    ctx,
    [
      [-5.0, -17.2],
      [4.2, -17.0],
      [4.4, -10.0],
      [-4.6, -10.2],
    ],
    skinMid,
  );
  poly(ctx, [[-4.8, -16.8], [0.8, -16.8], [0.2, -10.4], [-4.4, -10.6]], skinLit);
  // 阵营深渊披挂与黄金旧印
  poly(ctx, [[-5.6, -16.0], [5.4, -15.6], [4.2, -8.8], [0, -6.2], [-4.6, -8.8]], pal.mid, m.goldMid, 0.56);
  poly(ctx, [[-4.8, -15.6], [0, -15.6], [0, -6.6], [-4.2, -9.0]], pal.lit);
  drawGem(ctx, m, 0, -12.6, 1.85, eldritchGlow);

  // 强劲双爪（施法前伸）
  ctx.save();
  ctx.translate(4.6, -15.0);
  ctx.rotate(cast);
  ctx.translate(-4.6, 15.0);
  poly(ctx, [[3.8, -16.2], [6.4, -15.2], [9.4, -11.4], [7.2, -10.2], [4.4, -12.6]], skinLit, m.edge, 0.5);
  strokeSeg(ctx, 8.6, -11.0, 10.6, -9.6, m.clothLit, 0.85);
  strokeSeg(ctx, 8.0, -10.4, 9.6, -8.6, m.clothLit, 0.85);
  ctx.restore();
  poly(ctx, [[-5.2, -16.2], [-7.8, -14.8], [-9.4, -11.2], [-7.4, -10.2], [-4.6, -12.8]], skinMid, m.edge, 0.5);

  // 巍峨章鱼古神头颅 + 额前发光星芒旧印 + 六只邪绿细瞳
  const hx = 0;
  const hy = -20.6;
  poly(
    ctx,
    [
      [hx - 3.6, hy - 0.6],
      [hx - 3.4, hy - 4.0],
      [hx - 1.2, hy - 5.6],
      [hx + 1.4, hy - 5.6],
      [hx + 3.4, hy - 3.8],
      [hx + 3.6, hy - 0.4],
      [hx + 2.2, hy + 2.2],
      [hx - 2.2, hy + 2.2],
    ],
    skinMid,
    m.edge,
    0.58,
  );
  poly(
    ctx,
    [
      [hx - 3.0, hy - 1.0],
      [hx - 2.6, hy - 3.8],
      [hx - 0.8, hy - 5.1],
      [hx + 1.0, hy - 4.6],
      [hx - 0.2, hy - 1.6],
    ],
    skinLit,
  );
  // 额前悬浮旧印星芒
  magicGlow(ctx, opts, hx, hy - 2.6, 4.6, eldritchGlow, 0.48);
  poly(
    ctx,
    [
      [hx, hy - 5.2],
      [hx + 0.8, hy - 3.0],
      [hx + 2.6, hy - 2.6],
      [hx + 0.9, hy - 1.8],
      [hx, hy - 0.2],
      [hx - 0.9, hy - 1.8],
      [hx - 2.6, hy - 2.6],
      [hx - 0.8, hy - 3.0],
    ],
    m.goldLit,
    m.edge,
    0.38,
  );
  drawGem(ctx, m, hx, hy - 2.6, 0.95, '#d4483e');
  // 邪绿狭长双目
  for (const s of [-1, 1]) {
    poly(ctx, [[hx + s * 0.7, hy + 0.2], [hx + s * 2.7, hy - 0.8], [hx + s * 2.1, hy + 0.7]], m.obsidianDark);
    strokeSeg(ctx, hx + s * 1.1, hy + 0.2, hx + s * 2.3, hy - 0.3, eldritchGlow, 0.82);
  }

  // 6 条动态蠕动口须（随时间平滑摇曳）
  const ph = opts.idle ? opts.idle.wheel * 2.4 : 0;
  const tentacles: ReadonlyArray<[number, number, number, number, string]> = [
    [-2.4, -6.2, -7.8, -9.2, skinDark],
    [2.4, 6.0, 7.6, -9.4, skinDark],
    [-1.4, -3.6, -4.6, -6.6, skinMid],
    [1.5, 3.8, 4.8, -6.8, skinMid],
    [-0.4, -1.2, -1.6, -5.2, skinLit],
    [0.5, 1.4, 1.8, -5.4, skinLit],
  ];
  tentacles.forEach(([sx, vx, ex, ey, col], i) => {
    const sway = Math.sin(ph + i * 1.1) * 1.25;
    for (const [st, lw] of [[m.edge, 2.55], [col, 1.55]] as const) {
      ctx.beginPath();
      ctx.moveTo(hx + sx, hy + 1.6);
      ctx.bezierCurveTo(hx + vx + sway * 0.4, hy + 4.4, hx + vx * 0.75 + sway, ey - 2.2, hx + ex + sway, ey);
      ctx.strokeStyle = st;
      ctx.lineWidth = lw;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
  });

  drawRisingMotes(ctx, opts, '#7effb2', '#3eb8a8', 4, 9.6, 20);
  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   5. 奇美拉（deity-forge · 三相共生 · 雄狮主躯 + 盘角山羊背首 + 昂首毒蛇尾）
   ========================================================================= */
function paintChimera(ctx: Ctx, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getGodsMat(opts.dim);
  const f = opts.pose?.joints?.front;
  const q = quadrupedGait(opts, {
    style: 'wolf',
    hipX: [-7.2, -5.2, 4.8, 5.8],
    hipY: -6.2,
    groundY: [-0.4, 1.1],
    reach: 1.06,
  });
  const pounce = f ? f.strike * 2.4 - f.load * 1.6 : 0;
  const furLit = opts.dim ? '#c2b494' : '#f2c162';
  const furMid = opts.dim ? '#9c8f73' : '#c68334';
  const furDark = opts.dim ? '#6e6450' : '#7b4322';
  const maneLit = opts.dim ? '#967c68' : '#b85024';
  const maneDark = opts.dim ? '#645246' : '#632919';
  const snakeLit = opts.dim ? '#8aa38c' : '#6bb568';
  const snakeDark = opts.dim ? '#5a6d5c' : '#2f6b54';
  const goatLit = opts.dim ? '#d0cbc0' : '#f4ecd8';
  const goatMid = opts.dim ? '#aca69a' : '#d2c2a2';
  const fl = opts.idle ? Math.sin(opts.idle.wheel * 2.6) : 0;

  ctx.save();
  ctx.scale(opts.facing, 1);
  drawGroundShadow(ctx, 1.0 + q.surgeX * 0.4, 1.2, 12.6 * q.shadowScale, 4.4 * q.shadowScale, 0.35);
  drawSacredGroundRing(ctx, opts, 1.2, 11.8, 4.0, '#f5a846');

  const beginBody = () => {
    ctx.save();
    if (q.active) {
      ctx.translate(q.surgeX + pounce, q.bob);
      ctx.translate(0, -10);
      ctx.rotate(q.pitch);
      ctx.translate(0, 10);
    } else {
      ctx.translate(pounce, 0);
      breathe(ctx, opts.idle);
    }
  };

  // 1. 昂首吐信的翠绿毒蛇尾（随时间灵动摆动）
  beginBody();
  ctx.save();
  ctx.translate(-8.4, -9.6);
  ctx.rotate(fl * 0.1 + q.tailSwing * 0.8);
  ctx.translate(8.4, 9.6);
  poly(
    ctx,
    [
      [-7.6, -9.0],
      [-12.4, -10.8],
      [-14.8, -16.0],
      [-13.0, -21.2],
      [-10.8, -21.8],
      [-12.0, -15.8],
      [-10.2, -12.6],
      [-6.8, -11.2],
    ],
    snakeDark,
    m.edge,
    0.54,
  );
  poly(
    ctx,
    [
      [-13.4, -19.8],
      [-14.0, -23.4],
      [-11.2, -25.2],
      [-8.4, -23.6],
      [-9.8, -21.6],
      [-12.2, -21.6],
    ],
    snakeLit,
    m.edge,
    0.5,
  );
  strokeSeg(ctx, -12.6, -14.8, -12.2, -18.8, m.gleam, 0.55);
  ctx.beginPath();
  ctx.arc(-11.0, -23.3, 0.58, 0, Math.PI * 2);
  ctx.fillStyle = m.goldLit;
  ctx.fill();
  strokeSeg(ctx, -8.8, -23.8, -6.8, -24.4, '#e34836', 0.55);
  ctx.restore();
  ctx.restore();

  // 2. 远侧前后双狮足（奔袭四拍 / 稳健站姿）
  if (q.active) {
    drawQuadrupedLeg(ctx, q.legs[0], m.edge, furDark, m.clothLit, 2.35, 1.5);
    drawQuadrupedLeg(ctx, q.legs[2], m.edge, furDark, m.clothLit, 2.35, 1.5);
  } else {
    poly(ctx, [[-8.2, -6.8], [-5.8, -6.8], [-8.0, -0.6], [-9.8, -1.0]], furDark, m.edge, 0.52);
    poly(ctx, [[3.8, -6.8], [6.2, -6.8], [8.6, -1.2], [6.6, -0.8]], furDark, m.edge, 0.52);
  }

  // 3. 健硕雄狮躯干 + 阵营金边神圣战鞍披甲
  beginBody();
  poly(
    ctx,
    [
      [-9.8, -13.2],
      [-2.2, -14.4],
      [6.2, -13.8],
      [9.4, -10.4],
      [7.6, -5.8],
      [-8.0, -5.8],
      [-10.4, -9.2],
    ],
    furMid,
    m.edge,
    0.6,
  );
  poly(
    ctx,
    [
      [-9.2, -12.8],
      [-1.8, -13.8],
      [5.4, -13.2],
      [4.2, -9.6],
      [-8.8, -9.8],
    ],
    furLit,
  );
  // 阵营锦缎鞍甲
  poly(ctx, [[-5.0, -14.2], [3.2, -13.6], [2.4, -6.4], [-0.4, -4.6], [-5.0, -7.0]], pal.mid, m.goldLit, 0.58);
  poly(ctx, [[-4.6, -13.8], [-0.4, -13.6], [-0.4, -5.2], [-4.6, -7.2]], pal.lit);
  drawGem(ctx, m, -1.6, -9.6, 1.55, m.goldLit);
  ctx.restore();

  // 4. 近侧健壮狮腿与利爪
  if (q.active) {
    drawQuadrupedLeg(ctx, q.legs[1], m.edge, furLit, m.clothLit, 2.45, 1.58);
    drawQuadrupedLeg(ctx, q.legs[3], m.edge, furLit, m.clothLit, 2.45, 1.58);
  } else {
    poly(ctx, [[-6.8, -6.2], [-4.4, -6.2], [-5.2, 0.8], [-7.4, 0.8]], furMid, m.edge, 0.52);
    poly(ctx, [[5.0, -6.4], [7.4, -6.4], [9.2, -2.0], [10.8, 0.8], [8.2, 1.0], [6.4, -2.6]], furLit, m.edge, 0.54);
  }

  // 5. 背脊盘角山羊首 + 雄伟炽鬃狮首
  beginBody();
  // 山羊首（与背脊实心咬合）
  poly(ctx, [[-5.2, -13.6], [-4.6, -20.8], [-1.0, -20.2], [1.0, -13.2]], goatMid, m.edge, 0.5);
  poly(
    ctx,
    [
      [-6.8, -22.2],
      [-3.4, -22.4],
      [-2.0, -19.6],
      [-3.8, -16.8],
      [-6.2, -16.8],
      [-7.2, -15.0],
      [-7.4, -18.0],
      [-9.2, -18.6],
      [-7.8, -20.4],
    ],
    goatLit,
    m.edge,
    0.48,
  );
  // 双盘角
  poly(ctx, [[-4.8, -21.8], [-6.6, -25.4], [-4.4, -27.8], [-2.8, -24.4], [-3.2, -22.0]], m.goldMid, m.edge, 0.44);
  ctx.beginPath();
  ctx.arc(-5.8, -20.2, 0.55, 0, Math.PI * 2);
  ctx.fillStyle = m.obsidianDark;
  ctx.fill();

  // 雄狮厚重火鬃与威严狮首
  ctx.save();
  ctx.translate(7.4, -13.4);
  ctx.rotate(q.neckPitch + (f ? f.strike * 0.14 - f.load * 0.12 : 0));
  ctx.translate(-7.4, 13.4);
  poly(
    ctx,
    [
      [1.8, -8.2],
      [1.8, -13.2],
      [0.8, -16.6],
      [3.4, -20.6],
      [6.4, -22.4],
      [9.8, -21.4],
      [12.4, -18.4],
      [11.8, -13.0],
      [9.4, -8.4],
      [5.4, -6.8],
    ],
    maneDark,
    m.edge,
    0.58,
  );
  poly(
    ctx,
    [
      [2.6, -11.0],
      [2.2, -16.2],
      [4.6, -19.8],
      [8.2, -19.2],
      [9.4, -12.6],
      [6.0, -9.2],
    ],
    maneLit,
  );
  poly(
    ctx,
    [
      [4.4, -16.2],
      [6.6, -18.8],
      [10.6, -18.2],
      [12.2, -15.0],
      [13.4, -13.8],
      [11.8, -11.6],
      [8.2, -11.0],
      [5.2, -13.4],
    ],
    furLit,
    m.edge,
    0.52,
  );
  poly(ctx, [[7.0, -13.8], [10.4, -14.4], [12.8, -13.4], [11.6, -11.4], [8.4, -11.4]], m.gleam);
  poly(ctx, [[9.6, -14.4], [11.6, -14.0], [10.8, -12.8]], m.obsidianDark);
  strokeSeg(ctx, 6.4, -16.4, 8.2, -15.8, m.edge, 0.85);
  strokeSeg(ctx, 10.0, -15.6, 11.2, -16.0, m.edge, 0.78);
  if (f && f.strike > 0.1) magicGlow(ctx, opts, 13.4, -13.2, 5.2, '#ff9832', 0.65);
  ctx.restore();
  ctx.restore();

  drawRisingMotes(ctx, opts, '#ffcf6e', '#ff8234', 3, 9.0, 16);
  ctx.restore();
}

/* =========================================================================
   6. 奈芙蒂斯（deity-nephthys · 覆翼 · 埃及鎏金翠羽神翼 + 圣屋王冠 + 安卡权杖）
   ========================================================================= */
function paintNephthys(ctx: Ctx, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getGodsMat(opts.dim);
  const f = opts.pose?.joints?.front;
  const w = wingStroke(opts, 2.7, 0.25, 1.08);
  const cast = f ? f.strike * 0.45 - f.load * 0.3 : 0;
  const lapis = opts.dim ? '#4e5d68' : '#1b476b';

  ctx.save();
  ctx.scale(opts.facing, 1);
  const sy = opts.airborne ? 10.2 : 1.0;
  drawGroundShadow(ctx, 0.6, sy, 11.6 * w.shadowScale, 3.8 * w.shadowScale, opts.airborne ? 0.22 : 0.34);
  drawSacredGroundRing(ctx, opts, sy, 10.8, 3.6, '#52d6b6', '#f7d574');

  ctx.save();
  ctx.translate(f ? (f.strike - f.load) * 2.2 : 0, hoverLift(opts, 0.9, 2.0) + w.lift);
  ctx.rotate(w.pitch * 0.65);

  // 埃及鎏金翠羽大翼（三段关节舒展 + 碧金圣光气浪）
  drawFeatheredWing(ctx, m, 1, w, m.goldLit, m.jadeLit, lapis, m.goldLit, m.goldMid, m.gleam, 1.04);
  drawFeatheredWing(ctx, m, -1, w, m.goldLit, m.jadeLit, lapis, m.goldLit, m.goldMid, m.gleam, 1.04);
  if (w.gust > 0.1) drawWingGust(ctx, 0, -11.0, 14.8, 3.2, w.gust, 'rgba(98, 224, 192, 0.78)');

  // 飘垂亚麻百褶长裙 + 阵营金纹腰带
  poly(ctx, [[-3.6, -17.6], [3.6, -17.4], [5.0, -1.6], [0, -0.8], [-5.0, -1.6]], m.clothLit, m.goldMid, 0.54);
  poly(ctx, [[0, -17.4], [3.6, -17.4], [4.8, -1.6], [0, -1.0]], m.clothMid);
  poly(ctx, [[-2.4, -13.2], [2.4, -13.2], [3.0, -1.8], [-3.0, -1.8]], pal.mid, m.goldLit, 0.52);
  poly(ctx, [[-2.2, -13.0], [0, -13.0], [0, -2.0], [-2.6, -2.0]], pal.lit);

  // 埃及乌塞赫宽金翡翠颈饰领
  poly(ctx, [[-4.8, -18.0], [4.8, -18.0], [3.6, -13.8], [0, -12.6], [-3.6, -13.8]], m.goldLit, m.edge, 0.48);
  strokeSeg(ctx, -3.4, -15.6, 3.4, -15.6, m.jadeLit, 1.15);
  strokeSeg(ctx, -2.6, -14.2, 2.6, -14.2, lapis, 0.95);

  // 实心脖颈 + 乌发垂肩 + 奈芙蒂斯屋篮神冠
  const hx = 0;
  const hy = -20.2;
  poly(ctx, [[hx - 3.0, hy - 1.6], [hx + 3.0, hy - 1.6], [hx + 3.4, hy + 4.4], [hx - 3.4, hy + 4.4]], m.hairDark, m.edge, 0.46);
  drawGodFaceNeck(ctx, m, hx, hy, m.skinBronzeLit, m.skinBronzeShade);
  // 圣冠底座 + 翡翠圣屋 + 鎏金圣篮
  poly(ctx, [[hx - 2.6, hy - 1.4], [hx + 2.6, hy - 1.4], [hx + 2.2, hy - 2.8], [hx - 2.2, hy - 2.8]], m.goldLit, m.edge, 0.46);
  poly(ctx, [[hx - 1.6, hy - 2.8], [hx + 1.6, hy - 2.8], [hx + 1.6, hy - 5.6], [hx - 1.6, hy - 5.6]], m.jadeLit, m.goldLit, 0.46);
  poly(ctx, [[hx - 1.4, hy - 5.6], [hx - 3.0, hy - 7.4], [hx + 3.0, hy - 7.4], [hx + 1.4, hy - 5.6]], m.goldLit, m.edge, 0.46);
  drawGem(ctx, m, hx, hy - 2.1, 0.95, '#c4423b');

  // 左手持黄金安卡生命之符
  poly(ctx, [[-4.8, -16.8], [-3.2, -16.6], [-6.2, -12.8], [-7.4, -13.8]], m.skinBronzeLit, m.edge, 0.44);
  magicGlow(ctx, opts, -6.8, -12.2, 4.2, '#ffea8e', 0.45);
  strokeSeg(ctx, -6.8, -12.6, -6.8, -6.4, m.goldLit, 1.25);
  strokeSeg(ctx, -8.8, -10.2, -4.8, -10.2, m.goldLit, 1.2);
  ctx.beginPath();
  ctx.ellipse(-6.8, -13.8, 1.45, 1.9, 0, 0, Math.PI * 2);
  ctx.strokeStyle = m.goldLit;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  // 右臂持瓦斯权杖（施法前举）
  ctx.save();
  ctx.translate(3.6, -16.4);
  ctx.rotate(cast);
  ctx.translate(-3.6, 16.4);
  poly(ctx, [[3.2, -16.8], [4.8, -16.4], [6.8, -13.0], [5.4, -12.0]], m.skinBronzeShade, m.edge, 0.44);
  strokeSeg(ctx, 6.4, -2.0, 7.6, -22.2, m.edge, 1.9);
  strokeSeg(ctx, 6.4, -2.0, 7.6, -22.2, m.goldLit, 1.05);
  poly(ctx, [[6.4, -22.0], [9.4, -23.6], [8.6, -21.2], [7.2, -20.8]], m.jadeLit, m.goldLit, 0.44);
  magicGlow(ctx, opts, 8.2, -22.6, 4.2, '#62f2c8', 0.48);
  ctx.restore();

  drawRisingMotes(ctx, opts, '#fff2b2', '#64e8c4', 4, 9.0, 19);
  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   7. 后土（deity-houtu · 山川 · 华夏地母帝袍 + 玉冕凤冠 + 悬浮山川玉轮 + 玉圭）
   ========================================================================= */
function paintHoutu(ctx: Ctx, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getGodsMat(opts.dim);
  const f = opts.pose?.joints?.front;
  const cast = f ? f.strike * 0.45 - f.load * 0.28 : 0;
  const fl = opts.idle?.wind ?? 0;
  const robeLit = opts.dim ? '#9eb08c' : '#96c96c';
  const robeMid = opts.dim ? '#6e826c' : '#3d855c';
  const robeDark = opts.dim ? '#485950' : '#214d46';

  ctx.save();
  ctx.scale(opts.facing, 1);
  const sy = opts.airborne ? 10.2 : 1.0;
  drawGroundShadow(ctx, 0.5, sy, 10.8, 3.6, opts.airborne ? 0.22 : 0.34);
  drawSacredGroundRing(ctx, opts, sy, 10.6, 3.5, '#7de08e', '#f0cf70');

  ctx.save();
  ctx.translate(0, hoverLift(opts, 0.85, 1.85));

  // 背后青玉山川轮光（内绘青绿远山剪影）
  magicGlow(ctx, opts, 0, -18.2, 10.6, '#7be09c', 0.32);
  ctx.beginPath();
  ctx.arc(0, -18.2, 8.6, 0, Math.PI * 2);
  ctx.fillStyle = opts.dim ? 'rgba(130, 152, 134, 0.28)' : 'rgba(122, 206, 144, 0.30)';
  ctx.fill();
  ctx.strokeStyle = m.goldLit;
  ctx.lineWidth = 1.0;
  ctx.stroke();
  poly(ctx, [[-6.2, -14.6], [-2.6, -20.2], [0.4, -17.2], [3.2, -21.0], [6.2, -14.6]], robeMid, m.goldMid, 0.4);

  // 飘逸彩绸飘带（受风轻扬）
  ctx.beginPath();
  ctx.moveTo(-4.8, -16.8);
  ctx.quadraticCurveTo(-11.4 + fl * 1.1, -18.6, -12.6 + fl * 1.6, -8.4);
  ctx.quadraticCurveTo(-9.8 + fl * 1.0, -3.2, -5.8, -4.6);
  ctx.strokeStyle = pal.lit;
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // 宽袖交领华夏地母大袍
  poly(
    ctx,
    [
      [-4.6, -18.0],
      [4.4, -17.8],
      [6.6, -1.6],
      [2.6, -0.8],
      [-2.8, -0.8],
      [-6.8, -1.8],
    ],
    robeDark,
    m.goldMid,
    0.56,
  );
  poly(ctx, [[-4.2, -17.8], [0.6, -17.6], [0.2, -1.0], [-6.2, -2.0]], robeMid);
  poly(ctx, [[-2.0, -17.6], [2.2, -17.6], [2.8, -1.2], [-2.6, -1.2]], pal.mid, m.goldLit, 0.52);
  poly(ctx, [[-1.8, -17.4], [0, -17.4], [0, -1.4], [-2.3, -1.4]], pal.lit);
  // 广袖
  poly(ctx, [[-4.8, -17.4], [-8.6, -12.6], [-7.4, -7.2], [-4.2, -11.0]], robeLit, m.goldLit, 0.48);

  // 实心脖颈 + 端庄华贵玉冕凤冠
  const hx = 0;
  const hy = -20.4;
  poly(ctx, [[hx - 2.6, hy - 1.6], [hx + 2.6, hy - 1.6], [hx + 3.0, hy + 4.0], [hx - 3.0, hy + 4.0]], m.hairDark, m.edgeSoft, 0.42);
  drawGodFaceNeck(ctx, m, hx, hy, m.skinFairLit, m.skinFairShade);
  // 玉冕冠板 + 垂旒珠串
  poly(ctx, [[hx - 2.4, hy - 1.6], [hx - 3.2, hy - 4.4], [hx, hy - 5.8], [hx + 3.2, hy - 4.4], [hx + 2.4, hy - 1.6]], m.goldLit, m.edge, 0.48);
  strokeSeg(ctx, hx - 4.6, hy - 4.6, hx + 4.6, hy - 4.6, m.goldLit, 1.35);
  drawGem(ctx, m, hx, hy - 3.2, 1.2, m.jadeLit);
  for (const dx of [-3.6, 3.6]) {
    strokeSeg(ctx, hx + dx, hy - 4.4, hx + dx, hy - 1.8, m.gleam, 0.55);
  }

  // 右手持青玉山川权杖（施法扬起）
  ctx.save();
  ctx.translate(3.8, -16.2);
  ctx.rotate(cast);
  ctx.translate(-3.8, 16.2);
  poly(ctx, [[3.4, -17.2], [7.8, -13.0], [6.6, -8.2], [3.6, -11.2]], robeMid, m.goldLit, 0.48);
  strokeSeg(ctx, 7.2, -1.6, 8.6, -20.8, m.edge, 2.0);
  strokeSeg(ctx, 7.2, -1.6, 8.6, -20.8, m.bronzeLit, 1.05);
  poly(ctx, [[8.2, -18.8], [5.4, -19.8], [5.2, -22.2], [7.4, -21.2]], robeLit, m.edge, 0.42);
  poly(ctx, [[8.8, -18.8], [11.6, -20.2], [11.2, -22.8], [8.8, -21.2]], m.jadeMid, m.edge, 0.42);
  magicGlow(ctx, opts, 8.6, -22.8, 4.8, '#62f2b4', 0.5);
  drawGem(ctx, m, 8.6, -22.8, 2.1, m.jadeLit);
  ctx.restore();

  drawRisingMotes(ctx, opts, '#a4f59a', '#ffe68e', 4, 9.2, 18);
  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   8. 巫毒僵尸（deity-anubis · 归魂 · 巫毒裹头灵帽 + 裂袍骨串 + 幽绿魂火提灯）
   ========================================================================= */
function paintZonbi(ctx: Ctx, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getGodsMat(opts.dim);
  const f = opts.pose?.joints?.front;
  const swing = f ? f.strike * 0.52 - f.load * 0.3 : 0;
  const fl = opts.idle?.wind ?? 0;
  const coatLit = opts.dim ? '#7e6c78' : '#7b4368';
  const coatDark = opts.dim ? '#48404a' : '#31233e';
  const soulGlow = opts.dim ? '#8eb8a6' : '#52ffbe';

  ctx.save();
  ctx.scale(opts.facing, 1);
  const sy = opts.airborne ? 10.2 : 1.0;
  drawGroundShadow(ctx, 0.6, sy, 10.4, 3.5, opts.airborne ? 0.22 : 0.34);
  drawSacredGroundRing(ctx, opts, sy, 10.2, 3.4, '#4be8b0', '#9668c2');

  ctx.save();
  ctx.translate(0, hoverLift(opts, 0.95, 2.3));

  // 破损飘摆的紫黑巫毒大衣下摆
  poly(
    ctx,
    [
      [-4.2, -17.6],
      [4.0, -17.4],
      [6.2 + fl * 0.5, -2.0],
      [3.4, -3.6],
      [1.2, -1.2],
      [-1.4, -3.4],
      [-4.2, -1.4],
      [-6.2 + fl * 0.8, -3.0],
    ],
    coatDark,
    m.edge,
    0.56,
  );
  poly(ctx, [[-3.8, -17.2], [1.4, -17.2], [1.0, -3.4], [-4.6, -2.8]], coatLit);
  // 阵营碎围巾 + 骨珠项链
  poly(ctx, [[-4.4, -17.2], [4.2, -17.0], [3.0, -13.4], [-1.2, -12.6], [-5.2, -14.2]], pal.mid, m.edge, 0.5);
  poly(ctx, [[-4.2, -16.8], [-1.2, -16.6], [-2.2, -13.2], [-4.8, -14.2]], pal.lit);
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath();
    ctx.arc(i * 1.4, -13.8 + Math.abs(i) * 0.35, 0.65, 0, Math.PI * 2);
    ctx.fillStyle = i % 2 === 0 ? m.clothLit : '#99483e';
    ctx.fill();
    ctx.strokeStyle = m.edge;
    ctx.lineWidth = 0.38;
    ctx.stroke();
  }

  // 实心脖颈 + 灰绿缝线灵面 + 幽绿双瞳 + 巫毒裹头灵帽与垂尾
  const hx = 0;
  const hy = -20.2;
  drawGodFaceNeck(ctx, m, hx, hy, m.skinAshLit, m.skinAshShade);
  // 发光青绿魂瞳与微缝唇线
  for (const dx of [-0.75, 0.85]) {
    ctx.beginPath();
    ctx.arc(hx + dx, hy - 0.3, 0.55, 0, Math.PI * 2);
    ctx.fillStyle = m.obsidianDark;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(hx + dx, hy - 0.3, 0.32, 0, Math.PI * 2);
    ctx.fillStyle = soulGlow;
    ctx.fill();
  }
  strokeSeg(ctx, hx - 0.8, hy + 1.0, hx + 0.9, hy + 1.0, m.obsidianDark, 0.48);
  // 裹头长巾
  poly(ctx, [[hx - 2.6, hy - 1.4], [hx - 5.6, hy + 1.2 + fl * 0.5], [hx - 4.2, hy + 4.4], [hx - 1.8, hy + 0.4]], coatDark, m.edge, 0.44);
  poly(ctx, [[hx - 2.6, hy - 1.0], [hx - 2.8, hy - 3.6], [hx - 0.4, hy - 5.2], [hx + 2.4, hy - 4.2], [hx + 2.8, hy - 1.2]], coatLit, m.edge, 0.5);
  poly(ctx, [[hx - 2.6, hy - 2.2], [hx + 2.6, hy - 3.2], [hx + 2.8, hy - 1.4], [hx - 2.4, hy - 1.0]], m.clothMid, m.edgeSoft, 0.4);
  drawGem(ctx, m, hx - 1.0, hy - 2.2, 1.15, m.jadeLit);

  // 左臂微垂
  poly(ctx, [[-4.8, -16.4], [-3.2, -16.0], [-5.2, -11.4], [-6.6, -12.2]], coatDark, m.edge, 0.46);

  // 右臂提幽绿魂火铜灯杖（施法前摆，灯内鬼火摇曳！）
  ctx.save();
  ctx.translate(3.8, -15.8);
  ctx.rotate(swing);
  ctx.translate(-3.8, 15.8);
  poly(ctx, [[3.2, -16.4], [4.8, -16.0], [7.0, -12.6], [5.4, -11.6]], coatLit, m.edge, 0.46);
  strokeSeg(ctx, 6.2, -12.2, 9.8, -15.4, m.bronzeMid, 1.15);
  magicGlow(ctx, opts, 9.8, -10.8, 5.6, soulGlow, 0.55);
  poly(
    ctx,
    [
      [8.2, -14.2],
      [11.4, -14.2],
      [12.2, -11.6],
      [11.2, -8.2],
      [8.4, -8.2],
      [7.4, -11.6],
    ],
    m.jadeShade,
    m.goldLit,
    0.52,
  );
  ctx.beginPath();
  ctx.ellipse(9.8, -11.0, 1.65, 2.1, 0, 0, Math.PI * 2);
  ctx.fillStyle = soulGlow;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(9.8, -11.2, 0.85, 1.2, 0, 0, Math.PI * 2);
  ctx.fillStyle = m.gleam;
  ctx.fill();
  ctx.restore();

  drawRisingMotes(ctx, opts, '#78ffd0', '#c290ff', 4, 8.8, 19);
  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   9. 特斯卡特利波卡（deity-mirror · 烟镜 · 羽扇华冠 + 美洲豹战甲 + 黑曜烟镜）
   ========================================================================= */
function paintMirror(ctx: Ctx, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getGodsMat(opts.dim);
  const smokeRise = opts.idle ? Math.sin(opts.idle.wheel * 2.2) * 0.9 : 0;
  const tealMid = opts.dim ? '#5a6b70' : '#2a6978';

  ctx.save();
  ctx.scale(opts.facing, 1);
  const sy = opts.airborne ? 10.2 : 1.0;
  drawGroundShadow(ctx, 0.6, sy, 11.2, 3.8, opts.airborne ? 0.22 : 0.35);
  drawSacredGroundRing(ctx, opts, sy, 10.8, 3.6, '#d9b052', '#52b8a8');

  ctx.save();
  ctx.translate(0, hoverLift(opts, 0.85, 1.9));

  // 宏伟美洲绿咬鹃黄金羽扇大冠（背部放射 9 羽，高辨识剪影）
  for (let i = -4; i <= 4; i++) {
    ctx.save();
    ctx.translate(0, -19.6);
    ctx.rotate(i * 0.25);
    poly(
      ctx,
      [
        [-1.1, -2.6],
        [-1.5, -8.8],
        [0, -10.8],
        [1.5, -8.8],
        [1.1, -2.6],
      ],
      i % 2 === 0 ? m.jadeLit : tealMid,
      m.edge,
      0.44,
    );
    strokeSeg(ctx, 0, -4.4, 0, -9.0, m.goldLit, 0.55);
    ctx.restore();
  }

  // 黑曜金边美洲豹祭司战裙与阵营披肩
  poly(ctx, [[-4.4, -17.6], [4.2, -17.4], [5.8, -1.8], [-5.8, -1.8]], m.obsidianMid, m.goldMid, 0.56);
  poly(ctx, [[-3.8, -17.2], [0.8, -17.2], [0.6, -2.0], [-5.0, -2.0]], tealMid);
  poly(ctx, [[-2.4, -14.8], [2.4, -14.8], [3.2, -2.0], [-3.2, -2.0]], pal.mid, m.goldLit, 0.54);
  poly(ctx, [[-2.0, -14.4], [0, -14.4], [0, -2.2], [-2.6, -2.2]], pal.lit);
  // 黄金美洲豹纹护胸
  poly(ctx, [[-4.6, -18.0], [4.6, -17.8], [3.8, -13.6], [-3.8, -13.8]], m.goldMid, m.edge, 0.5);
  drawGem(ctx, m, 0, -15.8, 1.35, m.jadeLit);

  // 实心脖颈 + 古铜战纹面庞 + 黄金翡翠额带
  const hx = 0;
  const hy = -20.2;
  drawGodFaceNeck(ctx, m, hx, hy, m.skinBronzeLit, m.skinBronzeShade);
  strokeSeg(ctx, hx - 1.5, hy - 0.3, hx + 1.5, hy - 0.3, m.obsidianDark, 0.85);
  strokeSeg(ctx, hx - 1.2, hy + 0.7, hx + 1.2, hy + 0.7, m.goldLit, 0.52);
  poly(ctx, [[hx - 2.6, hy - 1.3], [hx + 2.6, hy - 1.3], [hx + 2.4, hy - 2.8], [hx - 2.4, hy - 2.8]], m.goldLit, m.edge, 0.46);
  drawGem(ctx, m, hx, hy - 2.1, 1.0, m.jadeLit);

  // 左手持黑曜石战杖
  poly(ctx, [[-4.8, -16.6], [-3.2, -16.2], [-6.2, -12.6], [-7.4, -13.6]], m.skinBronzeLit, m.edge, 0.44);
  strokeSeg(ctx, -6.8, -4.0, -7.8, -19.2, m.bronzeShade, 1.45);
  poly(ctx, [[-8.6, -17.6], [-7.0, -17.6], [-7.0, -21.2], [-8.6, -21.2]], m.obsidianDark, m.goldLit, 0.42);

  // 右侧高举大型鎏金黑曜烟镜（镜面浮起紫金烟雾）
  poly(ctx, [[3.2, -16.4], [4.8, -16.0], [6.4, -12.6], [5.0, -11.6]], m.skinBronzeShade, m.edge, 0.44);
  magicGlow(ctx, opts, 6.2, -11.4, 6.2, '#b092e8', 0.38);
  ctx.beginPath();
  ctx.arc(6.2, -11.4, 4.9, 0, Math.PI * 2);
  ctx.fillStyle = m.goldLit;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.56;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(6.2, -11.4, 3.8, 0, Math.PI * 2);
  ctx.fillStyle = m.obsidianDark;
  ctx.fill();
  poly(ctx, [[3.6, -11.2], [5.8, -14.2], [8.2, -13.6], [4.6, -9.6]], m.obsidianLit);
  // 袅袅镜烟
  if (!opts.dim) {
    ctx.save();
    ctx.globalAlpha = 0.65;
    strokeSeg(ctx, 8.2, -14.8, 10.8, -17.4 + smokeRise, '#c8bed8', 1.35);
    strokeSeg(ctx, 10.8, -17.4 + smokeRise, 9.6, -20.2 + smokeRise, '#e4d6a8', 1.0);
    ctx.restore();
  }

  drawRisingMotes(ctx, opts, '#e6cc7a', '#98d8ce', 4, 9.0, 19);
  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   10. 普罗塞庇娜（deity-proserpina · 冥府收割 · 石榴花冠 + 绯红长裙 + 冥界月镰）
   ========================================================================= */
function paintProserpina(ctx: Ctx, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getGodsMat(opts.dim);
  const f = opts.pose?.joints?.front;
  const reap = f ? f.strike * 1.15 - f.load * 0.56 : 0;
  const roseLit = opts.dim ? '#b58d94' : '#ef5e78';
  const roseMid = opts.dim ? '#835e66' : '#8d2444';
  const roseDark = opts.dim ? '#4e3c45' : '#3a1a38';

  ctx.save();
  ctx.scale(opts.facing, 1);
  const sy = opts.airborne ? 10.2 : 1.0;
  drawGroundShadow(ctx, 0.6, sy, 10.8, 3.6, opts.airborne ? 0.22 : 0.34);
  drawSacredGroundRing(ctx, opts, sy, 10.6, 3.5, '#eb5c7e', '#b56ae8');

  ctx.save();
  ctx.translate(f ? (f.strike - f.load) * 2.2 : 0, hoverLift(opts, 0.9, 1.95));

  // 绯红暗紫冥后长曳礼裙
  poly(
    ctx,
    [
      [-4.0, -17.6],
      [3.8, -17.4],
      [6.4, -1.6],
      [0.2, -0.8],
      [-6.4, -1.8],
    ],
    roseDark,
    m.edge,
    0.56,
  );
  poly(ctx, [[-3.6, -17.4], [1.4, -17.2], [1.8, -1.2], [-5.4, -2.0]], roseMid);
  poly(ctx, [[-2.0, -17.0], [2.0, -17.0], [2.6, -1.4], [-2.6, -1.4]], pal.mid, m.goldLit, 0.5);
  poly(ctx, [[-1.8, -16.8], [0, -16.8], [0, -1.6], [-2.2, -1.6]], pal.lit);
  // 高领暗金冥后披肩
  poly(ctx, [[-5.6, -19.2], [-2.0, -17.0], [2.0, -17.0], [5.4, -19.0], [4.6, -14.2], [-4.8, -14.2]], roseDark, m.goldLit, 0.5);

  // 实心脖颈 + 苍白冷艳面庞 + 绯红石榴花冠
  const hx = 0;
  const hy = -20.2;
  poly(ctx, [[hx - 2.8, hy - 1.6], [hx + 2.8, hy - 1.6], [hx + 3.4, hy + 4.8], [hx - 3.4, hy + 4.8]], m.hairDark, m.edgeSoft, 0.42);
  drawGodFaceNeck(ctx, m, hx, hy, m.skinFairLit, m.skinFairShade);
  for (let i = -2; i <= 2; i++) {
    const fx = hx + i * 1.45;
    const fy = hy - 2.5 + Math.abs(i) * 0.38;
    poly(ctx, [[fx - 0.8, fy], [fx, fy - 1.6], [fx + 0.8, fy]], opts.dim ? '#7a8a70' : '#79a85a', m.edgeSoft, 0.34);
    ctx.beginPath();
    ctx.arc(fx, fy - 0.3, 0.95, 0, Math.PI * 2);
    ctx.fillStyle = roseLit;
    ctx.fill();
    ctx.strokeStyle = m.edge;
    ctx.lineWidth = 0.38;
    ctx.stroke();
  }

  // 左手托炽红石榴魔球
  poly(ctx, [[-4.4, -16.4], [-2.8, -16.2], [-5.2, -12.8], [-6.4, -13.6]], m.skinFairLit, m.edge, 0.44);
  magicGlow(ctx, opts, -6.2, -11.4, 4.4, '#ff5478', 0.48);
  ctx.beginPath();
  ctx.arc(-6.2, -11.4, 2.2, 0, Math.PI * 2);
  ctx.fillStyle = roseMid;
  ctx.fill();
  ctx.strokeStyle = m.goldLit;
  ctx.lineWidth = 0.52;
  ctx.stroke();
  drawGem(ctx, m, -6.2, -13.6, 0.95, m.goldLit);

  // 右臂挥动巨型冥府新月银镰（随攻击大幅收割挥斩！）
  ctx.save();
  ctx.translate(3.8, -15.8);
  ctx.rotate(reap);
  ctx.translate(-3.8, 15.8);
  poly(ctx, [[3.0, -16.6], [4.6, -16.2], [7.0, -12.8], [5.6, -11.8]], m.skinFairShade, m.edge, 0.44);
  strokeSeg(ctx, 5.4, -0.8, 10.2, -23.6, m.edge, 2.0);
  strokeSeg(ctx, 5.4, -0.8, 10.2, -23.6, m.bronzeLit, 1.05);
  // 锋锐银月镰刃
  magicGlow(ctx, opts, 13.4, -19.8, 5.0, '#ff688c', 0.42);
  poly(
    ctx,
    [
      [9.4, -23.6],
      [14.2, -21.8],
      [16.4, -17.6],
      [14.8, -14.2],
      [13.4, -18.2],
      [10.2, -21.2],
    ],
    m.silverLit,
    m.edge,
    0.52,
  );
  strokeSeg(ctx, 11.2, -22.2, 15.4, -17.2, m.gleam, 0.72);
  ctx.restore();

  drawRisingMotes(ctx, opts, '#ff8aa4', '#d28eff', 4, 9.0, 19);
  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   11. 黄泉丑女（deity-yomi · 黄泉追兵 · 墨紫狂发 + 象牙鬼角 + 幽魂利爪 + 鬼火）
   ========================================================================= */
function paintYomi(ctx: Ctx, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getGodsMat(opts.dim);
  const f = opts.pose?.joints?.front;
  const lunge = f ? f.strike * 4.2 - f.load * 2.0 : 0;
  const clawSwing = f ? f.strike * 0.95 - f.load * 0.45 : 0;
  const fl = opts.idle?.wind ?? 0;
  const hairLit = opts.dim ? '#787285' : '#654988';
  const hairDark = opts.dim ? '#44404d' : '#281d3d';
  const wispGlow = opts.dim ? '#96b4ba' : '#8cf0ff';

  ctx.save();
  ctx.scale(opts.facing, 1);
  const sy = opts.airborne ? 10.2 : 1.0;
  drawGroundShadow(ctx, 0.6 + lunge * 0.35, sy, 10.6, 3.6, opts.airborne ? 0.22 : 0.34);
  drawSacredGroundRing(ctx, opts, sy, 10.2, 3.4, '#a274e8', '#78e6ff');

  ctx.save();
  ctx.translate(lunge, hoverLift(opts, 1.0, 2.5));
  ctx.rotate(f ? f.strike * 0.14 - f.load * 0.08 : 0.04);

  // 背后狂舞如潮的墨紫长发（强视觉张力！）
  poly(
    ctx,
    [
      [-1.8, -22.2],
      [-7.6 + fl * 0.8, -20.0],
      [-12.6 + fl * 1.4, -15.0],
      [-9.2 + fl * 0.9, -12.8],
      [-13.4 + fl * 1.5, -7.2],
      [-7.2 + fl * 0.8, -7.6],
      [-9.0 + fl * 1.0, -2.6],
      [-2.0, -7.8],
    ],
    hairDark,
    m.edge,
    0.54,
  );
  strokeSeg(ctx, -4.6, -17.4, -10.4 + fl, -14.8, hairLit, 0.95);
  strokeSeg(ctx, -4.4, -13.6, -10.6 + fl, -8.8, hairLit, 0.85);

  // 破损和风暗紫狩衣与阵营宽腰带（Obi）
  poly(ctx, [[-4.0, -17.2], [3.8, -17.0], [5.8, -2.2], [2.4, -3.6], [0, -1.4], [-3.0, -3.4], [-5.8, -2.0]], hairDark, m.edge, 0.54);
  poly(ctx, [[-3.4, -16.8], [2.4, -16.6], [2.8, -4.0], [-4.2, -3.4]], hairLit);
  poly(ctx, [[-3.6, -12.4], [3.6, -12.2], [3.8, -8.8], [-3.8, -9.0]], pal.mid, m.goldLit, 0.52);
  poly(ctx, [[-3.2, -12.0], [0.2, -12.0], [0.2, -9.2], [-3.4, -9.2]], pal.lit);

  // 实心脖颈 + 苍白诡艳鬼女面庞 + 双象牙弯鬼角
  const hx = 0.6;
  const hy = -19.8;
  drawGodFaceNeck(ctx, m, hx, hy, m.skinFairLit, m.skinFairShade);
  poly(ctx, [[hx - 1.8, hy - 1.6], [hx - 3.6, hy - 6.0], [hx - 0.5, hy - 2.0]], m.clothLit, m.edge, 0.44);
  poly(ctx, [[hx + 0.6, hy - 1.8], [hx + 2.6, hy - 6.2], [hx + 2.2, hy - 1.6]], m.clothLit, m.edge, 0.44);
  strokeSeg(ctx, hx - 0.4, hy + 0.9, hx + 1.0, hy + 0.9, '#b82e3a', 0.62);

  // 左手浮悬青蓝鬼火（人魂）
  poly(ctx, [[-4.2, -16.2], [-2.6, -15.8], [-5.4, -11.6], [-6.8, -12.4]], hairLit, m.edge, 0.44);
  magicGlow(ctx, opts, -7.8, -11.2, 4.6, wispGlow, 0.56);
  ctx.beginPath();
  ctx.ellipse(-7.8, -11.2, 1.5, 2.0, 0, 0, Math.PI * 2);
  ctx.fillStyle = wispGlow;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(-7.8, -11.4, 0.7, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();

  // 右臂前扑挥出三道冷银幽魂利爪（攻击时剧烈劈斩！）
  ctx.save();
  ctx.translate(3.4, -15.4);
  ctx.rotate(clawSwing);
  ctx.translate(-3.4, 15.4);
  poly(ctx, [[2.8, -16.2], [4.6, -15.8], [7.8, -12.4], [6.2, -11.2]], m.skinFairLit, m.edge, 0.46);
  for (let i = 0; i < 3; i++) {
    poly(
      ctx,
      [
        [6.8 + i * 0.6, -12.6 + i * 0.9],
        [12.6 + i * 0.8, -15.4 + i * 1.4],
        [9.4 + i * 0.6, -11.2 + i * 1.0],
      ],
      m.silverLit,
      m.edge,
      0.42,
    );
  }
  ctx.restore();

  drawRisingMotes(ctx, opts, '#9ef0ff', '#c99eff', 4, 9.2, 19);
  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   12. 毗湿奴（deity-vishnu · 均衡 · 天蓝四臂神躯 + 旋转妙见神轮 + 白螺金杵宝莲）
   ========================================================================= */
function paintVishnu(ctx: Ctx, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getGodsMat(opts.dim);
  const f = opts.pose?.joints?.front;
  const cast = f ? f.strike * 0.48 - f.load * 0.28 : 0;
  const spin = opts.idle ? opts.idle.wheel * 4.2 : 0;
  const dhotiLit = opts.dim ? '#c7ba92' : '#ffcf54';
  const dhotiMid = opts.dim ? '#9e8d6c' : '#d67b2e';

  ctx.save();
  ctx.scale(opts.facing, 1);
  const sy = opts.airborne ? 10.2 : 1.0;
  drawGroundShadow(ctx, 0.5, sy, 11.4, 3.8, opts.airborne ? 0.22 : 0.34);
  drawSacredGroundRing(ctx, opts, sy, 11.2, 3.7, '#ffe078', '#68b4ff');

  ctx.save();
  ctx.translate(0, hoverLift(opts, 0.9, 1.9));

  // 背后金色神圣天轮背光
  magicGlow(ctx, opts, 0, -18.4, 10.6, '#ffde74', 0.32);
  ctx.beginPath();
  ctx.arc(0, -18.4, 8.6, 0, Math.PI * 2);
  ctx.fillStyle = opts.dim ? 'rgba(182, 174, 148, 0.24)' : 'rgba(255, 214, 108, 0.28)';
  ctx.fill();
  ctx.strokeStyle = m.goldLit;
  ctx.lineWidth = 1.0;
  ctx.stroke();

  // 后排上双臂（左上托白法螺 + 右上托高速旋转妙见金轮 Sudarshana Chakra！）
  poly(ctx, [[-3.4, -17.2], [-8.8, -21.8], [-7.4, -23.0], [-2.4, -18.6]], m.skinAzureLit, m.edge, 0.46);
  // 白法螺 Panchajanya
  poly(ctx, [[-9.6, -21.4], [-11.8, -24.4], [-9.4, -26.0], [-7.2, -24.0], [-7.6, -21.4]], m.marble, m.edge, 0.46);

  ctx.save();
  ctx.translate(3.4, -17.2);
  ctx.rotate(cast);
  ctx.translate(-3.4, 17.2);
  poly(ctx, [[2.6, -18.4], [8.0, -22.8], [9.2, -21.4], [3.6, -16.8]], m.skinAzureLit, m.edge, 0.46);
  // 旋转妙见金轮（Sudarshana Chakra）
  magicGlow(ctx, opts, 9.6, -23.6, 5.4, '#ffe270', 0.56);
  ctx.save();
  ctx.translate(9.6, -23.6);
  ctx.rotate(spin);
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    strokeSeg(ctx, Math.cos(a) * 1.4, Math.sin(a) * 1.4, Math.cos(a) * 4.0, Math.sin(a) * 4.0, m.goldLit, 0.9);
  }
  ctx.beginPath();
  ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
  ctx.strokeStyle = m.goldLit;
  ctx.lineWidth = 1.25;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 1.1, 0, Math.PI * 2);
  ctx.fillStyle = m.gleam;
  ctx.fill();
  ctx.restore();
  ctx.restore();

  // 藏红鎏金飘逸印度神裙（Dhoti）与天蓝色神躯
  poly(ctx, [[-4.0, -11.4], [4.0, -11.4], [5.8, -1.6], [0, -0.8], [-5.8, -1.6]], dhotiMid, m.goldLit, 0.54);
  poly(ctx, [[-3.6, -11.2], [0.6, -11.2], [0.2, -1.0], [-5.0, -1.8]], dhotiLit);
  poly(ctx, [[-3.6, -18.0], [3.6, -17.8], [3.2, -11.0], [-3.2, -11.0]], m.skinAzureLit, m.edge, 0.52);
  poly(ctx, [[0.2, -17.8], [3.4, -17.8], [3.0, -11.2], [0.2, -11.2]], m.skinAzureShade);
  // 阵营神圣肩帛（Uttariya）与金腰带
  poly(ctx, [[-4.6, -17.4], [-2.0, -17.8], [4.2, -9.8], [2.2, -8.8]], pal.mid, m.goldLit, 0.5);
  poly(ctx, [[-4.0, -17.2], [-2.2, -17.4], [2.8, -10.0], [1.6, -9.4]], pal.lit);
  strokeSeg(ctx, -3.4, -11.2, 3.4, -11.2, m.goldLit, 1.35);

  // 前排下双臂（左下托红莲 + 右下持黄金宝杵 Kaumodaki）
  poly(ctx, [[-4.4, -16.4], [-2.8, -16.0], [-5.8, -12.6], [-7.2, -13.6]], m.skinAzureLit, m.edge, 0.46);
  for (let i = -1; i <= 1; i++) {
    drawGem(ctx, m, -7.2 + i * 1.15, -13.6 + Math.abs(i) * 0.4, 1.25, opts.dim ? '#b698a0' : '#ff94b8');
  }
  poly(ctx, [[2.8, -16.0], [4.4, -16.4], [6.8, -12.8], [5.4, -11.8]], m.skinAzureShade, m.edge, 0.46);
  strokeSeg(ctx, 6.4, -12.4, 7.6, -4.6, m.goldMid, 1.35);
  ctx.beginPath();
  ctx.ellipse(7.8, -4.0, 2.0, 2.5, 0, 0, Math.PI * 2);
  ctx.fillStyle = m.goldLit;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.48;
  ctx.stroke();

  // 实心脖颈 + 宝蓝慈面 + 高耸叠层黄金宝冠（Kirita-mukuta）
  const hx = 0;
  const hy = -20.4;
  drawGodFaceNeck(ctx, m, hx, hy, m.skinAzureLit, m.skinAzureShade);
  poly(
    ctx,
    [
      [hx - 2.2, hy - 1.2],
      [hx - 1.9, hy - 4.4],
      [hx - 1.0, hy - 7.4],
      [hx, hy - 9.0],
      [hx + 1.0, hy - 7.4],
      [hx + 1.9, hy - 4.4],
      [hx + 2.2, hy - 1.2],
    ],
    m.goldLit,
    m.edge,
    0.5,
  );
  strokeSeg(ctx, hx - 1.8, hy - 3.0, hx + 1.8, hy - 3.0, m.goldShade, 0.65);
  strokeSeg(ctx, hx - 1.3, hy - 5.4, hx + 1.3, hy - 5.4, m.goldShade, 0.6);
  drawGem(ctx, m, hx, hy - 2.2, 1.0, '#eb5468');

  drawRisingMotes(ctx, opts, '#ffea94', '#7fd4ff', 4, 9.4, 20);
  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   13. 努阿达（deity-nuada · 银手 · 凯尔特银翼战盔 + 闪耀银臂 + 光之圣剑）
   ========================================================================= */
function paintNuada(ctx: Ctx, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getGodsMat(opts.dim);
  const f = opts.pose?.joints?.front;
  const slash = f ? f.strike * 1.16 - f.load * 0.54 : 0;
  const fl = opts.idle?.wind ?? 0;
  const emeraldLit = opts.dim ? '#7a948e' : '#4a998c';
  const emeraldDark = opts.dim ? '#485957' : '#1f4c54';
  const lightBlade = opts.dim ? '#d8e0e4' : '#e6fbff';

  ctx.save();
  ctx.scale(opts.facing, 1);
  const sy = opts.airborne ? 10.2 : 1.0;
  drawGroundShadow(ctx, 0.6, sy, 10.8, 3.6, opts.airborne ? 0.22 : 0.35);
  drawSacredGroundRing(ctx, opts, sy, 10.6, 3.5, '#a8ecff', '#f0d478');

  ctx.save();
  ctx.translate(f ? (f.strike - f.load) * 2.6 : 0, hoverLift(opts, 0.9, 2.2));
  ctx.rotate(f ? (f.strike - f.load) * 0.08 : 0);

  // 猎猎飞扬的凯尔特阵营长披风
  poly(
    ctx,
    [
      [-4.6, -18.2],
      [3.6, -18.0],
      [5.4 + fl * 0.4, -2.6],
      [-7.8 + fl * 1.2, -2.4],
      [-6.8 + fl * 0.7, -11.4],
    ],
    pal.shade,
    m.goldMid,
    0.52,
  );
  poly(ctx, [[-4.2, -17.8], [0.4, -17.6], [-2.0, -2.6], [-7.0 + fl * 1.0, -2.8]], pal.mid);

  // 翡翠钢甲护腿与战裙
  poly(ctx, [[-2.6, -10.8], [-0.4, -10.8], [-1.8, -1.8], [-3.8, -2.2]], m.silverMid, m.edge, 0.48);
  poly(ctx, [[0.6, -10.8], [2.8, -10.6], [3.6, -1.8], [1.6, -1.8]], m.silverLit, m.edge, 0.48);
  poly(ctx, [[-3.6, -11.6], [3.6, -11.4], [4.6, -5.2], [0, -3.6], [-4.6, -5.2]], emeraldDark, m.goldLit, 0.54);
  poly(ctx, [[-3.2, -11.4], [0.2, -11.4], [0, -4.0], [-4.0, -5.4]], emeraldLit);

  // 精锻银钢胸铠 + 凯尔特金纹肩甲
  poly(ctx, [[-3.8, -18.4], [3.8, -18.2], [3.2, -11.0], [-3.4, -11.2]], m.silverMid, m.edge, 0.56);
  poly(ctx, [[-3.4, -18.0], [0.4, -18.0], [0.2, -11.2], [-3.0, -11.4]], m.silverLit);
  poly(ctx, [[-1.4, -17.6], [1.4, -17.6], [1.2, -11.4], [-1.4, -11.4]], pal.lit);
  poly(ctx, [[-5.0, -18.6], [-1.8, -18.6], [-1.8, -15.4], [-4.8, -15.8]], m.silverLit, m.goldLit, 0.48);
  poly(ctx, [[1.8, -18.6], [5.0, -18.2], [4.8, -15.4], [1.8, -15.4]], m.silverLit, m.goldLit, 0.48);

  // 实心脖颈 + 刚毅面庞 + 凯尔特飞翼银战盔与阵营羽缨
  const hx = 0;
  const hy = -20.6;
  drawGodFaceNeck(ctx, m, hx, hy, m.skinWarmLit, m.skinWarmShade);
  // 飘扬战盔羽缨
  poly(ctx, [[hx - 1.4, hy - 3.6], [hx - 6.6 + fl * 0.8, hy - 6.2], [hx - 8.4 + fl, hy - 4.0], [hx - 3.4, hy - 2.4]], pal.lit, m.edge, 0.44);
  // 银战盔 + 侧翼
  poly(
    ctx,
    [
      [hx - 2.3, hy - 0.6],
      [hx - 2.2, hy - 3.4],
      [hx, hy - 4.8],
      [hx + 2.2, hy - 3.4],
      [hx + 2.4, hy - 0.8],
      [hx + 0.8, hy - 1.4],
      [hx - 1.2, hy - 1.2],
    ],
    m.silverLit,
    m.edge,
    0.5,
  );
  poly(ctx, [[hx - 2.0, hy - 2.4], [hx - 5.6, hy - 6.0], [hx - 3.4, hy - 1.8]], m.silverLit, m.goldLit, 0.44);
  strokeSeg(ctx, hx - 2.0, hy - 1.8, hx + 2.0, hy - 1.8, m.goldLit, 0.82);

  // 左臂持凯尔特雕金圆盾
  poly(ctx, [[-4.8, -16.8], [-3.2, -16.4], [-4.8, -12.6], [-6.2, -13.0]], emeraldLit, m.edge, 0.44);
  ctx.beginPath();
  ctx.ellipse(-5.4, -12.4, 3.2, 4.2, -0.06, 0, Math.PI * 2);
  ctx.fillStyle = emeraldDark;
  ctx.fill();
  ctx.strokeStyle = m.goldLit;
  ctx.lineWidth = 1.15;
  ctx.stroke();
  drawGem(ctx, m, -5.4, -12.4, 1.45, m.silverLit);

  // 标志性机械精雕「银手 (Airgetlám)」高举光之圣剑（Claíomh Solais，攻击斩光！）
  ctx.save();
  ctx.translate(3.8, -16.2);
  ctx.rotate(slash);
  ctx.translate(-3.8, 16.2);
  // 关节银臂与刻纹护腕
  poly(ctx, [[2.8, -16.8], [4.6, -16.4], [7.4, -12.8], [5.8, -11.6]], m.silverLit, m.edge, 0.5);
  strokeSeg(ctx, 4.4, -15.2, 6.2, -13.2, '#ffffff', 0.8);
  strokeSeg(ctx, 4.6, -13.8, 6.4, -12.4, m.steelDark, 0.55);
  // 剑格与光之巨剑
  strokeSeg(ctx, 4.4, -13.2, 9.2, -11.4, m.goldLit, 1.4);
  magicGlow(ctx, opts, 10.2, -23.6, 5.8, '#8ef4ff', 0.54);
  poly(
    ctx,
    [
      [6.2, -12.8],
      [10.2, -26.4],
      [12.4, -29.2],
      [12.0, -25.2],
      [8.0, -12.2],
    ],
    lightBlade,
    m.silverShade,
    0.54,
  );
  strokeSeg(ctx, 7.2, -13.2, 11.4, -26.8, '#ffffff', 0.95);
  ctx.restore();

  drawRisingMotes(ctx, opts, '#d4fbff', '#fff0a8', 4, 9.0, 19);
  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   14. 祈祷牧师（gate-prayer · 步行 · 圣洁兜帽祭袍 + 阵营圣带 + 太阳祷杖与经卷）
   ========================================================================= */
function paintPrayer(ctx: Ctx, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getGodsMat(opts.dim);
  const era1 = getMat(opts.dim);

  ctx.save();
  ctx.scale(opts.facing, 1);
  drawGroundShadow(ctx, 0.6, 0.9, 8.2, 2.8, 0.32);
  drawHumanLegs(ctx, era1, 1, false, opts.march?.front);
  breathe(ctx, opts.idle, false);

  // 柔和奶白神圣法袍 + 阵营长圣带
  poly(ctx, [[-4.0, -17.2], [3.8, -17.0], [5.4, -4.0], [-5.4, -4.0]], m.clothMid, m.edge, 0.52);
  poly(ctx, [[-3.6, -16.8], [0.6, -16.8], [0.2, -4.2], [-4.8, -4.2]], m.clothLit);
  poly(ctx, [[-1.8, -16.8], [1.8, -16.8], [2.4, -4.2], [-2.4, -4.2]], pal.mid, m.goldLit, 0.48);
  poly(ctx, [[-1.5, -16.6], [0, -16.6], [0, -4.4], [-2.0, -4.4]], pal.lit);

  // 实心脖颈 + 洁白兜帽
  const hx = 0;
  const hy = -19.6;
  drawGodFaceNeck(ctx, m, hx, hy, m.skinWarmLit, m.skinWarmShade);
  poly(
    ctx,
    [
      [hx - 3.2, hy + 2.2],
      [hx - 3.0, hy - 2.6],
      [hx, hy - 4.4],
      [hx + 2.8, hy - 2.6],
      [hx + 2.4, hy - 0.8],
      [hx - 1.4, hy - 1.2],
      [hx - 1.6, hy + 2.2],
    ],
    m.clothLit,
    m.goldMid,
    0.5,
  );

  // 左手怀抱鎏金经卷
  poly(ctx, [[-4.4, -15.6], [-2.8, -15.2], [-4.6, -11.6], [-6.0, -12.4]], m.clothLit, m.edge, 0.44);
  poly(ctx, [[-7.2, -13.2], [-2.6, -12.4], [-2.8, -8.2], [-7.4, -9.0]], m.bronzeShade, m.goldLit, 0.48);
  strokeSeg(ctx, -6.4, -11.8, -3.4, -11.2, m.gleam, 0.72);

  // 右手持金色日轮祷杖
  poly(ctx, [[2.8, -15.4], [4.4, -15.0], [6.4, -11.8], [5.0, -11.0]], m.clothMid, m.edge, 0.44);
  strokeSeg(ctx, 5.8, -1.6, 7.2, -20.0, m.edge, 1.85);
  strokeSeg(ctx, 5.8, -1.6, 7.2, -20.0, m.bronzeLit, 0.95);
  magicGlow(ctx, opts, 7.3, -21.8, 4.0, '#ffe88e', 0.4);
  ctx.beginPath();
  ctx.ellipse(7.3, -21.8, 2.2, 2.6, 0, 0, Math.PI * 2);
  ctx.strokeStyle = m.goldLit;
  ctx.lineWidth = 1.2;
  ctx.stroke();
  drawGem(ctx, m, 7.3, -21.8, 1.05, m.jadeLit);

  drawRisingMotes(ctx, opts, '#fff4ba', '#78e8c8', 3, 6.8, 15);
  ctx.restore();
}

/* =========================================================================
   15. 天兵（gate-celestial · 步行精锐 · 亮银鳞甲 + 羽缨战盔 + 日轮盾 + 天界长戟）
   ========================================================================= */
function paintCelestial(ctx: Ctx, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getGodsMat(opts.dim);
  const era1 = getMat(opts.dim);
  const f = opts.pose?.joints?.front;
  const thrust = f ? f.strike * 5.2 - f.load * 2.2 : 0;
  const fl = opts.idle?.wind ?? 0;

  ctx.save();
  ctx.scale(opts.facing, 1);
  drawGroundShadow(ctx, 0.8, 1.0, 8.8, 3.0, 0.34);
  drawHumanLegs(ctx, era1, 1, false, opts.march?.front);
  breathe(ctx, opts.idle, false);

  // 阵营战披风
  poly(ctx, [[-4.2, -17.4], [3.0, -17.2], [4.2, -4.6], [-6.6 + fl * 0.9, -4.4]], pal.shade, m.edge, 0.48);

  // 天界银白鳞铠与阵营战裙
  poly(ctx, [[-3.8, -11.4], [3.8, -11.2], [4.8, -4.6], [0, -3.4], [-4.8, -4.6]], pal.mid, m.goldLit, 0.52);
  poly(ctx, [[-3.4, -11.2], [0, -11.2], [0, -3.8], [-4.2, -4.8]], pal.lit);
  poly(ctx, [[-3.8, -17.8], [3.8, -17.6], [3.4, -11.0], [-3.4, -11.2]], m.silverMid, m.edge, 0.54);
  poly(ctx, [[-3.4, -17.4], [0.4, -17.4], [0.2, -11.2], [-3.0, -11.4]], m.silverLit);
  strokeSeg(ctx, -3.2, -11.4, 3.2, -11.2, m.goldLit, 1.15);

  // 实心脖颈 + 银质羽缨天兵战盔
  const hx = 0;
  const hy = -20.2;
  drawGodFaceNeck(ctx, m, hx, hy, m.skinWarmLit, m.skinWarmShade);
  poly(ctx, [[hx - 1.2, hy - 3.6], [hx - 6.0 + fl * 0.8, hy - 6.0], [hx - 7.6 + fl, hy - 3.8], [hx - 3.0, hy - 2.4]], pal.lit, m.edge, 0.44);
  poly(
    ctx,
    [
      [hx - 2.2, hy - 0.6],
      [hx - 2.1, hy - 3.4],
      [hx, hy - 4.6],
      [hx + 2.2, hy - 3.2],
      [hx + 2.3, hy - 0.8],
      [hx + 0.8, hy - 1.4],
      [hx - 1.2, hy - 1.2],
    ],
    m.silverLit,
    m.edge,
    0.5,
  );
  strokeSeg(ctx, hx - 1.9, hy - 1.8, hx + 1.9, hy - 1.8, m.goldLit, 0.78);

  // 左臂持银金日轮盾
  poly(ctx, [[-4.6, -16.2], [-3.0, -15.8], [-4.8, -12.2], [-6.2, -12.8]], m.silverLit, m.edge, 0.44);
  poly(ctx, [[-8.2, -14.8], [-3.6, -14.2], [-3.4, -8.4], [-6.2, -5.8], [-8.6, -8.2]], m.silverMid, m.goldLit, 0.62);
  drawGem(ctx, m, -6.0, -10.4, 1.85, m.goldLit);

  // 右臂持天界长矛（攻击突刺！）
  ctx.save();
  ctx.translate(thrust * 0.7, -thrust * 0.12);
  poly(ctx, [[2.8, -16.4], [4.4, -16.0], [6.8, -12.6], [5.4, -11.6]], m.silverLit, m.edge, 0.46);
  strokeSeg(ctx, 5.4, -1.2, 9.6, -24.2, m.edge, 2.0);
  strokeSeg(ctx, 5.4, -1.2, 9.6, -24.2, m.bronzeLit, 1.05);
  poly(ctx, [[8.6, -21.2], [5.0 + fl * 0.7, -20.8], [6.4 + fl * 0.5, -19.2], [8.2, -19.6]], pal.lit, m.goldLit, 0.4);
  poly(ctx, [[8.6, -24.0], [10.4, -30.2], [11.2, -23.8], [9.7, -22.2]], m.silverLit, m.goldLit, 0.48);
  ctx.restore();

  ctx.restore();
}

/* =========================================================================
   16–21. 六座神圣建筑（与本体石构城池/修真宗门建筑同源材质 + 完整 dim 支持 + 活态光效）
   ========================================================================= */
function structure(id: string): Era1UnitSpec {
  return {
    ringRx: 12.6,
    ringRy: 5.2,
    hitTop: id === TREASURY ? 24 : 30,
    paint(ctx: Ctx, pal: TeamClothPalette, opts: AngledUnitPaintOpts) {
      const m = getGodsMat(opts.dim);
      const pulse = opts.idle ? Math.sin(opts.idle.wheel * 2.4) : 0;

      function base(y: number, w: number, h: number, leftCol = m.stoneLit, rightCol = m.stoneShade, topCol = m.stoneMid) {
        const d = w * 0.34;
        poly(ctx, [[-w, y], [0, y + d], [w, y], [w, y - h], [-w, y - h]], rightCol, m.edge, 0.52);
        poly(ctx, [[-w, y], [0, y + d], [0, y + d - h], [-w, y - h]], leftCol, m.edge, 0.5);
        poly(ctx, [[-w, y - h], [0, y - h - d], [w, y - h], [0, y - h + d]], topCol, m.edge, 0.5);
        strokeSeg(ctx, -w + 0.4, y - h, 0, y - h + d, m.marble, 0.55);
      }

      function pillar(x: number, y: number, h: number) {
        poly(ctx, [[x - 1.5, y], [x + 1.5, y], [x + 1.5, y - h], [x - 1.5, y - h]], m.stoneLit, m.edge, 0.48);
        strokeSeg(ctx, x + 0.8, y - 0.4, x + 0.8, y - h + 0.3, m.stoneShade, 1.0);
        strokeSeg(ctx, x - 0.85, y - 0.8, x - 0.85, y - h + 0.4, m.marble, 0.55);
        for (const yy of [y - 0.5, y - h]) {
          strokeSeg(ctx, x - 1.7, yy, x + 1.7, yy, m.edge, 2.0);
          strokeSeg(ctx, x - 1.7, yy, x + 1.7, yy, m.goldLit, 1.05);
        }
      }

      ctx.save();
      drawGroundShadow(ctx, 0.6, 0.2, 12.6, 4.8, 0.34);
      base(-0.8, 12.4, 2.4);
      base(-3.2, 10.6, 1.8, pal.lit, pal.shade, pal.mid);

      if (id === SUMMON || id === SEND) {
        const summon = id === SUMMON;
        const portalCol = summon ? m.jadeLit : opts.dim ? '#b68a7c' : '#f07c58';
        const innerFill = summon ? (opts.dim ? '#3c5254' : '#144c52') : opts.dim ? '#523e48' : '#58223a';
        magicGlow(ctx, opts, 0, -15.4, 11.4 + pulse * 0.8, portalCol, 0.42);
        ctx.beginPath();
        ctx.ellipse(0, -15.4, 8.6, 10.0, 0, 0, Math.PI * 2);
        ctx.fillStyle = innerFill;
        ctx.fill();
        ctx.strokeStyle = m.goldMid;
        ctx.lineWidth = 2.0;
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(0, -15.4, 8.6, 10.0, 0, 0, Math.PI * 2);
        ctx.strokeStyle = m.goldLit;
        ctx.lineWidth = 1.05;
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(0, -15.4, 6.5 + pulse * 0.25, 7.8 + pulse * 0.3, 0, 0, Math.PI * 2);
        ctx.strokeStyle = portalCol;
        ctx.lineWidth = 1.05;
        ctx.stroke();
        for (const side of [-1, 1]) {
          pillar(9.4 * side, -3.8, 10.2);
          drawFlame(ctx, opts, 9.4 * side, -15.0, 0.9);
        }
        ctx.save();
        ctx.translate(0, -15.2 + pulse * 0.45);
        ctx.scale(1, summon ? 1 : -1);
        poly(ctx, [[-1.9, -5.4], [1.9, -5.4], [1.9, 0.1], [5.0, 0.1], [0, 5.8], [-5.0, 0.1], [-1.9, 0.1]], portalCol, m.edge, 0.46);
        strokeSeg(ctx, -0.5, -4.2, -0.5, 3.0, m.gleam, 0.82);
        ctx.restore();
        drawGem(ctx, m, 0, -25.4, 2.2, portalCol);
        drawRisingMotes(ctx, opts, portalCol, m.gleam, 3, 7.5, 16);
      } else if (id === ASCEND) {
        for (let i = 0; i < 4; i++) base(-5.0 - i * 3.1, 9.4 - i * 1.55, 3.15);
        for (let i = 0; i < 7; i++) {
          const x = 0.78 * i;
          const y = -2.4 - i * 2.1;
          poly(ctx, [[x - 3.0, y], [x + 1.0, y - 1.5], [x - 0.2, y - 3.7], [x - 4.2, y - 2.2]], pal.mid, m.goldLit, 0.44);
        }
        const lift = pulse * 0.65;
        magicGlow(ctx, opts, 0, -23.0 + lift, 8.6, '#c78cff', 0.46);
        ctx.beginPath();
        ctx.ellipse(0, -21.2 + lift * 0.4, 7.4, 2.3, 0, 0, Math.PI * 2);
        ctx.strokeStyle = m.goldMid;
        ctx.lineWidth = 1.65;
        ctx.stroke();
        ctx.strokeStyle = m.gleam;
        ctx.lineWidth = 0.85;
        ctx.stroke();
        drawGem(ctx, m, 0, -23.2 + lift, 5.4, opts.dim ? '#9682a4' : '#b77ee0');
        drawRisingMotes(ctx, opts, '#e2b8ff', '#fff0a8', 4, 8.0, 18);
      } else if (id === TEMPLE) {
        base(-5.2, 9.6, 10.6, m.stoneMid, m.stoneShade, m.stoneLit);
        poly(ctx, [[-5.4, -3.6], [-1.5, -2.5], [-1.5, -11.4], [-5.4, -12.6]], m.obsidianDark, m.edge, 0.44);
        for (const x of [-9.2, -4.8, 0.1, 4.9, 9.2]) pillar(x, -2.2 - Math.abs(x) * 0.32, 10.8);
        base(-16.0, 12.4, 1.7, m.goldMid, m.stoneShade, m.stoneLit);
        poly(ctx, [[-12.6, -17.6], [-4.8, -24.8], [7.0, -25.0], [12.8, -17.6], [-0.2, -13.1]], pal.mid, m.edge, 0.54);
        poly(ctx, [[-4.8, -24.8], [7.0, -25.0], [12.8, -17.6], [0, -13.3]], pal.shade);
        poly(ctx, [[-12.6, -17.6], [-4.8, -24.8], [0, -13.3]], pal.lit);
        strokeSeg(ctx, -4.8, -24.8, 6.8, -24.8, m.goldLit, 1.25);
        strokeSeg(ctx, -12.4, -17.4, 0.2, -13.2, m.goldLit, 0.92);
        drawGem(ctx, m, -5.2, -19.0, 2.2, m.gleam);
        magicGlow(ctx, opts, -3.4, -7.8, 4.2, '#ffd978', 0.32);
      } else if (id === TREASURY) {
        base(-5.0, 10.4, 5.4, pal.mid, pal.shade, m.goldMid);
        base(-10.2, 11.0, 1.9, m.goldLit, m.bronzeShade, m.bronzeMid);
        for (const [x, y, n] of [
          [0, -13.8, 4],
          [-6.0, -12.4, 4],
          [6.0, -12.4, 3],
          [0, -10.6, 3],
        ] as const) {
          for (let i = 0; i < n; i++) {
            const coinCol = x === 6 ? m.silverLit : m.goldLit;
            ctx.beginPath();
            ctx.ellipse(x, y - i * 1.56, 3.3, 1.42, 0, 0, Math.PI * 2);
            ctx.fillStyle = coinCol;
            ctx.fill();
            ctx.strokeStyle = m.bronzeShade;
            ctx.lineWidth = 0.62;
            ctx.stroke();
            strokeSeg(ctx, x - 1.6, y - i * 1.56 - 0.42, x + 0.1, y - i * 1.56 - 0.6, m.gleam, 0.65);
          }
        }
        drawGem(ctx, m, 0, -6.6, 2.35, m.gleam);
        drawRisingMotes(ctx, opts, '#fff2b0', '#ffd260', 3, 7.2, 12);
      } else {
        // SHRINE (神像)：精雕大理石神明立像 + 鎏金长矛与柔光
        base(-5.0, 6.4, 4.2);
        poly(ctx, [[-4.8, -8.8], [-3.4, -18.0], [-5.0, -19.2], [-1.4, -21.0], [2.8, -20.0], [4.8, -9.0], [0, -7.6]], m.stoneMid, m.edge, 0.52);
        poly(ctx, [[-3.8, -9.4], [-2.8, -17.2], [0, -18.6], [-0.4, -8.4]], m.marble);
        poly(ctx, [[-5.0, -18.2], [-2.8, -17.8], [-0.4, -14.6], [3.6, -15.8], [4.4, -14.0], [-0.4, -12.4], [-4.8, -15.2]], m.stoneLit, m.edge, 0.46);
        // 雕像头部（4.8 头身和谐比例）
        poly(ctx, [[-2.0, -21.0], [-1.8, -24.4], [0, -25.6], [2.0, -24.4], [2.1, -21.0]], m.stoneLit, m.edge, 0.48);
        poly(ctx, [[-2.2, -24.0], [0, -26.2], [2.2, -24.0]], m.goldLit, m.edge, 0.44);
        strokeSeg(ctx, 6.2, -7.6, 6.2, -23.0, m.goldMid, 1.4);
        magicGlow(ctx, opts, 6.2, -23.4, 4.4, '#ffe88e', 0.36);
        drawGem(ctx, m, 6.2, -23.4, 2.5, m.goldLit);
      }

      ctx.restore();
    },
  };
}

const PATRON_PAINTERS: Record<PatronKey, (ctx: Ctx, pal: TeamClothPalette, opts: AngledUnitPaintOpts) => void> = {
  uriel: paintUriel,
  odin: paintOdin,
  medicine: paintMedicineBuddha,
  cthulhu: paintCthulhu,
  chimera: paintChimera,
  nephthys: paintNephthys,
  houtu: paintHoutu,
  zonbi: paintZonbi,
  mirror: paintMirror,
  proserpina: paintProserpina,
  yomi: paintYomi,
  vishnu: paintVishnu,
  nuada: paintNuada,
};

export const GATE_UNIT_SPECS: Readonly<Record<string, Era1UnitSpec>> = {
  ...Object.fromEntries(
    (Object.keys(PATRON_PAINTERS) as PatronKey[]).map((key) => [
      godType(key),
      {
        ringRx: key === 'cthulhu' || key === 'chimera' ? 12.6 : 11.4,
        ringRy: key === 'cthulhu' || key === 'chimera' ? 4.8 : 4.4,
        hitTop: key === 'odin' || key === 'cthulhu' || key === 'vishnu' ? 32 : 30,
        paint: PATRON_PAINTERS[key],
      } satisfies Era1UnitSpec,
    ]),
  ),
  [PRAYER]: { ringRx: 9.8, ringRy: 3.9, hitTop: 26, paint: paintPrayer },
  [HEAVEN]: { ringRx: 10.4, ringRy: 4.1, hitTop: 28, paint: paintCelestial },
  ...Object.fromEntries([SHRINE, TEMPLE, SUMMON, SEND, TREASURY, ASCEND].map((id) => [id, structure(id)])),
};

/** 登神保留原兵棋子。头顶绘制精致双层鎏金神圣光环与星芒，与诸神美术同源。 */
export function paintAscension(ctx: Ctx, top: number): void {
  const m = getGodsMat(false);
  const y = -Math.min(28, top - 3.2);
  ctx.save();
  const grad = ctx.createRadialGradient(0, y, 0.5, 0, y, 10.0);
  grad.addColorStop(0, 'rgba(255, 244, 178, 0.42)');
  grad.addColorStop(1, 'rgba(255, 218, 104, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.ellipse(0, y, 10.2, 3.6, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.beginPath();
  ctx.ellipse(0, y, 8.2, 2.1, 0, 0, Math.PI * 2);
  ctx.strokeStyle = m.goldMid;
  ctx.lineWidth = 1.65;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, y, 8.2, 2.1, 0, 0, Math.PI * 2);
  ctx.strokeStyle = m.gleam;
  ctx.lineWidth = 0.85;
  ctx.stroke();

  drawGem(ctx, m, -7.8, y - 0.2, 1.5, m.goldLit);
  drawGem(ctx, m, 7.8, y - 0.2, 1.5, m.goldLit);
  ctx.restore();
}
