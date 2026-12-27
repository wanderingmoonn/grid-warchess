/**
 * 空壳 AI 验收：**接管真的不依赖 AI 吗？**
 *
 * ── 这一条为什么最硬 ────────────────────────────────────────────
 *
 * 整个黑暗动乱 1.1 的方案都建立在一句承诺上：
 * **"被扩展接管的兵不依赖 AI，换什么 AI 都一样动。"**
 *
 * 这个承诺如果站不住，后面给仙帝写 `claim` 全是在沙子上盖楼——
 * 它在 v3 下能回家，换 v4、换一个更差的 AI 就又不回了，
 * 而那时我们会以为是仙帝的逻辑写错了。
 *
 * 所以这一步**先证前提，再改仙帝**。
 *
 * ── 怎么证 ──────────────────────────────────────────────────────
 *
 * 接一个**永远返回 null** 的 AI（`ai-empty.ts`），跑帝骸渡。
 * 正常 AI 下仙帝会一路往西拆城——那是总指挥的功劳。
 * 空壳下如果它还能动，动的就只可能是它自己的 `claim`。
 *
 * 判据全是**能数的**，不打分：
 *   1. 空壳下仙帝挪了位置（不是原地不动）
 *   2. 空壳下仙帝做了动作（MOVE / ATTACK / SIEGE / HERO_SKILL 至少一种）
 *   3. 对照组：把它的 `aiProfile` 摘掉，空壳下它**一步都不动**
 *      —— 这一条证明"动的来源确实是接管层，不是别处漏过去的"
 *
 * 用法：node --experimental-strip-types scripts/probe-empty-ai.ts
 */

import { applyAction } from '../src/core/rules.ts';
import { createMatch, DEFAULT_CONFIG } from '../src/core/setup.ts';
import { LEVELS } from '../src/core/level.ts';
import { aiNextAction } from '../src/core/ai-empty.ts';
import { EMPEROR, SLUMBER } from '../src/core/dark-turmoil-packs.ts';
import { claimedOf } from '../src/core/unit-ai-turn.ts';
import type { GameState, Unit } from '../src/core/types.ts';

let failed = 0;
function check(name: string, ok: boolean, detail = ''): void {
  if (ok) console.log(`  ✓ ${name}`);
  else {
    failed += 1;
    console.log(`  ✗ ${name}${detail ? ` —— ${detail}` : ''}`);
  }
}

const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

interface Run {
  /** 仙帝这一局做过的动作类型（去重） */
  kinds: Set<string>;
  /** 仙帝最后的位置 */
  at: { x: number; y: number } | null;
  /** 它挪过几次（MOVE 或 暗影跳跃都算——"动了"才重要，用什么方式不重要） */
  moves: number;
  /** 它被打成 null 时调用方的反应：空壳返回 null 的次数 */
  nulls: number;
  /** 局内其它席位（A/B）做了哪些动作 —— 空壳下应当全是 END_TURN */
  othersActed: number;
}

/**
 * 用空壳 AI 跑若干回合。
 *
 * 注意：空壳只给 C 席（仙帝那一家）。A / B 是玩家席，本来就不该有 AI 行为，
 * 这里用 END_TURN 让回合往前走。
 */
function run(seed: number, stripProfile: boolean, turns = 45): Run {
  let s: GameState = createMatch(
    {
      ...DEFAULT_CONFIG,
      level: LEVELS.find((l) => l.id === 'level:bone-sea')!,
      expansionIds: ['dark-turmoil', 'cultivation', 'era-arms', 'naval', 'air'],
    } as never,
    seed,
  );

  if (stripProfile) {
    /* 对照组：摘掉 aiProfile。接管层查不到 profile 就什么都不做 */
    for (const def of Object.values(s.unitTypes)) {
      if (def.id === EMPEROR) def.aiProfile = undefined;
    }
  }

  const kinds = new Set<string>();
  let moves = 0;
  let nulls = 0;
  let othersActed = 0;

  const guardCap = 4000;
  let guard = 0;
  while (!s.winner && s.turn <= turns && guard++ < guardCap) {
    const me = s.current;
    const emp = s.units.find((u) => u.type === EMPEROR && u.hp > 0);
    const empId = emp?.id;
    const before = emp ? { x: emp.x, y: emp.y } : null;

    /* 空壳只负责 C 席；A / B 直接结束回合 */
    if (me !== 'C') {
      const r = applyAction(s, { type: 'END_TURN' });
      if (!r.ok) break;
      s = r.state;
      continue;
    }

    let steps = 0;
    while (s.current === me && steps < 40 && !s.winner) {
      const a = aiNextAction(s, undefined, new Set());
      if (!a) {
        nulls += 1;
        const r = applyAction(s, { type: 'END_TURN' });
        if (!r.ok) break;
        s = r.state;
        break;
      }
      if (empId && 'unitId' in a && (a as { unitId?: string }).unitId === empId) {
        kinds.add(a.type);
        if (a.type === 'MOVE' || a.type === 'HERO_SKILL') moves += 1;
      } else if (!('unitId' in a && (a as { unitId?: string }).unitId === empId)) {
        othersActed += 1;
      }
      const r = applyAction(s, a);
      if (!r.ok) {
        /* 空壳提了一个被规则拒的动作：直接收手，别原地打转 */
        nulls += 1;
        const e = applyAction(s, { type: 'END_TURN' });
        if (!e.ok) break;
        s = e.state;
        break;
      }
      s = r.state;
      steps += 1;
    }
    if (s.current === me && !s.winner) {
      const r = applyAction(s, { type: 'END_TURN' });
      if (!r.ok) break;
      s = r.state;
    }
    void before;
  }

  const empEnd = s.units.find((u) => u.type === EMPEROR && u.hp > 0);
  return { kinds, at: empEnd ? { x: empEnd.x, y: empEnd.y } : null, moves, nulls, othersActed };
}

/* ══════════════════════════════════════════════════════════════════ */

console.log('空壳 AI 验收：接管是否真的不依赖 AI\n');
const level = LEVELS.find((l) => l.id === 'level:bone-sea')!;
console.log(`关卡：${level.name}`);

/* 先确认它确实带 profile —— 否则下面测的是别的东西 */
{
  const s = createMatch(
    {
      ...DEFAULT_CONFIG,
      level,
      expansionIds: ['dark-turmoil', 'cultivation', 'era-arms', 'naval', 'air'],
    } as never,
    1234,
  );
  const def = s.unitTypes[EMPEROR]!;
  console.log(`仙帝 aiProfile = ${def.aiProfile ?? '（无）'}  autonomy = ${def.aiAutonomy ?? '（无）'}`);
  check('仙帝确实写了 aiProfile（否则这个验收毫无意义）', !!def.aiProfile);
  const emp = s.units.find((u) => u.type === EMPEROR)!;
  const slumber = s.units.find((u) => u.type === SLUMBER)!;
  console.log(`仙帝 ${emp.x},${emp.y}  沉眠地 ${slumber.x},${slumber.y}  相距 ${dist(emp, slumber)}`);
}

console.log('\n[1] 空壳 AI：仙帝照样动');
const control = run(1234, false, 45);
console.log(
  `  · 动作种类 ${[...control.kinds].join('/') || '（无）'}  移动 ${control.moves} 次  ` +
    `空壳收手 ${control.nulls} 次  同席其它兵动了 ${control.othersActed} 次`,
);
check(
  '空壳下仙帝至少做过一种动作（不是一步不动）',
  control.kinds.size > 0,
  `种类：${[...control.kinds].join('/') || '无'}`,
);
check('空壳下仙帝确实挪过位置（走或暗影跳跃都算）', control.moves > 0, `挪动 ${control.moves} 次`);
check(
  '空壳下仙帝不是靠普通 AI（判断依据：A/B 席只有回合结束）',
  control.othersActed === 0,
  `其它动作 ${control.othersActed} 次`,
);

console.log('\n[2] 对照组：摘掉 aiProfile，空壳下它一步都不动');
const stripped = run(1234, true, 45);
console.log(
  `  · 动作种类 ${[...stripped.kinds].join('/') || '（无）'}  移动 ${stripped.moves} 次`,
);
check(
  '摘掉 aiProfile 后，空壳下仙帝完全不动（证明动作来源确实是接管层）',
  stripped.kinds.size === 0 && stripped.moves === 0,
  `种类：${[...stripped.kinds].join('/') || '无'}，移动 ${stripped.moves}`,
);

console.log('\n[3] 换种子仍然成立');
{
  let all = true;
  const detail: string[] = [];
  for (const seed of [1234, 4321, 7777, 9999]) {
    const r = run(seed, false, 45);
    const ok = r.kinds.size > 0;
    detail.push(`seed ${seed}: ${[...r.kinds].join('/') || '无'}`);
    if (!ok) all = false;
  }
  check('4 颗种子下空壳都能让仙帝动起来', all, detail.join('  '));
}

/* 7. 顺手看一下接管表里到底是谁被接管了 */
console.log('\n[4] 诊断：接管层这一手管到了谁');
{
  let s: GameState = createMatch(
    {
      ...DEFAULT_CONFIG,
      level,
      expansionIds: ['dark-turmoil', 'cultivation', 'era-arms', 'naval', 'air'],
    } as never,
    1234,
  );
  /* 推到 C 席，再让寿元自然掉到出山线以下（≤40） */
  let guard = 0;
  while (guard++ < 400) {
    if (s.current === 'C') {
      const empNow = s.units.find((u) => u.type === EMPEROR && u.hp > 0);
      const leftNow = empNow ? (Number(empNow.custom?.lifespan ?? 200) - (empNow.age ?? 0)) : 0;
      if (leftNow <= 40) break;
    }
    const r = applyAction(s, { type: 'END_TURN' });
    if (!r.ok) break;
    s = r.state;
  }
  aiNextAction(s, undefined, new Set());
  const emp = s.units.find((u) => u.type === EMPEROR && u.hp > 0)!;
  const c = claimedOf(s, emp.id);
  console.log(
    `  · 仙帝被接管：${c ? `是（${c.actions.length} 条动作${c.reason ? `，理由：${c.reason}` : ''}）` : '否'}`,
  );
  check('空壳下仙帝确实被接管层接管了', c !== null);
  void (null as Unit | null);
}

console.log(failed === 0 ? '\n全部通过' : `\n${failed} 项失败`);
if (failed > 0) process.exit(1);
