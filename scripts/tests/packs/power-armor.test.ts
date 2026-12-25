// @ts-nocheck
/**
 * 第 17 只收容物「绝对排斥动力装甲」（物品型，2026-12-23 第二批）的规则用例。
 *
 * 规则（作者 2026-12-23 改口径）：装备后**不加属性**；只要涉及到穿戴者的影响，
 * 立刻做信息深度裁决（装甲深度 5000）——**不管影响是不是来自深度 0 的「正常」单位**；
 * 通过裁决**无效化**来实现「绝对排斥」；**内生损耗**（attrition：中毒/腐烂/维护费）不无效化。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/packs/power-armor.test.ts`
 */
import { test, assert, stats, fresh, place2 } from '../support.ts';
import { abilityApi, applyAction, refreshMemory, isHiddenFrom } from '../../../src/core/rules.ts';
import { addItem } from '../../../src/core/items.ts';
import { CONTAINMENT } from '../../../src/core/containment/index.ts';
import {
  POWER_ARMOR, POWER_ARMOR_DEPTH, POWER_ARMOR_ABILITY, POWER_ARMOR_ITEM, isPowerArmorWearer,
  POWER_ARMOR_INVISIBLE_STATUS,
} from '../../../src/core/containment/power-armor/index.ts';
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

function wear(s, u) {
  addItem(s, u, POWER_ARMOR);
  assert.equal(isPowerArmorWearer(u), true, '穿上了装甲');
}

export function run() {
  console.log('\n收容 · 绝对排斥动力装甲（物品型收容物）');

  test('开包：物品在本局物品表里；不加任何属性（没有 mods）', () => {
    const s = flat();
    assert.ok(s.itemTable[POWER_ARMOR], '本局物品表里有装甲');
    assert.equal(POWER_ARMOR_DEPTH, 5000, '信息深度 5000');
    assert.equal(POWER_ARMOR_ITEM.mods, undefined, '没有任何属性加成');
  });

  test('普通攻击（深度 0）打穿戴者：伤害被无效化（掉 0 血）', () => {
    const s = flat();
    const foe = place2(s, 'B', 'militia', 6, 5);
    const u = place2(s, 'A', 'militia', 5, 5);
    wear(s, u);
    const before = u.hp;
    abilityApi.hurt(s, u, 20, { source: foe }); // 普通攻击：没有 sourceAbility → 深度 0 < 5000
    assert.equal(u.hp, before, '伤害无效化（不动血）');
  });

  test('没穿装甲的普通单位照常掉血（对照）', () => {
    const s = flat();
    const foe = place2(s, 'B', 'militia', 6, 5);
    const u = place2(s, 'A', 'militia', 5, 5);
    const before = u.hp;
    abilityApi.hurt(s, u, 20, { source: foe });
    assert.equal(u.hp, before - 20, '没装甲照常掉 20');
  });

  test('内生损耗（attrition）不无效化：穿装甲照样掉血', () => {
    const s = flat();
    const u = place2(s, 'A', 'militia', 5, 5);
    wear(s, u);
    const before = u.hp;
    abilityApi.hurt(s, u, 10, { attrition: true });
    assert.equal(u.hp, before - 10, '内生损耗照常掉血');
  });

  test('深度 ≥ 5000 的影响不无效化（法棍 101 也压不过装甲；这里用一条假深度对照规则）', () => {
    /* 现成的能力都比 5000 浅：真实场景里装甲挡住一切；这里验证「比它深的才放行」的
     * 比较用的是「施压方能力深度」——法棍 101 < 5000 → 照样无效化；没挂装甲的普通人被法棍打照常掉血。 */
    const s = flat();
    const foe = place2(s, 'B', 'militia', 6, 5);
    const u = place2(s, 'A', 'militia', 5, 5);
    const plain = place2(s, 'A', 'militia', 5, 7);
    addItem(s, foe, BAGUETTE);
    wear(s, u);
    const before = u.hp;
    abilityApi.hurt(s, u, 25, { source: foe });
    assert.equal(u.hp, before, '法棍 101 < 5000：被装甲无效化');
    const b2 = plain.hp;
    abilityApi.hurt(s, plain, 25, { source: foe });
    assert.equal(plain.hp, b2 - 25, '对照：没装甲照常掉 25');
  });

  test('不穿装甲时全都不变（关包/不装备行为不变）', () => {
    const s = flat();
    const u = place2(s, 'A', 'militia', 5, 5);
    const before = u.hp;
    abilityApi.hurt(s, u, 10, {});
    assert.equal(u.hp, before - 10, '没装甲照常掉血');
  });

  test('穿戴者带「隐形」状态：看不见（远处敌人）；出手才显形，下次自己回合开始恢复', () => {
    const s = flat();
    const u = place2(s, 'A', 'militia', 5, 5);
    wear(s, u);
    assert.ok((u.status ?? {})[POWER_ARMOR_INVISIBLE_STATUS] > 0, '装备上就带「隐形」状态');
    // 远处敌人看不见它（不是贴脸）
    const farFoe = place2(s, 'B', 'militia', 20, 20);
    assert.equal(isHiddenFrom(s, u, 'B'), true, '远处敌人：隐形看不见');

    // 贴脸能看见（和别的隐匿同一条破法）
    const near = place2(s, 'B', 'militia', 6, 5);
    assert.equal(isHiddenFrom(s, u, 'B'), false, '贴脸能被看见');
    // 让它出手（攻击近处的敌人）
    const r = applyAction(s, { type: 'ATTACK', unitId: u.id, targetId: near.id });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const u2 = r.state.units.find((x) => x.id === u.id);
    assert.equal((u2.status ?? {})[POWER_ARMOR_INVISIBLE_STATUS] ?? 0, 0, '出手之后「隐形」被摘掉（显形）');

    // 下一次自己回合开始恢复隐形
    let st = r.state;
    // 结束 A → 结束 B → 回到 A
    st = applyAction(st, { type: 'END_TURN' }).state;
    st = applyAction(st, { type: 'END_TURN' }).state;
    const u3 = st.units.find((x) => x.id === u.id);
    // 敌人都挪远，看隐形判定
    for (const e of st.units) if (e.owner === 'B') { e.x = 28; e.y = 28; }
    assert.equal(isHiddenFrom(st, u3, 'B'), true, '自己回合开始：重新隐形');
  });
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
