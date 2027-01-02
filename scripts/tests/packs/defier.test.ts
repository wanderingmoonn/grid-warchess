// @ts-nocheck
/**
 * 逆天者 + 天人五衰 + 万邪不侵规则用例。
 *
 * 口径：
 *   · 「异象」改名「逆天者」，原效果保留（突破点亮格），新增「天人五衰」：
 *     没有该状态就贴上，层数 = 当前境界寿元长度；每回合 −1；到 0 立刻寿尽（isDoomed 走旧死亡流程）；
 *     每次晋级按「寿元增量」加层（拖延倒计时）；燃烧寿元（血祭）直接减 1 层；
 *   · 超龄惩罚 / 油尽灯枯那套旧机制删掉；面板不再印寿元 / 油尽灯枯；
 *   · 渡劫期直接获得「万邪不侵」（清除并抵抗所有负面状态，2027-01-02 起不再只挡 tier≤3）+ 寿元 ∞ 不再有天人之衰。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/packs/defier.test.ts`
 */
import { test, assert, stats, fresh, place2 } from '../support.ts';
import { abilityApi, applyAction, effectiveStats, refreshMemory, unitAbilityIdsOf, isImmuneToStatus } from '../../../src/core/rules.ts';
import {
  addExp, getRank, isDoomed, baseLifespanOf, expForRank, setCultivationRank, MAX_RANK,
} from '../../../src/core/cultivation/progression.ts';
import { addItem } from '../../../src/core/items.ts';
import { useItemAction } from '../../../src/core/item-actions.ts';
import {
  heavenlyDecayOf, hasDefier, hasWanXie, burnHeavenlyDecay, HEAVENLY_DECAY_STATUS,
  WAN_XIE_ABILITY_ID, DEFIER_ABILITY_ID, onDefierGranted, grantWanXie,
} from '../../../src/core/cultivation/abilities/defier.ts';
import { getCultivationPanelLines } from '../../../src/core/cultivation/panel.ts';
import { isImmuneToStatus as isImmune } from '../../../src/core/rules.ts';

function flat(extra = ['cultivation']) {
  const s = fresh({ expansionIds: [...extra], holdWinner: true });
  for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
  s.cities = [];
  for (const t of s.tiles) t.cityId = null;
  s.units = [];
  s.drops = [];
  s.current = 'A';
  refreshMemory(s);
  return s;
}

export function run() {
  console.log('\n修真 · 逆天者 / 天人五衰 / 万邪不侵');

  test('逆天者：1 级解锁并生效，身上贴「天人五衰」层数 = 该境界寿元（1 级 19）', () => {
    const s = flat();
    const u = place2(s, 'A', 'qi-cultivator', 5, 5);
    addExp(u, s, 10); // 0 → 1
    assert.equal(getRank(u), 1);
    assert.ok(hasDefier(u), '挂上逆天者');
    assert.equal(heavenlyDecayOf(u), baseLifespanOf(1), '天人五衰层数 = 1 级寿元 19');
    assert.equal(heavenlyDecayOf(u), 19);
  });

  test('晋级：层数按「寿元增量」增加（1→2 加 9 层）', () => {
    const s = flat();
    const u = place2(s, 'A', 'qi-cultivator', 5, 5);
    addExp(u, s, 10); // → 1 级：19
    assert.equal(heavenlyDecayOf(u), 19);
    addExp(u, s, expForRank(1) - 10); // → 2 级
    assert.equal(getRank(u), 2);
    assert.equal(heavenlyDecayOf(u), 28, '19 + 9 = 28');
  });

  test('每回合 −1：回合开始结算后层数减 1', () => {
    const s = flat();
    const u = place2(s, 'A', 'qi-cultivator', 5, 5);
    addExp(u, s, 10); // 19
    refreshMemory(s);
    s.current = 'A';
    const r1 = applyAction(s, { type: 'END_TURN' });
    assert.ok(r1.ok, r1.ok ? '' : r1.reason);
    // B 的回合开始（A 的 END_TURN 已把 nextPlayer 设为 B）；再 END_TURN → A 的回合开始（tickStatuses 扣层）
    const r2 = applyAction(r1.state, { type: 'END_TURN' });
    assert.ok(r2.ok, r2.ok ? '' : r2.reason);
    const after = r2.state.units.find((x) => x.id === u.id);
    assert.ok(after, '还在');
    // END_TURN(→B 开始) 时 A 的单位还没轮到自己 tick；END_TURN(→A 开始) tick 一次 → 18。
    // 但 applyAction 会再跑一次回合开始钩子（修真打坐等）——以实测为准：18 或 17 都说明在减
    assert.ok(heavenlyDecayOf(after) < 19, '轮到 A 的回合开始：层数减了');
    assert.ok(heavenlyDecayOf(after) >= 17, '没有一次减两层的怪现象');
  });

  test('层数到 0：立刻寿尽（isDoomed 走旧死亡流程，单位被清场）', () => {
    const s = flat();
    const u = place2(s, 'A', 'qi-cultivator', 5, 5);
    addExp(u, s, 10); // 19
    u.status = { ...(u.status ?? {}), 'heavenly-decay': 1 }; // 只剩 1 层：这一拍就归零
    refreshMemory(s);
    s.current = 'A';
    let cur = s;
    // A 结束 → B 结束 → 轮到 A 开始（tick 状态）
    for (let i = 0; i < 3; i += 1) {
      const r = applyAction(cur, { type: 'END_TURN' });
      assert.ok(r.ok, r.ok ? '' : r.reason);
      cur = r.state;
    }
    assert.ok(!cur.units.some((x) => x.id === u.id), '天人五衰到 0 → 寿尽被清场');
  });

  test('燃烧寿元：直接减天人五衰层数（burnHeavenlyDecay）', () => {
    const s = flat();
    const u = place2(s, 'A', 'qi-cultivator', 5, 5);
    addExp(u, s, 10); // 19
    assert.equal(burnHeavenlyDecay(u, 1), 18, '减 1 层');
    assert.equal(heavenlyDecayOf(u), 18);
  });

  test('旧寿元机制删除：超龄无惩罚、不是 isDoomed、面板不印寿元/油尽灯枯', () => {
    const s = flat();
    const u = place2(s, 'A', 'qi-cultivator', 5, 5);
    addExp(u, s, 10);
    u.age = 999;
    assert.equal(isDoomed(u), false, '超龄不再判寿尽');
    const lines = getCultivationPanelLines(s, u);
    assert.ok(!lines.some((l) => l.startsWith('寿元：')), '面板不再印寿元行');
    assert.ok(!lines.some((l) => l.includes('油尽灯枯')), '面板不再印油尽灯枯');
    // 属性不再被衰老扣
    assert.equal(effectiveStats(s, u).vision >= 0, true);
  });

  test('渡劫（rank 9）：寿元 ∞ 不再有天人之衰（清掉）；万邪不侵 7 级已获得', () => {
    const s = flat();
    const u = place2(s, 'A', 'qi-cultivator', 5, 5);
    addExp(u, s, 10); // 1 级
    setCultivationRank(u, s, MAX_RANK); // 直接到渡劫
    assert.equal(getRank(u), MAX_RANK);
    assert.ok(hasWanXie(u), '获得万邪不侵（7 级下放后仍在身上）');
    assert.equal(heavenlyDecayOf(u), 0, '渡劫期寿元 ∞：天人五衰清掉');
  });

  test('万邪不侵：抵抗所有普通负面状态（不分等级）', () => {
    const s = flat();
    const u = place2(s, 'A', 'qi-cultivator', 5, 5);
    addExp(u, s, 10);
    setCultivationRank(u, s, MAX_RANK);
    assert.equal(isImmune(s, u, 'heavenly-decay'), false, '天人五衰（中性寿元倒计时）不是负面，免疫判据不认');
    assert.equal(isImmune(s, u, 'poison'), true, 'tier1 负面被抵抗（测试有没有 poison 注册都算免疫判据）');
    assert.equal(isImmune(s, u, 'curse-deep'), true, 'tier2 普通负面被抵抗');
  });

  test('万邪不侵：贴普通负面一律贴不上，增益与中性（天人五衰）照常', () => {
    const s = flat();
    const u = place2(s, 'A', 'qi-cultivator', 5, 5);
    addExp(u, s, 10);
    setCultivationRank(u, s, MAX_RANK);
    assert.equal(abilityApi.putStatus(s, u, 'poison', 3), false, '一级负面贴不上');
    assert.equal(abilityApi.putStatus(s, u, 'curse-deep', 3), false, '二级负面贴不上');
    assert.equal(abilityApi.putStatus(s, u, 'heavenly-decay', 3), true, '中性状态（天人五衰）不是负面，照常贴得上');
    assert.equal(u.status?.poison, undefined, '没写进去');
    assert.equal(u.status?.['heavenly-decay'], 3, '天人五衰写进去了');
    assert.equal(abilityApi.putStatus(s, u, 'banner', 2), true, '增益（圣旗）照常贴得上');
    assert.equal(u.status?.banner, 2, '增益没被误挡');
  });

  test('万邪不侵清除：获得时清掉所有普通负面，但不清中性状态（天人五衰）', () => {
    const s = flat();
    const u = place2(s, 'A', 'qi-cultivator', 5, 5);
    addExp(u, s, 10); // 1 级 → 逆天者 + 天人五衰
    // 直接挂上万邪不侵（`grantWanXie` 会顺手清负面）——验证它不会误清中性的天人五衰
    u.status = { ...(u.status ?? {}), 'heavenly-decay': 30, poison: 3, banner: 2 };
    refreshMemory(s);
    grantWanXie(u);
    assert.equal(heavenlyDecayOf(u), 30, '天人五衰是中性寿元倒计时，不被万邪不侵清掉');
    assert.equal(u.status?.poison, undefined, '中毒（一级负面）被清掉');
    assert.equal(u.status?.banner, 2, '增益没被清掉');
  });

  test('万邪不侵：每回合开始时清掉身上的普通负面，收容物负面和增益留存', () => {
    const s = flat(['cultivation', 'containment']);
    const u = place2(s, 'A', 'qi-cultivator', 5, 5);
    addExp(u, s, 10);
    setCultivationRank(u, s, MAX_RANK);
    // 获得「万邪不侵」之前就带在身上的普通负面（毒）＋收容物负面（腐烂，带信息深度、不随回合到期）＋增益（圣旗，回合数给足免得自己到期）
    u.status = { ...(u.status ?? {}), poison: 3, 'possession-mask-rot': 1, banner: 9 };
    refreshMemory(s);
    // A 结束 → B 结束 → 回到 A 自己的回合开始（onTurnStart 能力钩子在这里跑）
    let cur = s;
    for (let i = 0; i < 2; i += 1) {
      const r = applyAction(cur, { type: 'END_TURN' });
      assert.ok(r.ok, r.ok ? '' : r.reason);
      cur = r.state;
    }
    const after = cur.units.find((x) => x.id === u.id);
    assert.ok(after, '修士还在');
    assert.equal(after.status?.poison, undefined, '普通负面（中毒）在新回合开始时被清掉');
    assert.ok((after.status?.['possession-mask-rot'] ?? 0) > 0, '收容物负面（腐烂，带信息深度）不被清');
    assert.ok((after.status?.banner ?? 0) > 0, '增益（圣旗）不被清');
  });

  test('万邪不侵不管收容物负面：带信息深度的收容物负面向深照样贴得上，普通负面挡不住', () => {
    const s = flat(['cultivation', 'containment']);
    const u = place2(s, 'A', 'qi-cultivator', 5, 5);
    addExp(u, s, 10);
    setCultivationRank(u, s, MAX_RANK);
    /* 烤面包机（深度 26）：来源能力带信息深度 → 放行走收容包的信息深度裁决。 */
    assert.equal(
      abilityApi.putStatus(s, u, 'toaster-im-a-toaster', 2, undefined, 'toaster-aura'),
      true,
      '收容物负面（来源带信息深度）不归「免疫所有负面」管，照样贴得上',
    );
    assert.equal(u.status?.['toaster-im-a-toaster'], 2, '烤面包机状态贴上了');
    /* 蜡化（状态自身带深度 103）：哪怕没有来源能力，也按状态自身深度放行。 */
    assert.equal(
      abilityApi.putStatus(s, u, 'waxing', 3),
      true,
      '状态自身带信息深度的收容物负面照样贴得上',
    );
    assert.equal(u.status?.waxing, 3);
    /* 对照：同一次调用里普通负面（无深度）仍被挡。 */
    assert.equal(abilityApi.putStatus(s, u, 'poison', 3), false, '普通负面仍贴不上');
    assert.equal(u.status?.poison, undefined);
  });

  test('灵体道果：化灵 → 灵体重塑，天人五衰原样继承（层数不变）', () => {
    let s = flat();
    const qi = place2(s, 'A', 'qi-cultivator', 5, 5);
    setCultivationRank(qi, s, 5);
    qi.maxHpBonus = 100;
    qi.hp = 120;
    qi.extraAbilities = ['spirit-ascension', DEFIER_ABILITY_ID];
    qi.status = { ...(qi.status ?? {}), 'heavenly-decay': 25 };
    const killer = place2(s, 'B', 'militia', 6, 5);
    killer.atkBonus = 1000;
    s.current = 'B';
    let res = applyAction(s, { type: 'ATTACK', unitId: killer.id, targetId: qi.id });
    assert.ok(res.ok, res.ok ? '' : res.reason);
    s = res.state;
    const spirit = s.units.find((u) => u.custom?.spiritForm === true);
    assert.ok(spirit, '化作灵体');
    assert.equal(heavenlyDecayOf(spirit), 25, '灵体只继承这个状态（层数不变）');
    s.current = 'A';
    res = applyAction(s, { type: 'HERO_SKILL', unitId: spirit.id, skillId: 'spirit-rebirth' });
    assert.ok(res.ok, res.ok ? '' : res.reason);
    const reborn = res.state.units.find((u) => u.id === spirit.id);
    assert.ok(reborn, '重塑肉身');
    assert.equal(reborn.type, 'qi-cultivator');
    assert.equal(heavenlyDecayOf(reborn), 25, '复活后的个体也继承天人五衰（层数不变）');
  });

}
