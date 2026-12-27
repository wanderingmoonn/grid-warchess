/**
 * **查一局：那 42 次翻转是怎么来的**（2026-12-11 19:55，用户 19:54 要求）。
 *
 *   node --experimental-strip-types scripts/probe-one-game.ts --seed 7205
 *
 * ── 要回答的问题 ──────────────────────────────────────────────
 *
 * 7205 一局里势头翻转了 42 次，第 122 手才判对。**要分清是哪一种**：
 *
 * | 可能 | 症状 | 该怎么处理 |
 * |---|---|---|
 * | **① AI 乱走**（用户提示：v1 是初代，会做奇怪的事） | 翻转前后**有单位大范围移动**，但没有交战 | **不是公式的错**，这局不算 |
 * | **② 位置抖动放大** | 一个兵挪一格，一大片格子进出射程，势头整体跳 | **公式的错**：均分让"边缘格"太敏感 |
 * | **③ 真拉锯** | 翻转前后**有交战、有单位死亡** | **是对的**，保住 |
 *
 * ── 怎么分开 ──────────────────────────────────────────────────
 *
 * 每一手记四个数，翻转点前后对比：
 *   · `units`：存活单位数（有没有死兵）
 *   · `moved`：这一手里发生过 MOVE 的动作数
 *   · `attacks`：这一手里 ATTACK 的动作数
 *   · `cities`：双方城市数（有没有丢城）
 *
 * **判据**：翻转那一手如果 `attacks == 0 && 没有死亡 && 没有丢城`，
 * 而 `moved > 0` → **这一翻是"走来走去"翻出来的，不是打出来的**。
 */

import { DEFAULT_CONFIG, createMatch } from '../src/core/setup.ts';
import { applyAction } from '../src/core/rules.ts';
import { AI_MAX_STEPS, DEFAULT_BUDGET, aiActionKey } from '../src/core/ai.ts';
import type { GameState, PlayerId } from '../src/core/types.ts';
import { fieldTwo } from './lib/field-two.ts';

const argOf = (name: string, dflt: string): string => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? (process.argv[i + 1] as string) : dflt;
};
const SEED = Number(argOf('seed', '7205'));
const TURNS = Number(argOf('turns', '160'));
const ERA = Number(argOf('era', '1'));
const SIZE = Number(argOf('size', '12'));

type AiFn = (s: GameState, b: typeof DEFAULT_BUDGET, r: ReadonlySet<string>) => ReturnType<typeof import('../src/core/ai.ts')['aiNextAction']>;

async function loadV1(): Promise<AiFn> {
  return ((await import(new URL('./baselines/ai-9efb961.ts', import.meta.url).href)) as { aiNextAction: AiFn }).aiNextAction;
}

/** 一手之内发生了什么 */
interface TurnFacts {
  moves: number;
  attacks: number;
  recruits: number;
  ended: number;
  /** 这一手里有没有单位死亡（对比前后 id 集合） */
  deaths: number;
}

function totalMomentum(s: GameState, who: PlayerId): number {
  const f = fieldTwo(s, who);
  let sum = 0;
  for (const c of f.cells.values()) sum += c.momentum;
  return sum;
}

const ai = await loadV1();
let s: GameState = createMatch({ ...DEFAULT_CONFIG, size: SIZE, startEra: ERA, expansionIds: [] }, SEED);

interface Row {
  turn: number;
  side: PlayerId;
  a: number;
  b: number;
  diff: number;
  facts: TurnFacts;
  unitsA: number;
  unitsB: number;
  citiesA: number;
  citiesB: number;
}
const rows: Row[] = [];

for (let t = 0; t < TURNS && !s.winner; t++) {
  const side = s.current;
  const idsBefore = new Set(s.units.filter((u) => u.hp > 0).map((u) => u.id));
  const facts: TurnFacts = { moves: 0, attacks: 0, recruits: 0, ended: 0, deaths: 0 };
  const budget = { ...DEFAULT_BUDGET };
  const rejected = new Set<string>();
  const moveTries = new Map<string, number>();

  for (let i = 0; i < AI_MAX_STEPS && !s.winner; i++) {
    const a = ai(s, budget, rejected);
    if (!a) break;
    const r = applyAction(s, a);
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
    if (a.type === 'MOVE') facts.moves += 1;
    if (a.type === 'ATTACK') facts.attacks += 1;
    if (a.type === 'RECRUIT') {
      facts.recruits += 1;
      budget.recruited += 1;
    }
    if (a.type === 'UPGRADE') budget.upgraded += 1;
    s = r.state;
  }

  if (!s.winner) {
    const e = applyAction(s, { type: 'END_TURN' });
    if (e.ok) s = e.state;
    facts.ended = 1;
  }

  const idsAfter = new Set(s.units.filter((u) => u.hp > 0).map((u) => u.id));
  for (const id of idsBefore) if (!idsAfter.has(id)) facts.deaths += 1;

  rows.push({
    turn: s.turn,
    side,
    a: totalMomentum(s, 'A'),
    b: totalMomentum(s, 'B'),
    diff: totalMomentum(s, 'A') - totalMomentum(s, 'B'),
    facts,
    unitsA: s.units.filter((u) => u.owner === 'A' && u.hp > 0).length,
    unitsB: s.units.filter((u) => u.owner === 'B' && u.hp > 0).length,
    citiesA: s.cities.filter((c) => c.owner === 'A' && !c.ruined).length,
    citiesB: s.cities.filter((c) => c.owner === 'B' && !c.ruined).length,
  });
}

/* ── 翻转点 ─────────────────────────────────────────────────── */

const flips: number[] = [];
let prev = 0;
for (let i = 0; i < rows.length; i++) {
  const sg = Math.sign(rows[i]!.diff);
  if (sg !== 0) {
    if (prev !== 0 && sg !== prev) flips.push(i);
    prev = sg;
  }
}

console.log(`seed ${SEED}：${rows.length} 手，翻转 ${flips.length} 次，胜方 ${s.winner ?? '平'}\n`);

/*
 * 归类每一次翻转：
 *   · `打出来的`：翻的那一手有 ATTACK
 *   · `死了人`：翻的那一手有单位死亡
 *   · `纯走位`：没有战斗、没有死亡 —— **这一翻是"走来走去"翻出来的**
 *   · `招募`：有造兵（兵数变了）
 */
let byFight = 0;
let byDeath = 0;
let byMoveOnly = 0;
let byRecruit = 0;
console.log('第X手 | 谁走 | 差值 改前→改后 | 走 | 打 | 造 | 死 | A兵 B兵 | A城 B城 | 归类');
for (const i of flips) {
  const r = rows[i]!;
  const before = rows[i - 1]?.diff ?? r.diff;
  const j = i;
  let kind: string;
  if (r.facts.deaths > 0) {
    kind = '死了人';
    byDeath += 1;
  } else if (r.facts.attacks > 0) {
    kind = '打出来的';
    byFight += 1;
  } else if (r.facts.recruits > 0) {
    kind = '招募';
    byRecruit += 1;
  } else {
    kind = '**纯走位**';
    byMoveOnly += 1;
  }
  console.log(
    `${String(r.turn).padStart(4)} |  ${r.side}  | ${before.toFixed(1).padStart(7)} → ${r.diff.toFixed(1).padStart(7)} | ` +
      `${String(r.facts.moves).padStart(2)} | ${String(r.facts.attacks).padStart(2)} | ${String(r.facts.recruits).padStart(2)} | ` +
      `${String(r.facts.deaths).padStart(2)} | ${String(r.unitsA).padStart(3)} ${String(r.unitsB).padStart(3)} | ` +
      `${String(r.citiesA).padStart(2)} ${String(r.citiesB).padStart(2)} | ${kind}`,
  );
  void j;
  void i;
}

console.log(`\n归类：打出来的 ${byFight}，死了人的 ${byDeath}，招募的 ${byRecruit}，**纯走位 ${byMoveOnly}**`);

/* ── 逐手全表（写 CSV） ─────────────────────────────────────── */

const csv = ['turn,side,A,B,diff,moves,attacks,recruits,deaths,unitsA,unitsB,citiesA,citiesB'];
for (const r of rows) {
  csv.push(
    [r.turn, r.side, r.a.toFixed(1), r.b.toFixed(1), r.diff.toFixed(1),
      r.facts.moves, r.facts.attacks, r.facts.recruits, r.facts.deaths,
      r.unitsA, r.unitsB, r.citiesA, r.citiesB].join(','),
  );
}
const out = `.tmp/momentum/one-${SEED}.csv`;
const fs = await import('node:fs');
fs.mkdirSync('.tmp/momentum', { recursive: true });
fs.writeFileSync(out, csv.join('\n'), 'utf8');
console.log(`\n逐手明细已写入 ${out}`);
