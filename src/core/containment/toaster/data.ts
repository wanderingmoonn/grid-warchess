/**
 * 第 16 只收容物「烤面包机」的常量与物品定义（物品型收容物）。
 *
 * 规则：
 *   · 物品（在地上或有人拿着）带着一个**半径 3 的光环**（能力 `toaster-aura`，信息深度 26）；
 *   · 光环效果：在「单位的回合初」（该单位的阵营回合开始时）给光环内的单位贴
 *     **2 层负面状态「我是一个烤面包机」**——层数 = 剩余回合数；
 *   · 层数**大于 10** → 触发**阵营转变**：这个单位变成「烤面包机」阵营，
 *     且单兵 AI 是**随机乱走、不攻击**。
 */
import type { ItemDef } from '../../types.ts';
import { SLOT_ANOMALY } from '../../items.ts';
import { CONTAINMENT_ID } from '../constants.ts';

/** 物品 id */
export const TOASTER = 'toaster';

/** 物品显示名 */
export const TOASTER_NAME = '烤面包机';

/** 归并键（单形态） */
export const TOASTER_ANOMALY_ID = 'toaster';

/** 光环能力 id */
export const TOASTER_AURA_ABILITY = 'toaster-aura';
/** 光环信息深度（26） */
export const TOASTER_AURA_DEPTH = 26;

/** 光环半径（3） */
export const TOASTER_AURA_RADIUS = 3;

/** 光环每回合给单位贴的「我是一个烤面包机」层数 */
export const TOASTER_STACKS_PER_TURN = 2;

/** 层数超过这个数 → 阵营转变（「一旦这个层数大于10就触发」） */
export const TOASTER_TURN_LIMIT = 10;

/** 负面状态 id「我是一个烤面包机」 */
export const TOASTER_STATUS = 'toaster-im-a-toaster';
/** 状态自身的信息深度（= 光环深度 26；贴它的人深度 26，状态自身也记 26，供「状态移除前」裁决） */
export const TOASTER_STATUS_DEPTH = TOASTER_AURA_DEPTH;

/** 烤面包机阵营的独立席位（收容物阵营） */
export const TOASTER_SEAT_KEY = '@toaster';
export const TOASTER_SEAT_NAME = '烤面包机';
/**
 * 烤面包机阵营的颜色（席位 `Seat.color`）。
 *
 * 找一个「面包」色：烤过的面包壳（焦糖棕 / 吐司边）。取 `#c98a45`
 * （暖金棕，画在深色底上不发灰、也不和黄方 `#99722d` 撞色）。
 */
export const TOASTER_SEAT_COLOR = '#c98a45';

/** 烤面包机阵营单位的单兵 AI profile id */
export const TOASTER_AI_PROFILE = 'toaster-wander';

/** custom 键：已经被变成烤面包机阵营的单位（记原 owner） */
export const TOASTER_TAKEN_KEY = 'toaster:taken';

/** 状态施加者标记：这个单位因为贴了「我是一个烤面包机」而改名的标记（`custom['toaster:renamed']`） */
export const TOASTER_RENAMED_KEY = 'toaster:renamed';

/**
 * 「名字篡改」（用户 2026-12-23 两套口径都做）：
 *   ① **光环内显示名**：烤面包机在地上 / 在背包里（半径 3）→ 光环内单位**显示**成「烤面包机」
 *      （只是显示：`unitDisplayName` 钩子按光环算，离开光环就恢复）；
 *   ② **贴了状态后改名**：被贴上「我是一个烤面包机」（层数 > 0）→ 名字**就变成**烤面包机
 *      （只要状态在，显示名就是烤面包机；状态掉光就恢复原兵种名）；
 *   ③ **阵营转变后永远叫烤面包机**：层数 > 10 转阵营 → 写永久名 `custom['toaster:name']`。
 *
 * 实现：`unitDisplayName` 钩子（`toaster/aura.ts` 的 `toasterDisplayName`）按 ①/② 实时算；
 * ③ 写 `custom['toaster:name']`（永久）。
 */
export const TOASTER_NAME_TEXT = '烤面包机';

/** 烤面包机物品定义（不占槽、被动：在地上或背包里都带光环；能力挂在它自己身上） */
export const TOASTER_ITEM: ItemDef = {
  id: TOASTER,
  name: TOASTER_NAME,
  summary:
    `带着一个半径 ${TOASTER_AURA_RADIUS} 格的光环：每个单位的回合开始时，光环内的单位被贴 ` +
    `${TOASTER_STACKS_PER_TURN} 层「我是一个烤面包机」（层数 = 剩余回合数）；` +
    `层数超过 ${TOASTER_TURN_LIMIT} 时，这个单位改属「烤面包机」阵营，只会随机乱走、不攻击。`,
  owner: CONTAINMENT_ID,
  slot: SLOT_ANOMALY,
  activate: 'passive',
  visible: 'always',
  ability: TOASTER_AURA_ABILITY,
  traits: { 'containment:anomaly': TOASTER_ANOMALY_ID },
};
