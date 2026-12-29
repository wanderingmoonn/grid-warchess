/**
 * node --experimental-strip-types scripts/probe-fire-parity.mjs [仓库根目录] [--check]
 * 加 --check 核对攻守、预览与扣次关系，在标准错误输出摘要，便于重定向原始数据。
 * 同局面拆装专精，或改为敌方走入和回合开始。输出 JSON，保留各次结算与拒绝原因。
 */
import { strict as assert } from 'node:assert';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { configOf } from './probe-unit-tactics.mjs';

const args = process.argv.slice(2);
const root = resolve(args.find((arg) => !arg.startsWith('--')) ?? fileURLToPath(new URL('../', import.meta.url)));
const moduleAt = (name) => import(pathToFileURL(resolve(root, 'src/core', name + '.ts')).href);
const { createMatch } = await moduleAt('setup');
const { applyAction, attacksLeftOf, attackableTargets, canStrike, computeDamage, previewAttack } =
  await moduleAt('rules');
const { TOWER_CHARGE_COST } = await moduleAt('cultivation/skills/spirit-tower-shot');

const config = configOf({ profile: 'joint', era: 6, size: 24, style: 'open', first: 'A', level: 'tactic', v2: false });
function board(extra) {
  const s = createMatch({ ...config, expansionIds: [...config.expansionIds, ...extra], holdWinner: true }, 126725);
  s.units = [];
  s.turn = 15;
  s.round = 8;
  s.fog = false;
  s.tiles = s.tiles.map(() => ({ terrain: 'plain', cityId: null }));
  for (const [i, c] of s.cities.entries()) {
    c.x = 1 + i * 19;
    c.y = 1;
    for (let dx = 0; dx < c.size; dx++)
      for (let dy = 0; dy < c.size; dy++) s.tiles[(c.y + dy) * s.w + c.x + dx] = { terrain: 'city', cityId: c.id };
  }
  return s;
}
const boards = [board([]), board(['cultivation']), board(['city-works'])];
const types = [...new Set(boards.flatMap((s) => Object.keys(s.unitTypes)))];
const fresh = (id) => {
  const b = boards.find((t) => t.unitTypes[id]);
  return { ...b, tiles: b.tiles.slice(), units: [], cities: b.cities.map((c) => ({ ...c })) };
};
const place = (s, type, owner, x, y = 11) => {
  const d = s.unitTypes[type];
  const u = { id: owner + s.units.length, owner, type, x, y, acted: false, moved: false, hp: d.maxHp, kills: 0 };
  s.units.push(u);
  if (d.domain === 'water') {
    const n = d.footprint ?? 1;
    for (let dx = 0; dx < n; dx++)
      for (let dy = 0; dy < n; dy++) s.tiles[(y + dy) * s.w + x + dx] = { terrain: 'water', cityId: null };
  }
  return u;
};
const find = (s, u) => s.units.find((t) => t.id === u.id);
const hit = (a, b) => ({ type: 'ATTACK', unitId: a.id, targetId: b.id, x: b.x, y: b.y });
const loss = (r, t) => (r.ok ? t.hp - Math.max(0, find(r.state, t)?.hp ?? 0) : null);
const targets = {
  'nv-aa-cover': 'af_biplane',
  'af-superiority': 'af_biplane',
  'af-ground-strike': 'archer',
  'af-anti-ship': 'nv_frigate',
};
const specialties = [];
for (const id of types) {
  const base = fresh(id);
  const d = base.unitTypes[id];
  for (const skill of d.abilities ?? []) {
    if (!Object.hasOwn(targets, skill)) continue;
    const foe = targets[skill];
    const unit = place(base, id, 'A', 11);
    const enemy = place(base, foe, 'B', 11 - (base.unitTypes[foe].footprint ?? 1));
    // 试验靶加生命，避免反击先被击杀或伤害被剩余生命截断。
    unit.hp = enemy.hp = 2000;
    for (const present of [true, false]) {
      const unitTypes = present
        ? base.unitTypes
        : { ...base.unitTypes, [id]: { ...d, abilities: d.abilities.filter((t) => t !== skill) } };
      const s = { ...base, unitTypes };
      const outbound = applyAction(s, hit(unit, enemy));
      const inbound = applyAction({ ...s, current: 'B' }, hit(enemy, unit));
      assert(outbound.ok && inbound.ok, id);
      const preview = previewAttack(s, enemy, unit);
      specialties.push({
        id,
        name: d.name,
        skill,
        foe,
        present,
        attack: loss(outbound, enemy),
        incoming: loss(inbound, unit),
        counter: loss(inbound, enemy),
        preview: preview.toDefender,
        previewCounter: preview.toAttacker,
        incomingCounter: computeDamage(s, enemy, unit, true),
      });
    }
  }
}
const shots = [];
const towers = types.filter((id) => fresh(id).unitTypes[id].autoAttack);
for (const id of towers) {
  const s = fresh(id);
  const def = s.unitTypes[id];
  const tower = place(s, id, 'A', 11);
  let base = s;
  if (id === 'cultivation-spirit-tower') {
    s.players = { ...s.players, A: { ...s.players.A, res: { 'spirit-stone': TOWER_CHARGE_COST } } };
    place(s, 'militia', 'B', 20, 4);
    const cast = applyAction(s, { type: 'HERO_SKILL', unitId: tower.id, skillId: 'tower-charge' });
    assert(cast.ok, cast.reason);
    base = cast.state;
  }
  for (const target of ['af_biplane', 'af_stealth', 'militia', 'nv_frigate', 'nv_fleet_carrier', 'nv_fleet_sub']) {
    const d = base.unitTypes[target];
    const n = d.footprint ?? 1;
    const water = d.domain === 'water';
    for (const fog of [true, false]) {
      for (const land of water ? ['plain'] : ['plain', 'high', 'low']) {
        for (let gap = target.startsWith('af_') ? 0 : 1; gap <= def.range + 2; gap++) {
          const state = { ...base, tiles: base.tiles.slice(), units: structuredClone(base.units), fog };
          const gun = find(state, tower);
          const targetX = tower.x - gap - n + 1;
          const victim = place(state, target, 'B', targetX);
          victim.hp = 5000;
          victim.countersLeft = 0;
          state.tiles[gun.y * state.w + gun.x] = { terrain: land === 'high' ? 'plateau' : 'plain', cityId: null };
          for (let x = targetX; x < targetX + n; x++)
            for (let y = victim.y - 1; y < victim.y + n; y++) {
              if (x === gun.x && y === gun.y) continue;
              state.tiles[y * state.w + x] = {
                terrain: water ? 'water' : land === 'low' ? 'plateau' : 'plain',
                cityId: null,
              };
            }
          // 对照手动点格使用目标占地靠近建筑的一侧。
          const aimed = { ...hit(gun, victim), x: targetX + n - 1 };
          const manual = applyAction(state, aimed);
          const before = attacksLeftOf(state, gun);
          const moving = {
            ...state,
            current: 'B',
            units: state.units.map((t) => (t.id === victim.id ? { ...t, y: t.y - 1 } : t)),
          };
          const step = applyAction(moving, { type: 'MOVE', unitId: victim.id, x: targetX, y: victim.y });
          assert(step.ok, [id, target, gap, land, step.reason].join());
          const spent = (r) => before - attacksLeftOf(r.state, find(r.state, gun));
          const row = {
            id,
            name: def.name,
            range: def.range,
            target,
            gap,
            land,
            fog,
            budget: before,
            canStrike: canStrike(state, gun, victim),
            listed: attackableTargets(state, gun).includes(victim),
            allowed: manual.ok,
            reason: manual.reason,
            damage: loss(manual, victim),
            spent: spent(step),
            loss: loss(step, victim),
          };
          if (!fog && land === 'plain' && target === 'af_biplane') {
            // 独立验证回合开始，留意充能等临时状态在交棒时的结算。
            const start = applyAction({ ...state, current: 'B' }, { type: 'END_TURN' });
            assert(start.ok && start.state.current === 'A', id);
            row.startSpent = spent(start);
            row.startLoss = loss(start, victim);
          }
          shots.push(row);
        }
      }
    }
  }
}
if (args.includes('--check')) {
  assert(specialties.length && shots.length);
  for (let i = 0; i < specialties.length; i += 2) {
    const on = specialties[i];
    const off = specialties[i + 1];
    assert(on.present && !off.present && on.id === off.id && on.skill === off.skill);
    assert.equal(on.incoming, off.incoming, on.id);
    assert.equal(on.incomingCounter, off.incomingCounter, on.id);
    assert.equal(on.preview, on.incoming, on.id);
    assert.equal(on.previewCounter, on.counter, on.id);
    assert(on.attack > off.attack && on.counter > off.counter, on.id);
  }
  for (const t of shots) {
    const label = [t.id, t.target, t.gap, t.land, t.fog].join('/');
    assert.equal(t.allowed, t.listed, label);
    assert.equal(t.spent, t.allowed ? t.budget : 0, label);
    assert.equal(t.loss, (t.damage ?? 0) * t.spent, label);
    if (t.startSpent === undefined) continue;
    assert.equal(t.startSpent, t.spent, label);
    assert.equal(t.startLoss, t.loss, label);
  }
  console.error({
    specialists: new Set(specialties.map((t) => t.id)).size,
    buildings: towers.length,
    moves: shots.length,
    turnStarts: shots.filter((t) => t.startSpent !== undefined).length,
  });
}
console.log(JSON.stringify({ specialties, shots }));
