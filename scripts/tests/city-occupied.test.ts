// @ts-nocheck
/**
 * 同格循环点选的两条规则：
 *   1. 城 4 格全被占时「最后一个出兵位」的保护撤掉——在城里盖建筑不再被拦（2026-12-16）；
 *   2. 同格循环点选（2026-12-31 用户改成通用）：
 *        - 任何一格反复点都按 空中层 → 陆军 → 建筑 → 城市 → 海军 → 水下 → 地形 翻；
 *        - 某几类没有就跳过；城市这一格属于城就参与（不再要求「4 格全占」）；
 *        - 地上有物品时「地形」也在循环里。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/city-occupied.test.ts`
 */
import { pathToFileURL } from 'node:url';
import { test, assert, stats } from './support.ts';
import { createMatch, DEFAULT_CONFIG } from '../../src/core/setup.ts';
import { buildSiteError, cityTiles } from '../../src/core/rules.ts';
import { cyclePick, sortForPickCycle, pickOrderRank } from '../../src/ui/unit-stack.ts';

export function run() {
  test('城里盖建筑：城只剩最后一个出兵位时不再被拦（保护已撤掉）', () => {
    const s = createMatch({ ...DEFAULT_CONFIG }, 1);
    s.current = 'A';
    const city = s.cities.find((c: any) => c.owner === 'A')!;
    const tiles = cityTiles(city);
    // 城 4 格里 3 格站了兵，第 4 格留给建筑
    const def = s.unitTypes.militia;
    for (let i = 0; i < 3; i += 1) {
      s.units.push({ id: `p${i}`, type: 'militia', owner: 'A', x: tiles[i].x, y: tiles[i].y, hp: def.maxHp, kills: 0, moved: false, acted: false } as any);
    }
    const builder = { id: 'bz', type: 'foreman', owner: 'A', x: tiles[3].x, y: tiles[3].y, hp: 26, kills: 0, moved: false, acted: false } as any;
    // 所有建筑都试一遍：只要不是"地形/位置"类的理由，就不该出现"最后一个出兵位"
    for (const b of Object.values(s.unitTypes) as any[]) {
      if (b.category !== 'building' || b.bridges) continue;
      const err = buildSiteError(s, b, builder, tiles[3].x, tiles[3].y);
      if (err) assert.ok(!/最后一个出兵位/.test(err), `不该再以"最后一个出兵位"拦建造：${b.name} → ${err}`);
    }
  });

  test('同格循环点选：连点同一格 = 单位们 → 城市 → 地形 → 回到第一个单位', () => {
    // 一格上有 2 个单位 + 一座城 + 地上有物品：连点按 单位 → 单位 → 城市 → 地形 循环
    let prev: any = null;
    const picks: Array<string | 'city' | 'tile' | null> = [];
    for (let k = 0; k < 8; k += 1) {
      const r = cyclePick(prev, 100, ['u1', 'u2'], 'city:1', true);
      prev = r.next;
      picks.push(r.picked);
    }
    assert.deepEqual(
      picks,
      ['u1', 'u2', 'city', 'tile', 'u1', 'u2', 'city', 'tile'],
      '连点同一格：单位 → 单位 → 城市 → 地形 → 循环',
    );
  });

  test('城格里站了 1 个单位（没占满 4 格）也能翻到城市——只要这一格是城的格子', () => {
    // 2026-12-31 用户：城里站了一个兵就永远翻不到城是 bug。城市只要在循环列表里（不再要求 cityOccupied），
    // 连点同一格就一定能翻到。
    let prev: any = null;
    const picks: Array<string | 'city' | null> = [];
    for (let k = 0; k < 4; k += 1) {
      const r = cyclePick(prev, 7, ['u1'], 'city:1');
      prev = r.next;
      picks.push(r.picked);
    }
    assert.deepEqual(picks, ['u1', 'city', 'u1', 'city'], '单位 → 城市 → 循环');
  });

  test('没有城市的一格就只翻单位；没单位没城市时什么也不选', () => {
    let prev: any = null;
    const picks: string[] = [];
    for (let k = 0; k < 3; k += 1) {
      const r = cyclePick(prev, 7, ['u1', 'u2'], null);
      prev = r.next;
      picks.push(r.picked as string);
    }
    assert.deepEqual(picks, ['u1', 'u2', 'u1'], '没有城市参与时只翻单位');
    const none = cyclePick(null, 7, [], null, false);
    assert.equal(none.picked, null);
    assert.equal(none.next, null);
  });

  test('同格循环顺序：空中层 → 陆军 → 建筑 → 城市 → 海军 → 水下 → 地形', () => {
    /* 2026-12-31 用户定的顺序。用 sortForPickCycle 排一遍；不依赖具体兵种 id，只造最小单位对象。 */
    const s = createMatch({ ...DEFAULT_CONFIG }, 1);
    const s2 = s;
    s2.unitTypes.fakeAir = { id: 'fakeAir', name: '空', category: 'combat', abilities: ['fly-over'] } as any;
    s2.unitTypes.fakeGround = { id: 'fakeGround', name: '陆', category: 'combat' } as any;
    s2.unitTypes.fakeBuild = { id: 'fakeBuild', name: '建', category: 'building' } as any;
    s2.unitTypes.fakeShip = { id: 'fakeShip', name: '海', category: 'combat', abilities: ['naval-surface'] } as any;
    s2.unitTypes.fakeSub = { id: 'fakeSub', name: '潜', category: 'combat', layer: 'underwater', abilities: ['naval-surface', 'naval-underwater'] } as any;
    const mk = (id: string, type: string) => ({ id, type, owner: 'A', x: 1, y: 1, hp: 1, kills: 0, moved: false, acted: false }) as any;
    const orderedUnits = sortForPickCycle(s2, [
      mk('u1', 'fakeSub'), mk('u2', 'fakeShip'), mk('u3', 'fakeBuild'), mk('u4', 'fakeGround'), mk('u5', 'fakeAir'),
    ] as any);
    const ordered = orderedUnits.map((u: any) => u.id);
    assert.deepEqual(ordered, ['u5', 'u4', 'u3', 'u2', 'u1'], '空中层 → 陆军 → 建筑 → 海军 → 水下');
    /* 城市插在「建筑」之后、「海军」之前；地形排最后 */
    const ranks: Record<string, number> = {};
    for (const u of orderedUnits as any[]) ranks[u.id] = pickOrderRank(s2, u);
    let prev: any = null;
    const picks: Array<string | 'city' | 'tile' | null> = [];
    for (let k = 0; k < 7; k += 1) {
      const r = cyclePick(prev, 5, ordered, 'city:c1', true, ranks);
      prev = r.next;
      picks.push(r.picked);
    }
    assert.deepEqual(picks, ['u5', 'u4', 'u3', 'city', 'u2', 'u1', 'tile'], '城市在建筑后、海军前；地形在最后');
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
