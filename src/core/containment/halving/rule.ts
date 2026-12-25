/**
 * 收容物 · 世界规则型 · 第 10 只 「半衰期」（R4 / D1）。
 *
 * 效果（作者 2026-12-24 定）：**每方回合开始时、获得经济单位的结算之后**，
 * 这一方的**所有资源减半**。
 *   · 不做特殊保护：向下取整——1 减半就是 0，就让它是 0；
 *   · 所有阵营（A / B / …）都适用；"所有资源"= 这个阵营账本上的每一种
 *     （金 + `players[p].res` 里的谷 / 材 / 任何扩展资源）；
 *   · 只减"刚接手回合的这一方"、每次只减一次。
 *
 * 2026-12-25 用户定：**做成能力**（`halving-decay`，信息深度 50）+ 参与信息深度裁决：
 *   · 现实稳定光环（初始 90）能压过半衰期（50）——光环覆盖到的地方半衰期的减半被无效化；
 *   · **新增裁决时机**：某个阵营的**每座城（活着的城）的每一格**都被现实稳定光环覆盖到
 *     → 把这一方的半衰期无效化（对该阵营不生效）。
 *
 * 实现：这条子条目出能力 `HALVING_ABILITY_DEF` + 挂 `hooks.onIncomeSettled`（规则层
 * `doEndTurn` 在 `settleIncome` 之后调它）。核心不认识「半衰期」，只多一个"收入刚结算完"的口子。
 */
import type { Expansion } from '../../expansions.ts';
import type { AbilityDef } from '../../abilities.ts';
import { HALVING_ABILITY, HALVING_ABILITY_NAME, HALVING_DEPTH } from './data.ts';
import { halvingOnIncomeSettled } from './hooks.ts';

export const HALVING_ABILITY_DEF: AbilityDef = {
  id: HALVING_ABILITY,
  name: HALVING_ABILITY_NAME,
  summary:
    '每个阵营在自己的回合开始、收入结算之后，这个阵营的所有资源减半（向下取整，1 减半就是 0）。' +
    '信息深度 50：被现实稳定光环覆盖到的地方会被无效化；一个阵营每座活着的城的每一格都被现实稳定光环覆盖到，' +
    '半衰期对它就不再生效。',
  group: 'support',
  infoDepth: HALVING_DEPTH,
};

export const HALVING_ABILITIES: AbilityDef[] = [HALVING_ABILITY_DEF];

export const HALVING_RULE: Expansion = {
  id: 'halving',
  name: '半衰期',
  blurb: '每回合开始，收入结算之后，所有资源减半。',
  summary:
    '每个阵营在自己的回合开始、收入结算之后，这个阵营的所有资源减半（向下取整，1 减半就是 0）。' +
    '半衰期的信息深度是 50：被现实稳定光环覆盖会被无效化；' +
    '一个阵营每座活着的城的每一格都被现实稳定光环覆盖时，半衰期对那一方不生效。',
  abilities: HALVING_ABILITIES,
  hooks: {
    onIncomeSettled: ({ state, player }) => {
      halvingOnIncomeSettled({ state, player });
    },
  },
};

export { halvingVetoByAnchor, isHalvingVetoed, halvingOnIncomeSettled } from './hooks.ts';
export { HALVING_ABILITY, HALVING_DEPTH } from './data.ts';
