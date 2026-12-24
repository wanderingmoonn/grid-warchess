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
  DOSSIER_HOLDER_DEPTH,
  DOSSIER_HOLDER_ABILITY_DEF,
} from '../../../src/core/containment/dossier/index.ts';
import { unfieldedContainmentOf, setUnfieldedCandidateSource } from '../../../src/core/containment/spiral-road/index.ts';
import { buildUnfieldedCandidates } from '../../../src/core/containment/index.ts';
import { pickPlacement, pickItemPlacement, pickSpiralRoadCells } from '../../../src/core/containment/placement.ts';
import { abilityApi } from '../../../src/core/rules.ts';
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

export function runPlacementAudit(): void {
  console.log('\n收容 · 进场落点（主体 / 变体·衍生物 / 新落点规则）');
}

/** 收容物「进场主体」与落点回归用例（2026-12-23 用户定） */
export function runPlacementCases(): void {
  test('进场主体：否决人类→鸡人（非卵）、献祭池→地形（非收割者）、现实稳定锚→建筑（非可移动/单兵）、弹力球→兵种（非物品）', () => {
    const cands = buildUnfieldedCandidates();
    const byName = (n: string) => cands.find((c) => c.name === n);
    assert.deepEqual(byName('否决人类')!.main, { kind: 'unit', id: 'chicken-human' }, '否决人类主体=鸡人');
    assert.deepEqual(byName('献祭池')!.main, { kind: 'terrain', id: 'sacrifice-pool' }, '献祭池主体=地形');
    assert.deepEqual(byName('现实稳定锚')!.main, { kind: 'unit', id: 'reality-anchor' }, '现实稳定锚主体=建筑');
    assert.deepEqual(byName('弹力球')!.main, { kind: 'unit', id: 'bouncy-ball' }, '弹力球主体=兵种');
    /* 衍生物仍在 forms 里（扫描「在场」用），但不在 main 里 */
    assert.ok(byName('否决人类')!.forms.some((f) => f.id === 'chicken-egg'), '卵在 forms');
    assert.ok(byName('献祭池')!.forms.some((f) => f.id === 'reaper'), '收割者在 forms');
    assert.ok(byName('现实稳定锚')!.forms.some((f) => f.id === 'reality-anchor-cart'), '可移动锚在 forms');
  });

  test('落点：城市附近（现实稳定锚 / 烤面包机 / 资料卷 / 弹力球）', () => {
    const s = fresh({ expansionIds: ['containment'], holdWinner: true });
    s.current = 'A';
    s.cities.push({ id: 'c1', owner: 'A', x: 10, y: 10, size: 2, hp: 50, era: 1, name: 'T' } as never);
    for (const [kind, id] of [['unit', 'reality-anchor'], ['item', 'toaster'], ['item', 'dossier'], ['unit', 'bouncy-ball'], ['item', 'bouncy-ball']] as const) {
      const at = kind === 'unit' ? pickPlacement(s, id, abilityApi.hashPick) : pickItemPlacement(s, id, abilityApi.hashPick);
      assert.ok(at, `${id} 有落点`);
      assert.ok(Math.abs(at!.x - 10) <= 4 && Math.abs(at!.y - 10) <= 4, `${id} 落在城市附近（${at!.x},${at!.y}）`);
    }
  });

  test('落点：动力装甲 → 无单兵 AI 的收容物附近（现实稳定锚不再算：它现在带自己的阵营）；无它 → 城市附近', () => {
    const s = fresh({ expansionIds: ['containment'], holdWinner: true });
    s.current = 'A';
    s.cities = [];
    s.units.push({ id: 'u1', type: 'reality-anchor', owner: 'A', x: 8, y: 8, hp: 120, kills: 0, moved: false, acted: false } as never);
    const at = pickItemPlacement(s, 'absolute-repulse-power-armor', abilityApi.hashPick);
    assert.ok(at, '有落点');
    /* 2026-12-25：现实稳定锚带 seat（自己的收容物阵营）→ 不再算「无单兵 AI 的收容物」→ 不走「附近」兜底 */
    assert.ok(!(Math.abs(at!.x - 8) <= 2 && Math.abs(at!.y - 8) <= 2), `现实稳定锚带席后不算「无 AI 收容物」，不该落在它旁边（${at!.x},${at!.y}）`);
    const s2 = fresh({ expansionIds: ['containment'], holdWinner: true });
    s2.current = 'A';
    s2.cities = [];
    s2.units.push({ id: 'c1', type: 'tower', owner: 'A', x: 10, y: 10, hp: 50, kills: 0, moved: false, acted: false } as never);
    /* 只有带单兵 AI 的收容物（雕像）在场时 → 不靠近它，改走城市附近/兜底 */
    s2.units.push({ id: 's1', type: 'statue', owner: 'A', x: 8, y: 8, hp: 100, kills: 0, moved: false, acted: false } as never);
    const at2 = pickItemPlacement(s2, 'absolute-repulse-power-armor', abilityApi.hashPick);
    assert.ok(at2, '仍有落点（没有无 AI 收容物 → 走兜底）');
  });

  test('「资料卷持有者」带信息深度 42（「翻阅」召唤时当来源能力）', () => {
    assert.equal(DOSSIER_HOLDER_ABILITY_DEF.infoDepth, DOSSIER_HOLDER_DEPTH, '深度挂在能力定义上');
    assert.equal(DOSSIER_HOLDER_DEPTH, 42, '作者定：42');
  });

  test('落点：螺旋路 → 找 5×5 平原整块覆盖（25 格）', () => {
    const s = fresh({ expansionIds: ['containment'], holdWinner: true });
    const cells = pickSpiralRoadCells(s, abilityApi.hashPick);
    assert.equal(cells?.length, 25, '5×5 整数格');
    const xs = new Set(cells!.map((c) => c.x));
    const ys = new Set(cells!.map((c) => c.y));
    assert.equal(xs.size, 5, '宽 5');
    assert.equal(ys.size, 5, '高 5');
  });
}
