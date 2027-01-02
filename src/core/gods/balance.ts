import type { AbilityApi } from '../ability-hooks.ts';
import type { GameState, Unit } from '../types.ts';

export const BALANCE = 'gate-balance';
export type Before = { hp: number; cap: number; shown: number; limited: number };

/** 离开均衡领域和原地登神都要先还原原尺度的伤势。 */
export function releaseBalance(s: GameState, u: Unit, api: AbilityApi) {
  const before = u.statusData?.[BALANCE] as Before | undefined;
  if (!before) return;
  if (u.status) delete u.status[BALANCE];
  delete u.statusData![BALANCE];
  const fraction = before.hp / before.cap + (u.hp - before.shown) / before.limited;
  const cap = api.maxHpOf(s, u);
  u.hp = Math.min(cap, Math.max(1, Math.round(cap * fraction)));
}
