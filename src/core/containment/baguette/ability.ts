/**
 * 「世界上最锋利的法棍」的能力定义（2026-12-22 R4 / C 步）。
 *
 * 能力 `sharpest-baguette-unreduce`（信息深度 101）挂 `diffDamageReduce` 钩子：
 *   · 攻方（带着这把法棍的人）近战打过去时，核心会问「这一刀让不让减？」
 *   · 钩子用 `damageReduceGate(自己深度 101, 那条减伤修正的深度)` 比：
 *     自己更深 → `false`（这一条减伤被否决，不许让伤害变小）；更浅 → `true`（照减）。
 *
 * 能力是**物品授予**的：物品 `sharpest-baguette` 写 `ability: 本能力 id`（2026-12-23「物品能力化」：
 * 删掉了 `grantsAbility` 隐式列表）。物品生效中 → 本能力算进单位的能力表；放下 → 不在表里。
 */
import type { AbilityDef } from '../../abilities.ts';
import { makeDamageReduceGate } from '../common/info-depth.ts';
import { BAGUETTE_ABILITY, BAGUETTE_DEPTH, BAGUETTE_EQUIPPED_KEY } from './data.ts';

export const BAGUETTE_ABILITY_DEF: AbilityDef = {
  id: BAGUETTE_ABILITY,
  name: '法棍',
  summary: '近战攻击完全无视所有减伤：凡是会让伤害变小的修正（护甲、减伤、扣减）都不生效。',
  group: 'attack',
  infoDepth: BAGUETTE_DEPTH,
  hooks: {
    /* 核心问：「这一刀让不让减？」——我们比深度；`reduceDepth` 是那条减伤修正的深度 */
    diffDamageReduce: makeDamageReduceGate(BAGUETTE_DEPTH),
    /* 2026-12-23「物品能力化」：装备时记一笔、放下时清掉（能力本身由 `ItemDef.ability` 在生效中
     * 自动进入单位能力表，这里不重复往 `extraAbilities` 里塞）。 */
    onEquip: (c) => { c.unit.custom = { ...(c.unit.custom ?? {}), [BAGUETTE_EQUIPPED_KEY]: c.inst.uid }; },
    onUnequip: (c) => {
      const cur = { ...(c.unit.custom ?? {}) };
      delete cur[BAGUETTE_EQUIPPED_KEY];
      c.unit.custom = cur;
    },
  },
};
