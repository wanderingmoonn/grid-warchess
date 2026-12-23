/**
 * 第 12 只收容物「万能药瓶」（2026-12-22 R4 / C 步：**物品型收容物**，四件里第一只）。
 *
 * 规则（作者 2026-12-22）：
 *   · 在背包里可以使用**无限次**（不写 `consume`、不写 `left`）；
 *   · 使用后：**清除所有负面状态** + **恢复满血**；
 *   · 不占槽位（`slot: SLOT_ANOMALY` = 收容物物品专用、不计容量的槽）。
 *
 * 不写 `consume` 的语义见 `item-actions.ts` 的 `useItemAction`：`consume` 与 `left`
 * 都不写时 = 用一下 `on = true`、物品留在背包里——正是"无限次"。
 *
 * `visible`: 掉地上就正常能被看见（作者 2026-12-22 定），所以写 `'always'`。
 */
import type { ItemDef } from '../../types.ts';
import { SLOT_ANOMALY } from '../../items.ts';
import { CONTAINMENT_ID } from '../constants.ts';

/** 物品 id */
export const OMNIPOTENT_POTION = 'omnipotent-potion';

/** 物品的显示名（规则书 / 面板共用） */
export const OMNIPOTENT_POTION_NAME = '万能药瓶';

/** `traits['containment:anomaly']`：这只收容物的归并键（单形态，不写也和物品 id 一样） */
export const POTION_ANOMALY_ID = 'omnipotent-potion';

/** 万能药瓶的能力 id（2026-12-22 用户：药瓶的「清负面」有信息深度 10000） */
export const POTION_CLEANSE_ABILITY = 'omnipotent-potion-cleanse';
/** 万能药瓶「清负面」的信息深度（用户 2026-12-22 定：10000） */
export const POTION_CLEANSE_DEPTH = 10000;

/**
 * 万能药瓶的物品定义。
 *
 * 效果函数写在 `index.ts`（`effects.ts` 太薄，放一起）；这里只放数据。
 * `activate: 'active'` = 要点一下（`use:<uid>`）才生效——无限次使用靠的就是
 * "点了不消耗"：`consume` 不写、`left` 不写。
 */
export const OMNIPOTENT_POTION_DEF: ItemDef = {
  id: OMNIPOTENT_POTION,
  name: OMNIPOTENT_POTION_NAME,
  summary: '可以反复使用：清除身上所有负面状态，并把生命回满。',
  owner: CONTAINMENT_ID,
  slot: SLOT_ANOMALY,
  activate: 'active',
  visible: 'always',
  /* 2026-12-22 用户：使用药瓶不占行动（用完还能动、还能打） */
  noActionCost: true,
  /* 不写 consume（不消耗）、不写 onDropOnDeath（死了就掉地上——掉出来还能捡） */
  traits: { 'containment:anomaly': POTION_ANOMALY_ID },
  /* 2026-12-23「物品能力化」：物品的机制挂在它自己的能力上（onUse / canUse） */
  ability: POTION_CLEANSE_ABILITY,
};
