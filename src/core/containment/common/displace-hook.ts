/**
 * 「收容」包 · 把「强制位移前裁决」注入进来的小口子（2026-12-19）。
 *
 * 为什么需要它：恐怖老人的捕猎/回归/口袋脉冲要把单位强行搬走，搬走之前要问
 * 「位移裁决」（孽蜥的「空间抗性」就挂在这里）。可是 `displaceGate` 住在
 * `rules.ts`，而**收容包自己的文件不能 import `rules.ts`**（`rules → expansions
 * → containment → …` 成环，见 `containment/README.md` 的依赖红线）。
 *
 * 所以开一个**零依赖的独立小模块**：收容包从它取注入的函数，`rules.ts` 加载时
 * 把 `displaceGate` 塞进来。依赖方向是 `rules → displace-hook ← containment`，无环。
 */
import type { DisplaceGateCtx } from '../../ability-hooks.ts';

type GateFn = (c: DisplaceGateCtx) => boolean | undefined;

let gate: GateFn | null = null;

/** 由 `rules.ts` 在加载时调用（全仓只有这一处调用点）。 */
export function injectDisplaceGate(fn: GateFn): void {
  gate = fn;
}

/** 强制位移前问一句：true = 否决（留在原地），undefined = 放行（没注入时也放行）。 */
export function askDisplaceGate(c: DisplaceGateCtx): boolean | undefined {
  return gate ? gate(c) : undefined;
}

type NotifyFn = (c: DisplaceGateCtx) => void;

let notifier: NotifyFn | null = null;

/** 由 `rules.ts` 在加载时调用：登记「位移真的发生了」的通知实现 */
export function injectDisplacedNotifier(fn: NotifyFn): void {
  notifier = fn;
}

/**
 * 位移真的发生了（`askDisplaceGate` 没否决、单位已被搬走）：通知目标身上挂着
 * `onDisplaced` 钩子的能力（2026-12-19，给孽蜥「空间抗性」翻倍/长出用）。
 */
export function notifyDisplaced(c: DisplaceGateCtx): void {
  if (notifier) notifier(c);
}
