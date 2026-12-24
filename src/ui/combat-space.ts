/**
 * 太空时代扩展（`space-age`）全 32 单位动画时钟、宇航服步态/战斗运动学与航空航天特效模块。
 *
 * 严格遵循零循环依赖约束：绝不 import `../core/space/*`，仅依赖类型与 UI 战斗原语。
 * 静态百科预览（无 idle / march / combat / pose.joints）下 `active === false`，
 * 保证与原画 100% 像素一致。
 */
import type { AngledUnitPaintOpts } from './angled-units.ts';
import { close, ranged, type JointMove } from './combat-joints.ts';

export interface SpaceAnim {
  active: boolean;
  /** 连续时间相位（弧度，驱动旋转/往复/脉动） */
  t: number;
  /** 0..1 循环相位（驱动蒸汽/信号波/电磁充能扫描） */
  cycle: number;
  /** 柔和呼吸正弦（-1..1） */
  breath: number;
  /** 轻摆正弦（-1..1） */
  sway: number;
  /** 高频抖动（-1..1，驱动推进器尾焰/熔炉/电钻火花） */
  flicker: number;
  /** 移动/飞行权重（0..1） */
  moveW: number;
  /** 步态相位（弧度） */
  stridePhase: number;
  /** 战斗蓄力/瞄准权重（0..1） */
  aim: number;
  /** 战斗开火/出击峰值（0..1） */
  strike: number;
  /** 开火瞬间闪光/火花强度（0..1） */
  flash: number;
  /** 后坐力权重（0..1） */
  kick: number;
}

const STATIC_SPACE: SpaceAnim = {
  active: false,
  t: 0,
  cycle: 0,
  breath: 0,
  sway: 0,
  flicker: 0,
  moveW: 0,
  stridePhase: 0,
  aim: 0,
  strike: 0,
  flash: 0,
  kick: 0,
};

/** 从当前绘制参数提取太空单位统一动画相位与战斗状态 */
export function spaceAnim(opts: AngledUnitPaintOpts): SpaceAnim {
  const idle = opts.idle;
  const march = opts.march;
  const joints = opts.pose?.joints;
  const active = Boolean(idle || march || joints || opts.combat);
  if (!active) return STATIC_SPACE;

  const moveW = march ? march.front.weight : 0;
  const stridePhase = march ? march.front.phase : 0;
  const t = idle ? idle.wheel : joints ? joints.stride * 2.5 : stridePhase * 0.55;
  const cycle = (((idle ? idle.smoke : t * 0.48) % 1) + 1) % 1;
  const breath = idle ? idle.breath : Math.sin(t * 2.0);
  const sway = idle ? idle.sway : Math.sin(t * 1.25);
  const flicker = Math.sin(t * 31.4) * 0.65 + Math.cos(t * 53.2) * 0.35;

  const f = joints?.front;
  const aim = f ? Math.max(f.aim, f.load) : 0;
  const strike = f ? Math.max(f.strike, f.release) : 0;
  const kick = f ? Math.min(1, f.kick + (opts.pose?.kick ?? 0)) : 0;
  const flash = Math.min(
    1,
    Math.max(kick, strike > 0.16 && strike < 0.78 ? (0.78 - strike) * 1.4 : 0),
  );

  return {
    active: true,
    t,
    cycle,
    breath,
    sway,
    flicker,
    moveW,
    stridePhase,
    aim,
    strike,
    flash,
    kick,
  };
}

/** 低温液氧排气薄雾（用于 4 座火箭发射井与导弹发射井的待发实感） */
export function drawCryoVent(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  sa: SpaceAnim,
  scale = 1,
  dim = false,
): void {
  if (!sa.active) return;
  ctx.save();
  for (let i = 0; i < 4; i++) {
    const p = (sa.cycle + i * 0.25) % 1;
    const dir = i % 2 === 0 ? -1 : 1;
    const vx = x + dir * (2.6 + p * 8.2) * scale;
    const vy = y - p * 4.5 * scale + Math.sin(p * Math.PI * 2 + i) * 0.8 * scale;
    const r = (1.3 + p * 3.0) * scale;
    ctx.globalAlpha = Math.sin(p * Math.PI) * (dim ? 0.2 : 0.34);
    ctx.fillStyle = dim ? '#c6d1d8' : '#e4f6ff';
    ctx.beginPath();
    ctx.ellipse(vx, vy, r * 1.25, r * 0.7, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** 青蓝或暖黄信标灯脉动晕圈（控制塔/对接口/纪念碑/停机坪导航灯） */
export function drawSpaceBeacon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  sa: SpaceAnim,
  color = '#6ce5fc',
  phaseOffset = 0,
  dim = false,
): void {
  if (!sa.active) return;
  const p = (sa.cycle + phaseOffset) % 1;
  const pulse = 0.5 + 0.5 * Math.sin(p * Math.PI * 2);
  ctx.save();
  ctx.globalAlpha = (0.18 + 0.45 * pulse) * (dim ? 0.55 : 1);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, r * (1.2 + 0.9 * pulse), r * (0.65 + 0.5 * pulse), 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** 太空武器开火星芒火光（步枪/电磁长枪/肩部发射器/电钻火花/液压剪电弧） */
export function drawSpaceFlash(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  sa: SpaceAnim,
  radius = 3.2,
  outer = '#6ce5fc',
  core = '#f4feff',
): void {
  if (sa.flash <= 0.08) return;
  const r = radius * (0.65 + 0.55 * sa.flash);
  ctx.save();
  ctx.globalAlpha = Math.min(1, sa.flash * 1.15);
  ctx.fillStyle = outer;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = core;
  ctx.lineWidth = Math.max(0.75, r * 0.32);
  ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 4 + sa.flicker * 0.25;
    ctx.beginPath();
    ctx.moveTo(x - Math.cos(a) * r * 1.4, y - Math.sin(a) * r * 1.4);
    ctx.lineTo(x + Math.cos(a) * r * 1.4, y + Math.sin(a) * r * 1.4);
    ctx.stroke();
  }
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.46, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * 太空时代全部 11 个可攻击单位的战斗动作注册：
 * - 5 名宇航兵：astronaut / space_engineer / space_trooper / orbital_trooper / orbital_guard
 * - 4 种导弹：missile-cluster / missile-cruise / missile-ballistic / missile-intercept
 * - 2 座武器建筑：station-cannon（攻击型机械臂）/ moon_mass_driver（质量投射器）
 */
export const spaceMoves: JointMove[] = [
  // 5 名单兵宇航服部队
  close('astronaut', 18, 0.72, 0.65, 0.24),
  { ...ranged('space_engineer', 'round', [9.0, -9.2], 0.38, 0.24), volley: 2, interval: 0.14 },
  { ...ranged('space_trooper', 'round', [10.6, -13.6], 0.32, 0.26), volley: 3, interval: 0.2 },
  { ...ranged('orbital_trooper', 'round', [14.6, -15.0], 0.36, 0.28), volley: 2, interval: 0.18 },
  { ...ranged('orbital_guard', 'rocket', [11.0, -22.6], 0.42, 0.44, [10.4, -21.0]), volley: 2, interval: 0.2 },
  // 4 种独立飞行导弹单位
  { ...ranged('missile-cluster', 'rocket', [9.6, -9.8], 0.32, 0.44, [7.8, -12.4]), volley: 3, interval: 0.22 },
  { ...ranged('missile-cruise', 'rocket', [11.5, -10.8], 0.34, 0.46), scale: 0.265 },
  { ...ranged('missile-ballistic', 'shell', [10.5, -12.2], 0.44, 0.62), scale: 0.28 },
  { ...ranged('missile-intercept', 'rocket', [12.4, -11.4], 0.26, 0.36, [11.0, -13.0]), volley: 2, interval: 0.14 },
  // 2 座轨道/月面攻击建筑
  close('station-cannon', 22, 0.68, 0.66, 0.26),
  { ...ranged('moon_mass_driver', 'shell', [-8.2, -27.0], 0.58, 0.66), scale: 0.29 },
];
