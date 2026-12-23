/**
 * 第 15 只收容物「占据面具」的常量。
 */
import type { ItemDef } from '../../types.ts';

/** 物品 id */
export const POSSESSION_MASK = 'possession-mask';

/** 面具能力 id（被戴上的那个它） */
export const POSSESSION_MASK_ABILITY = 'possession-mask-wearer';

/** 吸引光环：半径（曼哈顿距离，按单位占地外缘算） */
export const MASK_AURA_RADIUS = 2;

/** 腐烂状态 id / 信息深度（用户 2026-12-22 定：腐烂深度 7） */
export const MASK_ROT_STATUS = 'possession-mask-rot';
export const MASK_ROT_DEPTH = 7;

/** 腐烂的来源能力 id（每回合掉血 `hurtUnit` 的 `sourceAbility`，深度比较用） */
export const MASK_ROT_SOURCE = 'possession-mask-rot';

/** 戴上面具（换阵营）这一步的心智扭曲来源能力 id（过心灵坚壁用）；信息深度 234 */
export const MASK_CONVERT_ABILITY = 'possession-mask-convert';
export const MASK_CONVERT_DEPTH = 234;

/** 吸引光环的「拖拽」来源能力 id（`forcedWalk` 的 `sourceAbility`，过位移/心灵裁决用）；信息深度 35 */
export const MASK_PULL_ABILITY = 'possession-mask-pull';
export const MASK_PULL_DEPTH = 35;

/** custom 键：带上就被面具占据（单位身上的标记；`unit.custom[MASK_TAKEN_KEY] = 原 owner`） */
export const MASK_TAKEN_KEY = 'possession-mask:taken';

/** custom 键：正在被面具拉扯（「被挡路就一直被拉扯，无法脱身」；只作标记/查询用） */
export const MASK_PULLED_KEY = 'possession-mask:pulled';

/** custom 键：戴上面具的那一回合（这一席的回合号）——用来判断腐烂是否需要「当回合立即结算一次」 */
export const MASK_WEAR_TURN_KEY = 'possession-mask:wearTurn';

/** custom 键：腐烂是否已在「戴上当回合」立即结算过（防重复） */
export const MASK_ROT_SOON_KEY = 'possession-mask:rotSooned';

/** 面具的席位（独立收容物席位，`@` 前缀和别的收容物同一种写法） */
export const MASK_SEAT_KEY = '@possession-mask';
export const MASK_SEAT_NAME = '占据面具';

/** 面具的单兵 AI profile id */
export const MASK_AI_PROFILE = 'possession-mask';

/** 占据面具物品定义（不占槽、被动：进背包就生效戴上面具；能力挂钩子挡住自动拾取/使用） */
export const POSSESSION_MASK_ITEM: ItemDef = {
  id: POSSESSION_MASK,
  name: '占据面具',
  summary:
    `落在地上时，吸引 ${MASK_AURA_RADIUS} 格内的单位靠近并戴上面具：戴上面具的单位改属「占据面具」阵营、只听自己的单兵 AI（视野翻倍、追视野内血量最少的敌人），每回合开始被「腐烂」侵蚀（损失 10% 最大生命、无视护甲）。`,
  owner: 'containment',
  slot: 'anomaly',
  activate: 'passive',
  visible: 'always',
  /* 物品的机制挂在它自己的能力上（grantsAbility 已删） */
  ability: POSSESSION_MASK_ABILITY,
  traits: { 'containment:anomaly': POSSESSION_MASK },
};
