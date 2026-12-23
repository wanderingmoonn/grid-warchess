/**
 * 占据面具 · 能力定义。
 *
 * 物品 `possession-mask` 写 `ability: 'possession-mask-wearer'`（
 * 删掉 `grantsAbility` 隐式列表 + 退役 `item-added-hook` 按 id 那套）。
 *   · 物品生效中 → 这条能力算进单位能力表；
 *   · 物品**第一次生效**那一刻 → 能力的 `onEquip` 把「戴上」做掉：`putOnMask`
 *     （改属「占据面具」独立席位、挂上标记 `custom['possession-mask:taken']`、贴 1 层腐烂、
 *     设单兵 AI `custom.unitAiProfile`）；
 *   · 被戴面具的单位身上有这个能力，钩子按它/标记生效。
 */
import type { AbilityDef } from '../../abilities.ts';
import type { ExpansionHooks } from '../../expansions.ts';
import type { GameState, Unit } from '../../types.ts';
import { forcedWalkDeps } from '../common/forced-walk-hook.ts';
import { POSSESSION_MASK_ABILITY, MASK_TAKEN_KEY, POSSESSION_MASK, MASK_CONVERT_ABILITY, MASK_CONVERT_DEPTH, MASK_PULL_ABILITY, MASK_PULL_DEPTH } from './data.ts';
import { putOnMask } from './seat.ts';
import type { MaskApi } from './aura.ts';

/** 「戴面具」能力的定义（物品授予；单位身上有它就说明被占据了） */
export const POSSESSION_MASK_ABILITY_DEF: AbilityDef = {
  id: POSSESSION_MASK_ABILITY,
  name: '占据',
  group: 'support',
  summary: '戴上面具：改属「占据面具」阵营，只听面具的意志（视野翻倍、追视野内血量最少的敌人），每回合被「腐烂」侵蚀。',
  hooks: {
    /* 物品进背包（第一次生效）→ 自动戴上；退役了 `item-added-hook`。
     * 收容包不能 import rules → 从 `forcedWalkDeps().api` 取 abilityApi（同 `onMaskItemAdded` 旧写法）。 */
    onEquip: (c) => {
      if (c.unit.custom?.[MASK_TAKEN_KEY] !== undefined) return;
      const deps = forcedWalkDeps();
      if (!deps) return;
      const api = deps.api as unknown as MaskApi;
      putOnMask(c.state, c.unit, api);
      /* 戴上了 → 把背包里这件面具拿走（它已变成「被占据」，不靠背包那件物品） */
      if (c.unit.custom?.[MASK_TAKEN_KEY] !== undefined) {
        const items = c.unit.items;
        if (Array.isArray(items)) {
          const i = items.findIndex((it) => it.id === POSSESSION_MASK);
          if (i >= 0) {
            const rest = items.filter((_, k) => k !== i);
            if (rest.length > 0) c.unit.items = rest;
            else delete c.unit.items;
          }
        }
      }
    },
    /* 物品不再生效（放下/拿走）→ 清掉「戴上」的标记 */
    onUnequip: (c) => {
      const cur = { ...(c.unit.custom ?? {}) };
      delete cur[MASK_TAKEN_KEY];
      c.unit.custom = cur;
    },
  },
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


/**
 * 「换阵营」（戴上面具）这条心智扭曲能力：信息深度 234。
 * 只作能力定义承载深度——效果在 `seat.ts` 的 `putOnMask`（`convertUnit(..., sourceAbility: 本 id)`）。
 */
export const MASK_CONVERT_ABILITY_DEF: AbilityDef = {
  id: MASK_CONVERT_ABILITY,
  name: '占据 · 换阵营',
  group: 'support',
  summary: '戴上面具时把单位改成「占据面具」阵营（心智扭曲；信息深度 234）。',
  infoDepth: MASK_CONVERT_DEPTH,
};

/**
 * 「吸引光环」这条心智扭曲能力：信息深度 35。
 * 只作能力定义承载深度——效果在 `aura.ts` 的 `settleMaskAura`（`forcedWalk(..., sourceAbility: 本 id)`）。
 */
export const MASK_PULL_ABILITY_DEF: AbilityDef = {
  id: MASK_PULL_ABILITY,
  name: '占据 · 吸引',
  group: 'support',
  summary: '把半径 2 格内的单位拉向地上的面具（心智扭曲；信息深度 35）。',
  infoDepth: MASK_PULL_DEPTH,
};
