/**
 * 对照三张发生地狱犬采购的河流地图。优先完整复现原行动，再仅替换指定的城购。
 * node --experimental-strip-types scripts/probe-unit-ford.mjs 对局文件夹
 */
import { strict as assert } from 'node:assert';
import { resolve } from 'node:path';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { start, replay } from './probe-unit-usage.mjs';
import { loadAi } from './probe-unit-tactics.mjs';
import { careerSpecs } from './probe-unit-careers.mjs';
import {
  applyAction,
  canMove,
  canAttack,
  reachableTiles,
  canStrike,
  unitInSightOf,
  distBetweenUnits,
} from '../src/core/rules.ts';
import { DEFAULT_BUDGET, aiStepCap, aiActionKey, aiProgressFingerprint, aiStallGuard } from '../src/core/ai-meta.ts';

export const fordGames = careerSpecs().filter((t) => [1272063, 1272070, 1272071].includes(t.seed));
export const plans = [
  { type: 'hellhound', kind: '原局' },
  { type: 'musketeer', kind: '火枪兵' },
  { type: 'mortar', kind: '臼炮' },
  { type: 'elf-archer', kind: '精灵弓手' },
  { type: 'musketeer', limit: 2, kind: '保留两只，其余火枪兵' },
];
function atEnd(s) {
  const own = s.current;
  const hounds = s.units.filter((t) => t.owner === own && t.type === 'hellhound');
  const enemy = s.units.filter((t) => t.owner !== own && ['A', 'B'].includes(t.owner) && unitInSightOf(s, own, t));
  const visits = [];
  for (const u of hounds) {
    const ready = canAttack(u);
    const free = canMove(u);
    const steps = free ? Array.from(reachableTiles(s, u).keys()) : [];
    const mightHit =
      ready &&
      enemy.some(
        (v) => canStrike(s, u, v) || steps.some((i) => canStrike(s, { ...u, x: i % s.w, y: Math.floor(i / s.w) }, v)),
      );
    visits.push({
      round: s.round,
      side: own,
      id: u.id,
      x: u.x,
      y: u.y,
      see: enemy.length,
      distance: Math.min(99, ...enemy.map((v) => distBetweenUnits(s, u, v))),
      ready,
      free,
      steps: steps.length,
      mightHit,
    });
  }
  return visits;
}
const net = (v, k) => Object.values(v).reduce((a, b) => a + (b[k] ?? 0), 0);
export async function playFord(game, plan) {
  let s = start(game);
  const ai = await loadAi(game.level);
  const own = { ...game, actions: [], offers: [] },
    visits = [];
  let intended = 0,
    substituted = 0,
    blocked = 0,
    purchases = 0;
  const base = plan.type === 'hellhound';
  const take = (a, r) => {
    const command = { ...a, by: s.current };
    if (base) assert.deepEqual(JSON.parse(JSON.stringify(command)), game.actions[own.actions.length]);
    if (a.type === 'RECRUIT') {
      own.offers.push({ index: own.actions.length + 1, turn: s.turn, round: s.round, ids: [a.unitType] });
      if (a.unitType === plan.type) purchases++;
    }
    own.actions.push(command);
    s = r.state;
  };
  while (!s.winner && s.round <= game.rounds) {
    const bad = new Set(),
      budget = { ...DEFAULT_BUDGET },
      guard = aiStallGuard();
    const limit = aiStepCap(s);
    for (let i = 0; i < limit && !s.winner; i++) {
      let a = ai(s, budget, bad);
      if (!a || a.type === 'END_TURN') break;
      if (a.type === 'RECRUIT' && a.unitType === 'hellhound' && a.cityId) {
        intended++;
        if (
          !base &&
          s.units.filter((u) => u.owner === s.current && u.type === 'hellhound').length >= (plan.limit ?? 0)
        ) {
          const alt = { ...a, unitType: plan.type };
          if (applyAction(s, alt, s.current).ok) {
            a = alt;
            substituted++;
          } else blocked++;
        }
      }
      const r = applyAction(s, a, s.current);
      if (!r.ok) {
        bad.add(aiActionKey(a));
        continue;
      }
      if (a.type === 'RECRUIT') budget.recruited++;
      if (a.type === 'UPGRADE') budget.upgraded++;
      take(a, r);
      if (guard.note(aiActionKey(a), aiProgressFingerprint(s))) break;
    }
    if (s.winner) break;
    if (base) visits.push(...atEnd(s));
    const a = { type: 'END_TURN' },
      r = applyAction(s, a, s.current);
    assert(r.ok, r.reason);
    take(a, r);
  }
  if (base) assert.equal(own.actions.length, game.actions.length);
  own.last = Math.min(s.round, game.rounds);
  own.winner = s.winner ?? null;
  const data = replay(own),
    b = data.byPurchase,
    enemyDamage = net(data.byType, 'dealt'),
    castle = net(data.byType, 'wall');
  const source = b[plan.type] ?? {},
    hounds = b.hellhound ?? {};
  return {
    game: game.id,
    plan: plan.kind,
    type: plan.type,
    limit: plan.limit,
    base,
    winner: own.winner,
    last: own.last,
    orders: own.actions.length,
    intended,
    substituted,
    blocked,
    purchases,
    contact: source.contact ?? 0,
    damage: (source.dealt ?? 0) + (source.wall ?? 0),
    hounds: hounds.bought ?? 0,
    hits: hounds.contact ?? 0,
    spend: hounds.spend ?? 0,
    remaining: hounds.onBoard ?? 0,
    enemyDamage,
    castle,
    visits,
  };
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  for (const s of fordGames) {
    const game = JSON.parse(readFileSync(resolve(process.argv[2], s.id + '.json'), 'utf8'));
    for (const plan of plans) console.log(JSON.stringify(await playFord(game, plan)));
  }
}
