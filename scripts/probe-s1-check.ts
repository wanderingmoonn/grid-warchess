/**
 * **第一版 S1（已废弃，留档用）：怎么读 81 表、怎么扫环**——2026-12-11 的历史记录。
 *
 *   node --experimental-strip-types scripts/probe-s1-check.ts
 *
 * ── 为什么废弃 ────────────────────────────────────────────────
 *
 * 用户 2026-12-11 14:17：「**算输赢本身就算不出来**，这里应该算的是势头」。
 * 第一版 S1 量的是"用四条数能不能判出谁赢"，**问题问错了**。
 *
 * 而且它判不出来还有个更硬的原因：那四条数里塞了"标准兵"当外部尺子，
 * 等于拿一个虚构的对手去比，本来就不可能对上引擎的两两对打。
 *
 * 量出来的数（完整体现在 `docs/DATA-S1-FIRST-VERSION-2026-12-11.md`）：
 *   · 和引擎完全一致 64.85%
 *   · 方向硬错 11.11%
 *   · "三方都打得动"的环 **0 / 555**
 *
 * ── 这一文件现在还有用的部分 ──────────────────────────────────
 *
 * 1. **怎么读 `.tmp/std-matrix.txt`**（`probe-std-duel --set full` 的产物）；
 * 2. **怎么扫三点环**（严格胜负 / "三方都打得动"两类怎么分）；
 * 3. **环数口径的坑**：严格胜负三点环 **2604** 个、"三方都打得动" **555** 个。
 *    旧文档写的 260 / 134 是**去重**过的（同一组三个兵按最小 id 开头只算一次），
 *    **两种数法不能互相验**。
 */

import * as fs from 'node:fs';
import { STD_UNITS, type StdUnit } from './lib/std-units.ts';

const MATRIX = '.tmp/std-matrix.txt';

const shortOf = (u: StdUnit): string => `${u.hp}-${u.armor}-${u.atk}-${u.burst}`;

function loadEngine(): string[][] {
  if (!fs.existsSync(MATRIX)) {
    console.error(`没有 ${MATRIX}。先跑：\n  node --experimental-strip-types scripts/probe-std-duel.ts --set full`);
    process.exit(1);
  }
  const lines = fs.readFileSync(MATRIX, 'utf8').split('\n').filter((l) => l.trim());
  return lines.slice(1).map((l) => l.trim().split(/\s+/).slice(1));
}

const E = loadEngine();
const n = STD_UNITS.length;
const beat = (a: number, b: number): boolean => E[a]![b] === '赢';

/** 双向都打得动（双方攻 > 对方甲） */
const mutualHurt = (a: number, b: number): boolean => {
  const ua = STD_UNITS[a]!;
  const ub = STD_UNITS[b]!;
  return ua.atk - ub.armor > 0 && ub.atk - ua.armor > 0;
};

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

console.log(`引擎矩阵读到了，共 ${n} 个兵`);
console.log(`严格胜负三点环：${all.length} 个`);
console.log(`其中"三方都打得动"：${alive.length} 个`);
console.log('\n⚠️ 旧文档写的 260 / 134 是去重过的（按最小 id 开头只算一次），');
console.log('   这里的 2604 / 555 是"每个起点都算"，**两种数法不能互相验**。');

const sample = alive[0];
if (sample) {
  console.log(`\n随便看一个环：${sample.map((x) => shortOf(STD_UNITS[x]!)).join(' → ')}`);
}
