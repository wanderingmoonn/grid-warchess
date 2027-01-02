/**
 * 开始界面。
 *
 * 以前这里只有一页"新对局设置"，所有东西往下摞：规则、时代、兵种、扩展……
 * 再加上后来的固定地图，一条长卷里既装"这一局怎么打"，也装"这局打哪张图"，
 * 两件事混在一起。现在拆成左侧两页：
 *
 *   · 战役——一局怎么打（对手、时代、尺寸、兵种、扩展）；
 *   · 地图——在哪张图上打（内置图、玩家上传的图、上传入口）。
 *
 * 地图那一页是**选**和**传**放在一起的：玩家在这里挑图，作者也在这里交图，
 * 传完的那张立刻出现在同一个画廊里、并且自动被选中——不用再跑去别的面板。
 *
 * 面板只负责收集选择，真正的校验和构建交给 createMatch。
 */

import { aiLevelLabel } from '../core/ai-meta.ts';
import { openingObjective } from '../core/level-objective.ts';
import { loadRecordPref, saveRecordPref } from '../storage/record-detail.ts';
import { campaignRuleDetail, campaignRuleName, supportsCampaignV2 } from '../core/campaign-economy.ts';
import { isBetaChannel, isExpansionHidden } from '../core/channel.ts';
import { ERAS, UNIT_TYPES, eraDef, isPseudoUnit } from '../core/config.ts';
import { allAvailableUnits } from './unit-editor.ts';
import { syncBgmScene } from './bgm.ts';
import { expansionUnitsFor } from '../core/setup.ts';
import { buildListOf } from '../core/build-list.ts';
import { unitStatLine } from '../core/info.ts';
import {
  EXPANSIONS,
  availableExpansions,
  conflictIdsOf,
  conflictsWith,
  eraCeilingFor,
  expansionById,
  expansionNameOf,
  subRuleOwnerOf,
  subRulesOf,
  lockedEraPacks,
} from '../core/expansions.ts';
import { MAP_STYLES, MAP_SYMMETRIES, mapStylesFor, twoCityMinSize } from '../core/mapgen.ts';
import { uiMotionAllowed } from './theme.ts';
import { draftAlwaysAllowed } from '../core/draft.ts';
import {
  MAP_MAX_BYTES,
  MAP_MAX_SIZE,
  MAP_MIN_SIZE,
  TERRAIN_LEGEND,
  allFixedMaps,
  fixedMapById,
  parseMapFile,
  registerUserMaps,
  type FixedMap,
} from '../core/fixed-maps.ts';
import { cachedMaps, listSharedMaps, uploadSharedMap } from '../net/maps.ts';
import {
  allLevels,
  applyLevelToConfig,
  flattenDo,
  goalText,
  levelById,
  demoLevels,
  sideLevels,
  type LevelDef,
} from '../core/level.ts';
import { viewChapter, titleOfNode, nodeOfLevel, nodeState, type Chapter, type ChapterNode, type NodeState } from '../core/chapter.ts';
import {
  MAX_LEVEL_CHALLENGES,
  activeChallengesOfConfig,
  challengeOpeningGold,
  challengePlayerLimits,
  challengeModifierTags,
  resolveLevelChallenges,
  supportsLevelChallenges,
} from '../core/level-challenges.ts';
import {
  clearChapter,
  clearedSet,
  earnedStarsOf,
  readProgress,
  starCountOf,
  starGradesOf,
  STAR_GRADE_RANK,
  writeProgress,
  type StarGrade,
} from '../storage/chapter-progress.ts';
import { CHAPTERS } from '../levels/chapters.ts';
import { clearedLevelIds } from '../core/chapter.ts';
import { subRuleManualLocked } from '../core/manual-lock.ts';
import { cloneAsUserLevel, deleteUserLevel, isUserLevelId, userLevelList } from '../core/userLevels.ts';
import { cachedCloudLevels, listSharedLevels } from '../net/levels.ts';
import { toast } from './toast.ts';
import { openLevelEditor } from './level-editor.ts';
import { openModeGuide } from './mode-guide.ts';
import { createMusouPreview } from './musou-preview.ts';
import { musouDefenseInfo } from './level-goal-line.ts';
import { openLevelManager } from './level-manager.ts';
import { mapThumbSvg } from './map-thumb.ts';
import { uiIcon } from './icons.ts';
import {
  BOARD_SIZES,
  DEFAULT_CONFIG,
  DEFAULT_PLAYER_NAMES,
  configuredAiSeats,
  MAX_BOARD_SIZE,
  MIN_BOARD_SIZE,
  clampBoardSize,
  randomSeed,
  startGoldFor,
} from '../core/setup.ts';
import { PLAYER_ORDER, type MatchConfig, type PlayerId, type SeatCount, type UnitTypeDef } from '../core/types.ts';

export interface SetupResult {
  config: MatchConfig;
  seed: number;
}

/**
 * 起始时代对应的标准棋盘尺寸。
 *
 * 这是"标准对局"的默认组合：青铜配小图打快棋，火器之后配大图拉开战线。
 * 玩家当然可以手动改尺寸——这里只是把默认值调成匹配的。
 */
export function DEFAULT_SIZE_FOR_ERA(era: number): number {
  if (era <= 1) return 12;
  if (era === 2) return 16;
  return 20;
}

/**
 * 上次点「开始对局」时停在哪一栏（2026-12-06）。
 *
 * ── 为什么要记它 ────────────────────────────────────────────────
 *
 * 玩家的抱怨："上次打开的是关卡栏，下次进来还是先跳到战役栏。"
 * 这三栏用途差别很大——来打关的人每次都从关卡栏开始，来自己配一局的人
 * 每次都从战役栏开始。固定停在战役页，等于其中一半人每次都要多点一下。
 *
 * ── 只记"开局"那一次，不是"点了页签就记" ─────────────────────────
 *
 * 玩家在面板里来回翻着看（关卡 → 战役 → 关卡）然后点了取消，
 * 那不是他的习惯，只是这一次的路径。记它会让下次的落点变得莫名其妙。
 * 所以**只有真的开了局才写**，在 `close({...})` 那两处。
 *
 * ── 存的是 `window.localStorage`，不是裸的 `localStorage`（踩过） ──
 *
 * 这个模块也会被打进界面冒烟测试（跑在 jsdom 里）。**jsdom 里两个是两份不同的存储**：
 * 直接写 `localStorage` 会写到 Node 那边去，然后读回来——同一份代码自己读自己，
 * 看着完全正常；可玩家那一侧、以及测试那一侧，读到的是各自窗口里那份。
 * 2026-12-06 第一次写就成了这样：存进去了、读不出来，面板永远停战役页。
 *
 * 所以读写都从这里进。判据是 `typeof localStorage !== 'undefined'`：
 * 浏览器和 jsdom 都满足，被判成"没有存储"的环境（比如纯 Node 里被 import）
 * 就退回默认，不抛错。
 */
const LAST_TAB_KEY = 'warchess.setup.last-tab:v1';
type SetupTab = 'battle' | 'levels' | 'expedition' | 'editor';

function tabStorage(): Storage | undefined {
  return typeof localStorage !== 'undefined' ? localStorage : undefined;
}

function loadLastTab(): SetupTab | undefined {
  try {
    const raw = tabStorage()?.getItem(LAST_TAB_KEY);
    return raw === 'levels' || raw === 'battle' || raw === 'expedition' || raw === 'editor' ? raw : undefined;
  } catch {
    /* 隐私模式读不到：退回默认的战役页 */
    return undefined;
  }
}

function saveLastTab(tab: SetupTab): void {
  try {
    tabStorage()?.setItem(LAST_TAB_KEY, tab);
  } catch {
    /* 写不进去就每次都停战役页，不影响能玩 */
  }
}

/**
 * 自由对局（战役页）自己那份扩展选择——**记在本机**，和关卡 / 远征互不相干。
 *
 * 2026-12-27：扩展配置不再是全局一份。战役页勾了什么，下次开自由对局还是那一份；
 * 选关卡时扩展由关卡自己起算（`applyLevelToConfig`），两者不互相带走。
 */
const FREE_PACKS_KEY = 'warchess.setup.free-packs:v1';

function loadFreePacks(): string[] | undefined {
  try {
    const raw = tabStorage()?.getItem(FREE_PACKS_KEY);
    if (!raw) return undefined;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return undefined;
    return parsed.filter((x): x is string => typeof x === 'string');
  } catch {
    return undefined;
  }
}

function saveFreePacks(ids: readonly string[]): void {
  try {
    tabStorage()?.setItem(FREE_PACKS_KEY, JSON.stringify([...ids]));
  } catch {
    /* 写不进去就不记，不影响能玩 */
  }
}

/**
 * 关卡栏里被收起来的那几章（2026-12-06）。
 *
 * 存的是**章 id 数组**，不是 `{章: 展开?}`。理由：
 *   · 以后加新章，"没在名单里"就默认展开——玩家不会因为一份老记录里没它，
 *     而看不到刚做完的那一章；
 *   · 名单天然只有几项，写坏了也只是"多展开一章"，不丢内容。
 *
 * 读不懂就当一条也没收（全部展开），和上面两个偏好一个态度：宁可回到默认，
 * 不因为一份坏数据让关卡页打不开。
 */
/**
 * 关卡栏上次滚到哪（2026-12-08，用户报的）。
 *
 * 用户原话：「路线图不会记忆上次进来的位置，导致我每次都要滑到底。」
 *
 * ── 和上面 `LAST_TAB_KEY` 的区别 ────────────────────────────────
 *
 * `LAST_TAB_KEY` 记的是"停在哪一栏"（战役/关卡/编辑）。
 * 这里记的是**进了关卡栏之后，竖向滚到第几像素** ——
 * 关卡越加越多，一条主线拉得老长，每次重新打开都从头滑到底。
 *
 * ── 为什么不复用面板里那套 `prevScrollTop` ────────────────────────
 *
 * 那个只在**同一次打开**里有效：面板是整块 `innerHTML` 换掉的，
 * 所以能在重绘前记、重绘后搬回去。可关掉面板再打开是**另一个实例**，
 * 内存里什么都没有 —— 必须落到 localStorage 上。
 *
 * ── 只存纵向 ─────────────────────────────────────────────────────
 *
 * 横向（`.chapter-scroll` 的 `scrollLeft`）由上面那套当场恢复，
 * 而且章节路线图本来就是"从左往右一关一关走"，回到最左边是对的。
 * 竖向才是"每次都要滑到底"的那个。
 */
const LEVELS_SCROLL_KEY = 'warchess.setup.levels-scroll:v1';

/**
 * 关卡路线图的**横向**滚动位置（2026-12-08，用户第二次报）。
 *
 * 用户原话：「我说路线图记住位置是指左右滑动条，不是外面那个大的滑动条，
 * 虽然外面也需要记忆就是了，但是现在里面依旧没有记忆。」
 *
 * ── 为什么上一次没修到 ──────────────────────────────────────────
 *
 * 我以为"滑到底"是竖向的（关卡越加越多，一条主线拉得老长），
 * 于是加了 `LEVELS_SCROLL_KEY` 管 `.modal-body` 的 `scrollTop`。
 * **但用户说的是 `.chapter-scroll` 的左右条** —— 那才是"路线图"本身，
 * 一条主线横着排开十几关，每次重开都拨回第 1 关。
 *
 * 那个位置在面板里其实**有恢复逻辑**（`chapterScroll`），
 * 但和 `prevScrollTop` 一样：只活在**同一次打开**的内存里。
 * 关掉面板再打开是另一个实例，读出来是 0 —— 所以"里面依旧没有记忆"。
 *
 * ── 存法 ───────────────────────────────────────────────────────
 *
 * 按 CHAPTERS 的顺序存。收起一章仍留着它的位置，避免别的章接管那条滚动条。
 * 存成 JSON 数组，读坏了就当空（全部回到最左），不因为一份数据打不开关卡页。
 */
const USER_PRESETS_KEY = 'warchess.setup.user-presets:v1';
type BattlePreset = Pick<UserSavedPreset, 'id' | 'name' | 'startEra' | 'size' | 'aiOpponent' | 'aiLevel'> & {
  decision: string;
  packs?: string[];
  detail?: string;
};

const LEARN: BattlePreset = {
  id: 'learn', name: '入门人机', decision: '先出兵还是先升级？',
  startEra: 1, size: 12, aiLevel: 'basic', aiOpponent: true,
};
const BATTLE_PRESETS: BattlePreset[] = [
  LEARN,
  { id: 'standard', name: '标准人机', decision: '抢造火器还是分兵守城？',
    startEra: 2, size: 16, aiLevel: 'tactic', aiOpponent: true },
  { id: 'hotseat', name: '本地双人', decision: '同屏轮流，争夺敌城',
    startEra: 1, size: 12, aiLevel: 'advanced', aiOpponent: false },
  { id: 'elevation', name: '高差战略', decision: '抢占高地，封住来路',
    startEra: 2, size: 16, aiLevel: 'advanced', aiOpponent: true, detail: '地形高差' },
  { id: 'sea-air', name: '海空争霸', decision: '海军封航线，掩护登陆',
    startEra: 4, size: 18, aiLevel: 'advanced', aiOpponent: true,
    packs: ['naval', 'air', 'era-arms'], detail: '海军、空军、时代军备' },
  { id: 'steel-tide', name: '钢铁洪流', decision: '坦克突进还是空袭后方？',
    startEra: 5, size: 18, aiLevel: 'advanced', aiOpponent: true,
    packs: ['pack-contemporary', 'era-arms', 'air'], detail: '信息化、军备、空军' },
  { id: 'xianxia', name: '修真奇想', decision: '潜心修炼还是趁早进攻？',
    startEra: 1, size: 16, aiLevel: 'tactic', aiOpponent: true,
    packs: ['cultivation', 'fantasy'], detail: '修真、奇想' },
  { id: 'space-frontier', name: '群星纪元', decision: '守住地球还是抢先登月？',
    startEra: 6, size: 16, aiLevel: 'advanced', aiOpponent: true,
    packs: ['pack-contemporary', 'space-age'], detail: '太空时代' },
];

interface UserSavedPreset {
  id: string;
  name: string;
  startEra: number;
  size: number;
  aiOpponent: boolean;
  aiLevel: 'basic' | 'tactic' | 'advanced';
  expansionIds: string[];
}
function loadUserPresets(): UserSavedPreset[] {
  try {
    const raw = localStorage.getItem(USER_PRESETS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as UserSavedPreset[]).slice(0, 6) : [];
  } catch {
    return [];
  }
}
function saveUserPresets(list: UserSavedPreset[]): void {
  try {
    localStorage.setItem(USER_PRESETS_KEY, JSON.stringify(list.slice(0, 6)));
  } catch {
    // 隐私模式忽略
  }
}

const CHAPTER_SCROLL_KEY = 'warchess.setup.chapter-scroll:v1';

export function loadChapterScroll(): number[] {
  try {
    const raw = tabStorage()?.getItem(CHAPTER_SCROLL_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.map((v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0));
  } catch {
    return [];
  }
}

export function saveChapterScroll(list: number[]): void {
  try {
    tabStorage()?.setItem(CHAPTER_SCROLL_KEY, JSON.stringify(list.map((v) => Math.max(0, Math.round(v)))));
  } catch {
    /* 写不进去就每次回到最左，不影响能玩 */
  }
}

function loadLevelsScroll(): number {
  try {
    const raw = tabStorage()?.getItem(LEVELS_SCROLL_KEY);
    const n = raw ? Number(raw) : NaN;
    return Number.isFinite(n) && n >= 0 ? n : 0;
  } catch {
    return 0;
  }
}

function saveLevelsScroll(top: number): void {
  try {
    tabStorage()?.setItem(LEVELS_SCROLL_KEY, String(Math.max(0, Math.round(top))));
  } catch {
    /* 写不进去就每次从头开始，不影响能玩 */
  }
}

const FOLDED_KEY = 'warchess.setup.folded-chapters:v1';

function loadFoldedChapters(): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  let raw: string | null | undefined;
  try {
    raw = tabStorage()?.getItem(FOLDED_KEY);
  } catch {
    return out;
  }
  if (!raw) return out;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return out;
  }
  if (!Array.isArray(parsed)) return out;
  for (const id of parsed) {
    if (typeof id === 'string' && id) out[id] = false;
  }
  return out;
}

function saveFoldedChapters(folded: Record<string, boolean>): void {
  const shut = Object.keys(folded).filter((id) => folded[id] === false);
  try {
    tabStorage()?.setItem(FOLDED_KEY, JSON.stringify(shut));
  } catch {
    /* 存不了就这次有效，下次全展开 */
  }
}

/** 转义进 HTML 的东西：地图名来自玩家上传，不能直接插进 DOM */
function esc(raw: string): string {
  return raw.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/**
 * 关卡没固定、由玩家自己加的那些扩展。
 *
 * 入口那一行（"N 个额外扩展在生效"）和扩展配置页的勾选状态都看这一份。
 * `require` 是关卡强制的、`forbid` 是关卡禁掉的，都不算"玩家加的"，
 * 列进入口会让玩家以为那是自己选的。
 */
function extraPacksOf(cfg: MatchConfig): string[] {
  return cfg.expansionIds.filter(
    (id) =>
      !(cfg.level?.expansions?.require ?? []).includes(id) &&
      !(cfg.level?.expansions?.forbid ?? []).includes(id),
  );
}

function expandPrerequisites(ids: readonly string[], forbidden: readonly string[] = []): string[] {
  const selected = new Set(ids);
  for (const id of selected) {
    /* 2026-12-20 R2 / C 步：子条目 id（如 tactics 的 high-mobility）的前置看着它所属的包 */
    for (const need of expansionById(id)?.requires ?? subRuleOwnerOf(id)?.requires ?? []) {
      if (!forbidden.includes(need)) selected.add(need);
    }
  }
  return [...selected];
}

type SetupChoice = SetupResult | 'expedition' | 'expedition-entered' | null;

/**
 * @param initial 上一次的设置
 * @param seed    这一局的种子
 * @param opts    额外选项
 *   - `tab`：打开时停在哪一页。**不传就回到上次开局时那一栏**（2026-12-06），
 *     一次都没开过局才是 `'battle'`。「回路线图」传 `'levels'` 直接落到关卡页，
 *     这一次的落点优先于记忆，但**不覆盖**记忆（那是"这次从这个口进来"，
 *     不是玩家的习惯）。
 */
export function openSetupPanel(
  initial: MatchConfig,
  seed: number,
  opts: {
    tab?: 'battle' | 'levels' | 'expedition' | 'editor';
    recommendSolo?: boolean;
    /** 打开后滚到哪一章（关卡栏）。不传＝不滚 */
    chapter?: string;
    /** 已有战局时交回主界面续盘。取消与成功进入战场走不同的收尾。 */
    mountExpedition?: (
      host: HTMLElement, cancel: () => void, entered: () => void, configure: () => void,
    ) => (() => void) | 'resume' | 'unavailable' | void;
    mountExpeditionPacks?: (host: HTMLElement) => void;
  } = {},
): Promise<SetupChoice> {
  return new Promise((resolve) => {
    /* 自由对局的扩展选择记在本机（`FREE_PACKS_KEY`）：非关卡局时优先用它，
     * 关卡局的扩展由关卡自己起算（见 `applyLevelToConfig`），两者不互相带走。 */
    const rememberedFree = initial.level ? undefined : loadFreePacks();
    const config: MatchConfig = {
      size: initial.size,
      startEra: initial.startEra,
      aiOpponent: initial.aiOpponent,
      aiAlly: initial.aiAlly,
      aiSeats: initial.aiSeats?.slice(),
      aiLevel: initial.aiLevel === 'basic' ? 'basic' : initial.aiLevel === 'tactic' ? 'tactic' : 'advanced',
      // 内核跟着上一局走：连着跟测试 AI / 实验 AI 打几局是常态（换阵营再来一把）。
      // 缺省是手写引擎——老存档里没有这个字段，读出来就该是它。
      // `goal`（实验 AI v3）也要带过来：以前只认 `net`，选过 v3 再开面板
      // 就会静默退回手写引擎，玩家以为"点了没生效"。
      aiBrain:
        initial.aiBrain === 'net'
          ? 'net'
          : initial.aiBrain === 'goal'
            ? 'goal'
            : 'script',
      // 人数跟着上一局走：连着开三人局是常态
      playerCount: initial.playerCount ?? 2,
      // 双城市开局跟着上一局走（和"人数"一样，是这一局的设定）
      twoCities: initial.twoCities === true,
      // 时代路线跟着上一局走（面板暂时不提供选择器，留给扩展/调试指定）
      ...(initial.eraRoute ? { eraRoute: initial.eraRoute } : {}),
      // 先手方跟着上一局走：想连打几局都是自己后手，只选一次就够
      firstSide: initial.firstSide === 'B' || initial.firstSide === 'random' ? initial.firstSide : 'A',
      mapStyle: initial.mapStyle ?? 'random',
      mapSymmetry: initial.mapSymmetry ?? 'fair',
      // 固定地图跟着上一局走：同一张图连着打几局是常态（复盘 / 换阵营再来一把）
      fixedMap: initial.fixedMap,
      // 关卡也跟着上一局走。**这一行漏了，选关卡就会在"开一次面板"之后静默消失**——
      // 这个对象是逐个字段抄的，和 createMatch 里那份是同一个坑。
      level: initial.level,
      expansionIds: expandPrerequisites(rememberedFree ?? initial.expansionIds, initial.level?.expansions?.forbid),
      enabledUnits: [...initial.enabledUnits],
      // 关掉的兵种是"上一局的选择"的一部分：不抄过来的话，每次开新局
      // 兵种池都会回到"扩展兵全开"的默认状态，那个开关等于一次性的。
      disabledUnits: [...(initial.disabledUnits ?? [])],
      commanderMode: initial.commanderMode === true,
      godMode: initial.godMode === true,
      draftMode: initial.draftMode === true,
      ...(initial.campaignV2 && supportsCampaignV2(initial) ? { campaignV2: true } : {}),
      // 两档选卡时限：不传就是规则层那对默认值（禁用 25s / 选人 30s）
      draftBanMs: initial.draftBanMs,
      draftPickMs: initial.draftPickMs,
      // 这里也是逐个字段抄的：漏一个，界面上那个开关就等于永远关着。
      // 优先用本机偏好（"只勾一次"），其次沿用上一局的选择，最后才是关。
      /*
       * 默认**开**（2026-11-11 用户拍板改的）。
       *
       * 原来是默认关，理由是"不勾就不记，也不多交东西"。那条立场本身没错，
       * 代价是数据：65 局里只有 19 局带动作序列，剩下 46 局事后想复盘都没有素材。
       *
       * 改默认开之后，边界仍然清楚：
       *   · **记录**默认开——它只发生在这台机器上，不替玩家做任何对外动作；
       *   · **发送**仍然要玩家在结算卡上点一下，这一层没动；
       *   · 取消勾选会记住（loadRecordPref），下次还是关的。
       * 换句话说：默认帮你把素材留着，但决定权还在你手里。
       */
      recordDetail: loadRecordPref() ?? true,
    };

    // 上一次存下来的勾选里可能带着伪单位（攻城结算用的「城市」壳）或者本版
    // 已经不认识的 id——它们是"存档能起来"和"清单一格不多"的分界线。
    const availableCatalog = allAvailableUnits();
    config.enabledUnits = Array.from(
      new Set(config.enabledUnits.filter((id) => availableCatalog[id] && !isPseudoUnit(id))),
    );
    // 全都洗没了就保底给一个真兵种：空名单会让开局面板一格都没有
    if (config.enabledUnits.length === 0) {
      const firstValid = Object.values(availableCatalog).find((u) => !isPseudoUnit(u.id));
      if (firstValid) config.enabledUnits.push(firstValid.id);
    }

    let currentSeed = seed;

    /**
     * 换地图之后把人数收回到这张图支持的档位。
     *
     * 5/6 席要求地图写了 `cities.E` / `cities.F`；选回一张只有 A/B 城位的图，
     * 留在 6 人的结果是开局时报"没有城位"——不如当场退回 4 人。
     * 关卡自己定人数，不进这条。
     */
    const clampSeatsToMap = (): void => {
      if (config.level) return;
      /*
       * 5/6 家随机图现在也支持（`generateMultiLayout` 收下了 5/6）——固定图没有
       * 第 5/6 席的城位也走随机图，所以这里**不再把人数收回 4**。
       */
      if ((config.playerCount ?? 2) > 6) config.playerCount = 6 as SeatCount;
    };

    // 上一次的选择（存下来的 config）可能带着"第六时代"，而这一次的扩展勾选
    // 里没有「现代战争」——先夹一次，否则面板上五颗时代按钮没有一个高亮，
    // 玩家看不出自己到底会从哪一级开局。
    const ceilingAtOpen = eraCeilingFor(config.expansionIds);
    if (config.startEra > ceilingAtOpen) config.startEra = ceilingAtOpen;

    const mask = document.createElement('div');
    mask.className = 'modal-mask';
    mask.dataset.bgmOverlay = 'setup';

    const onBetaProgressChanged = () => {
      if (!alive) return;
      if (tab === 'expedition' && unmountExpedition) return;
      paint();
    };
    window.addEventListener('warchess:beta-progress-changed', onBetaProgressChanged);

    const close = (result: SetupChoice) => {
      /*
       * 记住"从哪一栏开出来的"（2026-12-06）。
       *
       * 放在这里而不是点点页签就记：只有真的开了局，这一次的落点才算
       * 玩家的习惯。翻着看两下又点了取消，不该改变下次进来停在哪。
       */
      if (result && typeof result !== 'string') saveLastTab(tab);
      alive = false;
      window.removeEventListener('warchess:beta-progress-changed', onBetaProgressChanged);
      unmountExpedition?.();
      unmountExpedition = null;
      mask.remove();
      resolve(result);
    };

    // 关卡能指定席位、先手、尺寸等。离开时恢复本次开局面板中的战役选择，扩展仍然共用。
    const battleSettings = (c: MatchConfig) => ({
      aiSeats: c.aiSeats?.slice(), aiOpponent: c.aiOpponent, aiAlly: c.aiAlly,
      playerCount: c.playerCount, firstSide: c.firstSide, twoCities: c.twoCities, size: c.size,
      startEra: c.startEra, fixedMap: c.fixedMap, godMode: c.godMode, draftMode: c.draftMode, commanderMode: c.commanderMode,
    });
    let beforeLevel = battleSettings(initial.level ? DEFAULT_CONFIG : config);
    const selectLevel = (level: LevelDef | null): void => {
      if (!config.level && level) beforeLevel = battleSettings(config);
      const base = config.level ? { ...config, ...beforeLevel } : config;
      Object.assign(config, applyLevelToConfig(base, level));
      if (!level) config.startEra = Math.min(config.startEra, eraCeilingFor(config.expansionIds));
    };
    /**
     * 编辑器的「试玩」：把这一份关卡挂上去、直接开局。
     *
     * 和点「开始对局」走同一条收尾（补前置扩展、按注册顺序排、带上当前种子）——
     * 两条路各写一份的话，迟早出现"试玩进去的扩展和正常开局不一样"。
     */
    const startWithLevel = (level: LevelDef): void => {
      selectLevel(level);
      const ids = new Set(expandPrerequisites(config.expansionIds, config.level?.expansions?.forbid));
      /* 2026-12-24：包 id 和子条目 id 各是各的——包本体在就写包 id，子条目写出来才写它的 id */
      const ordered = EXPANSIONS.flatMap((e) => [
        ...(ids.has(e.id) ? [e.id] : []),
        ...(e.subRules ?? []).filter((r) => ids.has(r.id)).map((r) => r.id),
      ]);
      close({ config: { ...config, expansionIds: ordered }, seed: currentSeed });
    };

    /*
     * ── 兵种池：一张"这一局能造什么"的全表 ──
     *
     * 名单有三路来源，合成一张表：
     *   1. 本体兵种（UNIT_TYPES）——「勾选」由 enabledUnits 记，默认只开一部分；
     *   2. 自定义兵种（本机编辑器里捏的）——默认就在池子里；
     *   3. 已开扩展带来的兵种——同样默认就在池子里（勾了海军就该有那十几条船）。
     *
     * 后两路是"默认开"，所以它们的关闭状态必须另外记一笔（disabledUnits），
     * 不能只靠"不在 enabledUnits 里"表达——那会把"玩家关掉了它"和
     * "这一版还不认识这个 id"混成一件事，老存档读进来整支舰队都会消失。
     *
     * 这张表按扩展勾选缓存一份：面板一重绘就要用，两百多个兵种现算两遍不值得。
     */
    interface UnitPoolView {
      key: string;
      catalog: Record<string, UnitTypeDef>;
      /** 默认就在池子里的那些（自定义 + 扩展兵） */
      extras: Set<string>;
      /** id → 出处（扩展名 / 自定义），写进 chip 的 title */
      source: Map<string, string>;
    }
    let poolView: UnitPoolView | null = null;

    const unitPool = (): UnitPoolView => {
      const key = config.expansionIds.join('|');
      if (poolView && poolView.key === key) return poolView;
      const base = allAvailableUnits();
      const fromPacks = expansionUnitsFor(config.expansionIds);
      const catalog: Record<string, UnitTypeDef> = { ...base, ...fromPacks };
      const extras = new Set(Object.keys(catalog).filter((id) => !UNIT_TYPES[id]));
      const source = new Map<string, string>();
      for (const e of EXPANSIONS) {
        for (const u of e.units ?? []) if (fromPacks[u.id]) source.set(u.id, e.name);
      }
      for (const id of Object.keys(base)) if (!UNIT_TYPES[id]) source.set(id, '自定义');
      poolView = { key, catalog, extras, source };
      return poolView;
    };

    /** 这个兵种这一局开着吗。默认进场的那些看 disabledUnits，本体兵种看 enabledUnits */
    const isUnitOn = (id: string): boolean => {
      const { extras } = unitPool();
      return extras.has(id)
        ? !(config.disabledUnits ?? []).includes(id)
        : config.enabledUnits.includes(id);
    };

    /** 开着的兵种总数（伪单位不算：那是攻城结算的壳） */
    const onUnitCount = (): number =>
      Object.keys(unitPool().catalog).filter((id) => !isPseudoUnit(id) && isUnitOn(id)).length;

    const setUnitOn = (id: string, on: boolean): void => {
      const { extras } = unitPool();
      const isExtra = extras.has(id);
      // 先把两张表里的记录都擦掉，下面只负责"在需要的地方补一笔"——
      // 两条记录同时存在时，isUnitOn 读哪个都说不清。
      config.enabledUnits = config.enabledUnits.filter((x) => x !== id);
      config.disabledUnits = (config.disabledUnits ?? []).filter((x) => x !== id);
      if (on) {
        // 默认进场的那些，开回来＝把那笔"关掉"的记录擦掉就够了，
        // 不必再塞进 enabledUnits：塞进去会在换扩展之后留下一串孤儿 id。
        if (!isExtra) config.enabledUnits.push(id);
      } else if (isExtra) {
        config.disabledUnits.push(id);
      }
    };

    /** 弹层开着的时候，两处"已选 N"要跟着就地更新，不用整块重绘 */
    const paintPoolCount = (): void => {
      const n = String(onUnitCount());
      mask.querySelectorAll<HTMLElement>('[data-pool-count]').forEach((el) => {
        el.textContent = n;
      });
    };

    /*
     * 兵种池弹层开没开。
     *
     * 以前这一大块是直接铺在战役页最下面的：两百多个 chip 把整页撑成一长卷，
     * 想改一下"要不要带船"得先滚过时代、尺寸、扩展。收进一层弹层之后，
     * 战役页只剩一行摘要，而全表照旧在——只是要按一下才出来。
     */
    let poolOpen = false;
    /**
     * 「选地图」小窗口是否打开（2026-11-17）。
     *
     * 地图不再占一栏——只有自由对局才会选图，单开一页等于让所有人每次开局
     * 都从它旁边经过。现在它是战役页「在哪张图上打」那一行点出来的弹层。
     */
    let mapPickOpen = false;
    /**
     * 「任务简报」小窗口是否打开（2026-11-17）。
     *
     * 简报以前是侧栏里的一页：选了关，导航上那一项就从「战役」改名成「简报」，
     * 战役页整个被顶掉。玩家点错一关就再也找不到"人数 / 时代"，而且他也可以
     * 一次都不看简报直接开打。现在它是个弹窗：底部「确定」打开，看要求、挑扩展，
     * 窗口右下角才是「开始对局」。
     */
    let briefOpen = false;
    const previewMusou = createMusouPreview();
    /* 共用「扩展配置」弹层：战役 / 关卡简报 / 远征营地 都从这里开，弹层只改各自那份数据。 */
    let packOpen = false;
    /** 远征页营地挂载期间，弹层开/关要强制整页重绘（否则重绘被早退跳过、弹层卡着不走） */
    let packDirty = false;
    /** 扩展弹层内当前题材筛选（'all' = 全部） */
    let packCat = 'all';
    const requiredPacks = () => expandPrerequisites(config.level?.expansions?.require ?? []);

    /** 把一颗按钮翻译回选择器，重绘之后靠它把键盘焦点还给同一个按钮 */
    const selectorFor = (el: HTMLElement): string | null => {
      const d = el.dataset;
      if (d.preset) return `[data-preset="${d.preset}"]`;
      if (d.tab) return `[data-tab="${d.tab}"]`;
      if (d.players) return `[data-players="${d.players}"]`;
      if (d.twoCities) return '[data-two-cities]';
      if (d.first) return `[data-first="${d.first}"]`;
      if (d.unit) return `[data-unit="${d.unit}"]`;
      if (d.era) return `[data-era="${d.era}"]`;
      if (d.size) return `[data-size="${d.size}"]`;
      if (d.mapstyle) return `[data-mapstyle="${d.mapstyle}"]`;
      if (d.exp) return `[data-exp="${d.exp}"]`;
      if (d.symmetry) return `[data-symmetry="${d.symmetry}"]`;
      if (d.ailevel) return `[data-ailevel="${d.ailevel}"]`;
      if (d.ai !== undefined) return `[data-ai="${d.ai}"]`;
      if (d.challengeId) return `[data-challenge-id="${d.challengeId}"]`;
      if (d.act) return `[data-act="${d.act}"]`;
      return null;
    };

    /**
     * 左侧导航切换关卡、战役、远征、扩展配置和编辑器。
     *
     * 落点优先级：调用方指定的 `opts.tab` > 上次开局时那一栏 > 战役页。
     * 关卡的落点最后那个兜底是给"啥都没记过"的新玩家的——他要的第一件事
     * 是打一局，战役页上「开始对局」那颗最显眼。
     *
     * 关卡单独一页，而不是塞在战役页顶上：它会一直长（每加一张关卡就多一张卡），
     * 和"人数 / 对手 / 时代"这些一屏就放得下的开关不是一类东西。
     */
    const previousTab = loadLastTab();
    let tab: SetupTab = opts.tab ?? previousTab ?? 'battle';
    if ((tab as string) === 'expansions') tab = 'battle';
    // 开面板不等于选中上局那关。定向选课和战役页都不能沿用之前的关卡。
    if (tab === 'battle' || opts.chapter === 'tutorial' || (tab === 'levels' && !nodeOfLevel(CHAPTERS, config.level?.id))) {
      selectLevel(null);
    }
    let advancedOpen = false;
    let appliedPreset: { id: string; settings: string } | undefined;
    /*
     * 「重打这一章」的二次确认状态（2026-12-05 步 6）。
     * 上一次点了哪个关卡节点、什么时候（双击判定用，见下面的 levelBtn 分支）。
     *
     * 不用 `event.detail`：那需要两次点击落在**同一个 DOM 元素**上，
     * 而我们第一次点完就重绘了整块面板。
     */
    let lastNodeClick: { id: string; at: number } = { id: '', at: 0 };
    let resetArmedId: string | null = null;
    let resetArmedAt = 0;
    const RESET_ARM_MS = 4000;
    const presetSettings = () => JSON.stringify({ ...config, recordDetail: undefined });
    // 快捷预设调整棋盘和对手，保留当前的规则选择和本机记录偏好。
    const applyBattlePreset = (p: Pick<MatchConfig, 'startEra' | 'size' | 'aiOpponent' | 'aiLevel' | 'expansionIds'>) => {
      const { recordDetail, campaignV2 } = config;
      for (const key of Object.keys(config)) Reflect.deleteProperty(config, key);
      Object.assign(config, DEFAULT_CONFIG, p, {
        enabledUnits: [...DEFAULT_CONFIG.enabledUnits],
        expansionIds: [...new Set(p.expansionIds)],
        disabledUnits: [], playerCount: 2, aiAlly: false, aiBrain: 'script', firstSide: 'A',
        recordDetail, ...(campaignV2 ? { campaignV2: true } : {}),
      });
    };
    /**
     * 关卡栏里各章是否展开（2026-12-05 起按章分）。
     *
     * 以前是固定的 `{ main, side }` 两组；现在章是按数据来的（`CHAPTERS`），
     * 所以用 `Record<string, boolean>`，key 是章 id。没写过的章默认展开。
     *
     * 为什么放在这里而不是用原生 `<details>`：面板每次点一下都会整块重绘，
     * `<details>` 的展开状态在重绘时会被重置（玩家点一张关，分组就自己收起来）。
     * 所以状态得和 `tab` 一样活在这个渲染闭包里。
     *
     * **2026-12-06 起跨次打开也记住**：关掉面板、下次再开，还是同样的展开状态。
     * 和页签落点（`LAST_TAB_KEY`）不同，这个**点了就存**——折叠本身没有副作用，
     * 玩家把它收起来就是在表达"这一章我现在不想看"，不存在"翻着看看"的误记问题。
     * 存的是"收起来的那几章"而不是"展开的那几章"：以后加新章，新章默认展开，
     * 不会因为老存档里没它而被当成收起。
     */
    const choosePreset = (p: BattlePreset) => {
      applyBattlePreset({ startEra: p.startEra, size: p.size, aiOpponent: p.aiOpponent, aiLevel: p.aiLevel,
        expansionIds: [...DEFAULT_CONFIG.expansionIds, ...(p.packs ?? [])] });
      appliedPreset = { id: p.id, settings: presetSettings() };
    };
    if (opts.recommendSolo && !config.level && (!previousTab || previousTab === 'levels') &&
        (tab === 'battle' || tab === 'levels') && !loadUserPresets().length) choosePreset(LEARN);
    const folded: Record<string, boolean> = loadFoldedChapters();
    // 从战报或教程入口返回时，先展开目标章，保留其他章的折叠偏好。
    if (opts.chapter) folded[opts.chapter] = true;
    const chapterScroll = loadChapterScroll();
    const chapterBoxes = () => CHAPTERS.map(({ id }) =>
      mask.querySelector<HTMLElement>(`[data-chapter="${id}"] .chapter-scroll`),
    );
    // 战报返回先看刚解锁的相邻关。章末留在已打完的节点，重置后回到第一关。
    const revealChapter = (id: string) => {
      mask.ownerDocument.defaultView?.requestAnimationFrame?.(() => {
        const section = mask.querySelector<HTMLElement>(`[data-chapter="${id}"]`);
        if (!section?.isConnected) return;
        const current = section.querySelector<HTMLElement>('.chapter-node.active');
        const next = current?.closest('.chapter-slot')?.nextElementSibling?.querySelector('.chapter-node.is-open');
        const target = next ?? current ?? section.querySelector('.chapter-node.is-open') ?? section;
        target.scrollIntoView?.({ block: 'center', inline: 'center' });
      });
    };
    const levelTitles = new Map(CHAPTERS.flatMap((chapter) =>
      chapter.nodes.map(({ levelId }) => [levelId, levelById(levelId)?.name ?? levelId] as const),
    ));
    const progressKeyOfLevel = (levelId: string): string =>
      nodeOfLevel(CHAPTERS, levelId)?.node.id ?? levelId;

    // 新开局会沿用上局的选关。旧版可自由进无双后几关，重置进度也可能让
    // 已选关重新上锁。只清面板里的失效选择，不动「继续对局」的存档。
    const checkSelection = (cleared: ReadonlySet<string>): boolean => {
      const hit = nodeOfLevel(CHAPTERS, config.level?.id);
      if (!hit) return true;
      if (nodeState(hit.chapter, hit.node, cleared) !== 'locked') return true;
      selectLevel(null);
      lastNodeClick = { id: '', at: 0 };
      briefOpen = false;
      packOpen = false;
      return false;
    };
    /**
     * 这套面板是不是已经自动拉过一次云端关卡（2026-11-16）。
     *
     * 打开就拉，但**每次打开只拉一次**：paint() 会被点任意一个开关触发，
     * 没有这个标记就会变成"点一下发一次请求"。
     */
    let cloudAutoTried = false;
    /** 换页的时候把滚动条拨回顶部：留在上一页的位置会让人以为页面没换 */
    let resetScroll = false;

    /** 待上传的地图文件（本地解析完、还没发出去） */
    let mapDraft: FixedMap | null = null;
    let mapNote = '';
    let mapBad = false;
    /** 扩展区的提示（"这两个包冲突" / "级联取消"） */
    let expNote = '';
    /** 这条提示是不是错误色（冲突/被禁 = true；「已连带取消」这种说明 = false） */
    let expNoteIsBad = false;

    /*
     * 固定地图：内置四张 + 云端地图库里别人上传的那些。
     *
     * 三件事按这个顺序发生，界面上不会闪：
     *   1. 同步登记**本机缓存**里上一次拉到的地图——断网也能立刻选；
     *   2. 异步拉云端，回来了再重绘一次（`alive` 保证关闭面板后不再碰 DOM）；
     *   3. 失败只写一行提示，不挡开局：地图拉不到，随机地形照样能打。
     */
    registerUserMaps(cachedMaps());
    let cloudNote = '';
    let alive = true;
    /** 远征搜掠页嵌进来之后拿到的卸载函数（换页时摘掉旧营地） */
    let unmountExpedition: (() => void) | null = null;

    /** 拉一次地图库。地图页上的「刷新」也走这里，所以单独拎出来 */
    const loadCloudMaps = (): void => {
      void listSharedMaps().then((res) => {
        if (!alive) return;
        if (res.maps.length > 0) registerUserMaps(res.maps);
        cloudNote = res.ok ? '' : (res.reason ?? '');
        paint();
      });
    };

    /**
     * 读一个地图文件：体积 → 解析 → 预览。
     *
     * 顺序不能换：先看体积，省得把一个 10MB 的文件整个读进内存再拒；
     * 解析失败就把错误留在原地（带行列号），不清空也不弹窗——
     * 玩家要的是"第 3 行第 4 列那个字符不认识"，不是"上传失败"。
     */
    const readMapFile = (file: File): void => {
      if (file.size > MAP_MAX_BYTES) {
        mapDraft = null;
        mapBad = true;
        mapNote = `文件太大（${Math.round(file.size / 1024)}KB，上限 ${MAP_MAX_BYTES / 1024}KB）`;
        paint();
        return;
      }
      void file.text().then((text) => {
        if (!alive) return;
        const parsed = parseMapFile(text);
        if (parsed.ok) {
          mapDraft = parsed.map;
          mapBad = false;
          mapNote = '';
        } else {
          mapDraft = null;
          mapBad = true;
          // 最多三条：再多就不是"提示"，是把整个错误日志糊在界面上
          mapNote = parsed.errors.slice(0, 3).join('；');
        }
        paint();
      });
    };

    /** 一张地图卡片：缩略图 + 名字 + 尺寸/来源 */
    const mapCard = (id: string, name: string, size: string, thumb: string, active: boolean, extra = '') =>
      `<button type="button" class="map-card ${active ? 'active' : ''}" data-map="${id}" title="${name}">
         <span class="map-card-thumb">${thumb}</span>
         <b>${name}</b>
         <i>${size}${extra}</i>
       </button>`;

    /**
     * 后台拉一次云端关卡。
     *
     * 为什么不等玩家点「刷新」：那个按钮藏在一行小字里，没看见就等于"别人的关卡
     * 永远是空的"。拉的是只读列表，失败也只是保持缓存，不会有副作用。
     * 拉到之后**只在数量变了才重画**——多数时候内容和缓存一致，白重画一次会打断
     * 正在输入的名字（重画=整块 innerHTML 换掉）。
     */
    const autoFetchCloudLevels = (): void => {
      if (cloudAutoTried) return;
      cloudAutoTried = true;
      const before = cachedCloudLevels().map((l) => l.id).join(',');
      void listSharedLevels()
        .then((r) => {
          if (!r.ok) return;
          const after = r.levels.map((l) => l.id).join(',');
          if (after !== before) paint();
        })
        .catch(() => {
          /* 断网 / 关卡库没开通：保持缓存，别打扰玩家 */
        });
    };

    /** 打开共用「扩展配置」弹层（战役/关卡简报/远征营地 同一个入口） */
    function openPacks() {
      packOpen = true;
      packDirty = true;
      packCat = 'all';
      expNote = '';
      expNoteIsBad = false;
      paint();
    }

    /** 级联关闭单个扩展包（含依赖它的包与同包子条目） */
    function closePackCascade(id: string): void {
      const lockedByLevel = [...requiredPacks(), ...(config.level?.expansions?.forbid ?? [])];
      if (lockedByLevel.includes(id)) return;
      const closed = new Set<string>([id]);
      let grew = true;
      while (grew) {
        grew = false;
        for (const pack of config.expansionIds) {
          if (closed.has(pack)) continue;
          const req = expansionById(pack)?.requires ?? [];
          if (!req.some((need) => closed.has(need))) continue;
          closed.add(pack);
          grew = true;
        }
      }
      const cascadedNames = [...closed]
        .filter((x) => x !== id)
        .map((x) => expansionById(x)?.name ?? x);
      expNote = cascadedNames.length > 0 ? `已连带取消依赖它的「${cascadedNames.join('、')}」。` : '';
      expNoteIsBad = false;
      const subsOfClosed = new Set([...closed].flatMap((cid) => subRulesOf(cid).map((r) => r.id)));
      config.expansionIds = config.expansionIds.filter((x) => !closed.has(x) && !subsOfClosed.has(x));
      const gone = new Set([...closed].flatMap((x) => (expansionById(x)?.units ?? []).map((u) => u.id)));
      if (gone.size > 0) {
        config.disabledUnits = (config.disabledUnits ?? []).filter((x) => !gone.has(x));
      }
      reconcileAfterPackChange();
      rememberFreePacks();
    }

    /** 扩展勾选变化后收尾：地图地貌 / 起手时代不能停在刚被关掉的选项上 */
    function reconcileAfterPackChange(): void {
      const available = mapStylesFor(config.expansionIds);
      if (!available.some((st) => st.id === (config.mapStyle ?? 'random'))) {
        config.mapStyle = 'random';
      }
      const ceilingNow = eraCeilingFor(config.expansionIds);
      if (config.startEra > ceilingNow) config.startEra = ceilingNow;
      poolView = null;
    }

    /** 自由对局的扩展选择要记住：非关卡局、且不在远征页时，把「实际勾选的」存下来 */
    function rememberFreePacks(): void {
      if (config.level || tab === 'expedition') return;
      saveFreePacks(config.expansionIds);
    }

    const paint = (enter = false) => {
      // 云地图、关卡等异步加载完成时，保留营地当前页签、勾选和输入内容。
      /* 远征页整块重绘会打断营地（挂载期间跳过）；但打开/关闭「扩展配置」弹层时要放行 */
      if (!alive || (tab === 'expedition' && unmountExpedition && !packDirty)) return;
      packDirty = false;
      syncBgmScene(tab === 'levels' ? 'briefing' : tab === 'expedition' ? 'expedition' : 'title');
      autoFetchCloudLevels();
      // 选关、章总分和困难简报共用同一份通关记录。
      const progress = readProgress(localStorage);
      const cleared = clearedSet(progress);
      checkSelection(cleared);
      advancedOpen = mask.querySelector<HTMLDetailsElement>('.start-advanced')?.open ?? advancedOpen;
      // 面板是整块 innerHTML 换掉的，重绘会把滚动位置和键盘焦点一起清零。
      // 点一个兵种就"弹回顶部"就是这么来的——所以先把两者记下来，画完再搬回去。
      const prevBody = mask.querySelector<HTMLElement>('.modal-body');
      // 换页时把滚动条拨回顶部：留在上一页的位置会让人以为"点错了、没反应"
      /*
       * ── 关卡页要多做一件事：从 localStorage 读上次的位置（2026-12-08）──
       *
       * `prevBody` 读的是**当前这个面板实例**的内存值。可"关掉面板 →
       * 打一局 → 再打开"是**另一个实例**，这里读出来是 0，
       * 玩家每次都得从最上面滑到底（用户原话）。
       *
       * 所以：**在关卡页、且不是刚换页**的时候，
       * 如果内存里没有（=0，也就是刚打开），就用存下来的那份。
       *
       * 只看关卡页（`tab === 'levels'`）：战役页的滚动位置和关卡页无关，
       * 拿关卡的位置去滚战役页，等于把人扔到一半的地方。
       */
      const prevScrollTop = resetScroll
        ? 0
        : (prevBody?.scrollTop ?? 0) || (tab === 'levels' ? loadLevelsScroll() : 0);
      const prevScrollLeft = resetScroll ? 0 : (prevBody?.scrollLeft ?? 0);
      // 兵种池弹层有自己的滚动区，而且它盖在上面——不单独记一份的话，
      // 在弹层里点「全选」这种会重绘的操作会把两百多个兵种弹回第一行。
      const prevPoolScroll = mask.querySelector<HTMLElement>('.pool-body')?.scrollTop ?? 0;
      const prevPickerScroll = mask.querySelector<HTMLElement>('.picker-body')?.scrollTop ?? 0;
      // 重绘前按固定章序记下当前位置。折叠的章没有滚动容器，沿用原值。
      // 点卡片会触发重绘，横向位置保持不变才能在原地双击打开简报。
      chapterBoxes().forEach((box, i) => {
        if (box) chapterScroll[i] = box.scrollLeft;
      });
      resetScroll = false;
      const prevFocusEl = document.activeElement;
      const prevFocus =
        prevFocusEl instanceof HTMLElement && mask.contains(prevFocusEl)
          ? selectorFor(prevFocusEl)
          : null;

      // 时代按钮跟着"这一局能升到第几级"走。
      //
      // 没勾「现代战争」时这里只有五格——第六时代在 ERAS 里，但基础规则升不上去
      // （见 config.ts 的 BASE_MAX_ERA）。多摆一格的结果是：玩家从第六时代开局，
      // 城里一件六代兵都造不出来，还得自己猜为什么。
      //
      // 天花板每次重绘现算，所以勾上/取消那个包，按钮会当场增减，不用重启面板。
      // 与建局器共用席位选择，关卡指定的空数组也要生效。
      const playerCount = config.playerCount ?? 2;
      const activeSeats = PLAYER_ORDER.slice(0, playerCount);
      const aiSeats = configuredAiSeats(config);
      const mySeat = activeSeats.find(p => !aiSeats.includes(p)) ?? 'A';
      const objective = openingObjective(config.level, mySeat);
      const seatLabel: Record<string, string> = DEFAULT_PLAYER_NAMES;
      const controls = config.level?.guide ? '你指挥红方，蓝方按教学步骤行动'
        : aiSeats.length ? `${aiSeats.map(p => seatLabel[p] ?? p).join('、')}由电脑操作`
        : '本地轮流操作';
      const openingGold = (era: number) => {
        const lim = challengePlayerLimits({ config });
        const base = challengeOpeningGold(
          config.level?.setup?.gold?.[mySeat] ?? startGoldFor(era), lim.goldPct,
        );
        return lim.goldFlat !== undefined ? Math.min(base, lim.goldFlat) : base;
      };
      /*
       * 5/6 席：随机生成器现在也能摆（`generateMultiLayout` 收下了 5/6 家——城位内切圆
       * 等分一圈，见 `paintBlobsForMany` / `ringOf`），所以**不再只认手绘地图**。
       * 固定图若能提供 `cities.E` / `cities.F` 就用它的城位；没有就走随机图。
       */
      const seatChoices: SeatCount[] = [2, 3, 4, 5, 6];
      const playerChips = seatChoices
        .map(
          (n) =>
            `<button class="chip ${playerCount === n ? 'active' : ''}" data-players="${n}">${n} 人</button>`,
        )
        .join('');
      const twoCities = config.twoCities === true && playerCount > 2 && playerCount <= 4;
      const playerHint =
        playerCount === 2
          ? ''
          : playerCount > 4
            ? `${playerCount} 家各自为战，城位由所选地图提供`
            : `${playerCount} 家各自为战，每家${twoCities ? '两' : '一'}座城`;
      const playerNote =
        playerCount === 2
          ? ''
          : `失去全部城市即出局。${config.size < (playerCount > 4 ? 20 : 16) ? `建议至少 ${playerCount > 4 ? 20 : 16} × ${playerCount > 4 ? 20 : 16}。` : ''}`;

      /*
       * 双城市开局的开关：只在三人四人局出现。
       *
       * 两家局本来就是"每家两座城"（对峙 / 对角两种布局），这个开关对它没有意义，
       * 留着只会让人以为点了会有变化。棋盘太小也摆不开八座城（间距是硬条件），
       * 开关上直接把最小边长写出来，点了会自动把尺寸抬上去。
       */
      const twoCityToggle =
        playerCount === 2 || playerCount > 4
          ? ''
          : `<button class="chip ${twoCities ? 'active' : ''}" data-two-cities="1"
               title="每家两座城，摆在外圈、两两相邻；两城之间不保证连通。连线不交叉、城市间距有下限">
               ${twoCities ? '双城市开局：开' : '双城市开局：关'}
             </button>`;

      const ceiling = eraCeilingFor(config.expansionIds);
      const eras = ERAS.filter((e) => e.level <= ceiling);
      /*
       * 关卡写死了时代，这一排按钮就点不动。
       *
       * 为什么这个必须锁：**时代决定开局金币**（青铜 120，每升一级 +240）。
       * 一张"3 个兵守住 20 次行动"的关，玩家把时代调到信息化，光是开局那笔钱
       * 就能堆出一条防线——难度设计当场失效，而且它不像作弊，像是"我正常玩的"。
       */
      const eraLock = config.level?.setup?.startEra;
      const eraChips = eras.map((e) => {
        const on = config.startEra === e.level;
        const locked = eraLock !== undefined;
        return `<button class="chip ${on ? 'active' : ''}${locked ? ' is-locked' : ''}" data-era="${e.level}" ${
          locked ? 'disabled' : ''
        } title="${locked ? '这一关固定了开局时代（开局金币跟着它，不能改）' : e.name}">${e.short}</button>`;
      }).join('');
      /** 关卡规定先手时，那一排按钮同样点不动 */
      const firstLock = config.level?.setup?.firstSide;

      /*
       * 地貌跟着扩展走：勾了「地形高差」才多出高原 / 峡谷 / 沼泽 / 群岛 / 大川。
       * 这里每次都按当前勾选重算，所以开关扩展时列表会立刻增减——
       * "勾了才有这些按钮"，列表本身就是扩展开关的镜子。**双人和多人同一份列表**。
       */
      const multi = (config.playerCount ?? 2) > 2;
      const styles = mapStylesFor(config.expansionIds);
      const styleLock = !!config.level;
      const styleChips = styles
        .map(
          (st) =>
            `<button class="chip ${config.mapStyle === st.id ? 'active' : ''}${styleLock ? ' is-locked' : ''}" data-mapstyle="${st.id}" title="${styleLock ? '这一关的地形是写死的' : st.note}" ${styleLock ? 'disabled' : ''}>${st.name}</button>`,
        )
        .join('');
      // 提示也跟着变：没勾扩展时说清"多出来的地貌去哪了"，勾了就说现在是几种
      const extraStyles = styles.length - MAP_STYLES.length;
      const styleHint = multi
        ? `共 ${styles.length} 种；扩展地貌不保证各方对称。`
        : extraStyles > 0
          ? `共 ${styles.length} 种，含扩展 ${extraStyles} 种。`
          : '随机：每局抽取一种地貌';

      /*
       * 地图数据：地图那一页要用。
       *
       * 默认是「随机地形」——开始界面的默认值必须和"不选"一致，
       * 否则每次开局都会被一张别人画好的图顶掉，玩家还得先学会怎么取消。
       * 选中的卡片加 `active`，靠一条主色描边和随机那张区分开；
       * 缩略图直接用同一份地形数据画，所见即所得。
       */
      const fixedMaps = allFixedMaps();
      const pickedMapId = config.fixedMap?.id ?? '';
      const thumbCity = Math.max(2, Math.min(3, Math.round(config.citySize ?? 2)));
      const builtinCards = fixedMaps.filter((m) => m.source !== 'user');
      const userCards = fixedMaps.filter((m) => m.source === 'user');
      const mapHint = config.fixedMap
        ? `已选「${esc(config.fixedMap.name)}」：这一局的地貌、对称、尺寸与种子都不生效`
        : `随机地形每局不同。选一张固定地图就照着它打——联机两边、复盘重开都是同一张`;

      // 时代那一栏的提示要指出"还能往上开"：只写"从哪一级开始"的话，
      // 没勾过时代扩展的人根本不知道这游戏还有第六时代。
      // 包名从 lockedEraPacks 取，别在文案里写死——以后再加一个抬上限的包，
      // 这里自动就把名字念出来了。
      const lockedPacks = lockedEraPacks(config.expansionIds);
      const eraHint =
        ceiling < ERAS.length && lockedPacks.length > 0
          ? `上限：${eraDef(ceiling).name}；「${lockedPacks.join('」「')}」可解锁${eraDef(ERAS.length).name}`
          : '决定初始兵种与金币';

      const symChips = MAP_SYMMETRIES.map(
        (sy) =>
          `<button class="chip ${config.mapSymmetry === sy.id ? 'active' : ''}" data-symmetry="${sy.id}" title="${sy.note}">${sy.name}</button>`,
      ).join('');

      // 只在对局里有 AI 的时候才给难度选项：双人热座选它没有意义
      const aiOn = aiSeats.length > 0;
      /*
       * 第四个按钮：测试 AI（策略网络）。
       *
       * 它在这一行里，但**不是第四档难度**——难度是手写引擎的算法档位，
       * 而它是换了一个内核（见 rl/brain.ts），没有档位可言。所以用
       * `data-aibrain` 单独标一个属性，而不是 `data-ailevel="net"`：
       * 后者会让 `aiLevel` 这个字段凭空多出一个不存在的值，存档、上报、
       * 复盘全都要跟着改，而它本来是个三选一。
       *
       * 点它的时候 `aiLevel` 仍留在原处——权重加载失败要退回手写 AI 时，
       * "退回到哪一档"得有个说法，`advanced` 是默认值也是最稳的一档。
       *
       * **指挥官模式不出现这个按钮**：那个模式的 AI 只执行玩家排的生产队列
       * （`budget.order`），而网络内核不认队列（见 main.ts 的 runAiTurn）。
       * 摆一个点了不生效的按钮，比不摆更糟。
       */
      const netAllowed = !config.commanderMode;
      const netOn = netAllowed && config.aiBrain === 'net';
      const goalOn = config.aiBrain === 'goal';
      // 旧预设可能仍用 goal 单独选择 v3。按钮和摘要按实际引擎高亮。
      const selectedLevel = goalOn ? 'advanced' : config.aiLevel ?? 'advanced';
      const aiLevelOn = !netOn;
      const aiHint = netOn
        ? '全视野策略网络；适合青铜 10×10 / 12×12，<b>其它配置偏弱</b>。'
        : goalOn
          ? '已启用 v3 战术引擎（高级 AI）。'
          : netAllowed
            ? '初级适合熟悉规则 · 中级侧重战术切换 · 高级采用 v3 战术引擎'
            : 'AI 按你的生产队列执行。';
      const compact = !config.level;
      const aiLevelChips = aiOn
        ? `<div class="chip-row ai-level-row">
            <button class="chip ${aiLevelOn && selectedLevel === 'basic' ? 'active' : ''}" data-ailevel="basic" title="基础推进型 AI，适合新手熟悉规则">初级 AI</button>
            <button class="chip ${aiLevelOn && selectedLevel === 'tactic' ? 'active' : ''}" data-ailevel="tactic" title="随局势切换速攻、骚扰与防守反击三套战术">中级 AI</button>
            <button class="chip ${aiLevelOn && selectedLevel === 'advanced' ? 'active' : ''}" data-ailevel="advanced" title="v3 战术引擎：结合远期目标规划、威胁评估、换子计算与技能优先级，按产能全速出兵">高级 AI</button>
            ${
              netAllowed
                ? `<button class="chip is-brain ${netOn ? 'active' : ''}" data-aibrain="net" title="自博弈训练策略网络（自带全视野，不受迷雾遮挡，无难度分档）">测试 AI · 全视野</button>`
                : ''
            }
          </div>
          ${!compact || !aiLevelOn || !netAllowed ? `<div class="field-hint">${aiHint}</div>` : ''}`
        : '';

      /*
       * 尺寸：关卡局一律锁。地图就是关卡带的那一张，尺寸由它决定，
       * 让玩家还能点"20×20"就是在说一句和事实相反的话。
       */
      const sizeLock = !!config.level;
      const sizeChips = BOARD_SIZES.map(
        (s) =>
          `<button class="chip ${config.size === s ? 'active' : ''}${
            sizeLock ? ' is-locked' : ''
          }" data-size="${s}" ${sizeLock ? 'disabled title="这一关的图是固定的，尺寸由地图决定"' : ''}>${s} × ${s}</button>`,
      ).join('');

      /*
       * 兵种池：按时代分组，一眼看出哪些开局就有、哪些要升级城市才能造。
       *
       * 只列到天花板：第六代的兵在没开「现代战争」的局里永远不会出现在兵表上，
       * 把它们摆在池子里只会让玩家勾一个点了没反应的选项。
       *
       * 组内先本体、后扩展（虚线框），各自按造价从小到大——玩家找"骑兵在哪"
       * 时眼睛是顺着名录扫的，混在一起排就变成了随机顺序。
       */
      const { catalog, extras, source } = unitPool();
      const allUnits = Object.values(catalog).filter((u) => !isPseudoUnit(u.id));
      const unitGroups = eras
        .map((era) => {
          const units = allUnits
            .filter((u) => u.era === era.level)
            .sort(
              (a, b) =>
                Number(extras.has(a.id)) - Number(extras.has(b.id)) || a.cost - b.cost,
            );
          if (units.length === 0) return '';
          const chips = units
            .map((u) => {
              const from = source.get(u.id);
              // 开局勾兵时就把"能盖什么"写在悬停里：玩家是在这里决定要不要
              // 带上这个工兵的，等造出来再点属性卡已经晚了。
              const builds = buildListOf(u, {
                nameOf: (id) => catalog[id]?.name ?? id,
                exists: (id) => !!catalog[id],
                eraOf: (id) => catalog[id]?.era,
              });
              const buildTip = builds.names.length > 0 ? ` · 可建 ${builds.names.join('、')}` : '';
              /*
               * 选卡模式下，经济/建造单位、生产性建筑、桥、经济建筑**不进卡池**：
               * 它们开局自带（`draftAlwaysAllowed`）。这张表是"这一局能造什么"，
               * 所以它们照样列——但不标出来的话，玩家会以为"磨坊怎么还在卡池里"。
               * 2026-11-08 就是因为这个来问的（那份其实是老存档里落过盘的旧池子）。
               */
              const auto = config.draftMode && draftAlwaysAllowed(u);
              const autoTip = auto ? ' · 选卡模式下开局自带，不进卡池' : '';
              // 悬停里也给完整数值行（含视野）：这里是玩家决定"带不带它"的地方，
              // 只有一个造价和名字的话，几个同类兵之间根本没法比
              const title = `${u.name}${from ? ` · ${from}` : ''} · 造价 ${u.cost} · ${unitStatLine(u)}${buildTip}${autoTip}`;
              return `<button class="chip ${isUnitOn(u.id) ? 'active' : ''} ${
                from ? 'is-extra' : ''
              }" data-unit="${u.id}" title="${esc(title)}">
                 ${u.short} ${u.name}${auto ? '<span class="chip-auto">自带</span>' : ''}
               </button>`;
            })
            .join('');
          return `<div class="era-group">
            <span class="era-tag">${era.name}</span>
            <div class="chip-row">${chips}</div>
          </div>`;
        })
        .join('');

      const poolTotal = allUnits.length;
      const extraTotal = allUnits.filter((u) => extras.has(u.id)).length;
      const onTotal = allUnits.filter((u) => isUnitOn(u.id)).length;
      // 数字单独套一层，点开弹层里勾选时只改这一格，不重绘按钮
      const poolHint = `已选 <span data-pool-count>${onTotal}</span> / ${poolTotal}${
        extraTotal > 0 ? ` · 其中 ${extraTotal} 个来自扩展或自定义` : ''
      }`;

      /*
       * 三种关系画成同一种小标签，只有底色不同：依赖（蓝）、冲突（红）、联动（绿）。
       *
       * 为什么挤在同一个位置：玩家在勾选的那一刻要回答的其实是同一个问题——
       * "这个包和别的包是什么关系"。分三处写（说明里一句、脚注一句、悬停里一句）
       * 等于没有。冲突必须**两个包都写**：只写在被冲突的那一侧，玩家会在另一张
       * 卡上什么都看不到，勾下去才被拒。
       */
      /* 2026-12-20 R2 / C 步：子条目 id（默认的 bloodbath 等）也要拿到中文名——包名查不到时查所属包的子条目 */
      const nameOf = (x: string): string => expansionById(x)?.name ?? expansionNameOf(x);
      /**
       * 这一局是不是"按关卡来"。
       *
       * 定义得比用到它的地方早：扩展区（靠它判断哪些包被锁）、战役页（人数/对手）、
       * 地图页（关卡自带地图）、关卡页（选中态）四处都要读它。
       */
      const levelOn = !!config.level;
      const showCampaign = supportsCampaignV2(config);
      const campaign = showCampaign && !!config.campaignV2;
      // 关卡局不开放沙盒、观战和选卡。
      const roleLock = levelOn;
      const visiblePackId = (pid: string): boolean => {
        const exp = expansionById(pid);
        return !exp || !isExpansionHidden(exp);
      };
      const relChips = (id: string): string => {
        const out: string[] = [];
        const need = (expansionById(id)?.requires ?? []).filter(visiblePackId);
        if (need.length > 0) {
          out.push(`<span class="expansion-req">依赖：${need.map(nameOf).join('、')}</span>`);
        }
        const clash = conflictIdsOf(id).filter(visiblePackId);
        if (clash.length > 0) {
          out.push(`<span class="expansion-req is-clash">冲突：${clash.map(nameOf).join('、')}</span>`);
        }
        const link = (expansionById(id)?.recommends ?? []).filter(visiblePackId);
        if (link.length > 0) {
          out.push(`<span class="expansion-req is-link">推荐：${link.map(nameOf).join('、')}</span>`);
        }
        return out.length > 0 ? `<span class="expansion-tags">${out.join('')}</span>` : '';
      };
      // 隐藏的扩展（规则在跑但玩家还选不到）不列出来
      //
      // 每条只印一句 `blurb`，不印 `summary`。
      // summary 是写给规则书看的：动辄一百多字，还爱把十几个兵种名一口气列完
      // （"桨帆船、德罗蒙、卡拉克、盖伦……"）。这个面板只回答"勾不勾"，
      // 想读细则的人点规则书——那里每册都有专章。没写 blurb 的退回 summary，
      // 免得将来新加的包在面板上变成一行空白。
      /*
       * 关卡锁定的扩展：必须开的算"已勾且点不动"，禁用的算"没勾且点不动"。
       *
       * 只锁**关卡提到的那些**。没提到的照旧归玩家——关卡没有意见，
       * 就不该替玩家做决定（这也是 `LevelExpansionRules` 的三档语义）。
       */
      const lockedRequire = new Set(requiredPacks());
      const lockedForbid = new Set(levelOn ? config.level?.expansions?.forbid ?? [] : []);
      // 第三档：不锁、只提醒。开了会让这一关明显变难
      const warned = new Set(levelOn ? config.level?.expansions?.warn ?? [] : []);
      const expLockNote = (() => {
        const req = [...lockedRequire].map(nameOf);
        const forb = [...lockedForbid].map(nameOf);
        const warn = [...warned].map(nameOf);
        const parts = [
          req.length > 0 ? `必须开：${req.join('、')}` : '',
          forb.length > 0 ? `禁用：${forb.join('、')}` : '',
        ].filter(Boolean);
        const lockLine =
          parts.length > 0
            ? `<div class="field-hint">这一关固定了扩展规则——${parts.join('；')}。其余包你自己定。</div>`
            : '';
        /*
         * 警告档单独一行，而且**措辞要说清是"建议"不是"禁止"**：
         * 写成"禁用"玩家会以为点不动；写成"会变难"他才知道自己还有选择。
         */
        const warnLine =
          warn.length > 0
            ? `<div class="field-hint is-warn">开了「${warn.join('、')}」这一关会明显变难。</div>`
            : '';
        return lockLine + warnLine;
      })();
      const EXP_TIER: Readonly<Record<string, { label: string; tone: 'core' | 'theme' | 'hard' }>> = {
        tactics: { label: '入门推荐', tone: 'core' },
        'era-arms': { label: '入门推荐', tone: 'core' },
        naval: { label: '入门推荐', tone: 'core' },
        air: { label: '入门推荐', tone: 'core' },
        'pack-contemporary': { label: '入门推荐', tone: 'core' },
        seasons: { label: '入门推荐', tone: 'core' },
        fantasy: { label: '大型主题', tone: 'theme' },
        cultivation: { label: '大型主题', tone: 'theme' },
        'space-age': { label: '大型主题', tone: 'theme' },
        'city-works': { label: '测试内容', tone: 'hard' },
        'armor-era7': { label: '进阶时代', tone: 'theme' },
        'armor-era8': { label: '进阶时代', tone: 'theme' },
        'night-raid': { label: '进阶挑战', tone: 'hard' },
        blackout: { label: '进阶挑战', tone: 'hard' },
        'dark-turmoil': { label: '进阶异变', tone: 'hard' },
        containment: { label: '进阶异变', tone: 'hard' },
      };
      const EXP_PRESETS: ReadonlyArray<{ id: string; name: string; hint: string; ids: readonly string[] }> = [
        { id: 'classic', name: '纯净经典', hint: '新手推荐', ids: [...DEFAULT_CONFIG.expansionIds] },
        {
          id: 'historical',
          name: '历史全兵种',
          hint: '军备 · 海空 · 现代 · 四季',
          ids: [...DEFAULT_CONFIG.expansionIds, 'era-arms', 'naval', 'air', 'pack-contemporary', 'seasons'],
        },
        {
          id: 'fantasy',
          name: '奇幻史诗',
          hint: '奇想 84 兵 · 四季',
          ids: [...DEFAULT_CONFIG.expansionIds, 'fantasy', 'seasons'],
        },
        {
          id: 'xianxia',
          name: '修真黑潮',
          hint: '修真 · 黑暗动乱',
          ids: [...DEFAULT_CONFIG.expansionIds, 'cultivation', 'dark-turmoil'],
        },
        {
          id: 'scifi',
          name: '太空与收容',
          hint: '科幻 · 收容异常',
          ids: [...DEFAULT_CONFIG.expansionIds, 'pack-contemporary', 'space-age', 'containment'],
        },
        ...(isBetaChannel()
          ? [{
              id: 'beta-lab',
              name: '测试实验室',
              hint: '城郭 · 装甲 · 聚变',
              ids: [...DEFAULT_CONFIG.expansionIds, 'pack-contemporary', 'city-works', 'armor-era7', 'armor-era8'],
            }]
          : []),
      ];
      const EXP_CATS: ReadonlyArray<{ title: string; ids: ReadonlySet<string> }> = [
        {
          title: '时代与兵种包',
          ids: new Set(['pack-contemporary', 'armor-era7', 'armor-era8', 'era-arms', 'naval', 'air', 'space-age']),
        },
        {
          title: '地形与环境',
          // 2026-11-24：地形高差并进本体，不再出现在可勾列表里
          ids: new Set(['seasons', 'night-raid', 'blackout']),
        },
        {
          /* 2026-12-31 用户定：这个分类标题从「战术与规则机制」改成「复杂规则」，
           * 城郭与物料（city-works）放这里；「战术与规则机制」那个**包名**不动。 */
          title: '复杂规则',
          ids: new Set(['city-works', 'tactics']),
        },
      ];
      /**
       * 包带子条目（`Expansion.subRules`）：一张父卡 + 下面一串子勾选框。
       * 2026-12-24 起**包和子条目各是各的**：勾上父卡只开包本体（包自己的兵种/钩子/规则），
       * 子条目不会跟着亮；要开哪条子条目就单独勾那条（`expansionIds` 写它的 id）。
       */
      /*
       * 规则书还锁着的子条目（世界规则型收容物，如半衰期 / 破晓之时/常态/死亡终结）：
       * 2026-12-30 用户——「世界规则类也是明牌的，要和规则书一起变成黑色方块」。
       * 判据和规则书同源（`subRuleManualLocked`：子条目 `manualNotes` 里写了 `<!-- unlock: … -->`
       * 且关卡没通 → 锁）；没写标记的子条目（tactics 的 12 条等）永远照常显示。
       * 锁着 = 名字/说明都换成黑块（`<i class="m-black">`），而且**不能勾**。
       * 通关记录读 localStorage（和面板/百科同一份）；拿不到就当一关没通（宁可多锁）。
       */
      let clearedForUi: ReadonlySet<string> = new Set();
      try {
        clearedForUi = clearedLevelIds(CHAPTERS, clearedSet(readProgress(localStorage)));
      } catch {
        clearedForUi = new Set();
      }
      const maskedWords = (text: string): string => {
        let out = '';
        for (const ch of text) out += /[\p{L}\p{N}]/u.test(ch) ? '<i class="m-black" aria-hidden="true"></i>' : '<span class="m-blank-gap"> </span>';
        return out;
      };
      const renderExpCard = (e: ReturnType<typeof availableExpansions>[number]): string => {
        const lock = lockedRequire.has(e.id) ? 'on' : lockedForbid.has(e.id) ? 'off' : '';
        /* 测试子条目（`hidden: true`）不在扩展配置 UI 上出现 */
        const subs = (e.subRules ?? []).filter((r) => r.hidden !== true);
        const packOpen = config.expansionIds.includes(e.id);
        const subChecked = (rid: string): boolean => config.expansionIds.includes(rid);
        const allSubsOn = subs.length > 0 && subs.every((r) => subChecked(r.id));
        const someSubOn = subs.some((r) => subChecked(r.id));
        const on = lock === 'on' || (lock === '' && (packOpen || allSubsOn || someSubOn));
        const tag =
          lock === 'on'
            ? '<span class="expansion-req">这一关必须开</span>'
            : lock === 'off'
              ? '<span class="expansion-req is-clash">这一关禁用</span>'
              : warned.has(e.id)
                ? '<span class="expansion-req is-warn">这一关会变难</span>'
                : '';
        const subsHtml = subs.length === 0 ? '' : `
          <div class="expansion-sublist">
            ${subs.map((r) => {
              /*
               * 2026-12-30 修：`lock === 'on'`（关卡 require 了这个包）**不再把子条目也勾上**——
               * 包和子条目各是各的（2026-12-24 定）：「必须开：收容」只开包本体，4 条世界规则
               * 没勾就是没开。以前这条 `(lock === 'on')` 让它们全显示 ✓ 还标「必须开」，
               * 看起来 4 条世界规则全开了、实际引擎里没生效（用户 2026-12-30 报的「漏洞」）。
               * 子条目只认自己身上的 require/forbid 和是否被勾（subChecked）。
               */
              const rRequire = lockedRequire.has(r.id);
              const rForbid = lockedForbid.has(r.id);
              const rOn = rRequire || subChecked(r.id);
              /* 包被必须开/禁用时，子条目归包管、不能改；自己身上有 require/forbid 也锁 */
              const rLocked = lock !== '' || rRequire || rForbid;
              /* 规则书还锁着（没通关）→ 明牌也变黑块，不能勾（2026-12-30 用户） */
              const rHidden = subRuleManualLocked(r, clearedForUi);
              const rTag = rRequire
                ? '<span class="expansion-req">这一关必须开</span>'
                : rForbid
                  ? '<span class="expansion-req is-clash">这一关禁用</span>'
                  : warned.has(r.id)
                    ? '<span class="expansion-req is-warn">这一关会变难</span>'
                    : '';
              if (rHidden) {
                return `<div class="expansion-subitem is-redacted" aria-label="未解锁">
                  <i class="m-black" aria-hidden="true"></i>
                  <span><b>${maskedWords(`${r.name} ${r.blurb ?? r.summary ?? ''}`)}</b></span>
                </div>`;
              }
              return `<label class="expansion-subitem ${rOn ? 'on' : ''} ${rLocked ? 'is-locked' : ''}">
                <input type="checkbox" data-exp="${r.id}" data-subrule="${e.id}" ${rOn ? 'checked' : ''} ${rLocked ? 'disabled' : ''} />
                <span><b>${r.name}</b> <span class="expansion-subnote">${r.blurb ?? r.summary ?? ''}</span>${rTag}</span>
              </label>`;
            }).join('')}
          </div>`;
        const tier = EXP_TIER[e.id];
        const unitCount = e.units?.length ?? 0;
        const tierChip = tier ? `<em class="exp-tier is-${tier.tone}">${tier.label}</em>` : '';
        const qualityChip = unitCount > 0 ? `<em class="exp-tier is-art">${unitCount} 兵</em>` : '';
        const statePill =
          lock === 'on'
            ? '<span class="exp-switch-pill is-req">必开</span>'
            : lock === 'off'
              ? '<span class="exp-switch-pill is-off">禁用</span>'
              : on
                ? '<span class="exp-switch-pill is-on">已开启</span>'
                : '<span class="exp-switch-pill">未开启</span>';
        return `
        <div class="expansion-item ${on ? 'on' : ''} ${lock ? 'is-locked' : ''}">
          <label class="expansion-main">
            <input type="checkbox" data-exp="${e.id}" ${on ? 'checked' : ''} ${lock ? 'disabled' : ''} />
            <span class="expansion-body">
              <strong class="expansion-title-row"><b>${e.name}</b>${tierChip}${qualityChip}${statePill}</strong>
              <span>${e.blurb ?? e.summary}</span>
              ${relChips(e.id)}
              ${tag}
            </span>
          </label>${subsHtml}
        </div>`;
      };
      /*
       * 2026-11-24：地形高差并进本体。
       * 2026-12-03：包已整个删除，`availableExpansions()` 里本来就没有它了，
       * 这里不再需要过滤（留着会让人以为它还是个包）。
       */
      const allExps = availableExpansions();
      /* 2026-12-20 R2 / B 步：带子条目的包，任一子条目开着也算这一项开着（部分开） */
      const packOn = (e: ReturnType<typeof availableExpansions>[number]): boolean =>
        config.expansionIds.includes(e.id) || (e.subRules ?? []).some((r) => config.expansionIds.includes(r.id));
      const groupedIds = new Set<string>();
      const expCatMeta: Array<{ key: string; title: string; count: number; total: number }> = [];
      const expGroupBlocks = EXP_CATS.map((cat, idx) => {
        const list = allExps.filter((e) => cat.ids.has(e.id));
        for (const e of list) groupedIds.add(e.id);
        if (list.length === 0) return '';
        const key = `cat-${idx}`;
        const onCount = list.filter((e) => lockedRequire.has(e.id) || (!lockedForbid.has(e.id) && packOn(e))).length;
        expCatMeta.push({ key, title: cat.title, count: onCount, total: list.length });
        const hiddenCls = packCat !== 'all' && packCat !== key ? ' is-cat-hidden' : '';
        return `<div class="exp-group${hiddenCls}" data-exp-group="${key}">
          <div class="exp-group-head"><span>${cat.title}</span>${onCount > 0 ? `<em class="exp-group-count">已选 ${onCount}/${list.length}</em>` : `<em class="exp-group-total">${list.length} 项</em>`}</div>
          <div class="expansion-list expansion-grid">${list.map(renderExpCard).join('')}</div>
        </div>`;
      }).filter(Boolean);
      const otherExps = allExps.filter((e) => !groupedIds.has(e.id));
      if (otherExps.length > 0) {
        const key = 'cat-other';
        const onCount = otherExps.filter((e) => lockedRequire.has(e.id) || (!lockedForbid.has(e.id) && packOn(e))).length;
        expCatMeta.push({ key, title: '奇幻与主题扩展', count: onCount, total: otherExps.length });
        const hiddenCls = packCat !== 'all' && packCat !== key ? ' is-cat-hidden' : '';
        expGroupBlocks.push(`<div class="exp-group${hiddenCls}" data-exp-group="${key}">
          <div class="exp-group-head"><span>奇幻与主题扩展</span>${onCount > 0 ? `<em class="exp-group-count">已选 ${onCount}/${otherExps.length}</em>` : `<em class="exp-group-total">${otherExps.length} 项</em>`}</div>
          <div class="expansion-list expansion-grid">${otherExps.map(renderExpCard).join('')}</div>
        </div>`);
      }
      const activeExpsList = allExps.filter(e => lockedRequire.has(e.id) ||
        (!lockedForbid.has(e.id) && packOn(e)));
      const enabledCount = activeExpsList.length;
      const removableExps = activeExpsList.filter((e) => !lockedRequire.has(e.id));
      const activeStripHtml = `
        <div class="exp-active-bar">
          <div class="exp-active-chips">
            <span class="exp-active-label">当前已选</span>
            ${
              activeExpsList.length > 0
                ? activeExpsList
                    .map((e) =>
                      lockedRequire.has(e.id)
                        ? `<span class="exp-active-chip is-locked">${esc(e.name)}<em>必开</em></span>`
                        : `<button type="button" class="exp-active-chip" data-exp-remove="${e.id}" title="点击关闭「${esc(e.name)}」">${esc(e.name)}<span aria-hidden="true">×</span></button>`,
                    )
                    .join('')
                : '<span class="exp-active-empty">纯净原版（未开启扩展）</span>'
            }
          </div>
          ${
            removableExps.length > 0
              ? '<button type="button" class="btn btn-sm exp-clear-btn" data-act="clear-extra-packs">清空额外扩展</button>'
              : ''
          }
        </div>`;
      const catFilterBar = `
        <div class="exp-cat-tabs" role="tablist" aria-label="扩展题材分类">
          <button type="button" class="exp-cat-tab${packCat === 'all' ? ' active' : ''}" data-exp-cat="all" aria-pressed="${packCat === 'all'}">全部 <em>${enabledCount}/${allExps.length}</em></button>
          ${expCatMeta
            .map(
              (c) =>
                `<button type="button" class="exp-cat-tab${packCat === c.key ? ' active' : ''}" data-exp-cat="${c.key}" aria-pressed="${packCat === c.key}">${c.title} ${c.count > 0 ? `<em class="is-on">${c.count}</em>` : `<em>${c.total}</em>`}</button>`,
            )
            .join('')}
        </div>`;
      const normalizedSetKey = (ids: readonly string[]): string => [...new Set(ids)].sort().join('|');
      const currentPackKey = normalizedSetKey(config.expansionIds);
      const effectivePresetIds = (rawIds: readonly string[]): string[] => {
        const forbid = config.level?.expansions?.forbid ?? [];
        const base = expandPrerequisites([...requiredPacks()], forbid);
        const out = [...base];
        for (const id of rawIds) {
          if (forbid.includes(id) || out.includes(id)) continue;
          if (conflictsWith(out, id).length > 0) continue;
          const added = expandPrerequisites([id], forbid).filter((p) => !out.includes(p));
          if (added.some((p) => forbid.includes(p) || conflictsWith(out, p).length > 0)) continue;
          out.push(...added);
        }
        return out;
      };
      const packPresetBar = `
        <div class="exp-preset-bar" role="group" aria-label="快捷扩展组合">
          <span class="exp-preset-label">快捷组合</span>
          <div class="exp-preset-list">
            ${EXP_PRESETS.map((p) => {
              const eff = effectivePresetIds(p.ids);
              const active = normalizedSetKey(eff) === currentPackKey;
              return `<button type="button" class="exp-preset-btn" data-exp-preset="${p.id}" aria-pressed="${active}"><b>${p.name}</b><span>${p.hint}</span></button>`;
            }).join('')}
          </div>
        </div>`;
      /* ── 共用「扩展配置」弹层（战役 / 关卡简报 / 远征营地 同一个入口）──
       * 只有远征营地（`tab === 'expedition'`）里开的那次显示远征那份扩展；
       * 其他任何时候都是这一局（自由对局 / 关卡）的扩展。 */
      const packLayer = packOpen
        ? tab === 'expedition'
          ? `<div class="picker-layer" data-picker="packs" data-act="packs-backdrop" role="dialog" aria-modal="true" aria-label="扩展配置">
               <div class="picker-card pack-picker">
                 <div class="picker-head">
                   <b class="pack-picker-title">${uiIcon('iso')}<span>扩展配置</span></b>
                   <span class="pack-mode-badge">远征搜掠</span>
                   <button class="btn btn-sm" data-act="packs-done">关闭</button>
                 </div>
                 <div class="picker-body rogue-base" data-expedition-packs></div>
                 <div class="picker-foot">
                   <span class="pack-feedback">远征扩展立即生效并独立存档，不影响自由对局。</span>
                   <button class="btn btn-primary" data-act="packs-done">完成</button>
                 </div>
               </div>
             </div>`
          : `<div class="picker-layer" data-picker="packs" data-act="packs-backdrop" role="dialog" aria-modal="true" aria-label="扩展配置">
               <div class="picker-card pack-picker">
                 <div class="picker-head">
                   <b class="pack-picker-title">${uiIcon('iso')}<span>扩展配置</span></b>
                   <span class="pack-mode-badge">${config.level ? `关卡 · ${esc(config.level.name)}` : '自由对局'}</span>
                   <span class="pack-count-badge">已启 ${enabledCount} 项</span>
                   <button class="btn btn-sm" data-act="packs-done">关闭</button>
                 </div>
                 ${expLockNote ? `<div class="pack-picker-locks">${expLockNote}</div>` : ''}
                 ${activeStripHtml}
                 ${catFilterBar}
                 <div class="picker-body setup-packs">
                   ${compact && lockedPacks.length ? `<div class="field-hint">${eraHint}</div>` : ''}
                   ${packPresetBar}
                   <div class="exp-groups">${expGroupBlocks.join('')}</div>
                 </div>
                 <div class="picker-foot">
                   <span class="pack-feedback${expNote && expNoteIsBad ? ' is-bad' : ''}" role="status">${expNote ? esc(expNote) :
                     `本局已启用 ${enabledCount} 项扩展 · 勾选即刻生效`}</span>
                   <button class="btn btn-primary" data-act="packs-done">完成</button>
                 </div>
               </div>
             </div>`
        : '';

      /* ── 战役页：这一局怎么打 ── */
      /*
       * 人数和对手在选了关卡之后会变成只读说明——关卡决定了这两样，
       * 留一排"点了不生效"的开关比没有更糟。
       *
       * 想自己调？去「关卡」页选「自由对局」。**改人数也会自动脱离关卡**，
       * 因为一份"面板写 2 人、关卡写 3 人"的配置，建出来到底几家没人说得清。
       */

      /*
       * 多席位局的"谁交给电脑"。
       *
       * 两家局用上面那三个档（热座 / 人机 / 双 AI 观战），因为那三种组合是玩家真正
       * 会选的；三家四家局的组合太多（八种），列成档位等于让人在菜单里做题，
       * 所以改成**每一席一个开关**，点一下翻转。
       */

      const multiSeatChips = activeSeats
        .map(
          (p) =>
            `<button class="chip ${aiSeats.includes(p) ? 'active' : ''}" data-ai-seat="${p}">${seatLabel[p]} · ${aiSeats.includes(p) ? '电脑' : '真人'}</button>`,
        )
        .join('');
      const levelAiText = config.level?.guide === 'basics' ? '你执红方，蓝方按教学流程行动'
        : playerCount === 1 ? '只有你这一席（没有敌人）'
        : !aiSeats.length ? '所有席位由玩家轮流操作'
        : aiSeats.length === playerCount ? '由电脑操作所有席位'
        : `${aiSeats.map(p => seatLabel[p]).join('、')}由电脑操作，其余席位由玩家操作`;

      const activePreset =
        appliedPreset && !config.fixedMap && !levelOn && appliedPreset.settings === presetSettings()
          ? appliedPreset.id
          : undefined;
      const presetCard = ({ id, name, decision, startEra, size, aiOpponent, aiLevel, detail }: BattlePreset): string => {
        const rival = aiOpponent ? aiLevelLabel(aiLevel) + '人机' : '双人轮流';
        return `<button type="button" class="setup-preset" data-preset="${id}"${activePreset === id ? ' aria-current="true"' : ''}>
          <b>${name}</b><span class="setup-decision">${decision}</span>
          <span>${eraDef(startEra).short} · ${size}×${size} · <span class="setup-rival">${rival}</span>${detail ? '<br>' + detail : ''}</span></button>`;
      };
      const playerField = `<section class="field">
              <div class="field-label">
                人数 ${levelOn || playerHint ? `<span class="field-hint">${levelOn ? '由关卡决定' : playerHint}</span>` : ''}
              </div>
              ${
                levelOn
                  ? `<div class="field-hint">${playerCount} 方 · 关卡指定</div>`
                  : `<div class="chip-row">${playerChips}${twoCityToggle}</div>
              ${playerNote ? `<div class="field-hint">${playerNote}</div>` : ''}`
              }
            </section>`;
      const humans = playerCount - aiSeats.length;
      const levelName = netOn ? '测试' : aiLevelLabel(selectedLevel);
      const opponentHint = config.godMode ? '纯单人沙盒，你来摆兵，电脑可代打双方'
        : humans === 0 ? '全部由电脑操作，你可以观战'
        : playerCount > 2 ? `${humans} 位真人 · ${aiSeats.length} 位电脑`
        : !aiOn ? '两人共用这台设备，轮流操作红蓝双方'
        : `你执${seatLabel[mySeat]}，${seatLabel[aiSeats[0]!]}由${levelName}电脑操作`;
      const battleAction = config.godMode ? '进入沙盒'
        : playerCount === 1 ? '开始对局'
        : humans === 0 ? (playerCount === 2 ? '双 AI 观战' : `${playerCount} 方 AI 观战`)
        : playerCount > 2 ? (aiOn ? `${humans} 人 + ${aiSeats.length} 电脑` : `${humans} 人轮流开始`)
        : aiOn ? `开始${levelName}人机` : '双人轮流开始';
      const opponentField = `<section class="field battle-opponent" aria-label="对手">
        <div class="field-label">对手 <span class="field-hint" aria-live="polite">${levelOn ? levelAiText : opponentHint}</span></div>
        ${levelOn || config.godMode ? '' : playerCount > 2
          ? `<div class="chip-row">${multiSeatChips}</div><div class="field-hint">点席位切换真人或电脑。</div>${aiLevelChips}`
          : `<div class="chip-row">
            <button class="chip ${humans === 1 ? 'active' : ''}" aria-pressed="${humans === 1}" data-ai="1">人机对战</button>
            <button class="chip ${!aiOn ? 'active' : ''}" aria-pressed="${!aiOn}" data-ai="0">双人轮流</button>
            <button class="chip ${!humans ? 'active' : ''}" aria-pressed="${!humans}" data-ai="2">双 AI 观战</button>
          </div>${aiLevelChips}`}
      </section>`;
      const firstField = config.godMode
        ? ''
        : playerCount === 2
          ? `<section class="field">
              <div class="field-label">先手 <span class="field-hint">${
                config.level?.setup?.firstSide
                  ? '这一关固定了先手'
                  : aiOn
                    ? opponentHint
                    : '谁先行动、谁先禁/先选卡；后手照旧拿「先后手补偿」'
              }</span></div>
              <div class="chip-row">
                <button class="chip ${!config.firstSide || config.firstSide === 'A' ? 'active' : ''}${firstLock ? ' is-locked' : ''}" data-first="A" ${firstLock ? 'disabled' : ''}>红方先手</button>
                <button class="chip ${config.firstSide === 'B' ? 'active' : ''}${firstLock ? ' is-locked' : ''}" data-first="B" ${firstLock ? 'disabled' : ''}>蓝方先手</button>
                <button class="chip ${config.firstSide === 'random' ? 'active' : ''}${firstLock ? ' is-locked' : ''}" data-first="random" ${firstLock ? 'disabled' : ''}>随机</button>
              </div>
              ${
                firstLock
                  ? '<div class="field-hint">先手由关卡指定。</div>'
                  : config.firstSide === 'random'
                    ? '<div class="field-hint">随机先手，复盘保持一致。</div>'
                    : ''
              }
            </section>`
          : `<section class="field">
              <div class="field-label">先手 <span class="field-hint">谁先行动、谁先禁/先选卡</span></div>
              <div class="chip-row">
                <button class="chip ${!config.firstSide || config.firstSide === 'A' ? 'active' : ''}" data-first="A">按席位顺序</button>
                <button class="chip ${config.firstSide === 'random' ? 'active' : ''}" data-first="random">随机</button>
              </div>
              ${
                config.firstSide === 'random'
                  ? '<div class="field-hint">随机先手，复盘保持一致。</div>'
                  : ''
              }
              <div class="field-hint">先手不改变出生点。</div>
            </section>`;
      const sizeField = `<section class="field">
              <div class="field-label">
                棋盘大小 <span class="field-hint">${
                  sizeLock ? '关卡指定' : `自定义 ${MIN_BOARD_SIZE}~${MAX_BOARD_SIZE} 格`
                }</span>
              </div>
              <div class="chip-row">${sizeChips}</div>
              <div class="size-row">
                <input class="text-input size-input" data-field="size" type="number"
                  min="${MIN_BOARD_SIZE}" max="${MAX_BOARD_SIZE}" step="1"
                  value="${config.size}" inputmode="numeric" aria-label="自定义棋盘边长" />
                <span class="field-hint">边长（格）</span>
              </div>
            </section>`;

      const battlePackChipsHtml =
        activeExpsList.length > 0
          ? activeExpsList
              .slice(0, 6)
              .map((e) => `<span class="exp-dock-chip">${esc(e.name)}</span>`)
              .join('')
              + (activeExpsList.length > 6 ? `<span class="exp-dock-chip is-more">+${activeExpsList.length - 6}</span>` : '')
          : '<span class="exp-dock-empty">当前为纯净原版 · 可开启海空、信息化、奇想、修真、太空与收容等扩展</span>';
      const battlePackDock = `
            <section class="field exp-dock-section" aria-label="扩展配置">
              <button type="button" class="exp-entry exp-dock" data-act="configure-packs">
                <span class="exp-dock-lead">
                  <span class="exp-dock-title-row">
                    <span class="exp-entry-main">本局扩展</span>
                    <em class="exp-dock-count${enabledCount > 0 ? ' is-on' : ''}">${enabledCount > 0 ? `已启 ${enabledCount} 项` : '纯净原版'}</em>
                  </span>
                  <span class="exp-dock-chips">${battlePackChipsHtml}</span>
                </span>
                <span class="exp-dock-cta">配置扩展 ▸</span>
              </button>
            </section>`;

      const battleViewFull = `
            ${opponentField}
            ${battlePackDock}
            ${!levelOn ? `<section class="setup-presets" aria-label="推荐开局">
              <div class="setup-section-head"><b>推荐开局</b><button type="button" class="btn btn-sm" data-act="save-user-preset" title="保存当前时代、尺寸、AI与扩展组合">+ 存为我的预设</button></div>
              <div class="setup-preset-grid">
                ${BATTLE_PRESETS.map(presetCard).join('')}
                ${loadUserPresets()
                  .map(
                    (up) =>
                      `<div class="setup-user-preset-wrap"><button type="button" class="setup-preset" data-user-preset="${esc(up.id)}"${
                        activePreset === `user:${up.id}` ? ' aria-current="true"' : ''
                      }><b>${esc(up.name)}</b><span>${esc(eraDef(up.startEra).short)} · ${up.size}×${up.size}<br>${
                        up.aiOpponent ? `${aiLevelLabel(up.aiLevel)} AI` : '本地双人'
                      } · ${up.expansionIds.length} 扩展</span></button><button type="button" class="setup-user-preset-del" data-del-user-preset="${esc(up.id)}" title="删除预设" aria-label="删除预设">×</button></div>`,
                  )
                  .join('')}
              </div>
            </section>` : ''}
            ${showCampaign ? `<section class="field battle-rules" aria-label="战役规则">
              <div class="field-label">战役规则</div>
              <div class="chip-row" role="group" aria-label="战役规则">
                <button class="chip ${campaign ? '' : 'active'}" data-rebuild-mode="classic" aria-pressed="${!campaign}">经典</button>
                <button class="chip ${campaign ? 'active' : ''}" data-rebuild-mode="v2" aria-pressed="${campaign}">临水争夺 · 战役2.0</button>
              </div>
              <div class="field-hint">${campaignRuleDetail(config)}</div>
            </section>` : config.campaignV2 && !config.level
              ? '<p class="field-hint rule-paused" role="status">临水争夺仅适用于两人标准战役。当前设置将停用临水规则，切回两人标准战役可恢复。</p>' : ''}
            <section class="field" aria-label="地图">
              <div class="field-label">
                地图
              </div>
              <div class="start-map-row">
                <span class="start-map-thumb">${
                  config.fixedMap
                    ? mapThumbSvg(config.fixedMap, 2, undefined)
                    : '<span class="is-random">随机</span>'
                }</span>
                <span class="start-map-body">
                  <b>${config.fixedMap ? esc(config.fixedMap.name) : '随机地形'}</b>
                  <span>${
                    config.fixedMap ? `${config.fixedMap.w} × ${config.fixedMap.h}` : `${config.size} × ${config.size} · 每局生成`
                  }</span>
                </span>
                <button class="btn btn-sm" data-act="pick-map">换图</button>
              </div>
            </section>

            ${compact ? '' : playerField}

            ${compact ? '' : firstField}

            <section class="field" aria-label="起始时代">
              <div class="field-label">
                起始时代 <span class="field-hint">${
                  eraLock !== undefined
                    ? `关卡指定：${eraDef(eraLock).name} · ${openingGold(eraLock)} 金`
                    : compact ? `上限 ${eraDef(ceiling).short}` : eraHint
                }</span>
              </div>
              <div class="chip-row">${eraChips}</div>
            </section>

            ${compact ? '' : sizeField}

            <details class="start-advanced"${advancedOpen ? ' open' : ''}>
              <summary><span><b>高级设置</b><small>${compact ? '人数 · 棋盘大小 · 先手' : config.godMode ? '上帝模式' : config.commanderMode ? '指挥官模式' : '亲自指挥'}${campaign ? ' · 战役2.0' : ''}</small></span><span class="setup-expand-label" aria-hidden="true"></span></summary>
              <div class="start-advanced-body">
            ${compact ? playerField + sizeField + firstField : ''}
            <section class="field">
              <div class="field-label">
                你的角色
              </div>
              <div class="chip-row">
                <button class="chip ${!config.commanderMode && !config.godMode ? 'active' : ''}" data-role="full" ${roleLock ? 'disabled' : ''} title="每个单位都由你自己走、自己打">亲自指挥</button>
                <button class="chip ${config.commanderMode ? 'active' : ''}${roleLock ? ' is-locked' : ''}" data-role="commander" ${roleLock ? 'disabled' : ''} title="你只排接下来几回合造什么，建造、移动、攻击、升级全部由 AI 执行">指挥官模式</button>
                ${
                  /* 上帝模式现在支持三家及以上（5/6 家随机图也能开；「阵营管理」可以加/删阵营、
                     改归属），所以人数 > 2 时也把「上帝模式」摆出来。 */
                  `<button class="chip ${config.godMode ? 'active' : ''}${roleLock ? ' is-locked' : ''}" data-role="god" ${roleLock ? 'disabled' : ''} title="纯单人沙盒：不要金币、不看回合，随手摆兵摆城，然后让 AI 同时操控两边打给你看">上帝模式</button>`
                }
              </div>
              ${config.godMode || config.commanderMode ? `<div class="field-hint">${
                config.godMode
                  ? '点兵种，再点棋盘摆放；「交给 AI」演示战斗。'
                  : '你排生产队列，AI 执行走位、攻击、建造与升级。'
              }</div>` : ''}
            </section>

            <section class="field">
              <div class="field-label">
                选卡 <span class="field-hint">开局先禁用与选人，双方只用选到的兵</span>
              </div>
              ${
                playerCount > 2
                  ? `<div class="field-hint">选卡仅支持双人局。</div>`
                  : `<div class="chip-row">
                <button class="chip ${config.draftMode ? '' : 'active'}${roleLock ? ' is-locked' : ''}" data-draft-mode="off" ${roleLock ? 'disabled' : ''} title="原版开局：这一局有哪些兵由开局面板决定">关闭</button>
                <button class="chip ${config.draftMode ? 'active' : ''}${roleLock ? ' is-locked' : ''}" data-draft-mode="on" ${roleLock ? 'disabled' : ''} title="系统抽一个兵种池，双方各禁 1 个、各选 6 个；没选到的造不出来，经济/建造/军营不受限">开启选卡模式</button>
              </div>`
              }
              ${config.draftMode ? '<div class="field-hint">双方各禁 1 种、选 6 种；选卡决定可生产兵种。禁用超时视为放弃，选人超时随机补选；经济、建造与军营不受限。</div>' : ''}
              ${
                config.draftMode
                  ? `<div class="field-label" style="margin-top:10px">
                       禁用时限
                     </div>
                     <div class="chip-row">
                       ${[15_000, 25_000, 40_000, 60_000]
                         .map(
                           (ms) =>
                             `<button class="chip ${
                               (config.draftBanMs ?? 25_000) === ms ? 'active' : ''
                             }" data-draft-ban="${ms}">${ms / 1000} 秒</button>`,
                         )
                         .join('')}
                     </div>
                     <div class="field-label" style="margin-top:10px">
                       选人时限 <span class="field-hint">每一手单独计时，选出六轮</span>
                     </div>
                     <div class="chip-row">
                       ${[20_000, 30_000, 45_000, 75_000]
                         .map(
                           (ms) =>
                             `<button class="chip ${
                               (config.draftPickMs ?? 30_000) === ms ? 'active' : ''
                             }" data-draft-pick="${ms}">${ms / 1000} 秒</button>`,
                         )
                         .join('')}
                     </div>`
                  : ''
              }
            </section>

            <section class="field">
              <div class="field-label">
                地貌 <span class="field-hint">${styleHint}</span>
              </div>
              <div class="chip-row">${styleChips}</div>
            </section>

            <section class="field">
              <div class="field-label">
                地形对称
                <span class="field-hint">${
                  multi
                    ? '三人四人图按旋转等分自动配平（四家 90°、三家三块等量），没有"地势各异 / 完全镜像"这两档'
                    : '地势各异：两侧地形数量相同、分布不同'
                }</span>
              </div>
              ${multi ? '' : `<div class="chip-row">${symChips}</div>`}
            </section>

            <section class="field">
              <div class="field-label">
                兵种池 <span class="field-hint">这一局能造什么，扩展兵种也在这里开关</span>
              </div>
              <button type="button" class="pool-open" data-act="unit-pool">
                <span class="pool-open-text">
                  <b>调整兵种池</b>
                  <i>${poolHint}${config.draftMode ? ' · 本局开了选卡，名单由 BP 决定' : ''}</i>
                </span>
                <span class="pool-open-go">展开</span>
              </button>
              <div class="field-hint">至少保留一种；高时代兵种需升级城市。</div>
            </section>

            <section class="field">
              <div class="field-label">地图种子</div>
              <div class="seed-row">
                ${levelOn || config.fixedMap ? `<code>${currentSeed}</code>` :
                  `<input class="text-input" aria-label="地图种子" data-field="battle-seed" type="text" inputmode="numeric" maxlength="10" value="${currentSeed}" />`}
                <button class="btn btn-sm" data-act="reroll">换一张地图</button>
              </div>
              <div class="field-hint">${config.fixedMap ? '固定地图不使用种子。' : levelOn ? '相同种子生成相同地图。' : '输入相同种子，保持地图设置一致，即可同图换先手或对照战役规则。'}</div>
            </section>
            <section class="field">
              <div class="field-label">数据收集 <span class="field-hint">记住本机选择</span></div>
              <label class="expansion-item ${config.recordDetail ? 'on' : ''}">
                <input type="checkbox" data-field="record" ${config.recordDetail ? 'checked' : ''} />
                <span class="expansion-body">
                  <b>记录这局的详细数据</b>
                  <span>本机记录动作与统计，供复盘。发送结算摘要需另行同意。</span>
                </span>
              </label>
            </section>
              </div>
            </details>`;

      // 卡片和章总分都按当前关卡的挑战统计，已退役的无双挑战不计星。
      const starsOf = (level: LevelDef) => starCountOf(
        progress[progressKeyOfLevel(level.id)], level.musou ? level.challenges : undefined,
      );
      /**
       * 缩略图右下角的 3 星徽章（只贴在缩略图内，不改变卡片尺寸，确保路线图 SVG 连线零偏移）。
       * 2026-12-16：每颗星带上材质 `is-bronze` / `is-silver` / `is-gold`——
       * 一次通关达成的挑战数决定这次留下的星是铜/银/金，高材质替换低材质。
       */
      const starsBadge = (count: number, total = MAX_LEVEL_CHALLENGES, grades: readonly StarGrade[] = []): string => {
        const clamped = Math.max(0, Math.min(total, count));
        const icons = Array.from({ length: total }, (_, i) => {
          if (i >= clamped) return '<span class="star">★</span>';
          const g = grades[i] ?? 'bronze';
          return `<span class="star on is-${g}">★</span>`;
        }).join('');
        /* 整关最高材质也挂在徽章上：CSS 可以据此给"金色"加一圈金边（铜/银不加） */
        const top = grades.slice(0, clamped).reduce<StarGrade | null>(
          (best, g) => (!best || STAR_GRADE_RANK[g] > STAR_GRADE_RANK[best] ? g : best), null);
        return `<span class="chapter-node-stars${clamped >= total ? ' is-full' : ''}${top ? ` is-${top}` : ''}" aria-label="困难星级 ${clamped}/${total}" title="困难挑战已获 ${clamped}/${total} ★">${icons}</span>`;
      };
      /** 某关已点亮的星各自的材质（按 stars 的顺序；挑战列表给 musou 关筛旧项用） */
      const gradesOf = (level: LevelDef): StarGrade[] =>
        starGradesOf(progress, progressKeyOfLevel(level.id), level.musou ? level.challenges : undefined);

      /*
       * 关卡页：打哪一关。
       *
       * 为什么单独一页而不是塞在战役页顶上：它会一直长——每加一张关卡就多一张卡，
       * 而"人数 / 对手 / 时代"这些一屏就放得下。地图页当年也是从"塞在战役页最下面"
       * 搬出来的，同一条理由。
       */
      const levelCard = (l: LevelDef): string => {
        const n = l.seats?.count ?? 2;
        const ai = l.seats?.ai ?? [];
        const who = ai.length === 0 ? '全真人' : `${ai.map((p) => seatLabel[p] ?? p).join('、')}电脑`;
        const rec = progress[progressKeyOfLevel(l.id)];
        return `<button type="button" class="map-card ${config.level?.id === l.id ? 'active' : ''}" data-level="${esc(l.id)}" title="${esc(l.brief ?? '')}">
           <span class="map-card-thumb">${mapThumbSvg(l.map, 2, l.seats?.cities)}${rec?.cleared && supportsLevelChallenges(l) ? starsBadge(starsOf(l), MAX_LEVEL_CHALLENGES, gradesOf(l)) : ''}</span>
           <b>${esc(l.name)}</b>
           <i>${n} 家 · ${who}</i>
         </button>`;
      };
      /*
       * 玩家自己做的关卡。**必须从 `playableLevels()` 里摘出去**：
       * 那个函数现在会把用户关卡一起返回（注册表已经打通了），
       * 不摘的话同一张关会在"预制"和"我的"两个分组里各出现一次。
       */
      const myLevels = userLevelList();
      // 云端关卡：读缓存（同步、不联网），点「从云端刷新」才真去拉
      const cloudLevels = cachedCloudLevels();
      /*
       * 2026-11-17：菜单拆成「关卡」和「编辑器」两栏。
       *
       *   · 「关卡」= 主线 / 教学关（`demo` 不写）。现在是空的——主线设计还没定；
       *   · 「编辑器」= 内建那五张示例关 + 玩家自己的关（`demo: true`）。
       *
       * 两栏的区别是**目的**不是难度：示例关各演示一两个编辑器能力，主线关要有
       * 教学节奏和叙事。所以那五张全标了 `demo`。
       */
      const demoPresets = demoLevels().filter((l) => !isUserLevelId(l.id));
      /*
       * 主线关卡（`storyLevels()`）不再在这里用了：2026-12-05 起「关卡」栏按章画，
       * 章和节点来自 `levels/chapters.ts`。函数还留着是因为探针和界面用例要用它
       * 校验"玩家可见的关卡"那三栏，别把它删掉。
       */
      // 已经编入路线图的关卡不能再从旧支线卡片绕过前置条件。
      const sidePresets = sideLevels().filter((l) => !isUserLevelId(l.id) && !nodeOfLevel(CHAPTERS, l.id));
      const editingMine = !!config.level && isUserLevelId(config.level.id);
      /*
       * 编辑器页的「地图」区：传图 + 看地图库。
       *
       * 和「自定义关卡」并排放在编辑器里，是因为它们是同一种东西——**交付物**。
       * 以前一个在开局面板、一个在上帝模式侧栏，作者画完图得先想"我该去哪个面板"。
       */
      const mapStudioView = `
            <section class="field">
              <div class="field-label">
                上传地图 <span class="field-hint">传上去要审核，通过之后所有玩家开局都能选到</span>
                <button class="btn btn-sm" data-act="map-refresh" style="margin-left:auto">刷新地图库</button>
              </div>
              ${
                mapDraft
                  ? `<div class="map-draft">
                       <span class="map-draft-thumb">${mapThumbSvg(mapDraft, thumbCity)}</span>
                       <div class="map-draft-meta">
                         <b>${esc(mapDraft.name)}</b>
                         <span>${mapDraft.w} × ${mapDraft.h} · 城 ${mapDraft.citiesA.length} : ${mapDraft.citiesB.length}</span>
                         <span class="field-hint">看一眼缩略图，确认是这个文件再传。</span>
                       </div>
                       <div class="map-draft-act">
                         <button class="btn btn-sm btn-primary" data-act="map-upload">提交审核</button>
                         <button class="btn btn-sm" data-act="map-cancel">取消</button>
                       </div>
                     </div>`
                  : `<div class="chip-row">
                       <button class="btn btn-sm" data-act="map-file">选择地图文件…</button>
                       <a class="btn btn-sm" href="maps/example-map.txt" download="example-map.txt">下载一个模板</a>
                     </div>
                     <div class="field-hint">
                       支持 <code>.json</code> 或纯文本网格${TERRAIN_LEGEND}，用 <code>A</code>/<code>B</code> 标两边城的左上角。
                       单文件 ≤ ${Math.round(MAP_MAX_BYTES / 1024)}KB，${MAP_MIN_SIZE}~${MAP_MAX_SIZE} 格见方。
                       先在本地解析校验，不合格的文件不会发出去。
                     </div>`
              }
              ${mapNote ? `<div class="map-note ${mapBad ? 'is-bad' : 'is-ok'}">${esc(mapNote)}</div>` : ''}
            </section>

            <section class="field">
              <div class="field-label">
                地图库 <span class="field-hint">${
                  userCards.length > 0 ? `${userCards.length} 张公开的图` : '还没有公开的图'
                }</span>
              </div>
              ${
                userCards.length > 0
                  ? `<div class="map-gallery">${userCards
                      .map((m) =>
                        mapCard(
                          m.id,
                          esc(m.name),
                          `${m.w}×${m.h}`,
                          mapThumbSvg(m, thumbCity),
                          m.id === pickedMapId,
                          `${m.author ? ` · ${esc(m.author)}` : ''}${m.pending ? ' · 待审核' : ''}`,
                        ),
                      )
                      .join('')}</div>`
                  : `<div class="field-hint">库里还没有公开的图。上面传一张，审核通过后所有玩家开局都能选到。</div>`
              }
              ${cloudNote ? `<div class="map-note">${esc(cloudNote)}</div>` : ''}
            </section>
      `;

      const levelsViewWith = (presets: typeof demoPresets, kind: 'story' | 'demo'): string => `
            <section class="field">
              <div class="field-label">
                ${kind === 'story' ? '主线 / 教学关' : '示例关'}
                <span class="field-hint">${
                  kind === 'story' ? '有教学节奏的关卡，目前还在设计' : '每张演示一两个编辑器能力'
                }</span>
              </div>
              <div class="map-gallery">
                ${presets.map(levelCard).join('')}
              </div>
              <div class="field-hint">${
                kind === 'story'
                  ? presets.length === 0
                    ? '主线 / 教学关还在设计，这一栏暂时是空的。想看关卡编辑器能做什么，点左边「编辑器」——那五张关都是用它搭出来的。'
                    : '选一张之后，「战役」和「地图」两页里对应的设置会变成只读。'
                  : '示例关是只读的。想改就选中它，点「复制成我的关卡」——那一步之后它就归你了。选一张之后，「战役」和「地图」两页里对应的设置会变成只读。'
              }</div>
            </section>

            ${kind === 'demo' ? `
            <section class="field">
              <div class="field-label">
                我的关卡 <span class="field-hint">自己做，只存在这台设备上</span>
                <button class="btn btn-sm level-manage-btn" data-level-manage="1">管理 / 导入导出</button>
                <button class="btn btn-sm" data-cloud-levels="1">别人的关卡：刷新</button>
              </div>
              <div class="map-gallery">
                ${myLevels.map((it) => levelCard(it.level)).join('')}
                <button type="button" class="map-card" data-level-new="1" title="从一张能直接开打的模板开始">
                  <span class="map-card-thumb is-random">＋</span>
                  <b>新建关卡</b>
                  <i>改数据，不做图</i>
                </button>
                ${
                  cloudLevels.length > 0
                    ? `<div class="field-hint" style="flex-basis:100%">别人的（云端，只读）：</div>` +
                      cloudLevels.map((l) => levelCard(l)).join('')
                    : ''
                }
              </div>
              ${
                config.level
                  ? `<div class="seed-row">
                       <button class="btn btn-sm" data-level-edit="1">${
                         editingMine ? '编辑这张关' : '复制成我的关卡'
                       }</button>
                       ${editingMine ? '<button class="btn btn-sm" data-level-del="1">删除</button>' : ''}
                     </div>`
                  : ''
              }
              <div class="field-hint">${
                myLevels.length === 0
                  ? '还没有自己的关卡。点「新建关卡」会给你一张能直接开打的模板，改几个数字就能看出差别。'
                  : '选一张之后可以编辑或删除。删除不影响已经存下来的对局——那一局跑的是开局时的快照。'
              }</div>
            </section>
            ` : ''}

            ${
              config.level
                ? `<section class="field">
              <div class="field-label">这一关</div>
              <div class="field-hint">${esc(config.level.brief ?? '')}</div>
              <div class="field-hint">
                ${config.level.map.w}×${config.level.map.h} ·
                ${config.level.seats?.count ?? 2} 家 ·
                ${esc(controls)} ·
                地图由关卡自带，不能换
              </div>
              ${
                config.level.expansions
                  ? `<div class="field-hint">
                      扩展：${
                        (config.level.expansions.require ?? []).length > 0
                          ? `必须开 ${(config.level.expansions.require ?? []).map(nameOf).join('、')}`
                          : ''
                      }${
                        (config.level.expansions.require ?? []).length > 0 &&
                        (config.level.expansions.forbid ?? []).length > 0
                          ? '；'
                          : ''
                      }${
                        (config.level.expansions.forbid ?? []).length > 0
                          ? `禁用 ${(config.level.expansions.forbid ?? []).map(nameOf).join('、')}`
                          : ''
                      }（详见「扩展配置」）
                     </div>`
                  : ''
              }
              ${
                (() => {
                  /*
                   * 没有城的席位（2026-12-18 第 3 步：cityless 字段删了）：
                   * 按「城位为空」现算——该席位在地图 / seats.cities 里都没有城。
                   */
                  const lv = config.level;
                  const seats = Array.from({ length: Math.max(2, lv.seats?.count ?? 2) }, (_, i) => 'ABCDEF'[i]!);
                  const noCitySeats = seats.filter((p) => {
                    const own = p === 'A' ? lv.map.citiesA : p === 'B' ? lv.map.citiesB : (lv.seats?.cities as Record<string, unknown> | undefined)?.[p];
                    return !(Array.isArray(own) && own.length > 0);
                  });
                  return noCitySeats.length > 0
                    ? `<div class="field-hint"><b>没有城的席位：</b>${noCitySeats
                        .map((p) => seatLabel[p] ?? p)
                        .join('、')}——没有产线、没有收入。</div>`
                    : '';
                })()
              }
              ${
                config.level.deploy
                  ? `<div class="field-hint">开局兵力由关卡指定，不再自动撒兵。</div>`
                  : ''
              }
              ${
                (() => {
                  /*
                   * 第 4 步：`seats.hidden` 删了 —— 「中途才有新的一家加入」现在写在
                   * 事件的 `addSeat` 里（黄雀）。这里只做一句提示，不参与任何判定。
                   */
                  const addSeats = (config.level.events ?? []).flatMap((ev) =>
                    flattenDo(ev.do).filter((a) => a.kind === 'addSeat'),
                  );
                  if (addSeats.length === 0) return '';
                  return `<div class="field-hint">开局只有 ${config.level.seats?.count ?? 2} 家在场；${addSeats
                    .map((a) => seatLabel[a.seat] ?? a.seat)
                    .join('、')}要到中途才加入。</div>`;
                })()
              }
              ${
                (config.level.events ?? []).length > 0
                  ? `<div class="field-hint">这一关有 ${(config.level.events ?? []).length} 个事件。</div>`
                  : ''
              }
              ${
                (config.level.goals ?? []).length > 0
                  ? `<div class="field-hint"><b>胜利条件</b> ${esc(objective ?? (config.level.goals ?? []).map(g => (seatLabel[g.seat] ?? g.seat) + '：' + goalText(g, g.seat)).join(' · '))}</div>`
                  : ''
              }
            </section>`
                : `<section class="field">
              <div class="field-label">现在是自由对局</div>
              <div class="field-hint">地图在「地图」页挑，人数和对手在「战役」页定。选择一张关卡，这三样都会按关卡来。</div>
            </section>`
            }

            ${kind === 'demo' ? mapStudioView : ''}`;

      /*
       * 两栏长的是同一张页面，只是内容不同：
       *   · 「关卡」= 主线 / 教学关（现在空着，有专门的空状态）；
       *   · 「编辑器」= 内建示例关 + 我的关卡。
       */
      /*
       * ── 关卡栏：自由对局 + 按章分组（2026-12-05） ──────────────────
       *
       * 以前是固定的两组「自由对局 / 主线」和「支线」。现在改成：
       *   自由对局一张卡，然后每章一块（新手教学 / 主线 / 黑暗动乱 …）。
       *
       * 章从 `CHAPTERS` 来，每章里画一条**路线图**：节点按 `next` 连起来，
       * 三种状态各自上色。点节点＝选那张关（走原来 `data-level` 那条路，
       * 所以"选完变成任务简报"这一套完全不用改）。
       *
       * 「支线」那一栏被「黑暗动乱」这一章吸收掉了——它本来就是一章的内容，
       * 只是以前没有"章"这个概念、只能平铺。
       */
      const foldHead = (key: string, title: string, hint: string, extra = ''): string => `
        <button type="button" class="lvl-fold" data-fold="${esc(key)}" aria-expanded="${folded[key] ?? true}">
          <span class="lvl-fold-arrow">${folded[key] ?? true ? '▾' : '▸'}</span>
          <b>${esc(title)}</b>
          <span class="field-hint"><span>${esc(hint)}</span>${extra ? `<span class="lvl-fold-progress">${esc(extra)}</span>` : ''}</span>
        </button>`;

      /**
       * 缩略图角上的**关卡编号**（2026-12-06 取代原来那句"几家 · 没城 · 固定开局"）。
       *
       * ── 为什么把那句换掉 ──────────────────────────────────────────
       *
       * 用户："'几家 · 有没有城 · 固定开局'的东西不需要了，有任务简报这个东西，
       * 这些文字光造成污染，可以去掉了，然后可以把编号放这里。"
       *
       * 对。那三个信息在简报里都有，而且更具体；挤在 124px 的卡片角上
       * 只会把缩略图糊掉。它当初存在的理由只是"三张空地图长得一样"，
       * 而编号**更直接地**解决了那个问题——还能看出先后和章属。
       *
       * 编号写在章数据里（`ChapterNode.num`），不写就不显示这一格。
       */
      const numBadge = (node: ChapterNode): string =>
        node.num ? `<span class="chapter-node-badge">${esc(node.num)}</span>` : '';

      /**
       * 一个节点画成什么样。
       *
       * 三种状态用**边框和底色**区分，不只用颜色：色弱玩家看颜色分不出来，
       * 所以"已通关"额外打勾、"未解锁"额外虚线 + 小字。
       */
      const chapterNode = (
        view: { node: ChapterNode; state: NodeState; missing: string[]; missingAny: string[] },
        chapter: Chapter,
      ): string => {
        const lv = levelById(view.node.levelId);
        /* 占位节点（还没做出来的岔路，`levelId` 是空串）：不是数据坏了，是「还没做」。
         * 2026-12-30 分叉先占位（如 C-5b 破晓之时）。 */
        if (!view.node.levelId) {
          return `<div class="chapter-node is-placeholder" title="这一关还没做">
            <span class="chapter-node-thumb"><i class="chapter-node-soon">···</i>${numBadge(view.node)}</span>
            <b>${esc(view.node.title ?? view.node.id)}</b>
            <i>还没做</i>
          </div>`;
        }
        // 关卡查不到时不能说"点不动"，要说清楚是数据坏了——不然会以为是个 bug
        if (!lv) {
          return `<div class="chapter-node is-broken" title="这一关的数据找不到">
            <b>${esc(view.node.title ?? view.node.id)}</b>
            <i>关卡数据缺失</i>
          </div>`;
        }
        const name = esc(view.node.title ?? lv.name);
        const rec = progress[view.node.id];
        if (view.state === 'done') {
          /*
           * 成绩压成一行：卡片只有 124px 宽，写"已通关 · 12 回合 · 损 0"
           * 必然折成两行，把卡片撑高、和旁边那几张对不齐。
           * 所以"已通关"用打勾表示，后面只留一个数。
           * 2026-12-16 用户：「打完一关之后不用显示损失多少，只需要显示用了多少回合」→
           * 这里不再显示 `损 N`，只显示回合数（旧记录里仍有 myLosses，只是不展示）。
           */
          const bits: string[] = [];
          if (typeof rec?.turns === 'number') bits.push(`${rec.turns} 回合`);
          if (!bits.length) bits.push('已通关');
          const showStars = supportsLevelChallenges(lv);
          const stars = showStars ? starsOf(lv) : 0;
          return `<button type="button" class="chapter-node is-done ${config.level?.id === lv.id ? 'active' : ''}" data-level="${esc(lv.id)}" title="${esc(lv.brief ?? '')}${stars > 0 ? `（困难星级 ${stars}/${MAX_LEVEL_CHALLENGES} ★）` : ''}">
            <span class="chapter-node-thumb">
              ${mapThumbSvg(lv.map, 2, lv.seats?.cities)}${numBadge(view.node)}${showStars ? starsBadge(stars, MAX_LEVEL_CHALLENGES, gradesOf(lv)) : ''}
            </span>
            <b>${name}</b>
            <i>✓ ${esc(bits.join(' · '))}</i>
          </button>`;
        }
        if (view.state === 'open') {
          return `<button type="button" class="chapter-node is-open ${config.level?.id === lv.id ? 'active' : ''}" data-level="${esc(lv.id)}" title="${esc(lv.brief ?? '')}">
            <span class="chapter-node-thumb">
              ${mapThumbSvg(lv.map, 2, lv.seats?.cities)}${numBadge(view.node)}
            </span>
            <b>${name}</b>
            <i>点这里开始</i>
          </button>`;
        }
        /*
         * 锁着的：画成 `<div>` 而不是 disabled 的 `<button>`。
         * disabled 按钮点下去什么都不发生，玩家会以为界面卡了；
         * div 上面能直接写一句为什么打不了。
         *
         * **不把前置关卡名列出来**：一列就变成"先通关 攻下第一座城"这种
         * 九个字塞进一百多像素的小字，必然折行、还把卡片撑高（截图上看就是这样）。
         * 具体缺哪几关放在 `title` 里，悬停能看到。
         *
         * ── "或"和"与"要分开说（2026-12-06） ─────────────────────
         *
         * 有 `requiresAny` 之后，"还差 N 关"会被读成"N 个都得打"。
         * 那种情况下玩家真正要听的是"这几条路**挑一条**打"，不是"全打"。
         * 所以只要"或"那组一个都没打，就用挑一条的说法——**它才是当前真正卡住的那一项**：
         * "与"那组一般早就通了（排在前面），卡住人的多半是"两条岔路一条都没走"。
         */
        const need = view.missing.map((id) => titleOfNode(chapter, id, levelTitles)).filter(Boolean);
        const pickFrom = view.missingAny.map((id) => titleOfNode(chapter, id, levelTitles)).filter(Boolean);
        if (pickFrom.length > 0) {
          return `<div class="chapter-node is-locked" title="这几关打通任意一关就行：${esc(pickFrom.join(' 或 '))}">
            <span class="chapter-node-thumb">
              ${mapThumbSvg(lv.map, 2, lv.seats?.cities)}${numBadge(view.node)}
            </span>
            <b>${name}</b>
            <i>${pickFrom.length > 1 ? `${pickFrom.length} 条路挑一条` : '先走另一条路'}</i>
          </div>`;
        }
        return `<div class="chapter-node is-locked" title="还差：${esc(need.join('、'))}">
          <span class="chapter-node-thumb">
            ${mapThumbSvg(lv.map, 2, lv.seats?.cities)}${numBadge(view.node)}
          </span>
          <b>${name}</b>
          <i>${need.length > 1 ? `还差 ${need.length} 关` : need.length ? '先通关上一关' : '未解锁'}</i>
        </div>`;
      };

      /**
       * 一章的路线图（2026-12-06 第三版：**网格坐标系**）。
       *
       * ── 这一版 ──────────────────────────────────────────────────────
       *
       * 数据里本来就有坐标（`spot = { col, row }`），之前一直没用。
       * 现在直接当网格坐标用：
       *
       *   · `grid-template-columns: repeat(最大col+1, 88px)`
       *   · 每个节点 `grid-column: col+1; grid-row: row+1`
       *   · **列数决定宽度**（关卡多了自然变宽，外层横向滚）
       *   · **行数决定高度**（有几层分支就高几倍）——用户要的正是这个
       *
       * 连线画在**独立的一层** `.chapter-wires` 里，按列坐标算位置，
       * 不挂在卡片上——挂卡片上就只能朝右下方连线，"2b 直接连到上面的 4"
       * 那种往上连的情形就画不出来。
       *
       * ── 连线公式（全部用 CSS 变量，不写像素）──────────────────────
       *
       * 设 `--step` = 节点宽 + 列间隙，`--node-w` = 节点宽：
       *
       *   · 竖段（出）：`left = col_from * step + node-w/2`，从 from 行底往下
       *   · 横段：`left = min(两列) * step + node-w/2`，
       *            `width = |col差| * step`（**同一个公式管跨 1 列和跨 3 列**）
       *   · 竖段（入）：`left = col_to * step + node-w/2`
       *
       * 所以窗口怎么缩放都对——没有一处是硬编码像素。
       *
       * ── 只连相邻两层 ────────────────────────────────────────────────
       *
       * `|row 差| > 1` 的不画（现在也没有这种设计）。真要支持跨多层，
       * 得考虑"绕开中间那层的卡片"，复杂度高一个量级，到时候单独做。
       */
      const chapterMap = (
        nodes: ReturnType<typeof viewChapter>['nodes'],
        chapter: Chapter,
      ): string => {
        const maxCol = nodes.reduce((m, n) => Math.max(m, n.spot.col), 0);
        /*
         * 只算列数：**高度不用算**——`grid-auto-rows` 会让行数自动等于
         * 最大的 `row + 1`，有几层分支就自动高几倍（用户要的那条）。
         */
        const cols = maxCol + 1;

        /*
         * 连线：每个节点的 `requires` / `requiresAny` 指向的父节点各连一条，
         * 但**只连相邻两层**（见上面那段说明）。
         *
         * 用 `requires` 而不是"数组里前一个"：分叉处两条岔路的 `requires`
         * 都指向同一个上游，这才能正确画出"从那一关分出来"。
         * 没写 `requires` 的（直线推进的章）退回"前一个节点"——
         * 和 `spotOf` 的默认行为保持一致。
         */
        const byId = new Map(nodes.map((n) => [n.node.id, n] as const));
        const idxOf = new Map(nodes.map((n, i) => [n.node.id, i] as const));
        /*
         * 尺寸常量：和样式里的 `--node-w / --col-gap / --row-h / --gap-y` 一一对应。
         *
         * 为什么要在这里也写一份：坐标要**算成具体像素**才能交给 SVG
         * （`polyline` 的 points 不接受 calc）。两份数值必须一致，
         * 改样式的时候别忘了这里（样式里那四行有注释指向这一段）。
         */
        const nodeW = 100;
        const gapX = 32;
        const rowH = 124;
        const gapY = 20;
        const step = nodeW + gapX;

        /*
         * ── 每列内部垂直均匀分布（2026-12-06，用户要求）─────────────────
         *
         * 原来的问题是：`row` 只是一个序号，同列的分支全往下堆，
         * 于是**上面挤满一排、下面孤零零一个**，看着像"上面一条主路"。
         *
         * 用户的原话：「关卡在容器内上下居中排布」「每列均匀分布垂直居中」。
         *
         * 做法：每一列的节点在**全图可用高度**里等距铺开——
         *   · 该列只有 1 个 → 落在正中（`(H-1)/2`，H=2 时就是 0.5）；
         *   · 有 n 个 → 首尾贴边、中间等距（`i * (H-1)/(n-1)`）。
         *
         * 所以位置不再是整数行号，而是**带小数的行号**（0.5 行很常见）。
         * grid 表达不了 0.5 行，所以格位改成绝对定位。
         *
         * 注意 `H` 用"最大行号 + 1"，跨度是 `H - 1`。第一版写成 `H`，
         * H=2 且有 3 个节点时算出了 -0.17（越界），验算才发现。
         */
        const maxRowIdx = nodes.reduce((m, n) => Math.max(m, n.spot.row), 0);
        const rowSpan = maxRowIdx; /* = H - 1 */
        /* 先按列分组，算出每个节点最终落在哪一行（可以是小数） */
        const byCol = new Map<number, typeof nodes>();
        for (const n of nodes) {
          const list = byCol.get(n.spot.col);
          if (list) list.push(n);
          else byCol.set(n.spot.col, [n]);
        }
        const placeY = new Map<string, number>();
        for (const [, list] of byCol) {
          /* 按数据里的 row 排，保证"视觉顺序"和作者写的一致 */
          const sorted = [...list].sort((a, b) => a.spot.row - b.spot.row);
          const n = sorted.length;
          sorted.forEach((node, i) => {
            const pos = n === 1 ? rowSpan / 2 : (i * rowSpan) / (n - 1);
            placeY.set(node.node.id, pos);
          });
        }
        /** 某节点最终落在第几行（小数） */
        const rowAt = (id: string, fallback: number): number => placeY.get(id) ?? fallback;

        /*
         * 线段存**节点 id** 而不是行列号：行号要等"每列均匀分布"算完才知道
         * （见上面 `placeY`），拿 id 存着、渲染时再查最省事。
         */
        type Seg = { fromId: string; toId: string };
        const segs: Seg[] = [];
        const seenSeg = new Set<string>();
        /*
         * 每个节点，连到它**所有前置**（`requires` 与 `requiresAny` 的并集）。
         *
         * 用户 2026-12-06：「相邻有解锁关系的全都连上」。
         *
         * ── 这里修掉的那个 bug ────────────────────────────────────────
         *
         * 上一版有一句 `if (|row差| !== 1) continue`（"只连相邻两层"），
         * 于是**所有直线推进的关卡全部不画线**——它们的 `row` 都相同、
         * 差 0，一条都通不过。整张图只剩第 2 章那一条跨行的分叉线。
         *
         * 那句话本来是防"跨多层要穿过中间卡片"的，但它把最常见的情况
         * （同一行、相邻两列）也一起毙了。现在去掉——一关连一关的时候
         * 两端在同一行，折线退化成一条直线，本来就不需要任何特殊处理。
         *
         * 真要说"跨多层"，现在的数据里也没有：第 2 章的分叉都是相邻两行。
         */
        for (const n of nodes) {
          const ups = [...(n.node.requires ?? []), ...(n.node.requiresAny ?? [])];
          /*
           * 没写 `requires` 的节点：接**上一个节点**（和 `spotOf` 的默认行为一致）。
           *
           * 注意判的是 `requires === undefined` 而不是"数组为空"：
           * 显式写 `requires: []` 是作者在说"我不要默认前置"（第 2 章那个
           * 汇合节点就是这么写的），不能给它补一条。
           */
          if (n.node.requires === undefined) {
            const i = idxOf.get(n.node.id) ?? 0;
            const prev = i > 0 ? nodes[i - 1] : null;
            if (prev) ups.push(prev.node.id);
          }
          for (const upId of ups) {
            const up = byId.get(upId);
            if (!up) continue;
            const key = `${up.node.id}->${n.node.id}`;
            if (seenSeg.has(key)) continue;
            seenSeg.add(key);
            segs.push({ fromId: up.node.id, toId: n.node.id });
          }
        }

        /*
         * ── 连线：从上一关的**右边中点** 折线到下一关的**左边中点** ──────
         *
         * 用户 2026-12-06 定的规则，照着这个画：
         *   · 不写"行间隙"那一套（那是按上下方向排的，方向就错了）；
         *   · **每个关卡是图上的一个矩形**，连线接在它的左/右边中点上；
         *   · 一条线 = 三段：出（右边中点往右一小段）→ 竖（在中间那条竖直通道上
         *     上下挪到目标那一行）→ 进（往右接到目标左边中点）。
         *
         * 座标全部由 `col / row` 算出**（卡片尺寸固定，不需要测量 DOM）**：
         *   · 卡片右边中点 x = col * step + node-w
         *   · 卡片左边中点 x = col * step
         *   · 卡片中线   y = row * (row-h + gap-y) + row-h / 2
         *
         * 分叉时**两条线共用同一个拐弯竖线起点的 x**（都在父节点右边外面一点），
         * 于是它们从同一个点散开——这就是"分叉"的样子。
         */
        /**
         * 一条折线的三截坐标。
         *
         * `x0` = 父卡片右边中点；`x1` = 中间竖直通道；`x2` = 子卡片左边中点。
         *
         * `x1` 取**父卡片右边 + 半个列间隙**：
         *   · 同一个父节分出去的几条线，`x1` 完全一样 → 竖线重合成一根，
         *     看起来就是"一条粗线分出去"，正是分叉该有的样子；
         *   · 相邻列时 `x1` 正好在两卡片中间（半个间隙处），最短最好看。
         */
        /*
         * `y` 用**均匀分布之后**的行号（可能是 0.5 这种小数），
         * 不是数据里那个整数 `row`——否则线会连到"数据说的地方"
         * 而不是"卡片实际在的地方"。
         */
        const yOfRow = (r: number): number => r * (rowH + gapY) + rowH / 2;
        const paths = segs
          .map((seg) => {
            const fromNode = byId.get(seg.fromId);
            const toNode = byId.get(seg.toId);
            if (!fromNode || !toNode) return null;
            const y0 = yOfRow(rowAt(seg.fromId, fromNode.spot.row));
            const y1 = yOfRow(rowAt(seg.toId, toNode.spot.row));
            const x0 = fromNode.spot.col * step + nodeW;
            const x2 = toNode.spot.col * step;
            const x1 = x0 + gapX / 2;
            return { x0, y0, x1, y1, x2 };
          })
          .filter((p): p is NonNullable<typeof p> => p !== null);

        /*
         * 一条折线画成一整块 SVG（一格里放一条 polyline）。
         *
         * 为什么改用 SVG 而不是三个 `<span>`：
         *   · 三段拼接容易出现 1px 缝隙（前两版就是这么露的）；
         *   · `polyline` 一条折线天然连续，`stroke-linejoin: round` 拐角也圆润；
         *   · 坐标只算一次，不用管什么 left/width/top 三处对齐。
         *
         * `overflow: visible` 让线可以画到网格外面（相邻列的线有一部分在格间）。
         */
        const wires = paths
          .map((pt) => {
            const minX = Math.min(pt.x0, pt.x1, pt.x2);
            const minY = Math.min(pt.y0, pt.y1);
            const w = Math.max(pt.x0, pt.x1, pt.x2) - minX;
            const h = Math.abs(pt.y1 - pt.y0);
            /*
             * polyline 用"相对这张 SVG 左上角"的坐标，所以要减掉 minX/minY。
             * 给每段留 2px 余量，免得线条被 viewBox 切掉半个笔宽。
             */
            const pad = 2;
            /*
             * 两端在**同一行**时（最常见的"一关接一关"），折线退化成一条直线：
             * 只留首尾两个点。不这么化简的话会算出 `x1,y0 → x1,y0` 这种
             * 重复点，`height: 0` 的 SVG 有些浏览器会直接不渲染。
             */
            const sameRow = Math.abs(pt.y0 - pt.y1) < 0.5;
            const pts: Array<[number, number]> = sameRow
              ? [
                  [pt.x0 - minX + pad, pt.y0 - minY + pad],
                  [pt.x2 - minX + pad, pt.y0 - minY + pad],
                ]
              : [
                  [pt.x0 - minX + pad, pt.y0 - minY + pad],
                  [pt.x1 - minX + pad, pt.y0 - minY + pad],
                  [pt.x1 - minX + pad, pt.y1 - minY + pad],
                  [pt.x2 - minX + pad, pt.y1 - minY + pad],
                ];
            const d = pts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
            return `<svg class="chapter-wire" aria-hidden="true"
              style="left:${minX - pad}px;top:${minY - pad}px;width:${w + pad * 2}px;height:${h + pad * 2}px">
              <polyline class="chapter-wire-line" points="${d}" /></svg>`;
          })
          .join('');

        /*
         * 容器尺寸要**自己算出来**：格位全是绝对定位，撑不开父元素。
         *   · 宽 = 最后一列的右边（`(cols-1)*step + nodeW`）
         *   · 高 = 最后一行卡片的下边（`rowSpan*(rowH+gapY) + rowH`）
         *
         * 高用 `rowSpan`（= 最大行号）而不是"节点系数"：均匀分布不会超出
         * 原始行号范围（验算过），所以这个值就是真实高度。
         */
        const mapW = (cols - 1) * step + nodeW;
        const mapH = rowSpan * (rowH + gapY) + rowH;
        /*
         * ── 外面多包一层 `.chapter-scroll`（2026-12-07，用户报的）────────
         *
         * 用户原话：「没法直接在路线图上看到 3-1，我怀疑是超出视野外没有滑动条
         * 导致的。」说得对。
         *
         * 原来只有 `.chapter-map` 一层，它同时干两件事：
         *   ① 内容舞台（宽 892px，为了让第 6 列排得下）；
         *   ② 滚动容器（`overflow-x: auto`）。
         *
         * **一个盒子干不了这两件事。** `overflow-x: auto` 要生效，前提是盒子
         * 自己被父容器限制住；可它的宽度是 inline 写死的 892px，
         * 于是它永远 892px、永远"装得下自己"——滚动条永远不会出现，
         * 结果就是整个盒子撑破面板、右边那几列被父容器的 `overflow: hidden`
         * 裁掉。**玩家看不到第 3 章，也看不到滚动条。**
         *
         * 现在拆成两层，各干一件事：
         *   · `.chapter-scroll`（外层，宽 100%）负责滚动；
         *   · `.chapter-map`（内层，inline 892px）只负责摆。
         *
         * 样式见 `styles/overrides.css` 的 `.chapter-scroll`。
         */
        return `<div class="chapter-scroll">
        <div class="chapter-map" style="--cols:${cols};width:${mapW}px;height:${mapH}px">
          <div class="chapter-wires" aria-hidden="true">${wires}</div>
          ${nodes
            .map((n) => {
              /*
               * 底部挂一个小圆点：明确"从这一关分出去"（用户 2026-12-06 提的：
               * "玩家看不出来是哪一关分叉的"）。只给**有分支出去**的节点挂。
               */
              /*
               * 绝对定位而不是 `grid-row`：均匀分布之后行号带小数（0.5），
               * grid 表达不了。`top` 用同一套公式现算。
               */
              const top = rowAt(n.node.id, n.spot.row) * (rowH + gapY);
              return `<div class="chapter-slot"
                style="left:${n.spot.col * step}px;top:${top.toFixed(1)}px">
                ${chapterNode(n, chapter)}
              </div>`;
            })
            .join('')}
        </div></div>`;
      };

      /** 支线按 `chapter` 分卷；没写 chapter 的归到「其他」 */
      const sideByChapter = (() => {
        const map = new Map<string, typeof sidePresets>();
        for (const l of sidePresets) {
          const key = l.chapter ?? '其他';
          const list = map.get(key);
          if (list) list.push(l);
          else map.set(key, [l]);
        }
        return [...map.entries()];
      })();

/** 一章 = 折叠头 + 路线图（或"这一章还没写完"） */
      const chapterBlock = (chapter: Chapter): string => {
        const v = viewChapter(chapter, cleared);
        const hint = chapter.empty ? '还没写内容' : `${v.done} / ${v.total} 已通关`;
        const open = folded[chapter.id] ?? true;
        /*
         * ── 路线图按 `col / row` 排（2026-12-06 第 6 步）────────────
         *
         * 原来这里是**一个从左到右的平铺列表**，箭头在相邻两个 DOM 之间机械地
         * 插一段——`spotOf` 算出来的 `{col, row}` **一处都没被用过**。
         * 于是分叉（「夺回城关」和「守住城门」两条路）被画在同一行上，
         * 看起来像"先打左边再打右边"，玩家根本看不出是二选一。
         *
         * 现在：**`row` 是层，`col` 是层内的位置**。
         *   · 同一层 = 一条轨道，节点按 `col` 从左往右；
         *   · 不同层 = 上下两行，中间用一段"分叉/汇合"的连线接起来；
         *   · 老章节 `row` 全是 0，所以对它们来说仍然是原来那一行，零变化。
         *
         * 行与行之间的连线怎么画：**上一行的所有节点 → 下一行的所有节点**
         * 在父关系里各连一条（`requires` / `requiresAny` 里指向的节点）。
         * 不按"相邻"连——那种连法在分叉处会画出一条穿过节点的斜线，很像 bug。
         */
        const inner = chapter.empty
          ? `<div class="chapter-empty">这一章还没写完。以后会有关卡加在这里。</div>`
          : chapterMap(v.nodes, chapter);
        const armed = resetArmedId === chapter.id && Date.now() - resetArmedAt < RESET_ARM_MS;
        const resetRow = v.done > 0 && !chapter.empty
          ? `<div class="chapter-reset">
               <button class="btn btn-sm${armed ? ' btn-danger' : ''}" type="button" data-act="reset-chapter" data-chapter-id="${esc(chapter.id)}">
                 ${armed ? '再次确认' : '重置本章'}
               </button>
               <span class="field-hint">${armed ? '会清掉这一章的全部通关记录' : `清掉这一章的 ${v.done} 关记录`}</span>
             </div>`
          : '';
        const chapterStars = chapter.kind !== 'tutorial' && v.done > 0
          ? ` · ★ ${v.nodes.reduce((sum, { node }) => {
              const level = levelById(node.levelId);
              return sum + (level ? starsOf(level) : 0);
            }, 0)}/${v.total * MAX_LEVEL_CHALLENGES}`
          : '';
        const chapterExtra = chapter.empty
          ? ''
          : `${v.done}/${v.total} 关${chapterStars}`;
        return `<section class="field chapter-field" data-chapter="${esc(chapter.id)}">
          ${foldHead(chapter.id, chapter.title, chapter.brief ?? hint, chapterExtra)}
          ${open ? inner : ''}
          ${open ? resetRow : ''}
        </section>`;
      };

      /*
       * ── 关卡页第一眼就是第一章（2026-12-06） ─────────────────────────
       *
       * 以前顶上挂着一张「自由对局」卡，点它就是"清掉关卡 + 跳到战役页"。
       * 那张卡看着像第一关，点下去整页切走，玩家以为是点错了。
       *
       * 现在这条路走左侧导航：**点「战役」＝我要自己定规则，关卡顺手清掉**。
       * 只留一个入口，关卡页最上面直接是「新手教学」章。
       * 想退出已选的关卡也还是同一个动作——不用再另外找出口。
       */
      const isNewcomer = cleared.size === 0;
      const newcomerStrip = isNewcomer && !config.level ? `
        <div class="onboard-strip" data-onboard-strip>
          <span class="onboard-badge">新手路线</span>
          <span class="onboard-steps"><b>① 新手教学</b> → <b>② 主线 / 远征搜掠</b> → <b>③ 扩展配置</b>（在战役或关卡简报里点开）</span>
        </div>` : '';
      const levelsTabView = `
        ${newcomerStrip}
        ${CHAPTERS.map(chapterBlock).join('')}

        ${
          /*
           * 支线：**这一版先留着**（2026-12-05）。
           *
           * 计划里它要被「黑暗动乱」这一章吸收掉，但那一步还没做
           * （章数据里还没有黑暗动乱）。现在直接删掉的话，
           * 那 3 张关在界面上就没入口了——玩家点不到，等于删内容。
           *
           * 等「黑暗动乱」章写进 `CHAPTERS` 之后再删这一块，
           * 到那时它和章里重复，删掉才不丢东西。
           */
          sidePresets.length > 0
            ? `<section class="field">
                 ${foldHead('side', '支线', '和主线共用世界观，不占主线的位置', `${sidePresets.length} 关`)}
                 ${
                   folded.side ?? true
                     ? sideByChapter
                         .map(
                           ([chap, list]) => `
                             <div class="side-chapter">
                               <div class="field-label">${esc(chap)}<span class="field-hint">${list.length} 关</span></div>
                               <div class="map-gallery">${list.map(levelCard).join('')}</div>
                             </div>`,
                         )
                         .join('')
                     : ''
                 }
               </section>`
            : ''
        }`;

      const storyView = levelsTabView;
      const levelsView = levelsViewWith(demoPresets, 'demo');

      /*
       * ── 任务简报（选了关卡时）──
       *
       * 关卡模式下**不再复用那一整套配置器**：人数、时代、尺寸、先手、模式、选卡
       * 全部由关卡决定，把它们灰一片放在这儿，玩家只会反复去点、反复想"是不是我漏了什么"。
       * 这里只回答三件事：**这是什么关、我要面对什么、还能改什么**。
       *
       * 简报展示额外扩展的摘要，修改时进入共享配置页。
       */
      const defense = musouDefenseInfo(config.level, mySeat);
      const sideOf = (p: PlayerId): string => {
        const troops = config.level?.deploy?.[p]?.length ?? 0;
        const cities =
          p === 'A'
            ? config.level?.map.citiesA.length ?? 0
            : p === 'B'
              ? config.level?.map.citiesB.length ?? 0
              : config.level?.seats?.cities?.[p as 'C' | 'D']?.length ?? 0;
        return `${seatLabel[p] ?? p}：${troops} 兵 · ${cities} 城`;
      };
      const others = activeSeats.filter(p => p !== mySeat);
      const extraPacks = extraPacksOf(config);
      const fixedLine = [
        `${eraDef(config.startEra).name}（开局 ${openingGold(config.startEra)} 金）`,
        `${config.level?.map.w}×${config.level?.map.h}`,
        `你执${seatLabel[mySeat] ?? mySeat}`,
        controls,
      ]
        .filter(Boolean)
        .join(' · ');

      const hardModeSection = (() => {
        const lv = config.level;
        if (!lv) return '';
        const lvChallenges = resolveLevelChallenges(lv);
        if (lvChallenges.length === 0) return '';
        const lvKey = progressKeyOfLevel(lv.id);
        /* 困难模式不再要求先通关普通模式：没通关也能直接勾选挑战开打 */
        const earned = earnedStarsOf(progress, lvKey, lv.musou ? lvChallenges : undefined);
        const gradeOfEarned = new Map(
          starGradesOf(progress, lvKey, lv.musou ? lvChallenges : undefined).map((g, i) => [i, g] as const),
        );
        const selected = new Set(config.levelChallenges ?? []);
        const validSelected = lvChallenges.filter((c) => selected.has(c.id));
        const newStarCount = validSelected.filter((c) => !earned.has(c.id)).length;
        const allSelected = validSelected.length === lvChallenges.length;
        /* 已亮的星带上材质（铜/银/金） */
        const headStars = lvChallenges
          .map((c, i) => {
            const lit = earned.has(c.id);
            const active = selected.has(c.id);
            const g = lit ? (gradeOfEarned.get(i) ?? 'bronze') : null;
            return `<span class="star${lit ? ' on is-' + g : ''}${active && !lit ? ' picking' : ''}">★</span>`;
          })
          .join('');
        /*
         * 勾选提示（2026-12-16）：一次通关达成的挑战数决定这次的星是什么材质
         * （1 铜 / 2 银 / 3 金）；已经拿过星的那几项不再算"新"——只用"没拿过的"算材质。
         * 所以勾 2 项、其中 1 项已拿过 → 这次只算 1 项新的 → 铜星。
         */
        const allEarnedGold = lvChallenges.length > 0 && lvChallenges.every((c) => earned.has(c.id))
          && starGradesOf(progress, lvKey, lv.musou ? lvChallenges : undefined).every((g) => g === 'gold');
        /* 这一局勾的项里只要有一项是已得的 → 不能把整组凑成新材质，只能按"新的那几项"算 */

        const cards = lvChallenges
          .map((c, idx) => {
            const isSel = selected.has(c.id);
            const isEarned = earned.has(c.id);
            const cardGrade = gradeOfEarned.get(idx) ?? 'bronze';
            const cardGradeWord = cardGrade === 'gold' ? '金' : cardGrade === 'silver' ? '银' : '铜';
            const tags = challengeModifierTags(c);
            const stateBadge = isEarned
              ? `<span class="challenge-badge is-earned">${isSel ? '已获星 · 复挑中' : `已获星 ${cardGradeWord}★`}</span>`
              : isSel
                ? `<span class="challenge-badge is-pick">本次挑战 +1 ★</span>`
                : `<span class="challenge-badge">1 ★</span>`;
            return `<button
              type="button"
              class="challenge-card${isSel ? ' is-selected' : ''}${isEarned ? ' is-earned' : ''}"
              role="checkbox"
              aria-checked="${isSel ? 'true' : 'false'}"
              data-challenge-id="${esc(c.id)}"
            >
              <span class="challenge-check" aria-hidden="true">
                <span class="challenge-star${isEarned ? ` is-earned is-${cardGrade}` : isSel ? ' is-pick' : ''}">★</span>
                <span class="challenge-tick">${isSel ? '✓' : ''}</span>
              </span>
              <span class="challenge-body">
                <span class="challenge-top">
                  <b>${esc(c.title)}</b>
                  ${stateBadge}
                </span>
                <span class="challenge-desc">${esc(c.desc)}</span>
                ${
                  tags.length > 0
                    ? `<span class="challenge-tags">${tags.map((t) => `<i class="challenge-tag">${esc(t)}</i>`).join('')}</span>`
                    : ''
                }
              </span>
            </button>`;
          })
          .join('');
        return `
            <section class="field level-hard-box is-open" data-hard-mode="open">
              <div class="level-hard-head">
                <div class="level-hard-title">
                  <span class="level-hard-stars" aria-label="已获 ${earned.size}/${lvChallenges.length} 星">${headStars}</span>
                  <b>困难模式</b>
                  <span class="level-hard-count">已获 ${earned.size}/${lvChallenges.length} ★</span>
                  ${
                    validSelected.length > 0
                      ? `<span class="level-hard-pick">已选 ${validSelected.length} 项${newStarCount > 0 ? `（可新亮 +${newStarCount} ★）` : ''}</span>`
                      : ''
                  }
                </div>
                <button type="button" class="btn btn-sm" data-act="challenge-all">${allSelected ? '取消全选' : '全选 3 星'}</button>
              </div>
              <div class="field-hint">可勾选 0~3 项困难通关要求叠加生效；每达成 1 项点亮 1 颗星，已获星级永久保留。<br>
                一次通关达成 1 项 = 铜星，2 项 = 银星，3 项 = 金星；高级星可替换低级星，低级星不会顶掉高级星。
                ${allEarnedGold ? '已拿满 3 金星。' : ''}</div>
              <div class="challenge-list">${cards}</div>
            </section>`;
      })();

      const preview = briefOpen && config.level?.musou ? previewMusou(config, currentSeed, mySeat) : '';
      const briefingView = `
            <section class="field level-brief">
              <div class="level-brief-name">${esc(config.level?.name ?? '')}</div>
              ${!objective || objective !== config.level?.brief ? `<div class="field-hint">${esc(config.level?.brief ?? '')}</div>` : ''}
              ${config.level?.musou ? '<button type="button" class="btn btn-sm" data-act="musou-guide">无双玩法引导</button>' : ''}
              ${!defense && config.level?.musou && config.level.musou.evolution !== 'legacy'
                ? '<div class="field-hint">无双模式下，击杀敌军可获得金币。选中守军查看进化树，同一处分叉只能选一条路线。</div>' : ''}
            </section>

            <section class="field exp-dock-section" aria-label="本关扩展">
              <button type="button" class="exp-entry exp-dock" data-act="configure-packs">
                <span class="exp-dock-lead">
                  <span class="exp-dock-title-row">
                    <span class="exp-entry-main">${extraPacks.length > 0 ? `本关扩展 · 已加 ${extraPacks.length} 项` : '本关扩展'}</span>
                    ${lockedRequire.size > 0 ? `<em class="exp-dock-count is-req">必开 ${lockedRequire.size}</em>` : ''}
                    ${extraPacks.length > 0 ? `<em class="exp-dock-count is-on">额外 ${extraPacks.length}</em>` : '<em class="exp-dock-count">默认配置</em>'}
                  </span>
                  <span class="exp-dock-chips">${
                    lockedRequire.size === 0 && extraPacks.length === 0
                      ? '<span class="exp-dock-empty">无额外扩展 · 可自由加装扩展改变体验与难度</span>'
                      : [
                          ...[...lockedRequire].map((id) => `<span class="exp-dock-chip is-req">${esc(nameOf(id))} · 必开</span>`),
                          ...extraPacks.map((id) => `<span class="exp-dock-chip">${esc(nameOf(id) === id ? '自定义扩展' : nameOf(id))}</span>`),
                        ].join('')
                  }</span>
                </span>
                <span class="exp-dock-cta">配置扩展 ▸</span>
              </button>
              ${expLockNote}
            </section>

            ${
              defense
                ? `<section class="field">
              <div class="field-label">无双 · 常规进攻共 ${defense.total} 波${defense.bonus ? ' · 满级加一波' : ''}</div>
              <div class="level-goal-lines">
                <div class="is-mine"><b>胜利</b>${esc(defense.victory)}。</div>
                <div><b>失败</b>${defense.defeat}。</div>
                ${!preview && config.level?.musou?.evolution !== 'legacy' ? '<div><b>进化</b>选中守军可查看进化树。进化不占行动，每次分叉只能选一条路线。</div>' : ''}
                ${defense.bonus ? `<div><b>加波</b>首名守军进化到满级，立刻追加 ${defense.bonus} 名新募民兵，每局一次。主动点杀新募民兵可继续攻击。</div>` : ''}
                ${preview || config.level?.musou?.revive === false ? '' : '<div><b>复活</b>点击城市，花双倍金币从初始兵种重新培养阵亡的开局守军。</div>'}
              </div>
              <div class="field-hint">城市不产金，守军可回城休整。${esc(defense.reward)}。守军进化到更高时代时，城市免费跟进（禁升时代时除外）。</div>
            </section>`
                : objective
                ? `<section class="field"><div class="field-label">胜利条件</div>
                   <div class="level-goal-lines"><div class="is-mine"><b>你</b>${esc(objective)}</div></div></section>`
                : (config.level?.goals ?? []).length > 0
                ? `<section class="field">
              <div class="field-label">目标</div>
              <div class="level-goal-lines">${(config.level?.goals ?? [])
                .map((g) => {
                  const seat = g.seat;
                  const mine = seat === mySeat;
                  return `<div class="${mine ? 'is-mine' : ''}"><b>${seatLabel[seat] ?? seat}</b>${esc(goalText(g, seat))}</div>`;
                })
                .join('')}</div>
            </section>`
                : ''
            }

            ${preview}
            ${hardModeSection}

            <section class="field">
              <div class="field-label">双方开局</div>
              <div class="level-balance">
                <div class="is-mine"><b>你</b><span>${sideOf(mySeat).replace(/^[^：]*：/, '')}</span></div>
                ${others.map((p) => `<div><b>${sideOf(p).split('：')[0]}</b><span>${sideOf(p).split('：')[1]}</span></div>`).join('')}
              </div>
            </section>

            <section class="field">
              <div class="field-label">这一关固定</div>
              <div class="field-hint">${fixedLine}</div>
              ${
                (config.level?.events ?? []).length > 0
                  ? `<div class="field-hint">这一关有 ${(config.level?.events ?? []).length} 个事件。</div>`
                  : ''
              }
            </section>`;

      /*
       * 战役页**始终**是战役页（2026-11-17）。
       *
       * 以前选了关就把这一页换成"简报"：侧栏那一项改名叫「简报」，玩家点错一关
       * 就再也找不到"人数 / 时代"在哪了。现在简报是个小窗口，战役页一直在原地。
       */
      const battleView = battleViewFull;

      /*
       * 地图页：选图与传图是同一件事的两头。
       *
       * 之前"上传"藏在上帝模式侧栏里，而"选图"在开局面板里——同一条流水线的
       * 两端被拆到两个互不相干的地方，玩家画完图得先想"我该去哪个面板"。
       * 现在合成一页：上面挑，下面传，传完那张图直接出现在上面的画廊里并被选中。
       */
      /*
       * 地图从「一栏」降成「一个小窗」（2026-11-17）。
       *
       * 只有自由对局才会选图，单开一栏等于让所有人每次开局都从它旁边经过。
       * 现在它挂在战役页「在哪张图上打」那一行的「换图」上，点开是个小窗口。
       *
       * 这里只产出**选**的一半；"传"那一半挪到「编辑器」页——那才是"做内容"的地方，
       * 和上传关卡放在一起（地图和关卡本来就是同一种交付物）。
       */
      const mapPickerView = `
        <div class="field-label">这一局的地图 <span class="field-hint">${mapHint}</span></div>
        <div class="map-gallery">
          <button type="button" class="map-card ${pickedMapId ? '' : 'active'}" data-map="" title="按种子每局生成">
            <span class="map-card-thumb is-random">随机</span>
            <b>随机地形</b>
            <i>按种子生成</i>
          </button>
          ${builtinCards
            .map((m) => mapCard(m.id, esc(m.name), `${m.w}×${m.h}`, mapThumbSvg(m, thumbCity), m.id === pickedMapId))
            .join('')}
        </div>
        <div class="field-hint">内置图是手摆的对称图，两边条件一样，不随机、不可改。选了固定地图，地貌 / 对称 / 尺寸 / 种子都不再起作用。</div>

        <div class="field-label" style="margin-top:16px">
          玩家上传 <span class="field-hint">${userCards.length > 0 ? `${userCards.length} 张，来自地图库` : '来自地图库'}</span>
          <button class="btn btn-sm" data-act="map-refresh" style="margin-left:auto">刷新</button>
        </div>
        ${
          userCards.length > 0
            ? `<div class="map-gallery">${userCards
                .map((m) =>
                  mapCard(
                    m.id,
                    esc(m.name),
                    `${m.w}×${m.h}`,
                    mapThumbSvg(m, thumbCity),
                    m.id === pickedMapId,
                    `${m.author ? ` · ${esc(m.author)}` : ''}${m.pending ? ' · 待审核' : ''}`,
                  ),
                )
                .join('')}</div>`
            : `<div class="field-hint">库里还没有公开的图。想传一张，去「编辑器」页的地图区——审核通过后所有人都能在这里选到它。</div>`
        }
        ${cloudNote ? `<div class="map-note">${esc(cloudNote)}</div>` : ''}
      `;



      const { w: width, h: height } = config.level?.map ?? config.fixedMap ?? { w: config.size, h: config.size };
      const needsLevel = tab === 'levels' && !config.level;
      const summary = needsLevel ? '请先选择一个已解锁的关卡' : `${config.level ? `关卡「${esc(config.level.name)}」 · ` : showCampaign ? campaignRuleName(config) + ' · ' : ''}${width} × ${height} · ${eraDef(config.startEra).name} · ${
        (config.playerCount ?? 2) > 2 ? `${config.playerCount} 人 · ` : ''
      }${config.level ? '关卡地图' : config.fixedMap ? esc(config.fixedMap.name) : '随机地形'}`;

      mask.innerHTML = `
        <div class="modal start-panel${compact && tab === 'battle' ? ' start-panel-compact' : ''}">
          <aside class="start-rail">
            <div class="start-brand">
              <b>时代与回旋镖</b>
              <span>回合制战棋</span>
            </div>
            <nav class="start-nav">
              <button class="start-nav-item ${tab === 'levels' ? 'active' : ''}" data-tab="levels">
                <b>${uiIcon('flag')}<span>关卡</span><em class="start-nav-pill">主推</em></b>
                <span>主线 · 教学 · 无双</span>
              </button>
              <button class="start-nav-item ${tab === 'battle' ? 'active' : ''}" data-tab="battle">
                <b>${uiIcon('swords')}<span>战役</span></b>
                <span>规则 · 时代 · 兵种</span>
              </button>
              <button class="start-nav-item start-expedition ${tab === 'expedition' ? 'active' : ''}" data-tab="expedition">
                <b>${uiIcon('flag')}<span>远征搜掠</span><em class="start-nav-pill is-accent">搜掠</em></b>
                <span>编队 · 搜箱 · 撤离</span>
              </button>
              <button class="start-nav-item ${tab === 'editor' ? 'active' : ''}" data-tab="editor">
                <b>${uiIcon('iso')}<span>编辑器</span></b>
                <span>关卡 · 地图</span>
              </button>
            </nav>
          </aside>

          <div class="start-col">
            <div class="modal-head${tab === 'battle' ? ' has-actions' : ''}">
              ${
                tab === 'battle'
                  ? levelOn
                    ? `<div><h2>任务简报</h2>
                       <p>地图、兵力与时代由关卡指定。</p></div>`
                    : `<div><h2>${compact ? '设置对局' : '战役'}</h2></div>
                       <button type="button" class="exp-head-btn${enabledCount > 0 ? ' is-on' : ''}" data-act="configure-packs-head">
                         <span>扩展配置</span><em>${enabledCount > 0 ? `${enabledCount}` : '原版'}</em>
                       </button>`
                  : tab === 'levels'
                    ? `<h2>关卡</h2>
                       <p>选择关卡（点击关卡卡片可在简报顶部配置扩展）</p>`
                    : tab === 'expedition'
                      ? `<h2>远征搜掠</h2>
                         <p>编队 · 搜箱 · 撤离</p>`
                      : `<h2>编辑器</h2>
                         <p>创建关卡与地图</p>`
              }
            </div>

            ${
              tab === 'expedition'
                ? `<div class="modal-body exp-embed-host" data-expedition-host></div>`
                : `<div class="modal-body">${
                    tab === 'battle' ? battleView : tab === 'editor' ? levelsView : storyView
                  }</div>
                   <div class="modal-foot start-foot">
                     <div class="start-summary">${summary}</div>
                     <div class="start-actions">
                       <button class="btn" data-act="cancel">取消</button>
                       ${
                         config.level
                           ? `<button class="btn btn-primary" data-act="confirm-level">确定</button>`
                           : `<button class="btn btn-primary" data-act="start" ${needsLevel ? 'disabled' : ''}>${tab === 'battle' ? battleAction : '开始对局'}</button>`
                       }
                     </div>
                   </div>`
            }
          </div>

          ${
            poolOpen
              ? `<div class="pool-layer" role="dialog" aria-modal="true" aria-label="兵种池">
                   <div class="pool-head">
                     <div class="pool-head-text">
                       <b>兵种池</b>
                       <span>${poolHint} —— 关掉的兵这一局造不出来</span>
                     </div>
                     <button class="btn btn-sm btn-primary" data-act="unit-pool-close">完成</button>
                   </div>
                   <div class="pool-body">${unitGroups}</div>
                   <div class="pool-foot">
                     <button class="btn btn-sm" data-act="unit-pool-all">全选</button>
                     <button class="btn btn-sm" data-act="unit-pool-base">只留本体</button>
                     <span class="field-hint">带「扩」的是扩展 / 自定义兵种：勾了对应的包就自动在池子里，不想用才在这里关；虚线框＝这一局关掉了。</span>
                   </div>
                 </div>`
              : ''
          }
          ${
            /*
             * 选地图的小窗口。只有自由对局会用到它，所以不进导航——
             * 战役页「在哪张图上打」那一行的「换图」点开就是这里。
             */
            mapPickOpen
              ? `<div class="picker-layer" data-picker="map" data-act="map-pick-backdrop" role="dialog" aria-modal="true" aria-label="选地图">
                   <div class="picker-card">
                     <div class="picker-head">
                       <b>选一张地图</b>
                       <span class="field-hint">点一张就选中，关掉窗口回战役页</span>
                       <button class="btn btn-sm" data-act="pick-map-close">关闭</button>
                     </div>
                     <div class="picker-body">${mapPickerView}</div>
                   </div>
                 </div>`
              : ''
          }
          ${
            /*
             * 任务简报小窗口。和选图窗口共用 `.picker-*` 那一套——都是"盖上来看
             * 一眼、决定完就走"的层，没必要各写一份样式。
             */
            briefOpen && config.level
              ? `<div class="picker-layer" data-picker="brief" data-act="brief-backdrop" role="dialog" aria-modal="true" aria-label="任务简报">
                   <div class="picker-card">
                     <div class="picker-head">
                       <b>任务简报</b>
                       <span class="field-hint">${esc(config.level.name)} —— 看一眼要求，挑好扩展再开始</span>
                     </div>
                     <div class="picker-body">${briefingView}</div>
                     <div class="picker-foot">
                       <button class="btn" data-act="brief-cancel">取消</button>
                       <button class="btn btn-primary" data-act="start">${(() => {
                         const n = activeChallengesOfConfig(config).length;
                         return n > 0 ? `开始困难挑战（★×${n}）` : '开始对局';
                       })()}</button>
                     </div>
                   </div>
                 </div>`
              : ''
          }
          <input type="file" data-field="map-file" accept=".json,.txt,application/json,text/plain" hidden />
          ${packLayer}
        </div>
      `;

      /*
       * 入场动画只在**真正打开**的那一次播。
       *
       * 面板是整块 innerHTML 换的：点一个时代、切一页、贴图加载完成都会调 paint()，
       * 新插入的 .modal 会重新走一遍 ui-pop-in——看起来就是"点一下弹窗自己刷新了"。
       * 所以重绘出来的节点一律标 no-enter；打开时那次 paint(true) 才留着动画，
       * 而且动效选了「减少」时同样不播。
       */
      if (!enter || !uiMotionAllowed(mask)) {
        mask.querySelector('.modal')?.classList.add('no-enter');
      }

      /*
       * 把滚动位置与焦点搬回重绘前的状态。
       *
       * ── 为什么要等一帧（2026-12-06，用户反复报的"点关卡滚动条弹回左边"）──
       *
       * 原来是 `mask.innerHTML = ...` 之后**立刻**设 `scrollLeft`。
       * 那一刻浏览器还没做布局：新插进来的路线图 `scrollWidth` 还是 0，
       * 于是把 `scrollLeft = 300` 夹成 0 —— 值就这么被丢掉了。
       *
       * 之前几轮一直没查出来，是因为 **jsdom 不做布局**：`scrollWidth`
       * 恒为 0、`scrollLeft` 设多少读多少，测试里永远是"对的"。
       * 只有真浏览器会夹。
       *
       * 修法：设两次。
       *   · 第一次**同步**设——大多数重绘在同一个任务里就完成了布局，
       *     这一次就够，而且不会闪；
       *   · 第二次放进 `requestAnimationFrame`——贴图、字体这类
       *     异步撑开宽度的东西布局完再补一次，兜住"第一帧宽度还不够"的情况。
       *     补的时候再读一次当前值：用户可能已经自己拖动过了，
       *     那就别把他的操作擦掉。
       */
      const boxes = chapterBoxes();
      const restoreScroll = () => {
        const body = mask.querySelector<HTMLElement>('.modal-body');
        if (body) {
          /*
           * 直接写。浏览器自己会把超出的值夹到"实际能滚到的最远处"，
           * 那是最合理的降级（内容变短了，就滚到新的底部）。
           *
           * 第一版在这里加了 `scrollWidth >= clientWidth + prev` 的守卫，
           * 想"只在确实能滚那么远时才写"——但**在没做布局的环境里
           * （jsdom）这两个值都是 0**，守卫永远不成立，位置一次都没恢复。
           * 那就是从"可能被夹"变成了"一定不写"，更糟。
           */
          body.scrollLeft = prevScrollLeft;
          body.scrollTop = prevScrollTop;
        }
        const pool = mask.querySelector<HTMLElement>('.pool-body');
        if (pool) pool.scrollTop = prevPoolScroll;
        const picker = mask.querySelector<HTMLElement>('.picker-body');
        if (picker) picker.scrollTop = prevPickerScroll;
        boxes.forEach((box, i) => {
          if (box) box.scrollLeft = chapterScroll[i] ?? 0;
        });
      };
      restoreScroll();
      /*
       * ── 关卡页滚动时，把位置存下来（2026-12-08）─────────────────
       *
       * 用户原话：「路线图不会记忆上次进来的位置，导致我每次都要滑到底。」
       *
       * 上面 `restoreScroll` 只解决"同一次打开里重绘不跳"。
       * 要跨"关面板 → 重开"还记得，就得在**用户滚动的时候**存一份。
       *
       * 只存关卡页：战役页的滚动位置没意义（内容就一屏），
       * 存了反而会和关卡页抢同一个键。
       */
      if (tab === 'levels') {
        const bodyEl = mask.querySelector<HTMLElement>('.modal-body');
        if (bodyEl) {
          /* passive：纯记录，不阻止默认滚动，不影响手感 */
          bodyEl.addEventListener('scroll', () => saveLevelsScroll(bodyEl.scrollTop), {
            passive: true,
          });
        }
        boxes.forEach((box, i) => {
          if (!box) return;
          box.addEventListener('scroll', () => {
            if (!mask.contains(box)) return;
            chapterScroll[i] = box.scrollLeft;
            saveChapterScroll(chapterScroll);
          }, { passive: true });
        });
      }
      /*
       * 一帧之后再补一次。用 `requestAnimationFrame` 而不是 `setTimeout`：
       * 它保证在布局之后、绘制之前跑，写在里面的滚动位置不会闪。
       *
       * 补的时候**先看用户有没有自己动过**——动过就不覆盖，
       * 否则"点完关卡马上拖滚动条"会被这次补写拉回去。
       */
      const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : null;
      if (raf) {
        const bodyNow = mask.querySelector<HTMLElement>('.modal-body');
        const before = boxes.map((box) => box?.scrollLeft);
        const top = bodyNow?.scrollTop;
        const left = bodyNow?.scrollLeft;
        raf(() => {
          if (!bodyNow?.isConnected || bodyNow.scrollTop !== top || bodyNow.scrollLeft !== left) return;
          if (!boxes.some((box, i) => box?.scrollLeft !== before[i])) restoreScroll();
        });
      }
      if (prevFocus) {
        mask.querySelector<HTMLElement>(prevFocus)?.focus({ preventScroll: true });
      }
      unmountExpedition?.();
      unmountExpedition = null;
      if (packOpen && tab === 'expedition') {
        const host = mask.querySelector<HTMLElement>('[data-expedition-packs]')!;
        if (opts.mountExpeditionPacks) opts.mountExpeditionPacks(host);
        else host.textContent = '请在远征营地中配置扩展。';
      }
      if (tab === 'expedition' && !unmountExpedition) {
        const host = mask.querySelector<HTMLElement>('[data-expedition-host]')!;
        const mounted = opts.mountExpedition?.( 
          host, () => close(null), () => close('expedition-entered'), () => { packOpen = true; packDirty = true; expNote = ''; expNoteIsBad = false; paint(); },
        );
        if (typeof mounted === 'function') unmountExpedition = mounted;
        else if (mounted === 'unavailable') {
          host.innerHTML = '<p role="alert">无法读取远征存档，请检查浏览器存储权限后重试。</p><button class="btn" data-act="cancel">返回首页</button>';
        } else close('expedition');
      }
    };

    /*
     * ── 按住空白处拖动路线图（2026-12-07，用户提的）────────────────────
     *
     * 用户原话：「关卡路线图现在还靠滑动条拖动，也不符合玩家习惯，
     * 玩家习惯直接鼠标拖动空白处来拖动路线图。」
     *
     * ── 三个必须注意的点 ──────────────────────────────────────────
     *
     * ① **只有按在空白处才拖。** 按在关卡卡片上要照常"选关"，
     *    如果那里也开始拖，点关卡的手感会变成"拖一下就没了"。
     *    判据是 `e.target.closest('.chapter-node')`——卡片和它的子元素都算。
     *
     * ② **只拖横向**（路线图是横向滚的，竖向没内容）。
     *
     * ③ **拖过之后要吃掉那一次 click。** 拖动结束时鼠标一定停在某处，
     *    浏览器会补一个 click；不拦的话"拖动 → 松手"会顺手选中一个关卡，
     *    玩家会觉得"我只是想看看右边"。
     *
     * `pointerdown` 而不是 `mousedown`：触屏和手写笔走同一套。
     */
    mask.addEventListener('pointerdown', (e) => {
      const box = (e.target as HTMLElement | null)?.closest<HTMLElement>('.chapter-scroll');
      if (!box) return;
      /* 按在关卡卡片上 → 那是"选关"，不是拖动 */
      if ((e.target as HTMLElement | null)?.closest('.chapter-node')) return;
      if (e.button !== 0) return;
      /*
       * 内容没超出容器时不需要拖（也不该吃掉点击）。
       * 用 `scrollWidth > clientWidth + 1` 判：浮点宽度会有零点几的误差。
       */
      if (box.scrollWidth <= box.clientWidth + 1) return;

      const startX = e.clientX;
      const startLeft = box.scrollLeft;
      let dragging = false;
      box.classList.add('is-dragging');

      const move = (ev: PointerEvent) => {
        const dx = ev.clientX - startX;
        /* 走够 4px 才算拖——不然"手抖一下"会把点击变成拖动 */
        if (!dragging && Math.abs(dx) < 4) return;
        dragging = true;
        box.scrollLeft = startLeft - dx;
      };
      const up = () => {
        box.classList.remove('is-dragging');
        box.removeEventListener('pointermove', move);
        box.removeEventListener('pointerup', up);
        box.removeEventListener('pointercancel', up);
        if (!dragging) return;
        /*
         * 吃掉紧接着的那次 click。`{ capture: true, once: true }`：
         * 捕获阶段先于卡片自己的 click 处理，一次就够。
         */
        const eat = (ev: MouseEvent) => {
          ev.stopPropagation();
          ev.preventDefault();
        };
        mask.addEventListener('click', eat, { capture: true, once: true });
        /* 万一这次没有 click（比如松手在窗口外），下一帧把监听撤掉，别留后患 */
        setTimeout(() => mask.removeEventListener('click', eat, { capture: true } as EventListenerOptions), 0);
        dragging = false;
      };
      box.addEventListener('pointermove', move);
      box.addEventListener('pointerup', up);
      box.addEventListener('pointercancel', up);
    });

    mask.addEventListener('click', (e) => {
      const target = e.target as HTMLElement;
      const delUserPreset = target.closest<HTMLElement>('[data-del-user-preset]')?.dataset.delUserPreset;
      if (delUserPreset) {
        e.stopPropagation();
        saveUserPresets(loadUserPresets().filter((p) => p.id !== delUserPreset));
        toast('已删除自定义预设');
        paint();
        return;
      }
      const userPresetId = target.closest<HTMLElement>('[data-user-preset]')?.dataset.userPreset;
      if (userPresetId) {
        const found = loadUserPresets().find((p) => p.id === userPresetId);
        if (found) {
          applyBattlePreset({ startEra: found.startEra, size: found.size, aiOpponent: found.aiOpponent,
            aiLevel: found.aiLevel, expansionIds: found.expansionIds });
          appliedPreset = { id: `user:${found.id}`, settings: presetSettings() };
          expNote = '';
        expNoteIsBad = false;
          paint();
          return;
        }
      }
      if (target.closest<HTMLElement>('[data-act="save-user-preset"]')) {
        const list = loadUserPresets();
        const defName = `${eraDef(config.startEra).short} ${config.size}×${config.size} #${list.length + 1}`;
        const rawName = (typeof window.prompt === 'function' ? window.prompt('给这套自定义预设起个名字：', defName) : defName)?.trim();
        if (!rawName) return;
        const nextItem: UserSavedPreset = {
          id: `${Date.now().toString(36)}`,
          name: rawName.slice(0, 16),
          startEra: config.startEra,
          size: config.size,
          aiOpponent: Boolean(config.aiOpponent),
          aiLevel: config.aiLevel === 'basic' || config.aiLevel === 'tactic' ? config.aiLevel : 'advanced',
          expansionIds: [...config.expansionIds],
        };
        saveUserPresets([nextItem, ...list].slice(0, 6));
        appliedPreset = { id: `user:${nextItem.id}`, settings: presetSettings() };
        toast(`已保存预设「${nextItem.name}」`);
        paint();
        return;
      }
      const preset = target.closest<HTMLElement>('[data-preset]')?.dataset.preset;
      const spec = BATTLE_PRESETS.find(p => p.id === preset);
      if (spec) {
        choosePreset(spec);
        expNote = '';
        expNoteIsBad = false;
        poolView = null;
        resetScroll = true;
        paint();
        return;
      }

      // 点在小窗口的遮罩上＝关掉它（点在卡片里不算，卡片是它的子元素）
      if ((target as HTMLElement).dataset?.act === 'brief-backdrop') {
        briefOpen = false;
        tab = 'levels';
        paint();
        return;
      }
      if ((target as HTMLElement).dataset?.act === 'map-pick-backdrop') {
        mapPickOpen = false;
        paint();
        return;
      }
      if ((target as HTMLElement).dataset?.act === 'packs-backdrop') {
        packOpen = false;
        packDirty = true;
        paint();
        return;
      }
      if (target === mask) {
        // 兵种池盖在面板上：这时候点外面是"关掉这一层"，而不是把整个开局
        // 设置也一起关掉——两百多个兵种还没看完就被弹出去，得重来一遍。
        if (poolOpen) {
          poolOpen = false;
          paint();
          return;
        }
        close(null);
        return;
      }

      // 关卡栏的分章折叠（2026-12-05：章是按数据来的，key 就是章 id）
      const foldBtn = target.closest<HTMLElement>('[data-fold]');
      if (foldBtn?.dataset.fold) {
        const key = foldBtn.dataset.fold;
        /*
         * 默认是"展开"，所以没记过的章第一次点要变成"收起"。
         * 写成 `!(folded[key] ?? true)` 而不是 `!folded[key]`：
         * 后者在 undefined 上取反会得到 true，第一次点反而"展开"一次，看起来没反应。
         */
        folded[key] = !(folded[key] ?? true);
        // 折叠本身没有副作用，点了就记（和页签落点不同，那个只记"真的开局"那次）
        saveFoldedChapters(folded);
        paint();
        return;
      }

      const expPresetBtn = target.closest<HTMLElement>('[data-exp-preset]');
      if (expPresetBtn?.dataset.expPreset) {
        const presetId = expPresetBtn.dataset.expPreset;
        const presetMap: Readonly<Record<string, readonly string[]>> = {
          classic: [...DEFAULT_CONFIG.expansionIds],
          historical: [...DEFAULT_CONFIG.expansionIds, 'era-arms', 'naval', 'air', 'pack-contemporary', 'seasons'],
          fantasy: [...DEFAULT_CONFIG.expansionIds, 'fantasy', 'seasons'],
          xianxia: [...DEFAULT_CONFIG.expansionIds, 'cultivation', 'dark-turmoil'],
          scifi: [...DEFAULT_CONFIG.expansionIds, 'pack-contemporary', 'space-age', 'containment'],
          ...(isBetaChannel()
            ? { 'beta-lab': [...DEFAULT_CONFIG.expansionIds, 'pack-contemporary', 'city-works', 'armor-era7', 'armor-era8'] }
            : {}),
        };
        const rawIds = presetMap[presetId];
        if (rawIds) {
          const forbid = config.level?.expansions?.forbid ?? [];
          const next = expandPrerequisites([...requiredPacks()], forbid);
          for (const id of rawIds) {
            if (forbid.includes(id) || next.includes(id)) continue;
            if (conflictsWith(next, id).length > 0) continue;
            const added = expandPrerequisites([id], forbid).filter((p) => !next.includes(p));
            if (added.some((p) => forbid.includes(p) || conflictsWith(next, p).length > 0)) continue;
            next.push(...added);
          }
          const prevSet = new Set(config.expansionIds);
          const nextSet = new Set(next);
          for (const removed of prevSet) {
            if (nextSet.has(removed)) continue;
            const gone = new Set((expansionById(removed)?.units ?? []).map((u) => u.id));
            if (gone.size > 0) {
              config.disabledUnits = (config.disabledUnits ?? []).filter((x) => !gone.has(x));
            }
          }
          config.expansionIds = next;
          const available = mapStylesFor(config.expansionIds);
          if (!available.some((st) => st.id === (config.mapStyle ?? 'random'))) {
            config.mapStyle = 'random';
          }
          const ceilingNow = eraCeilingFor(config.expansionIds);
          if (config.startEra > ceilingNow) config.startEra = ceilingNow;
          poolView = null;
          expNote = '';
          paint();
        }
        return;
      }
      const expCatBtn = target.closest<HTMLElement>('[data-exp-cat]');
      if (expCatBtn?.dataset.expCat) {
        packCat = expCatBtn.dataset.expCat;
        paint();
        return;
      }
      const expRemoveBtn = target.closest<HTMLElement>('[data-exp-remove]');
      if (expRemoveBtn?.dataset.expRemove) {
        closePackCascade(expRemoveBtn.dataset.expRemove);
        paint();
        return;
      }
      if (target.closest('[data-act="clear-extra-packs"]')) {
        const forbid = config.level?.expansions?.forbid ?? [];
        const keep = expandPrerequisites([...requiredPacks()], forbid);
        const keepSet = new Set(keep);
        const gone = new Set(
          config.expansionIds
            .filter((id) => !keepSet.has(id))
            .flatMap((id) => (expansionById(id)?.units ?? []).map((u) => u.id)),
        );
        if (gone.size > 0) {
          config.disabledUnits = (config.disabledUnits ?? []).filter((x) => !gone.has(x));
        }
        config.expansionIds = keep;
        reconcileAfterPackChange();
        rememberFreePacks();
        expNote = '已清空全部额外扩展。';
        expNoteIsBad = false;
        paint();
        return;
      }
      if (target.closest('[data-act="configure-packs"]') || target.closest('[data-act="configure-packs-head"]')) {
        openPacks();
        return;
      }
      if (target.closest('[data-act="clear-pack-level"]')) {
        selectLevel(null);
        expNote = '';
        paint();
        return;
      }
      if (target.closest('[data-act="packs-done"]')) {
        packOpen = false;
        packDirty = true;
        paint();
        return;
      }
      // 左侧导航：换页就是换一屏内容，滚动位置跟着归零
      const tabBtn = target.closest<HTMLElement>('[data-tab]');
      if (tabBtn?.dataset.tab) {
        const t = tabBtn.dataset.tab;
        // 白名单要跟着导航一起长：新加的页漏在这里，点了会掉回「战役」
        const next = t === 'levels' ? 'levels' : t === 'expedition' ? 'expedition' : t === 'editor' ? 'editor' : 'battle';
        if (next === tab) return;
        /*
         * **进「战役」页 = 我要自己定规则，关卡清掉**（2026-12-06）。
         *
         * 以前这件事是关卡页顶上一张「自由对局」卡干的，那张卡已经删了。
         * 现在只剩这一个入口，**它同时是"退出已选关卡"的唯一显式出口**——
         * 所以要在这里清，而不是只切页。
         *
         * 为什么必须清而不是留着：战役页一显示关卡局的只读配置（人数"由关卡决定"、
         * 尺寸锁死），玩家站在这儿却改不了，还得想办法回关卡页退关。
         * 清掉之后战役页就是它本来的样子——一份能随便改的自由对局设置。
         *
         * 清空走 `applyLevelToConfig(config, null)`，和原来那个按钮同一条路：
         * 关卡带进来的地图、兵力、时代都由它统一还原，不在这里手写第二份。
         */
        if (next === 'battle' || next === 'levels' || next === 'editor') {
          selectLevel(null);
          briefOpen = false;
        }
        tab = next;
        resetScroll = true;
        paint();
        return;
      }

      /*
       * 关卡编辑器的入口只有这一处（选关页）。三个动作分开写，因为它们的副作用不同：
       *   · 新建 → 不预先建关卡，存了才有（关掉不留下垃圾）；
       *   · 编辑/复制 → 内置关卡先拷一份再进编辑器，不让人手滑改掉孤城；
       *   · 删除 → 只删本机这一份，已存的对局跑的是快照，不受影响。
       *
       * 三个动作都是"关闭编辑器时才刷新面板"：编辑器存完不关窗，
       * 中途就让面板重排的话，`config.level` 会跟着半成品闪来闪去。
       */
      const afterEditor = (r: { saved: boolean; level?: LevelDef }): void => {
        if (r.saved && r.level) {
          // 从注册表重新取一份：编辑器保存的是"新版本"，直接用它也行，
          // 但注册表里那份才是后续 `levelById` 能查到的，别让两处不一致
          const picked = levelById(r.level.id) ?? r.level;
          selectLevel(picked);
        }
        paint();
      };

      if (target.closest('[data-level-manage]')) {
        openLevelManager({
          onClose: (changed) => {
            // 关掉时如果动过（改名/删除/导入），把选中的那份按 id 重新对一次：
            // 删掉的那张要退出选中，改名的要显示新名字
            if (changed && config.level && isUserLevelId(config.level.id)) {
              const fresh = levelById(config.level.id);
              if (fresh) config.level = fresh;
              else selectLevel(null);
            }
            paint();
          },
        });
        return;
      }

      if (target.closest('[data-cloud-levels]')) {
        paint();
        void listSharedLevels().then((r) => {
          paint();
          toast(
            r.ok
              ? r.levels.length > 0
                ? `已拉到 ${r.levels.length} 张云端关卡`
                : '云端关卡库是空的（还没人上传，或都还没放行）'
              : `拉取失败：${r.reason ?? '网络不通'}`,
          );
        });
        return;
      }

      if (target.closest('[data-level-new]')) {
        // 不传 level = 编辑器自己给一张能开打的模板（关掉不留垃圾）
        openLevelEditor({ onClose: afterEditor, onTryPlay: startWithLevel });
        return;
      }

      if (target.closest('[data-level-edit]') && config.level) {
        const src = config.level;
        // 内置关卡：先复制成自己的再进编辑器（不复制就没得存，只读）
        openLevelEditor({
          level: isUserLevelId(src.id) ? levelById(src.id) ?? src : cloneAsUserLevel(src),
          onClose: afterEditor,
          onTryPlay: startWithLevel,
        });
        return;
      }

      if (target.closest('[data-level-del]') && config.level) {
        const id = config.level.id;
        if (window.confirm(`删掉「${config.level.name}」？这只删本机这一份，已经存下来的对局不受影响。`)) {
          deleteUserLevel(id);
          selectLevel(null);
          paint();
        }
        return;
      }

      // 困难模式：勾选/取消单项挑战（不要求先通关普通模式）
      const chalBtn = target.closest<HTMLElement>('[data-challenge-id]');
      if (chalBtn?.dataset.challengeId && config.level) {
        const all = resolveLevelChallenges(config.level);
        const id = chalBtn.dataset.challengeId;
        const set = new Set(config.levelChallenges ?? []);
        if (set.has(id)) set.delete(id);
        else set.add(id);
        const next = all.map((c) => c.id).filter((cid) => set.has(cid));
        config.levelChallenges = next.length > 0 ? next : undefined;
        paint();
        return;
      }

      const levelBtn = target.closest<HTMLElement>('[data-level]');
      if (levelBtn) {
        const id = levelBtn.dataset.level ?? '';
        /*
         * 云端关卡**不在 `allLevels()` 里**（那个注册表只放内置关卡和"我的关卡"）。
         * 原来这里只查它，于是点云端卡片永远查到 null → 被当成"自由对局"，
         * 玩家点了半天等于没选（2026-11-16 用户报的就是这个）。
         * 云端关卡去缓存里补一次；`cloud:` 前缀保证不会和本机关卡撞 id。
         *
         * **查不到（`picked` 为 null）只可能意味着关卡数据坏了**——2026-12-06 删掉
         * 「自由对局」那张 `data-level=""` 卡之后，界面上再没有"点了等于取消"的按钮。
         * 所以这里不做任何补救（不切页、不清关卡），当成没点处理，别顺手把人送走。
         */
        const picked = id
          ? (allLevels().find((l) => l.id === id) ?? cachedCloudLevels().find((l) => l.id === id) ?? null)
          : null;
        if (!picked) return;
        selectLevel(picked);
        /*
         * **双击直接进简报**（2026-12-05，用户提的）。
         *
         * 原来选一关要点两下：点节点、再把鼠标挪到下面点「确定」。
         * 现在第二下双击就在原地把简报打开，鼠标不用跑远。
         *
         * 为什么不动"单击"：单击是"选中"，玩家可能只是想看看这一关的扩展限制，
         * 也可能选完要点「确定」。单击就跳简报会让"只是看看"变得很难。
         */
        /*
         * 判"双击"**不能靠 `e.detail`**：第一次点击里我们调了 `paint()`，
         * 整块 DOM 被换掉了，第二次点击落在**新的元素**上，
         * 浏览器的双击计数会重置，`detail` 到不了 2。
         * 所以自己记一笔"上一次点的是哪个节点、什么时候"，两个条件都对才算双击。
         */
        // 取事件发生的时间。重绘或主线程排队不应把一次双击拆成两次单击。
        const elapsed = e.timeStamp - lastNodeClick.at;
        const isDouble = lastNodeClick.id === picked.id && elapsed >= 0 && elapsed < 450;
        lastNodeClick = isDouble ? { id: '', at: 0 } : { id: picked.id, at: e.timeStamp };
        if (isDouble) {
          briefOpen = true;
        }
        paint();
        return;
      }

      /*
       * 多席位局：点某一席，翻转"真人 / 电脑"。
       *
       * 多人局出现。两家局用上面那三个档——那里的组合是玩家真正会选的，
       * 列成"每一席一个开关"反而更难用。
       */
      const seatBtn = target.closest<HTMLElement>('[data-ai-seat]');
      if (seatBtn?.dataset.aiSeat) {
        const seat = seatBtn.dataset.aiSeat as PlayerId;
        const cur = new Set(configuredAiSeats(config));
        if (cur.has(seat)) cur.delete(seat);
        else cur.add(seat);
        // 按席位顺序存，存档和报告里读起来才不会随点击顺序变
        config.aiSeats = PLAYER_ORDER.slice(0, config.playerCount ?? 2).filter(p => cur.has(p));
        paint();
        return;
      }

      // 人数：三家四家一律全真人，顺手把互斥的开关关掉——
      // 留一个"开着但不生效"的开关，比没有这个开关更让人费解。
      const playersBtn = target.closest<HTMLElement>('[data-players]');
      if (playersBtn?.dataset.players) {
        const n = Number(playersBtn.dataset.players);
        config.playerCount = (n >= 5 && n <= 6 ? n : n === 3 ? 3 : n === 4 ? 4 : 2) as SeatCount;
        /*
         * 改人数＝脱离关卡。
         *
         * 关卡规定了"几家"和"谁托管"，面板再改就会和它打架。与其做出一个
         * "看着是两家、实际建三家"的面板，不如老老实实退回自由对局——
         * 这也正好是玩家想做的事：他要自己调，那就不该还在关卡里。
         */
        config.level = undefined;
        config.levelChallenges = undefined;
        if ((config.playerCount ?? 2) > 2) {
          config.aiOpponent = false;
          config.aiAlly = false;
          // 三家四家：从"全真人"起步，谁要电脑得自己去点那一席
          // （不清空的话，上一局两家局留下的 ['A','B'] 会让三家局一开局就有两个电脑）
          config.aiSeats = [];
          // 指挥官模式**留着**：多人局也能用（每一方只排生产序列，其余交给 AI）。
          // 以前这里一起关掉，是因为 AI 只认一个对手——那条限制已经放开。
          config.draftMode = false;
          // 沙盒面板是按"两边"写的（摆给红方/摆给蓝方、交给 AI 同时操两边），
          // 三家四家局里没有对应物，索性一起关掉
          config.godMode = false;
          // 城门只有两个：多人局用不了固定地图，清掉免得带着上一局的选择进场
          config.fixedMap = undefined;
          // 正好停在"这个时代的默认尺寸"上＝玩家还没自己挑过，就顺手放大到 16×16：
          // 12×12 上四家各占一角，开局就走不动。玩家自己挑过的尺寸一律不动。
          if (config.size === DEFAULT_SIZE_FOR_ERA(config.startEra)) {
            config.size = Math.max(config.size, 16);
          }
          /*
           * 双城市开局开着的时候再抬一道：三家的最小边是 16、四家是 20（四家走田字，
           * 每块都得单独放下一对基地）。这里不抬的话，面板上写着 16×16、
           * 实际开局被 setup 悄悄拉成 20×20——尺寸显示和真打的那张图对不上。
           */
          if (config.twoCities) {
            const need = twoCityMinSize(2, config.playerCount === 4 ? 4 : 3);
            if (config.size < need) config.size = need;
          }
          /* 5/6 家：**单城**随机图要求足够大（20 以上才放得开一圈城 + 团块）；
           * 手绘固定图有自己的尺寸，不动。双城市不适用于 5/6（上面 >4 时已关）。 */
          if (config.playerCount > 4) {
            config.twoCities = false;
            if (config.size < 20 && !config.fixedMap) {
              config.size = Math.max(config.size, 20);
            }
          }
        }
        // 回到两人局：双城市开局这个开关不适用（两家本来就两座城），顺手关掉
        if (config.playerCount === 2) {
          config.twoCities = false;
          /*
           * 托管交回上面那三个档（热座 / 人机 / 双 AI）。
           *
           * 必须清成 undefined 而不是 []：`[]` 的意思是"全是真人"，
           * 会把玩家刚点的「人机对战」压掉——面板显示人机对战、进去却两边都是人。
           */
          config.aiSeats = undefined;
        }
        paint();
        return;
      }

      // 双城市开局：切换 + 自动把棋盘抬到能放下八座城的尺寸
      const twoBtn = target.closest<HTMLElement>('[data-two-cities]');
      if (twoBtn) {
        config.twoCities = !(config.twoCities === true);
        if (config.twoCities) {
          // 最小边长跟"几家"有关（三家走外圈环、四家走田字四区），式子只有 mapgen 那一份
          const need = twoCityMinSize(2, config.playerCount === 4 ? 4 : 3);
          if (config.size < need) config.size = need;
        }
        paint();
        return;
      }

      const firstBtn = target.closest<HTMLElement>('[data-first]');
      if (firstBtn?.dataset.first) {
        const v = firstBtn.dataset.first;
        config.firstSide = v === 'B' ? 'B' : v === 'random' ? 'random' : 'A';
        paint();
        return;
      }

      const aiBtn = target.closest<HTMLElement>('[data-ai]');
      if (aiBtn?.dataset.ai !== undefined) {
        const mode = aiBtn.dataset.ai;
        config.aiAlly = mode === '2';
        config.aiOpponent = mode === '1' || mode === '2';
        /*
         * 这两个档说的就是"两边怎么分"，所以要把通用写法（`aiSeats`）清掉，
         * 交给它们自己决定。
         *
         * 不清的话会出一个很隐蔽的毛病：从关卡退出来（关卡把 `aiSeats` 设成了
         * `['B']`）、点「双人热座」、开局——**对面还是电脑**，因为 `aiSeats` 优先。
         */
        config.aiSeats = undefined;
        // 指挥官模式保留：双 AI 观战时两边都受"一回合一个兵"的限制，
        // 这正是用来量"这套限制下 AI 到底能打成什么样"的场景。
        paint();
        return;
      }

      const rebuildMode = target.closest<HTMLElement>('[data-rebuild-mode]')?.dataset.rebuildMode;
      if (rebuildMode && supportsCampaignV2(config)) {
        if (rebuildMode === 'v2') config.campaignV2 = true;
        else delete config.campaignV2;
        paint();
        return;
      }

      const draftBtn = target.closest<HTMLElement>('[data-draft-mode]');
      if (draftBtn?.dataset.draftMode) {
        config.draftMode = draftBtn.dataset.draftMode === 'on';
        // 沙盒是"随手摆兵"的地方，跟"这一局只能造选到的兵"正好相反
        if (config.draftMode && config.godMode) {
          config.godMode = false;
          config.commanderMode = false;
        }
        paint();
        return;
      }

      // 两档时限分开存：禁用和选人的节奏不一样，共用一个旋钮必然其中一头难受
      const banBtn = target.closest<HTMLElement>('[data-draft-ban]');
      if (banBtn?.dataset.draftBan) {
        config.draftBanMs = Number(banBtn.dataset.draftBan);
        paint();
        return;
      }
      const pickBtn = target.closest<HTMLElement>('[data-draft-pick]');
      if (pickBtn?.dataset.draftPick) {
        config.draftPickMs = Number(pickBtn.dataset.draftPick);
        paint();
        return;
      }

      const roleBtn = target.closest<HTMLElement>('[data-role]');
      if (roleBtn?.dataset.role) {
        const role = roleBtn.dataset.role;
        config.commanderMode = role === 'commander';
        config.godMode = role === 'god';
        /*
         * 两人局：指挥官模式必须对着 AI 打——热座两边都是人，就没人执行战术了。
         * 多人局不一样：AI 只替**排了队列的那一方**执行，其余席位照旧由人操作，
         * 所以这里不能顺手把 aiOpponent 打开（那会在面板上留下一个不生效的开关）。
         */
        if (config.commanderMode && (config.playerCount ?? 2) <= 2) {
          config.aiOpponent = true;
          config.aiAlly = false;
          config.aiSeats = undefined;
        }
        // 上帝模式是纯单人沙盒：两边都由玩家摆，托管开关留着只会
        // 让某一方在开局就自己跑起来，"摆完再看"这件事就做不到了
        if (config.godMode) {
          config.aiSeats = undefined;
          config.aiOpponent = false;
          config.aiAlly = false;
          config.commanderMode = false;
          // 测试 AI 的选择也一并放下：上帝模式那一栏根本不显示 AI 选项，
          // 留着它就成了"看不见却生效"的设定——沙盒里点「交给 AI」时会突然
          // 换成网络内核，而面板上没有任何地方写着这件事。
          config.aiBrain = 'script';
          // 沙盒不产兵，选卡在这一局没有任何作用，别留个"开了却不生效"的开关
          config.draftMode = false;
        }
        paint();
        return;
      }

      const lvBtn = target.closest<HTMLElement>('[data-ailevel]');
      if (lvBtn?.dataset.ailevel) {
        const lv = lvBtn.dataset.ailevel;
        config.aiLevel = lv === 'basic' ? 'basic' : lv === 'tactic' ? 'tactic' : 'advanced';
        // 点档位＝"用手写引擎的那一档"，从测试 AI 切回来就靠这一下
        config.aiBrain = 'script';
        paint();
        return;
      }

      const brainBtn = target.closest<HTMLElement>('[data-aibrain]');
      if (brainBtn?.dataset.aibrain) {
        const want = brainBtn.dataset.aibrain;
        config.aiBrain = want === 'net' ? 'net' : want === 'goal' ? 'goal' : 'script';
        paint();
        return;
      }

      const eraBtn = target.closest<HTMLElement>('[data-era]');
      if (eraBtn?.dataset.era) {
        config.startEra = Number(eraBtn.dataset.era);
        // 选时代会顺手把棋盘换成这个时代的"标准尺寸"：
        // 青铜 12×12、铁器 16×16、火器/蒸汽/现代 20×20。
        // 理由是实测出来的——小图配信息化开局，摆不下几个兵就打成一团；
        // 大图配青铜开局，两边要走十个回合才照面。
        config.size = DEFAULT_SIZE_FOR_ERA(config.startEra);
        paint();
        return;
      }

      const sizeBtn = target.closest<HTMLElement>('[data-size]');
      if (sizeBtn?.dataset.size) {
        config.size = Number(sizeBtn.dataset.size);
        paint();
        return;
      }

      const styleBtn = target.closest<HTMLElement>('[data-mapstyle]');
      if (styleBtn?.dataset.mapstyle) {
        config.mapStyle = styleBtn.dataset.mapstyle as NonNullable<MatchConfig['mapStyle']>;
        paint();
        return;
      }

      const mapBtn = target.closest<HTMLElement>('[data-map]');
      if (mapBtn) {
        // 空字符串＝"随机地形"：必须能取消，否则选了固定图就再也回不去了
        const id = mapBtn.dataset.map ?? '';
        const picked = id ? fixedMapById(id) : null;
        config.fixedMap = picked ?? undefined;
        clampSeatsToMap();
        // 在小窗口里点图＝"就它了"，选完把窗口收掉（主面板上的卡片不受影响）
        mapPickOpen = false;
        // 尺寸跟着地图走：面板上那排尺寸按钮显示的是"这一局多大"，
        // 选了 16×16 的图却还亮着 20×20，就是在说一句和事实相反的话。
        if (picked) config.size = picked.w;
        paint();
        return;
      }

      const symBtn = target.closest<HTMLElement>('[data-symmetry]');
      if (symBtn?.dataset.symmetry) {
        config.mapSymmetry = symBtn.dataset.symmetry as NonNullable<MatchConfig['mapSymmetry']>;
        paint();
        return;
      }

      const unitBtn = target.closest<HTMLElement>('[data-unit]');
      if (unitBtn?.dataset.unit) {
        const id = unitBtn.dataset.unit;
        const wasOn = isUnitOn(id);
        // 至少留一个：一个兵都没有的池子开不了局，而"开局才发现造不了兵"
        // 比"这一下点不动"难解释得多。弹层里就这么一下的静默拒绝。
        if (wasOn && onUnitCount() <= 1) return;
        setUnitOn(id, !wasOn);
        // 只翻转这一颗 chip 的样式，不重绘整个弹层：
        // 两百多个 chip 重绘会闪，滚动位置也得再搬一次。
        unitBtn.classList.toggle('active', !wasOn);
        paintPoolCount();
        return;
      }

      const act = target.closest<HTMLElement>('[data-act]')?.dataset.act;
      if (act === 'musou-guide') { openModeGuide('musou'); return; }
      if (act === 'cancel') close(null);
      if ((act === 'start' || act === 'confirm-level') &&
          (!alive || (tab === 'levels' && !config.level) || tab === 'expedition' ||
           (tab === 'battle' && config.level) || (act === 'confirm-level' && !config.level))) return;
      if (act === 'start' && !config.level && !config.fixedMap) {
        const field = mask.querySelector<HTMLInputElement>('[data-field="battle-seed"]');
        if (field && !field.checkValidity()) {
          const advanced = field.closest('details');
          if (advanced) advanced.open = true;
          field.reportValidity();
          return;
        }
      }
      // 面板打开期间，另一页也可能重置本章。过期的简报不能继续开局。
      if ((act === 'confirm-level' || act === 'start') && config.level &&
          !checkSelection(clearedSet(readProgress(localStorage)))) {
        paint();
        return;
      }
      if (act === 'start') {
        /*
         * 按注册顺序固定下来：同样的勾选组合，不管点击先后，生效顺序都一样。
         * 钩子是有叠加效果的，顺序漂移会让"同一局"算出不同结果。
         * 前置补齐再排序。勾选时已经补过一次，这里再补一次是因为
         * 配置也可能从别处进来（存档、分享的链接），不能假设它自洽。
         *
         * 2026-12-20 R2 / C 步：「包 id + 同包只勾了几条子条目」要原样保留语义——
         * 以前这里按「包 + 独立子条目」重排，会把「包 + 只勾 2 条」拆成「2 条单独开」，
         * 语义倒还对，但同包**其余**子条目会混进来（包 id 写在前、子条目全列=整包全开）。
         * 这里按「每个包：整包 → 写包 id；写了部分子条目 → 包 id + 那几条」来排。
         */
        const raw = expandPrerequisites(config.expansionIds, config.level?.expansions?.forbid);
        const ids = new Set(raw);
        const ordered: string[] = [];
        for (const e of EXPANSIONS) {
          if (ids.has(e.id)) {
            const subs = e.subRules ?? [];
            const listed = subs.filter((r) => ids.has(r.id));
            if (subs.length > 0 && listed.length > 0 && listed.length < subs.length) ordered.push(e.id, ...listed.map((r) => r.id));
            else ordered.push(e.id);
            continue;
          }
          for (const r of e.subRules ?? []) if (ids.has(r.id)) ordered.push(r.id);
        }
        const finalConfig = { ...config, expansionIds: ordered };
        if (!supportsCampaignV2(finalConfig)) delete finalConfig.campaignV2;
        close({ config: finalConfig, seed: currentSeed });
      }
      /*
       * 选了关之后，底部那颗是「确定」不是「开始对局」：它只负责把简报窗口打开。
       * 真正的开局在窗口右下角——这一步是用户要的"先看要求再决定"。
       */
      if (act === 'confirm-level') {
        briefOpen = true;
        paint();
        return;
      }
      if (act === 'reset-chapter') {
        /*
         * 第一次点：改成"再点一次确认"（2026-12-05 步 6）。
         * 第二次点（4 秒内）：真的清掉这一章。
         */
        const chapterId = (e.target as HTMLElement).closest<HTMLElement>('[data-chapter-id]')?.dataset.chapterId ?? '';
        if (!chapterId) return;
        const ready = resetArmedId === chapterId && Date.now() - resetArmedAt < RESET_ARM_MS;
        if (!ready) {
          resetArmedId = chapterId;
          resetArmedAt = Date.now();
          paint();
          /*
           * 4 秒后自动撤销。面板重绘不会取消这个 timer（它挂在 setup 的闭包外面），
           * 到点之后如果状态还是它，画一帧让按钮改回「重打这一章」。
           */
          const armedFor = chapterId;
          setTimeout(() => {
            if (resetArmedId !== armedFor) return;
            if (Date.now() - resetArmedAt < RESET_ARM_MS) return;
            resetArmedId = null;
            paint();
          }, RESET_ARM_MS + 50);
          return;
        }
        // 确认了：清这一章的节点
        const chapter = CHAPTERS.find((c) => c.id === chapterId);
        resetArmedId = null;
        if (!chapter) return;
        try {
          const before = readProgress(localStorage);
          const after = clearChapter(before, chapter.nodes.map((n) => n.id));
          if (after !== before) writeProgress(localStorage, after);
        } catch {
          /* 存不了就算：清不掉比清一半好，至少不会崩 */
        }
        lastNodeClick = { id: '', at: 0 };
        paint();
        revealChapter(chapterId);
        return;
      }
      if (act === 'challenge-all' && config.level) {
        // 与单项勾选共用可选范围，首次挑战也允许全选。
        const all = resolveLevelChallenges(config.level);
        if (!all.length) return;
        const cur = new Set(config.levelChallenges ?? []);
        config.levelChallenges = all.every(c => cur.has(c.id)) ? undefined : all.map(c => c.id);
        paint();
        return;
      }
      if (act === 'brief-cancel') {
        // 取消 ≠ 关掉一切：退回「关卡」栏，让玩家换一张（或什么都不选）
        briefOpen = false;
        tab = 'levels';
        paint();
        return;
      }
      if (act === 'pick-map') {
        mapPickOpen = true;
        paint();
        return;
      }
      if (act === 'pick-map-close') {
        mapPickOpen = false;
        paint();
        return;
      }

      if (act === 'reroll') {
        currentSeed = randomSeed();
        paint();
      }

      // ── 兵种池弹层：展开 / 收起 / 全选 / 只留本体 ──
      if (act === 'unit-pool') {
        poolOpen = true;
        paint();
        return;
      }
      if (act === 'unit-pool-close') {
        poolOpen = false;
        paint();
        return;
      }
      if (act === 'unit-pool-all' || act === 'unit-pool-base') {
        // 两颗都是"一次改一整套"，改完必须重绘——不像单点一颗那样能就地翻转。
        // 「只留本体」不会把池子清空（本体兵种全部留下），所以过得了"至少留一个"。
        const onlyBase = act === 'unit-pool-base';
        const { catalog, extras } = unitPool();
        for (const id of Object.keys(catalog)) {
          if (isPseudoUnit(id)) continue;
          setUnitOn(id, onlyBase ? !extras.has(id) : true);
        }
        paint();
        return;
      }

      // ── 地图页：选文件 / 上传 / 取消 / 刷新 ──
      if (act === 'map-file') {
        mask.querySelector<HTMLInputElement>('[data-field="map-file"]')?.click();
        return;
      }
      if (act === 'map-cancel') {
        mapDraft = null;
        mapNote = '';
        paint();
        return;
      }
      if (act === 'map-refresh') {
        mapNote = '正在刷新地图库…';
        mapBad = false;
        paint();
        loadCloudMaps();
        return;
      }
      if (act === 'map-upload') {
        if (!mapDraft) return;
        const draft = mapDraft;
        mapNote = '正在上传…';
        mapBad = false;
        paint();
        void uploadSharedMap(draft).then((res) => {
          if (!alive) return;
          if (res.ok && res.map) {
            const got = res.map;
            // 登记进本机注册表，并**当场选中**：传完就该能直接用，
            // 不该让人再去画廊里找一遍自己刚传的那张。
            registerUserMaps([got]);
            config.fixedMap = got;
            config.size = got.w;
            clampSeatsToMap();
            mapDraft = null;
            mapNote = `已提交「${got.name}」，等审核放行后别人就能选到它（本局已选中，你自己随时能用）`;
            mapBad = false;
          } else {
            mapNote = res.reason ?? '上传失败';
            mapBad = true;
          }
          paint();
        });
        return;
      }
    });

    /**
     * 自定义边长输入。
     *
     * 每敲一下就夹一次范围并立刻生效，但**不重绘面板**——
     * 重绘会把输入框换成新节点，光标和还没输完的数字都会被吞掉
     * （"想输 24，输到 2 就被重绘回 12"）。只同步 chip 的高亮即可。
     */
    const applySizeInput = (input: HTMLInputElement, commit: boolean): void => {
      config.size = clampBoardSize(input.value);
      mask.querySelectorAll<HTMLElement>('[data-size]').forEach((el) => {
        el.classList.toggle('active', Number(el.dataset.size) === config.size);
      });
      // commit = 失焦/回车：这时候把夹过的值写回框里，免得留着一个越界的 999
      if (commit) input.value = String(config.size);
    };
    mask.addEventListener('input', (e) => {
      const input = e.target as HTMLInputElement;
      if (input.dataset.field === 'size') applySizeInput(input, false);
      if (input.dataset.field === 'battle-seed') {
        const value = input.value.trim();
        const valid = /^\d{1,10}$/.test(value) && Number(value) > 0 && Number(value) <= 4294967295;
        input.setCustomValidity(valid ? '' : '请输入 1 至 4294967295 之间的整数种子');
        if (valid) currentSeed = Number(value);
      }
    });
    mask.addEventListener('change', (e) => {
      const input = e.target as HTMLInputElement;
      if (input.dataset.field === 'map-file') {
        const file = input.files?.[0];
        // 先把 value 清掉：同一个文件改完再选一次，change 才会重新触发
        input.value = '';
        if (file) readMapFile(file);
        return;
      }
      if (input.dataset.field === 'size') {
        applySizeInput(input, true);
        return;
      }
      if (input.dataset.field === 'record') {
        config.recordDetail = input.checked;
        saveRecordPref(input.checked);
        // 只翻转卡片边框，不整块重绘：checkbox 重绘会闪，焦点也会丢
        input.closest('.expansion-item')?.classList.toggle('on', input.checked);
        return;
      }
      const id = input.dataset.exp;
      if (!id) return;
      /*
       * 子条目勾选框（`data-subrule` = 所属包 id）。2026-12-24 起**包和子条目各是各的**：
       *   · 勾上一条子条目 → 把它的 id 写进 expansionIds（包 id 在不在都不影响）；
       *   · 取消它 → 把它的 id 拿掉；包 id 不动（包本体开不开是父卡管的事）。
       */
      const subOwner = input.dataset.subrule;
      if (subOwner) {
        const rest = config.expansionIds.filter((x) => x !== id);
        config.expansionIds = input.checked ? [...rest, id] : rest;
        reconcileAfterPackChange();
        rememberFreePacks();
        expNote = '';
        expNoteIsBad = false;
        paint();
        return;
      }
      /*
       * 关卡锁定的包：点不动。
       *
       * 界面上那个 input 已经是 `disabled`（点不出 change），这里是第二道门——
       * 键盘、脚本、以后换控件都可能绕开 disabled。锁的是**关卡提到的那几个**，
       * 其余包照旧归玩家。
       */
      const lockedByLevel = [...requiredPacks(), ...(config.level?.expansions?.forbid ?? [])];
      if (lockedByLevel.includes(id)) {
        // 把界面拨回关卡要的样子（万一它被改过），然后什么都不做
        paint();
        return;
      }
      if (input.checked) {
        /*
         * 冲突：**直接拒绝**，并且说清是谁挡着。
         *
         * 为什么不是"自动把另一个取消掉"：那会在玩家没看清的情况下悄悄改掉
         * 他的选择，而且下一步开局他会发现规则少了一整包。拒绝 + 指名，
         * 玩家自己决定撤哪个。
         */
        const effective = new Set([...config.expansionIds, ...requiredPacks()]);
        for (const forbidden of config.level?.expansions?.forbid ?? []) effective.delete(forbidden);
        const clash = conflictsWith([...effective], id);
        if (clash.length > 0) {
          expNote = `「${expansionById(id)?.name ?? id}」和「${clash
            .map((x) => expansionById(x)?.name ?? x)
            .join('、')}」冲突：两套规则会互相拆台。要选它，先取消上面那个。`;
          expNoteIsBad = true;
          paint();
          return;
        }
        const added = expandPrerequisites([id]).filter((pack) => !config.expansionIds.includes(pack));
        const forbidden = added.find((pack) => config.level?.expansions?.forbid?.includes(pack));
        if (forbidden) {
          expNote = '这一关禁用了前置扩展「' + (expansionById(forbidden)?.name ?? forbidden) + '」。';
          expNoteIsBad = true;
          paint();
          return;
        }
        expNote = '';
        expNoteIsBad = false;
        config.expansionIds.push(...added);
      } else {
        closePackCascade(id);
        paint();
        return;
      }
      reconcileAfterPackChange();
      rememberFreePacks();
      paint();
    });

    paint(true);
    if (!alive) return;
    document.body.appendChild(mask);
    loadCloudMaps();
    if (opts.chapter) revealChapter(opts.chapter);
  });
}
