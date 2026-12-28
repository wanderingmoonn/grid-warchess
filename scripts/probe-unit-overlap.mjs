/**
 * 逐时代重放同一临海城市的每一种城购方案，检查同价或更低价的全维覆盖。
 * node --experimental-strip-types scripts/probe-unit-overlap.mjs
 * "同构"还要求技能、特性、载具、天赋等规则字段相同。不会把毒、魔法、运送能力合并成虚拟伤害。
 */
import { strict as assert } from 'node:assert';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { applyAction, cloneState, recruitPriceOf } from '../src/core/rules.ts';
import { arena, place, packs } from './probe-unit-arena.mjs';
import { troops } from './probe-unit-duels.mjs';
const features = ['maxHp', 'atk', 'armor', 'range', 'move', 'vision', 'burst', 'splash'];
const excluded = new Set(['id', 'short', 'name', 'era', 'cost', 'requiresPack', 'unlockCost', ...features]);
const traits = (d) =>
  JSON.stringify(
    Object.fromEntries(
      Object.entries(d)
        .filter(([k]) => !excluded.has(k))
        .sort(([k], [l]) => k.localeCompare(l)),
    ),
  );
const value = (d, key) => d[key] ?? (key === 'burst' ? 1 : 0);
export function marketAt(age, works = false) {
  const extra = works ? ['city-works'] : ['fantasy', 'cultivation', 'space-age'];
  const s = cloneState(arena(age, 'mech', false, extra));
  s.players.A.gold = 100000;
  s.players.A.res = { ...s.players.A.res, food: 100000, material: 100000, 'spirit-stone': 100000 };
  place(s, 'militia', 'B', 18, 17);
  if (age >= 7) place(s, 'armor_coal', 'A', 12, 12);
  const city = s.cities[0];
  for (let y = 0; y < 7; y++)
    for (let x = city.x + city.size; x < 8; x++) s.tiles[y * s.w + x] = { terrain: 'water', cityId: null };
  const trial = [];
  for (const a of troops) {
    const d = s.unitTypes[a.id];
    if (!d) continue;
    const q = recruitPriceOf(s, 'A', d, { kind: 'city', city });
    const r = applyAction(s, { type: 'RECRUIT', unitType: d.id, cityId: city.id });
    const row = { id: d.id, age, works, ok: r.ok, total: q.total };
    if (r.ok) {
      assert(r.state.units.some((u) => u.owner === 'A' && u.type === d.id));
      row.gold = s.players.A.gold - r.state.players.A.gold;
      assert.equal(row.gold, q.gold);
    } else row.reason = r.reason;
    trial.push(row);
  }
  const rows = trial.filter((v) => v.ok);
  const covered = [];
  for (const a of rows)
    for (const b of rows) {
      if (a.id === b.id) continue;
      const u = s.unitTypes[a.id],
        v = s.unitTypes[b.id];
      if (u.armorFrame || v.armorFrame || v.domain !== u.domain || v.layer !== u.layer || !!u.flight !== !!v.flight)
        continue;
      const currency = [...new Set([...Object.keys(a.total), ...Object.keys(b.total)])];
      if (!currency.every((k) => (b.total[k] ?? 0) <= (a.total[k] ?? 0))) continue;
      if (!features.every((k) => value(v, k) >= value(u, k))) continue;
      const costAdv = currency.filter((k) => (b.total[k] ?? 0) < (a.total[k] ?? 0));
      const adj = features.filter((k) => value(v, k) > value(u, k));
      const full = traits(u) === traits(v);
      covered.push({
        id: a.id,
        by: b.id,
        costAdv,
        adj,
        full,
        equal: !costAdv.length && !adj.length,
        samePack: (packs[u.id] ?? 'core') === (packs[v.id] ?? 'core'),
        later: v.era > u.era,
      });
    }
  return { age, works, trial, covered };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const rows = [];
  for (const works of [false, true]) for (let i = 1; i <= 8; i++) rows.push(marketAt(i, works));
  console.log(JSON.stringify(rows));
}
