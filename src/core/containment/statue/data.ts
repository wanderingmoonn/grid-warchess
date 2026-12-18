/**
 * 第一只收容物「雕像」的**兵种数据**（数值/字段）与 id 常量。
 *
 * 数值（作者 2026-12-16 定）：血 100 / 甲 100 / 攻 150 / 移 8 / 射 1 / 视 9 / 攻击 1 次。
 * `summonedOnly: true`：只能由关卡生成，不进货架、不进选卡池、AI 不采购。
 * `canHitAllies: true`：可以攻击自己人（不分敌我）。
 *
 * 能力 id（`STATUE_GAZE` / `STATUE_DUST_ABILITY`）也在本文件：它们是**雕像专属**
 * 的能力（凝视、粉末雨）。「超感知」（`SUPER_SENSE`）是包内共用能力，住在
 * `../common/abilities/super-sense.ts`。
 */
import type { UnitTypeDef } from '../../types.ts';
import { SUPER_SENSE } from '../common/abilities/super-sense.ts';

/** 雕像的兵种 id */
export const STATUE = 'statue';

/** 「被注视停住」（id `statue-gaze`）的能力 id。 */
export const STATUE_GAZE = 'statue-gaze';

/** 「粉末雨」的兵种能力 id（2026-12-17 00:43 用户）：雕像被打碎时散落的粉末。 */
export const STATUE_DUST_ABILITY = 'statue-dust';

/** 雕像的兵种定义 */
export const STATUE_DEF: UnitTypeDef = {
  id: STATUE,
  name: '雕像',
  short: '像',
  era: 1,
  category: 'combat',
  cost: 0,
  move: 8,
  atk: 150,
  armor: 100,
  maxHp: 100,
  range: 1,
  burst: 1,
  vision: 9,
  summonedOnly: true,
  // 友伤（2026-12-16，粉末雨 P2）：雕像可以攻击自己人
  canHitAllies: true,
  aiAutonomy: 1,
  aiProfile: 'statue-stalk',
  abilities: [STATUE_GAZE, SUPER_SENSE, STATUE_DUST_ABILITY],
};
