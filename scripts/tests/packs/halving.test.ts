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
import { test, assert, stats, fresh } from '../support.ts';
import { applyAction, incomeOf } from '../../../src/core/rules.ts';
import { activeExpansions } from '../../../src/core/expansions.ts';
import { addRes, resOf } from '../../../src/core/resources.ts';
import { HALVING_RULE } from '../../../src/core/containment/halving/rule.ts';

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
