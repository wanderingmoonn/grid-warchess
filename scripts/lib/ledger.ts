/**
 * **逐手账本**（v5 阶段 0，2026-12-09）。
 *
 * ── 它解决什么问题 ────────────────────────────────────────────
 *
 * 判分器（`scripts/exam-grade.ts`）原来只有一张"第 N 手那一格"的快照表。
 * 于是判据只能写"到第 18 手时城血 ≥ 多少"——**"第 5 手出门、第 18 手打到城下"
 * 这种跨回合的事，写不出来也判不了**。
 *
 * v5 的全部价值在于"跨回合的承诺"（见 `docs/PLAN-V5-2026-12-09.md` §3）。
 * 要判承诺，第一件事是让判分器记得住**每一手都发生了什么**，而不只是最后一格长什么样。
 *
 * ── 它记什么（只记事实，不记判断）──────────────────────────────
 *
 *   ① 每一手的**动作**（谁、做了什么、成没成、被拒的理由）
 *   ② 每一手的**局面摘要**（城、兵、金、产出——判分器原来那张 `Stat` 就是这个）
 *   ③ 从 ①② 推出来的**可数的事**：
 *        · 一个兵是第几手造的、从哪座城出的（`birth`）
 *        · 它第几手开始离某座城 ≤ N 格（`reach`）
 *        · 一支"队"是第几手第一次凑够 N 个人、第几手被打散（`band`）
 *        · 我方的兵总共"出战"了几次（`away`）——用来区分"出门了"和"还在家"
 *
 * ── 三条纪律（别破坏它，破坏了就退化成原来那张快照表）────────
 *
 * 1. **存快照，不存指针。** `Stat.source` 原来存的是 `GameState` 对象本身，
 *    而那个对象在下一手就被 `applyAction` 换掉了——判据那一刻读到的是**终局**。
 *    这里每一手都 `structuredClone` 一份，谁都改不动它。
 *    （代价是内存：24×24 长局 300 手约几十 MB，判分脚本里可以接受。
 *    不要把它用在对局循环里。）
 * 2. **只记事实。** 不在这里写"该不该""好不好"。判断归上层，
 *    账本写进判断就变成第二个答案（v3 的 `econUntil` 就是这么烂掉的）。
 * 3. **只在 scripts/ 里用。** 它 import 判分器要用的引擎函数，但不进游戏本体，
 *    也不进存档——它不是游戏状态的一部分。
 *
 * ── 一个坑：`turn` 不等于"手数" ────────────────────────────────
 *
 * `GameState.turn` 是**两方共用一个计数器**，A 走完是 1、B 走完还是 1（见引擎的回合推进）。
 * 所以账本里的 `step`（第几手 = 第几次 `push`）和 `turn` 不是一回事：
 * 判据写 "第 18 手" 指的是 `step`，而 `turn` 只用来对照回放。
 * 两者**都要记**，别用其中一个推另一个。
 */

import type { Action, GameState, PlayerId } from '../../src/core/types.ts';
import { utype } from '../../src/core/rules.ts';

/** 一条动作记录 */
export interface LedgerAction {
  /** 第几手（从账本建立时数起，1 = 第一次 push） */
  step: number;
  /** 局面上的回合数（两方共用，用来对照回放） */
  turn: number;
  /** 谁走的 */
  who: PlayerId;
  /** 动作类型（`MOVE` / `ATTACK` / `RECRUIT` …） */
  type: Action['type'];
  /**
   * 动作的关键参数，只留判据用得上的那几个。
   *
   * 为什么不留整个 `Action`：`SET_ORDERS` 带着整条生产序列、`HERO_SKILL` 带输入字符串，
   * 原样存进去既占地方，又会让"这手做了什么"读起来全是噪音。
   * 需要细节时去 `raw` 拿（只有 `--ledger-raw` 才存）。
   */
  detail: {
    unitId?: string;
    /** 兵种（`RECRUIT` 造了什么 / `BUILD` 盖了什么） */
    unitType?: string;
    /** 目标格 */
    x?: number;
    y?: number;
    /** 目标单位 / 目标城 */
    targetId?: string;
    cityId?: string;
    /** 产兵源头（城或军营） */
    sourceId?: string;
  };
  /** 成没成。被拒的动作也记，因为"AI 想做什么"本身就是信息 */
  ok: boolean;
  /** 被拒的理由（引擎原文，不翻译） */
  reason?: string;
  /** 原始动作（仅 `raw: true` 时存） */
  raw?: Action;
}

/** 局面摘要：判分器的 `Stat` 从这里读，不再自己算一遍 */
export interface LedgerFrame {
  step: number;
  turn: number;
  /** 这一手是谁刚走完 */
  who: PlayerId;
  gold: Record<string, number>;
  /** 城：按 id */
  city: Record<string, { owner: PlayerId | null; hp: number; era: number; x: number; y: number; ruined: boolean }>;
  /** 我方每个单位这一刻的位置与血量（`key` = unitId） */
  units: Record<string, { owner: PlayerId; type: string; x: number; y: number; hp: number; maxHp: number }>;
  /**
   * 一份完整的局面快照。
   *
   * `structuredClone` 过的，随手改都改不到别人。**不要在这里省内存**——
   * 省下来就会退化成"读到终局"（这就是原来那个 bug）。
   */
  state: GameState;
}

/** 从账本里推出来的一件"可数的事" */
export interface LedgerFact {
  /** 一个兵是第几手造的（`step`），没被造出来的不在表里 */
  birth: Map<string, { step: number; turn: number; by: PlayerId; cityId?: string; type: string }>;
  /**
   * 每个兵第几手**第一次**离某个目标 ≤ N 格。
   *
   * `key` 是 `unitId@x,y@r`。查的时候用 `reachOf(unitId, x, y, r)`。
   */
  reach: Map<string, { step: number; turn: number }>;
  /**
   * 每座城的**血量单调下降段**：第几手开始掉、掉到多少、有没有被抢走。
   * `key` 是 cityId。
   */
  cityDrop: Record<string, Array<{ step: number; turn: number; hp: number; owner: PlayerId | null }>>;
}

export interface Ledger {
  me: PlayerId;
  /** 开始记的时候是哪一手（判据里的 "第 N 手" 相对它算） */
  startTurn: number;
  actions: LedgerAction[];
  frames: LedgerFrame[];
  facts: LedgerFact;
}

export interface LedgerOpts {
  /** 存不存原始动作（默认不存：占地方，判据也用不上） */
  raw?: boolean;
  /** 要不要每手都 clone 一份局面（默认要；关掉就退回旧行为，只在测内存时用） */
  keepState?: boolean;
}

const manhattan = (ax: number, ay: number, bx: number, by: number): number =>
  Math.abs(ax - bx) + Math.abs(ay - by);

/**
 * 单位 id 里的序号（`u12` → 12）。
 *
 * 为什么要它：引擎造兵时用 `u${s.nextUnitSeq++}`，所以**同一手新出现的单位里，
 * id 序号最小的是先造的**。账本靠这个把"这一手 RECRUIT 的动作顺序"和
 * "新出现的兵"对上（动作身上没有 id，见 `push` 的注释）。
 */
const seqOf = (id: string): number => {
  const n = Number(id.replace(/^u/, ''));
  return Number.isFinite(n) ? n : 0;
};

/**
 * "关心哪些格"——`reachOf` 只对登记过的目标算。
 *
 * 为什么不自己扫全图：一个兵每手要跟每一座城、每一个关卡比一次距离，
 * 24×24 长局 × 300 手 × 十几个目标是几百万次，判分脚本要跑几十局。
 * 登记之后只用算判据真正问的那几个。
 */
interface Watch {
  unitId: string;
  x: number;
  y: number;
  r: number;
  key: string;
}

/**
 * 建一本账。
 *
 * 一定要在最开始那格建（`createLedger(state, me)`），之后每一手走完调 `push`。
 * 中间建也允许，但"第几手造了谁"会从中间开始记——判据要跨整局的话必须从头建。
 */
export function createLedger(s0: GameState, me: PlayerId, opts: LedgerOpts = {}): LedgerHandle {
  const led: Ledger = {
    me,
    startTurn: s0.turn,
    actions: [],
    frames: [],
    facts: { birth: new Map(), reach: new Map(), cityDrop: {} },
  };
  let step = 0;
  let prev = cloneState(s0);

  /**
   * 每手的动作先攒着，等 `push` 时再并进账本。
   *
   * 为什么不在 `action()` 里直接改 `birth`：判据要"这一手造了谁"，
   * 而 `RECRUIT` 的动作在第 N 手发生、那个兵出现在同一手结束的局面里。
   * 两手之间对不上会读错一手，所以统一在 `push` 里对账。
   */
  let pending: LedgerAction[] = [];

  /**
   * 登记过的"关心这个兵什么时候到这个格附近"。
   *
   * `reachOf` 第一次被问某个 `(unitId, x, y, r)` 时**补算历史**（frames 里都有），
   * 之后的每一手就在 `push` 里顺手更新——这样判据可以随时问，不用预先声明。
   */
  const watches: Watch[] = [];
  const watched = new Set<string>();

  const reachKey = (unitId: string, x: number, y: number, r: number): string => `${unitId}@${x},${y}@${r}`;

  /** 从已有的 frames 补算某一条 watch 的历史（只记第一次） */
  const backfill = (w: Watch): void => {
    for (const f of led.frames) {
      const u = f.units[w.unitId];
      if (!u) continue;
      if (led.facts.reach.has(w.key)) break;
      if (manhattan(u.x, u.y, w.x, w.y) <= w.r) {
        led.facts.reach.set(w.key, { step: f.step, turn: f.turn });
        break;
      }
    }
  };

  /**
   * 每一手结束时，把所有 watch 更新一遍。
   *
   * `from`（上一手局面）用来排除"这一手才造出来的兵"——不对，
   * **新造的兵也在这一手结束时就站在那了**，所以不排除。这里只需要末帧。
   */
  const updateReach = (_from: GameState): void => {
    const f = led.frames[led.frames.length - 1];
    if (!f) return;
    for (const w of watches) {
      if (led.facts.reach.has(w.key)) continue;
      const u = f.units[w.unitId];
      if (!u) continue;
      if (manhattan(u.x, u.y, w.x, w.y) <= w.r) led.facts.reach.set(w.key, { step: f.step, turn: f.turn });
    }
  };

  /** 把一手的局面记进 frames，并从差分里更新 facts */
  const record = (s: GameState, who: PlayerId): void => {
    const frame: LedgerFrame = {
      step,
      turn: s.turn,
      who,
      gold: Object.fromEntries(Object.entries(s.players).map(([k, p]) => [k, p?.gold ?? 0])),
      city: {},
      units: {},
      state: s,
    };
    for (const c of s.cities) {
      frame.city[c.id] = {
        owner: c.owner,
        hp: c.hp,
        era: c.era,
        x: c.x,
        y: c.y,
        ruined: !!c.ruined,
      };
      /* 城血量往下走（或被易手）就记一笔——这两件事都只会发生一次方向 */
      const before = prev.cities.find((q) => q.id === c.id);
      const dropped = !before || c.hp < before.hp || c.owner !== before.owner;
      if (dropped) {
        (led.facts.cityDrop[c.id] ??= []).push({ step, turn: s.turn, hp: c.hp, owner: c.owner });
      }
    }
    for (const u of s.units) {
      const d = utype(s, u.type);
      frame.units[u.id] = {
        owner: u.owner,
        type: u.type,
        x: u.x,
        y: u.y,
        hp: u.hp,
        maxHp: d.maxHp ?? 1,
      };
    }
    led.frames.push(frame);
  };

  const handle: LedgerHandle = {
    get ledger() {
      return led;
    },
    get step() {
      return step;
    },
    /**
     * 记一手：调用方已经把 `s` 走完了。
     *
     * `who` 是"刚走完这一手的人"。
     *
     * ── 造兵怎么认（**别按动作里的 unitId 认，那是空的**）────────
     *
     * `RECRUIT` 动作里只有 `unitType`，新兵的 id 是引擎在 `applyAction` 里
     * 用 `u${s.nextUnitSeq++}` 现生成的（`rules.ts` 的 doRecruit）——动作身上根本没有它。
     * 所以只能对账：**这一手新出现的单位**就是这一手造出来的。
     * 顺序按引擎的产出顺序（同一个 `nextUnitSeq` 递增），所以"第几个 RECRUIT 对应第几个新兵"
     * 可以用数量对上：本手 RECRUIT 了 k 个，新出现了 k 个，按出现顺序配对。
     */
    push(s: GameState, who: PlayerId): void {
      step += 1;
      const before = prev;
      prev = cloneState(s);
      record(cloneState(s), who);

      const known = new Set(Object.keys(led.frames[led.frames.length - 2]?.units ?? {}));
      const fresh = s.units.filter((u) => !known.has(u.id));
      /* 本手成功的 RECRUIT，按发出顺序 */
      const recruits = pending.filter((a) => a.ok && a.type === 'RECRUIT');
      /*
       * 配对：新兵按 id 里的序号排（`u12` < `u13`），RECRUIT 按发出顺序。
       * 两边数量对不上（建筑产兵、扩展调用、引擎自己刷兵）时，多出来的新兵记成
       * "来路不明"而不是丢掉——丢掉了会让"造了几个"少算，判据就会误判。
       */
      const sorted = [...fresh].sort((a, b) => seqOf(a.id) - seqOf(b.id));
      for (let i = 0; i < sorted.length; i++) {
        const u = sorted[i]!;
        const a = recruits[i];
        if (led.facts.birth.has(u.id)) continue;
        led.facts.birth.set(u.id, {
          step,
          turn: s.turn,
          by: a?.who ?? u.owner,
          cityId: a?.detail.sourceId,
          type: u.type,
        });
      }
      /* 本手结束时更新 reach（只记"第一次"） */
      updateReach(before);
    },
    /**
     * 记一条动作。**被拒的也记**——"AI 想做什么"是判承诺的另一半信息
     * （比如"想撤回城但被自己人堵住"）。
     */
    action(a: Action, who: PlayerId, turn: number, res: { ok: true } | { ok: false; reason: string }): void {
      const detail: LedgerAction['detail'] = {};
      const anyA = a as Record<string, unknown>;
      if (typeof anyA.unitId === 'string') detail.unitId = anyA.unitId;
      if (typeof anyA.unitType === 'string') detail.unitType = anyA.unitType;
      if (typeof anyA.x === 'number') detail.x = anyA.x;
      if (typeof anyA.y === 'number') detail.y = anyA.y;
      if (typeof anyA.targetId === 'string') detail.targetId = anyA.targetId;
      if (typeof anyA.cityId === 'string') detail.cityId = anyA.cityId;
      /* 产兵源头：RECRUIT 用的是 cityId 或 unitId（军营） */
      if (a.type === 'RECRUIT') {
        detail.sourceId = (typeof anyA.cityId === 'string' ? anyA.cityId : undefined) ?? (typeof anyA.unitId === 'string' ? anyA.unitId : undefined);
      }
      const rec: LedgerAction = {
        step,
        turn,
        who,
        type: a.type,
        detail,
        ok: res.ok,
        reason: res.ok ? undefined : res.reason,
        raw: opts.raw ? a : undefined,
      };
      led.actions.push(rec);
      pending.push(rec);
    },
    /**
     * 某个兵第几手**第一次**离 (x,y) ≤ r 格。
     *
     * 返回 `null` = 还没到过（可能以后也不到，判据要自己判"整局都没到"）。
     */
    reachOf(unitId: string, x: number, y: number, r: number): { step: number; turn: number } | null {
      const key = reachKey(unitId, x, y, r);
      if (!watched.has(key)) {
        watched.add(key);
        const w: Watch = { unitId, x, y, r, key };
        watches.push(w);
        backfill(w);
      }
      return led.facts.reach.get(key) ?? null;
    },
    /** 某一手的摘要（`step` 从 1 起，超出范围返回 `undefined`） */
    frameAt(step: number): LedgerFrame | undefined {
      return led.frames.find((f) => f.step === step);
    },
    /** 某一手结束时的一个兵在哪（用来读"这一手它在不在城里"） */
    unitAt(step: number, unitId: string): LedgerFrame['units'][string] | undefined {
      return handle.frameAt(step)?.units[unitId];
    },
  };

  /*
   * 建账时把第 0 手（起点）也记一份。
   *
   * 为什么要有第 0 手：判据写 "第 1 手" 时想读的是"我方刚走完第一手之后"，
   * 而"出门前是什么样"只能从第 0 手读。少这一格，很多"之前 / 之后"就比不了。
   */
  record(cloneState(s0), s0.current);

  return handle;
}

export interface LedgerHandle {
  readonly ledger: Ledger;
  /** 现在记到第几手了 */
  readonly step: number;
  push(s: GameState, who: PlayerId): void;
  action(a: Action, who: PlayerId, turn: number, res: { ok: true } | { ok: false; reason: string }): void;
  reachOf(unitId: string, x: number, y: number, r: number): { step: number; turn: number } | null;
  frameAt(step: number): LedgerFrame | undefined;
  unitAt(step: number, unitId: string): LedgerFrame['units'][string] | undefined;
}

/**
 * `structuredClone` 包一层。
 *
 * 为什么不直接用 `structuredClone`：`GameState` 里有 `undefined` 字段和普通对象，
 * `structuredClone` 都能处理；但只在有需求时才 clone，省下来的是"读到终局"的 bug。
 * 这个函数存在的唯一意义是让调用点看起来像"我在复制"而不是"我在存指针"。
 */
function cloneState(s: GameState): GameState {
  return structuredClone(s);
}
