// 境界、经验、寿元、生命

import type { GameState, Unit, UnitTypeDef } from '../types.ts';
import { ANOMALY_ABILITY_ID, SPIRIT_ASCENSION_RANK, isSwordCultivatorType, isBloodCultivatorType } from './identity.ts';

// --- 升级事件监听机制 ---
type RankUpListener = (u: Unit, s: GameState, oldRank?: number) => void;
const rankUpListeners: RankUpListener[] = [];

/** 
 * 注册升级监听器。
 * 【警告】不要在 progression.ts 里直接 import 技能或能力！
 * 必须通过这里注册回调，否则会导致循环依赖，游戏直接卡死。
 */
export function onRankUp(fn: RankUpListener) {
  rankUpListeners.push(fn);
}

/**
 * 【仅限测试/调试使用】
 * 清空所有升级监听器，防止测试用例或热更新（HMR）时重复注册。
 * 游戏正常运行中绝不要调用此函数。
 */
export function _resetRankUpListenersForTest(): void {
  rankUpListeners.length = 0;
}

// 境界名称
export const REALMS: string[] = ["凡人","炼气","筑基","金丹","元婴","化神","返虚","合体","大乘","渡劫"];

// 最大等级
export const MAX_RANK = 9;

/** 寿元耗尽后还能撑几年才真正老死 */
export const AGING_DEATH_AGE = 3;

/**
 * 寿元：凡人的基础年数，以及每一级加多少。
 * 规则书里"凡人只有十年寿元 / 每级增加 9 年"就是这两个数，别再手打。
 */
export const LIFESPAN_BASE = 10;
export const LIFESPAN_PER_RANK = 9;

/** 打坐：每回合的保底经验（实际是 境界 + 这个数，剑修再打对折） */
export const EXP_GROWTH_FLAT = 2;

/**
 * 低境界的额外打坐加成，下标 = 当前境界，越界取 0。
 *
 * ── 为什么需要它（2026-11-09）──────────────────────────────
 *
 * 修士的成长是"前期慢、后期陡"，而本体的科技是线性的。0→3 期要 **34 回合**
 * （接近一整年），那时候本体早换了两代兵——"发展修真路线"于是成了
 * "这局别打了"，实机反馈就是"修士赶不上同时代的科技"。
 *
 * ── 为什么不直接调大 EXP_GROWTH_FLAT ───────────────────────
 *
 * 那条线是全境界共享的。调大之后**纯挂机能冲到 6 级**，而
 * "挂机到 5 级封顶、再往上必须靠打仗续命"是这个包的地基
 * （见 `scripts/tests/packs/cultivation.test.ts` 的「纯挂机曲线」）。
 *
 * 所以加成只给 0~2 期：**起步快一倍，天花板一格不动**。
 * 3 期之后回到 `境界 + EXP_GROWTH_FLAT`，高境界的节奏和以前完全一样。
 */
export const LOW_RANK_GROWTH: readonly number[] = [5, 4, 2];

/**
 * 魔修每回合打坐只有这么多——固定 1 点，不随境界长。
 *
 * 它不是"练"出来的：全部修为靠「血祭」炼化（见 skills/blood-rite.ts）。
 * 这条是那个设计的地基：不给打坐，血祭才有存在的理由。
 */
export const EXP_GROWTH_BLOOD = 1;

/**
 * ── 经验墙：**已删除**（2026-12-14）────────────────────────────────
 *
 * 这里原来有两个常量 `HIGH_RANK_EXP_FROM = 6` / `HIGH_RANK_EXP_MUL = 1.65`：
 * 6 级以上的门槛额外乘 1.65，硬插一道坎。
 *
 * 用户 2026-12-14：「墙 1.65 直接去掉，调整了指数项的系数就已经达到效果了。」
 *
 * 理由站得住：那道墙的可见表现就是**曲线在 5→6 之间突然跳 5 倍**
 * （本级要付 139 → 685），一眼看得出是两段拼起来的。
 * 而 `0.1·4^r` 这个指数项本身在 r=6 之后就已经足够陡
 * （4⁹ = 262144 → 6→9 级自然拉开四倍以上的间距），不需要再乘一刀。
 *
 * 删掉之后曲线是**一条式子**，没有分段、没有特殊级：
 *
 *   expForRank(r) = floor(10 + 10·r·(r+1) + 0.1·4^r)
 *
 * 相邻两级"本级要付"的比值：
 *   2.05 1.59 1.52 1.79 2.41 3.21 3.71 3.91
 * ——单调变陡，没有断崖。这就是"优雅"该有的样子。
 *
 * 完整对比见 `docs/CALC-CULTIVATION-EXP-Q01-2026-12-14.md`。
 */

// 读取当前经验，如果没有初始化就返回 0
export function getExp(u: Unit): number {
  return (u.custom?.exp as number) ?? 0;
}

/**
 * 从 `rank` 级升到 `rank + 1` 级所需的总经验门槛。
 *
 * 语义直接来自旧 `getRank` 的 while 循环在 `rank = r` 时的检查
 * `exp >= expForRank(r)`，所以它天然是"从 r 升到 r+1 的门槛"：
 *   expForRank(0) = 10  → 0 级升 1 级
 *   expForRank(1) = 30  → 1 级升 2 级（累计）
 *   expForRank(2) = 71  → 2 级升 3 级（累计）
 *
 * **一条式子，没有分段**（2026-12-14 去掉了 6 级以上的 1.65 墙，
 * 见上面那段说明）。
 *
 * ── 2026-12-14：0.05 → 0.1 ──────────────────────────────────────
 *
 * 用户："把 0.05·4^r 中的 0.05 改成 0.1，看看对节奏有什么变化。"
 *
 * 这个系数**只影响高阶**（4 的多少次方在低阶很小），实测：
 *   0~3 级    +0% ~ +3%   一分钱没动
 *   4~5 级    +11% / +27% 基本感觉不到
 *   6~9 级    +42% ~ +98% 这才是这一刀真正切到的地方
 *
 * 完整的推演表和取舍在 `docs/CALC-CULTIVATION-EXP-Q01-2026-12-14.md`。
 */
export function expForRank(rank: number): number {
  return Math.floor(10 + 10 * rank * (rank + 1) + 0.1 * 4 ** rank);
}

/**
 * 读境界等级。
 *
 * 2026-11-04 起，等级是**存在 `custom.rank` 上的显式字段**，不再每次
 * 现场反推。理由有三个：
 *   1. 「灵体重生」要强制降 1 级，而经验是被减半的——两者不联动，
 *      用 while 反推做不到"exp 掉一半但等级只掉一级"；
 *   2. 未来的「燃烧修为」要"消耗经验但不掉级"，同样要求解耦；
 *   3. `addExp` 的升级判定需要知道"当前是不是真的升了级"，
 *      反推版本里 `newRank > rank` 的比较口径和 exp 减少后的反推混在一起，
 *      一旦 exp 能被外部减少就会误判。
 *
 * 老存档没有这个字段：反推一次并写回。反推是确定性的，写回不改变任何
 * 面板可见数字，所以即使被 UI 的 `effectiveStats` 触发（它承诺纯查询）
 * 也不会出现"看一眼面板规则就变了"。
 *
 * 反推后，如果外部只改 `custom.exp` 而不改 `custom.rank`，下次读仍是
 * 反推那一次的值——这正是"经验和等级解耦"的语义。
 */
export function getRank(u: Unit): number {
  /*
   * 境界覆盖（平等图腾）。
   *
   * 放在缓存之前：这个值是**每一拍现算的**（视野里的敌人变了它就变了），
   * 缓存住会造成"看到过高手就永远是高手"。真正的伤害/血量加成都读这里，
   * 所以只要这一层认，境界就是动态的、连锁的。
   */
  const override = u.custom?.rankOverride;
  if (typeof override === 'number') return override;
  const cached = u.custom?.rank;
  if (typeof cached === 'number') return cached;
  const exp = getExp(u);
  let rank = 0;
  while (rank < MAX_RANK && exp >= expForRank(rank)) rank++;
  u.custom = { ...(u.custom ?? {}), rank };
  return rank;
}

// 本地算最大血量的函数（核心规则里的 maxHpOf 也是这么写的）
export function getMaxHp(s: GameState, u: Unit): number {
  // 从本局兵种表里取基础血量，然后加上单位自己积累的额外血量
  return (s.unitTypes[u.type]?.maxHp ?? 0) + (u.maxHpBonus ?? 0);
}

/**
 * 生命上限曲线。单一真相是「每一级给多少」，累计值由它求和得出。
 *
 * 以前是一句闭式函数作差：`floor(8.5·Δr + 0.0685·(F(to) − F(from)))`。
 * 那个写法短，但它和累计值成了两条路径——跨级算 `floor(F(to) − F(from))`、
 * 逐级算 `Σ floor(单级)`，取整点不同。实测 2→4 / 3→5 / 4→6 / 5→7 / 6→8 / 7→9
 * 六档会差 1 点：**同样多的经验，一次跳两级比连升两次少 1 点血**。
 * 剑气纵横一次给几百经验、直接跳级时就会命中这个分支。
 *
 * 现在统一成「逐级增量求和」：跳级就是分几步走，天然一致；要调「每级加多少血」
 * 也只改 hpGainForRank 一处，累计值、灵体重生的重置、规则书全跟着走。
 */

/** 从 rank-1 升到 rank 时，生命上限增加多少（rank ≤ 0 恒为 0） */
export function hpGainForRank(rank: number): number {
  if (rank <= 0) return 0;
  const shape = (r: number) => r ** 3 * 1.8 ** r;
  // 8.5 是每级的固定部分，0.0685·r³·1.8^r 是越往后越陡的指数部分
  return Math.floor(8.5 + 0.0685 * (shape(rank) - shape(rank - 1)));
}

/** 0 级升到 rank 级，一共加了多少生命上限 */
export function totalHpBonusForRank(rank: number): number {
  let total = 0;
  for (let r = 1; r <= rank; r++) total += hpGainForRank(r);
  return total;
}

/** 从 fromRank 升到 toRank 加多少（跨级 = 逐级累加，和连升几次完全一致） */
export function maxHpDeltaBetween(fromRank: number, toRank: number): number {
  if (toRank <= fromRank) return 0;
  return totalHpBonusForRank(toRank) - totalHpBonusForRank(fromRank);
}

/**
 * 设置经验并重算等级。
 *
 * 用于"扮演特定等级"的场景：测试、调试、未来的读档导入/回合回放。
 * 和 `addExp` 的差别：
 *   · `addExp` 走升级流程（回血、战报、技能领悟），只能升不降；
 *   · 这里**只设置数值**，不触发任何副作用——正是"我想让这个单位处于
 *     rank=x、exp=y 的状态"该用的入口。
 *
 * 不重置 `custom.rank` 的话，`getRank` 会继续读旧缓存。这是 2026-11-04
 * 等级显式化之后的设计：exp 和 rank 解耦，改 exp 不代表改 rank。
 * 想"按 exp 反推等级"就调这个函数；想"只减经验不掉级"就只改 `custom.exp`。
 */
export function setCultivationExp(u: Unit, exp: number): void {
  u.custom = { ...(u.custom ?? {}), exp };
  delete u.custom.rank;
  getRank(u);   // 触发反推并写回
}

/**
 * 直接把一个单位设到指定境界（**不改天花板，也不会被经验反推回去**）。
 *
 * 和 `setCultivationExp` 的区别，就是"等级"和"经验"到底谁说了算：
 *   · `setCultivationExp(n)` 删掉 rank 缓存、让经验反推等级——**等级跟着经验走**；
 *   · 这里两个值都写明：rank = 你要的等级，exp = 该等级的门槛——
 *     **等级独立存在**，之后加经验只会往上加，不会把它拉回去。
 *
 * 为什么后者才是"解耦"的本意（用户 2026-12-12 纠正）：
 * 当初把 `custom.rank` 从"每次反推"改成"显式字段"，目的之一就是
 * **可以随意改一个单位的境界而不牵动经验**。用 `setCultivationExp`
 * 去"扮演高境界"等于把等级重新绑回经验上——等级一改，经验一变，
 * 下次 `getRank` 就从 exp 重新算，看着就像"掉级"。
 *
 * 谁在用：上帝模式的「修士境界」（验收美术/数值时要逐个改）。
 *
 * 血量：上限跟着等级重算（`totalHpBonusForRank`），并且**补满**——
 * 这是调试入口，不该留个残血让人误以为是等级没生效。
 */
export function setCultivationRank(u: Unit, s: GameState, rank: number): void {
  const r = Math.max(0, Math.min(MAX_RANK, Math.floor(rank)));
  // 先记旧等级：要在改 custom 之前读（下面直接覆盖了 rank）
  const old = getRank(u);
  u.custom = { ...(u.custom ?? {}) };
  // 等级显式写死（getRank 优先读它，addExp 也从它往上走）
  u.custom.rank = r;
  /*
   * 经验跟着给到"刚好这一级"的门槛：这样以后再加经验会自然往上走，
   * 而且面板上"到下一级还差多少"是对得上的。
   * r = 0 时给 0；r > 0 时给 expForRank(r-1)（判定是 >= 才升，所以正好停在 r）。
   */
  u.custom.exp = r === 0 ? 0 : expForRank(r - 1);
  // 上限和血量一起对齐
  u.maxHpBonus = totalHpBonusForRank(r);
  u.hp = getMaxHp(s, u);

  /*
   * ── 该发生的副作用，一件都不能少 ──────────────────────────────────
   *
   * 2026-12-12 用户报：「上帝模式直接设置等级后，那些因为升级而获得的技能
   * 不会加到单位上」——原因就是这里原来只写了数值，**没有派发突破事件**。
   *
   * 现在分两种情况：
   *   升（r > old）→ fireRankUp：通知所有监听器。
   *       自动领悟御空、发异象、写「突破至 X 期」的战报，全都会跟着发生。
   *       只派发**一次**（用最终等级），不逐级补——中间那些等级的战报
   *       没有意义，调试时看着还乱。
   *   降（r < old）→ cleanupAfterRankDrop：掉到门槛以下的能力要收回
   *       （目前是灵体道果：rank < 4 就没有了）。
   *
   * 换句话说：**这个函数不只是「改个数字」，它是另一个「产生突破」的入口**，
   * 和 addExp 同等待遇。以后升级时该发生什么，加在 fireRankUp 的监听器里，
   * 这里会自动跟上。
   */
  if (r > old) {
    fireRankUp(u, s, r, old);
  } else if (r < old) {
    cleanupAfterRankDrop(u, r);
  }
}

/** 导出给测试用 */
export function cultivationRank(u: Unit): number {
  return getRank(u);
}

// 自然经验增长（`def` = 兵种定义；2026-12-30 能力化后流派按能力判，需要 def）
export function getExpGrowth(u: Unit, def?: UnitTypeDef | null): number {
  // 剑修注重实战，打坐只能获得一半经验（向下取整，最少 1）
  if (isSwordCultivatorType(def)) {
    return Math.max(1, Math.floor((getRank(u) + EXP_GROWTH_FLAT) / 2));
  }
  // 魔修不靠打坐：固定 1 点，涨修为得去血祭（那条路绕过了击杀上限）
  if (isBloodCultivatorType(def)) return EXP_GROWTH_BLOOD;
  const rank = getRank(u);
  // 低境界加成只给 0~2 期，见 LOW_RANK_GROWTH 的说明
  return rank + EXP_GROWTH_FLAT + (LOW_RANK_GROWTH[rank] ?? 0);
}

/**
 * 增加经验并即时判断升级。
 *
 * **只升不降**：exp 减少时 `custom.rank` 不动。这是 2026-11-04 的语义变更——
 * 以前等级是 exp 的纯函数，"exp 掉一半"就等于"掉级"。现在两者解耦：
 *    · 「灵体重生」会**显式**写回降一级的 rank（见未来的 spirit-rebirth）；
 *    · 「燃烧修为」只减 exp，不动 rank。
 * `addExp` 本身只负责"加经验、判定升级"，不再承担"降级"职责——
 * 这件事由调用方按各自的语义处理，正是这次重构的核心目的。
 */
export function addExp(u: Unit, s: GameState, amount: number): void {
  u.custom ??= {};
  const oldRank = getRank(u);   // 触发反推（老存档）或读字段
  u.custom.exp = ((u.custom.exp as number) ?? 0) + amount;

  // 只升不降：从 oldRank 往上走
  let newRank = oldRank;
  while (newRank < MAX_RANK && (u.custom.exp as number) >= expForRank(newRank)) {
    newRank++;
  }

  if (newRank > oldRank) {
    // 跨级只回一次血，delta 用两端差（和旧版 addExp 完全一致）
    const deltaMaxHp = maxHpDeltaBetween(oldRank, newRank);
    // 升级瞬间按照比例回血
    const r = u.hp / getMaxHp(s, u);
    u.maxHpBonus = (u.maxHpBonus ?? 0) + deltaMaxHp;
    u.hp += Math.floor(deltaMaxHp * r);

    // 显式写回新等级：这一步取代了旧版 `const newRank = getRank(u)`
    // 的反推结果，也是"等级不再由 exp 自动推出"的落点
    u.custom.rank = newRank;

    // 寿元增量：只加"该加的那一段"，不重设整个值。
    //
    // 为什么不用 `u.custom.lifespan = baseLifespanOf(newRank)`：
    // 未来的「燃烧寿元」要让寿元**永久**减少（暗伤、透支）。若升级时重设，
    // 减掉的那几年会在下一次升级被洗掉，"永久损失"就只是"延迟损失"。
    // 用增量则与"燃烧"天然共存：升级加 base 增量，燃烧减 N，两者叠加。
    //
    // oldBase 必为有限值：addExp 只升不降，oldRank < newRank ≤ MAX_RANK，
    // 所以 oldRank < MAX_RANK，baseLifespanOf(oldRank) 有限。
    const oldBase = baseLifespanOf(oldRank);
    const newBase = baseLifespanOf(newRank);
    if (!Number.isFinite(newBase)) {
      // rank 9：Infinity 不落库，见 baseLifespanOf
      delete u.custom.lifespan;
    } else {
      const cached = u.custom.lifespan;
      if (typeof cached === 'number' && Number.isFinite(cached)) {
        // 已落库：只加增量，燃烧掉的不会回来
        u.custom.lifespan = cached + (newBase - oldBase);
      } else {
        // 老存档（没有 custom.lifespan）：等价于 base(oldRank)，升到 newRank 即 newBase
        u.custom.lifespan = newBase;
      }
    }

    /*
     * 突破战报默认只给自己看——"我升了一级"是对面没理由知道的事。
     *
     * 例外是「异象」：那个能力的效果就是把位置暴露给对面，所以带着它的修士
     * 突破时，这条战报必须公开——不然对面只看见地图上亮了一格，却不知道
     * 那是"有人突破了"，还是别的东西。
     *
     * 这里只问"身上有没有这个标记"，不知道异象是什么、怎么生效（那在
     * abilities/anomaly.ts）。用 id 字符串而不是 import 那个模块，是因为
     * progression 比 abilities 底层，反过来 import 会成环。
     *
     * 时序上有个细节：0→1 那次突破时，异象是刚在 rankUp 监听里发给它的，
     * 那一刻 extraAbilities 还没有它，所以战报不公开——和"异象从下一次
     * 突破才点亮"的口径一致（见 anomaly.ts 文件头）。
     */
    fireRankUp(u, s, newRank, oldRank);
  }
}

/**
 * 派发一次「突破」：写战报 + 通知所有监听器。
 *
 * 抽出来是因为**有两个入口会产生突破**：
 *   ① `addExp` —— 正常升级（打怪、打坐、吃丹）；
 *   ② `setCultivationRank` —— 上帝模式直接把等级设上去。
 *
 * 2026-12-12 用户报的「上帝模式直接设置等级后，那些因为升级而获得的技能
 * 不会加到单位上」就是 ② 没走这里：境界数字改了，但
 * `onRankUp` 的监听器（自动领悟御空、发异象）一个都没被通知。
 *
 * 所以凡是要产生突破的地方都必须经过这个函数——别再各自抄一遍。
 */
function fireRankUp(u: Unit, s: GameState, newRank: number, oldRank?: number): void {
  const hasAnomaly = (u.extraAbilities ?? []).some((id) => id === ANOMALY_ABILITY_ID || id === 'anomaly');
  s.log.push({
    turn: s.turn,
    player: u.owner,
    text: `${s.unitTypes[u.type]?.name ?? u.type} 突破至 ${REALMS[newRank]} 期！`,
    ...(hasAnomaly ? { open: true } : {}),
  });
  for (const fn of rankUpListeners) {
    fn(u, s, oldRank);
  }
}

/**
 * 降级后清理：删掉所有"需要更高境界才能维持"的能力和技能。
 *
 * 目前唯一的一条：掉到 rank < 4 后不再拥有「灵体道果」——再死就真死。
 * 未来若有其它 rank 门槛的能力/技能，在这里按同一条规则追加。
 */
/** 境界觉醒能力的门槛表（id → 最低境界）——由 unlocks.ts 在加载时注入（避免 progression → 能力 文件 的导入环）。 */
let abilityUnlockRanks: Record<string, number> = {};
/** 由 abilities/unlocks.ts 在加载时调一次（全仓只有这一处调用） */
export function setAbilityUnlockRanks(r: Record<string, number>): void {
  abilityUnlockRanks = r;
}

export function cleanupAfterRankDrop(u: Unit, newRank: number): void {
  if (newRank < SPIRIT_ASCENSION_RANK && u.extraAbilities?.includes('spirit-ascension')) {
    u.extraAbilities = u.extraAbilities.filter((id) => id !== 'spirit-ascension');
  }
  /* 2027-01-02：境界觉醒能力（无漏金身 3 / 周天流转 5 / 万邪不侵 7 / 天人感应 8 / 返璞归真 9）
   * 掉到门槛以下也要收回——和灵体道果同一条规矩。门槛从解锁表读（单一来源）。 */
  if (u.extraAbilities?.length) {
    const keep = u.extraAbilities.filter((id) => {
      const rank = abilityUnlockRanks[id];
      return rank === undefined || newRank >= rank;
    });
    if (keep.length !== u.extraAbilities.length) u.extraAbilities = keep;
  }
}

/**
 * 从 rank 推出的基础寿元。rank 9（渡劫）是 Infinity——渡劫成功后寿元不再
 * 约束你，这是既定的设计。
 *
 * Infinity **不能**写进 `custom.lifespan`：JSON 序列化会把它变成 null，
 * 存档读回来就成了"没有字段"，又要走 fallback，来回折腾只是噪音。
 * 所以 rank 9 一律走"没有 custom.lifespan → 按 rank 反推 Infinity"这条路，
 * 不落库。
 */
export function baseLifespanOf(rank: number): number {
  if (rank >= MAX_RANK) return Infinity;
  return LIFESPAN_BASE + rank * LIFESPAN_PER_RANK;
}

/**
 * 读寿元（纯查询，不写 state）。
 *
 * 优先级：`custom.lifespan`（显式落库值，降级时不随之回退）→ 按 rank 反推。
 *
 * 老存档没有 `custom.lifespan` 时按 rank 反推，读到的数和写回后一致，
 * 所以"看一眼面板"不会改变可观察的数值。
 */
export function getLifespan(u: Unit): number {
  const cached = u.custom?.lifespan;
  if (typeof cached === 'number' && Number.isFinite(cached)) return cached;
  return baseLifespanOf(getRank(u));
}

/**
 * 确保寿元已经落库，返回当前值。
 *
 * 和 `getLifespan` 的差别只在于**写回**：老存档第一次被回合开始触碰时，
 * 把反推值写进 `custom.lifespan`，之后降级就不会回退了。
 * UI 面板走 `getLifespan`，读到的数字和写回后完全一致——"看一眼面板"
 * 不改状态。
 *
 * rank 9 不落库（Infinity 无法 JSON 序列化），走 rank 反推兜底，
 * 行为与 getLifespan 在该分支下等价。
 *
 * 顺带：`getRank` 在这里被调用时，若 `custom.rank` 也是 undefined 会一并落库，
 * 所以老存档第一次回合开始会把 rank 和 lifespan 一起初始化。
 */
export function ensureLifespan(u: Unit): number {
  const cached = u.custom?.lifespan;
  if (typeof cached === 'number' && Number.isFinite(cached)) return cached;
  const rank = getRank(u);
  const value = baseLifespanOf(rank);
  if (Number.isFinite(value)) {
    u.custom = { ...(u.custom ?? {}), lifespan: value };
  }
  return value;
}

/**
 * 超出寿元多少岁。
 * 必须有 Math.max(0, ...)，否则负的"超龄"会变成攻击力加成，导致伤害爆炸。
 */
export function getAgingYears(u: Unit): number {
  return Math.max(0, (u.age ?? 0) - getLifespan(u));
}

/** 超出 AGING_DEATH_AGE 岁就坐化 */
export function isDoomed(u: Unit): boolean {
  /*
   * 寿元改成「天人五衰」倒计时状态，超龄惩罚/坐化倒计时那套旧机制删掉。
   * `isDoomed` 保留（死亡流程还走它），新口径 = 「天人五衰到 0 判过寿尽」标记
   * （`wasHeavenlyDecayDue`；标记在 `cultivation/abilities/defier.ts` 里写，
   * 这里只问字段、不 import 那个模块，避免成环）。
   */
  return (u.custom as Record<string, unknown> | undefined)?.['cultivation:heavenlyDoomed'] === true;
}