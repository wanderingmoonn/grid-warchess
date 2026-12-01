import type { Expansion } from './expansions.ts';
import type { GameState, PlayerId } from './types.ts';

/**
 * 「哀兵必胜」的攻击加成比例。
 *
 * 10% 这个量级是挑过的：它够让劣势方在野战里换得更划算，但又小于
 * "差一个时代"的兵种差距（同代民兵 atk 10，下一时代的中坚大约 14~16，
 * 也就是 40%~60%）。所以它撮合对局，但翻不了盘——这正是这条规则该待的位置：
 * 给丢城的一方一口气，不给它一条捷径。
 *
 * 伤害是整数，10% 在低伤害上会被取整放大（10 → 11 是 10%，5 → 6 就是 20%），
 * 这是刻意的：小伤害的兵本来就该从这条规则里受益更多。
 */
export const LAST_STAND_BONUS = 0.1;

/**
 * 「哀兵必胜」的伤害修正，野战和攻城共用一份，免得两边取整规则走散。
 *
 * 靠 state.firstCityLost 而不是"当前城数"：城会被抢回来，抢回来那一刻
 * 当前城数就复原了，只有这条记录留得住"谁先丢的"。加成跟着人走、不跟着城走，
 * 所以抢回城之后它也不会消失。
 */
function lastStandDamage(state: GameState, owner: PlayerId, damage: number): number {
  return state.firstCityLost === owner ? Math.round(damage * (1 + LAST_STAND_BONUS)) : damage;
}

export const LAST_STAND: Expansion = {
  id: 'last-stand',
  name: '哀兵必胜',
  blurb: '先丢城的一方攻击更高。',
  summary: `先丢掉一座城的一方，全军攻击 +${Math.round(LAST_STAND_BONUS * 100)}%——野战、反击、攻城都算。城没了，气还在。`,
  adjustDisplayedAttack: (state, unit, attack) => {
    if (state.firstCityLost !== unit.owner) return undefined;
    return { value: lastStandDamage(state, unit.owner, attack), label: '哀兵必胜 +10%' };
  },
  unitDescription: (state, owner) => {
    if (!owner || state.firstCityLost !== owner) return undefined;
    return `哀兵必胜：本方丢过首城，全军伤害 ×${(1 + LAST_STAND_BONUS).toFixed(2)}（+${Math.round(
      LAST_STAND_BONUS * 100,
    )}%，野战、反击、攻城都算）`;
  },
  hooks: {
    modifyDamage: ({ state, attacker, damage }) => lastStandDamage(state, attacker.owner, damage),
    modifySiegeDamage: ({ state, attacker, damage }) => lastStandDamage(state, attacker.owner, damage),
  },
};
