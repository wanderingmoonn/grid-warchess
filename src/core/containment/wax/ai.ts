/**
 * 增殖蜡像 · 单兵 AI（S5，2026-12-17）。
 *
 * 作者 10:58 / 11:02 定：
 *   · **向着视野中最近的非增殖蜡像单位移动**（打最近的、不是蜡像的单位）——不分敌我
 *     （各席位都是敌人；不再有友伤字段），排除：自己、蜡像（`type === 'wax-effigy'`）、城市/建筑
 *     （`category === 'building'`）；
 *   · **若视野中没有（这类）单位** → **攻击城市**（`SIEGE`，视野里可见的敌方城），
 *     同时**和其他同类散开**；
 *   · **散开算法抄黑暗动乱的暗影（`shade-spread`）**：同类太近就选一个离同伴最远、
 *     离敌人不过分近的落点（`score = away*2 − near*0.3`，`near` 封顶 12——防 Infinity 坑）；
 *     `steps(c, move)` BFS 可走落点。
 *
 * 行为骨架同雕像 `statue-stalk`：够得着就 `ATTACK`、够不着就走向目标，走完能打顺手打。
 */
import type { Action, Unit } from '../../types.ts';
import type { UnitAiCtx, UnitAiProfile, UnitAiResult } from '../../expansions.ts';
import { boardIdOf } from '../../board.ts';
import { WAX } from './data.ts';

const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** 视野里、算数得上的目标：非蜡像、非建筑、非自己；同一张图、距自己 ≤ 视野（不分敌我）。 */
function waxTargets(c: UnitAiCtx): Unit[] {
  const s = c.state;
  const range = c.def.vision ?? 0;
  const myBoard = boardIdOf(c.unit);
  return s.units.filter(
    (f) =>
      f.id !== c.unit.id &&
      f.hp > 0 &&
      boardIdOf(f) === myBoard &&
      f.type !== WAX &&
      s.unitTypes[f.type]?.category !== 'building' &&
      dist(f, c.unit) <= range,
  );
}

/** 视野里最近的、看得见的敌方城市（左上角距离）。 */
function nearbyEnemyCities(c: UnitAiCtx): Array<{ city: { id: string; x: number; y: number; size: number }; dist: number }> {
  const s = c.state;
  const out: Array<{ city: { id: string; x: number; y: number; size: number }; dist: number }> = [];
  for (const city of s.cities) {
    if (!city.owner || city.owner === c.unit.owner) continue;
    if (city.ruined) continue;
    if (dist(c.unit, city) > (c.def.vision ?? 0)) continue; // 视野内
    out.push({ city: city as never, dist: dist(c.unit, city) });
  }
  out.sort((a, b) => a.dist - b.dist || String(a.city.id).localeCompare(String(b.city.id)));
  return out;
}

/** 在落点 spot 上能不能打到某座城（逐格问 `canSiegeAt`，城的边长可能不是 2）。 */
function canHitCityHere(c: UnitAiCtx, spot: { x: number; y: number }, city: { id: string; x: number; y: number; size: number }): boolean {
  const probe: Unit = { ...c.unit, x: spot.x, y: spot.y };
  for (let dy = 0; dy < city.size; dy += 1) {
    for (let dx = 0; dx < city.size; dx += 1) {
      if (c.api.canSiegeAt(c.state, probe, city as never, city.x + dx, city.y + dy)) return true;
    }
  }
  return false;
}

/** 这一回合能走到的落点（含步数）。走不动（移动力 0）返回空。抄 shade-spread 的 steps。 */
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

/**
 * 和同类散开（抄 `shade-spread`）：同类太近（≤3 格内）就找一个离同伴最远、
 * 离敌人不过分近的落点。返回要移动到的落点（没有合适的返回 null）。
 */
function spreadSpot(c: UnitAiCtx): { x: number; y: number } | null {
  /* 从全图找蜡像同类（比 c.allies 稳：c.allies 只认同席，蜡像若不在独立席位就找不到同类） */
  const kin = c.state.units.filter((a) => a.type === WAX && a.id !== c.unit.id && a.hp > 0);
  if (kin.length === 0) return null;
  if (Math.min(...kin.map((k) => dist(k, c.unit))) > 3) return null;
  const tiles = steps(c).filter((p) => p.d > 0);
  let best: { x: number; y: number } | null = null;
  let bestScore = -Infinity;
  for (const p of tiles) {
    const away = Math.min(...kin.map((k) => dist(k, p)));
    // near 封顶 12：场上没有敌人时 nearestFoe 返回 Infinity 会把 score 变 -Infinity（踩过的坑）
    const near = Math.min(nearestFoe(c, p), 12);
    const score = away * 2 - near * 0.3;
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }
  return best;
}

/** 离最近敌人有多远（没有敌人时 Infinity）。 */
function nearestFoe(c: UnitAiCtx, at: { x: number; y: number }): number {
  return Math.min(...c.foes.map((f) => dist(f, at)), Infinity);
}

/** 增殖蜡像的单兵 AI。 */
export const WAX_AI: UnitAiProfile = {
  id: 'wax-spread',
  handler: (c: UnitAiCtx): UnitAiResult => {
    const me = c.unit;
    const range = c.def.range ?? 1;
    const targets = waxTargets(c);

    if (targets.length > 0) {
      // ① 有目标：挑最近的（同距离按坐标稳定排序）
      const target = [...targets].sort(
        (a, b) => dist(a, me) - dist(b, me) || a.y - b.y || a.x - b.x,
      )[0]!;
      const d = dist(target, me);
      const spots0 = steps(c).filter((p) => p.d > 0);
      /*
       * 2026-12-22 用户：「确保这些收容物除了收割者都是先移动再攻击，其他都不要站着不动攻击」
       * —— 能原地打也**先挪一步**到「离目标更近、走一步能打到」的落点再打（朝目标方向，
       * 不往后退；否则会在两点之间横跳）。没有这样的落点才原地打。
       */
      if (d <= range) {
        const nearer = spots0
          .filter((sp) => dist(target, sp) < d && dist(target, sp) <= range)
          .sort((a, b) => dist(target, a) - dist(target, b) || a.d - b.d || a.y - b.y || a.x - b.x)[0];
        if (nearer) {
          return {
            claim: {
              actions: [
                { type: 'MOVE', unitId: me.id, x: nearer.x, y: nearer.y } as Action,
                { type: 'ATTACK', unitId: me.id, targetId: target.id } as Action,
              ],
              reason: `蜡像：先挪一步再打最近的 ${target.type}`,
            },
          };
        }
        return { claim: { actions: [{ type: 'ATTACK', unitId: me.id, targetId: target.id } as Action], reason: `蜡像：打最近的 ${target.type}` } };
      }
      // 够不着 → 朝它走（挑离目标最近的可走落点），走完能打顺手打
      const spots = spots0;
      if (spots.length === 0) return { claim: { actions: [], reason: '蜡像：走不动（四周围满了）' } };
      const best = spots
        .map((sp) => ({ sp, d: dist(target, sp) }))
        .sort((a, b) => a.d - b.d || a.sp.d - b.sp.d || a.sp.y - b.sp.y || a.sp.x - b.sp.x)[0]!;
      if (best.d >= d) return { claim: { actions: [], reason: '蜡像：没有更近的落点' } };
      const acts: Action[] = [{ type: 'MOVE', unitId: me.id, x: best.sp.x, y: best.sp.y } as Action];
      if (best.d <= range) acts.push({ type: 'ATTACK', unitId: me.id, targetId: target.id } as Action);
      return { claim: { actions: acts, reason: `蜡像：朝 ${target.type} 走` } };
    }

    /*
     * ② 视野里**没有可攻击目标** → **先和视野里的同类散开**（用户 2026-12-17 13:17：
     * "视野里面没有可以攻击的目标时就要和视野里的同类散开"）。放在砸城之前：
     * 以前没单位但视野里有城 → 直接砸城/朝城走，不散开 → 散得不够。
     */
    const sp0 = spreadSpot(c);
    if (sp0) {
      return { claim: { actions: [{ type: 'MOVE', unitId: me.id, x: sp0.x, y: sp0.y } as Action], reason: '蜡像：视野里没目标，和同类散开' } };
    }

    // ③ 视野里没有（非蜡像的）单位 → 攻击城市
    const cities = nearbyEnemyCities(c);
    if (cities.length > 0) {
      // 2026-12-22 先移动再攻击：先找「走一步能砸城」的落点（原地能砸也先挪）；没有才原地砸
      for (const sp of steps(c).filter((p) => p.d > 0)) {
        for (const { city } of cities) {
          if (!canHitCityHere(c, sp, city)) continue;
          return {
            claim: {
              actions: [
                { type: 'MOVE', unitId: me.id, x: sp.x, y: sp.y } as Action,
                { type: 'SIEGE', unitId: me.id, cityId: city.id } as Action,
              ],
              reason: '蜡像：走过去砸城',
            },
          };
        }
      }
      // 没有能走到的砸城落点 → 原地能砸就砸
      for (const { city } of cities) {
        if (canHitCityHere(c, { x: me.x, y: me.y }, city)) {
          return { claim: { actions: [{ type: 'SIEGE', unitId: me.id, cityId: city.id } as Action], reason: '蜡像：视野里没单位，砸城' } };
        }
      }
      // 离城远 → 朝最近的城走（顺带散开）
      const spots = steps(c).filter((p) => p.d > 0);
      if (spots.length > 0) {
        const nearCity = cities[0]!;
        const best = spots
          .map((sp) => ({ sp, d: dist(nearCity.city, sp) }))
          .sort((a, b) => a.d - b.d || a.sp.y - b.sp.y || a.sp.x - b.sp.x)[0]!;
        if (best.d < dist(nearCity.city, me)) {
          return { claim: { actions: [{ type: 'MOVE', unitId: me.id, x: best.sp.x, y: best.sp.y } as Action], reason: '蜡像：朝城走' } };
        }
      }
    }

    return { claim: { actions: [], reason: '蜡像：视野里什么都没有' } };
  },
};
