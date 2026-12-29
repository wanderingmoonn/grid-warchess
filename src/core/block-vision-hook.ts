/**
 * 「挡视野」（`blocksVision` 能力标志）的查询口子（2026-12-29 兵种机制能力化 · 试点 A）。
 *
 * 为什么需要它：`sight.ts` 是被 `query.ts` 引用的底层模块，它**不能** import
 * `ability-registry.ts`（那个模块顶层遍历 `EXPANSIONS`，会和 `query.ts` 绕成循环依赖）。
 * 而挡视野的判据从 `s.type.blocksVision === true` 迁到「能力 `blocks-vision` 的
 * hooks.blocksVision」之后，sight.ts 需要问一句"这个兵种有没有这条能力"。
 *
 * 所以照 `containment/common/ability-lookup-hook.ts` 的开法：一个零依赖的小口子，
 * `ability-registry.ts` 在初始化时把判定函数塞进来。依赖方向：
 * `ability-registry → block-vision-hook ← sight.ts`，没有环。
 */

import type { UnitTypeDef } from './types.ts';

type BlocksVisionLookup = (def: UnitTypeDef | undefined) => boolean;

let lookup: BlocksVisionLookup | null = null;

/** 由 `ability-registry.ts` 在初始化时调用（全仓只有这一处调用点）。 */
export function injectBlocksVisionLookup(fn: BlocksVisionLookup): void {
  lookup = fn;
}

/** 这个兵种的能力是不是"挡视野"（没注入时当没有，退回不挡）。 */
export function blocksVisionOf(def: UnitTypeDef | undefined): boolean {
  return lookup ? lookup(def) : false;
}
