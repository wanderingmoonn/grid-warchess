/**
 * 规则书生成器。
 *
 * 手写规则书最大的问题是会和代码脱节：改了数值忘了改文档，
 * 一两个月后你自己都不知道哪份是对的。
 *
 * 所以这里只手写"规则怎么运作"的说明文字，所有数值和表格全部从
 * config.ts / abilities.ts / expansions.ts 读出来。改完数值重跑一次即可：
 *
 *   npm run manual
 */

import { mkdirSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { numUnitStat, rawUnitStat } from '../src/core/unit-stats.ts';
import { terrainNameOf } from '../src/core/terrain-defs.ts';
import { TERRAIN_INFO } from '../src/core/info.ts';
import { join } from 'node:path';

import { ABILITY_GROUP_NAME } from '../src/core/abilities.ts';
import { MODULES, moduleSpecText } from '../src/core/armor.ts';
import { allItemDefs } from '../src/core/items.ts';
import type { ItemDef } from '../src/core/types.ts';
import '../src/core/roguelike/items.ts';
import { ITEMS } from '../src/core/roguelike/items.ts';
// 能力表是"核心 + 各扩展贡献"合并出来的：规则书要印全，不能只印本体的那几条。
import { abilityById, allAbilities, ammoOf, hasFlag } from '../src/core/ability-registry.ts';
import { buildListOf } from '../src/core/build-list.ts';
import { deckCarryOf, holdOf } from '../src/core/carry.ts';
import { produceEveryTurns, produceOf } from '../src/core/produce.ts';
import { CAMPAIGN_ECONOMY_PERCENT } from '../src/core/campaign-economy.ts';
import { BASE_MAX_ERA, CATEGORY_NAME, CITY, CONFIG, ERAS, UNIT_TYPES } from '../src/core/config.ts';
import { BLOOD_TURN, EXPANSIONS, availableExpansions, conflictIdsOf, ruleOnIds } from '../src/core/expansions.ts';
import { type ManualGate, type ManualUnlocks, takeUnlockMark, itemManualGate } from '../src/core/manual-lock.ts';
import { nodeOfLevel } from '../src/core/chapter.ts';
import { CHAPTERS } from '../src/levels/chapters.ts';
import { cycleOfDef, elementOfDef, magicAtkOfDef, magicResOfDef, resistOfDef, weakOfDef } from '../src/core/magic-fields.ts';
// 修真那一册的正文要从这些地方取数字，一个都不许在文案里手打。
import {
  EXP_GROWTH_FLAT,
  LOW_RANK_GROWTH,
  LIFESPAN_PER_RANK,
  MAX_RANK,
  REALMS,
  expForRank,
  totalHpBonusForRank,
} from '../src/core/cultivation/progression.ts';
import {
  BODY_ATK_MUL,
  BODY_MOVE_MUL,
  BODY_RANGE_MUL,
  BODY_TRUE_DAMAGE_MUL,
  DRILL_PER_DAMAGE,
  DRILL_DIGEST_BASE,
  DRILL_DIGEST_PER_RANK,
  DRILL_STOCK_BASE,
  DRILL_STOCK_PER_RANK,
  DRILL_CONV_SWORD,
  DRILL_CONV_BLOOD,
  SPIRIT_ARMOR_MUL,
  SPIRIT_ATK_MUL,
  SPIRIT_MOVE_MUL,
  SPIRIT_RANGE_MUL,
  SWORD_BASE_MUL,
  SWORD_SWEEP_MUL,
  extraAttacksForRank,
  moveForRank,
  realmArmorBase,
  realmAtkBase,
  realmRangeBase,
  realmVisionBase,
  splashForRank,
  trueDamageForRank,
} from '../src/core/cultivation/stats.ts';
import { SPIRIT_ASCENSION_RANK } from '../src/core/cultivation/identity.ts';
import {
  BLOOD_RITE_RADIUS_BASE,
  BLOOD_RITE_RADIUS_STEP,
  BLOOD_RITE_EXP_PER_DAMAGE,
  BLOOD_RITE_EXP_DECAY,
  BLOOD_RITE_ALLY_EXP_MUL,
  BLOOD_RITE_LIFESPAN_COST,
  bloodRiteRadiusForRank,
  bloodRiteExpMul,
} from '../src/core/cultivation/skills/blood-rite.ts';
import { EXP_GROWTH_BLOOD } from '../src/core/cultivation/progression.ts';
import {
  SKY_STEP_RANK,
  SWEEP_BASE_REACH,
  SWEEP_EXP_CAST,
  SWEEP_EXP_PER_HIT,
  SWEEP_REACH_STEP,
  SPIRIT_REBIRTH_EXP_DIV,
  SPIRIT_REBIRTH_HP_RATIO,
  SPIRIT_REBIRTH_RANK_DROP,
  sweepReachForRank,
} from '../src/core/cultivation/skills/index.ts';
import { SPELLS, researchCostOf } from '../src/core/cultivation/spells.ts';
import { SPIRIT_HP_BONUS_KEEP } from '../src/core/cultivation/abilities/spirit-ascension.ts';
import {
  KILL_AURA_BASE_PCT,
  KILL_AURA_RADIUS,
  KILL_AURA_RADIUS_EMPOWERED,
  killAuraBonusOf,
} from '../src/core/cultivation/abilities/formation-kill.ts';
import { SEAL_AURA_RADIUS, SEAL_MOVE_PCT } from '../src/core/cultivation/abilities/formation-seal.ts';
import {
  GUARDIAN_RADIUS,
  GUARDIAN_HEAL_PER_HP,
  GUARDIAN_DRAIN_CAP_PER_RANK,
} from '../src/core/cultivation/abilities/formation-guardian.ts';
import { GUARD_FORMATION } from '../src/core/cultivation/units.ts';
import { TELEPORT_COST, TELEPORT_RADIUS, TELEPORT_RIFT_LOG } from '../src/core/cultivation/skills/teleport-swap.ts';
import {
  FORGE_1,
  FORGE_2,
  FORGE_3,
  SECT,
  SCRIPTURE_PAVILION,
  SILENT_PAVILION,
  ALCHEMY_FURNACE,
  SPIRIT_SPRING,
  SPIRIT_FIELD,
  SPIRIT_MINE,
  CULTIVATOR,
  SWORD_CULTIVATOR,
  BODY_CULTIVATOR,
  BLOOD_CULTIVATOR,
  SOUL_CULTIVATOR,
  ARTIFACT_WOOD,
  ARTIFACT_STONE,
  ARTIFACT_WATER,
  ARTIFACT_FIRE,
} from '../src/core/cultivation/units.ts';
import { SECT_MASTER_MIN_RANK, sectRecruitStone } from '../src/core/cultivation/sect.ts';
import { LIBRARY_SPELL_SLOTS, RESEARCH_BASE_SLOTS, RESEARCH_STONE_COST } from '../src/core/cultivation/spells.ts';
import {
  QI_ABSORB,
  QI_BUILDING_SOURCE,
  QI_DECAY,
  QI_LEAK_MAX,
  QI_LEAK_THRESHOLD,
  QI_MAX,
  QI_TERRAIN_SOURCE,
} from '../src/core/cultivation/qi-field.ts';
import {
  HEAL_PILL,
  HEAL_PILL_FLOOR,
  HEAL_PILL_RATIO,
  PILL_CARRY_BASE,
  SPIRIT_PILL,
  SPIRIT_PILL_MANA,
  WARD_PILL,
  WARD_PILL_ARMOR_PCT,
  WARD_PILL_TURNS,
} from '../src/core/cultivation/pills.ts';
import { MANA_REGEN, manaLimitForRank } from '../src/core/cultivation/mana.ts';
import {
  SPRING_FLOOR_HEAL,
  SPRING_HEAL_RATIO,
  SPRING_HP_PER_STONE,
  SPRING_MIN_COST,
  SPRING_RADIUS,
  springHealAmount,
} from '../src/core/cultivation/skills/spirit-spring.ts';
import {
  ARTIFACT_SPIRIT_ID,
  ARTIFACT_SPIRIT_LABEL,
  WARM_NOURISH_BASE,
  WARM_NOURISH_ID,
  WARM_NOURISH_LABEL,
  WARM_NOURISH_RADIUS,
} from '../src/core/cultivation/artifacts.ts';
import {
  FIRE_QI_RADIUS,
  FIRE_QI_TRUE_PCT,
  STONE_WARD_ARMOR_PCT,
  STONE_WARD_RADIUS,
  SWORD_QI_ATK_PCT,
  SWORD_QI_RADIUS,
} from '../src/core/cultivation/abilities/artifact-auras.ts';
import { ARTIFACT_DEBUFF_TURNS } from '../src/core/cultivation/abilities/artifact-effects.ts';
import { CULTIVATOR_ABILITY_UNLOCKS } from '../src/core/cultivation/abilities/unlocks.ts';
import { CULTIVATOR_SKILL_UNLOCKS } from '../src/core/cultivation/skills/unlocks.ts';
import { AP_BY_TIER, AP_COST } from '../src/core/action-points.ts';
import { FANTASY } from '../src/core/fantasy/packs.ts';
import { DEFAULT_CONFIG } from '../src/core/setup.ts';
import { ELEMENT_NAME } from '../src/core/types.ts';
import { resourceShort } from '../src/core/resources.ts';
import type { Element, Terrain, UnitCategory, UnitTypeDef } from '../src/core/types.ts';

const ERA1_HP = ERAS[0]?.cityMaxHp ?? 30;

/*
 * 规则书地形表（2026-12-20 R1 / D 步）：以前是这里手写的一份，和 `terrain-defs.ts` /
 * `info.ts` 不同源（改定义不会跟着变）。现在**从 `TERRAIN_INFO` 派生**——名字/消耗/防御/
 * 说明都取自地形定义；那张表里的经济收益备注已经搬进各地形的 `info.note`。
 * 范围仍是核心 7 种（`TERRAIN_TABLE_IDS`）——扩展地形在各自的包册里讲。
 */
const TERRAIN_TABLE_IDS = ['plain', 'forest', 'hill', 'water', 'mountain', 'bridge', 'city'] as const;
const TERRAIN_TABLE: Array<{ id: string; name: string; cost: string; def: string; note: string }> =
  TERRAIN_TABLE_IDS.map((id) => {
    const info = TERRAIN_INFO[id];
    return { id, name: info.name, cost: info.cost, def: info.defense, note: info.note };
  });

/** 槽位中文名（规则书物品表用；和面板 `slotNameOf` 同口径，这里不 import UI 侧） */
const MANUAL_SLOT_NAMES: Record<string, string> = {
  gear: '装备', pill: '丹药', sea: '识海', book: '藏书', anomaly: '收容物',
  main: '主武器', sub: '副武器', plate: '装甲板', system: '系统', device: '设备',
};

function esc(t: string): string {
  return t
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * 富文本：先转义，再把**白名单里的标签**和 `**加粗**` 放回去。
 *
 * 扩展的 `summary` 是手写的，两种写法都出现过：`**加粗**` 和直接写 `<b>`。
 * 早先这里只有 `esc()`，于是册子里原样印出 `&lt;b&gt;`——玩家看到的是
 * 一堆 HTML 符号。现在统一走这个函数：标签先被转义，再按白名单还原，
 * 所以 `<script>` 这类东西仍然只会显示成文本。
 */
function rich(t: string): string {
  return esc(t)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/&lt;(\/?)(b|strong|i|em|code|br)\s*\/?&gt;/g, '<$1$2>');
}

/* ---------------------------------------------------------------------------
 * 机制词条。
 *
 * 拆册之后最刺眼的问题不是册数，是**同一句话印了很多遍**：
 * 「魔法攻击不吃护甲」在五个奇想分册的兵种表里各出现十几次，
 * 「溅射 30%」在每一支带溅射的兵后面都跟着一段括号。读者要在几十行表格里
 * 反复读同一句解释，真正需要对比的数值反而被挤到视线之外。
 *
 * 所以表格里只留"能扫的东西"（名字、数值），解释统一收进词条：
 * 鼠标停在上面出浮层，点一下跳到本册末尾的词条表。正文提到机制时也走同一条路。
 *
 * 两条硬约束：
 *   · 词条表只收**本册兵种真的用到**的那几条。全量词条表会变成第二本规则书，
 *     和"减少冗长"正好相反；核心册是例外——它那 51 条能力就是全量索引。
 *   · 锚点必须在本册内可解析。跨册锚点在打印版和单册分发时会断，
 *     所以每册带自己的词条表，宁可多印几行也不留死链。
 * ------------------------------------------------------------------------- */

interface Term {
  /** 锚点后缀，也是 ref() 的键。能力统一用 `ab-<abilityId>` */
  key: string;
  name: string;
  /** 一句话——悬停浮层显示的就是它，所以不能有换行、不能超过一屏宽 */
  brief: string;
  /** 可选：词条表里追加的一行，比 brief 更细，但不必出现在浮层里 */
  more?: string;
}

/** 通用机制的词条。能力和地形各有自己的来源，不重复写在这里 */
const GENERIC_TERMS: Term[] = [
  {
    key: 'income',
    name: '产出',
    brief: '回合结束时结算金币；写「地形+数」的，站对地形拿全额，站错只拿保底。',
    more: '地形不对不是"打零折"，是拿该兵种的保底收入——所以经济单位也值得带出门。',
  },
  {
    key: 'builds',
    name: '建造',
    brief: '能盖哪几类建筑；建造会占掉这个单位整个回合。',
    more: `建造距离 ${CONFIG.buildRange} 格；沿已铺好的桥面可以再往外递两节。`,
  },
  {
    key: 'auto',
    name: '反应射击',
    brief: '在敌人进入射程时立刻攻击，和手动攻击共用当轮攻击次数。',
    more: `地面建筑对空多算 1 格距离，正上方按 1 格算。地形高差、目标占地和视野也和手动攻击相同。
      优先打刚进入射程的敌人，它倒下后有余弹就转向最近的可攻击目标，同距离优先打血少的。
      对方站在射程里不动时（比如贴上来的兵原地砍塔），你的回合开始会补一轮，那一轮也算在这份次数里。`,
  },
  {
    key: 'building',
    name: '建筑',
    brief: '移动力 0。',
  },
  {
    key: 'carry',
    name: '装载',
    brief: '能把贴身的单位装进货舱。',
    more: '装卸各花掉一次行动，所以每回合只能装卸一次；装完仍然可以开走。正常情况下下船的单位当回合不能再动、不能再打；但「加强渡船」放开了一条：下船那一刻还没行动过的兵，可以照常行动一次（同一个兵一回合只免一次）。',
  },
  {
    key: 'produce',
    name: '产兵',
    brief: '这是一座产兵点：兵从营门四邻的空地出来，按它自己的档位决定能造哪些。',
    more: '括号里是这座营和"默认产能"不一样的地方：几回合一批（默认当回合成型）、造价打几折（默认原价）、自己占几格编制（默认不占）。这三条都写在兵种数据的 `produce` 上，所以两座营可以完全不同——比如前进基地在它这儿产兵便宜一成。它不靠后方城市供货：城全丢了也照样出兵，但档位也不会跟着城市涨。',
  },
  {
    key: 'underwater',
    name: '水下层',
    brief: '潜艇与水面舰船、空中单位各占一层，可以同格停留或穿行。',
    more: '敌舰同格能发现潜艇。潜艇主动攻击不受反击，出手后现形。潜艇的“对地”武器不能攻击或反击空中目标，同格也不例外。扫雷舰和轻巡洋舰能在 2 格内探潜，攻击潜航单位时火力翻倍。',
  },
  {
    key: 'air',
    name: '空中层',
    brief: '与地面互不占格；地面单位打它时距离 +1，地形一概不挡——水面、深水、高山都能停。',
    more: '空中、水面或地面、水下各占一层。连点同格可依次查看单位和建筑。格内有多个可攻击目标时，选择要攻击的单位。需要穿行或同格停留时可用强制移动。',
  },
  {
    key: 'overhead',
    name: '地面打空中',
    brief: '射程 1 的近战能打正上方的敌人。敌人飞到相邻格，就需要至少 2 格射程。',
    more: '地面和水面单位主动对空时，平面距离加 1，同格算 1，邻格算 2。反击也按还手方的距离算。飞行单位打地面照常算。潜艇的“对地”武器不能打空中目标。隐身战斗机主动攻击时不会受到反击。',
  },
  {
    key: 'magic',
    name: '魔法攻击',
    brief: '独立结算的第二段伤害：不吃护甲、地形和破甲，只被魔抗平减。',
    more: '和普通攻击同时结算，所以法师打重甲划算、打在魔抗单位身上像挠痒。数值都压在 20 以内——它是"另一条路"，不是"更大的数字"。',
  },
  {
    key: 'mres',
    name: '魔法抗性',
    brief: '从魔法伤害里直接扣掉的固定值，对普通攻击无效。',
  },
  {
    key: 'elem',
    name: '属性',
    brief: '这段攻击带什么属性，决定目标怕不怕、抗不抗。',
    more: '火 / 水 / 土 / 风 / 光 / 暗 / 自然 / 奥术。属性本身不加伤害，只用来查怕与抗。',
  },
  {
    key: 'weak',
    name: '怕',
    brief: '受到该属性伤害时倍乘。作用在整段伤害上，不限于魔法段。',
    more: '「怕火×2」被火把砸一下也疼——那一下的普通伤害同样翻倍。',
  },
  {
    key: 'resist',
    name: '抗',
    brief: '从该属性伤害里平减固定值。',
  },
  {
    key: 'cycle',
    name: '轮换属性',
    brief: '每回合自动换一种属性，按括号里的顺序循环。',
  },
  {
    key: 'summon',
    name: '召唤',
    brief: '每隔 N 回合在自己身边生成一个召唤物，同源同时最多若干个。',
    more: '召唤师被杀，已经召出来的还留在场上。',
  },
  {
    key: 'ammo',
    name: '弹药',
    brief: '远程攻击有次数上限，打光之后只能贴身肉搏。',
  },
  {
    key: 'hero',
    name: '英雄',
    brief: '全场同名只能有一个；首次招募要在造价之外另付一笔解锁费。',
    more: '付过一次之后这一局里随便造。英雄倒下不返还解锁费。',
  },
  {
    key: 'skill',
    name: '技能',
    // 这条原来叫「英雄技能」，只描述奇想那套"不占行动"的主动技。
    // 现在修士的御空（耗 1 移动力）、剑气纵横（出手即定身）、
    // 散灵台的释放灵气（耗灵石）都走同一套 UI，一句话概括不了，
    // 所以只说"代价各不相同，看面板"。
    brief: '兵种自带的主动技。代价各不相同（有的占移动、有的耗资源、有的能连发），'
      + '能不能用、为什么不能用，见面板上那颗按钮。',
  },
  {
    key: 'summoned-only',
    name: '只能被召唤',
    brief: '不进生产面板，也不占编制上限。',
  },
  {
    key: 'decay',
    name: '自损',
    brief: '每回合开始时自己掉血，掉到 0 就消失。',
    more: '和中毒一样按上限血计算，所以体型大的单位不会"更耐腐蚀"。',
  },
  {
    key: 'split',
    name: '分裂',
    brief: '死亡时在原地生成一个更小的同类。',
  },
  {
    key: 'status',
    name: '状态',
    brief: '中毒 / 点燃 / 减速 / 诅咒，都按兵种血量百分比结算。',
    more:
      '中毒每回合 6% 上限血、点燃 8%（怕火的翻倍）、减速移动 −1（最低 1）、诅咒护甲 −2（最多两层）。按百分比算，是为了让巨魔中同样的毒掉的血和它的体型相称。'
      + '<br><br><b>状态分三类</b>：负面（中毒、灼烧这类要清掉的）、增益（术法加持、护体丹这类自己想要的）、'
      + '中立（既不算负面也不算增益，比如仙帝凝视、张冠李戴——它们改变规则，但谈不上"好"或"坏"）。'
      + '<br><br><b>「免疫负面」只挡负面那一类。</b>增益和中立状态挡不住，也不该挡——'
      + '把增益也挡掉的免疫会让「圣洁免疫」单位连自己的治疗丹都吃不上。'
      + '免疫按等级算：免疫一级挡不住二级。中立状态没有等级，所以任何"免疫负面"都挡不住它。',
  },
  {
    key: 'mastery',
    name: '属性精研',
    brief: '至尊法师的四种形态：火再叠一层、水挂霜缚、自然攻击时回血、暗把魔法段 ×1.5。',
    more: '所以「转属性」是在"控场"和"爆发"之间选，而不是在四种颜色里挑好看的那个。',
  },
  {
    key: 'slots',
    name: '插槽',
    brief: '装甲素体身上能装模块的位置，按类型分别计数：主 / 副 / 甲 / 统 / 设。',
    more: `每一类各数各的：主槽只吃主武器，装甲板只能进甲槽，装满了这一类就再塞不进去。
      素体的攻/血/甲是**空壳**的底子，真正打仗的数字全看装了什么——所以看一台装甲先看插槽，再看其它列。
      想装满一台要先盖装配坞（贴身穿好才能装配），每装一件这台当回合就不能再动了。`,
  },
  {
    key: 'power',
    name: '供电',
    brief: '电站给己方装甲提供的电能额度；每台素体和每件模块都在吃它。',
    more: `电不存库存，"产能 − 需求"每回合现算；需求超过产能时，从**最后装上去的那件**开始断电，
      被断的那件当场失效（面板上标"断电"）。所以别在过载边缘追求"再多装一件"——
      侧栏顶部的电力条会先变红，它只在你有电站时才出现。`,
  },
];

const TERM_BY_KEY = new Map<string, Term>(GENERIC_TERMS.map((t) => [t.key, t]));

/**
 * 当前这一册"用到了哪些词条"。
 *
 * 用累加器而不是让每个表格函数返回 `{ html, keys }`：表格函数是层层嵌套的
 * （eraSection → unitTable → traitsOf），一路回传键数组要把三层的签名全改一遍，
 * 而且调用点每加一处就得记得接上一次。渲染时顺手记一笔最省事，
 * 代价是"必须先渲染表格、再渲染词条表"这个顺序——两处都写在同一个函数里，跑不了。
 */
let termSink: string[] = [];

function noteTerm(key: string): string {
  termSink.push(key);
  return key;
}

/** 取走并清空累加器。每册开头调一次，免得上一册的词条串到下一册 */
function takeTerms(): string[] {
  const out = termSink;
  termSink = [];
  return out;
}

/** 开新一册：把上一册残留的键丢掉（正常流程里 takeTerms 已经清过了，这里是兜底） */
function resetTerms(): void {
  termSink = [];
}

/** 运行时才知道的词条（技能这类：每条都是兵种自己带的，没有全局表） */
function dynamicTerm(key: string, name: string, brief: string, more?: string): string {
  if (!TERM_BY_KEY.has(key)) TERM_BY_KEY.set(key, { key, name, brief, more });
  return noteTerm(key);
}

/**
 * 技能（`SkillDef`）的词条键：**按技能 id**（`sk-<id>`），不再带兵种名。
 *
 * 以前键是 `sk-<兵种 id>-<技能名>`——同一个技能（「暗影跳跃」有 12 个兵、还有「御空」…）
 * 在每个兵下面各登记一条，机制词条表里就出现十几条一模一样的「暗影跳跃」。
 * 「相同词条要去重」。同名同 id 的技能只登记一条。
 *
 * 冷却缺省（`undefined`）的（如「吞噬」）不再印 `冷却 undefined 回合`——没写冷却就是没有冷却。
 */
function skillTermKey(skill: { id: string }): string {
  return `sk-${slug(skill.id)}`;
}

function skillTerm(skill: { id: string; name: string; summary: string; cooldown?: number; multiCast?: boolean }): string {
  const cd = typeof skill.cooldown === 'number' ? skill.cooldown : 0;
  const more = `冷却 ${cd} 回合；不占移动与攻击。`;
  return dynamicTerm(skillTermKey(skill), skill.name, skill.summary, more);
}

/**
 * 把任意文字压成锚点能用的形状。
 *
 * 技能名里出现空格或引号时，`href="#t-..."` 会被浏览器编码成 %20 之类，
 * 而 `id` 不会——两边从此对不上，表现为"点了没反应、悬停也不弹"。
 * 现在技能名都是纯中文，但下一个人加的那个未必。
 */
function slug(s: string): string {
  return s.replace(/[^\p{L}\p{N}-]+/gu, '-').replace(/^-+|-+$/g, '');
}

/** 能力也进词条库：键是 `ab-<id>`，文字直接取能力定义里那句 summary */
function abilityTerm(id: string): Term | undefined {
  const a = abilityById(id);
  if (!a) return undefined;
  return { key: `ab-${id}`, name: a.name, brief: a.summary };
}

function termOf(key: string): Term | undefined {
  return key.startsWith('ab-') ? abilityTerm(key.slice(3)) : TERM_BY_KEY.get(key);
}

/**
 * 正文或表格里提到一个机制时用这个。
 *
 * 输出的是一颗链接：浮层由 page() 里那段脚本驱动，脚本没跑（禁用 JS、打印、
 * 另存为纯 HTML）时它退化成普通锚点，点一下照样能跳到词条表——
 * 两种情形都不会丢信息。
 *
 * **说明文字不写进这里**。早先的写法是给每颗链接带一份 `data-tip="整句说明"`，
 * 结果"盾墙"在三十个兵后面各存了一份同样的句子——正文看着是短了，
 * 文件里的重复反而更多了。现在浮层按 href 去词条表取，事实只有一份。
 */
function ref(key: string, label?: string): string {
  const t = termOf(key);
  if (!t) throw new Error(`规则书引用了不存在的词条：${key}`);
  noteTerm(key);
  /*
   * 「衰败 n」类能力词条合并到「衰败」：正文里的链接直接改指到合并后的那条
   * （词条表里只印一条，见 termTable）。这里在调用 ref 时就决定，因为正文表格
   * 先于词条表渲染——等 termTable 登记就晚了。
   */
  let target = idRedirect.get(key) ?? key;
  if (key.startsWith('ab-') && !idRedirect.has(key)) {
    const merged = t.name.replace(/\s+\d+$/, '');
    if (merged !== t.name) {
      // 没有叫「衰败」的基础能力（只有 decay-3/4/5）→ 取同基名的那批里**第一个**（id 序）
      const same = allAbilities()
        .filter((a) => a.name.replace(/\s+\d+$/, '') === merged)
        .sort((a, b) => a.id.localeCompare(b.id));
      if (same.length > 0) target = `ab-${same[0].id}`;
    }
  }
  return `<a class="ref" href="#t-${esc(target)}">${esc(label ?? t.name)}</a>`;
}

/* ---------------------------------------------------------------------------
 * 规则书「涂黑」（2026-12-19）。
 *
 * 通用机制：每条内容可以挂一个解锁条件（要通关哪几张关卡）；没满足就换成
 * 黑块。**哪些内容要哪一关**写在扩展的 `manualUnlocks` 里，核心只认
 * "条件不满足就不显示内容"（见 src/core/manual-lock.ts 文件头）。
 *
 * 生成时按**空进度**（什么都没通关）出：锁着的内容外面只有黑块，原文塞在
 * `<template>` 里；页面脚本按浏览器里的通关记录把黑块换成原文。
 * 外层 `<span data-gate="关卡|关卡">` 留着，解锁后给词条表/浮层认出它已经开了。
 *
 * 三个变体按粒度不同：
 *   lockedCell   —— 表格里的一格（可能是空格的 `<td>` 或只有占位符的文本）
 *   lockedTerm   —— 词条表里的一条 `<dt>/<dd>`（黑块占满整行）
 *   lockedInText —— 正文一行里的某个片段，用 `<span>` 包着
 * ------------------------------------------------------------------------- */

interface ManualLockState {
  /** 当前这一册（或这一块表格）的解锁表 */
  unlocks: ManualUnlocks | undefined;
  /**
   * 本册已经锁住的词条键 → 条件。
   * 词条表在兵种表之后生成，到时按这个把锁住的词条也锁上——哪怕这词条从没被
   * 别的兵种提过（比如某只收容物只解锁了「凝视」，它的「粉末雨」也要占一行）。
   */
  lockedTermGates: Map<string, ManualGate>;
  /** 正在渲染的兵种 id（给 traitsOf 里的 `锁('特性', …)` 认） */
  currentUnit: string | null;
  /**
   * 开发版（不涂黑）开关。为真时任何地方都不许把 `unlocks` 改回有值——
   * 兵种表按包循环时每次都会重设 `unlocks`，不挡住它开发版就白做了。
   */
  forceOpen: boolean;
}

const lockState: ManualLockState = {
  unlocks: undefined,
  lockedTermGates: new Map(),
  currentUnit: null,
  forceOpen: false,
};

/**
 * 从一段文案里取出 `<!-- unlock: 关卡|关卡 -->` 标记（2026-12-19 用户要求：
 * 解锁条件不要和文案分家写两处）。
 *
 * 标记前面的字是给玩家看的文案；标记本身不进页面。返回 `{ text, gate }`：
 *   · 没写标记 → `gate = undefined`（永远显示）
 *   · `<!-- unlock: -->`（冒号后为空）→ `gate = []`（永远锁着，等后面的关卡写好再填）
 *   · `<!-- unlock: a|b -->` → 通关 a 和 b 才显示
 * 文案里的关卡 id 写关卡 id（`level:containment-01-evac`）；出页面时由
 * `gateAttr()` 换成节点 id。
 */
function takeMark(src: string): { text: string; gate: ManualGate | undefined } {
  /* 解析本身在 `manual-lock.ts`（`takeUnlockMark`）——开局面板锁子条目（`subRuleManualLocked`）
   * 也要用同一份，两边各写一套迟早对不上。 */
  return takeUnlockMark(src);
}



/**
 * 页面里的解锁条件编码：把**关卡 id** 换成**节点 id** 后用 `|` 连起来
 * （全部满足）；空条件 = 永远锁着（写成空串，页面脚本判不满足）。
 *
 * 为什么换：扩展的 `manualUnlocks` 写关卡 id（`level:containment-01-evac`——
 * 关卡 id 稳定），但浏览器里的通关记录按**节点 id**（`containment-1`）存。
 * 两边靠同一张章节表（`CHAPTERS`）对起来，`nodeOfLevel` 对不上的关卡 id
 * 直接报错——写错一个 id 的后果是"这内容永远锁着"，不会有人在页面上喊疼，
 * 不如让 `npm run manual` 当场失败。
 */
/**
 * 占位节点（`levelId` 空串，还没做的岔路，如 C-5b 破晓之时）：解锁标记里写的关卡 id
 * （`level:containment-05b-dawntime`）现在还不存在，按**编号**（`5b`）对上占位节点。
 * 门槛先按占位节点自己的 id 算——页面脚本判通关记录里有没有它，现在永远没有 = 永远锁着；
 * 等关卡做好、节点填上 levelId，`nodeOfLevel` 就会换成真正的节点。找不到 → undefined（写错）。
 */
function placeholderNodeFor(levelId: string): { id: string } | undefined {
  const tag = /-(\d+[a-z])-/i.exec(levelId)?.[1];
  if (!tag) return undefined;
  const short = tag.replace(/^0+/, '');
  return CHAPTERS.flatMap((c) => c.nodes).find(
    (n) => !n.levelId && (n.num === `C-${tag}` || n.id.includes(`-${tag}`) || n.id.includes(`-${short}`)),
  );
}

function gateAttr(gate: ManualGate): string {
  if (gate.length === 0) return '';
  const nodeIds = gate.map((levelId) => {
    const hit = nodeOfLevel(CHAPTERS, levelId);
    if (hit) return hit.node.id;
    const ph = placeholderNodeFor(levelId);
    if (ph) return ph.id;
    throw new Error(`规则书解锁条件指向了不存在的关卡：${levelId}`);
  });
  return [...new Set(nodeIds)].join('|');
}

/**
 * 把一段已经转义好的 HTML 变成"逐字涂黑"的样子：**每个数字或文字字符一个黑格，
 * 标点符号照常显示**（2026-12-19 用户要求：一个黑块看不出内容量）。
 *
 * 只处理文本节点，标签（`<b>`、`<a class="ref">`、`<span class="more">`）原样保留、
 * 里面的字照样涂。HTML 实体（`&lt;` `&amp;` 等）是一个字符，不能被拆开涂。
 */
const TEXT_NODE_RE = /(<[^>]*>)/g;
function maskText(text: string): string {
  let out = '';
  for (const ch of text) {
    if (/[\p{L}\p{N}]/u.test(ch)) out += '<span class="m-black"></span>';
    else out += esc(ch);
  }
  return out;
}
function maskHtml(html: string): string {
  return html
    .split(TEXT_NODE_RE)
    .map((part) => (part.startsWith('<') ? part : maskText(part)))
    .join('');
}

/**
 * 生成一个锁块。`inner` 是解锁后要换出来的原文；未解锁时**逐字涂黑**。
 * `lockedHtml` 可覆盖（比如词条整行锁）。
 */
function lockHtml(gate: ManualGate, inner: string, lockedHtml: string = maskHtml(inner)): string {
  /* 开发版（`forceOpen`）：不涂黑，直接给原文 */
  if (lockState.forceOpen) return inner;
  return `<span class="m-gate" data-gate="${esc(gateAttr(gate))}">${lockedHtml}<template>${inner}</template></span>`;
}

/** 这一册现在有没有人要用锁（没有就不必背那段脚本和样式之外的开关） */
/**
 * 兵种表的某一列（或某一格）要不要锁：看本册扩展的 `manualUnlocks.units[兵种][列]`。
 * 返回 undefined = 不锁。
 */
function unitGate(unitId: string | null, col: string): ManualGate | undefined {
  if (!unitId || !lockState.unlocks?.units) return undefined;
  return lockState.unlocks.units[unitId]?.[col];
}

/**
 * 补充规则里的一条的锁：看 `unlocks.notes[原文]`。
 *
 * 条目用**原文**当键（`manualNotes` 里那一行字符串原样），小节标题写
 * `'## 标题'` 也按整行原文算——整节都要锁时，标题跟着锁成黑块，否则玩家的
 * 规则书目录里会白挂着一个「粉末雨（雕像）」的标题。
 */
/**
 * 补充规则里的一条：先按标记判断锁不锁（`<!-- unlock: 关卡 -->`）。
 * 标记前面的文字原样渲染，标记本身不进页面。
 * 开发版（`forceOpen`）时标记不生效。
 */
function noteBody(raw: string): string {
  const { text, gate } = takeMark(raw);
  const html = rich(text);
  if (lockState.forceOpen || !gate) return html;
  return lockHtml(gate, html);
}

/** 小标题（`## 标题`）同样可以带标记：`## 标题 <!-- unlock: 关卡 -->` */
function headingBody(src: string): string {
  const { text, gate } = takeMark(src);
  const html = rich(text.replace(/^##\s*/, ''));
  if (lockState.forceOpen || !gate) return html;
  return lockHtml(gate, html);
}

/**
 * 一条子条目的 `manualNotes` 渲染（2026-12-24 R4 / D 步）。
 *
 * 和包自己的 `manualNotes` 走**同一套**约定：`## ` 开头是小标题（h4），
 * 其余行是条目（`<ul class="pack-notes"><li>`），行尾 `<!-- unlock: … -->` 照旧管涂黑。
 * 子条目没有 `manualNotes` 就返回空串（不影响别的包）。
 */
function subRuleNotesHtml(r: Exp): string {
  const notes = r.manualNotes ?? [];
  if (notes.length === 0) return '';
  const sections: Array<{ title: string | null; lines: string[] }> = [];
  for (const n of notes) {
    const m = /^##\s+(.+)$/.exec(n.trim());
    if (m) sections.push({ title: m[1]!, lines: [] });
    else {
      if (sections.length === 0) sections.push({ title: null, lines: [] });
      sections[sections.length - 1]!.lines.push(n);
    }
  }
  return sections
    .map((sec) => {
      const head = sec.title ? `<h4>${headingBody(sec.title)}</h4>` : '';
      const list = sec.lines.length
        ? `<ul class="pack-notes">${sec.lines.map((l) => `<li>${noteBody(l)}</li>`).join('')}</ul>`
        : '';
      return `${head}${list}`;
    })
    .join('');
}

/**
 * 本册的词条表。
 *
 * 只收传进来的那几条，顺序也按传入顺序——调用方按"表格里出现的先后"收集，
 * 读者往下翻时遇到的新词，基本都是表里下一行。
 *
 * `abilities: false` 给核心册用：那本书第 13 章已经是一张带锚点的能力总表，
 * 再印一遍等于承认"解释可以重复"，这一册就没资格说别人啰嗦。
 */
/** 合并进同名词条的那些 key → 实际印出来的词条 key（正文里的 href 改写到这一条） */
const idRedirect = new Map<string, string>();

function termTable(keys: readonly string[], opts: { abilities?: boolean } = {}): string {
  const withAbilities = opts.abilities !== false;
  const seen = new Set<string>();
  const rows: string[] = [];
  /*
   * 「相同词条要去重，另一方面类似这种『衰败 n』的词条也不需要印这么多条，
   * 印 n 就行了不需要具体数字。」
   *
   *   · 同一 **显示名** 只印一条（以前按 key 去重，技能键带兵种名 → 「暗影跳跃」印 12 遍）；
   *   · 名字形如「衰败 3 / 衰败 4 / 衰败 5」的（同基名 + 末尾数字）合并成一条「衰败」，
   *     说明取第一份、名字变基名——具体数字由正文里各自那句「衰败：第 N 回合起加速」交代。
   *     词条的 id 仍是第一条的，所以正文里其它几条的链接点过去仍能落在表上。
   */
  const shownName = new Map<string, string>(); // 显示名 → 已印过的词条 key
  /*
   * 「速度 n / 产能 m」这类能力是按参数生成的（id 带数字、显示名也带数字）：
   * 一册里只会用到其中几条，但正文里的链接指向的是各自的 id（`#t-ab-smelt-speed-25`）。
   * 只印一条的话，其它链接就成了死链（2027-01-01 实测：24 条）。所以这里把
   * **这一册用到的** 所有「基名 + 数字」能力都印出来（词条名仍是带数字的）；
   * 只有「衰败」这类已经有一份通用词条的才照旧合并。
   */
  for (const k of keys) {
    if (seen.has(k)) continue;
    seen.add(k);
    if (!withAbilities && k.startsWith('ab-')) continue;
    const t = termOf(k);
    if (!t) continue;
    // 「基名 数字」→ 基名（如「衰败 3」→「衰败」）——一行一条，不再重复。
    // 但 **能力**里带数字参数的（速度 n / 产能 m，按参数生成的不同 id）：保留数字，
    // 否则一册里 24 个 id 会合并成 1 条、其余正文链接全成死链。
    const nameForTable = k.startsWith('ab-') ? t.name : t.name.replace(/\s+\d+$/, '');
    /*
     * 同名去重**只吃同类的**（技能 ↔ 技能、常用词 ↔ 常用词、能力 ↔ 能力）：
     * 但能力与常用词/技能撞名很常见（能力的「分裂 / 召唤 / 隐匿」与常用词的
     * 「分裂 / 召唤 / 隐匿」），那两条说的不是一回事，**不能因为同名把其中一条吞掉**
     * （否则正文里指向它的链接会变成死链，自检会报「指向不存在词条」）。
     */
    const kindOf = (key: string): string => {
      if (key.startsWith('ab-')) return 'ab';
      if (key.startsWith('sk-')) return 'sk';
      if (key.startsWith('near')) return 'near';
      return 'gen';
    };
    const slot = `${kindOf(k)}\u0000${nameForTable}`;
    const dupOf = shownName.get(slot);
    /*
     * 同名同类 → 只有「被合并的条目」（名字带数字的衰败 n）才允许指向已存在的词条：
     * 把它的链接 href 改写成已印那条的 id（`idRedirect`），正文里 `衰败 4` 照样能点。
     * 其它同名（技能撞技能……）不重定向，按原 key 印——宁可多一条也不吞链接。
     */
    if (dupOf) {
      if (t.name !== nameForTable) idRedirect.set(k, dupOf);
      continue;
    }
    shownName.set(slot, k);
    // 合并词缀：先把以它开头的条目登记好重定向，正文里的链接在词条表之后才渲染也能用
    for (const other of keys) {
      if (other === k) continue;
      const ot = termOf(other);
      if (ot && ot.name !== ot.name.replace(/\s+\d+$/, '') && ot.name.replace(/\s+\d+$/, '') === nameForTable && kindOf(other) === kindOf(k)) {
        idRedirect.set(other, k);
      }
    }
    const gate = lockTermGate(k);
    const body = `${rich(t.brief)}${t.more ? ` <span class="more">${rich(t.more)}</span>` : ''}`;
    if (gate) {
      /*
       * 锁着的词条：保持 dt/dd 是 dl.terms 的直接子级（有 id 的 dt 是浮层找词条的
       * 落点，不能多包一层 div）；dt/dd 上挂 data-gate，名字原文放 data-orig、
       * 说明原文放 dd 自己的 template——解锁时页面脚本按 data-gate 把文字换回原文。
       */
      const attr = esc(gateAttr(gate));
      rows.push(
        `<dt id="t-${esc(k)}" class="m-locked" data-gate="${attr}" data-orig="${esc(nameForTable)}">${maskText(nameForTable)}</dt>` +
          `<dd class="m-locked" data-gate="${attr}">${maskHtml(body)}<template>${body}</template></dd>`,
      );
    } else {
      rows.push(`<dt id="t-${esc(k)}">${esc(nameForTable)}</dt><dd>${body}</dd>`);
    }
  }
  if (rows.length === 0) return '<p class="era-meta">这一册没有需要单独解释的机制。</p>';
  return `<dl class="terms">${rows.join('')}</dl>`;
}



/**
 * 一个词条要不要锁：先看本册扩展的 `manualUnlocks.terms`，再看兵种表顺手登记
 * 的 `lockedTermGates`（两只收容物共用「超感知」时，只要有一个要锁就锁）。
 */
function lockTermGate(key: string): ManualGate | undefined {
  const direct = lockState.unlocks?.terms?.[key];
  return direct ?? lockState.lockedTermGates.get(key);
}

/**
 * 规则书查建筑中文名用的全量表。
 *
 * `config.UNIT_TYPES` 里只有本体那 53 个兵，扩展兵种挂在 `EXPANSIONS[].units` 上。
 * 只查前者的话，阵师那几行会印出 `cultivation-guard-formation` 这种英文 id。
 * 游戏内查的是 `s.unitTypes`（本局启用的那批），两边各查各的表、但共用同一份
 * 名单生成逻辑，所以数字和名字的口径不会分家。
 */
const ALL_UNIT_DEFS: Record<string, UnitTypeDef> = { ...UNIT_TYPES };
for (const e of EXPANSIONS) {
  for (const u of e.units ?? []) ALL_UNIT_DEFS[u.id] = u;
}

/**
 * 退役兵种（types.ts 的 `legacy`）不进规则书。
 *
 * 定义还留在兵种表里，是为了**老存档里的单位不至于变成"未知类型"**；
 * 但手册里要是照样列着"工匠 / 掘城兵 / 工兵团"，读者会去找产线，
 * 而产线在 2026-11-11 已经整合掉了——书里学不到、也造不出来。
 *
 * 注意 `ALL_UNIT_DEFS` 上面那一行**不过滤**：查名字时仍需要它们。
 */
const liveUnits = (p: { units?: UnitTypeDef[]; subRules?: readonly { units?: UnitTypeDef[] }[] }): UnitTypeDef[] =>
  /* 2026-12-24 R4 / D 步：子条目也能带兵种（「破晓之时」的凝胶团块）——兵种表把它一起列出来 */
  [...(p.units ?? []), ...(p.subRules ?? []).flatMap((r) => r.units ?? [])].filter((u) => !u.legacy);

const manualNameOf = (id: string): string => ALL_UNIT_DEFS[id]?.name ?? id;

/**
 * 一个兵种的"特性"列。
 *
 * 这一列过去是整份规则书最密的地方：能力名后面跟一句解释、溅射后面跟一句
 * 折算比例、产出后面跟一句"站错地形只拿保底"。同一句解释在一张表里重复十几次，
 * 想对比两个兵反而要先跳过它们的注释。
 *
 * 现在只留"扫一眼能比"的东西——能力名、数值——解释交给悬停和词条表。
 * 信息没删：每个数的含义仍然能查到，只是不再一次性铺在正文里。
 */
function traitsOf(u: UnitTypeDef): string {
  const parts: string[] = [];
  if (u.layer === 'underwater') parts.push(ref('underwater'));
  for (const id of u.abilities ?? []) {
    const a = abilityById(id);
    if (!a) {
      parts.push(`<b>${esc(id)}</b>`);
      continue;
    }
    /*
     * 能力名 + **这个兵身上的具体数值**。数值由能力自己算（`valueOf`），
     * 面板走的是同一个函数——所以"面板有、规则书没有"这种不同步不会再出现。
     */
    const value = a.valueLabel?.(u);
    const traitHtml = value ? `${ref(`ab-${id}`)}（${rich(value)}）` : ref(`ab-${id}`);
    /*
     * 特性列里的某一项自己带锁（比如雕像的「粉末雨」要通关某关后才显示）：
     * 没解锁时这一项换成黑块，同一格里的别的特性照常显示。词条表那边也要锁——
     * 登记进 `lockedTermGates`，就算别的兵种没提过它，词条表也会给它留一行黑块。
     */
    const gate = lockState.unlocks?.terms?.[`ab-${id}`];
    if (gate) {
      lockState.lockedTermGates.set(`ab-${id}`, gate);
      parts.push(lockHtml(gate, traitHtml));
    } else {
      parts.push(traitHtml);
    }
  }
  // 自带技能也要印：魔修、剑修、散灵台的本体价值全在这条上，
  // 光看攻/血那一行会以为它们只是"弱一点的兵"。
  for (const k of u.skills ?? []) {
    // 技能没有全局表：按技能 id 登记一条（同名同 id 共用一个词条）
    const key = skillTerm(k);
    const cd = typeof k.cooldown === 'number' ? k.cooldown : 0;
    parts.push(ref(key, `${k.name} CD${cd}`));
  }
  /*
   * 装甲素体：**插槽是它最重要的一列**（2026-11-12 补）。
   *
   * 这一列以前对装甲素体几乎是空的：攻/血在表头，而"能装几个主槽"这个决定
   * 战力的数字整张表都查不到，只能开一局点开属性卡。现在按 `主2·副1·甲2…`
   * 印出来；电站再把"供电 +N"印上——它是这套系统唯一的电源，不写进表等于没写。
   *
   * 顺序和面板里的 `SLOT_CHAR`（主/副/甲/统/设）一致，两边对着看不用换算。
   */
  if (u.armorFrame) {
    const order: Array<[keyof NonNullable<UnitTypeDef['slots']>, string]> = [
      ['main', '主'],
      ['sub', '副'],
      ['plate', '甲'],
      ['system', '统'],
      ['device', '设'],
    ];
    const slots = order
      .filter(([k]) => (u.slots?.[k] ?? 0) > 0)
      .map(([k, ch]) => `${ch}${u.slots?.[k] ?? 0}`)
      .join(' ');
    if (slots) parts.push(ref('slots', `插槽 ${slots}`));
    if ((u.draw ?? 0) > 0) parts.push(ref('power', `耗电 ${u.draw}`));
  }
  if ((u.armorPower ?? 0) > 0) parts.push(ref('power', `供电 +${u.armorPower}`));
  if (u.incomeByTerrain) {
    const best = Object.entries(u.incomeByTerrain).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))[0];
    if (best) parts.push(ref('income', `产出 ${terrainName(best[0])} +${best[1]}`));
  } else if (u.income) {
    parts.push(ref('income', `+${u.income} 金/回合`));
  }
  // 只写 yield 的建筑（采矿场、灵田这类）不产金币，特性列得自己说出来源，
  // 否则它们在表里看着像"什么都没干"的石头墩子。
  if (u.yield) {
    const table = Object.entries(u.yield)
      .filter(([, n]) => (n ?? 0) > 0)
      .map(([id, n]) => `+${n} ${resourceShort(id)}`);
    if (table.length > 0) parts.push(ref('income', `产出 ${table.join(' ')}`));
  }
  // 产地要求：法器那类"挨着什么才造得出来"的兵，表格里必须写清楚，
  // 否则玩家看到一件四代法器只会以为它能从城市造出来。
  if (u.produceNear) {
    const specs = Array.isArray(u.produceNear) ? u.produceNear : [u.produceNear];
    const near = specs.map(nearText).filter(Boolean);
    if (near.length > 0) {
      const label = near.join('，或 ');
      /* 类似「产地 xx」的合并，不要列这么多条。
       * 全册共用一条「产地」词条（键 `near`），各法器的具体条件写在这条链接的文字上。 */
      const key = dynamicTerm(
        'near',
        '产地',
        '造它的时候，产兵点的占地和四邻里必须有对应地形 / 建筑。',
        '它是法器：只能由产兵建筑（炼器炉）造出来，城市产线不供。条件不满足时，产兵面板会把它灰着列出来并写明缺什么。',
      );
      parts.push(ref(key, `产地 ${label}`));
    }
  }
  // 「攻击次数」不再单独标：攻击列已经写成 `18×3`，特性列再挂一条是重复。
  if ((u.builds ?? []).length > 0) {
    const { names } = buildListOf(u, {
      nameOf: manualNameOf,
      // 和面板同一条：高过这个工兵档位的建筑不进他的名单
      eraOf: (id) => ALL_UNIT_DEFS[id]?.era,
    });
    // 规则书里不该印出英文 id。出现就说明全量表漏了登记，宁可让生成失败，
    // 也不要给玩家一行"可建造：cultivation-guard-formation"。
    const raw = names.find((n) => /^[a-z0-9_-]+$/i.test(n));
    if (raw) throw new Error(`兵种「${u.name}」的可建造项「${raw}」没查到中文名`);
    /*
     * 每个工兵登记一条**专属**词条，而不是 18 个工兵共用「建造」那一条。
     *
     * 浮层本身不用改：它按链接的 href 去词条表取对应那行文字。以前所有工兵
     * 都指向 #t-builds，取回来的是同一句"能盖哪几类建筑"；现在各自指向自己的
     * 词条，悬停取回来的就是它自己的名单。奇想包的兵种技能词条用的也是这个
     * dynamicTerm 办法。
     *
     * 点击链接跳到词条表、禁用脚本、打印时名单依然在，不需要另建一张对照表。
     */
    const key = `builds-${slug(u.id)}`;
    dynamicTerm(
      key,
      `可建造 · ${u.name}`,
      `可建造：${names.join('、')}（共 ${names.length} 种）。` +
        `建造占掉整个回合，范围 ${CONFIG.buildRange} 格。`
    );
    parts.push(ref(key, `可建 ${names.length} 种建筑`));
  }
  // 载具：舱位与机位都是兵种数据上的数字，表里就该看得见——
  // 以前这两样只写在属性卡的正文里，横向比船的时候要一艘艘点开。
  const hold = holdOf(u);
  if (hold) parts.push(ref('carry', `装载 ${hold.max}`));
  const deck = deckCarryOf(u);
  if (deck) parts.push(ref('carry', `甲板 ${deck.max}`));
  // 产兵：写"产兵"再挂上产能差异（冷却 / 造价），数据里没写的就不显示
  const prod = produceOf(u);
  if (prod) {
    const every = produceEveryTurns(u);
    const scale = prod.costScale ?? 1;
    const extra: string[] = [];
    if (every > 1) extra.push(`${every} 回合一批`);
    if (scale !== 1) extra.push(`造价 ${Math.round(scale * 100)}%`);
    if ((prod.pop ?? 0) > 0) extra.push(`占 ${prod.pop} 编制`);
    parts.push(ref('produce', extra.length > 0 ? `产兵（${extra.join(' · ')}）` : '产兵'));
  }
  if (hasFlag(u, 'reactionShot')) parts.push(ref('auto'));
  // 移动力 0 不单列「不可移动」词条（2026-12-20 作者：那不是能力也不是特性）：
  // 建筑本来就是移动力 0（表里「移」那格显示 —），这格只给「建筑」挂一条通用解释。
  if (u.category === 'building') parts.push(ref('building', '建筑'));
  return parts.length > 0 ? parts.join(' · ') : '—';
}

function terrainName(id: string): string {
  // 手册自己那张表只有"能建在上面"的地形，`shallow`（浅滩）这类不在里面——
  // 于是寒水镜的产地会印出英文 id。兜底问一次核心的地形名表。
  return TERRAIN_TABLE.find((t) => t.id === id)?.name ?? terrainNameOf(id as Terrain) ?? id;
}

/**
 * 一条产地要求怎么印：`森林`、`2 个灵田`。
 *
 * 和规则层的 nearSpecText 同一个口径（连拒绝理由的措辞都对得上），
 * 只是名字表用手册自己那份——手册要覆盖不在本局兵种表里的扩展兵种。
 */
function nearText(spec: { terrain?: string[]; unit?: string[]; count?: number }): string {
  const parts = [
    ...(spec.terrain ?? []).map((t) => terrainName(t)),
    ...(spec.unit ?? []).map((id) => manualNameOf(id)),
  ];
  const need = spec.count ?? 1;
  return need > 1 ? `${need} 个${parts.join('或')}` : parts.join('或');
}

// 列顺序（作者 2026-12-20 定）：造价之后是 血 → 甲 → 攻 → 射 → 视 → 移 → 溅射 → 特性
const COLUMNS = ['名称', '图标', '造价', '血', '甲', '攻', '射', '视', '移', '溅射', '特性'];

function unitTable(category: UnitCategory, eraLevel: number): string {
  const rows = Object.values(UNIT_TYPES).filter(
    (u) => u.era === eraLevel && u.category === category,
  );
  if (rows.length === 0) return '';

  const body = rows
    .map(
      (u) => `
      <tr data-unit="${esc(u.id)}">
        <td class="name">${esc(u.name)}</td>
        <td class="glyph">${esc(u.short)}</td>
        <td class="num">${u.cost}</td>
        <td class="num">${u.maxHp}</td>
        <td class="num">${u.armor}</td>
        <td class="num">${u.atk}${u.burst ? `×${u.burst}` : ''}</td>
        <td class="num">${u.range}</td>
        <td class="num">${u.vision}</td>
        <td class="num">${u.move === 0 ? '—' : u.move}</td>
        <td class="num">${u.splash ? u.splash : '—'}</td>
        <td class="traits">${traitsOf(u)}</td>
      </tr>`,
    )
    .join('');

  return `
    <h4>${CATEGORY_NAME[category]}</h4>
    <table>
      <thead><tr>${COLUMNS.map((c) => `<th>${c}</th>`).join('')}</tr></thead>
      <tbody>${body}</tbody>
    </table>`;
}

/**
 * 时代序号用的罗马数字。
 *
 * 单独一张表而不是 `['I','II',...][level-1]` 现取：现取那种写法在表长到六之后
 * 会安静地返回 undefined（"时代 undefined · 现代"），而且报错的位置离原因很远。
 * 表短了会当场抛错，比印出一行乱码强。
 */
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI'] as const;

function romanOf(level: number): string {
  return ROMAN[level - 1] ?? `(${level})`;
}

function eraSection(): string {
  // 只印基础规则的五个时代。第六时代「信息化」的数值在 ERAS 里，但它的兵
  // 全在「现代战争」包里——这里把它印出来，只会得到一节没有兵种表、
  // 却写着"升级费 1080"的空条目。那一节在扩展合册里。
  return ERAS.filter((era) => era.level <= BASE_MAX_ERA).map((era) => {
    const groups: UnitCategory[] = ['combat', 'economy', 'builder', 'building'];
    const tables = groups.map((g) => unitTable(g, era.level)).join('');
    return `
      <div class="era-block">
        <h3 id="era-${era.level}">时代 ${romanOf(era.level)} · ${esc(era.name)}</h3>
        <p class="era-meta">
          ${esc(era.hint)} ·
          升级费 ${era.upgradeCost === 0 ? '—' : `${era.upgradeCost} 金`} ·
          城市耐久 ${era.cityMaxHp} · 护甲 ${era.cityArmor} · 收入 ${era.cityIncome}
        </p>
        ${tables}
      </div>`;
  }).join('');
}

/** 全部奇想兵的 id → 名字，用来把"召唤出 skeleton"写成"召唤出 骷髅" */
const FANTASY_NAMES = new Map<string, string>();
for (const u of FANTASY.units ?? []) FANTASY_NAMES.set(u.id, u.name);

function elementLabel(u: UnitTypeDef): string {
  const cyc = cycleOfDef(u);
  if (cyc.length > 0) {
    return `轮换（${cyc.map((e) => ELEMENT_NAME[e]).join(' → ')}）`;
  }
  const el = elementOfDef(u);
  if (el) return ELEMENT_NAME[el];
  return '—';
}

/** 属性那一格：攻击属性之外，还要写清"怕什么、抗什么" */
function elementCell(u: UnitTypeDef): string {
  const parts: string[] = [];
  const atkEl = elementLabel(u);
  if (atkEl !== '—') {
    noteTerm(cycleOfDef(u).length > 0 ? 'cycle' : 'elem');
    parts.push(atkEl);
  }
  for (const [k, v] of Object.entries(weakOfDef(u))) {
    if ((v ?? 0) > 1) {
      noteTerm('weak');
      parts.push(`怕${ELEMENT_NAME[k as Element]}×${v}`);
    }
  }
  for (const [k, v] of Object.entries(resistOfDef(u))) {
    if ((v ?? 0) > 0) {
      noteTerm('resist');
      parts.push(`抗${ELEMENT_NAME[k as Element]} ${v}`);
    }
  }
  return parts.length > 0 ? parts.join(' · ') : '—';
}

/**
 * 奇想兵的特性列：在通用特性之外补上魔法 / 召唤 / 弹药 / 英雄这些新字段。
 *
 * 和 traitsOf 一样，这里只留数值，把"不吃护甲""同时最多几个""打完只能贴脸"
 * 这些解释挪进悬停——它们在每个法师、每个召唤师身上都是同一句。
 */
function fantasyTraits(u: UnitTypeDef): string {
  const parts: string[] = [];
  const base = traitsOf(u);
  if (base !== '—') parts.push(base);
  const mAtk = magicAtkOfDef(u);
  const mRes = magicResOfDef(u);
  if (mAtk) parts.push(ref('magic', `魔攻 ${mAtk}`));
  if (mRes) parts.push(ref('mres', `魔抗 ${mRes}`));
  if (u.summon) {
    const what = u.summon.type
      ? (FANTASY_NAMES.get(u.summon.type) ?? u.summon.type)
      : `随机（${(u.summon.random ?? []).map((id) => FANTASY_NAMES.get(id) ?? id).join('/')}）`;
    parts.push(ref('summon', `召唤 ${what} ${u.summon.every}回合×${u.summon.max}`));
  }
  if (ammoOf(u) > 0) parts.push(ref('ammo', `弹药 ${ammoOf(u)}`));
  if (hasFlag(u, 'hero')) { const uc = numUnitStat(u, 'unlockCost'); parts.push(ref('hero', `英雄${uc ? ` 解锁 ${uc}` : ''}`)); }
  if (u.summonedOnly) parts.push(ref('summoned-only'));
  if (hasFlag(u, 'decays')) parts.push(ref('decay', `自损 5/回合`));
  const sp = rawUnitStat(u, 'splitInto') as string | undefined;
  if (sp) parts.push(ref('split', `死后分裂 ${FANTASY_NAMES.get(sp) ?? sp}`));
  return parts.length > 0 ? parts.join(' · ') : '—';
}


/**
 * 特殊能力总表。
 *
 * 这一张表就是核心册的"能力词条库"：每条带 `id="t-ab-<能力id>"`，
 * 兵种表与正文里的 ref() 都指到这里。所以核心册不另印一份能力词条，
 * 否则同一段说明会在这本书里出现两遍——那正是这次要清掉的东西。
 *
 * 「谁有」只数本体兵种：扩展兵在各册里，全列进来会让这一格变成一长串人名，
 * 而每个扩展兵种的特性列本来就已经点了它的能力。
 */
function abilityTable(): string {
  const groups = ['attack', 'defense', 'move', 'support'] as const;
  return groups
    .map((g) => {
      const items = allAbilities().filter((a) => a.group === g);
      if (items.length === 0) return '';
      return `
        <h4>${ABILITY_GROUP_NAME[g]}</h4>
        <table>
          <thead><tr><th>能力</th><th>效果</th><th>本体里谁有</th></tr></thead>
          <tbody>
            ${items
              .map((a) => {
                const owners = Object.values(UNIT_TYPES)
                  .filter((u) => u.abilities?.includes(a.id))
                  .map((u) => u.name)
                  .join('、');
                return `<tr id="t-ab-${esc(a.id)}"><td class="name">${esc(a.name)}</td><td>${rich(
                  a.summary,
                )}</td><td class="traits">${owners ? esc(owners) : '—'}</td></tr>`;
              })
              .join('')}
          </tbody>
        </table>`;
    })
    .join('');
}

/** 默认配置下这条规则开没开（包整开或子条目被勾都算开，与 `ruleOn` 同口径） */
function ruleOnDefault(id: string): boolean {
  return ruleOnIds(DEFAULT_CONFIG.expansionIds, id);
}

/** 只列小型扩展的汇总表。大型（带兵种的）各有各的分册，这里一行都不放 */
function expansionTable(): string {
  // 隐藏的扩展不印：玩家在开局面板里看不到它，手册里也就不该出现
  const small = availableExpansions().filter((e) => e.scale !== 'large');
  return `
    <table>
      <thead><tr><th>扩展</th><th>效果</th><th>附带兵种</th></tr></thead>
      <tbody>
        ${small
          .map((e) => {
            // 依赖关系要写出来：只勾子包不勾前置，子包根本不进场；
            // 冲突同理——两包一起勾，后勾的那个直接被拒
            const req = [
              (e.requires ?? []).length
                ? `依赖 ${(e.requires ?? [])
                    .map((id) => EXPANSIONS.find((x) => x.id === id)?.name ?? id)
                    .join('、')}`
                : '',
              conflictIdsOf(e.id).length
                ? `冲突 ${conflictIdsOf(e.id)
                    .map((id) => EXPANSIONS.find((x) => x.id === id)?.name ?? id)
                    .join('、')}`
                : '',
              (e.recommends ?? []).length
                ? `与 ${(e.recommends ?? [])
                    .map((id) => EXPANSIONS.find((x) => x.id === id)?.name ?? id)
                    .join('、')} 联动`
                : '',
            ].filter(Boolean);
            const reqNote = req.length ? ` <span class="c">（${req.join('；')}）</span>` : '';
            // 默认开着的那条要标出来：新对局不特别选就是它
            // 2026-12-20 R2 / C 步：默认配置写的是「tactics + 只勾血战、先后手补偿」——
            // 整包标默认开，子条目只标真正被勾的那几条（判断走 `ruleOn`，包整开时全部子条目也算开）。
            const tag = ruleOnDefault(e.id) ? '<span class="c">（默认开）</span>' : '';
            return `<tr><td class="name">${esc(e.name)}${tag}${reqNote}</td><td>${rich(e.summary)}</td><td class="traits">—</td></tr>`;
          })
          .join('')}
      </tbody>
    </table>`;
}

function terrainTable(): string {
  return `
    <table>
      <thead><tr><th>地形</th><th>进入消耗</th><th>防御加成</th><th>说明</th></tr></thead>
      <tbody>
        ${TERRAIN_TABLE.map(
          (t) =>
            `<tr><td class="name">${esc(t.name)}</td><td class="num">${esc(t.cost)}</td><td class="num">${esc(t.def)}</td><td>${esc(t.note)}</td></tr>`,
        ).join('')}
      </tbody>
    </table>`;
}

/* ---------------------------------------------------------------------------
 * 分册骨架。
 *
 * 规则书原来只有一本，扩展规则挤在第 14 章——开了五个扩展包的人要在
 * 一份两百屏的文档里翻来翻去，没开的人则要跳过一堆和自己无关的表。
 * 现在拆成：
 *   · manual.html          核心规则（与扩展无关的那部分）
 *   · manual-small.html    小型扩展合订本（只改规则的那些开关）
 *   · manual-pack-<id>.html 大型扩展各一册（带兵种表的那些包）
 * 游戏里点「规则书」时按本局开了什么列书单（见 src/ui/books.ts）。
 * ------------------------------------------------------------------------- */

/** 每一册共用的样式。拆册之后所有书长得一样，改这一处就够 */
const MANUAL_CSS = `
  :root {
    --bg: #f5f2ea;
    --panel: #ffffff;
    --panel-2: #faf8f4;
    --text: #2b2823;
    --muted: #6b6459;
    --faint: #9a9287;
    --line: #e2ddd3;
    --a: #2f6ea8;
    --b: #b8433a;
    --accent: #b08442;
    --row-alt: #fcfbf8;
    --row-line: #efece4;
    --callout-bg: #fbf7ea;
    --callout-line: #e7dcc0;
    --callout-text: #5d4c28;
    --callout-strong: #4a3b1c;
    --tip-bg: #2b2823;
    --tip-text: #f3efe6;
  }
  /*
   * 深色主题（2026-12-20 作者：规则书的背景一直是浅色，不会跟随游戏主题设置）。
   * 规则书是**独立打开的静态页**（新标签页），不是游戏里的 iframe，所以没有
   * 游戏里的 html[data-ui="modern"] 可继承——要在页面脚本里自己从 localStorage
   * 读同一个键 warchess:ui（游戏「设置 → 浅色/深色」写的就是它），
   * 然后把 data-ui='modern' 挂到 html 上，这里用属性选择器换一套变量。
   * 打印时始终用浅色（见 @media print）。
   */
  [data-ui='modern'] {
    --bg: #11151b;
    --panel: #191f28;
    --panel-2: #212834;
    --text: #e6e9ef;
    --muted: #a6adbb;
    --faint: #8b93a3;
    --line: #3a4250;
    --a: #5b9cf0;
    --b: #e06058;
    --accent: #d5b78a;
    --row-alt: #1d242e;
    --row-line: #2c3441;
    --callout-bg: #1f2733;
    --callout-line: #3d4a5e;
    --callout-text: #c8d3e2;
    --callout-strong: #eef2f8;
    --tip-bg: #e9ecf2;
    --tip-text: #1a1f27;
  }
  * { box-sizing: border-box; }
  html { scroll-behavior: smooth; }
  body {
    margin: 0;
    background: var(--bg);
    color: var(--text);
    font: 15px/1.75 system-ui, -apple-system, 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .layout {
    display: grid;
    grid-template-columns: 216px minmax(0, 1fr);
    gap: 44px;
    max-width: 1080px;
    margin: 0 auto;
    padding: 48px 28px 100px;
  }
  nav {
    position: sticky;
    top: 40px;
    align-self: start;
    font-size: 13px;
    max-height: calc(100vh - 80px);
    overflow-y: auto;
  }
  nav .nav-title {
    font-size: 11px;
    letter-spacing: 0.1em;
    color: var(--faint);
    margin-bottom: 10px;
  }
  nav a {
    display: block;
    padding: 4px 0 4px 10px;
    color: var(--muted);
    text-decoration: none;
    border-left: 2px solid transparent;
  }
  nav a:hover { color: var(--text); border-left-color: var(--line); }
  /* 2026-12-20 R2 / B 步：子条目目录链接（tactics 包下的 12 行）缩进一级、字小一号 */
  nav a.subrule-link {
    padding-left: 24px;
    font-size: 12px;
    color: var(--faint);
  }
  .subrule { margin-top: 14px; }
  .subrule > h3 { font-size: 15px; margin: 16px 0 4px; }
  .pack-diagram {
    margin: 10px 0 18px; padding: 10px 6px;
    background: var(--panel-2); border: 1px solid var(--line); border-radius: 8px;
    overflow-x: auto;
  }
  .pack-diagram svg { display: block; max-width: 100%; height: auto; }
  /* 位图版的关系图（作者用 XMind 画好导出的 PNG）：同一套约束 */
  .pack-diagram img.call-tree { display: block; max-width: 100%; height: auto; margin: 0 auto; }
  nav a.sub { padding-left: 22px; font-size: 12px; }
  nav a.sub2 { padding-left: 34px; font-size: 12px; opacity: .8; }
  /* 「特殊规则」的小节收进可折叠分组：全摊开会把后面的项挤出屏幕 */
  nav details.nav-group { margin: 2px 0; }
  nav details.nav-group > summary {
    display: flex; align-items: center; gap: 6px;
    cursor: pointer; list-style: none; padding: 2px 0;
  }
  nav details.nav-group > summary::-webkit-details-marker { display: none; }
  nav details.nav-group > summary::before {
    content: '▸'; font-size: 10px; color: var(--faint); width: 10px;
  }
  nav details.nav-group[open] > summary::before { content: '▾'; }
  nav details.nav-group > summary i {
    font-style: normal; font-size: 11px; color: var(--faint);
  }
  nav details.nav-group > a { display: block; padding-top: 1px; padding-bottom: 1px; }

  main { min-width: 0; }
  header.page-head { margin-bottom: 44px; }
  header.page-head h1 {
    font-size: 28px;
    font-weight: 600;
    margin: 0 0 8px;
    letter-spacing: -0.01em;
  }
  header.page-head p {
    margin: 0;
    color: var(--muted);
    font-size: 14px;
  }

  section { margin-bottom: 48px; scroll-margin-top: 24px; }
  h2 {
    font-size: 19px;
    font-weight: 600;
    margin: 0 0 14px;
    padding-bottom: 8px;
    border-bottom: 1px solid var(--line);
  }
  h2 .sec-num { color: var(--faint); font-weight: 400; margin-right: 8px; }
  h3 {
    font-size: 16px;
    font-weight: 600;
    margin: 26px 0 8px;
  }
  h4 {
    font-size: 13px;
    font-weight: 500;
    color: var(--muted);
    margin: 18px 0 7px;
    letter-spacing: 0.02em;
  }
  p { margin: 0 0 12px; }
  ul, ol { margin: 0 0 12px; padding-left: 22px; }
  li { margin-bottom: 5px; }
  code {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.9em;
    background: var(--panel-2);
    border: 1px solid var(--line);
    border-radius: 4px;
    padding: 1px 5px;
  }
  b { font-weight: 600; }

  .formula {
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 10px;
    padding: 14px 16px;
    margin: 12px 0 16px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 14px;
    line-height: 1.9;
    color: var(--text);
  }
  .formula .c { color: var(--faint); }

  .callout {
    background: var(--callout-bg);
    border: 1px solid var(--callout-line);
    border-radius: 10px;
    padding: 12px 15px;
    margin: 14px 0 18px;
    font-size: 14px;
    color: var(--callout-text);
  }
  .callout b { color: var(--callout-strong); }

  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 13px;
    margin: 8px 0 18px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 8px;
    overflow: hidden;
  }
  th {
    text-align: left;
    font-weight: 500;
    font-size: 11px;
    color: var(--muted);
    background: var(--panel-2);
    padding: 7px 9px;
    border-bottom: 1px solid var(--line);
    white-space: nowrap;
  }
  td {
    padding: 6px 9px;
    border-bottom: 1px solid var(--row-line);
    vertical-align: top;
  }
  tbody tr:last-child td { border-bottom: none; }
  tbody tr:nth-child(even) { background: var(--row-alt); }
  td.name { font-weight: 500; white-space: nowrap; }
  td.num { font-variant-numeric: tabular-nums; text-align: right; white-space: nowrap; }
  td.nowrap { white-space: nowrap; }
  /* 规则书物品表（物品 / 槽位 / 生效 / 说明）：短列不换行，给它们固定宽度
     （2026-12-31 用户：「槽位」和「生效」太窄了，一字一行）。 */
  table.item-table th:nth-child(1), table.item-table td:nth-child(1) { width: 18%; }
  table.item-table th:nth-child(2), table.item-table td:nth-child(2) { width: 7%; white-space: nowrap; }
  table.item-table th:nth-child(3), table.item-table td:nth-child(3) { width: 9%; white-space: nowrap; }
  /* 合册开头那张总览：列宽固化，否则"它解决什么"会把前面几列挤成一字一行 */
  table.overview { table-layout: fixed; }
  table.overview th:nth-child(1), table.overview td:nth-child(1) { width: 17%; }
  table.overview th:nth-child(2), table.overview td:nth-child(2) { width: 7%; }
  table.overview th:nth-child(3), table.overview td:nth-child(3) { width: 11%; }
  table.overview th:nth-child(4), table.overview td:nth-child(4) { width: 11%; }
  /* 修真各境界表：13 列，列宽由 <colgroup> 给（不借用 .overview 的列宽，
     那个类把第 1 列钉在 17%，而这里的「境界」只有一个数字）。
     数字居中才好竖着扫；名称和特殊能力左对齐，它们是文字。 */
  table.rank-table { table-layout: fixed; font-size: 12px; }
  table.rank-table th, table.rank-table td { padding: 6px 5px; text-align: center; }
  table.rank-table th:nth-child(3), table.rank-table td:nth-child(3),
  table.rank-table th:nth-child(13), table.rank-table td:nth-child(13) { text-align: left; }
  td.glyph {
    text-align: center;
    font-weight: 600;
    color: var(--muted);
  }
  td.traits { color: var(--muted); font-size: 12px; }
  td.traits b { color: var(--a); font-weight: 500; }

  /* 合册的总表列多，窄屏上让它自己滚。阈值取 700：正文区在 1080 宽下是 764px，
     所以桌面上不滚；手机上滚，但那种屏幕本来也读不了十五列 */
  .scroll-x { overflow-x: auto; margin: 8px 0 18px; }
  .scroll-x table { margin: 0; min-width: 700px; }

  /*
   * 长表：表头吸顶 + 首列吸左（2026-11-11）。
   *
   * 起因是用户那句"兵种一多，数据和顶上那几个分类根本对不上"：
   *   ① 89 行的表滚过两屏之后表头早就没了，12 个数字列全靠记；
   *   ② 手机上横向滚一下，兵种名跟着滚出去，一屏只剩一串光秃秃的数字。
   *
   * 为什么以前不做吸顶：.scroll-x 是 overflow-x: auto，按规范它同时
   * 把 overflow-y 也算成 auto —— 它本身就是滚动容器，
   * thead 的 position: sticky; top: 0 会相对它自己贴，
   * 而它自己不纵向滚，等于没效果。现在反过来利用这一点：
   * 给它一个 max-height 让它真的纵向滚，表头就贴在它自己的顶边。
   *
   * 代价是页面上多一层内滚动，所以只给长表挂（>20 行），短表照旧。
   */
  .scroll-x.tall {
    max-height: 74vh;
    overflow: auto;
    /* 圆角改由容器提供（表格自己那条 overflow: hidden 会把 sticky 废掉，见下） */
    border-radius: 8px;
    border: 1px solid var(--line);
    background: var(--panel);
    padding-bottom: 1px;
  }
  /*
   * 表格自己那条 overflow: hidden（用来裁圆角）是表头吸顶失效的第二个原因：
   * 它让 table 成为 sticky 的包含滚动容器，而 table 自己不滚。
   * 长表把这条撤掉，圆角交给外层 .scroll-x.tall。
   */
  .scroll-x.tall table {
    overflow: visible;
    border: none;
    border-radius: 0;
  }
  .scroll-x.tall thead th {
    position: sticky;
    top: 0;
    z-index: 3;
    background: var(--panel-2);
    box-shadow: inset 0 -1px 0 var(--line);
  }
  .scroll-x.tall th:first-child,
  .scroll-x.tall td:first-child {
    position: sticky;
    left: 0;
    z-index: 2;
    /* 必须不透明：底下滚过去的数字会从半透明里透出来，比不吸左还乱 */
    background: var(--panel);
  }
  /* 斑马纹要跟着搬过来，否则吸左那一列变成一条纯白竖带 */
  .scroll-x.tall tbody tr:nth-child(even) td:first-child { background: var(--row-alt); }
  /* 左上角那一格同时吸顶和吸左，层级要压过两者 */
  .scroll-x.tall thead th:first-child { z-index: 4; }
  /* 分组行是整行 colspan，别跟着吸左——它会横着盖住半张表 */
  .scroll-x.tall tr.grp td { position: static; }

  table.wide { font-size: 12px; }
  table.wide th, table.wide td { padding: 6px 8px; }
  td.src { color: var(--faint); font-size: 12px; white-space: nowrap; }
  /* 分组行：包与包的边界。写了 !important 是因为 :nth-child(even) 的斑马纹
     会把它盖掉，而这条边界比斑马纹重要得多 */
  tr.grp td {
    background: var(--panel-2) !important;
    font-size: 12px;
    font-weight: 600;
    color: var(--muted);
    letter-spacing: 0.03em;
    padding-top: 14px;
    border-top: 1px solid var(--line);
  }

  /* 机制引用：正文里只留名字，解释在悬停浮层与词条表里 */
  a.ref {
    color: inherit;
    text-decoration: none;
    border-bottom: 1px dashed #bfb6a4;
    cursor: help;
  }
  a.ref:hover, a.ref:focus { color: var(--a); border-bottom-color: var(--a); outline: none; }
  td.traits a.ref { color: var(--a); }

  .tip {
    position: fixed;
    z-index: 90;
    max-width: 320px;
    padding: 8px 11px;
    border-radius: 8px;
    background: var(--tip-bg);
    color: var(--tip-text);
    font-size: 12px;
    line-height: 1.65;
    box-shadow: 0 8px 26px rgba(30, 24, 12, 0.22);
    pointer-events: none;
    opacity: 0;
    transition: opacity 0.12s ease;
  }
  .tip.on { opacity: 1; }

  .terms {
    display: grid;
    grid-template-columns: 132px 1fr;
    gap: 7px 18px;
    margin: 6px 0 18px;
    font-size: 13px;
  }
  .terms dt {
    color: var(--text);
    font-weight: 500;
    padding-top: 1px;
    scroll-margin-top: 24px;
  }
  .terms dd { margin: 0; color: var(--muted); }
  .terms dd .more { color: var(--faint); }
  .terms dt:target { color: var(--a); }

  .era-block {
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 12px;
    padding: 18px 20px 6px;
    margin-bottom: 20px;
  }
  .era-block h3 { margin-top: 0; }
  .era-meta {
    font-size: 12px;
    color: var(--faint);
    margin: 0 0 4px;
  }
  .era-block table { border: none; background: transparent; }
  .era-block th { background: transparent; border-bottom: 1px solid var(--line); }
  .era-block tbody tr:nth-child(even) { background: transparent; }

  .kv { display: grid; grid-template-columns: 130px 1fr; gap: 6px 16px; font-size: 14px; margin-bottom: 16px; }
  .kv dt { color: var(--muted); }
  .kv dd { margin: 0; }

  footer {
    margin-top: 60px;
    padding-top: 18px;
    border-top: 1px solid var(--line);
    font-size: 12px;
    color: var(--faint);
  }

  @media (max-width: 860px) {
    .layout { grid-template-columns: 1fr; gap: 24px; padding: 28px 18px 70px; }
    nav { position: static; max-height: none; border-bottom: 1px solid var(--line); padding-bottom: 14px; }
  }
  @media print {
    :root, [data-ui='modern'] {
      --bg: #ffffff;
      --panel: #ffffff;
      --panel-2: #faf8f4;
      --text: #2b2823;
      --muted: #6b6459;
      --faint: #9a9287;
      --line: #e2ddd3;
      --row-alt: #fcfbf8;
      --row-line: #efece4;
      --callout-bg: #fbf7ea;
      --callout-line: #e7dcc0;
      --callout-text: #5d4c28;
      --callout-strong: #4a3b1c;
      --tip-bg: #2b2823;
      --tip-text: #f3efe6;
    }
    body { background: #fff; font-size: 11pt; }
    .layout { display: block; max-width: none; padding: 0; }
    nav { display: none; }
    .tip { display: none; }
    a.ref { border-bottom: none; }
    section { page-break-inside: avoid; margin-bottom: 26px; }
    .era-block, table, .callout, .formula { page-break-inside: avoid; }
    a { color: inherit; text-decoration: none; }
  }
`;

interface Book {
  file: string;
  title: string;
  subtitle: string;
  nav: string;
  body: string;
  /**
   * 这一册有没有"涂黑"的内容（2026-12-19）：有就带页面脚本（按通关记录把黑块
   * 换成原文）。没有的册子一个字节都不多背。
   */
  gated?: boolean;
}

/**
 * 悬停浮层。
 *
 * 为什么不用 title 属性：title 的延迟由浏览器定（通常 1 秒以上）、样式不可控、
 * 触摸屏根本不显示。读者在表格里扫一行也就一两秒，等它弹出来还不如没有。
 *
 * 为什么自己算位置而不是纯 CSS ::after：浮层贴在表格最后一行时会顶出视口，
 * 纯 CSS 没有"翻到上面去"的可能。这三十行里最重要的是那段 y 轴翻转。
 *
 * 说明文字**从词条表现取**，不写在链接上：同一个能力在几十个兵后面出现，
 * 内嵌一份就等于把同一句话存几十遍。落点有两种形态——
 * 词条表里是 `<dt id>下一格 <dd>`，能力总表里是 `<tr id>` 的第二格。
 *
 * 脚本挂了不影响阅读：a.ref 本身就是锚点，点击照常跳到词条表。
 */
const TIP_SCRIPT = `
<div class="tip" id="tip" role="tooltip"></div>
<script>
(function () {
  var tip = document.getElementById('tip');
  if (!tip) return;
  var cur = null;

  /** 从词条落点读一句话。取不到就返回空串，浮层不弹（而不是弹一个空框） */
  function textOf(href) {
    var key = (href || '').slice(1);
    if (!key) return '';
    var el = document.getElementById(key);
    if (!el) return '';
    // 能力总表：一行一个能力，效果在第二格
    if (el.tagName === 'TR') {
      var cell = el.cells && el.cells[1];
      return cell ? cell.textContent : '';
    }
    // 词条表：<dt> 名字，下一格 <dd> 是说明。more 太长，浮层只要第一段
    var dd = el.nextElementSibling;
    if (!dd) return '';
    var brief = dd.firstChild ? dd.firstChild.textContent : dd.textContent;
    return (brief || '').replace(/\\s+/g, ' ').trim();
  }

  function show(a) {
    var text = textOf(a.getAttribute('href'));
    if (!text) return;
    tip.textContent = text;
    tip.classList.add('on');
    var r = a.getBoundingClientRect();
    var w = tip.offsetWidth;
    var h = tip.offsetHeight;
    var x = r.left + r.width / 2 - w / 2;
    var y = r.top - h - 9;
    if (y < 8) y = r.bottom + 9;
    if (x < 8) x = 8;
    if (x + w > window.innerWidth - 8) x = window.innerWidth - w - 8;
    tip.style.left = x + 'px';
    tip.style.top = y + 'px';
    cur = a;
  }

  function hide() {
    tip.classList.remove('on');
    cur = null;
  }

  document.addEventListener('mouseover', function (e) {
    var t = e.target;
    var a = t && t.closest ? t.closest('a.ref') : null;
    if (a) { if (a !== cur) show(a); } else hide();
  });
  document.addEventListener('mouseout', function (e) {
    var t = e.target;
    var a = t && t.closest ? t.closest('a.ref') : null;
    if (a && a === cur && !a.contains(e.relatedTarget)) hide();
  });
  document.addEventListener('focusin', function (e) {
    var t = e.target;
    var a = t && t.closest ? t.closest('a.ref') : null;
    if (a) show(a);
  });
  document.addEventListener('focusout', hide);
  window.addEventListener('scroll', hide, true);
})();
</script>`;

/**
 * 规则书「涂黑」的页面脚本（2026-12-19）。
 *
 * 生成时按空进度出：锁着的内容外面只有一块黑，原文塞在后面的 `<template>` 里。
 * 这段脚本读浏览器里的章节通关记录（和游戏本体同一个 localStorage 键），
 * 把条件满足的黑块换成原文；条件不满足的保持黑块。
 *
 * ── 为什么要同步跑、为什么用 firstElementChild ──────────────────────
 *
 * 一边解析一边改 DOM：页面不是 `defer`，脚本放在 `</main>` 后面，轮到它跑时
 * 上面的内容都解析完了。替换用 `parentNode.insertBefore` / `removeChild`，
 * 把 template 里的**子节点**直接搬进去——`<template>` 的 content 是另一个
 * DocumentFragment，不能直接当元素插。
 *
 * 词条锁（`.m-term-gate`）和表格锁、正文锁是几种外壳：外壳不同只是因为词条
 * 表和兵种表的结构不一样（`<dl>` 里必须是 dt/dd，不能多套一层 div）。
 */
/**
 * 规则书「涂黑」的页面脚本。
 *
 * 生成时按空进度出：锁着的内容外面只有一块黑，原文塞在后面的 `<template>` 里。
 * 这段脚本读浏览器里的章节通关记录（和游戏本体同一个 localStorage 键），
 * 把条件满足的黑块换成原文；条件不满足的保持黑块。
 *
 * 两点说明：
 *   · data-gate 里写的是**关卡 id**（`level:containment-01-evac`）。
 *     进度里存的是**节点 id**（`containment-1`）——生成器出页面时按同一张
 *     章节表把两边对起来（见 `gateAttr`）。
 *   · 替换是同步跑的：脚本放在 `</main>` 后面，轮到它跑时上面的内容都解析完了。
 *     `<template>` 的 content 是另一个 DocumentFragment，不能直接当元素插，
 *     要把里面的子节点一个个搬出来。
 */
const GATE_SCRIPT = `
<script>
(function () {
  var KEY = 'warchess:chapter-progress:v1';
  var cleared = null;
  try {
    var raw = window.localStorage.getItem(KEY);
    if (raw) {
      var prog = JSON.parse(raw);
      cleared = {};
      for (var id in prog) {
        if (prog[id] && prog[id].cleared === true) cleared[id] = true;
      }
    }
  } catch (e) { cleared = null; }
  if (!cleared) return;

  function pass(gate) {
    var need = gate ? gate.split('|').filter(Boolean) : [];
    if (!need.length) return false;
    for (var i = 0; i < need.length; i++) if (!cleared[need[i]]) return false;
    return true;
  }

  /* 块级锁：<span class="m-gate" data-gate="…"><涂黑><template>原文</template></span> */
  var all = document.querySelectorAll('.m-gate');
  for (var i = 0; i < all.length; i++) {
    var el = all[i];
    if (!pass(el.getAttribute('data-gate'))) continue;
    var tpl = el.querySelector('template');
    if (!tpl) continue;
    var parent = el.parentNode;
    while (tpl.content.firstChild) parent.insertBefore(tpl.content.firstChild, el);
    parent.removeChild(el);
  }
  /* 整行锁（规则书物品表）：.m-gate 都解开了 → 把 <tr class="is-locked"> 的标记去掉 */
  var lockedRows = document.querySelectorAll('tr.is-locked');
  for (var r = 0; r < lockedRows.length; r++) {
    if (!lockedRows[r].querySelector('.m-gate')) lockedRows[r].classList.remove('is-locked');
  }
  /*
   * 词条锁：dt 是名字（原文就在 data-orig 里，转义过无所谓），dd 的原文藏在
   * 它自己的 <template> 里（富文本 HTML 不太适合放进属性）。解锁时 dt 换回
   * 名字、dd 把 template 里的子节点搬回来，然后去掉 m-locked。
   */
  var terms = document.querySelectorAll('dt.m-locked[data-gate], dd.m-locked[data-gate]');
  for (var j = 0; j < terms.length; j++) {
    var tn = terms[j];
    if (!pass(tn.getAttribute('data-gate'))) continue;
    if (tn.tagName === 'DT') {
      tn.textContent = tn.getAttribute('data-orig') || '';
    } else {
      var tp = tn.querySelector('template');
      if (tp) {
        while (tn.firstChild) tn.removeChild(tn.firstChild);
        while (tp.content.firstChild) tn.appendChild(tp.content.firstChild);
      }
    }
    tn.classList.remove('m-locked');
    tn.removeAttribute('data-gate');
    tn.removeAttribute('data-orig');
  }
})();
</script>`;

/**
 * 规则书主题跟随（2026-12-20 作者）。
 *
 * 规则书是独立打开的静态页：没有游戏的 `<html data-ui>`，所以在这里自己读
 * 游戏「设置 → 浅色/深色」写进 localStorage 的同一个键 `warchess:ui`；
 * 值是 `modern` 就是深色，其它一律浅色（和游戏 `resolveUiMode` 同一口径）。
 * 再顺手监听 `storage` 事件——两个标签页同时开着，游戏里切主题，规则书也跟着变。
 */
const THEME_SCRIPT = `
<script>
(function () {
  var KEY = 'warchess:ui';
  function apply() {
    var mode = null;
    try { mode = window.localStorage.getItem(KEY); } catch (e) {}
    if (mode === 'modern') document.documentElement.setAttribute('data-ui', 'modern');
    else document.documentElement.removeAttribute('data-ui');
  }
  window.addEventListener('storage', function (e) { if (e.key === KEY) apply(); });
  window.addEventListener('focus', apply);
  apply();
})();
</script>`;

/**
 * 规则书「涂黑」的样式：一块实心黑方块，和正文行高对齐。
 * 不写任何字（不提示"通关哪一关解锁"），也不给 title。
 */
const GATE_CSS = `
  .m-black {
    display: inline-block;
    width: 0.92em;
    height: 0.92em;
    margin: 0 0.04em;
    vertical-align: -0.12em;
    background: #141414;
    border-radius: 2px;
  }
  .m-term-gate { display: contents; }
`;

/** 一册书的完整 HTML。页脚带文件名，翻到打印版也知道自己在看哪本 */
function page(b: Book): string {
  // 没有一颗机制引用的册子（季节与气候、小型合订本）不必背这 2.5KB 脚本
  const needTip = b.body.includes('class="ref"');
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<!--
  2026-11-11 补：以前这里没有 viewport，手机上打开规则书整页按 980px 渲染再缩小 ——
  文字小到读不了，十二列的兵种表挤成一团，"数据和顶上的分类对不上"有一大半是它。
  顺带让 @media (max-width: 860px) 在真机上第一次真正生效（原来视口按 980 算，永远不触发）。
-->
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${b.title}</title>
<style>${MANUAL_CSS}</style>${b.gated ? `<style>${GATE_CSS}</style>` : ''}${THEME_SCRIPT}
</head>
<body>
<div class="layout">
  <nav>
    <div class="nav-title">目录</div>
    ${b.nav}
  </nav>

  <main>
    <header class="page-head">
      <h1>${b.title}</h1>
      <p>${b.subtitle}</p>
    </header>

${b.body}
    <footer>
      ${b.title} · 由 build-manual.ts 生成，数值直接取自配置，改完请重跑 <code>npm run manual</code>。
    </footer>
  </main>
</div>${b.gated ? GATE_SCRIPT : ''}${needTip ? TIP_SCRIPT : ''}
</body>
</html>
`;
}

/* ---------------------------------------------------------------------------
 * 第一册：核心规则。
 * --------------------------------------------------------------------------- */

const CORE_NAV = `
    <a href="#goal">1. 目标</a>
    <a href="#flow">2. 回合流程</a>
    <a href="#terrain">3. 地形</a>
    <a href="#units">4. 单位总览</a>
    <a href="#move">5. 移动</a>
    <a href="#combat">6. 战斗</a>
    <a href="#siege">7. 攻城</a>
    <a href="#economy">8. 经济</a>
    <a href="#produce">9. 生产</a>
    <a href="#build">10. 建造</a>
    <a href="#era">11. 时代</a>
    <a href="#fog">12. 战争迷雾</a>
    <a href="#ability">13. 特殊能力</a>
    <a href="#roster">14. 兵种全表</a>
    <a href="#engine">15. 引擎与兼容</a>
    <a href="#ai">16. AI 托管与观战</a>
    <a href="#commander">17. 指挥官模式</a>
    <a href="#online">18. 联机与云存档</a>
    <a href="#ops">19. 认输 · 撤回 · 拆除 · 提示音</a>
    <a href="#god">20. 上帝模式（沙盒）</a>
    <a href="#items">21. 物品表</a>
    <a href="#terms">22. 机制词条</a>
  `;

const CORE_BODY_MAIN = `    <section id="goal">
      <h2><span class="sec-num">01</span>目标</h2>
      <p>干掉对方的抵抗能力。判定条件是两条，满足任意一条就输：</p>
      <div class="formula">
        ① <b>城市全部易主</b> → 立刻判负<br />
        ② 单位全灭 <span class="c">且</span> 金币不够造最便宜的兵 → 判负
      </div>
      <p><b>城就是根。</b>没有城市，你就产不了兵、升不了级、也断了一切收入来源——手上有多少兵都只是拖延，
        所以"丢光所有城市"直接判负，不再看你还剩几个兵。反过来，兵打光了但城还在、钱还够，你就还能再造。</p>
      <p>这一条让"绕过去偷家"变成了真正的战术：只要把对方两座城都端掉，他前线那支满编部队立刻作废。</p>
      <div class="callout">
        <b>注意时代差距。</b>伤害允许为 0，所以低两个以上时代的部队打高级装甲就是打不动。落后方唯一的翻盘路径是赶紧升级自己的城市，而不是堆兵。
      </div>
    </section>

    <section id="flow">
      <h2><span class="sec-num">02</span>回合流程</h2>
      <ol>
        <li><b>反应射击</b>：敌人踏进射程的那一刻就打，不是等回合末补一炮。打出去的发数从这座建筑
          本回合的攻击次数里扣，和你自己点开火<b>共用同一份</b>——一回合总共还是那么几发，
          变的只是时机：从"挨完打才还手"变成"进门就打"。先打刚进来的那个，它倒了还有余弹就转火。</li>
        <li><b>你的回合开始</b>，结算收入：每座城按自己的时代贡献 + 每个经济单位按所在地形产出。没有城就没有收入。</li>
        <li>你的单位恢复行动力，移动力和攻击次数取决于兵种与当前状态。</li>
        <li>你行动：移动、攻击、攻城、建造、在城市生产、升级城市。</li>
        <li>点「结束回合」，把回合交给对方。</li>
      </ol>
      <p>热座模式下会弹出交接遮罩。人机模式下，轮到电脑席位时会自动行动。</p>
      <h3>从大军里找到能救城的兵</h3>
      <p>点「待命」或按 Tab 定位下一名，Shift + Tab 返回上一名。待命数包含还有移动力、攻击次数或可重建的部队，跳过建筑、施工中和本轮留守的单位。多张地图共用这份名单。</p>
      <ul>
        <li>点待命旁的<b>筛选</b>。选择<b>有目标</b>会直接定位能对眼前的敌军或城池出手的兵。「攻击未用」只说明次数还在。</li>
        <li><b>可救城</b>优先找能重建或还击的兵，也包括本回合能移步攻击或进城驻防的部队。路线按当前视野估算，途中可能遭遇伏兵。筛选只定位，走哪一步由你决定。</li>
        <li>选中单位点<b>本轮留守</b>，它仍能手动行动。受击或附近发现新敌军会重新提醒。选「留守」可找回或全部解除。换回合和读档会清掉本机标记。</li>
      </ul>
      <h3>接着上次的战役</h3>
      <p>有可见战况时，首页「继续」和存档槽会显示上一轮的一件大事。打开战役复盘，点进度条下的首次升级、攻城、失城或重建可回到该步。点「上一步」查看行动前的局面。</p>
    </section>

    <section id="terrain">
      <h2><span class="sec-num">03</span>地形</h2>
      <p>地形全图可见，不受迷雾影响——战场地图本来就该是已知信息。迷雾只遮对方单位。</p>
      ${terrainTable()}
      <p>点击棋盘上任何一块空地，右侧面板会显示这块地的消耗、防御加成，以及"适合布置哪些单位"（从兵种表里现查）。</p>

      <h3>水、桥与船</h3>
      <p>水和桥不是装饰，它们决定"能不能过去"：</p>
      <ul>
        <li><b>水域</b>陆军进不去，但<b>能养活一支舰队</b>。水军在水上一格一步，机动性其实比陆军好；它的短板是上不了岸、也进不了城。</li>
        <li><b>桥</b>可架在水面或沼泽上。完工后成为中立桥面，各方陆军均可双向通行。</li>
        <li>桥上<b>能穿过，也能停</b>：桥在那一格上，人站在桥面。守桥、堵口、走到一半换气都靠这条——一格宽的桥不是"只能穿过去的门"，而是"只站得下一个人"的窄路。</li>
        <li>桥<b>不挡水路</b>：船从桥底下过，和走在河上一样。想把一条河彻底封死，得靠岸上的兵，不能靠桥。</li>
        <li>对局中修建的桥有耐久（木桥 ${UNIT_TYPES.bridge.maxHp}）。攻击会降低耐久，归零后桥面坍塌。桥上的单位按河床地形结算。地图自带桥可被关卡事件冲毁。</li>
        <li>桥只能架在<b>至少一侧是陆地</b>的水面或沼泽上——一片汪洋上架不了桥。沼泽本来就能踩着走（移动力 2），架桥是为了让全军的补给线快一步。</li>
      </ul>
      <h3>渡船：让人过水</h3>
      <ul>
        <li>渡船是水军里的运输船：<b>攻击力 0</b>，唯一的用处是把陆军运过水面。</li>
        <li>装载：选中渡船 → 点「装载」→ 点一个<b>贴着船</b>的己方陆军。上船的单位从棋盘上消失，占掉它这一回合。</li>
        <li>卸载：选中渡船 → 点「卸载」→ 点船边一格空地。下船的单位一般这一回合<b>不能再动也不能再打</b>——不然运输船就成了隔河空投。</li>
        <li><b>加强渡船</b>：下船那一刻还没行动过的兵，可以照常行动一次（装船前的移动不算）。同一个兵一回合只免一次，换一条船也不行；攻击次数与移动力不会被额外放大。</li>
        <li>一次装卸会花掉渡船的 <code>acted</code>，所以<b>每回合只能装卸一次</b>；但它装完仍然可以开走。</li>
        <li><b>船沉了，舱里的人一起没。</b>载着人往炮口上冲是最贵的失误。</li>
        <li>和桥的分工：桥是永久的、双向的、便宜的；渡船是机动的、一次只送两三个，而且会被击沉。桥断了以后，渡船就是唯一的办法。</li>
      </ul>
      <div class="callout">
        桥之所以是"谁都能过"，是因为它站在一条公开的规则上：<b>地形可通行 = 谁都能走</b>。
        上一版把桥做成"只有本方部队能过"，本质上是给一方开了一条专属通道——战场上没有这种东西。
        现在桥只是一块能走的地：谁造的都不重要，你的兵能站上去，对面的兵也能站上去。
      </div>

      <h3>地貌与地图生成</h3>
      <p>每局地图由种子生成，开局时可以选地貌风格和对称方式：</p>
      <table>
        <thead><tr><th>地貌</th><th>长什么样</th><th>打起来是什么感觉</th></tr></thead>
        <tbody>
          <tr><td class="name">横河</td><td>东西向的河横在两军之间，2~3 格宽，2~3 处渡口，还会鼓出几片"汪洋"</td><td>要选在哪个渡口发力；分兵容易被各个击破，也可以造桥自己开一条口子</td></tr>
          <tr><td class="name">纵河</td><td>南北向贯通全图，同样有汪洋和渡口</td><td>沿河岸拉扯，渡口就是战场</td></tr>
          <tr><td class="name">山岭</td><td>连片高山 + 山脚丘陵，只有隘口能过</td><td>隘口是唯一的绞肉机，丘陵是攻方的掩护</td></tr>
          <tr><td class="name">开阔</td><td>没有天险，只有零散的林子和丘陵</td><td>纯拼兵力与走位，没有可以赖的地形</td></tr>
        </tbody>
      </table>
      <p><b>三人 / 四人图用的是同一套地貌，形状按人数变。</b>四家图按 90° 旋转对称排城，
      一条直线河在这里只能把棋盘切成"两对"——同岸的两家不用过河、隔岸的才要，那是位置不平等。
      所以河长成<b>十字</b>：每家守一个象限，去见谁都得过水。三家图按 120° 等分，
      任何直线都会切成 1 对 2，所以河沿着三家分界线长成 <b>Y 形</b>，每家左右各一条。
      横河 / 纵河在多人图上的区别落在"过河难不难"：横河河窄、渡口宽，纵河河宽、渡口窄还带一片中心湖。
      山岭同样按这个骨架长：中间山脊、两侧山脚，隘口处降成丘陵。</p>
      <p>扩展带来的地貌（高原 / 峡谷 / 沼泽 / 群岛 / 大川）<b>三人和四人图也能用</b>，
      但要知道代价：那几套生成器是为"两家 + 点对称"写的，落到多家图上时按
      "离哪座城最近"临时分成 A/B 两半来跑，所以等高线<b>不保证逐家对称</b>——
      山心落在谁那边由种子决定。多人局的定位是"一起玩一局有意思的图"，
      这一点是有意接受的；要严格配平就选本体那四种。</p>
      <p><b>双城市开局（三家 / 四家可选）</b>：每家开局两座城。丢一座不算出局，
      两座都丢才出局；两座城<b>不保证陆路连通</b>——要连就自己修桥。</p>
      <ul>
        <li><b>三家</b>：城摆在外圈八个格点上（四角 + 四边中点），按顺序每家取相邻两点，
        同一家的两座城互为犄角、各自朝外，<b>中间那片才是主战场</b>。</li>
        <li><b>四家</b>：整张图切成<b>田字四区</b>，每家认领一个象限，两座基地在<b>自家那块地里随机生成</b>。
        基地不会贴边（离区域边界至少留一格），两座城之间至少留两格空档，不会撞在一起。
        每个象限各抽各的，所以四家图的双城布局<b>逐局都不同</b>；抽出的一对总是"区内最分得开"的，
        于是一家一城靠自家外角、一城靠近地图中央——<b>后方稳固，前方就是十字路口</b>。</li>
      </ul>
      <p>两条硬约束对两种人数都成立：任意两座城之间至少隔「城本体 + 城郊各一格 + 两格过道」（四家的田字因为区域更紧凑，
      放宽到"城郊不相接"）；同一家的两座城连成的线段<b>互不交叉</b>——三家图靠"凸多边形上取相邻两点"
      （那条线就是多边形的边，边与边永不相交），四家图的连线全部落在各自的象限里，天生不可能跨区相交。
      四家的象限方案还带来一个好处：<b>每家背后都是自己的角，正前方才是邻居</b>，
      "谁挨着谁"由象限位置直接决定，不再靠抽签。棋盘三家至少要 16×16、四家要 20×20，不够会自动抬上去。</p>
      <p>还有另一条四人局专属的宽容：<b>地图不再为水面强行开凿通道</b>。
      水挡路可以造桥、可以飞，所以四条河臂上有几处渡口就够了；
      唯一的硬保证是"没有哪一家被山彻底封死"——桥架不过山，那才是真的走不出去。
      三家局仍然保证陆路走得通（三家等分，一家出不去这局就打不起来）。</p>
      <p>城市的摆法<b>单独抽签</b>，和河的走向无关：</p>
      <ul>
        <li><b>对峙</b>：双方各占同一条边的两角——隔着河对峙，正面冲突。</li>
        <li><b>对角</b>：双方各占一对对角——<b>河的两岸都有敌我</b>。你的北城和对方的北城可能在同侧，河不再是"敌我分界线"，而是穿过双方领土的水系。</li>
      </ul>
      <div class="callout">
        上一版是"横河就南北分家、纵河就东西分家"，于是纵河不过是把横河转了 90 度，四张图其实是两张图。
        现在布局和河各抽各的，四种组合都会出现——同样是纵河，也可能打着打着从"抢渡口"变成"守自己的河岸"。
      </div>
      <p>水域已经不再零散：河道 2~3 格宽起步并带拐弯，中段会鼓成 2~7 格宽的湖面；每座城边还有较高概率自带一小片水（那是港口，水军要靠它下水）。代价是有的图水占了近四成——那种图上，桥和船的价值会立刻凸显。</p>
      <p><b>城市间距也是随机的。</b>横向和纵向的"中间地带"各自抽签：小图上可能抽出两军隔 4 格贴脸的快棋，大图上可能抽出隔 14 格的长征局。间距直接决定第几回合接火——这比任何数值都更能改变一局的手感。</p>

      <h3>无渡口的河：必须架桥才能过</h3>
      <p>约四成的横河/纵河图会是<b>一处渡口都没有</b>的河：从地图这头连着那头，中间没有任何浅滩。</p>
      <ul>
        <li>这种河<b>只在"对峙"布局里出现</b>——也就是双方各占同一条边的两角、河真的横在两军中间。如果河只是穿过双方的领土（对角布局），它逼不出桥，也就没有意义。</li>
        <li>为了让桥铺得起，这种图的河宽被固定在 <b>2 格</b>，也不会有"汪洋"：一条 7 格宽的河要铺七座桥，那就不是障碍，是笑话。</li>
        <li>开局的战报会直接告诉你"这一局的河没有渡口"。这件事必须提前知道——你要为它准备的是十个回合的工程队和金币。</li>
        <li>一座桥 ${UNIT_TYPES.bridge.cost} 金，一次建一座，占掉工程队一整个回合。横渡 = 两座桥 = ${UNIT_TYPES.bridge.cost * 2} 金 + 两个回合；桥被打断就得重来。</li>
        <li><b>桥能接着往外递</b>：建造距离是 ${CONFIG.buildRange} 格，但沿着同一条直线上已经铺好的桥面，可以再往外接两节。工程队站在岸上就能把桥修到河心——不然三格以上的水面永远铺不通，人站不到第二段桥旁边。</li>
        <li>桥是双向的，所以你先架好的桥对方也能用。架桥之前先想清楚：这个桥头堡守不守得住。</li>
        <li><b>拆桥：远程能放箭，但一发放一半</b>。射程够就能朝桥开火（${CONFIG.bridgeRangedDamageRatio * 100}% 伤害），
          贴着桥头（相邻一格）打才是满伤——所以"隔着河拆桥"是个又慢又费的消耗动作，想把一座桥真的拆干净，还得把部队压到桥边。</li>
        <li>选中部队后，直接点可达的桥面即可上桥。攻击桥梁时按住 <b>Shift</b> 点桥面，触屏可先开启「强制攻击」。</li>
      </ul>
      <div class="callout">
        这才是"桥"真正变成主角的地方：在有渡口的图上桥是捷径，在无渡口的图上<b>桥是唯一的通路</b>，
        而破坏一座桥就等于断掉对方整条补给线。反过来，桥头也是最容易被守方集火的位置——
        桥一格宽，你在桥头挤不下第二个人。
      </div>
      <p>对称方式决定两侧地形是否一样：</p>
      <ul>
        <li><b>地势各异（默认）</b>：两侧的森林、丘陵、高山<b>数量相同</b>，但<b>位置不同</b>。你熟悉的地形在对面可能是另一副样子。</li>
        <li><b>完全镜像</b>：严格点对称，最公平，也最可预测。适合认真分胜负。</li>
      </ul>
      <div class="callout">
        生成器有一条硬保证：<b>四座城之间一定连得通</b>。算法会从一座城出发算代价最高的路径，遇到绕不过去的河就架渡口、遇到山就开隘口——所以不会出现"打不起来"的废图。
      </div>
      <p>想自己看一眼生成结果：<code>npm run map</code> 会把若干张图打成 ASCII。</p>
    </section>

    <section id="units">
      <h2><span class="sec-num">04</span>单位总览</h2>
      <p>全表分四类。完整数值见 <a href="#roster">第 14 节</a>。</p>
      <dl class="kv">
        <dt>战斗单位</dt><dd>打仗的。每回合能移动一次、攻击一次。</dd>
        <dt>经济单位</dt><dd>站在合适地形上产出金币（农民在平原、伐木工在森林）。很脆，需要保护。</dd>
        <dt>建造单位</dt><dd>自己不产金，但能盖建筑。建造会占掉整个回合。</dd>
        <dt>建筑</dt><dd>移动力 0，不可移动。军事建筑会反应射击（敌人踏进射程即打），经济建筑按地形产金，桥把水面变成可通行的桥面，军营则是能推到前线的产兵点。</dd>
        <dt>水军</dt><dd>只能在水面上行动（一格一步），从<b>临水城市</b>或<b>临水军营</b>边上的空水面下水。上不了岸，也进不了城；桥底下能过。</dd>
        <dt>运输船</dt><dd>渡船不打架，但它能把贴身的陆军装进货舱（容量 ${UNIT_TYPES.ferry?.carry?.hold?.max ?? 2}）运过水面。这是没有桥的时候唯一的过河方式，也是所有运输单位的通例：船沉了，舱里的人一起没。</dd>
      </dl>
      <div class="callout">
        <b>开局部队只给时代 1 的战斗单位</b>，外加两个经济单位（摆在城外）。高级兵、建造者、建筑都要自己想办法弄出来。
      </div>
    </section>

    <section id="move">
      <h2><span class="sec-num">05</span>移动</h2>
      <ul>
        <li>只能走<b>上下左右四方向</b>，斜向不行。这样地形和走位才有意义。</li>
        <li>每格消耗由地形决定（见第 3 节），累计不能超过单位的移动力。</li>
        <li><b>敌军挡路</b>：既不能进入，也不能穿过。</li>
        <li><b>友军可以穿过，但不能停在上面。</b></li>
        <li><b>建筑例外：站在上面是允许的。</b>桥、箭塔、军营、磨坊这类设施占着一格却永远空着，
          只会让布阵时莫名其妙地缺一个洞——所以它们可以站人：塔上有梯子、军营有营门、桥面本来就是路。
          <b>墙、栅栏、拒马、铁丝网不行</b>：它们的全部作用就是让这一格不存在，能站等于把它删了。</li>
        <li><b>对方的设施不能站</b>（桥除外，桥是双向的）：那一格还被它占着，得先打掉。</li>
        <li><b>三层同格。</b>水下、地面（含水面舰船）、空中分别占格。连点可切换选中，多个敌人可打时按层选目标。
          潜艇可以穿过水面舰船或停在船下，同格敌舰能发现它。潜艇的“对地”武器不能攻击或反击空中目标。</li>
        <li>
          空中单位（兵种表里写 <code>layer: air</code>）和地面<b>互不占格</b>——它能停在敌人头顶，
          敌人也能从它脚下走过。<b>地面主动对空和反击时距离 +1</b>。
          射程 1 的步兵能打同格上空的敌人，打不到相邻格的空中目标。飞行单位还能掠水、在森林丘陵只花 1 步。
          另有一种<b>「掠空」</b>：它并不离开地面层，只是能掠过水面（同样能停在水上）、
          森林丘陵按 1 步算——别把它和飞行搞混，两者的差别是"离不离开地面这一层"。</li>
        <li><b>对方城市格不可通行</b>，必须先把耐久打空。</li>
        <li>地面部队可进驻己方城市，驻军享受城市的 +3 护甲。</li>
      </ul>
      <p>选中单位后，棋盘上有四层提示：</p>
      <ul>
        <li><b>蓝色</b>：可移动范围</li>
        <li><b>淡红斜纹</b>：移动之后能打到的范围（还没移动时才显示）</li>
        <li><b>实红框</b>：现在就能打的目标</li>
        <li><b>橙色</b>：建造选址（建造模式下）</li>
      </ul>
      <div class="callout">
        移动过的单位只剩原地开火那一圈，不会再画一大片。<b>威胁范围会随状态变化</b>，看红区之前先看这个单位还有没有移动力。
      </div>
      <h3>机动与视野的整体下调</h3>
      <p>所有单位的<b>移动力和视野各削了一档</b>（视野最低 2 格）：</p>
      <ul>
        <li>移动力 <b>5 → 4</b>（斥候、骠骑兵、装甲车、炮艇），<b>4 → 3</b>（骑士、坦克、牧民、舢板），<b>3 → 2</b>（民兵、弓手、农民、奴隶……）。</li>
        <li>移动力 <b>2 的单位不再下调</b>。这不是手软：森林和丘陵的进入消耗是 2，再削一档就是"永远进不了林子"，整套地形系统会当场失效。</li>
        <li>视野全部 <b>−1</b>，下限 2。斥候仍是眼睛最好的单位，但"一眼看穿对面半场"结束了。</li>
        <li><b>射程没有跟着削</b>，反而要盯住"射程 − 移速"这个差值：移速降了，远程本来就该占更多便宜。
          现在的刻度分两档：移速 1~2 的单位，射程必须 ≥ 移速 + 1（弓手 2 移 3 射、长弓 2 移 4 射、机枪 1 移 3 射）；
          移速 3 以上的重甲单位，射程至少 3 格才算远程（坦克 3 移 3 射、装甲车 4 移 3 射）。
          另外还有一档射程 2 的"长兵器"（戟兵、长枪兵那一路）：比近战多一格，但不要求压过移速。
          这两条线都有测试盯着，防止以后调数值时又把它缩回去。</li>
      </ul>
      <p>后果是全图<b>有效宽度变大</b>：以前三个回合能从家门口顶到对面城下，现在要走五六个回合，而且中间大概率隔着一道非过不可的水。</p>
    </section>

    <section id="combat">
      <h2><span class="sec-num">06</span>战斗</h2>
      <div class="formula">
        伤害 = 攻击 + 攻击方光环 − （护甲 + 防守方光环 + 地形加成）<br />
        <span class="c">然后过一遍扩展钩子，最低 0，取整</span>
      </div>
      <p>纯减法，没有随机、没有暴击。玩家能当场心算出来。</p>
      <h3>修正项</h3>
      <ul>
        <li><b>破甲</b>：防守方护甲（含地形和光环）先砍半再参与计算。</li>
        <li><b>盾墙</b>：防守方本回合没移动过时，最终伤害降低 20%（至少 −3）。</li>
        <li><b>光环</b>：2 格内友军提供攻击 +6 且额外 +15%（指挥）或护甲 +2（守护）。不递归。</li>
      </ul>
      <h3>反击</h3>
      <div class="formula">
        反击伤害 = 伤害 × ${CONFIG.counterAttackRatio}<br />
        <span class="c">条件：目标存活 且 攻击者在其射程内 且 攻击方没有${ref('ab-first-strike', '先手')}能力</span>
      </div>
      <p>所以远程站在射程外输出可以完全不吃反击；近战互殴时双方都掉血。</p>
      <h3>溅射</h3>
      <ul>
        <li><b>溅射（splash）</b>：主目标周围 <b>N 格内</b>（曼哈顿距离，不含斜角）的敌人各吃 <b>默认 ${Math.round(CONFIG.splashRatio * 100)}%</b> 伤害。
          半径按兵种不同：臼炮 / 炮台是 1 格（主目标上下左右四格），火炮是 2 格。战报里会写"溅射了谁"。
          <b>只打敌人，不打自己人</b>——打的是阵型，不是一个人。
          溅射范围盖到的<b>敌方城市</b>也一样吃半伤：城墙掉耐久（同比例），和打单位同一份格子表。</li>
        <li><b>半径和比例都不是写死的</b>：扩展可以改半径（修真按境界，境界不够就是 0 格，
          四舍五入到"每 4 级多一格"），单位自己带 <code>custom.splashRatio</code> 时按它自己的比例结算。
          所以选中单位时侧栏显示的那一行才是准的，别拿兵种表里的数字去推算。</li>
        <li>兵种表里「溅射」是一列基础属性（和攻、甲、移、射并排）：写的是溅射半径，没有就是「—」；
          溅射比例按上面的默认值算。</li>
        <li>${ref('ab-siege-master', '破城')}（攻城伤害 ×1.5）现在给到了整条炮线：臼炮、火炮、坦克、战列舰。高时代的城又厚又能回血，
          没有破城的攻城单位在城墙下只是刮痧。海上的攻城活归「浅水重炮舰」（岸轰），铁甲舰只管正面。</li>
        <li>反击永远是一次正常攻击：不打折、不溅射。</li>
      </ul>
      <div class="callout">
        溅射是一次打一片，<b>散开阵型</b>才划算。
      </div>

      <h3>为什么允许 0 伤害</h3>
      <p>攻击力低于护甲时就是 0。这是刻意的：差四个时代的民兵打坦克，本来就该打不动。战报会写「穿不透护甲」。</p>
      <div class="callout">
        <b>调数值时的铁律：</b>护甲每 +1 不是"+1 防御"，而是直接砍掉一点伤害。基数是 8~14 的伤害，护甲 +3 就减了 30%。所以跨时代成长主要放在攻击和血量上，护甲要克制地涨。
      </div>

      <h3>战况烈度：上一回合哪里打得最狠</h3>
      <p>轮到你的时候，棋盘上会浮出红格——那是<b>上一个敌方回合里，对面打过的地方</b>：
        被攻击的单位脚下，以及被溅射波及的每一格。它回答的是"刚才对面打了哪"，
        不是"对面能打到哪"。</p>
      <ul>
        <li><b>挨了几下就记几次</b>：溅射打到三个人算三次（三个格子各记一笔），
          攻击次数多的兵连打同一格三下，那一格就是三次。</li>
        <li><b>闪得越快，那里打得越凶</b>：三下比一下急，五下以上按最快档走。
          扫一眼棋盘就知道该往哪儿补人。</li>
        <li><b>你一出走就收起来</b>：这是"上回合的答卷"，看一眼就该让位。
          这一回合你走第一步之后，红格全部消失——想看就趁现在。</li>
        <li><b>开火那一瞬会闪一下</b>：不管是你打出去的还是对面打过来的，命中的那几格
          （含溅射范围）都会以同样的红格闪一次。它只是"刚刚这一下落在哪"的即时反馈，
          不到一秒就散，不计入上面那份复盘——所以不会和"上回合挨打"的红格混在一起。</li>
        <li><b>看见才闪</b>：视野外的格子不会有红格。看不见的地方不该告诉你"那边刚打过仗"。</li>
        <li><b>每回合自动换一批</b>：新的敌方回合打完，表就换成新的；对面没打你，它就是空的。</li>
        <li>只算<b>对面主动打出来的</b>：反击（你打过去被还手）、建筑的反应射击、
          中毒灼烧这类持续掉血、天气扣血都不计入——混进来会让"哪里被打得最狠"失真。</li>
      </ul>
      <div class="callout">
        用法：红格是"上一次的答卷"，不是"下一次的预言"。顺着它复盘——
        被打穿的那一格要么补兵、要么放弃、要么先解决掉打它的那门炮。
      </div>
    </section>

    <section id="siege">
      <h2><span class="sec-num">07</span>攻城</h2>
      <div class="formula">
        攻城伤害 = 攻击 − 城市护甲 <span class="c">（有${ref('ab-siege-master', '破城')}能力则 ×1.5）</span><br />
        <span class="c">城市不会反击。最低 0。</span>
      </div>
      <ul>
        <li>城市初始耐久 ${ERA1_HP}，随时代提升（见第 11 节）。</li>
        <li>城市耐久归零后变成<b>中立废墟</b>，暂停产出、产兵和恢复耐久。原主还有能入驻的部队时，可以争取重建最后一座城。</li>
        <li>双人标准战役可在「战役规则」中选择<b>战役2.0</b>。城市按正常时代收入产金，争夺河岸可以提高经济单位和经济建筑的收益。</li>
        <li>陆军按普通寻路规则进出废墟。城址内没有敌军时，用入驻部队点击<b>重建</b>，支付城市耐久上限 × 2.5 金，即可恢复归属和原时代。经典规则恢复上限的 ${Math.round(CITY.captureHpRatio * 100)}%，向上取整。战役2.0中，城破前的原主重建时恢复 ${Math.round(CITY.fortifiedRebuildHpRatio * 100)}%，其他人接管和重建费用不变。</li>
        <li><b>刚接管的城当回合产不了兵</b>，要等下一回合恢复。否则打下一座城就等于顺手补了一支部队，攻城反而成了补员。</li>
        <li><b>城破不等于守军死</b>：城里的守军会被逐出城外（能站哪站哪），四邻全被围死时原地留在废墟里，<b>但不会随城陷落</b>。建筑则一起损失。</li>
        <li>攻陷后<b>时代等级会一起接收</b>——抢下一座时代 III 的城，你立刻就有它的产能。</li>
      </ul>
      <p>城市 2×2 共四格，所以"驻军还是修工事"是个真实的取舍：城里站满就放不下建筑。</p>
      <h3>驻军休整：守城是有回报的</h3>
      <div class="formula">
        回血 = ${CONFIG.cityRegen} + (驻军数 − 1) × ${CONFIG.cityRegenPerExtra}，上限 ${CONFIG.cityRegenCap} / 回合<br />
        <span class="c">条件：城内有驻军，而且城墙外一圈没有对方单位</span>
      </div>
      <ul>
        <li>回血在<b>自己回合开始时</b>结算，和收入一起。</li>
        <li><b>没有驻军就不回血。</b>刚打下来的城如果一个人都不留，它就一直是残血——这才是"占领"该有的样子。</li>
        <li><b>被围城就不回血。</b>对方单位贴在城墙外一圈（含斜角），城就没法休整。想拆掉一座城，先把它围起来；反过来，想守住一座城，就得把贴脸的散兵清掉。</li>
        <li>上限 ${CONFIG.cityRegenCap}：城可以守住，但不会变成打不动的铁王八。</li>
      </ul>
      <div class="callout">
        这条规则是冲着"刚被攻陷的城太脆"去的：按经典规则重建时耐久只恢复到上限的 ${Math.round(CITY.captureHpRatio * 100)}%，
        如果不再回血，对面留一个小队就能第二轮摘回去，等于白打。
        现在只要派驻军、清掉贴脸的敌人，它每回合自己往回爬。
      </div>
    </section>

    <section id="economy">
      <h2><span class="sec-num">08</span>经济</h2>
      <div class="formula">
        每回合收入 = Σ 每座城市按自己的时代贡献<br />
        &nbsp;&nbsp;+ Σ 每个经济单位 / 经济建筑按所在地形产出<br />
        &nbsp;&nbsp;+ 临水加成（经典规则每个产金单位额外 ${CONFIG.riverTradeBonus} 金，战役2.0 临水产金翻倍）<br />
        <span class="c">再过一个扩展钩子，最后取整</span>
      </div>
      <p>经济单位的产出看它<b>站在哪儿</b>：农民在平原最赚、牧民在丘陵最赚、伐木工在森林最赚、工程师在城里最赚。城里对农民几乎是零产出，所以人必须撒到野外去。</p>
      <p><b>战役2.0</b> 中，经济单位的基础产金按 ${CAMPAIGN_ECONOMY_PERCENT}% 向下取整，有产出时最低 1 金。经济建筑的基础产金不变。临水时，两者的产金都翻倍。例如原产 20 金的经济单位平时产 15 金，临水产 30 金。</p>
      <p>相邻浅流、深水或桥梁也算临水。多面临水只加成一次，原本不产金的格子仍然不产金。</p>
      <div class="callout">
        经济单位很脆（护甲 1~4，血 16~30）。它创造了一个新玩法：<b>你的后方开始有必须保护的东西</b>，推进时得留人看家。
      </div>

      <h3>时代升级为什么这么贵</h3>
      <div class="formula">
        升级费用：${ERAS.filter((e) => e.level <= BASE_MAX_ERA)
          .slice(1)
          .map((e) => `${esc(e.name)} ${e.upgradeCost}`)
          .join(' · ')}<br />
        <span class="c">开局 ${CONFIG.startGold} 金起步，先结一次收入后手上有两百出头</span>
      </div>
      <p>升级一次性给你三样东西：<b>更好的兵、更硬的城市、更高的城市收入</b>。三样叠在一起就是滚雪球——
        先手方只要能在第一回合升级，第二回合就能用长弓和骑士去打民兵，经济差还会自己越滚越大。</p>
      <ul>
        <li>所以第一道闸是<b>开局差一点买不起</b>：开局先结一次第一回合收入，手上有两百出头，
          离 ${ERAS[1]?.upgradeCost ?? 0} 金刚好差一点——逼你先走一两个回合的积累，而不是第一回合就把科技点上去。</li>
        <li>第二道闸是<b>升级会掏空你的兵</b>：升级那一回合你几乎造不出任何东西，等于把一整个回合押在"以后"。</li>
        <li>第三道闸是<b>收益不再指数增长</b>：城市收入从 30 → ${ERAS[4]?.cityIncome ?? 56}，涨得比造价慢得多。所以越到后面，升级越像"解锁更强的兵"，而不是"印钞"。</li>
      </ul>
      <div class="callout">
        想调整节奏就看两个数：<code>ERAS[].upgradeCost</code>（越贵越慢）和 <code>ERAS[].cityIncome</code>（越低越穷）。
        改这个表之后记得同步 <code>CONFIG.startGold</code>——"开局买不起"是刻意的设计，不是巧合。
      </div>
    </section>

    <section id="produce">
      <h2><span class="sec-num">09</span>生产</h2>
      <ul>
        <li>只能在<b>自己的城市格</b>里产兵，而且那一格必须是空的。</li>
        <li>城市能造<b>当前时代及更早的全部兵种</b>，只有上界：<b>还没解锁的时代造不了</b>（<code>def.era &gt; 城市时代</code> 直接拒绝，面板里也不会列出来）。</li>
        <li><b>旧兵不会因为升城而消失</b>：第五代的城市照样能造民兵、长枪兵。城市升级只是"多出选项"，不该让已经会造的东西反而造不出来——这条对所有模式（单机 / 联机 / 指挥官 / 选卡）一个口径。</li>
        <li>旧兵怎么找：生产列表顶上有<b>扩展包</b>与<b>时代</b>两排筛选，加上搜索框。它们只决定"看得到什么"，不改变"能买什么"。产兵建筑按自己的档位算，规则见下面那几条。</li>
        <li>建筑不在城市生产列表里，得由建造单位去盖（见第 10 节）。</li>
        <li>新兵<b>当回合不能行动</b>，否则等于凭空多一次攻击。</li>
        <li><b>水军要临水</b>：城市旁边必须有一格空水面，船就下在那儿。内陆城市造不了船。</li>
        <li><b>军营</b>是第二个产兵点：兵从营门四邻的空地出来，但它<b>按自己的档位出兵</b>——一档营只出一代兵，想要新兵就再扎一座新营。它不升级、也不看后方城市，城全丢了照样能补兵。</li>
        <li><b>军营必须扎在水边</b>：脚下要是平地或丘陵，四邻还要有一格水面（桥面也算，桥下就是河）。粮秣、饮水、船运都得靠水，这条同时给了水军存在的理由——补给点必然在水上，也就必然会被船盯上。</li>
        <li>军营分五档，跟着建造单位的时代解锁：<b>军营（青铜）→ 寨垒（铁器）→ 堡寨（火器）→ 兵站（蒸汽）→ 前进基地（机械化）</b>。越高档耐久越高、哨兵火力越强，能出的兵也越新——档位就是它的时代。第六档<b>联合作战中心</b>在扩展「信息化」里，和这一代的其他建筑一样是那个包带进来的。</li>
        <li><b>兵种多了有搜索框</b>：一屏超过 6 种兵时，生产列表顶上会出现一个输入框，敲名字、代号、职能（战斗 / 经济 / 建造）、
          时代或<b>扩展包名</b>都能过滤，多个词按"且"算（"奇想 弓"）。它只过滤列表，不改变能买什么。</li>
        <li><b>带徽标的就是扩展兵</b>：名字旁边那个小圆标写着它来自哪个包。原版兵不挂——
          不然一屏四十行，一半带标就成了噪音。</li>
        <li><b>没有产兵上限</b>。钱、格子、每回合那几次行动本身就是约束，堆兵的自然代价比一条全局上限更有说服力。<b>建筑也不占编制</b>——它是工地不是部队。（只有 AI 给自己设了 ${CONFIG.maxUnits} 的上限，免得它把钱全换成兵、后方一座城都不修。）</li>
      </ul>
    </section>

    <section id="build">
      <h2><span class="sec-num">10</span>建造</h2>
      <p>建筑不是凭空出现的：得有一个<b>建造单位</b>走过去，花钱，把这一回合搭进去。</p>
      <ol>
        <li>选中 ${ref('builds', '建造单位')}，面板底部会出现「可建造」列表；
          鼠标停在兵种上就能先看它具体能盖哪几样，不必等造出来再点属性卡。</li>
        <li>点其中一项，棋盘上高亮出它周围 <b>${CONFIG.buildRange} 格</b>内的空地。</li>
        <li>点一块地，开工。</li>
      </ol>
      <ul>
        <li>建造消耗该单位<b>整个回合</b>（移动和攻击都没了）。</li>
        <li>建造者本身攻击力只有 4~5、血 20~30，派到前线修工事是真的有风险。</li>
        <li>军事建筑的<b>反应射击</b>与手动攻击使用同一套选敌规则。进入射程的敌人优先，击杀后转向最近的可攻击目标，同距离先打血少的。
          地面建筑对空多算 1 格距离。例如在平地上，射程 1 的军营够得着正上方的飞机，够不着相邻格上空的飞机。
          有攻击力也有射程，所以被单位攻击时会正常反击。军营同样有哨兵，贴到营门口会被敲一下。</li>
        <li><b>一回合总共只有那么几发</b>：反应射击和你手动开火共用这一份次数。所以你点过一炮之后，
          对面再冲进来时它只剩其余几发；反过来，你这一回合没点，它也不会"烂在手里"——
          敌人进来照样打，一直没人进来则在你的回合开始时补射射程里已经站着的敌人。</li>
        <li><b>军营只能扎在平原或丘陵上</b>（地形要求写在兵种数据里，不写死在代码里）。它是最便宜的"把补给点往前推"的办法：省掉新兵从后方跑到前线的那几个回合。</li>
        <li><b>建在自家城里要留出兵位</b>：如果这一格是这座城最后一个空位，界面会拒绝开工并说明原因。
          这一条是踩出来的——在只剩一格空地的城里盖座塔，城市的产兵格就变成 0，从此一兵不出，
          而界面上只有一句"没有可造的兵"。宁可不让建，也不让人莫名其妙地卡死自己。</li>
        <li><b>拆除</b>：选中自己的建筑或单位，面板底部有「拆除」。
          只有<b>完整无损</b>的才回收造价的 ${Math.round(
            CONFIG.disbandRefund * 100,
          )}%；<b>残血的一律不回收金币</b>——打剩的兵退回去还能换钱的话，
          撤退就变成理财了。建筑同理：塌了半边的塔拆掉也不退。
          本来也不给全额退：全额退款等于"造一个侦察兵看一眼、原地拆掉回本"，一条零成本的开图路线。</li>
      </ul>
    </section>

    <section id="era">
      <h2><span class="sec-num">11</span>时代</h2>
      <p>时代是<b>城市自己的属性</b>，不是全局科技。后方憋一座三级城、前线全是一级城，是完全合法的打法。</p>
      <table>
        <thead>
          <tr><th>时代</th><th>升级费</th><th>城市耐久</th><th>城市护甲</th><th>城市收入</th></tr>
        </thead>
        <tbody>
          ${ERAS.filter((e) => e.level <= BASE_MAX_ERA)
            .map(
              (e) =>
                `<tr><td class="name">${esc(e.name)}</td><td class="num">${e.upgradeCost === 0 ? '—' : e.upgradeCost}</td><td class="num">${e.cityMaxHp}</td><td class="num">${e.cityArmor}</td><td class="num">${e.cityIncome}</td></tr>`,
            )
            .join('')}
        </tbody>
      </table>
      <p>升级会同时提升耐久、护甲、收入，并解锁新兵种。升级用<b>增量</b>而非覆盖，所以扩展规则（比如「要塞」）给城市加的属性不会被升级抹掉。</p>
      <p><b>表里还有第六时代「信息化」（升级费 ${ERAS[5]?.upgradeCost ?? 1080}，城市耐久 ${ERAS[5]?.cityMaxHp ?? 96}，城市护甲 ${ERAS[5]?.cityArmor ?? 14}），但基础规则升不上去</b>：
        它的开关是扩展「信息化」——和原版每一代一样，那个包既开这一级科技，也带<b>这一代最基本的九个兵</b>
        （步兵班、坦克、榴弹炮、装甲侦察车、物流中心、工程兵、混凝土碉堡、产业园、联合作战中心），
        只勾它就能打完一整局。想再要这一代的专精兵（直升机、无人机、反坦克导弹、火箭炮、防空导弹……），
        另勾「现代战争」（它 <code>requires</code> 「信息化」，单独勾会整包不进场）。
        没开「信息化」时，升级按钮到第五时代就停了，提示会明确写出"没开「信息化」，科技线到机械化封顶"。</p>
      <h3>标准对局：时代和棋盘是配套的</h3>
      <table>
        <thead><tr><th>起始时代</th><th>棋盘</th><th>为什么这么配</th></tr></thead>
        <tbody>
          <tr><td class="name">青铜（默认）</td><td>12×12</td><td>兵走得慢、打得近，小图才能在十几回合里接上火</td></tr>
          <tr><td class="name">铁器</td><td>16×16</td><td>长弓和骑兵把战线拉开了一档</td></tr>
          <tr><td class="name">火器 / 蒸汽 / 机械化</td><td>20×20</td><td>射程 3~4 格、火炮能隔山打牛，图小了根本摆不开</td></tr>
          <tr><td class="name">现代（需「信息化」）</td><td>20×20</td><td>远程火箭炮与自行榴弹炮封顶 5 格、防空导弹要够得着直升机——再小就变成一开局就被隔河点名</td></tr>
          <tr><td class="name">长期局（手动选）</td><td>32×32</td><td>五级链条全开也不嫌挤；一格只有二十来像素，配合缩放看</td></tr>
          <tr><td class="name">自定义</td><td>4×4 ~ 64×64</td><td>任意边长，面板里直接填数字</td></tr>
        </tbody>
      </table>
      <p>边长<b>下限 4、上限 64</b>：4×4 是一边一座城的"街角斗殴"图（不画河也不画山脊，
        16 格里有 8 格是城），64×64 是 4096 格、必须配合缩放。越界的输入会被夹到边界上。</p>
      <p>在开局面板里点起始时代，棋盘尺寸会<b>自动</b>切到配套的那一档（当然你也可以手动改）。</p>
      <p><b>城市最小间距 = 棋盘最短边的 1/4</b>（12→3、16→4、20→5、32→8，格数为曼哈顿距离）：
        四座城随机撒点，但任意两座都不会比这更近。这条以前只是"尽力而为"，
        镜像图上经常撒出两城贴脸甚至重叠的图，现在改成硬约束——撒不出来就换一次重来，
        实在不行退回四个角的规整布局。</p>
      <h3>缩放</h3>
      <p>棋盘右下角有 <b>−／适应／＋</b> 三档：1× 是"整张图塞进屏幕"，最多能放到 3×。
        放大之后<b>按住地图直接拖</b>就能平移（鼠标和手指都行），也保留滚动条；拖动本身不算点击，
        松手不会顺带走一步棋。
        放大是<b>把每个格子真的画大</b>（不是把整块画布拉糊），所以字和血条一起变清楚；
        超出的部分用滚动看，缩放时会自动把视口挪到地图中间。</p>
      <p>为什么要它：32×32 的图"适应屏幕"之后一格约 20 像素，认得出棋子、看不清位置。
        这也正是大地图不能只靠"图更大"来做多线的原因——看得见全图和在某一处看得清，是两件事。</p>
      <p>开局时可以选起始时代（1~5；勾了「信息化」还能选第 6 时代）。越高，一局越短：</p>
      <ul>
        <li>青铜开局：完整五级链条，适合打整晚</li>
        <li>火器开局：跳过冷兵器，直接进入排队枪毙</li>
        <li>机械化开局：纯装甲对抗，二十分钟一局</li>
        <li>信息化开局（勾「信息化」）：榴弹炮与装甲侦察车，打的是视野和正面厚度，十来分钟一局</li>
        <li>现代 + 「现代战争」：再上一层专精兵，导弹、直升机、无人机，打的是射程差和克制</li>
      </ul>
    </section>

    <section id="fog">
      <h2><span class="sec-num">12</span>战争迷雾</h2>
      <ul>
        <li>地形始终可见，<b>只有对方单位受迷雾影响</b>。</li>
        <li>视野来源：己方单位的视野半径、己方城市周围 ${CONFIG.cityVision} 格。</li>
        <li>离开视野的敌人会留下<b>半透明幽灵</b>，标在最后已知位置。移动过或已阵亡你都无从确认——这正是它的乐趣。</li>
        <li><b>看得见才打得到</b>：攻击、攻城、<b>挨打后的反击</b>、<b>塔的反应射击</b>
          都要求目标在本方视野里。城虽然一直画在地图上（地形是公开的），
          但视野外的城墙砸不动；幽灵位置也不能当靶子。视野按"本方"算——旁边的友军或自己的城看见了，
          就有人替你报点，可以打。</li>
        <li><b>看得见那一格 ≠ 看得见那个兵</b>：带潜行、潜航、隐身的单位藏在林子、水下或云里时，
          格子亮着、人却不显形——所以既打不着它，挨了它打也反击不了。破法是贴到相邻格。
          反过来，它自己一出手就现形，那个敌方回合里它躲不了还手。</li>
        <li>地形会改视野：<b>森林、河谷、沼泽 −1，丘陵 +1</b>（见「地形高差」）。站进林子的弓手看得近一格，
          射程却没变——那多出来的一格就是打不着的，往下看"射程 / 视野"那一行。</li>
        <li>玩家视角恒等于当前行动方。人机对战时 AI 也只吃同一份过滤后的视图，不作弊。</li>
      </ul>
      <div class="callout">
        幽灵标记是「迷雾」和「长回合异步」交叉出来的刚需：你隔一天回到游戏，战场上你只记得"上次他在河边"，这个记忆必须被画出来。
      </div>
    </section>

    <section id="ability">
      <h2><span class="sec-num">13</span>特殊能力</h2>
      <p>数值决定"多强"，能力决定"怎么打"。每个能力都是纯标记 + 规则里的一段分支。</p>
      ${abilityTable()}
      <p>可以在兵种编辑器里给自定义兵种勾选任意组合。加一个新能力只需要两步：在能力的主人那里加一条定义（本体兵种写在 <code>abilities.ts</code>，扩展兵种写在扩展自己的文件里），再让兵种写上它的 id。<code>rules.ts</code> 不用改——它只负责在正确的时机问一句。</p>
    </section>


    <section id="roster">
      <h2><span class="sec-num">14</span>兵种全表</h2>
      <p>原版 ${Object.keys(UNIT_TYPES).length} 个兵种，按时代分组。「特性」列里的能力和产出都是由数据自动生成的，改了配置这里会跟着变。
        扩展包带来的兵在<b>扩展合册</b>里：奇想一本、时代兵备一本、海军一本、空军一本
        （点顶栏「规则书」会按这一局开了什么列出来）。
        第六时代「信息化」在基础规则里是空的，所以要开「信息化」这个包：它解锁这一级科技，
        并给出这一代最基本的九个兵；那 15 个专精兵在「时代军备」里，但要同时开「信息化」才进场。
        不勾「信息化」，这里只有五节。</p>
      ${eraSection()}
    </section>

    <section id="engine">
      <h2><span class="sec-num">15</span>引擎与兼容</h2>
      <h3>确定性</h3>
      <p>规则内核是纯函数 <code>(state, action) → state</code>，不碰 DOM、不发网络、不读系统时间、不用 <code>Math.random</code>。所有随机都从 <code>state.seed</code> 派生。所以：</p>
      <ul>
        <li>存档就是一个 JSON，每步自动落盘</li>
        <li>回放 = 把 action 列表重放一遍</li>
        <li>同一个种子永远生成同一张地图</li>
      </ul>
      <h3>存档自包含</h3>
      <p>对局的兵种表（<code>state.unitTypes</code>）完整存在存档里，所以你把对局发给别人，对方不需要装你的自定义兵种也能接着玩。</p>
      <h3>自定义兵种</h3>
      <p>内置兵种只读（那是平衡基准）。想改手感就复制一份，自定义的带 <code>c_</code> 前缀存在本机，不会污染内置表。可以导出 JSON 发给别人。</p>
      <h3>文件结构</h3>
      <table>
        <thead><tr><th>文件</th><th>职责</th></tr></thead>
        <tbody>
          <tr><td class="name">core/types.ts</td><td>全部类型；GameState 必须可 JSON 序列化</td></tr>
          <tr><td class="name">core/config.ts</td><td>时代、兵种、地形、经济数值</td></tr>
          <tr><td class="name">core/ability-hooks.ts</td><td>能力的钩子接口与时机（只定接口，不写实现）</td></tr>
          <tr><td class="name">core/abilities.ts</td><td>本体兵种的公共能力表</td></tr>
          <tr><td class="name">core/ability-registry.ts</td><td>核心表 + 各扩展贡献的能力，合并成一张查询表</td></tr>
          <tr><td class="name">core/expansions.ts</td><td>扩展规则与扩展兵种</td></tr>
          <tr><td class="name">core/rules.ts</td><td>唯一的状态迁移入口</td></tr>
          <tr><td class="name">core/mapgen.ts</td><td>分区地图生成器（地貌 / 对称 / 连通性）</td></tr>
          <tr><td class="name">core/fog.ts</td><td>视图过滤（迷雾）</td></tr>
          <tr><td class="name">core/ai.ts</td><td>启发式 AI</td></tr>
          <tr><td class="name">core/customUnits.ts</td><td>自定义兵种存储</td></tr>
          <tr><td class="name">net/room.ts</td><td>联机房间读写（云数据库）</td></tr>
          <tr><td class="name">storage/save.ts</td><td>本机草稿存档；按房间分槽</td></tr>
        </tbody>
      </table>
      <h3>验证</h3>
      <p><code>npm test</code> 检查规则内核、AI 战术与高差场景、评估统计方法，以及界面冒烟（jsdom 跑整页）。任何一项失败，CI 都会红。</p>
    </section>

    <section id="ai">
      <h2><span class="sec-num">16</span>AI 托管与观战</h2>
      <p>AI 和玩家吃同一份迷雾视图（不作弊），决策不碰 <code>Math.random</code>，随机性从种子派生。几条它自己会算的事：</p>
      <ul>
        <li><b>手长单位不往前顶</b>：射程里已经有人时，弓手会停在射程边缘开火，而不是往前挪到近战怀里。只有"挪过去能多打几个目标"才会继续前进。</li>
        <li><b>过不了河就架桥</b>：算得出"纯走旱路摸不到对方城市"时，全军往最窄的渡口集结，工程队优先去铺桥。
          已经铺出去的桥会<b>接着往外递</b>，而不是下回合换个地方重来——同一条河段上桥铺到四座就算够了。</li>
        <li><b>拆桥看态势</b>：桥不是"战果"，拆掉它不减对面的兵。所以 AI 只在这两种情况下拿攻击去拆桥—
          <b>桥顶着它自己的城门</b>（死守，拆了你就得绕路或重新架），或者<b>桥在你那一侧、它正往前推</b>（掐你的增援线）。
          在攒钱、在收缩、已经放弃进攻的时候，它不会为了拆一座谁都不过的桥花掉一次攻击。</li>
        <li><b>会往前线扎军营</b>：军营是唯一能把钱直接变成"前线产兵点"的东西。选位讲究"不近不远"——
          离敌人 6~9 格最值，贴着敌人在下回合就被推平，缩在后方等于没造。每城一座、最多四座。</li>
        <li><b>不砌塔</b>：军事建筑每座城最多一座，否则钱会全变成城墙。</li>
        <li><b>集中打一座城</b>：主攻方向的权重压得比其它敌城低一截（0.32 : 0.85），
          全军朝同一座城收，而不是四路各挠一下。这条是专门为大地图加的：
          32×32 上原来两军在中场互相绕圈，40 个回合一座城都推不动；
          现在同样 40 回合，攻城次数翻倍、城市掉血从 97 涨到 249。
          主攻方向取"血最少的那座，同血取最近的"。</li>
        <li><b>水军看地图造</b>：水域占比不到 8%（开阔、山岭图）就干脆不造船——
          一个池塘里转圈的舢板只是四十五金的靶子；河图上才正经下水。</li>
        <li><b>高时代会换装</b>：蒸汽/信息化单位在打分里有额外权重，造价惩罚也放宽——
          否则它算下来永远觉得"三个火枪兵比一辆坦克划算"，一辈子不换代。</li>
        <li><b>按编队模板配兵</b>：招兵不是每次都挑"分最高的那个"，而是先看这支部队缺哪一档职能——
          <b>前排 / 近战输出 / 远程 / 支援</b>，目标配比 30 : 25 : 30 : 15。缺得越多，那一档加的分越多（最多 +12），
          所以一屋子近战之后它会去找弓手和牧师，而不是再买一个近战。攻城器不占常备编制，只在压到城下时才加分；
          同一个兵种买多了也会递减（第三个之后开始掉分），所以不会五个兵位全是一种兵。</li>
        <li><b>会收废墟</b>：AI 会派地面部队进驻废墟，满足条件后花金币重建。它也可以利用废墟通行。</li>
        <li><b>重建后接防</b>。普通战役中，电脑会在付费重建当轮和随后两轮保留守军，视情况调援、压制敌方炮位或占领能掩护城外的射击位置。贴城敌军会阻断城防恢复。</li>
        <li><b>会围攻</b>：每回合挑血最少的那座对方城市作为<b>主攻方向</b>，全军往那边收；
          已经贴着城的友军越多，继续往上压的分越高（一座城每回合回血 3~6，一个人打是永远打不下来的）；
          城一旦掉过半血，补刀优先级再抬一档。因为"丢光所有城市就输"，收敛攻城 = 直接赢。</li>
      </ul>
      <p>AI 是一个"一步前瞻 + 启发式打分"的贪心对手：把所有能做的动作列出来各打一个分，挑最高的做，然后重新评估。它<b>只吃迷雾过滤后的视图</b>，跟你看到的东西一样多，所以它不会作弊——你用 AI 测出来的平衡是可信的。</p>
      <h3>三档难度</h3>
      <p>
        新对局面板里选完「人机对战」或「双 AI 观战」之后，会多出一行 <b>初级 AI / 中级 AI / 高级 AI</b>。
        三档跑的是同一套代码、同一套地形与架桥逻辑，差别只在「打分算得多细」——
        中级在两档之间多挂了三套战术（速攻压制 / 骚扰消耗 / 弃城爆发），打法会随局面换档，
        所以下表只对比两头。
      </p>
      <table>
        <thead><tr><th>行为</th><th>初级 AI</th><th>高级 AI</th></tr></thead>
        <tbody>
          <tr><td class="name">威胁图</td><td>只看「有没有人能打到我」，一个和五个一样怕</td><td>数得清有几只：周围每多一个敌人就多扣分，越贵的单位、越残的单位扣得越狠</td></tr>
          <tr><td class="name">换子判断</td><td>按掉血比例算划不划算</td><td>按身价算：拿坦克换民兵这种亏本买卖会主动避开</td></tr>
          <tr><td class="name">兵种搭配</td><td>纯按单价估</td><td>按编队模板补：前排 / 近战 / 远程 / 支援缺哪档补哪档，同一种兵买多了还会递减</td></tr>
          <tr><td class="name">经济兵走位</td><td>哪块地赚得多就站哪</td><td>先看这块地会不会被抢，被围了宁可不种也要撤</td></tr>
          <tr><td class="name">随机幅度</td><td>大：同等分数里挑得比较随便</td><td>小：出手更集中，不会因为噪声造一个明显不合适的兵</td></tr>
        </tbody>
      </table>
      <p>
        注意：<b>「不会把自己憋死」这类修正两档都有</b>。地形困死的兵种不招、远程不往近战怀里挪、建造者会躲、攻城有主攻方向——
        这些是补漏洞，不是难度；把漏洞留在初级里只会让人误以为这游戏的 AI 就是傻的。
      </p>

      <h3>测试 AI · 全视野</h3>
      <p>
        AI 那一行的最后一个按钮不是「第四档难度」，而是<b>换了一个内核</b>：
        一个三万多参数的小网络，跟高级 AI 自博弈三十四轮练出来的。在 10×10 的青铜局上、
        对着<b>完全不削弱</b>的高级 AI 打了 160 局：83 胜 69 负 8 平（54.4%）。
      </p>
      <ul>
        <li><b>它自带全视野。</b>手写 AI 只吃迷雾过滤后的视图，跟你看到的一样多；
          这个网络直接读棋局本身，<b>开雾对它没有作用</b>——你在雾里，它看得见你的全部部队。
          这是刻意的取舍：做一版"雾里也能打"的要重做观测并重训（还会更弱一截），
          而这个 AI 的定位是给你当对手，不是当公平的参赛者。所以界面上它就叫
          「测试 AI · 全视野」，写在明面上，而不是藏起来。</li>
        <li><b>它没有档位。</b>初级 / 中级 / 高级是手写引擎的算法档位；它只有练出来的那一种节奏，
          不会因为局面换打法，也不会因为落后就保守。</li>
        <li><b>它只在小图上练过。</b>训练口径是 10×10 / 12×12、青铜开局。12×12 上它明显更弱
          （同一批权重只有 19% 上下），别的尺寸与时代更弱——想认真打一局，用高级 AI。</li>
        <li><b>它不认指挥官模式的队列。</b>那个模式下 AI 只负责执行你排的生产序列，
          而网络内核不认队列，所以指挥官模式里不出现这个按钮。</li>
        <li><b>它仍然不作弊。</b>全视野是唯一的"额外信息"；它不看你的操作、
          不预知随机数，随机性也是从种子派生的——同一局重放，它走同一步。</li>
      </ul>

      <h3>三种用法</h3>
      <table>
        <thead><tr><th>用法</th><th>怎么开</th><th>适合干什么</th></tr></thead>
        <tbody>
          <tr><td class="name">人机对战</td><td>新对局面板选「人机对战」</td><td>自己练手，或验证某个兵种好不好用</td></tr>
          <tr><td class="name">双 AI 观战</td><td>新对局面板选「双 AI 观战」</td><td>把两边都交出去，看它自己打完整局——调平衡最快的手段</td></tr>
          <tr><td class="name">中途托管</td><td>顶栏「交给 AI」／「收回操作权」</td><td>这一回合懒得走，或者想看看"换成它会怎么打"</td></tr>
        </tbody>
      </table>
      <ul>
        <li>托管是<b>按当前行动方</b>切换的，随时可以收回来接着自己走。</li>
        <li>观战时顶栏出现「暂停」「速度」：慢 / 快 / 极快（极快是一帧算完一个回合，中间不重绘）。</li>
        <li>双 AI 观战给的是<b>全图视角</b>——这时候没有"自己这一边"，迷雾没有意义。</li>
        <li>AI 不碰 <code>Math.random</code>：它的随机性是从 <code>(seed, 回合, 已走步数)</code> 派生的，所以同一局面永远同一个决策，"它为什么走这一步"仍然可复现。</li>
        <li>但每回合的值都不一样：评分咬得很紧的几个动作里它会随机挑一个，所以同一种局面它会左翼一次、右翼一次。</li>
        <li>每局还有自己的<b>性格</b>（从种子长出来）：推进欲望 0.85~1.2 决定它多敢往前顶，另有两个偏爱兵种，所以每局的部队组成都不一样。</li>
      </ul>
      <div class="callout">
        托管开关记在对局里（<code>state.aiControl</code>），不是只记在界面状态里。所以存档带上它，刷新之后这一方仍然是托管的。
      </div>

      <h3>让人旁观：观战位</h3>
      <p>
        想看别人打，不用抢座位。联机面板里输房间码点 <b>「只看」</b>，或者直接把邀请链接发过去——
        如果两个座位都有人了，链接会自动以观战身份打开，而不是弹一句"席位满了"。
      </p>
      <ul>
        <li><b>观战不占座</b>：座位是互斥的（两个人不能同时执 A），观战不是。几个人同时看同一局都行，也不会互相挤掉。</li>
        <li><b>观战是全图视角</b>：双方的伏兵、金币、正在造的兵全都看得见。适合看完局、复盘、开黑时说"你这步不对"。</li>
        <li>也正因如此，别在两个人还在打的时候开着麦念棋盘——那是替对面开图。</li>
        <li>观战只能看：走子、产兵、提交、认输全部锁住，点单位只会弹出属性卡。</li>
        <li><b>范围只画一边</b>：点一个单位，只显示它自己那一方的移动 / 攻击范围，而且只在"轮到它这一方、它还没动"的时候画。
          两边一起画是一堆叠在一起的高亮，看不出这一步到底谁有威胁；按归属画又会在轮到对面时全盘空白。</li>
        <li><b>走子会走给你看</b>：棋子沿着路线一格一格挪过去，而不是原地闪到终点。路线只用于演出，
          不看移动力、也不看单位阻挡——它是"这一步大概怎么走的"，不是合法性证明。</li>
        <li>观战同样是"每次提交才同步"：对方点完「结束回合」，你这边下一次轮询就会看到新局面。</li>
      </ul>
      <div class="callout">
        观战位刻意<b>没有</b>在数据库里加一列。加列意味着给已经在跑的房间做迁移，
        而观战本来就不需要互斥——它只是本机的一个视角标记：不 claimSeat、提交被 myTurn 挡住、渲染给全图。
        代价写在上面那条：看得见一切。
      </div>
    </section>

    <section id="commander">
      <h2><span class="sec-num">17</span>指挥官模式</h2>
      <p>
        只当指挥官，不当连长：你决定<b>接下来几回合各造什么兵</b>，
        其余的——建造建筑、升级城市、走位、攻击、上下船——全部交给 AI。
      </p>
      <p>开局时在「你的角色」里选「指挥官模式」。之后<b>一批只做一次决定</b>：</p>
      <ol>
        <li>顶栏下面那条「参谋部」横带里有 <b>5 格生产序列</b>，第一格标着「本回合」。</li>
        <li>这 5 格<b>只负责显示</b>：排了什么兵、由哪座城出、大概花多少钱，右边那颗 × 把这一格删掉。
            它不提供下拉框——<b>排队只有一条路</b>：点你自己的城市（或军营），在右侧面板点兵种，
            按钮上写着「＋队列」。和普通模式是同一套手感，只是普通模式那颗按钮写「生产」。</li>
        <li>排队时<b>不看钱、不看格子、也不看轮不轮得到你</b>：那些都是 AI 执行那一回合才面对的事。
            排进去的是「这座城 · 这个兵」，执行时才扣钱出兵。</li>
        <li>想明确表示「这一回合什么都不要造」（攒钱、等时代、等对面先动手），点 <b>「空过一回合」</b>，
            序列末尾会多一格「空过」。它和虚线空格长得不一样：虚线是「还没排」，空过是「我要求别造」。</li>
        <li>右侧产兵面板顶上那三样只决定<b>看得到什么</b>，不改变能买什么：<b>扩展包</b>一排 chip、
            <b>时代</b>一排 chip、外加一个搜索框。三个条件是"并且"，可以只用其中一个，也可以叠着用；
            再点一次已经选中的那颗＝取消它。哪一排只对应一个包或一个时代时，那一排直接不出现——
            按下去筛不掉任何东西的按钮，比没有这颗按钮更让人困惑。</li>
        <li>筛选<b>不影响已经排好的格子</b>：格子里那个即使被筛掉了也照旧显示、照旧生效。
            一个都没命中时会写明生效了哪几个条件（「（只看「奇想·荒兽」「青铜时代」）」），不是列表面坏了。</li>
        <li>每格下面写着「≈ N 金」——那是<b>那一回合手上大概有多少钱</b>：
            现有金币 ＋ 中间几次收入 − 前面几格的花费。预算不够、或者那座城的时代造不了这个兵，数字变红并写明原因。</li>
        <li>点一次「执行 5 回合」，AI 把这 5 个回合（连同对手的 5 个回合）一起打完；中途可以按「中断」。
            棋盘下方那颗按钮也写着同一句话（「执行 5 回合，然后交还」），两条入口做的是同一件事。</li>
        <li><b>联机时只走一回合。</b>对面坐的是人，替他把棋下了等于替他做决定，所以按钮变成「执行本回合并提交」——
            走完自己这一回合就推上去等他，等云端把回合交回来再走下一格。</li>
        <li><b>双人热座（一台机器两个人）是另一套：先各排各的，齐了一起推。</b>
            开局时「你的角色」选指挥官、「对手」选人类，底栏那颗按钮就变成<b>「提交作战计划」</b>：
            排完自己这 5 格点一下，机器交给对面（这一步<b>不推进回合</b>，也不花一分钱）；
            两边都交齐之后，才按回合轮流推进——<b>你先走第 1 回合、对方走第 1 回合、你再走第 2 回合</b>，
            五轮打完各自回到排计划。谁后交不影响先后手：顺序固定按这一批开局的那一方算。</li>
        <li>单机打完之后序列<b>原样留着</b>：不改就直接再点一次执行，排一次能用很多批。
            联机则是每提交一次前移一格——那 5 格就是接下来的 5 个回合。</li>
      </ol>
      <p>
        手机上这条横带默认折成一行（只留「参谋部 + 排计划」），点开才铺出 5 格。
        顶栏本来就吃掉一截屏幕，再让 5 个下拉常驻，棋盘就只剩一条缝了。
      </p>
      <h3>几条硬规则</h3>
      <ul>
        <li><b>每回合最多产 1 个兵</b>。序列就是「一回合一个」——允许多造，计划里的顺序就失去意义了。</li>
        <li><b>造不出来也照样消耗那一格</b>。钱不够、城市时代不够，这一格就是空的。
          这是这个模式的核心取舍：得算着钱排计划，不是把想要的写上去等它实现。</li>
        <li><b>点名的兵不会被顶替</b>。排了坦克但造不起，AI 不会「体贴地」换个民兵顶上，它这回合就不产兵。</li>
        <li><b>点名的城也不换人</b>。这是同一件事的另一半：造兵点和兵种一样是计划的一部分。
          排「坦克 · 铁炉堡」是为了让那座城正好攒够钱、正好在关键路口出兵；
          AI 换个城造出来，兵种对了、位置和家底全错了。</li>
        <li><b>英雄第一次要连解锁费一起付</b>。下拉里直接写成「矮人王 · 360 ＋ 解锁 150 金」，
          下面那行「≈ N 金」也按含解锁费算——第一次买英雄按原价算，你会在执行到那一格时发现钱不够。</li>
        <li><b>场上已经有一个的英雄，排不进去</b>：选它的那一格选项被标成「已在场」并灰掉
          （同一份计划里前面几格已经排了它，后面几格同样灰掉）。不死鸟那枚蛋还没孵出来时也一样
          ——蛋里的那只已经在路上了，再买一只就是两只。</li>

        <li><b>中间可以留空</b>：排「弓手 → 空 → 民兵」就是第二回合故意不造、第三回合造民兵。</li>
        <li><b>走位归 AI，但看得见</b>。移动和攻击都不响应；点单位、点城市、点空地照样弹卡片——
            序列里排了「长弓手 · 40 金」，想知道它射程几格，点一下就知道了。</li>
        <li><b>遣散留着</b>。这是棋盘上唯一还能按的按钮：兵造多了占着路口、想腾出钱去升时代，
            拆掉一个满血兵回收四成。「这个兵还留不留」是经济决定，不该由 AI 替你拍板
            ——它只会按当下最优摆兵，不会替你攒下一波的钱。</li>
        <li><b>升级时代也归你</b>。排了「升级时代」，这一回合就专注升级、不产兵；没排，AI 就不会自作主张升。
          什么时候换代和造什么兵是同一层的决定，交出去一半就没得算了。
          这一格右边那个下拉指的就是<b>升哪一座城</b>——攒了很久钱的那座、或者马上要接战的那座。</li>
        <li>建筑不能进序列——建筑是建造单位走过去盖的，序列里只能排会被「造出来」的单位。</li>
      </ul>
      <p>
        序列存在对局状态里、跟着存档走，刷新页面不会丢；它同样是<b>可复现</b>的：
        同一个种子、同一条序列、同样的对手，跑出来是同一局。
        产兵点和序列<b>一格对一格</b>存着（存在同一个对象的另一个字段里），回合末跟着序列一起前移；
        老存档里没有这一栏，读出来就是「全部不指定」，不需要迁移。
      </p>
      <h3>策略与进攻方向</h3>
      <p>
        排产决定<b>造什么</b>，策略决定<b>造出来往哪儿用</b>。参谋部横带上方多出一行：
        <b>四颗策略 chip</b> 加一个<b>方向下拉</b>。它们是给 AI 的命令，不是让你自己按的按钮——
        每一条都直接改 AI 的取舍。双人局和三人四人局是<b>同一套</b>：两家局里「只打某一家」
        只剩一个选项，但它照样在，界面不因为人数换一副样子。
      </p>
      <ul>
        <li><b>自动</b>：AI 自己判断这一批该压还是该攒。不选就是这一档，行为与这个机制上线前完全一致。</li>
        <li><b>猛攻</b>：把「推进」的权重压到 0.85（骚扰 0.1、经营 0.05）。
          兵一出来就往前顶，钱优先变成兵，而不是优先变成城。</li>
        <li><b>经营</b>：反过来，经营 0.9、猛攻与骚扰各 0.05。攒钱、升城、补产出，
          只在被打到脸上时接战。</li>
        <li><b>屯兵不动</b>：这一档比「把猛攻调成 0」更硬——出击动作<b>直接被否掉</b>：
          离开自家城 4 格以外的移动、攻击、攻城都不做，只在城下迎击。生产<b>照常进行</b>，
          排好的兵该造就造、钱该攒就攒，也<b>不弃城</b>。它要的是「先把兵堆起来，等你来撞」，
          不是「什么都不干」。万一整回合只剩出击动作，它宁可<b>结束回合空过</b>，也不送一个兵出去。</li>
      </ul>
      <p>
        <b>方向</b>那头有三类选项：<b>自动</b>、<b>只打某一家</b>（三家四家局才有多于一个选项）、
        以及<b>八个方位</b>（朝北推、朝东南推……）。选了方位之后，AI 挑目标时只在
        「以我方城市重心为原点、与该方向夹角 60° 以内」的敌城里挑；那个扇区里一座敌城都没有时
        退回全体，免得方向猜错就把整支军队钉在原地。选「只打某一家」则把目标池直接收窄到那一家的城。
      </p>
      <p>
        两项都<b>逐席位</b>存在对局状态里（<code>orderDirectives</code>），跟着存档和联机快照走，
        刷新不丢；老存档没有这一栏，读出来就是「自动」。它们<b>只在指挥官模式里生效</b>：
        普通对局里 AI 不受你指挥，规则层会把这条指令直接挡回来。
        方向定成自己、或者八个方向全零，同样会被挡——那不是命令，是空指针。
      </p>

      <h3>拿它当尺子</h3>
      <p>
        指挥官模式<b>对 AI 同样生效</b>：在它下面选「双 AI 观战」，两边都只剩「一回合一个兵」的产能。
        这正是量「这套限制下 AI 还能打成什么样」的场景——如果限制下 AI 依旧能推得动，
        说明每回合两个兵本来就是过剩产能；如果立刻打成一团浆糊，说明节奏是靠堆兵撑起来的。
      </p>
      <p>
        <b>AI 也排序列。</b>它不是一回合一个兵地临时决定造什么——那样它只会做局部最优
        （谁便宜造谁），永远不会为下一级兵攒三个回合的钱，这个模式对它就等于只剩下"少造"。
        它每次排满 5 格，并且排的时候会把前面几格的产出算进去（先排了两个农民，
        第三格就不会再排农民），所以它也会做"先铺经济、后转兵"这种跨回合的取舍。
        一格升级最多排一次：占掉一格就是五个回合少一个兵。
      </p>
      <p>
        它排计划时<b>不点产兵点</b>——等价于「哪座都行」，挑城市这一步留给执行时的走位去决定。
        点产兵点是人手上的杠杆：你比 AI 多知道一件事，下一波要从哪个方向打过来。
      </p>
      <p>
        也就是说，人机对局里双方受同一套约束、也都在算同一笔账——观战看到的不是
        "这条限制的下界"，而是两个都会排计划的指挥官在互相博弈。
      </p>
    </section>

    <section id="online">
      <h2><span class="sec-num">18</span>联机与云存档</h2>
      <p>这是给"一回合半小时、各走一段再交接"准备的。点顶栏「联机」把当前这局挂到云上，拿到一个 6 位房间码；对方在任意设备上输入代码，或者直接点邀请链接，就坐进这一局。</p>
      <h3>规则</h3>
      <ul>
        <li><b>结束回合＝提交。</b>你不点「结束回合」，云端的存档不会变——所以对方永远看不到你正在怎么摆兵。</li>
        <li>提交之前关页面、断网、换设备都不影响：草稿存在本机浏览器里，回来接着走。</li>
        <li>云端记着"第几回合、轮到谁"，所以对面一看就知道<b>你是不是已经走完了</b>。</li>
        <li>你回到这个页面、或者切回这个标签时，会主动问一次云端：轮到我了吗。</li>
        <li>两边同时提交会撞车：后提交的那次会被挡下来（提交时不覆盖别人的回合），提示你先同步。</li>
      </ul>
      <h3>席位</h3>
      <p>一局两个席位：<b>A 座叫红方，B 座叫蓝方</b>——不再用"我方/敌方"，因为联机里两边的屏幕都写着同样的名字，
        谁是谁得靠颜色分，而不是靠"哪个是敌方"这种只有站在自己角度才成立的称呼。
        打开邀请链接时优先回到你原来的席位（本机存着席位令牌），没有记录就坐空着的那个。
        两个席位都有人时自动转成<b>观战视角</b>（见第 17 节）：不占座、只看、全图。</p>
      <h3>边界</h3>
      <div class="callout">
        迷雾在联机里是<b>界面层面</b>的约定，不是加密：整局状态是存在云上的，服务端不参与规则计算。也就是说，会开控制台的人理论上能读到对方的位置。真要防作弊，得把视图过滤（<code>playerView</code>）挪到服务端去算——架构上已经准备好了，但目前没做。
      </div>
      <h3>存哪儿</h3>
      <p>房间表在云数据库 <code>warchess_rooms</code>：一行一局，<code>state</code> 是整局 JSON 快照，<code>turn</code> / <code>current</code> 冗余出来给轮询用，两个 <code>seat_*</code> 列存席位令牌。房间码就是通行证，谁拿到谁能进这一局。</p>
    </section>

    <section id="ops">
      <h2><span class="sec-num">19</span>认输 · 撤回 · 拆除 · 提示音</h2>

      <h3>认输</h3>
      <p>侧栏底部「认输」，点一下问一句，确认就直接判负、整局结束。</p>
      <ul>
        <li>为什么要这个按钮：这游戏的判定是"城全丢才输"，残局里两边都没了进攻能力、
          靠回合上限耗完，剩下的几十分钟谁也不享受。认输是给这种局面的一条出路。</li>
        <li>不可撤销，所以要确认一次。联机里认输同样会被提交上去。</li>
        <li><b>认输之后，你留在盘上的部队会一起撤走</b>。三人四人局里认输只是"我退出"，
          对局还在继续——留下来的兵既不受你指挥、也不会还手，只会变成对手刷伤害的靶子，
          所以规则上直接清场（战报记一句"退出这局"）。<b>城被打光的处理完全相同</b>：
          最后一座城被人接管的那一刻，你的部队同样撤场。</li>
      </ul>

      <h3>撤回一步</h3>
      <p>侧栏「撤回一步」，回到上一步操作之前。范围是刻意收窄的：</p>
      <ul>
        <li>只在<b>这一回合还能改的时候</b>有效。联机局同样能撤：本方这一回合还没提交，撤的就是自己手上的草稿；
          一旦点了「提交」，历史就交出去了，收不回来（那等于改历史，两边会直接对不上）；</li>
        <li>只在本回合内有效（点过「结束回合」，这一回合的账就结了）；</li>
        <li>最多留 30 步；指挥官模式（走位归 AI）和 AI 托管时不给撤。</li>
      </ul>
      <p>存的是旧状态的<b>引用</b>而不是克隆：<code>applyAction</code> 内部本来就深拷贝过，旧对象不会再被改，留着引用是安全的，也省掉每步一次深拷贝。</p>

      <h3>拆除</h3>
      <p>选中自己的任意建筑或单位，面板底部有「拆除」，<b>完整无损</b>的回收造价的 ${Math.round(
        CONFIG.disbandRefund * 100,
      )}%。</p>
      <ul>
        <li><b>残血的一律不回收金币</b>。打剩的兵退回去还能换钱的话，撤退就成了一门理财；
          建筑同理，塌了半边的塔拆掉也不退。</li>
        <li>典型用途是"这堵墙把自家出兵位堵了""这条船搁在浅滩上没用了"。</li>
        <li>本来也不给全额退：全额退款等于"造个侦察兵看一眼、原地拆掉回本"，一条零成本开图路线。</li>
        <li>拆除不消耗回合——它是"收拾自己留下的残局"，不是一次行动。</li>
      </ul>

      <h3>页面打不开的时候</h3>
      <p>如果打开是一片空白，或者横幅提示"页面没能启动"，多半是本机那份存档读不动了
        （换过版本、换过扩展都可能）。这时在地址后面加一个参数重开就行：</p>
      <p><code>?fresh=1</code> —— 丢掉本机存档，直接开一局新的。
        旧存档不会被删掉，会另存成 <code>warchess:match:v1.broken</code>；
        页面上的横幅里也有一个「清空本机存档并重开」的按钮，效果一样。</p>

      <h3>回合提示音</h3>
      <p>侧栏「铃声」按钮循环切换音量：<b>静音 / 25% / 50% / 75% / 100%</b>，存在本机，点一下当场试听。</p>
      <ul>
        <li>响的时机是"行动方换人了"——对面点完「结束回合」，你这边屏幕上"叮"一声，人就能从桌边走回来。</li>
        <li>AI 对 AI 不响（会变成每秒一声），观战不响，分出胜负之后也不响。</li>
        <li>声音是 <b>WebAudio 现场合成的</b>（两个正弦音，660 → 880 Hz，间隔 0.14 秒），不带音频文件：
          一声提示音不值得为它多一个几 KB 的下载和一条加载失败的分支。</li>
      </ul>
    </section>

    <section id="god">
      <h2><span class="sec-num">20</span>上帝模式（沙盒）</h2>
      <p>
        不要钱、不看回合，随手往盘上摆兵摆城，然后让 AI 同时操控两边打给你看；
        想亲手试两下，也可以把一边（或者两边）拿回来自己走。
        开局时在「你的角色」里选<b>上帝模式</b>（它是纯单人：选了之后「对手」那一栏会收起来，
        两边都归你摆）。
      </p>
      <p>
        它和指挥官模式解决的不是同一件事：指挥官模式是<b>降低操作负担</b>，棋盘仍然是一盘正常对局；
        上帝模式是<b>想试一件事</b>——十个长弓手守不守得住一座桥、一辆坦克能不能捅穿一队枪兵、
        这个兵种到底值不值那个价。这类问题拿正常对局去验证，要先攒十分钟钱，打完还得重开。
      </p>

      <h3>怎么摆</h3>
      <ol>
        <li>右上那条横带选<b>摆给谁</b>（红方 / 蓝方）。</li>
        <li>侧栏「兵种货架」按时代分组，点一个兵种当笔刷，再点棋盘落子；
            <b>可以连着摆</b>，不用每摆一个再点一次。点同一个兵种是放下笔刷。</li>
        <li>「城市」笔刷会先把能放的 2×2 角点亮（橙格），点哪儿就从哪儿起一座城；
            城的时代在上面的小按钮里选，决定耐久和护甲。</li>
        <li>「橡皮」点单位擦单位、点空城擦城。城被擦掉之后那四格退回平原，
            不留废墟——沙盒里没有"瓦砾"这回事，留一片不能站人的地只会碍事。</li>
        <li>「查看」笔刷下点一格，会告诉你那儿站着谁、多少血，或者是什么地形。</li>
        <li>侧栏底部可以「撤走部队」，只清那一方的兵，城留着。</li>
      </ol>

      <h3>两个按钮</h3>
      <ul>
        <li><b>交给 AI · 一回合</b>：AI 操控两边<b>各走一个回合</b>（合起来就是完整的一回合），
          然后把棋盘还给你。看完不满意就接着摆，或者再点一次。</li>
        <li><b>接管 · 打到全灭</b>：一直打到<b>一方没有能打的部队</b>为止。
          中途随时可以按「停止」，停下的那一格就是当时的局面。</li>
        <li>如果只是想看"这两支部队对撞会怎样"，两边都交给 AI 最省事——
          自己走一边，结果里就掺进了你的水平，试数值这件事就不干净了。
          想自己试一手，用下面那一档。</li>
      </ul>

      <h3>自己下场走两步（操控档）</h3>
      <p>工具栏中段有一组<b>操控</b>，三档：</p>
      <ul>
        <li><b>只摆放</b>（默认）：点棋盘就是落子，两边都要按「交给 AI」才动。这是这个模式原来的样子。</li>
        <li><b>我打这一方</b>：你操控「摆给」那一方。点自己的兵选中，蓝格走过去、红格开火；
          <b>走完按「结束回合」</b>，对面交给 AI 走完它那一个回合，然后把棋盘交还给你。</li>
        <li><b>两边我都打</b>：两边都由你走，摆完自己演一遍，不劳烦 AI。</li>
      </ul>
      <p>
        只要手上<b>还捏着笔刷</b>（兵种、城市、橡皮、地形），点棋盘就仍然是摆放——
        "我想在这儿加一个人"永远比"我想走一步"急；摆完再点一次同一个兵种把笔刷放下，
        就能直接打。
      </p>

      <h3>手上这支兵</h3>
      <p>
        点中一支部队，侧栏<b>顶上会多出一块「手上这支兵」</b>：血量、攻击 / 护甲 / 射程、
        这一回合还能不能走、还能不能打，下面是它的<b>主动技能按钮</b>。
      </p>
      <ul>
        <li>能放的时候按钮是亮的，点一下就放——扔斧头、喷火、开盾，走的是和正常对局里同一套逻辑，
          战报里同样会记一笔。</li>
        <li>放不了的时候<b>按钮灰掉，并且在旁边写清为什么</b>：「冷却 2 回合」「不是这一方」「等它走完」。
          灰按钮不写原因，等于让人猜。</li>
        <li>这一块在沙盒里是必须的：侧栏平时整块是兵种货架，没有属性卡、也没有技能栏。
          以前在沙盒里选中一个英雄，除了能走能打，它的技能<b>没有任何入口</b>——
          单位能选中、技能表也算得出来，但界面上没有那个按钮。</li>
        <li>还在「只摆放」档时，这块照旧出来（好让你先看看它有什么技能），
          但按钮全灰、底下写一句「现在只是摆子，技能开不了」。</li>
        <li>技能<b>不占行动</b>：放完技能这支兵还能走、还能打，一个英雄每回合最多放一次。</li>
      </ul>
      <p>
        工具栏最右边那行也还留着<b>手上这支兵还剩什么</b>（血量、攻击、还能不能走、还能不能打），
        那是摆兵时不用移开视线看的版本；技能要按按钮，所以在侧栏里。
      </p>
      <p>
        AI 接管对面是<b>一步一交</b>，不是"托管"：它走完那一个回合就停住等你。
        顶栏那个托管开关是"这一方永久交给 AI"，在沙盒里会自己一路跑下去、跑到你摆不下子，
        所以这个模式一直不让用。
      </p>

      <h3>跑多快、AI 干了什么</h3>
      <ul>
        <li>工具栏上有<b>速度</b>三档：慢 / 快 / 极快。默认「快」——沙盒看的是几十回合的走势，
          用正常对局那个最慢档放一场歼灭战要等一分多钟。跑到一半也能改，下一回合就换档。</li>
        <li>侧栏那张<b>战报</b>记着 AI 每一步：谁给谁放了技能、谁的斧头扔出去了、
          不死鸟留下了蛋、蛋什么时候孵的。<b>两边都托管之后，这张卡是唯一能看到过程的地方</b>——
          棋盘上只剩结果。</li>
        <li>AI 在打的时候货架会收起来（那会儿也摆不了东西），把战报顶上来。</li>
      </ul>

      <h3>AI 会用英雄的技能，也会去孵蛋</h3>
      <p>
        英雄的主动技能和 AI 的其他选择一样是打分的，所以它<b>会</b>开：矮人王够得着就扔斧头
        （贴脸也扔——那一下不占本回合的攻击，是白送的）、九头蛇掉到六成血以下就再生、
        不死鸟身边四格有敌人就俯冲、至尊法师看对面弱点切属性、天使看到两个人受伤
        或者一个人伤得很重就降临。
      </p>
      <p>
        不死鸟倒下后留下的蛋，轮到主人时 AI 的第一件事就是把它孵出来（挑离敌人最远、
        又离家不太远的那一格）。所以在这个模式里，"一方打光了"的判断要连蛋一起算——
        否则凤凰一倒下，"打到全灭"就当场收工，复活永远等不到下一回合。
        如果停下来的结论是"某某还有一枚蛋没孵"，再点一次「打到全灭」，它会先孵出来接着打。
      </p>

      <h3>几条和正常对局不一样的规则</h3>
      <ul>
        <li><b>摆什么都不花钱</b>，也不占回合：金币不动，行动序号不动。</li>
        <li><b>两边都不会自己产兵</b>。沙盒里掐掉产线和升级——两座城一开产线，五回合之后
          场上就变成两支新军，你摆的那几个兵反而成了配角。场上这些就是全部家当。</li>
        <li><b>建筑不算"还有兵"</b>。军营、塔、磨坊既不会走也不会主动冲，
          所以盘上只剩建筑时，"打到全灭"就判定为打完了。反过来，<b>一枚等着孵的蛋算</b>——
          它是"这一方还没被清完"的证据，不是空地。</li>
        <li><b>不按城判负</b>。没有城只是"没有靶子"，不是"输了"——
          不然第一回合就会弹出"你赢了"，这个模式没法用。胜负只看还有没有能打的部队。</li>
        <li><b>固定全图、不能开雾</b>。不只是给你看：AI 找方向靠"敌方的城 + 视野里的敌军"，
          沙盒里常常一座城都不摆，雾一开两边就互相看不见，谁都不动——那样点了等于没反应。</li>
        <li><b>摆兵仍然认地形</b>：船只能下水，陆军站不进水和高山，同层的格子不能叠。
          沙盒可以不要钱，但不能要一个"船停在山上"的局面——之后每次寻路都要跟它较劲。</li>
      </ul>
      <p>
        这个模式的每一局都照常存档，刷新页面会接着摆。想回到正常对局就点顶栏「首页」，
        再从首页点「开始对局」，在「你的角色」里选回「亲自指挥」。
      </p>
    </section>

`;

/**
 * 核心册末尾补一节机制词条。
 *
 * 为什么不并进第 13 章：那一章是"能力"，这一节是"能力之外的东西"——
 * 溅射比例、产出规则、装载、空中层、状态。读者查"盾墙是什么意思"和查
 * "溅射到底打不打友军"是两个问题，混在一张表里反而更难找。
 *
 * 也不放在第 3 章（地形）之后：正文从第 3 章往下就开始用这些词了，
 * 词条表只有放在最后才符合"先遇到、后查"的顺序；悬停让他在原地就能看到，
 * 只有想细读时才需要翻到这里。
 */
const CORE_ITEMS_SECTION = itemsSection(coreItems(), {
  id: 'items',
  num: '21',
  title: '物品表',
  intro: '单位背包（`Unit.items`）里的装备类物品：走到格子上会自动捡、点一下用、可放下。' +
    '同类只生效一件（武器 / 护甲 / 杂项各自取最强的一件）。远征搜掠里，这 3 格既穿在身上也装战利品，' +
    '满格就捡不起来。',
});

const CORE_BODY =
  CORE_BODY_MAIN +
  CORE_ITEMS_SECTION +
  `    <section id="terms">
      <h2><span class="sec-num">22</span>机制词条</h2>
      <p>正文与兵种表里带<b>虚线下划线</b>的词，鼠标停上去会浮一句说明，点一下跳到这里。
        只收能力之外的机制；能力在第 13 章那张表里，每条都是一个可跳转的锚点。</p>
      ${termTable(takeTerms(), { abilities: false })}
    </section>

`;

/* ---------------------------------------------------------------------------
 * 第二册：小型扩展合订本。
 *
 * 「小型」的判定看扩展自己的 scale 字段（见 expansions.ts 的 Expansion）：
 * 没标 large 的都进这一册。新加一条纯规则扩展，不用改这里。
 * --------------------------------------------------------------------------- */

type Exp = (typeof EXPANSIONS)[number];

/** 有些扩展一句 summary 说不清，在这里补。key 是扩展 id */
const SMALL_NOTES: Record<string, string> = {
  bloodbath: `<p><b>「血战」默认开启。</b>第 ${BLOOD_TURN} 回合起城市不再回血、升级恢复原价、全军移动与视野各 +1。</p>`,
  blackout: `<p>原来那套雾只遮<b>单位</b>：地形、河流、敌城的位置永远是公开的，等于一张免费的地图。
        开「浓雾蔽野」之后这一层也没了：</p>
      <ul>
        <li>视野外的格子连地形都不画，只剩一片暗面；</li>
        <li>对方城市要侦察到（四格里有任意一格可见）才会出现在图上；</li>
        <li>顶栏的迷雾开关<b>锁定为开</b>，不能关——能一键关掉的话，这个扩展就只是个大号的显示选项。</li>
        <li><b>对面的钱袋也看不见了</b>：HUD 上对方金币只显示成一个「?」。这一条和"地形要侦察"是一回事——
          知道对面还剩多少钱，等于知道他还能不能再买一队兵，那是免费的战略情报。</li>
        <li><b>点雾里的格子也问不出东西</b>：侧栏只写「未探明」；
          走过的地方按<b>记忆里的地形</b>显示（会标出来，因为对面可能已经在那儿架了桥）。
          天气、灵气浓度这类<b>活数据</b>一律不报——不然点一圈就等于把对面读了一遍。</li>
      </ul>`,
  'last-stand': `<p><b>凡是改伤害的扩展，都会写在单位详情的第一行。</b>「哀兵必胜」（丢过首城的一方全军伤害 ×1.1）
        会直接标在面板顶上——不写出来，玩家只会看到"我这一下打了 16"，永远不知道为什么不是 15。</p>`,
  'action-points': `<p>三类行动一张价目表。所有数字都在 <code>src/core/action-points.ts</code> 顶上那张表里
        （<code>AP_BY_TIER</code> / <code>AP_COST</code> / <code>AP_CLASS_MOD</code>）——改价不用碰规则引擎，
        规则引擎也一行都不认识"行动点"这三个字。</p>
      <ul>
        <li><b>池子</b>：和血量一样是兵种自身属性——骑兵与车 ${AP_BY_TIER.mounted} E、远程 ${AP_BY_TIER.ranged} E、
          其余 ${AP_BY_TIER.base} E。轮到自己时回满（先扣掉上回合的透支）。</li>
        <li><b>移动 / 上下船</b> ${AP_COST.move}E：站位和开账时不一样就算走过。
          另外按走过的每一格收地形价（穿林 +5、上坡每层 +10、下坡每层 −10、从沼泽拔脚 +10）。
          上下船在下船那一刻同样是"换了个位置"，所以记的是同一档。</li>
        <li><b>攻击</b> ${AP_COST.attack}E；多段攻击（一回合 n 段）每段 ${AP_COST.attack}/n E，
          E 买得起几段就只给几段。</li>
        <li><b>技能</b> ${AP_COST.skill}E（待定），一个英雄一回合最多一次（这一条引擎本来就管着）。</li>
      </ul>
      <p><b>减免</b>：骑兵与车机动 −5E、近战出手 −10E，两类可以叠加（斥候两样都占）。
        「近战」按"射程 1 的战斗单位"算，所以自动覆盖整张兵种表；「骑兵 / 车」写的是 id 名单，
        漏写的兵按标准价付——多花 5 点，不会白占便宜。</p>
      <p><b>这套规则唯一的边界</b>：引擎在第一次攻击时会把次数兜底成 1，技能也不看行动点，
        这两处扩展没有否决位。所以 E 见底时仍然打得出一击、放得出技能，代价是<b>透支</b>——
        超出的部分下回合先从池里扣（只滚一回合，不滚雪球）。移动和"还能打几下"是真拦住的：
        E 不够就走不动，够打一次就不给第二次。</p>`,
};

/**
 * 一条子条目在规则书里的解锁条件：从它自己的 `manualNotes` 里取 `<!-- unlock: … -->`。
 * 没写标记 → undefined（不锁，像 tactics 的 12 条那样照常显示）。
 * 写了多条取第一条（子条目的所有行本来就是同一把锁）。
 */
function subRuleNoteGate(r: Exp): ManualGate | undefined {
  for (const n of r.manualNotes ?? []) {
    const g = takeMark(n).gate;
    if (g) return g;
  }
  return undefined;
}

function smallSection(e: Exp, num: number): string {
  /*
   * 2026-12-20 R2 / B 步：包带子条目（`Expansion.subRules`，如 tactics 的 12 条）时，
   * 在包这一节里把每条子条目按顺序印出来（一个 h3 + summary + 自己的 SMALL_NOTES）。
   */
  const subsHtml = (e.subRules ?? [])
    .map(
      (r) => {
        /* 子条目的引言（名字 / summary）也要按它的 manualNotes 解锁标记锁：
         * 世界规则型收容物（半衰期等）在规则书里是黑块，不能在这露出名字和一句话。
         * 判据和 `manual-lock.ts` 的 `subRuleManualLocked` 同一把尺子：
         * 子条目在 manualNotes 里写了 `<!-- unlock: … -->` 且没通关 → 整块涂黑。 */
        const gate = subRuleNoteGate(r);
        const head = gate ? lockHtml(gate, esc(r.name)) : esc(r.name);
        const sum = gate ? lockHtml(gate, rich(r.summary)) : rich(r.summary);
        return `
      <div class="subrule" id="exp-${esc(r.id)}">
        <h3>${head}</h3>
        <p>${sum}</p>
${SMALL_NOTES[r.id] ? '        ' + SMALL_NOTES[r.id] : ''}
      </div>`;
      },
    )
    .join('');
  return `
    <section id="exp-${esc(e.id)}">
      <h2><span class="sec-num">${String(num).padStart(2, '0')}</span>${esc(e.name)}</h2>
      <p>${rich(e.summary)}</p>
${SMALL_NOTES[e.id] ? '      ' + SMALL_NOTES[e.id] : ''}${subsHtml}
    </section>`;
}

const SMALL_EXPANSIONS = availableExpansions().filter((e) => e.scale !== 'large');

const SMALL_BODY = `
    <section id="small-intro">
      <h2><span class="sec-num">01</span>扩展怎么用</h2>
      <p>开局时在设置面板里勾选，效果叠加。规则以 <b>id</b> 的形式记进对局存档（不存代码），
        所以存档可以序列化、可以回放，换台机器打开结果也一致。</p>
      ${expansionTable()}
      <div class="callout">
        <b>可组合性的代价：</b>三个扩展一起开时，一场战斗的伤害要过三层修正，没人能心算平衡。建议每次只加一两个，单独验证手感之后再考虑叠加。
      </div>
      <p>带兵种的扩展（时代兵备、奇想系列）不在这本册子里——它们按系列合成两本合册，规则书入口会按你这局开了什么列出来。</p>
    </section>
    ${SMALL_EXPANSIONS.map((e, i) => smallSection(e, i + 2)).join('')}
`;

/* ---------------------------------------------------------------------------
 * 第三册起：大型扩展各一本。
 *
 * 「大型」= 扩展自己标了 scale: 'large'。时代兵备包、奇想系列都在这里；
 * 以后新加一个大包，在它的定义里写一行 scale，书就自动有了。
 * --------------------------------------------------------------------------- */

/**
 * 奇想系列共用的那套新规则。
 *
 * 原来这段在**每一本**奇想分册里各印一遍——五个包，五份同样的四十行。
 * 合并成一册之后它只出现一次，而且每条的细节都搬进了词条（悬停可见），
 * 正文只留"为什么这么设计"：那是查不到、也不该从数值里推出来的部分。
 */
function fantasyRules(): string {
  return `
      <h3>奇想系列带来的新规则</h3>
      <p><b>奇想·法则</b>奇想的机制基础。</p>
      <ul>
        <li>${ref('magic')}与${ref('mres')}是这套系的骨架：法师打重甲划算、打在魔抗单位身上像挠痒。
          数值都压在 20 以内——它是"另一条路"，不是"更大的数字"。</li>
        <li>${ref('elem')}决定这一下带什么，${ref('weak')}与${ref('resist')}决定目标怎么接。
          注意「怕」作用在<b>整段</b>伤害上：怕火的被火把砸一下也疼，不只是怕魔法火。</li>
        <li>${ref('air')}：掠空、飞行、跳跃是同一套机制的三个档，区别只在名字对不对得上画面——
          掠空是贴着水面掠过，飞行才真悬在头顶，蜘蛛骑士是跳跃。谁都不该"扑棱翅膀"。${ref('overhead')}</li>
        <li>${ref('status')}——中毒、点燃、减速、诅咒。都按血量百分比算，
          这样一支巨魔中同样的毒，掉的血和它的体型相称。</li>
        <li>${ref('mastery')}：属性不只是"这一下带什么状态"，而是四种形态。所以「转属性」
          其实是在"控场"和"爆发"之间选，而不是在四种颜色里挑好看的那个。</li>
        <li>${ref('skill')}。矮人王的投斧更进一步：那一斧<b>不占本回合的攻击次数</b>，
          扔完还能贴身再劈一刀——三格外的目标也照打，代价是只有六成伤害。</li>
      </ul>
      <div class="callout">
        小提示：飞行怕射程、魔法怕魔抗、狂暴怕风筝、召唤怕清场。
      </div>`;
}

/** 大包各自的补充说明：这包和别的包玩法上差在哪儿。key 是扩展 id */
const PACK_NOTES: Record<string, string> = {
  'dark-turmoil': `<p>剧情向扩展。它讲一位<b>会老死</b>的仙帝，和它为了续命掀起的浩劫：平时缩在沉眠地延缓衰老，寿元将尽时出山清洗天地，缺"食物"时连自己人一起吃。</p>`,
  'fantasy-core': `<p>这本册子讲的是<b>机制</b>：它自己不带兵，是另外四包的前置。下面的"新规则"
        在你开任何一个奇想子包时都会生效。</p>`,
  'fantasy-heroes': `<p>英雄是<b>全场唯一</b>的：同一方在盘上只能有一个同名英雄。第一次招募要在造价之外
        另付一笔解锁费，付过之后这一局里随便造。每人每回合一个主动技能，<b>不占行动</b>——
        开完技能还能照常移动和攻击。AI 也会用：够得着就扔斧头、掉血就再生、
        身边有人伤得重就降临；不死鸟倒下后留下的蛋，轮到它时 AI 会自己挑地方孵。</p>`,
  'fantasy-arcane': `<p>召唤物（骷髅、僵尸犬、土元素这类）和土墙<b>不占编制</b>：它们不算进
        "最多多少个单位"那道门槛，所以不会把你自己的产线堵死。召唤师被杀，已经召出来的还在场上。</p>`,
  'cultivation': `<p>这个包引入了全新的<b>修士</b>体系。修士不按传统兵种升级，而是通过战斗和打坐积累修为，不断突破境界。</p>`,
  'city-works': `<p>这个包动的是<b>骨架</b>，七条要记住：</p>
        <ul class="bullets">
          <li><b>主城 3×3</b>：城市占九格，耐久 +50%。城墙更厚，攻城就成了苦差事。</li>
          <li><b>新资源按时代来</b>：每个时代两种主/次资源（铜/木头、铁/煤……直到超导合金/锂），
              造价 = 两成金币 + 两成当代次要资源 + 六成主资源（主资源从当代往前按 2/3 递减、&lt;10 截断），
              配方写进每个兵种的配料表里。</li>
          <li><b>经济单位按地形折资源</b>：采矿三兄弟（采矿工/矿队/采矿公司）只出<b>矿石</b>不产金；
              其余经济单位（含原版伐木工/农民/牧民）按地形把<b>一部分金币折成木头或矿石</b>——
              平原折木头、森林折得更多（全折）、丘陵/台地/盆地折矿石；城市里照旧收金。看脚底下那块地。</li>
          <li><b>经济建筑只做经济</b>：攻击归零、收益 +20%，而代价是耐久只加一成、护甲还少一点——
              它是个好投资，<b>不是一堵墙</b>。</li>
          <li><b>三条线排到现代</b>：冶炼（坩埚炉→土高炉→化铁炉→高炉→电弧炉→半导体炉→真空熔炼炉→超导炉）、
              化工（化工作坊→化工厂→电子化工厂→化工装配厂→原子锻炉）、采矿（露天煤矿场→洞穴煤矿场→
              深层煤矿场、伐木场、深层矿井）。每座设施每回合按<b>速度</b>投料几次、缺料就不产；
              时代 7 起还要吃电。</li>
          <li><b>塔要施工</b>：箭塔/石堡/炮台/要塞/碉堡先落一个<b>工地</b>（两回合），
              工地开不了火、产不了兵，但看得见也拆得掉；成型后视野 +2，并<b>允许驻军</b>——
              友军站上去多 3 点护甲、还能借用它的视野。相应地，塔自己的攻击被削了三成。</li>
          <li><b>税官的光环「收税」</b>：半径 3 格内，所有非金币资源产出减半（向下取整），
              减掉的那一半换成金币（向上取整）。税官自己每回合不产出，只照光环吃饭。</li>
        </ul>
        <p>时代 3 起的经济与工程兵种（劳工、工程师、建筑队，以及采矿工、矿队、采矿公司这类采集兵）
          攻击 +3、生命 +6，现代那一档再 +1 护甲——它们不该一上前线就是送人头。</p>
        <p class="era-meta">上面总表印的是兵种表里的<b>原始数值</b>。这个包在开局时会再叠一层：
          经济建筑护甲 −1、耐久 ×1.1；时代 3 起的经济与工程兵 +3 攻 +6 血（现代再 +1 甲）。
          所以游戏里看到的攻击和生命会比表里高一点，经济建筑的护甲低一点。</p>`,
};

/** 包名去掉系列前缀：表格里"来源"那一列要塞五个字就会把数值列挤扁 */
function shortPackName(p: Exp): string {
  return p.name.replace(/^奇想·/, '');
}

/**
 * 合册的兵种总表。
 *
 * 一张表，不按包拆成五张。读者要回答的问题是"同一个时代、差不多的价钱，
 * 这五个包里哪个更划算"——那需要能上下扫。拆成五张之后每张都要重新建立
 * 一次坐标系，还得记住上一张的头。
 *
 * 包与包之间用一条分组行隔开：边界还在，视线不用跳。
 * 每行带 `data-unit`，落盘前有一道覆盖自检靠它点数——合并最怕的是漏掉几个兵，
 * 而漏掉的那几个恰恰不会自己喊。
 *
 * `magic` 一档多出魔攻 / 魔抗 / 属性三列。时代兵备包没有魔法字段，
 * 硬塞三列会让四十多行全是"—"，那是纯粹的噪声。
 */
function mergedTable(
  packs: readonly Exp[],
  kind: 'fantasy' | 'era',
  withSource = true,
): string {
  const magic = kind === 'fantasy';
  // 属性顺序（作者 2026-12-20）：造价之后 血 → 甲 → 攻 →(魔攻/魔抗)→ 射 → 视 → 移 → 溅射 →(属性)→ 特性
  const cols = magic
    ? ['名称', '图标', '来源', '时代', '造价', '血', '甲', '魔攻', '魔抗', '攻', '射', '视', '移', '溅射', '属性', '特性']
    : ['名称', '图标', '来源', '时代', '造价', '血', '甲', '攻', '射', '视', '移', '溅射', '特性'];
  // 单册只有一个包时"来源"恒等于包名，多这一列只是把数值挤窄
  const useCols = withSource ? [...cols] : cols.filter((c) => c !== '来源');
  // 分册和合订表共用一套插列顺序。同名列只印一次，未声明该列的包留空。
  const inserts: Array<{ at: number; label: string }> = [];
  const tail = { atk: '攻', armor: '甲', hp: '血', move: '移', range: '射', vision: '视' };
  for (const column of packs.flatMap(p => p.manualColumns ?? [])) {
    if (useCols.includes(column.label)) continue;
    const at = column.after ? useCols.indexOf(tail[column.after]) + 1 : useCols.length - 1;
    useCols.splice(at, 0, column.label);
    if (column.after) tail[column.after] = column.label;
    inserts.push({ at, label: column.label });
  }

  const rows: string[] = [];
  for (const p of packs) {
    const units = [...liveUnits(p)].sort(
      (a, b) => a.era - b.era || a.cost - b.cost || a.name.localeCompare(b.name, 'zh-CN'),
    );
    if (units.length === 0) continue;
    rows.push(
      `<tr class="grp" id="p-${esc(p.id)}"><td colspan="${useCols.length}">${esc(p.name)} · ${units.length} 个</td></tr>`,
    );
    for (const u of units) {
      /* 这一块表格的锁表：进来就换成这个包的（兵种表按包循环）。
         开发版（dev）把 `lockState.unlocks` 清成了 undefined 并且不再改回来——
         `dev` 时这里就不该重新赋值（赋值了开发版立刻又变回涂黑）。 */
      if (!lockState.forceOpen) lockState.unlocks = p.manualUnlocks;
      lockState.currentUnit = u.id;
      /* 先把每一列的内容算出来（带 class），再按列标题统一套锁 */
      const raw: Array<[cls: string, html: string]> = [
        ['name', esc(u.name)],
        ['glyph', esc(u.short)],
        ...(withSource ? ([['src', esc(shortPackName(p))]] as Array<[string, string]>) : []),
        ['num', String(u.era)],
        ['num', String(u.cost)],
        ['num', String(u.maxHp)],
        ['num', String(u.armor)],
      ];
      if (magic) {
        const mAtk = magicAtkOfDef(u);
        raw.push(['num', mAtk ? String(mAtk) : '—']);
        raw.push(['num', String(magicResOfDef(u))]);
      }
      raw.push(['num', `${u.atk}${u.burst ? `×${u.burst}` : ''}`]);
      raw.push(['num', String(u.range)]);
      raw.push(['num', String(u.vision)]);
      raw.push(['num', u.move === 0 ? '—' : String(u.move)]);
      raw.push(['num', u.splash ? String(u.splash) : '—']);
      if (magic) raw.push(['traits', elementCell(u)]);
      raw.push(['traits', magic ? fantasyTraits(u) : traitsOf(u)]);
      for (const { at, label } of inserts) {
        const column = p.manualColumns?.find(c => c.label === label);
        raw.splice(at, 0, [column?.cls ?? 'num', esc(column?.cell(u) || '—')]);
      }
      /* 列标题按 useCols 的顺序对：单元格数组和 useCols 一一对应（跳过「来源」时也成立） */
      const cells = raw.map(([cls, html], i) => {
        const col = useCols[i] ?? '';
        const gate = unitGate(u.id, col);
        const inner = gate ? lockHtml(gate, html) : html;
        return `<td class="${cls}">${inner}</td>`;
      });
      lockState.currentUnit = null;
      rows.push(`<tr data-unit="${esc(u.id)}">${cells.join('')}</tr>`);
    }
  }
  if (rows.length === 0) return '<p class="era-meta">这一册不带兵种，只改规则。</p>';

  /*
   * 长表（>20 行）额外挂一个 `.tall`：表头吸顶、首列吸左。
   *
   * 用户的原话是"兵种一多，数据和顶上那几个分类根本对不上"——89 行的表滚过两屏，
   * 表头早没了，12 个数字列全靠记；手机上更惨，横向滚一下连兵种名都看不见，
   * 一屏只剩一串光秃秃的数。
   *
   * 短表不挂：9 行的表一屏就看完了，给它限高只会多出一条内滚动条。
   */
  const tall = rows.length > 20 ? ' tall' : '';
  return `
    <div class="scroll-x${tall}">
      <table class="wide">
        <thead><tr>${useCols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead>
        <tbody>${rows.join('')}</tbody>
      </table>
    </div>`;
}

/**
 * 把一串时代压成一行能看的短写法。
 *
 * "2 · 3 · 4 · 5" 在窄列里会被折成两行——不是信息多，是写法笨。
 * 连续区间写 `2–4`，跳档的另起一段 `2、5`。
 */
function eraRange(eras: readonly number[]): string {
  const s = [...eras].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < s.length; ) {
    let j = i;
    while (j + 1 < s.length && s[j + 1] === (s[j] ?? 0) + 1) j += 1;
    parts.push(i === j ? String(s[i]) : `${s[i]}–${s[j]}`);
    i = j + 1;
  }
  return parts.join('、');
}

/** 合册开头那张"里面有什么"：五个包各自解决什么问题，一屏看完 */
function packsOverview(packs: readonly Exp[]): string {
  return `
    <table class="overview">
      <thead><tr><th>包</th><th>兵种</th><th>时代</th><th>关系</th><th>内容</th></tr></thead>
      <tbody>
        ${packs
          .map((p) => {
            const us = liveUnits(p);
            const eras = [...new Set(us.map((u) => u.era))].sort((a, b) => a - b);
            /*
             * 关系一列写三件事：前置（不开就不进场）、冲突（冲突）、
             * 联动（一起开才完整）。只写简称（"法则"而不是"奇想·法则"）：
             * 这一列本来就只有一指宽。
             */
            const shortOf = (id: string): string => {
              const r = EXPANSIONS.find((x) => x.id === id);
              return r ? shortPackName(r) : id;
            };
            const req = [
              (p.requires ?? []).length ? `依赖 ${(p.requires ?? []).map(shortOf).join('、')}` : '',
              conflictIdsOf(p.id).length
                ? `冲突 ${conflictIdsOf(p.id).map(shortOf).join('、')}`
                : '',
              (p.recommends ?? []).length
                ? `联动 ${(p.recommends ?? []).map(shortOf).join('、')}`
                : '',
            ]
              .filter(Boolean)
              .join('；');
            return `<tr><td class="name">${esc(p.name)}</td><td class="num">${
              us.length || '—'
            }</td><td class="num">${eras.length ? eraRange(eras) : '—'}</td><td class="nowrap">${
              req ? esc(req) : '—'
            }</td><td>${rich(p.summary)}</td></tr>`;
          })
          .join('')}
      </tbody>
    </table>`;
}

/**
 * 装甲时代 / 聚变时代的**装备表**。
 *
 * 用户 2026-11-10 的反馈：装配坞里能看全了，但开局前想查"速射炮几伤害、
 * 什么装甲板最划算"还得先开一局。规则书缺这张表。
 *
 * 数据全部来自 `MODULES` + `moduleSpecText`（和装配坞同一份文字），
 * 所以改数值只改一处，书和界面一起跟着变。
 *
 * 槽位分组而不是按时代拆：模块本身**不按时代上锁**（`canMount` 只看槽位、
 * 素体白黑名单、地面/空中），拿了 7 代素体就能装 8 代的模块。按时代拆表
 * 反而会让人以为"这个模块要 8 代才能装"。
 */
function armorModuleSection(): string {
  const SLOT_TITLE: Array<[string, string]> = [
    ['main', '主武器'],
    ['sub', '副武器'],
    ['plate', '装甲板'],
    ['system', '系统'],
    ['device', '设备'],
  ];
  const tables = SLOT_TITLE.map(([slot, title]) => {
    const rows = Object.values(MODULES)
      .filter((m) => m.slot === slot)
      .sort((a, b) => a.cost - b.cost);
    if (rows.length === 0) return '';
    const body = rows
      .map(
        (m) => `
      <tr data-mod="${esc(m.id)}">
        <td class="name">${esc(m.name)}</td>
        <td class="num">${m.cost}</td>
        <td class="num">${m.draw}</td>
        <td class="traits">${esc(moduleSpecText(m))}</td>
      </tr>`,
      )
      .join('');
    return `
    <h4>${title}（${rows.length} 件）</h4>
    <table>
      <thead><tr><th>名称</th><th>造价</th><th>耗电</th><th>数据</th></tr></thead>
      <tbody>${body}</tbody>
    </table>`;
  }).join('');
  if (!tables) return '';

  const deviceRows = Object.values(MODULES).filter((m) => m.slot === 'device');
  const maxDraw = Math.max(0, ...Object.values(MODULES).map((m) => m.draw));

  return `
    <section id="pack-mods">
      <h2><span class="sec-num">03</span>装备表</h2>
      <p>素体本身不会打人（只有撞击），战力全在<b>装了什么</b>上。装配要贴着<b>装配坞</b>；
        <b>装上一件，这台当回合就不能再行动</b>——但同回合可以接着装，钱和电够就行
        （2026-11-12 起取消了"每座坞每回合只接一单"）。拆卸不花回合、退一半金币，
        它和装配在面板里是分开的两组。同一类槽位装满了就装不进去，
        素体面板和装配坞里都写着"已用 / 总数"。</p>
      <p><b>电是硬约束。</b>每台素体自己就有基础耗电，每件模块再叠一笔（下表"耗电"列，
        最大 ${maxDraw} 点）。发电厂是唯一来源（另有「超载协议」自带额度，代价是定期停机）。
        需求超过供给时，从最后装上去的那件开始断电——所以别在过载边缘追求"再多一件"，
        装配坞的电力条会先变红。</p>
      <p>模块<b>不按时代上锁</b>：拿着 7 代素体也能装 8 代的模块，
        只要槽位、素体白名单、地面/空中对得上。下表按槽位分组，就是这个原因。</p>
      ${tables}
      ${deviceRows.length ? `<p class="era-meta">设备（${deviceRows.length} 件）要用掉装配坞当回合的
        "整备"名额，效果走地图上的落点选择，不在装配的那一刻结算。</p>` : ''}
    </section>`;
}

/** 槽位中文名（规则书物品表用；和面板 `slotNameOf` 同口径，这里不 import UI 侧） */
/** 物品数值的文字（和 `gearBonusText` / 面板同一种写法） */
function itemModsText(d: ItemDef): string {
  const m = d.mods;
  if (!m) return '';
  const fmt = (label: string, flat?: number, pct?: number): string => {
    if (flat && pct) return `${label}+${flat}(+${pct}%)`;
    if (flat) return `${label}+${flat}`;
    if (pct) return `${label}+${pct}%`;
    return '';
  };
  return [
    fmt('攻', m.atk, m.atkPct), fmt('甲', m.armor, m.armorPct), fmt('血', m.maxHp, m.maxHpPct),
    m.range && `射+${m.range}`, m.vision && `视+${m.vision}`,
  ].filter(Boolean).join(' · ');
}

/**
 * **物品表**（R3 物品层 · J 步，2026-12-21）：照"装甲模块表"的写法，从
 * `Expansion.items` / `ItemDef` 派生（不手打）。按槽位分组：装备类（gear / 装甲槽）
 * 一张、非装备（丹药 / 识海藏书）一张。
 *
 * `only` 传 `'core'` 时只列核心本体物品（远征那批装备，进核心册）；
 * 传扩展 id 时只列那个扩展自己的物品（修真包：丹药 + 藏书 + 法器）。
 * `sectionId` 用来给 `<section>` 起锚点，`num` 是章节序号。
 */
function itemsSection(items: readonly ItemDef[], opts: { id: string; num: string; title: string; intro: string }): string {
  if (items.length === 0) return '';
  return `
    <section id="${esc(opts.id)}">
      <h2><span class="sec-num">${opts.num}</span>${esc(opts.title)}</h2>
      <p>${opts.intro}</p>
      ${itemsTableOnly(items)}
    </section>`;
}

/** 物品表的"表格部分"（不带 section/h2 外壳；给 groupBook 这种已经有节的地方用） */
function itemsTableOnly(items: readonly ItemDef[]): string {
  const EQUIP = new Set(['gear', 'main', 'sub', 'plate', 'system', 'device']);
  const equip = items.filter((d) => EQUIP.has(d.slot));
  const rest = items.filter((d) => !EQUIP.has(d.slot));
  const row = (d: ItemDef): string => {
    const mods = itemModsText(d);
    /* 「需条件」不只看 `ItemDef.useProblem`，还要看物品能力的 `canUse` */
    const needsCond = !!d.useProblem || !!abilityById(d.ability ?? '')?.hooks?.canUse;
    const note = [needsCond ? '需条件' : '', d.consume ? '用后消失' : '', d.visible === 'never' ? '对手不可见' : '']
      .filter(Boolean).join(' · ');
    const slot = MANUAL_SLOT_NAMES[d.slot] ?? d.slot;
    const active = d.activate === 'active' ? '主动生效' : '被动生效';
    const desc = `${[mods, d.summary].filter(Boolean).join(' · ')}${note ? `（${note}）` : ''}`;
    /*
     * 物品行的锁（2026-12-31 用户：「物品表……也没有'锁住'」）：
     * 这个物品所属扩展的 `manualNotes` 里有 `## <物品名> <!-- unlock: … -->` 且没通关
     * → 整行都涂黑（名字/槽位/生效/说明），开发版不涂黑。
     */
    const gate = lockState.forceOpen ? undefined : itemManualGate(d, new Set());
    if (gate) {
      /* 2026-12-31 用户：「物品表……也没有'锁住'」——整行黑着，**名称格也要锁**（原来
       * 只有槽位/生效/说明三格锁，名字原样露着）；解锁后由页面脚本按 `.m-gate` 换回原文。 */
      const cell = (html: string) => `<td>${lockHtml(gate, html)}</td>`;
      return `<tr data-item="${esc(d.id)}" class="is-locked">
      <td class="name">${lockHtml(gate, esc(d.name))}</td>
      ${cell(esc(slot))}
      ${cell(esc(active))}
      <td class="traits">${lockHtml(gate, esc(desc))}</td>
    </tr>`;
    }
    return `<tr data-item="${esc(d.id)}">
      <td class="name">${esc(d.name)}</td>
      <td class="nowrap">${esc(slot)}</td>
      <td class="nowrap">${esc(active)}</td>
      <td class="traits">${esc(desc)}</td>
    </tr>`;
  };
  const table = (title: string, list: ItemDef[]): string => (list.length === 0 ? '' : `
      <h4>${title}（${list.length} 件）</h4>
      <table class="item-table">
        <thead><tr><th>名称</th><th class="nowrap">槽位</th><th class="nowrap">生效</th><th>说明</th></tr></thead>
        <tbody>${list.map(row).join('')}</tbody>
      </table>`);
  return `${table('装备类', equip)}${table('丹药 / 藏书 / 法器', rest)}`;
}

/** 核心本体的物品（远征装备；`owner:'core'`，**不含扩展专属**——那是 `packId` 标了扩展的） */
function coreItems(): ItemDef[] {
  const seen = new Set<string>();
  const out: ItemDef[] = [];
  for (const d of allItemDefs()) {
    if (d.owner !== 'core' || d.id === 'cargo:seal' || seen.has(d.id)) continue;
    /* 扩展专属的核心装备（有 packId）归对应扩展册：这里不列 */
    const it = ITEMS[d.id];
    if (it && 'packId' in it && it.packId) continue;
    seen.add(d.id);
    out.push(d);
  }
  return out;
}

/**
 * 某扩展（含子条目）声明的物品：**直接读 `Expansion.items`**（注册表 `defs` 只收
 * 显式 `registerItem` 过的；扩展声明的物品靠 `Expansion.items` 存在，不能只看注册表）。
 */
function itemsForExpansion(expansionId: string): ItemDef[] {
  const seen = new Set<string>();
  const out: ItemDef[] = [];
  for (const e of EXPANSIONS) {
    const own = e.id === expansionId ? (e.items ?? []) : [];
    const subs = (e.subRules ?? []).filter((r) => r.id === expansionId).flatMap((r) => r.items ?? []);
    for (const d of [...own, ...subs]) {
      /* 验收探针物品（hidden）不进规则书物品表 */
      if (d.hidden === true) continue;
      if (seen.has(d.id)) continue;
      seen.add(d.id);
      out.push(d);
    }
  }
  /* 远征装备里标了 `packId` 属于这个扩展的（核心本体物品）：算这个扩展的 */
  for (const d of allItemDefs()) {
    if (d.owner !== 'core' || seen.has(d.id)) continue;
    const it = ITEMS[d.id];
    if (it && 'packId' in it && it.packId === expansionId) {
      seen.add(d.id);
      out.push(d);
    }
  }
  return out;
}

/**
 * 生成单个大包的正文。`dev` 是"开发版"（不涂黑）：开发版交给
 * `manual-dev-pack-<id>.html`——作者从开发者模式进去看到的就是完整的规则书。
 */
function packBookHtml(e: Exp, dev = false): { book: Book; hasGate: boolean } {
  resetTerms();
  lockState.forceOpen = dev;
  lockState.unlocks = dev ? undefined : e.manualUnlocks;
  lockState.lockedTermGates = new Map();
  lockState.currentUnit = null;
  const units = liveUnits(e);
  const eras = [...new Set(units.map((u) => u.era))].sort((a, b) => a - b);
  const reqNames = (e.requires ?? [])
    .map((id) => EXPANSIONS.find((x) => x.id === id)?.name ?? id)
    .join('、');
  // 冲突与联动也印在书头：规则书是查关系的地方，不该只写"前置"这一种
  const clashNames = conflictIdsOf(e.id)
    .map((id) => EXPANSIONS.find((x) => x.id === id)?.name ?? id)
    .join('、');
  const linkNames = (e.recommends ?? [])
    .map((id) => EXPANSIONS.find((x) => x.id === id)?.name ?? id)
    .join('、');

  // 大包自己的「补充规则」。以前只有合册会印，单独成册的包反而漏掉
  /*
   * `manualNotes` 里以 `## ` 开头的一条是**小节标题**（和合册里的 noteSectionsOf 同一个
   * 约定，见下面注释）——这里内联拆，让收容册的「粉末雨」「增殖蜡像」变成 h4 小节标题，
   * 而不是把 "## ..." 当普通条目印出来（2026-12-17 修）。
   */
  const packNotes = e.manualNotes ?? [];
  const noteSections: Array<{ title: string | null; lines: string[] }> = [];
  for (const n of packNotes) {
    const m = /^##\s+(.+)$/.exec(n.trim());
    if (m) noteSections.push({ title: m[1]!, lines: [] });
    else {
      if (noteSections.length === 0) noteSections.push({ title: null, lines: [] });
      noteSections[noteSections.length - 1]!.lines.push(n);
    }
  }
  /*
   * 小节标题的锁：标题行本身带 `## 标题 <!-- unlock: 关卡 -->`，或用
   * `'## 标题 \u0000'`？统一走同一条标记语法（2026-12-19）：
   *   `## 增殖蜡像 <!-- unlock: level:containment-02-wax -->`
   * 没写标记的标题永远显示。标题里的标记取出来再渲染；带标记就整块锁。
   */
  /*
   * 2026-12-31：包 `manualNotes` 里同名小节的**解锁门由子条目接管**——
   * 包那边只剩「## 破晓之时 <!-- unlock: -->」（空锁=永远锁，旧文案），
   * 真正的门写在世界规则子条目自己的 `manualNotes`（`<!-- unlock: level:containment-05b-dawntime -->`）。
   * 同一个小节名两边都有时，标题和每一条都用**子条目的门**（子条目的 `noteBody` 已各自带标记）。
   */
  const subRuleGateByTitle = new Map<string, ManualGate | undefined>();
  for (const r of e.subRules ?? []) {
    const first = (r.manualNotes ?? [])[0] ?? '';
    if (!first.trim().startsWith('## ')) continue;
    const t = takeMark(first).text.replace(/^##\s*/, '').trim();
    if (t) subRuleGateByTitle.set(t, takeMark(first).gate);
  }
  const notesHtml = noteSections.length > 0
    ? noteSections
        .map((sec) => {
          const title = sec.title ? takeMark(sec.title).text.replace(/^##\s*/, '').trim() : '';
          const takeover = title ? subRuleGateByTitle.get(title) : undefined;
          let head = sec.title ? `<h4>${headingBody(sec.title)}</h4>` : '';
          if (takeover !== undefined && title) {
            head = lockState.forceOpen
              ? `<h4>${rich(title)}</h4>`
              : `<h4>${lockHtml(takeover, rich(title))}</h4>`;
          }
          const list = sec.lines.length
            ? `<ul class="pack-notes">${sec.lines.map((l) => {
                if (takeover !== undefined && !lockState.forceOpen) {
                  // 同名小节的门以子条目为准：整条按那个门锁（空锁=永远锁放行）
                  const { text } = takeMark(l);
                  const html = rich(text);
                  return `<li>${takeover.length ? lockHtml(takeover, html) : html}</li>`;
                }
                return `<li>${noteBody(l)}</li>`;
              }).join('')}</ul>`
            : '';
          return `${head}${list}`;
        })
        .join('')
    : '';
  /*
   * 2026-12-24 R4 / D 步：子条目（`Expansion.subRules`，世界规则型收容物）现在也要
   * 能带 `manualNotes`——以前只印子条目的 `summary`，`manualNotes` 直接被丢掉，
   * 「半衰期」这类规则在规则书上就只剩一句话。子条目的 `notes` 接在包自己的 notes 之后，
   * 每条一个小标题（h4，跟包自己的 `## 标题` 同一套 `headingBody` / `noteBody`、
   * 同一套 `<!-- unlock: … -->` 标记）；不带 `manualNotes` 的子条目不出任何东西。
   */
  /*
   * 子条目（`Expansion.subRules`，世界规则型收容物）的补充规则：
   * 2026-12-30 用户：世界规则类也是明牌——子条目的**引言（名字+summary）**和它的
   * `manualNotes` 都按同一个解锁标记锁（锁着时名字、引言、每一条都是黑块）；
   * 没写 `manualNotes` 的子条目不出任何东西（不印引言）。
   *
   * 2026-12-31 用户：「破晓之时的描述分散在两个位置了」——同一个 `## 破晓之时` 小节
   * 在规则书里出现了两次（一次来自包 `manualNotes`，一次来自子条目自己的
   * `manualNotes` + 引言）。现在**子条目有 `manualNotes` 时只由子条目出**（引言 +
   * 它的补充规则），包 `manualNotes` 里同名的 `## 标题` 小节不再重复印；
   * 包 `manualNotes` 里没登记同名小节的（如 `tactics` 子条目）照旧走 `lockedSubIntro` + `subRuleNotesHtml`。 */
  const noteSectionTitles = new Set(
    noteSections.map((s) => (s.title ? takeMark(s.title).text.replace(/^##\s*/, '').trim() : '')).filter(Boolean),
  );
  const subRuleSections = (e.subRules ?? [])
    .filter((r) => (r.manualNotes ?? []).length > 0)
    .map((r) => {
      /*
       * 只出**包 `manualNotes` 里没登记同名小节**的子条目（带引言 + 它的补充规则）。
       * 同名小节已在包里（如「半衰期」「破晓之时」）→ 由包那一条负责出
       * （`headingBody` / `noteBody`），这里仅把子条目带来的**不带 `##` 标题**的补充行
       * 接在同名小节后面（不重复印标题/引言）；`tactics` 这类包 `manualNotes` 没写的
       * 照旧走「引言 + 自己的补充规则」那一套。
       */
      const first = (r.manualNotes ?? [])[0] ?? '';
      const ownTitle = takeMark(first).text.replace(/^##\s*/, '').trim();
      const hasTitle = first.trim().startsWith('## ');
      const gate = subRuleNoteGate(r);
      const nameHtml = gate ? lockHtml(gate, esc(r.name)) : esc(r.name);
      const sumHtml = gate ? lockHtml(gate, rich(r.summary)) : rich(r.summary);
      if (hasTitle && ownTitle && noteSectionTitles.has(ownTitle)) {
        // 只补子条目里没有标题的补充行（包的同名小节已经出了标题）
        const extra = (r.manualNotes ?? []).slice(1).filter((l) => !l.trim().startsWith('## '));
        if (extra.length === 0) return '';
        const lines = extra.map((l) => `<li>${noteBody(l)}</li>`).join('');
        return `<ul class="pack-notes subrule-extra">${lines}</ul>`;
      }
      const notes = subRuleNotesHtml(r);
      return `<h4>${nameHtml}</h4><p>${sumHtml}</p>${notes}`;
    })
    .join('');
  const allNotesHtml = `${notesHtml}${subRuleSections}`;

  // 装甲两包多一节装备表：装配坞里能看，但开局前查数值也得有地方
  const armorMods = e.id.startsWith('armor-') ? armorModuleSection() : '';
  /*
   * R3 物品层 J 步：本扩展的**物品表**（`Expansion.items` + 标了 packId 的远征装备）。
   * 装甲两包除了上面的模块表，还有一件"核心装备"（外骨骼反应框架 / 微型聚变核心）；修真/奇幻在
   * 合册里由 groupBook 统一出。这里只出这一个扩展自己的。
   */
  const packItems = itemsForExpansion(e.id);
  const packItemsHtml = packItems.length > 0
    ? itemsSection(packItems, {
        id: 'pack-items',
        num: armorMods ? '04' : '03',
        title: '物品表',
        intro: '这个扩展带来的物品（定义写在 `Expansion.items` 里，和面板同源）。',
      })
    : '';
  const nav = `
    <a href="#pack-intro">1. 简介</a>
    <a href="#pack-units">2. 兵种表</a>
    ${armorMods ? '<a href="#pack-mods">3. 装备表</a>' : ''}${packItemsHtml ? `<a href="#pack-items">${armorMods ? '4' : '3'}. 物品表</a>` : ''}
    <a href="#pack-terms">${armorMods ? (packItemsHtml ? '5' : '4') : (packItemsHtml ? '4' : '3')}. 机制词条</a>
  `;

  /*
   * 有没有"涂黑"的内容：兵种表和词条表是懒渲染（模板字面量在拼 body 时求值），
   * 所以先把 `notesHtml` 之外的部分拼出来，再看锁状态。最简单的判据：生成完
   * 之后看 body 里有没有 `data-gate`。
   */
  const body = `
    <section id="pack-intro">
      <h2><span class="sec-num">01</span>简介</h2>
      <p>${rich(e.summary)}</p>${allNotesHtml}
      <dl class="kv">
        <dt>兵种数量</dt><dd>${units.length} 个</dd>
        <dt>覆盖时代</dt><dd>${eras.length ? eras.map((n) => `${n}（${esc(ERAS[n - 1]?.name ?? '')}）`).join('、') : '—（不带兵种）'}</dd>
        ${reqNames ? `<dt>前置</dt><dd>需要先开「${esc(reqNames)}」</dd>` : ''}
        ${clashNames ? `<dt>冲突</dt><dd>不能和「${esc(clashNames)}」同时开：两套规则会互相拆台</dd>` : ''}
        ${linkNames ? `<dt>联动</dt><dd>和「${esc(linkNames)}」一起开才完整（不是前置，单开少一部分内容）</dd>` : ''}
      </dl>
      ${PACK_NOTES[e.id] ?? ''}
    </section>

    <section id="pack-units">
      <h2><span class="sec-num">02</span>兵种表</h2>
      ${units.length ? mergedTable([e], 'era', false) : '<p class="era-meta">这个包不带兵种，只改规则——表就不用列了。</p>'}
    </section>

    ${armorMods}${packItemsHtml}

    <section id="pack-terms">
      <h2><span class="sec-num">${armorMods ? (packItemsHtml ? '05' : '04') : (packItemsHtml ? '04' : '03')}</span>机制词条</h2>
      ${termTable(takeTerms())}
    </section>
  `;

  /*
   * 有没有"涂黑"的内容：看最终正文里还有没有 `data-gate`。开发版（`dev`）
   * 用同一段渲染、只是把解锁表清空了，所以这里的分支对两版都自然成立。
   */
  const gated = body.includes('data-gate=');
  lockState.unlocks = undefined;
  lockState.lockedTermGates = new Map();
  lockState.currentUnit = null;
  lockState.forceOpen = false;
  return {
    book: {
      file: `public/manual-pack-${e.id}.html`,
      title: `时代与回旋镖 · ${e.name}`,
      subtitle: `扩展分册 · ${units.length ? `${units.length} 个兵种` : '只改规则'}`,
      nav,
      body,
      gated,
    },
    hasGate: gated,
  };
}

/* ---------------------------------------------------------------------------
 * 合册：把"同一套玩法的几个包"并成一本。
 *
 * 拆册的初衷是"没开的包别占版面"，但拆过头会走向反面：五个奇想包各成一本，
 * 同一段"魔法怎么算"要印五遍，玩家想在骑士和荒兽之间挑一个兵，
 * 得开五个标签页对着看。所以现在按**玩法系列**归册，而不是按包：
 *
 *   · 奇幻系列（法则 + 骑士团 + 荒兽 + 秘法 + 英雄）→ 一本
 *   · 时代兵备（青铜 + 铁器 + 火器 + 蒸汽 + 机械化 + 现代） → 一本
 *   · 其余大包（城郭与物料、季节与气候）               → 各自一本
 *
 * 判据仍是扩展自己的 id 前缀，写在下面这张表里——加一个新包不用改书单逻辑。
 * ------------------------------------------------------------------------- */

interface BookGroup {
  file: string;
  title: string;
  subtitle: string;
  /** 归属判据：扩展 id 以它开头，并且 scale 是 large */
  ids: readonly string[];
  kind: 'fantasy' | 'era';
  /** 开篇导读：这一册为什么这样编 */
  intro: string;
  // 各种扩展包各自的新规则
  rulesHtml?: string | (() => string); 
}

/* ---------------------------------------------------------------------------
 * 修真那一册的正文。
 *
 * 这段以前是一大坨手写死的 HTML，于是"改数值的人想不起来还有这段文字"就成了
 * 固定节目——手册上写着"4 级（金丹期）"，而 REALMS[4] 是元婴；写着"每 3 级 +1 格"，
 * 而代码是向上取整、1 级就 +1。
 *
 * 现在改成函数，一个数字都不手打：境界名取 REALMS，加成取 stats.ts 的
 * realm*Base / *ForRank，门槛取 expForRank，解锁位置直接读 unlocks.ts 的两张表。
 * 调完公式重跑 npm run manual 就同步，忘了重跑 CI 会红。
 * ------------------------------------------------------------------------- */

/** 境界 → 这一级解锁了什么（御空、灵体道果…） */
function cultivationUnlocksByRank(): Map<number, string[]> {
  const out = new Map<number, string[]>();
  const put = (rank: number, html: string) => {
    const box = out.get(rank) ?? [];
    box.push(html);
    out.set(rank, box);
  };
  /*
   * 「这里列了会获得的能力和技能，但是能力没有超链接到下面的机制词条」
   * ——这一列过去是纯文本（技能叫「御空」、能力叫「逆天者」），点了没反应；而逆天者 / 万邪不侵
   * 当时也没有词条。现在：
   *   · 能力 → `ref('ab-<id>')`（锚点在下面机制词条表的 t-ab-<id>，由 noteTerm 登记）；
   *   · 技能 → 动态词条（键 = 技能 id，等同名技能只登记一条，见 skillTerm）。
   */
  for (const { rank, skill } of CULTIVATOR_SKILL_UNLOCKS) put(rank, ref(skillTerm(skill), skill.name));
  for (const { rank, abilityId } of CULTIVATOR_ABILITY_UNLOCKS) put(rank, ref(`ab-${abilityId}`));
  return out;
}

/** 0.3 → 30，避开 0.3*100 = 30.000000000000004 这种浮点毛刺 */
function pct(x: number): number {
  return Math.round(x * 100);
}

function cultivationRules(): string {
  const unlocks = cultivationUnlocksByRank();

  // 青木剑的产地是"或"两条（森林 / 2 块灵田），拼文案和面板同一口径
  const woodNear = (
    Array.isArray(ARTIFACT_WOOD.produceNear) ? ARTIFACT_WOOD.produceNear : [ARTIFACT_WOOD.produceNear]
  )
    .filter((x): x is NonNullable<typeof x> => !!x)
    .map(nearText)
    .join('，或 ');

  // 寒水镜同理：水面/浅滩，或者灵泉（地图没水时的后路，2026-11-08 加到数据里）
  const waterNear = (
    Array.isArray(ARTIFACT_WATER.produceNear) ? ARTIFACT_WATER.produceNear : [ARTIFACT_WATER.produceNear]
  )
    .filter((x): x is NonNullable<typeof x> => !!x)
    .map(nearText)
    .join('，或 ');

  // 「各境界一览表」：13 列，表头和数据行都从这张表生成，加列时不会漏改一边。
  //
  // 列宽必须固定：这张表原来借用兵种总表的 .overview，而那个类把第 1 列钉成 17%、
  // 第 2 列 7%，结果「境界」只有一个数字却占了六分之一宽，看起来宽窄不一。
  // 这里的百分比按内容定：单个数字的列窄（境界 5%），长文本的列宽（特殊能力 14%）。
  const RANK_COLS: Array<[string, number]> = [
    ['境界', 5], ['修为', 8], ['名称', 6], ['生命', 9], ['护甲', 7], ['攻击', 8],
    ['真元', 6], ['次数', 6], ['溅射', 7], ['射程', 6], ['移动', 7], ['视野', 6],
    ['特殊能力', 19],
  ];
  const rankCols = RANK_COLS.map(([, w]) => `<col style="width:${w}%">`).join('');
  const rankHead = RANK_COLS.map(([name]) => `<th>${name}</th>`).join('');

  // 从 1 级开始：0 级（凡人）那行几乎全是 0，没有阅读价值。
  // 修为列 = 升到这一境所需的累计修为，即 expForRank(rank-1)。
  const rankRows = Array.from({ length: MAX_RANK }, (_, i) => {
    const rank = i + 1;
    return `
          <tr>
            <td class="name">${rank}</td>
            <td>${expForRank(rank - 1)}</td>
            <td>${REALMS[rank]}</td>
            <td>+${totalHpBonusForRank(rank)}</td>
            <td>+${realmArmorBase(rank)}</td>
            <td>+${realmAtkBase(rank)}</td>
            <td>${trueDamageForRank(rank)}</td>
            <td>${1 + extraAttacksForRank(rank)}</td>
            <td>+${splashForRank(rank)}</td>
            <td>+${realmRangeBase(rank)}</td>
            <td>+${moveForRank(rank)}</td>
            <td>+${realmVisionBase(rank)}</td>
            <td>${(unlocks.get(rank) ?? []).join(' · ') || '—'}</td>
          </tr>`;
  }).join('');

  return `
      <h3>修士流派</h3>
      <p>修士是一类特殊的单位，靠自身修为的提升获得力量。所有修士的晋升之路大致相同，但不同的流派在获取修为和战斗方式上大相径庭。</p>
      <ul>
        <li><b>炼气士</b>：古老修炼体系的探索者。他们没有花哨的招式，获取修为缓慢，是修真体系的基础模板。</li>
        <li><b>剑修</b>：以杀证道的新流派。他们极度擅长战斗，普攻的境界加成只有 ${SWORD_BASE_MUL} 倍，但能通过施展剑技和击杀敌人快速成长。</li>
        <li><b>体修</b>：用身体硬抗的一支。招牌是「金刚不坏」，受到的伤害按剩余血量减免，血越少越硬；境界加成也偏科：攻击 ×${BODY_ATK_MUL}，真元、移动、射程各 ×${BODY_TRUE_DAMAGE_MUL}，</li>
        <li><b>魔修</b>：以生灵为薪柴的一支。它几乎不靠打坐，战斗历练的<b>转化效率也只有 ${DRILL_CONV_BLOOD} 倍</b>，它主要的成长来自主动技能「血祭」，代价是每次都要烧掉−${BLOOD_RITE_LIFESPAN_COST} 年寿元，而且境界越高，同样的伤害折出的修为越少。</li>
      </ul>

      <h3>境界与修为</h3>
      <p>修士的属性不固定，总修为达标即可自动晋升境界。境界从 0 级（${REALMS[0]}）一路升到 ${MAX_RANK} 级（${REALMS[MAX_RANK]}）。境界越高，全属性同步增加。</p>

      <h4>如何获取修为（经验）</h4>
      <p>不同流派获取修为的途径不同：</p>
      <ul>
        <li><b>自然打坐</b>：每回合开始时自动获得。<br/>
          <span class="c">炼气士与体修：境界 + ${EXP_GROWTH_FLAT} 点，<b>0~2 期另有起步加成
          +${LOW_RANK_GROWTH[0]} / +${LOW_RANK_GROWTH[1]} / +${LOW_RANK_GROWTH[2]} 点</b>。
          剑修：上面那个数 ÷ 2（向下取整，最少 1 点）。魔修：固定 ${EXP_GROWTH_BLOOD} 点——他们不靠打坐。</span>
        </li>
        <li><b>战斗历练</b>：<b>造成伤害</b>就攒历练值，然后每回合自动转化一部分成修为。
          详见下面那一节。<br/>
          <span class="c">伤害 × ${DRILL_PER_DAMAGE} = 历练值；每回合最多转化 ${DRILL_DIGEST_BASE} + ${DRILL_DIGEST_PER_RANK} × 境界 点。</span>
        </li>
      </ul>

      <h4>战斗历练与消化</h4>
      <p>战斗给<b>历练值</b>。历练值要经过每一回合的<b>消化</b>才变成修为。</p>
      <ol>
        <li><b>伤害 → 历练值</b>。每点伤害换 ${DRILL_PER_DAMAGE} 点历练，主目标和溅射都算。
          打得多攒得多，<b>但历练值有上限</b>：${DRILL_STOCK_BASE} + ${DRILL_STOCK_PER_RANK} × 境界。</li>
        <li><b>消化历练值 → 修为</b>。自己回合开始时，自动把仓库里最多
          ${DRILL_DIGEST_BASE} + ${DRILL_DIGEST_PER_RANK} × 境界 点历练转成修为经验。</li>
      </ol>

      <h4>转化效率</h4>
      <ul>
        <li><b>炼气士 / 体修</b>：1 点历练 → 1 点修为。</li>
        <li><b>剑修</b>：1 点历练 → ${DRILL_CONV_SWORD} 点修为。</li>
        <li><b>魔修</b>：1 点历练 → ${DRILL_CONV_BLOOD} 点修为。</li>
      </ul>

      <div class="callout">
        <b>境界顿悟：</b>境界提升不仅是数值的暴涨，更是对天地法则的明悟。修士达到特定境界时会自动领悟新的技能、获得新的能力——具体几级解锁什么，见下一张表的最后一列。
      </div>

      <h3>各境界一览表</h3>
      <p>表里只有两个<b>累计值</b>：「修为」是升到这一境所需的总修为，「生命」是从 0 级一路突破上来的总和。
        其余除「次数」外都是<b>境界带来的增量</b>：兵种自己还有基础值（射程、移动、视野各自的基础见兵种总表），实际值 = 基础 + 增量。
        剑修的增量还要再乘 ${SWORD_BASE_MUL}（施展剑气纵横时 ${SWORD_SWEEP_MUL}）；灵体另有折算，见后面「灵体形态」。
        体修的增量按「攻击 ×${BODY_ATK_MUL}、真元 ×${BODY_TRUE_DAMAGE_MUL}、移动 ×${BODY_MOVE_MUL}、射程 ×${BODY_RANGE_MUL}」折算，其余照表。</p>
      <div class="scroll-x">
        <table class="rank-table">
          <colgroup>${rankCols}</colgroup>
          <thead>
            <tr>${rankHead}</tr>
          </thead>
          <tbody>${rankRows}
          </tbody>
        </table>
      </div>
      <p class="era-meta">注：「次数」写的是总数，已含基础的 1 次。「真元」「溅射」见下方各自的段落。
        0 级（${REALMS[0]}）没有列出：那一行几乎全是 0，只有「次数」是 1。</p>

      <h3>逆天者与天人五衰</h3>
      <p>修士突破时天象外泄，藏不住。带「逆天者」的修士每突破一次，它的位置会在地图上被点亮一格一回合：</p>
      <h4>天人五衰</h4>
      <p>逆天者的修士同时背负「<b>天人五衰</b>」——一个 <b>3 级负面状态</b>，层数就是寿元的倒计时：</p>
      <ul>
        <li><b>层数 = 当前境界的寿元长度</b>。</li>
        <li><b>每回合 −1</b>，层数到 <b>0 立刻寿尽</b>。</li>
        <li><b>晋级拖延倒计时</b>：每次晋级，层数按寿元增量增加（一般 +${LIFESPAN_PER_RANK} 层）。</li>
      </ul>

      <h3>御空</h3>
      <p>当修士到达 <b>${SKY_STEP_RANK} 级（${REALMS[SKY_STEP_RANK]}期）</b> 时，即可初步掌控灵力，实现低空悬浮。</p>
      <ul>
        <li><b>释放方式</b>：主动切换，不占用本回合的攻击次数。</li>
        <li><b>释放条件</b>：每次切换消耗 <b>1 点移动力</b>，且每回合只能使用一次。</li>
        <li><b>技能效果</b>：在空中与地面切换。</li>
      </ul>

      <h3>剑气纵横</h3>
      <p>向正方向释放一道剑气。</p>
      <ul>
        <li><b>释放方式</b>：点击一个方向，挥出一道直线剑气（四方向吸附，斜着点也会自动归到最近的正方向）。</li>
        <li><b>释放条件</b>：消耗 <b>1 次攻击次数</b>。</li>
        <li><b>攻击范围</b>：基础 ${SWEEP_BASE_REACH} 格，境界每满 ${SWEEP_REACH_STEP} 级再 +1 格——<b>向上取整</b>，所以 1 级就已经是 ${sweepReachForRank(1)} 格，${MAX_RANK} 级是 ${sweepReachForRank(MAX_RANK)} 格。</li>
        <li><b>伤害效果</b>：对路径上的所有敌人和城市造成一次完整伤害，境界加成按 ${SWORD_SWEEP_MUL} 倍结算。</li>
        <li><b>修为获取</b>：挥剑本身 +${SWEEP_EXP_CAST} 修为（落空也给），每命中一个目标（人或城）再 +${SWEEP_EXP_PER_HIT}。</li>
      </ul>

      <h3>血祭</h3>
      <p>魔修的立身之本：以自己为圆心，抽取周围一圈所有活物的精血。</p>
      <ul>
        <li><b>释放方式</b>：按一下立刻结算，不需要选点——<b>站哪儿</b>才是要算的事。</li>
        <li><b>释放条件</b>：消耗 <b>1 次攻击次数</b>；没有冷却，攻击次数够就能连放。</li>
        <li><b>攻击范围</b>：半径 ${BLOOD_RITE_RADIUS_BASE} 格起（四邻一圈，含斜角），
          境界每满 ${BLOOD_RITE_RADIUS_STEP} 级再 +1 格——${MAX_RANK} 级是
          ${bloodRiteRadiusForRank(MAX_RANK)} 格。</li>
        <li><b>不分敌我</b>：范围内的单位全部挨一下完整伤害（护甲、真元、守御阵转移照常生效），
          友军和敌军一视同仁、<b>也能被抽死</b>。代价是献祭自家兵同样能拿到击杀奖励——
          这是魔修明知故犯的路数。</li>
        <li><b>修为</b>：按"实际打掉的伤害"折算。0 级每点伤害折
          ${Math.round(bloodRiteExpMul(0) * BLOOD_RITE_EXP_PER_DAMAGE * 100)}%，境界每高 1 级按 1 ÷ (1 + ${BLOOD_RITE_EXP_DECAY} × 境界) 衰减——
          ${MAX_RANK} 级只剩 ${Math.round(bloodRiteExpMul(MAX_RANK) * BLOOD_RITE_EXP_PER_DAMAGE * 100)}%。友军那部分伤害只按
          ${Math.round(BLOOD_RITE_ALLY_EXP_MUL * 100)}% 折算。<b>这条修为不走历练仓库、直接进修为</b>
          （所以不受消化上限限制），但伤害溢出的部分不算（打残血小兵不会更划算）。
          打敌人的伤害另外照常换成<b>战斗历练</b>进仓库（打自己人不算战斗、不攒）。</li>
        <li><b>代价</b>：每次释放扣 ${BLOOD_RITE_LIFESPAN_COST} 层「天人五衰」。</li>
      </ul>

      <h3>阵法</h3>
      <p>阵法是<b>建筑</b>：不能移动、会被摧毁、会挡路。攻击力一律为 0，靠光环改数值、
        或者干脆替友军挨打来发挥作用。建造阵法要专门的阵师，阵师自己也要耗灵石。</p>
      <ul>
        <li><b>杀伐阵</b>：半径 ${KILL_AURA_RADIUS} 内友军攻击 <b>×${(1 + KILL_AURA_BASE_PCT).toFixed(1)}</b>。
          身边站着修士时，半径扩到 <b>${KILL_AURA_RADIUS_EMPOWERED}</b>，加成变成
          <b>1 + (守阵者境界 + 1) ÷ 10</b>——0 级修士守着仍是 ×${(1 + killAuraBonusOf(0)).toFixed(1)}，
          ${MAX_RANK} 级修士守着是 ×${(1 + killAuraBonusOf(MAX_RANK)).toFixed(1)}。</li>
        <li><b>封印阵</b>：半径 ${SEAL_AURA_RADIUS} 内敌军移动力 <b>×${SEAL_MOVE_PCT}</b>（向下取整），
          再由守在阵边的修士<b>按其境界扣掉同样多的格数</b>。所以 0 级修士守着等于没加成，
          1 级修士就能把 2 移的单位压到 0；<b>被压到 0 的单位这一回合完全无法行动</b>——
          不能走、不能攻击、不能放技能。</li>
        <li><b>传送阵</b>：主动技能「挪移」，全图选点，把阵周围 ${TELEPORT_RADIUS} 格内的单位
          与落点周围 ${TELEPORT_RADIUS} 格内的单位<b>整体对调</b>，耗 ${TELEPORT_COST} 灵石，每回合一次。
          占地超过一格的大单位不参与；地形站不住、落点被占满时整次作废——
          <b>灵石照扣，这一回合也不能再传</b>（战报只说「传送阵过载」）。
          <b>而且这一步撤不回来</b>：只要落点按下去了，灵石和这一次施放就成了定局，
          「撤回一步」也回不到传送之前——本回合之前走过的棋会一起定死
          （之后继续走子仍然可撤）。不管成没成，战报都会留一句「${TELEPORT_RIFT_LOG}」，
          看见它就知道这一步已经收不回去了。</li>
        <li><b>守御阵</b>（${GUARD_FORMATION.maxHp} 血 / ${GUARD_FORMATION.armor} 护甲）：
          半径 <b>${GUARDIAN_RADIUS}</b> 内的友军——<b>包括友军建筑</b>——受到伤害时，
          这一下改由守御阵承受。<b>只转伤害，不转移「被命中」这件事</b>：原目标一滴血不掉，
          所以照常反击，中毒、减速、击退也仍然结算在他身上；中毒/灼烧这种"状态自己扣的血"、
          单位自身损耗、以及对城池的攻城伤害都不转。有多座阵时取<b>最近</b>的一座，
          且一次伤害<b>只转移一次</b>，不会在两座阵之间踢皮球。
          阵被摧毁后，伤害就落回原目标自己身上。</li>
        <li><b>守御阵的续航</b>：阵每掉一次血，立刻从<b>相邻的自家修士</b>中境界最高的那位抽血补自己——
          每 <b>1 点修士生命</b>换 <b>${GUARDIAN_HEAL_PER_HP} × 境界</b> 点阵血；
          每回合最多抽 <b>境界 × ${GUARDIAN_DRAIN_CAP_PER_RANK}</b> 点修士生命（0 级修士没有额度），
          修士<b>至少留 1 点血，不会被吸死</b>。
          举例：3 级修士守阵、阵挨 20 点，本回合最多抽 3 点、只回 9 点——<b>补不满，会持续磨损</b>，
          所以得轮换守阵的人。没有「弃守」按钮，<b>把修士挪走，阵立刻断粮</b>。</li>
      </ul>
      <p class="era-meta">注：多个光环阵法重叠不叠乘，取最强的一条；「守阵者」取相邻的<b>自家</b>修士里
        <b>境界最高</b>的那个（同境界取血量最多的），
        传送阵自己也在「阵周围」的范围里，所以它<b>会跟着一起挪到落点</b>；两片区域重叠时，
        同时挨着两边的单位只算在源侧（加矢量，不减矢量）。</p>

      <h3>宗门大殿</h3>
      <p>${SECT.name}是<b>时代 ${SECT.era}</b> 的 <b>2×2</b> 大建筑（${SECT.maxHp} 血 / ${SECT.armor} 甲），由执事修建。
        它自己不打架、不产资源，两个功能全挂在<b>贴着它站的修士</b>身上——所以它该修在修士堆里。</p>
      <ul>
        <li><b>招募弟子</b>：相邻站着一位 <b>${SECT_MASTER_MIN_RANK} 期（筑基）以上</b>的己方修士，
          就能用<b>灵石</b>招出<b>同一种</b>修士（新弟子从 0 期入门）。
          四个流派都可以，但敌方修士不算师父；名单是灰着列出来的，缺什么直接写在按钮上
          （"附近没有 ${SECT_MASTER_MIN_RANK} 期以上的剑修师傅"）。</li>
        <li><b>招募价</b>：按该兵种金币价的 <b>1/10</b> 折成灵石——
          ${CULTIVATOR.name} ${sectRecruitStone(CULTIVATOR.cost)}、${BODY_CULTIVATOR.name} ${sectRecruitStone(BODY_CULTIVATOR.cost)}、
          ${SWORD_CULTIVATOR.name} ${sectRecruitStone(SWORD_CULTIVATOR.cost)}、${BLOOD_CULTIVATOR.name} ${sectRecruitStone(BLOOD_CULTIVATOR.cost)}。
          兵种调价时招募价自动跟着走，不会出现"剑修涨了、宗门还按原价卖"。
          <b>城市产线照旧收金币</b>：灵石这条只属于宗门。</li>
        <li><b>传承</b>：贴着宗门打坐的修士，修炼效率
          <b>× (相邻最高境界 − 自己 − 1)</b>，最低 ×1。
          所以<b>差 3 层才开始有加成</b>：${SECT_MASTER_MIN_RANK} 期师父带 0 期徒弟算下来还是 ×1（白搭），
          3 期才 ×2。有加成的修士面板上会写「宗门传承 ×N」和"每轮 +多少修为"——
          不写的话玩家永远看不见师父站旁边有没有用。</li>
        <li><b>互相绑死</b>：师父走开 = 宗门停产；弟子走开 = 吃不到传承。
          多个宗门<b>不叠乘</b>，取最强的一条（和所有光环同口径）。</li>
        <li><b>2×2 的代价</b>：四格一起挡路、一起挨打；选址要求四格全空且地形可建，
          所以<b>城里基本放不下</b>（城里只要有一个驻军就占掉一格）。
          建造距离按"整块地到工匠最近的一格"算，不必拿左上角去凑。</li>
      </ul>

      <h3>藏经阁与法术</h3>
      <p>法器和灵泉是"外物"，法术则是修士<b>自己身上</b>的东西。它和流派技能、境界技能长得一样
        （都在技能栏里），但有三条不同：<b>只能学、要花灵力、占法术位</b>。</p>
      <ul>
        <li><b>灵力</b>：每个修士自己一池子，不是国库的灵石。上限
          <b>${manaLimitForRank(0)} / ${manaLimitForRank(9)}</b> 点（0 期 / 9 期），
          每回合开始回 <b>${MANA_REGEN}</b> 点。数值全是整十，方便以后细调。</li>
        <li><b>法术位</b>：<b>⌊境界 ÷ 2⌋</b>——这是<b>一个修士</b>能记住几门法术。
          所以 <b>0～1 期一个法术位都没有</b>，新招的弟子要先修炼才谈得上"学法术"。
          流派技能（剑气纵横、血祭）和境界技能（御空）<b>不占</b>法术位。</li>
        <li><b>研发额度</b>：<b>${RESEARCH_BASE_SLOTS > 0 ? `${RESEARCH_BASE_SLOTS} + ` : ''}${LIBRARY_SPELL_SLOTS} × 生效中的藏经阁</b>——
          这是<b>整个阵营</b>能掌握几门法术。它和法术位是两件事：
          额度决定"本方知道几门"，法术位决定"某个修士记得住几门"。
          所以一座藏经阁能让全宗门多认两门法术，但不会让某个筑基修士多背一门。</li>
        <li><b>${SCRIPTURE_PAVILION.name}</b>（${SCRIPTURE_PAVILION.era} 代，${SCRIPTURE_PAVILION.cost} 金 +
          ${SCRIPTURE_PAVILION.costRes?.['spirit-stone'] ?? 0} 灵石，${SCRIPTURE_PAVILION.maxHp} 血 /
          ${SCRIPTURE_PAVILION.armor} 甲）：<b>只能建在自家宗门旁边</b>，每一座给本阵营
          <b>+${LIBRARY_SPELL_SLOTS} 点研发额度</b>——所以<b>没有藏经阁就一门法术都研发不了</b>。
          没有数量上限，宗门周围的空地就是上限。
          <b>宗门一被拆，这座楼立刻失效</b>：额度没了，也读不了书。</li>
        <li><b>研发</b>：选中自家的<b>宗门大殿</b>，在「研发」里花灵石把一门法术写进本方藏书目录
          （每门 <b>${RESEARCH_STONE_COST}</b> 灵石，只收灵石）。额度满了、灵石不够都会灰着写原因。</li>
        <li><b>遗弃</b>：研发过的法术在同一个面板的「遗弃」里可以划掉，<b>腾出研发额度</b>。
          这一步<b>会弹确认框</b>（误点一次就少一门法术，代价太大）。
          <b>已经学会的修士不受影响</b>——那属于遗忘，是静心阁的事。</li>
        <li><b>怎么学</b>：把修士挪到生效中的藏经阁旁边，选中它，在「研修」里点
          <b>研读「某某」</b>。本方没研发过、<b>境界不够</b>（有些法术有境界门槛）、
          法术位满了、流派不符、没站在藏书楼旁边，
          按钮会灰着并写清原因。</li>
        <li><b>${SILENT_PAVILION.name}</b>（${SILENT_PAVILION.cost} 金 +
          ${SILENT_PAVILION.costRes?.['spirit-stone'] ?? 0} 灵石，${SILENT_PAVILION.maxHp} 血 /
          ${SILENT_PAVILION.armor} 甲）：藏经阁的<b>对称件</b>——同样 1×1、同样只能贴着自家宗门。
          站在旁边的修士可以<b>忘掉</b>一门已学的法术，<b>腾出法术位</b>。
          这一步会弹确认框；忘掉之后回藏经阁还能<b>重新学</b>（研发没丢），
          所以"换一门法术"的代价是走两趟路，不是重练。</li>
      </ul>

      <!--
        法术一览：**从 SPELLS 生成**，不再手写。

        为什么改：上面那三段是"导读"，写给第一次接触这个包的人；但法术一旦
        做到几十门，手写必然漏——加了一门新法术、手册里没有，玩家就永远
        不知道它存在，而且这种漏没有任何测试会红。所以清单交给注册表出。

        文案直接用 SkillDef.summary：它本来就是"印在按钮上、玩家点之前要能
        看懂"的那句话，和界面说的是同一份，不会两处对不上。
      -->
      <h3>法术一览</h3>
      <table>
        <thead><tr><th>法术</th><th>说明</th><th>灵力</th><th>研发</th><th>门槛</th></tr></thead>
        <tbody>
          ${SPELLS.map((sp) => {
            const rank = sp.minRank ?? 0;
            return `<tr><td class="name">${esc(sp.skill.name)}</td><td>${rich(
              sp.skill.summary,
            )}</td><td>${sp.cost}</td><td>${researchCostOf(sp)} 灵石</td><td>${
              rank > 0 ? `${rank} 期` : '—'
            }</td></tr>`;
          }).join('')}
        </tbody>
      </table>

      <h3>灵气浓度</h3>
      <p>每个格子有一个 <b>0～${QI_MAX}</b> 的灵气浓度。它不是贴在地形上的固定标签，
        而是<b>每回合都在流动</b>的场：源头持续注入，浓处往稀处渗，越远越淡。
        修士就站在这个场里吸灵力。</p>
      <ul>
        <li><b>每回合四步</b>：源汇注入 → 向四邻扩散（按梯度）→ 损耗
          <b>${Math.round(QI_DECAY * 100)}%</b> → 截断在 0～${QI_MAX}。
          扩散看的就是"邻居减自己"——浓的地方往外流，稀的地方被灌满，不用额外算梯度场。</li>
        <li><b>源与汇</b>：高山 <b>+${QI_TERRAIN_SOURCE.mountain}</b>、
          森林 / 水域 <b>+${QI_TERRAIN_SOURCE.forest}</b>（自然，量很少）；
          ${SPIRIT_FIELD.name} <b>+${QI_BUILDING_SOURCE['cultivation-spirit-field']}</b>、
          ${SPIRIT_SPRING.name} <b>+${QI_BUILDING_SOURCE['cultivation-spirit-spring']}</b>（人工，像样）；
          <b>${SPIRIT_MINE.name}是汇 ${String(QI_BUILDING_SOURCE['cultivation-spirit-mine']).replace('-', '−')}</b>
          ——"吸天地灵气凝结出灵石"，所以它周围会越来越荒。</li>
        <li><b>源不是"自己满、旁边零"</b>：扩散会把浓度摊成一个从中心往外递减的<b>丘</b>。
          实测一张 16×16 的常规地图上，水域边上的林子常年三四十，
          再往外两格就只剩个位数——<b>灵气是局部的，不是全图平铺的</b>。</li>
        <li><b>修士吸取</b>：每回合开始，灵力没满就从脚下抽。
          抽多少 = <b>缺口 × ${Math.round(QI_ABSORB * 100)}%</b>，
          但一次最多抽走格子的一半——防止一个修士路过把泉眼抽干。
          所以"灵力越少吸得越快"是自动成立的，不用另写一条规则。</li>
        <li><b>反向外漏</b>：脚下浓度低于 <b>${QI_LEAK_THRESHOLD}</b> 时，灵力会往环境里漏，
          最多 ${QI_LEAK_MAX} 点；<b>境界每高一层，漏得少一成</b>——9 期基本不漏。
          也就是说，把低阶弟子扔在荒地里，他的灵力是<b>存不住</b>的。</li>
        <li><b>拆掉源不会瞬间清零</b>：浓度只是不再补充，按扩散和损耗慢慢退回去。
          灵矿被拆了，它抽干的那片地也要过一阵才缓过来。</li>
        <li><b>看视野内的浓度</b>：顶栏那个「灵气」按钮——<b>悬停</b>就在棋盘上铺一层
          五档绿（越深越浓），<b>移开自动消失</b>；<b>点一下钉住</b>，这时移开也留着，
          再点一下取消。染色<b>只铺在自己看得见的格子上</b>——
          灵气场是按整张图算的（对面一座灵田，四邻都会变浓），
          所以全图摊开就等于白送一张敌方建筑分布图。迷雾里留白，看不清才正常。</li>
      </ul>
      <p>在哪看：点一个<b>看得见的</b>空格子，侧栏写「灵气浓度 62 / 100（森林 +5）」；
        选中修士，灵力下面多一行「脚下灵气 62 / 100（每回合吸 7）」。
        雾里的格子不报这行——浓度是活数据，报出来就等于替你点了对面的灵田。</p>

      <h3>灵泉</h3>
      <p>${SPIRIT_SPRING.name}是<b>时代 ${SPIRIT_SPRING.era}</b> 的支援建筑（${SPIRIT_SPRING.maxHp} 血 /
        ${SPIRIT_SPRING.armor} 甲），由<b>管事</b>修建。它不产资源、不能攻击，
        唯一的作用是主动技能「泉涌」——回血在这套规则里是<b>要付钱的选择</b>，不是"站在旁边就有"的白给。</p>
      <ul>
        <li><b>泉涌</b>：恢复<b>四邻</b>（曼哈顿 ${SPRING_RADIUS} 格，不含斜角）内每个己方单位
          <b>${Math.round(SPRING_HEAL_RATIO * 100)}% 生命上限</b>，至少 1 点；每回合一次，不占用攻击次数。</li>
        <li><b>按实际回血量收费</b>：每 <b>${SPRING_HP_PER_STONE} 点</b>血收 <b>1 块</b>灵石，
          最低 ${SPRING_MIN_COST} 块。举例：一个 20 点血的单位每次回 ${springHealAmount(20)} 点、只收 1 块；
          元婴修士那种几十点血的单位回一次要好几块。
          <b>这条计费就是"高境界修士不能靠一口泉回成无敌"的那道闸</b>——血越厚，回一次越贵。</li>
        <li><b>灵石不足时整条技能降级</b>：每个单位只回 <b>${SPRING_FLOOR_HEAL} 点</b>，仍然收 ${SPRING_MIN_COST} 块；
          一块灵石都没有时按钮是灰的。不做"能回多少回多少"的比例折算——
          "满额"和"聊胜于无"必须是两个一眼能分清的状态。</li>
        <li><b>只治己方、只治伤员</b>：满血的、机械单位、正在施工的工地都不算；
          四邻一个伤员都没有时，按钮同样是灰的。</li>
        <li><b>它还是寒水镜的备用产地</b>：${ARTIFACT_WATER.name}原本只认水面/浅滩，而地图不保证有水。
          在炉子旁边立一座灵泉，同样炼得出寒水镜。灵泉是四代建筑，所以三代之前仍然得找水——
          这是有意的时代门槛。</li>
      </ul>

      <h3>炼丹与丹药</h3>
      <p>炼器和丹药是一对：<b>法器是摆在外面的实力</b>，<b>丹药是藏在兜里的底牌</b>。
        两者都不是兵，但走的路完全不同——法器是单位（会动、会挨打、对面看得见），
        丹药是消耗品（跟着人走、人死药灭、对面只能猜）。</p>
      <ul>
        <li><b>${ALCHEMY_FURNACE.name}</b>（${ALCHEMY_FURNACE.era} 代，1×1，
          ${ALCHEMY_FURNACE.cost} 金 + ${ALCHEMY_FURNACE.costRes?.['spirit-stone'] ?? 0} 灵石，
          ${ALCHEMY_FURNACE.maxHp} 血 / ${ALCHEMY_FURNACE.armor} 甲，执事修）：
          修士<b>站在它旁边</b>才炼得动。它不限选址（不像藏经阁要贴着宗门）——
          丹药是补给，前线后方都该能起炉子。</li>
        <li><b>发起动作的是修士，不是炉子</b>：选中修士，在面板的「炼丹」里点
          <b>炼制「某某」</b>，花金币和灵石，丹<b>直接进这个修士自己的袋子</b>。
          所以没有国库库存这一层：想让别人也吃药，就带个弟子来背——
          <b>药童</b>是这套系统自己长出来的玩法，不是额外设计的。</li>
        <li><b>携带上限</b>：<b>${PILL_CARRY_BASE} + ⌊境界 ÷ 2⌋</b> 颗
          （2 期 4 颗、9 期 7 颗）。装满了炼不进去，先吃几颗再来。</li>
        <li><b>丹药是隐藏信息</b>：对手<b>看不见你带了几颗</b>，只看得见你
          <b>吃下去之后的 buff</b>。所以"他还有没有药"永远是个猜——
          这也是这套系统最有意思的地方。视野层会把敌方的丹药数量直接抹掉，
          无雾模式也一样：这不是"看不清"，是"本来就不给你看"。</li>
        <li><b>服用不挑地方</b>：药是随身带的。法术要藏书楼、炼丹要炉子，
          吃药只取决于你兜里有没有。也不占攻击次数、不占移动。</li>
        <li><b>人死药灭</b>：丹药记在单位自己身上，它死了，兜里的药一起没。</li>
      </ul>
      <p>样板丹药三颗（加一颗 = 写一个数据项 + 在 <code>PILLS</code> 里登记一行）：</p>
      <ul>
        <li><b>${HEAL_PILL.name}</b>（${HEAL_PILL.cost.gold} 金 +
          ${HEAL_PILL.cost.stone} 灵石）：回复 <b>${Math.round(HEAL_PILL_RATIO * 100)}% 生命上限</b>
          （至少 ${HEAL_PILL_FLOOR} 点）。按比例而不是固定点数——修士的血量是爆炸式长的，
          固定值只会在某一段境界好用。满血时按钮是灰的，别浪费。</li>
        <li><b>${SPIRIT_PILL.name}</b>（${SPIRIT_PILL.cost.gold} 金 +
          ${SPIRIT_PILL.cost.stone} 灵石）：立刻回复 <b>${SPIRIT_PILL_MANA} 点灵力</b>，
          差不多就是多半发法术。灵力满时按钮是灰的。</li>
        <li><b>${WARD_PILL.name}</b>（${WARD_PILL.cost.gold} 金 +
          ${WARD_PILL.cost.stone} 灵石）：护甲 <b>+${Math.round(WARD_PILL_ARMOR_PCT * 100)}%</b>，
          撑 <b>${WARD_PILL_TURNS} 个自己的回合</b>。按比例加甲是因为修士的护甲本身
          随境界暴涨（9 期上百点），固定加值在低境界是神装、在高境界是个零头。
          <b>药力只有一份，新药压旧药</b>，不会叠。
          吃下去之后，面板的<b>状态栏</b>会挂一枚「${WARD_PILL.name} · ${WARD_PILL_TURNS} 回合」的徽章，
          和中毒、减速排在同一排——它和它们一样，是<b>到点就消失</b>的东西，
          所以不该混在属性明细里。</li>
      </ul>

      <h3>炼器</h3>
      <p>炼器炉不是新机制：它就是一座<b>产兵建筑</b>，和军营共用同一套白名单，
        只是名单里全是法器。所以"炉子能造什么"完全写在兵种数据里。</p>
      <ul>
        <li><b>三档炉子，名单递增</b>：${FORGE_1.name}（${ERAS[FORGE_1.era - 1]?.name ?? ''}）只出
          ${ARTIFACT_WOOD.name}、${ARTIFACT_STONE.name}；${FORGE_2.name}（${ERAS[FORGE_2.era - 1]?.name ?? ''}）
          多认 ${ARTIFACT_WATER.name}；${FORGE_3.name}（${ERAS[FORGE_3.era - 1]?.name ?? ''}）再添
          ${ARTIFACT_FIRE.name}。高代炉子的价值是<b>多一种材料</b>，不是把旧法器做得更强。</li>
        <li><b>法器只能由炉子造</b>：城市产线里没有它们。想造就得先盖炉子。</li>
        <li><b>挨着什么就出什么</b>：每件法器都有产地要求，看的是炉子的占地和它自己的四邻——
          ${ARTIFACT_WOOD.name}要<b>${woodNear}</b>，${ARTIFACT_STONE.name}要高山或丘陵，
          ${ARTIFACT_WATER.name}要<b>${waterNear}</b>，${ARTIFACT_FIRE.name}要挨着灵矿（地火从矿里引）。
          同一座炉子换块地，产品线就变了；一条满足不了全部，想凑齐就得盖第二座。
          数"几块灵田"时只认<b>自己的</b>田，敌人的不算。</li>
        <li><b>条件不满足时会灰着列出来</b>，并写清缺什么（"附近没有森林"），
          所以"该把炉子挪到哪儿"是能学会的，不是靠猜。</li>
        <li><b>一回合一件</b>：没有生产间隔，但一座炉子同时只出一件；想量产就多盖几座。</li>
      </ul>

      <h3>法器的两条公共规则</h3>
      <p>法器不是活人：它不修炼、不吃灵气滋养、也不会自己找路。所以每一件都带着这两条：</p>
      <ul>
        <li>${ref('ab-' + ARTIFACT_SPIRIT_ID, ARTIFACT_SPIRIT_LABEL)}——<b>得有人在看着</b>。
          出了己方修士的<b>神识范围</b>（就是那位修士的视野圈），移动力<b>减半</b>（至少留 1 格，
          不会彻底动不了）；站在神识里，护甲额外加上<b>范围内护甲最高的那位修士的一半</b>。
          多个修士只按最强的算，不叠乘；死掉的修士不算，敌人的神识也不算。</li>
        <li>${ref('ab-' + WARM_NOURISH_ID, WARM_NOURISH_LABEL)}——<b>贴着修士就能自己复原</b>。
          回合开始时，半径 ${WARM_NOURISH_RADIUS} 格内只要有己方修士，就回
          <b>${WARM_NOURISH_BASE} + ⌊最高境界 ÷ 2⌋</b> 点生命（0 级养 1 点、9 级养 5 点）。
          没有这一条，法器就是一次性消耗品，掉的血永远回不来。</li>
      </ul>

      <p>四件法器都是<b>真的飞在天上</b>（${ref('ab-fly-over', '飞行')}）：它们悬在头顶那一层，
        水面、深水、高山都能停，地面单位打它们时距离 +1——所以射程 1 的兵够不着，
        除非挤到同一格压着打。飞行只解决"怎么到"，不解决"到了能干什么"——
        每一件的性格完全不同。</p>

      <h3>青木剑</h3>
      <p>一件飞剑。射程 <b>${ARTIFACT_WOOD.range}</b> 格，比同代的任何近战都远——
        所以它能站在对方的攻击范围之外开火，<b>对方够不着，就还不了手</b>。
        代价是血薄甲薄（${ARTIFACT_WOOD.maxHp} 血 / ${ARTIFACT_WOOD.armor} 甲），
        离开修士的护持就废掉一半：这就是「器灵」要表达的东西。</p>
      <ul>
        <li><b>剑气环</b>：半径 ${SWORD_QI_RADIUS} 格内友军攻击 <b>+${Math.round(SWORD_QI_ATK_PCT * 100)}%</b>。
          按比例而不是点数，所以对杂兵和重甲兵都一样是 15%。同类光环重叠时<b>取最强的一条</b>，
          两把剑不会变成 +30%。</li>
        <li><b>造价</b>：${ARTIFACT_WOOD.cost} 金 + ${ARTIFACT_WOOD.costRes?.['spirit-stone'] ?? 0} 灵石。
          比同代骑兵贵一半左右——贵的是射程和光环，不是面板上的攻甲血。</li>
      </ul>

      <h3>玄石印</h3>
      <p>一块砸下去的印：攻低、甲厚、血多、慢、射程只有 ${ARTIFACT_STONE.range} 格，
        但<b>能溅</b>。它是四件里唯一不靠机动吃饭的一件，所以飞行对它只是"能过河"。</p>
      <ul>
        <li><b>磐石</b>：半径 ${STONE_WARD_RADIUS} 格内友军护甲 <b>+${Math.round(STONE_WARD_ARMOR_PCT * 100)}%</b>，
          <b>不足 1 点按 1 点</b>算。这条保底是必要的——3 甲的单位按 10% 取整是 0，
          不给保底这条光环在前期等于不存在，而它本来就是给低境界修士保命用的。</li>
        <li><b>产地</b>：丘陵，<b>或者</b>两块灵矿。后一条在二代不成立（灵矿是三代建筑），
          它是给"地图没生成丘陵"留的后路：升到三代开一座矿，这条产品线还能救回来。</li>
        <li><b>面板</b>：${ARTIFACT_STONE.atk} 攻 / ${ARTIFACT_STONE.armor} 甲 / ${ARTIFACT_STONE.maxHp} 血，
          造价 ${ARTIFACT_STONE.cost} 金 + ${ARTIFACT_STONE.costRes?.['spirit-stone'] ?? 0} 灵石。</li>
      </ul>

      <h3>寒水镜</h3>
      <p>远程控制。攻击力刻意不如同代火枪兵，换来的是<b>射程 ${ARTIFACT_WATER.range}、视野 ${ARTIFACT_WATER.vision}</b>
        和 <b>${ARTIFACT_WATER.splash} 格溅射</b>——它不负责杀伤，负责让你的阵型走不动。</p>
      <ul>
        <li><b>寒霜</b>：被打到的目标「迟缓」${ARTIFACT_DEBUFF_TURNS} 回合，<b>移动力减半，至少留 1 格</b>。
          注意是"追不上"不是"定身"：1 移的单位被冻慢后仍然能走一格。
          <b>被溅射波及的敌人一样吃</b>——这是它和普通远程最大的区别。</li>
        <li>重复命中不叠加回合数，只把回合数刷新回 ${ARTIFACT_DEBUFF_TURNS}。</li>
      </ul>

      <h3>赤炎珠</h3>
      <p>远程 AOE，四件里伤害最高：${ARTIFACT_FIRE.atk} 攻、${ARTIFACT_FIRE.splash} 格溅射，
        射程比寒水镜短一格。它是"开团的那一下"，不是持续输出。</p>
      <ul>
        <li><b>熔甲</b>：被打到的目标「护甲减半」${ARTIFACT_DEBUFF_TURNS} 回合，
          按<b>当前护甲</b>算（含光环、地形、已有加成），不是兵种白值。
          溅射波及的敌人一样生效——一炮把一片阵型的护甲打对折，后面跟上来的近战就有了破口。</li>
        <li><b>真火</b>：半径 ${FIRE_QI_RADIUS} 格内友军<b>真元 +${Math.round(FIRE_QI_TRUE_PCT * 100)}%</b>
          （同样有 +1 保底）。真元只有修士有，所以受益的也是修士——
          这是四件法器里唯一直接加强修士输出的光环。</li>
      </ul>
      <p class="era-meta">注：炉子和军营一样按<b>自己的档位</b>出兵，不随后方城市换代。
        盖房子也要看工匠的档位：二代的仆役只能起${FORGE_1.name}，想立${FORGE_3.name}，
        得先把时代推到四代、造出管事。</p>

      <h3>突破与生命值</h3>
      <p>每次境界突破，生命上限增加一次，并按当前血量比例回血。增加量就是上表「生命」列相邻两行的差——
        初期增长平缓，踏入化神以上会爆发式地涨，成为真正的战场巨兽。</p>

      <h3>真元（真实伤害）</h3>
      <p>每次攻击额外附带一段<b>无视护甲</b>的真实伤害，数值见上表的「真元」列。它是修士打重甲单位的唯一手段，境界越高越明显。</p>

      <h3>寿元</h3>
      <p>修士的寿元由「<b>天人五衰</b>」状态承载（见上文「逆天者与天人五衰」）：层数 = 剩余回合，每回合 −1，到 0 立刻寿尽。
        境界每高一级寿元 +${LIFESPAN_PER_RANK} 年；到 ${MAX_RANK} 级（${REALMS[MAX_RANK]}）寿元 ∞，不再是限制，并获得「<b>万邪不侵</b>」
        （清除并抵抗 3 级及以下负面状态）。</p>

      <h3>灵体道果与重生</h3>
      <p>当修士的境界达到 <b>${SPIRIT_ASCENSION_RANK} 级（${REALMS[SPIRIT_ASCENSION_RANK]}期）</b> 时，他们将初步参悟“灵体道果”。此时若他们在战场上被击杀（非寿元耗尽），强大的元神会强行挣脱肉体的束缚，化作<b>灵体</b>存活下来，等待重塑肉身的机会。</p>

      <div class="callout">
        <b>注意：</b>若是由于寿元耗尽（天人五衰到 0）而死亡，修士的元神同样会枯竭，无法化作灵体。灵体只继承「天人五衰」这一种状态，
        灵体重塑肉身时也会把它原样带回来。
      </div>

      <h4>灵体形态</h4>
      <p>化作灵体后，修士失去肉身，处于极度脆弱但又极难被物理手段杀伤的状态（下面说的"加成"都指<b>境界带来的那部分</b>）：</p>
      <ul>
        <li><b>生命与防御</b>：基础生命值降为 <b>1 点</b>（原境界带来的生命上限加成只保留 ${pct(SPIRIT_HP_BONUS_KEEP)}%）。但由于失去实体，境界提供的护甲加成将 <b>放大 ${SPIRIT_ARMOR_MUL} 倍</b>（几乎免疫物理伤害）。</li>
        <li><b>虚弱与敏捷</b>：物理攻击加成削弱为 <b>${pct(SPIRIT_ATK_MUL)}%</b>；射程加成按 <b>${SPIRIT_RANGE_MUL} 倍</b>算；移动力加成改按 <b>${SPIRIT_MOVE_MUL} 倍</b>算（都向上取整）。攻击次数、溅射半径、视野以及<b>真元（真实伤害）</b>完全不变。</li>
        <li><b>灵魂飞行</b>：灵体视作飞行单位，可越过水面与地形。</li>
        <li><b>记忆封存</b>：化作灵体时，后天习得的普通技能会被暂时封存，只有特殊的<b>“魂法”</b>能保留。同时会暂时失去「灵体道果」特性——若灵体再次阵亡，将彻底消散。</li>
      </ul>

      <h4>例外：${SOUL_CULTIVATOR.name}</h4>
      <p>${SOUL_CULTIVATOR.name}（${ERAS[SOUL_CULTIVATOR.era - 1]?.name ?? ''}）是唯一一支
        <b>化灵之后不掉战斗力</b>的修士。上面那一整串削弱，它<b>一条都不吃</b>：</p>
      <ul>
        <li><b>生命</b>：境界带来的生命加成<b>一点不折</b>（别人只剩 ${pct(SPIRIT_HP_BONUS_KEEP)}%）。</li>
        <li><b>攻击 / 护甲 / 移动</b>：全按<b>活着时</b>的境界值算——不乘 ${pct(SPIRIT_ATK_MUL)}%，
          也不吃那 ${SPIRIT_ARMOR_MUL} 倍护甲补偿（它走的是正常修士那条线）。</li>
        <li><b>技能</b>：学过的技能和法术<b>全带进魂里</b>，不只是「魂法」。</li>
      </ul>
      <p>实测 9 期化灵：攻击还剩 <b>97%</b>、护甲 <b>99%</b>、生命 <b>100%</b>；
        同期普通修士是攻击 <b>10%</b>、生命 <b>30%</b>。4 期时差距更大（魂修血量 77%，
        普通 24%）——因为那时境界血量本来就薄，少一个兵种基础值就看得出来。</p>
      <p>代价是它的<b>兵种基础值是同代里最平的</b>：活着的时候没有任何主动技能，
        数值也就和别的修士打平。所以正确的用法是"<b>把它当耗材使</b>"——
        它死得起，别的修士死不起。</p>

      <h4>主动重生</h4>
      <p>灵体形态下，单位将获得主动技能<b>「重生」</b>，消耗行动机会重塑肉身：</p>
      <ul>
        <li><b>代价</b>：重塑肉身会透支本源，修为按"降至那一境升回来的门槛 ÷ ${SPIRIT_REBIRTH_EXP_DIV}"重算，且<b>强制跌落 ${SPIRIT_REBIRTH_RANK_DROP} 个境界</b>（若因此跌破 ${SPIRIT_ASCENSION_RANK} 级，将彻底失去「灵体道果」）。</li>
        <li><b>恢复</b>：变回原本的修士形态，并恢复 <b>${pct(SPIRIT_REBIRTH_HP_RATIO)}%</b> 的最大生命值。「天人五衰」层数原样继承（不因降级减少）。</li>
        <li><b>虚弱</b>：重生当回合肉身虚弱，无法移动和攻击。</li>
      </ul>

      <div class="formula">
        灵体生命上限 = <b>1 + (原境界生命加成 × ${pct(SPIRIT_HP_BONUS_KEEP)}%)</b>（向下取整）<br />
        重生后修为经验 = <b>(降至那一境升回原等级所需的总修为) ÷ ${SPIRIT_REBIRTH_EXP_DIV}</b>（向下取整）
      </div>

    `;
}

const BOOK_GROUPS: BookGroup[] = [
  {
    file: 'public/manual-pack-fantasy.html',
    title: '时代与回旋镖 · 奇幻扩展',
    subtitle:
      '奇想合册',
    ids: ['fantasy'],
    kind: 'fantasy',
    rulesHtml: () => fantasyRules(), 
    intro: `<p>这一册只有<b>一个包</b>：2026-11-04 之前是「法则 / 骑士团 / 荒兽 / 秘法 / 英雄」
        五个包（后四个依赖第一个），现在合成一个「奇想」，勾一次就全在。</p>
      <p>四队兵的分工不是"越来越强"，而是四种打法：骑士团是<b>阵型与冲锋</b>，
        荒兽是<b>机动与毒</b>，秘法是<b>远程与召唤</b>，英雄是<b>单体质量</b>。
        它们同时在场，是"我想看大乱斗"的玩法——一场战斗要过四层修正，没人能心算平衡，
        所以数值表按"每队各自能打什么"分栏写，不按"合起来多强"写。</p>
      <p>唯一还留着的一道门是时代：圣剑勇者与邪龙王是第六代的兵，
        要同时开「信息化」才会出现（兵种级 <code>requiresPack</code>）。</p>`,
  },
  {
    file: 'public/manual-pack-cultivation.html',
    title: '时代与回旋镖 · 修真扩展',
    subtitle: '修真系列合册',
    ids: ['cultivation', 'dark-turmoil'],
    kind: 'era',  
    intro: `<p>这一册收了修真系列的扩展包。</p>`,
    rulesHtml: () => cultivationRules(),
  },
  {
    file: 'public/manual-pack-eras.html',
    title: '时代与回旋镖 · 时代兵备',
    subtitle:
      '兵种扩充合册',
    ids: ['era-arms', 'pack-contemporary'],
    kind: 'era',
    intro: `<p>这一册只有<b>一个包</b>：<b>「时代军备」</b>。前五个时代各补一队兵——
        青铜、铁器、火器、蒸汽、机械化，各 12~17 个；第六时代再加 15 个专精兵。
        第六代那批要同时开「信息化」才会出现（见下）。</p>
      <p>总表按时代排序，回答的是一个原来查不了的问题：<b>同一档价钱，这几个时代各给了什么解法</b>。
        一眼能看出"青铜用方阵顶、蒸汽用射程压、机械化用装甲推、信息化用射程差清"这条路子。</p>
      <p>2026-11-04 之前这里是七个包（五个时代 + 第六代的底座与加料）。分七个勾的代价很实际：
        玩家每开一局都要在开局面板里把它们找六遍，而且很容易只勾一两个就以为"军备包开完了"。
        现在一个勾——勾上就是"每一代都有额外的兵"，不想用就不勾。</p>
      <p><b>高射炮与反坦克炮。</b>高射炮可以开火两次。对空中目标保持双倍火力，对其他目标每发先按七成火力折算，再计算盾墙和护甲。
        对付重甲可用带破甲和先手的反坦克炮。</p>
      <p><b>第六代的开关只有一处</b>：「信息化」的 <code>unlockEra: 6</code> 把科技线推到第六级。
        时代军备里那 15 个第六代兵（机械化步兵、主战坦克、反坦克导弹、自行榴弹炮、远程火箭炮、
        防空导弹营、武装直升机、察打无人机、导弹驱逐舰、复合装甲墙、加固地堡、前进指挥所、
        物流集团、特种部队）靠兵种级 <code>requiresPack</code> 挂在那上面：
        没勾「信息化」时它们不进本局兵种表——造不出来的兵，等于没有。</p>`,
  },
  {
    file: 'public/manual-pack-naval.html',
    title: '时代与回旋镖 · 海战扩展',
    subtitle:
      '海上力量',
    ids: ['naval'],
    kind: 'era',
    intro: `<p>这一册只有<b>一个包</b>：<b>「海军」</b>（2026-11-04 之前是「海战」+「现代海军」两个）。
        它按"水面力量缺了哪一段"来补：第二到第五时代——从桨帆（德罗蒙、卡拉克、<b>桨帆船</b>）、
        远洋投送（<b>宝船</b>）、纵火（火船）、舷侧炮列（盖伦）、<b>风帆巡航舰</b>（追得上、跑得掉）、
        贴身硬顶（<b>龟船</b>）、蒸汽装甲（护卫舰、浅水重炮舰、潜艇、运输舰），
        到<b>鱼雷艇</b>（水军的入口价）、<b>布雷舰</b>（在水面上留雷，谁踩谁挨）
        与<b>扫雷舰</b>（扫掉水雷、顺手反潜——这一代唯一能破"看不见的东西"的船），
        再到 1900–1945 的钢铁舰队（装甲巡洋舰、重巡洋舰、轻巡洋舰、战列巡洋舰、战列舰、
        航空战列舰、远洋潜艇、登陆舰、舰队航母、轻型航母、潜母、维修舰）。
        本体那条<b>铁甲舰</b>（1859 年的 Gloire 到定远、镇远）落在蒸汽时代，
        正好接在护卫舰和装巡之间；
        第六时代补航母、超巡、防空巡洋舰、核潜艇与常规潜艇、濒海战斗舰、无人艇、
        两栖攻击舰、导弹快艇、补给舰，外加海上钻井平台——<b>这一批要同时开「信息化」</b>，
        因为第六时代是那个包开出来的。</p>
      <p><b>潜艇在${ref('underwater')}行动。</b>水面已有舰船时，仍可在同格水下生产潜艇。
        对方潜艇会阻挡水下航线。潜艇与敌舰同格时能互相攻击，潜艇先攻不会遭到反击。</p>
      <p><b>潜艇的“对地”特性。</b>潜艇、远洋潜艇、攻击核潜艇、常规潜艇能攻击陆上、水面、已发现的水下目标和城市。
        这四种潜艇不能攻击或反击空中单位，包括停在同一格上方的飞机。</p>
      <p><b>轻巡洋舰负责侦察护航。</b>视野 8，保留破甲。和扫雷舰一样，它能在 2 格内探潜，攻击潜航单位时火力翻倍。
        普通视野更远，不会把探潜距离也扩大到 8 格。</p>
      <p><b>水雷是留在格子上的东西，不是一条船</b>：布雷舰每回合在自己两格以内布一枚，
        布完就开走；它沉了，雷还在。敌舰开上来才炸（14 点，<b>按护甲结算</b>），炸一枚少一枚，
        自己的船踩不到自己的雷。对面唯一的破法是派条快船去趟——贴到一格以内雷就现形，
        然后绕开。全场上限 6 枚，不然二十回合之后整片海都是雷。</p>
      <p><b>战列舰停在第五时代，第六时代没有战列舰</b>：1945 年之后再没有任何国家
        开工建造过一级战列舰。原因不是"造不起"，而是三件事各补了一刀——反舰导弹让
        几万吨的钢壳变成靶子、航母把"制海"从炮口挪到了机群、而同样的钱能买一整支编队。
        第六时代那个"大舰"的位置由<b>超巡</b>接替：导弹时代的大舰是巡洋舰体量。</p>
      <p><b>浅水与深水</b>是两个不同的东西：浅流（shallow）陆军能涉水过去、小船也能过；
        深水（deep）只有船进得去，而且<b>占地 2×2 的大舰吃水深，进不了浅流</b>——
        航母只能走外海。深水不是地图生成器画的，是本扩展在"地形画完之后"把离岸两格
        以上的水域改写的，所以关掉扩展的对局里一格都不会出现。</p>
      <p>为什么单独成册而不是塞进「时代兵备」：那边是按"一个时代一队兵"编的，
        而海军的线是<b>横着</b>的——同一时代的陆军在平原上打，船在水里打，
        两套数值不该放在同一张表里比。要看"同代陆军与海军各给了什么解法"，
        翻「时代兵备」；要看"海战从桨帆到航母长成什么样"，就是这一本。</p>
      <p>两条规则跟着册子走，不绑在某条船上：<b>封锁</b>（敌方船贴着你的城，那座城少收该城基础收入的 40%，不设总上限）
        与<b>港口抢修</b>（船贴着自家城每回合回复 15% 生命上限，至少 8 点）。这两条说的是"海权有什么意义"，
        所以任何一条船都做得到，不需要挂能力。</p>
      <p><b>航空母舰是大型单位</b>：占 2×2 四格、四格一起挡路，只在四格里挨一份溅射，
        也因此需要 2×2 的开阔水面才能停靠与生产——一格宽的河里开不进航母。
        它的机位与起飞半径是<b>它自己的兵种数据</b>（<code>carry.deck</code>），
        不再另存到接口表里；空军没接入时，它是一艘视野 9 的指挥舰。</p>`,
  },
  {
    file: 'public/manual-pack-air.html',
    title: '时代与回旋镖 · 空军扩展',
    subtitle:
      '空中力量',
    ids: ['air'],
    kind: 'era',
    intro: `<p>这一册只有<b>一个包</b>：<b>「空军」</b>（2026-11-04 之前是「空军」+「现代空军」两个），
        一共十八种飞机：</p>
        <ul class="bullets">
          <li><b>第四、第五时代</b>——侦察气球、侦察机、双翼战斗机、活塞战斗机、
              俯冲轰炸机、强击机、重型轰炸机、运输机、舰载机；</li>
          <li><b>第六时代</b>——喷气战斗机、隐身战斗机、攻击机、武装直升机、无人机、
              战略轰炸机、预警机、电子战机、重型运输机（这批要同时开「信息化」）。</li>
        </ul>
        <p>为什么从第四时代开始：第三时代（火器）之前没有"飞机"这种东西，硬塞进来只能靠编。
        气球、双翼机、二战机群正好填满第四、第五两代；第六代本来就该是一整代喷气与电子战。</p>
      <p><b>飞行不是免伤。</b>这条必须先说清楚，否则整册的数值都读错。
        飞机待在空中层（<code>layer: 'air'</code>），地面单位射程 2 就能打到相邻的它
        （"地面打空中"多算一格距离），所以一架飞机贴着防空炮站，等于把肚子亮出来。
        飞行买的是<b>机动与视野</b>——移动 8~12、视野 7~13，而不是无敌。
        它也因此能停在河与海上（掠水），包括航母头顶那片深水。</p>
      <p><b>每种飞机只擅长一件事。</b>制空的打不动地、对地的打不过制空、轰炸机只能炸城和堆、
        支援机不会打架——三条攻击向的能力各自只认一个层：</p>
        <ul class="bullets">
          <li><b>制空</b>（+12，只对空中层）：战斗机存在的全部理由。它和海军那条
              「区域防空」同一个口径，两条可以叠——防空巡洋舰加战斗机一起咬一架轰炸机，
              是这套规则里最贵的死法。</li>
          <li><b>对地攻击</b>（+14，只对地面层）：强击机、攻击机、武装直升机、无人机的本职。</li>
          <li><b>反舰</b>（+12，只对水面单位）：俯冲轰炸机、舰载机的本职。它让"没有制空权的舰队"
              成为一个真实的处境——二战太平洋就是这么打的。</li>
        </ul>
      <p><b>支援机不杀伤。</b>预警机自己一发子弹都没有（攻击 0），价值是视野 14 加
        3 格内友军攻击 +25%；电子战机靠 3 格内敌军攻击 −18% 与护甲 −3（减甲可无限叠加）压制整条战线。
        它们是最该被护航的单位：打掉一架预警机，整支编队的输出都掉一档。</p>
      <p><b>便宜的一定脆。</b>无人机 280 金、视野 10，但只有 40 血——它的用法是"去看、去换、
        去逼对方开火"，不是去赢。反过来战略轰炸机 950 金、200 血、溅射 2 加破城，
        但它只有射程 3、打不动制空机，必须有人护航。</p>
      <p><b>航母甲板是两包之间的那座桥。</b>海军扩展交出甲板（机位数量、起飞半径、
        收放容器），空军扩展交出实现（谁能上舰、起飞落在哪、怎么返航、每回合怎么整备）。
        两边只认 <code>src/core/naval-carrier.ts</code> 里那几个类型，谁也不改谁的数值。
        能上舰看飞机有没有挂<b>「可上舰」</b>能力（舰载机、喷气战斗机、攻击机、预警机四
        种挂了这个能力）；能收飞机的船挂<b>「舰载机位」</b>能力，机位数量与起降半径写
        在它自己的甲板数据里。能不能上舰是工程问题（起落架、机翼折叠、弹射与拦阻），
        不是数值问题——所以是兵种自己挂能力声明，不是写死一份名单；
        重型轰炸机、战略轰炸机、运输机没有这个能力，永远上不去。</p>
      <p>甲板上的飞机<b>不占棋盘格</b>（否则一艘航母四个机位，周边八格全被堵死）。
        收和放都<b>由玩家决定</b>：飞机贴到母舰两格内点「回收」进甲板，甲板上的飞机
        每回合回复<b>一半血量</b>——残血机停两回合就能满血再战；想让它出战再点「放飞」，
        放飞占掉这一回合的移动。起飞失败不会损失飞机——它会留在甲板上，下回合再试。</p>
      <p>没有开空军扩展时，航母照常是一条船：数值、指挥光环、视野都在，
        只是甲板是空的、面板上写着「空军扩展未接入」。<b>不做"假装有飞机"的兜底</b>——
        那会让玩家以为起了飞，实际棋盘上什么都没有。</p>
      <p>为什么单独成册：飞机是<b>跨代</b>的一条线（同一条制空逻辑从双翼机一直排到隐身机），
        而且它们的价值不在"同价钱换多少伤害"——一架飞机的钱能买两三个陆军单位。
        要看"同代陆军与海军各给了什么解法"，翻「时代兵备」与「海战扩展」；
        要看"空中力量从气球长到预警机"，就是这一本。</p>`,
  },
];

/** 这一册该收哪些包 */
/**
 * 这一册收哪几个包。
 *
 * 2026-11-04 之前这里按 id 前缀分组（'fantasy-' / 'naval-' / 'pack-'），
 * 因为那时一个系列就是好几个 id 前缀相同的包。合并之后一个系列只剩一个 id，
 * 前缀规则全部失效（'fantasy' 不以 'fantasy-' 开头），所以改成显式 id 列表：
 * 分组是**编辑决定**，写死比猜前缀稳。
 */
function groupMembers(g: BookGroup): Exp[] {
  return EXPANSIONS.filter((e) => e.scale === 'large' && g.ids.includes(e.id));
}

function groupBook(g: BookGroup, packs: readonly Exp[], dev = false): Book {
  resetTerms();
  lockState.forceOpen = dev;
  const total = packs.reduce((n, p) => n + (liveUnits(p).length), 0);
  const eras = [...new Set(packs.flatMap((p) => liveUnits(p).map((u) => u.era)))].sort(
    (a, b) => a - b,
  );
  const withUnits = packs.filter((p) => liveUnits(p).length > 0);
  /**
   * 各包要点。写成函数而不是先算好：这段里将来可能引用机制词条（现在还没有），
   * 一旦引用了，它必须在"表格已经渲染完"之后求值——模板里的插值顺序就是求值顺序，
   * 提前拿出来算会漏掉这几个键。
   */
  const notesHtml = (): string =>
    withUnits
      .filter((p) => PACK_NOTES[p.id])
      .map((p) => `<h3 id="n-${esc(p.id)}">${esc(p.name)}</h3>${PACK_NOTES[p.id]}`)
      .join('');

  /**
   * 把一条扩展的 `manualNotes` 拆成小节。
   *
   * 约定：**以 `## ` 开头的一条是"小节标题"**，其余是它下面的条目。
   * 为什么用这个土办法而不是改数据结构：`manualNotes` 是 `string[]`，
   * 好几个包已经在用了；换成 `{title, lines}[]` 等于让所有包陪跑一次重构。
   * 而"一行里以 ## 开头"在渲染层只有一个分支，读起来也不难。
   *
   * 为什么要小节：黑暗动乱那种包有十来条（每个单位一条倾向），
   * 一坨 `<ul>` 摊在页面上根本查不到"不详到底往哪走"。
   */
  const noteSectionsOf = (notes: readonly string[]): Array<{ title: string | null; lines: string[] }> => {
    const out: Array<{ title: string | null; lines: string[] }> = [];
    for (const n of notes) {
      const m = /^##\s+(.+)$/.exec(n.trim());
      if (m) out.push({ title: m[1]!, lines: [] });
      else {
        if (out.length === 0) out.push({ title: null, lines: [] });
        out[out.length - 1]!.lines.push(n);
      }
    }
    return out;
  };

  /**
   * 各包自己登记的「补充规则」（Expansion.manualNotes）。
   *
   * 这些规则只活在钩子里——"灵矿相邻高山多产灵石"写在 modifyYield 里、
   * "散灵台要先充能才开火"写在 modifyAttacks 里——生成器从数据表读不到，
   * 只能由扩展在自己文件里写一句话。放在这里印，是为了让它离实现近一点，
   * 而不是散落在本文件的某个 HTML 字符串里没人认领。
   */
  const notesFromPacks = packs
    .filter((p) => (p.manualNotes ?? []).length > 0)
    .map((p) => {
      /* 每包换一次锁表：合册里几个包各有各的 manualUnlocks */
      lockState.unlocks = lockState.forceOpen ? undefined : p.manualUnlocks;
      lockState.lockedTermGates = new Map();
      const sections = noteSectionsOf(p.manualNotes ?? []);
      const rendered = sections
        .map((sec, i) => {
          const id = `mn-${p.id}-${i + 1}`;
          const head = sec.title ? `<h4 id="${esc(id)}">${headingBody(sec.title)}</h4>` : '';
          const list = sec.lines.length
            ? `<ul>${sec.lines.map((n) => `<li>${noteBody(n)}</li>`).join('')}</ul>`
            : '';
          return `${head}${list}`;
        })
        .join('');
      // 扩展自己带的图：印在这个包的最前面（图比十行字好使）
      const diagram = p.manualDiagram
        ? `<figure class="pack-diagram">${p.manualDiagram}</figure>`
        : '';
      return `
      <h3 id="mn-${esc(p.id)}">${esc(p.name)}：补充规则</h3>
      ${diagram}
      ${rendered}`;
    })
    .join('');

  /** 有没有「特殊规则」这一节：正文或补充规则，有一样就算 */
  const hasRules = Boolean(g.rulesHtml) || notesFromPacks.length > 0;

  /**
   * 给「特殊规则」里所有 h3 / h4 **自动补锚点**，同时产出目录。
   *
   * 为什么要这么做：以前只有我们自己写的补充规则带 id，修真那半边的
   * `<h3>修士流派</h3>`、`<h3>境界与修为</h3>` 全是裸标题——页面上明明有
   * 小标题，导航里却一条都没有，读者只能滚着找（2026-11-18 作者反馈）。
   * 现在统一在这里补，**任何包只要写 h3/h4 就自动可跳转**，不用各自记得加 id。
   */
  const tagHeadings = (
    html: string,
  ): { html: string; toc: Array<{ id: string; label: string; level: number }> } => {
    const toc: Array<{ id: string; label: string; level: number }> = [];
    let n = 0;
    const out = html.replace(
      /<h([34])([^>]*)>([\s\S]*?)<\/h\1>/g,
      (all, lvl: string, attrs: string, inner: string) => {
        const own = /id="([^"]+)"/.exec(attrs);
        const id = own ? own[1]! : `r-${(n += 1)}`;
        // 标题里可能有 <code> 之类的标签，目录里只要纯文字
        const label = inner.replace(/<[^>]+>/g, '').trim();
        if (label) toc.push({ id, label, level: Number(lvl) });
        return own ? all : `<h${lvl} id="${id}"${attrs}>${inner}</h${lvl}>`;
      },
    );
    return { html: out, toc };
  };

  /*
   * 本册各扩展的物品表（R3 物品层 J 步）：只要这一册的包声明了物品（或标了 packId 的远征装备），
   * 就在「特殊规则」末尾出一节。用 `<h3 id="g-items">`（`tagHeadings` 会补锚点并收进目录）。
   */
  const groupItems = packs.flatMap((p) => itemsForExpansion(p.id));
  const groupItemsHtml = groupItems.length > 0
    ? `<h3 id="g-items">物品表</h3>
      <p>这一册各包带来的物品（定义写在 <code>Expansion.items</code> 里，和面板同源）。</p>
      ${itemsTableOnly(groupItems)}`
    : '';
  const rulesRaw = `${
    typeof g.rulesHtml === 'function' ? g.rulesHtml() : (g.rulesHtml ?? '')
  }${notesFromPacks}${groupItemsHtml}`;
  const rules = tagHeadings(rulesRaw);

  const nav = `
    <a href="#g-intro">1. 基础信息</a>
    <a href="#g-units">2. 兵种总表</a>
    ${packs
      .filter((p) => liveUnits(p).length > 0)
      .map((p) => `<a class="sub" href="#p-${esc(p.id)}">${esc(shortPackName(p))}</a>`)
      .join('\n    ')}
    <a href="#g-notes">3. 各包要点</a>
    ${
      hasRules
        ? rules.toc.length > 0
          ? `<details class="nav-group">
      <summary><a href="#g-rules">4. 特殊规则</a><i>${rules.toc.length}</i></summary>
      ${rules.toc
        .map((a) => `<a class="${a.level === 3 ? 'sub' : 'sub2'}" href="#${esc(a.id)}">${esc(a.label)}</a>`)
        .join('\n      ')}
    </details>`
          : '<a href="#g-rules">4. 特殊规则</a>'
        : ''
    }
    <a href="#g-terms">${hasRules ? '5' : '4'}. 机制词条</a>
  `;

  const body = `
    <section id="g-intro">
      <h2><span class="sec-num">01</span>基础信息</h2>
      ${g.intro}
      ${packsOverview(packs)}
      <dl class="kv">
        <dt>兵种总数</dt><dd>${total} 个（${withUnits.length} 个包），覆盖时代 ${eras.join('、')}</dd>
      </dl>
    </section>

    <section id="g-units">
      <h2><span class="sec-num">02</span>兵种总表</h2>
      ${mergedTable(packs, g.kind)}
    </section>

    <section id="g-notes">
      <h2><span class="sec-num">03</span>各包要点</h2>
      ${notesHtml() || '<p class="era-meta">这几个包没有额外的玩法说明，看总表即可。</p>'}
    </section>
    ${
      hasRules
        ? `<section id="g-rules">
      <h2><span class="sec-num">04</span>特殊规则</h2>
      ${rules.html}
    </section>`
        : ''
    }

    <section id="g-terms">
      <h2><span class="sec-num">${hasRules ? '05' : '04'}</span>机制词条</h2>
      <p>只收<b>这一册兵种真的用到</b>的那几条。想查全部能力，见核心规则书第 13 章。</p>
      ${termTable(takeTerms())}
    </section>
  `;

  const gated = body.includes('data-gate=');
  lockState.unlocks = undefined;
  lockState.lockedTermGates = new Map();
  lockState.currentUnit = null;
  lockState.forceOpen = false;
  return { file: g.file, title: g.title, subtitle: g.subtitle, nav, body, gated };
}

/* ---------------------------------------------------------------------------
 * 落盘。
 * --------------------------------------------------------------------------- */

const largeExps = EXPANSIONS.filter((e) => e.scale === 'large');

/**
 * 书单：核心 + 小型合订本 + 按系列合册 + 剩下的单个大包。
 *
 * 顺序是刻意的：读者最常翻的排前面，越靠后越"这一局才相关"。
 */
const grouped = new Set<string>();
const groupBooks: Book[] = [];
const groupBooksDev: Book[] = [];
for (const g of BOOK_GROUPS) {
  const members = groupMembers(g);
  // 一个成员都没有就不出空册——以后删包或改名时不会留下一本只有封面的书
  if (members.length === 0) continue;
  for (const m of members) grouped.add(m.id);
  groupBooks.push(groupBook(g, members));
  groupBooksDev.push(groupBook(g, members, true));
}

/* 单个大包：正常版 / 开发版（不涂黑）各渲染一遍；有涂黑内容的才出开发版 */
const soloPacks = largeExps.filter((e) => !grouped.has(e.id));
const soloBooks: Book[] = [];
const soloDevBooks: Book[] = [];
for (const e of soloPacks) {
  const { book, hasGate } = packBookHtml(e);
  soloBooks.push(book);
  if (hasGate) soloDevBooks.push(packBookHtml(e, true).book);
}

const books: Book[] = [
  {
    file: 'public/manual.html',
    title: '时代与回旋镖 · 规则书',
    subtitle: '基础规则',
    nav: CORE_NAV,
    body: CORE_BODY,
  },
  {
    file: 'public/manual-small.html',
    title: '时代与回旋镖 · 扩展规则',
    subtitle: '只改规则、不带兵种的小型扩展，合成一册。',
    nav: `
    <a href="#small-intro">1. 扩展怎么用</a>
    ${SMALL_EXPANSIONS.map((e, i) => `<a href="#exp-${esc(e.id)}">${i + 2}. ${esc(e.name)}</a>` + (e.subRules ?? []).map((r) => `\n      <a class="subrule-link" href="#exp-${esc(r.id)}">${esc(r.name)}</a>`).join('')).join('\n    ')}
  `,
    body: SMALL_BODY,
  },
  ...groupBooks,
  ...soloBooks,
];

/*
 * ── 开发版规则书：不涂黑（2026-12-19）────────────────────────────
 *
 * 从「开发者模式」进入规则书时打开的文件：这本里没有任何黑块，作者看到的是
 * 完整内容，方便对照检查。只有带涂黑内容的册子才多出这一份（文件名
 * `manual-dev-<原名去掉 manual- 前缀>`），别的册子本来就不涂黑，不用再来一份。
 *
 * 开发版是同一段渲染函数、只把 `dev` 传成 true（解锁表清空）——两版共用一套
 * 模板，不会出现"改了一边忘了另一边"。
 */
const devBooks: Book[] = [
  ...groupBooksDev.filter((b) => b.gated).map((b) => ({ ...b, file: b.file.replace(/manual-/, 'manual-dev-'), gated: false })),
  ...soloDevBooks.map((b) => ({ ...b, file: b.file.replace(/manual-/, 'manual-dev-'), gated: false })),
];

mkdirSync('public', { recursive: true });

// 先渲染再写：page() 只拼字符串，渲染一次就够，后面覆盖自检直接用这份结果
const rendered = books.map((b) => ({ b, html: page(b) }));
/* 开发版（不涂黑）只在有涂黑内容的册子上多出：`manual-dev-*.html` */
const renderedDev = devBooks.map((b) => ({ b, html: page(b) }));

/*
 * 自检：册子里不许出现被转义掉的标签。
 *
 * `summary` 这类手写文案以前走的是 `esc()`，于是 `<b>` 原样印成
 * `&lt;b&gt;`——玩家看到一堆 HTML 符号，加粗也没了。现在文案统一走 `rich()`，
 * 但以后新加一册、新加一段时很容易又漏。与其等玩家截图反馈，
 * 不如让 `npm run manual` 直接失败：报错里带着漏出来的那个标签。
 */
for (const { b, html } of rendered) {
  const leak = html.match(/&lt;\/?(?:b|strong|i|em|code|br)&gt;/);
  if (leak) {
    throw new Error(`${b.file} 里有没渲染的标签「${leak[0]}」——手写文案要走 rich()`);
  }
}

for (const { b, html } of [...rendered, ...renderedDev]) {
  writeFileSync(b.file, html, 'utf-8');
  const kb = Math.round(html.length / 1024);
  console.log(`  ${b.file.replace('public/', '')} ← ${b.title.replace('时代与回旋镖 · ', '')}（${kb}KB）`);
}

/* ---------------------------------------------------------------------------
 * 清掉上一版留下的分册。
 *
 * 合并之后 manual-pack-fantasy-core.html 这类文件不会再生成，但 public/ 里
 * 还躺着——它们会跟着 build 一起进 dist，玩家按旧书签打开还能看到一份
 * "少了四个包"的过时规则书，比 404 更糟：他不知道自己看的是旧版。
 *
 * 只删 manual-pack-*.html 且不在本次书单里的，别的文件一概不碰。
 * --------------------------------------------------------------------------- */
const keep = new Set([...books, ...devBooks].map((b) => b.file.replace('public/', '')));
for (const f of readdirSync('public')) {
  if (!/^manual-(dev-)?pack-.+\.html$/.test(f) || keep.has(f)) continue;
  unlinkSync(join('public', f));
  console.log(`  - 删除过期分册 ${f}`);
}

/* ---------------------------------------------------------------------------
 * 覆盖自检：合并最容易犯的错是"漏了几个兵"，而漏掉的那几个不会自己喊。
 *
 * 每一行兵种都带 data-unit="<兵种 id>"，这里把所有册子的 id 收一遍，
 * 和配置里的扩展兵种对照。少一个就当场抛错——宁可让 npm run manual 失败，
 * 也不留一本"看起来齐全"的规则书。
 * --------------------------------------------------------------------------- */
const seenUnits = new Set<string>();
for (const { html } of rendered) {
  for (const m of html.matchAll(/data-unit="([^"]+)"/g)) seenUnits.add(m[1] ?? '');
}
const missing = largeExps.flatMap((e) =>
  liveUnits(e).filter((u) => !seenUnits.has(u.id)).map((u) => `${e.name} · ${u.name}（${u.id}）`),
);
if (missing.length > 0) {
  throw new Error(`有 ${missing.length} 个扩展兵种没有进任何一册：\n  ${missing.join('\n  ')}`);
}

/* ---------------------------------------------------------------------------
 * 链接自检：每个 chip 都要有落点。
 *
 * 词条是"正文里指一下、表里查得到"，中间任何一环断了，读者点下去就是原地不动，
 * 悬停更是一句话都不弹——比没有链接更让人恼火（他以为自己在看规则，
 * 其实点下去没反应）。落点只认两种形态：词条表的 `<dt id="t-x">下一格 <dd>`，
 * 能力总表的 `<tr id="t-ab-x">` 第二格；两种都由生成器固定产出，所以这里只查 id 在不在。
 * --------------------------------------------------------------------------- */
for (const { b, html } of rendered) {
  const ids = new Set([...html.matchAll(/id="([^"]+)"/g)].map((m) => m[1] ?? ''));
  const dead = [...new Set([...html.matchAll(/href="#(t-[^"]+)"/g)].map((m) => m[1] ?? ''))].filter(
    (k) => !ids.has(k),
  );
  if (dead.length > 0) {
    throw new Error(`${b.file} 有 ${dead.length} 个指向不存在词条的链接：${dead.join('、')}`);
  }
}

/* ---------------------------------------------------------------------------
 * 资源名自检：正文里不该出现扩展资源的英文 id。
 *
 * 以前「产出 +1 spirit-stone」就这么印进了修真册——资源名字只在 createMatch
 * 时注册，而生成手册时根本没有一局游戏。现在名字在模块加载时全量登记，
 * 这里再兜一道：以后加了个没登记名字的资源，npm run manual 会直接报错，
 * 而不是等玩家在规则书里看到一串英文。
 * --------------------------------------------------------------------------- */
const declaredResourceIds = EXPANSIONS.flatMap((e) => (e.resources ?? []).map((r) => r.id));
for (const { b, html } of rendered) {
  const leaked = declaredResourceIds.filter((id) => html.includes(id));
  if (leaked.length > 0) {
    throw new Error(`${b.file} 里出现未翻译的资源 id：${leaked.join('、')}`);
  }
}

/* ---------------------------------------------------------------------------
 * 涂黑自检（2026-12-19）：解锁表里写了条件、却对不上东西，就是写错了。
 *
 * `manualUnlocks.notes` 的键是规则的原文。改了 `manualNotes` 的文字忘了同步改
 * 这里的键 → 这条规则会**永远显示给玩家**（因为它没锁上），不会有人报错。
 * 所以这里把每个键对照原文：对不上就当场失败。词条同理（指向不存在的词条）。
 *
 * 另外守一条：每个锁着的条目在页面里必须真的是一块黑——外面不能露字。
 * 这里只查"锁的数量 = data-gate 的个数 > 0"，具体黑不黑看 CSS/页面测试。
 * --------------------------------------------------------------------------- */
/* 旧的 notes 键表已不再使用：解锁条件写在 manualNotes 行尾的 `<!-- unlock: … -->` 标记里 */
for (const e of EXPANSIONS) {
  /* 子条目（世界规则型收容物）自己的 manualNotes 也有解锁标记（如半衰期 → C-5a），一起校验 */
  for (const r of [e, ...(e.subRules ?? [])]) {
    for (const raw of r.manualNotes ?? []) {
      const { gate } = takeMark(raw);
      for (const lv of gate ?? []) {
        /* 占位节点（还没做的岔路）的关卡 id 允许现在还不存在：gateAttr 会按编号对上占位节点 */
        if (!nodeOfLevel(CHAPTERS, lv) && !placeholderNodeFor(lv)) {
          throw new Error(`${r.name} 的 manualNotes 解锁标记指向了不存在的关卡：${lv}`);
        }
      }
    }
  }
  const u = e.manualUnlocks;
  if (!u) continue;
  for (const [unitId, cols] of Object.entries(u.units ?? {})) {
    /* 子条目带来的兵种也算（「破晓之时」的凝胶团块写在 subRules 里）——`liveUnits` 同一口径 */
    const def = liveUnits(e).find((x) => x.id === unitId);
    if (!def) throw new Error(`${e.name} 的 manualUnlocks.units 写了不存在的兵种：${unitId}`);
    for (const [col, gate] of Object.entries(cols ?? {})) {
      if (!['名称', '图标', '来源', '时代', '造价', '血', '甲', '攻', '魔攻', '魔抗', '射', '视', '移', '溅射', '属性', '特性'].includes(col)) {
        throw new Error(`${e.name} 的 manualUnlocks.units[${unitId}] 写了不存在的列：${col}`);
      }
      for (const lv of gate ?? []) {
        if (!nodeOfLevel(CHAPTERS, lv)) throw new Error(`${e.name} 的解锁条件指向了不存在的关卡：${lv}`);
      }
    }
  }
  for (const [key, gate] of Object.entries(u.terms ?? {})) {
    if (!termOf(key)) throw new Error(`${e.name} 的 manualUnlocks.terms 指向了不存在的词条：${key}`);
    for (const lv of gate ?? []) {
      if (!nodeOfLevel(CHAPTERS, lv)) throw new Error(`${e.name} 的解锁条件指向了不存在的关卡：${lv}`);
    }
  }
}

// 根目录留一份核心册，方便不开 dev server 直接看（不入库，见 CI 的仓库卫生检查）
writeFileSync('manual.html', rendered[0]!.html, 'utf-8');
console.log(
  `共 ${books.length} 册（原 ${1 + 1 + largeExps.length} 册）· 兵种 ${Object.keys(UNIT_TYPES).length} 个 · ` +
    `扩展兵种 ${largeExps.reduce((n, e) => n + liveUnits(e).length, 0)} 个已全部入册 · ` +
    `能力 ${allAbilities().length} 条 · 扩展 ${EXPANSIONS.length} 个`,
);
