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
 * ── 用户 2026-12-19 定的口径 ──────────────────────────────────────
 *
 *   · 「按条目逐条解锁」：不是"通关某一关就把某只收容物整章放出来"。
 *   · 目前只有两关，所以只处理**雕像**和**增殖蜡像**；恐怖老人、不灭孽蜥
 *     那两节**全部涂黑**（空数组 `[]` = 永远锁着，等后面的关卡写好再填 id）。
 *   · 「通关收容物第一关只会把凝视能力词条解锁，其他的什么属性什么粉末雨还是黑的
 *     （因为第一关根本遇不上这些）」——第一关「撤离」里玩家只会遇到"被看着时
 *     雕像不动"（凝视）；它的攻/甲/血、粉末雨都没碰上。
 *   · 「增殖蜡像倒是可以就通关这一关就能解锁全部信息了」——第二关「蜡」整个
 *     就在考增殖蜡像，通关后就全给。
 *
 * ── 条目锁的键 ────────────────────────────────────────────────────
 *
 * 用**原文**当键（`manualNotes` 里那一行字符串原样）：写规则的人不用另外给
 * 规则起 id，条件就贴在规则旁边。改一个字就要连着改这里的键——`npm run manual`
 * 有自检（解锁表里写了条件却对不上任何一条规则 = 报错）。
 */
import type { ManualGate, ManualUnlocks } from '../manual-lock.ts';
import { STATUE, STATUE_DUST_ABILITY, STATUE_GAZE } from './statue/data.ts';
import { STATUE_DUST_RADIUS, STATUE_DUST_DAMAGE, STATUE_DUST_TURNS } from './statue/dust.ts';
import { WAX_PROLIFERATE_TURNS } from './wax/proliferate.ts';
import { ELDER, ELDER_AURA, ELDER_DECAY, ELDER_HUNT, ELDER_PHASE, ELDER_RETURN, ELDER_REVIVE } from './elder/data.ts';
import { LIZARD, LIZARD_ADAPT } from './lizard/data.ts';
import { WAX, WAX_ASSIMILATE, WAX_MELT_ARMOR, WAX_PROLIFERATE } from './wax/data.ts';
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
 * 补充规则（`manualNotes`）的逐条锁。键 = `manualNotes` 里那一行原文。
 * 每条规则旁边写它的条件：`key: gate`。
 */
export const CONTAINMENT_NOTE_GATES: Readonly<Record<string, ManualGate>> = {
  /* ── 粉末雨（雕像）：第一关遇不上，全黑 ── */
  '## 粉末雨（雕像）': GATE_NEVER,
  [`雕像被打碎时，会在它倒下的那一格周围 ${STATUE_DUST_RADIUS} 格（曼哈顿距离，菱形）撒下粉末——粉末是**可见**的，双方都看得见。`]: GATE_NEVER,
  [`**站在**粉末格上的单位（不分敌我，只看它自己所在的那一格）在每个自己方回合开始时受 ${STATUE_DUST_DAMAGE} 点伤害（走护甲）——**雕像不受粉末伤害**。`]: GATE_NEVER,
  [`粉末留下 ${STATUE_DUST_TURNS} 个粉末主人自己的回合：到期时粉末重新聚合，在**雕像死亡的那一格**（被占则最近的空格）复活一只满血雕像。`]: GATE_NEVER,
  '被粉末打死的**普通兵**（非雕像）会原地化作一只雕像（它加入 `@statue` 席、只听自己的单兵 AI，与别的席位互为敌人）；被粉末打碎的雕像则不会变出新雕像。': GATE_NEVER,
  '粉末雨只在**粉末主人的回合开始**计时（别的方回合不推进、不复活）。': GATE_NEVER,
  '**粉末不叠加**：后被打碎的雕像产生的粉末会**覆盖**同一格上之前的粉末；被覆盖的前一只雕像的复活流程照常走完。': GATE_NEVER,

  /* ── 增殖蜡像：第二关就考它，通关这一关全部放出 ── */
  '## 增殖蜡像': GATE_LV2,
  [`**增殖**：每只蜡像每 ${WAX_PROLIFERATE_TURNS} 个自己方回合，在相邻的空格里复制一只满血的自己（各自的计数，新蜡像从 0 开始计，没有复制上限）。`]: GATE_LV2,
  '**同化**：被蜡像打出实际伤害（破防）的非建筑单位，会立刻原地变成一只新的增殖蜡像。': GATE_LV2,
  '**熔甲**：被蜡像攻击到的单位（不论是否破防）获得 1 层「蜡化」——护甲减半，持续 3 回合；再次命中叠层并重置时长（n 层护甲 × 0.5^n）。': GATE_LV2,
  '**锁血**：全场同类蜡像只剩 1 只时，它挨打**血量不变**（不是锁在 1）；出现第 2 只就恢复正常掉血，再回到 1 只又锁上。': GATE_LV2,
  '增殖蜡像自己有独立席位（**按自己的单兵 AI 行动**，与别的席位互为敌人）：朝视野内最近的非蜡像单位移动并攻击；视野里没有单位时攻击城市，并和同类散开。': GATE_LV2,

  /* ── 恐怖老人 / 不灭孽蜥：关卡还没写，全部涂黑 ── */
  '## 恐怖老人': GATE_NEVER,
  '「**穿墙**」：可以穿过敌军，也能通过所有陆地地形（山、河照走，移动消耗都是 1）。': GATE_NEVER,
  '「**衰朽**」：被恐怖老人攻击到的目标获得「衰朽」——持续 10 回合，每回合受到等于最大生命 10% 的物理伤害（走护甲，向上取整）；被命中再加 10 回合。': GATE_NEVER,
  '「**捕猎**」（主动技能）：半径 2、残血阈值 50%（当前血量 / 最大血量 < 50%）、不分敌我、冷却 3 回合——把附近达标的单位拖进口袋次元。AI 在冷却完毕且半径内有达标猎物时释放。': GATE_NEVER,
  '「**口袋次元**」：一张新棋盘（懒创建），边长 = 地球边长的一半（下限 4），用平原 / 丘陵 / 高原组成随机迷宫；里面的所有单位每回合 +2 层衰朽（层数=回合数）；**恐怖老人在里面时、该玩家能看见口袋次元的每一个格子**。': GATE_NEVER,
  '「**复苏**」：被杀死时在口袋次元里满血复活。': GATE_NEVER,
  '「**回归**」：在口袋次元里没有敌人的时候，回归地球任意一个陆地格子。': GATE_NEVER,
  '恐怖老人自己有独立席位（**按自己的单兵 AI 行动**，与别的席位互为敌人）：向视野内最残（现有血量 / 满血血量 最小）的单位移动和攻击；拥有「超感知」。': GATE_NEVER,
  '## 不灭孽蜥': GATE_NEVER,
  '「**无限适应**」：死亡后**血量翻倍**原地复活（无限次、成长保留）——九条成长**永久且无上限**：': GATE_NEVER,
  '1）单次受伤损失血量 > 自己当前护甲 → 护甲翻倍；2）自己单次攻击不造成伤害 → 攻击翻倍；3）被移动力 ≥ 自己的单位攻击 → 移动力 +1；4）被射程 ≥ 自己的单位攻击 → 射程 +1；5）受到视野外的攻击 → 视野 +1；6）单次攻击没杀死单位 → 下回合攻击次数 +1；7）射程内可攻击单位数 ≥ 射程面积（射程覆盖的格子数）的四分之一（向上取整）→ 溅射半径 +1；8）每次被攻击导致掉血 → 对该来源兵种的伤害抗性 +25%，4 次后完全免疫。': GATE_NEVER,
  '此外，**每回合开始时若射程大于视野，视野会提升到比射程大 1**（只涨不降）；不灭孽蜥把别的席位都当敌人，**谁的城都砸**。': GATE_NEVER,
  '不灭孽蜥自己有独立席位（**按自己的单兵 AI 行动**，与别的席位互为敌人）：单兵 AI 攻击视野内**对自己累计伤害最多**的单位，没有就攻击最近的。': GATE_NEVER,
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
  // 增殖蜡像：第二关就考它，通关这一关之前数值/特性也先黑
  [WAX]: {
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
  // 第一关通关后：凝视（第一关的题）
  [`ab-${STATUE_GAZE}`]: GATE_LV1,
  // 雕像其余能力：粉末雨、超感知 —— 第一关遇不上
  [`ab-${STATUE_DUST_ABILITY}`]: GATE_NEVER,
  [`ab-${SUPER_SENSE}`]: GATE_NEVER,
  // 增殖蜡像三件套：通关第二关全放
  [`ab-${WAX_PROLIFERATE}`]: GATE_LV2,
  [`ab-${WAX_ASSIMILATE}`]: GATE_LV2,
  [`ab-${WAX_MELT_ARMOR}`]: GATE_LV2,
  // 恐怖老人 / 不灭孽蜥：关卡还没写
  [`ab-${ELDER_PHASE}`]: GATE_NEVER,
  [`ab-${ELDER_DECAY}`]: GATE_NEVER,
  [`ab-${ELDER_HUNT}`]: GATE_NEVER,
  [`ab-${ELDER_REVIVE}`]: GATE_NEVER,
  [`ab-${ELDER_RETURN}`]: GATE_NEVER,
  [`ab-${ELDER_AURA}`]: GATE_NEVER,
  [`ab-${LIZARD_ADAPT}`]: GATE_NEVER,
  // 恐怖老人特性里还挂了一条通用「溅射」：它跟着恐怖老人一起未知
  splash: GATE_NEVER,
};

/** 给 `Expansion.manualUnlocks` 用的整张表 */
export const CONTAINMENT_MANUAL_UNLOCKS: ManualUnlocks = {
  notes: CONTAINMENT_NOTE_GATES,
  units: CONTAINMENT_UNIT_GATES,
  terms: CONTAINMENT_TERM_GATES,
};
