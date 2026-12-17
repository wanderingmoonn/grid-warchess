/**
 * 不灭孽蜥的能力定义（L0，2026-12-17）。
 */
import type { AbilityDef } from '../../abilities.ts';
import { STRIKE_STAGE } from '../../ability-hooks.ts';
import { LIZARD_ADAPT, LIZARD } from './data.ts';
import { adaptOf, ADAPT_KEY } from './adapt.ts';

export const LIZARD_ABILITIES: AbilityDef[] = [
  {
    id: LIZARD_ADAPT,
    name: '无限适应',
    summary: '死亡后血量翻倍原地复活；被打/打不中会逐条永久成长（护甲/攻击/移动/射程/视野/攻击次数/溅射半径/对某兵种伤害抗性），成长无上限。',
    group: 'defense',
    hooks: {
      // 第 3 条：单次攻击 0 伤害 → 攻击翻倍；第 7 条：单次没杀死 → 下回合攻击次数 +1
      onStrike: [
        {
          stage: STRIKE_STAGE.afterDamage,
          apply: (c) => {
            if (!c.self || c.self.type !== LIZARD) return;
            if (c.damage <= 0) {
              const a = adaptOf(c.self);
              a.atkMul *= 2;
              c.self.custom = { ...(c.self.custom ?? {}), [ADAPT_KEY]: a };
            } else if (c.target && c.target.hp > 0) {
              const a = adaptOf(c.self);
              a.attacksPlus += 1;
              c.self.custom = { ...(c.self.custom ?? {}), [ADAPT_KEY]: a };
            }
          },
        },
      ],
    },
  },
];
