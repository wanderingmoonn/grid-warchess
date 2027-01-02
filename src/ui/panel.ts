import type { OrderSnapshot } from './unit-orders.ts';
import { isNaval } from '../core/naval.ts';
import { formatBindingParts, formatShortcut, getKeybinding, type ShortcutActionId } from './keybindings.ts';
import { readyUnits } from './board-tactics.ts';
import { layerName } from './unit-stack.ts';
import type { ChallengeEvalResult } from '../core/level-challenges.ts';
import { challengeCostMultiplier, isRisingCostActive, isProductionOverheatActive } from '../core/level-challenges.ts';
import { hasRarity, itemRarity, rarityLabel } from '../core/roguelike/items.ts';
import type { RosterUnit } from '../core/roguelike/run-state.ts';
import { zoneById } from '../core/roguelike/zones.ts';
import { raidExp } from '../core/roguelike/exp.ts';
import { campaignEconomyGold, riverEconomy } from '../core/campaign-economy.ts';
import { canPreviewDefense, cityBudget, rebuildPreview, type CityBudget } from '../core/campaign-defense.ts';
import { budgetPanel, spendingHint, defenseCard } from './campaign-choices.ts';
import { mineGold } from '../core/campaign-mines.ts';
import { earthW, earthH, earthTiles, coversTile } from '../core/query.ts';
import { TERRAIN_DEFS, terrainNameOf, terrainPassable, terrainNavigable } from '../core/terrain-defs.ts';
import { bridgeAt, surfaceTerrain, isBridgeDef } from '../core/bridges.ts';
import { bridgeDisplayName } from './bridge-style.ts';
/**
 * 侧栏面板。
 *
 * 原则：只展示 playerView 过滤后的信息。
 * 迷雾下"敌方还剩几个单位""对方金币多少"这类全局统计一律不显示，
 * 否则迷雾就白做了。城市归属和耐久是公开信息（城墙就在那儿）。
 */

import {
  CATEGORY_NAME,
  CONFIG,
  UNIT_TYPES,
  ORDER_UPGRADE,
  buildCostOf,
  eraDef,
} from '../core/config.ts';
import { canPay, costLabel, resOf, resourceById, resourceName, resourceShort } from '../core/resources.ts';
import {
  evolutionRoutes, evolutionsFrom, isMusou, isMusouPeakType, isMusouPlayer,
  musouAllowsProduce, musouBonusSize, musouCityHealPct,
} from '../core/musou/rules.ts';
import {
  buildListOf,
  groupBuilds,
  BUILD_GROUP_LABEL,
  type BuildList,
} from '../core/build-list.ts';
import { holdOf } from '../core/carry.ts';
import { attrsOf, boardIdOf, boardOf, EARTH } from '../core/board.ts';
import { hazardLinesOf, hazardListOf } from '../core/hazard.ts';
import type { BoardId, ItemDef } from '../core/types.ts';
import { carrierBlock } from './carrier-block.ts';
import { foldLimit, foldRows } from './list-fold.ts';
import { draftedCardsHtml } from './draft-panel.ts';
import { uiIcon } from './icons.ts';
import { unitThumbHtml } from './unit-thumb.ts';
import {
  MODULES,
  canMount,
  canRecharge,
  canUseDevice,
  chargesLeft,
  deviceTargetOf,
  devicesOf,
  energyBreakdown,
  fitsFrame,
  moduleSpecText,
  modulesOf,
  offlineModules,
  rechargeQuote,
  unitDraw,
} from '../core/armor.ts';
import { canProduce, isProducer, produceEveryTurns, productionEraFor } from '../core/produce.ts';
import { ASCEND, ASCEND_NEED, ASCEND_PRICE, CONFUSION, GATE, GATE_ABILITIES, PANTHEON, PRAYER, SEND, SEND_CAP, SEND_RADIUS, SUMMON, TEMPLE, signOf } from '../core/gods/data.ts';
import { faith, invocationProblem, owns, productionBlocked, slotSummary } from '../core/gods/faith.ts';
import { expansionById, expansionNameOf, unitSourceOf, activeExpansions, ruleOn, type UnitActionOption } from '../core/expansions.ts';
import { allyAuraOf } from '../core/auras.ts';
import { bagOf, canPickUp, isItemActive, itemDefOf, itemsOf, slotNameOf } from '../core/items.ts';
import { useItemActionId, dropItemActionId, useVerbOf, dropModeOf, isItemDrop } from '../core/item-actions.ts';
import { abilityById, applyBaseStatModifiers, hasFlag, hatchSpecOf, buildPowerSpecOf } from '../core/ability-registry.ts';
import { hidesTerrainInFog } from '../core/blackout.ts';
import { canUseType, eraWindowOk, upgradeUnlocks } from '../core/draft.ts';
import { PACK_ALL, packLabel, packOk, packRow, ERA_ALL, eraChipRow, eraLabel, eraOk } from './packs.ts';
import { buildMatchReport, type ReportSide } from '../core/report.ts';
import type { PlayerView } from '../core/fog.ts';
import {
  describeTerrain,
  describeUnit,
  ELEMENT_EFFECT,
  TERRAIN_INFO,
  unitPanelNoteLines,
  unitStatLine,
} from '../core/info.ts';
import {
  airLayer,
  buildAuraRateOn,
  underwaterLayer,
  attacksLeftOf,
  attacksPerTurn,
  splashRadiusOf,
  splashRatioOf,
  citiesOf,
  cityById,
  cityName,
  canAttack,
  canMove,
  isArmed,
  movePower,
  underConstruction,
  cityRegenOf,
  cityGarrison,
  cityTiles,
  disbandRefundOf,
  distToCity,
  distBetweenUnits,
  effectiveRange,
  effectiveStats,
  elementOf,
  heroBlocked,
  maxHpOf, 
  hasQuit,
  isEliminated,
  orderedStatuses,
  STATUS_REGISTRY,
  activeSkillsOf,
  ordersOf,
  produceAt,
  recruitResCost,
  productionQuote,
  recruitSpawnCells,
  rebuildCost,
  rebuiltCityHp,
  mineCount,
  mineOccupant,
  rebuildProblem,
  cityDefenseAfterUpgrade,
  cityIncomeOf,
  cityUpgradeRestriction,
  incomeResOf,
  musouBountyFor,
  musouCityUpgrades,
  musouRevivalOptions,
  musouEvolutionRestriction,
  unitYield,
  adjacentToWater,
  unitsOf,
  utype,
  unitDisplayName,
  adjacentRequirementText,
  heightOfTerrain,
  hidesInFog,
  hiddenFromAllFoes,
  sameTeam,
  teamNameOf,
  unitAbilityIdsOf,
} from '../core/rules.ts';
import { upgradeTargetOf } from '../core/era-routes.ts';
import { godFogOff, godFreeMount, seatsOf } from '../core/types.ts';
import { skillsOf as skillsOfQuery } from '../core/query.ts';
import { abilityGrantedSkills } from '../core/containment/common/skill-grant-hook.ts';
import { CANDY_EAT_COUNT_KEY } from '../core/containment/candy/data.ts';
import type { City, GameState, PlayerId, ProduceSource, ResourceId, Unit, UnitTypeDef } from '../core/types.ts';
import { ELEMENT_NAME } from '../core/types.ts';
import { evolutionDescription, evolutionTree } from './musou-preview.ts';
import { cycleOfDef } from '../core/magic-fields.ts';
import { manualTermLocked } from '../core/manual-lock.ts';
import { CHAPTERS } from '../levels/chapters.ts';
import { clearedSet, readProgress } from '../storage/chapter-progress.ts';
import { clearedLevelIds } from '../core/chapter.ts';

/**
 * 现在已通关的关卡 id 集合（2026-12-30）。
 *
 * 面板里的机制词条（地形卡的能力芯片 / 单位卡的能力说明）要和规则书/百科同一把尺子：
 * 没解锁的词条**一个字都不露**（不显示名字、不给悬停提示）。读 localStorage 的通关记录，
 * 和 `main.ts` 调 `openEncyclopedia` 时传的是同一份。拿不到存储（jsdom/单测没挂）
 * 就当一关没通——宁可多锁，不能泄题。
 */
function clearedLevelSetNow(): ReadonlySet<string> {
  try {
    return clearedLevelIds(CHAPTERS, clearedSet(readProgress(localStorage)));
  } catch {
    return new Set();
  }
}

/**
 * 星图面板要显示的内容。
 *
 * 这里只放"已经算好的几行字"，不把星图数据整个丢进面板：
 * 节点/航线的取数在 `main.ts` 里做（它才知道星图视图选中了谁），
 * 面板只负责画。少一层猜，就少一处"面板读不到星图"的耦合。
 */
export interface StarPanelInfo {
  kind: 'node' | 'lane';
  title: string;
  lines: string[];
  /**
   * 能去的地方：节点自己 + 它轨道上停泊的空间站。
   *
   * 用列表而不是单个 `goBoard`：一个星球可能停着好几座站，
   * 玩家在星图上点它，本来想去的可能就是其中某一座。
   */
  goto?: Array<{ label: string; board: string }>;
}

export interface PanelInput {
  /** null 表示当前不可下令。独立面板未提供快照时由本方视图计算。 */
  orders?: OrderSnapshot | null;
  /** 与棋盘共用的孵化提示，不能从裁剪过的可见单位反推落点。 */
  eggHint?: { title: string; hint: string };
  reliefHint?: string;
  rogueUnit?: RosterUnit;
  view: PlayerView;
  /**
   * "我"是哪一方的席位。
   *
   * 2026-12-14 G1：上帝模式是「两边都不是我」→ **`null`**。
   * 面板里所有"我的"判断（`mine`、`myTurn`、`s.players[me]`）都要先确认
   * `me !== null` 或者走 `spectator` / `readOnly` 那条已经被守住的路径。
   * 以前上帝模式返回 `state.current`，面板把它当"我的"用——那是错的。
   */
  me: PlayerId | null;
  selectedUnit: Unit | null;
  selectedCityId: string | null;
  /** 点空地时选中的地形，用来显示地形说明 */
  selectedTile: { x: number; y: number } | null;
  /**
   * 选中的是单位时，**它站的那一格**（点有物品的格子被单位占了，也要能看到地上的物品）。
   * 不传 = 退回 selectedTile（空地时用）。`selectedTile` 仍然是"空地时选的那格地形"。
   */
  selectedUnitTile?: { x: number; y: number } | null;
  /** 星图上选中的节点/航线（null = 没开星图，或者星图上什么都没选） */
  star?: StarPanelInfo | null;
  /**
   * 当前正在看哪张图。
   *
   * 地形卡必须按它取格子：`selectedTile` 只是"这张图上的 (x,y)"，
   * 拿地球的宽度去算格号，在月球/空间站上会取到**地球上同一坐标**的地形。
   */
  activeBoard?: BoardId;
  /**
   * 强制模式的当前档位（null = 没开）。
   *
   * 它是**持续**的模式，不是"给下一次点击上膛"：开着的时候棋盘上的点击
   * 只按这一个动词解释，不选中、不下别的指令，再点一次按钮才退出。
   * 和按住 Alt/Shift 是两条路——键盘党按修饰键（一次性），
   * 触屏和鼠标党点这两个按钮。状态放在 main 里，面板只负责显示"现在是哪一档"。
   */
  forceMode?: 'move' | 'attack' | null;
  combatInspectMode?: boolean;
  combatTargetCount?: number;
  battleStatusInHeader?: boolean;
  /**
   * 「操作」说明卡是不是展开着。
   *
   * 那张卡是给第一次玩的人看的：五段话，每段都在教一个基本操作。可它**每回合
   * 都在**，对已经会玩的人就是一块占着侧栏的文字墙——真正要看的"战报"被挤到
   * 下面去了。所以默认收起，展开状态由 main 记着（面板每帧重建，记在这里才不会
   * 一刷新就弹回去）。
   */
  opsOpen?: boolean;
  /**
   * 「操作」说明卡的正文（可选）。
   *
   * 主对局不传，用下面那段默认文案；肉鸽传自己的——它的战斗里没有城、
   * 没有生产与升级，照抄默认文案会教玩家去点不存在的按钮。
   * 传进来的必须是**已经拼好的 HTML**（内部由调用方负责转义）。
   */
  opsHtml?: string;
  /**
   * 「战报」卡是不是展开着。
   *
   * 和「操作」卡同一个理由，但更彻底：战报每回合都在长，而玩家真正在读它的时候
   * 是"这一回合到底发生了什么"——不是每一步都要盯着。它排在侧栏最下面，
   * 常驻展开等于把「结束回合」和「认输」一路顶出屏幕。
   */
  logOpen?: boolean;
  /**
   * 长列表里哪些「还有 N 种」是展开着的（键是 `recruit:<城/营 id>:<分组>`）。
   *
   * 和 `logOpen` 同一个理由：面板每帧整块重建，`<details open>` 是 DOM 上的状态，
   * 重建一次就没了。所以开合记在 main 那边，渲染时按这个集合把 `open` 加回去。
   * 用集合而不是一个布尔，是因为一座城有三个类别分组，各开各的。
   */
  openFolds?: ReadonlySet<string>;
  /** 撤回栈里还有没有东西（联机局提交过也会清空）；不传按 false 处理 */
  canUndo?: boolean;
  /**
   * 场上搜索框里的字（2027-01-01 用户）：一个框搜兵种 / 地形 / 物品，
   * 命中格由棋盘高亮（`BoardUi.searchTiles`）。只在普通面板战场概览里显示。
   */
  fieldSearchQuery?: string;
  /** 场上搜索命中的格子数（0 = 没搜或没命中；给搜索框旁边的计数用） */
  fieldSearchHits?: number;
  /** 回合提示音的音量（0~1），按钮上直接显示档位 */
  chimeVolume?: number;
  /**
   * 产兵搜索框里的字。
   *
   * 高时代一屏能站四十多个兵种，靠滚动找"长弓手"要翻半天。
   * 这里只做**过滤**，不改变"能买什么"——可买集合仍然由时代和编制决定。
   */
  recruitQuery?: string;
  /**
   * 按扩展包筛选产兵列表。
   *
   * 空串 = 全部；`core` = 原版兵种；其它值是扩展 id。
   * 和搜索框是"与"的关系：搜 "弓" + 只看「奇想·骑士」，就是那个包里名字带弓的。
   */
  recruitPack?: string;
  /**
   * 按时代筛选产兵列表（`ERA_ALL` = 不筛）。
   *
   * 和生产无关：时代窗口决定"能造什么"，这里只决定"看得到什么"。
   * 和扩展包、搜索框都是**与**的关系——三个条件叠在一起才是最终那一屏。
   */
  recruitEra?: number;
  /**
   * 扩展按钮区（宗门大殿的 78 门法术、藏经阁的研读清单……）的搜索词。
   *
   * 和产兵那个分开存：两处同时存在的情况没有，但**切换选中**很频繁——
   * 搜"回血"搜到一半点了个兵，回来时不该把刚打的字弄丢，也不该让产兵列表
   * 跟着被搜空。
   */
  actionQuery?: string;
  /**
   * 扩展按钮区按哪一档筛（空串 = 全部）。
   *
   * 取值由扩展给（修真包现在是"最低境界"），界面只负责配对。换了单位、
   * 这一档不存在时按"全部"处理——否则会留下一屏永远为空的死筛选。
   */
  actionFilter?: string;
  /**
   * 战报用谁的眼睛看：给一个 PlayerId 就只看这一方（+ 公开的战损），
   * 给 null 就是全都看得见。不传按"全都看得见"处理。
   *
   * 为什么要和 `me` 分开：热座是一台机器两个人轮流玩，
   * 谁都没有理由被蒙在鼓里，那时候 me 仍然是某一方，但战报该全给。
   */
  logSide?: PlayerId | null;
  /**
   * 正在给水军选下水点：给的是"正在等位置的那个兵种"。
   *
   * 临水的城挨着好几片水时，光按产兵按钮不知道该从哪片下水，所以先上膛、
   * 把可选格点亮，玩家点哪格就从哪格出。这个字段只用来写提示语。
   */
  spawnPick?: { type: string } | null;
  /**
   * 观战位：两边都不归我。
   *
   * 只有这一条开关是不够的——必须**同时**让 `mine` 全线失效，
   * 否则 me()='A' 会让 A 方的单位长出一整排"产兵/建造/拆除"按钮，
   * 点下去再被规则挡住，体验上等于一个坏掉的界面。
   */
  spectator?: boolean;
  roomStatus?: string;
  /**
   * 这一眼是不是**看全图**（界面层 `viewNow()` 算出来的 `reveal`：双 AI 观战、
   * `showAll`、上帝模式 fogView=off）。扩展的格子「说明」靠它决定要不要给出
   * 只有看得全的人该看的信息（如曲速泡的传送点）。不传 = false。
   */
  reveal?: boolean;
  /**
   * 复盘回放：这是在**看别人的棋**，不是在对局里。
   *
   * 行为上等价于观战（`readOnly` 全线生效），但文案要分开：
   * 说"观战中"会让玩家以为有人在对面坐着；复盘里既没有对手也没有回合，
   * 只有"这是第几步"。所以这一位只改提示语，不改权限。
   */
  replay?: boolean;
  limitedReplay?: boolean;
  /**
   * 指挥官模式：走位与开火归 AI，棋盘只剩"看"。
   *
   * 和 spectator 一样让 `mine` 全线失效（否则己方单位会长出一整排按钮，
   * 点下去再被规则挡住，等于一个坏掉的界面），区别只在提示文案：
   * 观战是"两边都不归我"，指挥官是"归我，但这一手不亲自下"。
   */
  commander?: boolean;
  /**
   * 参谋部正在批量执行（指挥官模式）。
   *
   * 这段里"结束行动"那个按钮要换成进度/中断状态：批处理自己会推进回合，
   * 这时候再让人点一次"结束行动"就是两只手同时推同一扇门。
   */
  commanderRunning?: boolean;
  /** 一批打几个回合：单机 5、联机 1（对面是人的时候只推自己这一回合） */
  commanderRounds?: number;
  /**
   * 双人热座指挥官：两个人轮流用同一台机器，所以底栏那颗按钮是「提交作战计划」，
   * 而不是「执行 5 回合」——两边都交完才开推。
   */
  planHotseat?: boolean;
  /** 自己这一批交了没有（热座模式用来把按钮文案换成「已提交，等对方」） */
  planReady?: boolean;
  /**
   * 结算卡上的「对局数据」区块。只有一局打完才传，别的时候是 undefined。
   *
   * 默认关：上传对局数据这件事必须玩家自己勾、自己点，
   * 而且点之前得先看见"要交出去的是哪些东西"。
   */
  report?: PanelReport;
  /**
   * 这一局打完了，可以出战报卡。
   *
   * 为什么不复用 `report` 那个开关：结算卡有三条排除（沙盒 / 观战位 / 还在打），
   * 其中「沙盒」正是上帝模式——那偏偏是自家玩得最多的地方。把战报卡挂在 `report`
   * 上，等于"越常用的模式越看不到产出"。这两个区块的可见条件本来就不该是同一个。
   */
  battleCard?: boolean;
  /**
   * 上帝模式（2026-12-14 G4）：侧栏顶部的标签页当前停在哪个。
   *
   * 只有上帝模式传（非上帝模式是 `undefined`，侧栏没有标签页）。
   *   · `'panel'` = 战场概览（普通面板的卡片，默认页）；
   *   · `'shelf'` = 兵种货架；
   *   · `'world'` = 世界修改（地形笔刷 + 纬度/手数，2026-12-14 22:54 用户加的第三页）。
   */
  godTab?: 'panel' | 'shelf' | 'world' | 'items';
  /**
   * 上帝模式第一级页签（两级页签）：
   *   · `'normal'`（缺省）= 普通面板 —— 里面是「详情｜背包 / 装备」，也就是非上帝模式看到的东西；
   *   · `'god'` = 上帝面板 —— 里面是「世界修改｜兵种货架｜细则修改」这些上帝权能。
   *
   * 只在上帝模式（`godTab !== undefined`）有意义。
   */
  godTop?: 'normal' | 'god';
  /**
   * 上帝模式开着没（`state.config.godMode`）。侧栏格子「说明」里"只有看全图的人该看"的
   * 信息（如曲速泡的传送点）靠它 + `reveal` 判断。不传 = 没开。
   */
  god?: boolean;
  /**
   * 兵种货架的 HTML（`godShelfHtml(godUi())` 的结果；main 那边拼好传进来）。
   *
   * 只在 `godTab === 'shelf'` 时用。传字符串而不是在这里 import 上帝模式的
   * UI 模块：panel.ts 是"普通面板"的通用件，不该反过来依赖 god-panel。
   */
  godShelf?: string;
  /**
   * 「世界修改」页的 HTML（`godWorldHtml(godUi())`）——只在 `godTab === 'world'` 时用。
   *
   * 2026-12-14 22:54 用户：地形笔刷 / 纬度手数从顶部工具栏收进这里。
   */
  godWorld?: string;
  /**
   * 「细则修改」页（`godItemsHtml(godUi())`）——只在 `godTab === 'items'` 时用。
   */
  godItems?: string;
  /**
   * 单位侧栏的标签页（模仿上帝模式的页签，把背包/装备单开一页）：
   *   · `'base'`（缺省）= 基础信息（抬头 / 行动徽章 / 血条 / 状态行 / 属性网格）；
   *   · `'action'` = 动作（攻击预览 / 技能 / 单位动作 / 进阶 / 单位管理 / 说明等基础信息以外的一切）；
   *   · `'pack'` = 背包 / 装备（装备格、丹药列表、装甲装配、脚下物品）。
   * 只在选中单位时有意义；选中城市/地形时不传。
   */
  unitTab?: 'base' | 'action' | 'pack';
  /**
   * 装甲装配面板当前选中的槽位：
   *   · `'main' | 'sub' | 'plate' | 'pack' | 'system' | 'device'` = 聚焦单个插槽，
   *     先点上方插槽卡再在下方选该槽装备，避免整页长列表来回滚动；
   *   · `'all'`（或省略）= 展示全部槽位。
   */
  armorSlot?: 'all' | 'main' | 'sub' | 'plate' | 'pack' | 'system' | 'device';
}

export interface PanelReport {
  /** 「允许发送结算战报」这个开关本身，存在本机、跨对局保留 */
  optedIn: boolean;
  status: 'idle' | 'sending' | 'done' | 'failed';
  /** 上传结果的具体结论，原样显示——不要只说"出错了" */
  note?: string;
  /** 失败之后玩家还能做什么 */
  howTo?: string;
  /**
   * 这一局有没有逐回合摘要，以及规模。
   *
   * 空字符串 = 这局没开详细记录（只交终局快照）。有值时显示成一行，
   * 让玩家知道"我同意交的东西比上次多了什么"，而不是悄无声息地变大。
   */
  detail?: string;
}

interface PanelCard {
  key: string;
  html: string;
}

interface RenderedCard {
  html: string;
  node: Element;
}

const panelCards = new WeakMap<HTMLElement, Map<string, RenderedCard>>();

/**
 * 「这两个 html 结构一样、只差几个字」——只认 `footer` 这张卡片。
 *
 * ── 为什么要这个（2026-12-05 用户第二次报的）──────────────────────
 *
 * 用户报「结束回合按钮看不见但能点」，自己试出了路径：点兵种看信息之后。
 *
 * 根因不在 CSS：`renderPanel` 是按"html 变了就换成新节点"来做的，而这块按钮的
 * html 里带着实时数字（还剩几个兵可动）。点一下兵，`readyLeft` 就变，
 * 于是那块 `position: fixed` + 磨砂的 DOM **被整个销毁重建**。
 * 反复重建之下，Chromium 会漏掉重绘——布局盒还在、`elementFromPoint` 也命中，
 * 但屏幕上就是没画出来。
 *
 * 第一次修（磨砂挪到 `::before`）只压住了"拖动引导卡"那条路径，因为那条
 * 不常改 `readyLeft`。点兵每次都改，于是又露出来了。
 *
 * 修法：给这张卡片一个"原地更新"的口子——结构没变就**不换节点**，
 * 只把文字写进去。节点始终是同一个，也就没有"重建"这件事了。
 */
const IN_PLACE_KEYS: ReadonlySet<string> = new Set(['footer']);

/**
 * 把 `html` 里的纯文字更新到已有的 `node` 上，**不动任何元素节点**。
 *
 * 只处理"同一个元素里文字变了"这一种情况：按标签、class、`data-act`
 * 把新结构里的文字节点对齐到旧节点上。结构对不上（元素数量不同）就返回 false，
 * 让调用方退回"整块替换"——宁可偶尔换节点，也不要写出半截坏 DOM。
 *
 * 用一个临时 `<template>` 解析新 html，再逐个元素比对，不自己写 HTML 解析器。
 */
function updateTextInPlace(node: Element, html: string): boolean {
  const doc = node.ownerDocument;
  const tpl = doc.createElement('template');
  tpl.innerHTML = html;
  const fresh = tpl.content.firstElementChild;
  if (!fresh || fresh.tagName !== node.tagName) return false;

  const walk = (oldEl: Element, newEl: Element): boolean => {
    const oldKids = Array.from(oldEl.children);
    const newKids = Array.from(newEl.children);
    if (oldKids.length !== newKids.length) return false;
    for (const [i, newKid] of newKids.entries()) {
      const oldKid = oldKids[i]!;
      // 元素本身必须是同一个"东西"：标签、class、关键 data 属性都不能变，
      // 变了就说明是另一个按钮（比如「结束回合」换成「认输」），得整块换
      if (oldKid.tagName !== newKid.tagName) return false;
      /*
       * class 要比**属性字符串**，不能比 `className`。
       * SVG 元素（图标）的 `className` 是个 `SVGAnimatedString` 对象，
       * 两个空 class 的 SVG 拿来比也永远不相等——一进循环就 return false，
       * 整个"原地更新"直接失效（2026-12-05 踩到，用例当场红）。
       */
      if (oldKid.getAttribute('class') !== newKid.getAttribute('class')) return false;
      for (const attr of ['data-act', 'data-type', 'data-dock']) {
        if (oldKid.getAttribute(attr) !== newKid.getAttribute(attr)) return false;
      }
      // 属性里也可能带数字（`disabled`、`title="尚有 N 个单位"`），照样同步
      for (const attr of ['disabled', 'title', 'aria-pressed']) {
        const v = newKid.getAttribute(attr);
        if (v === null) oldKid.removeAttribute(attr);
        else if (oldKid.getAttribute(attr) !== v) oldKid.setAttribute(attr, v);
      }
      if (!walk(oldKid, newKid)) return false;
    }
    /*
     * 文字：只在**没有子元素**的节点上比。有子元素的节点，文字由它的孩子负责
     * （比如 `<button><span>结束回合</span><span>待命 1</span></button>` 里
     * button 自己那段空白不算数），直接跳过。
     */
    if (newKids.length === 0) {
      const text = newEl.textContent ?? '';
      if (oldEl.textContent !== text) oldEl.textContent = text;
    }
    return true;
  };

  if (!walk(node, fresh)) return false;
  return true;
}

/** 没有任何长列表被展开时的占位：省掉每个调用点都写 `?? new Set()` */
const NO_FOLDS: ReadonlySet<string> = new Set();

/**
 * 「待放」那一页收起时留几条。
 *
 * 比产兵的 12 行小得多，因为两页的容量不是一回事：产兵列表一屏放二十行也只是
 * "得多看两眼"，而"现在该做什么"超过五个，玩家就又开始挑不过来了。
 */
const MUST_CAST_KEEP = 5;

/**
 * 单位卡上「说明」超过几条就收起来。
 *
 * 6 是照普通兵种的条数定的：原版一个兵通常三到五条（近战反击、造价、来源），
 * 收起来只是白让人点一次；而修士一上来就是十几条，收起来能省掉大半屏。
 */
const UNIT_NOTES_FOLD_AT = 6;

/** 扩展按钮区的搜索/筛选/展开状态（三处调用共用一份口径） */
function actionOptsOf(input: PanelInput): {
  query: string;
  filter: string;
  folds: ReadonlySet<string>;
} {
  return {
    query: input.actionQuery ?? '',
    filter: input.actionFilter ?? '',
    folds: input.openFolds ?? NO_FOLDS,
  };
}

/** 上帝模式货架等直接接管侧栏时，释放上一次的卡片记录。 */

/**
 * 这个单位此刻拥有的技能：兵种天赋 + extraSkills + 生效中能力带来的技能
 * （甜味空气糖「生物力场」→「踏空」）。和 `rules.ts` 的 `skillsOfUnit` 同口径。
 */
function skillsOf(s: any, u: any): any[] {
  const base = skillsOfQuery(s, u);
  const ids = [...(s.unitTypes[u.type]?.abilities ?? []), ...(u.extraAbilities ?? []), ...(u.tempAbilities ?? []).flatMap((t: any) => t.ids ?? [])];
  const seen = new Set(base.map((k: any) => k.id));
  const out = [...base];
  for (const id of new Set(ids)) {
    for (const sk of abilityGrantedSkills(id)) {
      if (seen.has(sk.id)) continue;
      seen.add(sk.id);
      out.push(sk);
    }
  }
  return out;
}
export function invalidatePanel(el: HTMLElement): void {
  panelCards.delete(el);
}

/**
 * 把侧栏画到 `el` 里。
 *
 * `footerHost` 是**可选**的第二个挂载点：「结束回合」那一块会画到它里面去，
 * 而不是跟着侧栏走（2026-12-05，Safari 的 `backdrop-filter` 包含块问题，
 * 详见 `main.ts` 里 `#footer-main` 那段注释）。
 *
 * 不给就还画在侧栏里——用例和别的调用方不用改。
 */
export function renderPanel(el: HTMLElement, input: PanelInput, footerHost?: HTMLElement | null): void {
  const previous = panelCards.get(el);
  /*
   * `footer` 这张卡片被摘出去了：它不进侧栏的卡片流，改成单独画到 `footerHost`。
   * 摘出去的理由只有一个——它里面是 `position: fixed`，而侧栏整层带磨砂，
   * Safari 会把 fixed 改成"相对磨砂层"定位，按钮就被推到屏幕外。
   */
  const all = panelContent(input, !!footerHost).filter((card) => card.html);
  const footerCard = footerHost ? all.find((card) => card.key === 'footer') : undefined;
  const cards = footerHost ? all.filter((card) => card.key !== 'footer') : all;
  if (footerHost && footerCard) renderFooterCard(footerHost, footerCard.html);
  if (previous?.size === cards.length && el.children.length === cards.length &&
      cards.every((card, i) => {
        const current = previous.get(card.key);
        return current?.html === card.html && current.node === el.children.item(i);
      })) return;

  const folds = new Map(
    Array.from(el.querySelectorAll<HTMLDetailsElement>('[data-panel-fold]')).map(
      (fold) => [fold.dataset.panelFold!, fold.open] as const,
    ),
  );
  const keys = new Set(cards.map((card) => card.key));
  for (const [key, card] of previous ?? []) {
    if (!keys.has(key) && card.node.parentElement === el) card.node.remove();
  }
  const next = new Map<string, RenderedCard>();
  for (const [i, card] of cards.entries()) {
    const current = previous?.get(card.key);
    let node: Element;
    if (current?.html === card.html && current.node.parentElement === el) {
      node = current.node;
    } else if (
      current &&
      current.node.parentElement === el &&
      IN_PLACE_KEYS.has(card.key) &&
      updateTextInPlace(current.node, card.html)
    ) {
      /*
       * 原地更新成功：节点没换，只改了文字。
       * `html` 记成新的，下次比较才是"和屏幕上一致的那份"比。
       */
      node = current.node;
    } else {
      const template = el.ownerDocument.createElement('template');
      template.innerHTML = card.html;
      node = template.content.firstElementChild!;
      for (const fold of node.querySelectorAll<HTMLDetailsElement>('[data-panel-fold]')) {
        const open = folds.get(fold.dataset.panelFold!);
        if (open !== undefined && !fold.hasAttribute('data-force-open')) fold.open = open;
      }
      if (current?.node.parentElement === el) current.node.replaceWith(node);
    }
    const at = el.children.item(i);
    if (node !== at) el.insertBefore(node, at);
    next.set(card.key, { html: card.html, node });
  }
  while (el.children.length > cards.length) el.lastElementChild?.remove();
  panelCards.set(el, next);
}

/**
 * 把「结束回合」那一块画到独立容器里（2026-12-05）。
 *
 * **永远只建一次节点，之后只改文字。**
 *
 * 这件事在这里特别要紧，原因有两层：
 *   1. 这块是 `position: fixed`，反复重建会让 Chrome 漏掉重绘
 *      （用户第一次报的就是这个，靠"原地更新"压住了）；
 *   2. 搬出来之后它脱离了侧栏的磨砂层，Safari 才肯按视口定位
 *      （用户第二次报的，只有他一个人复现，因为他用 Safari）。
 *
 * 所以这里的策略比侧栏那边更硬：结构对不上就**整块重画**，
 * 对得上就只动文字，绝不做"换节点"。
 */
function renderFooterCard(host: HTMLElement, html: string): void {
  const doc = host.ownerDocument;
  const existing = host.firstElementChild;
  if (existing) {
    // 已经有一份了：只更新文字。`updateTextInPlace` 会因为按钮换种类
    // （结束回合 ↔ 参谋部 · 提交计划）而失败，那时候整块换掉是对的。
    if (updateTextInPlace(existing, html)) return;
    host.replaceChildren();
  }
  const tpl = doc.createElement('template');
  tpl.innerHTML = html;
  const node = tpl.content.firstElementChild;
  if (node) host.appendChild(node);
}

function panelFold(key: string, title: string, body: string, forceOpen = false, className = '', label = title): string {
  return `<details class="card-fold panel-fold${className ? ` ${className}` : ''}" data-fold="${key}" data-panel-fold="${key}"${forceOpen ? ' open data-force-open' : ''}>
    <summary class="card-title fold-head" aria-label="${escapeHtml(label)}">${title}</summary>${body}
  </details>`;
}

/**
 * 「每回合收入」的文案。
 *
 * **不能套 `costLabel`**：那个函数是给**价格**写的，空表返回「免费」——
 * 它描述的是"这东西不花钱"。收入是另一回事，空表说的是"一分都收不到"。
 *
 * 空表在两种场合是真的：
 *   1. **关卡模式**（`config.level`）里守 N 次行动那类关：一方可能从头就没有城
 *      （"你只有几个兵"），也可能打到中途城被打光了——`incomeResOf` 只有
 *      `cleanCost` 之后的正数项，`gold: 0` 会被剥掉，于是整张表是空的；
 *   2. 肉鸽整局 `config.noIncome`，一进门就 `return {}`（金币只从战果来）。
 *
 * 两种都该读作「0 金」（2026-11-21，用户报的是关卡模式那张截图）。
 */
/**
 * 工地那一行状态文字（2026-12-05；2026-12-30 改光环口径）。
 *
 * 三个数：
 *   · `buildDone` 已经投入的点数；`buildNeed` 总共要多少（工地自己身上）；
 *   · 每回合到账 = **此刻罩着这座工地的建造光环之和**（`buildAuraRateOn` 现算，
 *     不在工地上存了——2026-12-30 建筑系统重构，删了 `buildRate`）。
 * 没光环罩着 → 0（工地停摆，进度不涨）。
 */
function constructionLine(s: GameState, u: Unit): string {
  const done = u.buildDone ?? 0;
  const need = u.buildNeed ?? 0;
  if (need <= 0) return '施工中 · 无法行动';
  const rate = buildAuraRateOn(s, u);
  const left = Math.max(0, need - done);
  if (rate <= 0) return `施工中 ${done}/${need} · 没有工人光环覆盖，暂时停摆`;
  // 还差几回合：向上取整。这是给玩家看的估算，真正的账在每个回合末结
  const turns = Math.ceil(left / rate);
  return `施工中 ${done}/${need} · 每回合 +${rate}，还要 ${turns} 回合`;
}

function incomeTextOf(s: GameState, p: PlayerId): string {
  const income = incomeResOf(s, p);
  // 判"有没有正数"而不是判表空：普通局至少会有 gold: 0，noIncome 直接给 {}
  const any = Object.values(income).some((n) => (n ?? 0) > 0);
  return any ? costLabel(income) : '0 金';
}

function incomeNoteOf(s: GameState, income: string): string {
  if (income !== '0 金') return '';
  if (isMusou(s)) return '无双模式的城市不产金。选中敌军可查看击杀赏金。';
  return s.config.noIncome
    ? '这个模式没有回合收入：金币只能从战果拿'
    : '没有城就没有回合产出（底薪已取消）：金币只能从战果拿';
}

const EXTRA_RESOURCE_ORDER: readonly ResourceId[] = ['spirit-stone'];
const battleExtraSigs = new WeakMap<HTMLElement, string>();

/**
 * 找出本局对 `me` 真正生效的非金币资源列表（固定顺序看 `EXTRA_RESOURCE_ORDER`，其余按发现顺序）。
 *
 * - 纯原版只玩金币时返回空数组，不给顶栏和侧栏添多余空徽章；
 * - 扩展自带的资源（如修真的灵石、城郭的矿石/木头）照 `Expansion.resources` 固定显示——
 *   即使当下恰好花到 0 也保持常驻可见，不让玩家误以为计数器消失；
 * - 若关卡/编辑器额外塞了其它资源余额或回合产出，也自动一并列出。
 */
export function activeExtraResourceIds(s: GameState, me: PlayerId): ResourceId[] {
  const found = new Set<ResourceId>();
  const exps = s.config.expansionIds;
  for (const expId of exps) {
    for (const def of expansionById(expId)?.resources ?? []) {
      if (def.id !== 'gold') found.add(def.id);
    }
  }
  const player = s.players[me];
  for (const [id, n] of Object.entries(player?.res ?? {})) {
    if (id !== 'gold' && (n ?? 0) > 0) found.add(id);
  }
  const income = incomeResOf(s, me);
  for (const [id, n] of Object.entries(income)) {
    if (id !== 'gold' && (n ?? 0) > 0) found.add(id);
  }
  if (found.size === 0) return [];
  const ordered: ResourceId[] = [];
  for (const id of EXTRA_RESOURCE_ORDER) {
    if (found.delete(id)) ordered.push(id);
  }
  for (const id of found) ordered.push(id);
  return ordered;
}

/** 供顶栏隐藏态（窄屏折叠抽屉标题）拼出「140 粮 · 90 材」简明读数 */
export function extraResourceSummary(s: GameState, me: PlayerId): string {
  const ids = activeExtraResourceIds(s, me);
  if (ids.length === 0) return '';
  const player = s.players[me];
  return ids.map((id) => `${resOf(player, id)} ${resourceShort(id)}`).join(' · ');
}

function resourceIconHtml(id: ResourceId): string {
  if (id === 'spirit-stone') return uiIcon('spirit', 'stat-ico stat-ico-spirit');
  const col = resourceById(id)?.color;
  const style = col ? ` style="color:${escapeHtml(col)}"` : '';
  return `<span class="stat-ico-custom"${style}>${uiIcon('resource', 'stat-ico')}</span>`;
}

function resourceTooltip(id: ResourceId, amount: number, perTurn: number): string {
  const def = resourceById(id);
  const name = def?.name ?? id;
  const rate = perTurn > 0 ? `，每回合 +${perTurn}` : '';
  return `${name}：当前 ${amount}${rate}${def?.summary ? `。${def.summary}` : ''}`;
}

function countReady(s: GameState, me: PlayerId, orders: PanelInput['orders']): number {
  return orders === undefined ? readyUnits(s, me).length : orders?.all.length ?? 0;
}

export function battleStatusShell(): string {
  return `<div class="order-pill" hidden>
    <button type="button" class="ready-pill" data-act="focus-ready" data-ref="battle-ready" title="定位下一个待命单位" hidden>${uiIcon('ready')}<span data-ref="battle-ready-text"></span></button>
    <button type="button" class="ready-pill order-filter" data-act="idle-menu" aria-label="筛选待命部队" title="筛选待命部队" aria-haspopup="dialog" aria-controls="idle-menu"><span>筛选</span>${uiIcon('chevron')}</button>
  </div>
  <div class="battle-status-amounts" role="group" aria-label="本方资源">
    <div class="battle-status-stat">${uiIcon('gold', 'stat-ico stat-ico-gold')}<span>金币</span><b data-ref="battle-gold"></b></div>
    <div class="battle-status-extra" data-ref="battle-extra" hidden></div>
    <div class="battle-status-stat" data-ref="battle-income-stat">${uiIcon('income', 'stat-ico stat-ico-income')}<span>每回合</span><b data-ref="battle-income"></b></div>
    <span class="battle-mine-count" data-ref="battle-mines" hidden></span>
  </div>
  <button type="button" class="btn btn-sm btn-ghost-hud" data-ref="battle-undo" aria-label="撤回一步" title="撤回一步，仅本回合${getKeybinding('undo') ? `（${formatShortcut('undo')}）` : ''}" disabled>${uiIcon('undo')}<span>撤回</span></button>`;
}

export function updateBattleStatus(root: HTMLElement, s: GameState, me: PlayerId | null, canUndo: boolean, orders?: OrderSnapshot | null): void {
  root.hidden = me === null;
  const undo = root.querySelector<HTMLButtonElement>('[data-ref="battle-undo"]')!;
  const readyBtn = root.querySelector<HTMLButtonElement>('[data-ref="battle-ready"]');
  const orderPill = root.querySelector<HTMLElement>('.order-pill');
  const readyText = root.querySelector<HTMLElement>('[data-ref="battle-ready-text"]');
  const extraEl = root.querySelector<HTMLElement>('[data-ref="battle-extra"]');
  if (me === null) {
    delete undo.dataset.act;
    undo.disabled = true;
    if (readyBtn) readyBtn.hidden = true;
    if (orderPill) orderPill.hidden = true;
    if (extraEl) {
      extraEl.hidden = true;
      if (battleExtraSigs.get(extraEl) !== '') {
        battleExtraSigs.set(extraEl, '');
        extraEl.innerHTML = '';
      }
    }
    return;
  }
  const incomeMap = incomeResOf(s, me);
  const income = incomeTextOf(s, me);
  const goldEl = root.querySelector<HTMLElement>('[data-ref="battle-gold"]')!;
  const incomeEl = root.querySelector<HTMLElement>('[data-ref="battle-income"]')!;
  const incomeStat = root.querySelector<HTMLElement>('[data-ref="battle-income-stat"]')!;
  const gold = String(s.players[me].gold);
  const note = incomeNoteOf(s, income);
  const mines = root.querySelector<HTMLElement>('[data-ref="battle-mines"]')!;
  root.classList.toggle('has-campaign-mines', !!s.mineSites);
  mines.hidden = !s.mineSites;
  if (s.mineSites) {
    const count = mineCount(s, me);
    mines.textContent = `矿 ${count}/${s.mineSites.length}`;
    mines.title = `已驻守 ${count} 处金矿，每回合基础矿金 ${count * mineGold(s.config)}，已计入收入`;
  }
  const displayedIncome = note ? income : `+${income}`;
  if (goldEl.textContent !== gold) goldEl.textContent = gold;
  if (incomeEl.textContent !== displayedIncome) incomeEl.textContent = displayedIncome;
  if (incomeStat.title !== note) incomeStat.title = note;
  if (extraEl) {
    const extraIds = activeExtraResourceIds(s, me);
    const sig = extraIds.map((id) => `${id}:${resOf(s.players[me], id)}:${incomeMap[id] ?? 0}`).join('|');
    extraEl.hidden = extraIds.length === 0;
    if (battleExtraSigs.get(extraEl) !== sig) {
      battleExtraSigs.set(extraEl, sig);
      extraEl.innerHTML = extraIds
        .map((id) => {
          const amount = resOf(s.players[me], id);
          const perTurn = incomeMap[id] ?? 0;
          const tip = resourceTooltip(id, amount, perTurn);
          return `<div class="battle-status-stat battle-status-res" data-res-id="${escapeHtml(id)}" title="${escapeHtml(tip)}">${resourceIconHtml(id)}<span>${escapeHtml(resourceName(id))}</span><b>${amount}</b></div>`;
        })
        .join('');
    }
  }
  if (undo.dataset.act !== 'undo') undo.dataset.act = 'undo';
  if (undo.disabled === canUndo) undo.disabled = !canUndo;
  if (readyBtn && readyText) {
    const myTurnNow = s.current === me && !s.winner;
    const readyCount = myTurnNow ? countReady(s, me, orders) : 0;
    readyBtn.hidden = !myTurnNow || (!readyCount && !orders?.held.length);
    if (orderPill) orderPill.hidden = readyBtn.hidden;
    const txt = `待命 ${readyCount}`;
    if (readyText.textContent !== txt) readyText.textContent = txt;
  }
}

/** 固定底栏只挂快捷入口和结束回合。对局管理留在抽屉里，避免遮住窄屏的详情按钮。 */
function footerCards(detached: boolean, actions: string, extras: string): PanelCard[] {
  const side = `<div class="side-footer">${detached ? '' : actions}${extras}</div>`;
  return detached
    ? [{ key: 'footer', html: actions }, { key: 'management', html: side }]
    : [{ key: 'footer', html: side }];
}

function panelContent(input: PanelInput, detached: boolean): PanelCard[] {
  const { view, me: meRaw } = input;
  /*
   * 「两边都不是我」→ `input.me === null`（G1，2026-12-14）。
   *
   * **行为铁律（用户 2026-12-14 19:38）**：只能在**当前行动方**的回合操作那一方——
   * 不能"A 方回合里替 B 方英雄放技能"。所以上帝模式**不**让两边都能动，
   * `mine` 仍是 `owner === me`。（曾试过 `owner === me || godMode` → 撤回：
   * 那等于上帝模式在 A 回合也能动 B，是 bug。）
   *
   * `me` 为 null 时，占位用**当前行动方**（`view.state.current`）——不是 'A'：
   * 轮到谁，面板里"我的"就是谁（和原来上帝模式 `me() → s.current` 的行为一致）。
   * 这也让 `myTurn` = `s.current === me` 在上帝模式自动成立（轮到的就是"我"）。
   */
  const s = view.state;
  const me: PlayerId = meRaw ?? s.current;
  /**
   * 「浓雾蔽野」把"看不清对面"当成规则本身，钱袋也得跟着看不见。
   *
   * 只看数量不给数字：雾里连地形都要走一遍才记得住，隔壁还剩多少钱更不该
   * 摆在 HUD 上——那等于免费送一份"他还能不能再买一队兵"的情报，
   * 玩家照着这个数决定要不要趁现在压过去，雾就白做了。
   * 观战位例外：它本来就是全图视角（顶栏写着"全图视角"），遮一半反而自相矛盾。
   */
  const blackout = hidesTerrainInFog(s.config.expansionIds);
  const hideEnemyGold = (p: PlayerId) => blackout && p !== me && (!input.spectator || input.limitedReplay);

  // HUD 里的资源行：金币永远显示，其余资源在局内启用或有余额时出现（浓雾蔽野下对敌方一并保密）。
  const resLine = (p: PlayerId) => {
    const ps = s.players[p];
    if (hideEnemyGold(p)) {
      return '<span title="「浓雾蔽野」下打探不到对面的钱袋与资源">金币 ?</span>';
    }
    const parts = [`金币 ${ps.gold}`];
    for (const id of activeExtraResourceIds(s, p)) {
      parts.push(`${resourceShort(id)} ${resOf(ps, id)}`);
    }
    return parts.join(' · ');
  };
  const spectator = input.spectator === true;
  /**
   * 这一席是不是已经认输退出。
   *
   * 三人四人局里认输只退出自己，对局还在继续打（见 rules 的 doSurrender），
   * 所以界面必须能说出"你已经不在这局里了"。以前这块什么都不说：
   * 认输之后顶栏继续写"等待 XXX"，兵和城还在棋盘上（那是对手的战利品），
   * 看上去像卡住了。
   */
  const quit = !spectator && hasQuit(s, me);
  /*
   * 出局的另一种（2026-12-18 第 3.5 步）：≥3 席战役里「无城又无兵」的席位会自动出局。
   * 盘上的兵会被规则层撤走（见 rules 的 `retireLostSeat`），但界面以前什么也不说——
   * 顶栏继续写"等待 XXX"，玩家盯着一支已经不属于自己的军队，不知道自己在看什么。
   *
   * 只在多人局认这条：两人局不算出局（城破就是终局，按默认胜负结算）。
   */
  const lostAll = !spectator && !quit && seatsOf(s).length > 2 && isEliminated(s, me);
  /** 只看不给动：观战位、已退出、城全丢光、指挥官模式都算，后面所有 `mine` 都挂在它上面 */
  const readOnly = spectator || quit || lostAll || input.commander === true;
  const myTurn = !spectator && !quit && !lostAll && s.current === me && !s.winner;

  const sideIncome = !spectator && !input.battleStatusInHeader ? incomeTextOf(s, me) : null;
  const noIncomeNote = sideIncome === null ? '' : incomeNoteOf(s, sideIncome);

  /*
   * 终局那一格写"谁赢了"，不再只写"对局结束"。
   *
   * 同盟局必须写**队名**（`teamNameOf`）：`winner` 只是队里第一个还活着的席位，
   * 直接用它会让"两个人合作打赢了"显示成"只有红方赢了"，蓝方看着像输了。
   */
  const turnBadge = s.winner
    ? `<span class="turn-badge">${escapeHtml(teamNameOf(s, s.winner))} 胜利</span>`
    : spectator
      ? `<span class="turn-badge watching">${input.limitedReplay ? '复盘 · 你的视野' : input.replay ? '复盘 · 全图视角' : '观战中 · 全知视角'}</span>`
      : quit
        ? `<span class="turn-badge watching">你已认输 · 观战中</span>`
        : lostAll
          ? `<span class="turn-badge watching">你的城全丢了 · 观战中</span>`
          : `<span class="turn-badge active-${s.current}">
         ${s.current === me ? '轮到你行动' : `等待 ${s.players[s.current].name}`}
       </span>`;

  /*
   * 单位侧栏页签：选中单位时 = 「基础信息」｜「动作」｜「背包 / 装备」三页；
   * 没选中单位（城市/军营/地形/空白）照旧，没有页签。
   */
  const unitTab = input.selectedUnit && input.unitTab === 'pack' ? 'pack' : input.selectedUnit && input.unitTab === 'action' ? 'action' : 'base';
  const unitTabRow: PanelCard | null = input.selectedUnit
    ? {
        key: 'unit-tabs',
        html: `<div class="card unit-tabs" role="tablist" aria-label="单位侧栏">
      <button type="button" role="tab" class="chip${unitTab === 'base' ? ' active' : ''}" aria-selected="${unitTab === 'base'}" data-act="unit-tab" data-tab="base">基础信息</button>
      <button type="button" role="tab" class="chip${unitTab === 'action' ? ' active' : ''}" aria-selected="${unitTab === 'action'}" data-act="unit-tab" data-tab="action">动作</button>
      <button type="button" role="tab" class="chip${unitTab === 'pack' ? ' active' : ''}" aria-selected="${unitTab === 'pack'}" data-act="unit-tab" data-tab="pack">背包 / 装备</button>
    </div>`,
      }
    : null;
  // 选中单位时，详情卡由 renderUnitTab 按页签分发（基础信息 / 动作 / 背包）；
  // 城市 / 地形优先（选了城就不画单位卡，和原来 renderDetail 的分支顺序一致）。
  // 军营现在就是普通单位（不再有专门的产兵面板），产兵块在「动作」页。
  const detail = input.selectedUnit && !input.selectedCityId && !input.selectedTile
    ? renderUnitTab(input.selectedUnit, input, unitTab, myTurn)
    : renderDetail(input, myTurn);
  const logHtml = renderLog(input);

  // 蛋等着落位：这条提示必须显眼。它是"你的回合被暂停了"的状态，
  // 不写在最上面的话，玩家会以为点了没反应。
  const egg = s.pendingEgg;
  const eggMine = !!egg && !readOnly && egg.owner === me && s.current === me;
  const hatch = eggMine ? input.eggHint : undefined;
  const eggBanner = !egg
    ? ''
    : `<div class="card card-egg" style="border-color:#c9a227">
         <div class="card-title">${hatch?.title ?? '蛋在等着'}</div>
         <div class="hint">${hatch?.hint ?? `${escapeHtml(s.players[egg.owner].name)} 手里还有一枚没孵化的蛋。`}</div>
       </div>`;

  /* 2026-12-20 R2 / B 步：expansionIds 里可能有子条目 id（如 bloodbath），名字走 expansionNameOf */
  const activeNames = s.config.expansionIds
    .map((id) => expansionNameOf(id) || undefined)
    .filter((n): n is string => !!n);
  const expansionText = activeNames.length > 0 ? activeNames.join(' · ') : '无';

  /*
   * 席位条：两家时是两行，三家四家时就是三行四行。
   *
   * 以前这里是硬编码的"A vs B"——三人局里第三个人根本不会出现在这一栏里。
   * 换成按席位遍历之后，"这一局有几个人"在界面上是一眼可见的：
   * 行数就是人数，轮到的那个加亮，出局的划掉。
   */
  const seatRows = seatsOf(s)
    .map((p) => {
      /*
       * "（你）"只该标在**真的在玩的那一方**头上。
       *
       * 观战位和复盘都没有"你"：`me` 在那种场合仍然是 A（面板要有个主人才能算视野），
       * 于是这一行一直把红方标成"（你）"——复盘别人的棋时，第一眼就以为自己是其中一方。
       */
      const mine = !spectator && p === me;
      /*
       * 同队的那几家要标出来。
       *
       * 合作关里两个真人各看各的屏（视野不共享），但席位栏如果不写"盟友"，
       * 玩家就得靠记位数才知道"蓝方是自己人"——尤其 3 家局里绿方一出来，
       * 很容易把队友当成第三个敌人。
       */
      const mate = !spectator && p !== me && sameTeam(s, p, me);
      const cities = citiesOf(s, p).length;
      /*
       * 出局有两张脸：主动认输，和 ≥3 席战役里「无城又无兵」自动出局（2026-12-18 第 3.5 步）。
       * 席位栏只认 `hasQuit` 的话，后一种会一直亮着、显示"城 0"，看上去像还在打。
       */
      const quit = hasQuit(s, p) || isEliminated(s, p);
      const on = p === s.current;
      const seatC = s.seats?.find((x) => x.id === p)?.color;
      const dotStyle = typeof seatC === 'string' && seatC.length > 0 ? ` style="background:${escapeHtml(seatC)}"` : '';
      return `<div class="seat-row${on ? ' active' : ''}${quit ? ' quit' : ''}">
        <span class="vs-dot ${p.toLowerCase()}"${dotStyle}></span>
        <b>${escapeHtml(s.players[p].name)}${mine ? '（你）' : mate ? '（盟友）' : ''}</b>
        <span class="seat-stats">${resLine(p)} · 城 ${cities}</span>
      </div>`;
    })
    .join('');

  const cards: PanelCard[] = [
    { key: 'seats', html: `<div class="card card-seats">
      <div class="battle-turn">
        ${turnBadge}
      </div>
      ${sideIncome !== null ? `<div class="battle-resources" aria-label="本方资源概览">
        <div><span>可用金币</span><strong>${s.players[me].gold}</strong></div>
        <div${noIncomeNote ? ` title="${noIncomeNote}"` : ''}><span>每回合收入${s.mineSites ? ` · 矿 ${mineCount(s, me)}/${s.mineSites.length}` : ''}</span><b>${escapeHtml(sideIncome)}</b></div>
        <div><span>控制城市</span><b>${citiesOf(s, me).length}<small> 座</small></b></div>
      </div>` : ''}
      ${!spectator ? (() => {
        const extraIds = activeExtraResourceIds(s, me);
        const incMap = extraIds.length > 0 ? incomeResOf(s, me) : {};
        return `<div class="battle-extra-resources">${extraIds
          .map((id) => {
            const amount = resOf(s.players[me], id);
            const tip = resourceTooltip(id, amount, incMap[id] ?? 0);
            return `<span data-res-id="${escapeHtml(id)}" title="${escapeHtml(tip)}">${resourceIconHtml(id)}${escapeHtml(resourceName(id))} <b>${amount}</b></span>`;
          })
          .join('')}</div>`;
      })() : ''}
      ${
        /*
         * 2027-01-01 用户：原来这里是「撤回一步」那行。顶栏（battle-undo）和快捷键
         * 都更快，这里永远用不上 → 删掉，换成**场上搜索框**（兵种 / 地形 / 物品
         * 三合一，只搜看得见的东西，命中格在棋盘上高亮）。
         * 复盘时没有搜索的意义 → 不画。
         */
        input.replay
          ? ''
          : `<div class="field-search">
               <input type="search" class="recruit-search-input" data-act="field-search"
                 value="${escapeHtml(input.fieldSearchQuery ?? '')}"
                 placeholder="搜索兵种 / 地形 / 物品 / 能力 / 说明（只搜看得见的）"
                 autocomplete="off" spellcheck="false" />
               <span class="recruit-search-count">${input.fieldSearchQuery ? `${input.fieldSearchHits ?? 0} 格` : ''}</span>
             </div>`
      }
      ${panelFold('match', '对局与阵营', `<div class="battle-seats">
        ${seatRows}
      </div>
      <div class="meta-line">${s.fog ? '迷雾开启' : '迷雾关闭'} · 棋盘 ${earthW(s)}×${earthH(s)}</div>
      <div class="meta-line">扩展：${escapeHtml(expansionText)}</div>`, spectator)}
    </div>` },
    { key: 'egg', html: eggBanner },
    { key: 'battle-card', html: input.battleCard
      ? `<div class="card">
           <div class="card-title">战报卡</div>
           <button class="btn btn-sm btn-primary" data-act="battle-card">生成战报卡</button>
         </div>`
      : '' },
    { key: 'report', html: renderReport(s, input.report) },
    ...(unitTabRow ? [unitTabRow] : []),
    { key: 'detail', html: `<div class="card card-detail${
      input.selectedUnit || input.selectedCityId || input.selectedTile
        ? ' card-detail-live'
        : ''
    }">${detail}</div>` },
    { key: 'star', html: input.star
      ? `<div class="card">
           <div class="card-title">${escapeHtml(input.star.title)}</div>
           ${input.star.lines.map((l) => `<div class="hint">${escapeHtml(l)}</div>`).join('')}
           ${(input.star.goto ?? [])
             .map(
               (g) =>
                 `<button class="btn btn-sm btn-primary" data-act="star-go" data-id="${escapeHtml(g.board)}">前往 ${escapeHtml(g.label)}</button>`,
             )
             .join(' ')}

         </div>`
      : '' },
    { key: 'log', html: `<div class="card card-log">
      <details class="card-fold" data-fold="log"${input.logOpen ? ' open' : ''}>
        <summary class="card-title fold-head">战报</summary>
        ${logHtml}
      </details>
    </div>` },
    /*
     * 「阵营 / 战报 / 说明」这一排和「结束回合」必须在**同一个盒子**里（2026-12-05 修）。
     *
     * 上次为了修 Safari 的磨砂包含块问题，把整块 side-footer 搬到了 #app 下、
     * 和侧栏平级。搬是搬了，可 `.side-drawer .side > .side-footer` 那一整套
     * 定位规则全部失效——它掉回默认布局，跑到屏幕左下角、右半边被切掉、
     * 还压着「结束回合」（用户截图看到的就是这个）。
     *
     * 现在这一排移进了 .footer-main：那颗按钮已经被 CSS 钉在视口右下角，
     * 这一排贴在它上面，位置就回到原来那样了。
     */
    ...footerCards(detached, `<div class="footer-main">
      <div class="dock-quick-row" aria-label="快捷面板">
        <button type="button" class="dock-pill" data-act="dock-open" data-dock="match" title="查看阵营与对局概况">${uiIcon('flag')}<span>阵营</span></button>
        <button type="button" class="dock-pill" data-act="dock-open" data-dock="log" title="查看战报记录">${uiIcon('log')}<span>战报</span></button>
        <button type="button" class="dock-pill" data-act="dock-open" data-dock="ops" title="查看操作说明">${uiIcon('book')}<span>说明</span></button>
      </div>
      ${
        /*
         * 指挥官模式：这里原来还是「结束行动，交给对方」。
         *
         * 那个按钮只推进**一个**回合，而参谋部是按 5 回合一批走的——两个入口
         * 各推各的，玩家顺手点一下就变成"我走了半批、对面还没走"，批处理的
         * 回合计数和对面看到的局面全都对不齐。所以它在这里换成同一件事：
         * 执行一批（5 回合 / 联机 1 回合）再交还，和顶部那颗按钮同源。
         */
        input.commander === true
          ? `<button class="btn btn-primary btn-block" data-act="${input.planHotseat === true ? 'plan-commit' : 'commander-run'}"
               ${
                 myTurn &&
                 input.commanderRunning !== true &&
                 !(input.planHotseat === true && input.planReady === true)
                   ? ''
                   : 'disabled'
               }>
               ${
                 input.commanderRunning === true
                   ? '参谋部正在执行…'
                   : input.planHotseat === true
                     ? `${input.planReady === true ? '已提交，等对方' : '提交作战计划'}`
                     : `执行 ${input.commanderRounds ?? CONFIG.commanderSlots} 回合，然后交还`
               }
             </button>`
          : (() => {
              const readyLeft = myTurn && !spectator && !s.winner ? countReady(s, me, input.orders) : 0;
              return `<button class="btn btn-primary btn-block end-turn-btn" data-act="end-turn" ${myTurn ? '' : 'disabled'}>
               <span>${
                 myTurn
                   ? '结束回合'
                   : spectator
                     ? input.replay
                       ? '复盘 · 只能看'
                       : '观战中 · 只能看'
                     : quit
                       ? '你已认输 · 只能看'
                       : s.winner ? '对局已结束' : escapeHtml(input.roomStatus ?? '等待对方行动中')
               }</span>${readyLeft > 0 || input.orders?.held.length ? `<span class="end-turn-badge" title="待命数不含本轮留守的单位">待命 ${readyLeft}</span>` : ''}
             </button>`;
            })()
      }
      </div>`, `
      ${input.replay ? '' : panelFold('match-actions', '对局管理', `<div class="side-actions">
        <button class="btn btn-sm btn-quiet-danger" data-act="surrender" ${myTurn ? '' : 'disabled'}>
          ${quit ? '已认输' : '认输'}
        </button>
      </div>`)}
      <div class="hint" style="text-align:center">
        ${
          input.replay
            ? input.limitedReplay ? '复盘 · 你的视野' : '复盘 · 全图视角'
            : spectator
              ? '观战 · 全图视角'
              : '自动保存'
        }
      </div>
    `),
  ];
  /*
   * 上帝模式（2026-12-14 G4，两级页签）：
   *
   *   第一级：普通面板｜上帝面板
   *   普通面板 → 详情｜背包 / 装备（就是非上帝模式看到的单位页签）
   *   上帝面板 → 世界修改｜兵种货架｜细则修改
   *
   * 老字段 `godTab` 的取值不变（`'panel'` = 当前在「普通面板」；其余 = 上帝面板里的某一页）。
   * 下面把两级页签的按钮都拼在顶部（第一级一行，第二级第二行）。
   */
  if (input.godTab === undefined) return cards;
  const godTab = input.godTab;
  const godTop: 'normal' | 'god' = input.godTop ?? (godTab === 'panel' ? 'normal' : 'god');
  const topBtn = (key: 'normal' | 'god', label: string) =>
    `<button type="button" role="tab" class="chip god-top-btn${godTop === key ? ' active' : ''}" aria-selected="${godTop === key}" data-act="god-top" data-top="${key}">${label}</button>`;
  const subTop: PanelCard = {
    key: 'god-top',
    html: `<div class="card god-top-tabs" role="tablist" aria-label="上帝模式一级页签">
      ${topBtn('normal', '普通面板')}${topBtn('god', '上帝面板')}
    </div>`,
  };

  /*
   * 普通面板：就是非上帝模式看到的侧栏（战场概览卡片 + 单位页签「详情｜背包 / 装备」）。
   *
   * 以前这里还塞了一张上帝专有的「场上」卡（兵数/撤走部队）——用户 2026-12-23：
   * 「这个东西的位置还是普通面板而不是上帝模式面板，但是却有上帝模式『撤走部队』的按钮，
   *   或许应该在上帝面板的『世界修改』页签下放阵营管理，可以撤走部队、删除阵营、增加阵营」。
   * 所以「场上」卡挪进了世界修改页的 **阵营管理**（`godWorldHtml` → `godSeatManageHtml`），
   * 普通面板不再有上帝按钮。
   */
  if (godTop === 'normal') {
    return [subTop, ...cards];
  }

  // 上帝面板：二级页签 = 世界修改 / 兵种货架 / 细则修改（2026-12-25 用户：物品增删改名，并加能力管理）
  const tab = (key: 'shelf' | 'world' | 'items', label: string) =>
    `<button type="button" role="tab" class="chip${godTab === key ? ' active' : ''}" aria-selected="${godTab === key}" data-act="god-tab" data-tab="${key}">${label}</button>`;
  const tabRow: PanelCard = {
    key: 'god-tabs',
    html: `<div class="card god-tabs" role="tablist" aria-label="上帝面板页签">
      ${tab('world', '世界修改')}${tab('shelf', '兵种货架')}${tab('items', '细则修改')}
    </div>`,
  };
  const footer = cards.find((c) => c.key === 'footer');
  if (godTab === 'shelf') {
    return [subTop, tabRow, { key: 'god-shelf', html: `<div class="god-shelf-tab">${input.godShelf ?? ''}</div>` }, ...(footer ? [footer] : [])];
  }
  if (godTab === 'world') {
    return [subTop, tabRow, { key: 'god-world', html: `<div class="god-world-tab">${input.godWorld ?? ''}</div>` }, ...(footer ? [footer] : [])];
  }
  if (godTab === 'items') {
    return [subTop, tabRow, { key: 'god-items', html: `<div class="god-items-tab">${input.godItems ?? ''}</div>` }, ...(footer ? [footer] : [])];
  }
  // 掉回第一页：世界修改
  return [subTop, tabRow, { key: 'god-world', html: `<div class="god-world-tab">${input.godWorld ?? ''}</div>` }, ...(footer ? [footer] : [])];
}

/**
 * 结算卡上的「这局的数据要不要捐出来」。
 *
 * 三件事必须同时成立，玩家才可能真的愿意点：
 *   1) 默认是关的，勾选只代表"允许"，点上传才真的发；
 *   2) 发之前把要发什么摊开写清楚——种子、回合数、双方阵容，一条条列；
 *   3) 失败的时候说清楚是哪一步不对（没开通 / 凭据过期 / 网络不通），
 *      并且报告始终能复制、能下载，不会因为传不上去就白打一局。
 *
 * 沙盒和观战位不出现这个区块（数据没意义 / 不是你的对局），由调用方挡掉。
 */
function renderReport(s: GameState, info: PanelInput['report']): string {
  if (!info) return '';
  const rep = buildMatchReport(s);
  // 这里**只写席位字母，不写玩家名**：这张卡列的是"点上传之后真的会发出去的东西"，
  // 而报告里刻意不带名字（见 report.ts 顶上那段）。写名字等于告诉玩家
  // "名字会被上传"——那是假话，也会让"匿名"这条承诺变得不可信。
  const winnerText = rep.winner
    ? `${rep.winner} 方胜${rep.playerCount > 2 ? `（${rep.playerCount} 人局）` : ''}`
    : '还没有胜者';
  const roster = (x: ReportSide): string => {
    const list = Object.entries(x.roster)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([id, n]) => `${s.unitTypes[id]?.name ?? id}×${n}`);
    return list.length > 0 ? list.join('、') : '没有兵了';
  };

  const busy = info.status === 'sending';
  const canSend = info.optedIn && !busy && info.status !== 'done';
  const status =
    info.status === 'sending'
      ? '<div class="hint report-status">正在上传…</div>'
      : info.status === 'done'
        ? `<div class="hint report-status done">${escapeHtml(
            info.note ?? '已上传，谢谢。这批数据会用来调 AI 和兵种数值。',
          )}</div>`
        : info.status === 'failed'
          ? `<div class="hint report-status failed">${escapeHtml(info.note ?? '没传上去')}</div>${
              info.howTo ? `<div class="hint report-howto">${escapeHtml(info.howTo)}</div>` : ''
            }`
          : '';

  return `<div class="card report-card">
    <div class="card-title">这局的数据要不要捐出来</div>
    <div class="hint">
      打完的局能帮上忙：哪个兵种偏贵、哪套扩展一开就一边倒，光靠自己打的几十局是看不出来的。
      这些数据只用于<b>调整数值、改进 AI</b>，也可能用于<b>训练模型</b>或发布<b>聚合统计</b>
      （不会公开单条记录）。勾上只是"允许"，点下面的按钮才真的发出去。
    </div>
    <ul class="report-list">
      <li>地图种子 ${rep.seed} · ${rep.board.w}×${rep.board.h} · ${rep.playerCount} 人 · ${rep.turns} 次行动 · ${winnerText}</li>
      <li>${rep.expansions.length > 0 ? `扩展 ${rep.expansions.length} 个` : '没有开扩展'} · 兵种表 ${rep.packSize} 个${
        rep.ai.opponent || rep.ai.ally ? ` · AI ${rep.ai.level === 'basic' ? '初级' : '高级'}` : ''
      }</li>
      <li>${rep.sides
        .map((x) => `${x.side} 方 ${x.cities} 城 / ${x.units} 兵 / 最高时代 ${x.eras[0] ?? '-'}`)
        .join('　')}</li>
      <li>阵容：${rep.sides.map((x) => `${x.side} 方 ${roster(x)}`).join('；')}</li>
    </ul>
    ${
      info.detail
        ? `<div class="hint report-detail">这局还记了逐回合摘要：${escapeHtml(info.detail)}</div>`
        : ''
    }
    <div class="hint report-privacy">
      发送上面的对局统计、版本、可用的回合汇总、测试批次和用于去重的随机浏览器代号。
      不含玩家名、房间码、棋盘坐标和逐步动作，不关联任何账号。发送后无法单独撤回。复制或下载的本机复盘文件可包含动作和地图配置。
    </div>
    <label class="report-opt">
      <input type="checkbox" data-act="report-opt" ${info.optedIn ? 'checked' : ''} />
      <span>允许发送结算战报（仍需手动点上传，与自动诊断独立）</span>
    </label>
    <div class="report-actions">
      <button class="btn btn-sm btn-primary" data-act="report-upload" ${canSend ? '' : 'disabled'}>${
        info.status === 'done' ? '已上传' : '匿名上传这局'
      }</button>
      <button class="btn btn-sm" data-act="report-copy">复制报告</button>
      <button class="btn btn-sm" data-act="report-download">下载 .json</button>
    </div>
    ${status}
  </div>`;
}

/**
 * 技能菜单。
 *
 * 长得和"可建造""产兵"一样，因为它们回答的是同一类问题：
 * "这一回合，我手上这几个人能做什么"。冷却是灰按钮，不是不显示——
 * 玩家要知道"再等一回合"，而不是以为技能丢了。
 *
 * 名字里的 hero 曾是历史包袱：这套框架最早只服务奇想的英雄技能，
 * 现在修士、建筑也在用。2026-12-04（C-6）**函数名已经改成不含 hero 的写法**，
 * 但**给玩家看的字里也不许出现"英雄"**——修士放雷法不是"英雄技"。
 */
function skillBlock(
  s: GameState,
  units: Unit[],
  opts?: {
    /**
     * 只列「别忘了放」且**现在就能放**的那几条（`SkillDef.mustCast`）。
     *
     * "没选中任何单位"那一页走这个模式：那一页原来把每个兵的每条技能都铺出来，
     * 一回合几十个法术之后就是一面墙，真正要紧的那条反而没人看见。
     * 现在只留"漏了就补不回来"的，其余的选中那个兵再看。
     */
    mustCastOnly?: boolean;
    /** 收起状态（mustCastOnly 下条目也会多起来，走长列表收纳那套） */
    open?: boolean;
  },
): string {
  const rows: string[] = [];
  for (const u of units) {
    const def = utype(s, u.type);
    /* 不能拿 `skillsOf(s, u)`（兵种天赋技能）当入口守卫：物品/能力授予的技能
     * （如牧民的「资料卷」→ 能力「资料卷持有者」→ 技能「翻阅」）不在天赋技能表里，
     * 会把整个技能区跳过。`activeSkillsOf` 已经并入了这些授予的技能，直接空就跳过。 */
    const skills = activeSkillsOf(s, u);
    if (skills.length === 0) continue;
    for (const k of skills) {
      /*
       * 「待放」那一页只要两样：作者标了 `mustCast`，而且**此刻就绪**。
       * 没就绪的不列——这一页的语义是"现在该你出手了"，不是"技能一览"；
       * 冷却中的那几条在选中这个兵之后照样是灰按钮，不会丢。
       */
      if (opts?.mustCastOnly && !(k.def.mustCast === true && k.ready)) continue;
      // 充能型技能要把"还剩几发"写在脸上：写成"就绪/冷却"会让人以为
      // 只能一次一次地等，而它其实是"攒着可以连开"的那一类。
      const chargeNote = k.chargeMax > 0 ? ` · ${k.charge}/${k.chargeMax} 发` : '';
      let status = '就绪';
      if (!k.ready) {
        if (k.notReadyReason) {
          status = k.notReadyReason; // 优先显示扩展给的原因（比如：攻击次数不足）
        } else if (k.chargeMax > 0 && k.charge <= 0) {
          status = `${k.toNext} 回合回一发`;
        } else if (k.cd > 0) {
          status = `${k.cd} 回合`;
        } else {
          status = '未就绪';
        }
      }
      /*
       * 状态文字拆成两份用：
       *   · `statusBrief` 印在按钮右边，**只留最前面那个词**
       *     （"灵力不足（40 / 60）" → "灵力不足"）；
       *   · `status` 全文塞进 title，鼠标停上去还能读到完整理由。
       *
       * 为什么：状态那一格是 `white-space: nowrap` 的。法术的理由动辄十几个字
       * （"灵力不足（40 / 60）"就是十一个字），不截断就会把左边的技能说明
       * 挤成一列竖排的字——玩家读不出这是哪个法术。
       * 2026-11-20：理由文案本身也压短了，`.price` 再加了宽度上限，这里只留
       * "冒号前面那个词"，是三层里最外面的一层。
       */
      const statusBrief = status.split(/[（(：:]/)[0]!.trim();
      /* 技能名字开头不再拼兵种名（「炼气士 · 御空」「炼气士 · 踏空」长得太像，
       * 只留技能名本身） */
      const inner =
        `<span class="unit-chip ${u.owner.toLowerCase()}" style="width:26px;height:26px;font-size:var(--fs-sm)">${def.short}</span>` +
        `<span class="meta"><b>${k.def.name}${chargeNote}</b><span>${escapeHtml(k.def.summary)}</span></span>` +
        `<span class="price" title="${escapeHtml(status)}">${escapeHtml(statusBrief)}</span>`;
      const title = `${k.def.name}｜${k.def.summary.replace(/<[^>]+>/g, '')}｜${status}`;

      /*
       * 要填一个值的技能（SkillDef.input）：行本身变成**静态卡片**，
       * 下面单独一行"输入框 + 施放"。
       *
       * 不把 input 塞进按钮里：那是嵌套交互元素，点输入框会连带触发按钮的点击
       * ——玩家还没打完字，法术就已经放出去了。
       */
      if (k.def.input) {
        const kind = k.def.input.kind === 'number' ? 'number' : 'text';
        rows.push(
          `<div class="skill-item">
             <div class="recruit-btn skill-btn is-static" title="${escapeHtml(title)}">${inner}</div>
             <div class="skill-input-row">
               <input class="skill-input" type="${kind}" inputmode="${kind === 'number' ? 'numeric' : 'text'}"
                 placeholder="${escapeHtml(k.def.input.label)}"
                 ${k.ready ? '' : 'disabled'} />
               <button class="btn btn-sm" data-act="hero-skill" data-id="${u.id}" data-skill="${k.def.id}"
                 ${k.ready ? '' : 'disabled'}>施放</button>
             </div>
           </div>`,
        );
        continue;
      }

      rows.push(
        `<button class="recruit-btn skill-btn" data-act="hero-skill" data-id="${u.id}" data-skill="${k.def.id}" ${
          k.ready ? '' : 'disabled'
        } title="${escapeHtml(title)}">${inner}</button>`,
      );
    }
  }
  if (rows.length === 0) return '';
  // 菜单底下原来有一句"技能不占行动，每个英雄每回合最多一次"的总说明。
  // 现在技能五花八门（有的占移动、有的耗灵石、有的能连发），一句话概括不了，
  // 所以删掉——代价与冷却都写在每个按钮自己的小字上了。
  if (opts?.mustCastOnly) {
    /*
     * 「待放」这一页的标题不写"技能"：它回答的是"现在该出手了吗"，
     * 不是"这个兵会什么"。写得含糊，玩家还是会把它当成技能一览表划过去。
     *
     * 条数多起来的时候走长列表收纳（和产兵同一套零件）。这里的门槛比产兵小得多：
     * 产兵一屏放得下二十行也不算多，而"待办"超过五个就已经看不过来了。
     */
    const body = foldRows(rows, {
      key: 'skill:must-cast',
      open: opts.open === true,
      limit: MUST_CAST_KEEP,
      noun: '个技能',
    });
    return `<div class="card-title" style="margin-top:14px">待放</div>
    <div class="recruit-list">${body}</div>`;
  }
  return `<div class="card-title" style="margin-top:14px">技能</div>
    <div class="recruit-list">${rows.join('')}</div>`;
}

/**
 * 扩展声明的"单位操作"按钮（学法术、遗忘法术……）。
 *
 * 核心不知道这些按钮是干什么的：文案、能不能点、右边的短提示全由扩展的
 * `unitActions` 给出，点击只会发一个 `UNIT_ACTION { unitId, actionId }` 回去。
 *
 * 为什么不在核心这里写死"学法术"：那等于让界面认识修真包，而这套代码的
 * 分层是"界面不认识任何扩展"。一个通用的按钮位比一条特例便宜得多，
 * 藏经阁之后的静心阁、宗门研发都能直接复用。
 */
function unitActionBlock(
  s: GameState,
  u: Unit,
  me: PlayerId,
  opts: { query: string; filter: string; folds: ReadonlySet<string> },
): string {
  /** 先把所有扩展的按钮收齐，再统一筛、统一分组 */
  const all: UnitActionOption[] = [];
  for (const e of activeExpansions(s)) {
    all.push(...(e.hooks.unitActions?.({ state: s, unit: u, viewer: me }) ?? []));
  }
  const hasAltar = owns(s, u, ASCEND) || owns(s, u, SEND);
  const hint = !ruleOn(s, GATE) ? '' : hasAltar && underConstruction(u) ? '完工后可用。'
    : hasAltar && u.status?.[CONFUSION] ? '混乱中，本回合不能使用。'
    : owns(s, u, SEND) ? `可送走 ${SEND_RADIUS} 格内可见敌神或送回己神。每点剩余生命 1 金，最多 ${SEND_CAP} 金。`
    : owns(s, u, ASCEND) ? `献祭前信仰 ${faith(s, me)} / ${ASCEND_NEED} · ${slotSummary(s, me)}。先选台上或相邻的己方部队，再选献祭对象。确认后支付 ${ASCEND_PRICE} 金。`
    : owns(s, u, signOf('zonbi')) || owns(s, u, signOf('yomi')) ? '仅显示本轮及上轮在附近阵亡、尚未复生的部队。' : '';
  const guide = hint ? `<div class="hint">${escapeHtml(hint)}${all.length ? '' : ' 当前没有可选目标。'}</div>` : '';
  if (all.length === 0) return guide;

  /*
   * 搜索：和产兵那个搜索框同一套口径（空格分词、全部命中才算）。
   * `detail` 也进搜索范围——法术的说明才是玩家真正记得住的那部分。
   */
  const words = opts.query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  const hay = (o: UnitActionOption) =>
    `${o.label} ${o.detail ?? ''} ${o.search ?? ''}`.toLowerCase();
  const pooled = words.length === 0 ? all : all.filter((o) => words.every((w) => hay(o).includes(w)));

  /*
   * 筛选：只有扩展给了 `filter` 的条目才分档。没给的（"服用丹药"这类不分档的
   * 公共项）在筛选时**照样显示**——它们不属于任何一层，没理由被某一档连带藏掉。
   */
  const filters = new Map<string, { label: string; order: number }>();
  for (const o of pooled) {
    if (o.filter) filters.set(o.filter.value, { label: o.filter.label, order: o.filter.order ?? 0 });
  }
  const activeFilter = opts.filter !== '' && filters.has(opts.filter) ? opts.filter : '';
  const shown =
    activeFilter === ''
      ? pooled
      : pooled.filter((o) => !o.filter || o.filter.value === activeFilter);

  /*
   * 筛选栏只在"真的分得出两档以上"时出现。一档的时候摆一排按钮，
   * 点下去一个都筛不掉——那比没有更让人困惑（和产兵的 packRow 同一条规矩）。
   */
  const chipRow =
    filters.size < 2
      ? ''
      : `<div class="chip-row pack-row">
           <button class="chip ${activeFilter === '' ? 'active' : ''}" data-act="action-filter" data-value="">全部 ${pooled.length}</button>
           ${[...filters.entries()]
             .sort((a, b) => a[1].order - b[1].order)
             .map(([value, f]) => {
               const n = pooled.filter((o) => o.filter?.value === value).length;
               return `<button class="chip ${activeFilter === value ? 'active' : ''}" data-act="action-filter" data-value="${escapeHtml(value)}">${escapeHtml(f.label)} ${n}</button>`;
             })
             .join('')}
         </div>`;

  const queryBox =
    all.length < 6
      ? ''
      : `<div class="recruit-search">
           <input type="search" class="recruit-search-input" data-act="action-search"
             value="${escapeHtml(opts.query)}" placeholder="搜索名称或效果" autocomplete="off" spellcheck="false" />
           <span class="recruit-search-count">${shown.length}/${all.length}</span>
         </div>`;

  if (shown.length === 0) {
    return `${queryBox}${chipRow}<div class="hint">没有匹配的条目。${
      opts.query || activeFilter
        ? '<button class="link-btn" data-act="action-clear" type="button">清掉筛选</button>'
        : ''
    }</div>`;
  }

  /** 按扩展给的 `group` 分组：同一组一个标题 */
  const groups = new Map<string, UnitActionOption[]>();
  for (const o of shown) {
    const title = o.group ?? '研修';
    groups.set(title, [...(groups.get(title) ?? []), o]);
  }

  /*
   * 折叠门槛跟着**筛完之后**的条数走：搜到只剩三门法术时不该再折一次，
   * 这和产兵那边是同一个判据（见 list-fold.ts）。
   */
  const keep = foldLimit(shown.length);
  const blocks = [...groups.entries()]
    .map(([title, rows]) => {
      const key = `action:${u.id}:${title}`;
      const body = foldRows(
        rows.map((o) => {
          const confirmAttr = o.confirm ? ` data-confirm="${escapeHtml(o.confirm)}"` : '';
          /*
           * `title` 里放全文：右边的理由格封了顶（见 style.css 的 .recruit-btn .price），
           * 超长会打点。不把全文挂在这儿，玩家就只能看到一个"…"，比不显示更糟。
           */
          const tip = [o.label, o.detail, o.note].filter(Boolean).join('｜');
          return `<button class="recruit-btn action-btn" data-act="unit-action" data-id="${u.id}" data-action="${escapeHtml(o.id)}"${confirmAttr} ${o.disabled ? 'disabled' : ''} title="${escapeHtml(tip)}">
           <span class="unit-chip ${u.owner.toLowerCase()}" style="width:26px;height:26px;font-size:var(--fs-sm)">${escapeHtml(o.label.slice(0, 1))}</span>
           <span class="meta"><b>${escapeHtml(o.label)}</b>${o.detail ? `<span>${escapeHtml(o.detail)}</span>` : ''}</span>
           <span class="price">${escapeHtml(o.note ?? '')}</span>
         </button>`;
        }),
        { key, open: opts.folds.has(key), limit: keep, noun: '项' },
      );
      return `<div class="card-title" style="margin-top:14px;white-space:pre-line">${escapeHtml(title)}</div>
    <div class="recruit-list">${body}</div>`;
    })
    .join('');

  return `${guide}${queryBox}${chipRow}${blocks}`;
}

/**
 * 给上帝模式：把"这一格/这支兵"的**完整**属性卡原样吐出来。
 *
 * 沙盒原来点一下只弹一句"名字 血量"，光环、规则加成、真实数值、技能按钮
 * 全都看不见——而"某支兵站在某条光环里到底剩多少攻"恰恰是摆沙盒最想验证的事。
 * 所以这里不另写一份精简版：**直接复用**正常对局的 renderDetail，
 * 让两个界面的数字天生同源（否则迟早会出现"沙盒说 12、实战打出来是 15"）。
 */
export function detailCardHtml(input: PanelInput, myTurn: boolean): string {
  // 选中单位时和侧栏同一个入口：按 unitTab 分发（基础信息 / 动作 / 背包），
  // 没指定 unitTab（沙盒等调用方）保持原来的整卡。
  const card = input.selectedUnit && !input.selectedCityId && !input.selectedTile && input.unitTab
    ? renderUnitTab(input.selectedUnit, input, input.unitTab, myTurn)
    : renderDetail(input, myTurn);
  return `<div class="card">${card}</div>`;
}

/**
 * 扩展往侧栏里插的**成品 HTML**（天气块这类带颜色徽标的）。
 *
 * 和 `getUnitPanelLines` 的分工：那个是纯文本行、核心会转义；这个原样插入，
 * 所以只能由扩展拼——扩展是代码，不是用户输入。
 *
 * `unit` 有值表示"看的是这个单位"，`x/y` 是它脚下那一格：
 * 天气这类按格算的东西，两种卡走同一个入口。
 */
/**
 * 扩展塞进属性网格的格子（2026-12-14）。
 *
 * ── 为什么单开一个口子，而不是继续在核心堆硬编码 ──────────────
 *
 * 上面「魔法攻击 / 魔抗」那一格是核心直接 import 奇想包的 `magic.ts`
 * 画出来的——那是"核心认识某个扩展的属性"的典型。
 * 修真把真元从能力改回属性之后，也该进这一排数字（它本来就是属性），
 * 但**不能再往核心加第二段硬编码**。
 *
 * 所以走 `Expansion.getUnitStatCells`：核心只负责把返回的
 * {label, value} 画成格子，不知道那是真元还是别的什么。
 *
 * `label` 要转义（扩展虽然是自己人，但面板文案里出现过玩家输入的
 * 兵种名）；`value` 也转义——同理，别为了省事留一个注入点。
 */
function extStatCells(s: GameState, unit: Unit): string {
  const cells: string[] = [];
  for (const e of activeExpansions(s)) {
    if (!e.hooks.getUnitStatCells) continue;
    /*
     * 光环查询在这里递给扩展：UI 层已经在 `auras` 的下游
     * （它会 import `expansions` 和 `ability-registry`），
     * 而 `hooks.ts` 在上游导不进来——所以由这一层查好、传进去。
     */
    const cellsOf = e.hooks.getUnitStatCells({
      state: s,
      unit,
      auraPct: (key) => {
        const v = allyAuraOf(s, unit, key);
        return typeof v === 'number' ? v : 0;
      },
      baseStat: (def, u, key, value) => applyBaseStatModifiers(def, u, key, value),
    });
    for (const cell of cellsOf) {
      cells.push(
        `<div class="info-row"><span>${escapeHtml(cell.label)}</span><b>${escapeHtml(cell.value)}</b></div>`,
      );
    }
  }
  return cells.join('');
}

function extPanelHtml(
  s: GameState,
  x: number,
  y: number,
  unit: Unit | undefined,
  me: PlayerId,
  board: BoardId,
): string {
  const parts: string[] = [];
  for (const e of activeExpansions(s)) {
    if (!e.hooks.getTilePanelHtml) continue;
    // `board` 必须传：按格算的扩展（天气/灵气）要凭它判断"这一格在哪"
    const html = e.hooks.getTilePanelHtml({ state: s, x, y, unit, board, viewer: me });
    if (html) parts.push(html);
  }
  return parts.join('');
}


/**
 * 「背包 / 装备」页（照上帝模式那样把背包单开一个页签）。
 *
 * 一页装齐所有"物品"相关的东西：
 *   · 抬头：远征兵的「编号 · Lv · 携带 x/3」（原来远征条那一行）；
 *   · **装备槽**（gear / 装甲 5 类）：远征 3 格的样子——品质色 + 名字 + 效果字 + 动作按钮；
 *   · **非装备槽**（丹药 / 识海 / 藏书）：修真丹药列表的样子——名字 + 剩余 + 使用 + 放下；
 *   · **装甲装配**（原来 `armorBlock` 的整块：插槽 / 已装 / 可装 / 拆卸 / 设备 / 整备）；
 *   · **脚下物品**：能捡的一行「拾取」按钮（走 `item-pickup`）。
 * 只画自己的单位；有操作权才出按钮。
 */
function unitPackTabHtml(s: GameState, u: Unit, input: PanelInput, myTurn: boolean): string {
  const me = input.me ?? s.current;
  const mine = u.owner === me && myTurn;
  const parts: string[] = [];

  /* 抬头（远征兵的编号 · Lv · 携带 x/3）——原来在远征条 `raidSlots` 上 */
  {
    const roster = input.rogueUnit;
    const serial = roster?.serial ?? u.rosterUid?.replace(/^u_/, 'R-') ?? '';
    if (roster || u.rosterUid) {
      const rank = roster?.rank ?? Number(/~R(\d+)/.exec(u.type)?.[1] ?? 0);
      const gearCount = itemsOf(u).filter((it) => it.slot === 'gear').length;
      parts.push(`<div class="rb-pack">${escapeHtml(String(serial))} · Lv.${rank} · 携带 ${gearCount}/3</div>`);
    }
  }

  /* 装甲素体优先把「先选插槽再选装备」的装配工作台放在最上方，避免背包条目把装配顶到下面 */
  const isArmorFrame = !!s.unitTypes[u.type]?.armorFrame;
  const freeMount = godFreeMount(s);
  const canMountAct = freeMount ? !input.spectator && !input.commander : mine;
  const armorHtml = isArmorFrame
    ? armorBlock(s, u, mine, { canMountAct, freeMount, activeSlot: input.armorSlot })
    : '';
  if (armorHtml) parts.push(`<div class="pack-armor">${armorHtml}</div>`);

  /* 背包：按槽位类型分组，**每件一行「列表行」**（像装甲装配那组那样）。
   * 一行 = [槽位角标] [名字 + 效果小字] [右边：品质徽标] + 下面一行[操作按钮]。
   * 装甲素体已装模块会在上方装配台直观展示，这里把装甲槽背包明细收进底部折叠块，
   * 既避免同一件模块在顶部重复显示两遍，又保留普通对局的背包明细与销毁入口。 */
  const groups = bagOf(s, u).filter((g) => {
    if (g.items.length > 0) return true;
    if (isArmorFrame && ARMOR_SLOT_SET.has(g.slot)) return false;
    return g.cap > 0;
  });
  const SLOT_CHIP: Record<string, string> = { gear: '装', pill: '丹', sea: '识', book: '书', main: '主', sub: '副', plate: '甲', pack: '背', system: '统', device: '外', anomaly: '异' };
  const normalBagBlocks: string[] = [];
  const armorBagBlocks: string[] = [];
  let armorBagCount = 0;
  if (groups.length > 0) {
    for (const g of groups) {
      const title = escapeHtml(slotNameOf(g.slot));
      const chipChar = SLOT_CHIP[g.slot] ?? '?';
      const rows: string[] = [];
      for (const inst of g.items) {
        const def = itemDefOf(inst.id);
        const name = def?.name ?? inst.id;
        const active = def ? isItemActive(def, inst) : false;
        /* 品质徽标只在物品真的有品质时才画：品质是远征/搜打撤专属（装备 / 许可 / 封条），
         * 其它物品（丹药、法器、装甲模块、收容物物品……）是「无品质」——以前 `itemRarity`
         * 的兜底 `?? 1` 把它们都显示成「普通」。 */
        const r = hasRarity(inst.id) ? itemRarity(inst.id) : null;
        const verb = def ? useVerbOf(def) : { on: '使用', off: '关闭' };
        const mod = MODULES[inst.id];
        const effect = (mod ? moduleSpecText(mod) : def?.summary ?? '').replace(/\s+/g, ' ');
        const effectHtml = effect ? `<span>${escapeHtml(effect)}</span>` : '';
        /* 用不了的原因写出来（丹药满血/满灵力…）：按钮灰着 + 旁边一句 */
        const why = mine && def?.activate === 'active' ? def.useProblem?.(s, u, inst) ?? null : null;
        const eqBtn = mine && def && def.activate === 'active'
          ? `<button class="btn btn-xs" data-act="unit-action" data-id="${escapeHtml(u.id)}" data-action="${escapeHtml(useItemActionId(inst.uid))}"${why ? ' disabled' : ''} title="${escapeHtml(why ?? '')}">${active ? verb.off : verb.on}</button>`
          : '';
        const destroy = !!def && dropModeOf(def) === 'destroy';
        /* 模块销毁会退一半金币——数字补在按钮上，别让人猜 */
        const destroyRefund = destroy && mod ? Math.floor(mod.cost / 2) : 0;
        const dropLabel = destroy ? (destroyRefund > 0 ? `销毁 +${destroyRefund} 金` : '销毁') : g.slot === 'gear' ? '丢弃' : '放下';
        const dropTitle = destroy
          ? `销毁后这件物品会直接消失，不会掉在地上，也不能再捡回来${destroyRefund > 0 ? `（退还 ${destroyRefund} 金）` : ''}`
          : '';
        const dropBtn = mine
          ? `<button class="btn btn-xs${destroy ? ' pack-item-destroy' : ''}" data-act="unit-action" data-id="${escapeHtml(u.id)}" data-action="${escapeHtml(dropItemActionId(inst.uid))}" data-slot="${g.items.indexOf(inst)}" data-slot-id="${escapeHtml(g.slot)}"${destroy ? ` data-confirm="${escapeHtml(dropTitle)}" title="${escapeHtml(dropTitle)}"` : ''}>${dropLabel}</button>`
          : '';
        const meta = [
          inst.left !== undefined ? `×${inst.left}` : '',
          active ? '生效中' : '',
          why ? why : '',
        ].filter(Boolean).join(' · ');
        rows.push(`<div class="pack-item${active ? ' is-active' : ''}"${r !== null ? ` data-rarity="${r}"` : ''} title="${escapeHtml(def?.summary ?? '')}">
          <span class="unit-chip ${u.owner.toLowerCase()} pack-item-chip">${chipChar}</span>
          <span class="meta">
            <b>${escapeHtml(name)}${meta ? ` <small>${escapeHtml(meta)}</small>` : ''}</b>
            ${effectHtml}
          </span>
          <span class="pack-item-side">
            ${r !== null ? `<span class="rb-rarity" data-rarity="${r}">${rarityLabel(r)}</span>` : ''}
            ${eqBtn || dropBtn ? `<span class="pack-item-acts">${eqBtn}${dropBtn}</span>` : ''}
          </span>
        </div>`);
      }
      /* 「不占槽」的槽（收容物物品）没有上限：别印成 「n / Infinity」 */
      const capHint = Number.isFinite(g.cap) ? `${g.items.length} / ${g.cap}` : `${g.items.length}`;
      const groupHtml = `<div class="pack-group"><div class="pack-group-head"><b>${title}</b><span class="hint">${capHint}</span></div>
        <div class="pack-list">${rows.join('')}</div></div>`;
      if (isArmorFrame && ARMOR_SLOT_SET.has(g.slot)) {
        armorBagBlocks.push(groupHtml);
        armorBagCount += g.items.length;
      } else {
        normalBagBlocks.push(groupHtml);
      }
    }
  } else if (u.rosterUid || input.rogueUnit) {
    normalBagBlocks.push('<div class="hint">背包是空的。</div>');
  }
  if (normalBagBlocks.length > 0) parts.push(...normalBagBlocks);
  if (armorBagBlocks.length > 0) {
    parts.push(`<details class="armor-bag-fold"><summary class="armor-bag-summary">模块背包明细<span class="hint">已装 ${armorBagCount} 件</span></summary><div class="armor-bag-body">${armorBagBlocks.join('')}</div></details>`);
  }

  /* 脚下物品：能捡的（`item:<id>` 掉落；按钮 `item-pickup`） */
  const dropsHere = (s.drops ?? []).flatMap((d, index) =>
    d.x === u.x && d.y === u.y && d.fromType.startsWith('item:')
      ? [{ index, id: d.fromType.slice(5) }]
      : [],
  );
  if (dropsHere.length > 0) {
    parts.push(`<div class="rb-floor"><b>脚下物品</b>${dropsHere.map(({ index, id }) => {
      const def = itemDefOf(id);
      return `<div class="rb-floor-item"><span>${escapeHtml(def?.name ?? id)}</span><button class="btn btn-xs" data-act="item-pickup" data-id="${escapeHtml(u.id)}" data-drop-index="${index}">拾取</button></div>`;
    }).join('')}</div>`);
  }

  const body = parts.length > 0
    ? `<div class="rb-pack">${parts.join('')}</div>`
    : '<div class="hint">这个单位没有背包，也没有可装的物品。</div>';
  return body;
}

/**
 * 单位「基础信息」页：抬头、移动和攻击余量、血条、状态行、
 * 属性网格；后来又把攻击预览、当前属性、驻守金矿、扩展块、可建造、说明、
 * 进阶操作、单位管理挪了回来。「动作」页只剩技能、单位动作、搭载、货舱。
 */
function renderUnitBase(input: PanelInput, myTurn: boolean, selectedUnit: Unit): string {
  const { view, me: meRaw } = input;
  const s = view.state;
  const me: PlayerId = meRaw ?? s.current;
  const def = utype(s, selectedUnit.type);
  const ratio = selectedUnit.hp / maxHpOf(s, selectedUnit);
  const spectator = input.spectator === true;
  const readOnly = spectator || input.commander === true;
  const mine = !readOnly && selectedUnit.owner === me;
  const bounty = spectator ? 0 : musouBountyFor(s, me, selectedUnit);
  const readyToMove = canMove(selectedUnit) && movePower(s, selectedUnit) > 0 && !underConstruction(selectedUnit);
  const held = input.orders?.held.some(u => u.id === selectedUnit.id);
  const canHold = held || input.orders?.all.some(u => u.id === selectedUnit.id);
  const readyToAttack = canAttack(selectedUnit) && isArmed(s, selectedUnit) && !underConstruction(selectedUnit);
  const refund = disbandRefundOf(s, selectedUnit);
  const canDisband = !spectator && selectedUnit.owner === me && myTurn
    && !activeExpansions(s).some(e => e.hooks.disbandProblem?.({ state: s, unit: selectedUnit }));
  const canBuildNow = mine && !selectedUnit.acted;
  const elNow = elementOf(s, selectedUnit);
  const hasMastery = (def.abilities ?? []).includes('element-mastery');
  const canShift = cycleOfDef(def).length > 1;
  const buildables = buildListFor(s, def, selectedUnit.owner).ids
    .map((id) => s.unitTypes[id])
    .filter((x): x is UnitTypeDef => !!x);
  /* 敌方的产兵建筑：基础信息页给一句说明（动作页里没有产兵块可看） */
  const campFoeLine = isProducer(def) && !campIsMine(input, selectedUnit, me)
    ? campFoeHint(s, selectedUnit)
    : '';
  /* 2027-01-01：说明区两段（核心说明 + 扩展行）和场上搜索共用同一个来源（unitPanelNoteLines） */
  const notesAll = unitPanelNoteLines(s, def, me, selectedUnit);
  const noteCount = describeUnit(s, def, undefined, selectedUnit).length;
  const notes = notesAll.slice(0, noteCount);
  const customLines = notesAll.slice(noteCount);
  /* 2026-12-30 用户：没解锁的词条「完全隐形」——规则书还锁着的能力，单位卡上连
   * 名字和悬停提示都不该出现（和地形卡的能力芯片同一个判断）。 */
  const clearedNow = clearedLevelSetNow();
  const abChips = unitAbilityIdsOf(s, selectedUnit)
    .map((id) => abilityById(id))
    .filter((a): a is NonNullable<typeof a> => Boolean(a))
    .filter((a) => !manualTermLocked(`ab-${a.id}`, clearedNow))
    .map((a) => {
      /* 甜味空气糖可叠吃——「生物力场 n」（n = 吃糖次数，只影响减伤 10×n）。
       * 能力 id 不变；只在显示层带 n（n=1 仍叫生物力场）。 */
      const n = Number((selectedUnit.custom as Record<string, unknown> | undefined)?.[CANDY_EAT_COUNT_KEY] ?? 0);
      const shownName = a.id === 'air-candy-biofield' && Number.isFinite(n) && n > 1 ? `${a.name} ${n}` : a.name;
      /* 能力自带 valueLabel（在这个兵身上现算的数值，如货舱「上限 2」）时拼在标题后，
       * 和规则书 traitsOf 走同一个函数——面板与规则书看到的数是同一个来源。 */
      const value = a.valueLabel?.(def) ?? null;
      const baseTitle = a.id === 'air-candy-biofield' && Number.isFinite(n) && n > 1
        ? `${a.summary}（当前减伤 ${10 * n}）`
        : (a.summary || a.name);
      const title = value ? `${baseTitle}（${value}）` : baseTitle;
      /* 悬停即出完整说明（hovertip）：`data-hover-tip` 宿主 + 里面藏一份 `.hover-tip` 数据，
       * 由 main.ts 的通用浮层搬到 body 上显示（不必点开）。点击仍然保留「查百科」。
       * 宿主用 span 包一层（button 的悬停事件在部分浏览器里不稳定；宿主不能是 disabled）。 */
      const tip = `<span class="hover-tip" hidden><span class="tip-title"><b>${escapeHtml(a.name)}</b></span><span class="tip-row tip-abil">${escapeHtml(title)}</span></span>`;
      return `<span class="unit-ab-tip-host" data-hover-tip><button type="button" class="unit-ab-chip" data-act="wiki-term" data-term="${escapeHtml(a.name)}">${escapeHtml(shownName)}</button>${tip}</span>`;
    })
    .join('');
  const abChipsBlock = abChips ? `<div class="unit-ab-chips">${abChips}</div>` : '';
  const noteLines = notes.map((n) => `<div>· ${n}</div>`).join('');
  const extLines = customLines.map((l) => `<div>· ${escapeHtml(l)}</div>`).join('');
  const notesFoldOpen = (input.openFolds ?? NO_FOLDS).has('unit:notes');
  const totalNoteLines = notes.length + customLines.length;
  const notesBlock =
    abChipsBlock +
    (totalNoteLines === 0
      ? ''
      : totalNoteLines > UNIT_NOTES_FOLD_AT
        ? `<details class="card-fold unit-notes-fold" data-fold="unit:notes"${notesFoldOpen ? ' open' : ''}>
             <summary class="card-title fold-head">说明 <span class="hint">${totalNoteLines} 条</span></summary>
             ${
               customLines.length > 0
                 ? `<div class="unit-notes ext">${extLines}</div>`
                 : ''
             }
             ${notes.length > 0 ? `<div class="unit-notes">${noteLines}</div>` : ''}
           </details>`
        : `${
            customLines.length > 0 ? `<div class="unit-notes ext">${extLines}</div>` : ''
          }${notes.length > 0 ? `<div class="unit-notes" style="margin-top: 8px">${noteLines}</div>` : ''}`);
  const budget = buildables.length && mine && myTurn && defenseEnabled(input) ? cityBudget(view, me) : undefined;
  const buildBlock =
    buildables.length === 0 || !mine
      ? ''
      : `<div class="card-title" style="margin-top:14px">可建造 <span class="hint">${buildables.length} 种</span></div>
         ${budgetPanel(budget)}
         ${groupBuilds(buildables.map((b) => b.id))
           .map(
             (g) => `<div class="recruit-group">
               <div class="recruit-group-title">${BUILD_GROUP_LABEL[g.group]} · ${g.ids.length}</div>
               <div class="recruit-list">${g.ids
           .map((id) => {
             const b = s.unitTypes[id]!;
             const price = recruitResCost(s, me, b);
             const costMult = (isRisingCostActive(s) || isProductionOverheatActive(s))
               ? challengeCostMultiplier(s, me, b.id) : 1;
             const dis = !canBuildNow || !canPay(s.players[me], price);
             const siteNeed = adjacentRequirementText(
               b,
               (id) => s.unitTypes[id]?.name ?? id,
             );
             const tag = g.group === 'temple' ? (GATE_ABILITIES.find(a => a.id === b.id)?.summary ?? '') :
               (isBridgeDef(b)
                 ? `架在${(b.buildOn ?? ['water']).map((t) => terrainNameOf(t)).join('/')}上 · 双向通行`
                 : isProducer(b)
                   ? `能产兵${produceEveryTurns(b) > 1 ? `（${produceEveryTurns(b)} 回合一批）` : ''} · ${(
                       b.buildOn ?? []
                     )
                       .map((t) => terrainNameOf(t))
                       .join('/')}`
                   : hasFlag(b, 'reactionShot')
                     ? `反应射击 · 基础射程 ${b.range} 格`
                     : b.incomeByTerrain || b.income || b.yield
                       ? `产出 ${yieldShort(b)}`
                       : '工事') + (siteNeed ? ` · ${siteNeed}` : '');
             const mods: string[] = [];
             const need = buildCostOf(b);
             const bp = buildPowerSpecOf(def);
             const power = bp?.power ?? 8;
             mods.push(
               need <= power
                 ? `建造 ${need} 点 · 当回合完工`
                 : `建造 ${need} 点 · 施工 ${Math.ceil(need / power)} 回合`,
             );
             if (bp && bp.sitesPerTurn < 0) mods.push('不占回合');
             else if (bp && bp.sitesPerTurn > 1) mods.push(`每回合可立 ${bp.sitesPerTurn} 座`);
             if ((b.footprint ?? 1) > 1) mods.push(`占 ${b.footprint}×${b.footprint}`);
             if (b.garrison) mods.push('可驻军');
             const tagLine = (mods.length > 0 ? `${tag} · ${mods.join(' · ')}` : tag)
               + (costMult > 1.001 ? ` · 本局涨价 ×${costMult.toFixed(2).replace(/\.?0+$/, '')}` : '');
             return `<button class="recruit-btn" data-act="build" data-type="${b.id}" ${dis ? 'disabled' : ''}>
               <span class="unit-chip ${me.toLowerCase()}" style="width:26px;height:26px;font-size:var(--fs-sm)">${b.short}</span>
               <span class="meta"><b>${b.name}</b><span>${unitStatLine(b)} · ${tagLine}</span>${!dis ? spendingHint(budget, price.gold ?? 0) : ''}</span>
               <span class="price">${costLabel(price)}</span>
             </button>`;
           })
           .join('')}</div>
             </div>`,
           )
           .join('')}
         <div class="hint" style="margin-top:8px">建造占用整回合 · 选址 ${CONFIG.buildRange} 格</div>`;

  const status: string[] = [];
  if (spectator) {
    status.push('观战中 · 仅查看');
  } else if (mine) {
    if (s.winner) status.push('对局已结束');
    else if (!myTurn) status.push('等待本方回合');
    else if (underConstruction(selectedUnit)) status.push(constructionLine(s, selectedUnit));
    else {
      status.push(readyToMove ? '可移动' : selectedUnit.moved ? '移动已用' : '不可移动');
      if (readyToAttack) {
        const left = attacksLeftOf(s, selectedUnit);
        status.push(left === attacksPerTurn(s, selectedUnit) ? `攻击未用 · ${left} 次` : `攻击剩余 · ${left} 次`);
        if (input.combatTargetCount !== undefined) status.push(input.combatTargetCount ? `当前有目标 · ${input.combatTargetCount}` : '当前无目标');
      } else status.push(isArmed(s, selectedUnit) ? '攻击已用' : '无攻击能力');
      if (held) status.push('本轮留守');
    }
  } else {
    if (selectedUnit.owner !== me) {
      const profile = selectedUnit.custom?.unitAiProfile ?? def.aiProfile;
      if (profile === 'core:sentry') status.push('守点警戒');
      if (profile === 'core:patrol') status.push('区域巡逻');
    }
    status.push(
      input.commander === true && selectedUnit.owner === me
        ? '指挥官模式 · 走位归 AI，可遣散'
        : `${s.players[selectedUnit.owner].name} · 仅查看`,
    );
  }
  const eff = effectiveStats(s, selectedUnit);
  const yields = unitYield(s, selectedUnit);
  const riverside = riverEconomy(s.config) && !!yields.gold &&
    adjacentToWater(s, selectedUnit.x, selectedUnit.y, boardIdOf(selectedUnit));
  const signed = (n: number): string => (n > 0 ? `+${n}` : String(n));
  const stats = effectiveStats(s, selectedUnit);
  const statTip = (title: string, lines: string[], rows: Array<{ label: string; value: string }>): string => {
    const head = rows.length > 0
      ? rows.map((r) => `<span class="tip-row">${escapeHtml(r.label)}：<b>${escapeHtml(r.value)}</b></span>`).join('')
      : '';
    const det = lines.length > 0
      ? lines.map((l) => `<span class="tip-row tip-abil">${escapeHtml(l)}</span>`).join('')
      : '';
    return `<span class="hover-tip" hidden><span class="tip-title"><b>${escapeHtml(title)}</b></span>${head}${det}</span>`;
  };
  const itemLines = (scope: string, items: Array<{ label: string; delta: number }>): string[] =>
    items.map((it) => `${scope} · ${it.label} ${signed(it.delta)}`);
  const rateOf = attacksPerTurn(s, selectedUnit);
  const leftAttacks = attacksLeftOf(s, selectedUnit);
  const statCell = (label: string, iconHtml: string, value: string, tip: string): string =>
    `<div class="info-row stat-chip" data-hover-tip><span class="stat-lbl">${iconHtml}${label}</span><b>${value}</b>${tip}</div>`;
  const atkTip = statTip(
    '攻击 / 护甲',
    [
      ...itemLines('攻', eff.atkItems),
      ...itemLines('甲', eff.armorItems),
    ],
    [
      { label: '当前', value: `${eff.atk} / ${eff.armor}` },
      { label: '基础', value: `${eff.atkBase} / ${eff.armorBase}` },
    ],
  );
  const atkCell = statCell(
    '攻击 / 护甲',
    uiIcon('atk', 'stat-ico stat-ico-atk'),
    `${eff.atk} / ${eff.armor}`,
    atkTip,
  );
  const chipArt = unitThumbHtml(
    {
      type: selectedUnit.type,
      def,
      owner: selectedUnit.owner,
      hp: selectedUnit.hp,
      custom: (selectedUnit.custom ?? null) as Record<string, unknown> | null,
      size: 34,
      mono: selectedUnit.type === 'statue',
      unit: selectedUnit,
    },
    unitDisplayName(s, selectedUnit),
  );
  return `
      <div class="unit-head">
        <div class="unit-chip ${selectedUnit.owner.toLowerCase()}${chipArt ? ' has-art' : ''}">${chipArt ?? def.short}</div>
        <div>
          <div class="unit-title">${escapeHtml(unitDisplayName(s, selectedUnit))}</div>
          <div class="unit-sub">${s.players[selectedUnit.owner].name} · ${isProducer(def) ? '前线产兵点' : layerName(s, selectedUnit)} · ${CATEGORY_NAME[def.category] ?? '单位'}${bounty > 0 ? ` · 击杀 +${bounty} 金` : ''}</div>
          ${!mine && !spectator && s.config.level?.musou?.chainTarget === selectedUnit.type ? '<div class="unit-sub">主动击杀后可继续攻击</div>' : ''}
        </div>
      </div>
      ${campFoeLine}
      <div class="unit-readiness" aria-label="单位行动状态">${status
        .map((label) => {
          const ready = label.startsWith('可移动') || label.startsWith('当前有目标');
          return `<span${ready ? ' class="is-ready"' : ''}>${label}</span>`;
        })
        .join('')}</div>
      <div class="hpbar"><i style="width:${ratio * 100}%;background:${barColor(ratio)}"></i></div>
      ${statusRow(selectedUnit)}
      ${stealthRow(s, selectedUnit, me)}
      ${floorDropsHtml(s, input.activeBoard ?? 'earth', (input.selectedUnitTile ?? selectedUnit).x, (input.selectedUnitTile ?? selectedUnit).y, me, input, true)}
      ${mine && myTurn && input.combatInspectMode ? '<p class="unit-next-action">选择红框目标</p>' : ''}
      ${mine && myTurn && input.reliefHint ? `<p class="unit-next-action">${escapeHtml(input.reliefHint)}</p>` : ''}
      ${mine && myTurn ? rebuildButton(input, selectedUnit) : ''}
      ${mine && myTurn ? evolveButtons(s, selectedUnit) : ''}
      ${mine && myTurn && isArmed(s, selectedUnit) ? `<button class="btn btn-sm btn-block combat-aim-btn" data-act="combat-aim"
        aria-pressed="${input.combatInspectMode === true}" ${readyToAttack && (input.combatTargetCount ?? 1) > 0 ? '' : 'disabled'}>
        ${uiIcon('swords')}<span>${input.combatInspectMode ? '退出攻击预览' : '攻击预览'}</span></button>` : ''}
      ${mine && myTurn && canHold ? `<button type="button" class="btn btn-sm btn-block unit-hold" data-act="idle-hold"
        aria-pressed="${!!held}" title="留守只跳过本轮轮巡，仍可手动操作">${uiIcon('flag')} ${held ? '解除留守' : '本轮留守'}</button>` : ''}
      ${
        // 当前属性：至尊法师每回合自己切一次，而属性决定"打出去带什么状态、
        // 暗形态下魔法段还 ×1.5"。不显示就是在让人猜——那个词会变成一枚纯装饰的徽标。
        elNow
          ? `<div class="info-row"><span>当前属性</span><b>${ELEMENT_NAME[elNow]}${
              canShift ? '（可切）' : ''
            }</b></div>${
              hasMastery && ELEMENT_EFFECT[elNow]
                ? `<div class="hint">${ELEMENT_EFFECT[elNow]}${
                    canShift ? ' · 点「转属性」切下一种' : ''
                  }</div>`
                : ''
            }`
          : ''
      }
      ${s.mineSites?.some(site => mineOccupant(s, site)?.id === selectedUnit.id)
        ? `<div class="hint"><b>驻守金矿 · 每回合 +${mineGold(s.config)} 金</b>　离开即停产。</div>` : ''}
      ${extPanelHtml(s, selectedUnit.x, selectedUnit.y, selectedUnit, me, boardIdOf(selectedUnit))}
      ${
        /* 阵营供电条（2026-12-23 用户：照「太空扩展包 → 空间站供电」的布局来）。
         * 和 `stationPowerHtml` 同一套 `.power-line / .power-bar / .power-nums`（一条横条 + 供/用/余量 +
         * 一行说明）。归属：上帝模式（me=null）按选中单位的主人 / 当前行动方；非上帝按 me；
         * 观战/复盘不画（别人名下的电）。没有电站 → 不画。 */
        (() => {
          const owner = spectator ? null : me ?? selectedUnit.owner ?? s.current ?? null;
          if (owner === null || energyBreakdown(s, owner).plants === 0) return '';
          return `<div class="unit-power">${powerBlockHtml(s, owner)}</div>`;
        })()
      }
      <div class="stat-grid">
        ${statCell(
          '生命',
          uiIcon('hp', 'stat-ico stat-ico-hp'),
          `${selectedUnit.hp} / ${maxHpOf(s, selectedUnit)}`,
          statTip('生命', [], [
            { label: '当前', value: `${selectedUnit.hp} / ${maxHpOf(s, selectedUnit)}` },
            { label: '基础', value: String(def.maxHp) },
          ]),
        )}
        ${statCell(
          '移动力',
          uiIcon('move', 'stat-ico stat-ico-move'),
          String(eff.move),
          statTip('移动力', itemLines('移', eff.moveItems), [
            { label: '当前', value: String(eff.move) },
            { label: '基础', value: String(eff.moveBase) },
          ]),
        )}
        ${atkCell}
        ${statCell(
          '射程 / 视野',
          uiIcon('range', 'stat-ico stat-ico-range'),
          `${effectiveRange(s, selectedUnit)} / ${stats.vision}`,
          statTip('射程 / 视野', [...itemLines('程', eff.rangeItems), ...itemLines('视', eff.visionItems)], [
            { label: '当前', value: `${effectiveRange(s, selectedUnit)} / ${stats.vision}` },
            { label: '基础', value: `${eff.rangeBase} / ${eff.visionBase}` },
          ]),
        )}
        ${extStatCells(s, selectedUnit)}
        ${
          // 多动：一回合能打几次、现在还剩几次。剩的次数少于总数时才看得出
          // "这个单位这回合还没打完"——所以永远显示"剩 / 共"，别只显示总数。
          // 2026-12-18：也只写当前（还剩）值，总数与基础放进悬停浮层。
          rateOf > 1
            ? statCell('攻击次数', '', `还剩 ${leftAttacks} 次`, statTip('攻击次数', [], [
                { label: '本回合上限', value: `${rateOf} 次` },
                { label: '本回合剩余', value: `${leftAttacks} 次` },
                { label: '兵种基础', value: `${def.burst ?? 1} 次` },
              ]))
            : ''
        }
        ${
          /*
           * 反应射击用掉的是同一份次数，所以"敌人还没来，但我这一轮已经打完了"
           * 这件事必须能看见。否则玩家会以为塔坏了——它上一次开火是在**对面的
           * 回合**里发生的，自己回合从头到尾没点过任何按钮。
           */
          hasFlag(utype(s, selectedUnit.type), 'reactionShot') &&
          attacksLeftOf(s, selectedUnit) < attacksPerTurn(s, selectedUnit)
            ? `<div class="info-row"><span>反应射击</span><b>本回合还剩 ${attacksLeftOf(
                s,
                selectedUnit,
              )} / ${attacksPerTurn(s, selectedUnit)} 发</b></div>`
            : ''
        }
        ${
          // 装甲素体：插槽与耗电必须写在属性卡上。
          // "这台还能装几件""它吃了多少电"是装配前最先要判断的两件事，
          // 以前只能点进装配坞里数按钮。
          //
          // "本方余量"只在**有电站**时才附上：一座电站都没有的时候那是个负数，
          // 写了只会让人以为哪里坏了（真正的原因写在装配按钮的 title 里）。
          def.armorFrame
            ? `<div class="info-row"><span>插槽</span><b>${slotLine(def, selectedUnit)} <button type="button" class="btn btn-xs" data-act="unit-tab" data-tab="pack" style="margin-left:6px">装配 →</button></b></div>` +
              /* 耗电/余量行在上帝模式的「普通面板」里也照常印（普通面板 = 非上帝模式看到的东西）；
               * 配装虽然走「塞物品」，但阵营供电是看得见的（用户口径）。 */
              `<div class="info-row"><span>耗电</span><b>${unitDraw(s, selectedUnit)}${
                energyBreakdown(s, selectedUnit.owner).plants > 0
                  ? ` <small style="opacity:.65">（本方余量 ${
                      energyBreakdown(s, selectedUnit.owner).headroom
                    }）</small>`
                  : ''
              }</b></div>`
            : ''
        }
        ${
          // 条件看"产出表非空"而不是"金币 > 0"：只产资源的单位以前整行都不出现。
          // 施工中的单位 unitYield 返回空表，这一行自然消失，和以前的观感一致。
          Object.keys(yields).length > 0
            ? `<div class="info-row"><span>每回合收入${riverside ? ' · 临水翻倍' : ''}</span><b>${costLabel(yields)}</b></div>`
            : ''
        }
        ${
          // 半径和比例都按"现在这个单位"算，不读兵种表：修真的境界、单位自带的
          // custom.splashRatio 都会改这两项，界面必须和结算走同一个函数
          splashRadiusOf(s, selectedUnit) > 0
            ? `<div class="info-row"><span>溅射</span><b> ${splashRadiusOf(
                s,
                selectedUnit,
              )} 格 · ${Math.round(splashRatioOf(selectedUnit) * 100)}%</b></div>`
            : ''
        }
      </div>
      ${buildBlock}
      ${notesBlock}
      ${
        mine && myTurn
          ? panelFold(`advanced-${selectedUnit.id}`, '进阶操作', `<div class="force-row">
               <button class="force-btn${input.forceMode === 'move' ? ' armed' : ''}" data-act="force-move">
                 强制移动 <kbd>Alt</kbd>
               </button>
               <button class="force-btn${input.forceMode === 'attack' ? ' armed' : ''}" data-act="force-attack">
                 强制攻击 <kbd>Shift</kbd>
               </button>
             </div>
             <div class="hint">连点切换同格目标；再点按钮退出模式。</div>`, !!input.forceMode)
          : ''
      }
      ${
        canDisband
          ? panelFold(`manage-${selectedUnit.id}`, '单位管理', `<button class="btn btn-sm btn-block btn-quiet-danger" data-act="disband">
               ${refund > 0 ? `拆除（回收 ${refund} 金）` : '拆除（残兵不回收金币）'}
             </button>`)
          : ''
      }
    `;
}

/**
 * 单位「动作」页：放技能、单位动作、搭载、货舱——
 * （攻击预览、当前属性、驻守金矿、扩展块、可建造、说明、进阶操作、单位管理已在基础信息页）
 */
function renderUnitAction(input: PanelInput, myTurn: boolean, selectedUnit: Unit): string {
  const { view, me: meRaw } = input;
  const s = view.state;
  const me: PlayerId = meRaw ?? s.current;
  const def = utype(s, selectedUnit.type);
  const actionOpts = actionOptsOf(input);
  const spectator = input.spectator === true;
  const readOnly = spectator || input.commander === true;
  const mine = !readOnly && selectedUnit.owner === me;
  const cargo = selectedUnit.cargo ?? [];
  const hold = holdOf(def);
  const cap = hold?.max ?? 0;
  const cargoBlock = !hold
    ? ''
    : `<div class="card-title" style="margin-top:14px">货舱 ${cargo.length} / ${cap}</div>
       <div class="hint">${
         cargo.length === 0
           ? mine
             ? isNaval(utype(s, selectedUnit.type))
               ? '空船。贴着岸边走，把陆军接上来。'
               : '空的。点「装载」，再点一个贴身的己方单位。'
             : '空的。'
           : mine
             ? cargo.map((u) => `${unitDisplayName(s, u)}（${u.hp}）`).join(' · ')
             : `${cargo.length} 个单位（看不清是谁）`
       }</div>
       <div class="recruit-list" style="margin-top:8px">
         <button class="recruit-btn" data-act="load" ${!mine || selectedUnit.acted || cargo.length >= cap ? 'disabled' : ''}>
           <span class="unit-chip ${me.toLowerCase()}" style="width:26px;height:26px;font-size:var(--fs-sm)">装</span>
           <span class="meta"><b>装载</b><span>把贴身的陆军接上船（占掉它这一回合）</span></span>
           <span class="price">—</span>
         </button>
         ${
           cargo.length === 0
             ? ''
             : cargo
                 .map(
                   (u) =>
                     `<button class="recruit-btn" data-act="unload" data-cargo="${u.id}" ${!mine || selectedUnit.acted ? 'disabled' : ''}>
                  <span class="unit-chip ${me.toLowerCase()}" style="width:26px;height:26px;font-size:var(--fs-sm)">卸</span>
                  <span class="meta"><b>卸载 ${unitDisplayName(s, u)}</b><span>点它，再点船边一格空地</span></span>
                  <span class="price">—</span>
                </button>`,
                 )
                 .join('')
         }
       </div>`;
  /* 产兵建筑（军营 / 炼器炉 / 宗门大殿……）：产兵列表、包/时代筛选、搜索都收在「动作」页里
   *（2026-12-30 用户：原来点军营直接进专门的产兵面板、没有页签，现在军营就是普通单位，
   *  产兵这块搬到动作页）。敌方的产兵建筑只留一句说明。 */
  const campBlock = isProducer(def)
    ? campIsMine(input, selectedUnit, me)
      ? campRecruitBlock(input, myTurn, selectedUnit, me)
      : campFoeHint(s, selectedUnit)
    : '';
  return `
      ${mine && myTurn ? skillBlock(s, [selectedUnit]) : ''}
      ${campBlock}
      ${carrierBlock(s, selectedUnit, mine && myTurn)}
      ${mine && myTurn ? unitActionBlock(s, selectedUnit, me, actionOpts) : ''}
      ${cargoBlock}
    `;
}

/**
 * 单位侧栏页签分发：
 *   · `pack` → 背包 / 装备；
 *   · `action` → 动作（技能 / 单位动作 / 搭载 / 货舱）；
 *   · 缺省 `base` → 基础信息（其余全部）。
 */
function renderUnitTab(selectedUnit: Unit, input: PanelInput, tab: 'base' | 'action' | 'pack', myTurn: boolean): string {
  const s = input.view.state;
  if (tab === 'pack') return unitPackTabHtml(s, selectedUnit, input, myTurn);
  if (tab === 'action') return renderUnitAction(input, myTurn, selectedUnit);
  return renderUnitBase(input, myTurn, selectedUnit);
}

/**
 * 点空地时在右侧普通面板里显示「地上的物品」。
 *
 * 棋盘上只画黄圈数字（兜底美术）；点开这一格才看到具体是什么、能不能捡。
 * 能捡的给「拾取」按钮：点它 → `item-pickup-at`（main 会把物品塞进**玩家自己**的
 * 一个能装的单位里；没有能装的就不给按钮、只给原因）。
 * 看不见的格子（雾里）不列。
 */
/** 这一方有没有单位能装下这件东西；能装返回 null，装不了返回原因（给「拾取」按钮旁边那行小字）。 */
function pickUpWhyOfAnyUnit(s: GameState, me: PlayerId, board: BoardId, x: number, y: number, def: ItemDef): string | null {
  /* 必须有一个己方单位**站在这一格上**才能拾取（和 pickUpFloorItemAt 同口径） */
  const standing = s.units.filter(
    (u) =>
      u.owner === me &&
      u.hp > 0 &&
      (u.board ?? 'earth') === board &&
      coversTile(s, u, x, y),
  );
  if (standing.length === 0) return '这一格没有你的单位';
  let last = '这一格没有能捡的单位';
  for (const u of standing) {
    const why = canPickUp(s, u, def);
    if (!why) return null;
    last = why;
  }
  return last;
}

function floorDropsHtml(
  s: GameState,
  board: BoardId,
  x: number,
  y: number,
  me: PlayerId,
  input: PanelInput,
  seen: boolean,
): string {
  if (!seen) return '';
  const onTile = (s.drops ?? []).filter((d) => (d.board ?? 'earth') === board && d.x === x && d.y === y);
  if (onTile.length === 0) return '';
  const readOnly = input.spectator === true || input.commander === true;
  const rows: string[] = [];
  for (const d of onTile) {
    if (!isItemDrop(d.fromType)) continue; /* 兵种阵亡标记 / 钥匙这些远征老写法不在这里列 */
    const id = d.fromType.slice(5);
    const def = itemDefOf(id);
    const name = def?.name ?? id;
    const leftTxt = typeof d.left === 'number' ? ` ×${d.left}` : '';
    const why = def ? pickUpWhyOfAnyUnit(s, me, board, x, y, def) : '不认识的物品';
    const btn = readOnly || !def
      ? ''
      : why
        ? `<span class="hint">${escapeHtml(why)}</span>`
        : `<button class="btn btn-xs" data-act="item-pickup-at" data-drop-index="${s.drops!.indexOf(d)}" data-id="${escapeHtml(me)}">拾取</button>`;
    rows.push(`<div class="rb-floor-item"><span>${escapeHtml(name)}${leftTxt}</span>${btn}</div>`);
  }
  if (rows.length === 0) return '';
  return `<div class="rb-floor"><b>地上的物品</b>${rows.join('')}</div>`;
}

function renderDetail(input: PanelInput, myTurn: boolean): string {
  const { view, me: meRaw, selectedUnit, selectedCityId, selectedTile } = input;
  /*
   * 上帝模式 `me` 为 null → 占位用**当前行动方** `view.state.current`
   * （不是 'A'，见 panelContent 的长注释）。这样 `mine = owner === me`
   * 只在轮到的那一方成立——不会出现"A 方回合替 B 方英雄放技能"。
   */
  const s = view.state;
  const me: PlayerId = meRaw ?? s.current;
  /**
   * 这一帧的视野。雾是"看不见就不说"的依据，面板也得守——
   * 棋盘上画着迷雾、侧栏却能把雾里的地形和敌情念出来，那雾就白罩了。
   */
  const board = input.activeBoard ?? EARTH;
  const seenTiles = s.fog ? new Set(view.visibleByBoard?.[board] ?? view.visible) : null;

  if (selectedCityId) {
    return renderCity(input, myTurn);
  }

  if (selectedTile) {
    const grid = boardOf(s, board);
    const mineInfo = board === EARTH && s.mineSites?.some(m => m.x === selectedTile.x && m.y === selectedTile.y)
      ? `<div class="hint"><b>金矿 · 每回合 +${mineGold(s.config)} 金</b>　地面部队驻守至己方回合开始时收取，离开即停产。</div>` : '';
    const ti = selectedTile.y * grid.w + selectedTile.x;
    const tile = grid.tiles[ti];
    if (tile) {
      /*
       * 雾里点一格，到底该知道什么？
       *
       * 三条线，别串：
       *   · 没有雾 → 照旧，地形全图可见；
       *   · 有雾但地形是公开的（基础规则）→ 地形照写，那是地图本来就有的信息；
       *   · **浓雾蔽野**（`view.terrainHidden`）连地形都遮 → 雾外只翻记忆，
       *     记忆里也没有就写「未探明」，别拿"平原"这种默认值骗人。
       *
       * 扩展写在格子上的东西（灵气浓度、脚下天气）是**活数据**，只在看得见时问。
       * 雾外那一格报出的"62（灵田 +15）"，等于替玩家把对面的建筑点了一遍。
       */
      const seen = seenTiles ? seenTiles.has(ti) : true;
      const memo =
        !seen && view.terrainHidden
          ? (view.rememberedByBoard?.[board] ?? view.rememberedTiles).get(ti)
          : undefined;
      const fromMemory = memo !== undefined;
      const terrain = seen || !view.terrainHidden ? surfaceTerrain(tile) : memo === undefined ? undefined : tile.bridge ? 'bridge' : memo;
      const coord = `${String.fromCharCode(65 + selectedTile.x)}${selectedTile.y + 1}`;

      if (terrain === undefined) {
        return `
        <div class="unit-head">
          <div class="unit-chip" style="border-radius:8px;background:#5f5a52">?</div>
          <div>
            <div class="unit-title">未探明</div>
            <div class="unit-sub">坐标 ${coord}</div>
          </div>
        </div>
        ${mineInfo}<div class="unit-notes"><div>· 未在视野内，地形未知。</div></div>
      `;
      }

      const info = TERRAIN_INFO[terrain];
      const bridge = seen ? bridgeAt(tile) : undefined;
      const bridgeLabel = terrain === 'bridge' ? bridgeDisplayName(tile, s) : undefined;
      const titleName = bridgeLabel && bridgeLabel !== info.name ? `${info.name}（${bridgeLabel}）` : info.name;
      const lines = describeTerrain(terrain, s);
      /*
       * 地形也有「能力」了（TerrainDef.abilities，如献祭池的「献祭」）——
       * 点地形时像单位卡那样显示一排能点的词条（点了查百科）；单位卡是 `unit-ab-chips`，同一个类。
       * 2026-12-30 用户：和规则书同一把尺子——规则书还锁着的词条（献祭池要通 C-4 才显示、
       * 异常场永远不显示）在地形卡上**完全隐形**：连芯片带悬停提示都不画。
       */
      const clearedNow = clearedLevelSetNow();
      const terrainAbilityChips = (TERRAIN_DEFS[terrain]?.abilities ?? [])
        .map((id) => abilityById(id))
        .filter((a): a is NonNullable<typeof a> => Boolean(a))
        .filter((a) => !manualTermLocked(`ab-${a.id}`, clearedNow))
        .map((a) => {
          /* 和单位卡的能力 chip 一样挂 hovertip（悬停即出说明；点击仍查百科）——
           * 原来只写了 title 属性，悬停不出来（用户 2026-12-26 报）。 */
          const tip = `<span class="hover-tip" hidden><span class="tip-title"><b>${escapeHtml(a.name)}</b></span><span class="tip-row tip-abil">${escapeHtml(a.summary || a.name)}</span></span>`;
          return `<span class="unit-ab-tip-host" data-hover-tip><button type="button" class="unit-ab-chip" data-act="wiki-term" data-term="${escapeHtml(a.name)}">${escapeHtml(a.name)}</button>${tip}</span>`;
        })
        .join('');
      const terrainAbilityBlock = terrainAbilityChips ? `<div class="unit-ab-chips">${terrainAbilityChips}</div>` : '';
      /*
       * 这张图的**环境**（外空之类）：和地形无关，整张图都这样。
       * 放在地形卡最上面一条，是因为它比"这格是月壤"重要得多——
       * 玩家点开一格，第一件该知道的事是"这里不能待"。
       */
      const hazards = hazardLinesOf(hazardListOf(s, board));
      /*
       * 这张图的**物理条件**（重力、气压），2026-12-03 步 1。
       *
       * 和下面那行「环境」分开写：
       *   · 条件 = 客观事实（重力 23、气压 1）；
       *   · 环境 = 所以你吃什么亏（护甲 ÷5、移动 ×0.5）。
       * 现在两者是**各自配置**的（环境还是手工挂的），所以必须分开显示，
       * 不然玩家会以为"气压 1"就是"护甲 ÷5"的来源——那是步 3 之后才成立的。
       *
       * 地球缺省 100/100，和其它表一样：没有这个字段就是地表。
       */
      const attrs = attrsOf(s, board);
      const attrsLine =
        attrs.gravity === 100 && attrs.pressure === 100
          ? ''
          : `重力 ${attrs.gravity}% · 气压 ${attrs.pressure}%`;
      // 扩展写在格子上的东西（灵气浓度之类）：核心不认识，只把盒子递过去——
      // 和单位卡上的 getUnitPanelLines 一个口径。雾外不递（见上面的注释）。
      const extLines: string[] = [];
      if (seen) {
        /*
         * 看全图的人（上帝模式 / 旁观席位 / 双 AI 观战）：给"只有看得全的人该看的"
         * 说明（如曲速泡的传送点）。
         *
         * 判据三条任一：
         *   · 上帝模式且雾关着（`godFogOff`）——默认就是关的；选了"看某一方的视野"
         *     就不算全图，不给看；
         *   · 观战位（`spectator`：联机观战 / 复盘）；
         *   · `reveal`（界面层算好的"这一眼是全图"：双 AI 观战、`showAll`、
         *     以及上帝模式 fogView=off 时 `spectating()` 为真）。
         */
        const omniscient = (input.god === true && godFogOff(s)) || input.reveal === true;
        for (const e of activeExpansions(s)) {
          if (!e.hooks.getTilePanelLines) continue;
          extLines.push(
            ...e.hooks.getTilePanelLines({
              state: s,
              x: selectedTile.x,
              y: selectedTile.y,
              board,
              viewer: me,
              omniscient,
            }),
          );
        }
      }
      return `
        <div class="unit-head">
          <div class="unit-chip" style="border-radius:8px;background:#8b8477">地</div>
          <div>
            <div class="unit-title">${titleName}</div>
            <div class="unit-sub">坐标 ${coord}${
              fromMemory ? ' · 记忆里的地形（可能有变）' : ''
            }</div>
          </div>
        </div>
        ${(() => {
          const chest = s.chests?.find(c => c.x === selectedTile.x && c.y === selectedTile.y);
          if (!chest || fromMemory) return '';
          const city = s.cities.find(c => c.owner === me);
          const zone = zoneById(s.config.extractZoneId);
          const deep = !!city && !!zone && Math.abs(chest.x - city.x) + Math.abs(chest.y - city.y) >= zone.deepRadius;
          const gain = raidExp([{ tier: chest.tier, deep }], true);
          return `<div class="rb-pack">${['', '散落箱', '上锁箱 · 需钥匙', '守卫箱 · 需钥匙'][chest.tier]}
            ${deep ? ' · 深处' : ''} · 首箱撤离预计 +${gain} 经验</div>`;
        })()}
        <div class="stat-grid stat-grid-tile">
          <div class="info-row"><span class="stat-lbl">${uiIcon('move', 'stat-ico stat-ico-move')}进入消耗</span><b>${info.cost}</b></div>
          <div class="info-row"><span class="stat-lbl">${uiIcon('armor', 'stat-ico stat-ico-armor')}防御加成</span><b>${info.defense}</b></div>
          <div class="info-row"><span class="stat-lbl">${uiIcon('move', 'stat-ico stat-ico-move')}高度</span><b>${heightOfTerrain(s, terrain)} 层</b></div>
          ${bridge?.source === 'built' ? `<div class="info-row"><span>中立桥梁</span><b>${bridge.hp} / ${bridge.maxHp} 耐久 · 甲 ${bridge.armor}</b></div>` : ''}
          ${
            attrsLine
              ? `<div class="info-row stat-wide"><span class="stat-lbl">条件</span><b>${escapeHtml(attrsLine)}</b></div>`
              : ''
          }
          ${
            hazards.length > 0
              ? `<div class="info-row stat-wide"><span class="stat-lbl">环境</span><b style="color:var(--b)">${hazards
                  .map((l) => escapeHtml(l))
                  .join('<br>')}</b></div>`
              : ''
          }
        </div>
        ${
          extLines.length > 0
            ? `<div class="unit-notes" style="color: #8b7eb6; margin-top: 8px;">${extLines
                .map((l) => `<div>· ${escapeHtml(l)}</div>`)
                .join('')}</div>`
            : ''
        }
        ${terrainAbilityBlock}
        ${floorDropsHtml(s, board, selectedTile.x, selectedTile.y, me, input, seen)}
        ${mineInfo}
        ${seen ? extPanelHtml(s, selectedTile.x, selectedTile.y, undefined, me, board) : ''}
        <div class="unit-notes">${lines.map((l) => `<div>· ${l}</div>`).join('')}</div>
      `;
    }
  }

  if (selectedUnit) {
    return `<div class="card">${renderUnitTab(selectedUnit, input, 'base', myTurn)}</div>`;
  }

  // 没选中任何东西时的默认页：只列「别忘了放」的技能。
  /*
   * 以前这里列的是**所有**自己单位的**所有**技能。修真包上线之后这一页变成一面墙：
   * 十个修士、每人四门法术，四十行铺下来，玩家真正该做的那件事（圣剑觉醒还没点、
   * 招魂还能救一个人）就淹在中间了。
   *
   * 现在只留作者标了 `mustCast` 的，而且只要**此刻就绪**的。其余的选中那个兵再看——
   * 它们一条都没少，只是不该占着"没选中任何东西"这一页。
   */
  /*
   * 这里只装"有必放技能的单位"（修士、英雄都可能有），
   * 变量名叫 `mustCastUnits` 而不是 `myHeroes`——它从来就不是"英雄列表"。
   */
  const mustCastUnits =
    input.spectator !== true && myTurn
      ? unitsOf(s, me).filter((u) => skillsOf(s, u)?.some((k) => k.mustCast === true))
      : [];
  const mustCastBlock = skillBlock(s, mustCastUnits, {
    mustCastOnly: true,
    open: (input.openFolds ?? NO_FOLDS).has('skill:must-cast'),
  });

  return `
    ${mustCastBlock}
    <details class="card-fold"${input.opsOpen ? ' open' : ''}${mustCastBlock ? ' style="margin-top:14px"' : ''}>
    <summary class="card-title fold-head">操作</summary>
    ${
      /*
       * 复盘：这一段原来照抄对局里的操作说明——"点自己的单位 → 蓝色格子是可移动范围"。
       * 复盘里既没有"我的单位"，也不会画可达格，整段读下来只教人去做点不动的事。
       * 这里换成这一屏真正能做的三件事。
       */
      input.opsHtml
        ? input.opsHtml
        : input.replay
        ? `<div class="hint">
      ${(() => {
        const renderKbd = (id: ShortcutActionId): string => {
          const b = getKeybinding(id);
          if (!b) return '<kbd>未绑定</kbd>';
          if (b.code === 'Space' && !b.ctrl && !b.alt && !b.shift) return '<kbd>空格</kbd>';
          return formatBindingParts(b).map((part) => `<kbd>${part}</kbd>`).join('+');
        };
        return `${renderKbd('replayPrev')} ${renderKbd('replayNext')} 逐步回放，${renderKbd('replayToggle')} 播放 / 暂停。`;
      })()}<br />
      拖动进度条定位；<kbd>Home</kbd> / <kbd>End</kbd> 跳至首尾。<br />
      点单位或城市查看当时属性；「退出复盘」返回对局。
    </div>`
        : `<div class="hint">
      <b>单位</b>：蓝格移动，红框攻击。悬停可预览；触屏先预览再确认。<br />
      <b>城市</b>：生产、升级；点敌城查看属性。攻城伤害 = 攻击 − 城市护甲。<br />
      <b>空地</b>：查看地形。同格目标可连点切换。<br />
      <b>强制移动 / 攻击</b>：<kbd>Alt</kbd> / <kbd>Shift</kbd>，可处理桥面与同格目标；按钮模式再次点击退出。
    </div>`
    }
    </details>
  `;
}

/** 买不起也保留预览。点选、完整路线、满级加波都读本局的进化规则。 */
function evolveButtons(s: GameState, unit: Unit): string {
  const options = evolutionsFrom(s, unit);
  const routes = evolutionRoutes(s, unit.type);
  if (!options.length) {
    const peak = routes[0]?.[0];
    return peak && isMusouPeakType(s, unit.type) ? `<div class="evolve-peak">已满级 · ${escapeHtml(peak.role)}</div>` : '';
  }
  const extra = !s.levelState?.musouPeak && musouBonusSize(s.config.level);
  const hatch = hatchSpecOf(s.unitTypes[unit.type]);
  const hatchTurns = hatch && options.some((o) => o.to === hatch.into) ? unit.hatchLeft ?? hatch.turns : 0;
  const hint = hatchTurns
    ? `可立即孵化，也可以等 ${hatchTurns} 个己方回合免费孵化。`
    : routes.length && options.length > 1 ? '进化择一 · 选定后沿该分支升级' : '进化（花钱，不占行动）';
  const buttons = options.map((o) => {
    const upgrades = musouCityUpgrades(s, unit.owner, o.to);
    const bonus = upgrades.length === 1
      ? `城市免费升至${escapeHtml(upgrades[0]!.era.short)}`
      : upgrades.length ? `${upgrades.length} 座城免费升级` : '';
    const { step, stats, destinations } = evolutionDescription(s, routes, o.to);
    const goal = isMusouPeakType(s, o.to);
    const blocked = musouEvolutionRestriction(s, unit, o.to);
    const gap = o.cost - s.players[unit.owner].gold;
    const notes = [stats, !goal && destinations ? '满级 → ' + destinations : '', extra && goal ? `满级追加 ${extra} 名新募民兵` : ''];
    const reason = blocked ?? (o.affordable ? '' : `金币不足，还差 ${gap} 金`);
    return `<button class="btn btn-sm btn-block evolve-option" data-act="evolve"
      data-unit="${escapeHtml(unit.id)}" data-to="${escapeHtml(o.to)}"${
        reason ? ` disabled title="${escapeHtml(reason)}"` : ''
      }>
      <span class="evolve-label"><strong>${escapeHtml(o.name)}</strong>${step ? `<span>${escapeHtml(step.role)}</span>` : ''}<b>${o.cost} 金</b></span>${bonus ? `<span class="evolve-city">${bonus}</span>` : ''}
      ${notes.filter(Boolean).map((text) => `<span>${text}</span>`).join('')}
      ${blocked ? `<span class="evolve-gap">${escapeHtml(blocked)}</span>` : ''}
      ${o.affordable ? '' : `<span class="evolve-gap">还差 ${gap} 金</span>`}
    </button>`;
  });
  return `<div class="evolve-block">
    <div class="hint">${hint}</div>
    ${buttons.join('')}
    ${evolutionTree(s, routes)}
  </div>`;
}

function defenseEnabled(input: PanelInput): boolean {
  return !input.spectator && !input.replay && !input.commander && canPreviewDefense(input.view.state, input.me) &&
    (input.activeBoard ?? EARTH) === EARTH;
}

function rebuildButton(input: PanelInput, unit: Unit, site?: City): string {
  const s = input.view.state;
  const city = site ?? s.cities.find((entry) =>
    entry.ruined && entry.owner === null && boardIdOf(entry) === boardIdOf(unit) &&
    distBetweenUnits(s, entry, unit) === 0);
  if (!city) return '';
  const estimate = defenseEnabled(input);
  const preview = estimate ? rebuildPreview(input.view, unit.owner, city) : undefined;
  const cost = preview?.cost ?? rebuildCost(city, s.config.freeRebuild === true);
  const problem = rebuildProblem(s, unit, city);
  const hint = preview ? defenseCard(preview) : estimate ? '<div class="hint">城址未看清，重建预估 ？</div>' : '';
  return `${hint}<button class="btn btn-sm btn-block" data-act="rebuild-city" data-unit="${escapeHtml(unit.id)}"
    data-city="${escapeHtml(city.id)}"${problem ? ' disabled title="' + escapeHtml(problem) + '"' : ''}>
    重建 · ${cost} 金</button>${!estimate && (s.config.campaignV2 || s.config.fortifiedRebuild)
      ? `<div class="hint">重建后耐久 ${rebuiltCityHp(s, city, unit.owner)}/${city.maxHp}</div>`
      : ''}`;
}

function renderCity(input: PanelInput, myTurn: boolean): string {
  const { view, me: meRaw, selectedCityId } = input;
  const s = view.state;
  const me: PlayerId = meRaw ?? s.current;
  const city = selectedCityId ? cityById(s, selectedCityId) : undefined;
  if (!city) return '';

  /*
   * 浓雾蔽野：看不见的城，不许把耐久 / 护甲 / 收入念出来。
   *
   * 2026-11-10 补的洞。同一天把「未探明」做到了地形上（`selectedTile` 那条路），
   * 可是城市卡走的是**另一个入口**（`selectedCityId`），它从来没查过视野——
   * 黑掉的城市点开照样写着"耐久 30/30 · 护甲 4 · 本城收入 30 金"，
   * 比地形泄漏值钱得多：攻不攻得下、值不值得围，全靠这几个数。
   *
   * 记忆里只存 owner / era / 最后看到的行动序号（`KnownCity` 没有耐久字段），
   * 所以旧情报只给"谁在占、什么时代、多久以前看的"，血量那类数字一律不给。
   */
  if (view.terrainHidden) {
    const vis = new Set(view.visible);
    const inSight = cityTiles(city).some((t) => vis.has(t.y * earthW(s) + t.x));
    if (!inSight) {
      const memo = view.rememberedCities.get(city.id);
      const coord = `${String.fromCharCode(65 + city.x)}${city.y + 1}`;
      const sub = memo
        ? `坐标 ${coord} · 上次看到：${memo.owner ? s.players[memo.owner]?.name ?? memo.owner : '中立废墟'} · ${
            eraDef(memo.era).name
          }（第 ${memo.seenAt} 行动）`
        : `坐标 ${coord}`;
      return `
      <div class="unit-head">
        <div class="unit-chip" style="border-radius:8px;background:#5f5a52">?</div>
        <div>
          <div class="unit-title">未探明</div>
          <div class="unit-sub">${sub}</div>
        </div>
      </div>
      <div class="unit-notes"><div>· 城市不在视野内，属性未知。</div></div>
    `;
    }
  }

  if (city.statsKnown === false) {
    return `<div class="unit-head">
        <div class="city-head-copy">
          <div class="unit-title">${city.ruined ? '废墟' : '城市'} ${cityName(city)}</div>
          <div class="unit-sub">${city.owner ? s.players[city.owner].name : '中立'} · ${eraDef(city.era).name}</div>
        </div>
      </div>
      <div class="hint">城墙状态未知</div>`;
  }

  if (city.owner === null) {
    const residents = myTurn && !input.spectator && !input.replay ? s.units.filter((unit) =>
      unit.owner === me && boardIdOf(unit) === boardIdOf(city) && distBetweenUnits(s, unit, city) === 0) : [];
    const resident = residents.find((unit) => rebuildProblem(s, unit, city) === null) ?? residents[0];
    const estimate = !resident && myTurn && defenseEnabled(input);
    const preview = estimate ? rebuildPreview(view, me, city) : undefined;
    return `<div class="unit-head"><div class="city-head-copy">
      <div class="unit-title">中立废墟 ${cityName(city)}</div>
      <div class="unit-sub">${eraDef(city.era).name}</div>
    </div></div>
    ${resident ? rebuildButton(input, resident, city) : `<div class="hint">陆军入驻后可重建。${preview ? defenseCard(preview) : estimate ? '城址未看清，重建预估 ？' : (s.config.campaignV2 || s.config.fortifiedRebuild) && !input.spectator && !input.replay
      ? `我方重建后耐久 ${rebuiltCityHp(s, city, me)}/${city.maxHp}。` : ''}</div>`}`;
  }

  /*
   * 指挥官模式下，自己的城仍然算"我的"。
   *
   * 原来这里把 readOnly 一刀切成 spectator || commander，于是指挥官模式的产兵面板
   * 整个不渲染——玩家只能在顶端的下拉框里排兵，跟常规模式（点城 → 右边点兵）是两套手感。
   * 现在两种模式共用同一块面板，区别只在**点下去之后**做什么：
   *   常规模式：立刻扣钱出兵；指挥官模式：把这一格排进本回合的生产队列。
   */
  const spectating = input.spectator === true;
  const ordering = input.commander === true;
  const mine = !spectating && city.owner === me;
  const cityIncome = cityIncomeOf(s, city);
  const defenseOnly = mine && isMusouPlayer(s, me) && !musouAllowsProduce(s);
  const queueFull = ordering && ordersOf(s, me).length >= CONFIG.commanderSlots;
  const revivals = defenseOnly ? musouRevivalOptions(s, city) : [];
  const reviveBlock = revivals.length ? `<div class="evolve-block">
    <div class="card-title">复活守军</div>
    <div class="hint">花双倍金币从初始兵种重新进化，下回合可行动。</div>
    ${revivals.map(({ def, cost, reason, cells }) => {
      const wait = reason || (!myTurn || input.replay ? '等待本方回合' : ordering && queueFull ? '队列已满' : '');
      const prompt = isNaval(def) && cells > 1 ? '选择下水位置' : '复活';
      return `<button class="btn btn-sm btn-block evolve-option" data-revive data-site="${escapeHtml(city.id)}" data-type="${escapeHtml(def.id)}"
        ${wait ? 'disabled' : 'data-act="' + (ordering ? 'order-add' : 'recruit') + '"'}>
        <span class="evolve-label"><strong>${escapeHtml(def.name)}</strong><b>${cost} 金</b></span>
        <span>${escapeHtml(wait || prompt)}</span>
      </button>`;
    }).join('')}
  </div>` : '';
  const upgradeLock = defenseOnly ? cityUpgradeRestriction(s, me) : null;
  const healPct = defenseOnly ? musouCityHealPct(s) : 0;
  const ratio = city.hp / city.maxHp;
  const era = eraDef(city.era);
  // 驻军只数**地面**单位。
  //
  // 空中单位和地面单位是一格站两个（见 rules 的 canStandAt），
  // 所以"城里有几个人"和"城里还空着几格"是两个数：
  //   · 四架飞机悬在城上空，地面四个位置一个没占，照样能出四个兵；
  //   · 城里塞满四个步兵，天上还是一片空白，照样能出飞机。
  // 以前这两件事共用一个数，于是"人口满了造不出飞机"和"飞机悬着造不出步兵"
  // 两个方向都错。
  const garrison = cityGarrison(s, city).length;
  const freeSlots = city.size * city.size - garrison;
  const gold = s.players[me].gold;

  // 水军要下到城边那一格空水面上去；没有就造不了
  const hasPort = cityTiles(city).some((t) =>
    [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ].some(([dx, dy]) => {
      const nb = earthTiles(s)[(t.y + dy) * earthW(s) + (t.x + dx)];
      // 港口认"船停得下的水面"：深水、桥面、浅流都算（和 navigable 同一条判定，
      // 不然会出现"规则里能下水、面板偏说需要临水"的两张皮）
      return !!nb && terrainNavigable(nb.terrain);
    }),
  );

  // 回血：只有"有驻军 + 城外没有敌人"才成立，所以要把当前状态说清楚，
  // 否则玩家只会看到血条不动而不知道为什么
  const regen = cityRegenOf(s, city);
  const besieged = s.units.some(
    (u) => u.owner !== city.owner && distToCity(u, city) <= 1,
  );
  const regenText =
    regen > 0 ? `每回合 +${regen}`
      : defenseOnly ? (besieged ? '被围，暂停修复' : garrison ? '暂停修复' : '需要驻军')
      : besieged ? '被围城，无法休整' : '城内没有驻军，不回血';

  /*
   * 升级信息一次问清：升到哪一代、多少钱、还差什么条件，都来自 `upgradeTargetOf`。
   * 写 `eraDef(city.era + 1)` 的话，路线一旦跳级或改道，面板会显示一个
   * 和规则层不同的目标——"写着升到 X，点下去变成 Y"就是这么来的。
   */
  const upgradeTarget = upgradeTargetOf(s, city);
  const upgradeCost = upgradeTarget ? upgradeTarget.cost : null;
  const nextEra = upgradeTarget ? upgradeTarget.era : null;
  const nextDefense = nextEra ? cityDefenseAfterUpgrade(city, nextEra) : null;
  const budget = mine && myTurn && defenseEnabled(input) ? cityBudget(view, me, city) : undefined;
  const upgraded = budget && nextDefense && upgradeCost !== null && gold >= upgradeCost
    ? cityBudget(view, me, city, { ...city, ...nextDefense }) : undefined;

  // 城里只产"能被派出去的单位"，建筑要用建造单位去盖。
  // 两个判据都问 core/draft：选卡模式下"名单外的造不了"和"旧兵照样能造"
  // 必须和规则层同一口径，否则面板能点、点下去被拒。
  const buildable = Object.values(s.unitTypes).filter(
    (d) =>
      d.category !== 'building' &&
      !d.summonedOnly &&
      // 退役兵种（2026-11-11 整合建造单位时留的兼容壳）：定义还在是为了
      // 让老存档里的单位不至于变成"未知类型"，但任何产线都不该再列出它
      !d.legacy &&
      // 只能由产兵建筑造的（法器、船坞的船）城市产线不列——规则层也这么挡
      !d.campOnly &&
      eraWindowOk(s, d, city.era) &&
      canUseType(s, me, d.id),
  );
  /*
   * 升级后会解锁什么。
   *
   * 判据在 core/draft.ts 的 `upgradeUnlocks`：它和产兵表共用 `canUseType`，
   * 所以选卡模式下**没选到的卡不会出现**（以前的版本只判时代，于是会列出一串
   * 玩家根本造不了的兵）；经济单位、建造单位、生产性建筑与桥不受选卡影响，
   * 照旧列出来——伐木工、民夫、石桥这些升级解锁是真事。
   */
  const locked = upgradeUnlocks(s, city.owner, city.era);

  // 地面坐满时还起得来几款空军：底部那句提示用得上。
  // 它只回答"是不是真的什么都造不了"，所以按"确实有落点"算，不是按兵种表里有几架。
  const subReady = buildable.some(
    d => underwaterLayer(d) && recruitSpawnCells(s, city.id, undefined, d.id).length > 0,
  );
  const airReady = buildable.filter(
    (d) => airLayer(d) && recruitSpawnCells(s, city.id, undefined, d.id).length > 0,
  ).length;

  const unitButton = (def: UnitTypeDef) => {
    // 三种兵各有各的"有没有地方放"：
    //   水军 → 城边有没有空水面；
    //   空军 → 直接问规则层（它可以悬在地面单位头顶上，所以"地面空位 0"不影响它）；
    //   陆军 → 城里还剩几个地面位置。
    // 前两条不能拿 freeSlots 代替：那个数是按地面算的，空军照着它会被误判成没地方。
    const slotsOk = recruitSpawnCells(s, city.id, undefined, def.id).length > 0;
    // 下单模式下"城里有没有空位 / 现在轮不轮得到你"都不作数：那些是 AI 执行那一回合才面对的事
    const limit = !ordering && ruleOn(s, GATE)
      ? productionBlocked({ state: s, source: { kind: 'city', city }, target: def }) : null;
    const disabled = ordering ? queueFull : !myTurn || !slotsOk || !!limit;

    let extra = '';
    if (def.incomeByTerrain) {
      const best = Object.entries(def.incomeByTerrain).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))[0];
      if (best) {
        extra = ` · ${terrainNameOf(best[0] as string)} +${campaignEconomyGold(s.config, def, best[1] ?? 0)}`;
      }
    } else if (def.income) {
      extra = ` · +${campaignEconomyGold(s.config, def, def.income)} 金`;
    }
    if (isNaval(def)) {
      if (underwaterLayer(def)) extra += ' · 水下层';
      if (!hasPort) extra += ' · 需要临水';
      else if (!slotsOk) extra += ' · 没有可用出兵位置';
      else {
        // 能下水的水面不止一格时明说"可选"：不说的话，玩家按下去只看到
        // 船凭空出现在某一格上，永远不知道原来可以挑。
        const cells = recruitSpawnCells(s, city.id, undefined, def.id).length;
        extra += cells > 1 ? ` · ${cells} 处水面可选` : ' · 水上';
      }
    }

    return recruitButton(s, me, def, disabled, extra, ordering ? 'order' : 'recruit', city.id, {
      kind: 'city',
      city,
    }, ordering ? '生产队列已满' : !myTurn ? '等待本方回合' : limit ?? (!slotsOk ? '没有可用出兵位置' : ''), budget);
  };

  const q = (input.recruitQuery ?? '').trim();
  const pack = input.recruitPack ?? PACK_ALL;
  const eraFilter = input.recruitEra ?? ERA_ALL;
  const shown = buildable.filter((d) => matchRecruit(d, q) && packOk(d, pack) && eraOk(d, eraFilter));

  const cats = (['combat', 'economy', 'builder'] as const).filter((cat) =>
    shown.some((d) => d.category === cat),
  );
  /*
   * 长列表收纳（2026-11-20）。
   *
   * 判据用 `shown.length`（筛完之后的条数）而不是 `buildable.length`：
   * 玩家搜了"弓"、只剩三行，那就该三行全给，不要再折一次。
   */
  const keep = foldLimit(shown.length);
  const folds = input.openFolds ?? NO_FOLDS;
  const grouped = cats
    .map((cat) => {
      const items = shown.filter((d) => d.category === cat);
      /*
       * 只有一组时不写组标题。
       *
       * 低时代城里能造的往往全是战斗单位，这时候「战斗单位」这个标题
       * 只是把第一排按钮往下推了 16px——它没有区分任何东西。
       */
      const title =
        cats.length > 1 ? `<div class="recruit-group-title">${CATEGORY_NAME[cat]}</div>` : '';
      const key = `recruit:${city.id}:${cat}`;
      const body = foldRows(
        items.map(unitButton),
        { key, open: folds.has(key), limit: keep, noun: '种' },
      );
      return `<div class="recruit-group">${title}<div class="recruit-list recruit-grid">${body}</div></div>`;
    })
    .join('');

  const recruitGroups =
    shown.length === 0
      ? emptyRecruitHint(q, pack, eraFilter, buildable.length, '这座城')
      : grouped;

  /*
   * 废墟：能点开、能看，但**不能升级**。
   *
   * 2026-11-21 用户报的就是这个：城被打成废墟之后，升级按钮还在，点下去钱照扣、
   * `city.era` 照涨，可这座城一分钱产出都没有（`incomeResOf` 跳过 `ruined`）——
   * 等于花钱把石头堆升了个时代。规则层已经拦住了（见 `doUpgrade`），
   * 这里把按钮换成一句话，别让人先花一次点击才知道。
   */
  const upgradeBlock =
    mine && city.ruined
      ? '<div class="hint">这座城市已成废墟：先派一支陆军走进去接管，接管之后才能升级。</div>'
      : upgradeLock
        ? `<div class="hint">${escapeHtml(upgradeLock)}。守军仍可进化。</div>`
        : mine && nextEra && nextDefense && upgradeCost !== null
          ? `<button class="upgrade-btn" data-act="${ordering ? 'order-add' : 'upgrade'}"${
              ordering ? ` data-type="${ORDER_UPGRADE}" data-site="${city.id}"` : ''
            } ${ordering ? (queueFull ? 'disabled' : '') : !myTurn || gold < upgradeCost ? 'disabled' : ''}>
             <span class="upgrade-main">
               <b>${defenseOnly ? '提前' : ''}升级到「${nextEra.name}」</b>
               ${spendingHint(upgraded, upgradeCost)}
               <span>耐久 ${city.maxHp} → ${nextDefense.maxHp} · 护甲 ${city.armor} → ${nextDefense.armor}${cityIncome > 0 ? ` · 收入 ${cityIncome} → ${nextEra.cityIncome}` : ''}</span>
             </span>
             <span class="price">${upgradeCost}</span>
             ${ordering ? '<span class="order-tag">＋队列</span>' : ''}
           </button>`
          : mine
            ? '<div class="hint">已经是最高时代。</div>'
            : '';

  return `
    <div class="unit-head">
      <div class="unit-chip ${city.owner.toLowerCase()}" style="border-radius:8px">${uiIcon('city')}</div>
      <div class="city-head-copy">
        <div class="unit-title"><span>${city.ruined ? '废墟' : '城市'} ${cityName(city)}</span><span class="era-badge">${era.name}</span></div>
        <div class="unit-sub">${city.ruined ? '原属 ' : ''}${s.players[city.owner].name}${city.ruined ? '' : ` · 驻军 ${garrison}/${city.size * city.size}`}</div>
      </div>
    </div>
    <div class="hpbar"><i style="width:${ratio * 100}%;background:${barColor(ratio)}"></i></div>
    <div class="stat-grid">
      <div class="info-row"><span class="stat-lbl">${uiIcon('hp', 'stat-ico stat-ico-hp')}耐久</span><b>${city.hp} / ${city.maxHp}</b></div>
      <div class="info-row"><span class="stat-lbl">${uiIcon('armor', 'stat-ico stat-ico-armor')}护甲</span><b>${city.armor}</b></div>
      ${defenseOnly
        ? `<div class="info-row"><span class="stat-lbl">城内守军回血</span><b>${healPct > 0 ? `每回合 +${healPct}%` : '无'}</b></div>`
        : `<div class="info-row"><span class="stat-lbl">${uiIcon('gold', 'stat-ico stat-ico-gold')}本城收入</span><b>${city.ruined ? '0 金 <small>（废墟不产出）</small>' : `${cityIncome} 金`}</b></div>`}
      ${
        /*
         * 本方总收入单独一行，且只在**自己的城**上显示。
         *
         * 一是因为原来的"每回合收入"只写城市基础值：战争经济这类 modifyIncome
         * 会改实际到账，两处对不上，玩家按城卡算账会差一截。
         * 二是因为对敌城显示总收入等于白送一份经济情报，浓雾就白做了。
         */
        mine && !city.ruined && !defenseOnly
          ? `<div class="info-row"><span class="stat-lbl">${uiIcon('income', 'stat-ico stat-ico-income')}本方每回合收入</span><b>${incomeTextOf(
              s,
              city.owner,
            )}</b></div>`
          : ''
      }
      <div class="info-row${defenseOnly ? '' : ' stat-wide'}"><span class="stat-lbl">${defenseOnly ? '城防修复' : '驻军休整'}</span><b>${regenText}</b></div>
    </div>
    ${reviveBlock}
    ${budgetPanel(budget)}
    ${upgradeBlock}
    ${
      defenseOnly
        ? `<div class="hint">城市不产金${revivals.length ? '。' : '，也不能招兵。'}${upgradeLock ? '' : '守军进化到更高时代时，城市免费跟进。'}</div>`
        : mine
        ? `<div class="card-title" style="margin-top:14px">${
                    ordering ? `生产 <span class="order-note">点兵种排进本回合队列（${ordersOf(s, me).length}/${CONFIG.commanderSlots}）</span>` : '生产'
                  }</div>
           ${ordering && queueFull ? '<div class="hint">队列已满，请删除或执行。</div>' : ''}
           ${packRow(buildable, pack)}
           ${eraChipRow(buildable, eraFilter)}
           ${recruitSearchBox(q, shown.length, buildable.length)}
           ${recruitGroups}
           ${
             input.spawnPick
               ? `<div class="hint" style="margin-top:10px">为「${
                   s.unitTypes[input.spawnPick.type]?.name ?? input.spawnPick.type
                 }」选择亮起的水面；点别处取消。</div>`
               : ''
           }
           <div class="hint" style="margin-top:10px">
             ${
               ordering
                 ? '执行队列时扣费出兵。'
                 : freeSlots > 0
                   ? `空位 ${freeSlots} · 新兵本回合不能行动`
                   : subReady
                     ? '地面位已满，仍可生产潜艇。'
                     : airReady > 0
                     ? '地面位已满，仍可生产空军。'
                     : '城内已满，请先移出部队。'
             }
             ${
               /*
                * 升级解锁预览改成折叠的（2026-11-11）。
                *
                * 这一段原来是把所有解锁兵种用"、"连成一句话。青铜开局升一级能解锁
                * 三四十种，于是侧栏底部糊上一整段两百多字的名单——把「结束回合」
                * 和「认输」一路顶出屏幕，而它恰恰是"以后才用得上"的信息。
                * 现在只留一行"解锁 N 种"，想看名单点开。
                */
               locked.length > 0
                 ? `<details class="unlock-fold">
                      <summary>升级后可解锁：${locked.length} 种兵种</summary>
                      <div class="unlock-list">${locked.map((d) => d.name).join('、')}</div>
                    </details>`
                 : ''
             }
           </div>`
        : `<div class="hint" style="margin-top:12px">
             ${
               input.spectator
                 ? `这是${s.players[city.owner].name}的城市（${era.name}时代），耐久 ${city.hp} / ${city.maxHp}。观战不给操作。`
                 : input.commander === true
                   ? `这是${s.players[city.owner].name}的城市（${era.name}时代），耐久 ${city.hp} / ${city.maxHp}。指挥官模式下产兵按你排的序列走。`
                   : `这是${s.players[city.owner].name}的城市（${era.name}时代），耐久打空才能易主。`
             }
             <br />攻陷后会连同它的时代一起接收。
           </div>`
    }
    ${draftedCardsHtml(s, city.owner)}
  `;
}

function barColor(ratio: number): string {
  if (ratio <= 0.3) return '#e07b6b';
  if (ratio <= 0.6) return '#e8c76b';
  return '#7ec47e';
}

/**
 * 兵种来源徽标。
 *
 * 面板里现在同时躺着原版、时代兵和五个奇想包，光看名字分不出"九头蛇"是
 * 哪来的——更要命的是：关掉那个包，它就凭空消失了。标出来最省事。
 * 原版兵种没有徽标（多数，不加噪音）。
 */
function sourceTag(def: UnitTypeDef): string {
  const src = unitSourceOf(def.id);
  if (!src) return '';
  return `<span class="recruit-src" title="来自扩展包「${escapeHtml(src)}」，开局没勾就买不到">${escapeHtml(src)}</span>`;
}

/**
 * 搜兵种：名字、代号、职能、时代、包名都能命中，多词按"且"处理（"奇想 弓"）。
 *
 * 刻意不去搜数值（"攻 20"）：那是筛选器，不是搜索框，两件事混在一起
 * 会让"为什么搜 20 出来一堆"变成新的困惑。
 */
export function matchRecruit(def: UnitTypeDef, q: string): boolean {
  if (!q) return true;
  const hay = [
    def.name,
    def.short,
    def.id,
    CATEGORY_NAME[def.category],
    `${eraDef(def.era).name}时代`,
    unitSourceOf(def.id) ?? '',
  ]
    .join(' ')
    .toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => hay.includes(w));
}

/**
 * 产兵列表空掉时那句话。
 *
 * "搜不到"和"这一档里没有"是两种不同的空：前者玩家会去清搜索框，
 * 后者要去点「全部」。只会说"没有可造的兵"等于让人自己猜。
 *
 * 筛选维度从一维变成两维之后，条件必须**全部写出来**：只提包名不提时代，
 * 玩家会去清搜索框，然后发现还是空的。所以这里把生效的每一维都摆进括号里，
 * 维度之间用「·」隔开（和屏幕上那两行 chip 的排列顺序一致）。
 */
function emptyRecruitHint(
  q: string,
  pack: string,
  era: number,
  total: number,
  subject: string,
): string {
  const only: string[] = [];
  if (pack) only.push(escapeHtml(packLabel(pack)));
  if (era !== ERA_ALL) only.push(eraLabel(era));
  const cond = only.length > 0 ? `（只看「${only.join('」「')}」）` : '';
  const head = q ? `没有匹配「${escapeHtml(q)}」的兵种${cond}` : `这一档没有能造的兵${cond}`;
  // 给一颗**能点的**按钮，而不是只说一句"清掉筛选看全部"。
  // 换到一座时代更低的城时，筛选可能把整页清空；这时如果筛选栏恰好退化消失，
  // 玩家就只剩"刷新页面"这一条路了——那不该是一个筛选项的代价。
  const canClear = !!q || !!pack || era !== ERA_ALL;
  const clear = canClear
    ? `<button class="link-btn" data-act="recruit-clear" type="button">清掉筛选</button>`
    : '';
  return `<div class="hint">${head}。${subject}在售 ${total} 种，${clear || '清掉筛选'}看全部。</div>`;
}

/**
 * 搜索框。
 *
 * 兵种少于 6 个就不显示——早期城市一共四行，摆个搜索框纯属添乱。
 * 输入框的 value 由 PanelInput 回填，重绘之后字还在（光标在末尾）。
 */function recruitSearchBox(q: string, shownCount: number, total: number): string {
  if (total < 6) return '';
  const count = q ? `${shownCount}/${total}` : `共 ${total} 种`;
  return `<div class="recruit-search">
    <input
      type="search"
      class="recruit-search-input"
      data-act="recruit-search"
      value="${escapeHtml(q)}"
      placeholder="搜兵种：名字 / 代号 / 职能 / 包名"
      autocomplete="off"
      spellcheck="false"
    />
    <span class="recruit-search-count">${count}</span>
  </div>`;
}

/** 建造按钮上"产出 X"那半句：只看兵种表里写了什么，不猜运行时换算 */
function yieldShort(def: UnitTypeDef): string {
  // 只写 yield 的建筑（采矿场、灵田……）产多少就是它的全部卖点，
  // 所以这里印数值而不是只印一个"材"字——建造按钮上那行字是玩家唯一会读的地方。
  if (def.yield) {
    const flat = Object.entries(def.yield)
      .filter(([, n]) => (n ?? 0) > 0)
      .map(([id, n]) => `+${n}${resourceShort(id)}`)
      .join('·');
    if (flat) return flat;
  }
  const ids = new Set<string>();
  if (def.yield) for (const id of Object.keys(def.yield)) ids.add(id);
  if (def.incomeByTerrain || def.income) ids.add('gold');
  return Array.from(ids).map((id) => resourceShort(id)).join('·') || '资源';
}

/**
 * 本局这个单位能盖什么。
 *
 * `exists` 把本局没启用的建筑过滤掉：以前面板是"查不到就静默丢掉"，
 * 于是属性卡写着可建 10 种、底下只摆得出 8 个按钮。现在数字和名单来自同一次
 * 过滤。规则书没有一局游戏，走的是同一个 buildListOf、只是不传 exists。
 */
function buildListFor(s: GameState, def: UnitTypeDef, seat: PlayerId): BuildList {
  return buildListOf(def, {
    context: { state: s, owner: seat },
    nameOf: (id) => s.unitTypes[id]?.name ?? UNIT_TYPES[id]?.name ?? id,
    /*
     * 两层过滤，缺一个就会"看得到、点不动"：
     *   · `unitTypes` —— 本局没启用这个扩展包，这个建筑根本不存在；
     *   · `canUseType` —— 选卡模式下它没被选进名单（或者被对面禁了）。
     *
     * 第二条以前漏了：按钮和悬停提示都写着"能造"，点下去才弹
     * "名单外的建筑造不出来"。玩家花一个回合把工兵走到位置，
     * 最后一步才被拒——这不是提示不够，是面板在撒谎。
     * 判据必须和 `doBuild` 用的是同一个函数，不是抄一遍。
     */
    exists: (id) => !!s.unitTypes[id] && canUseType(s, seat, id),
    // 高过这个工兵档位的建筑不列（判据在 buildListOf 里，和规则层同一条）
    eraOf: (id) => s.unitTypes[id]?.era,
  });
}

/** 产兵按钮：城市和军营共用一套写法，省得两处的样式慢慢跑偏 */
/**
 * 产兵按钮。
 *
 * `mode === 'order'` 是指挥官模式：点下去不是立刻造，而是**往本回合的生产队列里排一格**。
 * 两种模式共用同一个按钮外观，是因为它们对玩家是同一件事（"我要这个兵"），
 * 只是付钱和出兵的人不同——按钮长得不一样反而要重新学一遍。
 */
function recruitButton(
  s: GameState,
  me: PlayerId,
  def: UnitTypeDef,
  disabled: boolean,
  extra: string,
  mode: 'recruit' | 'order' = 'recruit',
  site = '',
  /** 从哪儿造：定价要和 doRecruit 同源（宗门里招修士收灵石，城里收金币） */
  source?: ProduceSource,
  disabledReason = '',
  budget?: CityBudget,
): string {
  const { total: payCost, unlockFee } = productionQuote(s, me, def, source);
  const heroReason = heroBlocked(s, me, def);
  const aliveHere = heroReason !== null;
  // 下单模式下不看"现在够不够钱"：钱是 AI 执行那一回合才花的，
  // 用当下的余额把按钮禁掉，等于逼玩家先把钱攒够再来排计划。
  const blocked =
    mode === 'order' ? disabled || aliveHere : disabled || aliveHere || !canPay(s.players[me], payCost);
  const priceGold = payCost.gold ?? 0;
  const estimate = !blocked ? spendingHint(budget, priceGold, true) : '';
  const missing = Object.fromEntries(
    Object.entries(payCost).map(([resource, amount]) => [resource, Math.max(0, (amount ?? 0) - (
      resource === 'gold' ? s.players[me].gold : s.players[me].res?.[resource] ?? 0
    ))]).filter(([, amount]) => Number(amount) > 0),
  );
  const reason = !blocked ? '' : aliveHere ? (heroReason ?? '场上已有该英雄')
    : disabled ? disabledReason || extra.replace(/^ · /, '') || '当前无法生产'
    : `还缺 ${costLabel(missing)}`;
  const tag = aliveHere ? ' · 场上已有' : unlockFee > 0 ? ` · 解锁 ${unlockFee}` : '';
  // 困难词条「产能爬坡 / 产能过热」：玩家面板上要把涨价说清楚（价格数字本身已经跟着涨了）
  let priceNote = '';
  if ((isRisingCostActive(s) || isProductionOverheatActive(s)) && def.cost > 0) {
    const mult = challengeCostMultiplier(s, me, def.id);
    if (mult > 1.001) priceNote = ` · 本局涨价 ×${mult.toFixed(2).replace(/\.?0+$/, '')}`;
  }
  // 血量必须出现在购买清单里：攻甲移射都是"打得怎么样"，血是"挨得怎么样"，
  // 一个新兵站上前线能顶几刀，玩家在按下生产之前就该知道。
  // 数值行只有一处来源（core/info 的 unitStatLine）：里面含「视野」，
  // 以前这里手写的版本漏了它，同一个兵在产兵面板和选卡面板看到的数字不一样。
  const detail = `${unitStatLine(def)}${tag}${priceNote}`;
  const act = mode === 'order' ? 'order-add' : 'recruit';
  const siteAttr = mode === 'order' && site ? ` data-site="${site}"` : '';
  /*
   * 悬停详情卡：造出这个工兵**之前**就能看到它能盖什么，不必先花钱造出来、
   * 再点开属性卡，或者去翻规则书。数据写在隐藏节点里，由 main.ts 那套通用
   * 浮层搬去 body 显示——和选卡卡片的详情是同一份样式、同一段定位逻辑。
   */
  const builds = buildListFor(s, def, me);
  const tip = `<span class="hover-tip" hidden>
      <span class="tip-title"><b>${escapeHtml(def.name)}</b><i>${escapeHtml(CATEGORY_NAME[def.category] ?? '')}</i></span>
      <span class="tip-row">${escapeHtml(detail)}</span>
      ${estimate}
      ${builds.names.length > 0 ? `<span class="tip-row tip-abil">可建造：${escapeHtml(builds.names.join('、'))}（共 ${builds.names.length} 种）</span>` : ''}
    </span>`;
  const role = def.abilities?.includes(PRAYER) ? '治疗 · 信仰 +0.5'
    : `${def.category === 'combat' ? def.range > 1 ? '远程' : '近战' : CATEGORY_NAME[def.category] ?? '单位'}${underwaterLayer(def) ? ' · 水下层' : isNaval(def) ? ' · 水' : airLayer(def) ? ' · 空' : ''}${mode === 'order' ? ' · ＋队列' : ''}`;
  const microStats = `<span class="recruit-micro" aria-hidden="true"><span>${uiIcon('hp', 'micro-ico')}${def.maxHp}</span>${
    def.atk > 0 ? `<span>${uiIcon('atk', 'micro-ico')}${def.atk}</span>` : ''
  }<span>${uiIcon('armor', 'micro-ico')}${def.armor}</span><span>${uiIcon('move', 'micro-ico')}${def.move}</span></span>`;
  return `<div class="recruit-wrap" data-hover-tip>${tip}
    <button class="recruit-btn recruit-card" data-act="${act}" data-type="${def.id}"${siteAttr} ${blocked ? 'disabled' : ''}>
    <span class="recruit-card-head">
      <span class="unit-chip ${me.toLowerCase()}" style="width:24px;height:24px;font-size:var(--fs-sm)">${def.short}</span>
      <b class="recruit-name">${def.name}${sourceTag(def)}</b>
      <span class="price">${costLabel(payCost)}</span>
    </span>
    ${microStats}
    ${!blocked ? spendingHint(budget, priceGold) : ''}
    <span class="meta">
      <span>${escapeHtml(role)}${extra}</span>
      ${reason ? `<span class="recruit-reason">${escapeHtml(reason)}</span>` : ''}
    </span>
  </button>
  ${panelFold(`recruit-${site}-${def.id}`, '详情', `<div class="recruit-spec">${escapeHtml(detail)}</div>${estimate}${builds.names.length > 0 ? `<div class="hint">可建造：${escapeHtml(builds.names.join('、'))}</div>` : ''}`, false, 'recruit-fold', `${def.name}：属性与能力`)}
  </div>`;
}

const DIRS_4: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/**
 * 产兵建筑（军营 / 炼器炉 / 宗门大殿……）的通用小工具。
 *
 * 军营现在就是普通单位：点它走单位侧栏的三页签（基础信息 / 动作 / 背包），
 * 产兵按钮、筛选、搜索都在「动作」页里（见 `campRecruitBlock`）。
 * 基础信息页只写这座营的底子（血条、时代、营门四邻）。
 */
function campIsMine(input: PanelInput, camp: Unit, me: PlayerId): boolean {
  return input.spectator !== true && input.commander !== true && camp.owner === me;
}

/**
 * 产兵块：可建造名单 + 扩展包筛选 + 时代筛选 + 搜索框 + 按钮列表。
 * 放在单位侧栏的「动作」页（2026-12-30 用户：把军营造兵、兵种筛选搜索挪到动作里）。
 */
// 请神台按门槛排成单列。头像只画固定神谱，避免每次切选时重做 13 张缩略图。
const godPortraits = new Map<string, string>();
function invocationRoster(s: GameState, camp: Unit, me: PlayerId, myTurn: boolean, candidates: UnitTypeDef[], q: string, ordering: boolean, queueFull: boolean): string {
  const source = { kind: 'camp' as const, camp };
  const total = faith(s, me);
  const lock = queueFull ? '指令队列已满' : underConstruction(camp) ? '请神台还在建造' : !myTurn && !ordering ? '等待本方回合'
    : invocationProblem(s, me, 0);
  const gods = PANTHEON.map(p => ({ p, def: candidates.find(d => d.abilities?.includes(signOf(p.key))) }))
    .filter(({ def }) => !!def).sort((a, b) => a.p.faith - b.p.faith || a.p.hp - b.p.hp);
  const rows = gods.filter(({ def, p }) => matchRecruit(def!, q) || (p.power + p.text).includes(q)).map(({ p, def }) => {
    const d = def!;
    const verdict = produceAt(s, source, d);
    const quote = productionQuote(s, me, d, source).total;
    const need = p.faith - total;
    const blocked = lock ? '' : !verdict.ok ? (need > 0 ? '差 ' + need + ' 信仰' : verdict.reason)
      : ordering ? '' : !canPay(s.players[me], quote) ? '差 ' + ((quote.gold ?? 0) - s.players[me].gold) + ' 金'
      : recruitSpawnCells(s, undefined, camp.id, d.id).length === 0 ? '四邻没有空中位置' : '';
    const iconKey = me + ':' + d.id;
    let icon = godPortraits.get(iconKey);
    if (!icon) {
      const portrait = unitThumbHtml({ type: d.id, def: d, owner: me, size: 40 }, '');
      if (portrait) godPortraits.set(iconKey, portrait);
      icon = portrait ?? escapeHtml(d.short);
    }
    const price = escapeHtml(costLabel(quote));
    return `<div class="gate-choice">
      <button type="button" class="gate-invoke" data-act="${ordering ? 'order-add' : 'recruit'}" data-type="${escapeHtml(d.id)}" data-site="${escapeHtml(camp.id)}"
        ${lock || blocked ? 'disabled' : ''}>
        <span class="gate-art" aria-hidden="true">${icon}</span>
        <span class="gate-copy">
          <span class="gate-label"><b>${escapeHtml(d.name)}</b><strong>${price}</strong></span>
          <span class="gate-meta"><span>${p.power}</span><span>需 ${p.faith} 信仰</span></span>
          <span class="gate-power">${p.text}</span>
          ${blocked ? `<span class="gate-why">${escapeHtml(blocked)}</span>` : ''}
        </span>
      </button>
      ${panelFold('gate-' + camp.id + '-' + d.id, '属性', `<div class="hint">${escapeHtml(unitStatLine(d))}</div>`, false, 'gate-stats', d.name + '属性')}
    </div>`;
  });
  return `<section class="gate-roster" aria-label="请神">
    <div class="gate-ledger"><b>信仰 ${total}</b><span>${escapeHtml(slotSummary(s, me))}</span></div>
    <div class="hint">${lock ? escapeHtml(lock) : ordering ? '选神加入生产队列，实际生产时检查神位和信仰。' : '请神只花金币。神像 +2，神殿 +5，祈祷牧师 +0.5。'}</div>
    ${recruitSearchBox(q, rows.length, gods.length)}
    ${rows.join('') || '<div class="hint">没有匹配的神明。</div>'}
  </section>`;
}

function campRecruitBlock(input: PanelInput, myTurn: boolean, camp: Unit, me: PlayerId): string {
  const { view } = input;
  const s = view.state;
  const def = utype(s, camp.type);
  // 同城市面板：指挥官模式里军营也是"我的"，产兵列表照常显示，点下去是排进队列
  const ordering = input.commander === true;
  const mine = campIsMine(input, camp, me);
  const budget = mine && myTurn && defenseEnabled(input) ? cityBudget(view, me) : undefined;
  const queueFull = ordering && ordersOf(s, me).length >= CONFIG.commanderSlots;

  // 兵从四邻出来。这两个数字只给下面的提示文案用，**能不能造**一律问规则层：
  // 判据按兵种分（飞行兵能停在水面上），自己数一遍 landSlots 必然和
  // doRecruit 走样——飞过的兵曾经就是这样被判成"没地方出兵"、按钮变灰。
  const waterSlots: Array<{ x: number; y: number }> = [];
  let landOpen = 0;
  for (const [dx, dy] of DIRS_4) {
    const x = camp.x + dx;
    const y = camp.y + dy;
    const t = earthTiles(s)[y * earthW(s) + x];
    if (!t) continue;
    if (s.units.some((u) => u.x === x && u.y === y)) continue;
    if (terrainNavigable(t.terrain)) waterSlots.push({ x, y });
    else if (terrainPassable(surfaceTerrain(t))) landOpen += 1;
  }
  /** 这个兵种能不能从这座营出来（和 doRecruit 同一条判据） */
  const slotsOf = (d: { id: string }): number => recruitSpawnCells(s, undefined, camp.id, d.id).length;

  /*
   * 面板的两级过滤，和规则层同一套口径（produceAt）：
   *
   *   · 白名单决定**列不列**——不在 produce.units 里的根本不出现，
   *     否则军营会变成"整张兵种表 + 90% 灰掉"；
   *   · 产地条件决定**灰不灰**——白名单里有、但附近没森林/时代不够的，
   *     照样列出来并写明原因，否则玩家永远不知道自己错过了什么，
   *     也不知道该把炉子挪到哪儿。
   */
  const candidates = Object.values(s.unitTypes).filter(
    (d) =>
      d.category !== 'building' &&
      !d.summonedOnly &&
      !d.legacy &&
      canProduce(def, d).ok &&
      eraWindowOk(s, d, productionEraFor(def, d.id, s, camp.owner)) &&
      canUseType(s, camp.owner, d.id),
  );
  if (mine && owns(s, camp, SUMMON)) {
    return invocationRoster(s, camp, me, myTurn, candidates, (input.recruitQuery ?? '').trim(), ordering, queueFull);
  }
  const temple = owns(s, camp, TEMPLE);
  const verdictOf = (d: UnitTypeDef) => produceAt(s, { kind: 'camp', camp }, d);
  const buildable = candidates.filter((d) => verdictOf(d).ok);
  /** 白名单里有、但现在造不出来的：灰着列出来，附上原因 */
  const gated = candidates.filter((d) => !verdictOf(d).ok);

  const q = (input.recruitQuery ?? '').trim();
  const pack = input.recruitPack ?? PACK_ALL;
  const eraFilter = input.recruitEra ?? ERA_ALL;
  const shown = buildable.filter((d) => matchRecruit(d, q) && packOk(d, pack) && eraOk(d, eraFilter));

  // 长列表收纳：门槛和城市面板同一个口径（见 list-fold.ts）。军营的"还造不出来"
  // 那组自己算自己的——它可能有四十条，而能造的三条不该跟着被折。
  const folds = input.openFolds ?? NO_FOLDS;

  const grouped = (['combat', 'economy', 'builder'] as const)
    .map((cat) => {
      const items = shown.filter((d) => d.category === cat);
      if (items.length === 0) return '';
      const key = `recruit:${camp.id}:${cat}`;
      const body = foldRows(
        items.map((d) => {
          const slotsOk = slotsOf(d) > 0;
          const extra =
            isNaval(d)
              ? waterSlots.length > 1
                ? ` · ${waterSlots.length} 处水面可选`
                : ' · 下水'
              : '';
          return recruitButton(
            s,
            me,
            d,
            ordering ? queueFull : !myTurn || !slotsOk,
            extra,
            ordering ? 'order' : 'recruit',
            camp.id,
            { kind: 'camp', camp },
            '', budget,
          );
        }),
        { key, open: folds.has(key), limit: foldLimit(shown.length), noun: '种' },
      );
      return `<div class="recruit-group">
        <div class="recruit-group-title">${CATEGORY_NAME[cat]}</div>
        <div class="recruit-list recruit-grid">${body}</div>
      </div>`;
    })
    .join('');

  /**
   * 白名单里有、但条件不满足的：按乙档灰着列出来，把原因写在按钮上。
   */
  let gatedGroup = '';
  if (gated.length > 0) {
    const key = `recruit:${camp.id}:gated`;
    const body = foldRows(
      gated.map((d) => {
        const v = verdictOf(d);
        return recruitButton(s, me, d, true, '', 'recruit', camp.id, { kind: 'camp', camp }, v.ok ? '' : v.reason);
      }),
      { key, open: folds.has(key), limit: foldLimit(gated.length), noun: '种' },
    );
    gatedGroup = `<div class="recruit-group">
        <div class="recruit-group-title">还造不出来</div>
        <div class="recruit-list recruit-grid">${body}</div>
      </div>`;
  }

  const groups =
    (buildable.length === 0
      ? emptyRecruitHint(q, pack, eraFilter, buildable.length, '这座营')
      : grouped) + gatedGroup;

  return `<div class="card-title" style="margin-top:14px">${
      ordering ? `生产 <span class="order-note">点兵种排进本回合队列（${ordersOf(s, me).length}/${CONFIG.commanderSlots}）</span>` : temple ? '神殿训练 · 信仰 ' + faith(s, me) : '生产'
    }</div>
    ${ordering && queueFull ? '<div class="hint">队列已满，请删除或执行。</div>' : ''}
    ${mine ? `${packRow(buildable, pack)}${eraChipRow(buildable, eraFilter)}${recruitSearchBox(q, shown.length, buildable.length)}${groups}` : ''}
    ${
      input.spawnPick
        ? `<div class="hint" style="margin-top:10px">为「${
            s.unitTypes[input.spawnPick.type]?.name ?? input.spawnPick.type
          }」选择亮起的水面；点别处取消。</div>`
        : ''
    }
    <div class="hint" style="margin-top:10px">
      营门四邻：${landOpen} 个空位${
        waterSlots.length > 0 ? `、${waterSlots.length} 格空水面` : ''
      }。
      <br />按军营时代出兵。
      ${ordering ? '<br />执行队列时扣费出兵。' : ''}
    </div>`;
}

/**
 * 敌方（或观战）点开的产兵建筑：只读一行说明。
 */
function campFoeHint(s: GameState, camp: Unit): string {
  return `<div class="hint" style="margin-top:12px">这是${s.players[camp.owner].name}的产兵建筑。</div>`;
}


/**
 * 战报。
 *
 * `logSide` 决定"用谁的眼睛看"：
 *   · 一个 PlayerId —— 只看这一方自己的条目，加上棋盘上看得见的战损
 *     （`open` 标记：兵倒下、桥塌、城破）。对面造了什么、走了哪、攒了多少钱，
 *     对己方来说就是免费视野，没理由给——这也是迷雾做了却不做战报过滤时
 *     最容易漏的一个后门。
 *   · null —— 全都看得见：观战位、双 AI 观战、以及一台机器两个人轮流的热座。
 */
function renderLog(input: PanelInput): string {
  const { view, me } = input;
  const s = view.state;
  const scope = input.logSide === undefined ? null : input.logSide;
  /*
   * 2027-01-02 用户：召唤收容物 / 死境之门事件链这类条目（`gmOnly`）只给"看全图的人"看
   * ——上帝模式（雾关着）、观战席位、双 AI 观战、复盘全图。判据和 2549 行的 `omniscient`
   * 同一条：`(god && godFogOff) || reveal`。普通玩家（含热座）看不到，保持"突发性"。
   */
  const omniscient = (input.god === true && godFogOff(s)) || input.reveal === true;
  const entries = view.state.log.filter((e) => {
    if (e.gmOnly === true && !omniscient) return false;
    return scope ? e.player === scope || e.open === true : true;
  });
  if (entries.length === 0) {
    return scope
      ? '<div class="log-empty">还没有己方战报。你做的事和场上的战损会记在这里。</div>'
      : '<div class="log-empty">还没有战报。走第一步吧。</div>';
  }
  const recent = entries.slice(-50).reverse();
  return `<div class="log">${recent
    .map((e) => {
      const side = String(e.player ?? '').toLowerCase();
      /* 2026-12-24：战报里的 `player` 未必还在 `players` 表里——收容物自己的席位（@statue / @dawn-time）
       * 被删掉/被清理（海鳗拆新阵营、上帝删阵营 `removeSeat`）之后，那条旧战报的 player 就查不到了。
       * 所以这里**查不到就退回席位 id**，不能直接 `.name`（线上报错：undefined is not an object）。 */
      const label = e.player === me ? '你' : (view.state.players[e.player]?.name ?? String(e.player ?? '战报'));
      // 战损那条挂个"公开"的小标：读的人得知道"这条对面也看得见"
      const open = e.open === true && scope !== null;
      return `<div class="log-item ${side}${open ? ' open' : ''}"><span class="who">${label}</span>${escapeHtml(e.text)}</div>`;
    })
    .join('')}</div>`;
}

/**
 * 状态栏：身上挂着什么、还剩几回合。
 *
 * 为什么非得有：中毒/灼烧/减速/诅咒在结算里是看不见的（效果发生在自己回合
 * 开始的那一刻，玩家只看到"血少了""走不动了"），而诅咒和咒缚还会改护甲，
 * 面板上的护甲数字变了却不知道是谁改的。这一段就是那笔账。
 *
 * 数值口径：`burn` 的值是**层数**，其余状态是**剩余回合**——两者在数据里都是
 * 一个整数，只能按 key 区分。写错单位比不写更糟：一个"中毒 3 层"会让人
 * 以为伤害要乘三。
 */
function statusRow(u: Unit): string {
  const chips: string[] = [];
  for (const [key, val] of orderedStatuses(u.status)) {
    const def = STATUS_REGISTRY[key];
    const name = def?.name ?? key;
    /*
     * 显示文字由状态自己决定（`StatusDef.label`）。
     *
     * 以前这里硬编码"burn 是层数、其余是回合"，那是状态系统只有几条状态时
     * 的临时办法：每加一条特殊单位就得回来改这里。现在每条状态自己说怎么显示。
     *
     * 没写 `label` 的走兜底「名称 N 回合」——绝大多数状态就是回合数。
     */
    const text = def?.label ? def.label(val) : `${name} ${val} 回合`;
    /*
     * 悬停说明：优先用状态自己算的 `detail`（能读到"这次加了几点"），
     * 没有就退回 `summary` 那句静态文案。
     *
     * 2026-12-04 第 8 步。以前只有 `summary`：「圣旗 2 回合」+
     * "护甲、魔抗提升"——玩家不知道这次是 3 点还是 5 点，
     * 而圣旗的加值由技能参数决定，每次可能不一样。
     *
     * 2027-01-02：和单位卡的能力 chip / 属性格一样改成通用 hovertip 浮层。
     * 原来只塞进原生 `title`：桌面端要等一秒才弹、样式跟着系统走、触屏根本看不到，
     * 而左边能力词条早就悬停即出说明了，同一张卡两套体验。数据仍是 `detail/summary`
     * 那一句（不含"还剩几回合"——那已经印在徽章上），浮层只负责把它搬去 body。
     */
    const data = u.statusData?.[key];
    const detail = def?.detail?.(val, data) ?? def?.summary ?? name;
    const tip = `<span class="hover-tip" hidden><span class="tip-title"><b>${escapeHtml(name)}</b></span><span class="tip-row">${escapeHtml(detail)}</span></span>`;
    chips.push(`<span class="status-chip-tip-host" data-hover-tip><span class="status-chip st-${key}">
        <b>${escapeHtml(def?.label ? text : name)}</b>${def?.label ? '' : `<i>${val} 回合</i>`}
      </span>${tip}</span>`);
  }

  if (chips.length === 0) return '';
  return `<div class="status-row">${chips.join('')}</div>`;
}

/**
 * 隐匿角标：这条兵此刻藏住了没。
 *
 * 为什么必须有：潜行 / 潜航 / 隐身 2026-11-09 起都是「出手即现形」，
 * 而这条约束在界面上原本一个字都没有。玩家开完一枪只看到战报变了，
 * 不知道自己自此整个敌方回合都露在外面——规则改了却不告诉人，等于没改。
 *
 * 判据不另立一套：能不能藏问 `hidesInFog`，藏住没有问 `hiddenFromAllFoes`，
 * 都是规则层那两个函数。多人局里只要还有一家看得见，就说"已现形"。
 */
function stealthRow(s: GameState, u: Unit, viewer: PlayerId): string {
  if (u.owner !== viewer || !hidesInFog(s, u)) return '';
  const hidden = hiddenFromAllFoes(s, u);
  const title = hidden
    ? '对面看不见它：只有贴到相邻格才会被发现'
    : s.fog === false
      ? '这一局没开迷雾，隐匿不生效'
      : '位置已经暴露：出过手，或者不在森林/丘陵上，或者对面已经贴到身边';
  const label = hidden ? '隐蔽中' : '已现形';
  const stateWord = hidden ? '对面看不见' : '对面看得见';
  /* 悬停说明也是通用 hovertip（和状态徽章同一套，2027-01-02）：含完整原因，
   * 徽章上只印「隐蔽中 / 对面看不见」几个字。 */
  const tip = `<span class="hover-tip" hidden><span class="tip-title"><b>${escapeHtml(label)}</b></span><span class="tip-row">${escapeHtml(title)}</span></span>`;
  const chip = `<span class="status-chip-tip-host" data-hover-tip><span class="status-chip ${hidden ? 'st-stealth' : 'st-exposed'}"><b>${label}</b><i>${stateWord}</i></span>${tip}</span>`;
  return `<div class="status-row">${chip}</div>`;
}

function escapeHtml(t: string): string {
  return t.replace(/[&<>"']/g, (c) => {
    switch (c) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

/**
 * 顶部栏。
 *
 * 这里刻意分成"骨架"和"刷新"两半：骨架只插进 DOM 一次，
 * 之后每一步只改文本、class 和 hidden，**绝不重建按钮节点**。
 *
 * 为什么这么较真：AI 托管时每一步都会 render，如果 topbar.innerHTML 每次重写，
 * 浏览器在 mousedown 和 mouseup 之间就把按钮换成了新节点，
 * 于是 click 事件根本不会派发——表现就是"AI 一跑，什么按钮都点不动"。
 */
export interface TopbarState {
  fog: boolean;
  /** 勾了「浓雾蔽野」：迷雾锁定开启，顶栏那个开关要禁用 */
  blackout: boolean;
  /**
   * 顶栏「第 N 回合」显示的数：传**回合数** `state.round`（走完一圈才算一轮，
   * 2026-12-18 席位重构后的口径）——不是 `state.turn`（那是行动序号，多方局里
   * 一个「回合」能跳好几下）。
   *
   * 2026-12-22 用户报"三个阵营的关卡里显示成了 turn"：查下来只有一个来源，
   * 就是这里。为防止哪个调用方漏传 `round` 时又退化成 turn（那正是"多方局看起来
   * 涨得飞快"的样子），没传时不再直接拿 `turn` 顶上去：有 `round` 才算回合数，
   * 没有就按行动序号除以席位数量粗算一个（老调用方/测试兼容，和 save-migrate
   * 补老档的公式一致）。
   */
  campaign?: boolean;
  round?: number;
  /** 这一局几个席位（没传 round 时用行动序号反推回合数用）；不传按 2 算 */
  seats?: number;
  turn: number;
  current: PlayerId;
  currentName: string;
  /** 当前行动方是不是 AI 在走 */
  aiCurrent: boolean;
  timedControl?: boolean;
  /** AI 的档位显示名：'初级 AI' / '高级 AI'。顶栏只有一小块地方，别写全句 */
  aiLevelName: string;
  /** 是否有任一方交给 AI（有才显示暂停/速度） */
  aiAny: boolean;
  paused: boolean;
  speedName: string;
  /** 联机房间码；null 表示本机对局 */
  roomCode: string | null;
  /** 联机里轮到对方了，正在等他提交 */
  waitingForPeer: boolean;
  roomStatus?: string;
  /** 观战位：既不是等对方，也不是轮到我 */
  spectator?: boolean;
  /**
   * 关卡目标（"守住 20 次行动（还剩 12）"）。空串＝普通对局，不占位。
   *
   * 放顶栏而不是塞进战报：这是**这一局每一刻都要知道的事**，
   * 埋在战报里等于让玩家自己记着"我到底在守到什么时候"。
   */
  goalLine?: string;
  objectivePoints?: readonly string[];
  goalSummary?: string;
  goalDetails?: string;
  /** 目标提醒：true → 顶栏目标 chip 高亮闪烁（`levelGoalDisplay` 按 `alertWhen` 算，2026-12-15） */
  goalAlert?: boolean;
  challengeProgress?: readonly ChallengeEvalResult[];
  /**
   * 正在复盘（看一份回放）。
   *
   * 和观战位不是一回事：观战位至少还是**一局活着的棋**，对面可能正在走；
   * 复盘是一段被按停的历史，没有"轮到谁"这回事。所以顶栏要把所有会**改局**的
   * 按钮收起来——暂停 AI / 速度 / 交给 AI / 联机 / 迷雾 / 导出对局。
   * 最后那个尤其要紧：导出的是当前 `state`，而复盘期间 `state` 是别人的棋，
   * 按下去等于把别人的对局当成自己的发出去。
   */
  replay?: boolean;
  limitedReplay?: boolean;
  /** 上帝模式：全图无雾，两边都归玩家摆，所以"轮到谁"不是重点 */
  god?: boolean;
  /** 教程的对手由关卡接管。 */
  tutorial?: boolean;
  /** 指挥官模式：顶栏那颗"交给 AI"要换成"交给参谋部"（同一个动作的另一条入口） */
  commander?: boolean;
  /** 参谋部正在批量执行 */
  commanderRunning?: boolean;
  /**
   * 上帝模式的「撤回」能不能点（2026-12-14 23:59 用户）。
   *
   * 上帝模式没有"我方"→ 顶栏那条战斗状态条（金币 / 可动 / 撤回）是隐藏的
   * （`showBattleStatus()` + `updateBattleStatus(me===null)` 两条都不让它出来）。
   * 但「撤回」这颗不该跟着没：战役模式它在状态条里，上帝模式就单独放在顶栏
   * `topbar-undo` 这一颗上（只在上帝模式显示，见 updateTopbar）。
   */
  canUndo?: boolean;
}

/**
 * 顶栏上那个"观战 N 人"。
 *
 * 为什么是由外面塞进来、而不是从 `PlayerView` 里读：观战人数不是对局状态，
 * 它随别人的浏览器开合而变，不该混进存档、也不该参与任何规则计算。
 * 所以它只活在这一层 DOM 上，谁拉到谁写。
 */
export function setWatchCount(n: number): void {
  const el = document.querySelector<HTMLElement>('[data-ref="watch"]');
  if (!el) return;
  const text = n > 0 ? `观战 ${n} 人` : '';
  el.hidden = n <= 0;
  if (el.textContent !== text) el.textContent = text;
}

export function topbarShell(): string {
  return `
    <div class="brand">时代与回旋镖</div>
    <div class="turn-chip" title="当前行动方">
      <b data-ref="turn"></b>
      <span class="side-dot a" data-ref="dot"></span>
      <span data-ref="who"></span>
    </div>
    <!-- 关卡目标：普通对局没有这一块（hidden） -->
    <button type="button" class="level-goal" data-ref="goal" popovertarget="level-goal-info" hidden></button>
    <div id="level-goal-info" class="level-goal-info" data-ref="goal-info" popover></div>
    <!-- 扩展的常驻徽章（季节、以后的潮汐/瘟疫……）：只读文字，由 main 填 -->
    <div class="topbar-badges" data-ref="topbar-badges"></div>
    <!--
      扩展的棋盘视图（灵气、以后的污染/视野……）：chip 由 main 按扩展给的
      定义创建，这里只留容器。没有扩展提供视图时整块不占位。
    -->
    <div class="topbar-ext" data-ref="board-views"></div>
    <button class="room-pill" data-act="online" data-ref="room" title="当前房间" hidden></button>
    <span class="watch-chip" data-ref="watch" title="45 秒内有心跳的观战者人数" hidden></span>
    <div class="topbar-spacer"></div>
    <div class="topbar-actions">
      <button class="btn btn-sm btn-ghost-hud" data-act="ai-pause" data-ref="pause" hidden>暂停 AI</button>
      <button class="btn btn-sm btn-ghost-hud" data-act="ai-speed" data-ref="speed" hidden>速度</button>
      <button class="btn btn-sm btn-ghost-hud" data-act="toggle-ai" data-ref="toggle-ai">${uiIcon('ai')}<span data-label>交给 AI</span></button>
      <button class="btn btn-sm btn-ghost-hud" data-act="online" data-ref="online">${uiIcon('online')}<span data-label>联机</span></button>
      <button class="btn btn-sm btn-ghost-hud" data-act="toggle-show-all" data-ref="show-all">${uiIcon('eye')}<span data-label>看全图</span></button>
      <button class="btn btn-sm btn-ghost-hud" data-act="settings" title="主题、视角、声音、导出、规则书">${uiIcon('settings')}<span data-label>设置</span></button>
      <!-- 上帝模式的「撤回」（2026-12-14）：只在上帝模式显示——战役模式那颗在顶栏状态条里（battle-undo） -->
      <button class="btn btn-sm btn-ghost-hud" data-act="undo" data-ref="topbar-undo" aria-label="撤回一步" title="撤回一步，仅本回合" hidden>${uiIcon('undo')}<span data-label>撤回</span></button>
    </div>
  `;
}

/**
 * 顶栏内容的签名。变了才重写，没变就整段跳过。
 *
 * `render()` 每帧都调它，但顶栏这十几个文字一回合只变几次：回合数、谁在走、
 * 有没有 AI、房间码……全是标量，拼个签名比逐处 `textContent =` 便宜一个数量级。
 *
 * 返回值是"真的改过"，调用方据此决定要不要重新算"顶栏还能不能往两边滚"——
 * 那个判断要读 `scrollWidth`，是一笔强制布局，不能每帧都付。
 */
const topbarSigs = new WeakMap<HTMLElement, string>();

/** 只展示本局勾选项。用实际数值画槽，跨回合保留最高纪录和达标标志。 */
function challengeChip(c: ChallengeEvalResult): string {
  const m = c.meter;
  const failed = c.status === 'fail';
  const met = !failed && (c.status === 'pass' || m?.met);
  const mark = failed ? '✗ ' : met ? '✓ ' : '';
  const stat = !m ? c.progressText || '获胜得星'
    : m.floor !== undefined ? m.label + ' ' + m.value + ' · 底线 ' + m.floor
    : m.remaining ? m.label + ' ' + m.value + (m.clock === 'round' ? ' 轮' : ' 回合')
    : m.label + ' ' + m.value + '/' + m.goal + (m.best === undefined ? '' : ' 杀');
  const ratio = m ? Math.min(1, Math.max(0, m.value / Math.max(1, m.goal))) : 0;
  const best = m?.best === undefined ? '' : '<span class="challenge-best">最高 ' + m.best + '</span>';
  const bar = m ? '<span class="challenge-gauge"><i style="width:' + (100 * ratio) + '%"></i></span>' : '';
  return '<span class="challenge-item' + (failed ? ' is-failed' : met ? ' is-met' : '') + '">' +
    '<b>' + mark + escapeHtml(c.title) + '</b><span class="challenge-value">' + escapeHtml(stat) +
    '</span>' + best + bar + '</span>';
}

export function updateTopbar(root: HTMLElement, s: TopbarState): boolean {
  /*
   * 顶栏显示的回合数：有 `round` 就用 `round`；没传时**绝不直接拿 `turn` 顶上**
   * ——`turn` 是行动序号，三方局里一圈涨三下，看起来就是"回合数变成 turn 了"。
   * 兜底按 save-migrate 补老档的公式反推：ceil(turn / 席位数)。
   */
  const roundNo =
    s.round ??
    Math.max(1, Math.ceil(s.turn / Math.max(1, s.seats ?? 2)));
  const sig = [
    roundNo,
    s.campaign ? 1 : 0,
    s.turn,
    s.current,
    s.currentName,
    s.aiCurrent ? 1 : 0,
    s.timedControl ? 1 : 0,
    s.aiLevelName,
    s.aiAny ? 1 : 0,
    s.paused ? 1 : 0,
    s.speedName,
    s.roomCode ?? '',
    s.waitingForPeer ? 1 : 0,
    s.roomStatus ?? '',
    s.spectator ? 1 : 0,
    s.limitedReplay ? 2 : s.replay ? 1 : 0,
    s.god ? 1 : 0,
    s.tutorial ? 1 : 0,
    s.fog ? 1 : 0,
    s.blackout ? 1 : 0,
    // 目标那一行里的"还剩几次"每回合都会变，进签名才会跟着重绘
    s.goalLine ?? '',
    s.goalSummary ?? '',
    s.goalDetails ?? '',
    s.objectivePoints?.join('/') ?? '',
    s.goalAlert ? 1 : 0,
    s.challengeProgress?.length ? JSON.stringify(s.challengeProgress.map((c) => c.meter)) : '',
    // 上帝模式那颗「撤回」的可用状态（undoStack 有没有东西）也进签名
    s.canUndo ? 1 : 0,
  ].join('|');
  if (topbarSigs.get(root) === sig) return false;
  topbarSigs.set(root, sig);

  const ref = (name: string) => root.querySelector<HTMLElement>(`[data-ref="${name}"]`);

  const turn = ref('turn');
  if (turn) {
    turn.textContent = '第 ' + roundNo + (s.campaign ? ' 轮' : ' 回合');
    const chip = turn.closest('.turn-chip');
    if (chip) chip.setAttribute('aria-label', turn.textContent + ' · ' + s.currentName);
  }

  const dot = ref('dot');
  if (dot) dot.className = `side-dot ${s.current.toLowerCase()}`;

  const who = ref('who');
  if (who) {
    const side = s.campaign ? s.currentName + ' · ' : '';
    who.textContent = s.replay
      ? side + (s.limitedReplay ? '复盘 · 你的视野' : '复盘 · 全图')
      : s.god
        ? '上帝模式'
        : s.spectator
          ? side + '观战'
          : s.roomStatus ? side + s.roomStatus : (s.waitingForPeer
            ? side + '等待'
            : s.currentName + (s.aiCurrent ? ` · ${s.aiLevelName}` : ''));
  }

  const room = ref('room');
  if (room) {
    room.hidden = !s.roomCode;
    if (s.roomCode) room.textContent = `${s.spectator ? '观战' : '房间'} ${s.roomCode}`;
  }

  const track = root.parentElement?.querySelector<HTMLButtonElement>('[data-ref="challenges"]');
  if (track) {
    const items = s.challengeProgress ?? [];
    track.hidden = !items.length;
    track.title = items.length ? '查看本局胜利条件和困难挑战' : '';
    track.innerHTML = items.length
      ? '<span class="challenge-label">★ 困难 <span>详情</span> ›</span>' + items.map(challengeChip).join('')
      : '';
  }
  const goal = ref('goal');
  if (goal) {
    const text = s.goalLine ?? '';
    goal.hidden = text === '';
    goal.title = s.goalDetails || text;
    goal.setAttribute('aria-label', goal.title);
    goal.textContent = (s.goalSummary || text) + (s.objectivePoints?.length ? ' ▾' : '');
    /*
     * 目标提醒：`goalAlert` 为 true 时给 chip 加 `is-alert`（shell.css 里做高亮闪烁），
     * 没触发就撤掉——别让动画一直挂着。
     */
    goal.classList.toggle('is-alert', !!s.goalAlert);
    const info = ref('goal-info');
    if (info) {
      if (!text && info.hidePopover) info.hidePopover();
      info.textContent = goal.title;
      if (s.objectivePoints?.length) {
        const links = info.ownerDocument.createElement('div');
        links.className = 'objective-links';
        s.objectivePoints.forEach((label, index) => {
          const link = info.ownerDocument.createElement('button');
          link.type = 'button';
          link.className = 'btn btn-sm';
          link.dataset.act = 'locate-objective';
          link.dataset.index = String(index);
          link.textContent = '定位' + label;
          links.appendChild(link);
        });
        info.appendChild(links);
      }
      /*
       * 困难挑战详情弹层里的「重新开始」（2026-12-27 用户）：
       * 挑战失败（比如零损被打破了）时不用等打完，直接重开同一关同一份配置。
       * 只在有困难挑战、且不在复盘/联机房间时给；就是再开一局（同配置、同种子）。
       */
      if ((s.challengeProgress?.length ?? 0) > 0 && !s.replay && !s.roomCode) {
        const restart = info.ownerDocument.createElement('button');
        restart.type = 'button';
        restart.className = 'btn btn-sm btn-primary level-goal-restart';
        restart.dataset.act = 'restart-challenge';
        restart.textContent = '重新开始';
        info.appendChild(restart);
      }
    }
  }

  const pause = ref('pause');
  if (pause) {
    // 复盘里没有"AI 在走"这回事：那段棋已经下完了，按钮只剩误触
    pause.hidden = !s.aiAny || s.replay === true;
    pause.textContent = s.paused ? '继续' : '暂停 AI';
  }

  const speed = ref('speed');
  if (speed) {
    speed.hidden = !s.aiAny || s.replay === true;
    speed.textContent = `速度 ${s.speedName}`;
  }

  const setBtnLabel = (el: HTMLElement, text: string): void => {
    const span = el.querySelector<HTMLElement>('[data-label]');
    if (span) span.textContent = text;
    else el.textContent = text;
  };

  const ai = ref('toggle-ai');
  if (ai) {
    // 沙盒里"托管某一方"这个开关没有意义：两边本来就归 AI 打，
    // 而顶栏这个按钮会把它变成"回合自动往前跑"，摆兵就摆不安稳了。
    ai.hidden = s.god === true || s.replay === true || s.tutorial === true || s.timedControl === true;
    // 指挥官模式：这一方本来就在 AI 手里，"交给 AI / 收回操作权"没有第二种解释。
    // 这里的按钮改成同一件事的另一个入口——执行一批再交还，和参谋部那颗同源，
    // 顺手点错不会把对面也托管掉。
    setBtnLabel(
      ai,
      s.commander
        ? s.commanderRunning
          ? '参谋部执行中…'
          : '交给参谋部'
        : s.aiCurrent
          ? '收回操作权'
          : '交给 AI',
    );
    ai.classList.toggle('btn-primary', s.commander ? false : s.aiCurrent);
    (ai as HTMLButtonElement).disabled = s.commander === true && s.commanderRunning === true;
  }

  const fog = ref('fog');
  if (fog) {
    // 浓雾扩展下不给关：这个扩展的全部意义就是"地图本身看不见"，
    // 允许关掉雾等于让它失效
    setBtnLabel(fog, s.blackout ? '迷雾：浓雾（锁定）' : `迷雾：${s.fog ? '开' : '关'}`);
    fog.classList.toggle('is-locked', s.blackout);
    // 复盘里这个开关改的是"别人那局"的雾：改了既存不下来，也会把画面调歪
    fog.hidden = s.replay === true;
  }

  /*
   * 复盘：把所有会改局的入口收起来。
   *
   * 不是"禁用了但看得见"——那会让人反复去点。玩家在复盘里能做的事只有
   * 看棋盘、看属性卡、拖进度条、退出，剩下的按钮在这一屏没有第二个意思。
   * 「规则书」「反馈」「首页」留着：它们不碰这一局。
   */
  const online = ref('online');
  if (online) online.hidden = s.replay === true || s.tutorial === true;
  const exp = ref('export');
  if (exp) exp.hidden = s.replay === true;

  /*
   * 上帝模式的「撤回」（2026-12-14 23:59 用户：按 B——状态条继续藏着，
   * 只把撤回这颗单独拿出来放顶栏）。战役模式不显示（那边由 battle-undo 负责）。
   */
  const undo = ref('topbar-undo') as HTMLButtonElement | null;
  if (undo) {
    undo.hidden = s.god !== true;
    undo.disabled = !s.canUndo;
  }
  return true;
}

/** 地形中文名表（给需要整张表的界面用）：仍然从 `terrain-defs.ts` 派生 */
export const TERRAIN_NAMES: Record<string, string> = Object.fromEntries(
  Object.values(TERRAIN_DEFS).filter((d) => d.hidden !== true).map((d) => [d.id, d.name]),
);


/**
 * 装甲面板：已装模块 + 可装模块 + 供电读数。
 *
 * 不是装甲素体就返回空串——普通兵的面板一个字都不变。
 * 所有按钮都带着"为什么不能装"的 title：玩家不该为了问一句"为什么点不动"
 * 去翻规则书，这也是这个面板存在的理由。
 */
/** 六个槽位的标准顺序、单字角标与短标题（主武器 / 副武器或盾 / 外甲 / 推进背包 / 内置系统 / 外加装备） */
const ARMOR_SLOT_ORDER = ['main', 'sub', 'plate', 'pack', 'system', 'device'] as const;
const ARMOR_SLOT_SET: ReadonlySet<string> = new Set(ARMOR_SLOT_ORDER);
const SLOT_CHAR: Record<string, string> = { main: '主', sub: '副', plate: '甲', pack: '背', system: '统', device: '外' };
const SLOT_SHORT_NAME: Record<string, string> = { main: '主武器', sub: '副武/盾', plate: '外甲', pack: '推进背', system: '系统', device: '外加' };

/**
 * 这台素体的插槽用了几个 / 一共几个。
 *
 * 以前面板上只有"能装什么"，从不写"还剩几个槽"——玩家装了三件之后
 * 不知道还能不能再装，只能一件件点过去试，被拒了才知道满了。
 */
function slotLine(def: UnitTypeDef, u: Unit): string {
  /* `slots` 现在还能写别的槽（藏经阁的书架 `book`），装甲那条线只认 6 槽，过滤成数字 */
  const caps: Record<string, number> = {};
  for (const [k, n] of Object.entries(def.slots ?? {})) if (typeof n === 'number') caps[k] = n;
  const used: Record<string, number> = {};
  for (const id of modulesOf(u)) {
    const slot = MODULES[id]?.slot;
    if (slot) used[slot] = (used[slot] ?? 0) + 1;
  }
  const order = ARMOR_SLOT_ORDER;
  const totalCap = order.reduce((n, k) => n + (caps[k] ?? 0), 0);
  const totalUsed = order.reduce((n, k) => n + (used[k] ?? 0), 0);
  const detail = order
    .filter((k) => (caps[k] ?? 0) > 0)
    .map((k) => `${SLOT_CHAR[k]}${used[k] ?? 0}/${caps[k]}`)
    .join(' · ');
  return `${totalUsed}/${totalCap}${detail ? `（${detail}）` : ''}`;
}

/**
 * 电力收支条：一条横条 + 三个数。
 *
 * 纯文字"供电 42 / 需求 26"玩家得自己减；这里直接把"用掉多少"画出来，
 * 过载时整条变红——装配坞最常见的挫败就是"装上去才发现过载"。
 * 挂在单位属性卡里（`renderUnitBase` 的 `.unit-power`，照空间站供电那套布局）。
 */
function powerBlockHtml(s: GameState, owner: PlayerId): string {
  const bk = energyBreakdown(s, owner);
  const over = bk.headroom < 0;
  const pct = bk.supply > 0 ? Math.min(100, Math.round((bk.demand / bk.supply) * 100)) : bk.demand > 0 ? 100 : 0;
  const gen =
    bk.modulePower > 0
      ? `发电厂 ${bk.plantPower} + 装备 ${bk.modulePower}`
      : `发电厂 ${bk.plantPower}`;
  return `<div class="power-line">
    <div class="power-bar"><i class="${over ? 'over' : ''}" style="width:${pct}%"></i></div>
    <div class="power-nums">
      <span>供电 <b>${bk.supply}</b> <em>${gen}</em></span>
      <span>已用 <b>${bk.demand}</b></span>
      <span class="${over ? 'over' : ''}">${over ? `过载 <b>${-bk.headroom}</b>` : `余量 <b>${bk.headroom}</b>`}</span>
    </div>
  </div>
  <div class="hint">${bk.plants} 座电站 · ${bk.frames} 台装甲在吃电${over ? '（<b>过载</b>）' : ''}</div>`;
}

function armorBlock(
  s: GameState,
  u: Unit,
  canAct: boolean,
  opts: {
    canMountAct?: boolean;
    freeMount?: boolean;
    activeSlot?: 'all' | 'main' | 'sub' | 'plate' | 'pack' | 'system' | 'device';
  } = {},
): string {
  const def = s.unitTypes[u.type];
  if (!def?.armorFrame) return '';
  const free = opts.freeMount ?? godFreeMount(s);
  const canMountAct = opts.canMountAct ?? canAct;
  const off = offlineModules(s, u);
  const mine = modulesOf(u);

  /* 按 6 类插槽统计容量与已装列表，支撑顶部「先选插槽」卡格 */
  const caps: Record<string, number> = {};
  for (const k of ARMOR_SLOT_ORDER) {
    const n = def.slots?.[k];
    if (typeof n === 'number' && n > 0) caps[k] = n;
  }
  const availableSlots = ARMOR_SLOT_ORDER.filter((k) => (caps[k] ?? 0) > 0);
  const mountedBySlot: Record<string, string[]> = {};
  for (const k of ARMOR_SLOT_ORDER) mountedBySlot[k] = [];
  for (const id of mine) {
    const slot = MODULES[id]?.slot;
    if (slot && mountedBySlot[slot]) mountedBySlot[slot].push(id);
  }
  const totalCap = availableSlots.reduce((n, k) => n + (caps[k] ?? 0), 0);
  const totalUsed = availableSlots.reduce((n, k) => n + (mountedBySlot[k]?.length ?? 0), 0);

  /* 解析当前聚焦槽位：传了具体槽位但该素体没有此槽时回退到第一个可用槽；未传默认 'all'（兼容纯函数测试） */
  const rawSlot = opts.activeSlot ?? 'all';
  const activeSlot: 'all' | (typeof ARMOR_SLOT_ORDER)[number] =
    rawSlot === 'all'
      ? 'all'
      : availableSlots.includes(rawSlot)
        ? rawSlot
        : (availableSlots[0] ?? 'all');

  const slotCards = availableSlots
    .map((slot) => {
      const cap = caps[slot] ?? 0;
      const list = mountedBySlot[slot] ?? [];
      const used = list.length;
      const isSelected = activeSlot === slot;
      const isFull = used >= cap;
      const isFilled = used > 0;
      const names = list.map((id) => MODULES[id]?.name ?? id);
      const subText = names.length > 0 ? names.join(' · ') : '空槽';
      const tip = `${SLOT_SHORT_NAME[slot] ?? slot}（${used}/${cap}）${names.length > 0 ? `：${names.join('、')}` : '：点击下方选装'}`;
      return `<button type="button" class="armor-slot-card${isSelected ? ' active' : ''}${isFull ? ' is-full' : isFilled ? ' is-filled' : ''}" data-act="armor-slot" data-slot="${slot}" aria-pressed="${isSelected}" title="${escapeHtml(tip)}">
        <span class="armor-slot-top">
          <span class="armor-slot-badge">${SLOT_CHAR[slot] ?? '?'}</span>
          <span class="armor-slot-name">${SLOT_SHORT_NAME[slot] ?? slot}</span>
          <span class="armor-slot-count">${used}/${cap}</span>
        </span>
        <span class="armor-slot-sub${isFilled ? ' has-item' : ''}">${escapeHtml(subText)}</span>
      </button>`;
    })
    .join('');

  /* 当前聚焦槽位的已装、拆卸与候选列表 */
  const shownMine = activeSlot === 'all' ? mine : (mountedBySlot[activeSlot] ?? []);

  /*
   * 已装的模块：**只读展示，不当按钮用**（角标保留槽位单字，拆卸放在独立列表）。
   */
  const installed = shownMine.map((id) => {
    const m = MODULES[id];
    if (!m) return '';
    const dead = off.has(id);
    return `<div class="recruit-btn is-static" title="${escapeHtml(moduleSpecText(m))}">
      <span class="unit-chip ${u.owner.toLowerCase()}" style="width:26px;height:26px;font-size:var(--fs-sm)">${
        SLOT_CHAR[m.slot] ?? '?'
      }</span>
      <span class="meta"><b>${m.name}${dead ? ' · 断电' : ''}</b><span>耗电 ${m.draw} · ${escapeHtml(moduleSpecText(m))}</span></span>
      <span class="price">已装</span>
    </div>`;
  });

  /*
   * 拆卸：**单独一组**，与可装列表分开（避免装配与拆卸混在一条列表里误触）。
   */
  const unmountRows = shownMine.map((id) => {
    const m = MODULES[id];
    if (!m) return '';
    const refund = Math.floor(m.cost / 2);
    const title = free ? '拆下来（上帝模式免费，不退金币、不消耗本回合）' : `拆下来，退 ${refund} 金；不消耗本回合`;
    const sub = free ? '免费拆下 · 不花回合' : `拆下退还 ${refund} 金 · 不花回合`;
    const price = free ? '免费' : `+${refund}`;
    return `<button class="recruit-btn" data-act="unmount" data-mod="${id}" ${canMountAct ? '' : 'disabled'}
      title="${escapeHtml(title)}">
      <span class="unit-chip ${u.owner.toLowerCase()}" style="width:26px;height:26px;font-size:var(--fs-sm)">拆</span>
      <span class="meta"><b>${SLOT_CHAR[m.slot] ?? '?'} · ${m.name}</b><span>${sub}</span></span>
      <span class="price">${price}</span>
    </button>`;
  });

  const hasItemTable = !!s.itemTable && Object.keys(s.itemTable).length > 0;
  const slotRank = (slot: string): number => {
    const idx = ARMOR_SLOT_ORDER.indexOf(slot as (typeof ARMOR_SLOT_ORDER)[number]);
    return idx === -1 ? 99 : idx;
  };
  const candidates = Object.values(MODULES)
    .filter((m) => activeSlot === 'all' || m.slot === activeSlot)
    .filter((m) => !mine.includes(m.id))
    .filter((m) => !hasItemTable || m.id in s.itemTable!)
    .filter((m) => fitsFrame(u, def, m))
    .sort((a, b) => slotRank(a.slot) - slotRank(b.slot) || a.cost - b.cost)
    .map((m) => {
      const chk = canMount(s, u, m.id, { free });
      const why = chk.ok ? '' : (chk.reason ?? '');
      return `<button class="recruit-btn" data-act="mount" data-mod="${m.id}" ${chk.ok && canMountAct ? '' : 'disabled'} title="${escapeHtml(why)}">
        <span class="unit-chip ${u.owner.toLowerCase()}" style="width:26px;height:26px;font-size:var(--fs-sm)">${SLOT_CHAR[m.slot] ?? '?'}</span>
        <span class="meta"><b>${m.name}</b><span>耗电 ${m.draw} · ${escapeHtml(moduleSpecText(m))}${
          why ? ` · <b style="color:#b4463c">${escapeHtml(why)}</b>` : ''
        }</span></span>
        <span class="price">${free ? '免费' : m.cost}</span>
      </button>`;
    });

  // ── 设备（P5）：每件一行「用」，整备臂那种要选人的再按友军各出一行 ──
  const chip = u.owner.toLowerCase();
  const devRow = (id: string, label: string, sub: string, price: string, act: string, target?: string): string => {
    const chk = canUseDevice(s, u, id);
    const why = chk.ok ? '' : (chk.reason ?? '');
    return `<button class="recruit-btn" data-act="${act}" data-mod="${id}"${target ? ` data-target="${target}"` : ''} ${
      chk.ok && canAct ? '' : 'disabled'
    } title="${escapeHtml(why)}">
      <span class="unit-chip ${chip}" style="width:26px;height:26px;font-size:var(--fs-sm)">用</span>
      <span class="meta"><b>${label}</b><span>${escapeHtml(why || sub)}</span></span>
      <span class="price">${price}</span>
    </button>`;
  };

  const deviceRows: string[] = [];
  for (const { id, m } of devicesOf(u)) {
    const left = chargesLeft(u, id);
    const cap = m.charges ?? 0;
    const head = `<div class="hint">${m.name} · 剩 ${left} / ${cap} 次</div>`;
    if (deviceTargetOf(m.device) === 'unit') {
      const allies = s.units.filter(
        (t) =>
          t.owner === u.owner &&
          t.id !== u.id &&
          t.hp > 0 &&
          Math.abs(t.x - u.x) + Math.abs(t.y - u.y) <= 1,
      );
      const rows = allies.map((t) =>
        devRow(id, `${m.name} → ${s.unitTypes[t.type]?.name ?? t.type}`, m.note ?? '', '使用', 'use-device', t.id),
      );
      deviceRows.push(head + (rows.length ? rows.join('') : `<div class="hint">身边没有可以整备的友军。</div>`));
      continue;
    }
    const hint =
      deviceTargetOf(m.device) === 'tile' ? '点了之后在地图上选落点（3 格内）' : (m.note ?? '');
    deviceRows.push(head + devRow(id, m.name, hint, '使用', 'use-device'));
  }

  // 整备：按缺口付费，占掉这座坞本回合的名额
  const rc = rechargeQuote(s, u);
  const rcChk = canRecharge(s, u);
  const showRecharge = !free || rc.devices > 0 || rc.hpGap > 0;
  const rechargeRow = showRecharge
    ? `<div class="recruit-list" style="margin-top:8px"><button class="recruit-btn" data-act="recharge" ${rcChk.ok && canAct ? '' : 'disabled'} title="${escapeHtml(
        rcChk.ok ? '' : (rcChk.reason ?? ''),
      )}">
    <span class="unit-chip ${chip}" style="width:26px;height:26px;font-size:var(--fs-sm)">补</span>
    <span class="meta"><b>整备</b><span>${escapeHtml(
      rcChk.ok ? `补满充能与额外生命（${rc.devices} 件设备 · 额外生命 +${rc.hpGap}）` : (rcChk.reason ?? ''),
    )}</span></span>
    <span class="price">${rcChk.ok ? rc.total : '—'}</span>
  </button></div>`
    : '';

  const introHint = free
    ? `<div class="hint armor-intro"><b>上帝模式直装</b>：先点上方插槽，再选下方模块；免费装拆、不限坞/电/金、不花回合。</div>`
    : `<div class="hint armor-intro">先点上方插槽再选装（耗电 ${unitDraw(s, u)} = 素体 ${def.draw ?? 0} + 模块 ${unitDraw(s, u) - (def.draw ?? 0)}）；贴近装配坞可装，装件消耗本回合，拆下退一半金。</div>`;

  /* 工作区小标题与空态提示 */
  const activeCap = activeSlot === 'all' ? totalCap : (caps[activeSlot] ?? 0);
  const activeUsed = activeSlot === 'all' ? totalUsed : (mountedBySlot[activeSlot]?.length ?? 0);
  const activeFull = activeCap > 0 && activeUsed >= activeCap;
  const stageTitle =
    activeSlot === 'all'
      ? `全部插槽`
      : `${SLOT_SHORT_NAME[activeSlot] ?? activeSlot}`;
  const stageStatus =
    activeSlot === 'all'
      ? `已装 ${totalUsed}/${totalCap}`
      : activeFull
        ? `已满 ${activeUsed}/${activeCap} · 可先拆下换装`
        : `已装 ${activeUsed}/${activeCap} · 还可装 ${activeCap - activeUsed} 件`;

  const mountedSection =
    installed.length > 0
      ? `<div class="recruit-list armor-installed-list">${installed.join('')}</div>`
      : activeSlot === 'all'
        ? `<div class="hint">还没装任何模块——素体只有撞击。</div>`
        : '';

  const unmountSection =
    unmountRows.length > 0
      ? `<div class="armor-subhead">${free ? '拆卸（免费）' : '拆卸（退还一半）'}</div>
         <div class="recruit-list armor-unmount-list">${unmountRows.join('')}</div>`
      : '';

  const candidateSection =
    candidates.length > 0
      ? `<div class="armor-subhead">${activeSlot === 'all' ? '可装模块' : `可选${SLOT_SHORT_NAME[activeSlot] ?? ''}（${candidates.length} 件）`}</div>
         <div class="recruit-list armor-cand-list">${candidates.join('')}</div>`
      : activeFull
        ? `<div class="hint armor-full-note">${activeSlot === 'all' ? '全部插槽已满，点下方「拆」卸下即可换装。' : '当前插槽已满，点上方「拆」卸下即可换装，或点上方其它插槽继续装配。'}</div>`
        : `<div class="hint">当前没有可装进此槽的模块。</div>`;

  /* 单槽聚焦模式把「已装 + 拆卸」置顶、紧跟本槽候选，换装零来回滚动；全部模式先列可装再列拆卸 */
  const stageBody =
    activeSlot === 'all'
      ? `${mountedSection}${candidateSection}${unmountSection}`
      : `${mountedSection}${unmountSection}${candidateSection}`;

  return `<div class="armor-head">
    <div class="armor-head-left">
      <span class="card-title">插槽装配</span>
      <span class="armor-cap-badge">${totalUsed}/${totalCap}</span>
      <span class="armor-mode-badge${free ? ' is-free' : ''}">${free ? '免费直装' : `耗电 ${unitDraw(s, u)}`}</span>
    </div>
    <button type="button" class="chip armor-all-btn${activeSlot === 'all' ? ' active' : ''}" data-act="armor-slot" data-slot="all" aria-pressed="${activeSlot === 'all'}">全部</button>
  </div>
  ${introHint}
  <div class="armor-slot-grid" role="group" aria-label="选择装甲插槽">${slotCards}</div>
  <div class="armor-slot-stage">
    <div class="armor-stage-head">
      <b>${escapeHtml(stageTitle)}</b>
      <span class="hint">${escapeHtml(stageStatus)}</span>
    </div>
    ${stageBody}
  </div>
  ${
    deviceRows.length > 0
      ? `<div class="card-title" style="margin-top:12px">外加装备（主动）</div>${deviceRows.join('')}`
      : ''
  }
  ${rechargeRow}`;
}
