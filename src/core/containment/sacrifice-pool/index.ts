/**
 * 第 9 只收容物「献祭池」的总出口（2026-12-22 R4 / B 步）——**地形型收容物**。
 *
 * 它是 `units: []` 的模块（没有兵种），但有两个「能力」挂上来（2026-12-22 路 2）：
 *   · `SACRIFICE_POOL_ABILITY`（`mount:'terrain'`）→ 挂在 `SACRIFICE_POOL_DEF.abilities` 上；
 *   · `REAPER_TRAIL_ABILITY`（`mount:'unit'`）→ 跟着收割者。
 * 另有一个「收割者」兵种（`REAPER_DEF`）——它是这只收容物的衍生单位（不是收容物本体）。
 * 注意：`units` 里**只放收割者**；扫描"未进场收容物"时它带 `containment:anomaly: 'sacrifice-pool'`
 * → 和献祭池算同一只（献祭池地形在场 = 这一只在场）。
 */
import type { ContainmentModule } from '../index.ts';
import type { AbilityDef } from '../../abilities.ts';
import {
  REAPER_DEF,
  SACRIFICE_POOL_ABILITY,
  SACRIFICE_POOL_DEF,
  REAPER_TRAIL_ABILITY,
} from './data.ts';
import { REAPER_TRAIL_ABILITY_DEF, SACRIFICE_POOL_ABILITY_DEF, SACRIFICE_POOL_ANOMALY_FIELD_DEF } from './abilities.ts';
import { SACRIFICE_POOL_STEP_HOOK } from './hooks.ts';
import { REAPER_AI } from './ai.ts';

export * from './data.ts';
export { REAPER_AI_PROFILE_ID } from './ai.ts';
export {
  poolRegions,
  sacrificePoolKillOnTile,
  sacrificePoolOnKilled,
  sacrificePoolRound,
  reaperTrail,
} from './hooks.ts';

/** 本模块的收容物能力（地形能力 + 收割者能力标签） */
export const SACRIFICE_POOL_ABILITIES: AbilityDef[] = [
  SACRIFICE_POOL_ABILITY_DEF,
  REAPER_TRAIL_ABILITY_DEF,
  SACRIFICE_POOL_ANOMALY_FIELD_DEF,
];

/**
 * 本模块的钩子：
 *   · `onUnitStep`：收割者走过改地形（2026-12-22 起不再在这里杀地面单位）；
 *   · `onTurnEnd`：**每个阵营的 turn 结束时**，把该阵营站在献祭池上的地面单位吞掉；
 *   · `onUnitKilled`：死在池上 → 这一片计数清零。
 */
export const SACRIFICE_POOL_HOOKS: ContainmentModule['hooks'] = {
  ...SACRIFICE_POOL_STEP_HOOK,
  onTurnEnd: (c) => {
    sacrificePoolTurnEndLocal(c.state, c.api, c.player);
  },
  onUnitKilled: (c) => {
    sacrificePoolOnKilledLocal(c.state, c.victim);
  },
};

import { sacrificePoolOnKilled as sacrificePoolOnKilledLocal, sacrificePoolTurnEnd as sacrificePoolTurnEndLocal } from './hooks.ts';

export const SACRIFICE_POOL_MODULE: ContainmentModule = {
  units: [REAPER_DEF],
  abilities: SACRIFICE_POOL_ABILITIES,
  unitAi: [REAPER_AI],
  terrainDefs: [SACRIFICE_POOL_DEF],
  hooks: SACRIFICE_POOL_HOOKS,
};

/* 让未用 import 告警消掉：能力 id 在 data 里定、这里用一下（防被 tree-shake 误以为没引用） */
void REAPER_TRAIL_ABILITY;
void SACRIFICE_POOL_ABILITY;
