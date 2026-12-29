// @ts-nocheck
/**
 * 上帝模式「细则修改 · 能力管理」（2026-12-25 用户）的规则/工具用例：
 *   · `addExtraAbility` 往单位 `extraAbilities` 加一条；`removeExtraAbility` 删掉一条；
 *   · 加能力不碰别的字段；删到空时 `extraAbilities` 字段消失；
 *   · 不存在的单位 / 能力给出原因；重复加是幂等（不重复）。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/packs/god-abilities.test.ts`
 */
import { test, assert, stats, fresh, place2 } from '../support.ts';
import { addExtraAbility, removeExtraAbility } from '../../../src/core/sandbox.ts';

export function run() {
  console.log('\n上帝模式 · 细则修改 · 能力管理');

  test('给单位加一条能力：写进 extraAbilities', () => {
    const s = fresh({ expansionIds: ['containment'], godMode: true });
    s.units = [];
    const u = place2(s, 'A', 'militia', 1, 1);
    const r = addExtraAbility(s, u.id, 'lucky');
    assert.equal(r.ok, true, r.ok ? '' : r.reason);
    const after = r.state.units.find((x) => x.id === u.id);
    assert.deepEqual(after.extraAbilities, ['lucky']);
  });

  test('重复加同一条能力不叠加（幂等）', () => {
    const s = fresh({ expansionIds: ['containment'], godMode: true });
    s.units = [];
    const u = place2(s, 'A', 'militia', 1, 1);
    const r1 = addExtraAbility(s, u.id, 'lucky');
    const r2 = addExtraAbility(r1.state, u.id, 'lucky');
    assert.equal(r2.ok, true);
    const after = r2.state.units.find((x) => x.id === u.id);
    assert.equal(after.extraAbilities.length, 1);
  });

  test('删掉身上的一条能力；删到空时 extraAbilities 字段消失', () => {
    const s = fresh({ expansionIds: ['containment'], godMode: true });
    s.units = [];
    const u = place2(s, 'A', 'militia', 1, 1);
    const r1 = addExtraAbility(s, u.id, 'lucky');
    const r2 = addExtraAbility(r1.state, u.id, 'spoon');
    const r3 = removeExtraAbility(r2.state, u.id, 'lucky');
    assert.equal(r3.ok, true);
    const after3 = r3.state.units.find((x) => x.id === u.id);
    assert.deepEqual(after3.extraAbilities, ['spoon']);
    const r4 = removeExtraAbility(r3.state, u.id, 'spoon');
    const after4 = r4.state.units.find((x) => x.id === u.id);
    assert.equal(after4.extraAbilities, undefined, '删空后字段消失');
  });

  test('不存在的单位 / 身上没有的能力：返回原因，不改局面', () => {
    const s = fresh({ expansionIds: ['containment'], godMode: true });
    s.units = [];
    const u = place2(s, 'A', 'militia', 1, 1);
    assert.equal(addExtraAbility(s, 'nope', 'lucky').ok, false);
    assert.equal(removeExtraAbility(s, u.id, 'lucky').ok, false);
    assert.equal(addExtraAbility(s, u.id, '').ok, false);
  });

  test('先天能力也能删：记进 abilitiesOff（屏蔽名单），之后单位不再拥有它；再加回来 = 取消屏蔽', () => {
    const s = fresh({ expansionIds: ['containment'], godMode: true });
    s.units = [];
    const u = place2(s, 'A', 'militia', 1, 1);
    // 给这个兵种塞一条先天能力（真兵种的 abilities 由兵种表定；测试里模拟「兵种自带」）
    s.unitTypes = { ...s.unitTypes, militia: { ...s.unitTypes.militia, abilities: ['lucky'] } };
    const r1 = removeExtraAbility(s, u.id, 'lucky');
    assert.equal(r1.ok, true, r1.ok ? '' : r1.reason);
    const after = r1.state.units.find((x) => x.id === u.id);
    assert.deepEqual(after.abilitiesOff, ['lucky'], '先天性删除 = 记进屏蔽名单');
    const r2 = addExtraAbility(r1.state, u.id, 'lucky');
    assert.equal(r2.ok, true);
    const back = r2.state.units.find((x) => x.id === u.id);
    assert.equal((back.abilitiesOff ?? []).includes('lucky'), false, '再加回来 = 取消屏蔽');
  });

  test('加能力不动单位的其它字段（血量/坐标/兵种）', () => {
    const s = fresh({ expansionIds: ['containment'], godMode: true });
    s.units = [];
    const u = place2(s, 'A', 'militia', 2, 3);
    u.hp = 17;
    const r = addExtraAbility(s, u.id, 'lucky');
    const after = r.state.units.find((x) => x.id === u.id);
    assert.equal(after.hp, 17);
    assert.equal(after.x, 2);
    assert.equal(after.y, 3);
    assert.equal(after.type, 'militia');
  });
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
