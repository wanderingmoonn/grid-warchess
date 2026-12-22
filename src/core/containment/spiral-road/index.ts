/**
 * 第 8 只收容物「螺旋路」的总出口（2026-12-21 R4 / B 步）——**地形型收容物**。
 *
 * 它没有兵种（`units: []`），只出一块地形（`SPIRAL_ROAD_DEF`）+ 一组异常效应钩子
 *（`spiralRoadHooks`，见 `hooks.ts`）：逆时针走高度 +1、顺时针 −1；每走满 10 格放出
 * 一只未进场的收容物并让相邻随机一格变成螺旋路；离开螺旋路清零。
 *
 * 别处要用的入口：`SPIRAL_ROAD`（地形 id）、`SPIRAL_ROAD_HOOKS`（钩子：`unitHeightAdjust` +
 * `onUnitStep`；钩子里的 `c.api` 是规则层的 AbilityApi，收容包内不 import `rules.ts`）。
 */
export {
  SPIRAL_ROAD,
  SPIRAL_TRIGGER_STEPS,
  SPIRAL_HEIGHT_KEY,
  SPIRAL_STEPS_KEY,
  SPIRAL_LAST_DIR_KEY,
  SPIRAL_ROAD_DEF,
  SPIRAL_ROAD_ABILITY,
  SPIRAL_ROAD_ANOMALY_FIELD,
  SPIRAL_ROAD_ANOMALY_DEPTH,
} from './data.ts';
export { SPIRAL_ROAD_ABILITIES, SPIRAL_ROAD_EFFECT_DEF, SPIRAL_ROAD_ANOMALY_FIELD_DEF } from './abilities.ts';
export { connectedSpiralRoad, minSquareCenter, turnDirection } from './geometry.ts';
export { SPIRAL_ROAD_HOOKS, spiralUnitStep, spiralHeightDeltaOf } from './hooks.ts';
export {
  setUnfieldedCandidateSource,
  unfieldedContainmentOf,
  releaseUnfieldedContainment,
  type UnfieldedCandidate,
} from './release.ts';
