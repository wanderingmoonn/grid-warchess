/**
 * 占据面具 · 单兵 AI（2026-12-23，R4 / C 步 E）。
 *
 * 戴上面具的单位由面具的单兵 AI 接管（`custom.unitAiProfile = 'possession-mask'` +
 * `custom.unitAiAutonomy = 1`，覆盖兵种自己的 `aiProfile`）：
 *   · **追视野内血量最少的敌人**（不是最近的！——用户 2026-12-22 定）；
 *   · 够得着（射程内）就打；够不着就往它走一步（`reachableTilesOf` 绕障寻路）——
 *     和收割者/收容物一样的写法：先挪到「离目标更近且一步能打到」的落点再打，没更近的才原地打；
 *   · 视野内没有敌人 → 原地不动（不随机游走：它就守着面具）。
 *
 * 视野按单位现在的视野（`def.vision` 被 `modifyVision ×2` 翻倍后——这里用 `effectiveVision`？
 * `UnitAiCtx` 里没有 vision 工具，见下）。
 */
import type { Action } from '../../types.ts';
import type { UnitAiCtx, UnitAiProfile, UnitAiResult } from '../../expansions.ts';
import { boardIdOf, boardOf } from '../../board.ts';
import { reachableTilesOf } from '../../query.ts';
import { MASK_AI_PROFILE } from './data.ts';

const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/**
 * 「视野内」的敌人：`UnitAiCtx.foes` 已经是核心筛好的敌人（同图之外的概念它不管）。
 * 视野半径：优先用 `c.def.vision`（`foes` 已经按核心的可见性筛过一遍——雾图里
 * 看不见的人压根不在 `foes` 里；这里再用曼哈顿距离收一次视野范围，取翻倍后的值）。
 *
 * 视野翻倍在扩展级 `modifyVision` 里做（`isWearerOf`），这里拿不到 vision 工具——
 * 用 `def.vision * 2`（戴面具者才走这个 handler，它就是那个 ×2 的受益者）。
 */
function visionOfCtx(c: UnitAiCtx): number {
  const base = Number(c.def.vision ?? 1);
  return Math.max(1, base) * 2;
}

export const MASK_MASK_AI: UnitAiProfile = {
  id: MASK_AI_PROFILE,
  handler: (c: UnitAiCtx): UnitAiResult => {
    const { unit: me, foes, def } = c;
    const board = boardIdOf(me);
    const range = def.range ?? 1;
    const vision = visionOfCtx(c);
    const inVision = foes
      .filter((f) => f.hp > 0 && boardIdOf(f) === board && f.id !== me.id && dist(me, f) <= vision)
      /* 追**血量最少**的（同血量取最近的） */
      .sort((a, b) => (a.hp - b.hp) || (dist(me, a) - dist(me, b)));
    const target = inVision[0];
    if (!target) return { claim: { actions: [], reason: '占据面具：视野内没有敌人' } };

    /* 这一回合已经走过了（`me.moved` = true）：只能打眼前的，或已经没事做 */
    if (me.moved) {
      if (dist(me, target) <= range) {
        return {
          claim: {
            actions: [{ type: 'ATTACK', unitId: me.id, targetId: target.id } as Action],
            reason: '占据面具：够得着就打（血量最少）',
          },
        };
      }
      return { claim: { actions: [], reason: '占据面具：这回合已经走过了' } };
    }

    const boardW = boardOf(c.state, board).w;
    const spots = [...reachableTilesOf(c.state, me).keys()].map((i) => ({ x: i % boardW, y: Math.floor(i / boardW) }));

    /* 够得着：先找「离目标更近且一步能打到」的落点（MOVE + ATTACK 同一序列） */
    const dNow = dist(me, target);
    if (dNow <= range) {
      const step = spots
        .filter((sp) => (sp.x !== me.x || sp.y !== me.y) && dist(sp, target) < dNow && dist(sp, target) <= range)
        .sort((a, b) => dist(a, target) - dist(b, target))[0];
      if (step) {
        return {
          claim: {
            actions: [
              { type: 'MOVE', unitId: me.id, x: step.x, y: step.y } as Action,
              { type: 'ATTACK', unitId: me.id, targetId: target.id } as Action,
            ],
            reason: '占据面具：靠近一步再打最弱的',
          },
        };
      }
      return {
        claim: {
          actions: [{ type: 'ATTACK', unitId: me.id, targetId: target.id } as Action],
          reason: '占据面具：够得着就打（血量最少）',
        },
      };
    }

    /* 够不着：找一格离目标更近的可走落点 */
    const best = spots
      .map((sp) => ({ sp, d: dist(sp, target) }))
      .filter((x) => x.d < dNow)
      .sort((a, b) => a.d - b.d)[0];
    if (best) {
      return {
        claim: {
          actions: [{ type: 'MOVE', unitId: me.id, x: best.sp.x, y: best.sp.y } as Action],
          reason: '占据面具：走向目标',
        },
      };
    }
    return { claim: { actions: [], reason: '占据面具：走不到目标' } };
  },
};
