/**
 * 无限空间 · 周期边界的核心口径（供核心 rules/query 调用）。
 *
 * 一张「周期边界」的图：走出边界从对面回来（拓扑是个环面）。
 *   · 横向：x < 0 → x + w；x ≥ w → x - w
 *   · 纵向：y < 0 → y + h；y ≥ h → y - h
 *
 * 核心只在 `board.custom['infinite:board'] === true` 的图上启用这套口径
 * （别的图不绕，老行为一点不变）。
 *
 * 目前接入：**移动寻路**（`searchMovement` 的邻格绕圈）——走能绕。
 * 视线 / 射程的绕圈需要在核心的 `distance` / `vision` / 射程判定里也按图绕；
 * 这一版先只做「走」（见 docs/PLAN-CONTAINMENT-INFINITE-SPACE-2026-12-26.md）。
 */
export const INFINITE_WRAP_KEY = 'infinite:board';

/** 这张图是不是周期边界（读写交给核心传进来的 board 对象） */
export function isWrapBoardOf(s: { boards?: Record<string, { custom?: Record<string, unknown> }> } | undefined | null, id: string): boolean {
  const b = s?.boards?.[id];
  return (b?.custom as Record<string, unknown> | undefined)?.[INFINITE_WRAP_KEY] === true;
}

/** 把坐标按图宽高绕回界内（任意整数都行；负数也可以） */
export function wrapCoord(v: number, size: number): number {
  if (size <= 0) return v;
  const m = ((v % size) + size) % size;
  return m;
}
