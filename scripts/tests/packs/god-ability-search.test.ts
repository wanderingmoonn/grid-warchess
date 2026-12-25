// @ts-nocheck
/**
 * 上帝模式「细则修改 → 搜场上能力」（2026-12-25 用户）：按名字搜场上能力，框出带着它的单位所在格。
 *
 * 只钉规则：
 *   · 搜索词命中**能力名 / id / 说明**（多词按「且」、大小写不敏感）；
 *   · 「带着它的单位」= 兵种自带能力（减去 abilitiesOff 屏蔽名单）+ extraAbilities；
 *   · 命中 → 返回那个单位占的全部格子（1×1 一格；2×2 四格）；
 *   · 空词 → 空；只在当前这张图上找；
 *   · 被 abilitiesOff 屏蔽掉的能力不再算「带着它」。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/packs/god-ability-search.test.ts`
 */
import { test, assert, stats, fresh, place2 } from '../support.ts';
import { searchAbilityTiles } from '../../../src/ui/god-search.ts';

export function run() {
  console.log('\n上帝模式 · 搜场上能力（框格）');

  test('按能力名搜：带着它的单位所在格被框出来；没带的单位不被框', () => {
    const s = fresh({ expansionIds: ['containment'], godMode: true });
    s.units = [];
    const a = place2(s, 'A', 'militia', 2, 3);
    const b = place2(s, 'B', 'militia', 7, 7);
    a.extraAbilities = ['lucky'];
    const tiles = searchAbilityTiles(s, 'earth', '幸运儿');
    assert.ok(tiles.length > 0, '搜「幸运儿」命中格子');
    const w = s.w ?? 20;
    assert.ok(tiles.includes(3 * w + 2), '带着幸运儿的 A（2,3）那一格在命中里');
    assert.equal(tiles.includes(7 * w + 7), false, '没带幸运儿的 B 不被框');
    assert.ok(b);
  });

  test('兵种自带的能力也算（先天），被 abilitiesOff 屏蔽掉后不算', () => {
    const s = fresh({ expansionIds: ['containment'], godMode: true });
    s.units = [];
    s.unitTypes = { ...s.unitTypes, militia: { ...s.unitTypes.militia, abilities: ['lucky'] } };
    const a = place2(s, 'A', 'militia', 2, 3);
    assert.ok(searchAbilityTiles(s, 'earth', '幸运儿').length > 0, '先天性也能被搜到');
    a.abilitiesOff = ['lucky'];
    assert.equal(searchAbilityTiles(s, 'earth', '幸运儿').length, 0, '被屏蔽后不再算');
  });

  test('空搜索词 → 不框任何格；搜索词去别处 → 0 格', () => {
    const s = fresh({ expansionIds: ['containment'], godMode: true });
    s.units = [];
    const a = place2(s, 'A', 'militia', 2, 3);
    a.extraAbilities = ['lucky'];
    assert.equal(searchAbilityTiles(s, 'earth', '   ').length, 0);
    assert.equal(searchAbilityTiles(s, 'earth', '不存在的词').length, 0);
  });

  test('按说明也能命中（和细则修改弹窗的搜索同口径）', () => {
    const s = fresh({ expansionIds: ['containment'], godMode: true });
    s.units = [];
    const a = place2(s, 'A', 'militia', 2, 3);
    a.extraAbilities = ['lucky'];
    const tiles = searchAbilityTiles(s, 'earth', '主目标');
    assert.ok(tiles.some((i) => i === 3 * (s.w ?? 20) + 2), '说明里含「主目标」也能命中幸运儿所在的单位');
  });
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
