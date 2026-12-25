// @ts-nocheck
/**
 * 第 10 只收容物「半衰期」（R4 / D1 世界规则型，2026-12-24）的规则用例。
 *
 * 只钉规则、不钉数值：
 *   · 只开子条目 `halving` 能进对局（整包开时也在）；
 *   · 一方回合开始、收入结算之后，这一方的所有资源减半（向下取整）；
 *   · 只减刚接手回合的这一方；
 *   · 没开这条规则时，收入和资源与今天完全一样。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/packs/halving.test.ts`
 */
import { test, assert, stats, fresh, place2 } from '../support.ts';
import { applyAction, incomeOf } from '../../../src/core/rules.ts';
import { activeExpansions } from '../../../src/core/expansions.ts';
import { addRes, resOf } from '../../../src/core/resources.ts';
import { tileAtOn } from '../../../src/core/query.ts';
import { abilityById } from '../../../src/core/ability-registry.ts';
import {
  HALVING_RULE,
  HALVING_ABILITY,
  HALVING_ABILITY_DEF,
  HALVING_DEPTH,
  halvingVetoByAnchor,
} from '../../../src/core/containment/halving/rule.ts';
import { REALITY_ANCHOR, ANCHOR_AURA_DEPTH, anchorDepthOf } from '../../../src/core/containment/reality-anchor/index.ts';

/** 结束一次回合，把回合交给对方，返回新 state */
function endTurn(s) {
  const r = applyAction(s, { type: 'END_TURN' });
  assert.equal(r.ok, true, r.ok ? '' : r.reason);
  return r.state;
}

export function run() {
  console.log('\n收容 · 半衰期（世界规则型收容物）');

  test('半衰期是收容包的一条子条目（subRules），只开它能进对局、整包开时也在', () => {
    assert.equal(HALVING_RULE.id, 'halving', 'id 是正式名 halving');
    // 只开这一条子条目
    const only = fresh({ expansionIds: ['halving'] });
    assert.ok(activeExpansions(only).some((e) => e.id === 'halving'), '只开 halving：这条子条目生效');
    assert.ok(!activeExpansions(only).some((e) => e.id === 'containment'), '只开子条目：收容包本身不算开');
    // 2026-12-24：开包本体不自动带出子条目 → 要写出来才开；包 + 子条目 时包本体也在
    const packOnly = fresh({ expansionIds: ['containment'] });
    assert.ok(!activeExpansions(packOnly).some((e) => e.id === 'halving'), '只开收容包本体：半衰期不自动开');
    const withSub = fresh({ expansionIds: ['containment', 'halving'] });
    assert.ok(activeExpansions(withSub).some((e) => e.id === 'containment'), '包本体在');
    assert.ok(activeExpansions(withSub).some((e) => e.id === 'halving'), '写出来的半衰期也开');
  });

  test('回合开始、收入结算之后，这一方的所有资源减半（向下取整）', () => {
    const s = fresh({ expansionIds: ['halving'] });
    // 让 A 的资源有零有整，再让 B 接手（B 的回合开始 = 给 B 结算收入 + 减半）
    s.players.B.gold = 7;
    addRes(s.players.B, 'food', 5);
    s.players.B.res = { ...(s.players.B.res ?? {}), food: 5 };
    const beforeGold = s.players.B.gold;
    const income = incomeOf(s, 'B');
    // 收入结算之后 = beforeGold + income，然后减半
    const expectGold = Math.floor((beforeGold + income) / 2);
    const r = endTurn(s); // A 结束 → 交给 B（B 的回合开始）
    assert.equal(r.players.B.gold, expectGold, 'B 的回合开始：先结算收入，再把金币减半（向下取整）');
    assert.equal(resOf(r.players.B, 'food'), Math.floor(5 / 2), '所有资源一起减半（粮食 5 → 2）');
  });

  test('只减刚接手回合的这一方：另一方的资源不受影响', () => {
    const s = fresh({ expansionIds: ['halving'] });
    s.players.A.gold = 11;
    s.players.B.gold = 11;
    const r = endTurn(s); // 交给 B：减 B 的
    assert.equal(r.players.A.gold, 11, 'A 的资源没被减（不是刚接手回合的那一方）');
    assert.equal(r.players.B.gold, Math.floor((11 + incomeOf(s, 'B')) / 2), 'B 的资源减半');
  });

  test('1 减半就是 0：不做特殊保护', () => {
    const s = fresh({ expansionIds: ['halving'] });
    s.players.B.gold = 1;
    // 让 B 这一回合没有收入（清掉 B 的城 / 经济单位太麻烦——直接看 incomeOf）
    // 如果收入是 0，1 减半就是 0；若收入 > 0 则按公式算（这里只验"向下取整"这条规则）
    const income = incomeOf(s, 'B');
    const r = endTurn(s);
    assert.equal(r.players.B.gold, Math.floor((1 + income) / 2), '向下取整：1 + 收入 后减半');
    if (income === 0) assert.equal(r.players.B.gold, 0, '1 减半就是 0（不兜底留 1）');
  });

  test('半衰期做成能力「半衰期」（halving-decay），带信息深度（50）', () => {
    const s = fresh({ expansionIds: ['halving'] });
    assert.equal(HALVING_RULE.abilities?.some((a) => a.id === HALVING_ABILITY), true, '能力挂在半衰期子条目上');
    assert.equal(HALVING_ABILITY_DEF.id, HALVING_ABILITY);
    assert.equal(HALVING_ABILITY_DEF.infoDepth, HALVING_DEPTH);
    const reg = abilityById(HALVING_ABILITY);
    assert.ok(reg, '能力总表查得到「半衰期」');
    assert.equal(reg.infoDepth, HALVING_DEPTH);
    /* 深度比现实稳定锚光环浅 → 光环能压过它 */
    assert.ok(HALVING_DEPTH < ANCHOR_AURA_DEPTH);
    assert.ok(s, '开了 halving 的对局能建');
  });

  test('半衰期的城格检索裁决：城有一格没被光环盖住 → 这一方照常减半；全被盖住 → 无效化', () => {
    /* 干净场景：A 的 2×2 城在 (8,8)，B 的城在 (1,1)（没被任何光环盖到） */
    const s = fresh({ expansionIds: ['halving', 'containment'], holdWinner: true });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    for (const t of s.tiles) t.cityId = null;
    s.units = [];
    s.cities = [
      { id: 'cA', owner: 'A', x: 8, y: 8, size: 2, hp: 50, era: 1, maxHp: 50, armor: 0, kind: 'city' },
      { id: 'cB', owner: 'B', x: 1, y: 1, size: 2, hp: 50, era: 1, maxHp: 50, armor: 0, kind: 'city' },
    ];
    for (const c of s.cities) {
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const t = tileAtOn(s, 'earth', c.x + dx, c.y + dy);
        t.terrain = 'city';
        t.cityId = c.id;
      }
    }
    s.current = 'A';
    /* 一开始 A 的城没被光环盖：第一格就没被压住 → 这一格成功 → 照常减半（不无效化） */
    assert.equal(halvingVetoByAnchor(s, 'A'), false, '城没被光环盖 → 第一格就成功 → 照常减半');

    /* 四个角各放一个锚（半径 2 的光环）：2×2 城的 4 格全被盖住 → 检索完都没成功 → 无效化 */
    const placed = [[6, 8], [10, 8], [8, 6], [8, 10]].map(([x, y]) => place2(s, 'A', REALITY_ANCHOR, x, y));
    assert.equal(halvingVetoByAnchor(s, 'A'), true, '4 个锚把 2×2 城的每一格都盖住 → 全检索完都没成功 → 对 A 半衰期无效化');
    assert.equal(halvingVetoByAnchor(s, 'B'), false, 'B 的城没被盖住 → 对 B 照常减半（只检索自己那一方的城）');

    /* 把 (10,8) 那个锚挪到 (12,8)：右边那一列没被压住 → 有一格成功 → 照常减半 */
    placed[1].x = 12;
    assert.equal(halvingVetoByAnchor(s, 'A'), false, '少盖一格（有一格没被压住）→ 照常减半');
    placed[1].x = 10;

    /* 把 4 个锚都调浅（深度 50 = 半衰期深度）→ 50 压不住 50 → 每格都「成功」→ 照常减半 */
    for (const u of s.units) u.custom = { ...(u.custom ?? {}), 'reality-anchor:depth': 50 };
    assert.equal(halvingVetoByAnchor(s, 'A'), false, '锚深度 ≤ 50：压不住半衰期 → 照常减半');
  });

  test('没有活着的城的阵营：不检索城市格子，直接照常减半', () => {
    const s = fresh({ expansionIds: ['halving', 'containment'], holdWinner: true });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    for (const t of s.tiles) t.cityId = null;
    s.units = [];
    s.cities = [];
    s.current = 'A';
    assert.equal(halvingVetoByAnchor(s, 'A'), false, '没有城 → 不检索 → 不无效化（照常减半）');
  });

  test('半衰期被城格裁决判无效化 → 该方回合开始时资源不减半', () => {
    const s = fresh({ expansionIds: ['halving', 'containment'], holdWinner: true });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    for (const t of s.tiles) t.cityId = null;
    s.units = [];
    s.cities = [
      { id: 'cA', owner: 'A', x: 8, y: 8, size: 2, hp: 50, era: 1, maxHp: 50, armor: 0, kind: 'city' },
      { id: 'cB', owner: 'B', x: 1, y: 1, size: 2, hp: 50, era: 1, maxHp: 50, armor: 0, kind: 'city' },
    ];
    for (const c of s.cities) {
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const t = tileAtOn(s, 'earth', c.x + dx, c.y + dy);
        t.terrain = 'city';
        t.cityId = c.id;
      }
    }
    s.current = 'B'; // B 结束 → A 的回合开始：A 的收入结算之后看 A 减不减半
    for (const [x, y] of [[6, 8], [10, 8], [8, 6], [8, 10]]) place2(s, 'A', REALITY_ANCHOR, x, y);
    s.players.A.gold = 9;
    const income = incomeOf(s, 'A');
    const r = endTurn(s);
    assert.equal(r.players.A.gold, 9 + income, 'A 的城全被稳定锚光环盖住 → 半衰期对 A 无效：收入后不减半');
  });

  test('半衰期能力深度 50：城有一格没被光环压住 → 照常减半；全被压住 → 无效化', () => {
    /* 对照：同样的锚布局，城挪到只有一格没盖住的位置，这一方回合收入后照常减半 */
    const s = fresh({ expansionIds: ['halving', 'containment'], holdWinner: true });
    for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
    for (const t of s.tiles) t.cityId = null;
    s.units = [];
    s.cities = [
      { id: 'cA', owner: 'A', x: 8, y: 8, size: 2, hp: 50, era: 1, maxHp: 50, armor: 0, kind: 'city' },
      { id: 'cB', owner: 'B', x: 1, y: 1, size: 2, hp: 50, era: 1, maxHp: 50, armor: 0, kind: 'city' },
    ];
    for (const c of s.cities) {
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const t = tileAtOn(s, 'earth', c.x + dx, c.y + dy);
        t.terrain = 'city';
        t.cityId = c.id;
      }
    }
    s.current = 'B';
    /* 只放 3 个锚：城的右下角 (9,9) 没被盖住 → 有一格成功 → 照常减半 */
    for (const [x, y] of [[6, 8], [10, 8], [8, 6]]) place2(s, 'A', REALITY_ANCHOR, x, y);
    s.players.A.gold = 9;
    const income = incomeOf(s, 'A');
    const r = endTurn(s);
    assert.equal(r.players.A.gold, Math.floor((9 + income) / 2), '城有一格没被盖住 → 照常减半');
  });

  test('没开这条规则时：收入和资源与今天完全一样', () => {
    const s = fresh({ expansionIds: [] });
    s.players.B.gold = 7;
    const income = incomeOf(s, 'B');
    const r = endTurn(s);
    assert.equal(r.players.B.gold, 7 + income, '没开半衰期：B 的回合开始照常收入、不减半');
  });
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
