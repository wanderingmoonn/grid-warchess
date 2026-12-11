/**
 * **S1 战力写法：单兵"强度表"**（2026-12-11 立，S1 步）。
 *
 *   node --experimental-strip-types scripts/lib/power-s1.ts          ← 自检 + 打印几张表
 *
 * ── 它是干什么的 ──────────────────────────────────────────────
 *
 * 回答"一个兵有多强"，**而且答案是一组数，不是一个数**（一个数必压环，
 * 81 表 260 个环已证死）。
 *
 * 但它不能是"生命 / 护甲 / 攻击 / 次数"这四条原始属性——**那样环就回来了**。
 * 原始属性之间没有共同的单位，摆在一起没法比较，只能靠"拿对手的属性去比"，
 * 一比较就又压成一个数了。
 *
 * 这里的五条**全是"一整盒血"**（同一把尺子：一个人的血），所以能比较、还能成环：
 *
 * | 列 | 什么意思 | 一句话 |
 * |---|---|---|
 * | `hp` | 血 | 满血是多少 |
 * | `st` | 站桩回合 | 不动、站着挨一个"标准兵"打，能撑几回合 |
 * | `tk` | 清场回合 | 对一个"标准兵"，打完一整盒血要几回合 |
 * | `ov` | 溢出 | 一口打死一个标准兵后，这一口还剩多少伤害（浪费掉的） |
 * | `sp` | 面伤 | 一口能同时吃几盒血（溅射半径 0 → 1，半径 1 → 5，半径 2 → 13） |
 *
 * ── 为什么是这五条（每一条都能说清"为什么不是原始属性"）────────
 *
 * 1. **`hp`**：血本身。它必须留着，因为"一击必杀"只有血能表达。
 * 2. **`st = 血 ÷ 每个标准兵一回合打它多少`**
 *    = 血 ÷ Σ_标准兵 max(0, 13 − 我的甲) × (13 − 我的甲) …（见 `perHit`）
 *    这里"甲"变成了"能扛几回合"——**甲高 = `st` 大**，不再是另一条坐标。
 * 3. **`tk = 标准兵血量 ÷ 我一回合打它多少`**
 *    这里"攻 × 段数"变成了"多久清光一盒血"——**打得疼 = `tk` 小**。
 * 4. **`ov`**：为什么必须有它——**"打得疼"和"打了没浪费"是两件事**。
 *    65 攻 1 段打 22 血的目标，一刀 52 伤，**30 点是白打的**；
 *    25 攻 2 段打同一个目标，总伤一样，但两口都不过量。
 *    这条是以前所有公式都缺的，**它就是"一击必杀"这一侧环的来源**。
 * 5. **`sp`**：一口能吃几盒血。射程 1 → 只能吃 1 盒；溅射半径 r → (2r+1)² 盒。
 *
 * ── 怎么比大小（这条决定环能不能留住）──────────────────────
 *
 * **不做加权求和**（那就又是压成一个数了）。做四道"谁更划算"的判断，
 * 每一道都只说一件事，任一道胜出就算强：
 *
 *   E1 我打死它更快      `tk_我 < tk_它`
 *   E2 我更扛得住        `st_我 > st_它`
 *   E3 我一刀吞不下（它吞得下 → 我浪费少）  `ov_我 < ov_它`
 *   E4 我能同时打更多盒   `sp_我 > sp_它`
 *
 * 全打平就是"平"。**环从这四道里天然长出来**：A 靠 E1 赢 B、B 靠 E2 赢 C、
 * C 靠 E3 赢 A —— 这正是 81 表里那个"22/3/65/1 → 40/13/13/2 → 102/3/13/4"的环。
 *
 * ⚠️ 这四道现在的**优先顺序**（看全表哪个准）是**待实测**的，不是定论。
 * 这一版先把表算出来，和引擎对打表逐格比，**再看要不要换顺序**。
 *
 * ── 8 个基础属性各自去哪了 ────────────────────────────────────
 *
 * | 属性 | 进不进 S1 | 在哪 |
 * |---|---|---|
 * | 生命 | ✅ | `hp` 本身 + `st` 的分母之外的那一头 |
 * | 护甲 | ✅ | 折进 `st`（能扛几回合） |
 * | 攻击 | ✅ | 折进 `tk` 和 `ov` |
 * | 攻击次数 | ✅ | 折进 `tk`（几回合清场）和 `sp`（一口能吃几盒） |
 * | 溅射半径 | ✅ | `sp` |
 * | 射程 | ❌ | 不进 S1。它是"这份强能投多远"，属于 S3 记账（往哪些格记） |
 * | 视野 | ❌ | 同上，属于 S3"能不能看见" |
 * | 移动力 | ❌ | 属于 S4（走位），现在不做 |
 *
 * ── 三个代价，说在前面 ──────────────────────────────────────
 *
 * 1. **`st` 用一个"标准兵"当尺子**。这是 S1 唯一允许的外部参照，因为
 *    "扛得住"没法不参照任何东西就说出来。尺子固定，就没有"按对手定制"，
 *    也就没有压环。`REF` 在下面写死，**不许调用方传**。
 * 2. **"谁结算更快"这个跨量比较（E1 vs E2）没有单位**。只能靠实测校准优先顺序，
 *    不许拍一个权重糊过去。
 * 3. **溅射被打的那几盒其实更薄**（引擎溅射是 50% 伤害、还各自减甲），
 *    `sp` 现在按"吃了一整盒"算，**偏高**。等 S3 真往格子上记账时再改。
 */

import { DEFAULT_CONFIG, createMatch } from '../../src/core/setup.ts';
import { previewAttack, utype } from '../../src/core/rules.ts';
import type { GameState, Unit, UnitTypeDef } from '../../src/core/types.ts';
import { STD_UNITS } from './std-units.ts';

/**
 * **S1 的外置尺子：只用于 `st` 的分母**。
 *
 * 它必须是**固定的、和被测兵无关的**，否则"按对手定制"就回来了。
 * 数值取标准兵种的中档（40 血 / 3 甲 / 25 攻 / 2 段），不是拍的——
 * 那就是 81 个兵里"中间那个"。
 */
export const REF: BaseAttrs & { hp: number } = { maxHp: 40, hp: 40, armor: 3, atk: 25, burst: 2, range: 1 };

/** S1 的第二个尺子：`fh` 用它当"一刀"的分界线（102 血 / 13 甲，就是坦克那一档） */
export const REF_HEAVY: BaseAttrs & { hp: number } = { maxHp: 102, hp: 102, armor: 13, atk: 13, burst: 1, range: 1 };

/** 一个兵的"八个基础属性"里，S1 用得上的那几个 */
export interface BaseAttrs {
  maxHp: number;
  armor: number;
  atk: number;
  /** 一回合几下（不写 = 1） */
  burst?: number;
  /** 溅射半径（不写 = 0，每格 1 盒） */
  splash?: number;
  /** 射程（S1 不用，留在这里是为了打印时不丢信息） */
  range?: number;
  vision?: number;
  move?: number;
}

/** S1 的四条数 */
export interface PowerS1 {
  st: number;
  tk: number;
  fr: number;
  sp: number;
  /**
   * `blk`：**打不穿的对手占多少**（0~1）。
   *
   * 2026-12-11 14:20 补的一条。补它之前，公式把"攻 13 打不穿 13 甲"的兵
   * 判成强——因为 `st` 的分母只问"标准兵（25 攻）打我一回合多少"，
   * **公式里根本看不到"对方甲比我的攻还高"这件事**。
   *
   * 这不是"替 S2 泄题"：S2 算的是"打这个具体对手会怎样"，
   * `blk` 说的是"**我这类兵在天生的一批对手里，有几个是硬的**"——
   * 它仍然是"我自己的一维"，只是这一维的读数要靠"数一遍对手"才能拿到。
   * `st` 也是同一个道理（它的读数是"挨标准兵几下"），所以两条一视同仁。
   *
   * 分母固定是**标准兵种池**（81 个），不是"眼下的对手"——池子固定就没有按对手定制。
   */
  blk: number;
}

/* ──────────────────────────────────────────────────────────────
 * 一个"引擎外套"：S1 只用到"一发打多少"，而那个数字必须问引擎，
 * 不许自己写 `攻 − 甲`（扩展包改甲、破甲能力都会让手写的式子出错）。
 * 这里造一个最小的假局面，够 `previewAttack` 用就行。
 * ────────────────────────────────────────────────────────────── */

let scratch: GameState | null = null;

function scratchState(): GameState {
  if (scratch) return scratch;
  const mk = (id: string, a: BaseAttrs): UnitTypeDef =>
    ({
      id,
      name: id,
      era: 1,
      category: 'combat',
      domain: 'land',
      maxHp: a.maxHp,
      armor: a.armor,
      atk: a.atk,
      burst: a.burst ?? 1,
      splash: a.splash,
      range: a.range ?? 1,
      move: a.move ?? 2,
      vision: a.vision ?? 3,
      cost: 1,
    }) as unknown as UnitTypeDef;
  scratch = createMatch(
    { ...DEFAULT_CONFIG, size: 8, startEra: 1, mapStyle: 'open', expansionIds: [] },
    1,
    { '__s1-a': mk('__s1-a', { maxHp: 10, armor: 0, atk: 1 }), '__s1-b': mk('__s1-b', { maxHp: 10, armor: 0, atk: 1 }) },
  );
  return scratch;
}

/** 借一个假局面，把两组属性临时塞进兵种表，问引擎"一发打多少" */
function oneHit(s: GameState, from: BaseAttrs, to: BaseAttrs): number {
  const s2: GameState = {
    ...s,
    unitTypes: {
      ...s.unitTypes,
      '__s1-a': { ...s.unitTypes['__s1-a']!, maxHp: from.maxHp, armor: from.armor, atk: from.atk, burst: from.burst ?? 1, range: from.range ?? 1 },
      '__s1-b': { ...s.unitTypes['__s1-b']!, maxHp: to.maxHp, armor: to.armor, atk: to.atk, burst: to.burst ?? 1, range: to.range ?? 1 },
    },
  };
  const me = { id: '__u1', owner: s.current, type: '__s1-a', x: 0, y: 0, hp: from.maxHp } as Unit;
  const you = { id: '__u2', owner: s.current, type: '__s1-b', x: 1, y: 0, hp: to.maxHp } as Unit;
  void utype; /* 保留 import：以后要读某个防御方的甲做对照时用得上 */
  return Math.max(0, previewAttack(s2, me, you).toDefender);
}

/* ──────────────────────────────────────────────────────────────
 * 尺子：标准兵种池的两头
 *
 * `st` 的分母是"一群标准兵轮流打我一个回合，一共打掉我多少血"。
 * 只取 40 血 / 3 甲 / 25 攻那一个（见 `REF`）——池子越大越难解释。
 * ────────────────────────────────────────────────────────────── */

/**
 * **S1 的核心：把一个兵算成五条数。**
 *
 * 所有除法都夹了上下限，不许出 0 和 ∞ —— 那两个数一旦进来，
 * 后面 S2/S3 一相减就全是 NaN（"回合数"就是死在 ∞ 上的）。
 */
export function powerS1(a: BaseAttrs): PowerS1 {
  const s = scratchState();
  const burst = Math.max(1, a.burst ?? 1);
  const hp = Math.max(1, a.maxHp);

  /* ① 我一口打标准兵多少（引擎算的，含护甲） */
  const myHit = oneHit(s, a, REF);
  /* ② 标准兵一回合打我多少（它 2 段） */
  const itsHit = oneHit(s, REF, a);
  const itsOut = itsHit * Math.max(1, REF.burst ?? 1);

  /*
   * `st`：站桩能撑几回合。夹在 [0.5, 99]：
   *   · 下限 0.5 —— 一回合都扛不住也要留一点，否则"互相一回合打死"会变成 0；
   *   · 上限 99  —— 打不动（甲 ≥ 它的攻）时不许出 ∞。
   */
  const st = clamp(hp / Math.max(1e-9, itsOut), 0.5, 99);

  /*
   * `tk`：我打完一盒标准兵的血要几回合（含段数）。夹在 [0.05, 99]。
   */
  const tk = clamp(REF.hp / Math.max(1e-9, myHit * burst), 0.05, 99);

  /*
   * `fr`：**一颗子弹能打进一个标准兵多少**（0 = 完全打不进去）。夹在 [0, 99]。
   *
   * 为什么不用"几口打死厚血"：那个是把"攻击"和"段数"混在一起再除，
   * 而且"永远打不死"会变成上限，量级太粗。**这一条只留"攻 − 甲"这一件事**，
   * 专门负责"同一件事谁做得更极致"那一道判断（见 `compareS1` 的 E3）。
   */
  const fr = clamp(myHit, 0, 99);

  /*
   * `sp`：一口能同时吃几盒血。溅射半径 0 → 1 盒；r → (2r+1)² 盒。
   */
  const r = Math.max(0, Math.floor(a.splash ?? 0));
  const sp = (2 * r + 1) * (2 * r + 1);

  /*
   * `blk`：81 个标准兵里，我的攻**打不进去**（攻 ≤ 它的甲）的有几个。
   * 用 `oneHit` 问引擎，不自己写 `攻 − 甲`。
   */
  let blocked = 0;
  for (const o of STD_UNITS) {
    if (oneHit(s, a, { maxHp: o.hp, armor: o.armor, atk: o.atk, burst: o.burst }) <= 0) blocked++;
  }
  const blk = blocked / STD_UNITS.length;

  return { st, tk, fr, sp, blk };
}

function clamp(v: number, lo: number, hi: number): number {
  if (!isFinite(v)) return hi;
  return Math.min(hi, Math.max(lo, v));
}

/* ──────────────────────────────────────────────────────────────
 * 比大小：四道"谁更划算"，不做加权
 * ────────────────────────────────────────────────────────────── */

/**
 * **一个兵对另一个兵谁强**（`1` = 前者强，`-1` = 后者强，`0` = 打平）。
 *
 * 四道判断，**最后两道是"同一件事谁更极致"**：那边打平了，就比谁在这一条上
 * 走得更远。没有这一步，`40/13/13/2` 和 `102/3/13/4` 会在前两道全打平
 * （清场都是 1~2 回合、一个更扛一个更快），后面的判断根本没机会出场——
 * 实测第一版就是这么把环压平的。
 *
 * 顺序是**待实测**的，不是定论。
 */
export function compareS1(a: PowerS1, b: PowerS1): -1 | 0 | 1 {
  /* E0 我能打穿的对手更多（打不穿的更少）——这一条是"攻 vs 甲"的底线 */
  if (a.blk < b.blk - 1e-9) return 1;
  if (b.blk < a.blk - 1e-9) return -1;
  /* E1 我清场更快（对标准兵的一盒血） */
  if (a.tk < b.tk - 1e-9) return 1;
  if (b.tk < a.tk - 1e-9) return -1;
  /* E2 我更扛得住 */
  if (a.st > b.st + 1e-9) return 1;
  if (b.st > a.st - 1e-9) return -1;
  /* E3 我钻得更深（一条子弹打进去更多） */
  if (a.fr > b.fr + 1e-9) return 1;
  if (b.fr > a.fr + 1e-9) return -1;
  /* E4 我一口能吃更多盒 */
  if (a.sp > b.sp + 1e-9) return 1;
  if (b.sp > a.sp + 1e-9) return -1;
  return 0;
}

/* ──────────────────────────────────────────────────────────────
 * 自检：只在直接跑这个文件时执行
 * ────────────────────────────────────────────────────────────── */

if (process.argv[1] && process.argv[1].endsWith('power-s1.ts')) {
  console.log('S1 四条数（st 站桩回合 / tk 清场回合 / fr 一颗子弹打进去 / sp 面伤盒数）\n');
  const list: Array<[string, BaseAttrs]> = [
    ['22/1/13/1 薄薄轻单', { maxHp: 22, armor: 1, atk: 13, burst: 1 }],
    ['22/3/65/1 环上 A', { maxHp: 22, armor: 3, atk: 65, burst: 1 }],
    ['40/13/13/2 环上 B', { maxHp: 40, armor: 13, atk: 13, burst: 2 }],
    ['102/3/13/4 环上 C', { maxHp: 102, armor: 3, atk: 13, burst: 4 }],
    ['102/13/65/4 最强', { maxHp: 102, armor: 13, atk: 65, burst: 4 }],
    ['102/13/65/4 +溅射1', { maxHp: 102, armor: 13, atk: 65, burst: 4, splash: 1 }],
  ];
  for (const [n, a] of list) {
    const p = powerS1(a);
    console.log(
      `${n.padEnd(22)} st=${p.st.toFixed(2).padStart(6)}  tk=${p.tk.toFixed(2).padStart(6)}` +
        `  fr=${p.fr.toFixed(2).padStart(6)}  sp=${String(p.sp).padStart(3)}  blk=${(p.blk * 100).toFixed(0)}%`,
    );
  }

  const A = powerS1({ maxHp: 22, armor: 3, atk: 65, burst: 1 });
  const B = powerS1({ maxHp: 40, armor: 13, atk: 13, burst: 2 });
  const C = powerS1({ maxHp: 102, armor: 3, atk: 13, burst: 4 });
  console.log('\n三方环（22/3/65/1  A  →  40/13/13/2  B  →  102/3/13/4  C  →  A）');
  console.log(`  A vs B = ${compareS1(A, B)}   B vs C = ${compareS1(B, C)}   C vs A = ${compareS1(C, A)}`);
  const ring = compareS1(A, B) === 1 && compareS1(B, C) === 1 && compareS1(C, A) === 1;
  console.log(ring ? '  → 成环 ✓（没被压平）' : '  → 不成立 ✗（环被压平了，写法要改）');
}
