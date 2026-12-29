/**
 * 逐格付费换装，再用换装后的真实装备测试断电、连射、冷却、移动射击和多目标。
 * node --experimental-strip-types scripts/probe-unit-equipment.mjs
 */
import '../src/core/setup.ts';
import { strict as assert } from 'node:assert';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import {
  MODULES,
  moduleSpecText,
  energyReport,
  offlineModules,
  modulesOf,
  extraHpOf,
  armorUnitActions,
  armorRangeBonus,
  weaponsOf,
  resolveArmorWeapon,
} from '../src/core/armor.ts';
import {
  applyAction,
  canAttack,
  effectiveRange,
  movePower,
  visionOf,
  unitLayer,
  strikeDistance,
  distBetweenUnits,
} from '../src/core/rules.ts';
import { arena, defs, paintCity, place, kits } from './probe-unit-arena.mjs';
import { byId, readyTroop, playField } from './probe-unit-duels.mjs';

export const designs = {
  armor_hawk: [
    ['边路侦察', 'autocannon radarpack lightframe'],
    ['制空游击', 'laserarray wingpack flak'],
  ],
  armor_anvil: [
    ['据点突破', 'flamer dozer composite'],
    ['反装甲', 'antitank gyro tracks'],
  ],
  armor_forge: [
    ['伴随整备', 'coax servicerig radar'],
    ['区域压制', 'empcannon jammer dronebay'],
  ],
  armor_tower: [
    ['远程炮台', 'railgun targeting composite'],
    ['交叉火力', 'plasmacannon laserarray phasearmor'],
  ],
  armor_swarm: [
    ['蜂群支援', 'micromissile heavybay swarmprotocol'],
    ['拦截护航', 'ciws pod_missile aegisdome'],
  ],
  armor_hunter: [
    ['高速追击', 'laserarray vector targeting'],
    ['突入近战', 'plasmaedge gravityhammer sprint'],
  ],
};

const frames = defs.filter((d) => d.armorFrame);
const end = (s) => {
  const r = applyAction(s, { type: 'END_TURN' });
  assert(r.ok, r.reason);
  return r.state;
};

export function assemble(d, ids, cheap = false) {
  const base = kits.get(d.id).kit;
  const { power, dock, powerPrice, dockPrice, buildDock, buildPower } = cheap ? kits.get('armor_hawk').kit : base;
  let s = arena(d.era);
  s.players = { ...s.players, A: { ...s.players.A, gold: 10000 } };
  const u = place(s, d.id, 'A', 6);
  place(s, dock, 'A', 5);
  place(s, power, 'A', 3, 6);
  place(s, 'militia', 'B', 18, 17);
  const get = () => s.units.find((t) => t.id === u.id);
  const options = [];
  for (const id of ids) {
    const option = armorUnitActions(s, get()).find((k) => k.id === 'mount:' + id);
    const r = applyAction(s, { type: 'MOUNT', unitId: u.id, moduleId: id });
    assert.equal(!option?.disabled, r.ok, id);
    if (!r.ok) return { reason: r.reason };
    assert.equal(s.players.A.gold - r.state.players.A.gold, MODULES[id].cost);
    s = r.state;
    assert(get().acted && get().moved && modulesOf(get()).includes(id));
    options.push({ id, gold: MODULES[id].cost, turn: s.turn });
  }
  // 同一机体可在本回合继续装配，行动与移动已经消耗。多件齐装也只等一轮。
  if (ids.length) s = end(end(s));
  const energy = energyReport(s, 'A');
  const add = base.framePrice + ids.reduce((sum, id) => sum + MODULES[id].cost, 0);
  const mounted = get();
  const without = { ...s, units: s.units.filter((t) => t.type !== power) };
  const kit = {
    frame: d.id,
    ids,
    options,
    framePrice: base.framePrice,
    power,
    dock,
    workerPrice: base.workerPrice,
    dockPrice,
    powerPrice,
    buildDock,
    buildPower,
    add,
    total: add + base.workerPrice + dockPrice + powerPrice,
    install: Number(ids.length > 0),
    energy,
    range: effectiveRange(s, mounted),
    move: movePower(s, mounted),
    vision: visionOf(s, mounted),
    layer: unitLayer(s, mounted),
    shield: extraHpOf(mounted),
    offline: [...offlineModules(without, mounted)],
  };
  return { kit, mounted };
}

function volley(d, gear, targetId, { moved = false, cluster = false, off = false } = {}) {
  let s = arena(d.era);
  s.turn = 15;
  s.round = 8;
  s.seatTurn = { A: 8, B: 7 };
  const u = readyTroop(s, d, 'A', 3, 9, gear);
  if (!off) place(s, gear.kit.power, 'A', 1, 16);
  const city = targetId === '__city__';
  const ws = weaponsOf(u);
  const air = byId[targetId]?.layer === 'air' || byId[targetId]?.flight;
  const longest = ws
    .filter((w) => w.w.targets !== 'air' || air)
    .reduce((n, t) => Math.max(n, t.w.range + armorRangeBonus(u)), 1);
  const gap = Math.min(6, Math.max(0, longest - (air && unitLayer(s, u) !== 'air' ? 1 : 0)));
  const x = u.x + (d.footprint ?? 1) - 1 + gap;
  let v;
  if (city) {
    place(s, 'militia', 'B', 18, 17);
    v = s.cities[1];
    s.tiles = s.tiles.map((t) => (t.cityId === v.id ? { terrain: 'plain', cityId: null } : t));
    v.x = x;
    v.y = u.y;
    paintCity(s, v);
  } else v = place(s, targetId, 'B', x);
  if (cluster) {
    place(s, targetId, 'B', x, 8);
    place(s, targetId, 'B', x, 10);
  }
  const victims = s.units.filter((t) => t.owner === 'B');
  const hp = (id) =>
    Math.max(
      0,
      city
        ? v?.ruined
          ? 0
          : (s.cities.find((t) => t.id === id && !t.ruined)?.hp ?? 0)
        : (s.units.find((t) => t.id === id)?.hp ?? 0),
    );
  const initial = hp(v.id);
  const get = () => s.units.find((t) => t.id === u.id);
  const hits = [],
    damage = [],
    secondary = [],
    reasons = [];
  if (moved) {
    u.x -= 1;
    const move = applyAction(s, { type: 'MOVE', unitId: u.id, x: u.x + 1, y: u.y });
    assert(move.ok, move.reason);
    s = move.state;
  }
  for (let turn = 0; turn < 3; turn++) {
    if (!get() || !hp(v.id)) break;
    const before = hp(v.id);
    const splash = () => victims.filter((t) => t.id !== v.id).reduce((n, t) => n + hp(t.id), 0);
    const start = splash();
    const fired = [];
    for (let i = 0; get() && canAttack(get()) && hp(v.id); i++) {
      assert(i < 30);
      const actor = get(),
        target = city ? s.cities[1] : s.units.find((t) => t.id === v.id);
      const dist = city ? distBetweenUnits(s, actor, target) : strikeDistance(s, actor, target);
      const offline = offlineModules(s, actor);
      const choices = weaponsOf(actor).filter(
        (t) =>
          !offline.has(t.id) &&
          (t.w.targets !== 'air' || (!city && unitLayer(s, target) === 'air')) &&
          t.w.range + armorRangeBonus(actor) >= dist &&
          resolveArmorWeapon(s, actor, t.id, s.turn).kind === 'weapon',
      );
      if (!choices.length && ws.length) break;
      const weapon = choices[0]?.id;
      const a = city
        ? { type: 'SIEGE', unitId: actor.id, cityId: v.id, weapon }
        : { type: 'ATTACK', unitId: actor.id, targetId: v.id, weapon };
      const r = applyAction(s, a);
      if (!r.ok) {
        reasons.push(r.reason);
        break;
      }
      fired.push(weapon ?? '撞击');
      s = r.state;
    }
    hits.push(fired);
    damage.push(before - hp(v.id));
    secondary.push(start - splash());
    if (s.winner || !hp(v.id) || !get() || turn === 2) break;
    s = end(end(s));
  }
  return {
    targetId,
    gap,
    hp: initial,
    hits,
    damage,
    secondary,
    remaining: hp(v.id),
    lost: d.maxHp - (get()?.hp ?? 0),
    ...(reasons.length ? { reasons } : {}),
  };
}

function inspectGear(d, ids, label) {
  const gear = assemble(d, ids);
  if (gear.reason) return { frame: d.id, ids, label, reason: gear.reason };
  const cheaper = d.era === 8 ? assemble(d, ids, true) : undefined;
  const row = { ...gear.kit, label, priorPlant: cheaper?.kit?.total, remainingPower: cheaper?.kit?.energy?.headroom };
  const gun = weaponsOf(gear.mounted).length > 0;
  if (gun || ids.length === 0) {
    row.trials = {
      heavy: volley(d, gear, 'armor_tower'),
      moved: volley(d, gear, 'armor_tower', { moved: true }),
      tank: volley(d, gear, 'cnt_mbt'),
      air: volley(d, gear, 'af_jet'),
      sea: volley(d, gear, 'nv_carrier'),
      city: volley(d, gear, '__city__'),
      line: volley(d, gear, 'cnt_mechinf', { cluster: true }),
      off: volley(d, gear, 'armor_tower', { off: true }),
    };
  }
  // 正面遭遇比较单武器套装。混合套装的选武器用上面的逐件指定测试。
  if (ids.length === 1 && gun) {
    row.fights = {};
    for (const v of ['cnt_mbt', 'af_jet', 'nv_carrier', 'armor_anvil', 'armor_tower', 'orbital_guard']) {
      const a = playField(d, byId[v], 'far', { kitA: gear });
      const b = playField(byId[v], d, 'far', { kitB: gear });
      row.fights[v] = [a.result, -b.result];
    }
  }
  return row;
}
export function equipmentCases() {
  return frames.flatMap((d) => [
    inspectGear(d, [], '裸机'),
    ...Object.keys(MODULES).map((id) => inspectGear(d, [id], MODULES[id].name)),
    ...designs[d.id].map(([label, ids]) => inspectGear(d, ids.split(' '), label)),
  ]);
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const rows = equipmentCases();
  const descriptions = Object.fromEntries(Object.values(MODULES).map((m) => [m.id, moduleSpecText(m)]));
  console.log(JSON.stringify({ rows, descriptions }));
}
