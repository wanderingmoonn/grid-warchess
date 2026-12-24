/**
 * 第 20 只收容物「资料卷」的常量与物品定义（**物品型**收容物）。
 *
 * 规则（用户定）：
 *   · 物品「资料卷」放在单位背包里时，持有者每 **3 回合**可以使用一次（技能「翻阅」）；
 *   · 使用后：**随机往场上召唤一个收容物**——做法和「螺旋路」的放出一样
 *     （`spiral-road/release.ts`：扫描全场找**未进场**的收容物，随机挑一只，
 *     走 `api.releaseIntoMatch` 让收容物自己声明落点进场）；
 *   · 不占槽位（`slot: SLOT_ANOMALY`，收容物物品专用、不计容量），
 *     不消耗（无限次使用，靠技能冷却每次 3 回合）。
 *
 * 技能「翻阅」定义在 `skill.ts`，挂在能力 `dossier-holder`（`ItemDef.ability`）的 `skills` 上，
 * 由 `skillsOfUnit` 并进持有者的技能表。
 */
import type { ItemDef } from '../../types.ts';
import { SLOT_ANOMALY } from '../../items.ts';
import { CONTAINMENT_ID } from '../constants.ts';

/** 物品 id */
export const DOSSIER = 'dossier';
/** 物品显示名 */
export const DOSSIER_NAME = '资料卷';
/** `traits['containment:anomaly']`：这只收容物的归并键 */
export const DOSSIER_ANOMALY_ID = 'dossier';

/** 持有者能力 id（物品的机制/技能挂在它上面） */
export const DOSSIER_HOLDER_ABILITY = 'dossier-holder';
/** 「资料卷持有者」能力的信息深度：42（作者 2026-12-24 晚定）——「翻阅」召唤时当来源能力 */
export const DOSSIER_HOLDER_DEPTH = 42;

/** 技能 id：翻阅（每 3 回合一次） */
export const DOSSIER_SKILL = 'dossier-browse';
/** 技能冷却（自己的回合数）：3 */
export const DOSSIER_COOLDOWN = 3;

export const DOSSIER_ITEM: ItemDef = {
  id: DOSSIER,
  name: DOSSIER_NAME,
  summary:
    `持有者每 ${DOSSIER_COOLDOWN} 回合可以使用一次「翻阅」：随机把一只**未进场**的收容物召唤到场上` +
    '（落点由那只收容物自己声明，做法同螺旋路的放出）。不占槽、不消耗。',
  owner: CONTAINMENT_ID,
  slot: SLOT_ANOMALY,
  activate: 'passive',
  visible: 'always',
  traits: { 'containment:anomaly': DOSSIER_ANOMALY_ID },
  /* 持有者获得「翻阅」技能（能力带 skills） */
  ability: DOSSIER_HOLDER_ABILITY,
};
