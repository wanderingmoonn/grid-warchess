/**
 * 第 13 只收容物「世界上最锋利的法棍」（2026-12-22 R4 / C 步：物品型收容物，四件里第二只）。
 *
 * 规则（作者 2026-12-22）：
 *   · 装备上（被动生效）后，持有者的**近战攻击**（对相邻格子的攻击，距离 ≤ 1、不排除同格）
 *     **完全无视所有减伤**：凡是会让这一刀伤害变小的修正（护甲、减伤倍率、扣减……）都不生效，
 *     也不会把伤害算成负数（负数归 0）；
 *   · 这是信息深度 **101** 的裁决：遇到比它深的减伤，才压得住它；
 *   · 不占槽位（`slot: SLOT_ANOMALY`）。
 *
 * 本模块：一件物品 + 一条能力（能力挂 `diffDamageReduce` 钩子，走 `common/info-depth.ts`
 * 的 `makeDamageReduceGate`——核心只问「攻方是不是要求不许减」，比较在这里）。
 */
import type { ItemDef } from '../../types.ts';
import { SLOT_ANOMALY } from '../../items.ts';
import { CONTAINMENT_ID } from '../constants.ts';

/** 物品 id */
export const BAGUETTE = 'sharpest-baguette';

/** 物品的显示名 */
export const BAGUETTE_NAME = '世界上最锋利的法棍';

/** 归并键（单形态） */
export const BAGUETTE_ANOMALY_ID = 'sharpest-baguette';

/** 「攻击不能减小伤害」的能力 id */
export const BAGUETTE_ABILITY = 'sharpest-baguette-unreduce';
/** 法棍的信息深度（用户 2026-12-22 定：101） */
export const BAGUETTE_DEPTH = 101;

/** custom 键：装备法棍时记一笔（`onEquip`/`onUnequip` 用——记着「这一件装备过」） */
export const BAGUETTE_EQUIPPED_KEY = 'baguette:equipped';

/** 法棍的物品定义：被动生效（带上就有），不占槽 */
export const SHARPEST_BAGUETTE_DEF: ItemDef = {
  id: BAGUETTE,
  name: BAGUETTE_NAME,
  summary: '装备上后，持有者的近战攻击（相邻格子，含同格）完全无视任何减伤——凡是会让伤害变小的修正都不生效。',
  owner: CONTAINMENT_ID,
  slot: SLOT_ANOMALY,
  activate: 'passive',
  visible: 'always',
  /* 物品的机制挂在它自己的能力上（2026-12-23「物品能力化」：grantsAbility 已删） */
  ability: BAGUETTE_ABILITY,
  traits: { 'containment:anomaly': BAGUETTE_ANOMALY_ID },
};
