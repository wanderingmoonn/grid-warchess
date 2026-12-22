// @ts-nocheck
/**
 * 第 12 只收容物「万能药瓶」（R4 / C 步，2026-12-22）的规则用例——物品型收容物第一只。
 *
 * 只钉规则、不钉数值和文案：
 *   · 开了收容包：万能药瓶在本局物品表里；不占槽（任何单位都放得进）；
 *   · 使用：清除所有负面状态 + 生命回满；可以反复使用（不消耗）；
 *   · 满血且没有负面状态 → 用不上（`useProblem` 拦）；
 *   · 中性状态不属于负面，不清；
 *   · 物品身上的 `traits['containment:anomaly']` 就是这只收容物的归并键。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/packs/potion.test.ts`
 */
import { test, assert, stats, fresh, place2 } from '../support.ts';
import { abilityApi, fireExternalEnter } from '../../../src/core/rules.ts';
import { itemDefIn, addItem, itemsOf } from '../../../src/core/items.ts';
import { useItemAction } from '../../../src/core/item-actions.ts';
import { STATUS_REGISTRY } from '../../../src/core/statuses.ts';
import {
  OMNIPOTENT_POTION,
  OMNIPOTENT_POTION_ITEM,
  potionUseProblem,
} from '../../../src/core/containment/potion/index.ts';

function flat(extraExpansions = []) {
  const s = fresh({ expansionIds: ['containment', ...extraExpansions], holdWinner: true });
  for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
  s.cities = [];
  for (const t of s.tiles) t.cityId = null;
  s.units = [];
  return s;
}

function givePotion(s, u) {
  const r = addItem(s, u, OMNIPOTENT_POTION);
  assert.ok(typeof r === 'object', '药瓶放得进背包');
  return r;
}

function findNeutralStatus() {
  return Object.entries(STATUS_REGISTRY).find(([, d]) => d?.polarity === 'neutral')?.[0];
}

export function run() {
  console.log('\n收容 · 万能药瓶（物品型收容物）');

  test('开了收容包：万能药瓶在本局物品表里；不占槽，任何单位都放得进、还能放好几件', () => {
    const s = flat();
    const def = itemDefIn(s, OMNIPOTENT_POTION);
    assert.ok(def, '本局物品表里查得到万能药瓶');
    assert.equal(def.owner, 'containment', '属于收容包');
    const u = place2(s, 'A', 'militia', 5, 5);
    assert.ok(typeof addItem(s, u, OMNIPOTENT_POTION) === 'object', '第 1 件放得进');
    assert.ok(typeof addItem(s, u, OMNIPOTENT_POTION) === 'object', '再放一件也放得进（不占槽、不设上限）');
  });

  test('使用：清除所有负面状态 + 生命回满（可以反复用，不消耗）', () => {
    const s = flat();
    const u = place2(s, 'A', 'militia', 5, 5);
    givePotion(s, u);
    const max = u.hp;
    u.hp = Math.max(1, max - 5);
    abilityApi.putStatus(s, u, 'poison', 3);
    abilityApi.putStatus(s, u, 'burn', 2);
    assert.ok((u.status?.poison ?? 0) > 0 && (u.status?.burn ?? 0) > 0, '先贴两条负面，确认在');
    const r = useItemAction(s, u, itemsOf(u)[0].uid);
    assert.equal(r, null, '用一下成功');
    assert.equal(u.status?.poison ?? 0, 0, '中毒被清掉');
    assert.equal(u.status?.burn ?? 0, 0, '灼烧被清掉');
    assert.equal(u.hp, max, '生命回满');
    assert.equal(itemsOf(u).length, 1, '药瓶还在背包里（无限次）');
  });

  test('重复使用：第一次清完后，再受伤、再中招，再用一次照样清（不消耗）', () => {
    const s = flat();
    const u = place2(s, 'A', 'militia', 5, 5);
    givePotion(s, u);
    const max = u.hp;
    u.hp = Math.max(1, max - 3);
    abilityApi.putStatus(s, u, 'poison', 3);
    assert.equal(useItemAction(s, u, itemsOf(u)[0].uid), null, '第一次用成功');
    /* 第二次：又中招、又受伤 */
    u.hp = Math.max(1, max - 2);
    abilityApi.putStatus(s, u, 'burn', 2);
    assert.equal(useItemAction(s, u, itemsOf(u)[0].uid), null, '第二次用成功');
    assert.equal(u.status?.burn ?? 0, 0, '第二次也清掉了');
    assert.equal(u.hp, max, '第二次也回满');
  });

  test('满血且没有负面状态 → 用不上（useProblem 拦，规则也拦）', () => {
    const s = flat();
    const u = place2(s, 'A', 'militia', 5, 5);
    givePotion(s, u);
    assert.ok(typeof potionUseProblem(s, u) === 'string', '满血无状态 → 用不上（给理由）');
    assert.ok(typeof useItemAction(s, u, itemsOf(u)[0].uid) === 'string', '规则层也拦');
  });

  test('中性状态不是负面：不清掉', () => {
    const s = flat();
    const u = place2(s, 'A', 'militia', 5, 5);
    givePotion(s, u);
    u.hp = Math.max(1, u.hp - 2);
    const neutral = findNeutralStatus();
    if (!neutral) return; // 没注册中性状态就跳过
    abilityApi.putStatus(s, u, neutral, 2);
    assert.ok((u.status?.[neutral] ?? 0) > 0, '中性状态先贴上');
    assert.equal(useItemAction(s, u, itemsOf(u)[0].uid), null, '用一下成功');
    assert.ok((u.status?.[neutral] ?? 0) > 0, '中性状态没被清掉');
  });

  test('物品定义带 traits：containment:anomaly 标成这只收容物（单形态，归并键 = 物品 id）', () => {
    assert.equal(OMNIPOTENT_POTION_ITEM.traits?.['containment:anomaly'], OMNIPOTENT_POTION, 'traits 归并键 = 物品 id');
  });

  test('使用药瓶不占行动（2026-12-22 用户）：用完之后单位还能动、还能打', () => {
    const s = flat();
    const u = place2(s, 'A', 'militia', 5, 5);
    givePotion(s, u);
    u.hp = Math.max(1, u.hp - 3);
    u.acted = false;
    u.moved = false;
    assert.equal(useItemAction(s, u, itemsOf(u)[0].uid), null, '用一下成功');
    assert.equal(u.acted, false, '用万能药瓶不占行动');
    assert.equal(u.moved, false, '也不占移动');
  });

  test('法棍从外部进场：落在随机一个陆地格上（不是城市附近专属），不要求空地', () => {
    /* 2026-12-22 用户：法棍进场=随机一个陆地格。 */
    const s = flat();
    s.cities = [{ id: 'c-test', owner: 'A', x: 6, y: 6, size: 2, hp: 100, maxHp: 100, board: 'earth' }] as never;
    s.current = 'A';
    const ok = fireExternalEnter(s, 'item', 'sharpest-baguette', { board: 'earth', x: 1, y: 1 }, 'A');
    assert.equal(ok, true, '放出去了');
    const drops = (s.drops ?? []).filter((d) => d.fromType === 'item:sharpest-baguette');
    assert.equal(drops.length, 1, '地上多了一件法棍');
    const d = drops[0]!;
    const t = s.tiles[d.y * s.w + d.x]!.terrain;
    assert.ok(t !== 'water' && t !== 'deep' && t !== 'shallow', `法棍要落在陆地上（实际 ${t}）`);
  });

  test('从外部进场（螺旋路放出物品型）：落在某个城市附近的陆地格上，不要求空地', () => {
    /* 收容包的 onItemEnteredFromOutside 钩子会把万能药瓶放到城市附近；核心 fireExternalEnter
     * 先问钩子——认领了就不走兜底。 */
    const s = flat();
    /* 摆一座城（A 的），看落点是否在它附近（外扩 1 圈内）*/
    const city = { id: 'c-test', owner: 'A', x: 6, y: 6, size: 2, hp: 100, maxHp: 100, board: 'earth' };
    s.cities = [city];
    s.current = 'A';
    const ok = fireExternalEnter(s, 'item', OMNIPOTENT_POTION, { board: 'earth', x: 1, y: 1 }, 'A');
    assert.equal(ok, true, '放出去了');
    const drops = (s.drops ?? []).filter((d) => d.fromType === `item:${OMNIPOTENT_POTION}`);
    assert.ok(drops.length === 1, '地上多了一件万能药瓶');
    const d = drops[0];
    const inCityNear = d.x >= city.x - 1 && d.x <= city.x + city.size && d.y >= city.y - 1 && d.y <= city.y + city.size;
    assert.ok(inCityNear, `落点应在城市附近（实际 ${d.x},${d.y}；城在 ${city.x},${city.y}）`);
    /* 不是按 at 那格拒之门外：at 给的是 (1,1)，落点不是它 */
    assert.ok(!(d.x === 1 && d.y === 1), '不是核心兜底的 at 那格');
  });

  test('药瓶清负面有信息深度 10000：比它浅的状态照清，比它深的状态留得住（「状态移除前」裁决）', () => {
    /* 2026-12-22 用户：药瓶的「清负面」有信息深度 10000；新增时机「在状态移除前」。
     * 比的是：药瓶能力 10000 对**状态自己**的信息深度（StatusDef.traits['containment:infoDepth']）。 */
    const s = flat();
    const u = place2(s, 'A', 'militia', 5, 5);
    givePotion(s, u);
    u.hp = Math.max(1, u.hp - 3);
    abilityApi.putStatus(s, u, 'poison', 3);
    abilityApi.putStatus(s, u, 'burn', 2);
    /* 临时给 poison 配一个比药瓶更深的信息深度（20000）→ 应当留得住；burn 没配（0）→ 照清 */
    const poisonDef = STATUS_REGISTRY['poison']!;
    const hadTraits = poisonDef.traits;
    poisonDef.traits = { ...(hadTraits ?? {}), 'containment:infoDepth': 20000 };
    try {
      assert.equal(useItemAction(s, u, itemsOf(u)[0].uid), null, '用一下成功（至少清掉了 burn）');
      assert.ok((u.status?.poison ?? 0) > 0, '比药瓶更深的状态（20000）留得住');
      assert.equal(u.status?.burn ?? 0, 0, '比药瓶浅的状态（0）照清');
    } finally {
      if (hadTraits === undefined) delete poisonDef.traits;
      else poisonDef.traits = hadTraits;
    }
  });
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
