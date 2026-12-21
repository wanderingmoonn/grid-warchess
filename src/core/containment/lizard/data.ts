/**
 * 第四只收容物「不灭孽蜥」的兵种数据与 id 常量（2026-12-17）。
 *
 * 数值（作者 15:42 定）：生命 20 / 护甲 1 / 攻击 10 / 射程 1 / 视野 2 / 移动力 2 / 溅射 0 / 攻击次数 1。
 * 不可造（`summonedOnly`）；生成时认领独立席位 `@immortal-lizard`（同类同席不互打、别的席位是敌人）
 * → 不用 `uncontrolled` / `canHitAllies` 补丁（2026-12-19 清掉）。
 * 能力「无限适应」（`lizard-adapt`）的九条成长后续步骤接到各钩子上。
 */
import type { UnitTypeDef } from '../../types.ts';

/** 兵种 id */
export const LIZARD = 'immortal-lizard';

/** 能力 id */
export const LIZARD_ADAPT = 'lizard-adapt';

/** 兵种定义 */
export const LIZARD_DEF: UnitTypeDef = {
  id: LIZARD,
  name: '不灭孽蜥',
  short: '蜥',
  era: 1,
  category: 'combat',
  cost: 0,
  move: 2,
  atk: 10,
  armor: 1,
  maxHp: 20,
  range: 1,
  burst: 1,
  splash: 0,
  vision: 2,
  summonedOnly: true,
  aiAutonomy: 1,
  aiProfile: 'lizard-stalk',
  seat: {},
  /* 收容物标识（2026-12-22 R4 / B 步）：同一只收容物的不同形态写同一个 id（扫描/放出处认这个） */
  traits: { 'containment:anomaly': 'immortal-lizard' },
  abilities: [LIZARD_ADAPT],
};
