/**
 * 增殖蜡像 · 「锁血」（S2，2026-12-17）：全场同类（增殖蜡像）只剩 1 只时，
 * 这只蜡像**挨打血量不变化**（伤害被吞掉、hp 原样），不是锁在 1 血。
 *
 * 口径（作者 2026-12-17 10:58 / 11:02 定）：
 *   · **全场同类**算：全图活着（`hp > 0`）的 `wax-effigy` 数量 == 1 → 那只是无敌；
 *   · 动态：一旦出现第 2 只（增殖/同化）→ 锁血立刻失效，能被打掉血；再回到只剩 1 只 → 再锁；
 *   · 「无敌」= 血量不变化：就在 `ExpansionHooks.absorbDamage` 里把 **全部** 伤害吃掉
 *     （返回 amount）；`hurtUnit` 里 `toHp` 归零 → `debitHealth` 扣 0 → hp 不动。
 *
 * 损耗（`attrition`：中毒、维护费、自损）**不走** `absorbDamage`（引擎的约束），
 * 所以毒/烧这类照常掉血——锁血只挡"挨打"。
 */
import type { GameState, Unit } from '../../types.ts';
import { WAX } from './data.ts';

/** 增殖蜡像「锁血」的信息深度（2026-12-22 用户定：100）——比法棍 101 浅，所以法棍能压过它。 */
export const WAX_LOCK_DEPTH = 100;

/** 全场还活着的增殖蜡像数量（不分主人）。 */
export function aliveWaxCount(state: GameState): number {
  let count = 0;
  for (const u of state.units) {
    if (u.type === WAX && u.hp > 0) count += 1;
  }
  return count;
}

/**
 * S2 锁血钩子（`CONTAINMENT.hooks.absorbDamage`）：
 * 目标是一只蜡像、且全场同类只剩 1 只 → 把伤害全吃掉（返回 amount）。
 */
export function absorbSoleWaxDamage(c: { state: GameState; victim: Unit; amount: number; depth?: number }): number {
  const { state, victim, amount } = c;
  if (victim.type !== WAX) return 0;
  if (victim.hp <= 0) return 0;
  if (aliveWaxCount(state) !== 1) return 0;
  return Math.max(0, Math.round(amount)); // 全吞 → 血量不变
}
