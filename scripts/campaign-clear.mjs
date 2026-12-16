/** 在同一组立即重建回放上，分别试验原地优先清敌和守城反攻开关，观察两次敌方行动。 */
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { applyAction, attackableTargets, previewAttack } from '../src/core/rules.ts';
import { buildReplay } from '../src/core/replay-file.ts';
import { finishGame } from './lib/campaign-run.mjs';

const args = process.argv.slice(2);
const full = args.includes('--full');
const [input, output, mode = 'clear', ...names] = args.filter(x => x !== '--full');
if (!input || !output) throw Error('指定立即重建回放目录与结果目录');
assert.ok(['clear', 'fortified'].includes(mode));
fs.mkdirSync(output, { recursive: true });

function replay(report) {
  const result = buildReplay(report);
  assert.ok(result.ok && result.session.finalMatches && !result.session.stopReason);
  assert.equal(result.session.applied, report.actions.length);
  assert.deepEqual(result.session.warnings, []);
  return result.session;
}

// 不调动重建者，不花金币，只考虑规则允许、当前可见且已在攻击范围内的目标。
// 优先本次可击倒，再按造成伤害、承受反击排序。相同时沿用当前单位顺序。
function nextHit(s, targets, builder) {
  const choices = [];
  for (const u of s.units) {
    if (u.owner !== s.current || u.id === builder) continue;
    for (const target of attackableTargets(s, u)) {
      if (!targets.has(target.id)) continue;
      const d = previewAttack(s, u, target);
      choices.push({
        action: { type: 'ATTACK', unitId: u.id, targetId: target.id },
        lethal: d.toDefender >= target.hp, damage: d.toDefender, counter: d.toAttacker,
      });
    }
  }
  return choices.sort((a,b) => Number(b.lethal) - Number(a.lethal) ||
    b.damage - a.damage || a.counter - b.counter)[0]?.action;
}

function checkLoss(session, start, cityId, lastTurn) {
  for (let i = start; i < session.applied; i++) {
    const s = session.stateAt(i + 1);
    if (s.turn > lastTurn) break;
    if (s.cities.find(c => c.id === cityId).ruined) return s.turn;
  }
  return null;
}

const list = names.length ? names : fs.readdirSync(input).filter(f => f.endsWith('.json')).map(f => f.slice(0,-5));
for (const id of list) {
  assert.match(id, /^\d+-[AB]$/);
  const report = JSON.parse(fs.readFileSync(join(input, id+'.json'), 'utf8'));
  assert.deepEqual(report.aiSides, ['A','B']);
  assert.equal(report.ai.level, 'advanced');
  const baseline = replay(report);
  const i = report.actions.findIndex(a => a.type === 'REBUILD');
  assert.ok(i >= 2 && report.actions[i-2].type === 'END_TURN');
  const init = i-1, {cityId, unitId} = report.actions[i];
  assert.ok(report.actions[init].type === 'MOVE' && report.actions[init].unitId === unitId);
  let s = baseline.stateAt(init);
  const turn = s.turn, owner = s.current, limit = turn+3;
  const targets = new Set();
  for (let k = init-2; k >= 0 && report.actions[k].type !== 'END_TURN'; k--) {
    const a = report.actions[k];
    if (a.type === 'SIEGE' && a.cityId === cityId) targets.add(a.unitId);
  }
  assert.ok(targets.size);
  const actions = report.actions.slice(0, init);
  function play(a) {
    const result = applyAction(s, a);
    assert.ok(result.ok, result.reason);
    actions.push({...a, by:s.current});
    s = result.state;
  }
  if (mode === 'clear') {
    for (let a; (a = nextHit(s, targets, unitId)); ) play(a);
  } else {
    // 本局首次重建之前，新开关不改变任何动作。用试验配置从头重放到同一手。
    const prefix = replay({...report, config:{...report.config, fortifiedRebuild:true},
      winner:null, turns:turn, actions:actions.slice()});
    s = prefix.finalState;
    assert.equal(s.config.fortifiedRebuild, true);
    assert.deepEqual(s.cities, baseline.stateAt(init).cities);
    assert.deepEqual(s.units, baseline.stateAt(init).units);
    assert.deepEqual(s.players, baseline.stateAt(init).players);
  }
  const hits = actions.length-init;
  const killed = [...targets].filter(t => baseline.stateAt(init).units.some(u => u.id === t) &&
    !s.units.some(u => u.id === t)).length;
  const before = checkLoss(baseline, i+1, cityId, limit);
  let after = before;
  let hp;
  if (hits || mode === 'fortified') {
    play(report.actions[init]);
    play(report.actions[i]);
    assert.equal(s.cities.find(c => c.id === cityId).owner, owner);
    hp = s.cities.find(c => c.id === cityId).hp;
    if (mode === 'fortified') assert.ok(hp > baseline.stateAt(i+1).cities.find(c => c.id === cityId).hp);
    const trial = finishGame(s, actions, full ? 200 : limit);
    const test = replay(trial);
    assert.deepEqual(trial.actions.slice(0, init), report.actions.slice(0, init));
    after = checkLoss(test, i+1+hits, cityId, limit);
    fs.writeFileSync(join(output, id+'.json'), JSON.stringify(trial), {flag:'wx'});
  }
  const record = {id, turn, owner, hp, targets:targets.size, hits, killed, before, after};
  fs.writeFileSync(join(output, id+'.result'), JSON.stringify(record), {flag:'wx'});
  console.log(id, turn, hits, killed, before, after);
}
