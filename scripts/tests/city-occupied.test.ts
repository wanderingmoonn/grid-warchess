// @ts-nocheck
/**
 * 城 4 格全被占时的两条规则（2026-12-16 用户）：
 *   1. 「最后一个出兵位」的保护撤掉——在城里盖建筑不再被拦（城全占满是玩家自己的选择）；
 *   2. 同格循环点选：城 4 格全被单位占满时，连点同一格会翻完所有单位后轮到"城市"。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/city-occupied.test.ts`
 */
import { pathToFileURL } from 'node:url';
import { test, assert, stats } from './support.ts';
import { createMatch, DEFAULT_CONFIG } from '../../src/core/setup.ts';
import { buildSiteError, cityTiles } from '../../src/core/rules.ts';
import { cyclePick } from '../../src/ui/unit-stack.ts';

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

  test('城 4 格全被占：同格循环点选 = 先翻完单位、最后才轮到城市', () => {
    // 一座 4 格全被 2 个单位占满的城：第 1 点单位 A、第 2 点单位 B、第 3 点城市（回来再循环）
    const key = 100;
    let prev: any = null;
    const picks: Array<string | 'city' | null> = [];
    for (let k = 0; k < 6; k += 1) {
      const r = cyclePick(prev, key, ['u1', 'u2'], 'city:1');
      prev = r.next;
      picks.push(r.picked);
    }
    assert.deepEqual(picks, ['u1', 'u2', 'city', 'u1', 'u2', 'city'], '连点同一格：单位 → 单位 → 城市 → 循环');
  });

  test('城市 4 格只占了一部分（没标记全占）时不进循环——点到的就是那个单位', () => {
    // 没有 cityOccupied 时 main.ts 不走 cyclePick；这里验 cyclePick 在 cityId=null 时只翻单位
    let prev: any = null;
    const picks: string[] = [];
    for (let k = 0; k < 3; k += 1) {
      const r = cyclePick(prev, 7, ['u1', 'u2'], null);
      prev = r.next;
      picks.push(r.picked as string);
    }
    assert.deepEqual(picks, ['u1', 'u2', 'u1'], '没有城市参与时只翻单位');
  });

  test('一格地上有物品时：连点同一格会翻到「地形」（排在单位、城市之后）', () => {
    // 2026-12-30 用户：物品掉在城里时点不到，循环点同一格要能翻到「地形」看地上的物品
    let prev: any = null;
    const picks: Array<string | 'city' | 'tile' | null> = [];
    for (let k = 0; k < 8; k += 1) {
      const r = cyclePick(prev, 9, ['u1', 'u2'], 'city:1', true);
      prev = r.next;
      picks.push(r.picked);
    }
    assert.deepEqual(
      picks,
      ['u1', 'u2', 'city', 'tile', 'u1', 'u2', 'city', 'tile'],
      '连点同一格：单位 → 单位 → 城市 → 地形 → 循环',
    );
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
