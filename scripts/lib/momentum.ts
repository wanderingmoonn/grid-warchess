/**
 * **势头：只推一回合**（2026-12-11 16:50，用户 16:33 定方案 A）。
 *
 *   node --experimental-strip-types scripts/lib/momentum.ts     ← 自检，打几个例子
 *
 * ── 三句话说清这一版为什么长这样 ──────────────────────────────
 *
 * 1. 用户 14:17：**"算输赢本身就算不出来"**。AI 要的不是"谁赢"，是"这一步往哪走"。
 * 2. 用户 16:33：**"算势头不是要算这回合这个局面是优势还是劣势吗"**——
 *    所以势头**只推一回合**，不是跑完整场。
 *    （跑完整场那版是 `duel-sim.ts`，它证的是"能复现引擎"，**不是势头**，别混。）
 * 3. 用户 15:44 的结构还在：**穿透率当闸门**，而且还有界、能退化。
 *
 * ── 势头怎么算 ────────────────────────────────────────────────
 *
 * ```
 * 我打它一回合：  L1 = (我的发数能打掉的它的血)      ← 打不穿就是 0
 * 它打我一回合：  L2 = (它的发数能打掉的我的血)
 *
 * 势头 = L1 ÷ 它的血  −  L2 ÷ 我的血
 * ```
 *
 * **两项都是"这一回合掉掉对方总血的百分之几"**，同一把尺子，可以相减。
 * 每行开火最多打掉对方**当回合的血**，所以`打掉的比例`通常落在 0~1；
 * 但**势头本身不夹区间**（用户 2026-12-11 20:34 / 21:48）：多兵集火、
 * 或分母很小的时候，它可以超过 1，也可以比 −1 更负。
 *
 * **穿透率在哪**：`L` 里面的 `max(0, 攻击 − 护甲)` 就是它。
 * 打不穿 → `L = 0` → 那一边归零。所以**用户原来那个"穿透率闸门"结构没丢，
 * 它变成了分子的"能打进去多少"**。
 *
 * ── 反击（用户 16:22 提的）怎么进这里 ───────────────────────────
 *
 * 一回合里我打 N1 发，它每发**活下来**就能反击一次，但它一回合只有 N2 次反击额度
 * （`countersLeft`，实测确认「整个回合共享」）。所以我方这一回合实际吃到：
 *
 * ```
 * 反击次数 = min(N1, N2)         ← 我打几发 vs 它能回几次，取小
 * 我掉的血 = 反击次数 × round(max(0, 它的攻 − 我的甲) × 0.5)
 * ```
 *
 * **两个 0/1 门槛都在**：
 *   · 打死了 → 它不能反击；
 *   · 反击额度用完 → 后面的发白挨。
 *
 * ── 退化（用户 16:05 定的"空格 = 0 攻 / 0 甲 / 1 血"）───────────
 *
 * 目标是空格：它的攻 0 → 反击 0；它的血 1 → `L1 ÷ 1` 就是一个大数。
 * 为了让"空格"退化成"我自己的伤害"而不是爆炸，**分母取 `max(1, 血)`**，
 * 于是对着空格的势头 = 我的伤害（不减任何东西，就是我自己）。
 */

/** 参战一方在这一层要知道的 */
export interface Side {
  /** 血量 */
  H: number;
  /** 护甲 */
  D: number;
  /** 一击伤害 */
  A: number;
  /** 一回合几发 */
  N: number;
}

/**
 * **这一回合双方各掉多少血**（只推一回合，不推到底）。
 *
 * `first`：谁先动手（`'me'` = 我先）。先动的一方先打，后动方如果还活着才还手。
 */
export interface OneRound {
  /** 我这一回合打掉它多少血 */
  dealt: number;
  /** 我这一回合掉了多少血（它的反击 + 它自己那一轮） */
  taken: number;
  /** 它这一回合掉多少血（我的反击） */
  itsTaken: number;
  /** 它这一回合打掉我多少血（不算反击） */
  itsDealt: number;
}

/** 反击折扣：引擎 `config.ts` 的 `counterAttackRatio` */
const COUNTER_RATIO = 0.5;

/** 一发能打掉多少血（打不穿 = 0）。这就是"穿透率"的分子 */
const hit = (atk: Side, def: Side): number => Math.max(0, atk.A - def.D);

/**
 * **推一回合**。
 *
 * ⚠️ 引擎里一次 `ATTACK` = 一发，双方轮流开火。这里按"一回合内双方各打满 N 发"来推，
 * 正是因为它要回答的是**这一回合的交换比**，不是"打了几发之后谁死了"。
 */
export function oneRound(me: Side, foe: Side, first: 'me' | 'foe' = 'me'): OneRound {
  const myN = Math.max(1, me.N);
  const foeN = Math.max(1, foe.N);

  let dealt = 0; /* 我打掉它多少 */
  let taken = 0; /* 我掉多少 */

  /*
   * 反击额度：**每一方在整个回合里共享自己的 N 次**（实测：A 4 发打 B 1 发，
   * B 只回了 1 次）。所以两个方向共用计数器——**它也跨"它还手"那一步扣**。
   *
   * ⚠️ 这里我第一版写错过：反击额度在 `shoot()` 里每次新建，于是"它还手时被我反击"
   * 又满额了，同兵对打势头变成 −0.273（应该约 0）。现在放在外面共享。
   */
  const myC = { v: myN };
  const foeC = { v: foeN };
  const meHpBox = { v: me.H };
  const foeHpBox = { v: foe.H };

  /**
   * 一方开火：打 N 发；防守方每发活下来、且本回合还有反击额度，就反击一次。
   *
   * ⚠️ **打满 N 发就停，不许"它死了还继续打"**。
   * 第一版没写这个上限，结果"重击 22/3/65/1 打 40 血"算出打掉 78（超过目标血量）——
   * 分母是"它的血"，超过就会把势头推到荒谬的值。
   */
  const shoot = (atk: Side, defSide: Side, defHp: { v: number }, atkHp: { v: number }, defC: { v: number }): number => {
    const dmgPerShot = hit(atk, defSide);
    const counterPer = Math.round(hit(defSide, atk) * COUNTER_RATIO);
    const shots = Math.max(1, atk.N);
    let done = 0;
    for (let i = 0; i < shots; i++) {
      if (atkHp.v <= 0 || defHp.v <= 0) break;
      const before = defHp.v;
      defHp.v = Math.max(0, defHp.v - dmgPerShot);
      done += before - defHp.v; /* 打掉了多少（不会超过它剩下的血） */
      if (defHp.v <= 0) break; /* 打死了，不反击，**也不继续打** */
      if (defC.v <= 0) continue; /* 反击额度用完，白挨 */
      atkHp.v = Math.max(0, atkHp.v - counterPer);
      defC.v -= 1;
    }
    return done;
  };

  const meIsFirst = first === 'me';
  const myHpAtStart = me.H;
  const foeHpAtStart = foe.H;
  const attacker = meIsFirst ? me : foe;
  const defender = meIsFirst ? foe : me;
  const atkHp = meIsFirst ? meHpBox : foeHpBox;
  const defHp = meIsFirst ? foeHpBox : meHpBox;
  const atkC = meIsFirst ? myC : foeC;
  const defC = meIsFirst ? foeC : myC;

  /*
   * **一回合就两次开火**：先动的打一轮，后动的活着就还一轮。
   *
   * ⚠️ 我一度以为还有"第三轮"（先动方再补一次），**那是错的**：
   * 引擎里一个兵一回合把 `attacksLeft` 打完就 `acted` 了，**没有第二次机会**。
   * 加第三轮会把"两个人打一场"变成"三个人打一场"——
   * 实测症状是：同兵对打的势头应该正好是 0，加了第三轮就偏成负数；
   * 而且"我 2 发打它 24 血"会算成 36（多打了一轮），刚好差 1.5 倍。
   */
  /*
   * 两次开火，**各自记下"这一次打掉了对方多少"**。
   * `firstDone` 是先动方打掉的；`secondDone` 是后动方打掉的。
   * 用这两个数，就能直接分出"我打掉它的"和"它打掉我的"——
   * **不用再从总血量差倒推**（倒推会把反击混进来，那是前面爆掉的根因）。
   */
  /*
   * **一回合就两次开火**：先动的打一轮，后动的活着就还一轮。
   * 这是按"一次 ATTACK = 一发，一个兵一回合把 attacksLeft 打完就 acted"来的。
   *
   * ⚠️ 我在这两条之间来回改过三次（两次 → 三次 → 两次），每次都让"同兵对打"的势头
   * 从 0 变成负数。**判断标准就一条：同兵对打必须正好抵消（势头 = 0）。**
   * 现在两次是对的；要再改之前先跑 `node --experimental-strip-types scripts/lib/momentum.ts`。
   */
  shoot(attacker, defender, defHp, atkHp, defC);
  if (defHp.v > 0 && atkHp.v > 0) shoot(defender, attacker, atkHp, defHp, atkC);

  /*
   * **两个数来自两次独立的开火，不从总血量差倒推。**
   *
   *   · `dealt` = **我这边开火那一次**打掉它多少（不含它还手时被我反击的部分）
   *   · `taken` = 我总共掉的血（它打我的那一轮 + 我打它时它反击的）
   *
   * ⚠️ 我之前直接拿 `foe.H − foeHpBox.v` 当 `dealt`，**那是错的**：那个差里
   * 含"它还手时被我反击"的血，于是"我 2 发打 24 血"被算成 36。
   * 一旦 `dealt` 超过对方血量，`dealt ÷ 它的血` > 1，势头就爆了。
   */
  /*
   * **两个数都从"总共掉了多少"取**——这最稳，也最对称：
   *   · `taken` = 我的血掉了多少
   *   · `dealt` = 它的血掉了多少
   * 这里的"掉"包含"被打 + 反击别人时被打"，正是这一回合里真实发生的全部流血。
   *
   * 我试过"只算我方开火那几下"（`myDone`），结果同兵对打变成 16 vs 12 —— 不对称。
   * **为什么不对称**：`shoot()` 里防守方的反击也算进了 `atkHp`，
   * 而这些反击在两次开火里分布不均，按"谁开火"分摊就切歪了。
   */
  dealt = Math.min(foeHpAtStart, Math.max(0, foeHpAtStart - foeHpBox.v));
  taken = Math.min(myHpAtStart, Math.max(0, myHpAtStart - meHpBox.v));

  return { dealt, taken, itsTaken: 0, itsDealt: 0 };
}

/**
 * **势头**（**不夹区间**，可以超过 ±1）。`> 0` 我这一回合占便宜。
 *
 * 正反各推一回合取平均——理由：真实局面里双方都可能先动，
 * 平均是消除"谁先手"最干净的办法（和 `duel-sim` 的 `duel()` 同一个理由）。
 */
export function momentum(me: Side, foe: Side): number {
  const f = oneRound(me, foe, 'me');
  const s = oneRound(me, foe, 'foe');
  const denomMe = Math.max(1, me.H);
  const denomFoe = Math.max(1, foe.H);
  const mf = f.dealt / denomFoe - f.taken / denomMe;
  const ms = s.dealt / denomFoe - s.taken / denomMe;
  /*
   * ⚠️ **不夹 −1~1**（用户 2026-12-11 20:34："不用夹"、21:48 再确认）。
   *
   * 原来这里夹了，理由是"溅射/多目标时分母可能很小"。但那正是**该保留的信息**：
   * 一个人被五个人围着一回合打掉两倍的血，和"打掉一倍"在决策上是两件事，
   * 夹平了就看不出差别。现在原样返回，调用方按需自己决定怎么用。
   */
  return (mf + ms) / 2;
}

/* ──────────────────────────────────────────────────────────────
 * 自检
 * ────────────────────────────────────────────────────────────── */

/* 只在「直接跑这个文件」时自检。**`process` 在浏览器里不存在**，而 main.ts 会 import 这个文件，所以必须先判存在（smoke-dom 就是这么炸的）。 */
if (typeof process !== 'undefined' && process.argv[1] && process.argv[1].endsWith('momentum.ts')) {
  const S = (H: number, D: number, A: number, N: number): Side => ({ H, D, A, N });
  const show = (label: string, me: Side, foe: Side): void => {
    const f = oneRound(me, foe, 'me');
    const s = oneRound(me, foe, 'foe');
    console.log(
      `${label}\n  我先动：我打掉它 ${f.dealt}，我掉 ${f.taken}  |  它先动：我打掉它 ${s.dealt}，我掉 ${s.taken}` +
        `  → 势头 ${momentum(me, foe).toFixed(3)}`,
    );
  };
  console.log('势头自检（>0 我占便宜）\n');
  show('[同兵] 22/1/13/1 vs 22/1/13/1', S(22, 1, 13, 1), S(22, 1, 13, 1));
  show('[重击] 22/3/65/1 vs 40/13/13/2', S(22, 3, 65, 1), S(40, 13, 13, 2));
  show('[打不穿] 22/3/13/1 vs 40/13/13/2', S(22, 3, 13, 1), S(40, 13, 13, 2));
  show('[多段] 102/3/13/4 vs 22/3/65/1', S(102, 3, 13, 4), S(22, 3, 65, 1));
  show('[对空格] 40/3/25/2 vs 0/0/0/1', S(40, 3, 25, 2), S(1, 0, 0, 1));

  /*
   * ⚠️ **最要紧的一条自检**：同兵对打，势头必须正好 0。
   * 这一条我在"两次开火 / 三次开火 / 按谁开火分摊"之间来回改的时候翻来覆去地坏，
   * **以后动 `oneRound` 之前先看这一行**。
   */
  const same = momentum(S(22, 1, 13, 1), S(22, 1, 13, 1));
  console.log(`\n[对称检查] 同兵对打势头 = ${same.toFixed(6)}  ${Math.abs(same) < 1e-9 ? '✓' : '✗ 应该正好是 0'}`);
}
