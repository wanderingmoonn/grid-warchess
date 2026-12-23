/**
 * 第七只收容物「巨型海鳗」的兵种数据与 id 常量（2026-12-20 作者定）。
 * 设计：`docs/DESIGN-CONTAINMENT-7TH-2026-12-20.md`。
 *
 * 数值（作者定）：生命 1,000,000 / 护甲 300 / 攻击 500 × 2 段 / 射程 3 / 溅射 3 /
 *   移动 6 / 视野 10 / 占地 3×3（9 格）/ 超感知 / 超速恢复（每回合初回满 + 死亡原地满血复活）。
 * 光环：记忆修改光环（半径 3，海鳗回合初，把光环内非收容物单位的阵营改成
 *   现存其它非收容物阵营之一或新建阵营——不改收容物阵营、也不把普通单位改成收容物阵营）、
 *   恐惧光环（半径 3：在光环内的单位在自己回合开始时自动远离海鳗，逐格走；不影响攻击和反击；
 *   不豁免收容物阵营，收容物照样会被驱赶）。
 * 层：动态——全身在水/深水 → 水下层；有浅水或陆地 → 普通层。
 * 不可造（summonedOnly）；生成时认领独立席位 `@giant-eel`（席位带收容物标记）。
 */
import type { UnitTypeDef } from '../../types.ts';
import { SUPER_SENSE } from '../common/abilities/super-sense.ts';

/** 兵种 id（作者定） */
export const EEL = 'giant-eel';

/** 席位 id（收容物独立席位） */
export const EEL_SEAT = '@giant-eel';

/** 能力 id */
export const EEL_MEMORY_AURA = 'eel-memory-aura';   // 记忆修改光环
/** 记忆修改光环（换阵营）的信息深度（117） */
export const EEL_MEMORY_AURA_DEPTH = 117;
export const EEL_FEAR_AURA = 'eel-fear-aura';       // 恐惧光环
/** 恐惧光环的信息深度（45） */
export const EEL_FEAR_AURA_DEPTH = 45;
export const EEL_REGENERATE = 'eel-regenerate';     // 超速恢复
export const EEL_AMPHIBIOUS = 'eel-amphibious';     // 两栖：水陆都能待（不是单独的词条，只给引擎放行地形）

/** 光环半径（作者定：两个都是 3） */
export const EEL_AURA_RADIUS = 3;


/**
 * 觅食间隔（作者 2026-12-20 明确：**按轮 `s.round` 算、不是行动序号 `s.turn`**）：
 * 每 10~20 轮（一圈 = 所有席位各走一次）才随机觅食一次；平时在栖息地里休息、
 * 谁靠近都不主动攻击。
 */
export const EEL_FORAGE_MIN = 20;
export const EEL_FORAGE_MAX = 40;
/** 每次觅食要击杀的单位数（作者定：3） */
export const EEL_FEEDING_KILLS = 3;
export const EEL_FORAGE_KILLS = EEL_FEEDING_KILLS;

/** 兵种定义 */
export const EEL_DEF: UnitTypeDef = {
  id: EEL,
  name: '巨型海鳗',
  short: '鳗',
  era: 1,
  category: 'combat',
  cost: 0,
  move: 6,
  atk: 500,
  armor: 300,
  maxHp: 1000000,
  range: 3,
  burst: 2,
  splash: 3,
  vision: 10,
  footprint: 3,
  summonedOnly: true,
  aiAutonomy: 1,
  aiProfile: 'eel-stalk',
  seat: {},
  /* 收容物标识（2026-12-22 R4 / B 步）：同一只收容物的不同形态写同一个 id（扫描/放出处认这个） */
  traits: { 'containment:anomaly': 'giant-eel' },
  abilities: [SUPER_SENSE, EEL_AMPHIBIOUS, EEL_MEMORY_AURA, EEL_FEAR_AURA, EEL_REGENERATE],
};
