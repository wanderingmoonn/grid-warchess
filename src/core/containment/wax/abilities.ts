/**
 * 增殖蜡像的三个能力定义（S0：先登记能力 + 说明，行为后续步骤接上）。
 *
 *   · 「增殖」（wax-proliferate）：每 3 个自己方回合，在相邻格复制一只自己；
 *   · 「同化」（wax-assimilate）：被造成伤害（破防 = 实际扣血）的非建筑单位立刻变为新的蜡像；
 *   · 「熔甲」（wax-melt-armor）：被攻击到的单位不论是否破防都获得 1 层「蜡化」（护甲减半，叠层重置时长）。
 *
 * 能力本身不挂钩子——效果在 `onTurnStart` / 伤害钩子 / 状态（蜡化）里，和雕像的
 * 「凝视」「粉末雨」同一个做法（引擎按 id 认）。
 */
import type { AbilityDef } from '../../abilities.ts';
import { STRIKE_STAGE } from '../../ability-hooks.ts';
import { WAX_PROLIFERATE, WAX_ASSIMILATE, WAX_MELT_ARMOR } from './data.ts';
import { meltArmorOnStrike } from './waxing.ts';

/** 增殖蜡像的能力定义 */
export const WAX_ABILITIES: AbilityDef[] = [
  {
    id: WAX_PROLIFERATE,
    name: '增殖',
    summary: '每 3 个自己方回合，在相邻的一个空格复制一只满血的增殖蜡像（新蜡像从 0 开始计）。',
    group: 'support',
  },
  {
    id: WAX_ASSIMILATE,
    name: '同化',
    summary: '被造成伤害并破防（实际扣了血）的非建筑单位，立刻变成一只新的增殖蜡像。',
    group: 'attack',
  },
  {
    id: WAX_MELT_ARMOR,
    name: '熔甲',
    summary: '被攻击到的单位不论是否破防都获得 1 层「蜡化」：护甲减半，持续 3 回合；再次命中叠层并重置时长（多层叠乘：护甲 × 0.5^n）。',
    group: 'attack',
    hooks: {
      onStrike: [
        {
          stage: STRIKE_STAGE.afterDamage,
          apply: (c) => meltArmorOnStrike(c),
        },
      ],
    },
  },
];
