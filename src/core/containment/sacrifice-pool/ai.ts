/**
 * 收割者 · 单兵 AI（2026-12-22 R4 / B 步，当日补随机游走）。
 *
 * 纯数值怪 + 一条"走过改地形"的能力——按最朴素的做：
 *   · 视野内（`def.vision` 曼哈顿距离、同图、非建筑、非自己）有敌人 → **追最近的打**；
 *     够得着（`def.range`）就打，够不着就往最近的敌人走一步；
 *   · 视野内**没有敌人** → **随机游走**：在可走落点里随机挑一格走过去（别原地发呆）；
 *   · 走向用 `reachableTilesOf`（核心寻路，绕障）。
 *
 * 随机用确定性随机 `c.api.hashPick`（按 单位id + 回合 做盐）：同一局面重算结果一致
 * （回放/存档/双 AI 对得上），又不会每次问都一样而原地打转。
 */
import type { Action } from '../../types.ts';
import type { UnitAiCtx, UnitAiProfile, UnitAiResult } from '../../expansions.ts';
import { boardIdOf, boardOf } from '../../board.ts';
import { reachableTilesOf } from '../../query.ts';

const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

export const REAPER_AI_PROFILE_ID = 'sacrifice-pool-reaper';

export const REAPER_AI: UnitAiProfile = {
  id: REAPER_AI_PROFILE_ID,
  handler: (c: UnitAiCtx): UnitAiResult => {
    const { unit: me, foes, def } = c;
    const board = boardIdOf(me);
    const range = def.range ?? 1;
    // 视野内（曼哈顿距离 ≤ def.vision）的敌人——foes 已经是"看得见的敌人"，
    // 这里再按"视野内"收一遍（距离可能被地形/高度修正，这里按最朴素的距离算）。
    const vision = Math.max(1, Number(def.vision ?? 1));
    const near = foes
      .filter((f) => f.hp > 0 && boardIdOf(f) === board && f.id !== me.id && dist(me, f) <= vision)
      .sort((a, b) => dist(me, a) - dist(me, b))[0];

    // 可走落点（整张图；包括原地）——寻路走 `reachableTilesOf`（绕障、地形代价一致）
    const boardW = boardOf(c.state, board).w;
    const spots = [...reachableTilesOf(c.state, me).keys()].map((i) => ({ x: i % boardW, y: Math.floor(i / boardW) }));

    if (near) {
      if (dist(me, near) <= range) {
        return {
          claim: {
            actions: [{ type: 'ATTACK', unitId: me.id, targetId: near.id } as Action],
            reason: '收割者：够得着就打',
          },
        };
      }
      // 够不着：找一格离敌人更近的可走落点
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
    }

    /*
     * 视野内没有敌人 → **随机游走**（2026-12-22 用户定）：从可走落点里随机挑一格走过去。
     * 不做"原地不动"：它会一路踩出献祭池把地面染红，玩家能看到它在动。
     * 先排除原地（走过去还是原地没意义；没有其它落点才停）。
     */
    const other = spots.filter((sp) => sp.x !== me.x || sp.y !== me.y);
    if (other.length === 0) return { claim: { actions: [], reason: '收割者：没有可走的落点' } };
    // 确定性随机：按 (单位 id, 回合, 位置) 取盐，同局面重算一致
    const salt = (me.id.length * 131 + sHash(me.id)) ^ (c.state.turn * 65599) ^ (me.x * 31 + me.y * 7);
    const pick = other[Math.abs(c.api.hashPick(c.state, salt, other.length)) % other.length]!;
    return {
      claim: {
        actions: [{ type: 'MOVE', unitId: me.id, x: pick.x, y: pick.y } as Action],
        reason: '收割者：视野内没有敌人，随机游走',
      },
    };
  },
};

/** 字符串→稳定整数（给确定性随机做盐用） */
function sHash(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i += 1) h = (Math.imul(h, 31) + text.charCodeAt(i)) | 0;
  return h;
}
