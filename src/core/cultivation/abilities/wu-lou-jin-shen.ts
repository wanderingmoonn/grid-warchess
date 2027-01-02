/**
 * 无漏金身（3 级 · 金丹期获得）—— 2027-01-02 用户定。
 *
 * 规则（用户原话）：
 *   回合结束时，如果移动力没有消耗完，并且上回合没有被其他单位攻击过
 *   （只认单位造成的伤害，包括普通攻击和技能伤害，不认其他伤害），
 *   则恢复当前最大生命值的 `2*(n+1)%` 的生命值，n 为当前境界。
 *
 * 两件事怎么判：
 *   · 「移动力没有消耗完」：`movePower(s, self) > 0`——它已经把 `moveSpent` 扣掉了，
 *     剩 >= 1 才算没消耗完（0 = 这回合的移动力走光了）；
 *   · 「上回合被其他单位攻击过」：`onDamaged` 里记下「这一拍是被带 `source` 的伤害打到的」，
 *     记在这个单位的 `custom` 上，并带上当时的 `s.turn`；回合结束时只认「本回合」
 *     （同一行动序号）记的——别人的回合挨打，到自己的回合结束时 turn 已经变了，
 *     旧标记不算数。
 *
 * 钩子：
 *   · `onDamaged`：只要 `c.source` 存在（单位造成的伤害，含普通攻击和技能），
 *     就记 `custom['cultivation:attackedTurn'] = s.turn`；
 *   · `onTurnEnd`：检查「没被单位攻击」（attackedTurn !== s.turn）&& `movePower > 0`，
 *     回 `Math.round(maxHp * 2*(rank+1)%)` 的血（不超上限）。
 */

import type { AbilityDef } from '../../abilities.ts';
import { type TurnEndCtx } from '../../ability-hooks.ts';
import type { GameState, Unit } from '../../types.ts';
import { getRank } from '../progression.ts';

export const WU_LOU_JIN_SHEN_ID = 'wu-lou-jin-shen';
export const WU_LOU_JIN_SHEN_NAME = '无漏金身';
export const WU_LOU_JIN_SHEN_MIN_RANK = 3;

/** 记在单位 `custom` 上的键：哪一「自己的第几手」（seatTurn）被单位攻击过 */
export const WU_LOU_ATTACKED_TURN_KEY = 'cultivation:attackedSeatTurn';

/** 这一拍被「单位造成的伤害」打过（记在**受击者自己阵营的第几手**上） */
export function markAttackedByUnit(u: Unit, seatTurn: number): void {
  u.custom = { ...(u.custom ?? {}), [WU_LOU_ATTACKED_TURN_KEY]: seatTurn };
}

/** 按境界算这一回合能回多少血：当前最大生命 × 2*(n+1)% */
export function wuLouHealAmount(maxHp: number, rank: number): number {
  const pct = 2 * (Math.max(0, rank) + 1);
  return Math.max(1, Math.round((maxHp * pct) / 100));
}

export const WU_LOU_JIN_SHEN: AbilityDef = {
  id: WU_LOU_JIN_SHEN_ID,
  name: WU_LOU_JIN_SHEN_NAME,
  summary:
    '回合结束时，若移动力没有消耗完、且这一回合没有被其他单位攻击（普通攻击或技能造成的伤害；其他伤害不算），' +
    '恢复最大生命值的 2*(境界+1)% 生命。',
  group: 'defense',
  hooks: {
    /* 只要这一下是「单位造成的伤害」（带 source），就记一笔——回合结束时用来判断。
     * 记的是**受击者自己阵营的第几手**（seatTurn）：人家在你回合里打你，这个数不变；
     * 轮到你自己回合开始时 seatTurn 才 +1，于是「上一手被攻击过」就对上号了。 */
    onDamaged: (c) => {
      if (!c.source) return;
      const st = c.state.seatTurn?.[c.self.owner] ?? 0;
      markAttackedByUnit(c.self, st);
    },
    onTurnEnd: [
      {
        stage: 300,
        apply: (c: TurnEndCtx) => {
          const u = c.self;
          if (u.hp <= 0) return;
          // 上一手被单位打过 → 不回（seatTurn 在受击时是上一手；今天这一手又 +1 了）
          const attackedTurn = (u.custom as Record<string, unknown> | undefined)?.[WU_LOU_ATTACKED_TURN_KEY];
          const curSeatTurn = c.state.seatTurn?.[u.owner] ?? 0;
          if (typeof attackedTurn === 'number' && attackedTurn >= curSeatTurn - 1) return;
          // 移动力没有消耗完（> 0）才回
          if (c.api.movePower(c.state, u) <= 0) return;
          const maxHp = c.api.maxHpOf(c.state, u);
          if (u.hp >= maxHp) return;
          const heal = wuLouHealAmount(maxHp, getRank(u));
          u.hp = Math.min(maxHp, u.hp + heal);
        },
      },
    ],
  },
};

/** 让某个单位的「本回合被攻击过」标记清掉（换回合时用；目前靠 turn 比较即可） */
export function clearWuLouAttacked(u: Unit): void {
  const cur = u.custom as Record<string, unknown> | undefined;
  if (!cur || !(WU_LOU_ATTACKED_TURN_KEY in cur)) return;
  const rest = { ...cur };
  delete rest[WU_LOU_ATTACKED_TURN_KEY];
  u.custom = rest;
}

/** 给外部用的纯查询：这个单位此刻是否满足回血条件（面板/AI 可读） */
export function canWuLouHeal(s: GameState, u: Unit, movePowerOf: (s: GameState, u: Unit) => number): boolean {
  if (u.hp <= 0) return false;
  const attackedTurn = (u.custom as Record<string, unknown> | undefined)?.[WU_LOU_ATTACKED_TURN_KEY];
  if (typeof attackedTurn === 'number' && attackedTurn >= (s.seatTurn?.[u.owner] ?? 0) - 1) return false;
  return movePowerOf(s, u) > 0;
}
