/**
 * 法术专用的状态：目前只有「麻痹」。
 *
 * ── 为什么单开一个文件 ────────────────────────────────────────────
 *
 * 状态注册表已经下沉到 `src/core/statuses.ts`，扩展能自己注册了（2026-11-13），
 * 所以修真包的状态就该住在修真包里，而不是塞回核心的 `CORE_STATUS_DEFS`。
 * 核心那份只留 slow/chill/sunder/curse/curse-deep 这些**别的包也在用**的。
 *
 * ── 为什么是"麻痹"而不是"眩晕" ────────────────────────────────────
 *
 * 这个名字是给玩家看的：一门雷法打上去，屏幕上写"麻痹 1 回合"比"眩晕"
 * 更贴合修士的手感，而且它和兵种自带的「定身」在文案上不会混。
 *
 * ⚠️ 本文件只能 import `../statuses.ts` 和 `../types.ts`，
 * 不许 import rules（会把扩展→rules→扩展绕成运行时环）。
 */
import { registerStatus } from '../statuses.ts';
import type { Unit } from '../types.ts';

/** 状态键。带 `spell-` 前缀是为了不和兵种、别的扩展撞名 */
export const STUN_STATUS = 'spell-stun';

registerStatus({
  id: STUN_STATUS,
  name: '麻痹',
  summary: '无法行动',
  /*
   * **补了 `tier: 2`**（原来没填，导致"免疫一级负面"对这个一级效果无效的错觉）。
   * 麻痹整回合什么都不能做，比"减速一格"重得多，按二级算。
   */
  polarity: 'debuff',
  tier: 2,
  from: 'cultivation',
  /* 封印行动，排最前：别的状态算不算都无所谓，它整回合不动 */
  order: 50,
});

/**
 * 让一个单位麻痹 `turns` 个自己的回合。
 *
 * ── 为什么存的是 `turns + 1` ─────────────────────────────────────
 *
 * 状态是在**回合切换时**结算的：轮到谁，先 tick 一遍他的状态、把剩余回合
 * 减 1，然后才允许他行动（`rules.ts` 的 `tickStatuses(s, nextPlayer)`）。
 *
 * 所以"存 1"会在对方刚接手回合时就被减成 0，等于什么都没发生。
 * 想拦住对方**下一次**行动，必须存 2：接手时减成 1（还在），这一整回合都动不了；
 * 再下一回合才减到 0。
 *
 * 这个 +1 不是补丁，是「状态的剩余回合按谁的时间轴数」这件事的具体表现；
 * 中毒 3 回合会真的掉 3 次血，用的是同一套口径。
 *
 * 取 max 而不是覆盖：两发雷打在同一个单位上不该变成"麻痹 1 回合"
 * （那是"后一发把前一发顶掉了"），该按更长的那个算。
 */
export function stunFor(u: Unit, turns: number): void {
  if (turns <= 0) return;
  // 诸邪辟易：免疫减益期间，麻痹/定身/熔甲一律挂不上去
  if (ignoresDebuffOf(u)) return;
  u.status ??= {};
  u.status[STUN_STATUS] = Math.max(u.status[STUN_STATUS] ?? 0, turns + 1);
}

/** 这个单位现在是不是被麻痹着（`canCommand` 用它） */
export function isStunned(u: Unit): boolean {
  return (u.status?.[STUN_STATUS] ?? 0) > 0;
}

// ── 定身（无法移动）────────────────────────────────

/**
 * 状态键：**只禁移动，不禁攻击**。
 *
 * 和「麻痹」是两件事，别合并：
 *   · 麻痹 = 这一回合什么都不做（移动、攻击、施法全禁），走 `canCommand` 整条封死；
 *   · 定身 = 走不动，但站着还能打（厚土镇岳、垚压住的人）。
 *
 * 实现方式是把移动力改成 0。**不会误伤攻击**：封印判据（`sealedReasonOf`）
 * 只认封印阵，不按移动力判，所以 0 移不会让单位连攻击都被禁。
 */
export const ROOT_STATUS = 'spell-root';

registerStatus({
  id: ROOT_STATUS,
  name: '定身',
  summary: '无法移动',
  polarity: 'debuff',
  tier: 2,
  from: 'cultivation',
  /* 和减速（300）/迟缓（400）同一类，但它直接归零，排在它们更前 */
  order: 250,
  modifyMove: (_s, _u, val, move) => (val > 0 ? 0 : move),
});

/**
 * 定身 `turns` 个自己的回合。
 *
 * 和 `stunFor` 一样要 `+ 1`：状态在回合切换时先 tick 再减 1，
 * 存 1 会在对方接手回合的瞬间失效。理由见 `stunFor` 上面那段。
 */
export function rootFor(u: Unit, turns: number): void {
  if (turns <= 0) return;
  if (ignoresDebuffOf(u)) return;
  u.status ??= {};
  u.status[ROOT_STATUS] = Math.max(u.status[ROOT_STATUS] ?? 0, turns + 1);
}

/** 这个单位现在是不是被定身 */
export function isRooted(u: Unit): boolean {
  return (u.status?.[ROOT_STATUS] ?? 0) > 0;
}

// ── 术法加持（族 6 的临时属性）──────────────────────

/**
 * 状态键：一个**只用来数回合**的状态，本身不带任何效果。
 *
 * 为什么数值不写在 `StatusDef` 里：`StatusDef` 的 `modifyAtk` 引擎还没接上
 * （只有 `modifyMove/Armor/Vision` 会被调用），所以"攻击 ×3"没法从状态里生效。
 * 于是数值放进 `Unit.custom.spellBuff`，由 `hooks.ts` 的几个属性钩子去读；
 * 这个状态只负责"还剩几回合"，到期后钩子读不到它，加成就自动失效。
 *
 * 这也顺手解决了"多种加成一起来了怎么办"：一个单位同时只保留一份 buff 数值
 * （后放的覆盖前一份），但回合数取较长的那次。
 */
export const BUFF_STATUS = 'spell-buff';

registerStatus({
  id: BUFF_STATUS,
  name: '术法加持',
  summary: '身上挂着一门临时法术加成',
  /*
   * ── 2026-12-04 第 6 步：它不再是"空壳计时器" ─────────────────
   *
   * 以前它只负责数回合，数值放在 `Unit.custom.spellBuff`——那是
   * "用状态系统给别的系统做闹钟"，也是这次重构要取消的绕法。
   *
   * 现在数值放在 `Unit.statusData['spell-buff']`，**键就是这条状态的 id**，
   * 生命周期跟着状态走。逻辑上仍然是"状态带值"，只是值不在
   * `StatusDef` 这个**模板**上（模板是共享的），而在单位自己身上。
   *
   * 为什么值不能写进 `StatusDef`：六门法术的加成数值各不相同，
   * 而 `StatusDef` 是全局唯一的模板——写进去就成了"所有单位共享一份数值"。
   * 这也是为什么 `statusData` 必须存在：**模板描述规则，实例携带数据**。
   */
  polarity: 'buff',
  tier: 1,
  from: 'cultivation',
  order: 700,
});

/** 族 6 的加成数值。全是增量，除了 `atkMul` 是倍率 */
export interface SpellBuffs {
  /** 攻击伤害倍率（体术 ×3） */
  atkMul?: number;
  /** 移动力 +N */
  move?: number;
  /** 视野 +N */
  vision?: number;
  /** 射程 +N */
  range?: number;
  /** 攻击次数 +N */
  attacks?: number;
  /** 攻击次数 ×N（破碎虚空：一次当两次打） */
  attacksMul?: number;
  /** 万族之劫：攻击力再加上"麾下兵种种类数" */
  legion?: boolean;
  /** 诸邪辟易：一段时间内免疫减益状态 */
  ignoresDebuff?: boolean;
  /** 溅射半径 +N */
  splash?: number;
  /** 御风：攻击伤害再加上"本回合移动格数" */
  wind?: boolean;
}

/**
 * 此刻生效的加成。状态没挂上就一律当 0。
 *
 * ── 2026-12-04 状态并表 第 6 步：数据源从 `custom.spellBuff` 换成 `statusData`
 *
 * 搬家前后**这个函数的签名和返回值完全不变**，所以 10 个调用点
 * （hooks.ts 里的攻击/射程/视野/攻击次数/溅射/移动）一行都不用改。
 *
 * 为什么只换数据源：那些字段本质就是"这个状态改哪个属性多少"，
 * 而 `StatusDef` 现在有 `modifyAtk` / `modifyRange` / `modifyAttacks` /
 * `modifyVision` / `modifyMove` 了——**但**族 6 的加成有一半是
 * "倍率"（体术 ×3、破碎虚空 ×2），不是加减法，`modifyXxx` 表达不了。
 * 所以数值仍然放在 `statusData` 里，由包自己的钩子去读。见文件末尾说明。
 */
export function spellBuffsOf(u: Unit): SpellBuffs {
  if (((u.status?.[BUFF_STATUS] ?? 0) as number) <= 0) return {};
  return ((u.statusData?.[BUFF_STATUS] as SpellBuffs | undefined) ?? {});
}

/**
 * 挂上加成，持续 `turns` 个自己的回合。
 *
 * ── 为什么这里**不**像 `stunFor` 那样 `+1` ────────────────────────
 *
 * `stunFor` 的 +1 是为了让效果活过**对方**接手回合时的那次 tick——不 +1
 * 就等于什么都没发生。加持不一样：它是在**自己回合**挂上去的，当场就生效，
 * 不需要活过任何一次 tick 才算数。存 `turns` 的意思是"这一回合 + 之后
 * turns−1 个自己的回合"，正好等于玩家说的"持续 N 回合"。
 *
 * 这两条口径混用会差一整回合，而差的那回合玩家几乎看不出来（"我明明写着 2 回合"）。
 *
 * 后放的覆盖先放的：两个加成叠乘会让"体术 × 天魔解体"这种组合失控，
 * 而玩家看不出是哪一条导致的。回合数取较长的那个，免得短的那次把长的顶掉。
 */
export function applySpellBuffs(u: Unit, turns: number, buffs: SpellBuffs): void {
  u.status ??= {};
  u.status[BUFF_STATUS] = Math.max(u.status[BUFF_STATUS] ?? 0, turns);
  u.statusData = { ...(u.statusData ?? {}), [BUFF_STATUS]: buffs };
}

/**
 * 给单位挂一个"持续 `turns` 个自己的回合"的状态（核心已有的状态也用它，例如熔甲）。
 *
 * `+ 1` 只该写在这一处。把 `turns` 直接交给 `c.api.putStatus` 会少一回合——
 * 状态在回合切换时先 tick 再减 1，存 1 等于没有。这个坑踩过一次
 * （麻痹第一版就是这么写成 1 的），所以统一收进这个函数。
 */
export function timedStatusFor(
  put: (u: Unit, key: string, turns: number) => boolean,
  u: Unit,
  key: string,
  turns: number,
): void {
  if (turns <= 0) return;
  if (ignoresDebuffOf(u)) return;
  put(u, key, turns + 1);
}

// ── 从核心搬来的两条 ────────────────────────────────
//
// 2026-12-04 从 `rules.ts` 的 `CORE_STATUS_DEFS` 搬过来。搬的理由：
// **核心没有任何单位会施加它们**，实际上只有修真包的法宝在用。
// 留在核心里等于"关掉修真之后，这两条状态还挂在那儿却没人贴得上"。
//
// 唯一还在核心用的是 `slow`（8 代装甲的电磁脉冲炮/缓速弹），它留在核心。

/**
 * 迟缓：移动力**减半**，不是定身。
 *
 * 和 slow 并存：一个是"按比例砍"，一个是"减一格"。两个都挂上时先减 1
 * 再减半还是反过来，结果会差 1 点，所以顺序靠 `order` 钉死
 * （slow 300 → chill 400）。
 *
 * 保底 1 是设计意图：1 移的单位被减速后仍能走一格，不然它就变成
 * "站着不能动"，那和定身没区别，而这条 debuff 想表达的是"追不上"。
 */
registerStatus({
  id: 'chill',
  name: '迟缓',
  summary: '移动力减半（至少留 1 格）',
  polarity: 'debuff',
  tier: 2,
  from: 'cultivation',
  order: 400,
  modifyMove: (_s, _u, val, move) => (val > 0 ? Math.max(1, Math.floor(move * 0.5)) : move),
});

/**
 * 熔甲：护甲**减半**。
 *
 * 取的是"当前护甲"（含光环、地形、已有加成），不是兵种白值——
 * 玩家的直觉是"打上去甲少了一半"，而不是"基础甲少了一半"。
 * 和「诅咒」（固定 −2）不同，那个对高甲单位几乎无效。
 */
registerStatus({
  id: 'sunder',
  name: '熔甲',
  summary: '护甲减半',
  polarity: 'debuff',
  tier: 2,
  from: 'cultivation',
  order: 600,
  modifyArmor: (_s, _u, val, armor) => (val > 0 ? Math.floor(armor / 2) : armor),
});

/* ==========================================================================
 * 每条法术自己的状态（2026-12-04 状态并表 第 6 步后半）
 *
 * ── 为什么先前只有一条 `spell-buff` ──────────────────────────────
 *
 * 那时状态系统的 `modifyAtk` 引擎没接，法术加成只能全塞进 `custom.spellBuff`
 * 由修真包自己的钩子读。于是"是哪门法术"这个信息丢了——面板只能显示
 * 「术法加持 2 回合」，玩家不知道是体术还是灵目术。
 *
 * ── 现在的做法 ────────────────────────────────────────────────
 *
 * 每门法术一条状态，**加成用 `StatusDef` 的通用钩子直接表达**：
 *
 *   灵目术   → modifyVision + modifyRange
 *   天魔解体 → modifyMove + modifyAttacks + modifySplash
 *   天外飞仙 → modifyMove
 *   ...
 *
 * 表达不了的（倍率 ×3、依赖场况的加成）才退回 `statusData`，
 * 由修真包自己的 `CULTIVATION_HOOKS` 去读——**核心不知道这些词**。
 *
 * ⚠️ 红线：这里注册的状态全部是关键信息 `from: 'cultivation'`，
 *    核心只提供 `StatusDef` 的通用钩子，不认识任何一门法术。
 * ======================================================================== */

/** 每条法术状态的统计数据存在这里（键是法术状态 id） */
function spellStateData(u: Unit, id: string): Record<string, number> | undefined {
  return u.statusData?.[id] as Record<string, number> | undefined;
}

/** 给单位挂一条法术状态，顺便存统计数据 */
export function applySpellState(u: Unit, id: string, rounds: number, data?: Record<string, number>): void {
  if (rounds <= 0) return;
  u.status ??= {};
  u.status[id] = Math.max(u.status[id] ?? 0, rounds);
  if (data) u.statusData = { ...(u.statusData ?? {}), [id]: data };
}

/** 这个法术状态是不是还挂着（读附属数据前一律先问它） */
export function hasSpellState(u: Unit, id: string): boolean {
  return ((u.status?.[id] ?? 0) as number) > 0;
}

// ── 灵目术：视野 +2、射程 +1 ────────────────────────
export const LING_MU_STATUS = 'spell-ling-mu';

registerStatus({
  id: LING_MU_STATUS,
  name: '灵目术',
  summary: '视野与射程提高',
  polarity: 'buff',
  tier: 1,
  from: 'cultivation',
  order: 741,
  modifyVision: (_s, u, _v, vision) => vision + (spellStateData(u, LING_MU_STATUS)?.vision ?? 0),
  modifyRange: (_s, u, _v, range) => range + (spellStateData(u, LING_MU_STATUS)?.range ?? 0),
});

// ── 体术：攻击伤害 ×N ──────────────────────────────
export const TI_SHU_STATUS = 'spell-ti-shu';

registerStatus({
  id: TI_SHU_STATUS,
  name: '体术',
  summary: '攻击伤害成倍提高',
  polarity: 'buff',
  tier: 1,
  from: 'cultivation',
  order: 742,
  /*
   * 倍率**不走 `modifyAtk`**：那个是加减法（返回的是攻击力，不是伤害）。
   * 体术 ×3 说的是"打出来的伤害"，写进面板攻击力会让玩家按 ×3 去算
   * 攻城和反击，而那两条走的是别的钩子。
   * 所以这里不提供钩子，交给修真包的 `damage` 钩子读 `statusData`。
   */
});

// ── 天魔解体大法：移动 +2、攻击次数 +1、溅射 +1 ─────
export const TIAN_MO_STATUS = 'spell-tian-mo';

registerStatus({
  id: TIAN_MO_STATUS,
  name: '天魔解体大法',
  summary: '移动、攻击次数、溅射半径都提高（代价已付）',
  polarity: 'buff',
  tier: 2,
  from: 'cultivation',
  order: 743,
  modifyMove: (_s, u, _v, move) => move + (spellStateData(u, TIAN_MO_STATUS)?.move ?? 0),
  modifyAttacks: (_s, u, _v, attacks) => attacks + (spellStateData(u, TIAN_MO_STATUS)?.attacks ?? 0),
  modifySplash: (_s, u, _v, splash) => splash + (spellStateData(u, TIAN_MO_STATUS)?.splash ?? 0),
});

// ── 御风术：伤害额外加上本回合移动格数 ──────────────
export const YU_FENG_STATUS = 'spell-yu-feng';

registerStatus({
  id: YU_FENG_STATUS,
  name: '御风术',
  summary: '攻击伤害额外加上本回合移动的格数',
  polarity: 'buff',
  tier: 1,
  from: 'cultivation',
  order: 744,
  /* 依赖"本回合走了几格"，这只有伤害结算那一拍才知道，交给修真包的 damage 钩子 */
});

// ── 诸邪辟易：免疫减益 ─────────────────────────────
export const ZHU_XIE_STATUS = 'spell-zhu-xie';

registerStatus({
  id: ZHU_XIE_STATUS,
  name: '诸邪辟易',
  summary: '免疫减益状态',
  polarity: 'buff',
  tier: 2,
  from: 'cultivation',
  order: 745,
  /* 没有通用钩子能表达"免疫减益"，由修真包的 `ignoresDebuffOf()` 读状态判断 */
});

// ── 万族之劫：攻击力按麾下兵种种类数加成 ────────────
export const WAN_ZU_STATUS = 'spell-wan-zu';

registerStatus({
  id: WAN_ZU_STATUS,
  name: '万族之劫',
  summary: '攻击力随麾下兵种种类数提高',
  polarity: 'buff',
  tier: 2,
  from: 'cultivation',
  order: 746,
  /* 要扫全场，交给修真包的 damage 钩子 */
});

// ── 破碎虚空：射程拉满、攻击次数翻倍 ────────────────
export const PO_SUI_STATUS = 'spell-po-sui';

registerStatus({
  id: PO_SUI_STATUS,
  name: '破碎虚空',
  summary: '射程拉满，攻击次数翻倍',
  polarity: 'buff',
  tier: 3,
  from: 'cultivation',
  order: 747,
  modifyRange: (_s, u, _v, range) => Math.max(range, spellStateData(u, PO_SUI_STATUS)?.range ?? range),
  /**
   * 攻击次数这里是**乘法**，所以不能在 `modifyAttacks` 里做（那是加）。
   * 交给修真包的 `modifyAttacks` 扩展钩子——它在那里既能加也能乘，
   * 核心的 `StatusDef.modifyAttacks` 保持"只做加减"这一条简单约定。
   */
});

// ── 天外飞仙：这一回合可一步千里 ───────────────────
export const TIAN_WAI_STATUS = 'spell-tian-wai';

registerStatus({
  id: TIAN_WAI_STATUS,
  name: '天外飞仙',
  summary: '这一回合可以一步千里',
  polarity: 'buff',
  tier: 2,
  from: 'cultivation',
  order: 748,
  modifyMove: (_s, u, _v, move) => Math.max(move, spellStateData(u, TIAN_WAI_STATUS)?.move ?? move),
});

// ── 天下皆白：别人的伤害随回合数暴涨 ────────────────
/*
 * 不在这里注册：它的效果是"别人的伤害变高"，挂在**施法者身上**、
 * 但要影响的是全场判定，状态本身只当"术还在"的记号。
 * 现有实现（`WHITE_STATUS`）已经是独立状态，处理方式一致，无需再动。
 */

/**
 * 法术 id → 它那条状态的 id。
 *
 * 记在这里而不是让施放函数自己 if/else：加一门法术时只需要在这个表里
 * 加一行 + 在上面注册一条状态，施放入口一行都不用改。
 *
 * 表里没有的法术走老路（`spell-buff`），保证不会静默失效。
 */
export const SPELL_STATE_BY_SPELL: Record<string, string> = {
  'ling-mu-shu': LING_MU_STATUS,
  'ti-shu': TI_SHU_STATUS,
  'tian-mo-jie-ti': TIAN_MO_STATUS,
  'yu-feng-shu': YU_FENG_STATUS,
};

/**
 * 某一门法术状态挂在身上时，它的附属数值是什么。
 *
 * 修真包的钩子（攻击/伤害/攻击次数）统一用它取数，不再读
 * `spellBuffsOf()`——那个是老的单槽，只为兼容没登记的法术留着。
 */
export function spellStateOf(u: Unit, id: string): Record<string, number> | undefined {
  if (!hasSpellState(u, id)) return undefined;
  return spellStateData(u, id);
}

/**
 * 这个单位身上有没有任何一条**法术状态在免减益**（诸邪辟易）。
 *
 * 以前判断的是 `spellBuffsOf(u).ignoresDebuff`——那是"借一条状态装一个布尔值"。
 * 现在诸邪辟易是独立状态，直接看它在不在。
 */
export function ignoresDebuffOf(u: Unit): boolean {
  return hasSpellState(u, ZHU_XIE_STATUS) || spellBuffsOf(u).ignoresDebuff === true;
}
