/**
 * 「收容」包 · 把「某阵营在某张图上的可见格」注入进来的小口子（无限空间用）。
 *
 * 为什么需要它：无限空间「视野外地形刷新」要拿**所有阵营**的「视野点亮区」并集
 * （`rules.visibleTilesOn`）。但收容包自己的文件不能 import `rules.ts`（成环红线，
 * 见 `containment/README.md`）。
 *
 * 做法和 `displace-hook.ts` 一样：零依赖小模块，`rules.ts` 加载时把
 * `visibleTilesOn` 塞进来；收容包从这儿取。没注入时返回 null（调用方当"谁都看不见"处理）。
 */
import type { GameState } from '../../types.ts';

type VisibleFn = (s: GameState, p: string, id: string) => Set<number>;

let visibleFn: VisibleFn | null = null;

/** 由 `rules.ts` 在加载时调用（全仓只有这一处调用点）。 */
export function injectVisibleTilesOn(fn: VisibleFn): void {
  visibleFn = fn;
}

/** 取「某阵营在某图上的可见格」的函数；没注入时 null。 */
export function visibleTilesOnFor(): VisibleFn | null {
  return visibleFn;
}
