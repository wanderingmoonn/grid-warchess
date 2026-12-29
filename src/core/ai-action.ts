/**
 * 「动作后置校验」：AI 吐出一个动作之后、真正执行之前，**过一道收容包的口子**。
 *
 * 为什么有这个（2026-12-25 作者定，见 `docs/PLAN-CONTAINMENT-R4-2026-12-21.md` §9.7）：
 *   · 之前「幸运儿 · 随机重抽」是挂在**候选表挑选**上的（`ai.ts` / `ai-v3.ts` 那两行），
 *     只管得到「打分后有多个咬得很紧的候选」那一路；单兵 AI 接管层（`nextClaimedAction`）
 *     直接 `return action`，压根不走候选表 → 躲不掉。
 *   · 改成「动作后置校验」：**所有 AI 版本 / 接管层 / 空壳**吐出来的动作，都经过
 *     `aiNextCheckedAction` 这一个函数。核心 AI 怎么重构挑选逻辑都不用再改这个口子。
 *
 * 流程（被否时）：不执行 → **推进一次随机种子**（`rng.nextRandom` 写回 `s.seed`）→
 * 把这个动作记进 `rejected`（下次 AI 不会再提同一个）→ 让 AI 再抽。最多 `LUCKY_REROLL_MAX`
 * 次（1000，作者口径），到上限就返回 `null`（这一手不再动作）。
 *
 * 代价（知情）：推进种子是**全局副作用**——这一局此后的随机（掉落 `fnv1a` 里带 seed、
 * 收容物落点 `hashPick`、海鳗/口袋次元的 `nextRandom`）都会跟着变。这正是「换下一个随机数」。
 *
 * 口子本身在 `containment/lucky/veto-hook.ts`（收容包注册判断）；这里不认识幸运儿。
 */
import type { Action, GameState, PlayerId } from './types.ts';
import { aiActionKey } from './ai-meta.ts';
import { nextRandom } from './rng.ts';
import { luckyActionVeto } from './containment/lucky/veto-hook.ts';

/** 一个 AI 引擎的「问一次动作」签名（v1/v3/v4/v5/空壳/网络内核都长这样） */
export interface AiActionEngine {
  aiNextAction(
    s: GameState,
    budget?: unknown,
    rejected?: ReadonlySet<string>,
    depth?: number,
    strategist?: unknown,
  ): Action | null;
}

/** 一次重抽最多试几次（作者 2026-12-25 定：每回合最多 1000 次） */
export const LUCKY_REROLL_MAX = 1000;

/**
 * 问 AI 要一个动作，**过「动作后置校验」**；被否就推进种子 + 记 rejected + 重抽。
 *
 * 没开收容包 / 场上没有敌方幸运儿 / 预算没用完且这次动作不被否 → 原样返回 AI 的动作，
 * 一个字节都不改（`luckyActionVeto` 没挂时恒为 false，直接放行）。
 *
 * @param maxAttempts 最多重抽几次（默认 1000；到上限返回 null）
 */
export function aiNextCheckedAction(
  s: GameState,
  engine: AiActionEngine,
  budget: unknown,
  rejected: Set<string>,
  maxAttempts: number = LUCKY_REROLL_MAX,
): Action | null {
  const me: PlayerId = s.current;
  for (let attempt = 0; attempt <= maxAttempts; attempt += 1) {
    const a = engine.aiNextAction(s, budget, rejected);
    if (!a) return null;
    if (!luckyActionVeto(s, a, me)) return a; // 放行（没挂口子 → 恒为 false）
    if (attempt >= maxAttempts) break;
    // 被否：不执行；推进一次随机种子（换下一个随机数）；记进 rejected 让 AI 下次别提它
    s.seed = nextRandom(s.seed).seed;
    rejected.add(aiActionKey(a));
  }
  return null;
}
