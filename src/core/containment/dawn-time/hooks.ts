/**
 * 破晓之时 · 规则实现。
 *
 * 1. `settleDawnTimeOnTurnStart`（挂在 `DAWN_TIME_RULE.hooks.onTurnStart`）：
 *    **这一方自己回合开始时**，遍历这一方活着的单位：
 *      · 脚下那格「和城市（非废墟）或建筑重合」→ 安全（不挨）；
 *      · 否则 → 受**最大生命 50% 的无视护甲伤害**（`api.hurt(..., { sourceAbility: dawn-time-strike })`）；
 *      · 这一下之后 `hp <= 0` → **原地生成 1 只凝胶团块**（`api.spawn`，认人 `s.current` 之类；
 *        真席位由 onUnitSpawned 的 `def.seat` 认领）。
 * 2. `dawnTimeReject`（挂在 `DAWN_TIME_RULE.hooks.rejectEffect`）：
 *    目标是带「破晓造物」的单位 且 来源 = `dawn-time-strike` → 返回 `true`（无效化）。
 */
import type { GameState, PlayerId, Unit } from '../../types.ts';
import type { AbilityApi } from '../../ability-hooks.ts';
import { boardOf, boardIdOf } from '../../board.ts';
import { coversTile } from '../../query.ts';
import {
  DAWN_BORN_ABILITY,
  DAWN_TIME_ABILITY,
  GEL,
} from './data.ts';

/** 这个单位脚下那格有没有被「非废墟城市 / 建筑单位」占着（重合 → 安全） */
export function isOnCityOrBuilding(s: GameState, u: Unit): boolean {
  const board = boardIdOf(u);
  const g = boardOf(s, board);
  const tile = g.tiles[u.y * g.w + u.x];
  /* ① 城市格：指向一座可运行（非废墟、有主）的城 */
  if (tile && tile.cityId) {
    const city = s.cities.find((c) => c.id === tile.cityId);
    if (city && city.ruined !== true && city.owner !== null && boardIdOf(city) === board) return true;
  }
  /* ② 建筑单位：同一张图上、还活着的建筑覆盖这一格（含单位自己是建筑——它脚下方就是自己） */
  for (const b of s.units) {
    if (b.hp <= 0) continue;
    if (boardIdOf(b) !== board) continue;
    if (s.unitTypes[b.type]?.category !== 'building') continue;
    if (coversTile(s, b, u.x, u.y)) return true;
  }
  return false;
}

/** 这个单位身上带着「破晓造物」（免疫破晓之时的伤害）吗 */
export function hasDawnBorn(s: GameState, u: Unit): boolean {
  const def = s.unitTypes[u.type];
  if (def?.abilities?.includes(DAWN_BORN_ABILITY)) return true;
  return (u.extraAbilities ?? []).includes(DAWN_BORN_ABILITY);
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
    if (isOnCityOrBuilding(s, u)) continue;
    const max = api.maxHpOf(s, u);
    const dmg = Math.ceil(max * 50 / 100);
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
    api.spawn(s, owner, GEL, x, y, board, 'internal');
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
  sourceAbility?: string;
  sourceDepth?: number;
}): boolean {
  if (c.sourceAbility !== DAWN_TIME_ABILITY) return false;
  return hasDawnBorn(c.state, c.target);
}
