/**
 * 增殖蜡像 · 「锁血」（S2，2026-12-17）：全场同类（增殖蜡像）只剩 1 只时，
 * 这只蜡像**挨打血量不变化**（伤害被吞掉、hp 原样），不是锁在 1 血。
 *
 * 口径（作者口径）：
 *   · **全场同类**算：全图活着（`hp > 0`）的 `wax-effigy` 数量 == 1 → 那只是无敌；
 *   · 动态：一旦出现第 2 只（增殖/同化）→ 锁血立刻失效，能被打掉血；再回到只剩 1 只 → 再锁；
 *   · 「无敌」= 血量不变化：就在 `ExpansionHooks.absorbDamage` 里把 **全部** 伤害吃掉
 *     （返回 amount）；`hurtUnit` 里 `toHp` 归零 → `debitHealth` 扣 0 → hp 不动。
 *
 * 损耗（`attrition`：中毒、维护费、自损）**不走** `absorbDamage`（引擎的约束），
 * 所以毒/烧这类在 `onUnitDamaged` 里补回来（`restoreSoleWaxHp`，2026-12-27 改彻底锁血）。
 */
import type { GameState, Unit } from '../../types.ts';
import { WAX, WAX_WARD } from './data.ts';

/** 增殖蜡像「锁血」的信息深度——比法棍 101 浅，所以法棍能压过它。 */
export const WAX_LOCK_DEPTH = 100;

/** 全场还活着的增殖蜡像数量（不分主人）——带「锁血」（`wax-ward`）能力的才算。 */
export function aliveWaxCount(state: GameState): number {
  let count = 0;
  for (const u of state.units) {
    if (u.hp > 0 && state.unitTypes[u.type]?.abilities?.includes(WAX_WARD)) count += 1;
  }
  return count;
}

/**
 * S2 锁血钩子（`CONTAINMENT.hooks.absorbDamage`）：
 * 目标是一只蜡像、且全场同类只剩 1 只 → 把伤害全吃掉（返回 amount）。
 */
export function absorbSoleWaxDamage(c: { state: GameState; victim: Unit; amount: number; depth?: number }): number {
  const { state, victim, amount } = c;
  if (!state.unitTypes[victim.type]?.abilities?.includes(WAX_WARD)) return 0;
  if (victim.hp <= 0) return 0;
  if (aliveWaxCount(state) !== 1) return 0;
  return Math.max(0, Math.round(amount)); // 全吞 → 血量不变
}

/**
 * 「彻底锁血」的损耗兜底（2026-12-27 用户定：锁血应当是完全彻底的，毒 / 烧这类
 * 不走 `absorbDamage` 的掉血也要挡住）。
 *
 * 做法照瘦长鬼影「不死之身」（`slender/immortal.ts`）：
 *   · 血掉了就补回「锁定血量」`custom['wax:lockHp']`（每只蜡像自己的满血）；
 *   · 记在 `custom` 上（存档走 custom，不用新字段）；
 *   · 只有「全场只剩 1 只、且还活着」这一只才补（和 `absorbSoleWaxDamage` 同一条件）。
 */
export const WAX_LOCK_HP_KEY = 'wax:lockHp';

/** 记下这只蜡像的锁定血量（出场 / 自己回合开始调，只写一次）。 */
export function rememberWaxHp(u: Unit): void {
  /* 没有 state 可查能力——调用方（onUnitSpawned / onTurnStart）已经按能力筛过才调它 */
  if (u.type !== WAX || u.hp <= 0) return;
  const cur = (u.custom as Record<string, unknown> | undefined)?.[WAX_LOCK_HP_KEY];
  if (typeof cur === 'number' && cur > 0) return;
  u.custom = { ...(u.custom ?? {}), [WAX_LOCK_HP_KEY]: u.hp };
}

/**
 * 损耗（毒 / 烧 / 自损）扣血后调（`CONTAINMENT.hooks.onUnitDamaged`）：把血补回锁定值。
 * 返回是否补了。只在「全场同类只剩 1 只」时补（锁血此刻生效）——多只时不锁。
 */
export function restoreSoleWaxHp(s: GameState, u: Unit): boolean {
  if (!s.unitTypes[u.type]?.abilities?.includes(WAX_WARD) || u.hp <= 0) return false;
  if (aliveWaxCount(s) !== 1) return false;
  const guard = (u.custom as Record<string, unknown> | undefined)?.[WAX_LOCK_HP_KEY];
  if (typeof guard !== 'number' || u.hp >= guard) return false;
  u.hp = guard;
  return true;
}
