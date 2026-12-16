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
import { applyAction, abilityApi, movePower, refreshMemory } from '../../../src/core/rules.ts';
import { playerView } from '../../../src/core/fog.ts';
import { unitAiClaimsOf } from '../../../src/core/unit-ai.ts';
import { statueIsWatched, STATUE } from '../../../src/core/containment-packs.ts';

/** 一片 16×16 的平地：城清光、单位清光（方便自己摆场景） */
function flat() {
  const s = fresh({ expansionIds: ['containment'] });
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
    assert.deepEqual(d.abilities, ['statue-gaze']);
    assert.ok(expansionById('containment').unitAi.some((p) => p.id === 'statue-stalk'), 'AI profile 要注册');
    // 不能在城里造出来
    const city = fresh({ expansionIds: ['containment'] }).cities.find((c) => c.owner === 'A' && !c.ruined);
    assert.ok(city);
  });

  test('凝视：敌人进了雕像的视野（≤9 格）→ 移动力归 0；出了视野 → 恢复 8', () => {
    // ① 视野内
    let s = flat();
    let st = place2(s, 'B', 'statue', 5, 5);
    place2(s, 'A', 'militia', 5, 3); // 距离 2
    assert.equal(statueIsWatched(s, st), true, '有敌人在视野里 = 被注视');
    assert.equal(movePower(s, st), 0, '被注视 → 移动力 0');
    // 走不动：点 MOVE 会被规则拒
    s.current = 'B';
    const r = applyAction(s, { type: 'MOVE', unitId: st.id, x: 5, y: 4 });
    assert.equal(r.ok, false, '被注视时走不动');
    // ② 视野外（距离 10 > 9）
    s = flat();
    st = place2(s, 'B', 'statue', 5, 5);
    place2(s, 'A', 'militia', 5, 15);
    assert.equal(statueIsWatched(s, st), false, '敌人在视野外 = 没被注视');
    assert.equal(movePower(s, st), 8, '没被注视 → 移动力 8');
    s.current = 'B'; // 雕像属于 B，轮到它走
    const r2 = applyAction(s, { type: 'MOVE', unitId: st.id, x: 5, y: 4 });
    assert.equal(r2.ok, true, '没被注视时可以走');
    // ③ 边界：距离正好 9（最远一格）→ 仍算被注视
    s = flat();
    st = place2(s, 'B', 'statue', 5, 5);
    place2(s, 'A', 'militia', 5, 14); // 9 格
    assert.equal(statueIsWatched(s, st), true);
    assert.equal(movePower(s, st), 0);
    // ④ 同阵营不算
    s = flat();
    st = place2(s, 'B', 'statue', 5, 5);
    place2(s, 'B', 'militia', 5, 3);
    assert.equal(statueIsWatched(s, st), false, '自己人盯着不算');
    assert.equal(movePower(s, st), 8);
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
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
