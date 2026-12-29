import { boardIdOf, EARTH, idxOn } from './board.ts';
import { neutralFacilities } from './city.ts';
import { aiActionKey } from './ai-meta.ts';
import { deferRebuild, emptyReturn, MEMORY_MAX_AGE, riskyReturn, type TacticalMap } from './ai-tactics.ts';
import { visibleCityFire } from './campaign-defense.ts';
import type { PlayerView } from './fog.ts';
import { xyOn } from './query.ts';
import {
  attackableTargets, attacksLeftOf, canAttack, canMove, canStrike, cityAt, cityCaptureProblem, cityGarrison,
  distance, distToCity, effectiveRange, isAirborne, isArmed, movePower, previewAttack, reachableTiles, rebuildCost, rebuildProblem, sameTeam,
  siegeTargets, underConstruction, visionOf,
} from './rules.ts';
import { visionCircleCells } from './sight.ts';
import { blocksVisionOf } from './block-vision-hook.ts';
import { seatsOf, type Action, type City, type GameState, type Unit } from './types.ts';

type Move = Extract<Action, { type: 'MOVE' }>;
export interface Choice { action: Action; score: number }
export interface Assignment { site: string; move: Move }
// 搜索城郊的有限区域。射程和实际伤害始终由战斗规则计算。
const SEARCH_RADIUS = 7;
export type Contacts = Map<number, { x: number; y: number; range: number }>;

/** 候选只在己方视图产生。大废墟的另一角可能被雾遮住，下令前只核对能否执行。 */
export function canIssueRebuild(s: GameState, action: Extract<Action, { type: 'REBUILD' }>): boolean {
  const unit = s.units.find(u => u.id === action.unitId);
  const city = s.cities.find(c => c.id === action.cityId);
  return !!unit && !!city && !rebuildProblem(s, unit, city);
}

/** 只在实际选择侦察移动时占用名额。推演、未选中的候选不会影响下一手。 */
export function noteSurvey(s: GameState, order: Assignment | undefined, action: Action): void {
  if (!order || action !== order.move) return;
  const me = s.current, focus = s.aiFocus?.[me], last = focus?.surveyed;
  const sites = last?.turn === s.turn ? last.sites : [];
  const surveyed = { turn: s.turn, sites: [...sites, order.site] };
  s.aiFocus = { ...s.aiFocus, [me]: { ...focus, surveyed } };
}

/** 先确定谁能进城。不能把唯一一个能重建的人当侦察兵派出去。 */
function occupier(s: GameState, city: City, army: Unit[], choices: Choice[]): Unit | undefined {
  const resident = army.find(u => distToCity(u, city) === 0 && !cityCaptureProblem(s, u, city));
  if (resident) return resident;
  let best: Unit | undefined, value = 0;
  for (const { action, score } of choices) {
    if (action.type !== 'MOVE' || score <= value || distToCity(action, city) !== 0) continue;
    const u = army.find(u => u.id === action.unitId);
    if (!u || cityCaptureProblem(s, u, city)) continue;
    best = u;
    value = score;
  }
  return best;
}

export function supportMoves(
  view: PlayerView, seen: ReadonlySet<number>, city: City, anchor: Unit | undefined, army: Unit[], map: TacticalMap, idle: ReadonlySet<string>,
  rejected: ReadonlySet<string>, guns: Unit[], contacts: Contacts,
): Move | undefined {
  const s = view.state, me = s.current;
  let best: Move | undefined, value = 0;
  const scan = guns.length ? undefined : {
    seen, blockers: s.units.filter(u => boardIdOf(u) === EARTH && blocksVisionOf(s.unitTypes[u.type])),
  };
  const ready = guns.length ? [] : army.filter(u => canAttack(u) && !idle.has(u.id) && !underConstruction(u) && isArmed(s, u));
  for (const u of army) {
    const entering = u.id === anchor?.id;
    if (idle.has(u.id) || !canMove(u) || !canAttack(u) || underConstruction(u) ||
        s.unitTypes[u.type]?.category !== 'combat' || !isArmed(s, u) || distToCity(u, city) > SEARCH_RADIUS + movePower(s, u)) continue;
    const home = cityAt(s, u.x, u.y);
    if (home && (home.ruined || (home.owner === me && cityGarrison(s, home).length <= 1))) continue;
    if (!anchor && home?.owner === me && !cityGarrison(s, home).some(g => g.id !== u.id &&
        s.unitTypes[g.type]?.category === 'combat' && isArmed(s, g))) continue;
    if (siegeTargets(s, u).length || (!entering && !guns.length && attackableTargets(s, u).length)) continue;
    const airborne = isAirborne(s, u);
    const unblocked = s.unitTypes[u.type]!.abilities?.includes('super-sense');
    for (const i of reachableTiles(s, u).keys()) {
      const pos = xyOn(s, EARTH, i);
      const target = cityAt(s, pos.x, pos.y);
      if ((entering ? target?.id !== city.id : !!target) || (u.x === pos.x && u.y === pos.y)) continue;
      const moved = { ...u, ...pos, moved: true };
      if (distToCity(moved, city) > SEARCH_RADIUS || emptyReturn(s, u, pos.x, pos.y, map) ||
          riskyReturn(s, u, pos.x, pos.y, map, view.visibleByBoard)) continue;
      const action: Move = { type: 'MOVE', unitId: u.id, ...pos };
      if (rejected.has(aiActionKey(action))) continue;
      const toll = map.entryToll(u, pos.x, pos.y);
      if (toll >= u.hp) continue;
      let gain = 0;
      if (guns.length) {
        // 只向已经看见、移动后确实能命中的炮位靠近，考虑反击和剩余火力。
        for (const enemy of guns) {
          if (!canStrike(s, moved, enemy)) continue;
          const hit = previewAttack(s, moved, enemy);
          const kill = hit.toDefender >= enemy.hp;
          const cost = toll + hit.toAttacker + map.exposure(moved, kill ? enemy.id : undefined).damage;
          if (!hit.toDefender) continue;
          // 原位也会被同一支攻城部队击杀时，允许移到不增加风险的射位先打。
          // 无过路伤、无反击、没有第二名射手，且剩余火力估计能打掉对方至少一半生命。
          if (cost >= u.hp) {
            if (!anchor && !kill && !toll && !hit.toAttacker && cost <= map.exposure(u).damage &&
                !map.exposure(moved, enemy.id).damage && !map.exposure(u, enemy.id).damage &&
                hit.toDefender * attacksLeftOf(s, u) * 2 >= enemy.hp) {
              gain = Math.max(gain, 0.5);
            }
            continue;
          }
          gain = Math.max(gain, (kill ? 100 : 0) + Math.min(hit.toDefender, enemy.hp) - cost);
        }
      } else {
        if (toll) continue;
        const exposure = map.exposure(moved);
        if (exposure.lethal || (!entering && (exposure.damage || map.soon(moved).lethal))) continue;
        // 不能用同一单位驻楼或原地形的缓存视野来估算新落点。
        const sight = visionOf({ ...s }, moved);
        let contact = false;
        const cells = visionCircleCells(s, { board: EARTH, ...pos, r: sight, unit: moved }, airborne, unblocked, scan);
        for (const t of cells) {
          const j = idxOn(s, EARTH, t.x, t.y);
          if (contacts.has(j)) { contact = true; gain += 100; }
          else if (distToCity(t, city) <= SEARCH_RADIUS) gain += distToCity(t, city) <= 4 ? 3 : 1;
        }
        if (!gain || (contacts.size && !contact)) continue;
        if (!entering) {
          const backed = (p: { x: number; y: number }) => ready.some(v => v.id !== u.id && distance(v, p) <= effectiveRange(s, v));
          const wounded = u.hp < s.unitTypes[u.type]!.maxHp / 2;
          if (wounded && !backed(moved)) continue;
          for (const old of contacts.values()) {
            if (distance(old, moved) > old.range) continue;
            if (backed(old)) continue;
            if (wounded || distance(old, moved) > effectiveRange(s, moved)) { gain = 0; break; }
            gain *= 0.5;
          }
        }
      }
      if (gain && entering) gain += 5;
      if (gain && !guns.length && !entering) gain *= 0.5 + 0.5 * u.hp / s.unitTypes[u.type]!.maxHp;
      if (gain > value) { best = action; value = gain; }
    }
  }
  return best;
}

function withholdPayment(choices: Choice[], site: City): void {
  const at = choices.findIndex(({ action: a }) => a.type === 'REBUILD' && a.cityId === site.id);
  if (at >= 0) choices.splice(at, 1);
}

/** 已经能打的友军先掩护。保留原候选排序，不能用进城单位换一次无效射击。 */
export function prioritizeCover(s: GameState, site: City, guns: Unit[], army: Unit[], choices: Choice[]): boolean {
  let ready = false;
  for (const choice of choices) {
    const a = choice.action;
    if (a.type !== 'ATTACK' || choice.score <= 0) continue;
    const enemy = guns.find(u => u.id === a.targetId);
    if (!enemy) continue;
    if (site.ruined && choices.some(({ action: act }) => act.type === 'MOVE' && act.unitId === a.unitId && distToCity(act, site) === 0)) continue;
    const attacker = army.find(u => u.id === a.unitId);
    if (!attacker) continue;
    const shot = previewAttack(s, attacker, enemy);
    if (!shot.toDefender || shot.toAttacker >= attacker.hp) continue;
    choice.score += shot.toDefender >= enemy.hp ? 160 : 100;
    ready = true;
  }
  return ready;
}

/** 旧位置仅用于侦察。已经看清的空格不再延迟重建。 */
export function markOldPositions(view: PlayerView, site: City, seen: ReadonlySet<number>, contacts: Contacts): boolean {
  const s = view.state, me = s.current;
  let danger = false;
  // 旧军情没有阵营字段。多人同盟局只按实见威胁掩护，避免误认曾见的盟军。
  if (seatsOf(s).some(p => p !== me && sameTeam(s, p, me))) return false;
  for (const k of view.ghosts) {
    const def = s.unitTypes[k.type];
    if (boardIdOf(k) !== EARTH || !def || def.range <= 0 || s.turn - k.seenAt > MEMORY_MAX_AGE) continue;
    const i = idxOn(s, EARTH, k.x, k.y);
    const d = distToCity(k, site);
    if (d > def.range + def.move || seen.has(i)) continue;
    contacts.set(i, { x: k.x, y: k.y, range: Math.max(def.range, contacts.get(i)?.range ?? 0) });
    if (d <= def.range + 1) danger = true;
  }
  return danger;
}

/** 高于本方修城的常规优先级。相同移动只计一次，保留更高的原有分值。 */
function suggestSupport(choices: Choice[], move: Move, site: City, covering: boolean): Move {
  const original = choices.find(c => c.action.type === 'MOVE' && c.action.unitId === move.unitId);
  const score = Math.max(covering ? 190 : 180,
    original?.action.type === 'MOVE' && distToCity(original.action, site) === 0 ? original.score + 18 : 0);
  return offerMove(choices, move, score);
}

/** 复用已存在的同格移动，保留更高分，并以原动作引用登记实际派遣。 */
export function offerMove(choices: Choice[], move: Move, score: number): Move {
  const original = choices.find(({ action: a }) => a.type === 'MOVE' && a.unitId === move.unitId &&
    a.x === move.x && a.y === move.y);
  if (original?.action.type === 'MOVE') {
    original.score = Math.max(original.score, score);
    return original.action;
  }
  choices.push({ action: move, score });
  return move;
}

/** 有后方城、重建要付钱时，先让可用的援军看清原城周围。只信当下视野与己方记忆。 */
export function prepareRebuild(
  view: PlayerView, map: TacticalMap, choices: Choice[], idle: ReadonlySet<string>,
  rejected: ReadonlySet<string>, abandoned?: string | null,
): Assignment | undefined {
  const s = view.state, me = s.current;
  if (s.config.freeRebuild || !neutralFacilities(s.config)) return;
  let survey: Assignment | undefined, seen: Set<number> | undefined, army: Unit[] | undefined;
  for (const site of s.cities) {
    if (!site.ruined || site.formerOwner !== me || site.id === abandoned || boardIdOf(site) !== EARTH ||
        site.statsKnown === false || s.players[me].gold < rebuildCost(site) || deferRebuild(s, me, site)) continue;
    if (site.capturedTurn === undefined) continue;
    const age = s.turn - site.capturedTurn, cycle = seatsOf(s).length;
    if (age > cycle * 3) continue;
    army ??= s.units.filter(u => u.hp > 0 && boardIdOf(u) === EARTH && u.owner === me);
    const anchor = occupier(s, site, army, choices);
    if (!anchor) continue;
    seen ??= new Set(view.visibleByBoard[EARTH]);
    const guns = visibleCityFire(view, me, site, seen).map(f => f.unit);
    // 普通危险判断按基础射程计算，高地俯射和特殊武器仍可能够到城墙。
    const contacts: Contacts = new Map();
    if (guns.length) {
      withholdPayment(choices, site);
      if (prioritizeCover(s, site, guns, army, choices)) continue;
    } else {
      if (!s.fog) continue;
      const last = s.aiFocus?.[me]?.surveyed;
      const surveyed = last?.turn === s.turn && last.sites.includes(site.id);
      const danger = markOldPositions(view, site, seen, contacts);
      // 可信的旧射位还在雾里，刚丢城时留一次响应机会。不能一直等。
      const alone = !army.some(u => u.id !== anchor.id && s.unitTypes[u.type]?.category === 'combat' &&
        isArmed(s, u) && distToCity(u, site) <= 6);
      if (alone && danger && age <= cycle && !anchor.acted) {
        withholdPayment(choices, site);
      }
      if (survey || surveyed || (!contacts.size && age > cycle)) continue;
    }
    const move = supportMoves(view, seen, site, anchor, army, map, idle, rejected, guns, contacts);
    if (!move) continue;
    const proposed = suggestSupport(choices, move, site, guns.length > 0);
    if (!guns.length && move.unitId !== anchor.id) survey = { site: site.id, move: proposed };
  }
  return survey;
}
