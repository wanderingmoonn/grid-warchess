/**
 * 旧房间「装甲时代 / 聚变时代」统一回收与全额金币返还。
 *
 * 当「装甲时代（armor-era7）」与「聚变时代（armor-era8）」被设为隐藏后，
 * 已经在进行中的旧联机房间可能还保留着这两个扩展以及已造出的装甲素体、
 * 经济/工程单位、装甲建筑（含在建建筑）、已装配的模块插槽以及升至 7/8 时代的城市。
 *
 * 本模块提供幂等的纯函数 `refundArmorInRoomState`：
 *   1. 全额返还所有装甲/聚变单位与建筑造价（含货舱内的装甲单位；免费召唤的无人机不重复退金）；
 *   2. 全额返还所有已装配模块插槽造价（读取 `Unit.items` 装甲槽与旧 `custom.armor.modules`）；
 *   3. 清除装甲扩展 ID，并将超出新上限的城市时代回退并全额返还 7/8 时代升级费用；
 *   4. 清理装甲留痕（地雷/烟幕/轨道引导）、掉落模块、指挥官排期、迷雾记忆与兵种表；
 *   5. 写入清晰战报，且重复执行完全幂等（第二次运行返回 `changed: false`）。
 */

import { eraDef, ERAS } from './config.ts';
import { eraCeilingFor, expansionById } from './expansions.ts';
import { itemTableFor } from './items.ts';
import {
  isArmorSlot,
  LANCE_KIND,
  MINE_KIND,
  MODULES,
  modulesOf,
  SMOKE_KIND,
} from './armor.ts';
import type { GameState, PlayerId, Unit, UnitTypeDef } from './types.ts';

export const HIDDEN_ARMOR_EXPANSION_IDS = ['armor-era7', 'armor-era8'] as const;
const HIDDEN_ARMOR_EXP_SET = new Set<string>(HIDDEN_ARMOR_EXPANSION_IDS);

let armorDefsCache: ReadonlyMap<string, UnitTypeDef> | null = null;
function armorDefs(): ReadonlyMap<string, UnitTypeDef> {
  if (!armorDefsCache) {
    const list: UnitTypeDef[] = [
      ...(expansionById('armor-era7')?.units ?? []),
      ...(expansionById('armor-era8')?.units ?? []),
    ];
    armorDefsCache = new Map(list.map((def) => [def.id, def]));
  }
  return armorDefsCache;
}

let armorMarkKindsCache: ReadonlySet<string> | null = null;
function armorMarkKinds(): ReadonlySet<string> {
  if (!armorMarkKindsCache) {
    armorMarkKindsCache = new Set<string>([MINE_KIND, SMOKE_KIND, LANCE_KIND]);
  }
  return armorMarkKindsCache;
}

export interface PlayerArmorRefund {
  gold: number;
  unitGold: number;
  buildingGold: number;
  moduleGold: number;
  eraGold: number;
  units: number;
  buildings: number;
  modules: number;
  eraDowngrades: number;
}

export interface ArmorRefundResult {
  changed: boolean;
  state: GameState;
  byPlayer: Partial<Record<PlayerId, PlayerArmorRefund>>;
}

export function isArmorUnitType(
  typeId: string,
  unitTypes?: Record<string, UnitTypeDef>,
): boolean {
  if (armorDefs().has(typeId)) return true;
  const def = unitTypes?.[typeId];
  if (!def) return false;
  return def.armorFrame === true || typeof def.armorPower === 'number';
}

function emptyRefund(): PlayerArmorRefund {
  return {
    gold: 0,
    unitGold: 0,
    buildingGold: 0,
    moduleGold: 0,
    eraGold: 0,
    units: 0,
    buildings: 0,
    modules: 0,
    eraDowngrades: 0,
  };
}

function hasArmorState(s: GameState): boolean {
  const exps = s.config?.expansionIds ?? [];
  if (exps.some((id) => HIDDEN_ARMOR_EXP_SET.has(id))) return true;
  const unitHasArmor = (u: Unit): boolean => {
    if (isArmorUnitType(u.type, s.unitTypes)) return true;
    if (modulesOf(u).length > 0) return true;
    if (u.custom && 'armor' in u.custom) return true;
    if (Array.isArray(u.items) && u.items.some((it) => isArmorSlot(it.slot))) return true;
    if (Array.isArray(u.cargo) && u.cargo.some((c) => unitHasArmor(c))) return true;
    return false;
  };
  if (Array.isArray(s.units) && s.units.some(unitHasArmor)) return true;
  if (Array.isArray(s.marks) && s.marks.some((m) => armorMarkKinds().has(m.kind))) return true;
  if (Array.isArray(s.drops) && s.drops.some((d) => d.fromType.startsWith('item:') && Boolean(MODULES[d.fromType.slice(5)]))) return true;
  const maxEra = eraCeilingFor(exps.filter((id) => !HIDDEN_ARMOR_EXP_SET.has(id)));
  if (Array.isArray(s.cities) && s.cities.some((c) => c.era > maxEra && c.era >= 7)) return true;
  return false;
}

/**
 * 回收旧房间里的全部装甲/聚变内容并将全部金币返还给各自归属玩家。
 * 幂等：若局面不含任何装甲/聚变扩展、单位、建筑、插槽或高时代城市，直接返回 `changed: false`。
 */
export function refundArmorInRoomState(state: GameState): ArmorRefundResult {
  if (!hasArmorState(state)) {
    return { changed: false, state, byPlayer: {} };
  }

  // 不直接 structuredClone 整份 state：已还原的 itemTable / skills 里含函数，
  // structuredClone 会抛 DataCloneError。只对本函数会修改的纯数据字段做浅/深拷贝，
  // itemTable 末尾按新扩展表重建。
  const next: GameState = {
    ...state,
    config: {
      ...state.config,
      expansionIds: [...(state.config?.expansionIds ?? [])],
      ...(Array.isArray(state.config?.enabledUnits) ? { enabledUnits: [...state.config.enabledUnits] } : {}),
      ...(Array.isArray(state.config?.disabledUnits) ? { disabledUnits: [...state.config.disabledUnits] } : {}),
    },
    players: Object.fromEntries(
      Object.entries(state.players ?? {}).map(([k, v]) => [k, v ? { ...v } : v]),
    ) as GameState['players'],
    units: structuredClone(state.units ?? []),
    cities: structuredClone(state.cities ?? []),
    ...(Array.isArray(state.marks) ? { marks: structuredClone(state.marks) } : {}),
    ...(Array.isArray(state.drops) ? { drops: structuredClone(state.drops) } : {}),
    ...(state.unitTypes ? { unitTypes: { ...state.unitTypes } } : {}),
    ...(state.orders ? { orders: structuredClone(state.orders) } : {}),
    ...(state.memory ? { memory: structuredClone(state.memory) } : {}),
    log: [...(state.log ?? [])],
  };
  const byPlayer: Partial<Record<PlayerId, PlayerArmorRefund>> = {};
  const removedUnitIds = new Set<string>();

  const ensureBucket = (owner: PlayerId | null | undefined): PlayerArmorRefund | null => {
    if (!owner || !next.players?.[owner]) return null;
    return (byPlayer[owner] ??= emptyRefund());
  };

  const defs = armorDefs();
  const defOf = (typeId: string): UnitTypeDef | undefined =>
    next.unitTypes?.[typeId] ?? defs.get(typeId);

  const refundModulesOnUnit = (u: Unit, strip: boolean): void => {
    const modIds = modulesOf(u);
    if (modIds.length > 0) {
      const bucket = ensureBucket(u.owner);
      for (const modId of modIds) {
        const cost = MODULES[modId]?.cost ?? 0;
        if (bucket) {
          bucket.moduleGold += cost;
          bucket.gold += cost;
          bucket.modules += 1;
        }
      }
    }
    if (strip) {
      if (Array.isArray(u.items)) {
        const kept = u.items.filter((it) => !isArmorSlot(it.slot));
        if (kept.length > 0) u.items = kept;
        else delete u.items;
      }
      if (u.custom && 'armor' in u.custom) {
        const nextCustom = { ...u.custom };
        delete nextCustom.armor;
        delete nextCustom.overloadTick;
        if (Object.keys(nextCustom).length > 0) u.custom = nextCustom;
        else delete u.custom;
      }
    }
  };

  const refundArmorUnit = (u: Unit): void => {
    removedUnitIds.add(u.id);
    const def = defOf(u.type);
    const bucket = ensureBucket(u.owner);
    if (bucket && !u.summoned) {
      const cost = def?.cost ?? 0;
      bucket.gold += cost;
      if (def?.category === 'building') {
        bucket.buildingGold += cost;
        bucket.buildings += 1;
      } else {
        bucket.unitGold += cost;
        bucket.units += 1;
      }
    }
    refundModulesOnUnit(u, false);
    if (Array.isArray(u.cargo) && u.cargo.length > 0) {
      for (const c of u.cargo) {
        if (isArmorUnitType(c.type, next.unitTypes)) refundArmorUnit(c);
        else refundModulesOnUnit(c, true);
      }
    }
  };

  // 1. 回收并返还棋盘上与货舱中的装甲单位、装甲建筑及所有模块插槽
  const keptUnits: Unit[] = [];
  for (const u of next.units ?? []) {
    if (isArmorUnitType(u.type, next.unitTypes)) {
      refundArmorUnit(u);
      continue;
    }
    refundModulesOnUnit(u, true);
    if (Array.isArray(u.cargo) && u.cargo.length > 0) {
      const keptCargo: Unit[] = [];
      for (const c of u.cargo) {
        if (isArmorUnitType(c.type, next.unitTypes)) {
          refundArmorUnit(c);
        } else {
          refundModulesOnUnit(c, true);
          keptCargo.push(c);
        }
      }
      u.cargo = keptCargo.length > 0 ? keptCargo : undefined;
      if (u.cargo === undefined) delete u.cargo;
    }
    keptUnits.push(u);
  }
  next.units = keptUnits;

  // 2. 移除隐藏的装甲/聚变扩展并重算时代上限
  const origStartEra = next.config?.startEra ?? 1;
  const nextExps = (next.config?.expansionIds ?? []).filter((id) => !HIDDEN_ARMOR_EXP_SET.has(id));
  next.config = {
    ...next.config,
    expansionIds: nextExps,
  };
  const maxEra = eraCeilingFor(nextExps);
  if (next.config.startEra > maxEra) next.config.startEra = maxEra;

  // 3. 回退超限的 7/8 时代城市并全额返还时代升级费用
  for (const city of next.cities ?? []) {
    if (city.era <= maxEra || city.era < 7) continue;
    const paidFrom = Math.max(maxEra, Math.min(origStartEra, city.era));
    let eraRefund = 0;
    for (let lvl = paidFrom + 1; lvl <= city.era; lvl += 1) {
      eraRefund += ERAS[lvl - 1]?.upgradeCost ?? 0;
    }
    const bucket = ensureBucket(city.owner);
    if (bucket) {
      bucket.eraDowngrades += 1;
      if (eraRefund > 0) {
        bucket.eraGold += eraRefund;
        bucket.gold += eraRefund;
      }
    }
    const targetEra = eraDef(maxEra);
    city.era = maxEra;
    city.armor = targetEra.cityArmor;
    if (city.maxHp > targetEra.cityMaxHp) {
      city.maxHp = targetEra.cityMaxHp;
      if (!city.ruined) city.hp = Math.min(city.hp, city.maxHp);
    }
  }

  // 4. 清理装甲留痕、掉落模块、兵种表、指挥官队列、迷雾记忆与物品定义表
  if (Array.isArray(next.marks)) {
    next.marks = next.marks.filter((m) => !armorMarkKinds().has(m.kind));
  }
  if (Array.isArray(next.drops)) {
    next.drops = next.drops.filter(
      (d) => !(d.fromType.startsWith('item:') && Boolean(MODULES[d.fromType.slice(5)])),
    );
  }
  if (next.unitTypes) {
    for (const id of Object.keys(next.unitTypes)) {
      if (isArmorUnitType(id, next.unitTypes)) delete next.unitTypes[id];
    }
  }
  if (Array.isArray(next.config.enabledUnits)) {
    next.config.enabledUnits = next.config.enabledUnits.filter((id) => !defs.has(id));
  }
  if (Array.isArray(next.config.disabledUnits)) {
    next.config.disabledUnits = next.config.disabledUnits.filter((id) => !defs.has(id));
  }
  if (next.orders) {
    for (const seat of Object.keys(next.orders) as PlayerId[]) {
      const q = next.orders[seat];
      if (!Array.isArray(q)) continue;
      next.orders[seat] = q.map((id) => (defs.has(id) ? '' : id));
    }
  }
  if (next.memory) {
    for (const mem of Object.values(next.memory)) {
      if (!mem) continue;
      if (Array.isArray(mem.known)) {
        mem.known = mem.known.filter(
          (u) => !removedUnitIds.has(u.id) && !defs.has(u.type),
        );
      }
      if (Array.isArray(mem.cities)) {
        for (const c of mem.cities) {
          if (c.era > maxEra && c.era >= 7) {
            c.era = maxEra;
          }
        }
      }
    }
  }
  next.itemTable = itemTableFor(nextExps);

  // 5. 发放金币并写入清晰战报
  for (const [seat, r] of Object.entries(byPlayer) as Array<[PlayerId, PlayerArmorRefund]>) {
    if (!r || r.gold <= 0) continue;
    const player = next.players[seat];
    if (!player) continue;
    player.gold += r.gold;
    const parts: string[] = [];
    if (r.units > 0) parts.push(`单位 ${r.units} 个`);
    if (r.buildings > 0) parts.push(`建筑 ${r.buildings} 座`);
    if (r.modules > 0) parts.push(`模块插槽 ${r.modules} 件`);
    if (r.eraGold > 0) parts.push(`高时代升级费用`);
    const detail = parts.length > 0 ? `（回收${parts.join('、')}）` : '';
    next.log = [
      ...(next.log ?? []),
      {
        turn: next.turn,
        player: seat,
        text: `装甲与聚变扩展已隐藏${detail}，全额返还 ${r.gold} 金`,
      },
    ];
  }

  return { changed: true, state: next, byPlayer };
}
