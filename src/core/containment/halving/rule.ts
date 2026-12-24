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
 * 实现：这条子条目只挂一个 `hooks.onIncomeSettled`——规则层（`rules.ts`）
 * 在 `settleIncome` 之后调它。核心不认识「半衰期」，只多一个"收入刚结算完"的
 * 口子；减半本身写在这里（核心只调钩子）。
 */
import type { Expansion } from '../../expansions.ts';
import { GOLD } from '../../resources.ts';

/** 资源减半（向下取整）：金 + 其它资源全砍一半。1→0 就变 0，不兜底。 */
function halveResourcesOf(player: { gold: number; res?: Partial<Record<string, number>> }): void {
  player.gold = Math.floor(player.gold / 2);
  const res = player.res;
  if (!res) return;
  for (const id of Object.keys(res)) {
    if (id === GOLD) continue;
    const cur = res[id];
    if (typeof cur === 'number') res[id] = Math.floor(cur / 2);
  }
}

export const HALVING_RULE: Expansion = {
  id: 'halving',
  name: '半衰期',
  blurb: '每回合开始，收入结算之后，所有资源减半。',
  summary:
    '每个阵营在自己的回合开始、收入结算之后，这个阵营的所有资源减半（向下取整，1 减半就是 0）。',
  hooks: {
    onIncomeSettled: ({ state, player }) => {
      const p = state.players[player];
      if (!p) return;
      halveResourcesOf(p);
    },
  },
};
