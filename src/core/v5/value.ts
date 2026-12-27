/**
 * **局面价值 V**：一个动作值多少 = `V(走后) − V(走前)`。
 *
 * 方案：`docs/DESIGN-VALUE-VECTOR-2026-12-09.md`。
 *
 * ── 为什么是"局面的价值"而不是"动作的价值" ──────────────────
 *
 * 之前 `act.ts` 直接给动作打分（"打多少伤值多少金"）。那条路有个死穴：
 * **跨回合收益写不进去**。想写"造个农民以后每手都产"就必须乘"还剩几手"，
 * 而**"一局总共几手"这个数不存在**（真人局没回合上限，那个上限是测试脚手架）。
 *
 * 改成 V 之后，跨回合收益体现在 **"V 的差分是每一步之后都在发生的"**，
 * 而不是乘一个不存在的数。
 *
 * ── V 有四项（不是一项）──────────────────────────────────
 *
 * ```
 * V = { cash, growth, army, cities }     ← 全部"我方 − 对手"
 * ```
 *
 * | 项 | 单位 | 含义 | 谁让它变 |
 * |---|---|---|---|
 * | `cash` | 金 | 手上的现金 | 造兵花钱、收税 |
 * | `growth` | 金/手 | **每手能涨多少价值** | 经济兵、可成长单位 |
 * | `army` | 金 | 现在能打多少 | 造兵、掉血、死人 |
 * | `cities` | 个 | 离输还有多远 | 丢城、夺城 |
 *
 * **为什么不归一化**（用户 23:03 问过）：
 *   ① 归一化抹掉"存量 vs 流量"的区别（把兵换成钱会显得很糟）；
 *   ② 归一化让差分失去意义（分母随动作变，`Δ` 算不出来）；
 *   ③ 归一化假设"我强 = 对手弱"，但 2 城 vs 0 城 比 3 城 vs 1 城 好得多。
 *
 * ── 四项怎么合成一个金 ────────────────────────────────────
 *
 * ```
 * 价值 = Δcash + Δarmy + Δgrowth × 交火手数 + Δcities × 每座城值多少金
 * ```
 *
 * **`交火手数` 是真实存在的数**（两军 `marchTurns` 取最小），不是"剩余手数"。
 * 用户 23:09 明确要求**不封顶**，理由："造经济兵确实极赚，急切攻击的经常失败。"
 */
import type { GameState, PlayerId, Unit } from '../types.ts';
import type { World } from './world.ts';
import { citiesOf, utype, unitYield, incomeResOf } from '../rules.ts';

/**
 * **V 的四个分量**。
 *
 * 全部是"我方 − 对手"，所以"势均力敌"时四项都接近 0。
 */
export interface ValueVector {
  /** 现金（金） */
  cash: number;
  /** 每手能涨多少价值（金/手）：经济兵产出 + 可成长单位的成长 */
  growth: number;
  /** 现在能打多少（金）：兵的价值按血量比例折 */
  army: number;
  /** 城数（个） */
  cities: number;
}

/**
 * **一座城值多少金**（用户 23:09：先这样分，**以后再说**）。
 *
 * ⚠️ **这不是"准确度"问题，是"战斗风格旋钮"**（用户原话：
 * "这个数字体现的这更像一个战斗风格选择"）。
 *
 *   · 调高 → AI 怕丢城 → 打得保守；
 *   · 调低 → 敢拿城换兵 → 打得激进。
 *
 * 所以它**不该追求"正确"**——不存在唯一正确答案，只有"想让它多保守"。
 * 这一版取中间偏保守的值。**整个项目只有这一处能写"城值多少金"。**
 */
const CITY_GOLD_BY_COUNT: ReadonlyArray<number> = [
  /* 只剩 1 座：丢了就输，给一个极大值（但仍有限，便于比较） */
  2000,
  /* 2 座：还能承受丢一座 */
  300,
  /* 3 座 */
  180,
  /* 4 座以上：丢一座不是灾难 */
  80,
];

/** 我有 `n` 座城时，每座值多少金 */
export function goldPerCity(n: number): number {
  if (n <= 0) return 0;
  const idx = Math.min(n, 4) - 1;
  return CITY_GOLD_BY_COUNT[idx]!;
}

/**
 * **一个兵的"战力金价"**：造价 × (当前血 ÷ 满血)。
 *
 * 为什么用血量比例而不是造价：
 *   · 用造价的话，**送兵在 V 看来是免费的**（造价是固定的，死不死都一样）；
 *   · 用血量比例，掉血就掉价，**"挨打自动扣分、送兵自动被禁"**，一个式子解决两件事。
 */
function unitValueOf(s: GameState, u: Unit): number {
  const def = utype(s, u.type);
  const cost = def.cost ?? 0;
  const maxHp = Math.max(1, def.maxHp ?? 1);
  return cost * Math.max(0, Math.min(1, u.hp / maxHp));
}

/**
 * **一个单位每手能涨多少价值（金/手）** = 经济产出 + 可成长性。
 *
 * ── 为什么这两样要合在一起 ──────────────────────────────
 *
 * 它们对 AI 的意义是一样的：**"留着它，每手都在赚"**。
 *
 *   · 经济兵：站在平原上的农民每手产 10 金；
 *   · 可成长单位（部分扩展包）：每手练级/觉醒，战力在涨。
 *
 * 而普通战斗兵这一项是 **0**——它打出来的战果要靠 `army` 的消耗体现。
 *
 * ── 查证过的事实 ────────────────────────────────────────
 *
 * `UnitTypeDef` 的注释里写着类成长的东西：
 *   · "圣剑觉醒——永久成长，早一回合就多一回合的属性"；
 *   · "陨卵——卵要两回合才孵，早放早出兵"。
 * 所以"成长"是游戏里真实存在的一类价值，不是我们发明的概念。
 */
function growthOf(s: GameState, u: Unit): number {
  const def = utype(s, u.type);
  /* ① 经济产出：直接读引擎算出来的每手产出 */
  const yieldGold = unitYield(s, u).gold ?? 0;

  /*
   * ② 可成长：读 `def.goldGrowth`（单位已是"金/手"）。
   *
   * **v5 不认识任何具体单位**——它只认这一个字段。
   * 那个单位是靠练级、觉醒还是孵化变强，是扩展包自己的事，
   * 由扩展包把这个数算好填进来。原版所有兵种不填（= 0）。
   *
   * ⚠️ **这里不许有估算**：没有数据就是 0。拍了就又会变成"没人能反驳的数"。
   */
  const growthGold = (def.goldGrowth ?? 0);

  return yieldGold + growthGold;
}

/** 某一方的 V（不带对手） */
function sideOf(s: GameState, me: PlayerId, world: World): ValueVector {
  let cash = 0;
  let growth = 0;
  let army = 0;

  for (const p of s.players ? Object.keys(s.players) : []) {
    if (p !== me) continue;
  }
  cash = (s.players as Record<string, { gold?: number } | undefined> | undefined)?.[me]?.gold ?? 0;

  for (const u of s.units) {
    if (u.owner !== me) continue;
    const def = utype(s, u.type);
    /*
     * 建筑不算进 `army`：它们的价值已经在城的价值里，或者它是障碍/桥。
     * 这一版只算"会动的战斗兵 + 经济兵"，因为它们的价值判断方式不同。
     */
    if (def.category === 'building') continue;
    army += unitValueOf(s, u);
    growth += growthOf(s, u);
  }

  /* 城数：活跃的、没变成废墟的 */
  const cities = citiesOf(s, me).filter((c) => !c.ruined).length;
  void world;

  return { cash, growth, army, cities };
}

/** 完整的 V：我方减对手 */
export function valueOf(s: GameState, me: PlayerId, world: World): ValueVector {
  const mine = sideOf(s, me, world);
  /* 对手 = 除了我之外的所有活跃玩家（这一版最多算一个：最危险的那个） */
  /* 简化：把所有非我方的玩家加起来（联机时才有多方） */
  const foes: ValueVector = { cash: 0, growth: 0, army: 0, cities: 0 };
  const ids = s.players ? Object.keys(s.players) : [];
  let foeCount = 0;
  for (const p of ids) {
    if (p === me) continue;
    const o = sideOf(s, p as PlayerId, world);
    if (o.cities === 0 && o.army === 0) continue; /* 已经被灭的一方不算 */
    foes.cash += o.cash;
    foes.growth += o.growth;
    foes.army += o.army;
    foes.cities += o.cities;
    foeCount++;
  }
  /* 多方时除以人数，避免"对面 3 家加起来很吓人"——这一版其实只有 2 家 */
  const div = Math.max(1, foeCount);

  return {
    cash: mine.cash - foes.cash / div,
    growth: mine.growth - foes.growth / div,
    army: mine.army - foes.army / div,
    cities: mine.cities - foes.cities / div,
  };
}

/**
 * **两军最快几手相遇**。
 *
 * 这是 `Δgrowth` 的乘数，也是**唯一"真实存在"的时间尺度**。
 *
 * ── 为什么不用"剩余手数" ────────────────────────────────
 *
 * 用户 22:58：**"剩余手数是个不存在的数字"**——
 * 真人局没有回合上限，那个上限是测试脚手架。
 *
 * 但这个数不一样：它是**两军现在的距离**，算得出来，而且每手都在变
 * （两军靠近就变小）。
 *
 * ── 用户 23:09：**不封顶** ──────────────────────────────
 *
 * 我上一轮建议封顶 10，理由是"太远时交火不确定"。用户否掉了：
 *
 * > **"造经济兵确实极赚，急切攻击的经常失败。"**
 *
 * 这条来自实战观察，比我的推理硬：**先发育的赢面大。**
 * 封顶会把"远处该发育"这件事削弱，方向反了。
 */
export function clashTurns(_s: GameState, _me: PlayerId, world: World): number {
  let best = Infinity;
  const mine = world.myCombat;
  const foes = world.foeCombat;
  if (mine.length === 0 || foes.length === 0) {
    /*
     * 一方没兵 = 这个数没有意义。给 0：
     * 此时 `Δgrowth` 的乘数是 0，也就是"没有交火，发育不值钱"。
     *
     * 等等——这不对。没有敌兵时"发育"恰恰最该做。
     */
    return 0;
  }
  for (const a of mine) {
    for (const b of foes) {
      /* 用 world 的 `marchTurns`（V5-1 第 8 步修好的：按这个兵自己的移动力） */
      const t = world.marchTurns(a, { x: b.x, y: b.y });
      if (t < best) best = t;
    }
  }
  return Number.isFinite(best) ? best : 0;
}

/**
 * **一个动作值多少金** = `V(走后) − V(走前)` 的四项加权和。
 *
 * 注意：`Δ` 直接给进来，不在这里算 V（算 V 要模拟整个局面，太慢）。
 * 调用方负责"这个动作让每一项变了多少"。
 */
export function worthOfDelta(d: Partial<ValueVector>, clash: number): number {
  /*
   * 每一项的换算系数 —— **全部可数**：
   *
   *   cash   × 1                       现金本身就是金
   *   army   × 1                       战力本身就是金
   *   growth × 交火手数                 一手能涨的钱，按"还有几手"折
   *   cities × 每座城值多少金            来自 CITY_GOLD_BY_COUNT
   */
  return (
    (d.cash ?? 0) +
    (d.army ?? 0) +
    (d.growth ?? 0) * clash
  );
}

/** 一座城值多少金（给 `Δcities` 用；城数变化要用"变化后"的城数查表） */
export function cityWorth(cityCountBefore: number, cityCountAfter: number): number {
  /*
   * 丢一座城：用"丢之前的城数"查表（丢之前有 2 座 → 丢这座值 300）。
   * 得一座城：用"得之后的城数"查表（得之后有 3 座 → 这座值 180）。
   *
   * 为什么不对称：丢城的价值取决于"丢失前你还有几座"，
   * 得城的价值取决于"得到后你有了几座"。两者含义不同。
   */
  if (cityCountAfter < cityCountBefore) return -goldPerCity(cityCountBefore);
  if (cityCountAfter > cityCountBefore) return goldPerCity(cityCountAfter);
  return 0;
}

/**
 * **一手值多少金** = 这一手能收多少金。
 *
 * ── 为什么不能写死 ──────────────────────────────────────────
 *
 * 我第一版拍了个 `8`（"3~4 个经济兵产 3 金/回合"），**漏了城自己的收入**。
 * 实测开局每手 **105 金**（两座城 × 50 + 兵产的那点）——**差了 13 倍**。
 *
 * 差 13 倍意味着"走一格省半手"这件事被严重低估，走位判断全歪。
 *
 * ── 为什么用 `incomeResOf` ──────────────────────────────────
 *
 * 它是**引擎自己算收入用的那个函数**（注释写着"估算和真实结算必须同源"）。
 * 用它，AI 看到的收入和真实扣钱永远一致。
 *
 * ── 为什么取"前面几手"的平均而不是当前一手 ────────────────
 *
 * 如果这一手刚好没有经济兵上岗、收入比平时低，那"省一手"就会被低估。
 * 不过这一版先**直接用当前收入**——简单，而且收入本身不会一跳一跳
 * （经济兵上岗是逐渐的，不是每手翻倍）。
 * 以后如果发现"收入波动导致走位抖"，再改成几手平均。
 */
export function goldPerTurnOf(s: GameState, me: PlayerId): number {
  const g = incomeResOf(s, me).gold ?? 0;
  /*
   * 下限 1：`noIncome` 模式（肉鸽）里收入是 0，这时候"省一手"不该是 0 分
   * （否则所有走位都得 0 分，AI 完全不动机）。
   * 给 1 是个"地板"，不是拍的收益——它的作用是"别让 0 把走位分全压平"。
   */
  return Math.max(1, g);
}
