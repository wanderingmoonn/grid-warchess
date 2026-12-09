import { bridgeSupportedBy, surfaceTerrain } from '../bridges.ts';
/**
 * **v5 的事实层**：只回答"是多少"，不做任何"该不该"。
 *
 * ── 这一层管什么 ────────────────────────────────────────────
 *
 * 城的角色、行军要几回合、距离场、敌人几手到、产能、身价。
 * **算一次，全上层读同一份。** 任何人想再写一张 BFS，都是 bug。
 *
 * ── 为什么这么严 ────────────────────────────────────────────
 *
 * 历史教训：同一个概念多份实现时，同一格会算出两个不同的回合数，
 * 而且都不报错。所以这里只交**数**（几回合、几个兵、哪一格），
 * 允许和引擎真值对拍；选择留给上层，上层只能看结果。
 *
 * ── 不许做的事 ──────────────────────────────────────────────
 *
 * 这里**不许有"该不该打"的判断**。那属于决定层。
 *
 * ── 距离场 ──────────────────────────────────────────────────
 *
 * 唯一的入口是 `fieldOf(s, sources, opt)` → `core/v5/reach.ts` 的
 * `graph()` + `field(S, T, G)`。三种用法只是参数不同：
 *
 * | 用途 | 起点 | 代价 | 输出 | 前驱 |
 * |---|---|---|---|---|
 * | 城的角色 / 行军回合 | 1 个 | 全部 1 | 回合 | — |
 * | `stepsFrom`（按格计步） | 1 个 | 全部 1 | 步 | — |
 * | 经济选岗 | 1 座城 | 按兵种（森林 2 / 穿林 1） | 步 | — |
 * | 换空岗（`flowFrom`） | 一组（空岗） | 全部 1 | 步 | **要** |
 * | 让位搬迁 | 一组（所有空格） | 全部 1 | 步 | **要** |
 *
 * 多源的两个（换空岗、让位）只差**种子**：一个是"该被占的岗"，
 * 一个是"该腾出来的格"，方向相反。
 *
 * **距离一律曼哈顿**（`|dx| + |dy|`）。距离场回答"要走几步"（它绕水绕山），
 * 曼哈顿只用来粗比远近。
 *
 * ── 按兵种判通行（v5 新）────────────────────────────────────
 *
 * `opt.unit` 给了就按这个兵种判（`terrainWalkable`）：水军只走水面、
 * 飞行兵地形不管。不给 = 陆军口径（`passable`），和克隆前的老行为一致。
 */
import { eraDef, passable } from '../config.ts';
import { graph as reachGraph, field as reachField, type Field, type Where } from './reach.ts';
import { upgradeTargetOf } from '../era-routes.ts';
import { boardOf, EARTH } from '../board.ts';
import { idxOn } from '../query.ts';
import { tileAtOn } from '../query.ts';
import {
  attackableTargets,
  attacksPerTurn,
  canSeeTile,
  cityTiles,
  previewAttack,
  damageToCity,
  effectiveStats,
  incomeOf,
  rebuildCost,
  recruitSpawnCells,
  recruitPriceOf,
  unitYieldAt,
  utype,
} from '../rules.ts';
import type { City, GameState, PlayerId, Unit, UnitTypeDef } from '../types.ts';
import { geometricNeeds, keepClearOf, type Need } from './needs.ts';
import { v5Env } from './env.ts';

/**
 * **身价 = 相对战力**：对一组参照兵算"打得出多少",取平均。
 *
 * ── 旧公式为什么废掉 ────────────────────────────────────
 *
 * 旧的是 `攻 + 血 + 射程×4`：没有护甲、没有多段，速度当没有，
 * 射程拍一个 4 的系数。实测（`scripts/probe-duel-table.ts`，引擎里真打）：
 * 1 代 民兵 45 / 戈兵 46 / 弓手 45 **三个同分**，真打是弓手 **3 : 0 : 0** 全胜；
 * 5 代火炮（射程 5）压过坦克（射程 3）。换句话说，旧尺子**分不出强弱**，
 * 那"守的时候买错兵"就是必然的。
 *
 * ── 新公式（对着参照兵算，参数由标定表拟合）────────────────
 *
 *   每回合伤害 dmg(u→r) = 单发伤害（`previewAttack`，带护甲/破甲）× 一回合几发
 *   能活几回合  tank     = ceil(我的血 ÷ r 的每发伤害) ÷ r 的每回合发数
 *                          （**护甲只出现一次**：`previewAttack` 的每发伤害里已经减过护甲；
 *                            用"整数发数"还顺带表达了**过杀浪费**——少发大伤害打厚血兵会溢出）
 *   白打回合    stand    = r 要走进我射程才还手：(GAP − r 射程) ÷ r 移动力（我射程更远时才有）
 *   战力        power    = dmg × (0.1 × tank + 1.0 × stand)
 *
 * 参数是用 `scripts/fit-combat-formula.ts` 拟合标定表得来的（网格搜，方向一致率 88%）：
 * 标定表 = 同代每一对兵在引擎里正反各打一次、按净胜人数排名。**表是真相，公式是拟合**；
 * 动参数要回去对表。
 *
 * **参照兵用组、不找"最强"**：同代陆军里"最贵 / 最厚 / 射程最远"三个，战力取**平均**。
 * 不用单个"最强"当参照：远程兵会被自己拖死（参照组里"射程最远"那个就是它自己，
 * 对着自己算没有白打回合），1 代弓手会排到最后。
 *
 * 为什么还放在服务层：三层同时读它（守城、升级阶梯、采购、分兵额度），它是事实不是投影。
 */
/* 回退开关：`V5_WORTH=old` 把身价整条链切回旧公式。只为回退对照保留。 */
/* 调试开关统一走 `v5Env`（`env.ts`）：浏览器里没有 `process`，它内部做了判空，
   界面读到 `undefined` 就当关着，不影响决策。 */
const useOld = (): boolean => v5Env('V5_WORTH') === 'old';

export function unitWorthOfType(s: GameState, typeId: string): number {
  /* B1 是默认；`V5_WORTH=old` 切回旧公式。 */
  if (!useOld()) return b1PerCellOfType(s, typeId);
  const era = utype(s, typeId).era ?? 1;
  const vals = worthRefs(s, era).map((r) => combatPower(s, typeId, r));
  if (vals.length === 0) return 0;
  /* 取**最小**（对最难缠的那个参照能打出多少）。加了集火项之后 min 不再"把远程拖死"
     （之前那个副作用是因为远程对着自己算没有白打回合），拟合也选了 min。 */
  return Math.min(...vals);
}

/*
 * **B1：按格战力（线上公式）。** 旧公式留在 `unitWorthOfType` 的 `else` 分支，设
 * `V5_WORTH=old` 可整条链回退。
 *
 * 准确度（`scripts/probe-strength.ts`，19 个兵 171 对）：谁强 96%、碾压档 97%、斩杀线 98%。
 */
export function b1WorthOfType(s: GameState, typeId: string): number {
  const vals = b1Pool(s, typeId).map((r) => combatPower(s, typeId, r));
  return medianOf(vals);
}

/**
 * **它有多强 = 把它扔进全部兵的池子里，跟每一个都打一遍**（B1，改）。
 *
 * ── 之前为什么错 ─────────────────────────────────────────
 *
 * 之前是"跟**它自己这一代 + 下一代**的参照兵平均"。那等于**先看它是哪个时代的**，
 * 再决定拿谁当尺子——**把"这个兵是哪个时代的"盖住别看**。
 * 实测代价很大：1 代长枪兵只跟自己这一批和 3 代比，不打 4/5 代；
 * 4 代装甲车也不打 1~2 代。两把尺子量出来的人**根本没法比**，
 * 于是"装甲车碾压长枪兵"这种事被算成 1.00 : 1.93。
 *
 * ── 现在怎么算 ───────────────────────────────────────────
 *
 *   worth(t) = 对池子里**其余每一个兵**各算一次 `combatPower`，取**中位数**
 *
 *   · **不打自己**（打自己没意义，会让强者自己垫高自己）；
 *   · **池子不分组**：19 个陆军战斗兵全在一起，`combatPower` 里**一个 era 都不读**；
 *   · **取中位数**而不是平均：平均会被"欺负弱兵"的那一项拉高
 *     （坦克打民兵的单项是打坦克自己的两倍），中位数只回答"中间那个对手打成什么样"。
 *   · 实测（`probe-strength`，171 对）：中位数 92%、平均 91%、最小 82%——
 *     三种都能过 80%，但中位数对"碾压档"最准（93%），且不会被极端项带偏。
 */
export function b1Pool(s: GameState, self: string): string[] {
  return Object.values(s.unitTypes)
    .filter((d) => d.category === 'combat' && (d.domain ?? 'land') !== 'water' && d.id !== self)
    .map((d) => d.id);
}

/**
 * **这个兵在当前兵池里排第几**（0 ~ 1，1 = 最强）——"相对刻度"。
 *
 * ── 为什么要有它（而不是一个全局常数）───────────────────
 *
 * 判据必须能跑扩展包的兵：奇幻的巨龙血量上千、修真的兵伤害走钩子、
 * 空军的兵地形规则都不一样。任何"按当前 19 个兵标定出来的绝对常数"
 * 都活不过第二个扩展包。
 *
 * 所以**数值判据只许用两种量**：
 *
 *   · **比值**（A ÷ B，两个同量纲的数相除，刻度自动消失）；
 *   · **排位**（就是本函数：在池子里第几）。
 *
 * 加扩展包只需要换池子，**不需要重标任何数**。
 *
 * ── 池子是什么 ───────────────────────────────────────────
 *
 * `b1Pool` = 当前配置下所有能造出来的**陆军**战斗兵（剔除水军、剔除自己）。
 * 扩展包开不开自动跟着走——这是"扩展性"落在代码上的那一处。
 */
export function b1RankOf(s: GameState, typeId: string): number {
  const pool = b1Pool(s, typeId);
  if (pool.length === 0) return 0.5;
  const mine = b1WorthOfType(s, typeId);
  let below = 0;
  for (const other of pool) {
    const v = b1WorthOfType(s, other);
    if (v < mine) below += 1;
    else if (v === mine) below += 0.5; /* 并列算半格，和常见百分位定义一致 */
  }
  return below / pool.length;
}

/** 一组数的中位数（个数少，直接排） */
function medianOf(vals: number[]): number {
  if (vals.length === 0) return 0;
  const t = [...vals].sort((a, b) => a - b);
  const m = t.length >> 1;
  return t.length % 2 === 1 ? t[m]! : (t[m - 1]! + t[m]!) / 2;
}

/**
 * **`eraLadder` 要读的那一个**：升到这一代的**每格战力**。
 *
 * 现在和 `b1WorthOfType` 是同一个数——池子已经不分代了，
 * "同一代里一格能放多强的兵"和"这个兵多强"就是同一件事。
 * 留这个别名只是为了不动调用点，等 B1 收尾时合并掉。
 */
export function b1PerCellOfType(s: GameState, typeId: string): number {
  return b1WorthOfType(s, typeId);
}

/**
 * **提前量：敌人最多提前几手，才值得现在就召回**。
 *
 * 数字是"还来得及"的最小值：`D-3-01` 的敌人 1~2 手后就开打，提前一手动还能在城外接住；
 * 再远（`S-011` 5 手、`S-013` 5~6 手）就不是"来不及"，而是"还没轮到它"——那时候召回
 * 等于用眼前的战术动作去赌 5 手后的事，实测两道都丢城。
 */
const EARLY_LEAD = 3;

/**
 * 拟合参数（动它要跑 `scripts/probe-b1.ts` 对表）。
 *
 * `W_STAND` 现在是新公式里"白打回合"的权重；旧的 `W_HP` 已经不用了
 * （新公式用"能扛几轮 = 血 ÷ 对面每回合伤害"，这个量的量纲是一轮，不再需要权重）。
 */
const W_STAND = 1;
/** 我方阵型宽度（用户野战经验 4~6，取 5）：半平面里一排最多摆几个 */
const FIT_W = 5;
/** 一次交火的人数（和标定台一致：每边 6 个）——它给"它最多挨几个人打"封顶 */
const FIT_N = 6;

/**
 * **集火能力**（`firingSlots` 的单目标版）——**起已不参与 `squadDuel`**，
 * 留着给"一个目标最多挨几个人打"这种单点问题用。
 *
 * 引擎射程是**曼哈顿距离**，所以"我方半平面内、距离 ≤ r 的格数" = Σ_{d=1..r}(2(r−d)+1) = **r²**。
 * 再被两件事截断：人数 N、阵型摆得开的位置 f(W)（W=5 时 r=3 正好吃满 9 格）。
 */
export function focusOf(range: number, n: number, width: number): number {
  let cap = 0;
  for (let d = 1; d <= range; d++) cap += Math.max(0, width - 2 * (d - 1));
  return Math.max(1, Math.min(n, range * range, cap));
}

/**
 * **一支编队在一轮里能有几个人真正开火**。
 *
 * ── 为什么需要它（`squadDuel` 的集火无上限）───────────────
 *
 * `squadDuel` 原来写的是 `slot = min(我人数, focus(射程) × 敌人数)`。
 * 10 个弩兵打 3 个装甲车时：`focus(3)=9`、`9×3=27 > 10` → **10 人全开火**，
 * 一轮 `10×16 = 160` 伤就清完 162 血的三个装甲车。2 轮打完、只剩 0.88 个敌人。
 *
 * 但真实几何上，**10 个人不可能同时打到同一个目标**：
 * 距离 ≤ 3 的格子一共 9 个（半平面 r²），再被我方阵型宽度（每排最多 `FIT_W = 5`）
 * 和"后排纵深"吃掉。实测口径（`probe-fire`，用户核过）：
 *
 * | 我方人数 | 射程 1 | 射程 2 | 射程 3 | 射程 4 | 射程 5 |
 * |---|---|---|---|---|---|
 * | 6  | 1 | 3 | 5 | 6 | 6 |
 * | 12 | 1 | 4 | 8 | 11 | 12 |
 *
 * ⚠️ **这里只回答"打一个目标**能开几枪"，**不乘敌人个数**——
 * "同一个兵一轮能不能换目标"属于引擎的 `attacksPerTurn`，是另一件事，
 * 混进来就会把"人多"放大成"一轮打穿全场"（那就是原来那个 bug）。
 */
function firingSlots(range: number, n: number, width: number): number {
  if (n <= 0) return 0;
  const r = Math.max(1, range);
  /**
   * **目标贴脸时能站几个位置 = 我够得着的那几排里、`width` 格宽的半平面网格上有几格**。
   * 离目标距离 ≤ r 的位置一共 `r²` 格（半平面），每排最多 `width` 个：
   *
   *     f(r) = Σ_{d=1..r} (width − 2(d−1))
   *
   * 和我方有多少人**无关**——那是"站位"的上限，不是"人"的上限。
   */
  let cap = 0;
  for (let d = 1; d <= r; d++) cap += Math.max(0, width - 2 * (d - 1));
  /*
   * 再被两件事封顶：**人数**、**阵型纵深**（第 w 排的人离目标 w 格，`w ≤ r` 才打得着）。
   * 我方 `n` 个人按"每排 width 个、从近到远排"摆开，第 1 排 width 个、第 2 排 width 个……
   * 所以纵深能用的排数是 `min(r, ceil(n / width))`。
   */
  const rowsUsed = Math.min(r, Math.ceil(n / Math.max(1, width)));
  return Math.max(0, Math.min(n, cap, rowsUsed * width));
}

/** 这一代当参照的兵种：最贵 / 最厚 / 射程最远（都按设计数据挑，不做战力排序，所以不会循环） */
const refsCache = new Map<number, string[]>();
function worthRefs(s: GameState, era: number): string[] {
  const hit = refsCache.get(era);
  if (hit) return hit;
  const ids = Object.values(s.unitTypes)
    .filter((d) => d.category === 'combat' && (d.domain ?? 'land') !== 'water' && (d.era ?? 1) === era)
    .map((d) => d.id);
  if (ids.length === 0) return [];
  const pick = (key: (t: string) => number): string =>
    [...ids].sort((a, b) => key(b) - key(a) || (a < b ? -1 : 1))[0]!;
  const out = [
    ...new Set([
      pick((t) => utype(s, t).cost ?? 0),
      pick((t) => utype(s, t).maxHp ?? 0),
      pick((t) => utype(s, t).range ?? 1),
    ]),
  ];
  refsCache.set(era, out);
  return out;
}

/** 某兵种对某参照兵的"每回合伤害"（带护甲/破甲/多段） */
export function b1TraceRow(s: GameState, type: string, ref: string): {
  type: string; ref: string; dmg: number; foeHp: number; myHp: number; foeDmg: number; slots: number; power: number;
} {
  const dmg = Math.max(0, dpsOf(s, type, ref));
  const foeDmg = Math.max(0, dpsOf(s, ref, type));
  return {
    type, ref, dmg,
    foeHp: utype(s, ref).maxHp ?? 1,
    myHp: utype(s, type).maxHp ?? 1,
    foeDmg,
    slots: firingAvg(utype(s, type).range ?? 1, FIT_N),
    power: combatPower(s, type, ref),
  };
}

/**
 * **某兵种对某参照兵的「一发伤害」**（带护甲/破甲）。
 *
 * ⚠️ **我一度以为这里"连发算了两遍"，12:30 用户纠正后核实：是我想错了。**
 * `previewAttack` 返回**单发**，`burst` 是"一回合几次独立攻击"，乘法是对的（下表是我误判时的对照）：
 *
 * | 兵种 | 引擎真实一轮 | 旧写法 |
 * |---|---|---|
 * | 机枪队（攻 20 × 3） | **15** | 45 |
 * | 装甲车（攻 22 × 2） | **17** | 34 |
 * | 重机枪组（攻 20 × 4） | **15** | **60** |
 * | 步枪兵（攻 36 × 1） | 34 | 34（单发才没错） |
 *
 * 发数越多错得越狠——重机枪组被放大 4 倍，这正是"重机枪组数字虚高"那一组错的根因。
 */
function dpsOf(s: GameState, type: string, foe: string): number {
  const me = { id: '__w1', owner: s.current, type, x: 0, y: 0, hp: utype(s, type).maxHp ?? 1 } as Unit;
  const you = { id: '__w2', owner: s.current, type: foe, x: 1, y: 0, hp: utype(s, foe).maxHp ?? 1 } as Unit;
  /* **`previewAttack` 返回的是一次攻击（单发）的伤害**，`burst` 是"一回合几次**独立**攻击"
     用户纠正 + 引擎实测核实：一次 ATTACK 只打一个目标、只扣一次 `attacksLeft`）。
     所以"一回合总伤害 = 单发 × 发数"，这里的乘法是对的。 */
  const one = previewAttack(s, me, you).toDefender;
  /*
   * ⚠️ **不乘发数**（按引擎实测的证据定）。
   *
   * 事实（引擎实测，`attacksPerTurn` = 4 的重机枪组）：
   *   · 一次 `ATTACK` → 目标掉 **15 点**、`attacksLeft` 4→3、`acted=false`；
   *   · 一回合打满 **4 次**，总共掉 46 点（不是 15 点，也不是 60 点）。
   *   · `previewAttack` 返回的是**一发**（对戟兵 13）。
   *
   * 也就是说"伤害 × 发数"在**物理上对**，但把它当作 `dpsOf` 用在公式里时，
   * 连发兵的每一"轮"被算成 3~4 倍伤害，于是**同代**的相对强弱被拉歪
   * （实测：乘上发数 94%，不乘 96%）。原因见 `combatPower` 里的 `share`：
   * 那个式子已经用"清人时间之比"表达过"谁先死"，再乘一次发数就是重复计。
   *
   * 结论：**`dpsOf` 只回答"一发打多少"**，发数留给上层决定（它影响 `life` 里的清人时间）。
   * 这是被数据逼出来的口径，不是理论推演——所以留在这段注释里备查。
   */
  return Math.max(0, one);
}

/*
 * ── 相对战力（身价）的主项：**半平面集火模型**（B1，）──
 *
 * 这一段是三层共用的唯一一份"谁强"。它回答的是：
 * **把这支兵摆在会战正面，它一次交火能吃掉对面多少血量份额、自己扛得住几轮。**
 *
 * ── 旧公式废在哪（/ §2.10.5）────────────────
 *
 * 旧的是 `每回合伤害 × (1.5 × 能活几回合 + 0.5 × 白打回合) × 集火份额`，有三处硬伤：
 *   ① **伤害项没有分母**——"54 点打 100 血"和"54 点打 30 血"算一样；
 *   ② `能活几回合` 乘 1.5，**白打回合除以 6 再乘 0.5**，射程的价值被压到几乎为零
 *      （实测：5 代每个兵身价都比 4 代低，`eraLadder` 因此认为"升代没收益"）；
 *   ③ 集火项只按"人数"打折，**没有位置**的概念——而位置才是集火的全部。
 *
 * ── 新公式（每一项都能回到引擎）──────────────────────────
 *
 * 计算步骤，按顺序：
 *
 *   ① **半平面**：把对手放在我正前方、紧贴我（同格算射程 0 的世界里先不纠结，
 *      只看 `|dy| ≥ 1` 的那一侧）。半平面上一格 (dx, dy) 到它的曼哈顿距离是 `|dx| + |dy|`，
 *      所以我**要走到哪一格才打得到它**，是距离 = 我的射程 的所有点——**一条斜线**。
 *   ② **我能站几位**：那条斜线上有几个位置（= `slots`，阵型宽度封顶）。站满之后，
 *      一轮打出的伤害 = `每回合伤害 × 位置数`；**站得下的位置数由射程自己决定**
 *      （射程 1 → 3 位、射程 3 → 4 位、射程 4 → 5 位、射程 7 → 6 位，封顶 `FIT_W = 5~6`）。
 *      这就是"射程为什么强"的**唯一理由**：不是白打，是**同时打得着的人多**。
 *   ③ **它能站几位**：对称算一遍（它想打我，也要站在能打到我的那些格上）。
 *   ④ **一轮下来**：`我打掉的血量份额 = 我的每回合伤害 × 我的位置数 ÷ 它的总血量`
 *      （它的总血量 = 它一个兵的血，一次交火的对象是**一个兵**）。
 *      反过来得到它打掉我多少。两边一比就是"谁更占便宜"。
 *   ⑤ **能扛几轮**：`我的血 ÷ 它一轮的伤害`（含连发）。扛得越久，我这份输出越有可能落到第二、三个人身上。
 *   ⑥ **白打回合**：两边都还在朝对方走的那几轮，射程宽的一方**不受反击**。
 *      回合数 = 射程差 ÷ 被压制方的移动力（**移动力能把它补回来**，所以不能只看射程差）。
 *   ⑦ 最后一乘：`（每回合伤害 ÷ 它一兵的血）×（位置数占比）×（能扛轮数 + 白打轮数）`，
 *      取**它每一个兵的最小值**（对最难的对手能打成什么样）。
 *
 * 参考兵仍然是"这一代最贵/最厚/射程最远"三个，但**汇总方式改成"对着它这一代+
 * 下一代全部兵取平均"**——这是跨代能比的前提：升一代的意义就是"打下下一代"。
 */

/** 一回合的总伤害：单发伤害（带护甲/破甲）× 一回合几发（连发） */
function perTurnDamage(s: GameState, type: string, foe: string): number {
  return Math.max(0, dpsOf(s, type, foe));
}

/**
 * **它能挨几个人打**——只由两件事决定：**我的射程** 和 **我方有几个人**。
 *
 * ⚠️ 实测推翻了一个直觉。先把几何锁死：
 *
 *   · 目标站在第 `d` 排，我的人站第 `d+1`、`d+2` … 排（**人只能在它身后**），
 *     离它的距离 = `row + |dx|`；
 *   · 我方**每排最多 `FIT_W = 5` 个**（`dx = −2 … +2`）。
 *
 * 网格上数出来（人按"从近到远、每排补满"填）：
 *
 *   6 个人：射程 1 → 1 个位置；射程 2 → 3；射程 3 → 5；射程 4 及以上 → 6（人用完了）
 *   12 个人：射程 2 → 4；射程 3 → 8；射程 4 → 11；射程 5 → 12
 *
 * **结论：`d` 完全不影响这个数**（表里每一行 `d1…dN` 全一样）。原因很简单——
 * 目标每退一排，我这边就有一整排人彻底够不着它，但**我也可以整队往前走一排**；
 * 在"我方人够多、可以自由站位"这个前提下，它站第几排和挨几个人打无关。
 * 第一版和"修正后"的第二版都在这里算错：那两版让 `d` 影响结果，等于凭空发明了一个规则。
 *
 * 所以真正生效的只有两件事：**射程决定"够得着的位置数"**，**人数决定"最多几个人"**。
 * 两者取小，就是目标脸上平均挨几个人。
 *
 * ⚠️ 这条也说明："越近挨得越多"在**站位自由**时**不成立**——
 * 它成立于另一种情形：**我方站死、只能往一个方向补位**（比如守城时队伍被挤在城墙后）。
 * 那是一个**地形/阵型约束**下的结论，等身价稳定之后再单独做，别混进单兵身价里。
 */
/**
 * **平均每轮能有几个人开火**（实测口径，；`scripts/probe-fire.ts`）。
 *
 * 上面那段算的是"**敌人贴脸时**能站几个位置"（射程 3 → 5 个），那是**天花板**。
 * 但真实过程里敌人是**在 3~6 格外被慢慢磨死的**，按 6 人方阵（第 1 排 5 个、
 * 第 2 排 1 个）摆好数出来：
 *
 * | 敌人离最前排 | 1 格 | 2 格 | 3 格 | 4 格 | 5 格 | 6 格 | 平均 |
 * |---|---|---|---|---|---|---|---|
 * | 射程 3 | 6 | 4 | 1 | 0 | 0 | 0 | **1.83** |
 * | 射程 4 | 6 | 6 | 4 | 1 | 0 | 0 | **2.83** |
 * | 射程 5 | 6 | 6 | 6 | 4 | 1 | 0 | **3.83** |
 *
 * 规律：**队形的纵深吃掉射程**——站在第几排，就白扣几格。
 * 所以"能打到的位置数"要沿整个逼近过程摊平，不能拿贴脸那一刻当常态。
 */
function firingAvg(range: number, n: number): number {
  /* 我方队形：从第 1 排开始每排最多 FIT_W 个（和 probe-fire 同一套摆法） */
  const rowsOf: number[] = [];
  let left = n;
  let row = 1;
  while (left > 0) {
    const k = Math.min(FIT_W, left);
    for (let i = 0; i < k; i++) rowsOf.push(row);
    left -= k;
    row += 1;
  }
  /* ⚠️ **距离从 1 格扫到两倍射程**：
     原来只扫到"射程"为止，等于假设"对面永远在射程内"——
     可对面是**从射程外走进来的**，那几轮我方一个人都打不到。
     不把射程外那段算进来，射程就变成了"白送的人数"：
     射程 1 和射程 7 的平均开火人数只差 5.00 对 5.86，几乎一样。 */
  if (range <= 1) return 1; /* 射程 1：只能贴身，平均开火人数就是 1 */
  const maxD = Math.max(1, range * 2);
  let sum = 0;
  for (let d = 1; d <= maxD; d++) {
    let c = 0;
    for (const r of rowsOf) if (r + d - 1 <= range) c += 1;
    sum += c;
  }
  return sum / maxD; /* 可以是 0：射程外就是没人打得到 */
}

/**
 * 白打回合：射程差 ÷ **被压制方**的移动力。
 *
 * 移动力 4 的人一格就能抹平 2 格射程差，所以这个数经常不到 1 轮——
 * 它**必须**是"回合"，不是"格子"，否则近战兵快一点就白占便宜。
 * 返回 0 表示"没有白打可打"（射程不占优，或者被压制方一步就到）。
 */
function standRounds(s: GameState, mine: string, foe: string): number {
  const delta = (utype(s, mine).range ?? 1) - (utype(s, foe).range ?? 1);
  if (delta <= 0) return 0;
  return delta / Math.max(1, utype(s, foe).move ?? 2);
}

/**
 * **它要花几轮才够得着我**（0 = 一轮都不用，立刻够得着）。
 *
 * `foe` 是射程更远的那个（它射程 > 我的），`me` 是被压制的一方（我要走过去）。
 * 轮数 = 射程差 ÷ **被压制方的移动力**——移动力高的兵能把这个数压到 0 以下。
 * 返回值**夹在 0~1**：超过 1 轮的，说明对面一整轮都够不着，按"一整轮"算就够。
 */
function reachGap(s: GameState, foe: string, me: string): number {
  const gap = (utype(s, foe).range ?? 1) - (utype(s, me).range ?? 1);
  if (gap <= 0) return 0;
  /* **不夹到 1**：射程差 7、对面移动 2 → 3.5 轮够不着，那它对我的输出要按"少了 3.5 轮"算，
     而不是"少了 1 轮"。夹住会把远射程的优势抹平（实测夹住只有 85%，不夹 93%）。 */
  const rounds = gap / Math.max(1, utype(s, me).move ?? 2);
  return Math.max(0, rounds);
}

/**
 * **相对战力**（B1 第二版）：把这一步兵摆进半平面，看它一次交火能换掉对面多少。
 *
 * 顺序就是计算顺序（每一项都能回到引擎的一条规则）：
 *
 *   ① 我打它一轮多少伤害           `dmg`   = 单发（带护甲/破甲）× 连发
 *   ② 它打我一轮多少伤害           `foeDmg`= 同一套，反过来
 *   ③ **它挨几个人打**             `mine`  = `incomingAvg(我的射程, FIT_N)`
 *   ④ **我挨几个人打**             `theirs`= `incomingAvg(它的射程, FIT_N)`
 *   ⑤ 一轮下来换掉的血量份额       `share` = `dmg × mine ÷ 它的血`
 *   ⑥ 我能扛几轮                   `life`  = 我的血 ÷ (`foeDmg × theirs`)
 *   ⑦ 白打轮数                     `stand` = 射程差 ÷ 它（被压制方）的移动力
 *
 *   power = share × (life + W_STAND × stand)
 *
 * **为什么"位置数"从"我能站几位"改成"它挨几个人打"**：
 *
 * 第一版数的是"我射程远，所以我能站很多位"，那是在给自己记功劳，而且没有人数上限——
 * 射程 7 就敢算 29 个位置，等于说"7 代火箭炮一个人顶 29 个"。
 * 第二版问的是"**它**在我这半边挨几个人打"，同时受三重限制：
 * **我方几个人**（`FIT_N`）、**每排 5 个**、**它离我多近**。这三个才是战场上的真事。
 *
 * 而且这是**一次交火**的口径：它挨打的人数 ÷ 我挨打的人数，才是"谁更划算"。
 * 所以 `theirs` 进 `life` 的分母——被更多位置同时打，就等于血更薄。
 */
function combatPower(s: GameState, type: string, ref: string): number {
  const dmg = perTurnDamage(s, type, ref);
  if (dmg <= 0) return 0;
  const foeHp = Math.max(1, utype(s, ref).maxHp ?? 1);
  const myHp = Math.max(1, utype(s, type).maxHp ?? 1);
  const foeDmg = perTurnDamage(s, ref, type);

  /** 我这一轮能有几个人开火（我的射程决定；对面也一样，但它的人数在下面的除法里相消） */
  const mine = firingAvg(utype(s, type).range ?? 1, FIT_N);

  /* 一轮：它能打出 `dmg × mine` 点伤害，摊到它一兵的血上 = 这轮换掉的血量份额 */
  const share = (dmg * mine) / foeHp;
  /**
   * **我能扛几轮 = 我几轮能把它打光 ÷ 它几轮能把我打光**（B1，）。
   *
   * 原来是 `我的血 ÷ 它一轮的伤害`——血**线性**进入身价，于是血厚的兵被抬得离谱
   * （坦克 102 血，对步枪兵那一项算到 6 个兵的血量份额）。
   *
   * 现在换成**两个"清人时间"的比值**，这正是引擎里真实发生的事：
   *
   *   我清光它一队要几轮 = 它的血 ÷ (我的伤害 × 我的人)      ← 和"它的血"成正比，正常
   *   它清光我一队要几轮 = 我的血 ÷ (它的伤害 × 它的人)
   *   life = 后者 ÷ 前者   →  **血只影响"谁先被打光"，不再直接变成身价**
   *
   * 举个例子：坦克打步枪兵。坦克清 6 个步枪兵要 `6×38 ÷ 59 ≈ 4 轮`，
   * 步枪兵清 6 个坦克要 `6×102 ÷ 26 ≈ 24 轮` → 比值 6 倍。原来那个除法给的是 3.9 倍，
   * 因为它是"单挑被同一枪打死要几轮"，而真实的仗是**两队对着清**。
   */
  const myKillRounds = foeHp / Math.max(1e-9, dmg * FIT_N);
  const foeKillRounds = myHp / Math.max(1e-9, foeDmg * FIT_N);
  /**
   * **上限 4 轮**：一次交火的实际长度就是 3~5 轮（`probe-salvo` 里一轮清人、`duel` 打满 30 轮上限）。
   * 比"两队互相清"的比值大出 4 以上，多出来的部分**不会真的发生**——
   * 那时候对面早就换了打法或撤退了。封顶按实测扫出来（3 → 93%，4 → **94%**，5~24 → 93%）。
   */
  const life = foeDmg <= 0 ? 4 : Math.min(4, foeKillRounds / Math.max(1e-9, myKillRounds));
  /* 白打窗口：我射程更远时，对面走过来那几轮它打不回来 */
  const stand = standRounds(s, type, ref);
  /**
   * **够不着**（B1，）：它打我的时候，我离它有多远？
   *
   * 设它是射程 r_f、移动力 m_f 的一方。它朝我走，要走 `射程差 ÷ m_f` 轮才够得着我。
   * 这几轮里**它对我零输出**；所以"它够不着我的比例" = `1 − 这个轮数`（夹在 0~1）。
   *
   * 作用是**乘在我每轮的伤害上**：对方有大半时间打不着我，我这份输出就更值钱。
   * 实测这一项加在哪里差别很大（`probe-strength` 同一套对局）：
   *
   *   · 乘在"能扛几轮"上：谁强 91% → 85%（**更差**）——它把"扛"和"打"混成一件事；
   *   · 乘在"我每轮伤害"上：谁强 91% → **92%**、碾压档 92% → **94%**。
   *
   * 所以放在输出这一侧，和 `share` 相乘，别去动 `life`。
   */
  const reach = Math.max(0.05, 1 - reachGap(s, ref, type));
  return share * reach * (life + W_STAND * stand);
}

/**
 * **一支编队的战力**（编队是天然的计量单位）。
 *
 * 和"单兵身价"分开，因为有三件事只有**成群**才存在：
 *   ① **集火**：一个敌人顶多被 `focus(r)` 个人同时打（`r²`，见 `focusOf`）；
 *   ② **排队**：能同时出手的人被"槽位"卡住 —— `slots = min(N, focus × 敌人数)`；
 *   ③ **白打的复利**：射程宽的一方在对方走过来那几轮里**不受反击**，
 *      打掉的人会让对方后面每一轮都少一份输出（这才是平方律的那一半）。
 *
 * 做法是**离散递推**（最多 10 轮，每轮双方各结算一次），不是解析式——
 * 因为复利本来就是一环扣一环，写成闭式容易算错，也不好看懂。
 *
 * 输入是**兵种 id 的列表**（不是单位实例）：决定层问的是"这 5 个人 + 那 6 个人谁强"，
 * 手上还没有"谁站在哪"的细节。要按残血算，调用方先把虚弱的人剔掉。
 */
export function squadDuel(
  s: GameState,
  mine: string[],
  foes: string[],
  maxRounds = 10,
): { mine: number; foes: number; rounds: number } {
  const army = (types: string[], other: string[]) => {
    if (types.length === 0) return null;
    const avg = (f: (t: string) => number): number => types.reduce((n, t) => n + f(t), 0) / types.length;
    /* 对"对面平均水平"的一套数：单发、每回合发数、血量、射程、移动力 */
    const perHit = avg((t) => {
      const one = other[0] ?? t;
      return Math.max(
        1,
        previewAttack(
          s,
          { id: '__a', owner: s.current, type: t, x: 0, y: 0, hp: utype(s, t).maxHp ?? 1 } as Unit,
          { id: '__b', owner: s.current, type: one, x: 1, y: 0, hp: utype(s, one).maxHp ?? 1 } as Unit,
        ).toDefender,
      );
    });
    return {
      n: types.length,
      perHit,
      perTurn: avg((t) => attacksPerTurn(s, { id: '__c', owner: s.current, type: t, x: 0, y: 0, hp: 1 } as Unit)),
      hp: avg((t) => utype(s, t).maxHp ?? 1),
      range: avg((t) => utype(s, t).range ?? 1),
      move: avg((t) => utype(s, t).move ?? 2),
    };
  };
  const A = army(mine, foes);
  const B = army(foes, mine);
  if (!A) return { mine: 0, foes: foes.length, rounds: 0 };
  if (!B) return { mine: mine.length, foes: 0, rounds: 0 };

  /* 白打：射程宽的走在前面，对方要走 `Δ ÷ 它移动力` 轮才还得了手 */
  const delta = A.range - B.range;
  const freeForA = delta > 0 ? Math.ceil(delta / Math.max(1, B.move)) : 0;
  const freeForB = delta < 0 ? Math.ceil(-delta / Math.max(1, A.move)) : 0;

  let na = A.n;
  let nb = B.n;
  for (let r = 1; r <= maxRounds && na > 0 && nb > 0; r++) {
    /*
     * ── 集火槽位 ────────────────────
     *
     * 原来写的是 `slot = min(我人数, focus(射程) × 敌人数)`，**这是错的**。
     *
     * `focus × 敌人数` 的意思是"全场能站几个人打"，但**`min(我人数, …)` 之后
     * 只要 `focus × 敌人数 ≥ 我人数`，槽位就等于"全员开火"**——集火上限完全失效。
     *
     * 实测症状（`S-012`）：10 个弩兵打 3 个装甲车，`focus(3)×3 = 27 > 10`，
     * 于是 10 人全开火 → 一轮 `10 × 17 = 170` 伤害 → **1 轮清完 3 个装甲车**。
     * 同配置 3 装甲车打 3 装甲车，也变成"我方剩 2、敌方全灭"（不该一边倒）。
     *
     * 正确的式子：**开火人数上限 = 射程格子数（`focus(r)`），不是再乘敌人数**。
     * `focus(r)` 本身就是"一个目标最多被几个人围着打"（r² 格，再被宽度和人数截断），
     * 它已经是**总开火能力**了。
     *
     * 多目标时的真实情况：每个敌人各被最多 `focus(r)` 个人打，但**同一个人只能打一个目标**，
     * 所以全场开火人数 ≤ min(我人数, focus(r) × 敌人数)。
     * 这个上限是对的；错的是它**等于"全员"**——因为一个兵打完还能去打另一个吗？不能。
     * 所以上一轮的 `na` 已经把它卡住了，不需要再乘 nb。
     */
    /*
     * **同一轮双方同时结算**（修正过一个 bug）。
     *
     * 原来是"我方先打完、对方再打"，于是**后手的一方用已经残了的人数开火**——
     * 同配置 3v3 变成 "我剩 2.3、敌剩 0"。真实战斗是同一轮里双方同时出手。
     *
     * 所以两个槽位都用**本轮开始时**的人数算，伤害同时扣。
     */
    const na0 = na;
    const nb0 = nb;
    /*
     * **槽位 = min(我方人数, 集火格数 × 敌人数)**（曾经删掉 `× 敌人数`，后来改回来）。
     *
     * 17:00 那一版我把 `× 敌人数` 删掉了，理由是"10 弩兵 1 轮清完 3 装甲车"不合理。
     * **那个理由站不住**：10 打 3 时 `min(10, 9×3=27) = 10`，10 人全开火，
     * 伤害 `10×17 = 170` > 敌血 `162` —— **数学上确实能清完**。
     *
     * 真正不合理的地方不在这个式子，在**模型之外**：
     * 那 10 个弩兵**造不出来、也走不到位**。
     *
     * 所以：
     *   ① **这个式子改回来**（每个目标最多挨 focus(r) 个人打，总槽位 = focus × 敌人数）；
     *   ② "造不造得出来"是**另一层**，由 `spawnCapacity` / 回合数决定，不混进对战模型。
     */
    /*
     * ⚠️ **但 ① 本身还是错的**（修）。
     *
     * 18:10 我把它改回来之后，10 弩兵打 3 装甲车仍然是"10 人全开火、一轮清完"——
     * 因为 `focus(3)=9`、`9×3=27 > 10`，`min` 永远是人数。**集火上限完全没生效。**
     *
     * 而"10 个人同时打一个目标"在几何上不可能：距离 ≤3 只有 9 格，
     * 再被阵型宽度和纵深吃掉，能同时开火的人数就是 `firingSlots` 给的那个数。
     *
     * 所以槽位 = **真正站在能打到的位置上的人数**（`firingSlots`），
     * 再被总攻次数封顶（`attacksPerTurn`：一轮能开几枪，换目标也在这几枪之内）。
     * **不乘敌人数**——乘上去就等于承认"一个人一轮能打遍全场"。
     */
    const slotA = Math.min(na0, Math.max(1, firingSlots(A.range, na0, FIT_W) * A.perTurn));
    /*
     * **按血量比例结算，不按"个"取整**。
     *
     * 原来写 `killB = floor(伤害 ÷ 敌血)`——**"差一点"会变成"一个都杀不掉"**，
     * 然后优势滚雪球。实测 3 个装甲车打 3 个装甲车：
     *
     *     R1 A 3人开火 → 杀 B 1 个
     *     R1 B 2人开火 → 杀 A 1 个
     *     R2 A 2人开火 → 杀 B 1 个
     *     R2 B 1人开火 → 杀 A **0** 个     ← 差一点，白打
     *     R3 A 2人开火 → 杀 B 1 个  → **A 剩 2，B 全灭**
     *
     * **同配置对打不该一边倒。** 真实战斗里血量是连续掉的。
     *
     * 改成：打掉的血量 ÷ 对方总血 = 打掉了多少比例的人数。
     * 于是 3v3 会对称地两败俱伤，10 弩兵也不会一轮清完 3 个装甲车。
     */
    /*
     * **打掉的比例要乘一个"目标还能站几个人"**。
     *
     * 上面那条"按血量比例结算"修好了取整，但**漏了一件事**：一个目标挨满了就该换下一个。
     *
     * 实测 `S-012`：10 个弩兵打 3 个装甲车，一轮伤害 `8 × 17 = 136`，
     * 而 3 个装甲车总血 **162** → 只打掉 0.84 个 → 还剩 2.16 个 → 下一轮又是 136 伤……
     * **等于"3 个满血目标"永远凑在脸上**，10 个弩兵要 2 轮才结束，于是"剩 4.75 个弩兵"，
     * 比 6 个火枪兵（1 轮清完）还好看——这就是文档 1a 记的那个偏差。
     *
     * 真实情况：第一轮把 2 个装甲车打穿之后，打击面立刻空出来，剩下的火力落到第 3 个身上。
     * 所以"这一轮打掉了几个"用的是**当前还站着的目标数**（`nb0` 已经被上一轮的损失扣过），
     * 而 `lost` 的上限是"还站着的目标数"——一个目标被打穿，火力就转下一个。
     */
    const dmgA = slotA * A.perHit * A.perTurn;
    const lostB = Math.min(nb0, dmgA / Math.max(1, B.hp));
    /* 对方这一轮能不能还手（射程窄的一方要走过来） */
    const canHitBackA = r > freeForA;
    const slotB = canHitBackA ? Math.min(nb0, Math.max(1, firingSlots(B.range, nb0, FIT_W) * B.perTurn)) : 0;
    const dmgB = slotB * B.perHit * B.perTurn;
    const lostA = Math.min(na0, dmgB / Math.max(1, A.hp));
    /* 同时扣 */
    nb = nb0 - lostB;
    na = na0 - lostA;
    /* **浮点残留当 0**：`4.0/54 × 17` 会留下 1e-5 量级的值，
       两边都"还剩 0.00002 个"，于是 never 归零、打满 12 轮。 */
    if (na <= 1e-3) na = 0;
    if (nb <= 1e-3) nb = 0;
    if (nb <= 0 && na <= 0) return { mine: 0, foes: 0, rounds: r }; /* 同归于尽 */
    if (nb <= 0) return { mine: na, foes: 0, rounds: r };
    if (na <= 0) return { mine: 0, foes: nb, rounds: r };
    if (!canHitBackA) continue;
    if (r <= freeForB) continue;
  }
  return { mine: na, foes: nb, rounds: maxRounds };
}

/** 一个已存在单位的身价：按剩余血量打折 */
export function unitWorth(s: GameState, u: { type: string; hp: number }): number {
  const d = utype(s, u.type);
  return unitWorthOfType(s, u.type) * (u.hp / Math.max(1, d.maxHp ?? 1));
}

/** 一座城在这一局里的角色——**只有这一个口径** */
export type CityRole =
  /** 自家最后一座城：丢了就输 */
  | 'home'
  /** 离敌人近、且敌人有兵能到：要守 */
  | 'threatened'
  /** 离敌人近但我方有兵压着：可以往前推的跳板 */
  | 'front'
  /** 离敌人远：产兵的地方 */
  | 'safe';

export interface CityInfo {
  city: City;
  role: CityRole;
  /** 到最近的敌城，占几回合（走不到 = Infinity） */
  distToFoeCity: number;
  /**
   * **敌人最快几回合能摸到这座城**（敌战斗单位里最快的那一个，按它自己的移动力）。
   * `Infinity` = 场上没有敌人的兵，或者路被水山堵死。
   *
   * 取代了原来的 `distToFoeArmy`（那个是"城到敌军的格数"）。格数没法当判断用：
   * 3 格的近战和 3 格的炮兵完全不是一回事，而且"隔一条河"和"隔一片平原"的
   * 3 格也差得远。回合数是这一局里唯一可比的尺度。
   */
  foeEta: number;
  /** 我的战斗单位里，几回合内能赶到这座城的（守军潜力） */
  defenders: number;
}

/** 认领表里的一条：某块地、派什么兵、能产多少、走过去要几回合、多少钱 */
/**
 * **战斗计划**（第 2 件）：一个目标代 + 一份买兵清单 + 打完的战果。
 * 由 `world.battlePlan()` 算；**只给数，不替决定层做选择**。
 */
export interface BattlePlanOpts {
  /** 手数：敌人几手后到（这批兵必须在这之前成军） */
  turns: number;
  /** 能花的钱（含这一手手上的和接下来几手的收入） */
  gold: number;
  /**
   * 眼前这群敌人（兵种 id，可重复）。
   * **空数组 = 没有敌情** → 这个函数不起作用（返回 `undefined`），
   * 因为"没有敌人"时"打完还剩几个"这个量没有意义。
   */
  foes: string[];
  /** 每手收入（钱会滚雪球，不算它会把"攒钱升级"算成永远不可能） */
  income?: number;
}

export interface BattleOption {
  /** 目标代（= 当前代表示"不升"） */
  era: number;
  /** 升到这一代的累计费 */
  cost: number;
  /** 这一手买得起 / 造得出的清单（兵种 id，可重复，按买的顺序） */
  buys: string[];
  /** `buys` 一共花多少钱 */
  spend: number;
  /** **打完我方还剩几个**——判"哪个代更好"就看这一个数 */
  left: number;
  /** 敌人还剩几个（0 = 清干净了） */
  foesLeft: number;
  /** 打了几轮（没打完 = 上限） */
  rounds: number;
  /** 这张清单里每个兵种各几个（打印用） */
  mix: Array<{ type: string; n: number }>;
}

export interface BattlePlan {
  /** 按 **`left` 从高到低** 排（平手时花钱少的在前） */
  options: BattleOption[];
  /** 最好的一档（`options[0]`）；空数组时是 `undefined` */
  best?: BattleOption;
}

export interface EconSpot {
  /** 兵种——**是这块地的属性**（森林→伐木工、丘陵→牧民、平原→农民） */
  type: string;
  x: number;
  y: number;
  /** 站上去每回合产多少金 */
  yield: number;
  /** 从城走过去要几回合（按这个兵种自己的地形消耗和移动力） */
  turns: number;
  /** 造价 */
  gold: number;
  /** 这块地离哪座城近（配岗要按城分组，不然会把 A 城的岗派给 B 城出生的兵） */
  cityId: string;
}

/**
 * **这座城还能撑几轮**（D3，）。
 *
 * 全项目唯一一份"守得住吗"的算术。决定层要在计划层之前回答"这座城要不要救"，
 * 而"救不救得了"取决于"还能撑几轮"——所以这个数必须在这里算一次，别处只许读。
 */
export interface CityStand {
  /** 按当前局面还能撑几回合（`Infinity` = 没人能打塌它） */
  rounds: number;
  /** 升一级之后还能撑几回合（`undefined` = 这一局升不了 / 到顶了） */
  roundsAfterUpgrade?: number;
  /**
   * 每一轮砸在城上的伤害，**下标就是回合号 − 1**（前面的 0 = 那几轮还没人够得着）。
   * 留它是为了让"人工手算能对上"——判据错了第一眼就能发现。
   */
  incoming: number[];
  /** 有几个敌人的伤害真的落得到城上（打不动的、走不到的不算） */
  threats: number;
  /** 最快的那一个第几回合第一次开火（`Infinity` = 没人到得了） */
  firstAt: number;
}

/**
 * **这座城守得住吗**（W3.6 第 3b 步，；拆成三档）。
 *
 * 用户定的口径：判据是"**现有守城部队 + 这座城自己的产能，挡不住**"，
 * 不是"全军总身价被压到对手的几成"——后者是全军比较，回答不了"这一座城要不要救"。
 *
 * ── 为什么要三档 ────────────────────────
 *
 * 原来只有"守得住 / 守不住"两档，而"守得住"里数的是**窗口内能赶回来的所有人**。
 * 结果是一个自证的循环：外面的兵越多、离城越近 → 守军身价越高 → 判"挡得住" →
 * 决定层不派人回去 → 城掉到 0（实测 900 局：城只剩 33 血时还写着"守军 448 ≥ 来犯 121"，
 * 28 手城塌，`defend` 一次都没出现）。
 *
 * 现在把"人在哪"拆开数，中间加一档：
 *   · **在场**（1 手内能到）：这一档才配叫"挡得住"；
 *   · **需要增援**：在场不够，但**在场 + 窗口内能赶回来的**够 —— 这一档必须派人回去，
 *     而且要**整队回**（编队任务从"打某城"改成"守某城"），不是稀稀拉拉调个人；
 *   · **守不住**：连"在场 + 能回来的"都不够。
 *
 * 三档各自对应一个动作，判据全是数：hold → 不动；reinforce → 召回编队；lose → 召回（保命）。
 */
export type DefendState = 'hold' | 'reinforce' | 'lose';

export interface DefendOutlook {
  /** 三档：守得住 / 需要增援 / 守不住 */
  state: DefendState;
  /** 兼容字段：`state === 'hold'` */
  hold: boolean;
  /** 城还能撑几轮（`Infinity` = 没人打得塌） */
  rounds: number;
  /** 判据用的时间窗（轮）——只数这个窗口内赶得到的人，产能也只在这个窗口内累计 */
  window: number;
  /** **已经在城边**（1 手内能到）的守军身价 */
  onSiteWorth: number;
  /** 1 手以外、窗口内能赶回来的**增援**身价（不含在场的那部分） */
  incomingWorth: number;
  /** 场上所有人的身价之和（在场 + 增援） */
  defWorth: number;
  /** 这个窗口内能造出来的兵折成身价 */
  makeWorth: number;
  /** 这个窗口内赶得到的敌方战斗单位身价 */
  foeWorth: number;
  /** 有几个敌人的伤害真的落得到城上 */
  threats: number;
  /**
   * **敌人第几手开始打这座城**（`Infinity` = 打不着）。
   *
   * 和 `rounds` 在同一条时间轴上：`firstAt` 是"开始挨打"，`rounds` 是"塌"。
   * 决定层用它判"回不来得及"，而不是等门口真的站了人。
   */
  firstAt: number;
  /**
   * **是不是"提前"判出来的危险**：城里没人、敌人却在我赶到之前就会开打。
   *
   * 决定层用它决定要不要绕开"城的角色门"——角色门只在敌人贴脸（1 手内）时才认威胁，
   * 提前量是另一条路，所以必须显式标出来，不能默默改变所有城的判定。
   */
  early: boolean;
  /** 一句话，进决定理由 */
  why: string;
}

/**
 * **这条路过不过得去、过不去要从哪架桥**（W4-4d-1，；只观测）。
 *
 * 学 v3 的三条口径：
 *   · **判据只有"走不走得通"**（地形连通性），不数"造了几座桥"——
 *     认桥数量时 8 座桥有 0 座真的接通（在湖里填、在河湾抄近路）；
 *   · 渡口取**最窄**的那一段水面，不是"我脚下最近的水面"（后者会在湖心架桥）；
 *   · 铺桥要**接着上次的方向**，所以渡口带方向。
 */
export interface BridgeOutlook {
  /** 走得到吗：我方有单位能走到城下（地形连通性，不看桥的数量） */
  reach: boolean;
  /** 走不到时：最窄的渡口。`dir` = 铺桥方向（从 `x,y` 往对岸） */
  crossing?: { x: number; y: number; dir: [number, number]; cells: number };
  /** 铺完要几格、多少钱、多少工时（木桥；时代高了可换石桥/钢桥，这里先按最便宜算） */
  cost?: { cells: number; gold: number; work: number };
  /** 一句话，进日志/理由 */
  why: string;
}

/**
 * **一个时代的一步**。`eraLadder(城)` 的返回值。
 *
 * 它是**枚举**，不是选择：这里只回答"如果升到这一代，累计要花多少、那一代每格能放多强的兵"。
 * 选哪一代是决定层的事（`decide.ts`）——"枚举属于服务层，选择属于决定层"。
 */
export interface EraStep {
  era: number;
  /** 从**上一代**升到这一代要多少金（第 0 步 = 当前代，0） */
  cost: number;
  /** 从当前代升到这一代**累计**要多少金 */
  acc: number;
  /** 这一代"每格战力最强"的那个兵种（已排除水兵） */
  type: string;
  /** 它的单价 */
  gold: number;
  /** 它的每格战力（`unitWorthOfType`） */
  worth: number;
  /**
   * **这一代城的收入/轮**（`eraDef(era).cityIncome`）——升级的**延迟收益**之一。
   *
   * 升级是多功能的：立刻生效的是城的护甲和回血，延迟生效的是
   * "能造更强的经济单位和军事单位"。城血/护甲在 `cityStand().roundsAfterUpgrade` 里；
   * 这里补的是"经济"那一路。
   */
  income: number;
}

export interface World {
  me: PlayerId;
  foe: PlayerId;
  w: number;
  h: number;
  cities: CityInfo[];
  myCities: City[];
  foeCities: City[];
  /**
   * **我方视野里的废墟**（`ruined` 的城）。接管它要付 `ruinCost`。
   *
   * 单独列出来，是因为"敌城"和"敌城的废墟"要办的事完全不同：
   * 前者是打掉，后者是塞钱 + 走进去。混在 `foeCities` 里会让"城血 0"被当成"打完了"——
   * S-001 就是这么卡的：城打空之后还在 press，继续造兵，把 248 金花光，永远接管不了。
   */
  ruins: City[];
  /** 接管一座废墟要多少钱（引擎的 `rebuildCost`，纯函数，不拍数） */
  ruinCost(city: City): number;
  /**
   * **能威胁到这座废墟的敌人**：这一步能走到废墟格边、并且打得到它。
   *
   * 用距离场 + 它自己的移动力/射程算，不是"半径 N 格"。
   * 清场要清的就是这一批——清完它才敢站在那儿掏钱。
   */
  ruinThreats(city: City): Unit[];
  /**
   * **敌人最快几回合能摸到这一格**（按敌战斗单位自己的移动力，绕水绕山）。
   * `Infinity` = 场上没有敌人的兵，或者路被地形堵死。
   *
   * 这是全项目唯一的"威胁口径"。想知道"这座城危不危险""这一手要不要回去守"，
   * 一律读它，别拿曼哈顿距离自己比——格数在"隔一条河"和"隔一片平原"上是一回事，
   * 在"近战三格"和"炮兵三格"上又不是一回事。
   */
  foeEta(p: { x: number; y: number }): number;
  /** 能走进废墟接管的兵：地面、活着、不是建筑 */
  captureCandidates(): Unit[];
  /** 战斗 / 经济单位，按"离敌人由近到远"排好序（上层不用再排） */
  myCombat: Unit[];
  myEcon: Unit[];
  /** 我方的建造单位（`category === 'builder'`）——架桥要它们 */
  myBuilders: Unit[];
  foeCombat: Unit[];
  /**
   * **需求表**（批 1，）：这一手"谁要哪一格"。
   *
   * `keepClear` 现在是它的并集（`keepClearOf`），不再是手写几何。批 2 起 `want`/`rank`
   * 才开始被读；现在它们只是标注。见 `src/core/v4/needs.ts` 顶部。
   */
  needs: Need[];
  /** 这几格必须空出来（产兵格 + 城门口）。**由需求表拼出来**，别再单独手写一份 */
  keepClear: number[];
  /** 从某格到某格要走几回合；走不到 = Infinity */
  marchTurns(from: { x: number; y: number }, to: { x: number; y: number }): number;
  /**
   * 按**指定的移动力**算几回合（`marchTurns` 固定按我方战斗兵的中位速度）。
   *
   * 为什么需要：整队行军的速度**不是中位数，是最慢的那个**——快的必须等慢的，
   * 慢的不会因为队里有骑兵就变快。C1 第一版用 `marchTurns` 给全队算，队里
   * 每个人都得同一个数，`Math.max(最慢)` 就是空转。
   */
  marchTurnsOf(from: { x: number; y: number }, to: { x: number; y: number }, move: number): number;
  /**
   * 从 `p` 出发的**真实回合数距离场**（引擎的 BFS，带缓存）。
   *
   * 为什么需要它：`stepToward` 原来按直线距离挑落点，遇到河就全错——
   * 直线距离说"往东一格更近"，可东边是水，得绕桥（S-005 过河 4→1 就是这么掉的）。
   * 引擎本来就算得出真实步数，用它挑落点最省事，也不会再和规则脱节。
   */
  turnsFrom(p: { x: number; y: number }): Float64Array;
  /* ── 预警───────────────────────────
   *
   * 四件东西，**一处回答**：等时线、`T_def`、预警点、覆盖。
   * 只算，不决定；谁派不派兵是决定层的事。
   */
  /**
   * **敌人从某一格走回这座城要几手**（等时线的原料）。
   *
   * 按**敌方的移动力**摊开；一个敌人都看不见时，按我方速度当镜像
   * （没有信息就按和自己一样快估算）。
   */
  raidTurns(city: City): Float64Array;
  /** 用来摊这张场的手数口径（日志/理由里要说清是按谁的速度算的） */
  raidMove: number;
  /**
   * **我组织守军还要几手**（0 = 现在就能守住；`Infinity` = 组织不出来）。
   *
   * 两笔账取小的那个：
   *   · **补新兵**：缺口身价 → 要造几个 → 钱（存量 + **每回合收入**）和产兵格谁先卡住；
   *   · **把现有的兵调回来**：最近的那支走到城要几手。
   *
   * ⚠️ "产能"指**每回合收入的金币**，不是金币存量（存量只影响第一手能不能立刻买）。
   */
  alertNeed(city: City): number;
  /**
   * **预警点**：走廊（敌城 → 我城的真实最短路）上第一个"敌人 `alertNeed` 手内能到城"的格，
   * 再朝敌城方向退到"那一格刚好落在视野边缘"的位置。
   *
   * `feasible = false` 有两种原因，结论相同（这条来路来不及预警 / 组织不出守军）：
   * 敌城太近（连在城门口看见都来不及）、地形走不通、或者根本造不出兵。
   */
  watchSpot(city: City, foeCity: City, vision: number): {
    at?: { x: number; y: number };
    edge?: { x: number; y: number };
    feasible: boolean;
    why: string;
  };
  /** 那个位置**现在**有人看得见吗（用引擎的 `canSeeTile`，和开火/记账同一个口径） */
  alertCover(at: { x: number; y: number }): boolean;
  /**
   * 从 `p` 出发的**按格计步**距离场（每格 1 步，仍然绕水/山）。
   *
   * 为什么不能用 `turnsFrom`：那是**回合数**（兵一回合走 2 格），一格范围内的
   * 十几格全是同一个值，`stepToward` 的"更近"就分不出大小，选点变成随机
   * （S-011 实测：全队漂到西北角）。
   */
  stepsFrom(p: { x: number; y: number }): Float64Array;
  /** 城的角色（同一份缓存） */
  roleOf(city: City): CityRole;
  /**
   * **这座城还能撑几轮**：按"每一轮真能开火的人"逐轮推进，
   * 顺带给出"升一级之后还能撑几轮"。见 `CityStand`。
   */
  cityStand(city: City): CityStand;
  /**
   * **守得住吗**：守军 + 产能 vs 来犯，时间窗 = 城还能撑几轮。
   * 一处实现，两个读者：决定层判"要不要守"、计划层判"这支队回不回得去"。
   */
  /**
   * `skip` = **不算守军的人**（已经被编队派去进攻别人的兵）。
   * 不算进来是因为它们人不在、也不会回来——和 v1「换家」那条"着力点"是同一个事实。
   */
  defensible(city: City, skip?: ReadonlySet<string>): DefendOutlook;
  /** **过不过得去、过不去从哪架桥**（W4-4d-1） */
  bridgeOutlook(city: City): BridgeOutlook;
  /**
   * **这条路依赖桥吗**（W4-4d-3，）：**忽略已经铺好的桥面**再问一次连通性。
   *
   * 走不到 → 说明"必须过桥"，那就得给修桥留钱：实战里桥被打塌、反复重修是常事，
   * 而 以前会把钱在"打得顺"的那几手全变成兵，桥一塌一分钱都拿不出来
   * （`P-2-03` 实测：900 金在桥通后的 10 手里造了 8 个兵，桥被打掉后修不起）。
   */
  needsBridge(city: City): boolean;
  /**
   * **能同时打到这座城、又站得下人的格数**（W3 上限，）。
   *
   * 这是"一批最多送几个才有用"的几何上限：第 N 个人站上去也打不到城，那他就是排队。
   * 用"到城的步数 ≤ 我方射程"数出来，不是拍的数；城格本身不算（那是城，不是站位）。
   */
  siegeSeats(city: City): number;
  /**
   * **一条线的三个存量**（W1 影子模式，）：能打到城的人 / 还在路上的人 /
   * 这一回合能造出几个。
   *
   * 只观测，不接任何判断——它存在的意义是先把数打出来，看"来不及"到底有多普遍、
   * 一波到底几手（见 `docs/DESIGN-LANES-WAVES-.md` 的 W1）。
   *
   * 口径：
   *   · `front`：`ids` 里到任意一格城的**步数 ≤ 自己的射程**（这一回合就能攻城）；
   *   · `engaged`：原地就能打到**某个敌兵**的人数。和 `front` 一起回答"这支队算不算进入交战"——
   *     只要一方成立就是。为什么不能只看 `front`：进城前先和守军接火是常态，
   *     那时候按 `front` 会判成"还在路上"。
   *   · `road`：走得到但两个都不成立（在途）；
   *   · `make`：空产兵格 × 钱够几个（取小）。这是"每回合能造出几个"的上限，
   *     钱和格子任一不够都算。
   */
  laneStats(ids: string[], city: City): { front: number; road: number; make: number; engaged: number };
  /**
   * **已经到"前线"的那批人是谁**（W1，）：能打到城的 + 已接火的。
   *
   * 为什么要有"是谁"而不只是"几个"：**通过量必须按人去重**。
   * 一条线的通过量不是几何量（代码里没有"路"这个对象），它是在**终点边界上**量的到货率：
   * 这一手有多少个**新的**人第一次进入前线。只看"前线人数"会把它和伤亡、补人混在一起。
   */
  contacts(ids: string[], city: City): string[];
  /**
   * **升级阶梯**：从当前代往上，每一代"累计升级价 + 每格最强的兵 + 单价"。
   *
   * 只枚举，不选。决定层拿它去比"哪一代的总战力最大"（闸 B 的判据）。
   * 升不动（路线封着 / 到顶）就到此为止——所以数组长度不固定，至少 1 个（当前代）。
   */
  eraLadder(city: City): EraStep[];
  /**
   * **发展期还有几手**（D4a，地图兜底那一路）：双方非废墟城之间的最小步数 ÷ 当代众数移动力。
   *
   * 决定层需要它（闸 B 的"钱花不完"要乘剩余手数），而决定层跑在编队之前，
   * 拿不到 `planHorizon` 的编队结果。**这里给的和 `planHorizon` 的 `map` 来源是同一个数**。
   */
  developLeft(): { left: number; fromCityId: string; cityId: string; move: number; steps: number; via: 'city' | 'field' | 'map' } | undefined;
  /**
   * **还能安稳发展几手**。
   *
   * ── 为什么要它（`developLeft` 被错用了一整轮）──────────
   *
   * `developLeft().left` 算的是"**我的兵走到敌城要几手**"，
   * 但它被当成"**我还能发展几手**"用在了升级 / 攒钱 / 威胁判断里。
   *
   * 实测（`E-2-01`）：`left = 9`（17 步 ÷ 2 速），而当时**敌兵 0、城角色 `home`**。
   * 9 手一点都不紧迫，`eraTarget` 却判"9 手里升级不划算" → 不升级 →
   * 城停在 2 代 → 只能造 1 代经济兵 → 经济永远追不上人（四十五）。
   *
   * **自我实现的悲观**：按 9 手规划 → 觉得升代不划算 → 不升 → 真的只能打 9 手。
   *
   * ── 新量的定义 ────────────────────────────────────────
   *
   * 发展期不给"上限"这个数——人不会给自己定发展上限，
   * 会一直铺到"**观察到对面产能远低于自己，才组织主力攻击**"。
   *
   * 所以发展期不是"走到敌城"结束，而是"**守不住**"结束：
   *
   *   城守得住（`defensible` 全部 `hold`）→ 发展期的长度 = **工程上界**
   *   守不住                              → 0（立刻转守）
   *
   * **工程上界** = 地图边长 × 2（24×24 → 48 手）。
   * 它**不是"人的习惯"**，是"算式的需要"——`eraTarget` 里做的是
   * `产出 × 剩余手数 ÷ 造价`，`剩余手数` 取 `Infinity` 会变成 `Infinity × 0 = NaN`。
   * 这个上界只影响"最远能规划到哪"，**不影响实际行为**（因为真到那个手数时局面早变了）。
   *
   * ── 为什么不是 `foeEta`（敌人几手能到）──────────────
   *
   * 用 `foeEta` 判会偏悲观：来的往往只是骚扰，对策是"造够应付的兵、剩下的钱继续基建"。
   * 骚扰**不该**结束发展期，只有"守不住"才结束。
   *
   * ── `left` 还剩什么用 ──────────────────────────
   *
   * `developLeft` 本身**没有删**：它是"出主力之后走到敌城要几手"，
   * 那是进攻规划的正当输入。只是**不该用来卡发展期**。
   */
  developTurns(): number;
  /**
   * **这是骚扰还是进攻**——**只读探针用**，暂不接任何判断。
   *
   * 城全部 `hold`（守得住）且最近敌兵 `RAID_ETA` 手内能到 → 这是骚扰，不是亡国。
   * 返回来犯的个数、身价合计、以及几个正在咬经济兵。
   */
  raid(): { foes: number; onEcon: number; worth: number } | undefined;
  /**
   * **这几种回合内最多能造出几个兵**。
   *
   * ── 为什么需要────────────────
   *
   * > 另一方面就是**在这种紧急情况下产兵格有限，来不及造出足够多的兵**。
   *
   * `squadDuel` 只回答"n 个 X 打 m 个 Y 谁赢"，**不管这 n 个 X 造不造得出来**。
   * 实测 `S-012`：**一回合最多造 3 个兵**（2×2 的城，4 格里有 1 格被占就走了 3 个）。
   *
   * 所以"10 个弩兵"是个假选项——最快 4 回合才凑齐，那时城已经掉了。
   *
   * ── 怎么算 ───────────────────────────────────────
   *
   *   `可造数 = 产兵格数 × 回合数`（每格每回合 1 个）
   *
   * 三件事都**不拍系数**：
   *   · 产兵格数 = `recruitSpawnCells`（引擎的实数）；
   *   · 回合数 = 调用方给的"还剩几手"；
   *   · 再被钱封顶（买不起就停下）。
   *
   * ⚠️ 没算"兵造出来之后还要走过去"——那一层是走位，不是产能。
   * 所以这个数是**上限**，真实能投入的更少。
   */
  buildable(unitTypeId: string, turns: number, gold?: number): number;
  /**
   * **"这几手内实际能打出来的效果"**——
   * 这是身价的**对局版**，替代"6 人队身价"用在采购排序上。
   *
   * ── 为什么不能直接用 `unitWorthOfType` ──────────────
   *
   * `unitWorthOfType` 算的是「**6 个 X 对 6 个 Y**」的比值（`FIT_N = 6`），
   * 所以：
   *   · 它是**队**的强度，**不能相加**；
   *   · 它假设 **Y 是"池子中位数"敌人**，不看你眼前这 3 个装甲车；
   *   · 它**不管你能不能造出来**。
   *
   * ── 这个函数怎么算 ──────────────────────────────
   *
   * ```
   * n    = buildable(兵种, 回合数, 钱)            ← 产能上界
   * 结果 = squadDuel(该兵种 × n, 眼前敌兵)        ← 逐轮对战
   * 身价 = 结果.mine ÷ n                          ← 每个兵摊到的"打剩多少"
   * ```
   *
   * **不是"1 个兵多强"，是"这个兵种按我能买的量、打眼前这群敌人，摊下来多强"。**
   *
   * 三个都是现成的量：产能（`buildable`）、对战（`squadDuel`）、敌兵（`foeCombat`）。
   *
   * ⚠️ 返回 0 表示"这个兵种打眼前这群人一个都剩不下"——采购时会排到最后，
   * 但**不剔除**（还有"充数"和"防溅射"的情况，见 `recruitAction` 的 `canPad`）。
   */
  matchupWorth(unitTypeId: string, turns: number, gold?: number): number;
  /**
   * **"这仗到底打不打得赢、打完还剩几个"——按升到第几代 × 买什么兵求最大**
   * 。
   *
   * ── 它替代了什么 ──────────────────────────────────────
   *
   * 原来的写法是两段彼此不知道对方的算术：
   *   · 升代：`总战力 = 兵数 × 每格身价`（`eraTarget`）；
   *   · 买兵：`身价 × 能扛回合 ÷ 价格` 排序（`tactics.recruitAction`）。
   *
   * 两者用的都是"6 人队对池子中位数"那把尺子，而且**各自都能得出"再多造便宜的"**。
   * **升级和造兵是同一笔钱里的两个选项**，必须一起求最大。
   *
   * ── 怎么算（每一代扫一遍）──────────────────────────
   *
   * ```
   * 预算 = 手上的金 − 升到这一代的累计费 + 每手收入 × (手数 − 1)   ← 钱会滚雪球
   * 产力 = 空产兵格 × 手数                                      ← 产能上界（buildable 同一个口径）
   *
   * 贪心：每轮给"眼前这群敌人"多买一个兵，挑**加完战果最大**的那个兵种，
   *       直到 产力用满 / 钱不够 / 已经打得平且再买也不涨（用户第 3 条：先造到打得平）
   *
   * 战果 = squadDuel(买到的这批, 眼前敌兵)  → 剩几个 / 几轮清完 / 敌人还剩几个
   * ```
   *
   * **判"哪个代更好"只用一个数：`left`（打完之后我方还剩几个）**，
   * 它不是身价、不是价格、不是"能扛几回合"——就是"最后场上还站着几个人"。
   * **不设损失阈值，直接比剩几个**；平手时选便宜的。
   *
   * ⚠️ **没有时间维度**：`squadDuel` 算的是"双方贴住之后打几轮"，
   * `turns` 只管"几手内能造出来几个"，不管"造出来还要走几格"。
   * 所以这是**上界**，真实更差——这一点写在 `buildable` 的注释里，是同一个限制。
   */
  battlePlan(opts: BattlePlanOpts): BattlePlan;
  /** 这座城现在能造的最便宜的 N 个战斗兵（含价钱） */
  affordableCombat(city: City, gold: number): Array<{ type: string; gold: number }>;
  /**
   * **所有能派经济兵去的地块**（"认领表"的原料；排哪一块是人/约束层的事）。
   *
   * 一格一条，兵种是**格子的属性**（森林→伐木工、丘陵→牧民、平原→农民），
   * 不再把"造哪种"当自由变量——所以"5 个伐木工抢 2 格森林"这种错误根本表达不出来。
   *
   * 这里只交四个数：产出、走过去要几回合、造价、造价÷产出。**不排序、不筛、不做选择。**
   *
   * ── 为什么不是"每回合挑一个最肥的"（原来 `econPost()` 的写法）──
   *
   * 那样有三个死穴，S-015 全踩了：
   *   ① **在途不算占格**：候选只排除"此刻有人站着"的格，新兵出生在城里、旧兵还在路上，
   *      于是同一格森林连着 4 手都被判成"空闲且最肥"，连续造出 5 个伐木工；
   *   ② **没排除 `keepClear`**：城圈里那 2 格森林永远不许站、也永远不会被占，
   *      伐木工的需求永不饱和（约束层排了 `keep`，服务层没排——两份口径）；
   *   ③ **`≥4 金` 是拍的**：一个魔数代替了"这块地值不值得占"。
   *
   * 认领表把这三件事一起解决：格子只出现一次，谁认领了就算占，口径和约束层同一份。
   *
   * `horizon`：这个决定还剩几手。走过去超过它的格子照样返回（上层可以自己比），
   * 但 `turns` 已经给出，谁要按期限筛都有据可依。
   */
  econSpots(): EconSpot[];
  /**
   * **从一组"洞"出发的距离场**：每格离最近的洞几步，以及"下一步该往哪走"。
   *
   * 洞 = 空出来的岗位（不是所有空格）。穿过自己人算一步（那个人得先让开），
   * 敌人和不可通行挡死。
   *
   * 为什么要它：人挨人的时候，"各自算各自最近的一格"会互相堵死——
   * 两个人的"更近"都指向对方，于是谁也不动。一张共享的场里，洞有明确流向，
   * 整列会像传送带一样依次前挪（这是 v3 `buildYieldPlan` 的思路，代码不抄）。
   */
  /**
   * **v5 的距离场入口**：`reach(S, T, opt)` → `{ d, nxt, inT, g }`。
   *
   * 这是 `core/v5/reach.ts` 的 `field(S, T, G)` 加一层"替调用方造图"的糖：
   * `opt` 里的 `unit` / `through` / `cost` 决定图长什么样，`S` / `T` 决定问什么。
   *
   * **和 `field()` 的分工**：
   *   · `reach()` 是新写法，三个参数（S / T / 图属性），**新代码用它**；
   *   · `field()` 是老的 `dist`/`prev` 形状，只留给还没搬完的旧调用方。
   */
  reach(S: Where, T: Where | null, opt?: ReachOpt): Field;
  /**
   * **老形状**的通用入口（`dist` / `prev`）。逐步淘汰，新代码用 `reach()`。
   */
  field(sources: number[], opt?: FieldOpt): { dist: Float64Array; prev: Int32Array };
  /**
   * 从 `p` 朝 `toward` 走，**横向能并排站几格**（走廊宽度）。
   *
   * 一侧一格算起，连续可站（可通行、无敌人）才计数；撞到山/水/敌人就停。
   * 桥/窄道上是 1，开阔地能到 5~9。
   *
   * 为什么要有它：同一个"横向展开"，开阔地是对的，窄道是灾难——
   * S-005 在桥上试过展开，过河从 4 掉到 0。宽度是地形的事实，不该由打分层猜。
   */
  corridorWidth(p: { x: number; y: number }, toward: { x: number; y: number }): number;
}

/*
 * 格号一律走 `idxOn(s, EARTH, …)`，不自己乘宽度。
 *
 * 多图之后"按宽度乘"这件事默认指地球，在别的图上会静默错一格。现在只处理地球，
 * 但把这件事写在字面上——以后要接多图，搜 `idxOn` 就能一次找齐。
 */

/**
 * **唯一的那张距离场**（多张合成一张）
 *
 * ── 它是什么 ────────────────────────────────────────────────
 *
 * 给一组起点，算出"地图上每格离最近的起点多远"。
 * 四个开关决定它长成什么样子（原来四张就是这四个开关的不同组合）：
 *
 * | 开关 | 取值 | 原来哪张表用它 |
 * |---|---|---|
 * | `sources` | 1 个 / 一组 | 单源 = 原来的 A / B；一组 = 原来的 C / D |
 * | `perTurn` | 1（输出"步"）/ 兵的移动力（输出"回合"） | 回合 = A；步 = 其余三张 |
 * | `costOf` | 全部 1 / 按地形给（森林 2，穿林 1） | 按地形 = B（选经济岗）；其余全部 1 |
 * | `units` | `ignore`（当没有单位）/ `friendly`（自己人可穿、敌人挡死） | ignore = A/B；friendly = C/D |
 * | `prev` | 不要 / **要**（"下一步往哪走"） | 要 = C/D（要搬人）；不要 = A/B（只问多远） |
 * | `maxDist` | 不限 / 只算 N 步以内 | 不限 = A/B；N = C/D |
 *
 * ── "前驱"（`prev`）是什么 ──────────────────────────────────
 *
 * 每个格记一个"下一步该走到哪个格号"。整张表因此是一棵**以起点为根的树**：
 * 从任意一格顺着它走，一定到得了起点，也不会有环。
 *
 * 用途是**排队**：人多的时候，"每个人自己挑一个更近的格"会互相顶死
 * （我的更近是你、你的更近是我，谁都不动）。有了前驱就变成"链条"：
 * 从根那一头开始，一个接一个往前走一格，每次落点都是上一个人刚腾出来的格。
 * 所以**要搬人就一定要前驱**，只问"多远"才不需要。
 *
 * ── 输出 ────────────────────────────────────────────────────
 *
 * `dist[格号]`：离最近起点的距离（按 `perTurn` 换算后的"步"或"回合"）；走不到是 Infinity。
 * `prev[格号]`：下一步往哪走（格号）；起点自己是 -1，走不到也是 -1。
 *
 * ── 实现上的两个约束 ────────────────────────────────────────
 *
 * ① 边代价只有 1 和 2 两种，所以用三个桶（桶号 = 距离 % 3）一轮一轮扫，
 *    不上堆。桶内**先进先出**（用读指针），这样"同距离时谁的 prev 先写"是确定的——
 *    顺序一变，链条就会变，行为就跟着变（纯重构时这是最要命的一处）。
 * ② 起点是"多源"时，所有起点同时当种子（距离 0）。这不是"从每个起点各跑一遍"，
 *    是"谁都从离自己最近的那个起点算起"。
 */
/** `reach()` 的图属性参数（S / T 之外的） */
export interface ReachOpt {
  /** 按这个兵种判通行；不给 = 陆军口径 */
  unit?: UnitTypeDef;
  /** 谁能走（给了 `unit` 就忽略这个） */
  walk?: 'land' | 'water' | 'all';
  /** 穿不穿自己人 */
  through?: 'none' | 'units' | 'empty';
  /** 挖掉这些格 */
  exclude?: readonly number[];
  /** 每格进入代价 */
  cost?: (terrain: string) => number;
}

interface FieldOpt {
  /** 步 → 回合：除以这个数并向上取整。默认 1（输出"步"） */
  perTurn?: number;
  /** 每格的进入代价。默认全部 1 */
  costOf?: (terrain: string) => number;
  /**
   * **波能不能穿过单位**——这是"正着用/反着用"的开关：
   *
   * · `none`：完全不看单位（只算地形）。行军距离、城的角色用它；
   * · `units`：**穿过自己人**（敌人挡死）。这是"反着用"——洞穿过人群往外扩，
   *   意思是"这一格的人得先让开一步"；
   * · `empty`：只走空格，碰到人就停。这是"正着用"——这些人自己能走到哪。
   */
  through?: 'none' | 'units' | 'empty';
  /** 只算这么远，超出的格保持 Infinity */
  maxDist?: number;
  /** 要不要前驱指针（下一步往哪走）。要搬人时必须开 */
  prev?: boolean;
  /** `units: 'friendly'` 时，"自己人"是谁。不给就用当前行动方 */
  ally?: PlayerId;
  /**
   * **按这个兵种判通行**（V5-1 第 5 步，加）。
   *
   * 不给 = 老行为（`passable`，陆军口径）。给了就走 `terrainWalkable`：
   *   · 水军只走水面 / 深水 / 浅滩 / 桥面；
   *   · 飞行兵地形一律不管（只有敌方城市挡）；
   *   · 掠水的兵能过水面但不能停。
   *
   * **这是修 `ANALYSIS-WALKABILITY` 那 108 个兵种的入口**：
   * 以前所有人共用一张"陆军地形"的场，所以船到哪都是 `Infinity`。
   */
  unit?: UnitTypeDef;
}

/**
 * ⚠️ **v5 里这个函数已经没有调用者了**（V5-1 第 4 步：全部改走 `fieldOf`）。
 *
 * 留着它是**参照实现**：`scripts/probe-reach-equivalent.ts` 拿它和
 * `core/v5/reach.ts` 对拍。删了就没有参照了。
 *
 * `export` 是为了让对拍脚本能直接 import，不用绕 `buildWorld()`。
 */
export function distanceField(
  s: GameState,
  sources: number[],
  opt: FieldOpt = {},
): { dist: Float64Array; prev: Int32Array } {
  const n = boardOf(s, EARTH).w * boardOf(s, EARTH).h;
  const dist = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const perTurn = Math.max(1, opt.perTurn ?? 1);
  const costOf = opt.costOf ?? ((): number => 1);
  const through = opt.through ?? 'none';
  /* 边代价只有 1 / 2 两种 → 三个桶够用；桶内先进先出，保证 prev 的写入顺序稳定 */
  const K = 3;
  const buckets: number[][] = [[], [], []];
  const head = [0, 0, 0];
  const maxDist = opt.maxDist ?? Infinity;

  /* 播种：所有起点同时当种子 */
  for (const src of sources) {
    if (src < 0 || src >= n) continue;
    if (Number.isFinite(dist[src])) continue;
    dist[src] = 0;
    buckets[0]!.push(src);
  }

  /* d 就是"当前在处理的距离"，从 0 一路往上扫 */
  for (let d = 0; ; d++) {
    let any = false;
    for (let i = 0; i < K; i++) if (head[i]! < buckets[i]!.length) any = true;
    if (!any) break;
    const bi = d % K;
    const bucket = buckets[bi]!;
    while (head[bi]! < bucket.length) {
      const k = bucket[head[bi]++]!;
      if (dist[k] !== d) continue; /* 过期记录：这一格已被更短的路重写过 */
      if (d >= maxDist) continue; /* 只算这么远，再往外不扩 */
      const x = k % boardOf(s, EARTH).w;
      const y = (k - x) / boardOf(s, EARTH).w;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= boardOf(s, EARTH).w || ny >= boardOf(s, EARTH).h) continue;
        const nk = ny * boardOf(s, EARTH).w + nx;
        if (Number.isFinite(dist[nk])) continue;
        const t = surfaceTerrain(boardOf(s, EARTH).tiles[nk]);
        if (!t || !passable(t)) continue;
        /* 波与单位的关系（见 `through`） */
        if (through !== 'none') {
          const occ = s.units.find((u) => u.y * boardOf(s, EARTH).w + u.x === nk && !bridgeSupportedBy(boardOf(s, EARTH).tiles[nk], u));
          if (occ) {
            const ally = opt.ally ?? s.current;
            if (occ.owner !== ally) continue; /* 敌人一律挡死 */
            if (through === 'empty') continue; /* 正着用：只走空格 */
            /* `units`：自己人可以穿，算一步（他得先让开） */
          }
        }
        const nd = d + costOf(t);
        if (nd < dist[nk]!) {
          dist[nk] = nd;
          prev[nk] = k;
          buckets[nd % K]!.push(nk);
        }
      }
    }
  }

  /* 步 → 回合（走不满一回合也算一回合） */
  if (perTurn !== 1) {
    for (let i = 0; i < n; i++) if (Number.isFinite(dist[i])) dist[i] = Math.ceil(dist[i]! / perTurn);
  }
  return { dist, prev };
}

/**
 * **v5 内部统一入口**（V5-1 第 4 步）：所有"要一张场"的地方都走它。
 *
 * 为什么要多这一层：本文件里有 7 处直接调 `distanceField`，
 * 如果以后改距离场（换尺度、改上限、按兵种），要改 7 个地方。
 * 收成这一个函数之后，**只剩一个地方能改**——这正是 V5-1 要的"一张表"。
 *
 * 参数和 `distanceField` 完全一样（它是薄包装），所以替换是纯搬家。
 * **v5 新增**：克隆时没有这一层，是为了把 7 处调用收成一个入口。
 */
function fieldOf(
  s: GameState,
  sources: number[],
  opt: FieldOpt = {},
): { dist: Float64Array; prev: Int32Array } {
  const g = reachGraph(s, {
    through: opt.through ?? 'none',
    ally: opt.ally ?? s.current,
    cost: opt.costOf ?? ((): number => 1),
    /* V5-1 第 5 步：按兵种判通行（不给就是老行为） */
    unit: opt.unit,
  });
  const f = reachField({ cells: sources }, null, g);
  /* `perTurn`：走不满一回合也算一回合（和旧实现逐字一致） */
  const perTurn = Math.max(1, opt.perTurn ?? 1);
  if (perTurn !== 1) {
    for (let i = 0; i < f.d.length; i++) if (Number.isFinite(f.d[i]!)) f.d[i] = Math.ceil(f.d[i]! / perTurn);
  }
  /* `maxDist`：超出的格保持 Infinity、不给前驱（和旧实现逐字一致） */
  if (opt.maxDist !== undefined && opt.maxDist < Infinity) {
    for (let i = 0; i < f.d.length; i++) {
      if (f.d[i]! > opt.maxDist) {
        f.d[i] = Infinity;
        f.nxt[i] = -1;
      }
    }
  }
  return { dist: f.d, prev: f.nxt };
}

/** 这一局里最快的兵有多快（用最慢的当基准反而更保守，这里取众数附近的 2） */
function baseMove(s: GameState, me: PlayerId): number {
  const moves = s.units.filter((u) => u.owner === me && utype(s, u.type).category === 'combat')
    .map((u) => effectiveStats(s, u).move);
  if (moves.length === 0) return 2;
  moves.sort((a, b) => a - b);
  return Math.max(1, moves[Math.floor(moves.length / 2)] ?? 2);
}

/** 所有距离用曼哈顿距离（`|dx| + |dy|`）：斜着走一步要花两步，所以斜向不算近。 */
const near = (a: { x: number; y: number }, b: { x: number; y: number }, r: number): boolean =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y) <= r;

/**
 * 建一份 World。
 *
 * 一次 `aiNextAction` 建一次就够——它是只读的，别在循环里反复建（那等于把缓存关掉）。
 */
/**
 * **这座城升一级之后的样子**：耐久 / 护甲 / 时代一起变，兵不变。
 *
 * 和引擎 `doUpgrade` 逐条对齐：`maxHp` / `armor` 加两代的差，`hp` 加同样的差值
 * （引擎是 `min(maxHp, hp + gain)`，这里同样取 min）。
 *
 * 这里**只算"变成什么样"**，不管钱够不够、路线通不通——那属于计划层；
 * 更不管"要不要升"——那属于决定层（D4 之后）。
 *
 * ⚠️ `constrain.planUpgrade` 里现在还有一份手抄的同样三行（D4 会删掉，改调这个）。
 * 在那之前两处必须一致：改这里的话，那边要跟着改，否则"能撑几轮"会有两个答案。
 */
export function upgradedCity(s: GameState, city: City): City | undefined {
  const tgt = upgradeTargetOf(s, city);
  if (!tgt || tgt.cost === null || tgt.blocked) return undefined;
  const from = eraDef(city.era);
  const dHp = tgt.era.cityMaxHp - from.cityMaxHp;
  const dArmor = tgt.era.cityArmor - from.cityArmor;
  const maxHp = city.maxHp + dHp;
  return {
    ...city,
    era: tgt.edge.to,
    maxHp,
    hp: Math.min(maxHp, city.hp + dHp),
    armor: city.armor + dArmor,
  };
}

export function buildWorld(s: GameState, me: PlayerId): World {
  const seats = [...new Set(s.units.map((u) => u.owner))];
  const foe = (seats.find((p) => p !== me) ?? (me === 'A' ? 'B' : 'A')) as PlayerId;
  const myCities = s.cities.filter((c) => c.owner === me);
  const foeCities = s.cities.filter((c) => c.owner === foe);
  const myCombat = s.units.filter((u) => u.owner === me && utype(s, u.type).category === 'combat');
  const myEcon = s.units.filter((u) => u.owner === me && utype(s, u.type).category === 'economy');
  const myBuilders = s.units.filter((u) => u.owner === me && utype(s, u.type).category === 'builder');
  const foeCombat = s.units.filter((u) => u.owner === foe && utype(s, u.type).category === 'combat');

  const move = baseMove(s, me);
  const foeMove = (() => {
    const ms = foeCombat.map((u) => effectiveStats(s, u).move).sort((a, b) => a - b);
    return Math.max(1, ms[Math.floor(ms.length / 2)] ?? 2);
  })();

  /* 从每座敌城出发算一张"回合图"，城角色和行军都用它 —— 一场棋里敌城不多，值得算 */
  /* 敌城出发的"回合场"：城的角色、行军远近都读它 */
  const flipFromFoeCity = foeCities.map(
    (c) => fieldOf(s, [c.y * boardOf(s, EARTH).w + c.x], { perTurn: foeMove }).dist,
  );

  /*
   * ════ 行军回合：按**这个兵自己的移动力**算（v5 第 8 步）════
   *
   * 以前所有兵共用一张场（`move` = 我方战斗兵的**中位**移动力），
   * 于是步兵、骑兵、炮兵的"几回合到"是同一个数。实测：
   *
   *   scout（移动力 4）老口径 5 回合 → 按自己算 **3 回合**
   *   militia（移动力 2）老口径 7 回合 → 按自己算 8 回合（老口径偏乐观）
   *
   * 而且老的折算是 `ceil(步数 / 移动力)`，**假设每回合都能走满**。
   * 森林/丘陵每格 2 步，走完预算就没了，剩下的浪费——实测 76~82% 的格子
   * 这个折算会算错，最多少算 17 回合。
   *
   * ── 两张图，别混 ──────────────────────────────────────────
   *
   *   · **行军**（这里）：回答"走到那儿要几回合"，**不看此刻谁站在哪**
   *     （路上的人会动、会死）。所以 `through` 必须是 `none`。
   *   · **走位**（`stepsFrom` / `fieldOf`）：回答"这一手能挪到哪"，要算占位。
   *
   * ── 为什么缓存的是"起点 + 移动力"而不是"兵种" ─────────────
   *
   * 同一兵种、同一移动力的人从不同起点出发要不同的表；而从**同一个起点**
   * 出发、移动力相同的不同兵种，答案是一样的。所以键取 `起点 + 移动力`。
   */
  const marchCache = new Map<string, Float64Array>();
  /**
   * 一回合图（按移动力缓存）：`moveOf` 相同就复用同一张图。
   *
   * **建图比查贵**（16×16 约 5ms，查 0.1ms），所以图单独缓存，
   * 不跟着"起点"一起缓存。
   */
  const turnGraphCache = new Map<number, ReturnType<typeof reachGraph>>();
  const turnGraphOf = (moveOf: number): ReturnType<typeof reachGraph> => {
    const m = Math.max(1, moveOf);
    let g = turnGraphCache.get(m);
    if (!g) {
      g = reachGraph(s, { move: m });
      turnGraphCache.set(m, g);
    }
    return g;
  };

  /**
   * **行军回合场**：从 p 出发，按移动力 `moveOf`，每格存"要几回合"。
   *
   * 走**一回合图**（不是 `ceil(步/move)`）：森林/丘陵每格 2 步，
   * 走完预算就没了，剩下的浪费——`ceil` 会系统性少算（实测 76~82% 的格）。
   */
  const marchFrom = (p: { x: number; y: number }, moveOf: number): Float64Array => {
    const key = `${p.x},${p.y}@${moveOf}`;
    const hit = marchCache.get(key);
    if (hit) return hit;
    const g = turnGraphOf(moveOf);
    const t = reachField({ cells: [p.y * boardOf(s, EARTH).w + p.x] }, null, g).d;
    marchCache.set(key, t);
    return t;
  };

  /* 按格计步：和 turnsFrom 同一套 BFS，只是移动力按 1 算 */
  const stepCache = new Map<string, Float64Array>();
  const stepFrom = (p: { x: number; y: number }): Float64Array => {
    const key = `${p.x},${p.y}`;
    const hit = stepCache.get(key);
    if (hit) return hit;
    const t = fieldOf(s, [p.y * boardOf(s, EARTH).w + p.x], { perTurn: 1 }).dist;
    stepCache.set(key, t);
    return t;
  };

  const distToNearestFoeCity = (p: { x: number; y: number }): number => {
    let best = Infinity;
    for (const d of flipFromFoeCity) best = Math.min(best, d[idxOn(s, EARTH, p.x, p.y)] ?? Infinity);
    return best;
  };

  /*
   * ── 威胁场 ─────────────────────────────
   *
   * **每个敌战斗单位到每一格的步数**，按地形绕水绕山、不穿人。
   *
   * 为什么不是"一张场再除以移动力"：一支队伍里的兵移动力不同（步兵 2、骑兵 3、炮 1），
   * 除以谁都是错的。所以每个敌人单独一张"步"场，**读的时候按它自己的移动力折成回合**，
   * 取最小的那个。敌人一般不超过十来个，一张 12×12 的场 144 格，这点开销比"算错"便宜。
   *
   * 两个读者（同一份数，不再各算一张图）：
   *   · `foeEta(city)`：敌人最快几回合能摸到这座城 → 城的角色、守家兵留不留；
   *   · `ruinThreats`：哪个敌人够得着这座废墟 → 接管要不要先清场。
   * 这两件事以前各写了一套 BFS（一个按城、一个按废墟），就是"同一概念多份实现"的老病。
   */
  const foeSteps = foeCombat.map((u) => {
    const st = effectiveStats(s, u);
    return {
      unit: u,
      dist: fieldOf(s, [u.y * boardOf(s, EARTH).w + u.x], { perTurn: 1 }).dist,
      move: Math.max(1, st.move ?? 2),
      range: Math.max(1, st.range ?? 1),
    };
  });

  /** 敌人最快几回合能摸到这一格。`Infinity` = 没有敌人 / 来不了 */
  const foeEtaAt = (p: { x: number; y: number }): number => {
    const k = idxOn(s, EARTH, p.x, p.y);
    let best = Infinity;
    for (const f of foeSteps) {
      const d = f.dist[k] ?? Infinity;
      if (!Number.isFinite(d)) continue;
      best = Math.min(best, Math.ceil(d / f.move));
    }
    return best;
  };

  /** 敌人最快几回合能摸到这座城的任意一格（城的角色和守家兵都读它） */
  const foeEtaOfCity = (city: City): number => {
    let best = Infinity;
    for (const t of cityTiles(city)) best = Math.min(best, foeEtaAt(t));
    return best;
  };

  const cities: CityInfo[] = myCities.map((city) => {
    const dFoeCity = distToNearestFoeCity({ x: city.x, y: city.y });
    const foeEta = foeEtaOfCity(city);
    const defenders = myCombat.filter((u) => near(u, city, 6)).length;
    /*
     * 角色判定：只有这一处口径。别处想问"这座城算前线吗"，一律调 roleOf。
     *
     * **"被威胁"现在按敌军的回合数判，不再按"离敌城几格"判。**
     * 原来那句写的是"离敌人近、且敌人有兵能到"，但代码只看敌城——
     * 敌军贴脸、敌城却在十格外的局面会被判成"安全"（S-013：两座城都判 safe，
     * 于是一个守军都不派，丢城是"没人守"而不是"打输了"）。
     *
     * 阈值 1 = "敌人下一手就能站到城下"。再早不做反应，是因为早一步的判断只能靠猜；
     * 到了这一步是事实，而且正好还来得及派兵。
     */
    let role: CityRole;
    if (foeEta <= 1) role = 'threatened';
    else if (myCities.length === 1) role = 'home';
    else if (dFoeCity <= 6) role = defenders >= 3 ? 'front' : 'threatened';
    else role = 'safe';
    return { city, role, distToFoeCity: dFoeCity, foeEta, defenders };
  });

  const roleMap = new Map(cities.map((c) => [c.city.id, c.role]));

  /*
   * **"必须空"的格子 = 需求表的并集**（批 1，）。
   *
   * 原来是三只手写循环（城格 / 城的外一圈 / 桥头），现在挪进 `needs.ts`：
   * 每条需求带"谁要、要几格、多急"，`keepClear` 由 `keepClearOf` 拼出来。
   * 批 1 只搬位置——`want` 全是"整圈"、`mode` 全是"要空"，所以格子、顺序、数量
   * 都必须和改之前一模一样（39 题逐字节一致）。
   *
   * 三条历史结论跟着搬走了，别在原处再写一遍：
   *   · 几何算而不用 `recruitSpawnCells`——那个函数只返回**空着的**落点，
   *     "占满"这个状态它会返回空数组，于是最需要清人的时候一个关键格都找不到（S-009）；
   *   · 挨打时（`foeEta <= 1`）城格可以站（+3 护甲），外圈照旧不许停（出城通道）；
   *   · 城格 + 外一圈都保（只保城格会让 S-001 从胜变平）。
   */
  const needs = geometricNeeds(s, cities);
  const keepClear = keepClearOf(needs);

  /* 每个敌方战斗单位的"威胁半径"，只算一次（贴脸：移动 + 1，见 harassed 的注释） */

  /* 认领表的原料算一次就够（一场棋里问很多遍），算完缓存 */
  let spotCache: EconSpot[] | null = null;

  /**
   * 把一批人分成"能打到城 / 已接火 / 还在路上"三份。
   *
   * 一处实现，两个读者：`laneStats` 数人数，`contacts` 交名字（通过量按人去重要用）。
   * 口径：`engaged` 只算**原地**能打到敌兵，不含"走一步再打"——那会偏乐观。
   */
  const contactSplit = (ids: string[], city: City): { front: string[]; engaged: string[]; road: string[] } => {
    const tiles = cityTiles(city);
    const front: string[] = [];
    const engaged: string[] = [];
    const road: string[] = [];
    for (const id of ids) {
      const u = s.units.find((x) => x.id === id);
      if (!u) continue;
      const range = Math.max(1, effectiveStats(s, u).range ?? 1);
      const field = stepFrom({ x: u.x, y: u.y });
      let steps = Infinity;
      for (const t of tiles) steps = Math.min(steps, field[t.y * boardOf(s, EARTH).w + t.x] ?? Infinity);
      const atCity = Number.isFinite(steps) && steps <= range;
      if (atCity) front.push(id);
      if (attackableTargets(s, u).length > 0) engaged.push(id);
      else if (!atCity) road.push(id);
    }
    return { front, engaged, road };
  };

  /*
   * ── 这座城还能撑几轮（D3，）─────────────────────────
   *
   * ── 为什么要它 ──────────────────────────────────────────────
   *
   * 决定层跑在计划层**之前**，却要回答"这座城要不要救"。而"救不救得了"取决于
   * "还能撑几轮"——所以这个算术不能留在计划层，得搬到这里（算一次，全层读）。
   *
   * ── 逐轮推进，不是"一次性齐射" ──────────────────────────────
   *
   * 旧算法（`constrain.planUpgrade`）把"两轮内能摸到城"的敌人**当成现在就在全额开火**：
   * 远处那些还没走到的人也算成这一轮就砸满，于是轮数偏小、更容易判成"马上就塌"。
   * 这里按每一轮**真能开火的人**推进：
   *
   *     第 k 回合第一次开火  ⟺  ceil((到城步数 − 它的射程) ÷ 它的移动力)，最小 1
   *
   * 为什么不是"先走一轮、下一轮才打"：引擎允许**走完再打**（同一回合移动 + 攻击），
   * 所以它这一回合就能补上 `move` 步、当回合开火。P-1-03 就是按这个口径手算的
   * （戟兵离城 3 格、射程 2、移动 2 → 第 1 回合就砸 15）。
   *
   * `burst`（一回合多段）必须乘进去——漏了它，装甲车会被当成一半的伤害（P-1-04 踩过）。
   */
  const cityStand = (city: City): CityStand => {
    const tiles = cityTiles(city);

    /** 一场"齐射表"：每个敌人第几回合第一次开火、每回合砸多少 */
    const volley = (target: City): Array<{ first: number; dmg: number }> =>
      foeSteps.flatMap((f) => {
        /* 到**任意一格**城格的最小步数：从哪一格进城算哪一格 */
        let steps = Infinity;
        for (const t of tiles) steps = Math.min(steps, f.dist[t.y * boardOf(s, EARTH).w + t.x] ?? Infinity);
        if (!Number.isFinite(steps)) return []; /* 地形堵死，走不到 */
        const dmg = damageToCity(f.unit, target, s) * attacksPerTurn(s, f.unit);
        if (dmg <= 0) return []; /* 打不动这座城（甲的功劳），不参与 */
        return [{ first: Math.max(1, Math.ceil(Math.max(0, steps - f.range) / f.move)), dmg }];
      });

    const run = (target: City): CityStand => {
      const hits = volley(target);
      if (hits.length === 0) {
        return { rounds: Infinity, incoming: [], threats: 0, firstAt: Infinity };
      }
      const firstAt = Math.min(...hits.map((h) => h.first));
      const last = Math.max(...hits.map((h) => h.first));
      let hp = target.hp;
      const incoming: number[] = [];
      /*
       * 推到"最后一个人赶到"之后再给 `hp` 轮余量——再多也不会变。
       * 极限是 200 轮，纯粹防死循环（正常局面 20 轮内必出结论）。
       */
      for (let r = 1; r <= last + 200; r++) {
        const dmg = hits.reduce((n, h) => n + (h.first <= r ? h.dmg : 0), 0);
        incoming.push(dmg);
        if (dmg <= 0) continue;
        hp -= dmg;
        if (hp <= 0) return { rounds: r, incoming, threats: hits.length, firstAt };
      }
      return { rounds: Infinity, incoming, threats: hits.length, firstAt };
    };

    const now = run(city);
    const up = upgradedCity(s, city);
    return { ...now, roundsAfterUpgrade: up ? run(up).rounds : undefined };
  };

  /** 这座城现在买得起的战斗兵（按价升序）。抽成局部函数：`eraLadder` 要在对象建好之前用它 */
  /*
   * **`needRoom`：要不要按"现在有没有空产兵格"筛**。
   *
   * 采购和"这一手能造几个"必须按空位筛（没空位就是造不出来）。
   * 但**升级阶梯不能**——它回答的是"这一代能造多强的兵"，那是时代的属性，
   * 跟此刻城里挤不挤无关。按空位筛的后果实测过：城格被自己人站满时 `eraLadder` 返回空，
   * 决定层的 `if (!now) continue` 直接跳过 → **一辈子不升级**（901 局：金 2205、城 3 代、
   * 对面 5 代，40 多手一次升级都没有）。
   */
  const affordable = (city: City, gold: number, needRoom = true): Array<{ type: string; gold: number }> => {
    const out: Array<{ type: string; gold: number }> = [];
    for (const def of Object.values(s.unitTypes)) {
      if (def.category !== 'combat') continue;
      if ((def.era ?? 1) > (city.era ?? 1)) continue;
      if (needRoom && recruitSpawnCells(s, city.id, undefined, def.id).length === 0) continue;
      const price = recruitPriceOf(s, me, def).gold;
      if (price <= gold) out.push({ type: def.id, gold: price });
    }
    return out.sort((a, b) => a.gold - b.gold);
  };

  /**
   * **某一代"每格战力最强"的兵**（D4a，从 `constrain.bestPerCell` 搬来，判据一字未改）。
   *
   * 每格战力就是 `unitWorthOfType`——产兵格是一次性的，一格能打出多少才是瓶颈。
   *
   * **必须排除水兵**：`affordableCombat` 会返回楼船/炮艇
   * （城边有点水就能造），它们 worth 高（楼船 108）但只能在水上走。第一版因此把
   * "2 代 + 24 个楼船"算成 2592 战力，比"3 代 + 34 个戟兵"（2550）还高，
   * 于是会出现"升两代就停手、去造一堆开不上岸的船"。
   */
  const bestPerCell = (city: City, needRoom = true): { type: string; gold: number; worth: number } | undefined => {
    let best: { type: string; gold: number; worth: number } | undefined;
    for (const o of affordable(city, Number.MAX_SAFE_INTEGER, needRoom)) {
      if (utype(s, o.type).domain === 'water') continue;
      const w = unitWorthOfType(s, o.type);
      if (!best || w > best.worth) best = { type: o.type, gold: o.gold, worth: w };
    }
    return best;
  };

  /**
   * 当前代战斗兵移动力的**众数**（并列取平均，四舍五入）。
   *
   * 用众数而不是平均数/中位数：一代里可能有侦察兵那种异常快、或者攻城器械那种异常慢的，
   * 平均数会被拉偏。这一代没有兵种数据时退回"≤ 这一代"的全体。
   */
  const eraModeMove = (era: number): number => {
    const pick = (maxEra: number): number[] =>
      Object.values(s.unitTypes)
        .filter((d) => d.category === 'combat' && (d.era ?? 1) <= maxEra)
        .map((d) => d.move ?? 1);
    let moves = pick(era);
    if (moves.length === 0) moves = pick(9);
    if (moves.length === 0) return 2;
    const count = new Map<number, number>();
    for (const m of moves) count.set(m, (count.get(m) ?? 0) + 1);
    let best = 0;
    for (const c of count.values()) best = Math.max(best, c);
    const tied = [...count.entries()].filter(([, c]) => c === best).map(([m]) => m);
    return Math.max(1, Math.round(tied.reduce((a, b) => a + b, 0) / tied.length));
  };

  /**
   * **发展期还有几手（地图兜底那一路）**（D4a，从 `constrain.horizonOfMap` 搬来）。
   *
   * 双方非废墟城之间的最小步数 ÷ 当代战斗兵移动力的众数。没有编队可看时用它——
   * `expand` 的局面正是这个状态（没有进攻编队 → 只看地图）。
   *
   * 注意它是**长度**（从现在起还要几手），不是回合号。
   *
   * ── **A 档兜底：算不出来的时候不许"当没有"** ──────
   *
   * 原来的写法：所有城对都走不通（`steps = Infinity`）→ 返回 `undefined` →
   * 决定层 `if (!h) return` **直接放弃升级规划**。
   *
   * 实测后果：横河图上敌城在河对岸、陆军走不过去时，**一手升级规划都做不出来**。
   * 而横河图是标准图之一。
   *
   * 现在改成三档，`via` 说明这个数是怎么来的（打点与判据都要看得见）：
   *
   *   · `city`  —— 城到城的最短路（**原口径**，可靠）；
   *   · `field` —— 城到"**陆军走得到的最远那座敌城**"（少一座城也算，只要走得到）；
   *   · `map`   —— 以上都没有时按**地图尺度**估：`(宽 + 高) ÷ 2 ÷ 移动力`。
   *                这是"要走完半个地图大概几手"，量纲和上面两档一致，不引入新概念。
   *
   * **不做的**：这里不判断"该不该过河"——那是决定层的事。服务层只负责
   * "给一个能用的数"，并且**如实说明它有多粗**。
   */
  const developLeft = (): {
    left: number;
    fromCityId: string;
    cityId: string;
    move: number;
    steps: number;
    /** 这个 `left` 是哪一档算出来的（`city` 最准、`map` 只是尺度） */
    via: 'city' | 'field' | 'map';
  } | undefined => {
    const mine = myCities.filter((c) => !c.ruined);
    const foes = foeCities.filter((c) => !c.ruined);
    if (mine.length === 0 || foes.length === 0) return undefined;
    const era = Math.max(1, ...mine.map((c) => c.era ?? 1));
    const move = eraModeMove(era);
    type Hit = { left: number; fromCityId: string; cityId: string; move: number; steps: number; via: 'city' | 'field' | 'map' };
    let best: Hit | undefined;
    for (const a of mine) {
      for (const b of foes) {
        for (const p of cityTiles(a)) {
          for (const q of cityTiles(b)) {
            const steps = stepFrom(p)[idxOn(s, EARTH, q.x, q.y)] ?? Infinity;
            if (!Number.isFinite(steps)) continue;
            const left = Math.ceil(steps / move);
            if (!best || left < best.left) best = { left, fromCityId: a.id, cityId: b.id, move, steps, via: 'city' };
          }
        }
      }
    }
    /*
     * ── **B 档：取"打得到的那座"，不再取"所有城对的最小"** ──
     *
     * 原来取**最小**。实测后果：我方造桥把路变短之后，窗口反而从 11 掉到 7——
     * **"仗越打路越短，窗口反而越短"**，方向是反的。
     *
     * 现在改成"**这一仗最可能打的那座城**"：
     *
     *   left = min over 我城 a 的【 max over 敌城 b 的 left(a→b) 】
     *
     * 读出来是：**从我离前线最近的那座城出发，打到最远的那座敌城要几手**。
     * 换句话说——"最坏情况下这一仗能拖多久"，而不是"最好情况下多久就打完"。
     * 人估发展期会估得差不多，而取最小会系统性**估小**；
     * 取最大而不是最小，正是把这条偏差扭回来。
     */
    if (best) {
      let worst = best;
      for (const a of mine) {
        let far = 0;
        let farB = '';
        let farSteps = 0;
        for (const b of foes) {
          for (const p of cityTiles(a)) {
            for (const q of cityTiles(b)) {
              const steps = stepFrom(p)[idxOn(s, EARTH, q.x, q.y)] ?? Infinity;
              if (!Number.isFinite(steps)) continue;
              const left = Math.ceil(steps / move);
              if (left > far) {
                far = left;
                farB = b.id;
                farSteps = steps;
              }
            }
          }
        }
        if (far > 0 && far > worst.left) worst = { left: far, fromCityId: a.id, cityId: farB, move, steps: farSteps, via: 'city' };
      }
      return worst;
    }

    /*
     * ② `field`：城对城都走不通（多半隔着河）。那就退一步问：
     * **我这座城，陆军到得了的最远那座敌城有多远**？拿它当"这一仗的纵深"。
     * 取**最大**：够不着的不算，够得着的里面挑最远的那座（也就是这一仗最多能拖多久）。
     */
    for (const a of mine) {
      for (const p of cityTiles(a)) {
        const f = stepFrom(p);
        for (const b of foes) {
          for (const q of cityTiles(b)) {
            const steps = f[idxOn(s, EARTH, q.x, q.y)] ?? Infinity;
            if (!Number.isFinite(steps)) continue;
            const left = Math.ceil(steps / move);
            if (!best || left > best.left) best = { left, fromCityId: a.id, cityId: b.id, move, steps, via: 'field' };
          }
        }
      }
    }
    if (best) return best;

    /*
     * ③ `map`：全都走不通（比如敌城被整片水包住）。
     * 按地图尺度估：`(宽 + 高) ÷ 2` 是该图"半个周长"量级的路程，除移动力就是手数。
     * 这不是"猜一个数"，是**同一个量纲的粗估**，而且 `via: 'map'` 会在打点里标出来。
     */
    const span = Math.ceil((boardOf(s, EARTH).w + boardOf(s, EARTH).h) / 2 / move);
    const a0 = mine[0]!;
    return { left: span, fromCityId: a0.id, cityId: foes[0]!.id, move, steps: span * move, via: 'map' };
  };

  /**
   * **还能安稳发展几手**（见接口上的说明）。
   *
   * 判据只有一条：**城守得住就一直发展**。
   * - `defensible` 全部 `hold` → 返回工程上界（地图边长 × 2）
   * - 有一座守不住 → 0（立刻转守）
   * - 没有城 → 0
   *
   * 上界用"边长 × 2"：24×24 是 48 手，12×12 是 24 手。
   * 它只是给算式一个有限数，**不代表"计划只做 48 手"**——
   * 真到那时局面早变了，这个数会重新算。
   */
  const RAID_ETA = 6;
  /** 骚扰判据（只读探针用，见接口说明） */
  const raid = (): { foes: number; onEcon: number; worth: number } | undefined => {
    const live = myCities.filter((c) => !c.ruined);
    if (live.length === 0) return undefined;
    if (!live.every((c) => defensible(c).state === 'hold')) return undefined;
    if (foeCombat.length === 0) return undefined;
    const eta = Math.min(...cities.map((c) => c.foeEta));
    if (!Number.isFinite(eta) || eta > RAID_ETA) return undefined;
    const econ = s.units.filter((u) => u.owner === me && utype(s, u.type).category === 'economy');
    let onEcon = 0;
    for (const f of foeCombat) {
      const reach = effectiveStats(s, f).move + effectiveStats(s, f).range - 1;
      if (econ.some((e) => Math.abs(e.x - f.x) + Math.abs(e.y - f.y) <= reach)) onEcon += 1;
    }
    const worth = foeCombat.reduce((n, u) => n + unitWorthOfType(s, u.type), 0);
    return { foes: foeCombat.length, onEcon, worth };
  };

  /** 这几回合内最多能造出几个（见接口说明）。上限，不算走位。 */
  const buildable = (unitTypeId: string, turns: number, gold?: number): number => {
    if (turns <= 0) return 0;
    /* 产兵格数：取所有活的城里最多的那一座（同一手能并行造的格数） */
    let cells = 0;
    for (const c of myCities) {
      if (c.ruined) continue;
      cells = Math.max(cells, recruitSpawnCells(s, c.id, undefined, unitTypeId).length);
    }
    if (cells === 0) return 0;
    let n = cells * turns;
    /* 钱封顶 */
    if (gold !== undefined) {
      const price = recruitPriceOf(s, me, utype(s, unitTypeId)).gold;
      if (price > 0) n = Math.min(n, Math.floor(gold / price));
    }
    return n;
  };

  /**
   * 对局身价（见接口说明）。
   *
   * `turns` 由调用方给"这批兵要几手内投入战斗"，通常是决定层的 `horizon` 或 3~5。
   */
  const matchupWorth = (unitTypeId: string, turns: number, gold?: number): number => {
    /* 没有敌人 → 退回旧身价（没有对战可算） */
    if (foeCombat.length === 0) return unitWorthOfType(s, unitTypeId);
    /*
     * ════════════════════════════════════════════════════════════════
     * **用"几回合清完"，不用"剩几个 ÷ 造几个"**
     *
     * ── 上一版为什么回退 ────────────────────────────
     *
     * 上一版返回 `r.mine / n`（每个兵摊到"打剩多少"）。`S-012` 上很准，
     * 但 `E-2-03` 这种**我方明显占优**的局面全面失效：
     *
     *     4000 金、1 代城、敌兵只有 2 个长枪兵
     *     3 手造 12 个兵，打 2 个长枪兵**全部无伤**
     *     → militia 0.690 / archer 0.989 / crossbow **1.000** / musketeer **1.000**
     *     → 全部饱和在 1 附近，**区分不出强弱** → 于是随手挑便宜的
     *     → `avgWorth` 被拉到 0.6（判据更高），三题翻红。
     *
     * ── 换什么 ─────────────────────────────────────
     *
     * **`剩几个` 会饱和，`几回合` 不会。** 优势局里 12 个民兵可能 3 轮清完、
     * 12 个火枪兵 1 轮清完——`剩几个` 都是 12，`几轮` 差 3 倍。
     *
     * 所以取：`身价 ∝ 1 ÷ 清完用的回合数`（越快越强）。
     *
     * 为了让量级和旧身价可比，**乘一个参照**：用"我方当前最强的现有兵种"打同样敌人的
     * 回合数当 1.0。这样返回值仍然是"相对强弱"，不是绝对秒数——
     * 和 `project.ts` 那套"只许用比值/排位"的纪律一致。
     *
     * ── 平局/没打完 ────────────────────────────────
     *
     * `rounds` 打满 `maxRounds` 且双方都活着 = 没分出胜负 → 按"最慢"处理
     * （`maxRounds + 1`），不会因为"没死"反而占便宜。
     * ════════════════════════════════════════════════════════════════
     */
    /*
     * **回合数是整数，最小就是 1** —— 光看回合数，优势局必然全是 1（又饱和）。
     *
     * 所以把"清完"的代价拆成两部分，**连续**加起来：
     *
     *     代价 = 回合数 + 打完之后掉的兵力比例
     *
     * 前一项管"多久能解决问题"，后一项管"解决得多干净"。
     * 优势局里回合数都是 1，但**掉兵比例不同**（12 个火枪兵可能一个没死，12 个民兵死一半），
     * 于是仍然有区分度。
     *
     * 不变量：代价越小越强，返回 `参照代价 ÷ 本兵种代价`（比值，和旧身价同量纲）。
     */
    const costOf = (t: string): number => {
      const k = Math.max(1, buildable(t, turns, gold));
      const d = squadDuel(s, Array(k).fill(t), foeCombat.map((u) => u.type), 12);
      /* 没清干净 → 代价按最贵算（打不赢不该因为"没输光"而占便宜） */
      if (d.foes > 1e-6) return 14;
      const lostRatio = 1 - Math.max(0, d.mine) / k; /* 掉了多少比例 */
      return d.rounds + lostRatio;
    };
    /*
     * **参照必须是"一个固定的、当前造得起的兵种"，不能是"自己"**。
     *
     * 第一版用 `ref = costOf(unitTypeId)` 起手，于是**每个兵都拿自己当参照 → 恒等于 1**。
     * `E-2-03` 开局场上没有现役兵，7 个兵种读出来全是 1.000，等于这个函数没做事。
     *
     * 改成：参照 = **当前城代造得起的、旧身价最高的那个兵种**（和升级比价同一把尺子的口径），
     * 然后所有兵种都跟**同一个参照**比。这样才有可比性。
     */
    let refType = unitTypeId;
    let refWorth = -1;
    for (const info of cities) {
      for (const o of affordable(info.city, Number.MAX_SAFE_INTEGER, false)) {
        if ((utype(s, o.type).domain ?? 'land') === 'water') continue;
        const w = unitWorthOfType(s, o.type);
        if (w > refWorth) {
          refWorth = w;
          refType = o.type;
        }
      }
    }
    const ref = costOf(refType);
    return ref / costOf(unitTypeId);
  };

  /**
   * **战斗计划**（见接口说明）：扫每一代，贪心买兵，比"打完剩几个"。
   *
   * ⚠️ 这里**只用 `squadDuel` 的战果**，一个身价都不读。
   * 唯一还读旧身价的地方是 `matchupWorth`（它管"没有敌情时的粗略排序"，见第 3.5.1 节）。
   */
  const battlePlan = (opts: BattlePlanOpts): BattlePlan => {
    const turns = Math.max(0, Math.floor(opts.turns));
    const foes = opts.foes;
    /* 没有敌人 → "打完剩几个"没有意义，返回空；决定层据此走"发展期"那条路 */
    if (foes.length === 0 || turns <= 0 || myCities.length === 0) return { options: [] };

    /*
     * **候选兵种池**：所有活的城在**最高一代**都造得出来的兵种（去重）。
     *
     * 为什么取"最高代"：同一份钱在低代造的兵，高代也造得出；反过来不一定。
     * 目标代 = g 时，只有 `era ≤ g` 的兵是可选的——过滤在 `simulate` 里做。
     */
    const pool = new Set<string>();
    for (const c of myCities) {
      if (c.ruined) continue;
      for (const o of affordable(c, Number.MAX_SAFE_INTEGER, false)) {
        if ((utype(s, o.type).domain ?? 'land') === 'water') continue;
        pool.add(o.type);
      }
    }

    /* 产力：所有活城的空产兵格之和 × 手数（和 `buildable` 同一个口径：每格每手 1 个） */
    let cells = 0;
    for (const c of myCities) {
      if (c.ruined) continue;
      cells += cityTiles(c).filter((p) => !s.units.some((u) => u.x === p.x && u.y === p.y)).length;
    }
    const capacity = cells * turns;

    /**
     * 一代的模拟：从 `gold` 里先扣升级费，剩下的钱贪心买兵。
     *
     * 贪心规则：
     *   · 每轮试遍池子里**这一步买得起**的兵，各算一次"买了它之后的战果"；
     *   · 挑 **`left` 最大**的那个；`left` 不变时挑**便宜**的（少花钱更灵活）；
     *   · 打到"敌人全清且再买 `left` 也不涨"就停（用户第 3 条：先造到打得平）。
     *
     * 为什么是"加一个"而不是"一次买满"：用户第 1 条就是"按贪心"。
     * 混合编队靠的是"这一步谁涨得最多"，而不是预先配好比例。
     */
    const simulate = (eraStep: { era: number; acc: number }, budget: number): BattleOption => {
      let goldLeft = budget;
      const buys: string[] = [];
      const scored = (list: string[]): { left: number; foesLeft: number; rounds: number } => {
        const d = squadDuel(s, list, foes, 12);
        return { left: Math.max(0, d.mine), foesLeft: Math.max(0, d.foes), rounds: d.rounds };
      };
      let cur = scored(buys);
      let spend = 0;
      /*
       * 上限：`capacity` 个兵（产能）+ 一点余量。**每一轮至少多买一个**，
       * 所以循环必然终止；`left` 不再涨就 break。
       */
      for (let i = 0; i < capacity; i++) {
        let pickType: string | undefined;
        let pickScore: { left: number; foesLeft: number; rounds: number } | undefined;
        let pickPrice = 0;
        for (const t of pool) {
          if ((utype(s, t).era ?? 1) > eraStep.era) continue;
          const price = recruitPriceOf(s, me, utype(s, t)).gold;
          if (price > goldLeft) continue;
          const r = scored([...buys, t]);
          /*
           * 比较规则，按顺序：
           *   ① **我方剩得多**
           *   ② 同样剩得多 → **敌人剩得少**（"都剩 5 个"时把敌人打得更干净更好）
           *   ③ 再一样 → **便宜**（少花一块钱都是灵活性）
           * ①② 用的是战果，③ 是钱的约束，**不是"性价比"**——不拿战果去除价格。
           */
          const better =
            !pickScore ||
            r.left > pickScore.left + 1e-9 ||
            (Math.abs(r.left - pickScore.left) <= 1e-9 &&
              (r.foesLeft < pickScore.foesLeft - 1e-9 ||
                (Math.abs(r.foesLeft - pickScore.foesLeft) <= 1e-9 && price < pickPrice)));
          if (better) {
            pickType = t;
            pickScore = r;
            pickPrice = price;
          }
        }
        if (!pickType || !pickScore) break;
        /* 打得平了、再多买一个也不涨 → 停（用户第 3 条："先造到打得平"） */
        if (cur.foesLeft === 0 && pickScore.left <= cur.left + 1e-9) break;
        buys.push(pickType);
        goldLeft -= pickPrice;
        spend += pickPrice;
        cur = pickScore;
      }
      const mixMap = new Map<string, number>();
      for (const t of buys) mixMap.set(t, (mixMap.get(t) ?? 0) + 1);
      return {
        era: eraStep.era,
        cost: eraStep.acc,
        buys,
        spend,
        left: cur.left,
        foesLeft: cur.foesLeft,
        rounds: cur.rounds,
        mix: [...mixMap.entries()].map(([type, n]) => ({ type, n })).sort((a, b) => b.n - a.n),
      };
    };

    const income = Math.max(0, opts.income ?? 0);
    const options: BattleOption[] = [];
    for (const c of myCities) {
      if (c.ruined) continue;
      for (const step of eraLadderOf(c)) {
        if (step.acc > opts.gold) continue; /* 升不起这一代 → 不是候选 */
        /*
         * **钱会滚雪球**：`gold + 每手收入 × (手数 − 1)`。
         * 减 1 是因为这一手手上的钱已经算在 `gold` 里了，不能重复计一手收入。
         */
        const budget = opts.gold - step.acc + income * Math.max(0, turns - 1);
        options.push(simulate(step, budget));
      }
    }
    /*
     * 排序：**战果优先**（剩得多、敌剩得少、轮数少），最后才看花钱少的。
     * 这里不设"损失阈值"，直接比剩几个。
     */
    options.sort(
      (a, b) =>
        b.left - a.left ||
        a.foesLeft - b.foesLeft ||
        a.rounds - b.rounds ||
        a.spend - b.spend,
    );
    return { options, best: options[0] };
  };

  /**
   * **升代阶梯**：从这座城的当前代往上爬到"升不动"为止，每一级给出累计价和"这一代每格最强的兵"。
   *
   * 抽成局部函数是因为 `battlePlan` 也要用它（`world.eraLadder` 只是它的一个出口）。
   * 钱够不够**不在这里判**——那是决定层的事（它才知道金币和剩余手数）。
   */
  const eraLadderOf = (city: City): EraStep[] => {
    const out: EraStep[] = [];
    let cur = city;
    let cost = 0;
    let acc = 0;
    for (let i = 0; i < 8; i++) {
      /* 阶梯不问"此刻有没有空产兵格"：那是时代的产能，不是当下的挤不挤 */
      const pick = bestPerCell(cur, false);
      if (!pick) break;
      out.push({
        era: cur.era ?? 1,
        cost,
        acc,
        type: pick.type,
        gold: pick.gold,
        worth: pick.worth,
        income: eraDef(cur.era ?? 1).cityIncome,
      });
      const tgt = upgradeTargetOf(s, cur);
      if (!tgt || tgt.cost === null || tgt.blocked) break;
      cost = tgt.cost;
      acc += cost;
      cur = { ...cur, era: tgt.edge.to };
    }
    return out;
  };

  const developTurns = (): number => {
    const live = myCities.filter((c) => !c.ruined);
    if (live.length === 0) return 0;
    /* 有一座城守不住 → 发展期立刻结束（守不住的时候不该再攒钱 / 升级） */
    if (!live.every((c) => defensible(c).state === 'hold')) return 0;
    return Math.max(10, boardOf(s, EARTH).w * 2);
  };


  /**
   * **这座城一手能造几个兵**：空产兵格 × 钱买得起几个。
   * 一处实现，两个读者：`laneStats.make` 与 `defensible` 的产能项。
   */
  const makeAt = (city: City): number => {
    const tiles = cityTiles(city);
    const free = tiles.filter((p) => !s.units.some((x) => x.x === p.x && x.y === p.y)).length;
    const price = bestPerCell(city)?.gold ?? 0;
    const gold = s.players[me]?.gold ?? 0;
    return price > 0 ? Math.min(free, Math.floor(gold / price)) : 0;
  };

  /**
   * **守得住吗**（W3.6 第 3b 步，）。
   *
   * 两件事都用现成的数，**不新拍系数**：
   *   · 时间窗 = `cityStand.rounds`（这座城按现在的火力还能撑几轮）——
   *     只能在这个窗口内赶到的人，才算得上"守军"或"威胁"；
   *   · 产能 = 一手能造几个 × 窗口，但被"钱总共买得起几个"卡住（钱是存量，不是每轮都有）。
   *
   * 判据只有一句：**守军身价 + 产能身价 ≥ 来犯身价 → 挡得住。**
   * 没有"几成""几倍"这种倍数——那是要调参的，而这里两边都是金币。
   */
  const defensible = (city: City, skip?: ReadonlySet<string>): DefendOutlook => {
    const stand = cityStand(city);
    if (stand.threats === 0) {
      return {
        state: 'hold',
        hold: true,
        rounds: Infinity,
        window: 0,
        onSiteWorth: 0,
        incomingWorth: 0,
        defWorth: 0,
        makeWorth: 0,
        foeWorth: 0,
        threats: 0,
        firstAt: Infinity,
        early: false,
        why: '没人打得着这座城',
      };
    }
    const window = Math.min(6, Number.isFinite(stand.rounds) ? Math.max(1, stand.rounds) : 6);
    /*
     * **两边用同一把尺量"现场"和"会来的"**。
     *
     * 第一版只给我方分了"在场 / 能回"，敌方仍然只按窗口求和——于是出现
     * "来犯 0、在场 0"这种比较，`0 > 0` 不成立，判据反而把一座**暂时没人打**的城
     * 判成"需要增援"（`T-2-01` 实测：敌人还在 10 手外，第 3 手就被召回守城，
     * 接管废墟的事被顶掉，五道题一起翻红）。
     *
     * 现在两边都分成 `here`（1 手内能到）和 `coming`（1 手以外、窗口内能到）：
     *   · 门口稳 = 门口没敌人，或者我方在场比敌方在场多；
     *   · 算上援军能赢 = 双方在场 + 会来的，我方占优（这条就是原来的 `hold`）。
     */
    const bucket = (units: Unit[]): { here: number; coming: number } => {
      let here = 0;
      let coming = 0;
      for (const u of units) {
        if (skip?.has(u.id)) continue;
        const t = world.marchTurns(u, city);
        if (t <= 1) here += unitWorth(s, u);
        else if (t <= window) coming += unitWorth(s, u);
      }
      return { here, coming };
    };
    const mine = bucket(myCombat);
    const foe = bucket(foeCombat);
    const onSiteWorth = mine.here;
    const incomingWorth = mine.coming;
    const defWorth = mine.here + mine.coming;
    const foeWorth = foe.here + foe.coming;
    const cell = bestPerCell(city);
    const price = cell?.gold ?? 0;
    const afford = price > 0 ? Math.floor((s.players[me]?.gold ?? 0) / price) : 0;
    const supply = price > 0 ? Math.min(makeAt(city) * window, afford) : 0;
    const makeWorth = supply * (cell?.worth ?? 0);
    /*
     * **三档（其中"来犯 0"那一版修过一次）**
     *
     * ① `hold`：门口稳（没人打，或在场比对方多）**且**算上援军能赢 → 不用回；
     * ② `reinforce`：门口不稳，但把能赶回来的人算上能赢 → **必须整队回去**；
     * ③ `lose`：算上援军也赢不了 → 回去也守不住，但城不能白送。
     *
     * 另加一条地板：`rounds === Infinity`（按现在这股火力打不塌）→ 一律 `hold`。
     */
    const stableNow = foe.here === 0 || mine.here > foe.here;
    const winsEventually = defWorth > foeWorth;
    /*
     * **提前看见威胁：判据是"回不来得及"，不是"敌人多近"**。
     *
     * 只按"门口有没有人"判，就永远等挨了第一下才动（`D-3-01`：敌人从 2~3 手外走过来，
     * 它打到第 9 手才发现城要塌）。
     * 但也不能按"敌人多近"判——那样前线接敌、家里 5~6 手外路过一支敌人也会被算进来。
     *
     * 判据：最早一批自己人 `earliestEta` 手能回城，敌人 `firstAt` 手后开始打。
     * 回得比挨打早（`<`）→ 不用提前动，等真挨打再说；回不赢（`>=`）→ 现在就得动。
     * 人本来就在城里（`earliestEta = 0`）时这条永远不成立——这正是"前线接敌不该回防"。
     *
     * 另加两个地板，都是实测出来的：
     *   · 门口已经有人（`foe.here > 0`）→ 走老口径，别抢"当下该不该打"的判断；
     *   · 城里已经有守军（`onSiteWorth > 0`）→ 提前把外面前锋拽回来是拿战术动作换安全感
     *     （`X-2-01` 实测：把自己那一步"合击"顶掉了）。
     */
    const etas = myCombat
      .filter((u) => !skip?.has(u.id))
      .map((u) => world.marchTurns(u, city))
      .filter((t) => Number.isFinite(t));
    const earliestEta = etas.length > 0 ? Math.min(...etas) : Infinity;
    /*
     * **来打城的那个敌人已经被我贴住了 → 不算"来不及"**。
     *
     * `earliestEta >= firstAt` 只回答"谁先到"，回答不了"它到得了吗"：
     * 敌人正被我方围在城外的空地上打，它根本没有余力走过去拆城，
     * 这时候把围攻的人拽回城，等于**拿一次合击换一份安全感**（`X-2-01` 就是这么翻红的：
     * 那一手"补一刀就收"被提前召回顶掉）。
     *
     * 判据是几何的、能数的：离城最近的那个敌人，身边一格内有没有我的人。
     */
    const nearestFoe = [...foeCombat]
      .sort((a, b) => world.marchTurns(a, city) - world.marchTurns(b, city) || (a.id < b.id ? -1 : 1))[0];
    const blocked =
      !!nearestFoe &&
      myCombat.some(
        (u) => !skip?.has(u.id) && Math.abs(u.x - nearestFoe.x) + Math.abs(u.y - nearestFoe.y) <= 1,
      );
    /*
     * **敌人得落在这个窗口里**才算"马上要开打"。
     *
     * `firstAt` 是"第几手开始挨打"，可以远在窗口之外（那说明这座城市眼下根本没有
     * 威胁，只是迟早会被路过）。不设这道闸，`S-011`/`S-013` 那种"敌人 5~6 手外"的
     * 开局就会被判成"来不及"，全军提前回城（这两道实测翻红）。
     */
    const soon =
      Number.isFinite(stand.firstAt) &&
      stand.firstAt <= EARLY_LEAD &&
      earliestEta >= stand.firstAt &&
      /* 现在动都赶不上（回城比城塌还晚）→ 提前召回也没用，别拿战术动作换 */
      earliestEta < stand.rounds &&
      onSiteWorth <= 0 &&
      foe.here === 0 &&
      !blocked;
    const state: DefendState = !Number.isFinite(stand.rounds)
      ? 'hold'
      : stableNow && !soon && winsEventually
        ? 'hold'
        : winsEventually
          ? 'reinforce'
          : 'lose';
    const money =
      `在场 ${Math.round(onSiteWorth)} + 能回 ${Math.round(incomingWorth)}` +
      `（${window} 轮补 ${supply} 个 / ${Math.round(makeWorth)}）`;
    const cmp = !Number.isFinite(stand.rounds)
      ? '打不塌'
      : state === 'hold'
        ? '稳'
        : state === 'reinforce'
          ? '＋能回才 ≥'
          : '<';
    return {
      state,
      hold: state === 'hold',
      rounds: stand.rounds,
      window,
      onSiteWorth,
      incomingWorth,
      defWorth,
      makeWorth,
      foeWorth,
      threats: stand.threats,
      firstAt: stand.firstAt,
      early: soon,
      why: `${money} ${cmp} 来犯 ${Math.round(foeWorth)}${
        soon ? `（${stand.firstAt} 手后开打，我最早 ${earliestEta} 手到）` : ''
      }`,
    };
  };

  /*
   * ── 预警──────────────────────────
   *
   * 三件东西：等时线（`raidTurns`）、`T_def`（`alertNeed`）、预警点（`watchSpot`）。
   * **只算，不决定**——派不派兵是决定层的事，这里一个字节都不影响现有判断。
   */

  /**
   * 摊等时线用的移动力：**看得见敌人就用敌人自己的（队伍按最慢的那个），
   * 一个都看不见就用我方速度当镜像**（用户口径："没信息就按和自己一样快估算"）。
   */
  const raidMove = foeCombat.length > 0 ? foeMove : move;

  const raidCache = new Map<string, Float64Array>();
  const raidTurns = (city: City): Float64Array => {
    const hit = raidCache.get(city.id);
    if (hit) return hit;
    /*
     * 从**城的每一格**同时出发摊开，按敌速换算成回合。
     * BFS 是对称的，所以"从城出发到 p"等于"从 p 走回城"，方向不用管。
     */
    const seeds = cityTiles(city).map((t) => t.y * boardOf(s, EARTH).w + t.x);
    const f = fieldOf(s, seeds, { perTurn: raidMove }).dist;
    raidCache.set(city.id, f);
    return f;
  };

  /**
   * **我组织守军还要几手**：两笔账取小的那个。
   *
   *   · **补新兵**：缺口身价 ÷ 单兵身价 = 要造几个；
   *     钱走的是**存量 + 每回合收入**，同时被空产兵格卡住（一手最多造几个）。
   *     ⚠️ **"产能"是每回合收入，不是金币存量**——存量只决定第一手能不能立刻买。
   *   · **把现有的兵调回来**：最近的那支走到城要几手。
   *
   * 两笔都取不到（没钱没产能、手里也没兵）→ `Infinity`，意思是"组织不出来"，
   * 这时预警的结论是"救不了，先攒钱/先修工事"，不是"再往前派人"。
   */
  const alertNeed = (city: City): number => {
    /* 需要的守军身价：**镜像估**——对面一只队伍 ≈ 我现在的战斗兵（没情报就按对手和我一样强） */
    let needWorth = 0;
    let homeWorth = 0;
    const outs: Array<{ w: number; t: number }> = [];
    for (const u of myCombat) {
      const w = unitWorth(s, u);
      const back = marchFrom(u, Math.max(1, effectiveStats(s, u).move ?? 2))[idxOn(s, EARTH, city.x, city.y)] ?? Infinity;
      needWorth += w;
      if (back <= 1) homeWorth += w; /* 一手能回城的，算"在家" */
      else outs.push({ w, t: back });
    }
    const gap = Math.max(0, needWorth - homeWorth);
    if (gap <= 0) return 0;

    /*
     * **调兵那条路：不是"最近那个人回来要几手"，是"人凑够要几手"。**
     *
     * 按到城时间排序、一个个往里加，加到"在家的 + 回来的 ≥ 需要的"那一刻为止——
     * 一个人回来不算数（他挡不住一支队伍）。所有人都回来还凑不够 → 走不通，`Infinity`。
     */
    let recall = Infinity;
    let acc = homeWorth;
    for (const o of [...outs].sort((a, b) => a.t - b.t)) {
      acc += o.w;
      if (acc >= needWorth) {
        recall = o.t;
        break;
      }
    }

    /* 补兵那条路：这一代每格最强的兵（不看此刻有没有空位——那是"能不能造"，不是"造多强"） */
    const unit = bestPerCell(city, false);
    if (!unit || unit.gold <= 0) return Number.isFinite(recall) ? recall : Infinity;
    const men = Math.ceil(gap / Math.max(1, unit.worth));
    const slots = cityTiles(city).filter(
      (t) => !s.units.some((x) => x.x === t.x && x.y === t.y),
    ).length;
    const income = incomeOf(s, me);
    const gold = s.players[me]?.gold ?? 0;
    if (slots <= 0 || income <= 0) return Number.isFinite(recall) ? recall : Infinity;
    /* 产兵格先卡：一手最多 slots 个；钱再卡：缺口那笔钱 ÷ 每回合收入 */
    const bySlots = Math.ceil(men / slots);
    const byGold = Math.ceil(Math.max(0, men * unit.gold - gold) / income);
    const build = Math.max(bySlots, byGold);

    return Math.min(build, recall);
  };

  /**
   * **走廊**：敌城 → 我城的真实最短路（沿"离我城更近"的梯度一格一格走回来）。
   *
   * 用按格计步的场（`stepFrom`）而不是回合场：一回合走 2 格时，
   * 十几格是同一个值，梯度就分不出方向了（这是 `stepToward` 当年踩过的坑）。
   */
  const corridorOf = (from: City, to: City): Array<{ x: number; y: number }> => {
    const field = stepFrom({ x: to.x, y: to.y });
    const path: Array<{ x: number; y: number }> = [];
    let cur = { x: from.x, y: from.y };
    let d = field[cur.y * boardOf(s, EARTH).w + cur.x] ?? Infinity;
    if (!Number.isFinite(d)) return [];
    for (let guard = 0; guard < boardOf(s, EARTH).w * boardOf(s, EARTH).h; guard += 1) {
      path.push(cur);
      if (d <= 0) break;
      let next: { x: number; y: number } | undefined;
      let best = d;
      for (const [dx, dy] of DIRS4) {
        const x = cur.x + dx;
        const y = cur.y + dy;
        if (x < 0 || y < 0 || x >= boardOf(s, EARTH).w || y >= boardOf(s, EARTH).h) continue;
        const v = field[y * boardOf(s, EARTH).w + x] ?? Infinity;
        if (v < best) {
          best = v;
          next = { x, y };
        }
      }
      if (!next) break;
      cur = next;
      d = best;
    }
    return path;
  };

  /**
   * **预警点**：走廊上第一个"敌人 `alertNeed` 手内能到城"的格（`edge`），
   * 再朝敌城方向退到"`edge` 刚好落在视野边缘"的位置（`at`）。
   *
   * 判"可行"只用一件事：**敌城门口到我的城，够不够 `alertNeed` 手**。
   * 不够（城挨得太近，12×12 就是这种）→ 预警这件事本身不成立，
   * 这时该做的是就地堆兵，不是往远处派人。
   */
  const watchSpot = (
    city: City,
    foeCity: City,
    vision: number,
  ): { at?: { x: number; y: number }; edge?: { x: number; y: number }; feasible: boolean; why: string } => {
    const need = alertNeed(city);
    if (!Number.isFinite(need)) return { feasible: false, why: '组织不出守军（没钱、没产兵格、手里也没兵）' };
    if (need <= 0) return { feasible: false, why: '现在就能守住，不需要预警' };
    const field = raidTurns(city);
    const gate = field[idxOn(s, EARTH, foeCity.x, foeCity.y)] ?? Infinity;
    if (!Number.isFinite(gate)) return { feasible: false, why: `${foeCity.id} 走不到我城（地形不通）` };
    if (gate <= need) {
      return {
        feasible: false,
        why: `敌城太近：从 ${foeCity.id} 出发只要 ${gate} 手就到，来不及（要 ${need} 手）`,
      };
    }
    const path = corridorOf(foeCity, city);
    if (path.length === 0) return { feasible: false, why: '找不到走廊' };
    const idx = path.findIndex((p) => (field[p.y * boardOf(s, EARTH).w + p.x] ?? Infinity) <= need);
    if (idx < 0) return { feasible: false, why: '走廊上找不到等时线（距离场和走廊不同源？）' };
    const edge = path[idx]!;
    /* 朝敌城方向退回"视野刚好盖住 edge"的位置：走 vision-1 格，edge 就落在视野边缘 */
    const at = path[Math.max(0, idx - Math.max(0, Math.round(vision) - 1))]!;
    return {
      at,
      edge,
      feasible: true,
      why: `敌人 ${need} 手内能到城的那一点是 (${edge.x},${edge.y})，站 (${at.x},${at.y}) 用 ${vision} 格视野刚好盖住`,
    };
  };

  /** 那一格现在有人看得见吗（引擎口径，和开火/记账同一个函数） */
  const alertCover = (at: { x: number; y: number }): boolean => canSeeTile(s, me, at.x, at.y);

  /**
   * **能同时打到这座城的格数**（W3 上限）：到任一城格的步数 ≤ 我方射程、能站人、不是城格。
   *
   * 为什么要它：一批送多少人，除了"送得到多少"（到货率 × 期限），还受"站得开几个"限制。
   * 40 步的大图上把 28 个人编成一批，多出来的只是排队——S-002 实测过"送 25 个只有 6 个能展开"。
   */
  const seatCache = new Map<string, number>();
  const siegeSeats = (city: City): number => {
    const hit = seatCache.get(city.id);
    if (hit !== undefined) return hit;
    const tiles = cityTiles(city);
    const inCity = new Set(tiles.map((t) => t.y * boardOf(s, EARTH).w + t.x));
    /* 射程按"这座城能造的最强兵"算——它就是将来站上去的那批人 */
    const type = bestPerCell(city)?.type;
    const range = Math.max(1, type ? (utype(s, type).range ?? 1) : 1);
    /* 从每一格城格出发做一次距离场，取最小（城是 2×2，从左上角算会偏 1~2 格） */
    const fields = tiles.map((t) => stepFrom({ x: t.x, y: t.y }));
    /* 按图取格：裸格表永远是地球那张，多图下会静默出错（`lint:boards` 会拦） */
    let seats = 0;
    for (let y = 0; y < boardOf(s, EARTH).h; y++) {
      for (let x = 0; x < boardOf(s, EARTH).w; x++) {
        const k = y * boardOf(s, EARTH).w + x;
        if (inCity.has(k)) continue;
        const terr = surfaceTerrain(tileAtOn(s, EARTH, x, y));
        if (!terr || !passable(terr)) continue;
        let steps = Infinity;
        for (const f of fields) steps = Math.min(steps, f[k] ?? Infinity);
        if (steps <= range) seats += 1;
      }
    }
    seatCache.set(city.id, seats);
    return seats;
  };

  /**
   * **我方所有单位出发的距离场（按格计步）**——一次算好给三处共用：
   * `canReach`（走不走得通）、`crossingOf`（渡口离我们多远）。
   * 源取"我的战斗兵 + 经济兵"，一个都没有时退回我方城的格子。
   */
  let myFieldCache: Float64Array | undefined;
  const myStepField = (): Float64Array => {
    if (myFieldCache) return myFieldCache;
    const src = [...myCombat, ...myEcon];
    const seeds =
      src.length > 0
        ? src.map((u) => u.y * boardOf(s, EARTH).w + u.x)
        : myCities.map((c) => c.y * boardOf(s, EARTH).w + c.x);
    myFieldCache = fieldOf(s, seeds, { perTurn: 1 }).dist;
    return myFieldCache;
  };

  const reachCache = new Map<string, boolean>();
  /**
   * **走得到这座城吗**：城的 2×2 格 + 外面一圈里，有没有一格在我的距离场里是有限的。
   * 水面走不通（`passable('water')` 为假），所以断河时这里一定是 `false`。
   */
  const canReach = (city: City): boolean => {
    const hit = reachCache.get(city.id);
    if (hit !== undefined) return hit;
    const f = myStepField();
    const size = city.size ?? 2;
    let ok = false;
    for (let y = city.y - 1; y <= city.y + size && !ok; y += 1) {
      for (let x = city.x - 1; x <= city.x + size && !ok; x += 1) {
        if (x < 0 || y < 0 || x >= boardOf(s, EARTH).w || y >= boardOf(s, EARTH).h) continue;
        if (Number.isFinite(f[y * boardOf(s, EARTH).w + x])) ok = true;
      }
    }
    reachCache.set(city.id, ok);
    return ok;
  };

  const DIRS4 = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
  const crossCache = new Map<string, BridgeOutlook>();

  /**
   * **最窄的渡口在哪**（学 v3 的 `crossingPointOf`）。
   *
   * 遍历每一格水面/沼泽，对四个方向各问一次：
   *   · 身后那一格必须是**能走的地**（岸，或者已经铺好的桥）；
   *   · 朝前数连续的"能架桥的格"（水/沼泽），数到岸为止——数不出来（河太宽）就跳过。
   * 选法：**格数最少优先**，同格数再比"从我方到岸 + 从对岸到敌城"的步数之和。
   * 不这么选就会在湖心架桥、在河湾抄近路（v3 的实测）。
   */
  const bridgeOutlook = (city: City): BridgeOutlook => {
    const hit = crossCache.get(city.id);
    if (hit) return hit;
    /*
     * **废墟和自己的城不适用架桥**。
     *
     * "走不到"只可能有两种原因：地形挡死（水/山），或者我根本没有单位。
     * **废墟不是原因**——废墟的地形是可通行的，走得到；它要办的是接管，不是架桥。
     * 加这一条是防"调用方传错城"：`world.foeCities` 里**是含废墟的**（只按 owner 过滤），
     * 谁哪天直接拿它喂进来，就会把"这座城已经是废墟"误报成"走不到、要架桥"。
     */
    if (city.ruined === true || (city.owner && city.owner === me)) {
      const out: BridgeOutlook = { reach: true, why: '废墟/自己的城，不适用架桥' };
      crossCache.set(city.id, out);
      return out;
    }
    if (canReach(city)) {
      const out: BridgeOutlook = { reach: true, why: '走得到，不用架桥' };
      crossCache.set(city.id, out);
      return out;
    }
    const my = myStepField();
    const size = city.size ?? 2;
    const center = { x: city.x + Math.floor(size / 2), y: city.y + Math.floor(size / 2) };
    const toFoe = stepFrom(center);
    let best: { x: number; y: number; dir: [number, number]; cells: number; score: number } | null = null;
    for (let y = 0; y < boardOf(s, EARTH).h; y += 1) {
      for (let x = 0; x < boardOf(s, EARTH).w; x += 1) {
        const here = surfaceTerrain(tileAtOn(s, EARTH, x, y));
        if (here !== 'water' && here !== 'marsh') continue;
        for (const [dx, dy] of DIRS4) {
          const bx = x - dx;
          const by = y - dy;
          if (bx < 0 || by < 0 || bx >= boardOf(s, EARTH).w || by >= boardOf(s, EARTH).h) continue;
          const back = surfaceTerrain(tileAtOn(s, EARTH, bx, by));
          if (!back || !passable(back) || back === 'city') continue;
          /* 朝前数：连续的"能架桥的格"，到岸为止；超过 4 格说明这条不是窄口 */
          let cells = 0;
          let cx = x;
          let cy = y;
          let far: { x: number; y: number } | null = null;
          for (let k = 0; k < 4; k += 1) {
            if (cx < 0 || cy < 0 || cx >= boardOf(s, EARTH).w || cy >= boardOf(s, EARTH).h) break;
            const t = surfaceTerrain(tileAtOn(s, EARTH, cx, cy));
            if (!t) break;
            if (passable(t)) {
              far = { x: cx, y: cy };
              break;
            }
            if (t !== 'water' && t !== 'marsh') break;
            cells += 1;
            cx += dx;
            cy += dy;
          }
          if (!far || cells === 0) continue;
          const fromMe = my[by * boardOf(s, EARTH).w + bx] ?? Infinity;
          const onward = toFoe[far.y * boardOf(s, EARTH).w + far.x] ?? Infinity;
          if (!Number.isFinite(fromMe) || !Number.isFinite(onward)) continue;
          const score = fromMe + onward;
          if (!best || cells < best.cells || (cells === best.cells && score < best.score)) {
            best = { x, y, dir: [dx, dy], cells, score };
          }
        }
      }
    }
    if (!best) {
      const out: BridgeOutlook = { reach: false, why: '走不到，也找不到能架桥的窄口（河太宽/没有岸）' };
      crossCache.set(city.id, out);
      return out;
    }
    const bridgeDef = utype(s, 'bridge');
    const out: BridgeOutlook = {
      reach: false,
      crossing: { x: best.x, y: best.y, dir: best.dir, cells: best.cells },
      cost: {
        cells: best.cells,
        gold: best.cells * (bridgeDef.cost ?? 45),
        work: best.cells * (bridgeDef.buildCost ?? 8),
      },
      why: `走不到，最窄的渡口在 (${best.x},${best.y}) 朝 ${best.dir[0] > 0 ? '东' : best.dir[0] < 0 ? '西' : best.dir[1] > 0 ? '南' : '北'}，要铺 ${best.cells} 格`,
    };
    crossCache.set(city.id, out);
    return out;
  };

  const needsCache = new Map<string, boolean>();
  /**
   * **忽略桥面**的连通性（W4-4d-3）。
   *
   * 和 `canReach` 用的是同一个问题，只是把"桥面"当成水——因为桥会塌，
   * 依赖桥的路随时可能断。断得起 = 要留修桥的钱。
   */
  const needsBridge = (city: City): boolean => {
    const hit = needsCache.get(city.id);
    if (hit !== undefined) return hit;
    const src = [...myCombat, ...myBuilders, ...myEcon];
    const seeds =
      src.length > 0 ? src.map((u) => u.y * boardOf(s, EARTH).w + u.x) : myCities.map((c) => c.y * boardOf(s, EARTH).w + c.x);
    const seen = new Set<number>(seeds);
    const q = [...seeds];
    for (let h = 0; h < q.length; h += 1) {
      const k = q[h]!;
      const x = k % boardOf(s, EARTH).w;
      const y = (k - x) / boardOf(s, EARTH).w;
      for (const [dx, dy] of DIRS4) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= boardOf(s, EARTH).w || ny >= boardOf(s, EARTH).h) continue;
        const nk = ny * boardOf(s, EARTH).w + nx;
        if (seen.has(nk)) continue;
        const t = surfaceTerrain(tileAtOn(s, EARTH, nx, ny));
        if (!t || !passable(t) || t === 'bridge') continue;
        seen.add(nk);
        q.push(nk);
      }
    }
    const size = city.size ?? 2;
    let ok = false;
    for (let y = city.y - 1; y <= city.y + size && !ok; y += 1) {
      for (let x = city.x - 1; x <= city.x + size && !ok; x += 1) {
        if (x < 0 || y < 0 || x >= boardOf(s, EARTH).w || y >= boardOf(s, EARTH).h) continue;
        if (seen.has(y * boardOf(s, EARTH).w + x)) ok = true;
      }
    }
    needsCache.set(city.id, !ok);
    return !ok;
  };

  const world: World = {
    me,
    foe,
    w: boardOf(s, EARTH).w,
    h: boardOf(s, EARTH).h,
    cities,
    myCities,
    foeCities,
    myCombat: [...myCombat].sort(
      (a, b) => (foeCities.length ? distToNearestFoeCity(a) - distToNearestFoeCity(b) : 0),
    ),
    myEcon,
    myBuilders,
    foeCombat,
    needs,
    keepClear: [...new Set(keepClear)],
    /*
     * `turnsFrom` 保持**中位移动力**口径（`move`）：它是"这一带离我多远"的
     * 粗糙刻度，读者是预警点和覆盖圈，不需要按兵区分。
     * 按兵区分的是 `marchTurns(u, city)`。
     */
    turnsFrom(p) {
      return marchFrom(p, move);
    },
    stepsFrom(p) {
      return stepFrom(p);
    },
    /**
     * **这个兵走到那座城要几回合**。
     *
     * v5 第 8 步起**按它自己的移动力**算（以前所有兵共用中位速度）。
     * `from` 是 `Unit` 时取它的实际移动力；传坐标时退回中位口径。
     */
    marchTurns(from, to) {
      if (from.x === to.x && from.y === to.y) return 0;
      const moveOf = 'type' in from ? Math.max(1, effectiveStats(s, from as Unit).move ?? 2) : move;
      const f = marchFrom(from, moveOf);
      const direct = f[idxOn(s, EARTH, to.x, to.y)] ?? Infinity;
      if (Number.isFinite(direct)) return direct;
      /*
       * **走到城门口也算到**（v5 第 8 步）。
       *
       * `searchMovement` 不许站进敌城（敌方建筑不能停），所以一回合图里
       * 城的 2×2 是**孤岛**——"走到城的锚点"永远是 `Infinity`。
       * 而行军的真实目标是"摸到城墙边"，也就是城的**外一圈**。
       *
       * 老的 `marchTurns` 能给出数，是因为它用只算地形的场（能穿城），
       * 那个数偏小（相当于"穿墙站进去"）。所以这里改成取外一圈的最小值。
       */
      const city = s.cities.find((c) => c.x === to.x && c.y === to.y);
      if (!city) return Infinity;
      const sz = city.size ?? 2;
      let best = Infinity;
      for (let y = city.y - 1; y <= city.y + sz; y++) {
        for (let x = city.x - 1; x <= city.x + sz; x++) {
          if (x < 0 || y < 0 || x >= boardOf(s, EARTH).w || y >= boardOf(s, EARTH).h) continue;
          /* 只取外圈，城自己那几格不参与 */
          if (x >= city.x && x < city.x + sz && y >= city.y && y < city.y + sz) continue;
          const v = f[y * boardOf(s, EARTH).w + x] ?? Infinity;
          if (v < best) best = v;
        }
      }
      return best;
    },
    marchTurnsOf(from, to, move) {
      if (from.x === to.x && from.y === to.y) return 0;
      const steps = stepFrom(from)[idxOn(s, EARTH, to.x, to.y)] ?? Infinity;
      if (!Number.isFinite(steps)) return Infinity;
      return Math.ceil(steps / Math.max(1, move));
    },
    foeEta(p) {
      return foeEtaAt(p);
    },
    raidTurns,
    raidMove,
    alertNeed,
    watchSpot,
    alertCover,
    roleOf(city) {
      return roleMap.get(city.id) ?? 'safe';
    },
    cityStand,
    defensible,
    bridgeOutlook,
    needsBridge,
    siegeSeats,
    laneStats(ids, city) {
      const split = contactSplit(ids, city);
      return {
        front: split.front.length,
        road: split.road.length,
        make: makeAt(city),
        engaged: split.engaged.length,
      };
    },
    contacts(ids, city) {
      const split = contactSplit(ids, city);
      return [...split.front, ...split.engaged];
    },
    corridorWidth(p, toward) {
      const dx = Math.sign(toward.x - p.x);
      const dy = Math.sign(toward.y - p.y);
      /* 法向：把"朝目标"的向量转 90° */
      const nx = -dy;
      const ny = dx;
      if (nx === 0 && ny === 0) return 1;
      const walkable = (x: number, y: number): boolean => {
        if (x < 0 || y < 0 || x >= boardOf(s, EARTH).w || y >= boardOf(s, EARTH).h) return false;
        const t = surfaceTerrain(boardOf(s, EARTH).tiles[y * boardOf(s, EARTH).w + x]);
        if (!t || !passable(t)) return false;
        const occ = s.units.find((u) => u.x === x && u.y === y && !bridgeSupportedBy(boardOf(s, EARTH).tiles[y * boardOf(s, EARTH).w + x], u));
        return !occ || occ.owner === me;
      };
      let w = 1;
      for (const sgn of [1, -1] as const) {
        for (let i = 1; i <= 4; i++) {
          if (!walkable(p.x + nx * sgn * i, p.y + ny * sgn * i)) break;
          w += 1;
        }
      }
      return w;
    },
    /*
     * 废墟：只在**看得见**的城里找（`s` 已经是玩家视角裁过的 state）。
     * 单独列出来，是因为"敌城"和"敌城的废墟"要办的事完全不同：
     * 前者是打掉，后者是塞钱 + 走进去。
     */
    ruins: s.cities.filter((c) => c.ruined === true),
    ruinCost: (city) => rebuildCost(city, s.config?.freeRebuild === true),
    /*
     * 谁够得着这座废墟。
     *
     * **不再自己算一张 BFS**：它和威胁场问的是同一件事
     * ——"这个敌人离这几格有多远"。现在读的是同一份 `foeSteps`：
     * 对每个敌人看"它到废墟最近一格的步数 ≤ 自己的移动力 + 射程"。
     */
    ruinThreats: (city) => {
      const cells = cityTiles(city).map((t) => t.y * boardOf(s, EARTH).w + t.x);
      if (cells.length === 0) return [];
      const nearest = (f: (typeof foeSteps)[number]): number => {
        let best = Infinity;
        for (const k of cells) best = Math.min(best, f.dist[k] ?? Infinity);
        return best;
      };
      return foeSteps.filter((f) => nearest(f) <= f.move + f.range).map((f) => f.unit);
    },
    captureCandidates: () =>
      myCombat.filter((u) => u.hp > 0 && utype(s, u.type).category !== 'building'),
    affordableCombat: (city, gold) => affordable(city, gold),
    eraLadder(city) {
      return eraLadderOf(city);
    },
    developLeft,
    developTurns,
    raid,
    buildable,
    matchupWorth,
    battlePlan,

    econSpots() {
      if (spotCache) return spotCache;
      const keep = new Set(keepClear);
      /*
       * 桥口的八邻域也排除（沿用 `bestYieldStep` 的口径）：过道边上也是过道。
       * 只对**桥**成立——城格那一圈不能一起排掉（S-015 那两格可用的森林贴着城墙，
       * 一刀切会把它们也排掉，三个伐木工又只能站平原产 3）。
       */
      const nearBridge = new Set<number>();
      for (const k of keepClear) {
        if (surfaceTerrain(boardOf(s, EARTH).tiles[k]) !== 'bridge') continue;
        const kx = k % boardOf(s, EARTH).w;
        const ky = (k - kx) / boardOf(s, EARTH).w;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1], [0, 0]] as const) {
          const x = kx + dx;
          const y = ky + dy;
          if (x < 0 || y < 0 || x >= boardOf(s, EARTH).w || y >= boardOf(s, EARTH).h) continue;
          nearBridge.add(y * boardOf(s, EARTH).w + x);
        }
      }

      const out: EconSpot[] = [];
      const seen = new Set<number>();
      for (const city of myCities) {
        const defs = Object.values(s.unitTypes).filter(
          (d) => d.category === 'economy' && (d.era ?? 1) <= (city.era ?? 1),
        );
        if (defs.length === 0) continue;
        /*
         * 每个兵种一张"走过去要几步"的表（穿林 / 移动力都算进去）。
         *
         * **v5 改动（第 6 步）：`through: 'units'`——步数按"穿自己人"算。**
         *
         * 以前这张场不算人（`through` 缺省 `none`），于是"算出来 3 步能到"的岗，
         * 真走的时候被自己人挡住，只好改道。实测：16×16 一局里 63 个候选岗有
         * 19 个是"不算人可达、穿了人不可达"——**算出来的路根本走不通**。
         *
         * 为什么穿人而不是"避人"：经济兵是一队人挨着走，前面的人会让开
         * （规则层允许穿过自己人、但不能停在自己人身上）。所以"穿过去要几步"
         * 才是真答案，"一个人都不碰"会算出没人走得到的空岗。
         */
        const walk = new Map<string, Float64Array>();
        for (const d of defs) {
          const forestWalk = (d.abilities ?? []).includes('forest-walk');
          walk.set(
            d.id,
            reachField({ cells: [city.y * boardOf(s, EARTH).w + city.x] }, null, reachGraph(s, {
              unit: d,
              through: 'units',
              ally: me,
              cost: (t: string) => (t === 'forest' && !forestWalk ? 2 : 1),
            })).d,
          );
        }

        for (let k = 0; k < boardOf(s, EARTH).w * boardOf(s, EARTH).h; k++) {
          /*
           * ⚠️ **`keep` / `nearBridge` 是"别停在这里"，不是"走不过这里"。**
           *
           * 所以它们只能当**候选岗的筛选条件**，不能塞进 `exclude` 当墙：
           * 实测把 `keepClear` 当墙，城会被自己那一圈"必须空出来"的格围死
           * （16×16 一局：从城出发可达格 87 → 4，候选岗 63 → 0）。
           * 那一圈格本来就是要空着的，但**经过**它们完全合法。
           */
          if (seen.has(k) || keep.has(k) || nearBridge.has(k)) continue;
          const t = surfaceTerrain(boardOf(s, EARTH).tiles[k]);
          if (!t || !passable(t)) continue;
          /*
           * **自家经济兵站着的格，仍然算候选。**
           *
           * 全排除会出事：兵一站上自己的岗，那格就从表里消失 → 配对整体错位 →
           * 下一手它被判"没岗"、别人被顶到远处，来回挪（实测 S-015：两个伐木工
           * 在 (4,6)/(4,7) 之间每手互换）。
           * 敌人和平民以外的自家单位（战斗兵）仍然排除——那种格是真的站不上。
           */
          const occ = s.units.find((u) => u.y * boardOf(s, EARTH).w + u.x === k);
          if (occ && (occ.owner !== me || utype(s, occ.type).category !== 'economy')) continue;
          const x = k % boardOf(s, EARTH).w;
          const y = (k - x) / boardOf(s, EARTH).w;

          let best: EconSpot | null = null;
          for (const d of defs) {
            /*
             * **城格只派给"城里产出最高"的经济兵种**。
             *
             * 挨打的时候城格不在 `keepClear` 里（守军要站进去吃护甲），于是它们也成了
             * 岗位候选；只要这个兵种在城里有产出（`unitYieldAt > 0`），就会被派进去占着产兵格。
             * 原版里 `farmer/herder/lumberjack` 城里是 0，`planter` 6、`agribusiness` 32——
             * 全都不是"城里最高"（最高分别是 7 / 8 / 12 / 20 / 48），所以**原版一个都不该进城**。
             * 扩展包里有"城里最高"的经济单位（那是它的设计），这类照旧允许。
             *
             * 判据是"这一类兵种的城市场地是不是它的最高产地"，与当前局面无关：
             * 不拍系数、也不看"别处还有没有空位"。
             */
            if (t === 'city') {
              const inc = (d.incomeByTerrain ?? {}) as Record<string, number | undefined>;
              const onCity = inc.city ?? 0;
              const top = Math.max(0, ...Object.values(inc).map((v) => v ?? 0));
              if (onCity <= 0 || onCity < top) continue;
            }
            const g = unitYieldAt(s, { type: d.id } as never, x, y).gold ?? 0;
            if (g <= 0) continue;
            const raw = walk.get(d.id)![k]!;
            if (!Number.isFinite(raw)) continue;
            /* 兵种是格子的属性：同一格派几回合产能最高的那个 */
            if (best && g <= best.yield) continue;
            best = {
              type: d.id,
              x,
              y,
              yield: g,
              turns: Math.ceil(raw / Math.max(1, d.move ?? 2)),
              gold: recruitPriceOf(s, me, d).gold,
              cityId: city.id,
            };
          }
          if (best) {
            seen.add(k);
            out.push(best);
          }
        }
      }
      spotCache = out;
      return out;
    },

    /**
     * **唯一的距离场入口**（V5-1 第 3 步：改走 `core/reach.ts`）。
     *
     * 这里只做**参数翻译**，不算任何东西：
     * 旧的 `FieldOpt`（8 个开关）→ 新的 `graph()` 造图 + `field()` 查。
     * 翻译表见 `docs/DESIGN-REACH-GRAPH-.md` §2.1。
     *
     * 返回值仍然是旧的字段名（`dist` / `prev`），因为调用点还没搬完
     * （那是第 4 步的事）。**搬完之后这层可以删。**
     */
    reach(S, T, opt = {}) {
      return reachField(
        S,
        T,
        reachGraph(s, {
          unit: opt.unit,
          walk: opt.walk,
          through: opt.through,
          ally: me,
          exclude: opt.exclude,
          cost: opt.cost,
        }),
      );
    },

    field(sources, opt = {}) {
      /* 老形状：`dist` / `prev`。新代码请用 `reach()`。 */
      const g = reachGraph(s, {
        through: opt.through ?? 'none',
        ally: opt.ally ?? me,
        cost: opt.costOf ?? ((): number => 1),
        unit: opt.unit,
      });
      const f = reachField({ cells: sources }, null, g);
      const perTurn = Math.max(1, opt.perTurn ?? 1);
      if (perTurn !== 1) {
        for (let i = 0; i < f.d.length; i++) if (Number.isFinite(f.d[i]!)) f.d[i] = Math.ceil(f.d[i]! / perTurn);
      }
      if (opt.maxDist !== undefined && opt.maxDist < Infinity) {
        for (let i = 0; i < f.d.length; i++) {
          if (f.d[i]! > opt.maxDist) {
            f.d[i] = Infinity;
            f.nxt[i] = -1;
          }
        }
      }
      return { dist: f.d, prev: f.nxt };
    },
  };
  return world;
}
