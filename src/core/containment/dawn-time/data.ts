/**
 * 第 11 只收容物「破晓之时」（R4 / D2，世界规则型）的常量 + 兵种定义。
 *
 * 规则（作者 2026-12-24 定）：
 *   · 每个阵营**自己的回合开始时**，这一方**脚下那格不和「非废墟的城市 / 建筑单位」重合**
 *     的单位，受到**最大生命 50% 的无视护甲伤害**；
 *   · 一旦因此死亡 → 原地生成 1 只「凝胶团块」（破晓之时阵营）；
 *   · 伤害带能力 `dawn-time-strike`（信息深度 99）参与信息深度裁决；
 *   · 凝胶团块免疫「破晓之时」的这条伤害（它自己带能力 `dawn-born`「破晓造物」）；
 *   · 凝胶团块：地面单位，血 100 / 攻 100 / 甲 100 / 移 2 / 射 2 / 视 8；
 *     优先打建筑和城市，没有建筑/城市时打单位；独立席位 `@dawn-time`。
 *
 * 本模块挂在 `CONTAINMENT_SUB_RULES`（子条目，`Expansion` 同形状）——**只有世界规则型**
 * 走子条目；它带一个兵种（凝胶团块）和一个单兵 AI。
 */
import type { UnitTypeDef } from '../../types.ts';
import { CONTAINMENT_ID } from '../constants.ts';

/** 子条目 / 收容物 id */
export const DAWN_TIME = 'dawn-time';

/** 造成 50% 生命伤害的能力 id（`sourceAbility` 用） */
export const DAWN_TIME_ABILITY = 'dawn-time-strike';
/** 信息深度：99（作者 2026-12-24 定） */
export const DAWN_TIME_DEPTH = 99;

/** 「破晓造物」能力 id：凝胶团块带它 → 免疫 `dawn-time-strike` 的伤害 */
export const DAWN_BORN_ABILITY = 'dawn-born';
/** 「破晓造物」的信息深度（用来和伤害方比：比 dawn-time 的 99 更深 → 免疫） */
export const DAWN_BORN_DEPTH = 100;

/** 「凝胶团块」兵种 id */
export const GEL = 'gel-lump';
/** 「凝胶团块」的独立席位 */
export const DAWN_TIME_SEAT_KEY = '@dawn-time';
export const DAWN_TIME_SEAT_NAME = '破晓之时';
/** 凝胶团块的单兵 AI profile id */
export const GEL_AI_PROFILE_ID = 'gel-lump';

/** 「凝胶团块」兵种定义（数值作者 2026-12-24 定：血 100 / 攻 100 / 甲 100 / 移 2 / 射 2 / 视 8） */
export const GEL_DEF: UnitTypeDef = {
  id: GEL,
  name: '凝胶团块',
  short: '胶',
  era: 1,
  category: 'combat',
  cost: 0,
  move: 2,
  atk: 100,
  armor: 100,
  maxHp: 100,
  range: 2,
  burst: 1,
  splash: 0,
  vision: 8,
  summonedOnly: true,
  aiAutonomy: 1,
  aiProfile: GEL_AI_PROFILE_ID,
  seat: { key: DAWN_TIME_SEAT_KEY, name: DAWN_TIME_SEAT_NAME },
  abilities: [DAWN_BORN_ABILITY],
  /* 归并到「破晓之时」这只收容物名下（和献祭池+收割者、鸡人+卵一个做法） */
  traits: { 'containment:anomaly': DAWN_TIME },
};

/** 兼容导出：外来代码可能从这里取包的 id */
export { CONTAINMENT_ID };
