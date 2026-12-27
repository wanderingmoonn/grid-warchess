/**
 * 空军扩展（`air`）第二批斜俯视 3D 微缩美术（时代 6 现代喷气、隐身与特种机群 · 共 9 个单位）。
 *
 * - 制空与隐身（2）：`af_jet`（喷气战斗机）、`af_stealth`（隐身战斗机）
 * - 对地与无人（3）：`af_attack_jet`（攻击机 A-10）、`af_heli`（武装直升机）、`af_drone`（无人机 MQ-9）
 * - 战略与特种（4）：`af_strategic`（战略轰炸机 B-2 飞翼）、`af_awacs`（预警机）、
 *   `af_ew`（电子战机）、`af_heavy_transport`（重型运输机 C-17/运-20）
 *
 * 全部单位基于统一真 3D 投影引擎 `createAirCam()` 对称生成，并通过 `airFlight()` 驱动真 3D 滚转、
 * 加力脉动、3D 旋翼/预警雷达盘连续旋转、A-10 加特林火光与电子战脉冲。
 */

import type { Era1UnitSpec } from './angled-units-era1.ts';
import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';
import {
  airGroundShadow,
  createAirCam,
  getAirMat,
  type FuselageStation,
  type Vec3,
} from './angled-units-air-parts.ts';
import {
  airCamOpts,
  airFlight,
  drawAirMuzzleFlash,
  drawAirSensorPulse,
  drawAirWingRibbons,
  drawAwacsPulseWaves,
  drawEwPulseWaves,
  drawTurbofanShimmer,
} from './combat-air.ts';

/* ===========================================================================
 * 1. E6 喷气战斗机（af_jet）：F-15/Su-27 四代重型双垂尾制空战机（对称后掠梯形翼 + 翼尖导弹 + 双发加力）
 * ======================================================================== */
function paintJetFighter(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getAirMat(opts.dim);
  const fl = airFlight(opts, 'jet');
  const cam = createAirCam(airCamOpts({ cy: -14.0, yawDeg: 18, elevDeg: 34, rollDeg: 7 }, fl));

  // 严格对称大后掠梯形超音速主翼
  const wingHalf: ReadonlyArray<Vec3> = [
    [-5.4, 2.0, 0.0], [5.8, 2.0, 0.0], [-2.2, 13.6, -0.1], [-7.2, 13.6, -0.1],
  ];
  const hTail: ReadonlyArray<Vec3> = [
    [-13.6, 1.5, -0.1], [-8.4, 1.7, -0.1], [-11.4, 6.6, -0.2], [-14.2, 6.4, -0.2],
  ];
  const vTail = (s: -1 | 1): ReadonlyArray<Vec3> => [
    [-12.8, s * 1.9, 0.8], [-14.6, s * 2.8, 6.4], [-11.2, s * 2.8, 6.0], [-8.2, s * 1.9, 1.0],
  ];
  const vTailCap = (s: -1 | 1): ReadonlyArray<Vec3> => [
    [-14.1, s * 2.6, 4.7], [-14.6, s * 2.8, 6.4], [-11.2, s * 2.8, 6.0], [-10.4, s * 2.5, 4.5],
  ];
  const halfWing2D: ReadonlyArray<readonly [number, number]> = wingHalf.map(([x, y]) => [x, y]);

  ctx.save();
  ctx.scale(opts.facing, 1);
  cam.shadow(ctx, halfWing2D, -13.6, 16.8, 1.9, opts.airborne, m, 6.2);
  drawAirWingRibbons(ctx, cam, [[-7.2, -13.6, -0.1], [-7.2, 13.6, -0.1]], fl, opts.dim, 12.5);

  // 双发加力喷口烈焰（沿 -x 轴喷射，对称双喷口）
  cam.jetFlame(ctx, -13.8, -1.25, -0.1, 7.6, 2.0, m, true);
  cam.jetFlame(ctx, -13.8, 1.25, -0.1, 8.0, 2.1, m, true);

  // 远侧大后掠主翼 + 翼尖空空导弹 + 远平尾 + 远外倾垂尾
  cam.symPoly(ctx, wingHalf, -1, m.stealthMid, m.edge, 0.56);
  cam.wingMark(ctx, -2.6, 7.8, 0.0, 2.3, pal, m, -1);
  cam.seg(ctx, [-7.8, -13.8, -0.1], [-0.4, -13.8, -0.1], m.whiteTop, 1.0);
  cam.dot(ctx, [-0.2, -13.8, -0.1], 0.55, pal.lit);
  drawAirMuzzleFlash(ctx, cam, [0.4, -13.8, -0.1], fl, 2.8, '#ff8e2b', '#fff9d6');
  cam.symPoly(ctx, hTail, -1, m.stealthMid, m.edge, 0.48);
  cam.poly(ctx, vTail(-1), m.stealthShade, m.edge, 0.5);
  cam.poly(ctx, vTailCap(-1), pal.mid);

  // 尖锐修长浅银蓝灰超音速机身 + 针状雷达鼻锥
  const fuse: ReadonlyArray<FuselageStation> = [
    { x: -13.6, w: 2.0, zt: 1.3, zb: -1.1 },
    { x: -5.0, w: 2.2, zt: 1.7, zb: -1.4 },
    { x: 5.2, w: 2.0, zt: 1.8, zb: -1.4 },
    { x: 11.4, w: 1.25, zt: 1.25, zb: -1.0 },
    { x: 16.8, w: 0.2, zt: 0.25, zb: -0.2 },
  ];
  cam.fuselage(ctx, fuse, m.stealthLit, m.stealthMid, m.stealthShade, m.edge, 0.62);
  cam.fuselageBand(ctx, fuse, 12.2, 16.8, m.darkSteel, m.darkSteel, m.edge, 0.44);
  // 侧进气道口
  cam.poly(ctx, [[1.6, 2.0, 0.3], [6.4, 2.0, 0.4], [5.8, 2.1, -1.1], [1.4, 2.1, -1.1]], m.darkSteel);

  // 近侧外倾垂尾 + 近平尾
  cam.symPoly(ctx, hTail, 1, m.stealthLit, m.edge, 0.5);
  cam.poly(ctx, vTail(1), m.stealthLit, m.edge, 0.54);
  cam.poly(ctx, vTailCap(1), pal.lit);

  // 高视野水滴气泡喷气座舱盖
  cam.canopy(ctx, 1.8, 9.6, 1.2, 1.6, 3.8, m);

  // 近侧大后掠主翼 + 折角翼标 + 翼尖空空导弹（与远翼 100% 镜像！）
  cam.symPoly(ctx, wingHalf, 1, m.stealthLit, m.edge, 0.6);
  cam.wingMark(ctx, -2.6, 7.8, 0.0, 2.5, pal, m, 1);
  cam.seg(ctx, [-7.8, 13.8, -0.1], [-0.2, 13.8, -0.1], m.whiteTop, 1.15);
  cam.dot(ctx, [0.0, 13.8, -0.1], 0.65, pal.lit);
  drawAirMuzzleFlash(ctx, cam, [0.5, 13.8, -0.1], fl, 3.1, '#ff8e2b', '#fff9d6');

  ctx.restore();
}

/* ===========================================================================
 * 2. E6 隐身战斗机（af_stealth）：F-22/J-20 暗炭锯齿折面五代机（对称菱形翼 + 金色座舱 + 大外倾 V 尾）
 * ======================================================================== */
function paintStealthFighter(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getAirMat(opts.dim);
  const fl = airFlight(opts, 'jet');
  const cam = createAirCam(airCamOpts({ cy: -14.0, yawDeg: 18, elevDeg: 34, rollDeg: 7 }, fl));

  // F-22 招牌菱形主翼（前缘大后掠 + 后缘微前掠，左右严格镜像！）
  const wingHalf: ReadonlyArray<Vec3> = [
    [-5.8, 2.2, 0.0], [7.0, 2.1, 0.0], [-3.2, 13.4, -0.1], [-7.2, 13.4, -0.1],
  ];
  const wingFacet: ReadonlyArray<Vec3> = [
    [-0.4, 2.2, 0.05], [6.6, 2.1, 0.05], [-3.2, 13.0, -0.05], [-5.2, 10.6, -0.02],
  ];
  const hTail: ReadonlyArray<Vec3> = [
    [-13.4, 1.6, -0.1], [-8.4, 1.9, -0.1], [-11.8, 6.8, -0.1], [-14.2, 6.2, -0.1],
  ];
  // 五代机大角度外倾隐身双 V 垂尾
  const vTail = (s: -1 | 1): ReadonlyArray<Vec3> => [
    [-12.6, s * 1.8, 0.8], [-14.4, s * 4.5, 5.4], [-11.0, s * 4.5, 5.4], [-8.0, s * 1.8, 1.0],
  ];
  const vTailCap = (s: -1 | 1): ReadonlyArray<Vec3> => [
    [-13.9, s * 3.8, 4.1], [-14.4, s * 4.5, 5.4], [-11.0, s * 4.5, 5.4], [-10.2, s * 3.8, 4.1],
  ];
  const halfWing2D: ReadonlyArray<readonly [number, number]> = wingHalf.map(([x, y]) => [x, y]);

  ctx.save();
  ctx.scale(opts.facing, 1);
  cam.shadow(ctx, halfWing2D, -13.4, 17.4, 2.1, opts.airborne, m, 6.6);
  drawAirWingRibbons(ctx, cam, [[-7.2, -13.4, -0.1], [-7.2, 13.4, -0.1]], fl, opts.dim, 12.0);

  // 低可探测矢量微蓝隐身尾流
  cam.jetFlame(ctx, -13.6, -1.2, 0, 5.0, 1.5, m, true);
  cam.jetFlame(ctx, -13.6, 1.2, 0, 5.2, 1.6, m, true);

  // 远侧菱形隐身翼 + 折面受光面 + 远平尾 + 远外倾 V 尾
  cam.symPoly(ctx, wingHalf, -1, m.stealthDark, m.edge, 0.56);
  cam.symPoly(ctx, wingFacet, -1, m.stealthShade);
  cam.wingMark(ctx, -2.6, 7.6, 0.02, 2.2, pal, m, -1);
  cam.symPoly(ctx, hTail, -1, m.stealthDark, m.edge, 0.48);
  cam.poly(ctx, vTail(-1), m.stealthDark, m.edge, 0.5);
  cam.poly(ctx, vTailCap(-1), pal.mid);

  // 暗炭棱线一体翼身融合机身
  const fuse: ReadonlyArray<FuselageStation> = [
    { x: -13.4, w: 2.1, zt: 1.2, zb: -1.0 },
    { x: -4.2, w: 2.4, zt: 1.6, zb: -1.2 },
    { x: 6.2, w: 2.2, zt: 1.7, zb: -1.2 },
    { x: 12.2, w: 1.35, zt: 1.15, zb: -0.9 },
    { x: 17.4, w: 0.15, zt: 0.2, zb: -0.15 },
  ];
  cam.fuselage(ctx, fuse, m.stealthMid, m.stealthShade, m.darkSteel, m.edge, 0.62);

  // 近侧平尾 + 近侧大外倾隐身 V 垂尾
  cam.symPoly(ctx, hTail, 1, m.stealthShade, m.edge, 0.5);
  cam.poly(ctx, vTail(1), m.stealthShade, m.edge, 0.54);
  cam.poly(ctx, vTailCap(1), pal.lit);

  // 招牌金色镀膜隐身座舱盖（0.1 秒辨识！）
  cam.canopy(ctx, 2.2, 10.0, 1.25, 1.5, 3.6, m, { gold: true });

  // 近侧菱形隐身主翼（与远翼 100% 真 3D 镜像！）
  cam.symPoly(ctx, wingHalf, 1, m.stealthShade, m.edge, 0.62);
  cam.symPoly(ctx, wingFacet, 1, m.stealthMid);
  cam.wingMark(ctx, -2.6, 7.6, 0.02, 2.4, pal, m, 1);

  // 内埋弹舱导弹点火青金闪光
  drawAirMuzzleFlash(ctx, cam, [6.4, 2.5, -0.9], fl, 3.0, '#62d9ff', '#fff9d6');

  ctx.restore();
}

/* ===========================================================================
 * 3. E6 攻击机（af_attack_jet）：A-10 疣猪重甲近距支援机（宽平直对称翼 + 尾背双高置涡扇 + 对称 H 双垂尾 + 机鼻加特林）
 * ======================================================================== */
function paintAttackJet(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getAirMat(opts.dim);
  const fl = airFlight(opts, 'ground');
  const cam = createAirCam(airCamOpts({ cy: -14.0, yawDeg: 18, elevDeg: 34, rollDeg: 7 }, fl));

  // A-10 招牌厚重平直低单翼（零后掠、宽厚翼弦、左右完全对称！）
  const wingHalf: ReadonlyArray<Vec3> = [
    [-3.2, 1.7, -0.8], [5.0, 1.8, -0.8], [4.0, 15.2, 0.2], [-2.4, 15.2, 0.2],
  ];
  const hTail: ReadonlyArray<Vec3> = [
    [-14.6, 0.6, 0.7], [-10.4, 0.8, 0.7], [-10.6, 6.6, 0.7], [-14.4, 6.6, 0.7],
  ];
  const hFin = (s: -1 | 1): ReadonlyArray<Vec3> => [
    [-14.6, s * 6.6, -0.4], [-14.8, s * 6.6, 5.4], [-11.2, s * 6.6, 5.2], [-10.6, s * 6.6, -0.2],
  ];
  const drawPod = (s: -1 | 1) => {
    const py = s * 2.9;
    const pz = 2.4;
    cam.jetFlame(ctx, -9.8, py, pz, 4.4, 1.35, m, false);
    cam.seg(ctx, [-6.0, s * 1.4, 1.4], [-6.0, py, pz - 0.5], m.oliveDark, 1.1);
    cam.poly(ctx, [
      [-9.6, py - 1.1, pz + 1.1],
      [-2.2, py - 1.1, pz + 1.1],
      [-2.2, py + 1.1, pz - 1.1],
      [-9.6, py + 1.1, pz - 1.1],
    ], s < 0 ? m.stealthMid : m.stealthLit, m.edge, 0.52);
    cam.dot(ctx, [-2.1, py, pz], 1.15, m.darkSteel, m.edge, 0.4);
  };
  const halfWing2D: ReadonlyArray<readonly [number, number]> = wingHalf.map(([x, y]) => [x, y]);

  ctx.save();
  ctx.scale(opts.facing, 1);
  cam.shadow(ctx, halfWing2D, -14.6, 14.2, 1.9, opts.airborne, m, 6.6);
  drawAirWingRibbons(ctx, cam, [[-2.4, -15.2, 0.2], [-2.4, 15.2, 0.2]], fl, opts.dim, 10.5);

  // 远侧翼下反坦克导弹（画于翼下、弹头探出翼前缘！）+ 远侧平直主翼
  for (const my of [7.2, 9.6, 12.0]) {
    cam.seg(ctx, [1.0, -my, -1.3], [6.6, -my, -1.3], m.whiteTop, 1.05);
    cam.dot(ctx, [6.8, -my, -1.3], 0.56, m.amber);
  }
  drawAirMuzzleFlash(ctx, cam, [7.2, -9.6, -1.3], fl, 2.5);
  cam.symPoly(ctx, wingHalf, -1, m.oliveMid, m.edge, 0.58);
  cam.wingMark(ctx, 1.0, 9.2, -0.2, 2.2, pal, m, -1);

  // 远侧 H 尾垂尾（带对称阵营色块）+ 远平尾 + 远侧高置尾背涡扇吊舱
  cam.poly(ctx, hFin(-1), pal.mid, m.edge, 0.5);
  cam.poly(ctx, [
    [-14.7, -6.6, 3.4], [-14.8, -6.6, 5.4], [-11.2, -6.6, 5.2], [-11.0, -6.6, 3.2],
  ], pal.lit);
  cam.symPoly(ctx, hTail, -1, m.oliveMid, m.edge, 0.5);
  drawPod(-1);

  // 粗壮重甲橄榄灰 A-10 机身
  const fuse: ReadonlyArray<FuselageStation> = [
    { x: -14.6, w: 0.75, zt: 1.3, zb: -0.7 },
    { x: -6.4, w: 1.5, zt: 1.8, zb: -1.3 },
    { x: 4.0, w: 1.9, zt: 2.1, zb: -1.8 },
    { x: 11.4, w: 1.55, zt: 1.7, zb: -1.6 },
    { x: 14.4, w: 0.65, zt: 0.7, zb: -0.9 },
  ];
  cam.fuselage(ctx, fuse, m.oliveLit, m.oliveMid, m.oliveDark, m.edge, 0.64);

  // 招牌机鼻 30mm GAU-8 七管加特林重炮 + 嘶吼火舌！
  cam.seg(ctx, [11.6, 0.3, -1.1], [17.8, 0.3, -1.2], m.darkSteel, 1.65);
  cam.seg(ctx, [12.0, 0.3, -0.8], [17.4, 0.3, -0.9], m.aluMid, 0.52);
  drawAirMuzzleFlash(ctx, cam, [18.4, 0.3, -1.2], fl, 3.8, '#ff7d24', '#fff9cf');

  // 近侧平尾 + 近侧 H 尾垂尾（严格立于平尾尖端！）+ 近侧高置涡扇吊舱
  cam.symPoly(ctx, hTail, 1, m.oliveLit, m.edge, 0.52);
  cam.poly(ctx, hFin(1), pal.mid, m.edge, 0.52);
  cam.poly(ctx, [
    [-14.7, 6.6, 3.4], [-14.8, 6.6, 5.4], [-11.2, 6.6, 5.2], [-11.0, 6.6, 3.2],
  ], pal.lit);
  drawPod(1);

  // 高凸钛合金装甲浴盆座舱盖
  cam.canopy(ctx, 2.4, 9.6, 1.3, 1.8, 4.1, m);

  // 近侧翼下反坦克导弹（画于翼下、弹头清晰探出翼前缘！）+ 近侧厚重平直主翼
  for (const my of [7.2, 9.6, 12.0]) {
    cam.seg(ctx, [1.0, my, -1.3], [6.8, my, -1.3], m.whiteTop, 1.18);
    cam.dot(ctx, [7.0, my, -1.3], 0.64, m.amber);
  }
  cam.symPoly(ctx, wingHalf, 1, m.oliveLit, m.edge, 0.62);
  cam.wingMark(ctx, 1.0, 9.2, -0.2, 2.4, pal, m, 1);
  drawAirMuzzleFlash(ctx, cam, [7.2, 9.6, -1.3], fl, 2.8);

  ctx.restore();
}

/* ===========================================================================
 * 4. E6 武装直升机（af_heli）：AH-64 阿帕奇（对称武器短翼 + 真 3D 水平主旋翼圆盘 + 长弓雷达球 + 链炮）
 * ======================================================================== */
function paintAttackHeli(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getAirMat(opts.dim);
  const fl = airFlight(opts, 'heli');
  // 武装直升机水平悬停：较低俯角 24° + 零侧倾，行进与攻击时真实机鼻前倾下压！
  const cam = createAirCam(airCamOpts({ cy: -13.2, yawDeg: 18, elevDeg: 24, rollDeg: 0 }, fl));

  const stubWing: ReadonlyArray<Vec3> = [
    [-2.4, 1.8, -0.5], [3.2, 1.8, -0.5], [2.4, 7.2, -1.1], [-1.8, 7.2, -1.1],
  ];

  ctx.save();
  ctx.scale(opts.facing, 1);
  airGroundShadow(ctx, 13.6, 10.4, opts.airborne, m, true);

  // 远侧翼下地狱火导弹（画于短翼下方）+ 远侧对称反坦克武器短翼
  cam.seg(ctx, [0.2, -5.8, -1.7], [5.2, -5.8, -1.7], m.whiteTop, 1.0);
  cam.dot(ctx, [5.4, -5.8, -1.7], 0.55, m.amber);
  cam.symPoly(ctx, stubWing, -1, m.oliveDark, m.edge, 0.48);
  // 远侧涡轴发动机舱 + 远起落架轮
  cam.poly(ctx, [[-4.4, -2.6, 2.2], [1.8, -2.6, 2.2], [1.8, -1.5, 0.6], [-4.4, -1.5, 0.6]], m.stealthDark, m.edge, 0.44);
  cam.seg(ctx, [2.8, -1.5, -1.8], [3.6, -2.4, -4.4], m.darkSteel, 0.78);
  cam.dot(ctx, [3.6, -2.4, -4.5], 1.1, m.darkSteel, m.edge, 0.36);

  // 细长尾梁 + 对称水平尾翼 + 垂尾 + 高速旋转尾桨
  const boom: ReadonlyArray<FuselageStation> = [
    { x: -16.0, w: 0.45, zt: 1.0, zb: -0.2 },
    { x: -10.5, w: 0.65, zt: 1.2, zb: -0.5 },
    { x: -5.0, w: 1.15, zt: 1.6, zb: -1.1 },
  ];
  cam.fuselage(ctx, boom, m.oliveLit, m.oliveMid, m.oliveDark, m.edge, 0.52);
  cam.symPoly(ctx, [[-15.4, 0.4, 0.6], [-13.0, 0.4, 0.6], [-13.4, 3.2, 0.6], [-15.2, 3.2, 0.6]], -1, m.oliveMid, m.edge, 0.4);
  cam.poly(ctx, [[-16.0, 0, 0.6], [-17.2, 0, 6.2], [-13.6, 0, 5.6], [-12.6, 0, 0.8]], pal.mid, m.edge, 0.52);
  cam.poly(ctx, [[-16.8, 0, 4.2], [-17.2, 0, 6.2], [-13.6, 0, 5.6], [-13.4, 0, 3.8]], pal.lit);
  cam.symPoly(ctx, [[-15.4, 0.4, 0.6], [-13.0, 0.4, 0.6], [-13.4, 3.2, 0.6], [-15.2, 3.2, 0.6]], 1, m.oliveLit, m.edge, 0.4);
  // 真 3D 旋转尾桨
  cam.dot(ctx, [-15.6, 0.9, 3.2], 2.1, m.propBlur, m.propRim, 0.48);
  if (fl.rotorPhase !== undefined) {
    const tr = fl.rotorPhase * 1.65;
    for (let k = 0; k < 2; k++) {
      const a = tr + k * (Math.PI / 2);
      const dx = Math.cos(a) * 1.68;
      const dz = Math.sin(a) * 1.68;
      cam.seg(ctx, [-15.6 - dx, 0.9, 3.2 - dz], [-15.6 + dx, 0.9, 3.2 + dz], k === 0 ? m.darkSteel : m.propRim, 0.68);
    }
  } else {
    cam.seg(ctx, [-16.6, 0.9, 1.8], [-14.6, 0.9, 4.6], m.darkSteel, 0.72);
  }

  // 棱角切削纵列双座武直机身
  const fuse: ReadonlyArray<FuselageStation> = [
    { x: -5.6, w: 1.45, zt: 2.3, zb: -1.5 },
    { x: 1.8, w: 1.85, zt: 2.6, zb: -1.9 },
    { x: 6.4, w: 1.65, zt: 2.2, zb: -1.8 },
    { x: 10.6, w: 1.15, zt: 1.0, zb: -1.4 },
    { x: 11.8, w: 0.65, zt: 0.3, zb: -0.9 },
  ];
  cam.fuselage(ctx, fuse, m.oliveLit, m.oliveMid, m.oliveDark, m.edge, 0.62);
  // 近侧涡轴发动机进气舱 + 近起落架轮
  cam.poly(ctx, [[-4.4, 1.5, 2.3], [1.8, 1.5, 2.3], [1.8, 2.7, 0.6], [-4.4, 2.7, 0.6]], m.stealthDark, m.edge, 0.46);
  cam.seg(ctx, [2.8, 1.5, -1.8], [3.6, 2.4, -4.4], m.darkSteel, 0.85);
  cam.dot(ctx, [3.6, 2.4, -4.5], 1.2, m.darkSteel, m.edge, 0.4);

  // 机鼻光电转塔 + 颌下 30mm 链炮 + 开火火光
  cam.dot(ctx, [11.6, 0, -0.4], 1.3, m.darkSteel, m.edge, 0.4);
  cam.dot(ctx, [12.3, 0, -0.4], 0.62, m.cyanGlow);
  drawAirSensorPulse(ctx, cam, [12.3, 0, -0.4], fl, opts.dim);
  cam.seg(ctx, [6.2, 0, -2.0], [11.6, 0, -3.2], m.darkSteel, 1.15);
  drawAirMuzzleFlash(ctx, cam, [12.1, 0, -3.3], fl, 2.8);

  // 阶梯纵列多面玻璃座舱盖
  cam.canopy(ctx, 1.2, 9.6, 1.35, 1.4, 3.7, m, { framed: true });

  // 近侧翼下火箭巢 + 地狱火导弹（真实挂于武器短翼下方！）+ 近侧武器短翼
  cam.poly(ctx, [[-0.4, 3.6, -1.3], [3.4, 3.6, -1.3], [3.4, 5.2, -2.5], [-0.4, 5.2, -2.5]], pal.lit, m.edge, 0.4);
  cam.seg(ctx, [0.2, 5.8, -1.7], [5.6, 5.8, -1.7], m.whiteTop, 1.18);
  cam.dot(ctx, [5.8, 5.8, -1.7], 0.62, m.amber);
  cam.symPoly(ctx, stubWing, 1, m.oliveLit, m.edge, 0.54);
  drawAirMuzzleFlash(ctx, cam, [6.2, 5.8, -1.7], fl, 2.6, '#ff7d24', '#fff6c8');

  // 核心视觉锚点：严格与机身平行的真 3D 巨幅四叶高速连续旋转主旋翼 + 长弓雷达球！
  cam.seg(ctx, [0.8, 0, 2.4], [0.8, 0, 7.6], m.darkSteel, 1.45);
  const rotorFill = opts.dim ? 'rgba(200, 210, 218, 0.16)' : 'rgba(225, 242, 255, 0.24)';
  cam.horizDisc(ctx, 0.8, 0, 6.8, 16.0, 16.0, rotorFill, m.propRim, 0.68);
  if (fl.rotorPhase !== undefined) {
    const rad = 15.85;
    const a1 = fl.rotorPhase;
    const a2 = fl.rotorPhase + Math.PI / 2;
    const aBlur = fl.rotorPhase - 0.22;
    cam.seg(ctx, [0.8 - Math.cos(aBlur) * rad, -Math.sin(aBlur) * rad, 6.84], [0.8 + Math.cos(aBlur) * rad, Math.sin(aBlur) * rad, 6.84], m.propRim, 0.72);
    cam.seg(ctx, [0.8 - Math.cos(a1) * rad, -Math.sin(a1) * rad, 6.85], [0.8 + Math.cos(a1) * rad, Math.sin(a1) * rad, 6.85], m.darkSteel, 1.15);
    cam.seg(ctx, [0.8 - Math.cos(a2) * rad, -Math.sin(a2) * rad, 6.85], [0.8 + Math.cos(a2) * rad, Math.sin(a2) * rad, 6.85], m.darkSteel, 1.15);
  } else {
    // 静态百科默认正交四叶主旋翼桨叶
    cam.seg(ctx, [0.8 - 15.4, -3.8, 6.85], [0.8 + 15.4, 3.8, 6.85], m.darkSteel, 1.15);
    cam.seg(ctx, [0.8 - 3.8, 15.4, 6.85], [0.8 + 3.8, -15.4, 6.85], m.darkSteel, 1.15);
  }
  // 轴顶长弓毫米波雷达扁盘
  cam.horizDisc(ctx, 0.8, 0, 8.2, 2.8, 2.8, m.oliveDark, m.edge, 0.48);
  cam.dot(ctx, [2.0, 0, 8.4], 0.6, m.cyanGlow);

  ctx.restore();
}

/* ===========================================================================
 * 5. E6 无人机（af_drone）：MQ-9 死神察打一体无人机（袖珍白机身无窗 + 极细长对称滑翔翼 + 对称 V 尾 + 尾推桨）
 * ======================================================================== */
function paintDrone(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getAirMat(opts.dim);
  const fl = airFlight(opts, 'drone');
  const cam = createAirCam(airCamOpts({ cy: -14.0, yawDeg: 18, elevDeg: 34, rollDeg: 7 }, fl));

  // MQ-9 极细长高展弦比滑翔机式白翼（左右完全镜像！）
  const wingHalf: ReadonlyArray<Vec3> = [
    [-1.4, 1.0, -0.2], [2.4, 1.1, -0.2], [-0.4, 16.2, 0.7], [-2.4, 16.2, 0.7],
  ];
  // 向上高张 63° 对称 V 尾（蝴蝶尾，在 3/4 视角下左右双尾翼清晰撑开成利落 V 字！）
  const vTail = (s: -1 | 1): ReadonlyArray<Vec3> => [
    [-12.4, s * 0.45, 0.5], [-9.2, s * 0.55, 0.5], [-11.4, s * 2.9, 5.9], [-14.0, s * 2.9, 5.9],
  ];
  const halfWing2D: ReadonlyArray<readonly [number, number]> = wingHalf.map(([x, y]) => [x, y]);

  ctx.save();
  ctx.scale(opts.facing, 1);
  cam.shadow(ctx, halfWing2D, -13.0, 13.4, 1.2, opts.airborne, m, 4.4);
  drawAirWingRibbons(ctx, cam, [[-2.4, -16.2, 0.7], [-2.4, 16.2, 0.7]], fl, opts.dim, 8.8);

  // 远侧翼下微型精确导弹（画于翼下、弹头探出翼前缘！）+ 远侧极细长白翼
  cam.seg(ctx, [0.0, -5.8, -0.9], [4.6, -5.8, -0.9], m.darkSteel, 0.92);
  cam.dot(ctx, [4.8, -5.8, -0.9], 0.5, m.orangeLit);
  drawAirMuzzleFlash(ctx, cam, [5.1, -5.8, -0.9], fl, 2.3);
  cam.symPoly(ctx, wingHalf, -1, m.whiteLit, m.edge, 0.5);
  cam.wingMark(ctx, 0.0, 9.4, 0.25, 1.85, pal, m, -1);

  // 远侧 V 尾 + 机尾推进式 3D 旋转螺旋桨
  cam.poly(ctx, vTail(-1), m.whiteLit, m.edge, 0.48);
  cam.propDisc(ctx, -13.6, 0, 0.2, 3.5, m, m.darkSteel);

  // 袖珍细长无窗银白无人侦察机身（标志性凸起卫通鼓包额头！）
  const fuse: ReadonlyArray<FuselageStation> = [
    { x: -13.0, w: 0.45, zt: 0.9, zb: -0.5 },
    { x: -5.0, w: 0.95, zt: 1.2, zb: -0.9 },
    { x: 4.5, w: 1.25, zt: 1.5, zb: -1.1 },
    { x: 9.2, w: 1.35, zt: 2.3, zb: -1.1 },
    { x: 12.2, w: 0.9, zt: 1.4, zb: -0.8 },
    { x: 13.6, w: 0.25, zt: 0.3, zb: -0.3 },
  ];
  cam.fuselage(ctx, fuse, m.whiteTop, m.whiteLit, m.stealthLit, m.edge, 0.56);
  cam.fuselageBand(ctx, fuse, -7.2, -4.6, pal.lit, pal.mid);

  // 机鼻下方发光青蓝全向光电侦察球 + 脉动扫描环
  cam.dot(ctx, [8.8, 0, -1.7], 1.45, m.darkSteel, m.edge, 0.42);
  cam.dot(ctx, [9.5, 0, -1.7], 0.72, m.cyanGlow);
  drawAirSensorPulse(ctx, cam, [9.5, 0, -1.7], fl, opts.dim);

  // 近侧 V 尾（阵营涂装）
  cam.poly(ctx, vTail(1), pal.lit, m.edge, 0.48);

  // 近侧翼下精确小导弹（挂于翼下、弹头清晰探出！）+ 近侧极细长白翼
  cam.seg(ctx, [0.0, 5.8, -0.9], [4.8, 5.8, -0.9], m.darkSteel, 1.0);
  cam.dot(ctx, [5.0, 5.8, -0.9], 0.55, m.orangeLit);
  cam.symPoly(ctx, wingHalf, 1, m.whiteTop, m.edge, 0.54);
  cam.wingMark(ctx, 0.0, 9.4, 0.25, 2.0, pal, m, 1);
  drawAirMuzzleFlash(ctx, cam, [5.3, 5.8, -0.9], fl, 2.5);

  ctx.restore();
}

/* ===========================================================================
 * 6. E6 战略轰炸机（af_strategic）：B-2 幽灵巨型隐身飞翼（严格镜像 W 形锯齿飞翼 + 无垂尾 + 对称进气道）
 * ======================================================================== */
function paintStrategicBomber(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getAirMat(opts.dim);
  const fl = airFlight(opts, 'heavy');
  // 38° 黄金俯角充分展露 B-2 震撼对称 W 形飞翼且不显过陡！
  const cam = createAirCam(airCamOpts({ cy: -14.4, yawDeg: 18, elevDeg: 38, rollDeg: 9 }, fl));

  // 半侧飞翼轮廓点（y >= 0），严格镜像生成完整 B-2 锯齿飞翼，绝无左右歪斜！
  const halfOutline2D: ReadonlyArray<readonly [number, number]> = [
    [12.4, 0],     // 飞翼尖鼻
    [-1.4, 18.2],  // 翼尖前缘
    [-6.0, 18.2],  // 翼尖后缘
    [-2.4, 12.6],  // 外锯齿凹角
    [-7.2, 8.2],   // 中锯齿尖角
    [-3.6, 4.0],   // 内锯齿凹角
    [-8.8, 0],     // 尾中海狸尾尖
  ];
  const fullOutline3D: Vec3[] = [
    [12.4, 0, 0.2],
    [-1.4, -18.2, 0],
    [-6.0, -18.2, 0],
    [-2.4, -12.6, 0],
    [-7.2, -8.2, 0],
    [-3.6, -4.0, 0],
    [-8.8, 0, 0],
    [-3.6, 4.0, 0],
    [-7.2, 8.2, 0],
    [-2.4, 12.6, 0],
    [-6.0, 18.2, 0],
    [-1.4, 18.2, 0],
  ];
  const leadingFacet: ReadonlyArray<Vec3> = [
    [12.0, 0, 0.25], [-1.2, 17.6, 0.05], [-3.4, 15.8, 0.05], [7.8, 0, 0.6],
  ];
  const intakeHalf: ReadonlyArray<Vec3> = [
    [1.0, 2.2, 1.3], [5.8, 2.2, 1.1], [4.2, 4.6, 0.8], [-0.4, 4.6, 0.9],
  ];

  ctx.save();
  ctx.scale(opts.facing, 1);
  // 与上方 B-2 飞翼形状完全同步的地面投影
  cam.shadow(ctx, halfOutline2D, -8.8, 12.4, 2.8, opts.airborne, m, 0);
  drawAirWingRibbons(ctx, cam, [[-6.0, -18.2, 0], [-6.0, 18.2, 0]], fl, opts.dim, 12.5);

  // 整体一体暗炭黑灰锯齿 W 形飞翼
  cam.poly(ctx, fullOutline3D, m.stealthDark, m.edge, 0.72);
  // 左右严格对称的前缘隐身受光折面带
  cam.symPoly(ctx, leadingFacet, -1, m.stealthShade);
  cam.symPoly(ctx, leadingFacet, 1, m.stealthMid);

  // 飞翼中部隆起机背脊块（西北受光）
  cam.poly(ctx, [
    [-7.6, 0, 0.5],
    [-1.8, -5.0, 0.9],
    [6.6, -2.4, 1.4],
    [11.8, 0, 0.4],
    [6.6, 2.4, 1.4],
    [-1.8, 5.0, 0.9],
  ], m.stealthShade, m.edgeSoft, 0.42);
  cam.poly(ctx, [
    [-4.8, 0, 1.0],
    [-0.6, -3.2, 1.35],
    [10.2, 0, 0.75],
    [-0.6, 2.0, 1.55],
  ], m.stealthMid);

  // 机背两侧严格对称锯齿埋入式进气道口 + 背部隐身低特征排气热流
  cam.symPoly(ctx, intakeHalf, -1, m.darkSteel, m.edge, 0.42);
  cam.symPoly(ctx, intakeHalf, 1, m.darkSteel, m.edge, 0.42);
  drawTurbofanShimmer(ctx, cam, -4.6, -3.4, 0.9, fl, opts.dim);
  drawTurbofanShimmer(ctx, cam, -4.6, 3.4, 0.9, fl, opts.dim);

  // B-2 招牌四窗折面流线驾驶舱风挡（青金微光）
  cam.poly(ctx, [
    [5.6, -1.8, 1.4], [10.0, 0, 1.0], [5.6, 1.8, 1.4], [4.2, 0, 1.75],
  ], m.glassDark, m.edge, 0.48);
  cam.poly(ctx, [
    [6.4, -1.2, 1.45], [9.2, 0, 1.15], [6.4, 1.2, 1.45], [5.4, 0, 1.7],
  ], m.cyanGlow);

  // 左右翼面严格对称低可视隐身折角翼标
  cam.wingMark(ctx, -1.4, 11.4, 0.1, 2.6, pal, m, -1);
  cam.wingMark(ctx, -1.4, 11.4, 0.1, 2.8, pal, m, 1);

  ctx.restore();
}

/* ===========================================================================
 * 7. E6 预警机（af_awacs）：E-3 望楼/空警-2000（纯白四发后掠对称大机翼 + 机背 3D 旋转雷达圆盘 + 指挥波弧）
 * ======================================================================== */
function paintAwacs(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getAirMat(opts.dim);
  const fl = airFlight(opts, 'heavy');
  const cam = createAirCam(airCamOpts({ cy: -14.4, yawDeg: 18, elevDeg: 34, rollDeg: 7 }, fl));

  // 真正对称的大后掠喷气客机主翼（左右翼一致向后掠！）
  const wingHalf: ReadonlyArray<Vec3> = [
    [-3.6, 2.0, -0.7], [5.2, 2.1, -0.7], [-4.0, 17.0, 0.6], [-7.8, 17.0, 0.6],
  ];
  const hTail: ReadonlyArray<Vec3> = [
    [-16.8, 0.6, 0.7], [-12.4, 0.9, 0.7], [-15.2, 6.8, 1.0], [-18.0, 6.8, 1.0],
  ];
  const drawJetPod = (ex: number, ey: number, ez: number, near: boolean) => {
    const r = near ? 0.95 : 0.85;
    drawTurbofanShimmer(ctx, cam, ex - 4.4, ey, ez, fl, opts.dim);
    cam.poly(ctx, [
      [ex - 4.4, ey - r, ez + 0.75],
      [ex + 1.0, ey - r, ez + 0.75],
      [ex + 1.0, ey + r, ez - 0.75],
      [ex - 4.4, ey + r, ez - 0.75],
    ], near ? m.stealthMid : m.stealthShade, m.edge, 0.44);
    cam.dot(ctx, [ex + 1.1, ey, ez], r * 0.85, m.darkSteel);
  };
  const halfWing2D: ReadonlyArray<readonly [number, number]> = wingHalf.map(([x, y]) => [x, y]);

  ctx.save();
  ctx.scale(opts.facing, 1);
  cam.shadow(ctx, halfWing2D, -16.6, 15.4, 2.0, opts.airborne, m, 6.6);
  drawAirWingRibbons(ctx, cam, [[-7.8, -17.0, 0.6], [-7.8, 17.0, 0.6]], fl, opts.dim, 11.5);

  // 远翼双喷气吊舱（挂于翼下、进气口探出翼前缘！）+ 远侧大后掠翼 + 折角翼标
  drawJetPod(3.4, -11.4, -0.7, false);
  drawJetPod(6.8, -6.4, -1.2, false);
  cam.symPoly(ctx, wingHalf, -1, m.whiteLit, m.edge, 0.56);
  cam.wingMark(ctx, -3.4, 12.2, 0.25, 2.2, pal, m, -1);

  // 远侧后掠平尾
  cam.symPoly(ctx, hTail, -1, m.whiteLit, m.edge, 0.48);

  // 洁白大客机四发喷气机身
  const fuse: ReadonlyArray<FuselageStation> = [
    { x: -16.6, w: 0.7, zt: 1.6, zb: -0.8 },
    { x: -9.5, w: 1.65, zt: 2.1, zb: -1.5 },
    { x: 4.5, w: 2.05, zt: 2.3, zb: -1.9 },
    { x: 12.4, w: 1.75, zt: 1.9, zb: -1.6 },
    { x: 15.6, w: 0.55, zt: 0.5, zb: -0.7 },
  ];
  cam.fuselage(ctx, fuse, m.whiteTop, m.whiteLit, m.stealthLit, m.edge, 0.62);
  // 机身长条阵营指挥腰线 + 黑框驾驶舱风挡
  cam.seg(ctx, [-14.0, 1.5, 0.3], [12.0, 1.7, 0.1], pal.lit, 1.25);
  cam.canopy(ctx, 9.6, 13.8, 1.35, 1.1, 2.3, m, { dark: true });

  // 近侧后掠平尾 + 后掠高垂尾（带阵营旗带）
  cam.symPoly(ctx, hTail, 1, m.whiteTop, m.edge, 0.5);
  cam.poly(ctx, [
    [-16.4, 0, 1.1], [-19.4, 0, 8.8], [-15.0, 0, 8.4], [-11.0, 0, 1.4],
  ], m.whiteTop, m.edge, 0.54);
  cam.poly(ctx, [
    [-18.6, 0, 6.4], [-19.4, 0, 8.8], [-15.0, 0, 8.4], [-14.0, 0, 6.2],
  ], pal.lit);

  // 近侧双涡扇吊舱（挂于翼下、进气口清晰探出翼前缘！）+ 近侧后掠大翼 + 折角翼标
  drawJetPod(6.8, 6.4, -1.2, true);
  drawJetPod(3.4, 11.4, -0.7, true);
  cam.symPoly(ctx, wingHalf, 1, m.whiteTop, m.edge, 0.6);
  cam.wingMark(ctx, -3.4, 12.2, 0.25, 2.4, pal, m, 1);

  // 核心一眼地标：机背双支柱托起的真 3D 连续匀速旋转预警雷达圆盘（Rotodome）+ 动态青蓝指挥扫描波弧！
  cam.seg(ctx, [-4.4, -1.2, 2.1], [-3.4, -1.0, 6.8], m.stealthShade, 1.35);
  cam.seg(ctx, [-4.4, 1.2, 2.1], [-3.4, 1.0, 6.8], m.stealthShade, 1.35);
  cam.horizDisc(ctx, -3.0, 0, 6.6, 6.4, 5.8, m.stealthDark, m.edge, 0.54);
  cam.horizDisc(ctx, -3.0, 0, 7.6, 6.2, 5.6, m.whiteTop, m.edge, 0.56);
  if (fl.rotorPhase !== undefined) {
    const a = fl.rotorPhase;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const rx = 5.4;
    const ry = 4.9;
    // 真 3D 旋转相控阵天线阵列条
    cam.seg(ctx, [-3.0 - ca * rx, -sa * ry, 7.7], [-3.0 + ca * rx, sa * ry, 7.7], m.cyanGlow, 1.65);
    // 随雷达盘同步旋转的两侧阵营标记块
    for (const s of [-1, 1] as const) {
      const mx = -3.0 + (-sa * s) * 4.2;
      const my = (ca * s) * 3.8;
      cam.dot(ctx, [mx, my, 7.7], 1.0, pal.lit);
    }
  } else {
    // 静态百科默认相控阵天线阵列条与阵营前缘标块
    cam.seg(ctx, [-8.4, 0, 7.7], [2.4, 0, 7.7], m.cyanGlow, 1.65);
    cam.poly(ctx, [
      [-4.2, -5.0, 7.7], [-1.8, -5.0, 7.7], [-1.8, -3.4, 7.7], [-4.2, -3.4, 7.7],
    ], pal.lit);
    cam.poly(ctx, [
      [-4.2, 3.4, 7.7], [-1.8, 3.4, 7.7], [-1.8, 5.0, 7.7], [-4.2, 5.0, 7.7],
    ], pal.lit);
  }
  // 向外扩散的青蓝雷达指挥波纹
  const [rcx, rcy] = cam.pt(-3.0, 0, 7.9);
  drawAwacsPulseWaves(ctx, rcx, rcy, fl, opts.dim);

  ctx.restore();
}

/* ===========================================================================
 * 8. E6 电子战机（af_ew）：EA-18G 咆哮者深蓝双座电子战机（对称后掠翼 + 翼尖接收荚 + 三座白橘干扰吊舱 + 电磁波）
 * ======================================================================== */
function paintEwJet(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getAirMat(opts.dim);
  const fl = airFlight(opts, 'jet');
  const cam = createAirCam(airCamOpts({ cy: -14.0, yawDeg: 18, elevDeg: 34, rollDeg: 7 }, fl));

  // EA-18G 对称微后掠梯形舰载翼
  const wingHalf: ReadonlyArray<Vec3> = [
    [-4.6, 1.9, 0.0], [5.0, 1.9, 0.0], [-1.2, 13.4, 0.0], [-6.2, 13.4, 0.0],
  ];
  const hTail: ReadonlyArray<Vec3> = [
    [-13.4, 1.4, -0.1], [-8.4, 1.6, -0.1], [-11.2, 6.4, -0.2], [-14.0, 6.2, -0.2],
  ];
  const vTail = (s: -1 | 1): ReadonlyArray<Vec3> => [
    [-12.4, s * 1.8, 0.8], [-14.2, s * 3.0, 6.0], [-10.8, s * 3.0, 5.6], [-8.0, s * 1.8, 1.0],
  ];
  const vTailCap = (s: -1 | 1): ReadonlyArray<Vec3> => [
    [-13.7, s * 2.7, 4.4], [-14.2, s * 3.0, 6.0], [-10.8, s * 3.0, 5.6], [-10.2, s * 2.7, 4.2],
  ];
  const drawJamPod = (x: number, y: number, z: number) => {
    cam.poly(ctx, [
      [x - 4.0, y - 0.75, z + 0.65],
      [x + 2.8, y - 0.75, z + 0.65],
      [x + 4.2, y, z],
      [x + 2.8, y + 0.75, z - 0.65],
      [x - 4.0, y + 0.75, z - 0.65],
    ], m.whiteTop, m.edge, 0.44);
    cam.poly(ctx, [
      [x + 1.6, y - 0.65, z + 0.55],
      [x + 4.2, y, z],
      [x + 1.6, y + 0.65, z - 0.55],
    ], m.orangeLit);
  };
  const halfWing2D: ReadonlyArray<readonly [number, number]> = wingHalf.map(([x, y]) => [x, y]);

  ctx.save();
  ctx.scale(opts.facing, 1);
  cam.shadow(ctx, halfWing2D, -13.6, 15.8, 1.9, opts.airborne, m, 6.2);
  drawAirWingRibbons(ctx, cam, [[-6.2, -13.4, 0.0], [-6.2, 13.4, 0.0]], fl, opts.dim, 11.2);

  cam.jetFlame(ctx, -13.6, -1.1, 0, 6.0, 1.7, m, true);
  cam.jetFlame(ctx, -13.6, 1.1, 0, 6.2, 1.8, m, true);

  // 远翼下 ALQ-99 干扰吊舱（画于翼下、白橘弹头探出翼前缘！）+ 远侧机翼 + 翼尖接收荚
  drawJamPod(2.6, -7.2, -1.4);
  drawAirMuzzleFlash(ctx, cam, [6.8, -7.2, -1.4], fl, 2.5, '#9d84ff', '#e4ffff');
  cam.symPoly(ctx, wingHalf, -1, m.navyMid, m.edge, 0.56);
  cam.wingMark(ctx, -1.8, 8.2, 0.02, 2.2, pal, m, -1);
  // 远翼尖电子接收荚（与近翼尖完全对称！）
  cam.poly(ctx, [
    [-7.2, -14.2, 0.4], [0.4, -14.2, 0.4], [0.4, -13.1, -0.4], [-7.2, -13.1, -0.4],
  ], m.whiteTop, m.edge, 0.42);
  cam.symPoly(ctx, hTail, -1, m.navyMid, m.edge, 0.48);
  cam.poly(ctx, vTail(-1), m.navyDark, m.edge, 0.48);
  cam.poly(ctx, vTailCap(-1), pal.mid);

  // 机腹中央 ALQ-99 干扰吊舱 #1
  drawJamPod(1.6, 0, -2.5);

  // 深海军蓝灰双座电子战机身
  const fuse: ReadonlyArray<FuselageStation> = [
    { x: -13.6, w: 1.9, zt: 1.3, zb: -1.1 },
    { x: -4.8, w: 2.15, zt: 1.7, zb: -1.4 },
    { x: 5.4, w: 2.0, zt: 1.8, zb: -1.4 },
    { x: 11.2, w: 1.25, zt: 1.25, zb: -1.0 },
    { x: 15.8, w: 0.25, zt: 0.3, zb: -0.25 },
  ];
  cam.fuselage(ctx, fuse, m.navyLit, m.navyMid, m.navyDark, m.edge, 0.62);

  // 近侧平尾 + 近侧外倾双垂尾
  cam.symPoly(ctx, hTail, 1, m.navyLit, m.edge, 0.5);
  cam.poly(ctx, vTail(1), m.navyLit, m.edge, 0.52);
  cam.poly(ctx, vTailCap(1), pal.lit);

  // 加长双座电子战官座舱盖
  cam.canopy(ctx, 0.6, 9.6, 1.25, 1.6, 3.8, m, { framed: true });

  // 近侧翼下 ALQ-99 干扰吊舱（画于翼下、白橘端头清晰探出翼前缘！）+ 近侧机翼 + 翼尖大接收荚
  drawJamPod(2.6, 7.2, -1.4);
  cam.symPoly(ctx, wingHalf, 1, m.navyLit, m.edge, 0.6);
  cam.wingMark(ctx, -1.8, 8.2, 0.02, 2.4, pal, m, 1);
  cam.poly(ctx, [
    [-7.2, 13.1, 0.4], [0.4, 13.1, 0.4], [0.4, 14.2, -0.4], [-7.2, 14.2, -0.4],
  ], m.whiteLit, m.edge, 0.44);
  drawAirMuzzleFlash(ctx, cam, [6.8, 7.2, -1.4], fl, 2.7, '#9d84ff', '#e4ffff');

  // 向外发射的动态青紫/青蓝电磁干扰压制脉冲波纹
  const [ex, ey] = cam.pt(7.0, 5.2, -0.6);
  drawEwPulseWaves(ctx, ex, ey, fl, opts.dim);

  ctx.restore();
}

/* ===========================================================================
 * 9. E6 重型运输机（af_heavy_transport）：C-17/运-20 战略重运（鲸腹高单翼 + 对称大后掠四发翼 + 翼梢小翼 + T 形高尾）
 * ======================================================================== */
function paintHeavyTransport(ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts): void {
  const m = getAirMat(opts.dim);
  const fl = airFlight(opts, 'heavy');
  const cam = createAirCam(airCamOpts({ cy: -14.2, yawDeg: 18, elevDeg: 34, rollDeg: 7 }, fl));

  // C-17 / 运-20 标志性高位微下反大后掠机翼（左右严格对称向后掠！）
  const wingHalf: ReadonlyArray<Vec3> = [
    [-3.4, 2.2, 2.5], [6.0, 2.2, 2.5], [-3.4, 17.6, 1.3], [-7.8, 17.6, 1.3],
  ];
  const winglet = (s: -1 | 1): ReadonlyArray<Vec3> => [
    [-7.8, s * 17.6, 1.3], [-3.8, s * 17.6, 1.3], [-6.0, s * 18.4, 4.1], [-9.0, s * 18.4, 4.0],
  ];
  const tTailHalf: ReadonlyArray<Vec3> = [
    [-20.0, 0, 10.2], [-15.2, 0, 10.2], [-18.2, 7.6, 10.0], [-21.4, 7.6, 10.0],
  ];
  const drawTurbofan = (ex: number, ey: number, ez: number, near: boolean) => {
    const r = near ? 1.15 : 1.0;
    drawTurbofanShimmer(ctx, cam, ex - 4.4, ey, ez, fl, opts.dim);
    cam.poly(ctx, [
      [ex - 4.4, ey - r, ez + 0.9],
      [ex + 1.4, ey - r, ez + 0.9],
      [ex + 1.4, ey + r, ez - 0.9],
      [ex - 4.4, ey + r, ez - 0.9],
    ], near ? m.stealthMid : m.stealthShade, m.edge, 0.48);
    cam.poly(ctx, [
      [ex - 0.4, ey - r, ez + 0.9],
      [ex + 1.4, ey - r, ez + 0.9],
      [ex + 1.4, ey + r, ez - 0.9],
      [ex - 0.4, ey + r, ez - 0.9],
    ], pal.lit);
    cam.dot(ctx, [ex + 1.5, ey, ez], r * 0.88, m.darkSteel);
  };
  const halfWing2D: ReadonlyArray<readonly [number, number]> = wingHalf.map(([x, y]) => [x, y]);

  ctx.save();
  ctx.scale(opts.facing, 1);
  cam.shadow(ctx, halfWing2D, -16.4, 15.2, 2.5, opts.airborne, m, 7.2);
  drawAirWingRibbons(ctx, cam, [[-9.0, -18.4, 4.0], [-9.0, 18.4, 4.0]], fl, opts.dim, 12.0);

  // 远侧两台粗大涡扇吊舱（真实吊挂于高单翼下方、进气口探出前缘！）+ 远侧高单翼 + 远翼梢小翼
  drawTurbofan(3.4, -11.6, 0.0, false);
  drawTurbofan(7.0, -6.4, 0.4, false);
  cam.symPoly(ctx, wingHalf, -1, m.stealthMid, m.edge, 0.58);
  cam.poly(ctx, winglet(-1), pal.mid, m.edge, 0.42);
  cam.wingMark(ctx, -3.2, 13.0, 1.7, 2.3, pal, m, -1);

  // 极其肥大圆润的战略重运“鲸鱼”巨腹机身
  const fuse: ReadonlyArray<FuselageStation> = [
    { x: -16.4, w: 0.95, zt: 2.2, zb: -0.2 },
    { x: -10.5, w: 2.15, zt: 2.7, zb: -2.0 },
    { x: 4.0, w: 2.6, zt: 2.9, zb: -2.7 },
    { x: 11.6, w: 2.2, zt: 2.4, zb: -2.3 },
    { x: 14.6, w: 1.25, zt: 1.2, zb: -1.6 },
    { x: 15.4, w: 0.55, zt: 0.3, zb: -0.8 },
  ];
  cam.fuselage(ctx, fuse, m.stealthLit, m.stealthMid, m.stealthShade, m.edge, 0.66);
  // 侧起落架大整流鼓包 + 后货舱尾门跳板缝 + 阵营宽带 + 高位驾驶舱风挡
  cam.poly(ctx, [[-3.8, 2.3, -1.0], [5.4, 2.3, -1.0], [4.8, 3.1, -2.8], [-4.2, 3.1, -2.8]], m.stealthMid, m.edge, 0.48);
  cam.seg(ctx, [-14.2, 1.4, 0.4], [-8.8, 2.1, -1.8], m.edge, 0.62);
  cam.fuselageBand(ctx, fuse, -9.8, -6.6, pal.lit, pal.mid);
  cam.canopy(ctx, 9.2, 13.6, 1.65, 1.3, 2.7, m, { dark: true });

  // 核心一眼地标：超高威猛的 C-17 / 运-20 T 形垂尾（顶置对称后掠水平平尾！）
  cam.poly(ctx, [
    [-16.2, 0, 1.6], [-20.0, 0, 10.2], [-15.0, 0, 10.2], [-10.0, 0, 2.2],
  ], m.stealthLit, m.edge, 0.6);
  cam.poly(ctx, [
    [-18.8, 0, 7.2], [-20.0, 0, 10.2], [-15.0, 0, 10.2], [-13.6, 0, 7.4],
  ], pal.lit);
  // T 尾正顶部的左右严格对称后掠平尾！
  cam.symPoly(ctx, tTailHalf, -1, m.stealthMid, m.edge, 0.54);
  cam.symPoly(ctx, tTailHalf, 1, m.stealthLit, m.edge, 0.56);

  // 近侧两台大型高涵道比涡扇吊舱（真实吊挂于高单翼下方、进气口清晰探出前缘！）+ 近侧高单翼 + 翼梢小翼
  drawTurbofan(7.0, 6.4, 0.4, true);
  drawTurbofan(3.4, 11.6, 0.0, true);
  cam.symPoly(ctx, wingHalf, 1, m.stealthLit, m.edge, 0.64);
  cam.poly(ctx, winglet(1), pal.lit, m.edge, 0.44);
  cam.wingMark(ctx, -3.2, 13.0, 1.7, 2.6, pal, m, 1);
  drawAirMuzzleFlash(ctx, cam, [11.0, 2.4, 0.0], fl, 2.5);

  ctx.restore();
}

export const AIR_E6_UNIT_SPECS: Record<string, Era1UnitSpec> = {
  af_jet: { paint: paintJetFighter, ringRx: 12.6, ringRy: 5.0, barY: 4.6, hitTop: 28 },
  af_stealth: { paint: paintStealthFighter, ringRx: 12.8, ringRy: 5.0, barY: 4.6, hitTop: 27 },
  af_attack_jet: { paint: paintAttackJet, ringRx: 13.4, ringRy: 5.2, barY: 4.6, hitTop: 29 },
  af_heli: { paint: paintAttackHeli, ringRx: 13.2, ringRy: 5.2, barY: 4.6, hitTop: 27 },
  af_drone: { paint: paintDrone, ringRx: 12.4, ringRy: 4.8, barY: 4.6, hitTop: 29 },
  af_strategic: { paint: paintStrategicBomber, ringRx: 15.4, ringRy: 6.0, barY: 4.6, hitTop: 31 },
  af_awacs: { paint: paintAwacs, ringRx: 14.8, ringRy: 5.6, barY: 4.6, hitTop: 31 },
  af_ew: { paint: paintEwJet, ringRx: 13.0, ringRy: 5.2, barY: 4.6, hitTop: 28 },
  af_heavy_transport: { paint: paintHeavyTransport, ringRx: 15.2, ringRy: 5.8, barY: 4.6, hitTop: 32 },
};
