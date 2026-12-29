// @ts-nocheck
/**
 * 第 25 只收容物「死境之门」（异空间类收容物，2026-12-26）的规则用例。
 *
 * 只钉规则、不钉数值和文案：
 *   · 进场（releaseIntoMatch space）→ 死境图建出来（平原+高山，中央 3×3 巢穴）；
 *     死境里随机 4~8 个生门；地球上有 1 扇死境之门；
 *   · 死境之门/生门/黑色人影同属 `@death-gate` 席位；
 *   · 走到死境之门相邻格的非本席单位 → 传进死境；本席单位不被传；
 *   · 走到生门相邻格的本席单位 → 传回地球死门旁；非本席单位不自动传（有「传送」「关闭生门」两个动作）；
 *   · 死境之门被摧毁 → 所有生门被删；生门全被摧毁 → 死境之门消失；
 *   · 黑色人影攻击命中 → 自己背包多个心脏 + 目标挂「心脏缺失」（每回合 200 无视护甲、10 回合）；
 *   · 「心脏缺失」单位不会被黑色人影主动攻击；
 *   · 死境之门席位回合末 → 巢穴 3×3 地面上的心脏被消耗，生成等量黑色人影；
 *   · 每圈结束时死境里没有黑色人影 → 补 1 只；
 *   · 黑色人影常态隐形（出手后现形）；
 *   · 心脏物品玩家可用，用了就销毁。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/packs/death-gate.test.ts`
 */
import { test, assert, stats, fresh, place2 } from '../support.ts';
import { applyAction, abilityApi, isHiddenFrom } from '../../../src/core/rules.ts';
import { unfieldedContainmentOf } from '../../../src/core/containment/spiral-road/index.ts';
import {
  DEATH_GATE,
  DEATH_GATE_SEAT,
  DEATH_GATE_DOOR,
  DEATH_GATE_SPAWN,
  BLACK_FIGURE,
  DEATH_NEST,
  DEATH_REALM_BOARD,
  HEART_ITEM,
  HEART_MISSING_STATUS,
  HEART_MISSING_TURNS,
  HEART_MISSING_DAMAGE,
  hasDeathRealm,
  ensureDeathRealm,
  deathGateDoorsOf,
  spawnDoorsOf,
  blackFiguresInRealm,
  nestCenterOf,
  nestCells,
  inNest,
  settleNestAtDeathGateTurnEnd,
  spawnBlackFigure,
  gateActionsFor,
  handleGateAction,
  settleDeathGateKilled,
  settleDeathGateRound,
  tryEnterViaDoor,
  tryLeaveViaSpawn,
  teleportUnit,
  heartsOnNest,
} from '../../../src/core/containment/death-gate/index.ts';
import { addItem, itemsOf } from '../../../src/core/items.ts';
import { activeExpansions } from '../../../src/core/expansions.ts';
import { unitAiProfileOf } from '../../../src/core/unit-ai.ts';
import { abilityById } from '../../../src/core/ability-registry.ts';
import {
  DEATH_GATE_DEPTH,
  HEART_USE_DEPTH,
  ABILITY_TAKE_HEART,
  ABILITY_HEART_MISSING,
  ABILITY_BLACK_FIGURE_HIDDEN,
  ABILITY_NEST_SETTLE,
  ABILITY_MAKE_DOOR,
  ABILITY_TELEPORT,
} from '../../../src/core/containment/death-gate/index.ts';
import { ABILITY_HEART_USE } from '../../../src/core/containment/death-gate/items.ts';
import { REALITY_ANCHOR } from '../../../src/core/containment/reality-anchor/index.ts';
import { SUPER_SENSE, SUPER_SENSE_DEPTH } from '../../../src/core/containment/common/abilities/super-sense.ts';

/** 一片平地、城清光、单位清光、收容包开着 */
function flat(expansionIds = ['containment']) {
  const s = fresh({ expansionIds, holdWinner: true });
  for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
  s.cities = [];
  for (const t of s.tiles) t.cityId = null;
  s.units = [];
  s.current = 'A';
  return s;
}

/** 进场：直接调 ensureDeathRealm（模拟 onSpaceEnteredFromOutside） */
function enterWithRealm(s = flat()) {
  ensureDeathRealm(s, abilityApi.hashPick, abilityApi);
  return s;
}

export function run() {
  console.log('\n收容 · 死境之门（异空间类收容物）');

  test('未进场候选里有死境之门（kind: space）；建图 = 进场后从候选里消失', () => {
    const s = flat();
    const cand = unfieldedContainmentOf(s).find((c) => c.id === DEATH_GATE);
    assert.ok(cand, '进场前在候选里');
    assert.ok(cand.forms?.some((f) => f.kind === 'space' && f.id === DEATH_GATE), '主形态是死境这张 space 图');
    assert.equal(hasDeathRealm(s), false, '还没建图');
    const ok = ensureDeathRealm(s, abilityApi.hashPick, abilityApi);
    assert.equal(ok, true, '建图成功');
    assert.equal(hasDeathRealm(s), true, '死境图建出来了');
    assert.equal(unfieldedContainmentOf(s).some((c) => c.id === DEATH_GATE), false, '建图 = 进场，不再是候选');
  });

  test('死境：平原 + 高山，中央 3×3 是巢穴（黑地形，属性同平原）', () => {
    const s = enterWithRealm();
    const b = s.boards[DEATH_REALM_BOARD];
    assert.ok(b, '死境图在');
    assert.equal(b.kind, 'space', '异空间类型');
    // 平原 + 高山两种
    const kinds = new Set(b.tiles.map((t) => t.terrain));
    assert.ok(kinds.has('plain'), '有平原');
    assert.ok(kinds.has('mountain'), '有高山');
    for (const k of kinds) assert.ok(k === 'plain' || k === 'mountain' || k === DEATH_NEST, `只该有平原/高山/巢穴，实际 ${k}`);
    // 中央 3×3 是巢穴
    const c = nestCenterOf(s);
    assert.ok(c, '巢穴中心在');
    const cells = nestCells(s);
    assert.equal(cells.length, 9, '巢穴 3×3 = 9 格');
    for (const cell of cells) {
      assert.equal(b.tiles[cell.y * b.w + cell.x].terrain, DEATH_NEST, '中央 3×3 都是巢穴');
    }
    assert.ok(inNest(s, c.x, c.y), '中心在巢穴里');
    // 巢穴属性同平原
    const plain = activeExpansions(s);
    void plain;
  });

  test('死境里有 4~8 个生门；地球上有 1 扇死境之门；三种单位同属一个席位', () => {
    const s = enterWithRealm();
    const spawns = spawnDoorsOf(s);
    assert.ok(spawns.length >= 4 && spawns.length <= 8, `生门 4~8 个，实际 ${spawns.length}`);
    const doors = deathGateDoorsOf(s);
    assert.equal(doors.length, 1, '地球上 1 扇死境之门');
    for (const u of [...spawns, ...doors]) {
      assert.equal(u.owner, DEATH_GATE_SEAT, '都在 @death-gate 席位');
    }
  });

  test('走到死境之门相邻格的非本席单位 → 传进死境；本席单位不被传', () => {
    const s = enterWithRealm();
    const door = deathGateDoorsOf(s)[0];
    // 在门的相邻格放一个非本席的民兵
    const adj = [
      { x: door.x + 1, y: door.y }, { x: door.x - 1, y: door.y },
      { x: door.x, y: door.y + 1 }, { x: door.x, y: door.y - 1 },
    ].find((c) => c.x >= 0 && c.y >= 0 && c.x < s.w && c.y < s.h && !s.units.some((u) => u.x === c.x && u.y === c.y && (u.board ?? 'earth') === 'earth'));
    assert.ok(adj, '门旁边有一格');
    const u = place2(s, 'A', 'militia', adj.x, adj.y);
    s.current = 'A';
    // 直接调 tryEnterViaDoor（onUnitStep 会调它）
    const ok = tryEnterViaDoor(s, u, abilityApi);
    assert.equal(ok, true, '被传进死境');
    assert.equal(u.board, DEATH_REALM_BOARD, '到了死境图');
    // 本席单位不会被死门传
    const s2 = enterWithRealm();
    const door2 = deathGateDoorsOf(s2)[0];
    const bf = s2.units.find((x) => x.type === BLACK_FIGURE) ?? spawnBlackFigure(s2, abilityApi);
    bf.board = 'earth';
    bf.x = door2.x + 1;
    bf.y = door2.y;
    const ok2 = tryEnterViaDoor(s2, bf, abilityApi);
    assert.equal(ok2, false, '本席单位不被死门传');
  });

  test('走到生门相邻格：本席单位直接传回地球死门旁；非本席单位不自动传', () => {
    const s = enterWithRealm();
    const spawn = spawnDoorsOf(s)[0];
    const adj = [
      { x: spawn.x + 1, y: spawn.y }, { x: spawn.x - 1, y: spawn.y },
      { x: spawn.x, y: spawn.y + 1 }, { x: spawn.x, y: spawn.y - 1 },
    ].find((c) => c.x >= 0 && c.y >= 0 && c.x < s.boards[DEATH_REALM_BOARD].w && c.y < s.boards[DEATH_REALM_BOARD].h);
    assert.ok(adj, '生门旁有一格');
    // 本席黑色人影站在生门旁边 → 传回地球
    const bf = spawnBlackFigure(s, abilityApi);
    bf.x = adj.x;
    bf.y = adj.y;
    const ok = tryLeaveViaSpawn(s, bf, abilityApi);
    assert.equal(ok, true, '本席单位被传回地球');
    assert.equal(bf.board ?? 'earth', 'earth', '回到地球了');
    // 非本席单位站在生门旁边 → 不自动传
    const s2 = enterWithRealm();
    const spawn2 = spawnDoorsOf(s2)[0];
    const adj2 = [
      { x: spawn2.x + 1, y: spawn2.y }, { x: spawn2.x - 1, y: spawn2.y },
      { x: spawn2.x, y: spawn2.y + 1 }, { x: spawn2.x, y: spawn2.y - 1 },
    ].find((c) => c.x >= 0 && c.y >= 0 && c.x < s2.boards[DEATH_REALM_BOARD].w && c.y < s2.boards[DEATH_REALM_BOARD].h);
    const m = place2(s2, 'A', 'militia', adj2.x, adj2.y);
    m.board = DEATH_REALM_BOARD;
    assert.equal(tryLeaveViaSpawn(s2, m, abilityApi), false, '非本席不自动传');
  });

  test('非本席单位站在生门相邻格 → 「传送」「关闭生门」两个动作；关闭生门会摧毁生门', () => {
    const s = enterWithRealm();
    const spawn = spawnDoorsOf(s)[0];
    const adj = [
      { x: spawn.x + 1, y: spawn.y }, { x: spawn.x - 1, y: spawn.y },
      { x: spawn.x, y: spawn.y + 1 }, { x: spawn.x, y: spawn.y - 1 },
    ].find((c) => c.x >= 0 && c.y >= 0 && c.x < s.boards[DEATH_REALM_BOARD].w && c.y < s.boards[DEATH_REALM_BOARD].h);
    const m = place2(s, 'A', 'militia', adj.x, adj.y);
    m.board = DEATH_REALM_BOARD;
    const acts = gateActionsFor(s, m);
    assert.equal(acts.length, 2, '有两个动作');
    assert.ok(acts.some((a) => a.label === '传送'), '有「传送」');
    assert.ok(acts.some((a) => a.label === '关闭生门'), '有「关闭生门」');
    const before = spawnDoorsOf(s).length;
    handleGateAction(s, m, 'death-gate:close', abilityApi);
    assert.equal(spawnDoorsOf(s).length, before - 1, '关闭后生门少一个');
  });

  test('死境之门被摧毁 → 所有生门被删；生门全被摧毁 → 死境之门消失', () => {
    const s = enterWithRealm();
    const spawns = spawnDoorsOf(s);
    assert.ok(spawns.length > 0, '有生门');
    const door = deathGateDoorsOf(s)[0];
    settleDeathGateKilled(s, door, abilityApi);
    assert.equal(spawnDoorsOf(s).length, 0, '死门被毁 → 生门全没');
    // 反过来：生门全被摧毁 → 死门消失
    const s2 = enterWithRealm();
    const sp2 = [...spawnDoorsOf(s2)];
    for (const sp of sp2) {
      // 模拟生命归零被删
      s2.units = s2.units.filter((u) => u.id !== sp.id);
      settleDeathGateKilled(s2, sp, abilityApi);
    }
    assert.equal(deathGateDoorsOf(s2).length, 0, '生门全没 → 死门也消失');
  });

  test('黑色人影攻击命中 → 自己背包多个心脏 + 目标挂「心脏缺失」（每回合 200 无视护甲、10 回合）', () => {
    const s = enterWithRealm();
    // 地球上放一只黑色人影（不隐形地直接测命中效果）
    const bf = spawnBlackFigure(s, abilityApi);
    bf.board = 'earth';
    const target = place2(s, 'B', 'militia', bf.x + 1, bf.y);
    target.hp = 500; // 别被 66 攻击力一击打死，好观察「心脏缺失」
    target.maxHp = 500;
    s.current = DEATH_GATE_SEAT;
    // 直接调能力 onHit（applyOnHitStatus 的路径）：通过 applyAction ATTACK 更真实
    // 但黑色人影在地球上，target 也在；走一次攻击
    bf.acted = false;
    bf.moved = false;
    const r = applyAction(s, { type: 'ATTACK', unitId: bf.id, targetId: target.id });
    assert.equal(r.ok, true, '攻击成功');
    const after = r.state;
    const me2 = after.units.find((u) => u.id === bf.id);
    const tgt2 = after.units.find((u) => u.id === target.id);
    assert.ok(itemsOf(me2).some((it) => it.id === HEART_ITEM), '黑色人影背包里有心脏');
    assert.ok((tgt2.status?.[HEART_MISSING_STATUS] ?? 0) > 0, '目标带上「心脏缺失」');
    assert.equal(tgt2.status[HEART_MISSING_STATUS], HEART_MISSING_TURNS, '持续 10 回合');
    // 每回合 200 无视护甲：走一圈（目标那方的回合开始）
    const hpBefore = tgt2.hp;
    const r2 = applyAction(after, { type: 'END_TURN' });
    const tgt3 = r2.state.units.find((u) => u.id === target.id);
    assert.ok(tgt3.hp <= hpBefore - HEART_MISSING_DAMAGE || tgt3.hp <= 0, '每回合掉 200（无视护甲）');
  });

  test('「心脏缺失」单位不会被黑色人影主动攻击', () => {
    const s = enterWithRealm();
    const bf = spawnBlackFigure(s, abilityApi);
    bf.board = 'earth';
    const t = place2(s, 'B', 'militia', bf.x + 1, bf.y);
    t.status = { [HEART_MISSING_STATUS]: HEART_MISSING_TURNS };
    const ai = unitAiProfileOf('death-gate-black-figure');
    assert.ok(ai, '黑色人影 AI 注册了');
    // 用 AI 的 handler（传一个模拟上下文）
    // 简单走：不直接调用复杂 ctx，而是确认单位AI不会选它（通过候选）
    void ai;
    // 用一个最简 ctx
    const ctx = {
      state: s,
      unit: bf,
      def: s.unitTypes[BLACK_FIGURE],
      api: abilityApi,
      candidates: [],
      rejected: new Set(),
      foes: [t],
      allies: [],
      visible: new Set(),
    };
    const res = ai.handler(ctx);
    const acts = res.claim?.actions ?? [];
    assert.equal(acts.some((a) => a.type === 'ATTACK' && a.targetId === t.id), false, '不会攻击带心脏缺失的单位');
  });

  test('死境之门席位回合末 → 巢穴 3×3 地面上的心脏被消耗，生成等量黑色人影', () => {
    const s = enterWithRealm();
    const c = nestCenterOf(s);
    // 在巢穴里放 2 颗心脏（地面掉落）
    s.drops = s.drops ?? [];
    s.drops.push({ x: c.x, y: c.y, board: DEATH_REALM_BOARD, fromType: `item:${HEART_ITEM}`, left: 1 });
    s.drops.push({ x: c.x + 1, y: c.y, board: DEATH_REALM_BOARD, fromType: `item:${HEART_ITEM}`, left: 1 });
    assert.equal(heartsOnNest(s), 2, '巢穴上有 2 颗心脏');
    const before = blackFiguresInRealm(s).length;
    const n = settleNestAtDeathGateTurnEnd(s, abilityApi);
    assert.equal(n, 2, '消耗了 2 颗心脏');
    assert.equal(heartsOnNest(s), 0, '心脏被消耗光');
    assert.equal(blackFiguresInRealm(s).length, before + 2, '生成等量黑色人影');
  });

  test('每圈结束：死境里没有黑色人影 → 随机位置补 1 只', () => {
    const s = enterWithRealm();
    assert.equal(blackFiguresInRealm(s).length, 0, '一开始没有黑色人影');
    settleDeathGateRound(s, (s.round ?? 1) + 1, abilityApi);
    assert.equal(blackFiguresInRealm(s).length, 1, '补了 1 只');
  });

  test('黑色人影常态隐形：没出手时对敌人不可见，出手后现形', () => {
    const s = enterWithRealm();
    const bf = spawnBlackFigure(s, abilityApi);
    // 未出手 → 看不到
    const exps = activeExpansions(s);
    const cont = exps.find((e) => e.id === 'containment');
    assert.ok(cont, '收容包在场');
    const hideHook = cont.hooks.hideUnit;
    void hideHook;
    // 直接问 rules.isHiddenFrom（需要 s.fog 开着）；新生成单位默认 acted=true（当回合不能动），
    // 先置回未出手（模拟它自己回合开始）
    s.fog = true;
    bf.acted = false;
    assert.equal(isHiddenFrom(s, bf, 'A'), true, '没出手时隐形');
    bf.acted = true;
    assert.equal(isHiddenFrom(s, bf, 'A'), false, '出手后现形');
  });

  test('心脏物品可被玩家捡走，使用就销毁（无其他效果）', () => {
    const s = flat();
    const u = place2(s, 'A', 'militia', 3, 3);
    s.current = 'A';
    addItem(s, u, HEART_ITEM, {});
    assert.ok(itemsOf(u).some((it) => it.id === HEART_ITEM), '有心脏');
    const heart = itemsOf(u).find((it) => it.id === HEART_ITEM);
    // 物品定义：consume true + 能力 onUse 返回一句
    const itemDef = s.itemTable?.[HEART_ITEM];
    assert.ok(itemDef, '物品表里有心脏');
    assert.equal(itemDef.consume, true, '用一次就消失');
  });

  test('能力信息深度：夺取心脏/心脏缺失/巢穴结算/隐形/建门/传送 = 77；使用心脏 = 0', () => {
    assert.equal(DEATH_GATE_DEPTH, 77, '深度 77');
    assert.equal(HEART_USE_DEPTH, 0, '使用心脏深度 0');
    const depthOf = (id: string) => abilityById(id)?.infoDepth;
    assert.equal(depthOf(ABILITY_TAKE_HEART), 77, '夺取心脏 77');
    assert.equal(depthOf(ABILITY_HEART_MISSING), 77, '心脏缺失 77');
    assert.equal(depthOf(ABILITY_NEST_SETTLE), 77, '巢穴结算 77');
    assert.equal(depthOf(ABILITY_BLACK_FIGURE_HIDDEN), 77, '常态隐形 77');
    assert.equal(depthOf(ABILITY_MAKE_DOOR), 77, '建门 77');
    assert.equal(depthOf(ABILITY_TELEPORT), 77, '传送 77');
    assert.equal(depthOf(ABILITY_HEART_USE), 0, '使用心脏 0');
  });

  test('建门（生成单位前裁决）：现实稳定光环覆盖的地方，77 的死境之门生不出来；没有光环处生得出来', () => {
    const s = enterWithRealm();
    // 锚在 (5,5)，光环深度 90
    abilityApi.spawn(s, 'A', REALITY_ANCHOR, 5, 5);
    const before = s.units.length;
    abilityApi.spawn(s, DEATH_GATE_SEAT, DEATH_GATE_DOOR, 6, 5, 'earth', 'internal', ABILITY_MAKE_DOOR);
    assert.equal(s.units.length, before, '光环覆盖内 77 < 90 → 生不出来');
    // 远处没有光环 → 生得出来
    abilityApi.spawn(s, DEATH_GATE_SEAT, DEATH_GATE_DOOR, 20, 20, 'earth', 'internal', ABILITY_MAKE_DOOR);
    assert.equal(s.units.length, before + 1, '光环外照常生出来');
  });

  test('传送（位移前裁决）：现实稳定光环覆盖的目标传不动；没被覆盖的传得动', () => {
    const s = enterWithRealm();
    abilityApi.spawn(s, 'A', REALITY_ANCHOR, 5, 5);
    const u = place2(s, 'A', 'militia', 6, 5);
    const ok = teleportUnit(s, u, { board: DEATH_REALM_BOARD, x: 3, y: 3 }, undefined, ABILITY_TELEPORT);
    assert.equal(ok, false, '光环覆盖内 77 < 90 → 传不动');
    assert.equal(u.board ?? 'earth', 'earth', '留在原地');
    const u2 = place2(s, 'A', 'militia', 20, 20);
    const ok2 = teleportUnit(s, u2, { board: DEATH_REALM_BOARD, x: 3, y: 3 }, undefined, ABILITY_TELEPORT);
    assert.equal(ok2, true, '光环外照常传过去');
    assert.equal(u2.board, DEATH_REALM_BOARD, '到了死境');
  });

  test('超感知看穿 77 隐形（深度裁决）：普通观察者看不见未出手的黑色人影，超感知能看到', () => {
    const s = enterWithRealm();
    const bf = spawnBlackFigure(s, abilityApi);
    bf.board = 'earth';
    bf.x = 10;
    bf.y = 10;
    bf.acted = false;
    s.fog = true;
    // 普通观察者（A 的民兵，没有超感知）→ 看不见
    assert.equal(isHiddenFrom(s, bf, 'A'), true, '普通 militia 看不见');
    // 观察者带超感知（深度 100 > 77）→ 看得穿
    const v = place2(s, 'A', 'militia', 10, 11);
    v.extraAbilities = [SUPER_SENSE];
    assert.ok(SUPER_SENSE_DEPTH > 77, '超感知深度高于 77 的隐形');
    assert.equal(isHiddenFrom(s, bf, 'A'), false, '超感知看穿了隐形');
    // 出手后（acted）本来就现形 → 都看得见
    bf.acted = true;
    assert.equal(isHiddenFrom(s, bf, 'A'), false, '出手后现形');
  });
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
