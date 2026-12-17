// @ts-nocheck
/**
 * 「收容」第三只收容物「恐怖老人」（horror-elder）的用例。
 * 设计定稿：`docs/DESIGN-CONTAINMENT-3RD-2026-12-17.md`。
 * 单独跑：node --experimental-strip-types scripts/tests/packs/elder.test.ts
 */
import { pathToFileURL } from 'node:url';
import { test, assert, fresh, place2, stats } from '../support.ts';
import { expansionById } from '../../../src/core/expansions.ts';
import { refreshMemory, isUnitUncontrolled, attacksPerTurn, effectiveStats } from '../../../src/core/rules.ts';

function flat() {
  const s = fresh({ expansionIds: ['containment'] });
  for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
  s.units = [];
  refreshMemory(s);
  return s;
}

export function run() {
  console.log('\n恐怖老人（horror-elder）');

  test('T0 数值：生命 130 / 护甲 100 / 攻击 30 / 移动 3 / 射程 2 / 溅射 1 / 视野 5', () => {
    const s = flat();
    const d = s.unitTypes['horror-elder'];
    assert.ok(d, 'horror-elder 应该进 unitTypes');
    assert.equal(d.maxHp, 130);
    assert.equal(d.armor, 100);
    assert.equal(d.atk, 30);
    assert.equal(d.move, 3);
    assert.equal(d.range, 2);
    assert.equal(d.splash, 1, '溅射半径 1');
    assert.equal(d.vision, 5);
  });

  test('T0 出处：不可造、不受控、有友伤、超感知 + 五个专属能力', () => {
    const s = flat();
    const d = s.unitTypes['horror-elder'];
    assert.equal(d.summonedOnly, true);
    assert.equal(d.canHitAllies, true, '有友伤');
    assert.deepEqual(
      [...d.abilities].sort(),
      ['elder-decay', 'elder-hunt', 'elder-phase', 'elder-return', 'elder-revive', 'super-sense'].sort(),
      '穿墙/衰朽/捕猎/复苏/回归 + 超感知',
    );
    const e = place2(s, 'B', 'horror-elder', 5, 5);
    assert.equal(isUnitUncontrolled(e, d), true, '不受玩家控制');
    assert.equal(attacksPerTurn(s, e), 1);
  });

  test('T0 扩展包登记：五个能力登记在收容包里（规则书/兵种面板能查到）', () => {
    const ex = expansionById('containment');
    const ids = (ex.abilities ?? []).map((a) => a.id);
    for (const id of ['elder-phase', 'elder-decay', 'elder-hunt', 'elder-revive', 'elder-return']) {
      assert.ok(ids.includes(id), `能力 ${id} 要在 CONTAINMENT.abilities 里`);
    }
    assert.ok((ex.units ?? []).some((u) => u.id === 'horror-elder'), '恐怖老人兵种要在 CONTAINMENT.units 里');
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
