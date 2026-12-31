// @ts-nocheck
/**
 * 「收容」第二只收容物「增殖蜡像」（wax-effigy）的用例。
 *
 * 设计定稿：`docs/DESIGN-CONTAINMENT-WAX-2026-12-17.md`。
 * 单独跑：`node --experimental-strip-types scripts/tests/packs/wax.test.ts`
 */
import { pathToFileURL } from 'node:url';
import { test, assert, fresh, place2, stats } from '../support.ts';
import { expansionById } from '../../../src/core/expansions.ts';
import { refreshMemory, attacksPerTurn, applyAction, abilityApi, cloneState } from '../../../src/core/rules.ts';
import { CONTAINMENT } from '../../../src/core/containment-packs.ts';
import { abilityById } from '../../../src/core/ability-registry.ts';
import { effectiveStats } from '../../../src/core/rules.ts';
import { playerView, visibleTilesForUnit } from '../../../src/core/fog.ts';
import * as waxArtMod from '../../../src/core/containment/wax/art.ts';
import { unitAiClaimsOf } from '../../../src/core/unit-ai.ts';
import { levelById } from '../../../src/core/level.ts';
import { createMatch, DEFAULT_CONFIG } from '../../../src/core/setup.ts';

function flat() {
  const s = fresh({ expansionIds: ['containment'], holdWinner: true });
  for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
  s.units = [];
  refreshMemory(s);
  return s;
}

export function run() {
  console.log('\n增殖蜡像（wax-effigy）');

  test('S0 数值：生命 30 / 护甲 5 / 移动 3 / 射程 1 / 视野 4 / 攻击 10 / 攻次 1 / 无溅射', () => {
    const s = flat();
    const d = s.unitTypes['wax-effigy'];
    assert.ok(d, 'wax-effigy 应该进 unitTypes');
    assert.equal(d.maxHp, 30);
    assert.equal(d.armor, 5);
    assert.equal(d.move, 3);
    assert.equal(d.range, 1);
    assert.equal(d.vision, 4);
    assert.equal(d.atk, 10);
    assert.equal(d.burst, 1);
    assert.ok(!d.splash && (d.splashRadius ?? 0) === 0, '没有溅射半径');
  });

  test('出处：不可造、独立席位（不靠友伤/不受控补丁）、能力=增殖/同化/熔甲/锁血', () => {
    const s = flat();
    const d = s.unitTypes['wax-effigy'];
    assert.equal(d.summonedOnly, true, '不可造（只能由关卡生成）');
    assert.deepEqual(d.abilities, ['wax-proliferate', 'wax-assimilate', 'wax-melt-armor', 'wax-ward'], '增殖 + 同化 + 熔甲 + 锁血');
    const w = place2(s, 'B', 'wax-effigy', 5, 5);
    assert.equal(attacksPerTurn(s, w), 1, '每回合攻击次数 1');
  });

  test('S0 扩展包登记：四个能力登记在收容包里（规则书/兵种面板能查到）', () => {
    const e = expansionById('containment');
    assert.ok(e, '收容包在');
    const ids = (e.abilities ?? []).map((a) => a.id);
    for (const id of ['wax-proliferate', 'wax-assimilate', 'wax-melt-armor', 'wax-ward']) {
      assert.ok(ids.includes(id), `能力 ${id} 要在 CONTAINMENT.abilities 里`);
    }
    assert.ok((e.units ?? []).some((u) => u.id === 'wax-effigy'), '蜡像兵种要在 CONTAINMENT.units 里');
  });
  test('S1 增殖：每只蜡像每 3 个自己方回合在相邻空格复制一只满血蜡像（各自计数）', () => {
    const s = flat();
    const w = place2(s, 'B', 'wax-effigy', 5, 5);
    s.current = 'A';
    // A 结束 → B 回合开始（第 1 个自己方回合）：还在计数，不复制
    let st = applyAction(st0(s), { type: 'END_TURN' }).state;
    assert.equal(st.current, 'B');
    assert.equal(st.units.filter((u) => u.type === 'wax-effigy').length, 1, '第 1 个自己方回合不复制');
    // 第 2 个：仍不复制
    st = applyAction(st, { type: 'END_TURN' }).state; // B→A
    st = applyAction(st, { type: 'END_TURN' }).state; // A→B
    assert.equal(st.units.filter((u) => u.type === 'wax-effigy').length, 1, '第 2 个自己方回合不复制');
    // 第 3 个：复制一只相邻的满血蜡像
    st = applyAction(st, { type: 'END_TURN' }).state; // B→A
    st = applyAction(st, { type: 'END_TURN' }).state; // A→B（第 3 个自己方回合）
    const waxes = st.units.filter((u) => u.type === 'wax-effigy');
    assert.equal(waxes.length, 2, '第 3 个自己方回合：复制出 1 只');
    const child = waxes.find((u) => u.id !== w.id);
    assert.ok(child, '新蜡像是另一只');
    assert.equal(Math.abs(child.x - w.x) + Math.abs(child.y - w.y), 1, '复制在相邻格');
    assert.equal(child.hp, 30, '满血');
    // 新蜡像从 0 计数：下一回合（第 4 个自己方回合）还不会立刻复制
    st = applyAction(st, { type: 'END_TURN' }).state; // B→A
    st = applyAction(st, { type: 'END_TURN' }).state; // A→B
    assert.equal(st.units.filter((u) => u.type === 'wax-effigy').length, 2, '新蜡像从 0 计，不会马上又复制');
  });

  test('S1 增殖：四邻格都被占就不复制（不报错）；没有复制上限', () => {
    const s = flat();
    const w = place2(s, 'B', 'wax-effigy', 5, 5);
    // 占满四个邻格（2026-12-31：同层建筑不占格了，改用**同层非建筑**——拿民兵把四邻占住）
    for (const [x, y] of [[5, 4], [5, 6], [4, 5], [6, 5]]) place2(s, 'A', 'militia', x, y);
    s.current = 'A';
    let st = st0(s);
    for (let i = 0; i < 6; i++) st = applyAction(st, { type: 'END_TURN' }).state;
    /* 2026-12-31：同层「建筑」不占格（自家/友军建筑能站人）→ 四个邻格放塔**拦不住**蜡像复制了。
     * 这条规则要守的是「四邻格被占满 → 不复制」：现在用**同层非建筑**把四邻格占满。 */
    assert.equal(st.units.filter((u) => u.type === 'wax-effigy').length, 1, '邻格全满：不复制');
    // 没有复制上限：5 只独立的蜡像（互不相邻）各过 3 个自己方回合 → 各复制 1 只 → 10 只
    const s2 = flat();
    const spots = [[2, 2], [8, 2], [2, 8], [8, 8], [5, 5]];
    for (const [x, y] of spots) place2(s2, 'B', 'wax-effigy', x, y);
    s2.current = 'A';
    let st2 = st0(s2);
    for (let i = 0; i < 6; i++) st2 = applyAction(st2, { type: 'END_TURN' }).state;
    assert.ok(st2.units.filter((u) => u.type === 'wax-effigy').length >= 10, '无复制上限（5 只 → 各复制 1 → ≥10）');
  });
  test('S2 锁血：全场只剩 1 只蜡像 → 挨打血量不变；出现第 2 只就恢复掉血', () => {
    const s = flat();
    const w = place2(s, 'B', 'wax-effigy', 5, 5);
    const m = place2(s, 'A', 'militia', 5, 4); // 13 攻 - 5 甲 = 8 伤害
    s.current = 'A';
    // 只剩这 1 只蜡像：打它 → 血量不变（30）
    const r1 = applyAction(s, { type: 'ATTACK', unitId: m.id, targetId: w.id });
    assert.equal(r1.ok, true);
    assert.equal(r1.state.units.find((u) => u.id === w.id)?.hp, 30, '只剩 1 只 → 挨打血量不变化');
    // 第 2 只出现（摆一只新的）→ 不再锁血：再打能掉血
    const s2 = flat();
    const a1 = place2(s2, 'B', 'wax-effigy', 5, 5);
    place2(s2, 'B', 'wax-effigy', 9, 9);
    const m2 = place2(s2, 'A', 'militia', 5, 4);
    s2.current = 'A';
    const r2 = applyAction(s2, { type: 'ATTACK', unitId: m2.id, targetId: a1.id });
    assert.equal(r2.ok, true);
    const hp2 = r2.state.units.find((u) => u.id === a1.id)?.hp;
    assert.ok(hp2 < 30, `有 2 只时不锁血：应该掉血（现在 hp=${hp2}）`);
  });

  test('S2 锁血：有 2 只时能掉血；打剩 1 只后又锁血', () => {
    const s = flat();
    const w1 = place2(s, 'B', 'wax-effigy', 5, 5);
    const w2 = place2(s, 'B', 'wax-effigy', 9, 9);
    // 用远程打（蜡像射程 1 反击不到，免得被同化干扰）——找射程 ≥2 的兵
    const archer = place2(s, 'A', 'archer', 5, 3);
    s.current = 'A';
    const r1 = applyAction(s, { type: 'ATTACK', unitId: archer.id, targetId: w1.id });
    assert.equal(r1.ok, true, r1.ok ? '' : r1.reason);
    const hp1 = r1.state.units.find((u) => u.id === w1.id)?.hp;
    assert.ok(hp1 !== undefined && hp1 < 30, `2 只时能掉血（hp=${hp1}）`);
    // 第 2 只死了（手动设 0 血，不经过伤害）→ 只剩 1 只 → 再打 w1 血不变
    const st = cloneState(r1.state); // state.itemTable 带函数不能 structuredClone
    st.units.find((u) => u.id === w2.id).hp = 0;
    const mm = st.units.find((u) => u.id === archer.id);
    mm.acted = false; mm.moved = false; mm.attacksLeft = undefined;
    const r2 = applyAction(st, { type: 'ATTACK', unitId: archer.id, targetId: w1.id });
    assert.equal(r2.ok, true, r2.ok ? '' : r2.reason);
    assert.equal(r2.state.units.find((u) => u.id === w1.id)?.hp, hp1, '死到只剩 1 只 → 又锁血（血量不再变）');
  });
  test('S3 同化：蜡像对非建筑单位打出实际掉血 → 贴「蜡像化」（信息深度 99）；不破防 / 建筑 / 非蜡像来源都不贴', () => {
    const s = flat();
    const wx = place2(s, 'A', 'wax-effigy', 5, 5);
    const m = place2(s, 'B', 'militia', 5, 4);
    // 直接调钩子（蜡像在独立席位 @wax-effigy，玩家不能给它下 ATTACK；这里只验同化规则）
    CONTAINMENT.hooks.onUnitDamaged({ state: s, unit: m, amount: 8, source: wx, api: abilityApi });
    assert.equal(s.units.some((u) => u.id === m.id), true, '民兵还在（不再当场变蜡像）');
    assert.equal((m.status ?? {})['wax-petrify'] ?? 0, 1, '贴上「蜡像化」：1 回合');

    // 0 伤害（被甲吃光）→ 不同化
    const s2 = flat();
    const wx2 = place2(s2, 'A', 'wax-effigy', 5, 5);
    const m2 = place2(s2, 'B', 'militia', 5, 4);
    CONTAINMENT.hooks.onUnitDamaged({ state: s2, unit: m2, amount: 0, source: wx2, api: abilityApi });
    assert.equal((m2.status ?? {})['wax-petrify'] ?? 0, 0, '没实际掉血 → 不贴');

    // 建筑 → 不同化
    const s3 = flat();
    const wx3 = place2(s3, 'A', 'wax-effigy', 5, 5);
    const b = place2(s3, 'B', 'tower', 5, 4);
    CONTAINMENT.hooks.onUnitDamaged({ state: s3, unit: b, amount: 8, source: wx3, api: abilityApi });
    assert.equal((b.status ?? {})['wax-petrify'] ?? 0, 0, '城市/建筑不贴');

    // 非蜡像来源 → 不同化
    const s4 = flat();
    const other = place2(s4, 'A', 'militia', 5, 5);
    const m4 = place2(s4, 'B', 'militia', 5, 4);
    CONTAINMENT.hooks.onUnitDamaged({ state: s4, unit: m4, amount: 8, source: other, api: abilityApi });
    assert.equal((m4.status ?? {})['wax-petrify'] ?? 0, 0, '不是蜡像打的 → 不贴');

    // 蜡像打蜡像 → 不同化（同类不互相同化）
    const s5 = flat();
    const wa = place2(s5, 'A', 'wax-effigy', 5, 5);
    const wb = place2(s5, 'B', 'wax-effigy', 5, 4);
    CONTAINMENT.hooks.onUnitDamaged({ state: s5, unit: wb, amount: 8, source: wa, api: abilityApi });
    assert.equal((wb.status ?? {})['wax-petrify'] ?? 0, 0, '蜡像打蜡像不贴');
  });
  test('S4 熔甲/蜡化：蜡像打到（不论破防）→ 目标 +1 层蜡化，护甲 ×0.5^n，持续 3 回合', () => {
    const s = flat();
    // 蜡像放远（它在独立席位、由自己的 AI 行动），m 放另一头平地：只测蜡化本身，不被蜡像打
    const wx = place2(s, 'A', 'wax-effigy', 12, 12);
    const m = place2(s, 'B', 'militia', 5, 4); // 平地，2 甲
    const ab = abilityById('wax-melt-armor');
    const strike = (dmg) => ab.hooks.onStrike[0].apply({ state: s, self: wx, target: m, damage: dmg, api: abilityApi });
    assert.equal(effectiveStats(s, m).armor, 2, '原本 2 甲');
    strike(0); // 不破防（0 伤害）也要叠
    assert.equal((m.status ?? {})['waxing'], 3, '蜡化挂上（3 回合）');
    assert.ok(Math.abs(effectiveStats(s, m).armor - 1) < 1e-9, '1 层：护甲减半 → 1');
    strike(8); // 再命中：叠层 + 重置
    assert.equal((m.status ?? {})['waxing'], 3, '再命中重置为 3 回合');
    assert.ok(Math.abs(effectiveStats(s, m).armor - 0.5) < 1e-9, '2 层：×0.25 → 0.5');
    // 回合流逝：3 个自己方回合后蜡化消失，护甲回到 2
    // 2026-12-18 第 3.3 步：蜡像认领自己的独立席位（`@wax-effigy`）后，一"轮"不止两家——
    // 所以按「回到 B 的次数」来数，而不是固定 6 次 END_TURN。
    s.current = 'B';
    let st = s;
    for (let left = 3; left > 0; ) {
      const r = applyAction(st, { type: 'END_TURN' });
      assert.equal(r.ok, true, r.ok ? '' : r.reason);
      st = r.state;
      if (st.current === 'B') left -= 1;
    }
    const mm = st.units.find((u) => u.id === m.id);
    assert.equal(((mm?.status ?? {})['waxing']) ?? 0, 0, '3 回合后蜡化消失');
    assert.equal(effectiveStats(st, mm).armor, 2, '护甲恢复 2');
  });
  test('S5 单兵 AI：视野里最近的「非蜡像」单位 → 走过去打；没有单位 → 打城市；再没有 → 和同类散开', () => {
    // ① 视野里有民兵（相邻）→ ATTACK 最近的
    const s = flat();
    const wx = place2(s, 'A', 'wax-effigy', 5, 5);
    const m = place2(s, 'B', 'militia', 5, 4);
    const a1 = askWax(s, wx);
    assert.ok(a1.actions.some((a) => a.type === 'ATTACK' && a.targetId === m.id), '视野内有单位 → 打最近的');

    // ② 视野里有更远的民兵（距离 3，≤ 视野 4，但 > 射程 1）→ 先 MOVE 过去
    const s2 = flat();
    const wx2 = place2(s2, 'A', 'wax-effigy', 5, 5);
    place2(s2, 'B', 'militia', 5, 2);
    const a2 = askWax(s2, wx2);
    assert.ok(a2.actions.some((a) => a.type === 'MOVE'), '够不着 → 先移动');

    // ③ 视野里没有单位，但有敌城 → 砸城（SIEGE）
    const s3 = flat();
    const city = s3.cities.find((c) => c.owner === 'B');
    assert.ok(city, '要有座 B 的城');
    const wx3 = place2(s3, 'A', 'wax-effigy', city.x + 2, city.y + 1);
    s3.units = [wx3];
    refreshMemory(s3);
    const a3 = askWax(s3, wx3);
    assert.ok(a3.actions.some((a) => a.type === 'SIEGE'), '没单位 → 砸城');

    // ④ 视野里没单位也没城，有同类挤在一起 → 散开（MOVE）
    const s4 = flat();
    const w1 = place2(s4, 'A', 'wax-effigy', 5, 5);
    place2(s4, 'A', 'wax-effigy', 5, 6);
    const a4 = askWax(s4, w1);
    assert.ok(a4.actions.some((a) => a.type === 'MOVE'), '没单位没城 → 和同类散开');

    // ⑤ 视野里没有可攻击目标、但有城、同类挤在一起 → 先和同类散开（不再直接砸城）
    const s5 = flat();
    const city5 = s5.cities.find((c) => c.owner === 'B');
    const w5 = place2(s5, 'A', 'wax-effigy', city5.x + 2, city5.y + 1);
    place2(s5, 'A', 'wax-effigy', city5.x + 2, city5.y + 2);
    s5.units = [w5, ...s5.units.filter((u) => u.type === 'wax-effigy' && u.id !== w5.id)];
    refreshMemory(s5);
    const a5 = askWax(s5, w5);
    assert.ok(a5.actions.some((a) => a.type === 'MOVE'), '视野内没目标 → 先和同类散开（哪怕有城）');
    assert.ok(!a5.actions.some((a) => a.type === 'SIEGE'), '散开优先于砸城');
  });
  test('S6 美术：增殖沿用父母美术；同化用被同化单位美术；其他/无→随机', () => {
    const { assignWaxArt, waxArtOf, registerWaxArtPool } = waxArtMod;
    registerWaxArtPool(() => ['militia', 'spearman', 'archer']);
    const s = flat();
    const w = place2(s, 'A', 'wax-effigy', 5, 5);
    const spawn = place2(s, 'A', 'wax-effigy', 6, 5);
    // 增殖：沿用父母（w 没自定义美术 → 用父母 type 当美术）
    assignWaxArt(s, spawn, { mode: 'clone', parent: w });
    assert.equal(waxArtOf(spawn), 'wax-effigy', '增殖沿用父母的美术');
    // 同化：被同化单位民兵 → militia
    const victim = place2(s, 'B', 'militia', 7, 5);
    const spawn2 = place2(s, 'A', 'wax-effigy', 7, 5);
    assignWaxArt(s, spawn2, { mode: 'assimilate', victim });
    assert.equal(waxArtOf(spawn2), 'militia', '同化 → 用被同化单位的美术');
    // 其他 → 随机池
    const spawn3 = place2(s, 'A', 'wax-effigy', 8, 5);
    assignWaxArt(s, spawn3, { mode: 'other' });
    assert.ok(['militia','spearman','archer'].includes(waxArtOf(spawn3)), '其他 → 随机池');
    registerWaxArtPool(null);
  });
  test('S7 恐怖老人衰朽光环：半径 2 内不分敌我（非自己）每回合 +2 层衰朽；半径外不加、自己不加', () => {
    const s = fresh({ expansionIds: ['containment'] });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    s.units = []; refreshMemory(s);
    const el = place2(s, 'B', 'horror-elder', 5, 5);
    /* 厚血单位（400 血）——老人独立席位 AI 会在回合开始打它们，杀不死才看得到光环的衰朽层数 */
    const foe = place2(s, 'A', 'militia', 6, 5); foe.maxHpBonus = 400; foe.hp = 400;   // 距 1 → 加
    const ally = place2(s, 'B', 'militia', 5, 7); ally.maxHpBonus = 400; ally.hp = 400; // 距 2，友军 → 也加（不分敌我）
    const far = place2(s, 'A', 'militia', 8, 5); far.maxHpBonus = 400; far.hp = 400;     // 距 3 → 不加
    // 直接调光环能力的 onTurnStart（不跑 END_TURN 的 AI——老人会攻击半径内的目标 → 命中还会叠 +10 衰朽）
    const aura = abilityById('elder-aura');
    assert.ok(aura?.hooks?.onTurnStart?.length, 'elder-aura 能力有 onTurnStart');
    aura.hooks.onTurnStart[0].apply({ state: s, self: el, owner: 'B', board: 'earth', api: abilityApi });
    assert.equal(foe.status?.decay, 2, '敌人 +2 层衰朽');
    assert.equal(ally.status?.decay, 2, '友军也 +2（不分敌我）');
    assert.equal(far.status?.decay, undefined, '半径外不加');
    assert.equal(el.status?.decay, undefined, '自己不加');
  });

  test('S8 蜡像化：到期时受最大生命 101% 的无视护甲伤害；因此死亡就原地变成一只新的增殖蜡像（同美术），不是当场变', () => {
    /* 蜡像化状态存在，回合 1 后到期 */
    const st = abilityById('wax-assimilate');
    assert.equal(st?.infoDepth, 99, '同化能力信息深度 99');
    assert.ok((CONTAINMENT.statuses ?? []).some((x) => x.id === 'wax-petrify'), '蜡像化状态在收容包状态表里');
    const pet = (CONTAINMENT.statuses ?? []).find((x) => x.id === 'wax-petrify');
    assert.equal(pet?.traits?.['containment:infoDepth'], 99, '蜡像化状态信息深度 99');

    /* 给一个 10 血的民兵贴蜡像化 → 到期：最大生命 101% = ceil(maxHp * 1.01) 的无视护甲伤害 → 死 → 原地变蜡像 */
    const s = flat();
    const wx = place2(s, 'A', 'wax-effigy', 5, 5);
    const m = place2(s, 'B', 'militia', 5, 4);
    m.hp = 1;
    CONTAINMENT.hooks.onUnitDamaged({ state: s, unit: m, amount: 8, source: wx, api: abilityApi });
    assert.equal(m.status?.['wax-petrify'], 1, '贴上蜡像化 1 回合');
    assert.equal(s.units.some((u) => u.id === m.id), true, '贴完还是民兵（不当场变）');
    /* 跑一回合：B 的回合开始（状态结算在 B 回合开始）—— 让 B 走一次 END_TURN 进入 A 后再回 B */
    s.current = 'A';
    let st2 = applyAction(st0(s), { type: 'END_TURN' }).state; // A → B 开始：tickStatuses 结算 B 的单位
    const died = st2.units.find((u) => u.x === 5 && u.y === 4);
    assert.ok(died, '那格有单位');
    assert.equal(died?.type, 'wax-effigy', '蜡像化到期打死 → 原地变成蜡像');
    assert.equal(died?.hp, died?.maxHp ?? 30, '新蜡像满血');
    void st2;
  });

  test('S9 蜡像化深度 99：雕像状态抗性 100 挡得住；卵壳 1 挡不住', () => {
    /* 雕像：状态抗性 100 > 99 → 同化贴不上蜡像化 */
    const s = flat();
    const wx = place2(s, 'A', 'wax-effigy', 5, 5);
    const statue = place2(s, 'B', 'statue', 5, 4);
    CONTAINMENT.hooks.onUnitDamaged({ state: s, unit: statue, amount: 8, source: wx, api: abilityApi });
    assert.equal((statue.status ?? {})['wax-petrify'] ?? 0, 0, '雕像抵抗（100）挡住蜡像化（99）');
    /* 卵：卵壳 1 < 99 → 贴得上 */
    const s2 = flat();
    const wx2 = place2(s2, 'A', 'wax-effigy', 5, 5);
    const egg = place2(s2, 'B', 'chicken-egg', 5, 4);
    CONTAINMENT.hooks.onUnitDamaged({ state: s2, unit: egg, amount: 8, source: wx2, api: abilityApi });
    assert.equal((egg.status ?? {})['wax-petrify'] ?? 0, 1, '卵壳（1）挡不住蜡像化（99）');
  });
}

/** 问蜡像的单兵 AI 要做什么（和 containment.test 的 askStatue 同一套） */
function askWax(s, wx) {
  // 蜡像在独立席位 @wax-effigy：它不给 A 提供视野 → 用**它自己的视野**建视图（和独立席位的视野一致）
  const own = visibleTilesForUnit(s, wx);
  const pv = playerView(s, 'A', false, true, { earth: Array.from(own) });
  const view = pv.state;
  const unit = view.units.find((u) => u.id === wx.id);
  return unitAiClaimsOf({
    view,
    unit,
    def: view.unitTypes['wax-effigy'],
    api: abilityApi,
    own: [],
    rejected: new Set(),
    foes: view.units.filter((u) => u.owner !== 'A'),
    allies: view.units.filter((u) => u.owner === 'A' && u.id !== unit.id),
    visible: new Set(pv.visible),
  });
}

/** 把局面切到 A 的回合开始（确保从 B（蜡像主人）之前的 A 回合起走） */
function st0(s) {
  s.current = 'A';
  return s;
}


test('锁血彻底：只剩 1 只时，毒/烧这类自己掉血也挡得住（血量补回），多只时不锁', () => {
  const s = flat();
  const w = place2(s, 'B', 'wax-effigy', 5, 5);
  // 出场时记下锁定血量（onUnitSpawned 钩子）
  CONTAINMENT.hooks.onUnitSpawned?.({ state: s, unit: w, api: abilityApi } as never);
  // 损耗 = 毒/烧这类不走 absorbDamage 的伤害（attrition: true）
  abilityApi.hurt(s, w, 8, { attrition: true });
  assert.equal(w.hp, 30, '只剩 1 只：损耗掉的血被补回锁定值（彻底锁血）');
  // 第 2 只出现 → 不再锁：损耗照常掉血
  const s2 = flat();
  const a = place2(s2, 'B', 'wax-effigy', 5, 5);
  place2(s2, 'B', 'wax-effigy', 9, 9);
  CONTAINMENT.hooks.onUnitSpawned?.({ state: s2, unit: a, api: abilityApi } as never);
  abilityApi.hurt(s2, a, 8, { attrition: true });
  assert.ok(a.hp < 30, '有 2 只时不锁血：损耗照常掉血');
});

test('蜡像寻路：按地形步耗走（浅流 2 步），不是按曼哈顿拉直线', () => {
  /*
   * 2026-12-27：蜡像以前用 `dist(target, sp)`（曼哈顿）挑落点，会把浅流当平地。
   * 现在走核心距离场（`reachableTilesOn` → `searchMovement`），浅流是 2 步的代价。
   *
   * 局面：一条竖着的浅流（x=5, y=0..14），只留上下两头（y=0、y=15）能过；
   * 蜡像在左岸 (4,5)，民兵在右岸 (6,5)。曼哈顿看目标就是 2 格、上/下/右都一样近；
   * 真实步数：绕上下两头要 5 步，所以蜡像的第一格必须**往某头走**。
   */
  const s = flat();
  for (let y = 1; y <= 14; y++) s.tiles[y * s.w + 5].terrain = 'shallow';
  refreshMemory(s);
  const wx = place2(s, 'A', 'wax-effigy', 4, 5);
  place2(s, 'B', 'militia', 6, 5);
  const a = askWax(s, wx);
  const mv = a.actions.find((x) => x.type === 'MOVE') as { x: number; y: number } | undefined;
  assert.ok(mv, '隔河够不着 → 要先移动');
  // 第一格不能直扑对岸（踩浅流 x=5），必须先朝浅流两头绕（y=4 或 y=6）——曼哈顿的旧做法会选 (5,5)
  assert.ok(mv.y !== 5, `第一格不能直扑浅流，实际 (${mv.x},${mv.y})`);
  assert.ok(mv.x >= 4 && mv.x <= 5, `沿左岸/浅流边绕，实际 (${mv.x},${mv.y})`);
});


test('关卡摆的蜡像：建局时（onUnitSpawned）就拿到随机美术，不留「蜡」字方块', () => {
  /*
   * 2026-12-27 用户报的：关卡模式开局摆的蜡像没有美术（截图里是「蜡」字卡片）。
   * 根因：`onUnitSpawned` 在建局那一刻跑，但给随机美术用的池子（`registerWaxArtPool`）是渲染层
   * 懒加载时才注册的 → 挑空 → 没写 `wax:artId`；`unit:spawned` 标记已打上不会重试。
   * 修法：池子随 `registerContainmentArtPools` 提前注册（main 的开局流程）/ 渲染后 `backfillContainmentArt` 补。
   * 这条只用 core 侧逻辑：池子注册好之后建局，蜡像就该直接有美术。
   */
  const { registerWaxArtPool, waxArtOf } = waxArtMod;
  registerWaxArtPool(() => ['militia', 'archer', 'knight']);
  try {
    const lv = levelById('level:containment-02-wax');
    const s = createMatch({ ...DEFAULT_CONFIG, level: lv, expansionIds: ['containment'] }, 12345, {});
    const waxes = s.units.filter((u) => u.type === 'wax-effigy');
    assert.ok(waxes.length > 0, '关里有蜡像');
    for (const w of waxes) {
      assert.ok(waxArtOf(w), `蜡像 ${w.id} 建局时就该有美术（wax:artId），实际没有`);
    }
  } finally {
    registerWaxArtPool(null);
  }
});

test('战报「关键一步」：玩家捡起地上的法棍就记一条「拿到…」，不用关卡事件手写', () => {
  /*
   * 2026-12-27 用户：战报卡第 2 条要能外部改内容（这一关是"拿到世界上最锋利的法棍"）。
   * 最准的来源就是**真的捡到的这一刻**：规则层在 `pickUpAt` 里记 `levelState.claim`。
   */
  const s = flat();
  const u = place2(s, 'A', 'militia', 5, 5);
  s.drops = [{ x: 6, y: 5, fromType: 'item:sharpest-baguette' }];
  s.current = 'A';
  const r = applyAction(s, { type: 'MOVE', unitId: u.id, x: 6, y: 5 });
  assert.ok(r.ok, '能走过去');
  const claim = r.state.levelState?.claim;
  assert.ok(claim, '捡到地上的具体物品后应记下 claim');
  assert.ok(claim!.text.includes('法棍'), `claim 文案应带物品名，实际：${claim!.text}`);
  assert.ok(r.state.units.find((x) => x.id === u.id)?.items?.some((it) => it.id === 'sharpest-baguette'), '法棍进了背包');
});

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
