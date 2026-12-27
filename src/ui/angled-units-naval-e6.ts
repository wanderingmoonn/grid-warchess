/**
 * 海军扩展（`naval`）时代 6 斜俯视 3D 微缩美术（现代隐身与核动力海军 · 共 12 个单位）。
 *
 * - 核心主力（3）：`nv_carrier`（航空母舰 · 2×2 核动力超级航母）、`nv_large_cruiser`（超巡 · 基洛夫级）、
 *   `nv_aegis`（防空巡洋舰 · 神盾舰）
 * - 水下核/常潜艇（2）：`nv_attack_sub`（攻击核潜艇 · 水下层）、`nv_ssk`（常规潜艇 · 水下层）
 * - 两栖与近海快艇（4）：`nv_amphib`（两栖攻击舰）、`nv_missile_boat`（导弹快艇）、
 *   `nv_lcs`（濒海战斗舰 · 三体隐身）、`nv_usv`（无人艇）
 * - 后勤与海工建筑（3）：`nv_oiler`（舰队补给舰）、`nv_oil_platform`（海上钻井平台）、
 *   `nv-naval-yard`（海军船台）
 *
 * 材质时代语言：冷灰隐身削面（stealthLit/Mid/Shade）+ 深炭沥青飞行甲板 + 青蓝相控阵雷达（cyanGlow）+
 * 工业安全橘（orangeLit/amber）+ 现代水滴艇体水下折射潜航。
 */

import type { Era1UnitSpec } from './angled-units-era1.ts';
import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';
import {
  getNavalMat,
  nbowFoam,
  ncircle,
  ndrawDeckPlane,
  ndrawFlag,
  ndrawTurret,
  npoly,
  nseg,
  nshadow,
  nsubPeriscopeBreak,
  nsubWake,
  nsubWaterVeil,
  nwaterWake,
  type NavalMat,
} from './angled-units-naval-parts.ts';
import {
  applyNavalHull,
  drawNavalFlame,
  drawNavalRadar,
  drawNavalSensorGlow,
  drawNavalSmoke,
  drawVlsBloom,
  navalMotion,
} from './combat-naval.ts';

/** 辅助：画现代两栖攻击舰甲板上的武装/运输直升机（支持主旋翼连续高速旋转与起飞悬停） */
function drawDeckHeli(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  m: NavalMat,
  pal: TeamClothPalette,
  opts?: AngledUnitPaintOpts,
  idx = 0,
): void {
  const st = opts ? navalMotion(opts, 'ship') : undefined;
  const hover = idx === 0 && st && st.kick > 0.05 ? -st.kick * 3.2 : 0;
  ctx.save();
  ctx.translate(x, y + hover);
  ctx.scale(s, s);
  npoly(ctx, [[-4.2, -0.4], [-1.0, -0.8], [3.2, -1.0], [4.0, 0.2], [2.6, 1.0], [-1.4, 0.8], [-4.2, 0.2]], m.stealthLit, m.edge, 0.44);
  npoly(ctx, [[1.4, -0.8], [3.6, -0.4], [3.0, 0.4], [1.2, 0.2]], m.glassLit);
  nseg(ctx, -4.0, -0.2, -4.6, -1.6, pal.lit, 1.0);
  if (st?.active) {
    const a = st.phase * 7.8 + idx * 1.7;
    ctx.save();
    ctx.globalAlpha *= 0.22;
    ctx.fillStyle = m.stealthLit;
    ctx.beginPath();
    ctx.ellipse(0.1, -1.2, 3.8, 1.45, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    for (const off of [0, Math.PI * 0.5]) {
      const dx = Math.cos(a + off) * 3.8;
      const dy = Math.sin(a + off) * 1.45;
      nseg(ctx, 0.1 - dx, -1.2 - dy, 0.1 + dx, -1.2 + dy, m.ironDark, 0.72);
    }
  } else {
    nseg(ctx, -3.4, -2.0, 3.6, -0.4, m.ironDark, 0.72);
    nseg(ctx, -1.8, -2.6, 2.0, 0.2, m.ironDark, 0.72);
  }
  ncircle(ctx, 0.1, -1.2, 0.55, pal.lit);
  ctx.restore();
}

/** 辅助：画现代隐身舰桥上的发光青蓝相控阵盾面（带电扫微光脉动） */
function drawAegisFace(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  m: NavalMat,
  opts?: AngledUnitPaintOpts,
  offset = 0,
): void {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const cut = Math.min(hw, hh) * 0.36;
  npoly(ctx, [
    [x - hw + cut, y - hh],
    [x + hw - cut, y - hh],
    [x + hw, y - hh + cut],
    [x + hw, y + hh - cut],
    [x + hw - cut, y + hh],
    [x - hw + cut, y + hh],
    [x - hw, y + hh - cut],
    [x - hw, y - hh + cut],
  ], m.cyanGlow, m.edge, 0.42);
  if (opts) drawNavalSensorGlow(ctx, opts, x, y, Math.max(w, h) * 0.55, m.cyanGlow, offset);
}

/* ===========================================================================
 * 1. E6 航空母舰（nv_carrier）：2×2 核动力超级航母（斜角深炭沥青甲板 + 4 架后掠喷气舰载机 + 后置无烟囱隐身舰岛）
 * ======================================================================== */
function paintNuclearCarrier(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  nwaterWake(ctx, 28.4, 10.0, pal, opts.selected, opts.target, 2.4, opts);
  ctx.save();
  ctx.scale(opts.facing, 1);

  nbowFoam(ctx, 28.0, -26.8, 2.0, m, opts);
  const st = applyNavalHull(ctx, opts, 'capital', -5.0);
  nseg(ctx, 26.8, 1.0, 32.0 + st.sailWeight * 4.0, -2.0, m.foam, 1.75);
  nseg(ctx, -26.0, 2.4, -32.6 - st.sailWeight * 5.0, 3.8, m.foamSoft, 1.55);

  npoly(ctx, [
    [-25.8, 1.6],
    [-27.0, -8.8],
    [26.2, -9.2],
    [29.2, -7.8],
    [24.8, 1.6],
  ], m.stealthShade, m.edge, 0.72);
  npoly(ctx, [[-25.8, 1.6], [24.8, 1.6], [25.6, -0.8], [-26.0, -0.8]], m.hullRed);
  for (const ex of [-10.6, 11.4]) {
    npoly(ctx, [[ex - 4.0, -2.6], [ex + 4.0, -2.6], [ex + 4.0, -7.2], [ex - 4.0, -7.2]], m.ironDark, m.edge, 0.42);
  }
  npoly(ctx, [[-26.8, -7.8], [27.4, -8.2], [28.0, -9.2], [-27.0, -8.8]], pal.mid);

  npoly(ctx, [
    [-29.2, -8.8],
    [-26.6, -15.4],
    [-21.0, -18.2],
    [25.6, -17.4],
    [30.6, -9.0],
    [12.0, -8.4],
    [-2.0, -7.6],
  ], m.deckDark, m.edge, 0.72);
  npoly(ctx, [[-27.0, -10.0], [-20.4, -17.2], [9.2, -13.6], [3.6, -8.6]], m.ironDark);
  nseg(ctx, -26.2, -10.8, 5.2, -9.0, m.whiteTop, 0.85);
  nseg(ctx, -20.8, -16.4, 8.8, -13.2, m.whiteTop, 0.85);
  ctx.save();
  ctx.setLineDash([3.2, 2.2]);
  nseg(ctx, -23.4, -13.6, 6.8, -11.2, m.amber, 1.0);
  ctx.restore();
  // 舰艏双条电磁弹射轨道（EMALS 充能脉动光点）
  nseg(ctx, 11.6, -12.2, 27.6, -11.4, m.cyanGlow, 0.9);
  nseg(ctx, 11.4, -14.8, 25.4, -14.2, m.cyanGlow, 0.9);
  if (st.active) {
    const p = (st.phase * 0.45) % 1;
    ncircle(ctx, 11.6 + p * 15.8, -12.2 + p * 0.8, 0.95, m.whiteTop);
  }
  npoly(ctx, [[24.8, -10.8], [27.4, -10.8], [26.2, -14.8], [23.6, -14.8]], pal.lit, m.whiteTop, 0.55);

  npoly(ctx, [
    [-12.6, -16.4],
    [-11.8, -24.2],
    [-4.2, -24.2],
    [-3.4, -16.4],
  ], m.stealthLit, m.edge, 0.62);
  npoly(ctx, [[-7.2, -16.4], [-7.2, -24.2], [-4.2, -24.2], [-3.4, -16.4]], m.stealthShade);
  npoly(ctx, [[-11.0, -23.0], [-4.8, -23.0], [-4.6, -21.4], [-11.0, -21.4]], m.glassLit, m.edge, 0.36);
  drawAegisFace(ctx, -9.6, -19.2, 2.8, 2.2, m, opts, 0.2);
  drawAegisFace(ctx, -5.6, -19.2, 2.4, 2.2, m, opts, 1.6);
  nseg(ctx, -8.0, -24.2, -8.0, -31.8, m.stealthShade, 1.05);
  ncircle(ctx, -10.2, -26.2, 1.35, m.whiteTop, m.edge, 0.4);
  if (st.active) {
    drawNavalRadar(ctx, opts, -8.0, -28.6, 3.2, 0.9, m.cyanGlow, 3.0);
  } else {
    nseg(ctx, -11.0, -28.6, -5.0, -28.6, m.cyanGlow, 0.95);
  }
  ndrawFlag(ctx, -8.0, -31.8, 6.2, 3.0, pal, m.edge, -1, opts);

  ndrawDeckPlane(ctx, -19.0, -13.0, 0.95, true, m, pal, opts, 3);
  ndrawDeckPlane(ctx, -2.0, -13.6, 0.96, true, m, pal, opts, 2);
  ndrawDeckPlane(ctx, 11.4, -11.8, 0.96, true, m, pal, opts, 1);
  ndrawDeckPlane(ctx, 19.6, -14.0, 0.98, true, m, pal, opts, 0);

  ctx.restore();
}

/* ===========================================================================
 * 2. E6 超巡（nv_large_cruiser）：基洛夫级核动力重型导弹巡洋舰（前倾斜重导弹井 + 双白卫星球雷达塔）
 * ======================================================================== */
function paintLargeCruiser(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  nwaterWake(ctx, 20.6, 6.8, pal, opts.selected, opts.target, 2.0, opts);
  ctx.save();
  ctx.scale(opts.facing, 1);
  nbowFoam(ctx, 20.2, -18.6, 1.4, m, opts);
  const st = applyNavalHull(ctx, opts, 'capital');

  npoly(ctx, [
    [-18.2, 0.8],
    [-18.8, -5.2],
    [15.4, -6.0],
    [21.4, -7.6],
    [18.2, 0.8],
  ], m.stealthMid, m.edge, 0.68);
  npoly(ctx, [[-18.2, 0.8], [18.2, 0.8], [18.8, -0.9], [-18.3, -0.9]], m.hullRed);
  npoly(ctx, [[-18.6, -4.2], [20.2, -6.0], [20.8, -7.0], [-18.8, -5.2]], pal.mid);
  npoly(ctx, [[-18.8, -5.2], [-15.6, -8.0], [18.0, -9.6], [21.4, -7.6]], m.brickMid, m.edge, 0.46);

  // 前甲板 P-700 花岗岩重型反舰导弹垂发井 + 发射尾焰爆燃
  npoly(ctx, [[5.4, -7.2], [6.6, -9.0], [16.4, -9.4], [15.4, -7.4]], m.ironDark, m.edge, 0.46);
  for (let i = 0; i < 4; i++) {
    const mx = 7.2 + i * 2.3;
    npoly(ctx, [[mx, -7.6], [mx + 1.4, -7.6], [mx + 1.7, -8.7], [mx + 0.3, -8.7]], m.orangeLit, m.edge, 0.3);
  }
  drawVlsBloom(ctx, opts, 11.4, -8.4, 1.35);

  npoly(ctx, [[-17.4, -5.6], [-15.0, -7.6], [-10.8, -7.6], [-12.6, -5.6]], m.deckDark, m.edgeSoft, 0.4);
  nseg(ctx, -14.8, -6.2, -13.4, -7.0, m.whiteTop, 0.75);
  ndrawTurret(ctx, -9.2, -7.2, 3.4, 2.0, 2, 4.2, -1, m, m.stealthLit, m.stealthShade, opts, 1);

  npoly(ctx, [[-6.8, -7.4], [-5.4, -15.6], [4.6, -15.8], [5.8, -7.6]], m.stealthLit, m.edge, 0.6);
  npoly(ctx, [[0.8, -7.6], [0.8, -15.8], [4.6, -15.8], [5.8, -7.6]], m.stealthShade);
  npoly(ctx, [[-1.6, -14.4], [4.2, -14.5], [4.4, -13.0], [-1.6, -12.9]], m.glassLit, m.edge, 0.36);
  npoly(ctx, [[-6.6, -12.4], [-5.8, -18.8], [-3.4, -18.8], [-2.8, -12.4]], m.stealthShade, m.edge, 0.46);
  ncircle(ctx, -4.6, -19.8, 1.85, m.whiteTop, m.edge, 0.46);
  npoly(ctx, [[-2.0, -15.6], [-0.4, -24.4], [2.4, -24.4], [3.6, -15.6]], m.stealthMid, m.edge, 0.52);
  if (st.active) {
    drawNavalRadar(ctx, opts, 1.0, -21.2, 3.6, 1.0, m.cyanGlow, 2.8);
  } else {
    nseg(ctx, -2.4, -21.2, 4.4, -21.2, m.cyanGlow, 1.0);
  }
  ncircle(ctx, 1.0, -25.4, 1.55, m.whiteTop, m.edge, 0.44);
  drawNavalSensorGlow(ctx, opts, 1.0, -25.4, 2.3, m.cyanGlow, 0.9);

  nseg(ctx, 1.0, -26.8, 1.0, -29.8, m.stealthShade, 0.8);
  ndrawFlag(ctx, 1.0, -29.6, 5.8, 2.8, pal, m.edge, -1, opts);
  ctx.restore();
}

/* ===========================================================================
 * 3. E6 防空巡洋舰（nv_aegis）：055/提康德罗加级神盾舰（隐身削面舰桥 + 醒目青蓝八角相控阵盾面 + 综合隐身桅）
 * ======================================================================== */
function paintAegis(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  nwaterWake(ctx, 19.6, 6.4, pal, opts.selected, opts.target, 2.0, opts);
  ctx.save();
  ctx.scale(opts.facing, 1);
  nbowFoam(ctx, 19.2, -17.6, 1.3, m, opts);
  const st = applyNavalHull(ctx, opts, 'ship');

  npoly(ctx, [
    [-17.0, 0.6],
    [-17.8, -4.8],
    [14.2, -5.4],
    [20.4, -7.2],
    [17.2, 0.6],
  ], m.stealthLit, m.edge, 0.64);
  npoly(ctx, [[-17.0, 0.6], [17.2, 0.6], [18.4, -2.0], [-17.4, -1.8]], m.stealthMid);
  npoly(ctx, [[-17.0, 0.6], [17.2, 0.6], [17.6, -0.7], [-17.1, -0.7]], m.hullRed);
  npoly(ctx, [[-17.6, -3.8], [19.2, -5.6], [19.8, -6.6], [-17.8, -4.8]], pal.mid);
  npoly(ctx, [[-17.8, -4.8], [-14.8, -7.2], [17.0, -8.6], [20.4, -7.2]], m.deckMid, m.edgeSoft, 0.44);

  // 前甲板垂直发射系统 VLS 网格（垂发尾焰爆燃）+ 单座隐身菱形主炮
  npoly(ctx, [[7.6, -6.6], [8.6, -8.0], [13.0, -8.2], [12.2, -6.8]], m.ironDark, m.edge, 0.4);
  nseg(ctx, 10.2, -6.8, 10.8, -8.1, m.steelMid, 0.45);
  drawVlsBloom(ctx, opts, 10.4, -7.6, 1.25);
  ndrawTurret(ctx, 14.8, -7.2, 3.2, 2.0, 1, 4.4, 1, m, m.stealthLit, m.stealthShade, opts, 0);

  npoly(ctx, [
    [-6.6, -6.6],
    [-5.6, -15.4],
    [6.6, -15.6],
    [8.0, -6.8],
  ], m.stealthLit, m.edge, 0.62);
  npoly(ctx, [[2.2, -6.8], [2.2, -15.6], [6.6, -15.6], [8.0, -6.8]], m.stealthShade);
  npoly(ctx, [[0.8, -14.2], [6.0, -14.3], [6.2, -12.9], [0.8, -12.8]], m.ironDark, m.edge, 0.36);
  drawAegisFace(ctx, -1.6, -10.8, 4.4, 3.6, m, opts, 0.0);
  drawAegisFace(ctx, 4.6, -10.8, 3.6, 3.4, m, opts, 1.4);

  npoly(ctx, [[-1.6, -15.6], [0.4, -26.2], [2.4, -26.2], [4.2, -15.6]], m.stealthLit, m.edge, 0.56);
  npoly(ctx, [[1.4, -15.6], [1.4, -26.2], [2.4, -26.2], [4.2, -15.6]], m.stealthShade);
  nseg(ctx, -0.6, -21.8, 3.4, -21.8, m.cyanGlow, 1.15);
  // 桅顶动态扩散防空雷达扫描波弧
  const rp = st.active ? (st.phase * 0.38) % 1 : 0.4;
  ctx.save();
  ctx.globalAlpha *= st.active ? (1 - rp) * 0.85 : 0.62;
  ctx.beginPath();
  ctx.arc(1.4, -27.4, 2.6 + rp * 4.2, -2.45, -0.7);
  ctx.strokeStyle = m.cyanGlow;
  ctx.lineWidth = 0.95;
  ctx.stroke();
  ctx.restore();

  npoly(ctx, [[-12.8, -6.4], [-12.2, -11.4], [-6.4, -11.4], [-6.4, -6.6]], m.stealthMid, m.edge, 0.5);
  npoly(ctx, [[-9.6, -11.4], [-8.8, -14.0], [-6.8, -14.0], [-6.6, -11.4]], m.stealthShade, m.edge, 0.44);
  nseg(ctx, -11.6, -11.4, -12.0, -17.0, m.stealthShade, 0.8);
  ndrawFlag(ctx, -12.0, -16.8, 4.8, 2.4, pal, m.edge, -1, opts);
  ctx.restore();
}

/* ===========================================================================
 * 4. E6 攻击核潜艇（nv_attack_sub）：水下深潜弗吉尼亚级核潜艇（宽钝水滴艇体 + 泵喷尾环 + 青蓝垂发井与光电桅）
 * ======================================================================== */
function paintAttackSub(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  nsubWake(ctx, 20.4, 6.8, pal, opts.selected, opts.target, m, opts);
  ctx.save();
  ctx.scale(opts.facing, 1);
  applyNavalHull(ctx, opts, 'sub', -2.0);

  const hullDeep = opts.dim ? 'rgba(22, 34, 46, 0.78)' : 'rgba(7, 32, 54, 0.84)';
  const hullSpine = opts.dim ? 'rgba(62, 82, 98, 0.74)' : 'rgba(36, 114, 152, 0.82)';
  const hullOutline = opts.dim ? 'rgba(14, 24, 34, 0.52)' : 'rgba(5, 22, 38, 0.64)';

  ctx.beginPath();
  ctx.moveTo(-19.0, -0.4);
  ctx.quadraticCurveTo(-13.4, -2.8, -3.2, -4.4);
  ctx.lineTo(10.6, -4.4);
  ctx.quadraticCurveTo(19.2, -3.8, 19.6, -0.6);
  ctx.quadraticCurveTo(19.0, 2.4, 10.4, 2.6);
  ctx.lineTo(-4.0, 2.4);
  ctx.quadraticCurveTo(-13.8, 1.6, -19.0, -0.4);
  ctx.closePath();
  ctx.fillStyle = hullDeep;
  ctx.fill();
  ctx.strokeStyle = hullOutline;
  ctx.lineWidth = 0.68;
  ctx.stroke();

  npoly(ctx, [[-20.4, -1.8], [-17.4, -2.2], [-17.4, 1.4], [-20.4, 1.0]], hullSpine, hullOutline, 0.5);
  npoly(ctx, [[-12.6, -1.0], [-4.0, -3.4], [11.6, -3.4], [17.4, -1.0], [10.8, 0.0], [-4.8, 0.0]], hullSpine);
  ctx.save();
  ctx.globalAlpha = 0.54;
  npoly(ctx, [[-10.4, -2.6], [8.8, -2.6], [8.2, -1.2], [-9.8, -1.2]], pal.lit);
  ctx.restore();
  for (let i = 0; i < 3; i++) {
    const vx = 8.2 + i * 2.4;
    ncircle(ctx, vx, -1.8, 0.62, m.cyanGlow);
    drawNavalSensorGlow(ctx, opts, vx, -1.8, 1.25, m.cyanGlow, i * 0.9);
  }
  drawVlsBloom(ctx, opts, 10.6, -2.4, 1.1);

  npoly(ctx, [[-2.4, -2.0], [-1.2, -7.8], [5.4, -7.8], [6.6, -2.0]], hullDeep, hullOutline, 0.55);
  npoly(ctx, [[-1.8, -2.2], [-0.8, -7.4], [2.4, -7.4], [2.4, -2.2]], hullSpine);

  nsubWaterVeil(ctx, 20.0, 5.6, -0.8, m, opts.dim, opts);
  nsubPeriscopeBreak(ctx, 2.6, -7.8, m, 15.0, opts);

  nseg(ctx, 2.8, -7.8, 2.8, -17.4, m.edge, 2.2);
  nseg(ctx, 2.8, -7.8, 2.8, -17.4, m.stealthLit, 1.25);
  nseg(ctx, 2.8, -11.0, 2.8, -13.6, pal.lit, 1.55);
  npoly(ctx, [[1.6, -18.0], [4.2, -18.0], [4.2, -16.4], [1.6, -16.4]], m.ironDark, m.edge, 0.42);
  nseg(ctx, 2.0, -17.2, 4.0, -17.2, m.cyanGlow, 1.0);
  drawNavalSensorGlow(ctx, opts, 3.0, -17.2, 1.7, m.cyanGlow, 0.3);
  nseg(ctx, 0.2, -7.6, 0.2, -13.6, m.edge, 1.35);
  nseg(ctx, 0.2, -7.6, 0.2, -13.6, m.cyanGlow, 0.65);
  ndrawFlag(ctx, 0.2, -13.4, 4.4, 2.2, pal, m.edge, -1, opts);

  ctx.restore();
}

/* ===========================================================================
 * 5. E6 常规潜艇（nv_ssk）：水下深潜基洛/苍龙级 AIP 静音潜艇（短粗水滴艇体 + 醒目 X 形尾舵 + 静音通气管）
 * ======================================================================== */
function paintSsk(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  nsubWake(ctx, 17.6, 6.2, pal, opts.selected, opts.target, m, opts);
  ctx.save();
  ctx.scale(opts.facing, 1);
  applyNavalHull(ctx, opts, 'sub', -2.0);

  const hullDeep = opts.dim ? 'rgba(26, 42, 52, 0.76)' : 'rgba(12, 46, 68, 0.80)';
  const hullSpine = opts.dim ? 'rgba(68, 90, 102, 0.72)' : 'rgba(48, 126, 154, 0.78)';
  const hullOutline = opts.dim ? 'rgba(18, 30, 38, 0.50)' : 'rgba(8, 28, 44, 0.60)';

  ctx.beginPath();
  ctx.moveTo(-15.0, -0.4);
  ctx.quadraticCurveTo(-11.4, -3.4, -2.4, -4.4);
  ctx.lineTo(7.4, -4.4);
  ctx.quadraticCurveTo(15.2, -3.8, 15.8, -0.4);
  ctx.quadraticCurveTo(15.0, 2.6, 7.2, 2.8);
  ctx.lineTo(-3.4, 2.6);
  ctx.quadraticCurveTo(-11.6, 2.0, -15.0, -0.4);
  ctx.closePath();
  ctx.fillStyle = hullDeep;
  ctx.fill();
  ctx.strokeStyle = hullOutline;
  ctx.lineWidth = 0.66;
  ctx.stroke();

  npoly(ctx, [[-17.4, -3.6], [-13.6, -1.6], [-12.6, -0.4], [-16.0, -2.4]], hullSpine, hullOutline, 0.45);
  npoly(ctx, [[-17.4, 2.8], [-13.6, 0.8], [-12.6, -0.4], [-16.0, 1.6]], hullSpine, hullOutline, 0.45);

  npoly(ctx, [[-10.4, -1.0], [-3.2, -3.4], [8.2, -3.4], [13.8, -1.0], [8.0, 0.0], [-3.8, 0.0]], hullSpine);
  ctx.save();
  ctx.globalAlpha = 0.52;
  npoly(ctx, [[-6.2, -2.6], [6.6, -2.6], [6.0, -1.2], [-5.8, -1.2]], pal.lit);
  ctx.restore();

  npoly(ctx, [[-1.6, -2.0], [-0.4, -7.2], [4.6, -7.2], [5.4, -2.0]], hullDeep, hullOutline, 0.52);
  npoly(ctx, [[-1.2, -2.2], [-0.2, -6.8], [2.2, -6.8], [2.2, -2.2]], hullSpine);

  nsubWaterVeil(ctx, 17.2, 5.2, -0.8, m, opts.dim, opts);
  nsubPeriscopeBreak(ctx, 2.0, -7.2, m, 11.8, opts);

  nseg(ctx, 2.4, -7.2, 2.4, -15.4, m.edge, 1.95);
  nseg(ctx, 2.4, -7.2, 2.4, -15.4, m.stealthLit, 1.1);
  nseg(ctx, 2.4, -10.2, 2.4, -12.4, pal.lit, 1.4);
  npoly(ctx, [[1.8, -15.9], [4.2, -15.9], [4.2, -14.6], [1.8, -14.6]], m.ironDark, m.edge, 0.4);
  ncircle(ctx, 3.8, -15.3, 0.55, m.cyanGlow);
  drawNavalSensorGlow(ctx, opts, 3.8, -15.3, 1.35, m.cyanGlow, 1.1);
  nseg(ctx, -0.2, -7.0, -0.2, -12.4, m.edge, 1.5);
  nseg(ctx, -0.2, -7.0, -0.2, -12.4, m.steelMid, 0.8);
  ndrawFlag(ctx, -0.2, -12.2, 4.0, 2.0, pal, m.edge, -1, opts);

  ctx.restore();
}

/* ===========================================================================
 * 6. E6 两栖攻击舰（nv_amphib）：1×1 075/美利坚级全通直甲板两栖舰（2 架直升机 + 敞开尾坞舱气垫艇）
 * ======================================================================== */
function paintAmphib(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  nwaterWake(ctx, 19.6, 6.8, pal, opts.selected, opts.target, 2.0, opts);
  ctx.save();
  ctx.scale(opts.facing, 1);
  nbowFoam(ctx, 18.8, -18.0, 1.4, m, opts);
  const st = applyNavalHull(ctx, opts, 'capital');

  npoly(ctx, [
    [-17.6, 0.8],
    [-18.2, -7.2],
    [17.6, -7.4],
    [19.6, -6.4],
    [16.8, 0.8],
  ], m.stealthMid, m.edge, 0.66);
  npoly(ctx, [[-17.6, 0.8], [16.8, 0.8], [17.4, -0.9], [-17.7, -0.9]], m.hullRed);
  npoly(ctx, [[-18.0, -6.0], [18.6, -6.2], [19.2, -7.2], [-18.2, -7.0]], pal.mid);

  // 尾坞舱气垫登陆艇微浮气垫
  const lcacBob = st.active ? Math.sin(st.phase * 2.5) * 0.35 : 0;
  npoly(ctx, [[-17.8, -0.4], [-13.6, -0.4], [-13.6, -4.6], [-18.0, -4.6]], m.ironDark, m.edge, 0.48);
  npoly(ctx, [[-19.2, 0.6 + lcacBob], [-15.2, 0.6 + lcacBob], [-15.6, -1.6 + lcacBob], [-18.8, -1.6 + lcacBob]], m.stealthLit, m.edge, 0.42);
  nseg(ctx, -19.6, 1.0 + lcacBob * 0.4, -15.0, 1.0 + lcacBob * 0.4, m.foam, 1.0);

  npoly(ctx, [
    [-19.2, -7.2],
    [-15.6, -13.0],
    [17.2, -13.0],
    [20.4, -7.2],
  ], m.deckDark, m.edge, 0.66);
  nseg(ctx, -16.8, -8.2, 18.2, -8.2, m.whiteLit, 0.65);
  for (const hx of [-9.4, 7.6]) {
    ctx.beginPath();
    ctx.ellipse(hx, -9.8, 3.8, 1.4, 0, 0, Math.PI * 2);
    ctx.strokeStyle = m.amber;
    ctx.lineWidth = 0.85;
    ctx.stroke();
  }

  npoly(ctx, [[-2.0, -12.0], [-1.4, -18.4], [5.8, -18.4], [6.4, -12.0]], m.stealthLit, m.edge, 0.56);
  npoly(ctx, [[2.6, -12.0], [2.6, -18.4], [5.8, -18.4], [6.4, -12.0]], m.stealthShade);
  nseg(ctx, 1.6, -17.0, 5.6, -17.0, m.glassLit, 0.9);
  drawAegisFace(ctx, 0.4, -15.0, 2.2, 1.8, m, opts, 0.8);
  nseg(ctx, 3.4, -18.4, 3.4, -25.4, m.stealthShade, 0.95);
  if (st.active) {
    drawNavalRadar(ctx, opts, 3.4, -22.2, 2.6, 0.8, m.cyanGlow, 3.1);
  } else {
    nseg(ctx, 1.2, -22.2, 5.6, -22.2, m.cyanGlow, 0.8);
  }
  ndrawFlag(ctx, 3.4, -25.2, 5.0, 2.5, pal, m.edge, -1, opts);

  drawDeckHeli(ctx, -9.4, -10.2, 1.02, m, pal, opts, 1);
  drawDeckHeli(ctx, 7.6, -10.2, 1.02, m, pal, opts, 0);

  ctx.restore();
}

/* ===========================================================================
 * 7. E6 导弹快艇（nv_missile_boat）：022 型穿浪双体隐身导弹快艇（迷彩折面 + 巨型倾斜箱式导弹箱 + 移7高速白浪）
 * ======================================================================== */
function paintMissileBoat(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  nwaterWake(ctx, 15.6, 5.4, pal, opts.selected, opts.target, 2.0, opts);
  ctx.save();
  ctx.scale(opts.facing, 1);

  nbowFoam(ctx, 15.2, -13.2, 1.1, m, opts);
  const st = applyNavalHull(ctx, opts, 'boat');
  const sp = 1 + st.sailWeight * 0.72;
  nseg(ctx, 14.6, 0.8, 14.6 + 4.6 * sp, 0.8 - 2.4 * sp, m.foam, 1.65);
  nseg(ctx, -12.4, 1.4, -12.4 - 6.6 * sp, 2.8, m.foam, 1.45);
  nseg(ctx, -12.2, 0.0, -12.2 - 5.6 * sp, 0.2, m.foamSoft, 1.15);

  npoly(ctx, [
    [-13.0, 0.6],
    [-13.8, -3.6],
    [7.2, -4.4],
    [16.2, -3.4],
    [13.6, 0.6],
  ], m.stealthLit, m.edge, 0.62);
  npoly(ctx, [[-8.6, -0.2], [-2.0, -0.4], [0.4, -4.0], [-6.6, -3.8]], m.navalShade);
  npoly(ctx, [[4.4, -0.2], [11.2, -0.6], [13.2, -3.6], [6.6, -4.2]], m.glassMid);
  npoly(ctx, [[8.6, -2.4], [14.8, -2.6], [15.8, -3.5], [9.4, -3.6]], pal.lit, m.edge, 0.34);

  npoly(ctx, [[0.8, -4.2], [2.8, -8.4], [8.8, -8.2], [11.2, -4.2]], m.stealthLit, m.edge, 0.56);
  npoly(ctx, [[6.4, -4.2], [6.4, -8.3], [8.8, -8.2], [11.2, -4.2]], m.stealthShade);
  npoly(ctx, [[5.4, -7.2], [9.2, -7.1], [9.8, -5.8], [5.4, -5.9]], m.ironDark, m.edge, 0.35);

  npoly(ctx, [
    [-12.4, -4.2],
    [-11.2, -9.8],
    [-1.4, -12.6],
    [-0.4, -8.0],
    [-9.8, -4.2],
  ], m.stealthMid, m.edge, 0.6);
  npoly(ctx, [[-11.2, -9.8], [-1.4, -12.6], [-0.4, -11.4], [-10.2, -8.6]], m.stealthLit);
  nseg(ctx, -11.4, -6.8, -0.8, -9.8, m.ironDark, 0.65);
  npoly(ctx, [[-1.6, -12.4], [1.6, -12.6], [-0.8, -10.8]], m.orangeLit, m.edge, 0.38);
  npoly(ctx, [[-0.8, -10.4], [2.2, -10.6], [-0.2, -8.8]], m.orangeLit, m.edge, 0.38);
  drawVlsBloom(ctx, opts, 1.4, -11.2, 1.05);

  nseg(ctx, 5.2, -8.4, 3.8, -15.6, m.stealthShade, 0.9);
  if (st.active) {
    drawNavalRadar(ctx, opts, 3.9, -13.0, 2.1, 0.7, m.cyanGlow, 3.4);
  } else {
    nseg(ctx, 2.2, -13.0, 5.6, -13.0, m.cyanGlow, 0.8);
  }
  ndrawFlag(ctx, 3.8, -15.4, 4.6, 2.3, pal, m.edge, -1, opts);

  ctx.restore();
}

/* ===========================================================================
 * 8. E6 濒海战斗舰（nv_lcs）：独立级三体隐身濒海战斗舰（三体侧浮体 + 银白折面菱形舰桥 + 移7高速）
 * ======================================================================== */
function paintLcs(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  nwaterWake(ctx, 18.8, 6.4, pal, opts.selected, opts.target, 2.0, opts);
  ctx.save();
  ctx.scale(opts.facing, 1);

  nbowFoam(ctx, 18.6, -16.8, 1.2, m, opts);
  const st = applyNavalHull(ctx, opts, 'boat');
  nseg(ctx, 18.0, 0.6, 22.0 + st.sailWeight * 3.4, -1.6, m.foam, 1.55);
  nseg(ctx, -16.0, 1.6, -21.8 - st.sailWeight * 4.5, 2.8, m.foamSoft, 1.25);

  npoly(ctx, [
    [-16.4, 0.4],
    [-17.2, -4.6],
    [14.2, -5.2],
    [19.8, -3.4],
    [16.8, 0.4],
  ], m.whiteLit, m.edge, 0.62);
  npoly(ctx, [
    [-14.4, 1.6],
    [-13.0, -1.6],
    [3.8, -1.8],
    [7.4, 0.4],
    [4.4, 1.6],
  ], m.stealthLit, m.edge, 0.56);
  npoly(ctx, [[-14.0, 1.6], [4.4, 1.6], [5.4, 0.5], [-13.8, 0.5]], m.stealthShade);
  npoly(ctx, [[-17.0, -3.8], [17.8, -4.2], [18.8, -4.8], [-17.2, -4.6]], pal.lit);

  npoly(ctx, [[-17.2, -4.6], [-13.6, -7.6], [-2.2, -7.6], [-2.8, -4.6]], m.deckDark, m.edge, 0.46);
  ctx.beginPath();
  ctx.ellipse(-10.2, -6.0, 3.2, 1.1, 0, 0, Math.PI * 2);
  ctx.strokeStyle = m.whiteTop;
  ctx.lineWidth = 0.7;
  ctx.stroke();

  npoly(ctx, [
    [-3.4, -4.8],
    [0.2, -12.6],
    [7.8, -12.6],
    [11.4, -5.0],
  ], m.whiteTop, m.edge, 0.6);
  npoly(ctx, [[4.6, -5.0], [4.6, -12.6], [7.8, -12.6], [11.4, -5.0]], m.stealthMid);
  npoly(ctx, [[1.6, -11.2], [8.2, -11.2], [9.0, -9.6], [1.2, -9.6]], m.ironDark, m.edge, 0.36);

  drawVlsBloom(ctx, opts, 9.6, -6.2, 1.0);
  ndrawTurret(ctx, 13.8, -5.2, 2.8, 1.8, 1, 3.6, 1, m, m.whiteTop, m.stealthShade, opts, 0);
  nseg(ctx, 4.2, -12.6, 3.6, -21.2, m.stealthShade, 0.95);
  ncircle(ctx, 3.6, -21.6, 1.1, m.whiteTop, m.edge, 0.4);
  if (st.active) {
    drawNavalRadar(ctx, opts, 3.8, -18.0, 2.6, 0.85, m.cyanGlow, 3.2);
  } else {
    nseg(ctx, 1.4, -18.0, 6.2, -18.0, m.cyanGlow, 0.85);
  }
  ndrawFlag(ctx, 3.6, -21.2, 4.8, 2.4, pal, m.edge, -1, opts);

  ctx.restore();
}

/* ===========================================================================
 * 9. E6 无人艇（nv_usv）：极小无人自主突击快艇（移8全海最快 · 无驾驶窗 + 发光光电球 + 狂暴白浪尾迹）
 * ======================================================================== */
function paintUsv(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  nwaterWake(ctx, 12.6, 4.4, pal, opts.selected, opts.target, 2.0, opts);
  ctx.save();
  ctx.scale(opts.facing, 1);
  const st = applyNavalHull(ctx, opts, 'boat');

  const sp = 1 + st.sailWeight * 0.85 + (st.active ? Math.sin(st.phase * 4.2) * 0.08 : 0);
  nseg(ctx, 11.4, 0.4, 11.4 + 4.4 * sp, 0.4 - 2.2 * sp, m.foam, 1.65);
  nseg(ctx, 11.0, 1.0, 11.0 + 3.8 * sp, 1.0 + 1.8 * sp, m.foam, 1.4);
  nseg(ctx, -9.4, 0.8, -9.4 - 9.4 * sp, 2.2, m.foam, 1.6);
  nseg(ctx, -9.2, -0.2, -9.2 - 8.4 * sp, -0.6, m.foamSoft, 1.25);
  nseg(ctx, -10.0, 0.4, -10.0 - 10.6 * sp, 0.8, m.foamSoft, 0.95);

  npoly(ctx, [
    [-9.8, 0.6],
    [-10.4, -1.8],
    [5.8, -2.6],
    [12.4, -1.4],
    [10.2, 0.6],
  ], m.ironDark, m.edge, 0.58);
  npoly(ctx, [[-10.4, -1.8], [-8.0, -3.4], [6.4, -3.8], [12.4, -1.4]], m.stealthMid, m.edgeSoft, 0.44);
  npoly(ctx, [[3.4, -0.6], [10.8, -1.0], [11.8, -1.8], [4.2, -2.0]], pal.lit);

  npoly(ctx, [[-5.6, -3.2], [-4.6, -5.6], [3.6, -5.6], [4.8, -3.2]], m.stealthLit, m.edge, 0.48);
  ncircle(ctx, -2.4, -6.4, 1.65, m.whiteTop, m.edge, 0.42);
  ncircle(ctx, 2.4, -6.2, 1.35, m.ironDark, m.edge, 0.42);
  ncircle(ctx, 2.8, -6.2, 0.72, m.cyanGlow);
  drawNavalSensorGlow(ctx, opts, 2.8, -6.2, 2.1, m.cyanGlow, 0.5);
  nseg(ctx, -6.4, -4.4, -2.2, -5.4, m.orangeLit, 1.35);
  drawVlsBloom(ctx, opts, -1.2, -5.6, 0.85);
  nseg(ctx, -2.4, -8.0, -3.4, -12.8, m.stealthShade, 0.75);
  ndrawFlag(ctx, -3.4, -12.6, 3.8, 1.9, pal, m.edge, -1, opts);

  ctx.restore();
}

/* ===========================================================================
 * 10. E6 舰队补给舰（nv_oiler）：现代高速综合补给舰（双座标志性 H 形横向补给门架 + 悬垂橘黄油管 + 大油罐）
 * ======================================================================== */
function paintOiler(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  nwaterWake(ctx, 19.6, 6.8, pal, opts.selected, opts.target, 2.0, opts);
  ctx.save();
  ctx.scale(opts.facing, 1);
  nbowFoam(ctx, 18.6, -17.6, 1.4, m, opts);
  const st = applyNavalHull(ctx, opts, 'capital');

  npoly(ctx, [
    [-17.4, 0.8],
    [-18.0, -5.8],
    [15.4, -6.2],
    [19.2, -7.0],
    [16.6, 0.8],
  ], m.navalMid, m.edge, 0.64);
  npoly(ctx, [[-17.4, 0.8], [16.6, 0.8], [17.2, -1.0], [-17.5, -1.0]], m.hullRed);
  npoly(ctx, [[-17.8, -4.8], [18.2, -5.4], [18.8, -6.4], [-18.0, -5.8]], pal.mid);
  npoly(ctx, [[-18.0, -5.8], [-15.0, -8.8], [16.2, -9.4], [19.2, -7.0]], m.deckMid, m.edgeSoft, 0.45);

  for (const tx of [2.6, 10.4]) {
    npoly(ctx, [[tx - 2.6, -6.8], [tx - 2.6, -9.6], [tx + 2.6, -9.6], [tx + 2.6, -6.8]], m.whiteLit, m.edge, 0.45);
    npoly(ctx, [[tx - 2.6, -8.5], [tx + 2.6, -8.5], [tx + 2.6, -7.6], [tx - 2.6, -7.6]], m.orangeLit);
  }

  for (const gx of [-1.4, 6.8]) {
    nseg(ctx, gx - 1.6, -7.2, gx - 1.4, -18.2, m.stealthShade, 1.35);
    nseg(ctx, gx + 1.6, -7.2, gx + 1.4, -18.2, m.stealthLit, 1.25);
    nseg(ctx, gx - 2.4, -16.8, gx + 2.4, -16.8, m.amber, 1.45);
    nseg(ctx, gx - 1.8, -13.0, gx + 1.8, -13.0, m.stealthMid, 0.9);
  }
  // 随风微摆的悬垂橘黄加油软管
  const hoseSway = st.active ? Math.sin(st.phase * 1.9) * 0.9 : 0;
  ctx.beginPath();
  ctx.moveTo(-1.4, -16.4);
  ctx.quadraticCurveTo(2.7 + hoseSway * 0.5, -11.4 + hoseSway * 0.4, 6.8, -16.4);
  ctx.strokeStyle = m.orangeLit;
  ctx.lineWidth = 1.25;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(6.8, -16.4);
  ctx.quadraticCurveTo(11.4 - hoseSway * 0.4, -12.0 + hoseSway * 0.35, 14.2, -9.0);
  ctx.strokeStyle = m.amber;
  ctx.lineWidth = 1.05;
  ctx.stroke();

  npoly(ctx, [[-12.8, -6.6], [-12.8, -15.4], [-5.2, -15.4], [-4.8, -6.8]], m.whiteTop, m.edge, 0.58);
  npoly(ctx, [[-8.0, -6.8], [-8.0, -15.4], [-5.2, -15.4], [-4.8, -6.8]], m.stealthLit);
  npoly(ctx, [[-11.6, -14.2], [-5.6, -14.2], [-5.4, -12.6], [-11.6, -12.6]], m.glassLit, m.edge, 0.36);
  npoly(ctx, [[-12.4, -15.4], [-11.8, -20.0], [-9.2, -20.0], [-8.8, -15.4]], m.stealthShade, m.edge, 0.48);
  npoly(ctx, [[-12.1, -18.0], [-9.1, -18.0], [-9.0, -16.8], [-12.2, -16.8]], pal.lit);
  drawNavalSmoke(ctx, opts, -10.5, -20.6, false, 0.65);
  nseg(ctx, -6.4, -15.4, -6.4, -24.6, m.stealthShade, 0.9);
  drawNavalRadar(ctx, opts, -6.4, -21.2, 2.2, 0.7, m.cyanGlow, 2.8);
  ndrawFlag(ctx, -6.4, -24.4, 5.2, 2.6, pal, m.edge, -1, opts);

  ctx.restore();
}

/* ===========================================================================
 * 11. E6 海上钻井平台（nv_oil_platform）：严格 45° 等轴斜俯视立体结构
 * ======================================================================== */
function paintOilPlatform(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  nwaterWake(ctx, 18.6, 7.2, pal, opts.selected, opts.target, 2.2, opts);
  const idle = opts.idle;
  const lap = idle ? Math.sin(idle.wheel * 2.2) * 0.25 : 0;

  const drawLeg = (lx: number, yTop: number, yWater: number, isBack = false) => {
    const hw = 1.45;
    ctx.beginPath();
    ctx.ellipse(lx, yWater + 0.3, 2.9 + lap, 1.05 + lap * 0.4, 0, 0, Math.PI * 2);
    ctx.strokeStyle = isBack ? m.foamSoft : m.foam;
    ctx.lineWidth = 0.85;
    ctx.stroke();
    npoly(ctx, [[lx - hw, yWater], [lx - hw * 0.88, yTop], [lx + hw * 0.88, yTop], [lx + hw, yWater]], m.orangeMid, m.edge, 0.5);
    if (!isBack) {
      npoly(ctx, [[lx - hw, yWater], [lx - hw * 0.88, yTop], [lx + 0.05, yTop], [lx + 0.05, yWater]], m.orangeLit);
    }
  };
  const drawJacketBrace = (x0: number, y0Top: number, y0Bot: number, x1: number, y1Top: number, y1Bot: number, col: string) => {
    nseg(ctx, x0, y0Top + 1.4, x1, y1Bot - 1.2, col, 0.78);
    nseg(ctx, x0, y0Bot - 1.2, x1, y1Top + 1.4, col, 0.78);
    nseg(ctx, x0, (y0Top + y0Bot) * 0.52, x1, (y1Top + y1Bot) * 0.52, m.ironDark, 0.72);
  };

  const legN = { x: 0, yt: -12.6, yb: -2.8 };
  const legW = { x: -11.2, yt: -9.4, yb: 0.5 };
  const legE = { x: 11.2, yt: -9.4, yb: 0.5 };
  const legS = { x: 0, yt: -6.2, yb: 3.8 };

  drawLeg(legN.x, legN.yt, legN.yb, true);
  drawJacketBrace(legN.x, legN.yt, legN.yb, legW.x, legW.yt, legW.yb, m.stealthShade);
  drawJacketBrace(legN.x, legN.yt, legN.yb, legE.x, legE.yt, legE.yb, m.ironDark);
  drawLeg(legW.x, legW.yt, legW.yb, false);
  drawLeg(legE.x, legE.yt, legE.yb, false);
  drawJacketBrace(legW.x, legW.yt, legW.yb, legS.x, legS.yt, legS.yb, m.steelMid);
  drawJacketBrace(legE.x, legE.yt, legE.yb, legS.x, legS.yt, legS.yb, m.stealthShade);
  drawLeg(legS.x, legS.yt, legS.yb, false);

  const dN: readonly [number, number] = [0, -14.4];
  const dW: readonly [number, number] = [-14.6, -10.0];
  const dS: readonly [number, number] = [0, -5.6];
  const dE: readonly [number, number] = [14.6, -10.0];
  const thick = 2.7;
  npoly(ctx, [dW, dS, [dS[0], dS[1] + thick], [dW[0], dW[1] + thick]], m.stealthMid, m.edge, 0.6);
  npoly(ctx, [dS, dE, [dE[0], dE[1] + thick], [dS[0], dS[1] + thick]], m.stealthShade, m.edge, 0.6);
  npoly(ctx, [dW, dS, [dS[0], dS[1] + 1.15], [dW[0], dW[1] + 1.15]], pal.lit);
  npoly(ctx, [dS, dE, [dE[0], dE[1] + 1.15], [dS[0], dS[1] + 1.15]], pal.mid);
  npoly(ctx, [dN, dW, dS, dE], m.deckMid, m.edge, 0.62);
  nseg(ctx, -7.3, -12.2, 7.3, -7.8, m.edgeSoft, 0.4);
  nseg(ctx, 7.3, -12.2, -7.3, -7.8, m.edgeSoft, 0.4);

  const isoBox = (
    cx: number,
    cy: number,
    u: number,
    v: number,
    h: number,
    topCol: string,
    leftCol: string,
    rightCol: string,
  ) => {
    const ux = u * 0.955;
    const uy = -u * 0.295;
    const vx = v * 0.955;
    const vy = v * 0.295;
    const pN: readonly [number, number] = [cx + ux - vx, cy + uy - vy];
    const pE: readonly [number, number] = [cx + ux + vx, cy + uy + vy];
    const pS: readonly [number, number] = [cx - ux + vx, cy - uy + vy];
    const pW: readonly [number, number] = [cx - ux - vx, cy - uy - vy];
    const lift = (p: readonly [number, number]): readonly [number, number] => [p[0], p[1] - h];
    npoly(ctx, [pW, pS, lift(pS), lift(pW)], leftCol, m.edge, 0.5);
    npoly(ctx, [pS, pE, lift(pE), lift(pS)], rightCol, m.edge, 0.5);
    npoly(ctx, [lift(pN), lift(pW), lift(pS), lift(pE)], topCol, m.edge, 0.5);
    return { pN, pE, pS, pW, lift };
  };

  const cabin = isoBox(-6.6, -10.8, 3.0, 2.2, 4.4, m.whiteTop, m.whiteLit, m.stealthMid);
  nseg(ctx, cabin.pW[0] + 1.0, cabin.pW[1] - 2.7, cabin.pS[0] - 0.8, cabin.pS[1] - 2.7, m.glassLit, 1.05);
  nseg(ctx, -13.6, -10.2, -16.8, -13.0, m.ironDark, 0.85);
  nseg(ctx, -11.4, -10.8, -15.2, -13.2, m.steelMid, 0.85);
  ctx.fillStyle = m.ironDark;
  ctx.strokeStyle = m.amber;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.ellipse(-15.6, -13.2, 4.5, 1.9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  nseg(ctx, -16.4, -13.2, -14.8, -13.2, m.whiteTop, 0.78);
  nseg(ctx, -16.4, -14.0, -16.4, -12.4, m.whiteTop, 0.78);
  nseg(ctx, -14.8, -14.0, -14.8, -12.4, m.whiteTop, 0.78);

  // 伴生气燃烧火炬臂 + 熊熊摇曳火焰
  isoBox(6.6, -10.6, 2.4, 2.0, 3.4, m.amber, m.orangeLit, m.orangeMid);
  nseg(ctx, 9.6, -11.6, 19.2, -20.8, m.steelMid, 1.3);
  nseg(ctx, 10.6, -10.4, 19.2, -20.8, m.ironDark, 0.72);
  drawNavalFlame(ctx, opts, 19.6, -20.6, 3.8, 6.2, m, 0.7);

  const baseY = -10.2;
  const topY = -28.0;
  const bRx = 4.3;
  const bRy = 1.45;
  const tRx = 1.45;
  const tRy = 0.5;
  const ptAt = (corner: 'N' | 'W' | 'E' | 'S', t: number): readonly [number, number] => {
    const rx = bRx + (tRx - bRx) * t;
    const ry = bRy + (tRy - bRy) * t;
    const y = baseY + (topY - baseY) * t;
    if (corner === 'N') return [0, y - ry];
    if (corner === 'S') return [0, y + ry];
    if (corner === 'W') return [-rx, y];
    return [rx, y];
  };
  const drawTrussFace = (cA: 'N' | 'W' | 'E' | 'S', cB: 'N' | 'W' | 'E' | 'S', braceCol: string, tiers: number) => {
    for (let i = 0; i < tiers; i++) {
      const t0 = i / tiers;
      const t1 = (i + 1) / tiers;
      const a0 = ptAt(cA, t0);
      const b0 = ptAt(cB, t0);
      const a1 = ptAt(cA, t1);
      const b1 = ptAt(cB, t1);
      nseg(ctx, a0[0], a0[1], b1[0], b1[1], braceCol, 0.62);
      nseg(ctx, b0[0], b0[1], a1[0], a1[1], braceCol, 0.62);
      nseg(ctx, a1[0], a1[1], b1[0], b1[1], braceCol, 0.58);
    }
  };
  const bn = ptAt('N', 0), tn = ptAt('N', 1);
  const bw = ptAt('W', 0), tw = ptAt('W', 1);
  const be = ptAt('E', 0), te = ptAt('E', 1);
  const bs = ptAt('S', 0), ts = ptAt('S', 1);
  nseg(ctx, bn[0], bn[1], tn[0], tn[1], m.ironDark, 1.0);
  drawTrussFace('N', 'W', 'rgba(42, 52, 62, 0.62)', 4);
  drawTrussFace('N', 'E', 'rgba(30, 38, 46, 0.62)', 4);
  nseg(ctx, 0, baseY + 0.4, 0, topY, m.gunDark, 1.1);
  // 钻台顶驱往复升降块
  const kellyY = baseY - 6.0 + (idle ? Math.sin(idle.wheel * 2.4) * 2.4 : 0);
  ncircle(ctx, 0, kellyY, 1.05, m.amber, m.edge, 0.35);
  drawTrussFace('W', 'S', m.steelLit, 4);
  drawTrussFace('E', 'S', m.stealthShade, 4);
  nseg(ctx, bw[0], bw[1], tw[0], tw[1], m.steelLit, 1.3);
  nseg(ctx, be[0], be[1], te[0], te[1], m.stealthShade, 1.3);
  nseg(ctx, bs[0], bs[1], ts[0], ts[1], m.whiteLit, 1.35);
  npoly(ctx, [tn, tw, ts, te], m.orangeLit, m.edge, 0.52);
  drawNavalSensorGlow(ctx, opts, 0, topY - 0.5, 2.0, m.orangeLit, 0.2);
  nseg(ctx, 0, topY - 0.5, 0, topY - 4.2, m.ironDark, 0.85);
  ndrawFlag(ctx, 0, topY - 4.0, 5.4, 2.7, pal, m.edge, -1, opts);
}

/* ===========================================================================
 * 12. E6 海军船台（nv-naval-yard）：现代巨型超级船坞（高科钢构总装厂房 + 巨型亮橘色龙门吊 + 在建隐身战舰与激光焊弧）
 * ======================================================================== */
function paintNavalYard(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  const idle = opts.idle;
  const craneSlide = idle ? Math.sin(idle.wheel * 0.65) * 1.8 : 0;
  const laserPulse = idle ? 0.75 + 0.45 * Math.abs(Math.sin(idle.wheel * 11.5)) : 1;

  nshadow(ctx, 0.4, 3.4, 19.4, 7.8);

  npoly(ctx, [
    [-18.8, 1.6],
    [1.6, 8.4],
    [18.8, 2.2],
    [18.8, -0.6],
    [1.6, 5.6],
    [-18.8, -1.2],
  ], m.stealthShade, m.edge, 0.64);
  npoly(ctx, [
    [-18.8, -1.2],
    [-1.4, -7.6],
    [18.8, -0.6],
    [1.6, 5.6],
  ], m.concLit, m.edge, 0.64);

  npoly(ctx, [
    [-3.4, -1.4],
    [1.8, -3.6],
    [15.6, 1.2],
    [10.4, 3.6],
  ], m.glassMid, m.edge, 0.52);
  nseg(ctx, -3.4, -1.4, 10.4, 3.6, m.amber, 0.8);

  npoly(ctx, [
    [-1.6, -1.4],
    [10.8, 2.2],
    [14.0, 0.4],
    [11.6, -1.8],
    [1.4, -4.6],
    [-2.0, -2.8],
  ], m.stealthLit, m.edge, 0.56);
  npoly(ctx, [[-1.6, -1.4], [10.8, 2.2], [12.4, 1.2], [10.6, 1.0], [-1.4, -2.2]], m.hullRed);
  npoly(ctx, [[1.6, -3.4], [5.8, -2.2], [6.4, -4.4], [2.4, -5.6]], m.stealthMid, m.edge, 0.44);
  // 高科青蓝激光焊接脉动光弧
  ncircle(ctx, 8.2, -1.8, 1.35 * laserPulse, m.cyanGlow);
  ncircle(ctx, 8.2, -1.8, 0.6 * laserPulse, m.whiteTop);
  drawNavalSensorGlow(ctx, opts, 8.2, -1.8, 2.6, m.cyanGlow, 0.4);

  npoly(ctx, [
    [-17.2, -0.8],
    [-17.2, -10.8],
    [-8.6, -13.8],
    [-8.6, -3.8],
  ], m.stealthLit, m.edge, 0.6);
  npoly(ctx, [
    [-8.6, -3.8],
    [-8.6, -13.8],
    [-3.4, -11.8],
    [-3.4, -1.8],
  ], m.stealthShade, m.edge, 0.6);
  npoly(ctx, [
    [-17.6, -10.8],
    [-12.2, -15.6],
    [-3.0, -11.8],
    [-8.6, -13.8],
  ], m.whiteTop, m.edge, 0.56);
  npoly(ctx, [[-16.0, -6.2], [-9.4, -8.6], [-9.4, -10.6], [-16.0, -8.2]], m.glassLit, m.edge, 0.36);
  nseg(ctx, -16.2, -4.8, -9.2, -7.2, m.cyanGlow, 1.0);
  npoly(ctx, [[-8.0, -9.2], [-4.0, -7.6], [-4.0, -5.4], [-8.0, -7.0]], pal.lit, m.edge, 0.4);

  // 巨型亮橘红“歌利亚”龙门吊（悬吊舰桥分段缓慢横移合拢）
  nseg(ctx, -2.4, -3.6, -0.4, -22.6, m.orangeMid, 2.2);
  nseg(ctx, 1.4, -4.8, -0.4, -22.6, m.orangeLit, 1.9);
  nseg(ctx, 12.8, 3.0, 14.0, -17.4, m.orangeMid, 2.2);
  nseg(ctx, 16.4, 1.4, 14.0, -17.4, m.orangeLit, 1.9);
  npoly(ctx, [
    [-3.6, -23.6],
    [16.8, -18.2],
    [16.8, -15.2],
    [-3.6, -20.6],
  ], m.orangeLit, m.edge, 0.64);
  npoly(ctx, [[-3.6, -21.8], [16.8, -16.4], [16.8, -15.2], [-3.6, -20.6]], m.orangeMid);
  npoly(ctx, [[3.8, -21.4], [9.8, -19.8], [9.8, -18.2], [3.8, -19.8]], pal.lit, m.whiteTop, 0.42);
  const dy = craneSlide * 0.265;
  nseg(ctx, 6.2 + craneSlide, -17.8 + dy, 6.2 + craneSlide, -10.8 + dy, m.ironDark, 0.72);
  nseg(ctx, 8.2 + craneSlide, -17.2 + dy, 8.2 + craneSlide, -10.2 + dy, m.ironDark, 0.72);
  npoly(ctx, [[4.6 + craneSlide, -10.8 + dy], [9.8 + craneSlide, -9.4 + dy], [9.8 + craneSlide, -7.0 + dy], [4.6 + craneSlide, -8.4 + dy]], m.whiteLit, m.edge, 0.5);

  nseg(ctx, -0.4, -22.8, -0.4, -29.2, m.stealthShade, 0.95);
  ndrawFlag(ctx, -0.4, -29.0, 6.4, 3.2, pal, m.edge, 1, opts);
}

export const NAVAL_E6_UNIT_SPECS: Record<string, Era1UnitSpec> = {
  // 2×2 大型核动力超级航母（footprint: 2）
  nv_carrier: { paint: paintNuclearCarrier, waterUnit: true, ringRx: 25.4, ringRy: 9.4, barY: 12.2, hitTop: 36 },
  nv_large_cruiser: { paint: paintLargeCruiser, waterUnit: true, ringRx: 20.0, ringRy: 6.8, barY: 10.6, hitTop: 30 },
  nv_aegis: { paint: paintAegis, waterUnit: true, ringRx: 19.2, ringRy: 6.4, barY: 10.4, hitTop: 30 },
  nv_attack_sub: { paint: paintAttackSub, waterUnit: true, ringRx: 19.8, ringRy: 6.8, barY: 10.0, hitTop: 21 },
  nv_ssk: { paint: paintSsk, waterUnit: true, ringRx: 17.4, ringRy: 6.2, barY: 10.0, hitTop: 19 },
  nv_amphib: { paint: paintAmphib, waterUnit: true, ringRx: 19.2, ringRy: 6.8, barY: 10.6, hitTop: 28 },
  nv_missile_boat: { paint: paintMissileBoat, waterUnit: true, ringRx: 15.2, ringRy: 5.4, barY: 9.8, hitTop: 19 },
  nv_lcs: { paint: paintLcs, waterUnit: true, ringRx: 18.4, ringRy: 6.4, barY: 10.2, hitTop: 25 },
  nv_usv: { paint: paintUsv, waterUnit: true, ringRx: 12.4, ringRy: 4.4, barY: 9.4, hitTop: 16 },
  nv_oiler: { paint: paintOiler, waterUnit: true, ringRx: 19.2, ringRy: 6.8, barY: 10.6, hitTop: 26 },
  nv_oil_platform: { paint: paintOilPlatform, waterUnit: true, ringRx: 18.0, ringRy: 7.2, barY: 10.8, hitTop: 34 },
  'nv-naval-yard': { paint: paintNavalYard, ringRx: 18.0, ringRy: 7.2, barY: 10.8, hitTop: 32 },
};
