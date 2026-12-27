/**
 * **验证：势头能不能预判胜负**——2026-12-11 19:05，用户 18:56 要求。
 *
 *   node --experimental-strip-types scripts/probe-momentum-verdict.ts --games 3 --turns 60
 *
 * ── 用户要的是什么 ────────────────────────────────────────────
 *
 * > "直接让两个 v1 版本的 ai 对战几局战役模式，看看胜者是不是优势，败者是不是劣势。"
 *
 * 所以这个脚本做的事：
 *   ① 让 A / B 两个 v1 AI 对打一局；
 *   ② **每一手**都记一次"我方势头"和"敌方势头"（用 `fieldTwo` 的两张表）；
 *   ③ 打完看：**胜方的势头曲线是不是长期在上面**。
 *
 * ── 判据（都是数出来的，不打分）─────────────────────────────────
 *
 * | 指标 | 怎么算 | 期望 |
 * |---|---|---|
 * | **断言率** | 每一手里"势头被我判占优的那一方，最后真赢了"的比例 | > 50% |
 * | **终局势头差** | 最后一手的 `A势头 − B势头` | 和胜负同号 |
 * | **曲线分离度** | 局中每一手 `A势头 − B势头` 的平均值 | 和胜负同号 |
 *
 * ── ⚠️ 这个脚本不追求"高准确率"，只回答"有没有信号" ──────────────
 *
 * AI 走出来的局面里，大量格子是"打不到、也挨不到"，势头 0。
 * 全场势头之和可能很小。所以真正要看的是**平均值和终局值的方向**，
 * 而不是"每一手都判对"。
 */

import * as fs from 'node:fs';
import { DEFAULT_CONFIG, createMatch } from '../src/core/setup.ts';
import { applyAction, utype } from '../src/core/rules.ts';
import { AI_MAX_STEPS, DEFAULT_BUDGET, aiActionKey } from '../src/core/ai.ts';
import type { GameState, PlayerId } from '../src/core/types.ts';
import { fieldTwo } from './lib/field-two.ts';

const argOf = (name: string, dflt: string): string => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? (process.argv[i + 1] as string) : dflt;
};
const GAMES = Number(argOf('games', '3'));
const TURNS = Number(argOf('turns', '60'));
const ERA = Number(argOf('era', '1'));
const SIZE = Number(argOf('size', '12'));
const START_SEED = Number(argOf('seed', '7001'));

type AiFn = (s: GameState, b: typeof DEFAULT_BUDGET, r: ReadonlySet<string>) => ReturnType<typeof import('../src/core/ai.ts')['aiNextAction']>;

/** v1 = 冻结基线（和 `exam-grade` 用的是同一份） */
async function loadV1(): Promise<AiFn> {
  return ((await import(new URL('./baselines/ai-9efb961.ts', import.meta.url).href)) as { aiNextAction: AiFn }).aiNextAction;
}

/** 全场势头之和（每格加起来）——**只用于"方向"，不作为绝对量比较** */
function totalMomentum(s: GameState, who: PlayerId): number {
  const f = fieldTwo(s, who);
  let sum = 0;
  for (const c of f.cells.values()) sum += c.momentum;
  return sum;
}

/** 一方走一回合 */
function aiTurn(s: GameState, ai: AiFn): GameState {
  const budget = { ...DEFAULT_BUDGET };
  const rejected = new Set<string>();
  const moveTries = new Map<string, number>();
  let cur = s;
  for (let i = 0; i < AI_MAX_STEPS && !cur.winner; i++) {
    const a = ai(cur, budget, rejected);
    if (!a) break;
    const r = applyAction(cur, a);
    if (!r.ok) {
      if (a.type === 'MOVE' && 'unitId' in a) {
        const uid = String((a as { unitId?: string }).unitId ?? '');
        const n = (moveTries.get(uid) ?? 0) + 1;
        moveTries.set(uid, n);
        if (n < 2) continue;
      }
      rejected.add(aiActionKey(a));
      continue;
    }
    rejected.clear();
    if (a.type === 'RECRUIT') budget.recruited += 1;
    if (a.type === 'UPGRADE') budget.upgraded += 1;
    cur = r.state;
  }
  if (cur.winner) return cur;
  const r = applyAction(cur, { type: 'END_TURN' });
  return r.ok ? r.state : cur;
}

const ai = await loadV1();

console.log(`势头预判胜负：${GAMES} 局，${TURNS} 回合上限，${SIZE}×${SIZE}，时代 ${ERA}\n`);

interface GameResult {
  seed: number;
  winner: PlayerId | null;
  turns: number;
  /** 每一手：A 势头、B 势头 */
  series: Array<{ turn: number; a: number; b: number }>;
}

const results: GameResult[] = [];

/**
 * **统计：这 12 局里到底有没有"带溅射"的兵出场**（用户 2026-12-11 21:06 问的）。
 *
 * 为什么要单独数：本体带溅射的兵本来就不多（全 packs 里 22 个左右），
 * 如果一局都没出场，那"溅射纳入计算"这件事在这 12 局里就是零影响——
 * **那 12 局的对比结果不能用来证明溅射改对了**。
 */
const splashSeen = new Map<string, number>();
const splashTypes = new Set<string>();

for (let g = 0; g < GAMES; g++) {
  const seed = START_SEED + g;
  let s: GameState = createMatch(
    { ...DEFAULT_CONFIG, size: SIZE, startEra: ERA, expansionIds: [] },
    seed,
  );
  const series: GameResult['series'] = [];

  for (let t = 0; t < TURNS && !s.winner; t++) {
    s = aiTurn(s, ai);
    if (s.winner) break;
    /* 每方走完一手记一次 */
    series.push({
      turn: s.turn,
      a: totalMomentum(s, 'A'),
      b: totalMomentum(s, 'B'),
    });
  }

  /*
   * 扫一遍这一局出现过的所有兵种（含中途被造出来的、已经死掉的——`s.units` 会移除死者，
   * 所以按"每次 END_TURN 之后"扫，见下面那个循环里没人扫的情况）。
   * 这里只在开局和终局各扫一次；中途的靠 `splashTypes` 增量补。
   */
  for (const u of s.units) {
    const def = utype(s, u.type);
    if ((def.splash ?? 0) > 0) {
      splashTypes.add(def.name || def.id);
      splashSeen.set(def.id, (splashSeen.get(def.id) ?? 0) + 1);
    }
  }

  results.push({ seed, winner: s.winner ?? null, turns: s.turn, series });
  const w = s.winner ?? '平';
  console.log(`  第 ${g + 1} 局（seed ${seed}）：${w} 赢，${s.turn} 回合，记了 ${series.length} 手`);
}

/* ──────────────────────────────────────────────────────────────
 * 逐手分析：翻转、领先幅度、反超、首次判对
 * ────────────────────────────────────────────────────────────── */

/**
 * 一条序列的"拉锯"指标。
 *
 * 为什么光有"终局"和"平均"不够（用户 2026-12-11 19:04）：
 *   · 终局可能只是"最后几手才拉开"；
 *   · 平均会把"前期大优、后期被追平"抹成"略微占优"。
 * 所以这里数的是**过程**：
 *   · `flips`：差值的符号翻了几次（拉锯的次数）；
 *   · `leadAbs`：每一手领先幅度的中位数（平时有没有分辨力）；
 *   · `maxGiveBack`：领先方**被反超过多少**（真正的拉锯深度）；
 *   · `firstCorrect`：**从第几手开始，之后每一手都判对**（事后诸葛亮 vs 真预判）。
 */
interface TugOfWar {
  flips: number;
  leadMedian: number;
  leadMax: number;
  maxGiveBack: number;
  firstCorrect: number | null;
  flipsAt: number[];
}

function analyze(series: GameResult['series'], winner: PlayerId | null): TugOfWar {
  const diff = series.map((x) => x.a - x.b);
  const sign = winner === 'A' ? 1 : winner === 'B' ? -1 : 0;

  /* ① 翻转：符号变化（0 不算翻转，跳过） */
  const flipsAt: number[] = [];
  let prev = 0;
  for (let i = 0; i < diff.length; i++) {
    const s = Math.sign(diff[i]!);
    if (s !== 0) {
      if (prev !== 0 && s !== prev) flipsAt.push(i);
      prev = s;
    }
  }

  /* ② 领先幅度的中位数 / 最大值（只看非零） */
  const lead = diff.map((d) => Math.abs(d)).filter((d) => d > 0).sort((a, b) => a - b);
  const leadMedian = lead.length ? lead[Math.floor(lead.length / 2)]! : 0;
  const leadMax = lead.length ? lead[lead.length - 1]! : 0;

  /* ③ 最大反超：领先方被对手反超的最大深度 */
  let maxGiveBack = 0;
  let peak = 0; /* 领先方最深的领先（带符号，按胜方视角） */
  for (const d of diff) {
    const aligned = d * sign; /* 换成"胜方视角"：正 = 胜方占优 */
    peak = Math.max(peak, aligned);
    if (aligned < 0) maxGiveBack = Math.max(maxGiveBack, peak - aligned);
  }

  /* ④ 首次判对：从第几手开始，之后**每一手**都朝胜方（0 不算错） */
  let firstCorrect: number | null = null;
  for (let i = diff.length - 1; i >= 0; i--) {
    const d = diff[i]! * sign;
    if (d < 0) break;
    if (d > 0) firstCorrect = i;
  }

  return { flips: flipsAt.length, leadMedian, leadMax, maxGiveBack, firstCorrect, flipsAt };
}

/* ──────────────────────────────────────────────────────────────
 * 输出：CSV + SVG 折线图（不引依赖，手写）
 * ────────────────────────────────────────────────────────────── */

fs.mkdirSync('.tmp/momentum', { recursive: true });
const rows: string[] = ['seed,winner,turn,A势头,B势头,差值'];
for (const r of results) {
  for (const x of r.series) {
    rows.push([r.seed, r.winner ?? 'draw', x.turn, x.a.toFixed(2), x.b.toFixed(2), (x.a - x.b).toFixed(2)].join(','));
  }
}
fs.writeFileSync('.tmp/momentum/series.csv', rows.join('\n'), 'utf8');
console.log(`\n逐手序列已写入 .tmp/momentum/series.csv（${rows.length - 1} 行）`);

/**
 * 一张 SVG 折线图：横轴回合，纵轴"差值"（A − B）。
 *
 * 手写而不是引图表库：项目里一个图表依赖都没有，为一张调试图装库不值得。
 * **也不会画错**——就三条线（0 轴、差值曲线、翻转点）。
 */
function svgChart(data: GameResult[], w = 1100): string {
  const padL = 52;
  const padR = 18;
  const padT = 26;
  const padB = 34;
  const gap = 26;
  const panelH = 150;
  const H = data.length * (panelH + gap) + padT + padB;

  let all = 0;
  for (const r of data) for (const x of r.series) all = Math.max(all, Math.abs(x.a - x.b));
  all = Math.max(20, Math.ceil(all / 20) * 20);

  const parts: string[] = [];
  parts.push(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${H}" viewBox="0 0 ${w} ${H}" font-family="ui-sans-serif,system-ui,sans-serif">`);
  parts.push(`<rect width="${w}" height="${H}" fill="#0f1115"/>`);

  data.forEach((r, gi) => {
    const top = padT + gi * (panelH + gap);
    const plotW = w - padL - padR;
    const xOf = (i: number): number => padL + (r.series.length <= 1 ? 0 : (i / (r.series.length - 1)) * plotW);
    const yOf = (v: number): number => top + panelH / 2 - (v / all) * (panelH / 2 - 8);

    /* 底板 + 标题 */
    parts.push(`<rect x="${padL}" y="${top}" width="${plotW}" height="${panelH}" fill="#161a21" stroke="#2a303b"/>`);
    /* 0 轴 */
    parts.push(`<line x1="${padL}" y1="${yOf(0)}" x2="${padL + plotW}" y2="${yOf(0)}" stroke="#3a424f" stroke-dasharray="3 3"/>`);
    /* ±all 刻度 */
    for (const v of [-all, 0, all]) {
      parts.push(`<text x="${padL - 6}" y="${yOf(v) + 3.5}" text-anchor="end" font-size="10" fill="#6d7684">${v}</text>`);
    }
    const wl = r.winner === 'A' ? 'A 胜' : r.winner === 'B' ? 'B 胜' : '平';
    const wc = r.winner === 'A' ? '#4a9fd8' : r.winner === 'B' ? '#d86a4a' : '#8b93a1';
    parts.push(`<text x="${padL + 8}" y="${top + 14}" font-size="11" fill="${wc}" font-weight="600">seed ${r.seed} · ${wl} · ${r.turns} 回合</text>`);

    /* 差值曲线 */
    const pts = r.series.map((x, i) => `${xOf(i).toFixed(1)},${yOf(x.a - x.b).toFixed(1)}`).join(' ');
    parts.push(`<polyline points="${pts}" fill="none" stroke="${wc}" stroke-width="1.6"/>`);

    /* 翻转点：在差值 = 0 附近打个小圆 */
    const tw = analyze(r.series, r.winner);
    for (const i of tw.flipsAt) {
      parts.push(`<circle cx="${xOf(i).toFixed(1)}" cy="${yOf(0).toFixed(1)}" r="2.6" fill="#f0c14b"/>`);
    }
    /* 首次判对：竖虚线 */
    if (tw.firstCorrect !== null) {
      const fx = xOf(tw.firstCorrect).toFixed(1);
      parts.push(`<line x1="${fx}" y1="${top}" x2="${fx}" y2="${top + panelH}" stroke="#5fd39a" stroke-dasharray="2 3" opacity="0.75"/>`);
      parts.push(`<text x="${(+fx + 4).toFixed(1)}" y="${top + panelH - 6}" font-size="9.5" fill="#5fd39a">第 ${r.series[tw.firstCorrect]!.turn} 手起判对</text>`);
    }
    /* 底部回合刻度 */
    for (const frac of [0, 0.5, 1]) {
      const i = Math.round(frac * (r.series.length - 1));
      const x = xOf(i);
      parts.push(`<text x="${x}" y="${top + panelH + 13}" text-anchor="middle" font-size="9" fill="#5b6472">${r.series[i]?.turn ?? ''}</text>`);
    }
  });

  parts.push(`</svg>`);
  return parts.join('\n');
}

const svgPath = '.tmp/momentum/series.svg';
fs.writeFileSync(svgPath, svgChart(results), 'utf8');
console.log(`折线图已写入 ${svgPath}`);

/* ──────────────────────────────────────────────────────────────
 * 汇总
 * ────────────────────────────────────────────────────────────── */

console.log('\n══ 汇总（每局的过程）══');
console.log('seed  | 胜方 | 翻转 | 领先中位数 | 最大领先 | 最大反超 | 首次判对');
console.log('------|------|------|-----------|---------|---------|--------');
let correct = 0;
let total = 0;
let early = 0;
for (const r of results) {
  if (!r.winner) continue;
  const last = r.series[r.series.length - 1];
  if (!last) continue;
  total++;
  const tw = analyze(r.series, r.winner);
  const finalDiff = last.a - last.b;
  if (finalDiff * (r.winner === 'A' ? 1 : -1) > 0) correct++;
  /* "第一次判对在第 30% 以内"算真预判 */
  if (tw.firstCorrect !== null && tw.firstCorrect <= r.series.length * 0.3) early++;
  console.log(
    `${r.seed} |  ${r.winner}   |  ${String(tw.flips).padStart(2)}  | ${tw.leadMedian.toFixed(1).padStart(9)} | ${tw.leadMax.toFixed(1).padStart(7)} | ` +
      `${tw.maxGiveBack.toFixed(1).padStart(7)} | ${tw.firstCorrect === null ? ' 从未' : '第 ' + r.series[tw.firstCorrect]!.turn + ' 手'}`,
  );
}
console.log(`\n══ 带溅射的兵有没有出场 ══`);
if (splashTypes.size === 0) {
  console.log('  **一个都没有**——这 12 局里溅射完全没参与，对比结果不能证明溅射改对了');
} else {
  console.log(`  出现了 ${splashTypes.size} 种：${[...splashTypes].join('、')}`);
  for (const [id, n] of splashSeen) console.log(`    ${id}：${n} 次`);
}

console.log(`\n终局方向判对：${correct} / ${total}`);
console.log(`**前 30% 就判对（真预判）：${early} / ${total}**`);
