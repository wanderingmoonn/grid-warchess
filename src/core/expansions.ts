/**
 * 扩展规则系统。
 *
 * 你们当年玩的乐趣是"自己发明规则"，所以这套东西必须让加规则的成本
 * 低到可以随手写一个：新建一个对象、注册进去、在开局界面上勾选。
 *
 * 两条硬约束：
 *   1. modify* 系列钩子**必须是纯函数**。它们也会在 UI 的伤害预览里被调用，
 *      一旦有副作用，预览就会悄悄改变游戏状态。
 *   2. on* 系列钩子可以改 state（加金币、扣血、写日志），但必须是确定性的：
 *      不许用 Math.random，要随机就推进 state.seed。
 *
 * 加新扩展的做法：在文件末尾的 EXPANSIONS 数组里加一项。
 * rules.ts 一行都不用改。
 */

import { earthW, earthH, earthTiles } from './query.ts';
import { isNaval } from './naval.ts';
import type { Action, BoardId, City, FallenRecord, GameState, ItemDef, ItemInstance, PlayerId, ProduceSource, SlotDef, Terrain, Unit, UnitTypeDef } from './types.ts';
import { isExpansionHidden } from './channel.ts';
import { increaseCityMaxHp } from './city.ts';
import { seatsOf } from './types.ts';
import type { ManualUnlocks } from './manual-lock.ts';
import type { MapStyleBuild, MapTerrainHooks } from './mapgen.ts';
import type { TerrainDef } from './terrain-defs.ts';
import { setTerrainOwnerLabel } from './terrain-defs.ts';
import { registerTerrainDefs } from './terrain-defs.ts';
import type { PlanetSpec, SpaceDef } from './types.ts';
import type { 
  ResourceCost,
  ResourceDef
} from './resources.ts';
import { registerResourceName } from './resources.ts';
// 能力的元数据类型。只 `import type`，运行时不会把 abilities.ts 拉进来，
// 也就不会形成 abilities → expansions → abilities 的环。
import type { AbilityDef } from './abilities.ts';
// 留痕种类（水雷/地雷……）的接口。同样只 import type：实现在 core/marks.ts，
// 那边只依赖 types.ts，不会绕回来。
import type { MarkKindDef } from './marks.ts';
// 单位状态的接口。同样只 import type：实现在 core/statuses.ts，注册由第 2 步接。
import type { StatusDef } from './statuses.ts';
// 光环的声明式数据。同样只 import type：auras.ts 才是合并实现，
// 而且它反过来要用 activeExpansions，写反了就是一个环。
import type { AbilityApi, AuraSpec, HitCtx } from './ability-hooks.ts';
import type { AiGoal } from './ai-goal.ts';
// 五个时代兵种包放在单独文件里：六十多个单位的数据摆在这里会把钩子表淹掉。
// 循环依赖是安全的——那边只 `import type`，运行时没有回指。
import { ERA_ARMS } from './era-packs.ts';
import { FANTASY } from './fantasy/packs.ts';
import { CITY_WORKS } from './city-works.ts';
import { SEASONS } from './seasons/index.ts';
import { SPACE_AGE } from './space/space-age.ts';
/*
 * 「地形高差」2026-12-03 并进本体，**不再是扩展包**：
 * 高度表、爬坡、俯射、地形视野都在 `height-terrain.ts`，由 rules.ts 直接读；
 * 六种等高线地貌也进了本体地图生成器。这里不再 import 任何东西。
 */
import { BLACKOUT } from './blackout.ts';
import { LAST_STAND } from './last-stand.ts';
export { LAST_STAND_BONUS } from './last-stand.ts';
//修真扩展包
import { CULTIVATION_PACK } from './cultivation-packs.ts';
import { DARK_TURMOIL } from './dark-turmoil-packs.ts';
// 收容扩展包：一系列只能在关卡里遇到的收容物（2026-12-16 立项，空包骨架）
import { CONTAINMENT } from './containment-packs.ts';
import { CONTEMPORARY_BASE_PACK } from './contemporary-packs.ts';
import { ARMOR_ERA7, ARMOR_ERA8 } from './armor-expansion.ts';
// 海军两包（海战 / 现代海军）。舰船数值与两条海权规则都在 naval-packs.ts，
// 航母甲板那道"留给空军扩展"的接口在 naval-carrier.ts。这里只负责注册。
import { NAVAL } from './naval-packs.ts';
import { GATE_OF_THE_GODS } from './gods/index.ts';
// 空军两包（空军 / 现代空军）。兵种与能力在 air-packs.ts，
// 航母甲板的空军侧实现在同一个文件的 AIRWING_OPS 里（模块加载即注册）。
import { AIR } from './air-packs.ts';
// 行动点：把移动/攻击/驻扎/上下船/技能统一成"行动"，各自扣 E。
// 它只用一个新文件（action-points.ts），这里加一行注册，rules.ts 依然一行不动。
import { ACTION_POINTS } from './action-points.ts';
import { HIGH_MOBILITY } from './mobility.ts';
// 时代上限：config 不认识扩展，但认识"表有多长"和"不勾包能走到第几级"。
import { BASE_MAX_ERA, ERAS } from './config.ts';

export interface DamageCtx {
  state: GameState;
  attacker: Unit;
  defender: Unit;
  /** 已经算好的基础伤害（攻击 − 护甲 − 地形） */
  damage: number;
  /**
   * 这一步**之后**才会从伤害里扣掉的护甲（已经过破甲、地形、光环）。
   *
   * 为什么要把护甲也递进来：`modifyDamage` 拿到的是"扣甲之前"的伤害，想表达
   * "目标实际掉血 ×0.7"就必须知道甲有多厚。烟幕就是这种——不知道甲，
   * 只能把攻击力打七折，结果对厚甲目标变成近乎免疫。
   */
  armor: number;
  /** 这一下是"溅射余波"还是主命中（反应堆护罩只吃前者的折扣） */
  splash: boolean;
  isCounter: boolean;
}

/**
 * 护甲钩子。
 *
 * 和 modifyDamage 的区别很关键：这里改的是**护甲本身**，所以它会被破甲
 * （armor-pierce 只算一半）削掉、也参与"攻击 − 护甲 ≤ 0 就打不动"的判定。
 * 想表达"我身上多了 2 点甲"，用这个；想表达"我这下少挨 2 点"，用 modifyDamage。
 */
export interface ArmorCtx {
  state: GameState;
  attacker: Unit;
  defender: Unit;
  /** 已经算好的护甲（兵种护甲 + 光环 + 地形），还没走破甲 */
  armor: number;
  isCounter: boolean;
  /**
   * 查**另一个**单位此刻的有效护甲。
   *
   * 给"按友军护甲加甲"这类规则用（法器的「器灵」：神识范围内 +修士护甲/2）。
   * 为什么必须由规则层注入、而不让扩展自己算：护甲 = 兵种 + 光环 + 地形 +
   * 状态 + 诅咒 + 驻军，扩展要是重算一遍，迟早和面板对不上——而玩家会拿
   * 面板上那个数字来核对"我明明说 +7 怎么只加了 +5"。
   *
   * 查自己会拿到**当前这次的值**（`armor`），不会递归；查别人会完整算一遍
   * 那个人的护甲（其中又会走一次本钩子）。所以别让两个单位互相查对方护甲。
   */
  armorOf?: (u: Unit) => number;
  /** 查某个单位此刻的有效视野。同上，法器的「器灵」需要它。 */
  visionOf?: (u: Unit) => number;
}

/**
 * 攻城伤害钩子。
 *
 * 和 modifyDamage 分开的原因：攻城只吃城自身的护甲，没有地形、没有破甲、
 * 也没有反击，两套公式长得完全不一样。硬塞进同一个钩子，写规则的人就得
 * 在钩子里判断"这次是不是攻城"，很快会写错。
 */
export interface SiegeDamageCtx {
  state: GameState;
  attacker: Unit;
  city: City;
  /** 已经算好的基础伤害（攻击 − 城市护甲，含攻城大师的 1.5 倍） */
  damage: number;
}

/**
 * 「最后再追加一段伤害」的上下文。
 *
 * ── 为什么需要这个钩子（2026-12-04）──────────────────────────────
 *
 * 伤害管线最后有一个「真实伤害」阶段，但那个阶段**只认能力钩子**
 * （`AbilityDef.hooks.damage`）。于是像修真真元、黑暗动乱暗蚀这种
 * 「某个兵天生带的、非技能性质的」额外伤害，只能被迫做成一条能力——
 * 结果是**规则书里数值印一列、能力又印一条，自定义兵种时还多看到一个能力**。
 *
 * 这个钩子给它们一条不走能力的路：扩展直接判断「这一下要不要加」，
 * 兵种的 `abilities` 里干干净净。
 *
 * ── 位置：和 `DAMAGE_STAGE.trueDamage` 是**同一层** ──────────────
 *
 * 它在「真实伤害层」里跑，紧挨着 `DAMAGE_STAGE.trueDamage` 那批能力钩子
 * （`rules.ts` 的 `computeDamage` 里，两者写在同一个块里）。
 *
 * **不是另一个阶段。** 这一层只有一个概念：「无视防御的那一段」。
 * 2026-12-05 之前它是独立的一段（跑在 1000 之后），结果是
 * 「魔法到底算不算真伤」要靠人记，连续改错两次才合并。
 *
 * 位置影响：它加的那段**吃反击折减和过桥折减**（和原来魔法段一样），
 * 但**不吃** `damageTakenMul`(800) 的金刚不坏——那一层只管物理。
 *
 * ── 和 `modifyDamage` 的区别 ────────────────────────────────
 *
 * `modifyDamage` 跑在**减护甲之前**（拿到的数是没扣甲的），
 * 想表达「目标实际掉血 ×0.7」还得自己算护甲——2026-11-13 那次就是卡在这。
 * 这个钩子跑在最后，拿到的是**已经扣完甲、加完各种加成**的整段伤害。
 */
export interface TrueDamageAddCtx {
  state: GameState;
  /** 出手方 */
  attacker: Unit;
  /** 挨打方（攻城时是城市的壳，见 `cityHookView`） */
  defender: Unit;
  /** 当前的整段伤害（已经扣完护甲） */
  damage: number;
  isCounter: boolean;
  /** 两者之间的攻击距离（含空中 +1） */
  distance: number;
  /** 这一下是溅射余波还是主命中 */
  splash: boolean;
  /*
   * ── 两个查表口（2026-12-05 加）──────────────────────────
   *
   * **为什么不直接给整个 `abilityApi`**：`rules.ts` → `expansions.ts` →
   * `fantasy/packs.ts` 已经是一条链，钩子实现那边再 import `rules.ts`
   * 取 `abilityApi` 就成环了（Node 的 ESM 环运行时才炸，编译期看不出来）。
   *
   * 所以按 `ArmorCtx.armorOf` 的老套路：**把要问的那两件事当函数递进来**。
   * 扩展拿不到整个 api，只能问它真需要的问题——这也顺带限制了它能干的事。
   */
  utype: (state: GameState, id: string) => UnitTypeDef;
  hasAbility: (state: GameState, unit: Unit, id: string) => boolean;
  /** 弹药上限：能力 `ammo` 钩子里的数；没有就是 0。和 hasAbility 一样递进来。 */
  ammoOf: (state: GameState, unit: Unit) => number;
  /**
   * 罩在**出手方**身上的某条友军光环值（取最强的一条，不叠乘）。
   *
   * ── 为什么加这个（2026-12-14）────────────────────────────────
   *
   * 修真要把真元从"能力"改成"属性"。改完之后它不能再靠
   * `HookCtx.trueDamagePct` 那个**专用字段**拿光环——那是核心为真元
   * 单开的一条通道，本身就是污染。
   *
   * 但扩展也不能直接 import `auras.ts`（会成环，
   * `Cannot access 'EXPANSIONS' before initialization`），
   * 所以照 `hasAbility` 的老办法：**核心把查询能力递进来**。
   *
   * ── 核心不认识具体属性 ──────────────────────────────────────
   *
   * 参数是 `AuraSpec` 的**字段名**（`'allyAtkPct'` / `'allyTrueDamagePct'` …），
   * 核心只负责"去权威光环表查这个键、取最大的"，不知道那个键是什么含义。
   * 以后别的扩展要读别的光环，用的是同一个口子，不用再改核心。
   */
  allyAuraPct?: (key: keyof AuraSpec) => number;
}

export interface MoveCtx {
  state: GameState;
  unit: Unit;
  move: number;
  /**
   * 查某个单位此刻的有效视野（神识）。
   *
   * 同 `ArmorCtx.armorOf`：视野 = 兵种 + 境界 + 驻军 + 状态 + 扩展修正，
   * 扩展自己算必然少算一半，而"少算"的表现是玩家的法器莫名其妙掉地上。
   * 法器的「器灵」就是靠它判"在不在修士神识里"。
   */
  visionOf?: (u: Unit) => number;
}export interface CostCtx {
  state: GameState;
  player: PlayerId;
  unitType: UnitTypeDef;
  cost: number;
  /**
   * 这次是从哪儿造的（城 / 产兵建筑），以及那座建筑本身。
   *
   * 只有 `doRecruit` / 面板知道它，AI 的历史采购判断和一批冻结快照都只传三个参数，
   * 所以它是**可选**的：拿不到就按"不分产兵点"的老口径算钱。
   * 修真包的宗门靠它把金币换成灵石——同一件修士，城里买是金价，宗门里招是灵石价。
   */
  source?: ProduceSource;
}

/**
 * 金币之外那份价格的钩子（矿石、木头、灵石……）。
 *
 * 和 modifyCost 分开：那个签名连着所有既有扩展，改成"价格对象"
 * 等于把每一个钩子都重写一遍，而它们关心的只有金币。
 * 这里进来的是**当前**的附加价格表，返回新的表即可（返回空表 = 不要额外资源）。
 *
 * baseCost 是兵种的原始金币价（没被 modifyCost 改过），goldCost 是折后价——
 * 想按"总价的 40% 再收资源"的扩展，应该用 baseCost 算，否则两次折价会叠加。
 */
export interface ResourceCostCtx {
  state: GameState;
  player: PlayerId;
  unitType: UnitTypeDef;
  /** 兵种表里写的原始金币价 */
  baseCost: number;
  /** 走完 modifyCost 之后的实际金币价 */
  goldCost: number;
  /** 当前已经确定的非金币价格（来自 costRes 字段） */
  cost: ResourceCost;
  /** 这次从哪儿造。语义见 `CostCtx.source`：拿不到就等于"不分产兵点"。 */
  source?: ProduceSource;
}

/**
 * 产出的钩子：把一个单位每回合的产出表交给你改。
 *
 * 纯函数，返回新表。多资源扩展靠它把原版经济单位的"金币收入"
 * 改写成"所在地形产粮/产材"，而不用去改两百多个兵种条目。
 */
export interface YieldCtx {
  state: GameState;
  unit: Unit;
  /** 已经算好的产出表（含金币、地形加成、临水加成） */
  yields: ResourceCost;
  /** 纯几何攻击范围判定（同图、含射程与高差修正），供需要按攻击范围加成的产出光环使用。 */
  inAttackRange?: (attacker: Unit, target: Unit) => boolean;
}

export interface IncomeCtx {
  state: GameState;
  player: PlayerId;
  income: number;
}

export interface VisionCtx {
  state: GameState;
  /** 同一席位同一次视野计算共用。仅缓存与具体单位、半径无关的加成。 */
  shared?: Map<string, number>;
  player: PlayerId;
  /** 具体是哪个单位在问视野；不填表示"这一方的整体视野" */
  unit?: Unit;
  base: number;
}

/**
 * 攻击范围钩子。
 *
 * 单独开一个而不是塞进 modifyMove：射程和移动是两件事，一个扩展可能只改其中一样
 * （「季节与气候」的阴雨就是"走得慢一点、还打得近一点"，两条互不相干）。
 */
export interface RangeCtx {
  state: GameState;
  unit: Unit;
  range: number;
}

/**
 * "对某个具体目标"的射程钩子。
 *
 * 和 modifyRange 的分工：那个只回答"我这回合射程是多少"（浓雾、暴雨），
 * 与打谁无关；这个回答"打那一个目标时射程是多少"——高差、遮挡这类
 * 需要知道目标站在哪儿的规则走这里。
 *
 * `targetTerrain` 为 null 表示"没有具体目标"（面板上的通用射程显示），
 * 这时扩展应当只给与目标无关的那部分修正。
 */
export interface RangeAgainstCtx {
  state: GameState;
  unit: Unit;
  targetTerrain: Terrain | null;
  range: number;
}

/**
 * 进入某一格的真实步耗钩子（在基础地形价之后、能力改价之前调用）。
 *
 * 有 `from` 才能表达"上坡比下坡贵"这类规则：只给目标格的话，
 * 同一格从山上走进去和从谷底走进去是两件事，钩子根本分不开。
 * 返回 undefined 表示不改。
 */
export interface StepCostCtx {
  state: GameState;
  /**
   * 正在走的单位。**可能为 null**：AI 在算"这张地形图好不好走"时还没有
   * 具体单位（那是一张给全军用的静态图）。扩展若要做兵种相关的改价，
   * 应当退到"只按地形算"的分支，而兵种自己的改价走 ability-hooks 的 moveCost。
   */
  unit: Unit | null;
  /** 出发格地形；从地图外/部署进来时为 null */
  from: Terrain | null;
  /** 目标格地形 */
  to: Terrain;
  /** 已经算好的基础价（地形表里的数） */
  cost: number;
}

/**
 * 空中一格的步耗（**只有飞行单位会问**）。
 *
 * 为什么不复用 `StepCostCtx`：那条对飞行是**整段跳过**的——飞行按一格 1 点算，
 * 不该被爬坡收费，所以 `stepCostInto` 见到 flyer 直接返回 1、一个钩子都不调。
 * 天气要改的是"风把飞机拖慢"，跟地形无关，而且逆风还是顺风要看**这一步的方向**，
 * 所以单开一个口子，签名里带 fromIdx / toIdx。
 *
 * 返回 undefined 表示不改。
 */
export interface AirStepCostCtx {
  state: GameState;
  unit: Unit;
  /** 出发格索引；从地图外/部署进来时为负数 */
  fromIdx: number;
  /** 目标格索引 */
  toIdx: number;
  /** 已经算好的基础价（飞行恒为 1） */
  cost: number;
}

export interface CityRegenCtx {
  state: GameState;
  city: City;
  /** 已经算好的基础回血量（0 表示本来就不回血） */
  regen: number;
}

export interface UpgradeCostCtx {
  state: GameState;
  player: PlayerId;
  city: City;
  /** 要升到的时代等级 */
  nextEra: number;
  /** 已经算好的基础费用（null 表示已封顶） */
  cost: number | null;
}

export interface KillCtx {
  state: GameState;
  victim: Unit;
  /** 击杀者；同归于尽时为 undefined */
  killer?: Unit;
  killerOwner: PlayerId;
  /**
   * 钩子里能用的那套 API（伤害、战报、兵种名都在里面）。
   *
   * 为什么死亡钩子也要它：亡语里的"自爆"要在这一刻就伤到旁人，
   * 而扩展没法 import 规则层（会绕成环）。`onDeath` 那条能力钩子早就带着它，
   * 扩展到的那条却没有——同样的活儿在两条路上门槛不一样，
   * 最后一定是"某个包里能写、别的包写不了"。
   */
  api: AbilityApi;
  /**
   * 清场：把场上所有血量归零的单位按"死亡"流程处理掉（战报、亡语、击杀钩子）。
   *
   * 在钩子里用 `api.hurtPhysical` 打死了人之后**必须**调它。别写
   * `state.units = state.units.filter(u => u.hp > 0)`——那样尸体是被抹掉了，
   * 但它自己的亡语不会触发，连锁反应到第二代就断（焦土砸死自爆兵，
   * 自爆兵不会炸）。这一条是 2026-11-13 死亡合一之后才有的口子。
   */
  sweepDead: () => void;
}

/**
 * 「真的造成了伤害」的通知（2026-12-14）。
 *
 * ── 为什么需要它 ─────────────────────────────────────────────────
 *
 * 修真的「战斗历练」改成了"按伤害攒，不按人头攒"，所以它需要**每一次伤害**。
 * 可扩展层原来只有 `onUnitKilled`（只有打死才有），
 * 而 `onStrike` 那条是**单位能力**的钩子（`stagedOfUnit` 只收挂载者的能力），
 * 扩展根本够不着。
 *
 * 于是加这一个：主伤害 + 全部溅射，各通知一次。
 *
 * ── 只报"真打出来的"，不报纸面伤害 ────────────────────────────────
 *
 * `damage` 是已经过护甲、减伤、真实伤害各段结算之后的**净值**。
 * 拿纸面伤害算历练，高甲单位就会变成提款机（打不动也照样涨）。
 *
 * ── 不报反击 ──────────────────────────────────────────────────────
 *
 * 反击是**挨打之后还手**，不是主动历练。修真那边靠这条区分
 * "我出去历练"和"我在家里被人打"，所以这里明确不报。
 * （如果以后有扩展要反击，再加一个 `kind: 'counter'` 字段，别让它自己判断。）
 */
export interface DealDamageCtx {
  state: GameState;
  /** 出手方 */
  attacker: Unit;
  /** 挨打方 */
  defender: Unit;
  /** 实际造成的伤害（净值，已过全部结算） */
  damage: number;
  /** 这一下是溅射余波还是主命中 */
  splash: boolean;
}

export interface TurnStartCtx {
  state: GameState;
  player: PlayerId;
  /**
   * 能力层 api。
   *
   * 加它的理由和 `onUnitDamaged` 一样：回合开始的结算经常要副作用
   * （侵蚀扣血、策反换主、写战报）。没有 api 就只能各自 `hp -=` 或直接改
   * `owner`，正好绕开"扣血只有一个出口""换主只有一个出口"这两条纪律。
   */
  api: AbilityApi;
}

/**
 * 回合末钩子。
 *
 * 和 `onTurnStart` 分开，是因为它能**改状态**：掉血、扣钱、写战报。
 * 但"死"这件事仍然归规则层——钩子只管把血扣到 0，
 * 清场、记击杀、判负由 rules 在钩子跑完之后统一做。
 * 这样扩展可以随便加伤害来源，又不会各自造一套半成品死亡逻辑。
 */
export interface TurnEndCtx {
  state: GameState;
  /** 刚刚结束回合的那一方 */
  player: PlayerId;
  /**
   * 造成**真实伤害**（不吃护甲），给维护费不足、天气持续伤害这类用它。
   *
   * 没有攻击方，也不该被守御阵挡下来——但它仍然是"内生损耗"，
   * 不是一次打击：不触发受伤钩子（挨打反击、受击回血都不该被交税触发）。
   * 血量归零由规则层统一清场。
   *
   * 想造成**有攻方的物理伤害**（爆炸、落石），用 `onUnitKilled` 那个
   * `hurtPhysical`，那条会走护甲、转移和受伤钩子。
   */
  hurt: (u: Unit, amount: number) => void;
  /**
   * 能力层那套 api（判定能不能站、生成/击杀、写战报）。
   *
   * 加它的理由和 `onUnitDamaged` 那条一样：回合末钩子里能做的事几乎都要副作用
   * （比如「勾魂」要把人往暗影里挪），没有 api 就只能自己 `u.x = ...`，
   * 正好绕开"站位只有一个判定"这条纪律。
   */
  api: AbilityApi;
  /** 写一条战报 */
  log: (p: PlayerId, text: string) => void;
}

export interface MatchStartCtx {
  state: GameState;
}

export interface AttacksCtx {
  state: GameState;
  unit: Unit;
  attacks: number;
}

export interface SplashCtx {
  state: GameState;
  attacker: Unit;
  /** 兵种表里的初始溅射半径 */
  splash: number;
}

/**
 * 「**外部纳入**」的上下文。
 *
 * 和 `onUnitSpawned` / `onRuleEnabled` 这些"本体事件"分开：这组钩子只回答一件事——
 * **某样收容物（单位 / 物品 / 地形 / 能力 / 世界规则）从"外部"被带进这一局的那一刻**。
 * 例：收容物「螺旋路」把一只未进场的收容物放出来。
 *
 * 口径（作者 2026-12-21）：
 *   · 每次从**外部**进来都调（不是"这一局第一次"）；单位自己在场上复制/增殖/孵化**不算**——
 *     那条路径上的生成入口要显式标 `source: 'internal'`（缺省就是 internal，见 `AbilityApi.spawn`）；
 *   · 放哪、归谁、长什么样，由被纳入的**收容物自己**在这个时机决定；
 *   · 释放方（如螺旋路）只需调用 `api.releaseIntoMatch(id, …)`。
 */
/**
 * 「外部纳入」的**类别清单**（唯一出处，2026-12-25 收口）。
 *
 * 以前这个五选一联合类型（现在是六选一）在 `ability-hooks.ts` / `rules.ts` /
 * `expansions.ts` / `spiral-road` 里各抄一份，加一类要改四处、容易漏。
 * 现在**只在这里定义**：值 = `fireExternalEnter` 查哪张钩子表（见 `EXTERNAL_HOOK_OF_KIND`）。
 * 加一类 = 这里加一行 + `EXTERNAL_HOOK_OF_KIND` 加一行 + `ExpansionHooks` 加一个钩子字段。
 */
export const EXTERNAL_KINDS = ['unit', 'item', 'terrain', 'ability', 'rule', 'space'] as const;

/** 被外部带进这一局的收容物类别（unit / item / terrain / ability / rule / space） */
export type ExternalKind = (typeof EXTERNAL_KINDS)[number];

/**
 * 类别 → `ExpansionHooks` 上那个钩子的字段名（「按类别找钩子」唯一的一张表）。
 *
 * 注：`ExpansionHooks` 的声明在本文件稍后；这里先写字符串字面量，`fireExternalEnter`
 * 拿到的是字符串（不再 `as` 任何隐藏的联合类型——那正是以前分散的根源）。
 * 加一类时这里不加一行 `fireExternalEnter` 会拿着缺的 key 去查一个不存在的钩子，
 * 所以测试里有一条守着「EXTERNAL_KINDS 每一项 → 这张表里都有」。
 */
export const EXTERNAL_HOOK_OF_KIND: Record<ExternalKind, string> = {
  unit: 'onUnitEnteredFromOutside',
  item: 'onItemEnteredFromOutside',
  terrain: 'onTerrainEnteredFromOutside',
  ability: 'onAbilityEnteredFromOutside',
  rule: 'onRuleEnteredFromOutside',
  space: 'onSpaceEnteredFromOutside',
};

export interface ExternalEnterCtx {
  state: GameState;
  api: AbilityApi;
  /** 被纳入的是哪一类 */
  kind: ExternalKind;
  /** 被纳入的 id（兵种 id / 物品 id / 地形 id / 能力 id / 规则 id / 空间 id） */
  id: string;
  /** 谁带进来的（一般 = 当前行动方；没有就 null） */
  by?: PlayerId | null;
  /** 落点建议（可空）：螺旋路放在自己旁边一格时给的是那一格 */
  at?: { board?: BoardId; x: number; y: number };
  /**
   * 是哪条能力把这样收容物从外部带进来的（信息深度裁决用，2026-12-24 晚加）。
   * 例：螺旋路触发 = 「螺旋路」能力（深度 10）；资料卷「翻阅」= 「资料卷持有者」（深度 42）；
   * 「常态」= 「常态」能力（深度 101）。不传 = 深度 0。
   * 收容物自己的落点声明（`placement-hooks.ts`）会把它继续传给 `api.spawn` / `api.changeTerrain` /
   * `api.spawnItem` / `api.changeTerrain`，这样落点那一格上的现实稳定光环才能做裁决。
   */
  sourceAbility?: string;
}

export interface ExpansionHooks {
  /** 纯函数：修正伤害 */
  modifyDamage?: (c: DamageCtx) => number;
  /** 纯函数：修正攻城伤害（野战那套钩子不参与攻城） */
  modifySiegeDamage?: (c: SiegeDamageCtx) => number;

  /**
   * 纯函数：**在伤害最后再追加一段**（返回新的整段伤害）。
   *
   * 给「某个兵天生带的额外伤害」用，**不用做成能力**——见 `TrueDamageAddCtx`
   * 的注释，那里写了为什么需要它、跑在哪一步。
   *
   * 调用方保证：**只有野战会调**（攻城那条路不算额外伤害）。
   * 第一个判断通常是「这个兵有没有这个属性，没有就原样返回」，
   * 所以大部分兵只花一次函数调用。
   */
  extraTrueDamage?: (c: TrueDamageAddCtx) => number;
  /** 纯函数：修正护甲（会在破甲之前生效） */
  modifyArmor?: (c: ArmorCtx) => number;

  /**
   * 选址否决：这条建筑**这一格**为什么不能盖（返回 null = 可以）。
   *
   * 和 `buildSiteError` 分工：核心只判通用的那几条（越界、占位、地形、距离、
   * 会不会把城堵死），**扩展独有的上限**（"每颗星球每方只能有一座接驳站"）
   * 走这里。不放进兵种数据，是因为它要读局面（你已经盖了几座），
   * 而兵种表是纯数据。
   *
   * 拿到的是**建造者所在那张图**的投影（`boardStateOf`）：`state.units`
   * 只有这张图上的兵，直接 filter 就是"这个星球上有几座"。
   */
  buildProblem?: (c: {
    state: GameState;
    player: PlayerId;
    typeId: string;
    x: number;
    y: number;
  }) => string | null;
  /** 纯函数：修正移动力 */
  modifyMove?: (c: MoveCtx) => number;
  /** 纯函数：修正兵种造价 */
  modifyCost?: (c: CostCtx) => number;
  /** 纯函数：修正金币之外的那部分造价（矿石、木头、灵石……） */
  modifyResourceCost?: (c: ResourceCostCtx) => ResourceCost;
  /** 纯函数：修正单位每回合的产出（金币换成资源这类改写走这里） */
  modifyYield?: (c: YieldCtx) => ResourceCost;
  /** 纯函数：在所有扩展的 `modifyYield` 完成后再套用的产出倍率（如奇美拉三相之力翻倍），避免受扩展勾选顺序影响。 */
  modifyYieldPost?: (c: YieldCtx) => ResourceCost;
  /** 纯函数：修正回合收入 */
  modifyIncome?: (c: IncomeCtx) => number;
  /** 纯函数：修正视野半径 */
  modifyVision?: (c: VisionCtx) => number;
  /**
   * 纯函数：这个单位身上**除了兵种能力和 extraAbilities 之外**的光环来源。
   *
   * 给"模块类"光环用（装甲的集群协议、指挥车坞）。走这里而不是塞进 abilities：
   * 模块是数据表里的条目，挂函数字段会让 `MODULES` 从纯数据变成不能序列化的东西。
   * 返回单个或多个都行；断电的模块自己过滤掉（钩子拿得到 state，能查断电）。
   */
  extraAura?: (c: { state: GameState; unit: Unit }) => AuraSpec | AuraSpec[] | null;
  /**
   * 纯函数：这个玩家此刻被**强行点亮**的格子（格索引数组）。
   *
   * 和 `modifyVision` 分工不同：那个改的是"我的兵能看多远"，
   * 这个改的是"有些地方我本来不该看见，但现在看见了"。
   * 异象、照明弹、侦察机都是这一类。
   *
   * 这个钩子挂在 `visibleTilesOf` 里，所以**规则层和 AI 一起认**：
   * 被点亮的格子，敌方不但看得见，还能据此寻路、开火、判断威胁圈。
   * 想只改画面不影响决策，就别用这个钩子（那是 fog.ts 的事）。
   *
   * 必须是纯函数：视图渲染、记忆刷新、AI 推演都会反复调它。
   * 返回的是格索引（`y * w + x`），不是坐标对——调用方直接往 Set 里塞。
   */
  extraVision?: (c: { state: GameState; player: PlayerId }) => readonly number[];
  /**
   * 和 extraVision 一样、但**按图**给（2026-12-17，给「口袋次元」全图视野用）：
   * 返回这张图上该玩家额外看得见的格索引（y * w + x）。任何图都认（extraVision 仍只地球）。
   * 必须是纯函数。
   */
  extraVisionBoard?: (c: { state: GameState; player: PlayerId; board: BoardId }) => readonly number[];

  /**
   * 有单位真的掉了血（伤害已经写进 hp，死亡流程还没开始）。
   *
   * 给"被打断/被打醒"这一类规则用：太空的月壤采样被打一下就作废，
   * 走的就是这条。和 `modifyDamage` 分工不同——那个改的是数值，
   * 这个只在"确实掉了血"之后通知一声（`amount > 0`）。
   *
   * 不要在这里再扣血或杀人：死亡判定在 hurtUnit 之后的主流程里，
   * 这里动血会让"这一下到底打死了没有"变成两处口径。
   */
  onUnitDamaged?: (c: {
    state: GameState;
    unit: Unit;
    amount: number;
    source?: Unit;
    /** 这一下伤害的**来源名字** */
    sourceName?: string;
    /**
     * 能力层的那套 api（扣血、击杀、写战报……）。
     *
     * 加它的理由：这个钩子挂在"伤害已经落地"之后，能做的事几乎都要副作用
     * ——把伤害传给同类、偷资源、回血。没有 api 的话这些只能各自去 `hp -=`，
     * 正好绕开"扣血只有一个出口"那条纪律。
     */
    api: AbilityApi;
  }) => void;

  /**
   * 有人**真的对一座城出手了**（`doSiege` 里城墙耐久已经结算完、一次真实的攻城）。
   *
   * 和 `onUnitDamaged` 同一路数的「通知」钩子：给「打了就成长」这类能力用——
   * 2027-01-02 用户：不灭孽蜥的「无限适应」要**打什么不破防都翻倍**，包括砸城；
   * 它原来只挂在 `onStrike`（打单位才跑），砸城走 `doSiege` 没这条钩子。
   * `damage` 是这一下真实扣掉的城墙耐久（已减护甲）；`city.armor` 是城的护甲。
   * 只在真实结算里调（预览/试算的 `damageToCity` 不调），不会污染预览。
   */
  onSiegeStrike?: (c: {
    state: GameState;
    attacker: Unit;
    city: City;
    damage: number;
    api: AbilityApi;
  }) => void;

  /**
   * 这个单位现在**能不能下命令**。返回字符串 = 不能，字符串是给玩家的理由。
   *
   * 和技能的 readyCheck 不是一层：那个说的是技能自身的冷却/资源，
   * 这个说的是**单位被外力按住**——封印、眩晕、冰冻都该走这里。
   *
   * 规则层会在移动 / 攻击 / 攻城 / 放技能 / 建造这五个入口统一问一次，
   * 扩展只要实现这一个钩子，不用去改每个动作的判定；漏掉一个入口就会变成
   * "能走不能打"这种半封印的 bug，很难发现。
   *
   * 注意别在里面写 O(n²)：每次下命令都会问一遍。
   */
  canCommand?: (c: { state: GameState; unit: Unit }) => string | null;

  /**
   * 这个产兵点现在能不能造这个兵。返回字符串 = 不能，字符串是给玩家的理由。
   *
   * 和 `canProduce`（白名单）分工：白名单是数据里写死的"这营出什么"，
   * 这个钩子是"此刻还有什么额外条件"——境界不够、灵石不够、
   * 炉边要站个炼器师、本局开启了某个限制……
   *
   * 常见的地形条件不用走这里：兵种数据上的 `produceNear` 已经能表达
   * "贴着森林/山/灵田才造得出来"，那条有现成的几何和默认文案（规则书要印）。
   *
   * 必须在**规则、面板、AI**三处都生效，所以由 rules.produceAt 统一调用，
   * 扩展只要实现这一个函数，不用去改三个地方。
   */
  produceBlocked?: (c: {
    state: GameState;
    source: ProduceSource;
    target: UnitTypeDef;
  }) => string | null;
  /** 只在正常落点已满或产线处于冷却时询问。价格和名单仍由 produceAt 决定。 */
  extraProduction?: (c: { state: GameState; source: ProduceSource }) => boolean;
  /** 实际扣费落子后才记账。预览、空格不足和支付失败都不触发。 */
  onProduced?: (c: { state: GameState; source: ProduceSource; extra: boolean }) => void;
  /** 对局动作全部结算完成后，统一维护进出光环的实例状态。 */
  afterAction?: (c: { state: GameState; previous: GameState; action: Action; api: AbilityApi }) => void;
  /** 只影响复活候选名单，不能抹掉本次战损。返回 false 表示不留下可供复生的遗体。 */
  recordFallen?: (c: { state: GameState; unit: Unit; record: FallenRecord; action: Action }) => boolean;
  disbandProblem?: (c: { state: GameState; unit: Unit }) => string | null;

  /**
   * 护盾：在扣血之前先把伤害吃掉一部分。返回**吸收了多少点**。
   *
   * 和 `redirectDamage` 的分工：那条是"换个人挨打"（伤害照样落在某个单位身上），
   * 这条是"伤害被一层没有实体的东西吃掉"，既不进任何单位的血条，也不算挨打。
   *
   * 几条由规则层保证的约束：
   * - 只在**非损耗**伤害上问（中毒、维护费不该被盾挡）；
   * - 连续问所有扩展，`amount` 是**剩余量**；某一层吸收后剩余为 0 就停；
   * - 钩子自己负责改自己的护盾数据，引擎不碰它。
   */
  absorbDamage?: (c: {
    state: GameState;
    victim: Unit;
    amount: number;
    source?: Unit;
  }) => number;
  /**
   * 这一下「吞伤害」自己的**信息深度**（2026-12-22 用户定：锁血这类「吞伤害」也是减伤，
   * 遇到「攻击不能减小伤害」要按信息深度裁决）。
   *
   * 按 `victim` 报（同一个包里蜡像锁血 100、瘦长锁血 1000，不能共用一个数）。
   * 不写 = 0（最容易被压过）。
   */
  absorbDamageDepth?: (c: { state: GameState; victim: Unit }) => number;

  /**
   * **「即将掉血前」的减伤时机**。
   *
   * 在 `hurtUnit` 里、护盾 / 吸收都跑完之后、真正 `debitHealth` 之前问一次：
   * 每个扩展返回「这一下**再减掉多少伤害**」（0 = 不减）。所有扩展问完之后按顺序累加，
   * 但**每条都要先过「攻击不能减小伤害」的信息深度裁决**（见 `damageReduceGateInner`）：
   * 攻方（`source`）带有「不许减小伤害」的能力（法棍 101）且深度 > 这条减伤的深度时，
   * 这一条减伤整段不生效（伤害保持原值）。
   *
   * 为什么不是 `absorbDamage`：那个钩子语义是「吸收/吞掉」（锁血、护盾），
   * 和「减 10 点」是两种东西——深度比较时要和「这条减伤」的深度比，
   * 所以另开一条带深度伴随字段的钩子（`onBeforeLoseHpDepth`）。
   *
   * 只对**非损耗**伤害问（中毒、维护费、自损不触发）；返回减掉的点数。
   *
   * **内源损耗也会问**了（`attrition: true`）——
   * 各扩展自己按 `sourceAbility` 的深度 / `attrition` 标志决定要不要拦（比如生物力场
   * 37 > 腐烂 7 → 力场会去减腐烂的掉血，这是深度规则的预期结果）。
   */
  onBeforeLoseHp?: (c: {
    state: GameState;
    victim: Unit;
    amount: number;
    source?: Unit;
    /** 这一下是不是「内源损耗」（中毒/腐烂/维护费…） */
    attrition?: boolean;
    /** 这一下从哪来（如腐烂 = 'possession-mask-rot'，深度比较用） */
    sourceAbility?: string;
    /** 这一下伤害的**来源名字**：单位名 / 技能名 / 状态名 / 地形名 / 能力名 / 物品名 / 场名 */
    sourceName?: string;
  }) => number;
  /**
   * `onBeforeLoseHp` 这条减伤自己的**信息深度**。
   * 和 `absorbDamageDepth` 同一套：按 `victim` 报（同一个包里不同的被动可以不一样）。
   * 不写 = 0。
   */
  onBeforeLoseHpDepth?: (c: { state: GameState; victim: Unit }) => number;

  /**
   * **「这一下影响到这名单位」的最终裁决**（信息深度裁决）。
   *
   * 和上面那些「某一类效果专用」的钩子不同：这是**统一的一道闸门**——引擎在
   * 「对某个单位产生影响」的地方（伤害、状态、位移、心智、死亡…）问一遍：谁不允许
   * 这个影响落在 `target` 身上（返回 `true` = **无效化**这次影响，不产生任何后果）。
   *
   * 判深度由扩展自己算（如「绝对排斥动力装甲」：深度 < 5000 且不是内生损耗 → 拒收）。
   * 引擎只给时机。不写 = 没有这道闸门（行为不变）。
   */
  /**
   * **这个单位此刻显示的名字**（名字篡改类收容物用，如「烤面包机」光环内/被同化的单位）。
   * 返回非空字符串 = 用它当名字；返回空/不写 = 用兵种名。
   * 读名字统一走 `rules.unitDisplayName(s, u)`（面板/侧栏/战报都用它）。
   */
  unitDisplayName?: (c: { state: GameState; unit: Unit }) => string | undefined;

  rejectEffect?: (c: {
    state: GameState;
    /** 要被影响的那个单位 */
    target: Unit;
    /** 哪一类影响：伤害 / 状态 / 位移 / 心智 / 死亡 / 生成（生成前按格子裁决——2026-12-24）/ 生成物品（同上，2026-12-24 晚加） */
    kind: 'damage' | 'status' | 'displace' | 'mind' | 'kill' | 'spawn' | 'item-spawn';
    /** 施压方的那条能力（深度比较用；没有 = 深度 0） */
    sourceAbility?: string;
    /** 施压方那条能力的信息深度（没有 = 0）——已经替扩展查好，免得每个扩展自己查 */
    sourceDepth: number;
    source?: Unit;
    /** 是不是内源损耗（中毒/腐烂这类：默认不拒收） */
    attrition?: boolean;
  }) => boolean;

  /**
   * **这次状态施加要不要跳过「兵种等级免疫」**（`isImmuneToStatus`）。
   *
   * 核心只给时机：`putStatusOn` 在「状态施加前裁决（`diffStatusEffect`）不表态」之后、
   * 等级免疫之前问一遍；有扩展返回 `true` → **不调** `isImmuneToStatus`（直接往下贴）。
   *
   * 判定规则由扩展自己写（例如收容包：`sourceAbility` 指向一条 `infoDepth > 0` 的能力
   * —— 收容物负面永远走信息深度裁决，不和 tier 比）。核心不认识「信息深度」。
   */
  classTierBypass?: (c: {
    state: GameState;
    target: Unit;
    /** 要贴的状态（已注册 id） */
    status: string;
    /** 谁在施加（没有来源时为 undefined） */
    source?: Unit;
    /** 施加方那条能力的 id（没有时为 undefined） */
    sourceAbility?: string;
  }) => boolean;

  /**
   * `modifyDamage` 那条减伤（孽蜥「xx单位抗性」）的**信息深度**（抗性变成一条能力，
   * 每次在信息深度裁决中被无效化 → 无限适应把这个能力的信息深度翻倍）。
   *
   * 按 `（attacker, defender）` 报：只有这一刀「不许减」时才会拿来和攻方深度比。
   * 不写 = 0（最容易被压过）。
   */
  damageReduceDepth?: (c: { state: GameState; attacker: Unit; defender: Unit }) => number;

  /**
   * 这条减伤被「攻击不能减小伤害」**无效化**了（孽蜥「xx单位抗性」每次在信息深度
   * 裁决中被无效化 → 无限适应把它的信息深度翻倍）。
   *
   * 由核心在 `computeDamage` 里调：攻方「不许减」生效、且守方的 `damageReduceDepth` 比它浅时。
   */
  damageReduceDenied?: (c: { state: GameState; attacker: Unit; defender: Unit }) => void;

  /**
   * 这一次伤害由谁来接。返回 `null` = 不转移（默认）。
   *
   * 守御阵用它：半径内的友军挨打时，把伤害接到阵自己身上。
   *
   * 几条由规则层保证的约束，扩展不用自己防：
   * - **一次伤害只问一次**。返回的接替者不会再被问一遍，所以 A 转给 B、B 再转回 A
   *   这种死循环不可能出现；
   * - 接替者必须活着、还在 `s.units` 里，否则按原目标结算；
   * - **不会问"要不要转给自己"**——阵自己挨打时不会被自己接住。
   *
   * 只对**直接伤害**生效（普攻、溅射、反击、塔、地雷、技能直伤）。
   * 中毒/灼烧这种"已经贴在身上的状态"和自损不走这里：状态还在原目标身上，
   * 血却从别人身上掉，两边的账都对不上。
   */
  redirectDamage?: (c: {
    state: GameState;
    /** 本来要挨打的那个 */
    victim: Unit;
    amount: number;
    /** 谁打的；地雷、状态这类没有来源 */
    source: Unit | undefined;
  }) => Unit | null;

  /** 纯函数：修正攻击范围 */
  modifyRange?: (c: RangeCtx) => number;
  /** 纯函数：修正"对某个具体目标"的攻击范围（高差、遮挡） */
  modifyRangeAgainst?: (c: RangeAgainstCtx) => number;
  /**
   * 这个单位**能不能施法**。返回字符串 = 不能，字符串是给玩家的理由。
   *
   * 和 `canCommand` 的分工：那条管"能不能下命令"（移动/攻击/施法一起封），
   * 这条只封**法术**——沉默就该是"手能动、嘴不能念"，而不是整个人被钉住。
   */
  canCastSkill?: (c: {
    state: GameState;
    unit: Unit;
    skill: { id: string; effect: string };
  }) => string | null;

  /**
   * 这个单位**能不能踏进这一格**。返回 false = 当成挡住。
   *
   * 和 `blockedFor` 的关系：那条是地形/占位/城市这些**引擎自己的**规则，
   * 这条是扩展额外加的"软墙"。问的地方就在 `blockedFor` 里，所以寻路高亮、
   * 实际移动、上船下船三处口径一致——不会出现"看着能走、点了走不过去"。
   *
   * 梦境相位就是用它：被困住的单位出不了梦的半径。
   */
  canEnterTile?: (c: {
    state: GameState;
    unit: { type: string; owner: PlayerId; id?: string; custom?: Record<string, unknown> };
    x: number;
    y: number;
  }) => boolean;

  /** 纯函数：修正进入某一格的真实步耗（爬坡） */
  modifyStepCost?: (c: StepCostCtx) => number | undefined;
  /**
   * 纯函数：修正**飞行**进入某一格的步耗（逆风）。
   *
   * 和 `modifyStepCost` 分开是因为那条对飞行不调用（飞行不看地形起伏）。
   * 这里问的是"风"，参数里带方向——逆风加价、顺风原价，是这一步的事。
   */
  airStepCost?: (c: AirStepCostCtx) => number | undefined;
  /**
   * 纯函数：这一局某类地形有多高（层）。
   *
   * 只给查询、不给计算：高度本身没有意义，意义在"高差怎么影响射程和步耗"，
   * 那两条由 modifyRangeAgainst / modifyStepCost 表达。把它单独列出来，
   * 是为了让界面能显示"这里的台地比平原高 2 层"而不必自己去猜扩展的私有表。
   * 没注册的扩展等于所有地形一样高。
   */
  terrainHeight?: (terrain: Terrain) => number;
  /**
   * 纯函数：**某个单位**的高度修正。
   *
   * 地形高度说的是"这块地多高"；这里说的是"这个单位比脚下地形高（或低）几层"——
   * 给"单位自身的高度异常"用（如收容物「螺旋路」）。返回值叠在 `terrainHeightOf(脚下地形)` 上，
   * 成为这个单位的真实高度（`unitHeightOf`）：步耗爬坡、射程高差、视线遮挡三处都读它。
   * 不挂（或返回 0）= 单位高度 = 脚下地形高度，和今天完全一样。纯函数，面板、AI 试算都会调。
   */
  unitHeightAdjust?: (c: { state: GameState; unit: Unit; base: number }) => number;
  /** 纯函数：修正城市每回合回血量 */
  modifyCityRegen?: (c: CityRegenCtx) => number;
  /** 纯函数：修正升级时代的费用（返回 null 表示已封顶） */
  modifyUpgradeCost?: (c: UpgradeCostCtx) => number | null;
  /** 有副作用：单位被消灭之后 */
  onUnitKilled?: (c: KillCtx) => void;
  /**
   * **拦截死亡**（2026-12-24 R4 / D4「死亡终结」用）：一个单位要走 `killUnit` 时问一遍——
   * 返回 `true` 或 `{ block: true, depth? }` = **拦下这次死亡**（不删单位、不跑亡语、
   * **不记击杀**、不掉落，`hp` 夹到 0）；返回 `false` / `undefined` = 照常死。
   *
   * `depth` 是**拦截方自己的能力深度**（死亡终结 = 66）——核心拿它去过统一裁决
   * `rejectEffect`（`kind: 'kill'`）：被现实稳定光环（初始深度 90，可提升）覆盖的地方，
   * 66 < 90 → 这次拦截被**无效化**，走正常死亡。**核心不认识这个数**（不再硬编码 66）。
   * 不写 `depth` = 深度 0（现实稳定光环只挡 (0, 锚当前深度)，所以不会被光环无效化）。
   *
   * 建筑不由扩展拦（`killUnit` 里放行 `category === 'building'`）；城市本来就不走 `killUnit`。
   */
  interceptDeath?: (c: {
    state: GameState;
    victim: Unit;
    killer?: Unit;
    /** 凶手那条能力的 id（信息深度裁决用；不传 = 深度 0） */
    killerAbility?: string;
  }) => boolean | { block: boolean; depth?: number; blockLog?: boolean; reviveFraction?: number };
  /**
   * **单位出场**（2026-12-17，作者：上帝模式直接摆兵时这东西没出现美术——需要一个“出场”钩子）。
   * 单位被生成到场上的那一刻（`api.spawn`、上帝模式 `placeUnit` 等）→ 扩展可以在这里给单位
   * 定美术（雕像/蜡像的随机/沿用贴图）、打标记……
   * 传的是 `state` 与刚生成的 `unit`（拿得到它的坐标/主人/类型）。
   */
  onUnitSpawned?: (c: { state: GameState; unit: Unit; api: AbilityApi }) => void;
  /**
   * **物品落地时**：一件具体物品（`item:<id>`）刚被放到 `state.drops` 里的那一刻。
   *
   * 触发点：`dropItemAction`（玩家点「放下」）、`dropItemsOnDeath`（单位 / 建筑阵亡掉落）、
   * `api.spawnItem`（外部把物品放到某格）。核心只发通知，**不认识任何具体扩展**——
   * 由扩展自己决定要不要把它「吸走」「销毁」或什么都不做。
   *
   * 扩展可以在钩子里改 `state`（比如把这个 drop 从 `state.drops` 里摘掉、塞进别的背包）。
   */
  onItemDropped?: (c: { state: GameState; x: number; y: number; board: BoardId; itemId: string }) => void;
  /**
   * **放下物品之前**（核心 `drop:<uid>` 的拦截口）：扩展可以先决定这件东西去哪。
   *
   * 核心在 `doUnitAction` 里处理 `drop:` 之前先问一遍所有扩展：
   *   · 返回 `true` = **这次放下已经由扩展处理完**（物品已离手、去向由扩展定），
   *     核心不再走默认的「放到脚下」；
   *   · 返回 `false` / `undefined` = 不认领，核心照常把物品放到脚下并吹 `onItemDropped`。
   *
   * 例：藏经阁「放下」书 → 优先塞进附近修士的背包（修真在 `onUnitAction` 里拦走），
   * 核心不认识修真，只认这个钩子。**返回 true 时扩展应已完成 `removeItem`**。
   */
  beforeItemDrop?: (c: { state: GameState; unit: Unit; uid: string; itemId: string }) => boolean | void;
  /**
   * 单位**走完一步之后**的收尾时机（`doMove` 在 `unit.moved = true` 旁边问一句）：
   * 扩展返回 `false` → 把 `moved` 改回 `false`（这一回合还能再走）。
   * 例：弹力球「神速」（移动力没消耗完 `moved` 不置 true）。
   */
  afterMove?: (c: { state: GameState; unit: Unit; fromX: number; fromY: number; toX: number; toY: number }) => boolean | void;
  /**
   * **单位走了一格**。
   *
   * `doMove` 把这一手 `movePath` 里的**每一格**按顺序发给扩展（`from → to` 坐标）：
   * 不是只给起点和终点——收容物「螺旋路」要按"每一步"判顺时针/逆时针，还要判
   * "路径（含落脚格）上有没有出现非螺旋路"。给了路径中间的格子，扩展才分得清
   * "绕一圈回到原地"和"没动"。
   *
   * 有副作用（可以改局面，如改单位的高度修正）：放在 `onLeave` 之后、`onEnter` 之前，
   * 此时 `unit.x/y` 已经改成了这一格的坐标。
   */
  onUnitStep?: (c: {
    state: GameState;
    unit: Unit;
    fromX: number;
    fromY: number;
    toX: number;
    toY: number;
    api: AbilityApi;
  }) => void;
  /* ── 外部纳入：某样收容物从"外部"被带进这一局的那一刻 ── */
  /**
   * 单位被**从外部**带进来（螺旋路放出来等）。自己增殖/复制/孵化出来的**不调**。
   * 被纳入的收容物在这里自己决定"放哪、归谁"：自己找位置 `api.spawn(...,{source:'external'})`。
   */
  onUnitEnteredFromOutside?: (c: ExternalEnterCtx) => boolean | void;
  /** 物品被从外部带进来（掉到地球某一格）：自己挑位置写 `state.drops` 等 */
  onItemEnteredFromOutside?: (c: ExternalEnterCtx) => boolean | void;
  /**
   * **物品进了一个单位的背包**（进背包就自动戴上面具）。
   *
   * ⚠️ 后**已退役**：占据面具改由能力 `possession-mask-wearer` 的
   * `onEquip` 钩子做（`items.addItem` 里 `fireItemEquip` → 能力钩子）。这个字段保留着、
   * 不再有注册者/调用者——新代码请用 `AbilityHooks.onEquip`。
   *
   * 通知点在 `items.addItem` 末尾：任何把物品塞进 `u.items` 的路（拾取、上帝模式给物品、
   * 开箱、`addItem`）都会走到。实现走零依赖注入口 `containment/common/item-added-hook.ts`
   * （`items.ts` 不能反向 import 扩展——会成环），收容包在 `containment/index.ts` 底部登记。
   * 注意：`item` 是刚塞进去的那一条（`u.items` 里的引用）。
   */
  onItemAdded?: (c: { state: GameState; unit: Unit; item: ItemInstance; api: AbilityApi }) => void;
  /** 地形被从外部放进这一局（某格被改成它）：自己挑格子改地形 */
  onTerrainEnteredFromOutside?: (c: ExternalEnterCtx) => boolean | void;
  /** 能力被从外部挂到某个单位身上（挑一个单位 `extraAbilities` 加 id） */
  onAbilityEnteredFromOutside?: (c: ExternalEnterCtx) => boolean | void;
  /** 世界规则被从外部放进这一局（一般走 `api.setRuleOn`；这个钩子是"已经生效了"的通知） */
  onRuleEnteredFromOutside?: (c: ExternalEnterCtx) => boolean | void;
  /**
   * 异空间（一张懒创建的新棋盘）被从外部带进这一局（`id` = 空间的 id）。
   * 收容物自己在这里建图（`state.boards[id] = ...`），返回 true 认领这次纳入。
   * 第一个用户：「曲速泡」（`containment/warp-bubble/`，2026-12-25）。
   */
  onSpaceEnteredFromOutside?: (c: ExternalEnterCtx) => boolean | void;
  /**
   * 有副作用：**真的造成了伤害**（主命中与每一下溅射各通知一次，反击不通知）。
   *
   * 和 `onUnitKilled` 的区别就一句话：伤害发生了 vs 人死了。
   * 修真用它攒「战斗历练」——打伤也算历练，不必等打死。
   */
  onDealDamage?: (c: DealDamageCtx) => void;
  /**
   * 有副作用：**施工完成的那一刻**（工地变成正式建筑）。
   *
   * 两条路都要喊：回合开始到账完工（`advanceConstruction`）和
   * 工兵当场补最后一把力（`doBuild`）。只喊一边的话，"补完最后一下"建出来的
   * 东西永远不会触发钩子，而这正是老玩家最常用的盖法。
   *
   * 第一个用户是月球定居点：它完工的那一刻要从"建筑"变成"一座城"。
   */
  onUnitBuilt?: (c: { state: GameState; unit: Unit }) => void;
  /**
   * 有副作用：**一座城被打成废墟**的那一刻（守军还没被挤出去）。
   *
   * 建筑被拆没有城市那条流程，所以想"城塌了就怎样"的扩展只能挂这里。
   * 第一个用户是月球定居点：它被打塌时**不留废墟**——直接从场上消失。
   */
  onCityRazed?: (c: { state: GameState; city: City; prevOwner: PlayerId | null }) => void;
  /** 有副作用：某方回合开始时 */
  onTurnStart?: (c: TurnStartCtx) => void;
  /**
   * 有副作用：**某方的收入刚结算完**——就在 `doEndTurn` 的 `settleIncome` 之后、
   * `recoverCities` 之前、`onTurnStart` 之前（2026-12-24 R4/D1「半衰期」用）。
   *
   * 和 `onTurnStart` 的差别只有一个：`onTurnStart` 是回合开始那一段的"批量口"，
   * 而这里正好夹在"收入打进账本"和"其它回合开始的事"中间——想对**结算完之后的资源**
   * 动手（比如减半）只能挂这里。
   */
  onIncomeSettled?: (c: TurnStartCtx) => void;
  /**
   * 有副作用：**一圈走完**（`doEndTurn` 里 `round` +1 的那一下，即轮回到本圈第一个席位的下一手）。
   *
   * 2026-12-24 R4 / D3「常态」用：一圈一次（不是每方各自回合开始）——计时、解除、每圈召唤 1 只。
   * 传进来的 `round` 是走完这一圈后的新值。
   */
  onRoundEnd?: (c: { state: GameState; round: number; api: AbilityApi }) => void;
  /**
   * 有副作用：**一件「世界事件」发生了**（2026-12-24 R4 / D3「常态」用）。
   *
   * 核心自己知道哪儿是"时代升级"（`applyCityUpgrade`）和"新单位的种类刷新纪录"（`rejectSpawnGate` 之后
   * 生成完成 / 回合开始扫一遍）——不让规则层去猜，核心在这些地方调一遍这个钩子。
   * `kind: 'era'` = 有主的城升了时代；`kind: 'kinds'` = 某方单位种类数超过历史最高。
   */
  onWorldEvent?: (c: { state: GameState; kind: 'era' | 'kinds'; player?: PlayerId }) => void;
  /** 有副作用：某方回合结束时（可以扣血、扣钱、写战报） */
  onTurnEnd?: (c: TurnEndCtx) => void;
  /**
   * 电力：**这个单位是不是一个额外的耗电设备**（2027-01-01 装甲时代开放接入，给「城郭与物料」的
   * 真空熔炼炉这类吃电设施用）。
   *
   * 返回 null = 不是；返回正数 = 它此刻要从**甲方电力系统**里吃走多少电。
   * 供电电表（`armor.energyReport`）按「电站 `armorPower` + 装备自带供电 − 装甲素体与模块耗电
   * − 各扩展的耗电设备」算余量并决定超载时哪些装甲模块断电——装设备的一方能多占电，
   * 「电不够」这条约束才会在真正的电力账上成立，而不是各算各的。
   * 也随断电一起决定：设备没电就停工（见规则层的 `onPowerSettled`）。
   */
  powerDraw?: (c: { state: GameState; player: PlayerId; unit: Unit }) => number | null;
  /**
   * 电力：某方进入回合时（收入结算前）**电力系统算完余量之后**叫一声（2027-01-01 装甲时代开放接入）。
   * 各扩展的「吃电设备」在这一步决定自己开不开工（电够 → 扣料生产；不够 → 停工）。
   * 调在收入结算后、`onIncomeSettled` 之前。
   */
  onPowerSettled?: (c: { state: GameState; player: PlayerId }) => void;
  /** 有副作用：开局时改初始状态 */
  onMatchStart?: (c: MatchStartCtx) => void;
  /**
   * 有副作用：**这条规则「开始生效」的那一刻**（2026-12-20 R2 / E 步）。
   *
   * 两个时点会调：① 开局时（紧跟 `onMatchStart` 之后，同一批扩展）；② 对局中途
   * `TOGGLE_RULE` 把这条规则（包或子条目）打开时。**关掉时不调**。
   *
   * 和 `onMatchStart` 的分工：`onMatchStart` 只属于「开局」——中途开包**不补跑**它
   * （半价、+20 耐久这种开局一次性的事补跑会重复施加）；想「一旦开就是开着的状态」
   * 的初始化，挂这里。现在没人用，先把口子留着。
   */
  onRuleEnabled?: (c: MatchStartCtx) => void;
  /** 停用时只撤销持续效果，保留单位和已结算的数值。 */
  onRuleDisabled?: (c: { state: GameState; api: AbilityApi }) => void;
  /**
   * 纯函数：后手开局额外金币的**比例**（0.05 = 多拿 5% 起始金）。
   *
   * 只返回比例、不动手：真正加钱和写战报由 setup.ts 统一做，
   * 因为那一步必须在"大征兵减半"之类的开局改动**之后**、第一回合收入**之前**。
   * 写成钩子里的副作用就会踩到顺序，钩子一多就说不清谁先谁后。
   */
  modifySecondGold?: (c: MatchStartCtx) => number;
  /**
   * 纯函数：判定特殊胜负。
   *
   * 返回 'A' / 'B' → 直接判这一方赢（排在"没城就输"之前，扩展可以先开口）；
   * 返回 undefined → 本回合不满足我的条件，交给后面的本体判据继续判。
   *
   * **不能**用它宣布平局：调用方写的是 `s.winner = checkWinner(s)`，
   * 返回 null 和"此刻还没有胜者"是同一个值，对局会照常继续。
   * 真要"达成某条件即结束、但不分胜负"，得另加一个显式的终局标记。
   */
  checkWinner?: (state: GameState) => PlayerId | null | undefined;

  /** 纯函数：修正每回合的基础攻击次数（默认为 burst 或 1） */
  modifyAttacks?: (c: AttacksCtx) => number;

  /** 纯函数：修正面板上的常驻攻击力（不影响战斗计算，只影响UI显示）
   * 虽然造成伤害和敌我双方都有关，但是也可能有些修正自己基础攻击效果，不显示会造成误判
   */
  modifyStatAtk?: (c: { state: GameState; unit: Unit; atk: number }) => number;

  /** 纯函数：修正溅射半径；返回 0 表示没有溅射 */
  modifySplash?: (c: SplashCtx) => number;

  /**
   * 纯函数：修正**魔法抗性**。
   *
   * 为什么是扩展钩子而不是 `StatusDef` 的字段（2026-12-04 修正）：
   * 用户指出「魔攻和魔抗是奇想包才有的东西，也是设计时对核心的污染」。
   * 核对属实——`config.ts` 里带 `magicAtk` 的单位**一个都没有**，
   * 魔法那 17 行全是为奇想包加的。
   *
   * 所以状态系统**不再**碰魔抗：圣旗的「魔抗 +4」由奇想包用这个钩子实现，
   * 状态只负责"还剩几回合"。将来把魔法整段搬进奇想包时，
   * 这个钩子跟着一起走，核心不用再动。
   */
  modifyExtraResist?: (c: { state: GameState; unit: Unit; extraResist: number }) => number;
  /**
   * 纯函数：修正**已经减过魔抗**的魔法段。
   *
   * 和 `modifyExtraResist` 的分工：那个改"挨打的人的第二道抗性"，这个改"打出来的那一段额外伤害"。
   * 属性精研·暗（暗属性魔法段 ×1.5）走的就是这个。
   *
   * 2026-12-05 从能力钩子 `AbilityHooks.magicMul` 搬过来：
   * 魔法整段归奇想包之后，核心不该再认识"魔法段可以被放大"这件事。
   * 搬走的同时删掉了能力上的 `magicMul`，**只有一份实现**。
   */
  modifyExtraSegment?: (c: {
    state: GameState;
    attacker: Unit;
    defender: Unit;
    /** 已经减过第二道抗性、还没被放大的那一段额外伤害 */
    extra: number;
    /** 查"这个兵有没有这条能力"（临时加成也算），见 `TrueDamageAddCtx.hasAbility` 的说明 */
    hasAbility: (state: GameState, unit: Unit, id: string) => boolean;
  }) => number;

  /**
   * 纯函数：扩展给兵种面板提供自定义的信息行。
   * 返回一个字符串数组，UI 会原样渲染在面板上。
   * 核心引擎不会读取这里的逻辑，只负责把它们画出来。
   */
  /**
   * 单位详情卡上的额外几行。
   *
   * `viewer` 是可选的：绝大多数扩展只需要"这单位是什么"，但有些行**只该给自己看**
   * （修真包的丹药数量就是——敌方卡片上印一行"携带 0 颗"比不印更误导）。
   * 老调用方不传也不会坏。
   */
  getUnitPanelLines?: (c: {
    state: GameState;
    unit: Unit;
    viewer?: PlayerId;
    inAttackRange?: (attacker: Unit, target: Unit) => boolean;
  }) => string[];

  /**
   * ★ 单位详情卡的**属性网格**里，扩展想加的几个格子（2026-12-14）。
   *
   * ── 和 `getUnitPanelLines` 的分工 ────────────────────────────
   *
   * `getUnitPanelLines` 是**说明区的纯文本行**（"真元：每次攻击附带 26 点…"），
   * 挤在下面一堆字里；这个口子是**上面那排数字格子**，和生命、移动力、
   * 攻击/护甲并排——玩家的眼睛本来就先扫那一排。
   *
   * 差别不只是位置：格子里是**纯数值**（标签 + 数字），没有解释性长句。
   * 一项属性该在这里，一段规则说明该在下面。
   *
   * ── 为什么现在才开 ──────────────────────────────────────────
   *
   * 魔法攻击/魔抗那一格是**核心硬编码**的（`ui/panel.ts` 直接 import
   * 奇想包的 `magic.ts`）——那正是"扩展污染核心"的形状。
   * 修真要把真元也放进这一排时，不能再去核心加第二段硬编码，
   * 所以开这个口子：**核心只知道"有几个格子要画"，不知道它们是什么属性**。
   *
   * `label` 是纯文本（核心会转义），`value` 也是纯文本——
   * 扩展自己决定怎么拼（"26" / "36 / 14" / "2 格 · 50%"）。
   *
   * 返回空数组或不实现 = 不加格子。
   */
  getUnitStatCells?: (c: {
    state: GameState;
    unit: Unit;
    viewer?: PlayerId;
    /**
     * 罩在这个单位身上的某条友军光环值（取最强一条，不叠乘）。
     *
     * 为什么不给整个 `auras.ts`：那条 import 会在初始化链上成环
     * （`auras` → `ability-registry` → 顶层遍历 `EXPANSIONS`），
     * `rules.ts` 里 `hasAbility` / `allyAuraPct` 用的是同一套办法——
     * **把要问的那件事当函数递进来**。
     *
     * 核心不认识 `key` 的含义，只负责"查表取最大"。
     */
    auraPct: (key: keyof AuraSpec) => number;
    /**
     * 跑一遍「兵种基础值 + 能力修正」那套（`ability-registry` 的
     * `applyBaseStatModifiers`）。魔抗要用它——圣剑觉醒这类能力会往上叠值。
     *
     * 同上，也是**递进来**而不是让扩展自己 import：`ability-registry`
     * 顶层的 for 遍历注册表，扩展在自己文件里 import 它就成环。
     */
    baseStat: (
      def: UnitTypeDef,
      unit: Unit,
      key: 'extraResist',
      value: number,
    ) => number;
  }) => Array<{ label: string; value: string }>;

  /**
   * 选中一个**空格子**时，扩展想在侧栏补的几行。
   *
   * 和 `getUnitPanelLines` 是对称的：核心只知道"这是一块平原/森林"，
   * 不知道格子上还有什么（灵气浓度、污染、残留视野……）。那些东西存在
   * `Tile.custom` 里，只有扩展自己读得懂，所以也由扩展自己写文案。
   *
   * 只在"点的是格子"这条支路调用；点单位、点城市时不走这里。
   */
  getTilePanelLines?: (c: {
    state: GameState;
    x: number;
    y: number;
    /**
     * 这一格在**哪张图**上。缺省 = 地球（老扩展不用改）。
     *
     * 按格算的东西（灵气、天气、污染）都必须看它：空间站的 (3,2) 和地球的
     * (3,2) 不是一个地方，"按坐标算一遍"会算出地球上的天气。
     */
    board?: BoardId;
    viewer?: PlayerId;
    /**
     * 看这一格的人是不是「看全图」（上帝模式全图视野 / 旁观席位）——
     * 有些隐藏信息只给看得全的人看（如曲速泡的传送点），普通玩家不显示。
     * 不传 = false。
     */
    omniscient?: boolean;
  }) => string[];

  /**
   * 格子 / 单位卡上的**扩展 HTML 块**。
   *
   * 和 `getTilePanelLines` 分工：那个是纯文本行（核心会转义），
   * 这个是成品 HTML——天气块要带 `.weather-badge.w-cold` 这种按气候分色的
   * 徽标，纯文本表达不了。
   *
   * ⚠️ 核心**原样插入**，不转义。所以只准扩展拼，别把玩家可改的名字
   * （自定义兵种名、玩家昵称）塞进模板——那是 XSS 的入口。
   *
   * `unit` 有值表示"看的是这个单位"（标题可能不同），`x/y` 永远是它脚下那一格：
   * 天气这类东西是按格算的，两种卡走同一个入口。
   */
  getTilePanelHtml?: (c: {
    state: GameState;
    x: number;
    y: number;
    unit?: Unit;
    /** 同上：缺省 = 地球。不在那张图上算得出的东西，就返回空 */
    board?: BoardId;
    viewer?: PlayerId;
  }) => string | null;

  /**
   * 棋盘视图：让扩展在棋盘上**染一层色**（灵气浓度、污染、视野……）。
   *
   * 核心只负责画。它拿到的是"哪几格 + CSS 颜色"，**不知道绿色代表什么**——
   * 和 `getTilePanelLines` 一个道理：颜色是扩展的词汇，核心只认 DOM。
   *
   * 顶栏会为每个视图给一个 chip：悬停即看、点击钉住（交互在 main.ts 里，
   * 那些状态只活在界面层，不进存档、不进回放）。
   */
  boardViews?: (c: { state: GameState }) => BoardView[];

  /**
   * 顶栏的**常驻徽章**（四季、潮汐、瘟疫这类"整局的一个状态"）。
   *
   * 和 `boardViews` 分工：那个是可点击、会往棋盘上染色的视图；
   * 这个只是几行只读文字。以前「季节」是核心写死的 `TopbarState.season`
   * 加一个 `data-ref="season"` 的 span——那就是核心为一个扩展开的具名口子，
   * 现在换成这个。
   *
   * 返回空数组 = 这局没有常驻徽章，顶栏那块整块不占位。
   */
  topbarBadges?: (c: { state: GameState; viewer?: PlayerId }) => Array<{
    /** 稳定 id：换局重建、diff 都用它 */
    id: string;
    /** 徽章上的字，短 */
    text: string;
    /** 悬停提示 */
    hint: string;
  }>;


  /**
   * 单位面板上的**扩展按钮**。
   *
   * 只解决一件核心不知道怎么办的事："修士站在藏经阁旁边，想学一门法术"——
   * 学什么、能不能学、花多少，全是扩展的知识，但它需要一个按钮。
   *
   * 核心负责：把它画在选中单位的卡片上、只在"自己的单位 + 自己的回合"时下发、
   * 点击后发一个 `UNIT_ACTION { unitId, actionId }` 回来。`actionId` 的格式
   * 完全由扩展决定（修真包用 `learn:<法术 id>`）。
   *
   * 只传 `viewer` 不传"是不是观战"：观战时核心自己就不列按钮，
   * 扩展不用为这件事再分一次叉。
   */
  unitActions?: (c: {
    state: GameState;
    unit: Unit;
    viewer: PlayerId;
  }) => UnitActionOption[];

  /**
   * 处理 `UNIT_ACTION`。**谁在 `unitActions` 里列出了这个 id，就由谁处理**
   * （同一份 offer 与 handler 成对，见 rules.doUnitAction），
   * 返回字符串 = 拒绝，字符串本身是给玩家看的理由；返回 null = 成功。
   *
   * 副作用（扣资源、改单位、写战报）都在这里做，规则层只负责把动作变成
   * 一份可回放的记录——和 `on*` 系列钩子同一个口径。
   */
  onUnitAction?: (c: {
    state: GameState;
    unit: Unit;
    actionId: string;
    /** 需要同时处理多个目标时，由扩展重新核实每个单位的资格。 */
    targetIds?: string[];
    api: AbilityApi;
  }) => string | null;

  /**
   * 视图裁剪：**别人**的单位下发之前，扩展可以抹掉自己那些"不该让对面知道的字段"。
   *
   * 为什么需要它：`playerView` 是 `structuredClone` 全量克隆之后只按视野筛单位，
   * `Unit.custom` 里的东西会原样送到客户端。修真包的丹药就存在那里——
   * 那正是设计要的"看不见的底牌"：对手看得见你身上的 buff，但数不出你兜里还有几颗。
   *
   * 三条约定：
   *   · 只会对**非自己**的单位调用（自己的东西不下发是另一条规矩，不在这里管）；
   *   · 拿到的 `unit` 已经是克隆体，改它不会影响真实状态；
   *   · 只准改 `unit`，别去读 `state.units` 推别人的底细——那样就绕回来了。
   *
   * 观战（`reveal`）不裁：复盘和双 AI 观战要看全。
   */
  /**
   * 视图裁剪：**别人**单位背包（`Unit.items`）里，哪些物品对对手不可见。
   *
   * 核心已按 `ItemDef.visible` 裁过一遍（`always` 留、`never` 抹、`whenActive` 只在 `on` 时留）；
   * 这里是**追加**的裁剪钩子（目前没人用，留给扩展）。返回 true = 抹掉这一件。
   */
  redactItem?: (c: { state: GameState; unit: Unit; viewer: PlayerId; item: { id: string; slot: string; uid: string } }) => boolean;
  redactUnit?: (c: { state: GameState; unit: Unit; viewer: PlayerId }) => void;

  /**
   * 视图裁剪：**整个单位都不下发**（返回 true = 这个视角看不见它）。
   *
   * 和 `redactUnit` 分工不同：那个是"看得见这个人，抹掉他兜里的东西"，
   * 这个是"连人影都不给"。空间站的舱段是第一个用户——敌方空间站的**外形**
   * 是公开的（甲板铺到哪了大家都看得见），但舱段装的是什么、装在哪，
   * 只能靠轨道剪一格一格试出来。
   *
   * 三条约定和 `redactUnit` 一样（只对非自己的单位调用、观战不裁）。
   * 额外一条：**记忆也要过这道闸**。否则"曾经看过"会在 `memory.known` 里
   * 留下一份完整布局，按 F12 就能读出对面站里哪一格有炮——那正是这条
   * 规则要藏的东西。`playerView` 因此会把这个判据同时用在活单位和幽灵上。
   */
  hideUnit?: (c: {
    state: GameState;
    /**
     * 活单位或**记忆里的幽灵**。只保证有 `type / x / y / board`，
     * 想判归属就从棋盘查（星图上的站有 owner），别读 `unit.owner`。
     */
    unit: Pick<Unit, 'type' | 'x' | 'y'> & { board?: Unit['board'] };
    viewer: PlayerId;
  }) => boolean;

  /**
   * 视图伪装：**这一格在某个视角下"看起来是什么地形"**。
   *
   * 返回一个 `Terrain` = 用这个地形**替换**下发的格子（真身不变，规则照旧按真身算）；
   * 返回 `undefined`（或不挂这个钩子）= 照原样下发。
   *
   * 第一个用户：螺旋路的「反侦察」——玩家 / AI 看到的是平原，只有**上帝关雾的全图视角**
   * （`reveal === true`）才看到真身。`playerView` 在 `reveal === false` 时问它。
   * **只改"看到的地形"**，不改 `tile.terrain`：AI/移动/可见性读的仍是真地形。
   */
  hideTerrain?: (c: {
    state: GameState;
    board: BoardId;
    x: number;
    y: number;
    terrain: Terrain;
    viewer: PlayerId;
  }) => Terrain | undefined;
}

/** `unitActions` 返回的按钮。文案由扩展给，样式由界面统一。 */
/**
 * 一个棋盘视图。`cells` 只在视图激活时被调用，所以遍历全图的代价
 * 不会平摊到每一帧。
 */
export interface BoardView {
  /** 稳定 id：顶栏 chip 用它当状态键，改了等于换一个视图 */
  id: string;
  /** 顶栏上的字，两个字最好（和「季节」那个 chip 并排） */
  label: string;
  /** 悬停提示：这个视图在说什么 */
  hint: string;
  /** 每一格画什么色。返回空数组 = 这一帧不画 */
  cells?: (c: {
    state: GameState;
    viewer: PlayerId;
    /**
     * 正在看哪张图。**按格算的视图必须看它**：天气、灵气、控制区都是
     * "这张图的第 (x,y) 格"，拿地球的格子去算月球，颜色会整体错行。
     * 缺省 = 地球（老扩展不用改）。
     */
    board?: BoardId;
  }) => Array<{
    x: number;
    y: number;
    /** CSS 颜色，通常带 alpha */
    color: string;
  }>;
  /**
   * 染色层之上再写一个字符（风向箭头这类）。
   *
   * 和 `cells` 同一层、同一格：核心只负责"把字画在格中央"，
   * 画什么字、什么时候该有字，全由扩展决定。
   *
   * 为什么不做成"任意 HTML"：这层每帧都在重画，塞 HTML 进去就等于
   * 让扩展在渲染热路径上跑，而且一个手滑就是注入。字符够用了。
   */
  glyph?: (c: { state: GameState; viewer: PlayerId; board?: BoardId }) => Array<{
    x: number;
    y: number;
    /** 一个字符（或很短的串），核心居中画出 */
    text: string;
  }>;
  /**
   * 格子上画一根**会跟着视角转**的箭头。
   *
   * 和 `glyph` 的分工：`glyph` 给的是**屏幕上的字**，字形的朝向是死的；
   * 这里给的是**世界坐标里的方向**，界面拿到后乘上当前相机的旋转再画。
   *
   * 为什么必须分开：风向、水流、任何"在棋盘平面上指向某个方向"的东西，
   * 一旦把方向写成 `↘` 这种字符，相机一转（甚至只是默认的 45° 斜视角）
   * 它就和地形对不上了——2026-12-14 实机看到的"风向箭头永远指屏幕下方"
   * 就是这个毛病。方向是数据，不是文字。
   *
   * 单位、取值与 `glyph` 相同：`dir` 是**网格坐标**里的方向
   * （`+x` 向右、`+y` 向下，和 `x/y` 一致），界面负责换算。
   */
  arrows?: (c: { state: GameState; viewer: PlayerId; board?: BoardId }) => Array<{
    x: number;
    y: number;
    /** 方向向量（网格坐标，长度随意，零向量 = 不画） */
    dir: { x: number; y: number };
  }>;
}

export interface UnitActionOption {
  /** 点击后原样带回来的标识，格式由扩展决定 */
  id: string;
  label: string;
  /**
   * 分组标题。同一组的按钮排在同一个标题下面（缺省 = 「研修」）。
   *
   * 有它是因为同一个单位上可能同时挂两类操作：修士要分别列"研发"（花灵石）和
   * "研修"（学习，免费）。混在一行里，玩家分不清"花灵石"和"免费"这两件事。
   */
  group?: string;
  /** 小字：这一下会发生什么 */
  detail?: string;
  disabled?: boolean;
  /** 右侧的短提示：价格、或者为什么不能点 */
  note?: string;
  /**
   * 需要二次确认的文案（不写 = 点了就执行）。
   *
   * 破坏性操作（遗忘法术、遗忘技能）必须由**扩展**声明这句话：界面不知道
   * 哪个按钮是"能撤回"的。核心只负责把它弹出来，玩家点「取消」就什么都不发。
   */
  confirm?: string;
  /**
   * 这一条属于哪个筛选档（界面会把这些值收成一行 chip）。
   *
   * 为什么由扩展给：界面不知道"藏经阁里 78 门法术可以按境界分"，也不该知道——
   * 换成兵种、建筑、契约，筛选维度各不相同。扩展只说"这一条属于第 5 层"，
   * 界面负责把它变成一排能按的按钮。
   *
   * `label` 是印在 chip 上的字（"第 5 层"），`value` 是稳定键，`order` 决定先后
   * （不写就按出现顺序）。不带这个字段的条目在筛选时**始终显示**——
   * 它们是"不分档"的公共项，不该被某个档位连带藏掉。
   */
  filter?: { value: string; label: string; order?: number };
  /**
   * 搜索命中的文本（不写 = 只搜 `label`）。
   *
   * 法术名往往很抽象（"混元一气"），玩家真正记得的是效果（"回血""恐惧"），
   * 所以扩展可以把它想知道的一切都塞进来：名字、说明、甚至流派。
   */
  search?: string;
}

/* ══════════════════════════════════════════════════════════════════
 * 单兵 AI：让一个兵种带一份自己的行为
 *
 * 为什么要这一层：全局 AI 是**按席位**算分的，所有兵共用一套评分，
 * 而且它完全不认识扩展（修士在电脑手里只会走过去平砍，不会施法）。
 * 兵种自带的技能它也不认——`skillCandidate` 里是一串写死的 case。
 * 所以"按特定流程行动的 boss"在这套结构里根本没有位置。
 *
 * 这一层只解决"什么时候问、问到的东西怎么接进去"：
 * 核心在给每个兵算完候选之后问一句"你自己想做什么"，扩展回答。
 * **想怎么打归扩展**，核心不解释它的理由。
 *
 * 接口刻意只有两项（`add` / `must`），不给"改全局估值"的口子：
 * 口子越窄，以后越不会自己咬自己。真要改全局估值，那是另一个需求。
 * ══════════════════════════════════════════════════════════════════ */

/** 扩展自己提出的一条候选动作 */
export interface UnitAiCandidate {
  action: Action;
  /**
   * 这个动作值多少分——**必须是全局量级的数**，不是"我觉得很重要"的相对值。
   *
   * 参照（`docs/DESIGN-UNIT-AI-2026-11-17.md` 第 5 节）：走一步 3~6、
   * 打一下 10~40、打死普通兵 40~120、抢城 60~150。
   * 给低了它永远选不上，给高了它抢走一切——这个数只能实测调。
   *
   * 生效分是 `aiAutonomy × score`，所以同一个 profile 在自主分 0.5 的兵身上
   * 会自动打折，不用自己乘。
   */
  score: number;
  /**
   * 跳过"推演削分"（前几名会被试走一步，按对手最狠的一刀扣分）。
   *
   * 只给**演出型**招式用：跳进人堆放大招、以伤换伤的必杀。
   * 普攻和走位标了它，等于让这个兵站着送——那是另一个 bug。
   */
  ignoreRisk?: boolean;
}

/** 扩展拿到的上下文。**没有真局**，只有雾图。 */
export interface UnitAiCtx {
  /**
   * 雾图投影（`playerView` 的结果），和全局 AI 看到的完全一样多。
   *
   * 不是真局。这一点没有商量余地：能看全图的话，boss 就会隔墙开大，
   * 玩家一眼看出来在作弊，联机和回放也会对不上。
   */
  state: GameState;
  unit: Unit;
  def: UnitTypeDef;
  /** 能力层那套查询工具（站位、距离、地形）。**只查不改** */
  api: AbilityApi;
  /** 全局已经给这个兵算好的候选（只读）。想知道"它本来想干什么"就看这里 */
  candidates: ReadonlyArray<{ action: Action; score: number }>;
  /** 这一回合已经被规则拒过的动作。别重复提同样的东西 */
  rejected: ReadonlySet<string>;
  /**
   * 核心筛好的敌人 / 自己人（都只含活着的、按席位和同盟算）。
   *
   * 由核心给而不是让扩展自己 `filter`：一次 AI 决策要给每个兵问一遍，
   * 每个 profile 自己扫一遍全图，代价是 O(兵 × 兵)。而且"谁是敌人"要认同盟，
   * 各写一遍迟早有人漏。
   */
  foes: Unit[];
  allies: Unit[];
  /**
   * **这一方此刻看得见的格子**（`y * w + x`）。只有开了雾才有内容。
   *
   * 为什么单给这一份：`state` 里被裁掉的是"敌人"，地形和城**没有裁**——
   * 所以光看 `state` 分不出"这片没敌人"和"这片我从没看过"。
   * 而"朝没看过的地方搜过去"是野怪、冲锋兵该有的行为
   * （不然它们会在原地发呆，玩家看到的是"AI 坏了"）。
   *
   * 核心的几种行为读它（`unit-ai-core.ts`）；不读也完全没问题——
   * 自定义扩展大可以只用 `foes`，那是"已经看见的敌人"，一样是干净的。
   */
  visible: ReadonlySet<number>;
}

/**
 * 扩展的回答。
 *
 * 三个出口，按"管得多到少"排：
 *   · `claim` —— **整回合归我**（总指挥闭嘴）
 *   · `must`  —— 这一手必须做（其余仍归总指挥）
 *   · `add`   —— 加分表里塞几条（大家一起排序）
 *
 * 别再加第四个。加之前先想清楚：是"更想"还是"归我管"，
 * 中间地带越多，调试时越说不清"这一步到底谁决定的"。
 */
export interface UnitAiResult {
  /**
   * 这个兵"自己想做"的动作。
   *
   * 几条纪律（核心会校验，违反的会被丢掉并告警）：
   *   · `action.unitId` 必须是这个兵——不能替别的兵做决定；
   *   · 只准单兵动作（走/打/攻城/施法/装配/上下船/建造），
   *     **不准**招募、升级、结束回合、改策略（那些是席位级的）；
   *   · 提之前自己先查一遍合法性（距离、冷却、站位）。
   *     被规则拒掉不会崩，但会白耗一步，一回合被拒几次就是"站着不动"。
   */
  add?: UnitAiCandidate[];
  /**
   * 这一回合**必须做**的那一手。最多一条，不受自主分打折（固定高分）。
   *
   * 给"剧本要求"用：第三回合变身、血量过半召唤。不加这条的话，
   * 它会被一次普攻抢走——普攻的分常常比"看起来很重要但没伤害"的动作高。
   */
  must?: { action: Action; reason?: string };
  /**
   * **接管**：这一回合这个兵归扩展管，总指挥给的候选全部作废。
   *
   * ── 和 `must` 差在哪 ─────────────────────────────────────────────
   *
   * · `must` 只保证"有一手必须做"，做完总指挥接着管其余的；
   * · `claim` 是整回合归扩展，扩展自己排优先级，总指挥一个字都不许插。
   *
   * 有了它，扩展写的剧本行为才**不会随核心 AI 换版本而失真**：
   * 以前单兵 AI 只能往打分表里塞意见（还要乘 `aiAutonomy`），
   * 核心 AI 一换打分口径，"回家"就可能被"拆迁"压过去。
   *
   * ── 纪律（2026-12-01 作者定）────────────────────────────────────
   *
   * · 只准单兵动作，白名单见 `unit-ai.ts` 的 `ALLOWED_ACTIONS`
   *   ——**不准**招募、升级、结束回合、改策略（那些是席位级的决定，
   *   一个兵不该替整家花钱）；
   * · **只准接管自己**，不能替别的兵做主。想让仆从跟着走，
   *   让仆从自己也写一条 `claim`——各管各的，比"一个兵接管一批"好查得多。
   *
   * ── 两个必须分清的写法 ───────────────────────────────────────────
   *
   * · 不返回 `claim`（`undefined`）= **没接管**，总指挥照常管；
   * · 返回 `claim: { actions: [] }` = **接管了，但这一回合原地不动**。
   *
   * 后一种是"我决定待着"，不是"我不干预"。仙帝待在沉眠地就是这种。
   */
  claim?: {
    /**
     * 这个兵这一回合想做的事，**按数组顺序**执行。
     *
     * 排在前面的先做。做不到的（被拒 / 冷却 / 距离不够）会自动跳过，
     * 接着试下一条——所以不必自己排"万一失败怎么办"。
     */
    actions: Action[];
    /** 为什么接管。只写进 AI 日志，不显示给玩家。调试时全靠这一行 */
    reason?: string;
  };
}

/** 一个行为表。实现跟着扩展走，删掉扩展就跟着消失（和 abilities / marks 同构）。 */
export interface UnitAiProfile {
  /** 全局唯一。兵种数据里的 `aiProfile` 就是按它查的 */
  id: string;
  handler: (c: UnitAiCtx) => UnitAiResult;
}

/**
 * 规则书兵种表里的**一列**，由扩展自己声明。
 *
 * ── 为什么要有它（2026-12-04）──────────────────────────────────
 *
 * 以前规则书的"魔攻 / 魔抗 / 属性"三列是**写死在构建脚本里**的：
 *
 *     const magic = kind === 'fantasy';     // ← 构建脚本认识"fantasy"
 *     cols = magic ? [...'魔攻', ...'魔抗', ...'属性'] : [...]
 *
 * 也就是说：核心的数据定义里没有魔法了，构建脚本却还认识它——
 * **换了个地方存同样的污染**。而且奇想包之外谁想加一列都得改构建脚本。
 *
 * 现在改成：**谁的数据谁声明**。构建脚本只负责"按声明的顺序把列排出来"，
 * 它不认识任何具体概念（不知道"魔攻"是什么，只知道 `label` 字段）。
 *
 * ── 插在哪 ─────────────────────────────────────────────────
 *
 * 用 `after` 指定锚点，锚点是**基础列**（表里本来就有、不属于任何扩展的那些）：
 *
 *     名称 | 图标 | 来源 | 时代 | 造价 | 攻 | 甲 | 血 | 移 | 射 | 视 | 特性
 *
 * 比如魔攻在"攻"后面、魔抗在"甲"后面、属性在"视"后面。
 * 多个扩展锚在同一个位置时，**按扩展注册顺序**依次插入（先后有确定性）。
 */
/**
 * 兵种「额外数值」的声明口。
 *
 * ══════════════════════════════════════════════════════════════
 * 为什么需要这个（2026-12-05）
 * ══════════════════════════════════════════════════════════════
 *
 * 魔攻 / 魔抗 / 属性 / 弱点 / 抗性 这几个数**只有奇想包会填**，
 * 但设计当时没有开扩展口子，只能把它们塞进 `UnitTypeDef` 当具名字段。
 * 结果是核心到处都是 `def.magicAtk`，AI、估值、规则书、面板全被污染。
 *
 * 把数据搬进 `traits` 只解决了一半：**核心还是在问"这个兵多少魔攻"**，
 * 只是改成从 `traits['fantasy-core:magicAtk']` 读——那仍然是核心认识奇想的名字。
 *
 * 真正的解法是开口子：**扩展声明"我贡献哪些键"，核心只负责问**。
 *
 * ══════════════════════════════════════════════════════════════
 * 它和 `abilities` / `marks` / `statuses` 是同一个模式
 * ══════════════════════════════════════════════════════════════
 *
 * 实现跟着扩展走，合并进一张注册表（`unit-stats.ts`），核心只查表。
 * 删掉奇想包，它的键就跟着消失——核心不用回一行行找"哪段是谁的"。
 *
 * ⚠️ **核心不认识这些键的含义。** `magicAtk` 这个词只该出现在奇想包里。
 *    核心说"问这个兵 `atk` 那个键的值"，至于 `atk` 背后是魔法还是别的，核心不管。
 */
export interface UnitStatProvider {
  /**
   * 这个扩展贡献的键名（不带命名空间的短名，比如 `'magicAtk'`）。
   *
   * 分两层是有理由的：
   *   · 短名 → 核心/规则书/面板**显示**用的名字（`magicAtk`）
   *   · 带命名空间的 traits 键 → **存档**里真正存的位置（`fantasy-core:magicAtk`）
   * 前者是给人看的，后者是给机器存的，不混用。
   */
  keys: readonly string[];
  /**
   * 取一个键的值。**只取数，不做判断**——和 `magic-fields.ts` 的老规矩一致：
   * 值取回来就完了，"法师打重甲加成"那种规则属于结算，不属于这里。
   */
  get: (def: UnitTypeDef, key: string) => unknown;
  /**
   * 写回一个键（返回**改好的新定义**，不就地改）。
   *
   * 为什么口子要双向：`customUnits.ts` 有个"老存档里整数抗性折成倍率"的修正，
   * 它要把改好的值写回去。如果核心自己拼 `traits['fantasy-core:resist']`，
   * 那核心还是在写奇想的键名——等于读口子开了、写口子没开，白搭。
   *
   * 不实现 `set` 的扩展就是**只读**的（核心不会尝试写）。
   */
  set?: (def: UnitTypeDef, key: string, value: unknown) => UnitTypeDef;
}

export interface ManualColumn {
  /** 这一列印什么（表头文字）。例：'魔攻' */
  label: string;
  /**
   * 插在哪一列之后。必须是基础列之一：
   * `'atk' | 'armor' | 'hp' | 'move' | 'range' | 'vision'`。
   *
   * 不写 = 插在"特性"之前（最后一个数据列之后）。
   */
  after?: 'atk' | 'armor' | 'hp' | 'move' | 'range' | 'vision';
  /**
   * 从兵种定义里取这一格的内容。
   *
   * 返回 `undefined` 或空串 = 这一格印占位符（`—`）。
   * **允许调扩展自己的函数**——构建脚本已经在调 `AbilityDef.valueLabel`，
   * 调这个没有额外风险。
   *
   * 为什么给函数而不是"键名 + 格式"：有些列不是一个值，是几个值拼一句话
   * （奇想的"属性"列要印 `火 · 怕水×1.5 · 抗光 0.7`）。用数据描述那种拼法
   * 会很别扭，一个函数最直接。
   */
  cell: (def: UnitTypeDef) => string | undefined;
  /** 这一列的样式类。`'num'` = 右对齐数字，`'traits'` = 文字说明。默认 `'num'` */
  cls?: 'num' | 'traits';
}

export interface Expansion {
  id: string;
  name: string;
  /**
   * 给**开局面板**的一句话（一行以内）。
   *
   * 面板上原来直接印 `summary`，而 summary 是写给规则书看的：一条扩展动辄
   * 一百多字、还爱把十几个兵种名一口气列完（"桨帆船、德罗蒙、卡拉克、盖伦……"）。
   * 面板是"勾或不勾"的地方，玩家在这里只需要判断**这东西大概改了什么**；
   * 具体数值、名单、例外，规则书里都有专章。
   *
   * 写这一行的规矩：一句话、不列名单、不带括号补充、不超过三十来个字。
   * 想解释清楚某个机制时，去写 `summary`（它会印进规则书的合册开头）。
   */
  blurb?: string;
  /**
   * 一段话的完整说明：**规则书**用（合册开头的总表、单册的导语）。
   * 面板不印它——面板印 `blurb`。
   */
  summary: string;
  hooks: ExpansionHooks;
  draftGroup?: 'naval' | 'air' | 'era';
  draftSynergies?: ReadonlyArray<{ units: readonly [string, string]; score: number }>;
  /** 处理单位身上已存在的技能增益，在常驻属性命中钩子之前运行。 */
  onSkillBuffHit?: (ctx: HitCtx, status: NonNullable<Unit['status']>, hasElementHook: boolean) => void;
  /** 为本局启用的扩展追加最终攻击力明细。 */
  adjustDisplayedAttack?: (state: GameState, unit: Unit, attack: number) => { value: number; label: string } | undefined;
  /** 只为本局启用的扩展追加单位说明。 */
  unitDescription?: (state: GameState, owner?: PlayerId) => string | undefined;
  /**
   * 规则书兵种表要为本扩展的兵**额外显示哪几列**。
   *
   * 见 `ManualColumn` 的注释：以前这几列写死在构建脚本里，现在由数据方声明。
   * **不声明 = 一列都不加**（基础兵种册子就是这种情况）。
   */
  manualColumns?: readonly ManualColumn[];
  /**
   * 这个扩展给兵种贡献的**额外数值**（魔攻、仇恨值、腐蚀度……）。
   *
   * 和 `abilities` / `marks` / `statuses` 同一个模式：实现跟着扩展走，
   * 合并进 `unit-stats.ts` 的注册表，核心只查表。
   *
   * **这是"扩展包该有的口子"的样板**：以前这类数只能往 `UnitTypeDef`
   * 塞具名字段，塞一次就污染核心一次（魔攻/魔抗就是这么来的）。
   * 以后再有扩展要加"每个兵一个数"，走这里，别再改 `types.ts`。
   *
   * 注册是**全量**的（不看这一局勾了哪些扩展），理由同 `abilities`：
   * 数值是兵种的一部分，自定义兵种勾了某个键，换一局也该照样生效。
   */
  unitStats?: UnitStatProvider;
  /**
   * 这个扩展带来的**兵种能力**：名字、说明、以及实现（钩子）。
   *
   * 为什么要写在扩展里：能力是"这个兵种怎么打"，属于兵种的设计，
   * 不属于引擎。放在这里，删掉一个扩展就连它的能力一起没了；
   * 放在 rules.ts 里，删扩展时要回来一行行找哪几段是谁的。
   *
   * 合并由 ability-registry.ts 做：核心表在前、扩展按注册顺序在后，
   * 并且**不看这一局勾了哪些扩展**——自定义兵种勾了「淬毒」，
   * 在没开奇想包的局里也该照样生效。
   *
   * 同 id 以核心为准：扩展想覆盖本体能力是做不到的（那会变成
   * "开了某个包，盾墙就换了个算法"，玩家永远查不清自己漏了什么）。
   */
  abilities?: AbilityDef[];
  /**
   * 这个扩展带来的**单兵行为表**（`UnitAiProfile`）。
   *
   * 和 `abilities` / `marks` 同一个模式：实现跟着扩展走，合并进注册表由
   * `unit-ai.ts` 做。兵种数据里写 `aiProfile: '某个 id'` 就能用。
   *
   * 不看"这一局勾了哪些扩展"——和兵种能力同一条理由：行为是内容的一部分。
   * 真要按扩展过滤是规则层的事，不进注册表（否则存档里一个 boss 关掉扩展后
   * 就变成了"血很厚的杂兵"，而且查不出为什么）。
   */
  unitAi?: UnitAiProfile[];
  /**
   * 这个扩展的**产业链目标**：AI 跨回合的投资计划（见 `core/ai-goal.ts`）。
   *
   * 和 `unitAi` 差一层：那个管"一个兵这一回合干什么"，这个管"这个势力
   * 这一阵子在攒什么"。海军要船坞、装甲要电站、修真要宗门和藏经阁——
   * 它们的形状是同一个（目标值不值 → 缺哪一步 → 那一步给高分），
   * 以前每种都在 `ai.ts` 里各写一份，现在由扩展自己声明。
   *
   * 核心不认识"宗门""法术"这些词，只说"这一段还没完成，去建它 / 去做这件事"。
   * **写坏了是扩展的问题**：抛错按"没这个目标"处理，不会把整局打死。
   */
  aiGoals?: AiGoal[];
  /**
   * 这个扩展带来的**格子上留东西**的种类（水雷、地雷、火场……）。
   *
   * 和 `abilities` 同一个道理：实现跟着扩展走，合并进全局表由
   * mark-registry.ts 做。引擎（core/marks.ts）只管"什么时候触发"，
   * 不管"触发之后发生什么"——所以删掉一个扩展，它的留痕种类也跟着消失，
   * 不用回规则层一行行找。
   */
  marks?: MarkKindDef[];
  /**
   * 这个扩展带来的**单位状态**（中毒、灼烧、麻痹……）。
   *
   * 和 `abilities` / `marks` 同一个模式，但有两点不一样：
   *
   * 1. **注册是全量的，不看这一局勾了哪些扩展。**
   *    理由和兵种能力一致：自定义兵种编辑器里勾了「淬毒」，
   *    在没开奇想包的局里也该照样生效。真按扩展过滤会变成
   *    "玩家自己配的兵，换一局就哑了"，而且静默失败。
   *    每条状态用 `StatusDef.from` 记住自己属于谁。
   *
   * 2. **没填 `from` 时由注册器自动补成这个扩展的 `id`**，
   *    所以一般不用手写。
   *
   * ⚠️ 2026-12-04 第 0 步只加了字段，**注册还没切过来**：
   *    现在各包仍在自己文件里调 `registerStatus(...)`。第 2 步才改成声明式。
   */
  statuses?: StatusDef[];
  /**
   * 这个扩展额外带来的兵种。
   * 不勾选这个扩展，这些兵种就不会出现在本局的兵种表里。
   */
  units?: UnitTypeDef[];
  /**
   * 这个扩展把科技线往后打开到第几级（不写 = 不开任何时代）。
   *
   * 为什么要单开一个字段，而不是"看这个包有没有 era 6 的兵"：
   * 时代上限是**规则**，兵种是**内容**。两者今天恰好一套配一套（「现代战争」
   * 既带第六代兵、又开第六时代），但混在一起写，以后做"只加几个六代兵、
   * 不开新时代"的包就会出问题——那种包的单位永远造不出来，
   * 而"造不出来"在玩家眼里是 bug，不是设计。
   *
   * 生效方式（见 `eraCeilingFor`）：取**所有已启用扩展**里最大的那个值，
   * 与 `BASE_MAX_ERA` 取大，再按 `ERAS.length` 夹住。不勾这个包，
   * 城市升到第五时代就到顶，开局面板的时代按钮也只有五格。
   */
  unlockEra?: number;
  /**
   * 纯表现层扩展：没有钩子、没有兵种，效果全在渲染层。
   *
   * 目前只有「浓雾蔽野」用这个标记（它让视野外的地形和城市不画出来）。
   * 单独开一个字段而不是塞个空钩子，是为了让测试能区分
   * "真的只影响画面" 和 "注册了一个什么都不干的包"。
   */
  presentationOnly?: boolean;
  /**
   * 前置扩展：这些 id 必须同时启用，本扩展才生效（钩子和兵种都不进场）。
   *
   * 存在的理由不是"权限"，是**语义**：奇想兵种包依赖"魔法/属性/状态/空中层"
   * 这套法则，单开一个兵种包会让玩家以为自己在玩数值包，实际上是半套规则。
   * 前置包把这件事变成显式的、可见的选择，而不是藏在代码里的隐式依赖。
   */
  requires?: string[];
  /**
   * **互斥**：这些包不能和本包同时开。
   *
   * 判据是**双向**的——`A.conflicts` 里有 `B`，等价于 `B.conflicts` 里有 `A`，
   * 所以只在"更该负责的那一侧"写一次就够了（两边各写一遍，改 id 时必然漏一个）。
   * 面板上两个包的卡片都会显示出这层关系（`conflictIdsOf` 负责对称化）。
   *
   * 冲突不是"数值上不划算"，而是**两套规则互相拆台**：现在唯一一条是
   * 城郭与修真——城郭把造价改成粮/材（金币只占零头），修真整套经济长在金币
   * 与灵石上，两个一起开，"钱"这件事就没有意义了。
   *
   * 处理方式：勾选时**直接拒绝**并说清是谁挡着（见开局面板）；配置里已经带着
   * 一对冲突的（老存档、联机快照）由 `enabledExpansionIds` 按顺序保留先出现的
   * 那个，保证同一个配置在任何机器上都算出同一套规则。
   */
  conflicts?: string[];
  /**
   * **联动**：和这些包一起开才完整，但**不是前置**——单开也能跑，只是少了那部分。
   *
   * 和 `requires` 的区别就一条：`requires` 没满足时整包不进场（连兵带钩子），
   * 这个只是"少几格内容"。所以它只出现在面板上、不参与任何门控：
   * 现在是「时代军备 / 海军 / 空军 / 奇想」各自有几个第六代兵种挂在
   * 「信息化」上（兵种级 `requiresPack`），不开那个包，那几格永远不会出现。
   */
  recommends?: string[];
  /**
   * 规则书怎么归册：'small' 进小型扩展合订本，'large' 单独成册。
   *
   * 不让生成器去猜（比如"带兵种就算大型"）——「奇想·法则」一个兵都不带，
   * 却带来一整套魔法/属性/状态规则，按兵种数分它会被错误地塞进合订本。
   * 归册是**编辑决定**，就该写在这个扩展自己的定义里。
   * 不写默认按 'small' 处理。
   */
  scale?: 'small' | 'large';
  /**
   * 还没对玩家开放：规则照常注册，但开局面板和规则书里都不出现。
   *
   * 为什么需要这个开关，而不是干脆把扩展删掉：有些扩展的规则已经被别的东西
   * 依赖了——比如「地形高差」这个包，新 AI 的射程与寻路按"邻格进入当前格"的
   * 真实步耗算，攻城候选和威胁圈也都走目标相关射程。把这套规则整个拔掉，
   * AI 就得退回基础射程，等于刚验收过的引擎当场降级。
   *
   * 所以做法是：代码留着、玩家选不到。地图是**开局时按这一局的扩展生成的**，
   * 地貌选项也跟着扩展开关增减，不勾就一格新地形都不会出现。
   *
   * 现在没有扩展用它（「地形高差」已经对玩家开放），但开关留着：
   * 下一批规则先上引擎、后上商店时，走的就是这条路。
   */
  hidden?: boolean;
  /**
   * 这个扩展要求的主城边长（缺省 2）。
   *
   * 为什么写在扩展上而不是只给 config：城市占几格会改变地图的生成方式
   * （城间距、城郊清场、出生点半径），而地图是在开局那一刻生成的——
   * 玩家在开局界面勾一个扩展，城市就该当场变大，而不是要他再去调一个旋钮。
   * 多个扩展都声明时取最大值（谁要得大听谁的）。
   */
  citySize?: number;
  /**
   * 这个扩展带来的地形的**完整定义**（2026-12-03 步 7；2026-12-20 C 步合并入口）。
   *
   * **只留这一个字段**：写了 `terrainDefs`，名字清单（`ids`）就从它的 `id` 派生；
   * 以前那个单独的 `terrains?: Terrain[]`（只写名字、不写定义）已删——
   * 两个字段并存必然有人漏写一个（深水、阴影乱流就漏过）。
   *
   *   · 勾了它，`terrainTableFor()` 把这几条并进这一局的地形表；
   *   · 没勾，核心连这几个名字都不认识（读存档时按虚空兜底 + 警告）；
   *   · 上帝模式画笔、地图生成器、规则书都从 `terrainDefs` 的 `id` 取名字。
   */
  terrainDefs?: readonly TerrainDef[];
  /**
   * 这个扩展带来的**星球** —— 只适合「**声明式**」（2026-12-03 步 8 / 步 4 定位）。
   *
   * ── 两种造图模式，别混（用户 2026-12-03 定：并存）──────────
   *
   * | 模式 | 适合什么 | 在这儿吗 |
   * |---|---|---|
   * | **声明式** | 开局固定几张：月球、以后的火星 | ✅ 用 `planets` |
   * | **工厂式** | 运行时按需造、能造多张、编号现编：空间站、以后的殖民站 | ❌ 自己造 |
   *
   * 判据一句话：**"固定有几个" → 声明式；"玩家能造第 N 个" → 工厂式。**
   *
   * 工厂式怎么造：直接往 `s.boards[id]` 里塞（照 `space/station.ts` 的
   * `deployStationAt`），id 自己编（`station-3` 这种）。
   * 别塞进这里——声明是"开局就有"的东西，玩家造的东西不该在开局列表里。
   *
   * 写一条 = 开局时多一张图、星图上多一个节点、地图列表里多一行。
   * 以前这些都得在核心的初始化代码里手写 `s.boards.moon = createMoonBoard(…)`。
   *
   * 规矩（和地形那套一样）：
   *   · **没加载这个扩展，这些图一格都不出现**；
   *   · 图的名字、地形、属性、航线都跟着扩展走，核心不认识它们；
   *   · 保存进存档的是造好的图本身（`s.boards[id]`），所以读档不依赖扩展还在不在。
   */
  planets?: readonly PlanetSpec[];
  /**
   * 这个扩展带来的**异空间**（2026-12-25，异空间类收容物）——一张懒创建的新棋盘。
   *
   * 和 `planets` 的区别：星球是"开局就该有"的声明；异空间是**收容物**，
   * **建出来才算进场**（不占开局、不上星图、没建之前地图列表里没有它）。
   * 声明只告诉核心"我有一张这样的图、它叫什么"；图由收容物自己的
   * `onSpaceEnteredFromOutside` 钩子（或关卡）建出来。
   */
  spaces?: readonly SpaceDef[];
  mapTerrain?: MapTerrainHooks;
  /**
   * 这个扩展带来的地貌风格（开局界面"地貌"一栏的额外选项）。
   *
   * 同一套地貌在不同扩展下可能长得完全不同，所以地貌是**扩展的菜单项**，
   * 不是引擎的常量表。id 必须是 MapStyle 的成员——生成器按 id 分支画图。
   */
  mapStyles?: ReadonlyArray<{
    id: string;
    name: string;
    note: string;
    /**
     * 这个地貌自己的生成器。
     *
     * 有它，mapgen 就不再走本体的"撒团块"配方，而是把一张空白棋盘交给扩展，
     * 由扩展自己算地形（等高线、河谷、群岛……）。没有它，地貌只是
     * 本体配方换一组比例——本体那五种就是这样。
     */
    build?: MapStyleBuild;
  }>;
  /**
   * 地形长完之后的"收尾修正"——整张棋盘交回来，就地改。
   *
   * 和 `mapStyles[].build` 分工不同：`build` 只对**自己那一张**地貌负责，
   * 而这里是给**所有**地貌（包括本体那五种）做一遍普适的整理。
   * 「地形高差」用它给每座山补山脚：本体配方是撒团块的，团块边缘就是山脚，
   * 一步从平原跨到高山；开这个扩展的玩家期待的是等高线，所以要把那一步
   * 补成"丘陵 → 台地"两圈缓坡。
   *
   * 为什么放在扩展里而不是 mapgen 里：本体不认识"台地"，也不该认识。
   * 收尾动作写成本体的一段 if，就等于把扩展规则缝进本体了。
   */
  afterTerrain?: (
    g: Terrain[],
    w: number,
    h: number,
    /** 不该动的格子（城市及其一环）：补山脚不能把城门口抬成台地 */
    keep?: ReadonlySet<number>,
  ) => void;
  /** 这个扩展带来的新资源（灵石、法力……）。注册由 setup 统一做。 */
  resources?: ResourceDef[];
  /**
   * 给规则书用的"补充规则"，一条一句，生成器原样印到「特殊规则」末尾。
   *
   * 存在的理由：有些规则**只在钩子里活着**，配置表里根本没有对应字段——
   * 比如「灵矿相邻高山多产灵石」写在 modifyYield 里、「散灵台要先充能才能开火」
   * 写在 modifyAttacks 里。这类规则生成器看不见，于是手册里要么漏掉、要么写错，
   * 而写错的地方离代码很远，改数值的人永远想不起来。
   *
   * 放进这里，至少让它和实现待在同一份文件、同一个 PR 里；而且这里可以引用
   * 常量（`+${MINE_MOUNTAIN_STONE_BONUS} 灵石`），不必手打数字。
   *
   * **只写"代码里查不到"的那部分**：兵种数值、能力说明、造价这些生成器已经
   * 会从数据里印，别在这里重复一遍。
   */
  manualNotes?: string[];

  /**
   * 规则书里的一张图（内联 SVG 或 HTML 片段），印在**特殊规则**中这个包的最前面。
   *
   * 为什么要这个字段：有些东西写十行字不如一张图——比如"这十几只怪谁把谁变出来"。
   * 放在这里而不是让生成器去读数据画图：**"长什么样"是编辑决定**，
   * 生成器只负责把它插进正确的位置（和 `scale` 归册同一个理由）。
   *
   * 约定：用内联 SVG，不要引用外部图片——规则书要能单文件分发、能打印。
   */
  manualDiagram?: string;

  /**
   * 规则书「涂黑」的解锁表（2026-12-19）：哪些内容要通关哪些关卡才显示。
   *
   * 核心只认识"条件没满足就不显示内容"；**哪只收容物的哪句话要哪一关**由扩展自己
   * 填在这里（见 `docs/` 与 `src/core/manual-lock.ts` 的文件头）。扩展不写这一项，
   * 它的规则书就跟以前一样全部可见。空数组 = 永远锁着。
   */
  manualUnlocks?: ManualUnlocks;
  /**
   * 这个扩展包带的**子条目**（世界规则等；2026-12-20 R2 / A 步）。
   *
   * 子条目与包**同形状**（`Expansion`），只是**不许再嵌 `subRules`**（不许套娃）、
   * 不带 `scale`；它的 `id` 直接用原来的扩展 id（如 `war-economy`）。
   *
   * 开关：子条目 id 可以单独写进 `state.config.expansionIds`（只开这一条）；
   * 写包 id（如 `tactics`）＝包内所有子条目都算开；两者不并存——包 id 在时，
   * 子条目 id 被吞掉。`activeExpansions(state)` 会把「开着的子条目」也当成一条
   * `Expansion` 放进返回数组（按包内顺序），调用方零改动就能 `e.hooks.xxx(...)`。
   */
  subRules?: readonly Expansion[];
  /**
   * 这个扩展带来的**物品**（`ItemDef` 见 `types.ts`，实现见 `core/items.ts`）。
   *
   * 注册跟着扩展走：定义全量登记（存档/迁移查得到），"这一局能不能拿到"看本局启用。
   * 核心本体（`owner: 'core'`）的东西不在这里放；这里只放扩展自己的。
   */
  items?: ItemDef[];
  /**
   * 这个扩展带来的**槽位类型**（`SlotDef`：槽位名 + 上限）。
   *
   * 给"按单位算上限"的槽位用（修真 `pill`：3 + ⌊境界 ÷ 2⌋；`sea` 识海无上限）。
   * 装甲的 5 类槽位写在兵种自己的 `UnitTypeDef.slots` 上，不放这里。
   */
  slots?: SlotDef[];
  /** 槽位上限：`cap` 可以是数字或 `(u, s) => number`（修真 `pill` = 3 + ⌊境界/2⌋）*/
}

function nameOf(state: GameState, typeId: string): string {
  return state.unitTypes[typeId]?.name ?? typeId;
}

/** 单位的血量上限。Unit 本身只存当前血量，上限在兵种表里。 */
function maxHpOf(state: GameState, typeId: string): number {
  return state.unitTypes[typeId]?.maxHp ?? 10;
}

function log(state: GameState, player: PlayerId, text: string): void {
  state.log.push({ turn: state.turn, player, text });
  if (state.log.length > 80) state.log.splice(0, state.log.length - 80);
}

/**
 * 血战的生效回合。
 *
 * 50 是照着基准数据定的：当前版本青铜 12×12 平均 102 回合、首次升级在
 * 第 22 回合左右。也就是说前 50 回合足够走完"攒钱 → 第一次升级 → 前线成型"，
 * 之后再提速就不会把开局的手感改掉。
 */
export const BLOOD_TURN = 50;

/**
 * 这一局的血战刻度。
 *
 * `state.turn` 数的是**行动次数**（一次「结束回合」+1），而 50 是按两人局定的
 * ——那是每家各走 25 轮的位置。三家四家局里走完一圈要 3/4 次行动，
 * 直接沿用 50 会把血战提前到第 12/16 轮，正好卡在"开局还没摆完、城市还没升过"的时候。
 *
 * 所以按 `人数 / 2` 等比顺延：两人局严格等于 50（老行为一个字都不变），
 * 三人局 75、四人局 100——三家四家局里每家走过的**轮数**仍然是 25。
 */
export function bloodTurnOf(s: { config: { playerCount?: number } }): number {
  const n = s.config.playerCount ?? 2;
  if (n <= 2) return BLOOD_TURN;
  return Math.round((BLOOD_TURN * n) / 2);
}

/**
 * 这一局的血战刻度（**单位是 `round`（轮）**，2026-12-18 起）。
 *
 * 以前大家用 `turn` 的行动次数，2 人局是 50、3 人 75、4 人 100——等于拿
 * 「人数/2」去放大，凑出来的。现在 `round` 本身就是「走完一圈 +1」，
 * 所以任何人数都是同一个数：`BLOOD_TURN`（50 轮）。
 *
 * `bloodTurnOf` 保留着（老测试还在调用它、要守住「2/3/4 人局分别等于 50/75/100」
 * 的旧口径），但血战判定**一律读这个**，别再读 `state.turn`。
 */
export function bloodRoundOf(): number {
  return BLOOD_TURN;
}

/**
 * 涨价之前的升级费用表（下标 = 要升到的时代）。
 * 血战生效后按这个价走，也就是把第 20 轮那次涨价撤掉。
 *
 * 第六格（640）对应第六时代：原版没有这一代，是「现代战争」加的。
 * 按同样的折扣口径给的——现价 1080 × 0.59 ≈ 640，和前五格的比值对齐。
 * 不写这一格也不会崩（`?? cost` 会退回原价），但那样第六时代就成了
 * 整张表里唯一一个"血战不给打折"的时代，看不出理由。
 */
export const LEGACY_UPGRADE_COST = [0, 120, 200, 320, 460, 640];

/**
 * 先后手补偿的比例表：按**棋盘边长**给，不按时代给。
 *
 * 为什么分尺寸：先手优势的量级是跟着棋盘走的。小图上双方十个回合就照面，
 * 先手"先动一步"能顺势连成一片，兵力优势会被放大；大图上两边要先走上三四个
 * 回合才碰头，节奏优势被距离稀释掉了。
 *
 * 数据（同种子配对、每档 120 局、只开血战）：
 *   12×12 铁器：不补 66.7%，+20% 才压到 60.0%——小图上钱这个杠杆很钝
 *   16×16 铁器：不补 63.0%，+5% 落到 50.9%（刚好）、+10% 过冲到 46.4%
 *   16×16 火器：不补 57.7%，+5% 落到 44.2%（略过）、+10% 是 40.7%
 *
 * 注意曲线是先陡后平：16×16 上 0→5% 每 1% 值 -2.4pp，5%→10% 每 1% 只剩 -0.9pp。
 * 所以别把这张表当线性杠杆往里加钱——兵是整买的，多出来的钱要撞过"换个组合"的
 * 门槛才有用。
 */
export const TURN_ORDER_BONUS: ReadonlyArray<readonly [size: number, ratio: number]> = [
  [12, 0.2],
  [16, 0.05],
];

/** 中间尺寸线性插值，两头夹住（≤12 一律 20%，≥16 一律 5%） */
export function turnOrderBonusFor(size: number): number {
  const first = TURN_ORDER_BONUS[0] as readonly [number, number];
  const last = TURN_ORDER_BONUS[TURN_ORDER_BONUS.length - 1] as readonly [number, number];
  if (size <= first[0]) return first[1];
  if (size >= last[0]) return last[1];
  for (let i = 0; i < TURN_ORDER_BONUS.length - 1; i++) {
    const a = TURN_ORDER_BONUS[i] as readonly [number, number];
    const b = TURN_ORDER_BONUS[i + 1] as readonly [number, number];
    if (size >= a[0] && size <= b[0]) {
      const t = (size - a[0]) / (b[0] - a[0]);
      return a[1] + (b[1] - a[1]) * t;
    }
  }
  return last[1];
}

/**
 * 「老兵不死」在城市地块上的每回合回复比例（占最大生命）。
 *
 * 8% 这个数是按"两回合回一次有效攻击"挑的：蒸汽时代一轮集火大约打掉 30%~40%，
 * 8%/回合意味着站城休整三四回合才补得回来——它是"阵地能守住"，不是"打不死"。
 * 再高（比如 15%）会让攻城变成谁先撤谁赢的拉锯，那就不是在打，是在耗。
 */
export const VETERAN_CITY_HEAL = 0.08;

/**
 * 这一族兵算不算**陆地单位**。
 *
 * 「闪电战」（`blitz`）从 2026-11-10 起只对陆地生效：水军（`isNaval`）
 * 与空军（空中层）各自有"跑得快"的表达方式，再叠 +2 会让最快的船/飞机
 * 直接甩开陆地——两条扩展各给一份速度，最后谁也不认账。
 *
 * 空中层的三条判据和 `rules.airLayer` 是同一条口径（layer / flight / 能力标志）。
 * 这里没直接 import 它：`rules.ts` 反过来依赖本文件的 `activeExpansions`，
 * 互相 import 会让模块初始化顺序变成隐式前提。判据只有三行，宁可抄一遍，
 * 也不要一个只在某些加载顺序下成立的循环。
 */
export function isGroundUnitType(def: UnitTypeDef | undefined): boolean {
  if (!def) return false;
  if (def.layer && def.layer !== 'ground') return false;
  if ((def.abilities ?? []).includes('fly-over')) return false;
  return !isNaval(def);
}

const WAR_ECONOMY: Expansion = {
    id: 'war-economy',
    name: '战争经济',
    blurb: '击杀敌人当场拿赏金。',
    summary: '每消灭一个对方单位，立刻获得 15 金币。',
    hooks: {
      onUnitKilled: ({ state, victim, killerOwner }) => {
        state.players[killerOwner].gold += 15;
        log(state, killerOwner, `战争经济：歼灭 ${nameOf(state, victim.type)}，获得 15 金币`);
      },
    },
};

const VETERANS: Expansion = {
    id: 'veterans',
    name: '老兵不死',
    blurb: '老兵越打越强，回城能补血。',
    summary:
      '单位每击杀一个敌人永久 +1 攻击力；己方回合开始时，位于己方城市地块上的单位回复 8% 最大生命。',
    hooks: {
      // 只**读** `unit.kills`，不自己累加。
      //
      // 累加已经上移到规则层（rules 的 creditKill，在 fireKilled 里调）：
      // 击杀数是这局发生过的事实，不是这个扩展的属性。留在这里的话，
      // 没开这个包的对局里所有击杀数都是 0，战报卡的 MVP 就永远是空的；
      // 而两边都写一遍会变成一杀 +2 攻，等于偷偷把这包加强了一倍。
      modifyDamage: ({ attacker, damage }) => damage + attacker.kills,
      // 新增：让老兵不死自己负责在面板上显示加成
      modifyStatAtk: ({ unit, atk }) => {
        // 如果这个兵有击杀数，面板上就加成
        return atk + unit.kills;
      },
      /**
       * 城下休整：自己回合开始时，站在**己方城市地块**上的单位回 8% 血。
       *
       * 判定口径（这四条是规则本身，不是实现细节）：
       *   · **只认己方城市**：`city.owner === player` 才算。别人城里站不进去
       *     （rules 的 blockedFor 挡着），废墟虽然能站但不算"城下"——
       *     把一个被烧平的城当补给点，等于鼓励"先拆了再蹲进去"。
       *   · **每回合只结一次**：按单位算，不按它脚踏几格城算，
       *     所以站在 2×2 城的交界上也不会回两倍。
       *   · **有上限**：不超过当前最大生命（含圣剑觉醒那类 maxHpBonus）。
       *   · **不复活**：只处理 hp > 0 的活人；死在城里的不会因此站起来。
       *
       * 为什么挂 onTurnStart 而不是 onTurnEnd：回合开始回血，这一回合的行动
       * 就能围绕"我刚补了多少"来规划；挂回合末的话，回到血的那一下已经
       * 没有行动可用了，玩家感知不到。
       */
      onTurnStart: ({ state, player }) => {
        let healed = 0;
        for (const u of state.units) {
          if (u.owner !== player || u.hp <= 0) continue;
          const tile = earthTiles(state)[u.y * earthW(state) + u.x];
          if (!tile?.cityId) continue;
          const city = state.cities.find((c) => c.id === tile.cityId);
          if (!city || city.owner !== player || city.ruined) continue;
          const def = state.unitTypes[u.type];
          if (!def) continue;
          const max = def.maxHp + (u.maxHpBonus ?? 0);
          if (u.hp >= max) continue;
          const gain = Math.min(max - u.hp, Math.max(1, Math.round(max * VETERAN_CITY_HEAL)));
          u.hp += gain;
          healed += 1;
        }
        if (healed > 0) {
          log(state, player, `老兵不死：${healed} 支部队在城下休整，回复 ${Math.round(VETERAN_CITY_HEAL * 100)}% 生命`);
        }
      },
    },
};

const TRENCH: Expansion = {
    id: 'trench',
    name: '堑壕战',
    blurb: '森林与丘陵上防守更硬。',
    summary: '站在森林或丘陵上的单位额外 +2 护甲（吃破甲，也挡得住低时代攻击）。',
    hooks: {
      modifyArmor: ({ state, defender, armor }) => {
        const tile = earthTiles(state)[defender.y * earthW(state) + defender.x];
        if (tile && (tile.terrain === 'forest' || tile.terrain === 'hill')) {
          return armor + 2;
        }
        return armor;
      },
    },
};

const BLITZ: Expansion = {
    id: 'blitz',
    name: '闪电战',
    blurb: '陆地快速单位跑得更快，但更贵。',
    summary:
      '陆地移动力 ≥3 的单位移动 +2、造价 +10%（不影响水军与空军）。',
    hooks: {
      modifyMove: ({ state, unit, move }) => {
        const def = state.unitTypes[unit.type];
        if (!def || !isGroundUnitType(def)) return move;
        return def.move >= 3 ? move + 2 : move;
      },
      modifyCost: ({ unitType, cost }) =>
        isGroundUnitType(unitType) && unitType.move >= 3 ? cost + Math.round(cost * 0.1) : cost,
    },
};

const CONSCRIPTION: Expansion = {
    id: 'conscription',
    name: '大征兵',
    blurb: '兵更便宜，起始金更少。',
    summary: '所有时代的战斗单位造价 −20%，但双方起始金币 −50%。人多，但穷。',
    hooks: {
      modifyCost: ({ unitType, cost }) =>
        unitType.category === 'combat' ? Math.max(5, Math.round(cost * 0.8)) : cost,
      onMatchStart: ({ state }) => {
        for (const p of seatsOf(state)) {
          state.players[p].gold = Math.max(0, Math.round(state.players[p].gold * 0.5));
        }
      },
    },
};

const FORTRESS: Expansion = {
    id: 'fortress',
    name: '固若金汤',
    blurb: '城市更耐打、更硬。',
    summary: '所有城市耐久上限 +20、护甲 +1。攻城变成真正的苦差事。',
    hooks: {
      onMatchStart: ({ state }) => {
        for (const city of state.cities) {
          city.armor += 1;
          increaseCityMaxHp(city, 20);
        }
      },
    },
};

const BLOODBATH: Expansion = {
    id: 'bloodbath',
    name: '血战',
    blurb: '第 50 回合起全面提速。',
    summary: `第 ${BLOOD_TURN} 回合（轮）起：城市不再回血、升级时代恢复原价、全军移动与视野各 +1。后期不许再磨。`,
    hooks: {
      // 第 17～20 轮为了压节奏加的三样东西（机动/视野削减、城市回血、升级涨价）
      // 确实把对局从 30 多回合拉到了 100 回合，代价是后期变成谁都推不动的拉锯。
      // 血战给它们一个到期日：前 50 轮照常磨，之后全线提速，逼出一个结果。
      //
      // 2026-12-18：门槛从 `state.turn`（行动次数）改成 `state.round`（轮）。
      // 旧的 `bloodTurnOf` 是拿「人数/2」去放大 50 凑出来的，现在 2/3/4 人都读同一个 round。
      modifyCityRegen: ({ state, regen }) => ((state.round ?? 0) >= bloodRoundOf() ? 0 : regen),
      modifyUpgradeCost: ({ state, cost, nextEra }) => {
        if (cost === null) return null;
        return (state.round ?? 0) >= bloodRoundOf() ? (LEGACY_UPGRADE_COST[nextEra - 1] ?? cost) : cost;
      },
      // 只给移动力 ≥ 2 的加：机枪队那种 move 1 的单位本来就没被削过
      modifyMove: ({ state, move }) => ((state.round ?? 0) >= bloodRoundOf() && move >= 2 ? move + 1 : move),
      modifyVision: ({ state, base }) => ((state.round ?? 0) >= bloodRoundOf() ? base + 1 : base),
      onTurnStart: ({ state, player }) => {
        const mark = bloodRoundOf();
        if ((state.round ?? 0) !== mark) return;
        const note = '血战开始：城市不再回血、升级恢复原价、全军移动与视野各 +1';
        const seats = seatsOf(state);
        if (seats.length <= 2) {
          // 两人局的老路：这一条只写给 A（照原样，别顺手改了行动方的语义）
          if (player === 'A') log(state, 'A', note);
          return;
        }
        // 三家四家局里这条消息对每个人都要紧，而战报是按席位过滤的——
        // 只写一份的话，除了那一个席位，别人永远看不到"血战开了"
        for (const p of seats) log(state, p, note);
      },
    },
};

const TURN_ORDER_COMP: Expansion = {
    id: 'turn-order-comp',
    name: '先后手补偿',
    blurb: '后手多拿一笔起始金。',
    summary:
      '后手开局多拿一笔起始金：12×12 补 20%、16×16 补 5%，中间尺寸线性插值。小图补得多，大图补得少。',
    hooks: {
      // 只报比例，具体加多少钱由 setup.ts 在"开局改动之后、第一回合收入之前"结算
      modifySecondGold: ({ state }) => turnOrderBonusFor(earthW(state)),
    },
};

const SCORCHED_EARTH: Expansion = {
    id: 'scorched-earth',
    name: '死亡枕藉',
    blurb: '单位阵亡时波及周围。',
    summary: '单位阵亡时，对它四周相邻的地面单位各造成它最大生命 20% 的伤害（按护甲结算）——砸不到空中的东西。',
    hooks: {
      onUnitKilled: ({ state, victim, api, sweepDead }) => {
        const dirs: ReadonlyArray<readonly [number, number]> = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ];
        const w = earthW(state);
        const spanOf = (type: string): number => { const fp = state.unitTypes[type]?.footprint; return typeof fp === 'number' && fp >= 1 ? fp : 1; };

        /*
         * 谁是"四周相邻"，要按**这个单位实际占的那几格**算，不能按它的锚点算。
         *
         * 以前这里只从锚点往四个方向各查一格。1×1 的单位那样是对的，
         * 2×2 的（兵营、指挥所）就全错了：它的锚点在左上角，往右、往下的那两格
         * 是它自己的身体，真正贴着它右边和下边的敌人一个都吃不到——
         * 实测一座军营倒下只波及 1 个人，而围在它周围的通常有五六个。
         *
         * 现在先把身体摊开，再取围着这一圈的格子（去掉自己占的），
         * 于是"相邻"就是玩家眼睛看到的那个相邻。
         */
        const body = new Set<number>();
        const span = spanOf(victim.type);
        for (let dy = 0; dy < span; dy++) {
          for (let dx = 0; dx < span; dx++) body.add((victim.y + dy) * w + (victim.x + dx));
        }
        const ring = new Set<number>();
        for (const k of body) {
          const x = k % w;
          const y = (k - x) / w;
          for (const [dx, dy] of dirs) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= w || ny >= earthH(state)) continue;
            const nk = ny * w + nx;
            if (!body.has(nk)) ring.add(nk);
          }
        }

        // 按"倒下这个人"的血量算，不是固定值：越厚重的单位倒下砸得越狠
        const blast = Math.max(1, Math.round(maxHpOf(state, victim.type) * 0.2));
        let hit = 0;
        for (const near of state.units) {
          if (near.id === victim.id) continue;
          // 空中单位飞在上面：地面塌下去，砸不到它们。
          // 判据用 layer === 'air'，和自爆、区域防空同一个口径。
          if ((near.layer ?? state.unitTypes[near.type]?.layer) === 'air') continue;
          // 挨着的那一方也可能是 2×2：身体有一格压在环上就算挨着
          const ns = spanOf(near.type);
          let touches = false;
          for (let dy = 0; dy < ns && !touches; dy++) {
            for (let dx = 0; dx < ns; dx++) {
              if (ring.has((near.y + dy) * w + (near.x + dx))) {
                touches = true;
                break;
              }
            }
          }
          if (!touches) continue;
          /*
           * 尸体砸人是**物理**伤害：走 api.hurtPhysical 才会先减甲，
           * 也才会被守御阵替人接下来、写统一战报。
           * 以前这里是 `near.hp -= blast`，于是重甲兵和民兵被砸掉一样多。
           */
          api.hurtPhysical(state, near, blast);
          hit += 1;
        }
        if (hit > 0) {
          // 报"威力"而不是"总和"：每个人挨的甲不一样，加起来是个没有含义的数
          log(state, victim.owner, `焦土：阵亡时波及 ${hit} 个临近单位，各 ${blast} 点（按护甲结算）`);
          // 清场走核心的 sweepDead：被砸死的单位也要跑自己的亡语，
          // 否则"焦土砸死自爆兵"这条连锁在第二代就断了。
          sweepDead();
        }
      },
    },
};

/*
 * 「战术与规则机制」：把原来分散在 12 个独立扩展里的规则合成一个包（2026-12-20 R2 / B 步）。
 *
 * 12 条规则（`war-economy` 战争经济 / `veterans` 老兵不死 / `trench` 堑壕战 / `blitz` 闪电战 /
 * `conscription` 大征兵 / `fortress` 固若金汤 / `bloodbath` 血战 / `turn-order-comp` 先后手补偿 /
 * `last-stand` 哀兵必胜 / `scorched-earth` 死亡枕藉 / `action-points` 行动点 / `high-mobility` 高机动性）
 * 现在都是这个包的**子条目**（`subRules`），id 沿用原包 id（`war-economy` 等）——
 * 老存档、关卡 `require`/`forbid`、测试里那些 id 原样可用。
 *
 * 开法：写包 id `tactics` ＝ 12 条全开；写子条目 id（如 `war-economy`）＝ 只开那一条。
 */
export const TACTICS: Expansion = {
  id: 'tactics',
  name: '战术与规则机制',
  blurb: '12 项可单选的战术变体：赏金、老兵、堑壕与行动点等。',
  summary:
    '提供 12 项可自由组合的战局变体（战争经济、老兵不死、堑壕战、闪电战、大征兵、固若金汤、血战、' +
    '先后手补偿、哀兵必胜、死亡枕藉、行动点、高机动性），既可整包启用，也可在下方逐条勾选。',
  scale: 'small',
  // 包本身不带钩子：12 条规则都在 subRules 里
  hooks: {},
  subRules: [
    WAR_ECONOMY,
    VETERANS,
    TRENCH,
    BLITZ,
    CONSCRIPTION,
    FORTRESS,
    BLOODBATH,
    TURN_ORDER_COMP,
    SCORCHED_EARTH,
    LAST_STAND,
    ACTION_POINTS,
    HIGH_MOBILITY,
  ],
};


export const EXPANSIONS: Expansion[] = [
  TACTICS,
  {
    id: 'night-raid',
    name: '大雾来了',
    blurb: '全场视野 −1，撞上才知道是谁。',
    summary: '大雾一起，所有单位视野 −1。撞上了才知道对面是谁。',
    hooks: {
      modifyVision: ({ base }) => Math.max(1, base - 1),
    },
  },
  BLACKOUT,
  // 「奇想」：法则 + 骑士团 + 荒兽 + 秘法 + 英雄，一个包（2026-11-04 合并）。
  // 兵种数据在 fantasy-packs.ts 里——七十多个单位摆在这里会把钩子表淹掉。
  FANTASY,
  GATE_OF_THE_GODS,
  /*
   * 「地形高差」不在这一列里了（2026-12-03 并进本体）。
   *
   * 以前它排在这里、靠 `hooks` 把高度和爬坡挂上来；现在这些是本体规则，
   * rules.ts 直接读 `height-terrain.ts` 的表，不需要任何包把它"装"上去。
   * 老存档 / 老分享链接里的 `height-terrain` 由 setup 的归一化静默丢掉，
   * 不会再被当成"未知扩展"报错，也不会再把地形关掉。
   */
  // 「时代军备」：五个时代各一组兵 + 第六代的 15 个专精兵，一个包
  // （2026-11-04 由 pack-antiquity…pack-modern 五包 + pack-contemporary-war 合并）。
  // 第六代那批靠兵种级 requiresPack 门控，不开「信息化」不进场。
  ERA_ARMS,
  CITY_WORKS,
  SEASONS,
  // 太空时代：目前只做"开局生成月球图"，为后面的火箭/登月打底。
  // 排在季节之后、修真之前，只是读起来顺——它只挂 onMatchStart，没有判定顺序问题。
  SPACE_AGE,
  // 2026-12-02：「太空战争」整个并进「太空时代」——没有月球就没有轨道站，
  // 拆两个包只会让玩家开场多勾一个框。空间站那批兵种和钩子现在都在 SPACE_AGE 里。
  CULTIVATION_PACK,
  // 「信息化」：第六时代的底座——解锁这一级科技 + 9 个最基本的兵。
  // 它是「时代军备」「海军」「空军」里那批第六代兵种的兵种级前置（requiresPack）。
  CONTEMPORARY_BASE_PACK,
  // 「装甲时代」：第 7 时代的底座 + 装甲素体/模块/供电。排在信息化之后——
  // 它解的是第 7 级科技，读起来才和时代阶梯同序。
  ARMOR_ERA7,
  // 「聚变时代」：第 8 级的底座，前置就是上面这个包（`requires: ['armor-era7']`）。
  ARMOR_ERA8,
  // 「海军」：第二到第六代的船 + 两条海权规则 + 深水地形 + 水雷（一个包）。
  // 钩子只读地形与城，不参与伤害公式，所以排哪儿都不影响平衡。
  NAVAL,
  // 「空军」排在海军之后：它会往海里放飞机，而海军是那片海的规则。
  // 注册顺序不影响行为（两边只通过 AirwingOps 接口通信），这样排只是读起来顺。
  AIR,
  // 行动点：一整条"行动经济"规则，排在最后——
  // 它的 modifyMove / modifyAttacks 只做"取更小的那个"，不关心别人先给了多少，
  // 所以放在钩子链末尾既不影响老扩展，也不会被它们绕过去。
  // 高机动性：只在既有的 move / range / vision 三个钩子上把数值放大，
  // 没有判定顺序可言，放哪都一样。
  // 「黑暗动乱」：剧情扩展，依赖修真包。排在最后——它的钩子只碰自己的兵种
  // （按 id 判断），不和任何别人的规则抢道。
  DARK_TURMOIL,
  // 「收容」：和黑暗动乱同一种东西——一批不能造、只在关卡里出现的收容物。
  // 排在最后：骨架期没有兵也没有钩子，不会和任何别人的规则抢道。
  CONTAINMENT,
];

/*
 * 扩展地形定义统一登记（2026-12-20，R1 / A 步）：以前只有 `space-age.ts`
 * 在模块顶层自己调一次 `registerTerrainDefs`（其它包没调，于是深水/阴影乱流
 * 只能写死在核心）。现在在注册表这里扫一遍，所有扩展的 `terrainDefs`
 * 都登记进来——谁写了 `terrainDefs`，谁的地形就自动被工具、界面、规则书按
 * 全表认识（真正影响对局的仍是 `terrainTableFor(expansionIds)`）。
 */
for (const e of EXPANSIONS) {
  if (e.terrainDefs && e.terrainDefs.length > 0) registerTerrainDefs(e.terrainDefs);
}

/**
 * 合并过的旧扩展 id → 现在那个包的 id。
 *
 * ---------------------------------------------------------------
 * 为什么要留这张表
 * ---------------------------------------------------------------
 * 2026-11-04 把 16 个包并成了 4 个（时代军备 / 奇想 / 海军 / 空军）。
 * 但 id 是会**进存档、进对局报告、进联机快照**的东西：玩家本机存着上个月的对局、
 * 云端库里躺着几百份老报告、朋友之间还在转发旧版本的"导出对局"文本。
 * 直接改 id 等于让这些数据在打开时变成"一堆本机没有的规则"——兵种没了、规则不生效，
 * 而玩家看到的是"我的存档坏了"。
 *
 * 所以旧 id 一律当别名：读进来先过这张表，之后运行期只认新 id。
 * 表可以永远留着——它只影响读取，不影响任何新写入的数据。
 */
const MERGED_INTO: Readonly<Record<string, string>> = {
  // 五个时代包 + 第六代的「现代战争」→ 时代军备
  'pack-antiquity': 'era-arms',
  'pack-medieval': 'era-arms',
  'pack-gunpowder': 'era-arms',
  'pack-industry': 'era-arms',
  'pack-modern': 'era-arms',
  'pack-contemporary-war': 'era-arms',
  // 五个奇想包（法则/骑士团/荒兽/秘法/英雄）→ 奇想
  'fantasy-core': 'fantasy',
  'fantasy-knights': 'fantasy',
  'fantasy-beasts': 'fantasy',
  'fantasy-arcane': 'fantasy',
  'fantasy-heroes': 'fantasy',
  // 海战 + 现代海军 → 海军
  'naval-fleet': 'naval',
  'naval-modern': 'naval',
  // 空军 + 现代空军 → 空军
  'air-corps': 'air',
  'air-modern': 'air',
  // 2026-12-02：「太空战争」整个并进「太空时代」。
  // 老存档里存的是 space-war，不迁移的话那一局的兵种表会少掉整个空间站。
  'space-war': 'space-age',
  /*
   * 2026-12-03：「地形高差」并进本体，**没有去处**（不是并进别的包，是并进引擎）。
   * 老存档、老分享链接、老回放里这个 id 要**静默丢掉**：
   * 留着它会让 `activeExpansions` 找不到对应的包，而那些对局本来也不该因为它
   * 消失而失去地形高差——那套规则现在已经无条件生效了。
   * 注意值的空串是"删掉"，见 `normalizeExpansionIds`。
   */
  'height-terrain': '',
};

/**
 * 把一串（可能含旧 id 的）扩展 id 迁移成现在的写法。
 *
 * 去重是必须的：老配置里可能同时有 naval-fleet 和 naval-modern，两个都会变成 naval，
 * 不去重就会在数组里出现两次，进而让"按注册顺序排好"的那份 config 出现重复项。
 *
 * 2026-12-24：包 id 和子条目 id 可以并存（包 id 在不再吞掉子条目）——
 *   · `['tactics']` → 包本体；
 *   · `['tactics', 'bloodbath']` → 包本体 + 血战（归一化不再把血战吞掉）；
 *   · `['bloodbath']` → 只开那一条。
 */
export function normalizeExpansionIds(ids: readonly string[]): string[] {
  const out: string[] = [];
  for (const id of ids) {
    const next = MERGED_INTO[id] ?? id;
    if (!next) continue; // 并进引擎、没有去处（如 height-terrain）：静默丢掉
    if (!out.includes(next)) out.push(next);
  }
  return out;
}

/**
 * 只过别名表 + 去空 + 去重（**不**做「包 id 吞子条目」）。
 * 用途：要保留「包 + 同包只勾几条」原文写法的地方（如 setup 写 state.config）拿它做集合判断。
 */
export function aliasExpansionIds(ids: readonly string[]): string[] {
  const out: string[] = [];
  for (const id of ids) {
    const next = MERGED_INTO[id] ?? id;
    if (!next) continue;
    if (!out.includes(next)) out.push(next);
  }
  return out;
}

/**
 * 把 `config.expansionIds` 的写法解成「这一局实际要开的 id」（2026-12-24 改语义）。
 *
 * **选包不等于自动把所有子条目都开**（用户 2026-12-24 定）：
 *   · 包 id 在 → **包本体**（它自己的兵种 / 钩子 / 规则）开，**子条目一个都不带**；
 *   · 子条目 id 写出来 → 那一条才算开（不管包 id 在不在）；
 *   · 想开某个包里的子条目，就写「包 id + 子条目 id」，例如 `['containment', 'halving']`。
 * 这是 2026-12-20 那套「不写子条目 = 整包全带 / 包+部分子条目 = 只那几条」的反转：
 * 以前「开包」和「开子条目」是一件事的两种写法，现在拆成两件独立的事。
 * **顺序按输入顺序**（同包勾出来的子条目按包内顺序）：`enabledExpansionIds` 判冲突
 * 时是「先勾的赢」，丢顺序就判错了；钩子顺序由调用方（setup / 面板）负责排。
 * 未知 id 原样留在末尾。
 */
export function resolveExpansionSelection(ids: readonly string[]): string[] {
  /*
   * 这里**不能**先过 `normalizeExpansionIds`——它会把「包 id + 同包子条目」里的
   * 子条目全吞掉（2026-12-24 改：现在它不吞了，但这里仍自己过别名表，保持顺序与去重口径一致）。
   */
  const raw: string[] = [];
  for (const id of ids) {
    const next = MERGED_INTO[id] ?? id;
    if (!next) continue;
    if (!raw.includes(next)) raw.push(next);
  }
  const out: string[] = [];
  /* 同包的子条目在包那一遍按包内顺序放过了；原文里再出现也不能推第二遍 */
  for (const id of raw) {
    const pack = expansionById(id);
    if (pack) {
      out.push(pack.id);
      const pickedSet = new Set(raw.filter((x) => subRuleOwnerOf(x)?.id === pack.id));
      if (pickedSet.size > 0) {
        /* 同包写出来的子条目按包内顺序放（同一个包内钩子顺序不该随勾选先后漂） */
        for (const r of pack.subRules ?? []) if (pickedSet.has(r.id)) out.push(r.id);
      }
      continue;
    }
    if (subRuleOwnerOf(id)) {
      /* 已经跟着包那一遍推出来了（包 id 在原文里、排在前或后都算） */
      if (out.includes(id)) continue;
      out.push(id); // 子条目单独开：就在它原来的位置
      continue;
    }
    if (!out.includes(id)) out.push(id); // 未知 id 原样留在末尾
  }
  return out;
}

/** 旧对局允许单独开启装甲时代，读取时补上新前置。 */
export function restoreArmorPrerequisite(ids: string[]): string[] {
  const armor = ids.indexOf('armor-era7');
  if (armor < 0 || ids.includes('pack-contemporary')) return ids;
  return [...ids.slice(0, armor), 'pack-contemporary', ...ids.slice(armor)];
}

/** 这个 id 是不是旧写法（给"要不要回存存档"这类判断用） */
export function isLegacyExpansionId(id: string): boolean {
  return MERGED_INTO[id] !== undefined;
}

export function expansionById(id: string): Expansion | undefined {
  const canon = MERGED_INTO[id] ?? id;
  return EXPANSIONS.find((e) => e.id === canon);
}

/**
 * 子条目查询（2026-12-20 R2 / A 步）：一个 `Expansion.subRules` 里的条目和包**同形状**，
 * 它的 `id` 可以直接写进 `state.config.expansionIds`（只开这一条）。
 *
 * `subRuleOwnerOf(id)`：这个 id 是哪个包的子条目（不是子条目返回 `null`）。
 * `subRulesOf(id)`：这个包（id 或包对象）带的子条目；没有/不是子条目返回空数组。
 */
export function subRuleOwnerOf(id: string): Expansion | null {
  const canon = MERGED_INTO[id] ?? id;
  for (const e of EXPANSIONS) {
    if (e.subRules?.some((r) => r.id === canon)) return e;
  }
  return null;
}

/** 这个包带的子条目（传包 id 或包对象；没有返回空数组） */
export function subRulesOf(idOrPack: string | Expansion): readonly Expansion[] {
  const e = typeof idOrPack === 'string' ? expansionById(idOrPack) : idOrPack;
  return e?.subRules ?? [];
}

/** 这个 id 是包 id 还是子条目 id（都不是返回 null） */
export function ruleKindOf(id: string): 'pack' | 'sub' | null {
  if (expansionById(id)) return 'pack';
  if (subRuleOwnerOf(id)) return 'sub';
  return null;
}

/** 这个 id 认不认识（包 id 或包的子条目 id；旧别名过表后再认）。 */
export function isKnownRuleId(id: string): boolean {
  return ruleKindOf(id) !== null;
}

/**
 * 这条规则现在开没开（2026-12-20 R2 / B 步）：`id` 可以是包 id 或子条目 id。
 * 包 id 开 → 它的所有子条目都算开；子条目 id 写进 `expansionIds` → 也只算它开。
 * 给「按扩展 id 做判断」的代码用（如 RL 特征、UI）。
 */
export function ruleOn(state: GameState, id: string): boolean {
  const canon = MERGED_INTO[id] ?? id;
  return activeExpansions(state).some((e) => e.id === canon);
}

/**
 * 同上的「纯 id 数组」版（没有 GameState 的场景：规则书、脚本、面板）。
 * 口径与 `ruleOn(state, id)` 一致：包本体开 → 只有包本体算开；子条目要写出来才算开（2026-12-24）。
 */
export function ruleOnIds(ids: readonly string[], id: string): boolean {
  const canon = MERGED_INTO[id] ?? id;
  if (enabledExpansionIds(ids).has(canon)) return true;
  return enabledSubRuleIds(ids).has(canon);
}

/**
 * 名字查询（包 id 或子条目 id 都行）：`expansionById` 只认包 id，
 * 子条目（如 `war-economy`）要用这个才拿得到中文名。查不到原样返回 id。
 */
export function expansionNameOf(id: string): string {
  const e = expansionById(id);
  if (e) return e.name;
  const canon = MERGED_INTO[id] ?? id;
  const sub = subRuleOwnerOf(canon)?.subRules?.find((r) => r.id === canon);
  return sub?.name ?? id;
}

/**
 * 这两个包互斥吗。
 *
 * **双向判**：`conflicts` 只在一边写，两边都要认。逐对查表比维护一份"冲突对"
 * 表省事，也不会出现"同一对关系在一个方向生效、另一个方向不生效"。
 */
export function expansionsClash(a: string, b: string): boolean {
  if (a === b) return false;
  const ca = expansionById(a);
  const cb = expansionById(b);
  if (!ca || !cb) return false;
  return (ca.conflicts ?? []).includes(cb.id) || (cb.conflicts ?? []).includes(ca.id);
}

/**
 * 这个包**在面板上**要显示的冲突名单（对称化之后的结果）。
 *
 * 只写在一侧的关系，两个包的卡片都得看得见——不然玩家会在"被冲突"的那张卡上
 * 什么都看不到，勾下去才被拒。
 */
export function conflictIdsOf(id: string): string[] {
  const e = expansionById(id);
  if (!e) return [];
  const out = new Set((e.conflicts ?? []).map((x) => MERGED_INTO[x] ?? x));
  for (const other of EXPANSIONS) {
    if ((other.conflicts ?? []).some((x) => (MERGED_INTO[x] ?? x) === e.id)) out.add(other.id);
  }
  out.delete(e.id);
  return [...out];
}

/** 已经选中的这些包里，有哪些和 `id` 冲突（面板拒绝勾选时要指名道姓） */
export function conflictsWith(ids: readonly string[], id: string): string[] {
  /* 2026-12-20 R2 / C 步：先解出这一局实际开了哪些（「包 + 只勾几条」时包本身不生效）再判冲突 */
  return resolveExpansionSelection(ids).filter((x) => expansionsClash(x, id));
}

/**
 * 开局面板与规则书里能出现的那部分扩展（`hidden` 的不在其中）。
 *
 * 只影响"玩家选不选得到"，不影响 `expansionById` / `activeExpansions`：
 * 存档里已经写着这个 id 的对局照样按它的规则跑。想彻底拿掉，
 * 得连带删掉依赖它的规则——见 `Expansion.hidden` 的注释。
 */
export function availableExpansions(): Expansion[] {
  return EXPANSIONS.filter((e) => !isExpansionHidden(e));
}

/**
 * 上一次算出来的结果。
 *
 * 这个函数在热路径上：算一格步耗、算一次射程、算一次护甲都要问一遍
 * "这一局开了哪些扩展"。地形高差接进来之后，寻路每走一步都要问一次，
 * 每次都重建 Set + 数组就变成"每次走路都分配内存"。
 *
 * 结果只取决于 config.expansionIds 的内容（扩展表是常量），
 * 所以按内容记住上一次就够了——对局中途不会换扩展，命中率接近 100%。
 * 返回值是共享的只读数组：调用方只许遍历，不许改。
 */
let lastIdsKey: string | null = null;
let lastActive: Expansion[] = [];
/**
 * 上一次命中时的那份**配置原文**（过别名表，**没**过 `resolveExpansionSelection`）。
 *
 * 上面那条"按内容记"的缓存已经存在，但它每次都要先建一个数组再 `join('|')`
 * 才能比对——命中率 100% 的路径上，两笔分配照样要付。实测 32×32、一百个兵的一次
 * AI 决策里这个函数被调几万次，光这两笔临时分配就占掉决策耗时的六分之一。
 *
 * 所以先做一次**逐位比对**：没变就直接返回，一个对象都不建。
 * 不能只比数组引用——扩展列表是允许原地 push 的（开局面板、测试里都这么干），
 * 只认引用会把"刚 push 进来的那个包"永远关在门外。
 * 2026-12-20 R2 / C 步：比对的是 `raw`（配置原文）而不是解析后的 `selected`——
 * 否则「tactics + 2 条子条目」解析成 2 条子条目后，长度和原文对不上，逐位比对永远不中。
 */
let lastCanon: string[] = [];

/** 按配置里勾选的顺序取出启用的扩展（顺序固定，保证确定性） */
export function activeExpansions(state: GameState): Expansion[] {
  const raw = state.config.expansionIds;
  if (raw.length === lastCanon.length) {
    let same = true;
    for (let i = 0; i < raw.length; i += 1) {
      const id = raw[i]!;
      if ((MERGED_INTO[id] ?? id) !== lastCanon[i]) {
        same = false;
        break;
      }
    }
    if (same) return lastActive;
  }
  // 先过别名表：老存档里写的是合并前的 id，不迁移的话这里会一个包都取不到，
  // 表现就是"读档之后所有扩展规则突然都不生效了"
  /*
   * 2026-12-24：`resolveExpansionSelection` 把「包 id」和「子条目 id」当成两件独立的事
   * （包开只带包本体，子条目要写出来才开），再走 enabledExpansionIds 判前置/冲突。
   */
  const selected = resolveExpansionSelection(raw);
  const key = selected.join('|');
  lastCanon = raw.map((id) => MERGED_INTO[id] ?? id);
  if (key === lastIdsKey) {
    return lastActive;
  }
  // 命中 false：selected 变了，下面重建 lastActive（lastCanon 已经指向新的原文写法）
  const out: Expansion[] = [];
  const on = enabledExpansionIds(selected);
  for (const id of selected) {
    if (!on.has(id)) continue;
    const e = expansionById(id);
    if (e) {
      /* 包 id 出现＝包本体（它自己的兵种/钩子/规则），不自动带出子条目（2026-12-24 用户定） */
      out.push(e);
      continue;
    }
    /* 子条目（2026-12-20 R2 / A 步）：它和包同形状，直接当一条规则进数组 */
    const sub = subRuleOwnerOf(id)?.subRules?.find((r) => r.id === id);
    if (sub) out.push(sub);
  }
  lastIdsKey = key;
  lastActive = out;
  return out;
}

/**
 * 把"勾了什么"过滤成"真正生效了什么"。
 *
 * 两条关系在这里合流：
 *   · `requires`：前置没满足 → 整包不进场；
 *   · `conflicts`：两个互斥的包同时出现 → **留下先出现的那个**。
 *
 * 前置关系可能成链（A 要 B、B 要 C），所以跑到不动点：每轮剔掉前置没满足的，
 * 直到没有可剔的。写成一次遍历会在 "C 被剔掉" 和 "B 要 C" 之间随机出结果——
 * 取决于数组顺序，那是不可接受的。
 *
 * 冲突也放进同一个循环，因为两者会互相牵动：A 和 B 冲突、C 要 A，
 * 剔掉 A 之后 C 也得跟着走。循环只会删不会加，所以一定收敛。
 */
export function enabledExpansionIds(ids: readonly string[]): Set<string> {
  // 同样是先迁移再判前置：`requires` 里写的都是新 id，
  // 老配置带着旧 id 进来时若不迁移，"前置没满足"会把整个包剔掉
  /*
   * 2026-12-24：`resolveExpansionSelection` 把「包 id」和「子条目 id」当成两件独立的事——
   * 包本体在 + 写出来的那几条子条目，不在同一个包里的子条目一个都不带。
   */
  const order = resolveExpansionSelection(ids).filter((id) => !!expansionById(id) || !!subRuleOwnerOf(id));
  /* 不认识的 id 不算生效（和改前一致：面板/存档里可能带着本机没有的规则，规则层不认） */
  const pos = new Map(order.map((id, i) => [id, i]));
  const on = new Set(order);
  for (;;) {
    let changed = false;
    for (const id of Array.from(on)) {
      /* 子条目的前置看它所属的包（子条目自己一般不带 requires） */
      const need = expansionById(id)?.requires ?? subRuleOwnerOf(id)?.requires ?? [];
      if (need.every((r) => on.has(r))) continue;
      on.delete(id);
      changed = true;
    }
    /*
     * 冲突：按**配置里的先后**保留先出现的那个。
     *
     * 为什么是"先出现的赢"而不是"更重要的赢"：这里没有"更重要"这种信息，
     * 而玩家的心理预期就是"我先勾的那个留下"。面板上想开另一个会先被拒绝，
     * 所以这条只对老存档 / 联机快照这类"配置里本来就有一对"的情况生效。
     */
    for (const id of order) {
      if (!on.has(id)) continue;
      const mine = pos.get(id) ?? 0;
      for (const other of order) {
        if (other === id || !on.has(other)) continue;
        if ((pos.get(other) ?? 0) > mine) continue; // 后面那个先让路，等它自己轮回来处理
        if (!expansionsClash(id, other)) continue;
        on.delete(id);
        changed = true;
        break;
      }
    }
    if (!changed) return on;
  }
}

/**
 * 只取「子条目」的开关集合：这份扩展 id 里，哪些**子条目**算开。
 *
 * 2026-12-24 改语义：**包 id 本身不带任何子条目**，要开哪几条子条目就把它们的 id 写出来
 * （`['containment', 'halving']` 这种「包 + 子条目」写法）；只写子条目 id 也一样。
 * 给「包带子条目的资源/地貌/时代」这类查询用。
 */
export function enabledSubRuleIds(ids: readonly string[]): Set<string> {
  const out = new Set<string>();
  for (const id of enabledExpansionIds(ids)) {
    if (!expansionById(id) && subRuleOwnerOf(id)) out.add(id);
  }
  return out;
}

/**
 * 这一局能升到第几时代。
 *
 * 三件事在这里合流：
 *   · `BASE_MAX_ERA`（5）——不开任何包时的天花板；
 *   · 扩展的 `unlockEra`——「现代战争」把它抬到 6；
 *   · `ERAS.length`——表本身有多长，扩展写超了也不许越过它
 *     （否则 `eraDef` 会 clamp 到最后一行，升级就成了"花一千金买同一座城"）。
 *
 * 传 id 而不是 state，是因为**开局那一刻还没有 state**：`setup.ts` 要先用
 * 这个数决定城市从几级起手，那时候只有 config.expansionIds。
 *
 * 走 `enabledExpansionIds`（而不是直接遍历 ids）是为了尊重 `requires`：
 * 前置没满足的包不生效，它那一格时代也不该生效。
 */
export function eraCeilingFor(ids: readonly string[]): number {
  const on = enabledExpansionIds(ids);
  let max = BASE_MAX_ERA;
  for (const id of on) {
    const unlock = expansionById(id)?.unlockEra;
    if (typeof unlock === 'number' && unlock > max) max = unlock;
  }
  return Math.min(max, ERAS.length);
}

/** 同上的 state 版：对局中途到处都要问，参数少一个是一个 */
export function eraCeilingOf(state: GameState): number {
  return eraCeilingFor(state.config.expansionIds);
}

/**
 * 能把时代上限往上抬、但这一局**没开**的那些包的名字。
 *
 * 只为了写一句话：玩家在第五时代点升级被拒，看到的若是"已经是最高时代"，
 * 他会以为游戏到此为止；写成"没开「现代战争」，科技线到机械化封顶"，
 * 他才知道还有一层可以打开。文案要能指出路，不能只报告死路。
 */
export function lockedEraPacks(ids: readonly string[]): string[] {
  const on = enabledExpansionIds(ids);
  return EXPANSIONS.filter((e) => typeof e.unlockEra === 'number' && !on.has(e.id)).map(
    (e) => e.name,
  );
}

/** 建局、开局面板和关卡卡片共用。包级前置与单个兵种的 requiresPack 都要满足。 */
export function expansionUnitsFor(expansionIds: string[]): Record<string, UnitTypeDef> {
  /*
   * 2026-12-24：先解出「这一局实际开哪些」（包本体 + 写出来的子条目），
   * 再按 enabledExpansionIds 判前置。包开只收包自己的兵；子条目要写出来才收。
   */
  const selected = resolveExpansionSelection(expansionIds);
  const live = enabledExpansionIds(selected);
  const out: Record<string, UnitTypeDef> = {};
  const addUnits = (e: Expansion | undefined): void => {
    for (const u of e?.units ?? []) {
      if (u.requiresPack && !live.has(u.requiresPack)) continue;
      out[u.id] = { ...u };
    }
  };
  for (const id of selected) {
    if (!live.has(id)) continue;
    const p = expansionById(id);
    if (p) {
      addUnits(p);
      continue;
    }
    addUnits(subRuleOwnerOf(id)?.subRules?.find((r) => r.id === id));
  }
  return out;
}

/**
 * 这个兵种来自哪个扩展包（原版兵种返回 null）。
 *
 * 兵种从 49 个涨到 118 个之后，"这兵哪来的"变成了常问的问题：
 * 同一个面板里会同时出现原版、时代包和奇想包，光看名字看不出来。
 * 兵种包自己声明了 units，这里反查一遍就够了，不用再维护第二张表。
 */
export function unitSourceOf(id: string): string | null {
  for (const e of EXPANSIONS) {
    if (e.units?.some((u) => u.id === id)) return e.name;
    /* 2026-12-20 R2 / C 步：子条目（`Expansion.subRules`）也可能带兵种 */
    for (const r of e.subRules ?? []) {
      if (r.units?.some((u) => u.id === id)) return r.name;
    }
  }
  return null;
}

/**
 * 同上的 id 版。
 *
 * 名字是给人看的，id 是给筛选用的：面板上要按包分组/筛选，
 * 拿名字当 key 会在改文案的那天悄悄坏掉（而名字本来是随时会改的）。
 * 原版兵种返回 null。
 */
export function unitSourceIdOf(id: string): string | null {
  for (const e of EXPANSIONS) {
    if (e.units?.some((u) => u.id === id)) return e.id;
    /* 2026-12-20 R2 / C 步：子条目带的兵属于它所属的包（反查到包 id） */
    for (const r of e.subRules ?? []) {
      if (r.units?.some((u) => u.id === id)) return e.id;
    }
  }
  return null;
}

/* ---------------------------------------------------------------------------
 * 扩展资源的名字，模块加载时就登记。
 *
 * 以前只在 `createMatch` 里按本局启用的扩展注册（`setup.ts` 那一段）。
 * 可规则书生成、开局设置、兵种编辑器都没有一局游戏，联机加入和读档又只恢复
 * state、根本不走 createMatch——这些路径查不到资源定义，界面上就会出现
 * 「spirit-stone」这种原始 id 而不是「灵石」。
 *
 * 名字是**数据**，不是"这一局流通什么"，所以应当跟着扩展声明一起加载。
 * 这里只填兜底表，不动 `RESOURCES` 的长度和顺序（RL 特征按它开槽）。
 * --------------------------------------------------------------------------- */
for (const e of EXPANSIONS) {
  for (const r of e.resources ?? []) registerResourceName(r);
}

/*
 * 地形归属标签（2026-12-20，R1 / A 步）：`resolveTerrainId` 的警告要说出
 * 「这个地形属于哪个包」，以前在 `terrain-defs.ts` 里写死「太空 / 海战 / 修真」
 * 三目。现在由这里把查询注入进去：扩展 id → 中文包名（`space-age` → 太空时代）。
 */
setTerrainOwnerLabel((owner) => expansionById(owner)?.name ?? owner);
