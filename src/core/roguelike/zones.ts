import type { LevelDef } from '../level.ts';
import type { GameState } from '../types.ts';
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
  // 中轴道路与守军列留平地。
  const mid = Math.floor(size / 2);
  const rows = Array.from({ length: size }, (_, y) =>
    Array.from({ length: size }, (_, x) => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return x > 3 && x < size - 4 && Math.abs(y - mid) > 1 && s % 7 === 0 ? 'f' : '.';
    }).join(''));
  return {
    id: 'level:' + id, version: 1, name, brief: '搜集物资，返回己方城市撤离。',
    map: { id: 'map:' + id, name, w: size, h: size, rows, citiesA: [{ x: 2, y: mid - 1 }], citiesB: [], source: 'user' },
    seats: { count: 2, ai: ['B'], cityless: ['B'] },
    deploy: { A: [], B: Array.from({ length: era + 2 }, (_, i) => ({
      type: guards[i % guards.length], x: size - 4 + i % 2, y: mid - era - 1 + 2 * i,
    })) },
    setup: { startEra: era }, ai: { pressure: 1 },
  };
}

export function zoneChests(state: GameState, zone: ExtractZone, seed: number) {
  const chests = placeChests(state, zone.chestCount, seed);
  // 高危箱优先放远处，同时保证没有钥匙时仍有散落箱可开。
  const city = state.cities.find(c => c.owner === 'A')!;
  const distance = (c: typeof chests[number]) => Math.abs(c.x - city.x) + Math.abs(c.y - city.y);
  chests.sort((a, b) => distance(a) - distance(b));
  for (const [i, chest] of chests.entries()) {
    chest.tier = i < 3 ? 1 : i < 5 ? 2 : 3;
  }
  return chests;
}
