/**
 * 「收容」包 · 把「物品进了一个单位的背包」通知给收容包的注入口（2026-12-23）。
 *
 * 为什么需要它：占据面具要「进背包就自动戴上面具」。物品层的 `items.addItem` 在
 * `src/core/items.ts`，而收容包自己的模块不能 import `rules.ts`（成环红线）；
 * `items.ts` 也不能反过来 import 收容包（收容包是扩展→核心的反方向）。
 *
 * 和 `stratum-hook.ts` / `forced-walk-hook.ts` 同一个做法：零依赖小模块，
 * 收容包在加载时把处理函数登记进来；`items.ts` 在 `addItem` 末尾调它。
 * 依赖方向 `items → item-added-hook ← containment`，无环；没注入时是空操作。
 */
import type { GameState, ItemInstance, Unit } from '../../types.ts';

export interface ItemAddedCtx {
  state: GameState;
  unit: Unit;
  item: ItemInstance;
}

/** 收容包的处理函数返回「要不要阻止」「动作」（这里一律 void，副作用直接改 state） */
type AddedFn = (c: ItemAddedCtx) => void;

let handler: AddedFn | null = null;

/** 由收容包在加载时登记（`containment/mask/index.ts` 调）。 */
export function injectItemAddedHandler(fn: AddedFn): void {
  handler = fn;
}

/** 物品进了背包 → 问收容包一声。没注入时什么都不做。 */
export function notifyItemAdded(c: ItemAddedCtx): void {
  if (handler) handler(c);
}
