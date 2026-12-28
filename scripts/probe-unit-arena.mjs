// 多轮试阵、装配、特殊用途与首轮攻击共用同一套造兵和计价方式。
import { strict as assert } from 'node:assert';
import { createMatch } from '../src/core/setup.ts';
import { MODULES, energyReport, modulesOf } from '../src/core/armor.ts';
import { hasHold } from '../src/core/carry.ts';
import { UNIT_TYPES, buildCostOf, buildPowerOf } from '../src/core/config.ts';
import { EXPANSIONS } from '../src/core/expansions.ts';
import {
  applyAction,
  attacksPerTurn,
  effectiveRange,
  isArmed,
  movePower,
  recruitPriceOf,
  unitIncomeAt,
  unitLayer,
} from '../src/core/rules.ts';
import { configOf } from './probe-unit-tactics.mjs';

const packs = Object.fromEntries(EXPANSIONS.flatMap((e) => (e.units ?? []).map((d) => [d.id, e.id])));
const defs = [...Object.values(UNIT_TYPES), ...EXPANSIONS.flatMap((e) => e.units ?? [])];
assert.equal(new Set(defs.map((d) => d.id)).size, defs.length);
const profiles = {
  'space-age': 'space',
  cultivation: 'dao',
  'dark-turmoil': 'dao',
  fantasy: 'fantasy',
  'city-works': 'works',
  containment: 'contain',
};
const cache = new Map();
function arena(era, profile = 'mech', v2 = false, extra = []) {
  const key = [era, profile, v2, ...extra].join('/');
  if (!cache.has(key)) {
    const config = configOf({ profile, size: 20, era, style: 'open', first: 'A', level: 'tactic', v2 });
    if (extra.length) config.expansionIds = [...new Set([...config.expansionIds, ...extra])];
    const s = createMatch(config, 126601);
    assert.equal(s.cities[0].era, era);
    s.fog = false;
    s.units = [];
    // 留两城维持存活判定。默认交火线在第十行，离基地足够远。
    s.tiles = s.tiles.map(() => ({ terrain: 'plain', cityId: null }));
    s.cities = ['A', 'B'].map((owner, i) => ({
      ...s.cities.find((c) => c.owner === owner),
      x: 1 + i * 16,
      y: 1,
    }));
    for (const c of s.cities) paintCity(s, c);
    cache.set(key, s);
  }
  const s = cache.get(key);
  return { ...s, tiles: s.tiles.slice(), units: [], cities: s.cities.map((c) => ({ ...c })) };
}

function paintCity(s, c) {
  for (let dx = 0; dx < c.size; dx++)
    for (let dy = 0; dy < c.size; dy++) {
      s.tiles[(c.y + dy) * s.w + c.x + dx] = { terrain: 'city', cityId: c.id };
    }
}
function place(s, type, owner, x, y = 9, terrain = 'plain') {
  const d = s.unitTypes[type];
  assert(d, type);
  const u = { id: owner + s.units.length, type, owner, x, y, hp: d.maxHp, kills: 0, moved: false, acted: false };
  s.units.push(u);
  if (unitLayer(s, u) !== 'air') {
    for (let i = 0; i < (d.footprint ?? 1); i++)
      for (let j = 0; j < (d.footprint ?? 1); j++) {
        s.tiles[(y + j) * s.w + x + i] = { terrain: d.domain === 'water' ? 'water' : terrain, cityId: null };
      }
  }
  return u;
}

function economy(d, profile, v2) {
  return Object.keys(d.incomeByTerrain ?? {}).map((terrain) => {
    const s = arena(d.era, profile, v2);
    const u = place(s, d.id, 'A', 6, 9, terrain);
    s.tiles[u.y * s.w + u.x] = { terrain, cityId: null };
    const dry = unitIncomeAt(s, u, u.x, u.y);
    s.tiles[u.y * s.w + u.x + 1] = { terrain: 'water', cityId: null };
    return { terrain, dry, wet: unitIncomeAt(s, u, u.x, u.y) };
  });
}
function inspect(d) {
  const pack = packs[d.id] ?? 'core';
  const base = { id: d.id, name: d.name, pack, category: d.category, era: d.era };
  if (d.id === '__city__') return base;
  const profile = profiles[pack] ?? 'mech';
  const s = arena(profile === 'dao' && d.summonedOnly ? Math.min(d.era, 5) : d.era, profile);
  const u = place(s, d.id, 'A', 5);
  const type = s.unitTypes[d.id];
  const q = recruitPriceOf(
    s,
    'A',
    type,
    type.category === 'building' ? undefined : { kind: 'city', city: s.cities[0] },
  );
  const price = type.summonedOnly || type.legacy || type.campOnly ? null : q.gold;
  return {
    ...base,
    price,
    unlock: q.unlockFee,
    baseCost: type.cost,
    hp: u.hp,
    atk: type.atk,
    armor: type.armor,
    range: effectiveRange(s, u),
    move: movePower(s, u),
    layer: unitLayer(s, u),
    vision: type.vision,
    armed: isArmed(s, u),
    hold: hasHold(type),
    attacks: attacksPerTurn(s, u),
    abilities: type.abilities ?? [],
    ...(type.category === 'building' ? { build: buildCostOf(type) } : {}),
    ...(type.category === 'builder' ? { power: buildPowerOf(type), builds: type.builds ?? [] } : {}),
    ...(type.incomeByTerrain ? { classic: economy(type, profile, false), river: economy(type, profile, true) } : {}),
  };
}

// 同一台工程机组独立铺设两座建筑。费用逐项列出，避免把预置设施或裸机算作成品。
// 实测一次付费装配。建设工期按投入/施工能力折算，装配行动与建设、移动分开计。
function loadout(d, moduleId) {
  const frame = d.id;
  const high = d.era === 8;
  const power = high ? 'armor_fusion' : 'armor_coal';
  const dock = high ? 'armor_yard' : 'armor_dock';
  const worker = 'armor_engineer';
  const s = arena(d.era);
  s.players = { ...s.players, A: { ...s.players.A, gold: 10000 } };
  const u = place(s, frame, 'A', 4);
  place(s, dock, 'A', 3);
  place(s, power, 'A', 2, 6);
  const r = applyAction(s, { type: 'MOUNT', unitId: u.id, moduleId });
  assert(r.ok, frame + ' ' + moduleId + ' ' + r.reason);
  const mounted = r.state.units.find((t) => t.id === u.id);
  const module = MODULES[moduleId];
  const weapon = s.players.A.gold - r.state.players.A.gold;
  assert.equal(weapon, module.cost);
  assert(mounted.acted && mounted.moved && modulesOf(mounted).includes(moduleId));
  const price = (id) =>
    recruitPriceOf(
      s,
      'A',
      s.unitTypes[id],
      s.unitTypes[id].category === 'building' ? undefined : { kind: 'city', city: s.cities[0] },
    ).gold;
  const time = (id) => Math.ceil(buildCostOf(s.unitTypes[id]) / buildPowerOf(s.unitTypes[worker]));
  const energy = energyReport(r.state, 'A');
  assert(energy.headroom >= 0);
  const add = price(frame) + weapon;
  const kit = {
    frame,
    moduleId,
    name: module.name,
    power,
    dock,
    worker,
    workerPrice: price(worker),
    framePrice: price(frame),
    weapon,
    powerPrice: price(power),
    dockPrice: price(dock),
    buildPower: time(power),
    buildDock: time(dock),
    install: 1,
    energy,
    add,
    total: add + price(power) + price(dock) + price(worker),
  };
  return { kit, mounted };
}
const kits = new Map(
  defs
    .filter((d) => d.armorFrame)
    .map((d) => {
      const module = {
        armor_hawk: 'autocannon',
        armor_anvil: 'antitank',
        armor_forge: 'antitank',
        armor_tower: 'railgun',
        armor_swarm: 'micromissile',
        armor_hunter: 'laserarray',
      }[d.id];
      return [d.id, loadout(d, module)];
    }),
);
function withKit(s, d, side, x, terrain) {
  const u = place(s, d.id, side, x, 9, terrain);
  if (!d.armorFrame) return u;
  const { kit, mounted } = kits.get(d.id);
  u.items = structuredClone(mounted.items);
  u.custom = structuredClone(mounted.custom);
  assert(modulesOf(u).includes(kit.moduleId));
  place(s, kit.power, side, side === 'A' ? 1 : 16, 16);
  return u;
}

export { defs, packs, profiles, arena, paintCity, place, inspect, loadout, kits, withKit };
