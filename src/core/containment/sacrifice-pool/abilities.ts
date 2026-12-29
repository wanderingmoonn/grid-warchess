/**
 * 献祭池 · 能力定义。
 *
 * - `SACRIFICE_POOL_ABILITY`（`mount: 'terrain'`）：挂在献祭池地形上（`TerrainDef.abilities`）。
 *   地形能力调用器会用地形上下文调它的 `onEnter` / `onRoundStart` / `onUnitKilled`。
 * - `REAPER_TRAIL_ABILITY`（`mount: 'unit'`）：收割者的「走过的地形变献祭池」——
 *   实际改地形的逻辑在 `hooks.ts` 的 `onUnitStep` 里（能力钩子管不到"改地形"）。
 *   这个能力只是**给玩家/规则书看的标签**（兵种 abilities 里写它）。
 */
import type { AbilityDef } from '../../abilities.ts';
import { anomalyFieldDef } from '../common/abilities/anomaly-field.ts';
import {
  REAPER_TRAIL_ABILITY,
  SACRIFICE_POOL_ABILITY,
  SACRIFICE_POOL_ANOMALY_DEPTH,
  SACRIFICE_POOL_ANOMALY_FIELD,
} from './data.ts';
import { sacrificePoolOnKilled, sacrificePoolRound } from './hooks.ts';

export const SACRIFICE_POOL_ABILITY_DEF: AbilityDef = {
  id: SACRIFICE_POOL_ABILITY,
  name: '献祭',
  summary: '地面单位在自己阵营的回合结束时若还站在献祭池上，会受到最大生命 101% 的无视护甲伤害（水上与空中不受影响）；一片连续献祭池连续 3 回合没杀死单位就会扩散 1 格，连续 9 回合没杀死单位会在池中诞生「收割者」。',
  group: 'attack',
  mount: 'terrain',
  /*
   * 信息深度 1：比普通能力（默认 0）优先，但比收容物自己的
   * 能力（衰朽 90、雕像状态抗性 100、蜡像 200、瘦长锁血 1000）都浅。
   * 献祭池的「即死」改成了「最大生命 101% 无视护甲伤害」（`api.hurt`，
   * `sourceAbility` = 这条能力）——不再是 diffKill 的即死路径。
   */
  infoDepth: 1,
  /* 地形调用器读的是 `terrainHooks`（`hooks` 是单位向的，不收地形钩子） */
  terrainHooks: {
    /*
     * 踩上献祭池立刻死的 onEnter 结算撤掉——改到「每个阵营的 turn 结束时」
     * 统一结算（hooks.ts `sacrificePoolTurnEnd`，挂 `SACRIFICE_POOL_HOOKS.onTurnEnd`）。
     */
    onRoundStart: (c) => {
      sacrificePoolRound(c.state, c.api, 0x5a11 ^ (c.player ? c.player.charCodeAt(0) : 0));
    },
    onUnitKilled: (c) => {
      sacrificePoolOnKilled(c.state, c.victim);
    },
  },
};

/** 异常场：献祭池地形不被别人改掉（深度 100） */
export const SACRIFICE_POOL_ANOMALY_FIELD_DEF: AbilityDef = anomalyFieldDef(
  SACRIFICE_POOL_ANOMALY_FIELD,
  '异常场',
  '这块地形不会被别的机制改掉：要改它的那条能力，信息深度必须比 100 更深。',
  SACRIFICE_POOL_ANOMALY_DEPTH,
);

export const REAPER_TRAIL_ABILITY_DEF: AbilityDef = {
  id: REAPER_TRAIL_ABILITY,
  name: '收割者的足迹',
  summary: '收割者走过的地形都会变成献祭池。',
  group: 'move',
  /* 信息深度 1：和「献祭」同深度（作者定）——收割者留池是献祭池自己的事，
   * 比普通强、比所有异常场（螺旋路 1000 / 献祭池 100）都浅。 */
  infoDepth: 1,
};
