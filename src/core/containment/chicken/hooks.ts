/**
 * 鸡人（否决，人类）· 钩子汇总（2026-12-19）。
 *
 *   · onTurnStart → `settleChickenEggs`：产卵 / 孵化 / 卵回血（每个自己方回合开始计）；
 *   · onUnitKilled → `leaveEggOnDeath`：鸡人死亡立刻原地产一枚卵（亡语·留卵）；
 *   · onUnitDamaged → `recordAggro`：鸡人**被谁打了**（不管掉没掉血）→ 记进
 *     `custom['chicken:aggro']`，单兵 AI 下一手就追出去打。
 */
import type { ExpansionHooks } from '../../expansions.ts';
import { CHICKEN } from './data.ts';
import { settleChickenEggs, leaveEggOnDeath } from './eggs.ts';
import { recordAggro } from './ai.ts';

export const CHICKEN_HOOKS: ExpansionHooks = {
  onTurnStart: (c) => settleChickenEggs(c),
  onUnitKilled: (c) => {
    if (c.victim.type !== CHICKEN) return;
    leaveEggOnDeath({ state: c.state, victim: c.victim, api: c.api });
  },
  /*
   * 被打就记账：`onUnitDamaged` 只要不是内生损耗就会调（哪怕这一下被护甲减到 0 点血；
   * 中毒/自损这种 attrition 不会进来，所以「被攻击」才触发，自己掉血不算）。
   * 攻击者死了 / 不在这张图上了，AI 那边会自己清账。
   */
  onUnitDamaged: (c) => {
    if (c.unit.type !== CHICKEN) return;
    if (!c.source || c.source.id === c.unit.id) return;
    recordAggro(c.unit, c.source);
  },
};
