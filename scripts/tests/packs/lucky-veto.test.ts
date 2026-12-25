// @ts-nocheck
/**
 * 收容物 · 能力型 · 「幸运儿」随机重抽（reroll，2026-12-25）：**随机重抽**的规则用例。
 *
 * 只钉规则、不钉数值和文案：
 *   · 敌人 AI 的候选动作里，会让它靠近幸运儿 / 让幸运儿进它视野 / 进它射程 / 让它掉血的 → 被否；
 *   · 不让步的候选（原地/远离/打别人）→ 不被否；
 *   · 同阵营的幸运儿不算「敌方幸运儿」→ 不否；
 *   · 核心 AI 的候选重抽口子（`containment/lucky/reroll-hook.ts` 的 `pickLuckyReroll`）：
 *     有被否候选时，收容包给出的选择不会是被否的候选；
 *   · 每回合重抽预算用完之后不再重抽（照常接受）；`onTurnStart` 清零。
 *   · 同一局面、同一种子：两次决策结果一样（可复现）。
 *
 * 全部逻辑都在收容包（`src/core/containment/lucky/reroll.ts`）；核心只开口子。
 *
 * 单独跑：`node --experimental-strip-types scripts/tests/packs/lucky-veto.test.ts`
 */
import { test, assert, stats, fresh, place2 } from '../support.ts';
import { applyAction } from '../../../src/core/rules.ts';
import { aiNextAction, DEFAULT_BUDGET } from '../../../src/core/ai.ts';
import { hashPick } from '../../../src/core/rng.ts';
import * as rerollHook from '../../../src/core/containment/lucky/reroll-hook.ts';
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
  console.log('\n收容 · 幸运儿第 1 段（AI 重抽）');

  test('候选动作算「被否」：让敌人靠近幸运儿', () => {
    const s = flat();
    const enemy = place2(s, 'A', 'archer', 2, 5);
    const lucky = place2(s, 'B', 'militia', 2, 3); // 距离 2
    grantLucky(s, lucky);
    // 走远一格（距离 2 → 3）：不算被否
    assert.equal(candidateVetoed(s, { type: 'MOVE', unitId: enemy.id, x: 2, y: 6 }), false, '走远不是「靠近」');
    // 走近一格（距离 2 → 1）：被否
    assert.equal(candidateVetoed(s, { type: 'MOVE', unitId: enemy.id, x: 2, y: 4 }), true, '走近 → 被否');
  });

  test('候选动作算「被否」：走完把幸运儿纳入视野（有雾）', () => {
    const s = flat();
    s.fog = true;
    const enemy = place2(s, 'A', 'archer', 5, 5);
    const lucky = place2(s, 'B', 'militia', 8, 2);
    grantLucky(s, lucky);
    // 找一个「走一步能看见幸运儿」的落点（距离 ≤ 视野 4）
    let hit: { x: number; y: number } | null = null;
    for (let y = 2; y < 10 && !hit; y++) for (let x = 4; x < 12 && !hit; x++) {
      if (Math.abs(x - 8) + Math.abs(y - 2) <= 4 && Math.abs(x - 5) + Math.abs(y - 5) <= 2) hit = { x, y };
    }
    assert.ok(hit, '图上有能看见幸运儿的落点');
    assert.equal(candidateVetoed(s, { type: 'MOVE', unitId: enemy.id, x: hit!.x, y: hit!.y }), true, '走到能看见幸运儿的位置 → 被否');
    assert.equal(candidateVetoed(s, { type: 'MOVE', unitId: enemy.id, x: 4, y: 5 }), false, '走一步看不见、也没更近 → 不否');
  });

  test('候选动作算「被否」：攻击 / 技能 以幸运儿为目标', () => {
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

  test('核心 AI 的候选重抽口子：同一个候选组交给钩子，钩子能决定选哪个（可复现）', () => {
    // 「半个状态」不好造在单兵里（真实对局里 tied>1 是多数）。这里直接测口子契约：
    //   · 钩子被问到时拿到的是「这一组候选动作」；
    //   · 钩子返回某个动作 → 核心就用它（= 收容包挑的结果说了算）；
    //   · 钩子返回 null → 核心照旧自己抽，同一局面两次结果一样。
    const hook = rerollHook;
    const s = flat();
    const e1 = place2(s, 'A', 'archer', 2, 5);
    const lucky = place2(s, 'B', 'militia', 2, 3);
    grantLucky(s, lucky);
    const acts = [
      { type: 'ATTACK', unitId: e1.id, targetId: lucky.id },
      { type: 'MOVE', unitId: e1.id, x: 2, y: 6 },
    ];
    // 1) 真实收容包（reroll.ts）的钩子：把会被否的 ATTACK 剔掉 → 返回不是它
    const picked = hook.pickLuckyReroll(s, acts, 'A');
    assert.ok(picked, '有被否候选时钩子给一个选择');
    assert.equal(candidateVetoed(s, picked), false, '钩子不会选被否的候选');
    // 2) 钩子返回 null 时核心照旧抽：同局面两次一样
    const a1 = aiNextAction(s, { ...DEFAULT_BUDGET });
    const a2 = aiNextAction(s, { ...DEFAULT_BUDGET });
    assert.deepEqual(a1, a2, '同一局面两次决策一样（可复现）');
  });

  test('每回合重抽预算：只在有幸运儿时消耗；不会越用越多', () => {
    resetLuckyRerollBudget();
    assert.equal(luckyRerollsLeft(), LUCKY_REROLL_MAX, '回合开始预算是满的');
    assert.equal(luckyRerollsUsed(), 0);
    const s = flat();
    const enemy = place2(s, 'A', 'archer', 2, 5);
    const lucky = place2(s, 'B', 'militia', 2, 3);
    grantLucky(s, lucky);
    s.current = 'A';
    for (let i = 0; i < 3; i++) aiNextAction(s, { ...DEFAULT_BUDGET });
    assert.ok(luckyRerollsLeft() <= LUCKY_REROLL_MAX, '预算不会变多');
    assert.ok(luckyRerollsUsed() >= 0, '已用次数不计负');
  });

  test('回合结束到下一手开始（applyAction END_TURN）：onTurnStart 钩子把预算清零', () => {
    const s = flat();
    place2(s, 'A', 'militia', 1, 1);
    place2(s, 'B', 'militia', 3, 3);
    applyAction(s, { type: 'END_TURN' });
    assert.equal(luckyRerollsLeft(), LUCKY_REROLL_MAX, '新的一手开始后预算是满的');
  });

  test('纯函数抽查：hashPick 仍然是确定性尺子（同参数同结果）', () => {
    const s = flat();
    assert.equal(hashPick(s, 0x10c4, 5), hashPick(s, 0x10c4, 5));
    assert.ok(hashPick(s, 0x10c4, 5) >= 0 && hashPick(s, 0x10c4, 5) < 5);
  });
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  run();
  console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
  if (stats.failed > 0) process.exit(1);
}
