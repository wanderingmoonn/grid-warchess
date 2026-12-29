/**
 * 只重放已落地的指令。伤害账本独立于 AI 搜索，区分开局、购买与其他来源。
 * node --experimental-strip-types scripts/probe-unit-careers.mjs 0 42 | node --experimental-strip-types scripts/probe-unit-usage.mjs
 */
import { strict as assert } from 'node:assert';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createInterface } from 'node:readline';
import { createMatch } from '../src/core/setup.ts';
import {
  applyAction,
  startDamageLedger,
  drainDamageLedger,
  unitInSightOf,
  distBetweenUnits,
  unitIncomeAt,
} from '../src/core/rules.ts';
import { configOf } from './probe-unit-tactics.mjs';

export const start = (game) => createMatch(configOf(game), game.seed);
const add = (o, k, n = 1) => {
  o[k] = (o[k] ?? 0) + n;
};

// 同一次动作可能连射、溅射或转火。每名目标只计算一次期初血量，避免把溢出伤害算给多名射手。
export function damageBudget() {
  const left = new Map();
  return (target, n) => {
    const remaining = left.get(target.id) ?? target.hp;
    const value = Math.max(0, Math.min(n, remaining));
    left.set(target.id, remaining - value);
    return value;
  };
}
export function replay(game) {
  let s = start(game);
  const byType = {},
    byPurchase = {},
    duels = {},
    offers = [];
  const owner = (id) => (byType[id] ??= {});
  const seen = new Set(),
    paid = new Set(),
    engaged = new Set(),
    victims = new Set();
  const inc = (u, k, n = 1) => {
    add(owner(u.type), k, n);
    if (paid.has(u.id)) add((byPurchase[u.type] ??= {}), k, n);
  };
  const join = (u, source) => {
    if (seen.has(u.id)) return;
    seen.add(u.id);
    if (source === 'bought') paid.add(u.id);
    inc(u, source);
  };
  for (const u of s.units) join(u, 'start');
  startDamageLedger();
  for (const [i, { by, ...action }] of game.actions.entries()) {
    assert.equal(s.current, by);
    const prior = new Map(s.units.map((t) => [t.id, t]));
    const actor = prior.get(action.unitId);
    const r = applyAction(s, action, by);
    assert(r.ok, game.id + ' #' + (i + 1) + ' ' + r.reason);
    const next = r.state;
    const after = new Map(next.units.map((t) => [t.id, t]));
    if (actor) inc(actor, 'do:' + action.type);
    if (action.type === 'RECRUIT') {
      const offer = game.offers[offers.length];
      assert(offer.index === i + 1 && offer.turn === s.turn && offer.ids.includes(action.unitType));
      const city = s.cities.find((t) => t.id === action.cityId);
      const u = next.units.find((t) => t.owner === by && t.type === action.unitType && !seen.has(t.id));
      if (u) {
        join(u, 'bought');
        inc(u, 'spend', s.players[by].gold - next.players[by].gold);
      }
      const source = city ?? actor;
      const targets = s.units.filter((t) => t.owner !== by && t.hp > 0 && unitInSightOf(s, by, t));
      const distance = (t) => distBetweenUnits(s, source, t);
      const close = targets.filter((t) => distance(t) <= 8).sort((a, b) => distance(a) - distance(b));
      const era = city?.era ?? Math.max(...s.cities.filter((c) => c.owner === by && !c.ruined).map((c) => c.era), 0);
      offers.push({
        i: i + 1,
        unit: action.unitType,
        id: u?.id,
        side: by,
        era,
        round: s.round,
        turn: s.turn,
        near: close.slice(0, 6).map((t) => t.type),
        dist: close.length ? distance(close[0]) : null,
        city: city?.id,
        site: actor?.type,
        cost: s.players[by].gold - next.players[by].gold,
      });
    }
    for (const u of next.units) if (!seen.has(u.id)) join(u, action.type === 'BUILD' ? 'built' : 'other');
    const actual = damageBudget();
    for (const event of drainDamageLedger()) {
      const src = prior.get(event.srcId) ?? after.get(event.srcId);
      const dst = prior.get(event.dstId) ?? after.get(event.dstId) ?? s.cities.find((t) => t.id === event.dstId);
      if (!src || !dst || src.owner === dst.owner) continue;
      // 封顶至本动作开始时的剩余生命。伤害账本还包含反击、波及和自动射击。
      const amount = actual(dst, event.amount);
      if (!amount) continue;
      const city = event.dstType === '__city__';
      inc(src, 'hit');
      inc(src, 'kind:' + event.kind);
      inc(src, city ? 'wall' : 'dealt', amount);
      if (!engaged.has(src.id)) {
        engaged.add(src.id);
        inc(src, 'contact');
      }
      if (!city) {
        const edge = (duels[src.type + '>' + event.dstType] ??= { n: 0, hp: 0, k: 0 });
        edge.n++;
        edge.hp += amount;
        inc(dst, 'taken', amount);
        if (!victims.has(dst.id)) {
          victims.add(dst.id);
          inc(dst, 'struck');
        }
        if (event.lethal && !after.has(dst.id)) {
          inc(src, 'eliminated');
          edge.k++;
        }
      }
    }
    for (const u of prior.values()) {
      const v = after.get(u.id);
      if (!v) {
        inc(u, 'left');
        continue;
      }
      if (v.hp > u.hp) inc(u, 'restored', v.hp - u.hp);
    }
    if (action.type === 'END_TURN' && !next.winner) {
      for (const u of next.units)
        if (u.owner === next.current) {
          inc(u, 'turns');
          if (next.unitTypes[u.type]?.category === 'economy') inc(u, 'income', unitIncomeAt(next, u, u.x, u.y));
        }
    }
    s = next;
  }
  assert.equal(offers.length, game.offers.length);
  assert.equal(s.winner ?? null, game.winner);
  assert.equal(Math.min(s.round, game.rounds), game.last);
  for (const u of s.units) inc(u, 'onBoard');
  return { id: game.id, byType, byPurchase, duels, offers, checked: game.actions.length };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
  for await (const line of input) if (line.trim()) console.log(JSON.stringify(replay(JSON.parse(line))));
}
