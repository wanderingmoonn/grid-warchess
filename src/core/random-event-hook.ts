/**
 * 「随机事件发生前」的公共查询口子（2027-01-02，幸运儿 × 雷暴）。
 *
 * 为什么单独一个小文件：`seasons`（天气）要问「这次雷暴会不会伤到场上的某单位」，
 * 得遍历**单位身上挂着的能力**的 `beforeRandomEvent` 钩子；但 `ability-registry.ts`
 * 顶层要遍历 `EXPANSIONS`，而 `EXPANSIONS` 正在导入天气/收容这些扩展 →
 * 扩展文件不能直接 import `ability-registry.ts`（会成环，见
 * `containment/common/ability-lookup-hook.ts` 的说明）。
 *
 * 所以这里开一个零依赖口子：`ability-registry.ts` 加载时把实现注入进来，
 * 天气扩展只 import 这个文件的 `askBeforeRandomEvent`。
 *
 * 语义：对给定的若干单位，逐条问它身上每个能力的 `beforeRandomEvent` 钩子；
 * **任何一个返回 true → 返回 true**（这次随机事件作废 / 重抽）。
 * 不认识任何具体的随机事件或具体能力——判断全在能力自己的钩子里。
 */
import type { AbilityApi, BeforeRandomEventCtx } from './ability-hooks.ts';
import type { RandomEventInfo } from './rng.ts';
import type { GameState, Unit } from './types.ts';

type AskImpl = (c: {
  state: GameState;
  units: readonly Unit[];
  event: RandomEventInfo;
  api: AbilityApi;
}) => boolean;

let ask: AskImpl | null = null;

/** 由 `ability-registry.ts` 初始化时注入一次（全仓只有那一处调用点）。 */
export function injectBeforeRandomEventAsk(fn: AskImpl): void {
  ask = fn;
}

/**
 * 问这些单位「这次随机事件能不能命中」。返回 true = 有能力的钩子说不要（作废 / 重抽）。
 * 没注入 / 没单位 / 没人表态 → false（放行，照旧执行）。
 */
export function askBeforeRandomEvent(c: {
  state: GameState;
  units: readonly Unit[];
  event: RandomEventInfo;
  api: AbilityApi;
}): boolean {
  if (!ask || c.units.length === 0) return false;
  return ask(c);
}

/** 给能力注册表实现用：把 `BeforeRandomEventCtx` 补齐后交给钩子。 */
export function makeBeforeRandomEventCtx(
  state: GameState,
  unit: Unit,
  event: RandomEventInfo,
  api: AbilityApi,
): BeforeRandomEventCtx {
  return { state, unit, event, api };
}
