/**
 * 物品能力化（2026-12-23）的**零依赖注入口**：把 `abilityApi` 注入给 `items.ts` / `item-actions.ts`。
 *
 * 为什么需要它：物品的 `onUse` / `canUse` 钩子要一个 `AbilityApi`（和单位能力钩子的 `c.api`
 * 同形）；但 `item-actions.ts` / `items.ts` 不能 import `rules.ts`（会成环——rules 会调它们）。
 *
 * 做法和 `forced-walk-hook.ts` 一样：`rules.ts` 加载时 `injectItemAbilityApi(abilityApi)`。
 * 依赖方向：`rules → item-ability-bridge ← item-actions / items`，无环。
 *
 * 没注入时（单测直接调 items 的老路径）`itemAbilityApi()` 返回 null，调用方按「没 api」兜底。
 */
import type { AbilityApi } from './ability-hooks.ts';

let api: AbilityApi | null = null;

/** 由 `rules.ts` 加载时调用（全仓只有这一处调用点）。 */
export function injectItemAbilityApi(a: AbilityApi): void {
  api = a;
}

/** 拿注入的 abilityApi；没注入时返回 null。 */
export function itemAbilityApi(): AbilityApi | null {
  return api;
}
