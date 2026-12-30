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
    assert.ok((rough.modifier.terrainBoost ?? []).every((t) => t.ring), '围着血池的方环（ring），不是整张图');
  });

  test('C-4「血池」：开局地图上有 4×4 献祭池、只有 A 一席（没有敌人）、普通模式守到轮数才赢', () => {
    const lv = levelById('level:containment-04-pool');
    /* 用 createMatch 原样建局（fresh 会把城重新钉到角落，测不到真实城位） */
    const s = createMatch({ ...BASE, level: lv, expansionIds: ['containment'] }, 12345);
    const W = lv.map.w;
    const poolIdx = s.tiles.map((t, i) => (t.terrain === 'sacrifice-pool' ? i : -1)).filter((i) => i >= 0);
    assert.equal(poolIdx.length, 16, '献祭池是 4×4 = 16 格');
    const xs = poolIdx.map((i) => i % W), ys = poolIdx.map((i) => Math.floor(i / W));
    assert.equal(Math.min(...xs), 19, '池子 x 从 19 开始');
    assert.equal(Math.max(...xs), 22, '池子 x 到 22 结束');
    assert.equal(Math.min(...ys), 5, '池子 y 从 5 开始');
    assert.equal(Math.max(...ys), 8, '池子 y 到 8 结束');
    assert.equal(s.units.some((u) => u.type === 'reaper'), false, '普通模式开局没有收割者');
    /* 只有 A 一席（没有敌人）：敌人是献祭池自己刷的收割者（@reaper 独立席位） */
    const owners = new Set(s.units.map((u) => u.owner));
    assert.deepEqual([...owners].sort(), ['A'], '开局只有 A 一席（没有敌人、没有 C 席）');
    assert.equal(s.seats.map((x) => x.id).join(','), 'A', '席位表只有 A');
    assert.equal(s.cities.length, 1, '只有玩家一座城');
    assert.equal(s.cities[0].x, 2, '城在 x=2（离左边缘 2 格，不是贴边）');
    /* 2026-12-30 用户：非「崎岖难行」时初始地形不要全平原——零星点缀森林和沼泽 */
    const cnt = (t: string) => s.tiles.filter((x) => x.terrain === t).length;
    assert.ok(cnt('forest') > 0, '基线地图要有零星森林');
    assert.ok(cnt('marsh') > 0, '基线地图要有零星沼泽');
    assert.ok(cnt('plain') > 0, '大部分还是平原');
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

test('新修饰 terrainBoost（ring）：围着血池往外 5 层全变成难走地形，墙外平原不动', () => {
  const lv = levelById('level:containment-04-pool');
  /* 用 createMatch 建局（fresh 会 pinCities 之类地动地图，这里要的是原样开局） */
  const base = createMatch({ ...BASE, level: lv, expansionIds: ['containment'] }, 12345);
  const boosted = createMatch({ ...BASE, level: lv, expansionIds: ['containment'], levelChallenges: ['c04-rough'] }, 12345);
  const W = lv.map.w;
  const at = boosted.tiles;
  const dOf = (i: number) => {
    const x = i % W, y = Math.floor(i / W);
    return Math.max(Math.abs(x - 21), Math.abs(y - 7)); // 池心 (21,7)
  };
  const hard = new Set(['hill', 'forest', 'marsh', 'shallow']);
  /* 5 层里（d 2..6）除了池子/城，全变难走 */
  let ringHard = 0, ringBad = 0;
  for (let i = 0; i < at.length; i++) {
    const d = dOf(i);
    if (d < 2 || d > 6) continue;
    const t = at[i]!.terrain;
    if (t === 'sacrifice-pool' || t === 'city') continue;
    if (hard.has(t)) ringHard++; else ringBad++;
  }
  assert.equal(ringBad, 0, '5 层里没有留下平原（全被难走地形盖住）');
  assert.ok(ringHard > 100, '5 层确实铺了很多难走地形');
  /* 墙外（d > 6）不动：和基线地图逐格一样（2026-12-30 起基线地图有零星的森林/沼泽点缀，
   * 所以判据是「没被 terrainBoost 改过」而不是「只有平原」） */
  let outsidePlain = 0, outsideChanged = 0;
  for (let i = 0; i < at.length; i++) {
    const d = dOf(i);
    if (d <= 6) continue;
    const t = at[i]!.terrain;
    if (t === 'plain') outsidePlain++;
    if (t !== base.tiles[i]!.terrain) outsideChanged++;
  }
  assert.ok(outsidePlain > 0, '墙外还有平原');
  assert.equal(outsideChanged, 0, '墙外不动（和基线地图逐格一样）');
  /* 四种难走地形都在环里出现 */
  const cnt = (s: typeof base, t: string) => s.tiles.filter((x) => x.terrain === t).length;
  for (const t of ['hill', 'forest', 'marsh', 'shallow']) assert.ok(cnt(boosted, t) > cnt(base, t), `环里变出了${t}`);
});

run();
console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
if (stats.failed > 0) process.exit(1);
