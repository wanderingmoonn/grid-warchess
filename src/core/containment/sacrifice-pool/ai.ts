/**
 * 收割者 · 单兵 AI（2026-12-22 R4 / B 步）。
 *
 * 纯数值怪 + 一条"走过改地形"的能力——行为上就按最朴素的：**追最近的可见敌人去打**；
 * 视野里没敌人就原地不动。够得着（`def.range`）就打，够不着就往最近的敌人走一步。
 * 走向用 `c.api.reachableTilesOf`（核心寻路，绕障）；随机不走随机（没有可打的就停）。
 */
import type { Action } from '../../types.ts';
import type { UnitAiCtx, UnitAiProfile, UnitAiResult } from '../../expansions.ts';
import { boardIdOf } from '../../board.ts';
import { reachableTilesOf } from '../../query.ts';

const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

export const REAPER_AI_PROFILE_ID = 'sacrifice-pool-reaper';

export const REAPER_AI: UnitAiProfile = {
  id: REAPER_AI_PROFILE_ID,
  handler: (c: UnitAiCtx): UnitAiResult => {
    const { unit: me, foes, def } = c;
    const board = boardIdOf(me);
    const near = foes
      .filter((f) => f.hp > 0 && boardIdOf(f) === board && f.id !== me.id)
      .sort((a, b) => dist(me, a) - dist(me, b))[0];
    if (!near) return { claim: { actions: [], reason: '收割者：视野内没有目标' } };

    const range = def.range ?? 1;
    if (dist(me, near) <= range) {
      return {
        claim: {
          actions: [{ type: 'ATTACK', unitId: me.id, targetId: near.id } as Action],
          reason: '收割者：够得着就打',
        },
      };
    }
    // 够不着：找一格离敌人更近的可走落点（寻路走 `reachableTilesOf`）
    const boardW = c.state.w;
    const spots = [...reachableTilesOf(c.state, me).keys()].map((i) => ({ x: i % boardW, y: Math.floor(i / boardW) }));
    const best = spots
      .map((sp) => ({ sp, d: dist(near, sp) }))
      .sort((a, b) => a.d - b.d)[0];
    if (best && best.d < dist(near, me)) {
      return {
        claim: {
          actions: [{ type: 'MOVE', unitId: me.id, x: best.sp.x, y: best.sp.y } as Action],
          reason: '收割者：走向目标',
        },
      };
    }
    return { claim: { actions: [], reason: '收割者：走不到' } };
  },
};
