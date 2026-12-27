/** 生成同图双人、对电脑开局，另可从已有战报提取指定方的演练起点。 */
import fs from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { DEFAULT_CONFIG, createMatch } from '../src/core/setup.ts';
import { buildReplay } from '../src/core/replay-file.ts';
import { exportMatch, importMatch } from '../src/storage/save.ts';

const [dir, out, seedText='121611'] = process.argv.slice(2);
const seed=Number(seedText);
assert.ok(dir && out && Number.isSafeInteger(seed));
fs.mkdirSync(out,{recursive:true});
const units=s=>s.units.map(u=>[u.id,u.type,u.owner,u.x,u.y,u.hp]);
function save(title,state,aiSeats) {
  const text=exportMatch(state);
  const loaded=importMatch(text);
  assert.deepEqual(loaded.config.aiSeats,aiSeats);
  assert.equal(loaded.config.recordDetail,true);
  assert.equal(loaded.current,state.current);
  assert.equal(loaded.turn,state.turn);
  assert.deepEqual(loaded.players,state.players);
  assert.deepEqual(units(loaded),units(state));
  fs.writeFileSync(join(out,title+'.txt'),text,{flag:'wx'});
  console.log(title,state.turn,state.current,aiSeats);
}
for (const firstSide of ['A','B']) {
  const report=JSON.parse(fs.readFileSync(join(dir,seed+'-'+firstSide+'.json'),'utf8'));
  const replay=buildReplay(report);
  assert.ok(replay.ok && replay.session.finalMatches && !replay.session.stopReason);
  const {session}=replay;
  const initial=session.stateAt(0);
  for (const aiSeats of [[],['B']]) {
    const game=createMatch({...DEFAULT_CONFIG,firstSide,recordDetail:true,aiSeats},seed);
    assert.deepEqual(game.tiles,initial.tiles);
    assert.deepEqual(game.cities,initial.cities);
    assert.deepEqual(units(game),units(initial));
    assert.deepEqual(game.players,initial.players);
    const mode=aiSeats.length ? '人机-你执A' : '双人';
    save(mode+'-'+seed+'-'+firstSide+'先手',game,aiSeats);
  }
  // 仅生成原主可操作的残局。当前席位为玩家，另一方由高级 AI 接手。
  let city;
  for(let i=1;i<session.applied;i++) {
    const state=session.stateAt(i);
    city??=state.cities.find(c=>c.ruined);
    if(!city || state.current!==city.formerOwner) continue;
    const player=state.current, aiSeats=[player==='A'?'B':'A'];
    const config={...state.config,aiSeats,aiAlly:aiSeats.includes('A'),aiOpponent:aiSeats.includes('B'),recordDetail:true};
    save('残局-'+seed+'-第'+state.turn+'手-你执'+player,{...state,config},aiSeats);
    break;
  }
}
