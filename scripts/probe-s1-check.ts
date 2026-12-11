/**
 * **S1 验收：三个数能不能对上 81 张引擎表，以及环留不留得住**（2026-12-11）。
 *
 *   node --experimental-strip-types scripts/probe-s1-check.ts
 *
 * ── 两道闸（用户 2026-12-11 16:05 定）───────────────────────────
 *
 * | # | 验什么 | 门槛 |
 * |---|---|---|
 * | A | **判谁赢**（原血量 81 表，3240 格） | 命中率报出来（目前没有硬门槛，只看趋势） |
 * | B | **环**：血量 ×10 时那 34 个"三方都打得动"的环 | 公式要留住（**这是硬门槛**） |
 *
 * ── 为什么要血量 ×10（不是原血量）──────────────────────────────
 *
 * `probe-hp-scale` 实测：**原血量下"三方都打得动"的环是 0 个**——
 * 260 个严格胜负环里，每一个都至少有一条"打不穿"的边。
 * 留住那些环只考验"打不穿 → 0"这一件事，**考验不到能不能表达环**。
 *
 * ×10 时才有 34 个三方都打得动的环，**那才是真刀真枪**。
 * ×100 时虽然更多（41 个），但 656 / 3240 格判平（撞 200 手上限），**不可信，不用**。
 *
 * ── 矩阵从哪来 ────────────────────────────────────────────────
 *
 * `.tmp/std-matrix.txt`（原血量，`probe-std-duel --set full` 的产物）
 * `.tmp/std-matrix-x10.txt`（血量 ×10，`probe-hp-scale --scales 10 --dump` 的产物）
 *
 * 缺哪个就先跑对应的生成器（脚本会提示）。
 */

import * as fs from 'node:fs';
import { STD_UNITS, type StdUnit } from './lib/std-units.ts';
import { powerS1, duelWinner, momentumVs } from './lib/power-s1.ts';

const SHORT = (u: StdUnit): string => `${u.hp}-${u.armor}-${u.atk}-${u.burst}`;
const N = STD_UNITS.length;

function load(path: string): number[][] | null {
  if (!fs.existsSync(path)) return null;
  const lines = fs.readFileSync(path, 'utf8').split('\n').filter((l) => l.trim());
  const m = lines.slice(1).map((l) =>
    l.trim().split(/\s+/).slice(1).map((c) => (c === '赢' ? 1 : c === '输' ? -1 : 0)),
  );
  if (m.length !== N) throw new Error(`${path}: ${m.length} 行，应为 ${N}`);
  return m;
}

/** 三点环（去重：按 id 排序当键）。`onlyHurt` = 只要"三方都打得动" */
function ringsOf(M: number[][], onlyHurt: boolean, hpScale: number): Array<[number, number, number]> {
  /*
   * ⚠️ **护甲不许乘血量倍数**（我第一版就写错了：`ua.atk * hpScale - ub.armor`）。
   * 血量放大只改 H，攻和甲一点没动——量"打不打得动"时**一个数都不该乘**。
   */
  void hpScale;
  const hurtPair = (a: number, b: number): boolean => {
    const ua = STD_UNITS[a]!;
    const ub = STD_UNITS[b]!;
    return ua.atk - ub.armor > 0 && ub.atk - ua.armor > 0;
  };
  const seen = new Set<string>();
  const out: Array<[number, number, number]> = [];
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      if (M[i]![j] !== 1) continue;
      for (let k = 0; k < N; k++) {
        if (M[j]![k] !== 1 || M[k]![i] !== 1) continue;
        if (onlyHurt && !(hurtPair(i, j) && hurtPair(j, k) && hurtPair(k, i))) continue;
        const key = [i, j, k].sort((x, y) => x - y).join(',');
        if (seen.has(key)) continue;
        seen.add(key);
        out.push([i, j, k]);
      }
    }
  }
  return out;
}

/* ──────────────────────────────────────────────────────────────
 * 闸 A：原血量 81 表，判谁赢
 * ────────────────────────────────────────────────────────────── */

const base = load('.tmp/std-matrix.txt');
if (!base) {
  console.error('缺 .tmp/std-matrix.txt。先跑：\n  node --experimental-strip-types scripts/probe-std-duel.ts --set full');
  process.exit(1);
}

const pw = STD_UNITS.map((u) => powerS1({ maxHp: u.hp, armor: u.armor, atk: u.atk }));
const bn = STD_UNITS.map((u) => u.burst);

let cells = 0;
let agree = 0;
let wrong = 0;
let engineDraw = 0;

for (let i = 0; i < N; i++) {
  for (let j = i + 1; j < N; j++) {
    const e = base[i]![j]!;
    cells++;
    if (e === 0) engineDraw++;
    const f = duelWinner(pw[i]!, bn[i]!, pw[j]!, bn[j]!);
    if (f === e) agree++;
    else if (e !== 0 && f !== 0) wrong++;
  }
}

console.log('闸 A：原血量 81 表（3240 格，引擎判平/僵/殉 ' + `${engineDraw} 格）`);
console.log(`  完全一致 ${agree} / ${cells} = ${((100 * agree) / cells).toFixed(2)}%`);
console.log(`  方向硬错 ${wrong} 格 = ${((100 * wrong) / cells).toFixed(2)}%`);

/* ──────────────────────────────────────────────────────────────
 * 闸 B：血量 ×10，环留不留得住
 * ────────────────────────────────────────────────────────────── */

const x10 = load('.tmp/std-matrix-x10.txt');
if (!x10) {
  console.log(
    '\n闸 B 跳过：缺 .tmp/std-matrix-x10.txt。\n' +
      '  先跑：node --experimental-strip-types scripts/probe-hp-scale.ts --scales 10 --dump',
  );
} else {
  /*
   * 先报两个数：严格胜负环（全部）和"三方都打得动"（排除 0 伤）。
   * ⚠️ 上一轮我把这里写成 `true`（只数三方都打得动），结果报成"引擎有 568 个"——
   * 568 是**全部**严格胜负环的数，34 才是三方都打得动的。数字对不上就是这里错了。
   */
  /* 公式这边的输入：血量 ×10（三个数里 H 乘 10，D/A 不动） */
  const pw10 = STD_UNITS.map((u) => powerS1({ maxHp: u.hp * 10, armor: u.armor, atk: u.atk }));
  const allRings = ringsOf(x10, false, 10);
  const rings = ringsOf(x10, true, 10);
  const keptAll = allRings.filter(
    (r) =>
      duelWinner(pw10[r[0]]!, bn[r[0]]!, pw10[r[1]]!, bn[r[1]]!) === 1 &&
      duelWinner(pw10[r[1]]!, bn[r[1]]!, pw10[r[2]]!, bn[r[2]]!) === 1 &&
      duelWinner(pw10[r[2]]!, bn[r[2]]!, pw10[r[0]]!, bn[r[0]]!) === 1,
  );
  const kept = rings.filter(
    (r) =>
      duelWinner(pw10[r[0]]!, bn[r[0]]!, pw10[r[1]]!, bn[r[1]]!) === 1 &&
      duelWinner(pw10[r[1]]!, bn[r[1]]!, pw10[r[2]]!, bn[r[2]]!) === 1 &&
      duelWinner(pw10[r[2]]!, bn[r[2]]!, pw10[r[0]]!, bn[r[0]]!) === 1,
  );
  console.log('\n闸 B：血量 ×10 的环');
  console.log(`  严格胜负环：引擎 ${allRings.length} 个，公式留住 ${keptAll.length} 个（${((100 * keptAll.length) / allRings.length).toFixed(1)}%）`);
  console.log(`  其中三方都打得动：引擎 ${rings.length} 个，公式留住 ${kept.length} 个（${rings.length ? ((100 * kept.length) / rings.length).toFixed(1) : '-'}%）`);
  for (const r of kept.slice(0, 5)) {
    console.log(`   ✓ ${r.map((x) => SHORT(STD_UNITS[x]!)).join(' → ')}`);
  }
  const missed = rings.filter((r) => !kept.includes(r)).slice(0, 5);
  if (missed.length) {
    console.log('  没留住的例子：');
    for (const r of missed) {
      const a = momentumVs(pw10[r[0]]!, bn[r[0]]!, pw10[r[1]]!, bn[r[1]]!);
      const b = momentumVs(pw10[r[1]]!, bn[r[1]]!, pw10[r[2]]!, bn[r[2]]!);
      const c = momentumVs(pw10[r[2]]!, bn[r[2]]!, pw10[r[0]]!, bn[r[0]]!);
      console.log(
        `   ✗ ${r.map((x) => SHORT(STD_UNITS[x]!)).join(' → ')}` +
          `  (势头 ${a.momentum.toFixed(2)} / ${b.momentum.toFixed(2)} / ${c.momentum.toFixed(2)})`,
      );
    }
  }
}
