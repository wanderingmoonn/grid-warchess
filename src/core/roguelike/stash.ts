import { syncDiscoveredItems, type RogueProfile, type RunEnding } from './profile.ts';
import { hasFlag } from '../ability-registry.ts';
import type { StageResult } from './runner.ts';
import { newRun, type RosterUnit } from './run-state.ts';
import { cityCapacity, ensureRosterIdentity, healRoster, validUnitType } from './roster.ts';
import { itemById, itemPrice, padGear, permitUnitId } from './items.ts';
import {
  isHeroUnit,
  isUnitEnabledInProfile,
  normalizeExpeditionPacks,
  resolveUnitDef,
  toggleExpeditionPack,
} from './packs.ts';
import { rankFromExp, rosterUnitMaxHp } from './exp.ts';
import { ESCORT_SEAL, evaluateContracts, parseContracts } from './contracts.ts';
import { zoneById } from './zones.ts';

export { DEFAULT_UNLOCKED_UNITS } from './profile.ts';
export { ensureRosterIdentity } from './roster.ts';

/** 切换营地扩展开关（方案 B：关闭扩展保留老兵/许可/已解锁档案，仅回退不可用的 E6 战区）。 */
export function toggleProfileExpansion(p: RogueProfile, packId: string): RogueProfile {
  const expansions = toggleExpeditionPack(p.expansions, packId);
  const selectedZoneId = zoneById(p.selectedZoneId, expansions)?.id ?? 'zone-e5';
  return { ...p, expansions, selectedZoneId, contracts: parseContracts(p.contracts, p.unlockedUnits, expansions) };
}

export function moveBarracksUnit(p: RogueProfile, uid: string, dir: -1 | 1): RogueProfile {
  const i = p.barracks.findIndex(u => u.uid === uid);
  const j = i + dir;
  if (i < 0 || !p.barracks[j]) return p;
  const barracks = [...p.barracks];
  [barracks[i], barracks[j]] = [barracks[j], barracks[i]];
  return { ...p, barracks };
}

export function createBarracksUnit(type: string, serial: number) {
  const def = validUnitType(type) ? resolveUnitDef(type) : undefined;
  if (!def) throw new Error('未知兵种');
  return ensureRosterIdentity([{ type, hp: def.maxHp, cardLv: 0 }], serial).roster[0];
}

export const STARTER_SQUAD = ['militia', 'militia', 'archer'] as const;

/** 仅用于空营实际出勤，或完全独立的练习档。预览不登记真实兵员。 */
export function withStarterSquad(profile: RogueProfile): RogueProfile {
  if (profile.barracks.length) return profile;
  let nextSerial = profile.nextSerial;
  const barracks = STARTER_SQUAD.map(type => createBarracksUnit(type, nextSerial++));
  return { ...profile, barracks, nextSerial };
}

function base(u: RosterUnit) {
  return resolveUnitDef(u.type)!;
}

function maxHp(u: RosterUnit) {
  return rosterUnitMaxHp(u);
}

function slotAt(p: RogueProfile, uid: string, slot: number) {
  const unit = p.barracks.find(u => u.uid === uid);
  if (!unit || !Number.isInteger(slot) || slot < 0 || slot >= 3) return;
  unit.gear ??= padGear([]);
  return unit;
}

export function equipFromStash(profile: RogueProfile, uid: string, slot: number, stashIdx: number) {
  const p = structuredClone(profile);
  const unit = slotAt(p, uid, slot);
  if (!unit || !Number.isInteger(stashIdx) || !itemById(p.stash[stashIdx])) return profile;
  const old = unit.gear![slot];
  unit.gear![slot] = p.stash.splice(stashIdx, 1)[0];
  if (old) p.stash.push(old);
  unit.hp = Math.min(unit.hp, maxHp(unit));
  return p;
}

export function unequipToStash(profile: RogueProfile, uid: string, slot: number) {
  const p = structuredClone(profile);
  const unit = slotAt(p, uid, slot);
  const item = unit?.gear?.[slot];
  if (!unit || !item || !itemById(item)) return profile;
  p.stash.push(item);
  unit.gear![slot] = null;
  unit.hp = Math.min(unit.hp, maxHp(unit));
  return p;
}

export function swapGearBetweenUnits(profile: RogueProfile, uidA: string, slotA: number, uidB: string, slotB: number) {
  const p = structuredClone(profile);
  const a = slotAt(p, uidA, slotA);
  const b = slotAt(p, uidB, slotB);
  if (!a || !b) return profile;
  [a.gear![slotA], b.gear![slotB]] = [b.gear![slotB], a.gear![slotA]];
  for (const unit of [a, b]) unit.hp = Math.min(unit.hp, maxHp(unit));
  return p;
}

export function sellStashItem(p: RogueProfile, index: number, source: 'stash' | 'permits' = 'stash') {
  const items = [...p[source]];
  if (!Number.isInteger(index) || !items[index]) return p;
  return { ...p, [source]: items, gold: p.gold + itemPrice(items.splice(index, 1)[0]) };
}

export function buyRecruit(p: RogueProfile, type: string): RogueProfile {
  const def = validUnitType(type) ? resolveUnitDef(type) : undefined;
  if (!def || hasFlag(def, 'hero') || !isUnitEnabledInProfile(type, p.expansions) || !p.unlockedUnits.includes(type) || p.gold < def.cost) return p;
  const unit = createBarracksUnit(type, p.nextSerial);
  return { ...p, gold: p.gold - def.cost, barracks: [...p.barracks, unit], nextSerial: p.nextSerial + 1 };
}

export function healUnitInBarracks(p: RogueProfile, uid: string): RogueProfile {
  const unit = p.barracks.find(u => u.uid === uid);
  if (!unit) return p;
  const result = healRoster([unit], p.gold, u => base(u).cost, maxHp);
  return { ...p, gold: p.gold - result.paid, barracks: p.barracks.map(u => u === unit ? result.roster[0] : u) };
}

export function healAllBarracks(p: RogueProfile): RogueProfile {
  const result = healRoster(p.barracks, p.gold, u => base(u).cost, maxHp);
  return { ...p, gold: p.gold - result.paid, barracks: result.roster };
}

export function unlockUnitWithPermit(p: RogueProfile, id: string): RogueProfile {
  const type = permitUnitId(id);
  const def = type ? resolveUnitDef(type) : undefined;
  const index = p.permits.indexOf(id);
  if (!type || !def || index < 0 || !isUnitEnabledInProfile(type, p.expansions) || p.gold < def.cost) return p;
  const permits = [...p.permits];
  permits.splice(index, 1);
  // 英雄许可不永久加入量产解锁表，每次消耗 1 张许可直接招募 1 名英雄入营。
  if (isHeroUnit(type)) {
    const hero = createBarracksUnit(type, p.nextSerial);
    return { ...p, permits, gold: p.gold - def.cost, barracks: [...p.barracks, hero], nextSerial: p.nextSerial + 1 };
  }
  if (p.unlockedUnits.includes(type)) return p;
  return { ...p, permits, gold: p.gold - def.cost, unlockedUnits: [...p.unlockedUnits, type] };
}

/** 整队移交给 run，留守者与基地金币不动。无效编队不产生部分扣款。 */
export function deploySquadForRaid(p: RogueProfile, selectedUids: string[], seed = p.runs + 1, citySize = 2) {
  const expansions = normalizeExpeditionPacks(p.expansions);
  const zone = zoneById(p.selectedZoneId, expansions);
  const ids = new Set(selectedUids);
  if (![2, 3].includes(citySize) || !zone || !ids.size || ids.size !== selectedUids.length || ids.size > cityCapacity(citySize)) return null;
  const run = newRun(seed, { allowRestart: false, totalStages: 1 });
  for (const uid of ids) {
    const u = p.barracks.find(unit => unit.uid === uid && unit.hp > 0);
    if (!u || !isUnitEnabledInProfile(u.type, expansions)) return null;
    run.roster.push({ ...structuredClone(u), gear: padGear(u.gear) });
  }
  if (p.contracts.some(c => c.accepted && !c.completed && c.kind === 'escort')) {
    const carrier = run.roster.find(u => u.gear!.includes(null));
    if (!carrier) return null;
    carrier.gear![carrier.gear!.indexOf(null)] = ESCORT_SEAL;
  }
  run.keys = p.keys;
  run.zoneId = zone.id;
  if (expansions.length) run.expansions = expansions;
  run.unlockedUnits = [...p.unlockedUnits];
  run.cityEra = zone.era;
  run.nextSerial = p.nextSerial;
  run.wallProgress = (citySize - 2) * 2;
  const profile = { ...p, raidOrder: p.barracks.map(u => u.uid!), runs: p.runs + 1, keys: 0, barracks: p.barracks.filter(u => !ids.has(u.uid!)) };
  return { profile, run };
}

export function settleRaidToProfile(p: RogueProfile, result: StageResult, ending: RunEnding, sellSurplus = false): RogueProfile {
  const success = ending !== 'wiped' && result.taken.length > 0;
  const lost = [...result.fallen, ...result.left];
  if (!success) {
    for (const u of result.taken) {
      const exp = Math.max(0, (u.exp ?? 0) - (result.expGainByUid[u.uid!] ?? 0));
      const record = { ...u.record, extracts: Math.max(0, (u.record?.extracts ?? 0) - 1) };
      lost.push({ ...u, exp, rank: rankFromExp(exp), record });
    }
  }
  const returned = success ? result.taken : [];
  const surplus = success ? result.surplus : [];
  const summary = { ...result.summary, extracted: success };
  // 按身价决定谁能带走后，恢复原编队顺序，战场新兵追加到队尾。
  const { raidOrder, ...camp } = p;
  const order = new Map(raidOrder?.map((uid, i) => [uid, i]));
  const barracks = [...p.barracks, ...returned].sort((a, b) =>
    (order.get(a.uid!) ?? order.size) - (order.get(b.uid!) ?? order.size));
  const contracts = evaluateContracts(p.contracts, summary);
  const completed = contracts.some((c, i) => c.completed && !p.contracts[i].completed);
  return {
    ...camp, discoveredItems: syncDiscoveredItems({ ...p, barracks },
      [...result.surplus, ...result.sold, ...result.discoveredInRaid ?? []]),
    bestStage: Math.max(p.bestStage, summary.era), clears: p.clears + Number(success && ending === 'clear'),
    barracks,
    fallen: [...lost.filter(u => u.uid).map(u => ({ ...u, gear: padGear([]) })), ...p.fallen].slice(0, 10),
    nextSerial: Math.max(p.nextSerial, result.nextSerial),
    gold: p.gold + (success ? result.gold + result.refund + result.lootGold : 0)
      + (sellSurplus ? surplus.reduce((sum, id) => sum + itemPrice(id), 0) : 0),
    keys: p.keys + result.keys, permits: success ? [...p.permits, ...result.permits] : p.permits,
    stash: sellSurplus ? p.stash : [...p.stash, ...surplus],
    contracts, contractRefreshes: completed ? 0 : p.contractRefreshes,
  };
}
