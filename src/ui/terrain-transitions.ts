import type { Terrain, Tile } from '../core/types.ts';

export type EdgeSide = 'north' | 'east' | 'south' | 'west';
export type GroundSeam = 'slope' | 'woods' | 'bank';

interface SharedEdge {
  kind: GroundSeam;
  bend: number;
}

export interface TerrainEdge {
  side: EdgeSide;
  shared: SharedEdge;
}

export const HILL_SLOPE_INSET = 0.28;

export interface HillSlope {
  sides: readonly EdgeSide[];
  /** North-west, north-east, south-east and south-west. */
  corners: readonly [boolean, boolean, boolean, boolean];
}

export interface TerrainSeams {
  edges: TerrainEdge[];
  shoreCorners: EdgeSide[];
  hillSlope?: HillSlope;
}

const shoreLand = new Set<Terrain>(['plain', 'forest', 'hill', 'plateau', 'valley', 'marsh', 'dune', 'mountain']);
const water = new Set<Terrain>(['shallow', 'water', 'deep']);

function crossing(a: Terrain, b: Terrain): GroundSeam | undefined {
  if ((a === 'shallow' && shoreLand.has(b)) || (b === 'shallow' && shoreLand.has(a))) return 'bank';
  if (a === 'plain' || b === 'plain') {
    if (a === 'hill' || b === 'hill') return 'slope';
    if (a === 'forest' || b === 'forest') return 'woods';
  }
}

const corners = [
  { side: 'north', dx: -1, dy: -1 },
  { side: 'east', dx: 1, dy: -1 },
  { side: 'south', dx: 1, dy: 1 },
  { side: 'west', dx: -1, dy: 1 },
] as const;

/** Each east or south boundary is visited once. Unknown cells have exposure 0. */
export function terrainSeams(
  grid: { w: number; h: number; tiles: readonly Tile[] },
  exposure: (index: number) => number,
  cityCells: ReadonlyMap<number, string>,
  withHillSlope = true,
): Array<TerrainSeams | undefined> {
  const { w, h, tiles } = grid;
  const result: Array<TerrainSeams | undefined> = new Array(w * h);
  const visible = new Uint8Array(w * h);
  const terrain = tiles.map((tile, i) => {
    visible[i] = exposure(i);
    return visible[i] && !cityCells.has(i) ? tile.terrain : undefined;
  });
  const ensure = (index: number) => result[index] ??= { edges: [], shoreCorners: [] };

  function connect(i: number, j: number, side: EdgeSide, opposite: EdgeSide): void {
    const a = terrain[i];
    const b = terrain[j];
    if (a === undefined || b === undefined || visible[i] !== visible[j]) return;
    const kind = crossing(a, b);
    if (!kind) return;
    const bend = (((Math.imul(i + 1, 73_856_093) ^ Math.imul(j + 1, 19_349_663)) >>> 0) % 7 - 3) / 50;
    const shared = { kind, bend };
    ensure(i).edges.push({ side, shared });
    ensure(j).edges.push({ side: opposite, shared });
  }

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const index = y * w + x;
      if (terrain[index] === undefined) continue;
      if (x + 1 < w) connect(index, index + 1, 'east', 'west');
      if (y + 1 < h) connect(index, index + w, 'south', 'north');
      if (terrain[index] !== 'shallow') continue;
      // A projecting point of land can touch the water at only one corner.
      for (const { side, dx, dy } of corners) {
        if (x + dx < 0 || x + dx >= w || y + dy < 0 || y + dy >= h) continue;
        const horizontal = index + dx;
        const vertical = index + dy * w;
        const diagonal = horizontal + dy * w;
        if (visible[horizontal] !== visible[index] || visible[vertical] !== visible[index] ||
            visible[diagonal] !== visible[index]) continue;
        if (water.has(terrain[horizontal]!) && water.has(terrain[vertical]!) && shoreLand.has(terrain[diagonal]!)) {
          ensure(index).shoreCorners.push(side);
        }
      }
    }
  }
  if (!withHillSlope) return result;

  // Leave the highest surfaces intact beside city foundations and bridges.
  const blocked = new Uint8Array(w * h);
  for (let i = 0; i < terrain.length; i++) {
    if (terrain[i] !== 'hill') continue;
    const x = i % w;
    const sides = [i >= w ? i - w : -1, x + 1 < w ? i + 1 : -1, i + w, x > 0 ? i - 1 : -1];
    if (sides.some(j => visible[j] === visible[i] && (terrain[j] === 'bridge' || cityCells.has(j)))) {
      blocked[i] = 1;
    }
  }

  // Join the slope of every hill that shares a fully visible plain/hill corner.
  // A corner next to any other terrain, foundation, or fog boundary keeps the old height.
  const stride = w + 1;
  const lowerCorners = new Set<number>();
  for (let y = 1; y < h; y++) {
    for (let x = 1; x < w; x++) {
      const i = y * w + x;
      const around = [i - w - 1, i - w, i - 1, i];
      if (!visible[i] || !around.every(j =>
        visible[j] === visible[i] && !blocked[j] && (terrain[j] === 'hill' || terrain[j] === 'plain')
      )) continue;
      if (around.some(j => terrain[j] === 'hill') && around.some(j => terrain[j] === 'plain')) {
        lowerCorners.add(y * stride + x);
      }
    }
  }

  for (let i = 0; i < terrain.length; i++) {
    if (terrain[i] !== 'hill' || blocked[i]) continue;
    const nw = Math.floor(i / w) * stride + i % w;
    const corners: HillSlope['corners'] = [
      lowerCorners.has(nw), lowerCorners.has(nw + 1),
      lowerCorners.has(nw + stride + 1), lowerCorners.has(nw + stride),
    ];
    const sides = result[i]?.edges.filter(edge => edge.shared.kind === 'slope').map(edge => edge.side) ?? [];
    if (sides.length || corners.some(Boolean)) ensure(i).hillSlope = { sides, corners };
  }

  return result;
}

/** World-space coordinates, clockwise from the start of each side. */
export function edgePoint(side: EdgeSide, offset: number, inset: number): [number, number] {
  switch (side) {
    case 'north': return [offset, inset];
    case 'east': return [1 - inset, offset];
    case 'south': return [1 - offset, 1 - inset];
    case 'west': return [inset, 1 - offset];
  }
}
