/**
 * 海军扩展（`naval`）时代 5 斜俯视 3D 微缩美术（机械化与二战巨舰时代 · 共 12 个单位）。
 *
 * - 巡洋舰族（3）：`nv_cruiser`（装甲巡洋舰）、`nv_heavy_cruiser`（重巡洋舰）、`nv_light_cruiser`（轻巡洋舰）
 * - 潜航与两栖（2）：`nv_fleet_sub`（远洋潜艇·水下层）、`nv_landing_ship`（登陆舰 LST）
 * - 航母与主力舰（5）：`nv_fleet_carrier`（舰队航母 · 2×2 大型单位）、`nv_battlecruiser`（战列巡洋舰）、
 *   `nv_battleship`（战列舰）、`nv_light_carrier`（轻型航空母舰）、`nv_aviation_battleship`（航空战列舰）
 * - 后勤辅助舰（2）：`nv_sub_tender`（潜母）、`nv_repair_ship`（维修舰）
 *
 * 材质时代语言：二战海灰钢甲（navalLit/Mid/Shade/Deep）+ 柚木飞行/主甲板 + 暗钢多联装重炮塔 +
 * 三脚/宝塔桅楼 + 统一水下潜航折射水幕（`nv_fleet_sub`）。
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
  nsubPeriscopeBreak,
  nsubWake,
  nsubWaterVeil,
  nwaterWake,
  type NavalMat,
} from './angled-units-naval-parts.ts';
import {
  applyNavalHull,
  drawNavalRadar,
  drawNavalSensorGlow,
  drawNavalSmoke,
} from './combat-naval.ts';

/** 辅助：二战海军钢烟囱（带斜角黑帽、阵营箍带与动态飘散尾烟） */
function drawWarshipFunnel(
  ctx: CanvasRenderingContext2D,
  x: number,
  yBase: number,
  w: number,
  h: number,
  rake: number,
  bodyColor: string,
  bandColor: string,
  m: NavalMat,
  smokeScale = 0.75,
  opts?: AngledUnitPaintOpts,
): void {
  const hw = w * 0.5;
  const tx = x + rake;
  const ty = yBase - h;
  npoly(ctx, [
    [x - hw, yBase],
    [tx - hw * 0.9, ty],
    [tx + hw * 0.9, ty],
    [x + hw, yBase],
  ], bodyColor, m.edge, 0.5);
  npoly(ctx, [
    [x + hw * 0.1, yBase],
    [tx + hw * 0.1, ty],
    [tx + hw * 0.9, ty],
    [x + hw, yBase],
  ], 'rgba(20, 26, 34, 0.28)');
  const capH = Math.max(1.3, h * 0.22);
  const cx0 = x + rake * (1 - capH / h);
  npoly(ctx, [
    [cx0 - hw * 0.94, ty + capH],
    [tx - hw * 0.92, ty],
    [tx + hw * 0.92, ty],
    [cx0 + hw * 0.94, ty + capH],
  ], m.ironDark, m.edge, 0.4);
  const by0 = ty + capH + 0.4;
  const by1 = by0 + Math.max(1.0, h * 0.16);
  const bx0 = x + rake * ((yBase - by0) / h);
  const bx1 = x + rake * ((yBase - by1) / h);
  npoly(ctx, [
    [bx1 - hw * 0.92, by1],
    [bx0 - hw * 0.9, by0],
    [bx0 + hw * 0.9, by0],
    [bx1 + hw * 0.92, by1],
  ], bandColor);
  if (smokeScale > 0) {
    if (opts) {
      drawNavalSmoke(ctx, opts, tx, ty - 0.7, true, smokeScale);
    } else {
      ncircle(ctx, tx - 1.0 * smokeScale, ty - 1.3 * smokeScale, 1.3 * smokeScale, m.smoke);
      ncircle(ctx, tx - 3.2 * smokeScale, ty - 2.4 * smokeScale, 1.8 * smokeScale, 'rgba(68, 74, 82, 0.34)');
    }
  }
}

/** 辅助：画二战三脚架/宝塔桅楼（带旋转防空/搜索雷达天线） */
function drawTripodMast(
  ctx: CanvasRenderingContext2D,
  x: number,
  yBase: number,
  h: number,
  m: NavalMat,
  opts?: AngledUnitPaintOpts,
): void {
  nseg(ctx, x, yBase, x, yBase - h, m.navalDeep, 1.3);
  nseg(ctx, x - 2.6, yBase, x, yBase - h * 0.74, m.navalShade, 0.9);
  nseg(ctx, x + 2.2, yBase, x, yBase - h * 0.74, m.navalLit, 0.85);
  npoly(ctx, [[x - 2.4, yBase - h * 0.68], [x + 2.4, yBase - h * 0.68], [x + 2.0, yBase - h * 0.56], [x - 2.0, yBase - h * 0.56]], m.navalLit, m.edge, 0.42);
  if (opts && (opts.idle || opts.march || opts.combat)) {
    drawNavalRadar(ctx, opts, x, yBase - h * 0.86, 3.6, 1.1, m.steelLit, 2.6);
  } else {
    nseg(ctx, x - 3.4, yBase - h * 0.86, x + 3.4, yBase - h * 0.86, m.steelMid, 0.75);
  }
}

/* ===========================================================================
 * 1. E5 装甲巡洋舰（nv_cruiser）：1900s 老派三烟囱重甲巡洋舰 + 侧舷炮廓 + 前后双联主炮
 * ======================================================================== */
function paintArmoredCruiser(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  nwaterWake(ctx, 18.6, 6.5, pal, opts.selected, opts.target, 2.0, opts);
  ctx.save();
  ctx.scale(opts.facing, 1);
  nbowFoam(ctx, 17.6, -16.6, 1.3, m, opts);
  applyNavalHull(ctx, opts, 'ship');

  npoly(ctx, [
    [-16.4, 0.6],
    [-17.0, -5.0],
    [15.4, -5.6],
    [18.8, -5.0],
    [17.0, 0.6],
  ], m.navalShade, m.edge, 0.64);
  npoly(ctx, [[-16.4, 0.6], [17.0, 0.6], [17.4, -0.9], [-16.5, -0.9]], m.hullRed);
  npoly(ctx, [[-16.8, -4.0], [18.0, -4.4], [18.4, -5.2], [-17.0, -4.9]], pal.mid);
  for (let i = 0; i < 4; i++) {
    const cx = -7.6 + i * 4.8;
    npoly(ctx, [[cx - 1.2, -2.0], [cx + 1.2, -2.0], [cx + 1.0, -3.5], [cx - 1.0, -3.5]], m.navalDeep, m.edge, 0.35);
    nseg(ctx, cx, -2.8, cx + 1.6, -2.8, m.gunDark, 0.8);
  }
  npoly(ctx, [[-17.0, -5.0], [-14.2, -7.2], [15.4, -7.6], [18.8, -5.0]], m.teakLit, m.edgeSoft, 0.44);

  nseg(ctx, -10.8, -6.6, -11.2, -20.2, m.navalDeep, 1.05);
  npoly(ctx, [[-12.6, -15.6], [-9.6, -15.6], [-10.0, -14.2], [-12.2, -14.2]], m.navalLit, m.edge, 0.38);
  nseg(ctx, 8.8, -6.8, 8.6, -21.6, m.navalDeep, 1.1);
  npoly(ctx, [[7.0, -16.6], [10.2, -16.6], [9.8, -15.2], [7.4, -15.2]], m.navalLit, m.edge, 0.38);

  drawWarshipFunnel(ctx, 3.6, -6.8, 2.5, 10.6, -0.5, m.brassMid, pal.lit, m, 0.72, opts);
  drawWarshipFunnel(ctx, -1.0, -6.8, 2.5, 10.6, -0.5, m.brassMid, pal.lit, m, 0.76, opts);
  drawWarshipFunnel(ctx, -5.6, -6.6, 2.5, 10.2, -0.5, m.brassMid, pal.lit, m, 0.7, opts);

  ndrawTurret(ctx, 12.6, -6.8, 4.4, 2.6, 2, 5.4, 1, m, m.navalLit, m.navalDeep, opts, 0);
  ndrawTurret(ctx, -13.4, -6.4, 4.2, 2.5, 2, 5.0, -1, m, m.navalLit, m.navalDeep, opts, 1);

  ndrawFlag(ctx, 8.6, -21.6, 5.2, 2.6, pal, m.edge, -1, opts);
  ctx.restore();
}

/* ===========================================================================
 * 2. E5 重巡洋舰（nv_heavy_cruiser）：二战条约型 8 吋重巡（背负式双前炮塔 + 舯部水上机弹射器）
 * ======================================================================== */
function paintHeavyCruiser(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  nwaterWake(ctx, 19.2, 6.4, pal, opts.selected, opts.target, 2.0, opts);
  ctx.save();
  ctx.scale(opts.facing, 1);
  nbowFoam(ctx, 18.6, -17.2, 1.3, m, opts);
  applyNavalHull(ctx, opts, 'ship');

  npoly(ctx, [
    [-16.8, 0.5],
    [-17.4, -4.6],
    [13.6, -5.2],
    [20.0, -6.6],
    [16.8, 0.5],
  ], m.navalShade, m.edge, 0.64);
  npoly(ctx, [[-9.2, -1.0], [9.4, -1.4], [8.0, -4.4], [-10.2, -4.0]], m.navalDeep);
  npoly(ctx, [[-16.8, 0.5], [16.8, 0.5], [17.4, -0.8], [-16.9, -0.8]], m.hullRed);
  npoly(ctx, [[-17.2, -3.7], [18.8, -5.2], [19.4, -6.1], [-17.4, -4.6]], pal.mid);
  npoly(ctx, [[-17.4, -4.6], [-14.6, -6.8], [16.8, -8.0], [20.0, -6.6]], m.deckDark, m.edgeSoft, 0.44);

  npoly(ctx, [[1.4, -6.4], [2.0, -14.4], [7.8, -14.4], [8.4, -6.6]], m.navalLit, m.edge, 0.58);
  npoly(ctx, [[5.4, -6.6], [5.4, -14.4], [7.8, -14.4], [8.4, -6.6]], m.navalShade);
  npoly(ctx, [[1.2, -11.4], [8.2, -11.4], [8.2, -10.5], [1.2, -10.5]], m.navalDeep);
  nseg(ctx, 4.4, -13.0, 7.6, -13.0, m.glassLit, 0.95);
  drawTripodMast(ctx, 4.4, -14.4, 9.2, m, opts);

  drawWarshipFunnel(ctx, -0.8, -6.6, 2.8, 8.8, -1.6, m.navalDeep, pal.lit, m, 0.72, opts);
  drawWarshipFunnel(ctx, -5.6, -6.4, 2.6, 7.8, -1.4, m.navalDeep, pal.lit, m, 0.62, opts);

  nseg(ctx, -10.4, -6.6, -6.8, -9.2, m.steelLit, 1.15);
  npoly(ctx, [[-10.2, -9.4], [-6.6, -9.8], [-7.2, -8.6], [-10.0, -8.4]], m.amber, m.edge, 0.42);
  nseg(ctx, -9.2, -11.2, -8.0, -7.2, m.whiteTop, 1.15);

  ndrawTurret(ctx, 13.8, -7.0, 4.4, 2.5, 3, 5.8, 1, m, m.navalLit, m.navalDeep, opts, 0);
  ndrawTurret(ctx, 9.6, -9.0, 4.2, 2.4, 3, 5.6, 1, m, m.navalLit, m.navalDeep, opts, 1);
  ndrawTurret(ctx, -13.4, -6.2, 4.4, 2.4, 2, 5.6, -1, m, m.navalLit, m.navalDeep, opts, 0);

  ndrawFlag(ctx, 4.4, -23.4, 5.2, 2.6, pal, m.edge, -1, opts);
  ctx.restore();
}

/* ===========================================================================
 * 3. E5 轻巡洋舰（nv_light_cruiser）：高速侦察轻巡（移6/视6 · 浅银灰窄体 + 独特单烟囱 + 双高雷达桅）
 * ======================================================================== */
function paintLightCruiser(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  nwaterWake(ctx, 18.4, 5.8, pal, opts.selected, opts.target, 2.0, opts);
  ctx.save();
  ctx.scale(opts.facing, 1);
  const st = applyNavalHull(ctx, opts, 'boat');

  nbowFoam(ctx, 18.0, -16.6, 1.1, m, opts);
  nseg(ctx, 17.6, 0.8, 21.4 + st.sailWeight * 2.8, -1.6, m.foam, 1.55);
  nseg(ctx, -15.8, 1.6, -21.2 - st.sailWeight * 3.8, 2.6, m.foamSoft, 1.2);

  npoly(ctx, [
    [-15.8, 0.4],
    [-16.4, -3.6],
    [13.6, -4.2],
    [19.4, -5.6],
    [16.2, 0.4],
  ], m.stealthLit, m.edge, 0.6);
  npoly(ctx, [[-15.8, 0.4], [16.2, 0.4], [16.8, -0.7], [-15.9, -0.7]], m.hullRed);
  npoly(ctx, [[-16.2, -2.8], [18.4, -4.2], [19.0, -5.0], [-16.4, -3.6]], pal.lit);
  npoly(ctx, [[-16.4, -3.6], [-13.8, -5.6], [16.0, -6.8], [19.4, -5.6]], m.navalLit, m.edgeSoft, 0.42);

  npoly(ctx, [[3.4, -5.6], [4.0, -11.0], [8.0, -11.0], [8.6, -5.8]], m.whiteTop, m.edge, 0.52);
  nseg(ctx, 5.6, -9.8, 8.0, -9.8, m.glassLit, 0.9);
  drawTripodMast(ctx, 5.6, -11.0, 14.4, m, opts);
  npoly(ctx, [[3.2, -24.8], [8.0, -24.8], [7.6, -22.8], [3.6, -22.8]], m.cyanGlow, m.edge, 0.42);
  drawNavalSensorGlow(ctx, opts, 5.6, -23.8, 3.0, m.cyanGlow, 0.2);

  drawWarshipFunnel(ctx, -1.6, -5.6, 3.0, 9.8, -1.8, m.whiteLit, pal.lit, m, 0.72, opts);
  nseg(ctx, -7.8, -5.4, -8.4, -18.8, m.navalDeep, 0.95);
  nseg(ctx, -10.8, -15.0, -6.0, -15.0, m.steelLit, 0.8);
  ncircle(ctx, -8.2, -13.0, 1.1, m.amber, m.edge, 0.36);
  drawNavalSensorGlow(ctx, opts, -8.2, -13.0, 2.2, m.amber, 1.5);

  ndrawTurret(ctx, 13.6, -6.0, 3.4, 1.9, 2, 4.6, 1, m, m.whiteTop, m.navalMid, opts, 0);
  ndrawTurret(ctx, 9.8, -7.4, 3.2, 1.8, 2, 4.4, 1, m, m.whiteTop, m.navalMid, opts, 1);
  ndrawTurret(ctx, -12.6, -5.2, 3.4, 1.9, 2, 4.6, -1, m, m.whiteTop, m.navalMid, opts, 0);

  ndrawFlag(ctx, 5.6, -25.8, 5.0, 2.5, pal, m.edge, -1, opts);
  ctx.restore();
}

/* ===========================================================================
 * 4. E5 远洋潜艇（nv_fleet_sub）：水下深潜二战大洋潜艇（修长折射潜影 + 破水攻击潜望镜与通气管）
 * ======================================================================== */
function paintFleetSub(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  nsubWake(ctx, 20.0, 6.6, pal, opts.selected, opts.target, m, opts);
  ctx.save();
  ctx.scale(opts.facing, 1);
  applyNavalHull(ctx, opts, 'sub', -2.0);

  const hullDeep = opts.dim ? 'rgba(24, 38, 50, 0.76)' : 'rgba(8, 38, 62, 0.82)';
  const hullSpine = opts.dim ? 'rgba(64, 84, 98, 0.72)' : 'rgba(40, 112, 146, 0.80)';
  const hullOutline = opts.dim ? 'rgba(16, 26, 36, 0.50)' : 'rgba(6, 24, 40, 0.62)';

  ctx.beginPath();
  ctx.moveTo(-18.6, -0.2);
  ctx.quadraticCurveTo(-15.0, -3.4, -5.0, -4.0);
  ctx.lineTo(12.0, -3.8);
  ctx.quadraticCurveTo(18.8, -3.0, 19.6, -0.6);
  ctx.quadraticCurveTo(17.8, 2.0, 10.6, 2.4);
  ctx.lineTo(-11.4, 2.2);
  ctx.quadraticCurveTo(-17.2, 1.6, -18.6, -0.2);
  ctx.closePath();
  ctx.fillStyle = hullDeep;
  ctx.fill();
  ctx.strokeStyle = hullOutline;
  ctx.lineWidth = 0.68;
  ctx.stroke();

  npoly(ctx, [[-20.2, -1.6], [-17.4, -3.4], [-16.0, -0.4], [-18.8, 1.4]], hullDeep, hullOutline, 0.45);
  npoly(ctx, [[12.0, 0.8], [15.4, 2.2], [13.8, 3.0], [10.6, 1.6]], hullSpine);
  npoly(ctx, [[11.6, -3.4], [14.8, -4.6], [13.4, -5.2], [10.2, -3.8]], hullSpine);
  npoly(ctx, [[-14.2, -1.2], [-6.8, -3.2], [11.6, -3.0], [17.4, -1.2], [11.0, -0.2], [-7.0, -0.2]], hullSpine);
  ctx.save();
  ctx.globalAlpha = 0.52;
  npoly(ctx, [[-8.0, -2.7], [8.2, -2.6], [7.6, -1.0], [-7.4, -1.0]], pal.lit);
  ctx.restore();

  npoly(ctx, [
    [-5.4, -2.0],
    [-4.2, -7.4],
    [3.8, -7.4],
    [5.2, -2.0],
  ], hullDeep, hullOutline, 0.55);
  npoly(ctx, [[-4.8, -2.2], [-3.8, -7.0], [0.4, -7.0], [0.4, -2.2]], hullSpine);

  nsubWaterVeil(ctx, 19.6, 5.4, -0.8, m, opts.dim, opts);
  nsubPeriscopeBreak(ctx, 1.0, -7.4, m, 14.5, opts);

  nseg(ctx, 1.4, -7.4, 1.4, -17.0, m.edge, 2.1);
  nseg(ctx, 1.4, -7.4, 1.4, -17.0, m.steelLit, 1.2);
  nseg(ctx, 1.4, -10.6, 1.4, -13.2, pal.lit, 1.5);
  npoly(ctx, [[1.0, -17.5], [3.8, -17.5], [3.8, -16.0], [1.0, -16.0]], m.ironDark, m.edge, 0.42);
  ncircle(ctx, 3.5, -16.8, 0.65, m.cyanGlow);
  drawNavalSensorGlow(ctx, opts, 3.5, -16.8, 1.45, m.cyanGlow, 0.7);

  nseg(ctx, -1.2, -7.2, -1.2, -14.0, m.edge, 1.65);
  nseg(ctx, -1.2, -7.2, -1.2, -14.0, m.steelMid, 0.85);
  drawNavalSmoke(ctx, opts, -1.2, -14.4, false, 0.58);
  nseg(ctx, -3.4, -7.2, -3.4, -12.0, m.edge, 1.35);
  nseg(ctx, -3.4, -7.2, -3.4, -12.0, m.navalLit, 0.7);
  ndrawFlag(ctx, -3.4, -11.8, 4.4, 2.2, pal, m.edge, -1, opts);

  ctx.restore();
}

/* ===========================================================================
 * 5. E5 登陆舰（nv_landing_ship）：二战 LST 坦克登陆舰（平头双开艏门跳板 + 满载装甲车辆 + 尾舰桥）
 * ======================================================================== */
function paintLandingShip(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  nwaterWake(ctx, 17.8, 6.4, pal, opts.selected, opts.target, 2.0, opts);
  ctx.save();
  ctx.scale(opts.facing, 1);
  nbowFoam(ctx, 16.8, -16.2, 1.4, m, opts);
  applyNavalHull(ctx, opts, 'ship');

  npoly(ctx, [
    [-16.0, 0.8],
    [-16.4, -5.6],
    [13.4, -5.8],
    [15.4, -5.0],
    [14.6, 0.8],
  ], m.navalShade, m.edge, 0.64);
  npoly(ctx, [[-16.0, 0.8], [14.6, 0.8], [14.8, -0.8], [-16.1, -0.8]], m.hullRed);
  npoly(ctx, [[-16.2, -4.4], [14.2, -4.6], [14.6, -5.4], [-16.4, -5.2]], pal.mid);

  npoly(ctx, [[13.2, -5.8], [15.8, -7.8], [16.4, -4.6], [14.4, -3.2]], m.navalLit, m.edge, 0.5);
  npoly(ctx, [
    [14.4, -3.2],
    [19.4, -1.0],
    [18.2, 1.4],
    [13.8, -0.6],
  ], m.steelMid, m.edge, 0.56);
  nseg(ctx, 15.2, -2.0, 17.2, -1.0, m.ironDark, 0.65);
  nseg(ctx, 16.0, -0.8, 18.0, 0.2, m.ironDark, 0.65);

  npoly(ctx, [
    [-16.4, -5.6],
    [-13.4, -8.8],
    [13.8, -8.8],
    [15.4, -5.0],
  ], m.deckDark, m.edge, 0.48);

  for (const vx of [-2.4, 5.2]) {
    npoly(ctx, [[vx - 2.6, -6.2], [vx + 2.6, -6.2], [vx + 2.2, -8.2], [vx - 2.2, -8.2]], m.jadeMid, m.edge, 0.44);
    npoly(ctx, [[vx - 1.2, -8.0], [vx + 1.2, -8.0], [vx + 0.9, -9.2], [vx - 0.9, -9.2]], m.jadeLit, m.edge, 0.38);
    nseg(ctx, vx + 0.8, -8.6, vx + 3.0, -8.8, m.gunDark, 0.75);
  }

  npoly(ctx, [
    [-14.4, -6.4],
    [-14.4, -13.6],
    [-7.6, -13.6],
    [-7.2, -6.4],
  ], m.navalLit, m.edge, 0.58);
  npoly(ctx, [[-10.4, -6.4], [-10.4, -13.6], [-7.6, -13.6], [-7.2, -6.4]], m.navalShade);
  npoly(ctx, [[-13.0, -12.4], [-8.4, -12.4], [-8.2, -10.8], [-13.0, -10.8]], m.glassLit, m.edge, 0.36);
  drawWarshipFunnel(ctx, -12.6, -13.6, 1.8, 4.6, -0.5, m.navalDeep, pal.lit, m, 0.52, opts);
  nseg(ctx, -9.4, -13.6, -9.8, -20.8, m.navalDeep, 0.85);
  ndrawFlag(ctx, -9.8, -20.6, 4.8, 2.5, pal, m.edge, -1, opts);

  ctx.restore();
}

/* ===========================================================================
 * 6. E5 舰队航母（nv_fleet_carrier）：2×2 大型单位！埃塞克斯/翔鹤级全通柚木飞行甲板 + 右舷舰岛 + 4 架舰载机
 * ======================================================================== */
function paintFleetCarrier(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  nwaterWake(ctx, 27.6, 9.8, pal, opts.selected, opts.target, 2.4, opts);
  ctx.save();
  ctx.scale(opts.facing, 1);

  nbowFoam(ctx, 27.4, -26.2, 2.0, m, opts);
  const st = applyNavalHull(ctx, opts, 'capital', -5.0);
  nseg(ctx, 26.2, 1.0, 31.2 + st.sailWeight * 3.8, -2.0, m.foam, 1.7);
  nseg(ctx, -25.4, 2.4, -31.8 - st.sailWeight * 4.8, 3.8, m.foamSoft, 1.5);

  npoly(ctx, [
    [-25.6, 1.6],
    [-26.6, -8.8],
    [25.8, -9.2],
    [28.6, -7.8],
    [24.4, 1.6],
  ], m.navalShade, m.edge, 0.72);
  npoly(ctx, [[-25.6, 1.6], [24.4, 1.6], [25.2, -0.8], [-25.8, -0.8]], m.hullRed);
  for (const hx of [-15.4, -3.2, 9.6]) {
    npoly(ctx, [[hx - 3.6, -3.2], [hx + 3.6, -3.2], [hx + 3.6, -6.8], [hx - 3.6, -6.8]], m.navalDeep, m.edge, 0.4);
  }
  for (const ax of [-20.4, 2.8, 17.6]) {
    npoly(ctx, [[ax - 2.2, -7.6], [ax + 2.2, -7.6], [ax + 1.8, -9.4], [ax - 1.8, -9.4]], m.navalLit, m.edge, 0.42);
  }
  npoly(ctx, [[-26.4, -7.8], [26.8, -8.2], [27.4, -9.2], [-26.6, -8.8]], pal.mid);

  npoly(ctx, [
    [-28.4, -8.8],
    [-22.8, -16.8],
    [24.8, -16.8],
    [30.0, -8.8],
  ], m.teakLit, m.edge, 0.72);
  npoly(ctx, [[-26.6, -9.6], [-22.4, -15.6], [23.8, -15.6], [28.0, -9.6]], m.teakMid);
  ctx.save();
  ctx.setLineDash([3.6, 2.4]);
  nseg(ctx, -23.0, -12.6, 26.2, -12.6, m.whiteTop, 1.0);
  ctx.restore();
  nseg(ctx, -23.8, -10.2, -21.0, -15.2, m.ironDark, 0.65);
  nseg(ctx, -20.8, -10.2, -18.0, -15.2, m.ironDark, 0.65);
  nseg(ctx, 16.0, -11.2, 26.8, -11.2, m.amber, 0.75);
  nseg(ctx, 16.0, -14.0, 25.2, -14.0, m.amber, 0.75);
  npoly(ctx, [[24.2, -10.6], [26.8, -10.6], [25.6, -14.6], [23.0, -14.6]], pal.lit, m.whiteTop, 0.55);

  npoly(ctx, [
    [-2.4, -15.2],
    [-2.4, -22.6],
    [7.8, -22.6],
    [8.8, -15.2],
  ], m.navalLit, m.edge, 0.62);
  npoly(ctx, [[3.8, -15.2], [3.8, -22.6], [7.8, -22.6], [8.8, -15.2]], m.navalShade);
  npoly(ctx, [[1.8, -21.4], [7.2, -21.4], [7.4, -19.6], [1.8, -19.6]], m.glassLit, m.edge, 0.38);
  drawWarshipFunnel(ctx, -0.4, -21.8, 3.4, 7.6, -1.2, m.navalDeep, pal.lit, m, 0.85, opts);
  drawTripodMast(ctx, 5.2, -22.6, 11.2, m, opts);
  ndrawFlag(ctx, 5.2, -33.6, 6.4, 3.2, pal, m.edge, -1, opts);

  // 飞行甲板 4 架螺旋桨舰载机（螺旋桨转动 + 领机开火弹射滑跑）
  ndrawDeckPlane(ctx, -14.8, -11.4, 0.92, false, m, pal, opts, 3);
  ndrawDeckPlane(ctx, -5.2, -11.2, 0.92, false, m, pal, opts, 2);
  ndrawDeckPlane(ctx, 7.8, -11.4, 0.94, false, m, pal, opts, 1);
  ndrawDeckPlane(ctx, 16.8, -12.6, 0.96, false, m, pal, opts, 0);

  ctx.restore();
}

/* ===========================================================================
 * 7. E5 战列巡洋舰（nv_battlecruiser）：胡德号/金刚级极修长高速巨炮主力舰（移6/攻92）
 * ======================================================================== */
function paintBattlecruiser(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  nwaterWake(ctx, 20.6, 6.4, pal, opts.selected, opts.target, 2.0, opts);
  ctx.save();
  ctx.scale(opts.facing, 1);

  nbowFoam(ctx, 20.4, -18.8, 1.3, m, opts);
  const st = applyNavalHull(ctx, opts, 'ship');
  nseg(ctx, 19.6, 0.8, 23.4 + st.sailWeight * 3.0, -1.6, m.foam, 1.5);
  nseg(ctx, -17.6, 1.8, -22.8 - st.sailWeight * 4.2, 3.0, m.foamSoft, 1.25);

  npoly(ctx, [
    [-18.6, 0.6],
    [-19.2, -4.4],
    [14.8, -5.2],
    [21.6, -6.8],
    [18.2, 0.6],
  ], m.navalMid, m.edge, 0.66);
  npoly(ctx, [[-18.6, 0.6], [18.2, 0.6], [18.8, -0.9], [-18.7, -0.9]], m.hullRed);
  npoly(ctx, [[-19.0, -3.5], [20.4, -5.2], [21.0, -6.2], [-19.2, -4.4]], pal.mid);
  npoly(ctx, [[-19.2, -4.4], [-16.4, -6.8], [18.2, -8.2], [21.6, -6.8]], m.teakLit, m.edgeSoft, 0.44);

  npoly(ctx, [[1.6, -6.4], [2.4, -14.8], [7.6, -14.8], [8.2, -6.6]], m.navalLit, m.edge, 0.58);
  npoly(ctx, [[5.2, -6.6], [5.2, -14.8], [7.6, -14.8], [8.2, -6.6]], m.navalShade);
  nseg(ctx, 4.4, -13.4, 7.4, -13.4, m.glassLit, 0.95);
  drawTripodMast(ctx, 4.6, -14.8, 10.6, m, opts);

  drawWarshipFunnel(ctx, -1.2, -6.4, 3.0, 9.2, -1.8, m.navalShade, pal.lit, m, 0.85, opts);
  drawWarshipFunnel(ctx, -6.8, -6.2, 2.9, 8.6, -1.7, m.navalShade, pal.lit, m, 0.78, opts);

  ndrawTurret(ctx, 15.2, -7.2, 4.4, 2.3, 2, 6.4, 1, m, m.navalLit, m.navalDeep, opts, 0);
  ndrawTurret(ctx, 10.6, -9.2, 4.4, 2.3, 2, 6.2, 1, m, m.navalLit, m.navalDeep, opts, 1);
  ndrawTurret(ctx, -11.0, -8.4, 4.2, 2.2, 2, 5.8, -1, m, m.navalLit, m.navalDeep, opts, 0);
  ndrawTurret(ctx, -15.4, -6.2, 4.4, 2.3, 2, 6.0, -1, m, m.navalLit, m.navalDeep, opts, 1);

  ndrawFlag(ctx, 4.6, -25.2, 5.6, 2.8, pal, m.edge, -1, opts);
  ctx.restore();
}

/* ===========================================================================
 * 8. E5 战列舰（nv_battleship）：大舰巨炮终极形态（宽厚重甲 + 高耸宝塔桅楼 + 三联装 16 吋巨炮 × 3）
 * ======================================================================== */
function paintBattleship(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  nwaterWake(ctx, 20.6, 7.2, pal, opts.selected, opts.target, 2.0, opts);
  ctx.save();
  ctx.scale(opts.facing, 1);
  nbowFoam(ctx, 19.6, -18.2, 1.6, m, opts);
  applyNavalHull(ctx, opts, 'capital');

  npoly(ctx, [
    [-18.0, 1.0],
    [-18.8, -5.8],
    [15.0, -6.4],
    [20.4, -7.6],
    [17.6, 1.0],
  ], m.navalDeep, m.edge, 0.72);
  npoly(ctx, [[-18.0, 1.0], [17.6, 1.0], [18.2, -1.0], [-18.1, -1.0]], m.hullRed);
  npoly(ctx, [[-14.4, -1.4], [14.6, -1.8], [14.6, -4.4], [-14.4, -4.0]], m.navalShade, m.edgeSoft, 0.45);
  npoly(ctx, [[-18.6, -4.8], [19.4, -6.2], [20.0, -7.2], [-18.8, -5.8]], pal.mid);
  npoly(ctx, [[-18.8, -5.8], [-15.4, -8.8], [16.8, -9.8], [20.4, -7.6]], m.teakLit, m.edge, 0.5);

  npoly(ctx, [[-6.8, -7.8], [-6.8, -13.2], [7.6, -13.4], [8.2, -8.0]], m.navalMid, m.edge, 0.6);
  npoly(ctx, [[-1.2, -13.2], [-0.4, -20.2], [5.8, -20.2], [6.6, -13.2]], m.navalLit, m.edge, 0.6);
  npoly(ctx, [[3.4, -13.2], [3.4, -20.2], [5.8, -20.2], [6.6, -13.2]], m.navalShade);
  npoly(ctx, [[-1.6, -16.8], [6.8, -16.8], [6.8, -15.6], [-1.6, -15.6]], m.navalDeep, m.edge, 0.4);
  npoly(ctx, [[-1.2, -20.2], [6.4, -20.2], [6.4, -19.2], [-1.2, -19.2]], m.navalDeep, m.edge, 0.4);
  nseg(ctx, 2.2, -18.2, 5.8, -18.2, m.glassLit, 1.0);
  npoly(ctx, [[0.8, -20.2], [1.4, -24.0], [4.2, -24.0], [4.8, -20.2]], m.navalLit, m.edge, 0.5);
  nseg(ctx, -1.6, -23.0, 7.2, -23.0, m.edge, 2.0);
  nseg(ctx, -1.4, -23.0, 7.0, -23.0, m.steelLit, 1.0);
  ncircle(ctx, -1.6, -23.0, 0.8, m.ironDark);
  ncircle(ctx, 7.2, -23.0, 0.8, m.ironDark);
  nseg(ctx, 2.8, -24.0, 2.8, -29.4, m.navalDeep, 1.0);
  if (opts.idle || opts.march || opts.combat) {
    drawNavalRadar(ctx, opts, 2.8, -26.2, 2.8, 0.9, m.steelLit, 2.5);
  } else {
    nseg(ctx, 0.4, -26.2, 5.2, -26.2, m.steelMid, 0.75);
  }
  ndrawFlag(ctx, 2.8, -29.2, 6.0, 3.0, pal, m.edge, -1, opts);

  drawWarshipFunnel(ctx, -4.0, -12.4, 3.8, 9.6, -1.4, m.navalShade, pal.lit, m, 0.92, opts);

  ndrawTurret(ctx, 14.4, -8.4, 5.4, 3.0, 3, 7.0, 1, m, m.navalLit, m.navalDeep, opts, 0);
  ndrawTurret(ctx, 9.4, -10.8, 5.4, 3.0, 3, 6.8, 1, m, m.navalLit, m.navalDeep, opts, 1);
  ndrawTurret(ctx, -13.6, -7.6, 5.4, 3.0, 3, 6.8, -1, m, m.navalLit, m.navalDeep, opts, 0);
  ndrawTurret(ctx, -8.6, -8.8, 2.8, 1.7, 1, 3.0, -1, m, m.navalMid, m.navalDeep, opts, 1);

  ctx.restore();
}

/* ===========================================================================
 * 9. E5 轻型航空母舰（nv_light_carrier）：1×1 独立级/护航轻母（短小平直甲板 + 侧舷外伸烟囱 + 2 架飞机）
 * ======================================================================== */
function paintLightCarrier(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  nwaterWake(ctx, 18.8, 6.4, pal, opts.selected, opts.target, 2.0, opts);
  ctx.save();
  ctx.scale(opts.facing, 1);
  nbowFoam(ctx, 18.0, -16.8, 1.3, m, opts);
  applyNavalHull(ctx, opts, 'ship');

  npoly(ctx, [
    [-16.4, 0.6],
    [-17.0, -6.2],
    [16.8, -6.4],
    [18.8, -5.4],
    [16.0, 0.6],
  ], m.navalMid, m.edge, 0.64);
  npoly(ctx, [[-16.4, 0.6], [16.0, 0.6], [16.6, -0.8], [-16.5, -0.8]], m.hullRed);
  npoly(ctx, [[-16.8, -5.2], [17.8, -5.4], [18.4, -6.2], [-17.0, -6.0]], pal.mid);
  nseg(ctx, -2.0, -5.4, -3.4, -8.2, m.ironDark, 1.6);
  nseg(ctx, 1.6, -5.4, 0.2, -8.2, m.ironDark, 1.6);
  drawNavalSmoke(ctx, opts, -3.4, -8.5, true, 0.55);

  npoly(ctx, [
    [-18.6, -6.4],
    [-14.6, -11.8],
    [16.2, -11.8],
    [19.8, -6.4],
  ], m.teakLit, m.edge, 0.64);
  npoly(ctx, [[-17.2, -7.0], [-14.2, -11.0], [15.4, -11.0], [18.4, -7.0]], m.teakMid);
  ctx.save();
  ctx.setLineDash([2.8, 2.0]);
  nseg(ctx, -14.8, -9.0, 16.4, -9.0, m.whiteTop, 0.85);
  ctx.restore();
  npoly(ctx, [[13.6, -7.8], [16.2, -7.8], [15.4, -10.2], [12.8, -10.2]], pal.lit);

  npoly(ctx, [[1.8, -10.8], [1.8, -15.8], [6.4, -15.8], [7.0, -10.8]], m.navalLit, m.edge, 0.54);
  nseg(ctx, 4.2, -14.6, 6.4, -14.6, m.glassLit, 0.85);
  nseg(ctx, 4.2, -15.8, 4.2, -23.2, m.navalDeep, 0.9);
  if (opts.idle || opts.march || opts.combat) {
    drawNavalRadar(ctx, opts, 4.2, -20.2, 2.4, 0.85, m.steelLit, 3.0);
  } else {
    nseg(ctx, 2.0, -20.2, 6.4, -20.2, m.steelMid, 0.7);
  }
  ndrawFlag(ctx, 4.2, -23.0, 4.8, 2.5, pal, m.edge, -1, opts);

  ndrawDeckPlane(ctx, -8.8, -8.4, 0.8, false, m, pal, opts, 1);
  ndrawDeckPlane(ctx, 6.4, -8.8, 0.82, false, m, pal, opts, 0);

  ctx.restore();
}

/* ===========================================================================
 * 10. E5 航空战列舰（nv_aviation_battleship）：伊势级经典混血（前半双战列主炮 + 后半悬挑飞行甲板停 1 机）
 * ======================================================================== */
function paintAviationBattleship(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  nwaterWake(ctx, 20.0, 6.8, pal, opts.selected, opts.target, 2.0, opts);
  ctx.save();
  ctx.scale(opts.facing, 1);
  nbowFoam(ctx, 19.2, -18.0, 1.4, m, opts);
  applyNavalHull(ctx, opts, 'capital');

  npoly(ctx, [
    [-17.8, 0.8],
    [-18.4, -5.6],
    [14.8, -6.2],
    [20.0, -7.2],
    [17.2, 0.8],
  ], m.navalShade, m.edge, 0.68);
  npoly(ctx, [[-17.8, 0.8], [17.2, 0.8], [17.8, -0.9], [-17.9, -0.9]], m.hullRed);
  npoly(ctx, [[-18.2, -4.6], [19.0, -5.8], [19.6, -6.8], [-18.4, -5.6]], pal.mid);
  npoly(ctx, [[-1.0, -6.0], [-1.0, -8.8], [16.6, -9.2], [20.0, -7.2]], m.deckMid, m.edgeSoft, 0.46);

  npoly(ctx, [[-17.4, -5.4], [-17.4, -8.8], [-2.2, -8.8], [-2.2, -5.4]], m.navalDeep, m.edge, 0.48);
  npoly(ctx, [
    [-19.2, -8.6],
    [-16.4, -12.6],
    [-2.0, -12.6],
    [-2.4, -8.6],
  ], m.teakLit, m.edge, 0.62);
  nseg(ctx, -16.8, -10.6, -3.6, -10.6, m.whiteTop, 0.85);
  nseg(ctx, -17.6, -10.4, -20.2, -14.8, m.steelMid, 0.9);
  ndrawDeckPlane(ctx, -10.4, -10.4, 0.88, false, m, pal, opts, 1);

  npoly(ctx, [[-2.0, -8.2], [-1.4, -18.8], [4.6, -18.8], [5.4, -8.2]], m.navalLit, m.edge, 0.6);
  npoly(ctx, [[2.2, -8.2], [2.2, -18.8], [4.6, -18.8], [5.4, -8.2]], m.navalShade);
  npoly(ctx, [[-1.8, -14.4], [5.2, -14.4], [5.2, -13.4], [-1.8, -13.4]], m.navalDeep);
  nseg(ctx, 1.4, -17.2, 4.4, -17.2, m.glassLit, 0.95);
  nseg(ctx, 1.8, -18.8, 1.8, -25.8, m.navalDeep, 1.0);
  if (opts.idle || opts.march || opts.combat) {
    drawNavalRadar(ctx, opts, 1.8, -22.2, 3.0, 0.95, m.steelLit, 2.7);
  } else {
    nseg(ctx, -1.2, -22.2, 4.8, -22.2, m.steelLit, 0.9);
  }
  drawWarshipFunnel(ctx, -2.6, -12.0, 2.8, 7.2, -1.0, m.navalDeep, pal.lit, m, 0.72, opts);
  ndrawFlag(ctx, 1.8, -25.6, 5.4, 2.8, pal, m.edge, -1, opts);

  ndrawTurret(ctx, 14.2, -8.0, 4.8, 2.6, 2, 6.2, 1, m, m.navalLit, m.navalDeep, opts, 0);
  ndrawTurret(ctx, 9.2, -10.2, 4.8, 2.6, 2, 6.0, 1, m, m.navalLit, m.navalDeep, opts, 1);

  ctx.restore();
}

/* ===========================================================================
 * 11. E5 潜母（nv_sub_tender）：潜水母舰（宽体补给母舰 + 弧形重吊臂 + 鱼雷/氧气瓶 + 舷侧停靠迷你潜艇）
 * ======================================================================== */
function paintSubTender(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  nwaterWake(ctx, 19.6, 7.2, pal, opts.selected, opts.target, 2.0, opts);
  ctx.save();
  ctx.scale(opts.facing, 1);
  nbowFoam(ctx, 17.6, -16.8, 1.4, m, opts);
  const st = applyNavalHull(ctx, opts, 'capital');

  npoly(ctx, [
    [-16.8, 0.6],
    [-17.4, -6.2],
    [14.8, -6.4],
    [18.0, -6.8],
    [15.6, 0.6],
  ], m.navalMid, m.edge, 0.64);
  npoly(ctx, [[-16.8, 0.6], [15.6, 0.6], [16.2, -0.9], [-16.9, -0.9]], m.hullRed);
  npoly(ctx, [[-17.2, -5.2], [17.2, -5.4], [17.8, -6.4], [-17.4, -6.2]], pal.mid);
  npoly(ctx, [[-17.4, -6.2], [-14.4, -9.2], [14.8, -9.4], [18.0, -6.8]], m.teakMid, m.edgeSoft, 0.45);

  npoly(ctx, [[-2.4, -7.2], [-2.4, -14.2], [8.0, -14.4], [8.4, -7.4]], m.whiteLit, m.edge, 0.58);
  npoly(ctx, [[3.8, -7.4], [3.8, -14.3], [8.0, -14.4], [8.4, -7.4]], m.navalLit);
  npoly(ctx, [[1.6, -13.2], [7.4, -13.3], [7.6, -11.8], [1.6, -11.7]], m.glassLit, m.edge, 0.36);
  drawWarshipFunnel(ctx, 0.2, -14.2, 3.0, 7.6, -0.8, m.navalShade, pal.lit, m, 0.7, opts);
  nseg(ctx, 5.4, -14.4, 5.4, -24.2, m.navalDeep, 0.95);
  if (opts.idle || opts.march || opts.combat) {
    drawNavalRadar(ctx, opts, 5.4, -21.2, 2.8, 0.9, m.cyanGlow, 2.9);
  } else {
    nseg(ctx, 3.0, -21.2, 7.8, -21.2, m.cyanGlow, 0.85);
  }
  ndrawFlag(ctx, 5.4, -24.0, 5.2, 2.6, pal, m.edge, -1, opts);

  for (let i = 0; i < 3; i++) {
    const ox = -13.8 + i * 2.2;
    npoly(ctx, [[ox, -7.2], [ox + 1.4, -7.2], [ox + 1.4, -10.2], [ox, -10.2]], m.jadeLit, m.edge, 0.36);
  }
  nseg(ctx, -6.8, -8.4, -1.8, -8.4, m.brassLit, 1.5);
  nseg(ctx, -6.8, -9.8, -1.8, -9.8, m.brassMid, 1.4);

  nseg(ctx, -7.6, -8.4, -7.6, -17.2, m.ironDark, 1.45);
  nseg(ctx, -7.6, -16.8, -15.4, -13.8, m.amber, 1.35);
  const hookBob = st.active ? Math.sin(st.phase * 1.9) * 0.65 : 0;
  nseg(ctx, -15.2, -13.8, -15.2, -4.6 + hookBob, m.steelLit, 0.65);

  // 舷侧停靠的迷你潜艇随浪错拍微浮 + 补给青蓝光脉动
  const subBob = st.active ? Math.sin(st.phase * 1.8 + 1.1) * 0.45 : 0;
  ctx.save();
  ctx.translate(0, subBob);
  npoly(ctx, [
    [-16.2, 0.6],
    [-14.2, -1.2],
    [-2.4, -1.2],
    [-0.4, 0.4],
    [-2.2, 1.8],
    [-14.4, 1.8],
  ], m.ironDark, m.edge, 0.56);
  npoly(ctx, [[-10.4, -1.0], [-9.8, -3.4], [-6.8, -3.4], [-6.2, -1.0]], m.ironMid, m.edge, 0.46);
  nseg(ctx, -8.4, -3.4, -8.4, -5.6, m.cyanGlow, 0.95);
  ctx.restore();
  ncircle(ctx, -15.2, -4.4 + hookBob, 1.05, m.cyanGlow);
  drawNavalSensorGlow(ctx, opts, -15.2, -4.4 + hookBob, 2.2, m.cyanGlow, 0.5);
  nseg(ctx, -15.2, -3.4 + hookBob, -12.6, -1.0 + subBob, 'rgba(91, 224, 245, 0.55)', 0.9);

  ctx.restore();
}

/* ===========================================================================
 * 12. E5 维修舰（nv_repair_ship）：海上移动修船厂（钢构机修厂房 + 双重型起重吊臂 + 悬吊装甲板与焊花）
 * ======================================================================== */
function paintRepairShip(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  nwaterWake(ctx, 19.0, 6.8, pal, opts.selected, opts.target, 2.0, opts);
  ctx.save();
  ctx.scale(opts.facing, 1);
  nbowFoam(ctx, 17.6, -16.8, 1.4, m, opts);
  const st = applyNavalHull(ctx, opts, 'capital');

  npoly(ctx, [
    [-16.8, 0.8],
    [-17.4, -6.2],
    [15.2, -6.4],
    [18.2, -6.6],
    [15.8, 0.8],
  ], m.ironMid, m.edge, 0.64);
  npoly(ctx, [[-16.8, 0.8], [15.8, 0.8], [16.4, -1.0], [-17.0, -1.0]], m.hullRed);
  npoly(ctx, [[-17.2, -5.2], [17.4, -5.4], [18.0, -6.4], [-17.4, -6.2]], pal.mid);
  npoly(ctx, [[-17.4, -6.2], [-14.4, -9.2], [14.8, -9.4], [18.2, -6.6]], m.deckMid, m.edgeSoft, 0.46);

  npoly(ctx, [
    [-9.6, -7.0],
    [-9.6, -14.2],
    [6.6, -14.2],
    [7.2, -7.2],
  ], m.navalLit, m.edge, 0.6);
  npoly(ctx, [[2.6, -7.2], [2.6, -14.2], [6.6, -14.2], [7.2, -7.2]], m.navalShade);
  npoly(ctx, [[-10.2, -14.2], [-8.0, -16.4], [5.8, -16.4], [7.2, -14.2]], m.ironLit, m.edge, 0.54);
  for (let i = 0; i < 3; i++) {
    const wx = -8.0 + i * 3.0;
    npoly(ctx, [[wx, -8.8], [wx + 1.8, -8.8], [wx + 1.8, -11.4], [wx, -11.4]], m.amber, m.edge, 0.36);
  }
  npoly(ctx, [[2.2, -12.6], [6.2, -12.6], [6.2, -8.6], [2.2, -8.6]], m.whiteTop, m.edge, 0.4);
  nseg(ctx, 4.2, -12.0, 4.2, -9.2, m.jadeLit, 1.45);
  nseg(ctx, 2.8, -10.6, 5.6, -10.6, m.jadeLit, 1.45);

  drawWarshipFunnel(ctx, -6.4, -15.8, 2.8, 7.6, -0.6, m.ironDark, pal.lit, m, 0.85, opts);
  npoly(ctx, [[1.4, -16.0], [1.4, -19.2], [5.8, -19.2], [6.2, -16.0]], m.whiteTop, m.edge, 0.48);
  nseg(ctx, 3.0, -18.0, 5.6, -18.0, m.glassLit, 0.85);

  // 前重吊臂 + 微晃悬吊钢板 + 闪烁检修电焊火花
  const sway = st.active ? Math.sin(st.phase * 1.5) * 0.65 : 0;
  const sparkOn = !st.active || Math.sin(st.phase * 6.4) > -0.15;
  nseg(ctx, 9.6, -7.6, 9.6, -19.4, m.ironDark, 1.45);
  nseg(ctx, 9.6, -19.0, 17.6, -15.6, m.orangeLit, 1.4);
  nseg(ctx, 17.2, -15.6, 17.2 + sway, -9.4, m.steelLit, 0.65);
  npoly(ctx, [[14.8 + sway, -9.6], [19.4 + sway, -9.6], [19.4 + sway, -7.2], [14.8 + sway, -7.2]], m.steelMid, m.edge, 0.45);
  if (sparkOn) {
    const sr = st.active ? 0.8 + 0.45 * Math.abs(Math.sin(st.phase * 9.2)) : 1;
    ncircle(ctx, 15.2 + sway, -7.8, 1.25 * sr, m.flameMid);
    ncircle(ctx, 15.2 + sway, -7.8, 0.6 * sr, m.flameCore);
  }

  nseg(ctx, -12.4, -7.4, -12.4, -18.4, m.ironDark, 1.35);
  nseg(ctx, -12.4, -18.0, -17.8, -14.8, m.orangeLit, 1.25);
  nseg(ctx, -17.4, -14.8, -17.4 - sway * 0.7, -9.6, m.steelMid, 0.6);
  nseg(ctx, 9.6, -19.4, 9.6, -24.2, m.ironDark, 0.85);
  ndrawFlag(ctx, 9.6, -24.0, 5.0, 2.6, pal, m.edge, -1, opts);

  ctx.restore();
}

export const NAVAL_E5_UNIT_SPECS: Record<string, Era1UnitSpec> = {
  nv_cruiser: { paint: paintArmoredCruiser, waterUnit: true, ringRx: 18.2, ringRy: 6.5, barY: 10.2, hitTop: 26 },
  nv_heavy_cruiser: { paint: paintHeavyCruiser, waterUnit: true, ringRx: 18.8, ringRy: 6.4, barY: 10.2, hitTop: 27 },
  nv_light_cruiser: { paint: paintLightCruiser, waterUnit: true, ringRx: 18.0, ringRy: 5.8, barY: 10.0, hitTop: 28 },
  nv_fleet_sub: { paint: paintFleetSub, waterUnit: true, ringRx: 19.6, ringRy: 6.6, barY: 10.0, hitTop: 21 },
  nv_landing_ship: { paint: paintLandingShip, waterUnit: true, ringRx: 17.6, ringRy: 6.4, barY: 10.2, hitTop: 24 },
  // 2×2 大型单位（footprint: 2）
  nv_fleet_carrier: { paint: paintFleetCarrier, waterUnit: true, ringRx: 25.0, ringRy: 9.2, barY: 12.0, hitTop: 36 },
  nv_battlecruiser: { paint: paintBattlecruiser, waterUnit: true, ringRx: 20.0, ringRy: 6.4, barY: 10.4, hitTop: 28 },
  nv_battleship: { paint: paintBattleship, waterUnit: true, ringRx: 20.0, ringRy: 7.2, barY: 10.8, hitTop: 32 },
  nv_light_carrier: { paint: paintLightCarrier, waterUnit: true, ringRx: 18.4, ringRy: 6.4, barY: 10.2, hitTop: 26 },
  nv_aviation_battleship: { paint: paintAviationBattleship, waterUnit: true, ringRx: 19.6, ringRy: 6.8, barY: 10.4, hitTop: 29 },
  nv_sub_tender: { paint: paintSubTender, waterUnit: true, ringRx: 19.0, ringRy: 7.0, barY: 10.6, hitTop: 27 },
  nv_repair_ship: { paint: paintRepairShip, waterUnit: true, ringRx: 18.6, ringRy: 6.8, barY: 10.4, hitTop: 26 },
};
