/**
 * 献祭池 · 规则实现。
 *
 * 三块：
 *   1. **回合结束即死**：不是踩上就死——改成「每个阵营 turn 结束时」统一结算
 *      （`sacrificePoolTurnEnd`，挂在 `SACRIFICE_POOL_HOOKS.onTurnEnd`）：该阵营**站在献祭池格上**的
 *      地面单位（水上、空中不算）全部吞掉；踩上去又走出去就不死。杀之前过「死亡前裁决」（`askKillVeto`）：
 *      比献祭池（深度 1）更深的挡死能力（瘦长 1000 / 蜡像 200）挡得住。
 *   2. **按回合数**：`onRoundStart`（地形级，每回合调一次）——把连续献祭池分成片
 *      （上下左右连通），看每片"连续几回合没杀死单位"：
 *        · 满 3 → 随机往外扩散 1 格；
 *        · 满 9 → 在随机 1 格**空的**献祭池格上生成「收割者」。
 *      计数存在片里**代表格**的 `tile.custom['sacrifice:idle']` 上（格子沙盒，随存档走）。
 *      片合并时取较大者（作者口径）。
 *   3. **收割者走过的地方变献祭池**：`onUnitStep` 里按兵种 id 判断（`REAPER`）→ 改地形。
 *      收割者是**飞行单位**（`layer: 'air'`）→ 天然不被献祭池吞（不再有「收割者豁免」特判）。
 *
 * 实现在收容包里，不 import `rules.ts`（会成环）；需要的查询从 `c.api` 拿或就地扫 `state.tiles`。
 */
import type { GameState, PlayerId, Terrain, Unit } from '../../types.ts';
import type { AbilityApi } from '../../ability-hooks.ts';
import { boardOf, boardIdOf, boardIds } from '../../board.ts';
import {
  REAPER,
  REAPER_TRAIL_ABILITY,
  SACRIFICE_EXPAND_AFTER,
  SACRIFICE_IDLE_KEY,
  SACRIFICE_POOL,
  SACRIFICE_POOL_ABILITY,
  SACRIFICE_REAPER_AFTER,
} from './data.ts';

type Custom = Record<string, unknown>;

/** 这个单位身上带着某条能力吗（兵种自带或 extraAbilities）——不引 ability-registry（会成环） */
function hasAbility(s: GameState, u: Unit, id: string): boolean {
  if (s.unitTypes[u.type]?.abilities?.includes(id)) return true;
  return (u.extraAbilities ?? []).includes(id);
}

/** 这一格是不是献祭池 */
function isPool(t: { terrain: string } | null | undefined): boolean {
  return !!t && t.terrain === SACRIFICE_POOL;
}

/**
 * 单位是不是"地面单位"（水上、空中不算）——用 `api.unitLayer` 的同一判据：只有 `'ground'` 算。
 *
 * 收割者 改成飞行单位（`layer: 'air'`）→ 这里天然不算地面单位，
 * 不再需要「收割者豁免」的特判（用户要求把那个豁免去掉）。
 */
function isGroundUnit(s: GameState, u: Unit, api: AbilityApi): boolean {
  return api.unitLayer(s, u) === 'ground';
}

/**
 * 「走上去 / 路过就死」：把这一格的献祭池检查一遍。
 *
 * 用户改时机：**不再在踩上去/路过时立刻死**——改到「每个阵营的 turn 结束时」
 * 统一结算（见 `sacrificePoolTurnEnd`）。这个函数保留给测试/手动调用，不再挂到钩子上。
 */
export function sacrificePoolKillOnTile(s: GameState, unit: Unit, x: number, y: number, api: AbilityApi): boolean {
  if (!isGroundUnit(s, unit, api)) return false;
  const g = boardOf(s, boardIdOf(unit));
  const tile = g.tiles[y * g.w + x];
  if (!isPool(tile)) return false;
  if (unit.hp <= 0) return false;
  // 幂等：已经死 / 不在场上的就不管
  if (!s.units.some((u) => u.id === unit.id)) return false;
  return sacrificeHit(s, unit, api);
}

/**
 * 献祭池的「吞噬」：**造成最大生命 101% 的无视护甲伤害**（即死收口成一条路）。
 *
 * 不再走「即死 + 死亡前裁决」：伤害打出去，死不死由引擎的减伤/死亡流程决定——
 *   蜡像「锁血」/ 瘦长「不死之身」吞伤害（absorbDamage）照样挡得住；伤害深 = 献祭池能力 1。
 */
function sacrificeHit(s: GameState, unit: Unit, api: AbilityApi): boolean {
  const max = api.maxHpOf(s, unit);
  const dmg = Math.ceil(max * 101 / 100);
  const before = unit.hp;
  api.hurt(s, unit, dmg, { sourceAbility: SACRIFICE_POOL_ABILITY, sourceName: '献祭池' });
  return unit.hp < before || unit.hp <= 0;
}

/**
 * **献祭池的「杀死地面单位」结算**。
 *
 * 该阵营（`player`）的回合结束时，把它**站在献祭池格上**的地面单位（收割者除外）全部吞掉。
 * 踩上去不会立刻死——要等到自己这一方结束回合才结算（所以「踩上去又走出去了」就不死）。
 */
export function sacrificePoolTurnEnd(s: GameState, api: AbilityApi, player: PlayerId): number {
  let killed = 0;
  for (const u of [...s.units]) {
    if (u.owner !== player || u.hp <= 0) continue;
    if (!isGroundUnit(s, u, api)) continue;
    const g = boardOf(s, boardIdOf(u));
    const tile = g.tiles[u.y * g.w + u.x];
    if (!isPool(tile)) continue;
    /* 即死收口成「最大生命 101% 无视护甲伤害」——死不死由引擎减伤流程判
     * （蜡像锁血 / 瘦长不死之身 吞伤害照样挡得住；不再有 askKillVeto 这条即死路径）。 */
    if (sacrificeHit(s, u, api)) killed += 1;
  }
  return killed;
}

/** 一片连续献祭池（上下左右连通）：返回每片的格子集合（按图） */
export function poolRegions(s: GameState): Array<{ board: string; cells: Array<{ x: number; y: number; i: number }> }> {
  const out: Array<{ board: string; cells: Array<{ x: number; y: number; i: number }> }> = [];
  for (const b of boardIds(s)) {
    const g = boardOf(s, b);
    const seen = new Set<number>();
    for (let i = 0; i < g.tiles.length; i++) {
      const t = g.tiles[i];
      if (!t || t.terrain !== SACRIFICE_POOL || seen.has(i)) continue;
      const cells: Array<{ x: number; y: number; i: number }> = [];
      const q = [i];
      seen.add(i);
      while (q.length > 0) {
        const cur = q.shift()!;
        const cx = cur % g.w;
        const cy = Math.floor(cur / g.w);
        cells.push({ x: cx, y: cy, i: cur });
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= g.w || ny >= g.h) continue;
          const ni = ny * g.w + nx;
          if (seen.has(ni)) continue;
          if (g.tiles[ni]?.terrain === SACRIFICE_POOL) {
            seen.add(ni);
            q.push(ni);
          }
        }
      }
      out.push({ board: b, cells });
    }
  }
  return out;
}

/** 取/写代表格上的计数（取片里第一格当代表） */
function idleOf(s: GameState, board: string, cell: { x: number; y: number }): number {
  const g = boardOf(s, board as never);
  const t = g.tiles[cell.y * g.w + cell.x];
  const v = (t?.custom as Custom | undefined)?.[SACRIFICE_IDLE_KEY];
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

function setIdle(s: GameState, board: string, cell: { x: number; y: number }, n: number): void {
  const g = boardOf(s, board as never);
  const i = cell.y * g.w + cell.x;
  const t = g.tiles[i];
  if (!t) return;
  t.custom = { ...((t.custom ?? {}) as Custom), [SACRIFICE_IDLE_KEY]: n };
}

/** 清掉一片里所有格子上的计数（合并/清零用） */
function clearIdle(s: GameState, board: string, cells: Array<{ x: number; y: number }>): void {
  const g = boardOf(s, board as never);
  for (const c of cells) {
    const t = g.tiles[c.y * g.w + c.x];
    if (!t || !t.custom) continue;
    const next = { ...(t.custom as Custom) };
    delete next[SACRIFICE_IDLE_KEY];
    t.custom = next;
  }
}

/**
 * 一片献祭池"被杀死了单位" → 这片计数清零；同时**整片合并**时取较大者
 * （合并逻辑写在 onRoundStart 的扫描里：多片并一片时把各片的计数取最大值放代表格）。
 */

/** 每回合（地形级 onRoundStart）对全部献祭池拍一次：计数 +1，到阈值扩散 / 出收割者 */
export function sacrificePoolRound(
  s: GameState,
  api: AbilityApi,
  saltBase: number,
): void {
  const regions = poolRegions(s);
  for (const region of regions) {
    const { board, cells } = region;
    if (cells.length === 0) continue;
    const rep = cells[0]!;
    const idle = idleOf(s, board, rep) + 1;
    setIdle(s, board, rep, idle);

    if (idle >= SACRIFICE_REAPER_AFTER) {
      // 在**空的**献祭池格上生成收割者——挑没被任何单位站着的池格，
      // 免得和已有的单位叠在同一格（收割者是空中层，本可以和地面叠，但设计要求找空池格）。
      const free = cells.filter((c) => !s.units.some((u) => u.hp > 0 && boardIdOf(u) === board && u.x === c.x && u.y === c.y));
      const from = free.length > 0 ? free : cells;
      const cell = from[api.hashPick(s, (saltBase ^ 0x9e37 ^ from.length) >>> 0, from.length)]!;
      api.spawn(s, s.current, REAPER, cell.x, cell.y, board as never, 'internal');
      setIdle(s, board, rep, 0);
      continue;
    }
    if (idle >= SACRIFICE_EXPAND_AFTER) {
      // 随机往外扩散 1 格（只排除越界 / 已是献祭池）
      const g = boardOf(s, board as never);
      const cand: Array<{ x: number; y: number }> = [];
      for (const c of cells) {
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const nx = c.x + dx;
          const ny = c.y + dy;
          if (nx < 0 || ny < 0 || nx >= g.w || ny >= g.h) continue;
          const t = g.tiles[ny * g.w + nx];
          if (!t || t.terrain === SACRIFICE_POOL) continue;
          cand.push({ x: nx, y: ny });
        }
      }
      if (cand.length > 0) {
        const pick = cand[api.hashPick(s, (saltBase ^ 0x5bd1 ^ cand.length) >>> 0, cand.length)]!;
        // 「异常场」：扩散也要过「改地形前裁决」（来源 = 献祭池自己的能力）
        const changed = (api as unknown as { changeTerrain?: (s: GameState, b: never, x: number, y: number, to: Terrain, src?: string) => boolean }).changeTerrain
          ? (api as unknown as { changeTerrain: (s: GameState, b: never, x: number, y: number, to: Terrain, src?: string) => boolean }).changeTerrain(s, board as never, pick.x, pick.y, SACRIFICE_POOL as Terrain, SACRIFICE_POOL_ABILITY)
          : null;
        if (changed === null) {
          const t = g.tiles[pick.y * g.w + pick.x];
          if (t) t.terrain = SACRIFICE_POOL as Terrain;
        }
      }
      continue;
    }
  }
  // 合并：多片并成一片时，把计数取较大者放代表格（一片里取较大者）
  mergeIdleAcrossRegions(s);
}

/** 同片内多个格子都带计数（扩出来合进来的）时，取片内最大值放代表格、其余清掉 */
function mergeIdleAcrossRegions(s: GameState): void {
  for (const region of poolRegions(s)) {
    const { board, cells } = region;
    if (cells.length === 0) continue;
    let max = 0;
    for (const c of cells) {
      const g = boardOf(s, board as never);
      const t = g.tiles[c.y * g.w + c.x];
      const v = (t?.custom as Custom | undefined)?.[SACRIFICE_IDLE_KEY];
      if (typeof v === 'number' && Number.isFinite(v)) max = Math.max(max, v);
    }
    clearIdle(s, board, cells);
    if (max > 0) setIdle(s, board, cells[0]!, max);
  }
}

/** `onUnitKilled`：死者所在格是献祭池 → 这片计数清零（死在哪片清哪片） */
export function sacrificePoolOnKilled(s: GameState, victim: Unit): void {
  const g = boardOf(s, boardIdOf(victim));
  const tile = g.tiles[victim.y * g.w + victim.x];
  if (!isPool(tile)) return;
  // 找死者所在的那一片，整片清零
  for (const region of poolRegions(s)) {
    if (region.board !== boardIdOf(victim)) continue;
    if (region.cells.some((c) => c.x === victim.x && c.y === victim.y)) {
      clearIdle(s, region.board, region.cells);
      return;
    }
  }
}

/** 收割者走过一格：把这一格改成献祭池（带着「收割者的足迹」能力的单位走过都算） */
export function reaperTrail(s: GameState, unit: Unit, x: number, y: number, api?: { changeTerrain?: (s: GameState, b: never, x: number, y: number, to: Terrain, src?: string) => boolean }): void {
  if (!hasAbility(s, unit, REAPER_TRAIL_ABILITY)) return;
  const g = boardOf(s, boardIdOf(unit));
  const t = g.tiles[y * g.w + x];
  if (!t || t.terrain === SACRIFICE_POOL) return;
  // 「异常场」：收割者留池也要过「改地形前裁决」（来源 = 收割者自己的足迹能力）
  if (api?.changeTerrain) {
    api.changeTerrain(s, boardIdOf(unit) as never, x, y, SACRIFICE_POOL as Terrain, REAPER_TRAIL_ABILITY);
    return;
  }
  t.terrain = SACRIFICE_POOL as Terrain;
}

/**
 * 收容包挂给收容包的钩子（由 `index.ts` 的 `SACRIFICE_POOL_HOOKS` 导出）：
 *   · `onUnitStep`：逐格——地面单位踩进献祭池即死；收割者走过改地形；
 *   · `onRoundStart`：地形级（`TerrainHooks.onRoundStart` 之外，这里不再重复跑，
 *     引地形能力的 `onRoundStart` 已覆盖）；
 *   · `onUnitKilled`：有单位死在献祭池格上 → 这一片计数清零。
 *
 * 注：`onUnitKilled` 只在被**主动**杀死时调（killUnit 有杀手或清场）；`killUnit(s, u, undefined)`
 * 也会进 onUnitKilled（killer 为空）。所以"死在献祭池上"就清零——谁杀的都算。
 */
export const SACRIFICE_POOL_STEP_HOOK = {
  onUnitStep: (c: {
    state: GameState;
    unit: Unit;
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    api: AbilityApi;
  }): void => {
    // 杀死地面单位改到「每个阵营的 turn 结束时」结算（见 SACRIFICE_POOL_MODULE.hooks.onTurnEnd），
    // 这里不再"踩上/路过立刻死"。onUnitStep 只剩收割者走过改地形。
    // 收割者走过：把走过的格变成献祭池
    reaperTrail(c.state, c.unit, c.toX, c.toY, c.api as never);
  },
};
