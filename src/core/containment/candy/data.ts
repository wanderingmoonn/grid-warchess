/**
 * 第 14 只收容物「甜味空气糖」（2026-12-22 R4 / C 步：**物品型收容物**，四件里第三只）。
 *
 * 规则（作者 2026-12-22 定）：
 *   · 物品 `slot: SLOT_ANOMALY`（不占槽位）、`activate: 'active'`、`consume: true`（用一次就没了）；
 *   · 使用后：给使用者挂上「生物力场」能力（信息深度 **37**），同时**在别的随机空地再放一件**
 *     同样的糖（`state.drops` 加 `item:<id>`），所以它可以被下一个人捡到、再吃；
 *   · 「生物力场」（见 `abilities.ts`）：射程 / 视野 / 移动 / 攻击次数 / 护甲各自**翻倍**；
 *     「受到伤害时减少 10 点」（新的统一「即将掉血前」时机，和法棍 / 别的减伤按信息深度比）；
 *     「踏空」技能（仿御空 `sky-step`：空中/地面切换）；
 *   · **维护费**：每回合开始从所属阵营（单位 owner 这一席）的金库扣 50 金币；
 *     扣不起 → 本回合能力全部失效（按回合标记存 `custom['air-candy:activeTurn']`），下回合再算。
 */

import type { ItemDef } from '../../types.ts';
import { SLOT_ANOMALY } from '../../items.ts';
import { CONTAINMENT_ID } from '../constants.ts';

/** 物品 id */
export const AIR_CANDY = 'sweet-air-candy';

/** 物品的显示名（规则书 / 面板共用） */
export const AIR_CANDY_NAME = '甜味空气糖';

/** 归并键（单形态） */
export const CANDY_ANOMALY_ID = 'sweet-air-candy';

/** 「生物力场」能力 id */
export const CANDY_FIELD_ABILITY = 'air-candy-biofield';
/** 「生物力场」的信息深度（用户 2026-12-22 定：37） */
export const CANDY_FIELD_DEPTH = 37;

/** 「踏空」技能 id（仿御空 sky-step：低空与地面之间切换） */
export const AIR_CANDY_SKY_STEP = 'air-candy-sky-step';

/** 维护费：每回合开始从所属阵营金库扣多少金币 */
export const CANDY_UPKEEP_GOLD = 50;

/** 「生物力场」的减伤：每层（每次吃糖）受到伤害时少掉多少点 —— 实际减伤 = 10 × 吃糖次数 n */
export const CANDY_DAMAGE_CUT = 10;

/** custom 键：吃糖次数 n（生物力场 n：每吃一次 +1；只影响减伤 = 10×n） */
export const CANDY_EAT_COUNT_KEY = 'air-candy:eatCount';

/** custom 键：这一回合生物力场是否有效（= 已扣过维护费的那个回合号；不对上就是失效） */
export const CANDY_ACTIVE_TURN_KEY = 'air-candy:activeTurn';

/** 「甜味空气糖」物品定义：主动吃（`consume`：用一次就没了——再放一件回来靠 onUse） */
export const SWEET_AIR_CANDY_DEF: ItemDef = {
  id: AIR_CANDY,
  name: AIR_CANDY_NAME,
  summary:
    '吃下后获得「生物力场」（可叠加：每吃一次变成「生物力场 n」，n = 吃糖次数）：射程、视野、移动力、攻击次数、护甲各翻一倍；受到的每次伤害减少 10×n 点；' +
    `附带技能「踏空」（低空与地面之间切换）。每回合开始从你的金库扣 ${CANDY_UPKEEP_GOLD} 金币，扣不起的这个回合能力失效。吃掉后它会在别的空地再出现一颗。`,
  owner: CONTAINMENT_ID,
  slot: SLOT_ANOMALY,
  activate: 'active',
  visible: 'always',
  consume: true,
  traits: { 'containment:anomaly': CANDY_ANOMALY_ID },
  /* 2026-12-23「物品能力化」：物品的机制挂在它自己的能力上（onUse / canUse） */
  ability: CANDY_FIELD_ABILITY,
};
