/**
 * **S1 验收（第 4 版：逐回合推血线 + 反击）**——2026-12-11 16:40。
 *
 *   node --experimental-strip-types scripts/probe-s1-sim.ts
 *
 * ── 和上一版（`probe-s1-check`）有什么区别 ────────────────────────
 *
 * 上一版用公式（穿透率 × 回合数比），扫了二十几种 `g`，**卡在 24/34 个环**。
 * 这一版**改成按引擎的回合顺序推两边的血**（`scripts/lib/duel-sim.ts`），
 * **含反击**——用户 16:22 点出反击正是那个缺口。
 *
 * ── 三个指标 ──────────────────────────────────────────────────
 *
 * | # | 验什么 | 门槛 |
 * |---|---|---|
 * | A | 原血量 81 表判谁赢 | 方向硬错、一致率（报出来，看趋势） |
 * | B | 血量 ×10 的 568 个严格胜负环 | 留住几个 |
 * | C | 其中"三方都打得动"的 34 个 | **这一条是关键** |
 *
 * ── ⚠️ "平"怎么处理 ───────────────────────────────────────────
 *
 * 引擎矩阵里的 `平` 有两种：
 *   · **僵**（打满 200 手谁也没死）；
 *   · **平**（正反各赢一场 = 谁先手谁赢）。
 *
 * 我们的模拟**正反都跑**：两边各赢一场 → 判平（对得上"谁先手谁赢"）；
 * 但两场都赢 → 判赢（和引擎的"僵"不一样）。
 * **所以指标 A 的"一致率"有一部分是"引擎判僵、我们判赢"的差**，那是**判据不同**，不全是错。
 * 真正该看的是**方向硬错**（我们判反了）。
 */

import * as fs from 'node:fs';
import { STD_UNITS } from './lib/std-units.ts';
import { powerS1 } from './lib/power-s1.ts';
import { duel, simulate, type Combatant } from './lib/duel-sim.ts';

const N = STD_UNITS.length;

function load(path: string): number[][] {
  if (!fs.existsSync(path)) {
    console.error(`缺 ${path}`);
    process.exit(1);
  }
  const lines = fs.readFileSync(path, 'utf8').split('\n').filter((l) => l.trim());
  return lines.slice(1).map((l) =>
    l.trim().split(/\s+/).slice(1).map((c) => (c === '赢' ? 1 : c === '输' ? -1 : 0)),
  );
}

/** 标准兵 → 参战单位（三个数 + 段数） */
const combatant = (i: number, hpScale = 1): Combatant => {
  const u = STD_UNITS[i]!;
  const p = powerS1({ maxHp: u.hp * hpScale, armor: u.armor, atk: u.atk });
  return { H: p.H, D: p.D, A: p.A, N: Math.max(1, u.burst) };
};

/* ──────────────────────────────────────────────────────────────
 * 闸 A：原血量判谁赢
 * ────────────────────────────────────────────────────────────── */

const BASE = load('.tmp/std-matrix.txt');
const CB = STD_UNITS.map((_, i) => combatant(i, 1));

let cells = 0;
let agree = 0;
let wrong = 0;
let engineDraw = 0;
let simDraw = 0;
const wrongList: string[] = [];

for (let i = 0; i < N; i++) {
  for (let j = i + 1; j < N; j++) {
    const e = BASE[i]![j]!;
    cells++;
    if (e === 0) engineDraw++;
    const f = duel(CB[i]!, CB[j]!);
    if (f === 0) simDraw++;
    if (f === e) agree++;
    else if (e !== 0 && f !== 0) {
      wrong++;
      if (wrongList.length < 10) {
        const sh = (x: number): string => `${STD_UNITS[x]!.hp}-${STD_UNITS[x]!.armor}-${STD_UNITS[x]!.atk}-${STD_UNITS[x]!.burst}`;
        wrongList.push(`${sh(i)} ${e === 1 ? '赢' : '输'} ${sh(j)}，模拟判 ${f === 1 ? '赢' : '输'}`);
      }
    }
  }
}

console.log(`闸 A：原血量 81 表（3240 格；引擎判平 ${engineDraw}，模拟判平 ${simDraw}）`);
console.log(`  完全一致 ${agree} / ${cells} = ${((100 * agree) / cells).toFixed(2)}%`);
console.log(`  **方向硬错 ${wrong} 格 = ${((100 * wrong) / cells).toFixed(2)}%**`);
for (const l of wrongList) console.log(`    ${l}`);

/* ──────────────────────────────────────────────────────────────
 * 闸 B / C：血量 ×10 的环
 * ────────────────────────────────────────────────────────────── */

const X10 = load('.tmp/std-matrix-x10.txt');

function ringsOf(M: number[][], onlyHurt: boolean): Array<[number, number, number]> {
  /* "打得动"和血量无关：只看攻和甲 */
  const hurt = (a: number, b: number): boolean =>
    STD_UNITS[a]!.atk - STD_UNITS[b]!.armor > 0 && STD_UNITS[b]!.atk - STD_UNITS[a]!.armor > 0;
  const seen = new Set<string>();
  const out: Array<[number, number, number]> = [];
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      if (M[i]![j] !== 1) continue;
      for (let k = 0; k < N; k++) {
        if (M[j]![k] !== 1 || M[k]![i] !== 1) continue;
        if (onlyHurt && !(hurt(i, j) && hurt(j, k) && hurt(k, i))) continue;
        const key = [i, j, k].sort((x, y) => x - y).join(',');
        if (seen.has(key)) continue;
        seen.add(key);
        out.push([i, j, k]);
      }
    }
  }
  return out;
}

const SH = (x: number): string => `${STD_UNITS[x]!.hp}-${STD_UNITS[x]!.armor}-${STD_UNITS[x]!.atk}-${STD_UNITS[x]!.burst}`;
const CB10 = STD_UNITS.map((_, i) => combatant(i, 10));
const keeps = (list: Array<[number, number, number]>): Array<[number, number, number]> =>
  list.filter(
    (r) =>
      duel(CB10[r[0]]!, CB10[r[1]]!) === 1 &&
      duel(CB10[r[1]]!, CB10[r[2]]!) === 1 &&
      duel(CB10[r[2]]!, CB10[r[0]]!) === 1,
  );

const allRings = ringsOf(X10, false);
const hurtRings = ringsOf(X10, true);
const keptAll = keeps(allRings);
const keptHurt = keeps(hurtRings);

console.log('\n闸 B / C：血量 ×10 的环');
console.log(`  严格胜负：引擎 ${allRings.length} 个，模拟留住 ${keptAll.length} 个（${((100 * keptAll.length) / allRings.length).toFixed(1)}%）`);
console.log(`  三方都打得动：引擎 ${hurtRings.length} 个，模拟留住 **${keptHurt.length}** 个（${((100 * keptHurt.length) / hurtRings.length).toFixed(1)}%）`);

const missed = hurtRings.filter((r) => !keptHurt.includes(r));
if (missed.length) {
  console.log('  没留住的前 6 个：');
  for (const r of missed.slice(0, 6)) {
    const e = (a: number, b: number): string =>
      X10[a]![b] === 1 ? '赢' : X10[a]![b] === -1 ? '输' : '平';
    const s = (a: number, b: number): string => {
      const w = duel(CB10[a]!, CB10[b]!);
      return w === 1 ? '赢' : w === -1 ? '输' : '平';
    };
    console.log(
      `   ✗ ${SH(r[0]!)}→${SH(r[1]!)}→${SH(r[2]!)}` +
        `  引擎 ${e(r[0]!, r[1]!)}/${e(r[1]!, r[2]!)}/${e(r[2]!, r[0]!)}` +
        `  模拟 ${s(r[0]!, r[1]!)}/${s(r[1]!, r[2]!)}/${s(r[2]!, r[0]!)}`,
    );
  }
}

/* 抽一条断边看细节 */
if (missed[0]) {
  const [i, j] = [missed[0][0], missed[0][1]];
  const f = simulate(CB10[i]!, CB10[j]!, 'a');
  const s = simulate(CB10[i]!, CB10[j]!, 'b');
  console.log(`\n  样例 ${SH(i)} vs ${SH(j)}（引擎 ${X10[i]![j] === 1 ? '赢' : X10[i]![j] === -1 ? '输' : '平'}）：`);
  console.log(`    a 先动：${f.winner === 1 ? 'a 赢' : f.winner === -1 ? 'b 赢' : '平'}，${f.rounds} 回合，剩 ${f.hpFirst}/${f.hpSecond}，共 ${f.exchanges} 次开火`);
  console.log(`    b 先动：${s.winner === 1 ? 'b 赢' : s.winner === -1 ? 'a 赢' : '平'}，${s.rounds} 回合，共 ${s.exchanges} 次开火`);
}
