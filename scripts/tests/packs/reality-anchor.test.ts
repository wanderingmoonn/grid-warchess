// @ts-nocheck
/**
 * 第 18 只收容物「现实稳定锚」（建筑物，2026-12-23 第二批）的规则用例。
 *
 * 规则（作者 2026-12-23）：
 *   · 建筑「现实稳定锚」：被打死 → **废墟**（中立 `owner=null`，走上去可重建）；光环深度 100、半径 2；
 *   · 能力「现实稳定光环」：光环内所有**信息深度 >0 且 <100** 的机制被**无效化**（深度 0 的普通影响照常）；
 *   · 物品「单兵现实稳定锚」：携带者获得半径 1 的同款光环；
 *   · 技能「装车」：原地变「可移动现实稳定锚」单位（移动 3、陆地、光环半径 1）；
 *     可移动形态也能变回「现实稳定锚」建筑。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/packs/reality-anchor.test.ts`
 */
import { test, assert, stats, fresh, place2 } from '../support.ts';
import { abilityApi, applyAction, refreshMemory, applyUnitAiAction } from '../../../src/core/rules.ts';
import { addItem } from '../../../src/core/items.ts';
import { CONTAINMENT } from '../../../src/core/containment/index.ts';
import {
  REALITY_ANCHOR, REALITY_ANCHOR_CART, PERSONAL_ANCHOR, ANCHOR_ACT_PACK, ANCHOR_ACT_UNPACK,
  ANCHOR_RUINED_KEY, ANCHOR_SEAT_KEY, REALITY_ANCHOR_DEF, REALITY_ANCHOR_CART_DEF,
  isAnchorBuilding, isAnchorCart, isAnchorRuined, inRealityAnchorAura, ANCHOR_AURA_DEPTH,
  ANCHOR_ACT_UPGRADE, anchorDepthOf, anchorItemDepthOf, anchorUpgradeCost,
} from '../../../src/core/containment/reality-anchor/index.ts';
import { POWER_ARMOR } from '../../../src/core/containment/power-armor/index.ts';
import { BAGUETTE } from '../../../src/core/containment/baguette/index.ts';

function flat() {
  const s = fresh({ expansionIds: ['containment'], holdWinner: true });
  for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
  s.cities = [];
  for (const t of s.tiles) t.cityId = null;
  s.units = [];
  s.drops = [];
  s.current = 'A';
  refreshMemory(s);
  return s;
}

function placeAnchor(s, owner = ANCHOR_SEAT_KEY, x = 8, y = 8) {
  const u = place2(s, owner, REALITY_ANCHOR, x, y);
  u.custom = { ...(u.custom ?? {}), 'containment:seat': owner };
  return u;
}

export function run() {
  console.log('\n收容 · 现实稳定锚（建筑物）');

  test('开包：建筑/可移动/物品三种形态都在；光环深度 100', () => {
    const s = flat();
    assert.ok(s.unitTypes[REALITY_ANCHOR], '建筑形态在');
    assert.ok(s.unitTypes[REALITY_ANCHOR_CART], '可移动形态在');
    assert.ok(s.itemTable[PERSONAL_ANCHOR], '单兵物品在');
    assert.equal(ANCHOR_AURA_DEPTH, 100, '光环深度 100');
    assert.equal(REALITY_ANCHOR_DEF.move, 0, '建筑不会动');
    assert.equal(REALITY_ANCHOR_CART_DEF.move, 3, '可移动形态移动力 3');
  });

  test('光环：半径 2 内单位在光环里；半径外不在', () => {
    const s = flat();
    const a = placeAnchor(s, ANCHOR_SEAT_KEY, 8, 8);
    const near = place2(s, 'A', 'militia', 10, 8); // 距 8,8 为 2
    const far = place2(s, 'A', 'militia', 11, 8); // 距 3
    assert.equal(inRealityAnchorAura(s, near), true, '距离 2 在光环内');
    assert.equal(inRealityAnchorAura(s, far), false, '距离 3 在光环外');
  });

  test('光环内：深度 (0,100) 的机制被无效化（如腐烂 7 的伤害 → 0 血）', () => {
    const s = flat();
    const a = placeAnchor(s, ANCHOR_SEAT_KEY, 8, 8);
    const u = place2(s, 'A', 'militia', 9, 8); // 距 1 在光环内
    const before = u.hp;
    /* 腐烂 7 的来源能力：用一条深度 7 的能力来模拟（现实里腐烂的 sourceAbility = possession-mask-rot 深度 7） */
    abilityApi.hurt(s, u, 10, { attrition: false, sourceAbility: 'possession-mask-rot' });
    assert.equal(u.hp, before, '深度 7 在 (0,100) 内 → 无效化（不掉血）');
  });

  test('光环内：深度 0 的普通影响照常（普通攻击照常掉血）', () => {
    const s = flat();
    const a = placeAnchor(s, ANCHOR_SEAT_KEY, 8, 8);
    const u = place2(s, 'A', 'militia', 9, 8);
    const foe = place2(s, 'B', 'militia', 10, 8);
    const before = u.hp;
    abilityApi.hurt(s, u, 10, { source: foe }); // 普通攻击：深度 0
    assert.equal(u.hp, before - 10, '深度 0 照常掉血');
  });

  test('光环内：深度 ≥ 100 的机制不无效化（法棍 101 照常生效）', () => {
    const s = flat();
    const a = placeAnchor(s, ANCHOR_SEAT_KEY, 8, 8);
    const u = place2(s, 'A', 'militia', 9, 8);
    const foe = place2(s, 'B', 'militia', 10, 8);
    addItem(s, foe, BAGUETTE);
    const before = u.hp;
    abilityApi.hurt(s, u, 25, { source: foe });
    assert.equal(u.hp, before - 25, '法棍 101 ≥ 100 → 照常掉 25');
  });

  test('单兵现实稳定锚：携带者获得半径 1 的光环（近的挡、远的不管）', () => {
    const s = flat();
    const holder = place2(s, 'A', 'militia', 8, 8);
    addItem(s, holder, PERSONAL_ANCHOR);
    const near = place2(s, 'A', 'militia', 8, 9); // 距持有者 1
    const far = place2(s, 'A', 'militia', 8, 11); // 距 3
    const b1 = near.hp, b2 = far.hp;
    abilityApi.hurt(s, near, 10, { sourceAbility: 'possession-mask-rot' });
    abilityApi.hurt(s, far, 10, { sourceAbility: 'possession-mask-rot' });
    assert.equal(near.hp, b1, '半径 1 内：深度 7 被无效化');
    assert.equal(far.hp, b2 - 10, '半径外：照常掉 10');
  });

  test('被打死 → 废墟（中立 owner=null + hp=0 + 标记），不删除单位', () => {
    const s = flat();
    const a = placeAnchor(s, ANCHOR_SEAT_KEY, 8, 8);
    /* 致命伤害：打掉它 */
    abilityApi.hurt(s, a, 9999);
    const still = s.units.find((u) => u.id === a.id);
    assert.ok(still, '单位还在（没被删）');
    assert.equal(isAnchorRuined(still), true, '变成废墟');
    assert.equal(still.owner, '', '中立：owner = 空串（不是任何席位）');
    assert.equal(still.hp, 0, '废墟 hp = 0');
  });

  test('被「普通攻击」打死也变废墟、不被删掉（攻击流程随后那句 killUnit 不许把它抹掉）', () => {
    const s = flat();
    const a = place2(s, 'A', REALITY_ANCHOR, 8, 8);
    a.owner = 'A';
    a.hp = 5; // 一下就能打死
    const k = place2(s, 'B', 'militia', 9, 8); // 紧邻（看得见）
    k.moved = false;
    k.acted = false;
    s.current = 'B';
    const r = applyAction(s, { type: 'ATTACK', unitId: k.id, targetId: a.id });
    assert.equal(r.ok, true, r.ok ? '' : r.reason);
    const still = r.state.units.find((u) => u.id === a.id);
    assert.ok(still, '攻击打死后单位还在（没被删）');
    assert.equal(isAnchorRuined(still), true, '变成废墟');
    assert.equal(still.hp, 0, '废墟 hp = 0');
  });

  test('生成单位前的信息深度裁决：光环覆盖的格子上，深度低于光环(100)的生成被无效化', () => {
    const s = flat();
    placeAnchor(s, ANCHOR_SEAT_KEY, 8, 8); // 光环半径 2
    const n0 = s.units.length;
    /* ① 光环内（距 2）：来源深度 99（破晓之光）→ 99 < 100 → 无效化（不生成） */
    abilityApi.spawn(s, 'A', 'militia', 10, 8, undefined, 'internal', 'dawn-time-strike');
    assert.equal(s.units.length, n0, '光环内深度 99 的生成被无效化');
    /* ② 光环外（距 3）：照样生成 */
    abilityApi.spawn(s, 'A', 'militia', 11, 8, undefined, 'internal', 'dawn-time-strike');
    assert.equal(s.units.length, n0 + 1, '光环外照样生成');
    /* ③ 光环内深度 0（普通生成）照常：稳定锚只挡 (0,100) */
    abilityApi.spawn(s, 'A', 'militia', 9, 8);
    assert.equal(s.units.length, n0 + 2, '光环内深度 0 的普通生成照常');
  });

  test('生成物品前的信息深度裁决：光环覆盖的格子上，深度 (0,100) 的物品放不下来、深度 0 照常', () => {
    const s = flat();
    placeAnchor(s, ANCHOR_SEAT_KEY, 8, 8); // 光环半径 2
    s.drops = [];
    /* ① 光环内（距 2）+ 来源深度 42（资料卷持有者）→ 放不下来 */
    assert.equal(abilityApi.spawnItem(s, 10, 8, undefined, 'item:dossier', { sourceAbility: 'dossier-holder' }), false, '光环内深度 42 的物品被无效化');
    assert.equal((s.drops ?? []).length, 0, '没写进 drops');
    /* ② 光环外（距 3）→ 放得下 */
    assert.equal(abilityApi.spawnItem(s, 11, 8, undefined, 'item:dossier', { sourceAbility: 'dossier-holder' }), true, '光环外照样放下');
    assert.equal((s.drops ?? []).length, 1, '写进 drops');
    /* ③ 光环内深度 0（普通掉落，不传来源）照常 */
    assert.equal(abilityApi.spawnItem(s, 9, 8, undefined, 'item:dossier'), true, '光环内深度 0 照常');
    assert.equal((s.drops ?? []).length, 2, '普通掉落照常');
  });

  test('废墟上走上去 → 重建：变回建筑、归重建者', () => {
    const s = flat();
    const a = placeAnchor(s, ANCHOR_SEAT_KEY, 8, 8);
    abilityApi.hurt(s, a, 9999);
    const mover = place2(s, 'A', 'militia', 7, 8);
    const r = applyAction(s, { type: 'MOVE', unitId: mover.id, x: 8, y: 8 });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const back = r.state.units.find((u) => u.id === a.id);
    assert.equal(isAnchorRuined(back), false, '不再是废墟');
    assert.equal(back.owner, 'A', '归重建者 A');
    assert.ok(back.hp > 0, '回满血');
  });

  test('装车：建筑变「可移动现实稳定锚」（移动 3、陆地、光环半径 1）', () => {
    const s = flat();
    const a = placeAnchor(s, 'A', 8, 8);
    const r = applyAction(s, { type: 'UNIT_ACTION', unitId: a.id, actionId: ANCHOR_ACT_PACK });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const cart = r.state.units.find((u) => u.id === a.id);
    assert.equal(cart.type, REALITY_ANCHOR_CART, '变成可移动形态');
    assert.equal(cart.x, 8, '原地（x 不变）');
    assert.equal(cart.y, 8, '原地（y 不变）');
    /* 光环半径变 1：距离 2 的不再在光环内 */
    const far2 = place2(r.state, 'A', 'militia', 10, 8);
    assert.equal(inRealityAnchorAura(r.state, far2), false, '可移动形态光环半径 1：距离 2 不在内');
  });

  test('现实稳定锚进场不带自己的阵营：归「离它最近的非收容物阵营的单位或城市」', () => {
    const s = flat();
    /* 两形态都不写 seat（没有自己的收容物阵营） */
    assert.equal(REALITY_ANCHOR_DEF.seat, undefined, '建筑兵种没有 seat');
    assert.equal(REALITY_ANCHOR_CART_DEF.seat, undefined, '可移动形态兵种没有 seat');
    assert.equal(REALITY_ANCHOR_DEF.aiProfile, undefined, '建筑不做单兵 AI 接管');
    assert.equal(REALITY_ANCHOR_CART_DEF.aiProfile, undefined, '可移动形态不做单兵 AI 接管');
    /* A 的兵在 (2,2)，B 的兵在 (10,2)；A 放的锚落在 (9,2) → 离 B 更近 → 归 B */
    place2(s, 'A', 'militia', 2, 2);
    place2(s, 'B', 'militia', 10, 2);
    abilityApi.spawn(s, 'A', REALITY_ANCHOR, 9, 2, undefined, 'internal');
    const u = s.units.find((x) => x.type === REALITY_ANCHOR)!;
    assert.equal(u.owner, 'B', '离 B 的兵更近 → 归 B（不是放它的 A）');
    assert.ok(!s.seats.some((x) => x.id === '@reality-anchor'), '没有开出 @reality-anchor 独立席位');
    /* 反过来：放在靠 A 的位置 → 归 A */
    abilityApi.spawn(s, 'B', REALITY_ANCHOR, 4, 2, undefined, 'internal');
    const u2 = s.units.filter((x) => x.type === REALITY_ANCHOR).find((x) => x.id !== u.id)!;
    assert.equal(u2.owner, 'A', '离 A 的兵更近 → 归 A');
  });

  test('可移动形态 → 变回建筑（原地）', () => {
    const s = flat();
    const a = placeAnchor(s, 'A', 8, 8);
    let r = applyAction(s, { type: 'UNIT_ACTION', unitId: a.id, actionId: ANCHOR_ACT_PACK });
    assert.ok(r.ok);
    const cart = r.state.units.find((u) => u.id === a.id);
    r = applyAction(r.state, { type: 'UNIT_ACTION', unitId: cart.id, actionId: ANCHOR_ACT_UNPACK });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const back = r.state.units.find((u) => u.id === a.id);
    assert.equal(back.type, REALITY_ANCHOR, '变回建筑');
  });

  test('提高信息深度：花 5×n 金 +5（n=提高前深度），可一回合多次；装车后深度不变', () => {
    const s = flat();
    s.players.A.gold = 100000;
    const a = placeAnchor(s, 'A', 8, 8);
    assert.equal(anchorDepthOf(a), ANCHOR_AURA_DEPTH, '初始深度 100');
    const cost1 = anchorUpgradeCost(anchorDepthOf(a));
    assert.equal(cost1, 5 * ANCHOR_AURA_DEPTH, '第一次花费 = 5 × 100');
    let gold0 = s.players.A.gold;
    let st = s;
    for (let i = 0; i < 3; i++) {
      const before = anchorDepthOf(st.units.find((u) => u.id === a.id));
      const g = st.players.A.gold;
      const r = applyAction(st, { type: 'UNIT_ACTION', unitId: a.id, actionId: ANCHOR_ACT_UPGRADE });
      assert.ok(r.ok, r.ok ? '' : r.reason);
      const after = r.state.units.find((u) => u.id === a.id);
      assert.equal(anchorDepthOf(after), before + 5, '每次 +5');
      assert.equal(r.state.players.A.gold, g - anchorUpgradeCost(before), `扣款 = 5×${before}`);
      st = r.state;
    }
    assert.equal(anchorDepthOf(st.units.find((u) => u.id === a.id)), ANCHOR_AURA_DEPTH + 15, '一回合连升 3 次：深度 +15');
    assert.ok(st.players.A.gold < gold0, '钱扣了');
    // 装车后深度和母体相同
    const r2 = applyAction(st, { type: 'UNIT_ACTION', unitId: a.id, actionId: ANCHOR_ACT_PACK });
    assert.ok(r2.ok, r2.ok ? '' : r2.reason);
    const cart = r2.state.units.find((u) => u.id === a.id);
    assert.equal(anchorDepthOf(cart), ANCHOR_AURA_DEPTH + 15, '装车后的可移动形态深度和母体相同');
    // 钱不够 → 拒绝
    const s2 = flat();
    s2.players.A.gold = 10;
    const a2 = placeAnchor(s2, 'A', 8, 8);
    const r3 = applyAction(s2, { type: 'UNIT_ACTION', unitId: a2.id, actionId: ANCHOR_ACT_UPGRADE });
    assert.equal(r3.ok, false, '钱不够升不了');
  });

  test('深度提升后光环更强：深度 105 的光环把法棍（101）也无效化；对照 100 时 101 照常生效', () => {
    const s = flat();
    s.players.A.gold = 5000;
    const a = placeAnchor(s, 'A', 8, 8);
    const u = place2(s, 'A', 'militia', 9, 8); // 光环内
    // 升一次 → 105
    const r = applyAction(s, { type: 'UNIT_ACTION', unitId: a.id, actionId: ANCHOR_ACT_UPGRADE });
    assert.ok(r.ok);
    const st = r.state;
    const u2 = st.units.find((x) => x.id === u.id);
    const hp0 = u2.hp;
    abilityApi.hurt(st, u2, 25, { sourceAbility: 'sharpest-baguette-unreduce' });
    assert.equal(u2.hp, hp0, '105 的光环挡住了 101 的法棍（无效化）');
    // 对照：100 的光环挡不住 101
    const s2 = flat();
    const a2 = placeAnchor(s2, 'A', 8, 8);
    const u3 = place2(s2, 'A', 'militia', 9, 8);
    const hp3 = u3.hp;
    abilityApi.hurt(s2, u3, 25, { sourceAbility: 'sharpest-baguette-unreduce' });
    assert.equal(u3.hp, hp3 - 25, '对照：100 光环下 101 的法棍照常掉 25');
  });

  test('升级后制造的单兵锚物品深度继承母体；此前生产出来的旧物品不变', () => {
    const s = flat();
    s.players.A.gold = 5000;
    const a = placeAnchor(s, 'A', 8, 8);
    // 先造一件旧的（升级前）—— 作为「此前生产出来的物品」
    const holder0 = place2(s, 'A', 'militia', 20, 20);
    const oldItem = addItem(s, holder0, PERSONAL_ANCHOR);
    assert.equal(anchorItemDepthOf(oldItem), ANCHOR_AURA_DEPTH, '升级前造的物品深度是默认 100');
    // 升一次 → 105
    const r = applyAction(s, { type: 'UNIT_ACTION', unitId: a.id, actionId: ANCHOR_ACT_UPGRADE });
    assert.ok(r.ok);
    const st = r.state;
    // 升级后制造的物品 → 继承母体深度 105
    const holder1 = place2(st, 'A', 'militia', 22, 22);
    const newItem = addItem(st, holder1, PERSONAL_ANCHOR);
    assert.equal(anchorItemDepthOf(newItem), ANCHOR_AURA_DEPTH + 5, '升级后的新物品深度 = 母体深度 105');
    // 旧物品不变
    assert.equal(anchorItemDepthOf(oldItem), ANCHOR_AURA_DEPTH, '此前生产出来的旧物品深度不变 100');
  });
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
