/**
 * 「给某个单位挂一条能力」的口子（给无法直接 import unlocks.ts 的旧模块用）。
 *
 * 2027-01-02：周天流转（5 级）要在扣灵力后判断「这个修士有没有这条能力」——
 * 它在 spell-kernel / spirit-breath / 其他扩展的扣费点都会被问到，而那些文件
 * 不能 import `abilities/unlocks.ts`（会绕 import 环）。所以在这里开一个薄口子：
 * 由 `abilities/unlocks.ts` 加载时注入「这个单位有没有某能力」的判断。
 */
import type { GameState, Unit } from '../types.ts';

let abilityOnImpl: ((s: GameState, u: Unit, id: string) => boolean) | null = null;

/** 由 unlocks.ts 在加载时注入（全仓只有这一处调用） */
export function injectAbilityOn(impl: (s: GameState, u: Unit, id: string) => boolean): void {
  abilityOnImpl = impl;
}

/** 这个单位有没有某条能力（天赋 + 后天；没注入时退化到 `extraAbilities` 的 includes） */
export function unitHasAbility(s: GameState, u: Unit, id: string): boolean {
  if (abilityOnImpl) return abilityOnImpl(s, u, id);
  return (u.extraAbilities ?? []).includes(id);
}
