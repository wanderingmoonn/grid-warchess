// @ts-nocheck
/**
 * R3 物品层 · D 步：物品动作（拾取 / 使用 / 放下）+ 满槽拦截 + 死亡掉落（2026-12-20）。
 *
 * 测规则：走上去自动捡、满了不捡留原地、点击拾取走同一个判定、use 占行动、
 * drop 不占行动掉脚下、死了按 onDropOnDeath 掉。
 */
import { test, assert, fresh, place2, stats } from './support.ts';
import { EXPANSIONS } from '../../src/core/expansions.ts';
import { applyAction, refreshMemory } from '../../src/core/rules.ts';
import { itemsOf, addItem } from '../../src/core/items.ts';
import { doMount } from '../../src/core/armor.ts';
import {
  itemDropFrom,
  pickUpItemDrops,
  dropItemAction,
  dropItemsOnDeath,
  useItemActionId,
  dropItemActionId,
  floorItemsAt,
  pickUpFloorItemAt,
} from '../../src/core/item-actions.ts';

/** 假扩展：两件 gear 物品（被动 / 手动） */
function withProbe(fn: (id: string) => void): void {
  const id = 'item-probe-d';
  EXPANSIONS.push({
    id,
    name: '物品动作验收探针',
    summary: '测试用',
    hooks: {},
    items: [
      { id: 'd-passive', name: '验收·被动', summary: '', owner: id, slot: 'gear', activate: 'passive', visible: 'always' },
      /* 不写 consume：这条测的是"点了才生效"，不是"用完就消失"（consume 的语义见丹药那条） */
      { id: 'd-active', name: '验收·手动', summary: '', owner: id, slot: 'gear', activate: 'active', visible: 'whenActive' },
      { id: 'd-keep', name: '验收·销毁', summary: '', owner: id, slot: 'gear', activate: 'passive', visible: 'always', onDropOnDeath: 'destroy' },
      { id: 'd-unit', name: '验收·死后变单位', summary: '', owner: id, slot: 'gear', activate: 'passive', visible: 'always', onDropOnDeath: 'unit', unitForm: { type: 'militia', onRelease: 'drop' } },
    ],
  });
  try {
    fn(id);
  } finally {
    const at = EXPANSIONS.findIndex((e) => e.id === id);
    if (at >= 0) EXPANSIONS.splice(at, 1);
  }
}

/** 一块平地，摆一个兵，开假包 */
function scene(id: string) {
  const s = fresh({ expansionIds: [id] });
  for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
  s.cities = [];
  for (const t of s.tiles) t.cityId = null;
  s.units = [];
  s.drops = [];
  s.lootOwner = 'A';
  const u = place2(s, 'A', 'militia', 5, 5);
  refreshMemory(s);
  return { s, u };
}

export function run(): void {
  console.log('\nR3 物品层 · D 步（拾取 / 使用 / 放下 / 死亡掉落）');

  test('走上去自动捡（MOVE 落地）：地上的 item:<id> 进背包、drops 变空', () => {
    withProbe((id) => {
      const { s, u } = scene(id);
      /* 把兵摆到 (4,5)，物品在 (5,5)，往右走一步就踩上去 */
      u.x = 4;
      s.drops = [{ x: 5, y: 5, fromType: itemDropFrom('d-passive') }];
      const r = applyAction(s, { type: 'MOVE', unitId: u.id, x: 5, y: 5 });
      assert.ok(r.ok, r.ok ? '' : r.reason);
      const after = r.state.units.find((x) => x.id === u.id);
      assert.equal(itemsOf(after).length, 1, '走上去自动捡进背包');
      assert.equal(itemsOf(after)[0].id, 'd-passive');
      assert.equal(r.state.drops.length, 0, '捡走就不在地上');
    });
  });

  test('槽满拦截：3 格满后第 4 件不捡、留原地不丢', () => {
    withProbe((id) => {
      const { s, u } = scene(id);
      s.drops = [
        { x: 5, y: 5, fromType: itemDropFrom('d-passive') },
        { x: 5, y: 5, fromType: itemDropFrom('d-passive') },
        { x: 5, y: 5, fromType: itemDropFrom('d-passive') },
        { x: 5, y: 5, fromType: itemDropFrom('d-passive') },
      ];
      const res = pickUpItemDrops(s, u);
      assert.equal(res.picked.length, 3, '3 格装满 3 件');
      assert.equal(res.left.length, 1, '第 4 件留在原地');
      assert.equal(s.drops.length, 1, '地上还剩那一件');
      assert.ok(res.left[0].reason.includes('满了'), res.left[0].reason);
    });
  });

  test('点击拾取走同一个判定：floorItemsAt 给出能不能捡 + 原因', () => {
    withProbe((id) => {
      const { s, u } = scene(id);
      s.drops = [{ x: 5, y: 5, fromType: itemDropFrom('d-passive') }];
      const list = floorItemsAt(s, u, 5, 5);
      assert.equal(list.length, 1);
      assert.equal(list[0].canPick, true);
      assert.equal(list[0].name, '验收·被动');
      /* 塞满 3 格 → 同一件变成不能捡 + 原因 */
      pickUpItemDrops(s, u);
      s.drops.push(
        { x: 5, y: 5, fromType: itemDropFrom('d-passive') },
        { x: 5, y: 5, fromType: itemDropFrom('d-passive') },
      );
      pickUpItemDrops(s, u);
      s.drops.push({ x: 5, y: 5, fromType: itemDropFrom('d-passive') });
      const list2 = floorItemsAt(s, u, 5, 5);
      assert.equal(list2[0].canPick, false);
      assert.ok(list2[0].reason.includes('满了'), list2[0].reason);
    });
  });

  test('使用（active）：点一次生效、占非移动动作；passive 不能 use:', () => {
    withProbe((id) => {
      const { s, u } = scene(id);
      s.drops = [
        { x: 5, y: 5, fromType: itemDropFrom('d-active') },
        { x: 5, y: 5, fromType: itemDropFrom('d-passive') },
      ];
      pickUpItemDrops(s, u);
      const active = itemsOf(u).find((it) => it.id === 'd-active');
      const passive = itemsOf(u).find((it) => it.id === 'd-passive');
      s.current = 'A';
      u.moved = false;
      u.acted = false;
      const act = applyAction(s, { type: 'UNIT_ACTION', unitId: u.id, actionId: useItemActionId(active.uid) });
      assert.ok(act.ok, act.ok ? '' : act.reason);
      const after = act.state.units.find((x) => x.id === u.id);
      assert.equal(itemsOf(after).find((it) => it.id === 'd-active').on, true, '点了才生效');
      assert.equal(after.acted, true, 'active 那一下占一次非移动动作');
      /* passive 的不能用 use: */
      const bad = applyAction(act.state, { type: 'UNIT_ACTION', unitId: u.id, actionId: useItemActionId(passive.uid) });
      assert.equal(bad.ok, false, 'passive 不用点');
    });
  });

  test('放下（drop）：不占行动、掉到脚下 drops（item:<id>），背包少一件', () => {
    withProbe((id) => {
      const { s, u } = scene(id);
      s.drops = [{ x: 5, y: 5, fromType: itemDropFrom('d-passive') }];
      pickUpItemDrops(s, u);
      const inst = itemsOf(u)[0];
      u.acted = false;
      const act = applyAction(s, { type: 'UNIT_ACTION', unitId: u.id, actionId: dropItemActionId(inst.uid) });
      assert.ok(act.ok, act.ok ? '' : act.reason);
      const after = act.state.units.find((x) => x.id === u.id);
      assert.equal(itemsOf(after).length, 0, '背包少一件');
      assert.equal(after.acted, false, '放下不占行动');
      assert.equal(after.moved, false);
      assert.equal(act.state.drops.length, 1);
      assert.equal(act.state.drops[0].fromType, itemDropFrom('d-passive'));
      assert.equal(act.state.drops[0].x, u.x);
      assert.equal(act.state.drops[0].y, u.y);
    });
  });

  test('死亡处理三档：drop 掉地上、destroy 销毁、unit 变单位', () => {
    withProbe((id) => {
      const { s, u } = scene(id);
      s.drops = [
        { x: 5, y: 5, fromType: itemDropFrom('d-passive') },
        { x: 5, y: 5, fromType: itemDropFrom('d-keep') },
        { x: 5, y: 5, fromType: itemDropFrom('d-unit') },
      ];
      pickUpItemDrops(s, u);
      assert.equal(itemsOf(u).length, 3);
      const unitsBefore = s.units.length;
      dropItemsOnDeath(s, u);
      /* drop 的东西掉在死者格子 */
      assert.equal(s.drops.length, 1, '只掉 drop 那一件；destroy 的没了、unit 的变成单位');
      assert.equal(s.drops[0].fromType, itemDropFrom('d-passive'));
      assert.equal(s.drops[0].x, 5);
      assert.equal(s.drops[0].y, 5);
      /* unit 的那件变成单位站在死者格子/紧邻 */
      assert.equal(s.units.length, unitsBefore + 1, '多出来一个单位');
      const born = s.units.find((x) => x.owner === u.owner && x.id !== u.id && x.type === 'militia' && x.hp > 0);
      assert.ok(born, '变成单位了（unitForm.type 的兵种）');
      /* destroy 的哪里都找不到 */
      assert.equal(s.drops.some((d) => d.fromType === itemDropFrom('d-keep')), false, 'destroy 的不掉地上');
    });
  });

  test('2026-12-21：普通对局（无 lootOwner）死亡也把身上物品过一遍放下逻辑 → drop 档落地上', () => {
    withProbe((id) => {
      const { s, u } = scene(id);
      s.lootOwner = undefined; // 普通对局
      s.drops = [
        { x: 5, y: 5, fromType: itemDropFrom('d-passive') },
        { x: 5, y: 5, fromType: itemDropFrom('d-keep') },
        { x: 5, y: 5, fromType: itemDropFrom('d-unit') },
      ];
      pickUpItemDrops(s, u);
      assert.equal(itemsOf(u).length, 3);
      dropItemsOnDeath(s, u);
      assert.equal(s.drops.some((d) => d.fromType === itemDropFrom('d-passive')), true, 'drop 档的落到地上（普通对局也一样）');
      assert.equal(s.drops.some((d) => d.fromType === itemDropFrom('d-keep')), false, 'destroy 档的销毁');
      assert.ok(s.units.some((x) => x !== u && x.type === 'militia'), 'unit 档的变成单位');
    });
  });

  test('装甲模块设成死后销毁：素体死掉，背上的模块一件都不掉', () => {
    const s = fresh({ expansionIds: ['armor-era7', 'pack-contemporary'], godMode: true });
    s.units = [];
    const anvil = place2(s, 'A', 'armor_anvil', 5, 5);
    place2(s, 'A', 'armor_dock', 6, 5);
    place2(s, 'A', 'armor_coal', 4, 5);
    s.players.A.gold = 2000;
    assert.ok(doMount(s, anvil.id, 'autocannon').ok);
    s.drops = [];
    dropItemsOnDeath(s, anvil);
    assert.equal(s.drops.length, 0, '模块掉不下来（onDropOnDeath: destroy）');
  });

  test('放下即销毁（onDrop: destroy）：不掉到地上，捡不回来，背包少一件', () => {
    withProbe((id) => {
      /* 再加一件「放下即销毁」的探针物品（和装甲模块同一档） */
      EXPANSIONS.push({
        id: `${id}-destroy`, name: '放下即销毁验收探针', summary: '', hooks: {},
        items: [{ id: 'd-drop-destroy', name: '验收·放下即销毁', summary: '', owner: `${id}-destroy`, slot: 'gear', activate: 'passive', visible: 'always', onDrop: 'destroy' }],
      });
      try {
        const { s, u } = scene(`${id}-destroy`);
        /* 直接把一件 onDrop:destroy 物品塞进背包 */
        const put = addItem(s, u, 'd-drop-destroy', { slot: 'gear' });
        assert.ok(typeof put !== 'string', '塞得进背包');
        const inst = itemsOf(u).find((it) => it.id === 'd-drop-destroy')!;
        const r = applyAction(s, { type: 'UNIT_ACTION', unitId: u.id, actionId: dropItemActionId(inst.uid) });
        assert.ok(r.ok, r.ok ? '' : r.reason);
        const after = r.state.units.find((x) => x.id === u.id)!;
        assert.equal(itemsOf(after).some((it) => it.id === 'd-drop-destroy'), false, '背包里那件没了');
        assert.equal(r.state.drops.some((d) => d.fromType === itemDropFrom('d-drop-destroy')), false, '不掉到地上（销毁）');
        /* 真的捡不回来了：脚下再拾取也捡不到 */
        const back = pickUpItemDrops(r.state, after);
        assert.equal(back.picked.length, 0, '销毁后捡不回来');
      } finally {
        const at = EXPANSIONS.findIndex((e) => e.id === `${id}-destroy`);
        if (at >= 0) EXPANSIONS.splice(at, 1);
      }
    });
  });

  test('点格子拾取（pickUpFloorItemAt）：任一己方单位能装就捡起来；镜头/图不对不捡', () => {
    withProbe((id) => {
      const { s, u } = scene(id);
      s.drops = [
        { x: u.x, y: u.y, board: 'earth', fromType: itemDropFrom('d-passive') },
        { x: u.x + 3, y: u.y, board: 'earth', fromType: itemDropFrom('d-passive') }, // 别格的不捡
      ];
      const r = pickUpFloorItemAt(s, 'A', 'earth', u.x, u.y, 0);
      assert.ok(r.ok, r.ok ? '' : r.reason);
      assert.equal(itemsOf(s.units.find((x) => x.id === u.id)!).some((it) => it.id === 'd-passive'), true, '物品进到了能装的单位');
      assert.equal(s.drops!.length, 1, '只拿掉这一格的；别格的还在');
      /* 2026-12-21 用户：必须有一个己方单位**站在这一格上**才让捡——空格子不能捡 */
      const away = s.drops![0]!;
      const r2 = pickUpFloorItemAt(s, 'A', 'earth', away.x, away.y, 0);
      assert.equal(r2.ok, false, '那一格没有己方单位 → 不能捡');
      assert.equal(s.drops!.length, 1, '没捡起来，东西还在原地');
    });
  });

  test('放下后再捡回来：drop → pickUp 回到背包（往返不丢）', () => {
    withProbe((id) => {
      const { s, u } = scene(id);
      s.drops = [{ x: 5, y: 5, fromType: itemDropFrom('d-passive') }];
      pickUpItemDrops(s, u);
      const inst = itemsOf(u)[0];
      assert.equal(dropItemAction(s, u, inst.uid), null);
      assert.equal(itemsOf(u).length, 0);
      const back = pickUpItemDrops(s, u);
      assert.equal(back.picked.length, 1);
      assert.equal(itemsOf(u)[0].id, 'd-passive');
    });
  });
}
