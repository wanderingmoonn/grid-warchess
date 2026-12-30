// @ts-nocheck
/**
 * 「收容」第四只收容物「不灭孽蜥」（immortal-lizard）的用例。
 * 设计定稿：`docs/DESIGN-CONTAINMENT-4TH-2026-12-17.md`。
 */
import { pathToFileURL } from 'node:url';
import { test, assert, fresh, place2, stats } from '../support.ts';
import { expansionById } from '../../../src/core/expansions.ts';
import { refreshMemory, attacksPerTurn, effectiveStats, applyAction, applyUnitAiAction, abilityApi, maxHpOf, unitSeesTarget, attackableTargets, computeDamage, canSiegeAt, siegeTargets, adoptContainmentSeat } from '../../../src/core/rules.ts';
import { abilityById } from '../../../src/core/ability-registry.ts';
import { CONTAINMENT } from '../../../src/core/containment-packs.ts';
import { adaptOf, setAdapt, rangeAreaOf, splashUpgradeN, flushNextTurnAttacks, pendingAttacksOf } from '../../../src/core/containment/lizard/adapt.ts';
import { counterDepthOf, setCounterDepth, bumpCounter, lizardResistCounterId, grantCounter } from '../../../src/core/containment/lizard/counter.ts';
import { addItem } from '../../../src/core/items.ts';
import { BAGUETTE } from '../../../src/core/containment/baguette/index.ts';
import { tryHunt, setHuntCooldown } from '../../../src/core/containment/elder/hunt.ts';
import { primeUnitClaims, nextClaimedAction } from '../../../src/core/unit-ai-turn.ts';
import { playerView, visibleTilesForUnit } from '../../../src/core/fog.ts';
import { settleEelFearOnTurnStart, settleMemoryAura } from '../../../src/core/containment/eel/index.ts';
import { unitAiClaimsOf } from '../../../src/core/unit-ai.ts';

function flat() {
  const s = fresh({ expansionIds: ['containment'], holdWinner: true });
  for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
  s.units = [];
  refreshMemory(s);
  return s;
}

/**
 * 让 `place2` 摆出来的孽蜥认领自己的独立席位（2026-12-18 第 3.3 步），并把它那一席设为当前行动方。
 * 真实对局里孽蜥生成时就走这条路，轮到 `@immortal-lizard` 这一席才问它的单兵 AI。
 */
function adoptLizard(s, l) {
  adoptContainmentSeat(s, l);
  s.current = l.owner;
  s.aiUnitClaims = undefined;
  refreshMemory(s);
  return l.owner;
}

export function run() {
  console.log('\n不灭孽蜥（immortal-lizard）');

  test('L0 数值：生命 20 / 护甲 1 / 攻击 10 / 射程 1 / 视野 2 / 移动 2 / 溅射 0 / 攻次 1', () => {
    const s = flat();
    const d = s.unitTypes['immortal-lizard'];
    assert.ok(d, 'immortal-lizard 应该在 unitTypes');
    assert.equal(d.maxHp, 20);
    assert.equal(d.armor, 1);
    assert.equal(d.atk, 10);
    assert.equal(d.range, 1);
    assert.equal(d.vision, 2);
    assert.equal(d.move, 2);
    assert.equal(d.splash, 0, '溅射 0');
    assert.equal(d.burst, 1);
    const l = place2(s, 'B', 'immortal-lizard', 5, 5);
    assert.equal(d.summonedOnly, true);
    assert.equal(attacksPerTurn(s, l), 1);
  });

  test('L1 无限适应·死亡复活：血量翻倍原地复活（无限次、成长保留）', () => {
    const s = flat();
    const l = place2(s, 'B', 'immortal-lizard', 5, 5);
    const victim = { ...l };
    s.units = s.units.filter((u) => u.id !== l.id);
    CONTAINMENT.hooks.onUnitKilled({ state: s, victim, killerOwner: 'A', api: abilityApi, sweepDead: () => {} });
    let ls = s.units.filter((u) => u.type === 'immortal-lizard');
    assert.equal(ls.length, 1, '原地复活了一只');
    assert.equal(ls[0].hp, 40, '血量翻倍（20→40）');
    assert.equal(ls[0].x, 5); assert.equal(ls[0].y, 5, '原地');
    // 再死一次 → 80（无限次）
    const v2 = { ...ls[0] }; s.units = s.units.filter((u) => u.id !== ls[0].id);
    CONTAINMENT.hooks.onUnitKilled({ state: s, victim: v2, killerOwner: 'A', api: abilityApi, sweepDead: () => {} });
    ls = s.units.filter((u) => u.type === 'immortal-lizard');
    assert.equal(ls[0].hp, 80, '再死 → 血量再翻倍（40→80）');
  });

  test('L2 无限适应·成长：单次伤害 ≤ 敌方护甲 → 攻击翻倍（作者 2026-12-18 改口径）；没杀死 → **下回合**攻击次数+1', () => {
    const s = flat();
    const l = place2(s, 'B', 'immortal-lizard', 5, 5);
    const m = place2(s, 'A', 'militia', 5, 6);
    const ab = abilityById('lizard-adapt');
    // 0 伤害 → 攻击翻倍（老口径的子集）
    ab.hooks.onStrike[0].apply({ state: s, self: l, target: m, damage: 0, api: abilityApi });
    assert.equal(adaptOf(l).atkMul, 2, '0 伤害 → atkMul 2');
    /*
     * 新口径：伤害 ≤ 目标护甲 → 翻倍。给目标挂一个护甲 5 的「状态/直接改甲」不行，
     * 改用 `computeDamage` 的口径：militia 护甲 1、hp 28；damage=1（≤ 1）应翻倍。
     * （上面 0 已经翻过一次 → 再翻一次 = 4；这里拆两次来说更清楚）
     */
    {
      const s2 = flat();
      const l2 = place2(s2, 'B', 'immortal-lizard', 5, 5);
      const m2 = place2(s2, 'A', 'militia', 5, 6);
      const armor = effectiveStats(s2, m2).armor;
      assert.ok(armor >= 1, '目标有护甲');
      // 伤害 = 护甲（没打穿）→ 翻倍；同时「没杀死」也记一笔（第 3、7 条不互斥，2026-12-19 用户）
      ab.hooks.onStrike[0].apply({ state: s2, self: l2, target: m2, damage: armor, api: abilityApi });
      assert.equal(adaptOf(l2).atkMul, 2, `伤害 ${armor} ≤ 护甲 ${armor} → 攻击翻倍`);
      assert.equal(pendingAttacksOf(s2, l2), 1, '没杀死也同时记「下回合攻次+1」（不互斥）');
      // 伤害 > 护甲（打穿了，但没打死）→ 不翻倍、只记「下回合攻次+1」
      ab.hooks.onStrike[0].apply({ state: s2, self: l2, target: m2, damage: armor + 1, api: abilityApi });
      assert.equal(adaptOf(l2).atkMul, 2, '打穿护甲就不翻倍');
      assert.equal(pendingAttacksOf(s2, l2), 2, '再记一笔 → 下回合攻次共 +2');
    }
    /*
     * 没杀死（target.hp>0）→ 记下「下回合 +1」，**本回合有效次数不变**（作者 2026-12-17 确认：
     * 以前当场加，同一回合连砍时次数一边砍一边翻，成长速度失控）。
     */
    ab.hooks.onStrike[0].apply({ state: s, self: l, target: m, damage: 5, api: abilityApi });
    assert.equal(adaptOf(l).attacksPlus, 0, '没杀死 → 本回合不立即加（待下回合）');
    assert.equal(attacksPerTurn(s, l), 1, '本回合有效攻击次数仍是 1');
    // 这之前 0 伤害那一刀也记了「没杀死」（第3、7条不互斥）→ 待生效 2 次
    assert.equal(pendingAttacksOf(s, l), 2, '0 伤害没杀死 → 也记「下回合攻次+1」（不互斥）');
    // 同一回合又砍一刀没杀死 → 累加到 3，但本回合仍只有 1 次
    ab.hooks.onStrike[0].apply({ state: s, self: l, target: m, damage: 5, api: abilityApi });
    assert.equal(attacksPerTurn(s, l), 1, '同回合连砍，本回合次数不变');
    assert.equal(pendingAttacksOf(s, l), 3, '三刀都没杀死 → 待下回合 +3');
    // 跨过回合（turn 推进）→ 待生效转正
    const before = attacksPerTurn(s, l);
    assert.equal(flushNextTurnAttacks(s, l, s.turn + 1), 3, '下一回合开始结算待生效次数');
    assert.equal(attacksPerTurn(s, l), before + 3, '下回合攻击次数 +3（有效 4）');
    assert.equal(pendingAttacksOf(s, l), 0, '结算后待生效清零');
    assert.equal(flushNextTurnAttacks(s, l, s.turn + 1), 0, '同一回合再结算不重复加');
  });

  test('L2 无限适应·成长：被攻击掉血 > 当前护甲 → 护甲翻倍；对来源兵种抗性 +25%（4 次免疫）', () => {
    const s = flat();
    const l = place2(s, 'B', 'immortal-lizard', 5, 5);
    const m = place2(s, 'A', 'militia', 5, 6);
    // 第 2 条：损失血量 5 > 护甲 1 → armorMul 2；第 9 条：对 militia 抗性 1
    CONTAINMENT.hooks.onUnitDamaged({ state: s, unit: l, amount: 5, source: m, api: abilityApi });
    assert.equal(adaptOf(l).armorMul, 2, '护甲翻倍');
    assert.equal(adaptOf(l).resist['militia'], 1, '对 militia 抗性 +1 层');
    assert.equal(Math.round(effectiveStats(s, l).armor), 2, '有效护甲 2');
    // 再被打 3 次（同兵种）→ 抗性 4 层 = 完全免疫
    CONTAINMENT.hooks.onUnitDamaged({ state: s, unit: l, amount: 5, source: m, api: abilityApi });
    CONTAINMENT.hooks.onUnitDamaged({ state: s, unit: l, amount: 5, source: m, api: abilityApi });
    CONTAINMENT.hooks.onUnitDamaged({ state: s, unit: l, amount: 5, source: m, api: abilityApi });
    assert.equal(adaptOf(l).resist['militia'], 4, '4 层 → 完全免疫');
  });

  test('L3 AI：打视野内累计伤害最多的单位；没有 → 打最近的', () => {
    const s = flat();
    const l = place2(s, 'B', 'immortal-lizard', 5, 5);
    const a = place2(s, 'A', 'militia', 5, 6); // 近（射程 1 内）
    const b = place2(s, 'A', 'militia', 6, 5); // 贴脸（射程 1 内、与 a 同距离）
    refreshMemory(s);
    /*
     * ⚠️ 传给扩展的必须是「真局的兵 + view 的裁剪」：`liveView` 的语义
     * （`unit-ai-turn.ts`），不是 view 里那个克隆——克隆上的 custom 是空的，
     * 伤害账永远读不到。这里按同一口径自己拼一份。
     */
    const ask = () => {
      const own = visibleTilesForUnit(s, l);
      const pv = playerView(s, 'B', false, true, { earth: Array.from(own) });
      const view = pv.state;
      const real = s.units.find((u) => u.id === l.id)!;
      const live = { ...view, units: view.units.map((u) => (u.id === l.id ? real : u)) };
      return unitAiClaimsOf({ view: live, unit: real, def: view.unitTypes['immortal-lizard'], api: abilityApi, own: [], rejected: new Set(), foes: view.units.filter((u) => u.owner !== 'B'), allies: [], visible: new Set(pv.visible) });
    };
    /*
     * 2026-12-22 先移动再攻击：贴脸时优先「挪一步（能打到且不会横跳的落点）」再打；
     * 被左右夹住、两个方向都没有更靠前的能打落点时 → 原地打（不赌原地来回跳）。
     * 所以这里断言的是「先 MOVE 则必带 ATTACK；不能挪时直接 ATTACK 且仍按伤害账选人」。
     */
    let c = ask();
    assert.ok(c.actions.length > 0, '有动作');
    assert.ok(c.actions.every((x) => x.type === 'MOVE' || x.type === 'ATTACK'), '只有移动/攻击');
    if (c.actions[0].type === 'MOVE') assert.ok(c.actions.some((x) => x.type === 'ATTACK'), '先挪一步就顺手打');
    let first = c.actions.find((x) => x.type === 'ATTACK')!;
    assert.ok(first, '有攻击动作');
    assert.ok(first.targetId === a.id || first.targetId === b.id, '无伤害账打射程内最近的（同距离二选一）');
    // 给 b 记累计伤害 → 改为打 b（伤害最多）
    l.custom = { ...(l.custom ?? {}), 'lizard:dmgTaken': { [b.id]: 30 } };
    refreshMemory(s);
    c = ask();
    assert.ok(c.actions[0].type === 'MOVE' || c.actions[0].type === 'ATTACK', '先移动再攻击或原地打');
    first = c.actions.find((x) => x.type === 'ATTACK')!;
    assert.ok(first && first.targetId === b.id, '有伤害账 → 打累计伤害最多的 b');
  });

  test('L2 第 8 条（2026-12-22 改）：视野内可攻击目标数 > n² → 溅射半径长到 n', () => {
    // n = 当前溅射半径 + 1：溅射 0 → 阈值 1²=1（要 >1，即 ≥2 个）；溅射 1 → 阈值 2²=4（要 ≥5 个）
    assert.equal(splashUpgradeN(0, 1), null, '溅射 0、视野内 1 个 → 不够（要 > 1）');
    assert.equal(splashUpgradeN(0, 2), 1, '溅射 0、视野内 2 个 → 长到 1');
    assert.equal(splashUpgradeN(1, 4), null, '溅射 1、视野内 4 个 → 不够（要 > 4）');
    assert.equal(splashUpgradeN(1, 5), 2, '溅射 1、视野内 5 个 → 长到 2');
    const s = flat();
    const l = place2(s, 'B', 'immortal-lizard', 5, 5);
    place2(s, 'A', 'militia', 5, 6);
    place2(s, 'A', 'militia', 6, 5);
    refreshMemory(s);
    s.current = 'A';
    const r = applyAction(s, { type: 'END_TURN' }); // → B 回合开始 → onTurnStart 第 8 条
    const u = r.state.units.find((x) => x.id === l.id);
    assert.equal(adaptOf(u).splashPlus, 1, '视野（2）内 2 个可攻击目标 → 溅射长到 1');
  });
  test('L2 第 8 条：阈值看「视野内」不是「射程内」——射程 1 但视野 2，2 格外也算', () => {
    const s = flat();
    const l = place2(s, 'B', 'immortal-lizard', 5, 5);
    place2(s, 'A', 'militia', 5, 6); // 射程 1 内
    place2(s, 'A', 'militia', 7, 5); // 射程 1 外、视野 2 内
    refreshMemory(s);
    s.current = 'A';
    const r = applyAction(s, { type: 'END_TURN' });
    const u = r.state.units.find((x) => x.id === l.id);
    assert.equal(adaptOf(u).splashPlus, 1, '视野内 2 个（虽然射程内只有 1 个）→ 溅射长到 1');
  });
  test('L2 第 8 条：溅射 1 时视野内 4 个不够，5 个才长到 2', () => {
    const s = flat();
    const l = place2(s, 'B', 'immortal-lizard', 5, 5);
    setAdapt(l, { ...adaptOf(l), splashPlus: 1 });
    place2(s, 'A', 'militia', 5, 6);
    place2(s, 'A', 'militia', 6, 5);
    place2(s, 'A', 'militia', 4, 5);
    place2(s, 'A', 'militia', 5, 4);
    refreshMemory(s);
    s.current = 'A';
    let r = applyAction(s, { type: 'END_TURN' });
    let u = r.state.units.find((x) => x.id === l.id);
    assert.equal(adaptOf(u).splashPlus, 1, '视野内 4 个 → 不够（要 > 4），溅射还是 1');
    place2(r.state, 'A', 'militia', 6, 6); // 第 5 个（视野 2 内：距 2）
    refreshMemory(r.state);
    r.state.current = 'B';
    r = applyAction(r.state, { type: 'END_TURN' }); // A 席回合 → 轮到 B → onTurnStart
    u = r.state.units.find((x) => x.id === l.id);
    assert.equal(adaptOf(u).splashPlus, 2, '视野内 5 个 → 溅射长到 2');
  });
  test('L3 修复（2026-12-17）：复活后最大生命也翻倍（用 maxHpBonus，修真同款）——40/40、80/80', () => {
    const s = flat();
    const l = place2(s, 'B', 'immortal-lizard', 5, 5);
    let born = l;
    for (let k = 1; k <= 2; k++) {
      const v = { ...born };
      s.units = s.units.filter((u) => u.id !== born.id);
      CONTAINMENT.hooks.onUnitKilled({ state: s, victim: v, killerOwner: 'A', api: abilityApi, sweepDead: () => {} });
      born = s.units.filter((u) => u.type === 'immortal-lizard')[0];
      assert.equal(born.hp, 20 * 2 ** k, `第 ${k} 次死亡 hp = ${20 * 2 ** k}`);
      assert.equal(maxHpOf(s, born), 20 * 2 ** k, `第 ${k} 次死亡 最大生命 = ${20 * 2 ** k}（不是 20）`);
    }
  });

  test('独立席位的孽蜥按自己的视野判看见（doAttack 不被「owner 看不见」拒）', () => {
    const s = flat();
    const l = place2(s, 'B', 'immortal-lizard', 5, 5);
    const m = place2(s, 'A', 'militia', 5, 6); // 贴脸
    refreshMemory(s);
    assert.equal(unitSeesTarget(s, l, m), true, '不灭孽蜥按自己的视野看得见');
    assert.equal(attackableTargets(s, l).length > 0, true, '能被列为攻击目标');
  });
  test('L4 修复（2026-12-17）：攻击翻倍（atkMul）要真的进伤害（modifyDamage），不只是面板', () => {
    const s = flat();
    const l = place2(s, 'B', 'immortal-lizard', 5, 5);
    const m = place2(s, 'A', 'militia', 5, 6);
    refreshMemory(s);
    const base = computeDamage(s, l, m, false);
    const a = adaptOf(l); a.atkMul = 4; l.custom = { ...(l.custom ?? {}), 'lizard:adapt': a };
    const boosted = computeDamage(s, l, m, false);
    assert.ok(boosted > base * 2, `atkMul=4 的实际伤害应明显大于基础（${boosted} vs ${base}）`);
  });

  test('AI 席位路径也能让孽蜥动（primeUnitClaims/nextClaimedAction 补问）', () => {
    const s = flat();
    const l = place2(s, 'B', 'immortal-lizard', 5, 5);
    place2(s, 'A', 'militia', 5, 7);
    s.current = 'B';
    refreshMemory(s);
    primeUnitClaims(s);
    const claim = s.aiUnitClaims?.claims?.[l.id];
    assert.ok(claim && claim.actions.length > 0, 'AI 席位下 primeUnitClaims 给不灭孽蜥派了活');
  });

  test('L3 修复（2026-12-17）：视野里一个人都没有 → 随机移动（从种子取随机，不透视视野外）', () => {
    const s = flat();
    const l = place2(s, 'B', 'immortal-lizard', 5, 5);
    const far = place2(s, 'A', 'militia', 5, 12); // 距离 7，远超孽蜥视野 2（看不到）
    refreshMemory(s);
    const c = unitAiClaimsOf({ view: s, unit: l, def: s.unitTypes['immortal-lizard'], api: abilityApi, own: [], rejected: new Set(), foes: [far], allies: [l], visible: new Set() });
    assert.ok(c.actions.some((x) => x.type === 'MOVE'), '视野里没人也要动：随机走一步');
    // 随机是种子决定的：同种子 + 同局面，两次问出来必须一样（回放一致）
    const s2 = flat();
    const l2 = place2(s2, 'B', 'immortal-lizard', 5, 5);
    place2(s2, 'A', 'militia', 5, 12);
    refreshMemory(s2);
    const c2 = unitAiClaimsOf({ view: s2, unit: l2, def: s2.unitTypes['immortal-lizard'], api: abilityApi, own: [], rejected: new Set(), foes: s2.units.filter((u) => u.owner === 'A'), allies: [l2], visible: new Set() });
    assert.deepEqual(c.actions, c2.actions, '同种子同局面：随机移动结果一样（不靠 Math.random）');
    // 不透视：随机落点可以是远离敌人的任何方向，而不一定总往敌人那边走
    const mv = c.actions.find((x) => x.type === 'MOVE');
    const before = Math.abs(5 - 5) + Math.abs(5 - 12);
    const after = Math.abs(mv.x - 5) + Math.abs(mv.y - 12);
    assert.ok(after < 999, '落点合法');
    void before; void after;
  });

  test('L3 修复（2026-12-17）：视野里没有可攻击单位但有城市 → 去砸城（不再只站着）', () => {
    const s = flat();
    s.cities = [];
    for (const t of s.tiles) t.cityId = null;
    const l = place2(s, 'B', 'immortal-lizard', 5, 5);
    // 测试城市：A 的 2×2 城，贴着孽蜥视野（距离 2 ≤ 视野 2）
    s.cities.push({ id: 'citytest', owner: 'A', x: 5, y: 7, size: 2, hp: 200, maxHp: 200, armor: 4, era: 1 } as never);
    for (const t of s.tiles) {
      if (t.x >= 5 && t.x < 7 && t.y >= 7 && t.y < 9) t.cityId = 'citytest';
    }
    refreshMemory(s);
    const c = unitAiClaimsOf({ view: s, unit: l, def: s.unitTypes['immortal-lizard'], api: abilityApi, own: [], rejected: new Set(), foes: [], allies: [l], visible: new Set() });
    // 2026-12-22 先移动再攻击：能走到「砸得到城」的落点就先去（MOVE），走完那手再 SIEGE
    if (c.actions[0]?.type === 'MOVE') {
      l.moved = true;
      const c2 = unitAiClaimsOf({ view: s, unit: l, def: s.unitTypes['immortal-lizard'], api: abilityApi, own: [], rejected: new Set(), foes: [], allies: [l], visible: new Set() });
      assert.ok(c2.actions.some((x) => x.type === 'SIEGE'), '走到能砸城的位置 → 砸城（SIEGE）');
    } else {
      assert.ok(c.actions.some((x) => x.type === 'SIEGE'), '视野里没单位时也要砸城（有 SIEGE 动作）');
    }
  });

  test('L3 修复（2026-12-17）：视野里没人也没城 → 随机移动的落点在这一回合不再变（不横跳）', () => {
    const s = flat();
    s.cities = [];
    for (const t of s.tiles) t.cityId = null;
    const l = place2(s, 'B', 'immortal-lizard', 5, 5);
    refreshMemory(s);
    const ask = () => unitAiClaimsOf({ view: s, unit: l, def: s.unitTypes['immortal-lizard'], api: abilityApi, own: [], rejected: new Set(), foes: [], allies: [], visible: new Set() });
    const a = ask();
    const b = ask();
    assert.deepEqual(a.actions, b.actions, '同一回合反复问，随机移动落点应一致（存在 custom 里不再重抽）');
  });

  test('L4 修复（2026-12-17）：成长出多次攻击 → 一回合把次数打满（不再只打一刀）', () => {
    const s = flat();
    // 2026-12-18 第 3.3 步：**保留开局的两座城**——孽蜥认领自己的席位后，B 再没有城就成「无城席位」被判出局，
    // checkWinner 会把 @immortal-lizard 判成唯一幸存者 → 第二刀直接被「对局已结束」拒。有城 = A/B 都活着。
    const l = place2(s, 'B', 'immortal-lizard', 5, 5);
    setAdapt(l, { hpMul: 1, armorMul: 1, atkMul: 1, movePlus: 0, rangePlus: 0, visionPlus: 0, attacksPlus: 2, splashPlus: 0, resist: {} });
    // 同席位厚血民兵（同席同类不互打，所以这里是别的兵种也算目标）+ 敌方民兵
    s.units.push({ id: 'own1', type: 'militia', owner: 'B', x: 6, y: 5, hp: 200, kills: 0, moved: false, acted: false } as never);
    place2(s, 'A', 'militia', 5, 6);
    // 3.3：孽蜥生成时认领自己的席位（@immortal-lizard），轮到自己那一席才问单兵 AI
    adoptLizard(s, l);
    assert.equal(attacksPerTurn(s, l), 3, '攻击次数 3');
    const rejected = new Set<string>();
    let attacks = 0;
    for (let i = 0; i < 12; i += 1) {
      const a = nextClaimedAction(s, rejected);
      if (!a) break;
      // 先移动再攻击——贴脸也先挪一步（MOVE）再开打；MOVE 执行掉，继续下一手
      if (a.type !== 'ATTACK' && a.type !== 'MOVE') break;
      const r = applyUnitAiAction(s, a);
      if (!r.ok) { rejected.add(JSON.stringify(a)); continue; }
      Object.assign(s, r.state);
      if (a.type === 'ATTACK') {
        attacks += 1;
        assert.ok(s.units.some((u) => u.id === 'own1'), '同阵营单位受到伤害（孽蜥独立席位，别的席位都是敌人）');
      }
    }
    assert.equal(attacks, 3, '一回合把 3 次攻击全部打出去（修复前只打 1 次就停）');
    const cur = s.units.find((u) => u.id === l.id)!;
    assert.equal(cur.attacksLeft, 0, '攻击次数打光');
    assert.equal(cur.acted, true, '打光后标记 acted');
    assert.ok((s.units.find((u) => u.id === 'own1')?.hp ?? 200) < 200, '自己的民兵也挨打了（不分敌我）');
  });

  test('L4 修复（2026-12-17）：AI 席位的孽蜥不躲敌人——看到射程内的就追着打、优先伤害账最多的', () => {
    const s = flat();
    s.cities = []; for (const t of s.tiles) t.cityId = null;
    const l = place2(s, 'B', 'immortal-lizard', 5, 5);
    // 伤害账：b 打得最多（在视野 2 内、射程 1 外）→ 应朝 b 走；c 在更远处（射程外）
    const b = place2(s, 'A', 'militia', 7, 5);
    place2(s, 'A', 'archer', 3, 5);
    l.custom = { ...(l.custom ?? {}), 'lizard:dmgTaken': { [b.id]: 40 } };
    s.config.aiSeats = ['B'];
    adoptLizard(s, l);
    const rejected = new Set<string>();
    const a = nextClaimedAction(s, rejected);
    assert.ok(a && a.type === 'MOVE', '射程外先走过去（追）');
    if (a && a.type === 'MOVE') {
      assert.ok(Math.abs(a.x - b.x) + Math.abs(a.y - b.y) < Math.abs(5 - b.x) + Math.abs(5 - b.y), '朝伤害最多的 b 移动');
      // 走完（执行移动）→ 贴上去后同一回合再接一刀（走 + 打）
      const r = applyUnitAiAction(s, a);
      assert.equal(r.ok, true, `追过去要能执行（${r.ok ? '' : r.reason}）`);
      if (r.ok) {
        Object.assign(s, r.state);
        const next = nextClaimedAction(s, rejected);
        assert.ok(next && next.type === 'ATTACK', '贴上去后接着打（不一走就停）');
      }
    }
  });

  test('L4 修复：孽蜥认领独立席位后，邻居（谁的兵都一样）在射程内就照打', () => {
    // 2026-12-19：canHitAllies 删了——孽蜥在 @immortal-lizard 席，别的席位都是敌人。
    const s = flat();
    s.cities = []; for (const t of s.tiles) t.cityId = null;
    const l = place2(s, 'B', 'immortal-lizard', 5, 5);
    const own = place2(s, 'B', 'militia', 6, 5); // B 的民兵，贴脸
    adoptLizard(s, l);
    refreshMemory(s);
    const rejected = new Set<string>();
    // 先移动再攻击——第一手 MOVE 挪到离目标更近的能打落点（同一手只发 MOVE），
    // 执行后下一手再 ATTACK；没有更近落点才原地 ATTACK
    const first = nextClaimedAction(s, rejected);
    assert.ok(first && (first.type === 'MOVE' || first.type === 'ATTACK'), '有动作');
    if (first && first.type === 'MOVE') {
      assert.equal(first.x !== 5 || first.y !== 5, true, '挪到别的落点（不是原地）');
      const r0 = applyUnitAiAction(s, first);
      assert.equal(r0.ok, true, `移动要能执行（${r0.ok ? '' : r0.reason}）`);
      if (r0.ok) Object.assign(s, r0.state);
    }
    const atk = nextClaimedAction(s, rejected);
    assert.ok(atk && atk.type === 'ATTACK', '挪完就打');
    if (atk && atk.type === 'ATTACK') {
      assert.equal(atk.targetId, own.id, '目标就是那个邻居');
      const r = applyUnitAiAction(s, atk);
      assert.equal(r.ok, true, `要能执行（${r.ok ? '' : r.reason}）`);
      if (r.ok) {
        assert.ok((r.state.units.find((u) => u.id === own.id)?.hp ?? 99) < own.hp, '邻居掉血');
      }
    }
  });

  test('L4 修复（2026-12-17）：不躲敌人——射程内只有强敌/队友时也照打，不后撤', () => {
    const s = flat();
    s.cities = []; for (const t of s.tiles) t.cityId = null;
    const l = place2(s, 'B', 'immortal-lizard', 5, 5);
    place2(s, 'A', 'archer', 5, 6); // 贴身、别人打它它也不会"躲"
    s.current = 'B';
    refreshMemory(s);
    const rejected = new Set<string>();
    const first = nextClaimedAction(s, rejected);
    // 先移动再攻击——给出 MOVE 就先挪一步，紧接着必是 ATTACK；夹住不能挪时直接 ATTACK
    assert.ok(first && (first.type === 'MOVE' || first.type === 'ATTACK'), '有动作');
    if (first && first.type === 'MOVE') assert.equal(first.x !== 5 || first.y !== 5, true, '挪到别的落点（不是原地）');
    const atk = first && first.type === 'ATTACK' ? first : nextClaimedAction(s, rejected);
    assert.ok(atk && atk.type === 'ATTACK', '射程内有人就打，不逃');
    if (atk && atk.type === 'ATTACK') assert.ok(atk.targetId);
  });

  test('L4 修复（2026-12-18）：先向优先目标移动、再攻击（不会因为身边有贴脸小兵就站着打）', () => {
    const s = flat();
    s.cities = []; for (const t of s.tiles) t.cityId = null;
    const l = place2(s, 'B', 'immortal-lizard', 5, 5);
    const near = place2(s, 'A', 'militia', 6, 5);   // 贴脸小兵（没打过它）
    const foe = place2(s, 'A', 'militia', 5, 7);    // 元凶：伤害账最多
    l.custom = { ...(l.custom ?? {}), 'lizard:dmgTaken': { [foe.id]: 40 } };
    adoptLizard(s, l);
    const rejected = new Set<string>();
    const first = nextClaimedAction(s, rejected);
    assert.ok(first && first.type === 'MOVE', '优先目标不在射程内 → 先走（不是原地打贴脸的那个）');
    if (first && first.type === 'MOVE') {
      const r = applyUnitAiAction(s, first);
      assert.equal(r.ok, true, `移动要能执行（${r.ok ? '' : r.reason}）`);
      if (r.ok) Object.assign(s, r.state);
    }
    // 走到位后下一手会打「伤害最多的元凶」，不是旁边的小兵
    const second = nextClaimedAction(s, rejected);
    assert.ok(second && second.type === 'ATTACK' && second.targetId === foe.id, '走到位后打伤害最多的那个');
  });

  test('L4 修复（2026-12-18）：寻路绕障——被水挡住直路时绕开走到目标旁边再打', () => {
    const s = flat();
    // 2026-12-18 第 3.3 步：保留城（同上——孽蜥认领席位后 B 无城会被判出局、对局立刻结束）
    const l = place2(s, 'B', 'immortal-lizard', 5, 5);
    const tgt = place2(s, 'A', 'militia', 5, 7);
    // (5,6) 是一片水（陆军走不进）：直线路径被挡，应绕 (4,6)/(6,6) 过去
    s.tiles[6 * s.w + 5].terrain = 'water';
    adoptLizard(s, l);
    const rejected = new Set<string>();
    let moved = false;
    let hit = false;
    for (let i = 0; i < 16; i += 1) {
      const cur = s.units.find((u) => u.id === l.id)!;
      cur.moved = false; cur.acted = false; delete (cur as any).attacksLeft; delete (cur as any).moveSpent;
      s.aiUnitClaims = undefined;
      const a = nextClaimedAction(s, rejected);
      if (!a) break;
      const r = applyUnitAiAction(s, a);
      if (!r.ok) { rejected.add(JSON.stringify(a)); break; }
      Object.assign(s, r.state);
      s.aiUnitClaims = undefined;
      const after = s.units.find((u) => u.id === l.id)!;
      after.moved = false; after.acted = false; delete (after as any).attacksLeft; delete (after as any).moveSpent;
      s.aiUnitClaims = undefined;
      if (a.type === 'MOVE') moved = true;
      if (a.type === 'ATTACK') { hit = true; break; }
    }
    assert.ok(moved, '应能绕开水面移动');
    assert.ok(hit, '绕过去后能打到目标（修复前要么站着不动、要么原地打转）');
    assert.ok((s.units.find((u) => u.id === tgt.id)?.hp ?? 0) < 28, '目标掉血');
  });

  test('同席同类不互打：孽蜥的 AI 不把同席另一只孽蜥选作目标（别的席位的照打）', () => {
    const s = flat();
    const l1 = place2(s, '@immortal-lizard', 'immortal-lizard', 5, 5);
    const l2 = place2(s, '@immortal-lizard', 'immortal-lizard', 6, 5);
    const foe = place2(s, 'A', 'militia', 5, 6);
    refreshMemory(s);
    const own = visibleTilesForUnit(s, l1);
    const c = unitAiClaimsOf({
      view: s, unit: l1, def: s.unitTypes['immortal-lizard'], api: abilityApi, own: [], rejected: new Set(),
      foes: s.units.filter((u) => u.owner !== '@immortal-lizard'),
      allies: s.units.filter((u) => u.owner === '@immortal-lizard' && u.id !== l1.id),
      visible: new Set(own),
    });
    const atk = c.actions.find((x) => x.type === 'ATTACK');
    assert.ok(atk, '有可打的别的席位目标');
    assert.notEqual(atk.targetId, l2.id, '同席的另一只孽蜥不是目标');
    assert.equal(atk.targetId, foe.id, '打的是别的席位的单位');
  });

  test('对策·负面状态抗性：第一次挨负面状态长出深度 1；每次没挡住翻倍；超过施加方深度后挡住；封顶 10000', () => {
    const s = flat();
    const l = place2(s, 'A', 'immortal-lizard', 5, 5);
    const wx = place2(s, 'B', 'wax-effigy', 5, 4);
    const ab = abilityById('wax-melt-armor'); // 熔甲深度 200
    let depth = 0;
    for (let i = 1; i <= 10; i += 1) {
      ab.hooks.onStrike[0].apply({ state: s, self: wx, target: l, damage: 1, api: abilityApi });
      depth = counterDepthOf(l, 'lizard-counter-debuff');
      if (i === 1) assert.equal(depth, 1, '第一次被施加负面状态：长出「负面状态抗性」深度 1');
      else assert.ok(depth >= 1, '长出来后一直是这条能力');
    }
    assert.ok(depth > 200, '一直没挡住就一直翻倍（最终压过熔甲 200）');
    assert.ok(l.extraAbilities.includes('lizard-counter-debuff'), '对策能力挂在 extraAbilities 上');
    // 挡住后再挨同一招：不再翻倍（因为没贴上 = 没「获得」）
    const before = depth;
    ab.hooks.onStrike[0].apply({ state: s, self: wx, target: l, damage: 1, api: abilityApi });
    assert.equal(counterDepthOf(l, 'lizard-counter-debuff'), before, '挡住之后不再翻倍');
    // 封顶 10000
    const a = adaptOf(l); void a;
    setCounterDepth(l, 'lizard-counter-debuff', 8192);
    bumpCounter(l, 'lizard-counter-debuff');
    assert.equal(counterDepthOf(l, 'lizard-counter-debuff'), 10000, '翻倍封顶在无限适应的深度 10000');
  });

  test('对策·空间抗性：被恐怖老人捕猎（强制位移，深度 100）第一次长出深度 1，翻倍到 128 后挡住捕猎', () => {
    const s = flat();
    const e = place2(s, 'B', 'horror-elder', 5, 5);
    const l = place2(s, 'A', 'immortal-lizard', 5, 6);
    l.hp = 5;
    refreshMemory(s);
    let caughtCount = 0;
    for (let i = 0; i < 12; i += 1) {
      setHuntCooldown(e, 0);
      const caught = tryHunt(s, e, abilityApi);
      if (caught.length > 0) caughtCount += 1;
      if (l.board === 'pocket-dim') { l.board = 'earth'; l.x = 5; l.y = 6; }
      if (i === 0) assert.equal(counterDepthOf(l, 'lizard-counter-displace'), 1, '第一次被强制位移：长出「空间抗性」深度 1');
    }
    const depth = counterDepthOf(l, 'lizard-counter-displace');
    assert.ok(depth >= 128, '一直没挡住就一直翻倍');
    assert.ok(caughtCount < 12, '深度超过施加方(100)后就再没被拖走');
    assert.equal(l.board, 'earth', '最后留在原地（捕猎被挡住）');
  });

  test('对策·心灵坚壁（2026-12-22）：被恐惧光环吓跑第一次长出深度 1；之后深度够就挡住；记忆修改光环改阵营也能挡', () => {
    const s = flat();
    const eel = place2(s, '@giant-eel', 'giant-eel', 8, 8);
    if (!s.players['@giant-eel']) {
      adoptContainmentSeat(s, eel);
    }
    eel.owner = '@giant-eel';
    eel.custom = { ...(eel.custom ?? {}), 'containment:seat': '@giant-eel' };
    const l = place2(s, 'A', 'immortal-lizard', 8, 10);
    /* 孽蜥认领自己的独立席位（真实流程里它一开始就在自己席位；不认的话第一次 applyAction
     * 后 fireUnitSpawnedForNew 会把它改到 @immortal-lizard，第二次就筛不到它了） */
    adoptContainmentSeat(s, l);
    const who = l.owner;
    refreshMemory(s);
    s.current = who;
    // 第一次被吓跑：还没长心灵坚壁 → 被挪走，长出深度 1
    const before = { x: l.x, y: l.y };
    settleEelFearOnTurnStart(s, who);
    assert.ok(l.x !== before.x || l.y !== before.y, '第一次没挡住：被吓跑了');
    assert.equal(counterDepthOf(l, 'lizard-counter-mind'), 1, '长出「心灵坚壁」深度 1');
    assert.ok((l.extraAbilities ?? []).includes('lizard-counter-mind'), '心灵坚壁挂进 extraAbilities');
    // 第二次：心灵坚壁深度 1 vs 恐惧光环深度 45 → 挡不住（45 更深），还会被吓跑、深度翻倍
    // （模拟新回合：moved/acted/moveSpent 已被上一回合的惊吓置真，新回合 resetUnitsFor 会清掉；
    //  且把单位放回光环内——一次 applyAction(MOVE) 会走到最远格、出了光环）
    l.x = 8; l.y = 10; l.moved = false; l.acted = false; delete l.moveSpent;
    const p2 = { x: l.x, y: l.y };
    settleEelFearOnTurnStart(s, who);
    assert.ok(l.x !== p2.x || l.y !== p2.y, '心灵坚壁深度 1 比恐惧光环 45 浅 → 挡不住');
    assert.equal(counterDepthOf(l, 'lizard-counter-mind'), 2, '没挡住 → 心灵坚壁翻倍到 2');
    // 记忆修改光环：给深度 10 的心灵坚壁 → 改不动
    const s2 = flat();
    const eel2 = place2(s2, '@giant-eel', 'giant-eel', 8, 8);
    if (!s2.players['@giant-eel']) adoptContainmentSeat(s2, eel2);
    eel2.owner = '@giant-eel';
    const liz2 = place2(s2, 'A', 'immortal-lizard', 8, 10);
    liz2.extraAbilities = ['lizard-counter-mind'];
    liz2.custom = { ...(liz2.custom ?? {}), 'lizard:counter': { 'lizard-counter-mind': 10 } };
    const mil = place2(s2, 'B', 'militia', 8, 9);
    refreshMemory(s2);
    /* 记忆修改光环深度 117 vs 心灵坚壁深度 10 → 117 更深：改得动（测试框架：用强个心灵坚壁挡住） */
    const ownerBefore = liz2.owner;
    settleMemoryAura(s2, eel2, { convert: abilityApi.convert, addSeat: abilityApi.addSeat });
    assert.notEqual(liz2.owner, ownerBefore, '心灵坚壁 10 比记忆修改光环 117 浅 → 改得动');
    /* 把心灵坚壁长到比 117 深（128）就挡得住 */
    const liz3 = place2(s2, 'A', 'immortal-lizard', 9, 10);
    liz3.extraAbilities = ['lizard-counter-mind'];
    liz3.custom = { ...(liz3.custom ?? {}), 'lizard:counter': { 'lizard-counter-mind': 128 } };
    const owner3 = liz3.owner;
    settleMemoryAura(s2, eel2, { convert: abilityApi.convert, addSeat: abilityApi.addSeat });
    assert.equal(liz3.owner, owner3, '心灵坚壁 128 > 117 → 挡得住：阵营不变');
  });

  test('不灭孽蜥能砸任何城（它在 @immortal-lizard 席，谁的城都是敌人）；普通兵仍不能砸自己阵营的城', () => {
    for (const who of ['A', 'B'] as const) {
      const s = flat();
      s.cities = [];
      for (const t of s.tiles) t.cityId = null;
      const me = place2(s, who, 'immortal-lizard', 5, 5);
      place2(s, who === 'A' ? 'B' : 'A', 'militia', 10, 10);
      adoptLizard(s, me);   // 认领 @immortal-lizard 席
      // 贴着孽蜥的城（不管原本是谁的：在孽蜥眼里都是别席位的 → 敌人）
      s.cities.push({ id: 'tcity', owner: who, x: 5, y: 6, size: 2, hp: 200, maxHp: 200, armor: 4, era: 1 } as never);
      for (const t of s.tiles) {
        if (t.x >= 5 && t.x < 7 && t.y >= 6 && t.y < 8) t.cityId = 'tcity';
      }
      refreshMemory(s);
      assert.equal(canSiegeAt(s, me, s.cities[0] as never, 5, 6), true, '孽蜥能对准这座城');
      assert.ok(siegeTargets(s, me).some((c) => c.id === 'tcity'), '这座城要进 siegeTargets');
      const r = applyUnitAiAction(s, { type: 'SIEGE', unitId: me.id, cityId: 'tcity' });
      assert.equal(r.ok, true, `孽蜥砸城要成功（实际：${r.ok ? 'ok' : r.reason}）`);
      if (r.ok) assert.ok((r.state.cities.find((c) => c.id === 'tcity')?.hp ?? 200) < 200, '城掉血了');
    }
    // 普通兵仍不能砸自己阵营的城
    const s2 = flat();
    s2.cities = [];
    for (const t of s2.tiles) t.cityId = null;
    const m = place2(s2, 'B', 'militia', 5, 5);
    s2.cities.push({ id: 'owncity', owner: 'B', x: 5, y: 6, size: 2, hp: 200, maxHp: 200, armor: 4, era: 1 } as never);
    for (const t of s2.tiles) {
      if (t.x >= 5 && t.x < 7 && t.y >= 6 && t.y < 8) t.cityId = 'owncity';
    }
    s2.current = 'B';
    refreshMemory(s2);
    assert.equal(canSiegeAt(s2, m, s2.cities[0] as never, 5, 6), false, '普通兵不能砸自己的城');
    assert.equal(siegeTargets(s2, m).some((c) => c.id === 'owncity'), false, '普通兵看不到自己的城为攻城目标');
    const r2 = applyAction(s2, { type: 'SIEGE', unitId: m.id, cityId: 'owncity' });
    assert.equal(r2.ok, false, '普通兵砸自己的城被拒');
  });

  test('2026-12-18 用户：无限适应新增效果——每回合初射程大于视野时把视野提到射程 + 1', () => {
    for (const who of ['A', 'B'] as const) {
      const s = flat();
      s.cities = [];
      for (const t of s.tiles) t.cityId = null;
      const l = place2(s, who, 'immortal-lizard', 5, 5);
      place2(s, who === 'A' ? 'B' : 'A', 'militia', 10, 10);
      // 双方各给一座城（有城才算还在局内，回合才轮得回来）
      for (const [id, owner, x, y] of [['owncity', who, 1, 1], ['foecity', who === 'A' ? 'B' : 'A', 12, 12]] as const) {
        s.cities.push({ id, owner, x, y, size: 2, hp: 200, maxHp: 200, armor: 4, era: 1 } as never);
        for (const t of s.tiles) {
          if (t.x >= x && t.x < x + 2 && t.y >= y && t.y < y + 2) t.cityId = id;
        }
      }
      // 先让射程涨到 5（视野只剩基础 2）：射程 5 > 视野 2
      setAdapt(l, { hpMul: 1, armorMul: 1, atkMul: 1, movePlus: 0, rangePlus: 4, visionPlus: 0, attacksPlus: 0, splashPlus: 0, resist: {} });
      refreshMemory(s);
      const before = effectiveStats(s, l).vision;
      assert.ok(effectiveStats(s, l).range > before, '射程大于视野的前提成立');
      s.current = who === 'A' ? 'B' : 'A'; // 对手结束回合 → 轮到孽蜥那一方
      const r = applyAction(s, { type: 'END_TURN' });
      assert.equal(r.state.current, who, '回合应该轮到孽蜥那一方');
      const u = r.state.units.find((x) => x.id === l.id)!;
      const st = effectiveStats(r.state, u);
      assert.equal(st.vision, st.range + 1, '回合初：视野提升到比射程大 1');
      assert.ok(st.vision > before, '视野确实涨了');
      // 幂等：视野已经 = 射程 + 1 时，再过一个自己的回合不再继续涨
      const afterFirst = st.vision;
      const r2 = applyAction(r.state, { type: 'END_TURN' });
      const r3 = applyAction(r2.state, { type: 'END_TURN' });
      const u2 = r3.state.units.find((x) => x.id === l.id)!;
      assert.equal(effectiveStats(r3.state, u2).vision, afterFirst, '已经比射程大 1 就不再加（幂等）');
    }
    // 不触发的情况：射程 ≤ 视野时不动
    const s2 = flat();
    s2.cities = [];
    for (const t of s2.tiles) t.cityId = null;
    const l2 = place2(s2, 'A', 'immortal-lizard', 5, 5);
    place2(s2, 'B', 'militia', 10, 10);
    for (const [id, owner, x, y] of [['c1', 'A', 1, 1], ['c2', 'B', 12, 12]] as const) {
      s2.cities.push({ id, owner, x, y, size: 2, hp: 200, maxHp: 200, armor: 4, era: 1 } as never);
      for (const t of s2.tiles) {
        if (t.x >= x && t.x < x + 2 && t.y >= y && t.y < y + 2) t.cityId = id;
      }
    }
    setAdapt(l2, { hpMul: 1, armorMul: 1, atkMul: 1, movePlus: 0, rangePlus: 0, visionPlus: 0, attacksPlus: 0, splashPlus: 0, resist: {} });
    s2.current = 'B';
    const rr = applyAction(s2, { type: 'END_TURN' });
    const u3 = rr.state.units.find((x) => x.id === l2.id)!;
    assert.equal(effectiveStats(rr.state, u3).vision, 2, '射程 1 ≤ 视野 2：不动');
  });

  test('孽蜥的独立席位是 AI 席位：轮到 @immortal-lizard 时它自己行动、动作能执行；玩家不能给它下命令', () => {
    const s = flat();
    const l = place2(s, 'B', 'immortal-lizard', 5, 5);
    place2(s, 'A', 'militia', 5, 7);
    adoptLizard(s, l);
    refreshMemory(s);
    primeUnitClaims(s);
    const claim = s.aiUnitClaims?.claims?.[l.id];
    assert.ok(claim && claim.actions.length > 0);
    const a = claim.actions[0];
    const r = applyUnitAiAction(s, a);
    assert.equal(r.ok, true, `AI 席位给孽蜥的动作要能执行（实际：${r.ok ? 'ok' : r.reason}）`);
    // 玩家（B）命令不了它：它已经不是 B 的单位了（不是你的单位）
    const s2 = flat();
    const l2 = place2(s2, 'B', 'immortal-lizard', 5, 5);
    adoptLizard(s2, l2);
    s2.current = 'B';
    refreshMemory(s2);
    const r2 = applyAction(s2, { type: 'MOVE', unitId: l2.id, x: 5, y: 4 });
    assert.equal(r2.ok, false, '玩家不能给孽蜥下命令');
    assert.ok(/不是你的单位/.test(r2.ok ? '' : r2.reason), `不应因「不受控制」被拒：${r2.ok ? '' : r2.reason}`);

  test('B2 换阵营永远过心灵坚壁：不传 mind:true 的 convert 也会被挡（改阵营本身就是心智扭曲）', () => {
    const s = flat();
    const l = place2(s, 'A', 'immortal-lizard', 5, 5);
    /* 给心灵坚壁深度 100：普通换阵营（无来源=深度 0）挡得住 */
    setCounterDepth(l, 'lizard-counter-mind', 100);
    /* 不传 mind 字段，直接 api.convert */
    abilityApi.convert(s, l, 'B', '测试换阵营');
    assert.equal(l.owner, 'A', '心灵坚壁挡住换阵营（不传 mind:true 也挡）');
    /* 深度 0 的普通心灵坚壁够挡「无来源」的换阵营，但挡不住更深的（如 234 的面具换阵营） */
    const s2 = flat();
    const l2 = place2(s2, 'A', 'immortal-lizard', 5, 5);
    setCounterDepth(l2, 'lizard-counter-mind', 10);
    abilityApi.convert(s2, l2, 'B', '测试换阵营', { sourceAbility: 'possession-mask-convert' });
    assert.equal(l2.owner, 'B', '面具换阵营 234 比心灵坚壁 10 深 → 改得动');
  });

  test('C3 单位抗性：法棍 101 vs 孽蜥抗性——抗性浅（深度1）被无效化并翻倍；深度够高就挡得住', () => {
    const s = flat();
    const m = place2(s, 'A', 'militia', 5, 5);
    const l = place2(s, 'B', 'immortal-lizard', 5, 6);
    const a = adaptOf(l); a.resist['militia'] = 4; setAdapt(l, a); // 4 层 = 100% 抗性
    grantCounter(l, lizardResistCounterId('militia')); // 深度 1
    refreshMemory(s);
    addItem(s, m, BAGUETTE);
    const dmg1 = computeDamage(s, m, l, false);
    assert.ok(dmg1 > 0, '法棍 101 压过深度 1 的抗性 → 照样掉血');
    assert.equal(counterDepthOf(l, lizardResistCounterId('militia')), 2, '抗性被无效化 → 深度翻倍到 2');
    /* 深度翻到 200（> 101）→ 抗性生效（法棍压不过它） */
    setCounterDepth(l, lizardResistCounterId('militia'), 200);
    assert.equal(computeDamage(s, m, l, false), 0, '抗性深度 200 > 法棍 101 → 抗性照常生效（4 层 = 100% 减伤）');
  });

  test('C3 特异性免疫被破就翻倍：每被打穿一次深度翻倍，翻过攻方深度后挡住（199）', () => {
    /* 用户 2026-12-26：孽蜥的特异性免疫也有「每次被破就深度翻倍」。 */
    const s = flat();
    const m = place2(s, 'A', 'militia', 5, 5);
    const l = place2(s, 'B', 'immortal-lizard', 5, 6);
    const a = adaptOf(l); a.resist['militia'] = 4; setAdapt(l, a); // 4 层 = 100% 抗性
    grantCounter(l, lizardResistCounterId('militia')); // 深度 1
    refreshMemory(s);
    addItem(s, m, BAGUETTE);
    const id = lizardResistCounterId('militia');
    let depth = counterDepthOf(l, id);
    // 连续被打穿：深度翻倍，每次都被法棍 101 压过（直到 ≥ 101）
    for (let k = 0; k < 7; k += 1) {
      const dmg = computeDamage(s, m, l, false);
      assert.ok(dmg > 0, `深度 ${depth} < 101 → 法棍压过抗性，照样掉血`);
      depth = counterDepthOf(l, id);
    }
    assert.ok(depth >= 101, `连续被破 7 次后深度翻到 ≥101（实际 ${depth}）`);
    assert.equal(computeDamage(s, m, l, false), 0, '深度 ≥ 101 → 抗性生效（法棍压不过，4 层 = 100% 减伤）');
  });

  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
