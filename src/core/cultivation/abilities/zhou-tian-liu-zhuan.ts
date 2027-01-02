/**
 * 周天流转（5 级 · 化神期前一级「化神/返虚」——按境界 5 级解锁）—— 2027-01-02 用户定。
 *
 * 规则（用户原话）：「每消耗 10 点灵力获得 1 点修为」。
 *
 * 实现：
 *   · 所有「消耗灵力」都要经过 `spendMana`（法术走 `paySpellCost` → `spendMana`；
 *     吐纳术直接 `spendMana`）。这里是唯一的扣灵力出口。
 *   · 每次真的扣了 `cost` 灵力、且这个修士身上有「周天流转」能力 → 按 `cost / 10` 给修为
 *     （向下取整）；不足 10 点的零头攒在 `custom['cultivation:zhouTianAcc']` 里，
 *     够 10 就折 1 点修为——和"每消耗 10 点灵力得 1 点修为"逐点记账一致。
 *   · 能力判断走 `ability-grant-hook.ts` 的 `unitHasAbility`（天赋 + 后天）。
 */

import type { AbilityDef } from '../../abilities.ts';
import type { GameState, Unit } from '../../types.ts';
import { getExp, addExp } from '../progression.ts';

export const ZHOU_TIAN_LIU_ZHUAN_ID = 'zhou-tian-liu-zhuan';
export const ZHOU_TIAN_LIU_ZHUAN_NAME = '周天流转';
export const ZHOU_TIAN_LIU_ZHUAN_MIN_RANK = 5;
/** 每消耗多少灵力得 1 点修为 */
export const ZHOU_TIAN_MANA_PER_EXP = 10;
const ACC_KEY = 'cultivation:zhouTianAcc';

export const ZHOU_TIAN_LIU_ZHUAN: AbilityDef = {
  id: ZHOU_TIAN_LIU_ZHUAN_ID,
  name: ZHOU_TIAN_LIU_ZHUAN_NAME,
  summary: `每消耗 ${ZHOU_TIAN_MANA_PER_EXP} 点灵力获得 1 点修为。`,
  group: 'support',
  // 不带钩子是有意的：它挂在「扣灵力」这个出口上（spell-kernel / spirit-breath），
  // 由 `grantZhouTianOnManaSpent` 统一结算；能力钩子里没有"扣灵力"这个时机。
};

/**
 * 扣灵力之后结算「周天流转」：把这次消耗的灵力攒进零头，每满 10 点给 1 点修为。
 * 返回这次获得了几点修为（0 = 没给）。
 *
 * `spent` 是这一次消耗的灵力量（正数）。
 */
export function grantZhouTianExp(s: GameState, u: Unit, spent: number): number {
  if (spent <= 0) return 0;
  const cur = Number((u.custom as Record<string, unknown> | undefined)?.[ACC_KEY] ?? 0);
  const next = (Number.isFinite(cur) ? cur : 0) + Math.floor(spent);
  const gain = Math.floor(next / ZHOU_TIAN_MANA_PER_EXP);
  const rest = next % ZHOU_TIAN_MANA_PER_EXP;
  if (gain <= 0) {
    u.custom = { ...(u.custom ?? {}), [ACC_KEY]: rest };
    return 0;
  }
  u.custom = { ...(u.custom ?? {}), [ACC_KEY]: rest };
  addExp(u, s, gain);
  return gain;
}

/** 读这个修士攒下的灵力零头（诊断/测试用） */
export function zhouTianAccOf(u: Unit): number {
  const v = Number((u.custom as Record<string, unknown> | undefined)?.[ACC_KEY] ?? 0);
  return Number.isFinite(v) ? v : 0;
}

/** 单位的修为（测试/面板只读用） */
export function zhouTianExpOf(u: Unit): number {
  return getExp(u);
}
