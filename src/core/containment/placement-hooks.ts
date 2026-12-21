/**
 * 收容物「从外部进场时自己声明落点」（2026-12-22 R4 / B 步）。
 *
 * 核心给我们 5 个「外部纳入」时机（`onUnitEnteredFromOutside` 等）；收容包在这里统一接住：
 *   · 单位型：按兵种 id 查 `placement.pickPlacement`（海鳗找最大水域 / 雕像等找视野外陆地 /
 *     老人蜥蜴找城附近）→ `api.spawn(..., 'internal')` 放下去（用 internal：这次外部纳入本身
 *     已经由钩子代表，避免在钩子里再触发一次外部纳入造成递归）；
 *   · 物品 / 地形 / 能力 / 规则：暂时留给核心的兜底（`at` 那格），等真做了那几类收容物再逐个补。
 *
 * 返回值：返回 `true` 表示收容包认领了这一只（核心不再走它的默认落点）。
 */
import type { ExpansionHooks } from '../expansions.ts';
import type { GameState, PlayerId } from '../types.ts';
import { pickPlacement } from './placement.ts';

/** 收容物从外部进场（单位型）：自己挑位置 → 放下 → 认领 */
export function placeContainmentUnit(
  s: GameState,
  unitTypeId: string,
  api: {
    hashPick: (s: GameState, salt: number, n: number) => number;
    spawn: (s: GameState, owner: PlayerId, type: string, x: number, y: number, board?: never, source?: 'internal' | 'external') => void;
  },
  by?: PlayerId | null,
): boolean {
  const at = pickPlacement(s, unitTypeId, api.hashPick);
  api.spawn(s, (by ?? s.current) as PlayerId, unitTypeId, at.x, at.y, at.board as never, 'internal');
  return true;
}

export const CONTAINMENT_PLACEMENT_HOOKS: ExpansionHooks = {
  onUnitEnteredFromOutside: (c) => {
    if (c.kind !== 'unit') return false;
    const typeId = c.id;
    // 本包只认收容物兵种（有 containment:anomaly 标识的）；别的扩展的兵种不抢
    const def = c.state.unitTypes[typeId];
    if (typeof def?.traits?.['containment:anomaly'] !== 'string') return false;
    return placeContainmentUnit(c.state, typeId, c.api, c.by);
  },
};
