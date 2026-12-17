/**
 * 「不受控制」的单位级标记（2026-12-17，粉末雨 P5）。
 *
 * 兵种级 `uncontrolled` 在 `UnitTypeDef` 上（玩家命令会被 `rules.commandBlockedBy` 拒掉）；
 * 这里放的是**单位级**覆写——`unit.custom['containment:uncontrolled'] = true`
 * （核心的 `rules.isUnitUncontrolled` 读它，也会认 `custom.uncontrolled`）。
 *
 * 用途：只有「粉末雨炸出来的新雕像」才不受控制，而普通雕像玩家能操作。
 */
import type { Unit } from '../../types.ts';
import { UNCONTROLLED_CUSTOM_KEY } from '../constants.ts';

/** 给单位打上「不受控制」的单位级标记。 */
export function markUnitUncontrolled(u: Unit): void {
  u.custom = { ...(u.custom ?? {}), [UNCONTROLLED_CUSTOM_KEY]: true };
}

/** 这个单位有没有单位级「不受控制」标记（读 `custom`）。 */
export function isMarkedUncontrolled(u: Unit): boolean {
  const c = u.custom;
  if (!c) return false;
  return c[UNCONTROLLED_CUSTOM_KEY] === true || c.uncontrolled === true;
}
