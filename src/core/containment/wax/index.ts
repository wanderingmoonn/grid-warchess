/**
 * 第二只收容物「增殖蜡像」的总出口（一物一文件夹，照 `statue/` 的形状）。
 *
 * S0（2026-12-17）：只有兵种数据 + 三个能力登记。行为（增殖/锁血/同化/熔甲/AI）
 * 在后续步骤 S1~S5 里往这个文件夹加文件（`proliferate.ts` / `assimilate.ts` /
 * `waxing.ts` / `ai.ts` …）。
 */
import type { ExpansionHooks, UnitAiProfile } from '../../expansions.ts';
import type { AbilityDef } from '../../abilities.ts';
import type { UnitTypeDef } from '../../types.ts';
import { WAX_DEF } from './data.ts';
import { WAX_ABILITIES } from './abilities.ts';
import { settleWaxProliferate } from './proliferate.ts';
import { absorbSoleWaxDamage } from './ward.ts';
import { assimilateOnWaxDamage } from './assimilate.ts';
import { WAX_AI } from './ai.ts';

export { WAX, WAX_PROLIFERATE, WAX_ASSIMILATE, WAX_MELT_ARMOR, WAX_DEF } from './data.ts';
export { WAX_ABILITIES } from './abilities.ts';
export { settleWaxProliferate, WAX_PROLIFERATE_TURNS, WAX_PROLIF_COUNTER } from './proliferate.ts';
export { absorbSoleWaxDamage, aliveWaxCount } from './ward.ts';
export { assimilateOnWaxDamage } from './assimilate.ts';
export { WAX_AI } from './ai.ts';
export { WAXING_STATUS, WAXING_TURNS, waxingStacksOf, applyWaxing, meltArmorOnStrike } from './waxing.ts';

/** 增殖蜡像的钩子：onTurnStart = 增殖（S1）；absorbDamage = 锁血（S2）；S3~S4 再往这里加。 */
export const WAX_HOOKS: ExpansionHooks = {
  onTurnStart: (c) => settleWaxProliferate(c),
  absorbDamage: (c) => absorbSoleWaxDamage(c),
  onUnitDamaged: (c) => assimilateOnWaxDamage(c),
};

/** 增殖蜡像这个收容物贡献给整个包的全部零件（S0：只有兵种 + 能力）。 */
export const WAX_MODULE = {
  units: [WAX_DEF] as UnitTypeDef[],
  abilities: WAX_ABILITIES as AbilityDef[],
  unitAi: [WAX_AI] as UnitAiProfile[],
  marks: [] as never[],
  hooks: WAX_HOOKS,
};
