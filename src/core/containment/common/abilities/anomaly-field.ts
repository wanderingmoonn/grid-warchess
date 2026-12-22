/**
 * 「异常场」（2026-12-22 用户定）：地形型收容物的「我的地盘不能被别人改」。
 *
 * 逻辑一句话：**某条机制要修改一格的地形时，如果这一格现在是「异常场」地形，
 * 就先问它的异常场能力答不答应**——把「改地形那条能力的信息深度」和「异常场的
 * 信息深度」比大小：更深者胜（和「状态施加前」「强制位移前」「死亡前」同一套裁决）。
 *
 * 现在有两个用户（领域不同，深度不同）：
 *   · 螺旋路 · 异常场（id `spiral-road-anomaly-field`）——深度 **1000**；
 *   · 献祭池 · 异常场（id `sacrifice-pool-anomaly-field`）——深度 **100**。
 *
 * 挂法：能力 `mount: 'terrain'`，写在地形的 `TerrainDef.abilities` 里；
 * 引擎在改地形前（rules.ts 的 `askTerrainChangeVeto`）会问这一格地形上所有带
 * `terrainChange` 的地形能力：`true` = 否决这次改地形（原地不动）、`false`/`undefined` = 放行。
 *
 * 这里只放「共用能力」和「深度比较」：具体深度写在各自 `data.ts` 里（各收容物自己的口径）。
 */
import type { AbilityDef } from '../../../abilities.ts';
import type { TerrainChangeCtx } from '../../../terrain-ability.ts';
import { abilityInfoDepth } from '../info-depth.ts';

/** 两个地形各自的异常场能力 id（分开是为了按地形能认出来 / 词条各说各的） */
export const SPIRAL_ROAD_ANOMALY_FIELD = 'spiral-road-anomaly-field';
export const SACRIFICE_POOL_ANOMALY_FIELD = 'sacrifice-pool-anomaly-field';

/** 统一的深度比较：改地形方更深 → 放行（false）；异常场更深 → 否决（true）；平手 → 不表态。 */
export function terrainChangeGate(c: TerrainChangeCtx, ownDepth: number): boolean | undefined {
  const changeDepth = c.sourceAbility !== undefined ? abilityInfoDepth(c.sourceAbility) : 0;
  if (changeDepth > ownDepth) return false; // 更深：压过异常场，放行
  if (changeDepth < ownDepth) return true;  // 更浅：异常场生效，否决
  return undefined;                         // 平手：不表态
}

/** 异常场能力定义（深度直接写在能力上，词条/裁决都读它） */
export function anomalyFieldDef(id: string, name: string, summary: string, infoDepth: number): AbilityDef {
  return {
    id,
    name,
    summary,
    group: 'defense',
    mount: 'terrain',
    infoDepth,
    terrainHooks: {
      terrainChange: (c) => terrainChangeGate(c, infoDepth),
    },
  };
}
