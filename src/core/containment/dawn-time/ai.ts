/**
 * 「破晓之时」· 凝胶团块的单兵 AI（profile id `gel-lump`）。
 *
 * 口径（作者 2026-12-24 定）：**优先打建筑和城市**；没有建筑（和城市）时打单位。
 *
 * 骨架抄「不灭孽蜥」的 AI（`lizard/ai.ts`）：
 *   · 可达落点用引擎同一把尺子 `reachableTilesOf`（就是玩家看到的可达格）；
 *   · 能打就打，够不着就朝目标走；一回合先走再打（`claim` 里 MOVE 在前、ATTACK 在后）；
 *   · 只看 `c.state`（雾图投影）里的东西——不隔墙透视。
 */
import type { Action, City, Unit } from '../../types.ts';
import type { UnitAiCtx, UnitAiProfile, UnitAiResult } from '../../expansions.ts';
import { boardIdOf, xyOn } from '../../board.ts';
import { reachableTilesOf, sameTeam } from '../../query.ts';
import { GEL_AI_PROFILE_ID } from './data.ts';

const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** 这一回合能走到的落点（步耗，来自引擎的可达集；没有就空） */
function steps(c: UnitAiCtx): Array<{ x: number; y: number; d: number }> {
  const board = boardIdOf(c.unit);
  const reach = reachableTilesOf(c.state, c.unit);
  const out: Array<{ x: number; y: number; d: number }> = [];
  if (!reach || reach.size === 0) return out;
  for (const [idx, cost] of reach) {
    const cell = xyOn(c.state, board, idx);
    if (!cell) continue;
    if (cell.x === c.unit.x && cell.y === c.unit.y) continue;
    out.push({ x: cell.x, y: cell.y, d: cost });
  }
  return out;
}

/** 这座城能不能在 spot 上砸到（逐格问 canSiegeAt，城的边长可能不是 2） */
function canHitCityHere(c: UnitAiCtx, spot: { x: number; y: number }, city: City): boolean {
  const probe: Unit = { ...c.unit, x: spot.x, y: spot.y };
  const size = city.size ?? 2;
  for (let dy = 0; dy < size; dy += 1) {
    for (let dx = 0; dx < size; dx += 1) {
      if (c.api.canSiegeAt(c.state, probe, city, city.x + dx, city.y + dy)) return true;
    }
  }
  return false;
}

/** 同一个目标：在 spot 上能不能打到它（建筑单位按射程；城市按 canSiegeAt） */
function canHitHere(c: UnitAiCtx, spot: { x: number; y: number }, target: { kind: 'unit'; unit: Unit } | { kind: 'city'; city: City }): boolean {
  const range = c.def.range ?? 1;
  if (target.kind === 'city') return canHitCityHere(c, spot, target.city);
  const probe: Unit = { ...c.unit, x: spot.x, y: spot.y };
  const d = c.api.strikeDistance(c.state, probe, target.unit);
  return d <= range;
}

function targetPos(t: { kind: 'unit'; unit: Unit } | { kind: 'city'; city: City }): { x: number; y: number } {
  return t.kind === 'city' ? { x: t.city.x, y: t.city.y } : { x: t.unit.x, y: t.unit.y };
}

function targetDist(c: UnitAiCtx, t: { kind: 'unit'; unit: Unit } | { kind: 'city'; city: City }): number {
  if (t.kind === 'city') return c.api.distToCity(c.unit, t.city);
  return dist(c.unit, t.unit);
}

type Target =
  | { kind: 'unit'; unit: Unit }
  | { kind: 'city'; city: City };

function attackAction(me: Unit, t: Target): Action {
  return t.kind === 'city'
    ? ({ type: 'SIEGE', unitId: me.id, cityId: t.city.id } as Action)
    : ({ type: 'ATTACK', unitId: me.id, targetId: t.unit.id } as Action);
}

/** 朝目标走一步（若走到能打的位置更好）；走不动就原地打 / 什么也不做 */
function approachOrAttack(c: UnitAiCtx, t: Target, reason: string): UnitAiResult {
  const me = c.unit;
  const spots = steps(c);
  /* 能走：优先走到「能打到它」的落点（最近的那个），否则走到离它最近的落点 */
  if (!me.moved && spots.length > 0) {
    const tp = targetPos(t);
    const hit = spots.filter((sp) => canHitHere(c, sp, t));
    if (hit.length > 0) {
      /* 能打的落点里挑：离目标近的优先，其次步耗小的 */
      hit.sort((a, b) => dist(a, tp) - dist(b, tp) || a.d - b.d || a.y - b.y || a.x - b.x);
      const best = hit[0]!;
      return {
        claim: {
          actions: [
            { type: 'MOVE', unitId: me.id, x: best.x, y: best.y } as Action,
            attackAction(me, t),
          ],
          reason: `${reason}：走到能打的位置再打`,
        },
      };
    }
    const nearest = [...spots].sort((a, b) => dist(a, tp) - dist(b, tp) || a.d - b.d || a.y - b.y || a.x - b.x)[0]!;
    const nowD = dist(me, tp);
    /* 被挡（最近的落点和现在一样远）也照样走——绕到旁边那格，下一手就能打到；
     * 只排除"走了反而更远"的落点。 */
    if (dist(nearest, tp) <= nowD) {
      return {
        claim: { actions: [{ type: 'MOVE', unitId: me.id, x: nearest.x, y: nearest.y } as Action], reason: `${reason}：朝目标走` },
      };
    }
  }
  /* 不能走 / 走不动 / 已经很近：就在原地打（能打就打） */
  if (canHitHere(c, { x: me.x, y: me.y }, t)) {
    return { claim: { actions: [attackAction(me, t)], reason } };
  }
  return { claim: { actions: [], reason: `${reason}：够不着` } };
}

export const GEL_AI: UnitAiProfile = {
  id: GEL_AI_PROFILE_ID,
  handler: (c: UnitAiCtx): UnitAiResult => {
    const s = c.state;
    const me = c.unit;
    const myBoard = boardIdOf(me);

    /* ① 优先：建筑单位（除了自己） + 非废墟有主的城市（同一张图、不是同队） */
    const buildings: Unit[] = s.units.filter(
      (u) =>
        u.id !== me.id &&
        u.hp > 0 &&
        boardIdOf(u) === myBoard &&
        s.unitTypes[u.type]?.category === 'building' &&
        !sameTeam(s, u.owner, me.owner),
    );
    const cities: City[] = s.cities.filter(
      (city) =>
        city.owner !== null &&
        city.ruined !== true &&
        boardIdOf(city) === myBoard &&
        !sameTeam(s, city.owner, me.owner),
    );
    const pri: Target[] = [
      ...buildings.map((u) => ({ kind: 'unit' as const, unit: u })),
      ...cities.map((city) => ({ kind: 'city' as const, city })),
    ];
    if (pri.length > 0) {
      /* 先打能打到的；都能打/都不能打就挑最近的 */
      const inRange = pri.filter((t) => canHitHere(c, { x: me.x, y: me.y }, t));
      const pool = inRange.length > 0 ? inRange : pri;
      pool.sort((a, b) => targetDist(c, a) - targetDist(c, b));
      const t = pool[0]!;
      const label = t.kind === 'city' ? '破晓之时：砸城' : '破晓之时：拆建筑';
      return approachOrAttack(c, t, label);
    }

    /* ② 没有建筑和城市：打单位（自己人/同队不打） */
    const units: Unit[] = s.units.filter(
      (u) =>
        u.id !== me.id &&
        u.hp > 0 &&
        boardIdOf(u) === myBoard &&
        s.unitTypes[u.type]?.category !== 'building' &&
        !sameTeam(s, u.owner, me.owner),
    );
    if (units.length > 0) {
      const inRange = units.filter((u) => canHitHere(c, { x: me.x, y: me.y }, { kind: 'unit', unit: u }));
      const pool = inRange.length > 0 ? inRange : units;
      pool.sort((a, b) => dist(me, a) - dist(me, b) || a.id.localeCompare(b.id));
      return approachOrAttack(c, { kind: 'unit', unit: pool[0]! }, '破晓之时：打单位');
    }

    return { claim: { actions: [], reason: '破晓之时：没有目标' } };
  },
};
