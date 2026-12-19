/**
 * 鸡人（否决，人类）与卵的能力定义（2026-12-19）。
 *
 *   · 「产卵」（chicken-lay）：每 3 个自己方回合，在相邻空格产一枚卵——不挂能力钩子，走
 *     `chicken/eggs.ts` 的 `settleChickenEggs`（`CONTAINMENT.hooks.onTurnStart`）；
 *   · 「孵化」（chicken-hatch）：卵每 3 个自己方回合孵出一只鸡人——同上；
 *   · 「亡语·留卵」（chicken-leave-egg）：鸡人死亡立刻原地产一枚卵——`hooks.ts` 的 `onUnitKilled`；
 *   · 「卵壳」（chicken-egg-shell）：卵的**免疫负面**——挂在卵的能力钩子 `diffStatusEffect` 上，
 *     一律否决负面状态；
 *   · 「卵壳回血」（chicken-egg-regen）：卵与**否决，人类本体**每自己方回合各回 10 血（2026-12-19 晚：本体也加）——走 `eggs.ts` 的 `settleChickenEggs`；
 *   · 「警戒」（chicken-guard）与「离巢扩散」（chicken-spread）只登记名字和说明，逻辑在 AI `ai.ts`。
 *
 * 为什么免疫负面挂在能力钩子上而不是扩展钩子：核心的 `statusApplyGate` 会遍历**目标身上**
 * 挂着 `diffStatusEffect` 钩子的能力（雕像的状态抗性也是这么挂的）。
 */
import type { AbilityDef } from '../../abilities.ts';
import { isDebuffStatus } from '../../statuses.ts';
import {
  CHICKEN_LAY,
  CHICKEN_HATCH,
  CHICKEN_LEAVE_EGG,
  CHICKEN_EGG_SHELL,
  CHICKEN_EGG_REGEN,
  CHICKEN_GUARD,
  CHICKEN_SPREAD,
  CHICKEN_EGG,
} from './data.ts';

/** 卵的「免疫负面」：直接否决（作者 2026-12-19：卵免疫负面状态）。不在信息深度表里。 */
export const EGG_SHELL_ABILITY: AbilityDef = {
  id: CHICKEN_EGG_SHELL,
  name: '卵壳',
  summary: '卵免疫一切负面状态。',
  group: 'defense',
  hooks: {
    diffStatusEffect: (c) => {
      if (c.target.type !== CHICKEN_EGG) return undefined;
      if (!isDebuffStatus(c.status)) return undefined;
      return true; // 否决
    },
  },
};

export const CHICKEN_ABILITIES: AbilityDef[] = [
  {
    id: CHICKEN_LAY,
    name: '产卵',
    summary: '每 3 个自己方回合，在相邻的一个空格产下一枚卵（新卵从 0 开始计）。',
    group: 'support',
  },
  {
    id: CHICKEN_HATCH,
    name: '孵化',
    summary: '每 3 个自己方回合，卵孵化成一只满血的否决，人类（新生的从 0 开始计）。',
    group: 'support',
  },
  {
    id: CHICKEN_LEAVE_EGG,
    name: '亡语·留卵',
    summary: '否决，人类死亡时，立刻原地留下一枚卵。',
    group: 'defense',
  },
  EGG_SHELL_ABILITY,
  {
    id: CHICKEN_EGG_REGEN,
    name: '卵壳回血',
    summary: '卵和否决，人类在每个自己方回合开始时回复 10 点生命。',
    group: 'defense',
  },
  {
    id: CHICKEN_GUARD,
    name: '警戒',
    summary: '敌人进入卵 3 格内或进入自己 3 格内时，否决，人类会去追打它；被攻击时也会追出去打。',
    group: 'attack',
  },
  {
    id: CHICKEN_SPREAD,
    name: '离巢扩散',
    summary: '卵 2 格内的否决，人类达到 3 只时，多出来的会远离卵，去别处的空地。',
    group: 'move',
  },
];
