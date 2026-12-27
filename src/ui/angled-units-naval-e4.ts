/**
 * 海军扩展（`naval`）时代 4 斜俯视 3D 微缩美术（蒸汽铁甲时代 · 共 8 个单位）。
 *
 * - 建筑（1）：`nv-shipyard`（造船厂，红砖蒸汽厂房 + 钢桁架龙门吊 + 滑道在建铁甲船壳）
 * - 水面/潜航（7）：
 *   `nv_frigate`（护卫舰）、`nv_monitor`（浅水重炮舰）、`nv_torpedo_boat`（鱼雷艇）、
 *   `nv_minelayer`（布雷舰）、`nv_minesweeper`（扫雷舰）、`nv_submarine`（潜艇）、
 *   `nv_transport`（运输舰）
 *
 * 材质时代语言：铆钉黑铁/暗蓝灰钢舷 + 蒸汽红砖/黄铜管件 + 高烟囱煤炭烟羽 + 清晰功能剪影，
 * 与时代 2–3 的暖木风帆以及时代 5 的二战海灰巨舰形成鲜明代际演进。
 */

import type { Era1UnitSpec } from './angled-units-era1.ts';
import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';
import {
  getNavalMat,
  nbowFoam,
  ncircle,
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
import { applyNavalHull, drawNavalSensorGlow, drawNavalSmoke } from './combat-naval.ts';

/** 辅助：画蒸汽时代斜烟囱（带顶部黑边、黄铜/阵营箍环与动态飘散煤烟） */
function drawSteamFunnel(
  ctx: CanvasRenderingContext2D,
  x: number,
  yBase: number,
  w: number,
  h: number,
  rake: number,
  bodyColor: string,
  bandColor: string,
  m: NavalMat,
  smokeScale = 1,
  opts?: AngledUnitPaintOpts,
): void {
  const hw = w * 0.5;
  const tx = x + rake;
  const ty = yBase - h;
  npoly(ctx, [
    [x - hw, yBase],
    [tx - hw * 0.92, ty],
    [tx + hw * 0.92, ty],
    [x + hw, yBase],
  ], bodyColor, m.edge, 0.52);
  npoly(ctx, [
    [x + hw * 0.1, yBase],
    [tx + hw * 0.1, ty],
    [tx + hw * 0.92, ty],
    [x + hw, yBase],
  ], 'rgba(20, 24, 30, 0.28)');
  const capH = Math.max(1.5, h * 0.22);
  const cx0 = x + rake * (1 - capH / h);
  npoly(ctx, [
    [cx0 - hw * 0.96, ty + capH],
    [tx - hw * 0.94, ty],
    [tx + hw * 0.94, ty],
    [cx0 + hw * 0.96, ty + capH],
  ], m.ironDark, m.edge, 0.42);
  const by0 = ty + capH + 0.5;
  const by1 = by0 + Math.max(1.2, h * 0.16);
  const bx0 = x + rake * ((yBase - by0) / h);
  const bx1 = x + rake * ((yBase - by1) / h);
  npoly(ctx, [
    [bx1 - hw * 0.95, by1],
    [bx0 - hw * 0.93, by0],
    [bx0 + hw * 0.93, by0],
    [bx1 + hw * 0.95, by1],
  ], bandColor);
  if (smokeScale > 0) {
    if (opts) {
      drawNavalSmoke(ctx, opts, tx, ty - 0.8, true, smokeScale);
    } else {
      ncircle(ctx, tx - 1.2 * smokeScale, ty - 1.5 * smokeScale, 1.5 * smokeScale, m.smoke);
      ncircle(ctx, tx - 3.6 * smokeScale, ty - 3.0 * smokeScale, 2.1 * smokeScale, m.smoke);
      ncircle(ctx, tx - 6.6 * smokeScale, ty - 4.0 * smokeScale, 2.5 * smokeScale, 'rgba(68, 72, 78, 0.34)');
    }
  }
}

/** 辅助：画经典触角水雷（黑铁圆球 + 6 根黄铜/警示触角） */
function drawHornedMine(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, m: NavalMat): void {
  const angles = [-2.55, -1.55, -0.55, 0.35, 2.75];
  for (const a of angles) {
    const x1 = cx + Math.cos(a) * (r + 1.15);
    const y1 = cy + Math.sin(a) * (r + 1.15);
    nseg(ctx, cx, cy, x1, y1, m.edge, 0.85);
    ncircle(ctx, x1, y1, 0.42, m.amber);
  }
  ncircle(ctx, cx, cy, r, m.ironDark, m.edge, 0.48);
  ncircle(ctx, cx - r * 0.28, cy - r * 0.28, r * 0.36, m.ironLit);
}

/** 辅助：画细索具 */
function rig(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, m: NavalMat): void {
  nseg(ctx, x0, y0, x1, y1, m.edgeSoft, 0.38);
}

/* ===========================================================================
 * 1. E4 造船厂（nv-shipyard）：红砖蒸汽锅炉厂房 + 钢桁架龙门吊 + 滑道铁甲船壳
 * ======================================================================== */
function paintShipyard(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  const idle = opts.idle;
  const craneSlide = idle ? Math.sin(idle.wheel * 0.72) * 1.6 : 0;
  const sparkOn = !idle || Math.sin(idle.wheel * 9.5) > -0.15;
  const sparkR = idle ? 0.8 + 0.55 * Math.abs(Math.sin(idle.wheel * 13.2)) : 1;

  nshadow(ctx, 0.4, 3.2, 18.8, 7.6);

  // 厚重混凝土干船坞台基（3/4 斜俯视厚度）
  npoly(ctx, [
    [-18.2, 1.4],
    [1.6, 8.0],
    [18.2, 2.0],
    [18.2, -0.6],
    [1.6, 5.4],
    [-18.2, -1.2],
  ], m.concShade, m.edge, 0.62);
  npoly(ctx, [
    [-18.2, -1.2],
    [-1.4, -7.2],
    [18.2, -0.6],
    [1.6, 5.4],
  ], m.concLit, m.edge, 0.62);
  npoly(ctx, [
    [-2.8, -1.4],
    [1.8, -3.2],
    [14.8, 1.2],
    [10.2, 3.2],
  ], m.ironDark, m.edgeSoft, 0.48);
  nseg(ctx, -1.6, -1.4, 12.6, 2.4, m.steelMid, 0.7);
  nseg(ctx, 0.8, -2.5, 14.2, 1.4, m.steelMid, 0.7);

  // 滑道上正在铆接建造的铁甲船壳
  npoly(ctx, [
    [-1.2, -1.5],
    [10.6, 1.8],
    [13.4, 0.4],
    [11.4, -1.8],
    [1.4, -4.4],
    [-1.8, -3.0],
  ], m.ironMid, m.edge, 0.56);
  npoly(ctx, [
    [-1.2, -1.5],
    [10.6, 1.8],
    [12.4, 0.9],
    [10.6, 0.7],
    [-1.0, -2.3],
  ], m.hullRed);
  for (let i = 0; i < 5; i++) {
    const t = i / 4;
    const rx = 0.2 + t * 9.8;
    const ry = -3.0 + t * 2.5;
    nseg(ctx, rx, ry + 0.6, rx + 0.6, ry - 2.3, m.ironLit, 0.82);
    nseg(ctx, rx + 0.6, ry - 2.3, rx + 2.2, ry - 1.4, m.steelMid, 0.65);
  }
  // 闪烁弧焊火花
  if (sparkOn) {
    ncircle(ctx, 7.6, -2.0, 1.15 * sparkR, m.flameMid);
    ncircle(ctx, 7.6, -2.0, 0.58 * sparkR, m.flameCore);
  }

  // 左侧维多利亚红砖蒸汽工棚
  npoly(ctx, [
    [-16.4, -0.6],
    [-16.4, -9.8],
    [-8.6, -12.6],
    [-8.6, -3.4],
  ], m.brickLit, m.edge, 0.58);
  npoly(ctx, [
    [-8.6, -3.4],
    [-8.6, -12.6],
    [-3.6, -10.8],
    [-3.6, -1.6],
  ], m.brickDark, m.edge, 0.58);
  npoly(ctx, [
    [-17.2, -9.4],
    [-12.6, -14.8],
    [-7.8, -12.6],
    [-8.6, -12.6],
  ], m.ironMid, m.edge, 0.58);
  npoly(ctx, [
    [-12.6, -14.8],
    [-7.4, -12.8],
    [-2.8, -10.4],
    [-8.6, -12.6],
  ], m.ironLit, m.edge, 0.58);
  for (let i = 0; i < 3; i++) {
    const wx = -14.8 + i * 2.3;
    const wy = -4.2 - i * 0.8;
    npoly(ctx, [[wx, wy], [wx + 1.3, wy - 0.5], [wx + 1.3, wy - 3.0], [wx, wy - 2.5]], m.amber, m.edge, 0.36);
  }
  npoly(ctx, [[-8.2, -8.8], [-4.0, -7.2], [-4.0, -5.2], [-8.2, -6.8]], pal.mid, m.edge, 0.4);
  npoly(ctx, [[-8.2, -8.8], [-6.0, -8.0], [-6.0, -6.0], [-8.2, -6.8]], pal.lit);

  // 高耸红砖蒸汽大烟囱 + 动态飘散煤烟
  npoly(ctx, [
    [-14.6, -11.4],
    [-14.0, -24.0],
    [-11.6, -24.0],
    [-11.0, -11.4],
  ], m.brickMid, m.edge, 0.55);
  npoly(ctx, [
    [-14.3, -24.0],
    [-11.3, -24.0],
    [-11.3, -22.2],
    [-14.3, -22.2],
  ], m.ironDark, m.edge, 0.42);
  drawNavalSmoke(ctx, opts, -12.8, -24.5, true, 1.35);

  // 跨越滑道的高大钢桁架龙门起重机（缓慢往复吊运装甲钢板）
  nseg(ctx, -2.0, -3.2, 0.2, -20.8, m.ironDark, 1.7);
  nseg(ctx, 1.4, -4.4, 0.2, -20.8, m.ironMid, 1.5);
  nseg(ctx, 12.6, 2.8, 13.6, -16.2, m.ironDark, 1.7);
  nseg(ctx, 15.8, 1.2, 13.6, -16.2, m.ironMid, 1.5);
  nseg(ctx, -1.0, -11.0, 0.8, -11.8, m.steelMid, 0.8);
  nseg(ctx, 13.1, -6.8, 14.8, -7.8, m.steelMid, 0.8);
  npoly(ctx, [
    [-2.4, -21.2],
    [15.6, -16.6],
    [15.6, -14.6],
    [-2.4, -19.2],
  ], m.ironLit, m.edge, 0.58);
  for (let i = 0; i < 4; i++) {
    const x0 = -1.2 + i * 3.9;
    const y0 = -19.5 + i * 1.0;
    const x1 = x0 + 3.8;
    const y1 = y0 + 1.0;
    nseg(ctx, x0, y0 - 1.5, x1, y1, m.ironDark, 0.65);
    nseg(ctx, x0, y0, x1, y1 - 1.5, m.ironDark, 0.65);
  }
  const dy = craneSlide * 0.255;
  npoly(ctx, [[5.4 + craneSlide, -17.6 + dy], [9.2 + craneSlide, -16.6 + dy], [9.2 + craneSlide, -15.2 + dy], [5.4 + craneSlide, -16.2 + dy]], pal.mid, m.edge, 0.45);
  nseg(ctx, 6.6 + craneSlide, -15.6 + dy, 6.6 + craneSlide, -9.6 + dy, m.ironDark, 0.65);
  nseg(ctx, 8.2 + craneSlide, -15.2 + dy, 8.2 + craneSlide, -9.2 + dy, m.ironDark, 0.65);
  npoly(ctx, [[4.6 + craneSlide, -9.6 + dy], [10.4 + craneSlide, -8.2 + dy], [10.4 + craneSlide, -6.4 + dy], [4.6 + craneSlide, -7.8 + dy]], m.steelLit, m.edge, 0.5);

  // 龙门吊顶阵营旗
  nseg(ctx, 0.2, -20.8, 0.2, -27.2, m.ironDark, 0.9);
  ndrawFlag(ctx, 0.2, -27.0, 6.2, 3.4, pal, m.edge, 1, opts);
}

/* ===========================================================================
 * 2. E4 护卫舰（nv_frigate）：高速蒸汽螺旋桨护卫舰（双斜烟囱 + 双桅 + 前后速射炮）
 * ======================================================================== */
function paintFrigate(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  nwaterWake(ctx, 18.2, 6.4, pal, opts.selected, opts.target, 2.0, opts);
  ctx.save();
  ctx.scale(opts.facing, 1);
  nbowFoam(ctx, 17.4, -15.8, 1.2, m, opts);
  applyNavalHull(ctx, opts, 'ship');

  npoly(ctx, [
    [-15.4, 0.4],
    [-16.4, -4.6],
    [-4.0, -5.0],
    [13.4, -5.6],
    [18.6, -6.2],
    [15.4, 0.4],
  ], m.ironDark, m.edge, 0.64);
  npoly(ctx, [
    [-15.4, 0.4],
    [15.4, 0.4],
    [16.0, -1.0],
    [-15.6, -1.0],
  ], m.hullRed);
  npoly(ctx, [
    [-16.0, -2.5],
    [17.2, -3.4],
    [17.8, -4.8],
    [-16.2, -4.0],
  ], m.whiteLit);
  npoly(ctx, [
    [-16.2, -4.2],
    [17.8, -5.0],
    [18.2, -5.8],
    [-16.4, -4.8],
  ], pal.mid);
  for (let i = 0; i < 6; i++) {
    ncircle(ctx, -11.4 + i * 4.5, -3.5 - i * 0.14, 0.62, m.ironDark);
  }
  npoly(ctx, [
    [-16.4, -4.6],
    [-13.8, -6.6],
    [15.6, -7.4],
    [18.6, -6.2],
    [13.4, -5.6],
  ], m.teakLit, m.edgeSoft, 0.42);

  nseg(ctx, -10.0, -6.4, -11.2, -20.2, m.woodDark, 1.05);
  nseg(ctx, 8.0, -6.8, 6.8, -21.8, m.woodDark, 1.1);
  nseg(ctx, -13.4, -15.4, -8.4, -16.2, m.woodMid, 0.85);
  nseg(ctx, 4.4, -16.6, 9.8, -17.4, m.woodMid, 0.9);
  rig(ctx, 6.8, -21.4, 17.6, -6.2, m);
  rig(ctx, 6.8, -20.4, -11.0, -19.2, m);
  rig(ctx, -11.2, -19.6, -15.8, -5.0, m);

  npoly(ctx, [
    [2.0, -6.6],
    [2.0, -11.6],
    [6.8, -11.8],
    [7.4, -6.8],
  ], m.whiteTop, m.edge, 0.54);
  npoly(ctx, [[4.6, -10.8], [6.6, -10.9], [6.8, -9.2], [4.6, -9.1]], m.glassLit, m.edge, 0.35);
  npoly(ctx, [[1.6, -11.6], [7.4, -11.9], [7.4, -12.6], [1.6, -12.3]], m.ironMid, m.edge, 0.42);
  npoly(ctx, [[-8.6, -6.6], [-5.8, -6.6], [-6.2, -5.6], [-8.2, -5.6]], m.whiteLit, m.edge, 0.38);

  // 双座后倾赭黄蒸汽烟囱（动态煤烟）
  drawSteamFunnel(ctx, 0.2, -6.8, 3.0, 9.6, -1.6, m.brassMid, pal.lit, m, 0.92, opts);
  drawSteamFunnel(ctx, -5.0, -6.6, 2.9, 9.2, -1.5, m.brassMid, pal.lit, m, 0.82, opts);

  // 前后各一座速射主炮（齐射后坐 + 炮口火光）
  ndrawTurret(ctx, 11.8, -6.8, 4.2, 2.5, 1, 5.4, 1, m, m.ironLit, m.ironDark, opts, 0);
  ndrawTurret(ctx, -11.8, -6.2, 3.8, 2.3, 1, 4.2, -1, m, m.ironLit, m.ironDark, opts, 1);

  ndrawFlag(ctx, 6.8, -21.8, 5.4, 2.8, pal, m.edge, -1, opts);
  nseg(ctx, -15.6, -5.2, -16.8, -14.2, m.ironDark, 0.72);
  ndrawFlag(ctx, -16.8, -14.0, 4.4, 2.4, pal, m.edge, -1, opts);
  ctx.restore();
}

/* ===========================================================================
 * 3. E4 浅水重炮舰（nv_monitor）：极低矮宽铁甲浮台 + 居中巨型圆筒旋转炮塔 + 双联巨炮
 * ======================================================================== */
function paintMonitor(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  nwaterWake(ctx, 17.8, 6.6, pal, opts.selected, opts.target, 2.0, opts);
  ctx.save();
  ctx.scale(opts.facing, 1);
  nbowFoam(ctx, 16.0, -15.2, 1.4, m, opts);
  const st = applyNavalHull(ctx, opts, 'capital');

  npoly(ctx, [
    [-15.8, 1.2],
    [-17.0, -2.0],
    [16.8, -2.4],
    [15.6, 1.2],
  ], m.ironDark, m.edge, 0.68);
  npoly(ctx, [
    [-16.4, -0.4],
    [16.2, -0.8],
    [16.6, -2.0],
    [-16.8, -1.6],
  ], m.ironMid);
  npoly(ctx, [
    [-14.6, -1.4],
    [14.2, -1.7],
    [14.2, -2.4],
    [-14.6, -2.1],
  ], pal.mid);
  npoly(ctx, [
    [-17.0, -2.0],
    [-12.2, -5.8],
    [12.8, -6.0],
    [16.8, -2.4],
  ], m.ironLit, m.edge, 0.62);
  for (let i = -8; i <= 10; i += 4.5) {
    nseg(ctx, i - 1.2, -2.2, i + 1.0, -5.8, m.edgeSoft, 0.42);
  }

  drawSteamFunnel(ctx, -9.2, -4.6, 3.6, 8.6, -0.8, m.ironDark, pal.lit, m, 1.15, opts);
  nseg(ctx, -13.0, -4.2, -13.0, -8.2, m.brassMid, 1.35);
  ncircle(ctx, -12.6, -8.4, 1.2, m.brassLit, m.edge, 0.45);
  nseg(ctx, -15.4, -3.4, -15.8, -11.4, m.ironDark, 0.85);
  ndrawFlag(ctx, -15.8, -11.2, 5.2, 2.8, pal, m.edge, -1, opts);

  npoly(ctx, [
    [9.4, -4.0],
    [9.4, -8.0],
    [13.4, -8.0],
    [13.8, -4.0],
  ], m.ironMid, m.edge, 0.56);
  npoly(ctx, [[9.4, -8.0], [10.4, -9.2], [14.0, -9.2], [13.4, -8.0]], m.ironLit, m.edge, 0.5);
  nseg(ctx, 10.6, -6.6, 13.0, -6.6, m.amber, 0.85);

  // 核心视觉锚点：舯部巨型圆柱形装甲旋转炮塔
  ctx.fillStyle = 'rgba(18, 22, 26, 0.56)';
  ctx.beginPath();
  ctx.ellipse(0.6, -4.1, 7.6, 2.7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-6.4, -13.4);
  ctx.lineTo(-6.4, -4.8);
  ctx.ellipse(0.6, -4.8, 7.0, 2.3, 0, Math.PI, 0, true);
  ctx.lineTo(7.6, -13.4);
  ctx.closePath();
  ctx.fillStyle = m.ironMid;
  ctx.fill();
  ctx.save();
  ctx.clip();
  npoly(ctx, [[-6.5, -13.4], [-1.0, -13.4], [-1.0, -2.2], [-6.5, -2.2]], m.ironLit);
  npoly(ctx, [[3.0, -13.4], [7.8, -13.4], [7.8, -2.2], [3.0, -2.2]], m.ironDark);
  ctx.beginPath();
  ctx.ellipse(0.6, -6.2, 7.0, 2.2, 0, 0, Math.PI);
  ctx.strokeStyle = pal.mid;
  ctx.lineWidth = 1.8;
  ctx.stroke();
  for (const rx of [-3.6, 0.6, 4.4]) {
    nseg(ctx, rx, -12.0, rx, -3.2, 'rgba(20, 24, 30, 0.34)', 0.45);
  }
  ctx.restore();
  ctx.beginPath();
  ctx.moveTo(-6.4, -13.4);
  ctx.lineTo(-6.4, -4.8);
  ctx.ellipse(0.6, -4.8, 7.0, 2.3, 0, Math.PI, 0, true);
  ctx.lineTo(7.6, -13.4);
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.64;
  ctx.stroke();

  ctx.fillStyle = m.steelMid;
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.62;
  ctx.beginPath();
  ctx.ellipse(0.6, -13.4, 7.0, 2.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ncircle(ctx, -0.4, -13.8, 1.7, m.ironDark, m.edge, 0.45);
  ncircle(ctx, -0.7, -14.1, 0.7, m.brassLit);

  // 炮盾防弹护罩 + 双联超大口径岸轰重炮管（齐射深度后坐 + 炽焰闪光）
  npoly(ctx, [[4.6, -11.8], [7.8, -12.0], [7.8, -8.2], [4.6, -8.0]], m.ironDark, m.edge, 0.48);
  const rec = st.kick * 3.8;
  const elev = st.active ? Math.sin(st.phase * 0.7) * 0.4 : 0;
  for (const offY of [-1.15, 0.95]) {
    const bx0 = 5.4;
    const by0 = -10.1 + offY;
    const bx1 = 17.8 - rec;
    const by1 = -14.7 + offY * 0.85 + rec * 0.37 - elev;
    nseg(ctx, bx0, by0, bx1, by1, m.edge, 2.8);
    nseg(ctx, bx0, by0, bx1, by1, m.gunMid, 1.7);
    nseg(ctx, bx0 + 0.6, by0 - 0.3, bx1 - 0.8, by1 - 0.2, m.steelLit, 0.55);
    ncircle(ctx, bx1, by1, 0.95, m.gunDark, m.edge, 0.4);
    if (st.kick > 0.18) {
      ctx.save();
      ctx.globalAlpha *= Math.min(1, st.kick) * 0.94;
      ncircle(ctx, bx1 + 2.0, by1 - 0.7, 2.6 * st.kick, '#ffb63a');
      ncircle(ctx, bx1 + 1.2, by1 - 0.4, 1.3 * st.kick, '#fff7c4');
      ctx.restore();
    }
  }
  ctx.restore();
}

/* ===========================================================================
 * 4. E4 鱼雷艇（nv_torpedo_boat）：短小极低速攻艇 + 龟背破浪舰艏 + 旋转黄铜鱼雷发射管
 * ======================================================================== */
function paintTorpedoBoat(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  nwaterWake(ctx, 14.8, 5.2, pal, opts.selected, opts.target, 2.0, opts);
  ctx.save();
  ctx.scale(opts.facing, 1);
  const st = applyNavalHull(ctx, opts, 'boat');

  // 强化高速破浪白沫 V 字尾迹（航行时翻涌拉长）
  const sp = 1 + st.sailWeight * 0.72 + (st.active ? Math.sin(st.phase * 3.2) * 0.08 : 0);
  nseg(ctx, 14.6, 0.8, 14.6 + 3.6 * sp, 0.8 - 2.4 * sp, m.foam, 1.65);
  nseg(ctx, 14.2, 1.4, 14.2 + 3.2 * sp, 1.4 + 1.6 * sp, m.foam, 1.45);
  nseg(ctx, -12.0, 1.6, -12.0 - 6.2 * sp, 2.8, m.foam, 1.4);
  nseg(ctx, -11.4, 0.2, -11.4 - 5.4 * sp, -0.4, m.foamSoft, 1.1);

  npoly(ctx, [
    [-12.6, 0.6],
    [-13.4, -2.4],
    [6.6, -3.2],
    [15.4, -2.6],
    [13.4, 0.6],
  ], m.ironDark, m.edge, 0.6);
  npoly(ctx, [
    [-13.4, -2.4],
    [-10.8, -4.2],
    [7.2, -4.8],
    [15.4, -2.6],
    [6.6, -3.2],
  ], m.ironMid, m.edgeSoft, 0.45);
  npoly(ctx, [
    [6.4, -0.6],
    [13.8, -1.2],
    [14.8, -2.5],
    [7.2, -2.6],
  ], pal.lit, m.edge, 0.36);

  npoly(ctx, [
    [3.8, -4.4],
    [4.4, -7.8],
    [8.2, -7.6],
    [9.0, -4.4],
  ], m.ironLit, m.edge, 0.54);
  nseg(ctx, 6.0, -6.4, 8.0, -6.4, m.glassLit, 0.9);

  drawSteamFunnel(ctx, 1.2, -4.4, 2.6, 8.2, -2.2, m.ironDark, pal.lit, m, 1.12, opts);

  // 后甲板独立可旋转重型鱼雷发射管（发射瞬间管体后挫 + 压缩气白雾）
  const tubeShift = -st.kick * 1.4;
  npoly(ctx, [[-9.6, -3.6], [-9.0, -5.6], [-5.2, -5.6], [-4.8, -3.6]], m.ironLit, m.edge, 0.48);
  nseg(ctx, -11.4 + tubeShift, -6.2, -3.0 + tubeShift, -7.6, m.edge, 3.0);
  nseg(ctx, -11.4 + tubeShift, -6.2, -3.0 + tubeShift, -7.6, m.steelMid, 1.85);
  nseg(ctx, -10.8 + tubeShift, -6.6, -4.0 + tubeShift, -7.7, m.steelLit, 0.65);
  npoly(ctx, [[-3.4 + tubeShift, -8.4], [-0.4 + tubeShift, -8.1], [-2.9 + tubeShift, -6.8]], m.brassLit, m.edge, 0.42);
  ncircle(ctx, -0.7 + tubeShift, -7.9, 0.62, m.orangeLit);
  if (st.kick > 0.15) {
    ctx.save();
    ctx.globalAlpha *= Math.min(1, st.kick) * 0.78;
    ncircle(ctx, 1.2, -7.8, 2.2 * st.kick, 'rgba(232, 250, 255, 0.9)');
    ctx.restore();
  }

  nseg(ctx, 6.0, -7.8, 5.0, -14.8, m.ironDark, 0.8);
  ndrawFlag(ctx, 5.0, -14.6, 4.6, 2.4, pal, m.edge, -1, opts);
  ctx.restore();
}

/* ===========================================================================
 * 5. E4 布雷舰（nv_minelayer）：厚实高舷船体 + 前置舰桥 + 后甲板双轨三枚触角水雷与尾滑槽
 * ======================================================================== */
function paintMinelayer(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  nwaterWake(ctx, 17.6, 6.4, pal, opts.selected, opts.target, 2.0, opts);
  ctx.save();
  ctx.scale(opts.facing, 1);
  nbowFoam(ctx, 16.4, -16.2, 1.3, m, opts);
  const st = applyNavalHull(ctx, opts, 'ship');

  npoly(ctx, [
    [-16.2, 0.6],
    [-16.8, -5.8],
    [14.0, -6.0],
    [17.4, -5.6],
    [15.0, 0.6],
  ], m.ironMid, m.edge, 0.64);
  npoly(ctx, [[-16.2, 0.6], [15.0, 0.6], [15.6, -0.9], [-16.3, -0.9]], m.hullRed);
  npoly(ctx, [[-16.6, -4.4], [16.6, -4.6], [17.0, -5.5], [-16.7, -5.4]], pal.mid);
  for (let i = 0; i < 5; i++) {
    ncircle(ctx, -11.4 + i * 5.6, -2.8, 0.6, m.ironDark);
  }
  npoly(ctx, [
    [-16.8, -5.8],
    [-13.8, -8.6],
    [13.6, -8.6],
    [17.4, -5.6],
  ], m.deckMid, m.edge, 0.5);

  npoly(ctx, [
    [-19.2, -2.4],
    [-16.4, -5.6],
    [-14.6, -5.6],
    [-17.4, -2.0],
  ], m.ironDark, m.edge, 0.5);
  const mineSlide = st.active ? Math.sin(st.phase * 1.4) * 0.45 : 0;
  drawHornedMine(ctx, -17.8 + mineSlide * 0.6, -3.2 - mineSlide, 1.85, m);

  nseg(ctx, -14.8, -6.4, 2.2, -6.4, m.steelLit, 0.72);
  nseg(ctx, -13.4, -7.8, 2.8, -7.8, m.steelLit, 0.72);
  drawHornedMine(ctx, -11.4, -8.2, 2.1, m);
  drawHornedMine(ctx, -6.4, -8.2, 2.1, m);
  drawHornedMine(ctx, -1.4, -8.2, 2.1, m);

  npoly(ctx, [
    [3.6, -6.6],
    [3.6, -13.4],
    [10.8, -13.4],
    [11.4, -6.6],
  ], m.ironLit, m.edge, 0.58);
  npoly(ctx, [[7.6, -6.6], [7.6, -13.4], [10.8, -13.4], [11.4, -6.6]], m.ironDark);
  npoly(ctx, [[5.0, -12.2], [10.2, -12.2], [10.4, -10.4], [5.0, -10.4]], m.glassLit, m.edge, 0.38);
  npoly(ctx, [[3.0, -13.4], [11.4, -13.4], [11.4, -14.4], [3.0, -14.4]], m.whiteTop, m.edge, 0.45);

  drawSteamFunnel(ctx, 2.0, -8.2, 3.0, 9.8, -0.6, m.ironDark, pal.lit, m, 0.85, opts);

  ndrawTurret(ctx, 13.6, -7.2, 3.0, 1.8, 1, 3.0, 1, m, m.ironLit, m.ironDark, opts, 0);
  nseg(ctx, 8.2, -14.4, 8.2, -23.0, m.ironDark, 0.95);
  nseg(ctx, 5.8, -18.8, 10.6, -18.8, m.ironMid, 0.72);
  ndrawFlag(ctx, 8.2, -22.8, 5.6, 3.0, pal, m.edge, -1, opts);
  ctx.restore();
}

/* ===========================================================================
 * 6. E4 扫雷舰（nv_minesweeper）：高飘艏护航拖网舰 + 高耸瞭望桅 + 尾扫雷吊架与橙色扫雷浮标
 * ======================================================================== */
function paintMinesweeper(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  nwaterWake(ctx, 16.6, 6.0, pal, opts.selected, opts.target, 2.0, opts);
  ctx.save();
  ctx.scale(opts.facing, 1);
  nbowFoam(ctx, 15.8, -13.6, 1.2, m, opts);
  const st = applyNavalHull(ctx, opts, 'ship');

  // 舰尾随浪起伏的亮橙色扫雷浮标（Paravane）与水花
  const floatBob = st.active ? Math.sin(st.phase * 2.1 - 1.2) * 0.85 : 0;
  npoly(ctx, [
    [-20.8, 0.9 + floatBob],
    [-19.6, -0.9 + floatBob],
    [-17.2, -0.5 + floatBob],
    [-17.8, 1.3 + floatBob],
  ], m.orangeLit, m.edge, 0.5);
  npoly(ctx, [[-19.6, -0.9 + floatBob], [-18.2, -0.7 + floatBob], [-18.6, 0.5 + floatBob], [-20.0, 0.3 + floatBob]], m.amber);
  nseg(ctx, -21.4, 1.4 + floatBob * 0.5, -17.2, 1.9 + floatBob * 0.5, m.foam, 1.0);
  nseg(ctx, -21.0, 0.3 + floatBob * 0.5, -22.6 - st.sailWeight * 2.8, 1.2, m.foamSoft, 0.85);

  // 动态扩散的反潜声纳探知波纹（呼应 nv-asw）
  const sp1 = st.active ? (st.phase * 0.32) % 1 : 0.25;
  const sp2 = st.active ? (st.phase * 0.32 + 0.5) % 1 : 0.72;
  for (const sp of [sp1, sp2]) {
    ctx.save();
    ctx.globalAlpha *= st.active ? (1 - sp) * 0.82 : 0.75;
    ctx.beginPath();
    ctx.arc(15.2, 1.6, 3.0 + sp * 5.2, -0.62, 0.62);
    ctx.strokeStyle = m.cyanGlow;
    ctx.lineWidth = 0.95 - sp * 0.28;
    ctx.stroke();
    ctx.restore();
  }

  npoly(ctx, [
    [-12.8, 0.6],
    [-13.4, -4.4],
    [7.2, -5.0],
    [16.2, -7.0],
    [13.8, 0.6],
  ], m.navalMid, m.edge, 0.62);
  npoly(ctx, [[-12.8, 0.6], [13.8, 0.6], [14.4, -0.9], [-13.0, -0.9]], m.hullRed);
  npoly(ctx, [[-13.2, -3.6], [15.4, -5.6], [15.8, -6.5], [-13.4, -4.4]], pal.mid);
  for (let i = 0; i < 4; i++) {
    ncircle(ctx, -8.2 + i * 5.2, -2.5 - i * 0.35, 0.55, m.ironDark);
  }
  npoly(ctx, [
    [-13.4, -4.4],
    [-11.0, -6.6],
    [13.4, -8.2],
    [16.2, -7.0],
  ], m.teakMid, m.edgeSoft, 0.44);

  npoly(ctx, [[-10.2, -5.6], [-10.2, -8.0], [-7.2, -8.0], [-7.2, -5.6]], m.brassMid, m.edge, 0.48);
  nseg(ctx, -11.4, -5.4, -13.6, -12.0, m.ironDark, 1.35);
  nseg(ctx, -9.6, -6.2, -13.6, -12.0, m.ironMid, 1.1);
  nseg(ctx, -8.8, -7.4, -13.6, -12.0, m.edgeSoft, 0.65);
  ncircle(ctx, -13.6, -12.0, 0.95, m.orangeLit, m.edge, 0.42);
  nseg(ctx, -13.6, -11.2, -18.5, -0.4 + floatBob, m.edge, 1.15);
  nseg(ctx, -13.6, -11.2, -18.5, -0.4 + floatBob, m.steelLit, 0.55);

  npoly(ctx, [
    [0.8, -6.2],
    [0.8, -12.4],
    [6.6, -12.6],
    [7.0, -6.4],
  ], m.whiteTop, m.edge, 0.56);
  npoly(ctx, [[2.6, -11.4], [6.2, -11.6], [6.4, -10.0], [2.6, -9.8]], m.glassLit, m.edge, 0.36);
  drawSteamFunnel(ctx, -2.8, -6.4, 2.7, 9.0, -0.8, m.brassMid, pal.lit, m, 0.78, opts);

  nseg(ctx, 4.4, -12.6, 4.0, -25.4, m.ironDark, 1.05);
  npoly(ctx, [[2.4, -19.2], [5.8, -19.2], [5.4, -17.4], [2.8, -17.4]], m.whiteLit, m.edge, 0.45);
  nseg(ctx, 1.0, -22.2, 7.2, -22.2, m.ironMid, 0.75);
  rig(ctx, 4.0, -24.8, 15.6, -7.0, m);
  rig(ctx, 4.0, -23.6, -9.2, -7.0, m);
  ndrawFlag(ctx, 4.0, -25.4, 5.4, 2.8, pal, m.edge, -1, opts);

  ndrawTurret(ctx, 10.6, -7.4, 3.2, 2.0, 1, 3.8, 1, m, m.navalLit, m.navalShade, opts, 0);
  ctx.restore();
}

/* ===========================================================================
 * 7. E4 潜艇（nv_submarine）：深潜海面下的一战 U 艇剪影 + 水面折射波纹覆盖 + 破水潜望镜与羽状尾迹
 * ======================================================================== */
function paintSubmarine(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  nsubWake(ctx, 18.2, 6.4, pal, opts.selected, opts.target, m, opts);
  ctx.save();
  ctx.scale(opts.facing, 1);
  applyNavalHull(ctx, opts, 'sub', -2.0);

  const hullDeep = opts.dim ? 'rgba(28, 42, 54, 0.74)' : 'rgba(10, 42, 66, 0.80)';
  const hullSpine = opts.dim ? 'rgba(66, 86, 100, 0.72)' : 'rgba(42, 114, 148, 0.78)';
  const hullOutline = opts.dim ? 'rgba(18, 28, 38, 0.50)' : 'rgba(6, 26, 42, 0.62)';

  ctx.beginPath();
  ctx.moveTo(-16.2, -0.2);
  ctx.quadraticCurveTo(-13.4, -3.4, -4.0, -3.8);
  ctx.lineTo(9.8, -3.6);
  ctx.quadraticCurveTo(16.6, -3.0, 17.6, -0.6);
  ctx.quadraticCurveTo(15.6, 2.0, 8.8, 2.2);
  ctx.lineTo(-9.6, 2.0);
  ctx.quadraticCurveTo(-15.0, 1.6, -16.2, -0.2);
  ctx.closePath();
  ctx.fillStyle = hullDeep;
  ctx.fill();
  ctx.strokeStyle = hullOutline;
  ctx.lineWidth = 0.68;
  ctx.stroke();

  npoly(ctx, [[-17.8, -1.4], [-15.2, -3.2], [-14.0, -0.4], [-16.6, 1.2]], hullDeep, hullOutline, 0.45);
  npoly(ctx, [[10.6, 0.8], [13.8, 2.0], [12.4, 2.8], [9.4, 1.6]], hullSpine);
  npoly(ctx, [[10.2, -3.2], [13.2, -4.2], [12.0, -4.8], [9.0, -3.6]], hullSpine);

  npoly(ctx, [
    [-12.2, -1.2],
    [-6.0, -3.0],
    [9.4, -2.8],
    [15.4, -1.2],
    [9.0, -0.2],
    [-6.2, -0.2],
  ], hullSpine);
  ctx.save();
  ctx.globalAlpha = 0.50;
  npoly(ctx, [[-6.2, -2.6], [5.8, -2.5], [5.4, -1.0], [-5.8, -1.0]], pal.lit);
  ctx.restore();

  npoly(ctx, [
    [-3.6, -2.0],
    [-3.0, -7.0],
    [2.8, -7.0],
    [3.6, -2.0],
  ], hullDeep, hullOutline, 0.55);
  npoly(ctx, [[-3.2, -2.2], [-2.8, -6.7], [0.0, -6.7], [0.0, -2.2]], hullSpine);
  nseg(ctx, 7.6, -2.6, 11.4, -3.8, hullOutline, 1.25);

  nsubWaterVeil(ctx, 17.8, 5.2, -0.8, m, opts.dim, opts);
  nsubPeriscopeBreak(ctx, 0.6, -7.0, m, 12.2, opts);

  nseg(ctx, 0.8, -7.0, 0.8, -16.0, m.edge, 2.0);
  nseg(ctx, 0.8, -7.0, 0.8, -16.0, m.steelLit, 1.15);
  nseg(ctx, 0.8, -10.2, 0.8, -12.6, pal.lit, 1.45);
  npoly(ctx, [[0.4, -16.5], [3.2, -16.5], [3.2, -15.1], [0.4, -15.1]], m.ironDark, m.edge, 0.42);
  ncircle(ctx, 2.9, -15.8, 0.62, m.cyanGlow);
  drawNavalSensorGlow(ctx, opts, 2.9, -15.8, 1.4, m.cyanGlow, 0.4);
  nseg(ctx, -1.6, -6.8, -1.6, -12.4, m.edge, 1.45);
  nseg(ctx, -1.6, -6.8, -1.6, -12.4, m.steelMid, 0.75);
  nseg(ctx, -1.6, -12.4, -0.5, -12.4, m.ironDark, 0.9);
  ndrawFlag(ctx, -1.6, -12.0, 4.0, 2.1, pal, m.edge, -1, opts);

  ctx.restore();
}

/* ===========================================================================
 * 8. E4 运输舰（nv_transport）：宽大高舷蒸汽运兵商船 + 白色中央舰桥 + 双吊杆货舱与救生艇
 * ======================================================================== */
function paintTransport(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  nwaterWake(ctx, 18.8, 6.8, pal, opts.selected, opts.target, 2.0, opts);
  ctx.save();
  ctx.scale(opts.facing, 1);
  nbowFoam(ctx, 17.6, -16.8, 1.4, m, opts);
  applyNavalHull(ctx, opts, 'capital');

  npoly(ctx, [
    [-16.8, 0.8],
    [-17.6, -6.4],
    [-6.6, -6.6],
    [13.4, -6.8],
    [18.2, -7.2],
    [15.8, 0.8],
  ], m.ironDark, m.edge, 0.64);
  npoly(ctx, [[-16.8, 0.8], [15.8, 0.8], [16.5, -1.2], [-17.0, -1.2]], m.hullRed);
  npoly(ctx, [[-17.4, -4.6], [17.6, -5.2], [18.0, -6.6], [-17.6, -6.0]], m.ironMid);
  npoly(ctx, [[-17.5, -5.6], [17.8, -6.2], [18.1, -7.0], [-17.6, -6.4]], pal.mid);
  npoly(ctx, [
    [-17.6, -6.4],
    [-14.6, -9.2],
    [14.8, -9.6],
    [18.2, -7.2],
  ], m.teakMid, m.edgeSoft, 0.45);

  npoly(ctx, [[7.2, -7.0], [7.2, -9.4], [13.4, -9.5], [13.4, -7.1]], m.sailMid, m.edge, 0.48);
  npoly(ctx, [[7.2, -9.4], [8.4, -10.4], [14.2, -10.5], [13.4, -9.5]], m.sailLit, m.edge, 0.42);
  nseg(ctx, 9.4, -7.1, 10.2, -10.4, m.woodDark, 0.55);
  nseg(ctx, 11.6, -7.1, 12.4, -10.4, m.woodDark, 0.55);
  npoly(ctx, [[-13.8, -6.8], [-13.8, -9.2], [-7.4, -9.2], [-7.4, -6.8]], m.sailMid, m.edge, 0.48);
  npoly(ctx, [[-13.8, -9.2], [-12.6, -10.2], [-6.6, -10.2], [-7.4, -9.2]], m.sailLit, m.edge, 0.42);
  nseg(ctx, -11.6, -6.8, -10.8, -10.2, m.woodDark, 0.55);
  nseg(ctx, -9.4, -6.8, -8.6, -10.2, m.woodDark, 0.55);

  npoly(ctx, [
    [-6.2, -7.2],
    [-6.2, -11.4],
    [5.6, -11.6],
    [6.0, -7.4],
  ], m.whiteTop, m.edge, 0.58);
  npoly(ctx, [[1.4, -7.4], [1.4, -11.5], [5.6, -11.6], [6.0, -7.4]], m.whiteLit);
  for (let i = 0; i < 5; i++) {
    ncircle(ctx, -4.6 + i * 2.3, -9.4, 0.58, m.ironDark);
  }
  npoly(ctx, [[-5.6, -11.4], [-2.2, -11.4], [-2.5, -10.2], [-5.3, -10.2]], m.orangeLit, m.edge, 0.42);
  nseg(ctx, -5.2, -11.4, -5.2, -12.4, m.ironDark, 0.55);
  nseg(ctx, -2.6, -11.4, -2.6, -12.4, m.ironDark, 0.55);

  npoly(ctx, [
    [-1.4, -11.5],
    [-1.4, -14.8],
    [5.0, -15.0],
    [5.2, -11.6],
  ], m.whiteTop, m.edge, 0.55);
  npoly(ctx, [[2.4, -11.6], [2.4, -14.9], [5.0, -15.0], [5.2, -11.6]], m.whiteLit);
  for (let i = 0; i < 4; i++) {
    const wx = -0.6 + i * 1.3;
    npoly(ctx, [[wx, -13.9], [wx + 0.9, -13.9], [wx + 0.9, -12.6], [wx, -12.6]], m.glassLit, m.edge, 0.32);
  }
  npoly(ctx, [[-1.8, -14.8], [5.4, -15.0], [5.4, -15.6], [-1.8, -15.4]], m.ironMid, m.edge, 0.42);

  drawSteamFunnel(ctx, -3.2, -11.5, 3.4, 10.6, -0.8, m.brassMid, pal.lit, m, 0.95, opts);

  nseg(ctx, 6.4, -8.4, 6.4, -22.2, m.ironDark, 1.15);
  nseg(ctx, 6.4, -12.0, 12.6, -17.4, m.brassMid, 0.95);
  rig(ctx, 6.4, -21.6, 12.6, -17.4, m);
  rig(ctx, 12.6, -17.4, 11.4, -10.2, m);
  nseg(ctx, -6.6, -8.2, -6.6, -21.4, m.ironDark, 1.15);
  nseg(ctx, -6.6, -11.8, -12.6, -16.8, m.brassMid, 0.95);
  rig(ctx, -6.6, -20.8, -12.6, -16.8, m);
  rig(ctx, -12.6, -16.8, -11.0, -10.0, m);

  nseg(ctx, -16.6, -6.8, -17.4, -13.6, m.ironDark, 0.8);
  ndrawFlag(ctx, -17.4, -13.4, 5.2, 2.8, pal, m.edge, -1, opts);
  ctx.restore();
}

export const NAVAL_E4_UNIT_SPECS: Record<string, Era1UnitSpec> = {
  'nv-shipyard': { paint: paintShipyard, ringRx: 17.5, ringRy: 7.0, barY: 10.6, hitTop: 30 },
  nv_frigate: { paint: paintFrigate, waterUnit: true, ringRx: 17.5, ringRy: 6.4, barY: 10.2, hitTop: 26 },
  nv_monitor: { paint: paintMonitor, waterUnit: true, ringRx: 17.4, ringRy: 6.5, barY: 10.2, hitTop: 22 },
  nv_torpedo_boat: { paint: paintTorpedoBoat, waterUnit: true, ringRx: 14.5, ringRy: 5.2, barY: 9.8, hitTop: 19 },
  nv_minelayer: { paint: paintMinelayer, waterUnit: true, ringRx: 17.2, ringRy: 6.4, barY: 10.2, hitTop: 26 },
  nv_minesweeper: { paint: paintMinesweeper, waterUnit: true, ringRx: 16.4, ringRy: 6.0, barY: 10.0, hitTop: 28 },
  nv_submarine: { paint: paintSubmarine, waterUnit: true, ringRx: 17.6, ringRy: 6.2, barY: 10.0, hitTop: 22 },
  nv_transport: { paint: paintTransport, waterUnit: true, ringRx: 18.2, ringRy: 6.8, barY: 10.4, hitTop: 26 },
};
