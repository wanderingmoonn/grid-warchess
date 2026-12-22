/**
 * 「收容」包 · 把「心智扭曲前裁决」注入进来的小口子（2026-12-22）。
 *
 * 为什么需要它：恐惧光环/勾魂使/记忆修改光环要操控一个单位之前，得先问目标身上挂着的
 * 「心灵坚壁」（`diffMind`）答不答应。可是裁决本身住在 `rules.ts`，而**收容包自己的
 * 文件不能 import `rules.ts`**（成环红线）。所以照 `displace-hook.ts` / `kill-hook.ts`
 * 的样子开一个零依赖小模块：`rules.ts` 加载时把实现塞进来。
 *
 * 依赖方向：`rules → mind-hook ← containment`，无环。
 */
import type { MindGateCtx } from '../../ability-hooks.ts';

type GateFn = (c: MindGateCtx) => boolean | undefined;

let gate: GateFn | null = null;

/** 由 `rules.ts` 在加载时调用（全仓只有这一处调用点）。 */
export function injectMindGate(fn: GateFn): void {
  gate = fn;
}

/**
 * 一个「心智扭曲」要生效之前问一句：`true` = 否决（这次心智效果不生效）、
 * `false`/`undefined` = 放行（照常生效）。没注入时也放行。
 */
export function askMindGate(c: MindGateCtx): boolean | undefined {
  return gate ? gate(c) : undefined;
}

type NotifyFn = (c: MindGateCtx) => void;

let notifier: NotifyFn | null = null;

/** 由 `rules.ts` 在加载时登记：心智效果真的生效了（通知目标身上 `onMindApplied` 的能力）。 */
export function injectMindAppliedNotifier(fn: NotifyFn): void {
  notifier = fn;
}

/** 心智效果真的生效了（没被心灵坚壁挡下）→ 通知目标身上挂着 `onMindApplied` 的能力。 */
export function notifyMindApplied(c: MindGateCtx): void {
  if (notifier) notifier(c);
}
