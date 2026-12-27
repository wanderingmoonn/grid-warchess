/**
 * 空军扩展（`air`）全 18 单位 3D 飞行动力学、战斗动作与航空特效引擎。
 *
 * 全部空军棋子经真 3D 投影相机 `createAirCam()` 渲染，因此本模块直接驱动真实 3D 姿态角：
 * - `dRollDeg`（真 3D 滚转压坡，机动转弯与狗斗时真实展露翼面）
 * - `dPitchDeg`（真 3D 俯仰角：俯冲轰炸机斯图卡低头俯冲、强击机/武直对地压头扫射、喷气机仰角拉起）
 * - `dYawDeg`（微航向摆动与风切变修正）
 * - `dCy`（高度浮动与俯冲下压）
 * - `propPhase` / `rotorPhase`（3D 螺旋桨/旋翼/预警雷达盘连续旋转）
 * - `flameScale` / `flameFlicker`（喷气加力马赫环脉动）
 * - `fireFlash` / `bombReleased`（翼炮/机鼻机炮/导弹点火与炸弹投离状态）
 *
 * 静态百科预览（无 idle / march / combat）下 `active === false`，返回全零增量以保证 100% 原画一致。
 */
import type { AngledUnitPaintOpts } from './angled-units.ts';
import type { AirCam, AirCamOpts, Vec3 } from './angled-units-air-parts.ts';
import { ranged, type JointMove } from './combat-joints.ts';

export type AirClass = 'balloon' | 'scout' | 'prop' | 'dive' | 'ground' | 'heavy' | 'jet' | 'heli' | 'drone';

export interface AirFlightState {
  active: boolean;
  airborne: boolean;
  /** 真 3D 滚转增量（度，+ 为近翼微压低展露机背） */
  dRollDeg: number;
  /** 真 3D 俯仰增量（度，+ 抬头，- 俯冲压鼻） */
  dPitchDeg: number;
  /** 真 3D 偏航微调（度） */
  dYawDeg: number;
  /** 屏幕高度增量（像素，负值抬升，正值下压俯冲） */
  dCy: number;
  /** 螺旋桨旋转相位（弧度，静态为 undefined） */
  propPhase?: number;
  /** 旋翼 / AWACS 雷达盘旋转相位（弧度，静态为 undefined） */
  rotorPhase?: number;
  /** 喷气加力尾焰伸缩倍率（1 = 原长） */
  flameScale: number;
  /** 喷气加力高频抖动（-1..1） */
  flameFlicker: number;
  /** 飞行机动权重（0 = 悬停/巡航待机，1 = 高速航渡/进攻机动） */
  flightW: number;
  /** 武器开火瞬间闪光强度（0..1） */
  fireFlash: number;
  /** 战斗俯冲/瞄准进入权重（0..1） */
  attackW: number;
  /** 炸弹/鱼雷/导弹释放后瞬间（用于隐藏已投放挂载，0..1） */
  ordnanceDrop: number;
  /** 雷达/电子战/光电传感器脉冲相位（0..1 循环） */
  sensorPhase: number;
  /** 气球吊篮滞后摆角（弧度） */
  gondolaSway: number;
}

const STATIC_FLIGHT: AirFlightState = {
  active: false,
  airborne: true,
  dRollDeg: 0,
  dPitchDeg: 0,
  dYawDeg: 0,
  dCy: 0,
  flameScale: 1,
  flameFlicker: 0,
  flightW: 0,
  fireFlash: 0,
  attackW: 0,
  ordnanceDrop: 0,
  sensorPhase: 0,
  gondolaSway: 0,
};

/** 计算空军单位当前帧的真 3D 气动姿态与动力状态 */
export function airFlight(opts: AngledUnitPaintOpts, cls: AirClass): AirFlightState {
  const idle = opts.idle;
  const march = opts.march;
  const joints = opts.pose?.joints;
  const active = Boolean(idle || march || joints || opts.combat);
  if (!active) return STATIC_FLIGHT;

  const airborne = opts.airborne || Boolean(march);
  const mw = march ? march.front.weight : 0;
  const mPhase = march ? march.front.phase : 0;
  const t = idle ? idle.wheel : joints ? joints.stride * 2.4 : mPhase * 0.55;
  const breath = idle ? idle.breath : Math.sin(t * 2.1);
  const sway = idle ? idle.sway : Math.sin(t * 1.3);
  const wind = idle ? idle.wind : Math.sin(t * 3.1);

  const f = joints?.front;
  const kick = f ? Math.min(1, f.kick + (opts.pose?.kick ?? 0)) : 0;
  const aim = f ? f.aim : 0;
  const release = f ? f.release : 0;
  const follow = f ? f.follow : 0;
  const attackW = Math.min(1, Math.max(aim, release * 0.9, kick));
  const fireFlash = Math.min(1, Math.max(kick, release > 0.2 && release < 0.72 ? (0.72 - release) * 1.45 : 0));
  const ordnanceDrop = release > 0.16 && follow < 0.85 ? Math.min(1, release * 1.2) : 0;
  const flightW = Math.min(1, mw + attackW * 0.65);

  // 停放在航母/跑道（airborne === false）时收束浮空振幅与滚转，仅保留怠速运转感
  const airMul = airborne ? 1 : 0.12;

  let dRollDeg = 0;
  let dPitchDeg = 0;
  let dYawDeg = 0;
  let dCy = 0;
  let propRate = 18;
  let rotorRate = 16;
  let flameBase = 1;
  let gondolaSway = 0;

  switch (cls) {
    case 'balloon':
      dCy = (-1.15 * breath - 0.45 * Math.sin(t * 1.25)) * airMul + mw * 0.55 * Math.sin(mPhase);
      dRollDeg = (1.8 * sway + 0.9 * wind) * airMul;
      dPitchDeg = (1.6 * Math.sin(t * 1.1) + mw * -3.5) * airMul;
      dYawDeg = 1.4 * sway * airMul;
      gondolaSway = (0.085 * Math.sin(t * 1.35 - 0.7) + 0.045 * wind + mw * -0.14) * airMul;
      propRate = 0;
      rotorRate = 0;
      break;
    case 'scout':
      dCy = (-0.85 * breath - 0.35 * mw * Math.sin(mPhase)) * airMul;
      dRollDeg = (3.2 * sway + 7.5 * mw + 5.5 * aim) * airMul;
      dPitchDeg = (1.8 * breath - 4.2 * mw - 6.5 * aim + 3.2 * kick) * airMul;
      dYawDeg = (1.2 * sway + 2.2 * mw) * airMul;
      propRate = airborne ? 21 + 10 * flightW : 7;
      break;
    case 'prop':
      dCy = (-0.9 * breath - 0.6 * mw * Math.sin(mPhase) + 1.1 * aim) * airMul;
      dRollDeg = (3.8 * sway + 10.5 * mw + 8.5 * aim - 3.0 * follow) * airMul;
      dPitchDeg = (1.6 * breath - 5.2 * mw - 7.5 * aim + 2.8 * kick) * airMul;
      dYawDeg = (1.4 * sway + 2.8 * mw) * airMul;
      propRate = airborne ? 26 + 14 * flightW : 8;
      break;
    case 'dive':
      // 斯图卡招牌 3D 俯冲拉起动作！瞄准期陡然低头压鼻下潜，投弹后昂首拉起
      dCy = (-0.8 * breath + 2.6 * aim - 1.8 * follow) * airMul;
      dRollDeg = (3.4 * sway + 9.2 * mw + 11.5 * aim - 4.5 * follow) * airMul;
      dPitchDeg = (1.4 * breath - 5.8 * mw - 14.5 * aim + 9.5 * follow) * airMul;
      dYawDeg = (1.2 * sway + 2.4 * mw) * airMul;
      propRate = airborne ? 25 + 16 * flightW : 8;
      break;
    case 'ground':
      // 强击机/A-10 重甲俯冲舔地扫射：压头俯角稳准狠，开火时高频航炮后坐震动
      dCy = (-0.75 * breath + 1.6 * aim - 0.5 * follow) * airMul;
      dRollDeg = (2.8 * sway + 8.4 * mw + 7.2 * aim) * airMul;
      dPitchDeg = (1.2 * breath - 4.8 * mw - 10.5 * aim + 2.4 * kick * Math.sin(t * 48)) * airMul;
      dYawDeg = (1.0 * sway + 1.8 * mw) * airMul;
      propRate = airborne ? 24 + 12 * flightW : 8;
      flameBase = airborne ? 0.96 + 0.44 * flightW + 0.25 * fireFlash : 0.35;
      break;
    case 'heavy':
      // 重轰/运输/战略飞翼/预警机：沉稳大惯量巡航，庄重压坡
      dCy = (-0.65 * breath - 0.3 * mw * Math.sin(mPhase)) * airMul;
      dRollDeg = (1.8 * sway + 5.4 * mw + 3.4 * aim) * airMul;
      dPitchDeg = (0.9 * breath - 2.6 * mw - 3.6 * aim + 1.8 * follow) * airMul;
      dYawDeg = (0.7 * sway + 1.4 * mw) * airMul;
      propRate = airborne ? 20 + 10 * flightW : 6.5;
      rotorRate = 2.6; // AWACS 雷达圆盘匀速庄重旋转
      flameBase = airborne ? 0.92 + 0.35 * flightW : 0.28;
      break;
    case 'jet':
      // 超音速喷气/五代隐身/电子战机：锐利大坡度滚转、加力猛喷
      dCy = (-0.85 * breath - 0.55 * mw * Math.sin(mPhase) + 0.8 * aim) * airMul;
      dRollDeg = (4.2 * sway + 13.5 * mw + 11.0 * aim - 5.0 * follow) * airMul;
      dPitchDeg = (1.6 * breath - 4.5 * mw - 6.8 * aim + 5.2 * follow) * airMul;
      dYawDeg = (1.5 * sway + 3.0 * mw) * airMul;
      flameBase = airborne ? 0.96 + 0.52 * flightW + 0.32 * fireFlash : 0.32;
      break;
    case 'heli':
      // 武装直升机：真 3D 高速四叶主旋翼+尾桨，悬停微沉浮，航渡与攻击时标志性机鼻前倾下压！
      dCy = (-1.05 * breath - 0.45 * Math.sin(t * 2.9)) * airMul + 0.9 * aim;
      dRollDeg = (2.2 * sway + 5.2 * mw + 3.8 * aim) * airMul;
      dPitchDeg = (1.4 * Math.sin(t * 1.4) - 9.5 * mw - 8.2 * aim + 2.2 * kick) * airMul;
      dYawDeg = (1.3 * sway + 1.5 * mw) * airMul;
      rotorRate = airborne ? 22 + 12 * flightW : 8;
      break;
    case 'drone':
      // MQ-9 察打一体无人机：平稳高空盘旋倾角，尾推螺旋桨高速旋转
      dCy = (-0.75 * breath) * airMul;
      dRollDeg = (3.0 * sway + 8.6 * mw + 6.0 * aim) * airMul;
      dPitchDeg = (1.2 * breath - 3.8 * mw - 6.4 * aim) * airMul;
      dYawDeg = (1.1 * sway + 2.0 * mw) * airMul;
      propRate = airborne ? 24 + 11 * flightW : 7;
      break;
  }

  const flameFlicker = Math.sin(t * 37.5) * 0.65 + Math.cos(t * 61.2) * 0.35;
  const flameScale = Math.max(0.22, flameBase + 0.14 * flameFlicker * (airborne ? 1 : 0.3));
  const sensorPhase = (((idle ? idle.smoke : t * 0.5) % 1) + 1) % 1;

  return {
    active: true,
    airborne,
    dRollDeg,
    dPitchDeg,
    dYawDeg,
    dCy,
    propPhase: propRate > 0 ? t * propRate : undefined,
    rotorPhase: rotorRate > 0 ? t * rotorRate : undefined,
    flameScale,
    flameFlicker,
    flightW,
    fireFlash,
    attackW,
    ordnanceDrop,
    sensorPhase,
    gondolaSway,
  };
}

/** 将 AirFlightState 真 3D 姿态增量并入 createAirCam 配置 */
export function airCamOpts(base: AirCamOpts, fl: AirFlightState): AirCamOpts {
  if (!fl.active) return base;
  return {
    ...base,
    cy: (base.cy ?? -14.2) + fl.dCy,
    yawDeg: (base.yawDeg ?? 18) + fl.dYawDeg,
    rollDeg: (base.rollDeg ?? 7) + fl.dRollDeg,
    pitchDeg: (base.pitchDeg ?? 0) + fl.dPitchDeg,
    propPhase: fl.propPhase,
    flameScale: fl.flameScale,
    flameFlicker: fl.flameFlicker,
  };
}

/** 绘制机炮/翼炮/导弹发射瞬间的高亮星芒火光（3D 坐标点） */
export function drawAirMuzzleFlash(
  ctx: CanvasRenderingContext2D,
  cam: AirCam,
  pt3: Vec3,
  fl: AirFlightState,
  radius = 3.2,
  colorOuter = '#ff9830',
  colorCore = '#fff8cf',
): void {
  if (fl.fireFlash <= 0.08) return;
  const [x, y] = cam.pt(pt3[0], pt3[1], pt3[2]);
  const r = radius * (0.65 + 0.55 * fl.fireFlash);
  ctx.save();
  ctx.globalAlpha = Math.min(1, fl.fireFlash * 1.1);
  ctx.fillStyle = colorOuter;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  // 星芒闪瓣
  ctx.strokeStyle = colorCore;
  ctx.lineWidth = Math.max(0.8, r * 0.34);
  ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 4 + fl.flameFlicker * 0.25;
    ctx.beginPath();
    ctx.moveTo(x - Math.cos(a) * r * 1.35, y - Math.sin(a) * r * 1.35);
    ctx.lineTo(x + Math.cos(a) * r * 1.35, y + Math.sin(a) * r * 1.35);
    ctx.stroke();
  }
  ctx.fillStyle = colorCore;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.46, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** 高速飞行/俯冲时的翼尖拉烟/气流丝带（3D 坐标翼尖点） */
export function drawAirWingRibbons(
  ctx: CanvasRenderingContext2D,
  cam: AirCam,
  tips: ReadonlyArray<Vec3>,
  fl: AirFlightState,
  dim = false,
  len = 8.5,
): void {
  if (!fl.active || !fl.airborne || fl.flightW <= 0.14) return;
  const alpha = Math.min(0.55, fl.flightW * 0.52) * (dim ? 0.5 : 1);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = dim ? 'rgba(205, 222, 232, 0.7)' : 'rgba(235, 248, 255, 0.92)';
  for (const [tx, ty, tz] of tips) {
    const p0 = cam.pt(tx, ty, tz);
    const p1 = cam.pt(tx - len * (0.6 + 0.55 * fl.flightW), ty, tz);
    ctx.globalAlpha = alpha;
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(p0[0], p0[1]);
    ctx.lineTo(p1[0], p1[1]);
    ctx.stroke();
  }
  ctx.restore();
}

/** 涡扇客机/大型运输机的半透明尾喷热流脉动（不画夸张火焰，保留真实涡扇喷流质感） */
export function drawTurbofanShimmer(
  ctx: CanvasRenderingContext2D,
  cam: AirCam,
  ex: number,
  ey: number,
  ez: number,
  fl: AirFlightState,
  dim = false,
): void {
  if (!fl.active || !fl.airborne) return;
  const len = (3.4 + 3.2 * fl.flightW) * fl.flameScale;
  const p0 = cam.pt(ex, ey, ez);
  const p1 = cam.pt(ex - len, ey, ez);
  ctx.save();
  ctx.globalAlpha = (0.24 + 0.22 * fl.flightW) * (dim ? 0.55 : 1);
  ctx.strokeStyle = dim ? '#c6d6df' : '#d8f3ff';
  ctx.lineWidth = 1.45;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(p0[0], p0[1]);
  ctx.lineTo(p1[0], p1[1]);
  ctx.stroke();
  ctx.restore();
}

/** 预警机动态向外扩散的青蓝相控阵指挥雷达波纹 */
export function drawAwacsPulseWaves(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  fl: AirFlightState,
  dim = false,
): void {
  if (!fl.active) {
    ctx.beginPath();
    ctx.arc(cx, cy, 9.6, -2.35, -0.78);
    ctx.strokeStyle = 'rgba(91, 224, 245, 0.65)';
    ctx.lineWidth = 0.95;
    ctx.stroke();
    return;
  }
  ctx.save();
  for (let i = 0; i < 2; i++) {
    const p = (fl.sensorPhase + i * 0.5) % 1;
    const r = 6.2 + p * 8.4;
    const alpha = Math.sin(p * Math.PI) * (dim ? 0.45 : 0.78);
    ctx.beginPath();
    ctx.arc(cx, cy, r, -2.45, -0.68);
    ctx.strokeStyle = dim ? `rgba(155, 200, 215, ${alpha})` : `rgba(91, 224, 245, ${alpha})`;
    ctx.lineWidth = 1.05 - p * 0.45;
    ctx.stroke();
  }
  ctx.restore();
}

/** 电子战机动态电磁压制脉冲弧（攻击时能量加倍暴涨） */
export function drawEwPulseWaves(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  fl: AirFlightState,
  dim = false,
): void {
  if (!fl.active) {
    for (const [r, alpha] of [[5.8, 0.78], [8.8, 0.52]] as const) {
      ctx.beginPath();
      ctx.arc(cx, cy, r, -0.78, 0.78);
      ctx.strokeStyle = dim ? `rgba(150, 175, 190, ${alpha})` : `rgba(148, 128, 255, ${alpha})`;
      ctx.lineWidth = 1.15;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, r + 1.3, -0.58, 0.58);
      ctx.strokeStyle = dim ? `rgba(140, 165, 178, ${alpha * 0.7})` : `rgba(91, 224, 245, ${alpha * 0.8})`;
      ctx.lineWidth = 0.85;
      ctx.stroke();
    }
    return;
  }
  const boost = 1 + fl.attackW * 0.45 + fl.fireFlash * 0.35;
  ctx.save();
  for (let i = 0; i < 3; i++) {
    const p = (fl.sensorPhase * 1.4 + i / 3) % 1;
    const r = 4.2 + p * 8.6 * boost;
    const alpha = Math.sin(p * Math.PI) * Math.min(1, 0.78 * boost);
    ctx.beginPath();
    ctx.arc(cx, cy, r, -0.84, 0.84);
    ctx.strokeStyle = dim ? `rgba(150, 175, 190, ${alpha})` : `rgba(148, 128, 255, ${alpha})`;
    ctx.lineWidth = (1.25 - p * 0.5) * boost;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, r + 1.4, -0.62, 0.62);
    ctx.strokeStyle = dim ? `rgba(140, 165, 178, ${alpha * 0.7})` : `rgba(91, 224, 245, ${alpha * 0.85})`;
    ctx.lineWidth = 0.9;
    ctx.stroke();
  }
  ctx.restore();
}

/** 无人机/武装直升机光电转塔青蓝扫描微光脉动 */
export function drawAirSensorPulse(
  ctx: CanvasRenderingContext2D,
  cam: AirCam,
  pt3: Vec3,
  fl: AirFlightState,
  dim = false,
): void {
  if (!fl.active) return;
  const [x, y] = cam.pt(pt3[0], pt3[1], pt3[2]);
  const p = fl.sensorPhase;
  const r = 1.2 + p * (2.6 + fl.attackW * 1.8);
  ctx.save();
  ctx.globalAlpha = Math.sin(p * Math.PI) * (dim ? 0.35 : 0.68);
  ctx.strokeStyle = '#5be0f5';
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

/**
 * 空军扩展全部 16 个可攻击机型的战斗动作注册（af_balloon / af_awacs 攻击力为 0，仅保留待机/飞行/击落反应）。
 * 发射原点（origin / second）均对应 3D 机翼机枪/火箭挂架/机腹炸弹舱/鱼雷挂架的空中屏幕坐标。
 */
export const airMoves: JointMove[] = [
  // E4 一战航空
  { ...ranged('af_scout', 'round', [12.5, -14.8], 0.34, 0.28), volley: 2, interval: 0.14 },
  { ...ranged('af_biplane', 'round', [11.5, -14.8], 0.3, 0.28, [10.4, -13.2]), volley: 3, interval: 0.22 },
  // E5 二战活塞机群
  { ...ranged('af_fighter', 'round', [12.4, -12.6], 0.28, 0.26, [11.2, -16.8]), volley: 4, interval: 0.26 },
  { ...ranged('af_dive_bomber', 'bomb', [4.5, -11.5], 0.62, 0.56), scale: 0.265 },
  { ...ranged('af_sturmovik', 'rocket', [9.5, -12.4], 0.42, 0.44, [8.2, -16.4]), volley: 3, interval: 0.26 },
  { ...ranged('af_heavy_bomber', 'bomb', [2.0, -12.2], 0.48, 0.62, [-2.5, -13.0]), volley: 4, interval: 0.42, scale: 0.275 },
  { ...ranged('af_transport', 'round', [10.0, -14.0], 0.42, 0.3), volley: 2, interval: 0.16 },
  { ...ranged('af_naval_plane', 'torpedo', [8.0, -11.6], 0.52, 0.72), scale: 0.265 },
  // E6 现代喷气、隐身与特种机群
  { ...ranged('af_jet', 'rocket', [6.5, -11.8], 0.34, 0.42, [5.0, -17.6]), volley: 2, interval: 0.18 },
  { ...ranged('af_stealth', 'rocket', [6.8, -12.8], 0.32, 0.4, [5.8, -15.6]), volley: 2, interval: 0.16 },
  { ...ranged('af_attack_jet', 'rocket', [11.8, -12.4], 0.36, 0.42, [9.2, -16.8]), volley: 3, interval: 0.24 },
  { ...ranged('af_heli', 'rocket', [8.6, -11.8], 0.38, 0.46, [6.8, -15.2]), volley: 3, interval: 0.24 },
  { ...ranged('af_drone', 'rocket', [6.4, -12.6], 0.42, 0.46, [5.2, -15.6]), volley: 2, interval: 0.2 },
  { ...ranged('af_strategic', 'bomb', [2.0, -12.6], 0.52, 0.64, [-2.5, -13.4]), volley: 3, interval: 0.36, scale: 0.28 },
  { ...ranged('af_ew', 'rocket', [7.2, -12.0], 0.38, 0.44, [5.8, -16.4]), volley: 2, interval: 0.18 },
  { ...ranged('af_heavy_transport', 'round', [10.5, -14.2], 0.44, 0.3), volley: 2, interval: 0.16 },
];
