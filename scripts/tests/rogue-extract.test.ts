import { crc32 } from 'node:zlib';
import { assert, stats, test } from './support.ts';
import { UNIT_TYPES } from '../../src/core/config.ts';
import { validateLevel } from '../../src/core/level.ts';
import { createMatch, DEFAULT_CONFIG } from '../../src/core/setup.ts';
import { expForRank, getRank, totalHpBonusForRank } from '../../src/core/cultivation/progression.ts';
import { baseUnitId, isCultivatorUnit } from '../../src/core/cultivation/identity.ts';
import { cultivatorRealmLabel, expProgress, raidExp, rankFromExp, registerRankGearVariant, rosterUnitMaxHp } from '../../src/core/roguelike/exp.ts';
import {
  applyGearMaxHp, chestGoldRate, expeditionGear, codexItemsFor, ITEMS, itemById, itemRarity, rarityLabel, lootForEra, lootForType, lootFrom, itemEffectText, gearBonusText, gearBonus, isPermitItem, itemPrice, keepBest, makePermitId, permitDisplayName, permitUnitId, gearItemDefOf,
} from '../../src/core/roguelike/items.ts';
import { itemModsOfDefs, itemTableFor } from '../../src/core/items.ts';
import { itemModsOf } from '../../src/core/items.ts';
import { attackPowerNow, effectiveStats, maxHpOf, visionOf } from '../../src/core/rules.ts';
import { aiNextAction } from '../../src/core/ai.ts';
import { claimedOf } from '../../src/core/unit-ai-turn.ts';
import { playerView } from '../../src/core/fog.ts';
import { applyAction } from '../../src/core/rules.ts';
import { earthTiles } from '../../src/core/query.ts';
import { EXPANSIONS } from '../../src/core/expansions.ts';
import {
  EXPEDITION_PACKS, expeditionPackCatalog, hasEra6Expansion, isHeroUnit, isUnitEnabledInProfile,
  maxEraForPacks, missingPacksForUnit, normalizeExpeditionPacks, resolveUnitDef,
} from '../../src/core/roguelike/packs.ts';
import {
  ERA6_ZONE, ERA7_ZONE, ERA8_ZONE, extractPermitsByEra, extractZonesFor, pickPermitWeighted, firstWaveTurn, spawnZoneReinforcement, waveInterval,
  bindZoneAiAnchors, EXTRACT_ZONES, buildZoneLevel, zoneById, zoneChests, zoneHeroPermitPool, zonePermitPool, zoneScenario,
} from '../../src/core/roguelike/zones.ts';
import {
  abandonContract, acceptContract, claimContract, ESCORT_SEAL, evaluateContracts, generateInitialContracts,
  parseContracts, refreshContract, refreshProfileContract, contractRefreshCost, contractDifficulty,
} from '../../src/core/roguelike/contracts.ts';
import { emptyProfile, parseProfile, PROFILE_KEY } from '../../src/core/roguelike/profile.ts';
import {
  moveBarracksUnit, buyRecruit, deploySquadForRaid, ensureRosterIdentity, equipFromStash, healAllBarracks, healUnitInBarracks,
  sellStashItem, settleRaidToProfile, swapGearBetweenUnits, toggleProfileExpansion, unequipToStash, unlockUnitWithPermit,
} from '../../src/core/roguelike/stash.ts';
import { newRun, parseRun, RUN_KEY, serializeRun } from '../../src/core/roguelike/run-state.ts';
import { createEvacPractice } from '../../src/core/roguelike/practice.ts';
import { discardUnitGearSlot, pickupFloorDrop, tickRaidEscalation, type RaidLootEvent, bindRosterUnit, initRunner, settleStage, updateActiveRaid } from '../../src/core/roguelike/runner.ts';
import {
  exportRogueCode, importRogueCode, loadRogueProgress, restoreRogueBackup, ROGUE_BACKUP_KEY,
  ROGUE_PROGRESS_KEY, storeRogueProgress,
} from '../../src/storage/rogue.ts';

import { compileUnits } from '../../src/core/roguelike/compile.ts';
import { hasAngledUnitArt, resolveAngledUnitArt } from '../../src/ui/angled-units.ts';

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

test('等级与老派生兵种沿用基础微缩模型（装备不再派生兵种）', () => {
  const base = { ...UNIT_TYPES, ...compileUnits({ militia: 6 }) };
  const { types, id } = registerRankGearVariant(base, 'militia', 2, ['sword', 'leather']);
  assert.equal(id, 'militia~R2', '装备不进兵种 id');
  assert.equal(types[id].atk, UNIT_TYPES.militia.atk + 1, '兵种表只吃军衔，不吃装备');
  for (const type of ['militia~L1', 'militia~R2', id]) {
    assert.equal(types[type].artId, 'militia');
    assert.ok(hasAngledUnitArt(types[type].artId!));
    assert.equal(resolveAngledUnitArt(type), 'militia');
    assert.ok(hasAngledUnitArt(resolveAngledUnitArt(type)));
  }
  assert.equal(resolveAngledUnitArt(id, 'militia~R2'), 'militia');
  const alias = registerRankGearVariant({ alias: { ...UNIT_TYPES.militia, id: 'alias', artId: 'militia' } }, 'alias', 1, ['mail']);
  assert.equal(alias.types[alias.id].artId, 'militia');
});

test('物品说明覆盖全部装备、许可、押运封条，汇总只算同类最优', () => {
  assert.equal(Object.keys(ITEMS).length, 42);
  assert.equal(Object.values(ITEMS).filter(d => !d.packId).length, 36);
  for (const [id, def] of Object.entries(ITEMS)) {
    assert.ok(itemEffectText(id).length > 0, `装备 ${id} 必须有属性说明`);
    assert.ok(itemPrice(id) > 0, `装备 ${id} 必须有售价`);
    assert.equal(itemEffectText(id), gearBonusText(def));
  }
  assert.equal(itemEffectText('sword'), '攻+3');
  assert.equal(itemEffectText('musket'), '攻+9(+20%) · 射+1');
  assert.equal(itemEffectText('sovereign_blade'), '攻+26(+48%) · 甲+6 · 血+45');
  assert.equal(itemEffectText('titan_bulwark'), '甲+18(+38%) · 血+65(+45%)');
  assert.equal(itemEffectText('command_seal'), '攻+12(+32%) · 甲+8(+25%) · 血+50(+35%) · 射+1 · 视+2');
  assert.equal(itemEffectText(permit), '占1格 · 回基地解锁兵种');
  assert.equal(itemEffectText(ESCORT_SEAL), '押运物资 · 占1格，带回完成押运委托');
  assert.equal(gearBonusText(gearBonus(['sword', 'spear', 'mail'])), '攻+5(+14%) · 甲+4 · 血+8(+15%)');

  // 百分比与固定值混算：高时代单位受益随面板放大，攻/甲/血三者统一为"先加固定再乘百分比"
  const tank = UNIT_TYPES.tank;
  const mods = itemModsOfDefs(['rail_barrel', 'titan_bulwark', 'war_banner'].map(gearItemDefOf));
  const equipped = {
    atk: Math.round((tank.atk + mods.atk) * (1 + mods.atkPct / 100)),
    armor: tank.armor + mods.armor + Math.round((tank.armor + mods.armor) * mods.armorPct / 100),
    maxHp: Math.round((tank.maxHp + mods.maxHp) * (1 + mods.maxHpPct / 100)),
  };
  assert.equal(equipped.atk, Math.round((tank.atk + 22) * 1.70));
  assert.equal(equipped.armor, tank.armor + 29 + Math.round((tank.armor + 29) * 0.58));
  assert.equal(equipped.maxHp, Math.round((tank.maxHp + 110) * 1.77));
  assert.equal(
    applyGearMaxHp(tank.maxHp, ['rail_barrel', 'titan_bulwark', 'war_banner']),
    equipped.maxHp,
    'applyGearMaxHp 应与 maxHpOf 同口径（先加固定再乘百分比）',
  );
});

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
  const rankedAtk = UNIT_TYPES.militia.atk + 1;
  assert.equal(types[id].atk, rankedAtk, '军衔加攻；装备的攻由 Unit.items 叠，不在兵种表');
  assert.ok(types[id].maxHp > UNIT_TYPES.militia.maxHp);
  assert.equal(UNIT_TYPES[id], undefined);
  // 装备数值走规则层：把装备放进 Unit.items 后，攻击/血量/视野实际变大，且同类只生效一件
  const s = createMatch({ ...DEFAULT_CONFIG, level: undefined }, 1);
  const u = s.units.find((x) => x.owner === 'A')!;
  const baseAtk = attackPowerNow(s, u);
  const baseHp = maxHpOf(s, u);
  const baseVision = visionOf(s, u);
  u.items = [
    { id: 'sword', uid: 'i1', slot: 'gear' },
    { id: 'spear', uid: 'i2', slot: 'gear' },
    { id: 'binocular', uid: 'i3', slot: 'gear' },
  ];
  const m = itemModsOf(s, u);
  assert.equal(m.atkPct, 14, '两把武器里只取品质更高的长矛');
  assert.ok(attackPowerNow(s, u) > baseAtk);
  assert.equal(maxHpOf(s, u), baseHp, '没血装时血量不变');
  assert.equal(visionOf(s, u), baseVision + 2, '望远镜 +2 视野');
  assert.equal(effectiveStats(s, u).atk, attackPowerNow(s, u), '面板和实际同一个数');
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

test('五档装备、许可、时代池与宝箱池', () => {
  assert.deepEqual(['ration', 'spear', 'compass', 'carbine', 'war_banner'].map(id => rarityLabel(id)),
    ['普通', '精良', '稀有', '史诗', '传说']);
  assert.deepEqual([null, undefined, 'unknown', 'binocular', ESCORT_SEAL].map(itemRarity), [1, 1, 1, 1, 4]);
  assert.deepEqual(['militia', 'knight', 'mortar', 'mg', 'tank'].map(id => itemRarity(makePermitId(id))), [2, 3, 4, 5, 5]);
  assert.deepEqual(['carbine', 'rail_barrel', 'composite', 'aegis_plate', 'compass', 'field_radio', 'war_banner'].map(itemPrice),
    [340, 540, 480, 720, 220, 380, 640]);
  for (let era = 1; era <= 6; era++) {
    const pool = new Set(Object.keys(ITEMS).filter(id => !ITEMS[id].packId && itemRarity(id) <= era && (era < 4 || itemRarity(id) >= 2)));
    assert.deepEqual(new Set(Array.from({ length: 40 }, (_, i) => lootForEra(era, i / 40))), pool);
    for (const def of Object.values(UNIT_TYPES).filter(u => u.era === era)) {
      for (let i = 0; i < 10; i++) assert.ok(pool.has(lootForType(def, i / 10)));
    }
  }
  const tiers = new Set(Array.from({ length: 30 }, (_, i) => itemRarity(lootFrom('chest:3', undefined, i / 30))));
  assert.deepEqual(tiers, new Set([2, 3, 4, 5]));
});

test('战区越高守卫箱越容易出传说，低区加成不越级，开扩展不绕过品质', () => {
  for (let era = 1; era <= 8; era++) {
    const guard = chestGoldRate(era, 3);
    assert.ok(guard > chestGoldRate(era, 2));
    assert.ok(chestGoldRate(era, 2) >= chestGoldRate(era, 1));
    assert.ok(chestGoldRate(era, 3, true, 1) > guard);
    if (era > 1) assert.ok(guard > chestGoldRate(era - 1, 3));
  }
  assert.ok(chestGoldRate(1, 3, true, 1) < chestGoldRate(3, 3));
  for (const packs of [[], ['fantasy', 'cultivation', 'pack-contemporary', 'armor-era7', 'armor-era8']]) {
    for (let n = 0; n < 60; n++) {
      assert.equal(itemRarity(expeditionGear(true, 2, n / 60, packs)), 5);
      assert.ok(itemRarity(expeditionGear(false, 8, n / 60, packs)) < 5);
    }
  }
});

test('同一兵同一格的战区结算随种子变化，同种子重放一致', () => {
  const z = EXTRACT_ZONES[4];
  const s = createMatch({ ...DEFAULT_CONFIG, level: buildZoneLevel(z, 1), extractZoneId: z.id }, 1);
  const { x, y } = s.cities[0];
  s.units = [{ ...s.units[0], owner: 'A', id: 'fixed', x, y }];
  s.picked = [{ unitId: 'fixed', fromType: 'chest:1' }];
  const draw = (seed: number) => {
    const run = newRun(seed, { allowRestart: false, totalStages: 1 });
    run.zoneId = z.id;
    const r = settleStage(s, initRunner(), { run, stageIndex: 0, expectedTurns: 12, evacTurns: 2, playerSeat: 'A' });
    return r.taken[0].gear!.find(Boolean);
  };
  assert.equal(draw(1), draw(1));
  const results = new Set(Array.from({ length: 60 }, (_, i) => itemRarity(draw(i + 1))));
  assert.deepEqual(results, new Set([2, 3, 4, 5]));
});

test('六种地貌、五种局势、四面出生，所有陆地、箱子、守军连通', () => {
  for (const z of EXTRACT_ZONES) {
    const scenarios = Array.from({ length: 64 }, (_, i) => zoneScenario(z, i));
    assert.equal(new Set(scenarios.map(s => s.biome.id)).size, 6);
    assert.equal(new Set(scenarios.map(s => s.mutator.id)).size, 5);
    assert.equal(new Set(scenarios.map(s => s.spawnEdge)).size, 4);
    scenarios.forEach(({ cityPos, mutator }, seed) => {
      const level = buildZoneLevel(z, seed);
      const n = z.size;
      const rows = level.map.rows;
      const key = (p: { x: number; y: number }) => p.y * n + p.x;
      const seen = new Set([key(cityPos)]);
      for (const i of seen) {
        const x = i % n, y = Math.floor(i / n);
        for (const [a, b] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
          if ('.fh='.includes(rows[b]?.[a] ?? '?')) seen.add(b * n + a);
        }
      }
      assert.equal(seen.size, rows.join('').replace(/[~^]/g, '').length);
      const s = createMatch({ ...DEFAULT_CONFIG, level, citySize: seed % 2 ? 2 : 3 }, seed);
      const boxes = zoneChests(s, z, seed);
      assert.equal(boxes.length, z.chestCount + mutator.chestDelta);
      assert.deepEqual(boxes, zoneChests(s, z, seed));
      const all = [...boxes, ...s.units].map(key);
      assert.equal(new Set(all).size, all.length);
      assert.ok(all.every(i => seen.has(i) && rows[Math.floor(i / n)][i % n] === '.'));
    });
  }
});

test('五个战区通过关卡校验，高时代外围上一时代、深处本时代混编且超远程限额', () => {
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
    const outerEra = Math.max(1, z.era - 1);
    assert.ok(s.units.length > 0);
    for (const u of s.units) {
      assert.equal(u.owner, 'B');
      const isOuter = u.custom?.unitAiProfile === 'core:patrol' || u.custom?.unitAiProfile === 'core:hunter';
      assert.equal(s.unitTypes[u.type].era, isOuter ? outerEra : z.era);
    }
    // 连续多颗种子校验 E5 深处超远程炮兵（射程 >= 6）单图最多 1 台
    if (z.era === 5) {
      for (let seed = 1; seed <= 30; seed++) {
        const l5 = buildZoneLevel(z, seed);
        const longRange = (l5.deploy?.B ?? []).filter(u => (resolveUnitDef(u.type)?.range ?? 1) >= 6);
        assert.ok(longRange.length <= 1, `E5 seed=${seed} 超远程炮兵不应超过 1 台`);
      }
    }
    const chests = zoneChests(s, z, 37);
    assert.equal(chests.length, z.chestCount + zoneScenario(z, 37).mutator.chestDelta);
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

test('委托付费刷新跨槽递增、跨档保留，结算与领奖重置，失败不扣款', () => {
  let p = base();
  p.gold = 50;
  p = refreshProfileContract(p, p.contracts[0].id);
  assert.equal(p.gold, 30);
  assert.equal(contractDifficulty(p.contracts[0]), '困难');
  p = refreshProfileContract(p, p.contracts[1].id);
  assert.equal(p.gold, 0);
  assert.equal(contractRefreshCost(p.contractRefreshes), 40);
  assert.equal(refreshProfileContract(p, p.contracts[0].id), p);
  const code = importRogueCode(exportRogueCode({ profile: p, run: null }));
  assert.ok(code.ok);
  assert.deepEqual(code.progress.profile, p);
  p.gold = 100;
  assert.equal(refreshProfileContract(p, 'missing'), p);
  const id = p.contracts[2].id;
  p.contracts = acceptContract(p.contracts, id);
  const { profile, run } = deploySquadForRaid(p, [p.barracks[0].uid!])!;
  const s = createMatch({ ...DEFAULT_CONFIG, level: buildZoneLevel(EXTRACT_ZONES[0], 1) }, 1);
  const result = settleStage(s, initRunner(), { run, stageIndex: 0, expectedTurns: 12, evacTurns: 2, playerSeat: 'A' });
  assert.equal(settleRaidToProfile(profile, result, 'wiped').contractRefreshes, 2);
  result.summary.guardsKilled = 1;
  const done = settleRaidToProfile(profile, result, 'wiped');
  assert.equal(done.contractRefreshes, 0);
  assert.equal(refreshProfileContract(done, id), done);
  const paid = refreshProfileContract(done, done.contracts[0].id);
  assert.equal(paid.gold, 80);
  assert.equal(claimContract(paid, id).contractRefreshes, 0);
});

test('高危委托随开放战区调整，低时代不计进度，跨局达标后发放高额奖励', () => {
  let p = toggleProfileExpansion(base(), 'pack-contemporary');
  for (let i = 0; i < 2; i++) p = refreshProfileContract(p, p.contracts[0].id);
  const risk = p.contracts[0];
  assert.equal(contractDifficulty(risk), '高危');
  assert.equal(risk.minEra, 6);
  assert.equal(risk.kind, 'procure');
  p.contracts = acceptContract(p.contracts, risk.id);
  const raid = { extracted: true, era: 5, chestTiers: [1, 1, 2, 3], guardsKilled: 0, escorted: false };
  assert.equal(evaluateContracts(p.contracts, raid)[0].progress, 0);
  p.contracts = evaluateContracts(p.contracts, { ...raid, era: 6 });
  const loaded = importRogueCode(exportRogueCode({ profile: p, run: null }));
  assert.ok(loaded.ok);
  p = toggleProfileExpansion(loaded.progress.profile, 'pack-contemporary');
  assert.equal(p.contracts[0].minEra, 5);
  assert.equal(p.contracts[0].progress, 4);
  p.contracts = evaluateContracts(p.contracts, raid);
  const done = p.contracts[0];
  assert.ok(done.completed);
  const claimed = claimContract(p, done.id);
  assert.equal(claimed.gold - p.gold, 580);
  assert.equal(claimed.barracks[0].exp, done.reward.exp);
  assert.ok(risk.reward.exp! > done.reward.exp!, '高危经验随最高开放战区提升');
  assert.equal(claimContract(claimed, done.id), claimed);
});

test('四类委托都能刷到高危，达到目标后按档发放金币与附加奖励', () => {
  const kinds = new Set<string>();
  for (let seed = 0; seed < 4; seed++) {
    let p = base();
    p.contracts = generateInitialContracts(seed);
    const normal = p.contracts[0];
    p = refreshProfileContract(p, normal.id);
    const hard = p.contracts[0];
    assert.equal(hard.minEra, 3);
    assert.ok(hard.reward.gold > 240);
    p = refreshProfileContract(p, hard.id);
    const risk = p.contracts[0];
    kinds.add(risk.kind);
    assert.equal(risk.minEra, 5);
    assert.ok(risk.reward.gold > hard.reward.gold);
    assert.ok(normal.reward.exp! > 0 && hard.reward.exp! > normal.reward.exp! && risk.reward.exp! > hard.reward.exp!);
    p.contracts = acceptContract(p.contracts, risk.id);
    const raid = { extracted: true, era: 5, chestTiers: [1], guardsKilled: 1, escorted: true };
    for (let i = 0; i < risk.target; i++) {
      assert.equal(p.contracts[0].completed, false);
      p.contracts = evaluateContracts(p.contracts, raid);
    }
    const claimed = claimContract(p, risk.id);
    assert.equal(claimed.gold - p.gold, risk.reward.gold);
    assert.equal(claimed.barracks[0].exp, risk.reward.exp);
    assert.equal(claimed.barracks[0].rank, rankFromExp(risk.reward.exp!));
    if (risk.kind === 'eliminate') assert.equal(claimed.keys, 4);
    if (risk.kind === 'escort' || risk.kind === 'recon') {
      assert.ok(isPermitItem(risk.reward.permit));
      assert.deepEqual(claimed.permits, [risk.reward.permit]);
    }
  }
  assert.equal(kinds.size, 4);
});

test('普通和困难委托不刷新传说许可，未完成旧单纠偏并保留进度，已完成的旧单兑现', () => {
  for (const packs of [[], ['fantasy','cultivation','pack-contemporary','armor-era7','armor-era8']]) {
    let board = generateInitialContracts(1, [], packs);
    const seen = new Set<string>();
    for (let i = 0; i < 72; i++) {
      for (const c of board) {
        if (!c.reward.permit) continue;
        const difficulty = contractDifficulty(c);
        seen.add(difficulty);
        const rarity = itemRarity(c.reward.permit);
        if (difficulty === '普通') assert.ok(rarity <= 3);
        if (difficulty === '困难') assert.ok(rarity <= 4);
        if (difficulty === '高危') assert.equal(rarity, 5);
      }
      board = refreshContract(board, board[i % board.length].id, [], packs);
    }
    assert.equal(seen.size, 3);
  }
  const legacy = generateInitialContracts(1)[2];
  legacy.reward.permit = makePermitId('tank');
  legacy.accepted = true;
  const loaded = parseContracts([legacy])[0];
  assert.equal(loaded.accepted, true);
  assert.ok(isPermitItem(loaded.reward.permit) && itemRarity(loaded.reward.permit) < 5);
  legacy.progress = legacy.target;
  assert.equal(parseContracts([legacy])[0].reward.permit, legacy.reward.permit);
});

test('委托跨局累计、刷新换单、全许可池与已解锁出率下调', () => {
  const p = base();
  const [a, b, c] = p.contracts;
  const raid = { extracted: true, era: 2, chestTiers: [1], guardsKilled: 1, escorted: false };
  const board = [a, b, c].reduce((list, entry) => acceptContract(list, entry.id), p.contracts);
  const once = evaluateContracts(board, raid);
  assert.equal(once[0].progress, 1);
  assert.equal(abandonContract(once, a.id)[0].progress, 0);
  const refreshed = refreshContract(once, a.id, p.unlockedUnits);
  assert.notEqual(refreshed[0].id, a.id);
  assert.equal(refreshed[0].accepted, false);
  assert.equal(refreshed[0].progress, 0);
  assert.equal(new Set(refreshed.map(x => x.kind)).size, 3);
  assert.equal(p.contracts[0].accepted, false);
  p.contracts = evaluateContracts(once, raid);
  const claimed = claimContract(p, a.id);
  assert.equal(claimed.barracks[0].rank, rankFromExp(a.reward.exp!));
  assert.equal(claimed.contracts.length, 3);
  assert.equal(claimed.contracts[0].kind, 'escort');
  assert.equal(claimContract(claimed, a.id), claimed);
  assert.deepEqual(claimContract(claimed, b.id).permits, [b.reward.permit]);
  assert.ok(isPermitItem(b.reward.permit));
  assert.equal(claimContract(claimed, c.id).keys, 1);

  // 多次刷新应覆盖多兵种许可，而非仅限骑士和坦克
  const seenPermits = new Set<string>();
  let cur = generateInitialContracts(0, p.unlockedUnits);
  for (let i = 0; i < 40; i++) {
    for (const item of cur) if (item.reward.permit) seenPermits.add(item.reward.permit);
    cur = refreshContract(cur, cur[i % cur.length].id, p.unlockedUnits);
  }
  assert.ok(seenPermits.size >= 6, '委托许可池应能刷出多种兵种许可');

  // 已解锁单位的许可抽取权重应显著低于未解锁单位
  const pool = extractPermitsByEra(2, 5);
  const unlockedAllButOne = pool.slice(0, -1);
  const lockedOne = pool.at(-1)!;
  let hitsLocked = 0;
  let hitsUnlocked = 0;
  for (let seed = 0; seed < 200; seed++) {
    const pick = pickPermitWeighted(pool, unlockedAllButOne, seed);
    if (pick === lockedOne) hitsLocked++;
    else hitsUnlocked++;
  }
  const lockedRate = hitsLocked / 200;
  const avgUnlockedRate = hitsUnlocked / 200 / unlockedAllButOne.length;
  assert.ok(lockedRate > avgUnlockedRate * 3, '未解锁单位的许可出率应明显高于已解锁单位');
});

test('战场绑定同型老兵、深区开箱、满格、阵亡、抚恤与新兵编号', () => {
  const reserve = base(6);
  const p = moveBarracksUnit(reserve, reserve.barracks[5].uid!, -1);
  p.barracks[1].exp = 9;
  p.barracks[1].record!.kills = 7;
  p.barracks[1].gear = [permit, 'sword', null];
  const ids = p.barracks.slice(0, 4).map(u => u.uid!);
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
  s.units[0].x = city.x < 8 ? 15 : 0;
  s.units[0].y = city.y < 8 ? 15 : 0;
  s.picked = [{ unitId: 'old', fromType: 'chest:3' }, { unitId: 'old', fromType: permit },
    { unitId: 'lost', fromType: 'chest:2' }, { unitId: 'new', fromType: 'sword' }, { unitId: 'new', fromType: 'spear' }];
  run.activeRaid = updateActiveRaid(prev, s, initRunner(), ctx);
  s.units[0].x = city.x;
  s.units[0].y = city.y;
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
  const wiped = settleRaidToProfile(profile, r, 'wiped');
  assert.deepEqual(wiped.barracks.map(u => u.uid), ['u_0006', 'u_0005']);
  assert.equal(wiped.raidOrder, undefined);
  assert.equal(home.fallen.length, 2);
  assert.deepEqual(home.barracks.map(u => u.uid), [ids[1], ids[3], 'u_0006', 'u_0005', 'u_0007']);
  assert.ok(home.barracks.some(u => u.serial === 'R-0007'));
  assert.equal(home.nextSerial, 8);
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
  const expectedPermit = offers[2].reward.permit!;
  assert.ok(isPermitItem(expectedPermit));
  assert.deepEqual(claimContract(home, id).permits, [expectedPermit]);
  assert.equal(settleRaidToProfile(profile, result, 'wiped').contracts[2].completed, false);
});

test('战中快照、中文与 WRE2 导出码往返，损坏码拒绝', () => {
  const p = base();
  const progress = deploySquadForRaid(p, [p.barracks[0].uid!])!;
  progress.run.activeRaid = {
    stageNode: 0, snap: { phase: 'evac', evacLeft: 2, clearedTurn: 9 },
    lootLog: [{ unitId: '老兵', tier: 2, deep: true }], stageStartSnapshot: serializeRun(progress.run),
  };
  const legacy = structuredClone(progress);
  Reflect.deleteProperty(legacy.profile, 'raidOrder');
  const raw = Buffer.from(JSON.stringify(legacy));
  const old = importRogueCode('WRE2:' + raw.toString('base64url') + ':' + crc32(raw).toString(16).padStart(8, '0'));
  assert.ok(old.ok);
  assert.deepEqual(old.progress.profile.raidOrder, ['u_0002', 'u_0001']);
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

function watch(profile: string, foeX?: number, turn = 2, x = 7) {
  const level = buildZoneLevel(EXTRACT_ZONES[0], 37);
  level.map.citiesA = [{ x: 2, y: 7 }];
  level.map.rows = Array(16).fill('.'.repeat(16));
  const s = createMatch({ ...DEFAULT_CONFIG, level }, 37);
  // AI 始终按视野裁剪，扩大测试兵视野，区分“出圈”和“消失”。
  s.unitTypes = { ...s.unitTypes, militia: { ...s.unitTypes.militia, vision: 10 } };
  s.current = 'B';
  // 2026-12-18 第 8 节：巡逻往返回从「行动序号」改成「自己的回合数」（seatTurn）——
  // 这里给的是 B 席自己的第几手。
  s.seatTurn = { ...(s.seatTurn ?? {}), B: turn };
  const guard = { ...s.units[0], type: 'militia', x, y: 8, moved: false, acted: false, custom: {
    unitAiProfile: profile, unitAiAutonomy: 1, aiHome: { x: 7, y: 8 }, aiLeash: 2, aiPatrolTo: { x: 11, y: 8 },
  } };
  s.units = [guard];
  if (foeX !== undefined) s.units.push({ ...guard, id: 'foe', owner: 'A', x: foeX, custom: undefined });
  return s;
}

test('守点：空动作仍接管，无城席位督战也不冲锋', () => {
  const s = watch('core:sentry');
  assert.equal(aiNextAction(s), null);
  assert.deepEqual(claimedOf(s, s.units[0].id)?.actions, []);
});

test('守点：绳内迎敌后实打，警戒圈外归位', () => {
  const s = watch('core:sentry', 10);
  const unitId = s.units[0].id;
  const move = aiNextAction(s);
  assert.deepEqual(move, { type: 'MOVE', unitId, x: 9, y: 8 });
  const moved = applyAction(s, move!);
  if (!moved.ok) throw Error(moved.reason);
  const shot = aiNextAction(moved.state);
  assert.deepEqual(shot, { type: 'ATTACK', unitId, targetId: 'foe' });
  assert.ok(applyAction(moved.state, shot!).ok);
  assert.deepEqual(aiNextAction(watch('core:sentry', 15, 4, 9)), { type: 'MOVE', unitId, x: 7, y: 8 });
});

test('守点：警戒圈边界只逼近到绳端，雾外目标不触发', () => {
  const s = watch('core:sentry', 11);
  assert.deepEqual(aiNextAction(s), { type: 'MOVE', unitId: s.units[0].id, x: 9, y: 8 });
  const hidden = watch('core:sentry', 14);
  hidden.unitTypes.militia = UNIT_TYPES.militia;
  hidden.units[0].custom!.aiLeash = 7;
  assert.equal(aiNextAction(hidden), null);
});

test('巡逻：同局面可复现，按交棒次数折返，近敌拦截、远敌脱追', () => {
  const s = watch('core:patrol');
  const unitId = s.units[0].id;
  const outward = { type: 'MOVE', unitId, x: 9, y: 8 };
  assert.deepEqual(aiNextAction(structuredClone(s)), outward);
  assert.deepEqual(aiNextAction(s), outward);
  // 2026-12-18 第 8 节：节拍改按「自己第几手」（seatTurn）——span=3，
  // 第 1~3 手往 end、4~6 手往 home、7~9 手又往 end。
  assert.deepEqual(aiNextAction(watch('core:patrol', undefined, 8, 9)), { ...outward, x: 11 });
  assert.deepEqual(aiNextAction(watch('core:patrol', undefined, 5, 11)), outward);
  assert.deepEqual(aiNextAction(watch('core:patrol', 8)), { type: 'ATTACK', unitId, targetId: 'foe' });
  assert.deepEqual(aiNextAction(watch('core:patrol', 1)), outward);
});

test('湿地狭岸的巡逻兵均有可达终点', () => {
  const z = EXTRACT_ZONES[2];
  const s = createMatch({ ...DEFAULT_CONFIG, level: buildZoneLevel(z, 165), citySize: 3 }, 165);
  s.chests = zoneChests(s, z, 165);
  bindZoneAiAnchors(s, z);
  for (const u of s.units.filter(u => u.custom?.unitAiProfile === 'core:patrol')) {
    assert.notDeepEqual(u.custom!.aiHome, u.custom!.aiPatrolTo);
  }
});

test('五区实建：两种接管、合法锚点及巡逻距离', () => {
  for (const zone of EXTRACT_ZONES) {
    const checked = validateLevel(buildZoneLevel(zone, 41));
    if (!checked.ok) throw Error(checked.errors.join());
    const s = createMatch({ ...DEFAULT_CONFIG, level: checked.level }, 41);
    s.chests = zoneChests(s, zone, 41);
    bindZoneAiAnchors(s, zone);
    const lanes = new Set<string>();
    let guards = 0;
    for (const u of s.units) {
      const { unitAiProfile, unitAiAutonomy, aiHome, aiPatrolTo, aiLeash } = u.custom!;
      assert.equal(unitAiAutonomy, 1);
      if (unitAiProfile === 'core:hunter') {
        assert.equal(aiLeash, undefined);
        continue;
      }
      const home = aiHome as { x: number; y: number };
      const end = aiPatrolTo as typeof home;
      assert.ok(Math.abs(home.x - u.x) + Math.abs(home.y - u.y) <= Number(aiLeash));
      if (unitAiProfile === 'core:patrol') {
        lanes.add([home.x, home.y].join());
        const length = Math.abs(end.x - home.x) + Math.abs(end.y - home.y);
        assert.ok(length >= 4 && length <= 8);
        assert.notDeepEqual(home, end);
      } else {
        assert.equal(unitAiProfile, 'core:sentry');
        guards++;
      }
      for (const p of end ? [home, end] : [home]) {
        assert.ok(p.x >= 0 && p.x < zone.size && p.y >= 0 && p.y < zone.size);
        assert.equal(earthTiles(s)[p.y * zone.size + p.x].terrain, 'plain');
      }
    }
    assert.ok(guards > 0);
    assert.equal(lanes.size, (zone.era >= 3 ? 2 : 1) + zoneScenario(zone, 41).mutator.patrolDelta);
  }
});

test('迷雾裁剪箱子和掉落，侦察后可见，原棋盘不变', () => {
  const s = watch('core:sentry');
  s.fog = true;
  s.chests = [{ x: 15, y: 15, tier: 3 }, { x: 2, y: 7, tier: 1 }];
  s.drops = s.chests.map(({ x, y }) => ({ x, y, fromType: 'sword' }));
  const view = playerView(s, 'A').state;
  assert.deepEqual(view.chests, s.chests.slice(1));
  assert.deepEqual(view.drops, s.drops.slice(1));
  assert.equal(playerView(s, 'A', true).state.chests?.length, 2);
  s.fog = false;
  assert.equal(playerView(s, 'A', false, true).state.drops?.length, 1);
  s.fog = true;
  s.units.push({ ...s.units[0], owner: 'A', id: 'eye', x: 15, y: 15 });
  assert.equal(playerView(s, 'A').state.chests?.length, 2);
  assert.equal(playerView(s, 'A').state.drops?.length, 2);
});

test('战区猎手布防、清场加速、追兵波次间隔和落点', () => {
  for (const z of EXTRACT_ZONES) {
    const s = createMatch({ ...DEFAULT_CONFIG, level: buildZoneLevel(z, 42), extractZoneId: z.id }, 42);
    const run = newRun(42, { allowRestart: false });
    const ctx = { run, playerSeat: 'A' as const, stageIndex: 0, expectedTurns: 12, evacTurns: 2 };
    const hunters = s.units.filter(u => u.custom?.unitAiProfile === 'core:hunter');
    assert.equal(hunters.length, z.era < 3 ? 1 : 2);
    const cx = s.cities[0].x + 0.5, cy = s.cities[0].y + 0.5;
    const max = Math.max(cx, z.size - 1 - cx) + Math.max(cy, z.size - 1 - cy);
    for (const h of hunters) {
      const ratio = (Math.abs(h.x - cx) + Math.abs(h.y - cy)) / max;
      assert.ok(ratio >= 0.50 && ratio <= 0.85);
    }
    assert.equal(firstWaveTurn(z), [9, 9, 11, 13, 17][z.era - 1]);
    assert.equal(waveInterval(z), [6, 6, 6, 7, 8][z.era - 1]);
    assert.equal(tickRaidEscalation(s, ctx).nextWaveTurn, firstWaveTurn(z));
    s.units = [{ ...hunters[0], lootGuard: true }];
    s.chests = zoneChests(s, z, 42);
    assert.equal(tickRaidEscalation(s, ctx).accelerated, true);
    assert.equal(tickRaidEscalation(s, ctx).accelerated, false);
    s.turn += 2;
    s.current = 'B';
    const outerEra = Math.max(1, z.era - 1);
    const step = waveInterval(z);
    for (let wave = 1; wave <= 3; wave++) {
      const copy = structuredClone(s);
      const result = tickRaidEscalation(s, ctx);
      assert.equal(result.alertLevel, wave);
      assert.equal(result.nextWaveTurn, s.turn + step);
      assert.equal(result.spawned.length, wave === 3 ? 3 : 2);
      assert.deepEqual(result.spawned, spawnZoneReinforcement(copy, z, run.seed, wave));
      for (const [idx, u] of result.spawned.entries()) {
        assert.equal(u.custom?.raidWave, wave);
        assert.equal(u.custom?.aiLeash, undefined);
        const expectedEra = wave === 1 || (wave === 2 && idx === 0) ? outerEra : z.era;
        assert.equal(s.unitTypes[u.type].era, expectedEra);
        assert.equal(s.units.filter(v => v.x === u.x && v.y === u.y).length, 1);
        assert.ok(!s.chests.some(c => c.x === u.x && c.y === u.y));
        assert.ok(Math.abs(u.x - s.cities[0].x) + Math.abs(u.y - s.cities[0].y) >= 6);
      }
      assert.equal(tickRaidEscalation(s, ctx).spawned.length, 0);
      s.turn += step;
    }
  }
});

test('远征装备都能进入背包，旧装备和同名机甲模块可以共存', () => {
  for (const packs of [[], ['pack-contemporary', 'armor-era7', 'armor-era8']]) {
    const table = itemTableFor(packs);
    for (const id of Object.keys(ITEMS)) assert.equal(table[id]?.slot, 'gear', id);
    const s = watch('core:sentry');
    s.itemTable = table;
    const old = ['lance', 'composite'];
    const roster = { ...base(1).barracks[0], gear: [...old, null] };
    const { unit } = bindRosterUnit(s.unitTypes, s.units[0], roster, s);
    const gear = unit.items?.filter(it => it.slot === 'gear').map(it => it.id);
    assert.deepEqual(gear, old.map(id => gearItemDefOf(id)!.id));
    for (const id of old) {
      if (packs.length) assert.ok(table[id] && table[id].slot !== 'gear');
      assert.equal(itemPrice(gearItemDefOf(id)!.id), itemPrice(id));
    }
  }
});

test('开箱即时鉴定、满包落地、交换同步属性、续盘和结算不重抽', () => {
  const p = base(1);
  p.barracks[0].gear = ['aegis_plate', 'sword', null];
  const { run, profile } = deploySquadForRaid(p, [p.barracks[0].uid!], 37)!;
  const ctx = { run, playerSeat: 'A' as const, stageIndex: 0, expectedTurns: 12, evacTurns: 2 };
  const s = watch('core:sentry');
  s.current = 'A';
  const bound = bindRosterUnit(s.unitTypes, { ...s.units[0], type: 'militia', owner: 'A', x: 2, y: 7 }, run.roster[0], s);
  s.unitTypes = bound.types;
  const u = bound.unit;
  s.units = [u];
  /*
   * 开箱：走到箱子上就把东西开出来（具体物品进 `Unit.items` 的 `slot:'gear'`），
   * 不再进 `state.picked` 那条旧账。
   */
  s.lootOwner = 'A';
  s.chests = [{ x: u.x + 1, y: u.y, tier: 1 }];
  const moved = applyAction(s, { type: 'MOVE', unitId: u.id, x: u.x + 1, y: u.y });
  assert.ok(moved.ok, (moved as { reason?: string }).reason);
  const s2 = moved.state!;
  const u2 = s2.units.find(v => v.id === u.id)!;
  const initial = (u2.items ?? []).filter(i => i.slot === 'gear').map(i => i.id);
  assert.deepEqual(initial.slice(0, 2), ['aegis_plate', 'sword']);
  assert.equal(initial.length, 3, '开箱得到一件战利品进背包');
  assert.ok(ITEMS[initial[2]!]);
  assert.equal(s2.picked, undefined, '箱子不再记 picked 账');
  const event: RaidLootEvent = { unitId: u.id, itemId: initial[2]!, tier: 1, deep: false, placed: true };
  run.activeRaid = { stageNode: 0, snap: initRunner(), lootLog: [{ unitId: u.id, tier: 1, deep: false }] };
  /* 脱第一件：血量上限下降（装备走 `Unit.items`，不再改兵种表） */
  u2.hp = maxHpOf(s2, u2);
  const oldHp = u2.hp;
  assert.equal(discardUnitGearSlot(s2, ctx, u.id, 3).ok, false);
  assert.equal(discardUnitGearSlot(s2, ctx, u.id, 0).dropped, 'aegis_plate');
  assert.ok(maxHpOf(s2, u2) < oldHp, '脱掉装备血量上限下降');
  /* 丢掉的在脚下；捡起来（`pickupFloorDrop`，和点击「拾取」同一个函数） */
  const dropIdx = s2.drops!.findIndex(d => d.fromType === 'item:aegis_plate');
  assert.ok(dropIdx >= 0, '丢掉的装备在地上');
  assert.ok(pickupFloorDrop(s2, ctx, u.id, dropIdx).ok, '有空位能捡回来');
  const gearIds = (u2.items ?? []).filter(i => i.slot === 'gear').map(i => i.id);
  assert.equal(gearIds.length, 3);
  assert.ok(gearIds.includes('aegis_plate'), '丢掉的捡回来');
  assert.ok(gearIds.includes('sword'));
  assert.ok(gearIds.includes(initial[2]!), '开箱得到的那件还在');
  const s3 = s2;
  /* 续盘：run 往返不变 */
  run.activeRaid.unitGear = { [u.id]: [...gearIds, null].slice(0, 3) };
  assert.deepEqual(parseRun(serializeRun(run))?.activeRaid, run.activeRaid);
  /* 结算：带走的人身上是同一批装备，不重抽 */
  const result = settleStage(s3, initRunner(), ctx);
  assert.deepEqual([...result.taken[0].gear!.filter(Boolean), ...result.surplus].sort(), [...gearIds].sort());
  const saved = settleRaidToProfile(profile, result, 'clear', true);
  assert.ok(saved.discoveredItems?.includes(event.itemId));
});

test('旧战中档重放已拾取箱子，沿用深区记录且不重复入包', () => {
  const s = watch('core:sentry', 2);
  s.current = 'A';
  const u = s.units.find(v => v.owner === 'A')!;
  const run = newRun(37, { allowRestart: false });
  run.zoneId = EXTRACT_ZONES[0].id;
  const ctx = { run, playerSeat: 'A' as const, stageIndex: 0, expectedTurns: 12, evacTurns: 2 };
  /* 箱子在拾取那一刻就开成具体物品（`Unit.items` 里 `slot:'gear'`），不再进 `state.picked` 账 */
  s.lootOwner = 'A';
  s.drops = [{ x: u.x + 1, y: u.y, fromType: 'chest:2' }];
  const prev = structuredClone(s);
  const moved = applyAction(s, { type: 'MOVE', unitId: u.id, x: u.x + 1, y: u.y });
  assert.ok(moved.ok, (moved as { reason?: string }).reason);
  const next = moved.state!;
  const u2 = next.units.find(v => v.id === u.id)!;
  assert.equal(next.picked, undefined, '箱子不记拾取账，直接进背包');
  const item = u2.items?.[0]?.id;
  assert.ok(item && ITEMS[item]);
  assert.equal(u2.items![0].slot, 'gear');
  run.activeRaid = { stageNode: 0, snap: initRunner(), lootLog: [{ unitId: u.id, tier: 2, deep: true }] };
  run.activeRaid = updateActiveRaid(prev, next, initRunner(), ctx);
  assert.deepEqual(run.activeRaid.unitGear![u.id], [item, null, null]);
  assert.equal(run.activeRaid.lootLog[0].deep, true, '沿用深区记录');
  run.activeRaid = updateActiveRaid(prev, next, initRunner(), ctx);
  assert.equal(u2.items?.length, 1, '重复同步不重复入包');
});

test('兵营顺序不改原档，旧装备补图鉴，WRE2 保留出售后的发现', () => {
  const p = base();
  const first = p.barracks[0].uid!;
  assert.equal(moveBarracksUnit(p, first, -1), p);
  const q = moveBarracksUnit(p, first, 1);
  assert.equal(q.barracks[1].uid, first);
  assert.equal(p.barracks[0].uid, first);
  q.barracks[0].gear = ['leather', null, null];
  q.stash = ['sword'];
  delete q.discoveredItems;
  Reflect.deleteProperty(q, 'contractRefreshes');
  const raw = Buffer.from(JSON.stringify({ profile: q, run: null }));
  const old = importRogueCode('WRE2:' + raw.toString('base64url') + ':' + crc32(raw).toString(16).padStart(8, '0'));
  assert.ok(old.ok);
  assert.equal(old.progress.profile.contractRefreshes, 0);
  assert.deepEqual(old.progress.profile.discoveredItems, ['sword', 'leather']);
  const profile = parseProfile(JSON.stringify(q));
  assert.deepEqual(profile.discoveredItems, ['sword', 'leather']);
  profile.stash = [];
  const code = importRogueCode(exportRogueCode({ profile, run: null }));
  assert.ok(code.ok);
  assert.deepEqual(code.progress.profile.discoveredItems, profile.discoveredItems);
});

test('远征扩展审计全覆盖：一期兵种/规则扩展、主题守军、E6战区与英雄不进常规巡逻', () => {
  // 全部注册扩展都应在 EXPEDITION_PACKS 中有明确分类
  for (const exp of EXPANSIONS) {
    assert.ok(EXPEDITION_PACKS[exp.id], `扩展 ${exp.id} 缺少远征准入登记`);
  }
  const catalog = expeditionPackCatalog();
  assert.deepEqual(
    catalog.filter(e => e.kind === 'unit').map(e => e.id).sort(),
    ['air', 'cultivation', 'era-arms', 'fantasy', 'pack-contemporary'],
  );
  assert.equal(hasEra6Expansion([]), false);
  assert.equal(extractZonesFor([]).length, 5);
  assert.equal(hasEra6Expansion(['fantasy']), false, 'E6 单位依赖信息化，单开奇想不应空开 E6 战区');
  assert.equal(hasEra6Expansion(['era-arms']), false, 'E6 军备单位依赖信息化，单开时代军备不应空开 E6 战区');
  assert.equal(hasEra6Expansion(['pack-contemporary']), true);
  assert.equal(hasEra6Expansion(['fantasy', 'pack-contemporary']), true);
  assert.equal(extractZonesFor(['pack-contemporary']).length, 6);
  assert.equal(zoneById('zone-e6', []), undefined);
  assert.equal(zoneById('zone-e6', ['pack-contemporary'])?.id, ERA6_ZONE.id);

  // 逐一验证四个兵种扩展的主题守军、E6建局与英雄隔离
  for (const pack of ['era-arms', 'fantasy', 'air', 'pack-contemporary'] as const) {
    const packs = [pack];
    let sawTheme = false;
    for (let seed = 1; seed <= 24; seed++) {
      const zone = pack === 'pack-contemporary' ? ERA6_ZONE : pack === 'air' ? EXTRACT_ZONES[4] : EXTRACT_ZONES[2];
      const sc = zoneScenario(zone, seed, packs);
      if (sc.theme.packId === pack) sawTheme = true;
      const lvl = buildZoneLevel(zone, seed, packs);
      const checked = validateLevel(lvl);
      assert.ok(checked.ok, `${pack} seed=${seed}: ${checked.ok ? '' : checked.errors.join(';')}`);
      // 常规巡逻与追猎绝不出现英雄单位
      for (const u of checked.level.deploy?.B ?? []) {
        if (u.aiProfile === 'core:patrol' || u.aiProfile === 'core:hunter') {
          assert.equal(isHeroUnit(u.type), false, `${pack} 英雄 ${u.type} 不应进入常规巡逻/追猎`);
        }
      }
      if (seed === 1) {
        const s = createMatch({ ...DEFAULT_CONFIG, level: checked.level, expansionIds: packs, extractZoneId: zone.id }, seed);
        assert.ok(s.units.some(u => u.owner === 'B'));
        const wave = spawnZoneReinforcement(s, zone, seed, 1);
        assert.ok(wave.length >= 2);
        for (const u of wave) assert.equal(isHeroUnit(u.type), false, '第一波追兵不应刷出英雄');
      }
    }
    assert.ok(sawTheme, `启用 ${pack} 后应能按扩展主题编组守军`);
  }

  // 奇想 + 信息化联动开放 E6 战区，且 E6 奇想英雄可进高危英雄许可池
  const e6Combo = ['fantasy', 'pack-contemporary'];
  const e6Fantasy = validateLevel(buildZoneLevel(ERA6_ZONE, 11, e6Combo));
  assert.ok(e6Fantasy.ok);
  const e6State = createMatch({ ...DEFAULT_CONFIG, level: e6Fantasy.level, expansionIds: e6Combo, extractZoneId: ERA6_ZONE.id }, 11);
  assert.ok(spawnZoneReinforcement(e6State, ERA6_ZONE, 11, 1).length >= 2);
  assert.ok(zoneHeroPermitPool(ERA6_ZONE, e6Combo).includes('evil-dragon-king'));
  assert.ok(zoneHeroPermitPool(EXTRACT_ZONES[3], ['fantasy']).includes('phoenix'));
  assert.ok(!zonePermitPool(EXTRACT_ZONES[3], ['fantasy']).includes('phoenix'));
  assert.ok(extractPermitsByEra(2, 6, ['era-arms', 'pack-contemporary']).includes('ct_tank'));
});

test('英雄许可一次性招募、方案B中途关包锁定保留与WRE2兼容', () => {
  let p = base(1);
  p.gold = 5000;
  p = toggleProfileExpansion(p, 'fantasy');
  p = toggleProfileExpansion(p, 'pack-contemporary');
  assert.deepEqual(p.expansions, ['fantasy', 'pack-contemporary']);
  p.selectedZoneId = 'zone-e6';
  const heroPermit = makePermitId('phoenix');
  const unitPermit = makePermitId('mage');
  assert.equal(itemRarity(heroPermit), 5);
  assert.match(permitDisplayName(heroPermit), /不死鸟英雄招募许可/);
  p.permits = [heroPermit, unitPermit];

  // 英雄许可：消耗一次直接入营，不进入永久解锁表，无法通过 buyRecruit 量产
  p = unlockUnitWithPermit(p, heroPermit);
  assert.equal(p.permits.includes(heroPermit), false);
  assert.equal(p.unlockedUnits.includes('phoenix'), false);
  const hero = p.barracks.find(u => u.type === 'phoenix');
  assert.ok(hero, '英雄许可应直接招募 1 名英雄入营');
  assert.equal(buyRecruit(p, 'phoenix'), p, '英雄不可在兵营直接量产');

  // 常规扩展兵许可：解锁后可招募，且进战区可正确绑定装备与属性
  p = unlockUnitWithPermit(p, unitPermit);
  assert.ok(p.unlockedUnits.includes('mage'));
  p = buyRecruit(p, 'mage');
  const mage = p.barracks.find(u => u.type === 'mage')!;
  assert.ok(mage && !!resolveUnitDef(mage.type)?.name);

  // 方案 B：中途关闭奇想和信息化后，英雄/法师/已解锁型号全部保留在档案中，但禁止出勤与招募，E6 回退到 E5
  const disabled = toggleProfileExpansion(toggleProfileExpansion(p, 'fantasy'), 'pack-contemporary');
  assert.deepEqual(disabled.expansions, []);
  assert.equal(disabled.selectedZoneId, 'zone-e5');
  assert.ok(disabled.barracks.some(u => u.uid === hero.uid));
  assert.ok(disabled.barracks.some(u => u.uid === mage.uid));
  assert.ok(disabled.unlockedUnits.includes('mage'));
  assert.deepEqual(missingPacksForUnit(hero.type, disabled.expansions), ['fantasy']);
  assert.equal(isUnitEnabledInProfile(hero.type, disabled.expansions), false);
  assert.equal(deploySquadForRaid(disabled, [hero.uid!]), null, '关包后该包老兵禁止出勤');
  assert.equal(buyRecruit(disabled, 'mage'), disabled, '关包后禁止招募该包已解锁型号');
  const disabledWithPermit = { ...disabled, permits: [makePermitId('ranger')] };
  assert.equal(unlockUnitWithPermit(disabledWithPermit, makePermitId('ranger')), disabledWithPermit, '关包后禁止使用该包许可');
  // 原版民兵依然可以正常出勤
  assert.ok(deploySquadForRaid(disabled, [disabled.barracks[0].uid!]));

  // 重新开启奇想后，英雄立刻恢复可出勤，且 run 冻结 expansionIds
  const reopened = toggleProfileExpansion(disabled, 'fantasy');
  const deployed = deploySquadForRaid(reopened, [hero.uid!], 99)!;
  assert.ok(deployed);
  assert.deepEqual(deployed.run.expansions, ['fantasy']);

  // WRE2 导出导入保留扩展配置与关闭状态下的扩展老兵，旧码缺 expansions 字段也能向后兼容
  const roundtrip = importRogueCode(exportRogueCode({ profile: disabled, run: null }));
  assert.ok(roundtrip.ok);
  assert.ok(roundtrip.progress.profile.barracks.some(u => u.type === 'phoenix'));
  assert.deepEqual(roundtrip.progress.profile.expansions, []);
  const legacyProfile = structuredClone(disabled) as unknown as Record<string, unknown>;
  delete legacyProfile.expansions;
  const legacyRaw = Buffer.from(JSON.stringify({ profile: legacyProfile, run: null }));
  const legacyCode = 'WRE2:' + legacyRaw.toString('base64url') + ':' + crc32(legacyRaw).toString(16).padStart(8, '0');
  const legacyImport = importRogueCode(legacyCode);
  assert.ok(legacyImport.ok);
  assert.deepEqual(legacyImport.progress.profile.expansions, []);
  assert.deepEqual(normalizeExpeditionPacks(['naval', 'fantasy', 'war-economy']), ['war-economy', 'fantasy']);
});

test('二期扩展：修真军衔境界联动、E7/E8终局战区级联依赖与6件扩展专属装备', () => {
  // 1) 修士变体 ID 识别与军衔↔境界同步（进场境界血量 + 战中修为带回营地）
  assert.equal(baseUnitId('sword-cultivator~R3#g:spirit_sword+jade_talisman'), 'sword-cultivator');
  assert.equal(cultivatorRealmLabel('sword-cultivator', 3), '金丹');
  assert.equal(cultivatorRealmLabel('militia', 3), null);

  let p = base(0);
  p.gold = 5000;
  p = toggleProfileExpansion(p, 'cultivation');
  p.permits = [makePermitId('sword-cultivator')];
  p = unlockUnitWithPermit(p, makePermitId('sword-cultivator'));
  p = buyRecruit(p, 'sword-cultivator');
  const cult = p.barracks[0];
  cult.exp = expForRank(2); // 金丹 (rank 3)
  cult.rank = rankFromExp(cult.exp);
  cult.gear = ['spirit_sword', null, null];
  const campMax = rosterUnitMaxHp(cult);
  cult.hp = campMax;
  assert.equal(campMax, resolveUnitDef('sword-cultivator')!.maxHp + totalHpBonusForRank(3));

  const cultLvl = validateLevel(buildZoneLevel(EXTRACT_ZONES[3], 17, ['cultivation']));
  assert.ok(cultLvl.ok);
  const cs = createMatch({ ...DEFAULT_CONFIG, level: cultLvl.level, expansionIds: ['cultivation'], extractZoneId: EXTRACT_ZONES[3].id }, 17);
  bindZoneAiAnchors(cs, EXTRACT_ZONES[3]);
  // 敌方高时代修真守军按内外纵深分层初始化境界（外围低 1 档，深处维持 era-1）
  for (const u of cs.units) {
    if (u.owner !== 'B' || !isCultivatorUnit(cs, u)) continue;
    const isOuter = u.custom?.unitAiProfile === 'core:patrol' || u.custom?.unitAiProfile === 'core:hunter';
    assert.equal(getRank(u), isOuter ? 2 : 3);
  }

  const city = cs.cities[0];
  const { run } = deploySquadForRaid(p, [cult.uid!], 17)!;
  const bound = bindRosterUnit(cs.unitTypes, { ...cs.units[0], id: 'my-cult', owner: 'A', type: 'sword-cultivator', x: city.x, y: city.y, hp: cult.hp }, run.roster[0]);
  cs.unitTypes = bound.types;
  assert.ok(isCultivatorUnit(cs, bound.unit), '穿戴装备后的修士仍应被修真系统识别');
  assert.equal(getRank(bound.unit), 3, '金丹军衔进场直接进入金丹境界');
  assert.equal(bound.types[bound.unit.type].maxHp + (bound.unit.maxHpBonus ?? 0), campMax, '营地与战场修士生命上限一致');

  // 战中修炼获得更多修为后撤离，应把更高修为带回营地
  const trained = { ...bound.unit, custom: { ...(bound.unit.custom ?? {}), exp: expForRank(3) + 5, rank: 4 } };
  cs.units = [trained];
  const res = settleStage(cs, initRunner(), { run, stageIndex: 0, expectedTurns: 12, evacTurns: 2, playerSeat: 'A' });
  assert.equal(res.taken[0].exp, expForRank(3) + 5);
  assert.equal(res.taken[0].rank, 4);

  // 2) 装甲 E7 & 聚变 E8 已隐藏：无法勾选，且 normalizeExpeditionPacks 自动剥离隐藏包、战区上限停在 E6
  let ap = base(1);
  ap.gold = 5000;
  ap = toggleProfileExpansion(ap, 'armor-era8');
  assert.deepEqual(ap.expansions, []);
  ap = toggleProfileExpansion(ap, 'pack-contemporary');
  assert.deepEqual(ap.expansions, ['pack-contemporary']);
  assert.equal(maxEraForPacks(ap.expansions), 6);
  assert.equal(extractZonesFor(ap.expansions).length, 6);
  assert.equal(maxEraForPacks(['pack-contemporary', 'armor-era7', 'armor-era8']), 6);
  assert.equal(extractZonesFor(['pack-contemporary', 'armor-era7', 'armor-era8']).length, 6);
  // 隐藏的 E7/E8 战区不会出现在开放列表，但战区定义本身仍保留以便日后重新开放
  assert.equal(ERA7_ZONE.era, 7);
  assert.equal(ERA8_ZONE.era, 8);
  const e6Lvl = validateLevel(buildZoneLevel(ERA6_ZONE, 21, ap.expansions));
  assert.ok(e6Lvl.ok, 'zone-e6 建图应合法');
  ap.selectedZoneId = 'zone-e6';
  // 关闭前置「信息化」应把选中战区回退到 E5
  ap = toggleProfileExpansion(ap, 'pack-contemporary');
  assert.deepEqual(ap.expansions, []);
  assert.equal(ap.selectedZoneId, 'zone-e5');

  // 3) 扩展专属装备：原版不掉、启用对应公开扩展可掉、图鉴按启用扩展动态扩容（隐藏装甲/聚变包的 2 件专属装不开放）
  assert.equal(codexItemsFor([]).length, 36);
  assert.equal(codexItemsFor(['cultivation']).length, 38);
  assert.equal(codexItemsFor(['fantasy', 'cultivation', 'pack-contemporary']).length, 40);
  const vanillaDrops = new Set(Array.from({ length: 200 }, (_, i) => lootForEra(6, i / 200, [])));
  for (const id of ['spirit_sword', 'jade_talisman', 'dragon_scale', 'arcane_focus', 'reactive_frame', 'fusion_core']) {
    assert.ok(ITEMS[id] && itemPrice(id) > 0);
    assert.equal(vanillaDrops.has(id), false, `未开扩展不应掉落专属装 ${id}`);
  }
  const allPackDrops = new Set(Array.from({ length: 200 }, (_, i) =>
    lootForEra(6, i / 200, ['fantasy', 'cultivation', 'pack-contemporary'])));
  for (const id of ['spirit_sword', 'jade_talisman', 'dragon_scale', 'arcane_focus']) {
    assert.ok(allPackDrops.has(id), `启用对应扩展后应可掉落专属装 ${id}`);
  }
});

test('撤离练习遵守开箱、回城和结算规则，错误顺序无效，重新练习不带上次的物品', () => {
  const trial = createEvacPractice();
  const start = trial.view();
  assert.deepEqual(trial.advance('safe'), start);
  const looted = trial.advance('loot');
  assert.ok(itemById(looted.item));
  assert.ok(!looted.ready.ok);
  assert.deepEqual(trial.advance('safe'), looted);
  const gate = trial.advance('gate');
  assert.ok(gate.ready.ok && gate.ready.lost > 0);
  const home = trial.advance('home');
  assert.ok(home.ready.ok && home.ready.lost === 0);
  const safe = trial.advance('safe').result!;
  assert.equal(safe.returned, start.size);
  assert.ok(safe.holder && safe.exp > 0);
  const equipped = trial.advance('equipped').result!;
  assert.notEqual(equipped.holder, safe.holder);
  assert.equal(equipped.gold, safe.gold);
  assert.deepEqual(createEvacPractice().view(), start);
  for (const choice of ['left', 'wiped'] as const) {
    const other = createEvacPractice();
    other.advance('loot');
    other.advance('gate');
    const result = other.advance(choice).result!;
    assert.equal(result.holder, undefined);
    assert.equal(result.returned, choice === 'wiped' ? 0 : gate.ready.carried);
    assert.equal(result.returned + result.lost, start.size);
    assert.ok(result.exp < safe.exp);
  }
});

console.log('搜打撤 通过 ' + stats.passed + ' 项，失败 ' + stats.failed + ' 项');
if (stats.failed) process.exitCode = 1;
