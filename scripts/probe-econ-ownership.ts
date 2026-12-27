/**
 * **经济岗的城的归属对不对**（V5-2 修 bug 的验收）。
 *
 * ── 它查什么 ──────────────────────────────────────────────────
 *
 * `econSpots()` 给每个"能产经济的地块"打一个 `cityId`（这块地归哪座城）。
 * 这个归属决定"哪座城该派经济兵"。
 *
 * **v4 的 bug**：`seen` 写在外层，第一座城扫过全图就把走得到的格全标了，
 * 于是**第二座城一格都拿不到**。
 *
 * 实测（16×16，c1@(6,9) / c2@(9,9)）：
 *   v4：79 个岗，全部 c1，c2 是 0 个（连离 c2 更近的 (9,0)、(9,2) 也判给 c1）
 *   v5：53 / 26 个，两座城都有
 *
 * ── 判据 ────────────────────────────────────────────────────
 *
 * **每座我方城都该分到岗**（只要有岗可分成）。
 * 只要有一局出现"两座城、其中一座 0 岗"，就是没修好或又坏了。
 *
 * 用法：
 *   node --experimental-strip-types scripts/probe-econ-ownership.ts
 *   ... --games 12
 */
import { createMatch, DEFAULT_CONFIG } from '../src/core/setup.ts';
import { buildWorld as buildV5 } from '../src/core/v5/world.ts';
import { buildWorld as buildV4 } from '../src/core/v4/world.ts';
import type { PlayerId } from '../src/core/types.ts';

const argOf = (name: string, fallback = ''): string => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback;
};
const GAMES = Number(argOf('games', '12'));

const countBy = (spots: ReadonlyArray<{ cityId: string }>): Record<string, number> => {
  const m: Record<string, number> = {};
  for (const sp of spots) m[sp.cityId] = (m[sp.cityId] ?? 0) + 1;
  return m;
};

let v5Bad = 0;
let v4Bad = 0;
const lines: string[] = [];

for (let i = 0; i < GAMES; i++) {
  const size = [12, 16, 20][i % 3]!;
  const seed = 500 + i;
  const s = createMatch({ ...DEFAULT_CONFIG, width: size, height: size } as never, seed);

  for (const me of ['A', 'B'] as const) {
    const w5 = buildV5(s, me as PlayerId);
    const w4 = buildV4(s, me as PlayerId);
    const cities = w5.myCities.map((c) => c.id);
    if (cities.length < 2) continue; /* 一座城谈不上"分给谁" */

    const s5 = w5.econSpots();
    const s4 = w4.econSpots();
    if (s5.length === 0) continue; /* 没有岗可分成，不算 */

    const c5 = countBy(s5);
    const c4 = countBy(s4);
    const zero5 = cities.filter((id) => !c5[id]);
    const zero4 = cities.filter((id) => !c4[id]);

    if (zero5.length > 0) v5Bad++;
    if (zero4.length > 0) v4Bad++;
    if (zero5.length > 0 && lines.length < 8) {
      lines.push(`  ✗ seed ${seed} ${size}×${size} me=${me}：${cities.join('/')} 分配到 ${JSON.stringify(c5)}，${zero5.join('/')} 是 0 岗`);
    }
  }
}

console.log(`\n=== 经济岗归属（${GAMES} 局）===`);
console.log(`v4（有 bug）：${v4Bad} 局出现"有城 0 岗"`);
console.log(`v5（已修）  ：${v5Bad} 局出现"有城 0 岗"`);
if (lines.length > 0) {
  console.log('\nv5 的问题局：');
  for (const l of lines) console.log(l);
}
console.log('');
if (v5Bad > 0) {
  console.log('❌ 还有城一个岗都分不到——归属还是错的。');
  process.exit(1);
} else {
  console.log('✅ 每一局里每座城都分到了岗（对比 v4 的那一列，就是修掉的那个 bug）。');
}
