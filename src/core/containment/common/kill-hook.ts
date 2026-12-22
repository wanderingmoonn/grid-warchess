/**
 * 「收容」包 · 把「死亡前裁决」注入进来的小口子（2026-12-22）。
 *
 * 为什么需要它：献祭池的地形能力要把一个站在池上的地面单位「吞掉」之前，得先问
 * 目标身上挂着的「挡死能力」（`diffKill`）答不答应。可是裁决本身住在 `rules.ts`
 * 的 `killGate`，而**收容包自己的文件不能 import `rules.ts`**（`rules → expansions
 * → containment → …` 成环，见 `containment/README.md` 的依赖红线）。
 *
 * 所以照 `displace-hook.ts` 的样子开一个**零依赖的独立小模块**：收容包从这里取
 * 注入的函数，`rules.ts` 加载时把 `killGateInner` 塞进来。依赖方向是
 * `rules → kill-hook ← containment`，无环。
 *
 * 语义和 `askDisplaceGate` 一致：
 *   · `true`     → **否决**这次死亡（单位活着留在原地）；
 *   · `false` / `undefined` → 放行（照常死）。
 */
import type { KillGateCtx } from '../../ability-hooks.ts';

type GateFn = (c: KillGateCtx) => boolean | undefined;

let gate: GateFn | null = null;

/** 由 `rules.ts` 在加载时调用（全仓只有这一处调用点）。 */
export function injectKillGate(fn: GateFn): void {
  gate = fn;
}

/**
 * 一个单位要被「强杀」之前问一句：`true` = 否决（这次死亡不生效），
 * `false`/`undefined` = 放行（照常死）。没注入时也放行。
 */
export function askKillVeto(c: KillGateCtx): boolean | undefined {
  return gate ? gate(c) : undefined;
}
