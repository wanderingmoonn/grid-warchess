/** 对已经生成的双高级 AI 战报做单次选择对照，不改游戏 AI。 */
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { applyAction } from '../src/core/rules.ts';
import { buildReplay } from '../src/core/replay-file.ts';
import { finishGame, probeHome } from './lib/campaign-run.mjs';

const [dir, out, ...names] = process.argv.slice(2);
if(!names.length) throw Error('指定战报目录、输出目录与种子-先手，例如 121611-A');
fs.mkdirSync(out,{recursive:true});
for(const key of names) {
  assert.match(key,/^\d+-[AB]$/);
  const original=JSON.parse(fs.readFileSync(join(dir,key+'.json'),'utf8'));
  const result=buildReplay(original);
  assert.ok(result.ok && result.session.finalMatches && !result.session.stopReason);
  const {session}=result;
  assert.deepEqual(original.aiSides,['A','B']);
  assert.equal(original.ai.level,'advanced');
  let first, idx=0;
  for(;idx<session.applied;idx++) {
    const s=session.stateAt(idx);
    const city=s.cities.find(c=>c.ruined);
    if(city && !first) first={id:city.id,owner:city.formerOwner};
    if(first && s.current===first.owner) break;
  }
  assert.ok(first && idx<session.applied,key);
  let s=session.stateAt(idx);
  const probe=probeHome(s,first.id);
  assert.ok(probe.choice && probe.cash>=probe.price,key);
  const actions=session.actions.slice(0,idx);
  const turn=s.turn;
  for(const action of probe.choice) {
    const r=applyAction(s,action);
    assert.ok(r.ok,r.reason);
    actions.push({...action,by:s.current});
    s=r.state;
  }
  assert.equal(s.cities.find(c=>c.id===first.id).owner,first.owner);
  const alt=finishGame(s,actions);
  const check=buildReplay(alt);
  assert.ok(check.ok && check.session.finalMatches && check.session.applied===actions.length);
  assert.deepEqual(actions.slice(0,idx),original.actions.slice(0,idx));
  fs.writeFileSync(join(out,key+'.json'),JSON.stringify(alt),{flag:'wx'});
  console.log(key,turn,idx,first.owner,original.winner,alt.winner,alt.turns);
}
