/**
 * 不灭孽蜥的能力定义（L0，2026-12-17）。
 */
import type { AbilityDef } from '../../abilities.ts';
import { STRIKE_STAGE } from '../../ability-hooks.ts';
import { LIZARD_ADAPT, LIZARD } from './data.ts';
import { adaptOf, ADAPT_KEY, onOwnAttackNoKill } from './adapt.ts';

export const LIZARD_ABILITIES: AbilityDef[] = [
  {
    id: LIZARD_ADAPT,
    name: '无限适应',
    summary: '死亡后血量翻倍原地复活；被打/打不中会逐条永久成长（护甲/攻击/移动/射程/视野/攻击次数/溅射半径/对某兵种伤害抗性），成长无上限。',
    group: 'defense',
    hooks: {
      /*
       * 第 3 条：单次攻击 0 伤害 → 攻击翻倍（立刻生效）。
       * 第 7 条：单次没杀死单位 → **下回合**攻击次数 +1（作者 2026-12-17 再确认）。
       *   ⚠️ 以前这里写的是 `a.attacksPlus += 1`，当场就加——同一回合连砍时
       *   次数一边砍一边翻，越砍越多（作者："成长速度太快，一直加到能杀死"）。
       *   现在改成记进待生效账（`onOwnAttackNoKill`），下一回合开始才转入
       *   `attacksPlus`（见 `flushNextTurnAttacks`，由 `onTurnStart` 调）。
       *   `target` 是**被结算时的引用**，`hurtUnit` 之后 `hp` 已经扣过了；
       *   没打中（目标不存在）不算「没杀死」。
       */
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
              onOwnAttackNoKill(c.self, c.target.hp, c.state?.turn ?? 0);
            }
          },
        },
      ],
    },
  },
];
