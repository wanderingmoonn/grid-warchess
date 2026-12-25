/**
 * 常态 · 能力定义。
 *
 * 能力「常态」（id `normal`，信息深度 101）：世界规则自带的机制能力——**不被任何单位带着**，
 * 它是「常态」这条世界规则的载体：深度 101 在「常态召唤」时当 `sourceAbility`（> 现实稳定光环的初始 90，
 * 所以不会被光环无效化），也写进规则书/词条让玩家查到。
 */
import type { AbilityDef } from '../../abilities.ts';
import { NORMAL_ABILITY, NORMAL_DEPTH } from './data.ts';

export const NORMAL_ABILITY_DEF: AbilityDef = {
  id: NORMAL_ABILITY,
  name: '常态',
  summary:
    '连续 10 圈没有时代升级或单位种类数新纪录 → 之后每圈召唤一只随机收容物进场。',
  group: 'support',
  infoDepth: NORMAL_DEPTH,
};
