/**
 * **按兵种算行军回合：会改变多少？**（V5-1 第 8 步的前置测量）
 *
 * ── 量什么 ────────────────────────────────────────────────────
 *
 * `marchTurns(u, city)` 现在用的是**我方战斗兵的中位移动力**，
 * 所有兵共用一张场——所以步兵、骑兵、炮兵的"几回合到"是同一个数。
 *
 * 这个脚本对每个兵各算一遍（用一回合图 `graph({unit, move})`），数：
 *   ① 有多少兵的回合数和"中位口径"不一样；
 *   ② 差几回合；
 *   ③ 会不会让"1 手内能到（here）"这个分组翻边——那才是真正影响决策的。
 *
 * 用法：
 *   node --experimental-strip-types scripts/probe-march-per-unit.ts
 *   ... --size 16 --seed 500
 */
import { createMatch, DEFAULT_CONFIG } from '../src/core/setup.ts';
import { buildWorld } from '../src/core/v5/world.ts';
import { graph, field } from '../src/core/v5/reach.ts';
import { boardOf, EARTH } from '../src/core/board.ts';
import { utype, effectiveStats } from '../src/core/rules.ts';
import type { GameState } from '../src/core/types.ts';

const argOf = (name: string, fallback = ''): string => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback;
};
const SIZE = Number(argOf('size', '16'));
const SEED = Number(argOf('seed', '500'));

const s: GameState = createMatch({ ...DEFAULT_CONFIG, width: SIZE, height: SIZE } as never, SEED);
const w = buildWorld(s, 'A');
const b = boardOf(s, EARTH);

/* 中位口径：现在 marchFrom 用的那个数 */
const combatMoves = s.units
  .filter((u) => u.owner === 'A' && utype(s, u.type).category === 'combat')
  .map((u) => effectiveStats(s, u).move)
  .sort((a, b) => a - b);
const medianMove = combatMoves.length ? combatMoves[Math.floor(combatMoves.length / 2)]! : 2;

console.log(`\n=== 按兵种算行军回合（${SIZE}×${SIZE} seed ${SEED}）===`);
console.log(`我方战斗兵 ${combatMoves.length} 个，移动力分布 ${JSON.stringify(combatMoves)}，中位 ${medianMove}`);

const foeCities = w.foeCities;
if (foeCities.length === 0) {
  console.log('没有敌城，跳过');
  process.exit(0);
}
const target = foeCities[0]!;
const w0 = b.w;

/*
 * ⚠️ **目标不是城的锚点，是城的"外一圈"**。
 *
 * `searchMovement` 不许站进敌城（敌方建筑不能停），所以"到城的锚点"永远 `Infinity`。
 * 而行军的真实目标是"走到城门口"——城的 2×2 外面那一圈。
 * 老 `marchTurns` 能给出数，是因为它的场只算地形（能穿城），
 * 那个数偏小（相当于"穿过城墙直接站进去"）。
 */
const ring: number[] = [];
{
  const sz = target.size ?? 2;
  for (let y = target.y - 1; y <= target.y + sz; y++) {
    for (let x = target.x - 1; x <= target.x + sz; x++) {
      if (x < 0 || y < 0 || x >= w0 || y >= b.h) continue;
      /* 只要外圈，不要城自己那几格 */
      if (x >= target.x && x < target.x + sz && y >= target.y && y < target.y + sz) continue;
      ring.push(y * w0 + x);
    }
  }
}
const ringMin = (d: Float64Array): number => {
  let m = Infinity;
  for (const k of ring) if (Number.isFinite(d[k]!)) m = Math.min(m, d[k]!);
  return m;
};

let total = 0;
let differ = 0;
let flips = 0;
const diffs: number[] = [];
const lines: string[] = [];

/* 按兵种缓存图（同兵种一张图） */
const graphCache = new Map<string, ReturnType<typeof graph>>();
const graphOf = (typeId: string) => {
  let g = graphCache.get(typeId);
  if (!g) {
    const def = utype(s, typeId);
    g = graph(s, { unit: def, move: Math.max(1, effectiveStats(s, { type: typeId } as never).move ?? 2) });
    graphCache.set(typeId, g);
  }
  return g;
};

for (const u of s.units.filter((x) => x.owner === 'A' && utype(s, x.type).category === 'combat')) {
  const from = u.y * w0 + u.x;
  const oldTurns = w.marchTurns(u, target);
  if (!Number.isFinite(oldTurns)) continue;
  const g = graphOf(u.type);
  const d = field({ cells: [from] }, null, g).d;
  /*
   * 新的算法：到"城门口"几回合。
   *   · 用一回合图（`graph({unit,move})`）= 按这个兵自己的移动力、每回合的浪费算进去；
   *   · 目标是外圈，不是城内。
   */
  const newTurns = ringMin(d);
  if (!Number.isFinite(newTurns)) continue;
  total++;
  if (oldTurns !== newTurns) {
    differ++;
    diffs.push(newTurns - oldTurns);
    /* "1 手内能到"这个分组会不会翻 */
    if ((oldTurns <= 1) !== (newTurns <= 1)) flips++;
    if (lines.length < 8) {
      lines.push(
        `  ${u.type.padEnd(12)} 移动力 ${effectiveStats(s, u).move}  (${u.x},${u.y})→城：老 ${oldTurns} / 新 ${newTurns}`,
      );
    }
  }
}

console.log('');
console.log(`能算出来的兵 ${total} 个`);
console.log(`回合数不同：${differ} 个（${total ? ((differ / total) * 100).toFixed(0) : 0}%）`);
if (diffs.length) {
  console.log(`  平均差 ${(diffs.reduce((a, x) => a + x, 0) / diffs.length).toFixed(2)} 回合`);
  console.log(`  最大 ${Math.max(...diffs)}，最小 ${Math.min(...diffs)}`);
}
console.log(`"1 手内能到"这个分组翻边的：${flips} 个 ← **这个数才是影响决策的**`);
if (lines.length) {
  console.log('\n前几个例子：');
  for (const l of lines) console.log(l);
}
