/**
 * 地形定义表 —— **每一种地形的"一张身份证"**。
 *
 * ── 为什么要有这张表 ──────────────────────────────────────
 *
 * 2026-12-03 之前，一种地形散落在 **9 张表**里：通行消耗、防御加成、中文名
 * （`config.ts`）、高度、视野（`height-terrain.ts`）、地图字符（`mapgen.ts`）、
 * 说明（`info.ts`）、气候（`seasons/field.ts`）、电脑读特征（`rl/features.ts`）。
 * 加一种地形要去九个地方各补一行，而且九张表都是 `Record<Terrain, …>` 全量表——
 * 于是**核心被迫为月球的地形填值**（"月壤 0、甲板 0、虚空 0"，注释里写着
 * "填 0 只是为了表完整"）。那就是"扩展的东西污染核心"最具体的形状。
 *
 * 现在每种地形只有一条记录：名字、走一格几点、防几、多高、看多远、地图字符、
 * 一句说明、**只出在哪张图**。要加一种地形，就在这里加一条。
 *
 * ── 这一批（步 2）只做"把散表收成一条记录" ──────────────
 *
 * 这一步**不改任何行为**：所有读表的地方都还在，只是表本身从"九张"变成"一张
 * 记录 + 由它派生出来的视图"。派生视图让老的 `CONFIG.terrainCost[地形]` 这种
 * 写法继续能用，行为逐字不变。
 *
 * ── 哪些地形属于核心、哪些属于扩展 ────────────────────────
 *
 * 判断标准：**"这张图会不会出现它"跟玩不玩某个扩展无关**，就属于核心。
 *   核心（9 种）：平原、森林、丘陵、水域、高山、桥、城市
 *                ＋台地、谷地、沼泽、沙丘、浅流（地形高差已并进本体，2026-12-03）
 *   太空包：月壤、环形山（月球）／甲板、破损舱段、虚空（空间站）
 *   海战包：深水
 *   修真包：阴影乱流
 *
 * 后面那三批这一批**只是登记归属**，数值原地不动；真正搬进各自的包是步 7。
 *
 * ── `图` 字段现在还没有消费方 ────────────────────────────
 *
 * `BoardTag` 说明"这种地形能出现在哪类图上"，现在**只是数据**：
 *   步 5 才拿它去做"每张图只生成自己的地形"。
 * 现在写下来的用处是让人一眼看出一格月壤是不是该出现在地球上。
 */

import type { Terrain, GameState, Unit, PlayerId } from './types.ts';
import type { AbilityApi } from './ability-hooks.ts';

/**
 * 地形能出现在哪类图上。
 *
 * · `earth`   —— 普通地表图（地球、以及以后的地表星球）
 * · `moon`    —— 月球
 * · `station` —— 空间站内部
 * · `shadow`  —— 世界阴面（修真）
 * · `sea`     —— 只有海战扩展改写出来的深水
 */
export type BoardTag = 'earth' | 'moon' | 'station' | 'shadow' | 'sea';

/**
 * 这种地形归谁：`core` = 本体；其余是**扩展 id 字符串**（`'space-age'`、`'naval'`、
 * `'cultivation'`、`'containment'`…）。
 *
 * 2026-12-20（R1 / A 步）从「`'core' | 'space' | 'naval' | 'cultivation'` 枚举」
 * 放开成字符串：新增一个带地形的扩展不用改核心类型。`terrainTableFor` 按
 * `expansionIds` 过滤时也只认这个字符串，不再写死 `owner === 'space'`。
 */
export type TerrainOwner = string;

/**
 * 这个「归谁」的名字，给人看的。
 *
 * `'core'` → 本体；其余是扩展 id——查 `expansionById(owner)?.name` 拿中文包名，
 * 查不到就原样返回 id。2026-12-20（R1 / A 步）起不再写「owner === 'space' ? 太空 : …」
 * 那串三目（加第四个包就得回来补一条）。
 *
 * 用动态 import 的方式拿 `expansionById` 会成环，所以这里只做一个最小回答：
 * 需要包名的地方（`resolveTerrainId` 的警告）由 `terrain-defs.ts` 调用方不依赖
 * 扩展表——这里直接写一个查表函数，由 `expansions.ts` 在模块底部注入
 * （`setOwnerLabel`）。见文件底部「归属标签」一节。
 */
let ownerLabel: (owner: string) => string = (owner) => owner;

/** 让 `expansions.ts` 在加载后调用：注入「扩展 id → 中文包名」的查询 */
export function setTerrainOwnerLabel(fn: (owner: string) => string): void {
  ownerLabel = fn;
}

function ownerLabelOf(owner: TerrainOwner): string {
  return owner === 'core' ? '本体' : ownerLabel(owner);
}

/**
 * 地形钩子的上下文（2026-12-20 R1 / E 步）。
 *
 * 照「能力」那套给地形一个 `hooks` 槽：想塞什么钩子就塞什么钩子。
 * 先给三个位置明确的时机（地形效果天然和"站在哪一格"绑定）：
 *   · `onEnter`     —— 有单位**踩进**这一格（落脚后）；
 *   · `onTurnStart` —— 站在这一格上的单位**回合开始**（自己的回合）；
 *   · `onLeave`     —— 有单位**走出**这一格（离开前）。
 */
export interface TerrainHookCtx {
  state: GameState;
  /** 钩子所属的地形（这条钩子挂在哪一种地形上） */
  terrain: Terrain;
  /** 触发它的单位（`onRoundStart` 没有触发单位，留 `null`） */
  unit: Unit | null;
  /** 当前玩家（`onTurnStart` / `onRoundStart` 时才有） */
  player?: PlayerId;
  /** 跟扩展钩子同一套能力接口（伤害、日志、查表都在里面） */
  api: AbilityApi;
}

/** 地形自己带的钩子（`TerrainDef.hooks`）；先给三个时机，见 `TerrainHookCtx` */
export interface TerrainHooks {
  onEnter?(c: TerrainHookCtx): void;
  onTurnStart?(c: TerrainHookCtx): void;
  onLeave?(c: TerrainHookCtx): void;
  /**
   * 地形级的「回合开始」（2026-12-22 献祭池）：**每回合轮到下一个玩家时调一次**，
   * 不管有没有单位站在上面——和 `onTurnStart`（站在这格上的那个单位自己的回合）不同。
   *
   * 用在地形要"自己按回合拍一次"的地方（献祭池：连续几回合没杀人就扩散 / 出收割者）。
   * 调的时候 `unit` 为 `null`。**每种正在用的地形调一次**（不是每格一次）——
   * 钩子自己扫全图算账（地形效果是"一片一片"的，不是"一格一格"的）。
   * 和 `onTurnStart` 同一拍：在扩展的 `onTurnStart` 之后、留痕结算之前。
   */
  onRoundStart?(c: TerrainHookCtx): void;
}

export interface TerrainDef {
  /** 地形 id（就是 `Terrain` 里的那个字符串） */
  id: Terrain;
  /** 中文名（界面显示） */
  name: string;
  /** 走进去消耗几点移动力；99 = 不可通行 */
  cost: number;
  /** 防御加成（算进守方护甲），可以是负数 */
  def: number;
  /** 高度（相对平原的层数）：高差俯射与爬坡都读它 */
  height: number;
  /** 视野修正：站在上面时自己看多远 */
  vision: number;
  /** 地图文本里的字符（存档、调试转储、地图导入导出） */
  char: string;
  /** 一句话说明（悬停 / 规则书） */
  note: string;
  /** 能出现在哪类图上（多个 = 都可以） */
  boards: readonly BoardTag[];
  /** 归谁 */
  owner: TerrainOwner;
  /**
   * **验收探针 / 测试地形**（2026-12-21）：不算真内容——规则照常认它（`terrainDefs` /
   * `TERRAIN_DEFS` 里有它），但界面不列出来（上帝模式地形笔刷、百科地形页、地形名表……）。
   * 和 `ItemDef.hidden` / `Expansion.hidden` 同一个写法。谁加新探针，就加这一行。
   */
  hidden?: boolean;
  /**
   * 是不是"地表层"的地形（相对"空间站内部"）。
   *
   * 空间站里铺的是甲板、没铺的是虚空；这两者在地表图上永远不会出现。
   * 现在只有两处会问这件事（画法的分层），所以先写成数据。
   */
  surface: boolean;
  /**
   * 谁能走进去 / 停上去（2026-12-20 R1 / B 步：地形自己回答「谁能过」）。
   *
   *   · `'ground'` —— 默认陆军能走（陆地、城、桥、月壤、甲板……）
   *   · `'water'`  —— 默认水军能走（水域、深水）
   *   · `'both'`   —— 两边都能（浅流：陆军涉水、水军滑过；桥面：双方都能踩）
   *   · `'none'`   —— 谁都不能（高山、虚空——航天员走虚空那种是兵种自己的豁免，不写这里）
   *
   * 兵种的例外（飞行掠水 `crossesWater`、穿墙 `terrainPhase`、两栖 `amphibious`、
   * 走虚空 `TERRAIN_STEP_ONE` 的 `void-walk`）仍在 `rules.ts` 的 `terrainWalkable` 那层判，
   * 不写在这里。
   */
  passage: 'ground' | 'water' | 'both' | 'none';
  /**
   * 说明卡（`info.ts` 的 `TERRAIN_INFO`）的特例文案（2026-12-20 R1 / D 步，可选）。
   *
   * 以前这些是 `info.ts` 里一个 `switch (d.id)` 点名几种地形写死的——加新地形只能
   * 落到 `default`。现在搬到地形自己身上：写了就覆盖默认推导的文案。
   *   · `cost`    —— 进入消耗一栏的措辞（比方说「不可通行」「2 移动力（陆军可涉水）」）
   *   · `defense` —— 防御加成一栏
   *   · `note`    —— 说明一句（比方说水域要带「相邻经济 +3 金」）
   */
  info?: { cost?: string; defense?: string; note?: string };
  /**
   * 斜俯视棋盘上这块地形的底色（2026-12-20 R1 / D 步，可选）。
   *
   * 没写的话界面用自带的配色表（`angled-board.ts` 的 `colors`）；写了就覆盖它
   * —— 扩展带来的新地形想有自己的颜色，写在这条定义里就行，不用改界面。
   */
  color?: string;
  /**
   * 地形自己的**副作用钩子**（2026-12-20 R1 / E 步，可选）。
   *
   * 地形效果不一定只是改几个数字（`cost`/`def`/`height`/`vision`）——
   * 有的要"每回合掉血""踩上去触发点什么"。这种效果写在 `hooks` 里，
   * 引擎在对应时机调（见 `TerrainHookCtx` 的三个时机）。
   * 第一个用户：修真包的「阴影乱流」每回合掉血。
   */
  hooks?: TerrainHooks;
  /**
   * **挂在这块地形上的能力 id**（2026-12-22 R4 / B 步：能力也能挂地形）。
   *
   * 和兵种的 `abilities` 一个写法：写能力 id，由 `terrain-ability.ts` 的调用器
   * 在对应时机把「地形上下文」喂给能力（只认能力里地形能理解的钩子：
   * `onEnter` / `onRoundStart` / `onUnitKilled`）。
   * 能力定义里要写 `mount: 'terrain'`（或 `'both'`）——只写 `'unit'` 的能力不会跑。
   */
  abilities?: string[];
  /**
   * **地形级的扩展沙盒**（2026-12-22 R4 / B 步）——和 `UnitTypeDef.traits` 同一个约定：
   * 核心**不读、不写、不解释**，只负责透传；键名必须带命名空间（`'containment:anomaly'`）。
   *
   * 第一个用户：收容包的「同一只收容物的多种形态」——地形 `sacrifice-pool` 写
   * `traits: { 'containment:anomaly': 'sacrifice-pool' }`，和兵种 `reaper`（也写同一个值）
   * 归成同一只收容物（螺旋路扫描"未进场"时按它判"这只收容物在不在场"）。
   */
  traits?: Record<string, unknown>;
}

/** 一部分地形的定义（核心自己那 12 种） */
export const CORE_TERRAIN_DEFS: readonly TerrainDef[] = [
  {
    id: 'plain',
    name: '平原',
    cost: 1,
    def: 0,
    height: 0,
    vision: 0,
    char: '.',
    note: '地形开阔，没有掩护。',
    boards: ['earth'],
    owner: 'core',
    surface: true,
    passage: 'ground',
    info: { note: '农民收益最高（+7）。开阔地，无掩护。' },

  },
  {
    id: 'forest',
    name: '森林',
    cost: 2,
    def: 2,
    height: 0,
    vision: -1,
    char: 'f',
    note: '树木丛生。',
    boards: ['earth'],
    owner: 'core',
    surface: true,
    passage: 'ground',
    info: { note: '伐木工收益最高（+12）。守方多 2 点护甲。' },

  },
  {
    id: 'hill',
    name: '丘陵',
    cost: 2,
    def: 3,
    height: 1,
    vision: 1,
    char: 'h',
    note: '崎岖不平，难以通行。',
    boards: ['earth'],
    owner: 'core',
    surface: true,
    passage: 'ground',
    info: { note: '牧民收益最高（+8）。全图最好的防守地形。' },

  },
  {
    id: 'water',
    name: '水域',
    cost: 99,
    def: 0,
    height: 0,
    vision: 0,
    char: '~',
    note: '泛指水域，浅深都算。',
    boards: ['earth'],
    owner: 'core',
    surface: true,
    passage: 'water',
    info: { cost: '不可通行', defense: '无加成', note: '只有水军能走，一格一步。相邻经济单位额外 +3 金。' },
  },
  {
    id: 'mountain',
    name: '高山',
    cost: 99,
    def: 0,
    /*
     * 2026-12-14 从 `Number.POSITIVE_INFINITY` 改成 3。
     *
     * 无穷是个**误用**：当初想表达的是"山是一堵墙，谁也别想站上去"，
     * 但墙这件事 99 的通行费已经说完了；高度是给"高差"用的尺子，
     * 一堵墙没有高度，只有"无穷"——而这个无穷会漏到所有拿高度算数的下游：
     * 天气按海拔算气温，无穷乘任何数还是无穷，高山恒等于 −40°C；
     * 以后要算"水汽爬坡"也一样会把平均算成 NaN。
     *
     * 为什么是 3 而不是 2：2 就和台地一样高了，"高山比台地还高"这件事
     * 从数字上就消失了；3 让"台地 → 高山"仍然是升一层，和山脚生成器
     * 那套"每圈差一层"的写法对得上。
     * 爬坡与俯射都碰不到它（不可通行、不会有人站在山上），所以这个数
     * **只影响天气**，改它对现有战斗手感一格都不动。
     */
    height: 3,
    vision: 0,
    char: '^',
    note: '连成脉的天险，任何单位都翻不过去，只能绕。',
    boards: ['earth'],
    owner: 'core',
    surface: true,
    passage: 'none',
    info: { cost: '不可通行', defense: '—', note: '连成脉的天险，只能绕或走隘口。' },
  },
  {
    id: 'bridge',
    name: '桥',
    cost: 1,
    def: 0,
    height: 0,
    vision: 0,
    char: '=',
    note: '架在水面上的建筑，供友军通行。',
    boards: ['earth'],
    owner: 'core',
    surface: true,
    passage: 'both',
    info: { note: '架在水面上的建筑，双向通行（双方都能穿过），船从桥下过，打掉变回水面。' },

  },
  {
    id: 'city',
    name: '城市',
    cost: 1,
    def: 3,
    height: 0,
    vision: 0,
    char: '.',
    note: '可产兵、可升级时代。耐久打空才会易主，攻陷时城内守军一起损失。',
    boards: ['earth'],
    owner: 'core',
    surface: true,
    passage: 'ground',
    info: { note: '可产兵、可升级。耐久打空变废墟，派兵入驻并付费才易主。' },

  },
  {
    id: 'plateau',
    name: '台地',
    cost: 2,
    def: 3,
    height: 2,
    vision: 2,
    char: 'P',
    note: '高处的平原。',
    boards: ['earth'],
    owner: 'core',
    surface: true,
    passage: 'ground',
    info: { cost: '2 移动力（爬坡另计）' },
  },
  {
    id: 'valley',
    name: '谷地',
    cost: 1,
    def: 2,
    height: -1,
    vision: -1,
    char: 'v',
    note: '更低的平原。',
    boards: ['earth'],
    owner: 'core',
    surface: true,
    passage: 'ground',
  },
  {
    id: 'marsh',
    name: '沼泽',
    cost: 2,
    def: 0,
    height: -1,
    vision: -1,
    char: 'w',
    note: '比平原低 1 层（走出去要爬坡）。烂泥拖脚：进去 2 点。芦苇高过人头，视野 -1，也没有任何掩护。',
    boards: ['earth'],
    owner: 'core',
    surface: true,
    passage: 'ground',
    info: { cost: '2 移动力', defense: '无加成' },
  },
  {
    id: 'dune',
    name: '沙丘',
    cost: 2,
    def: 1,
    height: 1,
    vision: 1,
    char: 'd',
    note: '比平原高 1 层。沙脊上射程 +1、视野 +1（看得远、也看得清），但几乎没有掩护——沙地上站谁谁明显。',
    boards: ['earth'],
    owner: 'core',
    surface: true,
    passage: 'ground',
  },
  {
    id: 'shallow',
    name: '浅流',
    cost: 2,
    def: -1,
    height: 0,
    vision: 0,
    char: 's',
    note: '水深刚过脚踝的漫水滩。',
    boards: ['earth'],
    owner: 'core',
    surface: true,
    passage: 'both',
    info: { cost: '2 移动力（陆军可涉水）' },
  },
  {
    id: 'void',
    name: '虚空',
    cost: 99,
    def: 0,
    height: 0,
    vision: 0,
    char: '#',
    /*
     * 虚空归**核心**（用户 2026-12-03 定），理由和它的语义有关：
     *   它代表的不是"一块地"，而是"这里什么都没有"。地表图上出现一格虚空，
     *   一定是哪里错了——这种"一眼就能看出不对"的性质，正是兜底值需要的。
     *
     * 它同时是**查不到归属时的兜底地形**（见 `resolveTerrainId`）：
     * 以前缺失的地形按平原处理，而平原看起来完全正常，坏数据会静默混过去。
     */
    note: '还没铺出来的空间：不可通行、不可建造。空间站里是待铺的舱位。',
    boards: ['station'],
    owner: 'core',
    surface: false,
    /*
     * 2026-12-20（B 步）：`passage` 写 `'ground'` 而不是 `'none'`——和改前
     * `passable('void')` 的行为逐位一致：改前它不在「water/deep/mountain 排除名单」
     * 里 → `terrainWalkable` 放行；真正挡住人的是 `cost = 99`（走不进去）。
     * 「太空步」那条豁免在 `stepCostInto` 的 `TERRAIN_STEP_ONE`（void → void-walk）
     * 把 99 改成 1，所以只能由带太空步的兵走进去——这一层不动。
     * 写成 `'none'` 会把太空突击队也一并挡在门外（测试`太空步`会红）。
     */
    passage: 'ground',
    info: { cost: '不可通行', defense: '—' },
  },
];

/**
 * 扩展地形定义**全部归各自的扩展包**（2026-12-20，收容物多样化重构 R1 / A 步）：
 *   · `deep` 深水   → 海军包 `NAVAL.terrainDefs`（`naval-packs.ts`）
 *   · `shadow` 阴影乱流 → 修真包 `CULTIVATION_PACK.terrainDefs`（`cultivation-packs.ts`）
 *   · 太空包四种      → `SPACE_AGE.terrainDefs`（`space/space-age.ts`）
 *
 * 以前这里还留着一张 `FOREIGN_TERRAIN_DEFS`（把 deep / shadow 写死在核心）——
 * 已删。核心只认 `CORE_TERRAIN_DEFS`（13 种），扩展地形由扩展在模块加载时
 * 通过 `registerTerrainDefs` 送进来，或者由 `terrainTableFor(expansionIds)`
 * 按「这一局开的扩展」并表（同样走 `registerTerrainDefs` 的登记）。
 *
 * 归属靠 `TerrainDef.owner` 字符串：`'core'` 或扩展 id（如 `'space-age'`、`'naval'`）。
 */

/**
 * 扩展贡献的地形定义登记处。
 *
 * 为什么需要这样一个"登记处"：扩展模块（`space/space-age.ts`）和核心的
 * `expansions.ts` 互相引用会成环。所以由扩展模块在**加载时**把自己那几条
 * 定义登记进来（见 `registerTerrainDefs`）。
 *
 * `TERRAIN_DEFS` 于是有两个身份：
 *   · **有扩展加载过**（正式打包的入口）→ 包含扩展地形，工具/界面可以按全表工作；
 *   · **只有核心加载**（纯规则测试、跑批脚本）→ 只有核心地形。
 * 这正是"核心不替扩展定义地形"要的样子：谁加载谁贡献。
 */
const EXTENSION_TERRAIN_DEFS = new Map<string, TerrainDef>();

/** 扩展在模块加载时调用：把自家地形定义交给核心 */
export function registerTerrainDefs(defs: readonly TerrainDef[]): void {
  let changed = false;
  for (const d of defs) {
    if (EXTENSION_TERRAIN_DEFS.get(d.id) !== d) {
      EXTENSION_TERRAIN_DEFS.set(d.id, d);
      changed = true;
    }
  }
  if (changed) {
    rebuildTerrainDefs();
    /* 新登记的地形要进「这一局地形表」的缓存；不清的话旧缓存会一直缺它 */
    terrainTableKey = null;
  }
}

function buildTerrainDefs(): Readonly<Record<Terrain, TerrainDef>> {
  const out = {} as Record<Terrain, TerrainDef>;
  for (const d of CORE_TERRAIN_DEFS) out[d.id] = d;
  for (const d of EXTENSION_TERRAIN_DEFS.values()) out[d.id] = d;
  return out;
}

/**
 * 全部已知定义，按地形名索引。
 *
 * **核心地形永远在里面**；扩展地形只在这个扩展的模块被加载过时才有。
 * 注意它是 `let`：扩展登记之后整张表会被重建一次（见 `registerTerrainDefs`）。
 */
export let TERRAIN_DEFS: Readonly<Record<Terrain, TerrainDef>> = buildTerrainDefs();

function rebuildTerrainDefs(): void {
  TERRAIN_DEFS = buildTerrainDefs();
}

/**
 * 查一种地形的**整条记录**。查不到说明调用方拿到了一个不存在的地形名，按平原兜底。
 *
 * 注意和下面的 `terrainDefOf`（防御加成）不是一个东西：那个返回一个数。
 */
export function terrainRecordOf(t: Terrain): TerrainDef {
  return TERRAIN_DEFS[t] ?? TERRAIN_DEFS.plain;
}

/**
 * 从定义表派生一张"地形 → 某个字段"的视图。
 *
 * 给 `config.ts` 那三张老表用（`terrainCost` / `terrainDef` / `terrainName`）：
 * 老代码继续写 `CONFIG.terrainCost[t]`，拿到的数来自 `TERRAIN_DEFS`。
 */
export function coreTerrainView<
  K extends 'cost' | 'def' | 'name' | 'char' | 'note' | 'height' | 'vision',
>(
  key: K,
): Record<Terrain, TerrainDef[K]> {
  const out = {} as Record<Terrain, TerrainDef[K]>;
  for (const d of Object.values(TERRAIN_DEFS)) out[d.id] = d[key];
  return out;
}

/**
 * 同 `coreTerrainView`，但名字不带"core"：给 `height-terrain.ts` 的高度表、
 * 视野表用。两张表对整个地形集合都要有值（包括月壤、甲板），
 * 所以这里遍历的是 `TERRAIN_DEFS` 全表，不是核心那 12 条。
 */
export function terrainDefView<K extends 'height' | 'vision'>(
  key: K,
): Record<Terrain, TerrainDef[K]> {
  return coreTerrainView(key) as Record<Terrain, TerrainDef[K]>;
}

/* ===========================================================================
 * 运行期：这一局的地形表 + 按图解析
 *
 * 2026-12-03 步 3。两件事：
 *
 *   1. **开局按来源拼一张表**（核心 + 开了的扩展带的，照兵种那套 `expansionUnitsFor`）；
 *   2. **读存档 / 回放 / 地图里的地形名时有兜底**：查不到归属不能静默变成平原。
 *
 * 为什么第 2 件事要紧：地形名是**存进存档的字符串**。以后把月壤搬进太空包、
 * 玩家再关掉太空包读老档，那一格就查不到主人了。以前这种格子会当平原——
 * 平原看起来完全正常，坏数据就静默混过去了。现在改成**虚空 + 记一条警告**：
 * 虚空在地表图上跑不动、打不着，一眼就能看出"这里有东西没认出来"。
 * ======================================================================== */

/** 这一局的地形表：地形 id → 定义 */
export type TerrainTable = Readonly<Record<string, TerrainDef>>;

/**
 * 拼出这一局的地形表：**核心 13 种 + 这一局开的扩展带来的**。
 *
 * 2026-12-20（R1 / A 步）：过滤条件从「`owner === 'space'` 且 id 以 space 开头」
 * 改成「`TerrainDef.owner` 等于这个扩展 id」。`terrainDefs` 由各扩展在模块
 * 加载时通过 `registerTerrainDefs` 登记（见 `Expansion.terrainDefs`）。
 *
 * 这里刻意**不 import expansions.ts**（会成环）。调用方把 `expansionIds`
 * 交进来，谁的 id 在 `expansionIds` 里、且登记过定义，就并进来。
 * 归属靠 `owner` 字符串（核心 = `'core'`，扩展 = 扩展 id）。
 */
/* 上一次按 expansionIds 拼出来的表（缓存，见 terrainTableFor） */
let terrainTableKey: string | null = null;
let terrainTableCache: TerrainTable = {};

export function terrainTableFor(expansionIds: readonly string[] = []): TerrainTable {
  /* 2026-12-20（R1 / C 步）：按 expansionIds 内容记住上一次（调用方传的是同一组时复用，不重建） */
  const key = expansionIds.join('\u0001');
  if (terrainTableKey === key) return terrainTableCache;
  const out: Record<string, TerrainDef> = {};
  for (const d of CORE_TERRAIN_DEFS) out[d.id] = d;
  const on = new Set(expansionIds);
  for (const d of EXTENSION_TERRAIN_DEFS.values()) {
    if (on.has(d.owner)) out[d.id] = d;
  }
  terrainTableKey = key;
  terrainTableCache = out;
  return out;
}


/**
 * 把一个地形名解析成这一局认识的地形。
 *
 * 三种情况：
 *   · 表里有 → 原样返回；
 *   · 表里没有、但**历史上存在过**（比如搬进太空包之后关了包）→ `void` + 警告；
 *   · 从来就没有过这个名字 → 也是 `void` + 警告。
 *
 * 两种情况打的话不一样，因为它们要人做的事不一样：前者是"这一局没开那个包"，
 * 后者是"这份存档/这张图写错了"。警告里带地形名，面板和跑批都能看见。
 */
export function resolveTerrainId(
  id: string,
  table: TerrainTable = TERRAIN_DEFS,
  onWarn?: (msg: string) => void,
): Terrain {
  if (table[id]) return id as Terrain;
  const known = (TERRAIN_DEFS as Readonly<Record<string, TerrainDef>>)[id];
  const msg = known
    ? `地形「${known.name}」属于「${ownerLabelOf(known.owner)}」，这一局没带它——按「虚空」处理（不可通行）`
    : `不认识的地形名「${id}」——按「虚空」处理（不可通行）`;
  onWarn?.(msg);
  return 'void';
}

/* ===========================================================================
 * "问地形"的三个入口（2026-12-03 步 4）
 *
 * 以前调用方写 `CONFIG.terrainCost[地形]` / `CONFIG.terrainName[地形]`——
 * 那是"手里攥着一张全量表去查"。表是全的，所以核心必须认识每一种地形
 * （包括月壤、甲板），那是扩展污染核心的形状。
 *
 * 改成三个函数之后，调用方问的是"这种地形叫什么、走一格几点"，
 * **核心不需要认识任何具体地形**：它只在运行期拿一个字符串来问。
 *
 * 名义上仍然是查 `TERRAIN_DEFS`——这一批还没搬包（步 7 才搬），
 * 所以函数内部还是那张全表。区别在于**调用方不再需要那张表**：
 * 步 7 之后表会按来源分化，函数的签名一个字都不用改。
 * ======================================================================== */

/** 地形的中文名。查不到就原样返回那个字符串（别把坏名字吞成"平原"） */
export function terrainNameOf(t: Terrain | string): string {
  return (TERRAIN_DEFS as Readonly<Record<string, TerrainDef>>)[t]?.name ?? String(t);
}

/**
 * 地形自己回答「陆军能不能走进去」（2026-12-20 R1 / B 步）。
 *
 * 替代原来的 `config.ts` 里的 `passable()`（那个函数写死 `t !== 'water' && t !== 'deep'
 * && t !== 'mountain'`，已删）。现在读地形定义上的 `passage`：
 *   · `'ground'` / `'both'` → 能走；`'water'` / `'none'` → 不能走。
 * 认不出来的地形按不能走（宁可过不去，不可静默放行坏数据）。
 */
export function terrainPassable(t: Terrain | string | null | undefined): boolean {
  if (t == null) return false;
  const p = (TERRAIN_DEFS as Readonly<Record<string, TerrainDef>>)[t]?.passage;
  return p === 'ground' || p === 'both';
}

/**
 * 地形自己回答「水军能不能停上去」（2026-12-20 R1 / B 步）。
 *
 * 替代原来的 `config.ts` 里的 `navigable()`（写死四种水面，已删）。
 * 读地形定义的 `passage`：`'water'` / `'both'` → 能停；认不出来 → 不能停。
 */
export function terrainNavigable(t: Terrain | string | null | undefined): boolean {
  if (t == null) return false;
  const p = (TERRAIN_DEFS as Readonly<Record<string, TerrainDef>>)[t]?.passage;
  return p === 'water' || p === 'both';
}

/**
 * 走进去消耗几点移动力；99 = 不可通行。
 *
 * `null` / `undefined` 表示"没有这一格"（棋盘外、空格表）：同样返回 99。
 */
export function terrainCostOf(t: Terrain | string | null | undefined): number {
  if (t == null) return 99;
  return (TERRAIN_DEFS as Readonly<Record<string, TerrainDef>>)[t]?.cost ?? 99;
}

/** 地形给守方的防御加成（算进护甲），可以是负数 */
export function terrainDefOf(t: Terrain | string | null | undefined): number {
  if (t == null) return 0;
  return (TERRAIN_DEFS as Readonly<Record<string, TerrainDef>>)[t]?.def ?? 0;
}

/** 地形的高度（相对平原的层数）；认不出来的按 0（和平原一样高） */
export function terrainHeightOf(t: Terrain | string | null | undefined): number {
  if (t == null) return 0;
  return (TERRAIN_DEFS as Readonly<Record<string, TerrainDef>>)[t]?.height ?? 0;
}

/** 地形给脚下单位自己的视野修正 */
export function terrainVisionOf(t: Terrain | string | null | undefined): number {
  if (t == null) return 0;
  return (TERRAIN_DEFS as Readonly<Record<string, TerrainDef>>)[t]?.vision ?? 0;
}

/* ===========================================================================
 * 每张图只生成自己的地形（2026-12-03 步 5）
 *
 * 以前"地球能不能长月壤"靠**约定**：生成器不画，就当作不会出现。
 * 但那是脆的——生成器多写一行、或者以后给火星抄月球生成器时漏改一句，
 * 地球上就会冒出一格月壤，而它在地球上根本没法解释（高度、气候都没定义）。
 *
 * 现在把约定变成数据：`TerrainDef.boards` 写着"这种地形能出现在哪类图上"，
 * 生成器出图之后**统一过一遍筛子**（`clampTerrainsForBoard`）：
 * 不属于这张图的，一律降成这张图的"填充地形"（地球是平原）。
 *
 * 为什么是"出图之后过筛"而不是"生成时就不画"：
 *   前者是一个**唯一出口**，不管地形来自撒点、地貌生成器还是手绘，
 *   都走同一条检查；后者要在每个生成分支里各写一次，漏一个就漏一个。
 * ======================================================================== */

/** 一张图（或它的类型）允许出现哪些地形 */
export function terrainIdsForBoard(boards: readonly BoardTag[]): Set<Terrain> {
  const out = new Set<Terrain>();
  for (const d of Object.values(TERRAIN_DEFS)) {
    if (d.boards.some((b) => boards.includes(b))) out.add(d.id);
  }
  return out;
}

/**
 * 这一类图上"不属于它"的地形该变成什么 —— 一律**平原**。
 *
 * 为什么不填虚空：地表图是一张连续的地面，掉一格变成虚空的话，那一格
 * 既走不过去也建不了东西，玩家会以为地图坏了。虚空留给"读档时认不出地形"
 * 那种真异常（步 3），两件事分开。
 */
function fillTerrainFor(_boards: readonly BoardTag[]): Terrain {
  return 'plain';
}

/**
 * 把一张图的地形筛一遍：不属于这张图的降成填充地形。
 *
 * 返回"改了几格"，调用方可以拿它报警（生成侧出现非 0 就是有地方写错了）。
 *
 * @param grid  地形数组（会被**原地改**）
 * @param boards 这张图允许的地形类别
 * @param onDrop 每降一格调一次（地形名 + 格号），用来打警告/写测试
 */
export function clampTerrainsForBoard(
  grid: Terrain[],
  boards: readonly BoardTag[],
  onDrop?: (t: Terrain, index: number, fill: Terrain) => void,
): number {
  const allowed = terrainIdsForBoard(boards);
  const fill = fillTerrainFor(boards);
  let changed = 0;
  for (let i = 0; i < grid.length; i += 1) {
    const t = grid[i]!;
    if (allowed.has(t)) continue;
    grid[i] = fill;
    changed += 1;
    onDrop?.(t, i, fill);
  }
  return changed;
}
