// 境界加成属性修正，返回的是增量

import type { GameState, Unit, UnitTypeDef } from '../types.ts';
import { getRank } from './progression.ts';
import { isSpirit, isSoulMasterSpirit, isSwordCultivatorType, isBodyCultivatorType, isBloodCultivatorType } from './identity.ts';

// ── 境界基础加成：公式的单一真相 ──────────────────────────
//
// 这一组回答的是"修到第 r 层，本身给了多少"，所以：
//   · **不乘**流派系数（灵体 ×0.1、剑修 ×0.8 是各自的设计，不是境界的功劳）；
//   · **不扣**衰老（超龄的惩罚在「油尽灯枯」里单独列，扣两遍玩家就对不上账）。
//
// 面板那句「境界加成」印的就是 `realm*Base`；战斗结算走下面那些 `*Modifier`，
// 它们在同一个 `*Raw` 上再乘系数、再扣衰老。改公式只改 `*Raw` 一处。

/** 攻击的原始值（未取整、未乘流派系数、未扣衰老） */
function atkRaw(rank: number): number {
  return (5 * rank + 2 ** (rank - 0.5)) / ((rank + 1) ** 0.2);
}
/** 护甲的原始值（未取整、未乘灵体倍率、未扣衰老） */
function armorRaw(rank: number): number {
  return -1 + rank * rank + 1.5 ** rank;
}
/** 射程的原始值（未取整、未乘灵体倍率） */
function rangeRaw(rank: number): number {
  return rank / 2;
}

/** 境界带来的攻击加成（面板用） */
export function realmAtkBase(rank: number): number {
  return Math.ceil(atkRaw(rank));
}
/** 境界带来的护甲加成（面板用） */
export function realmArmorBase(rank: number): number {
  return Math.ceil(armorRaw(rank));
}
/** 境界带来的射程加成（面板用） */
export function realmRangeBase(rank: number): number {
  return Math.floor(rangeRaw(rank));
}
/** 境界带来的神识加成（面板用）。一级一格，本来就是整数，不用取整 */
export function realmVisionBase(rank: number): number {
  return rank;
}

// 下面四个同理：规则书要按境界列表格，所以都提供"只吃境界"的版本，
// 单位版（带流派系数/衰老）只是它的薄包装。

/** 境界带来的真元（真实伤害） */
export function trueDamageForRank(rank: number): number {
  return Math.floor(rank * rank / 4 + rank * (1.2 ** rank));
}
/** 境界带来的额外攻击次数（总次数 = 1 + 它） */
export function extraAttacksForRank(rank: number): number {
  return Math.max(0, Math.floor((rank - 1) / 2));
}
/** 境界带来的溅射半径 */
export function splashForRank(rank: number): number {
  return Math.floor(rank / 4);
}
/** 境界带来的移动力 */
export function moveForRank(rank: number): number {
  return Math.floor(rank);
}

// ── 灵体系数 ──────────────────────────────────────────
// 和剑修那组倍率一样抽成常量：三条 *Modifier 共用一份，改倍率只改这里。
// 注意：灵体目前**不渲染**修士面板（getCultivationPanelLines 的闸门只放
// 修士 id），所以下面这些倍率暂时没有对应的文案行，别为它写死数字。
export const SPIRIT_ATK_MUL = 0.1;
export const SPIRIT_ARMOR_MUL = 10;
export const SPIRIT_RANGE_MUL = 0.5;
export const SPIRIT_MOVE_MUL = 1.2;

/** 灵体的境界射程加成（打对折后向上取整） */
export function spiritRangeForRank(rank: number): number {
  return Math.ceil((rank / 2) * SPIRIT_RANGE_MUL);
}

// ── 体修系数 ──────────────────────────────────────────
// 体修是"用拳头吃饭"的一支：境界加成偏攻击，其余几项折半。
// 抽成常量而不是散在 if 里，是因为面板（panel.ts）要按同一份数字写说明，
// 改倍率时不能只改一处。
//
// 为什么不动护甲和攻击次数：那两项是"能扛多久/能打几下"，体修的定位是
// 站得住的近战，砍了这两项就真成沙包了。
export const BODY_ATK_MUL = 1.1;
export const BODY_TRUE_DAMAGE_MUL = 0.5;
export const BODY_MOVE_MUL = 0.5;
export const BODY_RANGE_MUL = 0.5;

/** 体修的境界射程加成（境界射程折半，向下取整） */
export function bodyRangeForRank(rank: number): number {
  return Math.floor((rank / 2) * BODY_RANGE_MUL);
}

/** 要不要按"被削弱过的灵体"折算（未来的魂修不吃这一套） */
function isWeakenedSpirit(u: Unit): boolean {
  return isSpirit(u) && !isSoulMasterSpirit(u);
}

/** 攻击力修正：境界 */
export function atkModifier(u: Unit, def?: UnitTypeDef | null): number {
  return realmAtkFor(u, def);
}

/**
 * 面板用：这一境界按流派折算后，实际加多少攻击（**不扣衰老**）。
 *
 * 和 `realmAtkBase` 的区别是它认流派系数：剑修 ×0.8、体修 ×1.1。
 * 界面上那行「境界加成」印的是纯境界值（那是有意为之，见 panel.ts），
 * 所以体修要额外说明"折算后实际是多少"时用这个，别自己再乘一遍。
 */
export function realmAtkFor(u: Unit, def?: UnitTypeDef | null): number {
  const mul = isWeakenedSpirit(u)
    ? SPIRIT_ATK_MUL
    : isBodyCultivatorType(def)
      ? BODY_ATK_MUL
      : 1;
  return Math.ceil(atkRaw(getRank(u)) * mul);
}

/**
 * 真元：**只看境界与流派**的裸值。
 *
 * 这是"这个修士修炼到什么程度"，不含任何外面给的加成。
 * 要算"这一下实际打多少真元"，用 `effectiveTrueDamage(s, u)`。
 */
export function trueDamageOf(u: Unit, def?: UnitTypeDef | null): number {
  const base = trueDamageForRank(getRank(u));
  return isBodyCultivatorType(def)
    ? Math.floor(base * BODY_TRUE_DAMAGE_MUL)
    : base;
}

/**
 * 真元的**兵种基础值**：读 `traits['cultivation:trueDamage']`。
 *
 * ── 为什么要有这一层（2026-12-14）──────────────────────────────
 *
 * 真元本来是**属性**，只是当年没有扩展沙盒，才被迫做成一条能力
 * （用户 2026-12-14：「真元其实也是属性之一，只不过每个修士类这个属性的
 * 基础数值是 0，以前没有扩展沙盒所以做成了能力，现在有了，就要改回设计初衷」）。
 *
 * 属性都是「兵种基础值 + 境界修正」两段：
 *   攻击 = `atk`        + `atkModifier`
 *   护甲 = `armor`      + `armorModifier`
 *   真元 = **这里读的** + `trueDamageForRank`
 *
 * 修士兵种的 `traits` 里都写着 `'cultivation:trueDamage': 0`——
 * 写 0 而不是省略，是为了让它**看起来就是一项属性**（哪怕现在是 0）。
 * 非修士不写这个键（用户：「没有这个属性的单位就不要写」），缺省 0。
 *
 * ⚠️ 这个函数**只取数，不做判断**——和 `unit-stats.ts` 的老规矩一致。
 */
export function trueDamageBaseOf(s: GameState, u: Unit): number {
  const def = s.unitTypes[u.type];
  const raw = def?.traits?.['cultivation:trueDamage'];
  return typeof raw === 'number' && Number.isFinite(raw) ? raw : 0;
}

/**
 * 真元：**基础值 + 境界修正**，这是"这个兵的真元是多少"的完整答案。
 *
 * 和 `trueDamageOf` 的关系：那个是"境界给了多少"（面板要分开说），
 * 这个是"总共多少"。搬成属性之后，伤害结算要用的是这一个。
 */
export function trueDamageTotalOf(s: GameState, u: Unit): number {
  return trueDamageBaseOf(s, u) + trueDamageOf(u);
}

/**
 * 真元：把**裸值**和**外部加成**合成"这一下实际打多少"。
 *
 * 单独抽出来而不是改 `trueDamageOf` 的签名：后者是几十条测试和面板在用的
 * "境界给了我多少"，把它和"今天实际有多少"混成一件事之后，面板就没法
 * 分开说了。两件事，两个函数。
 *
 * `pct` 是"加成多少比例"（0.1 = +10%），由调用方去查——**这一层不能自己查**：
 * `stats.ts` 在初始化链的最上游（packs → units → stats），往这里 import
 * `auras.ts` 会把 ability-registry 提前拉起来，而它顶层要遍历 EXPANSIONS，
 * 当场炸 "Cannot access 'EXPANSIONS' before initialization"。
 *
 * 给 **+1 保底**：低境界修士真元只有 1~2 点，10% 取整是 0，
 * 不给保底这条光环在前期等于不存在。
 */
export function trueDamageWithMods(base: number, pct: number | null | undefined): number {
  if (base <= 0) return 0;
  if (!pct || pct <= 0) return base;
  return base + Math.max(1, Math.round(base * pct));
}

/** 攻击次数修正 */
// x=0~2 -> 1次，x=3~4 -> 2次，x=5~6 -> 3次，x=7~8 -> 4次，x=9 -> 5次。
export function attTimesModifier(u: Unit): number {
  return extraAttacksForRank(getRank(u));
}

/** 生命修正 */
export function HpModifier(u: Unit): number {
  const rank = getRank(u);
  const realmsModifier = (rank - 1) / 2;
  return Math.max(0, Math.floor(realmsModifier));
}

/** 护甲修正：境界 */
export function armorModifier(u: Unit): number {
  const rank = getRank(u);
  const scaled = armorRaw(rank) * (isWeakenedSpirit(u) ? SPIRIT_ARMOR_MUL : 1);
  return Math.ceil(scaled);
}

/** 移动修正 */
export function moveModifier(u: Unit, def?: UnitTypeDef | null): number {
  const base = moveForRank(getRank(u));
  if (isWeakenedSpirit(u)) return Math.ceil(base * SPIRIT_MOVE_MUL);
  // 体修境界带来的移动折半
  return isBodyCultivatorType(def) ? Math.floor(base * BODY_MOVE_MUL) : base;
}

/** 溅射范围修正 */
export function SplashModifier(u: Unit): number {
  return splashForRank(getRank(u));
}

/** 射程修正 */
export function RangeModifier(u: Unit, def?: UnitTypeDef | null): number {
  const rank = getRank(u);
  if (isWeakenedSpirit(u)) return spiritRangeForRank(rank);
  if (isBodyCultivatorType(def)) return bodyRangeForRank(rank);
  return realmRangeBase(rank);
}

/** 视野修正 */
export function VisionModifier(u: Unit): number {
  const rank = getRank(u);
  return Math.floor(rank);
}

// ── 剑修伤害倍率 ──────────────────────────────────
// 普攻 ×0.8，剑气纵横期间 ×1.2；非剑修 ×1.0。
// 抽在这里是为了让 hooks.ts（伤害/攻城/面板修正）和 panel.ts（文案）
// 共用同一份规则，改倍率只改这里。
export const SWORD_BASE_MUL = 0.8;
export const SWORD_SWEEP_MUL = 1.2;
export function swordMul(u: Unit, def?: UnitTypeDef | null): number {
  if (!isSwordCultivatorType(def)) return 1.0;
  return u.custom?.swordSweepActive === true ? SWORD_SWEEP_MUL : SWORD_BASE_MUL;
}

// ── 战斗历练（2026-12-14 全部重写）──────────────────────────────
//
// ── 旧版是什么，为什么扔掉 ──────────────────────────────────────
//
// 原来是三张手调表 + 一个取整公式：
//   · `KILL_EXP_RANK_FACTOR`  —— 各境界的收益系数（7 级起直接写 0）
//   · `KILL_EXP_MIN_ATK_BY_RANK` —— 各境界"值得一战"的攻击力门槛
//   · `KILL_EXP_CAP_BASE/PER_RANK` —— 每回合击杀经验封顶
// 三张表互相纠缠，效果是"6 级杀兵给 0、7 级之后完全不给"。
// 那不是设计，是三次补丁摞出来的结果，用户原话："舍弃以前那个丑陋的表格。"
//
// ── 现在是什么 ────────────────────────────────────────────────
//
//   ① 造成伤害  →  历练值（仓库，有总量上限）
//   ② 自己回合开始 →  消化：把仓库里的一部分转成修为经验
//      （仓库**满了**时这一回合的消化上限 ×3 —— `DRILL_FULL_DIGEST_MULT`，2027-01-01）
//
// **修为只从"消化"来。** 打得多不会直接升级，只是把仓库填满；
// 升级速度由"每回合能转多少"决定，不由"这一回合杀了多少"决定。
// 这才是"高阶修士清杂兵太快"的正解——上限不是惩罚，是**限速**。
//
// ── 为什么不需要那三张表了 ────────────────────────────────────
//
//   清杂兵不该有收益  → 杂兵血少 → 伤害低 → 历练少。**伤害天然是质量指标**
//   高境界人头不值钱  → 消化上限不随伤害涨，杀再多也只转那么多
//   防 AOE 一夜暴富   → 总量上限，多杀的直接溢出
//   7 级之后不许升    → 不需要了，消化上限自己把封顶卡住
//
// ── 实测（+4 灵田、杂兵血 30、一局 83.6 手、两人局）──────────────
//
//   每回合击杀   封顶   到 7 级   到 8 级
//        0        6 级     —         —      ← 纯挂机/躺平
//        1        7 级    60 手       —
//        3        7 级    42 手       —      ← "一定战斗"
//        6        8 级    30 手     74 手    ← "战斗足够"
//       24        8 级    30 手     66 手    ← 饱和（清杂兵不再更快）
//
// 完整推演见 `docs/PROPOSAL-CULTIVATION-DRILL-2026-12-14.md`。

/** 每点伤害换多少历练。0.1 = 打掉 10 点血换 1 点历练。 */
export const DRILL_PER_DAMAGE = 0.1;

/**
 * 每回合最多把多少历练转成修为（下标不是境界——这是随境界线性长的公式）。
 *
 * `4 + 3×境界`：0 级 4、3 级 13、6 级 22、9 级 31。
 *
 * **这个数是整套机制的瓶颈。** 实测：固定消化上限 1~5 → 封顶 6 级；
 * 6~20 → 7 级；30 → 8 级。所以调"能不能到 8 级"只动斜率 `3`，
 * 调"前期手感憋不憋屈"只动基础值 `4`。
 *
 * 用 `3`（不是 2）是为了让"战斗足够"能真的摸到 8 级：
 * 2 的斜率最高只到 7 级，玩家把地图清干净也上不去。
 */
export const DRILL_DIGEST_BASE = 4;
export const DRILL_DIGEST_PER_RANK = 3;

/**
 * 历练仓库最多囤多少。`25 + 20×境界`：0 级 25、6 级 145、9 级 205。
 *
 * **它做不了限速**（那是消化上限的事），它只决定"你能不能在开打之前先囤一波"。
 * 给得比"一回合消化量"大不少，是为了让玩家在一次大战之后**有好几回合的转化期**
 * ——面板上那个数字慢慢涨，比"打一场立刻结算完"更有修行感。
 */
export const DRILL_STOCK_BASE = 25;
export const DRILL_STOCK_PER_RANK = 20;

/** 该境界每回合能消化多少历练 */
export function drillDigestCap(rank: number): number {
  return DRILL_DIGEST_BASE + DRILL_DIGEST_PER_RANK * Math.max(0, rank);
}

/** 该境界的历练仓库上限 */
export function drillStockCap(rank: number): number {
  return DRILL_STOCK_BASE + DRILL_STOCK_PER_RANK * Math.max(0, rank);
}

/**
 * 转化效率：1 点历练能换多少修为经验。
 *
 * ── 流派差异就靠这一个数（2026-12-14 用户定）──────────────────
 *
 *   普通修士 ×1.0 —— 基准
 *   剑修     ×2.0 —— "以杀证道"：同样是攒原料，他消化得更透
 *   魔修     ×0.5 —— 他的路是血祭，历练只是副产物
 *
 * ── 为什么是"效率"而不是"收益" ────────────────────────────────
 *
 * 旧版剑修是"击杀经验 ×2"，那是一个**孤立的乘数**，和上限体系不咬合
 * （乘完之后还得再看封顶，两个数在打架）。
 * 现在乘在**转化**这一步：仓库、消化上限对所有人都一样，
 * 只有"从历练里榨出多少"不同。这样它天然和两条上限共存，不会互相抵消。
 *
 * 实测（每回合击杀 → 封顶等级）：
 *   普通：1 杀 7 级 / 6 杀 8 级
 *   剑修：1 杀 7 级 / 3 杀 8 级     ← 比普通快一倍
 *   魔修：1 杀 7 级 / 24 杀 7 级    ← 到不了 8 级，8 级得靠血祭
 */
export const DRILL_CONV_BASE = 1;
export const DRILL_CONV_SWORD = 2;
export const DRILL_CONV_BLOOD = 0.5;

/** 这一位修士的转化效率（1 历练 → 多少修为经验） */
export function drillConvOf(_unit: Unit, def?: UnitTypeDef | null): number {
  if (isSwordCultivatorType(def)) return DRILL_CONV_SWORD;
  if (isBloodCultivatorType(def)) return DRILL_CONV_BLOOD;
  return DRILL_CONV_BASE;
}

/** 读历练库存（老存档没有这个字段 → 0，天然兼容） */
export function getDrill(unit: Unit): number {
  return (unit.custom?.drillStock as number) ?? 0;
}

/**
 * 攒历练：写进仓库，按总量上限截断。
 *
 * 返回**实际入账**的数量——调用方需要它来判断"是不是溢出了"
 * （溢出要说一声，否则玩家杀了二十个发现没涨会以为是 bug）。
 */
export function addDrill(unit: Unit, damage: number): number {
  if (damage <= 0) return 0;
  const cap = drillStockCap(getRank(unit));
  const cur = getDrill(unit);
  const room = Math.max(0, cap - cur);
  if (room <= 0) return 0;
  const gain = Math.min(room, Math.floor(damage * DRILL_PER_DAMAGE));
  if (gain <= 0) return 0;
  unit.custom = { ...(unit.custom ?? {}), drillStock: cur + gain };
  return gain;
}

/**
 * 历练满了的奖励：本回合消化上限 ×3（2027-01-01 用户定）。
 *
 * 仓库上限是"限速器"——打再多也只消化那么多。但把仓库打到**满**本身是
 * 一件费劲的事（打满 = 这段时间一直在拼），这时给一份奖励：消化得更凶。
 * 只在"消化的时候仓库正好是满的"生效；消完就掉下来了，下一回合打不回去就没了。
 */
export const DRILL_FULL_DIGEST_MULT = 3;

/**
 * 消化：把仓库里的一部分转成修为经验，返回转化出的经验值。
 *
 * **不做 `addExp`**——那是调用方的事（`hooks.ts` 的回合开始）。
 * 这里只管"仓库里扣多少、换成多少"，保持纯数值、好测。
 *
 * 取整放在最后：`Math.floor(digest × conv)`。剑修 conv=2 时，
 * 消化 22 点就是 44 点经验——不会被中间取整吃掉。
 *
 * 仓库**满了**（`stock >= drillStockCap(境界)`）时，本回合上限 ×3
 * （`DRILL_FULL_DIGEST_MULT`）——这是"把历练打满"的奖励。
 */
export function digestDrill(
  unit: Unit,
  def?: UnitTypeDef | null,
): { digest: number; gain: number; full: boolean } {
  const stock = getDrill(unit);
  if (stock <= 0) return { digest: 0, gain: 0, full: false };
  const rank = getRank(unit);
  const full = stock >= drillStockCap(rank);
  const cap = drillDigestCap(rank) * (full ? DRILL_FULL_DIGEST_MULT : 1);
  const digest = Math.min(stock, cap);
  if (digest <= 0) return { digest: 0, gain: 0, full };
  unit.custom = { ...(unit.custom ?? {}), drillStock: stock - digest };
  return { digest, gain: Math.floor(digest * drillConvOf(unit, def)), full };
}
