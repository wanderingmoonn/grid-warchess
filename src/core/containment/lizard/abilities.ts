/**
 * 不灭孽蜥的能力定义（2026-12-17）。
 */
import type { AbilityDef } from '../../abilities.ts';
import { STRIKE_STAGE } from '../../ability-hooks.ts';
import { isDebuffStatus } from '../../statuses.ts';
import { LIZARD_ADAPT } from './data.ts';
import { adaptOf, ADAPT_KEY, onOwnAttackNoKill } from './adapt.ts';
import {
  LIZARD_COUNTER_DEBUFF,
  LIZARD_COUNTER_DISPLACE,
  LIZARD_COUNTER_MIND,
  grantCounter,
  bumpCounter,
  counterDepthOf,
} from './counter.ts';

export const LIZARD_ABILITIES: AbilityDef[] = [
  {
    id: LIZARD_ADAPT,
    name: '无限适应',
    summary: '死亡后血量翻倍原地复活；被打/一次攻击造成的伤害不超过对方护甲时会逐条永久成长（护甲/攻击/移动/射程/视野/攻击次数/溅射半径/对某兵种伤害抗性），成长无上限；每回合开始时，若射程大于视野，视野提升到比射程大 1。',
    group: 'defense',
    /* 信息深度 10000（2026-12-19 用户）：它的对策能力深度最多长到 10000 */
    infoDepth: 10000,
    hooks: {
      /*
       * 第 3 条（作者口径）：「**单次攻击造成的敌人血量损失 ≤ 敌人的护甲**
       *   → 攻击力翻倍」。
       *   · 以前的写法是 `damage <= 0`（0 伤害）才翻倍——太窄：护甲 10 打掉 8 血不翻倍。
       *   · 现在拿「这一刀真打出的伤害 `c.damage`」对比「目标当前护甲」：
       *     `c.damage <= armorOf(target)` → `atkMul *= 2`（立刻生效，后面的刀按新攻击算，
       *     同一回合能连续翻——这是设计：打不动就越来越能打动）。
       *   · 护甲取 `api.effectiveStats(state, target).armor`（和战斗结算同源，含地形/光环/
       *     扩展改甲）；拿不到（城市、异常）就当 0，退化成老口径「不破防才翻倍」。
       *   · 砸城（doSiege）不跑 onStrike，改走 `onSiegeStrike`（2027-01-02）：打掉的血 ≤ 城甲
       *     同样攻翻倍（`hooks.ts`），口径与打兵一致。
       *   · `damage` 是 `hurtUnit` 之后的**净伤害**（已扣护甲），所以"打掉的血"就是它。
       * 第 7 条：单次没杀死单位 → **下回合**攻击次数 +1（记账，下一回合开始转正，
       *   见 `onOwnAttackNoKill` / `flushNextTurnAttacks`）。
       */
      onStrike: [
        {
          stage: STRIKE_STAGE.afterDamage,
          apply: (c) => {
            if (!c.self || !c.state.unitTypes[c.self.type]?.abilities?.includes(LIZARD_ADAPT)) return;
            let armor = 0;
            try {
              armor = c.api.effectiveStats(c.state, c.target).armor ?? 0;
            } catch { armor = 0; }
            /* 第 3 条与第 7 条不互斥（2026-12-19 用户）：满足条件就各自生效。 */
            if (c.damage <= armor) {
              const a = adaptOf(c.self);
              a.atkMul *= 2;
              c.self.custom = { ...(c.self.custom ?? {}), [ADAPT_KEY]: a };
            }
            if (c.target && c.target.hp > 0) {
              onOwnAttackNoKill(c.state, c.self, c.target.hp, c.state?.seatTurn?.[c.self.owner] ?? 0);
            }
          },
        },
      ],
      /*
       * 对策（2026-12-19 用户）：负面状态真的贴上了（= 这条对策没挡住 / 还没长出来）→
       * 没长出来就长出「负面状态抗性」（深度 1），长出来了就深度翻倍（封顶 10000）。
       */
      onStatusApplied: (c) => {
        if (!c.state.unitTypes[c.target.type]?.abilities?.includes(LIZARD_ADAPT)) return;
        if (!isDebuffStatus(c.status)) return;
        if (counterDepthOf(c.target, LIZARD_COUNTER_DEBUFF) > 0) bumpCounter(c.target, LIZARD_COUNTER_DEBUFF);
        else grantCounter(c.target, LIZARD_COUNTER_DEBUFF);
      },
      /* 强制位移真的发生了 → 没长出来就长出「空间抗性」，长出来了就翻倍 */
      onDisplaced: (c) => {
        if (!c.state.unitTypes[c.target.type]?.abilities?.includes(LIZARD_ADAPT)) return;
        if (counterDepthOf(c.target, LIZARD_COUNTER_DISPLACE) > 0) bumpCounter(c.target, LIZARD_COUNTER_DISPLACE);
        else grantCounter(c.target, LIZARD_COUNTER_DISPLACE);
      },
      /* 心智扭曲真的生效了（恐惧吓跑 / 勾魂拉走 / 记忆修改改阵营）→ 没长出来就长出「心灵坚壁」，长出来了就翻倍 */
      onMindApplied: (c) => {
        if (!c.state.unitTypes[c.target.type]?.abilities?.includes(LIZARD_ADAPT)) return;
        if (counterDepthOf(c.target, LIZARD_COUNTER_MIND) > 0) bumpCounter(c.target, LIZARD_COUNTER_MIND);
        else grantCounter(c.target, LIZARD_COUNTER_MIND);
      },
    },
  },
];
export { LIZARD_COUNTER_ABILITIES, LIZARD_COUNTER_DEBUFF, LIZARD_COUNTER_DISPLACE, LIZARD_COUNTER_MIND } from './counter.ts';

