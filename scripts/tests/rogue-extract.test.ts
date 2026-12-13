import { assert, stats, test } from './support.ts';
import { UNIT_TYPES } from '../../src/core/config.ts';
import { validateLevel } from '../../src/core/level.ts';
import { createMatch, DEFAULT_CONFIG } from '../../src/core/setup.ts';
import { expForRank } from '../../src/core/cultivation/progression.ts';
import { expProgress, raidExp, rankFromExp, registerRankGearVariant } from '../../src/core/roguelike/exp.ts';
import {
  gearBonus, isPermitItem, itemPrice, keepBest, makePermitId, permitDisplayName, permitUnitId,
} from '../../src/core/roguelike/items.ts';
import { EXTRACT_ZONES, buildZoneLevel, zoneById, zoneChests } from '../../src/core/roguelike/zones.ts';
import {
  abandonContract, acceptContract, claimContract, ESCORT_SEAL, evaluateContracts, generateInitialContracts,
} from '../../src/core/roguelike/contracts.ts';
import { emptyProfile, parseProfile, PROFILE_KEY } from '../../src/core/roguelike/profile.ts';
import {
  buyRecruit, deploySquadForRaid, ensureRosterIdentity, equipFromStash, healAllBarracks, healUnitInBarracks,
  sellStashItem, settleRaidToProfile, swapGearBetweenUnits, unequipToStash, unlockUnitWithPermit,
} from '../../src/core/roguelike/stash.ts';
import { newRun, parseRun, RUN_KEY, serializeRun } from '../../src/core/roguelike/run-state.ts';
import { bindRosterUnit, initRunner, settleStage, updateActiveRaid } from '../../src/core/roguelike/runner.ts';
import {
  exportRogueCode, importRogueCode, loadRogueProgress, restoreRogueBackup, ROGUE_BACKUP_KEY,
  ROGUE_PROGRESS_KEY, storeRogueProgress,
} from '../../src/storage/rogue.ts';

const permit = makePermitId('knight');
function base(count = 2) {
  let p = emptyProfile();
  p.gold = 5000;
  for (let i = 0; i < count; i++) p = buyRecruit(p, 'militia');
  return p;
}

function memory() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
  };
}

test('经验按兵按档计数，深区与撤离只在最后取整', () => {
  const a = { tier: 1 as const, deep: false };
  assert.equal(raidExp([], true), 5);
  assert.equal(raidExp([a], false), 0);
  assert.equal(raidExp([a, a, a], true), 15);
  assert.equal(raidExp([a, a, { ...a, tier: 2 }], true), 24);
  assert.equal(raidExp([{ tier: 3, deep: true }], true), 23);
  assert.equal(raidExp([{ tier: 2, deep: true }], true), 16);
});

test('等级阈值、封顶与派生表隔离', () => {
  for (let i = 0; i < 9; i++) {
    assert.equal(rankFromExp(expForRank(i) - 1), i);
    assert.equal(rankFromExp(expForRank(i)), i + 1);
  }
  assert.equal(expProgress(20).ratio, 0.5);
  assert.equal(expProgress(1e9).next, null);
  const { types, id } = registerRankGearVariant(UNIT_TYPES, 'militia', 2, ['sword', 'spear', permit]);
  assert.equal(types[id].atk, UNIT_TYPES.militia.atk + 6);
  assert.ok(types[id].maxHp > UNIT_TYPES.militia.maxHp);
  assert.equal(UNIT_TYPES[id], undefined);
});

test('许可不叠加属性、不自动出售、支持重复带回', () => {
  assert.equal(permitUnitId(permit), 'knight');
  assert.ok(permitDisplayName(permit).includes(UNIT_TYPES.knight.name));
  assert.ok(isPermitItem(permit) && !isPermitItem('permit:__proto__'));
  assert.deepEqual(gearBonus([permit]), gearBonus([]));
  const result = keepBest(['sword', permit, permit]);
  assert.deepEqual(result.permits, [permit, permit]);
  assert.deepEqual(result.sell, []);
  assert.deepEqual(result.keep, ['sword', null, null]);
});

test('五个战区通过关卡校验，实建对局只有对应时代的守军', () => {
  assert.deepEqual(EXTRACT_ZONES.map(z => z.size), [16, 18, 20, 24, 32]);
  for (const z of EXTRACT_ZONES) {
    assert.equal(zoneById(z.id), z);
    const level = buildZoneLevel(z, 37);
    assert.deepEqual(buildZoneLevel(z, 37), level);
    assert.notDeepEqual(buildZoneLevel(z, 38).map.rows, level.map.rows);
    assert.ok(validateLevel(level).ok);
    const s = createMatch({ ...DEFAULT_CONFIG, level, extractZoneId: z.id }, 37);
    assert.equal(s.config.extractZoneId, z.id);
    assert.ok(s.cities.some(c => c.owner === 'A'));
    assert.ok(s.units.length && s.units.every(u => u.owner === 'B' && s.unitTypes[u.type].era === z.era));
    const chests = zoneChests(s, z, 37);
    assert.equal(chests.length, z.era + 3);
    assert.equal(new Set(chests.map(c => [c.x, c.y].join())).size, chests.length);
    assert.ok(z.permitPool.every(type => UNIT_TYPES[type].era === z.era));
  }
});

test('v1 双键和联合档迁移，单独 run 往返保留原结构', () => {
  const profile = { v: 1, gold: 101, keys: 2, runs: 5, clears: 3, bestStage: 7 };
  const run = newRun(7, { allowRestart: true });
  run.roster.push({ type: 'militia', hp: 9, cardLv: 0, serial: 42, record: { kills: 4 } });
  assert.deepEqual(parseRun(serializeRun(run)), run);
  const m = memory();
  m.setItem(PROFILE_KEY, JSON.stringify(profile));
  m.setItem(RUN_KEY, serializeRun(run));
  const saved = loadRogueProgress(m);
  assert.deepEqual(saved.profile, { ...emptyProfile(), ...profile, v: 2, nextSerial: 43 });
  assert.equal(saved.run?.roster[0].uid, 'u_0042');
  assert.equal(saved.run?.roster[0].record?.kills, 4);
  assert.equal(saved.run?.roster[0].rank, 0);
  m.setItem(ROGUE_PROGRESS_KEY, JSON.stringify({ profile, run }));
  assert.deepEqual(loadRogueProgress(m), saved);
  storeRogueProgress(m, { profile: emptyProfile(), run: null });
  assert.deepEqual(restoreRogueBackup(m), saved);
});

test('脏字段单独修复，重复编号分配新身份', () => {
  const unit = base().barracks[0];
  const { roster } = ensureRosterIdentity([unit, unit]);
  assert.notEqual(roster[0].uid, roster[1].uid);
  assert.notEqual(roster[0].serial, roster[1].serial);
  const p = parseProfile(JSON.stringify({
    v: 2, gold: 27, keys: -1, barracks: [null, unit, { type: 7 }], stash: ['sword', 'constructor'],
    permits: [permit, 'sword'], contracts: [false], selectedZoneId: 'broken',
  }));
  assert.equal(p.gold, 27);
  assert.equal(p.keys, 0);
  assert.deepEqual(p.barracks, [unit]);
  assert.deepEqual(p.stash, ['sword']);
  assert.deepEqual(p.permits, [permit]);
  assert.equal(p.contracts.length, 3);
  assert.equal(p.selectedZoneId, 'zone-e1');
});

test('装备穿脱、转移、交换、出售不改输入', () => {
  const p = base();
  p.stash = ['sword', 'mail'];
  const [a, b] = p.barracks.map(u => u.uid!);
  const first = equipFromStash(p, a, 0, 0);
  assert.deepEqual(p.stash, ['sword', 'mail']);
  assert.equal(p.barracks[0].gear?.[0], null);
  const second = equipFromStash(first, b, 2, 0);
  const swapped = swapGearBetweenUnits(second, a, 0, b, 2);
  assert.equal(swapped.barracks[0].gear?.[0], 'mail');
  assert.equal(swapped.barracks[1].gear?.[2], 'sword');
  const off = unequipToStash(swapped, a, 0);
  assert.deepEqual(off.stash, ['mail']);
  assert.equal(sellStashItem(off, 0).gold, p.gold + itemPrice('mail'));
  assert.equal(equipFromStash(p, a, 3, 0), p);
  assert.equal(sellStashItem(p, -1), p);
});

test('许可与金币同时扣除、重复解锁无效、买兵治疗有预算上限', () => {
  const p = base();
  assert.equal(buyRecruit(p, 'knight'), p);
  p.permits = [permit, permit];
  const poor = { ...p, gold: 0 };
  assert.equal(unlockUnitWithPermit(poor, permit), poor);
  const unlocked = unlockUnitWithPermit(p, permit);
  assert.equal(unlocked.permits.length, 1);
  assert.ok(unlocked.gold < p.gold);
  assert.equal(unlockUnitWithPermit(unlocked, permit), unlocked);
  const q = buyRecruit(sellStashItem(unlocked, 0, 'permits'), 'knight');
  assert.equal(q.barracks[2].type, 'knight');
  q.barracks[0].hp = q.barracks[1].hp = 1;
  assert.equal(healAllBarracks({ ...q, gold: 0 }).barracks[0].hp, 1);
  const one = healUnitInBarracks(q, q.barracks[0].uid!);
  assert.equal(one.barracks[1].hp, 1);
  const all = healAllBarracks(one);
  assert.ok(all.gold < one.gold);
  assert.equal(all.barracks[1].hp, UNIT_TYPES.militia.maxHp);
});

test('编队拒绝超额、重复与未知编号，留守者不随队出发', () => {
  const p = base(5);
  const ids = p.barracks.map(u => u.uid!);
  for (const selection of [[], ids, [ids[0], ids[0]], ['missing']]) assert.equal(deploySquadForRaid(p, selection), null);
  const deployed = deploySquadForRaid(p, ids.slice(0, 4))!;
  assert.equal(deployed.profile.barracks.length, 1);
  assert.equal(deployed.run.roster.length, 4);
  assert.equal(p.barracks.length, 5);
});

test('委托跨局累计，放弃清进度，领奖补单且不能重复领', () => {
  const p = base();
  const [a, b, c] = p.contracts;
  const raid = { extracted: true, era: 2, chestTiers: [1], guardsKilled: 1, escorted: false };
  const board = [a, b, c].reduce((list, entry) => acceptContract(list, entry.id), p.contracts);
  const once = evaluateContracts(board, raid);
  assert.equal(once[0].progress, 1);
  assert.equal(abandonContract(once, a.id)[0].progress, 0);
  assert.equal(p.contracts[0].accepted, false);
  p.contracts = evaluateContracts(once, raid);
  const claimed = claimContract(p, a.id);
  assert.equal(claimed.barracks[0].rank, 1);
  assert.equal(claimed.contracts.length, 3);
  assert.equal(claimed.contracts[0].kind, 'escort');
  assert.equal(claimContract(claimed, a.id), claimed);
  assert.deepEqual(claimContract(claimed, b.id).permits, [permit]);
  assert.equal(claimContract(claimed, c.id).keys, 1);
});

test('战场绑定同型老兵、深区开箱、满格、阵亡、抚恤与新兵编号', () => {
  const p = base(4);
  p.barracks[1].exp = 9;
  p.barracks[1].record!.kills = 7;
  p.barracks[1].gear = [permit, 'sword', null];
  const ids = p.barracks.map(u => u.uid!);
  const { profile, run } = deploySquadForRaid(p, ids, 123)!;
  const s = createMatch({ ...DEFAULT_CONFIG, level: buildZoneLevel(EXTRACT_ZONES[0], 123) }, 123);
  const city = s.cities[0];
  const soldier = { ...s.units[0], owner: 'A' as const, type: 'militia', x: city.x, y: city.y, kills: 2 };
  const bound = bindRosterUnit(s.unitTypes, soldier, run.roster[1]);
  s.unitTypes = bound.types;
  s.units = [
    { ...bound.unit, id: 'old' }, { ...soldier, id: 'lost', x: 13, rosterUid: ids[0] },
    { ...soldier, id: 'new', x: city.x + 1 }, { ...soldier, id: 'empty', y: city.y + 1, rosterUid: ids[3] },
  ];
  const ctx = { run, stageIndex: 0, expectedTurns: 12, evacTurns: 2, playerSeat: 'A' as const };
  const prev = structuredClone(s);
  s.units[0].x = 15;
  s.picked = [{ unitId: 'old', fromType: 'chest:3' }, { unitId: 'old', fromType: permit },
    { unitId: 'lost', fromType: 'chest:2' }, { unitId: 'new', fromType: 'sword' }, { unitId: 'new', fromType: 'spear' }];
  run.activeRaid = updateActiveRaid(prev, s, initRunner(), ctx);
  s.units[0].x = city.x;
  const r = settleStage(s, initRunner(), ctx);
  assert.equal(r.expGainByUid[ids[1]], 23);
  assert.equal(r.expGainByUid[ids[0]], 0);
  assert.equal(r.expGainByUid[ids[2]], 0);
  assert.equal(r.expGainByUid[ids[3]], 5);
  assert.equal(r.dropped, 1);
  assert.deepEqual(r.permits, [permit]);
  assert.ok(r.refund > 0);
  assert.equal(r.fallen[0].uid, ids[2]);
  const veteran = r.taken.find(u => u.uid === ids[1])!;
  assert.equal(veteran.record?.kills, 9);
  assert.equal(veteran.exp, 32);
  assert.equal(veteran.rank, 2);
  assert.equal(run.roster[1].exp, 9);
  const home = settleRaidToProfile(profile, r, 'clear');
  assert.equal(home.fallen.length, 2);
  assert.ok(home.barracks.some(u => u.serial === 'R-0005'));
  assert.equal(home.nextSerial, 6);
  assert.ok(home.stash.includes('sword'));
  assert.deepEqual(home.permits, [permit]);
  assert.equal(settleRaidToProfile(profile, r, 'clear', true).stash.length, 0);
});

test('押运封条占一格，带回后移除并可领奖', () => {
  const p = base(1);
  const offers = generateInitialContracts(1);
  const id = offers[2].id;
  p.contracts = acceptContract(offers, id);
  const uid = p.barracks[0].uid!;
  p.barracks[0].gear = ['sword', 'mail', 'scope'];
  assert.equal(deploySquadForRaid(p, [uid]), null);
  p.barracks[0].gear[2] = null;
  const { profile, run } = deploySquadForRaid(p, [uid])!;
  assert.equal(run.roster[0].gear?.[2], ESCORT_SEAL);
  const s = createMatch({ ...DEFAULT_CONFIG, level: buildZoneLevel(EXTRACT_ZONES[0], 7) }, 7);
  const { x, y } = s.cities[0];
  s.units = [{ ...s.units[0], x, y, owner: 'A', rosterUid: uid }];
  const result = settleStage(s, initRunner(), { run, stageIndex: 0, expectedTurns: 10, evacTurns: 1, playerSeat: 'A' });
  const home = settleRaidToProfile(profile, result, 'clear');
  assert.ok(!home.barracks[0].gear?.includes(ESCORT_SEAL));
  assert.deepEqual(claimContract(home, id).permits, ['permit:tank']);
  assert.equal(settleRaidToProfile(profile, result, 'wiped').contracts[2].completed, false);
});

test('战中快照、中文与 WRE2 导出码往返，损坏码拒绝', () => {
  const p = base();
  const progress = deploySquadForRaid(p, [p.barracks[0].uid!])!;
  progress.run.activeRaid = {
    stageNode: 0, snap: { phase: 'evac', evacLeft: 2, clearedTurn: 9 },
    lootLog: [{ unitId: '老兵', tier: 2, deep: true }], stageStartSnapshot: serializeRun(progress.run),
  };
  const code = exportRogueCode(progress);
  assert.match(code, /^WRE2:[\w-]+:[\da-f]{8}$/);
  assert.deepEqual(importRogueCode(code), { ok: true, progress });
  for (const bad of [code.slice(0, -1), code.replace('WRE2', 'WRE1'), code.slice(0, 5) + 'A' + code.slice(6),
    'WRE2:e30:a3a6bf43', 'WRE2:!!!!:00000000']) assert.equal(importRogueCode(bad).ok, false);
});

test('备份保留上次有效档，主档损坏可恢复，写入失败不动主档', () => {
  const m = memory();
  const a = { profile: base(), run: null };
  const b = { profile: emptyProfile(), run: null };
  storeRogueProgress(m, a);
  storeRogueProgress(m, b);
  m.setItem(ROGUE_PROGRESS_KEY, '{');
  storeRogueProgress(m, b);
  assert.deepEqual(restoreRogueBackup(m), a);
  assert.deepEqual(loadRogueProgress(m), a);
  assert.throws(() => storeRogueProgress({
    ...m, setItem(key, value) {
      if (key === ROGUE_PROGRESS_KEY) throw new Error('quota');
      m.setItem(key, value);
    },
  }, b));
  assert.deepEqual(loadRogueProgress(m), a);
  m.setItem(ROGUE_BACKUP_KEY, '{}');
  assert.equal(restoreRogueBackup(m), null);
  assert.deepEqual(loadRogueProgress(m), a);
});

console.log('搜打撤阶段 1 通过 ' + stats.passed + ' 项，失败 ' + stats.failed + ' 项');
if (stats.failed) process.exitCode = 1;
