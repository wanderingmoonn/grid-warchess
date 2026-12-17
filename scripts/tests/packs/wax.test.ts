// @ts-nocheck
/**
 * 「收容」第二只收容物「增殖蜡像」（wax-effigy）的用例。
 *
 * 设计定稿：`docs/DESIGN-CONTAINMENT-WAX-2026-12-17.md`。
 * 单独跑：`node --experimental-strip-types scripts/tests/packs/wax.test.ts`
 */
import { pathToFileURL } from 'node:url';
import { test, assert, fresh, place2, stats } from '../support.ts';
import { expansionById } from '../../../src/core/expansions.ts';
import { refreshMemory, isUnitUncontrolled, attacksPerTurn } from '../../../src/core/rules.ts';

function flat() {
  const s = fresh({ expansionIds: ['containment'] });
  for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
  s.units = [];
  refreshMemory(s);
  return s;
}

export function run() {
  console.log('\n增殖蜡像（wax-effigy）');

  test('S0 数值：生命 30 / 护甲 5 / 移动 3 / 射程 1 / 视野 4 / 攻击 10 / 攻次 1 / 无溅射', () => {
    const s = flat();
    const d = s.unitTypes['wax-effigy'];
    assert.ok(d, 'wax-effigy 应该进 unitTypes');
    assert.equal(d.maxHp, 30);
    assert.equal(d.armor, 5);
    assert.equal(d.move, 3);
    assert.equal(d.range, 1);
    assert.equal(d.vision, 4);
    assert.equal(d.atk, 10);
    assert.equal(d.burst, 1);
    assert.ok(!d.splash && (d.splashRadius ?? 0) === 0, '没有溅射半径');
  });

  test('S0 出处：不可造、不受控制、有友伤、能力=增殖/同化/熔甲', () => {
    const s = flat();
    const d = s.unitTypes['wax-effigy'];
    assert.equal(d.summonedOnly, true, '不可造（只能由关卡生成）');
    assert.equal(d.canHitAllies, true, '有友伤');
    assert.deepEqual(d.abilities, ['wax-proliferate', 'wax-assimilate', 'wax-melt-armor'], '增殖 + 同化 + 熔甲');
    const w = place2(s, 'B', 'wax-effigy', 5, 5);
    assert.equal(isUnitUncontrolled(w, d), true, '不受玩家控制');
    assert.equal(attacksPerTurn(s, w), 1, '每回合攻击次数 1');
  });

  test('S0 扩展包登记：三个能力登记在收容包里（规则书/兵种面板能查到）', () => {
    const e = expansionById('containment');
    assert.ok(e, '收容包在');
    const ids = (e.abilities ?? []).map((a) => a.id);
    for (const id of ['wax-proliferate', 'wax-assimilate', 'wax-melt-armor']) {
      assert.ok(ids.includes(id), `能力 ${id} 要在 CONTAINMENT.abilities 里`);
    }
    assert.ok((e.units ?? []).some((u) => u.id === 'wax-effigy'), '蜡像兵种要在 CONTAINMENT.units 里');
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
