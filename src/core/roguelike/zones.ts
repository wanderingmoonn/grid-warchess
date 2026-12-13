import type { LevelDef } from '../level.ts';
import type { GameState } from '../types.ts';
import { earthTiles } from '../query.ts';
import { placeChests } from './loot-spots.ts';

export interface ExtractZone {
  id: string;
  name: string;
  era: number;
  size: number;
  chestCount: number;
  deepRadius: number;
  guards: string[];
  permitPool: string[];
}

function zone(era: number, name: string, size: number, guards: string[]): ExtractZone {
  return {
    id: 'zone-e' + era, name, era, size, chestCount: era + 3,
    deepRadius: Math.floor(size * 0.65), guards, permitPool: era === 1 ? [] : [...guards],
  };
}

export const EXTRACT_ZONES: readonly ExtractZone[] = [
  zone(1, '林间前哨', 16, ['militia', 'archer', 'ge']),
  zone(2, '古道哨所', 18, ['spearman', 'longbow', 'knight', 'crossbow']),
  zone(3, '火药要塞', 20, ['musketeer', 'mortar', 'halberdier', 'hussar']),
  zone(4, '工业焦土', 24, ['rifleman', 'mg', 'armoredcar']),
  zone(5, '钢铁战区', 32, ['commando', 'tank', 'artillery', 'hmg']),
];

export function zoneById(id?: string) {
  return EXTRACT_ZONES.find(z => z.id === id);
}

export function buildZoneLevel(zone: ExtractZone, seed: number): LevelDef {
  const { size, name, id, era, guards } = zone;
  let s = seed >>> 0;
  // 中路留通道，两翼林带之间留出纵向巡逻道。
  const lanes = [Math.round(size * 0.56) + (era >= 3 ? 1 : 0), Math.round(size * 0.72)];
  const patrols = era >= 3 ? 2 : 1;
  const mid = Math.floor(size / 2);
  const rows = Array.from({ length: size }, (_, y) =>
    Array.from({ length: size }, (_, x) => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return x > 3 && x < size - 4 && !lanes.includes(x) && Math.abs(y - mid) > 1 && s % 10 < 2 ? 'f' : '.';
    }).join(''));
  return {
    id: 'level:' + id, version: 1, name, brief: '搜集物资，返回己方城市撤离。',
    map: { id: 'map:' + id, name, w: size, h: size, rows, citiesA: [{ x: 2, y: mid - 1 }], citiesB: [], source: 'user' },
    seats: { count: 2, ai: ['B'], cityless: ['B'] },
    deploy: { A: [], B: Array.from({ length: era + 2 }, (_, i) => ({
      type: guards[i % guards.length],
      x: i < patrols ? lanes[i] : size - 3,
      y: i < patrols ? mid + (i ? 3 : -3) : mid - (era + 1 - patrols) + 2 * (i - patrols),
      aiProfile: i < patrols ? 'core:patrol' : 'core:sentry', aiAutonomy: 1,
    })) },
    setup: { startEra: era }, ai: { pressure: 1 },
  };
}

export function zoneChests(state: GameState, zone: ExtractZone, seed: number) {
  // 在同一份种子洗牌里分区取样，避免大图所有散落箱恰好都在守军身后。
  const pool = placeChests(state, zone.size ** 2, seed);
  const { size, chestCount } = zone;
  const mid = size / 2;
  return Array.from({ length: chestCount }, (_, i) => {
    const index = pool.findIndex(p => {
      if (i < 2) return p.x >= 5 && p.x <= Math.floor(size * (i ? 0.43 : 0.37)) &&
        Math.abs(p.y - mid) <= 4 && (i ? p.y >= mid : p.y < mid);
      if (i === 2) return Math.abs(p.x - Math.round(size * 0.61)) <= 1;
      return p.x >= Math.floor(size * (i >= 5 ? 0.8 : 0.68));
    });
    const chest = pool.splice(Math.max(0, index), 1)[0];
    chest.tier = i < 3 ? 1 : i < 5 ? 2 : 3;
    return chest;
  });
}

type Point = { x: number; y: number };
const dist = (a: Point, b: Point) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const point = ({ x, y }: Point) => ({ x, y });

/** 铺完箱子和塔后再定岗。只在新局调用，续盘保留原来的锚点。 */
export function bindZoneAiAnchors(state: GameState, zone: ExtractZone): void {
  const { size } = zone;
  const chests = state.chests ?? [];
  const deep = chests.filter(c => c.tier >= 2);
  const reserved = new Set(state.units.map(u => u.y * size + u.x));
  const plain = earthTiles(state).flatMap((t, i) =>
    t.terrain === 'plain' && !t.cityId && !reserved.has(i) ? [{ x: i % size, y: Math.floor(i / size) }] : []);
  for (const u of state.units) {
    if (u.owner !== 'B' || !u.custom) continue;
    const profile = u.custom.unitAiProfile;
    if (profile === 'core:sentry') {
      const leash = 3;
      const chest = [...deep].sort((a, b) => dist(u, a) - dist(u, b))[0];
      const near = plain.filter(p => !reserved.has(p.y * size + p.x) && dist(u, p) <= leash);
      const best = chest && near.sort((a, b) => dist(a, chest) - dist(b, chest) || dist(a, u) - dist(b, u))[0];
      const home = best && dist(best, chest) < dist(u, chest) ? best : point(u);
      reserved.add(home.y * size + home.x);
      Object.assign(u.custom, { aiHome: home, aiLeash: leash });
    } else if (profile === 'core:patrol') {
      const direction = u.y < size / 2 ? 1 : -1;
      const candidates = plain.filter(p => p.x === u.x &&
        (p.y - u.y) * direction >= 4 && (p.y - u.y) * direction <= 8 && !reserved.has(p.y * size + p.x));
      const proximity = (p: Point) => Math.min(...chests.map(c => dist(p, c)));
      const end = candidates.sort((a, b) => proximity(a) - proximity(b) || dist(a, u) - dist(b, u))[0] ?? point(u);
      reserved.add(end.y * size + end.x);
      Object.assign(u.custom, { aiHome: point(u), aiPatrolTo: end, aiLeash: 3 });
    }
  }
}
