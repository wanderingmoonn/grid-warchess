/**
 * 战役出场机会与合击。例：node --experimental-strip-types scripts/probe-unit-tactics.mjs arms 2 126001 tactic 22 river-h
 * 一行 JSON 一局。只在实际成交的同一时刻、同一产兵点换兵试购，避免把没钱/没有下水格算成冷门。
 */
import { strict as assert } from 'node:assert';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DEFAULT_CONFIG, createMatch } from '../src/core/setup.ts';
import { applyAction, cloneState, produceAt, recruitPriceOf } from '../src/core/rules.ts';
import { canPay } from '../src/core/resources.ts';
import { DEFAULT_BUDGET, aiActionKey, aiStallGuard, aiStepCap, aiProgressFingerprint } from '../src/core/ai-meta.ts';

const arms = ['era-arms', 'pack-contemporary'];
const joint = [...arms, 'naval', 'air'];
const mech = [...joint, 'armor-era7', 'armor-era8'];
export const profiles = {
  core: [],
  arms,
  joint,
  mech,
  fantasy: ['fantasy', 'pack-contemporary'],
  space: [...mech, 'space-age'],
  dao: ['cultivation', 'dark-turmoil'],
  works: ['city-works', 'pack-contemporary'],
  contain: ['containment'],
};
export function configOf({ profile, era, size, level, v2, first, style }) {
  assert(Object.hasOwn(profiles, profile) && ['advanced', 'tactic'].includes(level));
  return {
    ...DEFAULT_CONFIG,
    size,
    startEra: era,
    playerCount: 2,
    aiOpponent: true,
    aiLevel: level,
    aiBrain: 'script',
    aiSeats: ['A', 'B'],
    firstSide: first,
    mapStyle: style,
    expansionIds: [...DEFAULT_CONFIG.expansionIds, ...profiles[profile]],
    ...(v2 ? { campaignV2: true } : {}),
  };
}

function alternatives(s, a) {
  const producer = a.cityId
    ? { kind: 'city', city: s.cities.find((c) => c.id === a.cityId) }
    : { kind: 'camp', camp: s.units.find((u) => u.id === a.unitId) };
  const ids = [];
  for (const def of Object.values(s.unitTypes)) {
    if (!produceAt(s, producer, def).ok) continue;
    if (producer.kind === 'city' && !canPay(s.players[s.current], recruitPriceOf(s, s.current, def, producer).total))
      continue;
    const trial = { type: 'RECRUIT', unitType: def.id, ...(a.cityId ? { cityId: a.cityId } : { unitId: a.unitId }) };
    if (applyAction(s, trial, s.current).ok) ids.push(def.id);
  }
  assert(ids.includes(a.unitType), '实际产出的兵应通过同一时刻的试购');
  return ids;
}

const inc = (counts, k, v = 1) => {
  counts[k] = (counts[k] ?? 0) + v;
};
export async function loadAi(level, core) {
  const engine = level === 'advanced' ? 'ai-v3.ts' : 'ai.ts';
  const ai = await import(core ? pathToFileURL(resolve(core, engine)).href : '../src/core/' + engine);
  return ai.aiNextAction;
}

export async function play(spec, { oldCore, detail = false, onDecision, planning = false } = {}) {
  const { level, rounds, era, seed } = spec;
  const aiNextAction = await loadAi(level, oldCore);
  const config = spec.base ? { ...DEFAULT_CONFIG, startEra: era, aiLevel: level } : configOf(spec);
  let s = createMatch(config, seed);
  assert.equal(s.cities[0].era, era);
  const rec = {
    ...spec,
    available: {},
    purchased: {},
    spawned: {},
    direct: {},
    kills: {},
    damage: {},
    siege: {},
    siegeDamage: {},
    rejections: {},
    first: spec.first,
    stalls: 0,
    cap: 0,
    joint: 0,
    mixed: 0,
    finished: 0,
    moves: 0,
    orders: 0,
    buys: 0,
  };
  if (detail) Object.assign(rec, { actions: [], offers: [] });
  for (const u of s.units) inc(rec.spawned, u.type);
  while (!s.winner && (spec.base ? s.turn <= spec.turns : s.round <= rounds)) {
    const seen = new Map(),
      budget = { ...DEFAULT_BUDGET },
      rejected = new Set(),
      stall = aiStallGuard();
    const limit = aiStepCap(s);
    let i = 0;
    for (; i < limit && !s.winner; i++) {
      // 对照时在旧策略出手前复制。两个内核不能共享刚写入的计划。
      const copy = onDecision && cloneState(s);
      const a = aiNextAction(s, budget, rejected);
      if (!a || a.type === 'END_TURN') break;
      const r = applyAction(s, a, s.current);
      if (!r.ok) {
        inc(rec.rejections, a.type + '/' + (a.unitType ?? '') + '/' + r.reason);
        rejected.add(aiActionKey(a));
        continue;
      }
      onDecision?.(copy, a, { ...budget }, rec.orders + 1);
      if (detail) rec.actions.push({ ...a, by: s.current });
      rec.orders++;
      if (a.type === 'RECRUIT') {
        const ids = alternatives(s, a);
        for (const id of ids) inc(rec.available, id);
        inc(rec.purchased, a.unitType);
        if (detail) {
          // 仅行动指令不足以还原 AI 的驻防、攒钱和战术记忆。换购对照在这一手招募前恢复双方计划。
          const orders = planning
            ? structuredClone({ aiFocus: s.aiFocus, aiResMark: s.aiResMark, aiStale: s.aiStale })
            : undefined;
          rec.offers.push({ round: s.round, turn: s.turn, index: rec.actions.length, ids, ...(orders ? { orders } : {}) });
        }
        rec.buys++;
        budget.recruited++;
      }
      if (a.type === 'UPGRADE') budget.upgraded++;
      if (a.type === 'MOVE') rec.moves++;
      if (a.type === 'ATTACK' || a.type === 'SIEGE') {
        const u = s.units.find((t) => t.id === a.unitId);
        if (a.type === 'ATTACK') {
          const prey = s.units.find((t) => t.id === a.targetId);
          if (prey) {
            const left = r.state.units.find((t) => t.id === prey.id)?.hp ?? 0;
            inc(rec.direct, u.type);
            inc(rec.damage, u.type, Math.min(prey.hp, Math.max(0, prey.hp - left)));
            if (left <= 0) inc(rec.kills, u.type);
            const group = seen.get(prey.id) ?? new Map();
            group.set(u.id, u.type);
            seen.set(prey.id, group);
            if (left <= 0 && group.size >= 2) rec.finished++;
          }
        } else {
          inc(rec.siege, u.type);
          const wall = s.cities.find((c) => c.id === a.cityId);
          const after = r.state.cities.find((c) => c.id === a.cityId);
          if (wall) inc(rec.siegeDamage, u.type, Math.max(0, wall.hp - (!after || after.ruined ? 0 : after.hp)));
        }
      }
      s = r.state;
      if (stall.note(aiActionKey(a), aiProgressFingerprint(s))) {
        rec.stalls++;
        break;
      }
    }
    for (const group of seen.values()) {
      if (group.size >= 2) rec.joint++;
      if (new Set(group.values()).size >= 2) rec.mixed++;
    }
    if (i >= limit && !s.winner) rec.cap++;
    if (s.winner) break;
    const end = { type: 'END_TURN' },
      r = applyAction(s, end, s.current);
    assert(r.ok, r.reason);
    if (detail) rec.actions.push({ ...end, by: s.current });
    s = r.state;
  }
  return { ...rec, winner: s.winner ?? null, last: Math.min(rounds, s.round) };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (process.argv[2] === '--suite') {
    // 多进程复测时，各自选择一个从 0 开始的分片号。每一行都是独立的 JSON。
    const index = Number(process.argv[3] ?? 0),
      count = Number(process.argv[4] ?? 1);
    assert(Number.isInteger(count) && count > 0 && Number.isInteger(index) && index >= 0 && index < count);
    for (const [i, spec] of sampleSpecs().entries()) {
      if (i % count === index) console.log(JSON.stringify(await play(spec, { oldCore: process.argv[5] })));
    }
  } else {
    await oneGame();
  }
}

async function oneGame() {
  const [
    profile = 'arms',
    era = '2',
    seed = '126001',
    level = 'tactic',
    rounds = '22',
    style = 'river-h',
    first = 'A',
    rules = 'classic',
    size = '16',
    oldCore,
  ] = process.argv.slice(2);
  assert([era, seed, rounds, size].every((x) => Number.isSafeInteger(+x) && +x > 0));
  assert(['A', 'B'].includes(first) && ['classic', 'river'].includes(rules));
  console.log(
    JSON.stringify(
      await play(
        {
          profile,
          era: +era,
          size: +size,
          seed: +seed,
          level,
          rounds: +rounds,
          style,
          first,
          v2: rules === 'river',
        },
        { oldCore },
      ),
    ),
  );
}

/** 主样本 576 局。扩展观察另取 168 局，保留低样本和从未能招募的条目。 */
export function sampleSpecs() {
  const blocks = {
    core: [1, 2, 3, 4, 5],
    arms: [1, 2, 3, 4, 5, 6],
    joint: [2, 3, 4, 5, 6],
    mech: [7, 8],
    fantasy: [1, 2, 3, 4, 5, 6],
    dao: [1, 2, 3, 4, 5],
    works: [1, 2, 3, 4, 5, 6],
    space: [6, 7, 8],
    contain: [5],
  };
  const nav = ['isles', 'river', 'river-h', 'river-v'];
  const tasks = [];
  for (let j = 0; j < 4; j++)
    for (const first of ['A', 'B'])
      for (const v2 of [false, true]) {
        for (const level of ['tactic', 'advanced'])
          for (const [profile, eras] of Object.entries(blocks)) {
            const main = ['core', 'arms', 'joint', 'mech'].includes(profile);
            if (!main && (j >= 2 || v2 !== (j === 1))) continue;
            for (const era of eras) {
              const seed = 126101 + j;
              const style =
                profile === 'joint' || profile === 'mech' ? nav[j] : ['random', 'river-h', 'ridge', 'open'][j];
              const id = [profile, era, seed, level, first, v2 ? 'R' : 'C'].join('-');
              tasks.push({ profile, era, level, seed, size: 16, style, rounds: main ? 22 : 14, v2, first, id });
            }
          }
      }
  return tasks;
}
