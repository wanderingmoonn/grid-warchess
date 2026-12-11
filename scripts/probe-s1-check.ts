/**
 * **S1 验算：四条数 vs 引擎 81×81 对打表**（2026-12-11，S1 步）。
 *
 *   node --experimental-strip-types scripts/probe-s1-check.ts
 *
 * ── 它干什么 ──────────────────────────────────────────────────
 *
 * 拿 81 个标准兵两两比一遍（用 `power-s1.ts` 那四条数），
 * 和引擎真打出来的结果逐格比：
 *
 *   ① **方向错多少**：引擎说"行方赢"，四条数说"列方赢" —— 这是硬错。
 *   ② **环留住了几个**：环是"三方都打得动"的石头剪刀布。
 *      **留不住环 = 把关系压平了 = 这一版不能用。**
 *
 * ⚠️ **2026-12-11 14:1x 核对过一件容易搞错的事**：
 * 严格胜负的三点环有 **2604** 个；旧文档写的 260/134 是**去重**过的
 * （同一组三个兵按"最小 id 开头"只算一次）。**数的不是同一个东西**，
 * 不许拿来互相验。这一版按"每个环一条边起点都算"来数，
 * 所以下面报的数会比旧文档大，**是对的**。
 *
 * 引擎那边不是重新打（`probe-std-duel` 要 6480 场），而是**直接读已经
 * 写好的矩阵** `.tmp/std-matrix.txt`（那份是 `probe-std-duel --set full` 的产物）。
 * 文件不在就先跑一次那个。
 */

import * as fs from 'node:fs';
import { STD_UNITS, type StdUnit } from './lib/std-units.ts';
import { powerS1, compareS1, type PowerS1, type BaseAttrs } from './lib/power-s1.ts';

const MATRIX = '.tmp/std-matrix.txt';

/* ── 读引擎矩阵 ─────────────────────────────────────────────── */

/** 行/列表头里那个短名，和 `std-units.ts` 的顺序一一对应 */
const shortOf = (u: StdUnit): string => `${u.hp}-${u.armor}-${u.atk}-${u.burst}`;

function loadEngine(): string[][] {
  if (!fs.existsSync(MATRIX)) {
    console.error(`没有 ${MATRIX}。先跑：\n  node --experimental-strip-types scripts/probe-std-duel.ts --set full`);
    process.exit(1);
  }
  const lines = fs.readFileSync(MATRIX, 'utf8').split('\n').filter((l) => l.trim());
  const rows = lines.slice(1); /* 第一行是表头 */
  if (rows.length !== STD_UNITS.length) {
    throw new Error(`矩阵行数 ${rows.length} 和标准兵种数 ${STD_UNITS.length} 对不上`);
  }
  return rows.map((l) => {
    const parts = l.trim().split(/\s+/);
    const cells = parts.slice(1);
    if (cells.length !== STD_UNITS.length) {
      throw new Error(`一行 ${cells.length} 格，应为 ${STD_UNITS.length}：${l.slice(0, 40)}`);
    }
    return cells;
  });
}

/* ── 四条数 ─────────────────────────────────────────────────── */

const attrsOf = (u: StdUnit): BaseAttrs => ({
  maxHp: u.hp,
  armor: u.armor,
  atk: u.atk,
  burst: u.burst,
  splash: undefined,
});

const P: PowerS1[] = STD_UNITS.map((u) => powerS1(attrsOf(u)));

/* ── 主流程 ─────────────────────────────────────────────────── */

const E = loadEngine();
const n = STD_UNITS.length;

let cells = 0;
let agree = 0;
let wrongDir = 0;
let engineDraw = 0;
let formulaDraw = 0;
const wrongList: string[] = [];

for (let i = 0; i < n; i++) {
  for (let j = i + 1; j < n; j++) {
    const eng = E[i]![j]!;
    if (eng === '·') continue;
    const ev = eng === '赢' ? 1 : eng === '输' ? -1 : 0;
    const fv = compareS1(P[i]!, P[j]!);
    cells++;
    if (ev === 0) engineDraw++;
    if (fv === 0) formulaDraw++;
    if (fv === ev) agree++;
    else if (ev !== 0 && fv !== 0) {
      if (fv === -ev) {
        wrongDir++;
        if (wrongList.length < 12) {
          wrongList.push(`${shortOf(STD_UNITS[i]!)} ${eng} ${shortOf(STD_UNITS[j]!)}，公式反了`);
        }
      }
    }
  }
}

/* ── 三点环 ─────────────────────────────────────────────────── */

const beat = (a: number, b: number): boolean => E[a]![b] === '赢';

/** 双向都打得动（双方攻 > 对方甲）——这就是"三方都打得动"里的"打得动" */
const mutualHurt = (a: number, b: number): boolean => {
  const ua = STD_UNITS[a]!;
  const ub = STD_UNITS[b]!;
  return ua.atk - ub.armor > 0 && ub.atk - ua.armor > 0;
};

function scanRings(): { all: Array<[number, number, number]>; alive: Array<[number, number, number]> } {
  const all: Array<[number, number, number]> = [];
  const alive: Array<[number, number, number]> = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (!beat(i, j)) continue;
      for (let k = j + 1; k < n; k++) {
        const push = (r: [number, number, number]): void => {
          all.push(r);
          if (mutualHurt(r[0], r[1]) && mutualHurt(r[1], r[2]) && mutualHurt(r[2], r[0])) alive.push(r);
        };
        if (beat(j, k) && beat(k, i)) push([i, j, k]);
        if (beat(i, k) && beat(k, j)) push([i, k, j]);
      }
    }
  }
  return { all, alive };
}

const rings = scanRings();

const keeps = (r: [number, number, number]): boolean =>
  compareS1(P[r[0]]!, P[r[1]]!) === 1 && compareS1(P[r[1]]!, P[r[2]]!) === 1 && compareS1(P[r[2]]!, P[r[0]]!) === 1;

const aliveKept = rings.alive.filter(keeps).length;
const allKept = rings.all.filter(keeps).length;

/* ── 输出 ───────────────────────────────────────────────────── */

console.log(`引擎矩阵：${cells} 格   引擎判平/僵/殉 ${engineDraw} 格（${(100 * engineDraw / cells).toFixed(1)}%）`);
console.log(`四条数  ：判平 ${formulaDraw} 格（${(100 * formulaDraw / cells).toFixed(1)}%）`);
console.log(`\n完全一致 ${agree} / ${cells} = ${((100 * agree) / cells).toFixed(2)}%`);
console.log(`方向硬错 ${wrongDir} 格 = ${((100 * wrongDir) / cells).toFixed(2)}%`);
if (wrongList.length) console.log('  例：\n   ' + wrongList.join('\n   '));

console.log(`\n三点环：全部 ${rings.all.length} 个；其中"三方都打得动" ${rings.alive.length} 个`);
console.log(`四条数留住的环：三方都打得动 ${aliveKept} / ${rings.alive.length}；全部 ${allKept} / ${rings.all.length}`);
for (const r of rings.alive.filter(keeps).slice(0, 6)) {
  console.log(`  ✓ ${r.map((x) => shortOf(STD_UNITS[x]!)).join(' → ')}`);
}

