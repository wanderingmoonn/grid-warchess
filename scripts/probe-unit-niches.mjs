/**
 * 专长能否兑现。主动攻击、移动、布雷、视野、受击都走正式规则。
 * node --experimental-strip-types scripts/probe-unit-niches.mjs
 */
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { place } from './probe-unit-arena.mjs';
import { sample } from './probe-unit-boundaries.mjs';
import { applyAction, canStrike, cloneState, unitInSightOf, computeDamage, reachableTiles } from '../src/core/rules.ts';
const fresh = () => cloneState(sample(6));
const go = (s, a) => {
  const r = applyAction(s, a);
  if (!r.ok) throw Error(JSON.stringify(a) + ' ' + r.reason);
  return r.state;
};
const end = (s) => go(s, { type: 'END_TURN' });
const pass = (s) => end(end(s));
const get = (s, t) => s.units.find((u) => u.id === t.id);
const lost = (s, t) => Math.max(0, t.hp - (get(s, t)?.hp ?? 0));
const fire = (s, u, v) => go(s, { type: 'ATTACK', unitId: u.id, targetId: v.id });

export function lookout(id, gap, terrain) {
  const s = fresh();
  s.fog = true;
  const gun = place(s, 'ind_howitzer', 'A', 4, 9);
  const spotter = id ? place(s, id, 'A', 4, 8, terrain) : null;
  const v = place(s, 'nv_light_cruiser', 'B', 4 + gap, 9);
  place(s, 'militia', 'B', 17, 12);
  const action = { type: 'ATTACK', unitId: gun.id, targetId: v.id };
  return { s, gun, spotter, v, action };
}
function sight() {
  const result = [];
  for (const id of [null, 'gp_sharpshooter', 'musketeer', 'hussar', 'scout', 'archer']) {
    for (const gap of [3, 4, 5, 6, 7])
      for (const terrain of ['plain', 'forest', 'hill']) {
        const { s, gun, spotter, v, action } = lookout(id, gap, terrain);
        const r = applyAction(s, action);
        result.push({
          id,
          gap,
          terrain,
          seen: unitInSightOf(s, 'A', v),
          spotted: spotter ? unitInSightOf(s, 'B', spotter) : null,
          shot: r.ok,
          damage: r.ok ? lost(r.state, v) : 0,
        });
      }
  }
  return result;
}
function health() {
  const out = [];
  for (const id of ['werewolf', 'vampire', 'hellhound', 'hussar', 'berserker', 'royal-cavalry']) {
    for (const frac of [1, 0.51, 0.5, 0.49, 0.25])
      for (const enemy of [1, 0.5, 0.49]) {
        const s = fresh();
        const u = place(s, id, 'A', 8, 9),
          v = place(s, 'rifleman', 'B', 9, 9);
        const max = u.hp;
        u.hp = frac === 0.49 ? Math.ceil(u.hp / 2) - 1 : Math.ceil(u.hp * frac);
        v.hp = Math.floor(v.hp * enemy);
        const damage = computeDamage(s, u, v);
        const r = fire(s, u, v);
        const future = pass(s);
        const after = get(future, u);
        out.push({
          id,
          max,
          hp: u.hp,
          foe: v.hp,
          damage,
          actual: lost(r, v),
          immediate: (get(r, u)?.hp ?? 0) - u.hp,
          rest: after.hp - u.hp,
          next: computeDamage(future, after, get(future, v)),
        });
      }
  }
  return out;
}
export function cluster(id) {
  const s = fresh();
  const gun = place(s, 'ind_howitzer', 'A', 6, 9),
    main = place(s, id, 'B', 11, 9),
    flank = place(s, id, 'B', 11, 10);
  return { s, gun, main, flank };
}
function splash() {
  return [
    'royal-guard',
    'clockwork-golem',
    'royal-cavalry',
    'earth-elemental',
    'vampire',
    'werewolf',
    'rifleman',
    'swordsman',
    'anc_hoplite',
  ].map((id) => {
    const { s, gun, main, flank } = cluster(id);
    const after = fire(s, gun, main);
    return { id, hp: main.hp, primary: lost(after, main), adjacent: lost(after, flank) };
  });
}
export function jam(target, count, distance) {
  const s = fresh();
  const u = place(s, 'cnt_mbt', 'A', 6, 9);
  const v = place(s, target, 'B', 10, 9);
  const others = [];
  if (count > 0) others.push(place(s, 'af_ew', 'A', 10 + distance, 9));
  if (count > 1) others.push(place(s, 'af_ew', 'A', 10, 9 - distance));
  if (count > 2) others.push(place(s, 'af_ew', 'A', 10, 9 + distance));
  return { s, u, v, others };
}
function weaken() {
  const out = [];
  for (const target of ['cnt_mbt', 'mod_heavytank', 'ct_infantry', 'nv_carrier', 'af_jet', 'armor_tower']) {
    for (const count of [0, 1, 2, 3])
      for (const distance of [1, 2, 3, 4, 5]) {
        const { s, u, v } = jam(target, count, distance);
        const r = fire(s, u, v);
        out.push({
          id: 'af_ew',
          target,
          count,
          distance,
          hit: lost(r, v),
          received: lost(r, u),
          predicted: computeDamage(s, u, v),
          enemy: computeDamage(s, v, u),
        });
      }
  }
  return out;
}
export function mining(id, sea) {
  let s = fresh();
  if (sea)
    for (let y = 4; y < 15; y++) for (let x = 3; x < 16; x++) s.tiles[y * s.w + x] = { terrain: 'water', cityId: null };
  place(s, id, 'A', 9, 9);
  place(s, 'militia', 'B', 17, 15);
  const marks = [];
  let first;
  for (let j = 1; j <= 8; j++) {
    s = pass(s);
    marks.push(s.marks?.length ?? 0);
    if (j === 1) first = s;
  }
  return { first, marks };
}
function mines() {
  const results = [];
  for (const id of ['combat-engineer', 'minelayer-truck', 'nv_minelayer', 'goblin-trapper']) {
    const sea = id === 'nv_minelayer';
    const { first, marks } = mining(id, sea);
    const m = first.marks[0];
    const x = m.x + (m.x >= 9 ? 1 : -1),
      y = m.y;
    for (const target of sea
      ? ['nv_frigate', 'nv_minesweeper', 'nv_submarine', 'nv_cruiser']
      : ['militia', 'mine-sweeper', 'rifleman', 'tank', 'cnt_mbt']) {
      const s = cloneState(first);
      place(s, target, 'B', x, y);
      const natural = end(s);
      // 复用已布的雷，模拟敌人从邻格直接踩上去，不触发扫雷兵开局清雷。
      const next = cloneState(end(first));
      const w = place(next, target, 'B', x, y);
      const r = applyAction(next, { type: 'MOVE', unitId: w.id, x: m.x, y: m.y });
      results.push({
        id,
        target,
        marks,
        kind: m.kind,
        cleared: !natural.marks?.some((t) => t.x === m.x && t.y === m.y),
        walk: r.ok,
        lost: r.ok ? lost(r.state, w) : null,
        present: r.ok ? r.state.marks?.length : undefined,
        ...(!r.ok ? { reason: r.reason } : {}),
      });
    }
  }
  return results;
}
export function wall(id, blocked) {
  const s = fresh();
  const u = place(s, id, 'A', 9, 9);
  if (blocked)
    for (const [x, y] of [
      [8, 9],
      [9, 8],
      [9, 10],
    ])
      place(s, 'militia', 'A', x, y);
  place(s, 'militia', 'B', 17, 14);
  return { s, u };
}
function walls() {
  return [false, true].map((blocked) => {
    let { s } = wall('earth-elemental', blocked);
    const sequence = [];
    for (let j = 0; j < 8; j++) {
      s = pass(s);
      const all = s.units.filter((t) => t.type === 'earth-wall');
      sequence.push(all.map((t) => [t.x, t.y, t.hp]));
    }
    return { id: 'earth-elemental', blocked, sequence };
  });
}
export function phase(id) {
  const s = fresh();
  const u = place(s, id, 'A', 7, 9);
  for (let y = 5; y <= 13; y++) place(s, 'militia', 'B', 8, y);
  const v = place(s, 'archer', 'B', 11, 9);
  const action = { type: 'MOVE', unitId: u.id, x: 10, y: 9 };
  return { s, u, v, action };
}
function crossing() {
  return ['ghost', 'hussar', 'hellhound', 'vampire', 'royal-cavalry', 'elite-cavalry', 'thief', 'scout'].map((id) => {
    const { s, u, v, action } = phase(id);
    const r = applyAction(s, action);
    return {
      id,
      reach: reachableTiles(s, u).has(9 * s.w + 10),
      walk: r.ok,
      hit: r.ok && canStrike(r.state, get(r.state, u), get(r.state, v)) ? lost(fire(r.state, u, v), v) : 0,
    };
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  console.log(
    JSON.stringify({
      sight: sight(),
      health: health(),
      splash: splash(),
      weaken: weaken(),
      mines: mines(),
      walls: walls(),
      phase: crossing(),
    }),
  );
}
