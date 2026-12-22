// @ts-nocheck
/**
 * 「收容」第六只收容物「瘦长鬼影」（slender-man）的用例。
 * 设计：`docs/DESIGN-CONTAINMENT-6TH-2026-12-19.md`。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/packs/slender.test.ts`
 */
import { test, assert, fresh, place2, stats } from '../support.ts';
import { refreshMemory, applyAction, abilityApi, addSeat, movePower, attacksPerTurn, searchMovement } from '../../../src/core/rules.ts';
import { playerView } from '../../../src/core/fog.ts';
import { unitAiClaimsOf } from '../../../src/core/unit-ai.ts';
import { CONTAINMENT } from '../../../src/core/containment-packs.ts';
import { boardIdOf } from '../../../src/core/board.ts';
import { ensurePocket, freePocketSpots, POCKET_BOARD } from '../../../src/core/containment/elder/pocket.ts';
import {
  SLENDER_AI,
  SLENDER,
  SLENDER_GAZE,
  SLENDER_STRIDE,
  SLENDER_IMMORTAL,
  SLENDER_IMMORTAL_DEPTH,
  targetsOf,
  pushTargets,
  firstAliveTarget,
  slenderWatchersOf,
  supercoverLine,
  lineBetween,
  firstBlockerOnLine,
  strideBonus,
  SLENDER_HOOKS,
  SLENDER_ESCALATE,
  SLENDER_IGNORE,
  rageMulFor,
  recordStrikeOnSlender,
  resetRage,
  isIgnored,
  rageOf,
  firstWantedTarget,
  pruneTargets,
  IGNORE_ZERO_HITS,
} from '../../../src/core/containment/slender/index.ts';

function flat() {
  const s = fresh({ expansionIds: ['containment'], holdWinner: true });
  for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
  s.cities = [];
  for (const t of s.tiles) t.cityId = null;
  s.units = [];
  refreshMemory(s);
  return s;
}

/** 把瘦长鬼影认领进 @slender 席（真实流程里 onUnitSpawned / adoptContainmentSeat 会做） */
function toSlenderSeat(s, u) {
  if (!s.players['@slender']) {
    addSeat(s, { id: '@slender', controller: { kind: 'ai' }, priority: -1, team: '@slender', name: '瘦长鬼影' });
  }
  u.owner = '@slender';
  u.custom = { ...(u.custom ?? {}), 'containment:seat': '@slender' };
}

function askSlender(s, sl) {
  s.current = sl.owner;
  // 真流程里每回合开始 onTurnStart 会把真局记下来（雾图投影里看不到远处的目标）
  CONTAINMENT.hooks.onTurnStart({ state: s, player: sl.owner, api: abilityApi });
  const pv = playerView(s, sl.owner);
  const view = pv.state;
  // 真局里接管层 `liveView` 会把这个兵替换成真局对象（`view` 里那份是克隆，custom 写进克隆就丢）。
  // 这里照它的做法：`view` 里的单位换成真局那只，其余（foes/allies）用 view 的。
  const unit = view.units.find((u) => u.id === sl.id) ? sl : sl;
  return unitAiClaimsOf({
    view,
    unit,
    def: view.unitTypes[unit.type],
    api: abilityApi,
    own: [],
    rejected: new Set(),
    foes: view.units.filter((u) => u.owner !== unit.owner),
    allies: view.units.filter((u) => u.owner === unit.owner && u.id !== unit.id),
    visible: new Set(pv.visible),
  });
}

export function run() {
  console.log('\n瘦长鬼影（slender-man）');

  test('S0 数值：血 200 / 甲 10 / 攻 60 × 4 段 / 射 1 / 移 4 / 视 1；不可造', () => {
    const s = flat();
    const d = s.unitTypes[SLENDER];
    assert.ok(d, 'slender-man 应该在 unitTypes');
    assert.equal(d.maxHp, 200);
    assert.equal(d.armor, 10);
    assert.equal(d.atk, 60);
    assert.equal(d.burst, 4);
    assert.equal(d.range, 1);
    assert.equal(d.move, 4);
    assert.equal(d.vision, 1);
    assert.equal(d.splash, 0);
    assert.equal(d.summonedOnly, true);
    const sl = place2(s, 'A', SLENDER, 5, 5);
    assert.equal(attacksPerTurn(s, sl), 4, '攻击次数 4');
  });

  test('S1 能力：四个能力都在（记恨 / 步影随形 / 不死之身 / 愈杀愈强），锁血深度 1000；「踱步」「无视」不是单独词条', () => {
    const s = flat();
    const d = s.unitTypes[SLENDER];
    for (const id of [SLENDER_GAZE, SLENDER_STRIDE, SLENDER_IMMORTAL, SLENDER_ESCALATE]) {
      assert.ok(d.abilities.includes(id), `能力 ${id} 应在兵种上`);
    }
    assert.equal(d.abilities.includes('slender-pace'), false, '踱步不该挂成兵种能力（不是词条）');
    assert.equal(CONTAINMENT.abilities.some((a) => a.id === 'slender-pace'), false, '词条表里不该有「踱步」');
    assert.equal(d.abilities.includes(SLENDER_IGNORE), false, '「无视」并进了「记恨」，不该单独占特性');
    assert.equal(CONTAINMENT.abilities.some((a) => a.id === SLENDER_IGNORE), false, '词条表里不该有单独的「无视」');
    const gaze = CONTAINMENT.abilities.find((a) => a.id === SLENDER_GAZE);
    assert.ok(gaze && gaze.summary.includes('无视'), '「无视」的效果写在「记恨」里');
    assert.equal(SLENDER_IMMORTAL_DEPTH, 1000, '锁血信息深度 1000');
    const ab = CONTAINMENT.abilities.find((a) => a.id === SLENDER_IMMORTAL);
    assert.equal(ab.infoDepth, 1000, '能力定义的 infoDepth 也是 1000');
  });

  test('S2 被看到：敌方单位的实际视野罩住它 → 记进名单（追加到末尾）', () => {
    const s = flat();
    const sl = place2(s, 'A', SLENDER, 5, 5);
    toSlenderSeat(s, sl);
    const m1 = place2(s, 'B', 'archer', 8, 5); // 弓手视野 3，距离 3 → 看得见
    refreshMemory(s);
    const watchers = slenderWatchersOf(s, sl);
    assert.equal(watchers.length, 1, '弓手的视野罩住它');
    CONTAINMENT.hooks.onTurnStart({ state: s, player: sl.owner, api: abilityApi });
    assert.deepEqual(targetsOf(sl), [m1.id], '名单记下了第一个看到它的单位');
  });

  test('S3 没被看到：视野外不记名（瘦长鬼影视野 1 看不到远处的人）', () => {
    const s = flat();
    const sl = place2(s, 'A', SLENDER, 5, 5);
    toSlenderSeat(s, sl);
    place2(s, 'B', 'militia', 12, 5); // 距离 7，民兵视野 3 → 看不见
    refreshMemory(s);
    assert.equal(slenderWatchersOf(s, sl).length, 0, '没人看到它');
    CONTAINMENT.hooks.onTurnStart({ state: s, player: sl.owner, api: abilityApi });
    assert.deepEqual(targetsOf(sl), [], '名单是空的');
  });

  test('S4 多个目标：按被看到的顺序追杀（先看到的先死）', () => {
    const s = flat();
    const sl = place2(s, 'A', SLENDER, 5, 5);
    toSlenderSeat(s, sl);
    const m1 = place2(s, 'B', 'militia', 7, 5);
    const m2 = place2(s, 'B', 'archer', 5, 8);
    refreshMemory(s);
    CONTAINMENT.hooks.onTurnStart({ state: s, player: sl.owner, api: abilityApi });
    const list = targetsOf(sl);
    assert.equal(list.length, 2, '两个目标都记得');
    assert.equal(list[0], m1.id, '先被看到（按单位顺序）的排在前面');
    assert.equal(list[1], m2.id, '后面的追加到末尾');
    // 新看到的追加到末尾
    const m3 = place2(s, 'B', 'scout', 3, 5);
    refreshMemory(s);
    pushTargets(sl, slenderWatchersOf(s, sl).map((o) => o.id));
    assert.equal(targetsOf(sl)[targetsOf(sl).length - 1], m3.id, '新看到的追加末尾');
  });

  test('S5 追人：走到目标旁边就攻击（杀）', () => {
    const s = flat();
    const sl = place2(s, 'A', SLENDER, 5, 5);
    toSlenderSeat(s, sl);
    const m = place2(s, 'B', 'militia', 6, 5); // 贴脸
    refreshMemory(s);
    pushTargets(sl, [m.id]);
    // 2026-12-22：先移动再攻击——贴脸时先挑「离目标更近且能打到」的落点挪一步；
    // 目标贴脸在 (6,5)、瘦长在 (5,5)：东西向能打的落点 (6,4)/(6,6) 都离目标 1（不比原地更近），
    // 按「不往后退」规则不横挪 → 原地打（不会横跳）。真正能更近的斜角会在下面 S5b 验。
    const claim = askSlender(s, sl);
    assert.equal(claim.actions[0].type, 'ATTACK', '贴脸（没有更近的能打落点）→ 打');
    assert.equal(claim.actions[0].targetId, m.id);
  });

  test('S5b 先移动再攻击：目标在斜角（射程外 2 格）→ MOVE 贴近再 ATTACK', () => {
    const s = flat();
    const sl = place2(s, 'A', SLENDER, 5, 5);
    toSlenderSeat(s, sl);
    const m = place2(s, 'B', 'militia', 6, 6); // 斜角距离 2（射程 1 外）
    refreshMemory(s);
    pushTargets(sl, [m.id]);
    const claim = askSlender(s, sl);
    const mv = claim.actions.find((a) => a.type === 'MOVE');
    assert.ok(mv && mv.type === 'MOVE', '先移动贴到能打的位置');
    assert.ok(Math.abs(mv.x - m.x) + Math.abs(mv.y - m.y) <= 1, '走到能打到的落点');
    // 走完下一手重问出 ATTACK（有的分支同一手会带 ATTACK，有的只有 MOVE）
    const atk = claim.actions.find((a) => a.type === 'ATTACK');
    if (atk) assert.equal(atk.targetId, m.id, '同一手顺手打目标');
    else {
      sl.x = mv.x; sl.y = mv.y; sl.moved = false; sl.acted = false;
      refreshMemory(s);
      const c2 = askSlender(s, sl);
      const a2 = c2.actions.find((a) => a.type === 'ATTACK');
      assert.ok(a2, '走完再问就攻击');
      assert.equal(a2?.targetId, m.id);
    }
  });

  test('S6 追人：够不着就朝目标走', () => {
    const s = flat();
    const sl = place2(s, 'A', SLENDER, 5, 5);
    toSlenderSeat(s, sl);
    const m = place2(s, 'B', 'militia', 15, 5); // 10 格
    refreshMemory(s);
    pushTargets(sl, [m.id]);
    const claim = askSlender(s, sl);
    assert.equal(claim.actions[0].type, 'MOVE', '朝目标走');
    assert.ok(Math.abs(claim.actions[0].x - 15) + Math.abs(claim.actions[0].y - 5) < 10, '离目标更近了：' + JSON.stringify(claim.actions[0]));
  });

  test('S7 移动加成：每离目标 3 格 +1，不封顶（strideBonus + modifyMove）', () => {
    assert.equal(strideBonus(null), 0, '没目标不加成');
    assert.equal(strideBonus(2), 0);
    assert.equal(strideBonus(3), 1);
    assert.equal(strideBonus(5), 1);
    assert.equal(strideBonus(6), 2);
    assert.equal(strideBonus(30), 10, '30 格 → +10（不封顶）');
    const s = flat();
    const sl = place2(s, 'A', SLENDER, 0, 0);
    toSlenderSeat(s, sl);
    const m = place2(s, 'B', 'militia', 15, 0);
    refreshMemory(s);
    pushTargets(sl, [m.id]);
    const base = movePower(s, sl);
    assert.ok(base >= 4, `有目标时移动力应 ≥ 4（实际 ${base}）`);
    // 把目标挪远 3 格 → 移动力 +1（挪完要调一次 onTurnStart 让真局刷新）
    m.x = 12; m.y = 0;
    refreshMemory(s);
    CONTAINMENT.hooks.onTurnStart({ state: s, player: sl.owner, api: abilityApi });
    const closer = movePower(s, sl);
    m.x = 15; m.y = 0;
    refreshMemory(s);
    CONTAINMENT.hooks.onTurnStart({ state: s, player: sl.owner, api: abilityApi });
    const far = movePower(s, sl);
    assert.ok(far > closer, `离得远的移动力更大（${far} > ${closer}）`);
  });

  test('S8 穿地形：能通过所有陆地地形（山/河/丘陵），步耗 1', () => {
    const s = flat();
    const sl = place2(s, 'A', SLENDER, 5, 5);
    toSlenderSeat(s, sl);
    // 把右边改成一排山/深水
    for (let x = 6; x <= 8; x += 1) s.tiles[5 * s.w + x].terrain = x === 6 ? 'plateau' : x === 7 ? 'deep' : 'hill';
    refreshMemory(s);
    const m = place2(s, 'B', 'militia', 12, 5);
    pushTargets(sl, [m.id]);
    const claim = askSlender(s, sl);
    assert.equal(claim.actions[0].type, 'MOVE', '能穿过山/水/丘陵走过去');
  });

  test('S9 直线挡路：与目标连线上挡路的建筑会被先打掉', () => {
    const s = flat();
    const sl = place2(s, 'A', SLENDER, 4, 5);
    toSlenderSeat(s, sl);
    const m = place2(s, 'B', 'militia', 10, 5);
    const wall = place2(s, 'B', 'tower', 7, 5); // 连线上中间（塔=建筑）
    refreshMemory(s);
    pushTargets(sl, [m.id]);
    // 直线格子：4..10 的一行
    assert.deepEqual(lineBetween({ x: 4, y: 5 }, { x: 10, y: 5 }), [{ x: 5, y: 5 }, { x: 6, y: 5 }, { x: 7, y: 5 }, { x: 8, y: 5 }, { x: 9, y: 5 }], '直线格子');
    const blocker = firstBlockerOnLine(s, sl, { x: 10, y: 5 }, m.id);
    assert.ok(blocker, '有挡路的');
    assert.equal(blocker.kind, 'unit');
    assert.equal(blocker.unit.id, wall.id, '挡路的是那座塔');
    // 墙在 3 格外（射程 1 贴不到）→ 先朝它走过去
    const claim = askSlender(s, sl);
    assert.equal(claim.actions[0].type, 'MOVE', '先朝挡路的走过去');
    // 离得远时移动力大（4+距离加成），可能一步直接走到塔那格旁边 / 或被塔挡在相邻格
    assert.ok(Math.abs(claim.actions[0].x - 7) + Math.abs(claim.actions[0].y - 5) <= 2, '朝挡路的塔靠近：' + JSON.stringify(claim.actions[0]));
    // 贴到塔旁边 → 打它
    sl.x = 6; sl.y = 5; sl.moved = false; sl.acted = false;
    refreshMemory(s);
    // 2026-12-22：先移动再攻击——贴到塔旁边（6,5→塔在 7,5）时已没有更近的能打落点 → 直接打它
    const claim2 = askSlender(s, sl);
    assert.equal(claim2.actions[0].type, 'ATTACK', '贴到塔旁边 → 打它');
    assert.equal(claim2.actions[0].targetId, wall.id);
  });

  test('S10 连线没挡路：直接朝目标去', () => {
    const s = flat();
    const sl = place2(s, 'A', SLENDER, 4, 5);
    toSlenderSeat(s, sl);
    const m = place2(s, 'B', 'militia', 10, 5);
    refreshMemory(s);
    pushTargets(sl, [m.id]);
    assert.equal(firstBlockerOnLine(s, sl, m, m.id), null, '连线上没人挡路');
    const claim = askSlender(s, sl);
    assert.equal(claim.actions[0].type, 'MOVE', '直接走过去');
  });

  test('S11 锁血：永远一直锁——absorbDamage 把伤害全吞', () => {
    const s = flat();
    const sl = place2(s, 'A', SLENDER, 5, 5);
    toSlenderSeat(s, sl);
    const got = CONTAINMENT.hooks.absorbDamage({ state: s, victim: sl, amount: 80, source: undefined });
    assert.equal(got, 80, '伤害全吞（返回 80）');
    // 打一下试试：血量不变
    const m = place2(s, 'B', 'militia', 6, 5);
    refreshMemory(s);
    const hp0 = sl.hp;
    abilityApi.hurtPhysical(s, sl, 100, { source: m });
    assert.equal(sl.hp, hp0, '挨打血量不变');
  });

  test('S12 锁血免一切掉血：损耗（毒/烧）也把血补回去', () => {
    const s = flat();
    const sl = place2(s, 'A', SLENDER, 5, 5);
    toSlenderSeat(s, sl);
    SLENDER_HOOKS.onTurnStart({ state: s, player: sl.owner, api: abilityApi }); // 记下锁定血量
    const hp0 = sl.hp;
    // 模拟中毒（attrition 不走 absorbDamage）
    abilityApi.hurt(s, sl, 30, { attrition: true });
    assert.equal(sl.hp, hp0, '损耗也被免掉（补回锁定血量）');
  });

  test('S13 踱步：没目标时在相邻 2 格来回挪', () => {
    const s = flat();
    const sl = place2(s, 'A', SLENDER, 8, 8);
    toSlenderSeat(s, sl);
    refreshMemory(s);
    const c1 = askSlender(s, sl);
    assert.equal(c1.actions[0].type, 'MOVE', '第一次走一格');
    const a = { x: 8, y: 8 };
    const b = { x: c1.actions[0].x, y: c1.actions[0].y };
    assert.equal(Math.abs(a.x - b.x) + Math.abs(a.y - b.y), 1, '走到相邻格');
    // 走完后“站在”b：把单位挪过去，再问一次 → 应走回 a
    sl.x = b.x; sl.y = b.y; sl.moved = false; sl.acted = false;
    refreshMemory(s);
    const c2 = askSlender(s, sl);
    assert.equal(c2.actions[0].type, 'MOVE', '第二次走回来');
    assert.equal(c2.actions[0].x, a.x);
    assert.equal(c2.actions[0].y, a.y, '回到原来那格（来回踱步）');
  });

  test('S14 单位打不死：连着打 20 下血量仍是 200', () => {
    const s = flat();
    const sl = place2(s, 'A', SLENDER, 5, 5);
    toSlenderSeat(s, sl);
    for (let i = 0; i < 20; i += 1) abilityApi.hurtPhysical(s, sl, 999, {});
    assert.equal(sl.hp, 200, '血量一直是 200');
    assert.ok(s.units.some((u) => u.id === sl.id), '还活着');
  });

  run2();
  run3();
  run4();
  run5();
}

// ── 2026-12-20 追加：城市挡路者 / 愈杀愈强 / 无视名单 ──

export function run2() {
  console.log('\n瘦长鬼影 · 追加（2026-12-20）');

  test('S15 城市当挡路者：线连上有城 → 先去砸城（canSiegeAt 能砸就 SIEGE）', () => {
    const s = flat();
    s.cities = [];
    const sl = place2(s, 'A', SLENDER, 3, 5);
    toSlenderSeat(s, sl);
    const m = place2(s, 'B', 'militia', 12, 5);
    // 城 2×2 摆在 (7,5) 当挡路者
    s.cities.push({ id: 'c1', owner: 'B', x: 7, y: 5, size: 2, hp: 60, maxHp: 60, era: 1, ruined: false, kills: 0, moved: false, acted: false } as never);
    for (let dy = 0; dy < 2; dy += 1) for (let dx = 0; dx < 2; dx += 1) s.tiles[(5 + dy) * s.w + (7 + dx)].terrain = 'city';
    refreshMemory(s);
    pushTargets(sl, [m.id]);
    const blocker = firstBlockerOnLine(s, sl, m, m.id);
    assert.ok(blocker, '连线上有挡路的');
    assert.equal(blocker.kind, 'city', '挡路的是城市');
    const claim = askSlender(s, sl);
    assert.equal(claim.actions[0].type, 'MOVE', '够不着城 → 先朝能砸城的位置走（或走到城边）');
  });

  test('S16 城市当挡路者：贴到城边 → 砸城（SIEGE）', () => {
    const s = flat();
    const sl = place2(s, 'A', SLENDER, 6, 5);
    toSlenderSeat(s, sl);
    const m = place2(s, 'B', 'militia', 12, 5);
    s.cities.push({ id: 'c1', owner: 'B', x: 7, y: 5, size: 2, hp: 60, maxHp: 60, era: 1, ruined: false } as never);
    for (let dy = 0; dy < 2; dy += 1) for (let dx = 0; dx < 2; dx += 1) s.tiles[(5 + dy) * s.w + (7 + dx)].terrain = 'city';
    refreshMemory(s);
    pushTargets(sl, [m.id]);
    // 2026-12-22：先移动再攻击——贴到城边也先挪到「走一步能砸、且离城更近」的落点再砸
    const claim = askSlender(s, sl);
    const siege = claim.actions.find((a) => a.type === 'SIEGE');
    assert.ok(siege, '要砸城');
    assert.equal(siege?.cityId, 'c1');
    if (claim.actions.length > 1) assert.equal(claim.actions[0].type, 'MOVE', '先挪一步再砸');
  });

  test('S17 愈杀愈强：对同一目标，下一次基础攻击力翻倍；换目标回到基础', () => {
    const s = flat();
    const sl = place2(s, 'A', SLENDER, 5, 5);
    toSlenderSeat(s, sl);
    const m = place2(s, 'B', 'militia', 6, 5);
    refreshMemory(s);
    pushTargets(sl, [m.id]);
    // 初始倍率 1
    assert.equal(rageMulFor(sl, m.id), 1, '一开始不翻倍');
    recordStrikeOnSlender(sl, m.id, 10);
    assert.equal(rageMulFor(sl, m.id), 2, '打了一次 → 下一次 ×2');
    recordStrikeOnSlender(sl, m.id, 10);
    assert.equal(rageMulFor(sl, m.id), 4, '又打一次 → ×4');
    recordStrikeOnSlender(sl, m.id, 10);
    assert.equal(rageMulFor(sl, m.id), 8, '第三次 → ×8（不封顶）');
    // 换目标 → 回到基础
    const m2 = place2(s, 'B', 'archer', 5, 6);
    refreshMemory(s);
    pushTargets(sl, [m.id, m2.id]);
    resetRage(sl);
    assert.equal(rageMulFor(sl, m.id), 1, '换目标后回到基础');
  });

  test('S18 愈杀愈强落到实战伤害：modifyDamage 对当前目标按 2^n 翻倍', () => {
    const s = flat();
    const sl = place2(s, 'A', SLENDER, 5, 5);
    toSlenderSeat(s, sl);
    const m = place2(s, 'B', 'militia', 6, 5);
    refreshMemory(s);
    pushTargets(sl, [m.id]);
    CONTAINMENT.hooks.onTurnStart({ state: s, player: sl.owner, api: abilityApi });
    const baseDmg = CONTAINMENT.hooks.modifyDamage({ state: s, attacker: sl, defender: m, damage: 100 });
    assert.equal(baseDmg, 100, '没打之前不翻倍');
    recordStrikeOnSlender(sl, m.id, 5);
    const d2 = CONTAINMENT.hooks.modifyDamage({ state: s, attacker: sl, defender: m, damage: 100 });
    assert.equal(d2, 200, '打了一次 → 这一下 ×2');
    recordStrikeOnSlender(sl, m.id, 5);
    const d3 = CONTAINMENT.hooks.modifyDamage({ state: s, attacker: sl, defender: m, damage: 100 });
    assert.equal(d3, 400, '再打一次 → ×4');
  });

  test('S19 无视名单：打了很多次还是不掉血 → 列入无视，活着也不再追杀（追下一个）', () => {
    const s = flat();
    const sl = place2(s, 'A', SLENDER, 5, 5);
    toSlenderSeat(s, sl);
    const tank = place2(s, 'B', 'militia', 6, 5);
    const next = place2(s, 'B', 'archer', 5, 7);
    refreshMemory(s);
    pushTargets(sl, [tank.id, next.id]);
    // 打 tank 连续 0 伤害（比如对面对了锁血）
    for (let i = 0; i < IGNORE_ZERO_HITS; i += 1) recordStrikeOnSlender(sl, tank.id, 0);
    assert.equal(isIgnored(sl, tank.id), true, 'tank 进无视名单');
    assert.equal(firstWantedTarget(s, sl)?.id, next.id, '跳过 tank，改追下一个目标');
    // AI 也跳过：tank 在贴脸位、next 在下方 2 格 → 走向 next（不再去打 tank）
    const m = place2(s, 'B', 'militia', 6, 5);
    refreshMemory(s);
    pushTargets(sl, [m.id, next.id]);
    for (let i = 0; i < IGNORE_ZERO_HITS; i += 1) recordStrikeOnSlender(sl, m.id, 0);
    const claim = askSlender(s, sl);
    assert.equal(claim.actions[0].type, 'MOVE', '不理 tank，朝下一个目标走');
  });

  test('S20 无视名单：打掉血就清零连续 0 伤害计数（不会误列）', () => {
    const s = flat();
    const sl = place2(s, 'A', SLENDER, 5, 5);
    toSlenderSeat(s, sl);
    const m = place2(s, 'B', 'militia', 6, 5);
    refreshMemory(s);
    pushTargets(sl, [m.id]);
    for (let i = 0; i < IGNORE_ZERO_HITS - 1; i += 1) recordStrikeOnSlender(sl, m.id, 0);
    recordStrikeOnSlender(sl, m.id, 5); // 掉血了 → 清零
    assert.equal(isIgnored(sl, m.id), false, '中间掉过血就不算“打很久不掉血”');
    assert.equal(rageOf(sl).zeroHits, 0, '0 伤害计数清零');
  });
}

// ── 2026-12-20 追加：站在城市废墟上卡死 ──
export function run3() {
  console.log('\n瘦长鬼影 · 废墟上卡死（2026-12-20）');

  test('S21 站在城市废墟上：动作必须是真的走得了的（不能被 doMove 以“目标格不可达”拒掉）', () => {
    const s = flat();
    const city = { id: 'c1', owner: null, formerOwner: 'B', x: 8, y: 8, size: 2, hp: 0, maxHp: 60, era: 1, ruined: true } as never;
    s.cities.push(city);
    for (let dy = 0; dy < 2; dy += 1) for (let dx = 0; dx < 2; dx += 1) {
      const t = s.tiles[(8 + dy) * s.w + (8 + dx)];
      t.terrain = 'city';
      t.cityId = 'c1';
    }
    const sl = place2(s, 'A', SLENDER, 8, 8); // 站在废墟格上
    toSlenderSeat(s, sl);
    const foe = place2(s, 'B', 'militia', 9, 9); // 对角 2 格，民兵视野 2 → 看得到它
    refreshMemory(s);
    CONTAINMENT.hooks.onTurnStart({ state: s, player: sl.owner, api: abilityApi });
    assert.deepEqual(targetsOf(sl), [foe.id], '记仇名单里有那个敌人');
    const claim = askSlender(s, sl);
    assert.ok(claim.actions.length > 0, '应该给出动作');
    assert.equal(claim.actions[0].type, 'MOVE', '先朝目标走');
    const r = applyAction(s, { ...claim.actions[0], unitId: sl.id });
    assert.equal(r.ok, true, `动作必须是引擎接受得了的（实际：${r.ok ? '' : (r as { reason?: string }).reason}）`);
  });

  test('S22 站在城市废墟上、没目标：踱步的一步也必须走得了（不能卡在原地）', () => {
    const s = flat();
    s.cities.push({ id: 'c1', owner: null, formerOwner: 'B', x: 8, y: 8, size: 2, hp: 0, maxHp: 60, era: 1, ruined: true } as never);
    for (let dy = 0; dy < 2; dy += 1) for (let dx = 0; dx < 2; dx += 1) {
      const t = s.tiles[(8 + dy) * s.w + (8 + dx)];
      t.terrain = 'city';
      t.cityId = 'c1';
    }
    const sl = place2(s, 'A', SLENDER, 8, 8);
    toSlenderSeat(s, sl);
    refreshMemory(s);
    CONTAINMENT.hooks.onTurnStart({ state: s, player: sl.owner, api: abilityApi });
    assert.deepEqual(targetsOf(sl), [], '没人看到它');
    const claim = askSlender(s, sl);
    assert.equal(claim.actions[0].type, 'MOVE', '踱步');
    const r = applyAction(s, { ...claim.actions[0], unitId: sl.id });
    assert.equal(r.ok, true, `踱步那一步必须走得了（实际：${r.ok ? '' : (r as { reason?: string }).reason}）`);
  });
}

// ── 2026-12-20 追加：海洋（深水）也拦不住 ──
export function run4() {
  console.log('\n瘦长鬼影 · 海洋（2026-12-20）');

  test('S23 海洋（深水/外海）也拦不住：能穿过去、能站在海里，步耗 1', () => {
    const s = flat();
    // 5..9 列全是深水（外海），目标在海对岸
    for (let y = 0; y < 16; y += 1) for (let x = 5; x <= 9; x += 1) s.tiles[y * s.w + x].terrain = 'deep';
    const sl = place2(s, 'A', SLENDER, 4, 8);
    toSlenderSeat(s, sl);
    refreshMemory(s);
    // 站海边：海里的格子可达（能走进去）
    const reach = searchMovement(s, sl);
    assert.ok(reach.has(8 * s.w + 5), '深水格 (5,8) 可达');
    assert.ok(reach.has(8 * s.w + 6), '深水格 (6,8) 可达（海里走得动）');
    // 直接走一步进海：引擎接受
    s.current = sl.owner;
    const r = applyAction(s, { type: 'MOVE', unitId: sl.id, x: 5, y: 8 } as never);
    assert.equal(r.ok, true, `能走进深水（实际：${r.ok ? '' : (r as { reason?: string }).reason}）`);
    const moved = (r as { state?: typeof s }).state;
    const sl2 = moved?.units.find((u) => u.id === sl.id);
    assert.equal(sl2?.x, 5, '站到深水格上');
    // 站在海里还能继续动（不被“淹死/搁浅”拦）
    if (moved && sl2) {
      const reach2 = searchMovement(moved, sl2);
      assert.ok(reach2.size > 0, '站在海里仍有可达格');
    }
  });

  test('S24 海洋也拦不住：整个 5 格宽的海可以一气走穿（步耗不是 99）', () => {
    const s = flat();
    for (let y = 0; y < 16; y += 1) for (let x = 5; x <= 9; x += 1) s.tiles[y * s.w + x].terrain = 'deep';
    const sl = place2(s, 'A', SLENDER, 4, 8);
    toSlenderSeat(s, sl);
    refreshMemory(s);
    const reach = searchMovement(s, sl);
    // 5 格海 + 对岸一格：移动力至少 4+距离加成，5 格内可达（deep 每格只算 1 步）
    assert.ok(reach.has(8 * s.w + 8), '能走到海对面（跨海步耗不是 99）');
  });
}

// ── 2026-12-20 追加：步影随形 · 跨图传送（目标在另一张图） ──
export function run5() {
  console.log('\n瘦长鬼影 · 跨图传送（2026-12-20）');

  test('S25 跨图：目标在别的图（口袋次元）→ 直接传送到目标所在格', () => {
    const s = flat();
    const sl = place2(s, 'A', SLENDER, 5, 5);
    toSlenderSeat(s, sl);
    ensurePocket(s);
    const spot = freePocketSpots(s)[0]!;
    const m = place2(s, 'B', 'militia', spot.x, spot.y);
    m.board = POCKET_BOARD;
    refreshMemory(s);
    pushTargets(sl, [m.id]);
    s.current = sl.owner;
    CONTAINMENT.hooks.onTurnStart({ state: s, player: sl.owner, api: abilityApi });
    assert.equal(boardIdOf(sl), POCKET_BOARD, '传送到目标所在地图（口袋次元）');
    assert.equal(Math.abs(sl.x - m.x) + Math.abs(sl.y - m.y) <= 1, true, '落在目标格上或紧挨着');
    assert.equal(firstWantedTarget(s, sl)?.id, m.id, '名单还记着目标（跨图不算丢）');
  });

  test('S26 跨图：目标格上有人（站不下）→ 传到最近的可站空格', () => {
    const s = flat();
    const sl = place2(s, 'A', SLENDER, 5, 5);
    toSlenderSeat(s, sl);
    ensurePocket(s);
    const spot = freePocketSpots(s)[0]!;
    const m = place2(s, 'B', 'militia', spot.x, spot.y);
    m.board = POCKET_BOARD;
    // 目标格上再站一个单位（占住目标格）
    s.units.push({ id: 'kblocker', type: 'archer', owner: 'B', board: POCKET_BOARD, x: spot.x, y: spot.y, hp: 22, kills: 0, moved: false, acted: false } as never);
    refreshMemory(s);
    pushTargets(sl, [m.id]);
    s.current = sl.owner;
    CONTAINMENT.hooks.onTurnStart({ state: s, player: sl.owner, api: abilityApi });
    assert.equal(boardIdOf(sl), POCKET_BOARD, '在目标的地图上');
    assert.equal(sl.x === m.x && sl.y === m.y, false, '目标格被占 → 不站在那里');
    assert.equal(Math.abs(sl.x - m.x) + Math.abs(sl.y - m.y), 1, '落在紧挨着的最近空格');
  });

  test('S27 跨图：反向（鬼影在口袋次元、目标在地球）→ 传送到地球目标附近', () => {
    const s = flat();
    ensurePocket(s);
    const pocketSpot = freePocketSpots(s)[0]!;
    const sl = place2(s, 'A', SLENDER, pocketSpot.x, pocketSpot.y);
    sl.board = POCKET_BOARD;
    toSlenderSeat(s, sl);
    const m = place2(s, 'B', 'militia', 9, 9);
    refreshMemory(s);
    pushTargets(sl, [m.id]);
    s.current = sl.owner;
    CONTAINMENT.hooks.onTurnStart({ state: s, player: sl.owner, api: abilityApi });
    assert.equal(boardIdOf(sl), 'earth', '传回地球');
    assert.ok(Math.abs(sl.x - m.x) + Math.abs(sl.y - m.y) <= 1, '落在目标旁边');
  });

  test('S28 跨图：传送后同一回合就能打（传送 + 后续追杀照常）', () => {
    const s = flat();
    const sl = place2(s, 'A', SLENDER, 5, 5);
    toSlenderSeat(s, sl);
    ensurePocket(s);
    const spot = freePocketSpots(s)[0]!;
    const m = place2(s, 'B', 'militia', spot.x, spot.y);
    m.board = POCKET_BOARD;
    refreshMemory(s);
    pushTargets(sl, [m.id]);
    s.current = sl.owner;
    CONTAINMENT.hooks.onTurnStart({ state: s, player: sl.owner, api: abilityApi });
    // 2026-12-22：先移动再攻击（传送后同回合：先挪一步再打，或在没更近落点时原地打）
    const claim = askSlender(s, sl);
    const atk = claim.actions.find((a) => a.type === 'ATTACK');
    assert.ok(atk, '要打目标');
    assert.equal(atk?.targetId, m.id);
    if (claim.actions.length > 1) assert.equal(claim.actions[0]?.type, 'MOVE', '传送后先挪一步再打');
  });

  test('S29 跨图目标不会被划掉：同图 / 跨图的存活目标都保留在名单里', () => {
    const s = flat();
    const sl = place2(s, 'A', SLENDER, 5, 5);
    toSlenderSeat(s, sl);
    ensurePocket(s);
    const spot = freePocketSpots(s)[0]!;
    const m = place2(s, 'B', 'militia', spot.x, spot.y);
    m.board = POCKET_BOARD;
    refreshMemory(s);
    pushTargets(sl, [m.id]);
    pruneTargets(s, sl);
    assert.deepEqual(targetsOf(sl), [m.id], '目标只是换了张图，不算“没了”');
  });
}
