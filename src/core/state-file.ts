import { migrateRuins } from './city.ts';
import { restoreArmorPrerequisite } from './expansions.ts';
import type { BoardUnit, City, GameState, Unit } from './types.ts';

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
