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
import { GOLD_FOR_IDLE, GOLD_PER_SIEGE_SEAT, GOLD_PER_FINISH, KILL_TOPS_ALL } from './values.ts';
import { tradeBonus, killsTarget } from './trade.ts';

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

    /*
     * **残血优先** = "这一下打掉它多少比例的剩余血" × 一个身价尺度。
     *
     * 为什么用比例不用绝对值：一样是 16 伤，打 20 血的兵它是"去掉八成"，
     * 打 40 血的兵只是"去掉四成"——前者的收人概率高得多。
     * 为什么乘 `tgtDef.cost`：比例本身是 0~1 的数，乘上身价才和其它项同一个单位（金）。
     */
    /* `killsTarget` 只用于确认"这一下真能收掉"时给满额（和 `killed` 同一处判定，避免两套口径打架） */
    const hitRatio =
      (killsTarget(s, u, cand.target) ? 1 : Math.min(atk.toDefender, cand.target.hp) / Math.max(1, cand.target.hp));
    const finishBonus = hitRatio * (tgtDef.cost ?? 0) * GOLD_PER_FINISH;
    const trade = tradeBonus(s, u, cand.target);
    /*
     * ════ **能收掉就压倒一切**（2026-12-11 21:48，治 `X-1-01`/`X-1-02`）════
     *
     * 两条弯路都试过了：单加"残血优先"（`GOLD_PER_FINISH`）能让人**先打**残血的，
     * 但压不住"两个人各打各的"——因为那两个残血目标的分数**本来就差不多**，
     * 谁先去打谁，是撞格先到先得（`claimed`）决定的。
     *
     * 原来"打死"和"打伤"只差一个 `dGrowth`（尸体的产出），对大多数兵是 0，
     * 所以"打得死"和"打不死"的分数几乎一样。但这两件事在**能不能收人**上是天壤之别：
     * 收掉一个，对方下一回合就少一个人开火。这个差**不是可数的金币**，是结构差。
     *
     * 所以：**这一下真能收掉 → 分数直接加一个固定的大数**（不是乘、不是权重），
     * 让它必然盖过任何"打伤"。`KILL_TOPS_ALL`。
     *
     * ⚠️ 这不是"没优势就不打"，也不是把"集火"写死：它只说"能收人，就先收"。
     * 收不了的情况下，"打谁"仍然由残血优先 + 势头 + 账面净值一起说。
     */
    const canKill = killsTarget(s, u, cand.target);
    const score = dArmyFinal + dGrowth * clash + trade + finishBonus + (canKill ? KILL_TOPS_ALL : 0);
    return {
      score,
      why: `打 ${cand.target.type}：${killed ? '打死' : `${atk.toDefender} 伤`} 赚 ${gain.toFixed(0)} 金` +
        `，自己挨 ${atk.toAttacker.toFixed(0)} 伤 亏 ${loss.toFixed(0)} 金` +
        (killed ? `，它的产出 ${Math.abs(dGrowth).toFixed(0)} 金/手 × 交火 ${clash} 手` : '') +
        `，残血优先 ${finishBonus >= 0 ? '+' : ''}${finishBonus.toFixed(1)} 金` +
        `，这一回合换得${trade >= 0 ? '划算' : '吃亏'} ${trade >= 0 ? '+' : ''}${trade.toFixed(1)} 金` +
        (canKill ? `，**这一下能收掉** +${KILL_TOPS_ALL}` : ''),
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
  /*
   * 走位分数 = **目标项的差分 + 攻城位的差分**。
   *
   * 目标是自家城时只有第一项 → 所有兵被拉回家门口（`I-1-01` 摆题时实测：
   * 敌城只剩 30 血、4 个兵都在它 8 格内，没人出门）。第二项就是给这件事的：
   * **从"打得到敌城"的格子上挪走，要扣掉一个攻城位**（`GOLD_PER_SIEGE_SEAT`）。
   *
   * 两个差分**用同一个换算**（每手收入），所以可以直接相加；
   * 单位还是金，仍然可以被反驳。
   */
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
  /*
   * **"这一格打不打得到敌城"问引擎**（`canSiegeAt`），不自己算步数。
   *
   * 自己算会漏掉地形/视野/射程的例外——项目规矩：能不能打着，问引擎。
   * 代价是对每个候选都要问一次引擎，但候选本来就只有十几个（移动力 2 的空格），
   * 而且它只是纯几何判定，没有状态修改。
   */
  const foeCities = s.cities.filter((c) => c.owner !== u.owner && !c.ruined);
  /*
   * **这一格离"能攻城"还差几步**（0 = 站上去就打得到）。
   *
   * 为什么不能只判"是不是攻城位"：真正该出门的时候，兵多半还差好几步才走得到
   * 攻城位（`I-1-01` 实测：离敌城 8 格，移动力 2，这一步**一个**攻城位都够不着）。
   * 只给个 0/1 的布尔值，那个差数就消失了——兵永远往家走。
   * 用步数，"还差几步"就是可数的：每接近 1 步 = 少了 `1 / 移动力` 手。
   */
  const seatSteps = (cell: number): number => {
    let best = Infinity;
    for (const c of foeCities) {
      const h = field({ cells: [cell] }, { cells: cityCells(c, w) }, g);
      const raw = h.inT![cell] ?? Infinity;
      /*
       * ⚠️ 多减 1：**离城的"步数"是走到城格上的步数，而攻城要站在相邻格**。
       * 射程 1 的兵，走到城格要 k 步，实际站到能打的格子上是 k−1 步；
       * 射程 2 的再远一格——所以统一按 `k − 射程` 算。
       */
      const dist = raw - (utype(s, u.type).range ?? 1);
      if (Number.isFinite(dist) && dist >= 0 && dist < best) best = dist;
    }
    return best;
  };
  const seatNow = seatSteps(from);
  const seatThen = seatSteps(to);
  const seatDelta =
    (Number.isFinite(seatNow) && Number.isFinite(seatThen) ? (seatNow - seatThen) / move : 0) *
    goldPerTurn *
    GOLD_PER_SIEGE_SEAT;
  const score = gainedTurns * goldPerTurn + seatDelta;
  return {
    score,
    why:
      `走 (${cand.x},${cand.y})：离目标近 ${gainedSteps} 步 ≈ ${gainedTurns.toFixed(1)} 手 × ${goldPerTurn} 金/手（当前收入）` +
      (seatDelta !== 0
        ? `；离敌城攻城位 ${seatNow === 0 ? '（已在）' : seatNow}→${seatThen === Infinity ? '∞' : seatThen} 步 ${seatDelta > 0 ? '+' : ''}${seatDelta.toFixed(0)} 金`
        : ''),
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

  /*
   * **"主力"这条线：攻主城的那条 `push`**（2026-12-10 摆 `I-1-01` 时补的）。
   *
   * ── 它补的是什么洞 ──────────────────────────────────────────
   *
   * 归属是"离哪条线的目标最近就归哪条"，而守城的兵**本来就在自己城下**
   * （距离 0~2），离敌城却有十几格。于是新造的兵一个接一个全被吸到守城线上，
   * 结果 `I-1-01` 实测：**4 个兵全归守城，只有 1 个归攻城**，
   * 即使敌城只剩 30 血、敌人已经被打残，也没人会出门补第二刀。
   *
   * ── 为什么"主城 = 最近的敌城" ────────────────────────────────
   *
   * 多座敌城时按距离挑最近的那座当主攻方向。这是**就近原则**，
   * 不是最优；"该打哪座"要等资源层（V5-3）算完才有答案。
   *
   * ── 只影响"归到哪条线"，不改任何打分 ─────────────────────────
   *
   * 它只是**给了这些兵一条能出门的线**；出门值不值，仍然由 `scoreOf` 算。
   */
  const pushLines = lines.filter((l) => l.kind === 'push');
  const home = s.cities.find((c) => c.owner === me && !c.ruined);
  const distFromHome = (l: TaskLine): number =>
    cityCells(l.target, w).reduce(
      (m, k) =>
        Math.min(
          m,
          Math.abs((k % w) - (home?.x ?? 0)) + Math.abs(Math.floor(k / w) - (home?.y ?? 0)),
        ),
      Infinity,
    );
  const mainFront = pushLines.reduce<TaskLine | undefined>(
    (best, l) => (!best || distFromHome(l) < distFromHome(best) ? l : best),
    undefined,
  );

  for (const u of mine) {
    const r = planOneUnit({ s, me, u, lines, w, claimed, clash, goldPerTurn, mainFront });
    if (r.action) {
      actions.push(r.action);
      /* 走过/打过之后，这一格就归它了，别人不能再挑 */
      if (r.action.type === 'MOVE') claimed.add(r.action.y * w + r.action.x);
    }
    logs.push(r.log);
  }

  /*
   * ════ **接力：这两个人一起打死，才算打死**（2026-12-11 21:48）════
   *
   * 用户 21:48 的硬约束是"**不能因为没有优势就不打**"，另一层意思是
   * "**不能因为一个人打不死就不打**"。`X-1-01` 那道题的答案就是这个：
   * 两个弩兵各 16 伤，一个残血兵 30 血——**单看谁都不够，合起来才够**。
   *
   * ── 为什么放到循环**之后**做，而不是在打分里 ──────────────────
   *
   * 打分是**一个人一个人**算的，看不到"别人这一手已经打了它"。要塞进打分，
   * 就得让每个兵知道别人打哪儿——那是把"多目标取舍"搬进处置层，
   * 而用户 15:44 明确说过**那是 AI 的事，不是尺子的事**。
   *
   * 所以这一层只做一件事：**几个攻击动作指着同一个目标、伤害加起来够它死 →
   * 让他们都打它。** 不改任何人的分数，只改目标。
   *
   * ⚠️ 只在"合起来能收掉"时触发；收不掉就各打各的（用户那条约束）。
   */
  for (const [unitId, targetId] of focusFireTargets(s, actions)) {
    const i = actions.findIndex((a) => a.type === 'ATTACK' && a.unitId === unitId);
    if (i < 0) continue;
    const a = actions[i]!;
    if (a.type === 'ATTACK' && a.targetId !== targetId) actions[i] = { ...a, targetId };
  }

  return { actions, logs };
}

/**
 * **谁该跟谁一起打同一个目标**（`unitId → targetId`）。
 *
 * 这个函数的全部判据只有一条：**几个人这一手打的血加起来 ≥ 目标的血**。
 * 没有任何权重、没有任何"该不该集火"的风格选择——那是 `PLAN-V5` 里
 * 留给 AI 的部分，不是尺子的部分。
 *
 * 返回空 Map = 这一手没有"合起来才够"的目标，照各打各的。
 *
 * ── 一个要注意的地方 ─────────────────────────────────────────
 *
 * `X-1-01`/`X-1-02` 里两个人**够不着同一个目标**（一个射程 3 只够到 20 血那个，
 * 另一个只够到 30 血那个）。这种情况**合不起来**，这里什么也不做——
 * 那不是这一层能解决的问题，属于"换位置"（走位）。
 * 真要收人，得先有人走一格；那是打分和 `claimed` 的事。
 */
function focusFireTargets(s: GameState, actions: readonly Action[]): Map<string, string> {
  const out = new Map<string, string>();
  const atks = actions.filter(
    (a): a is Extract<Action, { type: 'ATTACK' }> => a.type === 'ATTACK' && !!a.targetId,
  );
  if (atks.length < 2) return out;

  /* 按目标分组，看每个目标身上压着几发、一共能打掉多少 */
  const byTarget = new Map<string, Extract<Action, { type: 'ATTACK' }>[]>();
  for (const a of atks) {
    const list = byTarget.get(a.targetId) ?? [];
    list.push(a);
    byTarget.set(a.targetId, list);
  }

  for (const [targetId, list] of byTarget) {
    if (list.length < 2) continue;
    const target = s.units.find((u) => u.id === targetId);
    if (!target) continue;
    /* 一个人打一发：用引擎的预览算（减甲/破甲全在，不会和真实结算分叉） */
    let total = 0;
    const shooters: string[] = [];
    for (const a of list) {
      const u = s.units.find((x) => x.id === a.unitId);
      if (!u) continue;
      total += previewAttack(s, u, target).toDefender;
      shooters.push(u.id);
      if (total >= target.hp) break;
    }
    if (total < target.hp) continue; /* 合起来也打不死 → 不管 */
    for (const id of shooters) out.set(id, targetId);
  }
  return out;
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
   * **主力方向那条线**（最近的敌城那条 `push`）。见 `act` 里的说明。
   *
   * 给它的用途只有一个：守城线上的兵如果**已经站到攻城位**，
   * 就改归这条线——否则它们永远守在自己城下。
   */
  mainFront?: TaskLine;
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
export function planOneUnit({ s, me, u, lines, w, claimed, clash, goldPerTurn, mainFront }: OneUnitInput): OneUnitResult {
  /* ── 第 1 步：定归属 ── */
  let line = lineOf(u, lines, w);
  /*
   * **守城线上的兵，如果已经在敌城边上，就改归主力线**（2026-12-10 补）。
   *
   * 规则只有一条、只读几何：**这一手已经在能攻城的格子上**（`siegeSeats` 之内），
   * 那它对自家城没有贡献，对敌城有——送去攻城，别往家走。
   *
   * ⚠️ 这是"归属"层的修补，不是新打分；也不改"谁该守哪座城"（那是 V5-3）。
   */
  if (line && line.kind === 'defend' && mainFront) {
    const key = u.y * w + u.x;
    const g = graph(s, { unit: utype(s, u.type) });
    const foeReach = mainFront.target;
    const h = field({ cells: [key] }, { cells: cityCells(foeReach, w) }, g);
    const dist = (h.inT![key] ?? Infinity) - (utype(s, u.type).range ?? 1);
    if (Number.isFinite(dist) && dist <= 0) line = mainFront;
  }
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
