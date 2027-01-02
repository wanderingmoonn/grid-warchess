import { UNIT_TYPES, isPseudoUnit } from '../config.ts';
import { isNaval } from '../naval.ts';
import { isExpansionHidden } from '../channel.ts';
import { EXPANSIONS, enabledExpansionIds, expansionById } from '../expansions.ts';
import { abilityById, hasFlag } from '../ability-registry.ts';
import { isCultivatorDef } from '../cultivation/identity.ts';
import { unitPower } from '../unit-value.ts';
import type { UnitTypeDef } from '../types.ts';

export type ExpeditionPackKind = 'unit' | 'rule' | 'unsupported';

export interface ExpeditionPackPlan {
  kind: ExpeditionPackKind;
  themeName?: string;
  reason: string;
}

/**
 * 远征搜掠的扩展审计表（一期）。
 *
 * 新增扩展时若漏登记，开发期会在控制台点名提醒，避免静默丢失。
 */
export const EXPEDITION_PACKS: Record<string, ExpeditionPackPlan> = {
  /* ---------------- 兵种扩展（一期开放） ---------------- */
  'era-arms': {
    kind: 'unit',
    themeName: '时代军备团',
    reason: '新增 E1–E5 陆战军备兵种与主题守军（配合「信息化」额外解锁 E6 现代装备）',
  },
  fantasy: {
    kind: 'unit',
    themeName: '奇想异境军',
    reason: '新增 E1–E5 奇想兵种与英雄（配合「信息化」解锁 E6 终局英雄；英雄仅作首领与一次性许可）',
  },
  air: {
    kind: 'unit',
    themeName: '航空突击群',
    reason: '新增 E4–E5 空中作战编队与主题守军（配合「信息化」解锁 E6 喷气与隐身战机）',
  },
  'pack-contemporary': {
    kind: 'unit',
    themeName: '信息化合成旅',
    reason: '开启 E6「信息高地」战区与信息化主力，同时激活其他兵种扩展的 E6 单位',
  },
  cultivation: {
    kind: 'unit',
    themeName: '修真宗门',
    reason: '新增修士与法器（军衔直通境界成长，战中修为带回营地），解锁修真主题守军与法宝掉落',
  },
  'armor-era7': {
    kind: 'unit',
    themeName: '装甲机甲群',
    reason: '开启 E7「装甲禁区」终局战区与装甲素体（隼/砧/炉），含专属外骨骼装备掉落',
  },
  'armor-era8': {
    kind: 'unit',
    themeName: '聚变核心军',
    reason: '开启 E8「聚变核心」终局战区与聚变平台（塔/蜂群母体/猎手），含终局聚变核心掉落',
  },

  /* ---------------- 纯规则扩展（一期开放） ---------------- */
  tactics: {
    kind: 'rule',
    reason: '一包 12 条战术小规则：赏金、老兵、堑壕、闪电战、血战、行动点……（可按子条目单开）',
  },
  'war-economy': {
    kind: 'rule',
    reason: '击杀敌人当场拿赏金，撤离时随战果带回',
  },
  veterans: {
    kind: 'rule',
    reason: '单局击杀成长攻击，己方城内回合开始自动回血',
  },
  trench: {
    kind: 'rule',
    reason: '森林/丘陵额外 +2 护甲，强化阵地推进',
  },
  blitz: {
    kind: 'rule',
    reason: '高速单位移动 +2，接敌与撤离节奏更快',
  },
  'night-raid': {
    kind: 'rule',
    reason: '全军视野 −1，侦察与警戒压迫感更强',
  },
  'scorched-earth': {
    kind: 'rule',
    reason: '单位阵亡波及周围，改变密集阵型风险',
  },
  fortress: {
    kind: 'rule',
    reason: '城市更耐打、护甲更高，守城撤离容错提升',
  },
  bloodbath: {
    kind: 'rule',
    reason: '移动视野 +1，鼓励主动推进与激战',
  },
  'last-stand': {
    kind: 'rule',
    reason: '残血单位输出提升，低血反打与残局翻盘更强',
  },
  'high-mobility': {
    kind: 'rule',
    reason: '全军移动、射程、视野 +1，大地图机动拉满',
  },
  seasons: {
    kind: 'rule',
    reason: '四季轮换动态改变移动、视野、射程与护甲',
  },

  /* ---------------- 暂不开放（系统机制不适配） ---------------- */
  naval: {
    kind: 'unsupported',
    reason: '需要海域与临水港，远征战区以陆地与河谷渡口为主',
  },
  'gate-of-the-gods': {
    kind: 'unsupported',
    reason: '请神依赖局内建设和金币生产，远征战区没有这条产线',
  },
  'space-age': {
    kind: 'unsupported',
    reason: '需要月球与星图系统，暂未适配地面搜掠战区',
  },
  'city-works': {
    kind: 'unsupported',
    reason: '依赖城市经济与多资源施工，远征模式关闭局内产金',
  },
  'action-points': {
    kind: 'unsupported',
    reason: '重写行动点回合结构，暂未适配搜打撤节奏与守军 AI',
  },
  blackout: {
    kind: 'unsupported',
    reason: '远征战区已强制开启战争迷雾，规则重叠',
  },
  conscription: {
    kind: 'unsupported',
    reason: '远征模式无局内产线与开局金',
  },
  'turn-order-comp': {
    kind: 'unsupported',
    reason: '远征为非对称搜掠战局，无先后手开局金补偿',
  },
  'dark-turmoil': {
    kind: 'unsupported',
    reason: '全部单位仅限事件召唤，不进入常规战区兵池',
  },
  'containment': {
    kind: 'unsupported',
    reason: '收容物只在关卡里出现，全部不可造，不进入常规战区兵池',
  },
};

{
  const missing = EXPANSIONS.filter(e => !EXPEDITION_PACKS[e.id]).map(e => e.id);
  if (missing.length > 0) {
    console.warn('[远征] 这些扩展尚未在 EXPEDITION_PACKS 中登记：', missing);
  }
}

export interface ExpeditionPackEntry {
  id: string;
  name: string;
  blurb: string;
  kind: ExpeditionPackKind;
  reason: string;
  requires: string[];
  unitCount: number;
  maxEra: number;
}

export interface GarrisonTheme {
  id: string;
  name: string;
  packId: string | null;
  units: string[];
  heroes: string[];
}

/** 剥离远征派生后缀（~L1 / ~R3；老存档的 `#g:` 也剥），还原基础兵种 ID。 */
export function stripUnitVariant(type: string): string {
  return type.split('#')[0]!.replace(/~[LR]\d+$/g, '');
}

const PACK_DEPS: Record<string, string[]> = (() => {
  const out: Record<string, string[]> = {};
  const visit = (id: string, seen: Set<string>): string[] => {
    if (seen.has(id)) return [];
    seen.add(id);
    const def = expansionById(id);
    if (!def) return [id];
    return [id, ...(def.requires ?? []).flatMap(r => visit(r, seen))];
  };
  for (const e of EXPANSIONS) out[e.id] = [...new Set(visit(e.id, new Set()))];
  return out;
})();

const EXPANSION_UNIT_MAP = new Map<string, { def: UnitTypeDef; packId: string }>();
for (const e of EXPANSIONS) {
  for (const u of e.units ?? []) {
    if (!EXPANSION_UNIT_MAP.has(u.id)) EXPANSION_UNIT_MAP.set(u.id, { def: u, packId: e.id });
  }
}

const ERA_POWER_MEDIAN: Record<number, number> = (() => {
  const byEra: Record<number, number[]> = {};
  const all: UnitTypeDef[] = [...Object.values(UNIT_TYPES)];
  for (const e of EXPANSIONS) for (const u of e.units ?? []) all.push(u);
  for (const u of all) {
    if (u.category !== 'combat' || isNaval(u) || u.summonedOnly || u.legacy || !(u.cost > 0)) continue;
    (byEra[u.era ?? 1] ??= []).push(unitPower(u));
  }
  const out: Record<number, number> = {};
  for (const [era, list] of Object.entries(byEra)) {
    const sorted = list.sort((a, b) => a - b);
    out[Number(era)] = sorted[Math.floor(sorted.length / 2)] ?? 0;
  }
  return out;
})();

const UTILITY_MEMO = new Map<string, boolean>();
/** 过滤纯工程/运输/极低战力功能单位，避免填满巡逻队与许可池。 */
export function isUtilityUnitDef(def: UnitTypeDef): boolean {
  const hit = UTILITY_MEMO.get(def.id);
  if (hit !== undefined) return hit;
  if (def.category !== 'combat' || hasFlag(def, 'hero') || isCultivatorDef(def)) {
    UTILITY_MEMO.set(def.id, false);
    return false;
  }
  const median = ERA_POWER_MEDIAN[def.era ?? 1] ?? 0;
  if (!(median > 0)) {
    UTILITY_MEMO.set(def.id, false);
    return false;
  }
  const ratio = unitPower(def) / median;
  const support = (def.abilities ?? []).some(a => abilityById(a)?.group === 'support');
  const utility = ratio < 0.3 || (support && ratio < 0.6);
  UTILITY_MEMO.set(def.id, utility);
  return utility;
}

/** 查找原版或扩展兵种定义（自动剥离装备/军衔/卡级后缀）。 */
export function resolveUnitDef(type: string | null | undefined): UnitTypeDef | undefined {
  if (!type) return undefined;
  const base = stripUnitVariant(type);
  if (isPseudoUnit(base)) return undefined;
  if (Object.hasOwn(UNIT_TYPES, base)) return UNIT_TYPES[base];
  return EXPANSION_UNIT_MAP.get(base)?.def;
}

export function isHeroUnit(type: string | null | undefined): boolean {
  return hasFlag(resolveUnitDef(type), 'hero');
}

/** 兵种所属扩展 ID（原版兵返回 null）。 */
export function unitPackId(type: string | null | undefined): string | null {
  if (!type) return null;
  const base = stripUnitVariant(type);
  if (Object.hasOwn(UNIT_TYPES, base)) return null;
  return EXPANSION_UNIT_MAP.get(base)?.packId ?? null;
}

export function packName(packId: string): string {
  return expansionById(packId)?.name ?? packId;
}

export function unitSourceLabel(type: string | null | undefined): string {
  const pack = unitPackId(type);
  return pack ? packName(pack) : '原版';
}

/** 一个兵种出勤所需的全部扩展（含包前置和兵种 requiresPack 依赖闭包）。 */
export function unitRequiredPacks(type: string | null | undefined): string[] {
  if (!type) return [];
  const base = stripUnitVariant(type);
  if (Object.hasOwn(UNIT_TYPES, base)) return [];
  const hit = EXPANSION_UNIT_MAP.get(base);
  if (!hit) return [];
  const out = [...(PACK_DEPS[hit.packId] ?? [hit.packId])];
  if (hit.def.requiresPack) {
    for (const dep of PACK_DEPS[hit.def.requiresPack] ?? [hit.def.requiresPack]) {
      if (!out.includes(dep)) out.push(dep);
    }
  }
  return out;
}

export function isAllowedExpeditionPack(id: string): boolean {
  const exp = expansionById(id);
  if (exp && isExpansionHidden(exp)) return false;
  const kind = EXPEDITION_PACKS[id]?.kind;
  return kind === 'unit' || kind === 'rule';
}

/** 归一化远征扩展列表：仅保留一期允许的包、补全前置、去重并按注册表稳定排序。 */
export function normalizeExpeditionPacks(ids?: readonly string[] | null): string[] {
  if (!Array.isArray(ids) || !ids.length) return [];
  const allowed = ids.filter(id => typeof id === 'string' && isAllowedExpeditionPack(id));
  const withDeps: string[] = [];
  for (const id of allowed) {
    for (const dep of PACK_DEPS[id] ?? [id]) {
      if (isAllowedExpeditionPack(dep) && !withDeps.includes(dep)) withDeps.push(dep);
    }
  }
  const active = enabledExpansionIds(withDeps);
  /*
   * 2026-12-20 R2 / B 步：子条目 id（`Expansion.subRules` 里的，如 war-economy）也要能留下来——
   * 它们不在 EXPANSIONS 顶层，以前被这一句过滤掉。顺序按「包 + 其子条目」的注册顺序。
   */
  const ordered: string[] = [];
  for (const e of EXPANSIONS) {
    if (active.has(e.id)) ordered.push(e.id);
    for (const r of e.subRules ?? []) if (active.has(r.id)) ordered.push(r.id);
  }
  return ordered;
}

/** 切换某个扩展开关：开启时自动补全前置依赖，关闭时级联关闭依赖它的包。 */
export function toggleExpeditionPack(current: readonly string[] | undefined, packId: string): string[] {
  if (!isAllowedExpeditionPack(packId)) return normalizeExpeditionPacks(current);
  const active = new Set(normalizeExpeditionPacks(current));
  if (active.has(packId)) {
    active.delete(packId);
    for (const id of [...active]) {
      if ((PACK_DEPS[id] ?? []).includes(packId)) active.delete(id);
    }
  } else {
    for (const dep of PACK_DEPS[packId] ?? [packId]) {
      if (isAllowedExpeditionPack(dep)) active.add(dep);
    }
  }
  return normalizeExpeditionPacks([...active]);
}

/** 检查某个兵种当前是否缺少未启用的扩展（方案 B：缺包则保留档案但禁止出勤/招募）。 */
export function missingPacksForUnit(type: string | null | undefined, enabledPacks?: readonly string[] | null): string[] {
  const req = unitRequiredPacks(type);
  if (!req.length) return [];
  const active = new Set(normalizeExpeditionPacks(enabledPacks));
  return req.filter(id => !active.has(id));
}

export function isUnitEnabledInProfile(type: string | null | undefined, enabledPacks?: readonly string[] | null): boolean {
  return !!resolveUnitDef(type) && missingPacksForUnit(type, enabledPacks).length === 0;
}

/** 档案与许可层面的合法兵种：原版兵 或 一期兵种扩展中的非水域/非召唤作战单位。 */
export function isKnownExpeditionUnit(type: unknown): type is string {
  if (typeof type !== 'string' || isPseudoUnit(type)) return false;
  if (Object.hasOwn(UNIT_TYPES, type)) return true;
  const hit = EXPANSION_UNIT_MAP.get(type);
  if (!hit || EXPEDITION_PACKS[hit.packId]?.kind !== 'unit') return false;
  const u = hit.def;
  return u.category === 'combat' && !isNaval(u) && !u.summonedOnly && !u.legacy && u.cost > 0;
}

function unitEligibleInPack(def: UnitTypeDef, active: ReadonlySet<string>): boolean {
  if (def.category !== 'combat' || isNaval(def) || def.summonedOnly || def.legacy || !(def.cost > 0)) return false;
  if (def.requiresPack && !active.has(def.requiresPack)) return false;
  if (isUtilityUnitDef(def)) return false;
  return true;
}

/** 列出指定时代、指定扩展集合下的合规兵种（默认不含英雄）。 */
export function expeditionPoolForEra(
  era: number,
  enabledPacks?: readonly string[] | null,
  opts?: { packId?: string | 'core'; includeHeroes?: boolean; heroesOnly?: boolean },
): string[] {
  const active = new Set(normalizeExpeditionPacks(enabledPacks));
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (u: UnitTypeDef) => {
    if (seen.has(u.id) || (u.era ?? 1) !== era) return;
    if (!unitEligibleInPack(u, active)) return;
    if (opts?.heroesOnly ? !hasFlag(u, 'hero') : !opts?.includeHeroes && hasFlag(u, 'hero')) return;
    seen.add(u.id);
    out.push(u.id);
  };
  if (!opts?.packId || opts.packId === 'core') {
    for (const u of Object.values(UNIT_TYPES)) push(u);
  }
  for (const id of active) {
    if (EXPEDITION_PACKS[id]?.kind !== 'unit') continue;
    if (opts?.packId && opts.packId !== id) continue;
    const exp = expansionById(id);
    for (const u of exp?.units ?? []) push(u);
  }
  return out.sort((a, b) => {
    const ca = resolveUnitDef(a)?.cost ?? 0;
    const cb = resolveUnitDef(b)?.cost ?? 0;
    return ca - cb || a.localeCompare(b);
  });
}

/** 启用了能在指定高时代（E6/E7/E8）组成合法守军主题的扩展时，开放对应战区。 */
export function hasEraExpansion(era: number, enabledPacks?: readonly string[] | null): boolean {
  return garrisonThemesForEra(era, enabledPacks).length > 0;
}

export function hasEra6Expansion(enabledPacks?: readonly string[] | null): boolean {
  return hasEraExpansion(6, enabledPacks);
}

/** 计算当前扩展配置下开放的最高战区时代（基础 5，最高 8）。 */
export function maxEraForPacks(enabledPacks?: readonly string[] | null): number {
  let max = 5;
  for (const era of [6, 7, 8]) {
    if (hasEraExpansion(era, enabledPacks)) max = era;
  }
  return max;
}

/** 按当前已启用的扩展生成指定时代的守军主题列表。 */
export function garrisonThemesForEra(era: number, enabledPacks?: readonly string[] | null): GarrisonTheme[] {
  const active = normalizeExpeditionPacks(enabledPacks);
  const themes: GarrisonTheme[] = [];
  const coreUnits = expeditionPoolForEra(era, active, { packId: 'core' });
  if (coreUnits.length > 0) {
    themes.push({ id: 'core', name: '常规守备军', packId: null, units: coreUnits, heroes: [] });
  }
  for (const id of active) {
    const plan = EXPEDITION_PACKS[id];
    if (plan?.kind !== 'unit') continue;
    let units = expeditionPoolForEra(era, active, { packId: id });
    const heroes = expeditionPoolForEra(era, active, { packId: id, heroesOnly: true });
    // 修真走"低时代多流派 + 按境界成长"路线，E2–E5 放宽时代窗口避免单时代只有 1 个单位。
    if (id === 'cultivation' && era >= 2 && era <= 5) {
      const lo = Math.max(1, era - 2);
      const hi = Math.min(4, era);
      const wide = new Set<string>(units);
      for (let e = lo; e <= hi; e++) {
        for (const u of expeditionPoolForEra(e, active, { packId: id })) wide.add(u);
      }
      units = [...wide].sort((a, b) => (resolveUnitDef(a)?.cost ?? 0) - (resolveUnitDef(b)?.cost ?? 0) || a.localeCompare(b));
    }
    // 奇想 E6 仅有两位终局英雄，常备守军回退到奇想 E5 高魔主力，首领位由 E6 英雄坐镇。
    if (!units.length && heroes.length && era > 1) {
      units = expeditionPoolForEra(era - 1, active, { packId: id });
    }
    if (units.length > 0) {
      themes.push({ id, name: plan.themeName ?? packName(id), packId: id, units, heroes });
    }
  }
  return themes;
}

/** 汇总所有可用于 UI 展示的远征扩展清单（按兵种/规则/暂不开放分好数据，隐藏扩展不出现）。 */
export function expeditionPackCatalog(): ExpeditionPackEntry[] {
  const visible = EXPANSIONS.filter(e => !isExpansionHidden(e));
  const allAllowedUnits = new Set(
    visible.filter(e => EXPEDITION_PACKS[e.id]?.kind === 'unit').map(e => e.id),
  );
  return visible.map(e => {
    const plan = EXPEDITION_PACKS[e.id] ?? { kind: 'unsupported' as const, reason: '暂未适配远征模式' };
    const combatUnits = (e.units ?? []).filter(u => unitEligibleInPack(u, allAllowedUnits));
    const maxEra = combatUnits.reduce((m, u) => Math.max(m, u.era ?? 1), 0);
    return {
      id: e.id,
      name: e.name,
      blurb: e.blurb ?? e.summary ?? '',
      kind: plan.kind,
      reason: plan.reason,
      requires: [...(e.requires ?? [])],
      unitCount: combatUnits.length,
      maxEra,
    };
  });
}
