/**
 * 「甜味空气糖」（2026-12-22 R4 / C 步）的使用效果（`ItemDef.onUse`）。
 *
 * 用一颗糖做三件事（用户 2026-12-22）：
 *   1. 给使用者挂上「生物力场」能力（写进 `u.extraAbilities`，永久——直到没交维护费）；
 *   2. **在别的随机空地再放一件**同样的糖：从**这张图**的所有「能站、空着」的陆地格里，
 *      排除使用者当前位置（和已有掉落），用确定性 `hashPick` 挑一个，`state.drops`
 *      加 `item:sweet-air-candy`（`fromType: 'item:sweet-air-candy'`）。
 *      「空地」= 没有单位占着、没有别的掉落、地形可站（`terrainPassable`）；
 *      没有候选时退回「任意一格」（不原地，能选到别处就选别处）。
 *   3. 返回一句战报。
 *
 * 物品本身由 `useItemAction` 按 `consume: true` 移除（这颗糖吃掉就没了）。
 * 收容包不能 import `rules.ts`（会成环）：这里只用 `terrainPassable`（terrain-defs）
 * 和 `boardOf` 做纯查询，随机用 `hashPick` 的最小自实现（和 rules 里那份同一个公式）。
 */
import type { GameState, Unit } from '../../types.ts';
import { boardOf, boardIdOf } from '../../board.ts';
import { terrainPassable } from '../../terrain-defs.ts';
import { CANDY_FIELD_ABILITY, AIR_CANDY, CANDY_UPKEEP_GOLD, CANDY_DAMAGE_CUT } from './data.ts';
import { settleCandyUpkeep, bumpCandyEatCount, candyEatCountOf } from './hooks.ts';

/** 确定性随机（和 `rules.ts` 的 `hashPick` 同一公式、同一口径：规则层不许 Math.random） */
function hashPick(s: GameState, salt: number, n: number): number {
  const h =
    Math.imul(s.seed ^ 0x9e3779b9, 2654435761) ^
    Math.imul(s.turn + 1, 40503) ^
    Math.imul(salt + 1, 2246822519);
  return Math.abs(h) % Math.max(1, n);
}

/** 给单位挂上能力（去重；`extraAbilities` 是按 id 去重的数组） */
function grantAbility(u: Unit, abilityId: string): void {
  const list = u.extraAbilities ?? [];
  if (list.includes(abilityId)) return;
  u.extraAbilities = [...list, abilityId];
}

/**
 * 在这张图上挑一个「别的空地」放一颗糖：不是单位所在格、没被别的掉落占着、地形可通行。
 * 候选为空时退回「任意一格（尽量不是单位所在格）」；再空就返回 null（不放了）。
 */
export function pickCandyDropSpot(s: GameState, u: Unit): { x: number; y: number } | null {
  const board = boardIdOf(u);
  const g = boardOf(s, board);
  const occupiedByDrop = new Set<string>();
  for (const d of s.drops ?? []) {
    if ((d.board ?? 'earth') === board) occupiedByDrop.add(`${d.x},${d.y}`);
  }
  const isFreeLand = (x: number, y: number): boolean => {
    if (x < 0 || y < 0 || x >= g.w || y >= g.h) return false;
    if (x === u.x && y === u.y) return false;
    if (occupiedByDrop.has(`${x},${y}`)) return false;
    const t = g.tiles[y * g.w + x];
    if (!t || t.cityId) return false;
    if (!terrainPassable(t.terrain)) return false;
    // 有单位站着的格不算「空地」
    if (s.units.some((o) => o.hp > 0 && o.id !== u.id && boardIdOf(o) === board && o.x === x && o.y === y)) return false;
    return true;
  };
  const cand: Array<{ x: number; y: number }> = [];
  for (let y = 0; y < g.h; y += 1) {
    for (let x = 0; x < g.w; x += 1) {
      if (isFreeLand(x, y)) cand.push({ x, y });
    }
  }
  if (cand.length > 0) {
    const pick = cand[hashPick(s, u.x * 131 + u.y * 61 + (u.id.length << 8), cand.length)]!;
    return pick;
  }
  // 没有空地：退回任意一格（不是脚下那格）
  const any: Array<{ x: number; y: number }> = [];
  for (let y = 0; y < g.h; y += 1) {
    for (let x = 0; x < g.w; x += 1) {
      if (x === u.x && y === u.y) continue;
      any.push({ x, y });
    }
  }
  if (any.length === 0) return null;
  return any[hashPick(s, 0x5eed, any.length)]!;
}

/**
 * 「甜味空气糖」的 `onUse`：
 *   1. 给使用者挂「生物力场」；
 *   2. 在别处随机空地再放一件（`state.drops` 加 `item:swe...`）；
 *   3. 返回战报。`null` = 现在用不上（理论上不该发生：只要还没能力就用得上）。
 */
export function useAirCandy(s: GameState, u: Unit, _inst: unknown): string | null {
  if (u.hp <= 0) return '已经倒下的单位不能吃';
  const already = (u.extraAbilities ?? []).includes(CANDY_FIELD_ABILITY);
  grantAbility(u, CANDY_FIELD_ABILITY);
  /* 吃糖次数 n +1（2026-12-22 用户：多次吃糖 → 「生物力场 n」，n=吃糖次数，只影响减伤 10×n） */
  bumpCandyEatCount(u);
  const n = candyEatCountOf(u);
  /*
   * 吃糖发生在回合中间：本回合的「回合开始扣费」已经过去了。这里立刻做一次本回合的
   * 维护费结算——扣得起 → 本回合立即生效；扣不起 → 本回合标记为失效（下回合开始再算）。
   * `settleCandyUpkeep` 带 `air-candy:paidTurn` 防重，回合开始再调也不会重复扣。
   */
  settleCandyUpkeep(s, u.owner);
  const active = s.config?.candyIgnoreUpkeep === true
    || (u.custom as Record<string, unknown> | undefined)?.['air-candy:activeTurn'] !== undefined;
  s.drops = s.drops ?? [];
  const spot = pickCandyDropSpot(s, u);
  if (spot) {
    s.drops.push({ x: spot.x, y: spot.y, ...(boardIdOf(u) !== 'earth' ? { board: boardIdOf(u) } : {}), fromType: `item:${AIR_CANDY}` });
  }
  const tail = active ? '' : `（金库不足 ${CANDY_UPKEEP_GOLD} 金，本回合能力失效）`;
  return already
    ? `生物力场叠到 ${n} 层（减伤 ${CANDY_DAMAGE_CUT * n}）${tail}；甜味空气糖在别处又出现了一颗`
    : `获得「生物力场 1」（减伤 ${CANDY_DAMAGE_CUT}）${tail}；甜味空气糖在别处又出现了一颗`;
}

/** `useProblem`：能不能吃（现在没有用不上的情形——只要单位活着就能吃） */
export function airCandyUseProblem(_s: GameState, u: Unit): string | null {
  if (u.hp <= 0) return '已经倒下的单位不能吃';
  return null;
}
