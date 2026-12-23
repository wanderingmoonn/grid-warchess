/**
 * 「收容」包 · 把「心智扭曲让单位做一个引擎动作」注入进来的小口子。
 *
 * 心智扭曲 = 「一次动作，只是源头和执行者不同」——所以必须走
 * `applyAction` 的同一套流程（踩雷、反应射击、进废墟、onUnitStep、地形钩子、moved…）。
 * 但收容包/暗影包不能 import `rules.ts`（成环红线），所以照 `forced-walk-hook.ts` /
 * `mind-hook.ts` 的样子开零依赖小模块，由 `rules.ts` 加载时把 `applyMindAction` 塞进来。
 *
 * 依赖方向：`rules → mind-action-hook ← containment / dark-turmoil`，无环。
 */
import type { GameState, Unit } from '../../types.ts';
import type { ActionResult } from '../../types.ts';
import type { Action } from '../../types.ts';

type MindActionFn = (
  s: GameState,
  action: Action,
  mind: { source?: Unit; sourceAbility?: string },
) => ActionResult;

let impl: MindActionFn | null = null;

/** 由 `rules.ts` 在加载时调用。 */
export function injectMindAction(fn: MindActionFn): void {
  impl = fn;
}

/**
 * 让 `unit` 在 `source`（能力 `sourceAbility`）的操控下做 `action`（走引擎完整流程）。
 * 没注入时（纯函数单测）返回 null。
 */
export function applyMindActionFor(
  s: GameState,
  action: Action,
  mind: { source?: Unit; sourceAbility?: string },
): ActionResult | null {
  return impl ? impl(s, action, mind) : null;
}
