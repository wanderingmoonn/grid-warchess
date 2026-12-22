/**
 * 第 12 只收容物「万能药瓶」的效果（2026-12-22 R4 / C 步）。
 *
 * 使用后做两件事（作者 2026-12-22 原话）：
 *   1. **清除所有负面状态**——`purgeDebuffs(u, Infinity)`（`statuses.ts` 里现成的：
 *      只看 `polarity === 'debuff'` 的，等级不限；中性（仙帝凝视之类）不清）；
 *   2. **恢复满血**——`maxHpOf(s, u)`（含物品/加成），`u.hp = max`。
 *
 * 返回值（`ItemDef.onUse` 口径）：返回**不是 `null` 的字符串** = 这一下算用了
 * （战报文字）；返回 `null` = 现在用不上（满血且没有负面状态）——`useItemAction`
 * 见到 `null` 就不当真、不占行动。所以这里"两条都无事可做"时返回 `null`。
 *
 * 红线：收容包不 import `rules.ts`（会成环）。`maxHpOf` 是纯查询、住在 rules 里——
 * 这里用 `api.maxHpOf` 的形式拿不到（`onUse` 的签名只有 `(s, u, inst)`），所以
 * 自己算：兵种基础 + `u.maxHpBonus`（和 `rules.maxHpOf` 同式，但不含物品 mods——
 * 收容物物品不写 `mods`，这里不需要那一层）。
 */
import type { GameState, Unit } from '../../types.ts';
import { isDebuffStatus, purgeDebuffsWith } from '../../statuses.ts';
import { POTION_CLEANSE_ABILITY } from './data.ts';

/** 万能药瓶使用时的最大生命：兵种 maxHp + 单位的 `maxHpBonus`（和 `rules.maxHpOf` 的基础部分同式） */
function maxHpOfUnit(s: GameState, u: Unit): number {
  const def = s.unitTypes[u.type];
  const base = def?.maxHp ?? 0;
  return base + (u.maxHpBonus ?? 0);
}

/** 这个单位身上有没有任何负面状态（`polarity === 'debuff'`） */
function hasDebuff(u: Unit): boolean {
  if (!u.status) return false;
  for (const [k, v] of Object.entries(u.status)) {
    if (typeof v !== 'number' || v <= 0) continue;
    if (isDebuffStatus(k)) return true;
  }
  return false;
}

/**
 * 万能药瓶的 `onUse`：
 *   · 清掉所有负面状态（`purgeDebuffs(u, Infinity)`，返回清了几条）；
 *   · 生命回满（`hp = maxHpOfUnit`，只在低于上限时改，免得把溢出值压掉）。
 *
 * 返回：一句战报（用了）；`null` = 现在用不上（满血且没负面状态）。
 */
export function usePotion(s: GameState, u: Unit, _inst: unknown): string | null {
  /* 2026-12-22 用户：药瓶的「清负面」有信息深度 10000 → 走「状态移除前」裁决
   * （`purgeDebuffsWith`：状态自己深度更深就移不掉） */
  const cleared = purgeDebuffsWith(u, Infinity, { state: s, removerAbility: POTION_CLEANSE_ABILITY });
  const max = maxHpOfUnit(s, u);
  const healed = max > u.hp;
  if (!healed && cleared === 0) return null;
  if (healed) u.hp = max;
  const parts: string[] = [];
  if (cleared > 0) parts.push(`清除 ${cleared} 个负面状态`);
  if (healed) parts.push('生命回满');
  return parts.join('、');
}

/**
 * 万能药瓶的 `useProblem`：什么时候"用不上"（面板置灰 + 规则拒绝共用一份）。
 *
 * 满血且没有任何负面状态 → 返回理由；否则 `null` = 可以用。
 */
export function potionUseProblem(s: GameState, u: Unit): string | null {
  const max = maxHpOfUnit(s, u);
  if (u.hp >= max && !hasDebuff(u)) return '状态正常、生命已满，现在用不上';
  return null;
}
