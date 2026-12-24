/**
 * 「破晓之时」模块总出口（世界规则型收容物 · R4 / D2）。
 *
 * 形状：一条子条目 `DAWN_TIME_RULE`（挂进 `CONTAINMENT_SUB_RULES`）——
 * 它出能力（`dawn-time-strike` / `dawn-born`）、兵种（`gel-lump`）与单兵 AI。
 */
export * from './data.ts';
export { DAWN_TIME_ABILITY_DEF, DAWN_BORN_ABILITY_DEF } from './abilities.ts';
export { settleDawnTimeOnTurnStart, dawnTimeReject, isOnCityOrBuilding, hasDawnBorn } from './hooks.ts';
export { GEL_AI } from './ai.ts';
export { DAWN_TIME_RULE, DAWN_TIME_ABILITIES } from './rule.ts';
