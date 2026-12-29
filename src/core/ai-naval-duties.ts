/** 把「能下水」与「有任务的航线」分开。每次决策只看已知的海岸、目标和占位。 */
import { EARTH, boardIdOf, boardOf, idxOn, xyOn } from './board.ts';
import { canHold } from './carry.ts';
import { hasFlag } from './ability-registry.ts';
import { distance, distBetweenUnits, isSurfaceShip } from './query.ts';
import {
  attackableTargets, blockedFor, canSiegeAt, canStandAt, canStrike, cityTiles, crossesWater, damageToCity, distToCity, movePower,
  reachableTiles, seatsOf, siegeTargets, terrainWalkableOn, unitLayer, unloadProblem,
} from './rules.ts';
import type { GameState, Unit, UnitTypeDef } from './types.ts';
import { adjacent, probe, type Bid, type Cell, type Duty, type FieldContext } from './ai-field-context.ts';

type Point = Cell & { steps: number; prev?: Point };
export const navalRoles = new Set(['ferry', 'nv_galleon', 'nv_battleship', 'nv_repair_ship', 'nv_oiler']);
export const transport = (id: string) => id === 'ferry' || id === 'nv_galleon';
const cruise = (s: GameState, u: Unit) => Math.max(1, movePower(s, { ...u, moveSpent: 0 }));

/** 按航程依次给出可停靠格。只找首个炮位时，不必展开剩下半片海。 */
function* course(s: GameState, ship: Unit, limit: number): Generator<Point> {
  const tiles = boardOf(s, EARTH).tiles;
  const points: Point[] = [{ x: ship.x, y: ship.y, steps: 0 }];
  const seen = new Set([idxOn(s, EARTH, ship.x, ship.y)]);
  const d = s.unitTypes[ship.type];
  yield points[0];
  for (const point of points) {
    if (point.steps >= limit) break;
    for (const cell of adjacent(s, point)) {
      const i = idxOn(s, EARTH, cell.x, cell.y);
      if (seen.has(i)) continue;
      seen.add(i);
      if (!terrainWalkableOn(d, tiles[i]) || blockedFor(s, cell.x, cell.y, ship) ||
          !canStandAt(s, cell.x, cell.y, ship.type, { moving: ship })) continue;
      const next = { ...cell, steps: point.steps + 1, prev: point };
      points.push(next);
      yield next;
    }
  }
}

function chart(s: GameState, ship: Unit, limit: number): Point[] {
  return [...course(s, ship, limit)];
}

function sail(ctx: FieldContext, ship: Unit, goal: Point, score: number): Duty {
  if (ship.moved || !goal.steps) return {};
  const { s, map } = ctx;
  const reach = reachableTiles(s, ship);
  let stop: Cell | undefined;
  let leastRisk = Infinity;
  for (let p: Point | undefined = goal; p?.steps; p = p.prev) {
    const { x, y } = p;
    if (!reach.has(idxOn(s, EARTH, x, y))) continue;
    const threat = map.exposure({ ...ship, x, y });
    if (threat.lethal) continue;
    // 载兵过夜时留在射界外，尤其不要贴着仍可招兵的敌城停一轮。
    const overnight = ship.cargo?.length && (ship.acted || p !== goal);
    const risk = overnight ? threat.damage + (ctx.targets.some(c => distToCity({ x, y }, c) <= 3) ? 4 : 0) : 0;
    if (risk >= leastRisk) continue;
    stop = { x, y };
    leastRisk = risk;
    if (!risk) break;
  }
  return stop ? { move: stop, score } : {};
}

type Voyage = { cargo: Unit; port: Cell; sea: Point; beach: Cell; cost: number };
function crossing(ctx: FieldContext, ship: Unit, path: Point[], buying: boolean): Voyage | undefined {
  const { s, map, own, dry, targets, busy, duties } = ctx;
  const loaded = !!ship.cargo?.length;
  if (!loaded && (!targets.length || ctx.defend || (!buying && ship.acted))) return;
  const speed = cruise(s, ship);
  const recent = s.turn - seatsOf(s).length;
  const def = s.unitTypes[ship.type];
  const waiting = loaded ? ship.cargo! : own.filter(u => {
    const d = s.unitTypes[u.type];
    return !busy.has(u.id) && !duties.has(u.id) && !u.acted && !u.stranded && !u.cargo?.length &&
      (u.ferryBoostTurn === undefined || u.ferryBoostTurn < recent) &&
      d.category === 'combat' && d.atk > 0 && !d.hero && d.move > 0 && !crossesWater(d) &&
      d.domain !== 'water' && unitLayer(s, u) === 'ground' && !hasFlag(d, 'amphibious') &&
      !hasFlag(d, 'terrainPhase') && distance(u, ship) <= d.move + 1 &&
      canHold(def, d).ok;
  }).sort((a, b) => distance(a, ship) - distance(b, ship));
  let best: Voyage | undefined;
  let fallback: Voyage | undefined;
  let rescue: Voyage | undefined;
  const sinking = loaded && !ship.acted && map.exposure(ship).lethal;
  const homes = s.cities.filter(c => !c.ruined && c.owner === s.current && boardIdOf(c) === EARTH);
  for (const cargo of waiting.slice(0, 4)) {
    let port: Cell = cargo;
    if (!loaded && distance(cargo, ship) !== 1) {
      if (cargo.moved) continue;
      const reach = reachableTiles(s, cargo);
      const found = [...adjacent(s, ship)].find(p => reach.has(idxOn(s, EARTH, p.x, p.y)) &&
        !map.exposure({ ...cargo, ...p }).lethal);
      if (!found) continue;
      port = found;
    }
    const landMove = cruise(s, cargo);
    const turns = (cost: number) => Math.ceil(Math.max(0, cost - 1) / landMove);
    const index = (p: Cell) => idxOn(s, EARTH, p.x, p.y);
    // 同陆块已有近在眼前的敌城时，不能凭另一个隔海目标把乘客反复接走。
    const walk = Math.min(...targets.map(c => turns(dry.get(c.id)?.[index(cargo)] ?? Infinity)));
    if (!loaded && walk < 3 + Number(buying)) continue;
    for (const sea of path) {
      const vessel = { ...ship, x: sea.x, y: sea.y };
      if (map.exposure(vessel).lethal && !(loaded && !ship.acted && sea.steps === 0)) continue;
      for (const beach of adjacent(s, sea)) {
        if (unloadProblem(s, vessel, cargo, beach.x, beach.y)) continue;
        const threat = map.exposure({ ...cargo, ...beach });
        // 揭雾后才看到伏兵。船若已逃不掉，优先把乘员放到能活下来的岸格。
        // 此例外不参与买船、装人或主动选航线，正常登陆仍要求不受火力覆盖。
        if (sinking && sea.steps === 0 && !threat.lethal && cargo.hp > 0) {
          const cost = threat.damage / cargo.hp;
          if (!rescue || cost < rescue.cost) rescue = { cargo, port, sea, beach, cost };
        }
        if (threat.damage > 0) continue;
        const sailTurns = Math.ceil(sea.steps / speed);
        if (loaded) {
          const cost = sailTurns + Math.min(...homes.map(c => distToCity(beach, c))) / landMove;
          if (!fallback || cost < fallback.cost) fallback = { cargo, port, sea, beach, cost };
        }
        for (const city of targets) {
          const field = dry.get(city.id);
          if (!field || !Number.isFinite(field[index(beach)])) continue;
          // 已经贴岸、尚有装卸次数时可以立刻下船。与“隔一轮再卸”同价会在相邻泊位折返。
          const now = loaded && !ship.acted && sea.steps === 0;
          const cost = (now ? 0 : Math.max(1, sailTurns)) + turns(field[index(beach)]) + Number(buying);
          // 装卸至少隔一轮。已有桥或绕陆路不慢时，把预算和兵力留给陆军。
          if (!loaded && (walk < cost + 2 || distance(port, beach) < 2)) continue;
          const value = cost + sea.steps / 100 + field[index(beach)] / 1000 + (port === cargo ? 0 : 0.3);
          if (!best || value < best.cost) best = { cargo, port, sea, beach, cost: value };
        }
      }
    }
  }
  const trip = best ?? fallback;
  if (rescue && (!trip || (ship.moved && trip.sea.steps > 0))) return rescue;
  return trip;
}

function transportDuty(ctx: FieldContext, ship: Unit, trip: Voyage): Duty {
  const { cargo, port, sea, beach } = trip;
  if (ship.cargo?.length) {
    if (sea.steps) return sail(ctx, ship, sea, 225);
    if (ship.acted) return {};
    return { action: { type: 'UNLOAD', unitId: ship.id, cargoId: cargo.id, ...beach }, score: 295 };
  }
  if (distance(cargo, ship) !== 1) {
    ctx.duties.set(cargo.id, { move: port, score: 220 });
    return {};
  }
  ctx.duties.set(cargo.id, {});
  return { action: { type: 'LOAD', unitId: ship.id, cargoId: cargo.id }, score: 260 };
}

/** 战舰只认能驶抵的炮位。重舰不为追单个小艇而攒钱。 */
function fireLine(ctx: FieldContext, ship: Unit, path: Iterable<Point>, heavy = false): Point | undefined {
  const { s, map, targets, foes } = ctx;
  const def = s.unitTypes[ship.type];
  const enemies = foes.filter(e => {
    const d = s.unitTypes[e.type];
    if (isSurfaceShip(s, e)) return !heavy || d.cost >= def.cost / 2;
    // 岸边可支援的地面交火也算炮舰任务。重舰不为追单个岸上轻兵而攒钱。
    return !heavy && d.category === 'combat' && d.atk > 0 && unitLayer(s, e) === 'ground' &&
      [...adjacent(s, e)].some(p => terrainWalkableOn(def, boardOf(s, EARTH).tiles[idxOn(s, EARTH, p.x, p.y)]));
  });
  for (const p of path) {
    const actor = { ...ship, x: p.x, y: p.y, acted: false, moved: p.steps > 0 };
    if (!targets.some(c => distToCity(p, c) <= def.range && cityTiles(c).some(t =>
        canSiegeAt(s, actor, c, t.x, t.y)) && damageToCity(actor, c, s) > 0) &&
        !enemies.some(e => distBetweenUnits(s, actor, e) <= def.range && canStrike(s, actor, e))) continue;
    if (!map.exposure(actor).lethal) return p;
  }
  return;
}

type Aid = { at: Point; count: number; score: number };
function support(ctx: FieldContext, ship: Unit, path: Point[], fleet: Unit[], buying: boolean): Aid | undefined {
  const { s, map } = ctx;
  const repair = ship.type === 'nv_repair_ship';
  if (!fleet.length) return;
  let best: Aid | undefined;
  for (const at of path) {
    const moved = { ...ship, x: at.x, y: at.y };
    if (map.exposure(moved).damage > 0) continue;
    let count = 0, value = 0;
    for (const ally of fleet) {
      if (distBetweenUnits(s, moved, ally) !== 1) continue;
      const gain = repair ? Math.min(3, s.unitTypes[ally.type].maxHp - ally.hp) : 1;
      if (gain <= 0) continue;
      count++;
      value += gain;
    }
    const score = 10 * count + value - at.steps;
    if (count >= (buying ? 2 : 1) && (!best || score > best.score)) best = { at, count, score };
  }
  return best;
}

/** 搭船的部队已经过河，但主力可能仍在等桥。先让出登陆格，再交还编队调度。 */
function leaveBeach(ctx: FieldContext, unit: Unit): Duty | undefined {
  const { s, map, targets, dry } = ctx;
  if (unit.ferryBoostTurn === undefined || unit.ferryBoostTurn < s.turn - seatsOf(s).length ||
      unit.moved || unit.acted || unit.stranded || ctx.busy.has(unit.id) ||
      s.unitTypes[unit.type].category !== 'combat' || unitLayer(s, unit) !== 'ground' ||
      attackableTargets(s, unit).length || siegeTargets(s, unit).length) return;
  const cost = (i: number) => Math.min(...targets.map(c => dry.get(c.id)?.[i] ?? Infinity));
  let best = cost(idxOn(s, EARTH, unit.x, unit.y));
  if (!Number.isFinite(best)) return;
  let move: Cell | undefined;
  for (const i of reachableTiles(s, unit).keys()) {
    const score = cost(i);
    if (score >= best) continue;
    const at = xyOn(s, EARTH, i);
    if (map.exposure({ ...unit, ...at, moved: true }).damage) continue;
    best = score;
    move = at;
  }
  return move && { move, score: 104 };
}

export function navalDuties(ctx: FieldContext) {
  const { s, map, ships, duties, busy } = ctx;
  for (const unit of ctx.own) {
    if (unit.ferryBoostTurn === undefined) continue;
    const go = leaveBeach(ctx, unit);
    if (go) duties.set(unit.id, go);
  }
  const fleet = ships.filter(u => s.unitTypes[u.type].atk > 0 && !u.stranded);
  const damaged = fleet.filter(u => u.hp < s.unitTypes[u.type].maxHp);
  const gains = new Map<string, boolean>();
  // 只为实际能接触补给舰的战舰查射界，每条船在本次决策里最多查一次。
  const gainsTurn = (u: Unit) => {
    const cached = gains.get(u.id);
    if (cached !== undefined) return cached;
    const already = ships.some(o => o.type === 'nv_oiler' && distBetweenUnits(s, u, o) === 1);
    const base = movePower(s, { ...u, moveSpent: 0 }) - Number(already);
    if (base < 1) return false;
    const goal = fireLine(ctx, u, course(s, u, 2 * (base + 1)));
    // 离开光环以后不能把后续每轮也按加速计算。
    const gain = !!goal && goal.steps > 1 && Math.ceil((goal.steps - 1) / base) < Math.ceil(goal.steps / base);
    gains.set(u.id, gain);
    return gain;
  };

  // 新船本轮不能动。第一轮交火后已经靠到修理位的伤舰先轮修一次，
  // 能直接开火的仍可开火。能移动后立刻进射界的船不用原地等修。
  for (const tender of ships) {
    if (tender.type !== 'nv_repair_ship' || tender.bornTurn !== s.turn || ctx.defend) continue;
    for (const ally of damaged) {
      if (ally.moved || busy.has(ally.id) || ally.cargo?.length || distBetweenUnits(s, tender, ally) !== 1 ||
          map.exposure(ally).damage || s.unitTypes[ally.type].maxHp - ally.hp < 3) continue;
      if (!fireLine(ctx, ally, course(s, ally, movePower(s, ally)))) duties.set(ally.id, {});
    }
  }

  for (const ship of ships) {
    if (!navalRoles.has(ship.type) || duties.has(ship.id) || busy.has(ship.id) || ship.stranded || (ship.moved && ship.acted)) continue;
    const armed = ship.type === 'nv_galleon' || ship.type === 'nv_battleship';
    const speed = cruise(s, ship);
    if (transport(ship.type)) {
      const trip = crossing(ctx, ship, chart(s, ship, speed * 3), false);
      if (trip) {
        duties.set(ship.id, transportDuty(ctx, ship, trip));
        continue;
      }
      if (!armed || ship.cargo?.length) {
        if (!map.exposure(ship).lethal) duties.set(ship.id, {});
        continue;
      }
    }
    if (armed) {
      if (ctx.defend) continue;
      const line = fireLine(ctx, ship, course(s, ship, ship.moved ? 0 : 3 * speed), ship.type === 'nv_battleship');
      if (line) duties.set(ship.id, line.steps ? sail(ctx, ship, line, 142) : { firing: !map.exposure(ship).lethal });
    } else if (!ship.moved) {
      const group = ship.type === 'nv_repair_ship' ? damaged : fleet.filter(u =>
        !u.moved && distBetweenUnits(s, ship, u) <= 3 * speed + 1 && gainsTurn(u));
      const aid = group.length ? support(ctx, ship, chart(s, ship, 3 * speed), group, false) : undefined;
      // 维修看本轮最终落点，补给则要赶在主力移动之前就位。
      if (aid) duties.set(ship.id, sail(ctx, ship, aid.at, ship.type === 'nv_repair_ship' ? 18 : 210));
      else if (!map.exposure(ship).damage) duties.set(ship.id, {});
    }
  }

  return {
    bid(d: UnitTypeDef, slots: Cell[]): Bid | undefined {
      if (ships.some(u => u.type === d.id)) return;
      const heavy = d.id === 'nv_battleship';
      const repair = d.id === 'nv_repair_ship', oil = d.id === 'nv_oiler';
      if (heavy && !fleet.length) return;
      if ((repair && damaged.length < 2) || (oil && fleet.length < 2)) return;
      let best: Bid | undefined;
      for (const spawn of slots) {
        const ship = probe(s, d, spawn);
        if (map.exposure(ship).lethal) continue;
        const path = chart(s, ship, repair || oil ? d.move : 3 * d.move);
        let score = 0;
        if (repair || oil) {
          const group = repair ? damaged : fleet.filter(u =>
            distBetweenUnits(s, ship, u) <= (u.moved ? d.move + 1 : 1) && gainsTurn(u));
          // 新舰当轮不能动。只有两舰均已停泊时，才考虑下一轮能驶抵的会合点。
          const now = support(ctx, ship, path.slice(0, 1), group, true);
          const aid = now ?? support(ctx, ship, path, group.filter(u => u.moved), true);
          if (aid) score = 65 + Math.min(aid.score, 30);
        } else {
          if (transport(d.id) && !ships.some(u => transport(u.type) && !u.cargo?.length)) {
            const trip = crossing(ctx, ship, path, true);
            if (trip) score = (d.atk > 0 ? 37 : 68) - Math.min(18, trip.cost * 2);
          }
          if (d.atk > 0 && path.length >= 6 && (!heavy || fleet.some(u =>
              path.some(p => p.steps <= 2 * d.move && distance(u, p) === 1)))) {
            const line = fireLine(ctx, ship, path, heavy);
            if (line) score = Math.max(score, 39 - line.steps);
          }
        }
        if (score > 0 && (!best || score > best.score)) best = { spawn, score };
      }
      return best;
    },
  };
}
