// @ts-nocheck
/**
 * 「收容」扩展包（2026-12-16 立项）的用例。
 *
 * 现在包是**空包骨架**：只有登记，还没有兵种。
 * 这一组只守两件"包本身"的事：
 *   1. 它登记在 EXPANSIONS 里、能按 id 查到（不然关卡写 require 都找不到它）；
 *   2. 它眼下的状态是"空包骨架"——不是被改坏了。
 *
 * 收容物的规则用例（打不死、单兵 AI、收容目标）等第一只收容物做出来再写。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/packs/containment.test.ts`
 */
import { pathToFileURL } from 'node:url';
import { test, assert, stats } from '../support.ts';
import { EXPANSIONS, expansionById, enabledExpansionIds } from '../../../src/core/expansions.ts';
import { createMatch, DEFAULT_CONFIG } from '../../../src/core/setup.ts';

export function run() {
  console.log('\n收容扩展包');

  test('收容包登记在扩展表里，按 id 查得到', () => {
    const e = expansionById('containment');
    assert.ok(e, '收容包应该登记在 EXPANSIONS 里（不然关卡的 require 找不到它）');
    assert.equal(e.name, '收容');
    // 面板那一行有长度上限（开局面板一行放不下 30 字以上）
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

  test('空包骨架：还没有收容物，也没有半截钩子', () => {
    const e = expansionById('containment')!;
    assert.equal((e.units ?? []).length, 0, '第一只收容物还没做，units 应该是空的');
    assert.equal(Object.keys(e.hooks ?? {}).length, 0, '骨架期不该有半截钩子');
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
