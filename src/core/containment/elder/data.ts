/**
 * 第三只收容物「恐怖老人」的兵种数据与 id 常量（2026-12-17）。
 *
 * 数值（作者 13:42 定）：生命 130 / 护甲 100 / 攻击 30 / 移动 3 / 射程 2 / 溅射 1 / 视野 5。
 * 能力：超感知（包内共用）+ 恐怖老人专属（穿墙 / 衰朽 / 捕猎 / 复苏 / 回归）。
 * `summonedOnly`（不可造）；生成时认领独立席位 `@horror-elder`（同类同席不互打、别的席位是敌人）
 * → 不用 `uncontrolled` / `canHitAllies` 补丁（2026-12-19 清掉）。
 */
import type { UnitTypeDef } from '../../types.ts';

/** 恐怖老人的兵种 id */
export const ELDER = 'horror-elder';

/** 恐怖老人的能力 id */
export const ELDER_PHASE = 'elder-phase';       // 穿墙（穿敌军 + 穿陆地地形，陆地移动消耗 1）
export const ELDER_DECAY = 'elder-decay';       // 攻击附带「衰朽」
export const ELDER_HUNT = 'elder-hunt';         // 主动技能「捕猎」
export const ELDER_REVIVE = 'elder-revive';     // 「复苏」
export const ELDER_RETURN = 'elder-return';     // 主动技能「回归」
export const ELDER_AURA = 'elder-aura';         // 衰朽光环：半径 2 内不分敌我（非自己）每回合 +2 层衰朽（2026-12-17 作者）

/** 恐怖老人的兵种定义 */
export const ELDER_DEF: UnitTypeDef = {
  id: ELDER,
  name: '恐怖老人',
  short: '老',
  era: 1,
  category: 'combat',
  cost: 0,
  move: 3,
  atk: 30,
  armor: 100,
  maxHp: 130,
  range: 2,
  burst: 2, // 攻击次数 2（作者 2026-12-17 14:25）
  splash: 1,
  vision: 5,
  summonedOnly: true,
  aiAutonomy: 1,
  aiProfile: 'elder-stalk',
  seat: {},
  /* 收容物标识（2026-12-22 R4 / B 步）：同一只收容物的不同形态写同一个 id（扫描/放出处认这个） */
  traits: { 'containment:anomaly': 'horror-elder' },
  abilities: [ELDER_PHASE, ELDER_DECAY, ELDER_HUNT, ELDER_REVIVE, ELDER_RETURN, ELDER_AURA, 'super-sense'],
};
