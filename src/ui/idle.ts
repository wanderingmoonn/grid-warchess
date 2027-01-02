import { baseUnitType } from '../core/unit-variant.ts';
import type { Unit } from '../core/types.ts';
import { travelKind } from './march.ts';
import { isEarlyStructure } from './combat-reaction.ts';

export interface IdlePose {
  breath: number;
  back: number;
  sway: number;
  nod: number;
  wind: number;
  wheel: number;
  smoke: number;
  afloat: boolean;
  /** 行军时上身绕腰部的前倾驱动角（仅步兵行军合成姿态使用，平时为 0）。 */
  marchLean?: number;
}

// 单位 id 决定相位。缩放、切视角或换回合都不把全军的呼吸重置到同一拍。
export function idleCycle(unit: Unit, art: string, grouped = false) {
  const type = baseUnitType(unit.type);
  const kind = travelKind(type);
  if (type !== art || kind === 'stone' || (!kind && !isEarlyStructure(type))) return;
  let seed = 17;
  for (const c of unit.id) seed = (Math.imul(seed, 31) + c.charCodeAt(0)) >>> 0;
  // 大部队将同造型的待机错开成多组。用稳定编号分组，旋转、滚动不改变所属节拍。
  if (grouped) seed %= 12;
  const offset = ((seed * 0.618033989) % 1) * Math.PI * 2;
  const rate = 1.64 + 0.51 * ((seed * 0.41421356) % 1);
  const pose = (seconds: number): IdlePose => {
    const phase = seconds * rate + offset;
    // 偶尔垂首、换重心；动作间留有静止段。
    const look = Math.max(0, Math.sin(phase * 0.42)) ** 6;
    return {
      breath: Math.sin(phase),
      back: Math.sin(phase * 0.92 + 1.92),
      sway: Math.sin(phase * 0.59) + 0.28 * Math.sin(phase * 1.17),
      nod: look + 0.16 * Math.sin(phase),
      wind: Math.sin(seconds * 3.15 + offset) * 0.72 + Math.sin(seconds * 5.4 + offset * 0.5) * 0.28,
      wheel: seconds * 0.88 + offset,
      smoke: seconds * 0.69 + offset,
      afloat: kind === 'ship',
    };
  };
  return Object.assign(pose, { phaseId: seed });
}

// 在已有的局部坐标中绕关节转动。调用点由原画笔的 save/restore 界定。
export function settle(c: CanvasRenderingContext2D, x: number, y: number, a: number, lift = 0) {
  c.translate(x, y + lift);
  c.rotate(a);
  c.translate(-x, -y);
}

export function breathe(c: CanvasRenderingContext2D, idle: IdlePose | undefined, back = false) {
  if (!idle) return;
  const wave = back ? idle.back : idle.breath;
  const lean = idle.marchLean ?? 0;
  settle(c, 0, -7, lean + 0.024 * wave + (back ? -0.022 : 0.022) * idle.sway, -0.44 * wave);
}

// 固定旗杆一侧（垂旗固定上沿），越靠近自由边，布料的位移越明显。
export function flutter(idle: IdlePose | undefined, points: [number, number][], hanging = false): [number, number][] {
  if (!idle) return points;
  const [ax, ay] = points[0];
  return points.map(([x, y]) => {
    const arm = hanging ? Math.max(0, y - ay) : x - ax;
    const wave = idle.wind * 0.156 + 0.042 * Math.sin(idle.wheel * 4 - arm * 0.35);
    return hanging
      ? [x + arm * wave * 0.67, y - Math.abs(arm * wave) * 0.16]
      : [x - arm * Math.abs(wave) * 0.33, y + arm * wave];
  });
}

export function chimney(c: CanvasRenderingContext2D, idle: IdlePose) {
  c.save();
  for (let i = 0; i < 4; i++) {
    const p = (idle.smoke + i * 0.25) % 1;
    c.fillStyle = 'rgba(230,234,231,' + 0.72 * (1 - p * p) + ')';
    c.beginPath();
    c.arc(7.4 + 6 * p * p + 0.7 * idle.wind * p, -30 - 9 * p, 1.35 + 1.65 * p, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}

// 每枚棋子仅暂存当前姿态。水波或攻击以更高帧率刷新时，复用同一帧，
// 队伍较大时错开各单位更新，降低一帧内重走全部矢量画笔的开销。
type Brush = (c: CanvasRenderingContext2D, selected: boolean, target: boolean, pose?: IdlePose) => void;
type Box = { l: number; t: number; r: number; b: number };
export function stampPadding(box: Box): number {
  return Math.max(16, (box.b - box.t) * 0.68);
}

export type UnitStamp = (ctx: CanvasRenderingContext2D, dest: Box) => void;

// 棋子始终正对屏幕。只保存这一张位图及相对脚点的边距，不保留旧场景的画笔。
export function unitStamp(
  c: CanvasRenderingContext2D, box: Box, paint: (layer: CanvasRenderingContext2D) => void,
  reuse?: CanvasRenderingContext2D,
): UnitStamp | undefined {
  const { a: sx, d: sy } = c.getTransform();
  if (!(sx > 0 && sy > 0 && box.r > box.l)) return;
  const pad = stampPadding(box);
  const x = Math.floor((box.l - pad) * sx), y = Math.floor((box.t - pad) * sy);
  const width = Math.ceil((box.r + pad) * sx) - x, height = Math.ceil((box.b + pad) * sy) - y;
  const tile = reuse?.canvas ?? c.canvas.ownerDocument.createElement('canvas');
  if (tile.width !== width) tile.width = width;
  if (tile.height !== height) tile.height = height;
  const layer = reuse ?? tile.getContext('2d');
  if (!layer) return;
  layer.setTransform(1, 0, 0, 1, 0, 0);
  layer.clearRect(0, 0, width, height);
  layer.setTransform(sx, 0, 0, sy, -x, -y);
  paint(layer);
  return (ctx, dest) => {
    const scale = (dest.r - dest.l) / (box.r - box.l);
    ctx.drawImage(tile, dest.l + (x / sx - box.l) * scale, dest.t + (y / sy - box.t) * scale,
      width / sx * scale, height / sy * scale);
  };
}

type StampFrame = { stamp?: UnitStamp; layer?: CanvasRenderingContext2D; tick?: number; flags?: number };
export type IdleFrames = Map<number, StampFrame>;
export type IdleReuse = StampFrame;

export function touchesViewport(box: Box, area: Box): boolean {
  return box.r >= area.l && box.l <= area.r && box.b >= area.t && box.t <= area.b;
}

// 大图放大一两档后仍可能看到数百名士兵。沿用绘制用的边界，近景只剩少量兵时正常换帧。
function crowded(poses: readonly Box[], area: Box | undefined, limit: number): boolean {
  if (!area || poses.length <= limit) return poses.length > limit;
  let count = 0;
  for (const box of poses) {
    if (touchesViewport(box, area) && ++count > limit) return true;
  }
  return false;
}

// 同屏可能有上千个血量、阵营各异的造型。只限制已有贴图的待机换帧，
// 先到先更新，落后的姿态下次直接取当前时刻，不补画中间帧。
export function createIdleBudget() {
  const waiting = new Set<StampFrame>();
  const ready = new Set<StampFrame>();
  let left = Infinity;
  let focus: Box | undefined;
  return {
    start(poses?: readonly Box[], area?: Box, interaction?: Box) {
      ready.clear();
      // 操作时只降低远处已有待机贴图的刷新率。焦点切换不继承上一个视野的队列。
      const near = interaction && poses && crowded(poses, area, 42) ? interaction : undefined;
      if (!!near !== !!focus) waiting.clear();
      focus = near;
      if (!poses || !crowded(poses, area, 160)) {
        waiting.clear();
        left = Infinity;
        return;
      }
      left = 48;
      for (const frame of waiting) {
        waiting.delete(frame);
        ready.add(frame);
        if (--left === 0) break;
      }
    },
    allow(frame: StampFrame, box?: Box): boolean {
      if (focus && box && !touchesViewport(box, focus)) return false;
      if (ready.has(frame)) return true;
      if (left > 0) {
        left--;
        return true;
      }
      waiting.add(frame);
      return false;
    },
  };
}

export function idlePainter(
  cycle: NonNullable<ReturnType<typeof idleCycle>>,
  paint: Brush,
  box: Box,
  order: number,
  initial?: UnitStamp,
  frames?: IdleFrames,
  budget?: ReturnType<typeof createIdleBudget>,
  reuse?: IdleReuse,
) {
  // 同一批普通兵只在造型、朝向、血条、行动标记和待机相位都相同时共用位图。
  // 选中、被瞄准和技能特效始终独立绘制，不能改写别的兵还在用的画布。
  const own: StampFrame = reuse
    ? { stamp: initial ?? reuse.stamp, layer: reuse.layer, tick: initial ? undefined : reuse.tick, flags: initial ? undefined : reuse.flags }
    : { stamp: initial };
  let plain = own;
  if (frames) {
    plain = frames.get(cycle.phaseId) ?? { stamp: initial };
    frames.set(cycle.phaseId, plain);
  }
  const draw = (c: CanvasRenderingContext2D, selected: boolean, target: boolean, time: number | undefined, count: number) => {
    if (time === undefined) return paint(c, selected, target);
    if (count < 15) return paint(c, selected, target, cycle(time));
    const rate = count > 80 ? 7 : count > 42 ? 10 : 14;
    const flags = Number(selected) + 2 * Number(target);
    const frame = flags ? own : plain;
    const phase = !flags && frames ? cycle.phaseId : order;
    const tick = Math.floor(time * rate + ((phase * 0.618) % 1));
    // 松手首帧复用拖转前的姿态，随后各自按原来的错峰节奏换新。
    const due = frame.tick !== undefined && frame.tick !== tick;
    const marksChanged = (frame.flags ?? 0) !== flags;
    if (frame.stamp && due && !marksChanged && !flags && budget && !budget.allow(frame, box)) {
      frame.stamp(c, box);
      return;
    }
    if (!frame.stamp || due || marksChanged) {
      frame.stamp = unitStamp(c, box, buffer => {
        frame.layer = buffer;
        paint(buffer, selected, target, cycle(time));
      }, frame.layer);
      frame.flags = flags;
    }
    frame.tick = tick;
    if (frame.stamp) frame.stamp(c, box);
    else paint(c, selected, target, cycle(time));
  };
  return {
    draw,
    get stamp() { return plain.flags ? undefined : plain.stamp; },
    get reuse(): IdleReuse | undefined {
      if (frames) return undefined;
      return plain.flags ? (plain.layer ? { layer: plain.layer } : undefined) : plain;
    },
  };
}
