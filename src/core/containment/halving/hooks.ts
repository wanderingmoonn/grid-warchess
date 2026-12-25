/**
 * 半衰期 · 规则实现（2026-12-25 改：做成能力 + 参与信息深度裁决）。
 *
 * 1. 能力「半衰期」`halving-decay`（信息深度 50，见 `data.ts`）：它是这条规则的载体，
 *    带 `infoDepth: 50`，能参与统一闸门 `rejectEffect` 的信息深度裁决
 *    （现实稳定光环初始 90 > 50 → 光环覆盖到的地方，半衰期被无效化）。
 * 2. **新增裁决时机**（用户 2026-12-25 定）：**由半衰期的能力自己去一格一格检索这一方的城格**，
 *    每个格子检索一遍「需不需要和现实稳定光环对决」：
 *      · 某格的光环深度 > 半衰期深度（50）→ 这一格能挡住半衰期；
 *      · **只要有一格没被挡住（没被光环压住）→ 这一格半衰期成功 → 立刻 return**（这一方照常减半，不再看别的格）；
 *      · 全部格子检索完、一格都没成功 → 自然是这一方的城每个格子都被光环压住了
 *        → 半衰期被无效化（这一方不减半）；
 *      · **没有活着的城的阵营** → 不检索城市格子，直接照常减半。
 * 3. `halvingOnIncomeSettled`（挂在 `onIncomeSettled`）：回合开始、收入结算之后，
 *    对这一方（`players[p]`）的资源减半；被裁决无效时 → 不减。
 */
import type { GameState, PlayerId, City } from '../../types.ts';
import { boardIdOf } from '../../board.ts';
import { isActiveCity } from '../../query.ts';
import type { AbilityApi } from '../../ability-hooks.ts';
import { HALVING_DEPTH, HALVING_ABILITY } from './data.ts';
import { anchorDepthAtCell } from '../reality-anchor/aura.ts';

/** 资源减半（向下取整）：金 + 其它资源全砍一半。1→0 就变 0，不兜底。 */
function halveResourcesOf(player: { gold: number; res?: Partial<Record<string, number>> }): void {
  player.gold = Math.floor(player.gold / 2);
  const res = player.res;
  if (!res) return;
  for (const id of Object.keys(res)) {
    if (id === 'gold') continue;
    const cur = res[id];
    if (typeof cur === 'number') res[id] = Math.floor(cur / 2);
  }
}

/** 这一方活着的城（有主、不是废墟） */
function activeCitiesOf(s: GameState, p: PlayerId): City[] {
  return s.cities.filter((c) => c.owner === p && isActiveCity(c));
}

/**
 * 城格检索：半衰期能力一格一格检索这一方的城格，问「这一格需不需要和现实稳定光环对决」。
 * 一格的光环深度 > 半衰期深度（50）→ 这一格被现实稳定光环压住；**只要有一格没被压住**，
 * 半衰期在这一格「成功」→ **立刻 return `true`**（这一方照常减半）。
 * 全部格子检索完都没成功 → 自然是城市每个格子都被覆盖到了（返回 `false`）。
 */
function cityCellHalvingSucceeds(s: GameState, cities: readonly City[]): boolean {
  for (const c of cities) {
    const board = boardIdOf(c);
    const n = Math.max(1, Math.floor(c.size));
    for (let dy = 0; dy < n; dy += 1) {
      for (let dx = 0; dx < n; dx += 1) {
        const depth = anchorDepthAtCell(s, board, c.x + dx, c.y + dy, 1);
        /* 一格未被深度 > 50 的光环盖住 → 这一格没被压住，半衰期在这一格「成功」 */
        if (!(depth > HALVING_DEPTH)) return true;
      }
    }
  }
  return false;
}

/**
 * 半衰期的裁决（用户 2026-12-25 定口径）：**半衰期能力自己逐格检索这一方的城格**。
 *   · 这个阵营**没有活着的城** → 不检索城市格子，直接照常减半；
 *   · 有活着的城 → 由半衰期能力一格一格检索城格：只要有一格成功 → 照常减半（立刻 return）；
 *     全部检索完都没成功 → 自然是城市每个格子都被光环覆盖到了 → 半衰期无效化。
 *
 * 返回值：`true` = 半衰期被无效化（这一方不减半）；`false` = 照常减半。
 */
export function halvingVetoByAnchor(s: GameState, p: PlayerId): boolean {
  const cities = activeCitiesOf(s, p);
  if (cities.length === 0) return false;
  /* 一格没被压住（成功）→ 半衰期照常减半（裁决「无效化」= false）；全被压住 → 无效化 = true */
  return !cityCellHalvingSucceeds(s, cities);
}

/** 这一方此刻是否被半衰期覆盖（裁决成立 → 无效化，不生效） */
export function isHalvingVetoed(s: GameState, p: PlayerId): boolean {
  return halvingVetoByAnchor(s, p);
}

/** 挂到 `onIncomeSettled`：收入结算完之后，对这一方减半（被裁决无效 → 不减） */
export function halvingOnIncomeSettled(c: { state: GameState; player: PlayerId; api?: AbilityApi }): void {
  const s = c.state;
  if (!s.players[c.player]) return;
  if (isHalvingVetoed(s, c.player)) return;
  halveResourcesOf(s.players[c.player]);
}

/** 能力信息深度（测试/展示用） */
export const HALVING_INFO_DEPTH = HALVING_DEPTH;
export const HALVING_ABILITY_ID = HALVING_ABILITY;
