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
}
