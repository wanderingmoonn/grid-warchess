/**
 * 第 13 只收容物「世界上最锋利的法棍」的模块出口。
 */
import type { ContainmentModule } from '../index.ts';
import { SHARPEST_BAGUETTE_DEF } from './data.ts';
import { BAGUETTE_ABILITY_DEF } from './ability.ts';

export * from './data.ts';
export { BAGUETTE_ABILITY_DEF } from './ability.ts';

export const BAGUETTE_MODULE: ContainmentModule = {
  units: [],
  items: [SHARPEST_BAGUETTE_DEF],
  abilities: [BAGUETTE_ABILITY_DEF],
};
