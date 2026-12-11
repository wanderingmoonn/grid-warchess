/**
 * **S1 对打模拟：逐回合推血线**（2026-12-11 16:30，用户 16:22 提出反击）。
 *
 *   node --experimental-strip-types scripts/lib/duel-sim.ts     ← 自检，打几个例子
 *
 * ── 为什么不再用公式，改成"推血线"──────────────────────────────
 *
 * 前面二十几种 `g` 的形状都卡在 **24/34 个环**，断掉的边全是同一个形状：
 *
 *   "厚甲慢磨"（102-3-25-1）打 "快打薄血"（22-1-65-2）
 *     我清它 9.2 回合、它清我 8.2 回合，公式判"它赢"，引擎判"我赢"
 *
 * 用户 2026-12-11 16:22 点出原因：**反击**。
 *
 * > "或许反击现在开始体现作用了，在这种计算出来差距很小的情况下，
 * >  反击多出来那一些血量就会产生作用。"
 *
 * 用户 16:18 还提过取整（"需要 9.1 回合就是需要 10 回合"）——
 * 那件事的真身也是这个：**"我活到第 10 回合时已经死了"**，
 * 而不是"9.1 和 9.2 谁大"。
 *
 * 所以这一版**不写公式，直接按引擎的回合顺序推两边的血**。
 *
 * ── 引擎的真实顺序（这一版逐条照抄，实测核对过）──────────────────
 *
 * | 项 | 实测值 / 规则 | 出处 |
 * |---|---|---|
 * | 反击伤害 | **0.5 折** | `config.ts` 的 `counterAttackRatio`，实测 40 攻打 0 甲 → 我掉 20 |
 * | 反击条件 | 活下来 + 自己还有 `countersLeft` | `rules.ts` 的 `canCounter` |
 * | 反击次数额度 | = 自己的 `burst`，**每回合重置一次** | `types.ts` 的 `countersLeft` 注释 |
 * | **反击次数不跨动作累积** | **实测：A 连打 4 发，B（burst=1）只反击了 1 次** | `counter-check` 实测 |
 * | 一发打完还有发数 | `attacksLeft` 递减，归零才 `acted` | `rules.ts` 的 `finishStrike` |
 *
 * **最后一行是这一版最要紧的一条**：引擎里"一次 ATTACK = 一发"，而**双方轮流进攻**时，
 * 每一发都会让防守方的 `countersLeft` 从头装满（"第一次挨打时填满"）。
 * 所以**防守方每一发都能反击 `burst` 次**，不是"一整个回合共享 `burst` 次"。
 *
 * ⚠️ 这一条我一开始理解反了（以为是"一回合共享"），实测才发现。
 * 它直接决定"多段兵挨打时吃几次反击"——**这是环能不能出来的关键。**
 *
 * ── 这一版刻意简化的地方（标准兵能力全空，所以不影响现在）──────────
 *
 * 1. **不算射程**（都当贴脸，1v1 相邻本来就这样）；
 * 2. **不算先手**（`simulate` 接受"谁先动"，验收里**两个方向各跑一次取平均**）；
 * 3. **不算破甲/溅射/光环**（标准兵种一个能力都没有）；
 * 4. **不算减员**（1v1 只有一个兵，死了就结束）。
 */

/** 一个兵在这一层要知道的东西 */
export interface Combatant {
  /** 血量 */
  H: number;
  /** 护甲 */
  D: number;
  /** 一击伤害 */
  A: number;
  /** 一回合几发 */
  N: number;
}

/** 主循环上限。引擎的 `probe-std-duel` 用 200 手，这里按"回合"算，给 500 够。 */
const MAX_ROUNDS = 500;

export interface DuelOutcome {
  /** 1 = 先动的一方赢，-1 = 后动方赢，0 = 打满上限都没死 */
  winner: -1 | 0 | 1;
  /** 打了几回合 */
  rounds: number;
  /** 结束时先动方剩多少血 */
  hpFirst: number;
  /** 结束时后动方剩多少血 */
  hpSecond: number;
  /** 实际打了几次"开火"（一次开火 = 一发），用来定"谁先打死谁" */
  exchanges: number;
}

/**
 * **推一场 1v1**。
 *
 * 一回合里双方各"开火"一次，谁先开由 `first` 决定（`'a'` = a 先）。
 *
 * 一次"开火"= 把自己这一回合的 N 发打出去。**每一发**都：
 *   ① 打目标，目标掉 `max(0, A − D)` 血；
 *   ② 如果目标**活下来**，它反击，我掉 `round(max(0, A目标 − D我) × 0.5)`；
 *   ③ 它这一发能不能反击，看它**这一回合还剩几次反击**（`countersLeft`）。
 *
 * ⚠️ **反击次数是"整个回合共享 N 次"，不是"每发 N 次"**（实测，2026-12-11）。
 *
 * 实测：A（4 发）打 B（1 发），B **只在第一发反击了 1 次**，后三发一下都没回。
 * 原因在 `rules.ts`：`countersLeft` 在"第一次挨打时填满成 `burst`"，
 * 之后每反击一次扣 1，**不会重新填满**，要等下一个大回合（`grantTurnTo` 里 `delete`）。
 *
 * 这一条是环能不能出来的关键之一——多段兵挨打时**吃不到 N 倍反击**。
 */
export function simulate(a: Combatant, b: Combatant, first: 'a' | 'b' = 'a'): DuelOutcome {
  let ha = a.H;
  let hb = b.H;
  /* 每方"这一回合还剩几次反击"——第一次挨打时填满成自己的 N，之后递减 */
  let ca = Number.NaN; /* NaN = 还没填过 */
  let cb = Number.NaN;

  const pierce = (A: number, D: number): number => Math.max(0, A - D);
  /** 反击伤害：引擎是 `Math.round(伤 × 0.5)`（`computeDamage` 的最后一步） */
  const counterDmg = (A: number, D: number): number => Math.round(pierce(A, D) * 0.5);

  /** 一次开火：我打 n 发，每发让对面挨一下、活下来就反击一次 */
  const shoot = (
    atk: Combatant,
    def: Combatant,
    hpAtk: { v: number },
    hpDef: { v: number },
    defCounters: { v: number },
  ): void => {
    const n = Math.max(1, atk.N);
    for (let i = 0; i < n; i++) {
      if (hpAtk.v <= 0 || hpDef.v <= 0) return;
      hpDef.v -= pierce(atk.A, def.D);
      if (hpDef.v <= 0) return; /* 打死了，不再反击 */
      /* 防守方反击：先看它这一回合填过没有 */
      if (Number.isNaN(defCounters.v)) defCounters.v = Math.max(0, def.N);
      if (defCounters.v <= 0) continue; /* 反击次数用完了，这一发白挨 */
      hpAtk.v -= counterDmg(def.A, atk.D);
      defCounters.v -= 1;
    }
  };

  const fa = { v: ha };
  const fb = { v: hb };
  const cA = { v: ca };
  const cB = { v: cb };

  let rounds = 0;
  let exchanges = 0;
  for (let r = 0; r < MAX_ROUNDS; r++) {
    if (fa.v <= 0 || fb.v <= 0) break;
    rounds = r + 1;
    /* 新回合：双方反击次数都清零（下一次挨打时再填满） */
    cA.v = Number.NaN;
    cB.v = Number.NaN;

    if (first === 'a') {
      if (fb.v > 0) { shoot(a, b, fa, fb, cB); exchanges++; }
      if (fb.v > 0 && fa.v > 0) { shoot(b, a, fb, fa, cA); exchanges++; }
    } else {
      if (fa.v > 0) { shoot(b, a, fb, fa, cA); exchanges++; }
      if (fa.v > 0 && fb.v > 0) { shoot(a, b, fa, fb, cB); exchanges++; }
    }
  }

  ha = Math.max(0, fa.v);
  hb = Math.max(0, fb.v);
  const winner: -1 | 0 | 1 = ha <= 0 && hb <= 0 ? 0 : hb <= 0 ? 1 : ha <= 0 ? -1 : 0;
  /*
   * ⚠️ **"先动方剩 4 血"和"后动方剩 0"是同一个结局**——都是先动方赢了那一场。
   * 所以"赢多少"不能看残血（残血是"活下来的那个人的血"，不是"差多少"）。
   * 真相是"第几发打死谁"：`exchanges` 是总发数，`hpFirst/hpSecond` 只用来查谁活着。
   */
  return { winner, rounds, hpFirst: ha, hpSecond: hb, exchanges };
}

/**
 * **正反各跑一次**（先手方对调），返回 a 的胜负：1 赢 / -1 输 / 0 平。
 *
 * 这样做的理由：1v1 里"谁先动手"影响很大，而**真实局面里双方都有可能先动**
 * （取决于谁先走到、谁先按下攻击）。正反平均是把这件事抹平最干净的办法。
 */
/**
 * **正反各跑一次**，返回 a 的胜负。
 *
 * ⚠️ **这里不能"求和取号"**，我第一版就是这么写错的（一致率掉到 1.11%）。
 *
 * 原因：1v1 里**几乎每一场都是先动方赢**（谁先打谁就赢），所以
 * `a 先动 → a 赢`、`b 先动 → b 赢`，两个加起来永远是 0 → **全部判平**。
 *
 * 正确的做法是**看余量**：
 *
 *   · 两场都赢 → 赢；
 *   · 两场都输 → 输；
 *   · 各赢一场（= 谁先手谁赢）→ **看谁剩得多**：剩得多的那个"赢得多一点"，
 *     所以如果两回合就能打完，谁先手谁赢、余量一样 → 平。
 *
 * 但"余量"本身没法直接比（见 `DuelOutcome` 的注释）。所以这里用一个更实的东西：
 * **如果两场都各赢一次，就比较"先动方赢的时候，对方掉到多少血"**——
 * 谁先动能把对方打得更干净，谁的优势就更大。
 *
 * 我一开始想用 `exchanges`（打了几次开火）：那个数在"一刀秒杀"的局里两边都是 1，
 * 还是分不出来。**最后用"先动方赢时，对手剩余血量的比例"**：
 * 我赢时它剩得越少 → 我越强。
 */
export function duel(a: Combatant, b: Combatant): -1 | 0 | 1 {
  const asFirst = simulate(a, b, 'a');
  const asSecond = simulate(a, b, 'b');

  /* 两场都赢 / 都输 */
  if (asFirst.winner === 1 && asSecond.winner === -1) return 1;
  if (asFirst.winner === -1 && asSecond.winner === 1) return -1;

  /* 有一个方向没打死（打满上限）：谁活着谁赢 */
  if (asFirst.winner === 0 || asSecond.winner === 0) {
    const aAlive = asFirst.hpFirst + asSecond.hpSecond; /* a 在两次里的剩余 */
    const bAlive = asFirst.hpSecond + asSecond.hpFirst;
    if (aAlive > 0 && bAlive === 0) return 1;
    if (bAlive > 0 && aAlive === 0) return -1;
    return 0;
  }

  /*
   * 各赢一场（先手即胜）：比"我赢的那一场，对手剩多少比例"。
   *   · a 先动时 a 赢：b 剩 `asFirst.hpSecond`
   *   · b 先动时 b 赢：a 剩 `asSecond.hpFirst`
   * 用"占自己满血的比例"比，避免血量悬殊时被绝对值带偏。
   */
  const bLeftWhenAWins = asFirst.hpSecond / Math.max(1e-9, b.H);
  const aLeftWhenBWins = asSecond.hpFirst / Math.max(1e-9, a.H);
  /* 谁让对手剩得少，谁更强 */
  const d = aLeftWhenBWins - bLeftWhenAWins;
  if (Math.abs(d) < 1e-9) return 0;
  return d > 0 ? 1 : -1;
}

/* ──────────────────────────────────────────────────────────────
 * 自检
 * ────────────────────────────────────────────────────────────── */

/* 只在「直接跑这个文件」时自检。**`process` 在浏览器里不存在**，而 main.ts 会 import 这个文件，所以必须先判存在（smoke-dom 就是这么炸的）。 */
if (typeof process !== 'undefined' && process.argv[1] && process.argv[1].endsWith('duel-sim.ts')) {
  const mk = (H: number, D: number, A: number, N: number): Combatant => ({ H, D, A, N });
  const show = (label: string, a: Combatant, b: Combatant): void => {
    const f = simulate(a, b, 'a');
    const s = simulate(a, b, 'b');
    console.log(
      `${label}：先动 ${f.winner === 1 ? 'a 赢' : f.winner === -1 ? 'b 赢' : '平'}(${f.rounds} 回合，剩 ${f.hpFirst}/${f.hpSecond})` +
        `  后动 ${s.winner === 1 ? 'b 赢' : s.winner === -1 ? 'a 赢' : '平'}(${s.rounds} 回合)  → 结论 ${duel(a, b)}`,
    );
  };
  console.log('对打模拟自检（1 = a 赢，-1 = b 赢，0 = 平）\n');
  show('[同兵]  22/1/13/1 vs 22/1/13/1', mk(22, 1, 13, 1), mk(22, 1, 13, 1));
  show('[那个环] A(22/3/65/1) vs B(40/13/13/2)', mk(22, 3, 65, 1), mk(40, 13, 13, 2));
  show('[那个环] B(40/13/13/2) vs C(102/3/13/4)', mk(40, 13, 13, 2), mk(102, 3, 13, 4));
  show('[那个环] C(102/3/13/4) vs A(22/3/65/1)', mk(102, 3, 13, 4), mk(22, 3, 65, 1));
  show('[多段挨打] 22/1/65/2 vs 22/1/13/1', mk(22, 1, 65, 2), mk(22, 1, 13, 1));
}
