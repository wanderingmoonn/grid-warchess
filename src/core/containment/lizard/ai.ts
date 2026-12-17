/**
 * 不灭孽蜥 · 单兵 AI（L4，2026-12-17；2026-12-17 晚改：随机移动固定落点 + 能攻城）。
 *
 * 口径（作者 15:42 / 15:50 / 23:35）：
 *   1. 视野内**有人可打**：盯住**对自己累计造成伤害最多**的那个（`custom['lizard:dmgTaken']`）；
 *      没有伤害账 → 盯**最近**的（视野内）；够得着就打，够不着就朝它走，走完能打顺手打。
 *   2. 视野内**一个能打的单位都没有**：朝**视野内的城市**走、够得着就砸（`SIEGE`）
 *      —— 以前它只找单位，眼前一座城也不砸（作者：现在甚至不会攻击城市）。
 *   3. 连城都没有：**随机移动**——在可走落点里挑一格走（种子 `hashPick`，回放一致）。
 *      ⚠️ **一次随机移动的落点定下来就不再换**（存 `custom['lizard:roam']`），直到看见人或
 *      走完为止。以前每手重算，结果它在几格之间来回横跳——"移动很迷惑"，作者 23:35 报。
 *   4. 不分敌我（有友伤，视野里的自己人也打）；不透视视野外（看不到就不知道人在哪）。
 */
import type { Action, Unit } from '../../types.ts';
import type { UnitAiCtx, UnitAiProfile, UnitAiResult } from '../../expansions.ts';
import { boardIdOf } from '../../board.ts';
import { adaptOf } from './adapt.ts';

const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

/** 累计伤害账 */
export const DMG_TAKEN_KEY = 'lizard:dmgTaken';
export function dmgTakenOf(u: Unit): Record<string, number> {
  const r = (u.custom as Record<string, unknown> | undefined)?.[DMG_TAKEN_KEY];
  return (r && typeof r === 'object' ? r : {}) as Record<string, number>;
}
export function addDmgTaken(u: Unit, attackerId: string, n: number): void {
  if (n <= 0) return;
  const cur = dmgTakenOf(u);
  u.custom = { ...(u.custom ?? {}), [DMG_TAKEN_KEY]: { ...cur, [attackerId]: (cur[attackerId] ?? 0) + n } };
}

/** 视野内可攻击的目标：非自己、活着、同图、距自己 ≤ 视野（不分敌我，不含建筑）。 */
function targetsInVision(c: UnitAiCtx): Unit[] {
  const s = c.state;
  const range = c.def.vision ?? 0;
  const myBoard = boardIdOf(c.unit);
  return s.units.filter(
    (f) =>
      f.id !== c.unit.id &&
      f.hp > 0 &&
      boardIdOf(f) === myBoard &&
      s.unitTypes[f.type]?.category !== 'building' &&
      dist(f, c.unit) <= range,
  );
}


/** 视野内、有主的城市（不比阵营：孽蜥友伤，自己人的城也砸）——左上角距离 ≤ 视野。 */
function citiesInVision(c: UnitAiCtx): Array<{ city: { id: string; x: number; y: number; size: number }; dist: number }> {
  const s = c.state;
  const range = c.def.vision ?? 0;
  const myBoard = boardIdOf(c.unit);
  const out: Array<{ city: { id: string; x: number; y: number; size: number }; dist: number }> = [];
  for (const city of s.cities) {
    if (!city.owner || city.ruined) continue;
    if (boardIdOf(city) !== myBoard) continue;
    const d = Math.abs(city.x - c.unit.x) + Math.abs(city.y - c.unit.y);
    if (d > range) continue;
    out.push({ city: city as never, dist: d });
  }
  out.sort((a, b) => a.dist - b.dist || String(a.city.id).localeCompare(String(b.city.id)));
  return out;
}

/** 在 spot 上能不能砸到这座城（逐格问 canSiegeAt）。 */
function canHitCityHere(c: UnitAiCtx, spot: { x: number; y: number }, city: { id: string; x: number; y: number; size: number }): boolean {
  const probe: Unit = { ...c.unit, x: spot.x, y: spot.y };
  for (let dy = 0; dy < city.size; dy += 1) {
    for (let dx = 0; dx < city.size; dx += 1) {
      if (c.api.canSiegeAt(c.state, probe, city as never, city.x + dx, city.y + dy)) return true;
    }
  }
  return false;
}

/**
 * 视野里没人、也没城时：**随机移动**——在可走落点里随机挑一格（用种子的 hashPick，确定性、回放一致）。
 * ⚠️ 不许挑"最近的敌人"：那等于隔墙透视（作者 2026-12-17）。
 */
function randomStep(c: UnitAiCtx): { x: number; y: number } | null {
  const spots = steps(c).filter((p) => p.d > 0);
  if (spots.length === 0) return null;
  // 这一回合上一次挑的落点还站着就继续用（不然每手重算 → 来回横跳；作者 23:35）
  const roam = (c.unit.custom as Record<string, unknown> | undefined)?.['lizard:roam'] as
    { turn?: number; x?: number; y?: number } | undefined;
  if (roam && roam.turn === c.state.turn && typeof roam.x === 'number' && typeof roam.y === 'number'
    && spots.some((p) => p.x === roam.x && p.y === roam.y)) {
    return { x: roam.x, y: roam.y };
  }
  // salt 用单位 id 的字符和 + 位置：同一回合同一只孽蜥结果固定，不同孽蜥/不同回合各不相同
  let idSum = 0;
  for (let i = 0; i < c.unit.id.length; i += 1) idSum += c.unit.id.charCodeAt(i);
  const pick = spots[c.api.hashPick(c.state, c.unit.x * 97 + c.unit.y * 61 + idSum, spots.length)] ?? spots[0]!;
  c.unit.custom = { ...(c.unit.custom ?? {}), 'lizard:roam': { turn: c.state.turn, x: pick.x, y: pick.y } };
  return { x: pick.x, y: pick.y };
}

/** 这一回合能走到的落点（含步数，走 adapt 后的移动力） */
function steps(c: UnitAiCtx): Array<{ x: number; y: number; d: number }> {
  const move = (c.def.move ?? 0) + adaptOf(c.unit).movePlus;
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

export const LIZARD_AI: UnitAiProfile = {
  id: 'lizard-stalk',
  handler: (c: UnitAiCtx): UnitAiResult => {
    const me = c.unit;
    const range = (c.def.range ?? 1) + adaptOf(me).rangePlus;
    const targets = targetsInVision(c);

    /** 朝某个目标走一步（够不着）/ 贴脸就打 */
    const approach = (target: Unit, label: string): UnitAiResult => {
      const d = dist(target, me);
      if (d <= range) {
        return { claim: { actions: [{ type: 'ATTACK', unitId: me.id, targetId: target.id } as Action], reason: label } };
      }
      const spots = steps(c).filter((p) => p.d > 0);
      if (spots.length > 0) {
        const best = spots
          .map((sp) => ({ sp, d: dist(target, sp) }))
          .sort((a, b) => a.d - b.d || a.sp.d - b.sp.d || a.sp.y - b.sp.y || a.sp.x - b.sp.x)[0]!;
        if (best.d < d) {
          const acts: Action[] = [{ type: 'MOVE', unitId: me.id, x: best.sp.x, y: best.sp.y } as Action];
          if (best.d <= range) acts.push({ type: 'ATTACK', unitId: me.id, targetId: target.id } as Action);
          return { claim: { actions: acts, reason: `${label}：朝 ${target.type} 走` } };
        }
      }
      return { claim: { actions: [], reason: `${label}：走不到` } };
    };

    if (targets.length > 0) {
      // ① 视野内对自己累计造成伤害最多的
      const dmg = dmgTakenOf(me);
      const withDmg = targets.filter((t) => (dmg[t.id] ?? 0) > 0);
      let target: Unit;
      if (withDmg.length > 0) {
        target = [...withDmg].sort((a, b) => (dmg[b.id] ?? 0) - (dmg[a.id] ?? 0) || dist(a, me) - dist(b, me) || a.y - b.y || a.x - b.x)[0]!;
      } else {
        // ② 没有 → 最近的
        target = [...targets].sort((a, b) => dist(a, me) - dist(b, me) || a.y - b.y || a.x - b.x)[0]!;
      }
      const d = dist(target, me);
      if (d <= range) {
        return { claim: { actions: [{ type: 'ATTACK', unitId: me.id, targetId: target.id } as Action], reason: `不灭孽蜥：打 ${target.type}${withDmg.length ? '（伤害最多）' : '（最近）'}` } };
      }
      return approach(target, '不灭孽蜥');
    }

    // ③ 视野里没人但有城市 → 砸城：原地够得着就砸，走一步能砸就过去砸，否则朝最近的城走
    const cities = citiesInVision(c);
    if (cities.length > 0) {
      for (const { city } of cities) {
        if (canHitCityHere(c, { x: me.x, y: me.y }, city)) {
          return { claim: { actions: [{ type: 'SIEGE', unitId: me.id, cityId: city.id } as Action], reason: '不灭孽蜥：视野里没单位，砸城' } };
        }
      }
      const allSpots = steps(c).filter((p) => p.d > 0);
      for (const sp of allSpots) {
        for (const { city } of cities) {
          if (!canHitCityHere(c, sp, city)) continue;
          return {
            claim: {
              actions: [
                { type: 'MOVE', unitId: me.id, x: sp.x, y: sp.y } as Action,
                { type: 'SIEGE', unitId: me.id, cityId: city.id } as Action,
              ],
              reason: '不灭孽蜥：走过去砸城',
            },
          };
        }
      }
      const near = cities[0]!;
      const cityBest = allSpots
        .map((sp) => ({ sp, d: Math.abs(near.city.x - sp.x) + Math.abs(near.city.y - sp.y) }))
        .sort((a, b) => a.d - b.d || a.sp.d - b.sp.d || a.sp.y - b.sp.y || a.sp.x - b.sp.x)[0];
      if (cityBest && cityBest.d < near.dist) {
        return {
          claim: {
            actions: [{ type: 'MOVE', unitId: me.id, x: cityBest.sp.x, y: cityBest.sp.y } as Action],
            reason: '不灭孽蜥：朝城走',
          },
        };
      }
    }

    // ④ 视野里人也无、城也无 → 随机移动（从种子的 hashPick 取随机；不透视视野外）
    const spot = randomStep(c);
    if (!spot) return { claim: { actions: [], reason: '不灭孽蜥：视野里没有目标' } };
    return {
      claim: {
        actions: [{ type: 'MOVE', unitId: me.id, x: spot.x, y: spot.y } as Action],
        reason: '不灭孽蜥：视野里没有目标，随机移动',
      },
    };
  },
};
