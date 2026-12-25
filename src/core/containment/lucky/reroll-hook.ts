/**
 * 收容包「幸运儿」随机重抽的**口子**（很薄的一层，不放判断逻辑）：
 * 核心 AI 在「从一小组咬得很紧的候选里挑一个」之前，问这里：有没有收容包注册的重抽钩子。
 *
 * 为什么单独一个文件：`reroll.ts` 要注册钩子、`ai.ts` 要读钩子，而 `ai.ts` ↔ `rules.ts`
 * 本来就有互相 import。把读写钩子的这两行独立出来，谁都不再为了这个口子互引。
 * 全部判断在 `reroll.ts`（收容包里）。
 */
import type { Action, GameState, PlayerId } from '../../types.ts';

export type LuckyRerollPick = (s: GameState, actions: Action[], me: PlayerId) => Action | null;
let hook: LuckyRerollPick | null = null;

/** 注册「幸运儿 · 随机重抽」的候选重抽钩子（收容包加载时调；传 null = 拆掉） */
export function registerLuckyRerollPick(fn: LuckyRerollPick | null): void {
  hook = fn;
}

/** 核心 AI 读口子：没注册返回 null（照旧用 aiNoise 抽） */
export function pickLuckyReroll(s: GameState, actions: Action[], me: PlayerId): Action | null {
  return hook ? hook(s, actions, me) : null;
}
