/**
 * 第 23 只收容物「渡劫者」的总出口 —— **能力型收容物**（`units: []`）。
 *
 * 能力型：进场（第一次被从外部带进这一局）时把能力挂到场上某个单位身上；
 * 挂给谁由能力自己定 → 渡劫者**纯随机**挑一个非建筑单位（不排除已带能力的）。
 * 走 `onAbilityEnteredFromOutside`（核心 `fireExternalEnter('ability', TRIBULATION_ABILITY)` 调）。
 *
 * 另外两条扩展钩子（不是能力的钩子，是「对谁造成伤害」的口子）：
 *   · `onBeforeLoseHp` / `onBeforeLoseHpDepth`：雷/电来源的伤害，护盾之后**降到 1**（深度 201）；
 *   · `onUnitDamaged`：真的因为这下掉了血 → 回 10 血 + 清空引雷。
 */
import type { ContainmentModule } from '../index.ts';
import type { AbilityDef } from '../../abilities.ts';
import type { ExpansionHooks } from '../../expansions.ts';
import type { GameState, Unit } from '../../types.ts';
import { TRIBULATION_ABILITY, TRIBULATION_DEPTH, TRIBULATION_OWNER_KEY, TRIBULATION_STATUS } from './data.ts';
import { TRIBULATION_ABILITY_DEF, hasTribulation, thunderAfterDamaged, thunderReduceCut } from './abilities.ts';

export * from './data.ts';
export { TRIBULATION_STATUS_DEF } from './status.ts';
export {
  TRIBULATION_ABILITY_DEF,
  hasTribulation,
  isThunderSource,
  thunderStacksOf,
  addThunderStack,
  clearThunderStacks,
  settleThunderAtTurnEnd,
  thunderReduceCut,
  thunderAfterDamaged,
} from './abilities.ts';

/** 给单位挂上渡劫者能力（去重；挂上就跟着存档走） */
export function grantTribulation(_s: GameState, u: Unit): boolean {
  const list = u.extraAbilities ?? [];
  if (list.includes(TRIBULATION_ABILITY)) return false;
  u.extraAbilities = [...list, TRIBULATION_ABILITY];
  (u.custom ??= {})[TRIBULATION_OWNER_KEY] = u.id;
  return true;
}

/**
 * 进场落点：**纯随机**挑一个**非建筑**单位（不排除已带能力的；`hashPick` 确定性随机）。
 * 找不到可挂的单位 → 返回 false。
 */
export function placeTribulation(
  s: GameState,
  hashPick: (s: GameState, salt: number, n: number) => number,
): boolean {
  const cand = s.units.filter((u) => u.hp > 0 && s.unitTypes[u.type]?.category !== 'building');
  if (cand.length === 0) return false;
  const idx = Math.min(cand.length - 1, Math.abs(hashPick(s, 0x7b0a, cand.length)) % cand.length);
  grantTribulation(s, cand[idx]!);
  return true;
}

export const TRIBULATION_HOOKS: ExpansionHooks = {
  onAbilityEnteredFromOutside: (c) => {
    if (c.kind !== 'ability') return false;
    if (c.id !== TRIBULATION_ABILITY) return false;
    placeTribulation(c.state, c.api.hashPick);
    return true; // 认领这次纳入（能力型收容物通用：返回 true 才会被记为「放到场上了」）
  },
  /* 雷/电来源的伤害：护盾之后、扣血之前把剩下的降到 1（深度 201） */
  onBeforeLoseHp: ({ victim, amount, sourceName }) => thunderReduceCut(victim, amount, sourceName),
  onBeforeLoseHpDepth: ({ victim }) => (hasTribulation(victim) ? TRIBULATION_DEPTH : 0),
  /* 真的因雷/电掉了血（`onUnitDamaged` 只在掉血时调）→ 回 10 血 + 清空引雷 */
  onUnitDamaged: ({ state, unit, api, sourceName }) => {
    thunderAfterDamaged(state, unit, api, sourceName);
  },
};

export const TRIBULATION_MODULE: ContainmentModule = {
  units: [],
  abilities: [TRIBULATION_ABILITY_DEF] as AbilityDef[],
  /* 状态「引雷」登记在 `CONTAINMENT.statuses`（`status.ts` 加载时 `registerStatus`） */
  hooks: TRIBULATION_HOOKS,
};
void TRIBULATION_STATUS;
