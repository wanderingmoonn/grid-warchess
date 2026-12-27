/**
 * **对拍：新 `reach.field` 和旧的 `world.distanceField` 等价吗？**
 *
 * 这是 V5-1 第 2 步的验收（见 `docs/PLAN-V5-1-2026-12-09.md`）。
 *
 * ── 为什么必须对拍 ────────────────────────────────────────────
 *
 * 第 3、4 步要把所有调用点从旧入口搬到新入口，验收是"40 题读数一字不变"。
 * 但如果新实现本身就和旧的不一样，那"一字不变"就变成了"两处都错"。
 * 所以**先单独证明两个实现等价**，再去搬家。
 *
 * ── 怎么比 ────────────────────────────────────────────────────
 *
 * 抽 N 组（地图、种子、起点集、开关组合），把两边的 `dist` 逐格比：
 *   · 所有格都相等 → 等价；
 *   · 有任何一格不等 → 打印出来，这一组算失败。
 *
 * 开关组合要覆盖实际用到的每一档（见下表）。
 *
 * 用法：
 *   node --experimental-strip-types scripts/probe-reach-equivalent.ts
 *   ... --cases 40        多抽几组
 *   ... --seed 7          换随机种子
 */
import { createMatch, DEFAULT_CONFIG } from '../src/core/setup.ts';
import { graph, field } from '../src/core/v5/reach.ts';
import { boardOf, EARTH } from '../src/core/board.ts';
import type { GameState } from '../src/core/types.ts';

const argOf = (name: string, fallback = ''): string => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback;
};
const CASES = Number(argOf('cases', '24'));
const SEED0 = Number(argOf('seed', '1'));

/** 旧的 `distanceField` 不导出，这里通过 `buildWorld().field()` 间接拿到 */
import { buildWorld } from '../src/core/v4/world.ts';

/**
 * 开一局：不同尺寸都试，因为深度上限和边界行为随尺寸变。
 */
function makeGame(seed: number, size: number): GameState {
  return createMatch({ ...DEFAULT_CONFIG, width: size, height: size } as never, seed);
}

/** 挑一组起点：一部分取我方单位所在格，一部分取随机格 */
function pickSources(s: GameState, k: number): number[] {
  const w = boardOf(s, EARTH).w;
  const h = boardOf(s, EARTH).h;
  const out: number[] = [];
  const mine = s.units.filter((u) => u.owner === 'A');
  for (let i = 0; i < Math.min(k, mine.length); i++) out.push(mine[i]!.y * w + mine[i]!.x);
  /* 不够就随机补 */
  let guard = 0;
  while (out.length < k && guard++ < 200) {
    const x = Math.floor(Math.random() * w);
    const y = Math.floor(Math.random() * h);
    const kk = y * w + x;
    if (!out.includes(kk)) out.push(kk);
  }
  return out;
}

let pass = 0;
let fail = 0;
const failures: string[] = [];

for (let c = 0; c < CASES; c++) {
  const size = [12, 16, 20][c % 3]!;
  const seed = SEED0 + c;
  const s = makeGame(seed, size);
  const world = buildWorld(s, 'A');
  const n = boardOf(s, EARTH).w * boardOf(s, EARTH).h;
  const sources = pickSources(s, 1 + (c % 4));

  /*
   * 逐档比较。
   *
   * `perTurn` 旧实现是"把步折成回合"（在最后一步 ceil），新实现设成"一格一层"，
   * 所以要按同样的折法比：新实现给"步"，再自己 ceil。
   */
  type Case = { label: string; old: () => Float64Array | null; neu: () => Float64Array | null };
  const cases: Case[] = [
    {
      label: 'default（一格一层、陆地、不看单位）',
      old: () => world.field(sources).dist,
      neu: () => field({ cells: sources }, null, graph(s, {})).d,
    },
    {
      label: 'through=units',
      old: () => world.field(sources, { through: 'units' }).dist,
      neu: () => field({ cells: sources }, null, graph(s, { through: 'units' })).d,
    },
    {
      label: 'through=empty',
      old: () => world.field(sources, { through: 'empty' }).dist,
      neu: () => field({ cells: sources }, null, graph(s, { through: 'empty' })).d,
    },
    {
      label: 'cost（森林 2）',
      old: () => world.field(sources, { costOf: (t: string) => (t === 'forest' ? 2 : 1) }).dist,
      neu: () => field({ cells: sources }, null, graph(s, { cost: (t: string) => (t === 'forest' ? 2 : 1) })).d,
    },
    {
      label: 'perTurn=2（折回合）',
      old: () => world.field(sources, { perTurn: 2 }).dist,
      neu: () => {
        const d = field({ cells: sources }, null, graph(s, {})).d;
        /* 同样的折法：走不满一回合也算一回合 */
        for (let i = 0; i < d.length; i++) if (Number.isFinite(d[i]!)) d[i] = Math.ceil(d[i]! / 2);
        return d;
      },
    },
  ];

  for (const cs of cases) {
    let a: Float64Array | null = null;
    let b: Float64Array | null = null;
    try {
      a = cs.old();
      b = cs.neu();
    } catch (e) {
      failures.push(`seed ${seed} ${size}x${size} · ${cs.label} · 抛错：${String(e).slice(0, 120)}`);
      fail++;
      continue;
    }
    if (!a || !b) {
      failures.push(`seed ${seed} ${size}x${size} · ${cs.label} · 空结果`);
      fail++;
      continue;
    }
    let bad = -1;
    for (let i = 0; i < n; i++) {
      const x = a[i]!;
      const y = b[i]!;
      /* Infinity 和 Infinity 要算相等（NaN 才不等） */
      if (x !== y && !(Number.isNaN(x) && Number.isNaN(y))) {
        bad = i;
        break;
      }
    }
    if (bad < 0) {
      pass++;
    } else {
      const w = boardOf(s, EARTH).w;
      const bx = bad % w;
      const by = (bad - bx) / w;
      failures.push(
        `seed ${seed} ${size}x${size} · ${cs.label} · 第 (${bx},${by}) 格不同：旧 ${a[bad]} / 新 ${b[bad]}`,
      );
      fail++;
    }
  }
}

console.log(`\n=== 对拍结果：${pass} 通过 / ${fail} 失败（共 ${CASES} 组 × 5 档）===`);
if (failures.length > 0) {
  console.log('\n失败明细：');
  for (const f of failures.slice(0, 20)) console.log('  ' + f);
  if (failures.length > 20) console.log(`  …另有 ${failures.length - 20} 条`);
  process.exit(1);
} else {
  console.log('两边逐格完全一致 —— 新实现可以作为旧实现的等价替代。');
}
