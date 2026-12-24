/**
 * 「破晓之时」模块总出口（世界规则型收容物 · R4 / D2）。
 *
 * 形状：一条子条目 `DAWN_TIME_RULE`（挂进 `CONTAINMENT_SUB_RULES`）——
 * 它出能力（`dawn-time-strike` 破晓之光 / `dawn-born` 破晓造物 / `dawn-assimilate` 破晓的同化 / `dawn-call` 破晓的呼唤）、兵种（`gel-lump`）与单兵 AI。
 */
export * from './data.ts';
export { DAWN_TIME_ABILITY_DEF, DAWN_BORN_ABILITY_DEF, DAWN_ASSIMILATE_ABILITY_DEF, DAWN_CALL_ABILITY_DEF } from './abilities.ts';
export {
  settleDawnTimeOnTurnStart,
  dawnTimeReject,
  dawnCallOnTurnStart,
  dawnAssimilateOnKilled,
  isOnCityOrBuilding,
  hasDawnBorn,
  isDawnSeat,
} from './hooks.ts';
export { GEL_AI } from './ai.ts';
export { DAWN_TIME_RULE, DAWN_TIME_ABILITIES } from './rule.ts';
