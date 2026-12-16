/** 同图经典与两翼争夺的前十二手对照。分别读取两份战报，经典局只观察同位置，不发矿金。 */
import fs from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { createMatch, DEFAULT_CONFIG } from '../src/core/setup.ts';
import { mineOccupant, mineCount } from '../src/core/rules.ts';
import { buildReplay } from '../src/core/replay-file.ts';
import { exportMatch, importMatch } from '../src/storage/save.ts';
import { finishGame } from './lib/campaign-run.mjs';

const args = process.argv.slice(2);
const campaign = args.includes('--v2');
const size = Number(args.find(a => a.startsWith('--size='))?.slice(7) ?? DEFAULT_CONFIG.size);
const [out, source, ...seeds] = args.filter(a => a !== '--v2' && !a.startsWith('--size='));
const experiment = campaign ? '战役2.0' : '两翼争夺';
const variant = campaign ? {campaignV2:true} : {mineContest:true};
if (!out || !source || !seeds.length) throw Error('指定输出目录、回放目录（传 - 可自动跑前 12 手）和地图种子列表');
const dir = name => {
  const path = join(out, name);
  fs.mkdirSync(path, {recursive:true});
  return path;
};
const limit = 12;
const games = [];
const initialUnits = s => s.units.map(u => [u.type, u.owner, u.x, u.y]);
const coord = m => String.fromCharCode(65 + m.x) + (m.y + 1);
function inspect(report, sites, enabled, seed, firstSide) {
  const check = buildReplay(report);
  assert.ok(check.ok && check.session.finalMatches && !check.session.stopReason);
  const {session} = check;
  assert.deepEqual(session.warnings, []);
  assert.equal(session.applied, report.actions.length);
  const start = session.stateAt(0);
  assert.equal(start.seed, seed);
  assert.equal(start.current, firstSide);
  assert.deepEqual(start.mineSites, enabled ? sites : undefined);
  const last = sites.map(() => null), rec = {seed, firstSide, enabled, sites:sites.map(coord), first:null,
    entered:0, flips:0, attacks:0, incomeA:0, incomeB:0, history:[]};
  for (const [index, action] of session.actions.entries()) {
    const s = session.stateAt(index);
    if (s.turn > limit) break;
    const next = session.stateAt(index + 1);
    if (action.type === 'ATTACK') {
      const target = s.units.find(u => u.id === action.targetId);
      if (target && sites.some(p => Math.abs(target.x-p.x) + Math.abs(target.y-p.y) <= 1)) rec.attacks++;
    }
    if (action.type === 'MOVE' && sites.some(p => p.x === action.x && p.y === action.y)) rec.entered++;
    const on = sites.map((p, j) => {
      const side = mineOccupant(next,p)?.owner;
      if (!side) return '-';
      rec.first ??= s.turn;
      if (last[j] && last[j] !== side) rec.flips++;
      last[j] = side;
      return side;
    });
    if (action.type === 'END_TURN') {
      rec.history.push(on.join(''));
      if (enabled && next.turn <= limit) rec['income'+next.current] += mineCount(s,next.current);
    }
  }
  assert.ok(rec.history.length === limit || session.finalState.winner);
  games.push(rec);
  return start;
}
for (const text of seeds) {
  const seed = Number(text);
  assert.ok(Number.isSafeInteger(seed) && seed > 0);
  const sites = createMatch({...DEFAULT_CONFIG, size, ...variant}, seed).mineSites;
  assert.ok(sites && sites.length >= 2);
  let layout;
  for (const firstSide of ['A','B']) for (const enabled of [false,true]) {
    const mode = enabled ? experiment : '经典';
    const config = {...DEFAULT_CONFIG, size, firstSide, ...(enabled ? variant : {})};
    const id = seed+'-'+firstSide;
    const report = source === '-'
      ? finishGame(createMatch({...config, aiSeats:['A','B']}, seed), [], limit)
      : JSON.parse(fs.readFileSync(join(source,mode,id+'.json'),'utf8'));
    const start = inspect(report,sites,enabled,seed,firstSide);
    const board = [start.tiles, start.cities, initialUnits(start)];
    layout ??= board;
    assert.deepEqual(board,layout);
    fs.writeFileSync(join(dir('回放/'+mode), id+'.json'), JSON.stringify(report));
    for (const aiSeats of [[], ['B']]) {
      const state = createMatch({...config, recordDetail:true, aiSeats},seed);
      assert.deepEqual([state.tiles,state.cities,initialUnits(state)],layout);
      const saved = exportMatch(state), back = importMatch(saved);
      assert.equal(back.current,firstSide);
      assert.deepEqual(back.config.aiSeats,aiSeats);
      assert.deepEqual(back.mineSites, start.mineSites);
      assert.deepEqual(back.players,state.players);
      const name = (aiSeats.length ? '人机-执A' : '双人')+'-'+firstSide+'先手-'+mode;
      fs.writeFileSync(join(dir('同图试玩/'+seed),name+'.txt'), saved);
    }
  }
}
const header = '地图种子,先手,规则,地图大小,参照位置,首次站上,走入次数,换方次数,附近主动攻击,A收矿次数,B收矿次数,第一笔因敌情改变的支出（自填）,最后觉得能翻盘的手数（自填）';
const csv = games.map(r => [r.seed,r.firstSide,r.enabled?experiment:'经典',size,r.sites.join('/'),r.first,
  r.entered,r.flips,r.attacks,r.enabled?r.incomeA:'',r.enabled?r.incomeB:'','',''].join(','));
fs.writeFileSync(join(out,'逐局对照.csv'),'\uFEFF'+[header,...csv].join('\r\n')+'\r\n');
fs.writeFileSync(join(out,'对照数据.json'),JSON.stringify(games));
for (const enabled of [false,true]) {
  const rows = games.filter(r => r.enabled === enabled);
  console.log(enabled?experiment:'经典', {games:rows.length, visits:rows.reduce((n,r)=>n+r.entered,0),
    attacks:rows.reduce((n,r)=>n+r.attacks,0), fights:rows.filter(r=>r.attacks).length,
    flips:rows.filter(r=>r.flips).length, bothPaid:rows.filter(r=>r.incomeA && r.incomeB).length});
}
