/**
 * 空军扩展（`air`）第一批斜俯视 3D 微缩美术（时代 4 一战航空 + 时代 5 二战活塞机群 · 共 9 个单位）。
 *
 * - 时代 4（3）：`af_balloon`（侦察气球）、`af_scout`（侦察机）、`af_biplane`（双翼战斗机）
 * - 时代 5（6）：`af_fighter`（活塞战斗机）、`af_dive_bomber`（俯冲轰炸机）、`af_sturmovik`（强击机）、
 *   `af_heavy_bomber`（重型轰炸机）、`af_transport`（运输机）、`af_naval_plane`（舰载机）
 *
 * 全部固定翼飞机经统一真 3D 投影引擎 `createAirCam()` 镜像生成左右主翼、水平尾翼、发舱、
 * 支柱、外挂与折角翼标，并通过 `airFlight()` 驱动真 3D 滚转、俯冲拉起、螺旋桨旋转与开火火光。
 */

import type { Era1UnitSpec } from './angled-units-era1.ts';
import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';
import {
  acircle,
  airGroundShadow,
  apoly,
  aseg,
  createAirCam,
  getAirMat,
  type FuselageStation,
  type Vec3,
} from './angled-units-air-parts.ts';
import { airCamOpts, airFlight, drawAirMuzzleFlash, drawAirWingRibbons } from './combat-air.ts';

/* ===========================================================================
 * 1. E4 侦察气球（af_balloon）：一战卡阔式系留侦察气球（饱满亚麻气囊 + 三尾气囊 + 悬吊观测篮与系留索）
 * ======================================================================== */
function paintBalloon(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getAirMat(opts.dim);
  const fl = airFlight(opts, 'balloon');
  airGroundShadow(ctx, 13.5, 9.0, opts.airborne, m, true);
  ctx.save();
  ctx.scale(opts.facing, 1);

  const bobY = fl.dCy;
  const tilt = (fl.dPitchDeg * Math.PI) / 180;
  const gx = fl.active ? Math.sin(fl.gondolaSway) * 5.2 : 0;
  const gy = bobY + (fl.active ? (1 - Math.cos(fl.gondolaSway)) * 2.2 : 0);

  // 系留钢索斜拉向下方地格锚点（底端锚定地面，顶端随吊篮摆动）
  if (opts.airborne) {
    aseg(ctx, -2.0 + gx, -5.6 + gy, -4.6, 10.2, m.edgeSoft, 0.72);
    acircle(ctx, -4.6, 10.2, 1.0, m.darkSteel);
  }

  // 悬吊柳编观测吊篮 + 观测员与黄铜望远镜（带滞后单摆摆动）
  aseg(ctx, -4.6, -12.8 + bobY, -3.2 + gx, -5.2 + gy, m.edgeSoft, 0.45);
  aseg(ctx, -0.4, -12.0 + bobY, -1.8 + gx, -5.2 + gy, m.edgeSoft, 0.45);
  aseg(ctx, 3.8, -12.6 + bobY, 0.6 + gx, -5.2 + gy, m.edgeSoft, 0.45);
  ctx.save();
  if (fl.active) {
    ctx.translate(gx, gy);
    ctx.rotate(fl.gondolaSway * 0.45);
  }
  acircle(ctx, -1.4, -6.4, 1.35, m.woodDark, m.edge, 0.36);
  aseg(ctx, -0.6, -6.4, 2.2, -5.6, m.brassLit, 0.9);
  apoly(ctx, [[-3.8, -5.4], [1.2, -5.4], [0.8, -2.4], [-3.4, -2.4]], m.woodLit, m.edge, 0.5);
  apoly(ctx, [[-1.0, -5.4], [1.2, -5.4], [0.8, -2.4], [-1.0, -2.4]], m.woodMid);
  aseg(ctx, -3.6, -3.9, 1.0, -3.9, m.woodDark, 0.45);
  ctx.restore();

  // 气囊与三叶尾气囊整体随风浮沉微倾
  ctx.save();
  if (fl.active) {
    ctx.translate(0.4, -18.8 + bobY);
    ctx.rotate(tilt);
    ctx.translate(-0.4, 18.8);
  }

  // 后部上/下对称充气稳定尾气囊（一战 Caquot 气球三叶鼓尾）
  ctx.fillStyle = m.canvasShade;
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.54;
  ctx.beginPath();
  ctx.ellipse(-10.8, -22.6, 4.6, 2.3, -0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(-9.8, -13.8, 4.6, 2.3, 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // 主体饱满流线型淡米色亚麻气囊（与整体航空一致的微右上航向）
  ctx.save();
  ctx.translate(0.4, -18.8);
  ctx.rotate(-0.14);
  ctx.beginPath();
  ctx.ellipse(0, 0, 14.4, 7.6, 0, 0, Math.PI * 2);
  ctx.fillStyle = m.canvasMid;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.beginPath();
  ctx.ellipse(-1.4, -3.0, 13.8, 5.2, 0, 0, Math.PI * 2);
  ctx.fillStyle = m.canvasLit;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(1.2, 5.4, 14.0, 3.6, 0, 0, Math.PI * 2);
  ctx.fillStyle = m.canvasShade;
  ctx.fill();
  ctx.strokeStyle = m.edgeSoft;
  ctx.lineWidth = 0.42;
  for (const sx of [-6.0, 0.0, 6.0]) {
    ctx.beginPath();
    ctx.ellipse(sx, 0, 2.2, 7.8, 0, -Math.PI * 0.5, Math.PI * 0.5);
    ctx.stroke();
  }
  apoly(ctx, [[-1.6, -8.2], [3.6, -8.2], [2.4, 8.2], [-2.8, 8.2]], pal.mid);
  apoly(ctx, [[-1.6, -8.2], [1.2, -8.2], [0.0, 8.2], [-2.8, 8.2]], pal.lit);
  ctx.restore();
  ctx.beginPath();
  ctx.ellipse(0, 0, 14.4, 7.6, 0, 0, Math.PI * 2);
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.64;
  ctx.stroke();
  ctx.restore();

  // 近侧稳定尾气囊 + 阵营旗标
  ctx.fillStyle = m.canvasLit;
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.52;
  ctx.beginPath();
  ctx.ellipse(-11.4, -17.6, 4.9, 2.3, -0.06, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  apoly(ctx, [[-14.8, -18.6], [-11.8, -18.4], [-12.0, -16.6], [-15.0, -16.8]], pal.lit, m.edge, 0.36);

  ctx.restore();
  ctx.restore();
}

/* ===========================================================================
 * 2. E4 侦察机（af_scout）：一战高单翼伞翼长距侦察机（超长对称亚麻伞翼 + 纤细木机身 + 后座相机观测员）
 * ======================================================================== */
function paintScoutPlane(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getAirMat(opts.dim);
  const fl = airFlight(opts, 'scout');
  const cam = createAirCam(airCamOpts({ cy: -14.0, yawDeg: 18, elevDeg: 34, rollDeg: 7 }, fl));
  const halfWing2D: ReadonlyArray<readonly [number, number]> = [
    [-1.4, 0], [4.2, 0], [4.0, 15.2], [-1.2, 15.2],
  ];

  ctx.save();
  ctx.scale(opts.facing, 1);
  cam.shadow(ctx, halfWing2D, -12.8, 11.6, 1.3, opts.airborne, m, 5.2);
  drawAirWingRibbons(ctx, cam, [[-1.2, -15.2, 5.1], [-1.2, 15.2, 5.1]], fl, opts.dim, 7.5);

  // 对称一战双轮钢丝起落架（先画远轮、再画横轴、后画近轮，清晰露出机身下方）
  for (const s of [-1, 1] as const) {
    cam.seg(ctx, [3.0, s * 1.1, -1.2], [5.0, s * 2.5, -5.8], m.woodDark, 0.68);
    cam.seg(ctx, [6.8, s * 1.0, -1.2], [5.0, s * 2.5, -5.8], m.woodDark, 0.68);
  }
  cam.seg(ctx, [5.0, -2.5, -5.8], [5.0, 2.5, -5.8], m.woodDark, 0.64);
  cam.dot(ctx, [5.0, -2.5, -5.8], 1.25, m.darkSteel, m.edge, 0.4);
  cam.dot(ctx, [5.0, 2.5, -5.8], 1.35, m.darkSteel, m.edge, 0.4);

  // 远侧水平尾翼（严格平行于主翼！）
  const hTail: ReadonlyArray<Vec3> = [
    [-13.0, 0.4, 0.3], [-9.4, 0.7, 0.3], [-10.0, 5.4, 0.3], [-12.6, 5.0, 0.3],
  ];
  cam.symPoly(ctx, hTail, -1, m.canvasMid, m.edge, 0.46);

  // 纤细暖木双座骨架机身
  const fuse: ReadonlyArray<FuselageStation> = [
    { x: -12.8, w: 0.45, zt: 0.9, zb: -0.5 },
    { x: -5.5, w: 1.1, zt: 1.4, zb: -1.1 },
    { x: 4.5, w: 1.45, zt: 1.6, zb: -1.4 },
    { x: 10.0, w: 1.35, zt: 1.4, zb: -1.3 },
    { x: 11.8, w: 0.65, zt: 0.8, zb: -0.7 },
  ];
  cam.fuselage(ctx, fuse, m.woodLit, m.woodMid, m.woodDark, m.edge, 0.56);

  // 近侧水平尾翼 + 阵营色竖尾舵
  cam.symPoly(ctx, hTail, 1, m.canvasLit, m.edge, 0.48);
  cam.poly(ctx, [
    [-12.8, 0, 0.6], [-13.4, 0, 5.2], [-10.6, 0, 4.6], [-9.4, 0, 0.7],
  ], pal.lit, m.edge, 0.48);

  // 敞开双座舱（前飞行员 + 后观测员铜制侦察照相机）
  cam.dot(ctx, [1.8, 0, 1.8], 1.2, m.woodDark, m.edge, 0.36);
  cam.dot(ctx, [-2.6, 0, 1.7], 1.2, m.woodDark, m.edge, 0.36);
  cam.poly(ctx, [
    [-3.6, 0.9, 1.3], [-1.4, 0.9, 1.3], [-1.4, 2.2, 0.4], [-3.6, 2.2, 0.4],
  ], m.brassLit, m.edge, 0.36);

  // 对称伞翼撑杆（垂直托起高单翼）
  for (const s of [-1, 1] as const) {
    cam.seg(ctx, [-0.6, s * 1.1, 1.4], [-0.6, s * 2.2, 4.7], m.woodDark, 0.68);
    cam.seg(ctx, [3.6, s * 1.2, 1.5], [3.6, s * 2.2, 4.7], m.woodDark, 0.68);
  }

  // 标志性超长高展弦比单层亚麻伞翼（左右完全对称！）
  const wingHalf: ReadonlyArray<Vec3> = [
    [-1.4, 0, 4.8],
    [4.2, 0, 4.8],
    [4.0, 15.2, 5.1],
    [-1.2, 15.2, 5.1],
  ];
  cam.symPoly(ctx, wingHalf, -1, m.canvasMid, m.edge, 0.58);
  cam.symPoly(ctx, wingHalf, 1, m.canvasLit, m.edge, 0.6);
  // 对称细木翼肋
  for (const ry of [-12.2, -8.2, -4.2, 0, 4.2, 8.2, 12.2]) {
    const zRib = 4.8 + (Math.abs(ry) / 15.2) * 0.3;
    cam.seg(ctx, [-1.3, ry, zRib], [4.1, ry, zRib], m.edgeSoft, 0.34);
  }
  // 左右严格对称的 3D 翼面折角翼标
  cam.wingMark(ctx, 1.4, 10.6, 5.0, 2.3, pal, m, -1);
  cam.wingMark(ctx, 1.4, 10.6, 5.0, 2.3, pal, m, 1);

  // 3D 机鼻旋转螺旋桨 + 轻机枪开火火光
  cam.propDisc(ctx, 12.1, 0, 0.05, 3.8, m, m.brassLit);
  drawAirMuzzleFlash(ctx, cam, [10.8, 0.4, 1.6], fl, 2.5);
  ctx.restore();
}

/* ===========================================================================
 * 3. E4 双翼战斗机（af_biplane）：一战紧凑双翼格斗机（上下严格对称双层翼 + 对称支柱张线 + 阵营机鼻与高垂尾）
 * ======================================================================== */
function paintBiplane(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getAirMat(opts.dim);
  const fl = airFlight(opts, 'prop');
  const cam = createAirCam(airCamOpts({ cy: -13.6, yawDeg: 18, elevDeg: 34, rollDeg: 7 }, fl));
  const halfWing2D: ReadonlyArray<readonly [number, number]> = [
    [-1.6, 0], [4.2, 0], [4.0, 13.4], [-1.4, 13.4],
  ];

  ctx.save();
  ctx.scale(opts.facing, 1);
  cam.shadow(ctx, halfWing2D, -12.2, 11.0, 1.5, opts.airborne, m, 5.0);
  drawAirWingRibbons(ctx, cam, [[-1.2, -13.4, 4.6], [-1.2, 13.4, 4.6]], fl, opts.dim, 8.2);

  // ① 下层远翼
  const lowWing: ReadonlyArray<Vec3> = [
    [-2.4, 1.2, -1.2], [3.0, 1.3, -1.2], [2.8, 12.2, -0.7], [-2.2, 12.2, -0.7],
  ];
  cam.symPoly(ctx, lowWing, -1, m.canvasShade, m.edge, 0.54);

  // 远翼翼间双木支柱 + X 张线
  for (const sx of [-1.2, 2.0]) {
    cam.seg(ctx, [sx, -7.8, -0.9], [sx + 0.9, -7.8, 4.5], m.woodDark, 0.78);
  }
  cam.seg(ctx, [0.4, -2.0, -1.1], [1.2, -7.8, 4.5], m.edgeSoft, 0.32);
  cam.seg(ctx, [0.4, -7.8, -0.9], [1.2, -2.0, 4.3], m.edgeSoft, 0.32);

  // 远侧水平尾翼
  const hTail: ReadonlyArray<Vec3> = [
    [-12.4, 0.4, 0.3], [-8.8, 0.8, 0.3], [-9.4, 5.2, 0.3], [-12.0, 4.8, 0.3],
  ];
  cam.symPoly(ctx, hTail, -1, m.canvasMid, m.edge, 0.46);

  // ② 短小紧凑的狗斗木布机身 + 阵营整流机鼻罩
  const fuse: ReadonlyArray<FuselageStation> = [
    { x: -12.2, w: 0.5, zt: 1.0, zb: -0.6 },
    { x: -5.0, w: 1.3, zt: 1.6, zb: -1.3 },
    { x: 4.4, w: 1.75, zt: 1.9, zb: -1.7 },
    { x: 9.8, w: 1.65, zt: 1.7, zb: -1.6 },
    { x: 11.0, w: 0.9, zt: 1.0, zb: -0.9 },
  ];
  cam.fuselage(ctx, fuse, m.canvasLit, m.canvasMid, m.canvasShade, m.edge, 0.58);
  cam.fuselageBand(ctx, fuse, 5.2, 11.0, pal.lit, pal.mid, m.edge, 0.44);

  // 近侧水平尾翼 + 阵营色高垂尾
  cam.symPoly(ctx, hTail, 1, m.canvasLit, m.edge, 0.48);
  cam.poly(ctx, [
    [-12.2, 0, 0.7], [-12.8, 0, 5.8], [-9.8, 0, 5.2], [-8.8, 0, 0.8],
  ], pal.lit, m.edge, 0.52);

  // 机鼻双同步机枪 + 敞开座舱
  cam.seg(ctx, [3.2, -0.55, 2.0], [8.8, -0.55, 1.9], m.darkSteel, 0.75);
  cam.seg(ctx, [3.2, 0.55, 2.0], [8.8, 0.55, 1.9], m.darkSteel, 0.75);
  cam.dot(ctx, [-1.2, 0, 1.85], 1.35, m.woodDark, m.edge, 0.38);

  // ③ 下层近翼 + 近侧翼间木支柱与 X 张线
  cam.symPoly(ctx, lowWing, 1, m.canvasMid, m.edge, 0.56);
  for (const sx of [-1.2, 2.0]) {
    cam.seg(ctx, [sx, 7.8, -0.9], [sx + 0.9, 7.8, 4.5], m.woodDark, 0.85);
  }
  cam.seg(ctx, [0.4, 2.0, -1.1], [1.2, 7.8, 4.5], m.edgeSoft, 0.35);
  cam.seg(ctx, [0.4, 7.8, -0.9], [1.2, 2.0, 4.3], m.edgeSoft, 0.35);

  // ④ 上层宽幅主翼（相对下翼微前错 +0.9，左右完全对称！）
  const upWing: ReadonlyArray<Vec3> = [
    [-1.4, 0, 4.3], [4.3, 0, 4.3], [4.1, 13.4, 4.6], [-1.2, 13.4, 4.6],
  ];
  cam.symPoly(ctx, upWing, -1, m.canvasMid, m.edge, 0.6);
  cam.symPoly(ctx, upWing, 1, m.canvasLit, m.edge, 0.62);
  // 上翼中段阵营色带 + 左右对称折角翼标
  cam.poly(ctx, [[-1.4, -2.2, 4.34], [4.3, -2.2, 4.34], [4.3, 2.2, 4.34], [-1.4, 2.2, 4.34]], pal.lit);
  cam.wingMark(ctx, 1.5, 9.0, 4.5, 2.2, pal, m, -1);
  cam.wingMark(ctx, 1.5, 9.0, 4.5, 2.2, pal, m, 1);

  // 3D 旋转螺旋桨 + 机鼻双同步机枪火光
  cam.propDisc(ctx, 11.4, 0, 0.05, 4.3, m, pal.lit);
  drawAirMuzzleFlash(ctx, cam, [9.3, -0.55, 1.9], fl, 2.6);
  drawAirMuzzleFlash(ctx, cam, [9.3, 0.55, 1.9], fl, 2.8);
  ctx.restore();
}

/* ===========================================================================
 * 4. E5 活塞战斗机（af_fighter）：二战拉丝银铝野马/喷火高速制空战斗机（气泡座舱 + 梯形对称单翼）
 * ======================================================================== */
function paintPistonFighter(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getAirMat(opts.dim);
  const fl = airFlight(opts, 'prop');
  const cam = createAirCam(airCamOpts({ cy: -14.0, yawDeg: 18, elevDeg: 34, rollDeg: 7 }, fl));
  const wingHalf: ReadonlyArray<Vec3> = [
    [-2.4, 1.4, -0.7], [4.8, 1.5, -0.7], [3.2, 13.8, 0.3], [-1.2, 13.8, 0.3],
  ];
  const wingTip: ReadonlyArray<Vec3> = [
    [-1.4, 11.6, 0.12], [3.5, 11.6, 0.12], [3.2, 13.8, 0.3], [-1.2, 13.8, 0.3],
  ];
  const halfWing2D: ReadonlyArray<readonly [number, number]> = wingHalf.map(([x, y]) => [x, y]);

  ctx.save();
  ctx.scale(opts.facing, 1);
  cam.shadow(ctx, halfWing2D, -14.0, 13.8, 1.6, opts.airborne, m, 5.4);
  drawAirWingRibbons(ctx, cam, [[-1.2, -13.8, 0.3], [-1.2, 13.8, 0.3]], fl, opts.dim, 9.5);

  // 远侧机翼机枪口（从翼前缘探出）+ 远侧银铝梯形主翼 + 阵营翼尖 + 翼面折角标
  for (const gy of [6.4, 7.6]) {
    cam.seg(ctx, [3.6, -gy, -0.25], [5.8, -gy, -0.25], m.darkSteel, 0.65);
  }
  drawAirMuzzleFlash(ctx, cam, [6.2, -7.0, -0.25], fl, 2.7);
  cam.symPoly(ctx, wingHalf, -1, m.aluMid, m.edge, 0.56);
  cam.symPoly(ctx, wingTip, -1, pal.mid);
  cam.wingMark(ctx, 1.1, 8.2, -0.15, 2.2, pal, m, -1);

  // 远侧水平尾翼
  const hTail: ReadonlyArray<Vec3> = [
    [-14.0, 0.4, 0.5], [-10.2, 0.7, 0.5], [-11.0, 5.6, 0.6], [-13.4, 5.4, 0.6],
  ];
  cam.symPoly(ctx, hTail, -1, m.aluMid, m.edge, 0.48);

  // 极度修长尖锐的拉丝银铝 P-51 机身
  const fuse: ReadonlyArray<FuselageStation> = [
    { x: -14.2, w: 0.45, zt: 1.1, zb: -0.6 },
    { x: -7.5, w: 1.15, zt: 1.5, zb: -1.1 },
    { x: -0.5, w: 1.65, zt: 1.9, zb: -1.7 },
    { x: 6.5, w: 1.6, zt: 1.9, zb: -1.6 },
    { x: 11.8, w: 1.15, zt: 1.25, zb: -1.15 },
    { x: 13.8, w: 0.35, zt: 0.45, zb: -0.45 },
  ];
  // 机腹 P-51 散热器凸包
  cam.poly(ctx, [[-4.0, 0.4, -1.4], [1.0, 0.4, -1.5], [0.6, 0.8, -2.7], [-3.4, 0.8, -2.5]], m.aluShade, m.edge, 0.42);
  cam.fuselage(ctx, fuse, m.aluLit, m.aluMid, m.aluShade, m.edge, 0.62);
  cam.fuselageBand(ctx, fuse, -7.8, -4.8, pal.lit, pal.mid);
  cam.fuselageBand(ctx, fuse, 9.4, 13.8, pal.lit, pal.mid, m.edge, 0.45);

  // 近侧水平尾翼 + 流线高垂尾
  cam.symPoly(ctx, hTail, 1, m.aluLit, m.edge, 0.5);
  cam.poly(ctx, [
    [-14.0, 0, 0.8], [-14.4, 0, 6.4], [-11.4, 0, 5.8], [-9.8, 0, 1.0],
  ], m.aluLit, m.edge, 0.52);
  cam.poly(ctx, [
    [-14.2, 0, 4.6], [-14.4, 0, 6.4], [-11.4, 0, 5.8], [-11.0, 0, 4.2],
  ], pal.lit);

  // 经典全视野水滴形气泡座舱盖
  cam.canopy(ctx, -4.0, 2.8, 1.15, 1.7, 4.0, m);

  // 近侧机翼机枪口（从翼前缘探出）+ 近侧银铝梯形主翼（严格与远翼镜像对称！）
  for (const gy of [6.4, 7.6]) {
    cam.seg(ctx, [3.6, gy, -0.25], [5.8, gy, -0.25], m.darkSteel, 0.72);
  }
  cam.symPoly(ctx, wingHalf, 1, m.aluLit, m.edge, 0.6);
  cam.symPoly(ctx, wingTip, 1, pal.lit);
  cam.wingMark(ctx, 1.1, 8.2, -0.15, 2.35, pal, m, 1);
  drawAirMuzzleFlash(ctx, cam, [6.2, 7.0, -0.25], fl, 3.0);

  // 3D 大直径高速旋转桨盘 + 尖桨帽
  cam.propDisc(ctx, 14.2, 0, 0, 4.7, m, pal.lit);
  ctx.restore();
}

/* ===========================================================================
 * 5. E5 俯冲轰炸机（af_dive_bomber）：斯图卡 Ju 87（克制真实倒鸥折翼 + 俯冲减速板 + 固定裤脚起落架 + 机腹重炸弹）
 * ======================================================================== */
function paintDiveBomber(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getAirMat(opts.dim);
  const fl = airFlight(opts, 'dive');
  // 战斗进入期真实压鼻 3D 俯冲，投弹后昂首拉起！
  const cam = createAirCam(airCamOpts({ cy: -14.2, yawDeg: 18, elevDeg: 35, rollDeg: 6, pitchDeg: -5 }, fl));

  // 一体化流畅梯形翼（无翼中段黑线断口，彻底消除折断错觉！）
  const wingHalf: ReadonlyArray<Vec3> = [
    [-2.4, 1.5, -0.8], [4.6, 1.6, -0.8], [2.6, 14.4, -0.15], [-1.5, 14.4, -0.15],
  ];
  const halfWing2D: ReadonlyArray<readonly [number, number]> = wingHalf.map(([x, y]) => [x, y]);

  ctx.save();
  ctx.scale(opts.facing, 1);
  cam.shadow(ctx, halfWing2D, -13.8, 13.0, 1.6, opts.airborne, m, 5.6);
  drawAirWingRibbons(ctx, cam, [[-1.5, -14.4, -0.15], [-1.5, 14.4, -0.15]], fl, opts.dim, 10.2);

  // 远侧固定裤脚起落架（画于翼下）+ 远侧一体主翼
  cam.poly(ctx, [
    [1.6, -4.8, -1.0], [3.8, -4.8, -1.0], [4.4, -4.8, -5.0], [1.2, -4.8, -5.0],
  ], m.oliveDark, m.edge, 0.46);
  cam.symPoly(ctx, wingHalf, -1, m.oliveMid, m.edge, 0.56);
  cam.wingMark(ctx, 1.1, 9.2, -0.42, 2.2, pal, m, -1);

  // 远侧水平尾翼
  const hTail: ReadonlyArray<Vec3> = [
    [-13.8, 0.4, 0.6], [-10.0, 0.7, 0.6], [-10.4, 5.8, 0.6], [-13.4, 5.8, 0.6],
  ];
  cam.symPoly(ctx, hTail, -1, m.oliveMid, m.edge, 0.48);

  // 核心反舰武器：机腹大型黑黄重型反舰炸弹（投弹释放瞬间脱离机腹叉架！）
  cam.seg(ctx, [0.4, 0, -1.8], [0.4, 0, -3.2], m.darkSteel, 0.72);
  cam.seg(ctx, [3.6, 0, -1.8], [3.6, 0, -3.2], m.darkSteel, 0.72);
  if (fl.ordnanceDrop < 0.35) {
    cam.poly(ctx, [
      [-2.4, 0, -3.0], [5.4, 0, -3.0], [7.4, 0, -4.0], [5.4, 0.6, -5.0], [-2.4, 0.6, -4.8],
    ], m.darkSteel, m.edge, 0.48);
    cam.poly(ctx, [[4.4, 0, -3.1], [7.4, 0, -4.0], [4.4, 0.5, -4.9]], m.amber);
    cam.poly(ctx, [[-3.6, 0, -2.8], [-1.8, 0, -3.2], [-1.8, 0.5, -4.7], [-3.6, 0.5, -5.1]], pal.lit, m.edge, 0.36);
  }

  // 粗壮棱角斯图卡机身 + 明黄机头下巴涂装
  const fuse: ReadonlyArray<FuselageStation> = [
    { x: -13.8, w: 0.5, zt: 1.2, zb: -0.6 },
    { x: -6.8, w: 1.2, zt: 1.6, zb: -1.2 },
    { x: 3.6, w: 1.75, zt: 2.0, zb: -1.9 },
    { x: 10.6, w: 1.55, zt: 1.8, zb: -2.0 },
    { x: 12.8, w: 0.7, zt: 0.9, zb: -1.1 },
  ];
  cam.fuselage(ctx, fuse, m.oliveLit, m.oliveMid, m.oliveDark, m.edge, 0.6);
  cam.fuselageBand(ctx, fuse, 9.0, 12.8, m.amber, m.brassLit, m.edge, 0.44);

  // 近侧水平尾翼 + 方正垂尾
  cam.symPoly(ctx, hTail, 1, m.oliveLit, m.edge, 0.5);
  cam.poly(ctx, [
    [-13.8, 0, 0.9], [-14.0, 0, 6.4], [-10.8, 0, 6.2], [-10.0, 0, 1.0],
  ], pal.mid, m.edge, 0.52);
  cam.poly(ctx, [
    [-13.9, 0, 4.4], [-14.0, 0, 6.4], [-10.8, 0, 6.2], [-10.6, 0, 4.2],
  ], pal.lit);

  // 斯图卡灵魂细节：长条多框“温室”双座玻璃座舱
  cam.canopy(ctx, -5.2, 3.8, 1.25, 1.8, 4.1, m, { framed: true });

  // 近侧固定“裤脚”整流罩起落架（清晰悬于翼下）
  cam.poly(ctx, [
    [1.6, 4.8, -1.0], [4.0, 4.8, -1.0], [4.6, 4.8, -5.2], [1.2, 4.8, -5.2],
  ], m.oliveDark, m.edge, 0.5);
  // 近侧一体流畅主翼（与远侧 100% 镜像，无翼中黑线断口！）
  cam.symPoly(ctx, wingHalf, 1, m.oliveLit, m.edge, 0.6);
  cam.wingMark(ctx, 1.1, 9.2, -0.42, 2.4, pal, m, 1);

  cam.propDisc(ctx, 13.2, 0, -0.1, 4.6, m, pal.lit);
  ctx.restore();
}

/* ===========================================================================
 * 6. E5 强击机（af_sturmovik）：伊尔-2“飞行坦克”（宽厚迷彩对称翼 + 双侧 23mm 翼炮 + 对称红头火箭弹）
 * ======================================================================== */
function paintSturmovik(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getAirMat(opts.dim);
  const fl = airFlight(opts, 'ground');
  const cam = createAirCam(airCamOpts({ cy: -14.0, yawDeg: 18, elevDeg: 34, rollDeg: 7 }, fl));

  const wingHalf: ReadonlyArray<Vec3> = [
    [-3.6, 1.7, -0.8], [5.2, 1.8, -0.8], [3.2, 14.8, 0.2], [-2.2, 14.8, 0.2],
  ];
  const camoPatch: ReadonlyArray<Vec3> = [
    [-2.4, 4.4, -0.55], [3.8, 4.4, -0.55], [2.4, 10.6, -0.1], [-1.8, 10.6, -0.1],
  ];
  const halfWing2D: ReadonlyArray<readonly [number, number]> = wingHalf.map(([x, y]) => [x, y]);

  ctx.save();
  ctx.scale(opts.facing, 1);
  cam.shadow(ctx, halfWing2D, -14.2, 13.8, 1.9, opts.airborne, m, 5.8);
  drawAirWingRibbons(ctx, cam, [[-2.2, -14.8, 0.2], [-2.2, 14.8, 0.2]], fl, opts.dim, 8.8);

  // 远侧翼下 2 枚红头火箭弹 + 23mm 航炮（先于机翼绘制，真实从翼下/前缘伸出！）
  for (const ry of [9.0, 11.4]) {
    cam.seg(ctx, [0.8, -ry, -1.2], [6.0, -ry, -1.2], m.whiteTop, 1.05);
    cam.dot(ctx, [6.2, -ry, -1.2], 0.62, m.orangeLit);
  }
  cam.seg(ctx, [3.2, -6.8, -0.5], [8.8, -6.8, -0.5], m.darkSteel, 1.0);
  drawAirMuzzleFlash(ctx, cam, [9.2, -6.8, -0.5], fl, 3.0);
  // 远侧宽厚迷彩主翼
  cam.symPoly(ctx, wingHalf, -1, m.oliveMid, m.edge, 0.58);
  cam.symPoly(ctx, camoPatch, -1, m.camoBrown);
  cam.wingMark(ctx, 0.8, 9.2, -0.2, 2.2, pal, m, -1);

  // 远侧水平尾翼
  const hTail: ReadonlyArray<Vec3> = [
    [-14.2, 0.5, 0.5], [-10.2, 0.8, 0.5], [-10.8, 5.8, 0.6], [-13.6, 5.6, 0.6],
  ];
  cam.symPoly(ctx, hTail, -1, m.oliveMid, m.edge, 0.48);

  // 粗壮重甲伊尔-2 装甲浴盆机身
  const fuse: ReadonlyArray<FuselageStation> = [
    { x: -14.2, w: 0.55, zt: 1.2, zb: -0.7 },
    { x: -6.8, w: 1.35, zt: 1.8, zb: -1.3 },
    { x: 1.0, w: 2.0, zt: 2.2, zb: -2.0 },
    { x: 8.6, w: 1.85, zt: 2.0, zb: -1.9 },
    { x: 13.8, w: 0.65, zt: 0.8, zb: -0.8 },
  ];
  cam.poly(ctx, [[0.8, 0.6, -1.7], [7.2, 0.6, -1.7], [6.2, 1.0, -3.1], [1.4, 1.0, -3.0]], m.darkSteel, m.edge, 0.44);
  cam.fuselage(ctx, fuse, m.oliveLit, m.oliveMid, m.oliveDark, m.edge, 0.64);
  cam.fuselageBand(ctx, fuse, -6.2, 2.2, m.camoBrown, m.oliveDark);

  // 近侧水平尾翼 + 阵营色高垂尾
  cam.symPoly(ctx, hTail, 1, m.oliveLit, m.edge, 0.52);
  cam.poly(ctx, [
    [-14.2, 0, 0.9], [-14.6, 0, 6.8], [-11.0, 0, 6.0], [-9.8, 0, 1.0],
  ], pal.lit, m.edge, 0.54);

  // 装甲斜框座舱盖 + 后射自卫机枪
  cam.canopy(ctx, -3.8, 4.4, 1.35, 1.9, 4.3, m, { framed: true });
  cam.seg(ctx, [-3.6, 0, 3.0], [-7.4, 0, 3.5], m.darkSteel, 0.82);

  // 近侧翼下 3 枚红头火箭弹 + 23mm 航炮（先于机翼绘制，真实从翼下/前缘伸出！）
  for (const ry of [8.8, 10.6, 12.4]) {
    cam.seg(ctx, [1.0, ry, -1.2], [6.2, ry, -1.2], m.whiteTop, 1.15);
    cam.dot(ctx, [6.4, ry, -1.2], 0.66, m.orangeLit);
  }
  cam.seg(ctx, [3.2, 6.8, -0.5], [9.2, 6.8, -0.5], m.darkSteel, 1.15);
  // 近侧宽厚迷彩主翼
  cam.symPoly(ctx, wingHalf, 1, m.oliveLit, m.edge, 0.62);
  cam.symPoly(ctx, camoPatch, 1, m.camoBrown);
  cam.wingMark(ctx, 0.8, 9.2, -0.2, 2.4, pal, m, 1);
  drawAirMuzzleFlash(ctx, cam, [9.5, 6.8, -0.5], fl, 3.3);
  drawAirMuzzleFlash(ctx, cam, [6.6, 10.6, -1.2], fl, 2.6, '#ff6e26', '#fff2b8');

  cam.propDisc(ctx, 14.2, 0, 0, 4.9, m, pal.lit);
  ctx.restore();
}

/* ===========================================================================
 * 7. E5 重型轰炸机（af_heavy_bomber）：B-17 空中堡垒四发巨型轰炸机（对称四发巨翼 + 玻璃机鼻 + 超高垂尾）
 * ======================================================================== */
function paintHeavyBomber(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getAirMat(opts.dim);
  const fl = airFlight(opts, 'heavy');
  const cam = createAirCam(airCamOpts({ cy: -14.6, yawDeg: 18, elevDeg: 34, rollDeg: 7 }, fl));

  const wingHalf: ReadonlyArray<Vec3> = [
    [-4.2, 2.0, -0.4], [5.8, 2.1, -0.4], [2.4, 18.6, 0.9], [-3.0, 18.6, 0.9],
  ];
  const halfWing2D: ReadonlyArray<readonly [number, number]> = wingHalf.map(([x, y]) => [x, y]);
  const drawEngineNacelle = (ey: number, ex: number, ez: number, near: boolean) => {
    const r = near ? 1.15 : 1.0;
    cam.poly(ctx, [
      [ex - 4.4, ey - r, ez + 0.75],
      [ex + 1.4, ey - r, ez + 0.75],
      [ex + 1.4, ey + r, ez - 0.75],
      [ex - 4.4, ey + r, ez - 0.75],
    ], near ? m.aluMid : m.aluShade, m.edge, 0.45);
    cam.poly(ctx, [
      [ex - 0.3, ey - r, ez + 0.75],
      [ex + 1.4, ey - r, ez + 0.75],
      [ex + 1.4, ey + r, ez - 0.75],
      [ex - 0.3, ey + r, ez - 0.75],
    ], pal.lit);
  };
  const drawEngineProp = (ey: number, ex: number, ez: number, near: boolean) => {
    cam.propDisc(ctx, ex + 1.7, ey, ez, near ? 3.2 : 2.9, m, m.darkSteel);
  };

  ctx.save();
  ctx.scale(opts.facing, 1);
  cam.shadow(ctx, halfWing2D, -16.8, 15.6, 2.1, opts.airborne, m, 7.2);
  drawAirWingRibbons(ctx, cam, [[-3.0, -18.6, 0.9], [-3.0, 18.6, 0.9]], fl, opts.dim, 11.0);

  // ① 远侧两台发动机短舱（先于机翼绘制，真实嵌装于翼前缘下方，绝不浮于翼顶！）→ 远侧巨翼 → 远侧旋转桨盘
  drawEngineNacelle(-11.4, 6.2, -0.05, false);
  drawEngineNacelle(-6.2, 7.4, -0.45, false);
  cam.symPoly(ctx, wingHalf, -1, m.aluMid, m.edge, 0.6);
  cam.wingMark(ctx, 0.2, 14.6, 0.6, 2.4, pal, m, -1);
  drawEngineProp(-11.4, 6.2, -0.05, false);
  drawEngineProp(-6.2, 7.4, -0.45, false);

  // 远侧宽大水平尾翼
  const hTail: ReadonlyArray<Vec3> = [
    [-16.8, 0.6, 0.7], [-12.0, 1.0, 0.7], [-13.2, 7.4, 0.9], [-16.2, 7.0, 0.9],
  ];
  cam.symPoly(ctx, hTail, -1, m.aluMid, m.edge, 0.5);

  // ② 粗长威严 B-17 银铝长雪茄机身
  const fuse: ReadonlyArray<FuselageStation> = [
    { x: -16.8, w: 0.75, zt: 1.5, zb: -0.9 },
    { x: -9.5, w: 1.6, zt: 2.0, zb: -1.5 },
    { x: 2.0, w: 2.2, zt: 2.4, zb: -2.2 },
    { x: 11.4, w: 2.0, zt: 2.2, zb: -2.0 },
    { x: 14.6, w: 1.3, zt: 1.4, zb: -1.3 },
    { x: 15.8, w: 0.45, zt: 0.55, zb: -0.55 },
  ];
  cam.fuselage(ctx, fuse, m.aluLit, m.aluMid, m.aluShade, m.edge, 0.66);
  cam.fuselageBand(ctx, fuse, -10.8, -7.4, pal.lit, pal.mid);
  // B-17 全景透明玻璃投弹手鼻锥
  cam.fuselageBand(ctx, fuse, 12.2, 15.8, m.glassLit, m.glassMid, m.edge, 0.48);

  // 驾驶舱前风挡 + 机背旋转球形自卫机枪塔
  cam.canopy(ctx, 5.6, 10.6, 1.45, 2.1, 3.8, m, { framed: true });
  cam.dot(ctx, [0.8, 0, 3.1], 1.5, m.glassMid, m.edge, 0.44);
  cam.seg(ctx, [0.8, 0, 3.5], [4.0, 0, 4.2], m.darkSteel, 0.72);

  // 近侧宽大水平尾翼 + B-17 超高巨幅背鳍垂尾
  cam.symPoly(ctx, hTail, 1, m.aluLit, m.edge, 0.54);
  cam.poly(ctx, [
    [-16.8, 0, 1.0], [-17.4, 0, 9.6], [-13.2, 0, 8.8], [-9.2, 0, 2.0],
  ], m.aluLit, m.edge, 0.58);
  cam.poly(ctx, [
    [-17.2, 0, 6.8], [-17.4, 0, 9.6], [-13.2, 0, 8.8], [-12.6, 0, 6.2],
  ], pal.lit);

  // ③ 近侧两台发动机短舱（先于机翼绘制，由主翼自然覆住尾段！）→ 近侧巨翼 → 近侧旋转桨盘
  drawEngineNacelle(6.2, 7.4, -0.45, true);
  drawEngineNacelle(11.4, 6.2, -0.05, true);
  cam.symPoly(ctx, wingHalf, 1, m.aluLit, m.edge, 0.64);
  cam.wingMark(ctx, 0.2, 14.6, 0.6, 2.6, pal, m, 1);
  drawEngineProp(6.2, 7.4, -0.45, true);
  drawEngineProp(11.4, 6.2, -0.05, true);

  ctx.restore();
}

/* ===========================================================================
 * 8. E5 运输机（af_transport）：C-47 空中列车双发军用运输机（肥圆货舱 + 对称双发翼 + 诺曼底黑白入侵条）
 * ======================================================================== */
function paintTransportPlane(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getAirMat(opts.dim);
  const fl = airFlight(opts, 'heavy');
  const cam = createAirCam(airCamOpts({ cy: -14.2, yawDeg: 18, elevDeg: 34, rollDeg: 7 }, fl));

  // C-47 标志性前缘后掠、后缘平直的宽大对称机翼
  const wingHalf: ReadonlyArray<Vec3> = [
    [-3.4, 1.9, -0.9], [5.2, 2.0, -0.9], [1.4, 16.4, 0.4], [-3.2, 16.4, 0.4],
  ];
  const halfWing2D: ReadonlyArray<readonly [number, number]> = wingHalf.map(([x, y]) => [x, y]);
  const drawEngineNacelle = (ey: number, near: boolean) => {
    const ez = -0.85;
    const r = near ? 1.2 : 1.1;
    cam.poly(ctx, [
      [1.8, ey - r, ez + 0.85],
      [8.0, ey - r, ez + 0.85],
      [8.0, ey + r, ez - 0.85],
      [1.8, ey + r, ez - 0.85],
    ], near ? m.aluLit : m.aluMid, m.edge, 0.48);
    cam.poly(ctx, [
      [6.2, ey - r, ez + 0.85],
      [8.0, ey - r, ez + 0.85],
      [8.0, ey + r, ez - 0.85],
      [6.2, ey + r, ez - 0.85],
    ], pal.lit);
  };
  const drawEngineProp = (ey: number, near: boolean) => {
    cam.propDisc(ctx, 8.4, ey, -0.85, near ? 3.5 : 3.2, m, m.darkSteel);
  };

  ctx.save();
  ctx.scale(opts.facing, 1);
  cam.shadow(ctx, halfWing2D, -15.4, 14.0, 2.1, opts.airborne, m, 6.4);
  drawAirWingRibbons(ctx, cam, [[-3.2, -16.4, 0.4], [-3.2, 16.4, 0.4]], fl, opts.dim, 9.6);

  // 远发引擎短舱（先于远翼绘制，真实嵌装翼前缘下方！）→ 远侧宽翼与入侵条 → 远发旋转桨盘
  drawEngineNacelle(-6.2, false);
  cam.symPoly(ctx, wingHalf, -1, m.oliveMid, m.edge, 0.58);
  for (let i = 0; i < 3; i++) {
    const y0 = -(8.6 + i * 1.1);
    const y1 = y0 - 1.1;
    cam.poly(ctx, [[-3.3, y0, -0.2], [3.4 - i * 0.28, y0, -0.2], [3.1 - i * 0.28, y1, -0.1], [-3.25, y1, -0.1]], i % 2 === 0 ? m.whiteTop : m.darkSteel);
  }
  cam.wingMark(ctx, -0.6, 13.4, 0.15, 2.3, pal, m, -1);
  drawEngineProp(-6.2, false);

  // 远侧水平尾翼
  const hTail: ReadonlyArray<Vec3> = [
    [-15.4, 0.5, 0.6], [-11.0, 0.9, 0.6], [-12.0, 6.6, 0.7], [-14.8, 6.4, 0.7],
  ];
  cam.symPoly(ctx, hTail, -1, m.oliveMid, m.edge, 0.48);

  // 饱满敦实的 C-47 上绿下银货舱机身
  const fuse: ReadonlyArray<FuselageStation> = [
    { x: -15.4, w: 0.7, zt: 1.5, zb: -0.9 },
    { x: -8.5, w: 1.65, zt: 2.2, zb: -1.6 },
    { x: 2.5, w: 2.35, zt: 2.7, zb: -2.2 },
    { x: 10.6, w: 2.05, zt: 2.3, zb: -2.0 },
    { x: 13.4, w: 1.25, zt: 1.3, zb: -1.4 },
    { x: 14.4, w: 0.55, zt: 0.4, zb: -0.7 },
  ];
  cam.fuselage(ctx, fuse, m.oliveLit, m.oliveMid, m.aluLit, m.edge, 0.64);
  // 标志性诺曼底黑白空降识别条
  for (let i = 0; i < 4; i++) {
    const bx = -10.6 + i * 1.4;
    cam.fuselageBand(ctx, fuse, bx, bx + 1.4, i % 2 === 0 ? m.whiteTop : m.darkSteel);
  }
  // 货舱/伞兵舱规整小方窗列
  for (let i = 0; i < 4; i++) {
    const wx = -2.8 + i * 2.3;
    cam.poly(ctx, [
      [wx, 2.15, 0.9], [wx + 1.25, 2.15, 0.9], [wx + 1.25, 2.25, -0.2], [wx, 2.25, -0.2],
    ], m.glassLit, m.edge, 0.34);
  }
  cam.canopy(ctx, 7.0, 11.4, 1.55, 1.9, 3.6, m, { framed: true });

  // 近侧水平尾翼 + 圆润 C-47 阵营高垂尾
  cam.symPoly(ctx, hTail, 1, m.oliveLit, m.edge, 0.52);
  cam.poly(ctx, [
    [-15.4, 0, 1.0], [-16.0, 0, 8.2], [-12.0, 0, 7.8], [-10.2, 0, 1.2],
  ], pal.mid, m.edge, 0.54);
  cam.poly(ctx, [
    [-15.7, 0, 5.4], [-16.0, 0, 8.2], [-12.0, 0, 7.8], [-11.6, 0, 5.0],
  ], pal.lit);

  // 近发引擎短舱（先于近翼绘制，由主翼自然覆住尾段！）→ 近侧宽大运输机翼与入侵条 → 近发旋转桨盘
  drawEngineNacelle(6.2, true);
  cam.symPoly(ctx, wingHalf, 1, m.oliveLit, m.edge, 0.62);
  for (let i = 0; i < 3; i++) {
    const y0 = 8.6 + i * 1.1;
    const y1 = y0 + 1.1;
    cam.poly(ctx, [[-3.3, y0, -0.2], [3.4 - i * 0.28, y0, -0.2], [3.1 - i * 0.28, y1, -0.1], [-3.25, y1, -0.1]], i % 2 === 0 ? m.whiteTop : m.darkSteel);
  }
  cam.wingMark(ctx, -0.6, 13.4, 0.15, 2.5, pal, m, 1);
  drawEngineProp(6.2, true);
  drawAirMuzzleFlash(ctx, cam, [10.6, 2.0, 0.4], fl, 2.4);

  ctx.restore();
}

/* ===========================================================================
 * 9. E5 舰载机（af_naval_plane）：海盗/复仇者深海蓝舰载攻击机（深蓝涂装 + 亮黄机头环 + 航空鱼雷 + 尾着舰钩）
 * ======================================================================== */
function paintNavalPlane(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getAirMat(opts.dim);
  const fl = airFlight(opts, 'prop');
  const cam = createAirCam(airCamOpts({ cy: -14.0, yawDeg: 18, elevDeg: 34, rollDeg: 7 }, fl));

  const wingHalf: ReadonlyArray<Vec3> = [
    [-3.0, 1.6, -0.8], [4.8, 1.7, -0.8], [3.0, 14.2, 0.3], [-2.0, 14.2, 0.3],
  ];
  const whiteStripe: ReadonlyArray<Vec3> = [
    [-2.4, 10.0, -0.05], [3.6, 10.0, -0.05], [3.3, 11.6, 0.1], [-2.2, 11.6, 0.1],
  ];
  const halfWing2D: ReadonlyArray<readonly [number, number]> = wingHalf.map(([x, y]) => [x, y]);

  ctx.save();
  ctx.scale(opts.facing, 1);
  cam.shadow(ctx, halfWing2D, -13.8, 13.0, 1.7, opts.airborne, m, 5.6);
  drawAirWingRibbons(ctx, cam, [[-2.0, -14.2, 0.3], [-2.0, 14.2, 0.3]], fl, opts.dim, 9.2);

  // 远侧深海蓝折翼 + 折翼接缝 + 航母白条
  cam.symPoly(ctx, wingHalf, -1, m.navyMid, m.edge, 0.58);
  cam.symPoly(ctx, whiteStripe, -1, m.whiteTop);
  cam.seg(ctx, [-2.6, -6.4, -0.35], [4.2, -6.4, -0.35], m.navyDark, 0.65);
  cam.wingMark(ctx, 0.8, 7.6, -0.2, 2.2, pal, m, -1);

  // 远侧水平尾翼
  const hTail: ReadonlyArray<Vec3> = [
    [-13.8, 0.4, 0.5], [-10.0, 0.7, 0.5], [-10.8, 5.6, 0.6], [-13.4, 5.4, 0.6],
  ];
  cam.symPoly(ctx, hTail, -1, m.navyMid, m.edge, 0.48);

  // 标志性舰载机细节 ①：机尾伸出的钢制着舰阻拦钩（Tailhook）
  cam.seg(ctx, [-10.6, 0, -1.0], [-14.8, 0, -4.4], m.darkSteel, 1.0);
  cam.dot(ctx, [-15.0, 0, -4.6], 0.85, m.amber, m.edge, 0.36);

  // 标志性舰载机细节 ②：机腹银铜航空反舰鱼雷（投雷瞬间脱离挂架！）
  if (fl.ordnanceDrop < 0.3) {
    cam.poly(ctx, [
      [-2.4, 0, -2.3], [6.4, 0, -2.3], [8.2, 0, -3.1], [6.4, 0.6, -4.0], [-2.4, 0.6, -3.9],
    ], m.aluMid, m.edge, 0.48);
    cam.poly(ctx, [[5.4, 0, -2.4], [8.2, 0, -3.1], [5.4, 0.5, -3.9]], m.brassLit);
    cam.poly(ctx, [[-3.4, 0, -2.2], [-1.8, 0, -2.4], [-1.8, 0.5, -3.8], [-3.4, 0.5, -4.0]], pal.lit);
  }

  // 饱满强壮的太平洋深海蓝舰载机身
  const fuse: ReadonlyArray<FuselageStation> = [
    { x: -13.8, w: 0.5, zt: 1.2, zb: -0.7 },
    { x: -6.8, w: 1.3, zt: 1.7, zb: -1.3 },
    { x: 2.0, w: 1.9, zt: 2.1, zb: -1.9 },
    { x: 10.6, w: 1.75, zt: 1.9, zb: -1.8 },
    { x: 13.0, w: 1.1, zt: 1.2, zb: -1.2 },
  ];
  cam.fuselage(ctx, fuse, m.navyLit, m.navyMid, m.navyDark, m.edge, 0.62);
  cam.fuselageBand(ctx, fuse, -7.6, -5.4, m.whiteTop, m.whiteLit);
  cam.fuselageBand(ctx, fuse, 9.6, 13.0, m.amber, m.brassLit, m.edge, 0.44);

  // 近侧水平尾翼 + 阵营色高垂尾
  cam.symPoly(ctx, hTail, 1, m.navyLit, m.edge, 0.5);
  cam.poly(ctx, [
    [-13.8, 0, 0.8], [-14.2, 0, 6.6], [-10.8, 0, 6.0], [-9.6, 0, 1.0],
  ], m.navyLit, m.edge, 0.54);
  cam.poly(ctx, [
    [-14.0, 0, 4.6], [-14.2, 0, 6.6], [-10.8, 0, 6.0], [-10.4, 0, 4.2],
  ], pal.lit);

  // 高视野座舱盖
  cam.canopy(ctx, -4.0, 3.6, 1.25, 1.8, 4.1, m, { framed: true });

  // 近侧深海蓝折叠翼（与远翼完全对称！）
  cam.symPoly(ctx, wingHalf, 1, m.navyLit, m.edge, 0.62);
  cam.symPoly(ctx, whiteStripe, 1, m.whiteTop);
  cam.seg(ctx, [-2.6, 6.4, -0.35], [4.2, 6.4, -0.35], m.navyDark, 0.72);
  cam.wingMark(ctx, 0.8, 7.6, -0.2, 2.4, pal, m, 1);

  // 大马力星型发动机大旋转桨盘
  cam.propDisc(ctx, 13.4, 0, 0, 4.9, m, pal.lit);
  ctx.restore();
}

export const AIR_E45_UNIT_SPECS: Record<string, Era1UnitSpec> = {
  af_balloon: { paint: paintBalloon, ringRx: 11.4, ringRy: 4.8, barY: 4.6, hitTop: 30 },
  af_scout: { paint: paintScoutPlane, ringRx: 12.0, ringRy: 5.0, barY: 4.6, hitTop: 28 },
  af_biplane: { paint: paintBiplane, ringRx: 11.8, ringRy: 4.8, barY: 4.6, hitTop: 26 },
  af_fighter: { paint: paintPistonFighter, ringRx: 12.2, ringRy: 5.0, barY: 4.6, hitTop: 27 },
  af_dive_bomber: { paint: paintDiveBomber, ringRx: 12.4, ringRy: 5.0, barY: 4.6, hitTop: 28 },
  af_sturmovik: { paint: paintSturmovik, ringRx: 12.8, ringRy: 5.2, barY: 4.6, hitTop: 28 },
  af_heavy_bomber: { paint: paintHeavyBomber, ringRx: 14.8, ringRy: 5.8, barY: 4.6, hitTop: 31 },
  af_transport: { paint: paintTransportPlane, ringRx: 13.8, ringRy: 5.4, barY: 4.6, hitTop: 29 },
  af_naval_plane: { paint: paintNavalPlane, ringRx: 12.4, ringRy: 5.0, barY: 4.6, hitTop: 28 },
};
