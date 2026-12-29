/**
 * 「死者」阵营 · 单兵 AI：**随机移动 + 随机攻击**。
 *
 * 身上挂着「身后事」、疯癫度超过最大生命的单位转到「死者」阵营（`@afterlife`）后就用它
 * （`custom.unitAiProfile = 'death-end-wander'`）：
 *   · **随机移动**：从可达落点里用确定性随机（`api.hashPick`）挑一个走过去（没走的话）；
 *   · **随机攻击**：从能打到的目标里随机挑一个打（能打到就打；没有能打到的目标就打不到）。
 * 随机都是确定性（`api.hashPick`），回放/联机一致，不用 Math.random。
 *
 * 写法照 `toaster/ai.ts`（随机游走）与 `dawn-time/ai.ts`（打目标）拼起来。
 */
import type { Action, Unit } from '../../types.ts';
import type { UnitAiCtx, UnitAiProfile, UnitAiResult } from '../../expansions.ts';
import { boardIdOf } from '../../board.ts';
import { reachableTilesOf, sameTeam, xyOn } from '../../query.ts';
import { AFTERLIFE_AI_PROFILE } from './data.ts';

/** 字符串 → 稳定整数（给确定性随机做盐用） */
function sHash(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i += 1) h = (Math.imul(h, 31) + text.charCodeAt(i)) | 0;
  return h;
}

export const AFTERLIFE_AI: UnitAiProfile = {
  id: AFTERLIFE_AI_PROFILE,
  handler: (c: UnitAiCtx): UnitAiResult => {
    const me = c.unit;
    const s = c.state;
    const board = boardIdOf(me);
    const actions: Action[] = [];
    const saltBase = (me.id.length * 131 + sHash(me.id)) ^ ((s.turn ?? 0) * 65599) ^ (me.x * 31 + me.y * 7);

    /* ① 随机移动：可达落点里（排除脚下）挑一个走过去 */
    if (!me.moved) {
      const spots: Array<{ x: number; y: number }> = [];
      const reach = reachableTilesOf(s, me);
      if (reach && reach.size > 0) {
        for (const idx of reach.keys()) {
          const cell = xyOn(s, board, idx);
          if (!cell) continue;
          if (cell.x === me.x && cell.y === me.y) continue;
          spots.push({ x: cell.x, y: cell.y });
        }
      }
      if (spots.length > 0) {
        const pick = spots[Math.abs(c.api.hashPick(s, (saltBase ^ 0x51a7) >>> 0, spots.length)) % spots.length]!;
        actions.push({ type: 'MOVE', unitId: me.id, x: pick.x, y: pick.y } as Action);
      }
    }

    /* ② 随机攻击：从射程内能打到的单位里随机挑一个（分阵营不看，能打谁打谁） */
    const reachRange = c.def.range ?? 1;
    const targets: Unit[] = [];
    for (const u of s.units) {
      if (u.id === me.id) continue;
      if (u.hp <= 0) continue;
      if (boardIdOf(u) !== board) continue;
      if (sameTeam(s, u.owner, me.owner)) continue;
      const d = c.api.strikeDistance(s, me, u);
      if (d >= 0 && d <= reachRange) targets.push(u);
    }
    if (targets.length > 0) {
      const pick = targets[Math.abs(c.api.hashPick(s, (saltBase ^ 0xa77a) >>> 0, targets.length)) % targets.length]!;
      actions.push({ type: 'ATTACK', unitId: me.id, targetId: pick.id } as Action);
    }

    return {
      claim: {
        actions,
        reason: '死者：随机移动 / 随机攻击',
      },
    };
  },
};
