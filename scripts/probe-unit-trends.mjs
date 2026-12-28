/**
 * 配对长局的购买、参与及交战汇总。
 * 用法：node --experimental-strip-types scripts/probe-unit-trends.mjs 局面文件夹 重放文件夹
 * 两个目录均按 <game.id>.json 保存 probe-unit-careers / probe-unit-usage 输出的一行。
 * 分母限定为本次交易确实可以买下的单位。用地图种子去重，4 局同图只能算 1 个样本来源。
 */
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { careerSpecs } from './probe-unit-careers.mjs';
import { defs } from './probe-unit-arena.mjs';

const types = Object.fromEntries(defs.map((d) => [d.id, d]));
const add = (o, k, n = 1) => {
  o[k] = (o[k] ?? 0) + n;
};
function merge(o, row = {}) {
  for (const [k, v] of Object.entries(row)) add(o, k, v);
}
const bucket = () => ({
  games: 0,
  maps: new Set(),
  picks: new Set(),
  boughtGames: 0,
  offers: 0,
  bought: 0,
  early: 0,
  late: 0,
  earlyPicks: 0,
  latePicks: 0,
  front: 0,
  frontPicks: 0,
});
function addGroup(b, game, entry) {
  b.games++;
  b.maps.add(game.seed);
  if (entry.bought) {
    b.boughtGames++;
    b.picks.add(game.seed);
  }
  for (const key of ['offers', 'bought', 'early', 'late', 'earlyPicks', 'latePicks', 'front', 'frontPicks'])
    b[key] += entry[key];
}
const denoise = (b) => ({ ...b, maps: b.maps.size, picks: b.picks.size });
export function analyzeCampaigns(specs, load) {
  const totals = {
    games: 0,
    maps: 0,
    orders: 0,
    checked: 0,
    buys: 0,
    listed: 0,
    purchased: 0,
    stalls: 0,
    rejected: 0,
    caps: 0,
    decided: 0,
  };
  const maps = new Set(),
    rows = [],
    stats = {},
    vs = {},
    alternatives = {},
    unknown = new Set(),
    purchases = [];
  const item = (id) => (stats[id] ??= { byType: {}, byPurchase: {}, groups: {}, sales: {}, firstSeen: null });
  for (const spec of specs) {
    const [game, data] = load(spec);
    assert.equal(spec.id, game.id);
    assert.equal(spec.id, data.id);
    assert.equal(data.checked, game.actions.length);
    for (const k of ['seed', 'profile', 'era', 'group', 'level', 'v2', 'size', 'first', 'style'])
      assert.equal(spec[k], game[k]);
    assert.equal(game.offers.length, data.offers.length);
    assert.equal(game.buys, game.offers.length);
    const oneMap = {};
    const listed = {};
    for (const [j, g] of game.offers.entries()) {
      const at = data.offers[j],
        action = game.actions[g.index - 1];
      assert.equal(at.i, g.index);
      assert.equal(at.unit, action.unitType);
      assert.equal(at.side, action.by);
      assert(g.ids.includes(at.unit));
      assert.equal(g.ids.length, new Set(g.ids).size);
      totals.listed += g.ids.length;
      const src = at.city ? 'city' : (at.site ?? 'other');
      const who = item(at.unit);
      add(who.sales, src);
      if (!who.firstSeen) who.firstSeen = { game: spec.id, i: at.i, round: at.round };
      for (const id of g.ids) {
        add(listed, id);
        const t = types[id];
        if (!t) {
          unknown.add(id);
          continue;
        }
        const b = (oneMap[id] ??= {
          offers: 0,
          bought: 0,
          early: 0,
          late: 0,
          earlyPicks: 0,
          latePicks: 0,
          front: 0,
          frontPicks: 0,
          age: {},
        });
        const pick = +(id === at.unit);
        // 记录生产方实际时代，消除“老兵在高代便宜所以一直出现在候选栏”的偏差。
        b.offers++;
        b.bought += pick;
        const relative = t.era === at.era ? 'early' : 'late';
        b[relative]++;
        b[relative + 'Picks'] += pick;
        if (at.near?.length) {
          b.front++;
          b.frontPicks += pick;
        }
        const a = (b.age[at.era] ??= { offers: 0, bought: 0 });
        a.offers++;
        a.bought += pick;
        if (!pick && t.category === types[at.unit]?.category) {
          const alt = (alternatives[id] ??= {});
          const r = (alt[at.unit] ??= { n: 0, early: 0, seeds: new Set() });
          r.n++;
          r.early += +(relative === 'early');
          r.seeds.add(game.seed);
        }
      }
    }
    assert.deepEqual(listed, game.available);
    for (const [id, b] of Object.entries(oneMap)) {
      const u = item(id);
      const group = (k) => (u.groups[k] ??= bucket());
      assert.equal(b.bought, game.purchased[id] ?? 0);
      for (const k of [
        'all',
        'group' + game.group,
        game.level,
        game.v2 ? 'v2' : 'classic',
        'map_' + game.style,
        'pack_' + game.profile,
        'start_' + game.era,
      ])
        addGroup(group(k), game, b);
      for (const [e, v] of Object.entries(b.age)) {
        const key = 'city_' + e;
        const x = group(key);
        x.games++;
        x.maps.add(game.seed);
        x.offers += v.offers;
        x.bought += v.bought;
        if (v.bought) {
          x.boughtGames++;
          x.picks.add(game.seed);
        }
      }
    }
    for (const [id, rec] of Object.entries(data.byType)) merge(item(id).byType, rec);
    for (const [id, rec] of Object.entries(data.byPurchase)) {
      const u = item(id);
      merge(u.byPurchase, rec);
      totals.purchased += rec.bought ?? 0;
      // 城郭与物料另有粮食和建材开支，不能拿打折的金币分母和一般城购混算。
      merge(spec.profile === 'works' ? (u.works ??= {}) : (u.mono ??= {}), rec);
      purchases.push({ id, seed: spec.seed, game: spec.id, ...rec });
    }
    for (const [k, rec] of Object.entries(data.duels)) {
      const row = (vs[k] ??= { games: 0, maps: new Set(), n: 0, hp: 0, k: 0 });
      row.games++;
      row.maps.add(spec.seed);
      merge(row, rec);
    }
    const rejected = Object.values(game.rejections).reduce((a, b) => a + b, 0);
    const n = {
      games: 1,
      orders: game.orders,
      checked: data.checked,
      buys: game.buys,
      stalls: game.stalls || 0,
      rejected,
      caps: Number(game.cap) || 0,
      decided: Number(game.winner != null),
    };
    merge(totals, n);
    maps.add(game.seed);
    rows.push({
      ...spec,
      ...n,
      last: game.last,
      winner: game.winner,
      listed: Object.values(listed).reduce((a, b) => a + b, 0),
      options: Object.keys(listed).length,
      chosen: Object.keys(game.purchased).length,
    });
  }
  assert.equal(unknown.size, 0, [...unknown].join(','));
  totals.maps = maps.size;
  for (const u of Object.values(stats)) for (const [k, b] of Object.entries(u.groups)) u.groups[k] = denoise(b);
  for (const a of Object.values(alternatives)) for (const r of Object.values(a)) r.seeds = r.seeds.size;
  for (const r of Object.values(vs)) r.maps = r.maps.size;
  return { rows, totals, stats, vs, alternatives, purchases };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [p, q] = process.argv.slice(2);
  if (!p || !q) throw new Error('需要战役局面和重放文件夹');
  const load = (t) => [p, q].map((d) => JSON.parse(readFileSync(resolve(d, t.id + '.json'), 'utf8')));
  console.log(JSON.stringify(analyzeCampaigns(careerSpecs(), load)));
}
