// @ts-nocheck
/**
 * 「破晓之时」（R4 / D2 世界规则型收容物，2026-12-24）的规则用例。
 *
 * 只钉规则、不钉数值：
 *   · 只开子条目 `dawn-time` 能进对局（整包开时也在），凝胶团块兵种也在；
 *   · 一方回合开始：脚下不和城市/建筑重合的单位受最大生命 50% 伤害；
 *     站在非废墟城市/建筑上的不挨；
 *   · 因此死亡 → 原地生成凝胶团块（归「破晓之时」席位）；
 *   · 凝胶团块自带「破晓造物」→ 免疫这 50% 伤害；
 *   · 凝胶团块的 AI：优先打建筑和城市，没有时打单位。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/packs/dawn-time.test.ts`
 */
import { test, assert, stats, fresh, place2 } from '../support.ts';
import { applyAction, abilityApi } from '../../../src/core/rules.ts';
import { activeExpansions } from '../../../src/core/expansions.ts';
import {
  DAWN_TIME,
  DAWN_TIME_ABILITY,
  DAWN_BORN_ABILITY,
  GEL,
} from '../../../src/core/containment/dawn-time/index.ts';
import { unitAiClaimsOf } from '../../../src/core/unit-ai.ts';

/** 一片平地、清掉城（自己摆场景）；current = B → 结束回合轮到 A */
function flat(extraExpansions = []) {
  const s = fresh({ expansionIds: ['dawn-time', ...extraExpansions], holdWinner: true });
  for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
  s.cities = [];
  for (const t of s.tiles) t.cityId = null;
  s.units = [];
  s.current = 'B';
  return s;
}

/** 结束一次回合（纯函数，拿新 state 继续） */
function endTurn(s) {
  const r = applyAction(s, { type: 'END_TURN' });
  assert.equal(r.ok, true, r.ok ? '' : r.reason);
  return r.state;
}

export function run() {
  console.log('\n收容 · 破晓之时（世界规则型收容物）');

  test('破晓之时是收容包的一条子条目，只开它能进对局、整包开时也在，且带「凝胶团块」兵种', () => {
    assert.equal(DAWN_TIME, 'dawn-time');
    const only = fresh({ expansionIds: ['dawn-time'] });
    assert.ok(activeExpansions(only).some((e) => e.id === 'dawn-time'), '只开 dawn-time：子条目生效');
    assert.ok(!activeExpansions(only).some((e) => e.id === 'containment'), '只开子条目：收容包本身不算开');
    assert.ok(only.unitTypes[GEL], '只开 dawn-time：凝胶团块兵种也在本局兵种表里');
    const packOnly = fresh({ expansionIds: ['containment'] });
    assert.ok(!activeExpansions(packOnly).some((e) => e.id === 'dawn-time'), '只开收容包本体：破晓之时不自动开');
    const withSub = fresh({ expansionIds: ['containment', 'dawn-time'] });
    assert.ok(activeExpansions(withSub).some((e) => e.id === 'dawn-time'), '包 + 子条目：破晓之时开');
    assert.ok(withSub.unitTypes[GEL], '写出来时凝胶团块兵种也在');
  });

  test('回合开始：站在空地上的一方单位受最大生命 50% 的伤害（无视护甲）', () => {
    const s = flat();
    const u = place2(s, 'A', 'militia', 5, 5); // 站在空地
    const max = s.unitTypes.militia.maxHp;
    const r = endTurn(s); // B 结束 → A 的回合开始
    const after = r.units.find((x) => x.id === u.id);
    assert.ok(after, 'militia 还在');
    assert.ok(after.hp < max, '回合开始挨了伤害');
    assert.equal(after.hp, max - Math.ceil(max * 50 / 100), '掉了最大生命 50%');
  });

  test('站在城市格上（非废墟）的单位不挨这 50% 伤害', () => {
    const s = flat();
    s.cities = [
      { id: 'c1', kind: 'city', owner: 'A', x: 4, y: 4, size: 2, era: 1, maxHp: 100, hp: 100, armor: 0 },
    ];
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
      const t = s.tiles[(4 + dy) * s.w + (4 + dx)];
      t.terrain = 'city';
      t.cityId = 'c1';
    }
    const u = place2(s, 'A', 'militia', 4, 4);
    const max = s.unitTypes.militia.maxHp;
    const r = endTurn(s);
    const after = r.units.find((x) => x.id === u.id);
    assert.ok(after && after.hp === max, '站在城格上不挨这 50%');
  });

  test('因此死亡 → 原地生成 1 只凝胶团块，归「破晓之时」席位', () => {
    const s = flat();
    const u = place2(s, 'A', 'militia', 6, 6);
    u.hp = 1; // 必死
    const r = endTurn(s);
    const gel = r.units.find((x) => x.type === GEL);
    assert.ok(gel, '原地生成了凝胶团块');
    assert.equal(gel.x, u.x, '在死者那一格的 x');
    assert.equal(gel.y, u.y, '在死者那一格的 y');
    assert.ok(!r.units.some((x) => x.id === u.id), '死者在场上没了（被清场）');
    assert.equal(r.units.filter((x) => x.type === GEL).length, 1, '只生成 1 只');
    assert.equal(gel.owner, '@dawn-time', '归「破晓之时」席位 @dawn-time');
  });

  test('「破晓造物」免疫破晓之时的伤害：凝胶团块自己不吃这 50%', () => {
    const s = flat();
    const g = place2(s, '@dawn-time', GEL, 7, 7);
    assert.ok(s.unitTypes[GEL].abilities?.includes(DAWN_BORN_ABILITY), '凝胶团块自带「破晓造物」');
    const hp = g.hp;
    abilityApi.hurt(s, g, 100, { sourceAbility: DAWN_TIME_ABILITY });
    assert.equal(g.hp, hp, '破晓造物免疫：血量不变');
    // 对照：没有破晓造物的普通兵会掉血
    const m = place2(s, 'A', 'militia', 3, 3);
    const mhp = m.hp;
    abilityApi.hurt(s, m, 10, { sourceAbility: DAWN_TIME_ABILITY });
    assert.ok(m.hp < mhp, '普通兵会被 dawn-time-strike 打到');
  });

  test('站在建筑单位占的格上的单位不挨这 50% 伤害', () => {
    const s = flat();
    const b = place2(s, 'A', 'tower', 4, 4); // 建筑单位
    // place2 会清掉同格的单位 → 手工把兵塞到建筑那格（两者重合）
    const u = place2(s, 'A', 'militia', 30, 30);
    u.x = 4;
    u.y = 4;
    const max = s.unitTypes.militia.maxHp;
    const r = endTurn(s);
    const m = r.units.find((x) => x.id === u.id);
    const b2 = r.units.find((x) => x.id === b.id);
    assert.ok(m && m.hp === max, '站在建筑格上的兵不挨这 50%');
    assert.ok(b2 && b2.hp === s.unitTypes.tower.maxHp, '建筑自己也不挨这 50%');
  });

  test('凝胶团块的 AI：有建筑/城市时优先打它，没有时打单位', () => {
    const s = flat();
    const g = place2(s, '@dawn-time', GEL, 5, 5);
    const def = s.unitTypes[GEL];
    const enemy = place2(s, 'A', 'militia', 6, 5);
    const claim = () =>
      unitAiClaimsOf({ view: s, unit: g, def, api: abilityApi, own: [], rejected: new Set(), foes: [enemy], allies: [] });
    // 没建筑没城 → 打单位
    const c1 = claim();
    assert.ok(c1 && c1.actions.length > 0, '有单位时出手');
    assert.ok(
      c1.actions.some((a) => a.type === 'ATTACK' && a.targetId === enemy.id),
      '没有建筑时打单位',
    );
    // 有建筑 → 转去打建筑（不是身边那个兵）
    const bld = place2(s, 'A', 'tower', 8, 5);
    const c2 = claim();
    assert.ok(
      c2 && c2.actions.some((a) => (a.type === 'ATTACK' && a.targetId === bld.id) || a.type === 'MOVE'),
      '有建筑时朝建筑去（不打身边的兵）',
    );
    assert.ok(!c2.actions.some((a) => a.type === 'ATTACK' && a.targetId === enemy.id), '有建筑时不打兵');
  });
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
