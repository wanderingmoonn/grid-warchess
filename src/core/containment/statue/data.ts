/**
 * 第一只收容物「雕像」的**兵种数据**（数值/字段）与 id 常量。
 *
 * 数值（作者 2026-12-16 定）：血 100 / 甲 100 / 攻 150 / 移 8 / 射 1 / 视 9 / 攻击 1 次。
 * `summonedOnly: true`：只能由关卡生成，不进货架、不进选卡池、AI 不采购。
 * 雕像生成的随机席 `@statue` 就是它自己的阵营：同类同席永不互打，别的席位都是敌人——
 * 不用「友伤」补丁（2026-12-19 清掉）。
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

/** 「状态抗性」的兵种能力 id（2026-12-19 用户）：抵抗一切状态施加（正面/负面、自己/别人都挡）。 */
export const STATUE_STATUS_RESIST = 'statue-status-resist';

/** 「掠过」（2026-12-22 用户）：像奇想「跳跃」那样掠过水面/不可通行地形——但只是路过、不能停在上面。 */
export const STATUE_LEAP = 'statue-leap';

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
  aiAutonomy: 1,
  aiProfile: 'statue-stalk',
  seat: { name: '雕像' },
  /* 收容物标识（2026-12-22 R4 / B 步）：同一只收容物的不同形态写同一个 id（扫描/放出处认这个） */
  traits: { 'containment:anomaly': 'statue' },
  abilities: [STATUE_GAZE, SUPER_SENSE, STATUE_DUST_ABILITY, STATUE_STATUS_RESIST, STATUE_LEAP],
};
