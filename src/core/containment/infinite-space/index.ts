/**
 * 第 26 只收容物「无限空间」的总出口 —— **异空间类收容物**（第 3 只异空间）。
 *
 * 异空间型：本体是一张和地球一样大的新棋盘（`spaces: [INFINITE_SPACE_DEF]`）；
 * **建图 = 进场**（`onSpaceEnteredFromOutside` → `ensureInfiniteSpace`）；
 * 周期边界（走/视线/射程绕圈）、吞人、视野外刷新、出口传送——机制全挂能力（深度 93）。
 *
 * 方案 → docs/DESIGN-CONTAINMENT-SPACES-2026-12-25.md（§十）与 docs/PLAN-CONTAINMENT-INFINITE-SPACE-2026-12-26.md
 */
import type { ContainmentModule } from '../index.ts';
import type { SpaceDef } from '../../types.ts';
import { INFINITE_SPACE } from './data.ts';
import { createInfiniteSpaceBoard } from './space.ts';
import { INFINITE_ABILITY_DEFS } from './abilities.ts';
import { INFINITE_HOOKS } from './hooks.ts';
import { INFINITE_EXIT_DEF } from './terrain.ts';

export * from './data.ts';
export { INFINITE_ABILITY_DEFS } from './abilities.ts';
export { INFINITE_HOOKS } from './hooks.ts';
export { INFINITE_EXIT_DEF } from './terrain.ts';
export {
  hasInfiniteSpace,
  isInfiniteBoard,
  spaceUnitsOf,
  createInfiniteSpaceBoard,
  ensureInfiniteSpace,
  findExitCell,
  litByAnyone,
  refreshableTerrains,
  settleInfiniteRefresh,
  placeExit,
  settleInfiniteSwallow,
  swallowOne,
  tryExitStep,
  canStandOnTerrain,
  pickSpaceStandable,
  pickEarthStandable,
  pickSpaceCell,
} from './space.ts';

/** 异空间声明：无限空间（尺寸和地球一样大；`create` 由核心按地球边长和种子调） */
export const INFINITE_SPACE_DEF: SpaceDef = {
  id: INFINITE_SPACE,
  name: '无限空间',
  kind: 'space',
  sizeRatio: 1,
  minSize: 6,
  create: (earthSize) => createInfiniteSpaceBoard(earthSize),
  onStarmap: false,
};

export const INFINITE_MODULE: ContainmentModule = {
  units: [],
  abilities: INFINITE_ABILITY_DEFS,
  terrainDefs: [INFINITE_EXIT_DEF],
  spaces: [INFINITE_SPACE_DEF],
  hooks: INFINITE_HOOKS,
};
