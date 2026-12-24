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
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
