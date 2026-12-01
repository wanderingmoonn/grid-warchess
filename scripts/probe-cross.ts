/**
 * **跨代尺子**（阶段 6 B0-c，2026-11-29；只读，不参与任何判断）。
 *
 *   node --experimental-strip-types scripts/probe-cross.ts [--n 6] [--era 1,2] [--json out.md]
 *
 * 干什么：把"相邻两代"的所有兵种配成对，在**引擎里真打**（6 打 6、正反各一次），
 * 然后只看一件事——**"隔一代还打不过"这件事，在哪些配对上不成立**。
 *
 * ── 为什么要它 ────────────────────────────────────────────
 *
 * `probe-squad` 只测同代（每代内部 25 对），跨代一对都没有；而身价公式的毛病恰恰在跨代
 * （阶段 6 §2.8：突击队 46.5 比戟兵 42.7 还低）。没有一把跨代的尺子，B1 改公式时只能靠感觉。
 *
 * ── 三把口径（都写死，不许事后解释）────────────────────────
 *
 * ① **同代一致率**：沿用 `probe-squad --mode sum` 的口径（"身价直接相加"猜同代两两胜负），
 *    它是"不建模"的基线。跨代尺子挂在同一把尺子上，两个数才可比。
 * ② **跨代方向**：`win` / `lose` / `draw`，按**正反两次的净活人数**判（打平记 `draw`）。
 * ③ **违反单调**：**高代一方输给低代一方**，而且这一对的输法**不能用"被射程压制"解释**。
 *    射程压制按 §2.10.4 的死规矩算：
 *
 *      gap  = |射程差|                          （格子）
 *      cost = ceil(gap ÷ 吃亏那一方的移动力)     （它要花几回合才进得去）
 *      cost ≥ 1  → 算压制（换句话说：被白打整整一回合）
 *
 *    `gap = 0` 时 `cost = 0`，永远不算压制——那时候**没有任何射程理由**解释以弱胜强，
 *    赢了就是违反单调。这是这个脚本最想抓的东西。
 *
 * ── 一条必须知道的局限 ────────────────────────────────────
 *
 * `fight()` 的打法里**射程 ≥ 2 的兵会主动保持距离**（见 `duel.ts` 的注释），
 * 所以"压制"是这条打法下的结果，不是数学公理。打法版本变了（`duel-cache` 的 POLICY +1），
 * 这份表要重跑。
 */
import { DEFAULT_CONFIG, createMatch } from '../src/core/setup.ts';
import { utype } from '../src/core/rules.ts';
import { unitWorthOfType } from '../src/core/v4/world.ts';
import { combatOfEra } from './lib/duel.ts';
import { duel, flushDuelCache } from './lib/duel-cache.ts';
import type { GameState } from '../src/core/types.ts';

const argOf = (name: string, dflt: string): string => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? (process.argv[i + 1] as string) : dflt;
};
const N = Number(argOf('n', '6'));
/** 要跑哪几对相邻代，默认全部（1-2 / 2-3 / 3-4 / 4-5） */
const PAIRS = argOf('era', '')
  .split(',')
  .map((x) => Number(x))
  .filter((x) => Number.isFinite(x) && x >= 1 && x <= 4);
const OUT = argOf('json', '');

const s: GameState = createMatch({ ...DEFAULT_CONFIG, size: 16, startEra: 1 }, 900);
const name = (t: string): string => s.unitTypes[t]?.name ?? t;
const rangeOf = (t: string): number => utype(s, t).range ?? 1;
const moveOf = (t: string): number => utype(s, t).move ?? 2;

/** 射程压制：返回 `{gap, cost, suppressed}`，`suppressed` = 吃亏方要不要花整整一回合才进得去 */
function suppression(attacker: string, victim: string): { gap: number; cost: number; suppressed: boolean } {
  const gap = Math.abs(rangeOf(attacker) - rangeOf(victim));
  const mv = Math.max(1, moveOf(victim));
  const cost = Math.ceil(gap / mv);
  return { gap, cost, suppressed: cost >= 1 };
}

interface Row {
  era: number;
  lo: string;
  hi: string;
  /** 低代这次活下的（正反两次相加） */
  loLeft: number;
  hiLeft: number;
  /** 谁赢：'lo' / 'hi' / 'draw' */
  win: 'lo' | 'hi' | 'draw';
  /** 这一对能不能用射程压制解释（压制方 = 赢的那一方） */
  why: string;
  suppressed: boolean;
  violation: boolean;
}

const pairs: Array<[number, number]> = (PAIRS.length === 5 ? PAIRS : [1, 2, 3, 4]).map((e) => [e, e + 1]);
const rows: Row[] = [];
const lines: string[] = [];

for (const [e0, e1] of pairs) {
  const lo = combatOfEra(s, e0);
  const hi = combatOfEra(s, e1);
  if (lo.length === 0 || hi.length === 0) continue;
  const head = `\n### ${e0} 代 → ${e1} 代（每边 ${N} 个，正反各一次；共 ${lo.length * hi.length} 对）\n`;
  const body: string[] = [];
  let hiWins = 0;
  let loWins = 0;
  let draws = 0;
  let viol = 0;
  for (const a of lo) {
    for (const b of hi) {
      const r1 = duel(a, b, N);
      const r2 = duel(b, a, N);
      const loLeft = r1.aLeft + r2.bLeft;
      const hiLeft = r1.bLeft + r2.aLeft;
      const win: Row['win'] = loLeft === hiLeft ? 'draw' : loLeft > hiLeft ? 'lo' : 'hi';
      if (win === 'hi') hiWins += 1;
      else if (win === 'lo') loWins += 1;
      else draws += 1;

      /* 谁赢就按"它有没有射程优势"解释（压制是按赢家的数据算的） */
      let why = '';
      let suppressed = false;
      if (win === 'lo') {
        const sup = suppression(a, b);
        suppressed = sup.suppressed;
        why = suppressed ? `低代赢、射程压制（远近差 ${sup.gap} 格 ÷ 移动 ${moveOf(b)} = ${sup.cost} 回合）` : '**低代赢、无射程理由**';
      } else if (win === 'hi') {
        const sup = suppression(b, a);
        suppressed = sup.suppressed;
        why = suppressed ? `高代赢（射程压：${sup.gap} 格 ÷ ${moveOf(a)} = ${sup.cost} 回合）` : '高代赢（无射程差）';
      } else {
        const sup = suppression(a, b);
        why = `打平（射程差 ${sup.gap} 格）`;
      }
      const violation = win === 'lo' && !suppressed;
      if (violation) viol += 1;
      rows.push({ era: e0, lo: a, hi: b, loLeft, hiLeft, win, why, suppressed, violation });
      const mark = violation ? '❗' : win === 'lo' ? '⚠️' : '  ';
      body.push(
        `${mark} ${name(a).padEnd(5)} vs ${name(b).padEnd(5)} → ${String(loLeft).padStart(2)} : ${String(hiLeft).padStart(2)}  ${why}`,
      );
    }
  }
  lines.push(head.trimEnd());
  lines.push(
    `- 高代赢 **${hiWins}** / 低代赢 **${loWins}** / 平 **${draws}**；其中**违反单调 ${viol}** 条`,
  );
  const bad = body.filter((x) => x.startsWith('❗') || x.startsWith('⚠️'));
  lines.push(...(bad.length ? bad : ['  （没有低代赢的配对）']));
  /* 全表（含高代赢）压到附录，免得正文太长 */
  lines.push('<details><summary>全部配对</summary>\n');
  lines.push('```');
  lines.push(...body);
  lines.push('```');
  lines.push('</details>');
}

/* ── ① 同代一致率（基线：身价直接相加）─────────────��─────── */
const sameEra = [1, 2, 3, 4, 5].map((e) => ({ era: e, ids: combatOfEra(s, e) })).filter((x) => x.ids.length >= 2);
let ok = 0;
let tot = 0;
const eraAcc: string[] = [];
for (const { era, ids } of sameEra) {
  let okE = 0;
  let totE = 0;
  const wrong: string[] = [];
  for (let i = 0; i < ids.length; i++) {
    for (let j = i + 1; j < ids.length; j++) {
      const a = ids[i]!;
      const b = ids[j]!;
      const r1 = duel(a, b, N);
      const r2 = duel(b, a, N);
      const m = r1.aLeft - r1.bLeft + (r2.bLeft - r2.aLeft);
      if (m === 0) continue;
      totE += 1;
      const guess = unitWorthOfType(s, a) > unitWorthOfType(s, b) ? 'lo' : 'hi';
      const real = m > 0 ? 'lo' : 'hi';
      if (guess === real) okE += 1;
      else wrong.push(`${name(a)} vs ${name(b)}（实测 ${name(real === 'lo' ? a : b)} 赢，身价说 ${name(guess === 'lo' ? a : b)}）`);
    }
  }
  ok += okE;
  tot += totE;
  eraAcc.push(`${era} 代 ${okE}/${totE}` + (wrong.length ? `（错：${wrong.join('；')}）` : ''));
}

/* ── 汇总 ────────────────────────────────────────────────── */
const out: string[] = [];
/* 日期用一个**东八区**的固定格式：`toISOString()` 是 UTC，凌晨跑出来会显示成前一天（11-29 跑出 11-28） */
const stamp = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date());
out.push(`# 跨代尺子（${stamp}，每边 ${N} 个，镜像打法）`);
out.push('');
out.push('> 探针：`scripts/probe-cross.ts`（只读）。判据全文见 `docs/PLAN-V4-PHASE6-2026-11-29.md` §2.10.4。');
out.push('> `❗` = 高代输、且没有射程理由 → **违反单调**；`⚠️` = 低代赢、但被射程压制解释得掉。');
out.push('');
out.push('## ① 同代一致率（基线：身价直接相加）');
out.push('');
out.push(`合计 **${ok}/${tot}** = ${((ok / Math.max(1, tot)) * 100).toFixed(0)}%`);
out.push('');
for (const line of eraAcc) out.push(`- ${line}`);
out.push('');
out.push('## ② 跨代（相邻代全配对）');
out.push(...lines);
out.push('');
out.push('## ③ 违反清单（B1 的靶子）');
out.push('');
const viol = rows.filter((r) => r.violation);
out.push(
  viol.length === 0
    ? '没有。所有"高代被低代打下"的配对都能用射程压制解释。'
    : viol.map((r) => `- ${r.era} 代 **${name(r.lo)}** vs ${r.era + 1} 代 **${name(r.hi)}** → 活下 ${r.loLeft} : ${r.hiLeft}（无射程差）`).join('\n'),
);
out.push('');
out.push(`（跨代总对数 ${rows.length}，其中低代赢 ${rows.filter((r) => r.win === 'lo').length}、违反 ${viol.length}）`);

const text = out.join('\n');
console.log(text);
if (OUT) {
  const { writeFileSync } = await import('node:fs');
  writeFileSync(OUT, text + '\n');
  console.error(`\n[probe-cross] 已写 ${OUT}`);
}
flushDuelCache();
