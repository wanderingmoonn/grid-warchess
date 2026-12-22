/**
 * 恐怖老人 · 单兵 AI（2026-12-17）。
 *
 * 口径（作者 13:42 / 13:46 定）：
 *   · **向范围（视野 5）内最残的单位移动和攻击**——残 = 现有血量 / 满血血量（最小的那个）；
 *     不分敌我（现在各席位都是敌人——不再有友伤字段）；
 *   · **捕猎**：冷却完毕 + 半径 2 内有达标猎物（<50%）→ 释放（`tryHunt`）；
 *   · **回归**：在口袋次元里**没有敌人**时 → 回地球任意陆地格子。
 *   · 冷却每回合 -1（在 `onTurnStart` 里统一做？—— 这里作为 AI 的 handler 不做副作用；
 *     冷却递减放在 `settleElderCooldowns`，由 hooks.onTurnStart 调）。
 */
import type { Action, Unit } from '../../types.ts';
import type { UnitAiCtx, UnitAiProfile, UnitAiResult } from '../../expansions.ts';
import { boardIdOf } from '../../board.ts';
import { sameTeam } from '../../query.ts';
import { ELDER } from './data.ts';
import { huntCooldownOf, HUNT_CD_KEY } from './hunt.ts';

const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** 视野内、算数得上的单位：非自己、活着、同图、距自己 ≤ 视野（不分敌我，不含建筑）。 */
function elderTargets(c: UnitAiCtx): Unit[] {
  const s = c.state;
  const range = c.def.vision ?? 0;
  const myBoard = boardIdOf(c.unit);
  return s.units.filter(
    (f) =>
      f.id !== c.unit.id &&
      f.hp > 0 &&
      boardIdOf(f) === myBoard &&
      // 同席同类（另一只恐怖老人）不互打（2026-12-19）
      !sameTeam(s, f.owner, c.unit.owner) &&
      s.unitTypes[f.type]?.category !== 'building' &&
      dist(f, c.unit) <= range,
  );
}

/** 最残 = 现有血量/满血血量 最小。 */
function fraggest(s: UnitAiCtx['state'], list: Unit[]): Unit | null {
  let best: Unit | null = null;
  let bestRatio = Infinity;
  for (const u of list) {
    const max = s.unitTypes[u.type]?.maxHp ?? 0;
    const ratio = max > 0 ? u.hp / max : 1;
    if (ratio < bestRatio) {
      bestRatio = ratio;
      best = u;
    }
  }
  return best;
}

/** 这一回合能走到的落点（含步数）。走不动（移动力 0）返回空。 */
function steps(c: UnitAiCtx): Array<{ x: number; y: number; d: number }> {
  const move = c.def.move ?? 0;
  if (move <= 0) return [];
  const start = { x: c.unit.x, y: c.unit.y, d: 0 };
  const seen = new Map<string, { x: number; y: number; d: number }>([[`${start.x},${start.y}`, start]]);
  let frontier = [start];
  for (let i = 0; i < move; i += 1) {
    const next: typeof frontier = [];
    for (const p of frontier) {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const x = p.x + dx;
        const y = p.y + dy;
        const key = `${x},${y}`;
        if (seen.has(key)) continue;
        if (!c.api.canStandAt(c.state, boardIdOf(c.unit), x, y, c.unit.type)) continue;
        const node = { x, y, d: p.d + 1 };
        seen.set(key, node);
        next.push(node);
      }
    }
    frontier = next;
  }
  return [...seen.values()];
}

/** 冷却每回合 -1（AI 不改状态；这个由 hooks.onTurnStart 调）。 */
export function settleElderCooldowns(s: { units: Unit[] }): void {
  for (const u of s.units) {
    if (u.type !== ELDER) continue;
    if (u.hp <= 0) continue;
    const cd = huntCooldownOf(u);
    if (cd > 0) u.custom = { ...(u.custom ?? {}), [HUNT_CD_KEY]: cd - 1 };
  }
}

/** 恐怖老人的单兵 AI。 */
export const ELDER_AI: UnitAiProfile = {
  id: 'elder-stalk',
  handler: (c: UnitAiCtx): UnitAiResult => {
    const me = c.unit;
    const range = c.def.range ?? 2;

    /*
     * ⚠️ 捕猎不在 handler 里做：`c.state` 是**雾图投影（clone）**，改它不会落到真局面
     * （试过：拖进口袋次的的 view 一时，真 state 没动）。捕猎改由 `onTurnStart` 钩子
     * 在真 state 上执行（见 `elder/index.ts` 的 ELDER_HOOKS）。
     */

    // 向视野内最残的单位移动和攻击
    const targets = elderTargets(c);
    const target = fraggest(c.state, targets);
    if (target) {
      const d = dist(target, me);
      const spots = steps(c).filter((p) => p.d > 0);
      // 只挑「离目标更近、且走一步能打到」的落点（朝目标方向，不往后退；否则会横跳）
      const reachSpot = spots
        .map((sp) => ({ sp, d: dist(target, sp) }))
        .filter((x) => x.d < d && x.d <= range)
        .sort((a, b) => a.d - b.d || a.sp.d - b.sp.d || a.sp.y - b.sp.y || a.sp.x - b.sp.x)[0];
      /*
       * 2026-12-22 用户：「确保这些收容物除了收割者都是先移动再攻击，其他都不要站着不动攻击」
       * —— 当前就在射程里也**先挪一步**到「走一步能打得到」的落点再打；没落点才原地打。
       */
      if (reachSpot) {
        return {
          claim: {
            actions: [
              { type: 'MOVE', unitId: me.id, x: reachSpot.sp.x, y: reachSpot.sp.y } as Action,
              { type: 'ATTACK', unitId: me.id, targetId: target.id } as Action,
            ],
            reason: `恐怖老人：朝最残的 ${target.type} 走，走到就打`,
          },
        };
      }
      if (d <= range) {
        return { claim: { actions: [{ type: 'ATTACK', unitId: me.id, targetId: target.id } as Action], reason: `恐怖老人：打最残的 ${target.type}` } };
      }
      if (spots.length > 0) {
        const best = spots
          .map((sp) => ({ sp, d: dist(target, sp) }))
          .sort((a, b) => a.d - b.d || a.sp.d - b.sp.d || a.sp.y - b.sp.y || a.sp.x - b.sp.x)[0]!;
        if (best.d < d) {
          return { claim: { actions: [{ type: 'MOVE', unitId: me.id, x: best.sp.x, y: best.sp.y } as Action], reason: `恐怖老人：朝最残的 ${target.type} 走` } };
        }
      }
    }

    // ③ 回归：跨图（口袋次元 → 地球）MOVE 动作做不到 → 由 `onTurnStart` 钩子在真 state 上直接搬
    //    （见 elder/index.ts 的 ELDER_HOOKS.onTurnStart）。这里不再提 MOVE。
    return { claim: { actions: [], reason: '恐怖老人：没有事做' } };
  },
};

