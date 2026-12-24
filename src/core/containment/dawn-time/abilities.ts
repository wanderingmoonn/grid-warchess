/**
 * 破晓之时 · 能力定义。
 *
 *   · `DAWN_TIME_ABILITY`（`dawn-time-strike`，信息深度 99）：造成 50% 最大生命伤害时
 *     的 `sourceAbility`——**载体**，让伤害在信息深度裁决里有"来源"可与别的能力比大小
 *     （动力装甲 5000 → 拒；生物力场 37 → 比 99 浅，会被压过；蜡像锁血 200 / 瘦长 1000
 *     → 挡得住）。本身不挂钩子（挂 `terrainHooks` 之类都不需要）。
 *   · `DAWN_BORN_ABILITY`（`dawn-born`「破晓造物」）：凝胶团块自带——**免疫** `dawn-time-strike`。
 *     实现走 `DAWN_TIME_RULE.hooks.rejectEffect`：目标是带「破晓造物」的单位 且
 *     `sourceAbility === dawn-time-strike` → 这一次伤害无效化。
 */
import type { AbilityDef } from '../../abilities.ts';
import { DAWN_BORN_ABILITY, DAWN_BORN_DEPTH, DAWN_TIME_ABILITY, DAWN_TIME_DEPTH } from './data.ts';

export const DAWN_TIME_ABILITY_DEF: AbilityDef = {
  id: DAWN_TIME_ABILITY,
  name: '破晓之时',
  summary:
    '每个阵营自己的回合开始时，脚下不和城市（非废墟）或建筑重合的单位受到最大生命 50% 的无视护甲伤害；' +
    '因此死亡的单位原地变成「凝胶团块」。',
  group: 'attack',
  infoDepth: DAWN_TIME_DEPTH,
};

export const DAWN_BORN_ABILITY_DEF: AbilityDef = {
  id: DAWN_BORN_ABILITY,
  name: '破晓造物',
  summary: '免疫「破晓之时」造成的伤害。',
  group: 'defense',
  infoDepth: DAWN_BORN_DEPTH,
};
