// @ts-nocheck
/**
 * 第 13 只收容物「世界上最锋利的法棍」（R4 / C 步，2026-12-22）的规则用例。
 *
 * 规则（作者 2026-12-22 定）：
 *   · 装备上（被动）后，持有者的**近战攻击**（距离 ≤ 1，含同格）**完全无视所有减伤**：
 *     凡是会让伤害变小的修正（护甲、减伤倍率、扣减……）都不生效；
 *   · 信息深度 **101**：只有比 101 更深的减伤才能压得住它（信息深度裁决）；
 *   · 只对近战生效：隔一格以上打出去，减伤照常；
 *   · 不占槽位（`slot: anomaly`）。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/packs/baguette.test.ts`
 */
import { test, assert, stats, fresh, place2 } from '../support.ts';
import { addItem, itemDefIn } from '../../../src/core/items.ts';
import { computeDamage, abilityApi } from '../../../src/core/rules.ts';
import { EXPANSIONS } from '../../../src/core/expansions.ts';
import {
  BAGUETTE,
  SHARPEST_BAGUETTE_DEF,
  BAGUETTE_ABILITY,
  BAGUETTE_DEPTH,
  BAGUETTE_ABILITY_DEF,
} from '../../../src/core/containment/baguette/index.ts';

function flat(extraExpansions = []) {
  const s = fresh({ expansionIds: ['containment', ...extraExpansions], holdWinner: true });
  for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
  s.cities = [];
  for (const t of s.tiles) t.cityId = null;
  s.units = [];
  return s;
}

export function run() {
  test('法棍：装备上（被动）后，近战攻击无视护甲——伤害从「扣过护甲」变回原值', () => {
    const s = flat();
    const a = place2(s, 'A', 'militia', 5, 5);
    const b = place2(s, 'B', 'militia', 6, 5);
    const before = computeDamage(s, a, b);
    assert.ok(before < (s.unitTypes['militia'].atk ?? 0), '没装备时护甲确实把伤害扣小了（否则这条测试没意义）');
    addItem(s, a, BAGUETTE);
    const after = computeDamage(s, a, b);
    assert.ok(after > before, '装备法棍后近战伤害变大（护甲不再让伤害变小）');
    assert.equal(after, s.unitTypes['militia'].atk ?? after, '伤害回到「无护甲」的那个值');
  });

  test('法棍：不占槽（slot: anomaly）——装备收容物物品不挤通用装备格，也不消耗件数', () => {
    assert.equal(SHARPEST_BAGUETTE_DEF.slot, 'anomaly', '法棍走不占容量的收容物槽');
    const s = flat();
    const a = place2(s, 'A', 'militia', 5, 5);
    assert.equal(itemDefIn(s, BAGUETTE)?.id, BAGUETTE, '开了收容包：法棍在本局物品表里');
    addItem(s, a, BAGUETTE);
    addItem(s, a, BAGUETTE);
    assert.equal((a.items ?? []).length, 2, '不占槽：两件都放得进');
  });

  test('法棍：能力由物品授予（`ItemDef.ability`），单位真的拥有了它（信息深度 101）', () => {
    assert.equal(SHARPEST_BAGUETTE_DEF.ability, BAGUETTE_ABILITY, '物品挂的是这条能力（2026-12-23 起不再用 grantsAbility）');
    assert.equal(BAGUETTE_ABILITY_DEF.infoDepth, BAGUETTE_DEPTH, '能力的信息深度 = 101');
    const s = flat();
    const a = place2(s, 'A', 'militia', 5, 5);
    assert.equal(abilityApi.hasAbility(s, a, BAGUETTE_ABILITY), false, '没装备时没有这条能力');
    addItem(s, a, BAGUETTE);
    assert.equal(abilityApi.hasAbility(s, a, BAGUETTE_ABILITY), true, '装备上（被动）后拥有这条能力');
  });

  test('法棍：只对近战（距离 ≤ 1）生效——隔一格打出去，护甲照常减伤', () => {
    /* 用远程兵种打 2 格外的目标；带上法棍，伤害仍被护甲扣小 */
    const s = flat();
    const a = place2(s, 'A', 'archer', 4, 5);
    const b = place2(s, 'B', 'militia', 6, 5);
    const before = computeDamage(s, a, b);
    addItem(s, a, BAGUETTE);
    const after = computeDamage(s, a, b);
    assert.equal(after, before, '隔 2 格的远程攻击：法棍不生效（伤害不变）');
  });

  test('法棍：比它更深的减伤压得住它（信息深度 101）；更浅的减伤被它压过', () => {
    /* 给一个扩展挂 absorbDamage（扣血前吞伤害），深度可调：
     *   · 深度 200（> 101）→ 吞得掉；
     *   · 深度 0（< 101）→ 吞不掉（法棍赢）。
     * 用 hurtUnit 缺省（直接调 computeDamage 看不到 absorb 那段），所以这里直接打一下。 */
    let absorbed = 0;
    const id = 'baguette-probe-absorb';
    EXPANSIONS.push({
      id, name: '法棍深度探针', summary: '测试用', hooks: {
        absorbDamage: ({ amount }) => { absorbed = amount; return amount; },
        absorbDamageDepth: () => 200,
      },
    });
    try {
      const s = fresh({ expansionIds: ['containment', id], holdWinner: true });
      for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
      s.cities = []; s.units = [];
      const a = place2(s, 'A', 'militia', 5, 5);
      const b = place2(s, 'B', 'militia', 6, 5);
      addItem(s, a, BAGUETTE);
      /* 深度 200 > 101：这次 absorb 生效（把伤害吞掉）→ 目标不掉血 */
      const dmg = computeDamage(s, a, b);
      const hp0 = b.hp;
      abilityApi.hurt(s, b, dmg, { source: a });
      assert.equal(b.hp, hp0, '深度 200 的减伤比 101 深 → 它压过法棍，伤害被吞');
    } finally {
      const at = EXPANSIONS.findIndex((e) => e.id === id);
      if (at >= 0) EXPANSIONS.splice(at, 1);
    }
  });

  test('法棍：浅的减伤（深度 0）被它压过——近战伤害照原值扣', () => {
    const id = 'baguette-probe-absorb-weak';
    EXPANSIONS.push({
      id, name: '法棍深度探针（浅）', summary: '测试用', hooks: {
        absorbDamage: ({ amount }) => amount,
        absorbDamageDepth: () => 0,
      },
    });
    try {
      const s = fresh({ expansionIds: ['containment', id], holdWinner: true });
      for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
      s.cities = []; s.units = [];
      const a = place2(s, 'A', 'militia', 5, 5);
      const b = place2(s, 'B', 'militia', 6, 5);
      addItem(s, a, BAGUETTE);
      const dmg = computeDamage(s, a, b);
      const hp0 = b.hp;
      abilityApi.hurt(s, b, dmg, { source: a });
      assert.equal(b.hp, hp0 - dmg, '深度 0 的减伤比 101 浅 → 被法棍压过，伤害照原值扣');
    } finally {
      const at = EXPANSIONS.findIndex((e) => e.id === id);
      if (at >= 0) EXPANSIONS.splice(at, 1);
    }
  });

  test('法棍能破增殖蜡像的锁血（深度 100 < 101），但破不了瘦长鬼影的锁血（1000 > 101）', () => {
    /* 2026-12-22 用户实机：拿法棍砍「世界上最后一只增殖蜡像」不能造成伤害 → 修了
     * 合并后的深度（蜡像 100 / 瘦长 1000 各报各的，不是包级一个数）。
     * 蜡像锁血只在「全场只剩 1 只」时生效；瘦长永远锁。 */
    const s = fresh({ expansionIds: ['containment'], holdWinner: true });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    s.cities = []; s.units = [];
    // 最后一只蜡像
    const w = place2(s, 'B', 'wax-effigy', 6, 5);
    const a = place2(s, 'A', 'militia', 5, 5);
    addItem(s, a, BAGUETTE);
    const dmgW = computeDamage(s, a, w);
    const hpW0 = w.hp;
    abilityApi.hurt(s, w, dmgW, { source: a });
    assert.equal(w.hp, hpW0 - dmgW, '法棍（101）压过蜡像锁血（100）：伤害照扣');
    // 瘦长鬼影
    const sl = place2(s, 'B', 'slender-man', 6, 8);
    const a2 = place2(s, 'A', 'militia', 5, 8);
    addItem(s, a2, BAGUETTE);
    const dmgS = computeDamage(s, a2, sl);
    const hpS0 = sl.hp;
    abilityApi.hurt(s, sl, dmgS, { source: a2 });
    assert.equal(sl.hp, hpS0, '法棍（101）压不过瘦长鬼影锁血（1000）：锁血照常吞掉伤害');
  });

  test('法棍的 traits：containment:anomaly 标成这只收容物（单形态，归并键 = 物品 id）', () => {
    assert.equal(SHARPEST_BAGUETTE_DEF.traits?.['containment:anomaly'], BAGUETTE, 'traits 归并键 = 物品 id');
  });
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
