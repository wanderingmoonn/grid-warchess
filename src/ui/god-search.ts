/**
 * 上帝模式的两个搜索框（2026-12-24 用户）：
 *
 *   · 「兵种货架」的搜索框：**按名称搜索场上某种单位**——把场上匹配到的单位所在的格子框出来
 *     （类似攻击框那样：半透明底 + 描边，见 `BoardUi.searchTiles`）；
 *   · 「细则修改」的搜索框：**按名称搜索物品**——把**持有这件物品的单位**、以及**落在地上的
 *     这件物品所在格子**的位置框出来；
 *   · 「细则修改」的另一个搜索框（2026-12-25 用户）：**按名称搜索场上能力**——把**带着匹配能力的
 *     单位**占的格子框出来（先天兵种自带 + 后天 extraAbilities，减去 abilitiesOff 屏蔽的）。
 *
 * 这里只做「拿词去命中 → 返回格索引」的纯计算（不碰 DOM）：`main.ts` 拿结果塞进 BoardUi。
 * 匹配口径和兵种货架的按字筛选一致：多词按「且」、大小写不敏感、子串命中。
 */
import type { GameState } from '../core/types.ts';
import { boardIdOf, boardOf } from '../core/board.ts';
import { footprintOf } from '../core/query.ts';
import { isItemDrop } from '../core/item-actions.ts';
import { allAbilities } from '../core/ability-registry.ts';

/** 把查询词拆成小写词（空/只有空白 → 空数组 = 没有搜索） */
function words(q: string): string[] {
  return q.toLowerCase().split(/\s+/).map((w) => w.trim()).filter(Boolean);
}

/** 一个名称类搜索词：只要名字（或别名字段）包含所有词就命中 */
function matchWords(hay: string, ws: readonly string[]): boolean {
  if (ws.length === 0) return true;
  const h = hay.toLowerCase();
  return ws.every((w) => h.includes(w));
}

/**
 * 按名称搜**场上的单位**：返回这些单位占的格子（`{board,x,y}` 的格索引按**所在图**的格号算）。
 *
 * 命中看：兵种显示名、兵种 id、代号（`short`）——和货架的 `matchRecruit` 同一口径里只留
 * 「名字」那几样（用户说的「按名称搜索」：不搜时代 / 职能，免得搜「弓」出来一堆管弓的建筑）。
 * 不管有没有视野：上帝模式是沙盒，场上所有单位都算。
 */
export function searchUnitTiles(
  s: GameState,
  board: string,
  q: string,
): number[] {
  const ws = words(q);
  if (ws.length === 0) return [];
  const g = boardOf(s, board as never);
  const out = new Set<number>();
  for (const u of s.units) {
    if (boardIdOf(u) !== board) continue;
    const def = s.unitTypes[u.type];
    const hay = [def?.name ?? u.type, u.type, def?.short ?? ''].join(' ');
    if (!matchWords(hay, ws)) continue;
    /* 占地 n×n 的单位：把整个占地都框出来（和攻击框圈 2×2 城的做法一致） */
    const fp = Math.max(1, footprintOf(s, u));
    for (let dy = 0; dy < fp; dy += 1) {
      for (let dx = 0; dx < fp; dx += 1) {
        const x = u.x + dx;
        const y = u.y + dy;
        if (x < 0 || y < 0 || x >= g.w || y >= g.h) continue;
        out.add(y * g.w + x);
      }
    }
  }
  return [...out].sort((a, b) => a - b);
}

/**
 * 按名称搜**物品**：返回要框出来的格子——
 *   · 单位**背包里带着**匹配物品（物品 id 或显示名命中）→ 这个单位占的格子；
 *   · 地上掉落着匹配物品（`state.drops` 的 `item:<id>`）→ 那一格。
 * 同一格可能被单位和掉落同时框到（去重）。
 */
export function searchItemTiles(
  s: GameState,
  board: string,
  q: string,
): number[] {
  const ws = words(q);
  if (ws.length === 0) return [];
  const g = boardOf(s, board as never);
  const out = new Set<number>();
  const hitItem = (id: string): boolean => {
    const def = s.itemTable?.[id];
    return matchWords([def?.name ?? id, id].join(' '), ws);
  };
  for (const u of s.units) {
    if (boardIdOf(u) !== board) continue;
    const hit = (u.items ?? []).some((it) => it && hitItem(it.id));
    if (!hit) continue;
    const fp = Math.max(1, footprintOf(s, u));
    for (let dy = 0; dy < fp; dy += 1) {
      for (let dx = 0; dx < fp; dx += 1) {
        const x = u.x + dx;
        const y = u.y + dy;
        if (x < 0 || y < 0 || x >= g.w || y >= g.h) continue;
        out.add(y * g.w + x);
      }
    }
  }
  for (const d of s.drops ?? []) {
    if ((d.board ?? 'earth') !== board) continue;
    if (!isItemDrop(d.fromType)) continue;
    const id = d.fromType.slice(5);
    if (!hitItem(id)) continue;
    if (d.x < 0 || d.y < 0 || d.x >= g.w || d.y >= g.h) continue;
    out.add(d.y * g.w + d.x);
  }
  return [...out].sort((a, b) => a - b);
}

/**
 * 按名称搜**场上的能力**（2026-12-25 用户）：把**带着匹配能力的单位**占的格子框出来。
 *
 * 命中看：能力显示名、能力 id、一句说明（`summary`）——和细则修改能力弹窗的搜索同口径。
 * 「这个单位的能力」= 兵种自带（减去 `abilitiesOff` 屏蔽名单的）+ `extraAbilities`。
 * 不管有没有视野：上帝模式是沙盒，场上所有单位都算。按当前正在看的那张图算格号。
 */
export function searchAbilityTiles(
  s: GameState,
  board: string,
  q: string,
): number[] {
  const ws = words(q);
  if (ws.length === 0) return [];
  const g = boardOf(s, board as never);
  const out = new Set<number>();
  const idsHit = new Set<string>();
  for (const a of allAbilities()) {
    if (matchWords([a.name ?? '', a.id, a.summary ?? ''].join(' '), ws)) idsHit.add(a.id);
  }
  if (idsHit.size === 0) return [];
  for (const u of s.units) {
    if (boardIdOf(u) !== board) continue;
    const off = new Set(u.abilitiesOff ?? []);
    const own = new Set<string>();
    for (const id of [...(s.unitTypes[u.type]?.abilities ?? []), ...(u.extraAbilities ?? [])]) {
      if (!off.has(id)) own.add(id);
    }
    let hit = false;
    for (const id of own) if (idsHit.has(id)) { hit = true; break; }
    if (!hit) continue;
    const fp = Math.max(1, footprintOf(s, u));
    for (let dy = 0; dy < fp; dy += 1) {
      for (let dx = 0; dx < fp; dx += 1) {
        const x = u.x + dx;
        const y = u.y + dy;
        if (x < 0 || y < 0 || x >= g.w || y >= g.h) continue;
        out.add(y * g.w + x);
      }
    }
  }
  return [...out].sort((a, b) => a - b);
}

/** 给界面显示的计数：这套搜索词一共命中多少格（没有词 → 0） */
export function searchHitCount(tiles: readonly number[]): number {
  return tiles.length;
}
