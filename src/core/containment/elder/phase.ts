/**
 * 恐怖老人 · 「穿墙」（T1，2026-12-17）：穿过敌军 + 穿过所有陆地地形（移动消耗 1）。
 *
 * 口径（作者 13:42 定）：
 *   · 穿过敌军：`passThrough`（现成的 flag：可以穿过敌军，但停不下来）；
 *   · 穿过陆地地形：所有陆地地形都过得去，**移动消耗都是 1**。
 *     - 地形可行：`terrainWalkableOn` 那边要用 flag `terrainPhase` 放行；
 *     - 步耗 1：`moveCost` 钩子返回 1（覆盖山、河、城的 99 / 丘陵的 2 …）。
 *
 * ⚠️ 需要核心两处配合（`rules.ts`）：
 *   1. FlagName 加 `'terrainPhase'`；`terrainOk` 里（searchMovement）——
 *      terrainPhase 的单位对**地形**放行（只放行地形，不放行敌方城市？—— 草稿：放行地形，
 *      敌城仍然拦（那是"城"不是地形）；这符合“所有陆地地形”的字面）。
 *   2. `tileStandsOk`（canStandAt）：terrainPhase 可站在所有陆地上（同上）。
 *   3. `blockedFor` 也会被别处调（寻路、部署）——它读 `terrainWalkableOn`；
 *      terrainPhase 要在 `terrainWalkableOn` 层生效才一致。
 */
import type { MoveCostCtx } from '../../ability-hooks.ts';

/** 穿墙：陆地地形步耗一律 1（覆盖所有地形的 cost）。 */
export function elderPhaseMoveCost(_c: MoveCostCtx): number | undefined {
  return 1;
}
