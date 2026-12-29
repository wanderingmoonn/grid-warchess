/** 专精方向与自动射击。单跑用 node --experimental-strip-types scripts/tests/packs/fire-parity.test.ts */
import { pathToFileURL } from 'node:url';
import { assert, fresh, place, stats, test } from '../support.ts';
import {
  applyAction,
  attackableTargets,
  attacksLeftOf,
  canStrike,
  computeDamage,
  idx,
  reactionFireOn,
} from '../../../src/core/rules.ts';
import type { GameState, Unit } from '../../../src/core/types.ts';

function field(): GameState {
  const s = fresh({
    expansionIds: ['naval', 'era-arms', 'air-corps', 'pack-contemporary', 'cultivation'],
    startEra: 6,
    holdWinner: true,
  });
  s.current = 'A';
  s.fog = false;
  s.units = [];
  s.unitTypes = { ...s.unitTypes };
  for (const tile of s.tiles) if (!tile.cityId) tile.terrain = 'plain';
  return s;
}

const fire = (s: GameState, a: Unit, b: Unit) =>
  applyAction(s, { type: 'ATTACK', unitId: a.id, targetId: b.id, x: b.x, y: b.y });

function compare(s: GameState, tower: Unit, target: Unit, allowed: boolean) {
  assert.equal(attackableTargets(s, tower).includes(target), allowed);
  const shot = fire(s, tower, target);
  assert.equal(shot.ok, allowed);
  const before = attacksLeftOf(s, tower);
  const hp = target.hp;
  s.current = target.owner;
  reactionFireOn(s, target);
  assert.equal(attacksLeftOf(s, tower) < before, allowed);
  if (!shot.ok) {
    assert.equal(target.hp, hp);
    return;
  }
  const after = shot.state.units.find((v) => v.id === target.id);
  assert.equal(Math.max(0, target.hp), after?.hp ?? 0);
}

export function run() {
  test('海空专精只加强持有者打出的攻击和反击，受击时不替对手增伤', () => {
    const s = field();
    for (const [type, skill, foe] of [
      ['af_fighter', 'af-superiority', 'af_biplane'],
      ['af_sturmovik', 'af-ground-strike', 'archer'],
      ['af_dive_bomber', 'af-anti-ship', 'nv_frigate'],
      ['nv_aegis', 'nv-aa-cover', 'af_biplane'],
    ] as const) {
      s.units = [];
      const specialist = place(s, 'A', type, 5, 6);
      const enemy = place(s, 'B', foe, 6, 6);
      const def = s.unitTypes[type]!;
      const plain = {
        ...s,
        unitTypes: { ...s.unitTypes, [type]: { ...def, abilities: def.abilities!.filter((id) => id !== skill) } },
      };
      for (const counter of [false, true]) {
        assert.ok(
          computeDamage(s, specialist, enemy, counter) > computeDamage(plain, specialist, enemy, counter),
          type,
        );
        assert.equal(
          computeDamage(s, enemy, specialist, counter),
          computeDamage(plain, enemy, specialist, counter),
          type,
        );
      }
    }
  });

  test('建筑按手动对空距离射击，能打正上方，射程最外圈够不到', () => {
    for (const type of ['camp', 'tower']) {
      for (const overhead of [true, false]) {
        const s = field();
        const tower = place(s, 'A', type, 5, 6);
        const plane = place(s, 'B', 'af_biplane', 6, 6);
        plane.x = tower.x + (overhead ? 0 : s.unitTypes[type]!.range);
        compare(s, tower, plane, overhead);
      }
    }
  });

  test('建筑手动和自动都按占地最近边、实际高差和层级限制判定', () => {
    for (const downhill of [true, false]) {
      const s = field();
      const tower = place(s, 'A', 'tower', 5, 6);
      const r = s.unitTypes[tower.type]!.range;
      const target = place(s, 'B', 'militia', tower.x + r + Number(downhill), 6);
      const high = downhill ? tower : target;
      s.tiles[idx(s, high.x, high.y)]!.terrain = 'plateau';
      compare(s, tower, target, downhill);
    }
    const s = field();
    const tower = place(s, 'A', 'tower', 8, 6);
    const wide = place(s, 'B', 'militia', tower.x - s.unitTypes[tower.type]!.range - 1, 6);
    wide.custom = { footprint: 2 };
    compare(s, tower, wide, true);
    tower.attacksLeft = 1;
    tower.extraAbilities = ['nv-surface-strike'];
    const plane = place(s, 'B', 'af_biplane', 7, 6);
    s.current = 'A';
    compare(s, tower, plane, false);
  });

  test('建筑关雾后仍需具备手动点格视野，友军补足视野即可开火', () => {
    for (const withSpotter of [false, true]) {
      const s = field();
      const tower = place(s, 'A', 'tower', 5, 6);
      s.unitTypes.tower = { ...s.unitTypes.tower!, range: 5, vision: 1 };
      const target = place(s, 'B', 'militia', 9, 6);
      if (withSpotter) place(s, 'A', 'militia', 9, 7);
      assert.ok(canStrike(s, tower, target));
      compare(s, tower, target, withSpotter);
    }
  });

  test('临时加程与高地叠加时，进场判定不会被基础射程提前截断', () => {
    const s = field();
    const tower = place(s, 'A', 'tower', 5, 6);
    tower.status = { 'spell-ling-mu': 1 };
    tower.statusData = { 'spell-ling-mu': { range: 1, vision: 2 } };
    s.tiles[idx(s, tower.x, tower.y)]!.terrain = 'plateau';
    const target = place(s, 'B', 'militia', tower.x + s.unitTypes.tower!.range + 2, 6);
    compare(s, tower, target, true);
  });

  test('首发击杀后跳过射程外的飞机，把余弹转向合法的地面目标', () => {
    const s = field();
    const tower = place(s, 'A', 'tower', 5, 6);
    const def = s.unitTypes.tower!;
    s.unitTypes.tower = { ...def, burst: 2, splash: 0 };
    const close = place(s, 'B', 'af_biplane', 6, 6);
    close.x = tower.x;
    close.hp = 1;
    const far = place(s, 'B', 'af_biplane', tower.x + def.range, 6);
    far.hp = 1;
    const other = place(s, 'B', 'militia', 5, tower.y + def.range);
    const shot = fire(s, tower, other);
    assert.ok(shot.ok);
    s.current = 'B';
    reactionFireOn(s, close);
    assert.ok(!s.units.includes(close));
    assert.equal(far.hp, 1);
    assert.equal(Math.max(0, other.hp), shot.state.units.find((u) => u.id === other.id)?.hp ?? 0);
    assert.equal(attacksLeftOf(s, tower), 0);
  });

  test('回合开始清场和击杀后转火仍按同格对空和实际射程筛选', () => {
    const s = field();
    const tower = place(s, 'A', 'tower', 5, 6);
    const def = s.unitTypes[tower.type]!;
    s.unitTypes[tower.type] = { ...def, burst: 2, splash: 0 };
    const close = place(s, 'B', 'af_biplane', 6, 6);
    close.x = tower.x;
    close.hp = 1;
    const far = place(s, 'B', 'af_biplane', tower.x + def.range, 6);
    s.current = 'B';
    const result = applyAction(s, { type: 'END_TURN' });
    assert.ok(result.ok);
    const state = result.state;
    assert.ok(!state.units.some((u) => u.id === close.id));
    assert.equal(state.units.find((u) => u.id === far.id)?.hp, far.hp);
    assert.equal(state.units.find((u) => u.id === tower.id)?.attacksLeft, 1);
  });

  test('友军落位不能触发建筑向别的敌人开火', () => {
    const s = field();
    const tower = place(s, 'A', 'tower', 5, 6);
    const ally = place(s, 'B', 'militia', 6, 6);
    s.seats = s.seats!.map((t) => ({ ...t, team: 'friends' }));
    const foe = place(s, 'B', 'militia', 5, 7);
    foe.owner = 'C';
    assert.deepEqual(attackableTargets(s, tower), [foe]);
    const before = attacksLeftOf(s, tower);
    reactionFireOn(s, ally);
    assert.equal(attacksLeftOf(s, tower), before);
  });

  test('建筑被麻痹、已行动或用尽次数后，不能借敌人落位偷射', () => {
    for (const limit of [{ status: { 'spell-stun': 1 } }, { acted: true }, { attacksLeft: 0 }]) {
      const s = field();
      const tower = Object.assign(place(s, 'A', 'tower', 5, 6), limit);
      const target = place(s, 'B', 'militia', 6, 6);
      compare(s, tower, target, false);
    }
  });

  test('散灵台未充能时不能靠手动命令或自动射击绕过零次攻击', () => {
    const s = field();
    const tower = place(s, 'A', 'cultivation-spirit-tower', 5, 6);
    const target = place(s, 'B', 'militia', 6, 6);
    assert.equal(attacksLeftOf(s, tower), 0);
    compare(s, tower, target, false);
    assert.deepEqual(attackableTargets(s, tower), []);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run();
  if (stats.failed > 0) process.exitCode = 1;
}
