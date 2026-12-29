/**
 * 找到改变购买判断的条件。所有命中、修复、晋升、死亡均调用正式规则。
 * node --experimental-strip-types scripts/probe-unit-boundaries.mjs
 */
import { strict as assert } from 'node:assert';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { arena, place } from './probe-unit-arena.mjs';
import { applyAction, movePower, unitLayer } from '../src/core/rules.ts';

export function sample(era) {
  const s = arena(era, 'mech', false, ['fantasy']);
  s.players = { ...s.players, A: { ...s.players.A, gold: 700 }, B: { ...s.players.B, gold: 700 } };
  s.turn = 15;
  s.round = 8;
  s.seatTurn = { A: 8, B: 7 };
  return s;
}
function apply(s, a) {
  const r = applyAction(s, a);
  if (!r.ok) throw new Error(JSON.stringify(a) + ' ' + r.reason);
  return r.state;
}
const end = (s) => apply(s, { type: 'END_TURN' });
const pass = (s) => end(end(s));
const get = (s, t) => s.units.find((u) => u.id === t.id);
const lost = (s, t) => Math.max(0, t.hp - (get(s, t)?.hp ?? 0));
const ring = (n) => {
  const points = [];
  for (let dx = 0; dx <= 2 * n; dx++) {
    const off = dx - n,
      other = n - Math.abs(off);
    points.push([off, other]);
    if (other) points.push([off, -other]);
  }
  return points;
};
const inner = [...ring(1), ...ring(2)],
  outer = ring(3);
export function formation(type, target, inside, outside, ally = false) {
  const s = sample(6);
  const u = place(s, type, 'A', 4, 9),
    v = place(s, target, 'B', 10, 9);
  const group = (cells, n) => cells.slice(0, n).map(([dx, dy]) => place(s, target, ally ? 'A' : 'B', 10 + dx, 9 + dy));
  const one = group(inner, inside),
    two = group(outer, outside);
  const action = { type: 'ATTACK', unitId: u.id, targetId: v.id };
  return { s, u, v, one, two, action };
}
function fire(type, target, inside, outside, ally = false) {
  const { s, u, v, one, two, action } = formation(type, target, inside, outside, ally);
  const r = apply(s, action);
  const loss = (list) => list.reduce((n, t) => n + lost(r, t), 0);
  const main = lost(r, v),
    insideDamage = loss(one),
    outsideDamage = loss(two);
  const total = main + (ally ? 0 : insideDamage + outsideDamage);
  return {
    type,
    target,
    inside,
    outside,
    ally,
    main,
    insideDamage,
    outsideDamage,
    total,
    lost: lost(r, u),
    killed: [v, ...one, ...two].filter((t) => !get(r, t)).length,
  };
}

export function port(escort, target, gap) {
  const s = sample(6);
  for (let y = 4; y <= 12; y++) for (let x = 6; x < 13; x++) s.tiles[y * s.w + x] = { terrain: 'water', cityId: null };
  const u = place(s, target, 'A', 8, 8);
  u.hp = Math.max(1, u.hp - 18);
  place(s, 'militia', 'A', 4, 14);
  if (escort) place(s, escort, 'A', 8 + gap, 8);
  place(s, 'militia', 'B', 14, 14);
  return { s, u };
}
function sea() {
  const results = [];
  for (const id of [
    'nv_frigate',
    'nv_submarine',
    'nv_fleet_sub',
    'nv_attack_sub',
    'nv_ssk',
    'af_fighter',
    'tank',
    'cnt_mbt',
    'militia',
    'farmer',
    'tower',
  ]) {
    const observe = (source, gap) => {
      const { s, u } = port(source, id, gap);
      const speed = movePower(s, u),
        layer = unitLayer(s, u);
      const after = pass(s);
      return { speed, layer, hp: get(after, u).hp - u.hp };
    };
    const empty = observe(null, 0);
    for (const source of ['nv_sub_tender', 'nv_oiler', 'nv_repair_ship']) {
      for (const gap of [1, 2, 3]) {
        const v = observe(source, gap);
        results.push({
          source,
          id,
          gap,
          layer: v.layer,
          plainSpeed: empty.speed,
          speed: v.speed,
          boost: v.speed - empty.speed,
          heal: v.hp - empty.hp,
        });
      }
    }
  }
  return results;
}

export function raid(id, era, gold) {
  const s = sample(era);
  s.players.B.gold = gold;
  const c = s.cities[1];
  const t = place(s, id, 'A', c.x - 1, c.y);
  place(s, 'militia', 'B', 14, 14);
  const action = { type: 'SIEGE', unitId: t.id, cityId: c.id };
  return { s, c, t, action };
}
function loot() {
  const results = [];
  for (const id of ['thief', 'scout', 'knight', 'dwarf-siegecart']) {
    for (const era of [2, 3, 4, 5, 6, 7, 8]) {
      for (const coins of [0, 5, 1000]) {
        const { s, c, t, action } = raid(id, era, coins);
        const after = apply(s, action);
        results.push({
          id,
          era,
          armor: c.armor,
          coins,
          damage: c.hp - (after.cities.find((v) => v.id === c.id)?.hp ?? 0),
          lost: lost(after, t),
          gained: after.players.A.gold - s.players.A.gold,
          stolen: s.players.B.gold - after.players.B.gold,
        });
      }
    }
  }
  return results;
}
export function split(free) {
  const s = sample(3);
  const u = place(s, 'musketeer', 'A', 6, 9),
    v = place(s, 'slime', 'B', 9, 9);
  v.hp = 1;
  place(s, 'militia', 'B', 14, 14);
  for (const [x, y] of ring(1).slice(free)) place(s, 'militia', 'B', 9 + x, 9 + y);
  const action = { type: 'ATTACK', unitId: u.id, targetId: v.id };
  return { s, v, action };
}
function splits() {
  return [0, 1, 2, 3, 4].map((free) => {
    const { s, v, action } = split(free);
    const out = apply(s, action);
    assert(!get(out, v));
    const pieces = out.units.filter((t) => t.type === 'slimelet');
    return { free, count: pieces.length, life: pieces.reduce((v, t) => v + t.hp, 0) };
  });
}
export function court(n, king = true) {
  const s = sample(4);
  if (king) place(s, 'royal-king', 'A', 9, 9);
  const horses = inner.slice(0, n).map(([x, y]) => place(s, 'elite-cavalry', 'A', 9 + x, 9 + y));
  place(s, 'militia', 'B', 14, 14);
  return { s, horses };
}
function crowns() {
  return [1, 2, 3, 4, 6, 8, 12].map((n) => {
    const { s, horses } = court(n);
    const flow = pass(s);
    const count = flow.units.filter((t) => t.type === 'royal-cavalry').length;
    const control = pass(court(n, false).s);
    assert.equal(control.units.filter((t) => t.type === 'royal-cavalry').length, 0);
    return { n, count, hp: horses.reduce((v, t) => v + (get(flow, t)?.hp ?? 0) - t.hp, 0) };
  });
}
function repair() {
  const out = [];
  for (const gap of [0, 1, 2]) {
    const s = sample(3);
    const c = s.cities[0];
    c.hp -= 27;
    if (gap) place(s, 'rune-guardian', 'A', c.x + c.size + gap - 1, c.y);
    place(s, 'militia', 'B', 14, 14);
    place(s, 'militia', 'A', 11, 11);
    const next = pass(s);
    out.push({ gap, healed: next.cities.find((t) => t.id === c.id).hp - c.hp });
  }
  return out;
}
function compare() {
  const bursts = [];
  for (const target of ['militia', 'mg', 'hmg', 'tank', 'mod_heavytank', 'ct_infantry', 'cnt_mechinf', 'cnt_mbt']) {
    for (const type of ['cnt_mlrs', 'cnt_sph', 'ct_howitzer', 'artillery']) {
      for (const inside of [0, 1, 2, 4, 6, 8, 10, 12]) {
        for (let outside = 0; outside <= 12; outside++) bursts.push(fire(type, target, inside, outside));
      }
      bursts.push(fire(type, target, 12, 12, true));
    }
  }
  return { bursts, support: sea(), loot: loot(), splits: splits(), crowns: crowns(), repair: repair() };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  console.log(JSON.stringify(compare()));
