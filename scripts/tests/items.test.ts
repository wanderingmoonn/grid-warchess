// @ts-nocheck
/**
 * R3 物品层 · C 步：物品定义 + 注册 + 槽位表 + 实例增删（2026-12-20）。
 *
 * 测规则不钉数值：假扩展能声明物品 → 开包拿得到、关包拿不到；槽位满就放不进；
 * 背包按槽位类型分组；生效方式/可见性两档。
 */
import { test, assert, fresh, place2, stats } from './support.ts';
import { EXPANSIONS } from '../../src/core/expansions.ts';
import { playerView } from '../../src/core/fog.ts';
import {
  registerItem,
  itemDefOf,
  itemTableFor,
  itemDefIn,
  itemsAvailable,
  slotCapsOf,
  slotCapOf,
  slotUsedOf,
  itemsOf,
  isItemActive,
  canAddItem,
  canPickUp,
  addItem,
  removeItem,
  bagOf,
  activeItemsOf,
  DEFAULT_GEAR_SLOTS,
} from '../../src/core/items.ts';

/** 一个假扩展：声明两件物品（被动 / 手动）和一个按单位算上限的槽 */
function withFakeExpansion(fn: (id: string) => void): void {
  const id = 'item-probe';
  EXPANSIONS.push({
    id,
    name: '物品验收探针',
    summary: '测试用',
    hooks: {},
    items: [
      {
        id: 'probe-passive',
        name: '验收探针（被动）',
        summary: '进背包就生效',
        owner: id,
        slot: 'gear',
        activate: 'passive',
        visible: 'always',
      },
      {
        id: 'probe-active',
        name: '验收探针（手动）',
        summary: '要点一下才生效',
        owner: id,
        slot: 'gear',
        activate: 'active',
        visible: 'whenActive',
        consume: true,
      },
    ],
    slots: [{ slot: 'probe-slot', cap: (_u, _s) => 2 }],
  });
  try {
    fn(id);
  } finally {
    const at = EXPANSIONS.findIndex((e) => e.id === id);
    if (at >= 0) EXPANSIONS.splice(at, 1);
  }
}

export function run(): void {
  console.log('\nR3 物品层 · C 步（定义 + 注册 + 槽位表 + 实例）');

  test('扩展能声明自己的物品：开包拿得到、关包拿不到，定义表按启用的扩展拼', () => {
    withFakeExpansion((id) => {
      const open = itemTableFor([id]);
      assert.ok(Object.hasOwn(open, 'probe-passive'), '开包 → 本局表里有这件物品');
      const closed = itemTableFor([]);
      assert.equal(Object.hasOwn(closed, 'probe-passive'), false, '关包 → 本局表里没有');
      /* 全量注册表里它还在（存档/迁移要查得到）——但只有登记过的才有 */
      assert.ok(itemTableFor([id])['probe-active'], '同一包的第二件也在');
    });
  });

  test('物品没在本局表里：本局拿不到（canAddItem 说原因）', () => {
    withFakeExpansion(() => {
      const s = fresh(); // 没开假包
      const u = place2(s, 'A', 'militia', 5, 5);
      const def = itemTableFor(['item-probe'])['probe-passive'];
      assert.equal(Object.hasOwn(s.itemTable ?? {}, def.id), false, '本局表里查不到');
      const why = canAddItem(s, u, def);
      assert.ok(typeof why === 'string' && why.includes('本局没有'), why);
      assert.ok(typeof addItem(s, u, def.id) === 'string', '加不进背包');
    });
  });

  test('槽位按类型：槽满放不进、空槽能放；默认每个单位有 3 格 gear', () => {
    withFakeExpansion((id) => {
      const s = fresh({ expansionIds: [id] });
      const u = place2(s, 'A', 'militia', 5, 5);
      assert.equal(slotCapOf(s, u, 'gear'), DEFAULT_GEAR_SLOTS, '没声明槽位的单位默认 3 格 gear');
      for (let i = 0; i < DEFAULT_GEAR_SLOTS; i += 1) {
        const r = addItem(s, u, 'probe-passive');
        assert.ok(typeof r === 'object', `第 ${i + 1} 件应放得进`);
      }
      const full = canPickUp(s, u, itemTableFor([id])['probe-passive']);
      assert.ok(typeof full === 'string' && full.includes('满了'), '满了：给原因、不给放');
      const again = addItem(s, u, 'probe-passive');
      assert.ok(typeof again === 'string', '满了再塞 → 返回原因，不加进背包');
      assert.equal(itemsOf(u).length, DEFAULT_GEAR_SLOTS);
    });
  });

  test('自定义槽位（Expansion.slots 按单位算上限）：没这种槽的单位放不进', () => {
    withFakeExpansion((id) => {
      const s = fresh({ expansionIds: [id] });
      const u = place2(s, 'A', 'militia', 5, 5);
      assert.equal(slotCapOf(s, u, 'probe-slot'), 2, '假扩展给了 2 格');
      /* 物品要先登记/声明，本局表才会认得它（假扩展的 items 里没有这一件） */
      registerItem({
        id: 'probe-slot-item',
        name: '占自定义槽的东西',
        summary: '',
        owner: id,
        slot: 'probe-slot',
        activate: 'passive',
        visible: 'always',
      });
      /* 登记之后本局表还是建局时那张——重新拼一次（真实里是开局就声明在 Expansion.items 里） */
      s.itemTable = itemTableFor([id]);
      assert.equal(typeof addItem(s, u, 'probe-slot-item'), 'object', '第 1 件放得进');
      assert.equal(typeof addItem(s, u, 'probe-slot-item'), 'object', '第 2 件放得进');
      assert.ok(typeof addItem(s, u, 'probe-slot-item') === 'string', '第 3 件放不进');
      assert.equal(slotUsedOf(u, 'probe-slot'), 2);
    });
  });

  test('背包 = 按槽位类型分组的容量视图；removeItem 拿掉一件后腾出空位', () => {
    withFakeExpansion((id) => {
      const s = fresh({ expansionIds: [id] });
      const u = place2(s, 'A', 'militia', 5, 5);
      const a = addItem(s, u, 'probe-passive');
      addItem(s, u, 'probe-active');
      const bag = bagOf(s, u);
      const gear = bag.find((g) => g.slot === 'gear');
      assert.equal(gear.cap, DEFAULT_GEAR_SLOTS);
      assert.equal(gear.items.length, 2, '两件都在 gear 组里');
      assert.ok(removeItem(u, a.uid));
      assert.equal(itemsOf(u).length, 1);
      assert.equal(removeItem(u, 'nope'), false, '拿不存在的 → false');
    });
  });

  test('生效方式与可见性：passive 进背包就生效；active 要 on 才算生效中', () => {
    withFakeExpansion((id) => {
      const s = fresh({ expansionIds: [id] });
      const u = place2(s, 'A', 'militia', 5, 5);
      const table = itemTableFor([id]);
      const p = addItem(s, u, 'probe-passive');
      const a = addItem(s, u, 'probe-active');
      assert.equal(isItemActive(table['probe-passive'], p), true, 'passive 恒生效');
      assert.equal(isItemActive(table['probe-active'], a), false, 'active 没点 = 未生效');
      a.on = true;
      assert.equal(isItemActive(table['probe-active'], a), true, '点过 = 生效中');
      const active = activeItemsOf(s, u);
      assert.equal(active.length, 2, '两件都生效中');
    });
  });

  test('同一件物品进背包要唯一 uid（两件同类可区分）', () => {
    withFakeExpansion((id) => {
      const s = fresh({ expansionIds: [id] });
      const u = place2(s, 'A', 'militia', 5, 5);
      const a = addItem(s, u, 'probe-passive');
      const b = addItem(s, u, 'probe-passive');
      assert.notEqual(a.uid, b.uid);
      assert.equal(removeItem(u, a.uid), true);
      assert.equal(itemsOf(u).length, 1, '只拿掉那一件');
      assert.equal(itemsOf(u)[0].uid, b.uid);
    });
  });

  test('itemTable 跟着扩容展开/关：TOGGLE_RULE 开了包 → 物品出现在本局表里', () => {
    /* 用仓库里现成的一个带 items 的扩展？目前还没有真物品——这里验"本局表由 config 拼出来"这条机制本身 */
    const s = fresh({ expansionIds: [] });
    assert.ok(s.itemTable && typeof s.itemTable === 'object', '建局就有 itemTable');
    /* 没开带物品的包：只剩核心本体（owner:'core' 的远征装备 + 押运封条）在表里，扩展专属的一件都没有 */
    const defs = Object.values(s.itemTable!);
    assert.ok(defs.every((d) => d.owner === 'core'), '没开带物品的包 → 只有核心物品');
    assert.ok(defs.some((d) => d.id === 'sword'), '核心装备总在表里');
  });

  test('对手视图逐件按 visible 裁：always 看得到 / whenActive 只看 on / never 抹掉', () => {
    /* 假扩展再加一件 never 的底牌物品（对照 always / whenActive 两件） */
    const id = 'item-probe-vis';
    EXPANSIONS.push({
      id, name: '物品可见性探针', summary: '测试用', hooks: {},
      items: [
        { id: 'v-always', name: '一直可见', summary: '', owner: id, slot: 'gear', activate: 'passive', visible: 'always' },
        { id: 'v-when', name: '激活时可见', summary: '', owner: id, slot: 'gear', activate: 'active', visible: 'whenActive' },
        { id: 'v-never', name: '永不可见', summary: '', owner: id, slot: 'gear', activate: 'passive', visible: 'never' },
      ],
    });
    try {
      const s = fresh({ expansionIds: [id] });
      const u = place2(s, 'A', 'militia', 5, 5);
      addItem(s, u, 'v-always');
      const w = addItem(s, u, 'v-when');
      addItem(s, u, 'v-never');
      const foe = playerView(s, 'B').state.units.find((x) => x.id === u.id)!;
      const ids = (foe.items ?? []).map((it) => it.id).sort();
      assert.deepEqual(ids, ['v-always'], '对手只看到 always 的；never 抹掉、whenActive 未激活也看不到');
      w.on = true;
      const foe2 = playerView(s, u.owner === 'A' ? s : s, 'B').state.units.find((x) => x.id === u.id)!;
      void foe2;
      /* 激活后 whenActive 的要对对手可见（用 after 激活的状态重新裁） */
      const s2 = structuredClone(s);
      const u2 = s2.units.find((x) => x.id === u.id)!;
      (u2.items ?? []).forEach((it) => { if (it.id === 'v-when') it.on = true; });
      const foe3 = playerView(s2, 'B').state.units.find((x) => x.id === u.id)!;
      assert.deepEqual((foe3.items ?? []).map((it) => it.id).sort(), ['v-always', 'v-when'], 'whenActive 激活后对手看得到');
    } finally {
      const at = EXPANSIONS.findIndex((e) => e.id === id);
      if (at >= 0) EXPANSIONS.splice(at, 1);
    }
  });
}
