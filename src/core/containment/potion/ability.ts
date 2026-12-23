/**
 * 第 12 只收容物「万能药瓶」的能力定义（2026-12-22 R4 / C 步）。
 *
 * 药瓶的「清负面」有**信息深度 10000**（用户 2026-12-22 定）：
 * 它要移除一条负面状态时，走「在状态移除前」裁决（`statuses.ts` 的
 * `purgeDebuffsWith` → `rules.ts` 的 `statusRemoveGateInner`）：
 *   · 移除方（这条能力）的深度 10000 对**状态自己**的深度（`StatusDef.traits['containment:infoDepth']`）；
 *   · 药瓶更深 → 放行（清掉）；状态更深 → 否决（留着）；
 *   · 平手 → 不表态（照常清）。
 *
 * 能力本身不挂兵种（`mount` 不写 = 单位向，但没有任何兵种/物品挂它）；
 * 它只是「药瓶那条能力」的**数据载体**——`usePotion` 把它的 id 传给 `purgeDebuffsWith`，
 * 裁决按 `abilityInfoDepth(id)` 读出 10000。
 */
import type { AbilityDef } from '../../abilities.ts';
import { POTION_CLEANSE_ABILITY, POTION_CLEANSE_DEPTH } from './data.ts';
import { usePotion, potionUseProblem } from './effect.ts';

export const POTION_CLEANSE_ABILITY_DEF: AbilityDef = {
  id: POTION_CLEANSE_ABILITY,
  name: '万能药瓶 · 清负面',
  summary: '万能药瓶使用时的「清除负面状态」：信息深度 10000。',
  group: 'support',
  infoDepth: POTION_CLEANSE_DEPTH,
  hooks: {
    /* 2026-12-23「物品能力化」：药瓶的使用效果搬到能力上（`ItemDef.onUse` 函数不再写） */
    onUse: (c) => usePotion(c.state, c.unit, c.inst),
    canUse: (c) => potionUseProblem(c.state, c.unit),
  },
};
