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
import { abilityApi, isHiddenFrom } from '../../src/core/rules.ts';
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
  itemActiveAbilityIdsOf,
  SLOT_ANOMALY,
  DEFAULT_GEAR_SLOTS,
} from '../../src/core/items.ts';
import { CONTAINMENT_MODULES, assembleContainment } from '../../src/core/containment/index.ts';
import { unfieldedContainmentOf } from '../../src/core/containment/spiral-road/index.ts';
import { BAGUETTE } from '../../src/core/containment/baguette/index.ts';
import { OMNIPOTENT_POTION } from '../../src/core/containment/potion/index.ts';
import { useItemAction, dropItemAction } from '../../src/core/item-actions.ts';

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

  /* ── A 步：物品层地基 ───────────────────── */

  test('不占槽的物品（slot: anomaly）：槽满也放得进，不挤 gear 的 3 格，开着收容包的单位都有这类槽', () => {
    const id = 'item-probe-anomaly';
    EXPANSIONS.push({
      id, name: '收容物物品探针', summary: '测试用', hooks: {},
      items: [
        { id: 'anomaly-item', name: '不占槽的东西', summary: '', owner: id, slot: SLOT_ANOMALY, activate: 'passive', visible: 'always' },
        { id: 'gear-item', name: '占 gear 的东西', summary: '', owner: id, slot: 'gear', activate: 'passive', visible: 'always' },
      ],
    });
    try {
      const s = fresh({ expansionIds: [id, 'containment'] });
      const u = place2(s, 'A', 'militia', 5, 5);
      /* 先把 gear 塞满（3 格）——不占槽的东西照样放得进 */
      for (let i = 0; i < DEFAULT_GEAR_SLOTS; i += 1) assert.equal(typeof addItem(s, u, 'gear-item'), 'object');
      assert.ok(typeof canAddItem(s, u, s.itemTable['gear-item']) === 'string', 'gear 已满');
      assert.equal(canAddItem(s, u, s.itemTable['anomaly-item']), null, '不占槽的物品不受 gear 满的影响');
      assert.equal(typeof addItem(s, u, 'anomaly-item'), 'object', '槽满也能放得进');
      assert.equal(typeof addItem(s, u, 'anomaly-item'), 'object', '放几件都行（不设上限）');
      assert.equal(slotUsedOf(u, 'gear'), DEFAULT_GEAR_SLOTS, '不占槽的不算进 gear');
      assert.equal(slotUsedOf(u, SLOT_ANOMALY), 2, '它们自己那组数得到');
      /* 背包按槽位分组：单独成「收容物」一组 */
      const bag = bagOf(s, u);
      const group = bag.find((g) => g.slot === SLOT_ANOMALY);
      assert.ok(group && group.items.length === 2, '收容物物品单独成组');
      assert.equal(slotCapOf(s, u, SLOT_ANOMALY), Number.POSITIVE_INFINITY, '这类槽没有上限');
    } finally {
      const at = EXPANSIONS.findIndex((e) => e.id === id);
      if (at >= 0) EXPANSIONS.splice(at, 1);
    }
  });

  test('没开收容包时背包没有收容物槽；开着的对局才有', () => {
    /* 2027-01-01 玩家反馈：没开扩展包，背包里还挂着空的「收容物」槽，看着很怪 */
    const off = fresh({ expansionIds: [] });
    const u1 = place2(off, 'A', 'militia', 5, 5);
    assert.ok(!bagOf(off, u1).some((g) => g.slot === SLOT_ANOMALY), '没开收容包不出现收容物槽');
    const on = fresh({ expansionIds: ['containment'] });
    const u2 = place2(on, 'A', 'militia', 5, 5);
    assert.ok(bagOf(on, u2).some((g) => g.slot === SLOT_ANOMALY), '开了收容包才有收容物槽');
  });

  test('物品的 traits 沙盒：和兵种/地形同一个写法，组装时原样带出来；写 containment:anomaly 的物品在未进场扫描里按 anomaly id 归并', () => {
    /* assembleContainment 只拼「每件的独立零件」——traits 是定义自己的字段，拼完仍在 */
    const fakeItem = {
      id: 'merge-item', name: '归并探针', summary: '', owner: 'containment', slot: SLOT_ANOMALY,
      activate: 'passive' as const, visible: 'always' as const, traits: { 'containment:anomaly': 'merge-anomaly' },
    };
    const pick = assembleContainment([{ units: [], items: [fakeItem] }]);
    assert.equal(pick.items[0].traits?.['containment:anomaly'], 'merge-anomaly', 'traits 跟着物品定义一起带出来');
    /* 真收容包里挂上这只假物品（模块清单是可导出、可临时改的），跑真正的未进场扫描 */
    CONTAINMENT_MODULES.push({ units: [], items: [fakeItem] });
    try {
      const s = fresh({ expansionIds: ['containment'], holdWinner: true });
      s.cities = [];
      s.units = [];
      const un = unfieldedContainmentOf(s);
      const entry = un.find((c) => c.forms?.some((f) => f.kind === 'item' && f.id === 'merge-item'));
      assert.ok(entry, '候选清单里出现这个物品形态');
      assert.equal(entry!.id, 'merge-anomaly', '归并键用 traits 里写的 anomaly id，不是物品 id');
      assert.equal(entry!.forms!.filter((f) => f.kind === 'item').length, 1, '同一个物品只列一次');
    } finally {
      const i = CONTAINMENT_MODULES.findIndex((m) => (m.items ?? []).some((it) => it.id === 'merge-item'));
      if (i >= 0) CONTAINMENT_MODULES.splice(i, 1);
    }
  });

  test('物品挂的能力（`ItemDef.ability`）：生效中物品的那条能力算进单位能力表；拿掉 / 没生效 → 不在表里', () => {
    const id = 'item-probe-grant';
    const ctx = fresh({ expansionIds: [id] });
    /* 能力注册表在模块加载时就定了（`abilityById` 只认 `EXPANSIONS` 里当时的能力）→ 用真实能力
     * 「潜行」（stealth）当被挂的那条（不新造能力 id，测试才查得到）。 */
    EXPANSIONS.push({
      id, name: '物品挂能力探针', summary: '测试用',
      hooks: {},
      items: [
        {
          id: 'grant-item', name: '带能力的物品', summary: '', owner: id, slot: SLOT_ANOMALY,
          activate: 'passive', visible: 'always', ability: 'stealth',
        },
        {
          id: 'grant-active-item', name: '点了才给能力的物品', summary: '', owner: id, slot: SLOT_ANOMALY,
          activate: 'active', visible: 'always', ability: 'stealth',
        },
      ],
    });
    try {
      const s = fresh({ expansionIds: [id, 'containment'] });
      const u = place2(s, 'A', 'militia', 5, 5);
      assert.equal(abilityApi.hasAbility(s, u, 'stealth'), false, '背包里没有 → 没有能力');
      const inst = addItem(s, u, 'grant-item');
      assert.equal(abilityApi.hasAbility(s, u, 'stealth'), true, '装上（生效中）→ 拥有这条能力');
      assert.ok(itemActiveAbilityIdsOf(s, u).includes('stealth'), '「生效中的物品挂了哪些能力」列得出来');
      /* 主动物品：没点之前不算生效 */
      removeItem(u, inst.uid, s);
      const act = addItem(s, u, 'grant-active-item');
      assert.equal(abilityApi.hasAbility(s, u, 'stealth'), false, '主动物品没激活 → 没能力');
      act.on = true;
      assert.equal(abilityApi.hasAbility(s, u, 'stealth'), true, '激活后 → 有');
      /* 拿掉物品 → 能力跟着没了 */
      removeItem(u, act.uid, s);
      assert.equal(abilityApi.hasAbility(s, u, 'stealth'), false, '拿掉物品 → 能力消失');
      void ctx;
    } finally {
      const at = EXPANSIONS.findIndex((e) => e.id === id);
      if (at >= 0) EXPANSIONS.splice(at, 1);
    }
  });

  test('物品授予的能力走的是单位能力主查询：装上带「隐匿」钩子的物品 → 规则层真的按「藏起来了」处理（拿掉就现形）', () => {
    /* 能力注册表（`byId`）在模块加载时就定了，之后再往 EXPANSIONS 里 push 的能力不会被它看到——
     * 所以这里借一个真实存在的带 `hidden` 钩子的能力（潜行），把它挂到物品上验证：
     * 兵种自带 vs 物品授予，走的是同一条 `abilitiesOf` 主查询。 */
    const id = 'item-probe-grant-hook';
    EXPANSIONS.push({
      id, name: '物品授予能力钩子探针', summary: '测试用', hooks: {},
      items: [{
        id: 'grant-hidden-item', name: '带隐匿能力的物品', summary: '', owner: id, slot: SLOT_ANOMALY,
        activate: 'passive', visible: 'always', ability: 'stealth',
      }],
    });
    try {
      const s = fresh({ expansionIds: [id, 'containment'], fog: true });
      /* 挑一个不带隐身能力的兵，放在林子上（stealth 的成立条件是站在森林/丘陵上）
       * ——`fresh` 的 clearDecor 把森林全刷成平原了，这里手动铺一格。 */
      assert.ok(s.tiles.every((t) => t.terrain !== 'forest'), 'clearDecor 后没有森林');
      s.tiles[5 * s.w + 5].terrain = 'forest';
      const u = place2(s, 'A', 'militia', 5, 5);
      assert.equal(isHiddenFrom(s, u, 'B'), false, '没装物品 → 看得见');
      const inst = addItem(s, u, 'grant-hidden-item');
      assert.equal(isHiddenFrom(s, u, 'B'), true, '装上物品（生效中）→ 规则层问到了它授予的能力：藏起来了');
      removeItem(u, inst.uid);
      assert.equal(isHiddenFrom(s, u, 'B'), false, '拿掉物品 → 能力消失、又现形');
    } finally {
      const at = EXPANSIONS.findIndex((e) => e.id === id);
      if (at >= 0) EXPANSIONS.splice(at, 1);
    }
  });

  /* ── 物品能力的 4 个钩子（onEquip / onUnequip / onUse / canUse）── */

  test('物品能力的 onEquip 只在**第一次生效**触发一次（法棍）；onUnequip 在放下 / 拿走时触发、再去掉', () => {
    const s = fresh({ expansionIds: ['containment'], holdWinner: true });
    s.cities = []; s.units = []; s.drops = [];
    const u = place2(s, 'A', 'militia', 5, 5);
    assert.equal(u.custom?.['baguette:equipped'], undefined, '没装备时没有记号');
    const inst = addItem(s, u, BAGUETTE);
    assert.equal(u.custom?.['baguette:equipped'], inst.uid, 'onEquip 在物品第一次生效时触发（记账）');
    /* 再放一件同种（另一件）也触发；但同一件不再触发（幂等） */
    const inst2 = addItem(s, u, BAGUETTE);
    assert.equal(u.custom?.['baguette:equipped'], inst2.uid, '另一件再次装备 → 再触发（记账换成它）');
    dropItemAction(s, u, inst2.uid);
    assert.equal(u.custom?.['baguette:equipped'], undefined, '放下（不再生效）→ onUnequip 触发、记号去掉');
    assert.equal(typeof inst !== 'string' && itemsOf(u).some((it) => it.uid === inst.uid), true, '另一件还在背包里');
  });

  test('物品能力的 onUse / canUse：药瓶走的是能力的 onUse（清负面+回满）与 canUse（满血无状态拒绝）', () => {
    const s = fresh({ expansionIds: ['containment'], holdWinner: true });
    s.cities = []; s.units = []; s.drops = [];
    const u = place2(s, 'A', 'militia', 5, 5);
    const inst = addItem(s, u, OMNIPOTENT_POTION);
    /* 满血且无负面 → canUse 拒绝 */
    assert.ok(typeof useItemAction(s, u, inst.uid) === 'string', '满血无负面 → canUse 说用不上');
    /* 有负面 → onUse 清掉 + 回满 */
    u.hp = 1; u.status = { slow: 2 };
    assert.equal(useItemAction(s, u, inst.uid), null, '有负面时能用');
    assert.equal(u.hp >= 5, true, '生命回满');
    assert.equal(u.status?.slow ?? 0, 0, '负面状态清掉');
  });
}

