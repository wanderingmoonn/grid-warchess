/**
 * 瘦长鬼影 · 「不死之身」（锁血，2026-12-19）。
 *
 * 口径（作者口径）：
 *   · **永远一直锁**（不像蜡像那样「全场只剩 1 只才锁」）；
 *   · **任何掉血都免掉**——挨打、穿甲、溅射、毒/烧这类损耗、技能直伤……都挡；
 *   · **信息深度 1000**：常规的穿甲伤害（深度 0）比它浅，直接无效。
 *
 * 实现：
 *   · 正常伤害走 `ExpansionHooks.absorbDamage` 返回 `amount`（全吞掉）；
 *   · 损耗（`attrition`：中毒、灼烧、维护费、自损）**不走** absorbDamage（引擎的约束），
 *     所以额外在 `hooks.ts` 的 `onUnitDamaged` 里兜底：被扣了血就立刻补回去
 *     （hp 回到「这一下扣血前」的值）——等价于「任何掉血都免掉」。
 */
import type { GameState, Unit } from '../../types.ts';
import { SLENDER, SLENDER_IMMORTAL } from './data.ts';

/** 锁血的信息深度 */
export const SLENDER_LOCK_DEPTH = 1000;

/** absorbDamage 钩子：瘦长鬼影的伤害全吞（返回 amount）。 */
export function absorbSlenderDamage(c: { state: GameState; victim: Unit; amount: number; depth?: number }): number {
  const { state, victim, amount } = c;
  if (!state.unitTypes[victim.type]?.abilities?.includes(SLENDER_IMMORTAL)) return 0;
  if (victim.hp <= 0) return 0;
  return Math.max(0, Math.round(amount));
}

/**
 * 损耗兜底：`onUnitDamaged` 在 hp 已被扣之后调；这里把 hp 补回「没掉血」的状态。
 * 用 `custom['slender:hpGuard']` 记「上一次看到它时是多少血」——每回合开始会同步一次；
 * 被扣血时若发现比 guard 少，就补回 guard（锁血 = 永远不掉）。
 */
export const SLENDER_HP_GUARD_KEY = 'slender:hpGuard';

/** 记下它的「锁定血量」（每回合开始 / 出场时记一次；永远锁）。 */
export function rememberSlenderHp(u: Unit): void {
  /* 没有 state 可查能力——调用方（onTurnStart 循环）已按能力筛过才调它 */
  if (u.type !== SLENDER) return;
  const cur = (u.custom as Record<string, unknown> | undefined)?.[SLENDER_HP_GUARD_KEY];
  if (typeof cur !== 'number') {
    u.custom = { ...(u.custom ?? {}), [SLENDER_HP_GUARD_KEY]: u.hp };
  }
}

/** 损耗（毒/烧）扣血后调：补回锁定的血量。返回是否补了。 */
export function restoreSlenderHp(u: Unit): boolean {
  if (u.type !== SLENDER || u.hp <= 0) return false;
  const guard = (u.custom as Record<string, unknown> | undefined)?.[SLENDER_HP_GUARD_KEY];
  if (typeof guard !== 'number' || u.hp >= guard) return false;
  u.hp = guard;
  return true;
}
