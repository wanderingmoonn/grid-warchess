/**
 * 第 20 只收容物「资料卷」的总出口——**物品型收容物**。
 *
 * 只有 `items` + 一条持有者能力（没有兵种，`units: []`）。
 * 机制走能力 `dossier-holder` 的 `skills`（「翻阅」，每 3 回合一次）。
 */
import type { ContainmentModule } from '../index.ts';
import type { AbilityDef } from '../../abilities.ts';
import { DOSSIER_ITEM } from './data.ts';
import { DOSSIER_HOLDER_ABILITY_DEF } from './abilities.ts';

export * from './data.ts';
export { DOSSIER_HOLDER_ABILITY_DEF } from './abilities.ts';
export { DOSSIER_BROWSE_SKILL_DEF } from './skill.ts';

export const DOSSIER_MODULE: ContainmentModule = {
  units: [],
  items: [DOSSIER_ITEM],
  abilities: [DOSSIER_HOLDER_ABILITY_DEF] as AbilityDef[],
};
