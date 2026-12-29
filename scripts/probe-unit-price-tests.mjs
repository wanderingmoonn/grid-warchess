/**
 * 价格/定位假设，只在演算用的局面拷贝内生效。候选之外的定义、对手、预算和地形都不变。
 * node --experimental-strip-types scripts/probe-unit-price-tests.mjs [兵种ID]
 */
import { strict as assert } from 'node:assert';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { byId, troops, playField } from './probe-unit-duels.mjs';
import { inspect } from './probe-unit-arena.mjs';

// 盗贼的甲回看调整前的价格。盗贼与狼人均已调过面板或价格，乙只单测接敌距离。
export const studies = [
  ['swordsman', 'anc_hoplite', 55, { atk: 18 }, '攻击 14 → 18', [100, 120, 165, 190, 220]],
  ['thief', 'scout', 85, { move: 4 }, '移动 3 → 4', [100, 140, 165, 200, 260]],
  ['werewolf', 'vampire', 200, { move: 4 }, '移动 3 → 4', [300, 420, 480, 620, 740]],
  ['cataphract', 'royal-cavalry', 180, { maxHp: 82 }, '生命 67 → 82', [280, 380, 460, 560, 680]],
  ['rune-guardian', 'paladin', 145, { maxHp: 60 }, '生命 50 → 60', [240, 300, 360, 450, 500]],
  ['royal-guard', 'clockwork-golem', 235, { move: 3 }, '移动 2 → 3', [300, 480, 540, 690, 790]],
  ['water-elemental', 'fire-elemental', 145, { move: 4 }, '移动 3 → 4', [200, 300, 360, 440, 500]],
  ['gp_sharpshooter', 'musketeer', 115, { range: 5 }, '射程 4 → 5', [180, 240, 290, 360, 440]],
  ['cnt_mlrs', 'cnt_sph', 450, { range: 9 }, '射程 8 → 9', [700, 930, 1100, 1400, 1600]],
];
const prices = Object.fromEntries(troops.map((t) => [t.id, inspect(t).price]));
export function design(id) {
  const [key, ref, cost, delta, title, budgets] = studies.find((t) => t[0] === id);
  const d = byId[key];
  const cases = [
    { label: '现行', unit: key, gold: prices[key] },
    { label: '甲', unit: key, gold: cost },
    { label: '乙', unit: key, gold: prices[key], candidate: { id: key, ...delta } },
    { label: '参照', unit: ref, gold: prices[ref] },
  ];
  const target = troops.filter(
    (t) =>
      t.id !== id &&
      t.id !== ref &&
      t.era === d.era &&
      !t.hero &&
      !t.armorFrame &&
      t.domain !== 'water' &&
      !t.flight &&
      t.layer !== 'air' &&
      t.atk > 0 &&
      prices[t.id] <= budgets[0] &&
      prices[t.id] >= prices[key] * 0.55,
  );
  return { id, key, ref, cost, delta, title, budgets, cases, targets: target.map((t) => t.id) };
}
export function simulate(id, target) {
  const { key, ref, cases, budgets } = design(id);
  const out = [];
  const memo = new Map();
  for (const budget of budgets) {
    const b = byId[target];
    const r = Math.min(4, Math.floor(budget / prices[target]));
    assert(r > 0);
    for (const row of cases) {
      const u = byId[row.unit];
      const l = Math.min(4, Math.floor(budget / row.gold));
      assert(l > 0);
      const cells = {};
      for (const mode of ['line', 'cover']) {
        const tag = [row.unit, row.candidate ? 'changed' : 'normal', l, r, mode].join('/');
        if (!memo.has(tag)) {
          const aFirst = playField(u, b, mode, { squad: { l, r }, candidate: row.candidate });
          const bFirst = playField(b, u, mode, { squad: { l: r, r: l }, candidate: row.candidate });
          assert(!aFirst.blocks && !bFirst.blocks);
          memo.set(tag, [aFirst.result, -bFirst.result || 0]);
        }
        cells[mode] = memo.get(tag);
      }
      out.push({
        id: key,
        target,
        budget,
        condition: row.label,
        unit: row.unit,
        gold: row.gold,
        l,
        r,
        paid: l * row.gold,
        enemy: r * prices[target],
        ...cells,
      });
    }
  }
  return out;
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const ids = process.argv[2] ? [process.argv[2]] : studies.map((t) => t[0]);
  for (const id of ids) {
    const plan = design(id);
    for (const target of plan.targets)
      console.log(JSON.stringify(process.argv[3] === 'sweep' ? priceSweep(id, target) : simulate(id, target)));
  }
}

// 检查选定的预算是否偏爱某个价格。固定人数后交锋结果相同，按人数缓存，再遍历每个整数预算。
// 各档共用相同对手，允许余钱，输出跨预算等权的敏感度，不把同一个场景重复计作独立试验。
export function priceSweep(id, target) {
  const { budgets, cases } = design(id);
  const start = budgets[0],
    end = budgets.at(-1),
    v = byId[target];
  const cache = new Map();
  const rows = [];
  const base = cases[0].gold,
    alternate = cases[1].gold;
  assert.notEqual(base, alternate);
  assert(Object.entries(cases[2].candidate).some(([k, v]) => k !== 'id' && byId[id][k] !== v));
  const step = base <= 100 ? 5 : base <= 300 ? 10 : 20;
  const probes = [];
  const direction = Math.sign(base - alternate);
  for (let i = 0; i < Math.abs(base - alternate); i += step)
    probes.push({ ...cases[0], gold: alternate + direction * i });
  probes.push(cases[0], cases[2], cases[3]);
  for (const x of probes) {
    const u = byId[x.unit];
    let won = 0,
      lost = 0,
      fair = 0,
      behind = 0,
      unspent = 0;
    for (let b = start; b <= end; b++) {
      const l = Math.min(4, Math.floor(b / x.gold)),
        r = Math.min(4, Math.floor(b / prices[target]));
      const tag = [x.unit, !!x.candidate, l, r].join('/');
      if (!cache.has(tag)) {
        const cells = [];
        for (const mode of ['line', 'cover']) {
          const m = playField(u, v, mode, { squad: { l, r }, candidate: x.candidate });
          const n = playField(v, u, mode, { squad: { l: r, r: l }, candidate: x.candidate });
          assert(!m.blocks && !n.blocks);
          cells.push([m.result, -n.result || 0]);
        }
        cache.set(tag, { l, r, cells });
      }
      unspent += b - l * x.gold;
      for (const rr of cache.get(tag).cells) {
        for (const s of rr) {
          won += Number(s > 0);
          lost += Number(s < 0);
        }
        fair += Number(Math.min(...rr) > 0);
        behind += Number(Math.max(...rr) < 0);
      }
    }
    const label = x.candidate
      ? '乙'
      : id !== x.unit
        ? '参照'
        : x.gold === base
          ? '现行'
          : x.gold === alternate
            ? '甲'
            : '试价';
    rows.push({
      id,
      target,
      label,
      unit: x.unit,
      gold: x.gold,
      start,
      end,
      won,
      lost,
      fair,
      behind,
      unspent,
      n: 4 * (end - start + 1),
    });
  }
  return { id, target, rows, compositions: cache.size, tests: cache.size * 4 };
}
