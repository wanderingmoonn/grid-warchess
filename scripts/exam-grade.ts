/**
 * 判分器：拿一道题，让某个"答题者"从那一格往下走 N 手，看判据红还是绿。
 *
 * ── 它不认识 AI ───────────────────────────────────────────────
 *
 * 答题者只有三种：
 *   · `--answers a.json`：人写的动作，按回合分组（见下）
 *   · `--me-ai v3|v1|none`：现成的 AI，或"什么都不做"的空壳
 * 换一个答题者不用改一行判分逻辑。这就是题库能独立于 v4 存在的原因。
 *
 * ── 判据是"结果"，不是"动作" ──────────────────────────────────
 *
 * `criteria.json` 里写的是"到第几手时，某座城血要 ≥ 多少 / 某个兵种要 ≥ 几个"。
 * 它不检查"你是不是走了那一步"——那是抄答案，不是判据。
 *
 * ── 一个坑：两条边要用同一个答题者 ────────────────────────────
 *
 * 我方用 v3、对方用空壳，等于"打一个不还手的人"，判据全绿也没意义。
 * 所以 `--foe-ai` 默认也是 v1（原局就是这么打的），要换成别的得显式指定。
 *
 * 用法：
 *   node --experimental-strip-types scripts/exam-grade.ts --exam exams/Y-002 --me-ai v3
 *   node --experimental-strip-types scripts/exam-grade.ts --exam exams/Y-002 --me-ai none
 *   node --experimental-strip-types scripts/exam-grade.ts --exam exams/Y-002 --answers my-answer.json
 *   ... --verbose      打印每一手的局面摘要
 */
import { existsSync, readFileSync } from 'node:fs';
import { isNaval } from '../src/core/naval.ts';
import { resolve } from 'node:path';
import { applyAction, unitYieldAt, utype } from '../src/core/rules.ts';
import { AI_MAX_STEPS, DEFAULT_BUDGET, aiActionKey } from '../src/core/ai.ts';
import type { Action, GameState, PlayerId } from '../src/core/types.ts';
import { squadDuel, unitWorthOfType } from '../src/core/v4/world.ts';
import { createLedger } from './lib/ledger.ts';

const argOf = (name: string, fallback = ''): string => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1]! : fallback;
};

const EXAM = argOf('exam');
const ME_AI = argOf('me-ai', 'v3');
const FOE_AI = argOf('foe-ai', 'v1');
const ANSWERS = argOf('answers');
const VERBOSE = process.argv.includes('--verbose');

if (!EXAM) {
  console.error('用法：exam-grade.ts --exam exams/Y-001 [--me-ai v3|v1|none] [--foe-ai v1|none] [--answers a.json]');
  process.exit(1);
}

const DIR = resolve(EXAM);
const snapPath = resolve(DIR, 'snap.json');
const critPath = resolve(DIR, 'criteria.json');
if (!existsSync(snapPath)) {
  console.error(`没有 ${snapPath}——先用 scripts/make-exam.ts 出一道题`);
  process.exit(1);
}
if (!existsSync(critPath)) {
  console.error(`没有 ${critPath}——这题还没出完（判据没写，就等于没人会去执行它）`);
  process.exit(1);
}

/* ── 判据 ───────────────────────────────────────────────────── */
type Criterion = {
  /** 第几手（相对出题局面；1 手 = 一方的一个回合） */
  in: number;
  kind: string;
  city?: string;
  category?: string;
  type?: string;
  owner?: 'me' | 'foe';
  /**
   * `unitCount` 用：按**敌我**数人头（2026-11-25 加）。
   *
   * 为什么要它：`foeLost` 是全程累加量、`in` 无效，于是"N 手内把敌人打到剩几个"
   * 没法表达。`side` 读的是按手快照（`st.count`），时间窗才有意义。
   */
  side?: 'me' | 'foe';
  x?: number;
  y?: number;
  r?: number;
  /** `unitsInZone` 用：矩形（含四边），(x0,y0) 左上、(x1,y1) 右下 */
  x0?: number;
  y0?: number;
  x1?: number;
  y1?: number;
  min?: number;
  max?: number;
  /**
   * `unitsNear` 用：取**全程最大值**（冲到过就算），而不是"判据那一手还活着几个"。
   * 量"敢不敢冲"的题用它；量"站不站得住"的题不要用。
   */
  ever?: boolean;
  /**
   * **`battleResult` 用：对面那队是谁**（兵种 id，可重复）。
   *
   * 写成一队敌兵而不是"场上的敌人"，是因为判据必须在**题目里固定住**：
   * 读场上敌人 = 跟着 AI 走后的结果变（题目会自己动），那就不是回归题了。
   */
  foes?: string[];
  /**
   * `unitDomain` 用：统计哪一类（`land` / `water` / `air`）。
   * 2026-11-30 加，现在只用来表达"不许有船"。
   */
  domain?: string;
  /** 为什么有这一条（写给人看，判分时会一起打印） */
  note?: string;
  /* ── V5-0 甲类判据专用（读逐手账本，见 `scripts/lib/ledger.ts`）── */
  /** `reachedWithin` 用：不晚于第几手（缺省 = `in`） */
  by?: number;
  /** `recruitedBetween` / `recruitedEvery` 用：从第几手开始数 */
  from?: number;
  /** `recruitedEvery` 用：每几手一段 */
  every?: number;
};
const criteria = JSON.parse(readFileSync(critPath, 'utf8')) as {
  me: PlayerId;
  /** 判分跑多少手；缺省 = 最晚的判据 */
  window?: number;
  must?: Criterion[];
  mustNot?: Criterion[];
  /** 只记录、不判：用来留下"某个测试员点名的做法"，它不该决定红绿 */
  soft?: Criterion[];
  /** 说明这题的答案来自哪份人类策略（可空） */
  from?: string;
  /**
   * `unusable` = 判据还没被证明可行（见每道题自己的 review.md）。
   * 这种人也能跑，但结果不能当结论——所以要显式 --force 才继续。
   */
  status?: 'ok' | 'unusable';
};
if (criteria.status === 'unusable' && !process.argv.includes('--force')) {
  console.error(
    `这题的判据标了「不可用」：还没有任何执行者把它跑绿，所以"红"不代表答题者差。\n` +
      `先看 ${resolve(DIR, 'review.md')}，要硬跑加 --force。`,
  );
  process.exit(2);
}
const ME: PlayerId = criteria.me;
const FOE: PlayerId = ME === 'A' ? 'B' : 'A';
const must = criteria.must ?? [];
const mustNot = criteria.mustNot ?? [];
const soft = criteria.soft ?? [];
/** `--window N`：临时改跑多少手（探"到底要多久"，不改判据文件） */
const window = Number(argOf('window', '0')) || criteria.window || Math.max(0, ...[...must, ...mustNot].map((c) => c.in));

/* ── 局面 ───────────────────────────────────────────────────── */
const raw = JSON.parse(readFileSync(snapPath, 'utf8')) as { state: GameState };
let s0 = structuredClone(raw.state);
s0.aiControl = { [ME]: false, [FOE]: false } as Record<PlayerId, boolean>;
/*
 * `--seed N`：换掉 AI 的决胜随机数（只影响种子，不动局面）。
 *
 * 为什么需要它：AI 的并列取舍是 `rngFrom(s.seed)` 抽的。同一局面换一颗种子，
 * 它的走法就会分叉——一道题如果在种子 A 上红、种子 B 上绿，那它考的是运气。
 * 所以一道题必须**在这颗种子附近结论一致**，才配当判据。
 */
const SEED_ARG = Number(argOf('seed', '0'));
if (SEED_ARG) s0.seed = SEED_ARG;
const START = s0.turn;
const ME_CITIES0 = s0.cities.filter((c) => c.owner === ME && !c.ruined).length;

/* ── 答题者 ─────────────────────────────────────────────────── */
type AiFn = (s: GameState, b: typeof DEFAULT_BUDGET, r: ReadonlySet<string>) => ReturnType<typeof import('../src/core/ai.ts')['aiNextAction']>;
let meAi: AiFn | null = null;
let foeAi: AiFn | null = null;

async function loadAi(kind: string, who: string): Promise<AiFn | null> {
  if (kind === 'none') return null;
  if (kind === 'v3') return ((await import('../src/core/ai-v3.ts')) as { aiNextAction: AiFn }).aiNextAction;
  /*
   * `v1` = **冻结的基线快照**，不是 `src/core/ai.ts` 的当前版。
   *
   * 为什么必须冻结：题库的护栏之一是"v1 绿而 v4 红 = 退步"。
   * 如果 `v1` 跟着 `src/core/ai.ts` 走，那这条护栏每改一次 v1 就换一次参照物，
   * 历史结论全部作废。
   *
   * ⚠️ 2026-12-09（V5-0b）：这份快照**文件内容**换成了 `cf4eac08` 那一版的拷贝
   * （旧内容引用了已删的 `SKILL_AI_HINTS`，整个加载就崩）。文件名刻意保留，
   * 因为全仓 15 个脚本按这个名字引用它。详见该文件头部注释。
   */
  if (kind === 'v1') return ((await import(new URL('./baselines/ai-9efb961.ts', import.meta.url).href)) as { aiNextAction: AiFn }).aiNextAction;
  if (kind === 'auto') return ((await import('../src/core/ai.ts')) as { aiNextAction: AiFn }).aiNextAction;
  if (kind === 'v4') return ((await import('../src/core/v4/ai-v4.ts')) as { aiNextAction: AiFn }).aiNextAction;
  /*
   * `v5` = **V5-2 的新架构**（任务线层 + 最小处置层）。
   *
   * ⚠️ 2026-12-09 的 v5 还**不会造兵**，也不会给经济兵配岗。
   * 所以它的红绿**不能和 v4 直接比"谁强"**——要看的是
   * "新架构有没有更高的上限"，不是"现在够不够用"。
   */
  if (kind === 'v5') return ((await import('../src/core/v5/ai-v5.ts')) as { aiNextAction: AiFn }).aiNextAction;
  throw new Error(`${who} 不认识这个答题者：${kind}（只有 v5/v4/v3/v1/auto/none）`);
}

/** 人手答案：按回合分组，`{ "turns": [[{...}, {...}], [{...}]] }` */
type AnswerBook = { turns?: Array<Array<Record<string, unknown>>> };
let book: AnswerBook | null = null;
if (ANSWERS) book = JSON.parse(readFileSync(resolve(ANSWERS), 'utf8')) as AnswerBook;

if (!book) {
  if (ME_AI !== 'answers') meAi = await loadAi(ME_AI, '--me-ai');
} 
foeAi = await loadAi(FOE_AI, '--foe-ai');

/* ── 记录 ───────────────────────────────────────────────────── */
type Stat = {
  turn: number;
  gold: Record<string, number>;
  /** 城的当前状态（按 id） */
  city: Record<string, { owner: PlayerId | null; hp: number; era: number; x: number; y: number }>;
  /** 该城在本局里的最低血量（= 被打掉过多少） */
  cityMinHp: Record<string, number>;
  count: Record<string, number>;
  /** 我方单位的位置与分类：`unitsNear` 要按当期的记录算，不能用终局 */
  mine: Array<{ x: number; y: number; category: string; type: string; domain: string }>;
  alive: number;
  /** 我方可累计造兵数（从开局到现在） */
  recruited: number;
  /**
   * **这一手的真实局面**（阶段 8 第 3 步，2026-11-30）：`battleResult` 判据要用它。
   *
   * 兵种已经记在 `mine[].type` 里，但算对战还需要"护甲 / burst / 攻"这些设计数据，
   * 那是按兵种 id 去 `unitTypes` 查的——直接带上局面最省事。
   * 它只是判分脚本的中间量，不进存档、不进回放。
   *
   * ⚠️ **2026-12-09（V5-0）改了：这里存的是拷贝，不再是 `s` 本身。**
   * 原来存的是那个 `GameState` 对象，而它在下一手就被 `applyAction` 换掉了——
   * 于是"到第 18 手时"的判据读到的是**终局**。旧题没暴露，是因为它们只读
   * `Stat` 里那些当场算好的数，从没碰过 `source`。v5 的甲类判据要读逐手局面，
   * 这个洞必须先堵。
   */
  source?: GameState;
  /**
   * **我方"对着看不见的目标开火"被引擎拒掉的次数**（累计，2026-11-27 加）。
   *
   * 这是"作弊"的直接刻度：玩家做不到这件事，引擎会回"看不见那个位置（视野外）"。
   * `V-1-01`（有雾回归题）就是拿它当判据——有雾时**必须恒为 0**。
   * 注意它数的是"被拒"，所以引擎放行的那种（能看见）不会进来。
   */
  blindAttacks: number;
  /** 我方经济兵本手总产出（金）。经济题的核心量：站对格子才高 */
  econYield: number;
  /**
   * **我方场上战斗单位的 worth 合计**（2026-11-25 加）。
   *
   * 口径和决定层一致：`(atk + maxHp + 射程×4) × 血量比例`。
   * 为什么需要：钱多到产兵格用不完时，"造了几个"没有意义（一回合就 4 个），
   * 要看**这 4 个有多强**。见 `docs/DESIGN-UPGRADE-PER-CELL-2026-11-25.md`。
   */
  armyWorth: number;
  meCities: number;
  /** 敌方还剩几座活城（废墟不算）。「把对方打到没有城」才是收尾的终点 */
  foeCities: number;
  /**
   * **v4 记忆里已经开过几批**（W3，2026-11-26）。
   *
   * 判据要能数"第二波有没有组织起来"——人数、城血、击杀都只能间接推。
   * 只有 v4 自己记着"这是第几批"；别的答题者（v1/v3/空壳）没有这个记忆，读出来是 0。
   */
  batches: number;
};
const record = new Map<number, Stat>();
const cityMinHp: Record<string, number> = {};
for (const c of s0.cities) cityMinHp[c.id] = c.hp;
let lostMe = 0;
let lostFoe = 0;
/** 我方对着看不见的目标开火、被引擎拒掉的累计次数（见 `Stat.blindAttacks`） */
let blindAttacks = 0;
const disbanded = new Set<string>();
let prevIds = new Set(s0.units.map((u) => u.id));
/**
 * 我方**累计造兵数**（不管后来死没死）。
 *
 * 经济题要一条"有没有把钱换成兵"的累加量：兵力是存量（会被打死），金币会被收入补上，
 * 只有"造了几个"是单调的，而且直接对应"钱花出去了"。
 */
let meRecruits = 0;

function capture(s: GameState): void {
  const city: Stat['city'] = {};
  for (const c of s.cities) {
    city[c.id] = { owner: c.owner, hp: c.hp, era: c.era, x: c.x, y: c.y };
    cityMinHp[c.id] = Math.min(cityMinHp[c.id] ?? c.hp, c.hp);
  }
  const count: Record<string, number> = {};
  const mine: Stat['mine'] = [];
  for (const u of s.units) {
    const d = utype(s, u.type);
    count[`cat:${d.category}`] = (count[`cat:${d.category}`] ?? 0) + 1;
    count[`type:${u.type}`] = (count[`type:${u.type}`] ?? 0) + 1;
    if (u.owner === ME) {
      count['me:total'] = (count['me:total'] ?? 0) + 1;
      mine.push({ x: u.x, y: u.y, category: d.category, type: u.type, domain: isNaval(d) ? 'water' : 'land' });
    } else {
      count['foe:total'] = (count['foe:total'] ?? 0) + 1;
    }
  }
  record.set(s.turn, {
    turn: s.turn,
    gold: { [ME]: s.players[ME]?.gold ?? 0, [FOE]: s.players[FOE]?.gold ?? 0 },
    city,
    cityMinHp: { ...cityMinHp },
    count,
    mine,
    recruited: meRecruits,
    /* V5-0：存拷贝。存 `s` 的话下一手就被换掉，判据那一刻读到的是终局 */
    source: structuredClone(s),
    blindAttacks,
    econYield: s.units
      .filter((u) => u.owner === ME && utype(s, u.type).category === 'economy')
      .reduce((n, u) => n + (unitYieldAt(s, u, u.x, u.y).gold ?? 0), 0),
    /*
     * **`armyWorth` 用 v4 的身价口径**（阶段 6 §20.4，2026-11-29 19:30 修正）。
     *
     * 原来这里写的是 `atk + maxHp + 射程×4`——那正是 `world.ts` 注释里写明"**已经废掉**"的旧公式
     * （1 代民兵/戈兵/弓手三个同分）。也就是说 `E-2-03` / `E-2-05` 这些题
     * **从头到尾都在拿一把废尺子判分**，它们的红绿和 v4 实际用的身价没有关系。
     *
     * 现在改成 `unitWorthOfType`（B1：对池内所有对手取中位数），
     * 并按血量比例折算（残血的一半身价算一半）。
     */
    armyWorth: s.units
      .filter((u) => u.owner === ME && utype(s, u.type).category === 'combat')
      .reduce((n, u) => {
        const d = utype(s, u.type);
        return n + unitWorthOfType(s, u.type) * (u.hp / Math.max(1, d.maxHp ?? 1));
      }, 0),
    alive: s.units.length,
    meCities: s.cities.filter((c) => c.owner === ME && !c.ruined).length,
    foeCities: s.cities.filter((c) => c.owner === FOE && !c.ruined).length,
    batches: (((s.aiFocus?.[ME]?.v4 ?? {}) as { waves?: unknown[] }).waves ?? []).length,
  });

  // 损失：消失的单位里，剔掉自己拆掉的（拆单位是回收，不是伤亡）
  const ids = new Set(s.units.map((u) => u.id));
  const gone = [...prevIds].filter((id) => !ids.has(id) && !disbanded.has(id));
  for (const id of gone) {
    // 归属从开局那一份里查——单位已经不在了
    const owner = s0.units.find((u) => u.id === id)?.owner;
    if (owner === ME) lostMe += 1;
    else if (owner === FOE) lostFoe += 1;
  }
  prevIds = ids;
}

/** 一方走一回合（AI 或空壳） */
function aiTurn(s: GameState, ai: AiFn | null): GameState {
  const budget = { ...DEFAULT_BUDGET };
  const rejected = new Set<string>();
  const moveTries = new Map<string, number>();
  let cur = s;
  if (ai) {
    for (let i = 0; i < AI_MAX_STEPS && !cur.winner; i++) {
      const a = ai(cur, budget, rejected);
      if (!a) break;
      const r = applyAction(cur, a);
      /* V5-0：每一步动作都进账本（被拒的也进——"想做什么"是判承诺的另一半） */
      led.action(a, cur.current, cur.turn, r.ok ? { ok: true } : { ok: false, reason: r.reason });
      if (!r.ok) {
        /*
         * **记一笔"我方对着看不见的目标开火"**（2026-11-27）。
         *
         * 只数 ATTACK / SIEGE，而且只数我方——这是在量"有没有作弊"，
         * 不是量效率。引擎的拒绝理由就是判据本身，不自己算视野。
         */
        if (cur.current === ME && (a.type === 'ATTACK' || a.type === 'SIEGE') && (r.reason ?? '').includes('看不见')) {
          blindAttacks += 1;
        }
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
      if (a.type === 'DISBAND' && 'unitId' in a) disbanded.add(String((a as { unitId?: string }).unitId));
      if (a.type === 'RECRUIT') {
        budget.recruited += 1;
        if (cur.current === ME) meRecruits += 1;
      }
      if (a.type === 'UPGRADE') budget.upgraded += 1;
      cur = r.state;
    }
  }
  if (cur.winner) return cur;
  const r = applyAction(cur, { type: 'END_TURN' });
  return r.ok ? r.state : cur;
}

/** 我走一回合（人手答案） */
function answerTurn(s: GameState, acts: Array<Record<string, unknown>>): GameState {
  let cur = s;
  for (const a of acts) {
    const r = applyAction(cur, a as never);
    /* V5-0：人手的动作也进账本，口径和 AI 一样（否则"人的承诺"读不出来） */
    led.action(a as unknown as Action, cur.current, cur.turn, r.ok ? { ok: true } : { ok: false, reason: r.reason });
    if (!r.ok) {
      console.log(`  ⚠️ 答案里的这个动作被引擎拒了：${JSON.stringify(a)}（${r.reason ?? ''}）`);
      continue;
    }
    if (a.type === 'DISBAND' && 'unitId' in a) disbanded.add(String(a.unitId));
    if (a.type === 'RECRUIT') meRecruits += 1;
    cur = r.state;
  }
  if (cur.winner) return cur;
  const r = applyAction(cur, { type: 'END_TURN' });
  return r.ok ? r.state : cur;
}

/* ── 跑 ─────────────────────────────────────────────────────── */
let s = structuredClone(s0);
/*
 * **逐手账本**（V5-0，2026-12-09）：记每一手做了什么、局面是什么、
 * 以及从里面推出来的可数事实（谁第几手造的、第几手到的）。
 * 见 `scripts/lib/ledger.ts` 顶部与 `docs/PLAN-V5-2026-12-09.md` §5。
 */
const led = createLedger(s, ME);
capture(s);
const cap = START + window;
let meTurnIdx = 0;
let bookWarned = false;
while (!s.winner && s.turn < cap) {
  const who = s.current;
  const before = s.turn;
  if (book && who === ME) {
    const acts = book.turns?.[meTurnIdx] ?? [];
    /*
     * 答案用完了：后面全是我方空转。
     *
     * 这个坑很隐蔽——2026-11-24 用户 S-012 的回放只录了 3 个回合（判据要 12 手），
     * 判分器照常算完，给出"我负、城归对方"，看起来像 AI 打不过，其实是**答案只有三分之一**。
     * 所以这里记一笔，跑完明确告诉人"后面是空转"。
     */
    if (meTurnIdx >= (book.turns?.length ?? 0) && acts.length === 0 && !bookWarned) {
      bookWarned = true;
      const covered = meTurnIdx; /* 已经用掉的回合数 */
      console.warn(
        `\n⚠️ 答案只覆盖 ${covered} 个回合（约 ${covered * 2} 手），这一手之后**我方全程空转**。` +
          `\n   判据要 ${window} 手。如果是导出早了，回放里后面的结果不作数。\n`,
      );
    }
    meTurnIdx += 1;
    s = answerTurn(s, acts);
  } else {
    s = aiTurn(s, who === ME ? meAi : foeAi);
  }
  capture(s);
  led.push(s, who);
  if (VERBOSE) {
    const st = record.get(s.turn)!;
    console.log(
      `T${String(s.turn).padStart(3)} ${who === ME ? '我' : '敌'} 走完 · ` +
        `金 ${st.gold[ME]}/${st.gold[FOE]} · 我城 ${st.meCities} · 我兵 ${st.count['me:total'] ?? 0}`,
    );
  }
  if (s.turn === before) break; // 保险：不该发生
}

/* ── 判 ─────────────────────────────────────────────────────── */
/**
 * 按兵种 id 查它属于哪一类（`economy` / `combat` / `builder`）。
 *
 * 为什么不用 `utype(s, id).category`：账本里的动作可能指向**这一局还没有**的兵种
 * （AI 想造但被拒了），而 `utype` 要的是一个真实局面。这里只查静态表就够了。
 * 查不到返回空串——判据据此当成"不是这一类"，不抛错。
 */
function categoryOfType(typeId: string): string {
  if (!typeId) return '';
  try {
    return utype(s0, typeId).category ?? '';
  } catch {
    return '';
  }
}

function evalOne(c: Criterion, st: Stat | undefined, fin: GameState): { ok: boolean | null; got: string } {
  if (!st) return { ok: null, got: '没有这一手的记录（判据写在了窗口外？）' };
  const cityOf = (id?: string) => (id ? st.city[id] : undefined);
  switch (c.kind) {
    case 'cityOwner': {
      const cv = cityOf(c.city);
      if (!cv) return { ok: false, got: `找不到城 ${c.city}` };
      const want = c.owner === 'me' ? ME : FOE;
      return { ok: cv.owner === want, got: `归属 ${cv.owner}` };
    }
    case 'cityHp': {
      const cv = cityOf(c.city);
      if (!cv) return { ok: false, got: `找不到城 ${c.city}` };
      const lowOk = c.min === undefined || cv.hp >= c.min;
      const highOk = c.max === undefined || cv.hp <= c.max;
      return { ok: lowOk && highOk, got: `血 ${cv.hp}` };
    }
    case 'cityDamaged': {
      const init = s0.cities.find((x) => x.id === c.city)?.hp;
      const low = st.cityMinHp[c.city ?? ''];
      if (init === undefined || low === undefined) return { ok: false, got: `找不到城 ${c.city}` };
      const hit = init - low;
      return { ok: c.min === undefined || hit >= c.min, got: `最多打掉 ${hit} 血` };
    }
    case 'cityEra': {
      const cv = cityOf(c.city);
      if (!cv) return { ok: false, got: `找不到城 ${c.city}` };
      /* min/max 都要支持：`mustNot` 里唯一能表达"不许升到 N 代"的就是 max（见 P-1-04） */
      const lowOk = c.min === undefined || cv.era >= c.min;
      const highOk = c.max === undefined || cv.era <= c.max;
      return { ok: lowOk && highOk, got: `时代 ${cv.era}` };
    }
    case 'unitCount': {
      /*
       * `side`（2026-11-25 加）：按**敌我**数人头，而不是按兵种。
       *
       * 为什么需要：`foeLost` 是全程累加量、`in` 对它无效（X-1-01 踩过），
       * 于是"N 手内把敌人打到只剩几个"没法表达。这里走 `st.count` 的按手快照，
       * 时间窗才有意义。
       */
      const key =
        c.side === 'foe' ? 'foe:total' : c.side === 'me' ? 'me:total' : c.type ? `type:${c.type}` : `cat:${c.category}`;
      const n = st.count[key] ?? 0;
      const lowOk = c.min === undefined || n >= c.min;
      const highOk = c.max === undefined || n <= c.max;
      return { ok: lowOk && highOk, got: `${key.split(':')[1]} ${n} 个` };
    }
    case 'batchCount': {
      /* 到第 `in` 手为止，这条线编过几批（"第一批打光、第二队有没有跟上"靠它数） */
      const n = st.batches;
      const lowOk = c.min === undefined || n >= c.min;
      const highOk = c.max === undefined || n <= c.max;
      return { ok: lowOk && highOk, got: `开过 ${n} 批` };
    }
    case 'unitsNear': {
      const countAt = (st2: Stat): number =>
        st2.mine.filter(
          (u) =>
            Math.abs(u.x - (c.x ?? 0)) + Math.abs(u.y - (c.y ?? 1)) <= (c.r ?? 1) &&
            (!c.category || u.category === c.category),
        ).length;
      /*
       * `ever: true` → 取**全程的最大值**，而不是"判据那一手此刻还活着几个"。
       *
       * 为什么要有这个：有些题量的是"敢不敢冲过去"，冲到之后被打死不算没冲。
       * 按当期存活算的版本会把"冲到 6 个、当场死 2 个"判成 4（S-011 就是这样）。
       * 默认仍是当期，别的题不受影响。
       */
      const n = c.ever ? Math.max(0, ...[...record.values()].map(countAt)) : countAt(st);
      return {
        ok: c.min === undefined || n >= c.min,
        got: `(${c.x},${c.y}) 半径 ${c.r} 内 ${n} 个${c.ever ? '（全程最多）' : ''}`,
      };
    }
    case 'blindAttacks': {
      /*
       * 我方对着看不见的目标开火、被引擎拒掉的累计次数。
       * `max: 0` = 一次都不许（有雾回归题的硬判据）。
       */
      const ok = c.max === undefined ? st.blindAttacks === 0 : st.blindAttacks <= c.max;
      return { ok, got: `视野外攻击被拒 ${st.blindAttacks} 次` };
    }
    case 'recruited': {
      /* "有没有把钱换成兵"。累加量，不受打死、也不被收入补回去影响。 */
      const n = st.recruited;
      return { ok: c.min === undefined || n >= c.min, got: `累计造兵 ${n}` };
    }
    case 'armyWorth': {
      const w = Math.round(st.armyWorth);
      const lowOk = c.min === undefined || w >= c.min;
      const highOk = c.max === undefined || w <= c.max;
      return { ok: lowOk && highOk, got: `部队战力 ${w}` };
    }
    case 'avgWorth': {
      /* 平均每个单位（含经济兵）的 worth：防"堆一堆便宜兵把总量刷上去" */
      const n = st.count['me:total'] ?? 0;
      const avg = n > 0 ? st.armyWorth / n : 0;
      const lowOk = c.min === undefined || avg >= c.min;
      const highOk = c.max === undefined || avg <= c.max;
      return { ok: lowOk && highOk, got: `平均战力 ${avg.toFixed(1)}（${n} 个）` };
    }
    case 'econYield': {
      /* 经济兵按脚下地形产金：伐木工森林 12 / 平原 3，牧民丘陵 8 / 森林 2，农民平原 7 / 森林 3。
       * 站对格子和站错差 3~4 倍，所以这条能干净地区分"有没有把经济兵摆对"。 */
      const y = st.econYield;
      return { ok: c.min === undefined || y >= c.min, got: `经济总产 ${y}` };
    }
    case 'unitsInZone': {
      /* 区域推进类判据："过河了没有""压到哪条线了"。比 unitsNear 好用，
       * 因为河/关隘是矩形，不是圆。 */
      const n = st.mine.filter(
        (u) =>
          u.x >= (c.x0 ?? 0) && u.x <= (c.x1 ?? 0) && u.y >= (c.y0 ?? 0) && u.y <= (c.y1 ?? 0) &&
          (!c.category || u.category === c.category),
      ).length;
      const lowOk = c.min === undefined || n >= c.min;
      const highOk = c.max === undefined || n <= c.max;
      return { ok: lowOk && highOk, got: `区域内 ${n} 个` };
    }
    case 'gold': {
      const g = st.gold[ME] ?? 0;
      const lowOk = c.min === undefined || g >= c.min;
      const highOk = c.max === undefined || g <= c.max;
      return { ok: lowOk && highOk, got: `${g} 金` };
    }
    case 'lostUnits':
      return { ok: c.max === undefined || lostMe <= c.max, got: `我损失 ${lostMe} 个` };
    case 'foeLost':
      return { ok: c.min === undefined || lostFoe >= c.min, got: `敌损失 ${lostFoe} 个` };
    case 'noCityLost':
      return { ok: st.meCities >= ME_CITIES0, got: `我城 ${st.meCities}/${ME_CITIES0}` };
    /*
     * 全程不丢城：不只是"最后还在"，而是**任何一帧都没少过**。
     *
     * 为什么需要：S-012 里 v4 的城被打成废墟又抢了回来，终点判定是绿的——
     * 但丢城那一刻等于产兵格和收入一起没了，这在人类对局里是要算账的失误。
     * 只看终点等于允许"先输后赢"。
     */
    case 'neverLostCity': {
      const low = Math.min(...[...record.values()].map((r) => r.meCities));
      return { ok: low >= ME_CITIES0, got: `最少时我城 ${low}/${ME_CITIES0}` };
    }
    case 'capturedCity':
      return { ok: st.meCities > ME_CITIES0, got: `我城 ${st.meCities}/${ME_CITIES0}` };
    case 'win': {
      /*
       * 判胜负，不判"城还在不在"。
       *
       * 为什么必须分开：废墟**仍挂在原主名下**（引擎的口径），所以"把城打塌"
       * 不等于消灭那一方。`foeCities` 只数活城，于是"打塌但没打死"会被判成绿——
       * 2026-11-23 的 S-002 就是这么把 v1 的一个未完成局判成通过的。
       */
      const w = fin.winner;
      return { ok: w === ME, got: w === null ? '未分胜负' : w === ME ? '我胜' : '我负' };
    }
    case 'foeCities': {
      // 「拿下」和「打塌」都算收尾：编成一条，免得"赢了却判红"（S-001 第一版就是这么翻的）
      const lowOk = c.min === undefined || st.foeCities >= c.min;
      const highOk = c.max === undefined || st.foeCities <= c.max;
      return { ok: lowOk && highOk, got: `敌城 ${st.foeCities}` };
    }
    /**
     * **战果判据**（阶段 8 第 3 步，2026-11-30 22:30）——用户 20:25 第 5 条"以战果为准"。
     *
     * 把`st`那一手我方还活着的战斗兵，和题目里写死的那队敌兵，丢进 `squadDuel` 打一场，
     * 看"剩下几个"。**判的不是身价、不是价格、也不是"打仗有没有发生"**——
     * 就是"这批兵碰上这队敌人，最后还站着几个"。
     *
     *   要求：`left >= min`（默认 0 = 只要赢）且 敌人全清。
     *
     * ⚠️ 敌人的兵种血量用**题目开局时的定义**（`s0.unitTypes`），不读走完之后的数——
     * 判据必须能被复现：同一份 `criteria.json` + 同一份 `snap.json` 只该有一个答案。
     *
     * ⚠️ 这是**上界**：`squadDuel` 算的是"双方贴住之后打几轮"，不含"走过去"。
     * 所以它适合回答"这批兵的成色够不够"，不适合回答"能不能按时赶到"。
     */
    case 'battleResult': {
      const foes = c.foes ?? [];
      if (foes.length === 0) return { ok: null, got: 'battleResult 少了 foes（要打的是一队什么兵）' };
      const types: string[] = [];
      for (const m of st.mine) if (m.category === 'combat') types.push(m.type);
      if (types.length === 0) return { ok: false, got: '这一手我方一个战斗兵都没有' };
      const d = squadDuel(st.source ?? s, types, foes, 12);
      const need = c.min ?? 0;
      const ok = d.foes <= 1e-6 && d.mine >= need;
      const mix = Object.entries(
        types.reduce<Record<string, number>>((o, t) => ({ ...o, [t]: (o[t] ?? 0) + 1 }), {}),
      )
        .map(([t, n]) => `${t}×${n}`)
        .join(' ');
      return {
        ok,
        got: `用 ${types.length} 个兵（${mix}）打 ${foes.length} 个 → 剩 ${d.mine.toFixed(2)} 个，敌剩 ${d.foes.toFixed(
          2,
        )}（${d.rounds} 轮）`,
      };
    }
    /**
     * **我方场上有没有某类兵**（阶段 8 第 3 步，2026-11-30）。
     *
     * 现在只用来表达一条：**不许有船**（`domain: 'water'`）。
     * 为什么它算"战果判据"而不是"限制打法"：船在这道题里是**废牌**——
     * 它占了产兵格和金币，却开不上岸、碰不到守城的那队兵。
     * 判"不许有船"等于判"这 4000 金没有换成一堆用不上的东西"。
     *
     * `min` / `max` 都可以给；`max: 0` = 一个都不许有。
     */
    case 'unitDomain': {
      const want = c.domain;
      if (!want) return { ok: null, got: 'unitDomain 少了 domain' };
      const n = st.mine.filter((m) => m.category === 'combat' && m.domain === want).length;
      const lowOk = c.min === undefined || n >= c.min;
      const highOk = c.max === undefined || n <= c.max;
      return { ok: lowOk && highOk, got: `${want} 类战斗兵 ${n} 个` };
    }
    /* ── V5-0 甲类判据：读"跨回合发生的事"，不是"第 N 手是什么样子" ──
     *
     * 下面这几条都读 `led`（逐手账本，`scripts/lib/ledger.ts`）。
     * 它们的共同点：**只靠一张快照写不出来**。这正是 v5 要解决的那类承诺。
     * `in` 对它们的意思是"到第 N 手为止"，不是"第 N 手那一刻"。
     */
    /**
     * **第 N 手之前，我方有 ≥ min 个人到过 (x,y) 半径 r 内。**
     *
     * 为什么不能用 `unitsNear` 代替：那条只数"第 N 手那一刻还活着几个"。
     * 兵冲到了、打完了、死回去了——`unitsNear` 读出来是 0，"有没有出门去打"读不出来。
     * `unitsNear` 的 `ever: true` 能补一半，但它记的是**每手快照的最大值**，
     * 回答不了"第几手到的"（判"该出门了"要的就是这个时间）。
     */
    case 'reachedBy': {
      const x = c.x ?? 0;
      const y = c.y ?? 1;
      const r = c.r ?? 1;
      const before = c.in;
      /* 到过的人：谁的 reach 记录在 before 之前 */
      const hit = [...led.ledger.facts.birth.keys()].filter((uid) => {
        const b = led.ledger.facts.birth.get(uid);
        if (!b || b.by !== ME) return false;
        const at = led.reachOf(uid, x, y, r);
        return !!at && at.step <= before;
      });
      const firstStep = Math.min(...hit.map((uid) => led.reachOf(uid, x, y, r)!.step), Infinity);
      const n = hit.length;
      return {
        ok: c.min === undefined || n >= c.min,
        got:
          n === 0
            ? `到第 ${before} 手 (${x},${y}) 半径 ${r} 内一个我方兵都没到过`
            : `到第 ${before} 手 ${n} 个兵到过 (${x},${y}) 半径 ${r}（第一次在第 ${firstStep} 手）`,
      };
    }
    /**
     * **第 N 手之前，第一个人到 (x,y) 半径 r 内不晚于第 `by` 手。**
     *
     * 这是"该出门了"最直接的判据：不问买了什么兵，只问"出门了没有、几步出的门"。
     * `by` 缺省 = `in`。
     */
    case 'reachedWithin': {
      const x = c.x ?? 0;
      const y = c.y ?? 1;
      const r = c.r ?? 1;
      const by = c.by ?? c.in;
      let best = Infinity;
      for (const [uid, b] of led.ledger.facts.birth) {
        if (b.by !== ME) continue;
        const at = led.reachOf(uid, x, y, r);
        if (at && at.step < best) best = at.step;
      }
      const ok = best <= by;
      return {
        ok,
        got: best === Infinity ? `第 ${by} 手之前没有人到过 (${x},${y})` : `第 ${best} 手第一次到 (${x},${y})（要求 ≤ ${by}）`,
      };
    }
    /**
     * **我方的兵累计"造了几个"按手分窗口数**：第 `from` 手到第 `in` 手之间造了几个。
     *
     * 和 `recruited`（全程累加）的区别：这条能问"**后半段**还在不在造"。
     * 用户点名的"一边发展一边打"，判的就是"打起来之后经济兵还在不在造"。
     */
    case 'recruitedBetween': {
      const from = c.from ?? 0;
      const to = c.in;
      const types = led.ledger.actions.filter(
        (a) =>
          a.ok &&
          a.type === 'RECRUIT' &&
          a.who === ME &&
          a.step > from &&
          a.step <= to &&
          (!c.category || (c.category && categoryOfType(a.detail.unitType ?? '') === c.category)),
      );
      const n = types.length;
      return { ok: c.min === undefined || n >= c.min, got: `第 ${from}~${to} 手造了 ${n} 个` };
    }
    /**
     * **每一段窗口里都至少造了 `min` 个某类兵**（防"开头造一阵、后面饿死"）。
     *
     * `every`: [3, 6] = 每 3 手一段，每段至少 `min` 个。这是"没停过"的可数写法，
     * 也是"一边打一边造经济"唯一的判据——只看总量会被开头那一段刷过去。
     */
    case 'recruitedEvery': {
      const every = c.every ?? 5;
      const need = c.min ?? 1;
      const cat = c.category;
      if (!cat) return { ok: null, got: 'recruitedEvery 必须写 category' };
      const segs: Array<{ from: number; to: number; n: number }> = [];
      for (let from = 0; from < c.in; from += every) {
        const to = Math.min(c.in, from + every);
        const n = led.ledger.actions.filter(
          (a) =>
            a.ok && a.type === 'RECRUIT' && a.who === ME && a.step > from && a.step <= to &&
            categoryOfType(a.detail.unitType ?? '') === cat,
        ).length;
        segs.push({ from, to, n });
      }
      const bad = segs.filter((x) => x.n < need);
      return {
        ok: bad.length === 0,
        got: segs.map((x) => `${x.from + 1}~${x.to}:${x.n}`).join(' ') + (bad.length ? `（${bad.length} 段不够 ${need}）` : ''),
      };
    }
    default:
      return { ok: null, got: `不认识的判据 ${c.kind}` };
  }
}

/**
 * 取"第 N 手那一刻的记录"。局面可能在 N 之前就分胜负（提前打赢是好结果），
 * 那时候没有第 N 手的记录——退到**最后一次记录**才是对的，否则"赢太快"会被判成失败。
 */
const statAt = (turn: number): Stat | undefined => {
  let best: Stat | undefined;
  for (const [t, st] of record) if (t <= turn && (!best || t > best.turn)) best = st;
  return best;
};

const rows: Array<{ c: Criterion; mustNot: boolean; ok: boolean | null; got: string }> = [];
for (const c of must) rows.push({ c, mustNot: false, ...evalOne(c, statAt(START + c.in), s) });
for (const c of mustNot) rows.push({ c, mustNot: true, ...evalOne(c, statAt(START + c.in), s) });
/* soft 只进报表，不进结论——见 README「判据不许写成必须走这一步」 */
const softRows = soft.map((c) => ({ c, ...evalOne(c, statAt(START + c.in), s) }));

/* `ok` 在两种判据里语义一致：true = 这条要求满足了（must 是"做到"，mustNot 是"没犯"） */
const pass = rows.every((r) => r.ok === true);

const who = book ? `人手答案` : ME_AI;
console.log(`\n=== ${EXAM} · 答题者 ${who}（对手 ${FOE_AI}）· 跑 ${window} 手 ===`);
console.log(`出题局面：第 ${START} 手 · 我城 ${ME_CITIES0} 座 · 兵 ${s0.units.filter((u) => u.owner === ME).length} 个`);
/*
 * **可见性**（2026-11-27）：这题只有站对了视觉条件，读数才可解释。
 * 口径和 v4 的判断同一处（`visibilityLabel`），不在脚本里另算一份。
 */
{
  const { visibilityLabel } = (await import('../src/core/v4/ai-v4.ts')) as {
    visibilityLabel: (x: GameState) => string;
  };
  console.log(`可见性：${visibilityLabel(s0)}`);
}
console.log(`跑完：${s.winner ? `${s.winner === ME ? '我胜' : '我负'}` : '未分胜负'}（第 ${s.turn} 手）· 种子 ${s0.seed}`);
console.log('');
for (const r of rows) {
  const mark = r.ok === null ? '？' : r.ok ? '✅' : '❌';
  const tag = r.mustNot ? '不许' : '必须';
  console.log(`  ${mark} [第 ${r.c.in} 手 · ${tag}] ${r.c.kind} ${r.c.city ?? r.c.type ?? r.c.category ?? ''} → ${r.got}`);
  if (r.c.note) console.log(`      ${r.c.note}`);
}
if (softRows.length > 0) {
  console.log('');
  console.log('  只记录、不判（测试员点名的做法，不决定红绿）：');
  for (const r of softRows) {
    console.log(`    · ${r.c.kind} ${r.c.type ?? r.c.city ?? ''} → ${r.got}`);
  }
}
console.log(`\n结论：${pass ? '绿（这题过了）' : '红（这题没过）'}`);
if (criteria.from) console.log(`答案来源：${criteria.from}`);
console.log('');
console.log('提醒：红只说明"这个答题者没过"，不说明题好。题好不好看两件事——');
console.log('  ① 空壳必须红（否则题会白送）；② 人手答案必须绿（否则判据写错了）。');

process.exit(pass ? 0 : 1);
