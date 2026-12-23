/**
 * 占据面具 · 能力定义（2026-12-23，R4 / C 步 E）。
 *
 * 物品 `possession-mask` 的 `grantsAbility` 指向 `possession-mask-wearer`：
 *   · 物品进背包 → 自动戴上（`items.addItem` 末尾 → `item-added-hook` → `onMaskItemAdded`）；
 *   · 戴上 = 改属「占据面具」独立席位、挂上标记 `custom['possession-mask:taken']`、
 *     贴 1 层腐烂、设单兵 AI（`custom.unitAiProfile`）。
 * 被戴面具的单位身上有这个能力（`grantedAbilitiesOf` 读物品授予），钩子按它/标记生效。
 */
import type { AbilityDef } from '../../abilities.ts';
import type { ExpansionHooks } from '../../expansions.ts';
import type { GameState, Unit } from '../../types.ts';
import { POSSESSION_MASK_ABILITY, MASK_TAKEN_KEY } from './data.ts';

/** 「戴面具」能力的定义（物品授予；单位身上有它就说明被占据了） */
export const POSSESSION_MASK_ABILITY_DEF: AbilityDef = {
  id: POSSESSION_MASK_ABILITY,
  name: '占据',
  group: 'support',
  summary: '戴上面具：改属「占据面具」阵营，只听面具的意志（视野翻倍、追视野内血量最少的敌人），每回合被「腐烂」侵蚀。',
};

/** 单位身上是否有「被面具占据」的标记（`custom['possession-mask:taken']` 有值 = 原 owner） */
export function isMaskWearer(u: Unit): boolean {
  return u.custom?.[MASK_TAKEN_KEY] !== undefined;
}

/** 这个单位是不是戴面具者（标记 或 能力，双保险） */
export function isWearerOf(s: GameState, u: Unit): boolean {
  if (u.hp <= 0) return false;
  if (isMaskWearer(u)) return true;
  const def = s.unitTypes[u.type];
  const ids = [...(def?.abilities ?? []), ...(u.extraAbilities ?? [])];
  return ids.includes(POSSESSION_MASK_ABILITY);
}

/**
 * 占据面具的扩展钩子：
 *   · `modifyVision` ×2（视野翻倍，只对戴面具者）；
 *   · `canCommand` 兜底：戴面具者的 owner 已经换成面具独立席位，玩家本来指挥不了；
 *     万一该席被塞给人类控制 / 测试里直接给 owner 发指令，一律拒绝「主动命令」。
 */
export const MASK_HOOKS: ExpansionHooks = {
  modifyVision: ({ state, unit, base }) => {
    if (!unit) return base;
    return isWearerOf(state, unit) ? base * 2 : base;
  },
  canCommand: ({ state, unit }) => {
    if (!isWearerOf(state, unit)) return null;
    return '被占据面具控制，无法亲自指挥';
  },
};
