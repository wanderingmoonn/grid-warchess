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

export interface TerrainSeams {
  edges: TerrainEdge[];
  shoreCorners: EdgeSide[];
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
