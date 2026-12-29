/**
 * 装甲与聚变时代的实装对手矩阵。真实装配后保留武器、护甲与附加生命。
 * node --experimental-strip-types scripts/probe-unit-armor-grid.mjs [分片号 总片数]
 * 补给设施已备，编队比较边际费用。每台后置独立电源。手动技能另计。
 */
import { strict as assert } from 'node:assert';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { designs, assemble } from './probe-unit-equipment.mjs';
import { MODULES, resolveArmorWeapon, armorRangeBonus, weaponsOf } from '../src/core/armor.ts';
import { strikeDistance, unitLayer } from '../src/core/rules.ts';
import { byId, playField, squads } from './probe-unit-duels.mjs';

export const builds = Object.entries(designs)
  .flatMap(([frame, presets]) => [
    { frame, ids: [], label: '裸机' },
    ...Object.values(MODULES)
      .filter((m) => m.weapon)
      .map((m) => ({ frame, ids: [m.id], label: m.name })),
    ...presets.map(([label, ids]) => ({ frame, ids: ids.split(' '), label })),
  ])
  .map((opt) => {
    const d = byId[opt.frame];
    const applied = assemble(d, opt.ids);
    if (applied.reason) return null;
    assert(applied.kit.energy.headroom >= 0);
    if (opt.ids.length) assert(weaponsOf(applied.mounted).length);
    return { ...opt, key: [opt.frame, ...opt.ids].join('+'), applied, d };
  })
  .filter(Boolean);

export const matrixPairs = builds.flatMap((a, i) => builds.slice(i + 1).map((b) => [a, b]));
export function choose(s, u, targets) {
  if (!s.unitTypes[u.type].armorFrame) return { target: targets[0] };
  for (const target of targets) {
    const dist = strikeDistance(s, u, target),
      layer = unitLayer(s, target);
    const fits = (w) =>
      (w.targets == null || w.targets === 'both' || w.targets === layer) && dist <= w.range + armorRangeBonus(u);
    const pick = resolveArmorWeapon(s, u, undefined, s.turn, fits);
    if (pick.kind === 'weapon') return { target, weapon: pick.moduleId };
    if (dist <= 1 && resolveArmorWeapon(s, u, undefined, s.turn).kind === 'ram') return { target };
  }
  return null;
}
const duel = (a, b, mode) => {
  const opts = { kitA: a.applied, kitB: b.applied, priceA: a.applied.kit.add, priceB: b.applied.kit.add, choose };
  const r = playField(a.d, b.d, mode, opts);
  assert(!r.blocks, JSON.stringify([a.key, b.key, mode, r.blocks]));
  return { result: r.result, turns: r.turns, shots: r.shots };
};
export function gridPair([a, b]) {
  const sq = squads(a.d, b.d, a.applied.kit.add, b.applied.kit.add);
  const result = { a: a.key, b: b.key, sq };
  for (const mode of ['close', 'far', 'budget']) {
    const x = duel(a, b, mode),
      y = duel(b, a, mode);
    result[mode] = [x.result, -y.result || 0];
    result[mode + 'Shots'] = [x.shots, y.shots.toReversed()];
  }
  return result;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const part = Number(process.argv[2] ?? 0),
    total = Number(process.argv[3] ?? 1);
  for (const [i, pair] of matrixPairs.entries()) {
    if (i % total === part) console.log(JSON.stringify(gridPair(pair)));
  }
}
