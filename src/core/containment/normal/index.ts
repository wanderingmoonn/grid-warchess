/**
 * 「常态」模块总出口（世界规则型收容物 · R4 / D3）。
 *
 * 形状：一条子条目 `NORMAL_RULE`（挂进 `CONTAINMENT_SUB_RULES`）——
 * 它只出能力「常态」（深度 101）与钩子，没有兵种、没有席位、没有地形/物品。
 */
export * from './data.ts';
export { NORMAL_ABILITY_DEF } from './abilities.ts';
export {
  normalOnRoundEnd,
  normalOnTurnStart,
  normalOnWorldEvent,
  normalOnRuleEnabled,
} from './hooks.ts';
export {
  normalStateOf,
  normalStateFor,
  unitKindsOf,
  unitKindsBySeat,
  recordKinds,
  checkKindsRecord,
  markNormalEvent,
  initNormalState,
} from './state.ts';
export { NORMAL_RULE, NORMAL_ABILITIES } from './rule.ts';
