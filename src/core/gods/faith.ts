import { hasAbility } from '../abilities.ts';
import { boardIdOf } from '../board.ts';
import type { ExpansionHooks } from '../expansions.ts';
import { memoByState, memoTable } from '../memo.ts';
import { distBetweenUnits, sameTeam, underConstruction } from '../query.ts';
import { hasOwnedUnitMatching } from '../stowed-units.ts';
import type { ResourceCost } from '../resources.ts';
import type { BoardUnit, GameState, PlayerId, ProduceSource, Unit, UnitTypeDef } from '../types.ts';
import {
  ASCENDED, CONFUSION, DIVINE, MIRROR_LIMIT, GATE, HEAVEN, PANTHEON, PRAYER, SHRINE, SOLDIER_NEED,
  SUMMON, TEMPLE, TEMPLES, TREASURY, TREASURY_LIMIT, signOf, type PatronKey,
} from './data.ts';

export const owns = (s: GameState, u: Unit, ability: string): boolean =>
  hasAbility(s.unitTypes[u.type], ability) || (u.extraAbilities?.includes(ability) ?? false);
export const divine = (s: GameState, u: Unit): boolean => owns(s, u, DIVINE) || owns(s, u, ASCENDED);
export const functioning = (u: Unit): boolean => u.hp > 0 && !underConstruction(u) && (u.status?.[CONFUSION] ?? 0) <= 0;
export const near = (s: GameState, a: BoardUnit, b: BoardUnit, r: number): boolean =>
  boardIdOf(a) === boardIdOf(b) && distBetweenUnits(s, a, b) <= r;
export const titleOf = (s: GameState, u: Unit) => (owns(s, u, ASCENDED) ? '登神·' : '') + s.unitTypes[u.type]!.name;

const patrons = new Map(PANTHEON.map((p) => [p.key, p]));
export const radiusOf = (key: PatronKey) => patrons.get(key)!.aura;
export function requiredFaith(def: UnitTypeDef): number {
  if (hasAbility(def, HEAVEN)) return SOLDIER_NEED;
  if (!hasAbility(def, DIVINE)) return 0;
  return PANTHEON.find((g) => hasAbility(def, signOf(g.key)))?.faith ?? Infinity;
}

/** 在场的来源才供奉。半点可以用二进制精确表达，无需取整，也不往钱包里记账。 */
export function faithOf(s: GameState, u: Unit): number {
  if (u.hp <= 0 || underConstruction(u)) return 0;
  if (owns(s, u, TEMPLE)) return 5;
  if (owns(s, u, SHRINE)) return 2;
  return owns(s, u, PRAYER) ? 0.5 : 0;
}
export function faith(s: GameState, p: PlayerId): number {
  let total = 0;
  for (const u of s.units) if (u.owner === p) total += faithOf(s, u);
  return total;
}
export function seatTaken(s: GameState, owner: PlayerId): boolean {
  // 运输舱、甲板、航道和时间夹缝都不能让神位凭空腾出来。
  return hasOwnedUnitMatching(s, owner, (id, u, plane) =>
    hasAbility(s.unitTypes[id], DIVINE) || !!(u && divine(s, u)) || !!plane?.ascension);
}
export function activeGods(s: GameState): Unit[] {
  const pick = () => s.units.filter((u) => u.hp > 0 && hasAbility(s.unitTypes[u.type], DIVINE));
  const cache = memoTable<Unit[]>('gate:patrons');
  return cache ? memoByState(cache, s, pick) : pick();
}
export function covers(s: GameState, key: PatronKey, u: Unit, everyone = false): boolean {
  return activeGods(s).some((g) => g !== u && owns(s, g, signOf(key)) &&
    (everyone || sameTeam(s, g.owner, u.owner)) && near(s, g, u, radiusOf(key)));
}
export function ordinary(s: GameState, u: Unit): boolean {
  const d = s.unitTypes[u.type];
  return !!d && d.category !== 'building' && !divine(s, u) && !u.summoned && !d.summonedOnly;
}

interface RecordOfTurn {
  turn: number;
  sites: Record<string, { count: number; used?: boolean }>;
  returned?: PlayerId;
}
const BOOK = GATE + ':turn';
function book(s: GameState, create: true): RecordOfTurn;
function book(s: GameState, create?: false): RecordOfTurn | undefined;
function book(s: GameState, create = false): RecordOfTurn | undefined {
  const b = s.custom?.[BOOK] as RecordOfTurn | undefined;
  if (b?.turn === s.turn) return b;
  if (create) return (s.custom ??= {})[BOOK] = { turn: s.turn, sites: {} };
}
export function returned(s: GameState, owner: PlayerId): void {
  book(s, true).returned = owner;
}
export const returnedThisTurn = (s: GameState, p: PlayerId) => book(s)?.returned === p;
export function invocationProblem(s: GameState, p: PlayerId, need: number): string | null {
  if (returnedThisTurn(s, p)) return '本轮已送回己神，下个己方回合才能请神或登神';
  if (seatTaken(s, p)) return '已有神在场，真神与登神者共用一个神位';
  return threshold(s, p, need);
}
function threshold(s: GameState, p: PlayerId, need: number): string | null {
  const have = faith(s, p);
  return have >= need ? null : '需 ' + need + ' 信仰，尚缺 ' + (need - have) + '，信仰不会扣除';
}
export function slotSummary(s: GameState, p: PlayerId): string {
  if (returnedThisTurn(s, p)) return '下轮换神';
  const one = s.units.find((u) => u.hp > 0 && u.owner === p && divine(s, u));
  return one ? titleOf(s, one) : seatTaken(s, p) ? '神位已占' : '神位空闲';
}

export const FOG_CITIES = GATE + ':confused-cities';
type CityLocks = Record<string, PlayerId>;
export function confuseCity(s: GameState, city: string, owner: PlayerId): void {
  const data = (s.custom ??= {});
  const locks = (data[FOG_CITIES] ??= {}) as CityLocks;
  locks[city] = owner;
}
export function clearCityLocks(s: GameState, owner: PlayerId): void {
  const locks = s.custom?.[FOG_CITIES] as CityLocks | undefined;
  if (!locks) return;
  for (const id of Object.keys(locks)) if (locks[id] === owner) delete locks[id];
}
const siteOf = (source: ProduceSource) => source.kind === 'city' ? source.city : source.camp;
const siteKey = (source: ProduceSource) => source.kind + ':' + siteOf(source).id;
const MIRROR = GATE + ':under-mirror';
const TRIBUTE = GATE + ':income';
/** 迷雾下只须知道自己的合计产金，无需下发其他人的信仰值。 */
export function treasuryIncome(s: GameState, p: PlayerId): number {
  if (s.config.noIncome) return 0;
  const preview = (s.custom?.[TRIBUTE] as Partial<Record<PlayerId, number>> | undefined)?.[p];
  if (preview !== undefined) return preview;
  const count = s.units.filter(u => u.owner === p && owns(s, u, TREASURY) && functioning(u)).length;
  if (!count) return 0;
  const enemies = (Object.keys(s.players) as PlayerId[]).filter(id => !sameTeam(s, id, p));
  return count * Math.floor(Math.max(0, ...enemies.map(id => faith(s, id))));
}
const blockedByMirror = (s: GameState, p: PlayerId) => s.custom?.[MIRROR] === p || activeGods(s).some((g) =>
  owns(s, g, signOf('mirror')) && !sameTeam(s, p, g.owner));
/** 只传本方受限情况，不传对方产线、神的位置或信仰来源。 */
export function visibleRites(s: GameState, p: PlayerId): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const actions = book(s);
  if (actions && s.current === p) out[BOOK] = structuredClone(actions);
  const locks = s.custom?.[FOG_CITIES] as CityLocks | undefined;
  if (locks) out[FOG_CITIES] = Object.fromEntries(Object.entries(locks).filter(([, owner]) => owner === p));
  if (blockedByMirror(s, p)) out[MIRROR] = p;
  if (s.units.some(u => u.owner === p && owns(s, u, TREASURY))) out[TRIBUTE] = { [p]: treasuryIncome(s, p) };
  return out;
}
/** 产金或产资源的生产单位（经济单位与经济建筑；不含仅靠全局钩子纳贡的金银台）。 */
export function isProductionUnit(def: UnitTypeDef | undefined): boolean {
  if (!def) return false;
  if (def.category === 'economy') return true;
  return def.category === 'building' && (!!def.incomeByTerrain || !!def.income || !!def.yield || !!def.yieldByTerrain);
}
export function chimeraCovers(
  s: GameState,
  god: Unit,
  u: Unit,
  inAttackRange?: (attacker: Unit, target: Unit) => boolean,
): boolean {
  if (god === u || god.owner !== u.owner || !functioning(god) || !owns(s, god, signOf('chimera'))) return false;
  if (inAttackRange) return inAttackRange(god, u);
  const r = Math.max(1, s.unitTypes[god.type]?.range ?? radiusOf('chimera'));
  return near(s, god, u, r);
}
export function chimeraBoosted(
  s: GameState,
  u: Unit,
  inAttackRange?: (attacker: Unit, target: Unit) => boolean,
): boolean {
  if (u.hp <= 0 || underConstruction(u) || !isProductionUnit(s.unitTypes[u.type])) return false;
  return activeGods(s).some((g) => chimeraCovers(s, g, u, inAttackRange));
}
export function chimeraBoostCount(
  s: GameState,
  god: Unit,
  inAttackRange?: (attacker: Unit, target: Unit) => boolean,
): number {
  let n = 0;
  for (const u of s.units) {
    if (u.hp <= 0 || underConstruction(u) || !isProductionUnit(s.unitTypes[u.type])) continue;
    if (chimeraCovers(s, god, u, inAttackRange)) n++;
  }
  return n;
}
export function doubleYield(yields: ResourceCost): ResourceCost {
  const entries = Object.entries(yields);
  if (!entries.length) return yields;
  const out: ResourceCost = {};
  for (const [k, v] of entries) {
    if (typeof v !== 'number' || v === 0) continue;
    out[k] = v > 0 ? v * 2 : v;
  }
  return out;
}
export const productionBlocked: NonNullable<ExpansionHooks['produceBlocked']> = ({ state: s, source, target }) => {
  const owner = siteOf(source).owner;
  if (!owner) return null;
  if (source.kind === 'camp' && (source.camp.status?.[CONFUSION] ?? 0) > 0 ||
    source.kind === 'city' && (s.custom?.[FOG_CITIES] as CityLocks | undefined)?.[source.city.id] === owner) {
    return '混乱中，本轮无法生产';
  }
  const count = book(s)?.sites[siteKey(source)]?.count ?? 0;
  if (count >= MIRROR_LIMIT && blockedByMirror(s, owner)) return '烟镜压制，本据点本轮已达产量上限';
  const need = requiredFaith(target);
  if (hasAbility(target, DIVINE)) {
    if (source.kind !== 'camp' || !owns(s, source.camp, SUMMON)) return '只能在请神台请神';
    return invocationProblem(s, owner, need);
  }
  return need ? threshold(s, owner, need) : null;
};
export const countProduction: NonNullable<ExpansionHooks['onProduced']> = ({ state: s, source }) => {
  const rows = book(s, true).sites;
  const site = rows[siteKey(source)] ??= { count: 0 };
  site.count++;
};

export function attachTemples(s: GameState): void {
  // 只替换本局的建造表，避免扩展启停或读档时修改共享定义。
  const types = { ...s.unitTypes };
  for (const def of Object.values(types)) {
    if (!def.builds?.includes('bridge')) continue;
    const allowed = TEMPLES.filter((t) => types[t.id] && t.era <= def.era).map((t) => t.id);
    types[def.id] = { ...def, builds: [...new Set([...def.builds, ...allowed])] };
  }
  s.unitTypes = types;
}
export const checkTreasury: NonNullable<ExpansionHooks['buildProblem']> = ({ state: s, player, typeId }) => {
  if (!hasAbility(s.unitTypes[typeId], TREASURY)) return null;
  const n = s.units.filter((u) => u.owner === player && u.hp > 0 && owns(s, u, TREASURY)).length;
  return n >= TREASURY_LIMIT ? '同方最多四座金银台，含在建工地' : null;
};
