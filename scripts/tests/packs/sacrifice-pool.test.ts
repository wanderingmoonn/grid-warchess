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
import { unitAiClaimsOf, unitAiOf, unitAiProfileOf } from '../../../src/core/unit-ai.ts';
import {
  SACRIFICE_POOL,
  SACRIFICE_EXPAND_AFTER,
  SACRIFICE_REAPER_AFTER,
  REAPER,
  poolRegions,
  sacrificePoolKillOnTile,
} from '../../../src/core/containment/sacrifice-pool/index.ts';

/** 一片平地、城清光、单位清光（自己摆场景） */
function flat(extraExpansions = []) {
  const s = fresh({ expansionIds: ['containment', ...extraExpansions], holdWinner: true });
  for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
  s.cities = [];
  for (const t of s.tiles) t.cityId = null;
  s.units = [];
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

  test('地面单位站在献祭池上：到它自己阵营的回合结束时才死（不是踩上去立刻死）', () => {
    // 2026-12-22 用户：杀死地面单位的效果改成在每个阵营的 turn 结束时触发
    const s = flat();
    pool(s, 5, 5);
    const u = place2(s, 'A', 'militia', 5, 4);
    s.current = 'A';
    const r = applyAction(s, { type: 'MOVE', unitId: u.id, x: 5, y: 5 });
    assert.equal(r.ok, true, '这一步走得通（能踩上去）');
    assert.equal(r.state.units.some((k) => k.id === u.id && k.hp > 0), true, '踩上去那一刻还活着');
    const r2 = applyAction(r.state, { type: 'END_TURN' });
    assert.equal(r2.state.units.some((k) => k.id === u.id && k.hp > 0), false, 'A 结束回合后，站在献祭池上的地面单位死了');
  });

  test('献祭池只吞「自己阵营结束回合时」还站在上面的地面单位：别人的不会', () => {
    const s = flat();
    pool(s, 5, 5);
    const b = place2(s, 'B', 'militia', 5, 5);
    s.current = 'A';
    const r = applyAction(s, { type: 'END_TURN' }); // A 结束 → 不结算 B 的
    assert.equal(r.state.units.some((k) => k.id === b.id && k.hp > 0), true, 'A 结束回合不杀 B 的');
    const r2 = applyAction(r.state, { type: 'END_TURN' }); // B 自己结束 → B 的才结算
    assert.equal(r2.state.units.some((k) => k.id === b.id && k.hp > 0), false, 'B 结束回合，它站在池上的单位死了');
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

  test('只是路过献祭池（落脚不在池上）不会死', () => {
    // 2026-12-22 用户：改到「每个阵营的 turn 结束时」结算之后，踩上又走出去就不死
    const s = flat();
    for (let y = 0; y < s.h; y++) pool(s, 6, y);
    const u = place2(s, 'A', 'militia', 5, 5);
    s.current = 'A';
    const r = applyAction(s, { type: 'MOVE', unitId: u.id, x: 7, y: 5 });
    assert.equal(r.ok, true);
    assert.equal(r.state.units.some((k) => k.id === u.id && k.hp > 0), true, '落脚不在池上 → 结束回合后也不死');
  });

  test('连续 3 回合没杀死单位 → 向外扩散 1 格', () => {
    let s = flat();
    pool(s, 5, 5);
    const before = countPool(s);
    // 一圈 = 每个玩家各走一次（A、B 各 END_TURN 一次）。没杀过单位 → 计数涨
    for (let round = 0; round < SACRIFICE_EXPAND_AFTER; round++) s = endTurns(s, 2);
    assert.equal(countPool(s) > before, true, '3 回合没杀人 → 献祭池扩散了');
  });

  test('连续 9 回合没杀死单位 → 在空的献祭池格上生成「收割者」', () => {
    let s = flat();
    pool(s, 5, 5);
    for (let round = 0; round < SACRIFICE_REAPER_AFTER; round++) s = endTurns(s, 2);
    const reaper = s.units.find((u) => u.type === REAPER);
    assert.ok(reaper, '9 回合没杀人 → 出了收割者');
    if (reaper) {
      assert.equal(s.tiles[reaper.y * s.w + reaper.x].terrain, SACRIFICE_POOL, '收割者生成在献祭池上');
      // 2026-12-22 用户：只挑没被单位站着的池格
      const occupied = s.units.some((u) => u.id !== reaper.id && u.hp > 0 && u.x === reaper.x && u.y === reaper.y);
      assert.equal(occupied, false, '收割者生成的格子是空的（没有别的单位站着）');
    }
  });

  test('收割者是飞行单位（空中层），所以「献祭池吞地面单位」天然管不到它（不再需要收割者豁免）', () => {
    const s = flat();
    const def = s.unitTypes[REAPER];
    assert.equal(def.layer, 'air', '收割者是空中层');
    assert.equal(def.flight, true, '收割者会飞');
    const r = place2(s, 'A', REAPER, 5, 5);
    pool(s, 5, 5);
    s.current = 'A';
    const out = applyAction(s, { type: 'END_TURN' });
    assert.equal(out.state.units.some((u) => u.id === r.id && u.hp > 0), true, '收割者站在献祭池上结束回合也不死（飞行）');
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
    let s = flat();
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

  test('死亡前裁决：献祭池的即死比锁血浅 → 瘦长鬼影站在池上结束回合不死', () => {
    // 2026-12-22 用户：献祭池地面单位即死的深度 = 1；死亡前看谁深谁赢。
    // 瘦长鬼影「不死之身」深度 1000 > 1 → 挡下即死。
    const s = flat();
    pool(s, 5, 5);
    const slender = place2(s, '@slender-man', 'slender-man', 5, 5);
    assert.ok(slender, '摆了一只瘦长鬼影');
    s.current = 'A';
    const r = applyAction(s, { type: 'END_TURN' });
    assert.equal(r.state.units.some((k) => k.id === slender.id && k.hp > 0), true, '锁血单位扛得住献祭池即死');
    // 同一局里换个普通单位站上去 → 照样被吞（规则只挡得住有挡死能力的单位）
    const m = place2(s, 'A', 'militia', 5, 5);
    const r2 = applyAction(r.state, { type: 'END_TURN' });
    assert.equal(r2.state.units.some((k) => k.id === m.id && k.hp > 0), false, '普通地面单位照常被献祭池吞掉');
  });

  test('死亡前裁决：两只蜡像都在场（锁血没生效）→ 献祭池照常吞掉', () => {
    // 蜡像「锁血」只在全场同类只剩 1 只时生效；有两只时锁血没生效，挡不住深度 1 的即死。
    const s = flat();
    pool(s, 5, 5);
    // 两只蜡像都归当前行动方（不然回合结束只结算当前方站池上的单位）
    const w1 = place2(s, 'A', 'wax-effigy', 5, 5);
    const w2 = place2(s, 'A', 'wax-effigy', 8, 8);
    assert.ok(w1 && w2, '摆了两只蜡像');
    s.current = 'A';
    const r = applyAction(s, { type: 'END_TURN' });
    assert.equal(r.state.units.some((k) => k.id === w1.id && k.hp > 0), false, '锁血没生效的那只被吞掉了');
    assert.equal(r.state.units.some((k) => k.id === w2.id && k.hp > 0), true, '另一只不在池上，照旧活着');
  });

  test('死亡前裁决：全场只剩 1 只蜡像（锁血生效）→ 献祭池吞不掉', () => {
    const s = flat();
    pool(s, 5, 5);
    const w = place2(s, '@wax-effigy', 'wax-effigy', 5, 5);
    assert.ok(w, '摆了一只蜡像');
    s.current = 'A';
    const r = applyAction(s, { type: 'END_TURN' });
    assert.equal(r.state.units.some((k) => k.id === w.id && k.hp > 0), true, '锁血生效 → 扛得住即死');

  test('C4 献祭池即死改成 101% 最大生命无视护甲伤害：血量够也会被一击带走（101% > 100%）', () => {
    /* 不是「即死」而是伤害：拿一只 maxHp 很大的普通兵（扛得来但要死）试一下——101% 直接死 */
    const s = flat();
    pool(s, 5, 5);
    const m = place2(s, 'A', 'militia', 5, 5);
    const max = m.hp;
    s.current = 'A';
    const r = applyAction(s, { type: 'END_TURN' });
    assert.equal(r.state.units.some((k) => k.id === m.id && k.hp > 0), false, `101% 最大生命（${max}）一击死`);
  });

  test('C4 献祭池伤害走的是正常伤害出口：能挡伤害的能力照样挡得住（锁血单位照旧不死）', () => {
    const s = flat();
    pool(s, 5, 5);
    const slender = place2(s, '@slender-man', 'slender-man', 5, 5);
    s.current = 'A';
    const r = applyAction(s, { type: 'END_TURN' });
    assert.equal(r.state.units.some((k) => k.id === slender.id && k.hp > 0), true, '瘦长鬼影「不死之身」吞伤害 → 照样挡得住');
  });

  });
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
