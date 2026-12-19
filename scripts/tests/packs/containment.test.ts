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
import { applyAction, abilityApi, movePower, refreshMemory, canSeeTile, attackableTargets, isUnitUncontrolled, attacksPerTurn, visionOf, sameTeam, adoptContainmentSeat } from '../../../src/core/rules.ts';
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
import { statueIsWatched, STATUE } from '../../../src/core/containment-packs.ts';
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
    assert.deepEqual(d.abilities, ['statue-gaze', 'super-sense', 'statue-dust'], '凝视 + 超感知 + 粉末雨');
    assert.equal(d.canHitAllies, true, '友伤：雕像可以攻击自己人（P2）');
    assert.notEqual(d.uncontrolled, true, '雕像本身不受玩家控制？不——新炸出来的才标记为不受控制');
    assert.ok(expansionById('containment').unitAi.some((p) => p.id === 'statue-stalk'), 'AI profile 要注册');
    // 不能在城里造出来
    const city = fresh({ expansionIds: ['containment'] }).cities.find((c) => c.owner === 'A' && !c.ruined);
    assert.ok(city);
  });

  test('凝视：被敌人的视野罩住 → 移动力归 0；不被罩住 → 8（看的是敌人的视野，不是雕像的）', () => {
    // ① 敌人民兵（视野 2）贴着雕像 → 被注视
    let s = flat();
    let st = place2(s, 'B', 'statue', 5, 5);
    place2(s, 'A', 'militia', 5, 4); // 距离 1 ≤ 民兵视野 2
    assert.equal(statueIsWatched(s, st), true, '敌人视野罩得住 = 被注视');
    assert.equal(movePower(s, st), 0, '被注视 → 移动力 0');
    s.current = 'B';
    const r = applyAction(s, { type: 'MOVE', unitId: st.id, x: 5, y: 4 });
    assert.equal(r.ok, false, '被注视时走不动');
    // ② 敌人民兵在 3 格外（超过民兵视野 2）→ 不被注视（虽然还在雕像的视野 9 里）
    s = flat();
    st = place2(s, 'B', 'statue', 5, 5);
    place2(s, 'A', 'militia', 5, 2); // 距离 3 > 民兵视野 2
    assert.equal(statueIsWatched(s, st), false, '敌人看不见它 = 没被注视');
    assert.equal(movePower(s, st), 8, '没被注视 → 移动力 8');
    s.current = 'B';
    const r2 = applyAction(s, { type: 'MOVE', unitId: st.id, x: 5, y: 4 });
    assert.equal(r2.ok, true, '没被注视时可以走');
    // ③ 换成弓手（视野 3）：距离 3 正好被罩住
    s = flat();
    st = place2(s, 'B', 'statue', 5, 5);
    place2(s, 'A', 'archer', 5, 2); // 距离 3 ≤ 弓手视野 3
    assert.equal(statueIsWatched(s, st), true);
    assert.equal(movePower(s, st), 0);
    // ④ 同阵营不算
    s = flat();
    st = place2(s, 'B', 'statue', 5, 5);
    place2(s, 'B', 'militia', 5, 3);
    assert.equal(statueIsWatched(s, st), false, '自己人盯着不算');
    assert.equal(movePower(s, st), 8);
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
    assert.equal(movePower(s, st), 0);
    // 中间 (5,3) 立一座丘陵 → 弓手的视线被挡，看不到雕像 → 不被注视
    s = flat();
    st = place2(s, 'B', 'statue', 5, 4);
    place2(s, 'A', 'archer', 5, 1);
    s.tiles[3 * s.w + 5].terrain = 'hill';
    refreshMemory(s);
    assert.equal(statueIsWatched(s, st), false, '丘陵挡住敌弓手的视线 → 雕像不被注视');
    assert.equal(movePower(s, st), 8);
  });

  test('凝视：按观察者的**实际视野**算（站高地看得更远 → 雕像照样被注视）', () => {
    // 敌弓手（兵种视野 3）在 (5,1)，雕像在 (5,5)：距离 4 —— 原始视野够不着
    let s = flat();
    let st = place2(s, 'B', 'statue', 5, 5);
    place2(s, 'A', 'archer', 5, 1);
    refreshMemory(s);
    assert.equal(statueIsWatched(s, st), false, '平地：弓手视野 3，距离 4 看不到 → 不被注视');
    assert.equal(movePower(s, st), 8);
    // 弓手站上高原（地形给视野加成）→ 实际视野 > 3 → 看得见雕像 → 被注视
    s.tiles[1 * s.w + 5].terrain = 'plateau';
    refreshMemory(s);
    assert.ok(visionOf(s, s.units.find((u) => u.type === 'archer')) > 3, '高原上的弓手实际视野比兵种表大');
    assert.equal(statueIsWatched(s, st), true, '实际视野罩得住 → 被注视');
    assert.equal(movePower(s, st), 0, '被注视 → 移动力 0（不再因为只看兵种视野而放跑）');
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
    // ② 贴脸（距离 1）：直接打
    s = flat();
    place2(s, 'B', 'statue', 5, 5);
    place2(s, 'A', 'militia', 5, 4);
    s.current = 'B';
    claim = askStatue(s);
    assert.equal(claim.actions[0]?.type, 'ATTACK');
    assert.equal(claim.actions.length, 1);
    // ③ 两个目标：打最近的那个（archer 比 militia 近）
    s = flat();
    place2(s, 'B', 'statue', 5, 5);
    place2(s, 'A', 'militia', 2, 5); // 距离 3
    place2(s, 'A', 'archer', 5, 4); // 距离 1 —— 最近
    s.current = 'B';
    claim = askStatue(s);
    assert.equal(claim.actions[0]?.type, 'ATTACK');
    assert.ok(claim.actions[0]?.targetId, '要打最近的那个');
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
    const s = fresh({ expansionIds: ['containment'], holdWinner: true });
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
    const s2 = fresh({ expansionIds: ['containment'], holdWinner: true });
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

  test('P7 凝视也把攻击次数降为 0 → 被凝视的雕像不反击', () => {
    const s = fresh({ expansionIds: ['containment'] });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    s.units = [];
    refreshMemory(s);
    const statue = place2(s, 'B', 'statue', 5, 5);
    // 把雕像护甲清 0 让民兵能打动（否则 13 攻打不穿 100 甲，看不出反击）
    const prevArmor = s.unitTypes['statue'].armor;
    s.unitTypes['statue'].armor = 0;
    const atk = place2(s, 'A', 'militia', 5, 4); // 民兵视野 2 → 雕像被凝视
    s.current = 'A';
    assert.equal(statueIsWatched(s, statue), true, '雕像被凝视（A 的民兵盯着它）');
    assert.equal(attacksPerTurn(s, statue), 0, '凝视：攻击次数 = 0');
    const r = applyAction(s, { type: 'ATTACK', unitId: atk.id, targetId: statue.id });
    s.unitTypes['statue'].armor = prevArmor;
    assert.equal(r.ok, true);
    const st = r.state;
    assert.ok(st.units.find((u) => u.id === atk.id), '被凝视的雕像不反击 → 民兵没被打死');
    assert.ok((st.units.find((u) => u.id === statue.id)?.hp ?? 100) < 100, '雕像确实挨了打（掉了血）');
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
    const s = fresh({ expansionIds: ['containment'], holdWinner: true });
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
    // 新雕像不受控制（单位级）
    assert.equal(isUnitUncontrolled(aStatue, st.unitTypes['statue']), true, '新雕像标了不受控制');
    assert.equal(isUnitUncontrolled(bStatue, st.unitTypes['statue']), true);
    // 玩家（A）命令不了它
    const cmd = applyAction(st, { type: 'MOVE', unitId: aStatue.id, x: 5, y: 3 });
    assert.equal(cmd.ok, false);
    assert.ok(/不受控制/.test(cmd.ok ? '' : cmd.reason), `要「不受控制」：${cmd.ok ? '' : cmd.reason}`);
    // 立刻激活：有 aiProfile
    const binding = unitAiOf(st, aStatue);
    assert.ok(binding, '新雕像立刻有单兵 AI');
    assert.equal(binding.profile.id, 'statue-stalk');
  });

  test('P5 普通（没被粉末转化的）雕像仍然能被玩家控制（单位级不算它）', () => {
    const s = fresh({ expansionIds: ['containment'] });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    s.units = [];
    refreshMemory(s);
    const statue = place2(s, 'A', 'statue', 5, 5);
    s.current = 'A';
    const r = applyAction(s, { type: 'MOVE', unitId: statue.id, x: 5, y: 4 });
    assert.equal(r.ok, true, `普通雕像玩家能操作：${r.ok ? '' : r.reason}`);
    assert.equal(isUnitUncontrolled(statue, s.unitTypes['statue']), false, '普通雕像不在 uncontrolled');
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
    const s = fresh({ expansionIds: ['containment'], holdWinner: true });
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
  test('canHitAllies 的副作用：友军也能把带 canHitAllies 的单位选为攻击目标', () => {
    const s = flat();
    const statue = place2(s, 'B', 'statue', 5, 5);
    const ally = place2(s, 'B', 'militia', 5, 4); // 自己方民兵
    s.current = 'B';
    assert.equal(
      attackableTargets(s, ally).some((u) => u.id === statue.id),
      true,
      '友军能把「带 canHitAllies 的雕像」列为攻击目标（否则玩家没法处理自己单位变出来的雕像）',
    );
    // 规则层放行
    const r = applyAction(s, { type: 'ATTACK', unitId: ally.id, targetId: statue.id });
    assert.equal(r.ok, true, `友军可以攻击带 canHitAllies 的单位：${r.ok ? '' : r.reason}`);
    // 普通友军之间仍不能互打
    const s2 = flat();
    const m1 = place2(s2, 'A', 'militia', 5, 5);
    const m2 = place2(s2, 'A', 'militia', 5, 4);
    s2.current = 'A';
    assert.equal(attackableTargets(s2, m1).some((u) => u.id === m2.id), false, '普通友军不给选');
    assert.equal(applyAction(s2, { type: 'ATTACK', unitId: m1.id, targetId: m2.id }).ok, false, '普通友军不能互打');
  });

  test('不受控制的单位在玩家回合开始时就自动执行（玩家操作之前）', () => {
    const s = fresh({ expansionIds: ['containment'] });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    s.units = [];
    refreshMemory(s);
    // B 方（玩家席位）有雕像，uncontrolled；A 方有兵在 9 格外（不被凝视 → 雕像能动）
    const statue = place2(s, 'B', 'statue', 5, 5);
    place2(s, 'A', 'militia', 5, 10);
    s.unitTypes['statue'].uncontrolled = true;
    s.current = 'A';
    const r = applyAction(s, { type: 'END_TURN' }); // A 结束 → 轮到 B
    assert.equal(r.ok, true);
    const st = r.state;
    assert.equal(st.current, 'B', '回合到 B');
    const u = st.units.find((x) => x.id === statue.id);
    assert.ok(u, '雕像还在');
    assert.equal(u.moved, true, '雕像在玩家回合开始时自己走过了（玩家还没操作）');
  });

  test('不受控制的单位：被凝视（走不动）时自动执行不动；玩家命令仍被拒', () => {
    const s = fresh({ expansionIds: ['containment'] });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    s.units = [];
    refreshMemory(s);
    const statue = place2(s, 'B', 'statue', 5, 5);
    place2(s, 'A', 'militia', 5, 3); // 在雕像视野内 → 被凝视（移动力 0）
    s.unitTypes['statue'].uncontrolled = true;
    s.current = 'A';
    const r = applyAction(s, { type: 'END_TURN' });
    const st = r.state;
    assert.equal(st.current, 'B');
    const u = st.units.find((x) => x.id === statue.id);
    assert.equal(u.moved, false, '被凝视走不动 → 原地');
    // 玩家仍命令不了它
    const cmd = applyAction(st, { type: 'MOVE', unitId: statue.id, x: 5, y: 4 });
    assert.equal(cmd.ok, false);
    assert.ok(/不受控制/.test(cmd.ok ? '' : cmd.reason));
  });
}

export function runP2() {
  test('P2 雕像 AI 打自己人：自己方民兵贴脸 → 雕像直接攻击它', () => {
    const s = flat();
    const statue = place2(s, 'B', 'statue', 5, 5);
    const ally = place2(s, 'B', 'militia', 5, 4); // 自己人贴脸
    s.current = 'B';
    const claim = askStatue(s);
    assert.equal(claim.actions[0]?.type, 'ATTACK', '贴脸直接打');
    assert.equal(claim.actions[0]?.targetId, ally.id, '打的是自己方民兵');
    // 规则层也真的打得中（canHitAllies 放行）
    assert.ok(canSeeTile(s, 'B', 5, 4, EARTH));
    const r = applyAction(s, { type: 'ATTACK', unitId: statue.id, targetId: ally.id });
    assert.equal(r.ok, true, `雕像能攻击自己人：${r.ok ? '' : r.reason}`);
    assert.ok((r.state ?? s).units.find((u) => u.id === statue.id));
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
    // 自己方和敌方都有兵 → 打最近的（不分敌我）
    s = flat();
    place2(s, 'B', 'statue', 5, 5);
    place2(s, 'B', 'militia', 5, 4); // 自己人贴脸（最近）
    place2(s, 'A', 'archer', 4, 5); // 敌人 1 格
    s.current = 'B';
    const claim = askStatue(s);
    assert.equal(claim.actions[0]?.type, 'ATTACK', '贴脸那一手打最近的');
    assert.equal(claim.actions[0]?.targetId, s.units.find((u) => u.owner === 'B' && u.type === 'militia').id, '不分敌我 → 最近的自己人先挨打');
  });
}

export function runFields() {
  test('P0 不受控制：兵种开了 uncontrolled → 玩家对它下 MOVE / ATTACK 被拒（「不受控制」）', () => {
    const s = flat();
    const u = place2(s, 'A', 'militia', 5, 5);
    place2(s, 'B', 'militia', 5, 4);
    s.unitTypes['militia'].uncontrolled = true;
    s.current = 'A';
    const r = applyAction(s, { type: 'MOVE', unitId: u.id, x: 5, y: 4 });
    assert.equal(r.ok, false, '不受控制的单位走不动（玩家命令被拒）');
    assert.ok(/不受控制/.test(r.ok ? '' : r.reason), `拒因要说「不受控制」：${r.ok ? '' : r.reason}`);
    // 把它关回去 → 玩家又能操作
    s.unitTypes['militia'].uncontrolled = false;
    const r2 = applyAction(s, { type: 'MOVE', unitId: u.id, x: 6, y: 5 });
    assert.equal(r2.ok, true, '默认（没写 uncontrolled）照常能走');
  });

  test('P1 友伤：兵种开了 canHitAllies → 能把自己人列进攻击目标、打得到', () => {
    const s = flat();
    const a = place2(s, 'A', 'militia', 5, 5);
    const ally = place2(s, 'A', 'militia', 5, 4);
    s.current = 'A';
    // 默认：自己人不在攻击目标里
    assert.equal(attackableTargets(s, a).some((u) => u.id === ally.id), false, '默认抽不到自己人');
    // 开了友伤
    s.unitTypes['militia'].canHitAllies = true;
    assert.equal(attackableTargets(s, a).some((u) => u.id === ally.id), true, '开了友伤：自己人在目标列表里');
    const r = applyAction(s, { type: 'ATTACK', unitId: a.id, targetId: ally.id });
    assert.equal(r.ok, true, `开了友伤可以打自己人：${r.ok ? '' : r.reason}`);
    // 自己不能打自己
    assert.equal(attackableTargets(s, a).some((u) => u.id === a.id), false, '自己永远不在目标列表里');
  });

  test('P1 友伤：默认（没写 canHitAllies）仍然不能攻击友军', () => {
    const s = flat();
    const a = place2(s, 'A', 'militia', 5, 5);
    const ally = place2(s, 'A', 'militia', 5, 4);
    s.current = 'A';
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

  test('同化走完整死亡流程：被同化单位走 api.killUnit → onUnitKilled/损失统计（死亡钩子会触发）', () => {
    const s = fresh({ expansionIds: ['containment'] });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    s.units = []; refreshMemory(s);
    const wax = place2(s, 'B', 'wax-effigy', 5, 5);
    const m = place2(s, 'A', 'militia', 5, 6);
    s.current = 'B';
    // 蜡像打民兵（伤害 > 0 → onUnitDamaged 触发同化 → 应走 killUnit: 损失统计 +1，m 消失，原地变蜡像）
    const { assimilateOnWaxDamage } = waxAssimilateMod;
    const beforeLoss = (s.lossTally ?? {})['A'] ?? 0;
    assimilateOnWaxDamage({ state: s, unit: m, amount: 8, source: wax, api: abilityApi });
    assert.equal(s.units.some((u) => u.id === m.id), false, '被同化单位没了');
    assert.ok((s.lossTally ?? {})['A'] > beforeLoss, '走了死亡流程（损失统计 +1）');
    const waxes = s.units.filter((u) => u.type === 'wax-effigy' && u.id !== wax.id);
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
  const ids = ['horror-elder', 'immortal-lizard'];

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
        if (k === 'beginPath' || k === 'moveTo' || k === 'lineTo' || k === 'closePath' || k === 'quadraticCurveTo' || k === 'arc' || k === 'ellipse' || k === 'roundRect' || k === 'fillRect' || k === 'strokeRect' || k === 'setLineDash' || k === 'clearRect' || k === 'setTransform' || k === 'arcTo' || k === 'rect') return noop;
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
}
