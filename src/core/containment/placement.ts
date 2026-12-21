/**
 * 收容物「从外部进场时落到哪」的落点规则（2026-12-22 R4 / B 步）。
 *
 * 作者口径（2026-12-22）：
 *   · 海鳗 → 最大的水域；没水域 → 随机一个空地；没空地 → 跟别的单位重合（兜底见 `pickFallback`）
 *   · 瘦长鬼影 / 雕像 / 蜡像 / 否决人类 → 找一块**没被视野覆盖到**的陆地
 *   · 老人 / 蜥蜴 → 城市附近；没城市 → 建筑物集中的地方；没建筑物 → 非收容物单位附近
 *   · 所有保底都换成同一个：**随机一个位置**（不管是不是空地、有没有单位）——作者 2026-12-22
 *
 * 纯函数（只读 state，不写）：给 `on*EnteredFromOutside` 钩子调用。
 * 随机一律用传入的 `hashPick`（确定性；回放/联机一致），不用 Math.random。
 */
import type { GameState, PlayerId, Terrain, UnitTypeDef } from '../types.ts';
import { boardOf, boardIds, boardIdOf } from '../board.ts';
import { WATER_TERRAINS } from '../config.ts';
import { terrainPassable, terrainNavigable } from '../terrain-defs.ts';

/**
 * 「某方此刻看不看得见这一格」——由 `rules.ts` 末尾 `installContainmentPlacement` 注入
 * （收容包不许反向 import `rules.ts`，会成环：rules → expansions → CONTAINMENT → 本文件）。
 */
let visibleQuery: ((s: GameState, p: PlayerId, x: number, y: number, board: string) => boolean) | null = null;

export function installContainmentPlacement(deps: {
  visibleTo: (s: GameState, p: PlayerId, x: number, y: number, board: string) => boolean;
}): void {
  visibleQuery = deps.visibleTo;
}

export type PlacementKind = 'eel' | 'land-hidden' | 'near-city-or-building';

/** 收容物自己的兵种定义不认识就返回 null（不该发生） */
function defOf(s: GameState, id: string): UnitTypeDef | null {
  return s.unitTypes[id] ?? null;
}

/** 这块地形能不能站人（陆军按 `terrainPassable`，水军按 `terrainNavigable`） */
function standable(s: GameState, typeId: string, board: string, x: number, y: number): boolean {
  const g = boardOf(s, board as never);
  const t = g.tiles[y * g.w + x];
  if (!t) return false;
  const def = defOf(s, typeId);
  const domain = def?.domain;
  if (domain === 'water') return terrainNavigable(t.terrain);
  if (terrainPassable(t.terrain)) return true;
  return false;
}

/** 某个兵种是否是收容物（有 `containment:anomaly` 标识） */
export function isContainmentType(s: GameState, typeId: string): boolean {
  return typeof s.unitTypes[typeId]?.traits?.['containment:anomaly'] === 'string';
}

/** 所有棋盘上可选格子的全集（按图分批） */
function eachBoardCell(s: GameState, fn: (board: string, x: number, y: number, terrain: Terrain) => void): void {
  for (const b of boardIds(s)) {
    const g = boardOf(s, b);
    for (let i = 0; i < g.tiles.length; i++) {
      const t = g.tiles[i];
      if (!t) continue;
      fn(b, i % g.w, Math.floor(i / g.w), t.terrain);
    }
  }
}

/** 这块格此刻有没有被任何一方的视野覆盖 */
function anyPlayerSees(s: GameState, board: string, x: number, y: number): boolean {
  if (!visibleQuery) return true; // 没人注入时保守：当作"看得见"（宁可不放）
  for (const p of Object.keys(s.players ?? {}) as PlayerId[]) {
    if (visibleQuery(s, p, x, y, board)) return true;
  }
  return false;
}

/**
 * **最大的连续水域**里的一个随机格（按上下左右连通分片）。
 * 返回 null = 没有水域。
 */
export function pickLargestWater(
  s: GameState,
  hashPick: (s: GameState, salt: number, n: number) => number,
  salt: number,
): { board: string; x: number; y: number } | null {
  const all: Array<{ board: string; x: number; y: number }> = [];
  eachBoardCell(s, (b, x, y, terrain) => {
    if (WATER_TERRAINS.includes(terrain)) all.push({ board: b, x, y });
  });
  if (all.length === 0) return null;
  // 连通分片（上下左右相邻）
  const key = (c: { board: string; x: number; y: number }) => `${c.board}:${c.x},${c.y}`;
  const byKey = new Map<string, (typeof all)[number]>();
  for (const c of all) byKey.set(key(c), c);
  const seen = new Set<string>();
  let best: Array<{ board: string; x: number; y: number }> = [];
  for (const start of all) {
    if (seen.has(key(start))) continue;
    const region: Array<{ board: string; x: number; y: number }> = [];
    const q = [start];
    seen.add(key(start));
    while (q.length > 0) {
      const cur = q.shift()!;
      region.push(cur);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nb = byKey.get(`${cur.board}:${cur.x + dx},${cur.y + dy}`);
        if (nb && !seen.has(key(nb))) {
          seen.add(key(nb));
          q.push(nb);
        }
      }
    }
    if (region.length > best.length) best = region;
  }
  if (best.length === 0) return null;
  const pick = best[hashPick(s, salt ^ 0x51d1, best.length)]!;
  return { board: pick.board, x: pick.x, y: pick.y };
}

/** 随机一个可以站的空地（没人站、陆地可通行），没有就 null */
export function pickRandomOpenLand(
  s: GameState,
  typeId: string,
  hashPick: (s: GameState, salt: number, n: number) => number,
  salt: number,
): { board: string; x: number; y: number } | null {
  const cand: Array<{ board: string; x: number; y: number }> = [];
  const occupied = new Set(s.units.map((u) => `${boardIdOf(u)}:${u.x},${u.y}`));
  eachBoardCell(s, (b, x, y) => {
    if (!standable(s, typeId, b, x, y)) return;
    if (occupied.has(`${b}:${x},${y}`)) return;
    cand.push({ board: b, x, y });
  });
  if (cand.length === 0) return null;
  const pick = cand[hashPick(s, salt ^ 0x0a11, cand.length)]!;
  return { board: pick.board, x: pick.x, y: pick.y };
}

/** 一块没被任何一方视野覆盖到的陆地（随机一块），没有就 null */
export function pickVisibleFreeLand(
  s: GameState,
  typeId: string,
  hashPick: (s: GameState, salt: number, n: number) => number,
  salt: number,
): { board: string; x: number; y: number } | null {
  const cand: Array<{ board: string; x: number; y: number }> = [];
  const occupied = new Set(s.units.map((u) => `${boardIdOf(u)}:${u.x},${u.y}`));
  eachBoardCell(s, (b, x, y) => {
    if (!standable(s, typeId, b, x, y)) return;
    if (occupied.has(`${b}:${x},${y}`)) return;
    if (anyPlayerSees(s, b, x, y)) return;
    cand.push({ board: b, x, y });
  });
  if (cand.length === 0) return null;
  const pick = cand[hashPick(s, salt ^ 0x7a3d, cand.length)]!;
  return { board: pick.board, x: pick.x, y: pick.y };
}

/**
 * **城市附近 → 建筑物附近 → 非收容物单位附近**（老人 / 蜥蜴）。
 * 顺序满足就停；都没有 → null（调用方走兜底）。
 */
export function pickNearCityOrBuilding(
  s: GameState,
  typeId: string,
  hashPick: (s: GameState, salt: number, n: number) => number,
  salt: number,
): { board: string; x: number; y: number } | null {
  const pickFrom = (cand: Array<{ board: string; x: number; y: number }>, tag: number) => {
    if (cand.length === 0) return null;
    const p = cand[hashPick(s, salt ^ tag, cand.length)]!;
    return { board: p.board, x: p.x, y: p.y };
  };

  // ① 城市附近的格子（城占地外 2 格以内）
  const cityNear: Array<{ board: string; x: number; y: number }> = [];
  for (const city of s.cities ?? []) {
    const cb = boardIdOf(city);
    const g = boardOf(s, cb);
    for (let dy = -city.size - 2; dy <= city.size + 2; dy++) {
      for (let dx = -city.size - 2; dx <= city.size + 2; dx++) {
        const x = city.x + dx;
        const y = city.y + dy;
        const t = g.tiles[y * g.w + x];
        if (!t) continue;
        if (!standable(s, typeId, cb, x, y)) continue;
        cityNear.push({ board: cb, x, y });
      }
    }
  }
  const nearCity = pickFrom(cityNear, 0x1111);
  if (nearCity) return nearCity;

  // ② 建筑物（`category === 'building'`）附近
  const buildingNear: Array<{ board: string; x: number; y: number }> = [];
  const buildings = s.units.filter((u) => s.unitTypes[u.type]?.category === 'building');
  for (const u of buildings) {
    const ub = boardIdOf(u);
    const g = boardOf(s, ub);
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const x = u.x + dx;
        const y = u.y + dy;
        const t = g.tiles[y * g.w + x];
        if (!t) continue;
        if (!standable(s, typeId, ub, x, y)) continue;
        buildingNear.push({ board: ub, x, y });
      }
    }
  }
  const nearBuilding = pickFrom(buildingNear, 0x2222);
  if (nearBuilding) return nearBuilding;

  // ③ 非收容物单位附近
  const unitNear: Array<{ board: string; x: number; y: number }> = [];
  const others = s.units.filter((u) => !isContainmentType(s, u.type));
  for (const u of others) {
    const ub = boardIdOf(u);
    const g = boardOf(s, ub);
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const x = u.x + dx;
        const y = u.y + dy;
        const t = g.tiles[y * g.w + x];
        if (!t) continue;
        if (!standable(s, typeId, ub, x, y)) continue;
        unitNear.push({ board: ub, x, y });
      }
    }
  }
  return pickFrom(unitNear, 0x3333);
}

/**
 * 统一兜底（作者 2026-12-22）：**随机一个位置**——不管是不是空地、有没有单位。
 * 用当前棋盘上的任意一格（只要求存在）。
 */
export function pickFallback(
  s: GameState,
  hashPick: (s: GameState, salt: number, n: number) => number,
  salt: number,
): { board: string; x: number; y: number } {
  const ids = boardIds(s);
  const idsPick = ids[hashPick(s, salt ^ 0xfeed, ids.length)]!;
  const g = boardOf(s, idsPick);
  const i = hashPick(s, salt ^ 0xbeef, g.w * g.h);
  return { board: idsPick, x: i % g.w, y: Math.floor(i / g.w) };
}

/** 每个收容物一只的落点规则表（按兵种 id → 选法）。没登记的走统一兜底（随机位置）。 */
export function pickPlacement(
  s: GameState,
  typeId: string,
  hashPick: (s: GameState, salt: number, n: number) => number,
  salt = 1,
): { board: string; x: number; y: number } {
  const kind: PlacementKind | null =
    typeId === 'giant-eel' ? 'eel'
      : typeId === 'slender-man' || typeId === 'statue' || typeId === 'wax-effigy' || typeId === 'chicken-human'
        ? 'land-hidden'
        : typeId === 'horror-elder' || typeId === 'immortal-lizard'
          ? 'near-city-or-building'
          : null;

  if (kind === 'eel') {
    return (
      pickLargestWater(s, hashPick, salt) ??
      pickRandomOpenLand(s, typeId, hashPick, salt) ??
      pickFallback(s, hashPick, salt)
    );
  }
  if (kind === 'land-hidden') {
    return pickVisibleFreeLand(s, typeId, hashPick, salt) ?? pickFallback(s, hashPick, salt);
  }
  if (kind === 'near-city-or-building') {
    return pickNearCityOrBuilding(s, typeId, hashPick, salt) ?? pickFallback(s, hashPick, salt);
  }
  return pickFallback(s, hashPick, salt);
}
