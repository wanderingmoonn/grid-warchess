/**
 * 空军扩展（`air`）斜俯视 3D 微缩美术公共材质与真 3D 等轴/透视航空绘图原语。
 *
 * 视觉规范：
 * - 全部飞行单位基于统一右手 3D 机体坐标系（`x` 前向机鼻、`y` 右翼/近翼、`z` 竖直向上）
 *   经 `createAirCam()` 投影至斜俯视战棋视角，从数学上保证左右主翼、平尾、垂尾、发舱、
 *   外挂与折角翼标 **100% 严格对称** 与 **自然近大远小透视**；
 * - 地面投影（`cam.shadow` / `airGroundShadow`）精确落在 `y = 10.2`（与核心引擎空中定位虚线环重合），
 *   与上方机体翼展/后掠轮廓一一对应；
 * - 翼面识别徽统一使用投影至 3D 翼面的 `cam.wingMark` 几何折角翼标 `>`，完全规避圆盘/红白圆点误视；
 * - 时代材质演进：E4 亚麻帆布与木桁架 → E5 二战拉丝银铝/橄榄迷彩/深海蓝海军涂装 →
 *   E6 现代冷灰隐身折面/青蓝传感器/橘红尾焰加力。
 */

import type { TeamClothPalette } from './angled-units.ts';

export type Vec3 = readonly [number, number, number];
export type Vec2 = readonly [number, number];

export interface AirMat {
  edge: string;
  edgeSoft: string;
  canvasLit: string;
  canvasMid: string;
  canvasShade: string;
  woodLit: string;
  woodMid: string;
  woodDark: string;
  aluLit: string;
  aluMid: string;
  aluShade: string;
  oliveLit: string;
  oliveMid: string;
  oliveDark: string;
  camoBrown: string;
  navyLit: string;
  navyMid: string;
  navyDark: string;
  stealthLit: string;
  stealthMid: string;
  stealthShade: string;
  stealthDark: string;
  whiteTop: string;
  whiteLit: string;
  darkSteel: string;
  gunMetal: string;
  glassLit: string;
  glassMid: string;
  glassDark: string;
  brassLit: string;
  amber: string;
  orangeLit: string;
  cyanGlow: string;
  propBlur: string;
  propRim: string;
  shadow: string;
}

export function getAirMat(dim: boolean): AirMat {
  return {
    edge: dim ? 'rgba(34, 35, 36, 0.62)' : 'rgba(20, 23, 28, 0.80)',
    edgeSoft: dim ? 'rgba(38, 39, 40, 0.42)' : 'rgba(26, 30, 36, 0.48)',
    canvasLit: dim ? '#d2cec4' : '#f4ecd8',
    canvasMid: dim ? '#b5b0a4' : '#d8ccb0',
    canvasShade: dim ? '#8d887c' : '#ab9d7e',
    woodLit: dim ? '#9e9486' : '#ba854d',
    woodMid: dim ? '#7c7368' : '#895b2e',
    woodDark: dim ? '#524c44' : '#523419',
    aluLit: dim ? '#cfd4d8' : '#e8eff5',
    aluMid: dim ? '#a6acb2' : '#bcc8d4',
    aluShade: dim ? '#7b8188' : '#8595a4',
    oliveLit: dim ? '#8c9484' : '#7b8d5c',
    oliveMid: dim ? '#6d7466' : '#586942',
    oliveDark: dim ? '#4b5046' : '#3a472b',
    camoBrown: dim ? '#7a7066' : '#7a593d',
    navyLit: dim ? '#728292' : '#4a729a',
    navyMid: dim ? '#546170' : '#2e5074',
    navyDark: dim ? '#39424d' : '#1c334c',
    stealthLit: dim ? '#b8bec4' : '#cfd8e2',
    stealthMid: dim ? '#8d949c' : '#94a2b0',
    stealthShade: dim ? '#646a70' : '#617080',
    stealthDark: dim ? '#42474c' : '#3b4652',
    whiteTop: dim ? '#d8dade' : '#f7f9fc',
    whiteLit: dim ? '#bec2c6' : '#dfe6ee',
    darkSteel: dim ? '#3a3d40' : '#262c33',
    gunMetal: dim ? '#565a5e' : '#4a535e',
    glassLit: dim ? '#96aebc' : '#8ae0ff',
    glassMid: dim ? '#6b8494' : '#469bc4',
    glassDark: dim ? '#485a66' : '#275978',
    brassLit: dim ? '#c7bfaa' : '#f0d276',
    amber: dim ? '#c4b589' : '#f2c14e',
    orangeLit: dim ? '#b88f74' : '#f28735',
    cyanGlow: dim ? '#8ca8b0' : '#5be0f5',
    propBlur: dim ? 'rgba(205, 212, 218, 0.34)' : 'rgba(235, 246, 255, 0.50)',
    propRim: dim ? 'rgba(120, 126, 132, 0.42)' : 'rgba(92, 108, 124, 0.52)',
    shadow: 'rgba(16, 22, 28, 0.24)',
  };
}

export function apoly(
  ctx: CanvasRenderingContext2D,
  pts: ReadonlyArray<Vec2>,
  fill: string,
  stroke?: string,
  lw = 0.54,
): void {
  if (pts.length < 2) return;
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

export function aseg(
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

export function acircle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  fill: string,
  stroke?: string,
  lw = 0.5,
): void {
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
}

/* ===========================================================================
 * 真 3D 航空等轴/微透视投影引擎（保证左右翼 100% 几何对称 + 平尾与主翼平行 + 近大远小）
 *
 * 局部机体坐标：
 * - x：机身纵向（+x 机鼻，-x 机尾）
 * - y：翼展横向（+y 右翼/近翼，-y 左翼/远翼；对称构件只需定义 y >= 0 即可自动镜像）
 * - z：竖直高度（+z 背脊/垂尾/上翼，-z 机腹/起落架/外挂）
 * ======================================================================== */

export interface AirCamOpts {
  cx?: number;
  cy?: number;
  /** 航向偏航角（度），默认 18° 朝右上微斜，贴合等轴棋盘走向 */
  yawDeg?: number;
  /** 相机俯角（度），默认 40° */
  elevDeg?: number;
  /** 机翼朝观察者侧倾角（度），默认 10° 充分展露翼面与机背 */
  rollDeg?: number;
  /** 机身俯仰角（度），正值抬头、负值俯冲（如斯图卡 -10°） */
  pitchDeg?: number;
  /** 微透视焦距（越小近大远小越强；135 时近翼比远翼自然大 ~11%） */
  focal?: number;
  /** 动画螺旋桨旋转相位（弧度；缺省时绘制原静态残影桨叶） */
  propPhase?: number;
  /** 动画喷气加力长度倍率（1 = 原长） */
  flameScale?: number;
  /** 动画喷气加力高频抖动（-1..1） */
  flameFlicker?: number;
}

export interface FuselageStation {
  /** 纵向位置 */
  x: number;
  /** 半宽（y 方向） */
  w: number;
  /** 背脊顶高（+z） */
  zt: number;
  /** 机腹底高（-z） */
  zb: number;
}

export interface AirCam {
  /** 将机体 3D 坐标 (x, y, z) 投影至画布 2D 坐标 */
  pt(x: number, y: number, z: number): Vec2;
  /** 返回深度缩放系数（供线宽/圆点自适应近大远小） */
  scaleAt(x: number, y: number, z: number): number;
  /** 将 3D 轮廓拍平投影到地面阴影平面（y = 10.2 / 1.8） */
  groundPt(x: number, y: number, airborne: boolean): Vec2;
  /** 绘制 3D 多边形 */
  poly(ctx: CanvasRenderingContext2D, pts: ReadonlyArray<Vec3>, fill: string, stroke?: string, lw?: number): void;
  /** 按 side（-1 远翼 / +1 近翼）对称镜像 y 并绘制 3D 多边形 */
  symPoly(
    ctx: CanvasRenderingContext2D,
    pts: ReadonlyArray<Vec3>,
    side: -1 | 1,
    fill: string,
    stroke?: string,
    lw?: number,
  ): void;
  /** 绘制 3D 线段 */
  seg(ctx: CanvasRenderingContext2D, p0: Vec3, p1: Vec3, stroke: string, lw: number): void;
  /** 绘制 3D 圆点（按深度自适应半径） */
  dot(ctx: CanvasRenderingContext2D, p: Vec3, r: number, fill: string, stroke?: string, lw?: number): void;
  /** 绘制平铺于 3D 翼面上的战术折角翼标（>） */
  wingMark(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    z: number,
    size: number,
    pal: TeamClothPalette,
    m: AirMat,
    side?: -1 | 1,
  ): void;
  /** 绘制垂直于机头前向轴（y-z 平面）的 3D 旋转螺旋桨圆盘 */
  propDisc(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    z: number,
    r: number,
    m: AirMat,
    spinnerColor?: string,
  ): void;
  /** 绘制平行于机体水平面（x-y 平面）的 3D 圆盘（用于直升机旋翼 / 预警机雷达罩） */
  horizDisc(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    fill: string,
    stroke?: string,
    lw?: number,
  ): void;
  /** 绘制真实 3D 圆柱/折面立体机身（自动 NW 受光亮面 + SE 背光暗腹） */
  fuselage(
    ctx: CanvasRenderingContext2D,
    stations: ReadonlyArray<FuselageStation>,
    lit: string,
    mid: string,
    shade: string,
    edge: string,
    lw?: number,
  ): void;
  /** 在机身横截面区间 [x0, x1] 上包覆一条环绕涂装带（机头色环/识别条/迷彩段） */
  fuselageBand(
    ctx: CanvasRenderingContext2D,
    stations: ReadonlyArray<FuselageStation>,
    x0: number,
    x1: number,
    lit: string,
    shade?: string,
    edge?: string,
    lw?: number,
  ): void;
  /** 绘制 3D 机身背脊气泡/框架座舱盖 */
  canopy(
    ctx: CanvasRenderingContext2D,
    x0: number,
    x1: number,
    halfW: number,
    zBase: number,
    zTop: number,
    m: AirMat,
    opts?: { framed?: boolean; gold?: boolean; dark?: boolean },
  ): void;
  /** 绘制沿 -x 轴喷射的 3D 喷气加力尾焰 */
  jetFlame(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    z: number,
    len: number,
    w: number,
    m: AirMat,
    blueCore?: boolean,
  ): void;
  /** 绘制与 3D 机翼完全同步的地面剪影阴影 */
  shadow(
    ctx: CanvasRenderingContext2D,
    halfWingPts: ReadonlyArray<readonly [number, number]>,
    fuseTailX: number,
    fuseNoseX: number,
    fuseHalfW: number,
    airborne: boolean,
    m: AirMat,
    tailHalfSpan?: number,
  ): void;
}

function sampleStation(stations: ReadonlyArray<FuselageStation>, x: number): FuselageStation {
  if (x <= stations[0]!.x) return stations[0]!;
  const last = stations[stations.length - 1]!;
  if (x >= last.x) return last;
  for (let i = 0; i < stations.length - 1; i++) {
    const a = stations[i]!;
    const b = stations[i + 1]!;
    if (x >= a.x && x <= b.x) {
      const t = b.x === a.x ? 0 : (x - a.x) / (b.x - a.x);
      return {
        x,
        w: a.w + (b.w - a.w) * t,
        zt: a.zt + (b.zt - a.zt) * t,
        zb: a.zb + (b.zb - a.zb) * t,
      };
    }
  }
  return last;
}

export function createAirCam(opts: AirCamOpts = {}): AirCam {
  const cx = opts.cx ?? 0;
  const cy = opts.cy ?? -14.2;
  const yaw = ((opts.yawDeg ?? 18) * Math.PI) / 180;
  const elev = ((opts.elevDeg ?? 34) * Math.PI) / 180;
  const roll = ((opts.rollDeg ?? 7) * Math.PI) / 180;
  const pitch = ((opts.pitchDeg ?? 0) * Math.PI) / 180;
  const focal = opts.focal ?? 135;

  const cYaw = Math.cos(yaw);
  const sYaw = Math.sin(yaw);
  const cElev = Math.cos(elev);
  const sElev = Math.sin(elev);
  const cRoll = Math.cos(roll);
  const sRoll = Math.sin(roll);
  const cPitch = Math.cos(pitch);
  const sPitch = Math.sin(pitch);

  const projectRaw = (x: number, y: number, z: number): readonly [number, number, number] => {
    // 1. 俯仰（+pitch 机鼻上仰）
    const x1 = x * cPitch - z * sPitch;
    const y1 = y;
    const z1 = x * sPitch + z * cPitch;
    // 2. 侧倾（+roll 右/近翼微压低，展露顶面）
    const x2 = x1;
    const y2 = y1 * cRoll + z1 * sRoll;
    const z2 = -y1 * sRoll + z1 * cRoll;
    // 3. 航向偏航至世界坐标 (X 右, Y 景深向内, Z 竖直向上)
    const wx = x2 * cYaw + y2 * sYaw;
    const wy = x2 * sYaw - y2 * cYaw;
    const wz = z2;
    // 4. 相机投影（仰角 elev，微透视 focal）
    const u = wx;
    const v = -wy * sElev - wz * cElev;
    const d = -wy * cElev + wz * sElev;
    const s = focal / (focal - d);
    return [cx + u * s, cy + v * s, s];
  };

  const pt = (x: number, y: number, z: number): Vec2 => {
    const [u, v] = projectRaw(x, y, z);
    return [u, v];
  };

  const scaleAt = (x: number, y: number, z: number): number => projectRaw(x, y, z)[2];

  const groundPt = (x: number, y: number, airborne: boolean): Vec2 => {
    const gcy = airborne ? 10.2 : 1.8;
    const wx = x * cYaw + y * sYaw;
    const wy = x * sYaw - y * cYaw;
    const gScale = airborne ? 0.84 : 0.94;
    return [cx + 0.4 + wx * gScale, gcy - wy * sElev * 0.68 * gScale];
  };

  const poly = (
    ctx: CanvasRenderingContext2D,
    pts: ReadonlyArray<Vec3>,
    fill: string,
    stroke?: string,
    lw = 0.54,
  ): void => {
    apoly(ctx, pts.map(([x, y, z]) => pt(x, y, z)), fill, stroke, lw);
  };

  const symPoly = (
    ctx: CanvasRenderingContext2D,
    pts: ReadonlyArray<Vec3>,
    side: -1 | 1,
    fill: string,
    stroke?: string,
    lw = 0.54,
  ): void => {
    apoly(ctx, pts.map(([x, y, z]) => pt(x, y * side, z)), fill, stroke, lw);
  };

  const seg = (ctx: CanvasRenderingContext2D, p0: Vec3, p1: Vec3, stroke: string, lw: number): void => {
    const a = pt(p0[0], p0[1], p0[2]);
    const b = pt(p1[0], p1[1], p1[2]);
    aseg(ctx, a[0], a[1], b[0], b[1], stroke, lw);
  };

  const dot = (
    ctx: CanvasRenderingContext2D,
    p: Vec3,
    r: number,
    fill: string,
    stroke?: string,
    lw = 0.45,
  ): void => {
    const [u, v, s] = projectRaw(p[0], p[1], p[2]);
    acircle(ctx, u, v, r * s, fill, stroke, lw);
  };

  const wingMark = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    z: number,
    size: number,
    pal: TeamClothPalette,
    m: AirMat,
    side: -1 | 1 = 1,
  ): void => {
    const yc = y * side;
    const w = size * 1.05;
    const h = size * 0.78;
    // 在 3D 翼面水平面 (x, y, z+0.06) 上绘制严格透视贴合的几何折角翼标（> 指向机鼻 +x）
    const zz = z + 0.08;
    poly(ctx, [
      [x - w * 0.78, yc - h * 0.75, zz],
      [x + w * 0.22, yc - h * 0.75, zz],
      [x + w * 0.92, yc, zz],
      [x + w * 0.22, yc + h * 0.75, zz],
      [x - w * 0.78, yc + h * 0.75, zz],
      [x - w * 0.12, yc, zz],
    ], pal.mid, m.edge, 0.38);
    poly(ctx, [
      [x - w * 0.62, yc - h * 0.56, zz],
      [x + w * 0.14, yc - h * 0.56, zz],
      [x + w * 0.68, yc, zz],
      [x - w * 0.04, yc, zz],
    ], pal.lit);
    seg(ctx, [x - w * 0.32, yc - h * 0.36, zz], [x + w * 0.34, yc, zz], m.whiteLit, 0.44);
    seg(ctx, [x + w * 0.34, yc, zz], [x - w * 0.32, yc + h * 0.36, zz], m.whiteLit, 0.44);
  };

  const propPhase = opts.propPhase;
  const flameScale = opts.flameScale ?? 1;
  const flameFlicker = opts.flameFlicker ?? 0;

  const propDisc = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    z: number,
    r: number,
    m: AirMat,
    spinnerColor?: string,
  ): void => {
    const segs = 18;
    const ring: Vec2[] = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      ring.push(pt(x, y + Math.cos(a) * r, z + Math.sin(a) * r));
    }
    apoly(ctx, ring, m.propBlur, m.propRim, 0.52);
    if (propPhase !== undefined) {
      // 真 3D 桨盘平面（y-z 平面）高速连续旋转桨叶 + 高光掠影
      for (let b = 0; b < 3; b++) {
        const a = propPhase + (b * Math.PI) / 3;
        const dy = Math.cos(a) * r * 0.88;
        const dz = Math.sin(a) * r * 0.88;
        seg(ctx, [x, y - dy, z - dz], [x, y + dy, z + dz], b === 0 ? m.whiteLit : m.propRim, b === 0 ? 0.72 : 0.52);
      }
    } else {
      // 静态百科默认旋转残影桨叶（严格落在 y-z 桨盘平面内）
      seg(ctx, [x, y - r * 0.24, z - r * 0.82], [x, y + r * 0.24, z + r * 0.82], m.propRim, 0.62);
      seg(ctx, [x, y - r * 0.74, z + r * 0.32], [x, y + r * 0.74, z - r * 0.32], m.propRim, 0.45);
    }
    if (spinnerColor) {
      dot(ctx, [x + 0.35, y, z], Math.max(0.95, r * 0.26), spinnerColor, m.edge, 0.42);
    }
  };

  const horizDisc = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    fill: string,
    stroke?: string,
    lw = 0.56,
  ): void => {
    const segs = 24;
    const ring: Vec2[] = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      ring.push(pt(x + Math.cos(a) * rx, y + Math.sin(a) * ry, z));
    }
    apoly(ctx, ring, fill, stroke, lw);
  };

  const railPts = (stations: ReadonlyArray<FuselageStation>) => {
    const nw: Vec2[] = [];
    const top: Vec2[] = [];
    const mid: Vec2[] = [];
    const se: Vec2[] = [];
    // 循环变量别叫 `s`：lint:boards 按名字把 `s` 当 GameState，`s.w` 会被误报成默认地球口径
    for (const stn of stations) {
      const zm = (stn.zt + stn.zb) * 0.5;
      const hz = (stn.zt - stn.zb) * 0.5;
      nw.push(pt(stn.x, -stn.w * 0.64, zm + hz * 0.76));
      top.push(pt(stn.x, 0, stn.zt));
      mid.push(pt(stn.x, stn.w * 0.94, zm));
      se.push(pt(stn.x, stn.w * 0.56, zm - hz * 0.82));
    }
    return { nw, top, mid, se };
  };

  const fuselage = (
    ctx: CanvasRenderingContext2D,
    stations: ReadonlyArray<FuselageStation>,
    lit: string,
    mid: string,
    shade: string,
    edge: string,
    lw = 0.62,
  ): void => {
    const r = railPts(stations);
    // 1. 整体外轮廓（先填受光主色）
    const hull = [...r.nw, ...r.se.slice().reverse()];
    apoly(ctx, hull, lit);
    // 2. 侧舷中灰过渡面（顶脊 → 右舷脊）
    apoly(ctx, [...r.top, ...r.mid.slice().reverse()], mid);
    // 3. 东南机腹暗面（右舷脊 → 右下轮廓）
    apoly(ctx, [...r.mid, ...r.se.slice().reverse()], shade);
    // 4. 统一细轮廓收口
    ctx.beginPath();
    ctx.moveTo(hull[0]![0], hull[0]![1]);
    for (let i = 1; i < hull.length; i++) ctx.lineTo(hull[i]![0], hull[i]![1]);
    ctx.closePath();
    ctx.strokeStyle = edge;
    ctx.lineWidth = lw;
    ctx.lineJoin = 'round';
    ctx.stroke();
  };

  const fuselageBand = (
    ctx: CanvasRenderingContext2D,
    stations: ReadonlyArray<FuselageStation>,
    x0: number,
    x1: number,
    lit: string,
    shade?: string,
    edge?: string,
    lw = 0.42,
  ): void => {
    const sub: FuselageStation[] = [sampleStation(stations, x0)];
    for (const stn of stations) {
      if (stn.x > x0 && stn.x < x1) sub.push(stn);
    }
    sub.push(sampleStation(stations, x1));
    const r = railPts(sub);
    const band = [...r.nw, ...r.se.slice().reverse()];
    apoly(ctx, band, lit, edge, lw);
    if (shade) {
      apoly(ctx, [...r.mid, ...r.se.slice().reverse()], shade);
    }
  };

  const canopy = (
    ctx: CanvasRenderingContext2D,
    x0: number,
    x1: number,
    halfW: number,
    zBase: number,
    zTop: number,
    m: AirMat,
    cOpts: { framed?: boolean; gold?: boolean; dark?: boolean } = {},
  ): void => {
    const xm = (x0 + x1) * 0.5;
    const len = x1 - x0;
    const baseFill = cOpts.gold ? m.amber : cOpts.dark ? m.glassDark : m.glassMid;
    const hiFill = cOpts.gold ? m.brassLit : cOpts.dark ? m.glassMid : m.glassLit;
    // 流线 3D 座舱轮廓（沿机背隆起）
    const pts: Vec3[] = [
      [x0, 0, zBase],
      [x0 + len * 0.22, -halfW * 0.85, zBase + (zTop - zBase) * 0.72],
      [xm + len * 0.08, -halfW * 0.65, zTop],
      [x1 - len * 0.14, -halfW * 0.55, zBase + (zTop - zBase) * 0.65],
      [x1, 0, zBase],
      [x1 - len * 0.14, halfW * 0.85, zBase + (zTop - zBase) * 0.28],
      [xm + len * 0.05, halfW * 0.95, zBase + (zTop - zBase) * 0.35],
      [x0 + len * 0.24, halfW * 0.78, zBase + (zTop - zBase) * 0.25],
    ];
    poly(ctx, pts, baseFill, m.edge, 0.48);
    // 左上玻璃高光带
    poly(ctx, [
      [x0 + len * 0.22, -halfW * 0.55, zBase + (zTop - zBase) * 0.62],
      [xm + len * 0.12, -halfW * 0.42, zTop - 0.1],
      [x1 - len * 0.22, -halfW * 0.22, zBase + (zTop - zBase) * 0.72],
      [xm + len * 0.04, halfW * 0.12, zBase + (zTop - zBase) * 0.68],
    ], hiFill);
    if (cOpts.framed) {
      for (const f of [0.34, 0.64]) {
        const fx = x0 + len * f;
        seg(ctx, [fx, -halfW * 0.72, zBase + (zTop - zBase) * 0.78], [fx, halfW * 0.85, zBase + (zTop - zBase) * 0.22], m.edge, 0.42);
      }
    }
  };

  const jetFlame = (
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    z: number,
    len: number,
    w: number,
    m: AirMat,
    blueCore = true,
  ): void => {
    const flen = len * flameScale;
    const fw = w * (1 + 0.08 * flameFlicker);
    poly(ctx, [
      [x, y - fw * 0.52, z + fw * 0.22],
      [x - flen, y, z],
      [x, y + fw * 0.52, z - fw * 0.22],
    ], m.orangeLit);
    poly(ctx, [
      [x, y - fw * 0.28, z + fw * 0.12],
      [x - flen * (0.62 + 0.06 * flameFlicker), y, z],
      [x, y + fw * 0.28, z - fw * 0.12],
    ], blueCore ? m.cyanGlow : m.amber);
    dot(ctx, [x - 0.4, y, z], fw * 0.26, m.whiteTop);
  };

  const shadow = (
    ctx: CanvasRenderingContext2D,
    halfWingPts: ReadonlyArray<readonly [number, number]>,
    fuseTailX: number,
    fuseNoseX: number,
    fuseHalfW: number,
    airborne: boolean,
    m: AirMat,
    tailHalfSpan = 4.6,
  ): void => {
    ctx.save();
    // 1. 机身投影
    const fusePts: Vec2[] = [
      groundPt(fuseTailX, -fuseHalfW * 0.45, airborne),
      groundPt(fuseNoseX * 0.78, -fuseHalfW, airborne),
      groundPt(fuseNoseX, 0, airborne),
      groundPt(fuseNoseX * 0.78, fuseHalfW, airborne),
      groundPt(fuseTailX, fuseHalfW * 0.45, airborne),
    ];
    apoly(ctx, fusePts, m.shadow);
    // 2. 左右对称机翼投影
    if (halfWingPts.length >= 3) {
      apoly(ctx, halfWingPts.map(([x, y]) => groundPt(x, -y, airborne)), m.shadow);
      apoly(ctx, halfWingPts.map(([x, y]) => groundPt(x, y, airborne)), m.shadow);
    }
    // 3. 水平尾翼投影
    if (tailHalfSpan > 0.5) {
      const tx = fuseTailX + 1.4;
      apoly(ctx, [
        groundPt(tx + 1.4, -tailHalfSpan, airborne),
        groundPt(tx - 1.4, -tailHalfSpan, airborne),
        groundPt(tx - 1.4, tailHalfSpan, airborne),
        groundPt(tx + 1.4, tailHalfSpan, airborne),
      ], m.shadow);
    }
    ctx.restore();
  };

  return {
    pt,
    scaleAt,
    groundPt,
    poly,
    symPoly,
    seg,
    dot,
    wingMark,
    propDisc,
    horizDisc,
    fuselage,
    fuselageBand,
    canopy,
    jetFlame,
    shadow,
  };
}

/* ===========================================================================
 * 兼容旧导出原语（气球/备用）
 * ======================================================================== */

/** 空中单位落于下方地格的椭圆/十字投影（气球与直升机仍可直接使用） */
export function airGroundShadow(
  ctx: CanvasRenderingContext2D,
  span: number,
  fuselage: number,
  airborne: boolean,
  m: AirMat,
  balloon = false,
): void {
  const cy = airborne ? 10.2 : 1.8;
  ctx.save();
  ctx.fillStyle = m.shadow;
  if (balloon) {
    ctx.beginPath();
    ctx.ellipse(0.6, cy, span * 0.72, fuselage * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.ellipse(0.4, cy, fuselage, 2.0, -0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(0.8, cy + 0.2, span, 2.3, 0.42, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export function airPropDisc(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  m: AirMat,
  spinnerColor?: string,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(x, y, r * 0.44, r, 0.24, 0, Math.PI * 2);
  ctx.fillStyle = m.propBlur;
  ctx.fill();
  ctx.strokeStyle = m.propRim;
  ctx.lineWidth = 0.55;
  ctx.stroke();
  aseg(ctx, x - r * 0.16, y - r * 0.78, x + r * 0.16, y + r * 0.78, m.propRim, 0.65);
  if (spinnerColor) {
    acircle(ctx, x, y, Math.max(0.95, r * 0.28), spinnerColor, m.edge, 0.42);
  }
  ctx.restore();
}

export function airWingMark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  pal: TeamClothPalette,
  m: AirMat,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.18);
  const w = r * 1.15;
  const h = r * 0.72;
  apoly(ctx, [
    [-w * 0.85, -h * 0.72],
    [w * 0.25, -h * 0.72],
    [w * 0.95, 0],
    [w * 0.25, h * 0.72],
    [-w * 0.85, h * 0.72],
    [-w * 0.15, 0],
  ], pal.mid, m.edge, 0.42);
  apoly(ctx, [
    [-w * 0.65, -h * 0.56],
    [w * 0.15, -h * 0.56],
    [w * 0.72, 0],
    [-w * 0.05, 0],
  ], pal.lit);
  aseg(ctx, -w * 0.35, -h * 0.34, w * 0.32, 0, m.whiteLit, 0.48);
  aseg(ctx, w * 0.32, 0, -w * 0.35, h * 0.34, m.whiteLit, 0.48);
  ctx.restore();
}

export function airCanopy(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  rot: number,
  m: AirMat,
  framed = false,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
  ctx.fillStyle = m.glassMid;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.46;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(x - rx * 0.18, y - ry * 0.28, rx * 0.56, ry * 0.36, rot, 0, Math.PI * 2);
  ctx.fillStyle = m.glassLit;
  ctx.fill();
  if (framed) {
    aseg(ctx, x - rx * 0.15, y - ry * 0.85, x - rx * 0.05, y + ry * 0.85, m.edge, 0.42);
    aseg(ctx, x + rx * 0.32, y - ry * 0.75, x + rx * 0.38, y + ry * 0.75, m.edge, 0.42);
  }
  ctx.restore();
}

export function airJetFlame(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  len: number,
  w: number,
  m: AirMat,
  blueCore = true,
): void {
  const dx = -len;
  const dy = len * 0.12;
  apoly(ctx, [
    [x, y - w * 0.55],
    [x + dx, y + dy],
    [x, y + w * 0.55],
  ], m.orangeLit);
  apoly(ctx, [
    [x, y - w * 0.3],
    [x + dx * 0.62, y + dy * 0.62],
    [x, y + w * 0.3],
  ], blueCore ? m.cyanGlow : m.amber);
  acircle(ctx, x - 0.5, y, w * 0.28, m.whiteTop);
}
