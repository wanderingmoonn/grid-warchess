/**
 * 两兵在同一笔交易中都能招募时，原决策到底选了哪一个。按地图和兵种二元组去重。
 * node --experimental-strip-types scripts/probe-unit-joint-offers.mjs 对局文件夹 重放文件夹
 */
import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { careerSpecs } from './probe-unit-careers.mjs';
import { defs } from './probe-unit-arena.mjs';
const types = Object.fromEntries(defs.map((t) => [t.id, t]));
const read = (file) => JSON.parse(readFileSync(file, 'utf8'));
export function common(specs, load) {
  const base = defs.filter((d) => !d.campOnly && !d.legacy && !d.summonedOnly && d.category !== 'building');
  const N = base.length;
  const index = Object.fromEntries(base.map((v, i) => [v.id, i]));
  const category = base.map((t) => t.category);
  const era = base.map((t) => Number(t.era));
  const all = Array(N * N);
  const team = {};
  const start = (key) => ({
    id: key,
    n: 0,
    early: 0,
    ordered: 0,
    earlyPicks: 0,
    foe: 0,
    frontPicks: 0,
    cityWorks: 0,
    cityPicks: 0,
    seeds: new Set(),
  });
  for (const t of specs) {
    const [q, d] = load(t);
    assert.equal(q.id, d.id);
    assert.equal(q.offers.length, d.offers.length);
    for (const [j, g] of q.offers.entries()) {
      const r = d.offers[j],
        k = index[r.unit],
        iEra = r.era,
        front = r.dist != null;
      const list = [];
      for (const id of g.ids) if (index[id] != null) list.push(index[id]);
      for (let l = 0; l < list.length; l++) {
        const a = list[l];
        for (let h = l + 1; h < list.length; h++) {
          const b = list[h];
          if (category[a] !== category[b]) continue;
          if (Math.abs(era[a] - era[b]) > 2) continue;
          const i = a < b ? a : b,
            p = a < b ? b : a;
          const ii = i * N + p;
          const cell = (all[ii] ??= {
            a: base[i].id,
            b: base[p].id,
            n: 0,
            buyA: 0,
            buyB: 0,
            maps: 0,
            last: 0,
            era: 0,
            earlyA: 0,
            earlyB: 0,
            front: 0,
            frontA: 0,
            frontB: 0,
          });
          cell.n++;
          if (cell.last !== q.seed) {
            cell.maps++;
            cell.last = q.seed;
          }
          if (i === k) cell.buyA++;
          if (p === k) cell.buyB++;
          if (iEra === Math.max(era[i], era[p])) {
            cell.era++;
            if (i === k) cell.earlyA++;
            if (p === k) cell.earlyB++;
          }
          if (front) {
            cell.front++;
            if (i === k) cell.frontA++;
            if (p === k) cell.frontB++;
          }
        }
        if (category[a] !== types[r.unit]?.category) continue;
        const id = base[a].id;
        const box = (team[id] ??= start(id));
        box.n++;
        const pick = a === k;
        if (pick) box.ordered++;
        box.seeds.add(q.seed);
        if (era[a] === iEra) {
          box.early++;
          if (pick) box.earlyPicks++;
        }
        if (front) {
          box.foe++;
          if (pick) box.frontPicks++;
        }
        if (q.profile === 'works') {
          box.cityWorks++;
          if (pick) box.cityPicks++;
        }
      }
    }
  }
  for (const v of Object.values(team)) {
    v.maps = v.seeds.size;
    delete v.seeds;
  }
  return { pairs: all.filter(Boolean).map(({ last, ...row }) => row), team };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [p, q] = process.argv.slice(2);
  assert(p && q);
  const specs = careerSpecs();
  const classes = specs.filter((v, i) => !i || specs[i - 1].seed !== v.seed);
  assert.equal(new Set(classes.map((t) => t.seed)).size, classes.length);
  console.log(JSON.stringify(common(specs, (t) => [p, q].map((d) => read(resolve(d, t.id + '.json'))))));
}
