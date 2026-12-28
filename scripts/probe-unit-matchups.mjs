/**
 * 兵种检验台。运行 node --experimental-strip-types scripts/probe-unit-matchups.mjs > matchups.json
 * 每格各起一个新场景，用实战规则走完可用的普攻。数字是这一轮的伤害，不能推出整局胜率。
 */
import { strict as assert } from 'node:assert';
import { createMatch } from '../src/core/setup.ts';
import { MODULES, energyReport, modulesOf } from '../src/core/armor.ts';
import { hasHold } from '../src/core/carry.ts';
import { ERAS, UNIT_TYPES, buildCostOf, buildPowerOf } from '../src/core/config.ts';
import { EXPANSIONS } from '../src/core/expansions.ts';
import {
  applyAction,
  attacksPerTurn,
  canAttack,
  canStrike,
  distBetweenUnits,
  effectiveRange,
  isArmed,
  movePower,
  reachableTiles,
  recruitPriceOf,
  strikeDistance,
  unitIncomeAt,
  unitInSightOf,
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
function arena(era, profile = 'mech', v2 = false) {
  const key = [era, profile, v2].join('/');
  if (!cache.has(key)) {
    const s = createMatch(configOf({ profile, size: 20, era, style: 'open', first: 'A', level: 'tactic', v2 }), 126601);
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

function clash(a, b, distance, terrain = 'plain', profile = 'mech') {
  const era = Math.max(a.era, b?.era ?? 1);
  let s = arena(era, profile);
  const u = withKit(s, a, 'A', 3, 'plain');
  const x = u.x + (a.footprint ?? 1) - 1 + distance;
  const v = b ? withKit(s, b, 'B', x, terrain) : s.cities[1];
  if (!b) {
    for (let i = 0; i < s.tiles.length; i++) {
      if (s.tiles[i].cityId === v.id) s.tiles[i] = { terrain: 'plain', cityId: null };
    }
    v.x = x;
    v.y = u.y;
    paintCity(s, v);
  } else if (distance === 0) {
    if (unitLayer(s, u) === unitLayer(s, v)) return;
    if (unitLayer(s, u) !== 'air' && unitLayer(s, v) !== 'air' && (a.domain === 'water') !== (b.domain === 'water'))
      return;
  }
  assert.equal(distBetweenUnits(s, u, v), distance);
  const info = {
    a: a.id,
    b: b?.id ?? '__city__',
    era,
    distance,
    terrain,
    costDistance: b ? strikeDistance(s, u, v) : distance,
    shots: 0,
    damage: 0,
    lost: 0,
    hp: v.hp,
  };
  if (b && !canStrike(s, u, v)) return info;
  const action = b ? { type: 'ATTACK', unitId: u.id, targetId: v.id } : { type: 'SIEGE', unitId: u.id, cityId: v.id };
  if (a.armorFrame) action.weapon = kits.get(a.id).kit.moduleId;
  const actor = () => s.units.find((t) => t.id === u.id);
  const hp = () => {
    const target = (b ? s.units : s.cities).find((t) => t.id === v.id);
    return !target || target.ruined ? 0 : Math.max(0, target.hp);
  };
  while (actor() && canAttack(actor()) && hp() > 0 && !s.winner) {
    const r = applyAction(s, action);
    if (!r.ok) {
      if (!info.shots) info.reason = r.reason;
      break;
    }
    s = r.state;
    info.shots++;
    assert(info.shots < 32);
    info.damage = v.hp - hp();
    info.lost = u.hp - (actor()?.hp ?? 0);
    if (info.shots === 1) {
      info.first = info.damage;
      info.counter = info.lost;
    }
  }
  return info;
}

// 再用战争迷雾验证「有射程」和「能选中」的差别。每一格都实际提交普攻。
function sonar(viewer, boat, gap, exposed) {
  const d = defs.find((d) => d.id === boat);
  const s = arena(d.era);
  s.fog = true;
  const u = place(s, viewer, 'A', 5);
  const v = place(s, boat, 'B', 5 + gap);
  v.acted = exposed;
  const visible = unitInSightOf(s, 'A', v);
  const inRange = canStrike(s, u, v);
  const r = applyAction(s, { type: 'ATTACK', unitId: u.id, targetId: v.id });
  if (r.ok) assert(visible && inRange);
  return {
    viewer,
    boat,
    gap,
    exposed,
    visible,
    inRange,
    fired: r.ok,
    hit: r.ok ? v.hp - (r.state.units.find((t) => t.id === v.id)?.hp ?? 0) : 0,
  };
}
const sight = [];
for (const boat of ['nv_submarine', 'nv_fleet_sub', 'nv_attack_sub', 'nv_ssk']) {
  for (const viewer of ['ironclad', 'nv_minesweeper', 'mod_destroyer', 'nv_light_cruiser', 'af_biplane']) {
    for (const gap of [0, 1, 2, 3])
      for (const exposed of [false, true]) {
        sight.push(sonar(viewer, boat, gap, exposed));
      }
  }
}

// 用落地结算补三个单靶看不见的价值。散开与密集均为五人，不换目标类型和主目标距离。
function blast(type, victim, spacing) {
  const s = arena(6);
  const a = place(s, type, 'A', 3);
  const cells = [
    [0, 0],
    [spacing, 0],
    [-spacing, 0],
    [0, spacing],
    [0, -spacing],
  ];
  const targets = cells.map(([x, y]) => place(s, victim, 'B', 11 + x, 9 + y));
  const result = applyAction(s, { type: 'ATTACK', unitId: a.id, targetId: targets[0].id });
  assert(result.ok, result.reason);
  const loss = (u) => u.hp - (result.state.units.find((t) => t.id === u.id)?.hp ?? 0);
  const losses = targets.map(loss);
  return {
    type,
    victim,
    spacing,
    hits: losses.filter((d) => d > 0).length,
    primary: losses[0],
    total: losses.reduce((a, b) => a + b, 0),
    lost: loss(a),
  };
}
const formations = [];
for (const type of ['cnt_mlrs', 'cnt_sph', 'ct_howitzer'])
  for (const victim of ['ct_infantry', 'ct_tank']) {
    for (const step of [1, 2, 3, 4]) formations.push(blast(type, victim, step));
  }
const stealth = [];
for (const type of ['musketeer', 'gp_sharpshooter'])
  for (const terrain of ['plain', 'hill', 'forest']) {
    const s = arena(3);
    s.fog = true;
    const u = place(s, type, 'A', 4, 9, terrain);
    const v = place(s, 'musketeer', 'B', 7);
    const before = unitInSightOf(s, 'B', u);
    const r = applyAction(s, { type: 'ATTACK', unitId: u.id, targetId: v.id });
    assert(r.ok, r.reason);
    const left = r.state.units.find((t) => t.id === u.id);
    stealth.push({
      type,
      terrain,
      before,
      after: !!left && unitInSightOf(r.state, 'B', left),
      damage: v.hp - (r.state.units.find((t) => t.id === v.id)?.hp ?? 0),
      lost: u.hp - (left?.hp ?? 0),
    });
  }

function approach(type, victim, gap, terrain) {
  const s = arena(2);
  if (terrain !== 'plain') {
    for (let y = 0; y < s.h; y++) s.tiles[y * s.w + 4] = { terrain, cityId: null };
  }
  const u = place(s, type, 'A', 3);
  const v = place(s, victim, 'B', 3 + gap);
  const row = { type, victim, gap, terrain, moved: false, fired: false, hit: 0, lost: 0 };
  // 优先原地，之后按从起点算的曼哈顿距离试走。地形和占位由真实可达集与 MOVE 决定。
  const moves = [...reachableTiles(s, u).keys()].map((i) => ({ x: i % s.w, y: Math.floor(i / s.w) }));
  const distance = (p) => Math.abs(p.x - u.x) + Math.abs(p.y - u.y);
  moves.sort((a, b) => distance(a) - distance(b));
  for (const p of [null, ...moves]) {
    const next = p ? applyAction(s, { type: 'MOVE', unitId: u.id, ...p }) : { ok: true, state: s };
    if (!next.ok) continue;
    const r = applyAction(next.state, { type: 'ATTACK', unitId: u.id, targetId: v.id });
    if (!r.ok) continue;
    return {
      ...row,
      moved: !!p,
      fired: true,
      hit: v.hp - (r.state.units.find((t) => t.id === v.id)?.hp ?? 0),
      lost: u.hp - (r.state.units.find((t) => t.id === u.id)?.hp ?? 0),
    };
  }
  return row;
}
const flank = [];
for (const type of ['spearman', 'med_pikeman', 'knight', 'med_horsearcher', 'longbow', 'med_trebuchet']) {
  for (const victim of ['knight', 'longbow', 'med_trebuchet'])
    for (const terrain of ['plain', 'forest']) {
      for (let gap = 1; gap <= 9; gap++) flank.push(approach(type, victim, gap, terrain));
    }
}

const units = defs.map(inspect);
const pool = defs.filter((d) => d.category === 'combat' && !d.legacy && !d.summonedOnly);
const samples = [];
const focus = new Set([
  'militia',
  'ge',
  'archer',
  'scout',
  'anc_ram',
  'anc_chariot',
  'spearman',
  'med_pikeman',
  'knight',
  'longbow',
  'crossbow',
  'med_trebuchet',
  'med_horsearcher',
  'musketeer',
  'mortar',
  'halberdier',
  'hussar',
  'gp_siegecannon',
  'gp_cuirassier',
  'armoredcar',
  'rifleman',
  'hmg',
  'ind_howitzer',
  'gunboat',
  'nv_submarine',
  'af_biplane',
  'artillery',
  'tank',
  'mod_heavytank',
  'mod_atgun',
  'mod_flak',
  'commando',
  'af_fighter',
  'nv_fleet_sub',
  'nv_battleship',
  'af_naval_plane',
  'mod_destroyer',
  'ct_infantry',
  'ct_tank',
  'ct_howitzer',
  'cnt_sam',
  'cnt_uav',
  'cnt_destroyer',
  'af_jet',
  'af_heli',
  'nv_attack_sub',
  'nv_aegis',
]);
for (const a of pool) {
  const ranges = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const targets = pool.filter((b) => {
    const left = profiles[packs[a.id]],
      right = profiles[packs[b.id]];
    if (left || right) {
      // 专用包分别开局，与同包同代或同代基础兵互测。互斥扩展不放进同一张棋盘。
      if (a.era !== b.era) return false;
      if (left && right) return left === right;
      const normal = left ? b : a;
      return (
        !packs[normal.id] ||
        packs[normal.id] === 'pack-contemporary' ||
        ((left ?? right) === 'space' && normal.armorFrame)
      );
    }
    return (
      a.era === b.era ||
      (Math.abs(a.era - b.era) === 1 && (focus.has(a.id) || a.armorFrame) && (focus.has(b.id) || b.armorFrame))
    );
  });
  for (const b of [...targets, null]) {
    const profile = profiles[packs[a.id]] ?? profiles[packs[b?.id]] ?? 'mech';
    const rough = b?.domain !== 'water' && b?.layer !== 'air' && focus.has(b?.id) && focus.has(a.id) && a.era === b.era;
    for (const ground of rough ? ['plain', 'forest', 'hill'] : ['plain']) {
      for (const gap of ranges) {
        if (gap === 0 && !b) continue;
        const row = clash(a, b, gap, ground, profile);
        if (row) samples.push(row);
      }
    }
  }
}
assert.equal(new Set(samples.map((r) => r.a)).size, pool.length);
for (const { kit } of kits.values()) {
  assert(
    samples.some((r) => r.a === kit.frame && r.b !== '__city__' && r.distance >= 2 && r.damage > 0),
    '实装后应有远程射击记录 ' + kit.frame,
  );
}
process.stdout.write(
  JSON.stringify({
    eras: ERAS.map((e) => e.name),
    units,
    kits: [...kits.values()].map((v) => v.kit),
    samples,
    sight,
    formations,
    stealth,
    flank,
  }) + '\n',
);
