/**
 * 训练局按甲方视角输出两手赛果、预算可比性和条件逆转。一次只读一组，不必载入整张矩阵。
 * node --experimental-strip-types scripts/probe-unit-duels.mjs same 0 100 | node --experimental-strip-types scripts/probe-unit-summary.mjs
 * --store 目录：从 stdin 读取长局，核对已落地指令，分局保存到 games、replay（只新建文件）。
 * --usage 目录：按地图去重汇总可用样本。--switches 目录：列出各连续两批种子中每个兵种的首选换购局面。
 */
import { strict as assert } from 'node:assert';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { pathToFileURL } from 'node:url';
import { cases, troops } from './probe-unit-duels.mjs';
import { careerSpecs } from './probe-unit-careers.mjs';
import { replay } from './probe-unit-usage.mjs';
import { analyzeCampaigns } from './probe-unit-trends.mjs';
import { optionsFor, selectSwitches } from './probe-unit-switch.mjs';

const score = (s) => (s === '胜' ? 1 : s === '负' ? -1 : 0);
// 两场中任一未决、或两手胜负不一致，都不计该场景的双胜负。
export function classify(s, ratio) {
  assert.match(s, /^[胜平负]{16}$/u);
  assert(Number.isFinite(ratio) && ratio > 0 && ratio <= 1);
  const results = s.match(/../gu);
  const battle = results.map((pair) => (pair[0] === pair[1] ? score(pair[0]) : 0));
  const [close, far, cover, budget, line, skirmish, mist, rough] = battle;
  const eligible = ratio >= 0.85;
  const flip = (u, v) => u * v === -1;
  const singles = results.filter((_, i) => i !== 3);
  const stable = (winner) =>
    singles.filter((p) => p === winner + winner).length >= 4 &&
    !singles.join('').includes(winner === '胜' ? '负' : '胜') &&
    (close || far || line) &&
    (rough || mist || cover) &&
    (!eligible || budget !== -score(winner));
  return {
    eligible,
    strong: stable('胜') ? 1 : stable('负') ? -1 : 0,
    balanced: eligible ? budget : null,
    distance: flip(close, far),
    fog: flip(far, mist),
    land: flip(far, rough),
    combined: flip(far, cover),
    kite: flip(line, skirmish),
    mass: eligible && flip(line, budget),
    initiative: singles.includes('胜负'),
  };
}
export function duelSummary({ a, b, costs, battles }) {
  const s = cases
    .map((k) => {
      const rounds = battles[k];
      assert.equal(rounds.length, 2);
      return rounds
        .map(({ result, blocks }, i) => {
          assert(!blocks?.length, '有规则拒绝，先检查逐步记录');
          assert([-1, 0, 1].includes(result));
          return ['负', '平', '胜'][1 + (i ? -1 : 1) * result];
        })
        .join('');
    })
    .join('');
  const { l, r, L, R } = costs;
  return { a, b, l, r, L, R, s, ...classify(s, Math.min(L, R) / Math.max(L, R)) };
}

export function purchasing(groups) {
  const { all: a, group1: b, group2: c } = groups ?? {};
  const enough = a?.maps >= 20 && b?.maps >= 6 && c?.maps >= 6;
  if (!enough) return '地图不足';
  if (!a.bought) return '本轮零购';
  return a.picks / a.maps <= 0.05 && b.picks / b.maps <= 0.1 && c.picks / c.maps <= 0.1 ? '持续少用' : '有选用';
}

export function switchSamples(specs, load) {
  // careerSpecs 为每种组合预留连续 20 个种子编号，其中末尾 0 至 11 用于观察。每两批各取一次。
  const rows = [];
  for (const [series, block] of Object.entries(Object.groupBy(specs, (spec) => Math.floor((spec.seed % 20) / 2)))) {
    const best = new Map();
    for (const spec of block) {
      for (const r of optionsFor(...load(spec))) {
        const key = r.game + '|' + r.unit;
        if (!best.has(key) || best.get(key).score < r.score) best.set(key, r);
      }
    }
    for (const r of selectSwitches([...best.values()], 1)) rows.push({ ...r, series: Number(series) });
  }
  return rows;
}
async function run([cmd, dir]) {
  const dump = (row) => console.log(JSON.stringify(row));
  if (cmd === undefined) {
    for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity }))
      if (line.trim()) dump(duelSummary(JSON.parse(line)));
    return;
  }
  assert(dir && ['--store', '--usage', '--switches'].includes(cmd), '需要 --store、--usage 或 --switches 和一个文件夹');
  const specs = careerSpecs();
  const filenames = (spec) => ['games', 'replay'].map((folder) => resolve(dir, folder, spec.id + '.json'));
  if (cmd === '--store') {
    const known = new Set(specs.map((t) => t.id));
    for (const name of ['games', 'replay']) mkdirSync(resolve(dir, name), { recursive: true });
    for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
      if (!line.trim()) continue;
      const game = JSON.parse(line);
      assert(known.has(game.id), '无法识别的战役编号');
      const files = filenames(game);
      assert(!files.some(existsSync), '该局已有记录，请另选输出文件夹');
      const data = replay(game);
      for (const [i, row] of [game, data].entries()) writeFileSync(files[i], JSON.stringify(row), { flag: 'wx' });
      dump({ id: game.id, checked: data.checked, offers: data.offers.length });
    }
    return;
  }
  const available = specs.filter((s) => filenames(s).every((p) => existsSync(p)));
  assert(available.length > 0, '没有完整的对局和重放文件');
  const load = (s) => filenames(s).map((p) => JSON.parse(readFileSync(p, 'utf8')));
  if (cmd === '--switches') {
    for (const r of switchSamples(available, load)) dump(r);
    return;
  }
  const { totals, stats } = analyzeCampaigns(available, load);
  const units = troops.map((t) => {
    const groups = stats[t.id]?.groups;
    return { id: t.id, name: t.name, sample: purchasing(groups), ...groups?.all };
  });
  dump({ totals, units });
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  await run(process.argv.slice(2));
