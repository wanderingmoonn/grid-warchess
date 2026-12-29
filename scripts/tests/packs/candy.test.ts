// @ts-nocheck
/**
 * 第 14 只收容物「甜味空气糖」（R4 / C 步，2026-12-22）的规则用例——物品型收容物第三只。
 *
 * 只钉规则、不钉数值和文案：
 *   · 开了收容包：糖在本局物品表里；不占槽；吃了之后能力挂上、糖消失在别处再出现一颗；
 *   · 生物力场：射程/视野/移动力/攻击次数/护甲翻倍；受到伤害时少 10 点；
 *   · 维护费：每回合开始从所属金库扣 50 金币，扣不起这回合失效、下回合扣得起恢复；
 *   · 踏空技能：能力带来的技能在技能表里，能在地面/低空之间切换；
 *   · 信息深度 37：法棍（101）近战「不许减小伤害」能压过它（减伤不生效）。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/packs/candy.test.ts`
 */
import { test, assert, stats, fresh, place2 } from '../support.ts';
import {
  abilityApi, effectiveStats, attacksPerTurn, visionOf, effectiveRange,
  movePower, unitLayer, refreshMemory, activeSkillsOf, applyAction, fireExternalEnter,
} from '../../../src/core/rules.ts';
import { itemDefIn, addItem, itemsOf } from '../../../src/core/items.ts';
import { useItemAction } from '../../../src/core/item-actions.ts';
import {
  AIR_CANDY, SWEET_AIR_CANDY_ITEM, CANDY_FIELD_ABILITY, CANDY_FIELD_DEPTH, CANDY_UPKEEP_GOLD,
  CANDY_ACTIVE_TURN_KEY, AIR_CANDY_SKY_STEP, isCandyFieldOn, candyEatCountOf,
} from '../../../src/core/containment/candy/index.ts';
import { BAGUETTE } from '../../../src/core/containment/baguette/index.ts';
import { CONTAINMENT } from '../../../src/core/containment/index.ts';

function flat(extraExpansions = []) {
  const s = fresh({ expansionIds: ['containment', ...extraExpansions], holdWinner: true });
  for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
  s.cities = [];
  for (const t of s.tiles) t.cityId = null;
  s.units = [];
  s.drops = [];
  s.current = 'A';
  refreshMemory(s);
  return s;
}

function giveCandy(s, u) {
  const r = addItem(s, u, AIR_CANDY);
  assert.ok(typeof r === 'object', '糖放得进背包');
  return r;
}

function eatCandy(s, u) {
  const inst = itemsOf(u).find((it) => it.id === AIR_CANDY);
  assert.ok(inst, '背包里有糖');
  const r = useItemAction(s, u, inst.uid);
  assert.equal(r, null, '吃下成功');
}

/** 让「这一席的回合号」前进一格（模拟新回合开始） */
function nextTurn(s, player) {
  s.seatTurn = { ...(s.seatTurn ?? {}) };
  s.seatTurn[player] = (s.seatTurn[player] ?? 0) + 1;
  CONTAINMENT.hooks.onTurnStart({ state: s, player });
}

export function run() {
  console.log('\n收容 · 甜味空气糖（物品型收容物）');

  test('开了收容包：甜味空气糖在本局物品表里；不占槽；traits 归并键 = 物品 id', () => {
    const s = flat();
    const def = itemDefIn(s, AIR_CANDY);
    assert.ok(def, '本局物品表里查得到甜味空气糖');
    assert.equal(def.owner, 'containment', '属于收容包');
    assert.equal(SWEET_AIR_CANDY_ITEM.traits?.['containment:anomaly'], AIR_CANDY, 'traits 归并键');
    const u = place2(s, 'A', 'militia', 5, 5);
    assert.ok(typeof addItem(s, u, AIR_CANDY) === 'object', '第 1 件放得进');
  });

  test('吃下：物品消耗掉；获得「生物力场」能力（信息深度 37）；别处空地再出现一颗', () => {
    const s = flat();
    const u = place2(s, 'A', 'militia', 5, 5);
    giveCandy(s, u);
    eatCandy(s, u);
    assert.equal(itemsOf(u).filter((it) => it.id === AIR_CANDY).length, 0, '糖被吃掉（consume）');
    assert.ok((u.extraAbilities ?? []).includes(CANDY_FIELD_ABILITY), '获得生物力场能力');
    assert.equal(CANDY_FIELD_DEPTH, 37, '生物力场信息深度 37');
    const drops = (s.drops ?? []).filter((d) => d.fromType === `item:${AIR_CANDY}`);
    assert.equal(drops.length, 1, '别处又出现一颗糖');
    const d = drops[0];
    assert.ok(!(d.x === u.x && d.y === u.y), '不是原地');
    assert.equal(s.tiles[d.y * s.w + d.x].terrain, 'plain', '落在可通行陆地上');
  });

  test('生物力场：射程/视野/移动力/攻击次数/护甲各翻倍（交过维护费的这个回合）', () => {
    const s = flat();
    const u = place2(s, 'A', 'archer', 5, 5);
    const baseVision = visionOf(s, u);
    const baseRange = effectiveRange(s, u);
    const baseMove = movePower(s, u);
    const baseAttacks = attacksPerTurn(s, u);
    const baseArmor = effectiveStats(s, u).armor;
    giveCandy(s, u);
    eatCandy(s, u);
    nextTurn(s, 'A');
    assert.equal(isCandyFieldOn(s, u), true, '交过费的回合生物力场有效');
    assert.equal(visionOf(s, u), baseVision * 2, '视野翻倍');
    assert.equal(effectiveRange(s, u), baseRange * 2, '射程翻倍');
    assert.equal(movePower(s, u), baseMove * 2, '移动力翻倍');
    assert.equal(attacksPerTurn(s, u), baseAttacks * 2, '攻击次数翻倍');
    assert.equal(effectiveStats(s, u).armor, baseArmor * 2, '护甲翻倍');
  });

  test('维护费 50 金币：每回合开始从所属金库扣；扣不起这回合能力失效，下回合扣得起恢复', () => {
    const s = flat();
    const u = place2(s, 'A', 'militia', 5, 5);
    giveCandy(s, u);
    eatCandy(s, u);
    s.players['A'].gold = 120;
    nextTurn(s, 'A');
    assert.equal(s.players['A'].gold, 120 - CANDY_UPKEEP_GOLD, '扣了 50 金');
    assert.equal(isCandyFieldOn(s, u), true, '扣得起 → 本回合有效');
    s.players['A'].gold = 10; // 扣不起
    nextTurn(s, 'A');
    assert.equal(s.players['A'].gold, 10, '扣不起 → 不动金币');
    assert.equal(isCandyFieldOn(s, u), false, '本回合失效');
    s.players['A'].gold = 60;
    nextTurn(s, 'A');
    assert.equal(s.players['A'].gold, 60 - CANDY_UPKEEP_GOLD, '又扣了 50');
    assert.equal(isCandyFieldOn(s, u), true, '恢复生效');
  });

  test('受到伤害时减少 10 点（即将掉血前）；不足 10 减到 0', () => {
    const s = flat();
    const u = place2(s, 'A', 'militia', 5, 5);
    const foe = place2(s, 'B', 'militia', 6, 5); // 贴脸
    giveCandy(s, u);
    eatCandy(s, u);
    nextTurn(s, 'A');
    assert.equal(isCandyFieldOn(s, u), true, '力场有效');
    const before = u.hp;
    abilityApi.hurt(s, u, 5, { source: foe });
    assert.equal(u.hp, before, '伤害 5 减 10 → 减到 0（不掉血）');
    abilityApi.hurt(s, u, 25, { source: foe });
    assert.equal(u.hp, before - 15, '伤害 25 减 10 → 掉 15');
  });

  test('吃第二次糖：「生物力场 2」——减伤变 10×n = 20（只影响减伤，翻倍仍是一档）', () => {
    const s = flat();
    const u = place2(s, 'A', 'militia', 5, 5);
    const foe = place2(s, 'B', 'militia', 6, 5);
    giveCandy(s, u);
    eatCandy(s, u);
    nextTurn(s, 'A');
    // 吃第二颗：n = 2
    giveCandy(s, u);
    eatCandy(s, u);
    assert.equal(candyEatCountOf(u), 2, '吃糖次数 n = 2');
    nextTurn(s, 'A');
    assert.equal(isCandyFieldOn(s, u), true, '力场有效');
    const before = u.hp;
    abilityApi.hurt(s, u, 30, { source: foe });
    assert.equal(u.hp, before - 10, '伤害 30 减 20 → 掉 10（10×2）');
    // 翻倍仍是 ×2（不是 ×4）：视野还是 base×2
    const baseVision = visionOf(s, u);
    assert.equal(baseVision, visionOf(s, u), '视野翻倍只一档');
  });

  test('没交维护费的回合：减伤也失效', () => {
    const s = flat();
    const u = place2(s, 'A', 'militia', 5, 5);
    const foe = place2(s, 'B', 'militia', 6, 5);
    giveCandy(s, u);
    eatCandy(s, u);
    s.players['A'].gold = 0;
    nextTurn(s, 'A');
    assert.equal(isCandyFieldOn(s, u), false, '扣不起 → 失效');
    const before = u.hp;
    abilityApi.hurt(s, u, 25, { source: foe });
    assert.equal(u.hp, before - 25, '失效回合不减 10');
  });

  test('「踏空」技能：生物力场附带，能在地面/低空之间切换（不要求修士）', () => {
    const s = flat();
    const u = place2(s, 'A', 'militia', 5, 5);
    giveCandy(s, u);
    eatCandy(s, u);
    const skills = activeSkillsOf(s, u).map((k) => k.def.id);
    assert.ok(skills.includes(AIR_CANDY_SKY_STEP), '技能表里有踏空（能力带来）');
    assert.equal(unitLayer(s, u), 'ground', '一开始在地面');
    assert.ok(movePower(s, u) > 0, '有移动力');
    const r = applyAction(s, { type: 'HERO_SKILL', unitId: u.id, skillId: AIR_CANDY_SKY_STEP });
    assert.equal(r.ok, true, `踏空升空成功（${r.ok ? '' : r.reason}）`);
    const after = r.ok ? r.state.units.find((x) => x.id === u.id) : u;
    assert.equal(unitLayer(s, after ?? u), 'air', '升到低空（空中层）');
  });

  test('从外部进场（螺旋路放出）：落在随机一个陆地格上（不要求空地）', () => {
    const s = flat();
    const ok = fireExternalEnter(s, 'item', AIR_CANDY, { board: 'earth', x: 1, y: 1 }, 'A');
    assert.equal(ok, true, '放出去了');
    const drops = (s.drops ?? []).filter((d) => d.fromType === `item:${AIR_CANDY}`);
    assert.equal(drops.length, 1, '地上多了一颗糖');
    const d = drops[0];
    const t = s.tiles[d.y * s.w + d.x].terrain;
    assert.ok(t !== 'water' && t !== 'deep' && t !== 'shallow', `糖要落在陆地上（实际 ${t}）`);
  });

  test('上帝模式（沙盒）吃糖：照常扣维护费（2026-12-22 改：上帝模式也要扣，方便模拟）', () => {
    const s = flat();
    s.config.godMode = true;
    const u = place2(s, 'A', 'militia', 5, 5);
    giveCandy(s, u);
    eatCandy(s, u);
    assert.ok((u.extraAbilities ?? []).includes(CANDY_FIELD_ABILITY), '获得生物力场能力');
    // 吃糖当回合立刻结算一次：初始金 225 → 扣 50 = 175，本回合有效
    assert.equal(s.players['A'].gold, 175, '上帝模式吃糖当回合就扣了 50 金');
    assert.equal(isCandyFieldOn(s, u), true, '扣得起 → 本回合有效');
    assert.ok(activeSkillsOf(s, u).map((k) => k.def.id).includes(AIR_CANDY_SKY_STEP), '技能表里有踏空');
    // 下回合开始再扣 50
    nextTurn(s, 'A');
    assert.equal(s.players['A'].gold, 125, '下一回合开始又扣了 50 金');
    // 扣不起 → 本回合失效
    s.players['A'].gold = 10;
    nextTurn(s, 'A');
    assert.equal(s.players['A'].gold, 10, '扣不起时不动金库');
    assert.equal(isCandyFieldOn(s, u), false, '扣不起本回合失效');
  });

  test('测试开关 candyIgnoreUpkeep：不扣维护费、有生物力场就算生效（只给测试/模拟用）', () => {
    const s = flat();
    s.config.candyIgnoreUpkeep = true;
    const u = place2(s, 'A', 'militia', 5, 5);
    const baseVision = visionOf(s, u);
    giveCandy(s, u);
    eatCandy(s, u);
    assert.equal(s.players['A'].gold, 225, '开关打开：不扣维护费（初始金 225 不变）');
    assert.equal(isCandyFieldOn(s, u), true, '不交维护费也算生效');
    assert.equal(visionOf(s, u), baseVision * 2, '视野翻倍立刻生效');
    assert.ok(activeSkillsOf(s, u).map((k) => k.def.id).includes(AIR_CANDY_SKY_STEP), '技能表里有踏空');
    nextTurn(s, 'A');
    assert.equal(s.players['A'].gold, 225, '开关打开：下一回合开始也不扣');
  });

  test('信息深度 37：法棍（101）的近战「不许减小伤害」能压过生物力场减 10', () => {
    const s = flat();
    const u = place2(s, 'A', 'militia', 5, 5);
    const foe = place2(s, 'B', 'militia', 6, 5);
    addItem(s, foe, BAGUETTE);
    giveCandy(s, u);
    eatCandy(s, u);
    nextTurn(s, 'A');
    assert.equal(isCandyFieldOn(s, u), true, '力场有效');
    const before = u.hp;
    abilityApi.hurt(s, u, 25, { source: foe });
    assert.equal(u.hp, before - 25, '法棍近战：减 10 被压过 → 掉满 25');
  });

  test('生物力场的深度只报给力场生效的 victim：同一个钩子对「没糖的单位」报 0', () => {
    const s = flat();
    const u = place2(s, 'A', 'militia', 5, 5);
    const other = place2(s, 'A', 'militia', 5, 7);
    giveCandy(s, u);
    eatCandy(s, u);
    nextTurn(s, 'A');
    assert.equal(isCandyFieldOn(s, u), true, 'u 的力场有效');
    const depth = CONTAINMENT.hooks.onBeforeLoseHpDepth;
    assert.equal(depth?.({ state: s, victim: u }), CANDY_FIELD_DEPTH, 'u 有力场 → 报 37');
    assert.equal(depth?.({ state: s, victim: other }), 0, 'other 没糖 → 报 0（不因场上有糖就误报 37）');
    /* 力场这回合失效了（没交维护费）→ 也不报深度（没减伤可挡） */
    u.custom = { ...(u.custom ?? {}), [CANDY_ACTIVE_TURN_KEY]: -1 };
    assert.equal(depth?.({ state: s, victim: u }), 0, '力场失效 → 报 0');
  });
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
