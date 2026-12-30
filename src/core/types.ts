/**
 * 全局类型定义。
 *
 * 设计原则：GameState 必须是可以 JSON.stringify 的纯数据，
 * 不含函数、DOM 引用、时间戳等不可序列化内容。
 * 这样存档、回放、联机、AI 都能直接复用同一份结构。
 */

/**
 * 席位。
 *
 * 一局最多四家，各自为战（不做组队）。人数由 `MatchConfig.playerCount` 决定，
 * 用的是这个顺序的前几个：2 人 = A/B，3 人 = A/B/C，4 人 = A/B/C/D。
 *
 * 为什么序号而不是队伍色：席位同时是**行动顺序**、配色索引、联机座位和存档键，
 * 四个身份共用一套编号，加一种玩法就不用再对齐四个表。
 * 取颜色名（红/蓝/绿/黄）在 ui 层做，规则层只管 A/B/C/D。
 */
export type PlayerId = string;
/**
 * 这一局**按什么规则结算胜负**（2026-12-18 胜负条件重构 第 1 步）。
 *
 * 以前 `checkWinner` 里每个模式各占一个早退（`godMode` / `holdWinner` / `examId`…），
 * 加一个模式多一个 if。现在由 `config` 推导出这一个枚举，`checkWinner` 只认它。
 *
 *   · `standard` 普通战役（2 人 / ≥3 人）：占光敌对城市 **或** 清光敌对单位
 *   · `goals`    关卡 / 教程 / 无双：只按关卡 `goals`
 *   · `manual`   上帝 / 肉鸽守城 / 远征 / 考试：`checkWinner` 返回 null，外部结算
 */
export type MatchOutcome = 'standard' | 'goals' | 'manual';
/**
 * 席位状态（2026-12-19 预留，用户定）：这一席**在不在回合流转里**。
 *
 *   · `'active'`   正常：进回合流转，轮到它就自己行动；参与「还剩几家」的胜负统计。
 *                   （不写 `state` 就是它——所有老数据和普通对局都是这个）
 *   · `'passive'`  不进回合流转：`nextSeat` 跳过它、不参与「还剩几家」的胜负统计。
 *                   肉鸽 2.0 的「中立单位」（站在场上、有兵、能被攻击）就是它。
 *   · `'dormant'`  **中间态**（2026-12-19 预留，现在没人用）：平时按 `passive` 对待
 *                   （不轮、不算胜负）；**一旦这一席有单位挨打，整个席位转 `active`**
 *                   （之后正常轮、正常参与胜负）。「冬眠/装睡：被打醒」。
 *
 * 预留这三态是为了以后做「冬眠的第三方」「平时不动、惹了才打」这类关卡——
 * 规则层已经按它判（见 `seatStateOf` / `isPassiveSeat` 和 `hurtUnit` 的激活）。
 */
export type SeatState = 'active' | 'passive' | 'dormant';
/** 关卡/手绘地图里「额外的」席位：A/B 用地图自带城位，C~F 要单独给 */
export type ExtraSeat = 'C' | 'D' | 'E' | 'F';
/** 一局坐几家：2~4 可以随机生成，5~6 必须由关卡/手绘地图给城位 */
export type SeatCount = 2 | 3 | 4 | 5 | 6;
/**
 * 一个**席位**：这一局里"一家"的全部资料。
 *
 * 2026-12-18（席位与回合流转重构 第 1 步）起，席位是**数据**而不是固定编号：
 *   · `id`        这一席的编号（一局内唯一）
 *   · `controller` 谁在操作它：`'human'`（某个玩家）或 `'ai'`（某个版本的电脑）。
 *                 AI 版本本身由 `config.aiLevel` 决定（basic / tactic / advanced）
 *   · `priority`  一个回合里的行动优先级：**数字大的先动**；相同再比 `id`
 *   · `team`      属于哪个队伍：同队不能互相攻击（缺省 = 各自一队）
 *   · `color`     阵营颜色：可以指定，不写就是灰
 *   · `first`     这一席是不是先手（老字段，见 `NextSeat` 的兼容）
 *
 * 现在（第 1 步）它只是把「已经写死的 6 个位置」原样表达出来，行为一个字不变；
 * 第 2 步才会让 `nextSeat` 真按 `priority` 走、让 `addSeat` 中途加人。
 */
export interface Seat {
  id: PlayerId;
  controller: SeatController;
  priority: number;
  team: string;
  color?: string;
  /** 开局先手（缺省 false）。同一回合里它排在第一个行动 */
  first?: boolean;
  /**
   * 席位状态（2026-12-19 预留，用户定）：`'active' | 'passive' | 'dormant'`。
   * 不写 = `'active'`（正常占回合）。见 `SeatState` 的说明。
   *
   * 2026-12-18 第 4 步原来是一个 `passive?: boolean` 布尔：肉鸽 2.0 的中立单位
   * 用它「不占回合」（原 `hidden` 的替代品）。现在换成这个三态枚举——
   * `'passive'` 就是原来的 `passive: true`，另外预留了一个 `'dormant'`（被打醒）。
   */
  state?: SeatState;
  /**
   * 席位的扩展沙盒（2026-12-20）：键带自己的命名空间，核心只存不读。
   * 收容物认领席位时写 `containment:seat = true`（记忆修改光环靠它跳过收容物阵营）。
   */
  custom?: Record<string, unknown>;
}

/**
 * 谁在操作这一席。
 *
 * 2026-12-18（用户定）：不是"真人/电脑"两个词就完事——要能选**哪个玩家**、
 * 或**哪个版本的 AI**，因为多人联机会用到这里。
 *
 *   · `{ kind: 'human', playerId }` —— 某个真人玩家。联机里"座位 + 令牌"就是玩家的身份：
 *     服务端用 token 认座（`server/rooms.mjs` 的 `authorizedSeat`），没有账号/uid。
 *     这里存 `playerId`：单机可以用 'local'（本地玩家）；联机用那一席的座位号或
 *     玩家标识。**注意：绝不把明文 token 放进存档**——GameState 可导出/可回放，
 *     存进去等于把座位送人。
 *   · `{ kind: 'ai', engine?, level? }` —— 某个版本的电脑。`engine` 是内核
 *     （'v1' 手写引擎 / 'v3' 目标驱动，见 `engineForAi`）；`level` 是档位
 *     （'basic' / 'tactic' / 'advanced'，见 `aiLevelOf`）。两项都不写就用全局默认。
 */
export type SeatController =
  | { kind: 'human'; playerId: string }
  | { kind: 'ai'; engine?: 'v1' | 'v3'; level?: AiLevel };

/** 老代码/老数据里存的是 `'human' | 'ai'` 两个词：读进来时按它转成新形状 */
export function normalizeController(c: unknown): SeatController {
  if (c === 'ai') return { kind: 'ai' };
  if (c === 'human') return { kind: 'human', playerId: 'local' };
  if (c && typeof c === 'object') {
    const o = c as Record<string, unknown>;
    if (o.kind === 'ai') return { kind: 'ai', ...(typeof o.engine === 'string' ? { engine: o.engine as 'v1' | 'v3' } : {}), ...(typeof o.level === 'string' ? { level: o.level as AiLevel } : {}) };
    if (o.kind === 'human') return { kind: 'human', playerId: typeof o.playerId === 'string' ? o.playerId : 'local' };
  }
  return { kind: 'human', playerId: 'local' };
}

export interface SeatInit {
  id?: PlayerId;
  controller?: SeatController | 'human' | 'ai';
  priority?: number;
  team?: string;
  color?: string;
  first?: boolean;
  /** 可选：这一席的显示名（不写 = 沿用 `玩家<id>`） */
  name?: string;
  /** 可选：给新席位就地建一座城（不写 = 只加一个空席，无城无兵）。`era` 是这座城自己的时代 */
  city?: { x: number; y: number; era?: number };
  /** 可选：这座城的时代（不写 = 走关卡的 `cityEra` / 开局时代） */
  cityEra?: number;
  /** 可选：新席位登场时摆的兵（和关卡 `deploy` 同一种写法；不写 = 没有兵） */
  units?: Array<{ type: string; x: number; y: number; built?: boolean }>;
  /** 可选：席位状态（不写 = `'active'`；`'passive'` = 不占回合，肉鸽 2.0 的中立） */
  state?: SeatState;
  /** 可选：席位扩展沙盒（同 Seat.custom） */
  custom?: Record<string, unknown>;
}

/**
 * 把"开几个座"（老的 `playerCount` 口径）展开成一张默认席位表。
 *
 * 两人局 / 三人局 / 四人局的老行为一个字不变：`A` 先手、按 `A→B→C→D` 的顺序环转。
 * 这里用**显式 priority** 表达那个老顺序：第一个位置 priority 最高 —— 这样等
 * 第 2 步 `nextSeat` 改成按 priority 排序时，老对局仍然走同一条路。
 */
export function defaultSeats(s: { config: { playerCount?: number } }): Seat[] {
  const n = s.config.playerCount ?? 2;
  const count = Math.max(2, Math.min(PLAYER_ORDER.length, Math.round(n)));
  return PLAYER_ORDER.slice(0, count).map((id, i) => ({
    id,
    controller: { kind: 'human', playerId: 'local' } as SeatController,
    priority: count - i,
    team: id,
    first: i === 0,
  }));
}

/**
 * 这一局用到的席位（**行动顺序**：优先级高的在前；相同再比 id）。
 *
 * 2026-12-18 起：优先用 `s.seats`（席位表）；没有就用「按 config.playerCount 推出的默认席位」。
 * 后者保证所有老调用点（传 `{ config: { playerCount } }` 的草稿/迁移代码）照旧能跑。
 *
 * 放在 types.ts 而不是 rules.ts：扩展层（expansions.ts / city-works.ts）也要按席位遍历——
 * 那些文件在 rules 的上游，从 rules 拿会造成循环依赖。
 */
export function seatsOf(s: { config: { playerCount?: number }; seats?: Seat[] }): PlayerId[] {
  const list = s.seats && s.seats.length > 0 ? s.seats : defaultSeats(s);
  return [...list]
    .sort((a, b) => (b.priority - a.priority) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
    .map((x) => x.id);
}


/**
 * 席位 id 的默认顺序（2026-12-18 第 3.2 步：席位 id 开放）。
 *
 * 以前 `PlayerId` 是 `'A' | 'B' | 'C' | 'D' | 'E' | 'F'`，`PLAYER_ORDER` 是「谁能坐」的唯一名单：
 * 一局最多六家，中途加席超过六家直接抛错。现在 `PlayerId = string`——席位 id 可以是任意字符串，
 * **`PLAYER_ORDER` 只负责「默认表」**（普通对局按人数取前几个、`addSeat` 不写 id 时按顺序找一个空闲的），
 * 不再是「席位只能有这几个」的限制。真正一局有哪些席位看 `s.seats` / `seatsOf(s)`。
 */
export const PLAYER_ORDER: readonly PlayerId[] = ['A', 'B', 'C', 'D', 'E', 'F'] as const;

/**
 * 资源种类。
 *
 * 原版只通行金币，但"钱"从一开始就不该是唯一答案：养兵吃粮、盖楼用材，
 * 这两件事在历史线里比金币更硬。所以资源在类型上是开放的字符串 id，
 * 注册表（名字、颜色）放在 resources.ts，规则层只认 id。
 *
 * 做成 string 而不是 'gold' | 'food' | 'material' 的联合：
 * 扩展和自定义兵种应该能加自己的资源（比如"法力""燃油"），
 * 而每加一种都要改核心类型，等于把扩展性锁死在核心里。
 */
export type ResourceId = string;

/**
 * 地形。
 *
 * 除了"能不能走、加多少防御"，每类地形还带一个**高度值**（「地形高差」扩展给的，
 * 见 core/height-terrain.ts）：高度差决定两件事——射程看得到多远（俯射加成、
 * 仰攻受限），以及爬坡要多花多少移动力。地形清单因此按高度排成一列阶梯：
 *
 *   water 0 → shallow / marsh / valley / lava 1 → plain / forest / city / bridge 2
 *   → hill / dune 3 → plateau 4 → mountain 5 → volcano 6
 *
 * 两种"水"必须分清，这是这个扩展最容易搞混的一处：
 *   · `water`：深水（河、湖、海）。**只有水军能进**，陆军过不去，只能架桥。
 *   · `shallow`：浅流（浅滩、漫水滩）。**陆军能涉水过去**，水军反而进不来——
 *     水太浅，船搁底。它是这个扩展里唯一"能跨过水"的陆路。
 * 所以"横贯全图的大河/海峡"是 water 铺出来的，两岸能徒涉的地方才是 shallow。
 */
/** 扩展/星球带来的地形名（开放集合：定义在各自的包里） */
export type TerrainExtension = string;

export type Terrain =
  | 'plain'
  | 'forest'
  | 'hill'
  | 'water'
  | 'mountain'
  | 'bridge'
  | 'city'
  /** 台地：四周陡、顶上平，比丘陵高一档 */
  | 'plateau'
  /** 谷地：比平原低一档，站在里面看得近、也难被看到 */
  | 'valley'
  /** 沼泽：低洼积水，走得慢但没有掩护 */
  | 'marsh'
  /** 阴影乱流：世界阴面唯一的地貌，每回合撕扯站在上面的单位 */
  | 'shadow'
  /** 沙丘：起伏的沙脊，比平原高一档，视野好、没掩护 */
  | 'dune'
  /*
   * 2026-12-03 步 7：`regolith` / `crater` / `deck` / `wreck` 四条**从这里删掉了**。
   *
   * 它们不再是"核心认识的地形"，定义搬进了太空包
   * （`space/space-age.ts` 的 `terrainDefs`）。核心只留一个开放的类型：
   * 地形名是字符串，具体认不认识看 `terrain-defs.ts` 按来源拼出来的那张表。
   *
   * 这就是"扩展的东西不污染核心"最后一步：以前加一颗星球要改这个联合类型，
   * 现在不用——星球自己定义自己的地形。
   */
  | TerrainExtension;
/*
 * 2026-10-30 删掉的两个地形：`lava`（熔岩）与 `volcano`（火山）。
 *
 * 设计上它们是"火山群"那张地貌的地基，而那张地貌连同熔岩灼烧一起砍掉了——
 * 天气扩展里的「雷暴」已经占住了"回合末挨真伤"这个位置，再留一套熔岩灼烧
 * 只是同一件事的第二种写法。旧存档里如果还有这两格，地图加载时会按平原处理
 * （见 mapgen 的 terrainFromChar 兜底）。
 */

/**
 * 伤害属性。
 *
 * 属性不是"另一套伤害公式"，它只是给这一下贴个标签，让目标的
 * `weak` / `resist` 表能认出"我怕不怕它"。所以不开奇想包时它等于不存在
 * （没有任何内置兵种带 element），开了之后也只影响那几种明确写了弱点的兵。
 *
 * 分八种是为了让"怕火/怕光/怕水"这些说法能落到具体的兵上，
 * 而不是每加一个属性就多一个特判分支。
 */
export type Element = 'fire' | 'water' | 'earth' | 'wind' | 'light' | 'dark' | 'nature' | 'arcane';

export const ELEMENT_NAME: Record<Element, string> = {
  fire: '火',
  water: '水',
  earth: '土',
  wind: '风',
  light: '光',
  dark: '暗',
  nature: '自然',
  arcane: '奥术',
};

/** 行动域：陆军只能走陆地，水军只能走水面 */
export type UnitDomain = 'land' | 'water';

/**
 * 移动层：地面（含水面）、空中或水下。
 *
 * 原版（青铜到现代）没有一个会飞的兵，但**规则层从一开始就得承认"天上还有一层"**：
 * 这件事没法后补——只要规则里假设了"一格一人"，后来再加飞行就得到处改判定
 * （占位、寻路、攻击距离、反击、渲染叠放），改一处漏一处。
 *
 * 所以层是类型上的第一等概念，不是某个兵种包的私货：
 *   · ground（缺省）—— 地面部队与水面舰船
 *   · underwater    —— 水下部队，与水面、空中分别占格
 *   · air           —— 飞行（2026-11-08 之前叫「掠空」），和地面**互不占格**，可以和地面单位叠在同一格
 *
 * 有了它，之后任何扩展想让"投石机抛射"“热气球侦察”进原版，都不用再改规则。
 */
export type UnitLayer = 'ground' | 'air' | 'underwater';

/**
 * 技能的效果类型。
 * 这里定义为 string，是为了让扩展可以自由注册新效果。
 */
export type SkillEffect = string;

export interface SkillDef {
  id: string;
  name: string;
  /** 一句话说明，直接印在按钮上——玩家点之前要能看懂会发生什么 */
  summary: string;
  /**
   * 这个技能要玩家先填一个值（数字或文字）。
   *
   * 为什么放在 `SkillDef` 而不是每条技能自己画界面：界面**由数据决定**才不会
   * 漏——新增一条要输入的法术，只要写这个字段，面板就会自动多出一个输入框；
   * 而引擎那边（`castSkill`）也会在缺输入时直接拒绝，不会带着空值跑到底。
   */
  input?: {
    kind: 'number' | 'text';
    /** 输入框的提示语（"猜他的年龄"） */
    label: string;
    placeholder?: string;
  };
  effect: SkillEffect;
  /**
   * 冷却：用完之后要等几个自己的回合。1 表示下回合就能再用。
   *
   * 只有**没写 `charges`** 的技能才看它。两种模型二选一，别混着写：
   * 冷却管的是"多久能用一次"，充能管的是"一共攒着几次、每次多久回一发"。
   */
  cooldown?: number;
  /**
   * 充能上限：写了它就表示这个技能不吃冷却，而是**攒发数**。
   *
   * 为什么要有第二种：隐匿这种技能"每两回合能用一次"和"能存三次、
   * 需要的时候连开两回合"是两种完全不同的玩法。前者逼你按节拍用，
   * 后者让你等一个值得用的时机——后者才是刺客该有的手感。
   */
  charges?: number;
  /** 每几回合回一发（`charges` 的配套，缺省 2） */
  regen?: number;
  /** 作用半径；不写表示只影响自己 */
  radius?: number;
  /** 数值参数（回复比例、伤害系数、移动加成），含义由 effect 决定 */
  power?: number;
  /*
   * 2026-12-04：`armorUp` / `magicResUp` / `atkUp` / `hpUp` / `magicAtkUp`
   * 这五个字段**已经从类型里删掉了**。
   *
   * 它们原本只有两条技能在用（圣旗、圣剑觉醒），长在这里等于让核心替奇想包
   * 记着"护甲增益""魔法攻击提升"这些概念——和状态系统那一轮要消灭的是同一个病。
   * 现在搬进 `custom.fx`：引擎只透传、不解释，怎么读是扩展自己的事。
   * 老存档里那五个值由迁移器读档时搬过去（`save-migrate.ts` 的 `moveSkillFx`）。
   */
  /** 如果为 true，允许一回合放多次，由技能自己决定终止逻辑 */
  multiCast?: boolean;
  /** 如果没就绪，界面上显示的提示文本（不写默认显示"就绪"） */
  notReadyReason?: string;
  /**
   * 这条技能「别忘了放」——就绪时会被顶到侧栏最前面。
   *
   * 为什么需要它：一回合要放几十个技能之后，"没选中任何单位"那一页把每个兵
   * 的每条技能都铺出来，玩家根本读不完，于是**真正重要的那条也被淹在里面**。
   * 这个字段只回答一个问题："这条技能漏掉一回合，代价是不是永久的？"
   *
   * 该标的（漏了就再也补不回来的）：
   *   · 招魂——只能复活**本轮**倒下的友军，过期作废；
   *   · 圣剑觉醒——永久成长，早一回合就多一回合的属性；
   *   · 陨卵——卵要两回合才孵，早放早出兵；
   *   · 圣旗——两回合一次的团队光环，空着就是全队白亏。
   *
   * 不该标的（用了才赚、不用也不亏的）：投斧、再生、隐匿、裂殖这种——
   * 它们是"什么时候用"的战术选择，提醒反而会逼玩家每回合都去点一遍。
   *
   * 只影响界面排序与"要不要露出来"，**不改任何规则**：没标它的技能照样能放，
   * 只是不在"待放"那一页占位置（选中那个兵就都还在）。
   */
  mustCast?: boolean;
  /**
   * 技能的目标类型：
   * - 不填 或 'none'：对自己或自动索敌释放
   * - 'point' / 'direction'：需要玩家点地图选点或选方向
   */
  targeting?: 'none' | 'point' | 'direction';

  /**
   * 这一下撤不回来（传送阵的「挪移」）。
   *
   * 界面的撤回是**整步快照回滚**：撤一下，这一步花掉的资源、打出的伤害、
   * 涨的修为全都会退回去。对绝大多数动作这是好事——它就是"本回合还没做实"
   * 的草稿。但传送阵的代价是"失败也照扣灵石、这一回合不能再传"，撤一下就
   * 全退回来了，惩罚等于不存在。
   *
   * 所以给技能留一个数据开关：写了它的技能，一旦**真的施放出去**
   * （灵石不足那种"根本没放成"不算），界面就把撤回栈清空——这一步做实了，
   * 本回合之前攒的走子也一并封存。之后继续走子照旧可撤，只是撤不回这道坎。
   */
  irreversible?: boolean;

  /**
   * 技能的自定义数据。引擎**不读取**，只透传。
   *
   * 为什么放在这里而不是给 `SkillDef` 开一堆具体字段：技能的效果千差万别，
   * 引擎只需要认识 `effect / cooldown / charges / radius / power` 这一小撮
   * 通用参数；剩下的"这个技能是不是魂法""它是不是消耗寿元""它是不是
   * 只有某流派能放"——都是**扩展自己**的约定。开着一个个具名字段，
   * 等于让核心为每一个扩展都破一次口子。
   *
   * 修真包的约定（写在这里是因为跨文件引用）：
   *   · `custom.soulBound === true` 表示「魂法」——修士化作灵体时，
   *     学习来的这条技能**不被清除**（天赋技能随兵种自动恢复，
   *     不受此标记影响）。
   *
   * 和 `Unit.custom` 一个道理：只存不读、只透传不解释，
   * 让扩展在自己的技能声明里自行判定。
   */
  custom?: Record<string, unknown>;
}

export interface BuiltBridge {
  source: 'built';
  id: string;
  type: string;
  hp: number;
  maxHp: number;
  armor: number;
}

export type BridgeFacility =
  | { source: 'map' }
  | BuiltBridge
  | { source: 'unit'; unitId: string }
  | { source: 'memory' };

export interface Tile {
  terrain: Terrain;
  /** 完工后的桥面覆盖在格子的真实地形上。memory 只用于玩家视图。 */
  bridge?: BridgeFacility;
  /** 属于哪座城市；非城市格为 null */
  cityId: string | null;
  /**
   * 扩展专用的格子沙盒。核心**不读、不写、不解释**，只负责让它跟着存档走。
   *
   * 和 `Unit.custom` 一个道理：格子上的"环境"是扩展的事（灵气浓度、污染、
   * 视野残留……），核心要是为每一种都开一个具名字段，就等于替所有扩展
   * 各破一次口子。约定是**键带自己的命名空间**（修真包写 `custom.qi`），
   * 免两个扩展撞同一个 key。
   *
   * 缺省 `undefined` 不等于 0——扩展可以自己定义"没有记录时按地形取默认值"，
   * 这也是老存档不需要迁移的原因。
   */
  custom?: Record<string, unknown>;
}

export type UnitCategory = 'combat' | 'economy' | 'builder' | 'building';

/* ---------------------------------------------------------------------------
 * 载具特性（carry）：一个兵种能把别的兵种装进自己身上
 *
 * 这套类型只描述**数据**，判定逻辑在 core/carry.ts，一行都不写在规则里。
 * 分成 hold（货舱）与 deck（甲板）两个槽位，是因为它们的存法不一样：
 *   · 货舱里的兵从 state.units 摘走，只剩一条记录，途中不能打仗；
 *   · 甲板上的飞机仍然是一架单位，随时能起飞出击。
 * 把两者塞进同一个 `capacity` 数字，实际是把"怎么存"这件事留给规则层猜。
 * ------------------------------------------------------------------------- */

/**
 * 载具：谁可以进来、最多几个。
 *
 * 两个槽位独立存在——两栖攻击舰同时有货舱和甲板，渡船只填 hold，
 * 航母只填 deck。只填一个的载具占绝大多数。
 */
export interface CarrySpec {
  /**
   * 货舱：能运地面部队。
   *
   * ── 2026-12-02 语义改动 ─────────────────────────────────────────────
   *
   * 原来是"**这条船能装几个单位**"。现在改成分两层：
   *
   *   · `hold.max`  = **一个货箱里装几个单位**
   *   · `carry.pods` = **这条船能装几个货箱**（没写就是 1）
   *
   * 为什么改：装卸统一成"单位进容器 → 容器移动 → 单位出容器"之后，
   * "船"只是"收容位"的一种，货箱才是真正的运输单位。所以容量天然是两层。
   *
   * **对既有载具的影响**：它们都只写了 `hold.max`（没写 `pods`），
   * 所以总容量从 `hold.max` 变成 `hold.max × 1` = **完全不变**。
   */
  hold?: CarryHold;
  /**
   * 能装几个**货箱**。缺省 1。
   *
   * 只有"仓到仓"的东西才需要写它（空间站舱口这类），普通船一条货箱就够：
   * 因为一条船的货箱就是"这一趟运的人"。
   */
  pods?: number;
  /**
   * 甲板：停战机。
   *
   * 甲板和货舱**不是一回事**：舱里的东西从棋盘上消失，甲板上的飞机还在
   * （只是存成记录，每回合能起飞）。所以 2026-12-02 那轮"全部货箱化"
   * **没有动甲板**（用户："航母那个我们先不管"）。
   */
  deck?: CarryDeck;
}

export interface CarryHold {
  /** 舱位上限（≥1 才有意义；0 等于没有货舱） */
  max: number;
  /** 谁能进来。缺省＝地面、非建筑、非空中（见 carry.DEFAULT_HOLD_ALLOW） */
  allow?: CarryAllow;
}

export interface CarryDeck {
  /** 机位上限 */
  max: number;
  /**
   * 起飞/回收时允许落脚的半径（格）。
   *
   * 航母大、两栖舰小；直升机可以垂直起降，固定翼要跑道——
   * 这条只给"最远能放到几个格之外"，具体能不能起由甲板作业方说了算。
   */
  launchRange: number;
  /**
   * 谁能落上来。**缺省＝不表态**，交给甲板作业方（空军扩展的 `canBoard`）判断：
   * 飞机能不能上舰要看跑道、垂直起降、重量，那是空军的知识，不该写死在船的数值里。
   * 写明 allow 时两边都要放行（数据是上限，作业方还要过自己那一关）。
   */
  allow?: CarryAllow;
}

/**
 * 谁能被装：条件之间是"与"，写几个就同时满足几个。
 *
 * 全都不写 = 不设限（但 hold 仍然会套用 DEFAULT_HOLD_ALLOW 的兜底）。
 * 这是**白名单式**表达：先按 types/categories/domains/layers 圈池子，
 * 再用 except 抠掉特例。想表达"除了船和建筑之外都能上"，
 * 不用列一份长长的黑名单，靠 domains/categories 两条就够。
 */
export interface CarryAllow {
  /** 白名单：具体兵种 id。写了就只认这些 */
  types?: string[];
  /** 按类别（战斗/经济/建造/建筑） */
  categories?: UnitCategory[];
  /** 按域（陆上/水上） */
  domains?: UnitDomain[];
  /** 按层（地面/空中） */
  layers?: UnitLayer[];
  /** 黑名单：从上面的池子里再抠掉这些 id */
  except?: string[];
}

/**
 * 产兵能力：一座建筑把"造兵"这件事的参数化表达。
 *
 * 四个字段都可以不写，不写就是"和以前一样"：
 *   · `units`      不写 = 不设白名单（能造什么仍由时代与城市供给决定）
 *   · `everyTurns` 不写 = 1（当回合成型）
 *   · `costScale`  不写 = 1（原价）
 *   · `pop`        不写 = 0（建筑不占编制，这是本作一直以来的口径）
 *
 * 只写 `produce: {}` 也有意义：它的意思是"这是一座产兵点"，
 * 这正是老字段 `barracks: true` 的全部含义。
 */
export interface ProduceSpec {
  /** 能生产的兵种 id 白名单。不写 = 不设限 */
  units?: string[];
  /** 生产间隔：每几回合能出一个（默认 1 = 当回合） */
  everyTurns?: number;
  /** 造价倍率（默认 1）。0.9 = 便宜一成，1.2 = 加价两成 */
  costScale?: number;
  /** 这座营占用几格编制（默认 0） */
  pop?: number;
}

/**
 * 一条「邻里要求」：附近要有某个地形或某个单位。
 *
 * 选址（`adjacent`）和产地条件（`produceNear`）共用它，判据只有一处
 * （rules 里的 adjacentHit / nearSpecsSatisfied），所以"炉子一半压在山脊上"
 * 不会在建造和产兵两边算出两个答案。
 */
export interface NearSpec {
  /** 邻里要有其中之一地形 */
  terrain?: Terrain[];
  /** 邻里要有其中之一兵种/建筑（写 id） */
  unit?: string[];
  /**
   * 至少命中几个才算满足，默认 1。
   *
   * 数的是**不同的目标**不是格数：2×2 的炉子四邻会重复看到同一块灵田，
   * 按格数会数成两块，玩家就会遇到"我明明只有一块灵田，怎么就能造了"。
   * 青木剑的"相邻森林 **或** 2 块灵田"就是靠它在两条 spec 上分别写 1 和 2。
   */
  count?: number;
}

/**
 * 一种物品的定义（起，见 `core/items.ts` 文件头）。
 *
 * **定义跟着扩展走**：`Expansion.items` 里声明（核心本体的写 `owner: 'core'`）。
 * 注册表是全量的（存档、旧档迁移要能查到），"这一局能不能拿到"才看启用了哪些扩展。
 *
 * 口径（用户 2026-12-20 拍板）：
 *   · `activate`：`'passive'` = 进背包就生效；`'active'` = 要点一下才生效；
 *   · `visible`：`'always'` = 一直可见；`'never'` = 永不可见；`'whenActive'` = 激活时可见；
 *   · 效果不写函数：物品的机制挂在**能力**上（`ItemDef.ability` 指过去的能力的 `hooks`），
 *     物品定义只留数据（`grantsAbility` 已删除）；
 *   · 双形态（现在只有法器用）：`unitForm`——放出来是单位（`'unit'`）还是掉地上（`'drop'`）。
 */
export interface ItemDef {
  id: string;
  name: string;
  /** 一句话说明（面板、规则书共用） */
  summary: string;
  /** 哪个扩展的（`'core'` 或扩展 id） */
  owner: string;
  /** 占哪种槽（槽位按类型，不是物理格子）。见 `SlotDef` 与 `UnitTypeDef.slots`。 */
  slot: string;
  /** 进背包就生效，还是要点一下才生效 */
  activate: 'passive' | 'active';
  /** 对手视图：一直可见 / 永不可见 / 激活时可见 */
  visible: 'always' | 'never' | 'whenActive';
  /**
   * 双形态（可选，现在只有法器填）：这一件在地上/单位上其实是哪个兵种单位。
   *
   * `onRelease` 的口径（2026-12-20 用户）：`'drop'` = 放出来就掉在脚边一个单位（法器）；
   * 以后有"能自己动的"再填 `'unit'`。核心把**在场上的单位当作地上的一件物品**看待：
   * 修士走到它旁边/贴上就能「拾取」（`floorItemsAt` 会把它列出来），捡起来 = 删掉单位、
   * 在背包里变成 `ItemDef`；放出来 = 在修士旁边生成那个单位。
   */
  unitForm?: { type: string; onRelease: 'unit' | 'drop' };
  /**
   * **这件物品是「哪条能力」的载体**。
   *
   * 物品的机制挂在**这条能力**上（`AbilityDef.hooks` 的 `onUse` / `canUse` /
   * `onEquip` / `onUnequip`），物品定义本身不写函数。
   *
   * 两种写法：
   *   · 普通物品（药瓶 / 糖 / 法棍 / 面具）：物品**自己**就是这条能力的「载体」——
   *     写 `ability: '能力 id'`；**物品生效中时**核心会把这条能力算进单位的
   *     能力表（`abilitiesOf` 并入，见 `items.ts` 的 `itemAbilityDefOf`）；
   *   · 特殊物品（比如「法棍」按用户原话的模型）：也可以把物品的**触发能力**写在
   *     `ability` 上，由它在 `onEquip` 里把「真正生效的能力」赋予单位
   *     （`unit.extraAbilities`）+ `onUnequip` 去掉。
   *
   * 不写 `ability` = 这件物品没挂能力（数值型 / 纯数据物品）。
   */
  ability?: string;
  /** 用一次后消失（`left` 用完 = 移出背包） */
  consume?: boolean;
  /**
   * 携带者被杀死时这件东西怎么处理：
   *   · `'drop'`（缺省）= 掉在死者格子，变成地上的掉落物（`state.drops` 里 `item:<id>`）；
   *   · `'destroy'`     = 直接销毁（什么都不留）；
   *   · `'unit'`        = 变成可移动单位站在死者格子/旁边（用 `unitForm.type` 那个兵种）。
   * 老写法 `boolean` 仍兼容：`false` = `'destroy'`，`true` = `'drop'`。
   */
  onDropOnDeath?: boolean | 'drop' | 'destroy' | 'unit';
  /**
   * 玩家主动「放下」这件东西时怎么处理：
   *   · 不写 / `'drop'`（缺省）= 掉到脚下 `state.drops`（`item:<id>`），之后还能捡回来；
   *   · `'destroy'`             = **直接销毁、什么都不留**——按钮写「销毁」。
   *
   * 为什么要这一档：装甲模块拆下来退 50% 金币，如果「放下」还能掉到地上再捡回来
   * 装上去，就是「装—拆—放—捡—装」的印钞机。模块物品因此定为「放下即销毁」：
   * 钱是退的，东西没了，循环断了。
   */
  onDrop?: 'drop' | 'destroy';
  /**
   * **物品级的扩展沙盒**——和 `UnitTypeDef.traits` / `TerrainDef.traits`
   * 同一个约定：核心**不读、不写、不解释**，只负责透传；键名必须带命名空间。
   *
   * 第一个用户：收容包的「同一只收容物的多种形态」——物品写
   * `traits: { 'containment:anomaly': 'xxx' }`，和同属那一只的兵种/地形归成一条
   * （螺旋路扫描"未进场"时按它判"这只收容物在不在场"）。
   */
  traits?: Record<string, unknown>;
  /**
   * **测试物品**：不算真内容——规则照常认它（`itemTableFor` 查得到），
   * 但界面（上帝模式物品增删等）不列它。和 `TerrainDef.hidden` / `Expansion.hidden` 同一个写法。
   */
  hidden?: boolean;
  /**
   * 数值修正：带着就加这些（装备 / 装甲 / 法器用）。
   *
   * 全是指"加多少"：`atk/atkPct/armor/armorPct/maxHp/maxHpPct/range/vision`。
   * 规则层按 `itemModsOf(s, u)` 把它叠到面板与实际结算上（两边同一个函数）。
   */
  mods?: {
    atk?: number; atkPct?: number; armor?: number; armorPct?: number;
    maxHp?: number; maxHpPct?: number; range?: number; vision?: number;
  };
  /**
   * 同类分组（缺省 = `slot`）：**同类只生效一件**——`group` 相同的物品里，
   * 只取 `rank` 最高的那一件生效（远征武器的 group 也等于 `gear`，区分靠它）。
   */
  group?: string;
  /** 同类里谁更强（大者胜；缺省 0） */
  rank?: number;
  /**
   * 现在能不能用（可选；返回字符串 = 不能，字符串是给玩家看的理由）。
   *
   * 丹药的「满血 / 满灵力」这类"现在用不上"的判定走它，
   * 面板置灰和规则拒绝共用同一份（原来在修真包的 `pillUseProblem`）。
   */
  useProblem?: (s: GameState, u: Unit, inst: ItemInstance) => string | null;
  /**
   * 用一下会发生什么（`activate: 'active'` 的物品被点「激活」时调用）。
   *
   * 返回一句战报（提示语）；返回 `null` = **这一下不该用**（满血、满灵力…），
   * 调用方不扣次数、不移出背包。返回值原样进战报，不写也行。
   *
   * 定义跟着扩展走（`Expansion.items`），函数不会进存档——存档里只存 `ItemInstance`
   * （id/uid/slot/left/on），读档后从定义表找回这个函数。和 `SlotDef.cap` 同一个写法。
   *
   * ⚠️ 钩子只应改「这一件的效果」，别在这里扣/删物品本身（那是规则层的活）。
   */
  onUse?: (s: GameState, u: Unit, inst: ItemInstance) => string | null;
  /**
   * 用一下**不占行动**（缺省 `false` = 占一次非移动动作，和 `USE_DEVICE` 同口径）。
   *
   * 万能药瓶做成不占行动——用完还能动、还能打。
   * 只影响 `useItemAction` 里 `unit.acted = true` 那一行（`consume` 的扣次/移除不变）。
   */
  noActionCost?: boolean;
}

/**
 * 单位背包里的一件物品（`Unit.items` 的一项）。
 *
 * 只记"是哪件、占哪种槽、还剩几次、是否生效中"——**派生出来的数值不存**。
 */
export interface ItemInstance {
  /** ItemDef.id */
  id: string;
  /** 这一件的唯一号（`state.nextItemSeq` 发，和 marks 一个套路） */
  uid: string;
  /** 占哪种槽（放进去那一刻由 ItemDef.slot 定） */
  slot: string;
  /** 还剩几次（消耗品用；不填 = 不限） */
  left?: number;
  /** 是否"生效中"（`active` 物品点了才 true；`passive` 恒视为生效） */
  on?: boolean;
  /** 扩展沙盒（和 `Unit.custom` 同理：只存不读、键带命名空间）。
   *  2026-12-25：现实稳定锚「单兵现实稳定锚」物品用它记自己的信息深度
   *  （`custom['reality-anchor:depth']`），和母体升级后的深度一致。 */
  custom?: Record<string, unknown>;
}

/**
 * 一种槽位类型对某个单位的上限（`Expansion.slots` 的一项）。
 *
 * 装甲的 5 类槽位写在兵种自己的 `UnitTypeDef.slots` 上，不在这里声明；
 * 这里给"按单位算"的槽位用（比如修真的丹药上限 = 3 + ⌊境界 ÷ 2⌋）。
 */
export interface SlotDef {
  /** 槽位类型名（`'pill'`、`'sea'`、`'book'`…） */
  slot: string;
  /** 上限：数字或按单位现算的函数（0 = 没有这种槽） */
  cap: number | ((u: Unit, s: GameState) => number);
}

export interface UnitTypeDef {
  id: string;
  /** 复用另一兵种的棋盘模型，战斗数值仍以本兵种为准。 */
  artId?: string;
  /**
   * 棋盘美术缩放倍率（默认 1；只影响美术大小与命中框，**不改任何规则/数值**）。
   *
   * 2026-12-15 用户（4-4 头目「船督」）：「头目的美术借用要不要改一下尺寸，就是变大一圈，
   * 这样能突出一些。」→ 关卡独有头目可以设置 artScale（例如 1.25）把借用来的模型放大一圈。
   * 在 `angled-board.ts` 里乘到 `opts.scale`（并把 `fitToCell` 同比放大，俯视视角也跟着变大）。
   */
  artScale?: number;
  name: string;
  /** 棋盘上显示的单字图标 */
  short: string;
  /** 需要城市达到哪个时代才能生产 */
  era: number;
  /**
   * 这个兵种只属于某个席位（肉鸽的卡牌强化版，2026-11-19）。
   *
   * 兵种表是双方共用的：不标归属的话，Boss 有城时它的 AI 会在同一张表里
   * 挑到玩家的 `spearman~L3`，造出强化版敌人——用户实机看到过。
   */
  rogueOwner?: string;
  /** 战斗单位 / 经济单位 / 建筑 */
  category: UnitCategory;
  /**
   * 金币造价。
   *
   * 原版只花金币，所以这个字段永远是"总价"。开了多资源的扩展之后，
   * 总价会被拆成"一部分金币 + 一部分粮食/建材"（见 costRes），
   * 这里的数字仍然代表**改造之前**的原价——扩展要按原价折算，
   * 而不是拿了折后价再折一次。
   */
  cost: number;
  /**
   * 金币之外的造价（粮食、建材……）。
   *
   * 缺省表示"只要金币"。写成旁边一个表而不是把 cost 改成对象，
   * 是因为全项目有一百多处读 `def.cost`——改成对象等于把每一处都改成
   * "要么是数要么是表"，那种代码没人想在半夜维护。
   */
  costRes?: Partial<Record<ResourceId, number>>;
  /**
   * 每回合的行动点上限（E）。和血量一样是**兵种自身属性**：有的兵行动能力强，
   * 一回合能干的事就多，这是它的优势。
   *
   * 缺省不写，走 action-points 里的分档（骑兵/车 120、远程 110、其余 100、
   * 建筑 0）。想单独调某个兵就写这个字段——兵种编辑器也能改。
   */
  ap?: number;
  /** 移动力；0 表示不可移动（建筑） */
  move: number;
  atk: number;
  /** 护甲：伤害 = 攻击 - 护甲，直接相减，没有系数 */
  armor: number;
  maxHp: number;
  /** 攻击射程（格，曼哈顿距离） */
  range: number;
  /**
   * 溅射半径：主目标周围的敌人也吃一份伤害。
   * 火器时代的炮就是这么干活的——打的是"一片"，不是"一个"。
   */
  splash?: number;
  /**
   * 每回合攻击次数。
   * 原版里大于 1 的（如机枪队）表示一回合可以发起多次独立攻击。
   * 每次攻击独立结算（可以选择不同目标，也会独立触发反击）。
   */
  burst?: number;
  /** 视野半径 */
  vision: number;
  // blocksVision 字段已删除（2026-12-29 兵种机制能力化 · 试点 A）：
  // 「挡视野」改由能力 `blocks-vision`（`hooks.blocksVision`）表达，
  // 判据统一走 `block-vision-hook.ts` 的 `blocksVisionOf` / `hasFlag(def, 'blocksVision')`。
  // 视线遮挡怎么算见 `src/core/sight.ts`。
  /** 固定每回合收入 */
  income?: number;
  /**
   * 按所在地形给出的每回合收入。
   * 有这张表的经济单位必须"站对地方"才赚钱——农民在平原富、牧民在丘陵富。
   */
  incomeByTerrain?: Partial<Record<Terrain, number>>;
  /**
   * 固定每回合产出（金币之外的资源也走这里）。
   *
   * 和 income 的关系：income 是"金币"的简写，两个字段同时写会相加。
   * 留着 income 不合并，是因为原版两百多个兵种条目全写的是 income，
   * 改字段名除了制造 diff 之外没有任何收益。
   */
  yield?: Partial<Record<ResourceId, number>>;
  /**
   * **这个单位每回合自己变强多少金**（扩展包用）。
   *
   * ── 为什么是一个"金"，不是"攻+几/血+几" ────────────────
   *
   * AI 只需要回答一个问题："**留着它，每手白赚多少**"。
   * 至于它是靠练级、觉醒、还是孵化变强，**AI 不需要知道**——
   * 那是那个扩展包自己的事，由它把这个数算好填进来。
   *
   * 所以这个字段是**接口，不是规则**：核心只负责把它加进
   * "每手能涨多少价值"，怎么算由扩展包决定。
   *
   * ── 例子 ────────────────────────────────────────────────
   *
   *   · "圣剑觉醒：永久成长，早一回合多一回合属性" →
   *     如果每手多 3 攻、1 攻折 2 金，就填 6；
   *   · "陨卵：两回合孵出" → 孵化完成后才值钱，孵化期间填 0；
   *   · 原版所有兵种**不填**（= 0，它们不成长）。
   *
   * ── 为什么不叫 `growth` ─────────────────────────────────
   *
   * 叫 `goldGrowth` 是为了让读代码的人一眼看出**单位是金**，
   * 而不是"每手涨几点攻击"——后者会让核心又去读 atk。
   */
  goldGrowth?: number;
  /**
   * 按地形产出的资源表——**同一个单位在不同地块上产不同的东西**。
   *
   * 这是多资源玩法的主轴：一个采集者站平原打粮、站森林砍木头（建材）、
   * 站丘陵采石（也是建材）。一种兵，三种产出，位置本身就是选择。
   */
  yieldByTerrain?: Partial<Record<Terrain, Partial<Record<ResourceId, number>>>>;
  // autoAttack 字段已删除（2026-12-29 兵种机制能力化 · 试点 B）：
  // 「反应射击」改由能力 `reaction-shot`（`hooks.reactionShot`）表达，
  // 规则/AI/界面统一用 `hasFlag(def, 'reactionShot')` 查。
  /**
   * 这个单位能建造哪些建筑（建筑 id 列表）。
   * 建筑不再凭空出现在地图上，必须由建造单位走过去盖。
   */
  builds?: string[];
  /** 这些建造或生产项目可借用己方现有城市的时代。仍须列在原建造或生产名单内。 */
  cityEraUnlocks?: string[];
  /** 特殊能力 id 列表，见 abilities.ts */
  abilities?: string[];
  /**
   * 这个兵**只有在本局也开了另一个扩展时才存在**。
   *
   * 和 `Expansion.requires` 的分工：那个管"整包要不要进场"（前置包），
   * 这个管"包里某一件要不要进场"。圣剑勇者与邪龙王就属于后者——
   * 它们在奇想·英雄里，但少了「信息化」那一套兵种体系，它们既没有对手也没有参照，
   * 放进来只会变成两个孤零零的六百金大件。
   *
   * 收录发生在 `createMatch` 合并兵种表那一刻：条件不满足，这个 id
   * 根本不进 `state.unitTypes`，于是产线、选卡池、AI 报价全都自然看不到它。
   */
  requiresPack?: string;
  /**
   * 直线形溅射：只波及从自己指向主目标那条直线上的敌人。
   *
   * 普通溅射是"主目标周围一圈"，适合炮；直线溅射是"一条线穿过去"，
   * 适合剑气、光束这类东西。同一时代里两者并存，玩家才会真的去挑"打一片还是打一列"。
   */
  splashLine?: boolean;
  /**
   * 孵化：这个"卵"待几回合之后变成另一个兵种（魔龙卵）。
   *
   * 2026-12-30 能力化（奇想 6c）：「是不是孵化」由能力 `hatch`（`hooks.hatch`）表达，
   * 这里的 `hatch` 只当**数值参数**（变成谁、几回合）——统一用 `hasFlag(def, 'hatch')` 判断。
   * 倒计时仍按**自己的回合开始**数（和充能型技能同一把尺子）。
   */
  hatch?: { into: string; turns: number };
  // domain 字段已删除（2026-12-29 兵种机制能力化 · 剩余字段第 5 项）：
  // 「水域行动」改由能力 `naval-surface` / `naval-underwater` 表达，
  // 统一走 `core/naval.ts` 的 `isNaval(def)`（水面或水下）。`CarryAllow.domains` 仍用 UnitDomain。
  /**
   * 移动层。缺省 ground。
   *
   * air 的单位与地面**互不占格**：它可以停在敌人头顶，敌人也可以从它脚下走过。
   * 这条是核心规则（不是扩展），因为"占不占格"会渗进寻路、产兵位、攻城判定。
   */
  layer?: UnitLayer;
  /**
   * 飞行：可以掠过水面（并且能停在水上），森林丘陵按 1 步算。
   *
   * 和 layer 分开：飞行说的是"怎么走"，layer 说的是"在哪一层"。
   * 一只鹰是"会飞 + 在空中"，一架滑翔机也是；而热气球可能只是"在空中"却不飞得快。
   */
  flight?: boolean;
  /**
   * 生物：这条单位是"活人/活物"还是"东西"。
   *
   * 多资源规则靠它区分"吃粮"还是"耗材"：活人要吃饭，船和投石机要修。
   * 缺省不写，由规则层按三条线索推：建筑、机械、水上单位都算非生物。
   */
  bio?: boolean;
  // bridges 字段已删除（2026-12-29 兵种机制能力化 · 剩余字段第 4 项）：
  // 「架桥」改由能力 `bridge`（`hooks.bridge`）表达，统一走 bridges.ts 的 `isBridgeDef(def)`；
  // 桥面地形清单仍留在 `buildOn`。
  /**
   * 产兵能力：这座建筑能像城市一样出兵——**产什么、多快、多贵，全由这里说了算**。
   *
   * 以前它只是一个 `barracks: true` 的布尔开关，于是所有兵营长得一模一样：
   * 能造的东西完全由"时代 + 城市供给"决定，出一个兵永远当回合成型、
   * 永远原价。想加一座"只出轻步兵、但便宜"的前哨营，只能去规则里加 if。
   * 现在这些差异都是数据（读法见 core/produce.ts）。
   *
   * 它和 `carry` 是同一种思路：**能力写在兵种自己身上，规则层只读不猜**。
   */
  produce?: ProduceSpec;
  /**
   * 建造点数：这座建筑要投进去多少"工"才立得起来。
   *
   * 不写在回合上，是因为"回合"没法体现工兵差异：同样一座箭塔，奴隶要三回合、
   * 建筑队一回合就能交付——差的是**每回合能投多少点**（见 buildPower），
   * 而不是"这座塔规定要几回合"。
   *
   * 缺省不写时按造价派生（见 rules.buildCostOf）：贵的东西自然更难修。
   * 想要"便宜但特别费工"的建筑（比如桥），显式写一个比派生值小的数就行。
   */
  buildCost?: number;
  /**
   * 建造能力：这个单位每回合能往工地上投多少建造点数。
   *
   * 只对带 `builds` 的单位有意义，缺省 8。同一座塔：
   *   建造 16 点 → 奴隶（8）两回合、劳工（18）一回合。
   * 所以"换个更强的工兵"在棋盘上是有回报的，而不是只换个图标。
   */
  buildPower?: number;
  /* ── 「装甲时代」的素体字段（全可选，见 core/armor.ts） ─────────────── */
  /** 这是一台装甲素体（模块只能装在它身上） */
  armorFrame?: boolean;
  /** 插槽容量，按类型计数；没写的类型 = 0 个 */
  /** 插槽容量，按类型计数；没写的类型 = 0 个。除装甲 6 槽（主/副/甲/背/统/外）外，其它类型（如藏经阁的 `book` 书架）也能写 */
  slots?: { main?: number; sub?: number; plate?: number; pack?: number; system?: number; device?: number; [k: string]: number | undefined };
  /** 素体自身的基础耗能（不含模块） */
  draw?: number;
  /** 底盘：只影响装配白名单与显示；`hover` 的素体另外带 layer:'air' */
  chassis?: 'tracked' | 'walker' | 'hover' | 'quad';
  /** 素体的「撞击」：一件武器都没装时的唯一攻击手段 */
  ramAtk?: number;
  /** 供电：这座建筑给己方装甲提供多少点额度（派生指标，不存库存） */
  armorPower?: number;
  /**
   * 占地边长（格）。缺省 1 = 一格；**任意正整数**（2026-12-20 用户定：原只允许 1|2）。
   *
   * 大于 1 的单位以**左上角为锚点**，占 n×n 格：n² 格一起挡路、一起挨打、
   * 一起没有（拆掉只删一条记录）；移动时 n×n 整体挪，步耗取新覆盖 n² 格
   * 各自地形步耗的平均值向上取整（见 rules.ts 的 searchMovement）。
   */
  footprint?: number;

  /**
   * 可驻军：友军站在这一格上时额外获得护甲与视野（见 CONFIG.garrisonArmor）。
   *
   * 兵本来就能站自家建筑（见 reachableTiles 的说明），这个字段回答的是
   * "站上去有什么用"——没有它，"进驻"只是一个说法。
   */
  garrison?: boolean;
  /**
   * 障碍：这一格"过不去"，连友军也不能停在上面。
   *
   * 默认**所有建筑都能站人**——塔有梯子、军营有营门、磨坊有屋檐，
   * 一座建筑占掉一格却永远空着，只会让布阵时莫名其妙地缺一个洞。
   * 只有墙、栅栏、拒马、铁丝网这一类是例外：它们的全部作用就是"这一格不存在"，
   *
   * 所以这里是反向标注（标"过不去"而不是标"能站"）：
   * 新加一座建筑时默认是可站的，想让它挡路才要显式写一行。
   */
  obstacle?: boolean;
  /**
   * 地形要求：只能建在这些地形上。缺省表示"任何可通行地形"。
   * 军营要平地或丘陵，桥要水面。
   */
  buildOn?: Terrain[];
  /**
   * 这个建筑能从多远的地方修。缺省用 CONFIG.buildRange（2 格）。
   *
   * 只有"盖在离岸好几格的水面上"的东西需要它：海上钻井平台的价值就在深水，
   * 而站在岸上的建筑队按 2 格的默认射程根本够不到——那不是平衡，是够不着。
   * 放宽的是**距离**，不是选址条件：地形、占位、敌方领土那几条照旧一条不少。
   *
   * **`-1` = 覆盖整张图**（2026-12-02，用户定）。现在只有空间站核心舱用：
   * 它是个不动的"工人"，要在本站任意一块甲板上盖东西——而那几块甲板
   * 可能隔着好几格。用 `-1` 而不是"写一个很大的数"：写得再大也有边界，
   * 而"整站"这件事和站有多大无关（站可以扩到 9×9，也可以只有 5×5）。
   */
  buildRange?: number;
  /**
   * 建造**不占回合**：造完还能接着造、接着走。
   *
   * 2026-12-02 为空间站核心舱加的。它是"不动的工人"——`move: 0`，
   * 本来就无处可去，用一回合换一座舱段等于把整个站的建造速度砍一半；
   * 而扩建甲板那个技能本来就能一回合连铺好几格，两者手感必须一致。
   *
   * 普通工程队不要写它：一回合修三座塔会把"工兵是稀缺资源"这件事抹掉。
   */
  buildsFree?: boolean;
  /**
   * 载具：这个兵种自己就是一个容器（渡船、运输舰、运输机、航母、两栖舰……）。
   *
   * **"能装谁、装几个"是兵种自己的属性**，不是规则层按类型猜的：
   * 以前这里只有一个 `transport` 布尔 + `capacity` 数字，规则层再硬写
   * "水军不能上船、建筑不能上船"，航母的机位另存在一张表里——
   * 三处各说一部分，加一种载具就要改三处。现在统一收在这一个字段里，
   * 规则层只按数据判定，UI/AI/规则书都读同一份（见 core/carry.ts）。
   *
   * 两个槽位互相独立，可以只填一个，也可以都填：
   *   · `hold` 货舱——陆军装进来之后从棋盘上摘掉，随船走，途中不能作战；
   *   · `deck` 甲板——战机停驻在这里，仍然是一架能起飞作战的单位。
   * 两栖攻击舰就是"货舱 4 + 甲板 2"，渡船只填 `hold`，航母只填 `deck`。
   */
  carry?: CarrySpec;
  /**
   * 选址的「邻里」要求：占地的每一格**连同它自己的四邻**一起看，
   * 出现其中之一就算满足（所以建在山头上的炉子也算"挨着山"）。
   *
   * 两组之间是**或**：同时写 terrain 和 unit，就是"挨着这种地形，或者挨着这种单位"。
   * 炼丹炉那种"山边或灵田边都行"就是这么表达的。
   *
   * 为什么把脚下也算进来：2×2 的建筑可能一半压在山脊上、一半落在平地，
   * 只扫外圈会漏掉"山其实就在自己身下"；而玩家看到的是"我这房子明明靠着山"。
   *
   * 判据只在 rules.buildSiteError 一处，界面高亮和 AI 选址都读它，不要各写一份。
   */
  adjacent?: NearSpec;

  /*
   * ── 魔法 / 元素：**不在这里了**（2026-12-05，3-1）────────────────
   *
   * 魔攻、魔抗、属性、弱点、抗性这五个数以前是这一组具名字段。
   * 根因不是"数据放错了地方"，是**当时没给扩展留口子**——
   * 只有奇想包会填的东西，只能往核心的兵种类型上塞。
   *
   * 现在的做法：
   *   · 数据存在 `traits['fantasy-core:xxx']`（扩展沙盒）；
   *   · 奇想包用 `Expansion.unitStats` **声明**自己贡献这五个键；
   *   · 核心只问"这个兵的 `magicAtk` 是多少"，**不认识魔法是什么**
   *     （`src/core/unit-stats.ts`）。
   *
   * 以后再要"每个兵一个数"，走 `unitStats`，**别再往这里加字段**。
   */
  // hero 字段已删除（2026-12-30 兵种机制能力化 · 奇想第 1 项）：
  // 「英雄」改由能力 `hero`（`hooks.hero`）表达，统一用 `hasFlag(def, 'hero')` 查；
  // 解锁金数值仍留在 `def.unlockCost`（能力参数），由能力的 valueLabel 现算。
  /** 首次招募的解锁费（只在挂了「英雄」能力上有意义） */
  unlockCost?: number;
  /**
   * 弹药：每局最多能攻击几次。用完还能打，只是魔法段归零、射程掉到 1。
   *
   * 给炼金术士这种"东西有限"的单位准备的——它的强不在于打得狠，
   * 而在于前几发能改变战场形状。
   */
  ammo?: number;
  /**
   * 只能被召唤，不能从产线生产。
   *
   * 召唤物不进 AI 的采购名单。
   */
  summonedOnly?: boolean;
  /**
   * 只能由**产兵建筑**造出来，城市产线不列它。
   *
   * 城市是"不设限的产兵点"：除建筑和召唤物之外的一切它都能造。所以要让
   * 某类兵只能出自某座营（船坞的船、炼器炉的法器），必须有一个显式开关——
   * 光靠"把 id 写进那座营的 produce.units"是不够的，城市根本不看白名单。
   *
   * 顺带的效果：它也不该进选卡池（选了也造不出来，见 draft.draftCandidates）。
   */
  campOnly?: boolean;
  /**
   * 老存档兼容用的"退役兵种"：定义还在，但**任何人都造不出来**。
   *
   * 2026-11-11 整合建造单位时加的。原来每个时代有两个建造单位（本体线一个、
   * 时代军备包一个），功能重叠、军备线的施工力还统一是默认的 8。删掉之后
   * 老存档里那些单位会变成"未知类型"（名字都没有），所以定义留着，
   * 只把入口关掉：
   *   · 城市产兵表、选卡池、手册一律不列；
   *   · 已经站在盘上的照常显示、照常移动和攻击；
   *   · `builds` 清空——它已经不代表任何建造路线了。
   */
  legacy?: boolean;
  /**
   * 法器：修士炼出来的器物，不是活人。
   *
   * 它身上有两条**所有法器共有**的规则（见 cultivation/artifacts.ts），
   * 靠这个标记统一开，而不是让每个法器各写一遍能力：
   *   · 神识外移动力减半、神识内按修士护甲加甲（「器灵」）；
   *   · 贴着己方修士就缓慢回血（「温养」）。
   *
   * 用标记而不是"带某条能力"来判：这两条是**身份**，不是可选机制。
   * 漏写能力就是"这件法器坏了"，而漏写标记只会让它当场被测试逮住
   * （cultivation.test 里有一条"每件法器都带这两条能力"）。
   */
  artifact?: boolean;
  /**
   * 产地要求：造这个单位时，**产兵点**附近必须有其中之一。
   *
   * 写法与建筑选址的 `adjacent` 同构（占地的每一格连同它的四邻一起看），
   * 差别只在语义：`adjacent` 管"在哪能盖这座建筑"，这里管"在哪能造出这个单位"。
   * 于是炼器炉挨着森林就能出木器、挨着山就能出石印，同一座炉子因为站位不同
   * 有不同的产品线——这是设计上的重点，不是副作用。
   *
   * 两种形态：
   *   · 单个 spec：满足它就行（`{ terrain: ['forest'] }`）；
   *   · **数组**：任意一条满足即可，用来表达"或"。青木剑要的
   *     "相邻森林 **或** 2 块灵田"就是两条并列的 spec。
   *
   * `count` 是"至少几个"（默认 1）：数的是**命中的不同目标**，
   * 不是格数——2×2 的炉子四邻会重复看到同一块灵田，按格数会数成两个。
   *
   * 只对产兵建筑生效。城市不判这条（城市没有"附近有森林"这种说法，
   * 需要限定的单位请同时写 campOnly）。
   *
   * 更复杂的条件（境界、资源、周围要站某个人……）走扩展钩子
   * `ExpansionHooks.produceBlocked`，不要往这里塞规则。
   */
  produceNear?: NearSpec | NearSpec[];
  /**
   * 召唤：每 `every` 个自己的回合，在相邻空格召唤一个单位，最多 `max` 个。
   *
   * `random` 给了就是每次从里面随机抽一个（元素召唤师），
   * 否则固定召 `type`。随机也必须走种子，否则回放会对不上。
   */
  summon?: { type?: string; random?: string[]; every: number; max: number };
  /** 每回合自损多少生命。给土墙、召唤物这类"临时存在"用。 */
  decays?: number;
  /*
   * `cycle`（能切哪几种属性，至尊法师的「转属性」）**不在这里了**（2026-12-05）。
   *
   * 它也是魔法概念，走 `Expansion.unitStats` 的 `cycle` 键，读 `cycleOfDef(def)`。
   * （顺带更正一条老注释：它并**没有**"被手动技能取代"——
   *  `packs.ts` 里那条 `effect: 'cycle'` 的技能就是读它干活的。）
   */
  /**
   * 阵亡时分裂成两只这个兵种（史莱姆）。配「分裂」能力用。
   *
   * 「裂殖」技能也读它，只是裂成四只（牢大 → 大史莱姆）：
   * 两处都是"裂成这个兵种"，差别只在数量和触发方式，所以共用一个字段。
   */
  splitInto?: string;
  /**
   * 主动合体成这个兵种（大史莱姆 → 史莱姆牢大）。配「聚合」技能用。
   *
   * 和 splitInto 是同一对概念的正反两面：一个往下裂、一个往上并。
   * 都写在兵的自己身上，是因为规则层不该知道"史莱姆"这个名字。
   */
  mergeInto?: string;
  /**
   * 英雄技能。每回合开始时冷却 −1，冷却到 0 就能用一次。
   *
   * 做成技能而不是被动，是因为英雄的强度如果全靠"自动发生"，
   * 玩家的操作空间就只剩"把兵放到哪"——英雄和一个数值高一点的兵没区别。
   * 每回合一次的主动选择，才让"什么时候开、开在谁身上"成为一个决策。
   */
  skills?: SkillDef[];

  /**
   * 单兵 AI 的自主分，0~1。**0（或不写）= 完全听全局 AI，行为和现在一模一样。**
   *
   * 它的意思不是"这个兵更聪明"，而是"这个兵自己那套判断打几折被当真"：
   *   · 0    = 扩展说什么都不算，全听全局（默认，所有既有兵种都是这个值）；
   *   · 0.5  = 扩展提的动作分打对折，只在全局没有更好选择时才被选中；
   *   · 1    = 扩展提的分原样参与竞争，全局只在它没意见时补位。
   *
   * 写这个字段必须同时写 `aiProfile`——分数是数据，"怎么想"是代码，
   * 后者由扩展在 `Expansion.unitAi` 里注册（见 core/unit-ai.ts）。
   *
   * 只该给"本来就该有主角行为"的兵用（关卡 boss、剧情单位）。
   * 普通兵种开自主会各自为战，而协同恰好是这套全局 AI 的看家本领。
   */
  aiAutonomy?: number;

  /**
   * 单兵 AI 的行为表名字，指向某个扩展注册的 `UnitAiProfile.id`。
   *
   * 名字在、注册表里查不到时：按"没有自主行为"处理，并打一次警告
   * （静默降级是这套代码里最难查的一类 bug，参考关卡 `spawn` 落空那次）。
   */
  aiProfile?: string;

  /**
   * 收容物的**独立席位声明**：这个兵种生成时去认领哪个席位。
   *
   * 以前是一张手写的兵种 id 名单（收容包的 `CONTAINMENT_TEAMS`），加一只收容物要记得去名单里
   * 补一行；现在改成兵种自己声明：`onUnitSpawned` 只读这个字段，读到就 `adoptContainmentSeat`
   * 开席（同种同席 = 同队不互打，别的席位 = 敌人）。
   *   · `key`：席位 id（缺省 = `@<兵种 id>`，例如 `@statue`）。同一种收容物的多个兵种
   *     要**同席**时（鸡人和卵）写同一个 `key`；
   *   · `name`：席位的显示名（开席时定一次；不写 = 兵种名）。
   *
   * 没有收容物单位（只有物品 / 地形 / 能力）的收容物就不写它——它本来就不需要席位。
   */
  seat?: { key?: string; name?: string };

  /**
   * **兵种级的扩展沙盒**。核心**不读、不写、不解释**，只负责透传。
   *
   * ── 这是干什么的 ──────────────────────────────────────────────
   *
   * 有些扩展要给兵种挂一个"每个兵都有、但核心完全用不上"的属性：
   * 暗蚀伤害、暗影领域半径、灵气上限、水下速度……核心一个都不认识，
   * 可它们确实属于**兵种定义**（同一兵种所有个体一样，且不随局面变）。
   *
   * 以前各扩展各搞一张 `Record<兵种 id, 数值>` 的表（黑暗动乱自己就有三张：
   * 暗蚀 / 暗影半径 / 衰败）。那样有两个毛病：
   *   · 查一个兵的三个属性要翻三张表，改一个兵要改三处；
   *   · 数据写在兵种定义之外，看 `dark-turmoil-packs.ts` 里 `SHADE_DEF`
   *     根本不知道它暗蚀多少。
   *
   * 所以给一个通用袋子：**属性写在兵种定义自己身上**，扩展读自己的命名空间。
   *
   * ── 键名必须带命名空间 ────────────────────────────────────────
   *
   * 和 `Unit.custom` / `Tile.custom` 同一个约定：**键带自己的命名空间**，
   * 免得两个扩展撞同一个 key。例：
   *
   *   traits: { 'dark-turmoil:erosion': 4, 'dark-turmoil:shadow': 2 }
   *   traits: { 'cultivation:qiMax': 100 }
   *
   * ── 什么时候用这个袋子，什么时候用表 ──────────────────────────
   *
   * **用 `traits`**（属性写在兵种上）：
   *   · 这个数值**每个兵种都可能有**（哪怕现在只有一个扩展在用）；
   *   · 它和兵种的其他定义（血量、攻击、射程）**放一起更好读**；
   *   · 扩展数量会增长，不希望每加一个就多一张散落各处的表。
   *
   * **用扩展自己的表**（`Record<兵种 id, 数值>`）：
   *   · 只有**极少数兵**有这个属性，大部分兵是"没有"或"默认值"——
   *     塞进 `traits` 会让每个兵种定义都多一行空对象，反而更难读；
   *   · 或者这张表是**派生的**（由别的属性算出来、需要集中看规律）；
   *   · 或者它其实是**一批兵的分类**（"哪些算骨系"这种），不是单兵属性。
   *
   * 拿不准时：**默认用 `traits`**。它的好处是数据和兵种绑在一起，
   * 一眼能看到"这个兵有哪些特殊属性"，不需要在三个文件之间跳。
   *
   * ── 不要在这里放的东西 ────────────────────────────────────────
   *
   * | 想放什么 | 该去哪 |
   * |---|---|
   * | 每个**单位实例**状态不同的（这只中毒了没有） | `Unit.custom` |
   * | **格子**上的状态（灵气浓度、污染） | `Tile.custom` |
   * | 派生但换得勤、要三方读到同一帧的（暗影领域铺了哪些格） | `state.overlays` |
   * | 行为判定逻辑 | `abilities`（这条本身是通用的） |
   *
   * 判断标准一句话：**一个字段如果只有某一个扩展会填，它就不该在核心类型里
   * 开成具名字段**——但"数据长什么样"归兵种，"数据怎么用"归扩展。
   */
  traits?: Record<string, unknown>;
}

/**
 * 城市是一个独立实体，占 size × size 个格子。
 *
 * 为什么不把城市塞进 Tile：城市有自己的血条和护甲，
 * 是一个可以被攻击、会易主的对象。绑在格子上会导致
 * "4 个格子各自记一份血条"这种荒唐事。
 *
 * era（时代）也是城市自己的属性：每座城独立升级，
 * 升级后这座城能造更高级的兵，自身耐久和护甲也变强。
 */
/** 单位和固定设施共用的棋盘身份与耐久。 */
export interface BoardPiece {
  id: string;
  owner: PlayerId | null;
  /** 左上角格坐标。 */
  x: number;
  y: number;
  /** 缺省时位于地球。 */
  board?: BoardId;
  hp: number;
}

/** 城市是能受击的固定单位，废墟继续使用原有 ID 和占地。 */
export interface City extends BoardPiece {
  kind: 'city';
  /**
   * 原主：**建局时是谁的，之后永不变**（2026-12-09）。
   *
   * 和 `formerOwner` 的区别在于生命周期：`formerOwner` 只记"上一任"，
   * 城被占领（`finishCityRebuild`）时会被删掉——因为占领之后"上一任"这个词
   * 就没意义了。可"这座城本来是 B 的"这件事，对关卡目标、统计、战报来说一直有意义。
   *
   * 3-3「两张嘴」就是被这条坑掉的：占领时代 3 那座城之后 `formerOwner` 没了，
   * 它从"B 的城"里消失，`which: 'strongest'` 改盯另一座，目标自己换人，
   * 永远判不出赢。**凡是要问"原本是谁的"，都读这里，不要读 `formerOwner`。**
   */
  originOwner?: PlayerId | null;
  /** 上一任（被打成废墟时记着，占领后删除）。战报与返场资格用。 */
  formerOwner?: PlayerId;
  /** 城市方形占地边长。 */
  size: number;
  /** 联机视图省略城墙数值时使用。 */
  statsKnown?: false;
  /** 时代等级，从 1 开始 */
  era: number;
  maxHp: number;
  armor: number;
  /**
   * 这座城是在第几回合被打下来的。
   *
   * 刚攻陷的城市当回合不能出兵：否则攻方打下一座城，转身就用这座城的产线
   * 补一支兵出来，一座城的陷落等于白送一支部队，攻城反而成了"补员"。
   * 存档里没有这个字段时（旧存档）按"早就归我了"处理。
   */
  capturedTurn?: number;
  /**
   * 已成废墟：城墙被打塌，但城址仍可入驻重建。
   *
   * 中立规则下，废墟的 owner 为 null。占地和 ID 沿用同一座城址。
   */
  ruined?: boolean;
}

export type OwnedCity = City & { owner: PlayerId };
export type ActiveCity = OwnedCity & { ruined?: false };

/** 棋盘上的活动单位和固定设施。 */
export type BoardUnit = Unit | City;
export type CombatAction = Extract<Action, { type: 'ATTACK' | 'SIEGE' }>;

export interface Unit extends BoardPiece {
  rosterUid?: string;
  owner: PlayerId;
  type: string;
  /**
   * 肉鸽的"守卫箱"塔（2026-11-29）。
   *
   * 它**不算敌人**：只是罩着箱子的障碍。算进去的话，玩家必须把每座塔都拆了才能撤离，
   * "绕开守卫去搜别的"这条选择就不存在了——而那正是守卫箱的意义。
   */
  lootGuard?: boolean;
  /** 累计击杀数，给"老兵"这类扩展规则用；不开扩展就是纯装饰 */
  kills: number;
  /**
   * 这个单位是"召唤/分裂/孵化"出来的，不是花钱买的。
   *
   * 为什么不能只看兵种的 summonedOnly：四元素、史莱姆牢大这类**既能造也能召**的单位，
   * 类型上分不出这一次是哪种来路。而两者在规则里待遇不同——
   * 召唤出来的不占编制、解散也不该退钱（否则"免费召唤 + 满血解散"就是印钞）。
   * 所以标记必须落在实例上。
   */
  summoned?: boolean;
  /**
   * **搁浅**（2026-11-20）：水上单位脚下变成了陆地。
   *
   * 现在不能移动，但还能打——"固定炮台"。地形变回水时自动解除
   * （见 `rules.ts` 的 `applyTerrainEvent` 末尾那段）。
   *
   * 为什么单独一个字段而不是直接删掉：船在干地上轰人是能理解的，
   * 凭空消失不是。而且删掉之后地形变回水，船也不会回来了。
   */
  stranded?: boolean;
  /**
   * 单位背包（起）。每件只记「是哪件、占哪种槽、还剩几次、是否生效中」。
   * 读写统一走 `core/items.ts` 的 `itemsOf / addItem / removeItem / bagOf`。
   */
  items?: ItemInstance[];
  /* ── 「装甲时代」的单位字段（全可选，见 core/armor.ts） ───────────────── */
  /*
   * 装甲运行时字段（modules / charges / weaponUse / extraHp / extraHpBonus /
   * overheatTurn）已从 Unit 上删掉：
   * 它们是只有装甲包用的东西，现在存在 `Unit.custom.armor` 里，
   * 读写只走 `core/armor.ts` 的 `modulesOf / extraHpOf / …` 小工具。
   */
  /** 本回合移动力已耗尽 */
  moved: boolean;
  /** 本回合已攻击 */
  acted: boolean;
  /**
   * 工地进度：已经投进去的建造点数。
   *
   * 只在"还没建成"时出现，缺省 undefined = 已经建好了。
   * 判断一律走 rules.ts 的 underConstruction()，别在各处写 `> 0`。
   */
  buildDone?: number;
  /** 工地目标：这个工地总共要多少点（动工那一刻从兵种表抄下来的） */
  buildNeed?: number;
  /**
   * 这个工地每回合自动到账的建造点数（= 参与施工的工兵能力之和）。
   *
   * 记在工地上而不是"每次去扫附近有没有工兵"：工兵建完就走是常态
   * （他还要去下一个工地），把进度绑在人的站位上，会让"走开"变成一种隐形惩罚，
   * 而玩家看不到任何提示。两个工兵一起修，就是两次 BUILD 叠在同一个工地上，
   * rate 相加、立刻各投一次——这是"协作"最直白的表达。
   */
  buildRate?: number;
  /**
   * 旧版的"还差几个回合"。
   *
   * 新存档不再写它（改用 buildDone/buildNeed/buildRate），但旧存档里还有，
   * 读到就按 1 点/回合继续推进，不至于让一局打到一半的存档卡在工地上。
   */
  buildLeft?: number;
  /**
   * 上一次"反应射击"是在第几回合触发的。
   *
   * 一个单位一回合只会踏进射程一次（走完之后 `moved` 就为真），所以按回合去重
   * 就够了；`attacksLeft` 才是"还剩几发"，两件事分开记。
   *
   * 为什么不用 `acted`：刚建好、刚下船的单位都是 `acted = true`，
   * 拿它当判据，"刚落地就站到塔跟前"的兵会免疫第一轮火力。
   */
  reactedTurn?: number;
  /**
   * 货舱：被这条船载着的单位。
   *
   * 上船的单位**从棋盘上的 s.units 里拿掉**，整个对象存在这里。
   * 这样"船上的人不算占格、不吃攻击、不受地形影响"全都是自动的，
   * 不用去改每个遍历 units 的地方（那是几十处，必漏）。
   * 代价是船沉的时候这些人一起没了——沉船本来就该是这个结果。
   */
  cargo?: Unit[];

  // ── 奇想兵种包的运行时字段（全部可选，旧存档读出来都是 undefined） ──

  /*
   * 攻击属性的运行时覆盖（至尊法师转属性）**不在这里了**（2026-12-05）。
   * 存在 `custom['fantasy-core:elementNow']`，读 `elementOfUnitIn(u)`，
   * 写 `setUnitElementNow(u, el)`（`magic-fields.ts`）。
   */
  /* 弹药余量（原 `ammoLeft`）已搬到 `Unit.custom.ammoPlus.left`（2026-12-20 A 步）：
   * 读写走 `core/rules.ts` 的 `ammoLeftOf / setAmmoLeft`。 */

  /**
   * 身上的状态。
   *
   * 历史遗留了4个状态（中毒、减速、诅咒、燃烧）
   */
  status?: {
    poison?: number;
    burn?: number;
    slow?: number;
    curse?: number;
    /** 允许扩展自定义持续状态，数值代表剩余回合或层数 */
    [key: string]: number | undefined;
  };

  /**
   * 每个状态自己的**附加数据**：键是状态 id，值是状态自己定义的东西。
   *
   * ── 为什么需要（2026-12-04 状态并表 第 5 步）──────────────
   *
   * `status` 里每个键只能存一个数字（剩余回合 / 层数）。但有些状态
   * 光靠"还剩几回合"说不清自己：圣旗要记住"护甲加了 3 点还是 5 点"
   * （数值由技能参数决定），护盾要记住"盾还剩多少血"。
   *
   * 以前这些各自找地方放——圣旗塞在 `Unit.buff`，护盾塞在
   * `Unit.custom.shield`，修仙法术塞在 `Unit.custom.spellBuff`。
   * 结果就是"同一个概念五个存放处"。
   *
   * 现在统一放这里：**状态 id 就是键**，生命周期跟着 `status` 走——
   * `status` 里那一条没了，这里的对应数据就是死的（读的时候一律
   * 先查 `status` 有没有、值是否 > 0，没有就当没有数据）。
   *
   * ── 关于"到期清理"（2026-12-04 T3 第 6 步更正）─────────────────
   *
   * 以前这段写的是"不需要任何到期清理代码，读的时候先查 status 就够了"。
   * 那是对的一半：**读不到，所以不会出错**。但它没解决另一半——
   * 数据会一直躺在存档里。状态是**自然到期**的（回合数减到 0），
   * 那条路上以前根本没人删它，于是套过又过期的护盾会攒一堆
   * "盾还剩多少血"。
   *
   * 现在两边都做：读之前查 status（防错），到期时删数据（防堆积）。
   * 删数据只有一处实现：`statuses.ts` 的 `dropStatusData`。
   *
   * ⚠️ 核心**不读**这些数据，只透传。谁的状态谁自己解释。
   */
  statusData?: Record<string, unknown>;

  /** 已经重生过一次（不死鸟的蛋只会孵一次） */
  reborn?: boolean;
  /**
   * 技能留下的临时状态，回合结束时清空。
   *
   * 放在单位上而不是另开一张表：它只影响这个单位这一回合的射程/伤害/移动，
   * 生命周期和"本回合是否已行动"完全一致。
   */
  /**
   * 这一下攻击**不占本回合的攻击次数**（投斧扔出去的那一斧）。
   *
   * ── 它为什么不在状态表里（2026-12-04 删 `heroBuff` 的收官决定）──
   *
   * 状态表管的是"我还剩几回合"的东西：中毒 3 回合、圣旗 1 回合。
   * 而这个标记没有"持续多久"——**它描述的是"下一次开火怎么记账"**，
   * 是动作的属性，不是单位某段时间的属性。硬做成状态会卡在
   * "它什么时候到期"，而答案是"打完就到期"，状态表表达不了。
   *
   * 所以它单独一个字段，名字直接写清"下一次攻击"：
   * 一眼看得出来是一次性记账，不会像 `heroBuff` 那样让人以为是"英雄的各种加成"。
   *
   * 读写点只有两处：投斧写它，`finishStrike` 读到就跳过攻击次数结算。
   *
   * ⚠️ 更"正确"的做法是把它变成**武器行为**（像装甲的独立弹匣那样），
   *    但那要动 `finishStrike`（3 个调用点）和 `doAttack`（2 个）的热路径，
   *    留作单独一轮（见 `docs/PLAN-T1-REMOVE-HEROBUFF.md` 选项 B）。
   */
  freeShotNextAttack?: boolean;
  /*
   * `Unit.buff` 已于 2026-12-04 删除（状态并表 第 5 步）。
   *
   * 它原来装着圣旗和护体丹的临时加成。搬进状态表的理由：
   * 它和"中毒""减速"是同一类东西（有回合数、到点消失、改属性），
   * 却单独开了一个只能挂一条的槽——于是圣旗和护体丹会互相覆盖，
   * 而且净化/免疫那套机制完全管不到它。
   *
   * 现在：圣旗 = 状态 `banner`，护体丹 = 状态 `ward-pill`，
   * 数值放 `Unit.statusData`。读旧存档时这几个字段会被忽略
   * （不会报错，只是那局里药力/圣旗效果丢失，属于可接受的代价）。
   */

  /** 英雄技能冷却剩余回合数：key 是技能 id */
  skillCd?: Record<string, number>;

  /**
   * 充能型技能的发数与计时：key 是技能 id。
   *
   * `n` 是还剩几发，`t` 是"攒了几回合"（回到 `regen` 就 n+1、t 归零）。
   * 没有这个字段＝没放过也没攒过→按满发算（见 activeSkillsOf），
   * 所以老存档里的刺客大师不会因为新增字段而突然不能用隐匿。
   */
  skillCharge?: Record<string, { n: number; t: number }>;

  /**
   * 上一次放技能是在哪个回合（全局 `s.turn`）。
   *
   * "每个英雄每回合最多一个技能"这条，以前是靠"冷却至少 1"顺带成立的；
   * 改成充能之后冷却没了，不单独记一笔的话，攒了三发的刺客能在同一回合
   * 连开三次——那不是"攒着用"，那是"一回合无敌三回合"。
   */
  skillTurn?: number;

  /**
   * 这个单位是在哪个回合**上场**的（全局 `s.turn`）。
   *
   * 为什么需要它：`makeUnit` 会给新单位写上 `moved: true, acted: true`，
   * 于是"这一回合不能走、不能打"是天然成立的；但**英雄技能不查这两个字段**，
   * 结果刚招募出来的英雄当回合就能放技能——花一次钱买到"上场 + 一记大招"。
   *
   * 所以单独记一笔出生回合，给技能那条路一个和"走/打"对齐的闸门。
   * 老存档里没有这个字段（undefined），条件 `bornTurn === s.turn` 自然不成立，
   * 于是老对局不会因为读档而多出一条限制。
   */
  bornTurn?: number;

  /**
   * 「岁数」：这个单位熬过了多少个**自己的**回合开始。
   *
   * 召唤周期看它，而不是看 s.turn。全局回合数是两边共用的，
   * 直接取模的话先手方永远只碰到奇数回合，周期 2 的召唤就一辈子不触发。
   */
  age?: number;

  /**
   * 最大生命值修正
   */
  maxHpBonus?: number;
  /**
   * 永久攻击力加成（圣剑勇者叠起来的那些）。
   *
   * 为什么不写回 `state.unitTypes`：兵种表是**这一局的公共表**，改它等于让
   * 场上所有同名单位一起变强。增益属于"这一个单位"，只能挂在它身上。
   */
  atkBonus?: number;
  /** 永久护甲加成，和 atkBonus 同一套理由 */
  armorBonus?: number;
  /*
   * 魔攻/魔抗的永久加成（圣剑觉醒的「魔攻 +8」）**不在这里**（2026-12-05）。
   *
   * 它们存在 `custom['fantasy-core:magicAtkPlus']` / `:magicResPlus` 里，
   * 由奇想包自己读写（`fantasy/magic.ts` 的 `addCustomPlus`）。
   *
   * 为什么不留具名字段：只有奇想包会写它，和 `UnitTypeDef.magicAtk`
   * 是同一个毛病——核心替扩展记着它的概念。
   */
  /**
   * 孵化还剩几个自己的回合（只有写 `hatch` 的兵种有）。
   *
   * 出场时按兵种表初始化，之后每次自己回合开始 −1，归零就换型。
   */
  hatchLeft?: number;
  /**
   * 哪一回合靠「加强渡船」免掉了下船罚站。
   *
   * 只记"最近一次是哪一轮"，用来保证**同一个兵一回合只吃一次**：
   * 换一条船再卸一次也不行。不记这个，两艘船就能把一次冲锋拆成两次行动。
   */
  ferryBoostTurn?: number;

  /**
   * 本回合剩余攻击次数。
   * 未定义表示还没开始攻击。一旦在 doAttack 中消耗就递减，归零时 acted = true。
   */
  attacksLeft?: number;

  /**
   * 本回合剩余反击次数。
   * 在对方回合挨打时消耗。初始值为该单位的攻击次数（burst），
   * 消耗到 0 后无法继续反击，要等下一个大回合开始才会重置。
   */
  countersLeft?: number;

  /** 实例层：覆盖兵种定义的 layer。undefined = 跟随兵种 */
  layer?: UnitLayer;
  /** 本回合已消耗的移动力（御空这类能力扣的）。自己回合开始时清空 */
  moveSpent?: number;

  /** 后天学会的技能，追加在兵种自带的「天赋技能」之后。学习 = push，遗忘 = 从数组移除 */
  extraSkills?: SkillDef[];
  /** 被封印/遗忘的天赋技能 id（从兵种表 skills 里剔除） */
  lostSkillIds?: string[];

  /**
   * 后天挂上的能力 id，追加在兵种定义的 `abilities` 之后。
   *
   * 和 `extraSkills` 同一套模式：动态追加、按 id 去重、undefined 等于没挂。
   * 谁读它：`ability-registry.ts` 的 5 个 lookup 函数、`rules.ts` 里
   * `hooksOfUnit / hasFlagOn / stagedOfUnit / aurasOfUnit` 这一组 helper。
   * 规则层**不认识任何具体能力 id**，只负责合并查找。
   */
  extraAbilities?: string[];
  /**
   * 被上帝模式「能力管理」关掉的**先天能力**（兵种自带 `def.abilities` 里的 id）：
   * 单位能力合并时（`abilitiesOf` / `unitAbilityIdsOf` / `hooksOfUnit`）把这里列出的先天性过滤掉。
   * 后天能力（`extraAbilities`）直接删数组元素，不用这张名单。
   * 2026-12-25 用户：上帝模式要能把先天能力也拿掉（和后天一视同仁）。存档字段，老存档没有 = 空。
   */
  abilitiesOff?: string[];
  /**
   * 临时能力（2026-11-22）：带到期回合，由引擎统一发、统一收。
   *
   * 和 `extraAbilities` 的分工：那个是**永久**附着（模块、关卡、存档），
   * 这个是**限时**的（精灵女王的林海给友军 5 回合穿林 + 林地之主）。
   * 查询走 `abilitiesOf(s,u)`，到期在 `turnStartSkills` 里回收。
   */
  tempAbilities?: Array<{ ids: string[]; until: number }>;

  /** 
   * 扩展专用的自定义数据沙盒，一些其他扩展不会共用的数据就丢这里。
   * 核心引擎永远不会读取或修改这里的任何字段，
   * 它只是用来让扩展把自定义属性安全地存进存档里。
   */
  custom?: Record<string, unknown>; 
}

/**
 * AI 的思考深度：初级只求推进，中级会换打法，高级算得最细。
 *
 * 三档的分界不在"哪些动作合法"——地形、架桥、补兵、避坑是共用能力，
 * 三档都有；分界在"打分算多细、要不要换打法"：
 *
 *   · `basic`（初级）：只想着往前推，不算对面能打到哪，也不挑交换比。
 *   · `tactic`（中级）：在高级的评估之上再挂三套战术（速攻压制 /
 *     持续骚扰消耗 / 弃城爆发），打法会随局面换档。
 *   · `advanced`（高级）：威胁范围、换子价值、有效战力估值、现金预算、
 *     英雄技优先级全算，但不带战术摇摆。
 *
 * 档位 id 一直是 `basic` / `tactic` / `advanced`，这次只换了界面上的叫法：
 * 存档、联机快照、已上传的对局数据里写的都是这三个字符串，
 * 改 id 会让老存档与旧报告里的档位对不上号。
 */
export type AiLevel = 'basic' | 'advanced' | 'tactic';

/**
 * 一局对战的配置。
 *
 * 只存"选择了什么"，不存"规则怎么算"：
 * 扩展规则是代码模块，配置里只有 id。这样存档能序列化、能回放、
 * 换台机器打开结果也一致。
 */
/**
 * 地貌风格。这是**唯一**一份定义：mapgen 从这里转出去（`export type { MapStyle }`），
 * 开局界面与 MatchConfig 也从这里取。
 *
 * 曾经这里另抄过一份不含高原/峡谷/岛屿的旧清单，结果"能选的地貌"和
 * "能生成的地貌"两张表各自漂着——加一个地貌要改两处，漏一处就是
 * "选了群岛却生成了随机图"。所以现在只留这一个联合类型。
 */
export type MapStyle =
  | 'random'
  | 'river-h'
  | 'river-v'
  | 'ridge'
  | 'open'
  | 'volcanic'
  | 'canyon'
  | 'highland'
  | 'marsh'
  | 'isles'
  | 'river';

/**
 * 上帝模式的各项能力开关（2026-12-14，G2）。
 *
 * 原先这一堆能力全压在 `godMode: boolean` 一个布尔上：装拆免费、关雾、
 * 摆兵摆城……一个字段管好几件不相干的事，想单开一项都不行
 * （比如"不关雾"就做不到）。
 *
 * 现在拆成一组独立开关。`godMode: true` 仍然存在，含义收窄为
 * **"这一局是上帝模式"的门面**；真正可选的能力读这里。
 * 缺省字段 = 老行为（见 `DEFAULT_GOD_ABILITIES`）。
 *
 * **不在这里的东西**（是上帝模式的定义，不是选项）：
 *   · 不判胜负 / 不判出局 / 不撤兵 → 读 `godMode`（见下面注释）；
 *   · 「让 AI 走一回合 / 打到全灭」→ 是一次性动作，不是配置。
 */
export interface GodAbilities {
  /** 摆兵/摆城/刷地形/橡皮（＝原来的沙盒笔刷） */
  place?: boolean;
  /** 装/拆装甲免费、装甲不断电（＝原来 doMount/doUnmount/armor.ts 的豁免） */
  freeMount?: boolean;
  /**
   * 看雾：
   *   · `'off'`    = 关雾看全图（老上帝模式的默认）；
   *   · `'A'`/`'B'`… = 以某一方的视野看（雾照常算，G7 的"看谁的雾"）；
   *   · 缺省        = 跟随普通模式的雾设置。
   */
  fogView?: 'off' | PlayerId;
  /** 改纬度/手数/换种子（测试旋钮） */
  knob?: boolean;
  /** 上帝模式给单位塞物品：不算槽位上限（默认开，槽位类型仍要认） */
  freeItem?: boolean;
}

/*
 * 为什么没有 `noWin`：**上帝模式本身就不判胜负、不判出局、不撤兵**——
 * 这是模式的定义，不是可选能力。拆成开关反而给了"关掉它"的错觉，
 * 关掉了那还是上帝模式吗？所以 `checkWinner` / `isEliminated` /
 * `retireLostSeat` 读的是 `godMode`，不是一个可配的字段。
 *
 * 为什么没有 `aiTakeOver`：上帝模式**没有"对面"**——两边都是上帝。
 * 「让 AI 走一回合」「让 AI 打到全灭」是**一次性动作**（工具栏按钮 +
 * 会话态 `godPlay`/`godRunning`），不是常驻配置。
 */

/**
 * 上帝模式能力的两枚小判据（G3，2026-12-14）。
 *
 * 核心（rules / query / armor）读这两个，而不是自己 `god?.freeMount === true`
 * 一类的写法——语义集中一处，将来加能力/改名只改这里。
 * 非上帝模式（没有 `config.god`）→ 都是 false。
 */
export function godFreeMount(s: { config: { god?: GodAbilities } }): boolean {
  return s.config.god?.freeMount === true;
}
/**
 * 上帝模式塞物品：免费、不算槽位上限（`freeItem` 缺省按开——上帝模式就是拿来试的）。
 * 槽位**类型**仍然要认（不写槽的兵种塞不进去）。
 */
export function godFreeItem(s: { config: { god?: GodAbilities } }): boolean {
  const g = s.config.god;
  if (!g) return false;
  return g.freeItem !== false;
}
/** 上帝模式关雾看全图（`fogView: 'off'`）。 */
export function godFogOff(s: { config: { god?: GodAbilities } }): boolean {
  return s.config.god?.fogView === 'off';
}

export interface MatchConfig {
  extractZoneId?: string;
  /** 旧回放使用其录制时的设施规则。 */
  facilityRules?: 'legacy' | 'neutral';
  /** 双人标准战役的组合规则。下方两个旧开关仅保留给历史对局和回放。 */
  campaignV2?: boolean;
  /** 新战役采用临水翻倍，mines 仅供旧存档和战报还原。 */
  campaignEconomy?: 'river' | 'mines';
  /** 首轮试验的原主重建规则。 */
  fortifiedRebuild?: boolean;
  /** 第二阶段试验的固定双矿规则。 */
  mineContest?: boolean;
  /** 按种子重建开局时使用的地图生成规则版本。 */
  mapGenerationVersion?: 1 | 2;
  /** 棋盘边长（正方形） */
  size: number;
  /** 开局城市的时代等级（1-5），用来缩短或拉长一局的节奏 */
  startEra: number;
  /**
   * 这一局几家：2（缺省）/ 3 / 4。
   *
   * 取值就是"用 PLAYER_ORDER 的前几个席位"，各自为战、每家恰好一座城。
   * 缺省 2 而不是必填：老存档、老房间、分享链接读回来一个字都不用改，
   * 而它们全部都是两人局。
   *
   * 2026-12-18 起它降成**兼容输入**：`seats` 才是权威；读的一方一律走 `seatsOf(s)`。
   */
  playerCount?: SeatCount;
  /**
   * 席位表（2026-12-18 · 席位与回合流转重构 第 1 步）。
   *
   * 一局里"谁在场、按什么顺序动、归哪个队、什么颜色"的唯一真相。
   * 不写（老存档、老房间、老分享链接）= 由 `playerCount` 推出一张默认表。
   * 新开的对局一律写它（`createMatch` 里按 `playerCount` 生成默认表）。
   *
   * 字段意思看 `Seat` 的注释。
   */
  seats?: Seat[];
  /**
   * 双城市开局：每家开局两座城（**只对三人四人局生效**）。
   *
   * 两家局本来就是"每家两座城"（对峙/对角两种布局），这个开关没有意义，
   * 所以只在多人局的面板上出现。
   *
   * 两座城**不保证连通**、也**不要求关于圆心对称**：它们在地图外圈按顺序
   * 两两相邻地落位，同一家的两座城互为犄角、各自面向外面，中间那片才是主战场。
   * 代价是"丢一座城"不再等于出局——出局仍然看"城全丢光"（见 isEliminated）。
   */
  twoCities?: boolean;
  /** B 方是否由 AI 接管 */
  aiOpponent: boolean;
  /** A 方是否也由 AI 接管（双 AI 观战，用来观察平衡） */
  aiAlly: boolean;
  /**
   * 哪些席位由电脑操作——`aiOpponent` / `aiAlly` 的**通用写法**。
   *
   * 那两个布尔是两家局时代的产物：`aiOpponent` 只认 B、`aiAlly` 只认 A，
   * 而且只在两家局生效（见 setup.ts 的 twoSeats）。三家四家局要能让丙丁也交给电脑，
   * 就得有一个不绑定席位的说法，这就是它。
   *
   * 三个字段的分工（别混着读）：
   *   · `aiSeats` 是**权威**：`isAiSide()` 优先看它；
   *   · `aiOpponent` / `aiAlly` 继续由 `createMatch` 按 `aiSeats` 反算出来写进 config，
   *     只为让还没改的老代码（报告、面板、指挥官模式判定）读到一致的值；
   *   · **老存档没有 `aiSeats`**，读出来是 undefined，`isAiSide` 自动回落到那两个布尔。
   *
   * 空数组是有含义的（＝全是真人），不能用 `if (aiSeats.length)` 判断"有没有设置过"。
   */
  aiSeats?: PlayerId[];
  /**
   * AI 的思考深度。
   *
   * basic    —— 老版本的打分：只看"往前走多远"，不考虑对面能打到哪。
   * advanced —— 额外带上威胁图、换子价值评估、兵种搭配和更窄的随机带宽。
   *
   * 两者共用同一套地形/架桥/补兵逻辑，区别只在打分那几项：
   * 修正过的"卡死兵种不招""远程不顶脸"之类是缺陷修复，不是难度，
   * 所以两边都有。老存档没有这个字段时按 advanced 处理。
   */
  aiLevel?: AiLevel;
  /**
   * 强制 AI 用某一种战术（rush / harass / boom），**只给脚本用**。
   *
   * 产品界面不出这个开关（玩家要的是"一个对手"，不是"给我指定打法的陪练"）。
   * 它存在的唯一理由是窄决策那一层要采数据：随机派一个战术、跑一局、记胜负，
   * 才知道"什么局面该用哪种打法"。没有这个入口，就只能靠改代码来切换，
   * 那既不能并行也没法复现。
   *
   * 缺省（undefined）= AI 自己判断，行为和这个字段出现之前完全一致。
   */
  aiDoctrine?: 'rush' | 'harass' | 'boom';
  /**
   * 只强制**这一席**用 `aiDoctrine`，另一席按自己的判断（auto）。
   *
   * 为什么要分席：`config` 是全局一份，两边都读。不分席的话"强制 rush"等于
   * 两边都 rush，量出来的是"rush 打 rush 谁先手赢"，不是"rush 好不好用"。
   * 缺省 = 两边都按 `aiDoctrine`（同族对抗时才有意义）。
   */
  aiDoctrineSeat?: PlayerId;
  /**
   * AI 用哪个内核：手写的那套（默认），还是训练出来的策略网络。
   *
   * 为什么单独一个字段而不是往 `AiLevel` 里塞第四档：`AiLevel` 是"同一套 AI 的
   * 三个难度"，而网络根本没有档位——它有它训练出来的那一种打法。
   * 塞进 `AiLevel` 会让所有 `aiLevelOf()` 的分支都得考虑"网络档"，
   * 而那三档的语义（威胁图/doctrine/弃城）对它一个都不成立。
   *
   * 缺省＝'script'，所以老存档、老房间读出来一个字都不用改。
   */
  /**
   * 用哪份 AI 内核。
   *
   *   · `script`：`core/ai.ts`（老 AI，冻结的参考实现）
   *   · `goal`  ：`core/ai-v3.ts`（实验 AI v3，远期规划走目标状态机）
   *   · `net`   ：策略网络（测试 AI，权重单独加载）
   */
  aiBrain?: 'script' | 'net' | 'goal';
  /**
   * 实验 AI（v3）的编制上限。**只对 v3 生效**，v1 仍然写死 `CONFIG.maxUnits = 24`。
   *
   * 为什么要有这个开关：`CONFIG.maxUnits` 从来不是规则（规则层不拦玩家），
   * 是 AI 给自己戴的帽子（见 config.ts 的注释与 rules.ts 的招募函数）。
   * v3 要回答"没有编制上限时该怎么打"，就得让这条约束可调、可对照。
   *
   *   · 不写 = 24（等于现状，零行为变化）
   *   · `'none'` = 不设上限
   *
   * 求解器（solve-economy）与战力估值必须读同一个值，否则会出现
   * "AI 以为能无限堆、实际堆不上"。见 docs/PLAN-AI-V3-2026-11-21.md 第二节。
   */
  unitCap?: number | 'none';
  /**
   * 战略层的"决战时代"模型（v3 专用，默认不写 = 不算、不记、零行为变化）。
   *
   *   · `const`：L0，固定奔第 5 代（只用来把管线跑通）
   *   · `foe`  ：L1，对面时代 + 1
   *
   * 现在这两档都**只算不用**——算出来写进 `aiDecisions`，没有任何消费方，
   * 所以开不开都跑出同一盘棋。分层方法见 docs/PLAN-AI-V3 第十二节。
   */
  aiEraModel?: 'const' | 'foe';
  /**
   * 过河投送计划（v3 专用）。不写 = 开；`false` = 关。
   *
   * 关掉它就是"只看逐回合打分"的老行为——用来做 A/B：这条计划改变了
   * 造桥和工程队走位，没有开关就没法和之前的数据比。
   */
  aiCrossing?: boolean;
  /**
   * 战略姿态（2 维：x 打不打 / y 发展还是军费）。**默认关**。
   *
   * 2026-11-21 试了三档区间，每一档都会让"baseline 刚好打赢"的那几张图
   * 变成平局——全局乘数太钝，它只会让已经在打的一方更凶或更软，
   * 不会改变"要不要打"。所以先留机制、默认关，等有战力估值再谈启用。
   * 打开方式：`--posture`（跑批）或配置里写 true。
   */
  aiPosture?: boolean;
  /**
   * 每回合产兵名额（v3 专用）。不写 = 用调用方给的预算（默认 2）。
   *
   *   · `'auto'` = 按"产兵点周围的空格数"放开（`productionCapacity`）
   *   · 数字     = 固定值
   *
   * 规则层**不限制**每回合造几个：限制只有钱和空格子。原来那个 2 是
   * `DEFAULT_BUDGET.maxRecruit`，最初的提交里没有写任何理由，
   * 和编制上限 24 一样是 AI 自己戴的帽子。
   */
  aiRecruitCap?: number | 'auto';
  /**
   * 决战时机（v3 专用）。不写 = 开；`false` = 不算、不拦（做 A/B 用）。
   *
   * 它只压"明显送死"的进攻（越等越强、且兵力不到对面 85%），
   * 不用来催进攻——催的代价在 P4 实测过：双方一起龟缩。
   */
  aiDecisive?: boolean;
  /**
   * 侦查（v3 专用，阶段 3）。**默认关**；`true` 才派。
   *
   * 机制已跑通（选人判据 / 走位 / 到位不开火 / 死亡冷却），但 2026-11-22 的
   * 固定队列首验是净负：全量配对 0 改善 / 1 变差 / 23 相同，且回合普遍变长
   * （Q3 87→105、219、Q4 73→97）。原因见 `docs/PLAN-INTEL-2026-11-22.md`。
   * 留开关是为了以后"兵力富余 / 有廉价斥候"时再验，不是现在的默认打法。
   */
  aiScout?: boolean;
  /**
   * 顺路观察（v3 专用，阶段 3b 的 B 方案）。**默认关**；`true` 才开。
   *
   * 让"已经在往目标城走"的单位偏一点、先看一眼，不额外抽人也不禁攻。
   * 2026-11-22 首验净负（全量配对 1↑4↓，大图回合 146→179），已关。
   */
  aiPeek?: boolean;
  /**
   * 经济上限改成"地块容量"（v3 专用）。**默认关**；`true` 才开。
   *
   * 旧的"每城 2 个、最多 12 个"是两道玩家没有的约束，打开后经济单位会铺到
   * 容量（Q4 实测 11 → 40 个）。但 2026-11-22 首验净负（配对 1↑6↓）：
   * 钱变不成兵——产兵格每回合就那么几个，所以经济做大本身不改善胜负。
   * 留着是为了配合"出兵点"改造时再开。
   */
  aiEconCap?: boolean;
  /**
   * 经济投入由求解器决定（v3 专用）。**默认关**；`true` 才开。
   *
   * 求解器按"到决战还剩几回合"算 `econUntil`：值得投就按它报的个数投，
   * 不值得就保底每城一个、其余买兵。
   *
   * 2026-11-22 首验净负（全量 11-8-5，Q3 1-4-1）：窗口用"最前单位到敌城"会随
   * 部队推进从 20 掉到 3，AI 在 T4 一口气投 15 个经济、之后突然转兵——
   * 编队只剩 3 人，被反推。需要先解决窗口抖动，再打开。
   */
  aiEconPlan?: boolean;
  /**
   * 过河分流（v3 专用）。默认开；`false` 关。
   *
   * 主渡口连续拥堵 3 回合后，把离新渡口最近的一支编队引过去；
   * 新渡口离旧渡口 ≥6 格，分流后锁定 10 回合。三个数都是拍的（见 `CROSSING_PLAN.orders`）。
   */
  aiCrossSplit?: boolean;
  /**
   * 威胁感知采购（v3 专用）。默认关；`true` 才开。
   *
   * 三种信号：敌方 2 回合能摸到城 / 近 6 回合城被打过 / 敌城离我城 ≤6 格。
   * 信号越多，经济分越低、兵分越高（`threatScale`）。
   */
  aiThreatScale?: boolean;
  /**
   * 采购里"质量信号"的放大倍数（v3 专用）。不写 = 2.5；1 = 老行为（信号被噪声吃掉）。
   * 拿来 A/B 用：同一批队列跑 1 和 2.5，才知道放大质量到底有没有用。
   */
  aiQualityScale?: number;
  /**
   * 屯兵计划（v3 专用）。不写 = 开；`false` = 关（做 A/B 用）。
   *
   * 它管的是"僵持时别再添油"：连续 6 回合没压上去，就把推进权重压到 0.15
   * 并停火，等兵攒到对面 1.5 倍再一起上。
   */
  aiMass?: boolean;
  /**
   * 集中突破 / 绕路（v3 专用）。不写 = 开；`false` = 关（做 A/B 用）。
   *
   * 僵持 8 回合后：挑守军最少的那座敌城，全军压上去（`commit`），
   * 并集火守军的防御建筑/远程单位。换了城就等于绕路——那条路要过河的话，
   * 过河计划会自己立起来。
   */
  aiBreakthrough?: boolean;
  /**
   * 编队（v3 专用）。不写 = 开；`false` = 关（做 A/B 用）。
   *
   * 编队是实体：一次性收拢"没编队"的单位，成员固定，一个目标出发；
   * 人不够就攒、缺口报给生产端；全灭/伤亡过重/没敌城就解散。
   */
  aiSquad?: boolean;
  /**
   * 计划层申报编队规模（v3 专用）。**默认关**。
   *
   * 结构已就位（`PlanOrders.needSquad`：突破 9 / 屯兵 8 / 过河 6 / 守城 5），
   * 但实测默认开会让 Q4 从 4-1-1 掉到 2-2-2（配对 -3）：编队被撑大、出发更慢，
   * 对面先把城防堆起来。所以先关着，等"多大才够打穿"这个数被量准再开。
   */
  aiNeedSquad?: boolean;
  /**
   * 指挥官模式：玩家不亲自走子，只排"接下来几个回合造什么"，
   * 建造、移动、攻击、升级全部交给 AI。
   *
   * 注意它和 aiOpponent / aiAlly 是两回事：那两个说的是"谁被托管"，
   * 这个说的是"人被托管到什么程度"。指挥官模式下 A 方仍然等人操作，
   * 只是等的是"下达生产序列"而不是"走子"。
   */
  commanderMode?: boolean;
  /**
   * 上帝模式（沙盒）：纯单人，往盘上凭空摆兵、摆城，不要金币也不要产线。
   *
   * 和前几个开关不是一个层次的东西：
   *   · aiOpponent / aiAlly 说"谁被托管"，commanderMode 说"人被托管到什么程度"，
   *     而这个模式说"这一局根本不是对局"——它是一块试兵场。
   *   · 所以它要求两边都归玩家摆（aiOpponent / aiAlly 一律关掉），
   *     摆完之后点「交给 AI」/「接管」，让 AI 同时操控两边打给玩家看。
   *
   * 胜负也不按城判（checkWinner 在这个模式下直接返回 null）：
   * 沙盒要的答案是"这两支部队打起来谁赢"，不是"谁先丢光城"。
   * 一方没兵了由界面判停，见 main.ts 的 runGodFight。
   *
   * **2026-12-14 G2**：具体能力（无胜负 / 装拆免费 / 关雾 / 摆兵……）拆到
   * 同级的 `god` 对象里了；`godMode` 只留作"这一局是上帝模式"的门面。
   */
  godMode?: boolean;
  /** 上帝模式的能力开关（见 `GodAbilities`）；`godMode` 为真而它缺省时用默认组 */
  god?: GodAbilities;
  /**
   * **测试/模拟开关**：为真时「甜味空气糖」的生物力场不扣维护费
   * （有这条能力就直接算本回合有效）。只给测试/模拟用；默认关。
   */
  candyIgnoreUpkeep?: boolean;
  /**
   * 记录逐回合摘要（默认关）。
   *
   * 和「允许上传」是两件事，但界面上是一次勾选：勾了之后这局从开局起
   * 每回合留一行压缩数字（双方兵力/城防/金币/身价）+ 行动与出兵计数，
   * 结算时一起上传。它只影响"记不记详细数据"，不决定"发不发"。
   *
   * 为什么值得单开一个开关：只交终局快照看不出"这局怎么走到这一步的"，
   * 而调 AI 和兵种要的恰恰是曲线和中途的选择。代价是每回合多一点点内存
   * 和一发大一点的报告，所以默认关、由玩家选。
   */
  recordDetail?: boolean;
  /**
   * **考卷标记**（2026-11-23）：这一局是从题库导进来的，值就是题号（`S-003`）。
   *
   * 为什么放在 config 里而不是靠 URL 参数：考卷有两条进口——按题号直达（`?exam=`）
   * 和「导入对局」粘一份快照。后者进游戏之后 URL 上什么都没变，靠参数判断就会漏。
   * 写进局面里，局面走到哪它就跟到哪，游戏据此决定要不要露出「导出动作」。
   *
   * 玩家自己打的局永远没有这个字段；它不影响任何规则。
   */
  examId?: string;
  /**
   * 地貌风格：random 由种子抽；也可以指定横河 / 纵河 / 山岭 / 开阔 /
   * 火山群 / 峡谷 / 高原 / 沼泽 / 群岛 / 大川（后几种要开「地形高差」）。
   */
  mapStyle?: MapStyle;
  /** 地形对称方式：fair = 两侧配额相同分布不同（默认）；mirror = 完全镜像 */
  mapSymmetry?: 'fair' | 'mirror';
  /**
   * 固定地图：选了它就**忽略** `mapStyle` 与棋盘尺寸，地形完全按这份数据来。
   *
   * 为什么整份地图内嵌在配置里，而不是只存一个 id：这一份 config 会跟着存档、
   * 联机房间、分享链接一路传下去，而地图可能是别人上传的——对方的客户端
   * 未必拉过那张图。只存 id 就会出现"建局时地图没同步到 → 两边各打一张不同的图"，
   * 而且这种错不会报错，只会让人以为对方作弊。
   */
  fixedMap?: import('./fixed-maps.ts').FixedMap;
  /**
   * 这一局用的**关卡快照**（缺省 = 普通对局）。
   *
   * 注意它是"快照"不是"引用"：`createMatch` 会先过一遍 `validateLevel`，
   * 拿到的是一份深拷贝再写进来。所以这一局的关卡不会因为我们后面改了注册表而变。
   *
   * 为什么不只存 `level:id`：和 `fixedMap` 完全同一条理由——config 会跟着存档、
   * 房间、分享链接一路传，只存 id 就会出现"两边用的不是同一版关卡"，
   * 而这种错不报错，只会让人以为对方作弊或游戏出 bug。
   *
   * 老存档没有这个字段，读出来是 undefined，语义正好等于"普通对局"。
   */
  level?: import('./level.ts').LevelDef;
  /** 关卡困难模式中已勾选的挑战 id 列表（0~3 项，每达成一项得 1 颗星） */
  levelChallenges?: string[];
  /**
   * 城市边长（占 size × size 格），缺省 2。
   *
   * 写在 config 里而不是只从扩展读：地图生成要知道城占多大，
   * 而地图是在"这一局用什么规则"确定之后、开局之前生成的。
   * 扩展通过 `Expansion.citySize` 声明它要多大，setup 把它折算进 config。
   */
  citySize?: number;
  /**
   * 后手（B）开局金币补偿比例的**临时覆盖**，默认 0 = 不覆盖。
   *
   * 正式规则是「先后手补偿」扩展（按棋盘边长给：12×12 补 20%、16×16 补 5%）。
   * 这个旋钮只给跑批用：想在同一个扩展组合下扫不同的补偿量时，给它一个正数，
   * 就会盖掉扩展给的比例。留着它是因为调整比例时得成组配对地跑
   * （见 scripts/bonus-compare.ts 那一套）。
   */
  secondGoldBonus?: number;
  /**
   * 这一局用哪条时代演进路线（见 `core/era-routes.ts`）。
   *
   * 缺省 `'linear'`：就是"每级 +1"的老科技线，所有老存档读回来都是它。
   * 换线只改"从现在起往哪升"，不会改写已经升过的城——城市的 `era` 是既成事实。
   */
  eraRoute?: string;
  /**
   * 玩家**选的**先手档位：'A'（按席位）/ 'B'（两人局才有）/ 'random'。
   *
   * 这只是面板的记忆，规则不读它——真正生效的是 `firstSeat`。
   * 分两个字段是因为"随机"抽完之后必须落成具体席位（复盘要能逐帧还原），
   * 而落定的席位又反过来会被面板误当成"上次手动选的那一方"：
   * 四家局抽到 B 和两人局手选 B 是两件事，只用一个字段就分不开。
   */
  firstSide?: 'A' | 'B' | 'random';
  /**
   * 这一局**实际**谁先动（抽完之后的结果）。缺省 'A'。
   *
   * 它同时决定三件事，别只改其中一件：
   *   · 谁先行动（`state.current`）；
   *   · 选卡 BP 谁先禁/先选（`createDraft` 按先手方轮转席位）；
   *   · 先后手补偿发给**除先手之外**的人（原来写死"发给 B"）。
   *
   * 两人局可以手动选 A/B；三四人局只能选"随机"——多人局的席位顺序还牵着
   * 出生点和城的排布，让玩家任选先手等于让一张图的公平性取决于一个下拉框。
   */
  firstSeat?: PlayerId;
  /**
   * 先手第一回合不结算收入，默认 false。
   *
   * 现在的规则是"开局先手先领一次收入再行动"，等于先手白拿一回合的钱
   * （青铜约 91 金，够买三个民兵）。把它关掉是一种结构性的先后手配平：
   * 两边都在自己第一个回合开始时才拿钱，先手只剩"先动一步"这一项优势。
   */
  noFirstIncome?: boolean;
  /**
   * 选卡模式：开局先打一轮 BP（禁用 + 选人），选完才开始下棋。
   *
   * 它改的是"这一局能造什么"，不改规则本身：没有被选中/选到的东西一律造不出来，
   * 经济、建造、军营这些骨架单位不受限（否则连产线和工地都起不来）。
   * 具体的池子大小、禁位与选位数量见 core/draft.ts 的 `draftBudget`。
   */
  draftMode?: boolean;
  /**
   * 选卡两个阶段各自的时限（毫秒）。
   *
   * 分开两档是因为这两件事要的时间根本不一样：禁用只看一眼名单就有主意，
   * 而选人是"六轮、每轮一个新局面"。默认沿用 `core/draft.ts` 里的
   * `DRAFT_BAN_MS`（25s）/ `DRAFT_PICK_MS`（30s），开局面板可以改。
   * 不写就是默认值，旧存档读出来也是默认值。
   */
  draftBanMs?: number;
  draftPickMs?: number;
  /** 启用的扩展规则 id */
  expansionIds: string[];
  /** 启用的兵种 id */
  enabledUnits: string[];
  /**
   * **完全没有收入**（肉鸽模式用，2026-11-19）。
   *
   * 城市与经济单位都不产金，金币只能从战果来。做成配置项而不是改 `incomeResOf`
   * 的算法：普通对局只要不写这个字段，一个字节都不受影响。
   */
  noIncome?: boolean;
  /**
   * **只允许产这些兵种**（肉鸽：手上的花名册 + 抽到的卡，2026-11-19）。
   *
   * 为什么不用 `enabledUnits`：那个会把 `state.unitTypes` 一起裁掉，
   * 关卡摆兵查不到兵种就会静默跳过（敌人凭空消失）。这个字段只夹"能不能造"，
   * 兵种表保持完整——刷兵、事件、敌人部署都还能用。
   */
  recruitOnly?: string[];
  /**
   * 这些席位**不能造经济单位**（农民、牧民、伐木工……），战斗兵照常（2026-11-20）。
   *
   * 肉鸽 Boss 关用它：Boss 一座城 + 经济滚雪球，等于永远打不完；
   * 但它该能出兵来打你——所以禁的是"生产/经济"这一档，不是全部兵种。
   */
  noEconomySeats?: string[];
  /**
   * AI 是否受战争迷雾限制（默认 **是**，2026-11-21）。
   *
   * 原来这条和 `state.fog`（玩家要不要看全图）是同一个字段，一关迷雾
   * AI 就全知。现在分开：`fog` 只管显示，这条只管 AI 的视力。
   *
   * ⚠️ **语义是反的**：`false` 才是"AI 全知"，不写/`true` 是"受视野限制"。
   * 这是历史遗留，v1/v3 都按这个读。**v4 不要读它**——v4 用下面正向的 `seeAll`。
   */
  aiVision?: boolean;
  /**
   * **允许 AI 看全图**（正向语义，2026-11-27，用户定）。
   *
   * 和 `aiVision` 是同一件事的两面，但方向是正的：`true` = 允许看全图。
   * 为什么要再有一个：`aiVision: false` 读起来像"AI 没有视野"，实际是"AI 全知"，
   * 排查过两次都看反了（`PLAN-V4-PHASE4` §4.23 ②）。
   *
   * 三档优先级（v4 的 `currentView` 就是照这个判的）：
   *   1. 这条写 `true` → 看全图（**题目 / 调试显式开**，代码里绝不默认）；
   *   2. `state.showAll` 为真 → 看全图（玩家自己点了界面的"看全图"）；
   *   3. `state.seeAllSeen` 为真 → 看全图（玩家**刚开过关掉了**，见那个字段）；
   *   都不满足 → 按 `state.fog` 走：有雾就只看视野内。
   *
   * **默认必须是"按视野"**：正常对局默认开雾（`CONFIG.fogDefault = true`），
   * 代码里若默认允许看全图，那 AI 在实战里立刻就是作弊。
   */
  seeAll?: boolean;
  /**
   * 接管废墟不收重建费（2026-11-20）。
   *
   * 肉鸽里占领敌城没有任何回报（这一关打完就结束），还按普通对局收
   * "城血 × 2.5" 的重建费，等于打赢了还要倒贴钱。
   */
  freeRebuild?: boolean;
  /**
   * **先别判胜负**（肉鸽撤离用，2026-11-19）。
   *
   * `doEndTurn` 一进来就 `checkWinner`，判到有赢家就**早退**：不换手、不推进
   * 回合、不重置 `moved`。肉鸽里"清空敌人"正是玩家判胜的时刻，于是第一次
   * 结束回合之后回合永远停在原地——玩家看到的是"撤离只有第一回合能动"。
   * 打开这个开关，`checkWinner` 一律返回 null，回合照常推进。
   */
  holdWinner?: boolean;
  /**
   * 被显式关掉的兵种（只记"本来会自己进场"的那些：自定义兵、已开扩展带的兵）。
   *
   * 为什么要和 `enabledUnits` 分两张表：这两类兵**默认就在池子里**——
   * 勾了海军包就该有那十六条船，不用玩家再一条条勾。如果只靠"在不在 enabledUnits 里"
   * 表达开关，那"没勾"和"这一版还不认识这个 id"就分不开了，老存档一读出来
   * 整支舰队都会静默消失。这张表只记"玩家主动关掉的"，没记的一律算开。
   */
  disabledUnits?: string[];
}

export interface PlayerState {
  id: PlayerId;
  name: string;
  /** 金币：主资源，也是唯一一种"原版就在流通"的资源 */
  gold: number;
  /**
   * 其它资源（粮食、建材……）。
   *
   * 不把 gold 也塞进来：gold 会被一百多处直接读写，挪进表里等于给每一处
   * 加一层容错；而且旧存档读出来没有 res 字段，正好等于"只有金币"。
   * 读写其它资源一律走 resources.ts 的 helper，别自己在这张表上加减。
   */
  res?: Partial<Record<ResourceId, number>>;
}

/** 玩家记忆中某个敌方单位的最后已知位置 */
export interface KnownUnit {
  id: string;
  type: string;
  x: number;
  y: number;
  /** 在哪张图上看到的；缺省地球（旧存档没有这个字段） */
  board?: BoardId;
  /** 在哪一行动序号被看到的 */
  seenAt: number;
}

/**
 * 玩家记忆中某座城市的模样。
 *
 * 城不会走，但会易手、会升级、会变成废墟——所以记忆里必须存"当时那一份"，
 * 而不是只记一个 id、到时候回去查活数据：那等于隔着浓雾偷看对面的城建。
 */
export interface KnownCity {
  id: string;
  owner: PlayerId | null;
  era: number;
  ruined: boolean;
  /** 在哪一行动序号被看到的 */
  seenAt: number;
}

export interface PlayerMemory {
  /** 见过的敌方单位，含已离开视野的（渲染成半透明幽灵） */
  known: KnownUnit[];
  /**
   * 走过的地形：格索引 -> 最后一次亲眼看到的地形。
   *
   * 只有「浓雾蔽野」用得上：基础规则的雾只遮单位，地图本身一直画在屏幕上，
   * 记一份地形纯属撑大存档。所以 refreshMemory 只在开了这个扩展时才写。
   *
   * 用对象而不是数组：格索引是稀疏的，1024 格的图上打十回合可能只走过几十格。
   */
  tiles?: Record<number, Terrain>;
  /**
   * 每张图各自的"走过的地形"。`tiles` 是它在地球那一份的历史别名。
   *
   * 为什么不像 `visible` 那样直接替换：`tiles` 已经写进老存档，
   * 而且浓雾扩展目前只作用于地球。新代码读 `tilesByBoard`，老存档读 `tiles`
   * 再回填——两边都能活，等真有第二张图需要浓雾时再统一。
   */
  tilesByBoard?: Record<BoardId, Record<number, Terrain>>;
  /** 各张图最后见到的桥面。只记位置，省去记录敌方桥单位 ID。 */
  bridgesByBoard?: Record<BoardId, Record<number, true>>;
  /** 见过的城市（含敌城），浓雾下用来还原"记忆里的城" */
  cities?: KnownCity[];
}

export interface LogEntry {
  turn: number;
  /** 写入时的整轮。多人局有跳过的席位，不能把 turn 除以人数。 */
  round?: number;
  player: PlayerId;
  text: string;
  /**
   * 这条战报是"公开信息"，对面的玩家也能看到。
   *
   * 默认的战报只给自己的主人看：它记的是"我刚干了什么"（造了什么、走了哪、
   * 攒了多少钱），而对面的玩家没有任何理由知道这些——那等于免费送视野。
   * 但**战损**不一样：一个兵倒下、一座桥塌了、一座城失了，棋盘上看得见，
   * 瞒着只会让人以为界面算错了。所以这类条目带上这个标记，谁都能读。
   */
  open?: boolean;
  /**
   * 关卡事件的旁白（"他们过桥了""主帅已死"）。
   *
   * 和普通战报的区别：它不是任何一方"干了什么"，而是这一关自己发生的事。
   * 所以它一定 `open`（双方都该看到），并且 `player` 只是个占位的颜色，
   * 界面以后要给它换个样式时认这个字段就够了。
   */
  system?: boolean;
  /**
   * 这条旁白要**挡住画面弹一张卡**，而不只是进战报一行（2026-12-05 步 3.8）。
   *
   * 为什么复用战报而不是另开一条通道：
   *   · 战报本来就带"这一回合发生了什么、双方都该看到"的语义，卡片是它的加强版；
   *   · 另开一条通道就要再解决"顺序、去重、存档、回放"四件事，而战报已经解决了；
   *   · 玩家点了"继续"之后，这条仍然留在战报里——以后想回头看得到。
   *
   * 有这个字段的条目，界面要弹卡；点过之后界面自己记住（存在本机，不进存档），
   * 同一条不再弹。**`card` 里不再重复 `text`**：正文就是这一条的 `text`。
   */
  card?: {
    /** 卡片标题（短一点，一行）。不写就用这一关的名字 */
    title?: string;
    /**
     * 圈什么（可选）。**只写"圈谁"，不写坐标**——坐标由界面按当前局面算，
     * 引擎不该知道"那个农民在第几格"这种会变的东西。
     */
    highlight?: CardHighlight;
  };
}

/**
 * 卡片要圈出来的东西（2026-12-05 步 3.8）。
 *
 * **只描述"圈谁"，不描述"圈哪一格"**：引擎给的是"某个兵种""某一家的城"
 * 这种**稳定的身份**，界面拿当前局面去找它在哪。这样写进关卡 JSON 也不会
 * 因为换地图、换开局位置而失效。
 */
export type CardHighlight =
  /** 圈所有这个兵种的兵（通常是敌人那一方） */
  | { kind: 'unitType'; type: string; owner?: PlayerId }
  /** 圈某一家的城 */
  | { kind: 'city'; seat: PlayerId }

/**
 * 选卡的阶段：等待开局 → 禁用 → 选人 → 结束。
 *
 * 为什么要有 `lobby`：BP 遮罩是整屏的，一盖上去顶栏的「联机」「新对局」就都点不到了，
 * 于是"先建房把链接发给朋友"这件事在 BP 期间根本做不到。所以开局先进 lobby：
 * 那里能建房、能看邀请链接、能等对面入座，然后再开始禁用。
 */
export type DraftPhase = 'lobby' | 'ban' | 'pick' | 'done';

/** 一条选卡记录：谁、禁/选、哪一个、是不是超时代选 */
export interface DraftEntry {
  side: PlayerId;
  kind: 'ban' | 'pick';
  /** 超时未禁用时是 null */
  unitId: string | null;
  auto: boolean;
}

export interface DraftState {
  phase: DraftPhase;
  /** 这一局的兵种池（已按时代分层抽样，长度 = 预算里的 pool） */
  pool: string[];
  /** 每人几个禁位 */
  banSlots: number;
  /** 每人几个选位 */
  pickSlots: number;
  bans: Record<PlayerId, string[]>;
  picks: Record<PlayerId, string[]>;
  /**
   * 选人顺序（长度 = pickSlots × 2，蛇形：A,B,B,A,A,B…）。
   *
   * 存进 state 而不是每步现算：联机/回放里两边的顺序必须逐字一致，
   * 现算一次就等于多一份可能走散的实现。
   */
  order: PlayerId[];
  /** 已经完成了几步选人 */
  step: number;
  /**
   * 现在轮到谁禁用（轮流禁用）。
   *
   * 2026-11-07 之前是**双方同时盲禁**：两边各交各的，交完一起揭晓。
   * 现在改成轮流：一方把自己那几个禁位一次禁完，才轮到另一方。
   *
   * 两个直接后果，都不是副作用而是这条规则本身：
   *   · **后禁的一方看得到先禁的成果**——他必须看到，否则会去禁一个已经被
   *     禁掉的兵；这份信息优势是"后禁"的补偿，所以先禁方给了**后拿第一签**
   *     的那一方（见 createDraft）。
   *   · 单方连续禁多个时不再有"和其它禁用撞车"的问题，`bans[x]` 里不会出现
   *     别人禁过的 id（会被 DRAFT_BAN 挡掉）。
   *
   * 可缺省：老存档里没有这个字段，读的时候按"谁还没禁满就是谁"兜底。
   */
  banTurn?: PlayerId;
  /**
   * 选卡进度号：每做一步 +1，从 1 开始。
   *
   * 它是**联机的乐观锁**：房间那一行的 `turn` 列在 BP 期间存的就是这个数
   * （而不是回合数 1）。理由是 BP 有十几个来回而回合一直是 1，
   * 拿回合做锁等于没有锁——两边同时提交时谁都匹配得上，后写的直接盖掉前面的。
   * BP 结束时最后一笔写回 `turn = 1`，把锁交还给正常对局。
   */
  seq: number;
  /** 当前阶段（禁用期 / 这一步选人）的截止时间，epoch 毫秒 */
  deadline: number;
  /** 全部选卡记录，界面上按顺序显示 */
  history: DraftEntry[];
  /**
   * 这一局跳过了选卡（用全部兵种打）。
   *
   * 不直接把 `state.draft` 删掉，是因为联机要能被对面看见：删字段等于"没有 BP"，
   * 而对面那边还停在 BP 里，双方的进度号对不上就再也不会同步了。
   * 留一个 phase='done' + skipped=true 的记录，两边都读得懂。
   */
  skipped?: boolean;
}

/**
 * AI 攒钱目标的跨回合记忆（见 `GameState.aiIntent`）。
 *
 * 只记"在攒什么、为谁攒、几回合前立的"，不记分值：分值是每一回合重算的，
 * 记下来只会让昨天的局面决定今天的判断。
 */
/**
 * 产业链目标的**承诺**：AI 正在追哪一条链的哪一段。
 *
 * 和 `AiIntent`（攒钱目标）不是一回事，但同族：那个记"我要攒钱买什么"，
 * 这个记"我在推进哪条产业链"。分开存是因为它们的生命周期完全不同——
 * 攒钱买到就结束，产业链要跨很多回合、中间还要能被打断。
 *
 * 为什么必须存在局面里：AI 每一步都是从零重算的，没有这份记忆，
 * "这回合想建船坞、下回合被走位挤掉、下下回合又从头开始"就会一直循环。
 */
export interface AiCommit {
  goalId: string;
  stepId: string;
  /** 哪一回合立下的 */
  since: number;
  /**
   * 立下时那个目标值多少分。
   *
   * 退出用**相对**判据（掉到它的几成以下才放弃），而不是绝对门槛：
   * 海军的目标值是 0~0.5，修真可能是 0~100，绝对门槛只能照顾一家。
   */
  valueAt: number;
}

export interface CampaignOrder {
  turn: number;
  round: number;
  aim: 'cross' | 'guard' | 'expand' | 'tech' | 'march';
  home: string;
  main: string;
  /** 走廊里的浅滩或桥面。地球格号。 */
  ford?: number;
  /** 首批招募和升代二选一时的优先顺序。只排名，不解锁兵种或产能。 */
  buys?: string[];
  /** 付完升代，还要能在下一次收款后买得起新兵和前线掩护。 */
  reserve?: number;
  wing?: { target: string; units: string[] };
}

/**
 * AI 的跨回合记忆：**一个对象装两件事**。
 *
 *   · `save`：这一回合为谁停手攒钱（每回合重选，可能为空）
 *   · `chain`：我在追哪条产业链的哪一段（有粘性，跨回合）
 *
 * 为什么放在一起：它们回答的是同一个问题的两半——"我在为什么攒钱/投资"。
 * 分成两个字段时，两处各搬一次（雾图副本 → 真状态），漏搬一处就是"攒到一半忘了"。
 *
 * **注意：这只是存储合并，不是语义合并。** 真正合成"一个位置、一次 argmax"
 * 还有一步没做：现在攒钱目标（英雄/升时代）会把链承诺顶掉，两者仍是独立的判断。
 * 要做那一步，得先决定"链的下一步"和"买英雄"谁优先——那是个需要实测的选择。
 */
export interface AiFocus {
  /** 每席只存本轮分工。缺少时由下一次决策重新评估。 */
  campaign?: CampaignOrder;
  /** 普通战役的自主行军，格号限地球。只和紧邻的下一轮核对，换血、交战后失效。 */
  marches?: Record<string, { round: number; from: number; to: number; hp: number }>;
  /** 脱离致命火力的起终点。只记己方看到的射手，不记录雾内位置。 */
  retreats?: Record<string, {
    turn: number; board: BoardId; from: number; to: number; threats: string[];
    /** 撤退时看见的射手格号，旧档只有 id。 */
    origins?: Record<string, number>;
  }>;
  /** 每个城址一轮最多主动派出一支侦察队。未选中的候选不占用名额。 */
  surveyed?: { turn: number; sites: string[] };
  /** 上一次下达付费重建的时间。以城址为键，同一城反复失守时只保留最近一次。 */
  rebuilds?: Record<string, {
    turn: number;
    round: number;
    /** 仅记录本次重建后的主动调防。前线交火不占用接防名额。 */
    post?: { turn: number; unitId: string };
  }>;
  /** 本轮已决定的换兵。仅在旧兵确实离场后兑现，跨回合失效。 */
  replacement?: { turn: number; retiredId: string; buy: Extract<Action, { type: 'RECRUIT' }> };
  /** 攒钱目标（形状沿用 `AiIntent`） */
  save?: AiIntent | null;
  /** 产业链承诺（形状沿用 `AiCommit`） */
  chain?: AiCommit | null;
  /**
   * 计划排序层当值的那一条（P2/P3 起）。每条计划的状态在自己的 `pockets` 里，
   * 加新计划不用往这里加字段。
   */
  plan?: PlanMemoLike | null;
  /** 当前活着的编队（实体）。每支有独立的组建/出发/解散生命周期 */
  squads?: AiSquad[] | null;
  /**
   * 决战时机的**当前承诺**（attack / develop）。
   *
   * 判决每回合重算会抖（实测 4 局翻 128 次），而"打不打"这种决定不能
   * 一小时换一次主意。所以用回滞：进入要 1.30，退出掉到 0.90 才放。
   */
  decide?: { call: 'attack' | 'develop'; since: number; ratioAt: number } | null;
  /**
   * **v4 内核的记忆**（2026-11-24）。v3 不读它，两个内核各用各的。
   *
   * 只允许两类东西进来：
   *   · **承诺**（`decision`）：我说过要打哪座城、管到第几手；
   *   · **事实**（`squad`）：这支队第几手成立、当初定下打几个人。
   *
   * 不许放中间计算（候选表、分数、plan 树）——v3 的 `aiFocus` 里塞了
   * `plan` / `squads` / `keep` 一堆缓存，于是"谁改了它"永远说不清。
   * 形状定义在 `core/v4/types.ts`，这里只留一个结构占位，免得 types 反向依赖 v4。
   */
  v4?: {
    decision?: { kind: string; cityId?: string; since: number; untilTurn: number; reason: string } | null;
    squad?: { id: string; cityId: string; formedAt: number; want: number } | null;
  } | null;
}

/** 收尾计划（接管废墟）的跨回合记忆 */
export interface AiExpedition {
  /** 还剩几座废墟，先追哪一座 */
  cityId: string;
  /** 哪一回合立的 */
  since: number;
}

/**
 * 排序层记忆的形状（和 `ai-plan.ts` 的 `PlanMemo` 一致）。
 *
 * 在 types 里重写一份而不是 import：`ai-plan.ts` 依赖 types，反过来 import
 * 会成环。两边字段必须同步，改一处记得改另一处（探针会撞出来）。
 */
export interface PlanMemoLike {
  id: string;
  valueAt: number;
  since: number;
  /** 每条计划自己的口袋：planId → 状态，互不干扰 */
  pockets: Record<string, Record<string, unknown>>;
  /**
   * 跨计划存活的计数器：**不随当值计划换人而清空**。
   *
   * 口袋（pockets）只保留"这一刻当值"的计划，计划一退场口袋就丢。
   * 但有些计数必须活得比计划久——比如"这座桥被拆了几次"，它正是
   * 用来决定"还要不要继续修"的；放口袋里就会每退场一次归零，
   * 放弃条件永远不成立（2026-11-21 实测 seed 34：桥被拆 10 次，
   * 计数只涨到 1 就被清回去了）。
   */
  keep?: Record<string, unknown>;
  cooldown?: Record<string, number>;
}

/**
 * 一支编队（实体，不是统计分段）。
 *
 * 2026-11-21 用户否掉了第一版"按到主攻城的距离分前/中/后"：
 * 32×32 上所有单位都落在"后队"，高时代射程远、移速快时"后队"的作用和前队一样——
 * **死距离是硬编码阈值，换张图或换个扩 展包就失效**。
 *
 * 正确的东西是编队本身：一次性收拢一批**无编队**的单位，编成之后成员固定，
 * 整队一个目标出发；后方继续组下一支。解散只有三种：全灭 / 收到撤退 / 伤亡过重。
 */
export interface AiSquad {
  /** 'atk-1' / 'atk-2'：后方可以并行组建下一支 */
  id: string;
  /**
   * attack/defend：按战斗编队那套走（收拢、出发、协同）。
   * build：建造编队（2026-11-22）——2 个工人，目标是**一个点**（渡口/桥点），
   *        由计划层下指令，不走"凑够人数才出发"这一套。
   */
  role: 'attack' | 'defend' | 'build';
  /** forming：还在收拢；marching：已经出发 */
  state: 'forming' | 'marching';
  /** 编成时的成员（固定；死了就从这里剔掉，不补人） */
  memberIds: string[];
  /** 目标城；null = 还没定 */
  targetCityId: string | null;
  /** 建造编队的目标点（渡口/桥点）；只有 `role === 'build'` 用 */
  targetPoint?: { x: number; y: number } | null;
  since: number;
  /** 组建时打算要几个人：缺口 = want − 实到，缺口反馈给生产端。规模由战略配额给 */
  want: number;
  /**
   * 队形密集度：队里最前和最后**允许**差几格。
   *
   * 主力小（3~4：挤得紧、能互相掩护），侦查大（8+：散开才看得见）。
   * 它同时替代了老的"协同前进"（`aheadOfLine`）——超过密集度就跑得快的等一等，
   * 不用再单独算一条"你比战线靠前"。
   */
  spread: number;
  /** 已经报给生产端的兵种（别每回合重复请求） */
  requested: string[];
}

/**
 * 编队上报：编队层往回说的东西（反向通道的雏形）。
 *
 * 队形用**相对**的数（spread = 队里最靠前和最靠后的距离差），
 * 不用"到城的绝对距离"——那个随地图尺寸和时代变，是上一版翻车的原因。
 */
export interface AiSquadReport {
  id: string;
  /** 编队类型：attack/defend 战斗，build 建造（工人） */
  role?: AiSquad['role'];
  state: AiSquad['state'];
  /** 还剩几个人 */
  count: number;
  /** 队里最靠前那个人离目标的距离 */
  lead: number;
  /** 队形散布：最前和最后差几格（太大 = 散兵线，太小 = 挤成一团挨溅射） */
  spread: number;
  /** 连续几回合没推进 */
  stalled: number;
  /** 这一回合掉了几个人 */
  lost: number;
  /** 上报结论 */
  note: 'advance' | 'blocked' | 'attrition' | 'thin';
}

/** 一回合的编队上报（结论有变化才记一条） */
export interface AiSquadLog {
  turn: number;
  me: PlayerId;
  /** 这一回合的主攻城市 */
  cityId: string | null;
  squads: AiSquadReport[];
  /**
   * 下面四个是 **v4 专用**（D6，2026-11-26）：把"为什么"写进回放。
   *
   * 有了它们，回放不用读代码就能回答三个问题：
   * 这一手为什么不造兵（`spend`）· 为什么升 / 不升（`upgrade` / `upgradeBlocked`）· 为什么做这件事（`reason`）。
   * 老记录没有这几个字段，读的时候按可选处理。
   */
  kind?: string;
  reason?: string;
  spend?: { mode: string; cap?: number; why: string };
  upgrade?: { kind: string; cityId: string | null; targetEra: number | null; why: string } | null;
  upgradeBlocked?: string | null;
}

/** 决战时机的一条判决 */
export interface AiCallTrace {
  turn: number;
  me: PlayerId;
  marchTurns: number;
  /** 记忆里（此刻看不见）的敌方战力：按 0.85^age 折算，8 回合清零 */
  knownPower?: number;
  /** 记忆中仍计入的敌方单位数 */
  knownUnits?: number;
  /** 对目标城守军的情报置信度 0~1（决策时用的那个数） */
  intelConf?: number;
  myPower: number;
  foePower: number;
  myPerTurn: number;
  foePerTurn: number;
  call: 'attack' | 'develop';
  why: string;
}

/** 计划当值的一条记录（换计划时记一条） */
export interface AiPlanTrace {
  turn: number;
  me: PlayerId;
  /** 当值的计划；null = 这一回合没有任何计划（权重型多条时用 + 连起来） */
  plan: string | null;
  /** 为什么是它 */
  reason: string;
  /** 当时各条的估值（取整），按高到低 */
  values: Array<{ id: string; value: number }>;
  /** 当时合成出来的净权重（战略姿态就是从这里读 x / y） */
  net?: { attack: number; build: number; econ: number; save: number; advance?: number };
}

/**
 * 战略层的一次判决（写进 `GameState.aiDecisions`，导出成 sidecar）。
 *
 * 字段刻意只放"当时看到的数"，不放结论的推导过程：
 * 推导是会改的，数不会。回看时按数自己重推一遍，比读一段旧的解释靠谱。
 */
export interface AiDecision {
  turn: number;
  me: PlayerId;
  /** 用的是哪一档模型（见 ai-v3 的 `desiredEraOf`）：const / foe / march / pace */
  model: string;
  /** 我方当前时代（最高的那座好城） */
  era: number;
  /** 对面当前时代（迷雾里只看得到已知的城） */
  foeEra: number;
  /** 这档模型算出来的决战时代；0 = 不表态 */
  desiredEra: number;
  /** 一句话理由，给看回放的人 */
  why: string;
}

export interface AiIntent {
  goal: 'unit' | 'hero' | 'era' | 'rebuild' | 'goal';
  /** `goal === 'goal'` 时攒的是哪条产业链的哪一段 */
  goalId?: string;
  stepId?: string;
  /** `goal === 'unit'` 时攒的是哪个兵种 */
  unitId?: string;
  /** `goal === 'era'` 时的城、`goal === 'rebuild'` 时的废墟 */
  cityId?: string;
  /** 立下这个目标时算出的价格：每回合按它重新问"还差多少"，不沿用旧账面 */
  cost: number;
  /** 哪一回合立的 */
  since: number;
  /** 最近一次确认"还值得接着攒"是哪一回合 */
  seen: number;
}

/**
 * 指挥官模式里人类下达的"怎么打"。
 *
 * 和 `orders`（造什么）分开：那个是一格一格的排期，这个是整场的一句话。
 * 两者都是玩家的决定，都由 AI 执行，因此都要进状态。
 */
export interface OrderDirective {
  /** auto = 交给 AI 判断；rush = 猛攻；boom = 经营；hold = 屯兵不动 */
  strategy: 'auto' | 'rush' | 'boom' | 'hold';
  /**
   * 进攻方向。不填＝AI 自己挑目标（默认）。
   *   · `seat`：只朝这一家的城推（多人局里"先打谁"）；
   *   · `dx/dy`：八向之一，取 -1/0/1，两个不能同时为 0。
   */
  target?: { seat: PlayerId } | { dx: number; dy: number };
}

/**
 * 一张图的身份。地球固定叫 `earth`，其余由扩展在运行时创建（月球、空间站……）。
 *
 * 用字符串而不是数字：存档、日志、联机包里都能直接读懂，加图不用维护序号表。
 */
export type BoardId = string;

/**
 * 这一张图是什么——地图列表的图标、以及"要不要跑气候/灵气"都看它。
 *
 * ── 2026-12-03 步 7：从"写死的联合"改成"清单里的值" ──────────
 *
 * 以前这里是四个写死的字符串，加一种类型就得改这个文件——那是"核心认识
 * 每颗星球"的老毛病。
 *
 * 现在值的来源是 `BOARD_KINDS` 那张清单（见 `core/board.ts`）：
 *   · **加类型**只往清单里加一条，不用改这里；
 *   · **但值必须存在**——写 `'Statoin'` 这种错字，编译期就过不去。
 *
 * 为什么不做成完全开放（像地形的 `TerrainExtension` 那样）：
 * 全仓库有十几处按 kind 分支，其中最要紧的是"这个格子是不是站内"
 * （决定站内一堆规则走不走）。那种地方错一个字是**行为错**，
 * 不是"显示错"，必须让编译期抓住。
 *
 * `(string & {})` 让"清单外的字符串"**不报错地停下**：这是一个常见的
 * TS 技巧——真正的校验放在 `BOARD_KINDS` 和 `boardKindOf()` 的运行期检查里，
 * 而调用方写字面量时仍然能拿到自动补全。
 */
export type BoardKind = 'planet' | 'station' | 'orbit' | 'space';

/**
 * 一张棋盘。
 *
 * ── 存储上的一个约定 ─────────────────────────────────────
 *
 * **地球不进 `boards`**：它的格仍然在 `GameState.w / h / tiles` 里。
 *
 * 这不是偷懒，是为了躲开 `structuredClone`：如果 `boards.earth.tiles` 和
 * `state.tiles` 指向同一个数组，克隆之后会变成两份独立的副本，
 * 之后一边改了另一边不知道——`playerView` 每次渲染都要克隆，这个坑会立刻炸。
 *
 * 所以规则是：地球用 `w/h/tiles`，**别的图**用 `boards`。
 * 要按图取格子，一律走 `core/board.ts` 的 `boardOf(s, id)`：
 * 它认这个约定，调用方不需要知道地球是特例。
 */
/**
 * 一张图的**环境**：进入这张图就生效，和站在哪一格无关。
 *
 * 和地形是两回事：地形按格（这格是森林、那格是环形山），
 * 环境按图（整张月球都缺氧）。所以它挂在 `Board` 上，不进地形表。
 *
 * 以后的"辐射区""毒雾"也是同一个字段，不用再加一套。
 */
export interface HazardSpec {
  id: string;
  name: string;
  /** 护甲除以几（向下取整）。**无保底**：0 就是 0 */
  armorDiv?: number;
  /** 移动力乘以几 */
  moveMul?: number;
  /** 乘完之后的保底（通常 1） */
  moveMin?: number;
}

/**
 * 一张图的**物理属性**（2026-12-03 新增）。
 *
 * 和 `HazardSpec` 的分工，别混：
 *   · **这里是"这张图是什么样"**——客观条件（重力多少、气压多少）；
 *   · `HazardSpec` 是"所以你会吃什么亏"——已经算好的效果（护甲 ÷5、移动 ×0.5）。
 *
 * 现在两者**同时存在、互不干涉**：属性只负责"记下来、显示出来"，
 * 环境效果仍然由 `hazard` 手工配置。这一步（步 1）的目标就是**行为一点不变**。
 * 等步 3 才会改成"从属性推效果"，那时 `hazard` 会由属性算出来。
 *
 * 为什么现在就要加：加一颗星球时要能一眼看出"它和月球差在哪"，
 * 而不是去翻哪段代码写了 `moveMul: 0.5`。
 */
export interface BoardAttrs {
  /**
   * 重力，地球 = 100（当作基准）。大致范围：0 ~ 120。
   *
   * 空间站站内是失重（≈0）；月球 23。
   * 数值本身现在**不参与任何规则**，只显示。
   */
  gravity: number;
  /**
   * 气压，地球海平面 = 100。0 = 真空。
   *
   * 同样：现在只显示，不参与规则。
   */
  pressure: number;
}

/**
 * 一条**由这张图自己声明**的航线（2026-12-03 步 6）。
 *
 * 为什么要它：以前航道存在"一局的星图数据"里，加一颗星球就得回核心的
 * `createStarmap` 里手工加节点、加航道。现在星球自己说"我和谁连着"。
 *
 * **单向声明**：每条航线只在**一侧**写（地球写"我连火星"，火星就不用再写
 * "我连地球"）。两边都写了也不会出两份——见 `starmap.ts` 的 `lanesOf`：
 * 出现重复取距离最小，距离相同取先加载的那条。
 */
export interface BoardLane {
  /** 连到哪个图（写 board id，别写节点 id——节点是算出来的） */
  to: BoardId;
  /** 太空距离：站自己开过去要几回合 = ceil(距离 ÷ 航速) */
  distance: number;
}

/**
 * 一个扩展"带来的星球"的声明（2026-12-03 步 8）。
 *
 * 以前扩展要加一张图，只能手写代码往 `s.boards[id]` 里塞一个对象——
 * 没有登记处，核心也不知道"这张图是谁带来的"。
 * 现在扩展在 `planets` 里写一条，开局时核心照着造。
 *
 * 和地形的 `Expansion.terrainDefs` 是同一个形状：
 * **加东西 = 在归属处写一条记录**，核心不用改。
 */
export interface PlanetSpec {
  /** 图的编号（存档里认它，定了别改） */
  id: BoardId;
  /** 地图列表上显示的名字 */
  name: string;
  kind: BoardKind;
  /** 尺寸：按地球边长的比例算，再夹到 [minSize, ∞) */
  sizeRatio: number;
  minSize: number;
  /** 造这张图（给的是地球边长和种子，和 `createMoonBoard` 同签名） */
  create: (earthSize: number, seed: number) => Board;
  /** 这张图自己声明的航线（单向，见 `Board.lanes`） */
  lanes?: BoardLane[];
  /** 要不要出现在星图上（缺省 false，见 `Board.onStarmap`） */
  onStarmap?: boolean;
  /** 物理属性（重力/气压） */
  attrs?: BoardAttrs;
}

/**
 * 异空间声明（2026-12-25 · 异空间类收容物）。
 *
 * 形状和 `PlanetSpec` 一样（核心不必认第二种形状）——语义只有一条不同：
 * **这是收容物，建出来才算进场**。声明只告诉核心"我有一张这样的图、它叫什么"；
 * 图由收容物自己的 `onSpaceEnteredFromOutside` 钩子（或关卡）建出来。
 * 没声明的话它永远不会出现在地图列表里（`declaredBoardIds` 不列）、
 * 未进场扫描也找不到它。
 */
export type SpaceDef = PlanetSpec;

export interface Board {
  id: BoardId;
  kind: BoardKind;
  /**
   * **周期边界**（无限空间，2026-12-26）：这张图的边界是连通的——走出边界从对面回来
   * （走 / 视线 / 射程都绕）。核心按它判「坐标越界怎么算」；缺省 = 普通图（不绕）。
   */
  wrap?: boolean;
  /**
   * 口袋次元：下一次“把里面所有非恐怖老人单位随机传回地球”的回合（2026-12-17）。
   * 建口袋时随机 10~20 回合后；到点传一次、再排下一个 10~20 回合。
   */
  pocketNextPulseTurn?: number;
  /**
   * 这张图的环境（**旧写法：只有一条**）。
   *
   * 2026-12-03 步 2 之后优先用下面的 `hazards`（多条）。这个字段仍然认——
   * 老存档里全是它，而且"只有一条环境"的图（手绘地图）写这一个更省事。
   * 两者都写了就会**并起来**（见 `hazard.ts` 的 `hazardListOf`）。
   */
  hazard?: HazardSpec;
  /**
   * 这张图的**每一条**环境（2026-12-03 步 2）。
   *
   * 一条只负责一件事：低重力管移动、气压不足管护甲。拆开之后
   * "气压够但缺氧"这类星球才表达得出来。
   *
   * 多条之间**不叠乘**：同一种影响只取最强的那条（见 `combineHazards`）。
   */
  hazards?: HazardSpec[];
  /**
   * 这张图**连出去**的航线（2026-12-03 步 6）。
   *
   * 单向声明：只写自己出发的那几条。另一头不用重复写。
   * 缺省 = 没有航线（地球、手绘地图、关卡图都是）。
   */
  lanes?: BoardLane[];
  /**
   * 这张图的物理属性（缺省 = 按地球算，见 `attrsOf`）。
   *
   * 缺省是**有意的**：老存档、手绘地图、关卡图都没有这个字段，
   * 它们都是"地球那种地方"，按 100/100 处理正好。
   */
  attrs?: BoardAttrs;
  /** 地图列表上显示的名字（"月球"、"前哨站"）；缺省用 id */
  name?: string;
  /**
   * 这张图**要不要出现在星图上**（2026-12-03 第二批步 2）。
   *
   * **缺省 false**：不声明就不上星图。用户 2026-12-03 定。
   *
   * 为什么默认是"不出现"而不是"出现"：
   *   · 星图是**太空时代包**的东西，别的包（修真、黑暗动乱）的图本来就不该上去；
   *   · 阴面现在就**不在**星图上——但那是"碰巧"（星图代码压根没写它），
   *     不是它声明过。引入这个字段之后，默认必须是"不出现"，
   *     否则以后每加一张"不该出现"的图，忘了写 `false` 就漏出来。
   *
   * 月球写 `true`（`MOON_PLANET` 里），所以现在星图上的东西一点没变。
   *
   * 注意它**只管星图**，不管左下角的地图列表——那个列的是"这一局有哪些图"，
   * 所有图都在里面（包括阴面）。两件事分开。
   */
  onStarmap?: boolean;
  w: number;
  h: number;
  tiles: Tile[];
  /**
   * 扩展专用的**图级**沙盒（2026-12-03 第二批步 1）。
   *
   * 核心**不读、不写、不解释**，只负责让它跟着存档走。
   *
   * ── 为什么需要它 ────────────────────────────────────────
   *
   * 图这一级迟早会有"只有某一个包才在意的字段"：阴面每回合撕几血、
   * 某颗星球的大气成分、某张手绘图的自定义规则……
   * 每来一个就给核心开一个具名字段，等于替每个扩展各破一次口子——
   * 地形那 7 步、属性化那 8 步，做的全是反过来收口子的事。
   *
   * ── 约定（和 `Unit.custom` / `Tile.custom` / 兵种 `traits` 同一套）──
   *
   *   · **键带自己的命名空间**，例如 `'cultivation:shadowDamage'`、
   *     `'dark-turmoil:corruption'`。没有命名空间的键一律算错——
   *     两个扩展撞同一个 key 是查不出来的 bug。
   *   · 核心只透传，解释权归填它的扩展。
   *   · 缺省 `undefined` 不等于 0：扩展自己定义"没有记录时算什么"，
   *     所以老存档不需要迁移。
   *
   * ── 什么时候该用 `custom`，什么时候该往 Board 上开字段 ──────
   *
   * | 想加的 | 放哪 |
   * |---|---|
   * | 核心要读它判定、或者别的星球也用得上（重力、气压、航线、上不上星图） | **Board 的具名字段** |
   * | 只有某一颗星球 / 某一个包在意 | **`custom`** |
   *
   * 太空时代包有"往 Board 上加字段"的特权（它为本体带来了图扩展能力），
   * 但**特权不等于什么都能加**，判据就是上面那两行。
   */
  custom?: Record<string, unknown>;
}

/**
 * 星图上的一个点。
 *
 * ── 为什么"节点"和"棋盘"不是一回事 ───────────────────────
 *
 * 地球和月球既是节点、又有棋盘；**轨道槽位只有位置、没有格子**（核心舱还没到，
 * 那里什么都不是）；空间站有格子，但它"停"在某个槽位上——站内坐标和星图位置
 * 是两套坐标，混成一张表就再也表达不了"站从 A 槽挪到 B 槽、站内的人没动"。
 *
 * 所以 `board` 是可选的：有棋盘的节点才填。
 */
export type StarNodeId = string;

export interface StarNode {
  id: StarNodeId;
  kind: 'planet' | 'moon' | 'orbit';
  /** 有棋盘的节点才有：地球 'earth'、月球 'moon'、空间站生成时给的 id */
  board?: BoardId;
  name: string;
}

/**
 * 一条航道：两节点之间的**连接**。
 *
 * 它不是一个"可以被守住的路口"——太空里可以向任何方向飞，
 * 所谓航道只是"这两个星球之间有路"的抽象。所以：
 *   · **一条边 = 相连**，不存在平行航道，"走哪条"不是一个问题；
 *   · **不能封锁**：没有关卡、没有巡逻，另一头也挡不住你来；
 *   · 只有 `turns` 是可调的（航程），它是**看得见的窗口**：
 *     对手读得到"火箭还有 N 回合到"，才谈得上在落点等它。
 *
 * 如果哪天要做"拦截"，那是"打在天上的单位"，不是"封一条路"——
 * 那时加的是战斗规则，不是这条边上的一个开关。
 */
export interface ReconMark {
  owner: PlayerId;
  board: BoardId;
  /** 谁观测的（同一座模块再观测会覆盖） */
  by: string;
  /** 这张图的格号 */
  cells: number[];
  turn: number;
}

export interface StarLane {
  id: string;
  a: StarNodeId;
  b: StarNodeId;
  /**
   * 航道的**距离**（抽象单位）：站自己开过去要几回合，等于
   * `ceil(距离 ÷ 航速)`，航速看这座站装了几台推进器。
   *
   * ── 这里为什么只剩一个数（2026-12-03 步 5）──────────────
   *
   * 以前有两个：`turns`（火箭飞几回合）和 `distance`（太空距离）。
   * **`turns` 已经删掉了**——火箭根本不走航道，它只飞"地面 → 自己头顶
   * 那座空间站"，同一个星图节点，不需要航程。
   * 用户原话："现在和未来都没有直飞了。"
   *
   * 2026-12-04 起**必填**：老存档里缺这个数的情况，由迁移器在读档那一刻
   * 补成 `MOON_LANE_DISTANCE`（见 `save-migrate.ts` 的 `fillLaneDistance`）。
   * 以前它是可选的、读的时候兜底，那种写法会让"缺值"一路漂到规则层。
   * 老存档里残留的 `turns` 读进来会被忽略（类型里已经没有它了）。
   */
  distance: number;
}

/** 一座空间站：一张棋盘 + 它现在停在哪个节点上 + 是谁的 */
export interface StarStation {
  board: BoardId;
  at: StarNodeId;
  owner: PlayerId;
  /** 展开它的核心舱型号（决定尺寸的那一个） */
  core: string;
  /**
   * 正在航向另一个节点。
   *
   * 站内的坐标一点不动（棋盘还是那张），变的只是它挂在星图的哪个节点——
   * 这就是"改字段，不真挪坐标"。
   * `left` 归零时把 `at` 改成 `to`，清掉这个字段。
   */
  travel?: {
    lane: string;
    from: StarNodeId;
    to: StarNodeId;
    /** 还要几个自己的回合到 */
    left: number;
    /**
     * 出发时算出来的总航程。
     *
     * 星图上要按"走完全程的百分之几"画它，只有 `left` 是画不出来的：
     * 不知道起点在哪，就不知道它走了多远。老存档没有这个字段，按 `left` 兜底
     * （进度 0，贴在出发端）。
     */
    total?: number;
  };
  /**
   * 废墟：核心舱被打掉之后，这座站进入"还能抢修"的状态。
   *
   * 它**不是**立刻消失：3 个回合（按原主的回合算）之内，只要有人站在站里
   * 付一笔维护费，就能把它连同所有舱段一起接管；到期还没人管，整张棋盘
   * 连同上面的一切（舱段、人）一起删掉。
   *
   * 为什么留一段窗口而不是当场删：太空里"打掉核心"应该是**抢船**，不是
   * 点一下就没——打的人想留着自己用，守的人想抢修回来，窗口就是这两拨人的
   * 争夺时间。也正因为有窗口，"拆除自己的站"才不需要另写一套流程。
   */
  ruin?: {
    /** 还剩几个"by 的回合" */
    left: number;
    /** 按谁的回合倒计时（原主；自己拆也是原主） */
    by: PlayerId;
    /** 核心舱原来的位置：接管时新核心就落在这里 */
    x: number;
    y: number;
  };
}

export interface Starmap {
  nodes: StarNode[];
  lanes: StarLane[];
  stations: StarStation[];
  /** 生成空间站 board id 用的序号（`station-1`、`station-2`……） */
  seq: number;
}

/**
 * 一段正在飞的航程。
 *
 * `cargo` 里的单位**已经从 `units` 里摘掉了**：留在棋盘上会被回合重置、
 * 被迷雾裁、被战斗误伤，还会在两张图上同时出现。货舱那套语义正好能复用。
 */
export interface Transit {
  id: string;
  owner: PlayerId;
  lane: string;
  from: StarNodeId;
  to: StarNodeId;
  /**
   * 到哪儿去：
   *   · `surface`（缺省）= 落到某张图上，按那张图的落点放人；
   *   · `orbit` = 到星球**轨道**，那里可能还没有棋盘——核心舱到了才生成。
   * 老存档没有这个字段，读出来是 surface，行为不变。
   */
  kind?: 'surface' | 'orbit';
  /**
   * 目的地棋盘。有值 = 落到这张图（**自己的空间站**），没有 = 落到节点自己的棋盘。
   *
   * 站是已经存在的棋盘，所以它走的是 surface 那条路，只是"哪张图"换了人指定。
   */
  board?: BoardId;
  /** 还要几个回合到（0 = 这一回合开始时到达） */
  left: number;
  cargo: Unit[];
}

/** 一次点亮留下的痕迹：这一格亮到 `until` 那个行动序号（含）为止 */
export interface RevealMark {
  /** 地球格号 */
  i: number;
  /** 亮到第几次行动（含）。`turn > until` 就灭 */
  until: number;
}

/**
 * 地上的战利品（2026-11-29，肉鸽"真拾取"）。
 *
 * 只记"从什么兵种身上掉的"，**不记具体物品**——因为规则层不该知道装备表。
 * 兵种 → 物品的映射留给肉鸽那一层（`items.ts` 的 `lootForType`），
 * 这样"打死了什么东西会掉什么"是上层的事，规则内核保持中立。
 */
export interface LootDrop {
  x: number;
  y: number;
  /** 掉在哪张图 */
  board?: BoardId;
  /**
   * 掉落的来源兵种 id（结算时折算成物品）。
   *
   * 多一种写法：`item:<ItemDef.id>` = **具体的一件物品**
   * （走上去由 `pickUpItemDrops` 捡进 `Unit.items`，槽满了留原地）。
   * 其余（兵种 id、`chest:N`、`key`）仍是远征"从什么身上掉的"的老写法。
   */
  fromType: string;
  /** 具体物品还剩几次（只有 `item:<id>` 掉落用得上；不写 = 物品默认） */
  left?: number;
}
/**
 * 地图上的箱子（2026-11-29，肉鸽"搜"的正主）。
 *
 * `tier` 只表示"这一箱值多少"（1 散落 / 2 上锁 / 3 守卫），
 * **不记具体物品**——和 `LootDrop` 一样，规则层不认装备表。
 */
export interface Chest {
  x: number;
  y: number;
  tier: 1 | 2 | 3;
}
export interface GameState {
  /**
   * **存档形状的版本**（迁移链的级数）。**只在形状变了时 +1**，
   * 和"程序版本"（`BUILD_VERSION`，0.9.x）是两回事，别混。
   *
   * 迁移规矩见 `save-migrate.ts` 文件头 + `docs/SAVE-COMPAT.md`。
   */
  version: number;
  /**
   * **写这份存档的那个程序版本**（`BUILD_VERSION`，比如 `0.9.156`）。
   *
   * 为什么要有它（2026-12-04 用户提出）：两个版本号职责不同，
   * `version` 说"形状是第几代"，这个说"用哪一版程序写的"。
   * 玩家报"读不开存档"时，只看 `version` 分不清两种情况——
   *   · 很老的程序写的（正常，该走迁移或拒绝）
   *   · 刚发的新程序写的（**迁移器有 bug**，必须马上查）
   * 有了这个字段一眼就能分开。
   *
   * 老存档没有它：读进来时由迁移器补成 `'unknown'`，语义是"不知道"，
   * 不猜成一个版本——猜错比不知道更坏（见 `build-info.ts` 的同一条理由）。
   */
  writtenBy?: string;
  /** 种子化随机的种子，所有随机都必须从这里派生 */
  seed: number;
  /** 本局的规则与选型 */
  config: MatchConfig;
  /**
   * 本局实际使用的兵种表（内置 + 自定义）。
   * 规则结算共享这份定义，变更兵种表时替换整张表。
   * 放在 state 里而不是查全局表，是为了让存档自包含：
   * 你把对局发给同学，对方不需要有同样的代码也能接着玩。
   */
  unitTypes: Record<string, UnitTypeDef>;
  /**
   * 地图上的箱子。走上去就开（把里面的东西变成 `drops`，同一步捡起来）。
   * 只有肉鸽会填，普通对局恒为 undefined。
   */
  chests?: Chest[];
  /** 布矿成功时写入实际位置，归属由当前驻军决定。 */
  mineSites?: import('./campaign-mines.ts').MineSite[];
  /**
   * 谁能开箱、谁能捡地上的东西。**只有这一个席位**。
   *
   * 为什么要有它（2026-11-29 用户抓的问题）：不限制的话，敌人路过也会把箱子开掉——
   * 它们没有结算流程，开了等于白开，"AI 顺手吃了你惦记的箱子"变成纯随机挫败。
   * 普通对局不设，等于谁都不能开（`drops`/`chests` 本来也不存在）。
   */
  lootOwner?: PlayerId;
  /** 本关可用的钥匙数（开锁箱扣 1）。结算时写回 run.keys。只有肉鸽会填。 */
  lootKeys?: number;
  /**
   * 地上的战利品。**只有肉鸽会往里写**，普通对局恒为 undefined。
   * 走上去就自动捡（见 `rules.ts` 的 `pickUpAt`），捡到的记到 `picked`。
   */
  drops?: LootDrop[];
  /** 这一局谁捡到了什么（结算时按拾取者填装备格，捡到的人死了就白捡） */
  picked?: { unitId: string; fromType: string }[];
  /** 行动序号：每结束一次回合 +1（版本号：回放/乐观锁/战报流水用；判定别读它，读 round 或 seatTurn） */
  turn: number;
  /**
   * 回合（轮）数：**走完一圈**才 +1（从第一个席位轮到最后一个席位，回到起点时加）。
   *
   * 和 `turn` 的区别：`turn` 数的是"行动次数"（每次结束回合 +1），两人局里
   * "第 3 回合"其实是 A 的第二手——敌方回合也被数进去了。`round` 才是玩家
   * 口头说的"第几回合"。
   *
   * 老存档没有这个字段：读档时由 `save-migrate.ts` 按 `floor(turn / 席位数量)` 补。
   */
  round?: number;
  /**
   * 每个席位自己的"第几个回合"（自己每轮到自己 +1）。按"自己的回合"计数的
   * 东西（血战门槛之外的期限、冷却、收容物的「N 个自己方回合后」）读它。
   * 老存档没有：由 `save-migrate.ts` 按轮次补。
   */
  seatTurn?: Partial<Record<PlayerId, number>>;
  /**
   * 席位表（2026-12-18 · 席位与回合流转重构 第 1 步）：这一局"谁在场、按什么顺序动"的真相。
   * 不写（老存档/老房间/老分享链接）= 由 `config.playerCount` 推一份默认表。
   * 新开局一律写它（见 `createMatch`）；读的一方统一走 `seatsOf(s)`。
   */
  seats?: Seat[];
  current: PlayerId;
  /**
   * 地球的宽度。**新代码不要直接读**（2026-12-02 起标为废弃）。
   *
   * 多图之后，"宽"这件事属于某一张图，不属于这一局。直接读 `s.w` 写出来的
   * 代码在地球上永远正确、在月球/空间站上静默出错（不算错、不崩，只是结果不对）。
   *
   * 换成：
   *   · 只处理地球 → `earthW(s)`（query.ts）
   *   · 知道是哪张图 → `boardOf(s, boardIdOf(x)).w`
   *   · 在扩展/技能里 → `boardOf(c.state, c.board).w`
   */
  w: number;
  /** 地球的高度。同上，用 `earthH(s)` 或 `boardOf(...).h` */
  h: number;
  /**
   * 地球的格表。同上，用 `earthTiles(s)` 或 `boardOf(...).tiles`。
   *
   * 对局结算通过 `setBoardTile` 替换格子，保留前一手与存档的地形。
   */
  tiles: Tile[];
  /**
   * 地球**以外**的棋盘（月球、空间站、小行星……），按 id 索引。
   *
   * 地球不放在这里——原因见 `Board` 的注释（克隆会让别名分叉）。
   * 旧存档没有这个字段，读出来是 undefined，语义正好等于"只有地球一张图"。
   * 取图一律用 `core/board.ts` 的 `boardOf()`，不要自己判断。
   */
  boards?: Record<BoardId, Board>;
  /** 缺省表示旧档的桥仍编码为地形，读取时迁移。 */
  bridgeFormat?: 1;
  /**
   * **被事件点亮的格子**（地球格号 + 亮到哪个行动序号）。
   *
   * 「点亮」是关卡事件的一种动作（`{ kind: 'reveal', zone, turns? }`）：写进来的
   * 格子在一段时间内对所有人可见，到了 `until` 那个行动序号之后就重新没入迷雾。
   * `turns` 写负数 = 一直亮（引擎仍支持）；但关卡里别用——一直亮的格子后期容易
   * 让人误解成"那里还看得见"，关卡都写有限的手数（2026-12-15 用户要求）。
   * 用在"终点在哪""伏兵从哪儿冒出来"这类不该让玩家瞎猜、但也不该白送情报的地方。
   *
   * 只记地球：关卡事件本来就只作用于地球那张图（`applyTerrainEvent` 同理）。
   * 旧存档 / 没点亮过的对局是 undefined，等于"一格都没点亮"。
   */
  revealed?: RevealMark[];
  /**
   * 侦察情报（遥感观测这类）。可选：只有太空战争会写。
   *
   * 和 `spotlight`（让别人看见我）方向相反——这里是"我看见别人"。
   */
  recon?: ReconMark[];
  /**
   * 星图：图与图之间的关系（哪些节点、怎么连通、空间站停在哪）。
   *
   * 只有太空包会写它；没开那类扩展的对局是 `undefined`，语义正好等于
   * "只有一张地球、没有航道"——所以旧存档、旧回放都不用兼容层。
   * 取节点/航道一律走 `core/space/starmap.ts`，别自己遍历。
   */
  starmap?: Starmap;
  /**
   * 在途投送：点火之后、还没落地的单位。
   *
   * 这些单位**不在 `units` 里**（原因见 `Transit` 的注释），所以：
   * 回合重置不会碰它们、迷雾不会裁它们、攻击也打不到它们。
   * 旧存档是 `undefined`，等于"天上没人"。
   */
  transit?: Transit[];
  /** 固定设施，包括仍占据原城址的废墟。 */
  cities: City[];
  /** 参与单位回合、部署与运输的棋子。 */
  units: Unit[];
  players: Record<PlayerId, PlayerState>;
  /**
   * 扩展的**格子叠加层**：id → 地球格号。
   *
   * 用来放"派生、但换得太勤不值得实时算"的东西——目前只有「黑暗动乱」的暗影领域。
   * 约定：**每回合末由投下它的扩展整份重写**，别的一律只读。
   * 这样局面里存着的就是"玩家看到的那一帧"，AI、规则、界面读到的是同一份，
   * 不会出现"显示能打、点下去说不行"。
   *
   * 为什么不做成实时计算：诡异一边走一边刷新，一次移动就要重铺整片区域，
   * 而 `visionOf` / `effectiveRange` 是每个兵、每个候选、每一帧都要问的热路径。
   *
   * 只在**地球**上用（格号是 `tiles` 的下标）。多图之后要按图分开，见文件里的说明。
   */
  overlays?: Record<string, number[]>;
  /**
   * 运行时的 AI 托管开关。
   *
   * 为什么不只用 config.aiOpponent：调平衡的时候要边打边切，
   * "这一回合我亲自走，下一回合让它自己走"是常态。
   * 缺省（undefined）时按 config 推导，所以旧存档照样能读。
   */
  aiControl?: Partial<Record<PlayerId, boolean>>;
  /**
   * 关卡事件 `aiControl` 的倒计时（2026-12-17）：某席位交给 AI 后，还剩多少个**该席位的回合**，
   * 到 0 自动把 `aiControl[seat]` 收回。键 = 席位，值 = 剩余回合。
   */
  aiAutoTurns?: Partial<Record<PlayerId, number>>;
  /**
   * **动作上下文**：
   * 这一次动作的「发出者」与「源头」。
   *
   *   · `actorUnitId`  —— 发出者：这次动作是**哪个单位**发出的（谁自己的回合/谁的动作）；
   *   · `originUnitId` —— 源头：这次改动真正是**哪个单位**弄的（恐惧光环的源头是海鳗）。
   *
   * **比较两者就知道是不是「心智扭曲」**：`originUnitId` 有值且 ≠ `actorUnitId` →
   * 单位自己的动作被别人的东西操控了（恐惧吓跑 / 勾魂拉走 / 记忆修改改阵营）。
   * 恐怖老人捕猎是「恐怖老人自己」发出的（actor = origin = 恐怖老人）→ 不是心智扭曲。
   * `applyAction` 进来时清空（缺省 = 发出者与源头都是「这步的单位自己」）。
   */
  actCtx?: {
    actorUnitId?: string;
    originUnitId?: string;
    /** 源头的能力 id（深度比较用，比如恐惧光环 `eel-fear-aura`） */
    originAbility?: string;
  };
  /**
   * 指挥官模式的生产序列：每方一份，队首是"这一回合要造的兵种 id"。
   *
   * 为什么放进 GameState 而不是留在界面里：它直接决定规则层的产兵结果，
   * 而且必须随存档一起走——刷新页面丢掉排好的计划，这个模式就没法玩了。
   * 普通对局里是 undefined，AI 照旧自己挑兵。
   */
  orders?: Partial<Record<PlayerId, string[]>>;
  /**
   * 每一格"由哪个产兵点产出"：和 `orders` **逐格对齐**，空串表示"哪座都行"。
   *
   * 为什么不把两者合成一个对象数组：`orders` 已经是存档里的既成结构，
   * 改成对象数组等于让所有老存档都读不出来（版本号还得升一次）。
   * 并行两个数组的唯一代价是"长度必须一致"——这条由 `doSetOrders`
   * 和回合末的前移统一保证，别在别处各自增删。
   *
   * 旧存档没有这个字段，读出来是 undefined，语义正好等于"全部不指定"。
   */
  orderSites?: Partial<Record<PlayerId, string[]>>;
  /**
   * 指挥官模式：人类给这一方定的**策略**与**进攻方向**。
   *
   * 和 `orders` 是两回事：序列说"造什么"，这里说"怎么打"。
   *   · strategy：auto = 让 AI 自己判断；rush = 猛攻；boom = 经营；
   *     hold = 屯兵不动（不主动出击，只在自己城下迎击，生产照常）；
   *   · target：不填 = AI 自己挑目标；`{ seat }` = 专打某一家（多人局）；
   *     `{ dx, dy }` = 朝某个罗盘方向推。
   *
   * 为什么也进状态：它直接改变 AI 的行为，而 AI 的每一步都要能重放/联机同步；
   * 放在界面里会让"刷新一下打法就忘了"。普通对局没有这个字段。
   */
  orderDirectives?: Partial<Record<PlayerId, OrderDirective>>;
  /**
   * AI 的跨回合意图：**这一方正在攒什么**。
   *
   * 为什么必须进状态：AI 的每一个判断都是"看着当前局面现算"的，攒钱目标也一样。
   * 于是 mood 一抖（放弃的那座城被拆掉了、战线推过去了、算出来更适合骚扰了），
   * 目标就从"攒英雄"变成 null，攒到一半的钱当场散回产线——人不会这样，
   * 人会说"我这一路就是要攒英雄"。这条记忆补的就是这中间缺的那一格。
   *

  /**
   * AI 的跨回合记忆（2026-11-20 起两份记忆合并到这里）。
   *
   * 2026-12-04：老字段 `aiIntent` / `aiCommit` **已经从类型里删掉**，
   * 读档时由迁移器并进来（`save-migrate.ts` 的 `mergeAiFocus`）。
   */
  aiFocus?: Partial<Record<PlayerId, AiFocus>>;
  /**
   * 战略层的**判决日志**（默认不记，开了 `config.aiEraModel` 才写）。
   *
   * 为什么放在 state 里而不是直接在 AI 里写文件：AI 必须是纯的（不碰 IO、
   * 不碰 Math.random），否则回放和联机都会分叉。所以只往局面里记，
   * 由跑批脚本在导出回放时一并写成 sidecar（`<回放>.decisions.jsonl`）。
   *
   * 回放只能看"它做了什么"，看不到"它为什么"——这一列就是补后半句的。
   */
  aiDecisions?: AiDecision[];
  /**
   * 计划当值记录（只记变化）。给"计划有没有被真的用上"提供可查的证据：
   * 一条计划 value 写坏了，表现就是"AI 一点反应都没有"，和没装一模一样。
   */
  aiPlanTrace?: AiPlanTrace[];
  /**
   * 决战时机的判决记录（每席每回合一条，只记"结论变了"的那些）。
   * 回放时对着看"它当时觉得该打还是该等"。
   */
  aiCalls?: AiCallTrace[];
  /** 编队上报（只记结论变化，上限 200 条）：给"下面有没有回话"留证据 */
  aiSquads?: AiSquadLog[];
  /**
   * 上一次"回合开始时"的资源存量（AI 用来判断"产得够不够"）。
   *
   * 为什么不看绝对值：引擎里没有"每回合消耗多少粮/材"这个概念——支出是离散
   * 事件（造一个兵、盖一座楼），不是流量。所以只能看**趋势**：
   * 存量在掉 = 供不上，该补产出建筑了；持平或涨 = 够了。
   */
  /**
   * 临时地形改造（2026-11-22，精灵女王的「林海」）：只记原始地形与到期回合，
   * 到期由 `turnStartSkills` 还原。森林会牵动移速/视野/护甲/穿林/林地之主一整套
   * 判定，逐个加 if 迟早漏；直接改 tiles，所有系统天然一致。
   *
   * `board`（2026-12-02 加）：这笔改造落在哪张图上。地球不写（老存档的语义），
   * 别的图必须写——否则还原时会按地球的格号去改，把地球那块地搅乱。
   */
  terrainPatches?: Array<{ x: number; y: number; board?: BoardId; from: Terrain; until: number; owner?: PlayerId }>;
  aiResMark?: Partial<Record<PlayerId, { turn: number; stock: Record<string, number> }>>;
  /**
   * 僵持计数（AI 用，2026-11-15）。
   *
   * "双方连着几个动作都没掉血"是这游戏最典型的死局前兆：两边都在集兵、
   * 谁都不肯先踏进对方射程，于是一路拖到回合上限。这里只记两件事：
   * 上一次算账时两边战斗单位的总血量，以及**连续多少次 AI 决策没有掉血**。
   * 数量变了就清零——有伤亡就说明局面在动，不需要破局。
   *
   * 只由 AI 自己读写，不改变任何合法动作；旧存档没有这个字段，
   * 读出来是 undefined，语义正好等于"从没僵持过"。
   */
  aiStale?: { hp: number; n: number };
  /**
   * 本回合的"单兵接管"结果（2026-12-01，见 `core/unit-ai-turn.ts`）。
   *
   * ── 为什么必须放在局面里 ──────────────────────────────────────
   *
   * 和 `aiStale` / `levelState` 同一个理由，而且这里的代价更直接就显现了：
   * 模块级缓存试过两版，**测试里连续跑几个同 seed 的小局面（turn / current 都一样）
   * 会把上一局的接管表带过来**，六条断言瞬间全红。
   *
   * AI 决定这一步怎么走时会把几种走法在脑子里各试一遍，试的时候跑的是同一套结算。
   * 记录放在模块里，试走那几遍会把它改乱——表现就是"有时候接管生效、有时候不生效"，
   * 而且重开、读档、复盘全对不上。
   *
   * ── 结构 ────────────────────────────────────────────────────
   *
   * `turn` / `current` 是这张表属于哪一席；对不上就整张作废（三人局里
   * 同一个 turn 内也会换席，所以两个都要看）。
   * `claims` 只存**被接管**的兵（`actions` 为空表示"接管了但原地不动"）。
   * `asked` 记已经问过的兵（含"问过但没接管"的），保证一回合只问一次——
   * 帝骸渡里仙帝会召唤一批带 aiProfile 的召唤物，不缓存就是兵数×步数次重复追问。
   */
  aiUnitClaims?: {
    turn: number;
    current: PlayerId;
    claims: Record<string, { actions: Action[]; reason?: string }>;
    asked: string[];
  };
  /**
   * 关卡进度：哪些事件已经触发过。
   *
   * **必须放在局面里**，不能放程序里。理由不是洁癖：电脑在决定这一步怎么走之前，
   * 会把几种走法在脑子里各试一遍，试的时候跑的是同一套结算（事件也会被演练）。
   * 记录若放在模块级变量里，试走那几遍会把它改乱，表现就是"有时候事件不触发"，
   * 而且重开、读档、复盘全对不上——最难查的那种 bug。
   *
   * 普通对局没有这个字段，读出来是 undefined，语义正好等于"没有关卡"。
   */
  levelState?: {
    fired: string[];
    /**
     * 每条事件**触发过几次**（2026-11-17）。
     *
     * `fired` 只回答"发生过没有"，而计数型条件要问"发生过几次"。
     * 普通事件最多 1（触发过就不再进 pending），只有 `repeat` 的事件会往上涨。
     *
     * 老存档没有这一项：读的时候按 `fired` 兜底成 1（发生过就是至少一次），
     * 不能因为加了这个字段就让老存档里的事件"没发生过"。
     */
    counts?: Record<string, number>;
    /** 无双首次满级的回合与已进化到顶的守军。按单位 id 记录，供限时满级和存活挑战判定。 */
    /** 开局兵种与当前占用该名额的单位。进化、孵化不换 ID，复活才换。 */
    musouRoster?: Array<{ unitId: string; type: string }>;
    musouPeak?: { turn: number; unitIds: string[] };
    /**
     * 事件里 `{ kind: 'win' }` 判出的胜者（2026-11-17）。
     *
     * 存在这里而不是直接写 `s.winner`：`applyAction` 结尾会用 `checkWinner`
     * 重新算一次，直接写会被覆盖。`checkWinner` 会**先认这个**。
     */
    decided?: PlayerId;
    /**
     * 关卡目标"盯住哪座城"的**建局快照**（2026-12-09）。
     *
     * 键是目标在 `level.goals` 里的下标（`goal:0`），值是城 id。
     * 必须在**建局那一刻**算好：`which: 'strongest'` 说的是"开局最强的那座"，
     * 不是"现在最强的那座"。不钉死的话，玩家占领那座城之后把它升级，
     * 它就成了"最强"——目标当场换成自己刚占的城，直接判赢
     * （3-3「两张嘴」占领森岭后升级，立刻就结算了）。
     *
     * 和 `decided` 一样必须放在局面里：AI 试走跑的是同一套判定。
     */
    watchedCities?: Record<string, string>;
    /**
     * 刚刚被改过的地形。
     *
     * `seq` 每次改动 +1，界面靠它判断"这一手地形变了"，把那些格子闪一下。
     * 不带这个的话，玩家只能从战报里读到"地形变了"——而他正看着棋盘，
     * 更容易以为是显示坏了。
     */
    terrain?: { seq: number; cells: number[] };
    /**
     * 困难词条「产能爬坡 / 产能过热」的累计（2026-12-15）。
     *
     * 按**席位 → 兵种**记两样东西：
     *   · `built`：已造次数（爬坡：每造一次 ×1.1，永久累计）；
     *   · `overheat`：最近一次造出时的行动序号（过热：从 2 倍起，每过一回合减 0.5）。
     * 和事件计数一样放在局面里：AI 试走跑的是同一套 `applyAction`，放外面会被演练改乱。
     */
    challengeCost?: {
      built?: Partial<Record<PlayerId, Record<string, number>>>;
      overheat?: Partial<Record<PlayerId, Record<string, number>>>;
    };
    /**
     * 局面里的数一旦跌到某个值就"锁死"不再回升（2026-12-15，4-4「两城俱全」用）。
     *
     * 记的是峰值/谷值：`minCityHp` = 玩家城血的历史最低（建局时 = 开局城血，
     * 城塌了 = 0）。`cityHp` 条件读的是**当前**血——城一塌变废墟，`own` 过滤掉
     * 废墟后只剩另一座城，`min` 又回到 99，事件那一下成立不了。
     * 这里记"曾经掉到多少"，事件 `{ all: [challenge, cityLost] }` 才锁得住。
     */
    historic?: {
      minCityHp?: Partial<Record<PlayerId, number>>;
      /** 守城挑战按开局原城的耐久计算，升级不抬高底线。 */
      defendedCity?: { id: string; owner: PlayerId; initial: number; lowest: number };
      /** 第一次交棒时的全场计数。 */
      waxAtHandover?: number;
      /** 仅同回合挑战记录指定事件的首次触发。未触发时不存在。 */
      challengeEvents?: Record<string, { turn: number; seat: PlayerId }>;
    };
    /**
     * 本局记下的「关键一步」（2026-12-27）：战报卡「关键三步」的第 2 条内容。
     *
     * 由**关卡事件动作 `claim`**（`{ kind: 'claim', key, text }`）写进来——作者在事件里点名
     * "这件事值得写进战报"。同 key 只记第一次；记在局面里（AI 试走也走同一套 applyAction，
     * 放外面会被演练改乱）。战报卡优先用它、没有再用"破城回合"那套自动推断。
     */
    claim?: { key: string; turn: number; text: string };
  };
  /**
   * 指挥官模式（双人热座）：这一批计划谁已经交了。
   *
   * 只有热座用得上——单机人机时对面是 AI，它不需要"排完再交"；
   * 联机时两边各在自己的机器上交，房间的进度号就是同步点。
   * 普通对局里是 undefined，一切照旧。
   */
  orderReady?: Partial<Record<PlayerId, boolean>>;
  /**
   * 这一批从哪一方开始。
   *
   * 两份计划都交齐之后要把 `current` 拨回这个人，否则"谁后交谁先动"——
   * 而先后手在这个游戏里是要用钱和回合去配平的东西，不能让"谁手慢"决定。
   */
  planStart?: PlayerId;
  nextUnitSeq: number;
  fog: boolean;
  /**
   * **看全图**（纯显示，2026-11-21）。
   *
   * 和 `fog` 分开：`fog` 是规则（这一局有没有战争迷雾），`showAll` 是
   * "我想把整张图看清楚"。后者不改任何规则——AI 的视力、攻击的目标合法性
   * 都不受影响。之所以要拆，是因为原来只有 `fog` 一个字段，
   * 想看图就得关迷雾，一关 AI 全知，能打到视野外。
   */
  showAll?: boolean;
  /**
   * **玩家这一阵子点过"看全图"**（2026-11-27，用户定）。
   *
   * 为什么需要它：`state.showAll` 是"现在开着吗"，而玩家常常**看一眼就关掉**。
   * 等轮到 AI 时 `showAll` 已经变回 false，AI 就又瞎了——而玩家刚刚明明看过。
   * 所以玩家一动那个按钮就记一笔（开、关都记），AI **读到它就当自己也能看全图**，
   * 读到之后**在自己这一手结束时清掉**（`aiNextActionV4` 返回 `null` 那一下）。
   *
   * 生命周期一句话：**从玩家点按钮起，到 AI 的下一个回合结束**。
   *
   * 只用在本地单机。联机里不能让"对面玩家点了看全图"变成"我这边 AI 全知"——
   * 那等于把对手的兵力白送过来，所以联机时界面层不写这个字段。
   */
  seeAllSeen?: boolean;
  /**
   * 这一局按什么规则结算胜负（2026-12-18 胜负条件重构 第 1 步）。
   *
   * 由 `config` 推导后写进来，`checkWinner` 只读它、不再自己读 `godMode` /
   * `holdWinner` / `examId` / `level` 这些开关。旧存档没有这一项：读档迁移补上，
   * 运行时缺省也按 `config` 现推（见 `outcomeOf`）。
   */
  outcome?: MatchOutcome;
  winner: PlayerId | null;
  /**
   * 已经退出的席位（认输 / 判弃权）。
   *
   * 两人局里认输直接判对方赢，用不到这张表；三人四人局里"我认输"只是
   * 我不打了——剩下的人得接着打，所以需要一个地方记着谁已经不在场上了。
   * 旧存档没有这个字段，读出来是 undefined，语义正好等于"还没有人退出"。
   */
  out?: PlayerId[];
  log: LogEntry[];
  memory: Record<PlayerId, PlayerMemory>;
  /**
   * 战况烈度账本：`heat[玩家][格索引] = 次数`——**该玩家的当前窗口**。
   *
   * 2026-12-18 第 8 节（C6）用户定的窗口：X 看到的格子 = 从上一个 X 结束回合之后起、
   * 到 X 这一回合第一次行动前，**其他 seat** 攻击（及溅射）覆盖的格子。
   * X 结束回合时清空（`clearHeatFor`）、别人打时记给所有非攻击方席位（`noteHeatFrom`）。
   * 复盘用的提示，不参与任何规则计算，旧存档没有这个字段照样能打。
   * （老存档里的旧形状 `heat[玩家][轮][格]` 读进来会被当成「格索引=轮号」的怪值；
   *  `heatCells` 会过滤掉非数字键——不致命。）
   */
  heat?: Record<string, Record<string, number>>;
  /**
   * 本局**第一座**被攻陷的城原本属于谁——也就是"谁先丢了城"。
   *
   * 只写一次，之后再也不改。为什么不能靠"当前城数"推：城会被抢回来，
   * 抢回来的那一刻当前城数就恢复了，"曾经丢过"这段历史会被抹掉。
   * 「哀兵必胜」这类"谁先吃亏"的规则必须靠这条记录。
   *
   * 旧存档里没有这个字段，读出来是 undefined，语义正好等于"还没有城被攻陷"。
   */
  firstCityLost?: PlayerId;
  /**
   * 已经解锁过的英雄兵种 id（每方一份）。
   *
   * 解锁费只在**第一次**招募时付，所以必须记在状态里而不是兵种表里：
   * 兵种表是全局限定的，同一个英雄 A 方解锁了不该让 B 方也免费。
   * 旧存档没有这个字段，按"什么都没解锁"处理。
   */
  unlocked?: Partial<Record<PlayerId, string[]>>;
  /**
   * 每一方**已研发**的"法术/秘术" id。
   *
   * 和 `unlocked`（英雄兵种）分开：那是"某个兵种可以买了"，这是"某条法术进入了
   * 本方藏书目录"。两者都是玩家级、只增不减的清单，但消费方完全不同——
   * 混在一张表里，一个 id 到底是兵种还是法术就只能靠猜。
   *
   * 为什么必须进状态而不是放在建筑上：研发是**阵营**的能力（本方所有藏经阁通用），
   * 挂在某座宗门大殿上会导致"换一座宗门就从零开始"。旧存档没有这个字段，
   * 按"什么都没研发"处理。
   */
  researched?: Partial<Record<PlayerId, string[]>>;
  /**
   * 选卡模式的开局 BP 状态（普通对局是 undefined）。
   *
   * 为什么放进 GameState 而不是界面里：它决定"这一局能造什么"，是规则的一部分；
   * 而且必须随存档/联机快照一起走——刷新一下就把选好的名单丢掉，这个模式没法玩。
   * `phase !== 'done'` 期间除了选卡动作，任何动作都会被规则层拒掉。
   */
  draft?: DraftState;
  /**
   * 等着落位的"蛋"（不死鸟重生）。
   *
   * 不死鸟死掉的那一刻不会立刻站起来，而是把选择权交给玩家：
   * 在自己回合挑一格放下就能孵化。没选则在本回合结束时自动尝试。
   * 为什么要多这一步：自动原地重生等于"死在一个更好的位置"，
   * 而重生本身最大的价值恰恰是**换一个位置**——这不该由规则替玩家决定。
   *
   * 旧存档没有这个字段，读出来是 undefined，表示"没有待落位的蛋"。
   */
  pendingEgg?: {
    owner: PlayerId;
    /** 孵出来是什么兵种 */
    type: string;
    /** 蛋原本落下的位置，用来算可选范围 */
    x: number;
    y: number;
    /** 可选半径：只能落在原地附近，不能"复活到对面家里" */
    radius: number;
    /** 孵出来时保留多少比例的生命 */
    hpRatio: number;
    /** 仅供联机雾中本席显示。规则始终用完整棋盘重新判定，不能据此下子。 */
    landingCells?: number[];
  };
  /**
   * 本回合倒下的单位（暗夜死灵法师的「招魂」要读它）。
   *
   * 为什么不在死亡那一刻各自写一条：阵亡的路径有四五处（战斗、反击、
   * 自爆波及、桥塌落水、城破守军），每处各写一遍必然漏一处，
   * 而漏掉的那处表现出来就是"这个兵明明刚死，招魂却说不出来是谁"。
   * 所以改成在 applyAction 之后做一次**前后对照**：动作前在册、
   * 动作后不在册的，就是这一下没的。只留当前回合，回合走完自然作废。
   */
  fallen?: FallenRecord[];
  /**
   * 从时间线上"暂时被抹掉"的单位（烂柯棋局）。
   *
   * 和 `fallen` 的区别：那是**死了**，这是**不在这一刻**。所以这里存的是整个
   * 单位的快照，到期原样复制回来——血量、境界、技能、`custom` 全都在。
   *
   * 为什么不挂在施法者身上：施法者自己也可能被棋局吞掉（它就是最该躲进去的人），
   * 挂在他身上会跟着一起消失。所以放在**局**上。
   */
  timeGap?: TimeGapRecord[];
  /**
   * 天衍四九的存档点（棋盘快照）。
   *
   * **只存棋盘**：单位的花名册与它们的血/坐标/状态。城市、金币、击杀数、
   * 回合数都**不进快照**——作者定的口径是"只回滚棋盘，账目留下并标注"，
   * 所以回到存点之后，那几回合的钱和人头照样算数，只是地图上发生过的
   * 事情被抹掉了。
   */
  tianyan?: {
    owner: PlayerId;
    /** 存点的施法者：他倒下时自动回档（"人遁其一"） */
    caster: string;
    /** 存点时的 `s.seatTurn[owner]`（自己第几手），只用来写"抹去了几回合"（2026-12-18 第 8 节改按自己回合） */
    turn: number;
    units: Unit[];
  };
  /**
   * 每方**按兵种**累计的击杀数：`killTally[击杀方][击杀者的兵种 id] = 人头数`。
   *
   * 为什么不数 `Unit.kills`：
   *   · 那个字段跟着单位一起消失——一个杀了五个人、最后倒在城下的老兵，
   *     它的人头数在战报卡上会凭空归零，而"最猛的那个兵"恰恰常常是死人；
   *   · 它以前只有「老兵不死」扩展在写（那扩展拿它加攻击力），
   *     于是没开那个包的对局里，所有兵种的击杀数都是 0——战报卡的 MVP 永远是空的。
   *
   * 现在由规则层在 `fireKilled` 里记（那里是唯一知道"谁杀了谁"的地方），
   * 扩展只读不写。旧存档没有这个字段，读出来是 undefined，语义等于"还没统计"。
   */
  killTally?: Partial<Record<PlayerId, Record<string, number>>>;
  /** 每方累计阵亡的非建筑单位数（给关卡困难模式「少损/零损」与结算记录用） */
  lossTally?: Partial<Record<PlayerId, number>>;
  /**
   * 每方**按兵种**累计阵亡数（2026-12-09）。
   *
   * `lossTally` 只数总数，回答不了"我的臼炮有没有死过"这种问题
   * （困难要求「前呼后拥」就是这一条）。和 `lossTally` 一样在 `killUnit` 里记。
   */
  lossByType?: Partial<Record<PlayerId, Record<string, number>>>;
  /**
   * 每方**击杀发生的行动序号**（2026-12-09）。
   *
   * `killTally` 只记总数，判不了"两回合内连杀三个"这种**节奏**要求。
   * 在 `creditKill` 里记 `s.turn`，读数时按窗口滑一遍。
   */
  killTurns?: Partial<Record<PlayerId, number[]>>;
  /** 本局曾失守城池的席位列表（给困难模式「城池不失」判据用） */
  cityLostSeats?: PlayerId[];
  /** 本局曾升级过城市时代的席位列表（给困难模式「不升时代」判据用） */
  upgradedSeats?: PlayerId[];
  /**
   * 留在格子上的东西（水雷、地雷、火场……）。见 `Mark` 与 core/marks.ts。
   *
   * 旧存档没有这个字段，读出来是 undefined，语义正好等于"棋盘上什么都没有"。
   * 引擎里统一用 `marksOf(s)` 读，不要在别处直接 `s.marks ?? []`——
   * 那样迟早有一处忘了兜底。
   */
  marks?: Mark[];
  /** 下一个 Mark 的序号。和 nextUnitSeq 一样是"可复现"的一部分 */
  nextMarkSeq?: number;
  /**
   * 本局能查到的物品定义表（C 步）。
   *
   * 按 `config.expansionIds` 从 `EXPANSIONS[].items` 拼出来；`TOGGLE_RULE` 开/关包时重建。
   * 旧存档没有它：查询统一走 `items.ts` 的 `itemDefIn(s, id)`（先查本局表、再退回全量注册表）。
   * 放 state 里是为了联机/回放能对上（同一张表，不靠全局注册表的时序）。
   */
  itemTable?: Record<string, ItemDef>;
  /** 下一个物品实例的序号（`i1`、`i2`…）。和 nextMarkSeq 一个套路 */
  nextItemSeq?: number;
  /**
   * 整局级的**扩展沙盒**（和 `Unit.custom` / `Tile.custom` / `Seat.custom` 同一个约定：
   * 核心**不读、不写、不解释**，只负责让它跟着存档/回放走；**键带自己的命名空间**）。
   * 2026-12-24 R4 / D3「常态」用它存计时与历史最高（`custom['normal:state']）；
   * 字段可选：老存档没有它 = undefined（读出来按全 0 处理，不加存档版本号、不加迁移）。
   */
  custom?: Record<string, unknown>;
}

/** 一条"谁在什么时候倒下了"。只记复活需要的字段，不存整个单位对象。 */
/**
 * 留在地格上的一件东西（水雷、地雷、火场、遗迹……）。
 *
 * 为什么不塞进 `Tile`：`Tile` 是"地形"——它整局基本不变、每格都有、
 * 是地图本身；而这些东西是**战场上被放上去的**，可以没有、可以消失、
 * 可以被一方看见而另一方看不见。两者的生命周期和可见性都不一样，
 * 混进同一张表会让迷雾和存档都变复杂（见 core/marks.ts 的说明）。
 *
 * 不占地、不行动、没有回合，只是"这一格上有一件东西"：
 * 单位走进来时由它的 kind 决定发生什么，回合开始时也可以由 kind 结算。
 */
export interface Mark {
  id: string;
  /** 种类 id（core/marks.ts 的注册表；实现跟着扩展走） */
  kind: string;
  /** 谁放的。放过的人永远看得见自己的；别人要看"是否已发现" */
  owner: PlayerId;
  x: number;
  y: number;
  /**
   * 还能生效几次。不填 = 一直留着（比如火场、遗迹）。
   * 触发一次就 −1，减到 0 由引擎删掉——"删不删"不该让每个 kind 各自判断。
   */
  charges?: number;
  /** 对敌方隐藏。不填按 kind 的默认值 */
  hidden?: boolean;
  /** kind 自己的小数据（伤害、半径、回合数……），解释权归 kind */
  data?: Record<string, number>;
  /**
   * kind 自己的**任意**数据。核心不读、不解释，只负责让它跟着存档走。
   *
   * 和 `data` 的分工：`data` 是"一堆数"（伤害、半径），这条是"还得记住是谁、
   * 放在哪"这类**需要非数字**的东西。典型场景是「施法者移动后失效」——
   * 场得记住是谁放的、当时站在哪，`data` 只收数字就装不下单位 id。
   *
   * 约定和 `Unit.custom` / `Tile.custom` 一样：**键带自己的命名空间**
   * （修真包写 `custom.spell`），免得两个扩展撞同一个 key。
   */
  custom?: Record<string, unknown>;
}

export interface FallenRecord {
  owner: PlayerId;
  /** 兵种 id */
  type: string;
  /** 倒下的大致位置（复活时只写进战报，不限制落点） */
  x: number;
  y: number;
  /** 倒在哪一轮（`s.round`）——招魂按「最近 2 轮」比它（2026-12-18 第 8 节改） */
  turn: number;
  /** 已经被招魂拉起来过一次，不能反复拉 */
  revived?: boolean;
}

/** 一段时间裂隙：谁、什么时候回来、回到哪 */
export interface TimeGapRecord {
  /** 完整快照（复制回来用） */
  unit: Unit;
  /** 还剩几个自己的回合 */
  left: number;
  /** 回来时落在哪 */
  x: number;
  y: number;
  board?: BoardId;
}

/** 一次状态迁移的全部可能来源。新增玩法只在这里加分支。 */
type ActionBase =
  | { type: 'MOVE'; unitId: string; x: number; y: number }
  | { type: 'REBUILD'; unitId: string; cityId: string }
  | {
      type: 'ATTACK';
      unitId: string;
      targetId: string;
      x?: number;
      y?: number;
      /** 装甲：用哪件武器开火（不填就自动挑第一件能打的，再退到撞击） */
      weapon?: string;
    }
  | { type: 'SIEGE'; unitId: string; cityId: string; x?: number; y?: number; weapon?: string }
  /**
   * 产兵。source 是城市（cityId）或军营（unitId），两者选其一。
   * 军营是"前线的产兵点"，用的还是最近城市的时代科技。
   */
  | {
      type: 'RECRUIT';
      cityId?: string;
      unitId?: string;
      unitType: string;
      /**
       * 指定新兵出在哪一格。
       *
       * 只有水军真正需要：临水的城往往挨着好几片水（城角一片湖、另一侧一条河），
       * 不指定就永远从"列表里的第一格"下水，玩家想让它从另一侧绕过去也没办法。
       * 不填就按老规矩取第一格可用位置。
       */
      x?: number;
      y?: number;
    }
  /** 由建造单位在野外盖建筑：谁盖、盖什么、盖在哪 */
  | { type: 'BUILD'; unitId: string; unitType: string; x: number; y: number }
  /** 装甲装配：走到装配坞旁边，花一回合把模块装上（见 core/armor.ts） */
  | { type: 'MOUNT'; unitId: string; moduleId: string }
  /** 装甲拆卸：不花回合，退一半金币 */
  | { type: 'UNMOUNT'; unitId: string; moduleId: string }
  /**
   * 无双模式：花钱把一个单位顺着进化链推上去（2026-12-11）。
   *
   * **不占行动**——它是"花钱变强"，和升级城市同一类；代价由金币承担。
   */
  | { type: 'EVOLVE'; unitId: string; toType: string }
  /**
   * 用一件设备（装备在 `device` 槽里的主动道具）。
   *
   * 目标语义按模块自己声明：要选点的传 `x`/`y`（弹射钩索的落点）或
   * `targetId`（整备臂的友军），自动型的两个都不传。
   * 用设备会吃掉本回合的"非移动动作"（`acted`），所以和开火互斥。
   */
  | { type: 'USE_DEVICE'; unitId: string; deviceId: string; x?: number; y?: number; targetId?: string }
  /** 装甲整备：贴着装配坞补充能与额外生命，按缺口付金，占掉这座坞本回合的名额 */
  | { type: 'RECHARGE'; unitId: string }
  /** 航母：把甲板上第一架飞机放飞出去 */
  | { type: 'LAUNCH'; unitId: string }
  /** 航母：把贴身的这架飞机收进甲板（玩家手动，不再自动回收） */
  | { type: 'RECOVER'; unitId: string; planeId: string }
  /** 上船：相邻的陆军走进渡船的货舱 */
  | { type: 'LOAD'; unitId: string; cargoId: string }
  /** 下船：把货舱里的单位放到相邻的空地上 */
  | { type: 'UNLOAD'; unitId: string; cargoId: string; x: number; y: number }
  | { type: 'UPGRADE'; cityId: string }
  /**
   * 指挥官模式下排生产序列。
   *
   * 整条序列一次写进去（而不是一次加一个），是因为界面允许随时改动任意一格——
   * 用"设置"而不是"增删"，重发一次就天然幂等，也不用担心两边状态不同步。
   *
   * `sites` 与 `queue` 逐格对齐，写的是"这一格由哪座城/哪座军营产出"，
   * 空串或没传＝不指定（AI 自己挑最合适的产兵点）。排在「升级时代」那一格上时，
   * 它指的是"升这一座城"。
   */
  | { type: 'SET_ORDERS'; queue: string[]; sites?: string[] }
  /**
   * 指挥官模式：定这一方"怎么打"——策略与进攻方向。
   *
   * 和 SET_ORDERS 分开，是因为两者改的节奏不一样：序列是逐格调整（点一次加一格），
   * 策略是整场一句话（开局定一次、想起来才改）。合成一个动作的话，改策略要连带
   * 把整条序列重发一遍，联机时等于每次改策略都覆盖一次对面的进度。
   */
  | { type: 'SET_DIRECTIVE'; directive: OrderDirective }
  /**
   * 遣散/拆除：把自己场上的一个单位或建筑清掉，回收一部分造价。
   *
   * 存在的理由有两个：一是建筑会挡路（修歪了、把自己城门堵了），
   * 二是残局里一堆过时兵占着编制，不如换成钱。
   */
  | { type: 'DISBAND'; unitId: string }
  /** 英雄技能：谁放、放哪个 */
  | {
      type: 'HERO_SKILL';
      unitId: string;
      skillId: string;
      targetX?: number;
      targetY?: number;
      /**
       * 点在哪张图（2026-12-03）。**不传 = 施法者那张**。
       *
       * 跨图技能（轨道观测、轨道炮击、轨道空降）的落点和施法者不在同一张图，
       * 只带 `targetX/Y` 的话规则层没法知道"这个坐标是哪张图的坐标"——
       * 而格号不通用（地球 20 宽的 i=45 和空间站 5 宽的 i=45 不是一个位置）。
       * 老存档/老回放没有这个字段，按施法者的图处理，行为逐位不变。
       */
      targetBoard?: string;
      /** 需要输入值的技能（钉头七箭书猜年龄、呼名落马术报名号） */
      input?: string;
    }
  /**
   * 扩展自定义的"单位操作"（学法术、遗忘法术、传功……）。
   *
   * 核心不解释 `actionId`，只把它转交给扩展的 `onUnitAction`——这样加一类新操作
   * 不用往 `Action` 里长一个新分支，也就不会让 AI / 回放 / 联机各自漏一处。
   * 按钮由扩展的 `unitActions` 钩子自己列（见 expansions.ts），面板只管画。
   */
  | { type: 'UNIT_ACTION'; unitId: string; actionId: string }
  /** 把待落位的蛋放到这一格（不死鸟） */
  | { type: 'PLACE_EGG'; x: number; y: number }
  /** 认输：直接把胜利判给对方，不用把棋盘走完 */
  | { type: 'SURRENDER' }
  /**
   * 选卡：禁用对方（也禁用自己）一个兵种。
   *
   * 双方**同时**禁用、互不可见：提交后界面只显示"对方已 ban / 未 ban"，
   * 两边都交完才一起揭晓。这是竞技 BP 的通行做法——先 ban 的人不该被后手针对。
   */
  /**
   * 选卡：从"等待开局"进入"禁用"。
   *
   * 单开一个动作而不是"开局即禁用"，是为了给建房/邀请留出位置（见 DraftPhase 的说明）。
   */
  | { type: 'DRAFT_START'; at: number }
  /** 选卡：整轮跳过，这一局用全部兵种直接开打 */
  | { type: 'DRAFT_SKIP'; at?: number }
  | { type: 'DRAFT_BAN'; unitId: string; at?: number }
  /** 选卡：轮到谁选就选一个（顺序见 state.draft.order 的蛇形排法） */
  | { type: 'DRAFT_PICK'; unitId: string; at?: number }
  /**
   * 选卡超时兜底。
   *
   * `at` 是调用方的挂钟时间（epoch 毫秒），规则层用它和 deadline 对账：
   * 早于 deadline 的一律拒掉——这样"谁先点"不会决定结果，只有时间会。
   * 超时的处理：禁用期＝放弃这次禁用；选人期＝系统从剩余池里随机补一个。
   */
  | { type: 'DRAFT_TIMEOUT'; at: number }
  /**
   * 指挥官模式（双人热座）：提交自己这一批的生产计划。
   *
   * 热座是两个人轮流用同一台机器，所以"排五格 → 立刻执行"会把对面那一方
   * 变成纯观众。改成两步走：A 排完整批提交，机器交给 B，B 也提交之后
   * 才开始**按回合交替**推进这五回合（A1 B1 A2 B2 …）。
   * 提交本身**不推进回合**，只交换"轮到谁排"。
   */
  | { type: 'PLAN_COMMIT' }
  /**
   * 一批计划推完了，把提交标记清掉，让两边重新排。
   *
   * 单独一个动作而不是让 END_TURN 顺手清：清早了会在第 3 回合就把
   * "已提交"抹掉，界面立刻又能点提交，排队条和实际节奏就错位了。
   */
  | { type: 'PLAN_END' }
  /**
   * 对局中途开关一条世界规则（2026-12-20 R2 / D 步）。
   *
   * `ruleId` 可以是**扩展包 id**（整包开/关）也可以是**包的子条目 id**（只开/关那一条）。
   * 开关的结果写进 `state.config.expansionIds`；关掉只是该规则的钩子退出——
   * 已经落地的数值（城的耐久/护甲、起始金币…）不回滚，`state.unitTypes` 也不动。
   * 开包时补 `state.unitTypes` 与资源表，但**不补跑 `onMatchStart`**。
   */
  | { type: 'TOGGLE_RULE'; ruleId: string; on: boolean }
  | { type: 'END_TURN' };

/**
 * 一个动作 + 它发生在哪张图上。
 *
 * `board` 缺省是地球：旧存档、旧回放、以及所有单图玩法都不写这个字段。
 * 规则层在派发前必须校验"动作指向的单位/坐标真的在这张图上"——
 * 否则一张 7×7 空间站的坐标会被当成地球的 (3,4)，静默执行到完全无关的格子上。
 */
export type Action = ActionBase & {
  /** 这张图之外的图由扩展在运行时创建；缺省地球 */
  board?: BoardId;
};

/** 产兵的源头：城市，或者产兵建筑（军营 / 船坞 / 炼器炉……） */
export type ProduceSource =
  | { kind: 'city'; city: City }
  | { kind: 'camp'; camp: Unit };

/** 本次交锋的参战单位中，哪些已确认阵亡。 */
export interface CombatDefeats {
  attacker: boolean;
  target: boolean;
}

/** 规则引擎的返回结果：要么成功带新状态，要么失败带原因 */
export type ActionResult =
  | {
      ok: true;
      state: GameState;
      /** 这一步把撤回封死了（见 SkillDef.irreversible）：界面据此清空撤回栈 */
      irreversible?: boolean;
      /** MOVE 实际走过的锚点序列，包含起点和终点。 */
      movePath?: Array<{ x: number; y: number }>;
      combatDefeats?: CombatDefeats;
    }
  | { ok: false; reason: string };
