/**
 * 海军扩展（`naval`）全 41 单位战斗动作注册与航海动力学辅助库。
 *
 * 覆盖：
 * - 34 艘战斗舰艇的专属攻击时钟与武器弹道（希腊火、弓矢、舷侧齐射铁弹、重炮舰高抛炮弹、
 *   鱼雷白沫直航、反舰/垂发导弹、航母舰载机/防空速射、火船冲撞自爆）；
 * - 按排水量分级的流体浮力摇摆（`navalHull`）：小艇轻快颠簸 / 战舰沉稳纵摇 / 2×2 巨舰厚重横摇 / 潜艇深海微浮；
 * - 齐划木桨（带桨叶浪花）、烟囱煤烟/柴油尾烟、旋转雷达与直升机旋翼、燃烧烈焰、垂发导弹尾焰。
 */
import type { AngledUnitPaintOpts } from './angled-units.ts';
import type { NavalMat } from './angled-units-naval-parts.ts';
import { close, ranged, type JointMove } from './combat-joints.ts';
import { burst, mounted } from './combat-steam.ts';

function volley(
  id: string,
  missile: 'ball' | 'shell' | 'rocket' | 'torpedo' | 'arrow',
  origin: [number, number],
  fire: number,
  flight: number,
  count: number,
  step = 0.14,
  second?: [number, number],
): JointMove {
  return {
    ...ranged(id, missile, origin, fire, flight, second),
    interval: count > 1 ? (count - 1) * step : 0,
    volley: count,
  };
}

export const navalMoves: JointMove[] = [
  // ---------- E2–E3 古典桨帆与大航海风帆（8 艘战斗舰） ----------
  mounted(ranged('nv_dromon', 'flame', [16.4, -6.4], 0.72, 0.44), [11.2, -6.2], 0, 0.85),
  volley('nv_galley', 'arrow', [11.6, -7.4], 0.76, 0.42, 2, 0.16, [5.4, -8.2]),
  volley('nv_carrack', 'ball', [9.8, -5.8], 0.86, 0.48, 2, 0.15, [3.6, -5.4]),
  volley('nv_treasure_ship', 'ball', [11.8, -7.2], 0.94, 0.52, 2, 0.18, [3.8, -6.4]),
  close('nv_fireship', 18, 1.02, 0.96, 0.28),
  volley('nv_galleon', 'ball', [11.4, -5.6], 0.92, 0.50, 3, 0.13, [4.6, -5.2]),
  mounted(ranged('nv_turtle_ship', 'flame', [17.4, -8.2], 0.68, 0.36), [12.4, -7.6], 0, 0.78),
  volley('nv_sailing_frigate', 'ball', [11.8, -5.2], 0.84, 0.46, 3, 0.12, [4.2, -4.8]),

  // ---------- E4 蒸汽铁甲与早期潜艇（7 艘战斗舰） ----------
  volley('nv_frigate', 'ball', [16.8, -9.2], 0.84, 0.42, 2, 0.15, [-10.8, -9.2]),
  volley('nv_monitor', 'shell', [12.6, -12.4], 1.06, 0.86, 2, 0.20, [9.2, -12.0]),
  volley('nv_torpedo_boat', 'torpedo', [13.8, -1.6], 0.72, 0.58, 2, 0.18, [12.4, -0.4]),
  close('nv_minelayer', 15, 1.08, 1.02, 0.25),
  volley('nv_minesweeper', 'ball', [15.4, -9.4], 0.80, 0.38, 2, 0.14, [13.6, -8.2]),
  volley('nv_submarine', 'torpedo', [16.4, -1.2], 0.78, 0.62, 2, 0.20, [14.8, 0.0]),
  burst('nv_transport', [12.2, -9.6], 0.72, 2),

  // ---------- E5 二战钢铁舰队与 2×2 航母（10 艘战斗舰） ----------
  volley('nv_cruiser', 'ball', [17.6, -10.8], 0.90, 0.44, 2, 0.15, [12.4, -12.6]),
  volley('nv_heavy_cruiser', 'shell', [18.4, -10.6], 0.98, 0.74, 3, 0.14, [12.8, -12.8]),
  volley('nv_light_cruiser', 'ball', [17.8, -10.2], 0.82, 0.38, 3, 0.11, [12.2, -12.2]),
  volley('nv_fleet_sub', 'torpedo', [18.6, -1.2], 0.76, 0.60, 2, 0.18, [17.0, 0.2]),
  burst('nv_landing_ship', [12.8, -8.8], 0.70, 2),
  burst('nv_fleet_carrier', [14.4, -13.6], 0.66, 4),
  volley('nv_battlecruiser', 'shell', [19.6, -11.4], 1.02, 0.80, 3, 0.15, [13.6, -13.6]),
  volley('nv_battleship', 'shell', [19.8, -12.2], 1.08, 0.86, 3, 0.16, [13.4, -14.8]),
  burst('nv_light_carrier', [12.4, -11.6], 0.66, 3),
  volley('nv_aviation_battleship', 'shell', [19.0, -11.8], 1.04, 0.82, 2, 0.18, [12.8, -14.0]),

  // ---------- E6 现代隐身舰队、神盾与核航母（9 艘战斗舰） ----------
  burst('nv_carrier', [15.4, -14.2], 0.64, 4),
  volley('nv_large_cruiser', 'rocket', [11.8, -9.8], 0.90, 0.72, 3, 0.14, [6.4, -10.6]),
  volley('nv_aegis', 'rocket', [11.2, -9.6], 0.86, 0.68, 3, 0.13, [8.4, -9.8]),
  volley('nv_attack_sub', 'rocket', [6.2, -3.2], 0.88, 0.74, 2, 0.20, [2.8, -3.0]),
  volley('nv_ssk', 'torpedo', [16.8, -1.2], 0.76, 0.58, 2, 0.18, [15.2, 0.2]),
  burst('nv_amphib', [11.6, -12.6], 0.66, 3),
  volley('nv_missile_boat', 'rocket', [-2.2, -8.8], 0.80, 0.62, 2, 0.16, [-5.4, -8.4]),
  volley('nv_lcs', 'rocket', [9.6, -9.2], 0.82, 0.64, 2, 0.15, [14.2, -8.8]),
  volley('nv_usv', 'rocket', [5.6, -6.6], 0.74, 0.54, 2, 0.14, [3.2, -6.2]),
];

export type NavalClass = 'boat' | 'ship' | 'capital' | 'sub';

export interface NavalMotionState {
  active: boolean;
  sailWeight: number;
  sailPhase: number;
  /** 开火后坐脉冲（0..1） */
  kick: number;
  /** 船体垂向起伏 */
  bob: number;
  /** 船体纵摇角 */
  pitch: number;
  /** 航行破浪冲量 / 开火后坐平移 */
  surgeX: number;
  /** 连续时间相位（驱动雷达/旋翼/火焰/波浪） */
  phase: number;
  /** 迎风强度（驱动帆面鼓胀与旗帜猎猎） */
  wind: number;
  /** 煤烟/柴油烟相位 */
  smoke: number;
}

/** 统一解算所有海军单位在待机、航行、开火三态下的连续运动学量（静态图鉴态自动归零） */
export function navalMotion(opts: AngledUnitPaintOpts, cls: NavalClass = 'ship'): NavalMotionState {
  const idle = opts.idle;
  const march = opts.march;
  const j = opts.pose?.joints;
  const active = !!(idle || march || opts.combat || j);
  if (!active) {
    return { active: false, sailWeight: 0, sailPhase: 0, kick: 0, bob: 0, pitch: 0, surgeX: 0, phase: 0, wind: 0, smoke: 0 };
  }

  const sailWeight = march ? Math.min(1, march.front.weight) : 0;
  const sailPhase = march ? march.front.phase : 0;
  const phase = idle ? idle.wheel * 2.2 : march ? sailPhase * 1.15 : (opts.combat?.elapsed ?? 0) * 0.004;
  const wind = (idle?.wind ?? 0) + sailWeight * 1.15;
  const smoke = idle ? idle.smoke : march ? march.travel * 0.032 : (opts.combat?.elapsed ?? 0) * 0.0012;

  // 开火后坐（融合关节 pose.kick 与前后排 limb.kick）
  const combatKick = Math.min(1.4, (opts.pose?.kick ?? 0) + (j ? (j.front.kick + j.back.kick) * 0.65 : 0));

  // 按吨位分级浮力与纵摇幅度：小艇敏捷、主力舰沉稳厚重、潜艇深海微悬
  const bobAmp = cls === 'boat' ? 0.92 : cls === 'capital' ? 0.42 : cls === 'sub' ? 0.48 : 0.66;
  const rollAmp = cls === 'boat' ? 0.044 : cls === 'capital' ? 0.016 : cls === 'sub' ? 0.018 : 0.028;

  const idleBob = idle ? -idle.breath * bobAmp : 0;
  const idlePitch = idle ? idle.sway * rollAmp : 0;

  // 航行时艇艏轻抬劈波（负角度仰艏），随波峰轻度纵摇
  const bowLift = cls === 'boat' ? -0.068 : cls === 'capital' ? -0.022 : cls === 'sub' ? 0.016 : -0.038;
  const sailBob = sailWeight * (Math.sin(sailPhase * 1.5) * bobAmp * 1.25 - (cls === 'boat' ? 0.45 : 0.2));
  const sailPitch = sailWeight * (bowLift + Math.cos(sailPhase * 1.5) * rollAmp * 1.15);

  // 舰炮齐射后坐仰艏与轻度后挫
  const recoilPush = cls === 'capital' ? 1.15 : cls === 'boat' ? 1.55 : 1.3;
  const kickX = -combatKick * recoilPush;
  const kickPitch = -combatKick * (cls === 'capital' ? 0.028 : 0.048);

  const bob = idleBob * (1 - sailWeight * 0.5) + sailBob + combatKick * 0.35;
  const pitch = idlePitch * (1 - sailWeight * 0.5) + sailPitch + kickPitch;
  const surgeX = sailWeight * Math.cos(sailPhase) * (cls === 'boat' ? 0.75 : 0.38) + kickX;

  return { active: true, sailWeight, sailPhase, kick: combatKick, bob, pitch, surgeX, phase, wind, smoke };
}

/** 将海浪浮力、航行劈波仰艏与齐射后坐施加到船体局部坐标系（保持水面底圈贴平海面） */
export function applyNavalHull(
  ctx: CanvasRenderingContext2D,
  opts: AngledUnitPaintOpts,
  cls: NavalClass = 'ship',
  pivotY = -3.2,
): NavalMotionState {
  const m = navalMotion(opts, cls);
  if (!m.active) return m;
  ctx.translate(m.surgeX, m.bob);
  if (Math.abs(m.pitch) > 0.0005) {
    ctx.translate(0, pivotY);
    ctx.rotate(m.pitch);
    ctx.translate(0, -pivotY);
  }
  return m;
}

/** 曲面鼓风帆的动态风压鼓胀系数（待机微吸吐，航行满帆挺鼓） */
export function navalSailBulge(opts: AngledUnitPaintOpts | undefined): number {
  if (!opts) return 1;
  const m = navalMotion(opts, 'ship');
  if (!m.active) return 1;
  return 1 + m.sailWeight * 0.34 + m.wind * 0.14;
}

/**
 * 同步齐划双排/单排木桨（德罗蒙、桨帆船、龟船）：
 * 桨柄绕舷侧桨孔做椭圆划水轨迹（入水强力后划 → 提桨前伸），入水划动时激起白色桨花！
 */
export function drawNavalOars(
  ctx: CanvasRenderingContext2D,
  opts: AngledUnitPaintOpts,
  xs: readonly number[],
  y0: number,
  dx: number,
  dy: number,
  color: string,
  foamColor: string,
  lw = 0.8,
  phaseBias = 0,
): void {
  const m = navalMotion(opts, 'ship');
  const strokeSpeed = m.sailWeight > 0.04 ? 1 : 0;
  const aBase = m.sailWeight > 0.04 ? m.sailPhase * 2.1 + phaseBias : m.phase * 0.85 + phaseBias;
  const ampX = m.active ? (strokeSpeed ? 3.2 * m.sailWeight : 0.75) : 0;
  const ampY = m.active ? (strokeSpeed ? 1.55 * m.sailWeight : 0.35) : 0;

  ctx.save();
  ctx.lineCap = 'round';
  for (let i = 0; i < xs.length; i++) {
    const ox = xs[i]!;
    const a = aBase - i * 0.16;
    const sweep = Math.cos(a) * ampX;
    const lift = Math.max(0, Math.sin(a)) * ampY;
    const tx = ox + dx + sweep;
    const ty = y0 + dy - lift;

    ctx.strokeStyle = color;
    ctx.lineWidth = lw;
    ctx.beginPath();
    ctx.moveTo(ox, y0);
    ctx.lineTo(tx, ty);
    ctx.stroke();

    // 入水划推段激起细小白色桨花
    if (m.active && Math.sin(a) < -0.15 && (strokeSpeed > 0 || Math.sin(a) < -0.55)) {
      const splash = Math.min(1, (-Math.sin(a) - 0.15) * (strokeSpeed ? 1.35 : 0.55));
      ctx.save();
      ctx.globalAlpha *= splash * 0.75;
      ctx.fillStyle = foamColor;
      ctx.beginPath();
      ctx.ellipse(tx - 0.8, ty + 0.35, 1.35 * splash, 0.52 * splash, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  ctx.restore();
}

/** 舰船烟囱飘散煤烟/柴油烟（待机轻袅，航行高速向舰尾拉长翻涌） */
export function drawNavalSmoke(
  ctx: CanvasRenderingContext2D,
  opts: AngledUnitPaintOpts,
  x: number,
  y: number,
  dark = true,
  scale = 1,
): void {
  const m = navalMotion(opts, 'ship');
  const count = 4;
  ctx.save();
  for (let i = 0; i < count; i++) {
    const p = m.active ? (m.smoke + i * 0.25 + Math.abs(x) * 0.07) % 1 : (i + 0.35) / count;
    const drift = (5.5 + m.sailWeight * 7.5) * p * scale;
    const rise = (5.8 + (1 - m.sailWeight * 0.35) * 3.8) * p * scale;
    const px = x - drift - Math.sin(p * 4 + i) * 0.65 * scale;
    const py = y - rise;
    const r = (1.1 + 1.95 * p) * scale;
    ctx.globalAlpha = (m.active ? 0.56 : 0.42) * (1 - p * p);
    ctx.fillStyle = dark ? (opts.dim ? '#606366' : '#40454c') : opts.dim ? '#b6b8ba' : '#dce2e8';
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** 旋转海军搜索雷达 / 舰载直升机旋翼 / 现代电扫描微光 */
export function drawNavalRadar(
  ctx: CanvasRenderingContext2D,
  opts: AngledUnitPaintOpts,
  x: number,
  y: number,
  rx: number,
  ry: number,
  color: string,
  speed = 2.8,
): void {
  const m = navalMotion(opts, 'ship');
  if (!m.active) return;
  const a = m.phase * speed + x * 0.31;
  const dx = Math.cos(a) * rx;
  const dy = Math.sin(a) * ry;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.95;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x - dx, y - dy);
  ctx.lineTo(x + dx, y + dy);
  ctx.stroke();
  ctx.restore();
}

/** 现代神盾/雷达阵面光电呼吸微光 */
export function drawNavalSensorGlow(
  ctx: CanvasRenderingContext2D,
  opts: AngledUnitPaintOpts,
  x: number,
  y: number,
  r: number,
  color: string,
  offset = 0,
): void {
  const m = navalMotion(opts, 'ship');
  if (!m.active) return;
  const pulse = 0.5 + 0.5 * Math.sin(m.phase * 2.4 + offset);
  ctx.save();
  ctx.globalAlpha *= 0.22 + 0.42 * pulse;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r * (0.9 + 0.35 * pulse), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** 垂发系统（VLS）/ 导弹发射箱点火爆燃白烟与炽焰（开火瞬间绽放） */
export function drawVlsBloom(
  ctx: CanvasRenderingContext2D,
  opts: AngledUnitPaintOpts,
  x: number,
  y: number,
  scale = 1,
): void {
  const kick = Math.min(1, (opts.pose?.kick ?? 0) + (opts.pose?.joints ? (opts.pose.joints.front.kick + opts.pose.joints.back.kick) * 0.7 : 0));
  if (kick <= 0.05) return;
  ctx.save();
  ctx.globalAlpha *= kick * 0.92;
  ctx.fillStyle = 'rgba(244, 248, 252, 0.85)';
  ctx.beginPath();
  ctx.ellipse(x, y - 2.2 * kick * scale, 3.8 * scale * (0.7 + kick * 0.6), 2.1 * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffae3b';
  ctx.beginPath();
  ctx.moveTo(x - 1.8 * scale, y);
  ctx.lineTo(x, y - 6.8 * kick * scale);
  ctx.lineTo(x + 1.8 * scale, y);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#fff5be';
  ctx.beginPath();
  ctx.arc(x, y - 1.2 * scale, 1.5 * scale * kick, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** 摇曳燃烧火焰（希腊火、火船烈焰、龟船龙口、海上钻井火炬） */
export function drawNavalFlame(
  ctx: CanvasRenderingContext2D,
  opts: AngledUnitPaintOpts,
  x: number,
  y: number,
  w: number,
  h: number,
  m: NavalMat,
  phaseOff = 0,
): void {
  const st = navalMotion(opts, 'boat');
  const flicker = st.active ? Math.sin(st.phase * 5.2 + phaseOff) : 0;
  const sway = st.active ? (Math.cos(st.phase * 3.7 + phaseOff) * 1.15 - st.sailWeight * 2.4) : 0;
  const hh = h * (1 + flicker * 0.16 + st.kick * 0.25);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x - w * 0.5, y);
  ctx.quadraticCurveTo(x - w * 0.6 + sway * 0.4, y - hh * 0.55, x + sway, y - hh);
  ctx.quadraticCurveTo(x + w * 0.55 + sway * 0.35, y - hh * 0.48, x + w * 0.5, y);
  ctx.closePath();
  ctx.fillStyle = m.flameOuter;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(x - w * 0.3, y);
  ctx.quadraticCurveTo(x - w * 0.35 + sway * 0.3, y - hh * 0.42, x + sway * 0.65, y - hh * 0.72);
  ctx.quadraticCurveTo(x + w * 0.35 + sway * 0.25, y - hh * 0.38, x + w * 0.3, y);
  ctx.closePath();
  ctx.fillStyle = m.flameMid;
  ctx.fill();

  ctx.beginPath();
  ctx.ellipse(x + sway * 0.2, y - hh * 0.22, w * 0.18, hh * 0.24, 0, 0, Math.PI * 2);
  ctx.fillStyle = m.flameCore;
  ctx.fill();
  ctx.restore();
}
