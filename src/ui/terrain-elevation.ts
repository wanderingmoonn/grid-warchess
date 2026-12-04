import type { Terrain, Tile } from '../core/types.ts';
import type { EdgeSide } from './terrain-transitions.ts';

export type TerrainExposure = 0 | 1 | 2;

const land = new Set<Terrain>(['plain', 'forest', 'valley', 'marsh', 'dune', 'hill', 'plateau', 'mountain']);
const offsets = [
  [-1, -1], [0, -1], [1, -1],
  [-1, 0], [0, 0], [1, 0],
  [-1, 1], [0, 1], [1, 1],
] as const;

export const ELEVATION_RIM = [0, 1, 2, 5, 8, 7, 6, 3] as const;
export const ELEVATION_EDGES: Record<EdgeSide, readonly [number, number, number]> = {
  north: [0, 1, 2],
  east: [2, 5, 8],
  south: [6, 7, 8],
  west: [0, 3, 6],
};

/**
 * Share vertices between adjacent land tiles with the same visibility.
 * Unit anchors are the original tile centers. Water and foundations use their own flat surfaces.
 */
export function terrainElevation(
  grid: { w: number; h: number; tiles: readonly Tile[] },
  exposure: (index: number) => TerrainExposure,
  height: (terrain: Terrain) => number,
  foundations: ReadonlyMap<number, string>,
): Array<readonly number[] | undefined> {
  const { w, h, tiles } = grid;
  const elevations = new Float64Array(w * h);
  const known = new Uint8Array(w * h);
  for (let i = 0; i < tiles.length; i++) {
    const terrain = tiles[i]!.terrain;
    const group = exposure(i);
    if (!group || foundations.has(i) || !land.has(terrain)) continue;
    known[i] = group;
    elevations[i] = height(terrain);
  }

  // Half-tile lattice, with independent samples for visible and remembered ground.
  const stride = 2 * w + 1;
  const vertices = new Float64Array(stride * (2 * h + 1) * 2).fill(NaN);
  function sharedHeight(sx: number, sy: number, group: number): number {
    const key = (sy * stride + sx) * 2 + group - 1;
    const cached = vertices[key]!;
    if (!Number.isNaN(cached)) return cached;
    const x = Math.floor(sx / 2);
    const y = Math.floor(sy / 2);
    const left = sx % 2 ? x : Math.max(0, x - 1);
    const top = sy % 2 ? y : Math.max(0, y - 1);
    let sum = 0;
    let count = 0;
    let low = Infinity;
    let high = -Infinity;
    for (let row = top; row <= Math.min(y, h - 1); row++) {
      for (let col = left; col <= Math.min(x, w - 1); col++) {
        const i = row * w + col;
        if (known[i] !== group) continue;
        const z = elevations[i]!;
        sum += z;
        count++;
        low = Math.min(low, z);
        high = Math.max(high, z);
      }
    }
    // Keep homogeneous ground exactly flat, including negative fractional elevations.
    const mean = sum / count;
    const z = low === high ? low : mean;
    vertices[key] = z;
    return z;
  }

  const result: Array<readonly number[] | undefined> = new Array(w * h);
  for (let i = 0; i < result.length; i++) {
    const group = known[i]!;
    if (!group) continue;
    const base = elevations[i]!;
    const x = (i % w) * 2 + 1;
    const y = Math.floor(i / w) * 2 + 1;
    const samples = offsets.map(([dx, dy]) => dx || dy ? sharedHeight(x + dx, y + dy, group) : base);
    if (samples.some(z => z !== base)) result[i] = samples;
  }
  return result;
}

/** Interpolate on the same triangle fan used to draw and pick the ground. */
export function sampleTerrainElevation(z: readonly number[], u: number, v: number): number {
  const dx = Math.max(-1, Math.min(1, 2 * u - 1));
  const dy = Math.max(-1, Math.min(1, 2 * v - 1));
  const col = dx < 0 ? -1 : 1;
  const row = dy < 0 ? -3 : 3;
  const center = z[4]!;
  const xEdge = z[4 + col]!;
  const yEdge = z[4 + row]!;
  const corner = z[4 + col + row]!;
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  return ax > ay
    ? center + ax * (xEdge - center) + ay * (corner - xEdge)
    : center + ay * (yEdge - center) + ax * (corner - yEdge);
}
