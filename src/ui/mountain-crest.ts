import type { Tile } from '../core/types.ts';
import type { TerrainExposure } from './terrain-elevation.ts';

export type MountainVertex = readonly [u: number, v: number, lift: number];
export interface MountainCrest {
  center: MountainVertex;
  rim: readonly MountainVertex[];
  peakLift: number;
}

const MAX_PEAK_LIFT = 54;

/** One summit per four-neighbor group of mountains within the same visibility class. */
export function mountainCrests(
  grid: { w: number; h: number; tiles: readonly Tile[] },
  exposure: (index: number) => TerrainExposure,
  foundations: ReadonlyMap<number, string>,
): Array<MountainCrest | undefined> {
  const { w, h, tiles } = grid;
  const known = Uint8Array.from(tiles, (tile, i) =>
    tile.terrain === 'mountain' && !foundations.has(i) ? exposure(i) : 0);
  const visited = new Uint8Array(known.length);
  const depths = new Int32Array(known.length).fill(-1);
  const distances = new Int32Array(known.length).fill(-1);
  const heights = new Float64Array(known.length);
  const peakLifts = new Float64Array(known.length);
  const peaks = new Set<number>();

  function neighbors(i: number): readonly [number, number, number, number] {
    const x = i % w;
    return [
      i >= w ? i - w : -1,
      x < w - 1 ? i + 1 : -1,
      i + w < w * h ? i + w : -1,
      x > 0 ? i - 1 : -1,
    ];
  }

  for (let start = 0; start < known.length; start++) {
    const group = known[start];
    if (!group || visited[start]) continue;
    const cells = [start];
    const boundary: number[] = [];
    let sumX = 0;
    let sumY = 0;
    visited[start] = 1;
    for (const i of cells) {
      sumX += i % w;
      sumY += Math.floor(i / w);
      const adjacent = neighbors(i);
      if (adjacent.some(n => known[n] !== group)) {
        depths[i] = 0;
        boundary.push(i);
      }
      for (const n of adjacent) {
        if (known[n] !== group || visited[n]) continue;
        visited[n] = 1;
        cells.push(n);
      }
    }
    for (const i of boundary) {
      for (const n of neighbors(i)) {
        if (known[n] !== group || depths[n] !== -1) continue;
        depths[n] = depths[i]! + 1;
        boundary.push(n);
      }
    }

    // Place the summit inside the mountain and near the center of its footprint.
    const cx = sumX / cells.length;
    const cy = sumY / cells.length;
    const score = (i: number) => 2.8 * depths[i]! - Math.hypot(i % w - cx, Math.floor(i / w) - cy);
    const summit = cells.reduce((best, i) => score(i) > score(best) ? i : best, start);
    peaks.add(summit);
    const path = [summit];
    let farthest = 0;
    distances[summit] = 0;
    // Distance follows the mountain tiles so branches climb toward the same summit.
    for (const i of path) {
      farthest = Math.max(farthest, distances[i]!);
      for (const n of neighbors(i)) {
        if (known[n] !== group || distances[n] !== -1) continue;
        distances[n] = distances[i]! + 1;
        path.push(n);
      }
    }
    const peakLift = Math.min(MAX_PEAK_LIFT, 11.5 + Math.sqrt(cells.length) * 3.55);
    for (const i of cells) {
      const climb = 1 - distances[i]! / (farthest + 1);
      heights[i] = 2.7 + (peakLift - 2.7) * Math.pow(climb, 1.22);
      peakLifts[i] = peakLift;
    }
  }

  function edge(i: number, adjacent: number): number {
    return known[i] === known[adjacent] ? (heights[i]! + heights[adjacent]!) / 2 : 0;
  }

  function corner(x: number, y: number, exposure: number): number {
    if (x === 0 || y === 0 || x === w || y === h) return 0;
    const i = y * w + x;
    const cells = [i - w - 1, i - w, i - 1, i];
    if (!cells.every(j => known[j] === exposure)) return 0;
    return cells.reduce((sum, j) => sum + heights[j]!, 0) / 4;
  }

  function summitOffset(x: number, y: number, seed: number): number {
    const key = Math.imul(x + 17, 0x4a75e9d7) ^ Math.imul(y + 101, 0x3c1e58ab) ^ seed;
    return ((key ^ key >>> 15) >>> 0) / 0xffffffff - 0.5;
  }

  return Array.from(known, (group, i) => {
    if (!group) return undefined;
    const x = i % w;
    const y = Math.floor(i / w);
    const [north, east, south, west] = neighbors(i);
    const [u, v]: [number, number] = peaks.has(i)
      ? [0.5 + summitOffset(x, y, 544) * 0.28, 0.5 + summitOffset(x, y, 2311) * 0.24]
      : [0.5, 0.5];
    return {
      center: [u, v, heights[i]!],
      peakLift: peakLifts[i]!,
      rim: [
        [0, 0, corner(x, y, group)], [0.5, 0, edge(i, north)],
        [1, 0, corner(x + 1, y, group)], [1, 0.5, edge(i, east)],
        [1, 1, corner(x + 1, y + 1, group)], [0.5, 1, edge(i, south)],
        [0, 1, corner(x, y + 1, group)], [0, 0.5, edge(i, west)],
      ],
    };
  });
}
