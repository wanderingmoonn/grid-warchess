/**
 * 雕像的单兵 AI：朝自己视野内最近的目标走，攻击它；不打城市 / 不打雕像。
 *
 * 口径（作者 2026-12-16 23:37 定）：打视野里所有「不是雕像、不是城市」的单位（现在
 * 同类都在 `@statue` 席、天然互不打；别的席位都是敌人）。排除三样：自己、雕像
 * （`type === 'statue'`）、城市/建筑（`category === 'building'`）。仍在**同一张图**、
 * **自己视野（9 格）内**。
 *
 * 行为：
 *   1. 视野里**没有**目标 → 原地不动（`claim` 空动作 = 接管但不动）；
 *   2. 挑一个**最近**的（同距离按坐标稳定排序）；
 *   3. 已经够得着（射程 1 贴脸）→ 打它；
 *   4. 够不着 → 朝它走：从可走落点里挑一个离目标最近的，走过去之后还够得着就顺手打；
 *      走不了（被凝视：`moved` / `acted` 已被置真）→ 原地不动。
 */
import type { Action, Unit } from '../../types.ts';
import type { UnitAiCtx, UnitAiProfile, UnitAiResult } from '../../expansions.ts';
import { boardIdOf } from '../../board.ts';
import { STATUE } from './data.ts';

/** 雕像的视野里、算数得上的目标（非城市、非雕像、非自己——不分敌我）。 */
function statueTargets(c: UnitAiCtx): Unit[] {
  const s = c.state;
  const range = c.def.vision ?? 0;
  const myBoard = boardIdOf(c.unit);
  /*
   * 不从 `c.foes` 筛：那一份只有敌方，打自己人得自己从 `s.units` 里拿。
   */
  return s.units.filter(
    (f) =>
      f.id !== c.unit.id &&
      f.hp > 0 &&
      boardIdOf(f) === myBoard &&
      f.type !== STATUE &&
      s.unitTypes[f.type]?.category !== 'building' &&
      Math.abs(f.x - c.unit.x) + Math.abs(f.y - c.unit.y) <= range,
  );
}

/** 这一回合能走到的落点（含步数）。走不动（移动力 0）返回空。 */
function reachableSpots(c: UnitAiCtx): Array<{ x: number; y: number; cost: number }> {
  const s = c.state;
  const me = c.unit;
  const range = c.def.move ?? 0;
  if (range <= 0) return [];
  // BFS：按步数（不是步耗）——雕像移 8 够用了，简单直接
  const out: Array<{ x: number; y: number; cost: number }> = [];
  const seen = new Set<string>([`${me.x},${me.y}`]);
  let frontier = [{ x: me.x, y: me.y, cost: 0 }];
  while (frontier.length > 0) {
    const next: typeof frontier = [];
    for (const p of frontier) {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const x = p.x + dx;
        const y = p.y + dy;
        const key = `${x},${y}`;
        if (seen.has(key)) continue;
        // 站不站得住由 api 判（地形、占位、友军）
        if (!c.api.canStandAt(s, boardIdOf(me), x, y, me.type)) continue;
        seen.add(key);
        const cost = p.cost + 1;
        out.push({ x, y, cost });
        next.push({ x, y, cost });
      }
    }
    if (next.length === 0) break;
    if ((next[0]?.cost ?? 0) > (c.def.move ?? 0)) break;
    frontier = next;
  }
  return out;
}

/** 雕像的单兵 AI。 */
export const STATUE_AI: UnitAiProfile = {
  id: 'statue-stalk',
  handler: (c: UnitAiCtx): UnitAiResult => {
    const me = c.unit;
    const range = c.def.range ?? 1;

    const targets = statueTargets(c);
    if (targets.length === 0) return { claim: { actions: [], reason: '雕像：视野里没有目标' } };

    const target = [...targets].sort(
      (a, b) =>
        Math.abs(a.x - me.x) + Math.abs(a.y - me.y) - (Math.abs(b.x - me.x) + Math.abs(b.y - me.y)) ||
        a.y - b.y ||
        a.x - b.x,
    )[0]!;

    const dist = Math.abs(target.x - me.x) + Math.abs(target.y - me.y);
    /*
     * 2026-12-22 用户：「确保这些收容物除了收割者都是先移动再攻击，其他都不要站着不动攻击」
     * —— 当前就能打（dist ≤ 射程）也**先挪一步**到「走一步能打得到」的落点再打；
     * 实在没有能打的可走落点，才原地打。
     */
    const spots = reachableSpots(c);
    // 只挑「离目标更近、且走一步能打到」的落点（朝目标方向，不往后退；否则会横跳）
    const hitSpots = spots
      .map((sp) => ({ sp, d: Math.abs(target.x - sp.x) + Math.abs(target.y - sp.y) }))
      .filter((x) => x.d < dist && x.d <= range)
      .sort((a, b) => a.d - b.d || a.sp.cost - b.sp.cost || a.sp.y - b.sp.y || a.sp.x - b.sp.x);
    if (hitSpots.length > 0) {
      const h = hitSpots[0]!;
      return {
        claim: {
          actions: [
            { type: 'MOVE', unitId: me.id, x: h.sp.x, y: h.sp.y } as Action,
            { type: 'ATTACK', unitId: me.id, targetId: target.id } as Action,
          ],
          reason: `雕像：挪一步再打最近的 ${target.type}`,
        },
      };
    }
    if (dist <= range) {
      return {
        claim: {
          actions: [{ type: 'ATTACK', unitId: me.id, targetId: target.id } as Action],
          reason: `雕像：打最近的 ${target.type}`,
        },
      };
    }

    // 够不着 → 找离目标最近的可走落点
    if (spots.length === 0) {
      return { claim: { actions: [], reason: '雕像：走不动（被注视？）' } };
    }
    const best = spots
      .map((sp) => ({
        sp,
        d: Math.abs(target.x - sp.x) + Math.abs(target.y - sp.y),
      }))
      .sort((a, b) => a.d - b.d || a.sp.cost - b.sp.cost || a.sp.y - b.sp.y || a.sp.x - b.sp.x)[0]!;
    if (best.d >= dist) {
      // 走了也没更近（比如被围住）→ 原地
      return { claim: { actions: [], reason: '雕像：没有更近的落点' } };
    }
    return {
      claim: { actions: [{ type: 'MOVE', unitId: me.id, x: best.sp.x, y: best.sp.y } as Action], reason: `雕像：朝 ${target.type} 走` },
    };
  },
};
