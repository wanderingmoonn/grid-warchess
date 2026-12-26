/**
 * 无限空间 · 扩展钩子汇总。
 *
 * 全部走现成钩子（核心零改动，除了前面那处「某阵营某图可见格」注入口）：
 *   · `onSpaceEnteredFromOutside`：被从外部带进这一局 → **建图 = 进场**（`ensureInfiniteSpace`）；
 *   · `onRoundEnd`：圈号变了 → 每圈 1/10 概率吞人（`settleInfiniteSwallow`）；
 *   · `onTurnEnd`：每 turn 末 → 视野外地形刷新 + 出口维护（`settleInfiniteRefresh`）；
 *   · `onUnitStep`：落脚格是出口 → 随机传送回地球可站格（`tryExitStep`）。
 */
import type { ExpansionHooks } from '../../expansions.ts';
import { INFINITE_SPACE } from './data.ts';
import { ensureInfiniteSpace, settleInfiniteRefresh, settleInfiniteSwallow, tryExitStep } from './space.ts';

export const INFINITE_HOOKS: ExpansionHooks = {
  onSpaceEnteredFromOutside: (c) => {
    if (c.kind !== 'space' || c.id !== INFINITE_SPACE) return false;
    ensureInfiniteSpace(c.state, c.api.hashPick, c.api);
    return true;
  },
  onRoundEnd: (c) => {
    settleInfiniteSwallow(c.state, c.round, c.api.hashPick);
  },
  onTurnEnd: (c) => {
    settleInfiniteRefresh(c.state, c.api.hashPick);
  },
  onUnitStep: (c) => {
    tryExitStep(c.state, c.unit, c.toX, c.toY, c.api.hashPick);
  },
};
