/**
 * 海军扩展（`naval`）· 时代 2（古典桨帆）与 时代 3（大航海风帆）共 9 个单位：
 * - E2 (3): nv_dromon 德罗蒙战舰 / nv_galley 桨帆船 / nv-dock 船坞
 * - E3 (6): nv_carrack 卡拉克帆船 / nv_treasure_ship 宝船 / nv_fireship 火船 /
 *           nv_galleon 盖伦帆船 / nv_turtle_ship 龟船 / nv_sailing_frigate 风帆巡航舰
 *
 * 精修口径：统一斜俯视 3/4 透视（可见倾斜柚木甲板面 + 舷侧受光/背光块面 + 纤细缆索索具 + 曲面鼓风帆影）。
 */

import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';
import type { Era1UnitSpec } from './angled-units-era1.ts';
import {
  getNavalMat,
  nbowFoam,
  ncircle,
  ndrawFlag,
  npoly,
  nseg,
  nshadow,
  nwaterWake,
  type NavalMat,
} from './angled-units-naval-parts.ts';
import {
  applyNavalHull,
  drawNavalFlame,
  drawNavalOars,
  drawNavalSmoke,
  navalSailBulge,
} from './combat-naval.ts';

/** 纤细深褐索具支索（斜俯视帆船精致感核心） */
function rig(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, m: NavalMat): void {
  nseg(ctx, x0, y0, x1, y1, m.edgeSoft, 0.36);
}

/** 帆船炮门齐射火光（开火后坐期沿舷侧炮门爆闪） */
function drawBroadsideFlash(ctx: CanvasRenderingContext2D, kick: number, ports: readonly [number, number][]): void {
  if (kick <= 0.16) return;
  ctx.save();
  ctx.globalAlpha *= Math.min(1, kick) * 0.92;
  for (const [px, py] of ports) {
    ncircle(ctx, px + 1.2, py, 1.85 * kick, '#ffae38');
    ncircle(ctx, px + 0.8, py, 0.95 * kick, '#fff6c2');
  }
  ctx.restore();
}

/** 曲面鼓风方帆（受光左上 + 弧面背光下缘 + 横桁木杆，支持风压动态鼓胀） */
function drawBillowSquareSail(
  ctx: CanvasRenderingContext2D,
  cx: number,
  yTop: number,
  yBot: number,
  halfWTop: number,
  halfWBot: number,
  m: NavalMat,
  bulgeMul = 1,
): void {
  const yMid = (yTop + yBot) * 0.52;
  const bulge = Math.max(1.2, (yBot - yTop) * 0.16) * bulgeMul;
  // 帆体底色（柔和背光）
  ctx.beginPath();
  ctx.moveTo(cx - halfWTop, yTop);
  ctx.lineTo(cx + halfWTop, yTop - 0.35);
  ctx.quadraticCurveTo(cx + halfWBot + bulge, yMid, cx + halfWBot + 0.5, yBot);
  ctx.quadraticCurveTo(cx + 0.4, yBot - 0.7, cx - halfWBot + 0.4, yBot + 0.25);
  ctx.quadraticCurveTo(cx - halfWTop + bulge * 0.65, yMid, cx - halfWTop, yTop);
  ctx.closePath();
  ctx.fillStyle = m.sailMid;
  ctx.fill();

  // 左上受光弧面
  ctx.beginPath();
  ctx.moveTo(cx - halfWTop, yTop);
  ctx.lineTo(cx + halfWTop, yTop - 0.35);
  ctx.quadraticCurveTo(cx + halfWBot + bulge * 0.8, yMid - 0.4, cx + halfWBot * 0.55, yBot - 1.2);
  ctx.quadraticCurveTo(cx - halfWBot * 0.3, yMid + 0.4, cx - halfWTop, yTop);
  ctx.closePath();
  ctx.fillStyle = m.sailLit;
  ctx.fill();

  // 细描边 + 顶部横桁木杆
  ctx.beginPath();
  ctx.moveTo(cx - halfWTop, yTop);
  ctx.lineTo(cx + halfWTop, yTop - 0.35);
  ctx.quadraticCurveTo(cx + halfWBot + bulge, yMid, cx + halfWBot + 0.5, yBot);
  ctx.quadraticCurveTo(cx + 0.4, yBot - 0.7, cx - halfWBot + 0.4, yBot + 0.25);
  ctx.quadraticCurveTo(cx - halfWTop + bulge * 0.65, yMid, cx - halfWTop, yTop);
  ctx.closePath();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.42;
  ctx.stroke();

  nseg(ctx, cx - halfWTop - 0.6, yTop, cx + halfWTop + 0.6, yTop - 0.35, m.woodDark, 0.95);
}

/* =========================================================================
   E2-1. 德罗蒙战舰（nv_dromon · 拜占庭希腊火战舰）
   斜俯视可见柚木甲板 + 双桅斜挂三角拉丁帆 + 船艏堡垒青铜希腊火虹吸管喷射分层烈焰 + 双排划桨
   ========================================================================= */
function paintNvDromon(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  nwaterWake(ctx, 16.4, 5.2, pal, opts.selected, opts.target, 2.0, opts);

  ctx.save();
  ctx.scale(opts.facing, 1);
  nbowFoam(ctx, 15.2, -14.2, 1.5, m, opts);
  const st = applyNavalHull(ctx, opts, 'ship');
  const bulge = navalSailBulge(opts);

  // 纤细支索与双桅斜挂拉丁三角帆
  rig(ctx, -5.2, -21.0, -13.6, -7.2, m);
  rig(ctx, 4.4, -24.6, -5.2, -17.0, m);
  rig(ctx, 4.4, -24.6, 13.6, -5.8, m);

  for (const [mx, topY, yardX0, yardY0, yardX1, yardY1, isMain] of [
    [-5.2, -21.0, -13.2, -13.4, 1.8, -22.8, false],
    [4.4, -24.6, -3.8, -14.8, 12.8, -26.2, true],
  ] as const) {
    nseg(ctx, mx, -5.4, mx, topY, m.woodDark, 1.35);
    nseg(ctx, mx, -5.4, mx, topY, m.woodLit, 0.65);

    ctx.beginPath();
    ctx.moveTo(yardX0, yardY0);
    ctx.lineTo(yardX1, yardY1);
    ctx.quadraticCurveTo(mx + 4.4 * bulge, -14.2, mx + 2.8, -9.2);
    ctx.quadraticCurveTo((yardX0 + mx) * 0.5, -9.8, yardX0 + 1.4, -8.8);
    ctx.closePath();
    ctx.fillStyle = m.sailLit;
    ctx.fill();
    ctx.strokeStyle = m.edge;
    ctx.lineWidth = 0.42;
    ctx.stroke();

    // 帆面下方微背光折影
    npoly(ctx, [
      [yardX0 + 1.6, -8.9],
      [mx + 2.8, -9.2],
      [yardX1 - 2.2, yardY1 + 5.8],
      [mx - 0.6, -12.4],
    ], m.sailMid);

    if (isMain) {
      // 主拉丁帆拜占庭阵营斜徽带
      npoly(ctx, [[0.4, -16.8], [7.8, -20.0], [7.2, -17.6], [-0.2, -14.4]], pal.mid);
      npoly(ctx, [[0.4, -16.8], [4.2, -18.4], [3.8, -16.2], [-0.2, -14.4]], pal.lit);
    }
    nseg(ctx, yardX0, yardY0, yardX1, yardY1, m.woodDark, 1.05);
  }
  ndrawFlag(ctx, 4.4, -26.8, 5.8, 2.6, pal, m.edge, -1, opts);

  // 3/4 斜俯视柚木甲板面 + 优雅高翘尾饰
  npoly(ctx, [
    [-15.2, -9.6], [-13.6, -9.8], [-11.8, -6.2], [11.8, -6.4], [15.4, -4.6],
    [12.4, -3.6], [-12.6, -3.4],
  ], m.teakLit, m.edge, 0.48);
  // 船身受光舷侧与吃水背光底
  npoly(ctx, [
    [-14.8, -8.6], [-12.2, -4.6], [12.4, -4.8], [15.2, -4.4],
    [13.2, 1.5], [-13.0, 2.0],
  ], m.woodMid, m.edge, 0.6);
  npoly(ctx, [[-13.0, -0.4], [13.6, -0.6], [13.2, 1.5], [-13.0, 2.0]], m.woodDark);
  // 拜占庭阵营护舷锦带与金线
  npoly(ctx, [[-11.8, -3.0], [12.0, -3.2], [11.6, -1.4], [-11.8, -1.2]], pal.mid);
  npoly(ctx, [[-11.6, -2.9], [-1.0, -3.0], [-1.2, -1.5], [-11.6, -1.4]], pal.lit);
  nseg(ctx, -12.0, -3.2, 12.2, -3.4, m.brassLit, 0.55);

  // 舰舯木造战楼（带立体顶面）
  npoly(ctx, [[-3.4, -5.0], [-3.0, -9.4], [3.6, -9.4], [4.0, -5.0]], m.woodMid, m.edge, 0.48);
  npoly(ctx, [[-3.0, -9.4], [-1.4, -10.8], [4.8, -10.8], [3.6, -9.4]], m.teakLit, m.edge, 0.42);
  npoly(ctx, [[-2.8, -8.8], [3.4, -8.8], [3.6, -7.4], [-2.6, -7.4]], pal.mid, m.brassLit, 0.36);

  // 舰艏高台 + 拜占庭青铜狮首希腊火虹吸管 + 动态摇曳分层希腊火舌
  npoly(ctx, [[9.2, -5.2], [9.8, -8.2], [13.6, -8.0], [14.2, -4.8]], m.woodDark, m.edge, 0.48);
  npoly(ctx, [[10.8, -7.0], [15.8, -7.4], [16.4, -5.8], [11.2, -5.2]], m.brassMid, m.edge, 0.46);
  npoly(ctx, [[11.0, -6.9], [15.6, -7.2], [15.8, -6.4], [11.2, -6.0]], m.brassLit);
  const fl = st.active ? Math.sin(st.phase * 5.6) : 0;
  const fStretch = 1 + fl * 0.14 + st.kick * 0.32;
  ctx.beginPath();
  ctx.moveTo(16.0, -6.8);
  ctx.quadraticCurveTo(19.2, -9.6 - fl * 0.9, 16.0 + 6.4 * fStretch, -7.8 + fl * 0.6);
  ctx.quadraticCurveTo(20.6, -6.2, 16.0 + 7.0 * fStretch, -5.4 - fl * 0.5);
  ctx.quadraticCurveTo(19.4, -3.8 + fl * 0.5, 16.0, -5.6);
  ctx.closePath();
  ctx.fillStyle = m.flameOuter;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(16.2, -6.6);
  ctx.quadraticCurveTo(18.8, -8.2 - fl * 0.6, 16.2 + 4.6 * fStretch, -6.8 + fl * 0.4);
  ctx.quadraticCurveTo(19.2, -5.2, 16.2, -5.8);
  ctx.closePath();
  ctx.fillStyle = m.flameMid;
  ctx.fill();
  ncircle(ctx, 17.4, -6.3, 0.95 + fl * 0.18, m.flameCore);

  // 6 支同步齐划木桨 + 浪花
  drawNavalOars(ctx, opts, [-8.8, -5.4, -2.0, 1.4, 4.8, 8.2], -0.8, -2.4, 4.4, m.woodDark, m.foam, 0.95);

  ctx.restore();
}

/* =========================================================================
   E2-2. 桨帆船（nv_galley · 古典地中海青铜撞角战舰）
   修长古典三列桨战船 + 天鹅颈层叠卷尾（Aphlaston）+ 锋利三叉水线青铜撞角（去卡通感）+ 鼓风方帆与盾排
   ========================================================================= */
function paintNvGalley(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  nwaterWake(ctx, 16.2, 5.0, pal, opts.selected, opts.target, 2.0, opts);

  ctx.save();
  ctx.scale(opts.facing, 1);
  nbowFoam(ctx, 16.4, -13.8, 1.6, m, opts);
  applyNavalHull(ctx, opts, 'ship');
  const bulge = navalSailBulge(opts);

  // 支索 + 单桅宽幅鼓风横方帆
  rig(ctx, 0.4, -24.2, -12.6, -8.8, m);
  rig(ctx, 0.4, -24.2, 13.6, -6.6, m);
  nseg(ctx, 0.4, -5.4, 0.4, -24.8, m.woodDark, 1.55);
  nseg(ctx, 0.4, -5.4, 0.4, -24.8, m.woodLit, 0.78);
  drawBillowSquareSail(ctx, 0.4, -21.2, -10.0, 8.8, 8.2, m, bulge);
  // 帆面古典阵营横纹带（带双金细线）
  npoly(ctx, [[-7.2, -17.4], [9.4, -17.8], [9.2, -14.8], [-7.0, -14.4]], pal.mid);
  npoly(ctx, [[-7.2, -17.4], [2.2, -17.6], [2.0, -14.6], [-7.0, -14.4]], pal.lit);
  nseg(ctx, -7.2, -17.5, 9.4, -17.9, m.brassLit, 0.42);
  nseg(ctx, -7.0, -14.4, 9.2, -14.8, m.brassLit, 0.42);
  ndrawFlag(ctx, 0.4, -25.8, 5.2, 2.4, pal, m.edge, -1, opts);

  // 3/4 柚木甲板与行军天篷
  npoly(ctx, [[-11.8, -5.6], [11.6, -5.4], [13.2, -3.6], [-12.0, -3.6]], m.teakLit, m.edge, 0.45);
  // 古典优雅卷曲船尾（Aphlaston 天鹅羽尾饰）+ 低矮流线船体 + 上翘古典船首柱
  ctx.beginPath();
  ctx.moveTo(-14.6, -12.2);
  ctx.quadraticCurveTo(-16.6, -11.4, -14.6, -8.6);
  ctx.lineTo(-12.2, -5.2);
  ctx.lineTo(12.0, -5.0);
  ctx.quadraticCurveTo(14.2, -6.2, 15.0, -8.2);
  ctx.quadraticCurveTo(15.6, -5.4, 14.4, -1.6);
  ctx.lineTo(13.6, 1.5);
  ctx.lineTo(-12.8, 1.8);
  ctx.quadraticCurveTo(-14.8, -3.6, -14.6, -12.2);
  ctx.closePath();
  ctx.fillStyle = m.woodMid;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.6;
  ctx.stroke();

  // 受光上舷与深暗水线船腹
  npoly(ctx, [[-12.2, -5.0], [12.4, -4.8], [13.2, -2.2], [-12.2, -2.0]], m.woodLit);
  npoly(ctx, [[-12.6, -0.2], [13.8, -0.2], [13.6, 1.5], [-12.8, 1.8]], m.woodDark);
  // 船尾金饰羽肋
  nseg(ctx, -14.2, -11.4, -12.6, -8.4, m.brassLit, 0.75);
  nseg(ctx, -15.0, -10.2, -13.0, -7.8, m.brassMid, 0.65);

  // 标志性「水线重型三叉青铜撞角（Rostrum）」（紧贴水面突刺，凌厉写实！）
  npoly(ctx, [[12.6, -1.6], [19.4, -0.8], [18.4, 0.4], [19.0, 1.2], [13.0, 1.6]], m.brassMid, m.edge, 0.52);
  npoly(ctx, [[12.8, -1.4], [19.0, -0.8], [17.8, 0.0], [13.0, 0.0]], m.brassLit);
  nseg(ctx, 13.4, -0.4, 18.4, -0.4, m.woodDark, 0.45);
  // 船首护舷铜饰条（细长杏眼纹饰，不再像卡通圆眼）
  npoly(ctx, [[10.2, -3.6], [12.4, -4.2], [13.2, -3.2], [11.0, -2.6]], m.brassLit, m.edge, 0.36);

  // 船舷整排古典圆盾
  for (let i = 0; i < 6; i++) {
    const sx = -8.6 + i * 3.1;
    ncircle(ctx, sx, -3.6, 1.35, i % 2 === 0 ? pal.mid : m.brassMid, m.edge, 0.42);
    ncircle(ctx, sx - 0.25, -3.85, 0.55, i % 2 === 0 ? pal.lit : m.brassLit);
  }

  // 7 支同步齐划长桨 + 浪花
  drawNavalOars(ctx, opts, [-9.6, -6.6, -3.6, -0.6, 2.4, 5.4, 8.4], -0.8, -2.6, 4.7, m.woodDark, m.foam, 0.95);

  ctx.restore();
}

/* =========================================================================
   E2-3. 船坞（nv-dock · 陆地/临水建筑 · 非水单位）
   斜俯视石砌干坞船台 + 真实弧形龙骨与弯曲包覆木肋的在建船壳 + 工棚 + 滑轮吊臂与堆叠橡木料
   ========================================================================= */
function paintNvDock(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  const swing = opts.idle ? Math.sin(opts.idle.wheel * 1.35) * 0.75 : 0;
  ctx.save();
  ctx.scale(opts.facing, 1);

  nshadow(ctx, 0.4, 2.0, 14.4, 5.4);

  // 石砌海堤基础与木栈桥平台
  npoly(ctx, [
    [-13.8, -1.4], [0.0, -6.4], [13.8, -1.4], [13.8, 2.2], [0.0, 6.2], [-13.8, 2.2],
  ], m.concShade, m.edge, 0.62);
  npoly(ctx, [[-13.8, -1.4], [0.0, 2.8], [0.0, 6.2], [-13.8, 2.2]], m.concMid);
  npoly(ctx, [
    [-13.8, -1.4], [0.0, -6.4], [13.8, -1.4], [0.0, 2.8],
  ], m.teakLit, m.edge, 0.5);
  // 船台垫木横枕
  for (const [kx, ky] of [[-4.8, 0.2], [-1.6, -0.8], [1.6, -1.8], [4.8, -2.8]] as const) {
    nseg(ctx, kx - 1.4, ky + 0.6, kx + 1.8, ky - 0.6, m.woodDark, 1.15);
  }

  // 右侧在建木船壳：真实弧形龙骨 + 弯曲船首柱/尾柱 + 半包覆船腹板 + 弧形对称肋骨！
  ctx.beginPath();
  ctx.moveTo(-6.2, -1.2);
  ctx.quadraticCurveTo(1.4, -4.8, 9.6, -5.2);
  ctx.quadraticCurveTo(9.8, -2.0, 7.6, -0.8);
  ctx.quadraticCurveTo(0.8, 1.4, -4.6, 1.4);
  ctx.quadraticCurveTo(-6.6, 0.4, -6.2, -1.2);
  ctx.closePath();
  ctx.fillStyle = m.woodDark;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.55;
  ctx.stroke();

  // 半包覆好的船底橡木外板
  npoly(ctx, [[-5.6, -0.4], [8.0, -3.0], [7.6, -0.8], [-4.6, 1.4]], m.woodMid, m.edgeSoft, 0.42);
  // 真实向内弯曲的船体弧形肋骨
  for (let i = 0; i < 5; i++) {
    const t = i / 4;
    const bx = -4.2 + t * 10.6;
    const by = 0.6 - t * 2.2;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.quadraticCurveTo(bx - 1.4, by - 2.6, bx - 0.2, by - 4.4);
    ctx.strokeStyle = m.woodLit;
    ctx.lineWidth = 1.05;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(bx + 1.2, by - 1.0);
    ctx.quadraticCurveTo(bx + 2.2, by - 3.0, bx + 1.4, by - 4.8);
    ctx.strokeStyle = m.teakMid;
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }
  // 船首弯翘龙骨柱
  ctx.beginPath();
  ctx.moveTo(7.4, -1.6);
  ctx.quadraticCurveTo(9.8, -3.2, 10.2, -6.4);
  ctx.strokeStyle = m.woodLit;
  ctx.lineWidth = 1.35;
  ctx.stroke();

  // 左侧工匠木棚（双坡阵营色屋顶 + 门洞）
  npoly(ctx, [[-12.2, -1.8], [-12.2, -8.8], [-6.0, -10.8], [-6.0, -3.8]], m.woodMid, m.edge, 0.52);
  npoly(ctx, [[-12.2, -1.8], [-9.0, -2.8], [-9.0, -9.8], [-12.2, -8.8]], m.woodLit);
  npoly(ctx, [[-11.2, -2.4], [-9.6, -2.9], [-9.6, -6.2], [-11.2, -5.7]], m.ironDark);
  npoly(ctx, [[-13.0, -8.6], [-8.8, -13.2], [-4.8, -10.6], [-8.8, -7.2]], pal.mid, m.edge, 0.5);
  npoly(ctx, [[-12.8, -8.6], [-8.8, -13.0], [-8.8, -7.4]], pal.lit);

  // 高耸木质转臂起重机 + 铁滑轮 + 微晃悬吊船梁
  nseg(ctx, -4.8, -2.8, -3.0, -20.0, m.woodDark, 1.85);
  nseg(ctx, -4.8, -2.8, -3.0, -20.0, m.woodLit, 0.95);
  nseg(ctx, -6.8, -12.6, 5.8, -21.2, m.woodDark, 1.65);
  nseg(ctx, -6.8, -12.6, 5.8, -21.2, m.woodLit, 0.85);
  nseg(ctx, -3.0, -19.8, 5.8, -21.2, m.edgeSoft, 0.55);
  ncircle(ctx, 5.4, -20.6, 1.1, m.ironMid, m.edge, 0.45);
  nseg(ctx, 5.4, -19.6, 5.4 + swing, -12.2, m.sailMid, 0.72);
  npoly(ctx, [[2.0 + swing, -12.6], [8.8 + swing, -13.2], [8.8 + swing, -11.4], [2.0 + swing, -10.8]], m.teakLit, m.edge, 0.45);

  // 船坞顶阵营旗
  nseg(ctx, -3.0, -20.0, -3.0, -24.4, m.woodDark, 0.9);
  ndrawFlag(ctx, -3.0, -24.2, 5.4, 2.6, pal, m.edge, 1, opts);

  ctx.restore();
}

/* =========================================================================
   E3-1. 卡拉克帆船（nv_carrack · 大航海早期高楼大腹远洋船）
   立体高前楼 + 深 U 船舯 + 极高尾楼与立体甲板 + 细密索具 + 中世纪宽端圣殿十字主帆（非急救+）！
   ========================================================================= */
function paintNvCarrack(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  nwaterWake(ctx, 16.6, 5.4, pal, opts.selected, opts.target, 2.0, opts);

  ctx.save();
  ctx.scale(opts.facing, 1);
  nbowFoam(ctx, 15.0, -14.4, 1.6, m, opts);
  const st = applyNavalHull(ctx, opts, 'ship');
  const bulge = navalSailBulge(opts);

  // 纤细支索与桅间缆索
  rig(ctx, -0.4, -31.0, -8.2, -22.2, m);
  rig(ctx, -0.4, -31.0, 7.6, -24.0, m);
  rig(ctx, 7.6, -24.0, 16.6, -14.2, m);
  rig(ctx, -8.2, -22.2, -14.6, -14.2, m);

  // 后斜桅三角帆
  nseg(ctx, -8.2, -10.4, -8.2, -22.8, m.woodDark, 1.15);
  npoly(ctx, [[-13.0, -16.4], [-4.8, -22.0], [-6.8 + (bulge - 1) * 1.4, -13.0]], m.sailMid, m.edge, 0.4);
  nseg(ctx, -13.0, -16.4, -4.8, -22.0, m.woodDark, 0.85);
  // 前桅方帆 + 细长首斜桅
  nseg(ctx, 7.6, -10.0, 7.6, -24.6, m.woodDark, 1.3);
  drawBillowSquareSail(ctx, 7.6, -22.2, -13.6, 3.3, 3.5, m, bulge);
  nseg(ctx, 12.6, -10.8, 17.8, -15.0, m.woodDark, 1.0);

  // 主桅（瞭望斗 + 上顶帆 + 巨型鼓风主帆 + 中世纪宽端圣殿/骑士团十字徽！）
  nseg(ctx, -0.4, -7.8, -0.4, -31.8, m.woodDark, 1.75);
  nseg(ctx, -0.4, -7.8, -0.4, -31.8, m.woodLit, 0.85);
  npoly(ctx, [[-2.4, -25.4], [1.6, -25.4], [1.2, -23.4], [-2.0, -23.4]], m.woodMid, m.edge, 0.42);
  drawBillowSquareSail(ctx, -0.4, -29.8, -25.6, 3.4, 3.6, m, bulge);
  drawBillowSquareSail(ctx, -0.4, -23.2, -10.2, 6.2, 6.0, m, bulge);

  // 标志性「中世纪宽端骑士团十字（Cross Pattée）」
  const cx = 0.2 + (bulge - 1) * 1.1;
  const cy = -16.8;
  npoly(ctx, [
    [cx - 1.8, cy - 4.4], [cx + 1.8, cy - 4.4], [cx + 0.7, cy - 0.7],
    [cx + 4.4, cy - 1.8], [cx + 4.4, cy + 1.8], [cx + 0.7, cy + 0.7],
    [cx + 1.8, cy + 4.4], [cx - 1.8, cy + 4.4], [cx - 0.7, cy + 0.7],
    [cx - 4.4, cy + 1.8], [cx - 4.4, cy - 1.8], [cx - 0.7, cy - 0.7],
  ], pal.mid, m.brassLit, 0.34);
  npoly(ctx, [
    [cx - 1.5, cy - 4.1], [cx + 1.5, cy - 4.1], [cx + 0.4, cy - 0.5],
    [cx - 0.4, cy - 0.5],
  ], pal.lit);
  ndrawFlag(ctx, -0.4, -32.2, 6.2, 2.6, pal, m.edge, -1, opts);

  // 3/4 立体高前楼/尾楼顶甲板面
  npoly(ctx, [[-14.8, -14.8], [-12.0, -16.4], [-5.4, -13.6], [-7.4, -12.2]], m.teakLit, m.edge, 0.42);
  npoly(ctx, [[7.4, -11.6], [9.4, -13.2], [16.0, -13.6], [14.6, -12.2]], m.teakLit, m.edge, 0.42);
  npoly(ctx, [[-5.6, -8.2], [5.8, -8.2], [6.8, -9.4], [-4.6, -9.4]], m.teakMid);

  // 圆润外凸卡拉克木船体 + 外舷竖向护肋（Skids）
  npoly(ctx, [
    [-14.8, -14.8], [-7.4, -12.2], [-5.6, -7.8], [5.8, -7.8], [7.4, -11.6], [14.6, -12.2],
    [12.4, 1.4], [-12.4, 1.8],
  ], m.woodMid, m.edge, 0.65);
  npoly(ctx, [[-13.4, -12.4], [-7.2, -10.8], [-5.2, -7.4], [5.6, -7.4], [7.2, -10.4], [13.6, -10.8], [13.2, -6.2], [-13.0, -6.0]], m.woodLit);
  npoly(ctx, [[-12.6, -1.6], [12.8, -1.8], [12.4, 1.4], [-12.4, 1.8]], m.woodDark);
  for (const wy of [-5.2, -2.4]) nseg(ctx, -12.6, wy, 12.6, wy - 0.3, m.woodDark, 0.9);
  for (const rx of [-10.0, -6.2, -2.0, 2.2, 6.2, 10.0]) nseg(ctx, rx, -6.6, rx + 0.3, 0.6, m.woodDark, 0.55);

  // 高前楼与高尾楼阵营女墙 + 鎏金大尾灯
  npoly(ctx, [[-14.4, -14.2], [-7.6, -11.8], [-7.6, -9.6], [-14.2, -11.6]], pal.mid, m.brassLit, 0.4);
  npoly(ctx, [[7.6, -11.4], [14.2, -12.0], [13.8, -9.6], [7.6, -9.2]], pal.lit, m.brassLit, 0.4);
  ncircle(ctx, -15.4, -15.6, 1.25 + (st.active ? Math.sin(st.phase * 3.1) * 0.16 : 0), m.amber, m.brassMid, 0.45);
  for (const px of [-4.4, -0.6, 3.2]) {
    ctx.fillStyle = m.ironDark;
    ctx.fillRect(px, -4.4, 1.5, 1.2);
  }
  drawBroadsideFlash(ctx, st.kick, [[-3.6, -3.8], [0.2, -3.8], [4.0, -3.8]]);

  ctx.restore();
}

/* =========================================================================
   E3-2. 宝船（nv_treasure_ship · 明代郑和下西洋巨型多桅福船）
   宽厚朱漆福船巨体（可见宽阔柚木大甲板）+ 双层碧瓦飞檐宫殿尾楼 + 4 面弧形竹骨硬帆与纤细帆索！
   ========================================================================= */
function paintNvTreasureShip(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  nwaterWake(ctx, 18.4, 5.8, pal, opts.selected, opts.target, 2.0, opts);

  ctx.save();
  ctx.scale(opts.facing, 1);
  nbowFoam(ctx, 16.6, -16.0, 1.8, m, opts);
  const st = applyNavalHull(ctx, opts, 'capital');
  const bulge = navalSailBulge(opts);

  // 纤细帆索与 4 面弧面竹骨硬帆
  rig(ctx, -2.8, -32.2, -10.2, -24.4, m);
  rig(ctx, -2.8, -32.2, 5.2, -29.8, m);
  rig(ctx, 5.2, -29.8, 12.2, -22.2, m);

  const drawJunkSail = (mx: number, topY: number, botY: number, wL: number, wR: number) => {
    nseg(ctx, mx, -8.2, mx, topY - 1.4, m.woodDark, 1.4);
    nseg(ctx, mx, -8.2, mx, topY - 1.4, m.vermilionMid, 0.65);

    ctx.beginPath();
    ctx.moveTo(mx - wL, topY + 1.5);
    ctx.lineTo(mx + wR, topY);
    ctx.quadraticCurveTo(mx + wR + 2.0 * bulge, (topY + botY) * 0.5, mx + wR + 1.0, botY);
    ctx.lineTo(mx - wL + 0.5, botY + 0.5);
    ctx.quadraticCurveTo(mx - wL + 1.1 * bulge, (topY + botY) * 0.5, mx - wL, topY + 1.5);
    ctx.closePath();
    ctx.fillStyle = m.junkSailLit;
    ctx.fill();
    ctx.strokeStyle = m.edge;
    ctx.lineWidth = 0.44;
    ctx.stroke();

    npoly(ctx, [
      [mx + 0.2, topY + 0.7],
      [mx + wR, topY],
      [mx + wR + 1.2, botY],
      [mx + 0.3, botY + 0.3],
    ], m.junkSailMid);

    for (let r = 1; r <= 5; r++) {
      const t = r / 6;
      const ry = topY + (botY - topY) * t;
      nseg(ctx, mx - wL + t * 0.6, ry + 1.1 * (1 - t), mx + wR + 0.8 + (bulge - 1) * 0.6, ry, m.woodDark, 0.58);
    }
  };
  drawJunkSail(-10.0, -24.4, -12.8, 2.7, 2.9);
  drawJunkSail(-2.8, -32.4, -12.6, 3.8, 4.4);
  drawJunkSail(5.2, -29.8, -12.0, 3.4, 4.0);
  drawJunkSail(12.2, -22.2, -11.4, 2.4, 2.8);

  // 主桅高扬长条明代龙旗
  ndrawFlag(ctx, -2.8, -33.8, 8.6, 2.8, pal, m.brassLit, -1, opts);

  // 3/4 宽阔福船柚木主甲板面
  npoly(ctx, [[-14.6, -11.4], [-11.8, -13.0], [14.2, -12.6], [16.6, -12.0], [14.2, -10.4], [-14.2, -10.4]], m.teakLit, m.edge, 0.42);

  // 宽厚高翘朱漆福船巨体
  npoly(ctx, [
    [-16.8, -14.8], [-9.2, -11.2], [11.6, -10.8], [16.8, -12.4],
    [14.2, 1.6], [-14.4, 2.0],
  ], m.woodDark, m.edge, 0.68);
  npoly(ctx, [[-15.4, -10.6], [15.4, -10.4], [14.2, -3.2], [-14.4, -2.8]], m.vermilionMid, m.edge, 0.45);
  npoly(ctx, [[-15.0, -10.4], [3.0, -10.4], [2.8, -6.2], [-14.6, -6.0]], m.vermilionLit);
  nseg(ctx, -14.6, -6.1, 14.8, -6.3, m.brassLit, 1.05);
  npoly(ctx, [[-9.2, -5.8], [9.6, -6.0], [9.4, -3.6], [-9.2, -3.4]], pal.mid);
  npoly(ctx, [[-9.2, -5.8], [0.2, -5.9], [0.0, -3.5], [-9.2, -3.4]], pal.lit);

  // 标志性「船尾双层碧瓦飞檐宫殿尾楼 + 暖光雕窗」
  npoly(ctx, [[-16.4, -14.2], [-9.2, -11.4], [-9.2, -6.4], [-15.8, -6.8]], m.vermilionDark, m.brassLit, 0.44);
  for (const wx of [-14.6, -12.6, -10.8]) {
    npoly(ctx, [[wx, -10.8], [wx + 1.2, -10.4], [wx + 1.2, -8.4], [wx, -8.8]], m.amber);
  }
  npoly(ctx, [[-17.8, -14.2], [-13.0, -16.6], [-8.0, -12.8], [-12.8, -12.2]], m.jadeMid, m.edge, 0.46);
  npoly(ctx, [[-16.8, -16.2], [-12.8, -19.2], [-9.2, -15.2], [-12.8, -14.8]], m.jadeLit, m.edge, 0.48);
  nseg(ctx, -16.8, -16.2, -12.8, -19.2, m.brassLit, 0.55);

  // 船首鎏金雕花龙纹额板
  npoly(ctx, [[12.4, -11.2], [16.8, -12.4], [16.0, -7.8], [12.2, -7.6]], m.brassMid, m.edge, 0.45);
  npoly(ctx, [[12.8, -10.8], [16.2, -11.8], [15.6, -9.2], [12.6, -9.0]], m.brassLit);
  drawBroadsideFlash(ctx, st.kick, [[3.8, -6.4], [11.2, -7.2]]);

  ctx.restore();
}

/* =========================================================================
   E3-3. 火船（nv_fireship · 纵火自爆船）
   焦黑前冲木船 + 满载火药桶油桶 + 多重流动曲线烈焰烧穿残帆 + 水面火光倒影与翻滚黑烟！
   ========================================================================= */
function paintNvFireship(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  nwaterWake(ctx, 14.8, 4.8, pal, opts.selected, opts.target, 2.0, opts);

  ctx.save();
  ctx.scale(opts.facing, 1);
  nbowFoam(ctx, 14.4, -13.0, 1.5, m, opts);
  const st = applyNavalHull(ctx, opts, 'boat');

  // 水面脉动炽橙火光倒影
  const glowR = st.active ? 1 + 0.12 * Math.sin(st.phase * 4.8) : 1;
  ctx.fillStyle = 'rgba(255, 138, 36, 0.24)';
  ctx.beginPath();
  ctx.ellipse(9.4, 2.2, 6.2 * glowR, 2.0 * glowR, 0, 0, Math.PI * 2);
  ctx.fill();

  // 向后翻卷的黑灰浓烟（航行时随风狂涌）
  drawNavalSmoke(ctx, opts, 2.4, -18.0, true, 1.45);
  drawNavalSmoke(ctx, opts, 8.6, -16.8, true, 1.15);

  // 焦黑断索与燃烧破帆
  rig(ctx, -1.8, -24.2, -12.6, -7.6, m);
  nseg(ctx, -1.8, -5.8, -1.8, -24.6, m.ironDark, 1.45);
  npoly(ctx, [
    [-7.2, -21.0], [4.0, -21.4], [5.2, -16.6], [1.8, -14.8], [3.6, -11.8], [-5.2, -12.0], [-3.8, -16.4],
  ], m.sailShade, m.edge, 0.42);
  npoly(ctx, [[0.8, -16.0], [5.0, -16.6], [3.4, -12.0], [-0.4, -12.4]], m.flameOuter);
  ndrawFlag(ctx, -1.8, -25.2, 5.0, 2.4, pal, m.edge, -1, opts);

  // 焦黑木船体（可见炭化甲板）+ 阵营红带
  npoly(ctx, [[-12.8, -7.6], [13.2, -7.4], [11.6, -5.6], [-11.8, -5.8]], m.woodDark, m.edge, 0.45);
  npoly(ctx, [
    [-13.4, -7.8], [-7.4, -6.2], [11.2, -6.6], [14.4, -7.6],
    [12.0, 1.6], [-11.6, 1.8],
  ], m.woodDark, m.edge, 0.64);
  npoly(ctx, [[-11.8, -4.2], [11.6, -4.4], [11.2, -2.0], [-11.6, -1.8]], pal.mid);
  npoly(ctx, [[-11.6, -4.1], [-1.0, -4.2], [-1.2, -2.1], [-11.6, -1.9]], pal.lit);

  // 敞开船舱里的火药桶与柏油桶
  for (const [bx, by] of [[-5.6, -6.6], [-2.2, -6.6], [1.2, -6.6]] as const) {
    npoly(ctx, [[bx - 1.4, by], [bx - 1.4, by - 3.6], [bx + 1.4, by - 3.6], [bx + 1.4, by]], m.woodMid, m.edge, 0.42);
    nseg(ctx, bx - 1.4, by - 1.2, bx + 1.4, by - 1.2, m.ironDark, 0.6);
    nseg(ctx, bx - 1.4, by - 2.6, bx + 1.4, by - 2.6, m.ironDark, 0.6);
  }

  // 三簇随风狂舞的熊熊烈焰 + 飞散火星
  drawNavalFlame(ctx, opts, 5.2, -6.4, 5.8, 10.6, m, 0.0);
  drawNavalFlame(ctx, opts, 9.2, -6.4, 6.8, 13.8, m, 1.8);
  drawNavalFlame(ctx, opts, 12.6, -6.6, 4.8, 10.2, m, 3.4);

  for (let i = 0; i < 4; i++) {
    const p = st.active ? (st.smoke * 1.6 + i * 0.25) % 1 : 0.35;
    const fx = 12.6 - i * 3.1 - (st.active ? p * (2.6 + st.sailWeight * 5.0) : 0);
    const fy = -13.4 - (i % 2) * 3.2 - (st.active ? p * 7.2 : 0);
    ctx.save();
    if (st.active) ctx.globalAlpha *= 1 - p;
    ncircle(ctx, fx, fy, 0.78, m.flameCore);
    ctx.restore();
  }

  ctx.restore();
}

/* =========================================================================
   E3-4. 盖伦帆船（nv_galleon · 西班牙黄金战舰）
   修长前伸黄金首像撞首 + 3/4 柚木甲板 + 细密三桅索具与曲面双层白帆 + 双层炮甲板与鎏金高尾楼
   ========================================================================= */
function paintNvGalleon(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  nwaterWake(ctx, 17.6, 5.5, pal, opts.selected, opts.target, 2.0, opts);

  ctx.save();
  ctx.scale(opts.facing, 1);
  nbowFoam(ctx, 16.0, -15.4, 1.6, m, opts);
  const st = applyNavalHull(ctx, opts, 'capital');
  const bulge = navalSailBulge(opts);

  // 三桅精细支索
  rig(ctx, -0.6, -32.4, -9.2, -25.2, m);
  rig(ctx, -0.6, -32.4, 7.8, -28.0, m);
  rig(ctx, 7.8, -28.0, 20.4, -14.2, m);
  rig(ctx, -9.2, -25.2, -16.0, -15.4, m);

  // 后斜桅三角帆
  nseg(ctx, -9.2, -11.4, -9.2, -25.4, m.woodDark, 1.25);
  npoly(ctx, [[-14.6, -18.0], [-5.4, -24.4], [-7.4 + (bulge - 1) * 1.4, -13.6]], m.sailMid, m.edge, 0.4);
  nseg(ctx, -14.6, -18.0, -5.4, -24.4, m.woodDark, 0.85);
  // 主桅与前桅双层曲面鼓风白帆
  nseg(ctx, -0.6, -8.8, -0.6, -32.8, m.woodDark, 1.6);
  nseg(ctx, -0.6, -8.8, -0.6, -32.8, m.woodLit, 0.8);
  drawBillowSquareSail(ctx, -0.6, -30.6, -22.2, 3.2, 3.5, m, bulge);
  drawBillowSquareSail(ctx, -0.6, -20.8, -10.8, 4.6, 4.8, m, bulge);

  nseg(ctx, 7.8, -8.4, 7.8, -28.2, m.woodDark, 1.45);
  nseg(ctx, 7.8, -8.4, 7.8, -28.2, m.woodLit, 0.72);
  drawBillowSquareSail(ctx, 7.8, -26.2, -19.2, 2.6, 2.9, m, bulge);
  drawBillowSquareSail(ctx, 7.8, -18.0, -10.2, 3.8, 4.0, m, bulge);

  // 盖伦标志性伸长船首斜桅 + 斜首方帆 + 黄金船首像
  nseg(ctx, 13.0, -8.2, 21.0, -14.6, m.woodDark, 1.15);
  drawBillowSquareSail(ctx, 17.0, -12.6, -7.8, 2.2, 2.0, m, bulge);
  ndrawFlag(ctx, -0.6, -33.2, 7.6, 2.6, pal, m.brassLit, -1, opts);

  // 3/4 倾斜柚木甲板面
  npoly(ctx, [[-16.2, -15.6], [-13.4, -17.0], [-6.6, -13.2], [13.4, -10.6], [16.2, -8.8], [12.0, -9.0], [-8.6, -11.6]], m.teakLit, m.edge, 0.42);

  // 盖伦修长前低后高船体 + 船首鎏金雕花撞首
  npoly(ctx, [
    [-16.2, -15.6], [-8.6, -11.6], [12.0, -9.0], [16.2, -8.8],
    [13.6, 1.4], [-13.6, 1.8],
  ], m.woodDark, m.edge, 0.66);
  npoly(ctx, [[-15.2, -12.6], [-8.2, -10.2], [13.2, -8.2], [12.6, -1.8], [-13.2, -1.2]], m.woodMid);
  npoly(ctx, [[15.0, -8.8], [17.8, -10.0], [17.0, -7.4], [14.4, -6.8]], m.brassLit, m.edge, 0.4);
  npoly(ctx, [[-16.0, -15.0], [-10.4, -12.4], [-10.4, -5.6], [-15.2, -5.8]], m.brassMid, m.edge, 0.46);
  for (const gy of [-12.2, -9.2]) {
    npoly(ctx, [[-15.0, gy], [-11.2, gy + 1.0], [-11.2, gy + 2.4], [-15.0, gy + 1.4]], m.amber);
  }
  for (const py of [-7.0, -4.0]) {
    npoly(ctx, [[-9.8, py - 0.8], [12.6, py - 0.5], [12.4, py + 0.8], [-10.0, py + 0.8]], m.brassLit);
    for (let px = -7.6; px <= 9.6; px += 3.4) {
      ctx.fillStyle = m.ironDark;
      ctx.fillRect(px, py - 0.55, 1.5, 1.15);
    }
  }
  npoly(ctx, [[-15.8, -14.0], [-8.6, -11.4], [12.2, -9.0], [12.2, -7.8], [-8.6, -10.2], [-15.6, -12.6]], pal.lit);
  drawBroadsideFlash(ctx, st.kick, [[-0.8, -7.0], [6.0, -7.0], [9.4, -4.0], [2.6, -4.0]]);

  ctx.restore();
}

/* =========================================================================
   E3-5. 龟船（nv_turtle_ship · 朝鲜李舜臣铁甲龟船）
   无帆重甲穹顶轮廓 + 拱形六角铁甲龟背与防登船铁锥 + 精雕 S 曲颈咆哮金龙头张口喷火 + 侧炮与双排桨！
   ========================================================================= */
function paintNvTurtleShip(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  nwaterWake(ctx, 16.8, 5.4, pal, opts.selected, opts.target, 2.0, opts);

  ctx.save();
  ctx.scale(opts.facing, 1);
  nbowFoam(ctx, 16.2, -14.8, 1.6, m, opts);
  const st = applyNavalHull(ctx, opts, 'ship');

  // 厚重暗橡木下船体 + 侧舷铜环火炮口
  npoly(ctx, [
    [-14.6, -5.4], [12.6, -5.4], [14.6, -3.2], [13.2, 1.8], [-13.2, 2.0],
  ], m.woodDark, m.edge, 0.66);
  npoly(ctx, [[-13.8, -4.8], [12.8, -4.8], [12.4, -1.2], [-13.2, -1.0]], m.woodMid);
  npoly(ctx, [[-12.6, -2.4], [11.6, -2.4], [11.4, -0.8], [-12.4, -0.8]], pal.mid);
  for (let px = -9.6; px <= 9.2; px += 3.6) {
    ncircle(ctx, px, -3.2, 0.85, m.ironDark, m.brassLit, 0.36);
  }

  // 标志性「拱形弧面六角铁甲龟背盖板」
  ctx.beginPath();
  ctx.moveTo(-13.8, -5.2);
  ctx.quadraticCurveTo(-11.2, -13.6, 0.0, -14.6);
  ctx.quadraticCurveTo(10.8, -13.6, 13.4, -5.2);
  ctx.closePath();
  ctx.fillStyle = m.ironMid;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.65;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(-13.2, -5.4);
  ctx.quadraticCurveTo(-10.4, -13.2, 0.0, -14.2);
  ctx.quadraticCurveTo(5.6, -13.8, 6.4, -9.0);
  ctx.lineTo(-12.6, -5.4);
  ctx.closePath();
  ctx.fillStyle = m.ironLit;
  ctx.fill();

  nseg(ctx, -11.8, -8.8, 12.2, -8.6, m.ironDark, 0.62);
  nseg(ctx, -9.2, -11.6, 9.4, -11.4, m.ironDark, 0.55);
  for (const rx of [-8.2, -4.0, 0.2, 4.4, 8.4]) {
    nseg(ctx, rx, -13.8, rx + 0.5, -5.2, m.ironDark, 0.52);
  }
  for (const [sx, sy] of [
    [-9.4, -10.8], [-5.6, -13.2], [-1.4, -14.2], [2.8, -14.0], [7.0, -12.4],
    [-7.2, -9.0], [-2.4, -9.4], [2.4, -9.4], [7.4, -8.8],
  ] as const) {
    npoly(ctx, [[sx - 0.72, sy], [sx, sy - 2.3], [sx + 0.72, sy]], m.steelLit, m.edge, 0.34);
  }

  // 精雕 S 曲颈「朝鲜咆哮金龙头」+ 动态摇曳龙口硫磺焰
  ctx.beginPath();
  ctx.moveTo(10.6, -5.6);
  ctx.quadraticCurveTo(12.2, -9.8, 14.4, -11.2);
  ctx.lineTo(15.6, -9.2);
  ctx.quadraticCurveTo(13.8, -7.2, 13.0, -4.6);
  ctx.closePath();
  ctx.fillStyle = m.brassMid;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.52;
  ctx.stroke();

  npoly(ctx, [
    [13.4, -11.4], [16.8, -12.2], [19.4, -10.8], [18.8, -9.2], [15.4, -9.2], [13.6, -9.6],
  ], m.brassLit, m.edge, 0.5);
  npoly(ctx, [[14.6, -8.4], [18.6, -7.6], [17.4, -6.2], [14.0, -7.2]], m.brassMid, m.edge, 0.45);
  ctx.beginPath();
  ctx.moveTo(14.0, -11.4);
  ctx.quadraticCurveTo(12.2, -13.8, 10.6, -14.4);
  ctx.strokeStyle = m.brassLit;
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(15.2, -11.6);
  ctx.quadraticCurveTo(13.8, -14.2, 12.6, -15.0);
  ctx.strokeStyle = m.brassMid;
  ctx.lineWidth = 0.9;
  ctx.stroke();

  const fl = st.active ? Math.sin(st.phase * 5.8) : 0;
  const fLen = 1 + fl * 0.16 + st.kick * 0.35;
  ncircle(ctx, 16.0, -10.8, 0.65, m.flameCore, m.edge, 0.3);
  npoly(ctx, [[16.4, -9.2], [16.4 + 5.8 * fLen, -9.6 - fl * 0.6], [16.4 + 4.2 * fLen, -8.4], [16.4 + 6.2 * fLen, -7.4 + fl * 0.5], [16.6, -7.6]], m.flameOuter);
  npoly(ctx, [[16.6, -9.0], [16.6 + 3.8 * fLen, -8.8 - fl * 0.3], [16.6 + 3.2 * fLen, -8.0], [16.6, -8.0]], m.flameMid);
  ncircle(ctx, 17.8, -8.5, 0.65 + fl * 0.14, m.flameCore);

  // 船尾短战旗
  nseg(ctx, -13.2, -7.0, -14.6, -18.2, m.woodDark, 1.1);
  ndrawFlag(ctx, -14.6, -18.2, 6.2, 3.2, pal, m.brassLit, -1, opts);

  // 6 支同步齐划木桨 + 浪花
  drawNavalOars(ctx, opts, [-9.4, -5.8, -2.2, 1.4, 5.0, 8.6], -0.6, -2.4, 4.4, m.woodDark, m.foam, 0.95);

  ctx.restore();
}

/* =========================================================================
   E3-6. 风帆巡航舰（nv_sailing_frigate · 高速单层炮甲板风帆巡航舰）
   修长低矮黑漆船体 + 3/4 柚木甲板 + 单条纳尔逊纯白炮甲板带 + 三桅三层曲面轻快白帆与细密支索！
   ========================================================================= */
function paintNvSailingFrigate(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getNavalMat(opts.dim);
  nwaterWake(ctx, 17.4, 5.2, pal, opts.selected, opts.target, 2.0, opts);

  ctx.save();
  ctx.scale(opts.facing, 1);
  nbowFoam(ctx, 16.6, -15.0, 1.5, m, opts);
  const st = applyNavalHull(ctx, opts, 'ship');
  const bulge = navalSailBulge(opts);
  nseg(ctx, -12.0, 3.0, -18.8 - st.sailWeight * 4.2, 4.2, m.foamSoft, 1.05);

  // 三桅精细支索
  rig(ctx, -1.4, -32.2, -9.4, -24.8, m);
  rig(ctx, -1.4, -32.2, 6.8, -27.8, m);
  rig(ctx, 6.8, -27.8, 21.4, -12.8, m);
  rig(ctx, -9.4, -24.8, -15.0, -8.2, m);

  // 三根微后倾修长桅杆 + 三层曲面帆装
  const drawFastMast = (mx: number, topY: number, w1: number, w2: number, w3: number) => {
    nseg(ctx, mx, -6.6, mx - 1.2, topY, m.woodDark, 1.25);
    nseg(ctx, mx, -6.6, mx - 1.2, topY, m.woodLit, 0.6);
    const yBot = -9.4;
    const span = yBot - topY;
    drawBillowSquareSail(ctx, mx + 0.1, yBot - span * 0.44, yBot, w1, w1 + 0.3, m, bulge);
    drawBillowSquareSail(ctx, mx - 0.35, yBot - span * 0.76, yBot - span * 0.48, w2, w2 + 0.25, m, bulge);
    drawBillowSquareSail(ctx, mx - 0.8, topY + 1.4, yBot - span * 0.80, w3, w3 + 0.2, m, bulge);
  };
  drawFastMast(-8.4, -25.0, 3.0, 2.3, 1.6);
  drawFastMast(-0.2, -32.4, 4.2, 3.2, 2.1);
  drawFastMast(7.8, -28.0, 3.5, 2.6, 1.8);

  // 锐利长斜首桅 + 双层弧面三角前帆（Jibs）
  nseg(ctx, 12.6, -6.4, 21.6, -12.8, m.woodDark, 1.05);
  npoly(ctx, [[7.6, -24.2], [20.4, -12.6], [12.4 + (bulge - 1) * 1.4, -10.8]], m.sailLit, m.edge, 0.36);
  npoly(ctx, [[8.2, -19.2], [16.8, -11.0], [11.2 + (bulge - 1) * 1.1, -9.8]], m.sailMid, m.edge, 0.34);

  // 主桅细长飘带 + 尾斜桁海军旗
  ndrawFlag(ctx, -1.4, -32.6, 7.0, 2.1, pal, m.edge, -1, opts);
  nseg(ctx, -13.6, -7.8, -17.4, -13.8, m.woodLit, 0.82);
  ndrawFlag(ctx, -17.0, -13.6, 5.2, 2.5, pal, m.edge, -1, opts);

  // 3/4 倾斜柚木甲板面
  npoly(ctx, [[-15.0, -8.2], [-12.2, -9.6], [13.8, -8.4], [16.2, -6.0], [12.8, -6.8], [-10.4, -6.6]], m.teakLit, m.edge, 0.4);

  // 修长低矮黑漆船身
  npoly(ctx, [
    [-15.0, -8.2], [-10.4, -6.6], [12.8, -6.8], [16.2, -6.0],
    [14.0, 1.4], [-13.6, 1.8],
  ], m.ironDark, m.edge, 0.65);
  npoly(ctx, [[-13.4, -5.0], [13.8, -5.2], [13.6, -2.8], [-13.4, -2.6]], m.whiteTop);
  for (let px = -11.0; px <= 11.4; px += 3.2) {
    ctx.fillStyle = m.ironDark;
    ctx.fillRect(px, -4.6, 1.45, 1.25);
  }
  npoly(ctx, [[-14.6, -7.6], [14.8, -6.8], [14.6, -5.5], [-14.4, -6.2]], pal.mid);
  npoly(ctx, [[-13.4, 0.4], [14.2, 0.0], [14.0, 1.4], [-13.4, 1.8]], m.hullRed);
  drawBroadsideFlash(ctx, st.kick, [[-1.4, -4.0], [5.0, -4.0], [11.4, -4.0]]);

  ctx.restore();
}

export const NAVAL_E23_UNIT_SPECS: Record<string, Era1UnitSpec> = {
  nv_dromon: { paint: paintNvDromon, waterUnit: true, ringRx: 15.0, ringRy: 5.0, barY: 8.6, hitTop: 28 },
  nv_galley: { paint: paintNvGalley, waterUnit: true, ringRx: 14.8, ringRy: 5.0, barY: 8.6, hitTop: 27 },
  'nv-dock': { paint: paintNvDock, ringRx: 13.8, ringRy: 5.8, barY: 6.4, hitTop: 26 },
  nv_carrack: { paint: paintNvCarrack, waterUnit: true, ringRx: 15.6, ringRy: 5.2, barY: 9.2, hitTop: 34 },
  nv_treasure_ship: { paint: paintNvTreasureShip, waterUnit: true, ringRx: 17.0, ringRy: 5.6, barY: 9.8, hitTop: 35 },
  nv_fireship: { paint: paintNvFireship, waterUnit: true, ringRx: 14.0, ringRy: 4.8, barY: 8.2, hitTop: 29 },
  nv_galleon: { paint: paintNvGalleon, waterUnit: true, ringRx: 16.4, ringRy: 5.4, barY: 9.6, hitTop: 35 },
  nv_turtle_ship: { paint: paintNvTurtleShip, waterUnit: true, ringRx: 15.6, ringRy: 5.2, barY: 8.8, hitTop: 21 },
  nv_sailing_frigate: { paint: paintNvSailingFrigate, waterUnit: true, ringRx: 16.2, ringRy: 5.2, barY: 9.2, hitTop: 34 },
};
