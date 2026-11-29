/**
 * **B1 两把尺子对照**（阶段 6，2026-11-29；只读，不参与任何判断）。
 *
 *   node --experimental-strip-types scripts/probe-b1.ts [--n 6]
 *
 * 比两个人：
 *   · `unitWorthOfType`  —— 线上那套（旧公式，40 题的红绿它说了算）
 *   · `b1WorthOfType`    —— B1 候选（半平面集火模型，对着"这一代 + 下一代"的全部兵取平均）
 *
 * 四把口径（都很硬，不许互相替代）：
 *   ① **同代方向一致率**：同代两两之间，"谁身价高"对不对得上引擎里的净胜人数
 *   ② **跨代方向一致率**：相邻两代任意配对，"高代身价更高"的比例
 *   ③ **跨代违反**：引擎里**低代赢、且低代没有射程压制**（§2.10.4 的死规矩），
 *      但公式说高代更值钱——**这条清单越短越好**
 *   ④ **"我打不打得过"**：每代一个代表兵 × 每个敌人，"身价高的一方是否真的赢"
 *      （前三条只看两两对比，这条看的是"拿身价当判断"时的命中率）
 *
 * 对局全部走 `data/duel-cache.json`（键里带兵种数据指纹，数值一改自动重跑）。
 */
import { DEFAULT_CONFIG, createMatch } from '../src/core/setup.ts';
import { utype } from '../src/core/rules.ts';
import { b1WorthOfType, unitWorthOfType } from '../src/core/v4/world.ts';
import { combatOfEra } from './lib/duel.ts';
import { duel, flushDuelCache } from './lib/duel-cache.ts';
import type { GameState } from '../src/core/types.ts';

const argOf = (name: string, dflt: string): string => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? (process.argv[i + 1] as string) : dflt;
};
const N = Number(argOf('n', '6'));

const s: GameState = createMatch({ ...DEFAULT_CONFIG, size: 16, startEra: 1 }, 900);
const name = (t: string): string => s.unitTypes[t]?.name ?? t;
const rangeOf = (t: string): number => utype(s, t).range ?? 1;
const moveOf = (t: string): number => utype(s, t).move ?? 2;

/** 射程压制（§2.10.4）：吃亏方要不要花**整整一回合**才进得去 */
const suppressed = (attacker: string, victim: string): boolean =>
  Math.ceil(Math.abs(rangeOf(attacker) - rangeOf(victim)) / Math.max(1, moveOf(victim))) >= 1;

interface W {
  key: string;
  label: string;
  of: (s: GameState, t: string) => number;
}
const WINGS: W[] = [
  { key: 'online', label: '线上（旧公式）', of: unitWorthOfType },
  { key: 'b1', label: 'B1 候选（半平面集火）', of: b1WorthOfType },
];

/* ── 对局：同代（每代内部全部配对）+ 跨代（相邻代全部配对）── */
interface Same {
  era: number;
  a: string;
  b: string;
  /** 正反两次的净胜人数（a 正、b 反） */
  m: number;
}
interface Cross {
  lo: string;
  hi: string;
  /** 正反两次**合计**活下（和 `probe-cross` 同一个口径） */
  loLeft: number;
  hiLeft: number;
  /** 正反两次的**净胜差之和**（和 `probe-squad` 同一个口径） */
  net: number;
}
const same: Same[] = [];
const cross: Cross[] = [];
for (const era of [1, 2, 3, 4, 5]) {
  const ids = combatOfEra(s, era);
  for (let i = 0; i < ids.length; i++)
    for (let j = i + 1; j < ids.length; j++) {
      const a = ids[i]!;
      const b = ids[j]!;
      const r1 = duel(a, b, N);
      const r2 = duel(b, a, N);
      same.push({ era, a, b, m: r1.aLeft - r1.bLeft + (r2.bLeft - r2.aLeft) });
    }
}
for (const era of [1, 2, 3, 4]) {
  for (const a of combatOfEra(s, era))
    for (const b of combatOfEra(s, era + 1)) {
      const r1 = duel(a, b, N);
      const r2 = duel(b, a, N);
      cross.push({
        lo: a,
        hi: b,
        loLeft: r1.aLeft + r2.bLeft,
        hiLeft: r1.bLeft + r2.aLeft,
        net: r1.aLeft - r1.bLeft + (r2.bLeft - r2.aLeft),
      });
    }
}

/* ── 四把口径 ────────────────────────────────────────────── */
const report: string[] = [];
for (const w of WINGS) {
  /* ① 同代方向 */
  let ok1 = 0;
  let tot1 = 0;
  const wrong1: string[] = [];
  for (const x of same) {
    if (x.m === 0) continue;
    tot1 += 1;
    const hi = w.of(s, x.a) > w.of(s, x.b) ? x.a : w.of(s, x.b) > w.of(s, x.a) ? x.b : null;
    const real = x.m > 0 ? x.a : x.b;
    if (hi === real) ok1 += 1;
    else wrong1.push(`${name(x.a)} vs ${name(x.b)}（实测 ${name(real)} 赢）`);
  }
  /* ② 跨代方向 */
  let ok2 = 0;
  const wrong2: string[] = [];
  for (const x of cross) {
    if (w.of(s, x.hi) > w.of(s, x.lo)) ok2 += 1;
    else wrong2.push(`${name(x.lo)}→${name(x.hi)}`);
  }
  /* ③ 跨代违反：实测低代赢（按 net，和 probe-cross 同一口径）、无射程理由，但公式说高代更值钱 */
  const viol: string[] = [];
  for (const x of cross) {
    if (x.net >= 0) continue;
    if (suppressed(x.lo, x.hi)) continue;
    if (w.of(s, x.hi) > w.of(s, x.lo)) viol.push(`${name(x.lo)} 真的赢 ${name(x.hi)}，但算法说 ${name(x.hi)} 更值钱`);
  }
  /* ③b 跨代"谁赢"命中：把身价当判断用（哪边更值钱 = 哪边该赢），对上了算一分 */
  let okW = 0;
  for (const x of cross) {
    if (x.net === 0) continue;
    if (Math.sign(w.of(s, x.hi) - w.of(s, x.lo)) === Math.sign(x.hiLeft - x.loLeft)) okW += 1;
  }
  report.push(`\n=== ${w.label} ===`);
  report.push(`① 同代方向 ${ok1}/${tot1} = ${((ok1 / Math.max(1, tot1)) * 100).toFixed(0)}%${wrong1.length ? `（错：${wrong1.join('；')}）` : ''}`);
  report.push(`② 跨代方向 ${ok2}/${cross.length} = ${((ok2 / cross.length) * 100).toFixed(0)}%${wrong2.length ? `（低代被算成更值钱：${wrong2.join('、')}）` : ''}`);
  report.push(`③ 跨代违反 ${viol.length} 条${viol.length ? `：\n   - ${viol.join('\n   - ')}` : '（无）'}`);
  report.push(`③b 跨代"谁赢"命中 ${okW}/${cross.length} = ${((okW / cross.length) * 100).toFixed(0)}%`);
}

/* ── ④ 身价表（两套并排）───────────────────────────────── */
report.push('\n=== 身价表（并排）===');
report.push('代 | 兵种 | 金 | 旧身价 | 旧每金 | B1 身价 | B1 每金');
report.push('---|---|---|---|---|---|---');
for (const era of [1, 2, 3, 4, 5]) {
  const ids = [...combatOfEra(s, era)].sort((a, b) => b1WorthOfType(s, b) - b1WorthOfType(s, a));
  for (const t of ids) {
    const gold = utype(s, t).cost ?? 1;
    const o = unitWorthOfType(s, t);
    const n = b1WorthOfType(s, t);
    report.push(
      `${era} | ${name(t)} | ${gold} | ${o.toFixed(1)} | ${(o / gold).toFixed(3)} | ${n.toFixed(2)} | ${(n / gold).toFixed(4)}`,
    );
  }
}

/* ── ⑤ 每代最强身价的跨代曲线（"升代有没有收益"）────────── */
report.push('\n=== 每代最强身价（`eraLadder` 会读它）===');
for (const w of WINGS) {
  const tops: string[] = [];
  let prev: number | null = null;
  for (const era of [1, 2, 3, 4, 5]) {
    const ids = combatOfEra(s, era);
    const top = ids.map((t) => ({ t, v: w.of(s, t) })).sort((a, b) => b.v - a.v)[0];
    if (!top) continue;
    const mark = prev === null ? '' : top.v >= prev ? '✅' : '❌ 低于上一代';
    tops.push(`${era} 代 ${name(top.t)} ${top.v.toFixed(1)}${mark ? ` ${mark}` : ''}`);
    prev = top.v;
  }
  report.push(`${w.label}：${tops.join('  →  ')}`);
}

console.log(report.join('\n'));
flushDuelCache();
