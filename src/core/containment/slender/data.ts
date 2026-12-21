/**
 * 第六只收容物「瘦长鬼影」的兵种数据与 id 常量（2026-12-19 作者定）。
 *
 * 数值：生命 200 / 护甲 10 / 攻击 60 / 攻击次数 4 / 射程 1（近战）/ 移动 4（基础）/
 *       视野 1（很小、无溅射）。作者原话：「攻击力很高，攻击次数很高，视野很小」。
 * 能力：
 *   · 「注视·记恨」（slender-gaze）：任何敌对单位的实际视野罩住它 → 记住那个单位
 *     （custom['slender:targets']，按被看到的顺序排队）；谁先被看到谁先死；
 *   · 「步影随形」（slender-stride）：移动力按离目标距离加成（每 3 格 +1，永不封顶）；
 *     能穿所有地形（含海洋/深水）与敌军（terrainPhase + passThrough）；与目标直线连线上挡路的顺手打掉；
 *   · 「不死之身」（slender-immortal）：锁血——永远一直锁、任何掉血都免掉；信息深度 1000
 *     （常规穿甲/破甲都比它浅，直接无效）；
 *   · 没有目标时在相邻 2 格来回挪（只是 AI 行为，不是词条，不挂能力表）。
 *
 * 不可造（summonedOnly）；生成时认领独立席位 `@slender`：同类同席不互打，别席都是敌人。
 */
import type { UnitTypeDef } from '../../types.ts';

/** 兵种 id */
export const SLENDER = 'slender-man';

/** 能力 id */
export const SLENDER_GAZE = 'slender-gaze';         // 被看到 → 记仇
export const SLENDER_STRIDE = 'slender-stride';     // 距离加速 + 穿地形 + 打直线挡路
export const SLENDER_IMMORTAL = 'slender-immortal'; // 锁血（信息深度 1000）
export const SLENDER_ESCALATE = 'slender-escalate'; // 对同一目标，每次基础攻击力翻倍；换目标回到基础
// 「无视」已并入「记恨」（2026-12-20 作者定）：不再单独是一条能力，常量只留着做名字索引
export const SLENDER_IGNORE = 'slender-ignore';

/** 锁血的信息深度（作者 2026-12-19：1000 —— 常规穿甲伤害也直接无效） */
export const SLENDER_IMMORTAL_DEPTH = 1000;

/** 距离加成的步长：每离目标 3 格 +1 移动（作者定） */
export const SLENDER_STRIDE_STEP = 3;

/** 兵种定义 */
export const SLENDER_DEF: UnitTypeDef = {
  id: SLENDER,
  name: '瘦长鬼影',
  short: '影',
  era: 1,
  category: 'combat',
  cost: 0,
  move: 4,
  atk: 60,
  armor: 10,
  maxHp: 200,
  range: 1,
  burst: 4,
  splash: 0,
  vision: 1,
  summonedOnly: true,
  aiAutonomy: 1,
  aiProfile: 'slender-stalk',
  seat: {},
  /* 收容物标识（2026-12-22 R4 / B 步）：同一只收容物的不同形态写同一个 id（扫描/放出处认这个） */
  traits: { 'containment:anomaly': 'slender-man' },
  abilities: [SLENDER_GAZE, SLENDER_STRIDE, SLENDER_IMMORTAL, SLENDER_ESCALATE],
};
