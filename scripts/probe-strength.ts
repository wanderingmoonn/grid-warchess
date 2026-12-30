/**
 * **谁强谁弱——不带时代标签的尺子**（阶段 6 B1，2026-11-29；只读）。
 *
 *   node --experimental-strip-types scripts/probe-strength.ts [--n 6] [--all]
 *
 * 用户 2026-11-29 11:19 定的口径：
 *
 * > 把"这个兵是哪个时代"盖住别看……就比能否判断出进斩杀线，能否判断出谁强。
 *
 * 所以这个探针**把所有能对打的兵放在一个池子里**（1~5 代全部陆军战斗兵，19 个），
 * 互相打一遍，然后只问三件事：
 *
 *   ① **谁强**：19×18/2 = 171 对，"公式说谁更强"对不对得上引擎里的净胜人数（正反各打一次）
 *   ② **斩杀线**：6 打 6 打一轮，"A 方一轮清掉对面几个"（`probe-salvo` 同一套结算）
 *      → 公式能不能判断"这一对里谁是**能一轮清人**的那一方"
 *   ③ **分组**：把 171 对按实测净胜的绝对值分档（0~2 / 3~5 / 6+），
 *      分档看一致率——**碾压档必须几乎全对**，含糊档允许错。
 *
 * 读数不看"同代/跨代"两个字，只看这三组数。
 */
import { DEFAULT_CONFIG, createMatch } from '../src/core/setup.ts';
import { isNaval } from '../src/core/naval.ts';
import { applyAction, utype } from '../src/core/rules.ts';
import { b1WorthOfType, unitWorthOfType } from '../src/core/v4/world.ts';
import { duel, flushDuelCache } from './lib/duel-cache.ts';
import type { GameState, PlayerId, Unit } from '../src/core/types.ts';

const argOf = (name: string, dflt: string): string => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? (process.argv[i + 1] as string) : dflt;
};
const N = Number(argOf('n', '6'));
const SHOW_ALL = process.argv.includes('--all');

const s: GameState = createMatch({ ...DEFAULT_CONFIG, size: 16, startEra: 1 }, 900);
const name = (t: string): string => s.unitTypes[t]?.name ?? t;

/** 全部陆军战斗兵，按 id 排——**这就是全部标签**，代码里再没有别的分组 */
const POOL = Object.values(s.unitTypes)
  .filter((d) => d.category === 'combat' && !isNaval(d))
  .map((d) => d.id)
  .sort();

/* ── ② 斩杀线：A 打一轮，B 掉几个 ────────────────────────── */
function salvo(typeA: string, typeB: string, n: number): number {
  let st: GameState = createMatch({ ...DEFAULT_CONFIG, size: 14, startEra: 1, mapStyle: 'open' }, 7);
  st = { ...st, units: st.units.filter((u) => st.unitTypes[u.type]?.category === 'building') };
  for (const [owner, type] of [['A', typeA], ['B', typeB]] as Array<[PlayerId, string]>) {
    for (let i = 0; i < n; i++) {
      st.units.push({
        id: `${owner}-${i}`,
        owner,
        type,
        x: owner === 'A' ? 4 : 6,
        y: 3 + i,
        hp: utype(st, type).maxHp!,
        moved: false,
        acted: false,
      } as never);
    }
  }
  st = { ...st, current: 'A' as PlayerId };
  const alive = (o: PlayerId): Unit[] =>
    st.units.filter((u) => u.owner === o && st.unitTypes[u.type]?.category === 'combat');
  const before = alive('B').length;
  for (let step = 0; step < n * 2; step++) {
    const me = alive('A').find((u) => !u.acted);
    if (!me) break;
    const foes = alive('B');
    if (foes.length === 0) break;
    const target = [...foes].sort((a, b) => b.hp - a.hp)[0]!;
    const r = applyAction(st, { type: 'ATTACK', unitId: me.id, targetId: target.id });
    if (r.ok) st = r.state;
    else {
      const idx = st.units.findIndex((x) => x.id === me.id);
      if (idx >= 0) st.units[idx] = { ...st.units[idx]!, acted: true, moved: true } as never;
    }
  }
  return before - alive('B').length;
}

/* ── ① 谁强：171 对全部打一遍 ──────────────────────────── */
interface Pair {
  a: string;
  b: string;
  /** 正反两次的净胜差之和（a 为正 = a 强） */
  net: number;
  /** a 打一轮能清几个 / b 打一轮能清几个 */
  salvoA: number;
  salvoB: number;
}
const pairs: Pair[] = [];
/* ⚠️ **先跑完全部对局和全部斩杀线，再算任何模型**（2026-11-29 11:50）。
   `duel()` 和 `salvo()` 都会拿到并**修改**同一批 `GameState` 对象，
   边算边跑会让"先算谁"影响结果——之前 `probe-b1` 就是这么骗出来的不可复现读数。 */
const rawDuels: Array<{ i: number; j: number; a: string; b: string; net: number; salvoA: number; salvoB: number }> = [];
for (let i = 0; i < POOL.length; i++) {
  for (let j = i + 1; j < POOL.length; j++) {
    const a = POOL[i]!;
    const b = POOL[j]!;
    const r1 = duel(a, b, N);
    const r2 = duel(b, a, N);
    rawDuels.push({
      i,
      j,
      a,
      b,
      net: r1.aLeft - r1.bLeft + (r2.bLeft - r2.aLeft),
      salvoA: salvo(a, b, N),
      salvoB: salvo(b, a, N),
    });
  }
}
for (const x of rawDuels) pairs.push({ a: x.a, b: x.b, net: x.net, salvoA: x.salvoA, salvoB: x.salvoB });

/* ── 打分 ────────────────────────────────────────────────── */
const models: Array<{ key: string; label: string; of: (s: GameState, t: string) => number }> = [
  { key: 'old', label: '线上（旧公式）', of: unitWorthOfType },
  { key: 'b1', label: 'B1（现在这版）', of: b1WorthOfType },
];

const rows: string[] = [];
for (const m of models) {
  const decided = pairs.filter((x) => x.net !== 0);
  const okAll = decided.filter((x) => Math.sign(m.of(s, x.a) - m.of(s, x.b)) === Math.sign(x.net)).length;
  const bands: Array<[string, number, number]> = [
    ['碾压（净胜 6+）', 6, 999],
    ['明显（净胜 3~5）', 3, 5],
    ['胶着（净胜 1~2）', 1, 2],
  ];
  const bandStr = bands
    .map(([label, lo, hi]) => {
      const g = decided.filter((x) => Math.abs(x.net) >= lo && Math.abs(x.net) <= hi);
      if (g.length === 0) return `${label} —`;
      const ok = g.filter((x) => Math.sign(m.of(s, x.a) - m.of(s, x.b)) === Math.sign(x.net)).length;
      return `${label} ${ok}/${g.length}=${((ok / g.length) * 100).toFixed(0)}%`;
    })
    .join(' | ');
  /* 斩杀线：A 能清 B、B 清不了 A 的那些对，公式必须说 A 更强 */
  const clears = pairs.filter((x) => x.salvoA > 0 && x.salvoB === 0);
  const okClear = clears.filter((x) => m.of(s, x.a) > m.of(s, x.b)).length;
  const bothClear = pairs.filter((x) => x.salvoA > 0 && x.salvoB > 0);
  const okBoth = bothClear.filter((x) => Math.sign(m.of(s, x.a) - m.of(s, x.b)) === Math.sign(x.net)).length;
  rows.push(
    `\n## ${m.label}\n` +
      `- 谁强（全部 ${decided.length} 对）：**${okAll}/${decided.length} = ${((okAll / decided.length) * 100).toFixed(0)}%**\n` +
      `- 分档：${bandStr}\n` +
      `- 斩杀线：一边能清、另一边清不了的有 **${clears.length}** 对，公式判断对 **${okClear}** 对` +
      `（${clears.length ? ((okClear / clears.length) * 100).toFixed(0) : '—'}%）\n` +
      `- 两边都能清的有 ${bothClear.length} 对，判断对 ${okBoth} 对`,
  );
}

console.log(`# 谁强谁弱（不带时代标签，${POOL.length} 个兵 · ${pairs.length} 对 · 每边 ${N} 个）`);
console.log(rows.join('\n'));

/* ── 明细（--all 才打）────────────────────────────────── */
if (SHOW_ALL) {
  console.log('\n## 明细：实测净胜 vs 斩杀线\n');
  console.log('| A | B | 净胜 | A 清 B | B 清 A | 旧身价 A:B | B1 身价 A:B |');
  console.log('|---|---|---|---|---|---|---|');
  for (const x of [...pairs].sort((p, q) => q.net - p.net)) {
    console.log(
      `| ${name(x.a)} | ${name(x.b)} | ${x.net} | ${x.salvoA} | ${x.salvoB} | ` +
        `${unitWorthOfType(s, x.a).toFixed(2)}:${unitWorthOfType(s, x.b).toFixed(2)} | ` +
        `${b1WorthOfType(s, x.a).toFixed(2)}:${b1WorthOfType(s, x.b).toFixed(2)} |`,
    );
  }
}
flushDuelCache();
