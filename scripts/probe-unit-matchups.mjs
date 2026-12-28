/**
 * 兵种检验台。运行 node --experimental-strip-types scripts/probe-unit-matchups.mjs > matchups.json
 * 每格各起一个新场景，用实战规则走完可用的普攻。数字是这一轮的伤害，不能推出整局胜率。
 */
import { strict as assert } from 'node:assert';
import { ERAS } from '../src/core/config.ts';
import { applyAction, canAttack, canStrike, distBetweenUnits, reachableTiles, strikeDistance, unitInSightOf, unitLayer } from '../src/core/rules.ts';
import { defs, packs, profiles, arena, place, inspect, paintCity, kits, withKit } from './probe-unit-arena.mjs';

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
