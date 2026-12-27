/**
 * 局外档案（2026-11-30）。
 *
 * 为什么需要：在此之前，一局结束（放弃 / 打完 / 全灭）东西就全清了——
 * "带出去"只在**同一局内的关卡之间**有意义，跨局归零。
 * 搜打撤的"存"因此缺了最后一格：玩家没有"这一趟没白跑"的落点。
 *
 * 以下存取比例仅用于旧九关，战区出勤另见 stash.ts：
 *   · **钱按比例入库**：放弃 30%、通关 50%、全灭 0%。不搞 100%，否则每局越滚越肥。
 *   · **钥匙全额入库**：它不是钱，是通行证；清零它等于惩罚玩家上一局的谨慎。
 *   · **下一局开局把仓库取空**：取多少就等于把余额移进这一局，
 *     这样"仓库"永远只有一个来源一个去处，不会出现"存款利息"那种复利。
 *
 * 这个文件只放数据与纯函数（不碰 localStorage），方便在 node 里直接测。
 */

import { generateInitialContracts, parseContracts, type ActiveContract } from './contracts.ts';
import { canonicalGearId, isPermitItem, itemById } from './items.ts';
import { isHeroUnit, normalizeExpeditionPacks } from './packs.ts';
import { ensureRosterIdentity, natural, validUnitType } from './roster.ts';
import type { RosterUnit } from './run-state.ts';
import { zoneById } from './zones.ts';

export const DEFAULT_UNLOCKED_UNITS = ['militia', 'archer', 'ge', 'scout'] as const;

export interface RogueProfile {
  v: 2;
  expansions?: string[];
  unlockedUnits: string[];
  barracks: RosterUnit[];
  stash: string[];
  discoveredItems?: string[];
  permits: string[];
  contracts: ActiveContract[];
  contractRefreshes: number;
  /** 出勤期间记录完整队列，包括留守者，结算后移除。 */
  raidOrder?: string[];
  fallen: RosterUnit[];
  nextSerial: number;
  selectedZoneId: string;
  /** 仓库里的钱（下一局开局自动带入并清零） */
  gold: number;
  /** 仓库里的钥匙（同上） */
  keys: number;
  /** 打到过的最远一关（1 起）；只增不减 */
  bestStage: number;
  /** 开过几局 */
  runs: number;
  /** 通关几次 */
  clears: number;
  /** 自由战区成功撤离次数，旧档尚未统计。 */
  extracts?: number;
}

export const PROFILE_KEY = 'warchess:rogue:profile:v1';

/** 各类结局的入库比例 */
export const DEPOSIT_RATIO = {
  /** 主动放弃：留三成，算是"跑出来了" */
  abandon: 0.3,
  /** 通关：一半 */
  clear: 0.5,
  /** 全灭：一分不留 */
  wiped: 0,
} as const;

export type RunEnding = keyof typeof DEPOSIT_RATIO;

export function syncDiscoveredItems(p: RogueProfile, extra: readonly string[] = []): string[] {
  const ids = [...p.discoveredItems ?? [], ...p.stash, ...p.barracks.flatMap(u => u.gear ?? []), ...extra];
  return [...new Set(ids.filter((id): id is string => !!itemById(id)).map(canonicalGearId))];
}

export function emptyProfile(): RogueProfile {
  return {
    v: 2, expansions: [], gold: 0, keys: 0, bestStage: 0, runs: 0, clears: 0,
    unlockedUnits: [...DEFAULT_UNLOCKED_UNITS], barracks: [], stash: [], discoveredItems: [], permits: [],
    contracts: generateInitialContracts(), contractRefreshes: 0, fallen: [], nextSerial: 1, selectedZoneId: 'zone-e1',
  };
}

export function serializeProfile(p: RogueProfile): string {
  return JSON.stringify(p);
}

/** 读档案：坏了就当空的，不要把脏数据带进下一局 */
export function parseProfile(raw: string | null): RogueProfile {
  if (!raw) return emptyProfile();
  try {
    const obj = JSON.parse(raw);
    if (obj?.v !== 1 && obj?.v !== 2) return emptyProfile();
    const list = (x: unknown): string[] => Array.isArray(x) ? x.filter(id => typeof id === 'string') : [];
    const expansions = normalizeExpeditionPacks(list(obj.expansions));
    const barracks = ensureRosterIdentity(Array.isArray(obj.barracks) ? obj.barracks : [], obj.nextSerial);
    const fallen = ensureRosterIdentity(Array.isArray(obj.fallen) ? obj.fallen : [], barracks.nextSerial, barracks.roster);
    const unlockedUnits = [...new Set([...DEFAULT_UNLOCKED_UNITS, ...list(obj.unlockedUnits).filter(id => validUnitType(id) && !isHeroUnit(id))])];
    const profile: RogueProfile = {
      v: 2, expansions, gold: natural(obj.gold), keys: natural(obj.keys), bestStage: natural(obj.bestStage),
      runs: natural(obj.runs), clears: natural(obj.clears),
      ...(obj.extracts !== undefined ? { extracts: natural(obj.extracts) } : {}),
      unlockedUnits,
      barracks: barracks.roster, fallen: fallen.roster.slice(0, 10), nextSerial: fallen.nextSerial,
      stash: list(obj.stash).filter(id => itemById(id)).map(canonicalGearId), permits: list(obj.permits).filter(isPermitItem),
      contracts: parseContracts(obj.contracts, unlockedUnits, expansions),
      contractRefreshes: natural(obj.contractRefreshes),
      ...(Array.isArray(obj.raidOrder) ? {
        raidOrder: [...new Set(list(obj.raidOrder).filter(id => /^[a-zA-Z0-9_-]{1,64}$/.test(id)))],
      } : {}),
      selectedZoneId: zoneById(obj.selectedZoneId, expansions)?.id ?? 'zone-e1',
    };
    profile.discoveredItems = syncDiscoveredItems({ ...profile, discoveredItems: list(obj.discoveredItems) });
    return profile;
  } catch {
    return emptyProfile();
  }
}

export interface RunSnapshotForArchive {
  gold: number;
  keys?: number;
  /** 当前第几关（0 起） */
  node: number;
}

/**
 * 一局结束：把可以带走的东西写进仓库。
 *
 * 注意 `gold` 是**扣完治疗费之后**的余额——调用方要在结算末尾再来一次。
 */
export function depositRun(
  profile: RogueProfile,
  run: RunSnapshotForArchive,
  ending: RunEnding,
): RogueProfile {
  const ratio = DEPOSIT_RATIO[ending];
  const gold = Math.max(0, Math.floor(Math.max(0, run.gold) * ratio));
  return {
    ...profile,
    gold: profile.gold + gold,
    keys: profile.keys + Math.max(0, Math.floor(run.keys ?? 0)),
    bestStage: Math.max(profile.bestStage, run.node + 1),
    clears: profile.clears + (ending === 'clear' ? 1 : 0),
  };
}

/**
 * 开局：把仓库取空带进这一局。
 *
 * 返回的是"该给新 run 的起手"，剩下的档案里 gold/keys 归零——
 * 取空是为了不出现复利：钱只能从一局流到下一局，不能在仓库里生崽。
 */
export function withdrawProfile(profile: RogueProfile): {
  gold: number;
  keys: number;
  profile: RogueProfile;
  runs: number;
} {
  const gold = Math.max(0, Math.floor(profile.gold));
  const keys = Math.max(0, Math.floor(profile.keys));
  return {
    gold,
    keys,
    runs: profile.runs + 1,
    profile: { ...profile, gold: 0, keys: 0, runs: profile.runs + 1 },
  };
}
