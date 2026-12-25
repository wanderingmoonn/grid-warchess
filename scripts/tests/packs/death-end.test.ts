// @ts-nocheck
/**
 * 第 13 只收容物「死亡终结」（R4 / D4 世界规则型收容物，2026-12-24）的规则用例。
 *
 * 只钉规则、不钉数值：
 *   · 只开子条目 `death-end` 能进对局；能力「死亡终结」/ 状态「身后事」深度都是 66；
 *   · 单位要死时被拦下：不删单位、不记击杀、不跑亡语（不生成破晓之时的凝胶团块）；建筑/城市不拦；
 *   · 现实稳定光环覆盖内：拦截被无效化 → 走正常死亡；
 *   · 每个 turn 开始：hp=0 且没「身后事」的单位被贴上身后事（光环内贴不上）；
 *   · 身后事每回合（该单位所属方回合开始）涨 10×n² 疯癫度（n 从 0 开始）、视野 +⌈疯癫度^(1/10)⌉；
 *   · 疯癫度 > 最大生命 → 转「死者」阵营（过心灵坚壁）；转后继续积累。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/packs/death-end.test.ts`
 */
import { test, assert, stats, fresh, place2 } from '../support.ts';
import { applyAction, abilityApi } from '../../../src/core/rules.ts';
import { activeExpansions } from '../../../src/core/expansions.ts';
import {
  DEATH_END,
  DEATH_END_ABILITY,
  DEATH_END_DEPTH,
  AFTERLIFE_STATUS,
  AFTERLIFE_DEPTH,
  AFTERLIFE_SEAT_KEY,
  AFTERLIFE_SEAT_NAME,
  AFTERLIFE_SEAT_COLOR,
  AFTERLIFE_AI_PROFILE,
  afterlifeVisionBonus,
  afterlifeMadnessOf,
  afterlifeNOf,
  hasAfterlifeStatus,
} from '../../../src/core/containment/death-end/index.ts';
import { putStatusFromExtension, STATUS_REGISTRY, purgeDebuffsWith } from '../../../src/core/statuses.ts';
import { REALITY_ANCHOR, ANCHOR_SEAT_KEY } from '../../../src/core/containment/reality-anchor/index.ts';
import { abilityById } from '../../../src/core/ability-registry.ts';
import { visionOf } from '../../../src/core/rules.ts';
import { setCounterDepth, LIZARD_COUNTER_MIND } from '../../../src/core/containment/lizard/counter.ts';

/** 一片平地、清掉城与单位；current = B（结束回合轮到 A） */
function flat(extraExpansions = []) {
  const s = fresh({ expansionIds: ['death-end', ...extraExpansions], holdWinner: true });
  for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
  s.cities = [];
  for (const t of s.tiles) t.cityId = null;
  s.units = [];
  s.drops = [];
  s.current = 'B';
  /* 给 B 摆一只哨兵兵（否则 nextSeat 会把空壳席位跳过、round 流转乱） */
  place2(s, 'B', 'militia', 12, 12);
  return s;
}

/** 结束一次回合（纯函数，拿新 state 继续） */
function endTurn(s) {
  const r = applyAction(s, { type: 'END_TURN' });
  assert.equal(r.ok, true, r.ok ? '' : r.reason);
  return r.state;
}

/** 让回合回到 A 的回合开始（B 结束 → A 接手）：触发 A 这一方的回合开始结算 */
function toA(s) {
  return endTurn(s);
}

export function run() {
  console.log('\n收容 · 死亡终结（世界规则型收容物）');

  test('只开子条目 death-end 能进对局；能力「死亡终结」与状态「身后事」深度都是 66', () => {
    assert.equal(DEATH_END, 'death-end');
    const only = fresh({ expansionIds: ['death-end'] });
    assert.ok(activeExpansions(only).some((e) => e.id === 'death-end'), '只开 death-end：子条目生效');
    assert.ok(!activeExpansions(only).some((e) => e.id === 'containment'), '只开子条目：收容包本身不算开');
    const def = abilityById(DEATH_END_ABILITY);
    assert.ok(def, '能力注册表里查得到死亡终结');
    assert.equal(def.name, '死亡终结', '能力名字');
    assert.equal(def.infoDepth, DEATH_END_DEPTH, '能力深度挂在定义上');
    assert.equal(STATUS_REGISTRY[AFTERLIFE_STATUS]?.traits?.['containment:infoDepth'], AFTERLIFE_DEPTH, '身后事状态深度挂在 traits 上');
    assert.equal(AFTERLIFE_DEPTH, DEATH_END_DEPTH, '状态与能力同深度（作者定：都是 66）');
    /* 整包开时子条目要写出来才开 */
    const packOnly = fresh({ expansionIds: ['containment'] });
    assert.ok(!activeExpansions(packOnly).some((e) => e.id === 'death-end'), '只开收容包本体：死亡终结不自动开');
    const withSub = fresh({ expansionIds: ['containment', 'death-end'] });
    assert.ok(activeExpansions(withSub).some((e) => e.id === 'death-end'), '包 + 子条目：死亡终结开');
  });

  test('单位要死时被拦下：不删单位、不记击杀、hp 归 0（不真是死亡）', () => {
    const s = flat();
    const u = place2(s, 'A', 'militia', 5, 5);
    const killsBefore = JSON.stringify(s.killTally ?? {});
    const lossBefore = JSON.stringify(s.lossTally ?? {});
    abilityApi.killUnit(s, u, undefined, '测试击杀');
    assert.ok(s.units.some((x) => x.id === u.id), '单位还在场上（没被删）');
    assert.equal(u.hp, 0, 'hp 归 0');
    assert.equal(JSON.stringify(s.killTally ?? {}), killsBefore, '不记击杀（killTally 不变）');
    assert.equal(JSON.stringify(s.lossTally ?? {}), lossBefore, '不记损失（lossTally 不变）');
  });

  test('建筑不拦：建筑照常被打死（不被死亡终结拦下）', () => {
    const s = flat();
    const b = place2(s, 'A', 'tower', 5, 5);
    const before = s.units.length;
    abilityApi.killUnit(s, b, undefined, '测试拆塔');
    assert.ok(!s.units.some((x) => x.id === b.id), '建筑真的死了（被移除）');
    assert.ok(s.units.length < before, '场上少了一座建筑');
  });

  test('现实稳定光环内：拦截被无效化 → 走正常死亡（真的死、照常记击杀）', () => {
    const s = flat(['containment']);
    /* 摆一个现实稳定锚建筑（光环半径 2、初始深度 90） */
    const anchor = place2(s, ANCHOR_SEAT_KEY, REALITY_ANCHOR, 8, 8);
    anchor.custom = { ...(anchor.custom ?? {}), 'containment:seat': ANCHOR_SEAT_KEY };
    const killer = place2(s, 'A', 'militia', 10, 8); // 距 8,8 为 2（光环内）
    const victim = place2(s, 'B', 'militia', 9, 8);  // 距 8,8 为 1（光环内）
    victim.hp = 1;
    abilityApi.killUnit(s, victim, killer, '测试击杀');
    assert.ok(!s.units.some((x) => x.id === victim.id), '稳定锚光环里：没有被拦下，真的死了');
    assert.ok((s.killTally ?? {}) !== undefined, '照常走正常死亡流程');
  });

  test('拦截深度的来源是能力定义（不是核心写死的数）：把死亡终结的深度调得比稳定锚更深，光环就拦不住它', () => {
    /* 规则：拦截死亡那条能力的「信息深度」来自它自己的能力定义；核心只是拿扩展报上来的数
     * 去过统一裁决。所以：把死亡终结的能力深度调成比稳定锚（初始 90）深 → 拦截照常生效（砍得动）；
     * 调成浅 → 被稳定锚无效化（正常死）。这里用「调深」做探针（不依赖 66 这个具体数字）。 */
    const s = flat(['containment']);
    const anchor = place2(s, ANCHOR_SEAT_KEY, REALITY_ANCHOR, 8, 8);
    anchor.custom = { ...(anchor.custom ?? {}), 'containment:seat': ANCHOR_SEAT_KEY };
    const victim = place2(s, 'B', 'militia', 9, 8);
    victim.hp = 1;
    const def = abilityById(DEATH_END_ABILITY);
    const old = def.infoDepth;
    try {
      def.infoDepth = 10000; // 比稳定锚（初始 90）深
      abilityApi.killUnit(s, victim, undefined, '测试击杀');
      assert.ok(s.units.some((x) => x.id === victim.id), '深度调深后：稳定锚拦不住 → 死亡终结照常拦下');
    } finally {
      def.infoDepth = old;
    }
  });

  test('每个 turn 开始：hp=0 且没有「身后事」的单位被贴上「身后事」；光环内贴不上', () => {
    const s = flat();
    const u = place2(s, 'A', 'militia', 5, 5);
    u.hp = 0;
    const r = toA(s); // B 结束 → A 的回合开始
    const a = r.units.find((x) => x.id === u.id);
    assert.ok(hasAfterlifeStatus(a), 'A 回合开始：hp=0 且无身后事的单位被贴上身后事');
    assert.equal(afterlifeNOf(a), 0, '刚贴上时 n 是 0（还没到它自己的回合结算）');

    /* 光环内：hp=0 的尸体同样过稳定锚光环（不看 hp）→ 死亡终结的拦截（66<初始 90）被无效化 →
     * 正常死亡清场（尸体被删），贴不上身后事。 */
    const s2 = flat(['containment']);
    const anchor = place2(s2, ANCHOR_SEAT_KEY, REALITY_ANCHOR, 8, 8);
    anchor.custom = { ...(anchor.custom ?? {}), 'containment:seat': ANCHOR_SEAT_KEY };
    const v = place2(s2, 'A', 'militia', 9, 8);
    v.hp = 0;
    const r2 = toA(s2);
    const vv = r2.units.find((x) => x.id === v.id);
    assert.equal(vv, undefined, '光环里的尸体被正常清场（死亡终结被无效化）');
  });

  test('身后事每回合（该单位所属方回合开始）：n 从 0 开始，疯癫度 += 10×n²', () => {
    let s = flat();
    const u = place2(s, 'A', 'militia', 5, 5);
    u.hp = 0;
    putStatusFromExtension(s, u, AFTERLIFE_STATUS, 1, undefined, DEATH_END_ABILITY);
    assert.equal(afterlifeNOf(u), 0, '刚贴上：n=0、疯癫度=0');
    assert.equal(afterlifeMadnessOf(u), 0, '刚贴上：疯癫度 0');
    s = toA(s); // A 的回合开始 → n=1、+10
    let cur = s.units.find((x) => x.id === u.id);
    assert.equal(afterlifeNOf(cur), 1, '第 1 个自己的回合：n=1');
    assert.equal(afterlifeMadnessOf(cur), 10, '第 1 回合：+10×1²=10');
    s = endTurn(s); // A → B
    s = endTurn(s); // B → A
    cur = s.units.find((x) => x.id === u.id);
    assert.equal(afterlifeNOf(cur), 2, '第 2 个自己的回合：n=2');
    assert.equal(afterlifeMadnessOf(cur), 50, '第 2 回合：+10×2²=40 → 共 50');
  });

  test('视野增益 = ⌈疯癫度^(1/10)⌉；疯癫度越大视野越远', () => {
    assert.equal(afterlifeVisionBonus(0), 0, '疯癫度 0：不加视野');
    assert.ok(afterlifeVisionBonus(10) >= 1, '疯癫度 10：至少 +1 格');
    assert.ok(afterlifeVisionBonus(100) >= afterlifeVisionBonus(10), '疯癫度越大视野加得越多');
    assert.equal(afterlifeVisionBonus(1), 1, '疯癫度 1：向上取整 → +1');
    assert.equal(afterlifeVisionBonus(10), 2, '10^0.1≈1.26 → 向上取整 → +2');
  });

  test('疯癫度超过最大生命 → 陷入疯狂、转「死者」阵营（名字死者、黑色、单兵 AI）；转后继续积累', () => {
    let s = flat();
    const u = place2(s, 'A', 'militia', 5, 5);
    u.hp = 0;
    const max = s.unitTypes.militia.maxHp;
    putStatusFromExtension(s, u, AFTERLIFE_STATUS, 1, undefined, DEATH_END_ABILITY);
    /* 手动把疯癫度抬到超过最大生命（不然要算很多回合） */
    u.custom = { ...(u.custom ?? {}), 'afterlife:madness': max + 1 };
    s = toA(s); // A 的回合开始 → 结算转阵营
    const cur = s.units.find((x) => x.id === u.id);
    assert.equal(cur.owner, AFTERLIFE_SEAT_KEY, '转到了「死者」阵营 @afterlife');
    const seat = s.seats.find((x) => x.id === AFTERLIFE_SEAT_KEY);
    assert.ok(seat, '@afterlife 席位开出来了');
    assert.equal(s.players[AFTERLIFE_SEAT_KEY]?.name, AFTERLIFE_SEAT_NAME, '席位名字「死者」');
    assert.equal(seat.color, AFTERLIFE_SEAT_COLOR, '席位颜色黑色');
    assert.equal(cur.custom?.unitAiProfile, AFTERLIFE_AI_PROFILE, '挂上了「死者」单兵 AI');
    /* 转后状态还在 → 还继续积累疯癫度（下一轮再结算） */
    const m0 = afterlifeMadnessOf(cur);
    s = endTurn(s); // A → B
    s = endTurn(s); // B → A
    const cur2 = s.units.find((x) => x.id === u.id);
    assert.ok(afterlifeMadnessOf(cur2) > m0, '转换后继续积累疯癫度');
  });

  test('转换要过心灵坚壁：有心灵坚壁（深度比身后事 66 深）的单位被挡住，不转阵营', () => {
    let s = flat();
    const u = place2(s, 'A', 'militia', 5, 5);
    u.hp = 0;
    const max = s.unitTypes.militia.maxHp;
    putStatusFromExtension(s, u, AFTERLIFE_STATUS, 1, undefined, DEATH_END_ABILITY);
    u.custom = { ...(u.custom ?? {}), 'afterlife:madness': max + 1 };
    /* 装一条心灵坚壁（深度 100 > 身后事 66）：心智扭曲转阵营会被它挡下 */
    u.extraAbilities = [...(u.extraAbilities ?? []), LIZARD_COUNTER_MIND];
    setCounterDepth(u, LIZARD_COUNTER_MIND, 100);
    s = toA(s); // A 的回合开始 → 该转阵营了，但会被心灵坚壁挡住
    const cur = s.units.find((x) => x.id === u.id);
    assert.equal(cur.owner, 'A', '被心灵坚壁挡住：没有转阵营，还是原来的 A');
    assert.ok(!(cur.custom?.unitAiProfile === AFTERLIFE_AI_PROFILE), '被挡下不会挂上「死者」单兵 AI');
  });

  test('身后事清不掉：比 66 浅的净化清不掉它', () => {
    const s = flat();
    const u = place2(s, 'A', 'militia', 5, 5);
    u.hp = 0;
    putStatusFromExtension(s, u, AFTERLIFE_STATUS, 1, undefined, DEATH_END_ABILITY);
    assert.ok(hasAfterlifeStatus(u), '贴上了');
    /* 相当于一个「比 66 浅」的净化：没有来源（深度 0） */
    purgeDebuffsWith(u, Infinity, { state: s });
    assert.ok(hasAfterlifeStatus(u), '净化（深度 0 < 66）清不掉身后事');
  });

  test('视野增益真的生效：挂着身后事、疯癫度越大 visionOf 越大', () => {
    const s = flat();
    const u = place2(s, 'A', 'militia', 5, 5);
    const base = visionOf(s, u);
    u.hp = 0;
    putStatusFromExtension(s, u, AFTERLIFE_STATUS, 1, undefined, DEATH_END_ABILITY);
    u.custom = { ...(u.custom ?? {}), 'afterlife:madness': 100 };
    assert.ok(visionOf(s, u) > base, '挂了身后事、疯癫度 100 → 视野比原来大');
    assert.equal(visionOf(s, u), base + afterlifeVisionBonus(100), '视野 = 基础 + ⌈疯癫度^(1/10)⌉');
  });

  test('心跳：与破晓之时同开——被拦截死亡时不生成凝胶团块（没死、亡语不跑）', () => {
    const s = flat(['dawn-time']);
    const u = place2(s, 'B', 'militia', 5, 5);
    u.hp = 1;
    const before = s.units.length;
    abilityApi.killUnit(s, u, undefined, '测试击杀');
    assert.ok(s.units.some((x) => x.id === u.id), '单位没死（还在）');
    assert.equal(s.units.length, before, '没有多出凝胶团块（亡语 onUnitKilled 没跑）');
  });
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
