/**
 * 「资料卷」持有者能力：物品的机制挂在能力上（`ItemDef.ability`），
 * 能力带技能「翻阅」（`DOSSIER_BROWSE_SKILL_DEF`，每 3 回合一次）。
 */
import type { AbilityDef } from '../../abilities.ts';
import { DOSSIER_HOLDER_ABILITY } from './data.ts';
import { DOSSIER_BROWSE_SKILL_DEF } from './skill.ts';

export const DOSSIER_HOLDER_ABILITY_DEF: AbilityDef = {
  id: DOSSIER_HOLDER_ABILITY,
  name: '资料卷持有者',
  summary: '持有「资料卷」时，每 3 回合可以「翻阅」一次：随机召唤一只未进场的收容物。',
  group: 'support',
  skills: [DOSSIER_BROWSE_SKILL_DEF],
};
