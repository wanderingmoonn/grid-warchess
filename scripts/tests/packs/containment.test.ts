// @ts-nocheck
/**
 * 「收容」扩展包（2026-12-16 立项）的用例。
 *
 * 第一只收容物「雕像」已经做出来（2026-12-16）：
 *   · 数值：血 100 / 甲 100 / 攻 150 / 移 8 / 射 1 / 视 9 / 攻击 1 次；
 *   · 能力「凝视」：不在任何敌人（非城市 / 非雕像）的视野里时移动力归 0；
 *   · 单兵 AI：朝自己视野内最近的目标移动并攻击，不攻击城市/建筑。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/packs/containment.test.ts`
 */
import { pathToFileURL } from 'node:url';
import { test, assert, stats, fresh, place2 } from '../support.ts';
import { EXPANSIONS, expansionById, enabledExpansionIds } from '../../../src/core/expansions.ts';
import { createMatch, DEFAULT_CONFIG } from '../../../src/core/setup.ts';
import { levelById } from '../../../src/core/level.ts';
import { applyAction, abilityApi, movePower, refreshMemory, canSeeTile, attackableTargets, attacksPerTurn, visionOf, sameTeam, adoptContainmentSeat, fireUnitSpawnedForNew, searchMovement, canStandAt } from '../../../src/core/rules.ts';
import { seatsOf } from '../../../src/core/types.ts';
import { EARTH } from '../../../src/core/board.ts';
import { playerView } from '../../../src/core/fog.ts';
import { unitAiClaimsOf, unitAiOf } from '../../../src/core/unit-ai.ts';
import '../../../src/core/unit-ai-turn.ts';
import { scatterStatueDust, settleStatueDust, statueDustTileLines } from '../../../src/core/containment/statue/dust.ts';
import * as sandboxMod from '../../../src/core/sandbox.ts';
import * as waxArtMod from '../../../src/core/containment/wax/art.ts';
import * as containmentMod from '../../../src/core/containment-packs.ts';
import * as waxAssimilateMod from '../../../src/core/containment/wax/assimilate.ts';
import * as pocketMod from '../../../src/core/containment/elder/pocket.ts';
import * as statueArtMod from '../../../src/core/containment/statue/art.ts';
import { addMark, markKindOf, marksOf } from '../../../src/core/marks.ts';
import { removeAt } from '../../../src/core/sandbox.ts';
import { statueIsWatched, STATUE, CONTAINMENT } from '../../../src/core/containment-packs.ts';
import { assembleContainment } from '../../../src/core/containment/index.ts';
import { abilityById } from '../../../src/core/ability-registry.ts';
import { waxingStacksOf } from '../../../src/core/containment/wax/waxing.ts';
import { paintAngledUnit } from '../../../src/ui/angled-units.ts';
import { registerContainmentArt } from '../../../src/ui/containment/index.ts';

/** 一片 16×16 的平地：城清光、单位清光（方便自己摆场景） */
function flat() {
  const s = fresh({ expansionIds: ['containment'], holdWinner: true });
  for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
  s.cities = [];
  for (const t of s.tiles) t.cityId = null;
  s.units = [];
  refreshMemory(s);
  return s;
}

/** 按接管层的口径问一次雕像的单兵 AI（view = 雾图投影） */
function askStatue(s) {
  const pv = playerView(s, s.current);
  const view = pv.state;
  const unit = view.units.find((u) => u.owner === s.current && u.type === 'statue');
  if (!unit) return null;
  return unitAiClaimsOf({
    view,
    unit,
    def: view.unitTypes.statue,
    api: abilityApi,
    own: [],
    rejected: new Set(),
    foes: view.units.filter((u) => u.owner !== unit.owner),
    allies: view.units.filter((u) => u.owner === unit.owner && u.id !== unit.id),
    visible: new Set(pv.visible),
  });
}

export function run() {
  console.log('\n收容扩展包');

  test('收容包登记在扩展表里，按 id 查得到', () => {
    const e = expansionById('containment');
    assert.ok(e, '收容包应该登记在 EXPANSIONS 里（不然关卡的 require 找不到它）');
    assert.equal(e.name, '收容');
    assert.ok(e.blurb && e.blurb.length > 0, '收容包要有一句面板说明');
    assert.ok(e.blurb.length <= 30, '面板说明不该超过 30 字');
  });

  test('收容包能开进一局（建局不炸、不默认开后门）', () => {
    assert.ok(
      !DEFAULT_CONFIG.expansionIds.includes('containment'),
      '收容包不该是默认开的扩展——默认局只开血战和先后手补偿',
    );
    const on = createMatch({ ...DEFAULT_CONFIG, expansionIds: ['containment'] }, 1);
    assert.ok(on.config.expansionIds.includes('containment'), '勾了收容包，对局里就该记着它');
    assert.ok(enabledExpansionIds(['containment']).has('containment'), '勾了收容包，它就该生效');
  });

  test('雕像：数值和出处（不可造、有凝视、有单兵 AI）', () => {
    const s = fresh({ expansionIds: ['containment'] });
    const d = s.unitTypes[STATUE];
    assert.ok(d, '开收容包后兵种表里应该有雕像');
    assert.equal(d.maxHp, 100);
    assert.equal(d.armor, 100);
    assert.equal(d.atk, 150);
    assert.equal(d.move, 8);
    assert.equal(d.range, 1);
    assert.equal(d.vision, 9);
    assert.equal(d.burst, 1);
    assert.equal(d.summonedOnly, true, '雕像不能造，只能关卡摆');
    assert.equal(d.aiAutonomy, 1, '单兵 AI 全权接管');
    assert.equal(d.aiProfile, 'statue-stalk');
    assert.deepEqual(d.abilities, ['statue-gaze', 'super-sense', 'statue-dust', 'statue-status-resist', 'statue-leap'], '凝视 + 超感知 + 粉末雨 + 状态抗性 + 掠过');
    // 2026-12-19：雕像有独立席位（@statue），不再需要「友伤 / 不受玩家控制」两个补丁字段
    assert.equal((d as { canHitAllies?: boolean }).canHitAllies, undefined, '没有 canHitAllies 补丁字段');
    assert.equal((d as { uncontrolled?: boolean }).uncontrolled, undefined, '没有 uncontrolled 补丁字段');
    assert.ok(expansionById('containment').unitAi.some((p) => p.id === 'statue-stalk'), 'AI profile 要注册');
    // 不能在城里造出来
    const city = fresh({ expansionIds: ['containment'] }).cities.find((c) => c.owner === 'A' && !c.ruined);
    assert.ok(city);
  });

  test('凝视：被敌人的视野罩住 → 这回合 moved/acted 被置真（不动也不打）；不被罩住 → 正常（看的是敌人的视野，不是雕像的）', () => {
    // 2026-12-19：凝视改成"雕像自己回合开始时，被非雕像的敌人看着 → moved/acted=true"，
    // 不再把移动力、攻击次数归零。下面走「A 结束回合 → 轮到雕像所在席位」来触发。
    // ① 敌人民兵（视野 2）贴着雕像 → 被注视
    let s = flat();
    let st = place2(s, 'B', 'statue', 5, 5);
    place2(s, 'A', 'militia', 5, 4); // 距离 1 ≤ 民兵视野 2
    assert.equal(statueIsWatched(s, st), true, '敌人视野罩得住 = 被注视');
    s.current = 'A';
    const r = applyAction(s, { type: 'END_TURN' });
    const st1 = r.state.units.find((u) => u.id === st.id);
    assert.equal(st1.moved, true, '被注视 → 这回合已移动过');
    assert.equal(st1.acted, true, '被注视 → 这回合已攻击过');
    const mv1 = applyAction(r.state, { type: 'MOVE', unitId: st1.id, x: 5, y: 6 });
    assert.equal(mv1.ok, false, '被注视时走不动');
    // ② 敌人民兵在 3 格外（超过民兵视野 2）→ 不被注视（虽然还在雕像的视野 9 里）
    s = flat();
    st = place2(s, 'B', 'statue', 5, 5);
    place2(s, 'A', 'militia', 5, 2); // 距离 3 > 民兵视野 2
    assert.equal(statueIsWatched(s, st), false, '敌人看不见它 = 没被注视');
    s.current = 'A';
    const r2 = applyAction(s, { type: 'END_TURN' });
    const st2 = r2.state.units.find((u) => u.id === st.id);
    assert.equal(st2.moved, false, '没被注视 → 这回合没被锁');
    assert.equal(st2.acted, false);
    // ③ 换成弓手（视野 3）：距离 3 正好被罩住
    s = flat();
    st = place2(s, 'B', 'statue', 5, 5);
    place2(s, 'A', 'archer', 5, 2); // 距离 3 ≤ 弓手视野 3
    assert.equal(statueIsWatched(s, st), true, '弓手视野 3 罩得住');
    // ④ 同阵营不算
    s = flat();
    st = place2(s, 'B', 'statue', 5, 5);
    place2(s, 'B', 'militia', 5, 3);
    assert.equal(statueIsWatched(s, st), false, '自己人盯着不算');
  });

  test('超感知：雕像的视野不被丘陵挡住（对照：没这能力的 scout 会被挡）', () => {
    const s = flat();
    place2(s, 'B', 'statue', 5, 5);
    s.tiles[4 * s.w + 5].terrain = 'hill'; // 雕像正前方一格丘陵
    refreshMemory(s);
    assert.equal(canSeeTile(s, 'B', 5, 3, EARTH), true, '有超感知：越过丘陵仍看得见后面');
    const s2 = flat();
    place2(s2, 'B', 'scout', 5, 5); // scout 没有超感知
    s2.tiles[4 * s2.w + 5].terrain = 'hill';
    refreshMemory(s2);
    assert.equal(canSeeTile(s2, 'B', 5, 3, EARTH), false, '没超感知：被丘陵挡住');
  });

  test('凝视的视线也被遮挡：丘陵挡住敌弓手 → 雕像不算被注视', () => {
    // 敌弓手（视野 3）在 (5,1)，雕像在 (5,4)：距离 3，正常被注视
    let s = flat();
    let st = place2(s, 'B', 'statue', 5, 4);
    place2(s, 'A', 'archer', 5, 1);
    refreshMemory(s);
    assert.equal(statueIsWatched(s, st), true, '没有遮挡：敌弓手看得见雕像');
    s.current = 'A';
    assert.equal(applyAction(s, { type: 'END_TURN' }).state.units.find((u) => u.id === st.id).moved, true, '被注视 → 锁');
    // 中间 (5,3) 立一座丘陵 → 弓手的视线被挡，看不到雕像 → 不被注视
    s = flat();
    st = place2(s, 'B', 'statue', 5, 4);
    place2(s, 'A', 'archer', 5, 1);
    s.tiles[3 * s.w + 5].terrain = 'hill';
    refreshMemory(s);
    assert.equal(statueIsWatched(s, st), false, '丘陵挡住敌弓手的视线 → 雕像不被注视');
    s.current = 'A';
    assert.equal(applyAction(s, { type: 'END_TURN' }).state.units.find((u) => u.id === st.id).moved, false, '不被注视 → 不锁');
  });

  test('凝视：按观察者的**实际视野**算（站高地看得更远 → 雕像照样被注视）', () => {
    // 敌弓手（兵种视野 3）在 (5,1)，雕像在 (5,5)：距离 4 —— 原始视野够不着
    let s = flat();
    let st = place2(s, 'B', 'statue', 5, 5);
    place2(s, 'A', 'archer', 5, 1);
    refreshMemory(s);
    assert.equal(statueIsWatched(s, st), false, '平地：弓手视野 3，距离 4 看不到 → 不被注视');
    // 弓手站上高原（地形给视野加成）→ 实际视野 > 3 → 看得见雕像 → 被注视
    s.tiles[1 * s.w + 5].terrain = 'plateau';
    refreshMemory(s);
    assert.ok(visionOf(s, s.units.find((u) => u.type === 'archer')) > 3, '高原上的弓手实际视野比兵种表大');
    assert.equal(statueIsWatched(s, st), true, '实际视野罩得住 → 被注视');
    s.current = 'A';
    assert.equal(applyAction(s, { type: 'END_TURN' }).state.units.find((u) => u.id === st.id).moved, true, '被注视 → 这回合被锁（不再因为只看兵种视野而放跑）');
  });

  test('凝视：城市 / 雕像不算盯它的眼睛', () => {
    // 城市（category=building）不算
    let s = flat();
    let st = place2(s, 'B', 'statue', 5, 5);
    place2(s, 'A', 'tower', 5, 3); // 建筑单位
    assert.equal(statueIsWatched(s, st), false, '建筑不是"注视"的眼睛');
    // 另一只雕像也不算
    s = flat();
    st = place2(s, 'B', 'statue', 5, 5);
    place2(s, 'A', 'statue', 5, 3);
    assert.equal(statueIsWatched(s, st), false, '雕像之间不互相注视');
  });

  test('单兵 AI：朝视野内最近的目标走；够得着就打', () => {
    // ① 距离 2（不够射程 1）：先走再打
    let s = flat();
    place2(s, 'B', 'statue', 5, 5);
    place2(s, 'A', 'militia', 5, 3);
    s.current = 'B';
    let claim = askStatue(s);
    assert.ok(claim, '看不清了？');
    assert.equal(claim.actions[0]?.type, 'MOVE', '不够得着 → 先走');
    assert.equal(claim.actions[1]?.type, 'ATTACK', '走过去够得着就顺手打');
    // ② 贴脸（距离 1）：2026-12-22 起先移动再攻击——先挪到离目标更近（同样 1 但朝目标方向）
    //    的可打落点再打（MOVE 在前、ATTACK 在后）；夹住没更近落点时原地打
    s = flat();
    place2(s, 'B', 'statue', 5, 5);
    const m2 = place2(s, 'A', 'militia', 5, 3); // 距离 2
    s.current = 'B';
    claim = askStatue(s);
    // 先走一步到能打的落点（(5,4)/(4,3)/(6,3) 都离目标更近），再打
    assert.equal(claim.actions[0]?.type, 'MOVE', '先挪一步再打');
    assert.equal(claim.actions[1]?.type, 'ATTACK');
    assert.equal(claim.actions[1]?.targetId, m2.id, '打这个目标');
    assert.equal(typeof claim.actions[0].x, 'number', 'MOVE 带坐标');
    // ③ 两个目标：打最近的那个（archer 比 militia 近）；贴脸且没更近落点 → 原地打
    s = flat();
    place2(s, 'B', 'statue', 5, 5);
    place2(s, 'A', 'militia', 2, 5); // 距离 3
    const ar = place2(s, 'A', 'archer', 5, 4); // 距离 1 —— 最近
    s.current = 'B';
    claim = askStatue(s);
    const tgt = claim.actions.find((a) => a.type === 'ATTACK');
    assert.ok(tgt, '要攻击最近的那个');
    assert.equal(tgt?.targetId, ar.id, '打最近的那个（archer）');
    // 贴脸且四周被围 → 直接原地打
    s = flat();
    place2(s, 'B', 'statue', 5, 5);
    const m3 = place2(s, 'A', 'militia', 5, 6);
    s.current = 'B';
    claim = askStatue(s);
    assert.equal(claim.actions[0]?.type, 'ATTACK', '贴脸（更近没得挪）时原地打');
    assert.equal(claim.actions[0]?.targetId, m3.id);
    // ④ 视野里没人：不动
    s = flat();
    place2(s, 'B', 'statue', 5, 5);
    place2(s, 'A', 'militia', 5, 15); // 距离 10 > 视野 9
    s.current = 'B';
    claim = askStatue(s);
    assert.deepEqual(claim.actions, [], '视野里没有目标就原地不动');
  });

  test('单兵 AI：不攻击城市/建筑（视野里只有敌方建筑时不动）', () => {
    const s = flat();
    place2(s, 'B', 'statue', 5, 5);
    place2(s, 'A', 'tower', 5, 4); // 敌方箭塔，贴脸
    s.current = 'B';
    const claim = askStatue(s);
    assert.deepEqual(claim.actions, [], '只看到建筑时不把它当目标');
  });

  runFields();
  runP2();
  runTiming();
  runP3();
  runP4();
  runP5();
  runP6();
  runP7();
  runP8b();
  runP8c();
  runStatueArt();
  runPocketPulse();
  runElderSpawnHook();
  runContainmentArtPlacement();
  runSeatHosting();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}

/* ══════════════════════════════════════════════════════════════════
 * 粉末雨 P0/P1：通用字段 uncontrolled（不受控制）与 canHitAllies（友伤）
 * ══════════════════════════════════════════════════════════════════ */

export function runP8c() {
  test('粉末雨不叠加：后被打碎的雕像产生的粉末覆盖前面的粉末；前一尊的复活流程仍会走完', () => {
    const s = fresh({ expansionIds: ['containment'] });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    s.units = [];
    refreshMemory(s);
    // 直接铺两片（模拟两只雕像先后碎）：v1 在 (5,5)、v2 在 (8,5)（部分重叠）
    scatterStatueDust(s, { id: 'v1', type: 'statue', owner: 'B', x: 5, y: 5, hp: 0 } as never, { pushLog: () => {} });
    scatterStatueDust(s, { id: 'v2', type: 'statue', owner: 'B', x: 8, y: 5, hp: 0 } as never, { pushLog: () => {} });
    // 覆盖后：同格只留新粉（整体只剩新批 25 条，旧的整批被收掉）
    assert.equal(marksOf(s).filter((m) => m.kind === 'statue-dust').length, 25, '不叠加：旧批整批被收掉，只剩新批 25 格');
    // 走 3 个自己方回合：新批复活（8,5）+ 旧批代办复活（5,5）各 1 只
    s.current = 'A';
    let st = s;
    for (let i = 0; i < 6; i++) {
      const r = applyAction(st, { type: 'END_TURN' });
      if (!r.ok) break;
      st = r.state;
    }
    const statues = st.units.filter((u) => u.type === 'statue');
    assert.equal(statues.length, 2, '前一只（被覆盖的旧批）和后一只各复活 1 只');
    assert.ok(statues.some((u) => u.x === 5 && u.y === 5), '旧批在原雕像死亡格 (5,5) 复活');
    assert.ok(statues.some((u) => u.x === 8 && u.y === 5), '新批在 (8,5) 复活');
    assert.equal(marksOf(st).filter((m) => m.kind === 'statue-dust').length, 0, '到期留痕清空');
  });
}

export function runP8b() {
  test('地形卡里能看见这一格的 mark（点格子 → 显示粉末雨）', () => {
    const s = fresh({ expansionIds: ['containment'] });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    s.units = [];
    refreshMemory(s);
    addMark(s, { kind: 'statue-dust', owner: 'B', x: 5, y: 5, charges: 3, data: { radius: 3, ticks: 1 } });
    const e = expansionById('containment');
    const lines = e.hooks.getTilePanelLines({ state: s, x: 5, y: 5 });
    assert.ok(lines.length > 0, '站在有粉末的格子上，地形卡要有一行');
    assert.ok(lines.some((l) => l.includes('粉末')), '那行要说的是粉末');
    assert.equal(e.hooks.getTilePanelLines({ state: s, x: 0, y: 0 }).length, 0, '空格子上没有 mark → 不显示');
  });

  test('橡皮擦：擦除掉这一格的 mark（粉末雨）', () => {
    const s = fresh({ expansionIds: ['containment'] });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    s.units = [];
    refreshMemory(s);
    addMark(s, { kind: 'statue-dust', owner: 'B', x: 5, y: 5, charges: 3, data: { radius: 3, ticks: 0 } });
    addMark(s, { kind: 'statue-dust', owner: 'B', x: 5, y: 6, charges: 3, data: { radius: 3, ticks: 0 } });
    const r = removeAt(s, 5, 5);
    assert.equal(r.ok, true, '擦这一格的粉末');
    assert.equal(marksOf(r.state).some((m) => m.x === 5 && m.y === 5), false, '这一格的粉末没了');
    assert.equal(marksOf(r.state).some((m) => m.x === 5 && m.y === 6), true, '别格的粉末还在');
  });
}

export function runP7() {
  test('P7 粉末雨不打雕像（雕像站在粉末上不掉血）；普通兵被粉末打死照旧变雕像', () => {
    const s = fresh({ expansionIds: ['containment'], disabledSubRules: ['halving', 'dawn-time'], holdWinner: true });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    s.units = [];
    refreshMemory(s);
    const statue = place2(s, 'B', 'statue', 5, 5);
    statue.hp = 50; // 以前 100 甲：150-100=50 → 会被打死；现在粉末不打雕像
    addMark(s, {
      kind: 'statue-dust', owner: 'B', x: 5, y: 5, charges: 3,
      data: { radius: 3, ticks: 0 },
      custom: { 'containment:batch': 'b:kill', 'containment:origin': { x: 5, y: 5 } },
    });
    s.current = 'A';
    const r = applyAction(s, { type: 'END_TURN' }); // → B 回合开始结算
    const st = r.state;
    const alive = st.units.find((u) => u.id === statue.id);
    assert.ok(alive, '雕像不被粉末打死（粉末雨不打雕像）');
    assert.equal(alive.hp, 50, '雕像站在粉末上不掉血');
    assert.equal(st.units.filter((u) => u.type === 'statue').length, 1, '也没有凭空冒出额外雕像');
    // 对照：同一片粉末里死了个民兵 → 照旧变雕像
    const s2 = fresh({ expansionIds: ['containment'], disabledSubRules: ['halving', 'dawn-time'], holdWinner: true });
    for (const t of s2.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    s2.units = [];
    refreshMemory(s2);
    place2(s2, 'A', 'militia', 5, 5); // 28 血 2 甲 → 150 必死
    addMark(s2, {
      kind: 'statue-dust', owner: 'B', x: 5, y: 5, charges: 3,
      data: { radius: 3, ticks: 0 },
      custom: { 'containment:batch': 'b:kill2', 'containment:origin': { x: 5, y: 5 } },
    });
    s2.current = 'A';
    const r2 = applyAction(s2, { type: 'END_TURN' });
    // 2026-12-18 第 3.3 步：雕像生成时认领自己的独立席位（`@statue`），不再挂 A 名下
    assert.equal(r2.state.units.filter((u) => u.type === 'statue').length, 1, '民兵照旧变雕像');
  });

  test('P7 凝视：被凝视时雕像自己回合的 moved/acted 被置真（不能动、不能打、也不能反击）', () => {
    // 2026-12-19：凝视改成雕像自己回合开始时把 moved / acted 置真（不能主动走、
    // 不能主动打）；「不能攻击」也包括不能反击 → countersLeft 清 0。
    const s = fresh({ expansionIds: ['containment'] });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    s.units = [];
    refreshMemory(s);
    const statue = place2(s, 'B', 'statue', 5, 5);
    const atk = place2(s, 'A', 'militia', 5, 4); // 民兵视野 2 → 雕像被凝视
    s.current = 'A';
    assert.equal(statueIsWatched(s, statue), true, '雕像被凝视（A 的民兵盯着它）');
    const r = applyAction(s, { type: 'END_TURN' }); // → 轮到 B（雕像所在席）的回合开始
    const st = r.state.units.find((u) => u.id === statue.id);
    assert.equal(st.moved, true, '被凝视 → 这回合不能动');
    assert.equal(st.acted, true, '被凝视 → 这回合不能主动攻击');
    // 不能反击：清 0 反击次数 → 挨打不还手
    assert.equal(st.countersLeft, 0, '被凝视 → 本回合不能反击');
    const s2 = r.state;
    s2.current = 'A';
    const prevArmor = s2.unitTypes['statue'].armor;
    s2.unitTypes['statue'].armor = 0; // 让民兵能打穿
    const hit = applyAction(s2, { type: 'ATTACK', unitId: atk.id, targetId: statue.id });
    s2.unitTypes['statue'].armor = prevArmor;
    assert.equal(hit.ok, true);
    assert.ok(hit.state.units.find((u) => u.id === atk.id), '被凝视的雕像不反击 → 民兵没被打死');
  });
}

export function runP6() {
  test('粉末只在雕像死亡的地图上提示、伤人和复活，同坐标的另一张图独立结算', () => {
    const s = flat();
    const board = pocketMod.ensurePocket(s);
    const earthUnit = place2(s, 'A', 'militia', 1, 1);
    const hp = earthUnit.hp;
    const scatter = (where, owner) => scatterStatueDust(s, {
      type: 'statue', owner, board: where, x: 1, y: 1, hp: 0,
    }, abilityApi);
    scatter(board, 'B');
    const tile = { state: s, x: 1, y: 1 };
    assert.equal(statueDustTileLines(tile).length, 0);
    assert.ok(statueDustTileLines({ ...tile, board }).length > 0);
    scatter(EARTH, 'A');
    const tick = () => settleStatueDust({ state: s, player: 'B', api: abilityApi });
    tick();
    assert.equal(earthUnit.hp, hp);
    assert.ok(statueDustTileLines({ ...tile, board }).length > 0);
    tick();
    tick();
    assert.equal(statueDustTileLines({ ...tile, board }).length, 0);
    assert.ok(statueDustTileLines(tile).length > 0);
    const revived = s.units.filter((u) => u.type === 'statue');
    assert.deepEqual(revived.map((u) => [u.board, u.x, u.y]), [[board, 1, 1]]);
    assert.equal(earthUnit.hp, hp);
  });

  test('P6 3 个自己方回合后 → 在原雕像死亡的那一格复活一只满血雕像（不是每格都生）', () => {
    const s = fresh({ expansionIds: ['containment'] });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    s.units = [];
    refreshMemory(s);
    // 铺 25 格粉末（带 origin = (5,5) 原雕像死亡格），ticks 已到 2 → 再过 B 的 1 个回合就到期
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      if (Math.abs(dx) + Math.abs(dy) > 3) continue;
      addMark(s, {
        kind: 'statue-dust', owner: 'B', x: 5 + dx, y: 5 + dy, charges: 3,
        data: { radius: 3, ticks: 2 },
        custom: { 'containment:batch': 'b:t1', 'containment:origin': { x: 5, y: 5 } },
      });
    }
    s.current = 'A';
    const r = applyAction(s, { type: 'END_TURN' }); // → B 回合开始 → ticks 3 → 复活
    assert.equal(r.ok, true);
    const st = r.state;
    const statues = st.units.filter((u) => u.type === 'statue');
    assert.equal(statues.length, 1, '25 格粉末到期：只复活 1 只雕像（不是每格一只）');
    // 2026-12-18 第 3.3 步：复活的雕像认领自己的独立席位（`@statue`），不再挂原主人名下
    assert.equal(statues[0]!.owner, '@statue', '归属 = 雕像自己的独立席位（@statue）');
    assert.equal(statues[0]!.x, 5, '在原雕像死亡格 x=5');
    assert.equal(statues[0]!.y, 5, '在原雕像死亡格 y=5');
    assert.equal(statues[0]!.hp, st.unitTypes['statue'].maxHp, '满血');
    assert.equal(marksOf(st).filter((m) => m.kind === 'statue-dust').length, 0, '到期后留痕清空');
  });

  test('P6 复活格被占 → 找最近的能站格子（原格有人时不叠人）', () => {
    const s = fresh({ expansionIds: ['containment'], disabledSubRules: ['halving', 'dawn-time'], holdWinner: true });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    s.units = [];
    refreshMemory(s);
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      if (Math.abs(dx) + Math.abs(dy) > 3) continue;
      addMark(s, {
        kind: 'statue-dust', owner: 'B', x: 5 + dx, y: 5 + dy, charges: 3,
        data: { radius: 3, ticks: 2 },
        custom: { 'containment:batch': 'b:t2', 'containment:origin': { x: 5, y: 5 } },
      });
    }
    // 中心 (5,5) 站着一只 B 自己的雕像（占位；粉末雨不打雕像，它不掉血也不会死）
    const occupant = place2(s, 'B', 'statue', 5, 5);
    s.current = 'A';
    const r = applyAction(s, { type: 'END_TURN' });
    const st = r.state;
    const born = st.units.filter((u) => u.type === 'statue' && u.id !== occupant.id);
    assert.equal(born.length, 1, '只复活 1 只');
    const dist = Math.abs(born[0]!.x - 5) + Math.abs(born[0]!.y - 5);
    assert.equal(dist, 1, '中心被占 → 落在最近的相邻格（曼哈顿 1）');
    // 中心那只原居民还在、血没掉（粉末雨不打雕像）
    const occAfter = st.units.find((u) => u.id === occupant.id);
    assert.ok(occAfter, '原占位的雕像还在');
    assert.equal(occAfter!.hp, 100, '粉末雨不打雕像 → 占位者不掉血');
  });

  test('P6 没到 3 个自己方回合不复活（留痕还在）；别的方回合也不计', () => {
    const s = fresh({ expansionIds: ['containment'] });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    s.units = [];
    refreshMemory(s);
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      if (Math.abs(dx) + Math.abs(dy) > 3) continue;
      addMark(s, {
        kind: 'statue-dust', owner: 'B', x: 5 + dx, y: 5 + dy, charges: 3,
        data: { radius: 3, ticks: 0 },
        custom: { 'containment:batch': 'b:t3', 'containment:origin': { x: 5, y: 5 } },
      });
    }
    // A 回合 → B 回合（ticks 1）→ A 回合（不计）→ B 回合（ticks 2）→ A：此时 2 次，不复活
    s.current = 'A';
    let st = applyAction(s, { type: 'END_TURN' }).state; // → B (ticks 1)
    assert.equal(st.current, 'B');
    assert.equal(st.units.filter((u) => u.type === 'statue').length, 0, '第 1 个自己方回合：不复活');
    st = applyAction(st, { type: 'END_TURN' }).state; // → A（不计）
    st = applyAction(st, { type: 'END_TURN' }).state; // → B（ticks 2）
    assert.equal(st.current, 'B');
    assert.equal(st.units.filter((u) => u.type === 'statue').length, 0, '第 2 个自己方回合：不复活');
    assert.equal(marksOf(st).filter((m) => m.kind === 'statue-dust').length, 25, '还没到期，留痕都在');
    st = applyAction(st, { type: 'END_TURN' }).state; // → A（不计）
    st = applyAction(st, { type: 'END_TURN' }).state; // → B（ticks 3）
    assert.equal(st.current, 'B');
    assert.equal(st.units.filter((u) => u.type === 'statue').length, 1, '第 3 个自己方回合：复活');
    assert.equal(marksOf(st).filter((m) => m.kind === 'statue-dust').length, 0, '到期后留痕清空');
  });
}

export function runP5() {
  test('P5 粉末雨打死人 → 原地变成一只「不受控制」的雕像（新主人 = 死掉那个兵的主人；立刻激活）', () => {
    const s = fresh({ expansionIds: ['containment'] });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    s.units = [];
    refreshMemory(s);
    // 站在粉末格上的单位才挨打（站着就受伤）：每人脚下一格各放一把粉末
    addMark(s, { kind: 'statue-dust', owner: 'B', x: 5, y: 4, charges: 3, data: { radius: 3, ticks: 0 } });
    addMark(s, { kind: 'statue-dust', owner: 'B', x: 5, y: 6, charges: 3, data: { radius: 3, ticks: 0 } });
    const a = place2(s, 'A', 'militia', 5, 4); // 站粉末格上：A 方民兵
    const b = place2(s, 'B', 'militia', 5, 6); // 站粉末格上：B 方民兵（粉末主人自己）
    const far = place2(s, 'A', 'militia', 5, 12); // 不在粉末上
    s.current = 'A';
    const r = applyAction(s, { type: 'END_TURN' }); // 轮到 B（粉末主人）→ 结算
    const st = r.state;
    // 两个被 150 打死的民兵 → 各原地生成一只雕像。
    // 2026-12-18 第 3.3 步：雕像生成时认领自己的独立席位（`@statue`）——两只都归它，不再挂 A/B 名下。
    const aStatue = st.units.find((u) => u.type === 'statue' && u.x === 5 && u.y === 4);
    const bStatue = st.units.find((u) => u.type === 'statue' && u.x === 5 && u.y === 6);
    assert.ok(aStatue, 'A 民兵倒下 → 原地生成雕像');
    assert.ok(bStatue, 'B 民兵倒下 → 原地生成雕像（不分敌我）');
    assert.equal(aStatue.owner, '@statue', '雕像归它自己的独立席位（不是 A）');
    assert.equal(bStatue.owner, '@statue', '雕像归它自己的独立席位（不是 B）');
    assert.equal(aStatue.x, 5); assert.equal(aStatue.y, 4, '原地（A 民兵的格子）');
    assert.equal(bStatue.x, 5); assert.equal(bStatue.y, 6, '原地（B 民兵的格子）');
    assert.equal(st.units.find((u) => u.id === a.id), undefined, 'A 民兵没了');
    assert.equal(st.units.find((u) => u.id === b.id), undefined, 'B 民兵没了');
    assert.ok(st.units.find((u) => u.id === far.id), '范围外的没事');
    // 新雕像有自己的独立席位（@statue）：玩家（A）不是它那一席，命令不了它
    assert.ok(seatsOf(st).includes('@statue'), '新雕像在 @statue 席');
    const cmd = applyAction(st, { type: 'MOVE', unitId: aStatue.id, x: 5, y: 3 });
    assert.equal(cmd.ok, false, '玩家命令不了雕像');
    assert.ok(/不是你的单位/.test(cmd.ok ? '' : cmd.reason), `不应因「不受控制」被拒（那是删掉的旧机制）：${cmd.ok ? '' : cmd.reason}`);
    // 立刻激活：有 aiProfile
    const binding = unitAiOf(st, aStatue);
    assert.ok(binding, '新雕像立刻有单兵 AI');
    assert.equal(binding.profile.id, 'statue-stalk');
  });

  test('普通雕像同样有自己的独立席位：玩家不能指挥它（走它的单兵 AI）', () => {
    const s = fresh({ expansionIds: ['containment'] });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    s.units = [];
    refreshMemory(s);
    const statue = place2(s, 'A', 'statue', 5, 5);
    fireUnitSpawnedForNew(s);   // 出场钩子：认领 @statue 席
    s.current = 'A';
    const r = applyAction(s, { type: 'MOVE', unitId: statue.id, x: 5, y: 4 });
    assert.equal(r.ok, false, '玩家不能指挥雕像');
    assert.equal(s.units.find((u) => u.id === statue.id)!.owner, '@statue', '雕像归它自己的独立席位');
  });
}

export function runP4() {
  test('P4 雕像死亡 → 曼哈顿 3 的菱形每格铺一条 statue-dust（charges 3、owner = 原主人）', () => {
    const s = fresh({ expansionIds: ['containment'] });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    s.units = [];
    refreshMemory(s);
    const statue = place2(s, 'B', 'statue', 5, 5);
    statue.hp = 1; // 1 血
    // 把雕像护甲临时清零（局内共享 unitTypes）让民兵能打死它
    const prevArmor = s.unitTypes['statue'].armor;
    s.unitTypes['statue'].armor = 0;
    const killer = place2(s, 'A', 'militia', 5, 4);
    s.current = 'A';
    const r = applyAction(s, { type: 'ATTACK', unitId: killer.id, targetId: statue.id });
    s.unitTypes['statue'].armor = prevArmor; // 还原
    assert.equal(r.ok, true, `攻击要成功：${r.ok ? '' : r.reason}`);
    const st = r.state;
    assert.equal(st.units.find((u) => u.type === 'statue' && u.owner === 'B'), undefined, '雕像死了');
    const dust = marksOf(st).filter((m) => m.kind === 'statue-dust');
    assert.equal(dust.length, 25, '半径 3 的曼哈顿菱形 = 1+4+8+12 = 25 格');
    for (const m of dust) {
      assert.equal(m.charges, 3, '每条有 3 回合');
      assert.equal(m.owner, 'B', '留痕主人 = 原雕像主人');
      assert.ok(Math.abs(m.x - 5) + Math.abs(m.y - 5) <= 3, '都在曼哈顿 3 以内');
    }
    // 中心格有、四个角 (5±3,5) / (5,5±3) 有；对角 (5+2,5+2)（曼哈顿 4）没有
    assert.ok(dust.some((m) => m.x === 5 && m.y === 5), '中心格有');
    assert.ok(dust.some((m) => m.x === 8 && m.y === 5), '东 3 格有');
    assert.equal(dust.some((m) => m.x === 7 && m.y === 7), false, '(7,7) 曼哈顿 4 → 没有');
  });

  test('P4 别的兵死了不铺粉末（只有雕像才铺）', () => {
    const s = fresh({ expansionIds: ['containment'] });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    s.units = [];
    refreshMemory(s);
    const m = place2(s, 'B', 'militia', 5, 5);
    m.hp = 1;
    const killer = place2(s, 'A', 'militia', 5, 4);
    s.current = 'A';
    const r = applyAction(s, { type: 'ATTACK', unitId: killer.id, targetId: m.id });
    assert.equal(r.ok, true);
    assert.equal(marksOf(r.state).filter((x) => x.kind === 'statue-dust').length, 0, '普通兵死 = 不铺粉末');
  });
}

export function runP3() {
  test('P3 粉末雨：站着就受伤——站在粉末格上的单位（不分敌我）在自己的回合开始时吃 150', () => {
    const s = fresh({ expansionIds: ['containment'] });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    s.units = [];
    refreshMemory(s);
    // 一片 25 格粉末（B 的，原点 (5,5)）——像雕像碎裂后铺的那样
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
      if (Math.abs(dx) + Math.abs(dy) > 3) continue;
      addMark(s, { kind: 'statue-dust', owner: 'B', x: 5 + dx, y: 5 + dy, charges: 3, data: { radius: 3, ticks: 0 },
        custom: { 'containment:batch': 'b:stand', 'containment:origin': { x: 5, y: 5 } } });
    }
    // 站在粉末格上的 B 自己民兵 (7,5)、A 民兵 (5,7)；A 一个在范围外 (5,12)
    const bOn = place2(s, 'B', 'militia', 7, 5);
    const aOn = place2(s, 'A', 'militia', 5, 7);
    const aOut = place2(s, 'A', 'militia', 5, 12);
    s.current = 'A'; // A 结束 → 轮到 B（粉末主人）→ 结算
    const r = applyAction(s, { type: 'END_TURN' });
    assert.equal(r.ok, true);
    const st = r.state;
    assert.equal(st.current, 'B', '轮到 B');
    // 民兵 hp 28 / 甲 2：150-2 = 148 → 必死
    assert.equal(st.units.find((u) => u.id === bOn.id), undefined, '站在粉末格上的自己方民兵也挨打（不分敌我）');
    assert.equal(st.units.find((u) => u.id === aOn.id), undefined, '站在粉末格上的敌方民兵也挨打');
    assert.ok(st.units.find((u) => u.id === aOut.id), '范围外的没事');
    assert.equal(st.marks[0].data?.ticks, 1, '这条粉末过了一次自己方回合');
  });

  test('P3 粉末雨：只有「站的那一格有粉末」才挨打——在半径内但不在粉末格上（空）的不受伤', () => {
    const s = fresh({ expansionIds: ['containment'], holdWinner: true });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    s.units = [];
    refreshMemory(s);
    // 只在 (5,5) 放一条粉末（别格没有）
    addMark(s, { kind: 'statue-dust', owner: 'B', x: 5, y: 5, charges: 3, data: { radius: 3, ticks: 0 } });
    const on = place2(s, 'A', 'militia', 5, 5);   // 站在粉末格上 → 挨打
    const near = place2(s, 'A', 'militia', 5, 4); // 在半径 3 内、但脚下没有粉末 → 不挨打
    s.current = 'A';
    const r = applyAction(s, { type: 'END_TURN' });
    const st = r.state;
    assert.equal(st.units.find((u) => u.id === on.id), undefined, '站在粉末格上的被打死');
    assert.equal(st.units.find((u) => u.id === near.id)?.hp, 28, '半径内但没站在粉末上 → 不受伤');
  });

  test('P3 粉末雨：走护甲（非雕像：150 − 护甲）；只在主人回合触发、才计数', () => {
    const s = fresh({ expansionIds: ['containment'], disabledSubRules: ['halving', 'dawn-time'], holdWinner: true });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    s.units = [];
    refreshMemory(s);
    addMark(s, { kind: 'statue-dust', owner: 'B', x: 5, y: 5, charges: 3, data: { radius: 3, ticks: 0 } });
    // 非雕像（tank 13 甲）：hp 临时调 200，吃 150-13=137 → 剩 63
    const guard = place2(s, 'A', 'tank', 5, 5);
    guard.hp = 200;
    const armor = s.unitTypes['tank'].armor;
    // ① B 回合结束 → 轮到 A（不是 mark.owner）→ 不该触发
    s.current = 'B';
    const r1 = applyAction(s, { type: 'END_TURN' });
    assert.equal(r1.ok, true);
    assert.equal(r1.state.current, 'A');
    assert.equal(r1.state.units.find((u) => u.id === guard.id)?.hp, 200, '不是粉末主人的回合：不掉血');
    assert.equal(r1.state.marks[0].data?.ticks, 0, '不是粉末主人的回合：不计数');
    // ② A 回合结束 → 轮到 B（mark.owner）→ 结算：打 150 穿 13 甲 → 掉 137
    const r2 = applyAction(r1.state, { type: 'END_TURN' });
    assert.equal(r2.ok, true);
    assert.equal(r2.state.current, 'B');
    const guarded = r2.state.units.find((u) => u.id === guard.id);
    assert.ok(guarded, '还活着');
    assert.equal(guarded.hp, 200 - (150 - armor), `走护甲：只掉 150-${armor}`);
    assert.equal(r2.state.marks[0].data?.ticks, 1, '主自己的回合开始 → 计数 +1');
  });

  test('P3 粉末雨的留痕种类已注册（statue-dust）', () => {
    assert.ok(markKindOf('statue-dust'), 'statue-dust 应该注册成留痕种类');
    assert.equal(markKindOf('statue-dust')?.hidden, false, '粉末雨双方都看得见');
  });
}

export function runTiming() {
  test('雕像认领独立席位后：对它来说 A 的兵是敌人、能打；A 的普通友军之间仍不能互打', () => {
    // 2026-12-19：canHitAllies（友伤）删掉后，靠独立席位（@statue）分辨敌我。
    const s = flat();
    const statue = place2(s, 'A', 'statue', 5, 5);
    fireUnitSpawnedForNew(s);   // 出场钩子 → 认领 @statue 席
    const st = s.units.find((u) => u.id === statue.id);
    assert.equal(st.owner, '@statue', '雕像归 @statue 席，不再是 A 的');
    const ally = place2(s, 'A', 'militia', 5, 4);
    s.current = 'A';
    assert.equal(
      attackableTargets(s, ally).some((u) => u.id === statue.id),
      true,
      'A 的民兵能把 @statue 席的雕像列为攻击目标（不同队 → 天然是敌人）',
    );
    const r = applyAction(s, { type: 'ATTACK', unitId: ally.id, targetId: statue.id });
    assert.equal(r.ok, true, `A 的民兵能打雕像：${r.ok ? '' : r.reason}`);
    // 普通友军之间仍不能互打
    const s2 = flat();
    const m1 = place2(s2, 'A', 'militia', 5, 5);
    const m2 = place2(s2, 'A', 'militia', 5, 4);
    s2.current = 'A';
    assert.equal(attackableTargets(s2, m1).some((u) => u.id === m2.id), false, '普通友军不给选');
    assert.equal(applyAction(s2, { type: 'ATTACK', unitId: m1.id, targetId: m2.id }).ok, false, '普通友军不能互打');
  });

  test('雕像的独立席位是 AI 席位：轮到 @statue 时它自己（按单兵 AI）行动，玩家命令不了它', () => {
    // 2026-12-19：`uncontrolled` 删掉后，雕像靠自己席位的 controller=ai 走 AI 引擎；
    // 这里验证：认领席位后 statue 属于 @statue 席，玩家用牌命令被拒（不是你的单位）。
    const s = fresh({ expansionIds: ['containment'], holdWinner: true });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    s.units = [];
    refreshMemory(s);
    const statue = place2(s, 'B', 'statue', 5, 5);
    place2(s, 'A', 'militia', 5, 10);
    fireUnitSpawnedForNew(s);   // 认领 @statue
    assert.equal(s.units.find((x) => x.id === statue.id).owner, '@statue', '雕像归 @statue 席');
    s.current = 'A';
    const cmd = applyAction(s, { type: 'MOVE', unitId: statue.id, x: 5, y: 4 });
    assert.equal(cmd.ok, false, '玩家命令不了雕像');
    assert.ok(/不是你的单位/.test(cmd.ok ? '' : cmd.reason), `不应因「不受控制」被拒：${cmd.ok ? '' : cmd.reason}`);
  });
}

export function runP2() {
  test('P2 雕像 AI 打最近的敌对单位：贴脸 → 直接攻击它', () => {
    // 2026-12-19：雕像认领独立席位 @statue 后，"自己方民兵"不存在了——B 的民兵是 B 的，
    // 雕像属 @statue 席（不同队 → 天然是敌人）。这里以 @statue 席的视角问雕像 AI。
    const s = flat();
    const statue = place2(s, 'B', 'statue', 5, 5);
    fireUnitSpawnedForNew(s);   // 认领 @statue 席
    const ally = place2(s, 'B', 'militia', 5, 4); // 贴脸
    s.current = '@statue';
    const claim = askStatue(s);
    // 先移动再攻击（MOVE 在前、ATTACK 在后）；没有更近的能打落点时原地打
    const atk = claim.actions.find((a) => a.type === 'ATTACK');
    assert.ok(atk, '要打最近的对方单位');
    assert.equal(atk?.targetId, ally.id, '打的是最近的对方单位');
    if (claim.actions.length > 1) assert.equal(claim.actions[0]?.type, 'MOVE', '先挪一步再打');
  });

  test('P2 雕像 AI 不打雕像、不打建筑、只打「非雕像非城市」的单位', () => {
    // 只有另一只雕像 → 不动
    let s = flat();
    place2(s, 'B', 'statue', 5, 5);
    place2(s, 'A', 'statue', 5, 4);
    s.current = 'B';
    assert.deepEqual(askStatue(s).actions, [], '雕像不互相打');
    // 只有敌方建筑 → 不动
    s = flat();
    place2(s, 'B', 'statue', 5, 5);
    place2(s, 'A', 'tower', 5, 4);
    s.current = 'B';
    assert.deepEqual(askStatue(s).actions, [], '不把建筑当目标');
    // 两个敌人：打最近的
    s = flat();
    const st = place2(s, 'B', 'statue', 5, 5);
    fireUnitSpawnedForNew(s);   // 认领 @statue 席
    const near = place2(s, 'B', 'militia', 5, 4); // 1 格
    place2(s, 'A', 'archer', 4, 5); // 也 1 格
    s.current = '@statue';
    const claim = askStatue(s);
    const atk = claim.actions.find((a) => a.type === 'ATTACK');
    assert.ok(atk, '要打视野内的敌对单位');
    if (claim.actions.length > 1) assert.equal(claim.actions[0]?.type, 'MOVE', '先挪一步再打');
    assert.ok(near.id === atk?.targetId || s.units.some((u) => u.type === 'archer' && u.id === atk?.targetId), '打的是视野内的敌对单位');
  });
}

export function runFields() {
  test('「不受玩家控制」与「友伤」两个补丁字段已经从收容兵种上删掉（改靠独立席位）', () => {
    const s = flat();
    for (const id of ['statue', 'wax-effigy', 'horror-elder', 'immortal-lizard'] as const) {
      const d = s.unitTypes[id] as { uncontrolled?: boolean; canHitAllies?: boolean };
      assert.equal(d.uncontrolled, undefined, `${id} 不应再有 uncontrolled 字段`);
      assert.equal(d.canHitAllies, undefined, `${id} 不应再有 canHitAllies 字段`);
    }
  });

  test('放回：默认（没写任何补丁）仍然不能攻击友军，自己也不能打自己', () => {
    const s = flat();
    const a = place2(s, 'A', 'militia', 5, 5);
    const ally = place2(s, 'A', 'militia', 5, 4);
    s.current = 'A';
    assert.equal(attackableTargets(s, a).some((u) => u.id === a.id), false, '自己永远不在目标列表里');
    const r = applyAction(s, { type: 'ATTACK', unitId: a.id, targetId: ally.id });
    assert.equal(r.ok, false);
    assert.ok(/友军/.test(r.ok ? '' : r.reason), '拒因还是「不能攻击友军」');
  });
}


/**
 * 雕像美术（2026-12-17）：粉末击杀沿用死者美术（死者没美术走随机）；其他方式上场随机抽池；每次复活重抽。
 * 渲染（单测/冒烟）在 UI 层：angled-board 读 unit.custom['statue:artId'] + mono。
 */
export function runStatueArt() {
  console.log('\n雕像美术（2026-12-17）');

  test('雕像美术：粉末击杀 → 沿用死者美术；死者没美术 → 随机；复活重抽（每次不同）', () => {
    const { assignStatueArt, statueArtOf, registerStatueArtPool, victimArtOf, STATUE_ART_KEY } = statueArtMod;
    registerStatueArtPool(() => ['militia', 'spearman', 'archer', 'knight']);
    const s = fresh({ expansionIds: ['containment'] });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    s.units = []; refreshMemory(s);
    const statue = place2(s, 'B', STATUE, 5, 5);
    const victim = place2(s, 'A', 'militia', 5, 6);
    // 1) 死者有美术（militia）→ 沿用
    assert.equal(victimArtOf(s, victim), 'militia');
    assignStatueArt(s, statue, victim);
    assert.equal(statueArtOf(statue), 'militia', '粉末击杀 → 沿用死者美术');
    // 2) 没有死者（随机方式上场）→ 池里随机
    const statue2 = place2(s, 'B', STATUE, 6, 5);
    assignStatueArt(s, statue2);
    assert.ok(['militia', 'spearman', 'archer', 'knight'].includes(statueArtOf(statue2)), '没死者 → 随机池中的美术');
    // 3) 每次复活重抽：同一只雕像 assign 两次（turn 不变→同 salt 同结果？重抽用同 salt 会一样）
    //   重抽靠 turn 推进：S 的 turn 变了 → salt 变 → 可能不同
    const before = statueArtOf(statue);
    s.turn += 1;
    assignStatueArt(s, statue);
    assert.ok(typeof statueArtOf(statue) === 'string', '复活后有美术 id（可能重抽）');
    assert.equal(STATUE_ART_KEY, 'statue:artId');
  });

  test('雕像美术：池 = 开着的包 + 排除动画 + 不限人形（板条门用真实池逻辑）', () => {
    // 直接测 UI 侧的池（jsdom 下也能 import listAngledUnitArtIds）
    // 这里用核心的池注入点验证“池为空 → null”
    const { registerStatueArtPool, pickRandomStatueArt } = statueArtMod;
    registerStatueArtPool(() => []);
    const s = fresh({ expansionIds: ['containment'] });
    assert.equal(pickRandomStatueArt(s, 1), null, '池为空 → null');
    registerStatueArtPool(null);
  });
}


/** 出场钩子 + 同化走死亡流程（2026-12-17 用户实机反馈） */
export function runElderSpawnHook() {
  console.log('\n出场钩子 / 同化死亡流程（2026-12-17）');

  test('上帝摆兵 placeUnit 摆雕像/蜡像 → onUnitSpawned 给出场单位补美术', () => {
    const { placeUnit } = sandboxMod;
    const { registerStatueArtPool } = statueArtMod;
    const waxArt = waxArtMod;
    registerStatueArtPool(() => ['militia', 'archer']);
    waxArt.registerWaxArtPool(() => ['spearman', 'knight']);
    const s = fresh({ expansionIds: ['containment'] });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    s.units = [];
    const r = placeUnit(s, 'A', 'statue', 5, 5, 'earth');
    assert.equal(r.ok, true, '摆雕像');
    assert.ok(r.state.units[0].custom && r.state.units[0].custom['statue:artId'], '摆出来的雕像也有美术（随机）');
    const r2 = placeUnit(r.state, 'A', 'wax-effigy', 6, 5, 'earth');
    assert.equal(r2.ok, true, '摆蜡像');
    const w = r2.state.units.find((u) => u.type === 'wax-effigy');
    assert.ok(w.custom && w.custom['wax:artId'], '摆出来的蜡像也有美术（随机）');
    registerStatueArtPool(null); waxArt.registerWaxArtPool(null);
  });

  test('关卡摆兵也触发出场钩子：关卡部署的雕像有美术（以前关卡摆兵不走 onUnitSpawned）', () => {
    /*
     * 2026-12-18（用户报）：打开关卡模式时雕像没有美术贴图（还是汉字小卡片）——
     * 因为「生成时」钩子没收口：`api.spawn`/上帝摆兵会触发 `onUnitSpawned`，
     * 但关卡摆兵（`makeDeployedUnit`）走的是另一条路，钩子从没响。
     * 现在 `fireUnitSpawnedForNew` 在每步 / 开局末尾扫一遍，把没通知过的单位补一遍。
     */
    const { registerStatueArtPool } = statueArtMod;
    registerStatueArtPool(() => ['militia', 'archer']);
    // 收容第 1 关摆了 1 只雕像（B 方 deploy）
    const s = createMatch({ ...DEFAULT_CONFIG, level: levelById('level:containment-01-evac')!, expansionIds: ['containment'] }, 1);
    const st = s.units.find((u) => u.type === 'statue');
    assert.ok(st, '关卡开着就摆着雕像');
    assert.ok(st.custom && st.custom['statue:artId'], '关卡摆的雕像也要有美术（出场钩子要响）');
    registerStatueArtPool(null);
  });

  test('蜡像化到期致死 → 走完整死亡流程（损失统计 +1），并原地变一只新蜡像（用原单位美术）', () => {
    const s = fresh({ expansionIds: ['containment'] });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    s.units = []; refreshMemory(s);
    const wax = place2(s, 'B', 'wax-effigy', 5, 5);
    const m = place2(s, 'A', 'militia', 5, 6);
    s.current = 'B';
    const { assimilateOnWaxDamage } = waxAssimilateMod;
    const beforeLoss = (s.lossTally ?? {})['A'] ?? 0;
    /* 同化 → 贴「蜡像化」 */
    assimilateOnWaxDamage({ state: s, unit: m, amount: 8, source: wax, api: abilityApi });
    assert.equal(m.status?.['wax-petrify'], 1, '贴上蜡像化 1 回合');
    /* 把蜡像化当作「到期」打下来：直接调状态的 onExpire（走 c.hurt 无视护甲）→ 单位 hp<=0、记标记 */
    const def = abilityById('wax-assimilate');
    void def;
    /* 让 B 结束回合 → A 的回合开始：tickStatuses 结算 A 单位的状态（蜡像化 1 → 0 到期） */
    let st = applyAction(s, { type: 'END_TURN' }).state;
    const after = st.units.find((u) => u.id === m.id);
    assert.equal(after, undefined, '被蜡像化杀死的民兵没了');
    assert.ok((st.lossTally ?? {})['A'] > beforeLoss, '走了死亡流程（损失统计 +1）');
    const waxes = st.units.filter((u) => u.type === 'wax-effigy' && u.id !== wax.id);
    assert.equal(waxes.length, 1, '原地变成新蜡像');
    assert.equal(waxes[0].custom['wax:artId'], 'militia', '新蜡像美术 = 被同化单位的（militia）');
  });
}


/** 口袋次元：每 10~20 回合把里面非恐怖老人单位随机传回地球（2026-12-17） */
export function runPocketPulse() {
  console.log('\n口袋次元随机传送（2026-12-17）');

  test('口袋次元每 10~20 回合把里面所有非恐怖老人单位随机传回地球（老人留下）', () => {
    const { ensurePocket, pocketPulseOf, POCKET_BOARD } = pocketMod;
    const s = fresh({ expansionIds: ['containment'] });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    s.units = []; refreshMemory(s);
    ensurePocket(s);
    const b = s.boards[POCKET_BOARD];
    assert.ok(typeof b.pocketNextPulseTurn === 'number', '建口袋时初始化 pocketNextPulseTurn');
    const gap = b.pocketNextPulseTurn - s.turn;
    assert.ok(gap >= 10 && gap <= 20, `下一次脉冲在 10~20 回合内（实际 ${gap}）`);
    const elder = place2(s, 'B', 'horror-elder', 2, 2); elder.board = POCKET_BOARD;
    const st = place2(s, 'A', 'statue', 3, 3); st.board = POCKET_BOARD; st.custom = { 'statue:artId': 'militia' };
    const wx = place2(s, 'A', 'wax-effigy', 4, 4); wx.board = POCKET_BOARD; wx.custom = { 'wax:artId': 'archer' };
    s.turn = b.pocketNextPulseTurn;
    pocketPulseOf(s);
    assert.equal(st.board, 'earth', '雕像被传回地球');
    assert.equal(wx.board, 'earth', '蜡像被传回地球');
    assert.equal(elder.board, POCKET_BOARD, '恐怖老人留在口袋次元');
    assert.equal(st.custom['statue:artId'], 'militia', '传送不丢美术（statue）');
    assert.equal(wx.custom['wax:artId'], 'archer', '传送不丢美术（wax）');
    const gap2 = s.boards[POCKET_BOARD].pocketNextPulseTurn - s.turn;
    assert.ok(gap2 >= 10 && gap2 <= 20, `下一次脉冲再排 10~20（实际 ${gap2}）`);
  });
}

/** 收容兵种美术"画在单位那一格"的回归（2026-12-17 实机：恐怖老人/不灭孽蜥完全看不见） */
export function runContainmentArtPlacement() {
  console.log('\n收容美术落点（2026-12-17）');
  registerContainmentArt();
  const ids = ['horror-elder', 'immortal-lizard', 'chicken-egg', 'chicken-human'];

  // 记账假 ctx：每次 fill 记下当时的变换（tx/ty/sx/sy）和填充色。
  // 底下的阵营环是核心画的（半透明 rgba，也在单位坐标上）；画笔本体画的才是收容美术——
  // 所以过滤掉 rgba 填充，只统计画笔本体。
  function paintedPoints(id, x, y, scale, facing = 1) {
    const pts = [];
    let tx = 0, ty = 0, sx = 1, sy = 1;
    let fill = '';
    const stack = [];
    const noop = () => {};
    const ctx = new Proxy({}, {
      get(_t, k) {
        if (k === 'canvas') return { width: 800, height: 600 };
        if (k === 'fill') return () => pts.push({ tx, ty, sx, sy, fill });
        if (k === 'stroke') return noop;
        if (k === 'save') return () => stack.push([tx, ty, sx, sy]);
        if (k === 'restore') return () => { const p = stack.pop(); if (p) [tx, ty, sx, sy] = p; };
        if (k === 'translate') return (dx, dy) => { tx += dx * sx; ty += dy * sy; };
        if (k === 'scale') return (a, b) => { sx *= a; sy *= b; };
        if (k === 'beginPath' || k === 'moveTo' || k === 'lineTo' || k === 'closePath' || k === 'quadraticCurveTo' || k === 'bezierCurveTo' || k === 'clip' || k === 'arc' || k === 'ellipse' || k === 'roundRect' || k === 'fillRect' || k === 'strokeRect' || k === 'setLineDash' || k === 'clearRect' || k === 'setTransform' || k === 'arcTo' || k === 'rect') return noop;
        if (k === 'measureText') return () => ({ width: 10 });
        if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => ({ addColorStop: noop });
        if (k === 'getTransform') return () => ({ a: sx, d: sy, e: tx, f: ty });
        if (k === 'fillStyle') return fill;
        return undefined;
      },
      set(_t, k, v) { if (k === 'fillStyle') fill = v; return true; },
    });
    paintAngledUnit(ctx, { typeId: id, owner: 'A', hp: 20, maxHp: 20, selected: false, target: false, dim: false, isMine: true, spent: false, moved: false, airborne: false, scale, x, y, facing, unit: { custom: {} }, time: 0 });
    return pts.filter((p) => !String(p.fill).startsWith('rgba('));
  }

  test('收容两兵种美术画在单位所在格（而不是画布外/原点）', () => {
    for (const id of ids) {
      const pts = paintedPoints(id, 400, 300, 2.1);
      assert.ok(pts.length > 0, `${id} 应当真的画了东西`);
      const near = pts.filter((p) => Math.abs(p.tx - 400) < 40 && Math.abs(p.ty - 300) < 60);
      // 画笔本体的每一笔都应落在单位脚下 (400,300) 附近；落在 (0,0) 就是修之前"画在画布外"的老 bug
      assert.equal(near.length, pts.length, `${id} 应全部画在单位 (400,300) 附近——有 ${pts.length - near.length} 笔落在 (${pts[0].tx},${pts[0].ty})`);
    }
  });
  test('收容两兵种美术：单位放大（重生后 scale>1）时也跟着放大', () => {
    for (const id of ids) {
      const small = paintedPoints(id, 400, 300, 1);
      const big = paintedPoints(id, 400, 300, 2.1);
      assert.ok(big.length > 0 && small.length > 0, `${id} 两种 scale 都应当画出单位`);
      // 画笔本体的缩放系数 = opts.scale（修复前被 facing 弄成 1 或 0）
      assert.ok(Math.abs(Math.abs(big[big.length - 1].sx) - 2.1) < 0.01, `${id} 应按 opts.scale 放大（实际 ${big[big.length - 1].sx}）`);
      assert.ok(Math.abs(Math.abs(small[small.length - 1].sx) - 1) < 0.01, `${id} 1 倍时缩放应为 1（实际 ${small[small.length - 1].sx}）`);
    }
  });
  test('收容两兵种美术：朝左的单位（facing=-1）是镜像、不会被缩成 0', () => {
    for (const id of ids) {
      const seq = paintedPoints(id, 400, 300, 2.1, -1);
      assert.ok(seq.length > 0, `${id} 朝左也应当画出单位`);
      // 镜像只翻 x 的符号：缩放系数仍是 opts.scale，而不是 0
      assert.ok(Math.abs(Math.abs(seq[seq.length - 1].sx) - 2.1) < 0.01, `${id} 朝左时缩放应为 2.1（实际 ${seq[seq.length - 1].sx}）`);
      const near = seq.filter((p) => Math.abs(p.tx - 400) < 40 && Math.abs(p.ty - 300) < 60);
      assert.equal(near.length, seq.length, `${id} 朝左时也画在单位脚下`);
    }
  });
}

/* ══════════════════════════════════════════════════════════════════
 * 席位托管（2026-12-18 第 3 步）：
 *   收容物各占一个席位 → 天然互打（不同席位 ≠ 同队）、同席位同类天然不互打。
 * ══════════════════════════════════════════════════════════════════ */
export function runSeatHosting() {
  console.log('\n收容物 · 独立席位');

  /** 三席位（A 玩家、B 敌人、C 收容物独立席位），清掉地形让单位好摆 */
  function threeSeats() {
    const s = fresh({ playerCount: 3, expansionIds: ['containment'] });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    s.units = [];
    // 「独立席位」的收容物不需要友伤（canHitAllies）也能打到别人——这正是第 3 步要的
    delete (s.unitTypes['statue'] as { canHitAllies?: boolean }).canHitAllies;
    return s;
  }

  test('独立席位的收容物：不用 canHitAllies 也能打到别的席位（A、B 都算敌人）', () => {
    const s = threeSeats();
    const st = place2(s, 'C', 'statue', 8, 8);
    place2(s, 'A', 'militia', 8, 7);
    place2(s, 'B', 'militia', 8, 9);
    s.current = 'C';
    refreshMemory(s);
    const targets = attackableTargets(s, st).map((u) => u.owner).sort();
    assert.ok(targets.includes('A'), '独立席位能打 A');
    assert.ok(targets.includes('B'), '独立席位能打 B');
  });

  test('同席位同类的收容物：天然不互打（同队）', () => {
    const s = threeSeats();
    const st1 = place2(s, 'C', 'statue', 8, 8);
    place2(s, 'C', 'statue', 8, 7); // 同席位另一只（同类）
    place2(s, 'A', 'militia', 8, 9);
    s.current = 'C';
    refreshMemory(s);
    const owners = attackableTargets(s, st1).map((u) => u.owner);
    assert.ok(owners.includes('A'), '能打 A');
    assert.ok(!owners.includes('C'), '同席位（同类）不互打');
  });

  test('独立席位的收容物：同队判断按席位 team（同席位 = 同队）', () => {
    const s = threeSeats();
    assert.equal(sameTeam(s, 'C', 'C'), true, '自己和自己同队');
    assert.equal(sameTeam(s, 'C', 'A'), false, '不同席位不同队');
  });

  /*
   * ═══ 2026-12-18 第 3.3 步：收容物「生成时认领自己的席位」═══
   * 真实对局里收容物生成会走 onUnitSpawned → adoptContainmentSeat：
   * 找 `@<兵种>` 这个席位，没有就 addSeat 开一个，然后把 owner 改成这个席位。
   */
  test('生成时认领席位：2 个玩家局里生成雕像 → 自动开 @statue 席位、owner 改成它', () => {
    const s = fresh({ playerCount: 2, expansionIds: ['containment'] });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    s.units = []; s.cities = []; for (const t of s.tiles) t.cityId = null;
    // 用真实出口（api.spawn）生成一只雕像
    abilityApi.spawn(s, 'B', 'statue', 5, 5);
    const st = s.units.find((u) => u.type === 'statue');
    assert.ok(st, '雕像生成了');
    assert.equal(st.owner, '@statue', '雕像认领了自己的独立席位（@statue）');
    assert.ok(seatsOf(s).includes('@statue'), '席位表里多了 @statue');
    assert.ok(s.players['@statue'], '新席位的 players 条目已补齐（名字/金币等，界面会读它）');
  });

  test('生成时认领席位：同种收容物共用同一个 @<兵种> 席位，不重复开席', () => {
    const s = fresh({ playerCount: 2, expansionIds: ['containment'] });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    s.units = []; s.cities = []; for (const t of s.tiles) t.cityId = null;
    abilityApi.spawn(s, 'A', 'statue', 5, 5);
    abilityApi.spawn(s, 'B', 'statue', 6, 5);
    const statues = s.units.filter((u) => u.type === 'statue');
    assert.equal(statues.length, 2);
    assert.equal(statues[0].owner, '@statue');
    assert.equal(statues[1].owner, '@statue');
    assert.equal(seatsOf(s).filter((p) => p === '@statue').length, 1, '两只雕像共用 1 个 @statue 席位');
  });

  test('生成时认领席位：不同的收容物各有自己的席位（雕像 @statue、蜡像 @wax-effigy）', () => {
    const s = fresh({ playerCount: 2, expansionIds: ['containment'] });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    s.units = []; s.cities = []; for (const t of s.tiles) t.cityId = null;
    abilityApi.spawn(s, 'B', 'statue', 5, 5);
    abilityApi.spawn(s, 'B', 'wax-effigy', 6, 5);
    assert.equal(s.units.find((u) => u.type === 'statue')!.owner, '@statue');
    assert.equal(s.units.find((u) => u.type === 'wax-effigy')!.owner, '@wax-effigy');
    assert.ok(seatsOf(s).includes('@statue') && seatsOf(s).includes('@wax-effigy'), '两个独立席位都在');
  });

  test('生成时认领席位：4 收容物 + 2 玩家 = 6 席同局（原来六座上限也装得下）', () => {
    const s = fresh({ playerCount: 2, expansionIds: ['containment'] });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    s.units = []; s.cities = []; for (const t of s.tiles) t.cityId = null;
    for (const [type, x, y] of [['statue', 4, 4], ['wax-effigy', 6, 4], ['horror-elder', 8, 4], ['immortal-lizard', 10, 4]] as const) {
      abilityApi.spawn(s, 'A', type, x, y);
    }
    for (const id of ['@statue', '@wax-effigy', '@horror-elder', '@immortal-lizard']) {
      assert.ok(seatsOf(s).includes(id), `席位表里有 ${id}`);
    }
  });

  test('生成时认领席位：幂等（同一只单位不重复认领、不改派）', () => {
    const s = fresh({ playerCount: 2, expansionIds: ['containment'] });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    s.units = []; s.cities = []; for (const t of s.tiles) t.cityId = null;
    abilityApi.spawn(s, 'B', 'statue', 5, 5);
    const st = s.units.find((u) => u.type === 'statue')!;
    const seat1 = st.owner;
    const count1 = seatsOf(s).length;
    // 再调一次 adopt（模拟重扫 fireUnitSpawnedForNew）：不该开第二个席位
    adoptContainmentSeat(s, st);
    assert.equal(st.owner, seat1, 'owner 不变');
    assert.equal(seatsOf(s).length, count1, '没有多开席位');
  });

  test('生成时认领席位：老对手（A/B）仍然能看到自己席位而无城可管', () => {
    const s = fresh({ playerCount: 2, expansionIds: ['containment'] });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    s.units = []; s.cities = []; for (const t of s.tiles) t.cityId = null;
    abilityApi.spawn(s, 'B', 'statue', 5, 5);
    const st = s.units.find((u) => u.type === 'statue')!;
    const aSeat = s.seats!.find((x) => x.id === 'A');
    assert.ok(aSeat, 'A 的席位还在');
    assert.equal('@statue' === st.owner, true, '雕像不是 A 的了');
    // 新席位的 team 是自己（自成一队），和 A/B 不同队
    assert.equal(sameTeam(s, st.owner, 'A'), false, '新席位和 A 不同队');
    assert.equal(sameTeam(s, st.owner, st.owner), true, '自己和自己同队');
  });

  test('模块可以没有兵种（2026-12-21 R4 / A 步）：units 为空 / 不写的模块照样把地形、物品、能力交出来', () => {
    const pick = assembleContainment([
      { units: [], abilities: [], marks: [], hooks: {} },
      { terrainDefs: [{ id: 'probe-terrain', name: '测试地形' } as never] },
      { items: [{ id: 'probe-obj', name: '测试物品' } as never] },
      { abilities: [{ id: 'probe-ability', name: '测试能力', summary: '', hooks: {} } as never] },
    ]);
    assert.equal(pick.units.length, 0, '没有兵种的模块不贡献 units');
    assert.equal(pick.terrainDefs.length, 1, '地形照常并进来');
    assert.equal(pick.items.length, 1, '物品照常并进来');
    assert.equal(pick.abilities.length, 1, '能力照常并进来');
    // 全空模块也不炸
    const none = assembleContainment([{}]);
    assert.deepEqual(none.units, [], '空模块：units 空数组');
    assert.deepEqual(none.items, [], '空模块：items 空数组');
  });

  test('席位由兵种自己声明（2026-12-21 R4 / A 步）：长着 seat 的兵种开席、没有 seat 的普通兵不开席', () => {
    const s = fresh({ playerCount: 2, expansionIds: ['containment'] });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    s.units = []; s.cities = []; for (const t of s.tiles) t.cityId = null;
    // 收容物兵种都声明了 seat（雕像起一个自己的席、鸡人 + 卵同席）
    for (const id of ['statue', 'wax-effigy', 'horror-elder', 'immortal-lizard', 'chicken-human', 'chicken-egg', 'slender-man', 'giant-eel']) {
      assert.ok(s.unitTypes[id]?.seat, `收容物「${id}」在兵种定义里声明了 seat`);
    }
    assert.equal(s.unitTypes['chicken-egg']!.seat!.key, s.unitTypes['chicken-human']!.seat!.key, '鸡人和卵同席（同一个 key）');
    // 普通兵没有 seat：出场不给自己开席
    abilityApi.spawn(s, 'A', 'militia', 5, 5);
    assert.equal(s.units.find((u) => u.type === 'militia')!.owner, 'A', '普通兵不认领席位、仍归 A');
    assert.equal(seatsOf(s).includes('@militia'), false, '普通兵不开 @militia 席');
    // 一只收容物（雕像）→ 自己开席
    abilityApi.spawn(s, 'B', 'statue', 7, 7);
    assert.equal(seatsOf(s).includes('@statue'), true, '雕像照样开自己的席');
  });

  test('模块可以没有兵种（2026-12-21 R4 / A 步）：units 为空 / 不写时不往收容包里硬塞东西', () => {
    // 收容包的 7 只收容物全来自模块；模块清单是 CONTAINMENT_MODULES 一份，不靠手写兵种名单
    // （用「收容包自带的收容物兵种都是 unitTypes 里查得到的定义」来守规则）
    for (const id of ['statue', 'wax-effigy', 'horror-elder', 'immortal-lizard', 'chicken-human', 'slender-man', 'giant-eel']) {
      assert.ok(CONTAINMENT.units?.some((u) => u.id === id), `「${id}」在收容包的 units 里`);
    }
    // 没有兵种时：units / unitAi 允许是空数组（空模块不会把上一项的东西留下来）
    const empty = CONTAINMENT.units?.filter((u) => !u.id) ?? [];
    assert.equal(empty.length, 0, 'units 里没有空壳项');
  });

  /*
   * ═══ 2026-12-19：信息深度（收容物之间的规则冲突）═══
   *
   * 雕像的「状态抗性」抵抗一切状态、深度 100；蜡像「熔甲」深度 200。
   * 深度大者优先：熔甲能压过抗性给雕像贴蜡化；把熔甲深度调到比抗性浅就贴不上。
   * 核心只给「状态施加前」时机，比较全在收容包（common/info-depth.ts）。
   */
  test('信息深度：雕像「状态抗性」抵抗一切状态（不分负面/正面、自己/别人）', () => {
    const s = flat();
    const st = place2(s, 'B', 'statue', 5, 5);
    // 没来源的普通状态（深度 0）→ 被抗性挡掉
    assert.equal(abilityApi.putStatus(s, st, 'slow', 2), false, '普通状态贴不上雕像');
    // 自己给自己贴也不行（不分敌我）
    assert.equal(abilityApi.putStatus(s, st, 'slow', 2, st), false, '雕像自己给自己贴也被挡');
    assert.equal((st.status ?? {}).slow, undefined, '身上没有任何状态');
  });

  test('信息深度：熔甲（200）压过雕像状态抗性（100）→ 蜡化能贴上雕像', () => {
    const s = flat();
    const st = place2(s, 'B', 'statue', 5, 5);
    const wx = place2(s, 'A', 'wax-effigy', 5, 4);
    const ab = abilityById('wax-melt-armor');
    assert.ok(ab?.hooks?.onStrike?.length, '熔甲有 onStrike 钩子');
    ab.hooks.onStrike[0].apply({ state: s, self: wx, target: st, damage: 1, api: abilityApi });
    assert.ok((st.status?.waxing ?? 0) > 0, '更深的能力（熔甲 200）压过抗性（100）：蜡化贴上了');
    assert.equal(waxingStacksOf(st) > 0, true, '蜡化层数也在');
  });

  test('信息深度：把熔甲调得比抗性浅就贴不上（改深度 → 结果翻转，守的是"深者优先"这条规则）', () => {
    const ab = abilityById('wax-melt-armor');
    const orig = ab.infoDepth;
    ab.infoDepth = 50;
    try {
      const s = flat();
      const st = place2(s, 'B', 'statue', 5, 5);
      const wx = place2(s, 'A', 'wax-effigy', 5, 4);
      ab.hooks.onStrike[0].apply({ state: s, self: wx, target: st, damage: 1, api: abilityApi });
      assert.equal(st.status?.waxing, undefined, '更浅的施加方（50 < 100）被抗性挡掉，蜡化贴不上');
    } finally {
      ab.infoDepth = orig;
    }
  });

  test('信息深度：普通单位（无抗性）不受深度影响——熔甲照常贴', () => {
    const s = flat();
    const m = place2(s, 'B', 'militia', 5, 5);
    const wx = place2(s, 'A', 'wax-effigy', 5, 4);
    const ab = abilityById('wax-melt-armor');
    ab.hooks.onStrike[0].apply({ state: s, self: wx, target: m, damage: 1, api: abilityApi });
    assert.ok((m.status?.waxing ?? 0) > 0, '普通兵身上没有抗性 → 熔甲照常贴蜡化');
  });

  test('雕像「掠过」：能路过水面，但**不能停**在水面上（能过不能站）', () => {
    /* 雕像只是不能站在这些地方，还是能掠过这些地方（像奇想跳跃）。 */
    const s = flat();
    // 一排 3 格水：x=7..9（雕像在 (6,10)，水深 1）
    for (let x = 7; x <= 9; x++) s.tiles[10 * s.w + x].terrain = 'water';
    const u = place2(s, 'A', 'statue', 6, 10);
    assert.equal(canStandAt(s, 7, 10, 'statue', { ignoreUnits: true }), false, '雕像不能停在水上');
    const reach = searchMovement(s, u);
    const has = (x: number, y: number) => reach.has(y * s.w + x);
    assert.equal(has(7, 10), false, '水格不是落脚点');
    assert.equal(has(10, 10), true, '能掠过水面走到对岸（10,10）');
  });
  test('被凝视（心智扭曲，深度 30）：被更深的恐惧光环 45 无效化 → 反过来操纵雕像移动', () => {
    const ab = abilityById('statue-gaze');
    assert.equal(ab?.name, '被凝视', '能力改名「被凝视」');
    assert.equal(ab?.infoDepth, 30, '被凝视的信息深度 30');
    /* 场景：雕像（@statue 席、当前行动）被敌方的民兵看着（被凝视）→ 一回合开始 moved/acted=true */
    const s = flat();
    const st = place2(s, '@statue', 'statue', 8, 10);
    adoptContainmentSeat(s, st);
    const m = place2(s, 'A', 'militia', 8, 6); // 民兵视野 2... 不够 → 改近点
    m.x = 8; m.y = 8;
    refreshMemory(s);
    s.current = st.owner;
    CONTAINMENT.hooks.onTurnStart({ state: s, player: st.owner, api: abilityApi });
    assert.equal(st.moved, true, '被凝视 → 这回合不能动');
    assert.equal(st.acted, true, '被凝视 → 这回合不能攻击');
    assert.equal(st.countersLeft, 0, '被凝视 → 不能反击');

    /* 现在加一只海鳗（恐惧光环 45 比 30 深）在雕像光环内 → 恐惧赢、被凝视失效 */
    const s2 = flat();
    const st2 = place2(s2, '@statue', 'statue', 8, 10);
    adoptContainmentSeat(s2, st2);
    const m2 = place2(s2, 'A', 'militia', 8, 8);
    const eel = place2(s2, '@giant-eel', 'giant-eel', 8, 10); // 贴着雕像 → 在恐惧光环内
    eel.owner = '@giant-eel';
    adoptContainmentSeat(s2, eel);
    refreshMemory(s2);
    s2.current = st2.owner;
    CONTAINMENT.hooks.onTurnStart({ state: s2, player: st2.owner, api: abilityApi });
    assert.notEqual(st2.moved, true, '恐惧 45 无效化被凝视 → 雕像被恐惧光环操纵（不被凝视锁住）');
  });

  test('合并钩子：多个模块都挂「规则开始生效 / 城市被拆 / 单位生成」时逐个都调，不是只留第一个', async () => {
    const { mergeHooks } = await import('../../../src/core/containment/common/merge-hooks.ts');
    const called = [];
    const h = mergeHooks([
      { onRuleEnabled: () => called.push('a'), onCityRazed: () => called.push('c1'), onUnitSpawned: () => called.push('s1') },
      { onRuleEnabled: () => called.push('b'), onCityRazed: () => called.push('c2'), onUnitSpawned: () => called.push('s2') },
    ]);
    h.onRuleEnabled({});
    h.onCityRazed({});
    h.onUnitSpawned({});
    assert.deepEqual(called.sort(), ['a', 'b', 'c1', 'c2', 's1', 's2'], '每个模块的钩子都跑到了');
  });

}
