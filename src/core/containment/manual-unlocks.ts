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
import { CHICKEN, CHICKEN_EGG, CHICKEN_LAY, CHICKEN_HATCH, CHICKEN_LEAVE_EGG, CHICKEN_EGG_SHELL, CHICKEN_EGG_REGEN } from './chicken/data.ts';
import { WAX, WAX_ASSIMILATE, WAX_MELT_ARMOR, WAX_PROLIFERATE, WAX_WARD } from './wax/data.ts';
import { BAGUETTE_ABILITY } from './baguette/data.ts';
import { SUPER_SENSE } from './common/abilities/super-sense.ts';
import {
  REAPER_TRAIL_ABILITY,
  SACRIFICE_POOL_ABILITY,
  SACRIFICE_POOL_ANOMALY_FIELD,
} from './sacrifice-pool/data.ts';
import {
  SPIRAL_ROAD_ABILITY,
  SPIRAL_ROAD_ANOMALY_FIELD,
} from './spiral-road/data.ts';

/* 收容关卡的**关卡 id**（关卡数据里的 id；不是路线图上的节点 id，两边由章节表换算）。 */
const LV1 = 'level:containment-01-evac';
const LV2 = 'level:containment-02-wax';
const LV3 = 'level:containment-03-aircandy';
const LV4 = 'level:containment-04-pool';
/* 第五关岔路 a「半衰期」（C-5a）；岔路 b「破晓之时」（C-5b） */
const LV5A = 'level:containment-05a-halving';
const LV5B = 'level:containment-05b-dawntime';
/* 第六关「否决人类」（C-6） */
const LV6 = 'level:containment-06-chicken';

/** 第一关「撤离」通关后放出来的那部分：只有凝视 */
const GATE_LV1: ManualGate = [LV1];
/** 第二关「蜡」通关后放出来的那部分：增殖蜡像整章 */
const GATE_LV2: ManualGate = [LV2];
/** 第三关「异次元入侵」通关后放出来的那部分：甜味空气糖 / 万能药瓶 */
const GATE_LV3: ManualGate = [LV3];
/** 第四关「血池」通关后放出来的那部分：献祭池（献祭 / 扩散 / 收割者） */
const GATE_LV4: ManualGate = [LV4];
/** 第五关 a「半衰期」通关后放出来的那部分：半衰期（这条世界规则 + 它的能力「半衰期」） */
const GATE_LV5A: ManualGate = [LV5A];
/** 第五关 b「破晓之时」通关后放出来的那部分：破晓之时（这条世界规则 + 它的四条能力） */
const GATE_LV5B: ManualGate = [LV5B];
/** 第六关「否决人类」通关后放出来的那部分：否决人类（否决人类/卵五条能力） */
const GATE_LV6: ManualGate = [LV6];
/* 第七关「巨型海鳗」（C-7，现实稳定锚 vs 巨型海鳗） */
const LV7 = 'level:containment-07-eel';
/* 第八关「不灭孽蜥」（C-8，断头支线） */
const LV8 = 'level:containment-08-lizard';
/** 第七关「巨型海鳗」通关后放出来的那部分：现实稳定锚（建筑 / 可移动锚 / 单兵锚三条能力） */
const GATE_LV7: ManualGate = [LV7];
/** 第八关「不灭孽蜥」通关后放出来的那部分：不灭孽蜥（无限适应 + 四条对策） */
const GATE_LV8: ManualGate = [LV8];
/** 空数组 = 永远锁着（恐怖老人，关卡还没写） */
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
/** 整只未知的兵种（还没写对应关卡）：名称/图标/数值全黑——连"有这种收容物"都不提前说 */
const HIDDEN_UNIT_V6: Readonly<Record<string, ManualGate>> = {
  名称: GATE_LV6,
  图标: GATE_LV6,
  攻: GATE_LV6,
  甲: GATE_LV6,
  血: GATE_LV6,
  移: GATE_LV6,
  射: GATE_LV6,
  视: GATE_LV6,
};
const HIDDEN_UNIT_V7: Readonly<Record<string, ManualGate>> = {
  名称: GATE_LV7,
  图标: GATE_LV7,
  攻: GATE_LV7,
  甲: GATE_LV7,
  血: GATE_LV7,
  移: GATE_LV7,
  射: GATE_LV7,
  视: GATE_LV7,
};
const HIDDEN_UNIT_V8: Readonly<Record<string, ManualGate>> = {
  名称: GATE_LV8,
  图标: GATE_LV8,
  攻: GATE_LV8,
  甲: GATE_LV8,
  血: GATE_LV8,
  移: GATE_LV8,
  射: GATE_LV8,
  视: GATE_LV8,
};
const HIDDEN_UNIT: Readonly<Record<string, ManualGate>> = {
  名称: GATE_NEVER,
  图标: GATE_NEVER,
  攻: GATE_NEVER,
  甲: GATE_NEVER,
  血: GATE_NEVER,
  移: GATE_NEVER,
  射: GATE_NEVER,
  视: GATE_NEVER,
  特性: GATE_NEVER,
};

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
  // 恐怖老人：整个兵种未知，名称/图标/数值/特性全黑（连"有这种收容物"都不提前说）
  [ELDER]: HIDDEN_UNIT,
  // 2027-01-02：C-8「不灭孽蜥」登场，通 C-8 放出（不用 HIDDEN_UNIT 整表）
  [LIZARD]: HIDDEN_UNIT_V8,
  /* 2026-12-31 用户：「看到有别的未在关卡登场的收容物也被解锁出来了」——规则书兵种表/百科
   * 列表把没登场过的收容物兵种的名字和数值原样印出来（只有「特性」那一列按词条锁着）。
   * 还没写关卡的一律按「整个兵种未知」锁死（和恐怖老人 / 不灭孽蜥同一把尺子）；
   * 等对应关卡写好，再逐列改成 `[关卡id]`。 */
  /* 2027-01-02：C-6「否决人类」登场，通 C-6 才放出（不用 HIDDEN_UNIT 的整表：那样永远锁） */
  [CHICKEN]: HIDDEN_UNIT_V6,
  [CHICKEN_EGG]: HIDDEN_UNIT_V6,
  'slender-man': HIDDEN_UNIT,
  'giant-eel': HIDDEN_UNIT_V7,
  reaper: HIDDEN_UNIT,
  /* 2027-01-02：C-7「巨型海鳗」登场——现实稳定锚 / 可移动锚挂在通 C-7（不用 HIDDEN_UNIT 整表） */
  'reality-anchor': HIDDEN_UNIT_V7,
  'reality-anchor-cart': HIDDEN_UNIT_V7,
  'bouncy-ball': HIDDEN_UNIT,
  'death-gate-door': HIDDEN_UNIT,
  'death-gate-spawn': HIDDEN_UNIT,
  'black-figure': HIDDEN_UNIT,
  'gel-lump': HIDDEN_UNIT,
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
  // 恐怖老人：关卡还没写
  [`ab-${ELDER_PHASE}`]: GATE_NEVER,
  [`ab-${ELDER_DECAY}`]: GATE_NEVER,
  [`ab-${ELDER_HUNT}`]: GATE_NEVER,
  [`ab-${ELDER_REVIVE}`]: GATE_NEVER,
  [`ab-${ELDER_RETURN}`]: GATE_NEVER,
  [`ab-${ELDER_AURA}`]: GATE_NEVER,
  /* 2027-01-02：C-8「不灭孽蜥」登场，通 C-8 放出「无限适应」 */
  [`ab-${LIZARD_ADAPT}`]: GATE_LV8,
  /* 2026-12-30：螺旋路 / 献祭池（地形型收容物）以前**没进这张表**——规则书里它们的
   * 补充规则是锁着的（`manualNotes` 行尾 `<!-- unlock: -->`），但百科的词条页/地形卡
   * 能力芯片却把正文原样印出来了（用户 2026-12-30 报「游戏里能看到规则书还锁着的机制」）。
   * 按规则书同一把尺子：没通对应关卡前一律涂黑。
   *   · 螺旋路：关卡还没写，先 `GATE_NEVER`（等它那关写好再填）；
   *   · 献祭池：C-4 血池通关后放出来；
   *   · 异常场：**不是永远锁**，只是现在还没有关卡能解锁它（和恐怖老人 / 不灭孽蜥一样
   *     先 `GATE_NEVER`，等后面有教它的关卡再填）。C-4 本身不涉及异常场，所以 C-4 通了也不显示。 */
  [`ab-${SPIRAL_ROAD_ABILITY}`]: GATE_NEVER,
  [`ab-${SPIRAL_ROAD_ANOMALY_FIELD}`]: GATE_NEVER,
  [`ab-${SACRIFICE_POOL_ABILITY}`]: GATE_LV4,
  [`ab-${REAPER_TRAIL_ABILITY}`]: GATE_LV4,
  [`ab-${SACRIFICE_POOL_ANOMALY_FIELD}`]: GATE_NEVER,
  /* 2026-12-30 接着查（用户：「排查一下先前的收容物有没有类似的问题。统一做成规则书和
   * 游戏 UI 里面同时显示或者不显示」）：上面只补了地形型的两只，其余收容物的**能力词条**
   * 有 50 多条没进这张表——规则书的 `manualNotes` 锁着，百科词条页/单位卡却全露着。
   * 按规则书同一把尺子补齐：
   *   · C-3 登场的甜味空气糖 / 万能药瓶：通 C-3 放出来（和 manualNotes 的标记一致）；
   *   · 其余（鸡人 / 瘦长鬼影 / 巨型海鳗 / 占据面具 / 烤面包机 / 绝对排斥动力装甲 /
   *     现实稳定锚 / 弹力球 / 世界规则四只 / 幸运儿 / 勺子 / 渡劫者 / 异空间三只 /
   *     资料卷 / 掠过的雕像尾巴）：关卡还没写 / 规则书里锁着 → 先 `GATE_NEVER`，
   *     等对应关卡写好再改成 `[关卡id]`。 */
  // 甜味空气糖 / 万能药瓶（C-3 通关后解锁）
  [`ab-omnipotent-potion-cleanse`]: GATE_LV3,
  [`ab-air-candy-biofield`]: GATE_LV3,
  // 雕像「掠过」：规则书词条表里没锁（没进 manualNotes）——它是雕像自带、关卡里直接看得到，照旧显示
  // 鸡人（否决人类）：2027-01-02 C-6「否决人类」登场，通 C-6 放五条
  [`ab-${CHICKEN_LAY}`]: GATE_LV6,
  [`ab-${CHICKEN_HATCH}`]: GATE_LV6,
  [`ab-${CHICKEN_LEAVE_EGG}`]: GATE_LV6,
  [`ab-${CHICKEN_EGG_SHELL}`]: GATE_LV6,
  [`ab-${CHICKEN_EGG_REGEN}`]: GATE_LV6,
  // 瘦长鬼影
  [`ab-slender-gaze`]: GATE_NEVER,
  [`ab-slender-stride`]: GATE_NEVER,
  [`ab-slender-immortal`]: GATE_NEVER,
  [`ab-slender-escalate`]: GATE_NEVER,
  // 巨型海鳗
  [`ab-eel-amphibious`]: GATE_NEVER,
  [`ab-eel-memory-aura`]: GATE_NEVER,
  [`ab-eel-fear-aura`]: GATE_NEVER,
  [`ab-eel-regenerate`]: GATE_NEVER,
  // 占据面具
  [`ab-possession-mask-wearer`]: GATE_NEVER,
  [`ab-possession-mask-convert`]: GATE_NEVER,
  [`ab-possession-mask-pull`]: GATE_NEVER,
  // 烤面包机 / 绝对排斥动力装甲 / 现实稳定锚 / 弹力球 / 资料卷
  [`ab-toaster-aura`]: GATE_NEVER,
  [`ab-power-armor-repulse`]: GATE_NEVER,
  [`ab-reality-anchor-aura`]: GATE_LV7,
  [`ab-reality-anchor-cart-aura`]: GATE_LV7,
  [`ab-personal-reality-anchor-aura`]: GATE_LV7,
  [`ab-bouncy-ball-holder`]: GATE_NEVER,
  [`ab-bouncy-ball-indestructible`]: GATE_NEVER,
  [`ab-bouncy-ball-swift`]: GATE_NEVER,
  [`ab-bouncy-ball-elastic`]: GATE_NEVER,
  [`ab-bouncy-ball-pickable`]: GATE_NEVER,
  [`ab-bouncy-ball-impact`]: GATE_NEVER,
  [`ab-dossier-holder`]: GATE_NEVER,
  // 世界规则四只（半衰期 / 破晓之时 / 常态 / 死亡终结）+ 能力型三只 + 异空间三只
  [`ab-lucky`]: GATE_NEVER,
  [`ab-spoon`]: GATE_NEVER,
  [`ab-tribulation`]: GATE_NEVER,
  [`ab-warp-bubble`]: GATE_NEVER,
  [`ab-death-gate-door`]: GATE_NEVER,
  [`ab-death-gate-spawn`]: GATE_NEVER,
  [`ab-death-gate-take-heart`]: GATE_NEVER,
  [`ab-death-gate-heart-missing`]: GATE_NEVER,
  [`ab-death-gate-black-figure-hidden`]: GATE_NEVER,
  [`ab-death-gate-nest-settle`]: GATE_NEVER,
  [`ab-death-gate-heart-use`]: GATE_NEVER,
  [`ab-death-gate-make-door`]: GATE_NEVER,
  [`ab-death-gate-teleport`]: GATE_NEVER,
  [`ab-infinite-wrap`]: GATE_NEVER,
  [`ab-infinite-swallow`]: GATE_NEVER,
  [`ab-infinite-refresh`]: GATE_NEVER,
  [`ab-infinite-exit-portal`]: GATE_NEVER,
  // 不灭孽蜥的四条抗性（规则书里没单独印、但孽蜥整只锁着 → 跟着锁）；C-8 通关后放出
  [`ab-lizard-counter-debuff`]: GATE_LV8,
  [`ab-lizard-counter-displace`]: GATE_LV8,
  [`ab-lizard-resist`]: GATE_LV8,
  [`ab-lizard-counter-mind`]: GATE_LV8,
  // 世界规则四只（子条目里的能力）：已经有关卡的按关卡解锁，没写的先锁着
  [`ab-halving-decay`]: GATE_LV5A, // 通 C-5a「半衰期」放出
  // 破晓之时：通 C-5b 放四条词条（2026-12-31 定稿）
  [`ab-dawn-time-strike`]: GATE_LV5B,
  [`ab-dawn-born`]: GATE_LV5B,
  [`ab-dawn-assimilate`]: GATE_LV5B,
  [`ab-dawn-call`]: GATE_LV5B,
  [`ab-normal`]: GATE_NEVER,
  [`ab-death-end`]: GATE_NEVER,
};

/** 给 `Expansion.manualUnlocks` 用的整张表 */
export const CONTAINMENT_MANUAL_UNLOCKS: ManualUnlocks = {
  units: CONTAINMENT_UNIT_GATES,
  terms: CONTAINMENT_TERM_GATES,
};
