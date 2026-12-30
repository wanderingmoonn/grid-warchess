/**
 * 箱子的布置（2026-11-29，肉鸽"搜"）。
 *
 * 只放**平地**：箱子的作用是"让你愿意为它多走几步、多冒一分险"，
 * 放进森林丘陵就变成"这座山里有东西，但你得先花两回合爬"，
 * 那种摩擦不产生决策，只产生烦躁。
 *
 * 也不放在城边两格内：开局城门口就摆三个箱子，等于白送。
 */

import { EARTH } from '../board.ts';
import { earthW, earthH, earthTiles, tilesOfUnit, unitsOnBoard } from '../query.ts';
import type { Chest, GameState } from '../types.ts';

/** 档位权重：散落 6 / 上锁 3 / 守卫 1 */
const TIER_POOL: Array<1 | 2 | 3> = [1, 1, 1, 1, 1, 1, 2, 2, 2, 3];

function lcg(seed: number): () => number {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

/** 宝箱、守卫和增援共用占地，不能落在大型机体的非锚点格。 */
export function occupiedUnitCells(state: GameState): Set<number> {
  const cells = new Set<number>();
  const width = earthW(state);
  for (const u of unitsOnBoard(state, EARTH)) {
    for (const p of tilesOfUnit(state, u)) cells.add(p.y * width + p.x);
  }
  return cells;
}

/**
 * 在图上撒 `count` 个箱子。
 *
 * @param nearCities 城边多少格内不放（默认 2）
 */
export function placeChests(state: GameState, count: number, seed: number, nearCities = 2): Chest[] {
  const rnd = lcg(seed ^ 0x51ed270b);
  const blocked = occupiedUnitCells(state);
  for (const c of state.cities) {
    for (let dy = -nearCities; dy <= nearCities; dy += 1) {
      for (let dx = -nearCities; dx <= nearCities; dx += 1) {
        const x = c.x + dx;
        const y = c.y + dy;
        if (x < 0 || y < 0 || x >= earthW(state) || y >= earthH(state)) continue;
        blocked.add(y * earthW(state) + x);
      }
    }
  }

  const spots: number[] = [];
  for (let i = 0; i < earthTiles(state).length; i += 1) {
    const t = earthTiles(state)[i];
    if (!t || t.terrain !== 'plain') continue;
    if (t.cityId) continue;
    if (blocked.has(i)) continue;
    spots.push(i);
  }
  // 洗牌（确定性）：Fisher-Yates
  for (let i = spots.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rnd() * (i + 1));
    [spots[i], spots[j]] = [spots[j]!, spots[i]!];
  }

  const out: Chest[] = [];
  for (const idx of spots) {
    if (out.length >= Math.max(0, Math.floor(count))) break;
    const x = idx % earthW(state);
    const y = Math.floor(idx / earthW(state));
    const tier = TIER_POOL[Math.floor(rnd() * TIER_POOL.length)] ?? 1;
    out.push({ x, y, tier });
  }
  return out;
}

/** 守卫塔按城市时代选：1–2 箭塔/要塞，3 炮台，4 要塞炮，5+ 地堡 */
function guardTowerFor(era: number): string {
  const e = Math.max(1, Math.floor(era));
  if (e <= 2) return 'tower';
  if (e === 3) return 'battery';
  if (e === 4) return 'fortress';
  return 'bunker';
}

/**
 * 三档箱的守卫（2026-11-29）。
 *
 * **用建筑而不是"驻守的兵"**，理由：
 *   · 建筑天然不动、会反应射击，不需要给 AI 加"守点"角色（那是最大的一块工作量）；
 *   · 玩家一眼看得出"这个箱子有东西罩着"，不用猜；
 *   · 打不打是纯决策：绕过去、还是花几回合把塔拆了。
 *
 * 找不到合法落点（周围全是水/城/单位）就不放——宁可没守卫，也不要叠在一起。
 */
export function placeGuards(
  state: GameState,
  chests: readonly Chest[],
  era: number,
): { type: string; x: number; y: number }[] {
  const type = guardTowerFor(era);
  const taken = occupiedUnitCells(state);
  for (const c of state.chests ?? []) taken.add(c.y * earthW(state) + c.x);
  for (const c of chests) taken.add(c.y * earthW(state) + c.x);

  const out: { type: string; x: number; y: number }[] = [];
  for (const c of chests) {
    if (c.tier !== 3) continue;
    let placed = false;
    // 先看四邻（正交），再看斜角：贴着放才有"守着"的味道
    const ring = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [-1, 1],
      [1, -1],
      [-1, -1],
    ] as const;
    for (const [dx, dy] of ring) {
      const x = c.x + dx;
      const y = c.y + dy;
      if (x < 0 || y < 0 || x >= earthW(state) || y >= earthH(state)) continue;
      const idx = y * earthW(state) + x;
      if (taken.has(idx)) continue;
      const tile = earthTiles(state)[idx];
      if (!tile || tile.terrain !== 'plain' || tile.cityId) continue;
      taken.add(idx);
      out.push({ type, x, y });
      placed = true;
      break;
    }
    if (!placed) continue;
  }
  return out;
}

/**
 * 撤离点（2026-11-29）。
 *
 * 优先撒在**边角**：撤离点该在地图的"出口"，而不是城市隔壁——
 * 摆在城门口的话，"要不要深入去搜"这个决策就被取消了。
 *
 * 返回 2 个点（一格一个），彼此至少隔开 4 格，避免两个点挤在一起。
 */
export function placeEvacZones(state: GameState, count = 2, seed = 1): { x: number; y: number }[] {
  const rnd = lcg(seed ^ 0x2f9e1d3b);
  const taken = new Set<number>();
  for (const u of state.units) taken.add(u.y * earthW(state) + u.x);
  for (const c of state.chests ?? []) taken.add(c.y * earthW(state) + c.x);
  for (const c of state.cities) {
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const x = c.x + dx;
        const y = c.y + dy;
        if (x < 0 || y < 0 || x >= earthW(state) || y >= earthH(state)) continue;
        taken.add(y * earthW(state) + x);
      }
    }
  }

  const cand: number[] = [];
  for (let y = 0; y < earthH(state); y += 1) {
    for (let x = 0; x < earthW(state); x += 1) {
      const idx = y * earthW(state) + x;
      if (taken.has(idx)) continue;
      const tile = earthTiles(state)[idx];
      if (!tile || tile.terrain !== 'plain' || tile.cityId) continue;
      // 只在离边缘 3 格以内的位置挑
      const edge = Math.min(x, y, earthW(state) - 1 - x, earthH(state) - 1 - y);
      if (edge > 3) continue;
      cand.push(idx);
    }
  }
  for (let i = cand.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rnd() * (i + 1));
    [cand[i], cand[j]] = [cand[j]!, cand[i]!];
  }

  const out: { x: number; y: number }[] = [];
  for (const idx of cand) {
    if (out.length >= count) break;
    const x = idx % earthW(state);
    const y = Math.floor(idx / earthW(state));
    if (out.some((z) => Math.max(Math.abs(z.x - x), Math.abs(z.y - y)) < 4)) continue;
    out.push({ x, y });
  }
  return out;
}
