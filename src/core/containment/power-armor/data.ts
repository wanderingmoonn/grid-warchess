/**
 * 第 17 只收容物「绝对排斥动力装甲」的常量与物品定义（物品型收容物）。
 *
 * 规则：
 *   · 装备（进背包即生效）后**不加任何属性**；
 *   · 只要**涉及到穿戴者的影响**，立刻做**信息深度裁决**——**不管影响是不是来自深度 0 的
 *     「正常」单位**；裁决**无效化**这个影响（绝对排斥）；
 *   · 装甲的信息深度 **5000**；**内生损耗**（中毒、腐烂、维护费这类 `attrition`）**不**无效化。
 *
 * 也就是说：除内生损耗外、深度 < 5000 的影响全部被拒（普通攻击/法术/状态/位移/心智/即死都挡）。
 */
import type { ItemDef } from '../../types.ts';
import { SLOT_ANOMALY } from '../../items.ts';
import { CONTAINMENT_ID } from '../constants.ts';

/** 物品 id */
export const POWER_ARMOR = 'absolute-repulse-power-armor';

/** 显示名 */
export const POWER_ARMOR_NAME = '绝对排斥动力装甲';

/** 归并键（单形态） */
export const POWER_ARMOR_ANOMALY_ID = 'absolute-repulse-power-armor';

/** 能力 id「异常排斥」 */
export const POWER_ARMOR_ABILITY = 'power-armor-repulse';

/** 信息深度（5000） */
export const POWER_ARMOR_DEPTH = 5000;

/** 物品定义：不占槽、被动生效（进背包即生效）；没有任何属性加成 */
export const POWER_ARMOR_ITEM: ItemDef = {
  id: POWER_ARMOR,
  name: POWER_ARMOR_NAME,
  summary:
    '装备后不加属性：凡是作用到穿戴者身上的影响（普通攻击、法术、状态、位移、心智、即死……）' +
    '都先做信息深度裁决，比它浅的全部无效化。中毒、腐烂这类内生损耗不受影响。',
  owner: CONTAINMENT_ID,
  slot: SLOT_ANOMALY,
  activate: 'passive',
  visible: 'always',
  ability: POWER_ARMOR_ABILITY,
  traits: { 'containment:anomaly': POWER_ARMOR_ANOMALY_ID },
};
