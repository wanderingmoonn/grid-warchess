// @ts-nocheck
/**
 * 收容物 · 能力型 ·「幸运儿」随机重抽（2026-12-25）：**动作后置校验**的规则用例。
 *
 * 只钉规则、不钉数值和文案：
 *   · 敌人 AI 的动作若让敌人靠近幸运儿 / 让幸运儿进它视野 / 进它射程 / 让它掉血的 → 被否；
 *   · 不让步的动作（原地/远离/打别人）→ 不被否；
 *   · 同阵营的幸运儿不算「敌方幸运儿」→ 不否；
 *   · 核心的「动作后置校验」循环（`ai-action.ts` 的 `aiNextCheckedAction`）：
 *     被否 → 不执行、推进一次种子（`s.seed` 变了）、记进 rejected、让 AI 重抽；
 *     没被否 → 原样返回、种子不变；
 *   · 每回合 1000 次预算；`onTurnStart` 清零；
 *   · 同一局面、同一种子：两次决策结果一样（可复现）。
 *
 * 全部判断逻辑在收容包（`src/core/containment/lucky/reroll.ts`）；核心只开口子
 * （`veto-hook.ts` 注册钩子 + `ai-action.ts` 循环）。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/packs/lucky-veto.test.ts`
 */
import { test, assert, stats, fresh, place2 } from '../support.ts';
import { applyAction } from '../../../src/core/rules.ts';
import { aiNextAction, DEFAULT_BUDGET } from '../../../src/core/ai.ts';
import { aiNextCheckedAction } from '../../../src/core/ai-action.ts';
import { grantLucky } from '../../../src/core/containment/lucky/index.ts';
import {
  candidateVetoed,
  luckyRerollsLeft,
  luckyRerollsUsed,
  resetLuckyRerollBudget,
  LUCKY_REROLL_MAX,
} from '../../../src/core/containment/lucky/reroll.ts';

function flat(expansionIds = ['containment']) {
  const s = fresh({ expansionIds });
  for (const t of s.tiles) if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
  s.cities = [];
  for (const t of s.tiles) t.cityId = null;
  s.units = [];
  s.drops = [];
  s.current = 'A';
  return s;
}

export function run() {
  console.log('\n收容 · 幸运儿随机重抽（动作后置校验）');

  test('动作算「被否」：让敌人靠近幸运儿', () => {
    const s = flat();
    const enemy = place2(s, 'A', 'archer', 2, 5);
    const lucky = place2(s, 'B', 'militia', 2, 3); // 距离 2
    grantLucky(s, lucky);
    // 走远一格（距离 2 → 3）：不算被否
    assert.equal(candidateVetoed(s, { type: 'MOVE', unitId: enemy.id, x: 2, y: 6 }), false, '走远不是「靠近」');
    // 走近一格（距离 2 → 1）：被否
    assert.equal(candidateVetoed(s, { type: 'MOVE', unitId: enemy.id, x: 2, y: 4 }), true, '走近 → 被否');
  });

  test('动作算「被否」：走完把幸运儿纳入视野（有雾）', () => {
    const s = flat();
    s.fog = true;
    const enemy = place2(s, 'A', 'archer', 5, 5);
    const lucky = place2(s, 'B', 'militia', 8, 2);
    grantLucky(s, lucky);
    let hit: { x: number; y: number } | null = null;
    for (let y = 2; y < 10 && !hit; y++) for (let x = 4; x < 12 && !hit; x++) {
      if (Math.abs(x - 8) + Math.abs(y - 2) <= 4 && Math.abs(x - 5) + Math.abs(y - 5) <= 2) hit = { x, y };
    }
    assert.ok(hit, '图上有能看见幸运儿的落点');
    assert.equal(candidateVetoed(s, { type: 'MOVE', unitId: enemy.id, x: hit!.x, y: hit!.y }), true, '走到能看见幸运儿的位置 → 被否');
    assert.equal(candidateVetoed(s, { type: 'MOVE', unitId: enemy.id, x: 4, y: 5 }), false, '走一步看不见、也没更近 → 不否');
  });

  test('动作算「被否」：攻击 / 技能 以幸运儿为目标', () => {
    const s = flat();
    const enemy = place2(s, 'A', 'archer', 2, 5);
    const lucky = place2(s, 'B', 'militia', 2, 3);
    grantLucky(s, lucky);
    assert.equal(candidateVetoed(s, { type: 'ATTACK', unitId: enemy.id, targetId: lucky.id }), true, '打幸运儿 → 被否');
    const other = place2(s, 'B', 'militia', 4, 5);
    assert.equal(candidateVetoed(s, { type: 'ATTACK', unitId: enemy.id, targetId: other.id }), false, '打别人 → 不否');
    assert.equal(
      candidateVetoed(s, { type: 'HERO_SKILL', unitId: enemy.id, skillId: 'x', targetX: lucky.x, targetY: lucky.y }),
      true,
      '技能落点是幸运儿 → 被否',
    );
  });

  test('同阵营的幸运儿不算敌人的「敌方幸运儿」→ 动作不被否', () => {
    const s = flat();
    const enemy = place2(s, 'A', 'archer', 2, 5);
    const mate = place2(s, 'A', 'militia', 2, 3);
    grantLucky(s, mate);
    assert.equal(candidateVetoed(s, { type: 'MOVE', unitId: enemy.id, x: 2, y: 4 }), false, '同队的幸运儿不用躲');
  });

  test('动作后置校验循环：被否的动作不执行、种子推进、AI 重抽后拿到新动作', () => {
    const s = flat();
    const enemy = place2(s, 'A', 'archer', 2, 5);
    const lucky = place2(s, 'B', 'militia', 2, 3);
    grantLucky(s, lucky);
    s.current = 'A';
    resetLuckyRerollBudget();
    const seedBefore = s.seed;
    const bad = { type: 'ATTACK', unitId: enemy.id, targetId: lucky.id };
    const good = { type: 'MOVE', unitId: enemy.id, x: 2, y: 6 };
    let calls = 0;
    const fake = {
      aiNextAction: () => {
        calls += 1;
        return calls === 1 ? bad : good;
      },
    };
    const rejected = new Set<string>();
    const got = aiNextCheckedAction(s, fake, DEFAULT_BUDGET, rejected);
    assert.deepEqual(got, good, '被否的那个不执行，换成重抽后的那个');
    assert.ok(s.seed !== seedBefore, '被否时推进了一次随机种子');
    assert.equal(calls, 2, '被否后重抽了一次');
    assert.ok(rejected.size >= 1, '被否的动作记进了 rejected');
  });

  test('没被否时：aiNextCheckedAction 原样返回、种子不动', () => {
    const s = flat();
    const enemy = place2(s, 'A', 'archer', 2, 5);
    const lucky = place2(s, 'B', 'militia', 2, 3);
    grantLucky(s, lucky);
    s.current = 'A';
    const seedBefore = s.seed;
    const good = { type: 'MOVE', unitId: enemy.id, x: 2, y: 6 };
    const got = aiNextCheckedAction(s, { aiNextAction: () => good }, DEFAULT_BUDGET, new Set());
    assert.deepEqual(got, good);
    assert.equal(s.seed, seedBefore, '放行时种子不变');
  });

  test('每回合预算：被否一次扣一次；用完（到 0）后不再否（放行）', () => {
    resetLuckyRerollBudget();
    assert.equal(luckyRerollsLeft(), LUCKY_REROLL_MAX, '回合开始预算是满的');
    assert.equal(luckyRerollsUsed(), 0);
    const s = flat();
    const enemy = place2(s, 'A', 'archer', 2, 5);
    const lucky = place2(s, 'B', 'militia', 2, 3);
    grantLucky(s, lucky);
    s.current = 'A';
    aiNextCheckedAction(s, { aiNextAction }, DEFAULT_BUDGET, new Set());
    assert.ok(luckyRerollsLeft() <= LUCKY_REROLL_MAX, '预算不会变多');
    // 把预算耗光：之后被否的动作也放行
    const s2 = flat();
    const e2 = place2(s2, 'A', 'archer', 2, 5);
    const l2 = place2(s2, 'B', 'militia', 2, 3);
    grantLucky(s2, l2);
    s2.current = 'A';
    const bad = { type: 'ATTACK', unitId: e2.id, targetId: l2.id };
    for (let i = 0; i < LUCKY_REROLL_MAX + 5; i++) aiNextCheckedAction(s2, { aiNextAction: () => bad }, DEFAULT_BUDGET, new Set());
    const usedBefore = luckyRerollsUsed();
    const got = aiNextCheckedAction(s2, { aiNextAction: () => bad }, DEFAULT_BUDGET, new Set());
    assert.equal(luckyRerollsUsed(), usedBefore, '预算到 0 后不再扣（不再重抽）');
    assert.deepEqual(got, bad, '预算用完 → 照常放行');
  });

  test('回合结束到下一手开始（applyAction END_TURN）：onTurnStart 钩子把预算清零', () => {
    const s = flat();
    place2(s, 'A', 'militia', 1, 1);
    place2(s, 'B', 'militia', 3, 3);
    applyAction(s, { type: 'END_TURN' });
    assert.equal(luckyRerollsLeft(), LUCKY_REROLL_MAX, '新的一手开始后预算是满的');
  });

  test('同一局面、同一种子：两次决策结果一样（可复现）', () => {
    const runOnce = () => {
      const s = flat();
      s.seed = 777;
      const enemy = place2(s, 'A', 'archer', 2, 5);
      const lucky = place2(s, 'B', 'militia', 2, 3);
      grantLucky(s, lucky);
      s.current = 'A';
      resetLuckyRerollBudget();
      return aiNextCheckedAction(s, { aiNextAction }, DEFAULT_BUDGET, new Set());
    };
    assert.deepEqual(runOnce(), runOnce(), '同局面两次一样');
  });
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
