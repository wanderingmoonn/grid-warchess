/**
 * 破晓之时 · 规则实现。
 *
 * 1. `settleDawnTimeOnTurnStart`（挂在 `DAWN_TIME_RULE.hooks.onTurnStart` 的**非破晓席位**分支）：
 *    **这一方自己回合开始时**，遍历这一方活着的单位：
 *      · 脚下那格「和城市（非废墟）或建筑重合」→ 安全（不挨）；
 *      · 否则 → 受**最大生命 50% 的无视护甲伤害**（`api.hurt(..., { sourceAbility: dawn-time-strike })`）；
 *      · 这一下之后 `hp <= 0` → 走 `killUnit` 走完死亡流程，再**原地生成 1 只凝胶团块**。
 * 2. `dawnTimeReject`（挂在 `DAWN_TIME_RULE.hooks.rejectEffect`）：
 *    目标是带「破晓造物」的单位 且 来源 = `dawn-time-strike` → 返回 `true`（无效化）。
 * 3. `dawnCallOnTurnStart`（挂在 `onTurnStart` 的**破晓之时席位**分支）：
 *    破晓之时阵营的回合开始时 → 在场上**随机陆地**生成 1 只凝胶团块（「破晓的呼唤」；
 *    不刷在非收容物阵营的可攻击范围里——视野并集 ∩ 射程并集）。
 * 4. `dawnAssimilateOnKilled`（挂在 `onUnitKilled`）：
 *    凝胶团块击杀的**非建筑**单位 → 原地生成 1 只凝胶团块（「破晓的同化」）。
 */
import type { GameState, PlayerId, Unit } from '../../types.ts';
import { isNaval } from '../../naval.ts';
import type { AbilityApi } from '../../ability-hooks.ts';
import { boardOf, boardIds, boardIdOf } from '../../board.ts';
import { coversTile } from '../../query.ts';
import { terrainPassable } from '../../terrain-defs.ts';
import { surfaceTerrain } from '../../bridges.ts';
import { forcedWalkDeps } from '../common/forced-walk-hook.ts';
import { attackableCellsFor } from '../common/attackable-cells-hook.ts';
import { isContainmentSeat } from '../../ai-meta.ts';
import {
  DAWN_ASSIMILATE_ABILITY,
  DAWN_BORN_ABILITY,
  DAWN_CALL_ABILITY,
  DAWN_TIME_ABILITY,
  DAWN_TIME_SEAT_KEY,
  GEL,
} from './data.ts';

/** 这个单位是不是「水上单位」（水军：`naval-surface` / `naval-underwater` 能力） */
export function isWaterUnit(s: GameState, u: Unit): boolean {
  return isNaval(s.unitTypes[u.type]);
}

/** 这个单位是不是「空中单位」（层 = air）：走注入口 `forcedWalkDeps().api.unitLayer`，不 import rules */
export function isAirUnit(s: GameState, u: Unit): boolean {
  const api = forcedWalkDeps()?.api as unknown as { unitLayer?: (s: GameState, u: Unit) => string } | null;
  if (api?.unitLayer) return api.unitLayer(s, u) === 'air';
  return false;
}

/** 这个单位脚下那格是不是森林（`surfaceTerrain` 看表层地形） */
export function isOnForest(s: GameState, u: Unit): boolean {
  const board = boardIdOf(u);
  const g = boardOf(s, board);
  const tile = g.tiles[u.y * g.w + u.x];
  return !!tile && surfaceTerrain(tile) === 'forest';
}

/**
 * 这个单位脚下那格有没有掩护（重合 → 不挨破晓之光）。
 *
 * 2026-12-25 用户定：
 *   · **水上单位**和**建筑**一样提供掩护（同格有水上单位 / 建筑 / 非废墟城市 → 有掩护）；
 *   · **空中单位**与水/建筑**重合位置**时，也提供和建筑一样的掩护；
 *   · 建筑单位自己（含 2×2 占地）覆盖的格子一直算掩护（原口径）。
 */
export function isOnCityOrBuilding(s: GameState, u: Unit): boolean {
  const board = boardIdOf(u);
  const g = boardOf(s, board);
  const tile = g.tiles[u.y * g.w + u.x];
  /* ① 城市格：指向一座可运行（非废墟、有主）的城 */
  if (tile && tile.cityId) {
    const city = s.cities.find((c) => c.id === tile.cityId);
    if (city && city.ruined !== true && city.owner !== null && boardIdOf(city) === board) return true;
  }
  /* ② 建筑单位：同一张图上、还活着且覆盖这一格的建筑（含单位自己是建筑——脚下就是自己） */
  for (const b of s.units) {
    if (b.hp <= 0) continue;
    if (boardIdOf(b) !== board) continue;
    if (s.unitTypes[b.type]?.category === 'building' && coversTile(s, b, u.x, u.y)) return true;
  }
  /* ③ 水上单位：同一格上有还活着的水上单位 → 给这一格提供掩护 */
  for (const w of s.units) {
    if (w.id === u.id) continue;
    if (w.hp <= 0 || boardIdOf(w) !== board) continue;
    if (!isWaterUnit(s, w)) continue;
    if (coversTile(s, w, u.x, u.y)) return true;
  }
  /* ④ 空中单位：与水上单位/建筑重合位置时，也提供和建筑一样的掩护 */
  for (const a of s.units) {
    if (a.id === u.id) continue;
    if (a.hp <= 0 || boardIdOf(a) !== board) continue;
    if (!isAirUnit(s, a)) continue;
    if (!coversTile(s, a, u.x, u.y)) continue;
    /* 重合位置：同格上有水上单位或建筑才算 */
    const hasAnchor = s.units.some((o) =>
      o.hp > 0 && boardIdOf(o) === board && coversTile(s, o, u.x, u.y) &&
      (isWaterUnit(s, o) || s.unitTypes[o.type]?.category === 'building'));
    if (hasAnchor) return true;
  }
  return false;
}

/** 这个单位身上带着某条能力吗（兵种自带或 extraAbilities 里） */
function hasAbility(s: GameState, u: Unit, id: string): boolean {
  const def = s.unitTypes[u.type];
  if (def?.abilities?.includes(id)) return true;
  return (u.extraAbilities ?? []).includes(id);
}

/** 这个单位身上带着「破晓造物」（免疫破晓之光的伤害）吗 */
export function hasDawnBorn(s: GameState, u: Unit): boolean {
  return hasAbility(s, u, DAWN_BORN_ABILITY);
}

/** 这个单位是不是「破晓之时」阵营（席位 `@dawn-time`） */
export function isDawnSeat(owner: PlayerId): boolean {
  return owner === DAWN_TIME_SEAT_KEY;
}

/**
 * 破晓之时：**这一方回合开始时**结算该方所有单位。
 *
 * 返回被这一下打死（= 变成凝胶团块）的单位个数（给测试/战报数用）。
 */
export function settleDawnTimeOnTurnStart(s: GameState, api: AbilityApi, player: PlayerId): number {
  let turned = 0;
  /* 快照：结算中会往 s.units 里 push 凝胶团块（它们属于 `@dawn-time` 席位，不是 player），
   * 不遍历新生的。 */
  for (const u of [...s.units]) {
    if (u.owner !== player) continue;
    if (u.hp <= 0) continue;
    /* 2026-12-25 用户定：「破晓之光」不伤害水上单位 */
    if (isWaterUnit(s, u)) continue;
    if (isOnCityOrBuilding(s, u)) continue;
    const max = api.maxHpOf(s, u);
    /* 2026-12-25 用户定：「破晓之光」对森林里面的单位伤害减半 */
    const onForest = isOnForest(s, u);
    const dmg = onForest ? Math.ceil(max * 25 / 100) : Math.ceil(max * 50 / 100);
    const { x, y, board, owner } = { x: u.x, y: u.y, board: boardIdOf(u), owner: u.owner };
    api.hurt(s, u, dmg, { sourceAbility: DAWN_TIME_ABILITY });
    /* 被挡下（没掉血）或没死 → 不生成凝胶团块 */
    if (u.hp > 0) continue;
    /* 血归零 → 走完整死亡流程（`killUnit`：清场、亡语、`onUnitKilled`）。
     * 回合开始的 `onTurnStart` 之后核心**不一定会 sweepDead**（只有地形留痕那条路会），
     * 所以这里得自己把死者交出去。 */
    api.killUnit(s, u, undefined, `${s.unitTypes[u.type]?.name ?? u.type} 在破晓之时中倒下`);
    /* 原地生成凝胶团块（落到死者那一格、同一张图）——席位由 onUnitSpawned 按 def.seat 认领 */
    const def = s.unitTypes[GEL];
    if (!def) continue;
    api.spawn(s, owner, GEL, x, y, board, 'internal', DAWN_TIME_ABILITY);
    turned += 1;
  }
  return turned;
}

/**
 * 统一闸门（`rejectEffect`）里破晓之时的判定：目标是「破晓造物」且来源是 dawn-time-strike → 无效化。
 */
export function dawnTimeReject(c: {
  state: GameState;
  target: Unit;
  kind?: string;
  sourceAbility?: string;
  sourceDepth?: number;
}): boolean {
  /* 只挡「伤害」这一类的「破晓之光」——生成单位（spawn）是另一个时机，不归它管
   * （否则波及到「破晓之光」致死的生成：目标壳是凝胶团块，自带破晓造物 → 被自己的免疫拒掉） */
  if (c.kind !== undefined && c.kind !== 'damage') return false;
  if (c.sourceAbility !== DAWN_TIME_ABILITY) return false;
  return hasDawnBorn(c.state, c.target);
}

/**
 * 破晓的呼唤：破晓之时阵营的回合开始时，在场上**随机陆地**生成 1 只凝胶团块。
 *
 * 陆地 = `terrainPassable` 且没有单位站着的格子（任何棋盘都算）；
 * 随机用 `api.hashPick`（确定性，回放/联机一致，不用 Math.random）。
 *
 * **不刷脸**（2026-12-31 用户定）：破晓的呼唤**不会**长在任何**非收容物阵营**的
 * 「可攻击范围」里——那一方的视野并集 ∩ 射程并集（= 它此刻看得见也打得着的格）。
 * 可攻击格由 `rules.attackableCellsOf` 注入进来（`common/attackable-cells-hook.ts`）；
 * 某个非收容物阵营的可攻击格在这一张图上直接排除掉，再从剩下的陆地格里随机挑。
 * 若全被排除（剩下的候选为空）→ 这次不长（没有别的地方可长）。
 */
export function dawnCallOnTurnStart(s: GameState, api: AbilityApi, player: PlayerId): boolean {
  if (!isDawnSeat(player)) return false;
  const def = s.unitTypes[GEL];
  if (!def) return false;

  /* 各「非收容物阵营」在这张图上的可攻击格（没注入就当作空集 = 不排除任何格，退回旧行为） */
  const attackableFn = attackableCellsFor();
  const attackableByBoard = new Map<string, Set<number>>();
  if (attackableFn) {
    for (const seat of s.seats ?? []) {
      if (seat.id.startsWith('@') || isContainmentSeat(s, seat.id)) continue;
      for (const b of boardIds(s)) {
        let set = attackableByBoard.get(b);
        if (!set) { set = new Set<number>(); attackableByBoard.set(b, set); }
        for (const cell of attackableFn(s, seat.id, b)) set.add(cell);
      }
    }
  }

  const taken = new Set<string>();
  for (const u of s.units) {
    if (u.hp <= 0) continue;
    taken.add(`${boardIdOf(u)}:${u.x},${u.y}`);
  }
  const spots: Array<{ board: string; x: number; y: number }> = [];
  for (const b of boardIds(s)) {
    const g = boardOf(s, b);
    const noGo = attackableByBoard.get(b);
    for (let i = 0; i < g.tiles.length; i++) {
      const t = g.tiles[i];
      if (!t) continue;
      if (!terrainPassable(t.terrain)) continue;
      const x = i % g.w;
      const y = Math.floor(i / g.w);
      if (taken.has(`${b}:${x},${y}`)) continue;
      if (noGo?.has(i)) continue; // 在某个非收容物阵营的可攻击范围里 → 不刷
      spots.push({ board: b, x, y });
    }
  }
  if (spots.length === 0) return false;
  const pick = spots[api.hashPick(s, 0x0da2, spots.length)]!;
  api.spawn(s, player, GEL, pick.x, pick.y, pick.board as never, 'internal', DAWN_CALL_ABILITY);
  return true;
}

/**
 * 破晓的同化：凝胶团块（带 `dawn-assimilate`）击杀的**非建筑**单位 → 原地生成 1 只凝胶团块。
 */
export function dawnAssimilateOnKilled(c: {
  state: GameState;
  victim: Unit;
  killer?: Unit;
  api: AbilityApi;
}): boolean {
  const { state, victim, killer, api } = c;
  if (!killer) return false;
  if (killer.type !== GEL) return false;
  if (!hasAbility(state, killer, DAWN_ASSIMILATE_ABILITY)) return false;
  if (victim.type === GEL) return false;
  /* 建筑不算（「击杀的非建筑单位」） */
  if (state.unitTypes[victim.type]?.category === 'building') return false;
  const board = boardIdOf(victim);
  if (!state.unitTypes[GEL]) return false;
  /* 原地生成（落点若被占，同格叠着也能生成——引擎的 spawn 不做占位校验） */
  api.spawn(state, DAWN_TIME_SEAT_KEY, GEL, victim.x, victim.y, board, 'internal', DAWN_ASSIMILATE_ABILITY);
  return true;
}
