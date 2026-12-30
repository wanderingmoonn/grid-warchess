import { aiActionKey } from './ai-meta.ts';
import { isNaval } from './naval.ts';
import {
  markOldPositions, offerMove, prioritizeCover, supportMoves, type Assignment, type Choice, type Contacts,
} from './ai-recovery.ts';
import { emptyReturn, riskyReturn, type TacticalMap } from './ai-tactics.ts';
import { boardIdOf, EARTH, idxOn } from './board.ts';
import { visibleCityFire } from './campaign-defense.ts';
import type { PlayerView } from './fog.ts';
import { distance, tileAtOn, xyOn } from './query.ts';
import {
  attackableTargets, canAttack, canMove, cityAt, cityGarrison, distToCity, effectiveRange, effectiveRangeAgainst,
  isAirborne, isArmed, movePower, previewAttack, reachableTiles, sameTeam, siegeTargets, underConstruction,
  unitLayer, visionOf,
} from './rules.ts';
import { visionCircleCells } from './sight.ts';
import { blocksVisionOf } from './block-vision-hook.ts';
import type { Action, City, GameState, Unit } from './types.ts';

type Move = Extract<Action, { type: 'MOVE' }>;
type Field = (s: GameState, city: City) => number[];

/** 覆盖付款当轮和随后两轮。只认本次成功付款，失守、易手或主动弃城即停止。 */
export function rebuiltFront(s: GameState, abandoned?: string | null): City[] {
  const memory = s.aiFocus?.[s.current]?.rebuilds;
  if (!memory || s.config.freeRebuild) return [];
  return s.cities.filter(c => {
    const last = memory[c.id];
    if (!last || c.id === abandoned || c.ruined || c.owner !== s.current || c.capturedTurn !== last.turn ||
        boardIdOf(c) !== EARTH || c.statsKnown === false) return false;
    const age = (s.round ?? s.turn) - last.round;
    return age >= 0 && age < 3;
  });
}

/** 只登记实际选中的调防移动。下一轮可以换人，本轮仍能出手。 */
export function notePost(s: GameState, order: Assignment | undefined, action: Action): void {
  if (!order || action !== order.move) return;
  const me = s.current, focus = s.aiFocus?.[me], last = focus?.rebuilds?.[order.site];
  if (!last) return;
  const post = { turn: s.turn, unitId: order.move.unitId };
  const rebuilds = { ...focus.rebuilds, [order.site]: { ...last, post } };
  s.aiFocus = { ...s.aiFocus, [me]: { ...focus, rebuilds } };
}

function fighter(s: GameState, u: Unit): boolean {
  return s.unitTypes[u.type]?.category === 'combat' && isArmed(s, u);
}

/** 为最后一名守军留出城内换位、脱险、夺城、歼敌和压制攻城火力的选择。 */
function keepGuard(s: GameState, city: City, guard: Unit, choices: Choice[], map: TacticalMap, guns: Unit[]): void {
  for (let i = choices.length - 1; i >= 0; i--) {
    const a = choices[i]!.action;
    if (a.type !== 'MOVE' || a.unitId !== guard.id || !distToCity(a, city)) continue;
    if (cityAt(s, a.x, a.y)?.ruined || map.exposure(guard).lethal) continue;
    const moved = { ...guard, x: a.x, y: a.y, moved: true };
    if (siegeTargets(s, moved).length || attackableTargets(s, moved).some(enemy => {
      const hit = previewAttack(s, moved, enemy);
      return hit.toDefender >= enemy.hp || (guns.some(g => g.id === enemy.id) && hit.toDefender > hit.toAttacker);
    })) continue;
    choices.splice(i, 1);
  }
}

/** 旧情报只能引导布防。既能新看到又能打到的城外格才计入射界。 */
function fireArc(
  s: GameState, site: City, moved: Unit, range: number, contacts: Contacts,
  scan: { seen: ReadonlySet<number>; blockers: Unit[] },
): number {
  // 切换局面引用，让视野按新格的地形重新计算。
  const r = Math.min(range + 1, visionOf({ ...s }, moved));
  const source = { board: EARTH, x: moved.x, y: moved.y, r, unit: moved };
  const free = s.unitTypes[moved.type]?.abilities?.includes('super-sense');
  let arc = 0, direct = false;
  for (const t of visionCircleCells(s, source, isAirborne(s, moved), free, scan)) {
    const gap = distToCity(t, site);
    if (gap < 1 || gap > 7 || distance(t, moved) > effectiveRangeAgainst(s, moved, tileAtOn(s, EARTH, t.x, t.y))) continue;
    if (contacts.has(idxOn(s, EARTH, t.x, t.y))) { arc += 16; direct = true; }
    arc += gap <= 4 ? 2 : 1;
  }
  return contacts.size && !direct ? 0 : arc;
}

/** 城内缺人先接防。没看见敌军时，已在近处的火力不重复换位，也不从别的城抽走最后一名战斗兵。 */
function choosePost(
  view: PlayerView, seen: ReadonlySet<number>, site: City, army: Unit[], stationed: Unit[], needGuard: boolean,
  map: TacticalMap, idle: ReadonlySet<string>, rejected: ReadonlySet<string>, land: Field, contacts: Contacts,
): Move | undefined {
  const s = view.state;
  if (!needGuard && !s.fog) return;
  const scan = { seen, blockers: s.units.filter(u => boardIdOf(u) === EARTH && blocksVisionOf(s.unitTypes[u.type])) };
  let best: Move | undefined, score = 0, route: number[] | undefined;
  for (const u of army) {
    if (!fighter(s, u) || idle.has(u.id) || !canMove(u) || underConstruction(u)) continue;
    const def = s.unitTypes[u.type]!, from = distToCity(u, site), speed = movePower(s, u);
    if (!speed || from > 4 + speed || (!from && !contacts.size)) continue;
    const range = effectiveRange(s, u), ground = unitLayer(s, u) === 'ground' && !isNaval(def);
    const reinforce = needGuard && ground && from > 0;
    const cover = s.fog && canAttack(u) && range >= 3 && u.hp * 2 >= def.maxHp && (contacts.size || from > 2 || needGuard);
    if ((!reinforce && !cover) || attackableTargets(s, u).length || siegeTargets(s, u).length) continue;
    const home = cityAt(s, u.x, u.y);
    if (home && home.id !== site.id && (home.ruined ||
        (ground && !cityGarrison(s, home).some(v => v.id !== u.id && fighter(s, v))))) continue;
    for (const [i, cost] of reachableTiles(s, u)) {
      const pos = xyOn(s, EARTH, i), d = distToCity(pos, site);
      if ((!from && d) || d > 4 || (d > 0 && cityAt(s, pos.x, pos.y)) || (!d && !ground)) continue;
      const moved = { ...u, ...pos, moved: true };
      if (map.entryToll(u, pos.x, pos.y) || map.exposure(moved).damage ||
          emptyReturn(s, u, pos.x, pos.y, map) || riskyReturn(s, u, pos.x, pos.y, map, view.visibleByBoard)) continue;
      const move: Move = { type: 'MOVE', unitId: u.id, ...pos };
      if (rejected.has(aiActionKey(move))) continue;
      let value = 0;
      if (reinforce) {
        if (!d) value = 100 + u.hp / def.maxHp - cost;
        else if (from <= speed * 2 && score < 90) {
          // 路线按实地绕开河山。只接受能推进到下一轮接防距离内的走法。
          route ??= land(s, site);
          const left = route[i] ?? Infinity;
          if (left <= speed && left < (route[idxOn(s, EARTH, u.x, u.y)] ?? Infinity)) value = 50 - left;
        }
      }
      const near = d <= from && d <= 2 && (d <= 1 || range >= 5 || needGuard);
      if (cover && (contacts.size || near) && d <= range && (d || stationed.length < 2)) {
        const arc = fireArc(s, site, moved, range, contacts, scan);
        if (arc >= 4 && !map.soon(moved).lethal) value += arc + Math.min(range, 7) - 0.5 * cost;
      }
      if (value > score) { best = move; score = value; }
    }
  }
  return best;
}

export function defendRebuiltCities(
  view: PlayerView, front: City[], map: TacticalMap, choices: Choice[], idle: ReadonlySet<string>,
  rejected: ReadonlySet<string>, land: Field,
): Assignment | undefined {
  const s = view.state, me = s.current;
  const seen = new Set(view.visibleByBoard[EARTH]);
  const army = s.units.filter(u => u.hp > 0 && boardIdOf(u) === EARTH && u.owner === me);
  let assignment: Assignment | undefined;
  for (const site of front) {
    const guns = visibleCityFire(view, me, site, seen, true).map(x => x.unit);
    // 贴城敌人即使穿不透城甲也能阻断恢复。
    for (const e of s.units) {
      if (e.hp > 0 && boardIdOf(e) === EARTH && !sameTeam(s, me, e.owner) && distToCity(e, site) <= 1 &&
          (!s.fog || seen.has(idxOn(s, EARTH, e.x, e.y))) && !guns.includes(e)) guns.push(e);
    }
    if (!guns.length && site.hp >= site.maxHp) continue;
    const stationed = cityGarrison(s, site), guards = stationed.filter(u => fighter(s, u));
    if (guards.length === 1) keepGuard(s, site, guards[0]!, choices, map, guns);
    if (guns.length && prioritizeCover(s, site, guns, army, choices)) continue;
    const contacts: Contacts = new Map();
    if (guns.length) {
      const shot = supportMoves(view, seen, site, undefined, army, map, idle, rejected, guns, contacts);
      if (shot) { offerMove(choices, shot, 192); continue; }
    }
    // 压制已经露头的敌人不占名额。预防性调动每城每轮至多一次。
    if (assignment || s.aiFocus?.[me]?.rebuilds?.[site.id]?.post?.turn === s.turn) continue;
    if (s.fog) markOldPositions(view, site, seen, contacts);
    const needGuard = !guards.length || (guards.length === 1 && map.exposure(guards[0]!).lethal);
    const move = choosePost(view, seen, site, army, stationed, needGuard, map, idle, rejected, land, contacts);
    if (move) assignment = { site: site.id, move: offerMove(choices, move, stationed.length ? 92 : 148) };
  }
  return assignment;
}
