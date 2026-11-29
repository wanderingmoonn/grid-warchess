/**
 * 箱子的布置（2026-11-29，肉鸽"搜"）。
 *
 * 只放**平地**：箱子的作用是"让你愿意为它多走几步、多冒一分险"，
 * 放进森林丘陵就变成"这座山里有东西，但你得先花两回合爬"，
 * 那种摩擦不产生决策，只产生烦躁。
 *
 * 也不放在城边两格内：开局城门口就摆三个箱子，等于白送。
 */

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

/**
 * 在图上撒 `count` 个箱子。
 *
 * @param nearCities 城边多少格内不放（默认 2）
 */
export function placeChests(state: GameState, count: number, seed: number, nearCities = 2): Chest[] {
  const rnd = lcg(seed ^ 0x51ed270b);
  const blocked = new Set<number>();
  for (const u of state.units) blocked.add(u.y * state.w + u.x);
  for (const c of state.cities) {
    for (let dy = -nearCities; dy <= nearCities; dy += 1) {
      for (let dx = -nearCities; dx <= nearCities; dx += 1) {
        const x = c.x + dx;
        const y = c.y + dy;
        if (x < 0 || y < 0 || x >= state.w || y >= state.h) continue;
        blocked.add(y * state.w + x);
      }
    }
  }

  const spots: number[] = [];
  for (let i = 0; i < state.tiles.length; i += 1) {
    const t = state.tiles[i];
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
    const x = idx % state.w;
    const y = Math.floor(idx / state.w);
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
 *   · 建筑天然不动、会自动开火，不需要给 AI 加"守点"角色（那是最大的一块工作量）；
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
  const taken = new Set<number>();
  for (const u of state.units) taken.add(u.y * state.w + u.x);
  for (const c of state.chests ?? []) taken.add(c.y * state.w + c.x);
  for (const c of chests) taken.add(c.y * state.w + c.x);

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
      if (x < 0 || y < 0 || x >= state.w || y >= state.h) continue;
      const idx = y * state.w + x;
      if (taken.has(idx)) continue;
      const tile = state.tiles[idx];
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
