/**
 * 鸡人 · 卵的回合结算（产卵 / 孵化 / 回血）与亡语（死亡留卵）。
 *
 * 口径（作者口径）：
 *   · **产卵**：每只鸡人每 **3 个自己方回合**，在相邻空格产下一枚卵（新卵从 0 计）——
 *     与有没有卵、卵在不在无关，每 3 回合必产；
 *   · **孵化**：每枚卵每 **3 个自己方回合**，孵出一只满血鸡人（新鸡人从 0 计）；
 *   · **亡语**：鸡人死亡时立刻原地（被占则最近空格）产下一枚卵；
 *   · **卵壳回血**：卵与**否决人类本体**每自己方回合各回 10 血（不超上限；2026-12-19 晚加本体）。
 *
 * 计数存在 `unit.custom['chicken:eggTimer']` / `['chicken:hatchTimer']`（数字，自己方回合数）。
 * 只在本方回合开始计（`onTurnStart` 时 `player === unit.owner`）；每只各自计数。
 * 写法照蜡像「增殖」`wax/proliferate.ts`。
 */
import type { GameState, Unit } from '../../types.ts';
import type { TurnStartCtx } from '../../expansions.ts';
import { boardIdOf, boardOf } from '../../board.ts';
import { CHICKEN, CHICKEN_EGG, CHICKEN_LAY, CHICKEN_HATCH } from './data.ts';

/** 鸡人产卵间隔（自己方回合） */
export const CHICKEN_LAY_TURNS = 3;

/** 卵孵化间隔（自己方回合） */
export const EGG_HATCH_TURNS = 3;

/** 卵每自己方回合回血 */
export const EGG_REGEN_PER_TURN = 10;

/** custom 键 */
export const CHICKEN_LAY_COUNTER = 'chicken:layTimer';
export const CHICKEN_HATCH_COUNTER = 'chicken:hatchTimer';

function counterOf(u: Unit, key: string): number {
  const n = (u.custom as Record<string, unknown> | undefined)?.[key];
  return typeof n === 'number' ? n : 0;
}

function setCounter(u: Unit, key: string, n: number): void {
  u.custom = { ...(u.custom ?? {}), [key]: n };
}

/** 在 (x,y) 的相邻 4 格里找第一个能站的格子（上/下/左/右）。 */
function adjacentFreeSpot(
  state: GameState,
  u: Unit,
  type: string,
  api: TurnStartCtx['api'],
): { x: number; y: number } | null {
  const board = boardIdOf(u);
  for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]] as const) {
    const x = u.x + dx;
    const y = u.y + dy;
    if (api.canStandAt(state, board, x, y, type)) return { x, y };
  }
  return null;
}

/** 从 (x,y) 起逐圈找「能落」的格子（r=0 自己 → r=1 → …）。 */
function nearestFreeSpot(
  state: GameState,
  u: Unit,
  type: string,
  api: TurnStartCtx['api'],
): { x: number; y: number } | null {
  const board = boardIdOf(u);
  const grid = boardOf(state, board);
  for (let r = 0; r <= Math.max(grid.w, grid.h); r += 1) {
    for (let dy = -r; dy <= r; dy += 1) {
      for (let dx = -r; dx <= r; dx += 1) {
        if (Math.abs(dx) + Math.abs(dy) !== r) continue;
        const x = u.x + dx;
        const y = u.y + dy;
        if (api.canStandAt(state, board, x, y, type)) return { x, y };
      }
    }
  }
  return null;
}

/**
 * 回合开始结算（`CONTAINMENT.hooks.onTurnStart`，当前行动方 = `player`）：
 *   · 鸡人：产卵计时 +1，满 3 → 相邻空格 `spawn` 一枚卵，计数归 0；产不出（没有空位）也归 0（不卡着）；
 *   · 卵：孵化计时 +1，满 3 → 相邻空格 `spawn` 一只满血鸡人并移除这枚卵（格子被占则最近空格；
 *     哪里都放不下 → 这次不孵，计数不归 0 下次再试）；
 *   · 卵：回血 10（不超上限）。
 */
export function settleChickenEggs(c: TurnStartCtx): void {
  const { state, player, api } = c;
  /* 带「产卵」或「孵化」能力的才是鸡人/卵（按能力判，不认兵种 id） */
  const isChickenKind = (t: string): boolean => {
    const ab = state.unitTypes[t]?.abilities;
    return Boolean(ab?.includes(CHICKEN_LAY) || ab?.includes(CHICKEN_HATCH));
  };
  if (!state.units.some((u) => isChickenKind(u.type) && u.hp > 0 && u.owner === player)) {
    return;
  }
  const mine = state.units.filter((u) => u.hp > 0 && u.owner === player && isChickenKind(u.type));

  // 1) 鸡人：回血 + 产卵
  for (const u of mine) {
    if (!state.unitTypes[u.type]?.abilities?.includes(CHICKEN_LAY)) continue;
    // 回血（2026-12-19 晚：本体也吃「卵壳回血」）
    const hpCap = api.maxHpOf(state, u);
    if (u.hp > 0 && u.hp < hpCap) u.hp = Math.min(hpCap, u.hp + EGG_REGEN_PER_TURN);
    const n = counterOf(u, CHICKEN_LAY_COUNTER) + 1;
    if (n < CHICKEN_LAY_TURNS) {
      setCounter(u, CHICKEN_LAY_COUNTER, n);
      continue;
    }
    setCounter(u, CHICKEN_LAY_COUNTER, 0);
    const spot = adjacentFreeSpot(state, u, CHICKEN_EGG, api);
    if (!spot) continue; // 四邻全占：这次没产出来，计数已归 0
    api.spawn(state, u.owner, CHICKEN_EGG, spot.x, spot.y, boardIdOf(u));
    api.pushLog(state, u.owner, '否决人类产下了一枚卵。');
  }

  // 2) 卵：回血 + 孵化
  for (const u of mine) {
    if (!state.unitTypes[u.type]?.abilities?.includes(CHICKEN_HATCH)) continue;
    // 回血
    const cap = api.maxHpOf(state, u);
    if (u.hp > 0 && u.hp < cap) u.hp = Math.min(cap, u.hp + EGG_REGEN_PER_TURN);
    // 孵化计数
    const n = counterOf(u, CHICKEN_HATCH_COUNTER) + 1;
    if (n < EGG_HATCH_TURNS) {
      setCounter(u, CHICKEN_HATCH_COUNTER, n);
      continue;
    }
    const spot = adjacentFreeSpot(state, u, CHICKEN, api) ?? nearestFreeSpot(state, u, CHICKEN, api);
    if (!spot) {
      // 没地方落地：保住计时，下次再试
      setCounter(u, CHICKEN_HATCH_COUNTER, n);
      continue;
    }
    const board = boardIdOf(u);
    const owner = u.owner;
    // 移除这枚卵（孵化 = 卵变成鸡人）
    state.units = state.units.filter((x) => x.id !== u.id);
    api.spawn(state, owner, CHICKEN, spot.x, spot.y, board);
    api.pushLog(state, owner, '卵破开了——一只否决人类爬了出来。');
  }
}

/**
 * 亡语：鸡人死亡 → 立刻原地（被占则最近空格）产下一枚卵（同主人；卵 hatch 计数从 0 开始）。
 * 返回是否产出了卵。
 */
export function leaveEggOnDeath(c: { state: GameState; victim: Unit; api: TurnStartCtx['api'] }): boolean {
  const { state, victim, api } = c;
  if (victim.type !== CHICKEN) return false;
  const board = boardIdOf(victim);
  const spot = api.canStandAt(state, board, victim.x, victim.y, CHICKEN_EGG)
    ? { x: victim.x, y: victim.y }
    : nearestFreeSpot(state, victim, CHICKEN_EGG, api);
  if (!spot) return false;
  api.spawn(state, victim.owner, CHICKEN_EGG, spot.x, spot.y, board);
  api.pushLog(state, victim.owner, '否决人类倒下了——原地留下一枚卵。');
  return true;
}
