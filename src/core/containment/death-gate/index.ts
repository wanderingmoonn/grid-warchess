/**
 * 第 25 只收容物「死境之门」的总出口 —— **异空间类收容物**（2026-12-26）。
 *
 * 异空间型：本体是一张叫「死境」的新棋盘（`spaces: [DEATH_GATE_SPACE]`）；
 * **建图 = 进场**（`onSpaceEnteredFromOutside` 调 `ensureDeathRealm`）。
 * 三个兵种同席位 `@death-gate`（死境之门 / 生门 / 黑色人影）；巢穴地形、心脏物品、
 * 心脏缺失状态都挂在这个模块上；机制全部走能力（夺取心脏 / 心脏缺失 / 常态隐形 / 巢穴结算 / 使用心脏）。
 *
 * 方案 → docs/PLAN-CONTAINMENT-DEATH-GATE-2026-12-26.md
 */
import type { ContainmentModule } from '../index.ts';
import type { SpaceDef } from '../../types.ts';
import { DEATH_REALM_BOARD, BLACK_FIGURE_DEF, DEATH_GATE_DOOR_DEF, DEATH_GATE_SPAWN_DEF } from './data.ts';
import { createDeathRealmBoard } from './board.ts';
import { DEATH_GATE_ABILITY_DEFS } from './abilities.ts';
import { DEATH_GATE_HOOKS } from './hooks.ts';
import { BLACK_FIGURE_AI } from './ai.ts';
import { DEATH_NEST_DEF } from './terrain.ts';
import { HEART_ITEM_DEF } from './items.ts';

export * from './data.ts';
export { DEATH_GATE_ABILITY_DEFS } from './abilities.ts';
export { DEATH_GATE_HOOKS } from './hooks.ts';
export { BLACK_FIGURE_AI } from './ai.ts';
export { DEATH_NEST_DEF } from './terrain.ts';
export { HEART_ITEM_DEF, ABILITY_HEART_USE } from './items.ts';
export { HEART_MISSING_STATUS_DEF } from './status.ts';
export {
  hasDeathRealm,
  nestCenterOf,
  nestCells,
  inNest,
  pickRandomSpot,
  realmUnitsOf,
  rollSpawnCount,
  deathRealmSize,
} from './board.ts';
export {
  isDeathGateSeat,
  deathGateDoorsOf,
  spawnDoorsOf,
  blackFiguresInRealm,
  ensureDeathRealm,
  spawnDeathGateDoor,
  spawnBlackFigure,
  tryEnterViaDoor,
  tryLeaveViaSpawn,
  gateActionsFor,
  handleGateAction,
  settleDeathGateKilled,
  settleDeathGateRound,
  settleNestAtDeathGateTurnEnd,
  heartsOnNest,
  teleportUnit,
} from './gate.ts';
export { BLACK_FIGURE_DEF, DEATH_GATE_DOOR_DEF, DEATH_GATE_SPAWN_DEF } from './data.ts';

/** 异空间声明：死境（尺寸跟地球一样大；`create` 由核心按地球边长和种子调） */
export const DEATH_GATE_SPACE: SpaceDef = {
  id: DEATH_REALM_BOARD,
  name: '死境',
  kind: 'space',
  sizeRatio: 1,
  minSize: 12,
  create: (earthSize, seed) => createDeathRealmBoard(earthSize, (salt, n) => {
    // 纯函数：按 seed + salt 算一个 [0,n) 的整数（和核心 hashPick 同一口径的简化版）
    let h = (seed ^ (salt * 2654435761)) >>> 0;
    h = Math.imul(h ^ (h >>> 15), 2246822519) >>> 0;
    h = Math.imul(h ^ (h >>> 13), 3266489917) >>> 0;
    h = (h ^ (h >>> 16)) >>> 0;
    return n > 0 ? h % n : 0;
  }),
  onStarmap: false,
};

export const DEATH_GATE_MODULE: ContainmentModule = {
  units: [DEATH_GATE_DOOR_DEF, DEATH_GATE_SPAWN_DEF, BLACK_FIGURE_DEF],
  abilities: DEATH_GATE_ABILITY_DEFS,
  unitAi: [BLACK_FIGURE_AI],
  terrainDefs: [DEATH_NEST_DEF],
  items: [HEART_ITEM_DEF],
  spaces: [DEATH_GATE_SPACE],
  hooks: DEATH_GATE_HOOKS,
};

