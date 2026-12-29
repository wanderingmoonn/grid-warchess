/**
 * 修真扩展（`cultivation`）全 35 单位动画时钟、仙侠灵气特效与战斗动作参数模块。
 *
 * 严格遵循零循环依赖约束：绝不 import `../core/cultivation/*`，仅依赖 UI 类型与战斗原语。
 * 静态百科预览（无 idle / march / combat / pose.joints）下 `active === false`，
 * 保证静止态与原画 100% 像素一致（保留既有的渡劫/飞升 `opts.time` 色彩流转）。
 */
import type { AngledUnitPaintOpts } from './angled-units.ts';
import { close, ranged, type JointMove } from './combat-joints.ts';
import type { Step } from './march.ts';

export interface CultAnim {
  active: boolean;
  /** 连续时间相位（弧度，驱动符箓公转/阵纹旋转/灵气起伏） */
  t: number;
  /** 0..1 循环相位（驱动炉火/灵雾/香烟/水波扩散） */
  cycle: number;
  /** 柔和吐纳呼吸正弦（-1..1） */
  breath: number;
  /** 轻摆衣袂/旗帜/火焰正弦（-1..1） */
  sway: number;
  /** 高频跃动（-1..1，驱动丹炉/炼器炉火光与雷火电芒） */
  flicker: number;
  /** 行军/御风移动权重（0..1） */
  moveW: number;
  /** 步态相位（弧度） */
  stridePhase: number;
  /** 传给双腿绘制的步态结构（御云飞行时不迈步） */
  step?: Step;
  /** 战斗蓄势/掐诀权重（0..1） */
  aim: number;
  /** 战斗出手/挥剑/镇压峰值（0..1） */
  strike: number;
  /** 出手瞬间的灵光爆发强度（0..1） */
  flash: number;
  /** 后坐/震荡权重（0..1） */
  kick: number;
  /** 是否处于御云浮空态 */
  airborne: boolean;
}

const STATIC_CULT: CultAnim = {
  active: false,
  t: 0,
  cycle: 0,
  breath: 0,
  sway: 0,
  flicker: 0,
  moveW: 0,
  stridePhase: 0,
  step: undefined,
  aim: 0,
  strike: 0,
  flash: 0,
  kick: 0,
  airborne: false,
};

/** 从绘制参数提取修真单位统一动画相位与战斗姿态 */
export function cultAnim(opts: AngledUnitPaintOpts): CultAnim {
  const idle = opts.idle;
  const march = opts.march;
  const joints = opts.pose?.joints;
  const active = Boolean(idle || march || joints || opts.combat);
  if (!active) return STATIC_CULT;

  const airborne = Boolean(opts.airborne);
  const moveW = march ? march.front.weight : 0;
  const stridePhase = march ? march.front.phase : 0;
  const step = !airborne && march && march.front.weight > 0.02 ? march.front : undefined;

  const t = idle ? idle.wheel : joints ? joints.stride * 2.4 : stridePhase * 0.52;
  const cycle = (((idle ? idle.smoke : t * 0.45) % 1) + 1) % 1;
  const breath = idle ? idle.breath : Math.sin(t * 2.0);
  const sway = idle ? idle.sway : Math.sin(t * 1.25);
  const flicker = Math.sin(t * 27.6) * 0.62 + Math.cos(t * 47.3) * 0.38;

  const f = joints?.front;
  const aim = f ? Math.max(f.aim, f.load) : 0;
  const strike = f ? Math.max(f.strike, f.release) : 0;
  const kick = f ? Math.min(1, f.kick + (opts.pose?.kick ?? 0)) : 0;
  const flash = Math.min(
    1,
    Math.max(kick, strike > 0.14 && strike < 0.8 ? (0.8 - strike) * 1.45 : 0),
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
    step,
    aim,
    strike,
    flash,
    kick,
    airborne,
  };
}

/** 仙侠出手灵光脉冲（掌心灵珠/剑意迸发/血气震荡/魂珠爆闪/阵旗灵波） */
export function drawCultFlash(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  ca: CultAnim,
  radius = 4.2,
  outer = 'rgba(130, 224, 198, 0.75)',
  core = '#f4fffb',
): void {
  if (ca.flash <= 0.08) return;
  const r = radius * (0.65 + 0.65 * ca.flash);
  ctx.save();
  ctx.globalAlpha = Math.min(1, ca.flash * 1.15);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = outer;
  ctx.fill();
  ctx.strokeStyle = core;
  ctx.lineWidth = Math.max(0.6, r * 0.24);
  ctx.lineCap = 'round';
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 4 + ca.flicker * 0.2;
    ctx.beginPath();
    ctx.moveTo(x - Math.cos(a) * r * 1.45, y - Math.sin(a) * r * 1.45);
    ctx.lineTo(x + Math.cos(a) * r * 1.45, y + Math.sin(a) * r * 1.45);
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(x, y, r * 0.42, 0, Math.PI * 2);
  ctx.fillStyle = core;
  ctx.fill();
  ctx.restore();
}

/** 袅袅上升的灵气/丹雾/魂火游丝（丹炉/炼器炉/魂灯/静心阁/大殿香火） */
export function drawCultWisps(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  ca: CultAnim,
  opts: {
    count?: number;
    rise?: number;
    spread?: number;
    radius?: number;
    color?: string;
    alpha?: number;
  } = {},
): void {
  if (!ca.active) return;
  const count = opts.count ?? 3;
  const rise = opts.rise ?? 10;
  const spread = opts.spread ?? 2.4;
  const radius = opts.radius ?? 1.4;
  const color = opts.color ?? 'rgba(182, 232, 218, 0.85)';
  const alpha = opts.alpha ?? 0.5;
  ctx.save();
  for (let i = 0; i < count; i++) {
    const p = (ca.cycle + i / count) % 1;
    const wx = x + Math.sin(p * Math.PI * 2 + i * 2.1 + ca.t * 0.4) * spread;
    const wy = y - p * rise;
    const r = radius * (0.65 + 0.75 * Math.sin(p * Math.PI));
    ctx.globalAlpha = Math.sin(p * Math.PI) * alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.ellipse(wx, wy, r * 1.15, r * 0.85, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * 修真扩展全部 20 个可攻击单位（atk > 0）的战斗动作注册：
 * - 5 大修士：炼气士 / 剑修 / 体修 / 魔修 / 魂修
 * - 3 宗门工人：仆役 / 执事 / 管事
 * - 3 阵师：阵师 / 大阵师 / 天阵师
 * - 4 浮空法器：青木剑(远) / 玄石印(近重压) / 寒水镜(远) / 赤炎珠(远)
 * - 1 战斗召唤：化身
 * - 3 战斗建筑：灵田 / 灵矿 / 散灵台(远)
 */
export const cultivationMoves: JointMove[] = [
  // 5 大修士（近战突进 / 灵诀出掌 / 飞剑斩击）
  close('qi-cultivator', 20, 0.7, 0.62, 0.24),
  close('sword-cultivator', 24, 0.58, 0.58, 0.25),
  close('body-cultivator', 21, 0.64, 0.62, 0.25),
  close('blood-cultivator', 20, 0.68, 0.64, 0.24),
  close('soul-cultivator', 20, 0.72, 0.64, 0.24),
  // 灵体仍能发动攻击，使用魂光短促闪击，不借用修士肉身。
  ranged('cultivator-spirit', 'qi', [0, -13.5], 0.22, 0.25),
  // 3 宗门工人
  close('cultivation-servant', 16, 0.74, 0.64, 0.23),
  close('cultivation-deacon', 17, 0.72, 0.62, 0.23),
  close('cultivation-steward', 18, 0.7, 0.62, 0.24),
  // 3 阵师
  close('cultivation-formation-master', 18, 0.72, 0.64, 0.24),
  close('cultivation-formation-master-2', 19, 0.7, 0.62, 0.24),
  close('cultivation-formation-master-3', 20, 0.68, 0.62, 0.25),
  // 4 浮空法器（青木剑/寒水镜/赤炎珠射出仙侠灵光弹道，玄石印高举轰然镇压）
  { ...ranged('cultivation-artifact-wood', 'qi', [12.0, -14.5], 0.28, 0.34), volley: 2, interval: 0.16 },
  close('cultivation-artifact-stone', 22, 0.76, 0.7, 0.27),
  { ...ranged('cultivation-artifact-water', 'qi', [5.5, -14.0], 0.36, 0.42), scale: 0.26 },
  { ...ranged('cultivation-artifact-fire', 'qi', [4.0, -15.5], 0.34, 0.42), scale: 0.275 },
  // 战斗召唤物
  close('cultivation-clone', 21, 0.62, 0.58, 0.24),
  // 战斗建筑（散灵台由悬空灵石射出青玉灵光束）
  close('cultivation-spirit-field', 12, 0.74, 0.62, 0.22),
  close('cultivation-spirit-mine', 12, 0.74, 0.62, 0.22),
  { ...ranged('cultivation-spirit-tower', 'qi', [0, -24.5], 0.34, 0.4, [0, -24.5]), volley: 2, interval: 0.18 },
];
