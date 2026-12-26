/**
 * 第 24 只收容物「曲速泡」的总出口 —— **异空间类收容物**（R4 · H 步，2026-12-25）。
 *
 * 异空间型：本体是一张 6×6 全浅流的新棋盘（`spaces: [WARP_SPACE]`）；
 * **建图 = 进场**（`onSpaceEnteredFromOutside` 调 `ensureWarpBubble`）；
 * 传送 / 复制 / 离开抹杀走 `hooks.onUnitStep`，能力「曲速泡」深度 9999。
 */
import type { ContainmentModule } from '../index.ts';
import type { SpaceDef } from '../../types.ts';
import type { AbilityDef } from '../../abilities.ts';
import { WARP_ABILITY, WARP_BUBBLE } from './data.ts';
import { createWarpBubbleBoard } from './board.ts';
import { WARP_ABILITY_DEF } from './abilities.ts';
import { WARP_HOOKS } from './hooks.ts';

export * from './data.ts';
export { WARP_ABILITY_DEF } from './abilities.ts';
export { WARP_HOOKS } from './hooks.ts';
export {
  hasWarpBubble,
  createWarpBubbleBoard,
  ensureWarpBubble,
  earthPortalsOf,
  pickEarthPortals,
  isBubbleEntry,
  isBubbleExit,
  isWarpBubbleBoard,
  warpBubbleBoardsOf,
  getWarpTileLines,
} from './board.ts';
export { tryWarp, settleWarpStep, settleWarpDeath, warpLinkOf, setWarpLink, isPortalCell, warpBlocked } from './warp.ts';

/** 异空间声明：6×6、全浅流（`create` 给的是地球边长，曲速泡是写死的 6，用不到它） */
export const WARP_SPACE: SpaceDef = {
  id: WARP_BUBBLE,
  name: '曲速泡',
  kind: 'space',
  sizeRatio: 1,
  minSize: 6,
  create: () => createWarpBubbleBoard(),
  onStarmap: false,
};

export const WARP_MODULE: ContainmentModule = {
  units: [],
  abilities: [WARP_ABILITY_DEF] as AbilityDef[],
  spaces: [WARP_SPACE],
  hooks: WARP_HOOKS,
};

void WARP_ABILITY;
