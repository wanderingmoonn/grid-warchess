import { migrateRuins } from './city.ts';
import { restoreArmorPrerequisite } from './expansions.ts';
import { CURRENT_VERSION, type DecodeUse, finishDecode, migrateToLatest } from './save-migrate.ts';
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

/**
 * 读取旧版的 units/cities 或新版的 pieces，保留格子、驻军和回放引用的 ID。
 *
 * **这是全仓唯一的读档收口。** 四个入口（本机存档 `match-record`、
 * 回放 `replay-file`、地图关卡 `map-source`、导入文本 `save.importMatch`）
 * 全部经过它，所以"老存档兼容"只允许写在这里和 `save-migrate.ts`——
 * 别在入口处再手写一句 `normalizeXxx`，那正是以前变乱的根源。
 *
 * 版本处理：`version` 不再是"必须等于 4 否则丢档"（那等于发一次版老档全废），
 * 而是交给 `migrateToLatest` 逐级升到 `CURRENT_VERSION`。
 */
export function decodeGameState(
  raw: unknown,
  fallbackRules: 'legacy' | 'neutral' = 'neutral',
  use: DecodeUse = 'play',
): GameState | null {
  if (!raw || typeof raw !== 'object') return null;
  const { units, cities, pieces, ...rest } = raw as Partial<GameState> & { pieces?: unknown };
  if (typeof rest.w !== 'number' || typeof rest.h !== 'number' ||
      !Array.isArray(rest.tiles) || !rest.players || !rest.memory || !rest.config || !rest.unitTypes) {
    return null;
  }
  /*
   * 版本：认不出 / 太老 → 拒绝（返回 null，调用方走"报错 + 备份原档"）。
   * **不在这里静默丢掉**：那会让玩家看到"存档没了"而查不出原因。
   */
  if (typeof rest.version !== 'number') return null;
  const migrated = migrateToLatest(rest as GameState);
  if (!migrated) return null;
  if (migrated.report.problems.length > 0) {
    for (const p of migrated.report.problems) console.warn(`[存档] ${p}`);
  }
  /*
   * 迁移可能改了别的字段（`version` 一定改，以后 v5→v6 还会改形状），
   * 所以**用迁移后的对象**接着往下修，不能还用原始那份。
   * 单位/城还没拆出来（它们这时还在 `pieces` / `units` 里），迁移只碰
   * 顶层字段，所以直接把拆出来的三个键按原样盖回去即可。
   */
  const after = migrated.state as unknown as Partial<GameState> & { pieces?: unknown };
  const { units: _u, cities: _c, pieces: _p, ...migratedRest } = after;
  Object.assign(rest, migratedRest, { version: CURRENT_VERSION });

  const config = { ...rest.config!, facilityRules: rest.config!.facilityRules ?? fallbackRules };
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
    const state = { ...rest, config, units, cities: cities.map((city) => ({ ...tagCity(city) })) } as GameState;
    return migrateRuins(finishDecode(state, use));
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
  return migrateRuins(finishDecode({ ...rest, config, units: actors, cities: facilities } as GameState, use));
}

function validCity(city: City): boolean {
  return !!city && typeof city.id === 'string' && Number.isSafeInteger(city.size) && city.size > 0;
}
