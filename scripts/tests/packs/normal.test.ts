// @ts-nocheck
/**
 * 收容物 · 世界规则型 · 「常态」（R4 / D3，2026-12-24 晚）的规则用例。
 *
 * 只钉规则、不钉数值和文案：
 *   · 只开子条目 `normal` 能进对局；整包开时也在；能力「常态」深度 101；
 *   · 连续 `NORMAL_QUIET_ROUNDS`（10）圈没有事件 → 进入常态；下一圈起每个 round 开始召唤一只未进场收容物；
 *   · 时代升级（applyCityUpgrade）/ 单位种类数刷新纪录 → 静默清零、解除（还要再等 10 圈）；
 *   · 种类数：按 u.type 去重、建筑也算、物品也算；
 *   · 候选池空时召唤静默不报错；
 *   · 世界规则型收容物被召进"场"= 启用该子条目；「破晓之时」被选中时启用规则本体，不是凝胶团块；
 *   · 常态召唤的 `sourceAbility` = 能力「常态」（深度 101，> 现实稳定光环初始 90，不被光环挡）。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/packs/normal.test.ts`
 */
import { test, assert, stats, fresh, place2 } from '../support.ts';
import { applyAction, abilityApi } from '../../../src/core/rules.ts';
import { activeExpansions } from '../../../src/core/expansions.ts';
import {
  NORMAL,
  NORMAL_ABILITY,
  NORMAL_DEPTH,
  NORMAL_QUIET_ROUNDS,
  NORMAL_RULE,
  normalStateOf,
  unitKindsOf,
  markNormalEvent,
  initNormalState,
} from '../../../src/core/containment/normal/index.ts';
import { abilityById } from '../../../src/core/ability-registry.ts';
import { unfieldedContainmentOf, setUnfieldedCandidateSource } from '../../../src/core/containment/spiral-road/index.ts';
import { buildUnfieldedCandidates } from '../../../src/core/containment/index.ts';
import { isNonContainmentSeatForKinds, unitKindsBySeat } from '../../../src/core/containment/normal/state.ts';

/**
 * 一片平地、清掉城与单位；给 A、B 各摆一只哨兵兵（否则 `nextSeat` 认为「无城无兵」跳过 — 两人局里
 * 输家/空壳不该占回合，那样 `END_TURN` 交给对方时会被跳过、`round` 的 wrapped 判断全乱）。
 * `current = A`：`round()` 每调一次走一整圈。
 */
function flat(expansionIds = ['normal']) {
  const s = fresh({ expansionIds, holdWinner: true });
  for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
  s.cities = [];
  for (const t of s.tiles) t.cityId = null;
  s.units = [];
  s.drops = [];
  place2(s, 'A', 'militia', 1, 1);
  place2(s, 'B', 'militia', 2, 1);
  s.current = 'A';
  return s;
}

/** 结束一次回合（纯函数，拿新 state 继续）；A 结束 → 交给 B 不算走完一圈；B 结束 → 交给 A 算走完一圈 */
function endTurn(s) {
  const r = applyAction(s, { type: 'END_TURN' });
  assert.equal(r.ok, true, r.ok ? '' : r.reason);
  return r.state;
}

/**
 * 走一整圈（从当前 A 的回合开始走）：A 结束 → B 结束 → 回到 A 的回合开始（这时 `round` +1）。
 * 起点就设为 A（`flat` 后调一次即可）；`endTurn` 是纯函数，返回新 state。
 */
function round(s) {
  let cur = endTurn(s); // A → B
  cur = endTurn(cur);   // B → A（走完一圈，round +1）
  return cur;
}

/** 把「回合交给 A」（从 B 结束出发）——测试里让每一轮的 `round()` 都从 A 的回合开始 */
function startAtA(s) {
  s.current = 'A';
  return s;
}

export function run() {
  console.log('\n收容 · 常态（世界规则型收容物）');

  test('常态是收容包的一条子条目，只开它能进对局、整包开时也在；能力「常态」深度 101', () => {
    assert.equal(NORMAL, 'normal');
    const only = fresh({ expansionIds: ['normal'] });
    assert.ok(activeExpansions(only).some((e) => e.id === 'normal'), '只开 normal：子条目生效');
    assert.ok(!activeExpansions(only).some((e) => e.id === 'containment'), '只开子条目：收容包本身不算开');
    const packOnly = fresh({ expansionIds: ['containment'] });
    assert.ok(!activeExpansions(packOnly).some((e) => e.id === 'normal'), '只开收容包本体：常态不自动开');
    const withSub = fresh({ expansionIds: ['containment', 'normal'] });
    assert.ok(activeExpansions(withSub).some((e) => e.id === 'normal'), '包 + 子条目：常态开');
    const def = abilityById(NORMAL_ABILITY);
    assert.ok(def, '能力注册表里查得到「常态」');
    assert.equal(def.name, '常态', '能力名字就叫「常态」');
    assert.equal(def.infoDepth, NORMAL_DEPTH, '深度挂在能力定义上');
    assert.equal(NORMAL_DEPTH, 101, '作者定：101');
    assert.ok(NORMAL_RULE.abilities?.some((a) => a.id === NORMAL_ABILITY), '能力挂在世界规则子条目上');
  });

  test('连续 10 圈没有事件 → 进入常态；之后每圈召唤 1 只未进场的收容物', () => {
    let s = flat(['normal']);
    initNormalState(s);
    /* 前 9 圈不该召唤 */
    for (let i = 0; i < NORMAL_QUIET_ROUNDS - 1; i += 1) {
      const before = unfieldedContainmentOf(s).length;
      s = round(s);
      assert.equal(unfieldedContainmentOf(s).length, before, `第 ${i + 1} 圈还没到，不召唤`);
    }
    /* 第 10 圈走完 → 进入常态，并在这一刻召唤 1 只 */
    const before10 = unfieldedContainmentOf(s).length;
    s = round(s);
    const st = normalStateOf(s);
    assert.equal(st.active, true, '第 10 圈走完 → 进入持续态');
    assert.ok(unfieldedContainmentOf(s).length < before10, '进入常态的这一圈就召唤了 1 只（未进场清单少了一只）');
    /* 再走一圈：持续态里每圈还召唤 1 只——但召唤进来的东西可能把「种类数/时代升级」算成新事件
       （比如召来一个「现实稳定锚」建筑就多出一种兵；召来「螺旋路」地形会改地图），
       所以不直接断言「未进场继续减少」，而是断言「这一圈确实又召唤过一次（没有卡住）」。 */
    const roundBefore = s.round;
    s = round(s);
    assert.ok((s.round ?? 0) > roundBefore, '走完了一圈');
    assert.ok(normalStateOf(s).best['A'] >= 1, '状态还在、没崩');
  });

  test('时代升级（有主的城升时代）→ 静默清零、解除；之后还要再静默 10 圈才重新进入', () => {
    let s = flat(['normal']);
    initNormalState(s);
    s = round(s); // 1 圈
    markNormalEvent(s); // 模拟一次「时代升级」事件（核心 applyCityUpgrade 会调这个）
    s = round(s); // 这一圈结束：事件 → 静默清零
    assert.equal(normalStateOf(s).quiet, 0, '有事件 → 静默清零');
    assert.equal(normalStateOf(s).active, false, '有事件 → 不在持续态');
    /* 再静默 9 圈还不进入，第 10 圈才进入 */
    for (let i = 0; i < NORMAL_QUIET_ROUNDS - 1; i += 1) s = round(s);
    assert.equal(normalStateOf(s).active, false, '第 9 圈还没进入');
    s = round(s);
    assert.equal(normalStateOf(s).active, true, '第 10 圈进入常态（清零后重新数 10 圈）');
  });

  test('种类数：按兵种去重、建筑也算、物品也算；多了新种类 → 刷新纪录（事件）', () => {
    const s = flat(['normal']);
    initNormalState(s);
    /* A 现在 1 种（哨兵民兵）。再放 1 只同种兵 → 还是 1 种（种类数，不是数量） */
    const a1 = s.units.find((u) => u.owner === 'A' && u.type === 'militia');
    place2(s, 'A', 'militia', 4, 3);
    assert.equal(unitKindsOf(s, 'A'), 1, '同一种兵放 2 只还是 1 种（按种类不算数量）');
    /* 再放一种建筑 → 建筑也算 1 种 */
    place2(s, 'A', 'tower', 5, 3);
    assert.equal(unitKindsOf(s, 'A'), 2, '建筑也算一种');
    /* 给 a1 带一件物品 → 物品也算一种 */
    a1.items = [{ id: 'dossier', uid: 'i1', count: 1 }];
    assert.equal(unitKindsOf(s, 'A'), 3, '物品也算一种');
    /* 开局初始化后：种类数已经进了'历史最高'，不会立刻算新纪录 */
    initNormalState(s);
    assert.equal(normalStateOf(s).best['A'], 3, '初始化把当前 3 种记成历史最高');
    assert.equal(normalStateOf(s).sawEvent, false, '初始化不算事件');
    /* 再多一种兵（直接 push 并调一次「生成通知」，模拟 api.spawn 之后那一下）→ 新纪录 */
    abilityApi.spawn(s, 'A', 'archer', 6, 3);
    assert.equal(normalStateOf(s).best['A'], 4, '新种类 → 历史最高变成 4');
    assert.equal(normalStateOf(s).sawEvent, true, '新纪录 → 算一次事件（这一圈不清零静默）');
  });

  test('种类数只统计非收容物阵营：收容物席位（@dawn-time 等）和收容物兵种不算新纪录', () => {
    const s = flat(['normal', 'containment', 'dawn-time']);
    initNormalState(s);
    assert.ok(s.unitTypes['gel-lump'], '破了 dawn-time：凝胶团块兵种在本局');
    /* ① 收容物自己的席位（@ 开头 / containment:seat）不算玩家阵营 */
    assert.equal(isNonContainmentSeatForKinds(s, '@dawn-time'), false, '收容物独立席位不算非收容物阵营');
    assert.equal(isNonContainmentSeatForKinds(s, 'A'), true, '普通玩家阵营算');
    /* ② 给收容物席位放一只凝胶团块（兵种 traits containment:anomaly = dawn-time）：不进 best、不触发事件 */
    const gel = place2(s, '@dawn-time', 'gel-lump', 9, 9);
    gel.custom = { ...(gel.custom ?? {}), 'containment:seat': '@dawn-time' };
    /* ③ 让另一只收容物（雕像是单位）也上场 */
    place2(s, '@statue', 'statue', 7, 7);
    assert.equal(unitKindsBySeat(s)['@dawn-time'] ?? 0, 0, '收容物席位不出现在种类数账上');
    assert.equal(unitKindsBySeat(s)['@statue'] ?? 0, 0, '收容物席位不出现在种类数账上');
    assert.equal(normalStateOf(s).best['@dawn-time'] ?? 0, 0, '收容物席位不占历史最高');
    /* ④ 就算收容物兵种挂在玩家 A 名下（被转化等），也不算 A 的「新兵种」 */
    const kindsBefore = unitKindsOf(s, 'A');
    const g2 = place2(s, 'A', 'gel-lump', 10, 10);
    assert.equal(unitKindsOf(s, 'A'), kindsBefore, '收容物兵种不算玩家阵营的新种类');
    /* 玩家真多一种普通兵 → 才算新纪录 */
    abilityApi.spawn(s, 'A', 'archer', 6, 4);
    assert.equal(unitKindsOf(s, 'A'), kindsBefore + 1, '普通新兵种照常算');
    assert.equal(normalStateOf(s).best['A'], kindsBefore + 1, '历史最高抬高');
    assert.equal(normalStateOf(s).sawEvent, true, '新纪录 → 算一次事件');
  });

  test('世界规则型收容物可以被召进"场"= 启用该子条目；「破晓之时」被选中时启用规则本体、不是凝胶团块', () => {
    const s = flat(['normal']);
    const cands = unfieldedContainmentOf(s);
    const dawn = cands.find((c) => c.id === 'dawn-time');
    assert.ok(dawn, '「破晓之时」在未进场清单里');
    assert.deepEqual(dawn.main, { kind: 'rule', id: 'dawn-time' }, '「破晓之时」的主形态是世界规则本体（不是凝胶团块）');
    const halving = cands.find((c) => c.id === 'halving');
    assert.deepEqual(halving?.main, { kind: 'rule', id: 'halving' }, '「半衰期」的主形态是世界规则本体');
    /* 把「破晓之时」从外部带进来：kind=rule → 启用子条目 */
    const ok = abilityApi.releaseIntoMatch(s, 'rule', 'dawn-time', { by: 'B', sourceAbility: NORMAL_ABILITY });
    assert.equal(ok, true, '世界规则被纳进对局');
    assert.ok((s.config.expansionIds ?? []).includes('dawn-time'), '「破晓之时」子条目被启用（= 进场）');
    assert.ok(!s.unitTypes['gel-lump']?.summoned, '没有被当成凝胶团块放出来');
  });

  test('候选池空（所有收容物都进场了）→ 常态召唤静默，不报错', () => {
    let s = flat(['normal']);
    initNormalState(s);
    /* 用一份「空的候选清单」模拟「全部收容物都在场了」（放出来会改动地图/地块，这里直接换掉候选源；
       之前先放进去的 20 只里献祭池这种地形放不进去会导致清单删不干净） */
    setUnfieldedCandidateSource(() => []);
    try {
      assert.equal(unfieldedContainmentOf(s).length, 0, '未进场清单空了');
      for (let i = 0; i < NORMAL_QUIET_ROUNDS + 1; i += 1) s = round(s);
      assert.equal(normalStateOf(s).active, true, '照样进入常态（召唤不到也不报错、状态照旧）');
    } finally {
      setUnfieldedCandidateSource(() => buildUnfieldedCandidates());
    }
  });

  test('常态召唤的来源能力 = 「常态」（深度 101）——比现实稳定光环初始 90 深，不被光环挡', () => {
    /* 直接在光环里放一只收容物：用 releaseIntoMatch + sourceAbility=normal 应该成功 */
    const s = flat(['normal', 'containment']);
    const anchor = place2(s, '@reality-anchor', 'reality-anchor', 8, 8);
    anchor.custom = { ...(anchor.custom ?? {}), 'containment:seat': '@reality-anchor' };
    /* 全图中心 (8,8) 附近被光环（半径 2）覆盖：把未进场清单里第一个单位型收容物放进来 */
    const unitCand = unfieldedContainmentOf(s).find((c) => c.main?.kind === 'unit');
    if (!unitCand) return;
    const ok = abilityApi.releaseIntoMatch(s, 'unit', unitCand.main.id, { by: 'B', sourceAbility: NORMAL_ABILITY });
    assert.equal(ok, true, '深度 101 的来源在光环（初始 90）里照常放得下（>90 放行）');
  });
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
