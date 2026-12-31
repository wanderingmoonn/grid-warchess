/**
 * 「收容」包 · 把「某阵营在某张图上的**可攻击格**」注入进来的小口子（破晓之时「破晓的呼唤」用）。
 *
 * 用户 2026-12-31：「破晓之时的破晓的呼唤不应该刷在脸上」——
 *   · **可攻击范围 = 某一方（非收容物阵营）的「视野并集」∩「射程并集」**：
 *     · 视野并集 = 这一方所有单位 / 城的**实际视野**罩住的格（`visibleTilesOn`）；
 *     · 射程并集 = 这一方任一单位（还没动手也行）**从当前位置**能够到的格：
 *       带上它这回合走得到的位置（`reachableTiles`）+ 射程（`effectiveRangeAgainst`），
 *       和 UI 的「威胁圈」（`threatTiles`）同一个口径；
 *     两个并集取交集 = 「这一方此刻打得到、也看得见的地方」。
 *   · 破晓的呼唤**不会**在**任何非收容物阵营**的可攻击格里长凝胶团块。
 *
 * 为什么需要注入：这个判定住在 `rules.ts`（要用 `visibleTilesOn` / `reachableTiles` /
 * `effectiveRangeAgainst` / `threatTiles` 这些规则层的函数），而收容包自己的文件不能
 * import `rules.ts`（成环红线，见 `containment/README.md`）。照 `space-vision-hook.ts`
 * 的样子开一个零依赖小模块，由 `rules.ts` 加载时塞进来。
 *
 * 没注入时返回 null（调用方当「没有可攻击格」处理，也就是不排除任何格——兜底成旧行为）。
 */
import type { BoardId, GameState, PlayerId } from '../../types.ts';

/** (局面, 阵营, 图) → 这一方可攻击的格号集合（`y*w+x`，按那张图的宽） */
type AttackableCellsFn = (s: GameState, p: PlayerId, board: BoardId) => Set<number>;

let attackableFn: AttackableCellsFn | null = null;

/** 由 `rules.ts` 在加载时调用（全仓只有这一处调用点）。 */
export function injectAttackableCells(fn: AttackableCellsFn): void {
  attackableFn = fn;
}

/** 取「某阵营在某图上的可攻击格」的函数；没注入时 null。 */
export function attackableCellsFor(): AttackableCellsFn | null {
  return attackableFn;
}
