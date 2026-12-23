/**
 * 收容物「资料卷」规则用例。
 *
 * 口径：
 *   · 物品 `dossier` 进背包 → 持有者获得能力 `dossier-holder` + 技能「翻阅」（`dossier-browse`）；
 *   · 「翻阅」冷却 = 3 回合（`skillCd['dossier-browse'] = 3`）；
 *   · 使用后随机召唤一只**未进场**的收容物（同螺旋路的放出：`unfieldedContainmentOf` /
 *     `releaseIntoMatch`）；未进场清单空 → 拒绝；
 *   · 不消耗物品（无限次，冷却管频率）。
 */
import { applyAction, refreshMemory, activeSkillsOf, unitAbilityIdsOf } from '../../../src/core/rules.ts';
import {
  DOSSIER,
  DOSSIER_SKILL,
  DOSSIER_COOLDOWN,
  DOSSIER_HOLDER_ABILITY,
} from '../../../src/core/containment/dossier/index.ts';
import { unfieldedContainmentOf, setUnfieldedCandidateSource } from '../../../src/core/containment/spiral-road/index.ts';
import { buildUnfieldedCandidates } from '../../../src/core/containment/index.ts';
import { test, assert, fresh, place2 } from '../support.ts';
import { addItem } from '../../../src/core/items.ts';

function flat() {
  const s = fresh({ expansionIds: ['containment'], holdWinner: true });
  for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
  s.cities = [];
  for (const t of s.tiles) t.cityId = null;
  s.units = [];
  s.drops = [];
  s.current = 'A';
  return s;
}

export function run() {
  console.log('\n收容 · 资料卷（物品型：每 3 回合随机召唤一只未进场收容物）');

  test('资料卷：物品进本局、持有者获得能力 + 「翻阅」技能（冷却 3）', () => {
    const s = flat();
    assert.ok(s.itemTable?.[DOSSIER], '物品 dossier 在物品表里');
    const u = place2(s, 'A', 'militia', 10, 10);
    addItem(s, u, DOSSIER);
    refreshMemory(s);
    assert.ok(unitAbilityIdsOf(s, u).includes(DOSSIER_HOLDER_ABILITY), '持有者获得 dossier-holder 能力');
    const skills = activeSkillsOf(s, u);
    const browse = skills.find((k) => k.def.id === DOSSIER_SKILL);
    assert.ok(browse, '持有者有「翻阅」技能');
    assert.equal(browse!.def.cooldown, DOSSIER_COOLDOWN, '冷却 = 3');
    assert.equal(browse!.ready, true, '初始就绪');
  });

  test('翻阅：随机召唤一只未进场的收容物（未进场清单 -1）', () => {
    const s = flat();
    const u = place2(s, 'A', 'militia', 10, 10);
    addItem(s, u, DOSSIER);
    refreshMemory(s);
    const before = unfieldedContainmentOf(s).length;
    assert.ok(before > 0, '开局有一批未进场的收容物');
    const r = applyAction(s, { type: 'HERO_SKILL', unitId: u.id, skillId: DOSSIER_SKILL } as never);
    assert.ok(r.ok, r.ok ? '' : `翻阅失败：${r.reason}`);
    if (!r.ok) return;
    const after = unfieldedContainmentOf(r.state).length;
    assert.equal(after, before - 1, '少了一只未进场的');
    const u2 = r.state.units.find((x) => x.id === u.id)!;
    assert.equal(u2.skillCd?.[DOSSIER_SKILL], DOSSIER_COOLDOWN, '用完进冷却 3');
    assert.ok((u2.items ?? []).some((it) => it.id === DOSSIER), '资料卷不消耗（还在背包）');
  });

  test('翻阅：冷却中不能再用（要等 3 回合）', () => {
    const s = flat();
    const u = place2(s, 'A', 'militia', 10, 10);
    addItem(s, u, DOSSIER);
    refreshMemory(s);
    const r = applyAction(s, { type: 'HERO_SKILL', unitId: u.id, skillId: DOSSIER_SKILL } as never);
    assert.ok(r.ok, '第一次成功');
    if (!r.ok) return;
    /* 清掉「这一回合已经放过技能」的标记（换一回合的等价做法），再看冷却是否还在挡 */
    const st = r.state;
    st.units.find((x) => x.id === u.id)!.skillTurn = -1;
    const r2 = applyAction(st, { type: 'HERO_SKILL', unitId: u.id, skillId: DOSSIER_SKILL } as never);
    assert.equal(r2.ok, false, '冷却中再放被拒');
    if (!r2.ok) assert.ok(/等 3 回合/.test(r2.reason ?? ''), `理由是冷却：${r2.reason}`);
  });

  test('翻开：场上没有未进场收容物了 → 拒绝（用空候选源模拟）', () => {
    const s = flat();
    const u = place2(s, 'A', 'militia', 10, 10);
    addItem(s, u, DOSSIER);
    refreshMemory(s);
    /* 模拟「所有收容物都已在场」：临时把候选源设成空 */
    setUnfieldedCandidateSource(() => []);
    try {
      assert.equal(unfieldedContainmentOf(s).length, 0, '清单为空');
      const r = applyAction(s, { type: 'HERO_SKILL', unitId: u.id, skillId: DOSSIER_SKILL } as never);
      assert.equal(r.ok, false, '没有可召唤的 → 拒绝');
      if (!r.ok) assert.ok(/没有未进场的收容物/.test(r.reason ?? ''), `理由：${r.reason}`);
    } finally {
      /* 恢复候选源 */
      setUnfieldedCandidateSource(() => buildUnfieldedCandidates());
    }
  });
}
