/**
 * **按兵种判通行：改前 / 改后对比**（V5-1 第 5 步验收）。
 *
 * ── 它证明什么 ────────────────────────────────────────────────
 *
 * `docs/ANALYSIS-WALKABILITY-2026-12-09.md` 量出 108 / 411 个兵种
 * 在 AI 的距离场里走错路。这个脚本给**一支具体的兵**建一张场，
 * 把"水位（水面/深水）上不可达的格数"数出来：
 *
 *   · 改前（不传 `unit`，`passable` 口径）：**水上的格全是不可达**；
 *   · 改后（传 `unit`）：船在水上可达、在陆地上不可达；飞行兵处处可达。
 *
 * ── 判据（都可数，不靠感觉）────────────────────────────────────
 *
 * | 兵种 | 水面上可达格 | 陆地上可达格 |
 * |---|---|---|
 * | 陆军（长枪兵） | **0** | > 0 |
 * | 水军（船） | **> 0** | **0** |
 * | 飞行兵 | > 0 | > 0 |
 *
 * 用法：
 *   node --experimental-strip-types scripts/probe-walk-per-unit.ts
 *   ... --size 16
 */
import { terrainPassable, terrainNavigable } from '../src/core/terrain-defs.ts';
import { isNaval } from '../src/core/naval.ts';
import { createMatch, DEFAULT_CONFIG } from '../src/core/setup.ts';
import { graph, field } from '../src/core/v5/reach.ts';
import { boardOf, EARTH } from '../src/core/board.ts';
import { surfaceTerrain } from '../src/core/bridges.ts';
import {UNIT_TYPES} from '../src/core/config.ts';
import { EXPANSIONS } from '../src/core/expansions.ts';
import { airLayer } from '../src/core/rules.ts';
import type { GameState, UnitTypeDef } from '../src/core/types.ts';

const argOf = (name: string, fallback = ''): string => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback;
};
const SIZE = Number(argOf('size', '16'));

/** 找兵种（核心优先，找不到查扩展） */
function findType(id: string): UnitTypeDef | undefined {
  if (UNIT_TYPES[id]) return UNIT_TYPES[id];
  for (const e of EXPANSIONS) for (const u of e.units ?? []) if (u.id === id) return u;
  return undefined;
}

/**
 * 开一局，然后**把起点挪到水上**——不然船从陆地出发一步都走不了。
 *
 * 找一个有水的图：如果随机图没水，直接报告"这局没水，换种子"。
 */
function makeGame(seed: number): GameState {
  for (let k = 0; k < 40; k++) {
    const s = createMatch({ ...DEFAULT_CONFIG, width: SIZE, height: SIZE } as never, seed + k);
    const board = boardOf(s, EARTH);
    const wet = board.tiles.some((t) => {
      const tt = surfaceTerrain(t);
      return tt === 'water' || tt === 'deep';
    });
    if (wet) return s;
  }
  throw new Error(`找了 40 个种子，${SIZE}×${SIZE} 上都没有水`);
}

const s = makeGame(700);
const board = boardOf(s, EARTH);
const n = board.w * board.h;

/**
 * 把全图按"只有水军能走 / 只有陆军能走 / 两边都能走"分三堆。
 *
 * ⚠️ **别按地形名字硬分，按"谁真能走"分**。实测踩过两次：
 *   ① 桥面：陆军和水军都能走（`terrainWalkable` 对两种都返回 true）；
 *   ② **浅滩**：也是两边共用（`config.ts` 的 `navigable` 把 shallow 算作可通航）。
 * 按地形名字分会把浅滩算进"陆地"，于是"船的陆地上可达格数"莫名其妙是 6。
 */
const wetOnly: number[] = [];
const dryOnly: number[] = [];
const shared: number[] = [];
for (let k = 0; k < n; k++) {
  const t = surfaceTerrain(board.tiles[k]);
  if (t === undefined) continue;
  const byLand = terrainPassable(t);
  const byWater = terrainNavigable(t);
  if (byWater && !byLand) wetOnly.push(k);
  else if (byLand && !byWater) dryOnly.push(k);
  else shared.push(k); /* 两边都能走，不参与判别 */
}

/** 起点候选：水军只能从"水军能走"的格上出发 */
const startPool = (def: UnitTypeDef | undefined): number[] => {
  if (!def) return [...wetOnly, ...shared];
  if (isNaval(def)) return [...wetOnly, ...shared];
  if (airLayer(def)) return [...wetOnly, ...shared, ...dryOnly];
  return [...dryOnly, ...shared];
};

/** 从一个起点出发，数"水面上可达"和"陆地上可达"各多少格 */
function count(unit: UnitTypeDef | undefined): { wetN: number; dryN: number; from: string } {
  /*
   * 起点怎么挑：**传了 `unit` 就从它能站的第一格出发**（船从水上、陆军从陆地），
   * 否则从任意一格出发。这是为了让两边都在"它本来就会站的地方"起步——
   * 否则船从陆地出发，答案永远是 0，测不出"它能不能在水上走"。
   */
  let from = (wetOnly[0] ?? shared[0] ?? dryOnly[0])!;
  if (unit) {
    const g0 = graph(s, { unit });
    const start = startPool(unit).find((k) => g0.enterCost(k) !== null);
    if (start !== undefined) from = start;
  }
  const f = field({ cells: [from] }, null, graph(s, { unit }));
  let wetN = 0;
  let dryN = 0;
  for (let k = 0; k < n; k++) {
    if (!Number.isFinite(f.d[k]!)) continue;
    if (k === from) continue;
    if (wetOnly.includes(k)) wetN++;
    else if (dryOnly.includes(k)) dryN++;
    /* `shared`（桥、浅滩）两边都能走，不参与判别 */
  }
  const x = from % board.w;
  const y = (from - x) / board.w;
  return { wetN, dryN, from: `(${x},${y})` };
}

const samples: Array<{ id: string; label: string }> = [
  { id: 'spearman', label: '陆军（长枪兵）' },
  { id: 'boat', label: '水军（船）' },
  { id: 'griffin-rider', label: '飞行（狮鹫骑士）' },
];

console.log(`\n=== 按兵种判通行（${SIZE}×${SIZE}，只水军 ${wetOnly.length} / 只陆军 ${dryOnly.length} / 共用 ${shared.length} 格）===`);
console.log('兵种'.padEnd(18) + '起点'.padEnd(10) + '水面上可达'.padEnd(12) + '陆地上可达');
console.log('─'.repeat(60));

const rows: Array<{ label: string; wetN: number; dryN: number; ok: boolean }> = [];

/* ① 老行为（不传 unit）：所有人共用陆军口径 */
{
  const r = count(undefined);
  console.log('（老行为）'.padEnd(18) + r.from.padEnd(10) + String(r.wetN).padEnd(12) + String(r.dryN));
}

/* ② 新行为：按兵种 */
for (const { id, label } of samples) {
  const def = findType(id);
  if (!def) {
    console.log(`${label}（找不到 ${id}）`);
    continue;
  }
  const r = count(def);
  console.log(label.padEnd(18) + r.from.padEnd(10) + String(r.wetN).padEnd(12) + String(r.dryN));

  /* 判据：水面兵水上有、陆地无；陆军反之；飞行都有 */
  let ok = false;
  if (isNaval(def)) ok = r.wetN > 0 && r.dryN === 0;
  else if (airLayer(def)) ok = r.wetN > 0 && r.dryN > 0;
  else ok = r.wetN === 0 && r.dryN > 0;
  rows.push({ label, wetN: r.wetN, dryN: r.dryN, ok });
}

console.log('');
let bad = 0;
for (const r of rows) {
  if (!r.ok) {
    bad++;
    console.log(`  ✗ ${r.label}：水上 ${r.wetN} / 陆地 ${r.dryN} —— 不符合"按兵种判"的期望`);
  } else {
    console.log(`  ✅ ${r.label}：水上 ${r.wetN} / 陆地 ${r.dryN}`);
  }
}
console.log('');
if (bad > 0) {
  console.log(`${bad} 个兵种不符合期望 —— 第 5 步没做完。`);
  process.exit(1);
} else {
  console.log('全部符合期望：距离场已经认识兵种了。');
}
