/**
 * 半衰期 · 规则实现（2026-12-25 改：做成能力 + 参与信息深度裁决）。
 *
 * 1. 能力「半衰期」`halving-decay`（信息深度 50，见 `data.ts`）：
 *    · 它是这条规则的载体，带 `infoDepth: 50`，能参与统一闸门 `rejectEffect` 的信息深度裁决
 *      （现实稳定光环初始 90 > 50 → 光环覆盖到的地方，半衰期被无效化）；
 *    · 半衰期每次结算时，**先对这一方每个还活着的单位问一次统一闸门**
 *      （`kind: 'damage'` 这一类「对这个单位的影响」，`sourceAbility = halving-decay`）：
 *      任何一个单位在现实稳定光环里 → 50 < 90 → 这次半衰期被无效化（这一方不减半）。
 *      （账本上的资源减半不落在某个单位身上，借「这一方的单位」当裁决落点。）
 * 2. **新增裁决时机**（`halvingVetoByAnchor`）：某个阵营的**每座城（活着的城：有主、不是废墟）的每一格**
 *    都被现实稳定光环覆盖到 → 把这一方的半衰期无效化（对该阵营不生效）。
 *    按格子口径（和 `inRealityAnchorAuraAt` 同一个算法）：每一格都被某个光环盖住，
 *    并且盖住它的光环深度 > 半衰期深度 50 才算。
 *    **没有活着的城的阵营**没有格子可盖 → 这条不触发（半衰期照常减半）。
 * 3. `halvingOnIncomeSettled`（挂在 `onIncomeSettled`）：回合开始、收入结算之后，
 *    对这一方（`players[p]`）的资源减半；被第 1 条或第 2 条裁决无效时 → 不减。
 */
import type { GameState, PlayerId, City } from '../../types.ts';
import { boardIdOf } from '../../board.ts';
import { isActiveCity } from '../../query.ts';
import type { AbilityApi } from '../../ability-hooks.ts';
import { HALVING_DEPTH, HALVING_ABILITY } from './data.ts';
import { inRealityAnchorAuraAt, anchorDepthAtCell } from '../reality-anchor/aura.ts';
import { REALITY_ANCHOR, REALITY_ANCHOR_CART, PERSONAL_ANCHOR } from '../reality-anchor/data.ts';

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
 * 「某个阵营的每座城的每一格都被现实稳定光环覆盖到」裁决：
 * 成立 → 半衰期对这一方无效化（返回 `true`）。
 *
 * 规则口径：
 *   · 这一方必须**有活着的城**（没城 = 没有格子可盖 → 不成立，半衰期照常减半）；
 *   · 每座活着的城的每一格都要被光环盖住；
 *   · 并且盖住那一格的光环深度要 **> 半衰期深度（50）**（光环深度 ≤ 50 挡不住半衰期）。
 */
export function halvingVetoByAnchor(s: GameState, p: PlayerId): boolean {
  const cities = activeCitiesOf(s, p);
  if (cities.length === 0) return false;
  for (const c of cities) {
    const board = boardIdOf(c);
    const n = Math.max(1, Math.floor(c.size));
    for (let dy = 0; dy < n; dy += 1) {
      for (let dx = 0; dx < n; dx += 1) {
        const x = c.x + dx;
        const y = c.y + dy;
        if (!inRealityAnchorAuraAt(s, board, x, y, 1)) return false;
        if (!(anchorDepthAtCell(s, board, x, y, 1) > HALVING_DEPTH)) return false;
      }
    }
  }
  return true;
}

/**
 * 第 1 条（单位级统一闸门裁决）：半衰期（深度 50）减的是这一方的账本，借「这一方的单位」
 * 当裁决落点——对每个还活着的单位问一次：它站的那格是不是被深度 > 50 的现实稳定光环覆盖
 * （`inRealityAnchorAuraAt` + `anchorDepthAtCell`，和 `realityAnchorReject` 同一个口径）。
 * 任一单位被覆盖 → 这次半衰期被无效化，这一方不减半。
 *
 * 注意：现实稳定锚自己（建筑 / 可移动形态 / 带着单兵锚的单位）**不算**这个落点：
 * 它自己的光环按口径不覆盖它自己。
 */
function unitRejectedByAnchor(s: GameState, p: PlayerId): boolean {
  for (const u of s.units) {
    if (u.owner !== p || u.hp <= 0) continue;
    if (u.type === REALITY_ANCHOR || u.type === REALITY_ANCHOR_CART) continue;
    if ((u.items ?? []).some((it) => it.id === PERSONAL_ANCHOR)) continue;
    const board = boardIdOf(u);
    if (!inRealityAnchorAuraAt(s, board, u.x, u.y, 1)) continue;
    if (anchorDepthAtCell(s, board, u.x, u.y, 1) > HALVING_DEPTH) return true;
  }
  return false;
}

/** 这一方此刻是否被半衰期覆盖（全城都被稳定锚盖住 → 无效化，不生效） */
export function isHalvingVetoed(s: GameState, p: PlayerId): boolean {
  return halvingVetoByAnchor(s, p);
}

/** 挂到 `onIncomeSettled`：收入结算完之后，对这一方减半（被稳定锚全城覆盖判无效 → 不减） */
export function halvingOnIncomeSettled(c: { state: GameState; player: PlayerId; api?: AbilityApi }): void {
  const s = c.state;
  if (!s.players[c.player]) return;
  if (isHalvingVetoed(s, c.player)) return;
  /* 第 1 条：半衰期做成能力（深度 50）——对「这一方的单位」逐一问统一闸门，
   * 只要有一个单位在现实稳定光环里（50 < 90）→ 这次半衰期无效化，这一方不减半。 */
  if (unitRejectedByAnchor(s, c.player)) return;
  halveResourcesOf(s.players[c.player]);
}

/** 能力信息深度（测试/展示用） */
export const HALVING_INFO_DEPTH = HALVING_DEPTH;
export const HALVING_ABILITY_ID = HALVING_ABILITY;
