import type { FaceBounds } from './board-face-index.ts';
import { paintAngledUnit, type AngledUnitPaintOpts } from './angled-units.ts';

export interface AngledUnitOutline {
  path: Path2D;
  bounds: FaceBounds;
}

const SAMPLES_PER_PIXEL = 2;
const ALPHA_CUTOFF = 128;
const CACHE_LIMIT = 256;

export function createAngledUnitOutlines(document: Document) {
  const Path2D = document.defaultView?.Path2D;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const cache = new Map<string, AngledUnitOutline>();

  function get(opts: AngledUnitPaintOpts, paintedBounds: FaceBounds): AngledUnitOutline | undefined {
    if (!ctx || !Path2D) return undefined;
    const local = { ...opts, x: 0, y: 0, scale: 1 };
    const key = JSON.stringify({ ...local, offlineModules: [...(local.offlineModules ?? [])].sort() });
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
    let l = width, r = 0, t = height, b = 0;
    // 忽略淡投影，只把实心像素的连续区段加入路径，保留兵模内部的空隙。
    for (let y = 0; y < height; y++) {
      let start = -1;
      for (let x = 0; x <= width; x++) {
        const solid = x < width && data[(y * width + x) * 4 + 3]! >= ALPHA_CUTOFF;
        if (solid) {
          if (start < 0) start = x;
        } else if (start >= 0) {
          path.rect(left + start / SAMPLES_PER_PIXEL, top + y / SAMPLES_PER_PIXEL,
            (x - start) / SAMPLES_PER_PIXEL, 1 / SAMPLES_PER_PIXEL);
          l = Math.min(l, start);
          r = Math.max(r, x);
          t = Math.min(t, y);
          b = Math.max(b, y + 1);
          start = -1;
        }
      }
    }
    if (r <= l) return undefined;
    const outline = { path, bounds: {
      l: left + l / SAMPLES_PER_PIXEL, r: left + r / SAMPLES_PER_PIXEL,
      t: top + t / SAMPLES_PER_PIXEL, b: top + b / SAMPLES_PER_PIXEL,
    } };
    if (cache.size >= CACHE_LIMIT) cache.delete(cache.keys().next().value!);
    cache.set(key, outline);
    return outline;
  }

  return {
    get,
    contains: (outline: AngledUnitOutline, x: number, y: number) => ctx?.isPointInPath(outline.path, x, y) ?? false,
  };
}
