/**
 * 旧版负责推进棋局，新版只在相同位置给出下一手。对换先手的位置分别续走到本轮结束。
 * node --experimental-strip-types scripts/probe-turn-choices.mjs ../prior/src/core [分片号 总片数]
 * 输出每局一行 JSON。分片从 0 开始。两版必须使用相同的战斗和经济规则。
 */
import assert from 'node:assert/strict';
import { isDeepStrictEqual } from 'node:util';
import { loadAi, play, sampleSpecs } from './probe-unit-tactics.mjs';
import { playerView } from '../src/core/fog.ts';
import { aiStepCap } from '../src/core/ai-meta.ts';
import { applyAction, canStrike, cloneState, computeDamage, isArmed, sameTeam } from '../src/core/rules.ts';

const oldCore = process.argv[2];
assert(oldCore, '传入用于对照的旧版 src/core 路径');
const index = Number(process.argv[3] ?? 0);
const count = Number(process.argv[4] ?? 1);
assert(Number.isInteger(count) && count > 0 && Number.isInteger(index) && index >= 0 && index < count);
const unit = (s, id) => s.units.find((u) => u.id === id);
const hp = (s, id) => unit(s, id)?.hp ?? 0;
function execute(s, a) {
  const r = applyAction(s, a);
  assert(r.ok, JSON.stringify(a) + ' ' + r.reason);
  return r.state;
}

function purchase(s, a) {
  const v = playerView(s, s.current, false, s.config.aiVision !== false).state;
  const next = execute(s, a);
  const added = next.units.find((u) => u.type === a.unitType && !unit(s, u.id));
  assert(added?.acted, '新兵在本轮不能出手');
  const inRange = v.units
    .filter(
      (u) =>
        u.hp > 0 &&
        !sameTeam(v, v.current, u.owner) &&
        v.unitTypes[u.type]?.category === 'combat' &&
        isArmed(v, u) &&
        canStrike(v, added, u) &&
        computeDamage(v, added, u) > 0,
    )
    .map((u) => u.type);
  return { type: added.type, cost: s.players[s.current].gold - next.players[s.current].gold, inRange };
}

function attack(s, ai, budget, first, a, b) {
  let state = cloneState(s);
  const actions = [];
  let immediate;
  const limit = aiStepCap(state);
  while (state.current === s.current && !state.winner) {
    const act = actions.length ? ai(state, budget) : first;
    if (!act || act.type === 'END_TURN') break;
    assert(actions.length < limit, '续走触及单回合行动上限');
    state = execute(state, act);
    if (!actions.length) immediate = hp(s, first.unitId) - hp(state, first.unitId);
    if (act.type === 'RECRUIT') budget.recruited++;
    if (act.type === 'UPGRADE') budget.upgraded++;
    actions.push(act);
  }
  const focus = (x) => x.targetId === a.targetId;
  const alt = actions.find((x) => x.unitId === a.unitId && ['ATTACK', 'SIEGE'].includes(x.type) && !focus(x));
  const lost = (id) => hp(s, id) - hp(state, id);
  return {
    immediate,
    left: hp(state, a.targetId),
    follow: actions.findIndex((x, i) => i > 0 && focus(x)),
    hurt: lost(a.unitId) + lost(b.unitId),
    alt: !!alt,
    via: actions.filter(focus).map((x) => unit(s, x.unitId)?.type),
  };
}

const trials = [];
for (const level of ['tactic', 'advanced']) {
  for (let i = 0; i < 12; i++)
    trials.push({ id: 'base-' + level + '-' + i, base: true, era: 2, turns: 100, level, seed: 126331 + i });
}
trials.push(
  ...sampleSpecs().filter(
    (t) =>
      ['arms', 'joint', 'mech'].includes(t.profile) &&
      t.first === 'A' &&
      ((t.seed === 126101 && !t.v2) || (t.seed === 126102 && t.v2)),
  ),
);
for (const [i, spec] of trials.entries()) {
  if (i % count !== index) continue;
  const prior = await loadAi(spec.level, oldCore);
  const current = await loadAi(spec.level);
  const changes = [];
  const result = await play(spec, {
    oldCore,
    onDecision(s, a, budget, step) {
      const b = current(cloneState(s), { ...budget });
      if (isDeepStrictEqual(a, b)) return;
      const row = { key: spec.id + '~' + step, round: s.round, current: s.current, a, b };
      if (a.type === 'RECRUIT' && b?.type === 'RECRUIT') {
        changes.push({ ...row, kind: 'buy', old: purchase(s, a), now: purchase(s, b) });
      } else if (a.type === 'ATTACK' && b?.type === 'ATTACK' && a.targetId === b.targetId) {
        const kind = hp(execute(s, a), a.targetId) ? 'pair' : 'save';
        changes.push({
          ...row,
          kind,
          old: attack(s, prior, { ...budget }, a, a, b),
          now: attack(s, current, { ...budget }, b, a, b),
        });
      } else {
        changes.push({ ...row, kind: 'other' });
      }
    },
  });
  assert.deepEqual(result.rejections, {});
  assert(!result.stalls && !result.cap);
  console.log(JSON.stringify({ id: spec.id, orders: result.orders, changes }));
}
