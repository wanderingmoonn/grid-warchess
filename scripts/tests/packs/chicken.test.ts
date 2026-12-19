// @ts-nocheck
/**
 * 「收容」第五只收容物「否决，人类」（鸡人，chicken-human）与「卵」（chicken-egg）的用例。
 * 设计：`docs/DESIGN-CONTAINMENT-5TH-2026-12-19.md`。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/packs/chicken.test.ts`
 */
import { test, assert, fresh, place2, stats } from '../support.ts';
import { refreshMemory, attacksPerTurn, applyAction, abilityApi, movePower, addSeat } from '../../../src/core/rules.ts';
import { playerView } from '../../../src/core/fog.ts';
import { unitAiClaimsOf } from '../../../src/core/unit-ai.ts';
import { CONTAINMENT } from '../../../src/core/containment-packs.ts';
import {
  CHICKEN_AI,
  settleChickenEggs,
  leaveEggOnDeath,
  ROOST_RADIUS,
  ALERT_RADIUS,
  CLUSTER_THRESHOLD,
  NEST_RADIUS,
  aggroOf,
  recordAggro,
} from '../../../src/core/containment/chicken/index.ts';

function flat() {
  const s = fresh({ expansionIds: ['containment'], holdWinner: true });
  for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
  s.cities = [];
  for (const t of s.tiles) t.cityId = null;
  s.units = [];
  refreshMemory(s);
  return s;
}

/** 真流程里 spawn 后 onUnitSpawned 会把鸡人/卵认领进 `@chicken-human` 席（同队）。测试里手动把席位开好并改 owner。 */
function toChickenSeat(s, ...units) {
  if (!s.players['@chicken-human']) {
    addSeat(s, { id: '@chicken-human', controller: { kind: 'ai' }, priority: -1, team: '@chicken-human', name: '否决，人类' });
  }
  for (const u of units) {
    u.owner = '@chicken-human';
    u.custom = { ...(u.custom ?? {}), 'containment:seat': '@chicken-human' };
  }
}

/** 用和接管层一样的口径问一只鸡人的单兵 AI（view = 雾图投影；只给自己看视野内的）。 */
function askChicken(s, chicken) {
  s.current = chicken.owner;
  const pv = playerView(s, chicken.owner);
  const view = pv.state;
  const unit = view.units.find((u) => u.id === chicken.id) ?? chicken;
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
  console.log('\n否决，人类（鸡人）与卵');

  test('C0 数值：鸡人 75/5/20×4/射1/移5/视6；卵 血100甲40、0 攻 0 移、不是建筑', () => {
    const s = flat();
    const c = s.unitTypes['chicken-human'];
    assert.ok(c, 'chicken-human 应该在 unitTypes');
    assert.equal(c.maxHp, 75);
    assert.equal(c.armor, 5);
    assert.equal(c.atk, 20);
    assert.equal(c.range, 1);
    assert.equal(c.move, 5);
    assert.equal(c.vision, 6);
    assert.equal(c.burst, 4);
    assert.equal(c.splash, 0);
    assert.equal(c.summonedOnly, true);
    const ch = place2(s, 'A', 'chicken-human', 5, 5);
    assert.equal(attacksPerTurn(s, ch), 4, '近战 4 段');

    const e = s.unitTypes['chicken-egg'];
    assert.ok(e, 'chicken-egg 应该在 unitTypes');
    assert.equal(e.maxHp, 100);
    assert.equal(e.armor, 40);
    assert.equal(e.move, 0);
    assert.equal(e.atk, 0);
    assert.equal(e.range, 0);
    assert.notEqual(e.category, 'building', '卵是单位，不是建筑');
    const egg = place2(s, 'A', 'chicken-egg', 6, 5);
    assert.equal(movePower(s, egg), 0, '卵走不动（movePower 基数 0 直接返回 0）');
  });

  test('C1 产卵：鸡人每 3 个自己方回合在相邻空格产一枚卵；别方回合不计', () => {
    const s = flat();
    const ch = place2(s, 'A', 'chicken-human', 5, 5);
    const api = abilityApi;
    // 别的方回合：不产
    settleChickenEggs({ state: s, player: 'B', api });
    assert.equal(s.units.filter((u) => u.type === 'chicken-egg').length, 0, '别方回合不计产卵');
    // 自己第 1、2 回合：还没产
    for (let i = 0; i < 2; i += 1) {
      s.current = ch.owner;
      const r = applyAction(s, { type: 'END_TURN' });
      assert.ok(r.ok, '结束回合成功');
    }
    assert.equal(s.units.filter((u) => u.type === 'chicken-egg').length, 0, '2 个自己方回合后仍没卵');
  });

  test('C2 产卵：满 3 个自己方回合产下一枚卵，且计数归 0', () => {
    const s = flat();
    const ch = place2(s, 'A', 'chicken-human', 5, 5);
    const api = abilityApi;
    for (let i = 0; i < 2; i += 1) settleChickenEggs({ state: s, player: 'A', api });
    assert.equal(s.units.filter((u) => u.type === 'chicken-egg').length, 0);
    settleChickenEggs({ state: s, player: 'A', api });
    const eggs = s.units.filter((u) => u.type === 'chicken-egg');
    assert.equal(eggs.length, 1, '第 3 个自己方回合产出一枚卵');
    const e = eggs[0];
    assert.equal(Math.abs((e.x - 5) + (e.y - 5)), 1, '卵在鸡人相邻一格');
    // 有卵在也照常产：再过 3 回合 → 2 枚
    for (let i = 0; i < 3; i += 1) settleChickenEggs({ state: s, player: 'A', api });
    assert.equal(s.units.filter((u) => u.type === 'chicken-egg').length, 2, '产卵与有没有卵无关');
  });

  test('C3 孵化：卵每 3 个自己方回合孵出一只满血鸡人（卵消失）', () => {
    const s = flat();
    const egg = place2(s, 'A', 'chicken-egg', 5, 5);
    const api = abilityApi;
    settleChickenEggs({ state: s, player: 'A', api });
    settleChickenEggs({ state: s, player: 'A', api });
    assert.equal(s.units.filter((u) => u.type === 'chicken-egg').length, 1, '2 回合还没孵');
    settleChickenEggs({ state: s, player: 'A', api });
    assert.equal(s.units.filter((u) => u.type === 'chicken-egg').length, 0, '卵孵化后消失');
    const born = s.units.filter((u) => u.type === 'chicken-human');
    assert.equal(born.length, 1, '孵出一只鸡人');
    assert.equal(born[0].hp, 75, '满血');
    assert.equal(Math.abs((born[0].x - 5) + (born[0].y - 5)), 1, '在卵旁边');
  });

  test('C4 亡语·留卵：鸡人死亡立刻原地出现一枚卵', () => {
    const s = flat();
    const ch = place2(s, 'A', 'chicken-human', 5, 5);
    ch.owner = '@chicken-human';
    s.units = s.units.filter((u) => u.id !== ch.id);
    CONTAINMENT.hooks.onUnitKilled({ state: s, victim: ch, killerOwner: 'B', api: abilityApi, sweepDead: () => {} });
    const eggs = s.units.filter((u) => u.type === 'chicken-egg');
    assert.equal(eggs.length, 1, '原地留下一枚卵');
    assert.equal(eggs[0].x, 5);
    assert.equal(eggs[0].y, 5, '原地');
    assert.equal(eggs[0].owner, '@chicken-human', '卵并进鸡人席位（@chicken-human，同队）');
    assert.equal(eggs[0].hp, 100, '满血卵');
  });

  test('C5 卵免疫负面：任何负面状态都贴不上；正面状态/鸡人本体不受影响', () => {
    const s = flat();
    const egg = place2(s, 'A', 'chicken-egg', 5, 5);
    assert.equal(abilityApi.putStatus(s, egg, 'slow', 2), false, '减速（负面）贴不上卵');
    assert.equal(egg.status?.slow, undefined, '卵身上没有状态');
    assert.equal(abilityApi.putStatus(s, egg, 'burn', 2), false, '灼烧（负面）也贴不上卵');
    const ch = place2(s, 'A', 'chicken-human', 6, 5);
    assert.equal(abilityApi.putStatus(s, ch, 'slow', 2), true, '鸡人本体照常被减速');
  });

  test('C5b 卵先出生（场上还没有否决，人类）：认领的席位名是正式名「否决，人类」，不是「卵」', () => {
    const s = flat();
    const egg = place2(s, 'A', 'chicken-egg', 5, 5);
    CONTAINMENT.hooks.onUnitSpawned?.({ state: s, unit: egg, api: abilityApi });
    assert.equal(egg.owner, '@chicken-human', '卵并进 @chicken-human 席');
    assert.equal(s.players['@chicken-human']?.name, '否决，人类', '席位名是正式名（不是「卵」也不是「鸡人」）');
    // 后来鸡人生出来也进同一席、不另开
    const ch = place2(s, 'A', 'chicken-human', 6, 5);
    CONTAINMENT.hooks.onUnitSpawned?.({ state: s, unit: ch, api: abilityApi });
    assert.equal(ch.owner, '@chicken-human', '鸡人也进同一席');
    assert.equal(s.players['@chicken-human']?.name, '否决，人类', '席位名不变');
  });

  test('C5c 正式名称/说明里不出现口语简称「鸡人」', () => {
    const s = flat();
    const def = s.unitTypes['chicken-human'];
    assert.equal(def.name, '否决，人类');
    assert.equal(def.short.includes('鸡'), false, '棋盘单字不用「鸡」');
    assert.equal((def.name ?? '').includes('鸡人'), false);
    for (const ab of CONTAINMENT.abilities ?? []) {
      if (!ab.id.startsWith('chicken')) continue;
      assert.equal(`${ab.name}${ab.summary}`.includes('鸡人'), false, `能力「${ab.id}」的正式文案里不该出现「鸡人」`);
    }
  });

  test('C6 卵回血：每个自己方回合回 10（不超上限）', () => {
    const s = flat();
    const egg = place2(s, 'A', 'chicken-egg', 5, 5);
    egg.hp = 50;
    const api = abilityApi;
    settleChickenEggs({ state: s, player: 'A', api });
    assert.equal(egg.hp, 60, '回 10 血');
    egg.hp = 95;
    settleChickenEggs({ state: s, player: 'A', api });
    assert.equal(egg.hp, 100, '不超过上限');
  });

  test('C6b 否决，人类本体也有「卵壳回血」：每个自己方回合回 10（不超上限）', () => {
    const s = flat();
    const ch = place2(s, 'A', 'chicken-human', 5, 5);
    assert.ok((s.unitTypes['chicken-human'].abilities ?? []).includes('chicken-egg-regen'), '本体挂着回血能力');
    ch.hp = 30;
    const api = abilityApi;
    settleChickenEggs({ state: s, player: 'A', api });
    assert.equal(ch.hp, 40, '回 10 血');
    ch.hp = 70;
    settleChickenEggs({ state: s, player: 'A', api });
    assert.equal(ch.hp, 75, '不超过上限 75');
    // 别方回合不回
    ch.hp = 30;
    settleChickenEggs({ state: s, player: 'B', api });
    assert.equal(ch.hp, 30, '别方回合不回血');
  });

  test('C7 警戒：敌人进入自己 3 格内 → 去打（够得着就 ATTACK）', () => {
    const s = flat();
    const ch = place2(s, 'A', 'chicken-human', 5, 5);
    const foe = place2(s, 'B', 'militia', 5, 6);
    refreshMemory(s);
    const claim = askChicken(s, ch);
    assert.equal(claim.actions[0].type, 'ATTACK', '贴脸就打');
    assert.equal(claim.actions[0].targetId, foe.id);
  });

  test('C8 护巢：敌人进入卵 3 格内 → 鸡人去追打（哪怕离鸡人更远）', () => {
    const s = flat();
    const egg = place2(s, 'A', 'chicken-egg', 8, 5);
    const ch = place2(s, 'A', 'chicken-human', 4, 5);
    const foe = place2(s, 'B', 'militia', 10, 5); // 离卵 2 格、离鸡人 6 格（不出警戒，但进护巢）
    refreshMemory(s);
    const claim = askChicken(s, ch);
    assert.equal(claim.actions[0].type, 'MOVE', '够不着 → 朝护巢对象走');
    assert.ok(Math.abs(claim.actions[0].x - foe.x) + Math.abs(claim.actions[0].y - foe.y) < 6, '往卵那边的敌人走过去');
  });

  test('C8b 护巢：鸡人本来就在敌人身边 → 直接打', () => {
    const s = flat();
    place2(s, 'A', 'chicken-egg', 10, 5);
    const ch = place2(s, 'A', 'chicken-human', 11, 5);
    const foe = place2(s, 'B', 'militia', 12, 5);
    refreshMemory(s);
    const claim = askChicken(s, ch);
    assert.equal(claim.actions[0].type, 'ATTACK', '贴脸就打');
    assert.equal(claim.actions[0].targetId, foe.id);
  });

  test('C9 被打过就追：鸡人被攻击（哪怕没掉血）记下攻击者并追出去打', () => {
    const s = flat();
    const ch = place2(s, 'A', 'chicken-human', 2, 2); // 视野 6
    const foe = place2(s, 'B', 'militia', 5, 2); // 3 格（视野 6 内，够得着）
    refreshMemory(s);
    assert.equal(aggroOf(ch), null, '一开始没有被打账');
    // 模拟被攻击：走 onUnitDamaged（真流程里打中会走 hurtUnit → 扩展钩子）
    CONTAINMENT.hooks.onUnitDamaged({ state: s, unit: ch, amount: 0, source: foe, api: abilityApi });
    assert.equal(aggroOf(ch), foe.id, '记下了攻击者');
    const claim = askChicken(s, ch);
    assert.equal(claim.actions[0].type, 'MOVE', '先追过去');
    assert.ok(Math.abs(claim.actions[0].x - 5) + Math.abs(claim.actions[0].y - 2) < 3, '朝攻击者靠近');
  });

  test('C9b 被打过就追：攻击者已经跑到视野外了 → 记着账、照样朝它走', () => {
    const s = flat();
    const ch = place2(s, 'A', 'chicken-human', 2, 2);
    const foe = place2(s, 'B', 'militia', 12, 2); // 10 格，视野 6 外
    refreshMemory(s);
    recordAggro(ch, foe);
    const claim = askChicken(s, ch);
    assert.equal(claim.actions[0].type, 'MOVE', '视野外也要追（记着账）');
    assert.ok(Math.abs(claim.actions[0].x - 12) + Math.abs(claim.actions[0].y - 2) < 10, '朝攻击者靠近');
  });

  test('C10 离巢扩散：自己视野内卵 2 格内鸡人 ≥ 3 → 多出来的那只远离卵', () => {
    const s = flat();
    const egg = place2(s, 'A', 'chicken-egg', 8, 8);
    const c1 = place2(s, 'A', 'chicken-human', 8, 9);
    const c2 = place2(s, 'A', 'chicken-human', 8, 10);
    const c3 = place2(s, 'A', 'chicken-human', 9, 8);
    const c4 = place2(s, 'A', 'chicken-human', 10, 8); // 第 4 只（离卵 2 格）
    // 真实流程里 spawn 后 onUnitSpawned 会把它们都认领进 @chicken-human 席
    toChickenSeat(s, egg, c1, c2, c3, c4);
    refreshMemory(s);
    const claim = askChicken(s, c4);
    assert.equal(claim.actions[0].type, 'MOVE', '多余的鸡人走开');
    assert.ok(Math.abs(claim.actions[0].x - 8) + Math.abs(claim.actions[0].y - 8) > 2, '走到离卵更远的格子');
  });

  test('C11 平时游荡：卵周围鸡人不满 3 只时留在卵附近（不追远处敌人）', () => {
    const s = flat();
    const egg = place2(s, 'A', 'chicken-egg', 8, 8);
    const ch = place2(s, 'A', 'chicken-human', 9, 8);
    toChickenSeat(s, egg, ch);
    refreshMemory(s);
    const claim = askChicken(s, ch);
    assert.deepEqual(claim.actions, [], '在卵 2 格内就原地待着');
  });

  test('C12 没卵时：随机游荡（会走一格出去）', () => {
    const s = flat();
    const ch = place2(s, 'A', 'chicken-human', 8, 8);
    toChickenSeat(s, ch);
    refreshMemory(s);
    const claim = askChicken(s, ch);
    assert.equal(claim.actions[0].type, 'MOVE', '没卵随机游荡');
  });

  test('C13 各自按视野判断：视野外的敌人不算（鸡人不会隔墙扑过去）', () => {
    const s = flat();
    const ch = place2(s, 'A', 'chicken-human', 2, 2); // 视野 6
    toChickenSeat(s, ch);
    const foe = place2(s, 'B', 'militia', 14, 14); // 视野外
    refreshMemory(s);
    const claim = askChicken(s, ch);
    assert.notEqual(claim.actions[0]?.type === 'ATTACK' && claim.actions[0].targetId === foe.id, true, '视野外的敌人不追');
  });
}
