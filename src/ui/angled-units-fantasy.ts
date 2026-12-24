/**
 * 「奇想」（Fantasy）扩展兵种的斜俯视 3D 微缩沙盘美术绘制模块。
 *
 * 延续本体《陷阵之志》/ 写实桌游微缩战棋风格：
 * - 非 Q 真实英雄比例（骑手约 4.8 头身）、精细微轮廓（0.45~0.68px 深褐暗边）、
 *   西北受光 / 东南背光的立体块面与弧面渐变塑形；
 * - 严禁浮空头颅或结构悬空：头盔与护颈、骑手与龙鞍、龙颈与胸肌/双翼肩胛全部实心咬合；
 * - 首期实现：奇想·骑士团王牌空骑「龙骑兵」（dragoon-rider · 时代 4 · 265 金 · 飞行 / 冲锋 / 溅射）。
 */

import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';
import type { Era1UnitSpec } from './angled-units-era1.ts';
import { hasGroundProjection } from './combat-reaction.ts';
import { drawWingGust, magicGlow, sideWingPt, wingStroke, type WingKinematics } from './combat-fantasy.ts';
import { FANTASY_ERA1_UNIT_SPECS } from './angled-units-fantasy-era1.ts';
import { FANTASY_ERA2A_UNIT_SPECS } from './angled-units-fantasy-era2a.ts';
import { FANTASY_ERA2B_UNIT_SPECS } from './angled-units-fantasy-era2b.ts';
import { FANTASY_ERA3A_UNIT_SPECS } from './angled-units-fantasy-era3a.ts';
import { FANTASY_ERA3B_UNIT_SPECS } from './angled-units-fantasy-era3b.ts';
import { FANTASY_ERA4_UNIT_SPECS } from './angled-units-fantasy-era4.ts';
import { FANTASY_ERA56_UNIT_SPECS } from './angled-units-fantasy-era56.ts';

interface FantasyMat {
  edge: string;
  edgeSoft: string;
  scaleLit: string;
  scaleMid: string;
  scaleShade: string;
  scaleDeep: string;
  bellyLit: string;
  bellyMid: string;
  bellyShade: string;
  wingLit: string;
  wingMid: string;
  wingShade: string;
  wingDeep: string;
  hornLit: string;
  hornMid: string;
  hornShade: string;
  steelLit: string;
  steelMid: string;
  steelShade: string;
  steelDark: string;
  goldLit: string;
  goldMid: string;
  goldShade: string;
  leatherLit: string;
  leatherMid: string;
  leatherDark: string;
  eyeGlow: string;
  emberCore: string;
  emberGlow: string;
}

function getFantasyMat(dim: boolean): FantasyMat {
  return {
    edge: dim ? 'rgba(38, 36, 33, 0.64)' : 'rgba(26, 22, 19, 0.78)',
    edgeSoft: dim ? 'rgba(42, 40, 36, 0.44)' : 'rgba(32, 26, 22, 0.52)',
    // 战龙黑曜石青灰鳞甲：高级冷暗金属质感，完全不与红/蓝/绿/金四阵营色冲突
    scaleLit: dim ? '#8c9094' : '#748292',
    scaleMid: dim ? '#696d72' : '#4a5564',
    scaleShade: dim ? '#4b4e52' : '#2f3742',
    scaleDeep: dim ? '#34363a' : '#1d232b',
    // 战龙腹甲：暖骨羊皮色板甲鳞片
    bellyLit: dim ? '#c7c0b3' : '#e0cda6',
    bellyMid: dim ? '#a69f92' : '#c0a77c',
    bellyShade: dim ? '#7d776d' : '#8b7552',
    // 翼膜：半透暖烟褐皮革质感（背光暖透光，收边深褐）
    wingLit: dim ? '#9e9284' : '#ab7b54',
    wingMid: dim ? '#7c7369' : '#7e5539',
    wingShade: dim ? '#5b554e' : '#533524',
    wingDeep: dim ? '#423e3a' : '#352116',
    // 龙角与利爪：象牙骨色渐入炭黑角尖
    hornLit: dim ? '#cfc9be' : '#ece0c7',
    hornMid: dim ? '#a49e93' : '#baa786',
    hornShade: dim ? '#69655e' : '#5c4e3e',
    // 时代 4 精锐龙骑士板甲：亮冷锻钢
    steelLit: dim ? '#c9cfd4' : '#ebf1f5',
    steelMid: dim ? '#9da3a8' : '#a9b6c2',
    steelShade: dim ? '#6d7278' : '#657280',
    steelDark: dim ? '#484c52' : '#39424c',
    // 骑士团鎏金滚边
    goldLit: dim ? '#c4ba9b' : '#f2d37c',
    goldMid: dim ? '#9e957a' : '#c99b3b',
    goldShade: dim ? '#6e6754' : '#7d5b1b',
    // 鞍具缰绳深褐硬皮
    leatherLit: dim ? '#8a847a' : '#8a5d3b',
    leatherMid: dim ? '#69645c' : '#623f25',
    leatherDark: dim ? '#47433e' : '#3b2415',
    // 战龙瞳仁与齿缝微炽（克制点睛，呼应冲锋溅射）
    eyeGlow: dim ? '#c8b88a' : '#ffcf48',
    emberCore: dim ? '#bfa285' : '#ff9a3c',
    emberGlow: dim ? 'rgba(180, 145, 110, 0.16)' : 'rgba(255, 128, 36, 0.34)',
  };
}

function poly(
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

function strokeSeg(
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

function drawDragonGroundShadow(ctx: CanvasRenderingContext2D, airborne: boolean): void {
  if (hasGroundProjection(ctx)) return;
  // 飞行单位的地面投影落在正下方地格处（angled-board 已将单位整体抬升 +10）
  const sy = airborne ? 10.2 : 1.0;
  const alpha = airborne ? 0.22 : 0.34;
  ctx.save();
  ctx.translate(1.4, sy);
  ctx.fillStyle = `rgba(24, 20, 15, ${alpha})`;

  // 展翼俯冲的柔和龙影剪影（躯干 + 宏大对称双翼掠影 + 尾影）
  ctx.beginPath();
  ctx.moveTo(11.4, -0.4);
  ctx.quadraticCurveTo(5.8, -2.5, 0.2, -2.2);
  ctx.lineTo(-6.4, -6.2);
  ctx.quadraticCurveTo(-11.4, -4.0, -8.8, -1.2);
  ctx.lineTo(-15.2, -0.2);
  ctx.lineTo(-8.8, 1.4);
  ctx.quadraticCurveTo(-11.4, 4.4, -5.6, 5.4);
  ctx.lineTo(1.6, 2.2);
  ctx.quadraticCurveTo(7.6, 2.2, 11.4, -0.4);
  ctx.closePath();
  ctx.fill();

  // 核心深影叠层
  ctx.fillStyle = `rgba(22, 18, 14, ${alpha * 0.65})`;
  ctx.beginPath();
  ctx.ellipse(0.4, 0.2, 8.2, 2.4, -0.05, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * 绘制远侧高扬微折宏大龙翼（与近侧翼保持严格对称的拱弧微折冲锋翼型，3/4 透视略偏右上、色阶略沉）。
 */
function drawFarWing(ctx: CanvasRenderingContext2D, m: FantasyMat, w: WingKinematics): void {
  const ox = 0.8;
  const oy = -13.4;
  const p = (x: number, y: number): [number, number] => sideWingPt(ox, oy, x, y, w, 25, 0.86);
  const g0 = p(-18.5, -33.6);
  const g1 = p(1.2, -13.4);
  // 远侧翼膜：微折穹面压暗半阶，与前景近翼拉开前后纵深
  const memGrad = ctx.createLinearGradient(g0[0], g0[1], g1[0], g1[1]);
  memGrad.addColorStop(0, m.wingMid);
  memGrad.addColorStop(0.52, m.wingShade);
  memGrad.addColorStop(1, m.wingDeep);

  // 高拱微折主翼面（三段关节真实扫掠：高举收拢 -> 展翼压风 -> 下扫越胁）
  ctx.beginPath();
  ctx.moveTo(...p(0.8, -13.4));
  ctx.lineTo(...p(-3.6, -23.0));
  ctx.lineTo(...p(1.4, -33.0));
  ctx.bezierCurveTo(...p(-5.2, -34.6), ...p(-13.4, -31.8), ...p(-19.2, -26.2));
  ctx.quadraticCurveTo(...p(-15.4, -23.8), ...p(-16.4, -20.8));
  ctx.quadraticCurveTo(...p(-12.4, -20.0), ...p(-12.4, -17.2));
  ctx.quadraticCurveTo(...p(-8.4, -16.8), ...p(-7.2, -14.8));
  ctx.quadraticCurveTo(...p(-4.0, -14.0), ...p(-1.6, -13.0));
  ctx.closePath();
  ctx.fillStyle = memGrad;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.48;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // 微折翼顶拱面暗折脊（下拍受光更亮，回抬更暗）
  ctx.beginPath();
  ctx.moveTo(...p(1.0, -32.4));
  ctx.bezierCurveTo(...p(-4.8, -33.6), ...p(-11.6, -31.2), ...p(-17.4, -26.4));
  ctx.quadraticCurveTo(...p(-10.8, -28.6), ...p(-2.0, -29.2));
  ctx.closePath();
  ctx.fillStyle = `rgba(220, 174, 126, ${(0.10 + Math.max(0, w.spread) * 0.12).toFixed(3)})`;
  ctx.fill();

  // 远翼弧形翼指骨筋（顺三段关节自然弯折鞭甩）
  const wrist = p(1.2, -32.6);
  const fingerCurves: ReadonlyArray<readonly [number, number, number, number]> = [
    [-8.4, -32.6, -18.8, -26.2],
    [-7.6, -27.2, -16.0, -21.0],
    [-6.0, -24.4, -12.2, -17.4],
    [-3.4, -22.8, -7.1, -15.0],
  ];
  for (const [cx, cy, fx, fy] of fingerCurves) {
    const cp = p(cx, cy);
    const fp = p(fx, fy);
    ctx.beginPath();
    ctx.moveTo(wrist[0], wrist[1]);
    ctx.quadraticCurveTo(cp[0], cp[1], fp[0], fp[1]);
    ctx.strokeStyle = m.scaleDeep;
    ctx.lineWidth = 0.72;
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(wrist[0] - 0.1, wrist[1] - 0.12);
    ctx.quadraticCurveTo(cp[0], cp[1] - 0.14, fp[0], fp[1]);
    ctx.strokeStyle = m.scaleShade;
    ctx.lineWidth = 0.34;
    ctx.stroke();
  }

  // 远翼前缘翼臂骨（肩 -> 肘 -> 翼腕）
  poly(ctx, [
    p(0.1, -13.2), p(1.5, -13.7), p(-2.7, -23.0), p(1.8, -32.8),
    p(0.7, -33.2), p(-4.2, -23.0),
  ], m.scaleShade, m.edge, 0.46);
  const eb = p(-3.5, -23.0);
  const wr = p(1.0, -32.6);
  strokeSeg(ctx, eb[0], eb[1], wr[0], wr[1], m.scaleMid, 0.5);

  // 远翼腕象牙弯爪
  poly(ctx, [
    p(1.3, -32.8), p(2.5, -34.4), p(3.1, -33.0), p(1.8, -32.1),
  ], m.hornMid, m.edge, 0.4);
}

/**
 * 绘制近侧高扬微折宏大龙翼（三段关节爆发下拍 + 回抬折叠 + 翼尖鞭甩 + 下洗风压气浪）。
 */
function drawNearWing(ctx: CanvasRenderingContext2D, m: FantasyMat, w: WingKinematics): void {
  const ox = -1.8;
  const oy = -11.6;
  const p = (x: number, y: number): [number, number] => sideWingPt(ox, oy, x, y, w, 26, 1.0);
  const g0 = p(-23.8, -30.6);
  const g1 = p(-2.0, -11.4);
  // 前景近翼：拱顶迎西北主光更通透，折下翼腹渐入深暖褐
  const memGrad = ctx.createLinearGradient(g0[0], g0[1], g1[0], g1[1]);
  memGrad.addColorStop(0, m.wingLit);
  memGrad.addColorStop(0.45, m.wingMid);
  memGrad.addColorStop(0.84, m.wingShade);
  memGrad.addColorStop(1, m.wingDeep);

  // 与远翼严格同向同步的三段关节宏大龙翼
  ctx.beginPath();
  ctx.moveTo(...p(-1.8, -11.6));
  ctx.lineTo(...p(-7.8, -20.6));
  ctx.lineTo(...p(-3.4, -30.0));
  ctx.bezierCurveTo(...p(-10.8, -31.6), ...p(-19.2, -28.6), ...p(-25.0, -22.2));
  ctx.quadraticCurveTo(...p(-20.8, -19.8), ...p(-21.8, -16.8));
  ctx.quadraticCurveTo(...p(-17.4, -16.2), ...p(-17.0, -13.6));
  ctx.quadraticCurveTo(...p(-12.6, -13.6), ...p(-11.2, -11.8));
  ctx.quadraticCurveTo(...p(-7.6, -11.6), ...p(-4.6, -10.8));
  ctx.closePath();
  ctx.fillStyle = memGrad;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.5;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // 近翼拱顶受光透膜亮面（下拍展翼时强烈受光，凸显鼓风力量）
  ctx.beginPath();
  ctx.moveTo(...p(-4.0, -29.2));
  ctx.bezierCurveTo(...p(-10.4, -30.4), ...p(-17.6, -28.0), ...p(-23.2, -22.4));
  ctx.quadraticCurveTo(...p(-16.0, -24.8), ...p(-7.2, -25.4));
  ctx.closePath();
  ctx.fillStyle = `rgba(244, 202, 148, ${(0.20 + Math.max(0, w.spread) * 0.16).toFixed(3)})`;
  ctx.fill();

  // 近翼下垂折翼暗面（上抬折收时暗面加深，强化折翼立体转折）
  ctx.beginPath();
  ctx.moveTo(...p(-14.6, -24.6));
  ctx.quadraticCurveTo(...p(-20.0, -23.4), ...p(-24.2, -22.0));
  ctx.quadraticCurveTo(...p(-20.6, -19.6), ...p(-21.4, -17.0));
  ctx.quadraticCurveTo(...p(-17.2, -19.6), ...p(-14.6, -24.6));
  ctx.closePath();
  ctx.fillStyle = `rgba(34, 20, 14, ${(0.16 + Math.max(0, -w.spread) * 0.14).toFixed(3)})`;
  ctx.fill();

  // 近翼弧形翼指骨筋（沿三段关节弧度自然弯折鞭甩）
  const wrist = p(-3.6, -29.6);
  const nearCurves: ReadonlyArray<readonly [number, number, number, number]> = [
    [-13.8, -29.4, -24.6, -22.2],
    [-13.0, -23.8, -21.4, -17.0],
    [-10.8, -21.0, -16.8, -13.8],
    [-7.8, -19.6, -11.1, -12.0],
  ];
  for (const [cx, cy, tx, ty] of nearCurves) {
    const cp = p(cx, cy);
    const tp = p(tx, ty);
    ctx.beginPath();
    ctx.moveTo(wrist[0], wrist[1]);
    ctx.quadraticCurveTo(cp[0], cp[1], tp[0], tp[1]);
    ctx.strokeStyle = m.scaleDeep;
    ctx.lineWidth = 0.78;
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(wrist[0] - 0.12, wrist[1] - 0.14);
    ctx.quadraticCurveTo(cp[0], cp[1] - 0.16, tp[0], tp[1]);
    ctx.strokeStyle = m.scaleLit;
    ctx.lineWidth = 0.36;
    ctx.stroke();
  }

  // 近翼健壮前缘翼臂骨（受光脊线鲜明）
  poly(ctx, [
    p(-2.5, -11.4), p(-1.0, -12.1), p(-6.8, -20.6), p(-2.9, -29.8),
    p(-4.1, -30.2), p(-8.5, -20.6),
  ], m.scaleMid, m.edge, 0.5);
  const eb = p(-7.8, -20.6);
  const wr = p(-3.7, -29.6);
  strokeSeg(ctx, eb[0], eb[1], wr[0], wr[1], m.scaleLit, 0.62);

  // 近翼肩部肌肉衔接护鳞（锚定肩关节）
  poly(ctx, [
    [-3.0, -12.4], [-0.8, -12.2], [-1.4, -10.5], [-3.8, -10.8],
  ], m.scaleLit, m.edgeSoft, 0.42);

  // 近翼腕象牙弯爪
  poly(ctx, [
    p(-3.4, -29.8), p(-2.2, -31.6), p(-1.3, -30.1), p(-2.8, -29.1),
  ], m.hornLit, m.edge, 0.42);

  // 强力下拍瞬间的下洗风压气浪
  if (w.gust > 0.08) {
    const tip = p(-21.5, -16.8);
    drawWingGust(ctx, tip[0] + 4.5, tip[1] + 2.8, 7.6, 2.5, w.gust, 'rgba(255, 224, 178, 0.85)', -0.18);
  }
}

/**
 * 绘制 S 形甩动龙尾与矛形尾棘。
 */
function drawDragonTail(ctx: CanvasRenderingContext2D, m: FantasyMat): void {
  const tailGrad = ctx.createLinearGradient(-6.5, -11.5, -18.5, -11.8);
  tailGrad.addColorStop(0, m.scaleMid);
  tailGrad.addColorStop(0.55, m.scaleShade);
  tailGrad.addColorStop(1, m.scaleDeep);

  // 肌肉饱满渐细的 S 形尾干
  ctx.beginPath();
  ctx.moveTo(-6.2, -11.6);
  ctx.quadraticCurveTo(-11.4, -10.4, -14.8, -11.8);
  ctx.quadraticCurveTo(-17.4, -12.9, -19.2, -14.8);
  ctx.lineTo(-18.6, -13.6);
  ctx.quadraticCurveTo(-16.2, -11.2, -13.4, -9.8);
  ctx.quadraticCurveTo(-9.8, -8.3, -6.0, -9.4);
  ctx.closePath();
  ctx.fillStyle = tailGrad;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.54;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // 尾背受光鳞脊线
  ctx.beginPath();
  ctx.moveTo(-6.6, -11.3);
  ctx.quadraticCurveTo(-11.4, -10.1, -15.2, -11.7);
  ctx.strokeStyle = m.scaleLit;
  ctx.lineWidth = 0.65;
  ctx.stroke();

  // 尾腹暖骨鳞片节纹
  strokeSeg(ctx, -7.8, -9.3, -8.4, -10.4, m.bellyShade, 0.55);
  strokeSeg(ctx, -10.2, -9.1, -10.8, -10.2, m.bellyShade, 0.5);
  strokeSeg(ctx, -12.6, -9.6, -13.1, -10.6, m.bellyShade, 0.45);

  // 尾脊小骨棘
  poly(ctx, [[-8.6, -10.9], [-9.4, -12.2], [-10.0, -10.8]], m.hornMid, m.edgeSoft, 0.36);
  poly(ctx, [[-11.8, -10.8], [-12.8, -12.0], [-13.2, -11.0]], m.hornMid, m.edgeSoft, 0.36);

  // 尾部矛形倒钩尾刃
  poly(ctx, [
    [-17.4, -13.2], [-19.4, -16.4], [-21.2, -16.0], [-19.4, -13.8], [-20.0, -12.6],
  ], m.scaleLit, m.edge, 0.48);
  poly(ctx, [
    [-18.6, -13.8], [-21.0, -15.9], [-19.4, -14.2],
  ], m.scaleDeep);
}

/**
 * 绘制战龙后腿与向后流线收拢的猎鹰式利爪（符合高速空骑俯冲动力学）。
 */
function drawDragonLeg(
  ctx: CanvasRenderingContext2D,
  m: FantasyMat,
  near: boolean,
): void {
  const ox = near ? -3.4 : -5.8;
  const oy = near ? -9.4 : -9.6;
  const fillThigh = near ? m.scaleMid : m.scaleDeep;
  const fillShin = near ? m.scaleShade : m.scaleDeep;

  // 健壮大腿向后斜折
  poly(ctx, [
    [ox - 1.2, oy - 0.5], [ox + 1.5, oy - 0.1], [ox - 0.4, oy + 2.5], [ox - 2.6, oy + 1.8],
  ], fillThigh, m.edge, 0.48);
  if (near) {
    poly(ctx, [
      [ox - 1.0, oy - 0.3], [ox + 0.6, oy], [ox - 0.8, oy + 1.8], [ox - 1.9, oy + 1.3],
    ], m.scaleLit);
  }
  // 小腿顺气流向后收拢
  poly(ctx, [
    [ox - 2.2, oy + 1.5], [ox - 0.4, oy + 2.1], [ox - 2.6, oy + 4.3], [ox - 3.9, oy + 3.4],
  ], fillShin, m.edge, 0.46);

  // 三枚向后轻勾的象牙利爪（紧收利落，不显松散下垂）
  const fx = ox - 3.1;
  const fy = oy + 3.8;
  poly(ctx, [[fx - 0.2, fy - 0.3], [fx + 0.7, fy + 0.1], [fx + 1.5, fy + 1.3], [fx + 0.3, fy + 0.9]], m.hornLit, m.edge, 0.36);
  poly(ctx, [[fx - 0.6, fy + 0.1], [fx + 0.2, fy + 0.4], [fx + 0.2, fy + 1.9], [fx - 0.8, fy + 1.0]], m.hornLit, m.edge, 0.36);
  poly(ctx, [[fx - 0.9, fy - 0.1], [fx - 0.2, fy + 0.3], [fx - 1.6, fy + 1.3], [fx - 1.4, fy + 0.3]], m.hornMid, m.edge, 0.36);
}

/**
 * 绘制战龙强健前肢与撕裂前爪（四足双翼西方真龙体态，成对对称屈膝蓄势扑击）。
 */
function drawDragonFrontLeg(
  ctx: CanvasRenderingContext2D,
  m: FantasyMat,
  near: boolean,
): void {
  const ox = near ? 3.8 : 6.1;
  const oy = near ? -9.2 : -9.9;
  const fillUpper = near ? m.scaleMid : m.scaleDeep;
  const fillLower = near ? m.scaleShade : m.scaleDeep;
  const clawCol = near ? m.hornLit : m.hornMid;

  // 强壮上臂（自龙胸肌后下伸出，与后腿成对称呼应）
  poly(ctx, [
    [ox - 1.1, oy - 0.4], [ox + 1.4, oy + 0.1], [ox + 0.2, oy + 2.7], [ox - 1.8, oy + 2.0],
  ], fillUpper, m.edge, 0.48);
  if (near) {
    poly(ctx, [
      [ox - 0.9, oy - 0.2], [ox + 0.7, oy + 0.2], [-0.1 + ox, oy + 1.9], [ox - 1.3, oy + 1.5],
    ], m.scaleLit);
  }

  // 前折肌肉前臂（向前下方探抓，增强俯冲掠击气势）
  poly(ctx, [
    [ox - 1.4, oy + 1.8], [ox + 0.3, oy + 2.3], [ox + 2.5, oy + 3.8], [ox + 1.3, oy + 4.7], [ox - 1.5, oy + 3.0],
  ], fillLower, m.edge, 0.46);
  if (near) {
    strokeSeg(ctx, ox - 0.7, oy + 2.1, ox + 1.9, oy + 3.8, m.scaleLit, 0.48);
  }

  // 三枚张开弯曲的锋利象牙前爪（成扇形向前下抓握）
  const px = ox + 2.0;
  const py = oy + 4.2;
  // 上前主爪
  poly(ctx, [[px - 0.2, py - 0.5], [px + 1.0, py - 0.3], [px + 2.2, py + 0.6], [px + 0.7, py + 0.3]], clawCol, m.edge, 0.36);
  // 中锋利爪
  poly(ctx, [[px - 0.3, py - 0.1], [px + 0.7, py + 0.3], [px + 1.3, py + 1.7], [px + 0.0, py + 0.9]], clawCol, m.edge, 0.36);
  // 后勾拇爪
  poly(ctx, [[px - 0.7, py + 0.1], [px + 0.1, py + 0.5], [px - 0.4, py + 1.8], [px - 1.0, py + 0.8]], m.hornMid, m.edge, 0.36);
}

/**
 * 绘制战龙躯干、腹甲鳞片、阵营龙胸甲与鞍毯。
 */
function drawDragonBodyAndBarding(
  ctx: CanvasRenderingContext2D,
  pal: TeamClothPalette,
  m: FantasyMat,
): void {
  const bodyGrad = ctx.createLinearGradient(-4.0, -14.5, 4.0, -7.2);
  bodyGrad.addColorStop(0, m.scaleLit);
  bodyGrad.addColorStop(0.45, m.scaleMid);
  bodyGrad.addColorStop(0.82, m.scaleShade);
  bodyGrad.addColorStop(1, m.scaleDeep);

  // 饱满流线龙躯（宽阔胸肌 + 收紧腰腹）
  ctx.beginPath();
  ctx.moveTo(-7.2, -11.4);
  ctx.quadraticCurveTo(-2.6, -13.8, 3.8, -13.6);
  ctx.quadraticCurveTo(7.4, -12.8, 7.6, -10.0);
  ctx.quadraticCurveTo(6.8, -7.2, 2.2, -7.2);
  ctx.quadraticCurveTo(-3.4, -7.6, -7.0, -9.2);
  ctx.closePath();
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.6;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // 暖骨色龙腹甲节片（由胸骨延伸至后腹）
  ctx.beginPath();
  ctx.moveTo(6.8, -9.6);
  ctx.quadraticCurveTo(5.6, -7.4, 2.0, -7.3);
  ctx.quadraticCurveTo(-2.8, -7.7, -6.2, -9.0);
  ctx.quadraticCurveTo(-2.4, -9.2, 2.4, -8.8);
  ctx.quadraticCurveTo(5.2, -8.8, 6.8, -9.6);
  ctx.closePath();
  ctx.fillStyle = m.bellyMid;
  ctx.fill();
  ctx.strokeStyle = m.edgeSoft;
  ctx.lineWidth = 0.42;
  ctx.stroke();

  // 腹鳞横节线
  strokeSeg(ctx, 4.6, -8.9, 3.8, -7.4, m.bellyShade, 0.48);
  strokeSeg(ctx, 2.4, -8.8, 1.8, -7.4, m.bellyShade, 0.48);
  strokeSeg(ctx, 0.1, -8.9, -0.5, -7.7, m.bellyShade, 0.46);
  strokeSeg(ctx, -2.4, -9.0, -2.9, -8.1, m.bellyShade, 0.44);

  // 战龙重装胸甲（阵营底色 + 锻钢弧面护胸 + 金色饰边）
  const chestGrad = ctx.createLinearGradient(3.0, -13.0, 7.6, -8.4);
  chestGrad.addColorStop(0, m.steelLit);
  chestGrad.addColorStop(0.5, m.steelMid);
  chestGrad.addColorStop(1, m.steelShade);
  poly(ctx, [
    [3.0, -13.0], [6.4, -12.2], [7.8, -10.2], [6.4, -8.2], [3.6, -8.8], [2.4, -11.0],
  ], chestGrad, m.edge, 0.56);
  // 胸甲阵营纹章嵌板
  poly(ctx, [
    [4.0, -12.1], [6.3, -11.5], [7.0, -10.1], [5.8, -8.9], [4.0, -9.6],
  ], pal.mid, m.goldMid, 0.5);
  poly(ctx, [
    [4.1, -12.0], [5.5, -11.6], [5.6, -9.8], [4.1, -9.7],
  ], pal.lit);

  // 骑士团阵营龙鞍披巾（垂于龙胁，强化 1x 敌我识别）
  poly(ctx, [
    [-4.6, -13.3], [2.8, -13.3], [3.2, -9.2], [0.8, -8.4], [-2.2, -8.5], [-4.8, -9.6],
  ], pal.mid, m.edge, 0.54);
  poly(ctx, [
    [-4.4, -13.1], [-0.4, -13.1], [-0.8, -8.7], [-4.5, -9.5],
  ], pal.lit);
  poly(ctx, [
    [0.8, -13.1], [2.6, -13.1], [3.0, -9.3], [0.9, -8.6],
  ], pal.shade);
  // 鞍披巾下摆金线滚边
  ctx.beginPath();
  ctx.moveTo(-4.6, -9.7);
  ctx.lineTo(-2.1, -8.7);
  ctx.lineTo(0.8, -8.6);
  ctx.lineTo(3.0, -9.4);
  ctx.strokeStyle = m.goldLit;
  ctx.lineWidth = 0.65;
  ctx.stroke();

  // 龙鞍紧束皮肚带与铜扣
  strokeSeg(ctx, -0.6, -13.2, -0.8, -7.8, m.leatherDark, 1.05);
  strokeSeg(ctx, -0.7, -13.2, -0.9, -8.0, m.leatherLit, 0.35);
  poly(ctx, [[-1.3, -10.6], [-0.1, -10.6], [-0.1, -9.7], [-1.3, -9.7]], m.goldMid, m.edgeSoft, 0.35);
}

/**
 * 绘制强健 S 形龙颈、战龙护额龙头、双角、微炽龙口与缰绳。
 */
function drawDragonNeckAndHead(
  ctx: CanvasRenderingContext2D,
  pal: TeamClothPalette,
  m: FantasyMat,
): void {
  // 1. 强壮 S 形龙颈（实心嵌入龙肩胸肌）
  const neckGrad = ctx.createLinearGradient(5.2, -17.0, 10.6, -11.4);
  neckGrad.addColorStop(0, m.scaleLit);
  neckGrad.addColorStop(0.5, m.scaleMid);
  neckGrad.addColorStop(1, m.scaleDeep);

  ctx.beginPath();
  ctx.moveTo(4.0, -13.0);
  ctx.quadraticCurveTo(6.4, -16.8, 10.2, -18.0);
  ctx.lineTo(11.6, -15.2);
  ctx.quadraticCurveTo(9.4, -13.0, 7.2, -10.0);
  ctx.closePath();
  ctx.fillStyle = neckGrad;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.56;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // 颈腹暖骨喉鳞甲
  ctx.beginPath();
  ctx.moveTo(11.2, -15.4);
  ctx.quadraticCurveTo(9.4, -13.4, 7.2, -10.2);
  ctx.lineTo(6.4, -10.8);
  ctx.quadraticCurveTo(8.5, -13.6, 10.2, -15.6);
  ctx.closePath();
  ctx.fillStyle = m.bellyLit;
  ctx.fill();
  strokeSeg(ctx, 9.6, -14.8, 10.4, -14.2, m.bellyShade, 0.44);
  strokeSeg(ctx, 8.6, -13.5, 9.5, -12.9, m.bellyShade, 0.44);
  strokeSeg(ctx, 7.6, -12.1, 8.5, -11.5, m.bellyShade, 0.44);

  // 颈背骨刺脊（3 枚向后斜刺的硬角）
  poly(ctx, [[5.4, -14.8], [4.5, -16.2], [6.4, -15.6]], m.hornMid, m.edgeSoft, 0.36);
  poly(ctx, [[6.9, -16.2], [6.2, -17.6], [8.0, -16.8]], m.hornLit, m.edgeSoft, 0.36);
  poly(ctx, [[8.4, -17.2], [7.9, -18.6], [9.6, -17.7]], m.hornLit, m.edgeSoft, 0.36);

  // 2. 远侧与近侧修长后掠龙角
  poly(ctx, [
    [10.2, -18.2], [7.4, -21.2], [6.4, -21.4], [8.9, -18.1],
  ], m.hornShade, m.edge, 0.44);
  poly(ctx, [
    [11.2, -18.4], [8.4, -21.9], [7.3, -22.2], [10.0, -18.0],
  ], m.hornLit, m.edge, 0.48);
  poly(ctx, [
    [9.4, -20.5], [7.4, -22.1], [8.4, -21.6],
  ], m.hornShade);

  // 3. 微张咆哮龙口（锋利下颚 + 严格收束于口腔内部的炽焰微息，避免溢出鼻尖）
  poly(ctx, [
    [10.8, -15.4], [16.0, -13.9], [14.9, -13.1], [10.6, -14.3],
  ], m.scaleShade, m.edge, 0.48);
  // 口腔深处克制炽息
  poly(ctx, [
    [11.8, -15.2], [14.8, -14.6], [14.3, -14.0], [11.6, -14.5],
  ], m.emberCore);

  // 4. 凶猛棱角修长龙头上颚
  const headGrad = ctx.createLinearGradient(10.0, -18.8, 17.4, -14.8);
  headGrad.addColorStop(0, m.scaleLit);
  headGrad.addColorStop(0.55, m.scaleMid);
  headGrad.addColorStop(1, m.scaleShade);
  poly(ctx, [
    [9.6, -17.9], [12.5, -18.7], [17.4, -16.1], [16.9, -14.9],
    [12.4, -15.4], [10.2, -15.2],
  ], headGrad, m.edge, 0.54);

  // 上下颚细锐白獠牙（咬合凶悍）
  poly(ctx, [[15.6, -15.1], [16.1, -14.1], [15.1, -15.1]], m.hornLit);
  poly(ctx, [[13.8, -15.2], [14.1, -14.4], [13.3, -15.3]], m.hornLit);
  poly(ctx, [[14.5, -14.0], [14.9, -14.7], [14.0, -14.1]], m.hornLit);

  // 5. 战龙锻钢护额面甲（Chamfron）+ 阵营纹章额饰 + 金鼻脊
  poly(ctx, [
    [10.4, -18.1], [12.6, -18.7], [16.3, -16.6], [15.5, -15.8], [11.8, -17.3],
  ], m.steelLit, m.edge, 0.46);
  poly(ctx, [
    [11.2, -17.9], [12.8, -18.3], [14.8, -17.2], [12.4, -17.3],
  ], pal.mid);
  strokeSeg(ctx, 12.2, -18.4, 16.0, -16.4, m.goldLit, 0.5);

  // 锐利琥珀金龙目（眉骨压低显凶悍）
  poly(ctx, [
    [12.0, -17.0], [13.2, -17.2], [12.8, -16.4], [11.9, -16.5],
  ], m.eyeGlow, m.edge, 0.34);

  // 鼻孔与颊部后掠小骨刺
  poly(ctx, [[10.6, -16.4], [9.2, -15.4], [10.8, -15.5]], m.hornMid, m.edgeSoft, 0.36);

  // 6. 钢环皮笼头与飞扬缰绳（连向骑手左手）
  strokeSeg(ctx, 11.4, -15.3, 12.6, -17.4, m.leatherDark, 0.62);
  ctx.beginPath();
  ctx.moveTo(11.6, -15.6);
  ctx.quadraticCurveTo(7.4, -15.6, 3.4, -17.0);
  ctx.strokeStyle = m.leatherDark;
  ctx.lineWidth = 0.68;
  ctx.stroke();
}

/**
 * 绘制高背龙鞍、全覆板甲精锐龙骑士、翼盔、披风与重型龙骑枪。
 */
function drawDragonKnight(
  ctx: CanvasRenderingContext2D,
  pal: TeamClothPalette,
  m: FantasyMat,
): void {
  // 1. 迎风猎猎飞扬的骑士团战袍短披风（收束于双翼 V 形翼谷之间，自然飘扬不被近翼遮断）
  ctx.beginPath();
  ctx.moveTo(-1.8, -19.2);
  ctx.quadraticCurveTo(-4.6, -19.5, -7.2, -17.8);
  ctx.quadraticCurveTo(-5.8, -16.4, -7.0, -15.0);
  ctx.quadraticCurveTo(-4.4, -15.2, -2.0, -14.5);
  ctx.closePath();
  ctx.fillStyle = pal.mid;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.5;
  ctx.lineJoin = 'round';
  ctx.stroke();
  // 披风西北受光翻折亮面 & 背光褶皱
  ctx.beginPath();
  ctx.moveTo(-1.8, -19.0);
  ctx.quadraticCurveTo(-4.4, -19.2, -6.7, -17.8);
  ctx.quadraticCurveTo(-4.6, -17.3, -2.0, -17.0);
  ctx.closePath();
  ctx.fillStyle = pal.lit;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-2.6, -16.4);
  ctx.quadraticCurveTo(-4.8, -16.2, -6.6, -15.2);
  ctx.quadraticCurveTo(-4.2, -15.4, -2.2, -14.7);
  ctx.closePath();
  ctx.fillStyle = pal.shade;
  ctx.fill();

  // 2. 高背战龙皮钢鞍（牢固卡住骑手腰胯）
  poly(ctx, [
    [-4.1, -13.2], [-3.6, -15.5], [-2.1, -15.2], [-2.0, -13.2],
  ], m.leatherDark, m.edge, 0.5);
  poly(ctx, [
    [-3.9, -15.4], [-2.2, -15.1], [-2.2, -14.5], [-3.8, -14.8],
  ], m.steelMid);
  // 前鞍桥护甲
  poly(ctx, [
    [1.6, -13.2], [2.7, -15.0], [3.5, -14.2], [2.7, -12.8],
  ], m.leatherDark, m.edge, 0.48);
  strokeSeg(ctx, 2.2, -14.6, 3.2, -14.1, m.goldMid, 0.55);

  // 3. 骑手左臂（前伸紧握龙缰）
  poly(ctx, [
    [1.2, -18.8], [2.6, -18.2], [4.2, -17.2], [3.4, -16.2], [1.4, -17.4],
  ], m.steelShade, m.edge, 0.46);
  ctx.beginPath();
  ctx.arc(3.7, -16.8, 0.85, 0, Math.PI * 2);
  ctx.fillStyle = m.steelMid;
  ctx.fill();

  // 4. 骑手全钢护腿与马刺战靴（稳跨鞍蹬）
  poly(ctx, [
    [-1.8, -14.2], [0.8, -14.0], [2.2, -12.2], [0.4, -11.4], [-1.8, -12.8],
  ], m.steelMid, m.edge, 0.5);
  poly(ctx, [
    [-1.4, -14.0], [0.5, -13.8], [1.6, -12.4], [0.3, -12.2],
  ], m.steelLit);
  // 护膝与小腿胫甲 + 铁马镫
  poly(ctx, [
    [0.5, -11.8], [2.1, -12.1], [1.4, -9.2], [-0.1, -9.4],
  ], m.steelShade, m.edge, 0.48);
  poly(ctx, [
    [0.7, -11.8], [1.5, -11.9], [1.0, -9.4], [0.3, -9.5],
  ], m.steelLit);
  poly(ctx, [
    [-0.2, -9.5], [1.6, -9.3], [2.2, -8.5], [-0.1, -8.6],
  ], m.steelDark, m.edge, 0.42);

  // 5. 骑手前倾精锐板甲躯干 + 阵营战袍罩衣
  const lean = 0.9;
  const cuirassGrad = ctx.createLinearGradient(-2.4 + lean, -19.8, 2.4 + lean, -14.2);
  cuirassGrad.addColorStop(0, m.steelLit);
  cuirassGrad.addColorStop(0.55, m.steelMid);
  cuirassGrad.addColorStop(1, m.steelShade);

  // 胸甲与下摆护裙（实心落在腰鞍上）
  poly(ctx, [
    [-2.4 + lean, -19.6], [2.3 + lean, -19.1], [1.8, -13.9], [-2.2, -14.1],
  ], cuirassGrad, m.edge, 0.56);
  // 胸口阵营纹章罩衣块面 + 金腰带
  poly(ctx, [
    [-1.2 + lean, -18.8], [1.6 + lean, -18.5], [1.3, -14.4], [-1.3, -14.6],
  ], pal.mid);
  poly(ctx, [
    [-1.1 + lean, -18.7], [0.3 + lean, -18.6], [0.1, -14.5], [-1.2, -14.6],
  ], pal.lit);
  // 胸甲斜交叉金纹带
  strokeSeg(ctx, -1.6 + lean, -19.1, 1.4, -15.0, m.goldLit, 0.55);
  poly(ctx, [[-2.3, -14.8], [1.9, -14.5], [1.9, -13.8], [-2.3, -14.0]], m.leatherDark, m.edgeSoft, 0.35);
  poly(ctx, [[-0.4, -14.7], [0.6, -14.6], [0.6, -13.9], [-0.4, -14.0]], m.goldLit);

  // 6. 实心锻钢高领护颈（Gorget）——彻底杜绝浮空头颅！
  poly(ctx, [
    [-1.3 + lean, -20.6], [1.5 + lean, -20.4], [1.8 + lean, -19.0], [-1.6 + lean, -19.1],
  ], m.steelShade, m.edge, 0.48);
  poly(ctx, [
    [-1.2 + lean, -20.5], [0.2 + lean, -20.4], [0.2 + lean, -19.2], [-1.4 + lean, -19.2],
  ], m.steelLit);

  // 7. 龙骑兵标志性尖顶面甲翼盔（Dragoon Winged Armet Helm，严密扣合护颈）
  const hx = lean + 0.25;
  const hy = -22.2;
  // 头盔阵营顶翎（向后飞舞）
  ctx.beginPath();
  ctx.moveTo(hx - 0.1, hy - 2.0);
  ctx.quadraticCurveTo(hx - 2.8, hy - 2.9, hx - 5.4, hy - 1.2);
  ctx.quadraticCurveTo(hx - 3.6, hy - 0.8, hx - 4.8, hy + 0.3);
  ctx.quadraticCurveTo(hx - 2.2, hy - 0.4, hx - 0.4, hy - 0.8);
  ctx.closePath();
  ctx.fillStyle = pal.mid;
  ctx.fill();
  ctx.strokeStyle = m.edgeSoft;
  ctx.lineWidth = 0.42;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(hx - 0.2, hy - 1.9);
  ctx.quadraticCurveTo(hx - 2.5, hy - 2.6, hx - 4.7, hy - 1.3);
  ctx.quadraticCurveTo(hx - 2.4, hy - 1.4, hx - 0.3, hy - 1.2);
  ctx.closePath();
  ctx.fillStyle = pal.lit;
  ctx.fill();

  // 盔壳主体（流线尖喙全覆钢盔，直接向下压入护颈）
  const helmGrad = ctx.createLinearGradient(hx - 2.0, hy - 2.4, hx + 2.2, hy + 1.8);
  helmGrad.addColorStop(0, m.steelLit);
  helmGrad.addColorStop(0.55, m.steelMid);
  helmGrad.addColorStop(1, m.steelShade);
  poly(ctx, [
    [hx - 1.9, hy - 0.6],
    [hx - 1.6, hy - 2.0],
    [hx + 0.1, hy - 2.5],
    [hx + 1.6, hy - 1.5],
    [hx + 2.4, hy + 0.1], // 尖喙面甲前突
    [hx + 1.2, hy + 1.7], // 下颚紧扣护颈
    [hx - 1.4, hy + 1.7],
  ], helmGrad, m.edge, 0.54);
  // 头盔前额高光与面甲眼缝
  strokeSeg(ctx, hx + 0.3, hy - 0.3, hx + 2.0, hy - 0.1, m.steelDark, 0.68);
  strokeSeg(ctx, hx - 0.2, hy - 2.2, hx + 1.5, hy - 1.3, m.goldLit, 0.42);

  // 龙翼形盔侧耳饰（左右对称后掠小钢翼）
  poly(ctx, [
    [hx - 0.4, hy - 0.5], [hx - 3.0, hy - 2.6], [hx - 2.2, hy - 1.1], [hx - 2.8, hy - 0.4], [hx - 0.6, hy + 0.4],
  ], m.steelLit, m.edge, 0.44);
  strokeSeg(ctx, hx - 0.6, hy - 0.3, hx - 2.6, hy - 2.2, m.goldMid, 0.4);

  // 8. 骑手身侧纹章鸢形盾（扣于左胯/鞍侧，增加骑士团威严）
  poly(ctx, [
    [0.8, -16.8], [3.3, -16.6], [3.1, -13.8], [1.8, -12.0], [0.6, -13.9],
  ], pal.mid, m.steelLit, 0.72);
  poly(ctx, [
    [1.0, -16.5], [2.1, -16.5], [1.9, -12.5], [0.8, -14.0],
  ], pal.lit);
  // 盾面金龙纹十字线
  strokeSeg(ctx, 1.95, -16.1, 1.85, -12.7, m.goldLit, 0.5);
  strokeSeg(ctx, 1.1, -15.0, 2.9, -14.9, m.goldLit, 0.5);

  // 9. 重型夹持式龙骑枪 + 燕尾长战旗（冲锋核心标志！抬高枪线完全避开龙头与双角，剪影零重叠）
  const lx0 = -4.0;
  const ly0 = -16.2;
  const lx1 = 18.8;
  const ly1 = -23.2;
  const dx = lx1 - lx0;
  const dy = ly1 - ly0;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const nx = -uy;
  const ny = ux;

  // 骑枪燕尾长战旗（系于枪颈上方净空区，迎风流畅后飘，彻底不挡龙头）
  const px0 = lx1 - ux * 1.4;
  const py0 = ly1 - uy * 1.4;
  poly(ctx, [
    [px0, py0 + 0.25],
    [px0 - ux * 6.4 + nx * 0.9, py0 - uy * 6.4 + ny * 0.9],
    [px0 - ux * 4.6 + nx * 1.9, py0 - uy * 4.6 + ny * 1.9],
    [px0 - ux * 7.2 + nx * 2.9, py0 - uy * 7.2 + ny * 2.9],
    [px0 - ux * 0.5 + nx * 1.4, py0 - uy * 0.5 + ny * 1.4],
  ], pal.mid, m.edge, 0.44);
  poly(ctx, [
    [px0, py0 + 0.3],
    [px0 - ux * 5.8 + nx * 1.0, py0 - uy * 5.8 + ny * 1.0],
    [px0 - ux * 4.4 + nx * 1.6, py0 - uy * 4.4 + ny * 1.6],
    [px0 - ux * 0.35 + nx * 1.0, py0 - uy * 0.35 + ny * 1.0],
  ], pal.lit);
  // 旗边金线
  strokeSeg(
    ctx,
    px0 - ux * 0.2 + nx * 0.4,
    py0 - uy * 0.2 + ny * 0.4,
    px0 - ux * 5.6 + nx * 1.0,
    py0 - uy * 5.6 + ny * 1.0,
    m.goldLit,
    0.38,
  );

  // 锥形锻钢龙骑枪杆（后粗前细 + 金属反光）
  poly(ctx, [
    [lx0 + nx * 0.65, ly0 + ny * 0.65],
    [lx1 + nx * 0.34, ly1 + ny * 0.34],
    [lx1 - nx * 0.34, ly1 - ny * 0.34],
    [lx0 - nx * 0.65, ly0 - ny * 0.65],
  ], m.steelMid, m.edge, 0.48);
  strokeSeg(
    ctx,
    lx0 - nx * 0.22,
    ly0 - ny * 0.22,
    lx1 - nx * 0.14,
    ly1 - ny * 0.14,
    m.steelLit,
    0.44,
  );

  // 骑士重骑枪标志圆锥护手（Vamplate，置于握持点前方，严密贴合枪轴）
  const tVamp = 0.29;
  const vx = lx0 + dx * tVamp;
  const vy = ly0 + dy * tVamp;
  poly(ctx, [
    [vx - ux * 0.6 - nx * 1.75, vy - uy * 0.6 - ny * 1.75],
    [vx + ux * 2.5, vy + uy * 2.5],
    [vx - ux * 0.6 + nx * 1.75, vy - uy * 0.6 + ny * 1.75],
  ], m.steelLit, m.edge, 0.48);
  poly(ctx, [
    [vx - ux * 0.6, vy - uy * 0.6],
    [vx + ux * 2.4, vy + uy * 2.4],
    [vx - ux * 0.6 + nx * 1.6, vy - uy * 0.6 + ny * 1.6],
  ], m.steelShade);
  strokeSeg(
    ctx,
    vx - ux * 0.5 - nx * 1.65,
    vy - uy * 0.5 - ny * 1.65,
    vx - ux * 0.5 + nx * 1.65,
    vy - uy * 0.5 + ny * 1.65,
    m.goldLit,
    0.52,
  );

  // 菱形锋利龙骑枪尖
  const tipX = lx1 + ux * 4.4;
  const tipY = ly1 + uy * 4.4;
  poly(ctx, [
    [lx1 - ux * 0.3, ly1 - uy * 0.3],
    [lx1 + ux * 1.0 - nx * 1.02, ly1 + uy * 1.0 - ny * 1.02],
    [tipX, tipY],
    [lx1 + ux * 1.0 + nx * 1.02, ly1 + uy * 1.0 + ny * 1.02],
  ], m.steelShade, m.edge, 0.46);
  poly(ctx, [
    [lx1 - ux * 0.2, ly1 - uy * 0.2],
    [lx1 + ux * 1.0 - nx * 0.96, ly1 + uy * 1.0 - ny * 0.96],
    [tipX, tipY],
  ], m.steelLit);

  // 10. 近侧层叠板甲肩铠（Pauldron）与夹枪右臂铁手套（画在枪杆之上，确保稳固握持）
  poly(ctx, [
    [-2.5 + lean, -19.8], [0.2 + lean, -19.6], [0.4 + lean, -17.3], [-2.7 + lean, -17.6],
  ], m.steelLit, m.edge, 0.52);
  poly(ctx, [
    [-1.2 + lean, -19.6], [0.1 + lean, -19.5], [0.3 + lean, -17.4], [-1.0 + lean, -17.5],
  ], m.steelMid);
  // 肩甲金线滚边
  strokeSeg(ctx, -2.5 + lean, -17.8, 0.2 + lean, -17.5, m.goldLit, 0.5);

  // 夹持骑枪的右臂护臂与铁手套（精准咬合新枪轴）
  const gripX = lx0 + dx * 0.22;
  const gripY = ly0 + dy * 0.22;
  poly(ctx, [
    [-1.8 + lean, -17.7], [-0.2 + lean, -17.4], [gripX + 0.6, gripY - 0.2], [gripX - 0.1, gripY + 1.0], [-1.9 + lean, -16.3],
  ], m.steelMid, m.edge, 0.46);
  poly(ctx, [
    [gripX - 0.7, gripY - 0.7], [gripX + 0.9, gripY - 0.9], [gripX + 1.0, gripY + 0.5], [gripX - 0.6, gripY + 0.7],
  ], m.steelLit, m.edge, 0.44);
}

/* =========================================================================
   1. 龙骑兵（dragoon-rider · 奇想·骑士团 · 时代 4 · 265 金）
   飞行 / 冲锋 / 溅射：全覆板甲翼盔重骑士驾驭重甲黑曜战龙俯冲突击
   ========================================================================= */
function paintDragoonRider(
  ctx: CanvasRenderingContext2D,
  pal: TeamClothPalette,
  opts: AngledUnitPaintOpts,
): void {
  const m = getFantasyMat(opts.dim);
  const f = opts.pose?.joints?.front;
  const w = wingStroke(opts, 2.6, 0.3, 1.15);
  const dive = f ? (f.strike - f.load) * 0.14 : 0;
  ctx.save();
  ctx.scale(opts.facing, 1);

  // 1. 地面展翼投影（随振翅升力微缩微放，建立真实腾空重量感）
  ctx.save();
  ctx.scale(w.shadowScale, w.shadowScale);
  drawDragonGroundShadow(ctx, opts.airborne);
  ctx.restore();

  ctx.save();
  ctx.translate(f ? (f.strike - f.load) * 3.4 : 0, w.lift);
  ctx.rotate(dive + w.pitch);

  // 2. 远侧高举龙翼（三段关节同步振翅：高举收拢 -> 展翼压风 -> 下扫越胁）
  drawFarWing(ctx, m, w);

  // 3. 动态 S 形龙尾与尾棘
  ctx.save();
  ctx.translate(-7.5, -10.0);
  ctx.rotate(Math.sin(w.ph - 1.1) * 0.08);
  ctx.translate(7.5, 10.0);
  drawDragonTail(ctx, m);
  ctx.restore();

  // 4. 远侧后爪与远侧前爪（四足对称底层）
  drawDragonLeg(ctx, m, false);
  drawDragonFrontLeg(ctx, m, false);

  // 5. 战龙肌肉躯干 + 腹甲鳞片 + 阵营胸甲与龙鞍披巾
  drawDragonBodyAndBarding(ctx, pal, m);

  // 6. 强健 S 形龙颈 + 护额龙头 + 龙角与缰绳
  ctx.save();
  ctx.translate(7.2, -13.0);
  ctx.rotate(-w.stroke * 0.04 + dive * 0.45);
  ctx.translate(-7.2, 13.0);
  drawDragonNeckAndHead(ctx, pal, m);
  magicGlow(ctx, opts, 14.2, -18.2, 3.0, m.emberCore, 0.8);
  ctx.restore();

  // 7. 近侧前爪（从龙胸肌侧自然探出，位于骑手马镫前方）
  drawDragonFrontLeg(ctx, m, true);

  // 8. 精锐龙骑士（高背龙鞍 + 披风 + 全覆板甲 + 实心护颈翼盔 + 纹章盾 + 重型龙骑枪与燕尾旗）
  ctx.save();
  if (f) ctx.translate((f.strike - f.load) * 2.2, 0);
  drawDragonKnight(ctx, pal, m);
  ctx.restore();

  // 9. 近侧收拢后爪与近侧对称宏大龙翼（与远翼同向同步，爆发下拍横扫）
  drawDragonLeg(ctx, m, true);
  drawNearWing(ctx, m, w);

  ctx.restore();
  ctx.restore();
}

export const FANTASY_UNIT_SPECS: Readonly<Record<string, Era1UnitSpec>> = {
  ...FANTASY_ERA1_UNIT_SPECS,
  ...FANTASY_ERA2A_UNIT_SPECS,
  ...FANTASY_ERA2B_UNIT_SPECS,
  ...FANTASY_ERA3A_UNIT_SPECS,
  ...FANTASY_ERA3B_UNIT_SPECS,
  ...FANTASY_ERA4_UNIT_SPECS,
  ...FANTASY_ERA56_UNIT_SPECS,
  'dragoon-rider': {
    paint: paintDragoonRider,
    ringRx: 12.6,
    ringRy: 5.0,
    barY: 3.6,
    hitTop: 34,
  },
};
