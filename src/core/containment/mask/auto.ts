/**
 * 占据面具 ·「进背包就自动戴上面具」（2026-12-23，R4 / C 步 E）。
 *
 * 口径（用户 2026-12-23 定）：面具不是「拿着用的物品」，**谁把它捡进背包就自动戴上**——
 * 不需要点使用。所以物品 `possession-mask` 的 `activate: 'passive'`：进背包就生效，
 * `grantsAbility` 的「占据」能力随之挂上；同时这里在物品进背包的那一刻（`items.addItem`
 * 末尾 → `item-added-hook` → 本函数）把单位改成面具席位、贴腐烂、设 AI。
 *
 * 入口统一走 `putOnMask`（`seat.ts`）：换阵营走心智扭曲（过心灵坚壁）、腐烂当回合立即结算。
 */
import type { GameState, Unit } from '../../types.ts';
import type { AbilityApi } from '../../ability-hooks.ts';
import { forcedWalkDeps } from '../common/forced-walk-hook.ts';
import { POSSESSION_MASK, MASK_TAKEN_KEY } from './data.ts';
import { putOnMask } from './seat.ts';
import type { MaskApi } from './aura.ts';

/**
 * 物品进背包（来自 `items.addItem` 的 `notifyItemAdded`）→ 如果是占据面具，立刻戴上。
 *
 * 收容包不能 import rules，拿不到 `abilityApi`——这里从两个还没注入的注入口 `forcedWalkDeps().api`
 * 取能力层 api；还没注入（例如单独 import items.ts 没加载 rules）时就跳过。
 */
export function onMaskItemAdded(c: { state: GameState; unit: Unit; item: { id: string } }): void {
  if (c.item.id !== POSSESSION_MASK) return;
  if (c.unit.custom?.[MASK_TAKEN_KEY] !== undefined) return;
  const deps = forcedWalkDeps();
  if (!deps) return;
  const api = deps.api as unknown as AbilityApi;
  putOnMask(c.state, c.unit, api as unknown as MaskApi);
  /* 面具进背包 = 戴上：把背包里这件面具拿走（「占据」能力已经挂在单位身上，不靠背包物品）——
   * 不让它留在背包里还能「使用/丢弃」。只拿走一件（刚进来的那件）。 */
  if (c.unit.custom?.[MASK_TAKEN_KEY] !== undefined) {
    const items = c.unit.items;
    if (Array.isArray(items)) {
      const i = items.findIndex((it) => it.id === POSSESSION_MASK);
      if (i >= 0) {
        const rest = items.filter((_, k) => k !== i);
        if (rest.length > 0) c.unit.items = rest;
        else delete c.unit.items;
      }
    }
  }
}
