/**
 * 「甜味空气糖」的能力定义（2026-12-22 R4 / C 步）。
 *
 * 「生物力场」`air-candy-biofield`（信息深度 37）：
 *   · 数值类：射程 / 视野 / 移动力 / 攻击次数 / 护甲各自**翻倍**；
 *     这些由 `hooks.ts` 里的扩展级钩子（modifyRange / modifyVision / modifyMove /
 *     modifyAttacks / modifyArmor）实现——钩子只对「身上有这条能力且本回合有效」的单位生效；
 *   · 减伤：「受到伤害时减少 10 点」——走新的「即将掉血前」时机
 *     （`ExpansionHooks.onBeforeLoseHp` / `onBeforeLoseHpDepth`），深度 37；
 *   · 附带技能「踏空」（`sky-step.ts` 的 `AIR_CANDY_SKY_STEP_SKILL`）——挂在能力 `skills` 上，
 *     `skillsOfUnit` 会并进单位的技能表。
 */
import type { AbilityDef } from '../../abilities.ts';
import { CANDY_FIELD_ABILITY, CANDY_FIELD_DEPTH, CANDY_UPKEEP_GOLD, CANDY_DAMAGE_CUT } from './data.ts';
import { AIR_CANDY_SKY_STEP_SKILL } from './sky-step.ts';
import { useAirCandy, airCandyUseProblem } from './effect.ts';

export const CANDY_FIELD_ABILITY_DEF: AbilityDef = {
  id: CANDY_FIELD_ABILITY,
  name: '生物力场',
  summary:
    `射程、视野、移动力、攻击次数、护甲各翻一倍；受到的每次伤害减少 ${CANDY_DAMAGE_CUT} 点；` +
    `附带技能「踏空」。每回合开始从所属金库扣 ${CANDY_UPKEEP_GOLD} 金币，扣不起的这个回合能力失效。`,
  group: 'support',
  infoDepth: CANDY_FIELD_DEPTH,
  skills: [AIR_CANDY_SKY_STEP_SKILL],
  hooks: {
    /* 2026-12-23「物品能力化」：吃糖的效果搬到能力上（`ItemDef.onUse` 函数不再写） */
    onUse: (c) => useAirCandy(c.state, c.unit, c.inst),
    canUse: (c) => airCandyUseProblem(c.state, c.unit),
  },
};
