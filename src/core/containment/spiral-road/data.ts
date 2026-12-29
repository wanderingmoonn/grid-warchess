/**
 * 第 8 只收容物「螺旋路」的常量与地形定义。
 *
 * 地形型收容物（没有兵种）：一只收容物 = 一块地形 + 一条异常效应。
 * 数值**照平原**（cost 1 / def 0 / height 0 / vision 0）——除了异常效应以外没有任何不同。
 */
import type { TerrainDef } from '../../terrain-defs.ts';
import { CONTAINMENT_ID } from '../constants.ts';

/** 地形 id（就是 `Terrain` 字符串） */
export const SPIRAL_ROAD = 'spiral-road';

/** 异常效应：每在螺旋路上走满这么多格触发一次（各自计数，触发后清 0 重数）——用户改成 7 */
export const SPIRAL_TRIGGER_STEPS = 7;

/** custom 键：单位的高度修正（步数 × 方向） */
export const SPIRAL_HEIGHT_KEY = 'spiral:height';
/** custom 键：在螺旋路上累计走满了几格（到 SPIRAL_TRIGGER_STEPS 触发、清 0） */
export const SPIRAL_STEPS_KEY = 'spiral:steps';
/** custom 键：上一次判的方向（+1 逆时针 / -1 顺时针 / 0 无）——跨中心那一步沿用它 */
export const SPIRAL_LAST_DIR_KEY = 'spiral:lastDir';

/**
 * 螺旋路的地形定义：**数值、美术、通行、板块全部照平原**（cost 1 / def 0 / height 0 /
 * vision 0 / `passage: 'ground'` / `boards: ['earth']` / 不写 `color`、不写 `info`）。
 * 除了名字和单字（`S`）外，和 `plain` 一模一样——异常效应由 `hooks.ts` 的 `onUnitStep` 做。
 * `owner` 用本包 id（`terrainTableFor` 按包并表）。
 */
/** 异常场能力 id：螺旋路这个地形的「不被别人改掉」——信息深度 1000 */
export const SPIRAL_ROAD_ANOMALY_FIELD = 'spiral-road-anomaly-field';
/** 异常场的信息深度：1000（用户定——比献祭池的 100 深） */
export const SPIRAL_ROAD_ANOMALY_DEPTH = 1000;
/** 螺旋路自己的「特殊机制」能力 id（高度/触发/离开都归它，好做信息深度比较；2026-12-24 晚作者定名「螺旋路」） */
export const SPIRAL_ROAD_ABILITY = 'spiral-road-anomaly';
/** 「螺旋路」能力的信息深度：10（作者 2026-12-24 晚定）——触发召唤时当来源能力比深度 */
export const SPIRAL_ROAD_DEPTH = 10;

export const SPIRAL_ROAD_DEF: TerrainDef = {
  id: SPIRAL_ROAD,
  name: '螺旋路',
  cost: 1,
  def: 0,
  height: 0,
  vision: 0,
  char: 'S',
  note: `逆时针走使高度上升、顺时针走使高度下降，每走满 ${SPIRAL_TRIGGER_STEPS} 格放出未进场的收容物。`,
  boards: ['earth'],
  owner: CONTAINMENT_ID,
  surface: true,
  passage: 'ground',
  abilities: [SPIRAL_ROAD_ABILITY, SPIRAL_ROAD_ANOMALY_FIELD],
};
