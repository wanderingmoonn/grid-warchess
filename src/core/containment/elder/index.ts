/**
 * 第三只收容物「恐怖老人」的总出口（一物一文件夹）。
 *
 * T0（2026-12-17）：兵种数据 + 能力登记。行为在后续步骤里往这个文件夹加文件：
 *   T1 phase.ts（穿墙）· T2 decay.ts（衰朽）· T3 pocket.ts + hunt.ts（口袋次元/捕猎）
 *   T4 ai.ts（AI）· T5 revive.ts + return.ts（复苏/回归）
 */
import type { ExpansionHooks, UnitAiProfile } from '../../expansions.ts';
import type { AbilityDef } from '../../abilities.ts';
import type { UnitTypeDef } from '../../types.ts';
import { ELDER_DEF } from './data.ts';
import { ELDER_ABILITIES } from './abilities.ts';

export { ELDER, ELDER_PHASE, ELDER_DECAY, ELDER_HUNT, ELDER_REVIVE, ELDER_RETURN, ELDER_DEF } from './data.ts';
export { ELDER_ABILITIES } from './abilities.ts';

/** 恐怖老人目前还没有钩子（T1 起加）。 */
export const ELDER_HOOKS: ExpansionHooks = {};

/** 恐怖老人这个收容物贡献给整个包的全部零件（T0：只有兵种 + 能力）。 */
export const ELDER_MODULE = {
  units: [ELDER_DEF] as UnitTypeDef[],
  abilities: ELDER_ABILITIES as AbilityDef[],
  unitAi: [] as UnitAiProfile[],
  marks: [] as never[],
  hooks: ELDER_HOOKS,
};
