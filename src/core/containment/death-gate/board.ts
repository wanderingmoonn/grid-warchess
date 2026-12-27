/**
 * 死境 · 造图 + 巢穴 + 落点。
 *
 * 口径：
 *   · 死境 = 一张异空间图（`kind: 'space'`，id = `death-gate`）；**建图 = 进场**，
 *     在 `onSpaceEnteredFromOutside` 调 `ensureDeathRealm`；
 *   · 地形：**平原 + 高山**两种随机；**中央 3×3 是巢穴**（黑地形，属性同平原）；
 *   · 建图时在死境**随机空地摆 4~8 个生门**（建筑单位）；
 *   · 进死境的单位落点：死境随机空地（见 `pickRandomSpot`）。
 *
 * 随机全走 `hashPick`（确定性，不推进 `s.seed`），保证回放一致。
 */
import type { Board, BoardId, GameState, Unit } from '../../types.ts';
import { earthW, earthH } from '../../query.ts';
import {
  DEATH_NEST,
  DEATH_REALM_BOARD,
  NEST_CENTER_KEY,
  SPAWN_MAX,
  SPAWN_MIN,
} from './data.ts';

type HashPick = (s: GameState, salt: number, n: number) => number;

/** 死境图建过没有（= 死境之门进场没进场） */
export function hasDeathRealm(s: GameState): boolean {
  return !!s.boards?.[DEATH_REALM_BOARD];
}

/** 死境图上的某类单位（活着的） */
export function realmUnitsOf(s: GameState, type: string): Unit[] {
  return s.units.filter((u) => u.hp > 0 && u.type === type && (u.board ?? 'earth') === DEATH_REALM_BOARD);
}

/** 巢穴中心（3×3 的正中一格）：存在 `board.custom` 里 */
export function nestCenterOf(s: GameState): { x: number; y: number } | null {
  const b = s.boards?.[DEATH_REALM_BOARD];
  const c = (b?.custom as Record<string, unknown> | undefined)?.[NEST_CENTER_KEY];
  if (c && typeof c === 'object') {
    const { x, y } = c as { x?: number; y?: number };
    if (typeof x === 'number' && typeof y === 'number') return { x, y };
  }
  return null;
}

/** 巢穴 3×3 的全部格子（中心 ±1） */
export function nestCells(s: GameState): Array<{ x: number; y: number }> {
  const c = nestCenterOf(s);
  if (!c) return [];
  const out: Array<{ x: number; y: number }> = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) out.push({ x: c.x + dx, y: c.y + dy });
  return out;
}

/** 这一格是不是巢穴 3×3 里的一格 */
export function inNest(s: GameState, x: number, y: number): boolean {
  const c = nestCenterOf(s);
  if (!c) return false;
  return Math.abs(x - c.x) <= 1 && Math.abs(y - c.y) <= 1;
}

/** 死境图的边长：跟地球一样大（取地球宽高最大值，夹到合理范围） */
export function deathRealmSize(s: GameState): number {
  const size = Math.max(12, Math.max(earthW(s) || 24, earthH(s) || 24));
  return size;
}

/**
 * 造死境图的格子表：平原 + 高山随机；中央 3×3 是巢穴。
 * 返回 Board（还没放进 state.boards）。
 */
export function createDeathRealmBoard(sizeIn: number, hashPick: (salt: number, n: number) => number): Board {
  const size = Math.max(12, Math.min(48, Math.floor(sizeIn) || 24));
  const tiles = [];
  for (let i = 0; i < size * size; i++) {
    const r = hashPick(0x9e37 + i * 131, 100);
    tiles.push({ terrain: (r < 25 ? 'mountain' : 'plain') as 'mountain' | 'plain', cityId: null });
  }
  const cx = Math.floor(size / 2);
  const cy = Math.floor(size / 2);
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const x = cx + dx;
      const y = cy + dy;
      if (x < 0 || y < 0 || x >= size || y >= size) continue;
      tiles[y * size + x] = { terrain: DEATH_NEST as 'plain' | 'mountain', cityId: null };
    }
  }
  return {
    id: DEATH_REALM_BOARD,
    kind: 'space',
    name: '死境',
    w: size,
    h: size,
    tiles,
    custom: { [NEST_CENTER_KEY]: { x: cx, y: cy } },
  };
}

/** 在死境里找一格可站空地（非高山/水；可避开巢穴；不挑有单位的格） */
export function pickRandomSpot(
  s: GameState,
  hashPick: HashPick,
  salt: number,
  board: BoardId = DEATH_REALM_BOARD,
  avoidNest = false,
): { x: number; y: number } | null {
  const b = s.boards?.[board];
  if (!b) return null;
  const pool: Array<{ x: number; y: number }> = [];
  for (let y = 0; y < b.h; y++) {
    for (let x = 0; x < b.w; x++) {
      const t = b.tiles[y * b.w + x];
      if (!t) continue;
      if (t.terrain === 'mountain' || t.terrain === 'void' || t.terrain === 'water' || t.terrain === 'deep') continue;
      if (avoidNest && board === DEATH_REALM_BOARD && inNest(s, x, y)) continue;
      if (s.units.some((u) => u.hp > 0 && (u.board ?? 'earth') === board && u.x === x && u.y === y)) continue;
      pool.push({ x, y });
    }
  }
  if (pool.length === 0) return null;
  const idx = Math.min(pool.length - 1, Math.max(0, hashPick(s, salt, pool.length)));
  return pool[idx]!;
}

/** 死境里这一格能不能站（不是高山/水/虚空） */
export function realmTileOk(s: GameState, x: number, y: number): boolean {
  const b = s.boards?.[DEATH_REALM_BOARD];
  if (!b) return false;
  if (x < 0 || y < 0 || x >= b.w || y >= b.h) return false;
  const t = b.tiles[y * b.w + x];
  if (!t) return false;
  return t.terrain !== 'mountain' && t.terrain !== 'void' && t.terrain !== 'water' && t.terrain !== 'deep';
}

/** 生门个数：随机 4~8 */
export function rollSpawnCount(hashPick: HashPick, s: GameState): number {
  const n = SPAWN_MAX - SPAWN_MIN + 1;
  return SPAWN_MIN + Math.min(n - 1, Math.max(0, hashPick(s, 0x5e11, n)));
}
