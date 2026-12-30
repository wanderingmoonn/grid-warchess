// 收容扩展的关卡机制测试（2026-12-17）：waxBelow 目标 + aiControl 事件动作
// @ts-nocheck
import { test, assert, fresh, place2, stats } from '../support.ts';
import { refreshMemory, applyAction } from '../../../src/core/rules.ts';
import { levelById, validateLevel } from '../../../src/core/level.ts';
import { isAiSide } from '../../../src/core/ai-meta.ts';
import { CHAPTERS } from '../../../src/levels/chapters.ts';
import { BASE } from '../support.ts';
import { createMatch } from '../../../src/core/setup.ts';
import { evaluateChallenges } from '../../../src/core/level-challenges.ts';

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

  test('C-4「血池」：validateLevel 通过 + 在收容章里 + 三个挑战都是规则判据', () => {
    const lv = levelById('level:containment-04-pool');
    assert.ok(lv, '关卡存在');
    const v = validateLevel(lv);
    assert.equal(v.ok, true, JSON.stringify(v.ok ? '' : v.errors));
    const ch = CHAPTERS.find((c) => c.id === 'containment');
    assert.ok(ch.nodes.some((n) => n.levelId === 'level:containment-04-pool' && n.num === 'C-4'), '收容章含 C-4');
    const chals = lv.challenges ?? [];
    assert.equal(chals.length, 3, '三颗星');
    for (const c of chals) assert.equal([...c.title].length, 4, `挑战标题「${c.title}」应是 4 个字`);
    assert.ok(chals.some((c) => c.check?.kind === 'terrainMax' && c.check.terrain === 'sacrifice-pool'), '一颗星看献祭池格数（terrainMax）');
    assert.ok(chals.some((c) => (c.modifier?.extraEnemyUnits ?? []).some((u) => u.type === 'reaper')), '一颗星开局多一只收割者');
    const rough = chals.find((c) => (c.modifier?.terrainBoost ?? []).length > 0);
    assert.ok(rough, '一颗星把路改得更难走（terrainBoost）');
    const tos = new Set((rough.modifier.terrainBoost ?? []).map((t) => t.to));
    for (const terr of ['hill', 'forest', 'marsh', 'shallow']) assert.ok(tos.has(terr), `崎岖难行里应包含 ${terr}`);
    assert.ok((rough.modifier.terrainBoost ?? []).every((t) => t.area), '只改「路区」那一块，不是整张图');
  });

  test('C-4「血池」：开局地图上有献祭池、普通模式守到轮数才赢', () => {
    const lv = levelById('level:containment-04-pool');
    const s = fresh({ level: lv, expansionIds: ['containment'] });
    assert.ok(s.tiles.some((t) => t.terrain === 'sacrifice-pool'), '开局地图上有献祭池');
    assert.equal(s.units.some((u) => u.type === 'reaper'), false, '普通模式开局没有收割者');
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

test('新判据 terrainMax：献祭池格数超过上限即失星；没超过则等结算', () => {
  const lv = levelById('level:containment-04-pool');
  const s = fresh({ level: lv, expansionIds: ['containment'], levelChallenges: ['c04-pool'] });
  // 开局池子不超过上限 → pending（还没打完）
  const before = evaluateChallenges(s, 'A').find((e) => e.id === 'c04-pool');
  assert.equal(before?.status, 'pending', '开局没超上限 → 还没定星');
  // 把一堆格子改成献祭池直到超过上限 → fail（不用等结算）
  let n = s.tiles.filter((t) => t.terrain === 'sacrifice-pool').length;
  const limit = lv.challenges.find((c) => c.id === 'c04-pool').check.max;
  for (const t of s.tiles) {
    if (n > limit) break;
    if (t.terrain !== 'city' && t.terrain !== 'sacrifice-pool') { t.terrain = 'sacrifice-pool'; n += 1; }
  }
  refreshMemory(s);
  const after = evaluateChallenges(s, 'A').find((e) => e.id === 'c04-pool');
  assert.equal(after?.status, 'fail', '超过上限 → 失星');
});

test('新修饰 terrainBoost：只把「路区」里的平原改成指定地形，别的平原不动', () => {
  const lv = levelById('level:containment-04-pool');
  /* 用 createMatch 建局（fresh 会 pinCities 之类地动地图，这里要的是原样开局） */
  const base = createMatch({ ...BASE, level: lv, expansionIds: ['containment'] }, 12345);
  const boosted = createMatch({ ...BASE, level: lv, expansionIds: ['containment'], levelChallenges: ['c04-rough'] }, 12345);
  /* 只变少、不变没：路区之外还有平原没被动 */
  const plainBase = base.tiles.filter((t) => t.terrain === 'plain').length;
  const plainBoost = boosted.tiles.filter((t) => t.terrain === 'plain').length;
  assert.ok(plainBoost < plainBase, '路区里的平原被改掉了一部分');
  assert.ok(plainBoost > 0, '不是整张图都变（路区之外还有平原）');
  /* 变出来的是丘陵/森林/沼泽/浅流 */
  const count = (s: typeof base, t: string) => s.tiles.filter((x) => x.terrain === t).length;
  for (const t of ['hill', 'forest', 'marsh', 'shallow']) {
    assert.ok(count(boosted, t) > count(base, t), `变多出了${t}`);
  }
});

run();
console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
if (stats.failed > 0) process.exit(1);
