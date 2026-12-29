/**
 * 无限空间 · 周期边界的收容侧小工具。
 *
 * 一张「周期边界」的图：走出边界从对面回来（拓扑是个环面）。
 *   · 横向：x < 0 → x + w；x ≥ w → x - w
 *   · 纵向：y < 0 → y + h；y ≥ h → y - h
 *
 * ⚠️ 核心自己认的周期边界写在 **`Board.wrap === true`** 字段上（`types.ts` 的 Board），
 * 核心（rules.ts / query.ts / sight.ts / heat.ts / ai-v3.ts）都按它绕；这里的小工具
 * 只给收容包自己用（`isWrapBoardOf` / `wrapCoord`）。**别再按 `board.custom` 判**——
 * 核心区的测试会盯「核心不许读图上的 custom」。
 *
 * 已接全：移动寻路 / 视野圆 / 视线遮挡 / 射程（distBetweenUnits、strikeDistance）/ 威胁圈 /
 * 溅射覆盖 / AI 的 distance（见 docs/PLAN-CONTAINMENT-INFINITE-SPACE-2026-12-26.md §五）。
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
