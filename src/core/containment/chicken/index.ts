/**
 * 第五只收容物「否决，人类」（鸡人）的总出口（2026-12-19）。
 * 兵种数据 + 能力 + 行为文件（`eggs.ts` 产卵/孵化/回血/亡语 · `hooks.ts` · `ai.ts`）。
 */
import type { ExpansionHooks, UnitAiProfile } from '../../expansions.ts';
import type { AbilityDef } from '../../abilities.ts';
import type { MarkKindDef } from '../../marks.ts';
import type { UnitTypeDef } from '../../types.ts';
import { CHICKEN_DEF, CHICKEN_EGG_DEF } from './data.ts';
import { CHICKEN_ABILITIES } from './abilities.ts';
import { CHICKEN_HOOKS } from './hooks.ts';
import { CHICKEN_AI } from './ai.ts';

export {
  CHICKEN,
  CHICKEN_EGG,
  CHICKEN_LAY,
  CHICKEN_HATCH,
  CHICKEN_LEAVE_EGG,
  CHICKEN_EGG_SHELL,
  CHICKEN_EGG_REGEN,
  CHICKEN_GUARD,
  CHICKEN_SPREAD,
  CHICKEN_DEF,
  CHICKEN_EGG_DEF,
} from './data.ts';
export { CHICKEN_ABILITIES, EGG_SHELL_ABILITY } from './abilities.ts';
export { settleChickenEggs, leaveEggOnDeath, CHICKEN_LAY_TURNS, EGG_HATCH_TURNS, EGG_REGEN_PER_TURN } from './eggs.ts';
export { CHICKEN_AI, ROOST_RADIUS, ALERT_RADIUS, CLUSTER_THRESHOLD, NEST_RADIUS, aggroOf, recordAggro, clearAggro } from './ai.ts';

export const CHICKEN_MODULE = {
  units: [CHICKEN_DEF, CHICKEN_EGG_DEF] as UnitTypeDef[],
  abilities: CHICKEN_ABILITIES as AbilityDef[],
  unitAi: [CHICKEN_AI] as UnitAiProfile[],
  marks: [] as MarkKindDef[],
  hooks: CHICKEN_HOOKS as ExpansionHooks,
};
