/** 从游戏战报提取行动顺序、经济、接战和反攻指标。离线读取，不上传。 */
import fs from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { probeHome } from './lib/campaign-run.mjs';
import { buildReplay } from '../src/core/replay-file.ts';
import { playerView } from '../src/core/fog.ts';
import { distToCity, incomeOf } from '../src/core/rules.ts';
import { DEFAULT_CONFIG, createMatch } from '../src/core/setup.ts';

const [input, output] = process.argv.slice(2);
if (!input || !output) throw Error('node --experimental-strip-types scripts/campaign-review.mjs 战报目录或文件 输出目录');
const version = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url))).version;
const defaults = createMatch(DEFAULT_CONFIG, 1).config;
const sides = ['A', 'B'];
const pair = fn => Object.fromEntries(sides.map(p => [p,fn(p)]));
const other = p => p === 'A' ? 'B' : 'A';
const sum = a => a.reduce((x,y) => x+y,0);
const hash = x => createHash('sha256').update(JSON.stringify(x)).digest('hex');
const sameSet = (a,b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
const requireData = (condition, reason) => { if (!condition) throw Error(reason); };


function review(report) {
  const c = report?.config;
  requireData(c && report.actions?.length && !report.actionsDropped, '缺配置、缺动作或动作不完整');
  requireData(c.playerCount === 2 && c.size === 12 && c.startEra === 1 && c.citySize === defaults.citySize && c.facilityRules === defaults.facilityRules && !c.level && !c.fixedMap &&
    c.mapStyle === 'random' && c.mapSymmetry === 'fair' && !c.godMode && !c.commanderMode &&
    !c.draftMode && !c.campaignV2 && !c.fortifiedRebuild && !c.mineContest && !c.noIncome && !report.initial && report.fog && !c.disabledUnits?.length &&
    sameSet(c.expansionIds ?? [], defaults.expansionIds) &&
    sameSet(c.enabledUnits ?? [], defaults.enabledUnits), '非默认双人战役配置');
  const replay = buildReplay(report);
  requireData(replay.ok, '回放器未能载入');
  const { session } = replay;
  requireData(!session.stopReason && session.applied === report.actions.length && session.finalMatches &&
    session.finalState.turn === report.turns && !session.warnings.length, '动作、回合或终局不匹配');
  const start = session.stateAt(0);
  const home = pair(p => start.cities.filter(t => t.owner === p));
  requireData(sides.every(p => home[p].length === 2), '城位不符');
  const map = hash([start.tiles, start.cities, start.units.map(u => [u.owner,u.type,u.x,u.y])]);
  const d = (u,p) => Math.min(...home[p].map(city => distToCity(u,city)));
  const middle = u => Math.abs(d(u,'A')-d(u,'B')) <= 2;
  const def = u => start.unitTypes[u.type];
  const army = (s,p) => s.units.filter(u => u.owner===p && def(u).category==='combat');
  const inc = s => pair(p => incomeOf(s,p));
  const metrics = pair(() => ({
    seen:null, nextBuy:null, firstUpgrade:null, firstShot:null, siege:null, firstMiddle:null,
    eco:0, combat:0, upgrade:0, other:0, mid:0, midTiles:[], ecoKilled:0, lost10:0,
  }));
  const tiles = pair(() => new Set());
  const events = [], history = [], losses = [], exchanges = [], hits = [];
  const purchases = [];
  let ruin;
  let clash = null, lastShot = 0, s = start;
  function visible(state) {
    for (const p of sides) if (metrics[p].seen === null &&
      playerView(state,p).state.units.some(u => u.owner===other(p))) metrics[p].seen=state.turn;
  }
  visible(start);
  for (const [i,a] of session.actions.entries()) {
    const after = session.stateAt(i+1);
    const p = s.current, t = s.turn, m = metrics[p];
    requireData(!a.by || a.by === p,'行动方不匹配');
    if (['RECRUIT','BUILD','UPGRADE','REBUILD'].includes(a.type)) {
      const cost = Math.max(0, s.players[p].gold - after.players[p].gold);
      const type = s.unitTypes[a.unitType];
      const item = a.type === 'UPGRADE' ? 'upgrade' : type?.category==='economy' || type?.incomeByTerrain || type?.income
        ? 'eco' : type?.category==='combat' ? 'combat' : 'other';
      const desc = [t,item,cost,type?.name ?? (a.type==='UPGRADE'?'升时代':'重建')];
      if (cost > 0 && m.seen) m.nextBuy ??= desc;
      if (item === 'upgrade') m.firstUpgrade ??= t;
      if (t<=10) { m[item]+=cost; purchases.push([p,...desc]); }
    }
    // 拆中立桥也记 ATTACK，会指向设施而非单位。只把双方交战计入首次交火。
    const target=a.type==='ATTACK' && s.units.find(u=>u.id===a.targetId);
    if ((target && target.owner===other(p)) || a.type==='SIEGE') {
      const siege = a.type==='SIEGE';
      const src=s.units.find(u=>u.id===a.unitId);
      const to=siege ? s.cities.find(c=>c.id===a.cityId) : target;
      m.firstShot ??= t;
      lastShot=t;
      hits.push(t);
      if (!clash && hits.length>=4 && t-hits.at(-4)<=1) clash=hits.at(-4);
      if (siege && home[other(p)].some(c=>c.id===a.cityId) && to.owner===other(p)) {
        m.siege ??= t;
        events.push([t,p,a.cityId,to.hp,after.cities.find(c=>c.id===a.cityId)?.hp ?? 0,i+1]);
      }
      if (!siege) exchanges.push([t,p,def(src).name,def(to).name,to.x,to.y]);
    }
    if (s.units.length > after.units.length) {
      const alive = new Set(after.units.map(u=>u.id));
      for (const u of s.units) if (!alive.has(u.id)) {
        const dt=def(u);
        losses.push([t,u.owner,dt.name,dt.cost,u.x,u.y]);
        if (t<=10) metrics[u.owner].lost10+=dt.cost;
        if (dt.category==='economy') metrics[u.owner].ecoKilled++;
      }
    }
    if (!ruin) {
      const city=after.cities.find((c,j)=>c.ruined && !s.cities[j].ruined);
      if (city) ruin={id:city.id, owner:s.cities.find(c=>c.id===city.id).owner, turn:t, step:i+1};
    }
    if (ruin && !ruin.probe && after.current===ruin.owner && after.turn>ruin.turn && !after.winner) {
      ruin.probe=probeHome(after,ruin.id);
      ruin.probeTurn=after.turn;
    }
    if (ruin && !ruin.rebuilt && a.type==='REBUILD' && a.cityId===ruin.id)
      ruin.rebuilt={side:p,turn:t,step:i+1};
    visible(after);
    if (a.type==='END_TURN' || after.winner) {
      const board = a.type==='END_TURN' ? s : after;
      const troops = pair(q=>army(board,q));
      for (const q of sides) {
        const mid = troops[q].filter(middle);
        if (mid.length) metrics[q].firstMiddle ??= t;
        if (t<=10) {
          metrics[q].mid+=mid.length;
          for (const u of mid) tiles[q].add(u.x+','+u.y);
        }
      }
      history.push({ t, by:p, income:inc(board), soldiers:pair(q=>troops[q].length),
        value:pair(q=>sum(troops[q].map(u=>def(u).cost))),
        cities:pair(q=>board.cities.filter(c=>!c.ruined&&c.owner===q).length),
        mid:pair(q=>troops[q].filter(middle).length),
        units:troops.A.concat(troops.B).map(u=>[u.owner,u.x,u.y]) });
    }
    s=after;
  }
  for (const p of sides) metrics[p].midTiles=[...tiles[p]];
  const meet=history.find(h=>h.t===clash);
  const front=clash ? exchanges.filter(x=>x[0]>=clash && x[0]<=clash+1) : [];
  const battle = !meet ? null : pair(p=>{
    const distances=meet.units.filter(u=>u[0]===p).map(u=>
      Math.min(...front.map(f=>Math.abs(f[4]-u[1])+Math.abs(f[5]-u[2]))));
    const reserves=distances.filter(n=>Number.isFinite(n) && n>2);
    return { loss:sum(losses.filter(x=>x[1]===p && x[0]>=clash && x[0]<=clash+3).map(x=>x[3])),
      far:front.length?reserves.length:null, dist:reserves.length?Math.min(...reserves):null };
  });
  for (const h of history) delete h.units;
  const ai=report.aiSides ?? c.aiSeats;
  const mode=!Array.isArray(ai)?'未标注':ai.length===2?'双 AI':ai.length===1?'人机':'双人席位';
  return {seed:s.seed, first:start.current, turns:s.turn, winner:s.winner??null, map, mode,
    build:report.build, level:c.aiLevel, actions:session.applied, opening:inc(start),
    metrics, ruin, clash, battle, lastShot, history, events, exchanges, losses, purchases };
}
// 每一行含双方可观测行为。玩家意图与“最后觉得能翻盘”由当事人复盘时填。
function writeTable(file, headers, values) {
  function quote(x) {
    let v=String(x ?? '');
    if (/^\s*[=+@-]/.test(v)) v="'"+v;
    return /[,"\r\n]/.test(v) ? '"'+v.replaceAll('"','""')+'"' : v;
  }
  fs.writeFileSync(join(output,file),'\uFEFF'+[headers,...values].map(row=>row.map(quote).join(',')).join('\r\n')+'\r\n');
}

function addOutcomes(r) {
  const m=r.metrics;
  const fall=r.history.find(h=>h.cities.A<2||h.cities.B<2);
  r.firstLoss=fall ? (fall.cities.A<2?'A':'B') : null;
  r.fallTurn=fall?.t;
  r.restore=fall && r.history.find(h=>h.t>fall.t && h.cities[r.firstLoss]>=2)?.t;
  r.firstContact=Math.min(...sides.map(p=>m[p].seen??Infinity));
  r.shot=Math.min(...sides.map(p=>m[p].firstShot??Infinity));
  r.counter=r.events.find(e=>e[1]!==r.events[0][1])?.[0];
  r.reached=r.turns>30 && r.history[29]?.cities.A===2 && r.history[29]?.cities.B===2;
  const income=r.history[29]?.income;
  r.group30=r.reached && Math.abs(income.A-income.B)>=10;
  if(r.group30) {
    r.lower=income.A>income.B?'B':'A';
    r.attackLater=r.events.some(e=>e[0]>30 && e[1]===r.lower);
  }
}
function exportGames(rows) {
  const columns=['首次看见敌军','首次开火','首次中场停留','中场兵次10','中场不同格数10','经济支出10','作战支出10','升代支出10','其他支出10','见敌后首笔支出手','项目','金额','首升代','离场造价10','首战四手离场造价','首战远端作战兵数','距接战格最近远兵格数','经济兵离场全局','首次攻原城','因对手改变计划的手数（自填）','最后有翻盘机会的手数（自填）'];
  const turns=[10,20,30,40];
  const headers=['种子','先手','类型','版本','AI档','总手数','胜者','动作数','首次主力交火','先失城方','首次少城手','恢复两城手','次攻原城手','30手双城且差至少10金','该组低收方','低收方后来攻原城',
    '首破手','首破原主','原主首次行动手','重建前余额','重建价','一步重建检查','首次重建方','首次重建手',
    ...turns.flatMap(t=>['A收入','B收入','A在营城','B在营城','A作战兵值','B作战兵值'].map(k=>k+t)),
    ...sides.flatMap(p=>columns.map(k=>p+k))];
  writeTable('games.csv',headers,rows.map(r=>[r.seed,r.first,r.mode,r.build,r.level,r.turns,r.winner??'未决',r.actions,r.clash,r.firstLoss,r.fallTurn,r.restore,r.counter,r.group30?'是':'否',r.lower,r.group30?(r.attackLater?'是':'否'):'',
    r.ruin?.turn,r.ruin?.owner,r.ruin?.probeTurn,r.ruin?.probe?.cash,r.ruin?.probe?.price,r.ruin?.probe?.status,r.ruin?.rebuilt?.side,r.ruin?.rebuilt?.turn,
    ...turns.flatMap(t=>{const h=r.history.find(x=>x.t===t);return [h?.income.A,h?.income.B,h?.cities.A,h?.cities.B,h?.value.A,h?.value.B];}),
    ...sides.flatMap(p=>{const m=r.metrics[p],b=r.battle?.[p];
      return [m.seen,m.firstShot,m.firstMiddle,m.mid,m.midTiles.length,m.eco,m.combat,m.upgrade,m.other,
        m.nextBuy?.[0],m.nextBuy?.[3],m.nextBuy?.[2],m.firstUpgrade,m.lost10,b?.loss,b?.far,b?.dist,m.ecoKilled,m.siege,'',''];})]));
}

// 旧版时间线是局面抽样，无连续动作。独立输出，不能和新版逐步重放的结果合并。
const archives=[];
function historic(r) {
  const snapshots=r.timeline?.v===1 ? r.timeline.samples??[] : [];
  const sample=t=>snapshots.find(h=>h.t===t);
  const ai=r.aiSides??r.config?.aiSeats;
  const mode=Array.isArray(ai)?['双人席位','人机','双 AI'][ai.length]:
    r.ai?.opponent?(r.ai.ally?'双 AI':'人机'):'未标注 AI';
  const id=archives.length+1;
  const same=archives.find(x=>x.key===hash([r.seed,r.turns,r.winner]));
  archives.push({key:hash([r.seed,r.turns,r.winner]),row:[id,mode,r.board?.w,r.startEra,r.expansions?.length,r.turns,r.winner??'未决',
    r.actions?.length??0,snapshots.length,same?.row[0],sample(10)?.va,sample(10)?.vb,sample(30)?.va,sample(30)?.vb]});
}

// 提取可复查指标，不复制整份战报、身份字段或自由文本到输出。
const files=fs.statSync(input).isDirectory()
  ? fs.readdirSync(input).filter(f=>f.endsWith('.json')).sort().map(f=>join(input,f)) : [input];
const rows=[], skipped={}, seen=new Set();
function skip(reason) { skipped[reason]=(skipped[reason]??0)+1; }
for (const file of files) {
  let data;
  try { data=JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'')); }
  catch {skip('文件无法解析');continue;}
  for (const item of Array.isArray(data)?data:Array.isArray(data?.rows)?data.rows:[data]) {
    try {
      const report=item?.payload??item;
      if(report?.board && !report?.config) historic(report);
      const id=hash([report?.seed,report?.actions]);
      if (seen.has(id)) { skip('重复记录');continue; }
      const row=review(report);
      addOutcomes(row);
      seen.add(id);
      rows.push(row);
      console.log(row.seed,row.first,row.turns,row.winner,row.actions);
    } catch(e) {
      if(e.message && /^(缺配置|非默认|回放器|动作、|城位|行动方)/.test(e.message)) skip(e.message);
      else throw e;
    }
  }
}
fs.mkdirSync(output, {recursive:true});
exportGames(rows);
if (archives.length) writeTable('legacy.csv',['编号','记录模式','地图宽','开局时代','扩展数','手数','胜者','动作数','旧版采样数','同种同手同胜者首条编号','A兵值10','B兵值10','A兵值30','B兵值30'],archives.map(x=>x.row));
fs.writeFileSync(join(output,'review.json'), JSON.stringify({version,rows,skipped}));
console.log({accepted:rows.length,skipped});
