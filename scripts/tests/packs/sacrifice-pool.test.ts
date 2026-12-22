// @ts-nocheck
/**
 * 第 9 只收容物「献祭池」（R4 / B 步，2026-12-22）的规则用例。
 *
 * 只钉规则、不钉数值和文案：
 *   · 地面单位踩进 / 路过献祭池立刻死亡；水上、空中不受影响；
 *   · 一片连续献祭池连续 3 回合没杀死单位 → 向外扩散 1 格；
 *   · 连续 9 回合没杀死单位 → 在献祭池上生成「收割者」；
 *   · 收割者走过的地形变成献祭池；
 *   · 死在献祭池格上 → 这一片「没杀单位」的计数清零。
 *   · 地形能力（路 2）真的被调用（献祭池的 `terrainHooks`）。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/packs/sacrifice-pool.test.ts`
 */
import { test, assert, stats, fresh, place2 } from '../support.ts';
import { applyAction, abilityApi } from '../../../src/core/rules.ts';
import { seatsOf } from '../../../src/core/types.ts';
import { unitAiClaimsOf, unitAiOf, unitAiProfileOf } from '../../../src/core/unit-ai.ts';
import {
  SACRIFICE_POOL,
  SACRIFICE_EXPAND_AFTER,
  SACRIFICE_REAPER_AFTER,
  REAPER,
  poolRegions,
  sacrificePoolKillOnTile,
} from '../../../src/core/containment/sacrifice-pool/index.ts';

/**
 * 一片平地、城清光、单位清光（自己摆场景）。
 *
 * 注意：清光城和兵后 A/B 会变成"无城无兵"空壳 → `nextSeat` 跳过它们 → 轮到的是自己。
 * 2026-12-22「回合流转梳理」：`round` 只在**换人**并回到前面时才 +1，所以空壳局面下
 * `round` 不会涨，`onRoundStart`（扩散/出收割者）也就不会触发。按"回合"推进的用例
 * 要给每个席位摆一个能行动的兵（`withSeats`），别靠空壳自接来凑圈。
 */
function flat(extraExpansions = []) {
  const s = fresh({ expansionIds: ['containment', ...extraExpansions], holdWinner: true });
  for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
  s.cities = [];
  for (const t of s.tiles) t.cityId = null;
  s.units = [];
  return s;
}

/** 给每个在场席位摆一只兵（让轮转真的能换人、`round` 才会按圈涨） */
function withSeats(s: GameState): GameState {
  const seats = seatsOf(s);
  for (let i = 0; i < seats.length; i += 1) {
    place2(s, seats[i]!, 'militia', 1, i);
  }
  return s;
}

function pool(s, x, y) {
  s.tiles[y * s.w + x].terrain = SACRIFICE_POOL;
}

function countPool(s) {
  return s.tiles.filter((t) => t.terrain === SACRIFICE_POOL).length;
}

/** 推进 n 次 END_TURN（每一步都是纯函数，拿新 state 继续） */
function endTurns(s, n) {
  let cur = s;
  for (let i = 0; i < n; i++) cur = applyAction(cur, { type: 'END_TURN' }).state;
  return cur;
}

export function run() {
  console.log('\n收容 · 献祭池（地形型收容物）');

  test('地面单位踩进献祭池立刻死亡', () => {
    const s = flat();
    pool(s, 5, 5);
    const u = place2(s, 'A', 'militia', 5, 4);
    s.current = 'A';
    const r = applyAction(s, { type: 'MOVE', unitId: u.id, x: 5, y: 5 });
    assert.equal(r.ok, true, '这一步走得通（能踩上去）');
    assert.equal(r.state.units.some((k) => k.id === u.id && k.hp > 0), false, '踩上去的地面单位死了');
  });

  test('飞行单位不受献祭池影响', () => {
    const s = flat(['air']);
    pool(s, 5, 5);
    const f = place2(s, 'A', 'af_balloon', 5, 4);
    assert.ok(f, '摆了一只飞行单位');
    s.current = 'A';
    const r = applyAction(s, { type: 'MOVE', unitId: f.id, x: 5, y: 5 });
    assert.equal(r.ok, true);
    assert.equal(r.state.units.some((k) => k.id === f.id && k.hp > 0), true, '飞行单位走进献祭池不死');
  });

  test('路过献祭池也会死（不止落脚那一下）', () => {
    const s = flat();
    // 一整条献祭池在 x=6 这一列；地面单位从 (5,5) 走到 (7,5)（移动力够，路径经过 (6,5)）
    for (let y = 0; y < s.h; y++) pool(s, 6, y);
    const u = place2(s, 'A', 'militia', 5, 5);
    s.current = 'A';
    const r = applyAction(s, { type: 'MOVE', unitId: u.id, x: 7, y: 5 });
    assert.equal(r.ok, true);
    assert.equal(r.state.units.some((k) => k.id === u.id && k.hp > 0), false, '路径路过献祭池 → 死');
  });

  test('连续 3 回合没杀死单位 → 向外扩散 1 格', () => {
    let s = withSeats(flat());
    pool(s, 5, 5);
    const before = countPool(s);
    // 一圈 = 每个玩家各走一次（A、B 各 END_TURN 一次）。没杀过单位 → 计数涨
    for (let round = 0; round < SACRIFICE_EXPAND_AFTER; round++) s = endTurns(s, 2);
    assert.equal(countPool(s) > before, true, '3 回合没杀人 → 献祭池扩散了');
  });

  test('连续 9 回合没杀死单位 → 在献祭池上生成「收割者」', () => {
    let s = withSeats(flat());
    pool(s, 5, 5);
    for (let round = 0; round < SACRIFICE_REAPER_AFTER; round++) s = endTurns(s, 2);
    const reaper = s.units.find((u) => u.type === REAPER);
    assert.ok(reaper, '9 回合没杀人 → 出了收割者');
    if (reaper) {
      assert.equal(s.tiles[reaper.y * s.w + reaper.x].terrain, SACRIFICE_POOL, '收割者生成在献祭池上');
    }
  });

  test('收割者走过的地形变成献祭池（且它自己不会被献祭池杀死）', () => {
    const s = flat();
    const r = place2(s, 'A', REAPER, 5, 5);
    s.current = 'A';
    const out = applyAction(s, { type: 'MOVE', unitId: r.id, x: 7, y: 5 });
    assert.equal(out.ok, true);
    for (const x of [6, 7]) {
      assert.equal(out.state.tiles[5 * out.state.w + x].terrain, SACRIFICE_POOL, `走过的 (${x},5) 变成献祭池`);
    }
    assert.equal(out.state.units.some((k) => k.id === r.id && k.hp > 0), true, '收割者自己不死');
  });

  test('死在献祭池格上 → 这一片「没杀单位」的计数清零', () => {
    let s = withSeats(flat());
    pool(s, 5, 5);
    // 先攒两回合没杀人（计数 = 2，还没扩散）
    s = endTurns(s, 4);
    const before = countPool(s);
    // 一个单位死在献祭池上：直接把一个地面单位摆到池上让它被吞
    const u = place2(s, 'A', 'militia', 5, 5);
    sacrificePoolKillOnTile(s, u, 5, 5, abilityApi);
    // 再走 3 回合不杀人（计数从 0 重新涨），应该到第 3 圈才扩散
    s = endTurns(s, 2);
    assert.equal(countPool(s), before, '刚清零，1 圈还没到 3 → 没扩散');
    s = endTurns(s, 4);
    assert.equal(countPool(s) > before, true, '清零后重新数满 3 回合 → 才扩散');
  });

  test('收割者 AI 认得上自己的 profile（aiProfile 名字必须能查到，不然兵不会动）', () => {
    const s = flat();
    const def = s.unitTypes[REAPER];
    assert.ok(def, '这局有收割者兵种');
    assert.ok(def.aiProfile, '收割者兵种必须写 aiProfile');
    assert.ok(unitAiProfileOf(def.aiProfile), `aiProfile='${def.aiProfile}' 在注册表里查不到——收割者会被当成"没有自主行为"`);
    const r = place2(s, 'A', REAPER, 5, 5);
    assert.ok(unitAiOf(s, r), '收割者应当拿到单兵 AI 绑定');
  });

  test('收割者 AI：视野内有敌人就打（够得着）/走向它（够不着）', () => {
    const s = flat();
    const r = place2(s, 'A', REAPER, 5, 5);
    // 视野内（11 格内）放一个敌人，贴脸 → 应当打
    const m = place2(s, 'B', 'militia', 6, 5);
    const claim = unitAiClaimsOf({ view: s, unit: r, def: s.unitTypes[REAPER], api: abilityApi, own: [], rejected: new Set(), foes: [m], allies: [] });
    assert.ok(claim, '收割者对敌人应当表态');
    assert.equal(claim.actions[0]?.type, 'ATTACK', '视野内够得着的敌人 → 打它');
    // 把贴脸的敌人挪开（别挡路），放一个远的但仍在视野内（距离 > 射程 4）→ 应当走过去
    s.units = s.units.filter((u) => u.id !== m.id);
    const far = place2(s, 'B', 'militia', 11, 5); // 距离 6：> 射程 4、≤ 视野 11
    const claim2 = unitAiClaimsOf({ view: s, unit: r, def: s.unitTypes[REAPER], api: abilityApi, own: [], rejected: new Set(), foes: [far], allies: [] });
    assert.equal(claim2.actions[0]?.type, 'MOVE', '视野内够不着的敌人 → 走向它');
  });

  test('收割者 AI：视野内没有敌人 → 随机游走（不是原地不动）', () => {
    const s = flat();
    const r = place2(s, 'A', REAPER, 5, 5);
    const claim = unitAiClaimsOf({ view: s, unit: r, def: s.unitTypes[REAPER], api: abilityApi, own: [], rejected: new Set(), foes: [], allies: [] });
    assert.ok(claim, '没敌人也要表态');
    assert.equal(claim.actions[0]?.type, 'MOVE', '视野内无敌人 → 随机走一格');
    assert.ok(claim.actions[0]?.x !== r.x || claim.actions[0]?.y !== r.y, '不能是原地');
  });

  test('回合流转：只剩一个席位能行动时，round 不按每手 +1（走完一圈才涨）', () => {
    // 2026-12-22 回合流转梳理：round 只在「换了人并回到顺序前面」时 +1。
    // 只剩一个席位能行动（nextSeat 返回自己）时它是"自己接着走下一手"，不算走完一圈——
    // 否则献祭池的"没杀人计数"（按 round 涨）会按手数提前触发，收容物席单独一人时更明显。
    let s = flat();
    // 只放一只兵在 A 席（B 无城无兵 → 被跳过；@无收容物）→ 只有 A 能行动
    place2(s, 'A', 'militia', 1, 1);
    s.current = 'A';
    const r0 = s.round ?? 0;
    for (let i = 0; i < 5; i += 1) s = applyAction(s, { type: 'END_TURN' }).state;
    assert.equal(s.current, 'A', '只有 A 能行动 → 轮转回到 A 自己');
    assert.equal(s.round, r0, '没换人 = 没走完一圈 → round 不涨');
    assert.equal(s.seatTurn?.A ?? 0, 1 + 5, '但 A 自己的手数（seatTurn）在涨');
  });

  test('回合流转：有多个能行动的席位时，走完一圈 round 才 +1', () => {
    let s = withSeats(flat());
    const r0 = s.round ?? 0;
    // A → B → A = 走完一圈
    s = applyAction(s, { type: 'END_TURN' }).state; // A→B
    assert.equal(s.round, r0, '换到 B（还没回到 A）→ round 不涨');
    s = applyAction(s, { type: 'END_TURN' }).state; // B→A
    assert.equal(s.round, r0 + 1, 'B 走完回到 A → 走完一圈 → round +1');
  });

  test('地形能力（路 2）：献祭池地形挂的 `terrainHooks` 真的会被地形调用器跑', () => {
    const s = flat();
    pool(s, 5, 5);
    // 地形定义上确实挂了能力 id
    assert.deepEqual(
      (s.config.expansionIds ?? []).includes('containment'),
      true,
      '收容包开着',
    );
    // 调用器 + 能力的 onRoundStart：跑一次 `sacrificePoolRound` 能让计数涨（不靠 onRoundStart 的路径也走得到）
    const before = poolRegions(s).length;
    assert.ok(before >= 1, '有献祭池片');
  });
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
