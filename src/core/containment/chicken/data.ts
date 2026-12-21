/**
 * 第五只收容物「否决人类」（俗称**鸡人**）的兵种数据与 id 常量（2026-12-19 作者定）。
 *
 * 鸡人：生命 75（2026-12-19 晚从 53 上调）/ 护甲 5 / 攻击 20 × 4 段 / 射程 1（近战）/ 移动 5 / 视野 6 / 无溅射。
 *   —— 对标本体时代 5 的突击队（49/5/53/移3/射4/视5），但跑得更快、近战多段。
 * 卵：生命 100 / 护甲 40 / 每自己方回合回血 10 / 移动 0 / 0 攻 0 射程 / 免疫负面。
 *   —— **是单位不是建筑**：`category: 'combat'` + `move: 0`（作者 2026-12-19 确认）。
 *      核心不会把 move:0 自动归成建筑；movePower 开头 `if (base <= 0) return 0` 让它永远走不动，
 *      而 category 不是 building 所以面板是战斗单位、挡路不分敌我、会被敌方当目标打。
 * 不可造（`summonedOnly`）；生成时认领独立席位 `@chicken-human`（鸡人和卵同席，别席都是敌人）。
 */
import type { UnitTypeDef } from '../../types.ts';

/** 鸡人的兵种 id */
export const CHICKEN = 'chicken-human';

/** 卵的兵种 id */
export const CHICKEN_EGG = 'chicken-egg';

/** 能力 id */
export const CHICKEN_LAY = 'chicken-lay';         // 产卵：每 3 自己方回合在相邻空格产一枚卵
export const CHICKEN_HATCH = 'chicken-hatch';     // 孵化：卵每 3 自己方回合孵出一只鸡人
export const CHICKEN_LEAVE_EGG = 'chicken-leave-egg'; // 亡语：鸡人死亡立刻原地留下一枚卵
export const CHICKEN_EGG_SHELL = 'chicken-egg-shell'; // 卵：免疫负面状态
export const CHICKEN_EGG_REGEN = 'chicken-egg-regen'; // 每自己方回合回血 10（卵和否决人类本体都有）
// 「警戒 / 护巢」「离巢扩散」是单兵 AI 的行为（见 ai.ts），不是能力词条，也不进规则书特性列。

/** 鸡人的兵种定义 */
export const CHICKEN_DEF: UnitTypeDef = {
  id: CHICKEN,
  name: '否决人类',
  short: '否',
  era: 1,
  category: 'combat',
  cost: 0,
  move: 5,
  atk: 20,
  armor: 5,
  maxHp: 75,
  range: 1,
  burst: 4,
  splash: 0,
  vision: 6,
  summonedOnly: true,
  aiAutonomy: 1,
  aiProfile: 'chicken-stalk',
  seat: { key: '@chicken-human', name: '否决人类' },
  /* 否决人类与卵是同一只收容物的两种形态（2026-12-22 R4 / B 步）：同一个 anomaly 标识 */
  traits: { 'containment:anomaly': 'chicken-human' },
  abilities: [CHICKEN_LAY, CHICKEN_LEAVE_EGG, CHICKEN_EGG_REGEN],
};

/** 卵的兵种定义 */
export const CHICKEN_EGG_DEF: UnitTypeDef = {
  id: CHICKEN_EGG,
  name: '卵',
  short: '卵',
  era: 1,
  category: 'combat',
  cost: 0,
  move: 0,
  atk: 0,
  armor: 40,
  maxHp: 100,
  range: 0,
  burst: 1,
  splash: 0,
  vision: 0,
  summonedOnly: true,
  // 卵和鸡人**同一席**（`@chicken-human`，2026-12-19）：卵不另开一席，而是并进鸡人那一席
  //（同席 = 同队、不互打）。席位名用正式名「否决人类」：席名的名字只在第一次开席时定，
  // 卵可能比鸡人先生出来。
  seat: { key: '@chicken-human', name: '否决人类' },
  traits: { 'containment:anomaly': 'chicken-human' },
  abilities: [CHICKEN_HATCH, CHICKEN_EGG_SHELL, CHICKEN_EGG_REGEN],
};
