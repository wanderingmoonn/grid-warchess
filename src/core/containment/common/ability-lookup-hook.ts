/**
 * 「收容」包 · 把"按 id 查能力定义"注入进来的小口子（2026-12-19）。
 *
 * 为什么需要它：收容包的「信息深度」裁决要按能力 id 查 `AbilityDef.infoDepth`
 * （`common/info-depth.ts` 的 `abilityInfoDepth`）。但**收容包自己的文件不能
 * import `ability-registry.ts`**：那个模块顶层遍历 `EXPANSIONS`，而 `EXPANSIONS`
 * 正在导入收容包 → 循环依赖，初始化时当场炸（别的扩展踩过同样的坑，见
 * `dark-turmoil-packs.ts` 的注释）。
 *
 * 所以开一个**零依赖的独立小模块**：收容包从它取注入的函数，`ability-registry.ts`
 * 在初始化的最后一行把 `byId` 查表函数塞进来。这样依赖方向是
 * `ability-registry → ability-lookup-hook ← containment`，没有环。
 */
import type { AbilityDef } from '../../abilities.ts';

type Lookup = (id: string) => AbilityDef | undefined;

let lookup: Lookup | null = null;

/** 由 `ability-registry.ts` 在初始化时调用（全仓只有这一处调用点）。 */
export function injectAbilityLookup(fn: Lookup): void {
  lookup = fn;
}

/** 按 id 查能力定义；查不到（或还没注入）返回 undefined。 */
export function lookupAbility(id: string): AbilityDef | undefined {
  return lookup ? lookup(id) : undefined;
}
