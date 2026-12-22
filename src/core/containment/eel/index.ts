/**
 * 第七只收容物「巨型海鳗」的总出口（2026-12-20）。
 * 兵种数据 + 能力 + 行为文件（`auras.ts` 两个光环 · `stratum.ts` 动态层 · `hooks.ts` · `ai.ts`）。
 */
import type { ExpansionHooks, UnitAiProfile } from '../../expansions.ts';
import type { AbilityDef } from '../../abilities.ts';
import type { MarkKindDef } from '../../marks.ts';
import type { UnitTypeDef } from '../../types.ts';
import { EEL_DEF } from './data.ts';
import { EEL_ABILITIES } from './abilities.ts';
import { EEL_HOOKS } from './hooks.ts';
import { EEL_AI } from './ai.ts';

export {
  EEL,
  EEL_SEAT,
  EEL_MEMORY_AURA,
  EEL_FEAR_AURA,
  EEL_REGENERATE,
  EEL_AURA_RADIUS,
  EEL_FORAGE_MIN,
  EEL_FORAGE_MAX,
  EEL_FORAGE_KILLS,
  EEL_FEEDING_KILLS,
  EEL_FEAR_SEAL_KEY,
  EEL_DEF,
} from './data.ts';
export { EEL_ABILITIES } from './abilities.ts';
export {
  settleEelAuras,
  settleEelFearOnTurnStart,
  settleFearAuraFor,
  settleMemoryAura,
  settleFearAura,
  isContainmentSeat,
  EEL_ORIGIN_KEY,
  EEL_NEW_SEAT_KEY,
  isEelMemorySeat,
  pruneMemorySeats,
} from './auras.ts';
export { eelFullySubmerged, refreshEelLayer } from './stratum.ts';
export {
  settleEelTurnStart,
  reviveEel,
  rememberEelState,
  lastEelRealState,
  EEL_FORAGE_KEY,
  EEL_FORAGE_LEFT_KEY,
  EEL_HOOKS,
} from './hooks.ts';
export { EEL_AI, bestEelWater } from './ai.ts';

export const EEL_MODULE = {
  units: [EEL_DEF] as UnitTypeDef[],
  abilities: EEL_ABILITIES as AbilityDef[],
  unitAi: [EEL_AI] as UnitAiProfile[],
  marks: [] as MarkKindDef[],
  hooks: EEL_HOOKS as ExpansionHooks,
};
