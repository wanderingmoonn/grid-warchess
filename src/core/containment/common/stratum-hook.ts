/**
 * 「收容」包 · 把「地形变了/单位移动了 → 重算动态层」注入进来的小口子（2026-12-20）。
 *
 * 为什么需要它：海鳗的层按它 3×3 覆盖的地形现算（全水/深水 → 水下层，沾到浅水或陆地 → 普通层），
 * 所以它有两条时机要重算：**回合开始**（hooks 里已经做了）和**移动到新格之后**
 * （`rules.ts` 的 `doMove` 落定之后、以及 `applyAction` 收尾的 `refreshDynamicLayers`）。
 * 但收容包自己的文件不能 import `rules.ts`（成环红线），rules 也找不到收容包里的具体函数。
 *
 * 所以开一个零依赖小模块：规则层把「跑一遍动态层」的实现塞进来；rules 在单位落定后调它。
 * 依赖方向 `rules → stratum-hook ← containment`，无环；没注入时（单独跑某扩展）就是空操作。
 */
import type { GameState } from '../../types.ts';

type RefreshFn = (s: GameState) => void;

let refresher: RefreshFn | null = null;

/** 由收容包在加载时登记（eel/hooks.ts 调，全仓只有这一处）。 */
export function injectDynamicLayerRefresh(fn: RefreshFn): void {
  refresher = fn;
}

/**
 * 单位落定 / 地形变化之后调用：按当前格子重算所有「动态层」兵种（目前是巨型海鳗）。
 * 没注入时什么都不做。
 */
export function refreshDynamicLayersAfterMove(s: GameState): void {
  if (refresher) refresher(s);
}
