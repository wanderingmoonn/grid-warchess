/**
 * 破晓之时 · 能力定义。
 *
 * 四条能力：
 *   · `DAWN_TIME_ABILITY`（「破晓之光」，id `dawn-time-strike`，信息深度 99）：
 *     50% 最大生命伤害的 `sourceAbility`——**载体**，让伤害在信息深度裁决里有来源
 *     （动力装甲 5000 → 拒；生物力场 37 → 被压过；蜡像锁血 200 / 瘦长 1000 → 挡得住；
 *     现实稳定光环初始 90 → 比 99 浅，挡不住；把它升级到比 99 深才挡得住）。本身不挂钩子。
 *   · `DAWN_BORN_ABILITY`（「破晓造物」，深层度 100）：凝胶团块自带——**免疫** 「破晓之光」。
 *     实现走 `DAWN_TIME_RULE.hooks.rejectEffect`：目标是带「破晓造物」的单位 且
 *     `sourceAbility === dawn-time-strike` → 这一次伤害无效化。
 *   · `DAWN_ASSIMILATE_ABILITY`（「破晓的同化」，信息深度 98）：凝胶团块击杀的**非建筑**单位
 *     → 原地生成 1 只凝胶团块。实现走 `DAWN_TIME_RULE.hooks.onUnitKilled`。
 *   · `DAWN_CALL_ABILITY`（「破晓的呼唤」，信息深度 99）：破晓之时阵营的回合开始时，
 *     在场上随机陆地生成 1 只凝胶团块（不会长在非收容物阵营的可攻击范围里）。实现走 `DAWN_TIME_RULE.hooks.onTurnStart`。
 */
import type { AbilityDef } from '../../abilities.ts';
import {
  DAWN_ASSIMILATE_ABILITY,
  DAWN_ASSIMILATE_DEPTH,
  DAWN_BORN_ABILITY,
  DAWN_BORN_DEPTH,
  DAWN_CALL_ABILITY,
  DAWN_CALL_DEPTH,
  DAWN_TIME_ABILITY,
  DAWN_TIME_DEPTH,
} from './data.ts';

export const DAWN_TIME_ABILITY_DEF: AbilityDef = {
  id: DAWN_TIME_ABILITY,
  name: '破晓之光',
  summary:
    '每个阵营自己的回合开始时，脚下不和城市（非废墟）或建筑重合的单位受到最大生命 50% 的无视护甲伤害；' +
    '因此死亡的单位原地变成「凝胶团块」。',
  group: 'attack',
  infoDepth: DAWN_TIME_DEPTH,
};

export const DAWN_BORN_ABILITY_DEF: AbilityDef = {
  id: DAWN_BORN_ABILITY,
  name: '破晓造物',
  summary: '免疫「破晓之光」造成的伤害。',
  group: 'defense',
  infoDepth: DAWN_BORN_DEPTH,
};

export const DAWN_ASSIMILATE_ABILITY_DEF: AbilityDef = {
  id: DAWN_ASSIMILATE_ABILITY,
  name: '破晓的同化',
  summary: '凝胶团块击杀的非建筑单位会原地生成一个凝胶团块。',
  group: 'attack',
  infoDepth: DAWN_ASSIMILATE_DEPTH,
};

export const DAWN_CALL_ABILITY_DEF: AbilityDef = {
  id: DAWN_CALL_ABILITY,
  name: '破晓的呼唤',
  summary: '破晓之时阵营的回合开始时，在场上随机陆地生成一个凝胶团块（不会长在非收容物阵营的「可攻击范围」里，即视野并集 ∩ 射程并集）。',
  group: 'support',
  infoDepth: DAWN_CALL_DEPTH,
};
