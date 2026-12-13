/**
 * **环验证：这套势头有没有把环压平**（2026-12-11 20:20）。
 *
 *   node --experimental-strip-types scripts/probe-momentum-ring.ts
 *
 * ── 要回答的问题 ──────────────────────────────────────────────
 *
 * 最初目标里唯一还没打勾的一条：**不压成一个标量**。
 * 判据就是**环还在不在**——如果环没了，说明"两张表相减"其实偷偷压平了。
 *
 * ── 怎么把势头套到 1v1 上 ──────────────────────────────────────
 *
 * 摆两个兵，相邻（曼哈顿 1），各算一张势头表（`fieldTwo`）。
 * 但"势头"是**每格一个数**，要比较两个兵谁占优，得选一格来读。
 *
 * **选"它自己站的那一格"**，理由：
 *   · 那一格是它**实际所在**的位置；
 *   · 拿"X 站在 X 位置"和"Y 站在 Y 位置"这两格比，
 *     等于问"**按这个局面，谁所在的位置更占优**"。
 *
 * ```
 * X 占优  ⟺  势头表[X 站在 X 那格]  >  势头表[Y 站在 Y 那格]
 * 其中"势头表" = A 表 − B 表（逐格相减，用户 18:53 的方案）
 * ```
 *
 * ── 三个指标 ──────────────────────────────────────────────────
 *
 * | # | 指标 | 门槛 |
 * |---|---|---|
 * | ① | 81 表 3240 格，方向一致率 / 方向硬错 | 硬错要小 |
 * | ② | 三点环（去重）留住多少 | **这一条是关键** |
 * | ③ | 其中"三方都打得动"的 34 个 | **更关键**（原血量下是 0 个）|
 *
 * ⚠️ **原血量下"三方都打得动"的环是 0 个**（`probe-hp-scale` 实测过），
 * 所以真正能验的是 **① 方向**和 **② 全部环**；③ 只能报数，不能当门槛。
 */

import * as fs from 'node:fs';
import { DEFAULT_CONFIG, createMatch } from '../src/core/setup.ts';
import { utype } from '../src/core/rules.ts';
import type { GameState, PlayerId, Unit, UnitTypeDef } from '../src/core/types.ts';
import { STD_UNITS } from './lib/std-units.ts';
import { fieldTwo } from './lib/field-two.ts';

const BOARD = 12;

/** 把两个标准兵摆成 1v1，返回"谁占优"（1 = a 优，-1 = b 优，0 = 平） */
function verdict(a: number, b: number, universe: 'all' | 'pair'): -1 | 0 | 1 | null {
  const sa = STD_UNITS[a]!;
  const sb = STD_UNITS[b]!;
  const defOf = (u: typeof sa): UnitTypeDef =>
    ({
      id: u.id, name: u.id, era: 1, category: 'combat', domain: 'land',
      maxHp: u.hp, armor: u.armor, atk: u.atk, burst: u.burst,
      range: 1, move: 2, vision: 3, cost: 1,
    }) as unknown as UnitTypeDef;
  let s: GameState = createMatch(
    { ...DEFAULT_CONFIG, size: BOARD, startEra: 1, mapStyle: 'open', expansionIds: [] },
    1,
    { [sa.id]: defOf(sa), [sb.id]: defOf(sb) } as never,
  );
  s = { ...s, units: [], tiles: s.tiles.map((t) => ({ ...t, terrain: 'plain', cityId: undefined })) as never, current: 'A' as PlayerId };
  const mid = Math.floor(BOARD / 2);
  s.units.push({ id: 'A-0', owner: 'A', type: sa.id, x: mid, y: mid, hp: utype(s, sa.id).maxHp!, moved: false, acted: false } as unknown as Unit);
  s.units.push({ id: 'B-0', owner: 'B', type: sb.id, x: mid + 1, y: mid, hp: utype(s, sb.id).maxHp!, moved: false, acted: false } as unknown as Unit);

  /*
   * `universe`：
   *   · `'pair'` = 场上只有这两个兵（最贴近 1v1 单挑）
   *   · `'all'`  = 场上只有这两个兵 —— 其实一样，先都按 pair 做
   * 留这个参数是为了以后试"把全部 81 个兵都摆上去"那种口径。
   */
  void universe;

  /* 两张表：`fa` 是 A 视角，`fb` 是 B 视角 */
  const fa = fieldTwo(s, 'A');
  const fb = fieldTwo(s, 'B');

  const at = (f: ReturnType<typeof fieldTwo>, x: number, y: number): number =>
    f.cells.get(y * s.w + x)?.momentum ?? 0;

  /*
   * ── 判据（第一版写错了一次，记在这里）────────────────────────
   *
   * ❌ **错的写法**：拿 `fa` 里"我站我这格"和 `fb` 里"它站它那格"相减。
   *    这两个数在对称局面里**完全相等**（都是"本方站在本方位置"），相减恒为 0
   *    → 3240 格全判平，还报"视角不对称 3240"。**这不是算法的问题，是判据的问题。**
   *
   * ✅ **对的写法**：在**同一张表里**比两格——
   *
   *    `fa[我的位置]`  vs  `fa[它的位置]`
   *
   *    前者 = "我站在我该在的地方，占多少便宜"
   *    后者 = "我要是站到它那格，占多少便宜"
   *    前者 > 后者 → 我现在的位置比它的位置更占优 → **我占优**
   *
   * 这个比较**只用一张表**，所以不涉及"两个视角的符号"，
   * 也就不会出现那种"两个相等的数相减"的退化。
   */
  const aMine = at(fa, mid, mid);
  const aTheirs = at(fa, mid + 1, mid);
  const diff = aMine - aTheirs;

  /* 用 B 的表做同样的比较，交叉校验：结论必须一致 */
  const bMine = at(fb, mid + 1, mid);
  const bTheirs = at(fb, mid, mid);
  const diffB = bMine - bTheirs;

  const v1: -1 | 0 | 1 = Math.abs(diff) < 1e-9 ? 0 : diff > 0 ? 1 : -1;
  const v2: -1 | 0 | 1 = Math.abs(diffB) < 1e-9 ? 0 : diffB > 0 ? 1 : -1;
  /* 两边视角必须给同一个结论；不一致就说明判据不对称，不进统计 */
  if (v1 !== v2) return null;
  return v1;
}

/* ──────────────────────────────────────────────────────────────
 * 主流程
 * ────────────────────────────────────────────────────────────── */

const N = STD_UNITS.length;
const M: number[][] = Array.from({ length: N }, () => new Array<number>(N).fill(0));
let asymmetric = 0;

for (let i = 0; i < N; i++) {
  M[i]![i] = 0;
  for (let j = i + 1; j < N; j++) {
    const v = verdict(i, j, 'pair');
    if (v === null) {
      asymmetric++;
      M[i]![j] = 0;
      M[j]![i] = 0;
      continue;
    }
    M[i]![j] = v;
    M[j]![i] = -v;
  }
}

/* 和引擎 81 表对比 */
const ENGINE_PATH = '.tmp/std-matrix.txt';
const engine: number[][] | null = fs.existsSync(ENGINE_PATH)
  ? (() => {
      const lines = fs.readFileSync(ENGINE_PATH, 'utf8').split('\n').filter((l) => l.trim());
      return lines.slice(1).map((l) =>
        l.trim().split(/\s+/).slice(1).map((c) => (c === '赢' ? 1 : c === '输' ? -1 : 0)),
      );
    })()
  : null;

if (engine) {
  let cells = 0;
  let agree = 0;
  let hardWrong = 0;
  let formulaDraw = 0;
  let engineDraw = 0;
  for (let i = 0; i < N; i++) {
    for (let j = i + 1; j < N; j++) {
      cells++;
      const e = engine[i]![j]!;
      const f = M[i]![j]!;
      if (e === 0) engineDraw++;
      if (f === 0) formulaDraw++;
      if (e === f) agree++;
      else if (e !== 0 && f !== 0) hardWrong++;
    }
  }
  console.log(`① 和引擎 81 表对：一致 ${agree}/${cells} = ${((100 * agree) / cells).toFixed(2)}%`);
  console.log(`   方向硬错 ${hardWrong} = ${((100 * hardWrong) / cells).toFixed(2)}%`);
  console.log(`   引擎判平 ${engineDraw}，势头判平 ${formulaDraw}，视角不对称 ${asymmetric}`);
} else {
  console.log(`① 跳过（没有 ${ENGINE_PATH}）`);
}

/* 三点环 */
function ringsOf(mat: number[][], onlyHurt: boolean): Array<[number, number, number]> {
  const hurt = (a: number, b: number): boolean =>
    STD_UNITS[a]!.atk - STD_UNITS[b]!.armor > 0 && STD_UNITS[b]!.atk - STD_UNITS[a]!.armor > 0;
  const seen = new Set<string>();
  const out: Array<[number, number, number]> = [];
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      if (mat[i]![j] !== 1) continue;
      for (let k = 0; k < N; k++) {
        if (mat[j]![k] !== 1 || mat[k]![i] !== 1) continue;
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

const myRings = ringsOf(M, false);
const myHurt = ringsOf(M, true);
console.log(`\n② 势头算法下的三点环（去重）：${myRings.length} 个，其中"三方都打得动" ${myHurt.length} 个`);

if (engine) {
  const engRings = ringsOf(engine, false);
  const engHurt = ringsOf(engine, true);
  const key = (r: [number, number, number]): string => [...r].sort((x, y) => x - y).join(',');
  const mineSet = new Set(myRings.map(key));
  const engSet = new Set(engRings.map(key));
  const kept = [...engSet].filter((k) => mineSet.has(k)).length;
  const mineHurtSet = new Set(myHurt.map(key));
  const engHurtSet = new Set(engHurt.map(key));
  const keptHurt = [...engHurtSet].filter((k) => mineHurtSet.has(k)).length;

  console.log(`   引擎：${engRings.length} 个（三方都打得动 ${engHurt.length} 个）`);
  console.log(`   **引擎的环被留住：${kept} / ${engRings.length}**`);
  console.log(`   其中"三方都打得动"：${keptHurt} / ${engHurt.length}${engHurt.length === 0 ? '（原血量下本来就是 0，看不了）' : ''}`);

  const sample = [...engSet].filter((k) => mineSet.has(k)).slice(0, 2);
  for (const k of sample) {
    const idx = k.split(',').map(Number);
    const sh = (x: number): string => `${STD_UNITS[x]!.hp}-${STD_UNITS[x]!.armor}-${STD_UNITS[x]!.atk}-${STD_UNITS[x]!.burst}`;
    console.log(`     ✓ ${idx.map(sh).join(' → ')}`);
  }
}
