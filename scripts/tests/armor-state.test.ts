// @ts-nocheck
/**
 * R3 物品层 · A 步「清污染」的回归用例（2026-12-20）。
 *
 * 一条规则：装甲/弹药的运行时状态只住在 `Unit.custom` 里，`Unit` 上不再长这些名字。
 * （所以这里专门验"写了读得出来、删了读成默认"，不钉具体实现细节。）
 */
import { test, assert, fresh, place2, stats } from './support.ts';
import {
  armorStateOf,
  setModulesOf,
  modulesOf,
  setCharge,
  chargesLeft,
  setWeaponUse,
  weaponUseOf,
  setExtraHp,
  extraHpOf,
  setExtraHpBonus,
  extraHpBonusOf,
  setOverheatTurn,
  overheatTurnOf,
} from '../../src/core/armor.ts';
import { ammoLeftOf, setAmmoLeft } from '../../src/core/rules.ts';
import { migrateToLatest } from '../../src/core/save-migrate.ts';
import { decodeGameState, encodeGameState } from '../../src/core/state-file.ts';

export function run(): void {
  console.log('\nR3 物品层 · A 步 清污染（状态住 Unit.custom）');

  test('装甲的模块/次数/额外生命/停机回合都读写自 Unit.custom.armor', () => {
    const s = fresh();
    const u = place2(s, 'A', 'militia', 5, 5);
    setModulesOf(u, ['autocannon']);
    assert.deepEqual(modulesOf(u), ['autocannon']);
    assert.equal('modules' in u, false, 'Unit 上不该再有 modules 这个名字');
    setCharge(u, 'smoke', 2);
    assert.equal(chargesLeft(u, 'smoke'), 2);
    setExtraHp(u, 30);
    assert.equal(extraHpOf(u), 30);
    setExtraHpBonus(u, 52);
    assert.equal(extraHpBonusOf(u), 52);
    setOverheatTurn(u, 7);
    assert.equal(overheatTurnOf(u), 7);
    assert.ok(armorStateOf(u).modules, '状态在 custom.armor 里');
    // 直接暴露的 Unit 字段：老名字都不该有
    for (const k of ['charges', 'weaponUse', 'extraHp', 'extraHpBonus', 'overheatTurn', 'ammoLeft']) {
      assert.equal(k in u, false, `Unit 上不该再有 ${k}`);
    }
  });

  test('武器开火记录写进 Unit.custom.armor.weaponUse，清掉后回到空', () => {
    const s = fresh();
    const u = place2(s, 'A', 'militia', 5, 5);
    setWeaponUse(u, 'autocannon', { turn: 3, shots: 1 });
    assert.equal(weaponUseOf(u).autocannon.shots, 1);
    setWeaponUse(u, 'autocannon', undefined);
    assert.equal(weaponUseOf(u).autocannon, undefined);
  });

  test('弹药余量写进 Unit.custom.ammoPlus，没写过 = 满的', () => {
    const s = fresh({ expansionIds: ['fantasy'] });
    const u = place2(s, 'A', 'alchemist', 5, 5);
    assert.equal(ammoLeftOf(s, u), 6, '没记账 = 满发');
    setAmmoLeft(s, u, 1);
    assert.equal(ammoLeftOf(s, u), 1);
    setAmmoLeft(s, u, 0);
    assert.equal(ammoLeftOf(s, u), 0);
    assert.equal('ammoLeft' in u, false);
  });

  test('不认识的兵种没有弹药：永远 0，不会凭空长状态', () => {
    const s = fresh();
    const u = place2(s, 'A', 'militia', 5, 5);
    assert.equal(ammoLeftOf(s, u), 0);
    setAmmoLeft(s, u, 3);
    assert.equal(u.custom?.ammoPlus, undefined, '没有 ammo 的兵种写弹药是无操作');
  });

  test('旧档 v15 迁移：Unit 上的 7 个旧字段搬进 custom，再跑一遍不变（幂等）', () => {
    const s = fresh();
    const u = place2(s, 'A', 'militia', 5, 5);
    /* 造一份 v15 形状的"老单位"：字段直接长在 Unit 上（老版本的写法） */
    const old = { ...u, modules: ['autocannon'], charges: { smoke: 2 }, weaponUse: { autocannon: { turn: 3, shots: 1 } }, extraHp: 30, extraHpBonus: 52, overheatTurn: 7, ammoLeft: 4 } as any;
    s.units = s.units.map((x) => (x.id === u.id ? old : x));
    s.version = 15;
    const r = migrateToLatest(s);
    assert.ok(r, 'v15 旧档应该能迁到当前版本');
    assert.equal(r.state.version, 17, '迁完是当前版本（v16 之后又升了 v17 丹药搬 items）');
    const got = r.state.units.find((x) => x.id === u.id)!;
    assert.deepEqual(modulesOf(got), ['autocannon'], '模块搬进 custom.armor');
    assert.equal(chargesLeft(got, 'smoke'), 2, '设备次数搬进 custom.armor');
    assert.equal(weaponUseOf(got).autocannon.shots, 1, '武器账搬进 custom.armor');
    assert.equal(extraHpOf(got), 30);
    assert.equal(extraHpBonusOf(got), 52);
    assert.equal(overheatTurnOf(got), 7);
    assert.equal(ammoLeftOf(r.state, got), 4, '弹药搬进 custom.ammoPlus');
    for (const k of ['modules', 'charges', 'weaponUse', 'extraHp', 'extraHpBonus', 'overheatTurn', 'ammoLeft']) {
      assert.equal(k in (got as any), false, `旧字段 ${k} 被删掉`);
    }
    /* 幂等：同一份数据再跑一遍什么都不变 */
    const again = migrateToLatest({ ...r.state, version: 15 } as any);
    assert.ok(again);
    const againUnit = again.state.units.find((x) => x.id === u.id)!;
    assert.deepEqual(modulesOf(againUnit), ['autocannon']);
    assert.equal(ammoLeftOf(again.state, againUnit), 4);
  });

  test('新写法优先：custom 里已有值时不拿旧字段覆盖', () => {
    const s = fresh();
    const u = place2(s, 'A', 'militia', 5, 5);
    const old = { ...u, modules: ['autocannon'], custom: { armor: { modules: ['coax'] }, ammoPlus: { left: 9 } } } as any;
    s.units = s.units.map((x) => (x.id === u.id ? old : x));
    s.version = 15;
    const r = migrateToLatest(s)!;
    const got = r.state.units.find((x) => x.id === u.id)!;
    assert.deepEqual(modulesOf(got), ['coax'], 'custom.armor.modules 优先');
    assert.equal(ammoLeftOf(r.state, got), 9, 'custom.ammoPlus.left 优先');
    assert.equal((got as any).modules, undefined, '旧字段仍然删掉');
  });

  test('老 JSON 存档走完整读档（decodeGameState）也能把旧字段搬进 custom', () => {
    const s = fresh();
    const u = place2(s, 'A', 'militia', 5, 5);
    const old = { ...u, modules: ['coax'], extraHp: 12 } as any;
    s.units = s.units.map((x) => (x.id === u.id ? old : x));
    s.version = 15;
    /* 存档文件的长相是 encodeGameState 的样子（单位城在 pieces 里） */
    const stored = JSON.parse(JSON.stringify(encodeGameState(s)));
    const dec = decodeGameState(stored);
    assert.ok(dec, '能读开');
    const got = dec.units.find((x) => x.id === u.id)!;
    assert.ok(got, '读回来的单位还在');
    assert.deepEqual(modulesOf(got), ['coax'], 'pieces 里的旧字段也要搬（不是只有 units 形状）');
    assert.equal(extraHpOf(got), 12);
    assert.equal('extraHp' in (got as any), false);
  });

}
