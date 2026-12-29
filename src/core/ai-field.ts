/** 战役的专门任务。只拿行动方视图，逐步重算，不写存档，也不替代出兵和移动的合法性检查。 */
import type { Choice } from './ai-recovery.ts';
import type { TacticalMap } from './ai-tactics.ts';
import type { PlayerView } from './fog.ts';
import type { ActiveCity, GameState, ProduceSource, Unit, UnitTypeDef } from './types.ts';
import { adjacent, probe, type Bid, type Cell, type Duty, type FieldContext } from './ai-field-context.ts';
import { boardIdOf, EARTH, idxOn, xyOn } from './board.ts';
import { distance, isActiveCity, isSurfaceShip, sameTeam, underConstruction } from './query.ts';
import {
  blockedFor, canStandAt, cityTiles, damageToCity, distToCity, incomeOf, isHiddenFrom,
  effectiveRange, movePower, orderDirectiveOf, produceAt, reachableTiles, siegeTargets, stepCostInto, unitLayer,
} from './rules.ts';
import { navalDuties, navalRoles, transport } from './ai-naval-duties.ts';

function firstStep(s: GameState, u: Unit, city: ActiveCity, limit: number): { at: Cell; last: Cell; turns: number } | null {
  if (distToCity(u, city) === 1) return { at: u, last: u, turns: 0 };
  // 攻城槌可能被自家门口的驻军卡住。逐轮查实际可达格，不能只看城心距离。
  const reach = reachableTiles(s, u);
  for (const i of reach.keys()) {
    const at = xyOn(s, EARTH, i);
    if (distToCity(at, city) === 1) return { at, last: at, turns: 1 };
  }
  if (limit > 1) {
    for (const i of reach.keys()) {
      const at = xyOn(s, EARTH, i);
      const finish = firstStep(s, { ...u, ...at }, city, 1);
      if (finish) return { at, last: finish.last, turns: 2 };
    }
  }
  return null;
}

function ramBid(ctx: FieldContext, d: UnitTypeDef, slots: Cell[]): Bid | undefined {
  const { s, targets, own, map } = ctx;
  let best: Bid | undefined;
  for (const spawn of slots) {
    const ram = probe(s, d, spawn);
    for (const city of targets) {
      if (distToCity(spawn, city) > 1 + 2 * movePower(s, ram)) continue;
      if (!own.some(u => !u.stranded && u.type !== d.id && s.unitTypes[u.type]?.atk > 0 &&
          s.unitTypes[u.type]?.category === 'combat' && s.unitTypes[u.type]?.domain !== 'water' &&
          unitLayer(s, u) === 'ground' && distance(spawn, u) <= 3 && distToCity(u, city) <= 3)) continue;
      const path = firstStep(s, ram, city, 2);
      if (!path || map.exposure(ram).lethal || map.exposure({ ...ram, ...path.at }).lethal ||
          map.exposure({ ...ram, ...path.last }).lethal || damageToCity({ ...ram, ...path.last }, city, s) <= 0) continue;
      const score = 36 - 5 * path.turns;
      if (!best || score > best.score) best = { spawn, score };
    }
  }
  return best;
}

/** 在同一张反向距离图上给所有出兵口和在场盗贼选路。
 * 遇到能一轮集火击杀的格子绕行，靠墙时按已经出手、潜行失效计算。
 */
function raidPaths(ctx: FieldContext, u: Unit, starts: Cell[]) {
  const { s, targets, map, dry } = ctx;
  const speed = movePower(s, u);
  const routes = new Map<number, { cost: number; target: ActiveCity; loot: number }>();
  const queue: number[] = [];
  const index = (p: Cell) => idxOn(s, EARTH, p.x, p.y);
  const checked = new Map<number, boolean>();
  const stand = (p: Cell) => {
    const i = index(p);
    if (!checked.has(i)) checked.set(i, !blockedFor(s, p.x, p.y, u) && canStandAt(s, p.x, p.y, u.type, { moving: u }));
    return checked.get(i)!;
  };
  const costs = new Map<number, number>();
  const price = (p: Cell, onWall: boolean) => {
    const i = index(p);
    if (!onWall && costs.has(i)) return costs.get(i)!;
    const thief = { ...u, x: p.x, y: p.y, acted: onWall };
    const threat = map.exposure(thief);
    if (threat.lethal) return Infinity;
    const hidden = !onWall && ctx.foes.every(e => distance(e, p) > 1) &&
      isHiddenFrom(s, thief, targets[0]!.owner);
    const risk = (hidden ? 0.25 : 1) * (threat.damage * 0.45 + threat.count * 1.5) + (hidden ? 0 : 0.6);
    if (!onWall) costs.set(i, risk);
    return risk;
  };
  const horizon = 7 * Math.max(1, speed);
  const maxCost = 2 * horizon + 16;
  for (const city of targets) {
    const field = dry.get(city.id);
    if (!field || !starts.some(p => field[index(p)] <= horizon)) continue;
    for (const tile of cityTiles(city)) for (const at of adjacent(s, tile)) {
      if (!stand(at)) continue;
      const damage = damageToCity({ ...u, ...at }, city, s);
      const loot = Math.min(s.players[city.owner].gold, 2 * damage);
      if (loot <= 0) continue;
      const cost = price(at, true) + Math.max(0, 20 - loot) / 4;
      const i = index(at);
      if (cost >= (routes.get(i)?.cost ?? Infinity)) continue;
      routes.set(i, { cost, target: city, loot });
      queue.push(i);
    }
  }
  const ends = new Set(starts.map(index));
  const settled = new Set<number>();
  while (queue.length && ends.size) {
    let pick = 0;
    for (let k = 1; k < queue.length; k++) {
      if (routes.get(queue[k])!.cost < routes.get(queue[pick])!.cost) pick = k;
    }
    const i = queue.splice(pick, 1)[0];
    if (settled.has(i)) continue;
    settled.add(i);
    ends.delete(i);
    const next = routes.get(i)!;
    const at = xyOn(s, EARTH, i);
    for (const from of adjacent(s, at)) {
      const j = index(from);
      if (settled.has(j) || !stand(from)) continue;
      const step = stepCostInto(s, u, j, i);
      if (step > speed) continue;
      const cost = next.cost + step + price(from, false);
      if (cost > maxCost || cost >= (routes.get(j)?.cost ?? Infinity)) continue;
      routes.set(j, { ...next, cost });
      queue.push(j);
    }
  }
  return routes;
}

function landDuty(ctx: FieldContext, u: Unit): Duty | undefined {
  const { s, targets, map, dry } = ctx;
  const theft = u.type === 'thief';
  const hit = siegeTargets(s, u).filter((c): c is ActiveCity => isActiveCity(c) && targets.includes(c))
    .map(city => {
      const damage = damageToCity(u, city, s);
      const value = theft ? Math.min(s.players[city.owner].gold, 2 * damage) : damage;
      return { city, damage, value };
    })
    .filter(h => h.value > 0).sort((a, b) => b.value - a.value)[0];
  if (hit && (!theft || hit.damage >= hit.city.hp || !map.exposure({ ...u, acted: true }).lethal)) {
    return { action: { type: 'SIEGE', unitId: u.id, cityId: hit.city.id }, score: 248 };
  }
  if (ctx.defend) return;
  if (!theft) {
    // 即使刚造出来本轮不能走，也要给攻城槌留出城门和贴墙格。
    const ready = { ...u, moved: false, acted: false, moveSpent: 0 };
    for (const city of [...targets].sort((a, b) => distToCity(u, a) - distToCity(u, b))) {
      if ((dry.get(city.id)?.[idxOn(s, EARTH, u.x, u.y)] ?? Infinity) > 2 * movePower(s, ready) + 1) continue;
      const path = firstStep(s, ready, city, 2);
      if (!path?.turns || map.exposure({ ...u, ...path.at }).lethal) continue;
      for (const cell of [path.at, path.last]) ctx.lane.set(idxOn(s, EARTH, cell.x, cell.y), u.id);
      if (!u.moved) return { move: path.at, score: 155 };
      return;
    }
    return;
  }
  if (u.moved || u.acted) return;
  const start = idxOn(s, EARTH, u.x, u.y);
  const routes = raidPaths(ctx, u, [u]);
  let best = routes.get(start)?.cost ?? Infinity;
  let move: Cell | undefined;
  const reach = reachableTiles(s, u);
  for (const i of reach.keys()) {
    const route = routes.get(i);
    if (!route || route.cost >= best) continue;
    const at = xyOn(s, EARTH, i);
    const thief = { ...u, ...at, moved: true };
    if (distToCity(at, route.target) === 1 && map.exposure({ ...thief, acted: true }).lethal) continue;
    best = route.cost;
    move = at;
  }
  if (move) return { move, score: 163 };
  // 城下已被合围时，保住能去另一侧劫城的兵，别为一笔零头顶着致命火力出手。
  if (map.exposure(u).lethal) {
    let risk = Infinity;
    for (const i of reach.keys()) {
      const at = xyOn(s, EARTH, i);
      const threat = map.exposure({ ...u, ...at, moved: true });
      if (!threat.lethal && threat.damage < risk) {
        risk = threat.damage;
        move = at;
      }
    }
    if (move) return { move, score: 240 };
  }
}

/** 专门任务必须先确认航线、出口或劫掠目标，通用长期攒钱逻辑不提前承诺。 */
export const needsFieldMission = (id: string) => id === 'anc_ram' || id === 'thief' || navalRoles.has(id);

export interface FieldOrders {
  duties: ReadonlyMap<string, Duty>;
  prepare: (unit: Unit, choices: Choice[]) => Duty | undefined;
  lane: ReadonlyMap<number, string>;
  handlesCarrier: (id: string) => boolean;
  /** undefined 表示沿用通用评分，null 表示专用任务不成立。 */
  bid: (d: UnitTypeDef, slots: Cell[], price: number, source: ProduceSource | undefined) => Bid | null | undefined;
  reserve: (choices: Choice[]) => void;
}

export function fieldOrders(
  view: PlayerView, dry: FieldContext['dry'], map: TacticalMap, busy: ReadonlySet<string>,
  defend: boolean, maySave: boolean,
): FieldOrders | undefined {
  const s = view.state;
  const directive = orderDirectiveOf(s, s.current);
  if (view.terrainHidden || directive.strategy !== 'auto' || directive.target) return;
  const own: Unit[] = [], foes: Unit[] = [];
  for (const u of s.units) {
    if (boardIdOf(u) !== EARTH || u.hp <= 0 || underConstruction(u)) continue;
    if (u.owner === s.current) own.push(u);
    else if (!sameTeam(s, s.current, u.owner)) foes.push(u);
  }
  // 老计划也会在作战单位不足三支时拉响警报。此处只看当前能威胁城墙的敌军。
  defend ||= s.cities.some(c => c.owner === s.current && isActiveCity(c) && boardIdOf(c) === EARTH &&
    foes.some(e => s.unitTypes[e.type].atk > 0 && distToCity(e, c) <= movePower(s, e) + effectiveRange(s, e)));
  const targets = s.cities.filter((c): c is ActiveCity => boardIdOf(c) === EARTH && isActiveCity(c) &&
    c.statsKnown !== false && !sameTeam(s, c.owner, s.current));
  const duties = new Map<string, Duty>();
  const lane = new Map<number, string>();
  const ctx: FieldContext = { s, map, dry, busy, own, foes, targets, duties, lane, defend,
    ships: own.filter(u => isSurfaceShip(s, u)) };
  const navy = navalDuties(ctx);
  for (const u of own) {
    if ((u.type !== 'anc_ram' && u.type !== 'thief') || u.stranded || busy.has(u.id) || duties.has(u.id)) continue;
    const order = landDuty(ctx, u);
    if (order) duties.set(u.id, order);
  }
  const gold = s.players[s.current].gold;
  let saving = false;
  return {
    duties, lane, handlesCarrier: transport,
    prepare(u, choices) {
      const duty = duties.get(u.id);
      if (!duty) return;
      const action = duty.action;
      if (action?.type === 'SIEGE') {
        // 沿用引擎已筛过的攻城候选，不能让预估目标越过迷雾或射程检查。
        const hit = choices.find(c => c.action.type === 'SIEGE' && c.action.cityId === action.cityId);
        if (hit) hit.score = Math.max(hit.score, duty.score ?? 0);
      } else if (action) {
        choices.push({ action, score: duty.score ?? 0 });
      }
      // 装卸和射击共用行动次数。临近落点时不要把这一炮打在路过的杂兵上。
      if ((transport(u.type) && u.cargo?.length) || action?.type === 'LOAD') {
        for (let i = choices.length - 1; i >= 0; i--) {
          const a = choices[i].action;
          if (a.type === 'ATTACK' || a.type === 'SIEGE') choices.splice(i, 1);
        }
      }
      return duty;
    },
    bid(d, slots, price, source) {
      const land = d.id === 'anc_ram' || d.id === 'thief';
      if (!needsFieldMission(d.id)) return;
      if (!source || !slots.length || !produceAt(s, source, d).ok) return null;
      if (land) {
        if (defend || price > gold || !targets.length || own.some(u => u.type === d.id)) return null;
        if (d.id === 'anc_ram') return ramBid(ctx, d, slots) ?? null;
        const paths = raidPaths(ctx, probe(s, d, slots[0]), slots);
        let best: Bid | null = null;
        for (const spawn of slots) {
          const route = paths.get(idxOn(s, EARTH, spawn.x, spawn.y));
          if (!route || route.loot < 6) continue;
          const score = 34 + route.loot - route.cost * 1.2;
          if (!best || score > best.score) best = { spawn, score };
        }
        return best;
      }
      if (defend || (gold < price && (d.id !== 'nv_battleship' || !maySave ||
          gold + incomeOf(s, s.current) < price))) return null;
      const bid = navy.bid(d, slots);
      if (bid && gold < price) saving = true;
      return bid ?? null;
    },
    reserve(choices) {
      // 只等下一次确定收入。每步检查威胁、目标和出港格，不往跨轮存档写攒钱目标。
      if (!saving || choices.some(c => c.action.type === 'REBUILD' ||
          (c.action.type === 'RECRUIT' && c.action.unitType === 'nv_battleship'))) return;
      for (let i = choices.length - 1; i >= 0; i--) {
        const a = choices[i].action;
        if (a.type === 'RECRUIT' || a.type === 'UPGRADE' || a.type === 'BUILD') choices.splice(i, 1);
      }
    },
  };
}
