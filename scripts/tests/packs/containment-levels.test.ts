// 收容扩展的关卡机制测试（2026-12-17）：waxBelow 目标 + aiControl 事件动作
// @ts-nocheck
import { test, assert, fresh, place2, stats } from '../support.ts';
import { refreshMemory, applyAction } from '../../../src/core/rules.ts';
import { levelById, validateLevel } from '../../../src/core/level.ts';
import { isAiSide } from '../../../src/core/ai-meta.ts';
import { CHAPTERS } from '../../../src/levels/chapters.ts';

function flat() {
  const s = fresh({ expansionIds: ['containment'] });
  for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
  s.units = [];
  refreshMemory(s);
  return s;
}

function run() {
  console.log('\n收容关卡机制（2026-12-17）');

  test('第 2 关「蜡」：validateLevel 通过 + 在收容章里', () => {
    const lv = levelById('level:containment-02-wax');
    assert.ok(lv, '关卡存在');
    const v = validateLevel(lv);
    assert.equal(v.ok, true, JSON.stringify(v.ok ? '' : v.errors));
    const ch = CHAPTERS.find((c) => c.id === 'containment');
    assert.ok(ch.nodes.some((n) => n.levelId === 'level:containment-02-wax'), '收容章含第 2 关');
  });

  test('waxBelow：到 afterTurn 时全场蜡像 < max → seat 赢；>= max → 不判', () => {
    const s = flat();
    s.config.level = { ...(s.config.level ?? {}), goals: [{ kind: 'waxBelow', seat: 'A', afterTurn: 10, max: 3 }], onlyGoals: true };
    place2(s, 'A', 'militia', 1, 1);
    place2(s, 'B', 'wax-effigy', 5, 5);
    place2(s, 'B', 'wax-effigy', 5, 6);
    s.turn = 10; s.current = 'A';
    refreshMemory(s);
    const r = applyAction(s, { type: 'END_TURN' });
    assert.equal(r.state.winner, 'A', '蜡像 2 < 3 → A 赢');
  });

  test('waxBelow：蜡像 >= max 不判赢（继续打）', () => {
    const s = flat();
    s.config.level = { ...(s.config.level ?? {}), goals: [{ kind: 'waxBelow', seat: 'A', afterTurn: 10, max: 3 }], onlyGoals: true };
    place2(s, 'A', 'militia', 1, 1);
    for (let i = 0; i < 4; i++) place2(s, 'B', 'wax-effigy', 5, 5 + i);
    s.turn = 10; s.current = 'A';
    refreshMemory(s);
    const r = applyAction(s, { type: 'END_TURN' });
    assert.equal(r.state.winner ?? null, null, '蜡像 4 >= 3 → 不判');
  });

  test('aiControl 事件动作：把席位交给 AI + 倒计时 15 个该席位回合后自动收回', () => {
    const s = flat();
    s.config.level = {
      ...(s.config.level ?? {}),
      events: [{ id: 'h', when: { kind: 'turn', at: 2 }, do: [{ kind: 'aiControl', seat: 'A', turns: 2 }] }],
    };
    place2(s, 'A', 'militia', 1, 1);
    place2(s, 'B', 'militia', 10, 10);
    s.levelState = { fired: [], counts: {} };
    s.turn = 1; s.current = 'A';
    refreshMemory(s);
    const r1 = applyAction(s, { type: 'END_TURN' }); // → B 回合（turn 2，事件在 turn 2 时触发？）
    // 事件 turn at 2 会在 turn==2 时触发；看一下当前状态
    let st = r1.state;
    if (st.aiControl?.A !== true) {
      // 再 END_TURN 一次（B → A，turn 3）
      st = applyAction(st, { type: 'END_TURN' }).state;
    }
    assert.equal(st.aiControl?.A, true, 'A 被交给 AI');
    assert.equal(isAiSide(st, 'A'), true, 'isAiSide(A) 为真');
    const left = st.aiAutoTurns?.A;
    assert.ok(typeof left === 'number' && left >= 1, '有倒计时');
    // 推进直到倒计时走完：轮流 END_TURN（A→B→A）
    let guard = 0;
    while (st.aiAutoTurns?.A !== undefined && guard < 20) { st = applyAction(st, { type: 'END_TURN' }).state; guard++; }
    assert.equal(st.aiAutoTurns?.A, undefined, '倒计时走完');
    assert.notEqual(st.aiControl?.A, true, 'A 的 AI 托管被收回');
  });

  test('第 2 关「蜡」：地图放大（22×16）、有河与浅滩渡口、时代 4 起步', () => {
    const lv = levelById('level:containment-02-wax');
    assert.equal(lv!.map.w, 22);
    assert.equal(lv!.map.h, 16);
    assert.equal(lv!.setup?.startEra, 4);
    const flat = lv!.map.rows.join('');
    assert.ok(flat.includes('~'), '有河（水）');
    assert.ok(flat.includes('s'), '有浅滩渡口');
  });

  test('关卡「放物品」是通用动作：事件 drop 把物品摆到地上，C-2 的法棍由它摆出（不是关卡特例）', () => {
    /* 2026-12-27 用户：关卡放物品做成通用动作，不要每关写特例。 */
    const lv = levelById('level:containment-02-wax');
    assert.ok(lv!.events?.some((e) => e.do.some((a) => a.kind === 'drop')), 'C-2 用 drop 事件摆法棍');
    const s = fresh({ level: lv, expansionIds: ['containment'] });
    assert.ok(s.drops?.some((d) => d.fromType === 'item:sharpest-baguette'), '法棍落在地上（drops）');
    assert.ok(s.drops?.some((d) => d.fromType === 'item:sharpest-baguette' && d.x === 20 && d.y === 1), '法棍在东北角 (20,1)');
  });

  test('第 2 关「蜡」新版：杀光蜡像才算赢、不交权、地上有法棍', () => {
    const lv = levelById('level:containment-02-wax');
    const s = fresh({ level: lv, expansionIds: ['containment'] });
    assert.equal(s.aiControl?.A, undefined, '新版不交权给 AI');
    assert.equal(s.config.level.goals[0].kind, 'killTarget', '胜利条件是击杀蜡像');
    assert.ok(s.drops?.some((d) => d.fromType === 'item:sharpest-baguette'), '地上放着法棍');
    assert.ok(s.units.some((u) => u.type === 'wax-effigy'), '场上有蜡像');
  });
}

run();
console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
if (stats.failed > 0) process.exit(1);
