/**
 * **S1（第 3 版）：三个数 + 穿透率闸门**——2026-12-11 16:10。
 *
 *   node --experimental-strip-types scripts/lib/power-s1.ts     ← 自检，打印几个兵
 *   node --experimental-strip-types scripts/probe-s1-check.ts   ← 和 81 表逐格比 + 数环
 *
 * ── 一句话定义 ────────────────────────────────────────────────
 *
 * 一个兵只有**三个数**（用户 2026-12-11 15:44）：
 *
 * | 数 | 含义（用户原话的翻译） | 从哪来 |
 * |---|---|---|
 * | `H` | 一回合能承受多少伤害不死 | 生命值（+ 护甲 × 挨几下） |
 * | `D` | 敌方攻击**大于多少**才伤到我 | 护甲 |
 * | `A` | 敌方护甲**小于多少**我才伤到它 | 攻击 |
 *
 * **`D` 和 `A` 是门槛（比大小），`H` 是额度（扣多少）**——门槛天生是乘积/条件，
 * 额度才是加法。**环就是从门槛里出来的**，这是这一版和前面所有版本的根本区别。
 *
 * ── 段数 N 不在矢量里（用户 15:44）────────────────────────────
 *
 * N 不是"这个兵多强"，是**这一格这一回合怎么分配**的量。它决定
 * "我一回合能打进多少总量"：`(A − D) × N`。这一版 `powerS1` 的第二个参数单独传。
 *
 * ── 势头怎么算（用户 15:53 + 16:05 定）─────────────────────────
 *
 * 用户 16:05："**既然穿透率已经约束有界了，那么比较回合数这块就用不上了，可以爆。**"
 *
 * 所以：**里面的回合数允许是 ∞**（`Infinity`），**外面的穿透率把它压回 0**。
 *
 * ```
 * 我打它的穿透率   p1 = max(A1 − D2, 0) ÷ A1
 * 它打我的穿透率   p2 = max(A2 − D1, 0) ÷ A2
 *
 * 我清它的回合数   t1 = H2 ÷ [(A1 − D2) × N1]      ← 打不穿时 ∞（没关系）
 * 它清我的回合数   t2 = H1 ÷ [(A2 − D1) × N2]
 *
 * 我这边的好处     g1 = t2 ÷ (t1 + t2)             ← 0~1，我越快越接近 1
 *
 * **势头 = p1 × g1 − p2 × g2**
 * ```
 *
 * **为什么是 `p1 × g1 − p2 × g2` 而不是 `p1 × (g1 − g2)`**：
 * "我打不穿它"和"它打不穿我"是**两件独立的事**。用同一个闸门的话，
 * 一方打不穿会让两边都归 0（不对——那一方其实正在挨打）。
 * 各乘各的才对：我打不穿它 → 我的正项没了，但它的负项还在 → 势头为负。
 *
 * ── ∞ 的处理（必须显式，否则 NaN）──────────────────────────────
 *
 * `t1 = ∞` 时 `t2 ÷ (t1 + t2)` 和 `∞ ÷ ∞` 都会变成 `NaN`/0。
 * 所以**先判"打不穿"再走除法**，见 `benefit()` 的四种情况。
 *
 * ── 血量放大当验收项（用户 16:05 定）────────────────────────────
 *
 * 实验 `scripts/probe-hp-scale.ts`（实测）：
 *
 * | 血量倍数 | 严格胜负三点环 | 三方都打得动 | 判平(撞上限) |
 * |---|---|---|---|
 * | ×1 | 260 | **0** | 779 / 3240 |
 * | ×10 | 568 | **34** | 101 / 3240 |
 * | ×100 | 54 | 41 | 656 / 3240 ← 撞上限，**这行不可信** |
 *
 * **×1 时"三方都打得动"是 0**——原血量每一个环都靠"打不穿"撑着。
 * 所以旧文档说的"134 个三方都打得动的环"经不起去重核对，**别再用那个数**。
 *
 * 验收门槛用 **×10 的 34 个**：它们不是靠 0 撑的，**公式必须留住**。
 */

/** S1 的输入：八个基础属性里的三个 */
export interface BaseAttrs {
  maxHp: number;
  armor: number;
  atk: number;
}

/** S1 的结果：三个数，**一个对手都没有** */
export interface PowerS1 {
  /** 一回合能承受多少伤害不死（额度） */
  H: number;
  /** 敌方攻击大于多少才伤到我（门槛） */
  D: number;
  /** 敌方护甲小于多少我才伤到它（门槛） */
  A: number;
}

/**
 * **把一组基础属性算成三个数。**
 *
 * 这一版**没做折算**，就是原值。留成函数是因为以后要改折算时只改这里。
 *
 * ⚠️ **`H` 只取生命值，不再乘护甲**。护甲已经在 `D` 里单独表达
 * （"敌方攻击大于多少才伤到我"），乘进 `H` 就是算了两次。
 *
 * ⚠️ `H` 至少 1（0 血是死兵），`D` / `A` 可以为 0。
 */
export function powerS1(a: BaseAttrs): PowerS1 {
  return {
    H: Math.max(1, a.maxHp),
    D: Math.max(0, a.armor),
    A: Math.max(0, a.atk),
  };
}

/** 一回合能打几次（不写 = 1）。**它不在矢量里**，单独传。 */
export const burstOf = (n: number | undefined): number => Math.max(1, n ?? 1);

/* ──────────────────────────────────────────────────────────────
 * 势头
 * ────────────────────────────────────────────────────────────── */

export interface Momentum {
  /** 我打不打得穿它（0 = 一点打不进） */
  pierce: number;
  /** 它打不打得穿我 */
  itsPierce: number;
  /** 我清它要几回合（打不穿时是 `Infinity`，允许） */
  turnsToKill: number;
  /** 它清我要几回合 */
  turnsToDie: number;
  /** 我这边的好处（0~1） */
  myShare: number;
  /** 它那边的好处（0~1） */
  itsShare: number;
  /** 势头 = pierce × myShare − itsPierce × itsShare */
  momentum: number;
}

/**
 * **两个兵相遇时的势头**（这一回合谁占便宜）。
 *
 * `> 0` 我占便宜，`< 0` 我吃亏，`0` 打平。
 */
export function momentumVs(me: PowerS1, myN: number, foe: PowerS1, foeN: number): Momentum {
  const myPierce = me.A > 0 ? Math.max(0, me.A - foe.D) / me.A : 0;
  const itsPierce = foe.A > 0 ? Math.max(0, foe.A - me.D) / foe.A : 0;

  const myFlow = Math.max(0, me.A - foe.D) * burstOf(myN);
  const itsFlow = Math.max(0, foe.A - me.D) * burstOf(foeN);

  /* 打不穿时 = Infinity。**允许**，但下面 `benefit` 会先判再除，不许真的拿 ∞ 做减法 */
  const t1 = myFlow > 0 ? foe.H / myFlow : Infinity;
  const t2 = itsFlow > 0 ? me.H / itsFlow : Infinity;

  const { myShare, itsShare } = benefit(t1, t2);
  return {
    pierce: myPierce,
    itsPierce,
    turnsToKill: t1,
    turnsToDie: t2,
    myShare,
    itsShare,
    momentum: myPierce * myShare - itsPierce * itsShare,
  };
}

/**
 * **双方的好处怎么分（0~1，加起来 = 1）**，而且**绝不做 `∞ ÷ ∞`**。
 *
 * | 情况 | 意味着 | 好处 |
 * |---|---|---|
 * | 两边都打不穿 | 谁也打不动谁 | 各 0.5 |
 * | 只有我打得穿 | 它清不了我 | 我 1、它 0 |
 * | 只有它打得穿 | 我清不了它 | 我 0、它 1 |
 * | 都打得穿 | 正常 | 按"谁快"分 |
 */
function benefit(t1: number, t2: number): { myShare: number; itsShare: number } {
  const i1 = !Number.isFinite(t1);
  const i2 = !Number.isFinite(t2);
  if (i1 && i2) return { myShare: 0.5, itsShare: 0.5 };
  if (i1) return { myShare: 0, itsShare: 1 };
  if (i2) return { myShare: 1, itsShare: 0 };
  const sum = t1 + t2;
  return { myShare: t2 / sum, itsShare: t1 / sum };
}

/**
 * **一场对打的结论**（0 = 平，1 = 我先赢，-1 = 它先赢）。
 *
 * ⚠️ 这一条**只在"验收"里用**，不进任何战力计算。理由是用户 16:05：
 * 势头是有界的，而"谁赢"是一个阈值判断，阈值本身没有战力含义。
 * 这里给出它，只是为了让 81 表能逐格对得上。
 */
export function duelWinner(me: PowerS1, myN: number, foe: PowerS1, foeN: number): -1 | 0 | 1 {
  const m = momentumVs(me, myN, foe, foeN);
  if (m.pierce === 0 && m.itsPierce === 0) return 0;
  if (m.pierce === 0) return -1;
  if (m.itsPierce === 0) return 1;
  if (m.turnsToKill < m.turnsToDie) return 1;
  if (m.turnsToKill > m.turnsToDie) return -1;
  return 0;
}

/* ──────────────────────────────────────────────────────────────
 * 自检：只在直接跑这个文件时执行
 * ────────────────────────────────────────────────────────────── */

/* 只在「直接跑这个文件」时自检。**`process` 在浏览器里不存在**，而 main.ts 会 import 这个文件，所以必须先判存在。 */
if (typeof process !== 'undefined' && process.argv[1] && process.argv[1].endsWith('power-s1.ts')) {
  const mk = (hp: number, ar: number, atk: number, n: number) => ({
    p: powerS1({ maxHp: hp, armor: ar, atk }),
    n,
    label: `${hp}/${ar}/${atk}/${n}`,
  });

  console.log('S1 三个数（H 额度 / D 门槛 / A 门槛）——N 在外面\n');
  for (const u of [mk(22, 1, 13, 1), mk(22, 3, 65, 1), mk(40, 13, 13, 2), mk(102, 3, 13, 4), mk(102, 13, 65, 4)]) {
    console.log(
      `  ${u.label.padEnd(14)} H=${String(u.p.H).padStart(4)}  D=${String(u.p.D).padStart(3)}  ` +
        `A=${String(u.p.A).padStart(3)}  (N=${u.n})`,
    );
  }

  const A = mk(22, 3, 65, 1);
  const B = mk(40, 13, 13, 2);
  const C = mk(102, 3, 13, 4);
  console.log('\n那个环 A(22/3/65/1) → B(40/13/13/2) → C(102/3/13/4) → A：');
  const show = (x: typeof A, y: typeof B): void => {
    const m = momentumVs(x.p, x.n, y.p, y.n);
    const t = m.turnsToKill === Infinity ? '∞' : m.turnsToKill.toFixed(2);
    console.log(
      `  ${x.label} 打 ${y.label}：穿透 ${m.pierce.toFixed(2)} / 对方 ${m.itsPierce.toFixed(2)}` +
        `  势头 ${m.momentum >= 0 ? ' ' : ''}${m.momentum.toFixed(3)}  (清它 ${t} 回合)`,
    );
  };
  show(A, B);
  show(B, C);
  show(C, A);
  const ring =
    duelWinner(A.p, A.n, B.p, B.n) === 1 &&
    duelWinner(B.p, B.n, C.p, C.n) === 1 &&
    duelWinner(C.p, C.n, A.p, A.n) === 1;
  console.log(ring ? '\n→ 成环 ✓' : '\n→ 没成环 ✗');
}
