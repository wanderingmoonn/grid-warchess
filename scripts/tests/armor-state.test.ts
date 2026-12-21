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
  doMount,
  doUnmount,
  armorUnitActions,
} from '../../src/core/armor.ts';
import { itemDefOf } from '../../src/core/items.ts';
import { ammoLeftOf, setAmmoLeft } from '../../src/core/rules.ts';
import { CURRENT_VERSION, migrateToLatest } from '../../src/core/save-migrate.ts';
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
    /* G 步（2026-12-20）：模块 = 物品，住 `Unit.items`（装甲槽）；`custom.armor.modules` 不再写 */
    assert.equal(armorStateOf(u).modules, undefined, '模块清单搬进 Unit.items 了');
    assert.ok((u.items ?? []).some((it) => it.id === 'autocannon' && it.slot === 'main'), '模块在 Unit.items 里（装甲槽）');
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

  // ── R3 物品层 · G 步（2026-12-20）：装甲模块 = 物品 ─────────────────────

  test('装甲模块 = 物品：装上模块后 Unit.items 里有这件（装甲槽、被动、可见）', () => {
    const s = fresh({ expansionIds: ['armor-era7', 'pack-contemporary'], godMode: true });
    s.units = [];
    const anvil = place2(s, 'A', 'armor_anvil', 5, 5);
    place2(s, 'A', 'armor_dock', 6, 5);
    place2(s, 'A', 'armor_coal', 4, 5);
    s.players.A.gold = 2000;
    const r = doMount(s, anvil.id, 'autocannon');
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const got = s.units.find((u) => u.id === anvil.id)!;
    const it = (got.items ?? []).find((x) => x.id === 'autocannon');
    assert.ok(it, '装在 Unit.items 里');
    assert.equal(it!.slot, 'main', '占的是主武器槽（装甲槽 = 物品槽同一种类型）');
    const def = itemDefOf('autocannon');
    assert.ok(def, '模块有对应的物品定义（MODULES 派生）');
    assert.equal(def!.activate, 'passive');
    assert.equal(def!.visible, 'always');
    assert.deepEqual(modulesOf(got), ['autocannon'], 'modulesOf 读 Unit.items');
  });

  test('设备次数住在模块实例的 left 上，卸下时实例一起从 Unit.items 移除', () => {
    const s = fresh({ expansionIds: ['armor-era7', 'pack-contemporary'], godMode: true });
    s.units = [];
    const anvil = place2(s, 'A', 'armor_anvil', 5, 5);
    place2(s, 'A', 'armor_dock', 6, 5);
    place2(s, 'A', 'armor_coal', 4, 5);
    s.players.A.gold = 2000;
    assert.ok(doMount(s, anvil.id, 'smoke').ok, '装烟幕');
    const got = s.units.find((u) => u.id === anvil.id)!;
    assert.equal(chargesLeft(got, 'smoke'), 2, '装上有两次');
    setCharge(got, 'smoke', 1);
    assert.equal((got.items ?? []).find((x) => x.id === 'smoke')?.left, 1, '次数写着实例的 left');
    assert.equal(doUnmount(s, anvil.id, 'smoke').ok, true, '卸下');
    const after = s.units.find((u) => u.id === anvil.id)!;
    assert.equal((after.items ?? []).some((x) => x.id === 'smoke'), false, '卸下：Unit.items 里没了');
    assert.deepEqual(modulesOf(after), []);
  });

  test('装甲单位有「装配 / 拆卸」按钮（unitActions）；装不上的灰着写原因', () => {
    const s = fresh({ expansionIds: ['armor-era7', 'pack-contemporary'], godMode: true });
    s.units = [];
    const anvil = place2(s, 'A', 'armor_anvil', 5, 5);
    place2(s, 'A', 'armor_dock', 6, 5);
    place2(s, 'A', 'armor_coal', 4, 5);
    s.players.A.gold = 2000;
    let opts = armorUnitActions(s, anvil);
    assert.ok(opts.some((o) => o.id === 'mount:autocannon' && !o.disabled), '有坞有电有钱：速射炮可装');
    /* 隼装不上榴弹发射器（素体白名单）——拿隼来验「装不上的灰着写原因」 */
    const hawk = place2(s, 'A', 'armor_hawk', 7, 6);
    const hawkOpts = armorUnitActions(s, hawk);
    const bad = hawkOpts.find((o) => o.id === 'mount:grenade');
    assert.ok(bad, '榴弹发射器也在列表里');
    assert.equal(bad!.disabled, true, '隼装不上榴弹（素体白名单）');
    assert.ok(bad!.note, '灰着要写原因');
    assert.ok(doMount(s, anvil.id, 'autocannon').ok);
    const mounted = s.units.find((u) => u.id === anvil.id)!;
    opts = armorUnitActions(s, mounted);
    assert.ok(opts.some((o) => o.id === 'unmount:autocannon'), '装上之后出现卸下按钮');
    assert.ok(!opts.some((o) => o.id === 'mount:autocannon'), '已装的不再列装');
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
    assert.equal(r.state.version, CURRENT_VERSION, '迁完是当前版本（v16 清污染、v17 丹药、v18 装备搬 items）');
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

  test('旧档 v17 迁移：`#g:` 派生兵种拆回基础兵种 + 装备进 Unit.items（幂等）', () => {
    const s = fresh();
    const u = place2(s, 'A', 'militia', 5, 5);
    /* 造一份 v17 形状的老单位：兵种 id 带装备尾巴（老写法的派生兵种） */
    const old = { ...u, type: 'militia~R1#g:sword+leather' } as any;
    s.units = s.units.map((x) => (x.id === u.id ? old : x));
    /* 老存档里派生兵种自己是登记的（`#g:` 或 `~R1`），这里补上 `~R1` 那一档，让拆完的 id 在表里查得到 */
    s.unitTypes['militia~R1'] = { ...s.unitTypes.militia!, id: 'militia~R1' };
    s.version = 17;
    const r = migrateToLatest(s)!;
    const got = r.state.units.find((x) => x.id === u.id)!;
    assert.equal(got.type, 'militia~R1', '基础兵种 + 军衔后缀保住，装备尾巴没了');
    const gear = (got.items ?? []).filter((it) => it.slot === 'gear').map((it) => it.id);
    assert.deepEqual(gear.sort(), ['leather', 'sword'], '装备搬进 Unit.items（slot:gear）');
    /* 幂等：再跑一遍不重复加 */
    const again = migrateToLatest({ ...r.state, version: 17 } as any)!;
    const againUnit = again.state.units.find((x) => x.id === u.id)!;
    assert.equal((againUnit.items ?? []).filter((it) => it.slot === 'gear').length, 2, '重复迁移不重复加装备');
  });

}
