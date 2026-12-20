/**
 * 第六只收容物「瘦长鬼影」的总出口（2026-12-19）。
 * 兵种数据 + 能力 + 行为文件（`gaze.ts` 被看到 · `targets.ts` 记仇名单 · `line.ts` 直线挡路 ·
 * `immortal.ts` 锁血 · `hooks.ts` · `ai.ts`）。
 */
import type { ExpansionHooks, UnitAiProfile } from '../../expansions.ts';
import type { AbilityDef } from '../../abilities.ts';
import type { MarkKindDef } from '../../marks.ts';
import type { UnitTypeDef } from '../../types.ts';
import { SLENDER_DEF } from './data.ts';
import { SLENDER_ABILITIES } from './abilities.ts';
import { SLENDER_HOOKS } from './hooks.ts';
import { SLENDER_AI } from './ai.ts';

export {
  SLENDER,
  SLENDER_GAZE,
  SLENDER_STRIDE,
  SLENDER_IMMORTAL,
  SLENDER_ESCALATE,
  SLENDER_IGNORE,
  SLENDER_IMMORTAL_DEPTH,
  SLENDER_STRIDE_STEP,
  SLENDER_DEF,
} from './data.ts';
export { SLENDER_ABILITIES, slenderStrideMoveCost } from './abilities.ts';
export { slenderWatchersOf, slenderIsSeen, isSlender } from './gaze.ts';
export {
  targetsOf,
  setTargets,
  pushTargets,
  removeTarget,
  firstAliveTarget,
  pruneTargets,
  distToFirstTarget,
  strideBonus,
  SLENDER_TARGETS_KEY,
  ignoreListOf,
  addIgnored,
  isIgnored,
  rageOf,
  setRage,
  rageMulFor,
  recordStrikeOnSlender,
  resetRage,
  firstWantedTarget,
  syncRageWithTarget,
  IGNORE_ZERO_HITS,
  SLENDER_IGNORE_KEY,
  SLENDER_RAGE_KEY,
  type SlenderRage,
} from './targets.ts';
export { supercoverLine, lineBetween, firstBlockerOnLine, type LineBlocker } from './line.ts';
export { nearestStandableOn, crossBoardTarget, teleportToCrossBoardTarget } from './crossboard.ts';
export { absorbSlenderDamage, restoreSlenderHp, rememberSlenderHp, SLENDER_LOCK_DEPTH, SLENDER_HP_GUARD_KEY } from './immortal.ts';
export { settleSlenderTargets, SLENDER_HOOKS } from './hooks.ts';
export { SLENDER_AI, PACE_KEY } from './ai.ts';

export const SLENDER_MODULE = {
  units: [SLENDER_DEF] as UnitTypeDef[],
  abilities: SLENDER_ABILITIES as AbilityDef[],
  unitAi: [SLENDER_AI] as UnitAiProfile[],
  marks: [] as MarkKindDef[],
  hooks: SLENDER_HOOKS as ExpansionHooks,
};
