/**
 * **逐手账本自检 + 浏览**（v5 阶段 0 的验收工具）。
 *
 * ── 它回答的两个问题 ──────────────────────────────────────────
 *
 * 1. **账本记得对不对**（验收）：跑一道题，把"逐手发生的事"打出来，
 *    人工对一遍——第几手造的兵、第几手到的、第几手开始掉血。
 *    这是 `docs/PLAN-V5-2026-12-09.md` §0 里 V5-0 的验收："拿人的那一局回放，
 *    能读出'T5 开了第一批、T18 打到城下'"。
 *
 * 2. **甲类判据写不写得出来**（探针）：给一组 `--watch`，直接问
 *    "这个兵第几手第一次到那一格附近"，不用去改 criteria.json。
 *    写新题时先在这里问一遍，确认这个量真的能读出来，再去写判据。
 *
 * ── 用法 ──────────────────────────────────────────────────────
 *
 *   # 看一手一手的流水（默认只打我方）
 *   node --experimental-strip-types scripts/ledger-inspect.ts --exam exams/E-2-01 --me-ai v4 --turns 20
 *
 *   # 问我方第一个兵第几手到敌城附近（r=3）
 *   ... --watch 2,1,3
 *
 *   # 连敌方动作一起看（写"敌人会不会回防"这类题时要）
 *   ... --both
 *
 * ── 它不判红绿 ────────────────────────────────────────────────
 *
 * 这是**工具**，不是判据。红绿由 `exam-grade.ts` 决定（它也用同一本账）。
 * 两边共用 `scripts/lib/ledger.ts`，所以这里读到的数和判据读到的数一定同一个来源。
 */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { applyAction } from '../src/core/rules.ts';
import { AI_MAX_STEPS, DEFAULT_BUDGET, aiActionKey } from '../src/core/ai.ts';
import type { GameState, PlayerId } from '../src/core/types.ts';
import { createLedger, type LedgerAction } from './lib/ledger.ts';

const argOf = (name: string, fallback = ''): string => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback;
};

const EXAM = argOf('exam');
const ME_AI = argOf('me-ai', 'v4');
const FOE_AI = argOf('foe-ai', 'auto');
const TURNS = Number(argOf('turns', '0'));
const BOTH = process.argv.includes('--both');
/** `--watch x,y,r`（可重复） */
const WATCHES: Array<{ x: number; y: number; r: number }> = [];
for (let i = 0; i < process.argv.length; i++) {
  if (process.argv[i] !== '--watch') continue;
  const [x, y, r] = (process.argv[i + 1] ?? '').split(',').map(Number);
  if ([x, y, r].every((n) => Number.isFinite(n))) WATCHES.push({ x: x!, y: y!, r: r! });
}

if (!EXAM) {
  console.error('用法：ledger-inspect.ts --exam exams/E-2-01 [--me-ai v4] [--foe-ai auto] [--turns 20] [--both] [--watch x,y,r]');
  process.exit(1);
}

type AiFn = (s: GameState, b: typeof DEFAULT_BUDGET, r: ReadonlySet<string>) => ReturnType<typeof import('../src/core/ai.ts')['aiNextAction']>;

async function loadAi(kind: string): Promise<AiFn | null> {
  if (kind === 'none') return null;
  if (kind === 'v3') return ((await import('../src/core/ai-v3.ts')) as { aiNextAction: AiFn }).aiNextAction;
  if (kind === 'v4') return ((await import('../src/core/v4/ai-v4.ts')) as { aiNextAction: AiFn }).aiNextAction;
  /*
   * `v5`（2026-12-10 加）：写甲类题要先探 v5 自己，而以前这里只认 v4/v3/v1。
   * 名字和 `exam-grade.ts` 里的一致——两边读同一本账，数才对得上。
   */
  if (kind === 'v5') return ((await import('../src/core/v5/ai-v5.ts')) as { aiNextAction: AiFn }).aiNextAction;
  if (kind === 'auto') return ((await import('../src/core/ai.ts')) as { aiNextAction: AiFn }).aiNextAction;
  if (kind === 'v1') return ((await import(new URL('./baselines/ai-9efb961.ts', import.meta.url).href)) as { aiNextAction: AiFn }).aiNextAction;
  throw new Error(`不认识这个答题者：${kind}（只有 v5/v4/v3/v1/auto/none）`);
}

const DIR = resolve(EXAM);
const snapPath = resolve(DIR, 'snap.json');
const critPath = resolve(DIR, 'criteria.json');
if (!existsSync(snapPath)) {
  console.error(`没有 ${snapPath}`);
  process.exit(1);
}
const raw = JSON.parse(readFileSync(snapPath, 'utf8')) as { state: GameState };
const s0 = structuredClone(raw.state);
const ME: PlayerId = existsSync(critPath)
  ? (JSON.parse(readFileSync(critPath, 'utf8')) as { me: PlayerId }).me
  : 'A';

const meAi = await loadAi(ME_AI);
const foeAi = await loadAi(FOE_AI);

const led = createLedger(structuredClone(s0), ME);

/** 走一方一回合（和 exam-grade 一样，只多记一笔账） */
function oneTurn(s: GameState, ai: AiFn | null): GameState {
  const budget = { ...DEFAULT_BUDGET };
  const rejected = new Set<string>();
  const moveTries = new Map<string, number>();
  let cur = s;
  if (ai) {
    for (let i = 0; i < AI_MAX_STEPS && !cur.winner; i++) {
      const a = ai(cur, budget, rejected);
      if (!a) break;
      const r = applyAction(cur, a);
      led.action(a, cur.current, cur.turn, r.ok ? { ok: true } : { ok: false, reason: r.reason });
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
  }
  if (cur.winner) return cur;
  const r = applyAction(cur, { type: 'END_TURN' });
  return r.ok ? r.state : cur;
}

/* ── 跑 ─────────────────────────────────────────────────────── */
let s = structuredClone(s0);
const cap = TURNS > 0 ? s0.turn + TURNS : Infinity;
console.log(`\n=== 账本自检 · ${EXAM} · 我 ${ME_AI} / 敌 ${FOE_AI} ===`);
console.log(`起点：第 ${s0.turn} 手 · 我城 ${s0.cities.filter((c) => c.owner === ME && !c.ruined).length} 座 · 我方 ${s0.units.filter((u) => u.owner === ME).length} 个`);

const shortType = (t: string): string => t.slice(0, 10);
const describe = (a: LedgerAction): string => {
  switch (a.type) {
    case 'MOVE':
      return `MOVE ${String(a.detail.unitId).slice(0, 6)} → (${a.detail.x},${a.detail.y})`;
    case 'ATTACK':
      return `ATTACK ${String(a.detail.unitId).slice(0, 6)} → ${String(a.detail.targetId).slice(0, 6)}`;
    case 'SIEGE':
      return `SIEGE ${String(a.detail.unitId).slice(0, 6)} → 城 ${a.detail.cityId}`;
    case 'RECRUIT':
      return `RECRUIT ${shortType(a.detail.unitType ?? '')}`;
    case 'BUILD':
      return `BUILD ${shortType(a.detail.unitType ?? '')} @(${a.detail.x},${a.detail.y})`;
    case 'UPGRADE':
      return `UPGRADE 城 ${a.detail.cityId}`;
    default:
      return a.type;
  }
};

/** 每一手的动作摘要（`describe` 要 `LedgerAction`，不是 `Action`） */

while (!s.winner && s.turn < cap) {
  const who = s.current;
  const before = s.turn;
  const actFrom = led.ledger.actions.length;
  s = oneTurn(s, who === ME ? meAi : foeAi);
  led.push(s, who);

  const step = led.step;
  const acts = led.ledger.actions.slice(actFrom).filter((a) => a.ok);
  const rej = led.ledger.actions.slice(actFrom).filter((a) => !a.ok);
  if (BOTH || who === ME) {
    const tag = who === ME ? '我' : '敌';
    const frame = led.frameAt(step)!;
    const myN = Object.values(frame.units).filter((u) => u.owner === ME).length;
    const gold = frame.gold[ME] ?? 0;
    const body = acts.length === 0 ? '（什么都没做）' : acts.slice(0, 6).map(describe).join(' · ') + (acts.length > 6 ? ` …共 ${acts.length} 步` : '');
    console.log(`  ${tag} 第 ${String(step).padStart(2)} 手 (T${frame.turn}) 金${String(gold).padStart(4)} 我兵${String(myN).padStart(2)} | ${body}`);
    if (rej.length > 0) console.log(`      被拒 ${rej.length}：${rej.slice(0, 3).map((a) => `${a.type}(${a.reason ?? ''})`).join(' · ')}`);
  }
  if (s.turn === before) break;
}

/* ── 结论：账本能读出什么 ────────────────────────────────────── */
console.log(`\n=== 账本结论（第 ${led.step} 手）===`);
console.log(`动作总数 ${led.ledger.actions.length}（成功 ${led.ledger.actions.filter((a) => a.ok).length}，被拒 ${led.ledger.actions.filter((a) => !a.ok).length}）`);

const mineBirth = [...led.ledger.facts.birth.entries()].filter(([, b]) => b.by === ME);
console.log(`我方造兵 ${mineBirth.length} 个：${mineBirth.slice(0, 8).map(([, b]) => `${shortType(b.type)}@第${b.step}手`).join(' ')}${mineBirth.length > 8 ? ' …' : ''}`);

for (const cid of Object.keys(led.ledger.facts.cityDrop)) {
  const drops = led.ledger.facts.cityDrop[cid]!;
  if (drops.length === 0) continue;
  const first = drops[0]!;
  const last = drops[drops.length - 1]!;
  console.log(`城 ${cid}：第 ${first.step} 手起变化（hp ${first.hp} → 末 ${last.hp}，归属 ${first.owner}→${last.owner}），共 ${drops.length} 次`);
}

if (WATCHES.length > 0) {
  console.log('\n--- watch（我方每个兵第几手第一次到那一格附近）---');
  for (const w of WATCHES) {
    const rows: string[] = [];
    for (const [uid, b] of led.ledger.facts.birth) {
      if (b.by !== ME) continue;
      const at = led.reachOf(uid, w.x, w.y, w.r);
      rows.push(`${shortType(b.type)}${uid.slice(2, 5)} ${at ? `第${at.step}手` : '未到'}`);
    }
    console.log(`  (${w.x},${w.y}) r=${w.r}: ${rows.join(' · ') || '（没有我方兵）'}`);
  }
}

if (process.argv.includes('--json')) {
  const out = {
    exam: EXAM,
    steps: led.step,
    actions: led.ledger.actions.filter((a) => !a.raw).map((a) => ({ ...a, raw: undefined })),
    births: [...led.ledger.facts.birth.entries()].map(([uid, b]) => ({ uid, ...b })),
    cityDrop: led.ledger.facts.cityDrop,
  };
  console.log(`\n--- JSON ---\n${JSON.stringify(out, null, 1)}`);
}

console.log('');
console.log('提醒：这是工具不是判据。要判红绿请用 exam-grade.ts（它读同一本账）。');
