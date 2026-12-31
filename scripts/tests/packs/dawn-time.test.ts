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
import { applyAction, abilityApi, attackableCellsOf, threatTiles, visibleTilesOn } from '../../../src/core/rules.ts';
import { activeExpansions } from '../../../src/core/expansions.ts';
import { abilityById } from '../../../src/core/ability-registry.ts';
import {
  DAWN_TIME,
  DAWN_TIME_ABILITY,
  DAWN_BORN_ABILITY,
  DAWN_ASSIMILATE_ABILITY,
  DAWN_CALL_ABILITY,
  GEL,
  DAWN_TIME_SEAT_COLOR,
} from '../../../src/core/containment/dawn-time/index.ts';
import { unitAiClaimsOf } from '../../../src/core/unit-ai.ts';
import { REALITY_ANCHOR } from '../../../src/core/containment/reality-anchor/index.ts';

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

  test('凝胶团块的数值：生命 300、护甲 15（作者 2026-12-24 调整）', () => {
    const s = flat();
    const def = s.unitTypes[GEL];
    assert.equal(def.maxHp, 300, '生命 300');
    assert.equal(def.armor, 15, '护甲 15');
    const u = place2(s, '@dawn-time', GEL, 5, 5);
    assert.equal(u.hp, 300, '生成时是满血 300');
  });

  test('破晓的同化：凝胶团块击杀的非建筑单位原地生成一个凝胶团块', () => {
    const s = flat();
    const g = place2(s, '@dawn-time', GEL, 5, 5);
    g.moved = false;
    const m = place2(s, 'A', 'militia', 6, 5);
    m.hp = 1;
    s.current = '@dawn-time';
    assert.ok(s.unitTypes[GEL].abilities?.includes(DAWN_ASSIMILATE_ABILITY), '凝胶团块带「破晓的同化」');
    const r = applyAction(s, { type: 'ATTACK', unitId: g.id, targetId: m.id });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const gels = r.state.units.filter((u) => u.type === GEL);
    assert.equal(gels.length, 2, '击杀后原地多出 1 只凝胶团块');
    const born = gels.find((u) => u.id !== g.id);
    assert.ok(born && born.x === 6 && born.y === 5, '生在死者那一格');
    assert.equal(born.owner, '@dawn-time', '归破晓之时席位');
  });

  test('破晓的同化：击杀建筑不会生成凝胶团块', () => {
    const s = flat();
    const g = place2(s, '@dawn-time', GEL, 5, 5);
    g.moved = false;
    const b = place2(s, 'A', 'tower', 6, 5);
    b.hp = 1;
    s.current = '@dawn-time';
    const r = applyAction(s, { type: 'ATTACK', unitId: g.id, targetId: b.id });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    assert.equal(r.state.units.filter((u) => u.type === GEL).length, 1, '击杀建筑不生成凝胶团块');
  });

  test('破晓的呼唤：破晓之时阵营的回合开始时，在随机陆地生成一个凝胶团块', () => {
    const s = flat();
    /* 用 api.spawn 建一只凝胶团块 → 会认领 @dawn-time 席位、让它进入回合流转 */
    abilityApi.spawn(s, 'A', GEL, 8, 8);
    assert.ok(s.seats?.some((x) => x.id === '@dawn-time'), '破晓之时席位已建');
    assert.ok(s.unitTypes[GEL].abilities?.includes(DAWN_CALL_ABILITY), '凝胶团块带「破晓的呼唤」');
    const before = s.units.filter((u) => u.type === GEL).length;
    const r = endTurn(s); // B 结束 → A ...；多转几次直到轮到 @dawn-time
    let cur = r;
    for (let i = 0; i < 4 && cur.current !== '@dawn-time'; i++) cur = endTurn(cur);
    assert.equal(cur.current, '@dawn-time', '轮到破晓之时席位');
    const after = cur.units.filter((u) => u.type === GEL).length;
    assert.ok(after > before, '破晓之时回合开始：场上多了一只凝胶团块');
  });

  test('生成单位前的信息深度裁决：光环覆盖的格子上，深度低于光环的生成被无效化', () => {
    const s = flat(['containment']);
    s.current = 'A';
    /* 在 (8,8) 放一个现实稳定锚（光环半径 2；初始深度 90） */
    abilityApi.spawn(s, 'A', REALITY_ANCHOR, 8, 8);
    const anchorCount = s.units.length;
    /* 破晓之光 99 比初始光环 90 还深 → 照常生成（不再是「被无效化」的例子）。
     * 拿一个比光环浅的来源测「无效化」：临时把破晓之光的深度调到比锚浅，用完还原。 */
    const def = abilityById(DAWN_TIME_ABILITY);
    const old = def?.infoDepth;
    try {
      if (def) def.infoDepth = 1;
      /* ① 光环内（距 2）：来源深度浅于光环 → 无效化（不生成） */
      abilityApi.spawn(s, 'A', GEL, 10, 8, undefined, 'internal', DAWN_TIME_ABILITY);
      assert.equal(s.units.length, anchorCount, '光环内浅于光环的生成被无效化');
      /* ② 光环外（距 3）：照样生成 */
      abilityApi.spawn(s, 'A', GEL, 11, 8, undefined, 'internal', DAWN_TIME_ABILITY);
      assert.equal(s.units.length, anchorCount + 1, '光环外照样生成');
    } finally {
      if (def) def.infoDepth = old;
    }
    /* ③ 光环内深度 0（普通生成）照常（稳定锚的既有口径：只挡 (0, 光环深度)） */
    abilityApi.spawn(s, 'A', 'militia', 9, 8);
    assert.equal(s.units.length, anchorCount + 2, '光环内深度 0 的普通生成照常');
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

  test('破晓之光不伤害水上单位', () => {
    const s = flat();
    const w = place2(s, 'A', 'boat', 5, 5); // 水上单位
    const max = w.hp;
    const r = endTurn(s);
    const w2 = r.units.find((x) => x.id === w.id);
    assert.ok(w2, '水上单位还在');
    assert.equal(w2.hp, max, '水上单位不挨破晓之光（血量不变）');
  });

  test('森林里的单位：破晓之光伤害减半', () => {
    const s = flat();
    const gx = 6, gy = 6;
    s.tiles[gy * s.w + gx].terrain = 'forest';
    const u = place2(s, 'A', 'militia', gx, gy);
    const max = s.unitTypes.militia.maxHp;
    const r = endTurn(s);
    const after = r.units.find((x) => x.id === u.id);
    assert.ok(after, 'militia 还在');
    assert.equal(after.hp, max - Math.ceil(max * 25 / 100), '森林里只掉最大生命 25%（减半）');
    // 对照：平地照旧掉 50%
    const s2 = flat();
    const u2 = place2(s2, 'A', 'militia', 6, 6);
    const r2 = endTurn(s2);
    const a2 = r2.units.find((x) => x.id === u2.id);
    assert.equal(a2.hp, max - Math.ceil(max * 50 / 100), '对照：平地照旧 50%');
  });

  test('水上单位像建筑一样提供掩护：与水上单位同格的单位不挨破晓之光', () => {
    const s = flat();
    place2(s, 'A', 'boat', 6, 6);
    const m = place2(s, 'A', 'militia', 30, 30);
    m.x = 6; m.y = 6; // 同格
    const max = s.unitTypes.militia.maxHp;
    const r = endTurn(s);
    const after = r.units.find((x) => x.id === m.id);
    assert.ok(after && after.hp === max, '同格有水上单位 → 不挨这 50%');
  });

  test('空中单位与水上单位重合位置时，也提供和建筑一样的掩护', () => {
    const s = flat();
    place2(s, 'A', 'boat', 6, 6);
    const air = place2(s, 'A', 'militia', 30, 30);
    air.x = 6; air.y = 6; air.layer = 'air'; // 同一个格上的空中单位
    const max = s.unitTypes.militia.maxHp;
    const r = endTurn(s);
    const after = r.units.find((x) => x.id === air.id);
    assert.ok(after && after.hp === max, '空中单位与水上单位同格 → 不挨这 50%');
    // 对照：空中单位单独放着（没有水上/建筑同格）→ 照常挨打
    const s2 = flat();
    const air2 = place2(s2, 'A', 'militia', 7, 7);
    air2.layer = 'air';
    const r2 = endTurn(s2);
    const a2 = r2.units.find((x) => x.id === air2.id);
    assert.ok(a2 && a2.hp < max, '对照：空气里单独一个空中单位照常挨');
  });

  test('破晓的呼唤不刷脸：新长出来的凝胶团块不在任何非收容物阵营的可攻击格里（视野并集 ∩ 射程并集）', () => {
    /* 铺满 AI 可见的「可攻击范围」：给 A 摆一排民兵（视野/射程都小），再让破晓之时连转几回合。
       每次新长出来的凝胶团块，都不应该在 A 此刻的可攻击格里。 */
    const s = flat();
    /* A 是真人阵营（非收容物）：摆几个兵围成一小片，让它的可攻击范围明确 */
    for (let i = 0; i < 6; i++) place2(s, 'A', 'militia', 4 + i, 8);
    /* 破晓之时席位：用一只凝胶建席 */
    abilityApi.spawn(s, 'A', GEL, 14, 14);
    let cur = s;
    let born = 0;
    for (let round = 0; round < 10 && cur.current !== '@dawn-time'; round++) cur = endTurn(cur);
    assert.equal(cur.current, '@dawn-time', '轮到破晓之时席位');
    const before = new Set(cur.units.map((u) => u.id));
    /* 跑几轮（每次结束回合都有可能长一只） */
    for (let k = 0; k < 12; k++) {
      cur = endTurn(cur);
      const atk = attackableCellsOf(cur, 'A', 'earth');
      for (const u of cur.units) {
        if (u.type !== GEL || before.has(u.id)) continue;
        before.add(u.id);
        born += 1;
        const cell = u.y * cur.w + u.x;
        assert.equal(atk.has(cell), false, `新长出的凝胶 (${u.x},${u.y}) 不该落在 A 的可攻击格里`);
      }
    }
    assert.ok(born > 0, '这几回合里破晓的呼唤确实长出了新凝胶');
    /* 可攻击格的定义是「看得见 ∩ 够得着」：拿可见格与射程圈再验一遍口径。
       射程圈 = 每个单位从**当前位置**按射程能覆盖的格（不算走位）；可见 = visibleTilesOn。 */
    const atk = attackableCellsOf(cur, 'A', 'earth');
    const visible = visibleTilesOn(cur, 'A', 'earth');
    for (const i of atk) {
      assert.equal(visible.has(i), true, '可攻击格里每一格都在 A 的视野里');
    }
    const ring = new Set<number>();
    for (const u of cur.units) {
      if (u.owner !== 'A' || u.hp <= 0) continue;
      const rr = cur.unitTypes[u.type]?.range ?? 1; // 这组都是民兵，射程 1
      for (let dy = -rr; dy <= rr; dy++) for (let dx = -rr; dx <= rr; dx++) {
        const d = Math.abs(dx) + Math.abs(dy);
        if (d === 0 || d > rr) continue;
        const x = u.x + dx, y = u.y + dy;
        if (x < 0 || y < 0 || x >= cur.w || y >= cur.h) continue;
        ring.add(y * cur.w + x);
      }
    }
    for (const i of atk) assert.equal(ring.has(i), true, '可攻击格里每一格都在 A 的原地射程并集里');
  });

  test('破晓之时席位带上自己的颜色（肉色），不是没上色的默认灰', () => {
    const s = flat();
    const u = place2(s, 'A', 'militia', 6, 6);
    u.hp = 1;
    const r = endTurn(s);
    const seat = r.seats?.find((x) => x.id === '@dawn-time');
    assert.ok(seat, '破晓之时席位开出来了');
    assert.ok(typeof seat.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(seat.color), '席位带了颜色');
    assert.equal(seat.color, DAWN_TIME_SEAT_COLOR, '照常量写进席位（改了色号测试该提醒）');
  });
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
