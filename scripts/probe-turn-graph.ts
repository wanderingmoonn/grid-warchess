/**
 * **一回合图的验收**（V5-1 第 7 步）。
 *
 * ── 它证明什么 ────────────────────────────────────────────────
 *
 * `ceil(步数 / 移动力)` 假设"每回合都能走满"，但引擎不是这样：
 * 森林每格要 2 步，走完预算就没了，剩下的**浪费掉**。
 *
 * 这个脚本拿**真·引擎**当裁判：
 *   ① 用引擎的 `searchMovement` 一步一步模拟"每回合走一次、走能到的最远格"，
 *      数出**真要走几回合**（这是标准答案）；
 *   ② 和老算法 `ceil(步数/move)` 比；
 *   ③ 和一回合图 `graph({move})` 的 `d` 比。
 *
 * 期望：
 *   · 一回合图 **全部一致**（它就是照引擎的规则建的）；
 *   · `ceil` **有一部分不一致**（那正是要修的东西）。
 *
 * 用法：
 *   node --experimental-strip-types scripts/probe-turn-graph.ts
 *   ... --size 16 --pairs 200
 */
import { terrainPassable } from '../src/core/terrain-defs.ts';
import { createMatch, DEFAULT_CONFIG } from '../src/core/setup.ts';
import { graph, field } from '../src/core/v5/reach.ts';
import { boardOf, EARTH } from '../src/core/board.ts';
import { surfaceTerrain } from '../src/core/bridges.ts';
import {} from '../src/core/config.ts';
import { searchMovement } from '../src/core/rules.ts';
import type { GameState, Unit, UnitTypeDef } from '../src/core/types.ts';

const argOf = (name: string, fallback = ''): string => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback;
};
const SIZE = Number(argOf('size', '16'));
const PAIRS = Number(argOf('pairs', '200'));
const MOVE = Number(argOf('move', '2'));

/** 找一个森林多的图（森林让 ceil 出错最明显） */
function makeGame(): GameState {
  let best: GameState | null = null;
  let bestForest = 0;
  for (let k = 0; k < 60; k++) {
    const s = createMatch({ ...DEFAULT_CONFIG, width: SIZE, height: SIZE } as never, 300 + k);
    const b = boardOf(s, EARTH);
    const f = b.tiles.filter((x) => surfaceTerrain(x) === 'forest').length;
    if (f > bestForest) {
      bestForest = f;
      best = s;
    }
  }
  return best!;
}

const s = makeGame();
const b = boardOf(s, EARTH);
const nForest = b.tiles.filter((x) => surfaceTerrain(x) === 'forest').length;

/* 造一个"干净的探针兵种"：移动力 = MOVE，没有能力钩子 */
const PROBE = '__probe_move';
const probeDef = {
  id: PROBE,
  name: PROBE,
  era: 1,
  category: 'combat',
  hp: 10,
  atk: 1,
  range: 1,
  move: MOVE,
  cost: 0,
} as unknown as UnitTypeDef;

const unitAt = (k: number): Unit => ({
  id: `p${k}`,
  owner: 'A',
  type: PROBE,
  x: k % b.w,
  y: (k - (k % b.w)) / b.w,
  hp: 10,
  kills: 0,
  moved: false,
  acted: false,
});

const sProbe: GameState = { ...s, unitTypes: { ...s.unitTypes, [PROBE]: probeDef }, units: [] };

/* ── 标准答案：从 from 出发做一次 BFS，"走一回合 = 一层" ──────────
 *
 * ⚠️ **不能贪心**。我第一版是"每回合挑走得最远的那格"，那是**错的**：
 * 走得最远 不等于 离目标最近，而且下一回合的可选范围会变。
 * 唯一正确的答案是"把整张一回合图 BFS 一遍"——那就是数学上的最短路。
 *
 * 所以这里**不自己造图**，而是直接调引擎逐格问"这一回合能到哪"，
 * 再跑一遍 BFS。**这条路径完全不经过我的 `reach.ts`**，所以它是独立的裁判。
 */
function trueTurnsAll(from: number): Float64Array {
  const n = b.w * b.h;
  const d = new Float64Array(n).fill(Infinity);
  d[from] = 0;
  const q = [from];
  for (let i = 0; i < q.length; i++) {
    const cur = q[i]!;
    /* 从 cur 出发，引擎说这一回合能到哪些格 */
    for (const to of searchMovement(sProbe, unitAt(cur)).keys()) {
      if (to === cur) continue;
      if (d[to]! > d[cur]! + 1) {
        d[to] = d[cur]! + 1;
        q.push(to);
      }
    }
  }
  return d;
}

/* 挑可站的格当起终点 */
const spots: number[] = [];
for (let k = 0; k < b.w * b.h; k++) {
  const t = surfaceTerrain(b.tiles[k]);
  if (t && terrainPassable(t)) spots.push(k);
}

let checked = 0;
let ceilWrong = 0;
let graphWrong = 0;
const ceilErr: number[] = [];
const graphErr: number[] = [];
const examples: string[] = [];

/* 图只建一次，所有起点共用（这就是"建一次复用"的用法） */
const G = graph(sProbe, { unit: probeDef, move: MOVE });

/* 每个起点只算一次 BFS，缓存起来 */
const TRUTH = new Map<number, Float64Array>();
const truthOf = (from: number): Float64Array => {
  let t = TRUTH.get(from);
  if (!t) {
    t = trueTurnsAll(from);
    TRUTH.set(from, t);
  }
  return t;
};

let tried = 0;
while (checked < PAIRS && tried < PAIRS * 6) {
  tried++;
  const from = spots[Math.floor(Math.random() * spots.length)]!;
  const to = spots[Math.floor(Math.random() * spots.length)]!;
  if (from === to) continue;

  const truth = truthOf(from)[to]!;
  if (!Number.isFinite(truth)) continue;

  /* ① 老算法：步数 ÷ 移动力（步数用一格一层的图算全路，不是一步） */
  const stepGraph = graph(sProbe, { unit: probeDef });
  const steps = field({ cells: [from] }, null, stepGraph).d[to]!;
  if (!Number.isFinite(steps)) continue;
  const ceilGuess = Math.ceil(steps / MOVE);

  /* ② 一回合图 */
  const d = field({ cells: [from] }, null, G).d;
  const graphGuess = d[to]!;

  checked++;
  if (ceilGuess !== truth) {
    ceilWrong++;
    ceilErr.push(truth - ceilGuess);
    if (examples.length < 5) {
      examples.push(
        `(${from % b.w},${Math.floor(from / b.w)})→(${to % b.w},${Math.floor(to / b.w)})：步数 ${steps}，ceil 说 ${ceilGuess}，真走 ${truth}`,
      );
    }
  }
  if (graphGuess !== truth) {
    graphWrong++;
    graphErr.push(truth - graphGuess);
  }
}

console.log(`\n=== 一回合图验收（${SIZE}×${SIZE}，森林 ${nForest} 格，移动力 ${MOVE}）===`);
console.log(`检查 ${checked} 个 (起点,终点) 对\n`);
console.log(`① 老算法 ceil(步数/${MOVE})：错 ${ceilWrong} 个（${((ceilWrong / checked) * 100).toFixed(1)}%）`);
if (ceilErr.length) {
  const avg = ceilErr.reduce((a, x) => a + x, 0) / ceilErr.length;
  console.log(`   平均少算 ${avg.toFixed(2)} 回合，最大 ${Math.max(...ceilErr)}，最小 ${Math.min(...ceilErr)}`);
}
console.log(`② 一回合图 graph({move:${MOVE}})：错 ${graphWrong} 个（${((graphWrong / checked) * 100).toFixed(1)}%）`);

if (examples.length) {
  console.log('\nceil 算错的例子：');
  for (const e of examples) console.log('  ' + e);
}

console.log('');
if (graphWrong === 0 && ceilWrong > 0) {
  console.log('✅ 一回合图和引擎真值完全一致，且老算法确实会算错 —— 这一步做对了。');
} else if (graphWrong === 0 && ceilWrong === 0) {
  console.log('⚠️ 两者都对：这张图上 ceil 恰好没出错。换 --pairs 或 --size 再试。');
} else {
  console.log(`❌ 一回合图有 ${graphWrong} 个和引擎不一致 —— 建图方式和引擎口径不同。`);
  process.exit(1);
}
