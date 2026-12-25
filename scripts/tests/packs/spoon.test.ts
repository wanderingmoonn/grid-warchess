// @ts-nocheck
/**
 * 收容物 · 能力型 · 「勺子」（R4 / E 步 S4，2026-12-25）的规则用例。
 *
 * 只钉规则、不钉数值和文案：
 *   · 开了收容包：能力「勺子」在表里，信息深度 777；
 *   · 拥有者每个自己方回合开始：最大生命上限 −1 + 失去 1 点生命；上限到 0 就死；
 *   · 被敲死的单位 → 能力转移给**同图曼哈顿最近**的单位（不分阵营）；
 *   · 同图没有别的单位 → 随机跨图单位；全场没有别人 → 能力消失；
 *   · 进场落点：随机挑一个非建筑单位（不排除已带能力的）。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/packs/spoon.test.ts`
 */
import { test, assert, stats, fresh, place2 } from '../support.ts';
import { abilityApi, maxHpOf, applyAction } from '../../../src/core/rules.ts';
import { abilityById } from '../../../src/core/ability-registry.ts';
import {
  SPOON_ABILITY,
  SPOON_ABILITY_DEF,
  SPOON_DEPTH,
  grantSpoon,
  hasSpoon,
  placeSpoon,
  transferSpoonOnDeath,
} from '../../../src/core/containment/spoon/index.ts';

function flat(expansionIds = ['containment']) {
  const s = fresh({ expansionIds });
  for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
  s.cities = [];
  for (const t of s.tiles) t.cityId = null;
  s.units = [];
  s.drops = [];
  s.current = 'A';
  return s;
}

const hashPick = (s, salt, n) => Math.abs(Math.imul((s.seed ^ salt) | 0, 2654435761)) % Math.max(1, n);

/** 走一次结束回合 */
function advanceTurn(s) {
  const r = applyAction(s, { type: 'END_TURN' });
  assert.equal(r.ok, true, r.ok ? '' : r.reason);
  return r.state;
}

/** 让当前回合走完（A 结束 → B 回合开始） */
function endTurn(s) {
  const r = applyAction(s, { type: 'END_TURN' });
  assert.equal(r.ok, true, r.ok ? '' : r.reason);
  return r.state;
}

export function run() {
  console.log('\n收容 · 勺子（能力型收容物）');

  test('收容包里注册了能力「勺子」，信息深度 777', () => {
    assert.ok(abilityById(SPOON_ABILITY), '能力表里查得到 spoon');
    assert.equal(abilityById(SPOON_ABILITY)?.infoDepth, SPOON_DEPTH);
    assert.equal(SPOON_ABILITY_DEF.infoDepth, 777);
  });

  test('拥有者每个自己方回合开始：最大生命上限 −1，并失去 1 点生命', () => {
    const s = flat();
    const a = place2(s, 'A', 'militia', 1, 1);
    const b = place2(s, 'B', 'militia', 5, 5);
    grantSpoon(a);
    s.current = 'A';
    const hp0 = a.hp;
    const cap0 = maxHpOf(s, a);
    const s1 = endTurn(s); // A 结束 → B 回合开始（B 没带勺子 → B 不变）
    const aAfterB = s1.units.find((u) => u.id === a.id);
    assert.equal(maxHpOf(s1, aAfterB), cap0, '没到拥有者自己的回合，上限不变');
    assert.equal(aAfterB.hp, hp0, '没到拥有者自己的回合，血不变');
    const s2 = endTurn(s1); // B 结束 → A 回合开始 → 勺子结算
    const aAfterA = s2.units.find((u) => u.id === a.id);
    assert.equal(maxHpOf(s2, aAfterA), cap0 - 1, '上限 −1');
    assert.equal(aAfterA.hp, hp0 - 1, '失 1 点生命');
    assert.ok(b && s2);
  });

  test('上限被减到 0（或以下）→ 单位死亡', () => {
    const s = flat();
    const a = place2(s, 'A', 'militia', 1, 1);
    place2(s, 'B', 'militia', 5, 5);
    grantSpoon(a);
    // 把上限压到 1：再吃一次就归零
    a.maxHpBonus = 1 - maxHpOf(s, a);
    assert.equal(maxHpOf(s, a), 1);
    s.current = 'B';
    const s1 = endTurn(s); // B 结束 → A 回合开始 → 上限 0 → 死
    assert.equal(s1.units.some((u) => u.id === a.id), false, '上限归零后单位死亡');
  });

  test('被敲死的单位 → 能力转移到同图曼哈顿最近的其他单位（不分阵营）', () => {
    const s = flat();
    const a = place2(s, 'A', 'militia', 1, 1);
    const near = place2(s, 'B', 'militia', 3, 1); // 距离 2
    const far = place2(s, 'B', 'militia', 9, 9);
    place2(s, 'A', 'militia', 8, 8); // 同阵营的也在
    grantSpoon(a);
    a.maxHpBonus = 1 - maxHpOf(s, a); // 上限 1
    s.current = 'B';
    const s1 = endTurn(s);
    assert.equal(s1.units.some((u) => u.id === a.id), false, 'a 死了');
    const near2 = s1.units.find((u) => u.id === near.id);
    const far2 = s1.units.find((u) => u.id === far.id);
    assert.equal(hasSpoon(near2), true, '能力转移到最近的单位');
    assert.equal(hasSpoon(far2), false, '远的没有');
  });

  test('同图没有其他单位 → 随机交给别的图上的单位', () => {
    const s = flat();
    s.boards = s.boards ?? {};
    const mk = () => ({ w: 8, h: 8, tiles: Array.from({ length: 64 }, (_, i) => ({ x: i % 8, y: Math.floor(i / 8), terrain: 'plain' })) });
    s.boards['moon-test'] = mk();
    // B 的持有者 A 在月面图（同图只有它自己），B 的单位在地球上；A 先手：
    // A 回合 → 结束（B 回合开始）→ B 结束（A 回合开始 → A 上限归零死 → 同图没别人 → 跨图给 B）
    // 为防止「A 死时 B 的兵不在场导致判负」，B 的兵也在场（只在地球）。
    const a = place2(s, 'A', 'militia', 1, 1);
    a.board = 'moon-test';
    const b = place2(s, 'B', 'militia', 8, 8);
    grantSpoon(a);
    a.maxHpBonus = 1 - maxHpOf(s, a);
    s.current = 'A';
    // A 先结束 → 交给 B（此时 a 还活着）
    let r = applyAction(s, { type: 'END_TURN' });
    assert.equal(r.ok, true, r.ok ? '' : r.reason);
    let cur = r.state;
    assert.ok(cur.units.some((u) => u.id === a.id), '交到 B 回合时 A 还活着');
    // B 结束 → 交给 A → A 回合开始 → a 上限归零死
    r = applyAction(cur, { type: 'END_TURN' });
    assert.equal(r.ok, true, r.ok ? '' : r.reason);
    cur = r.state;
    assert.equal(cur.units.some((u) => u.id === a.id), false, 'a 上限归零死亡');
    const onEarth = cur.units.find((u) => u.id === b.id);
    assert.equal(hasSpoon(onEarth), true, '跨图单位（地球上的 B）拿到能力');
  });

  test('场上没有别的单位了 → 能力消失（不报错）', () => {
    // 直接调死亡转移（核心在单位死亡那一刻会走 onUnitKilled）：victim 拿着勺子、场上只剩它自己。
    const s = flat();
    const a = place2(s, 'A', 'militia', 1, 1);
    s.units = s.units.filter((u) => u.id === a.id);
    grantSpoon(a);
    let ok = true;
    try {
      transferSpoonOnDeath({ state: s, victim: a, killer: undefined, killerOwner: 'A', api: abilityApi, sweepDead: () => {} });
    } catch { ok = false; }
    assert.equal(ok, true, '没有别的单位时不报错');
    assert.equal(hasSpoon(a), false, '能力从死者身上消失');
  });

  test('进场落点：随机挑一个非建筑单位（不排除已带能力的）', () => {
    const s = flat();
    const a = place2(s, 'A', 'militia', 1, 1);
    const b = place2(s, 'B', 'militia', 3, 3);
    place2(s, 'A', 'militia', 5, 1);
    assert.ok(placeSpoon(s, hashPick));
    assert.equal(s.units.filter(hasSpoon).length, 1, '恰好挂给一个单位');
    assert.ok(a && b);
  });

  test('勺子不是状态：不会被「清负面」清掉（它是能力）', () => {
    const s = flat();
    const a = place2(s, 'A', 'militia', 1, 1);
    grantSpoon(a);
    assert.equal(hasSpoon(a), true);
    assert.equal(a.status?.spoon, undefined, '不占状态表');
  });
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
