/**
 * 「心脏」物品（黑色人影命中时塞进自己背包的那颗，2026-12-26 用户）。
 *
 *   · 占 `SLOT_ANOMALY`（不占槽，任何单位都能有），被动；
 *   · 物品**能被玩家捡走**；玩家背包里有心脏时「使用」= **销毁**，没有其他效果；
 *   · 真正的用途在「死境之门」席位的 turn 末：死境中央 3×3 地面上的心脏被消耗、生成等量黑色人影（见 nest.ts）。
 *
 * 物品机制挂在能力 `ABILITY_HEART_USE` 的 `onUse` 上（ItemDef.ability）。
 */
import type { ItemDef } from '../../types.ts';
import { SLOT_ANOMALY } from '../../items.ts';
import { DEATH_GATE_ANOMALY, DEATH_GATE_OWNER, HEART_ITEM } from './data.ts';

/** 心脏物品的能力 id（点「使用」= 销毁） */
export const ABILITY_HEART_USE = 'death-gate-heart-use';

export const HEART_ITEM_DEF: ItemDef = {
  id: HEART_ITEM,
  name: '心脏',
  summary: '从别人身上夺来的心脏。使用后直接销毁，没有其他效果。',
  owner: DEATH_GATE_OWNER,
  slot: SLOT_ANOMALY,
  activate: 'active',
  visible: 'always',
  consume: true,
  traits: { 'containment:anomaly': DEATH_GATE_ANOMALY },
  ability: ABILITY_HEART_USE,
};
