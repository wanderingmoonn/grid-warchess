/**
 * 在真实招募时刻换一手，后续两方照常行动。先让原购买续打并逐步核对记录，再用相同难度、地图和预算试替购。
 * 输入为 probe-unit-careers.mjs 的一行。
 * Get-Content -Raw -Encoding utf8 单场.json | node --experimental-strip-types scripts/probe-unit-switch.mjs 动作序号(从1数) 候选兵ID [试验移动力]
 * 可选的移动力仅替换换购分支中的单位定义。场上已有同型兵时不做试验，途中再次招募同型兵则单独计数。
 */
import { strict as assert } from 'node:assert';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { text } from 'node:stream/consumers';
import { createMatch } from '../src/core/setup.ts';
import { applyAction, startDamageLedger, drainDamageLedger, unitIncomeAt } from '../src/core/rules.ts';
import { DEFAULT_BUDGET, aiStepCap, aiActionKey, aiProgressFingerprint, aiStallGuard } from '../src/core/ai-meta.ts';
import { configOf, loadAi } from './probe-unit-tactics.mjs';
import { defs, inspect } from './probe-unit-arena.mjs';
import { damageBudget } from './probe-unit-usage.mjs';

const types = Object.fromEntries(defs.map((t) => [t.id, t]));
const half = (n) => Math.round(n * 10) / 10;
const price = Object.fromEntries(
  defs
    .filter((t) => !t.summonedOnly && !t.legacy && !t.campOnly && t.category !== 'building')
    .map((d) => [d.id, inspect(d).price]),
);
const category = (id) => types[id]?.category;
const band = (id) =>
  types[id].domain === 'water' ? 'sea' : types[id].flight || types[id].layer === 'air' ? 'air' : 'land';
const netWalls = (s, p) =>
  s.cities.reduce((v, t) => (!t.ruined && ['A', 'B'].includes(t.owner) ? v + (t.owner === p ? 1 : -1) * t.hp : v), 0);
const netCount = (s, p) =>
  s.cities.reduce((v, t) => (!t.ruined && ['A', 'B'].includes(t.owner) ? v + (t.owner === p ? 1 : -1) : v), 0);

// 每兵每张图至多一个局面；同图的四种规则/难度中轮换取样。先约束职业，再选择同战场、同代、价格接近和有来敌的购买。
export function optionsFor(game, observed) {
  const out = [];
  assert.equal(observed.id, game.id);
  for (const [j, info] of observed.offers.entries()) {
    const original = info.unit;
    if (!info.id || !price[original] || !info.city || (!game.winner && info.round + 6 > game.rounds)) continue;
    const offer = game.offers[j];
    assert.equal(info.i, offer.index);
    for (const id of offer.ids) {
      if (id === original || !price[id] || category(id) !== category(original)) continue;
      const same = band(id) === band(original);
      const ratio = Math.min(price[id], info.cost) / Math.max(price[id], info.cost);
      const recent = types[id].era === info.era;
      const facing = info.dist != null;
      const score =
        10 * Number(same) +
        5 * Number(recent) +
        4 * Number(facing) +
        2 * ratio +
        (types[original].era === types[id].era ? 1 : 0) +
        (info.dist == null ? 0 : (9 - info.dist) * 0.1);
      out.push({
        game: game.id,
        seed: game.seed,
        level: game.level,
        v2: game.v2,
        group: game.group,
        i: info.i,
        era: info.era,
        round: info.round,
        unit: id,
        original,
        side: info.side,
        facing,
        near: info.near,
        same,
        ratio,
        score,
      });
    }
  }
  return out;
}

export function selectSwitches(options, perType = 12) {
  const picks = [];
  for (const arr of Object.values(Object.groupBy(options, (v) => v.unit))) {
    const available = new Map();
    for (const r of arr) {
      const key = r.game;
      if (!available.has(key) || available.get(key).score < r.score) available.set(key, r);
    }
    const used = new Set();
    const counts = {};
    for (let j = 0; j < perType; j++) {
      let best,
        score = -Infinity;
      for (const r of available.values()) {
        if (used.has(r.seed)) continue;
        const cell = [r.group, r.v2, r.level].join('/');
        const value =
          r.score - 2.25 * (counts[cell] ?? 0) - 1.5 * (counts[r.group] ?? 0) - 0.25 * (counts[r.original] ?? 0);
        if (value > score || (value === score && r.game < best.game)) {
          best = r;
          score = value;
        }
      }
      if (!best) break;
      used.add(best.seed);
      for (const k of [best.group, [best.group, best.v2, best.level].join('/'), best.original])
        counts[k] = (counts[k] ?? 0) + 1;
      picks.push(best);
    }
  }
  return picks;
}
const count = (budget, a) => {
  if (a.type === 'UPGRADE') budget.upgraded++;
  if (a.type === 'RECRUIT') budget.recruited++;
};

export function purchasePrefix(game, index) {
  let s = createMatch(configOf(game), game.seed);
  let budget = { ...DEFAULT_BUDGET };
  for (const { by, ...a } of game.actions.slice(0, index - 1)) {
    const r = applyAction(s, a, by);
    assert(r.ok, r.reason);
    s = r.state;
    count(budget, a);
    if (a.type === 'END_TURN') budget = { ...DEFAULT_BUDGET };
  }
  return { s, budget };
}

function continueFrom(game, index, entry, unit, ai, horizon, verify, move) {
  let s = entry.s;
  if (move != null) {
    assert(Number.isSafeInteger(move) && move >= 1, '试验移动力须为正整数');
    assert(!s.units.some((t) => t.type === unit), '场上已有同型单位，无法只测这次换购');
    s = { ...s, unitTypes: { ...s.unitTypes, [unit]: { ...s.unitTypes[unit], move } } };
  }
  const side = s.current;
  const other = side === 'A' ? 'B' : 'A';
  const { by, ...buy } = game.actions[index - 1];
  assert.equal(by, side);
  let budget = { ...entry.budget },
    bad = new Set(),
    stall = aiStallGuard(),
    steps = 0,
    limit = aiStepCap(s),
    at = index - 1;
  const score = {
    unit,
    exits: 0,
    turns: 0,
    first: null,
    moves: 0,
    attacks: 0,
    damage: 0,
    wall: 0,
    absorbed: 0,
    eliminated: 0,
    special: 0,
    income: 0,
    spent: 0,
    actions: 0,
    blocked: 0,
    stalls: 0,
    teamDamage: 0,
    incoming: 0,
  };
  if (move != null) Object.assign(score, { move, extraRecruits: 0 });
  const endTurn = entry.s.turn + 2 * horizon;
  let id;
  function act(a, required) {
    // 在 aiNextAction 之后才开始记账，以免把候选动作的试算当成真伤害。
    startDamageLedger();
    const r = applyAction(s, a, s.current);
    const ledger = drainDamageLedger();
    if (!r.ok) {
      assert(!required, r.reason);
      score.blocked++;
      bad.add(aiActionKey(a));
      return false;
    }
    if (verify) {
      const move = JSON.parse(JSON.stringify({ ...a, by: s.current }));
      assert.deepEqual(move, game.actions[at], game.id + ' #' + (at + 1) + ' 原方案未复现');
      at++;
    }
    const next = r.state;
    const find = (x) => s.units.find((t) => t.id === x) ?? next.units.find((t) => t.id === x);
    if (move != null && id && a.type === 'RECRUIT' && a.unitType === unit) score.extraRecruits++;
    if (!id) {
      const newborn = next.units.find(
        (t) => t.owner === side && t.type === unit && !s.units.some((o) => o.id === t.id),
      );
      assert(newborn, unit + ' 没有出现在出生格');
      id = newborn.id;
      score.spent = s.players[side].gold - next.players[side].gold;
    }
    score.actions++;
    count(budget, a);
    if (a.unitId === id) {
      if (a.type === 'MOVE') score.moves++;
      else if (['SIEGE', 'ATTACK'].includes(a.type)) score.attacks++;
      else score.special++;
    }
    const actual = damageBudget();
    for (const ev of ledger) {
      const src = find(ev.srcId),
        dst = find(ev.dstId) ?? s.cities.find((t) => t.id === ev.dstId);
      if (!src || !dst || src.owner === dst.owner) continue;
      const value = actual(dst, ev.amount);
      if (src.owner === side && dst.owner === other) score.teamDamage += value;
      if (src.owner === other && dst.owner === side) score.incoming += value;
      if (ev.dstId === id) score.absorbed += value;
      if (ev.srcId === id && value > 0) {
        if (score.first === null) score.first = Math.ceil((s.turn - entry.s.turn) / 2);
        if (ev.dstType === '__city__') score.wall += value;
        else {
          score.damage += value;
          if (ev.lethal && !next.units.some((t) => t.id === ev.dstId)) score.eliminated++;
        }
      }
    }
    if (a.type === 'END_TURN') {
      budget = { ...DEFAULT_BUDGET };
      bad = new Set();
      stall = aiStallGuard();
      steps = 0;
      limit = aiStepCap(next);
      if (next.current === side) {
        const u = next.units.find((t) => t.id === id);
        if (u) {
          score.turns++;
          if (category(unit) === 'economy') score.income += unitIncomeAt(next, u, u.x, u.y);
        }
      }
    }
    s = next;
    return true;
  }
  act({ ...buy, unitType: unit }, true);
  while (!s.winner && s.turn <= endTurn) {
    const a = steps++ < limit ? ai(s, budget, bad) : null;
    if (!a || a.type === 'END_TURN') {
      act({ type: 'END_TURN' }, true);
      continue;
    }
    if (act(a, false) && !s.winner && stall.note(aiActionKey(a), aiProgressFingerprint(s))) {
      score.stalls++;
      act({ type: 'END_TURN' }, true);
    }
  }
  score.exits = Number(!s.units.some((t) => t.id === id));
  score.walls = netWalls(s, side) - netWalls(entry.s, side);
  score.cities = netCount(s, side) - netCount(entry.s, side);
  score.result = s.winner === side ? 1 : s.winner === other ? -1 : 0;
  score.gold = s.players[side].gold;
  score.direct = score.wall + score.damage;
  score.per100 = score.spent ? half((score.direct * 100) / score.spent) : null;
  score.margin = score.teamDamage - score.incoming;
  score.through = s.turn - entry.s.turn;
  return score;
}

export async function trySwitch(game, index, unit, { horizon = 5, move } = {}) {
  const row = game.offers.find((t) => t.index === index);
  assert(row?.ids.includes(unit));
  const ai = await loadAi(game.level);
  const entry = purchasePrefix(game, index);
  assert(row.orders, '换购对照需要原购买时的 AI 计划');
  Object.assign(entry.s, structuredClone(row.orders));
  const original = game.actions[index - 1].unitType;
  const current = continueFrom(game, index, entry, original, ai, horizon, true);
  const trial = continueFrom(game, index, entry, unit, ai, horizon, false, move);
  return { current, trial };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const game = JSON.parse(await text(process.stdin));
  const move = process.argv[4] == null ? undefined : Number(process.argv[4]);
  console.log(JSON.stringify(await trySwitch(game, +process.argv[2], process.argv[3], { move })));
}
