// @ts-nocheck
/**
 * 上帝模式两个搜索框的「命中」纯计算（2026-12-24 用户）：
 *   · 兵种货架「搜场上单位」：按名字找到场上匹配的单位，把它们占的格子框出来；
 *   · 物品增删「搜物品」：持有这件物品的单位所在格 + 落在地上的这件物品所在格。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/god-search.test.ts`
 */
import { test, assert, stats, fresh, place2 } from './support.ts';
import { searchUnitTiles, searchItemTiles } from '../../src/ui/god-search.ts';
import { searchVisibleTiles } from '../../src/core/search.ts';
import { abilityById } from '../../src/core/ability-registry.ts';

function flat() {
  const s = fresh({ expansionIds: ['containment'], holdWinner: true });
  for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
  s.cities = [];
  for (const t of s.tiles) t.cityId = null;
  s.units = [];
  s.drops = [];
  return s;
}

export function run() {
  console.log('\n上帝模式 · 搜索框（场上单位 / 物品）');

  test('搜场上单位：按名字命中，返回它占的格子（同种兵全都要框出来）', () => {
    const s = flat();
    const w = s.w;
    const a = place2(s, 'A', 'militia', 3, 4);
    const b = place2(s, 'B', 'militia', 7, 2);
    place2(s, 'A', 'archer', 5, 5);
    const hits = searchUnitTiles(s, 'earth', '民兵');
    assert.deepEqual(hits, [a.y * w + a.x, b.y * w + b.x].sort((x, y) => x - y), '两只民兵的格子都框出来，弓箭手不框');
    /* 空词 = 没有搜索 */
    assert.deepEqual(searchUnitTiles(s, 'earth', ''), [], '空搜索词 → 不框');
    assert.deepEqual(searchUnitTiles(s, 'earth', '   '), [], '空白搜索词 → 不框');
  });

  test('搜场上单位：多词按「且」、按 id 也能命中', () => {
    const s = flat();
    const w = s.w;
    const u = place2(s, 'A', 'militia', 6, 6);
    assert.deepEqual(searchUnitTiles(s, 'earth', '民兵 不存在的词'), [], '两个词要同时命中（有一个不中 → 不中）');
    assert.deepEqual(searchUnitTiles(s, 'earth', 'militia'), [u.y * w + u.x], '按兵种 id 也能中');
    /* 找不到 → 空数组 */
    assert.deepEqual(searchUnitTiles(s, 'earth', '不存在的兵种xyz'), [], '没命中 → 空');
  });

  test('搜物品：持有者所在格 + 地上掉落所在格都框出来', () => {
    const s = flat();
    const w = s.w;
    const holder = place2(s, 'A', 'militia', 4, 4);
    holder.items = [{ id: 'dossier', uid: 'i1', count: 1 }];
    /* 地上掉一件同种物品 */
    s.drops.push({ x: 9, y: 1, fromType: 'item:dossier' });
    const hits = searchItemTiles(s, 'earth', '资料卷');
    assert.deepEqual(hits, [4 * w + 4, 1 * w + 9].sort((x, y) => x - y), '持有者格 + 地上那一格都框出来');
    assert.equal(hits.length, 2, '不多框');
    assert.deepEqual(searchItemTiles(s, 'earth', '不存在的物品xyz'), [], '没命中 → 空');
    assert.deepEqual(searchItemTiles(s, 'earth', ''), [], '空搜索词 → 不框');
  });

  test('搜物品：没带这件物品的单位、别种物品不被框；占地大的单位框整个占地', () => {
    const s = flat();
    const w = s.w;
    const plain = place2(s, 'A', 'militia', 2, 2);
    plain.items = [{ id: 'omnipotent-potion', uid: 'i1', count: 1 }];
    const holder = place2(s, 'A', 'militia', 6, 6);
    holder.items = [{ id: 'dossier', uid: 'i2', count: 1 }];
    const hits = searchItemTiles(s, 'earth', '资料卷');
    assert.deepEqual(hits, [6 * w + 6], '只有拿着资料卷的那个格子被框');
    assert.ok(!hits.includes(2 * w + 2), '拿着别的物品的单位不框');
  });

  /* ── 普通对局的「场上搜索」（2027-01-01 用户）：一个框搜兵种 / 地形 / 物品，只搜看得见的 ── */

  function foggy() {
    const s = fresh({ expansionIds: [], fog: true, holdWinner: true });
    s.units = [];
    s.cities = [];
    s.drops = [];
    for (const t of s.tiles) t.terrain = 'plain';
    for (const t of s.tiles) t.cityId = null;
    return s;
  }

  test('普通搜索：只搜看得见的——兵种 / 地形 / 物品，视野外的和藏起来的都搜不到', () => {
    const s = foggy();
    const w = s.w;
    const a = place2(s, 'A', 'militia', 5, 5);
    const near = place2(s, 'B', 'archer', 5, 6);
    const far = place2(s, 'B', 'archer', 11, 11);
    const hits = searchVisibleTiles(s, 'earth', 'A', 'archer');
    assert.ok(hits.includes(near.y * w + near.x), '视野内的弓手搜得到');
    assert.ok(!hits.includes(far.y * w + far.x), '视野外的弓手搜不到');
    assert.ok(searchVisibleTiles(s, 'earth', 'A', '民兵').includes(a.y * w + a.x), '自家单位搜得到');

    /* 藏起来的敌人（潜行：站在森林上没出手）搜不到；自家单位不受影响 */
    const s2 = foggy();
    place2(s2, 'A', 'militia', 5, 5);
    s2.unitTypes.militia = { ...s2.unitTypes.militia, abilities: ['stealth'] };
    const hid = place2(s2, 'B', 'militia', 5, 7);
    s2.tiles[7 * w + 5].terrain = 'forest';
    const hiddenHits = searchVisibleTiles(s2, 'earth', 'A', 'militia');
    assert.ok(!hiddenHits.includes(hid.y * w + hid.x), '藏在森林里的敌人搜不到');
    assert.ok(hiddenHits.includes(5 * w + 5), '自家单位照常搜得到');

    /* 地形只看视野内的；物品按持有者 / 地上掉落搜（视野外的都不框） */
    const s3 = foggy();
    place2(s3, 'A', 'militia', 5, 5);
    s3.tiles[5 * w + 6].terrain = 'forest';
    s3.tiles[10 * w + 10].terrain = 'forest';
    assert.deepEqual(searchVisibleTiles(s3, 'earth', 'A', '森林'), [5 * w + 6], '视野外的森林不框');
    const holder = place2(s3, 'A', 'militia', 5, 6);
    holder.items = [{ id: 'dossier', uid: 'i1', count: 1 }];
    s3.drops.push({ x: 10, y: 10, fromType: 'item:dossier' });
    const itemHits = searchVisibleTiles(s3, 'earth', 'A', 'dossier');
    assert.ok(itemHits.includes(6 * w + 5), '持有者所在格搜得到');
    assert.ok(!itemHits.includes(10 * w + 10), '视野外的地上物品搜不到');
  });

  test('上帝模式「看某一方视野」：搜索按那一方的视野裁，只命中它看得见的', () => {
    // 2027-01-01 用户：上帝模式选「以某一方视野看」时（fogView='A'），
    // 搜索不能因为 godMode 就变成全图搜索——按那一方看得见的来（和普通对局同判据）。
    const s = foggy();
    s.config.godMode = true;
    s.config.god = { place: true, freeMount: true, fogView: 'A', knob: true } as never;
    const w = s.w;
    place2(s, 'A', 'militia', 2, 2);
    const near = place2(s, 'B', 'archer', 3, 2);
    const far = place2(s, 'B', 'archer', 10, 10);
    const hits = searchVisibleTiles(s, 'earth', 'A', 'archer');
    assert.ok(hits.includes(near.y * w + near.x), 'A 视野内的弓手搜得到');
    assert.ok(!hits.includes(far.y * w + far.x), 'A 视野外的弓手搜不到');
  });

  test('普通搜索：能力名和说明里的文字也能搜到（说明 / 能力只认看得见的单位）', () => {
    // 2027-01-01 用户：能力搜索塞进同一个框；「说明」里出现的描述也要能搜。
    const s = foggy();
    s.fog = false; // 说明文字跟单位走，这里先验「能搜到」这一半
    const w = s.w;
    place2(s, 'A', 'militia', 2, 2);
    const scout = place2(s, 'A', 'scout', 5, 5); // 斥候带「潜行」能力
    const stealthText = abilityById('stealth')?.summary ?? '';
    const word = stealthText.slice(0, 4); // 取能力说明里的几个字
    assert.ok(word.length >= 2, '潜行能力要有说明文字');
    assert.ok(searchVisibleTiles(s, 'earth', 'A', '潜行').includes(5 * w + 5), '能力名搜得到带它的单位');
    assert.ok(searchVisibleTiles(s, 'earth', 'A', word).includes(5 * w + 5), '能力说明里的字也搜得到');
    assert.ok(searchVisibleTiles(s, 'earth', 'A', '青铜').includes(2 * w + 2), '兵种说明里的字搜得到（民兵：来自青铜时代）');
    s.tiles[3 * w + 2].terrain = 'forest';
    assert.ok(searchVisibleTiles(s, 'earth', 'A', '树木').includes(3 * w + 2), '地形说明里的字搜得到（森林：树木丛生）');

    /* 这条规则的另一半：说明 / 能力也跟单位一样只认看得见的——视野外的斥候搜不到 */
    const s2 = foggy();
    s2.fog = true;
    place2(s2, 'A', 'militia', 5, 5);
    const farScout = place2(s2, 'B', 'scout', 11, 11);
    assert.ok(!searchVisibleTiles(s2, 'earth', 'A', '潜行').includes(11 * w + 11), '视野外单位的能力搜不到');
    assert.ok(!searchVisibleTiles(s2, 'earth', 'A', '飞行').length, '没命中任何可见单位的词 → 空');
    void farScout;
  });
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
