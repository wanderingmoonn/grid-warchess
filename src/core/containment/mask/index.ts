/**
 * 第 15 只收容物「占据面具」的模块出口——**物品型收容物**，四件里最后一只。
 *
 *   · 物品 `possession-mask`（不占槽、被动：进背包就生效——谁捡到谁戴上）
 *   · 能力 `possession-mask-wearer`「占据」（物品授予；钩子 modifyVision ×2、canCommand 兜底）
 *   · 状态 `possession-mask-rot`「腐烂」（深度 7、不衰减、每回合 10% 最大生命、无视护甲）
 *   · 单兵 AI `possession-mask`（追视野内血量最少的敌人）
 *   · 独立席位 `@possession-mask`；吸引光环（`onTurnStart` 显式串）、戴上面具（心智扭曲换阵营）、
 *     死亡掉回地上（`onUnitKilled`）、进背包自动戴上（能力的 `onEquip`）
 *
 * 对外导出 `settleMaskOnTurnStart` / `settleMaskAura` / `putOnMask` 等给测试与 `containment/index.ts` 用。
 */
import type { ContainmentModule } from '../index.ts';
import type { AbilityDef } from '../../abilities.ts';
import type { ExpansionHooks } from '../../expansions.ts';
import { POSSESSION_MASK_ITEM } from './data.ts';
import { POSSESSION_MASK_ABILITY_DEF, MASK_CONVERT_ABILITY_DEF, MASK_PULL_ABILITY_DEF, MASK_HOOKS } from './abilities.ts';
import { MASK_MASK_AI } from './ai.ts';

export * from './data.ts';
export { POSSESSION_MASK_ITEM } from './data.ts';
export { POSSESSION_MASK_ABILITY_DEF, MASK_CONVERT_ABILITY_DEF, MASK_PULL_ABILITY_DEF, MASK_HOOKS, isMaskWearer, isWearerOf } from './abilities.ts';
export { MASK_MASK_AI } from './ai.ts';
export { MASK_ROT_STATUS_DEF, rotDamageOf, applyRot, hasRot, clearRot, rotDamageAmount, playRotImmediate } from './rot.ts';
export { settleMaskOnTurnStart, settleMaskAura, maskDropsOn, takeMaskDrop, maskAuraTargetsOf } from './aura.ts';
export { putOnMask, ensureMaskSeat, isMaskSeat, ensureRotForWearers } from './seat.ts';

/**
 * 面具的「死亡掉回地上」钩子：戴面具者死了 → 面具掉在死者格子（`state.drops` 加一条
 * `item:possession-mask`，坐标 = 死者格）。
 *
 * 为什么不用 `dropItemsOnDeath`：戴上面具的单位**身上没有那件物品**（物品没进背包——
 * 是被「占据」的），所以死亡时物品层不会掉它。这里在 `onUnitKilled` 里补一条。
 */
export function maskOnUnitKilled(c: { state: import('../../types.ts').GameState; victim: import('../../types.ts').Unit }): void {
  const { state, victim } = c;
  const taken = victim.custom?.['possession-mask:taken'];
  if (taken === undefined) return;
  /* 掉在死者格子（直接掉落，不需要管这个格子到底是什么） */
  state.drops = state.drops ?? [];
  state.drops.push({
    x: victim.x,
    y: victim.y,
    ...(victim.board && victim.board !== 'earth' ? { board: victim.board } : {}),
    fromType: `item:${POSSESSION_MASK_ITEM.id}`,
  });
}

export const MASK_MODULE_HOOKS: ExpansionHooks = {
  /* 数值/视野/指令兜底走 mergeHooks 合进包（不在这里放 onTurnStart） */
  modifyVision: MASK_HOOKS.modifyVision,
  canCommand: MASK_HOOKS.canCommand,
  onUnitKilled: maskOnUnitKilled,
};

/** 本模块：一件物品 + 一条能力 + 一个状态 + 单兵 AI + 钩子 */
export const MASK_MODULE: ContainmentModule = {
  units: [],
  items: [POSSESSION_MASK_ITEM],
  abilities: [POSSESSION_MASK_ABILITY_DEF, MASK_CONVERT_ABILITY_DEF, MASK_PULL_ABILITY_DEF] as AbilityDef[],
  unitAi: [MASK_MASK_AI],
  hooks: MASK_MODULE_HOOKS,
};
