/** 海空交战的回归检查。单跑用 node --experimental-strip-types scripts/tests/packs/target-layers.test.ts */
import { pathToFileURL } from 'node:url';
import { assert, fresh, place, stats, test } from '../support.ts';
import { decodeGameState, encodeGameState } from '../../../src/core/state-file.ts';
import { buildReplay } from '../../../src/core/replay-file.ts';
import {
  applyAction,
  attackableTargets,
  canStrike,
  computeDamage,
  idx,
  previewAttack,
  unitInSightOf,
} from '../../../src/core/rules.ts';
import type { GameState, Unit } from '../../../src/core/types.ts';

const boats = ['nv_submarine', 'nv_fleet_sub', 'nv_attack_sub', 'nv_ssk'];

function coast(): GameState {
  const s = fresh({
    expansionIds: ['naval', 'era-arms', 'air', 'pack-contemporary'],
    startEra: 6,
    holdWinner: true,
  });
  s.current = 'A';
  s.fog = false;
  s.units = [];
  for (let y = 5; y <= 8; y++) {
    for (let x = 4; x <= 10; x++) s.tiles[idx(s, x, y)] = { terrain: 'water', cityId: null };
  }
  return s;
}

const fire = (s: GameState, a: Unit, b: Unit) => applyAction(s, { type: 'ATTACK', unitId: a.id, targetId: b.id });

export function run() {
  test('潜艇按当前层选敌，同格也只能选舰船，直接提交、预览与结算一致', () => {
    for (const type of boats) {
      const s = coast();
      const sub = place(s, 'A', type, 5, 6);
      const ship = place(s, 'B', 'nv_frigate', 6, 6);
      const plane = place(s, 'B', 'af_fighter', 7, 6);
      for (const x of [sub.x, ship.x, ship.x + 1]) {
        plane.x = x;
        assert.ok(!canStrike(s, sub, plane), type);
        assert.deepEqual(attackableTargets(s, sub), [ship]);
        assert.equal(computeDamage(s, sub, plane), 0);
        const preview = previewAttack(s, sub, plane);
        assert.ok(!preview.hits && !preview.counter && !preview.toDefender && !preview.toAttacker);
        assert.ok(!fire(s, sub, plane).ok);
      }
      ship.x = sub.x;
      assert.ok(fire(s, sub, ship).ok);
      ship.layer = 'air';
      assert.ok(!fire(s, sub, ship).ok);
      plane.layer = 'ground';
      assert.ok(fire(s, sub, plane).ok);
    }
  });

  test('飞机仍能攻击已发现的潜艇，潜艇存活时也不对空反击', () => {
    for (const type of boats) {
      const s = coast();
      const plane = place(s, 'A', 'af_biplane', 5, 6);
      const sub = place(s, 'B', type, 6, 6);
      assert.ok(unitInSightOf(s, plane.owner, sub));
      assert.ok(!previewAttack(s, plane, sub).counter);
      const result = fire(s, plane, sub);
      assert.ok(result.ok);
      const survivor = result.state.units.find((v) => v.id === sub.id);
      assert.ok(survivor && survivor.hp < sub.hp);
      assert.equal(result.state.units.find((v) => v.id === plane.id)?.hp, plane.hp);
    }
  });

  test('潜艇可以打岸上和水下目标，获得溅射时只波及允许攻击的层', () => {
    const s = coast();
    const sub = place(s, 'A', 'nv_submarine', 5, 5);
    s.unitTypes[sub.type] = { ...s.unitTypes[sub.type]!, splash: 1 };
    const coastGuard = place(s, 'B', 'militia', 5, 4);
    const target = place(s, 'B', 'nv_fleet_sub', 6, 5);
    const ship = place(s, 'B', 'nv_frigate', 7, 5);
    const plane = place(s, 'B', 'af_fighter', 6, 6);
    assert.ok(fire(s, sub, coastGuard).ok);
    const r = fire(s, sub, target);
    assert.ok(r.ok);
    assert.ok((r.state.units.find((u) => u.id === ship.id)?.hp ?? 0) < ship.hp);
    assert.equal(r.state.units.find((u) => u.id === plane.id)?.hp, plane.hp);
  });

  test('轻巡反潜可以发现普通军舰看不到的潜艇，增伤只给潜航目标', () => {
    const s = coast();
    s.fog = true;
    const scout = place(s, 'A', 'nv_light_cruiser', 5, 6);
    const sub = place(s, 'B', 'nv_fleet_sub', 7, 6);
    const friendlyType = s.unitTypes[scout.type]!;
    const ship = place(s, 'B', 'nv_frigate', 7, 7);
    const hit = computeDamage(s, scout, sub);
    const normal = computeDamage(s, scout, ship);
    assert.ok(unitInSightOf(s, scout.owner, sub) && fire(s, scout, sub).ok);
    s.unitTypes[scout.type] = { ...friendlyType, abilities: friendlyType.abilities?.filter((a) => a !== 'nv-asw') };
    assert.ok(!unitInSightOf(s, scout.owner, sub));
    assert.ok(computeDamage(s, scout, sub) < hit);
    assert.equal(computeDamage(s, scout, ship), normal);
  });

  test('高射炮按目标实际层切换弹道，平射削弱而对空有加成，反击同样处理', () => {
    const s = coast();
    const gun = place(s, 'A', 'mod_flak', 5, 4);
    const target = place(s, 'B', 'tank', 6, 4);
    const def = s.unitTypes[gun.type]!;
    const plain = { ...def, abilities: [] };
    for (const counter of [false, true]) {
      for (const layer of ['air', 'ground', 'underwater'] as const) {
        target.layer = layer;
        s.unitTypes[gun.type] = def;
        const hit = computeDamage(s, gun, target, counter);
        s.unitTypes[gun.type] = plain;
        const base = computeDamage(s, gun, target, counter);
        assert.ok(layer === 'air' ? hit > base : hit > 0 && hit < base);
      }
    }
  });

  test('跨层近战可以打正上方并反击，面对隔格空中目标则够不到', () => {
    const s = coast();
    s.tiles[idx(s, 4, 4)] = { terrain: 'plain', cityId: null };
    const guard = place(s, 'A', 'militia', 4, 4);
    const plane = place(s, 'B', 'af_biplane', guard.x + 1, guard.y);
    s.unitTypes[guard.type] = { ...s.unitTypes[guard.type]!, range: 1 };
    assert.ok(!canStrike(s, guard, plane));
    // 给守军留足血量，以区分先被击杀和不能反击。
    guard.hp += plane.hp * 10;
    guard.countersLeft = 1;
    s.current = 'B';
    const moved = applyAction(s, { type: 'MOVE', unitId: plane.id, x: guard.x, y: guard.y });
    assert.ok(moved.ok);
    const struck = fire(moved.state, plane, guard);
    assert.ok(struck.ok);
    assert.equal(struck.state.units.find((u) => u.id === guard.id)?.countersLeft, 0);
    moved.state.current = 'A';
    const defender = moved.state.units.find((u) => u.id === guard.id)!;
    assert.ok(attackableTargets(moved.state, defender).some((u) => u.id === plane.id));
    assert.ok(fire(moved.state, defender, plane).ok);
  });

  test('同一份旧快照续玩时升级，复盘保留原武器，新战报仍受新规则约束', () => {
    const s = coast();
    const boat = place(s, 'A', 'nv_submarine', 5, 6);
    const plane = place(s, 'B', 'af_biplane', 6, 6);
    const file = structuredClone(encodeGameState(s));
    file.unitTypes[boat.type]!.abilities = ['nv-submerge'];
    const resumed = decodeGameState(file);
    assert.ok(resumed);
    assert.ok(!fire(resumed, boat, plane).ok);

    const replay = (initial: unknown) =>
      buildReplay({
        v: 3,
        seed: s.seed,
        config: s.config,
        initial,
        actions: [{ type: 'ATTACK', unitId: boat.id, targetId: plane.id }],
      });
    const archive = replay(file);
    assert.ok(archive.ok);
    assert.equal(archive.session.applied, archive.session.actions.length);
    assert.equal(archive.session.stopReason, null);
    const current = replay(encodeGameState(resumed));
    assert.ok(current.ok);
    assert.equal(current.session.applied, 0);
    assert.ok(current.session.stopReason);
  });

  test('旧兵种表读档同步原装能力，保留定制能力和残血，再读不叠加', () => {
    const s = coast();
    const unit = place(s, 'A', 'nv_submarine', 5, 6);
    unit.hp -= 1;
    const file = structuredClone(encodeGameState(s));
    for (const id of boats) file.unitTypes[id]!.abilities = ['nv-submerge'];
    file.unitTypes.nv_ssk!.abilities!.push('armor-pierce');
    Object.assign(file.unitTypes.nv_light_cruiser!, { vision: 6, abilities: ['armor-pierce'] });
    file.unitTypes.mod_flak!.abilities = ['anti-air-2'];
    const state = decodeGameState(file);
    assert.ok(state);
    const twice = decodeGameState(structuredClone(encodeGameState(state)));
    assert.ok(twice);
    for (const restored of [state, twice]) {
      assert.equal(restored.units.find((u) => u.id === unit.id)?.hp, unit.hp);
      assert.deepEqual(restored.unitTypes.nv_ssk!.abilities, ['nv-submerge', 'armor-pierce']);
      assert.equal(restored.unitTypes.nv_light_cruiser!.vision, s.unitTypes.nv_light_cruiser!.vision);
      for (const id of [...boats.filter((id) => id !== 'nv_ssk'), 'nv_light_cruiser', 'mod_flak']) {
        assert.deepEqual(restored.unitTypes[id]!.abilities, s.unitTypes[id]!.abilities);
      }
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run();
  if (stats.failed > 0) process.exitCode = 1;
}
