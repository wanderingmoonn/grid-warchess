/** 经典战役实验公用函数，独立于游戏入口。 */
import { readFileSync } from 'node:fs';
import { applyAction, cityCaptureProblem, distToCity, rebuildActionFor, rebuildCost, reachableTiles } from '../../src/core/rules.ts';
import { aiNextAction } from '../../src/core/ai-v3.ts';
import { DEFAULT_BUDGET, aiActionKey, aiStallGuard, aiStepCap, aiProgressFingerprint } from '../../src/core/ai-meta.ts';
import { buildMatchReport } from '../../src/core/report.ts';
import assert from 'node:assert/strict';

// 既有战役实验默认跑高级。显式传入档位对应的决策函数，可原样复用执行和换手规则。
export function finishGame(s, actions, lastTurn = 200, chooseAction = aiNextAction) {
  while (!s.winner && s.turn <= lastTurn) {
    const budget = { ...DEFAULT_BUDGET }, rejected = new Set(), stall = aiStallGuard();
    const cap = aiStepCap(s);
    for (let n = 0; n < cap && !s.winner; n++) {
      const a = chooseAction(s, budget, rejected);
      if (!a || a.type === 'END_TURN') break;
      const r = applyAction(s, a);
      if (!r.ok) { rejected.add(aiActionKey(a)); continue; }
      actions.push({ ...a, by: s.current });
      s = r.state;
      if (a.type === 'RECRUIT') budget.recruited++;
      if (a.type === 'UPGRADE') budget.upgraded++;
      if (stall.note(aiActionKey(a), aiProgressFingerprint(s))) break;
    }
    if (s.winner) break;
    const end = { type: 'END_TURN' }, r = applyAction(s,end);
    assert.ok(r.ok, r.reason);
    actions.push({ ...end, by: s.current });
    s = r.state;
  }
  const report = buildMatchReport(s, new Date(), null, actions);
  report.build = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url))).version;
  return report;
}

// 只问原城第一次被打成废墟后，原主首次行动开始时能否立即重建。
// 明确限定零次或一次移动，不预判清敌、调队或连续多步的反事实。
export function probeHome(s, cityId) {
  const city=s.cities.find(c=>c.id===cityId), p=s.current;
  const price=rebuildCost(city,s.config.freeRebuild===true);
  const cash=s.players[p].gold;
  if (!city.ruined) return {cash,price,status:city.owner===p?'已恢复':'已被接管'};
  function possible(state) {
    const action=rebuildActionFor(state,state.cities.find(c=>c.id===cityId));
    return action && applyAction(state,action).ok ? action : null;
  }
  const funded=cash>=price ? s : {...s,players:{...s.players,[p]:{...s.players[p],gold:price}}};
  const ready=possible(funded);
  if (ready) return {cash,price,choice:cash>=price?[ready]:null,status:cash>=price?'可直接重建':'只缺金币'};
  for (const u of funded.units) {
    if (u.owner!==p || cityCaptureProblem(funded,u,city)!==null || distToCity(u,city)===0) continue;
    const reach=reachableTiles(funded,u);
    for(let x=city.x;x<city.x+city.size;x++) for(let y=city.y;y<city.y+city.size;y++) {
      if(!reach.has(y*funded.w+x)) continue;
      const move={type:'MOVE',unitId:u.id,x,y};
      const r=applyAction(funded,move);
      const action=r.ok && possible(r.state);
      if(action) return {cash,price,choice:cash>=price?[move,action]:null,status:cash>=price?'移动后可重建':'只缺金币'};
    }
  }
  return {cash,price,status:'补足金币仍无法一步重建'};
}
