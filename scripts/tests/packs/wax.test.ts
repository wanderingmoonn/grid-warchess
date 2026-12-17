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
import { refreshMemory, isUnitUncontrolled, attacksPerTurn, applyAction } from '../../../src/core/rules.ts';

function flat() {
  const s = fresh({ expansionIds: ['containment'] });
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

  test('S0 出处：不可造、不受控制、有友伤、能力=增殖/同化/熔甲', () => {
    const s = flat();
    const d = s.unitTypes['wax-effigy'];
    assert.equal(d.summonedOnly, true, '不可造（只能由关卡生成）');
    assert.equal(d.canHitAllies, true, '有友伤');
    assert.deepEqual(d.abilities, ['wax-proliferate', 'wax-assimilate', 'wax-melt-armor'], '增殖 + 同化 + 熔甲');
    const w = place2(s, 'B', 'wax-effigy', 5, 5);
    assert.equal(isUnitUncontrolled(w, d), true, '不受玩家控制');
    assert.equal(attacksPerTurn(s, w), 1, '每回合攻击次数 1');
  });

  test('S0 扩展包登记：三个能力登记在收容包里（规则书/兵种面板能查到）', () => {
    const e = expansionById('containment');
    assert.ok(e, '收容包在');
    const ids = (e.abilities ?? []).map((a) => a.id);
    for (const id of ['wax-proliferate', 'wax-assimilate', 'wax-melt-armor']) {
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
    // 占满四个邻格（用 A 方民兵）
    for (const [x, y] of [[5, 4], [5, 6], [4, 5], [6, 5]]) place2(s, 'A', 'militia', x, y);
    s.current = 'A';
    let st = st0(s);
    for (let i = 0; i < 6; i++) st = applyAction(st, { type: 'END_TURN' }).state;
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
}

/** 把局面切到 A 的回合开始（确保从 B（蜡像主人）之前的 A 回合起走） */
function st0(s) {
  s.current = 'A';
  return s;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
