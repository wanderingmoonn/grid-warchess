/**
 * 装备与 3 格（2026-11-29，搜打撤改造第一片）。
 *
 * 口径（`docs/ROGUELIKE-EXTRACT.md` 6.1–6.2）：
 *   · 每个兵 **3 格**，穿在身上的装备和要带出去的战利品**抢同一批格子**；
 *   · **同类只生效一件**（两件甲取最好的那件，不叠加）；
 *   · 装备**只加面板**（攻/甲/血/射程/视野），改规则一律留给藏品 `relics`。
 *
 * 为什么装备要用"派生兵种 id"而不是给 Unit 加字段：
 * 引擎里攻/甲/射程都读 `state.unitTypes[type]`，没有实例级覆盖字段
 * （只有 `maxHpBonus` 这一项例外）。所以这里照搬 `compile.ts` 的老办法——
 * 给一套装备生成一个派生 type，`militia` → `militia#g:sword+leather`，
 * 规则内核一个字都不用改，面板读的也是同一张表。
 */

/** 每个兵几个格 */
import { UNIT_TYPES, isPseudoUnit } from '../config.ts';
import type { UnitTypeDef } from '../types.ts';
import { unitStatVariant } from '../unit-variant.ts';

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
  const era = UNIT_TYPES[type].era;
  return era <= 1 ? 2 : era === 2 ? 3 : era === 3 ? 4 : 5;
}

export function itemDropHint(id: string): string {
  return ({
    1: 'E1–E3 · 搜寻近处的散落箱',
    2: 'E1 起 · 散落箱或上锁箱',
    3: 'E3 起 · 散落箱，或任意战区上锁箱',
    4: 'E4 起 · 散落箱，或任意战区上锁箱',
    5: 'E5 散落箱，或各战区深处上锁箱、守卫箱',
  })[itemRarity(id)];
}

export function rarityLabel(idOrTier: string | ItemRarity): string {
  return RARITY_META[typeof idOrTier === 'number' ? idOrTier : itemRarity(idOrTier)].label;
}

export interface ItemDef {
  id: string;
  name: string;
  kind: GearKind;
  /** 只加面板，不带词条。品质同时决定"同类选谁生效"和售价 */
  quality: ItemRarity;
  atk?: number;
  armor?: number;
  maxHp?: number;
  range?: number;
  vision?: number;
}

export const ITEMS: Record<string, ItemDef> = {
  // ---- 武器（12 件） ----
  sword: { id: 'sword', name: '铁剑', kind: 'weapon', quality: 1, atk: 3 },
  hand_axe: { id: 'hand_axe', name: '手斧', kind: 'weapon', quality: 1, atk: 4 },
  sling: { id: 'sling', name: '投石索', kind: 'weapon', quality: 1, atk: 2, vision: 1 },
  spear: { id: 'spear', name: '长矛', kind: 'weapon', quality: 2, atk: 5 },
  war_bow: { id: 'war_bow', name: '战弓', kind: 'weapon', quality: 2, atk: 4, range: 1 },
  halberd: { id: 'halberd', name: '钩镰戟', kind: 'weapon', quality: 2, atk: 6, armor: 1 },
  musket: { id: 'musket', name: '线膛枪', kind: 'weapon', quality: 3, atk: 9, range: 1 },
  lance: { id: 'lance', name: '骑枪', kind: 'weapon', quality: 3, atk: 11, maxHp: 4 },
  carbine: { id: 'carbine', name: '连发卡宾', kind: 'weapon', quality: 4, atk: 12, range: 1, vision: 1 },
  howitzer_sight: { id: 'howitzer_sight', name: '榴弹炮栓', kind: 'weapon', quality: 4, atk: 15, armor: 1 },
  rail_barrel: { id: 'rail_barrel', name: '精工主炮管', kind: 'weapon', quality: 5, atk: 16, range: 1, armor: 2 },
  sovereign_blade: { id: 'sovereign_blade', name: '帝王战戟', kind: 'weapon', quality: 5, atk: 20, armor: 3, maxHp: 10 },
  // ---- 护甲（12 件） ----
  leather: { id: 'leather', name: '皮甲', kind: 'armor', quality: 1, armor: 2, maxHp: 4 },
  buckler: { id: 'buckler', name: '圆木盾', kind: 'armor', quality: 1, armor: 3 },
  padded_coat: { id: 'padded_coat', name: '棉甲', kind: 'armor', quality: 1, armor: 1, maxHp: 7 },
  mail: { id: 'mail', name: '锁甲', kind: 'armor', quality: 2, armor: 4, maxHp: 8 },
  tower_shield: { id: 'tower_shield', name: '塔盾', kind: 'armor', quality: 2, armor: 5, maxHp: 6 },
  plate: { id: 'plate', name: '板甲', kind: 'armor', quality: 3, armor: 7, maxHp: 14 },
  brigandine: { id: 'brigandine', name: '镶铁轻甲', kind: 'armor', quality: 3, armor: 5, maxHp: 12, vision: 1 },
  cuirass: { id: 'cuirass', name: '胸甲', kind: 'armor', quality: 3, armor: 6, atk: 2, maxHp: 10 },
  composite: { id: 'composite', name: '复合装甲', kind: 'armor', quality: 4, armor: 9, maxHp: 20 },
  reactive_plate: { id: 'reactive_plate', name: '反应装甲', kind: 'armor', quality: 4, armor: 10, atk: 3, maxHp: 16 },
  aegis_plate: { id: 'aegis_plate', name: '统帅圣盾甲', kind: 'armor', quality: 5, armor: 12, maxHp: 28, vision: 1 },
  titan_bulwark: { id: 'titan_bulwark', name: '泰坦壁垒甲', kind: 'armor', quality: 5, armor: 15, maxHp: 34 },
  // ---- 杂项（12 件） ----
  ration: { id: 'ration', name: '干粮', kind: 'misc', quality: 1, maxHp: 4, vision: 1 },
  binocular: { id: 'binocular', name: '望远镜', kind: 'misc', quality: 1, vision: 2 },
  whetstone: { id: 'whetstone', name: '磨刀石', kind: 'misc', quality: 1, atk: 2, maxHp: 2 },
  medkit: { id: 'medkit', name: '急救包', kind: 'misc', quality: 2, maxHp: 10 },
  scope: { id: 'scope', name: '瞄准镜', kind: 'misc', quality: 2, range: 1, vision: 1 },
  compass: { id: 'compass', name: '战地罗盘', kind: 'misc', quality: 3, atk: 3, vision: 2, maxHp: 6 },
  ammo_pouch: { id: 'ammo_pouch', name: '穿甲弹匣', kind: 'misc', quality: 3, atk: 5, range: 1 },
  field_radio: { id: 'field_radio', name: '战术电台', kind: 'misc', quality: 4, atk: 5, range: 1, vision: 2 },
  trauma_kit: { id: 'trauma_kit', name: '战地手术箱', kind: 'misc', quality: 4, armor: 3, maxHp: 22 },
  laser_rangefinder: { id: 'laser_rangefinder', name: '测距仪', kind: 'misc', quality: 4, atk: 4, range: 1, vision: 3 },
  war_banner: { id: 'war_banner', name: '远征战旗', kind: 'misc', quality: 5, atk: 8, armor: 4, maxHp: 16, vision: 2 },
  command_seal: { id: 'command_seal', name: '战区统帅令', kind: 'misc', quality: 5, atk: 10, armor: 5, maxHp: 18, range: 1, vision: 2 },
};

/** 装备的"身价"：卖店价与结算估值共用一把尺子 */
export const ITEM_PRICE: Record<string, number> = {
  // 武器
  sword: 40, hand_axe: 45, sling: 45,
  spear: 90, war_bow: 115, halberd: 110,
  musket: 200, lance: 190,
  carbine: 340, howitzer_sight: 360,
  rail_barrel: 540, sovereign_blade: 580,
  // 护甲
  leather: 60, buckler: 55, padded_coat: 55,
  mail: 160, tower_shield: 165,
  plate: 320, brigandine: 260, cuirass: 290,
  composite: 480, reactive_plate: 500,
  aegis_plate: 720, titan_bulwark: 760,
  // 杂项
  ration: 30, binocular: 50, whetstone: 45,
  medkit: 110, scope: 120,
  compass: 220, ammo_pouch: 240,
  field_radio: 380, trauma_kit: 370, laser_rangefinder: 410,
  war_banner: 640, command_seal: 780,
};

export function makePermitId(unitId: string): string {
  return 'permit:' + unitId;
}

export function permitUnitId(id?: string | null): string | null {
  const type = id?.startsWith('permit:') ? id.slice(7) : '';
  return Object.hasOwn(UNIT_TYPES, type) && !isPseudoUnit(type) ? type : null;
}

export function isPermitItem(id?: string | null): boolean {
  return permitUnitId(id) !== null;
}

export function permitDisplayName(id: string): string {
  const type = permitUnitId(id);
  return type ? UNIT_TYPES[type].name + '解锁许可' : '未知许可';
}

export function permitPrice(id: string): number {
  const type = permitUnitId(id);
  return type ? Math.ceil(UNIT_TYPES[type].cost / 2) : 0;
}

export function itemPrice(id: string): number {
  return Object.hasOwn(ITEM_PRICE, id) ? ITEM_PRICE[id] : permitPrice(id);
}

export function itemById(id: string | null | undefined): ItemDef | undefined {
  return id && Object.hasOwn(ITEMS, id) ? ITEMS[id] : undefined;
}

export interface GearBonus {
  atk: number;
  armor: number;
  maxHp: number;
  range: number;
  vision: number;
}

const EMPTY: GearBonus = { atk: 0, armor: 0, maxHp: 0, range: 0, vision: 0 };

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
    out.armor += def.armor ?? 0;
    out.maxHp += def.maxHp ?? 0;
    out.range += def.range ?? 0;
    out.vision += def.vision ?? 0;
  }
  return out;
}

export const ESCORT_SEAL = 'cargo:seal';

export function gearBonusText(b: Partial<GearBonus>): string {
  return [
    b.atk && `攻+${b.atk}`, b.armor && `甲+${b.armor}`, b.maxHp && `血+${b.maxHp}`,
    b.range && `射+${b.range}`, b.vision && `视+${b.vision}`,
  ].filter(Boolean).join(' · ');
}

export function itemEffectText(id: string): string {
  if (id === ESCORT_SEAL) return '押运物资 · 占1格，带回完成押运委托';
  if (isPermitItem(id)) return '占1格 · 回基地解锁兵种';
  return gearBonusText(itemById(id) ?? {});
}

export function itemWithEffect(id: string): string {
  const name = id === ESCORT_SEAL ? '押运封条' : itemById(id)?.name ?? (isPermitItem(id) ? permitDisplayName(id) : '');
  return name ? `${name}（${itemEffectText(id)}）` : '';
}

export function gearIsEmpty(gear: readonly (string | null)[] | undefined): boolean {
  return !(gear ?? []).some(id => !!itemById(id) || isPermitItem(id));
}

/** 一组装备的签名（只取有效的、排过序的 id），用于生成派生 type */
export function gearSig(gear: readonly (string | null)[] | undefined): string {
  const ids = (gear ?? []).filter((g): g is string => !!itemById(g));
  const kinds = new Set<string>();
  const kept: string[] = [];
  for (const id of ids) {
    const def = ITEMS[id]!;
    if (kinds.has(def.kind)) continue;
    kinds.add(def.kind);
    kept.push(id);
  }
  return kept.sort().join('+');
}

/** 派生兵种 id 的分隔符：`rifleman#g:mail+sword` */
const GEAR_MARK = '#g:';

export function gearTypeId(baseType: string, gear: readonly (string | null)[] | undefined): string {
  const sig = gearSig(gear);
  return sig ? `${baseType}${GEAR_MARK}${sig}` : baseType;
}

export function parseGearType(type: string): { base: string; gear: string[] } | null {
  const at = type.indexOf(GEAR_MARK);
  if (at <= 0) return null;
  const base = type.slice(0, at);
  const gear = type
    .slice(at + GEAR_MARK.length)
    .split('+')
    .filter(Boolean);
  return { base, gear };
}

/** 去掉装备尾巴，拿回基础兵种 id（含卡等级后缀 `~L2`） */
export function stripGear(type: string): string {
  const parsed = parseGearType(type);
  return parsed ? parsed.base : type;
}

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
  for (let i = 0; i < GEAR_SLOTS; i += 1) out.push(gear?.[i] ?? null);
  return out;
}

/**
 * 注册带装备的兵种变体，返回类型 id。
 *
 * 和 `compile.ts` 的卡等级一个套路：**派生 type 而不是改原表**——原表是双方共用的，
 * 改它等于给敌人也发装备。派生出来的 type 只挂在玩家这一侧的兵身上。
 */
export function registerGearVariant(
  types: Record<string, UnitTypeDef>,
  baseType: string,
  gear: readonly (string | null)[] | undefined,
): string {
  const id = gearTypeId(baseType, gear);
  if (id === baseType) return baseType;
  if (types[id]) return id;
  const def = types[baseType];
  if (!def) return baseType;
  const b = gearBonus(gear);
  /*
   * 克隆逻辑统一在 `core/unit-variant.ts`（2026-12-09）。
   * id（`兵种#g:装备`）和名字（"民兵·剑甲"）由这里给，保持原样——
   * 装备的派生 id 会被撤离结算和存档引用。
   *
   * 名字带上装备，玩家在面板上才看得见"这个兵穿了什么"——
   * 只写"· 装备"等于什么都没说。取每件名字的最后一个字（铁剑→剑、皮甲→甲）。
   */
  return unitStatVariant(
    types,
    baseType,
    { atk: b.atk, armor: b.armor, hp: b.maxHp, range: b.range, vision: b.vision },
    { id, artId: def.artId ?? def.id, name: `${def.name}·${gearTags(gear)}` },
  );
}

/** 这个兵带着这套装备时的血量上限（治疗、进场夹取 hp 都用它） */
export function maxHpWithGear(
  types: Record<string, UnitTypeDef>,
  baseType: string,
  gear: readonly (string | null)[] | undefined,
): number {
  const base = types[baseType]?.maxHp ?? 0;
  return Math.max(1, base + gearBonus(gear).maxHp);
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
  weapon: ['sword', 'hand_axe', 'sling', 'spear', 'war_bow', 'halberd', 'musket', 'lance', 'carbine', 'howitzer_sight', 'rail_barrel', 'sovereign_blade'],
  armor: ['leather', 'buckler', 'padded_coat', 'mail', 'tower_shield', 'plate', 'brigandine', 'cuirass', 'composite', 'reactive_plate', 'aegis_plate', 'titan_bulwark'],
  misc: ['ration', 'binocular', 'whetstone', 'medkit', 'scope', 'compass', 'ammo_pouch', 'field_radio', 'trauma_kit', 'laser_rangefinder', 'war_banner', 'command_seal'],
};

function drawLoot(era: number, roll: number, pool: string[]): string {
  const max = Math.max(1, Math.floor(era));
  const min = max >= 4 ? 2 : 1;
  const eligible = pool.filter(id => ITEMS[id].quality >= min && ITEMS[id].quality <= max);
  const idx = Math.min(eligible.length - 1, Math.floor(Math.max(0, roll) * eligible.length));
  return eligible[idx]!;
}

export function lootForEra(era: number, roll: number): string {
  return drawLoot(era, roll, Object.values(TIER).flat());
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
export function lootForType(def: UnitTypeDef | undefined, roll: number): string {
  if (!def) return lootForEra(1, roll);
  const kind: GearKind = def.range > 1 ? 'weapon' : def.armor >= 5 ? 'armor' : 'misc';
  return drawLoot(def.era, roll, TIER[kind]);
}
/** 把"从什么身上掉的"折算成物品：`chest:N` 走箱子表，其余按兵种。 */
export function lootFrom(fromType: string, def: UnitTypeDef | undefined, roll: number): string {
  if (fromType.startsWith('chest:')) {
    const tier = Number(fromType.slice(6)) || 1;
    // 一档箱按二代池、二档按四代、三档按六代抽
    return lootForEra(Math.min(6, tier * 2), roll);
  }
  return lootForType(def, roll);
}
