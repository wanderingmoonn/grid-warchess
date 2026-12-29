/**
 * 「死亡终结」模块总出口（世界规则型收容物 · R4 / D4）。
 *
 * 形状：一条子条目 `DEATH_END_RULE`（挂进 `CONTAINMENT_SUB_RULES`）——
 * 出能力「死亡终结」（深度 66）、状态「身后事」（深度 66、永恒）、单兵 AI「死者」。
 */
export * from './data.ts';
export { DEATH_END_ABILITY_DEF } from './abilities.ts';
export { AFTERLIFE_STATUS_DEF, afterlifeVisionBonus, afterlifeMadnessOf, afterlifeNOf } from './status.ts';
export {
  deathEndIntercept,
  deathEndAttachAfterlifeOnTurnStart,
  settleAfterlifeMadness,
  ensureAfterlifeSeat,
  hasAfterlifeStatus,
} from './hooks.ts';
export { AFTERLIFE_AI } from './ai.ts';
export { DEATH_END_RULE, DEATH_END_ABILITIES } from './rule.ts';
