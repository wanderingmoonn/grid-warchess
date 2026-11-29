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
