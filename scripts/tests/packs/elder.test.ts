// @ts-nocheck
/**
 * 「收容」第三只收容物「恐怖老人」（horror-elder）的用例。
 * 设计定稿：`docs/DESIGN-CONTAINMENT-3RD-2026-12-17.md`。
 * 单独跑：node --experimental-strip-types scripts/tests/packs/elder.test.ts
 */
import { pathToFileURL } from 'node:url';
import { test, assert, fresh, place2, stats } from '../support.ts';
import { expansionById } from '../../../src/core/expansions.ts';
import { refreshMemory, attacksPerTurn, effectiveStats, canStandAt, reachableTiles, applyAction, abilityApi, visibleTilesOn, attackableTargets, fireUnitSpawnedForNew } from '../../../src/core/rules.ts';
import { abilityById } from '../../../src/core/ability-registry.ts';
import { applyDecay } from '../../../src/core/containment/elder/decay.ts';
import { hasPocket } from '../../../src/core/containment/elder/pocket.ts';
import { huntPreyOf } from '../../../src/core/containment/elder/hunt.ts';
import { playerView } from '../../../src/core/fog.ts';
import { unitAiClaimsOf } from '../../../src/core/unit-ai.ts';
import { CONTAINMENT } from '../../../src/core/containment-packs.ts';

function flat() {
  const s = fresh({ expansionIds: ['containment'], disabledSubRules: ['halving', 'dawn-time'], holdWinner: true });
  for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
  s.units = [];
  refreshMemory(s);
  return s;
}

export function run() {
  console.log('\n恐怖老人（horror-elder）');

  test('T0 数值：生命 130 / 护甲 100 / 攻击 30 / 移动 3 / 射程 2 / 溅射 1 / 视野 5', () => {
    const s = flat();
    const d = s.unitTypes['horror-elder'];
    assert.ok(d, 'horror-elder 应该进 unitTypes');
    assert.equal(d.maxHp, 130);
    assert.equal(d.armor, 100);
    assert.equal(d.atk, 30);
    assert.equal(d.move, 3);
    assert.equal(d.range, 2);
    assert.equal(d.splash, 1, '溅射半径 1');
    assert.equal(d.vision, 5);
  });

  test('T0 出处：不可造、不受控、有友伤、超感知 + 五个专属能力', () => {
    const s = flat();
    const d = s.unitTypes['horror-elder'];
    assert.equal(d.summonedOnly, true);
    assert.deepEqual(
      [...d.abilities].sort(),
      ['elder-aura', 'elder-decay', 'elder-hunt', 'elder-phase', 'elder-return', 'elder-revive', 'super-sense'].sort(),
      '穿墙/衰朽/捕猎/复苏/回归/衰朽光环 + 超感知',
    );
    const e = place2(s, 'B', 'horror-elder', 5, 5);
    assert.equal(attacksPerTurn(s, e), 2, '攻击次数 2（作者 2026-12-17）');
  });

  test('T0 扩展包登记：五个能力登记在收容包里（规则书/兵种面板能查到）', () => {
    const ex = expansionById('containment');
    const ids = (ex.abilities ?? []).map((a) => a.id);
    for (const id of ['elder-phase', 'elder-decay', 'elder-hunt', 'elder-revive', 'elder-return']) {
      assert.ok(ids.includes(id), `能力 ${id} 要在 CONTAINMENT.abilities 里`);
    }
    assert.ok((ex.units ?? []).some((u) => u.id === 'horror-elder'), '恐怖老人兵种要在 CONTAINMENT.units 里');
  });
  test('T1 穿墙：能站山/水/丘陵（步耗 1）、能穿敌军；普通兵不能', () => {
    const s = flat();
    const e = place2(s, 'B', 'horror-elder', 5, 5);
    for (const [x, y, t] of [[5, 4, 'mountain'], [6, 5, 'water'], [4, 5, 'forest'], [5, 6, 'hill']]) {
      s.tiles[y * s.w + x].terrain = t;
    }
    refreshMemory(s);
    assert.equal(canStandAt(s, 5, 4, 'horror-elder'), true, '可以站到山上');
    assert.equal(canStandAt(s, 6, 5, 'horror-elder'), true, '可以走过水域');
    assert.equal(canStandAt(s, 5, 4, 'militia'), false, '普通兵不能站山（对照）');
    const reach = reachableTiles(s, e);
    assert.equal(reach.get(4 * s.w + 5), 1, '上山步耗 1');
    assert.equal(reach.get(5 * s.w + 6), 1, '过水步耗 1');

    // 穿敌军：越过敌军到后面
    const s2 = flat();
    const e2 = place2(s2, 'B', 'horror-elder', 5, 5);
    place2(s2, 'A', 'militia', 6, 5);
    place2(s2, 'A', 'militia', 7, 5);
    refreshMemory(s2);
    const r2 = reachableTiles(s2, e2);
    assert.equal(r2.has(5 * s2.w + 8), true, '能穿过敌军走到后面');
    const m = place2(s2, 'A', 'militia', 12, 5);
    refreshMemory(s2);
    const r3 = reachableTiles(s2, m);
    assert.equal(r3.has(5 * s2.w + 8), false, '普通兵不能穿敌军（对照）');
  });
  test('T2 衰朽：10 回合、每回合 ceil(10% 最大生命) 物理伤（走护甲）；被命中 +10 回合；到期消失', () => {
    const s = flat();
    // e 放远（老人 AI 在 test-rules 下会自己动/打——只验衰朽状态，别让它打到 m）
    const e = place2(s, 'B', 'horror-elder', 12, 12);
    const m = place2(s, 'B', 'militia', 2, 2); // 28hp 2甲 → ceil(2.8)=3，3-2=1 伤（B 的兵：B 回合开始才 tick）
    const ab = abilityById('elder-decay');
    const hit = (dmg) => ab.hooks.onStrike[0].apply({ state: s, self: e, target: m, damage: dmg, api: abilityApi });
    hit(8);
    assert.equal(m.status?.decay, 10, '被命中 +10 回合');
    hit(8);
    assert.equal(m.status?.decay, 20, '再命中 +10 回合（叠加）');
    // 过自己的回合：每回合掉 3-2甲=1 血
    s.current = 'A';
    const r1 = applyAction(s, { type: 'END_TURN' }).state; // A→B
    const hpB = r1.units.find((u) => u.id === m.id)?.hp;
    assert.equal(hpB, 27, 'B 的回合开始吃 1 点衰朽（3 伤走 2 甲）');

    // 走护甲：100 甲的单位吃 3 伤不掉血
    const s2 = flat();
    const el = place2(s2, 'B', 'horror-elder', 5, 5);
    applyDecay(s2, el);
    s2.current = 'B';
    let st = s2;
    for (let i = 0; i < 2; i++) st = applyAction(st, { type: 'END_TURN' }).state;
    assert.equal(st.units.find((u) => u.id === el.id)?.hp, 130, '衰朽走护甲：100 甲把 3 伤吃光');

    // 到期消失：10 回合后 decay 没了
    const s3 = flat();
    const m3 = place2(s3, 'B', 'militia', 5, 5);
    s3.units.find((u) => u.id === m3.id).hp = 999;
    applyDecay(s3, m3);
    s3.current = 'A';
    let st3 = s3;
    for (let i = 0; i < 22; i++) st3 = applyAction(st3, { type: 'END_TURN' }).state; // 11 个 B 回合
    const mm = st3.units.find((u) => u.id === m3.id);
    assert.ok(!mm || ((mm.status?.decay ?? 0) === 0), '10 回合后衰朽消失');
  });
  test('T3 口袋次元 + 捕猎：懒创建新棋盘、边长 max(4,地球/2)、平原/丘陵/高原迷宫；捕猎拖人进口袋、里面每回合 +2 衰朽', () => {
    const s = flat();
    const e = place2(s, 'B', 'horror-elder', 5, 5);
    const m = place2(s, 'A', 'militia', 5, 6);
    m.hp = 10; // 10/28 < 50% → 猎物
    refreshMemory(s);
    assert.equal(hasPocket(s), false, '没人进过 → 还没建（懒创建）');
    // 推进到 B 的回合：onTurnStart 里捕猎
    s.current = 'A';
    const r = applyAction(s, { type: 'END_TURN' });
    assert.equal(r.ok, true);
    assert.equal(r.state.current, 'B');
    assert.equal(hasPocket(r.state), true, '捕猎后建了口袋次元');
    const pb = r.state.boards['pocket-dim'];
    const expectSize = Math.max(4, Math.floor(Math.min(r.state.w, r.state.h) / 2));
    assert.equal(pb.w, expectSize, '边长 = max(4, 地球/2)');
    assert.equal(pb.h, expectSize);
    const terrains = new Set(pb.tiles.map((t) => t.terrain));
    for (const tt of terrains) assert.ok(['plain', 'hill', 'plateau'].includes(tt), `口袋次元只有平原/丘陵/高原（看到 ${tt}）`);
    const mm = r.state.units.find((u) => u.id === m.id);
    assert.equal(mm.board, 'pocket-dim', '猎物被拖进口袋次元');
    assert.equal(r.state.units.find((u) => u.id === e.id).custom['elder:huntCd'], 3, '捕猎进冷却 3 回合');
    // 当回合：猎物先在老人的「衰朽光环」半径 2 内被 +2（2026-12-17 新光环），被拖进口袋后口袋再 +2 → 4
    assert.equal(mm.status?.decay, 4, '拖进口袋的当回合：光环 +2 + 口袋 +2 = 4');
    // 2026-12-18 第 3.3 步：老人认领自己的独立席位（`@horror-elder`）后，轮到 A 之前会先过它 ——
    // 所以「一直 END_TURN 直到再次轮到 A」而不是只按一次。
    assert.equal(r.state.current, 'B');
    let st2 = r.state;
    for (let i = 0; i < 10 && st2.current !== 'A'; i++) {
      const step = applyAction(st2, { type: 'END_TURN' });
      assert.equal(step.ok, true, step.ok ? '' : step.reason);
      st2 = step.state;
    }
    assert.equal(st2.current, 'A', '再次轮到 A');
    const mm2 = st2.units.find((u) => u.id === m.id);
    assert.equal(mm2.status?.decay, 5, '每回合：自身 -1 + 口袋 +2 = 净 +1（4→5）');
  });

  test('T3 捕猎阈/冷却：只有残血（<50%）、半径 2 内才捕；冷却期间不捕', () => {
    const s = flat();
    const e = place2(s, 'B', 'horror-elder', 5, 5);
    const full = place2(s, 'A', 'militia', 5, 6); // 满血 → 不是猎物
    refreshMemory(s);
    assert.deepEqual(huntPreyOf(s, e), [], '满血不是猎物');
    full.hp = 14; // 14/28 = 50% → 不是 < 50%
    assert.deepEqual(huntPreyOf(s, e), [], '正好 50% 不算（阈值 50% 不含等号？暂时按 <50%）');
    full.hp = 13;
    assert.equal(huntPreyOf(s, e).length, 1, '13/28 < 50% → 是猎物');
    // 距离 3 外不算
    const s2 = flat();
    const e2 = place2(s2, 'B', 'horror-elder', 5, 5);
    const far = place2(s2, 'A', 'militia', 5, 8); // 距离 3 > 2
    far.hp = 10;
    refreshMemory(s2);
    assert.equal(huntPreyOf(s2, e2).length, 0, '半径 2 以外不算');
  });
  test('T4 单兵 AI：打视野内最残的（血量/满血 最小）；冷却好 + 有猎物 → 捕猎（onTurnStart）', () => {
    const s = flat();
    const e = place2(s, 'B', 'horror-elder', 5, 5);
    const full = place2(s, 'A', 'militia', 5, 6); // 满血（ratio 1）
    const half = place2(s, 'A', 'militia', 6, 5); half.hp = 14; // 半血（ratio 0.5）→ 最残
    refreshMemory(s);
    const pv = playerView(s, 'A');
    const view = pv.state;
    const unit = view.units.find((u) => u.id === e.id);
    const claim = unitAiClaimsOf({
      view, unit, def: view.unitTypes['horror-elder'], api: abilityApi, own: [], rejected: new Set(),
      foes: view.units.filter((u) => u.owner !== 'A'),
      allies: view.units.filter((u) => u.owner === 'A' && u.id !== e.id),
      visible: new Set(pv.visible),
    });
    assert.ok(claim.actions.some((a) => a.type === 'ATTACK' && a.targetId === half.id), '打最残的（半血民兵），不是满血的');
  });
  test('T5 复苏：恐怖老人被杀 → 在口袋次元满血复活（同主人）', () => {
    const s = flat();
    const e = place2(s, 'B', 'horror-elder', 5, 5);
    const victim = { ...e };
    // 模拟死亡：从 units 摘掉 + 调 onUnitKilled（真实流程 killUnit 先 filter 再喊钩子）
    s.units = s.units.filter((u) => u.id !== e.id);
    CONTAINMENT.hooks.onUnitKilled({ state: s, victim, killerOwner: 'A', api: abilityApi, sweepDead: () => {} });
    const elders = s.units.filter((u) => u.type === 'horror-elder');
    assert.equal(elders.length, 1, '在口袋次元复活了一只');
    assert.equal(elders[0].board, 'pocket-dim', '复活在口袋次元');
    assert.equal(elders[0].hp, 130, '满血');
    // 2026-12-18 第 3.3 步：复活的老人认领自己的独立席位（`@horror-elder`），不再挂原主人 B 名下
    assert.equal(elders[0].owner, '@horror-elder', '归它自己的独立席位（@horror-elder）');
    assert.ok(s.boards?.['pocket-dim'], '口袋次元被建出来了');
  });

  test('T5 回归：口袋次元里没有敌人时，恐怖老人回归地球；有敌人时不回归', () => {
    const s = flat();
    s.boards = { 'pocket-dim': { id: 'pocket-dim', kind: 'shadow', name: '口袋次元', w: 8, h: 8, tiles: Array.from({ length: 64 }, () => ({ terrain: 'plain', cityId: null })) } };
    const e = place2(s, 'B', 'horror-elder', 2, 2);
    e.board = 'pocket-dim';
    refreshMemory(s);
    s.current = 'A';
    const r = applyAction(s, { type: 'END_TURN' }); // → B 回合开始 → 回归
    const u = r.state.units.find((x) => x.id === e.id);
    assert.equal(u.board, 'earth', '口袋无敌人 → 回归地球');

    // 口袋里有敌人 → 不回归
    const s2 = flat();
    s2.boards = { 'pocket-dim': { id: 'pocket-dim', kind: 'shadow', name: '口袋次元', w: 8, h: 8, tiles: Array.from({ length: 64 }, () => ({ terrain: 'plain', cityId: null })) } };
    const e2 = place2(s2, 'B', 'horror-elder', 2, 2);
    e2.board = 'pocket-dim';
    const foe = place2(s2, 'A', 'militia', 5, 5);
    foe.board = 'pocket-dim';
    refreshMemory(s2);
    s2.current = 'A';
    const r2 = applyAction(s2, { type: 'END_TURN' });
    assert.equal(r2.state.units.find((x) => x.id === e2.id).board, 'pocket-dim', '口袋里有敌人 → 不回');
  });
  test('T5 回归落点：是随机的一个能站陆地格（不会每次都从同一角落出现）', () => {
    // 以前从 (0,0) 按行扫、返回第一个能站的格 → 每次都从同一个角落出现。
    const spots = new Set();
    for (let k = 0; k < 12; k += 1) {
      const s = flat();
      s.boards = { 'pocket-dim': { id: 'pocket-dim', kind: 'shadow', name: '口袋次元', w: 8, h: 8, tiles: Array.from({ length: 64 }, () => ({ terrain: 'plain', cityId: null })) } };
      const e = place2(s, 'B', 'horror-elder', 2, 2);
      e.board = 'pocket-dim';
      e.x = 1 + (k % 4); e.y = 1 + ((k >> 1) % 4); // 换单位位置做不同的盐
      s.seed = (s.seed ?? 1) + k * 7919;
      refreshMemory(s);
      s.current = 'A';
      const r = applyAction(s, { type: 'END_TURN' });
      const u = r.state.units.find((x) => x.id === e.id);
      spots.add(`${u.x},${u.y}`);
    }
    assert.ok(spots.size > 1, `回归落点应该会变（实际 ${spots.size} 个：${[...spots].join(' ')}）`);
  });

  test('口袋次元全图视野：恐怖老人在口袋次元里 → 该玩家看得见口袋次元的每一个格子', () => {
    const s = flat();
    s.boards = { 'pocket-dim': { id: 'pocket-dim', kind: 'shadow', name: '口袋次元', w: 8, h: 8, tiles: Array.from({ length: 64 }, () => ({ terrain: 'plain', cityId: null })) } };
    const e = place2(s, 'B', 'horror-elder', 2, 2);
    e.board = 'pocket-dim';
    refreshMemory(s);
    const vis = visibleTilesOn(s, 'B', 'pocket-dim');
    assert.equal(vis.size, 64, '恐怖老人在口袋次元 → B 看得见 64 格全图');
    const visA = visibleTilesOn(s, 'A', 'pocket-dim');
    assert.equal(visA.size, 0, 'A 没老人在里面 → 看不见');
  });

  test('老人认领独立席位 @horror-elder 后：不再属于 B 席（B 的 playerView 里看不到它，B 的视野也不含它周围）', () => {
    // 2026-12-19：uncontrolled 删掉后靠独立席位区分——老人是 @horror-elder 席的单位，
    // 不是 B 的兵。B 的 playerView 按 B 自己单位的视野裁（@horror-elder 的视野不归 B）。
    const s = flat();
    const e = place2(s, 'B', 'horror-elder', 5, 5);
    fireUnitSpawnedForNew(s);
    place2(s, 'B', 'militia', 12, 12); // 正常兵（对比）
    refreshMemory(s);
    assert.equal(s.units.find((u) => u.id === e.id).owner, '@horror-elder', '老人归 @horror-elder 席');
    const pv = playerView(s, 'B', false, true);
    assert.equal(pv.state.units.some((u) => u.type === 'horror-elder'), false, '视野外 · @horror-elder 席的老人不显示给 B');
    assert.ok(pv.state.units.some((u) => u.type === 'militia'), 'B 自己的兵照旧显示');
  });

  test('衰朽走统一入口：普通单位照常叠；雕像有「状态抗性」（深度 100）→ 衰朽（深度 0）被挡', () => {
    const s = flat();
    const e = place2(s, 'B', 'horror-elder', 12, 12);
    const m = place2(s, 'A', 'militia', 5, 5);
    const st = place2(s, 'A', 'statue', 6, 5);
    const ab = abilityById('elder-decay');
    ab.hooks.onStrike[0].apply({ state: s, self: e, target: m, damage: 1, api: abilityApi });
    ab.hooks.onStrike[0].apply({ state: s, self: e, target: st, damage: 1, api: abilityApi });
    assert.ok((m.status?.decay ?? 0) > 0, '普通兵照常叠衰朽');
    assert.equal(st.status?.decay, undefined, '雕像状态抗性挡住衰朽（深度 0 < 100）');
  });

  test('捕猎与单兵 AI 不把同席的另一只恐怖老人当目标/猎物（同类同席不互打）', () => {
    const s = flat();
    const e1 = place2(s, '@horror-elder', 'horror-elder', 5, 5);
    const e2 = place2(s, '@horror-elder', 'horror-elder', 6, 5);
    e2.hp = 10;
    refreshMemory(s);
    assert.equal(huntPreyOf(s, e1).length, 0, '同席的残血恐怖老人不是猎物');
    const m = place2(s, 'A', 'militia', 5, 6);
    m.hp = 10;
    refreshMemory(s);
    assert.equal(huntPreyOf(s, e1).length, 1, '别的席位的残血单位照常是猎物');
  });

  test('老人的视野属于它自己的 @horror-elder 席（独立席位共享视野），老人自己也能打视野内的目标', () => {
    const s = flat();
    const e = place2(s, 'B', 'horror-elder', 5, 5);
    fireUnitSpawnedForNew(s);
    place2(s, 'A', 'militia', 5, 6);
    refreshMemory(s);
    assert.equal(visibleTilesOn(s, 'B').has(6 * s.w + 5), false, '老人的视野不归 B（B 看不到那一格）');
    assert.equal(visibleTilesOn(s, '@horror-elder').has(6 * s.w + 5), true, '老人的视野归它自己的席位（@horror-elder 看得到）');
    assert.equal(attackableTargets(s, e).length > 0, true, '老人自己能打视野内的目标');
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
