/**
 * 螺旋路 · 能力定义（2026-12-22 用户：这两种地形收容物也要有自己的能力，好做信息深度比较）。
 *
 *   · 「异常效应」（`spiral-road-anomaly`）：螺旋路自己的特殊机制——逆时针走高度 +1、
 *     顺时针 −1；每走满 10 格放出未进场的收容物并让相邻随机一格变成螺旋路；离开清零。
 *     效果在 `hooks.ts`（`spiralUnitStep`）跑，这里做词条声明（规则书/地形卡能查到）。
 *   · 「异常场」（`spiral-road-anomaly-field`）：**这块地形不会被别的东西改掉**。
 *     某条机制要改这格地形时先问它：改地形那条能力的信息深度比 1000 浅 → 拒绝；
 *     比 1000 深 → 放行。信息深度 **1000**（用户 2026-12-22 定）。
 */
import type { AbilityDef } from '../../abilities.ts';
import { anomalyFieldDef, SPIRAL_ROAD_ANOMALY_FIELD } from '../common/abilities/anomaly-field.ts';
import { SPIRAL_ROAD_ABILITY, SPIRAL_ROAD_ANOMALY_DEPTH } from './data.ts';

/** 螺旋路自己的特殊机制（词条声明；效果在 hooks.ts 的 onUnitStep / unitHeightAdjust 里） */
export const SPIRAL_ROAD_EFFECT_DEF: AbilityDef = {
  id: SPIRAL_ROAD_ABILITY,
  name: '异常效应',
  summary:
    '地面单位在螺旋路上逆时针每走 1 格高度 +1、顺时针每走 1 格高度 −1；每走满 10 格放出一种未进场的收容物，并让这一片螺旋路相邻的随机一格变成螺旋路；离开螺旋路后高度与计数清零。飞行单位不受影响。',
  group: 'attack',
  mount: 'terrain',
};

/** 异常场：这个地形不被别人改掉（深度 1000） */
export const SPIRAL_ROAD_ANOMALY_FIELD_DEF: AbilityDef = anomalyFieldDef(
  SPIRAL_ROAD_ANOMALY_FIELD,
  '异常场',
  '这块地形不会被别的机制改掉：要改它的那条能力，信息深度必须比 1000 更深。',
  SPIRAL_ROAD_ANOMALY_DEPTH,
);

export const SPIRAL_ROAD_ABILITIES: AbilityDef[] = [SPIRAL_ROAD_EFFECT_DEF, SPIRAL_ROAD_ANOMALY_FIELD_DEF];
