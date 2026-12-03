import { migrateRuins } from './city.ts';
import { restoreArmorPrerequisite } from './expansions.ts';
import { resolveTerrainId, terrainTableFor } from './terrain-defs.ts';
import type { Board, BoardUnit, City, GameState, Tile, Unit } from './types.ts';

/** 文件统一记录棋盘上的单位。引擎读入后按行为保留两张列表。 */
export type StoredGameState = Omit<GameState, 'units' | 'cities'> & { pieces: BoardUnit[] };

function tagCity(city: City): City {
  return city.kind === 'city' ? city : { ...city, kind: 'city' };
}

export function encodeGameState(state: GameState): StoredGameState {
  const { units, cities, ...rest } = state;
  return { ...rest, pieces: [...units, ...cities.map(tagCity)] };
}

/** 读取旧版的 units/cities 或新版的 pieces，保留格子、驻军和回放引用的 ID。 */
export function decodeGameState(raw: unknown, fallbackRules: 'legacy' | 'neutral' = 'neutral'): GameState | null {
  if (!raw || typeof raw !== 'object') return null;
  const { units, cities, pieces, ...rest } = raw as Partial<GameState> & { pieces?: unknown };
  if (rest.version !== 4 || typeof rest.w !== 'number' || typeof rest.h !== 'number' ||
      !Array.isArray(rest.tiles) || !rest.players || !rest.memory || !rest.config || !rest.unitTypes) {
    return null;
  }
  const config = { ...rest.config, facilityRules: rest.config.facilityRules ?? fallbackRules };
  if (Array.isArray(config.expansionIds)) config.expansionIds = restoreArmorPrerequisite(config.expansionIds);
  /*
   * 地形名兜底（2026-12-03 步 3）。
   *
   * 地形名是存进存档的字符串，以后把月壤搬进太空包、玩家又关掉太空包读老档，
   * 那一格就查不到主人了。以前这种格子当平原——平原看起来完全正常，坏数据
   * 静默混过去。现在改成虚空 + 一条警告：地表图上跑不动、打不着，一眼看得出。
   *
   * 放在这里而不是等渲染/规则层各自兜：**读进来那一刻就修好**，
   * 后面所有代码（规则、AI、回放、导出）看到的地形表都是干净的。
   */
  const terrainTable = terrainTableFor(config.expansionIds ?? []);
  const warn = (msg: string): void => console.warn(`[存档] ${msg}`);
  const fixTiles = (tiles: Tile[], where: string): Tile[] => {
    let changed = 0;
    const out = tiles.map((t) => {
      if (!t || typeof t.terrain !== 'string') return t;
      const hit = resolveTerrainId(t.terrain, terrainTable, (m) => warn(`${where}：${m}`));
      if (hit === t.terrain) return t;
      changed += 1;
      return { ...t, terrain: hit };
    });
    if (changed > 0) console.warn(`[存档] ${where} 有 ${changed} 格地形认不出来，已按虚空处理`);
    return out;
  };
  rest.tiles = fixTiles(rest.tiles as Tile[], '地球');
  if (rest.boards) {
    const boards = rest.boards as Record<string, Board>;
    const next: Record<string, Board> = {};
    for (const [id, b] of Object.entries(boards)) {
      next[id] = b && Array.isArray(b.tiles) ? { ...b, tiles: fixTiles(b.tiles, `图 ${id}`) } : b;
    }
    rest.boards = next;
  }

  if (pieces === undefined) {
    if (!Array.isArray(units) || !Array.isArray(cities) || !cities.every(validCity)) return null;
    return migrateRuins({ ...rest, config, units, cities: cities.map((city) => ({ ...tagCity(city) })) } as GameState);
  }

  if (!Array.isArray(pieces) || units !== undefined || cities !== undefined) return null;
  const actors: Unit[] = [];
  const facilities: City[] = [];
  for (const piece of pieces) {
    if (!piece || typeof piece !== 'object' || typeof piece.id !== 'string') return null;
    if (piece.kind === 'city' && validCity(piece)) facilities.push({ ...piece });
    else if (piece.kind === undefined && typeof piece.type === 'string') actors.push(piece);
    else return null;
  }
  return migrateRuins({ ...rest, config, units: actors, cities: facilities } as GameState);
}

function validCity(city: City): boolean {
  return !!city && typeof city.id === 'string' && Number.isSafeInteger(city.size) && city.size > 0;
}
