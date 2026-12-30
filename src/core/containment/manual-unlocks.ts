/**
 * 「收容」扩展的规则书解锁表（2026-12-19，用户口述要求后落地）。
 *
 * ── 为什么在这里写 ────────────────────────────────────────────────
 *
 * 用户原话（2026-12-19）：
 *   「解锁条件我不知道写哪里好，但是尽量不要污染核心引擎，就是说核心引擎可以
 *     做一个"通过某一关之后规则书显示发生变化的功能"，但是不要做一个"通关收容物
 *     关卡之后涂黑的字符变成原来的字符"这种东西。」
 *
 * 所以核心只认识"条件不满足就把这块内容涂黑"（`src/core/manual-lock.ts`），
 * **哪只收容物的哪句话要哪一关才显示**全写在这一个文件里——删掉它，核心规则
 * 不受任何影响，收容册只是恢复全部可见。
 *
 * ── 用户定的口径 ──────────────────────────────────────
 *
 *   · 「按条目逐条解锁」：不是"通关某一关就把某只收容物整章放出来"。
 *   · 目前收容章节有 3 关（C-1「撤离」、C-2「蜡」、C-3「异次元入侵」），这张表
 *     只处理**雕像**和**增殖蜡像**；C-3 登场的甜味空气糖 / 万能药瓶的补充规则写在
 *     `index.ts` 的 `manualNotes` 里，标记是 `<!-- unlock: level:containment-03-aircandy -->`
 *     （通关 C-3 就整条放出来——用户 2026-12-30：「通关后就把糖和药瓶完全解锁」）。
 *     恐怖老人、不灭孽蜥那两节**全部涂黑**（空数组 `[]` = 永远锁着，等后面的关卡写好再填 id）。
 *   · 「通关收容物第一关只会把凝视能力词条解锁，其他的什么属性什么粉末雨还是黑的
 *     （因为第一关根本遇不上这些）」——第一关「撤离」里玩家只会遇到"被看着时
 *     雕像不动"（凝视）；它的攻/甲/血、粉末雨都没碰上。
 *   · 「增殖蜡像倒是可以就通关这一关就能解锁全部信息了」——第二关「蜡」整个
 *     就在考增殖蜡像，通关后就全给。
 *
 * ── 解锁条件写在哪（2026-12-19 二次改）────────────────────────────
 *
 * 补充规则（`manualNotes`）的锁 **不在这张表里**——直接写在 `index.ts` 那行
 * 文案末尾的 `<!-- unlock: 关卡id -->` 标记里（标记前面是给玩家看的文字，
 * 标记本身不进页面；没写标记 = 永远显示；`<!-- unlock: -->` = 永远锁着）。
 * 改文案只改 `manualNotes` 一处，不用再来这张表同步第二处。
 *
 * 这张表只剩两类不是"文案"的锁：
 *   · `units`：兵种表的列（按兵种 + 列标题，来自兵种数据）；
 *   · `terms`：机制词条（按词条键，词条正文在能力定义/通用词条里）。
 *
 * 涂黑是**逐字符**的：每个数字/文字一个黑格、标点保留（`build-manual.ts` 的
 * `maskText`），让读者看得出这一条有多少内容，但读不出是什么。
 */
import type { ManualGate, ManualUnlocks } from '../manual-lock.ts';
import { STATUE, STATUE_DUST_ABILITY, STATUE_GAZE, STATUE_STATUS_RESIST } from './statue/data.ts';
import { ELDER, ELDER_AURA, ELDER_DECAY, ELDER_HUNT, ELDER_PHASE, ELDER_RETURN, ELDER_REVIVE } from './elder/data.ts';
import { LIZARD, LIZARD_ADAPT } from './lizard/data.ts';
import { WAX, WAX_ASSIMILATE, WAX_MELT_ARMOR, WAX_PROLIFERATE, WAX_WARD } from './wax/data.ts';
import { BAGUETTE_ABILITY } from './baguette/data.ts';
import { SUPER_SENSE } from './common/abilities/super-sense.ts';

/* 收容关卡的**关卡 id**（关卡数据里的 id；不是路线图上的节点 id，两边由章节表换算）。 */
const LV1 = 'level:containment-01-evac';
const LV2 = 'level:containment-02-wax';

/** 第一关「撤离」通关后放出来的那部分：只有凝视 */
const GATE_LV1: ManualGate = [LV1];
/** 第二关「蜡」通关后放出来的那部分：增殖蜡像整章 */
const GATE_LV2: ManualGate = [LV2];
/** 空数组 = 永远锁着（恐怖老人 / 不灭孽蜥，关卡还没写） */
const GATE_NEVER: ManualGate = [];

/** 雕像的数值列：第一关遇到的只有"被看见就不能动"和"打不死"，属性、粉末雨都不给看 */
const STATUE_STATS: ManualGate = GATE_NEVER;

/**
 * 补充规则（`manualNotes`）的条目锁：**不在这里写**（2026-12-19 用户要求——
 * 「每次修改规则书文案就需要同时修改 2 个地方」）。
 *
 * 解锁条件直接写在 `manualNotes` 那一行的末尾：
 *   `**亡语**：雕像在被打碎时…… <!-- unlock: level:containment-02-wax -->`
 * 标记前面是给玩家看的文字，标记本身不进页面；没写标记 = 永远显示。
 * 以后加新规则只改 `manualNotes` 一处。
 */
/**
 * 兵种表的列锁：兵种 id → 列标题 → 条件。
 * 只列要锁的列；没列出的照常显示。
 */
export const CONTAINMENT_UNIT_GATES: Readonly<Record<string, Readonly<Record<string, ManualGate>>>> = {
  [STATUE]: {
    // 第一关遇不上雕像的数值（打不死、被看着不动）：攻击/护甲/血/移/射/视 全黑
    攻: STATUE_STATS,
    甲: STATUE_STATS,
    血: STATUE_STATS,
    移: STATUE_STATS,
    射: STATUE_STATS,
    视: STATUE_STATS,
    // 特性列的单项锁（凝视 → 第一关，其余 → 后面）在 `terms` 里管，这里不整列锁
  },
  // 增殖蜡像：第二关就考它，通关这一关之前名称/图标/数值都先黑
  [WAX]: {
    名称: GATE_LV2,
    图标: GATE_LV2,
    攻: GATE_LV2,
    甲: GATE_LV2,
    血: GATE_LV2,
    移: GATE_LV2,
    射: GATE_LV2,
    视: GATE_LV2,
  },
  // 恐怖老人 / 不灭孽蜥：整个兵种未知，名称/图标/数值/特性全黑（连"有这种收容物"都不提前说）
  [ELDER]: {
    名称: GATE_NEVER,
    图标: GATE_NEVER,
    攻: GATE_NEVER,
    甲: GATE_NEVER,
    血: GATE_NEVER,
    移: GATE_NEVER,
    射: GATE_NEVER,
    视: GATE_NEVER,
    特性: GATE_NEVER,
  },
  [LIZARD]: {
    名称: GATE_NEVER,
    图标: GATE_NEVER,
    攻: GATE_NEVER,
    甲: GATE_NEVER,
    血: GATE_NEVER,
    移: GATE_NEVER,
    射: GATE_NEVER,
    视: GATE_NEVER,
    特性: GATE_NEVER,
  },
};

/**
 * 机制词条的锁：词条键 → 条件。
 * 词的键是 `ref()` 用的那个：能力统一 `ab-<能力 id>`，通用词条就是小写英文键。
 */
export const CONTAINMENT_TERM_GATES: Readonly<Record<string, ManualGate>> = {
  // 第一关通关后：凝视（第一关的题）+ 状态抗性（2026-12-19 用户：第一关之后就揭示）
  [`ab-${STATUE_GAZE}`]: GATE_LV1,
  [`ab-${STATUE_STATUS_RESIST}`]: GATE_LV1,
  // 雕像其余能力：粉末雨、超感知 —— 第一关遇不上
  [`ab-${STATUE_DUST_ABILITY}`]: GATE_NEVER,
  [`ab-${SUPER_SENSE}`]: GATE_NEVER,
  // 增殖蜡像：通关第二关全放（含 补成正式能力的「锁血」）
  [`ab-${WAX_PROLIFERATE}`]: GATE_LV2,
  [`ab-${WAX_ASSIMILATE}`]: GATE_LV2,
  [`ab-${WAX_MELT_ARMOR}`]: GATE_LV2,
  [`ab-${WAX_WARD}`]: GATE_LV2,
  /* 2026-12-27：法棍在C-2 登场（破最后一只蜡像的锁血），通这关放出来 */
  [`ab-${BAGUETTE_ABILITY}`]: GATE_LV2,
  // 恐怖老人 / 不灭孽蜥：关卡还没写
  [`ab-${ELDER_PHASE}`]: GATE_NEVER,
  [`ab-${ELDER_DECAY}`]: GATE_NEVER,
  [`ab-${ELDER_HUNT}`]: GATE_NEVER,
  [`ab-${ELDER_REVIVE}`]: GATE_NEVER,
  [`ab-${ELDER_RETURN}`]: GATE_NEVER,
  [`ab-${ELDER_AURA}`]: GATE_NEVER,
  [`ab-${LIZARD_ADAPT}`]: GATE_NEVER,
};

/** 给 `Expansion.manualUnlocks` 用的整张表 */
export const CONTAINMENT_MANUAL_UNLOCKS: ManualUnlocks = {
  units: CONTAINMENT_UNIT_GATES,
  terms: CONTAINMENT_TERM_GATES,
};
