import { expForRank } from '../cultivation/progression.ts';
import type { Chest, UnitTypeDef } from '../types.ts';
import { keepBest, registerGearVariant } from './items.ts';

export interface RaidLootEntry {
  unitId: string;
  tier: Chest['tier'];
  deep: boolean;
}

/** 调用者按兵分组。中间不取整，撤离时一次四舍五入。 */
export function raidExp(entries: readonly Pick<RaidLootEntry, 'tier' | 'deep'>[], extracted: boolean): number {
  if (!extracted) return 0;
  const counts = [0, 0, 0, 0];
  let total = 0;
  for (const { tier, deep } of entries) {
    total += tier * 4 * (deep ? 1.3 : 1) * (++counts[tier] >= 3 ? 0.5 : 1);
  }
  return Math.max(5, Math.round(total * 1.5));
}

export function rankFromExp(exp: number): number {
  let rank = 0;
  while (rank < 9 && exp >= expForRank(rank)) rank++;
  return rank;
}

export function expProgress(exp: number) {
  const rank = rankFromExp(exp);
  const start = rank ? expForRank(rank - 1) : 0;
  const next = rank === 9 ? null : expForRank(rank);
  const current = Math.max(0, exp - start);
  return { rank, start, next, current, ratio: next === null ? 1 : current / (next - start) };
}

export function rankStatBonus(rank: number) {
  const level = Math.min(9, Math.max(0, Math.floor(rank)));
  return { atk: Math.ceil(level / 2), maxHpPct: level * 0.04 };
}

export function registerRankGearVariant(
  base: Record<string, UnitTypeDef>, type: string, rank: number, gear?: readonly (string | null)[],
) {
  const types = { ...base };
  const def = types[type];
  const level = Math.min(9, Math.max(0, Math.floor(rank)));
  const ranked = def && level ? type + '~R' + level : type;
  if (ranked !== type) {
    const bonus = rankStatBonus(level);
    types[ranked] = {
      ...def, id: ranked, artId: def.artId ?? def.id, name: def.name + ' Lv.' + level,
      atk: def.atk + bonus.atk, maxHp: Math.round(def.maxHp * (1 + bonus.maxHpPct)),
    };
  }
  return { types, id: registerGearVariant(types, ranked, keepBest(gear).keep) };
}
