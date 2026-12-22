/**
 * 时代军备（`era-arms`）· 时代 4（蒸汽 / 工业大战）前半部分（6 个重装/火炮/工业建筑单位）：
 * 马克 I 坦克、列车炮、榴弹炮、战壕迫击炮、钢厂、机枪碉堡。
 *
 * 严格独立于原版 `angled-units-era4.ts`，共享同源红砖工业墙 + 混凝土灰石 + 铆接黑铁 + 卡其战壕色板。
 */

import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';
import { hasGroundProjection } from './combat-reaction.ts';
import { walkingLegs } from './march.ts';
import { breathe, flutter, settle } from './idle.ts';
import { trainGun, steamCloud, wheelMark } from './combat-steam.ts';

export interface SteamModMat {
  edge: string;
  brickLit: string;
  brickMid: string;
  brickShade: string;
  stoneTop: string;
  stoneLit: string;
  stoneShade: string;
  ironDark: string;
  ironMid: string;
  steelLit: string;
  steelMid: string;
  steelShade: string;
  brassLit: string;
  brassMid: string;
  khakiLit: string;
  khakiMid: string;
  khakiShade: string;
  clothLit: string;
  skinLit: string;
  skinShade: string;
  woodLit: string;
  woodMid: string;
  woodDark: string;
}

export function getSteamModMat(dim: boolean): SteamModMat {
  return {
    edge: dim ? 'rgba(38, 36, 35, 0.64)' : 'rgba(26, 28, 30, 0.78)',
    brickLit: dim ? '#9e8881' : '#b86148',
    brickMid: dim ? '#82716b' : '#964934',
    brickShade: dim ? '#615450' : '#6c3121',
    stoneTop: dim ? '#a6a39e' : '#b4afa4',
    stoneLit: dim ? '#8c8984' : '#918c82',
    stoneShade: dim ? '#696662' : '#66625b',
    ironDark: dim ? '#3a3d40' : '#2a2f35',
    ironMid: dim ? '#565a5f' : '#4b545e',
    steelLit: dim ? '#bcc2c7' : '#d8e0e6',
    steelMid: dim ? '#8f969c' : '#98a4ae',
    steelShade: dim ? '#646a70' : '#626d78',
    brassLit: dim ? '#c7c0ab' : '#e8c96c',
    brassMid: dim ? '#9e9785' : '#bd9b42',
    khakiLit: dim ? '#b5b1a4' : '#c6ba98',
    khakiMid: dim ? '#969288' : '#a19677',
    khakiShade: dim ? '#706e66' : '#736a52',
    clothLit: dim ? '#d2cfc7' : '#ede7d9',
    skinLit: dim ? '#c9bfb2' : '#e6be96',
    skinShade: dim ? '#a3998d' : '#bc8f66',
    woodLit: dim ? '#989084' : '#a3794b',
    woodMid: dim ? '#787065' : '#7a5733',
    woodDark: dim ? '#524d45' : '#4c341d',
  };
}

export function spoly(
  ctx: CanvasRenderingContext2D,
  pts: ReadonlyArray<readonly [number, number]>,
  fill: string,
  stroke?: string,
  lw = 0.58,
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

export function sseg(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  stroke: string,
  lw: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  ctx.stroke();
}

export function sshadow(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, alpha = 0.36): void {
  if (hasGroundProjection(ctx)) return;
  ctx.fillStyle = `rgba(24, 24, 24, ${alpha})`;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0.1, 0, Math.PI * 2);
  ctx.fill();
}

export function drawSteelWheel(ctx: CanvasRenderingContext2D, m: SteamModMat, cx: number, cy: number, r: number, travel = 0): void {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(35, 38, 42, 0.32)';
  ctx.fill();
  ctx.strokeStyle = m.ironDark;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.strokeStyle = m.steelMid;
  ctx.lineWidth = 0.65;
  ctx.stroke();
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 4 + travel / r;
    sseg(ctx, cx - Math.cos(a) * (r - 0.7), cy - Math.sin(a) * (r - 0.7), cx + Math.cos(a) * (r - 0.7), cy + Math.sin(a) * (r - 0.7), m.steelShade, 0.75);
  }
  ctx.beginPath();
  ctx.arc(cx, cy, 1.35, 0, Math.PI * 2);
  ctx.fillStyle = m.steelLit;
  ctx.fill();
}

function drawTrenchGunner(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, m: SteamModMat, x: number, y: number, opts: AngledUnitPaintOpts, crouch = false): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(0.84, 0.84);
  const dy = crouch ? 2.6 * (1 - (opts.march?.back.weight ?? 0)) : 0;
  if (opts.march?.back.weight) walkingLegs(ctx, opts.march.back, m.edge, m.khakiMid, m.khakiShade, m.ironDark);
  else {
    spoly(ctx, [[-2.0, -7.6 + dy], [-0.4, -7.6 + dy], [-1.4, -0.2], [-3.0, -0.2]], m.khakiShade, m.edge, 0.44);
    spoly(ctx, [[0.4, -7.6 + dy], [2.0, -7.6 + dy], [2.8, -0.2], [1.2, -0.2]], m.khakiMid, m.edge, 0.44);
  }
  breathe(ctx, opts.idle, true);
  const brace = opts.pose?.joints?.front;
  if (brace) settle(ctx, 0, -7, 0.25 * brace.load - 0.21 * brace.kick);
  spoly(ctx, [[-2.8, -14.8 + dy], [2.6, -14.6 + dy], [2.4, -7.4 + dy], [-2.6, -7.6 + dy]], m.khakiMid, m.edge, 0.48);
  spoly(ctx, [[-2.6, -14.6 + dy], [2.6, -14.4 + dy], [2.6, -12.6 + dy], [-2.6, -12.8 + dy]], pal.mid);
  spoly(ctx, [[-1.3, -17.4 + dy], [1.3, -17.4 + dy], [1.3, -14.8 + dy], [-1.3, -14.8 + dy]], m.skinLit, m.edge, 0.42);
  // 宽檐布罗迪钢盔（Brodie Helmet）
  spoly(ctx, [[-3.4, -17.4 + dy], [3.4, -17.4 + dy], [2.0, -19.6 + dy], [-2.0, -19.6 + dy]], m.steelShade, m.edge, 0.46);
  ctx.restore();
}

/* =========================================================================
   4-1. 马克 I 坦克（ind_landship · 330 金 · 10甲 / 攻城大师）
   标志性一战菱形全环绕履带车体（与时代 5 现代炮塔坦克截然不同！）+ 侧翼凸耳 6 磅炮 + 车顶观察舱与铆钉
   ========================================================================= */
export function paintSteamMarkI(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getSteamModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  sshadow(ctx, 0.6, 1.8, 15.6, 4.8, 0.38);

  // 远侧菱形全环绕高履带（露出顶部与前端，强化厚重 3D 体积感！）
  spoly(ctx, [
    [-12.6, -4.6], [-4.8, -15.4], [8.8, -16.8], [15.8, -9.8], [12.4, -2.4], [-9.8, -2.4],
  ], m.ironDark, m.edge, 0.65);

  // 车体顶部铆接钢顶与小型方观察室 + 排气管
  spoly(ctx, [[-5.6, -14.4], [7.8, -15.6], [10.6, -12.2], [-3.2, -11.4]], m.steelMid, m.edge, 0.6);
  spoly(ctx, [[-3.4, -17.6], [4.2, -18.0], [4.8, -14.4], [-3.8, -14.0]], m.steelLit, m.edge, 0.56);
  sseg(ctx, -6.2, -14.4, -10.8, -18.0, m.ironDark, 1.5);
  if (opts.idle || opts.march) steamCloud(ctx, opts, -10.8, -18, -1);
  // 车头高辨识度红/蓝白相间阵营识别条
  spoly(ctx, [[7.6, -15.4], [12.6, -12.6], [10.8, -10.8], [5.8, -13.6]], pal.lit, m.edge, 0.44);

  // 标志性近侧巨大菱形（Rhomboid）全环绕履带环（马克 I 的灵魂剪影！）
  spoly(ctx, [
    [-14.8, -2.8], [-6.8, -13.4], [6.6, -14.8], [14.2, -7.8], [10.2, 1.0], [-11.4, 1.0],
  ], m.ironDark, m.edge, 0.78);
  // 履带内侧钢板侧壁（铆接灰钢装甲板）
  spoly(ctx, [
    [-12.0, -3.0], [-5.8, -11.2], [5.4, -12.4], [11.4, -7.2], [8.4, -1.2], [-9.4, -1.2],
  ], m.steelShade, m.steelLit, 0.52);
  // 履带节齿刻度（沿菱形外沿）
  for (let i = 0; i < 7; i++) {
    const tx = -9.6 + i * 3.0 - ((opts.march?.travel ?? 0) % 3);
    sseg(ctx, tx, 0.6, tx + 1.2, 0.6, m.steelMid, 0.9);
  }
  for (let i = 0; i < 4; i++) {
    const tx = -5.4 + i * 3.4 + ((opts.march?.travel ?? 0) % 3.4);
    sseg(ctx, tx, -13.2 - i * 0.3, tx + 1.4, -13.4 - i * 0.3, m.steelMid, 0.9);
  }

  ctx.save();
  trainGun(ctx, opts);
    // 标志性侧翼凸耳炮座（Sponson）+ 伸出的 6 磅炮管 + 阵营护盾徽！
    spoly(ctx, [[-1.6, -10.4], [5.2, -10.4], [6.4, -4.4], [-2.2, -4.4]], m.steelLit, m.edge, 0.6);
    spoly(ctx, [[-0.8, -9.6], [4.4, -9.6], [5.0, -5.4], [-1.2, -5.4]], pal.mid);
    sseg(ctx, 4.6, -7.6, 14.8, -8.8, m.edge, 2.3);
    sseg(ctx, 4.6, -7.6, 14.8, -8.8, m.ironMid, 1.25);
  ctx.restore();

  ctx.restore();
}

/* =========================================================================
   4-2. 列车炮（ind_railwaygun · 265 金 · 射程 7 / 攻城大师）
   清晰枕木与双钢轨 + 多轴铆接铁道重型炮车 + 仰指高空的超长巨口径列车炮管
   ========================================================================= */
export function paintSteamRailwayGun(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getSteamModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  // 1. 底部标志性木枕 + 双闪亮钢轨（一眼看出列车炮！）
  for (let i = 0; i < 8; i++) {
    const rx = -15.4 + i * 4.4 - ((opts.march?.travel ?? 0) % 4.4);
    spoly(ctx, [[rx - 1.2, 0.2], [rx + 0.6, 0.2], [rx + 2.0, 3.2], [rx + 0.2, 3.2]], m.woodDark);
  }
  sseg(ctx, -16.8, 0.8, 17.2, 0.8, m.steelMid, 1.15);
  sseg(ctx, -16.2, 2.6, 17.8, 2.6, m.steelLit, 1.25);

  // 2. 四对实心铁道钢轮（转向架）
  for (const wx of [-10.8, -6.2, 5.6, 10.2]) {
    ctx.beginPath();
    ctx.arc(wx, -1.0, 2.3, 0, Math.PI * 2);
    ctx.fillStyle = m.ironDark;
    ctx.fill();
    ctx.strokeStyle = m.steelLit;
    ctx.lineWidth = 0.65;
    ctx.stroke();
    wheelMark(ctx, wx, -1, 2.3, opts.march?.travel ?? 0);
  }

  // 3. 重型铆接深灰钢制铁道炮车大梁 + 阵营识别带
  spoly(ctx, [[-14.2, -7.2], [13.8, -7.2], [14.2, -2.6], [-14.6, -2.6]], m.ironMid, m.edge, 0.68);
  spoly(ctx, [[-13.8, -7.0], [13.4, -7.0], [13.4, -5.4], [-13.8, -5.4]], m.steelMid);
  spoly(ctx, [[-8.6, -6.2], [8.4, -6.2], [8.4, -3.6], [-8.6, -3.6]], pal.mid, m.brassLit, 0.45);
  // 炮尾装甲弹药舱
  spoly(ctx, [[-13.6, -12.6], [-6.8, -12.6], [-6.4, -7.0], [-13.8, -7.0]], m.steelShade, m.edge, 0.56);

  // 4. 巍峨炮耳架与标志性超长巨口径列车大炮管（高仰伸向右上天空！）
  spoly(ctx, [[-3.4, -14.2], [4.6, -14.2], [6.4, -7.0], [-4.8, -7.0]], m.steelLit, m.edge, 0.62);
  ctx.save();
  trainGun(ctx, opts);
    // 巨型炮管（后粗前细带加强套筒）
    spoly(ctx, [
      [-7.8, -13.0], [16.8, -25.4], [18.0, -23.0], [-6.2, -9.4],
    ], m.ironDark, m.edge, 0.7);
    spoly(ctx, [[-7.2, -12.6], [16.6, -24.9], [17.1, -23.9], [-6.7, -11.2]], m.steelMid);
    // 复进机筒
    sseg(ctx, -3.8, -13.4, 7.6, -19.2, m.steelLit, 1.5);
  ctx.restore();

  ctx.restore();
}

/* =========================================================================
   4-6a. 榴弹炮（ind_howitzer · 225 金 · 射程 7 / 攻城大师）
   粗短厚重高仰角榴弹炮管 + 防弹钢炮盾 + 大辐条铁轮与驻锄长拖架 + 钢盔炮手
   ========================================================================= */
export function paintSteamHowitzer(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getSteamModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  sshadow(ctx, 0.8, 1.5, 13.4, 4.0);
  drawTrenchGunner(ctx, pal, m, -10.8, 0.0, opts);

  // 远侧炮轮
  drawSteelWheel(ctx, m, -0.6, -4.6, 5.2, opts.march?.travel);

  // 重型钢制大架与后部驻锄
  spoly(ctx, [[-11.8, 0.8], [-1.4, -8.8], [3.6, -8.8], [-9.2, 1.2]], m.ironMid, m.edge, 0.6);
  spoly(ctx, [[-12.8, 0.4], [-10.4, 0.4], [-11.4, 2.2], [-13.4, 2.2]], m.ironDark);

  ctx.save();
  trainGun(ctx, opts);
    // 粗短高仰角重型榴弹炮管 + 下方液压复进筒（与长管炮细长感区分！）
    spoly(ctx, [
      [-4.2, -11.4], [10.4, -20.2], [12.4, -16.8], [-2.0, -7.8],
    ], m.ironDark, m.edge, 0.68);
    spoly(ctx, [[-3.8, -11.0], [10.2, -19.6], [11.0, -18.2], [-3.0, -9.6]], m.steelMid);
    sseg(ctx, -1.6, -11.4, 8.2, -17.4, m.brassLit, 1.35);
  ctx.restore();

  // 斜置厚钢炮盾 + 阵营色识别带
  spoly(ctx, [[0.8, -14.8], [4.6, -14.8], [5.8, -4.2], [1.6, -4.2]], m.steelLit, m.edge, 0.62);
  spoly(ctx, [[1.4, -12.6], [4.6, -12.6], [5.0, -9.2], [1.6, -9.2]], pal.mid);

  // 近侧大铁轮
  drawSteelWheel(ctx, m, 2.2, -3.8, 5.6, opts.march?.travel);

  ctx.restore();
}

/* =========================================================================
   4-6b. 战壕迫击炮（ind_trenchmortar · 200 金 · 射程 6）
   无大车轮！方形钢座钣 + 支架两脚架 + 大仰角（65°）粗短迫击炮筒 + 炮弹箱 + 半蹲钢盔炮手
   ========================================================================= */
export function paintSteamTrenchMortar(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getSteamModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  sshadow(ctx, 0.6, 1.4, 11.4, 3.6);

  // 左侧半蹲装弹的战壕钢盔炮手
  drawTrenchGunner(ctx, pal, m, -6.8, 0.4, opts, true);
  // 右脚边一箱带尾翼的迫击炮弹
  spoly(ctx, [[6.4, -4.8], [11.6, -4.8], [11.8, 0.4], [6.2, 0.4]], m.woodMid, m.edge, 0.5);
  spoly(ctx, [[7.6, -8.2], [8.8, -8.2], [9.0, -4.8], [7.4, -4.8]], m.brassLit, m.edge, 0.36);
  spoly(ctx, [[9.6, -7.8], [10.8, -7.8], [11.0, -4.8], [9.4, -4.8]], m.brassLit, m.edge, 0.36);

  // 方形铸钢迫击炮座钣（贴地，彻底区别有轮火炮！）
  spoly(ctx, [[-4.8, 1.2], [-2.2, -1.6], [5.4, -1.6], [3.2, 1.2]], m.ironDark, m.steelMid, 0.58);

  // 两脚架前撑杆
  sseg(ctx, 4.4, 0.4, 3.6, -12.8, m.steelShade, 1.4);
  sseg(ctx, 1.2, 0.8, 3.6, -12.8, m.steelLit, 1.3);

  ctx.save();
  trainGun(ctx, opts);
    // 65° 大仰角粗短迫击炮炮筒 + 阵营护套环
    spoly(ctx, [
      [-1.4, -0.6], [5.4, -18.2], [8.8, -17.0], [2.0, 0.6],
    ], m.ironDark, m.edge, 0.68);
    spoly(ctx, [[-0.8, -0.8], [5.6, -17.8], [6.8, -17.4], [0.4, -0.4]], m.steelMid);
    spoly(ctx, [[1.2, -8.8], [4.8, -7.4], [4.0, -5.2], [0.4, -6.6]], pal.lit);
  ctx.restore();

  ctx.restore();
}

/* =========================================================================
   4-8. 钢厂（ind_steelworks · 300 金 · 7甲 · 建筑）
   经典蒸汽工业红砖大厂房 + 锯齿铁皮屋顶 + 发光熔铁红拱窗 + 双高耸红砖烟囱冒烟 + 阵营标牌
   ========================================================================= */
export function paintSteamSteelworks(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getSteamModMat(opts.dim);
  const molten = opts.dim ? '#d8ba96' : '#ff9a2e';
  ctx.save();
  ctx.scale(opts.facing, 1);

  spoly(ctx, [[-13.0, 1.8], [13.2, 0.6], [17.6, 4.8], [-8.8, 5.4]], 'rgba(24, 24, 24, 0.36)');

  // 背后双高耸红砖大烟囱 + 滚滚淡灰工业蒸汽烟团！
  for (const [cx, topY] of [[-7.6, -32.2], [-2.2, -29.6]] as const) {
    spoly(ctx, [[cx - 2.0, -14.0], [cx - 1.4, topY], [cx + 1.4, topY], [cx + 2.0, -14.0]], m.brickMid, m.edge, 0.56);
    spoly(ctx, [[cx - 1.8, -14.0], [cx - 1.2, topY + 0.2], [cx, topY + 0.2], [cx, -14.0]], m.brickLit);
    spoly(ctx, [[cx - 1.8, topY - 0.8], [cx + 1.8, topY - 0.8], [cx + 1.8, topY + 0.8], [cx - 1.8, topY + 0.8]], m.ironDark);
    if (opts.idle || opts.march) steamCloud(ctx, opts, cx, topY);
    else {
      ctx.fillStyle = 'rgba(225, 228, 232, 0.65)';
      ctx.beginPath();
      ctx.arc(cx + 1.6, topY - 2.6, 2.2, 0, Math.PI * 2);
      ctx.arc(cx + 4.4, topY - 4.4, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 右侧锯齿铁屋顶与厂房暗面
  spoly(ctx, [[8.6, -16.8], [12.8, -19.2], [13.0, 1.0], [9.4, 2.4]], m.brickShade, m.edge, 0.64);
  spoly(ctx, [[-11.2, -16.2], [-4.6, -21.2], [-4.6, -16.2], [2.4, -21.2], [2.4, -16.2], [9.2, -21.2], [9.2, -16.2]], m.ironMid, m.edge, 0.58);

  // 正面厚实红砖炼钢主厂房墙体 + 灰石基脚
  spoly(ctx, [[-11.8, 2.4], [-11.4, -16.2], [9.2, -16.2], [9.6, 2.4]], m.brickMid, m.edge, 0.72);
  spoly(ctx, [[-11.5, 2.1], [-11.1, -15.9], [-0.8, -15.9], [-1.0, 2.1]], m.brickLit);
  spoly(ctx, [[-12.2, 2.6], [-11.8, -1.2], [9.6, -1.2], [10.0, 2.6]], m.stoneLit, m.edge, 0.54);

  // 三扇发光熔炉橙光工业拱窗 + 大炼钢炉拱门
  for (const wx of [-7.6, -1.6, 4.4]) {
    spoly(ctx, [[wx - 1.6, -13.4], [wx + 1.6, -13.4], [wx + 1.6, -8.8], [wx - 1.6, -8.8]], molten, m.ironDark, 0.55);
  }
  spoly(ctx, [[-3.8, -0.8], [-3.8, -6.2], [-1.0, -7.8], [1.8, -6.2], [1.8, -0.8]], molten, m.ironDark, 0.65);

  // 厂房顶阵营横幅与工业徽章
  spoly(ctx, [[-9.6, -17.6], [7.4, -17.6], [7.4, -14.8], [-9.6, -14.8]], pal.mid, m.brassLit, 0.48);
  spoly(ctx, [[-9.3, -17.3], [-1.0, -17.3], [-1.0, -15.1], [-9.3, -15.1]], pal.lit);

  ctx.restore();
}

/* =========================================================================
   4-3a. 机枪碉堡（ind_pillbox · 225 金 · 10甲 / 射程 4 · 建筑）
   八角厚重钢筋混凝土机枪地堡 + 宽阔黑影机枪射孔 + 伸出黄铜水冷机枪管 + 沙袋护脚与屋顶阵营旗
   ========================================================================= */
export function paintSteamPillbox(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getSteamModMat(opts.dim);
  ctx.save();
  ctx.scale(opts.facing, 1);

  spoly(ctx, [[-13.0, 1.8], [13.2, 0.8], [16.8, 4.6], [-9.0, 5.2]], 'rgba(24, 24, 24, 0.36)');

  // 厚重八角形混凝土碉堡主体（多面切角防弹造型！）
  spoly(ctx, [[-12.0, 1.8], [-11.4, -11.4], [-5.2, -14.6], [5.2, -14.6], [11.4, -11.4], [12.0, 1.8], [5.6, 3.6], [-5.6, 3.6]], m.stoneLit, m.edge, 0.72);
  // 受光左面与背光右面
  spoly(ctx, [[-11.6, 1.6], [-11.0, -11.2], [-5.0, -14.2], [-5.0, 3.2]], m.stoneTop);
  spoly(ctx, [[5.2, -14.2], [11.0, -11.2], [11.6, 1.6], [5.4, 3.2]], m.stoneShade);

  // 厚重浇筑混凝土防弹顶盖板
  spoly(ctx, [[-12.4, -11.4], [-5.6, -16.8], [5.6, -16.8], [12.4, -11.4], [5.4, -9.2], [-5.4, -9.2]], m.stoneTop, m.edge, 0.68);

  // 标志性宽阔水平黑影机枪射孔 + 伸出的黄铜水冷套马克沁机枪管！
  spoly(ctx, [[-5.0, -7.8], [5.2, -7.8], [5.2, -4.6], [-5.0, -4.6]], '#16181a', m.ironDark, 0.55);
  ctx.save();
  if (opts.pose?.side) ctx.scale(opts.pose.side * opts.facing, 1);
  trainGun(ctx, opts);
    sseg(ctx, 1.6, -6.2, 10.6, -5.6, m.edge, 2.5);
    sseg(ctx, 1.6, -6.2, 8.2, -5.8, m.brassLit, 1.45);
    sseg(ctx, 8.2, -5.8, 10.8, -5.6, m.ironDark, 0.9);
  ctx.restore();

  // 碉堡外脚堆叠沙袋与顶部阵营旗
  for (const sx of [-9.4, -5.2, 5.2, 9.4]) {
    spoly(ctx, [[sx - 2.2, 0.6], [sx + 2.2, 0.6], [sx + 2.4, 2.8], [sx - 2.4, 2.8]], m.khakiMid, m.edge, 0.42);
  }
  spoly(ctx, [[-5.0, -3.4], [5.0, -3.4], [5.0, -1.2], [-5.0, -1.2]], pal.mid);
  sseg(ctx, -2.4, -14.2, -2.4, -22.6, m.ironDark, 1.3);
  spoly(ctx, flutter(opts.idle, [[-2.0, -22.2], [5.2, -20.8], [3.6, -19.0], [5.2, -17.6], [-2.0, -18.2]]), pal.lit, m.edge, 0.44);

  ctx.restore();
}
