/**
 * 增殖蜡像 · 「增殖」（S1，2026-12-17）：每只蜡像每 3 个**自己方回合**在相邻的一个
 * 空格里复制一只满血的自己。
 *
 * 口径（作者 2026-12-17）：
 *   · **每只各自计数**（管的是 "这只蜡像的计数"，不是整族共享）；
 *   · 满 3 → 在自己**相邻 4 格**里找能站的格子（`api.canStandAt`）→ `api.spawn` 一只
 *     同兵种、同主人、满血的蜡像（新蜡像从 0 开始计）；4 格都没空位 → 这次不复制（不报错）；
 *   · **没有复制上限**（作者定）；
 *   · **只在蜡像主人自己的回合开始**计（`onTurnStart` 时 `player === 蜡像.owner`）。
 *
 * 计数存在 `unit.custom['wax:prolif']`（数字）：每次自己方回合 +1；到 3 → 复制并归 0。
 * 用 `api.spawn` 生成，新单位自动是满血（`makeUnit` 的 `hp = maxHp`）。
 */
import type { GameState, PlayerId, Unit } from '../../types.ts';
import type { TurnStartCtx } from '../../expansions.ts';
import { boardIdOf } from '../../board.ts';
import { WAX } from './data.ts';
import { assignWaxArt } from './art.ts';

/** 一只蜡像要过几个自己方回合才复制（作者定：3） */
export const WAX_PROLIFERATE_TURNS = 3;

/** 计数存放的 custom 键 */
export const WAX_PROLIF_COUNTER = 'wax:prolif';

function counterOf(u: Unit): number {
  const n = (u.custom as Record<string, unknown> | undefined)?.[WAX_PROLIF_COUNTER];
  return typeof n === 'number' ? n : 0;
}

/**
 * 回合开始（`CONTAINMENT.hooks.onTurnStart`）：对**当前行动方**的每只蜡像各 +1；
 * 满 3 就找一个相邻空格复制一只满血蜡像，计数归 0。
 */
export function settleWaxProliferate(c: TurnStartCtx): void {
  const { state, player, api } = c;
  const waxes = state.units.filter((u) => u.type === WAX && u.hp > 0 && u.owner === player);
  if (waxes.length === 0) return;
  for (const w of waxes) {
    let n = counterOf(w) + 1;
    if (n < WAX_PROLIFERATE_TURNS) {
      setCounter(w, n);
      continue;
    }
    // 满 3：找一个相邻空格复制
    const spot = adjacentFreeSpot(state, w, api);
    if (spot) {
      api.spawn(state, w.owner, WAX, spot.x, spot.y, boardIdOf(w));
      const spawned = state.units[state.units.length - 1];
      // 增殖：新蜡像沿用父母的美术贴图（2026-12-17）
      if (spawned) assignWaxArt(state, spawned, { mode: 'clone', parent: w });
      api.pushLog(state, w.owner, '增殖蜡像裂开一半——旁边多出了一只一模一样的蜡像。');
    }
    setCounter(w, 0);
  }
}

function setCounter(u: Unit, n: number): void {
  u.custom = { ...(u.custom ?? {}), [WAX_PROLIF_COUNTER]: n };
}

/** 相邻 4 格里找第一个能站的（上/下/左/右）。 */
function adjacentFreeSpot(state: GameState, w: Unit, api: TurnStartCtx['api']): { x: number; y: number } | null {
  const board = boardIdOf(w);
  for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]] as const) {
    const x = w.x + dx;
    const y = w.y + dy;
    if (api.canStandAt(state, board, x, y, WAX)) return { x, y };
  }
  return null;
}

/** 这个单位是不是蜡像（给别处判断用）。 */
export function isWaxUnit(u: Pick<Unit, 'type'>): boolean {
  return u.type === WAX;
}

/** 蜡像的主人（给战报/判断用）。 */
export type WaxOwner = PlayerId;
