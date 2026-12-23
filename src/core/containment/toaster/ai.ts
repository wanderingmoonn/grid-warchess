/**
 * 烤面包机阵营 · 单兵 AI：**随机乱走、不攻击**。
 *
 * 被光环变成「烤面包机」阵营的单位用这个单兵 AI（`unitAiProfile = 'toaster-wander'`、
 * `unitAiAutonomy = 1`）：每次挑一个可走的落点随机走一步；**永远不出攻击动作**。
 * 随机走确定性 `hashPick`（按 单位 id + 回合 + 位置 取盐；回放/联机一致，不许 Math.random）。
 *
 * 写法照 `sacrifice-pool/ai.ts`（收割者随机游走）与 `lizard/ai.ts`（不横跳：同一回合不重算）。
 */
import type { Action } from '../../types.ts';
import type { UnitAiCtx, UnitAiProfile, UnitAiResult } from '../../expansions.ts';
import { reachableTilesOf } from '../../query.ts';
import { boardOf, boardIdOf } from '../../board.ts';
import { TOASTER_AI_PROFILE } from './data.ts';

/** 字符串 → 稳定整数（给确定性随机做盐用） */
function sHash(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i += 1) h = (Math.imul(h, 31) + text.charCodeAt(i)) | 0;
  return h;
}

export const TOASTER_AI: UnitAiProfile = {
  id: TOASTER_AI_PROFILE,
  handler: (c: UnitAiCtx): UnitAiResult => {
    const me = c.unit;
    const state = c.state;
    const board = boardIdOf(me);
    const boardW = boardOf(state, board).w;
    /* 可达落点（`reachableTilesOf`：绕障寻路；排除自己脚下） */
    const spots = [...reachableTilesOf(state, me).keys()]
      .map((i) => ({ x: i % boardW, y: Math.floor(i / boardW) }))
      .filter((sp) => sp.x !== me.x || sp.y !== me.y);
    if (spots.length === 0) {
      return { claim: { actions: [], reason: '烤面包机：没有可走的落点' } };
    }
    /* 这一回合上一次挑的落点还站着就继续用（不来回横跳） */
    const roam = (me.custom as Record<string, unknown> | undefined)?.['toaster:roam'] as
      | { turn?: number; x?: number; y?: number }
      | undefined;
    let pick: { x: number; y: number } | undefined;
    if (roam && roam.turn === state.turn && typeof roam.x === 'number' && typeof roam.y === 'number'
      && spots.some((p) => p.x === roam.x && p.y === roam.y)) {
      pick = { x: roam.x, y: roam.y };
    } else {
      const salt = (me.id.length * 131 + sHash(me.id)) ^ (state.turn * 65599) ^ (me.x * 31 + me.y * 7);
      pick = spots[Math.abs(c.api.hashPick(state, salt, spots.length)) % spots.length]!;
      me.custom = { ...(me.custom ?? {}), 'toaster:roam': { turn: state.turn, x: pick.x, y: pick.y } };
    }
    return {
      claim: {
        actions: [{ type: 'MOVE', unitId: me.id, x: pick.x, y: pick.y } as Action],
        reason: '烤面包机：随机乱走',
      },
    };
  },
};
