/**
 * 收容包「幸运儿 · 随机重抽」的**动作后置校验口子**（很薄的一层，不放判断逻辑）。
 *
 * 核心在 AI 吐出一个动作之后、真正执行之前，问这里一句「这个动作能不能要」：
 *   · 返回 true → 不要（核心会：不执行 + 推进一次随机种子 + 把动作记进 rejected + 让 AI 重抽）
 *   · 返回 false → 放行
 *
 * 谁注册：收容包 `lucky/reroll.ts`（加载时 `registerLuckyActionVeto`）；判断逻辑全在那里。
 * 为什么单独一个文件：`ai.ts` ↔ `rules.ts` 本来就有互相 import，口子独立出来，
 * 谁都不要再为了它互引（核心 `ai-action.ts` 只 import 这个文件，收容包 `reroll.ts` 也只注册这个文件）。
 */
import type { Action, GameState, PlayerId } from '../../types.ts';

export type LuckyActionVeto = (s: GameState, action: Action, me: PlayerId) => boolean;
let hook: LuckyActionVeto | null = null;

/** 注册「幸运儿 · 随机重抽」的动作后置校验钩子（收容包加载时调；传 null = 拆掉） */
export function registerLuckyActionVeto(fn: LuckyActionVeto | null): void {
  hook = fn;
}

/** 核心读口子：没注册 / 没挂 → 恒为 false（照旧放行，行为一个数都不变） */
export function luckyActionVeto(s: GameState, action: Action, me: PlayerId): boolean {
  return hook ? hook(s, action, me) : false;
}
