import type { FaceBounds } from './board-face-index.ts';
import { isUnitAnimating, paintAngledUnit, unitArtRevision, unitArtUsesInstance, type AngledUnitPaintOpts } from './angled-units.ts';

export interface AngledUnitOutline {
  /** 实心像素轮廓：用于范围遮罩裁剪与重叠兵模间精确选后排 */
  path: Path2D;
  /** 可见墨迹轮廓（含抗锯齿边缘）：后排兵模边缘透过前排缝隙露出时仍优先于前排空隙 */
  inkPath: Path2D;
  /** 闭合内部缝隙后的实心剪影：防止鼠标划过腿缝/武器缝/血条缝时穿透到后方地格或城体导致选格乱跳 */
  solidPath: Path2D;
  bounds: FaceBounds;
}

const SAMPLES_PER_PIXEL = 2;
const ALPHA_CUTOFF = 128;
const INK_CUTOFF = 28;
const HORIZ_GAP_BRIDGE = 5 * SAMPLES_PER_PIXEL;
const VERTICAL_GAP_BRIDGE = 4 * SAMPLES_PER_PIXEL;
const MIN_CAPACITY = 256;

function visualInstanceKey(unit: AngledUnitPaintOpts['unit']): unknown {
  if (!unit || typeof unit !== 'object') return undefined;
  const u = unit as { status?: unknown; hatchLeft?: unknown; custom?: Record<string, unknown> };
  let custom: Record<string, unknown> | undefined;
  if (u.custom) {
    for (const [k, v] of Object.entries(u.custom)) {
      if (k === 'unitAiProfile' || k === 'unitAiAutonomy' || k === 'unit:spawned') continue;
      (custom ??= {})[k] = v;
    }
  }
  return {
    status: u.status,
    hatchLeft: u.hatchLeft,
    custom,
  };
}

export function createAngledUnitOutlines(document: Document) {
  const Path2D = document.defaultView?.Path2D;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const cache = new Map<string, AngledUnitOutline>();

  // 同屏血量、装备各异时，固定容量会让相邻两帧互相逐出仍在使用的轮廓。
  // 容量跟着当前席位的可见兵力收缩，保留的主要是棋盘命中面本身也在引用的对象。
  let capacity = MIN_CAPACITY;
  function beginScene(units: number): void {
    capacity = Math.max(MIN_CAPACITY, units);
    while (cache.size > capacity) cache.delete(cache.keys().next().value!);
  }

  function get(opts: AngledUnitPaintOpts, paintedBounds: FaceBounds): AngledUnitOutline | undefined {
    if (!ctx || !Path2D) return undefined;
    // 静态轮廓与全局水波时钟、具体血量值、阵营配色及变暗状态无关：
    // 血条外框尺寸固定，仅 bare / 额外护盾条 / 行动点 / 朝向 / 模块 / 视觉自定义态改变剪影。
    const local = { ...opts, x: 0, y: 0, scale: 1, time: isUnitAnimating(opts.typeId, opts.unit) ? opts.time : 0 };
    const key = JSON.stringify({
      typeId: local.typeId,
      unitArtRevision,
      bare: !!local.bare,
      hasExtraHp: (local.extraHp ?? 0) > 0,
      isMine: local.isMine,
      activity: local.isMine ? local.activity : 'ready',
      airborne: local.airborne,
      ascended: local.ascended,
      fitToCell: local.fitToCell,
      facing: local.facing,
      footprint: local.footprint,
      mono: !!local.mono,
      time: local.time,
      modules: local.modules,
      offlineModules: [...(local.offlineModules ?? [])].sort(),
      unit: unitArtUsesInstance(opts.typeId) ? visualInstanceKey(opts.unit) : undefined,
    });
    const cached = cache.get(key);
    if (cached) return cached;

    // 原四边形只用于估算采样区。给空军定位环、长武器和描边留出余量。
    const padding = 16;
    const left = Math.floor((paintedBounds.l - opts.x) / opts.scale) - padding;
    const top = Math.floor((paintedBounds.t - opts.y) / opts.scale) - padding;
    const right = Math.ceil((paintedBounds.r - opts.x) / opts.scale) + padding;
    const bottom = Math.ceil((paintedBounds.b - opts.y) / opts.scale) + padding;
    const width = canvas.width = (right - left) * SAMPLES_PER_PIXEL;
    const height = canvas.height = (bottom - top) * SAMPLES_PER_PIXEL;
    ctx.save();
    ctx.scale(SAMPLES_PER_PIXEL, SAMPLES_PER_PIXEL);
    ctx.translate(-left, -top);
    paintAngledUnit(ctx, local);
    ctx.restore();

    const { data } = ctx.getImageData(0, 0, width, height);
    const path = new Path2D();
    const inkPath = new Path2D();
    const solidPath = new Path2D();
    const closed = new Uint8Array(width * height);
    let l = width, r = 0, t = height, b = 0;
    // path 保留实心像素空隙供遮罩/重叠穿透用；inkPath 含抗锯齿边缘；
    // solidPath 仅闭合兵模内部 ≤5px 横向/≤4px 纵向窄缝（腿缝、臂缝、血条缝），避免悬停乱跳又不吞没后排兵。
    for (let y = 0; y < height; y++) {
      let start = -1;
      let inkStart = -1;
      let prevSolidEnd = -1;
      for (let x = 0; x <= width; x++) {
        const a = x < width ? data[(y * width + x) * 4 + 3]! : 0;
        const solid = a >= ALPHA_CUTOFF;
        const ink = a >= INK_CUTOFF;
        if (solid) {
          if (start < 0) start = x;
        } else if (start >= 0) {
          path.rect(left + start / SAMPLES_PER_PIXEL, top + y / SAMPLES_PER_PIXEL,
            (x - start) / SAMPLES_PER_PIXEL, 1 / SAMPLES_PER_PIXEL);
          const fillFrom = prevSolidEnd >= 0 && start - prevSolidEnd <= HORIZ_GAP_BRIDGE ? prevSolidEnd : start;
          closed.fill(1, y * width + fillFrom, y * width + x);
          prevSolidEnd = x;
          l = Math.min(l, start);
          r = Math.max(r, x);
          t = Math.min(t, y);
          b = Math.max(b, y + 1);
          start = -1;
        }
        if (ink) {
          if (inkStart < 0) inkStart = x;
        } else if (inkStart >= 0) {
          // 边缘像素按半个采样格略微扩边，弥补 scale=1 采样与实际透视缩放间的亚像素偏差
          const pad = 0.5;
          inkPath.rect(
            left + (inkStart - pad) / SAMPLES_PER_PIXEL,
            top + (y - pad) / SAMPLES_PER_PIXEL,
            (x - inkStart + pad * 2) / SAMPLES_PER_PIXEL,
            (1 + pad * 2) / SAMPLES_PER_PIXEL,
          );
          inkStart = -1;
        }
      }
    }
    if (r <= l) return undefined;
    // 纵向闭合 ≤4px 的窄缝（如头顶与血条、悬浮环之间）
    for (let x = l; x < r; x++) {
      let prevY = -1;
      for (let y = t; y < b; y++) {
        if (!closed[y * width + x]) continue;
        if (prevY >= 0 && y - prevY > 1 && y - prevY <= VERTICAL_GAP_BRIDGE + 1) {
          for (let gy = prevY + 1; gy < y; gy++) closed[gy * width + x] = 1;
        }
        prevY = y;
      }
    }
    for (let y = t; y < b; y++) {
      let start = -1;
      for (let x = l; x <= r; x++) {
        const on = x < r && closed[y * width + x] === 1;
        if (on) {
          if (start < 0) start = x;
        } else if (start >= 0) {
          solidPath.rect(
            left + start / SAMPLES_PER_PIXEL,
            top + y / SAMPLES_PER_PIXEL,
            (x - start) / SAMPLES_PER_PIXEL,
            1 / SAMPLES_PER_PIXEL,
          );
          start = -1;
        }
      }
    }
    const outline = { path, inkPath, solidPath, bounds: {
      l: left + l / SAMPLES_PER_PIXEL, r: left + r / SAMPLES_PER_PIXEL,
      t: top + t / SAMPLES_PER_PIXEL, b: top + b / SAMPLES_PER_PIXEL,
    } };
    if (cache.size >= capacity) cache.delete(cache.keys().next().value!);
    cache.set(key, outline);
    return outline;
  }

  return {
    get,
    beginScene,
    clear: () => cache.clear(),
    contains: (outline: AngledUnitOutline, x: number, y: number) => ctx?.isPointInPath(outline.path, x, y) ?? false,
    containsInk: (outline: AngledUnitOutline, x: number, y: number) => ctx?.isPointInPath(outline.inkPath, x, y) ?? false,
    containsSolid: (outline: AngledUnitOutline, x: number, y: number) => ctx?.isPointInPath(outline.solidPath, x, y) ?? false,
  };
}
