/**
 * 螺旋路 · 能力定义。
 *
 *   · 「异常效应」（`spiral-road-anomaly`）：螺旋路自己的特殊机制——逆时针走高度 +1、
 *     顺时针 −1；每走满 7 格放出未进场的收容物并让相邻随机一格变成螺旋路；离开清零。
 *     效果在 `hooks.ts`（`spiralUnitStep`）跑，这里做词条声明（规则书/地形卡能查到）。
 *   · 「异常场」（`spiral-road-anomaly-field`）：**这块地形不会被别的东西改掉**。
 *     某条机制要改这格地形时先问它：改地形那条能力的信息深度比 1000 浅 → 拒绝；
 *     比 1000 深 → 放行。信息深度 **1000**（用户定）。
 */
import type { AbilityDef } from '../../abilities.ts';
import { anomalyFieldDef, SPIRAL_ROAD_ANOMALY_FIELD } from '../common/abilities/anomaly-field.ts';
import { SPIRAL_ROAD_ABILITY, SPIRAL_ROAD_ANOMALY_DEPTH, SPIRAL_ROAD_DEPTH } from './data.ts';

/**
 * 「螺旋路」能力（2026-12-24 晚作者定：把螺旋路的机制做成这条能力，名字就叫「螺旋路」、深度 10）。
 * 词条声明在这里；效果在 hooks.ts 的 onUnitStep / unitHeightAdjust 里跑。
 * 深度 10 的用处：螺旋路触发召唤时，它是「是哪条能力在召唤」的来源能力——落点被现实稳定光环
 * 覆盖时，深度 (< 锚当前深度) 会被稳定锚无效化。
 */
export const SPIRAL_ROAD_EFFECT_DEF: AbilityDef = {
  id: SPIRAL_ROAD_ABILITY,
  name: '螺旋路',
  summary:
    '地面单位在螺旋路上逆时针每走 1 格高度 +1、顺时针每走 1 格高度 −1；每走满 7 格放出一种未进场的收容物，并让这一片螺旋路相邻的随机一格变成螺旋路；离开螺旋路后高度与计数清零。飞行单位不受影响。',
  group: 'attack',
  mount: 'terrain',
  infoDepth: SPIRAL_ROAD_DEPTH,
};

/** 异常场：这个地形不被别人改掉（深度 1000） */
export const SPIRAL_ROAD_ANOMALY_FIELD_DEF: AbilityDef = anomalyFieldDef(
  SPIRAL_ROAD_ANOMALY_FIELD,
  '异常场',
  '这块地形不会被别的机制改掉：要改它的那条能力，信息深度必须比 1000 更深。',
  SPIRAL_ROAD_ANOMALY_DEPTH,
);

export const SPIRAL_ROAD_ABILITIES: AbilityDef[] = [SPIRAL_ROAD_EFFECT_DEF, SPIRAL_ROAD_ANOMALY_FIELD_DEF];
