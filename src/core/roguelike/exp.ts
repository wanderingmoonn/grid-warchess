import { expForRank, REALMS, totalHpBonusForRank } from '../cultivation/progression.ts';
import { isCultivatorDef } from '../cultivation/identity.ts';
import type { Chest, UnitTypeDef } from '../types.ts';
import { applyGearMaxHp } from './items.ts';
import { resolveUnitDef } from './packs.ts';
import type { RosterUnit } from './run-state.ts';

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

/** 修士军衔直接映射到修真境界名称（非修士返回 null）。 */
export function cultivatorRealmLabel(type: string, rank: number): string | null {
  const def = resolveUnitDef(type);
  if (!isCultivatorDef(def)) return null;
  const level = Math.min(9, Math.max(0, Math.floor(rank)));
  return REALMS[level] ?? REALMS[0]!;
}

/** 营地、治疗与战场统一的个体生命上限（修士吃境界总血量加成 + 装备，非修士吃军衔百分比 + 装备）。 */
export function rosterUnitMaxHp(u: Pick<RosterUnit, 'type' | 'hp' | 'rank' | 'exp' | 'gear'>): number {
  const def = resolveUnitDef(u.type);
  const baseHp = def?.maxHp ?? u.hp;
  const rank = u.rank ?? rankFromExp(u.exp ?? 0);
  if (isCultivatorDef(def)) {
    return applyGearMaxHp(baseHp, u.gear) + totalHpBonusForRank(rank);
  }
  return applyGearMaxHp(Math.round(baseHp * (1 + rankStatBonus(rank).maxHpPct)), u.gear);
}

/**
 * 军衔（~R）派生兵种（2026-12-21 R3 物品层 H 步：**不再带装备**）。
 *
 * 装备已经搬进 `Unit.items`（数值走 `ItemDef.mods`），这里只剩「军衔加攻加血」这一件事；
 * 签名保留 `gear` 参数只是为了不改调用方（`bindRosterUnit` / 老测试），它不再起作用。
 */
export function registerRankVariant(
  base: Record<string, UnitTypeDef>, type: string, rank: number,
  _gear?: readonly (string | null)[] | null,
) {
  const types = { ...base };
  const def = types[type];
  const level = Math.min(9, Math.max(0, Math.floor(rank)));
  // 修士不叠加普通军衔面板，避免和修真境界钩子重复吃两份加成。
  const ranked = def && level && !isCultivatorDef(def) ? type + '~R' + level : type;
  if (ranked !== type) {
    const bonus = rankStatBonus(level);
    types[ranked] = {
      ...def, id: ranked, artId: def.artId ?? def.id, name: def.name + ' Lv.' + level,
      atk: def.atk + bonus.atk, maxHp: Math.round(def.maxHp * (1 + bonus.maxHpPct)),
    };
  }
  return { types, id: ranked };
}

/** 旧名保留（`rogue-extract.test.ts` 等还在 import）；等价于 `registerRankVariant`，`gear` 参数不再起作用 */
export { registerRankVariant as registerRankGearVariant };
