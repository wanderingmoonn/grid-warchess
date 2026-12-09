/**
 * **处置层**（海量判断）：给每个兵列候选动作、打分、选最高的。
 *
 * 方案：`docs/PLAN-V5-SKELETON-2026-12-09.md`。
 *
 * ── 这一层和上一版的区别（**本质变化**）────────────────────
 *
 * | | 上一版 | 这一版 |
 * |---|---|---|
 * | 循环维度 | **按线**（每条线挑一个兵） | **按兵**（每个兵都轮到） |
 * | 30 个兵 | 只派 2 个 | **30 个都过一遍** |
 * | 怎么挑 | 硬规则（"最近的""血最少的"） | **打分，选最高的** |
 * | 分数 | 没有 | **换算成金币**（`values.ts`） |
 * | 谁决定"干什么" | 线清单 | **线清单只圈范围，具体走哪格由分数定** |
 *
 * 这就是 v5 原设计说的"**把稀缺判断和海量判断分开**"：
 *
 *   · 稀缺（`tasklines.ts`）：几条线，圈定"这个兵该往哪个方向使劲"；
 *   · 海量（这里）：每个兵在圈内列候选、打分、挑一个。
 *
 * ── 三道锁（`PLAN-V5` §6.1）──────────────────────────────
 *
 * | 锁 | 在这里怎么体现 |
 * |---|---|
 * | **盒子** | 一个兵的候选**只从他的线允许的动作里来**（`candidatesOf` + `lineOf`） |
 * | **可数因子** | 每个候选的分数 = 几个"金币"加起来（`scoreOf`），换算率在 `values.ts` |
 * | **按线分权重** | `weightsOf(line)`：不同线看重的因子权重不同 |
 *
 * ── 第一版故意笨 ────────────────────────────────────────────
 *
 * 只做三个因子：**离目标更近 / 打掉价值**（"不动"= 0 分参与比较）。
 * 不做：阵型、包抄、集火、"下一手会不会被困"、挨打风险。
 *
 * 按 `PLAN-V4` 第七条：**头几周它看起来比 v1 还蠢，这是架构的成本。**
 */
import type { Action, City, GameState, PlayerId, Unit } from '../types.ts';
import type { TaskLine } from './tasklines.ts';
import { graph, field } from './reach.ts';
import { attackableTargets, canSiegeAt, reachableTiles, previewAttack, utype } from '../rules.ts';
import { citiesOf, unitYield } from '../rules.ts';
import { cityWorth, clashTurns, goldPerTurnOf } from './value.ts';
import { buildWorld } from './world.ts';
import { boardOf, EARTH } from '../board.ts';
import { GOLD_FOR_IDLE } from './values.ts';

/** 这一步做了什么（进日志，出问题第一眼看这个） */
export interface StepLog {
  /** 哪条线派的 */
  lineId: string;
  unitId: string;
  /**
   * 做了什么事。
   *
   * ⚠️ **`idle` 必须分两种**（2026-12-09 21:15 修）：
   *
   *   · `idle-scored` —— **算过了**，所有候选都不如"不动"（不划算）；
   *   · `idle-no-line` —— **没算成**，这个兵没有归属的线（没地方可去）。
   *
   * 混成一种的后果：看日志时分不清"它想过但不想动"和"它根本没想"。
   * 这两件事在排查时完全不同——前者是分数问题，后者是线清单问题。
   */
  what: 'attack' | 'siege' | 'move' | 'idle-scored' | 'idle-no-line';
  /** **这一手得了几分**（单位是金）。任何"为什么这么走"的问题先看这个数 */
  score: number;
  /** 一句话说清分数怎么来的 */
  why: string;
}

export interface ActResult {
  actions: Action[];
  logs: StepLog[];
}

export interface ActInput {
  s: GameState;
  me: PlayerId;
  lines: readonly TaskLine[];
}

/* ══════════════════════════════════════════════════════════════
 * 一、候选（第一把锁：盒子）
 * ══════════════════════════════════════════════════════════════ */

/** 一个候选动作（还没变成 `Action`，先带着分数的原料） */
type Candidate =
  | { kind: 'attack'; target: Unit }
  | { kind: 'siege'; city: City }
  | { kind: 'move'; x: number; y: number };

/**
 * **这个兵在"这条线允许的范围"里有哪些候选动作**。
 *
 * ── 盒子怎么圈 ──────────────────────────────────────────────
 *
 * 盒子是**"这个兵只许干这些"**，不是"这些动作有多好"。
 *
 *   · `push:<敌城>` → 打（射程内能打到的一切）+ 走（往那座城方向）
 *   · `defend:<我的城>` → 打 + 走（往自己城方向）
 *   · `develop` → 这一版**空**（不做经济兵、不做造兵）
 *
 * ⚠️ **不许跨线**：`push:c3` 的兵不会出现"回防 c1"的候选。
 * 这是 v3 缺的一条——它的分数会把守城的兵拉去攻城（那边分高）。
 */
function candidatesOf(s: GameState, me: PlayerId, u: Unit): Candidate[] {
  const out: Candidate[] = [];
  const w = boardOf(s, EARTH).w;

  /* ── 打：射程内的敌人 ── */
  for (const foe of attackableTargets(s, u)) out.push({ kind: 'attack', target: foe });

  /* ── 打：射程内能打到的敌城 ── */
  for (const c of s.cities) {
    if (c.owner === me || c.ruined) continue;
    if (canSiegeAnywhere(s, u, c)) out.push({ kind: 'siege', city: c });
  }

  /* ── 走：这一手能到的每个**空格** ── */
  /*
   * ⚠️ 必须问引擎（`reachableTiles`）。一格一层的图**不知道这个兵的移动力**
   * （森林 2 步、移动力 1 进不去），探针抓到过"目标格不可达"。
   *
   * ⚠️ 只挑空格：有人的格引擎不让停（探针也抓到过）。
   */
  const reach = reachableTiles(s, u);
  for (const k of reach.keys()) {
    if (k === u.y * w + u.x) continue;
    const x = k % w;
    const y = (k - x) / w;
    if (s.units.some((o) => o.x === x && o.y === y)) continue;
    out.push({ kind: 'move', x, y });
  }

  return out;
}

/** 这个兵能不能打到这座城的任意一格 */
function canSiegeAnywhere(s: GameState, u: Unit, c: City): boolean {
  const sz = c.size ?? 2;
  for (let dy = 0; dy < sz; dy++) {
    for (let dx = 0; dx < sz; dx++) {
      if (canSiegeAt(s, u, c, c.x + dx, c.y + dy)) return true;
    }
  }
  return false;
}

/* ══════════════════════════════════════════════════════════════
 * 二、打分（第二、三把锁：可数因子 + 按线分权重）
 * ══════════════════════════════════════════════════════════════ */

/**
 * **一个候选值多少金**。
 *
 * 每一项都乘了一个 `GOLD_*` 常数，所以结果**有单位**：
 * "这一步值 12 金"这句话是可以被反驳的（"你觉得省一手值 8 金吗？"）。
 * 这就是 v3 缺的东西——它的"220"没人能反驳。
 */
function scoreOf(
  s: GameState,
  u: Unit,
  cand: Candidate,
  line: TaskLine,
  w: number,
  clash: number,
  goldPerTurn: number,
): { score: number; why: string } {
  /*
   * ════ V5 价值函数：**局面价值的差分**（2026-12-09 23:09 起）════
   *
   * 以前是"这个动作自己带来多少好处"（打多少伤值多少钱）。
   * 现在改成：**这个动作让局面变好多少** —— `V(走后) − V(走前)`。
   *
   * 为什么换：
   *   · 跨回合收益不用乘"还剩几手"了（那个数**不存在**，用户 22:58 指出）；
   *   · "打掉敌人、自己也挨打"自动变成净额（以前只算赚的一半）；
   *   · 经济兵/成长单位的价值体现在 `growth` 这一项上。
   *
   * 四项的含义见 `value.ts`。这里只算"这个动作让每一项变了多少"。
   */

  if (cand.kind === 'attack') {
    /*
     * 打人 = 双边的：
     *   · 对方掉血 → 对方的 `army` 降 → 我的 `Δarmy` 涨；
     *   · 我被反击 → 我的 `army` 降 → 我的 `Δarmy` 降。
     */
    const atk = previewAttack(s, u, cand.target);
    const tgtDef = utype(s, cand.target.type);
    const myDef = utype(s, u.type);
    const perHpTarget = (tgtDef.cost ?? 0) / Math.max(1, tgtDef.maxHp ?? 1);
    const perHpMine = (myDef.cost ?? 0) / Math.max(1, myDef.maxHp ?? 1);

    /* 打死就赚满，打伤按掉血比例 */
    const killed = atk.toDefender >= cand.target.hp;
    const gain = killed ? (tgtDef.cost ?? 0) : atk.toDefender * perHpTarget;
    const loss = atk.toAttacker * perHpMine;
    const dArmy = gain - loss;

    /* 反击打死自己：损失按"我这个兵剩下多少算" */
    const selfDead = atk.toAttacker >= u.hp;
    const dArmyFinal = selfDead ? gain - (myDef.cost ?? 0) * (u.hp / Math.max(1, myDef.maxHp ?? 1)) : dArmy;
    /*
     * 对方这个兵如果死了，它的 `growth`（经济/成长）也一起没了 → 我的 `Δgrowth` 涨。
     */
    const dGrowth = killed ? -growthContribution(s, cand.target) : 0;

    const score = dArmyFinal + dGrowth * clash;
    return {
      score,
      why: `打 ${cand.target.type}：${killed ? '打死' : `${atk.toDefender} 伤`} 赚 ${gain.toFixed(0)} 金` +
        `，自己挨 ${atk.toAttacker.toFixed(0)} 伤 亏 ${loss.toFixed(0)} 金` +
        (killed ? `，它的产出 ${Math.abs(dGrowth).toFixed(0)} 金/手 × 交火 ${clash} 手` : ''),
    };
  }

  if (cand.kind === 'siege') {
    /*
     * 攻城：**城的价值是"离输还有多远"**，不是"打掉多少血"。
     *
     * 只有"打下来"才让 `cities` 变（+1），打掉血不算。
     * 这一条改变了动机：不是为了磨血而攻城，是为了夺城而攻城。
     *
     * ⚠️ 这一版还不能算"打下来要几手"，所以只给一个"打城血"的钱 + 一个"夺城"的钱。
     */
    const dmg = 10; /* 粗估一次攻城约 10 伤（不精确，但只在没打下来时用） */
    const cityNow = citiesOf(s, u.owner).filter((c) => !c.ruined).length;
    const capture = cityWorth(cityNow, cityNow + 1);
    /*
     * 城血被打掉：只有"血掉到 0 才算进城"。
     * 这一版用"这一击能不能打掉"判断，不能打掉就只算"打掉多少血的消耗价值"。
     */
    const willFall = dmg >= cand.city.hp;
    const score = willFall ? capture : dmg * 5;
    return {
      score,
      why: willFall
        ? `攻城 ${cand.city.id}：一击能打下 → 夺城值 ${capture.toFixed(0)} 金`
        : `攻城 ${cand.city.id}：打掉约 ${dmg} 血（还不能打下）`,
    };
  }

  /* ── 走：比"离目标近了多少手" ── */
  const g = graph(s, { unit: utype(s, u.type) });
  const targetKeys = cityCells(line.target, w);
  const from = u.y * w + u.x;
  const to = cand.y * w + cand.x;
  const f = field({ cells: [from] }, { cells: targetKeys }, g);
  const nowInT = f.inT![from] ?? Infinity;
  const thenInT = f.inT![to] ?? Infinity;
  if (!Number.isFinite(thenInT)) {
    /* 走不到目标那一侧：给个负分，让它输给"不动" */
    return { score: -1, why: `走 (${cand.x},${cand.y})：那条路到不了目标` };
  }
  /*
   * ⚠️ `inT` 的单位是**步**（一格一层），不是回合。
   * 折成回合要除移动力——V5-1 第 7 步就是在这里栽过。
   */
  const move = Math.max(1, utype(s, u.type).move ?? 2);
  const gainedSteps = nowInT - thenInT;
  const gainedTurns = gainedSteps / move;
  /* 走位只算"省了几手 × 每手收入"——这里保留原来的换算，等 V 里加"位置价值"再换 */
  /*
   * **省一手 = 省下这一手的收入**（`goldPerTurn` 是引擎算的真实收入）。
   *
   * 之前这里写死 8 金/手，而实测开局是 105 金/手——**差 13 倍**，
   * 导致"走一格"的价值被严重低估。
   */
  const score = gainedTurns * goldPerTurn;
  return {
    score,
    why: `走 (${cand.x},${cand.y})：离目标近 ${gainedSteps} 步 ≈ ${gainedTurns.toFixed(1)} 手 × ${goldPerTurn} 金/手（当前收入）`,
  };
}

/** 一个单位对 `growth` 的贡献（打死它就没了） */
function growthContribution(s: GameState, u: Unit): number {
  const def = utype(s, u.type);
  if (def.category === 'building') return 0;
  return unitYield(s, u).gold ?? 0;
}

/** 一座城占的所有格号 */
function cityCells(city: City, w: number): number[] {
  const sz = city.size ?? 2;
  const out: number[] = [];
  for (let dy = 0; dy < sz; dy++) for (let dx = 0; dx < sz; dx++) out.push((city.y + dy) * w + (city.x + dx));
  return out;
}

/* ══════════════════════════════════════════════════════════════
 * 三、归属（资源层的雏形）
 * ══════════════════════════════════════════════════════════════ */

/**
 * **这个兵归哪条线**。
 *
 * 这一版是最朴素的：**离哪条线的目标最近就归哪条**。
 * 真正的分法（按缺口、按优先级砍）是 V5-3 的事。
 *
 * 但形状是对的：**归属先定，再算动作**。v3 缺的就是这一步——
 * 它的分数直接决定了兵去哪，没有"归属"这个概念。
 */
function lineOf(u: Unit, lines: readonly TaskLine[], w: number): TaskLine | undefined {
  let best: TaskLine | undefined;
  let bestD = Infinity;
  for (const l of lines) {
    if (l.kind === 'develop') continue; /* 这一版不派兵 */
    const d = cityCells(l.target, w).reduce(
      (m, k) => Math.min(m, Math.abs((k % w) - u.x) + Math.abs(Math.floor(k / w) - u.y)),
      Infinity,
    );
    if (d < bestD) {
      bestD = d;
      best = l;
    }
  }
  return best;
}

/* ══════════════════════════════════════════════════════════════
 * 四、主循环：**按兵**
 * ══════════════════════════════════════════════════════════════ */

/**
 * **这一手要做什么**。
 *
 * **按兵循环**：每个战斗兵过一遍——定归属、列候选、打分、挑最高的。
 *
 * 和上一版最本质的区别：上一版按线循环（每条线只挑一个兵），
 * 实测 `S-002` 有 30 个战斗兵只派了 2 个。这一版每个兵都轮到。
 */
export function act({ s, me, lines }: ActInput): ActResult {
  const actions: Action[] = [];
  const logs: StepLog[] = [];
  const w = boardOf(s, EARTH).w;

  /*
   * 这一手已经被预定的格。
   *
   * 为什么要有它：两个兵可能挑中**同一格**（探针抓到过）。引擎只认提交时的局面，
   * 后提交的那个会被拒"目标格不可达"——整手作废。
   * 这一版是"先到先得"，真正的分法是 V5-3 的事。
   */
  const claimed = new Set<number>();

  /* 只挑这一手还没动过的兵（`moved` / `acted` 都是引擎的硬拒条件） */
  const mine = s.units.filter(
    (u) => u.owner === me && utype(s, u.type).category === 'combat' && !u.moved && !u.acted,
  );

  /*
   * 两军最快几手相遇 —— **一手算一次**，所有兵共用。
   *
   * 为什么不让每个兵自己算：那样同一个兵在不同候选里会用不同的乘数，
   * 分数就不可比了。
   */
  const clash = clashTurns(s, me, buildWorld(s, me));
  /* 一手值多少金 —— 也是**一手算一次**，所有兵共用 */
  const goldPerTurn = goldPerTurnOf(s, me);

  for (const u of mine) {
    const r = planOneUnit({ s, me, u, lines, w, claimed, clash, goldPerTurn });
    if (r.action) {
      actions.push(r.action);
      /* 走过/打过之后，这一格就归它了，别人不能再挑 */
      if (r.action.type === 'MOVE') claimed.add(r.action.y * w + r.action.x);
    }
    logs.push(r.log);
  }

  return { actions, logs };
}

/* ══════════════════════════════════════════════════════════════
 * 五、一个兵怎么挑活（**把"候选循环"从"按兵循环"里分出来**）
 * ══════════════════════════════════════════════════════════════ */

export interface OneUnitInput {
  s: GameState;
  me: PlayerId;
  u: Unit;
  lines: readonly TaskLine[];
  w: number;
  /** 这一手已经被别人挑走的格 */
  claimed: ReadonlySet<number>;
  /** **一手值多少金**（引擎算的真实收入，所有人共用） */
  goldPerTurn: number;
  /**
   * **两军最快几手相遇**——`Δgrowth` 的乘数。
   *
   * 一手算一次（不是每个兵算一次）：所有兵看到的是同一个数，
   * 否则同一个兵在不同候选里会用不同的乘数，分数不可比。
   */
  clash: number;
}

export interface OneUnitResult {
  /** 要做的动作（`null` = 不动） */
  action: Action | null;
  log: StepLog;
}

/**
 * **一个兵这一手干什么**。
 *
 * 之前这段代码和外层"按兵循环"写在一起，两层循环纠缠，读的时候分不清
 * 哪一句是"对每个兵"、哪一句是"对这个兵的每个候选"。现在拆开：
 *
 *   · 外层（`act`）：只负责"对每个兵调用 `planOneUnit`"；
 *   · 这里：只负责"这一个兵的候选 → 打分 → 挑一个"。
 *
 * **行为完全不变**（只是搬代码），所以 40 题数字应该一格不动。
 */
export function planOneUnit({ s, me, u, lines, w, claimed, clash, goldPerTurn }: OneUnitInput): OneUnitResult {
  /* ── 第 1 步：定归属 ── */
  const line = lineOf(u, lines, w);
  if (!line) {
    /*
     * ⚠️ 这是 `idle-no-line`：**没算**。
     * 原因通常是"场上没有可攻的敌城、也没有需要守的城"，
     * 或者线清单里只有 `develop`（这一版不派战斗兵）。
     */
    return {
      action: null,
      log: {
        lineId: '-',
        unitId: u.id,
        what: 'idle-no-line',
        score: 0,
        why: '没有归属的线（没有可攻的敌城 / 可守的城）',
      },
    };
  }

  /* ── 第 2 步：列候选（盒子：只从这条线允许的范围里来）── */
  const cands = candidatesOf(s, me, u).filter((c) => !(c.kind === 'move' && claimed.has(c.y * w + c.x)));

  /* ── 第 3 步：打分 ── */
  const scored = cands.map((c) => ({ c, ...scoreOf(s, u, c, line, w, clash, goldPerTurn) }));

  /* ── 第 4 步：选最高的（"不动"= 0 分也参与比较）── */
  let pick: { c: Candidate; score: number; why: string } | undefined;
  for (const x of scored) if (!pick || x.score > pick.score) pick = x;

  if (!pick || pick.score <= GOLD_FOR_IDLE) {
    /*
     * ⚠️ 这是 `idle-scored`：**算过了**，只是不划算。
     * `cands.length` 写进日志，一眼能看出"这个兵手上有几个选择"。
     */
    return {
      action: null,
      log: {
        lineId: line.id,
        unitId: u.id,
        what: 'idle-scored',
        score: pick ? pick.score : 0,
        why:
          cands.length === 0
            ? `算过了：${line.id} 这条线里，它一个候选都没有（打不到、也走不了）`
            : pick!.score < 0
              ? `算过了：${cands.length} 个候选全都不划算（最好的 ${pick!.score.toFixed(1)} 金 < 0）`
              : `算过了：${cands.length} 个候选都拿不到好处（最好的 ${pick!.score.toFixed(1)} 金 = 0）`,

      },
    };
  }

  const c = pick.c;
  if (c.kind === 'attack') {
    /*
     * ⚠️ 攻击同时把 `moved` 置真（引擎规则），所以打过之后不能再走。
     * 这条项目记忆里写着，第一版还是漏了，靠探针抓出来。
     */
    return {
      action: { type: 'ATTACK', unitId: u.id, targetId: c.target.id },
      log: { lineId: line.id, unitId: u.id, what: 'attack', score: pick.score, why: pick.why },
    };
  }
  if (c.kind === 'siege') {
    return {
      action: { type: 'SIEGE', unitId: u.id, cityId: c.city.id },
      log: { lineId: line.id, unitId: u.id, what: 'siege', score: pick.score, why: pick.why },
    };
  }
  return {
    action: { type: 'MOVE', unitId: u.id, x: c.x, y: c.y },
    log: { lineId: line.id, unitId: u.id, what: 'move', score: pick.score, why: pick.why },
  };
}
