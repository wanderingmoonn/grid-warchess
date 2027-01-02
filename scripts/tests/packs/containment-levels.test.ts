// 收容扩展的关卡机制测试（2026-12-17）：waxBelow 目标 + aiControl 事件动作
// @ts-nocheck
import { test, assert, fresh, place2, stats } from '../support.ts';
import { refreshMemory, applyAction, abilityApi } from '../../../src/core/rules.ts';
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

test('C-5a「半衰期」：世界规则守城关——开了半衰期子条目、两席对战、守 30 轮；章节分叉 C-5a / C-5b', () => {
  const lv = levelById('level:containment-05a-halving');
  assert.ok(lv, '关卡存在');
  const v = validateLevel(lv);
  assert.equal(v.ok, true, JSON.stringify(v.ok ? '' : v.errors));
  const ch = CHAPTERS.find((c) => c.id === 'containment');
  const node4 = ch.nodes.find((n) => n.id === 'containment-4');
  assert.deepEqual(node4?.next, ['containment-5a', 'containment-5b'], 'C-4 之后分叉去 C-5a / C-5b');
  const node5a = ch.nodes.find((n) => n.id === 'containment-5a');
  const node5b = ch.nodes.find((n) => n.id === 'containment-5b');
  assert.ok(node5a && node5b, '两条岔路都在章里');
  assert.equal(node5a.num, 'C-5a');
  assert.equal(node5b.num, 'C-5b');
  assert.ok(node5a.requires?.includes('containment-4'), 'C-5a 的前置是 C-4');
  assert.ok(node5b.requires?.includes('containment-4'), 'C-5b 的前置是 C-4（显式写，不然会被串成一条链）');
  assert.equal(node5b.levelId, 'level:containment-05b-dawntime', 'C-5b 破晓之时已挂上关卡');
  /* 关卡本身：开半衰期、两席、守 30 轮、三星 */
  const req = lv.expansions?.require ?? [];
  assert.ok(req.includes('halving'), '必须开半衰期子条目');
  assert.equal((lv.seats?.count ?? 2) >= 2, true, '两席对战（守城关要有敌人）');
  assert.ok(lv.goals.some((g) => g.kind === 'survive' && g.seat === 'A'), '胜利条件 = 守到轮数');
  assert.ok(lv.goals.some((g) => g.kind === 'takeCity' && g.seat === 'A' && g.target === 'B'), '胜利条件 = 占领敌城提前取胜');
  const chals = lv.challenges ?? [];
  assert.equal(chals.length, 3, '三颗星');
  for (const c of chals) assert.equal([...c.title].length, 4, `挑战标题「${c.title}」应是 4 个字`);
  assert.ok(chals.some((c) => c.check?.kind === 'takeCityAll' && c.modifier?.forbidSurviveOn === 'takeCity'), '一颗星：围魏救赵（占城）');
  assert.ok(chals.some((c) => c.check?.kind === 'killWindow' && c.check.withinTurns === 3), '一颗星：痛击来敌（一轮内杀 3 个）');
  assert.ok(chals.some((c) => c.check?.kind === 'incomeMin' && c.check.min === 500), '一颗星：备战充足（任一回合收入 ≥ 500 金，看增量）');
  /* 建局：半衰期真在生效（收入结算后资源减半）、有敌人、开局兵都在 */
  const s = createMatch({ ...BASE, level: lv, expansionIds: req }, 12345);
  assert.ok(s.config.expansionIds.includes('halving'), '建局后半衰期在');
  assert.ok(s.units.some((u) => u.owner === 'A'), '玩家有开局兵');
  assert.ok(s.units.some((u) => u.owner === 'B'), '敌人有开局兵');
  assert.ok(s.units.filter((u) => u.owner === 'A').some((u) => (s.unitTypes[u.type]?.abilities ?? []).some((a) => a === 'fly-over') || s.unitTypes[u.type]?.layer === 'air'), '玩家开局兵里有空军');
});

test('takeCityAll：敌方城都没了才算达成；通关时还有敌城 → 失星', () => {
  const lv = levelById('level:containment-05a-halving');
  const s = createMatch({ ...BASE, level: lv, expansionIds: lv.expansions.require, levelChallenges: ['c05a-take'] }, 12345);
  assert.equal(evaluateChallenges(s, 'A').find((e) => e.id === 'c05a-take')?.status, 'pending', '没打完 → 还没定星');
  /* 通关时敌城还在 → 失星 */
  const s2 = createMatch({ ...BASE, level: lv, expansionIds: lv.expansions.require, levelChallenges: ['c05a-take'] }, 12345);
  s2.winner = 'A';
  assert.equal(evaluateChallenges(s2, 'A').find((e) => e.id === 'c05a-take')?.status, 'fail', '通关时敌城还在 → 失星');
  /* 敌城被占（owner 变 A、没塌）→ 通过 */
  for (const c of s2.cities) if (c.owner === 'B') { c.owner = 'A'; }
  assert.equal(evaluateChallenges(s2, 'A').find((e) => e.id === 'c05a-take')?.status, 'pass', '敌城没了 → 通过');
});

test('forbidSurviveOn: takeCity——守到轮数照常算赢；一旦占了敌城，就只认占城', () => {
  const lv = levelById('level:containment-05a-halving');
  const mk = (chals) => createMatch({ ...BASE, level: lv, expansionIds: lv.expansions.require, levelChallenges: chals }, 12345);
  /* 没开挑战：守满 30 轮 → A 赢 */
  const plain = mk([]);
  plain.round = 30; plain.winner = null;
  assert.equal(applyAction(plain, { type: 'END_TURN' }).state.winner, 'A', '普通模式守满轮数赢');
  /* 开了「围魏救赵」：没占城时守满 30 轮也赢 */
  const before = mk(['c05a-take']);
  before.round = 30;
  const r1 = applyAction(before, { type: 'END_TURN' });
  assert.equal(r1.state.winner, 'A', '还没占城：守满 30 轮照常算赢');
  /* 占了敌城 → 提前赢（本关的占城目标，不用等到第 30 轮） */
  const capped = mk(['c05a-take']);
  for (const c of capped.cities) if (c.owner === 'B') { c.owner = 'A'; c.ruined = false; }
  capped.round = 5;
  const r2 = applyAction(capped, { type: 'END_TURN' });
  assert.equal(r2.state.winner, 'A', '占了敌城 → 提前取胜（还没到 30 轮）');
});

test('incomeMin：看单回合收入（增量）不看手里剩下的钱；任一回合收入够 → 通关得星', () => {
  const lv = levelById('level:containment-05a-halving');
  const chk = lv.challenges.find((c) => c.id === 'c05a-keep').check;
  const floor = chk.min;
  const mk = () => createMatch({ ...BASE, level: lv, expansionIds: lv.expansions.require, levelChallenges: ['c05a-keep'] }, 12345);
  const s = mk();
  assert.equal(evaluateChallenges(s, 'A').find((e) => e.id === 'c05a-keep')?.status, 'pending', '没打完 → 还没定星');
  /* 手里钱再多也不算（存量不算数）：收入没达标 → 失星 */
  const s2 = mk();
  s2.winner = 'A';
  s2.players.A.gold = floor * 10;
  s2.incomeTally = { A: floor - 1 };
  assert.equal(evaluateChallenges(s2, 'A').find((e) => e.id === 'c05a-keep')?.status, 'fail', '手里钱多但单回合收入不够 → 失星');
  /* 手里钱不多（半衰期砍完），但单回合收入够 → 通过 */
  s2.players.A.gold = 0;
  s2.incomeTally = { A: floor };
  assert.equal(evaluateChallenges(s2, 'A').find((e) => e.id === 'c05a-keep')?.status, 'pass', '单回合收入到下限 → 通过');
  /* 真打一回合：收入结算记进 incomeTally，半衰期砍完存量不影响这笔记录 */
  const s3 = mk();
  const before = s3.players.A.gold;
  s3.round = 1;
  const r = applyAction(s3, { type: 'END_TURN' }).state;
  const earned = r.players.A.gold - before; // 半衰期砍半后剩下的存量（可能比收入小）
  assert.ok((r.incomeTally?.A ?? 0) > 0, '收入结算后记下了本回合收入');
  assert.ok((r.incomeTally?.A ?? 0) >= earned, '记的是挣到的增量，不会被半衰期砍掉');
});

test('C-5b「破晓之时」：世界规则守城关——开破晓之时子条目、两席对战（B 电脑）、守 30 轮、城边有湖、开局兵在城里', () => {
  const lv = levelById('level:containment-05b-dawntime');
  assert.ok(lv, '关卡存在');
  const v = validateLevel(lv);
  assert.equal(v.ok, true, JSON.stringify(v.ok ? '' : v.errors));
  const req = lv.expansions?.require ?? [];
  assert.ok(req.includes('dawn-time'), '必须开破晓之时子条目');
  assert.equal((lv.seats?.count ?? 2) >= 2, true, '两席对战（B 是正常电脑）');
  assert.ok((lv.seats?.ai ?? []).includes('B'), 'B 席是电脑');
  assert.ok(lv.goals.some((g) => g.kind === 'survive' && g.seat === 'A'), '胜利条件 = 守到轮数');
  const s = createMatch({ ...BASE, level: lv, expansionIds: req }, 12345);
  assert.ok(s.config.expansionIds.includes('dawn-time'), '建局后破晓之时在');
  const city = s.cities.find((c) => c.owner === 'A');
  assert.ok(city, '玩家有城');
  const inCity = s.units.filter((u) => u.owner === 'A' && Math.abs(u.x - city.x) <= 1 && Math.abs(u.y - city.y) <= 1);
  assert.ok(inCity.length >= 4, '玩家开局兵在城里（城 2×2 的格子上）');
  assert.ok(s.units.some((u) => u.owner === 'B'), 'B 席开局有兵（正常电脑）');
  /* 城边有湖：城 2×2 的边上有水域格（tiles 按下标存，不存 x/y） */
  const w = 20;
  const water = s.tiles.some((t) => t.terrain === 'water' && Math.abs((s.tiles.indexOf(t) % w) - city.x) <= 3 && Math.abs(Math.floor(s.tiles.indexOf(t) / w) - city.y) <= 2);
  assert.ok(water, '城边有湖（水域格）');
  /* 2026-12-31 用户三改：海军必开；重机枪组换成建筑队 */
  assert.ok(req.includes('naval'), '海军包必开');
  assert.ok(s.config.expansionIds.includes('naval'), '建局后海军包在');
  const aTypes = inCity.map((u) => u.type);
  assert.ok(aTypes.includes('crew'), '开局用建筑队');
  assert.ok(!aTypes.includes('hmg'), '重机枪组被换掉');
  /* 四改：3 工业园（每座上面一个农业公司）+ 3 碉堡 + 2 战列舰 2 战列巡洋舰，河宽 2 格、无桥、两城临水 >= 2 格 */
  const parks = s.units.filter((u) => u.owner === 'A' && u.type === 'industrialpark');
  assert.equal(parks.length, 3, '城边 3 座工业园（贸易区）');
  const agros = s.units.filter((u) => u.owner === 'A' && u.type === 'agribusiness');
  assert.equal(agros.length, 3, '每座工业园上面站一个农业公司');
  for (const a of agros) {
    assert.ok(parks.some((p) => p.x === a.x && p.y === a.y), '农业公司站在工业园那一格上');
  }
  assert.equal(s.units.filter((u) => u.owner === 'A' && u.type === 'bunker').length, 3, '3 个碉堡');
  assert.equal(s.units.filter((u) => u.owner === 'A' && u.type === 'nv_battleship').length, 2, '2 艘战列舰');
  assert.equal(s.units.filter((u) => u.owner === 'A' && u.type === 'nv_battlecruiser').length, 2, '2 艘战列巡洋舰');
  /* 河：2 格宽、全线连通、无桥；两城 4 邻各至少 2 格水 */
  const w2 = 20;
  const waterSet = new Set<number>();
  s.tiles.forEach((t, i) => { if (t.terrain === 'water') waterSet.add(i); });
  assert.ok(waterSet.size > 30, '河比原来的湖宽得多（2 格宽）');
  assert.equal(s.tiles.filter((t) => t.terrain === 'bridge').length, 0, '河上没有桥');
  const waterAdj = (c: { x: number; y: number }) => {
    const out = new Set<string>();
    for (let cx = c.x; cx < c.x + 2; cx += 1) for (let cy = c.y; cy < c.y + 2; cy += 1) {
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x = cx + dx, y = cy + dy;
        if (s.tiles[y * w2 + x]?.terrain === 'water') out.add(`${x},${y}`);
      }
    }
    return out;
  };
  assert.ok(waterAdj(city).size >= 2, '玩家城至少 2 格临水');
  const cityB = s.cities.find((c) => c.owner === 'B');
  assert.ok(cityB, 'B 有城');
  assert.ok(waterAdj(cityB).size >= 2, '敌城至少 2 格临水');
  /* 困难三星（2026-12-31 用户）：第一颗 = 胜利时手里有 2 座时代 6 的城市；另两颗照默认 */
  const chals = lv.challenges ?? [];
  assert.equal(chals.length, 3, '三星 3 条');
  assert.ok(chals.some((c) => c.check?.kind === 'cityEraCount' && c.check.count === 2 && c.check.era === 6), '一颗星：胜利时 2 座时代 6 城市');
  assert.ok(chals.some((c) => c.check?.kind === 'maxLosses'), '一颗星：精兵少损（照默认）');
  assert.ok(chals.some((c) => c.modifier?.enemyHpPct === 25 && c.modifier?.enemyAtkPct === 15), '一颗星：精锐敌军（照默认）');
});

test('cityEraCount：通关时至少 N 座时代 >= M 的我方城市才算达成；没打完 pending', () => {
  const lv = levelById('level:containment-05b-dawntime');
  const s = createMatch({ ...BASE, level: lv, expansionIds: lv.expansions.require, levelChallenges: ['c05b-era6'] }, 12345);
  const st = () => evaluateChallenges(s, 'A').find((e) => e.id === 'c05b-era6')?.status;
  assert.equal(st(), 'pending', '没打完 → 还没定星');
  s.winner = 'A';
  assert.equal(st(), 'fail', '通关时只有 1 座时代 5 的城 → 失星');
  s.cities[0].era = 6;
  assert.equal(st(), 'fail', '只有 1 座时代 6 的城 → 失星（要 2 座）');
  s.cities[1].era = 6; s.cities[1].owner = 'A';
  assert.equal(st(), 'pass', '2 座时代 6 的城 → 通过');
  s.cities[1].ruined = true;
  assert.equal(st(), 'fail', '其中一座变废墟 → 不算');
});

test('C-6「否决人类」：章节结构（C-5a→C-6、C-5b 断头）+ 关卡校验 + 目标清空否决人类 + 三星', () => {
  const lv = levelById('level:containment-06-chicken');
  assert.ok(lv, '关卡存在');
  const v = validateLevel(lv);
  assert.equal(v.ok, true, JSON.stringify(v.ok ? '' : v.errors));
  const ch = CHAPTERS.find((c) => c.id === 'containment');
  const node5a = ch.nodes.find((n) => n.id === 'containment-5a');
  const node5b = ch.nodes.find((n) => n.id === 'containment-5b');
  const node6 = ch.nodes.find((n) => n.id === 'containment-6');
  assert.ok(node6 && node6.levelId === 'level:containment-06-chicken' && node6.num === 'C-6', 'C-6 挂了否决人类');
  assert.ok(node5a?.next?.includes('containment-6'), 'C-5a 之后去 C-6');
  assert.deepEqual(node5b?.next ?? [], [], 'C-5b 是断头支线（next 空）');
  assert.ok(node6.requires?.includes('containment-5a') && !(node6.requires ?? []).includes('containment-5b'), '只有通 C-5a 才能进 C-6');
  const chals = lv.challenges ?? [];
  assert.equal(chals.length, 3, '三颗星');
  for (const c of chals) assert.equal([...c.title].length, 4, `挑战标题「${c.title}」应是 4 个字`);
  assert.equal(lv.name, '否决人类', '关名 = 否决人类');
  assert.ok(chals.some((c) => c.check?.kind === 'magicKills' && c.check.types.includes('chicken-egg') && !c.check.types.includes('chicken-human')), '一颗星：奇术打击（只判卵必须魔攻击杀）');
  assert.ok(chals.some((c) => c.check?.kind === 'unitMax' && c.check.types.includes('chicken-human') && c.check.max === 5), '一颗星：种群控制（否决人类不超过 5 个）');
  assert.ok(chals.some((c) => c.check?.kind === 'maxLosses'), '一颗星：不损精兵');
  assert.equal(chals.some((c) => c.check?.kind === 'maxRounds'), false, '没有「廿轮清场」（种群控制本身就逼早战）');
  const req = lv.expansions?.require ?? [];
  for (const id of ['fantasy', 'pack-contemporary', 'era-arms', 'air']) assert.ok(req.includes(id), `必开 ${id}`);
  const kg = lv.goals.find((g) => g.kind === 'killTarget' && g.seat === 'A');
  assert.ok(kg && kg.unitType === 'chicken-human', '胜利条件 = 清空否决人类');
  assert.ok(kg.unitTypes?.includes('chicken-human') && kg.unitTypes?.includes('chicken-egg'), '胜利条件也含卵（只杀鸡人会提前赢）');
});

test('C-6：开局两只鸡人（认领 @chicken-human 席）、玩家有城 + 时代 4 经济单位（农业公司）', () => {
  const lv = levelById('level:containment-06-chicken');
  const s = createMatch({ ...BASE, level: lv, expansionIds: lv.expansions.require }, 12345);
  const chickens = s.units.filter((u) => u.type === 'chicken-human');
  assert.equal(chickens.length, 2, '开局两只鸡人');
  for (const c of chickens) assert.equal(c.owner, '@chicken-human', '鸡人归自己的收容物席位');
  assert.ok(s.cities.some((c) => c.owner === 'A'), '玩家有城');
  const econ = s.units.filter((u) => u.owner === 'A' && s.unitTypes[u.type]?.category === 'economy' && s.unitTypes[u.type]?.era === 4);
  assert.ok(econ.length > 0, '玩家开局有时代 4 的经济单位（农业公司）');
  assert.ok(s.config.expansionIds.includes('fantasy') && s.config.expansionIds.includes('era-arms'), '四包都开了');
});

test('magicKills：卵被无魔攻的兵打死失星、被有魔攻的打死不算；鸡人本体不算（只判卵）', () => {
  const lv = levelById('level:containment-06-chicken');
  const mk = () => createMatch({ ...BASE, level: lv, expansionIds: lv.expansions.require, levelChallenges: ['c06-magic'] }, 12345);
  const st = (s) => evaluateChallenges(s, 'A').find((e) => e.id === 'c06-magic')?.status;
  /* 摆一枚卵（鸡人产卵没到回合：直接放一个同席位卵） */
  const putEgg = (s) => {
    const chicken = s.units.find((u) => u.type === 'chicken-human');
    const e = { ...chicken, id: 'egg-test', type: 'chicken-egg', x: chicken.x - 1, y: chicken.y, hp: s.unitTypes['chicken-egg'].maxHp };
    delete e.items;
    s.units.push(e);
    return e;
  };
  /* 无魔攻的坦克打死卵 → 记坏 → 失星 */
  const bad = mk();
  const egg1 = putEgg(bad);
  const tank = bad.units.find((u) => u.type === 'tank');
  tank.x = egg1.x - 1; tank.y = egg1.y; bad.current = 'A';
  refreshMemory(bad);
  let r = applyAction(bad, { type: 'ATTACK', unitId: tank.id, targetId: egg1.id });
  assert.ok(r.ok, '坦克打得着卵');
  /* 一下打不死（坦克对卵 22）：把卵血调低补刀，模拟再一次 */
  const t2 = r.state.units.find((u) => u.id === tank.id);
  t2.attacksLeft = 9; t2.moved = false; t2.acted = false;
  r.state.units.find((u) => u.id === egg1.id).hp = 5;
  refreshMemory(r.state);
  r = applyAction(r.state, { type: 'ATTACK', unitId: tank.id, targetId: egg1.id });
  assert.ok(r.ok && !r.state.units.some((u) => u.id === egg1.id), '坦克把卵打死了');
  assert.equal(st(r.state), 'fail', '无魔攻击杀卵 → 已失星');
  /* 有魔攻的法师打死卵 → 不记坏；通关时 → 通过 */
  const good = mk();
  const egg2 = putEgg(good);
  const g0 = good.units.find((u) => u.type === 'tank');
  const mage = structuredClone(g0);
  mage.type = 'mage'; mage.id = 'mm1'; mage.x = egg2.x - 1; mage.y = egg2.y; mage.attacksLeft = 9; mage.moved = false; mage.acted = false;
  good.units.push(mage); egg2.hp = 5; good.current = 'A';
  refreshMemory(good);
  const rg = applyAction(good, { type: 'ATTACK', unitId: 'mm1', targetId: egg2.id });
  assert.ok(rg.ok && !rg.state.units.some((u) => u.id === egg2.id), '法师把卵打死了');
  const rec = rg.state.levelState?.historic?.magicKills?.['chicken-egg'];
  assert.ok(rec && rec.bad === 0 && rec.total >= 1, '魔攻击杀卵不记坏账');
  assert.equal(st(rg.state), 'pending', '没通关 → 还没定星');
  rg.state.winner = 'A';
  assert.equal(st(rg.state), 'pass', '通关且卵全是魔攻击杀 → 通过');
});

test('unitMax：否决人类在场数超过上限一次就失星（看历史峰值，缩回去也没用）', () => {
  const lv = levelById('level:containment-06-chicken');
  const mk = () => createMatch({ ...BASE, level: lv, expansionIds: lv.expansions.require, levelChallenges: ['c06-pop'] }, 12345);
  const st = (s) => evaluateChallenges(s, 'A').find((e) => e.id === 'c06-pop')?.status;
  const s = mk();
  assert.equal(st(s), 'pending', '开局 2 只没超 → 还没定星');
  /* 真走一手：把鸡人在 A 回合结束时多塞 4 只（2+4=6 > 5），触发峰值记录 */
  const chicken = s.units.find((u) => u.type === 'chicken-human');
  for (let i = 0; i < 4; i += 1) s.units.push({ ...chicken, id: 'ck' + i, x: chicken.x, y: chicken.y, hp: s.unitTypes['chicken-human'].maxHp });
  refreshMemory(s);
  let next = applyAction(s, { type: 'END_TURN' });
  assert.ok(next.ok, '结束回合成功');
  /* 现在 11 只 > 10 → 失星（即使之后杀掉） */
  assert.ok((next.state.units.filter((u) => u.type === 'chicken-human').length) > 5, '场上否决人类超过 5 只');
  assert.equal(st(next.state), 'fail', '超过 5 只 → 已失星');
  /* 把多出来的删掉再结束一手：峰值为历史，仍失星 */
  next.state.units = next.state.units.filter((u) => u.type !== 'chicken-human' || u.id === chicken.id || u.id === 'ck1');
  refreshMemory(next.state);
  const r2 = applyAction(next.state, { type: 'END_TURN' });
  assert.equal(st(r2.state), 'fail', '缩回去也补不回来');
});

test('解散也算阵亡：解散一个非建筑单位，lossTally +1（「不损精兵」不能靠解散逃课）；拆建筑不算', () => {
  const s = fresh({ expansionIds: ['containment'], holdWinner: true });
  for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
  s.cities = [];
  for (const t of s.tiles) t.cityId = null;
  s.units = [];
  const m = place2(s, 'A', 'militia', 3, 3);
  place2(s, 'B', 'militia', 10, 10);
  abilityApi.spawn(s, 'A', 'bunker', 6, 6);
  const b = s.units.find((u) => u.type === 'bunker');
  refreshMemory(s);
  s.current = 'A';
  const before = s.lossTally?.A ?? 0;
  let r = applyAction(s, { type: 'DISBAND', unitId: m.id });
  assert.ok(r.ok, '解散民兵成功');
  assert.equal(r.state.lossTally?.A ?? 0, before + 1, '解散民兵记一笔阵亡');
  assert.equal(r.state.lossByType?.A?.militia ?? 0, 1, '按兵种也记一笔');
  const beforeB = r.state.lossTally?.A ?? 0;
  r = applyAction(r.state, { type: 'DISBAND', unitId: b.id });
  assert.ok(r.ok, '拆碉堡成功');
  assert.equal(r.state.lossTally?.A ?? 0, beforeB, '建筑拆了不算阵亡');
});

test('magicKills：兵种没魔攻、但技能写明是魔法伤害（邪龙王「陨卵」）击杀卵 → 算魔攻击杀', () => {
  const lv = levelById('level:containment-06-chicken');
  const s = createMatch({ ...BASE, level: lv, expansionIds: lv.expansions.require, levelChallenges: ['c06-magic'] }, 12345);
  const st = (x) => evaluateChallenges(x, 'A').find((e) => e.id === 'c06-magic')?.status;
  /* 摆一个邪龙王（无魔攻，靠技能）和一枚卵（同席位），卵残血，让陨卵砸死 */
  const dragon = place2(s, 'A', 'evil-dragon-king', 12, 2);
  dragon.skillCd = {};
  const egg = { ...s.units.find((u) => u.type === 'chicken-human'), id: 'egg1', type: 'chicken-egg', x: 14, y: 2, hp: 1 };
  s.units.push(egg);
  refreshMemory(s);
  s.current = 'A';
  const r = applyAction(s, { type: 'HERO_SKILL', unitId: dragon.id, skillId: 'dragon-egg', targetX: 13, targetY: 2 });
  assert.ok(r.ok, '陨卵放得出来');
  assert.ok(!r.state.units.some((u) => u.id === 'egg1'), '陨卵把卵砸死了');
  const rec = r.state.levelState?.historic?.magicKills?.['chicken-egg'];
  assert.ok(rec && rec.total >= 1 && rec.bad === 0, '技能写明魔法伤害 → 不算非魔攻击杀');
});

test('killTarget 多兵种：否决人类杀光但还有卵 → 不判赢；卵也清光才算赢', () => {
  const lv = levelById('level:containment-06-chicken');
  const s = createMatch({ ...BASE, level: lv, expansionIds: lv.expansions.require }, 12345);
  /* 把两只鸡人移走，只留一枚卵（同席位）：不该判赢 */
  const chicken = s.units.find((u) => u.type === 'chicken-human');
  s.units = s.units.filter((u) => u.type !== 'chicken-human');
  s.units.push({ ...chicken, id: 'egg1', type: 'chicken-egg', x: chicken.x, y: chicken.y, hp: s.unitTypes['chicken-egg'].maxHp });
  refreshMemory(s);
  s.current = 'A';
  let r = applyAction(s, { type: 'END_TURN' });
  assert.equal(r.state.winner ?? null, null, '只剩卵：不算赢（卵会孵鸡人）');
  /* 卵也没了 → 赢 */
  r.state.units = r.state.units.filter((u) => u.type !== 'chicken-egg');
  refreshMemory(r.state);
  r.state.current = 'A';
  r = applyAction(r.state, { type: 'END_TURN' });
  assert.equal(r.state.winner, 'A', '鸡人和卵都没了 → 赢');
});

test('C-7「巨型海鳗」：海鳗泡在海里认领 @giant-eel 席 + 稳定锚归玩家 + 把「密钥运载器」送到目标区才算赢；锚 90 压不住记忆修改、升到 120 才压得住', () => {
  const lv = levelById('level:containment-07-eel');
  assert.ok(lv, '关卡存在');
  const v = validateLevel(lv);
  assert.equal(v.ok, true, JSON.stringify(v.ok ? '' : v.errors));
  const s = createMatch({ ...BASE, level: lv, expansionIds: lv.expansions.require }, 12345);
  const eel = s.units.find((u) => u.type === 'giant-eel');
  assert.ok(eel, '开局有一只巨型海鳗');
  assert.equal(eel.owner, '@giant-eel', '海鳗认领自己的收容物席位');
  assert.ok(s.tiles.every((t) => !(t.x >= eel.x && t.x < eel.x + 3 && t.y >= eel.y && t.y < eel.y + 3) || t.terrain === 'water' || t.terrain === 'deep'), '海鳗 3×3 整个泡在水里');
  assert.equal(s.cities.some((c) => c.owner === 'B'), false, '蓝方没有城');
  assert.equal(s.units.some((u) => u.owner === 'B'), false, '不勾「迷失之人」就没有蓝方军队');
  const poor = createMatch({ ...BASE, level: lv, expansionIds: lv.expansions.require, levelChallenges: ['c07-poor'] }, 12345);
  assert.equal(poor.players.A.gold, 200, '囊中羞涩：开局金币固定 200');
  /* 勾「迷失之人」→ 开局刷蓝方军队（B 席，无城）；不勾就没有 */
  const sent = createMatch({ ...BASE, level: lv, expansionIds: lv.expansions.require, levelChallenges: ['c07-sentries'] }, 12345);
  const sentBs = sent.units.filter((u) => u.owner === 'B');
  assert.ok(sentBs.length >= 4 && sentBs.some((u) => u.type === 'tank'), '迷失之人：开局在海鳗旁刷出蓝方军队');
  assert.equal(sent.units.some((u) => u.owner === 'A' && u.type === 'militia'), false, '迷失之人不再放我方民兵');
  const anchor = s.units.find((u) => u.type === 'reality-anchor');
  assert.ok(anchor && anchor.owner === 'A', '现实稳定锚开局就在、归玩家');
  assert.ok(lv.challenges?.some((c) => c.check?.kind === 'maxRounds'), '有「快速护送」这颗星');
  assert.ok(lv.challenges?.some((c) => typeof c.modifier?.playerGoldFlat === 'number'), '有「囊中羞涩」这条困难词条（开局金 200）');
  assert.ok(lv.challenges?.some((c) => c.id === 'c07-sentries'), '有「迷失之人」这条困难词条');
  assert.ok(lv.events?.some((e) => e.id === 'c07-blue-sentries' && JSON.stringify(e.when).includes('c07-sentries')), '迷失之人：勾了才刷蓝方军队');
  assert.equal(lv.challenges?.some((c) => c.check?.kind === 'maxLosses'), false, '「精兵少损」已换成「囊中羞涩」');
  assert.equal(lv.challenges?.some((c) => c.check?.kind === 'clearWithModifier' && c.modifier?.enemyHpPct), false, '没有「精锐敌军」');
  assert.equal(lv.expansions?.require?.includes('air'), false, '空军包不开');
  assert.ok(lv.expansions?.forbid?.includes('air'), '空军包禁掉');
  /* 胜利目标 = 护送：运载器（关卡专属兵种）到目标区才算赢；运载器丢了自己不算赢 */
  const goal = lv.goals.find((g) => g.kind === 'escort');
  assert.ok(goal && goal.unitType === 'c07-carrier' && goal.label === '密钥运载器', '目标是把密钥运载器送到目标区');
  const carrier = s.units.find((u) => u.type === 'c07-carrier');
  assert.ok(carrier && carrier.owner === 'A', '开局运载器在城里、归玩家');
  assert.equal(s.unitTypes['c07-carrier']?.artId, 'armoredcar', '运载器借用车形美术（装甲车）');
  assert.ok((s.unitTypes['c07-carrier']?.artScale ?? 1) > 1, '运载器放大，免得和装甲车混');
  const mk2 = () => createMatch({ ...BASE, level: lv, expansionIds: lv.expansions.require }, 12345);
  const s2 = mk2();
  const c2 = s2.units.find((u) => u.type === 'c07-carrier')!;
  c2.x = 18; c2.y = 0;
  assert.equal(applyAction(s2, { type: 'END_TURN' }).state.winner, 'A', '运载器到了目标区就赢');
  const s3 = mk2();
  s3.units = s3.units.filter((u) => u.type !== 'c07-carrier');
  refreshMemory(s3);
  assert.notEqual(applyAction(s3, { type: 'END_TURN' }).state.winner, 'A', '没有运载器（它没了）不算赢');
  /* 把**运载器**送到海鳗脚边（离 3×3 外缘 1 格），锚放运载器旁边（1 格）——即「带着锚护送过去」：
   * 锚只有 90 时压不住记忆修改（运载器会被改了阵营），升到 120 才护得住 */
  const run = (upgrade: boolean) => {
    let st = createMatch({ ...BASE, level: lv, expansionIds: lv.expansions.require }, 12345);
    const a = st.units.find((u) => u.type === 'reality-anchor');
    const e = st.units.find((u) => u.type === 'giant-eel');
    const tank = st.units.find((u) => u.type === 'c07-carrier');
    /* 运载器站海鳗西边（离 3×3 外缘 1 格）；锚放运载器旁边（1 格）——即「带着锚」护送 */
    tank.x = 17; tank.y = 5;
    a.x = 17; a.y = 6;
    refreshMemory(st);
    st.current = 'A';
    if (upgrade) {
      st.players.A.gold = 99999;
      for (let k = 0; k < 6; k += 1) {
        const r = applyAction(st, { type: 'UNIT_ACTION', unitId: a.id, actionId: 'anchor:upgrade' });
        assert.ok(r.ok, '锚升一级');
        st = r.state;
      }
      assert.equal(st.units.find((u) => u.id === a.id)?.custom?.['reality-anchor:depth'], 120, '六次升级后深度到 120');
    }
    for (let k = 0; k < 6; k += 1) {
      const r = applyAction(st, { type: 'END_TURN' });
      if (!r.ok) break;
      st = r.state;
    }
    return st.units.find((u) => u.id === tank.id)?.owner;
  };
  const o1 = run(false);
  const o2 = run(true);
  assert.ok(o1 !== 'A', `锚只有 90：记忆修改 117 压不住，运载器被改了阵营（实际 ${o1}）`);
  assert.equal(o2, 'A', '锚升到 120：记忆修改被压住，运载器还是 A 的');
});

test('C-8「不灭孽蜥」：红蓝两方各一座城 + 孽蜥认领独立席位 + 守到第 30 轮才算赢 + 必开空军与时代军备 + 三颗星不是零损失', () => {
  const lv = levelById('level:containment-08-lizard');
  assert.ok(lv, '关卡存在');
  const v = validateLevel(lv);
  assert.equal(v.ok, true, JSON.stringify(v.ok ? '' : v.errors));
  const s = createMatch({ ...BASE, level: lv, expansionIds: lv.expansions.require }, 12345);
  assert.equal(s.cities.some((c) => c.owner === 'A'), true, '红方（玩家）有城');
  assert.equal(s.cities.some((c) => c.owner === 'B'), true, '蓝方（电脑）有城');
  assert.ok(s.units.some((u) => u.owner === 'B' && s.unitTypes[u.type]?.category === 'combat'), '蓝方开局有兵');
  const liz = s.units.find((u) => u.type === 'immortal-lizard');
  assert.ok(liz, '开局场上有一只不灭孽蜥');
  assert.equal(liz.owner, '@immortal-lizard', '孽蜥认领自己的收容物席位（不分敌我）');
  /* 胜负：不到 30 轮不判赢；推到第 30 轮 → 红方赢 */
  assert.equal(applyAction(s, { type: 'END_TURN' }).state.winner ?? null, null, '第 1 轮不判赢');
  const late = { ...s, round: 30, turn: s.turn };
  assert.equal(applyAction(late, { type: 'END_TURN' }).state.winner, 'A', '守到第 30 轮 → 红方赢');
  /* 三颗星：不能有零损失这类判据；「流毒无穷」看孽蜥被击杀次数；「久守不怠」多守 10 轮 */
  const checks = (lv.challenges ?? []).map((c) => c.check?.kind ?? 'modifier');
  assert.equal(checks.includes('maxLosses'), false, '三颗星里没有零损失/少损');
  assert.equal(checks.includes('noCityLost'), false, '三颗星里没有「城池不失」这类全城不失判据');
  assert.ok(lv.challenges?.some((c) => c.id === 'c08-poison' && c.check?.kind === 'avoidEvent'), '有「流毒无穷」这条困难词条（事件计数）');
  const hold = lv.challenges?.find((c) => c.id === 'c08-hold');
  assert.ok(hold?.modifier?.extraSurviveRounds && hold.modifier.extraSurviveRounds > 0, '「久守不怠」：多守 N 轮才赢');
  const holdMatch = createMatch({ ...BASE, level: lv, expansionIds: lv.expansions.require, levelChallenges: ['c08-hold'] }, 12345);
  const holdLate = { ...holdMatch, round: 30, turn: holdMatch.turn };
  assert.equal(applyAction(holdLate, { type: 'END_TURN' }).state.winner ?? null, null, '勾了「久守不怠」：第 30 轮还不算赢');
  const holdEnd = { ...holdMatch, round: 30 + (hold!.modifier!.extraSurviveRounds ?? 0), turn: holdMatch.turn };
  assert.equal(applyAction(holdEnd, { type: 'END_TURN' }).state.winner, 'A', '勾了「久守不怠」：守到多的轮数 → 红方赢');
  /* 必开空军 + 时代军备（用户 2027-01-02：多兵种对策孽蜥）；玩家开局多给时代 6 经济单位 */
  assert.ok(lv.expansions?.require?.includes('air') && lv.expansions?.require?.includes('era-arms'), '关卡必开空军与时代军备');
  assert.ok(s.unitTypes.af_jet && s.unitTypes.ct_tank, '开局兵种表里有空军与时代军备的兵种');
  assert.ok(s.units.filter((u) => u.owner === 'A' && u.type === 'ct_logistics').length >= 2, '玩家开局多给时代 6 经济单位（物流中心）');
  /* 红方兵被打光只剩城 → 不算败（城还在就能守到第 30 轮）——用户 2027-01-02 */
  const onlyCity = createMatch({ ...BASE, level: lv, expansionIds: lv.expansions.require }, 12345);
  onlyCity.cities = onlyCity.cities.filter((c) => c.owner !== 'B');
  onlyCity.units = onlyCity.units.filter((u) => u.owner !== 'A' && u.owner !== 'B');
  assert.equal(applyAction(onlyCity, { type: 'END_TURN' }).state.winner ?? null, null, '蓝方出局 + 红方兵光剩城：不判孽蜥赢');
});

run();
console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
if (stats.failed > 0) process.exit(1);
