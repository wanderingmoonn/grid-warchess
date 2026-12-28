/**
 * 专项检验，涵盖城墙、密集目标、辅助队友、运输、甲板、潜航和特殊能力。
 * node --experimental-strip-types scripts/probe-unit-roles.mjs
 */
import { strict as assert } from 'node:assert';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { arena, place, paintCity, defs, kits, packs } from './probe-unit-arena.mjs';
import { readyTroop, troops, byId } from './probe-unit-duels.mjs';
import {
  applyAction,
  canAttack,
  canMove,
  canStrike,
  cloneState,
  computeDamage,
  movePower,
  reachableTiles,
  siegeTargets,
  unitInSightOf,
  visionOf,
  unitSeesTarget,
} from '../src/core/rules.ts';
import { deckOf } from '../src/core/naval-carrier.ts';
import { canHold } from '../src/core/carry.ts';

function board(d, era = d.era) {
  const pf = packs[d.id];
  const extra = ['space-age', 'cultivation', 'fantasy'].includes(pf) ? [pf] : [];
  const s = arena(era, 'mech', false, extra);
  s.players = { ...s.players, A: { ...s.players.A, gold: 700 }, B: { ...s.players.B, gold: 700 } };
  s.turn = 15;
  s.round = 8;
  s.seatTurn = { A: 8, B: 7 };
  return s;
}
function water(s, l = 4, r = 14) {
  for (let y = 5; y <= 14; y++) for (let x = l; x <= r; x++) s.tiles[y * s.w + x] = { terrain: 'water', cityId: null };
}
function execute(s, action) {
  const r = applyAction(s, action);
  assert(r.ok, JSON.stringify(action) + ' ' + r.reason);
  return r.state;
}
function pass(s) {
  for (let i = 0; i < 2 && !s.winner; i++) s = execute(s, { type: 'END_TURN' });
  return s;
}
const find = (s, u) => s.units.find((t) => t.id === u.id);
function moveTo(s, u, x, y) {
  const steps = reachableTiles(s, u);
  const order = Array.from(steps, ([i, cost]) => {
    const dx = i % s.w,
      dy = Math.floor(i / s.w);
    const dist = Math.abs(x - dx) + Math.abs(y - dy);
    return { x: dx, y: dy, dist, cost };
  }).sort((a, b) => a.dist - b.dist || a.cost - b.cost);
  if (!order.length || order[0].dist >= Math.abs(x - u.x) + Math.abs(y - u.y)) return s;
  return execute(s, { type: 'MOVE', unitId: u.id, x: order[0].x, y: order[0].y });
}

export function cargoTrial(d, count) {
  let s = board(d);
  water(s, 5, 10);
  const boat = place(s, d.id, 'A', 5);
  place(s, 'militia', 'B', 18, 17);
  const ids = [];
  let landed = 0,
    first = null,
    canFire = null,
    occupied = 0,
    invalid = null;
  const ship = () => find(s, boat);
  for (let turn = 1; turn <= count * 3 + 9; turn++) {
    // 装卸位旁每轮有下一名步兵等待。新上岸的步兵下一轮先让开滩头。
    const block = s.units.find((t) => t.owner === 'A' && t.type === 'militia' && t.x === 11 && t.y === 9);
    if (block && canMove(block)) s = moveTo(s, block, 16, turn % 2 ? 7 : 11);
    if (ids.length < count) {
      const u = place(s, 'militia', 'A', 4);
      u.id = 'passenger' + ids.length;
      s = execute(s, { type: 'LOAD', unitId: boat.id, cargoId: u.id });
      ids.push(u.id);
    }
    if (ids.length === count && ship().x < 10 && canMove(ship())) {
      const old = ship().x;
      s = moveTo(s, ship(), 10, 9);
      if (ship().x === old) invalid = '路线受阻';
      else occupied++;
    }
    if (ship().x === 10 && !ship().acted && landed < ids.length) {
      const cargoId = ids[landed];
      const result = applyAction(s, { type: 'UNLOAD', unitId: boat.id, cargoId, x: 11, y: 9 });
      if (result.ok) {
        s = result.state;
        landed++;
        first ??= turn;
        canFire ??= canAttack(s.units.find((t) => t.id === cargoId));
        if (landed === count) return { count, first, all: turn, canFire, occupied };
      } else invalid = result.reason;
    }
    s = pass(s);
    if (s.winner) break;
  }
  return { count, first, landed, invalid };
}
function deckTrial(d) {
  let s = board(d);
  water(s);
  const c = place(s, d.id, 'A', 6);
  const v = place(s, 'nv_carrier', 'B', 8, 8);
  const accepted = [];
  for (const a of troops.filter((t) => t.layer === 'air' || t.flight)) {
    const state = cloneState(s);
    if (!state.unitTypes[a.id]) continue;
    const craft = place(state, a.id, 'A', 6, 8);
    const r = applyAction(state, { type: 'RECOVER', unitId: c.id, planeId: craft.id });
    if (r.ok) accepted.push(a.id);
  }
  const dock = (base, id) => execute(base, { type: 'RECOVER', unitId: c.id, planeId: id });
  const launch = (base) => execute(base, { type: 'LAUNCH', unitId: c.id });
  const aircraft = 'af_naval_plane';
  const plane = place(s, aircraft, 'A', 6, 8);
  const base = cloneState(s);
  const initial = find(s, v).hp;
  const direct = execute(s, { type: 'ATTACK', unitId: plane.id, targetId: v.id });
  const regular = initial - find(direct, v).hp;
  s = launch(dock(s, plane.id));
  const flier = () => s.units.find((t) => t.type === aircraft && t.owner === 'A');
  const start = { move: canMove(flier()), attack: canAttack(flier()), hp: flier().hp };
  s = execute(s, { type: 'ATTACK', unitId: flier().id, targetId: v.id });
  const first = initial - find(s, v).hp;
  const damaged = flier()?.hp;
  let restored,
    again = false,
    second = 0;
  if (flier()) {
    const r = applyAction(s, { type: 'RECOVER', unitId: c.id, planeId: flier().id });
    if (r.ok) {
      const next = pass(r.state);
      restored = deckOf(find(next, c))[0]?.hp;
      const retry = applyAction(r.state, { type: 'LAUNCH', unitId: c.id });
      if (retry.ok) {
        s = retry.state;
        const double = applyAction(s, { type: 'ATTACK', unitId: flier().id, targetId: v.id });
        again = double.ok;
        if (double.ok) second = find(s, v).hp - find(double.state, v).hp;
      }
    }
  }
  let state = dock(base, plane.id);
  for (let i = 1; i < d.carry.deck.max; i++) {
    const extra = place(state, aircraft, 'A', 6, 8);
    extra.id = 'deck' + i;
    state = dock(state, extra.id);
  }
  const full = deckOf(find(state, c)).length;
  const check = place(state, aircraft, 'A', 6, 8);
  assert(!applyAction(state, { type: 'RECOVER', unitId: c.id, planeId: check.id }).ok);
  assert.equal(full, d.carry.deck.max);
  return {
    id: d.id,
    full,
    accepted,
    start,
    regular,
    first,
    damaged,
    restored,
    again,
    second,
    aircraft,
    loaded: d.cost + full * byId[aircraft].cost,
  };
}

function striker(s, d, x) {
  const u = readyTroop(s, d, 'A', x, 9);
  if (kits.has(d.id)) place(s, kits.get(d.id).kit.power, 'A', 1, 16);
  return u;
}
export function siegeTrial(d) {
  let s = board(d);
  if (d.domain === 'water') water(s, 1, 12);
  const city = s.cities[1];
  s.tiles = s.tiles.map((t) => (t.cityId === city.id ? { terrain: 'plain', cityId: null } : t));
  city.x = 13;
  city.y = 9;
  paintCity(s, city);
  place(s, 'militia', 'B', 18, 17);
  const u = striker(s, d, 13 - 6 - (d.footprint ?? 1) + 1);
  const self = () => find(s, u);
  const wall = () => s.cities.find((t) => !t.ruined && t.id === city.id);
  const onTarget = () => siegeTargets(s, self()).some((t) => t.id === city.id);
  const rounds = [],
    blocks = [];
  let stolen = 0,
    shots = 0,
    ruin = null;
  for (let turn = 1; turn <= 6 && self() && wall() && !s.winner; turn++) {
    if (!onTarget() && canMove(self())) s = moveTo(s, self(), 13 - (d.footprint ?? 1), 9);
    const before = wall()?.hp ?? 0;
    while (self() && wall() && canAttack(self()) && onTarget() && !s.winner) {
      const r = applyAction(s, { type: 'SIEGE', unitId: u.id, cityId: city.id });
      if (!r.ok) {
        blocks.push(r.reason);
        break;
      }
      shots++;
      assert(shots < 100);
      stolen += Math.max(0, s.players.B.gold - r.state.players.B.gold);
      s = r.state;
    }
    const hp = wall()?.hp ?? 0;
    rounds.push(before - hp);
    if (!hp) {
      ruin = turn;
      break;
    }
    if (turn < 6 && !s.winner) s = pass(s);
  }
  return { hp: city.hp, shots, stolen, ruin, rounds, remaining: wall()?.hp ?? 0, blocks };
}

const benchmark = ['', 'archer', 'crossbow', 'musketeer', 'rifleman', 'tank', 'cnt_mbt', 'cnt_mbt', 'cnt_mbt'];
// 同代基准目标旁边再站两队。记录第一发的主伤与真正波及量，包括己方误伤。
function pattern(d, space, friend = false) {
  let s = board(d);
  const u = striker(s, d, 6 - (d.footprint ?? 1));
  const target = benchmark[d.era];
  const v = place(s, target, 'B', 6);
  const flank = place(s, target, friend ? 'A' : 'B', 6, 9 - space);
  const rear = place(s, target, 'B', 6, 9 + space);
  const start = s.units;
  if (!canStrike(s, u, v)) return { target, damage: 0, side: 0, allied: 0, legal: false };
  const result = applyAction(s, { type: 'ATTACK', unitId: u.id, targetId: v.id });
  if (!result.ok) return { target, damage: 0, side: 0, allied: 0, legal: false, reason: result.reason };
  const loss = (t) => Math.max(0, t.hp - (find(result.state, t)?.hp ?? 0));
  const side = loss(rear) + (friend ? 0 : loss(flank));
  return {
    target,
    damage: loss(v),
    side,
    allied: friend ? loss(flank) : 0,
    legal: true,
    recoil: loss(u),
    spawned: result.state.units.filter((o) => !start.some((t) => o.id === t.id)).map((t) => t.type),
  };
}

// 相邻友军、隔一格友军与没有该兵的对照。保持队友、目标、伤量和出手位置一致。
export function supportTest(d, ally, gap) {
  let s = board(d, Math.max(d.era, byId[ally].era));
  const a = place(s, ally, 'A', 8, 9);
  const e = place(s, ally, 'B', 9, 9);
  a.hp = Math.max(1, Math.floor(a.hp / 2));
  let u;
  if (gap) {
    u = readyTroop(s, d, 'A', 8, 9 + gap);
    if (kits.has(d.id)) place(s, kits.get(d.id).kit.power, 'A', 1, 16);
  }
  const stats = {
    attack: computeDamage(s, a, e),
    returnFire: computeDamage(s, e, a),
    speed: movePower(s, a),
    sight: visionOf(s, a),
    foeSpeed: movePower(s, e),
    foeSight: visionOf(s, e),
  };
  const next = pass(s);
  const born = next.units.filter((t) => !s.units.some((o) => o.id === t.id));
  const extra = {
    heal: (find(next, a)?.hp ?? 0) - a.hp,
    enemy: (find(next, e)?.hp ?? 0) - e.hp,
    gold: next.players.A.gold - s.players.A.gold,
    summoned: born.filter((t) => t.owner === 'A').map((t) => t.type),
    marks: (next.marks ?? []).length - (s.marks ?? []).length,
  };
  return { ...stats, ...extra };
}
function support(d) {
  const targets = [
    ...new Set([
      benchmark[d.era],
      ...(['nv_sub_tender', 'nv_oiler', 'nv_repair_ship', 'af_awacs', 'af_ew', 'bard'].includes(d.id)
        ? ['nv_frigate', 'nv_submarine', 'af_fighter']
        : []),
    ]),
  ];
  const diff = [];
  for (const id of targets) {
    const base = supportTest(d, id, 0);
    for (const g of [1, 2, 3]) {
      const adjusted = supportTest(d, id, g);
      const changes = {};
      for (const key of Object.keys(base)) {
        if (JSON.stringify(adjusted[key]) !== JSON.stringify(base[key])) changes[key] = [base[key], adjusted[key]];
      }
      if (Object.keys(changes).length) diff.push({ id, g, changes });
    }
  }
  return diff;
}

function hide(d, terrain, gap) {
  const s = board(d);
  s.fog = true;
  const actor = striker(s, d, 6);
  s.tiles[actor.y * s.w + actor.x] = { terrain, cityId: null };
  place(s, 'af_awacs', 'B', 6 + gap);
  const before = unitInSightOf(s, 'B', actor);
  const prey = place(s, 'militia', 'B', 6, 9 + (d.range >= 2 ? 2 : 1));
  const nearPrey = unitInSightOf(s, 'B', actor);
  const attack = applyAction(s, { type: 'ATTACK', unitId: actor.id, targetId: prey.id });
  return {
    terrain,
    gap,
    before,
    nearPrey,
    after: attack.ok && find(attack.state, actor) ? unitInSightOf(attack.state, 'B', find(attack.state, actor)) : null,
  };
}
function submarineTrial(d, boat, gap) {
  const s = board(d, Math.max(d.era, boat.era));
  s.fog = true;
  const a = striker(s, d, 5);
  const v = place(s, boat.id, 'B', a.x + (d.footprint ?? 1) - 1 + gap);
  const seen = unitSeesTarget(s, a, v);
  const legal = canStrike(s, a, v);
  const r = legal && seen ? applyAction(s, { type: 'ATTACK', unitId: a.id, targetId: v.id }) : null;
  return { id: boat.id, gap, seen, legal, fired: !!r?.ok, damage: r?.ok ? v.hp - (find(r.state, v)?.hp ?? 0) : 0 };
}
export function checkRole(d) {
  const row = {
    id: d.id,
    siege: siegeTrial(d),
    adjacent: pattern(d, 1),
    apart: pattern(d, 2),
    risk: pattern(d, 1, true),
    support: support(d),
  };
  if (d.carry?.hold) {
    row.route = [cargoTrial(d, 1), cargoTrial(d, d.carry.hold.max)];
    row.accepted = troops.filter((t) => canHold(d, t).ok).map((t) => t.id);
  }
  if (d.carry?.deck) row.deck = deckTrial(d);
  if (d.abilities?.includes('stealth'))
    row.hide = ['plain', 'forest', 'hill'].flatMap((t) => [1, 2, 3].map((n) => hide(d, t, n)));
  if (d.era >= 4 || d.domain === 'water')
    row.sonar = troops
      .filter(
        (t) =>
          t.layer === 'underwater' ||
          t.abilities?.includes('nv-submerge') ||
          ['nv_fleet_sub', 'nv_attack_sub', 'nv_ssk', 'nv_submarine'].includes(t.id),
      )
      .flatMap((t) => [1, 2, 3].map((n) => submarineTrial(d, t, n)));
  return row;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const all = defs.filter((d) => d.category === 'combat' && !d.summonedOnly && !d.legacy);
  console.log(JSON.stringify(all.map(checkRole)));
}
