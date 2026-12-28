/**
 * 真实 BUILD / RECRUIT 路径和合法地形上的产出。专属地块、资源与站内能源在受控场景预置。
 * node --experimental-strip-types scripts/probe-unit-production.mjs
 */
import { strict as assert } from 'node:assert';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { arena, place, paintCity } from './probe-unit-arena.mjs';
import { buildPowerOf, buildCostOf } from '../src/core/config.ts';
import { setCultivationRank } from '../src/core/cultivation/progression.ts';
import { ensureBoardBuilt } from '../src/core/space/planets.ts';
import {
  applyAction,
  canStandAt,
  cloneState,
  unitYield,
  productionQuote,
  produceAt,
  underConstruction,
  reachableTiles,
  unitIncomeAt,
} from '../src/core/rules.ts';
const paidResources = (s, next) =>
  Object.fromEntries(
    Object.entries(s.players.A.res ?? {})
      .map(([k, v]) => [k, v - (next.players.A.res?.[k] ?? 0)])
      .filter(([, n]) => n > 0),
  );
const end = (s) => {
  const r = applyAction(s, { type: 'END_TURN' });
  assert(r.ok, r.reason);
  return r.state;
};
function fresh(profile, v2 = false, age = 8) {
  const extra = profile === 'mix' ? ['space-age', 'cultivation', 'fantasy'] : profile === 'works' ? ['city-works'] : [];
  const s = cloneState(arena(age, 'mech', v2, extra));
  if (profile === 'works') assert(s.config.expansionIds.includes('city-works'));
  s.players.A.gold = 100000;
  s.players.A.res = { ...s.players.A.res, food: 100000, material: 100000, 'spirit-stone': 100000 };
  place(s, 'militia', 'B', 18, 17);
  return s;
}
function station(s, id) {
  const silo = place(s, 'rocket_silo', 'A', 5, 6);
  const r = applyAction(s, { type: 'UNIT_ACTION', unitId: silo.id, actionId: 'silo:core:core-outpost' });
  assert(r.ok, r.reason);
  s = r.state;
  const core = s.units.find((t) => t.type === 'station-core');
  const grid = s.boards[core.board];
  for (const cell of grid.tiles) cell.terrain = 'deck';
  s.units = s.units.filter((t) => t.board !== core.board || t === core);
  const sites = [];
  for (let y = 0; y < grid.h; y++)
    for (let x = 0; x < grid.w; x++) if (x !== core.x || y !== core.y) sites.push({ x, y });
  const act = (type, cell) => applyAction(s, { type: 'BUILD', unitId: core.id, unitType: type, ...cell });
  if (id !== 'station-solar') {
    for (let i = 0; i < 3; i++) {
      const solar = act('station-solar', sites.shift());
      if (solar.ok) s = solar.state;
    }
  }
  for (const spot of sites) {
    const r = act(id, spot);
    if (r.ok) return { s, result: r };
  }
  return { s, result: act(id, sites[0]) };
}
function erect(input, who, id) {
  const d = input.unitTypes[id];
  if (who === 'station-core') return station(input, id);
  const moon = id.startsWith('moon_');
  let s = input;
  const w = place(s, who, 'A', moon ? 3 : 6, moon ? 3 : 9);
  const x = w.x + 1,
    y = w.y;
  if (moon) {
    assert(ensureBoardBuilt(s, 'moon'));
    w.board = 'moon';
    const moon = s.boards.moon;
    for (const tile of moon.tiles) tile.terrain = 'regolith';
    moon.tiles[y * moon.w + x].terrain = d.buildOn[0];
  } else {
    const terrain = d.buildOn?.[0] ?? 'plain';
    for (let dx = 0; dx < (d.footprint ?? 1); dx++)
      for (let dy = 0; dy < (d.footprint ?? 1); dy++) s.tiles[(y + dy) * s.w + x + dx] = { terrain, cityId: null };
    const near = d.adjacent;
    if (near?.terrain) s.tiles[(y + (d.footprint ?? 1)) * s.w + x] = { terrain: near.terrain[0], cityId: null };
    if (near?.unit) place(s, near.unit[0], 'A', x, y + (d.footprint ?? 1));
    if (d.domain === 'water' || d.bridges || id.startsWith('nv-'))
      s.tiles[y * s.w + x + (d.footprint ?? 1)] = { terrain: 'water', cityId: null };
  }
  return { s, result: applyAction(s, { type: 'BUILD', unitId: w.id, unitType: id, x, y }) };
}
export function builderTrial(profile, w, d) {
  const entry = { profile, builder: w.id, id: d.id, power: buildPowerOf(w), work: buildCostOf(d) };
  const { s, result } = erect(fresh(profile), w.id, d.id);
  if (!result.ok) return { ...entry, reason: result.reason };
  const price = s.players.A.gold - result.state.players.A.gold;
  let next = result.state;
  let unit = next.units.find((u) => u.type === d.id && u.owner === 'A' && !s.units.some((o) => o.id === u.id));
  let turns = 1;
  const max = 3 + Math.ceil(entry.work / entry.power);
  while (unit && underConstruction(unit) && turns <= max && !next.winner) {
    next = end(end(next));
    turns++;
    unit = next.units.find((u) => u.id === unit.id);
  }
  return {
    ...entry,
    resources: paidResources(s, result.state),
    price,
    turns,
    finished: !unit || !underConstruction(unit),
    converted: !unit,
  };
}
export function builders(keepProfiles = false) {
  const bySite = [];
  const seen = new Set();
  for (const kind of ['mix', 'works']) {
    const s = fresh(kind);
    for (const w of Object.values(s.unitTypes).filter((t) => t.builds?.length && !t.legacy)) {
      for (const id of w.builds) {
        const d = s.unitTypes[id];
        const k = (keepProfiles ? kind + '/' : '') + w.id + '/' + id;
        if (!d || seen.has(k)) continue;
        seen.add(k);
        bySite.push(builderTrial(kind, w, d));
      }
    }
  }
  return bySite;
}

function production(s, d) {
  const camp = place(s, d.id, 'A', 6);
  // 同一工厂在每个配套条件下各重置一次，避免先生产的单位占住出生格。
  if (d.id.startsWith('nv-'))
    for (let y = 6; y < 13; y++) for (let x = 4; x < 12; x++) s.tiles[y * s.w + x] = { terrain: 'water', cityId: null };
  if (!d.produce?.units)
    for (let y = 5; y < 15; y++) for (let x = 7; x < 12; x++) s.tiles[y * s.w + x] = { terrain: 'water', cityId: null };
  const units = d.produce?.units ?? Object.keys(s.unitTypes);
  const offered = [];
  for (const id of units) {
    const type = s.unitTypes[id];
    if (!type || type.legacy || type.summonedOnly) continue;
    const source = { kind: 'camp', camp };
    const price = productionQuote(s, 'A', type, source);
    const bare = produceAt(s, source, type);
    if (!bare.ok && !d.produce?.units) continue;
    const a = { type: 'RECRUIT', unitId: camp.id, unitType: id };
    const first = applyAction(s, a);
    let r = first;
    if (!first.ok && d.id === 'cultivation-sect') {
      const extra = cloneState(s);
      const master = place(extra, id, 'A', 6, 8);
      setCultivationRank(master, extra, 3);
      r = applyAction(extra, a);
    }
    if (!first.ok && type.produceNear) {
      const extra = cloneState(s);
      const cells = [
        [6, 8],
        [6, 10],
        [5, 9],
        [7, 9],
      ];
      for (const need of [type.produceNear].flat()) {
        for (let j = 0; j < (need.count ?? 1); j++) {
          const cell = cells.shift();
          if (!cell) break;
          const [x, y] = cell;
          if (need.terrain) extra.tiles[y * s.w + x] = { terrain: need.terrain[0], cityId: null };
          if (need.unit) place(extra, need.unit[0], 'A', x, y);
        }
      }
      r = applyAction(extra, a);
    }
    const row = { id, total: price.total, price: price.gold, unlock: price.unlockFee, ok: r.ok, bare: first.ok };
    if (r.ok) {
      row.paid = s.players.A.gold - r.state.players.A.gold;
      row.resources = paidResources(s, r.state);
      row.recruited = r.state.units.some(
        (u) => u.type === id && u.owner === 'A' && !s.units.some((t) => t.id === u.id),
      );
    } else row.reason = r.reason;
    offered.push(row);
  }
  return { id: d.id, offered };
}
export function camps(profile = 'mix') {
  const base = fresh(profile);
  return Object.values(base.unitTypes)
    .filter((d) => d.produce)
    .map((d) => production(cloneState(base), d));
}

const land = ['plain', 'forest', 'hill', 'city', 'valley', 'plateau', 'marsh', 'dune'];
const waters = ['shallow', 'water', 'deep'];
const host = (s, x, y, terrain, wet) => {
  if (terrain === 'city') {
    s.tiles = s.tiles.map((t) => (t.cityId === s.cities[0].id ? { terrain: 'plain', cityId: null } : t));
    s.cities[0].x = x;
    s.cities[0].y = y;
    paintCity(s, s.cities[0]);
  } else s.tiles[y * s.w + x] = { terrain, cityId: null };
  if (wet) s.tiles[(y - 1) * s.w + x] = { terrain: 'water', cityId: null };
};
function transit(s, d, x, y) {
  const u = place(s, d.id, 'A', x - 4, y);
  const timeline = [];
  for (let step = 1; step <= 6 && !s.winner; step++) {
    const actor = s.units.find((t) => t.id === u.id);
    // 只走直路，路上停在平原。单位每到一次结算点使用真实地块产出，不预先把未来高产算进来。
    const dest = Array.from(reachableTiles(s, actor).keys())
      .filter((k) => Math.floor(k / s.w) === y && k % s.w <= x && k % s.w > actor.x)
      .sort((a, b) => b - a)[0];
    if (dest === undefined) return null;
    const move = applyAction(s, { type: 'MOVE', unitId: u.id, x: dest % s.w, y });
    assert(move.ok, move.reason);
    s = move.state;
    const after = s.units.find((t) => t.id === u.id);
    timeline.push(unitYield(s, after).gold ?? 0);
    if (after.x === x) return timeline;
    s = end(end(s));
  }
  return null;
}
export function earn(d, profile, v2) {
  const base = fresh(profile, v2);
  const type = base.unitTypes[d.id];
  const worker = d.category === 'economy';
  const q = productionQuote(base, 'A', type, worker ? { kind: 'city', city: base.cities[0] } : undefined);
  const data = { id: d.id, profile, v2, price: q.gold, total: q.total, plots: [] };
  for (const terrain of d.domain === 'water' ? waters : land) {
    for (const wet of d.domain === 'water' ? [false] : [false, true]) {
      if (type.buildOn && !type.buildOn.includes(terrain)) continue;
      const s = cloneState(base);
      host(s, 8, 9, terrain, wet);
      if (!canStandAt(s, 8, 9, d.id)) continue;
      const u = place(s, d.id, 'A', 8, 9, terrain);
      host(s, 8, 9, terrain, wet);
      const yieldHere = unitYield(s, u);
      const gold = yieldHere.gold ?? 0;
      // 棋子可站不代表能在该地施工。经济建筑另走真实 BUILD，不把不可建的高产格列入投资建议。
      let build;
      if (!worker) {
        const trial = cloneState(s);
        trial.units = trial.units.filter((t) => t.id !== u.id);
        const def = Object.values(trial.unitTypes)
          .filter((t) => t.builds?.includes(d.id) && !t.legacy)
          .sort((a, b) => buildPowerOf(b) - buildPowerOf(a))[0];
        if (def) {
          const builder = place(trial, def.id, 'A', 7, 9, 'plain');
          const r = applyAction(trial, { type: 'BUILD', unitId: builder.id, unitType: d.id, x: 8, y: 9 });
          build = { builder: def.id, ok: r.ok, reason: r.reason };
        }
      }
      const out = {
        terrain,
        wet,
        gold,
        build,
        resources: yieldHere,
        other: Object.entries(yieldHere).some(([k, v]) => k !== 'gold' && v > 0),
        breakEven: gold ? Math.ceil(q.gold / gold) : null,
      };
      if (worker) {
        s.units = s.units.filter((t) => t.id !== u.id);
        const path = transit(s, d, 8, 9);
        if (path) {
          const sum = (n) => path.slice(0, n).reduce((a, b) => a + b, 0) + Math.max(0, n - path.length) * gold;
          out.path = path;
          out.net6 = sum(6) - q.gold;
          out.net12 = sum(12) - q.gold;
          out.breakRoad = gold ? path.length + Math.ceil(Math.max(0, q.gold - sum(path.length)) / gold) : null;
          assert.equal(path.at(-1), gold);
        }
      }
      data.plots.push(out);
    }
  }
  if (d.id === 'tax_collector') {
    data.support = [0, 1, 2, 4, 8].map((n) => {
      const s = cloneState(base);
      const u = place(s, d.id, 'A', 8, 9);
      for (let i = 0; i < n; i++) place(s, 'lumberjack', 'A', 5 + i, 12, 'forest');
      return { allies: n, gold: unitIncomeAt(s, u, u.x, u.y) };
    });
  }
  return data;
}

export function productionPaths() {
  const menus = [];
  for (const profile of ['mix', 'works']) {
    const s = fresh(profile);
    const city = s.cities[0];
    for (let y = 0; y < 7; y++) for (let x = 3; x < 8; x++) s.tiles[y * s.w + x] = { terrain: 'water', cityId: null };
    const trials = [];
    for (const d of Object.values(s.unitTypes).filter(
      (t) => t.category !== 'building' && !t.summonedOnly && !t.legacy,
    )) {
      const quote = productionQuote(s, 'A', d, { kind: 'city', city });
      const action = { type: 'RECRUIT', unitType: d.id, cityId: city.id };
      const first = applyAction(s, action);
      let r = first;
      if (d.armorFrame && !r.ok) {
        const supplied = cloneState(s);
        place(supplied, 'armor_coal', 'A', 12, 12);
        r = applyAction(supplied, action);
      }
      const row = {
        id: d.id,
        ok: r.ok,
        bare: first.ok,
        total: quote.total,
        quote: quote.gold,
        unlock: quote.unlockFee,
      };
      if (r.ok) {
        row.paid = s.players.A.gold - r.state.players.A.gold;
        row.resources = paidResources(s, r.state);
        row.recruited = r.state.units.some((u) => u.type === d.id && u.owner === 'A');
      } else row.reason = r.reason;
      trials.push(row);
    }
    menus.push({ profile, trials });
  }
  return menus;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const earnings = [];
  for (const profile of ['mix', 'works']) {
    const base = fresh(profile);
    for (const d of Object.values(base.unitTypes).filter(
      (t) =>
        t.category === 'economy' ||
        (t.category === 'building' && (t.incomeByTerrain || t.yield || t.yieldByTerrain || t.income)),
    )) {
      for (const v2 of [false, true]) earnings.push(earn(d, profile, v2));
    }
  }
  const all = builders(true),
    seen = new Set();
  const jobs = all.filter((t) => {
    const key = t.builder + '/' + t.id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const sites = camps(),
    worksSites = camps('works'),
    city = productionPaths();
  for (const row of [...[...sites, ...worksSites].flatMap((t) => t.offered), ...city.flatMap((t) => t.trials)]) {
    if (row.ok) {
      assert(row.recruited);
      assert.equal(row.paid, row.price ?? row.quote, row.id);
      for (const [k, v] of Object.entries(row.total))
        assert.equal(k === 'gold' ? row.paid : (row.resources[k] ?? 0), v, row.id + ' ' + k);
    }
  }
  console.log(JSON.stringify({ jobs, all, sites, worksSites, city, earnings }));
}
