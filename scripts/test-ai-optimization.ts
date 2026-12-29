import assert from 'node:assert/strict';
import { hasFlag } from '../src/core/ability-registry.ts';
import { aiMood, aiActiveMood, aiLevelOf, aiNextAction, aiActionKey, aiDebugPlan, flankSplit, foeOutput, savingAllowance, cityThreatUrgency, cityDistanceField, DEFAULT_BUDGET, aiStallGuard, aiProgressFingerprint } from '../src/core/ai.ts';
import { aiDebugPlan as advancedPlan, aiNextAction as advancedAction } from '../src/core/ai-v3.ts';
import { combineFire, counterRecruit } from '../src/core/ai-combined-arms.ts';
import { campaignOrder, formations, marchScore, needsExit, rankSpending, spending } from '../src/core/ai-campaign.ts';
import { defendRebuiltCities, notePost, rebuiltFront } from '../src/core/ai-garrison.ts';
import type { Choice } from '../src/core/ai-recovery.ts';
import { visibleCityFire } from '../src/core/campaign-defense.ts';
import { yieldBridgeApproach } from '../src/core/ai-crossings.ts';
import { buildBudgetFor, type AiGoalCtx } from '../src/core/ai-goal.ts';
import { planCtxOf } from '../src/core/ai-plan.ts';
import { strengthRatio } from '../src/core/ai-strength.ts';
import { playerView } from '../src/core/fog.ts';
import { emptyReturn, ineffectiveBasicHit, guardMoveScore, noteMarch, noteRebuild, validPosition, noteRetreat, riskyReturn, tacticalMap } from '../src/core/ai-tactics.ts';
import { combatCore, effectiveHp, raidPremium, NEUTRAL_CONTEXT } from '../src/core/unit-value.ts';
import { upgradeCostOf, recruitPriceOf, rebuildActionFor, applyAction, canStrike, cityGarrison, distToCity, distance, reachableTiles, recruitSpawnCells, previewAttack, siegeTargets, threatTiles, idx, refreshMemory, utype } from '../src/core/rules.ts';
import { DEFAULT_CONFIG, createMatch } from '../src/core/setup.ts';
import type { GameState, PlayerId, Unit, UnitTypeDef } from '../src/core/types.ts';

let passed=0;
function test(name: string, run: () => void) { run(); passed++; console.log(`✓ ${name}`); }
function arena(): GameState {
  const s = createMatch({...DEFAULT_CONFIG,size:16,startEra:3,aiLevel:'tactic',expansionIds:['fantasy-core','fantasy-heroes']}, 7654);
  /*
   * 这一整套测的是**战术决策**，不是视野：arena 是一张全开的斗兽场。
   * 2026-11-21 之后 AI 默认按真实视野行动（即使 `fog=false`），
   * 所以这里显式把 AI 的全知打开，保持这些用例原本的前提。
   */
  s.fog=false; s.config.aiVision=false; s.units=[]; s.current='A'; s.turn=15;
  s.players.A.gold=0; s.players.B.gold=0;
  s.cities=[['A',1,1],['A',1,12],['B',12,1],['B',12,12]].map((v,i)=>({kind:'city',id:`city${i}`,owner:v[0] as PlayerId,x:v[1] as number,y:v[2] as number,size:2,era:3,hp:70,maxHp:70,armor:4}));
  for(let y=0;y<s.h;y++)for(let x=0;x<s.w;x++) {
    const c=s.cities.find(c=>x>=c.x&&x<c.x+c.size&&y>=c.y&&y<c.y+c.size);
    s.tiles[y*s.w+x]={terrain:c?'city':'plain',cityId:c?.id??null};
  }
  return s;
}
function unit(s: GameState,p: PlayerId,type: string,x: number,y: number,change: Partial<UnitTypeDef>={}): Unit {
  const id=`test-${s.units.length}`;
  s.unitTypes[id]={...s.unitTypes[type]!,...change,id};
  const u={id,type:id,owner:p,x,y,hp:s.unitTypes[id]!.maxHp,kills:0,moved:false,acted:false};
  s.units.push(u); return u;
}

test('Enemy movement is reset for next-turn risk',()=>{
  const s=arena(); const target=unit(s,'A','militia',6,6);
  const enemy=unit(s,'B','militia',10,6,{move:3,range:1,atk:20});
  enemy.moved=true; enemy.acted=true;
  assert.ok(tacticalMap(s,'A').exposure(target).damage>0);
});
test('A river blocks ground threats but does not hide ranged fire',()=>{
  const s=arena(); const target=unit(s,'A','militia',6,6);
  unit(s,'B','militia',9,6,{move:3,range:1,atk:20});
  for(let y=0;y<s.h;y++) s.tiles[y*s.w+8]!.terrain='water';
  assert.equal(tacticalMap(s,'A').exposure(target).damage,0);
  unit(s,'B','archer',9,6,{move:0,range:4,atk:20});
  assert.ok(tacticalMap(s,'A').exposure(target).damage>0);
});
test('Threat sums include defensive buildings and count each enemy once',()=>{
  const s=arena(); const target=unit(s,'A','militia',6,6);
  unit(s,'B','tower',8,6,{move:0,range:3,atk:20});
  const e=tacticalMap(s,'A').exposure(target);
  assert.equal(e.count,1); assert.ok(e.damage>0);
});
test('Unfinished buildings cannot contribute fire',()=>{
  const s=arena(); const target=unit(s,'A','militia',6,6);
  const tower=unit(s,'B','tower',8,6,{move:0,range:3,atk:20});
  tower.buildDone=1; tower.buildNeed=10;
  assert.equal(tacticalMap(s,'A').exposure(target).damage,0);
});
test('Ground melee does not threaten airborne units one square away',()=>{
  const s=arena(); const target=unit(s,'A','militia',6,6,{layer:'air'});
  unit(s,'B','tower',7,6,{move:0,range:1,atk:30});
  assert.equal(tacticalMap(s,'A').exposure(target).damage,0);
});

test('Cross-layer overlap and moving into anti-air range remain threats',()=>{
  const s=arena(); const target=unit(s,'A','militia',6,6,{layer:'air'});
  const enemy=unit(s,'B','militia',6,6,{move:0,range:1,atk:30});
  assert.ok(tacticalMap(s,'A').exposure(target).damage>0);
  enemy.x=8; s.unitTypes[enemy.type]!.move=1; s.unitTypes[enemy.type]!.range=2;
  assert.ok(tacticalMap(s,'A').exposure(target).damage>0);
  s.unitTypes[enemy.type]!.move=0;
  assert.equal(tacticalMap(s,'A').exposure(target).damage,0);
});
test('A possible kill removes that enemy from follow-up exposure',()=>{
  const s=arena(); const target=unit(s,'A','militia',6,6);
  const e=unit(s,'B','archer',8,6,{move:0,range:3,atk:20});
  const map=tacticalMap(s,'A');
  assert.ok(map.exposure(target).damage>0);
  assert.equal(map.exposure(target,e.id).damage,0);
});
test('A damaged expensive army is not valued as a full-health army',()=>{
  const s=arena(); unit(s,'A','militia',3,7,{cost:100,maxHp:100});
  const e=unit(s,'B','militia',10,7,{cost:100,maxHp:100});
  const full=aiMood(s).metrics.power; e.hp=10;
  assert.ok(aiMood(s).metrics.power>full);
});
test('A safe or sole city is never abandoned',()=>{
  const s=arena(); s.players.A.gold=4000;
  unit(s,'A','farmer',3,12); unit(s,'B','militia',13,8,{cost:600,atk:50});
  assert.equal(aiMood(s).abandonedCityId,null);
  s.cities=s.cities.filter(c=>c.owner==='B'||c.id==='city0');
  s.units[1]!.x=3; s.units[1]!.y=2;
  assert.equal(aiMood(s).abandonedCityId,null);
});
test('No retreat investment when both remaining cities are threatened',()=>{
  const s=arena(); s.players.A.gold=4000;
  unit(s,'A','farmer',1,12);
  unit(s,'B','militia',3,2,{cost:600,atk:50});
  unit(s,'B','militia',3,13,{cost:600,atk:50});
  s.cities[0]!.hp=8;
  assert.equal(aiMood(s).abandonedCityId,null);
});
test('Threat to the last city has higher rescue value than a distant enemy',()=>{
  const s=arena(); s.cities=s.cities.filter(c=>c.owner==='B'||c.id==='city0');
  s.cities[0]!.hp=5;
  const near=unit(s,'B','archer',3,2,{atk:20,range:3});
  const far=unit(s,'B','archer',13,7,{atk:20,range:3});
  assert.ok(cityThreatUrgency(s,near,'A')>1);
  assert.equal(cityThreatUrgency(s,far,'A'),0);
});
test('Multi-action units spend every attack of the turn',()=>{
  // 多动之后"还能打"不再等于"这回合已经动过"：canAttack 看的是剩余次数。
  // AI 的行动循环是"再要一步、直到没有"，所以它应该把次数一次不剩地打出去——
  // 要是它打完一发就换下一个单位，多动兵在 AI 手里会白白少掉三分之二的输出。
  const s=arena(); s.players.A.gold=0;
  const mg=unit(s,'A','mg',6,6);
  const burst=s.unitTypes[mg.type]!.burst ?? 1;
  assert.ok(burst>=2,'这条用例需要一个多动兵（mg）');
  const target=unit(s,'B','militia',8,6,{maxHp:900,armor:0,atk:1,range:1});
  refreshMemory(s);
  const budget={...DEFAULT_BUDGET,maxRecruit:0,maxUpgrade:0};

  let attacks=0;
  const deltas: number[]=[];
  let prevHp=target.hp;
  for(let step=0;step<12;step++){
    const a=aiNextAction(s,budget); if(!a)break;
    const r=applyAction(s,a); assert.ok(r.ok,r.ok?'':r.reason);
    Object.assign(s,r.state);
    const cur=s.units.find(u=>u.id===target.id)!.hp;
    if(a.type==='ATTACK'&&a.unitId===mg.id){ attacks++; deltas.push(prevHp-cur); }
    prevHp=cur;
    if(s.units.find(u=>u.id===mg.id)!.acted)break;
  }
  assert.equal(attacks,burst,`多动 ${burst} 次，AI 应该全部用掉，实际 ${attacks} 次`);
  assert.equal(new Set(deltas).size,1,`每一发都该是一整击，实际伤害：${deltas.join('、')}`);
  assert.equal(s.units.find(u=>u.id===mg.id)!.acted,true,'次数打完才算行动结束');
});

test('Same state gives same legal action without mutation',()=>{
  const s=arena(); s.players.A.gold=500;
  unit(s,'A','militia',5,6); unit(s,'B','archer',7,6);
  refreshMemory(s);
  /*
   * AI 允许改写的只有它自己的记账字段：
   *
   *   · `aiFocus` —— 跨回合记忆（2026-11-20 把旧的 `aiIntent`「攒钱目标」和
   *     `aiCommit`「产业链承诺」合并成一份按席位存的袋子），必须落在 state 上，
   *     否则跟不上下次调用；
   *   · `aiResMark` —— 资源缺口的观察记录（哪条产出线缺粮/缺材、记到第几回合），
   *     和 `aiFocus` 一样是跨回合的记忆；
   *   · `aiStale` —— 局面指纹缓存（血量总和 + 计数），纯性能用途。
   *
   * 它们都不是"局面"，是 AI 的私有笔记本。所以这条用例的契约精确成：
   * **除了这些，别的字段一个都不许动**。
   *
   * 只把这些抹掉再比，而不是干脆不比：真有人把别的东西写进 state（比如"顺手把
   * 某个单位的 acted 置了"），这条用例照样会红。将来 AI 再加私有字段，记得加进名单——
   * 那样这条用例才会继续提醒你"又有一个字段被偷偷写进对局事实里了"。
   */
  /*
   * `aiUnitClaims` 是 2026-12-01 加的（`c32fc106 接管层提到 AI 之上`）：
   * 一回合一份的"单兵接管表"，记哪些兵被 aiProfile 接管了、哪些已经问过。
   *
   * 和上面几个完全同性质——**AI 的私有笔记本**，不是局面事实：
   * 它不改任何合法动作，旧存档没有这个字段读出来是 undefined 也照样能跑。
   * 加进白名单正是 `types.ts` 那段注释要求的："将来 AI 再加私有字段，
   * 记得加进名单——那样这条用例才会继续提醒你'又有一个字段被偷偷写进对局事实里了'"。
   */
  const AI_BOOKKEEPING = ['aiFocus', 'aiResMark', 'aiStale', 'aiIntent', 'aiCommit', 'aiUnitClaims'];
  const withoutAiBookkeeping = (json: string): string => {
    const o = JSON.parse(json) as Record<string, unknown>;
    for (const k of AI_BOOKKEEPING) delete o[k];
    return JSON.stringify(o);
  };
  const before=JSON.stringify(s); const a=aiNextAction(s,{...DEFAULT_BUDGET});
  assert.deepEqual(a,aiNextAction(s,{...DEFAULT_BUDGET}));
  assert.equal(withoutAiBookkeeping(JSON.stringify(s)),withoutAiBookkeeping(before));
  assert.ok(a); assert.equal(applyAction(s,a).ok,true);
});
for (const breached of [false,true]) test(`A viable retreat delivers development${breached ? ' after the front city falls' : ' without reinforcing the front'}`,()=>{
  let s=arena(); s.players.A.gold=300; s.cities[0]!.hp=7;
  const econ=Object.values(s.unitTypes).find(d=>d.category==='economy'&&d.era===3)!;
  unit(s,'A',econ.id,3,12); unit(s,'A',econ.id,3,13);
  unit(s,'A','militia',2,12); unit(s,'A','militia',2,13);
  for(let i=0;i<3;i++)unit(s,'B','militia',3+i,2,{cost:400,maxHp:100,atk:45});
  const mood=aiMood(s);
  assert.equal(mood.lead,'boom'); assert.equal(mood.abandonedCityId,'city0');
  let economy=0, upgrades=0, heroes=0;
  // 窗口从 6 个自己的回合放宽到 8 个：2026-11-04 把奇想五包并成一个之后，
  // 这个局面里 AI 的兵种候选从 14 个变成 72 个，"先铺经济、再谈英雄"的顺序没变，
  // 但第一次买英雄落到了第 7 个自己的回合（实测：第 6 个回合时还差一手钱）。
  // 守的东西不变——撤退要继续发展，而不是躺平；只是别把窗口卡在旧编成的边界上。
  for(let turn=0;turn<8&&!s.winner;turn++) {
    const budget={...DEFAULT_BUDGET};
    for(let step=0;step<50&&!s.winner;step++) {
      /*
       * 「不许往弃城里投钱」这条判据要**每一步现算**。
       *
       * 它原来是把开局那个 city0 钉死用六回合。这个窗口一旦放宽就会误报：
       *   · 城被打成废墟之后就不再是"弃城"（abandonedCityId 只认自己还占着的城），
       *     之后再投兵是"打回来"，正当；
       *   · 更常见的是威胁在半路解除——对面撤了，弃城决定当场作废。
       * 所以判据跟着 AI 自己每一步看到的那个 mood 走（aiActiveMood，档位过滤后）。
       */
      const abandoned = aiActiveMood(s).abandonedCityId;
      const a=aiNextAction(s,budget); if(!a)break;
      if(a.type==='RECRUIT') {
        if (abandoned) assert.notEqual(a.cityId,abandoned,`不该往弃城 ${abandoned} 里投兵`);
        budget.recruited++;
        const d=s.unitTypes[a.unitType]!;
        if(d.category==='economy')economy++;
        if(hasFlag(d, 'hero'))heroes++;
      }
      if(a.type==='UPGRADE') {
        if (abandoned) assert.notEqual(a.cityId,abandoned,`不该升级弃城 ${abandoned}`);
        budget.upgraded++; upgrades++;
      }
      const r=applyAction(s,a); assert.ok(r.ok,r.ok?'':r.reason); s=r.state;
    }
    let end=applyAction(s,{type:'END_TURN'}); assert.ok(end.ok); s=end.state;
    if (breached && turn===0) {
      const attacker=s.units.find(u=>u.owner==='B'&&u.x===3&&u.y===2)!;
      const hit=applyAction(s,{type:'SIEGE',unitId:attacker.id,cityId:'city0'});
      assert.ok(hit.ok); s=hit.state; assert.equal(s.cities[0]!.ruined,true);
    }
    end=applyAction(s,{type:'END_TURN'}); assert.ok(end.ok); s=end.state;
  }
  assert.ok(economy>0,'Retreat should build its economy');
  assert.ok(upgrades+heroes>0,'Retreat should deliver an upgrade or hero within eight own turns');
});

test('Retreat cannot rely on an obsolete hero or an unavailable city upgrade',()=>{
  const s=arena(); s.players.A.gold=4000; s.cities[0]!.hp=7;
  for (const city of s.cities) city.era=5;
  for (const def of Object.values(s.unitTypes)) if (hasFlag(def, 'hero')) def.era=1;
  unit(s,'A','farmer',3,12);
  for(let i=0;i<3;i++)unit(s,'B','militia',3+i,2,{cost:400,maxHp:100,atk:45});
  assert.equal(aiMood(s).abandonedCityId,null);
});
test('Small HP changes produce gradual doctrine weight changes',()=>{
  const s=arena(); unit(s,'A','militia',5,6,{cost:100,maxHp:100});
  const foe=unit(s,'B','militia',8,6,{cost:100,maxHp:100});
  let previous=aiMood(s).weight;
  for(let hp=99;hp>=30;hp--) {
    foe.hp=hp; const next=aiMood(s).weight;
    for(const d of ['rush','harass','boom'] as const) assert.ok(Math.abs(next[d]-previous[d])<0.08);
    previous=next;
  }
});
test('Rejected routes choose another candidate',()=>{
  const s=arena(); const mine=unit(s,'A','militia',5,6); unit(s,'B','militia',10,6);
  const budget={maxRecruit:0,maxUpgrade:0,recruited:0,upgraded:0};
  const first=aiNextAction(s,budget); assert.ok(first);
  const next=aiNextAction(s,budget,new Set([aiActionKey(first)]));
  assert.ok(next); assert.notDeepEqual(next,first); assert.ok(applyAction(s,next).ok);
  assert.equal(mine.moved,false);
});
test('Invisible enemy locations cannot change the first decision',()=>{
  const s=arena(); s.fog=true;
  unit(s,'A','militia',3,7,{vision:1});
  const hidden=unit(s,'B','militia',12,9,{vision:1});
  refreshMemory(s);
  const budget={maxRecruit:0,maxUpgrade:0,recruited:0,upgraded:0};
  const a=aiNextAction(s,budget);
  hidden.x=10; hidden.y=10; refreshMemory(s);
  assert.deepEqual(aiNextAction(s,budget),a);
});

test('Difficulty survives setup and advanced remains separate from doctrines',()=>{
  // 高级档保持"稳的那一版"：2026-11-06 试过放开，800 局 43.3%（z=-3.82）显著更差，
  // 已回滚。见 docs/AI-2026-11-04-plan.md 第十四节。
  for (const level of ['basic','advanced','tactic'] as const) {
    const s=createMatch({...DEFAULT_CONFIG,aiLevel:level},92);
    assert.equal(aiLevelOf(s),level);
    const active=aiActiveMood(s);
    if (level==='tactic') assert.deepEqual(active,aiMood(s));
    else { assert.deepEqual(active.drive,{rush:0,harass:0,boom:0}); assert.equal(active.abandonedCityId,null); }
  }
});

test('Proactive withdrawal needs a nearby superior enemy and a productive rear',()=>{
  const s=arena(); s.players.A.gold=300;
  const econ=Object.values(s.unitTypes).find(d=>d.category==='economy'&&d.era===3)!;
  unit(s,'A',econ.id,3,12); unit(s,'A',econ.id,3,13);
  for(let i=0;i<3;i++)unit(s,'B','militia',7+i,2,{cost:400,maxHp:100,atk:45});
  assert.equal(aiActiveMood(s).abandonedCityId,'city0');
  for(const enemy of s.units.filter(u=>u.owner==='B')) enemy.x+=3;
  assert.equal(aiActiveMood(s).abandonedCityId,null);
});

test('High-ground fire is included beyond base range; low-ground fire is excluded',()=>{
  const s=arena(); 
  // 高差只剩"一条"之后（plateau +2 / valley −1 → dh 3 ≥ 波段 2）加成是 +1，
  // 不再是"制高点 +1 再叠高差 +1"的 +2。所以取距离 4：弓兵射程 3 → 4 打得着，
  // 取 5 就只有旧的 +2 打得着，那是在测一条已经不存在的规则。
  const target=unit(s,'A','militia',4,6);
  const enemy=unit(s,'B','archer',8,6,{move:0,range:3,atk:25});
  s.tiles[idx(s,8,6)]!.terrain='plateau'; s.tiles[idx(s,4,6)]!.terrain='valley';
  assert.ok(canStrike(s,enemy,target));
  assert.ok(tacticalMap(s,'A').exposure(target).damage>0);
  assert.ok(threatTiles(s,enemy).has(idx(s,4,6)));
  target.x=5; s.tiles[idx(s,5,6)]!.terrain='plateau'; s.tiles[idx(s,8,6)]!.terrain='valley';
  assert.equal(canStrike(s,enemy,target),false);
  assert.equal(tacticalMap(s,'A').exposure(target).damage,0);
  assert.equal(threatTiles(s,enemy).has(idx(s,5,6)),false);
});

test('Siege selection and execution agree on height-dependent range',()=>{
  const s=arena(); 
  // city2 占 (12..13, 1..2)，台地上一格是高差 +2（≥ 波段 2）→ 射程 3 变 4
  const attacker=unit(s,'A','archer',8,1,{range:3,atk:20});
  s.tiles[idx(s,8,1)]!.terrain='plateau';
  // 距离 4：平地够不到、台地够得到——"选得出目标"与"真能开火"必须是同一个答案
  assert.ok(siegeTargets(s,attacker).some(c=>c.id==='city2'));
  assert.ok(applyAction(s,{type:'SIEGE',unitId:attacker.id,cityId:'city2'}).ok);
  // 退一格到距离 5：+1 也够不到了，两处要一起说不
  attacker.x=7; s.tiles[idx(s,7,1)]!.terrain='plateau';
  assert.ok(!siegeTargets(s,attacker).some(c=>c.id==='city2'));
  assert.equal(applyAction(s,{type:'SIEGE',unitId:attacker.id,cityId:'city2'}).ok,false);
  // 同一个距离换回平地：加成没了，同样够不到
  s.tiles[idx(s,7,1)]!.terrain='plain';
  assert.ok(!siegeTargets(s,attacker).some(c=>c.id==='city2'));
});

test('AI approach distances preserve uphill and downhill direction',()=>{
  const s=arena(); 
  for(const tile of s.tiles) tile.terrain='mountain';
  s.tiles[idx(s,3,5)]!.terrain='valley';
  s.tiles[idx(s,4,5)]!.terrain='plain';
  s.tiles[idx(s,5,5)]!.terrain='plateau';
  const goal={...s.cities[0]!,x:5,y:5,size:1};
  assert.equal(cityDistanceField(s,goal)[idx(s,3,5)],6);
  assert.equal(cityDistanceField(s,{...goal,x:3})[idx(s,5,5)],2);
});

for(const highDefender of [false,true]) test(`Counterattack preview matches execution with ${highDefender?'high':'low'} defender`,()=>{
  const s=arena(); 
  const attacker=unit(s,'A','archer',5,6,{range:5,atk:10,maxHp:100});
  const defender=unit(s,'B','archer',8,6,{range:3,atk:20,maxHp:100});
  s.tiles[idx(s,5,6)]!.terrain=highDefender?'valley':'plateau';
  s.tiles[idx(s,8,6)]!.terrain=highDefender?'plateau':'valley';
  const preview=previewAttack(s,attacker,defender);
  assert.equal(preview.counter,highDefender);
  const result=applyAction(s,{type:'ATTACK',unitId:attacker.id,targetId:defender.id});
  assert.ok(result.ok);
  assert.equal(result.state.units.find(u=>u.id===attacker.id)!.hp,attacker.hp-preview.toAttacker);
});

// ── 海军：装卸 ───────────────────────────────────────────────
// 两座岛，中间整条深水。陆路真的走不过去，所以这是"船就是路"的那一档。
function twoIslands(): GameState {
  const s = createMatch({...DEFAULT_CONFIG, size:16, startEra:3, aiLevel:'tactic', expansionIds:['naval-fleet']}, 4321);
  s.fog = false; s.units = []; s.current = 'A'; s.turn = 5;
  s.players.A.gold = 1200; s.players.B.gold = 1200;
  s.cities = [['A',1,1],['A',1,12],['B',12,1],['B',12,12]].map((v,i)=>({
    kind:'city', id:`city${i}`, owner:v[0] as PlayerId, x:v[1] as number, y:v[2] as number,
    size:2, era:3, hp:70, maxHp:70, armor:4,
  }));
  for(let y=0;y<s.h;y++) for(let x=0;x<s.w;x++){
    const c = s.cities.find(c=>x>=c.x&&x<c.x+c.size&&y>=c.y&&y<c.y+c.size);
    // 6..9 列是深水：船能走，人走不了（没有浅滩，这个宽度也架不起桥）
    s.tiles[y*s.w+x] = { terrain: c?'city':(x>=6&&x<=9?'deep':'plain'), cityId: c?.id ?? null };
  }
  return s;
}

test('海军：陆路被海隔断时，运输船会把兵装上船',()=>{
  const s = twoIslands();
  unit(s,'A','nv_carrack',6,6,{move:4,maxHp:60});
  const foot = unit(s,'A','militia',5,6,{move:3,maxHp:100});
  foot.acted = false; foot.moved = false;
  const act = aiNextAction(s,{maxRecruit:0,maxUpgrade:0,recruited:0,upgraded:0});
  assert.ok(act, '应该给出一个动作');
  assert.equal(act!.type,'LOAD', `陆路不通时该装船，实际 ${act!.type}`);
  assert.equal((act as {cargoId?:string}).cargoId, foot.id);
  assert.ok(applyAction(s,act!).ok, '装船动作要被规则层接受');
});

test('海军：船到了对面那侧，就把兵放下来',()=>{
  const s = twoIslands();
  const foot = unit(s,'A','militia',9,6,{move:3,maxHp:100});
  const ferry = unit(s,'A','nv_carrack',9,6,{move:4,maxHp:60});
  // 已经装好了：船在 9 列，右边 10 列就是对面那侧的陆地
  ferry.cargo = [{...foot, x:9, y:6, moved:true, acted:true}];
  s.units = s.units.filter(u=>u.id!==foot.id);
  const act = aiNextAction(s,{maxRecruit:0,maxUpgrade:0,recruited:0,upgraded:0});
  assert.ok(act, '应该给出一个动作');
  assert.equal(act!.type,'UNLOAD', `该上岸了，实际 ${act!.type}`);
  assert.equal((act as {x?:number}).x, 10, '落点是右岸那一格');
  assert.ok(applyAction(s,act!).ok, '下船动作要被规则层接受');
});

test('海军：陆路走得通时，船不会无脑来回运人',()=>{
  const s = twoIslands();
  // 把中间那四列填成平地：路通了，装船就只是白花两回合
  for(let y=0;y<s.h;y++) for(let x=6;x<=9;x++) s.tiles[y*s.w+x]!.terrain='plain';
  unit(s,'A','nv_carrack',6,6,{move:4,maxHp:60});
  const foot = unit(s,'A','militia',5,6,{move:3,maxHp:100});
  foot.acted = false; foot.moved = false;
  const act = aiNextAction(s,{maxRecruit:0,maxUpgrade:0,recruited:0,upgraded:0});
  assert.notEqual(act?.type,'LOAD', '路通的时候不该装船');
});

test('换血：编制满了会解散最差的那个，换更好的兵',()=>{
  const s = arena();
  // 把英雄从兵种表里摘掉：英雄的"攒钱"优先级会盖住换血（见 buildPlan 的 savingFor），
  // 这一条要单独量换血本身，别让攒英雄把它挤掉。
  for(const [id,d] of Object.entries(s.unitTypes)) if(hasFlag(d, 'hero')) delete s.unitTypes[id];
  s.fog = false; s.current='A'; s.turn=40;
  /*
   * 编制塞满：20 个民兵（火器时代的旧货）+ 6 个农民。
   *
   * 为什么要放农民：编制满的时候 AI 会问"如果有一个空位，这一回合想买谁"。
   * 经济线没铺满时，那个问题的答案是农民——于是换血这条直接判"想买的不是战斗力"，
   * 用例就测不到换血了（真实对局里这是对的：缺农民时先补农民）。
   * 把经济线喂饱，才量得到"该不该拿旧兵换新兵"。
   *
   * 为什么是 6 个而不是"够用就行"：目标农民数是
   * `min(10, 城数×2 + 3×boom)`，两座城就是 6。少一个，AI 就还有理由先补农民。
   */
  for(let i=0;i<6;i++) unit(s,'A','farmer',1+(i%2),11+Math.floor(i/2));
  // 必须有活着的对手，否则遣散后已经判胜，测不到下一步补员。
  unit(s, 'B', 'militia', 14, 14);
  const N = 20;
  for(let i=0;i<N;i++) unit(s,'A','militia',1+(i%4),5+Math.floor(i/4));
  // 主城升到能造现代兵，账上有够买一个的钱
  for(const c of s.cities) if(c.owner==='A') c.era=6;
  s.players.A.gold=420;
  s.players.B.gold=0;
  const act = aiNextAction(s,{maxRecruit:2,maxUpgrade:0,recruited:0,upgraded:0});
  assert.equal(act?.type,'DISBAND', `编制满应先把旧兵换掉，实际 ${act?.type}`);
  const who = s.units.find(u=>u.id===(act as {unitId?:string}).unitId);
  assert.ok(who && utype(s,who.type).category==='combat', '解散的应该是一个战斗单位');
  const retired = applyAction(s, act!);
  assert.ok(retired.ok);
  const buy = aiNextAction(retired.state, { ...DEFAULT_BUDGET, maxUpgrade: 0 });
  assert.ok(buy?.type === 'RECRUIT' && buy.unitType !== who.type, '下一步必须补进不同的兵种');
  const filled = applyAction(retired.state, buy);
  assert.ok(filled.ok && filled.state.units.length === s.units.length);
  assert.notEqual(aiNextAction(s, { ...DEFAULT_BUDGET, maxRecruit: 0 })?.type, 'DISBAND');
  assert.notEqual(aiNextAction(s, { ...DEFAULT_BUDGET, order: 'farmer' })?.type, 'DISBAND');
  const blocked = new Set(s.cities.map((city) => aiActionKey({ ...buy, cityId: city.id })));
  assert.notEqual(aiNextAction(s, { ...DEFAULT_BUDGET }, blocked)?.type, 'DISBAND');
  for (const u of s.units) if (u.owner === 'A') u.bornTurn = s.turn;
  assert.notEqual(aiNextAction(s)?.type, 'DISBAND', '本回合的新兵不可换掉');
});
test('换血：编制没满时不会去拆自己的兵',()=>{
  const s = arena();
  for(const [id,d] of Object.entries(s.unitTypes)) if(hasFlag(d, 'hero')) delete s.unitTypes[id];
  s.fog=false; s.current='A'; s.turn=40;
  for(let i=0;i<10;i++) unit(s,'A','militia',1+(i%3),5+Math.floor(i/3));
  for(const c of s.cities) if(c.owner==='A') c.era=6;
  s.players.A.gold=420;
  const act = aiNextAction(s,{maxRecruit:2,maxUpgrade:0,recruited:0,upgraded:0});
  assert.notEqual(act?.type,'DISBAND', '有空位的时候不该拆兵');
});

test('攒钱意向：跨回合记住，兵力掉下去也不会把钱散回产线',()=>{
  const s = arena();
  s.fog=false; s.current='A'; s.turn=15;
  for(let i=0;i<6;i++) unit(s,'A','militia',3+(i%3),5+Math.floor(i/3));
  s.players.A.gold=300;
  const first = aiDebugPlan(s,'A');
  /*
   * 原来这里写死 'hero'。2026-11-03 换成新战力公式之后，这个局面（6 个民兵、
   * 300 金、3 代城）算出来的最优目标是"升第 4 代"：中位战力 575 → 931（+62%），
   * 每个名额都值的时代跃迁确实压过一只英雄。
   * 这条用例的真正主题是**跨回合记住**，不是"必须攒英雄"，所以断言改成
   * "记住自己当时选的那个目标"，别把某一个具体结论钉死在这。
   */
  assert.ok(first.savingFor, `这个局面应该有个攒钱目标，实际 ${String(first.savingFor)}`);
  assert.ok(first.targetCost > s.players.A.gold, '要真的还买不起，不然这条测的是别的东西');
  // 2026-11-20 起记忆合并到 `aiFocus[席位].save`（旧的 `aiIntent` 只留给老存档读）
  assert.ok(s.aiFocus?.A?.save, '意向要写进状态');
  const since = s.aiFocus!.A!.save!.since;
  // 兵掉到 3 个：攒钱门槛（army >= 4~6）整段被跳过——这正是那个 bug 的现场
  s.units = s.units.filter(u => u.owner!=='A' || u.id==='test-0' || u.id==='test-1' || u.id==='test-2');
  s.turn = 17;
  const again = aiDebugPlan(s,'A');
  assert.equal(again.urgent, false, '3 个兵不算急事，不然这条会被急事那条拦掉');
  assert.equal(again.savingFor, first.savingFor, `两回合后不该忘掉（原来会变成 null），实际 ${again.savingFor}`);
  assert.equal(s.aiFocus!.A!.save!.since, since, 'since 要保持，不能每回合重置');
});
test('攒钱意向：目标没了就换，不会抱着死目标',()=>{
  const s = arena();
  s.fog=false; s.current='A'; s.turn=15;
  for(let i=0;i<6;i++) unit(s,'A','militia',3+(i%3),5+Math.floor(i/3));
  s.players.A.gold=300;
  aiDebugPlan(s,'A');
  // 同上：这个局面现在的目标是"升时代"，不再写死 hero。
  const firstGoal = s.aiFocus?.A?.save?.goal;
  assert.ok(firstGoal, '先立一个攒钱意向');
  // 英雄从兵种表里没了（关掉那个包 / 选卡没收录）：这一条必须接得住
  for(const [id,d] of Object.entries(s.unitTypes)) if(hasFlag(d, 'hero')) delete s.unitTypes[id];
  s.turn=17;
  const p = aiDebugPlan(s,'A');
  if (firstGoal === 'hero') {
    assert.notEqual(
      s.aiFocus?.A?.save?.goal,
      'hero',
      `英雄没了还在攒英雄，实际 ${String(s.aiFocus?.A?.save?.goal)}`,
    );
  }
  assert.equal(p.savingFor, s.aiFocus?.A?.save?.goal ?? null, '计划和记忆要一致');
});
test('攒钱意向：走 aiNextAction 时落在真状态上',()=>{
  const s = arena();
  s.fog=true; s.current='A'; s.turn=15;
  for(let i=0;i<6;i++) unit(s,'A','militia',3+(i%3),5+Math.floor(i/3));
  s.players.A.gold=300;
  aiNextAction(s,{maxRecruit:0,maxUpgrade:0,recruited:0,upgraded:0});
  assert.ok(s.aiFocus?.A?.save, '雾图副本上的记忆要搬回真状态，否则下一回合又忘了');
});

test('两回合威胁：够得着但还没到的人算进 soon，不算进 exposure',()=>{
  const s = arena();
  const t = unit(s,'A','militia',4,4);
  const e = unit(s,'B','militia',11,4,{move:4,range:1,atk:20});
  const map = tacticalMap(s,'A');
  assert.equal(map.exposure(t).damage, 0, '这回合还够不着，不算眼前那一刀');
  assert.ok(map.soon(t).damage > 0, '两回合的移动力够扑上来，要预警');
  // 走不动的同一批人：两回合也到不了，就不该预警
  e.type = 'slow';
  s.unitTypes.slow = {...s.unitTypes.militia!, id:'slow', move:1};
  const slow = tacticalMap(s,'A');
  assert.equal(slow.soon(t).damage, 0, '两回合走不到的人不算威胁');
});
test('对手最强一手：按"最贵的那一刀"计价，不看最近的那个',()=>{
  const s = arena();
  const cheap = unit(s,'A','militia',6,6);
  const pricey = unit(s,'A','militia',6,8,{maxHp:200,cost:400});
  unit(s,'B','archer',6,10,{move:0,range:4,atk:30});
  const a = foeOutput(s,'A');
  assert.ok(a > 0, '有人在射程里，就该算出一笔');
  // 把便宜的挪到射程外：威胁值应该几乎不掉——真正值钱的是那台贵的
  cheap.y = 0;
  const b = foeOutput(s,'A');
  assert.ok(b >= a * 0.95, `打贵的那一刀才是主体（${a.toFixed(1)} → ${b.toFixed(1)}）`);
  // 把贵的打掉，威胁值要塌下来
  s.units = s.units.filter(u=>u.id!==pricey.id);
  assert.ok(foeOutput(s,"A") < a * 0.6, '摘掉贵的目标，威胁值要跟着掉');
});
test('两翼：分出去的那一路不超过全军三分之一，去打另一座城',()=>{
  const s = arena();
  s.fog=false;
  // 上边一撮 3 个、下边一撮 6 个；两座敌城分别在右上与右下
  for(const [x,y] of [[9,2],[10,2],[9,3]]) unit(s,'A','militia',x,y);
  for(const [x,y] of [[9,10],[10,10],[9,11],[10,11],[9,12],[10,12]]) unit(s,'A','militia',x,y);
  const b1 = s.cities.find(c=>c.id==='city2')!; // (12,1) 右上
  const b2 = s.cities.find(c=>c.id==='city3')!; // (12,12) 右下
  const land = new Map<string,number[]>([
    [b1.id, cityDistanceField(s,b1,'land')],
    [b2.id, cityDistanceField(s,b2,'land')],
  ]);
  // 主攻定在右上那座：下边那一撮自然该走另一翼
  const split = flankSplit(s,'A',land,b1.id);
  assert.equal(split.flankCityId, b2.id, '佯攻要走离主攻最远的那座');
  assert.equal(split.flank.size, 3, '上限是全军九人的三分之一');
  for(const id of split.flank){
    const u = s.units.find(u=>u.id===id)!;
    assert.ok(u.y >= 10, `分到佯攻的该是下边那一撮，实际 (${u.x},${u.y})`);
  }
});
test('两翼：兵太少不分兵',()=>{
  const s = arena(); s.fog=false;
  for(let i=0;i<4;i++) unit(s,'A','militia',9,4+i);
  const b1 = s.cities.find(c=>c.id==='city2')!;
  const b2 = s.cities.find(c=>c.id==='city3')!;
  const land = new Map<string,number[]>([
    [b1.id, cityDistanceField(s,b1,'land')],
    [b2.id, cityDistanceField(s,b2,'land')],
  ]);
  assert.equal(flankSplit(s,'A',land,b1.id).flankCityId, null, '四个兵分两路等于送');
});
test('换家：兵力和城墙都崩了，就该弃守去打对面的城',()=>{
  const s = arena(); s.fog=false; s.current='A'; s.turn=40;
  // 我 4 个民兵缩在野地里，对面 10 个重装已经贴到城下
  for(let i=0;i<4;i++) unit(s,'A','militia',7,7+i);
  for(let i=0;i<10;i++) unit(s,'B','militia',3+(i%2),3+Math.floor(i/2),{maxHp:220,atk:40,cost:400});
  // 我那两座城都半血、都在敌人嘴边
  for(const c of s.cities) if(c.owner==='A') c.hp = Math.floor(c.maxHp*0.4);
  const p = aiDebugPlan(s,'A');
  assert.equal(p.stance,'trade', `应该换家，实际 ${p.stance}`);
});
test('换家：身价没差那么多就老实守着，别动不动就弃城',()=>{
  const s = arena(); s.fog=false; s.current='A'; s.turn=40;
  for(let i=0;i<4;i++) unit(s,'A','militia',7,7+i);
  for(let i=0;i<3;i++) unit(s,'B','militia',3+(i%2),3+Math.floor(i/2));
  for(const c of s.cities) if(c.owner==='A') c.hp = Math.floor(c.maxHp*0.4);
  const p = aiDebugPlan(s,'A');
  assert.notEqual(p.stance,'trade', '势均力敌的时候不该弃城');
});

test('攒升级：咬住窗口放到 8 回合时，差 6 个回合也一分不花',()=>{
  // 目标 900、余额 300、收入 100、两座产兵城 → 差 6 个回合的收入
  assert.equal(savingAllowance(300, 100, 900, 2, true, 0), 50, '默认窗口 4：还放得开，偶数回合给一半收入');
  assert.equal(savingAllowance(300, 100, 900, 2, true, 0, 8), 0, '升级窗口 8：咬住，一分不花');
  // 更远的目标准则不变：超过窗口就照常放额度
  assert.equal(savingAllowance(100, 100, 2000, 2, true, 0, 8), 50, '差 19 个回合：超过窗口，照常放');
});

/* ══════════════════════════════════════════════════════════════════
 * 估值模型本身的性质（有效血量曲线、能力的局面相性）
 *
 * 这些不是"某个玩法对不对"，而是尺子的**结构性约束**：
 * 曲线只要有一个地方不单调、或者能算出无穷大，AI 的采购就会在那一档抽风，
 * 而抽风的表现是"某些兵永远不买"——从对局数据里几乎查不出来。
 * ══════════════════════════════════════════════════════════════════ */

test('等效血：护甲 0~40 全段单调递增，且不会爆到无穷',()=>{
  let prev = 0;
  for(let a=0;a<=40;a++){
    const v = effectiveHp(100, a);
    assert.ok(Number.isFinite(v), `护甲 ${a} 算出了非有限值：${v}`);
    assert.ok(v > prev, `护甲 ${a} 的等效血（${v.toFixed(1)}）没有比护甲 ${a-1}（${prev.toFixed(1)}）更高`);
    prev = v;
  }
  // 上界：三档都打不动时收敛，不会无限放大
  assert.ok(effectiveHp(100, 60) < 100 * 25, `护甲 60 的等效血 ${(effectiveHp(100,60)/100).toFixed(1)}× 已经失控`);
});

test('等效血：护甲 19 不再是"一刀腰斩"——旧曲线在 18→19 会翻倍',()=>{
  const at18 = effectiveHp(100,18);
  const at19 = effectiveHp(100,19);
  assert.ok(at19 / at18 < 1.5, `18→19 一点护甲涨了 ${((at19/at18-1)*100).toFixed(0)}%，仍然过陡`);
  // 旧口径（挨 20 攻）在 19 → 20 完全钉住，新口径必须还能继续涨
  assert.ok(effectiveHp(100,20) > at19, '20 甲反而没有比 19 甲更硬：又钉住了');
});

test('等效血：护甲 ≤ 6 时，"20 攻"单点假设仍然够用（差 < 20%）',()=>{
  /*
   * 两套口径的偏差（新/旧 − 1）：甲 0 → 0%，甲 4 → −9%，甲 6 → −15%，
   * 甲 8 → −24%，甲 12 → −50%。所以"单一 20 攻"只在**薄甲段**成立，
   * 这就是它该被写成"适用范围"而不是"公式"的原因。
   */
  for(const a of [0,4,6]){
    const single = 100 * (20 / Math.max(1, 20 - a));
    const spectrum = effectiveHp(100, a);
    const diff = Math.abs(spectrum - single) / single;
    assert.ok(diff < 0.2, `护甲 ${a} 两套口径差 ${(diff*100).toFixed(0)}%，单点假设在这里就不该用了`);
  }
});

test('等效血：魔抗越高越耐打，且不吃护甲那条线',()=>{
  const base = effectiveHp(100, 10, 0);
  assert.ok(effectiveHp(100, 10, 6) > base, '加魔抗之后等效血没涨');
  assert.ok(effectiveHp(100, 10, 14) > effectiveHp(100, 10, 6), '魔抗的收益不单调');
  // 法师那一档不吃护甲：纯堆甲对魔法伤害没有半点用，涨幅必须小于"物理独大"的世界
  const armorGain = effectiveHp(100, 18, 0) / effectiveHp(100, 0, 0);
  assert.ok(armorGain < 6, `护甲 0→18 的等效血涨了 ${armorGain.toFixed(1)} 倍，说明魔法通道没算进去`);
});

test('输出：魔法不吃护甲，破甲对厚甲更值钱',()=>{
  const s = arena();
  const base = s.unitTypes['militia']!;
  // 同一个兵：物攻 20 与 魔攻 20，在厚甲靶子面前该由魔法赢
  const phys = {...base, id:'t-phys', atk:20, magicAtk:0, abilities:[]};
  const mag = {...base, id:'t-mag', atk:0, magicAtk:20, abilities:[]};
  const pierce = {...base, id:'t-pierce', atk:20, magicAtk:0, abilities:['armor-pierce']};
  assert.ok(combatCore(mag).dps > combatCore(phys).dps * 0.9 - 1, '魔法 20 反而比物攻 20 弱很多');
  assert.ok(combatCore(pierce).dps > combatCore(phys).dps, '破甲没有提高输出');
});

test('骚扰复利：能反复上门的兵才有溢价，走不快的没有',()=>{
  const s = arena();
  const mk = (id: string, over: Record<string, unknown>) => ({ ...s.unitTypes[id]!, ...over });
  // 龙骑兵（移 5 + 飞行 + 溅射）应该有明显溢价
  const dragoon = s.unitTypes['dragoon-rider'] ?? mk('militia', { move: 5, flight: true, layer: 'air', atk: 26, maxHp: 58, armor: 6, splash: 1, cost: 265 });
  const premium = raidPremium(dragoon as never, NEUTRAL_CONTEXT);
  assert.ok(premium > 0.05, `龙骑兵的骚扰溢价只有 ${(premium*100).toFixed(1)}%，几乎等于没算`);
  // 不能动的民兵没有
  assert.equal(raidPremium(s.unitTypes['militia']!, NEUTRAL_CONTEXT), 0, '移 1 的民兵不该有骚扰溢价');
  // 脆皮快兵即使够得着，溢价也该明显更低
  const glass = mk('militia', { move: 6, flight: true, layer: 'air', atk: 15, maxHp: 24, armor: 1, cost: 120 });
  assert.ok(raidPremium(glass as never, NEUTRAL_CONTEXT) < premium, '脆皮飞行兵的溢价不该高于龙骑兵');
});

test('等效血：同一件甲，在低代比在高代值钱（对手更弱）',()=>{
  const early = effectiveHp(100, 6, 0, 2);
  const late = effectiveHp(100, 6, 0, 6);
  assert.ok(early > late * 1.15, `甲 6 在 2 代 ×${(early/100).toFixed(2)}、6 代 ×${(late/100).toFixed(2)}，差别太小——谱可能没按时代取`);
});

test('跨代：2 代兵放到 6 代的谱下，输出和生存都会掉',()=>{
  const s = arena();
  const bat = s.unitTypes['militia']!;   // 拿一个 1 代兵当样本
  const own = combatCore(bat, {era: bat.era});
  const inSix = combatCore(bat, {era: 6});
  assert.ok(inSix.dps < own.dps, `低代兵在 6 代谱下输出没掉：${inSix.dps.toFixed(1)} vs ${own.dps.toFixed(1)}`);
  assert.ok(inSix.ehp < own.ehp, `低代兵在 6 代谱下等效血没掉：${inSix.ehp.toFixed(0)} vs ${own.ehp.toFixed(0)}`);
});

// 「掠空」（fly-over）2026-11-07 整个删掉了，所以它那两条定价用例也一起删：
// 「均势下应值 0.18」「必须比飞行贵」——两条都在量一个已经不存在的词。
// 飞行本身的价格（FLIGHT_VALUE = 0.15）由 combatCore 的用例继续盯着。

/* ── 卡死检测（阶段 0b）───────────────────────────────────────────────
 *
 * 它防的是"成功但没进展"的动作：形态切换、开关姿态、把人塞进船又拿出来。
 * 这类动作每一步都合法，`rejected` 记不住（那张表只记被规则拒掉的），
 * 于是 AI 会一直选、一直成功，把一回合的步子烧光，而别人一个都没动。
 *
 * 为什么这几条要单独测：它没有自己的"正面场景"，只有反面——
 * 宁可漏判（靠名额兜着），也不能误判（把正常打法掐断）。
 */
test('卡死检测：同一个动作重复、局面不动，第三次判定卡死', () => {
  const g = aiStallGuard();
  const s = arena();
  const key = '{"type":"UNIT_ACTION","unitId":"u1","actionId":"form"}';
  const fp = aiProgressFingerprint(s);
  assert.equal(g.note(key, fp), false);
  assert.equal(g.note(key, fp), false);
  assert.equal(g.note(key, fp), true, '第 3 次应该判定卡死');
  assert.equal(g.repeats, 2);
});

test('卡死检测：局面真的变了（走了一格）就不算卡死', () => {
  const g = aiStallGuard();
  const s = arena();
  const u = unit(s, 'A', 'militia', 5, 5);
  const key = '{"type":"MOVE","unitId":"u-0","x":6,"y":5}';
  assert.equal(g.note(key, aiProgressFingerprint(s)), false);
  u.x = 6;
  assert.equal(g.note(key, aiProgressFingerprint(s)), false, '局面变了，计数该清零');
  assert.equal(g.repeats, 0);
});

test('卡死检测：换着动作做不算卡死（哪怕局面一直没变）', () => {
  const g = aiStallGuard();
  const s = arena();
  const fp = aiProgressFingerprint(s);
  for (let i = 0; i < 6; i += 1) {
    assert.equal(g.note(i % 2 === 0 ? 'act-a' : 'act-b', fp), false, `第 ${i + 1} 次不该判死`);
  }
  assert.equal(g.repeats, 0);
});

test('指纹：只看玩家看得见的变化——扩展私有状态不算，坐标算', () => {
  const s = arena();
  const u = unit(s, 'A', 'militia', 5, 5);
  const before = aiProgressFingerprint(s);
  u.custom = { form: 'second', charge: 3 };
  assert.equal(aiProgressFingerprint(s), before, 'custom 变了不算进展（否则形态切换这类空转永远抓不到）');
  u.x = 7;
  assert.notEqual(aiProgressFingerprint(s), before, '坐标变了必须算');
});

test('守城任务不变时，出城再入城没有额外的驻军收益', () => {
  const value = (a: number, b: number) => guardMoveScore(a, b, 3, 11);
  assert.ok(value(1, 0) > value(2, 1));
  assert.equal(value(0, 0), 0);
  assert.equal(value(0, 2) + value(2, 1) + value(1, 0), 0);
});

test('连射攻城或打桥仍在消耗攻击次数，不能提前交棒', () => {
  const s = arena();
  const gun = unit(s, 'A', 'militia', 3, 1, { burst: 4 });
  const g = aiStallGuard();
  const key = aiActionKey({ type: 'SIEGE', unitId: gun.id, cityId: s.cities[2]!.id });
  for (let left = 3; left > 0; left--) {
    gun.attacksLeft = left;
    assert.equal(g.note(key, aiProgressFingerprint(s)), false);
  }
  const before = aiProgressFingerprint(s);
  s.cities[2]!.hp -= 1;
  assert.notEqual(aiProgressFingerprint(s), before);
});

test('同盟火力、时代和兵力不计入敌军威胁', () => {
  const s = arena();
  const mine = unit(s, 'A', 'militia', 5, 5);
  const ratio = strengthRatio(s, 'A');
  unit(s, 'B', 'militia', 6, 5, { atk: 40 });
  assert.ok(tacticalMap(s, 'A').exposure(mine).damage > 0);
  assert.ok(strengthRatio(s, 'A') < ratio);
  s.config.level = {
    id: 'level:allies', version: 1, name: '同盟',
    map: {
      id: 'arena', name: '平原', w: s.w, h: s.h,
      rows: Array.from({ length: s.h }, () => '.'.repeat(s.w)),
      citiesA: s.cities.filter(c => c.owner === 'A'), citiesB: s.cities.filter(c => c.owner === 'B'),
    },
    seats: { count: 2, teams: [['A', 'B']] },
  };
  const map = tacticalMap(s, 'A');
  assert.equal(map.exposure(mine).damage, 0);
  assert.equal(map.soon(mine).damage, 0);
  assert.equal(strengthRatio(s, 'A'), ratio);
  assert.equal(planCtxOf(s, 'A').foeArmy, 0);
});

const noShopping = { ...DEFAULT_BUDGET, maxRecruit: 0, maxUpgrade: 0 };

test('撤出致命射程后不会因敌人刚消失就走回去，重新侦察后解除限制', () => {
  const s = arena();
  s.config.aiVision = true;
  const mine = unit(s, 'A', 'militia', 5, 5, { move: 2 });
  const enemy = unit(s, 'B', 'archer', 8, 5, { move: 0, range: 3, atk: 100 });
  const moved = { type: 'MOVE', unitId: mine.id, x: 3, y: 5 } as const;
  noteRetreat(s, s, tacticalMap(s, 'A'), moved);
  mine.x = moved.x;
  s.memory.A.known = [{ id: enemy.id, type: enemy.type, x: enemy.x, y: enemy.y, seenAt: s.turn }];
  s.units = [mine];
  const visible = { earth: [] as number[] };
  const wouldReturn = () => riskyReturn(s, mine, 5, 5, tacticalMap(s, 'A'), visible);
  s.turn += 2;
  assert.ok(wouldReturn());
  const known = s.memory.A.known[0]!;
  known.seenAt = s.turn;
  assert.ok(wouldReturn(), '友军又见同一炮位，射手重新入雾不等于离开');
  visible.earth.push(idx(s, known.x, known.y));
  assert.ok(!wouldReturn(), '重新看清原来的空格后可以回去');
  visible.earth.pop();
  known.x++;
  assert.ok(!wouldReturn(), '已知射手换位时按新情报判断');
  known.x--;
  assert.ok(!riskyReturn(s, mine, 4, 5, tacticalMap(s, 'A'), visible), '可以另选路线');
  s.turn += 2;
  assert.ok(wouldReturn(), '被动等一轮不等于发现射手已离开');
  const target = unit(s, 'B', 'militia', 5, 6, { move: 0 });
  assert.ok(!wouldReturn(), '能出手时允许重新选择这个格子');
  s.units = s.units.filter((u) => u.id !== target.id);
  s.units.push(enemy);
  assert.ok(!wouldReturn());
  s.units = [mine];
  s.memory.A.known = [];
  assert.ok(!wouldReturn());
});

test('相邻两轮只拦没有收益的原路折返，接敌、避险、渡河、受伤与新指令优先', () => {
  const s = arena();
  s.round = 5;
  const u = unit(s, 'A', 'militia', 5, 5, { move: 2, range: 1 });
  s.aiFocus = { A: { rebuilds: { old: { turn: s.turn, round: s.round } } } };
  noteMarch(s, { type: 'MOVE', unitId: u.id, x: 7, y: 5 });
  u.x = 7;
  s.round++;
  const blocked = () => emptyReturn(s, u, 5, 5, tacticalMap(s, 'A'));
  assert.ok(blocked());
  assert.ok(!emptyReturn(s, u, 6, 5, tacticalMap(s, 'A')));
  assert.ok(!emptyReturn(s, u, 5, 5, tacticalMap(s, 'A'), { x: 4, y: 5 }));
  assert.ok(emptyReturn(s, u, 5, 5, tacticalMap(s, 'A'), { x: 0, y: 1 }), '远处的备选渡口不能把步兵拉回原格');
  u.hp--;
  assert.ok(!blocked());
  u.hp++;
  s.round++;
  assert.ok(!blocked());
  s.round--;
  const deck = { source: 'built', id: 'first', type: 'bridge', hp: 40, maxHp: 40, armor: 0 } as const;
  s.tiles[idx(s, 5, 5)] = { terrain: 'water', cityId: null, bridge: deck };
  assert.ok(!blocked(), '从岸上返回桥头可以继续过河');
  s.tiles[idx(s, 7, 5)] = { terrain: 'water', cityId: null, bridge: { ...deck, id: 'second' } };
  assert.ok(blocked(), '两座桥之间来回，没有额外收益时仍属空走');
  const enemy = unit(s, 'B', 'militia', 5, 6, { move: 0, range: 1, atk: 80 });
  assert.ok(!blocked(), '能从原格攻击时可以回去');
  enemy.x = 7;
  assert.ok(!blocked(), '当前遭受威胁时能撤回');
  noteMarch(s, { type: 'ATTACK', unitId: u.id, targetId: enemy.id });
  s.units.pop();
  assert.ok(!blocked(), '出手会打断行军');
  assert.ok(s.aiFocus.A?.rebuilds?.old);
});

test('废墟与空城可以立即回援，普通行军记忆只交给本方', () => {
  const s = arena(), city = s.cities[0]!;
  s.round = 3;
  const u = unit(s, 'A', 'militia', city.x, city.y);
  u.hp--;
  noteMarch(s, { type: 'MOVE', unitId: u.id, x: 0, y: city.y });
  u.x = 0;
  s.round++;
  const blocked = () => emptyReturn(s, u, city.x, city.y, tacticalMap(s, 'A'));
  assert.ok(!blocked());
  unit(s, 'A', 'militia', city.x + 1, city.y);
  assert.ok(blocked(), '旧伤不让一支兵反复挤进有守军的城');
  city.owner = null; city.ruined = true; city.hp = 0;
  assert.ok(!blocked());
  s.fog = true;
  assert.ok(!playerView(s, 'B').state.aiFocus?.A);
  assert.ok(playerView(s, 'A').state.aiFocus?.A?.marches?.[u.id]);
  assert.ok(playerView(s, 'B', true).state.aiFocus?.A?.marches?.[u.id]);
});

test('攻城和移动在实局只复核合法性，射程足够仍须看得见城墙', () => {
  const s = arena(), c = s.cities[2]!;
  s.fog = true;
  const gun = unit(s, 'A', 'artillery', 4, 1, { vision: 1, range: s.w });
  const siege = { type: 'SIEGE', unitId: gun.id, cityId: c.id } as const;
  assert.ok(!validPosition(s, siege));
  assert.ok(!applyAction(s, siege).ok);
  unit(s, 'A', 'militia', c.x - 1, c.y);
  assert.ok(validPosition(s, siege));
  assert.ok(applyAction(s, siege).ok);
  const move = { type: 'MOVE', unitId: gun.id, x: 5, y: 1 } as const;
  assert.ok(validPosition(s, move));
  unit(s, 'B', 'militia', move.x, move.y);
  assert.ok(!validPosition(s, move));
});


test('待命的工程队留出城门，初中级在陆路切断后才追渡口', () => {
  for (const level of ['basic', 'tactic', 'advanced'] as const) {
    const s = arena();
    s.config.aiLevel = level;
    const home = s.cities[0]!;
    const worker = unit(s, 'A', 'laborer', home.x + home.size + 1, home.y, { move: 1, builds: ['bridge'] });
    unit(s, 'B', 'militia', 13, 12);
    const river = Math.floor(s.w / 2);
    for (let y = 0; y < s.h - 1; y++) s.tiles[idx(s, river, y)] = { terrain: 'water', cityId: null };
    const choose = level === 'advanced' ? advancedAction : aiNextAction;
    const stand = choose(structuredClone(s), noShopping);
    assert.notEqual(stand?.type, 'MOVE', '施工范围内无需堵住出口或跨图追逐水面');
    if (level === 'advanced') continue; // 高级由过河计划派工
    s.tiles[idx(s, river, s.h - 1)] = { terrain: 'water', cityId: null };
    const go = choose(s, noShopping);
    assert.ok(go?.type === 'MOVE' && go.unitId === worker.id && go.x > worker.x);
    assert.ok(applyAction(s, go).ok);
  }
});

test('中级不会为远处的废墟抽走受损城唯一守军，能直接接管的援军仍可入城', () => {
  const s = arena(), home = s.cities[0]!, ruin = s.cities[1]!;
  home.hp = Math.floor(home.maxHp / 3);
  ruin.hp = 0; ruin.owner = null; ruin.formerOwner = 'A'; ruin.ruined = true;
  s.players.A.gold = 1000;
  const guard = unit(s, 'A', 'militia', home.x + 1, home.y + 1, { move: 2 });
  unit(s, 'B', 'militia', 13, 12);
  const stay = aiNextAction(structuredClone(s), noShopping);
  assert.ok(stay?.type !== 'MOVE' || stay.unitId !== guard.id || distToCity(stay, home) === 0);
  const other = unit(s, 'A', 'militia', ruin.x + 1, ruin.y - 3, { move: 3 });
  const go = aiNextAction(s, noShopping);
  assert.ok(go?.type === 'MOVE' && go.unitId === other.id && distToCity(go, ruin) === 0);
  assert.ok(applyAction(s, go).ok);
});

test('桥头没有落脚点时外圈先让路，工人能前进后就停止疏散', () => {
  let s = arena();
  const site = { x: 7, y: 7 };
  for (let y = 0; y < s.h; y++) s.tiles[idx(s, site.x, y)] = { terrain: 'water', cityId: null };
  const worker = unit(s, 'A', 'laborer', 4, 7, { move: 2, builds: ['bridge'] });
  unit(s, 'B', 'militia', 12, 12);
  s.players.A.gold = 2000;
  for (let x = 4; x < site.x; x++) for (let y = 4; y <= 10; y++) {
    if (distance(site, { x, y }) <= 3 && (x !== worker.x || y !== worker.y)) {
      unit(s, 'A', 'militia', x, y, { move: 1 });
    }
  }
  const clear = () => yieldBridgeApproach(s, s.units.filter(u => u.owner === 'A'), site, tacticalMap(s, 'A'), new Set());
  const canApproach = () => [...reachableTiles(s, s.units.find(u => u.id === worker.id)!).keys()]
    .some(i => distance(site, { x: i % s.w, y: Math.floor(i / s.w) }) < distance(worker, site));
  assert.ok(!canApproach());
  for (let i = 0; i < s.units.length && !canApproach(); i++) {
    const action = clear();
    assert.ok(action?.type === 'MOVE' && action.unitId !== worker.id);
    if (i === 0) {
      const blocked = new Set(s.units.map(u => u.id));
      assert.equal(yieldBridgeApproach(s, s.units, site, tacticalMap(s, 'A'), blocked), null);
    }
    const result = applyAction(s, action);
    assert.ok(result.ok);
    s = result.state;
  }
  assert.ok(canApproach());
  assert.equal(clear(), null);
});

test('高级 AI 陆路已经畅通且没有修桥计划时不追着候选渡口走', () => {
  const s = arena();
  s.config.aiLevel = 'advanced';
  s.config.aiRecruitCap = 0;
  const worker = unit(s, 'A', 'laborer', 3, 1, { builds: ['bridge'] });
  unit(s, 'B', 'militia', 13, 12);
  s.tiles[idx(s, 6, 1)] = { terrain: 'water', cityId: null };
  const action = advancedAction(s, noShopping);
  assert.ok(action?.type !== 'MOVE' || action.unitId !== worker.id);
});

test('高级 AI 在大批工人堵住城门时能从外圈开始腾出产兵格', () => {
  let s = arena();
  s.config.aiLevel = 'advanced';
  s.config.aiRecruitCap = 0;
  const home = s.cities[0]!;
  unit(s, 'B', 'militia', 12, 12);
  for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) unit(s, 'A', 'farmer', x, y);
  const space = () => recruitSpawnCells(s, home.id, undefined, 'militia').length;
  assert.equal(space(), 0);
  for (let round = 0; round < 3 && !space(); round++) {
    for (let i = 0; i < s.units.length; i++) {
      const action = advancedAction(s, noShopping);
      if (!action || action.type === 'END_TURN') break;
      const next = applyAction(s, action);
      assert.ok(next.ok);
      s = next.state;
    }
    for (let i = 0; i < 2; i++) {
      const end = applyAction(s, { type: 'END_TURN' });
      assert.ok(end.ok && !end.state.winner);
      s = end.state;
    }
  }
  assert.ok(space() > 0);
});

test('高级 AI 刚让出的产兵格不会因待命或收入立即被原工人占回', () => {
  for (const type of ['laborer', 'farmer']) {
    let s = arena();
    s.config.aiLevel = 'advanced';
    s.config.aiRecruitCap = 0;
    const worker = unit(s, 'A', type, 1, 1, type === 'laborer'
      ? { builds: [] } : { incomeByTerrain: { city: 50, plain: 1 } });
    unit(s, 'B', 'militia', 12, 12);
    const move = advancedAction(s, noShopping);
    assert.ok(move?.type === 'MOVE' && move.unitId === worker.id && !s.tiles[idx(s, move.x, move.y)]?.cityId);
    for (const a of [move, { type: 'END_TURN' }, { type: 'END_TURN' }] as const) {
      const next = applyAction(s, a);
      assert.ok(next.ok && !next.state.winner);
      s = next.state;
    }
    const next = advancedAction(s, noShopping);
    assert.ok(next?.type !== 'MOVE' || !s.tiles[idx(s, next.x, next.y)]?.cityId);
  }
});

test('地图另一侧已有多个完工桥段也不能封死必经渡口', () => {
  const s = arena();
  const deck = (x: number, y: number) => ({
    source: 'built' as const, id: 'deck-' + x + '-' + y,
    type: 'bridge', hp: 40, maxHp: 40, armor: 0,
  });
  for (let y = 0; y < s.h; y++) {
    for (let x = 7; x <= 9; x++) s.tiles[idx(s, x, y)] = { terrain: 'water', cityId: null };
    s.tiles[idx(s, 15, y)] = { terrain: 'water', cityId: null, bridge: deck(15, y) };
  }
  unit(s, 'A', 'laborer', 6, 6);
  unit(s, 'A', 'laborer', 6, 8);
  unit(s, 'A', 'militia', 4, 8);
  unit(s, 'B', 'militia', 14, 10);
  s.players.A.gold = 2000;
  let state = s;
  const connected = () => Array.from({ length: s.h }, (_, y) => y)
    .some((y) => [7, 8, 9].every((x) => state.tiles[idx(state, x, y)]?.bridge));
  for (let round = 0; round < 12 && !connected(); round++) {
    for (let step = 0; step < 20; step++) {
      const a = aiNextAction(state, noShopping);
      if (!a || a.type === 'END_TURN') break;
      const result = applyAction(state, a);
      assert.ok(result.ok);
      state = result.state;
    }
    for (let side = 0; side < 2; side++) {
      const result = applyAction(state, { type: 'END_TURN' });
      assert.ok(result.ok);
      state = result.state;
    }
  }
  assert.ok(connected(), '河两岸要出现一条连续的桥面');
});

test('同一笔预留款只为正在攒钱的建设步骤放行，必要的桥除外', () => {
  const s = createMatch({ ...DEFAULT_CONFIG, size: 16, startEra: 4, expansionIds: ['naval'] }, 122702);
  const dock = s.unitTypes['nv-dock']!;
  const ctx = (): AiGoalCtx => ({
    state: s, me: 'A', era: 4, cityCount: 2, count: () => 0, buildSpots: () => [],
    inDanger: () => false, dist: distance, distToNearestCity: () => 1, urgent: false,
    threat: 0, commit: null, scarce: new Set(),
  });
  const budget = (goal: string, step: string) => buildBudgetFor({
    savingFor: 'goal', urgent: false, buildAllowance: 0, targetGoalId: goal, targetStepId: step,
  }, (d) => d.cost, ctx);
  assert.ok(budget('navy', 'shipyard')(dock));
  assert.ok(!budget('navy', 'other')(dock));
  assert.ok(!budget('other', 'shipyard')(dock));
  assert.ok(budget('other', 'other')(s.unitTypes.bridge!));
});

function freshFront() {
  const s = arena();
  s.round = 8;
  const city = s.cities[0]!;
  city.hp = 22;
  city.capturedTurn = s.turn;
  noteRebuild(s, city.id);
  return { s, city };
}

function deploy(s: GameState, choices: Choice[] = [], idle = new Set<string>(), rejected = new Set<string>()) {
  const view = playerView(s, 'A', false, s.config.aiVision !== false);
  const front = rebuiltFront(view.state);
  return defendRebuiltCities(view, front, tacticalMap(view.state, 'A', front), choices, idle, rejected, cityDistanceField);
}

test('只保卫确实重建并仍由我方持有的城，付款当轮和随后两轮有效', () => {
  const { s, city } = freshFront();
  const watch = () => rebuiltFront(s).map(c => c.id);
  assert.deepEqual(watch(), [city.id]);
  assert.deepEqual(rebuiltFront(s, city.id), []);
  s.config.freeRebuild = true;
  assert.deepEqual(watch(), []);
  s.config.freeRebuild = false;
  city.ruined = true;
  assert.deepEqual(watch(), []);
  city.ruined = false;
  city.capturedTurn = s.turn + 1;
  assert.deepEqual(watch(), []);
  city.capturedTurn = s.turn;
  city.owner = 'B';
  assert.deepEqual(watch(), []);
  city.owner = 'A';
  s.round = 10;
  assert.deepEqual(watch(), [city.id]);
  s.round = 11;
  assert.deepEqual(watch(), []);
});

test('空城调动可到达的援军，保留其他城最后一名战斗兵，同轮不重复派遣', () => {
  const { s, city } = freshFront();
  const second = s.cities[1]!;
  const lone = unit(s, 'A', 'militia', second.x, second.y, { move: 14 });
  unit(s, 'A', 'farmer', second.x + 1, second.y);
  const ready = unit(s, 'A', 'militia', 4, 1);
  assert.equal(deploy(s, [], new Set([ready.id])), undefined, '不抽走他城仅存的战斗兵');
  const first = deploy(s)!;
  assert.ok(first && first.move.unitId === ready.id);
  assert.notEqual(first.move.unitId, lone.id);
  assert.equal(distToCity(first.move, city), 0);
  assert.notDeepEqual(deploy(s, [], new Set(), new Set([aiActionKey(first.move)]))?.move, first.move);
  const choices = [{ action: first.move, score: 300 }];
  const actual = deploy(s, choices)!;
  assert.equal(choices.length, 1);
  assert.equal(actual.move, first.move);
  assert.equal(choices[0]!.score, 300);
  const post = () => s.aiFocus?.A?.rebuilds?.[city.id]?.post;
  notePost(s, actual, { type: 'END_TURN' });
  assert.equal(post(), undefined);
  notePost(s, actual, actual.move);
  assert.equal(post()?.unitId, ready.id);
  assert.equal(deploy(s), undefined);
  const next = applyAction(s, actual.move);
  assert.ok(next.ok);
  assert.ok(cityGarrison(next.state, city).some(u => u.id === ready.id));
});

test('仅存守军不为普通推进空城，仍允许离城歼敌，危险阵地允许撤离', () => {
  const { s, city } = freshFront();
  const guard = unit(s, 'A', 'militia', city.x + 1, city.y);
  const move: Choice = { action: { type: 'MOVE', unitId: guard.id, x: 3, y: 1 }, score: 60 };
  const choices = [move];
  deploy(s, choices);
  assert.equal(choices.length, 0);
  const enemy = unit(s, 'B', 'militia', 4, 1, { armor: 0, maxHp: 1 });
  choices.push(move);
  deploy(s, choices);
  assert.ok(choices.includes(move));
  s.units = s.units.filter(u => u.id !== enemy.id);
  const gun = unit(s, 'B', 'archer', 2, 4, { atk: 100, range: 3, move: 0 });
  gun.acted = gun.moved = true;
  const danger = [move];
  deploy(s, danger);
  assert.ok(danger.includes(move));
});

test('重建阵地用已见敌人的下一轮完整移动力。河道截断射击路线后解除威胁', () => {
  const { s, city } = freshFront();
  const guard = unit(s, 'A', 'militia', 2, 2);
  const enemy = unit(s, 'B', 'militia', 6, 2, { atk: 42, move: 3, range: 1 });
  Object.assign(enemy, { moved: true, acted: true, moveSpent: 3, attacksLeft: 0 });
  const danger = () => visibleCityFire(playerView(s, 'A'), 'A', city, undefined, true);
  assert.equal(danger()[0]?.needsMove, true);
  assert.equal(visibleCityFire(playerView(s, 'A'), 'A', city).length, 0);
  assert.ok(tacticalMap(s, 'A', rebuiltFront(s)).exposure(guard).damage > 0);
  for (let y = 0; y < s.h; y++) s.tiles[idx(s, 4, y)]!.terrain = 'water';
  assert.equal(danger().length, 0);
  assert.equal(tacticalMap(s, 'A', rebuiltFront(s)).exposure(guard).damage, 0);
});

test('守城援军已经在同一敌军致命火力里时，能换位先手连射，不能又挨一支火力', () => {
  const { s } = freshFront();
  const gun = unit(s, 'B', 'militia', 4, 2, { range: 1, move: 5, atk: 100, maxHp: 52, armor: 0 });
  Object.assign(gun, { moved: true, acted: true, moveSpent: 5, attacksLeft: 0 });
  const ally = unit(s, 'A', 'archer', 8, 2, { move: 1, range: 3, atk: 12, burst: 3, maxHp: 30 });
  const propose = () => {
    const choices: Choice[] = [];
    deploy(s, choices);
    return choices.find(c => c.action.type === 'MOVE' && c.action.unitId === ally.id)?.action;
  };
  const shot = propose();
  assert.ok(shot?.type === 'MOVE');
  const step = applyAction(s, shot);
  assert.ok(step.ok);
  const attack = applyAction(step.state, { type: 'ATTACK', unitId: ally.id, targetId: gun.id });
  assert.ok(attack.ok);
  assert.equal(attack.state.units.find(u => u.id === ally.id)?.hp, ally.hp);
  ally.attacksLeft = 1;
  assert.equal(propose(), undefined, '剩余一发伤害太低，不能把整轮火力算进来');
  ally.attacksLeft = 3;
  unit(s, 'B', 'archer', 7, 5, { move: 0, range: 3, atk: 10 });
  assert.equal(propose(), undefined, '新射位进入额外火力范围');
});

test('远程援军部署后能开火，看不见的敌军位置不应改变布防', () => {
  const { s, city } = freshFront();
  s.config.aiVision = s.fog = true;
  unit(s, 'A', 'militia', 2, 2).moved = true;
  const cover = unit(s, 'A', 'archer', 5, 2, { move: 3, vision: 5, range: 5 });
  const enemy = unit(s, 'B', 'militia', 13, 13);
  refreshMemory(s);
  const fog = playerView(s, 'A', false, true);
  assert.ok(!fog.state.units.some(u => u.id === enemy.id));
  const before = JSON.stringify(s);
  const pick = deploy(s);
  assert.equal(JSON.stringify(s), before);
  assert.ok(pick && pick.site === city.id && pick.move.unitId === cover.id);
  enemy.y--;
  assert.deepEqual(deploy(s), pick);
  const r = applyAction(s, pick.move);
  assert.ok(r.ok);
  const at = r.state.units.find(v => v.id === cover.id)!;
  assert.equal(at.acted, false);
  assert.ok(distToCity(at, city) <= 2);
  const known = new Set(fog.visible);
  assert.ok(playerView(r.state, 'A', false, true).visible.some(i => !known.has(i) &&
    canStrike(r.state, at, { ...enemy, x: i % s.w, y: Math.floor(i / s.w) })));
});


for (const [level, choose] of [['basic', aiNextAction], ['tactic', aiNextAction], ['advanced', advancedAction]] as const) {
  function crossing() {
    const s = arena();
    s.config.aiLevel = level;
    const guard = unit(s, 'A', 'militia', 2, 1, { atk: 25, move: 1, range: 1 });
    guard.moved = true;
    const enemy = unit(s, 'B', 'militia', 13, 12);
    s.tiles[idx(s, 3, 1)] = {
      terrain: 'water', cityId: null,
      bridge: { source: 'built', id: 'deck', type: 'bridge', hp: 40, maxHp: 40, armor: 0 },
    };
    return { s, guard, enemy };
  }
  test(level + ' 无威胁不拆中立桥，有敌军近逼仍能断桥，桥上友军优先', () => {
    const { s, guard, enemy } = crossing();
    assert.ok(applyAction(s, {
      type: 'ATTACK', unitId: guard.id, targetId: 'deck', x: 3, y: 1,
    }).ok, '中立桥仍可由玩家手动拆除');
    assert.notEqual(choose(s, noShopping)?.type, 'ATTACK');
    enemy.x = 5; enemy.y = 1;
    const shot = choose(s, noShopping);
    assert.ok(shot?.type === 'ATTACK' && shot.targetId === 'deck');
    assert.ok(applyAction(s, shot).ok);
    const ally = unit(s, 'A', 'militia', 3, 1);
    ally.acted = ally.moved = true;
    assert.notEqual(choose(s, noShopping)?.type, 'ATTACK');
  });
  test(level + ' 不对打不穿的桥和敌兵浪费纯普攻', () => {
    const { s, enemy } = crossing();
    enemy.x = 5; enemy.y = 1;
    const deck = s.tiles[idx(s, 3, 1)]!.bridge!;
    assert.ok(deck.source === 'built');
    deck.armor = 1000;
    assert.notEqual(choose(s, noShopping)?.type, 'ATTACK');
    enemy.x = 2; enemy.y = 2;
    s.unitTypes[enemy.type]!.armor = 1000;
    assert.notEqual(choose(s, noShopping)?.type, 'ATTACK');
  });
  test(level + ' 穿林等移动被动不构成白吃反击的理由', () => {
    const { s, guard, enemy } = crossing();
    const def = s.unitTypes[guard.type]!;
    def.abilities = ['forest-walk'];
    def.atk = 1;
    enemy.x = 2; enemy.y = 2;
    s.unitTypes[enemy.type]!.armor = 1000;
    s.tiles[idx(s, 3, 1)] = { terrain: 'water', cityId: null };
    assert.equal(previewAttack(s, guard, enemy).toDefender, 0);
    assert.notEqual(choose(s, noShopping)?.type, 'ATTACK');
    def.abilities = ['knockback'];
    const preview = previewAttack(s, guard, enemy);
    assert.equal(preview.toDefender, 0);
    assert.ok(!ineffectiveBasicHit(s, def, guard, preview), '零伤害但能击退时仍可出手');
    const push = applyAction(s, { type: 'ATTACK', unitId: guard.id, targetId: enemy.id });
    assert.ok(push.ok && push.state.units.find((u) => u.id === enemy.id)?.y === 3);
  });
  test(level + ' 造船坞与去岸边选址共用预留预算，解除预留才靠岸施工', () => {
    const s = createMatch({
      ...DEFAULT_CONFIG, size: 16, startEra: 4, aiOpponent: true, aiLevel: level,
      aiBrain: 'script', aiSeats: ['A', 'B'], firstSide: 'A', campaignV2: true,
      expansionIds: [...DEFAULT_CONFIG.expansionIds, 'era-arms', 'air', 'naval'],
    }, 122702);
    s.round = 5; s.turn = 9; s.fog = false; s.config.aiVision = false; s.config.aiRecruitCap = 0;
    s.players.A.gold = 805;
    s.units = [];
    s.unitTypes.foreman = { ...s.unitTypes.foreman!, builds: ['nv-dock'] };
    const add = (type: string, x: number, y: number, owner: PlayerId, busy: boolean) => {
      s.units.push({ id: type + s.units.length, owner, type, x, y, hp: s.unitTypes[type]!.maxHp,
        kills: 0, moved: busy, acted: busy });
    };
    add('foreman', 14, 14, 'A', false);
    for (let i = 0; i < 6; i++) add('militia', i + 4, 7, 'A', true);
    add('militia', 6, 2, 'B', true);
    const plan = (level === 'advanced' ? advancedPlan : aiDebugPlan)(structuredClone(s), 'A');
    assert.equal(plan.savingFor, 'era');
    assert.ok(plan.buildAllowance < s.unitTypes['nv-dock']!.cost);
    const saving = choose(structuredClone(s), { ...noShopping, maxUpgrade: 1 });
    assert.equal(saving?.type, 'UPGRADE', '施工会挤占升时代的预留款，应先升级');
    const go = choose(s, noShopping);
    assert.ok(go?.type === 'MOVE' && go.unitId === 'foreman0');
    const atShore = applyAction(s, go);
    assert.ok(atShore.ok);
    const build = choose(atShore.state, noShopping);
    assert.ok(build?.type === 'BUILD' && build.unitType === 'nv-dock');
    assert.ok(applyAction(atShore.state, build).ok);
  });
  test(level + ' 遇到已经拒绝的孵化位置会选另一个', () => {
    const s = arena();
    s.config.aiLevel = level;
    s.pendingEgg = { owner: 'A', type: 'militia', x: 5, y: 5, radius: 1, hpRatio: 1 };
    const first = choose(s, noShopping);
    assert.ok(first?.type === 'PLACE_EGG');
    const next = choose(s, noShopping, new Set([aiActionKey(first)]));
    assert.ok(next?.type === 'PLACE_EGG' && aiActionKey(first) !== aiActionKey(next));
  });
  test(level + ' 重建后由援军接管空城，调动不会消耗攻击或借用其它回合', () => {
    const { s, city } = freshFront();
    s.config.aiLevel = level;
    s.config.aiRecruitCap = 0;
    const relief = unit(s, 'A', 'militia', 4, 1);
    unit(s, 'B', 'militia', 13, 12);
    const action = choose(s, noShopping);
    assert.ok(action?.type === 'MOVE' && action.unitId === relief.id && distToCity(action, city) === 0);
    assert.equal(s.aiFocus?.A?.rebuilds?.[city.id]?.post?.turn, s.turn);
    const next = applyAction(s, action);
    assert.ok(next.ok);
    assert.ok(cityGarrison(next.state, city).some(u => u.id === relief.id && !u.acted));
  });
  test(level + ' 重建后优先压制贴城敌军，能直接开火时不分派盲目移动', () => {
    const { s, city } = freshFront();
    s.config.aiLevel = level;
    s.config.aiRecruitCap = 0;
    const cover = unit(s, 'A', 'archer', 2, 2, { move: 2, range: 4, atk: 35 });
    const gun = unit(s, 'B', 'archer', 3, 2, { atk: 20, range: 4, maxHp: 6 });
    gun.acted = gun.moved = true;
    const action = choose(s, noShopping);
    assert.ok(action?.type === 'ATTACK' && action.unitId === cover.id && action.targetId === gun.id);
    const next = applyAction(s, action);
    assert.ok(next.ok && !next.state.units.some(u => u.id === gun.id));
    assert.equal(s.aiFocus?.A?.rebuilds?.[city.id]?.post, undefined);
  });
  test(level + ' 重建前只按记忆侦察，看清敌炮才开火，旧炮位已空就直接修城', () => {
    const s = arena();
    s.config.aiLevel = level;
    s.config.aiRecruitCap = 0;
    s.config.aiVision = true;
    s.fog = true;
    const ruin = s.cities[0]!;
    ruin.owner = null; ruin.ruined = true; ruin.formerOwner = 'A'; ruin.hp = 0;
    ruin.capturedTurn = s.turn - 1;
    const guard = unit(s, 'A', 'militia', ruin.x, ruin.y, { vision: 2 });
    guard.moved = true;
    const scout = unit(s, 'A', 'scout', 4, 4, { vision: 2, move: 4, range: 1 });
    const cover = unit(s, 'A', 'archer', 3, 3, { vision: 2, range: 6, atk: 50 });
    cover.moved = true;
    unit(s, 'B', 'militia', 12, 13);
    const gun = unit(s, 'B', 'archer', 8, 2, { range: 6, move: 0, atk: 45, maxHp: 8 });
    gun.acted = gun.moved = true;
    s.players.A.gold = 300;
    refreshMemory(s);
    s.memory.A.known = [{ id: gun.id, type: gun.type, x: gun.x, y: gun.y, seenAt: s.turn - 1 }];
    const gone = structuredClone(s);
    gone.units.find(u => u.id === gun.id)!.x = 13;
    const seen = (state: GameState) => playerView(state, 'A', false, true).state.units.some(u => u.id === gun.id);
    assert.ok(!seen(s) && !seen(gone));
    const unsupported = structuredClone(s);
    unsupported.units.find(u => u.id === cover.id)!.acted = true;
    unsupported.units.find(u => u.id === scout.id)!.hp = 1;
    choose(unsupported, noShopping);
    assert.ok(!unsupported.aiFocus?.A?.surveyed, '失去友军掩护，不能把重伤的斥候送进旧炮位');
    const first = choose(s, noShopping);
    assert.deepEqual(choose(gone, noShopping), first, '藏在雾中的真实位置不能改变第一手');
    assert.ok(first?.type === 'MOVE' && first.unitId === scout.id);
    assert.ok(s.aiFocus?.A?.surveyed?.sites.includes(ruin.id));
    const actual = applyAction(s, first), empty = applyAction(gone, first);
    assert.ok(actual.ok && empty.ok);
    assert.ok(seen(actual.state) && !seen(empty.state));
    assert.equal(choose(empty.state, noShopping)?.type, 'REBUILD');
    const fire = choose(actual.state, noShopping);
    assert.ok(fire?.type === 'ATTACK' && fire.unitId === cover.id && fire.targetId === gun.id);
    const clear = applyAction(actual.state, fire);
    assert.ok(clear.ok && !clear.state.units.some(u => u.id === gun.id));
    const action = choose(clear.state, noShopping);
    assert.ok(action?.type === 'REBUILD' && action.unitId === guard.id && action.cityId === ruin.id);
  });
  test(level + ' 重建前按实际攻城射程判断高地俯射，原地打不到城墙时不空等', () => {
    const flat = arena();
    flat.config.aiLevel = level;
    flat.config.aiRecruitCap = 0;
    flat.players.A.gold = 300;
    const site = flat.cities[0]!;
    site.owner = null; site.ruined = true; site.formerOwner = 'A'; site.hp = 0;
    site.capturedTurn = flat.turn - 1;
    unit(flat, 'A', 'militia', site.x, site.y).moved = true;
    const gun = unit(flat, 'B', 'archer', 8, 2, { atk: 48, range: 5, move: 0 });
    gun.moved = gun.acted = true;
    const high = structuredClone(flat);
    high.tiles[idx(high, gun.x, gun.y)]!.terrain = 'plateau';
    assert.equal(choose(flat, noShopping)?.type, 'REBUILD');
    assert.notEqual(choose(high, noShopping)?.type, 'REBUILD');
  });
  test(level + ' 刚重建又失守时先缓一缓，最后一城和免费重建不受影响', () => {
    const s = arena();
    s.config.aiLevel = level;
    s.config.aiRecruitCap = 0;
    s.round = 1;
    const ruin = s.cities[0]!;
    ruin.ruined = true; ruin.owner = null; ruin.formerOwner = 'A'; ruin.hp = 0;
    unit(s, 'A', 'militia', ruin.x, ruin.y).moved = true;
    unit(s, 'B', 'militia', 13, 12);
    s.players.A.gold = 2000;
    assert.equal(choose(s, noShopping)?.type, 'REBUILD');
    ruin.capturedTurn = s.turn + 1;
    s.turn += 2; s.round++;
    assert.notEqual(choose(s, noShopping)?.type, 'REBUILD');
    const emergency = structuredClone(s);
    emergency.cities = emergency.cities.filter((c) => c.owner !== 'A');
    assert.equal(choose(emergency, noShopping)?.type, 'REBUILD');
    const free = structuredClone(s);
    free.config.freeRebuild = true;
    assert.equal(choose(free, noShopping)?.type, 'REBUILD');
    s.round += 2; s.turn += 4;
    assert.equal(choose(s, noShopping)?.type, 'REBUILD');
  });
}

// 同一张手摆地图只换一项条件，考察决策关系，允许兵种价格、名字和具体评分变化。
function fronts() {
  const s = arena();
  s.turn = s.round = 1;
  s.unitTypes = Object.fromEntries(Object.entries(s.unitTypes).map(([id, d]) => [id, { ...d }]));
  s.config.startEra = 2;
  for (const city of s.cities) city.era = s.config.startEra;
  s.players.A.gold = 2 * upgradeCostOf(s, s.cities[0]!)!;
  for (const [x,y] of [[3,1],[3,2],[2,3],[3,12],[3,13]] as const) unit(s, 'A', 'militia', x, y);
  return s;
}

function readOrder(s: GameState) {
  const v = playerView(s, s.current, false, s.config.aiVision !== false);
  const fields = new Map(v.state.cities.filter(c => c.owner !== s.current)
    .map(c => [c.id, cityDistanceField(v.state, c)]));
  return { v, fields, op: campaignOrder(v, fields, cityDistanceField) };
}

test('城门有路、守军已出动或受命留守时不再让城外工人挪位，确实围死仍需开路', () => {
  const s = fronts(), home = s.cities[0]!;
  s.units = [];
  const lead = unit(s, 'A', 'militia', home.x, home.y);
  const nobody = new Set<string>();
  assert(!needsExit(s, home, nobody));
  for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) {
    if (x !== lead.x || y !== lead.y) unit(s, 'A', 'farmer', x, y);
  }
  assert(needsExit(s, home, nobody));
  assert(!needsExit(s, home, new Set([lead.id])));
  lead.moved = true;
  assert(!needsExit(s, home, nobody));
  lead.moved = false;
  s.units = s.units.filter(u => u.x !== home.x - 1 || u.y !== home.y);
  assert(!needsExit(s, home, nobody));
});

test('抢渡需要真实陆路，断开的水面和远离进攻路线的浅滩不能充当渡口', () => {
  const s = fronts();
  for (let y = 0; y < s.h; y++) s.tiles[y * s.w + 7]!.terrain = 'water';
  assert.equal(readOrder(s).op, undefined);
  s.tiles[s.w + 7]!.terrain = 'shallow';
  const order = readOrder(s).op!;
  assert.equal(order.aim, 'cross');
  assert.equal(s.tiles[order.ford!]!.terrain, 'shallow');
  for (let y = 0; y < s.h; y++) s.tiles[y * s.w + 7]!.terrain = 'plain';
  s.tiles[7 * s.w + 7]!.terrain = 'shallow';
  assert.notEqual(readOrder(s).op?.aim, 'cross');
});

test('在敌军到达前有可用的回本地才先投资，工人走不到的高产格不算', () => {
  const s = fronts();
  for (const d of Object.values(s.unitTypes)) {
    if (d.category === 'economy') d.incomeByTerrain = { forest: d.cost, city: 0 };
  }
  s.tiles[7 * s.w + 7]!.terrain = 'forest';
  assert.equal(readOrder(s).op?.aim, 'tech');
  s.tiles[s.w]!.terrain = 'forest';
  const found = readOrder(s).op!;
  assert.equal(found.aim, 'expand');
  assert.equal(s.unitTypes[found.buys![0]!]!.category, 'economy');
  unit(s, 'A', 'militia', 0, 1);
  assert.notEqual(readOrder(s).op?.aim, 'expand');
});

test('城边出现可见的火力就回防，视野外兵力和敌方存款不能改变战役部署', () => {
  const s = fronts();
  s.fog = true; s.config.aiVision = true;
  const u = unit(s, 'B', 'archer', 12, 12);
  const before = readOrder(s);
  assert(!before.v.state.units.some(e => e.id === u.id));
  u.x = 13; s.players.B.gold += s.players.A.gold;
  assert.deepEqual(readOrder(s).op, before.op);
  u.x = 3; u.y = 0;
  const seen = readOrder(s);
  assert(seen.v.state.units.some(e => e.id === u.id));
  assert.equal(seen.op?.aim, 'guard');
  assert.equal(seen.op?.home, s.cities[0]!.id);
  assert(!seen.op.wing);
});

test('侧翼结伴行动，换轮保持同伴，兵力不足或目标易主后解除分兵', () => {
  const s = fronts();
  const { fields, op } = readOrder(s);
  assert(op?.wing && op.wing.units.length >= 2 && op.main !== op.wing.target);
  const march = formations(s, op, fields, new Set());
  assert.equal(march.get(op.wing.units[0]!)?.target, op.wing.target);
  const busy = new Set(op.wing.units.slice(1));
  const thin = formations(s, op, fields, busy);
  assert(![...thin.values()].some(t => t.target === op.wing!.target));
  for (const id of busy) assert(!thin.has(id));
  s.aiFocus = { A: { campaign: op } };
  s.round!++; s.turn += 2;
  assert.deepEqual(readOrder(s).op?.wing, op.wing);
  s.cities.find(c => c.id === op.wing!.target)!.owner = 'A';
  assert(!readOrder(s).op?.wing);
});

test('战役编队不覆盖玩家的指挥、独立玩法、旧矿区或隐藏的地形', () => {
  const s = fronts();
  const { fields, v } = readOrder(s);
  assert(campaignOrder(v, fields, cityDistanceField));
  assert(!campaignOrder({ ...v, terrainHidden: true }, fields, cityDistanceField));
  s.orderDirectives = { A: { strategy: 'hold' } };
  assert(!readOrder(s).op);
  s.orderDirectives = { A: { strategy: 'auto', target: { seat: 'B' } } };
  assert(!readOrder(s).op);
  delete s.orderDirectives;
  for (const options of [{ commanderMode: true }, { godMode: true }, { holdWinner: true },
      { extractZoneId: 'zone' }, { examId: 'exam' }, { aiLevel: 'basic' }] as const) {
    assert(!readOrder({ ...s, config: { ...s.config, ...options } } as GameState).op);
  }
  assert(!readOrder({ ...s, mineSites: [{ x: 7, y: 7 }] } as GameState).op);
});

test('已出动前队后留够掩护费用，额外收入足够才兼顾升代，攻击不参与开支排序', () => {
  const s = fronts();
  for (let y = 0; y < s.h; y++) s.tiles[y * s.w + 7]!.terrain = y === 1 ? 'shallow' : 'water';
  const op = readOrder(s).op!;
  const home = s.cities.find(c => c.id === op.home)!;
  const lead = op.buys![0]!, escort = op.buys![1]!;
  assert(lead && escort && lead !== escort);
  const first = applyAction(s, { type: 'RECRUIT', cityId: home.id, unitType: lead });
  assert(first.ok);
  const after = first.state;
  const price = upgradeCostOf(after, home)!;
  after.players.A.gold = price;
  const pending = spending(after, op)!;
  assert.equal(pending.buy, escort);
  const choices: Choice[] = [
    { action: { type: 'UPGRADE', cityId: home.id }, score: 2 },
    { action: { type: 'RECRUIT', unitType: escort, cityId: home.id }, score: 1 },
    { action: { type: 'ATTACK', unitId: 'ally', targetId: 'enemy' }, score: 3 },
  ];
  const rich = structuredClone(choices);
  const attack = structuredClone(choices[2]);
  rankSpending(choices, pending);
  assert(!choices.some(c => c.action.type === 'UPGRADE'));
  assert.deepEqual(choices.find(c => c.action.type === 'ATTACK'), attack);
  after.players.A.gold += (op.reserve ?? 0) + recruitPriceOf(after, 'A', after.unitTypes[escort]!).gold;
  rankSpending(rich, spending(after, op)!);
  assert(rich.some(c => c.action.type === 'UPGRADE'));
  assert.deepEqual(rich.find(c => c.action.type === 'ATTACK'), attack);
});

test('孤军在渡口前等掩护，队友赶上后放行，不把过河的人叫回来', () => {
  const s = fronts();
  for (let y = 0; y < s.h; y++) s.tiles[y * s.w + 7]!.terrain = y === 1 ? 'shallow' : 'water';
  const { fields, op } = readOrder(s);
  assert(op && op.ford !== undefined);
  const lead = s.units[0]!, cover = s.units[1]!;
  lead.x = 6;
  cover.moved = true; s.unitTypes[cover.type]!.range = 2;
  const delta = (x: number) => {
    const group = formations(s, op, fields, new Set()).get(lead.id)!;
    return marchScore(s, lead, x, 1, group, tacticalMap(s, 'A'));
  };
  const exposed = delta(7);
  cover.x = 6; cover.y = 2;

  assert(exposed < 0 && delta(7) >= 0);
  lead.x = 8;
  assert.equal(delta(7), 0);
});

for (const [level, choose] of [['tactic', aiNextAction], ['advanced', advancedAction]] as const) {
  test(`${level} 看不见废墟另一角的守军时，不下达注定失败的重建，也不记录为已重建`, () => {
    const s = fronts();
    s.config.aiLevel = level;
    s.fog = s.config.aiVision = true;
    s.units = [];
    const site = s.cities[0]!;
    site.ruined = true; site.owner = null; site.hp = 0; site.size = 3; site.formerOwner = 'A';
    for (let y = site.y; y < site.y + site.size; y++) for (let x = site.x; x < site.x + site.size; x++) {
      s.tiles[y * s.w + x] = { terrain: 'city', cityId: site.id };
    }
    const ally = unit(s, 'A', 'militia', site.x, site.y, { vision: 1 });
    ally.moved = true;
    const foe = unit(s, 'B', 'militia', site.x + site.size - 1, site.y + site.size - 1);
    const v = playerView(s, 'A', false, true).state;
    assert(!v.units.some(u => u.id === foe.id));
    const visible = rebuildActionFor(v, v.cities.find(c => c.id === site.id)!)!;
    assert(visible && !applyAction(s, visible).ok);
    for (const last of [false, true]) {
      const match = structuredClone(s);
      if (last) match.cities = match.cities.filter(c => c.owner !== 'A');
      const a = choose(match, noShopping);
      assert.notEqual(a?.type, 'REBUILD');
      assert(!match.aiFocus?.A?.rebuilds?.[site.id]);
      if (a) assert(applyAction(match, a).ok);
      match.units = match.units.filter(u => u.id !== foe.id);
      assert.equal(choose(match, noShopping)?.type, 'REBUILD');
    }
  });

  test(`${level} 的战役决策遵守招募和升代限额，点名操作不建立自主分工`, () => {
    const s = fronts();
    s.config.aiLevel = level;
    const manual = structuredClone(s);
    choose(manual, { ...DEFAULT_BUDGET, orderSite: s.cities[0]!.id });
    assert(!manual.aiFocus?.A?.campaign);
    const a = choose(s, { ...DEFAULT_BUDGET, recruited: s.w * s.h, upgraded: 1 });
    assert(a?.type !== 'RECRUIT' && a?.type !== 'UPGRADE');
    const before = s.aiFocus?.A?.campaign;
    assert(before && before.turn === s.turn);
    const loaded: GameState = JSON.parse(JSON.stringify(s));
    assert.deepEqual(choose(loaded), choose(s));
    assert.equal(s.aiFocus?.A?.campaign?.main, before.main);
  });
}

// 第六阶段。用真兵种走决策入口和规则结算，按实战计算凑出两人能合击的剩余生命。
function firingLine(level: 'tactic' | 'advanced', era: 2 | 5): GameState {
  const s = createMatch({
    ...DEFAULT_CONFIG, size: 16, startEra: era, playerCount: 2, aiOpponent: true, aiLevel: level,
    aiBrain: 'script', aiSeats: ['A', 'B'], firstSide: 'A', mapStyle: 'open',
    expansionIds: [...DEFAULT_CONFIG.expansionIds, ...(era === 5 ? ['era-arms', 'pack-contemporary', 'naval', 'air'] : [])],
  }, era === 2 ? 126612 : 126601);
  s.fog = era === 5;
  s.turn = 15;
  s.round = 8;
  s.players.A.gold = era === 5 ? 450 : 0;
  s.players.B.gold = 10;
  s.units = [];
  s.cities = (['A', 'B'] as const).map((owner, i) =>
    ({ ...s.cities.find(c => c.owner === owner)!, x: i ? 13 : 3, y: i ? 12 : 6 }));
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
    const c = s.cities.find(c => x >= c.x && y >= c.y && x < c.x + c.size && y < c.y + c.size);
    s.tiles[y * s.w + x] = { terrain: c ? 'city' : 'plain', cityId: c?.id ?? null };
  }
  return s;
}
function soldier(s: GameState, owner: PlayerId, type: string, x: number, y = 6): Unit {
  const u: Unit = {
    id: 'u' + s.nextUnitSeq++, type, owner, x, y, hp: s.unitTypes[type]!.maxHp,
    kills: 0, moved: false, acted: false,
  };
  s.units.push(u);
  return u;
}

for (const [level, choose] of [['tactic', aiNextAction], ['advanced', advancedAction]] as const) {
  test(`${level} 守城订单按侦察到的空袭换防，隐藏目标不改变决定，点名和预算仍有效`, () => {
    const s = firingLine(level, 5);
    const unseen = structuredClone(s);
    const plane = soldier(s, 'B', 'af_fighter', 7);
    assert(!playerView(s, 'A', false, true).state.units.some(u => u.id === plane.id));
    assert.deepEqual(choose(structuredClone(s)), choose(unseen));
    const scout = soldier(s, 'A', 'scout', 5, 5);
    scout.moved = scout.acted = true;
    assert(playerView(s, 'A', false, true).state.units.some(u => u.id === plane.id));
    const cityId = s.cities[0]!.id;
    const manual = choose(structuredClone(s), { ...DEFAULT_BUDGET, order: 'tank', orderSite: cityId });
    assert.deepEqual(manual, { type: 'RECRUIT', cityId, unitType: 'tank' });
    // 高级 AI 的名额至少等于可用产能，按实际已用名额封住产线。
    const blocked = choose(structuredClone(s), { ...DEFAULT_BUDGET, recruited: s.w * s.h });
    assert(blocked?.type !== 'RECRUIT');
    const a = choose(s);
    assert(a?.type === 'RECRUIT' && a.cityId === cityId && a.unitType === 'mod_flak');
    const r = applyAction(s, a);
    assert(r.ok);
    const gun = r.state.units.find(u => u.type === a.unitType)!;
    assert(gun.acted && gun.moved && canStrike(r.state, gun, plane));
    assert(previewAttack(r.state, gun, plane).toDefender >= plane.hp);
  });

  test(`${level} 长弓先手骑士收尾，敌方有反击时两人都不掉血`, () => {
    const s = firingLine(level, 2);
    const knight = soldier(s, 'A', 'knight', 6);
    const bow = soldier(s, 'A', 'longbow', 4);
    const enemy = soldier(s, 'B', 'spearman', 7);
    knight.moved = bow.moved = true;
    enemy.hp = previewAttack(s, knight, enemy).toDefender + previewAttack(s, bow, enemy).toDefender;
    assert(previewAttack(s, knight, enemy).toAttacker > 0);
    const a = choose(s);
    assert(a?.type === 'ATTACK' && a.unitId === bow.id && a.targetId === enemy.id);
    const r = applyAction(s, a);
    assert(r.ok);
    const next = choose(r.state);
    assert(next?.type === 'ATTACK' && next.unitId === knight.id && next.targetId === enemy.id);
    const end = applyAction(r.state, next);
    assert(end.ok);
    assert(!end.state.units.some(u => u.id === enemy.id));
    for (const own of [bow, knight]) assert.equal(end.state.units.find(u => u.id === own.id)?.hp, own.hp);
  });

  test(`${level} 骑士能收尾时保留长弓的另一条射线`, () => {
    const s = firingLine(level, 2);
    const knight = soldier(s, 'A', 'knight', 6);
    const bow = soldier(s, 'A', 'longbow', 4);
    const weak = soldier(s, 'B', 'spearman', 7);
    const flank = soldier(s, 'B', 'knight', 4, 4);
    knight.moved = bow.moved = true;
    weak.hp = Math.min(previewAttack(s, bow, weak).toDefender, previewAttack(s, knight, weak).toDefender);
    assert(!canStrike(s, knight, flank) && canStrike(s, bow, flank));
    const a = choose(s);
    assert(a?.type === 'ATTACK' && a.unitId === knight.id && a.targetId === weak.id);
    const r = applyAction(s, a);
    assert(r.ok);
    const b = choose(r.state);
    assert(b?.type === 'ATTACK' && b.unitId === bow.id && b.targetId === flank.id);
    assert(applyAction(r.state, b).ok);
  });
}

test('一发守军炮弹不能同时覆盖两架飞机，刚买的防空兵计入下轮；拒单或钱不够时不换兵', () => {
  const s = firingLine('tactic', 5);
  const city = s.cities[0]!;
  const gun = soldier(s, 'A', 'mod_atgun', 5, 5);
  gun.acted = true;
  const one = soldier(s, 'B', 'af_fighter', 7, 7);
  one.hp = 1;
  const order = { type: 'RECRUIT', cityId: city.id, unitType: 'tank' } as const;
  const check = (v: GameState, rejected = new Set<string>()) => counterRecruit(v, order,
    ['tank', 'mod_flak'].map(id => ({
      def: v.unitTypes[id]!, gold: recruitPriceOf(v, 'A', v.unitTypes[id]!, { kind: 'city', city }).gold,
      spawn: recruitSpawnCells(v, city.id, undefined, id)[0]!,
    })), rejected);
  assert(canStrike(s, gun, one));
  assert.equal(check(s), order);
  const two = soldier(s, 'B', 'af_fighter', 7);
  two.hp = 1;
  assert(canStrike(s, gun, two));
  const buy = check(s);
  assert.equal(buy.unitType, 'mod_flak');
  // 同威胁的两架飞机。老炮够得着两架，新兵出门只能打其中一架。交换出场顺序不该漏防。
  s.units.reverse();
  assert.deepEqual(check(s), buy);
  assert.equal(check(s, new Set([aiActionKey(buy)])), order);
  const r = applyAction(s, buy);
  assert(r.ok);
  r.state.players.A.gold = s.players.A.gold;
  assert.equal(check(r.state), order);
  s.players.A.gold = 0;
  assert.equal(check(s), order);
});

test('没有安全收尾时维持原指令，不能借用另一队的火力或触发指定攻击', () => {
  const s = firingLine('advanced', 2);
  const k = soldier(s, 'A', 'knight', 6);
  const b = soldier(s, 'A', 'longbow', 4);
  const e = soldier(s, 'B', 'spearman', 7);
  const lead = { type: 'ATTACK', unitId: k.id, targetId: e.id } as const;
  const second = { type: 'ATTACK', unitId: b.id, targetId: e.id } as const;
  const options = [{ action: lead, score: 2 }, { action: second, score: 1 }];
  assert.equal(combineFire(s, lead, options), lead);
  e.hp = previewAttack(s, k, e).toDefender + previewAttack(s, b, e).toDefender;
  assert.equal(combineFire(s, lead, [options[0]!, { ...options[1]!, ignoreRisk: true }]), lead);
  b.owner = 'B';
  assert.equal(combineFire(s, lead, options), lead);
});


console.log(`${passed} AI optimization tests passed`);
