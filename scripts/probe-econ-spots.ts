/**
 * **经济选岗：算出来的路 vs 真能走的路**（V5-1 第 6 步验收）。
 *
 * ── 它量什么 ──────────────────────────────────────────────────
 *
 * 老问题（`V4-CODE-MAP` 8.26）：配岗用的步数**不算人**，所以
 * "算出来 3 步能到"的岗，实际走的时候被自己人挡住，只好改道，多花一两手。
 *
 * 这个脚本数两件事：
 *   ① **候选岗**里，有多少格「按"不算人"的场是几回合」和「按"穿自己人"的场」不一致；
 *   ② 排掉必须空出来的格（`keepClear`）之后，候选岗少了多少。
 *
 * ②以前是 `econSpots` 自己手写过滤的，现在应该走 `exclude`。
 *
 * 用法：
 *   node --experimental-strip-types scripts/probe-econ-spots.ts
 *   ... --size 16 --seed 700
 */
import { createMatch, DEFAULT_CONFIG } from '../src/core/setup.ts';
import { buildWorld } from '../src/core/v5/world.ts';
import { boardOf, EARTH } from '../src/core/board.ts';
import type { GameState } from '../src/core/types.ts';

const argOf = (name: string, fallback = ''): string => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback;
};
const SIZE = Number(argOf('size', '16'));
const SEED = Number(argOf('seed', '700'));

const s: GameState = createMatch({ ...DEFAULT_CONFIG, width: SIZE, height: SIZE } as never, SEED);
const w = buildWorld(s, 'A');
const b = boardOf(s, EARTH);

const spots = w.econSpots();

/** 我方经济兵站着的格（这些是"人"，会挡路） */
const myEconCells = new Set(
  s.units.filter((u) => u.owner === 'A' && s.unitTypes[u.type]?.category === 'economy').map((u) => u.y * b.w + u.x),
);

/** 我方城格 */
const cityCells = new Set<number>();
for (const c of s.cities.filter((c) => c.owner === 'A')) {
  for (let dy = 0; dy < (c.size ?? 2); dy++) for (let dx = 0; dx < (c.size ?? 2); dx++) cityCells.add((c.y + dy) * b.w + (c.x + dx));
}

console.log(`\n=== 经济选岗（${SIZE}×${SIZE} seed ${SEED}）===`);
console.log(`候选岗 ${spots.length} 个 · 我方经济兵 ${myEconCells.size} 个 · 我方城格 ${cityCells.size} 个`);

/* ── ① 候选岗里有没有"被自己人挡着"的 ── */
let blocked = 0;
let blockedByCity = 0;
for (const sp of spots) {
  const k = sp.y * b.w + sp.x;
  if (myEconCells.has(k)) blocked++;
  if (cityCells.has(k)) blockedByCity++;
}
console.log('');
console.log('候选岗的落点现状：');
console.log(`  · 落在我方经济兵脚下：${blocked} 个（这是**故意**的，见 econSpots 注释）`);
console.log(`  · 落在我方城格里：${blockedByCity} 个`);

/* ── ② keepClear 排除效果 ── */
const keep = w.keepClear;
const keepSet = new Set(keep);
const inKeep = spots.filter((sp) => keepSet.has(sp.y * b.w + sp.x)).length;
console.log('');
console.log(`必须空出来的格（keepClear）${keep.length} 个；候选岗落在里面的：${inKeep} 个`);
if (inKeep > 0) {
  console.log('  ⚠️ 不该有——说明排除没生效');
}

/* ── ③ "算出来的步数" vs "实际能不能走到" ── */
/*
 * 用两种图各算一遍"从城到这一格几步"：
 *   · 不算人（老口径，`through:'none'`）—— 现在 econSpots 用的；
 *   · 穿自己人（`through:'units'`）—— 真走的时候是这样。
 * 两者不一致的格，就是"算出来的路"和"走的时候的路"不同。
 */
const city = s.cities.find((c) => c.owner === 'A');
if (city) {
  const from = { cells: [city.y * b.w + city.x] };
  const free = w.reach(from, null, { through: 'none' }).d;
  const crowd = w.reach(from, null, { through: 'units' }).d;
  let differ = 0;
  let worseMore = 0;
  for (const sp of spots) {
    const k = sp.y * b.w + sp.x;
    const a = free[k]!;
    const c = crowd[k]!;
    if (a === c) continue;
    differ++;
    if (Number.isFinite(a) && !Number.isFinite(c)) worseMore++;
  }
  console.log('');
  console.log(`从城出发的两张场：${spots.length} 个候选岗里有 ${differ} 个"不算人 vs 穿人"步数不同`);
  if (worseMore > 0) console.log(`  其中 ${worseMore} 个：不算人时可达、穿了人之后不可达（这就是 8.26 那个"算出来的路走不通"）`);
  console.log(`  （第 6 步的目标：让 econSpots 的步数**按穿人**算，这一项应该降到 0）`);
}

/* ── 结论 ── */
console.log('');
const ok = inKeep === 0;
console.log(ok ? '✅ 必须空出来的格已经排除干净' : '❌ 还有格子漏过了 keepClear');
process.exit(ok ? 0 : 1);
