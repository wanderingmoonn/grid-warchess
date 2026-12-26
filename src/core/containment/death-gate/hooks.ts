/**
 * 死境之门 · 扩展钩子汇总（2026-12-26）。
 *
 * 全部走现成钩子，核心零改动：
 *   · `onSpaceEnteredFromOutside`：被从外部带进这一局 → **建图 = 进场**（`ensureDeathRealm`）；
 *   · `onUnitStep`：落脚格与死境之门相邻（非本席）→ 传进死境；与生门相邻（本席）→ 传回地球；
 *   · `onUnitKilled`：死境之门被摧毁 → 删所有生门；生门全关 → 删死境之门；
 *   · `onRoundEnd`：30~40 圈到点 → 出死门（最多 1 扇）；死境无黑色人影 → 补 1 只；
 *   · `onTurnEnd`：`@death-gate` 席位回合末 → 消耗死境中央 3×3 地面上的心脏 → 生成等量黑色人影；
 *   · `unitActions` / `onUnitAction`：非本席单位站在生门相邻格 → 「传送」「关闭生门」两个动作。
 */
import type { ExpansionHooks } from '../../expansions.ts';
import { forcedWalkDeps } from '../common/forced-walk-hook.ts';
import { DEATH_GATE, DEATH_GATE_SEAT } from './data.ts';
import {
  ensureDeathRealm,
  handleGateAction,
  gateActionsFor,
  settleDeathGateKilled,
  settleDeathGateRound,
  settleNestAtDeathGateTurnEnd,
  tryEnterViaDoor,
  tryLeaveViaSpawn,
} from './gate.ts';

export const DEATH_GATE_HOOKS: ExpansionHooks = {
  onSpaceEnteredFromOutside: (c) => {
    if (c.kind !== 'space' || c.id !== DEATH_GATE) return false;
    ensureDeathRealm(c.state, c.api.hashPick, c.api);
    return true;
  },
  onUnitStep: (c) => {
    const api = c.api as never;
    tryEnterViaDoor(c.state, c.unit, api);
    tryLeaveViaSpawn(c.state, c.unit, api);
  },
  onUnitKilled: (c) => {
    settleDeathGateKilled(c.state, c.victim, c.api as never);
  },
  onRoundEnd: (c) => {
    settleDeathGateRound(c.state, c.round, c.api as never);
  },
  onTurnEnd: (c) => {
    if (c.player !== DEATH_GATE_SEAT) return;
    settleNestAtDeathGateTurnEnd(c.state, c.api as never);
  },
  unitActions: (c) => gateActionsFor(c.state, c.unit).map((a) => ({
    id: a.id,
    label: a.label,
    hint: a.hint,
    group: '死境',
    detail: a.hint,
  })),
  onUnitAction: (c) => {
    const api = forcedWalkDeps()?.api ?? null;
    if (!api) return '死境之门：规则接口还没准备好';
    return handleGateAction(c.state, c.unit, c.actionId, api as never);
  },
};
