/**
 * 装备与 3 格（2026-11-29，搜打撤改造第一片）。
 *
 * 口径（`docs/ROGUELIKE-EXTRACT.md` 6.1–6.2）：
 *   · 每个兵 **3 格**，穿在身上的装备和要带出去的战利品**抢同一批格子**；
 *   · **同类只生效一件**（两件甲取最好的那件，不叠加）；
 *   · 装备**只加面板**（攻/甲/血/射程/视野），改规则一律留给藏品 `relics`。
 *
 * 存储：装备**不再派生兵种**（旧 `militia#g:sword+leather`
 * 已删）。局外仍用 `RosterUnit.gear`（3 个 id 的数组）当花名册/仓库数据；进战斗时写进
 * `Unit.items`（`slot:'gear'`、被动生效、一直可见），数值走 `ItemDef.mods`，
 * 由规则层 `itemModsOf(s, u)` 叠上去（同类只生效一件 = 相同 `group` 取 rank 最高）。
 *
 * 本文件里的 `ITEMS` 仍是这批装备的**数据来源**（掉落/售价/图鉴/局外结算都读它）；
 * 进入本局物品表的是下面派生出来的 `ItemDef`（`GEAR_ITEM_DEFS`，`owner:'core'`）。
 */

/** 每个兵几个格 */
import type { Chest, ItemDef as CoreItemDef, UnitTypeDef } from '../types.ts';
import { hasFlag } from '../ability-registry.ts';
import { registerItem } from '../items.ts';
import { isKnownExpeditionUnit, normalizeExpeditionPacks, packName, resolveUnitDef } from './packs.ts';

export const GEAR_SLOTS = 3;

export type GearKind = 'weapon' | 'armor' | 'misc';

export type ItemRarity = 1 | 2 | 3 | 4 | 5;
export const RARITY_META = {
  1: { tier: 1, key: 'common', label: '普通' },
  2: { tier: 2, key: 'uncommon', label: '精良' },
  3: { tier: 3, key: 'rare', label: '稀有' },
  4: { tier: 4, key: 'epic', label: '史诗' },
  5: { tier: 5, key: 'legendary', label: '传说' },
} as const;

export function itemRarity(id: string | null | undefined): ItemRarity {
  if (id === ESCORT_SEAL) return 4;
  const type = permitUnitId(id);
  if (!type) return itemById(id)?.quality ?? 1;
  const def = resolveUnitDef(type);
  if (hasFlag(def, 'hero')) return 5;
  const era = def?.era ?? 1;
  return era <= 1 ? 2 : era === 2 ? 3 : era === 3 ? 4 : 5;
}

export function itemDropHint(id: string): string {
  const base = ({
    1: '低时代战区 · 近处散落箱',
    2: 'E1 起 · 散落箱或上锁箱',
    3: 'E3 起 · 散落箱，或低时代的上锁箱、守卫箱',
    4: 'E4 起 · 散落箱，或深处、高阶宝箱',
    5: '守卫箱概率最高，越高时代越常见。E3 起散落箱也有机会。',
  })[itemRarity(id)];
  const packId = itemById(id)?.packId;
  return packId ? `【${packName(packId)}专属】· ${base}` : base;
}

export function rarityLabel(idOrTier: string | ItemRarity): string {
  return RARITY_META[typeof idOrTier === 'number' ? idOrTier : itemRarity(idOrTier)].label;
}

/**
 * 这件物品**有没有品质**。
 *
 * 品质（普通 / 精良 / 稀有 / 史诗 / 传说）是**远征/搜打撤专属**的概念——
 * 只有远征装备（`ITEMS`）、许可（`permit:<兵种>`）、押运封条有。
 * 其它物品（丹药、藏书、法器、装甲模块、收容物物品……）是**无品质**的，
 * 面板不该把它们兜底成「普通」显示——那是 `itemRarity` 的 fallback（`?? 1`）造成的。
 */
export function hasRarity(id: string | null | undefined): boolean {
  if (!id) return false;
  if (id === ESCORT_SEAL) return true;
  if (permitUnitId(id)) return true;
  return itemById(id) !== undefined;
}

export interface ItemDef {
  id: string;
  name: string;
  kind: GearKind;
  /** 只加面板，不带词条。品质同时决定"同类选谁生效"和售价 */
  quality: ItemRarity;
  /** 可选扩展专属标记：仅启用对应扩展时进入掉落池与图鉴 */
  packId?: string;
  atk?: number;
  /** 攻击百分比加成（整数百分比，例如 25 表示 +25%） */
  atkPct?: number;
  armor?: number;
  /** 护甲百分比加成（整数百分比） */
  armorPct?: number;
  maxHp?: number;
  /** 生命上限百分比加成（整数百分比） */
  maxHpPct?: number;
  range?: number;
  vision?: number;
}

export const ITEMS: Record<string, ItemDef> = {
  // ---- 武器（12 件） ----
  sword: { id: 'sword', name: '铁剑', kind: 'weapon', quality: 1, atk: 3 },
  hand_axe: { id: 'hand_axe', name: '手斧', kind: 'weapon', quality: 1, atk: 3, atkPct: 12 },
  sling: { id: 'sling', name: '投石索', kind: 'weapon', quality: 1, atk: 2, atkPct: 8, vision: 1 },
  spear: { id: 'spear', name: '长矛', kind: 'weapon', quality: 2, atk: 5, atkPct: 14 },
  war_bow: { id: 'war_bow', name: '战弓', kind: 'weapon', quality: 2, atk: 4, atkPct: 12, range: 1 },
  halberd: { id: 'halberd', name: '钩镰戟', kind: 'weapon', quality: 2, atk: 6, atkPct: 15, armor: 2 },
  musket: { id: 'musket', name: '线膛枪', kind: 'weapon', quality: 3, atk: 9, atkPct: 20, range: 1 },
  lance_gear: { id: 'lance_gear', name: '骑枪', kind: 'weapon', quality: 3, atk: 10, atkPct: 26, maxHp: 16 },
  carbine: { id: 'carbine', name: '连发卡宾', kind: 'weapon', quality: 4, atk: 14, atkPct: 28, range: 1, vision: 1 },
  howitzer_sight: { id: 'howitzer_sight', name: '榴弹炮栓', kind: 'weapon', quality: 4, atk: 18, atkPct: 36, armor: 3 },
  rail_barrel: { id: 'rail_barrel', name: '精工主炮管', kind: 'weapon', quality: 5, atk: 22, atkPct: 40, range: 1, armor: 5 },
  sovereign_blade: { id: 'sovereign_blade', name: '帝王战戟', kind: 'weapon', quality: 5, atk: 26, atkPct: 48, armor: 6, maxHp: 45 },
  spirit_sword: { id: 'spirit_sword', name: '青霜飞剑', kind: 'weapon', quality: 4, atk: 16, atkPct: 30, range: 1, vision: 1, packId: 'cultivation' },
  arcane_focus: { id: 'arcane_focus', name: '秘法水晶核', kind: 'weapon', quality: 4, atk: 17, atkPct: 34, range: 1, vision: 1, packId: 'fantasy' },
  // ---- 护甲（12 件 + 2 件扩展专属） ----
  leather: { id: 'leather', name: '皮甲', kind: 'armor', quality: 1, armor: 2, maxHp: 4 },
  buckler: { id: 'buckler', name: '圆木盾', kind: 'armor', quality: 1, armor: 3, armorPct: 10 },
  padded_coat: { id: 'padded_coat', name: '棉甲', kind: 'armor', quality: 1, armor: 2, maxHp: 8, maxHpPct: 12 },
  mail: { id: 'mail', name: '锁甲', kind: 'armor', quality: 2, armor: 4, maxHp: 8, maxHpPct: 15 },
  tower_shield: { id: 'tower_shield', name: '塔盾', kind: 'armor', quality: 2, armor: 5, armorPct: 15, maxHp: 12 },
  plate: { id: 'plate', name: '板甲', kind: 'armor', quality: 3, armor: 7, maxHp: 14, maxHpPct: 24 },
  brigandine: { id: 'brigandine', name: '镶铁轻甲', kind: 'armor', quality: 3, armor: 5, maxHp: 14, maxHpPct: 20, vision: 1 },
  cuirass: { id: 'cuirass', name: '胸甲', kind: 'armor', quality: 3, armor: 6, armorPct: 15, atkPct: 14, maxHp: 18 },
  composite_gear: { id: 'composite_gear', name: '复合装甲', kind: 'armor', quality: 4, armor: 10, armorPct: 22, maxHp: 32, maxHpPct: 30 },
  reactive_plate: { id: 'reactive_plate', name: '反应装甲', kind: 'armor', quality: 4, armor: 11, armorPct: 25, atkPct: 20, maxHp: 28, maxHpPct: 22 },
  aegis_plate: { id: 'aegis_plate', name: '统帅圣盾甲', kind: 'armor', quality: 5, armor: 14, armorPct: 30, maxHp: 50, maxHpPct: 38, vision: 1 },
  titan_bulwark: { id: 'titan_bulwark', name: '泰坦壁垒甲', kind: 'armor', quality: 5, armor: 18, armorPct: 38, maxHp: 65, maxHpPct: 45 },
  dragon_scale: { id: 'dragon_scale', name: '古龙鳞甲', kind: 'armor', quality: 5, armor: 16, armorPct: 34, atkPct: 18, maxHp: 58, maxHpPct: 40, packId: 'fantasy' },
  reactive_frame: { id: 'reactive_frame', name: '外骨骼反应框架', kind: 'armor', quality: 5, armor: 20, armorPct: 40, maxHp: 70, maxHpPct: 45, packId: 'armor-era7' },
  // ---- 杂项（12 件 + 2 件扩展专属） ----
  ration: { id: 'ration', name: '干粮', kind: 'misc', quality: 1, maxHp: 6, maxHpPct: 10, vision: 1 },
  binocular: { id: 'binocular', name: '望远镜', kind: 'misc', quality: 1, vision: 2 },
  whetstone: { id: 'whetstone', name: '磨刀石', kind: 'misc', quality: 1, atk: 2, atkPct: 10, maxHp: 4 },
  medkit: { id: 'medkit', name: '急救包', kind: 'misc', quality: 2, maxHp: 14, maxHpPct: 20 },
  scope: { id: 'scope', name: '瞄准镜', kind: 'misc', quality: 2, atkPct: 10, range: 1, vision: 1 },
  compass: { id: 'compass', name: '战地罗盘', kind: 'misc', quality: 3, atkPct: 14, maxHp: 14, maxHpPct: 16, vision: 2 },
  ammo_pouch: { id: 'ammo_pouch', name: '穿甲弹匣', kind: 'misc', quality: 3, atk: 6, atkPct: 20, range: 1 },
  field_radio: { id: 'field_radio', name: '战术电台', kind: 'misc', quality: 4, atk: 6, atkPct: 22, range: 1, vision: 2 },
  trauma_kit: { id: 'trauma_kit', name: '战地手术箱', kind: 'misc', quality: 4, armor: 4, maxHp: 35, maxHpPct: 35 },
  laser_rangefinder: { id: 'laser_rangefinder', name: '测距仪', kind: 'misc', quality: 4, atkPct: 25, range: 1, vision: 3 },
  war_banner: { id: 'war_banner', name: '远征战旗', kind: 'misc', quality: 5, atkPct: 30, armor: 6, armorPct: 20, maxHp: 45, maxHpPct: 32, vision: 2 },
  command_seal: { id: 'command_seal', name: '战区统帅令', kind: 'misc', quality: 5, atk: 12, atkPct: 32, armor: 8, armorPct: 25, maxHp: 50, maxHpPct: 35, range: 1, vision: 2 },
  jade_talisman: { id: 'jade_talisman', name: '九霄护心玉', kind: 'misc', quality: 5, atkPct: 24, armor: 7, armorPct: 22, maxHp: 48, maxHpPct: 36, vision: 2, packId: 'cultivation' },
  fusion_core: { id: 'fusion_core', name: '微型聚变核心', kind: 'misc', quality: 5, atk: 15, atkPct: 36, armor: 9, armorPct: 28, maxHp: 60, maxHpPct: 42, range: 1, vision: 2, packId: 'armor-era8' },
};

/**
 * 把远征的 37 件装备（+ 许可 / 押运封条）**转成通用物品定义**。
 *
 * 口径（用户在 H 步拍板）：`slot:'gear'`、`activate:'passive'`、`visible:'always'`、
 * `owner:'core'`（核心本体物品，每局都在 `state.itemTable` 里）；数值写 `mods`；
 * `group`=装备的 kind（同类只生效一件）、`rank`=品质（同 kind 里品质最高的那件生效）。
 * 许可与押运封条也是 `gear` 物品（占 1 格、能丢能卖），效果不在数值上（结算/解锁照旧按 id 认）。
 */
export function registerGearItems(): CoreItemDef[] {
  const out: CoreItemDef[] = [];
  for (const it of Object.values(ITEMS)) {
    const def: CoreItemDef = {
      id: it.id,
      name: it.name,
      summary: gearBonusText(it),
      owner: 'core',
      slot: 'gear',
      activate: 'passive',
      visible: 'always',
      group: it.kind,
      rank: it.quality,
      mods: {
        atk: it.atk, atkPct: it.atkPct, armor: it.armor, armorPct: it.armorPct,
        maxHp: it.maxHp, maxHpPct: it.maxHpPct, range: it.range, vision: it.vision,
      },
    };
    registerItem(def);
    out.push(def);
  }
  const seal: CoreItemDef = {
    id: ESCORT_SEAL, name: '押运封条', summary: '押运物资 · 占1格，带回完成押运委托',
    owner: 'core', slot: 'gear', activate: 'passive', visible: 'always',
  };
  registerItem(seal);
  out.push(seal);
  return out;
}

/** 许可物品定义（`permit:<兵种>`；效果是回基地解锁/招募，不是数值） */
function permitItemDef(id: string): CoreItemDef | null {
  const type = permitUnitId(id);
  if (!type) return null;
  return {
    id, name: permitDisplayName(id), summary: itemEffectText(id),
    owner: 'core', slot: 'gear', activate: 'passive', visible: 'always',
  };
}

/**
 * 某件远征装备/许可/封条的**通用物品定义**（找不到就按 id 现造许可定义）。
 * 它在 `items.registerItem` 里登记过，所以 `itemDefOf` 查得到；`itemTableFor` 里
 * `owner:'core'` 的都会进本局表。
 */
export function gearItemDefOf(id: string | null | undefined): CoreItemDef | undefined {
  if (!id) return undefined;
  const d = itemById(id);
  if (d) {
    return {
      id: d.id, name: d.name, summary: gearBonusText(d), owner: 'core', slot: 'gear',
      activate: 'passive', visible: 'always', group: d.kind, rank: d.quality,
      mods: {
        atk: d.atk, atkPct: d.atkPct, armor: d.armor, armorPct: d.armorPct,
        maxHp: d.maxHp, maxHpPct: d.maxHpPct, range: d.range, vision: d.vision,
      },
    };
  }
  if (id === ESCORT_SEAL) {
    return { id: ESCORT_SEAL, name: '押运封条', summary: '押运物资 · 占1格，带回完成押运委托', owner: 'core', slot: 'gear', activate: 'passive', visible: 'always' };
  }
  return permitItemDef(id) ?? undefined;
}


/** 装备的"身价"：卖店价与结算估值共用一把尺子 */
export const ITEM_PRICE: Record<string, number> = {
  // 武器
  sword: 40, hand_axe: 45, sling: 45,
  spear: 90, war_bow: 115, halberd: 110,
  musket: 200, lance_gear: 190,
  carbine: 340, howitzer_sight: 360,
  rail_barrel: 540, sovereign_blade: 580,
  spirit_sword: 380, arcane_focus: 390,
  // 护甲
  leather: 60, buckler: 55, padded_coat: 55,
  mail: 160, tower_shield: 165,
  plate: 320, brigandine: 260, cuirass: 290,
  composite_gear: 480, reactive_plate: 500,
  aegis_plate: 720, titan_bulwark: 760,
  dragon_scale: 780, reactive_frame: 820,
  // 杂项
  ration: 30, binocular: 50, whetstone: 45,
  medkit: 110, scope: 120,
  compass: 220, ammo_pouch: 240,
  field_radio: 380, trauma_kit: 370, laser_rangefinder: 410,
  war_banner: 640, command_seal: 780,
  jade_talisman: 720, fusion_core: 880,
};

export function makePermitId(unitId: string): string {
  return 'permit:' + unitId;
}

export function permitUnitId(id?: string | null): string | null {
  const type = id?.startsWith('permit:') ? id.slice(7) : '';
  return isKnownExpeditionUnit(type) ? type : null;
}

export function isPermitItem(id?: string | null): boolean {
  return permitUnitId(id) !== null;
}

export function permitDisplayName(id: string): string {
  const type = permitUnitId(id);
  const def = type ? resolveUnitDef(type) : undefined;
  if (!def) return '未知许可';
  return def.name + (hasFlag(def, 'hero') ? '英雄招募许可' : '解锁许可');
}

export function permitPrice(id: string): number {
  const type = permitUnitId(id);
  const def = type ? resolveUnitDef(type) : undefined;
  return def ? Math.ceil(def.cost / 2) : 0;
}

// 旧远征装备与七、八时代机甲模块重名。只在明确是远征装备时转换，机甲槽沿用原编号。
export function canonicalGearId(id: string): string {
  return id === 'lance' || id === 'composite' ? id + '_gear' : id;
}

export function itemPrice(id: string): number {
  id = canonicalGearId(id);
  return Object.hasOwn(ITEM_PRICE, id) ? ITEM_PRICE[id] : permitPrice(id);
}

export function itemById(id: string | null | undefined): ItemDef | undefined {
  const key = id && canonicalGearId(id);
  return key && Object.hasOwn(ITEMS, key) ? ITEMS[key] : undefined;
}

export interface GearBonus {
  atk: number;
  atkPct: number;
  armor: number;
  armorPct: number;
  maxHp: number;
  maxHpPct: number;
  range: number;
  vision: number;
}

const EMPTY: GearBonus = { atk: 0, atkPct: 0, armor: 0, armorPct: 0, maxHp: 0, maxHpPct: 0, range: 0, vision: 0 };

/**
 * 3 格能给的加总。
 *
 * **同类只生效一件**：同 kind 里挑品质最高的那一件（同品质按 id 稳定排序），
 * 其余忽略。这条规则的理由写在文档 6.1：叠三件甲会长出"玩家看不懂自己几层甲"的怪东西。
 */
export function gearBonus(gear: readonly (string | null)[] | undefined): GearBonus {
  if (!gear || gear.length === 0) return { ...EMPTY };
  const best = new Map<GearKind, ItemDef>();
  for (const id of gear) {
    const def = itemById(id);
    if (!def) continue;
    const cur = best.get(def.kind);
    if (!cur || def.quality > cur.quality || (def.quality === cur.quality && def.id < cur.id)) {
      best.set(def.kind, def);
    }
  }
  const out: GearBonus = { ...EMPTY };
  for (const def of best.values()) {
    out.atk += def.atk ?? 0;
    out.atkPct += def.atkPct ?? 0;
    out.armor += def.armor ?? 0;
    out.armorPct += def.armorPct ?? 0;
    out.maxHp += def.maxHp ?? 0;
    out.maxHpPct += def.maxHpPct ?? 0;
    out.range += def.range ?? 0;
    out.vision += def.vision ?? 0;
  }
  return out;
}

export const ESCORT_SEAL = 'cargo:seal';


function fmtStat(label: string, flat?: number, pct?: number): string {
  if (flat && pct) return `${label}+${flat}(+${pct}%)`;
  if (flat) return `${label}+${flat}`;
  if (pct) return `${label}+${pct}%`;
  return '';
}

export function gearBonusText(b: Partial<GearBonus>): string {
  return [
    fmtStat('攻', b.atk, b.atkPct),
    fmtStat('甲', b.armor, b.armorPct),
    fmtStat('血', b.maxHp, b.maxHpPct),
    b.range && `射+${b.range}`,
    b.vision && `视+${b.vision}`,
  ].filter(Boolean).join(' · ');
}

export function itemEffectText(id: string): string {
  if (id === ESCORT_SEAL) return '押运物资 · 占1格，带回完成押运委托';
  const permit = permitUnitId(id);
  if (permit) return hasFlag(resolveUnitDef(permit), 'hero') ? '占1格 · 回基地消耗许可招募该英雄一次' : '占1格 · 回基地解锁兵种';
  return gearBonusText(itemById(id) ?? {});
}

export function itemWithEffect(id: string): string {
  const name = id === ESCORT_SEAL ? '押运封条' : itemById(id)?.name ?? (isPermitItem(id) ? permitDisplayName(id) : '');
  return name ? `${name}（${itemEffectText(id)}）` : '';
}

export function gearIsEmpty(gear: readonly (string | null)[] | undefined): boolean {
  return !(gear ?? []).some(id => !!itemById(id) || isPermitItem(id));
}

/*
 * 2026-12-21 `gearSig / gearTypeId / parseGearType / stripGear / registerGearVariant`
 * 已删——装备不再派生 `militia#g:sword+leather` 这种兵种 id，而是 `Unit.items`（slot:'gear'）。
 * 老存档里还躺着 `#g:` 兵种 id 的，由 `save-migrate` v18 拆回基础兵种 + 物品。
 */

/**
 * 治疗费：按"缺多少血补多少"折算，最多 **25% 单价**（2026-11-29 用户定：按兵种单价百分比）。
 *
 * 满血撤出来的不花钱；血见底的按 25% 收。这样"带伤撤回"有代价，
 * 但不像"每局固定扣一笔"那样无差别惩罚。
 */
export const HEAL_PCT = 0.25;

export function healCost(unitCost: number, hp: number, maxHp: number): number {
  const max = Math.max(1, maxHp);
  const missing = Math.max(0, max - Math.max(0, hp)) / max;
  if (missing <= 0) return 0;
  return Math.ceil(Math.max(0, unitCost) * HEAL_PCT * missing);
}

/** 把任意长度的装备表补成 3 格（读老存档、UI 传短数组都走这里） */
export function padGear(gear: readonly (string | null)[] | undefined): (string | null)[] {
  const out: (string | null)[] = [];
  for (let i = 0; i < GEAR_SLOTS; i += 1) {
    const id = gear?.[i];
    out.push(typeof id === 'string' ? canonicalGearId(id) : null);
  }
  return out;
}

/** 结合固定值与百分比装备加成后的生命上限（治疗、营地血条与战局变体共用同一公式：先加固定再乘百分比） */
export function applyGearMaxHp(baseMaxHp: number, gear: readonly (string | null)[] | undefined): number {
  const b = gearBonus(gear);
  let out = baseMaxHp + b.maxHp;
  if (b.maxHpPct) out = Math.round(out * (1 + b.maxHpPct / 100));
  return Math.max(1, out);
}

/** 这个兵带着这套装备时的血量上限（治疗、进场夹取 hp 都用它） */
export function maxHpWithGear(
  types: Record<string, UnitTypeDef>,
  baseType: string,
  gear: readonly (string | null)[] | undefined,
): number {
  const base = types[baseType]?.maxHp ?? 0;
  return applyGearMaxHp(base, gear);
}

/**
 * 制式装备（按城市时代发）。
 *
 * 规则只有一条：**最多占两格，永远留一格空着**。
 * 空着的那格是给战利品留的——开局就把三格占满，玩家第一次搜到东西时无处可放，
 * "3 格要取舍"这件事也就永远学不会。
 */
export function starterKit(era: number): (string | null)[] {
  const e = Math.max(1, Math.floor(era));
  if (e <= 2) return ['sword', 'leather', null];
  if (e <= 4) return ['spear', 'mail', null];
  return ['musket', 'plate', null];
}

/** 装备的短标记：铁剑→剑、皮甲→甲、望远镜→望（按同类只生效一件之后取） */
export function gearTags(gear: readonly (string | null)[] | undefined): string {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const id of gear ?? []) {
    const def = itemById(id);
    if (!def || seen.has(def.kind)) continue;
    seen.add(def.kind);
    out.push(def.name.slice(-1));
  }
  return out.join('');
}

/** 各类里的"好东西"顺序（掉落与保留都按这个档次走） */
const TIER: Record<GearKind, string[]> = {
  weapon: ['sword', 'hand_axe', 'sling', 'spear', 'war_bow', 'halberd', 'musket', 'lance_gear', 'carbine', 'howitzer_sight', 'rail_barrel', 'sovereign_blade', 'spirit_sword', 'arcane_focus'],
  armor: ['leather', 'buckler', 'padded_coat', 'mail', 'tower_shield', 'plate', 'brigandine', 'cuirass', 'composite_gear', 'reactive_plate', 'aegis_plate', 'titan_bulwark', 'dragon_scale', 'reactive_frame'],
  misc: ['ration', 'binocular', 'whetstone', 'medkit', 'scope', 'compass', 'ammo_pouch', 'field_radio', 'trauma_kit', 'laser_rangefinder', 'war_banner', 'command_seal', 'jade_talisman', 'fusion_core'],
};

function drawLoot(era: number, roll: number, pool: string[], enabledPacks?: readonly string[] | null, floor?: number): string {
  const max = Math.max(1, Math.floor(era));
  const min = floor ?? (max >= 4 ? 2 : 1);
  const active = new Set(normalizeExpeditionPacks(enabledPacks));
  const eligible = pool.filter(id => {
    const def = ITEMS[id];
    if (def.packId && !active.has(def.packId)) return false;
    return def.quality >= min && def.quality <= max;
  });
  const idx = Math.min(eligible.length - 1, Math.floor(Math.max(0, roll) * eligible.length));
  return eligible[idx]!;
}

export function lootForEra(era: number, roll: number, enabledPacks?: readonly string[] | null): string {
  return drawLoot(era, roll, Object.values(TIER).flat(), enabledPacks);
}

/** 远征限定。每行依次是散落、上锁、守卫箱的传说基础概率（百分比），含许可。 */
const EXPEDITION_GOLD_RATES = [
  [0, 0, 1], [0, 0.5, 2], [0.5, 2, 5], [1.5, 5, 12],
  [4, 10, 21], [7, 16, 30], [10, 23, 40], [14, 31, 52],
] as const;

export function chestGoldRate(era: number, tier: Chest['tier'], deep = false, bonus = 0): number {
  const row = EXPEDITION_GOLD_RATES[era - 1] ?? EXPEDITION_GOLD_RATES[0];
  const boosted = bonus > 0 && (tier > 1 || deep);
  return row[tier - 1]! * (100 + (deep ? 15 : 0) + (boosted ? 15 : 0)) / 100;
}

/** 先定是否传说，再从同档装备抽取，避免开关扩展改变出金率。 */
export function expeditionGear(legendary: boolean, quality: number, roll: number, packs?: readonly string[]): string {
  return drawLoot(legendary ? 5 : Math.min(4, quality), roll, Object.values(TIER).flat(), packs, legendary ? 5 : undefined);
}

/** 列出当前图鉴应展示的装备：全部 36 件基础装 + 已启用扩展或曾发现的扩展专属装。 */
export function codexItemsFor(enabledPacks?: readonly string[] | null, discovered?: ReadonlySet<string>): ItemDef[] {
  const active = new Set(normalizeExpeditionPacks(enabledPacks));
  return Object.values(ITEMS)
    .filter(d => !d.packId || active.has(d.packId) || discovered?.has(d.id))
    .sort((a, b) => b.quality - a.quality);
}

/**
 * 结算：每类只留最好的一件穿在身上，其余变现。
 *
 * 这解决了"3 格既穿戴又携带"的结算歧义：士兵不会带着三件甲回家，
 * 他挑一件穿上，剩下的换成钱——这也正是搜打撤里"带出去卖钱"的意思。
 */
export function keepBest(gear: readonly (string | null)[] | undefined): {
  keep: (string | null)[];
  sell: string[];
  permits: string[];
} {
  const best = new Map<GearKind, ItemDef>();
  const sell: string[] = [];
  const permits: string[] = [];
  for (const id of gear ?? []) {
    if (id && isPermitItem(id)) {
      permits.push(id);
      continue;
    }
    const def = itemById(id);
    if (!def) continue;
    const cur = best.get(def.kind);
    if (!cur) {
      best.set(def.kind, def);
    } else if (def.quality > cur.quality || (def.quality === cur.quality && def.id < cur.id)) {
      sell.push(cur.id);
      best.set(def.kind, def);
    } else {
      sell.push(def.id);
    }
  }
  const keep: (string | null)[] = [];
  for (const kind of ['weapon', 'armor', 'misc'] as GearKind[]) keep.push(best.get(kind)?.id ?? null);
  while (keep.length < GEAR_SLOTS) keep.push(null);
  return { keep, sell, permits };
}

/**
 * 从"什么兵种身上掉的"折算成一件物品（`lootForEra` 的表亲）。
 *
 * 规则层只记 `fromType`，这里负责翻译：
 * 按时代限定品质、远程掉武器、重甲掉甲、其余掉杂项。
 */
export function lootForType(def: UnitTypeDef | undefined, roll: number, enabledPacks?: readonly string[] | null): string {
  if (!def) return lootForEra(1, roll, enabledPacks);
  const kind: GearKind = def.range > 1 ? 'weapon' : def.armor >= 5 ? 'armor' : 'misc';
  return drawLoot(def.era, roll, TIER[kind], enabledPacks);
}
/** 把"从什么身上掉的"折算成物品：`chest:N` 走箱子表，其余按兵种。 */
export function lootFrom(fromType: string, def: UnitTypeDef | undefined, roll: number, enabledPacks?: readonly string[] | null): string {
  if (fromType.startsWith('chest:')) {
    const tier = Number(fromType.slice(6)) || 1;
    // 一档箱按二代池、二档按四代、三档按六代抽
    return lootForEra(Math.min(6, tier * 2), roll, enabledPacks);
  }
  return lootForType(def, roll, enabledPacks);
}

// 模块加载时就把这批核心装备登记进物品注册表（`itemTableFor` 会把 owner:'core' 的放进每一局）
registerGearItems();
