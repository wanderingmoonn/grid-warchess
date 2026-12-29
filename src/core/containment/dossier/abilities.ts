/**
 * 「资料卷」持有者能力：物品的机制挂在能力上（`ItemDef.ability`），
 * 能力带技能「翻阅」（`DOSSIER_BROWSE_SKILL_DEF`，每 3 回合一次）。
 */
import type { AbilityDef } from '../../abilities.ts';
import { DOSSIER_HOLDER_ABILITY, DOSSIER_HOLDER_DEPTH } from './data.ts';
import { DOSSIER_BROWSE_SKILL_DEF } from './skill.ts';

export const DOSSIER_HOLDER_ABILITY_DEF: AbilityDef = {
  id: DOSSIER_HOLDER_ABILITY,
  name: '资料卷持有者',
  summary: '持有「资料卷」时，每 3 回合可以「翻阅」一次：随机召唤一只未进场的收容物。',
  group: 'support',
  /* 信息深度 42（作者 2026-12-24 晚定）：资料卷「翻阅」把收容物从外部带进来时，它当来源能力 */
  infoDepth: DOSSIER_HOLDER_DEPTH,
  skills: [DOSSIER_BROWSE_SKILL_DEF],
};
