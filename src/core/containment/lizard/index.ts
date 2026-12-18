/**
 * 第四只收容物「不灭孽蜥」的总出口（一物一文件夹）。
 * L0（2026-12-17）：兵种数据 + 能力登记。
 */
import type { ExpansionHooks, UnitAiProfile } from '../../expansions.ts';
import type { AbilityDef } from '../../abilities.ts';
import type { UnitTypeDef } from '../../types.ts';
import { LIZARD_DEF } from './data.ts';
import { LIZARD_ABILITIES } from './abilities.ts';
import { LIZARD_HOOKS_REAL } from './hooks.ts';
import { reviveLizard } from './revive.ts';
import { LIZARD_AI } from './ai.ts';

export { LIZARD, LIZARD_ADAPT, LIZARD_DEF } from './data.ts';
export { LIZARD_ABILITIES } from './abilities.ts';

/** 不灭孽蜥的钩子：无限适应的数值成长（L2）。 */
export const LIZARD_HOOKS: ExpansionHooks = {
  ...LIZARD_HOOKS_REAL,
  /* 第 1 条：死亡 → 血量翻倍原地复活（无限次、成长保留） */
  onUnitKilled: (c) => { reviveLizard(c); },
};

export const LIZARD_MODULE = {
  units: [LIZARD_DEF] as UnitTypeDef[],
  abilities: LIZARD_ABILITIES as AbilityDef[],
  unitAi: [LIZARD_AI] as UnitAiProfile[],
  marks: [] as never[],
  hooks: LIZARD_HOOKS,
};
