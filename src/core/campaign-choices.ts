import { boardIdOf, boardOf, EARTH, idxOn, xyOn } from './board.ts';
import type { PlayerView } from './fog.ts';
import type { City, GameState, PlayerId, Unit } from './types.ts';
import {
  canMove, cityCaptureProblem, cityTiles, distBetweenUnits, footprintOf, isActiveCity,
  movePower, rebuildCost, rebuiltCityHp, rebuildProblem, sameTeam, searchMovement, unitLayer,
} from './rules.ts';
import { rebuildPreview, type RebuildPreview } from './campaign-defense.ts';
import { gridLabel } from './grid-label.ts';

type Point = { x: number; y: number };
export interface FormerCity extends Point {
  id: string;
}
export interface ChoicePoint extends Point { label: string; }
export interface CityChoices {
  status: 'ready' | 'enter' | 'short' | 'occupied' | 'blocked' | 'scout' | 'taken';
  home: ChoicePoint;
  cost?: number;
  short?: number;
  hp?: number;
  preview?: RebuildPreview;
  routes: ChoicePoint[];
  enemies: ChoicePoint[];
}

/** 缓存自己持有过的城址。不可见的城市仍可能在 view.state.cities 里，不能从它们读出敌情。 */
export function lostCityOf(view: PlayerView, p: PlayerId, last?: FormerCity): FormerCity | undefined {
  const s = view.state;
  if (!s.cityLostSeats?.includes(p) && !last) return;
  const known = new Set(view.visibleByBoard[EARTH] ?? []);
  const city = s.cities.find(c => boardIdOf(c) === EARTH && c.owner !== p &&
    (s.fog === false || cityTiles(c).some(t => known.has(idxOn(s, EARTH, t.x, t.y)))) &&
    (c.formerOwner === p || c.originOwner === p));
  if (city) return { id: city.id, x: city.x, y: city.y };
  if (last && !s.cities.some(c => c.id === last.id && c.owner === p && isActiveCity(c))) return last;
  // 刷新过后只有开局就属于自己的城址可用。未知区域的耐久、占领者、失守时间一概不取。
  const home = s.cities.find(c => boardIdOf(c) === EARTH && c.originOwner === p && c.owner !== p);
  return home && { id: home.id, x: home.x, y: home.y };
}

function visibleRoute(s: GameState, seen: Set<number>, u: Unit, end: number, prev: Map<number, number>): boolean {
  const grid = boardOf(s, boardIdOf(u));
  const origin = u.y * grid.w + u.x;
  const size = footprintOf(s, u);
  for (let i = end, left = prev.size + 1; left > 0; left--) {
    if (i === origin) return true;
    for (let dy = 0; dy < size; dy++) for (let dx = 0; dx < size; dx++) {
      if (s.fog && !seen.has(i + dy * grid.w + dx)) return false;
    }
    const from = prev.get(i);
    if (from === undefined) return false;
    i = from;
  }
  return false;
}

/** 只读取玩家视图，不试走、不改钱、不跑 AI。行动前仍由真实规则校验。 */
export function cityChoices(view: PlayerView, p: PlayerId, last: FormerCity): CityChoices {
  const s = view.state;
  const seen = new Set(view.visibleByBoard[EARTH] ?? []);
  const isSeen = (t: Point) => s.fog === false || seen.has(idxOn(s, EARTH, t.x, t.y));
  const home = { x: last.x, y: last.y, label: '城址 ' + gridLabel(last.x, last.y) };
  const enemies: ChoicePoint[] = [];
  for (const c of s.cities) {
    if (boardIdOf(c) !== EARTH) continue;
    const t = cityTiles(c).find(isSeen);
    if (t && c.owner && isActiveCity(c) && !sameTeam(s, p, c.owner)) {
      enemies.push({ x: t.x, y: t.y, label: '敌城 ' + gridLabel(t.x, t.y) });
    }
  }
  const result: CityChoices = { status: 'scout', home, routes: [], enemies };
  const city = s.cities.find(c => c.id === last.id && boardIdOf(c) === EARTH);
  if (!city || !cityTiles(city).every(isSeen) || city.statsKnown === false) return result;
  if (!city.ruined) return { ...result, status: 'taken' };
  result.preview = rebuildPreview(view, p, city);
  const cost = result.preview?.cost ?? rebuildCost(city, !!s.config.freeRebuild);
  const short = Math.max(0, cost - s.players[p].gold);
  Object.assign(result, { cost, short, hp: result.preview?.hp ?? rebuiltCityHp(s, city, p) });
  const inside = (u: Unit) => boardIdOf(u) === EARTH && distBetweenUnits(s, u, city) === 0;
  if (s.units.some(u => u.hp > 0 && !sameTeam(s, p, u.owner) && inside(u) && unitLayer(s, u) === 'ground'))
    return { ...result, status: 'occupied' };
  const ready = s.units.find(u => u.owner === p && inside(u) && !cityCaptureProblem(s, u, city));
  if (ready) {
    result.routes.push({ x: ready.x, y: ready.y, label: s.unitTypes[ready.type]!.name + '已入城 · ' + gridLabel(ready.x, ready.y) });
    if (short) return { ...result, status: 'short' };
    return { ...result, status: rebuildProblem(s, ready, city) ? 'blocked' : 'ready' };
  }
  const nearby = s.units.filter(u => u.owner === p && boardIdOf(u) === EARTH && canMove(u) &&
    !cityCaptureProblem(s, u, city) && distBetweenUnits(s, u, city) <= movePower(s, u));
  nearby.sort((a, b) => distBetweenUnits(s, a, city) - distBetweenUnits(s, b, city));
  for (const u of nearby) {
    const prev = new Map<number, number>();
    const reachable = searchMovement(s, u, prev);
    const target = nearestEntry(s, city, u, reachable, i => visibleRoute(s, seen, u, i, prev));
    if (!target) continue;
    result.routes.push({ ...target, label: s.unitTypes[u.type]!.name + ' ' + gridLabel(u.x, u.y) +
      ' → ' + gridLabel(target.x, target.y) });
    if (result.routes.length >= 2) break;
  }
  return { ...result, status: result.routes.length ? (short ? 'short' : 'enter') : 'blocked' };
}

function nearestEntry(s: GameState, city: City, u: Unit, reachable: Map<number, number>, known: (i: number) => boolean) {
  let best: Point | undefined;
  let cost = Infinity;
  for (const [i, n] of reachable) {
    if (n >= cost) continue;
    const { x, y } = xyOn(s, boardIdOf(u), i);
    const at = { ...u, x, y };
    if (distBetweenUnits(s, at, city) !== 0 || !known(i)) continue;
    if (cityCaptureProblem(s, at, city)) continue;
    cost = n;
    best = { x, y };
  }
  return best;
}
