/**
 * 时代军备（era-arms）· 时代 6（信息化时代）扩展兵种斜俯视 3D 微缩绘制（空军 / 海军 / 主战重装与火力篇，7 个）。
 *
 * 与 E6 本体 `angled-units-era6.ts` 共用洁净银白铝塑、蔚蓝幕墙玻璃、现代哑光灰绿复合装甲、
 * 雷达青光与导航橙灯语言，不改动本体一像素：
 * - 1. cnt_heli      武装直升机（悬空落影 + 巨大顶置四叶主旋翼 + 长弓雷达球 + 阶梯蓝玻璃串列座舱 + 导弹短翼）
 * - 2. cnt_uav       察打无人机（银白大展弦比平直/微掠长翼 + 倒 V 蝶尾 + 机腹青光光电球 + 翼下精确制导导弹）
 * - 3. cnt_destroyer 导弹驱逐舰（水面隐身内倾舰体 + 前甲板垂发单元格栅 + 相控阵雷达舰桥 + 综合隐身桅杆 + 舰尾停机坪）
 * - 4. cnt_mbt       主战坦克（超宽反应装甲块侧裙 + 巨型箭镞楔形重装甲炮塔 + 遥控武器站 + 125mm 长滑膛炮）
 * - 5. cnt_sph       自行榴弹炮（8×8 轮式高机动卡车炮 + 装甲驾驶室 + 液压驻锄 + 后置超长 52 倍径自动榴弹炮）
 * - 6. cnt_mlrs      远程火箭炮（重型装甲卡车底盘 + 后置大仰角模块化多管发射箱格栅与橙红火箭弹头）
 * - 7. cnt_sam       防空导弹营（战术越野发射车 + 陡峭 65° 四联银白圆筒导弹发射筒 + 侧置相控阵火控雷达板）
 */

import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';
import { hasGroundProjection } from './combat-reaction.ts';
import { flutter, settle } from './idle.ts';
import { trainGun, wheelMark } from './combat-steam.ts';
import { headlight, tread } from './combat-modern.ts';
import { beaconPulse, rotorPhase } from './combat-info.ts';

export interface Era6ModMat {
  edge: string;
  whiteTop: string;
  whiteLit: string;
  whiteMid: string;
  whiteShade: string;
  glassLit: string;
  glassMid: string;
  glassShade: string;
  armorLit: string;
  armorMid: string;
  armorShade: string;
  armorDark: string;
  navalLit: string;
  navalMid: string;
  navalShade: string;
  specLit: string;
  specMid: string;
  specDark: string;
  asphalt: string;
  gunDark: string;
  gunMid: string;
  steelLit: string;
  steelMid: string;
  cyanGlow: string;
  amber: string;
  redTip: string;
  skinLit: string;
  skinShade: string;
  foam: string;
}

export function getEra6ModMat(dim: boolean): Era6ModMat {
  return {
    edge: dim ? 'rgba(38, 42, 46, 0.62)' : 'rgba(26, 32, 38, 0.78)',
    whiteTop: dim ? '#bcc3c8' : '#e8f0f6',
    whiteLit: dim ? '#aab2b8' : '#d0dce5',
    whiteMid: dim ? '#90989e' : '#aebcc7',
    whiteShade: dim ? '#70777d' : '#80919e',
    glassLit: dim ? '#8da3b0' : '#74bee2',
    glassMid: dim ? '#6f8491' : '#4a8eb8',
    glassShade: dim ? '#50616b' : '#2f6182',
    armorLit: dim ? '#8c928e' : '#8d9a90',
    armorMid: dim ? '#6e7470' : '#637168',
    armorShade: dim ? '#4d524f' : '#414c46',
    armorDark: dim ? '#3a3e3c' : '#2e3632',
    navalLit: dim ? '#b0b6bc' : '#c0cdd7',
    navalMid: dim ? '#899096' : '#8f9fad',
    navalShade: dim ? '#62686e' : '#5e6f7f',
    specLit: dim ? '#6b7075' : '#56606b',
    specMid: dim ? '#4f5459' : '#3a424b',
    specDark: dim ? '#36393c' : '#242930',
    asphalt: dim ? '#4e5256' : '#505b66',
    gunDark: dim ? '#383b3e' : '#262c32',
    gunMid: dim ? '#55595e' : '#4a535c',
    steelLit: dim ? '#bfc5c9' : '#dce4ea',
    steelMid: dim ? '#92999e' : '#9aa8b3',
    cyanGlow: dim ? '#9ec0c7' : '#62e0f5',
    amber: dim ? '#c7ba8b' : '#ebb846',
    redTip: dim ? '#9c8a86' : '#d95342',
    skinLit: dim ? '#c9bfb2' : '#e6be96',
    skinShade: dim ? '#a3998d' : '#bc8f66',
    foam: dim ? 'rgba(210, 214, 218, 0.50)' : 'rgba(236, 248, 255, 0.80)',
  };
}

export function e6Poly(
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

export function e6Seg(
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

export function e6Shadow(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number): void {
  if (hasGroundProjection(ctx)) return;
  ctx.fillStyle = 'rgba(20, 25, 30, 0.34)';
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0.14, 0, Math.PI * 2);
  ctx.fill();
}

function drawE6WaterWake(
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
   1. 武装直升机（cnt_heli · 520 金 · 攻 58 · 射程 5 · 移 5）：
   阿帕奇/武直-10 现代重型武装直升机——底部地面悬空阴影 + 修长棱角机身与阶梯蓝玻璃串列座舱
   + 机首光电球与 30mm 机炮 + 挂满火箭巢/导弹的短翼 + 细长尾梁尾桨 + 巨大旋转四叶主旋翼与顶置长弓雷达！
   ========================================================================= */
export function paintCntHeli(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra6ModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  // 地面低暗投影（与高悬机身拉开 10px 悬空感）
  e6Shadow(ctx, 0.4, 2.0, 11.8, 3.6);
  const spin = rotorPhase(opts, 12);
  const hover = opts.idle ? Math.sin(opts.idle.wheel * 2.2) * 0.9 : opts.march ? Math.sin(opts.march.travel * 0.28) * 0.65 : 0;
  const pitch = (opts.pose?.turn ?? 0) * 0.32 + (opts.march ? 0.08 : 0) + (opts.idle ? opts.idle.sway * 0.025 : 0);

  ctx.save();
  ctx.translate(-(opts.pose?.kick ?? 0) * 0.7, -11.4 + hover);
  if (pitch) ctx.rotate(pitch);

  // 远侧武器挂架短翼与挂弹
  e6Poly(ctx, [[0.8, -4.6], [6.6, -7.8], [9.4, -7.0], [3.6, -3.4]], m.armorShade, m.edge, 0.55);

  // 细长尾梁 + 后掠垂尾 + 旋转尾桨圆晕
  e6Poly(ctx, [[-14.6, -6.2], [-4.2, -3.6], [-4.2, -0.4], [-14.2, -4.4]], m.armorMid, m.edge, 0.65);
  e6Poly(ctx, [[-14.6, -6.0], [-4.4, -3.5], [-4.4, -2.0], [-14.4, -5.0]], m.armorLit);
  // 垂直尾翼 + 阵营尾翼条
  e6Poly(ctx, [[-15.6, -5.8], [-17.4, -12.6], [-13.6, -12.2], [-11.8, -5.0]], m.armorMid, m.edge, 0.62);
  e6Poly(ctx, [[-16.4, -11.0], [-13.2, -10.8], [-12.6, -8.8], [-15.8, -9.0]], pal.mid);
  // 旋转尾桨
  ctx.beginPath();
  ctx.arc(-15.6, -10.6, 2.6, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(220, 232, 240, 0.24)';
  ctx.fill();
  ctx.save();
  ctx.translate(-15.6, -10.6);
  ctx.rotate(spin * 1.4);
  e6Seg(ctx, -2.0, -1.8, 2.0, 1.8, m.gunDark, 0.95);
  e6Seg(ctx, -1.8, 1.8, 1.8, -1.8, m.gunDark, 0.95);
  ctx.restore();

  // 武装直升机主机身 + 两侧发动机短舱 + 起落滑橇
  e6Seg(ctx, -3.0, 2.4, 6.2, 2.8, m.gunDark, 1.3);
  e6Seg(ctx, -1.6, 0.6, -2.4, 2.4, m.gunMid, 1.0);
  e6Seg(ctx, 4.2, 0.8, 4.8, 2.6, m.gunMid, 1.0);

  e6Poly(ctx, [
    [-5.8, -4.4], [-3.2, -7.2], [5.4, -6.4], [13.4, -1.8],
    [12.4, 0.8], [3.6, 1.4], [-5.2, 0.4],
  ], m.armorMid, m.edge, 0.72);
  e6Poly(ctx, [[-3.0, -7.0], [5.2, -6.2], [9.2, -4.0], [-2.2, -4.2]], m.armorLit);
  // 机身侧阵营战术识别斜条
  e6Poly(ctx, [[-4.8, -2.4], [5.2, -2.2], [4.6, -0.2], [-5.0, -0.4]], pal.mid);
  e6Poly(ctx, [[-4.6, -2.3], [0.4, -2.2], [0.0, -0.3], [-4.8, -0.4]], pal.lit);

  // 标志性「阶梯双座蔚蓝防弹玻璃座舱」
  e6Poly(ctx, [[1.8, -6.2], [6.6, -5.8], [11.8, -2.4], [6.4, -2.0], [1.6, -3.4]], m.glassLit, m.edge, 0.58);
  e6Poly(ctx, [[6.4, -5.6], [11.4, -2.4], [8.8, -2.2], [5.2, -4.2]], m.cyanGlow);
  e6Seg(ctx, 6.0, -5.8, 6.4, -2.2, m.gunDark, 0.75);

  // 机首光电目标指示球 + 颌下 30mm 链炮
  ctx.beginPath();
  ctx.arc(13.2, -1.0, 1.7, 0, Math.PI * 2);
  ctx.fillStyle = m.gunMid;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.5;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(13.8, -1.0, 0.75, 0, Math.PI * 2);
  ctx.fillStyle = m.cyanGlow;
  ctx.fill();
  beaconPulse(ctx, opts, 13.8, -1.0, 1.6, m.cyanGlow, 0.5);
  e6Seg(ctx, 8.2, 1.2, 14.4, 2.2, m.gunDark, 1.35);

  // 近侧武器短翼挂架 + 火箭巢 + 两枚反坦克导弹（亮红/白弹头）
  e6Poly(ctx, [[-1.4, -2.0], [3.6, -1.6], [1.4, 2.4], [-4.2, 1.6]], m.armorLit, m.edge, 0.62);
  e6Poly(ctx, [[-2.6, 1.2], [1.6, 1.6], [1.4, 3.0], [-2.8, 2.6]], m.gunMid, m.edge, 0.48);
  e6Seg(ctx, -1.8, 3.4, 4.4, 3.6, m.whiteTop, 1.4);
  e6Seg(ctx, 3.4, 3.6, 4.8, 3.6, m.redTip, 1.4);

  // 标志性「巨大高速旋转四叶主旋翼圆盘 + 顶置长弓毫米波雷达罩」（俯视最强识别符号！）
  e6Seg(ctx, 0.6, -6.6, 0.6, -11.4, m.gunDark, 1.8);
  ctx.beginPath();
  ctx.ellipse(0.6, -10.8, 16.4, 4.6, -0.05, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(218, 232, 242, 0.22)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(232, 244, 252, 0.58)';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  // 四片锐利交叉主旋翼桨叶（按椭圆透视持续旋转）
  for (let b = 0; b < 2; b++) {
    const a = spin + b * (Math.PI * 0.5);
    const dx = Math.cos(a) * 16.0;
    const dy = Math.sin(a) * 4.2;
    e6Seg(ctx, 0.6 - dx, -10.8 - dy, 0.6 + dx, -10.8 + dy, m.edge, 2.05);
    e6Seg(ctx, 0.6 - dx, -10.8 - dy, 0.6 + dx, -10.8 + dy, b === 0 ? m.gunDark : m.gunMid, 1.2);
  }
  // 顶置长弓扁圆雷达罩
  ctx.beginPath();
  ctx.ellipse(0.6, -12.2, 3.1, 1.4, 0, 0, Math.PI * 2);
  ctx.fillStyle = m.whiteLit;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.58;
  ctx.stroke();

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   2. 察打无人机（cnt_uav · 300 金 · 攻 34 · 射程 6 · 移 4）：
   死神/翼龙现代高空察打一体无人机——洁净银白流线机身 + 球鼻卫星通信整流罩
   + 超宽大展弦比细长掠翼 + 倒 V 形双垂尾 + 机腹青光光电球 + 翼下精确导弹（与直升机截然不同！）
   ========================================================================= */
export function paintCntUav(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra6ModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  // 地面缩小飞行落影
  e6Shadow(ctx, 0.0, 2.0, 10.4, 3.0);
  const spin = rotorPhase(opts, 15);
  const glide = opts.idle ? Math.sin(opts.idle.wheel * 1.9) * 0.85 : opts.march ? Math.sin(opts.march.travel * 0.25) * 0.55 : 0;
  const bank = (opts.pose?.turn ?? 0) * 0.28 + (opts.idle ? opts.idle.sway * 0.032 : 0);

  ctx.save();
  ctx.translate(-(opts.pose?.kick ?? 0) * 0.5, -13.6 + glide);
  if (bank) ctx.rotate(bank);

  // 远侧修长大展弦比机翼（向左上斜展）
  e6Poly(ctx, [[-1.6, -2.6], [-8.8, -11.4], [-5.4, -11.8], [3.6, -2.4]], m.whiteLit, m.edge, 0.65);
  e6Poly(ctx, [[-8.2, -10.6], [-5.8, -11.0], [-4.8, -9.8], [-7.2, -9.4]], pal.mid);

  // 标志性「倒 V / 上扬蝶形双尾翼」+ 尾部推进螺旋桨
  e6Poly(ctx, [[-13.4, -2.4], [-17.6, -8.6], [-14.4, -8.4], [-10.0, -2.0]], m.whiteMid, m.edge, 0.6);
  e6Poly(ctx, [[-13.2, -1.6], [-16.2, 2.4], [-13.4, 2.4], [-10.0, -1.0]], m.whiteShade, m.edge, 0.6);
  e6Poly(ctx, [[-16.8, -7.6], [-14.4, -7.4], [-13.6, -6.0], [-16.0, -6.2]], pal.lit);
  // 尾部高速旋转小推进桨
  const propLen = 2.6 * Math.abs(Math.cos(spin));
  e6Seg(ctx, -14.8, -2.2 - propLen, -14.8, -2.2 + propLen, m.gunMid, 1.05);

  // 洁净银白细长无人机机身 + 前部鼓起卫星通信天线罩（死神无人机标志性“大额头”！）
  e6Poly(ctx, [
    [-14.2, -2.0], [-3.2, -3.4], [5.8, -4.6], [11.4, -3.4],
    [14.2, -0.8], [10.4, 1.0], [-4.4, 0.6], [-14.0, -0.8],
  ], m.whiteLit, m.edge, 0.72);
  e6Poly(ctx, [[-3.0, -3.2], [5.8, -4.4], [11.2, -3.2], [8.8, -1.6], [-3.6, -1.6]], m.whiteTop);
  // 机身阵营色战术条纹（无驾驶舱玻璃，强调无人自主特征！）
  e6Poly(ctx, [[-7.2, -1.6], [6.4, -1.8], [5.8, -0.2], [-7.0, 0.0]], pal.mid);
  e6Poly(ctx, [[1.0, -1.7], [6.2, -1.8], [5.8, -0.2], [0.8, -0.1]], pal.lit);

  // 机腹标志性「青蓝发光光电红外转塔球（EO/IR）」
  ctx.beginPath();
  ctx.arc(8.4, 1.8, 2.0, 0, Math.PI * 2);
  ctx.fillStyle = m.gunDark;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.55;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(9.1, 1.8, 0.95, 0, Math.PI * 2);
  ctx.fillStyle = m.cyanGlow;
  ctx.fill();
  beaconPulse(ctx, opts, 9.1, 1.8, 1.8, m.cyanGlow, 1.2);

  // 近侧修长大展弦比机翼（向右下方展开，带翼下精确制导导弹与阵营翼尖！）
  e6Poly(ctx, [[-2.0, -0.4], [3.6, -0.2], [-4.8, 9.6], [-8.8, 9.2]], m.whiteTop, m.edge, 0.68);
  e6Poly(ctx, [[-7.6, 7.8], [-4.4, 8.2], [-5.2, 9.4], [-8.4, 9.0]], pal.lit);
  // 翼下挂载两枚细长精确空地导弹
  e6Seg(ctx, -3.6, 3.8, 2.6, 4.0, m.gunDark, 1.45);
  e6Seg(ctx, 1.6, 4.0, 3.0, 4.0, m.amber, 1.45);
  e6Seg(ctx, -5.8, 6.4, -0.4, 6.6, m.gunDark, 1.35);
  e6Seg(ctx, -1.2, 6.6, 0.2, 6.6, m.redTip, 1.35);

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   3. 导弹驱逐舰（cnt_destroyer · 620 金 · 攻 70 · 甲 13 · 射程 6 · 移 5 · 水面单位）：
   055 / 伯克级现代隐身宙斯盾导弹驱逐舰——内倾隐身多面体船体 + 前甲板密集垂发单元（VLS）
   + 标志性四面扁平青光相控阵雷达舰桥 + 一体化封闭隐身桅杆 + 舰首隐身单管炮 + 舰尾直升机甲板！
   ========================================================================= */
export function paintCntDestroyer(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra6ModMat(opts.dim);
  drawE6WaterWake(ctx, 16.4, 5.4, pal, opts.selected, opts.target);

  ctx.save();
  ctx.scale(opts.facing, 1);
  if (opts.idle) settle(ctx, 0, 0, opts.idle.sway * 0.022, opts.idle.breath * 0.45);

  // 锐利破浪白沫
  e6Seg(ctx, 14.2, 1.2, 18.8, -1.6, m.foam, 1.45);
  e6Seg(ctx, 14.2, 1.2, 17.8, 3.0, m.foam, 1.35);
  e6Seg(ctx, -14.8, 2.6, -18.4, 3.6, m.foam, 1.2);

  // 现代隐身内倾折线船体（干净利落无杂物，明显现代于二战驱逐舰！）
  e6Poly(ctx, [
    [-16.0, -1.4], [11.6, -4.4], [18.2, -3.0], [14.4, 1.8], [-14.8, 3.4],
  ], m.navalMid, m.edge, 0.72);
  e6Poly(ctx, [
    [-15.6, -1.4], [-12.4, -3.8], [10.8, -5.2], [18.0, -3.2],
    [12.4, -1.0], [-14.4, 0.6],
  ], m.navalLit, m.edge, 0.58);
  e6Poly(ctx, [[-15.2, 0.6], [12.6, -1.2], [17.2, -2.8], [14.4, 1.6], [-14.6, 3.2]], m.navalShade, m.edge, 0.62);
  e6Poly(ctx, [[-14.6, 2.2], [14.8, 0.6], [14.4, 1.8], [-14.4, 3.4]], m.gunDark);
  // 隐身舰舷阵营色现代折线带
  e6Poly(ctx, [[-10.4, 0.3], [9.4, -1.0], [9.2, 0.3], [-10.2, 1.6]], pal.mid);
  e6Poly(ctx, [[-10.2, 0.4], [-1.4, -0.2], [-1.6, 1.0], [-10.0, 1.5]], pal.lit);

  // 舰尾直升机起降甲板（带醒目小 H 圈）
  e6Poly(ctx, [[-15.0, -1.2], [-10.2, -2.6], [-8.8, -0.8], [-13.8, 0.4]], m.asphalt, m.whiteLit, 0.42);
  e6Seg(ctx, -12.6, -1.4, -11.4, -0.6, m.amber, 0.8);

  // 后机库与中置倾斜隐身烟囱模块（内倾方台，告别二战圆烟囱！）
  e6Poly(ctx, [[-9.2, -1.8], [-8.4, -7.2], [-2.2, -7.8], [-1.4, -2.4]], m.navalMid, m.edge, 0.62);
  e6Poly(ctx, [[-8.4, -7.2], [-5.2, -8.4], [-0.8, -8.2], [-2.2, -7.6]], m.whiteTop);
  // 后部垂发单元区（VLS 格栅）
  e6Poly(ctx, [[-7.2, -7.4], [-3.2, -7.6], [-3.0, -6.2], [-7.0, -6.0]], m.gunMid, m.steelLit, 0.42);

  // 标志性「现代大型斜切相控阵雷达舰桥 + 一体化封闭隐身综合桅杆」
  e6Poly(ctx, [[-1.6, -2.4], [-0.4, -12.0], [7.2, -12.4], [8.6, -3.2]], m.navalMid, m.edge, 0.68);
  e6Poly(ctx, [[-1.2, -2.6], [-0.2, -11.8], [3.6, -12.0], [3.0, -2.8]], m.navalLit);
  // 舰桥蔚蓝全景窗
  e6Poly(ctx, [[3.6, -10.8], [7.2, -11.0], [7.6, -9.4], [3.8, -9.2]], m.glassLit, m.gunDark, 0.45);
  // 标志性「八角形盾牌状相控阵雷达阵面（发光青蓝+金边，一秒认出盾舰！）」
  e6Poly(ctx, [[0.0, -8.4], [2.6, -8.6], [2.8, -5.6], [0.2, -5.4]], m.cyanGlow, m.amber, 0.6);
  beaconPulse(ctx, opts, 1.4, -7.0, 1.7, m.cyanGlow, 0.8);
  e6Poly(ctx, [[4.6, -8.2], [7.2, -8.4], [7.6, -5.6], [5.0, -5.4]], m.glassMid, m.amber, 0.55);

  // 一体化金字塔封闭隐身综合桅杆 + 顶部电子战天线 + 阵营海军旗
  e6Poly(ctx, [[1.4, -12.0], [2.8, -21.8], [4.6, -21.8], [5.8, -12.2]], m.whiteLit, m.edge, 0.6);
  e6Poly(ctx, [[3.6, -21.8], [4.6, -21.8], [5.8, -12.2], [3.8, -12.2]], m.navalShade);
  e6Seg(ctx, 3.7, -21.8, 3.7, -25.4, m.steelLit, 0.95);
  ctx.beginPath();
  ctx.arc(3.7, -25.6, 0.9, 0, Math.PI * 2);
  ctx.fillStyle = m.cyanGlow;
  ctx.fill();
  beaconPulse(ctx, opts, 3.7, -25.6, 1.8, m.cyanGlow, 0.2);
  e6Poly(ctx, flutter(opts.idle, [[3.6, -24.4], [-3.0, -23.0], [-1.8, -21.4], [-3.2, -20.0], [3.6, -21.0]]), pal.mid, m.edge, 0.45);
  e6Poly(ctx, flutter(opts.idle, [[3.6, -24.2], [-0.4, -23.4], [-0.2, -20.6], [3.6, -21.2]]), pal.lit);

  // 标志性「前甲板大型垂发单元（VLS）格栅块 + 正在升起的导弹火光尖端」
  e6Poly(ctx, [[7.6, -3.4], [11.8, -3.8], [12.4, -1.8], [8.2, -1.4]], m.gunMid, m.steelLit, 0.48);
  for (const vx of [8.8, 10.0, 11.2]) {
    e6Seg(ctx, vx, -3.3, vx + 0.4, -1.8, m.whiteTop, 0.55);
  }
  // 舰首隐身多面体 130mm 单管主炮
  e6Poly(ctx, [[11.8, -3.4], [12.6, -6.2], [15.4, -5.8], [15.4, -3.4]], m.whiteLit, m.edge, 0.55);
  e6Seg(ctx, 14.8, -5.0, 19.8, -7.0, m.gunDark, 1.35);

  ctx.restore();
}

/* =========================================================================
   4. 主战坦克（cnt_mbt · 640 金 · 攻 78 · 甲 17 · 射程 4 · 移 3）：
   旗舰级重型三代半主战坦克（99A / M1A2 SEP）——更宽更长的反应装甲块侧裙 + 尾舱格栅装甲
   + 巨型箭镞楔形复合装甲炮塔 + 顶置遥控机枪站与发光热成像观瞄 + 125mm 长管滑膛炮！
   ========================================================================= */
export function paintCntMbt(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra6ModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  e6Shadow(ctx, 0.8, 2.2, 15.6, 5.6);

  // 超宽低矮重履带 + 重型复合反应装甲（ERA）模块化厚裙板
  e6Poly(ctx, [[-14.4, -0.6], [12.4, -4.6], [15.2, -1.2], [12.6, 2.6], [-11.8, 5.0], [-15.2, 1.8]], m.gunDark, m.edge, 0.76);
  tread(ctx, opts, -12.0, 4.2, 24.4, -3.6);
  e6Poly(ctx, [[-14.4, -3.0], [12.4, -6.4], [15.0, -2.6], [12.4, 0.0], [-13.0, 2.2]], m.armorMid, m.edge, 0.72);
  // 厚重爆炸反应装甲块分格（比本体中坦更厚重密集！）
  for (let i = 0; i < 6; i++) {
    const t = (i + 0.45) / 6;
    const x0 = -12.6 + t * 24.4;
    const y0 = -2.8 - t * 3.0;
    e6Poly(ctx, [[x0, y0], [x0 + 2.8, y0 - 0.35], [x0 + 2.4, y0 + 2.6], [x0 - 0.4, y0 + 2.9]], m.armorLit, m.armorDark, 0.45);
  }
  // 侧裙鲜明阵营战术斜徽
  e6Poly(ctx, [[-4.8, -3.8], [1.6, -4.6], [0.4, -0.4], [-6.0, 0.4]], pal.mid);
  e6Poly(ctx, [[-4.4, -3.7], [-1.0, -4.1], [-2.0, -0.3], [-5.4, 0.1]], pal.lit);

  // 大倾角洁净前首上复合甲 + 尾部防 RPG 格栅篮
  e6Poly(ctx, [[-14.0, -3.2], [-6.2, -9.2], [11.6, -9.0], [15.2, -3.4], [11.8, -5.0], [-12.6, -2.6]], m.armorLit, m.edge, 0.68);
  e6Seg(ctx, -14.8, -4.2, -13.2, -8.2, m.steelMid, 1.2);
  e6Seg(ctx, -13.4, -4.0, -11.8, -8.0, m.steelMid, 0.9);
  headlight(ctx, opts, 13.8, -4.0);

  // 标志性「旗舰巨型箭镞楔形炮塔（Arrowhead Composite Turret）」+ 烟幕弹发射器 + 遥控武器站
  ctx.save();
  trainGun(ctx, opts);
  e6Poly(ctx, [
    [-9.8, -6.8], [-8.6, -12.6], [2.4, -13.4], [9.6, -10.0],
    [5.8, -5.6], [-8.4, -4.8],
  ], m.armorMid, m.edge, 0.76);
  e6Poly(ctx, [[-8.4, -12.4], [2.4, -13.2], [8.6, -10.2], [-6.0, -9.6]], m.armorLit);
  e6Poly(ctx, [[2.4, -13.2], [9.4, -10.0], [5.8, -5.8], [1.8, -9.2]], m.armorShade);
  // 炮塔锋利阵营识别大条 + 发光主动防御（APS）青色雷达传感器
  e6Poly(ctx, [[-8.8, -9.6], [7.0, -10.4], [7.6, -8.4], [-8.6, -7.6]], pal.mid);
  e6Poly(ctx, [[-8.6, -9.5], [-0.8, -9.9], [-0.6, -8.1], [-8.4, -7.7]], pal.lit);
  // 车长独立热成像观瞄 + 遥控机枪站（RWS）
  e6Poly(ctx, [[-5.0, -12.8], [-4.6, -16.0], [-1.0, -16.0], [-0.6, -12.8]], m.whiteLit, m.edge, 0.52);
  e6Poly(ctx, [[-2.6, -15.2], [-0.8, -15.2], [-0.8, -13.8], [-2.6, -13.8]], m.cyanGlow);
  beaconPulse(ctx, opts, -1.7, -14.5, 1.6, m.cyanGlow, 0.5);
  e6Seg(ctx, -1.0, -15.2, 4.4, -16.8, m.gunDark, 1.15);
  // 双根数字通信长鞭天线
  e6Seg(ctx, -8.0, -12.2, -10.4, -23.0, m.gunDark, 0.72);
  e6Seg(ctx, -6.4, -12.4, -8.2, -21.4, m.steelMid, 0.65);

  // 超长重型 125mm 滑膛主炮（热护套 + 粗抽烟筒 + 炮口校炮感应器）
  e6Seg(ctx, 7.6, -10.0, 23.0, -13.6, m.edge, 3.6);
  e6Seg(ctx, 7.6, -10.0, 23.0, -13.6, m.armorMid, 2.4);
  e6Seg(ctx, 8.0, -10.6, 22.4, -14.0, m.armorLit, 0.85);
  e6Seg(ctx, 13.0, -11.4, 16.6, -12.2, m.edge, 4.7);
  e6Seg(ctx, 13.0, -11.4, 16.6, -12.2, m.whiteMid, 3.4);
  e6Seg(ctx, 22.4, -14.2, 22.4, -15.8, m.cyanGlow, 0.85);
  ctx.restore();

  ctx.restore();
}

/* =========================================================================
   5. 自行榴弹炮（cnt_sph · 500 金 · 攻 60 · 射程 6 · 移 2）：
   凯撒/PCL-181 现代 6×6 轮式高机动卡车榴弹炮——前部装甲蓝窗驾驶室 + 后部落地大型液压驻锄
   + 后置开放式自动化炮架 + 超长 52 倍径高仰角 155mm 巨炮（与本体履带方炮塔 `ct_howitzer` 迥然不同！）
   ========================================================================= */
export function paintCntSph(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra6ModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  e6Shadow(ctx, 0.6, 2.2, 14.6, 4.8);

  // 车尾放下扎地的重型液压反后坐大驻锄（轮式卡车炮标志性作业姿态！）
  e6Poly(ctx, [[-15.6, 2.8], [-11.6, -1.8], [-9.2, -1.2], [-12.6, 3.8]], m.gunDark, m.edge, 0.62);
  e6Seg(ctx, -14.6, 2.4, -10.6, -1.6, m.amber, 1.0);

  // 重型轮式底盘大梁
  e6Poly(ctx, [[-11.8, -1.4], [12.4, -4.4], [13.2, -1.2], [-11.2, 2.0]], m.gunDark, m.edge, 0.65);

  // 前部低矮平头装甲驾驶室（带蔚蓝防弹风挡与阵营门带）
  e6Poly(ctx, [[3.4, -3.2], [3.6, -11.4], [11.6, -11.2], [13.6, -6.6], [13.6, -2.6], [3.4, -1.8]], m.armorMid, m.edge, 0.7);
  e6Poly(ctx, [[3.6, -11.4], [7.8, -13.2], [12.4, -12.8], [11.6, -11.2]], m.armorLit, m.edge, 0.55);
  e6Poly(ctx, [[6.8, -10.4], [11.4, -10.2], [12.4, -7.2], [6.8, -7.2]], m.glassLit, m.edge, 0.48);
  e6Poly(ctx, [[4.0, -7.0], [10.4, -7.2], [10.4, -5.2], [4.0, -5.0]], pal.mid);
  headlight(ctx, opts, 13.0, -5.0);

  // 中后部弹药储箱与自动装填机械炮座
  e6Poly(ctx, [[-10.6, -2.0], [-10.6, -7.8], [2.8, -9.0], [2.8, -3.2]], m.armorShade, m.edge, 0.66);
  e6Poly(ctx, [[-10.4, -7.6], [-4.8, -10.0], [4.0, -10.2], [2.8, -8.8]], m.whiteMid, m.edge, 0.55);
  e6Poly(ctx, [[-10.2, -6.2], [2.2, -7.4], [2.2, -5.0], [-10.2, -3.8]], pal.mid);
  e6Poly(ctx, [[-10.0, -6.1], [-4.2, -6.7], [-4.2, -4.4], [-10.0, -3.9]], pal.lit);

  // 后置高仰角「52 倍径超长 155mm 自动榴弹炮管」（带自动炮闩架与抽烟筒）
  ctx.save();
  trainGun(ctx, opts);
  e6Poly(ctx, [[-11.2, -8.6], [-5.2, -13.0], [-1.4, -11.4], [-7.4, -7.0]], m.whiteLit, m.edge, 0.6);
  e6Seg(ctx, -7.4, -10.6, 15.8, -26.4, m.edge, 4.1);
  e6Seg(ctx, -7.4, -10.6, 15.8, -26.4, m.armorMid, 2.8);
  e6Seg(ctx, -7.0, -11.2, 15.2, -26.8, m.whiteLit, 0.9);
  e6Seg(ctx, 2.2, -17.2, 5.4, -19.4, m.steelMid, 3.8);
  e6Poly(ctx, [[14.4, -26.8], [17.6, -29.0], [18.8, -27.2], [15.6, -25.0]], m.gunDark, m.edge, 0.55);
  ctx.restore();

  // 三枚重型越野轮胎（后双排 + 前大轮）
  const travel = opts.march?.travel ?? opts.pose?.joints?.travel ?? 0;
  for (const [wx, wy, r] of [[-8.6, 1.4, 2.9], [-2.8, 0.8, 2.9], [9.8, -0.8, 3.0]] as const) {
    ctx.beginPath();
    ctx.arc(wx, wy, r, 0, Math.PI * 2);
    ctx.fillStyle = m.gunDark;
    ctx.fill();
    ctx.strokeStyle = m.edge;
    ctx.lineWidth = 0.7;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(wx, wy, r * 0.48, 0, Math.PI * 2);
    ctx.fillStyle = m.steelMid;
    ctx.fill();
    wheelMark(ctx, wx, wy, r, travel);
  }

  ctx.restore();
}

/* =========================================================================
   6. 远程火箭炮（cnt_mlrs · 520 金 · 攻 40 · 射程 6 · 移 2）：
   海马斯/PHL-191 现代多管远程火箭炮——重型 8×8 装甲卡车底盘 + 标志性后置大仰角
   「巨型方箱多管火箭发射箱（清晰火箭管格栅与橙红弹头！）」+ 阵营侧徽
   ========================================================================= */
export function paintCntMlrs(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra6ModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  e6Shadow(ctx, 0.6, 2.2, 14.6, 4.8);

  // 重型轮式底盘梁与四枚越野轮
  e6Poly(ctx, [[-12.8, -1.2], [12.4, -4.4], [13.2, -1.2], [-12.2, 2.2]], m.gunDark, m.edge, 0.68);
  e6Poly(ctx, [[-12.2, -3.6], [12.2, -6.4], [13.2, -2.6], [-11.8, 0.4]], m.armorShade, m.edge, 0.62);

  // 前部低矮防弹装甲驾驶室（为火箭尾焰留出净空）
  e6Poly(ctx, [[4.4, -3.4], [4.6, -11.2], [11.8, -11.0], [13.8, -6.6], [13.8, -2.8], [4.4, -2.0]], m.armorMid, m.edge, 0.7);
  e6Poly(ctx, [[4.6, -11.2], [8.4, -12.8], [12.4, -12.4], [11.8, -11.0]], m.armorLit, m.edge, 0.55);
  e6Poly(ctx, [[7.4, -10.2], [11.6, -10.0], [12.6, -7.2], [7.4, -7.2]], m.glassLit, m.edge, 0.48);
  e6Poly(ctx, [[5.0, -6.8], [10.8, -7.0], [10.8, -5.2], [5.0, -5.0]], pal.mid);
  headlight(ctx, opts, 13.0, -5.0);

  // 液压举升转盘底座
  e6Poly(ctx, [[-9.6, -3.6], [-8.8, -7.4], [0.8, -8.2], [1.6, -4.4]], m.gunMid, m.edge, 0.6);
  const { turn = 0, kick = 0, fired = 0 } = opts.pose ?? {};
  if (opts.pose) {
    const c = Math.cos(turn), s = Math.sin(turn);
    e6Seg(ctx, -1.2, -7.2, -8 + 9.4 * c + 5.6 * s, -8 + 9.4 * s - 5.6 * c, m.steelLit, 1.3);
    ctx.save();
    ctx.translate(-8, -8);
    ctx.rotate(turn);
    ctx.translate(8 - 0.45 * kick, 8 + 0.45 * kick);
  } else {
    e6Seg(ctx, -1.2, -7.2, 1.4, -13.6, m.steelLit, 1.3);
  }

  // 标志性「倾斜 38° 大型模块化箱式多管火箭发射箱（MLRS Pod）」（1× 瞬间认出远程火箭炮！）
  // 发射箱顶面
  e6Poly(ctx, [[-12.6, -11.6], [3.6, -24.2], [8.8, -22.8], [-7.4, -10.2]], m.armorLit, m.edge, 0.7);
  // 发射箱近侧厚壁 + 醒目阵营识别宽带
  e6Poly(ctx, [[-12.6, -11.6], [-7.4, -10.2], [-7.4, -5.2], [-12.6, -6.6]], m.gunDark, m.edge, 0.62);
  e6Poly(ctx, [[-7.4, -10.2], [8.8, -22.8], [8.8, -17.2], [-7.4, -4.6]], m.armorMid, m.edge, 0.72);
  e6Poly(ctx, [[-6.8, -8.6], [8.2, -20.4], [8.2, -18.2], [-6.8, -6.4]], pal.mid);
  e6Poly(ctx, [[-6.6, -8.5], [0.8, -14.3], [0.8, -12.2], [-6.6, -6.4]], pal.lit);

  // 发射箱前端「多管火箭发射格栅（3×2 六管阵列 + 醒目橙红火箭弹头！）」
  e6Poly(ctx, [[3.6, -24.2], [8.8, -22.8], [8.8, -17.2], [3.6, -18.6]], m.gunDark, m.whiteLit, 0.65);
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 3; col++) {
      const rx = 4.6 + col * 1.55;
      const ry = -22.6 + col * 0.42 + row * 2.3;
      ctx.beginPath();
      ctx.arc(rx, ry, 0.68, 0, Math.PI * 2);
      const empty = col === 1 && fired > row;
      ctx.fillStyle = empty ? m.gunMid : row === 0 ? m.redTip : m.amber;
      ctx.fill();
    }
  }

  if (opts.pose) ctx.restore();
  // 近侧四枚 8×8 重型越野胎
  const travel = opts.march?.travel ?? opts.pose?.joints?.travel ?? 0;
  for (let i = 0; i < 4; i++) {
    const t = i / 3;
    const wx = -9.4 + t * 19.6;
    const wy = 1.4 - t * 2.4;
    ctx.beginPath();
    ctx.arc(wx, wy, 2.75, 0, Math.PI * 2);
    ctx.fillStyle = m.gunDark;
    ctx.fill();
    ctx.strokeStyle = m.edge;
    ctx.lineWidth = 0.68;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(wx, wy, 1.2, 0, Math.PI * 2);
    ctx.fillStyle = m.steelMid;
    ctx.fill();
    wheelMark(ctx, wx, wy, 2.75, travel);
  }

  ctx.restore();
}

/* =========================================================================
   7. 防空导弹营（cnt_sam · 440 金 · 攻 46 · 射程 6 · 移 2）：
   S-400 / 红旗-9 / 爱国者现代防空导弹发射车——重型越野发射车 + 车尾 68° 竖起
   「四联装洁净银白圆柱导弹发射筒（带阵营色环）」+ 车中升高「发光青蓝相控阵搜索雷达板」！
   ========================================================================= */
export function paintCntSam(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getEra6ModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  e6Shadow(ctx, 0.4, 2.2, 14.6, 4.8);

  // 8×8 防空导弹车重底盘
  e6Poly(ctx, [[-12.8, -1.2], [12.4, -4.4], [13.2, -1.2], [-12.2, 2.2]], m.gunDark, m.edge, 0.68);
  e6Poly(ctx, [[-12.2, -3.4], [12.2, -6.2], [13.2, -2.6], [-11.8, 0.4]], m.armorMid, m.edge, 0.65);

  // 前部现代银白+灰绿装甲驾驶室
  e6Poly(ctx, [[4.6, -3.4], [4.8, -11.0], [11.8, -10.8], [13.8, -6.4], [13.8, -2.8], [4.6, -2.0]], m.whiteLit, m.edge, 0.7);
  e6Poly(ctx, [[7.4, -10.0], [11.6, -9.8], [12.6, -7.0], [7.4, -7.0]], m.glassLit, m.edge, 0.48);
  e6Poly(ctx, [[5.0, -6.6], [11.0, -6.8], [11.0, -5.0], [5.0, -4.8]], pal.mid);
  headlight(ctx, opts, 13.2, -5.0);

  // 中部标志性「升起旋转相控阵防空火控雷达板」（高辨识青蓝电子阵面！）
  e6Seg(ctx, 0.6, -5.2, 0.6, -15.4, m.steelLit, 1.8);
  ctx.save();
  if (opts.idle) settle(ctx, 0.6, -16.8, 0.095 * opts.idle.sway);
  e6Poly(ctx, [[-3.0, -20.2], [4.2, -19.4], [4.2, -13.6], [-3.0, -14.4]], m.whiteTop, m.edge, 0.62);
  e6Poly(ctx, [[-2.2, -19.2], [3.4, -18.6], [3.4, -14.4], [-2.2, -15.0]], m.glassMid, m.amber, 0.52);
  e6Poly(ctx, [[-1.6, -18.6], [2.6, -18.2], [2.6, -16.2], [-1.6, -16.6]], m.cyanGlow);
  beaconPulse(ctx, opts, 0.5, -17.2, 2.0, m.cyanGlow, 1.0);
  ctx.restore();

  // 后部标志性「陡峭 68° 竖起四联装洁净银白圆柱防空导弹发射筒」（一眼区别于 MLRS 扁方盒！）
  const drawTube = (bx: number, by: number, tx: number, ty: number, lit: boolean) => {
    e6Seg(ctx, bx, by, tx, ty, m.edge, 4.4);
    e6Seg(ctx, bx, by, tx, ty, lit ? m.whiteTop : m.whiteMid, 3.1);
    // 筒身阵营识别环与顶盖红标
    const mx = bx + (tx - bx) * 0.65;
    const my = by + (ty - by) * 0.65;
    e6Seg(ctx, mx - 0.3, my + 0.8, mx + 0.4, my - 1.0, pal.mid, 3.2);
    ctx.beginPath();
    ctx.ellipse(tx, ty, 1.55, 0.85, 0.3, 0, Math.PI * 2);
    ctx.fillStyle = m.redTip;
    ctx.fill();
    ctx.strokeStyle = m.edge;
    ctx.lineWidth = 0.45;
    ctx.stroke();
  };
  ctx.save();
  trainGun(ctx, opts);
  // 远排 2 筒 -> 近排 2 筒
  drawTube(-10.8, -5.0, -3.4, -27.2, false);
  drawTube(-7.8, -5.4, -0.4, -27.6, false);
  drawTube(-9.4, -3.8, -2.0, -26.0, true);
  drawTube(-6.4, -4.2, 1.0, -26.4, true);
  ctx.restore();

  // 近侧四枚 8×8 重型越野轮
  const travel = opts.march?.travel ?? opts.pose?.joints?.travel ?? 0;
  for (let i = 0; i < 4; i++) {
    const t = i / 3;
    const wx = -9.4 + t * 19.6;
    const wy = 1.4 - t * 2.4;
    ctx.beginPath();
    ctx.arc(wx, wy, 2.75, 0, Math.PI * 2);
    ctx.fillStyle = m.gunDark;
    ctx.fill();
    ctx.strokeStyle = m.edge;
    ctx.lineWidth = 0.68;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(wx, wy, 1.2, 0, Math.PI * 2);
    ctx.fillStyle = m.steelMid;
    ctx.fill();
    wheelMark(ctx, wx, wy, 2.75, travel);
  }

  ctx.restore();
}
