/**
 * 第 9 只收容物「献祭池」的常量与地形定义（2026-12-22 R4 / B 步）。
 *
 * 地形型收容物（`units: []`）：一块地形 + 一条异常效应 + 一个地形能力（`sacrifice-pool:harvest`）
 * 挂在地形上（2026-12-22 路 2「能力挂地形」）。
 *
 * 规则（作者 2026-12-22）：
 *   · 地面单位和水下/水上单位都能通行（`passage: 'both'`）；只有**地面单位**在
 *     自己阵营的回合结束时还站在池上会死（2026-12-22 用户改到 turn 结束时触发），水上、空中不受影响；
 *   · 一片连续献祭池连续 3 回合没杀死单位 → 随机往外扩散 1 格；
 *   · 连续 9 回合没杀死单位 → 在随机 1 格**空的**献祭池格上生成「收割者」；
 *   · 收割者走过的地形变成献祭池（收割者是飞行单位，天然不被献祭池吞）。
 */
import type { TerrainDef } from '../../terrain-defs.ts';
import type { UnitTypeDef } from '../../types.ts';
import { CONTAINMENT_ID } from '../constants.ts';
import { REAPER_AI_PROFILE_ID } from './ai.ts';

/** 地形 id */
export const SACRIFICE_POOL = 'sacrifice-pool';

/** 地形能力 id：挂在献祭池地形上的「献祭」能力（回合结束吞地面单位 / 数回合扩散 / 出收割者） */
export const SACRIFICE_POOL_ABILITY = 'sacrifice-pool-harvest';
/** 异常场能力 id（2026-12-22）：献祭池这个地形的「不被别人改掉」——信息深度 100 */
export const SACRIFICE_POOL_ANOMALY_FIELD = 'sacrifice-pool-anomaly-field';
/** 异常场的信息深度：100（用户 2026-12-22 定） */
export const SACRIFICE_POOL_ANOMALY_DEPTH = 100;

/** 「收割者」兵种 id */
export const REAPER = 'reaper';
/** 「收割者」走过的地形：能力 id（挂在兵种 abilities 上，经单位钩子改地形）——见 hooks.ts 的说明 */
export const REAPER_TRAIL_ABILITY = 'reaper-trail';

/** 连续多少回合没杀人 → 扩散 1 格 */
export const SACRIFICE_EXPAND_AFTER = 3;
/** 连续多少回合没杀人 → 生成收割者 */
export const SACRIFICE_REAPER_AFTER = 9;

/** 格子沙盒：这一片献祭池连续几回合没杀人（存在片的代表格上，见 hooks.ts） */
export const SACRIFICE_IDLE_KEY = 'sacrifice:idle';

/** 献祭池的地形定义：能走（地面+水上都能站），其余数值照平原（作者没说就照平原） */
export const SACRIFICE_POOL_DEF: TerrainDef = {
  id: SACRIFICE_POOL,
  name: '献祭池',
  cost: 1,
  def: 0,
  height: 0,
  vision: 0,
  char: 'Z',
  note: '血红之地。',
  boards: ['earth'],
  owner: CONTAINMENT_ID,
  surface: true,
  passage: 'both',
  /* 行为写在挂上来的地形能力里（路 2：`AbilityDef` 写 mount:'terrain' + `TerrainDef.abilities`） */
  abilities: [SACRIFICE_POOL_ABILITY, SACRIFICE_POOL_ANOMALY_FIELD],
  /* 收容物标识（2026-12-22）：和「收割者」兵种写同一个值 → 同一只收容物的多种形态 */
  traits: { 'containment:anomaly': 'sacrifice-pool' },
};

/**
 * 「收割者」的兵种定义：**纯数值怪**（对标奇想包邪龙王的基础数值；魔攻/魔抗/元素这些核心引擎
 * 没有的属性和技能不要），只多一条「走过的地形变成献祭池」的能力（`REAPER_TRAIL_ABILITY`，
 * 见 hooks.ts 的 `onUnitStep` —— 不走能力钩子，因为它是"改地形"不是"改数值"）。
 *
 * 邪龙王基础数值（`src/core/fantasy/packs.ts`）：cost 700 / move 2 / atk 40 / armor 8 /
 * maxHp 190 / range 4 / vision 11。**收割者是飞行单位**（`layer: 'air'` + `flight: true`，
 * 2026-12-22 用户定）：空中层 → 献祭池吞地面单位管不到它，不需要「收割者豁免」特判；
 * 它照样会把走过的地形变成献祭池。
 */
export const REAPER_DEF: UnitTypeDef = {
  id: REAPER,
  name: '收割者',
  short: '割',
  era: 1,
  category: 'combat',
  cost: 0,
  move: 2,
  atk: 40,
  armor: 8,
  maxHp: 190,
  range: 4,
  burst: 1,
  splash: 0,
  vision: 11,
  /* 2026-12-22 用户：收割者改成飞行单位（空中层），这样它走过献祭池时天然不受「献祭池吞地面单位」
   * 影响——不用再特判「收割者豁免」；同时它还是会把走过的地形变成献祭池。 */
  layer: 'air',
  flight: true,
  summonedOnly: true,
  aiAutonomy: 1,
  aiProfile: REAPER_AI_PROFILE_ID,
  seat: {},
  traits: { 'containment:anomaly': 'sacrifice-pool' },
};
