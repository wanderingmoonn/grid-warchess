/**
 * 「收容」包 · 把「逐格走路」要用的核心东西注入进来的小口子。
 *
 * 为什么需要它：海鳗恐惧光环、勾魂使、以及以后任何「让单位自己走一段路」的
 * 收容物/扩展都要用引擎的寻路（`searchMovement`）、站位判定（`canStandAt`）
 * 和 `abilityApi`；但收容包自己的文件不能 import `rules.ts`（成环红线，
 * 见 `containment/README.md`）。所以照 `displace-hook.ts` / `kill-hook.ts` 的
 * 样子开一个零依赖小模块，由 `rules.ts` 加载时把这几件塞进来。
 *
 * 依赖方向：`rules → forced-walk-hook ← containment`，无环。
 */
import type { GameState, Unit } from '../../types.ts';
import type { AbilityApi } from '../../ability-hooks.ts';

export interface ForcedWalkDeps {
  /** 引擎寻路：从 `u` 现在的位置走到 `(x,y)` 的完整路径（含起点）；走不到返回 null */
  movePath: (s: GameState, u: Unit, x: number, y: number) => Array<{ x: number; y: number }> | null;
  /** 这个单位此刻能不能站在 `(x,y)`（占地/地形/占位） */
  canStand: (s: GameState, u: Unit, x: number, y: number) => boolean;
  /** 走完一格之后重算动态层（海鳗两栖换层） */
  refrLayer: (s: GameState) => void;
  /** 换兵种（`transformUnitType`）：现实稳定锚「装车 / 变回建筑」用（原地、按血量比例换算） */
  transform: (s: GameState, u: Unit, toType: string) => boolean;
  /** `onUnitStep` 钩子用的 api */
  api: AbilityApi;
}

let deps: ForcedWalkDeps | null = null;

/** 由 `rules.ts` 在加载时调用（全仓只有这一处调用点）。 */
export function injectForcedWalkDeps(d: ForcedWalkDeps): void {
  deps = d;
}

/** 拿注入的依赖；没注入时返回 null（调用方自己兜底）。 */
export function forcedWalkDeps(): ForcedWalkDeps | null {
  return deps;
}
