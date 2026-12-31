/**
 * 第 11 只收容物「破晓之时」（R4 / D2，世界规则型）的常量 + 兵种定义。
 *
 * 规则（作者 2026-12-24 定）：
 *   · 每个阵营**自己的回合开始时**，这一方**脚下那格不和「非废墟的城市 / 建筑单位」重合**
 *     的单位，受到**最大生命 50% 的无视护甲伤害**（能力「破晓之光」，信息深度 99）——
 *     这 50% 的来源是「破晓之光」，它可以被「破晓造物」免疫，也能被现实稳定光环无效化；
 *   · 因此死亡 → 原地生成 1 只「凝胶团块」（破晓之时阵营）；
 *   · 凝胶团块自带能力：「破晓造物」「破晓的同化」「破晓的呼唤」（见 abilities.ts）；
 *   · 凝胶团块击杀的非建筑单位 → 原地生成 1 只凝胶团块（能力「破晓的同化」，深度 98）；
 *   · 破晓之时阵营的回合开始时 → 在场上随机陆地生成 1 只凝胶团块（能力「破晓的呼唤」，深度 99）；
 *     不会长在非收容物阵营的「可攻击范围」里（视野并集 ∩ 射程并集）；
 *   · 凝胶团块：地面单位，血 **300** / 攻 100 / 甲 **15** / 移 2 / 射 1 / 视 8（2026-12-24 定、2026-12-31 射程改 1）；
 *     优先打建筑和城市，没有建筑/城市时打单位；独立席位 `@dawn-time`。
 *
 * 本模块挂在 `CONTAINMENT_SUB_RULES`（子条目，`Expansion` 同形状）——**只有世界规则型**走子条目。
 */
import type { UnitTypeDef } from '../../types.ts';
import { CONTAINMENT_ID } from '../constants.ts';

/** 子条目 / 收容物 id */
export const DAWN_TIME = 'dawn-time';

/** 「破晓之光」能力 id（50% 生命伤害的 `sourceAbility`；2026-12-24 由「破晓之时」改名而来） */
export const DAWN_TIME_ABILITY = 'dawn-time-strike';
/** 信息深度：99（作者 2026-12-24 定） */
export const DAWN_TIME_DEPTH = 99;

/** 「破晓造物」能力 id：凝胶团块带它 → 免疫 `dawn-time-strike` 的伤害 */
export const DAWN_BORN_ABILITY = 'dawn-born';
/** 「破晓造物」的信息深度（用来和伤害方比：比 dawn-time 的 99 更深 → 免疫） */
export const DAWN_BORN_DEPTH = 100;

/** 「破晓的同化」能力 id：凝胶团块击杀的非建筑单位 → 原地生成凝胶团块（信息深度 98） */
export const DAWN_ASSIMILATE_ABILITY = 'dawn-assimilate';
export const DAWN_ASSIMILATE_DEPTH = 98;

/** 「破晓的呼唤」能力 id：破晓之时阵营回合开始时，在场随机陆地生成 1 只凝胶团块（信息深度 99）；不刷在非收容物阵营的可攻击范围里 */
export const DAWN_CALL_ABILITY = 'dawn-call';
export const DAWN_CALL_DEPTH = 99;

/** 「凝胶团块」兵种 id */
export const GEL = 'gel-lump';
/** 「凝胶团块」的独立席位 */
export const DAWN_TIME_SEAT_KEY = '@dawn-time';
export const DAWN_TIME_SEAT_NAME = '破晓之时';
/**
 * 破晓之时阵营的颜色（席位 `Seat.color`，作者 2026-12-24 晚定：「肉色」）。
 * 取 `#e8b89a`（浅肉粉：深色底上不发灰，也不和 A 的 `#a64b40`、烤面包机的 `#c98a45` 撞）。
 */
export const DAWN_TIME_SEAT_COLOR = '#e8b89a';
/** 凝胶团块的单兵 AI profile id */
export const GEL_AI_PROFILE_ID = 'gel-lump';

/** 「凝胶团块」兵种定义（数值作者 2026-12-24 定：血 300 / 攻 100 / 甲 15 / 移 2 / 视 8；射程 2026-12-31 从 2 改 1） */
export const GEL_DEF: UnitTypeDef = {
  id: GEL,
  name: '凝胶团块',
  short: '胶',
  era: 1,
  category: 'combat',
  cost: 0,
  move: 2,
  atk: 100,
  armor: 15,
  maxHp: 300,
  range: 1,
  burst: 1,
  splash: 0,
  vision: 8,
  summonedOnly: true,
  aiAutonomy: 1,
  aiProfile: GEL_AI_PROFILE_ID,
  seat: { key: DAWN_TIME_SEAT_KEY, name: DAWN_TIME_SEAT_NAME },
  abilities: [DAWN_BORN_ABILITY, DAWN_ASSIMILATE_ABILITY, DAWN_CALL_ABILITY],
  /* 归并到「破晓之时」这只收容物名下（和献祭池+收割者、鸡人+卵一个做法） */
  traits: { 'containment:anomaly': DAWN_TIME },
};

/** 兼容导出：外来代码可能从这里取包的 id */
export { CONTAINMENT_ID };
