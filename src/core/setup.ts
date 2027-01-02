import { terrainPassable } from './terrain-defs.ts';
import { isNaval } from './naval.ts';
import { bridgeAt, migrateBridges, surfaceTerrain, isBridgeDef } from './bridges.ts';
import { clampCityInto, deployedCityEra, finishDeployedBridge, makeDeployedUnit } from './level-deployment.ts';
/**
 * 开局：把一份对局配置变成一局具体的游戏。
 *
 * 配置里只有"选了什么"（棋盘多大、开哪些扩展、用哪些兵种），
 * 地形和部署由 seed 决定性地生成出来。
 * 同一个 (config, seed) 永远得到完全一样的一局，回放和联机才有意义。
 */

import {CITY, CONFIG, UNIT_TYPES, isPseudoUnit, supportsFortifiedRebuild} from './config.ts';
import { placeCityUnit } from './city.ts';
import {
  EXPANSIONS,
  activeExpansions,
  enabledExpansionIds,
  enabledSubRuleIds,
  eraCeilingFor,
  expansionById,
  expansionUnitsFor,
  aliasExpansionIds,
  resolveExpansionSelection,
} from './expansions.ts';
import { createDraft } from './draft.ts';
import { initDeclaredBoards } from './space/planets.ts';
import { generateLayout, generateMultiLayout, layoutFromRows, terrainFromChar, twoCityMinSize } from './mapgen.ts';
import { validateFixedMap, type MapPoint } from './fixed-maps.ts';
import { validateLevel, goalText, DEFAULT_RHYTHM_PACKS } from './level.ts';
import { openingObjective } from './level-objective.ts';
import { prepareFirstLessonWall } from './tutorial-basics.ts';
import { earthTiles, earthW } from './query.ts';
import { supportsCampaignV2 } from './campaign-economy.ts';
import { placeCampaignMines } from './campaign-mines.ts';
import { evolutionsFrom } from './musou/rules.ts';
import { addGeneralSpecialists } from './musou/general.ts';
import {
  activeChallengesOf,
  applyChallengeUnitBuff,
  challengeEnemyBuffs,
  challengeUnitRemovals,
  challengePlayerLimits,
  challengeOpeningGold,
  isBridgeToShallowActive,
  isPlayerSeatInChallenge,
  primaryPlayerSeatOfLevel,
  supportsLevelChallenges,
} from './level-challenges.ts';
import { canStandAt, refreshMemory, grantOpeningIncome, runLevelEvents, fireUnitSpawnedForNew, outcomeOfConfig } from './rules.ts';
import { applyVariantToSeat } from './unit-variant.ts';
import { CURRENT_VERSION } from './save-migrate.ts';
import { itemTableFor } from './items.ts';
import { BUILD_VERSION } from './build-info.ts';
import { PLAYER_ORDER } from './types.ts';
import { engineForAi } from './ai-meta.ts';
import type { City, ExtraSeat, GameState, GodAbilities, MatchConfig, PlayerId, Seat, SeatController, SeatCount, SeatState, Tile, Unit, UnitTypeDef } from './types.ts';
import type { SpawnDef } from './mapgen.ts';
import { registerResource, resourceLiveUnder } from './resources.ts';
import { nextRandomValue } from './rng.ts';

/**
 * 开局界面里的预设棋盘尺寸
 *
 * 32 是"长期局"档：五级链条全开、打到第六时代也不嫌挤，但一格只有二十来像素，
 * 所以界面上配了缩放（见 main.ts 的 fitBoard / zoom）。
 * 它不跟任何时代绑定——20×20 仍是火器及以后的标准图。
 *
 * 预设之外还能自己填边长：**4 ~ 64**，见 clampBoardSize。
 */
export const BOARD_SIZES = [12, 16, 20, 32];

/**
 * 棋盘边长的硬边界。
 *
 * 下限 4：再小连两座 2×2 的城都摆不下（4×4 正好是 16 格，一城一边）。
 * 这种图走 mapgen 里的 tinyLayout——一城一边、不画河不画山脊。
 * 上限 64：4096 格，再大就不是"看清楚"的问题了，是浏览器扛不扛得住
 * 每帧重绘 4000 个格子。64 已经要配合 3 倍缩放才看得清一角。
 */
export const MIN_BOARD_SIZE = 4;
export const MAX_BOARD_SIZE = 64;

/** 把任意输入夹到合法范围：非数字、小数、越界都统一处理掉 */
export function clampBoardSize(n: unknown): number {
  const v = typeof n === 'number' ? n : Number(n);
  if (!Number.isFinite(v)) return DEFAULT_CONFIG.size;
  return Math.max(MIN_BOARD_SIZE, Math.min(MAX_BOARD_SIZE, Math.round(v)));
}

/**
 * 标准对局的默认组合：青铜时代 + 12×12。
 *
 * 时代和尺寸是配套的（青铜 12×12 / 铁器 16×16 / 火器及以后 20×20）：
 * 青铜兵走得慢、打得近，图大了两边要磨十个回合才照面；
 * 现代图小了又摆不开坦克和火炮。开局面板选时代时会自动换成对应尺寸。
 */
/**
 * 上帝模式能力的默认组（2026-12-14，G2）。
 *
 * 就是上帝模式**一直以来的样子**：能摆兵摆城、装拆免费、关雾看全图、
 * 有测试旋钮。`godMode: true` 建局时若 `config.god` 没写，
 * 就用这一组——老行为 100% 等价。
 *
 * 想单开一项（比如"不关雾"）就把对应字段改成别的值。
 *
 * **不判胜负**不在这里：上帝模式本来就不判（读 `godMode`）。
 */
export const DEFAULT_GOD_ABILITIES: GodAbilities = {
  place: true,
  freeMount: true,
  fogView: 'off',
  knob: true,
};

export const DEFAULT_CONFIG: MatchConfig = {
  facilityRules: 'neutral',
  size: 12,
  startEra: 1,
  aiOpponent: false,
  aiAlly: false,
  aiLevel: 'advanced',
  mapStyle: 'random',
  mapSymmetry: 'fair',
  // 血战默认开：第 50 回合起城市不再回血、升级回原价、全军移动视野各 +1。
  // 关着它跑出来的对局，后半段全在互相推不动的拉锯里耗到回合上限
  // （实测未决率 5.8%→0.8%、铁器 17.5%→10.0%，平均少打 15~19 回合）。
  // 想玩回老节奏，在新对局面板里把它取消勾选就行。
  //
  // 先后手补偿默认开：后手开局多拿一笔起始金（12×12 补 20%、16×16 补 5%）。
  // 双 AI 对轰 720 局测出来的：不补的话先手在 12×12 能赢到 66.7%、16×16 63.0%，
  // 补完之后落到 60.0% / 50.9%。这是目前唯一一个真正把先手优势压下来的规则
  // （+5%/+20% 起始金、削首回合收入那几条都试过，只有它稳）。
  /*
   * 2026-11-24：地形高差并进本体。
   *
   * 2026-12-03 彻底删掉了那个包（`height-terrain` 现在只是老存档里的一个别名，
   * 读到就丢），所以这里**不再列它**——高度、爬坡、俯射、六种等高线地貌
   * 全部无条件生效。
   */
  /*
   * 默认 = 「战术与规则机制」包本体 + 血战、先后手补偿两条子条目。
   * 2026-12-24 起包 id 和子条目 id 各是各的：包本体开着只带包自己的内容（tactics 包本体不带钩子），
   * 两条子条目是写出来的那两条（同包其余 10 条不开）。
   * 2026-12-30：这份清单挪到 `level.ts` 的 `DEFAULT_RHYTHM_PACKS`（选关时扩展从零起算要用它，
   * 而 level.ts 不能反过来 import setup.ts）——这里引用同一份，保证两处永远一致。
   */
  expansionIds: [...DEFAULT_RHYTHM_PACKS],
  enabledUnits: Object.keys(UNIT_TYPES),
};

/** 起始时代越高，开局金币也要跟上，否则高级城造不起高级兵 */
/**
 * 开局金币随起始时代一起涨。
 *
 * 一万个理由：时代越高，兵越贵（民兵 25、坦克 380）。如果开局金币还是 120，
 * 从信息化开局的第一回合你连一个兵都造不出来，只能干等收入——那不叫"快节奏开局"，
 * 那叫"开局罚站"。
 *
 * 每级 +240 是按"买得起差不多数量的兵"定的：120 能买 4~5 个民兵，
 * 1080 差不多能买 3 个现代兵，量级对得上。
 */
export function startGoldFor(startEra: number): number {
  return CONFIG.startGold + (startEra - 1) * 240;
}

/**
 * 默认双方名字的老写法。
 *
 * 名字是存进 state 的（日志、顶栏、交接遮罩都直接读它），所以改默认名
 * 不能只改这一处——旧存档、云端房间、导入的对局里都还躺着老字符串。
 * 这里只在"名字还等于旧默认值"时才替换，玩家自己改过的名字一律不动。
 */
// C/D 从来没有过"我方/敌方"这种旧默认名，所以它们的旧值就等于新值——
// 这条迁移只对 A/B 生效，写成同一份只是为了满足 Record 的四个键。
const LEGACY_PLAYER_NAMES: Record<PlayerId, string> = {
  A: '我方', B: '敌方', C: '绿方', D: '黄方', E: '紫方', F: '青方',
};
/**
 * 默认名字跟着席位走：红 / 蓝 / 绿 / 黄。
 *
 * 三家四家局里光看"我方/敌方"是分不清的，所以默认名直接用颜色——
 * 棋盘上的配色、血条、战报名字用的也是同一套（见 style.css 的 own-*）。
 */
export const DEFAULT_PLAYER_NAMES: Record<PlayerId, string> = {
  A: '红方', B: '蓝方', C: '绿方', D: '黄方', E: '紫方', F: '青方',
};

/**
 * 哪些席位交给电脑。三层优先级，写死顺序：
 *   1. 关卡规定的（这一关的设计）；
 *   2. 面板给的 `config.aiSeats`；
 *   3. 都没有 → 按老的两个布尔推导（两家局的老存档走这条）。
 *
 * 三个字段的关系见 `MatchConfig.aiSeats`。注意 `[]` 是**有含义**的（全是真人），
 * 所以判"有没有设置过"用的是 `!== undefined`，不是长度。
 */
export function configuredAiSeats(config: MatchConfig, level: MatchConfig['level'] | null = config.level): PlayerId[] {
  const seats = PLAYER_ORDER.slice(0, level?.seats?.count ?? config.playerCount ?? 2);
  const declared = level?.seats?.ai ?? config.aiSeats;
  if (declared !== undefined) return seats.filter(p => declared.includes(p));
  return seats.filter(p => (p === 'A' && config.aiAlly === true) || (p === 'B' && config.aiOpponent === true));
}

/** 就地把旧默认名换成新默认名；返回是否动过（调用方据此决定要不要回存） */
export function normalizePlayerNames(s: GameState): boolean {
  let touched = false;
  for (const p of PLAYER_ORDER) {
    // 老存档只有两个席位，别为不存在的 C/D 造一条出来
    if (!s.players?.[p]) continue;
    // C/D 的"旧默认名"就等于新默认名：拿它去比会得出"改过了"的假结论，
    // 于是每次读档都白回存一次。名字本来就一样的席位直接跳过。
    if (LEGACY_PLAYER_NAMES[p] === DEFAULT_PLAYER_NAMES[p]) continue;
    if (s.players[p].name === LEGACY_PLAYER_NAMES[p]) {
      s.players[p].name = DEFAULT_PLAYER_NAMES[p];
      touched = true;
    }
  }
  return touched;
}

export { expansionUnitsFor };

export function createMatch(
  config: MatchConfig,
  seed: number,
  customUnits: Record<string, UnitTypeDef> = {},
): GameState {
  // 先合并：内置兵种 + 玩家自定义 + 已启用扩展自带的兵种
  //
  // 注意这里用的是 enabledExpansionIds 而不是 config.expansionIds：
  // 前置包没开的时候，依赖它的兵种包必须整包不进場。否则玩家会拿到一堆
  // "有魔法攻击但魔法抗性永远读不到"的兵——比直接不出现更糟。
  /*
   * 关卡（可选）。**必须最先解析**：它决定开哪些扩展、几家、谁托管、地图、开局部署。
   *
   * 校验不过就当作没有关卡（退回普通对局），而不是让整局建不起来——
   * 和固定地图的兜底同一条理由：一份坏配置不该让玩家连开局都开不了。
   */
  const checkedLevel = config.level ? validateLevel(config.level) : null;
  const level = checkedLevel && checkedLevel.ok ? checkedLevel.level : null;
  // 只给新开局的关卡副本确定路线，读档不会经过建局，也不改编辑器里的原稿。
  if (level?.musou) {
    level.musou.evolution ??= 'general-v1';
    level.musou.revive ??= !level.musou.allowProduce;
  }
  /*
   * 关卡校验没过 → 这一局会**静默**按随机地图开。
   *
   * 这是唯一能留下证据的地方。不加这条，作者看到的是"我的关进游戏变成了随机图"，
   * 而真实原因（两个兵写在同一格、某一行少了半格）得自己一行行找——
   * 2026-11-15 就是这么卡住的：`flank-3` 里有两只游骑写在同一个坐标上。
   *
   * 跑 `npm run probe:level` 会把每张关卡的错因逐条列出来，比看控制台更快。
   */
  if (checkedLevel && !checkedLevel.ok) {
    console.warn(
      `[关卡] 「${config.level?.name ?? config.level?.id ?? '?'}」过不了校验，已按随机地图开局：`,
      checkedLevel.errors,
    );
  }

  /*
   * 先把扩展 id 迁移成现在的写法（2026-11-04 十六个包并成四个）。
   *
   * 这一步必须在这里做，不能只做在 enabledExpansionIds 里面：下面好几处是
   * "遍历玩家勾的那串 id、再去 canonical 集合里查在不在"（expansionUnitsFor、
   * citySize、开局战报里的 extensions 列表）。集合里是新 id、数组里是旧 id 时，
   * 每个都查不到——表现就是"勾了奇想包，兵种表里一个奇想兵都没有"。
   */
  /*
   * 关卡对扩展的要求，在归一化**之前**套上去。
   *
   * 顺序是"先剔禁用的、再补必须开的"：
   *   · 禁用优先，因为作者的意图是"这一关不能带这个包"，玩家勾了也不算；
   *   · 必须开的补在最后，`validateLevel` 已经保证同一个包不会两头都写。
   *
   * 只动这一局的局部量，**不改调用方的 config**（createMatch 是纯函数）。
   * 真正生效的集合会由下面 `state.config.expansionIds` 按"实际进场的包"重写，
   * 所以存档里记的是真实值，不是玩家勾的那串。
   */
  const levelExpansions = level?.expansions;
  const wantExpansions = (() => {
    const base = [...config.expansionIds];
    if (!levelExpansions) return base;
    const forbid = new Set(levelExpansions.forbid ?? []);
    const kept = base.filter((id) => !forbid.has(id));
    for (const id of levelExpansions.require ?? []) {
      if (!forbid.has(id) && !kept.includes(id)) kept.push(id);
    }
    return kept;
  })();
  /*
   * 2026-12-20 R2 / C 步：`wantExpansions` 是玩家/关卡勾的**原文写法**（可能带子条目 id）；
   * `expansionIds` 是 `resolveExpansionSelection` 解出的「这一局实际要开的 id」——
   * 后面兵种表、城边、资源、地图都吃这份「实际要开的 id」；
   * 但写进 state.config 的要保留 `wantExpansions` 的语义（见下面那段）。
   */
  const expansionIds = resolveExpansionSelection(wantExpansions);

  const extraUnits: Record<string, UnitTypeDef> = {
    ...customUnits,
    ...expansionUnitsFor(expansionIds),
    /*
     * 关卡自带的兵种（`LevelDef.units`）最后合并。
     *
     * 放最后是因为它可能是对某个兵种的有意改写（"这一关的守将比民兵强一点"），
     * 作者意图该压过通用表。它们**不进全局**，别的对局看不到、也造不出。
     */
    ...(level?.units ?? {}),
  };
  // 城市边长那边还要按包查一次，所以这份集合留着
  const liveExpansions = enabledExpansionIds(expansionIds);
  /* 2026-12-20 R2 / C 步：子条目（部分勾选时）也算「启用的规则」——查资源/城边时要带上 */
  const liveSubRules = enabledSubRuleIds(expansionIds);
  const catalog: Record<string, UnitTypeDef> = { ...UNIT_TYPES, ...extraUnits };

  // 城市边长：扩展可以要求更大的主城（「城郭与物料」要 3×3）。
  // 取所有启用扩展里最大的那个；没写就用 config 里的值，再没有就 2。
  const declaredCitySize = Math.max(
    CITY.size,
    ...expansionIds
      .filter((id) => liveExpansions.has(id))
      .map((id) => expansionById(id)?.citySize ?? 0),
    ...EXPANSIONS.flatMap((e) =>
      (e.subRules ?? [])
        .filter((r) => liveSubRules.has(r.id))
        .map((r) => (r as { citySize?: number }).citySize ?? 0),
    ),
  );
  const citySize = Math.max(CITY.size, Math.round(config.citySize ?? declaredCitySize));

  // 本局启用的扩展带来的资源：登记进 RESOURCES（本局流通表）。
  // 名字兜底已由 expansions.ts 在模块加载时全量登记（规则书 / 开局面板 /
  // 联机加入 / 读档都不走 createMatch，也得查得到中文名），这里再调一次是幂等的。
  // RESOURCES 的长度和顺序仍由本局决定——RL 特征向量按它开槽。
  for (const id of config.expansionIds) {
    if (!liveExpansions.has(id)) continue;
    for (const r of expansionById(id)?.resources ?? []) {
      // E1 联动开关：资源写了 requiresPack / requiresAny 的，要开着那个包才注册（照 UnitTypeDef.requiresPack）
      if (!resourceLiveUnder(r, liveExpansions)) continue;
      registerResource(r);
    }
  }
  /* 子条目也可能带资源：包 + 只勾部分子条目时，包里没被勾的条目的资源不该注册 */
  for (const e of EXPANSIONS) {
    for (const r of e.subRules ?? []) {
      if (liveSubRules.has(r.id)) for (const res of r.resources ?? []) {
        if (!resourceLiveUnder(res, liveExpansions)) continue;
        registerResource(res);
      }
    }
  }

  /**
   * 这一局几家。
   *
   * 关卡写了就算关卡的（那是这一关的设计），没写才看面板。
   *
   * 注意下面那条老注释此刻只对"普通对局 + 固定地图"成立：固定地图只有两个城位
   * （`citiesA/B`），所以不提供第三四家的城。**关卡不受这条限制**——它自己带
   * `seats.cities` 给第三四席，见 `LevelSeats`。
   */
  const playerCount = (level?.seats?.count ?? config.playerCount ?? 2) as SeatCount;
  /**
   * 三人四人局：托管整方的 AI 开关以前按两席关掉，现在不关了。
   *
   * 选卡 BP 和"先后手补偿"仍然只按两个席位写（BP 界面只有两栏、补偿只算两家），
   * 这两样在多人局照样关；但"谁被电脑操作"已经不是两席的事情了：
   * AI 的多方目标选择在 2026-11-04 放宽成"所有敌人"（见 ai.ts 的 enemyUnitsOf），
   * 三家四家局里让丙丁交给电脑，它打得动。
   */
  const twoSeats = playerCount === 2;
  const draftMode = twoSeats && config.draftMode === true;
  /** 这一局坐人的席位，按行动顺序 */
  const seatList = PLAYER_ORDER.slice(0, playerCount) as PlayerId[];
  const aiSeatList = configuredAiSeats(config, level);
  /*
   * 老的两个布尔继续写进 config，值由 `aiSeatList` 反算。
   *
   * 为什么还留着：报告、面板、指挥官模式判定都还在读它们，而且**两家局必须
   * 逐字保持原样**（一局人机对战的老复盘要靠这两个字段认出"蓝方是电脑"）。
   * 两家局下 `aiSeatList` 就来自这两个布尔，反算回去是恒等的。
   */
  const aiOpponent = twoSeats && aiSeatList.includes('B');
  const aiAlly = twoSeats && aiSeatList.includes('A');
  const commanderMode = config.commanderMode === true;

  const enabled = config.enabledUnits.filter((id) => catalog[id]);
  /**
   * 选卡模式下池子必须是**全部兵种**。
   *
   * 理由很直接：选卡是从"这一局有哪些兵"里挑，而 `state.unitTypes` 决定了
   * "这局存在哪些兵"。如果只放开启的那部分，玩家在 BP 里看到的候选
   * 一旦落在外面，选中了也造不出来——面板上写着"已选"，按下去却说没有这个兵。
   * 开局面板里逐个勾兵的开关在这个模式下没有意义（名单由 BP 决定），所以直接全开。
   */
  const pool = (
    draftMode
      ? Object.keys(catalog)
      : enabled.length > 0
        ? enabled
        : Object.keys(UNIT_TYPES)
  ).filter((id) => !isPseudoUnit(id));
  // 勾了某个扩展，它带的兵种就默认进场，不用再单独勾
  for (const id of Object.keys(extraUnits)) {
    if (!pool.includes(id)) pool.push(id);
  }
  /**
   * 显式关掉的兵种从这里剔出去。
   *
   * 这一步必须放在"扩展兵默认进场"**之后**：默认进场是规则，关掉是玩家在这条
   * 规则上开的一个口子。顺序反过来，被关掉的船会在下一行又被加回池子里——
   * 面板上看着是关的，进局照样能造。
   */
  const disabled = new Set(config.disabledUnits ?? []);
  if (disabled.size > 0) {
    for (let i = pool.length - 1; i >= 0; i--) {
      if (disabled.has(pool[i])) pool.splice(i, 1);
    }
  }
  // 全关掉了（配置从存档/链接进来，没经过面板那道"至少留一个"的关）：
  // 退回本体兵种，别拿一个空池去开局——那样连产线都起不来。
  // 这一次连 disabled 也不看了：空池比"不听你的"更糟。
  if (pool.length === 0) {
    for (const id of Object.keys(UNIT_TYPES)) {
      if (!isPseudoUnit(id)) pool.push(id);
    }
  }

  // 开局部队只给时代 1 的**陆军**战斗单位：
  // 高级兵靠城市升级，水军要临水城市自己造，经济单位和建筑同理。
  //
  // 2026-12-18（第 3.3 步顺带修）：**`summonedOnly` 的兵不进开局编制**——
  // 它们只能由关卡摆 / 召唤 / 孵化出来（收容物的雕像、蜡像、恐怖老人、不灭孽蜥都是
  // `summonedOnly`）。以前没过滤：开「收容」包建一局普通对局，A/B 开局各白送一只雕像。
  const startingPool = pool.filter((id) => {
    const d = catalog[id];
    return d?.era === 1 && d.category === 'combat' && !isNaval(d) && d?.summonedOnly !== true;
  });
  // 出生点只能用陆军：把水军从候选里剔掉，否则船会被摆在陆地上
  const spawnPool = (startingPool.length > 0 ? startingPool : pool).filter(
    (id) => !isNaval(catalog[id]),
  );
  /*
   * 地图：要么是玩家选定的固定地图，要么按种子生成。
   *
   * 固定地图在**这里再校验一遍**，而不是信调用方：`config` 会跟着存档、
   * 联机房间、分享链接一路传，谁都能改它。校验不过就退回随机生成——
   * 一张坏图不该让整局建不起来，但也不能让它带着半张地形进场。
   */
  /*
   * 关卡自带的地图**优先于** `config.fixedMap`。
   *
   * 关卡是"在哪打 + 怎么打"的整包，它的地图是这一关的一部分；面板上那张固定图
   * 只是上一局留下的记忆，不该覆盖关卡。这里仍然过一遍校验：虽然 `validateLevel`
   * 已经查过，但这一步是"所有地图进场的唯一关口"，多查一次换来的是
   * "不存在一条绕过校验的地图路径"。
   */
  const levelMap = level?.map ?? null;
  const fixedSource = levelMap ?? config.fixedMap ?? null;
  /*
   * 第二道校验**必须带上 allowEmpty**（2026-12-18 第 3 步：删了 cityless）。
   *
   * 不带的话，无城关卡的地图在这里被判无效 → `fixedMap` 变 null →
   * 静默退回生成器，棋盘尺寸也跟着变（作者会看到"我做的 10×10 图变成了 12×12"）。
   * 现在**关卡里**没城是常态，所以关卡的图一律放行空城；非关卡的自定义图
   * （`config.fixedMap`）照旧要求双方有城（`validateFixedMap` 不给 allowEmpty）。
   */
  const fixed = fixedSource
    ? validateFixedMap(fixedSource, level ? { allowEmpty: ['A', 'B', 'C', 'D', 'E', 'F'] } : {})
    : null;
  /*
   * 城位可能"贴边"，而本局的城可能是 3×3（「城郭」扩展）。
   *
   * 地图里的城位只保证 2×2 框得进棋盘（见 validateFixedMap），开城郭之后
   * 同一座贴边的城就会伸出棋盘外——那不是玩家的错，是这张图配这个扩展时
   * 放不下。这里按棋盘边长**夹一次**（物理约束），而不是在导出/上传那一步
   * 拒绝整张图：图本身没毛病，是这一局的城更大。
   */
  const fixedMap = fixed && fixed.ok ? fixed.map : null;
  const fitCity = (point: MapPoint) => fixedMap ? clampCityInto(point, fixedMap, citySize) : point;
  /*
   * 多席位能不能用这张固定地图。
   *
   * 固定地图（含关卡地图）只有 A/B 两组城位，第三四席的城由关卡额外给。
   * 所以"三家四家 + 固定地图"成立的条件是：**每一个多出来的席位都有城**。
   * 缺一个就不走固定布局，退回生成器——宁可换一张随机图，也不要造出
   * "有一家没城、第一回合就出局"的局面（那看起来像 bug，其实是配置错）。
   */
  /*
   * 第 3~6 席的城位：关卡与手绘地图都可以给，关卡优先（同一席位两处都写时以关卡为准）。
   *
   * 手绘图以前只有 A/B 两个城位，所以三家局也必须靠关卡补 C；
   * 现在地图文件里可以直接写 `cities: { C: [...], E: [...] }`。
   */
  const extraCities: Partial<Record<ExtraSeat, MapPoint[]>> = {
    ...(fixedMap?.cities ?? {}),
    ...(level?.seats?.cities ?? {}),
  };
  /*
   * 2026-12-18 第 3 步：删掉了 `multiOk`（"每个多出来的席位都要有城才用固定图"）。
   * 以前没城是「第一回合就出局」的配置错；现在**没城是常态**（删了 cityless），
   * 第三四席没有城位就只是「没有城」——照常走固定图，不退回随机图。
   */
  const clampExtraCities = (): Partial<Record<ExtraSeat, MapPoint[]>> => {
    const out: Partial<Record<ExtraSeat, MapPoint[]>> = {};
    for (const seat of ['C', 'D', 'E', 'F'] as const) {
      const list = extraCities[seat];
      if (list) out[seat] = list.map(fitCity);
    }
    return out;
  };
  const mapGenerationVersion = config.mapGenerationVersion === 1 ? 1 : 2;
  const layout =
    fixedMap
      ? layoutFromRows(
          fixedMap.rows,
          fixedMap.citiesA.map(fitCity),
          fixedMap.citiesB.map(fitCity),
          spawnPool,
          citySize,
          clampExtraCities(),
        )
      : playerCount > 2
        ? generateMultiLayout(
            /*
             * 双城市开局：棋盘**不许小于约束要求**。
             *
             * 八座城要摆在外圈八个格点上，间距是 (边长 - 2 - 城边)/2；
             * 不够大就直接抬到最小边长，而不是摆出两座贴脸的城——
             * "所有城市之间的最低间距"是这条选项的硬条件，不能靠玩家自己发现。
             */
            config.twoCities ? Math.max(clampBoardSize(config.size), twoCityMinSize(citySize, playerCount === 3 ? 3 : 4)) : clampBoardSize(config.size),
            seed,
            spawnPool,
            {
              /*
               * 5/6 家（单城）：内切圆等分（5 等分 72°、6 等分 60°，半径 0.40）——
               * 以前这里会直接抛「请用关卡或手绘地图」，上帝模式想摆 5/6 家都没法开局；
               * 城位用等分圆一圈谁都不挤谁，比"每席贴脸"强。双城市开局对 5/6 不适用
               * （`twoCities` 只在 3/4 家范围里出现，这里传 false 兜底）。
               */
              players: playerCount === 3 ? 3 : playerCount === 4 ? 4 : playerCount === 5 ? 5 : 6,
              citySize,
              style: config.mapStyle,
              mapGenerationVersion,
              twoCities: playerCount <= 4 && config.twoCities === true,
              // 和双人同一个口径：只有本局真正启用的扩展才能贡献地貌
              // （高原/峡谷/沼泽/群岛/大川）。扩展关掉，这几种就不该出现。
              expansions: expansionIds.filter((id) => liveExpansions.has(id)),
            },
          )
        : generateLayout(
            clampBoardSize(config.size),
            seed,
            spawnPool,
            {
              style: config.mapStyle ?? 'random',
              symmetry: config.mapSymmetry ?? 'fair',
              citySize,
              mapGenerationVersion,
              // 只能画本局真正启用的扩展带来的地形。关掉「地形高差」的局里
              // 一格台地/熔岩都不会出现——老规则、老存档不受影响。
              expansions: expansionIds.filter((id) => liveExpansions.has(id)),
            },
          );
  const w = layout.w;
  const h = layout.h;

  // ---- 地形 ----
  const tiles: Tile[] = [];
  for (let y = 0; y < h; y++) {
    const row = layout.rows[y] ?? '';
    for (let x = 0; x < w; x++) {
      const ch = row[x] ?? '.';
      tiles.push({ terrain: terrainFromChar(ch), cityId: null });
    }
  }

  // ---- 本局实际使用的兵种表 ----
  const unitTypes: Record<string, UnitTypeDef> = {};
  for (const id of pool) {
    const def = catalog[id];
    if (!def) continue;
    /*
     * 浅拷贝**不够**：`builds` 这类数组还是和目录里的同一份。
     *
     * 扩展包会就地改它（`attachShipyards` 往工程兵的 builds 里 push 船坞），
     * 于是"开了一局带海军的"会把船坞永久钉进模块级的 `UNIT_TYPES`——
     * 同一个进程里之后所有局的奴隶都变成"会造船坞但造不出来"，
     * `test-rules` 里那条选卡用例就是这么炸的（`s.unitTypes[nv-dock]` 是 undefined）。
     *
     * 修在这里而不是各扩展里：这一层的契约本来就是"每个 state 一份私有的兵种表"，
     * 让它真的私有，比让十几个扩展各自记得"别 push"可靠。
     */
    unitTypes[id] = { ...def, builds: def.builds ? [...def.builds] : undefined };
  }

  /*
   * 关卡自带的兵种（`LevelDef.units`）**必须在这里再兜一次**。
   *
   * 上面那份是从 `pool`（玩家能造的兵）来的，而关卡兵种多半是 `summonedOnly`——
   * 谁都造不出、只用部署摆上去，它压根不在池子里。不补这一步，部署里写的 `warden`
   * 会被当成"本局没有这个兵种"跳过；而 `assassinate` 的判据是"对手场上没有这个兵种"，
   * 于是开局第一手就判玩家赢——一条配置错误直接变成通关。
   */
  for (const [id, def] of Object.entries(level?.units ?? {})) {
    if (unitTypes[id]) continue;
    unitTypes[id] = { ...def, builds: def.builds ? [...def.builds] : undefined };
  }
  if (level?.musou?.evolution === 'general-v1') addGeneralSpecialists(unitTypes);

  // ---- 城市 ----
  const cities: City[] = [];
  let citySeq = 1;
  // 开局时代也要按"这一局能走到第几级"夹住：不勾「现代战争」时，
  // 配置里写 startEra: 6 只该得到第五时代，而不是一座没有兵可用、也再造不出兵的城。
  /*
   * 起始时代：**关卡写死的优先**。
   *
   * 面板那边已经把时代按钮锁了，但锁 UI 只是"不让人点"——`config` 会跟着存档、
   * 房间、分享链接一路传，谁都能改它。开局金币就是 `startGoldFor(startEra)`，
   * 一句改过的 config 就能把"1 个兵守住 20 次行动"变成"开着坦克守"。
   * 所以规则层必须再认一次，和固定地图、扩展规则同一个口径。
   */
  const eraCeiling = eraCeilingFor(expansionIds);
  const startEra = Math.max(1, Math.min(eraCeiling, level?.setup?.startEra ?? config.startEra));

  const placeCity = (owner: PlayerId, point: MapPoint) => {
    cities.push(placeCityUnit({ w, tiles }, {
      id: `c${citySeq++}`,
      x: point.x,
      y: point.y,
      size: citySize,
      owner,
      era: deployedCityEra(point, level?.seats?.cityEra?.[owner], startEra, eraCeiling),
    }));
  };

  /** 这一局实际坐人的席位，按行动顺序（= 前面算 aiSeatList 用的那份） */
  const seats = seatList;

  /*
   * 开局金：关卡写了 `setup.gold` 就按它，没写才按时代算。
   *
   * 没坐人的席位一律 0——不是"留点钱"，是它们根本不该有钱（所有遍历都走 `seatsOf`，
   * 读到它们的金币就是 bug 的前兆）。
   */
  const goldOverride = level?.setup?.gold;
  const goldOf = (p: PlayerId): number =>
    goldOverride?.[p] ?? (seats.includes(p) ? startGoldFor(startEra) : 0);

  /*
   * 谁先动。
   *
   * 两人局才认（见 MatchConfig.firstSide）：三四人局的席位顺序还牵着出生点和城位，
   * 让玩家任选先手等于让一张图的公平性取决于一个下拉框。
   *
   * `random` 用种子抽、**抽完就落成 'A'/'B' 存进 config**：复盘要逐帧还原，
   * 存档里留一个"随机"字样，就等于每次打开都可能换一个先手。
   */
  const firstSeat: PlayerId = (() => {
    // 关卡可以钉死先手（和时代同一个理由：先手差一回合，整张图的强度就变了）
    const want = level?.setup?.firstSide ?? config.firstSide;
    /*
     * 随机：两人局抽 A/B，三四人局**在所有席位上抽**（等于随机轮转起点）。
     *
     * 多人局的回合本来就是环形的（`nextSeat` 按席位列环转），所以"从谁开始"
     * 只影响起点、不影响循环——C 先手就是 C→D→A→B，和 A 先手是同一个环。
     * 城位与出生点按席位固定分配，不跟着这个走（席位=地图位置，先手=谁先动）。
     */
    if (want === 'random') {
      const n = seats.length;
      if (n <= 1) return 'A';
      // 用 0~1 的随机数乘以席位数取整：n=2 时退化成 A/B 各一半
      const idx = Math.min(n - 1, Math.floor(nextRandomValue((seed ^ 0x1f2e3d4c) >>> 0) * n));
      return seats[idx]!;
    }
    // 指定先手只在两人局认：多人局让玩家任选先手，等于让一张图的公平性取决于下拉框
    if (twoSeats && (want === 'A' || want === 'B')) return want;
    return 'A';
  })();
  /** 布局里某一家分到的城位（两家局只有 A/B，三家四家才多出来） */
  const layoutCities: Record<PlayerId, MapPoint[]> = {
    A: layout.citiesA,
    B: layout.citiesB,
    C: layout.citiesC ?? [],
    D: layout.citiesD ?? [],
    E: layout.citiesE ?? [],
    F: layout.citiesF ?? [],
  };
  const layoutSpawns: Record<PlayerId, SpawnDef[]> = {
    A: layout.spawnsA,
    B: layout.spawnsB,
    C: layout.spawnsC ?? [],
    D: layout.spawnsD ?? [],
    E: layout.spawnsE ?? [],
    F: layout.spawnsF ?? [],
  };

  for (const p of seats) {
    /* 没城的席位 layoutCities 就是空数组（2026-12-18 第 3 步：删了 cityless 字段） */
    for (const c of layoutCities[p]) placeCity(p, c);
  }
  prepareFirstLessonWall(level, cities);

  // ---- 单位 ----
  const units: Unit[] = [];
  const initialUnitIds = { nextUnitSeq: 1 };
  const pushUnit = (owner: PlayerId, type: string, x: number, y: number) => {
    const def = unitTypes[type] ?? Object.values(unitTypes)[0];
    if (!def) throw new Error('没有可用兵种');
    // 兜底：万一候选池里只剩水军（玩家把陆军全禁了），也不能把船摆上岸
    if (isNaval(def)) return;
    units.push(makeDeployedUnit(initialUnitIds, owner, def, { x, y }));
  };

  /*
   * 关卡点了名的席位**不自动撒兵**：作者写"你只有 1 个兵"，开局就不该变成四个。
   * 真正摆那几个兵要等 state 建好（见下面的 `levelDeploy` 那一段）。
   */
  const levelDeploy = level?.deploy ?? {};
  for (const p of seats) {
    /*
     * **看"有没有这个键"，不看"里面几个兵"**（2026-11-18）。
     *
     * 作者把某席的兵全删了（`deploy: { A: [] }`）是明确表态："这一席开局没有兵"。
     * 原来这里判 `length > 0`，空数组等于"没写"，于是引擎又把默认开局兵撒回来——
     * 表现就是"删光了兵，一开局莫名其妙又冒出一队"。
     */
    if (levelDeploy[p] !== undefined) continue;
    for (const s of layoutSpawns[p]) pushUnit(p, s.type, s.x, s.y);
  }

  // 开局送两个经济单位，摆在自家城外的空地上——
  // 农民要站在平原才有产出，所以不能塞进城里
  const econPool = pool.filter((id) => {
    const d = catalog[id];
    return d?.era === 1 && d.category === 'economy';
  });
  if (econPool.length > 0) {
    for (const owner of seats) {
      // 关卡写了部署的席位也不送经济单位：那会把它写死的兵力再加两个，
      // 而作者要的正是"就这几个人"。
      if (levelDeploy[owner] !== undefined) continue;
      const ownCity = cities.find((c) => c.owner === owner);
      if (!ownCity) continue;
      for (let k = 0; k < 2; k++) {
        const type = econPool[k % econPool.length] as string;
        const spot = freeSpotNear(tiles, w, h, ownCity, units);
        if (spot) pushUnit(owner, type, spot.x, spot.y);
      }
    }
  }

  /*
   * 上帝模式能力（G2，2026-12-14）：只在 godMode:true 时存在；
   * 缺省用默认组，显式 config.god 以它为准（缺项补默认）。
   */
  const godAbilities: GodAbilities | undefined =
    config.godMode === true ? { ...DEFAULT_GOD_ABILITIES, ...(config.god ?? {}) } : undefined;

  /*
   * 席位表（2026-12-18 · 席位与回合流转重构 第 1 步）。
   *
   * 把「这一局坐哪几家、谁先动、谁是电脑、归哪队」变成一张真正的数据表，
   * 而不是只存在 `config.playerCount` 一个数字里。行为与老对局完全一致：
   *   · 人数 = `seatList`（A、B、C、D…）
   *   · 先手 = `firstSeat`（priority 最高）
   *   · controller = `aiSeatList` 里有的就是 'ai'
   *   · team = 自己一席（各自为战，不做组队）
   *
   * priority 用「人数 - 第几个」表达老顺序：第一个 action 位的 priority 最高。
   * 第 2 步 `nextSeat` 改成按 priority 排序时，老对局走同一条路。
   */
  /*
   * 队伍的归属：关卡写了 `seats.teams`（如 `[['A','B'],['C']]`）就按它——同一组用同一个
   * team 名（`team:<组号>`），否则各队为战（`team = id`）。席位表是 `sameTeam` 的唯一真相。
   */
  const levelTeams = level?.seats?.teams;
  const teamOf = (id: PlayerId): string => {
    if (levelTeams && levelTeams.length > 0) {
      const gi = levelTeams.findIndex((g) => g.includes(id));
      if (gi >= 0) return `team:${gi}`;
    }
    return id;
  };
  /**
   * 席位状态（2026-12-19 预留，用户定）：关卡 `seats.state` 写了就照抄，不写 = active。
   * `passive` 不占回合（肉鸽中立）、`dormant` 平时 passive、被打转 active（预留）。
   */
  const seatStates = level?.seats?.state ?? {};
  const seatTable: Seat[] = seatList.map((id, i) => ({
    id,
    controller: aiSeatList.includes(id)
      ? ({ kind: 'ai', engine: engineForAi({ level: config.aiLevel ?? 'advanced', brain: config.aiBrain ?? null }) } as SeatController)
      : ({ kind: 'human', playerId: 'local' } as SeatController),
    priority: id === firstSeat ? seatList.length + 1 : seatList.length - i,
    team: teamOf(id),
    first: id === firstSeat,
    ...(seatStates[id] && seatStates[id] !== 'active' ? { state: seatStates[id] as SeatState } : {}),
  }));

  const state: GameState = {
    version: CURRENT_VERSION,
    // 记下"是哪一版程序开的局"，读档出问题时用来区分是迁移器 bug 还是老程序写的
    writtenBy: BUILD_VERSION,
    seed,
    config: {
      ...(config.extractZoneId ? { extractZoneId: config.extractZoneId } : {}),
      facilityRules: config.facilityRules ?? 'neutral',
      ...(config.campaignV2 && supportsCampaignV2(config)
        ? { campaignV2: true, campaignEconomy: config.campaignEconomy ?? 'river' } :
        config.mineContest && supportsCampaignV2(config) ? { mineContest: true } :
        config.fortifiedRebuild && supportsFortifiedRebuild(config) ? { fortifiedRebuild: true } : {}),
      size: clampBoardSize(config.size),
      startEra,
      mapStyle: config.mapStyle ?? 'random',
      mapGenerationVersion,
      mapSymmetry: config.mapSymmetry ?? 'fair',
      // 城市边长要存进存档：读档之后建城、上帝模式摆城、界面画城都读它
      citySize,
      aiOpponent,
      aiAlly,
      /*
       * 通用写法：哪些席位由电脑操作。**永远写**，包括空数组。
       *
       * 空数组是有含义的（全是真人），而 `isAiSide` 判的是"这个字段有没有"——
       * 不写空数组的话，一份三人全人局的 config 会落进"老存档"分支，
       * 回头去读 aiOpponent/aiAlly，那是两家局的语义，会读出一个假的答案。
       */
      aiSeats: [...aiSeatList],
      aiLevel:
        config.aiLevel === 'basic'
          ? 'basic'
          : config.aiLevel === 'tactic'
            ? 'tactic'
            : 'advanced',
      /*
       * 内核：`net` = 自博弈练出来的策略网络（见 rl/brain.ts）；
       * `goal` = 实验 AI v3（core/ai-v3.ts，远期规划走目标状态机）。
       *
       * 和上面那些开关一样必须逐个抄进 state.config：读档、复盘、上报、
       * 以及 AI 走子那一刻选哪个内核，读的都是这里。
       *
       * `net` 只在**两席局**里认：那个网络是在 2 人、10×10/12×12 上练的，
       * 三家四家的目标选择与席位顺序它一次都没见过——真让它上不叫测试。
       * `goal` 不设这条限制：v3 内核本身就是按"所有敌人"写的（多人局只是弱一点）。
       *
       * 这一行以前只放行 `net`，`goal` 一律被写成 `script`——面板上点得亮，
       * 开局却还是老引擎，属于"看着生效、其实没生效"（2026-11-21 接按钮时发现）。
       */
      aiBrain:
        config.aiBrain === 'net' && twoSeats
          ? 'net'
          : config.aiBrain === 'goal'
            ? 'goal'
            : 'script',
      /*
       * 编制上限：**只有 v3 读它**（v1 冻结，写死 24）。
       *
       * 必须抄进 state.config：这个对象是逐个白名单抄的，漏一个就等于
       * 那个开关在开局瞬间被吃掉——`unitCap` 第一次加进来时就是漏在这里，
       * 结果"撤编制"的实验跑出来和没撤一模一样（两边都还是 24 个兵）。
       */
      ...(config.unitCap === 'none'
        ? { unitCap: 'none' as const }
        : typeof config.unitCap === 'number' && config.unitCap > 0
          ? { unitCap: config.unitCap }
          : {}),
      // 决战时代模型（v3 专用）：白名单同样要抄，否则开了跟没开一样
      ...(config.aiEraModel === 'const' || config.aiEraModel === 'foe'
        ? { aiEraModel: config.aiEraModel }
        : {}),
      ...(config.aiCrossing === false ? { aiCrossing: false } : {}),
      ...(config.aiPosture === true ? { aiPosture: true } : {}),
      ...(config.aiDecisive === false ? { aiDecisive: false } : {}),
      ...(config.aiScout === true ? { aiScout: true } : {}),
      ...(config.aiPeek === true ? { aiPeek: true } : {}),
      ...(config.aiEconCap === true ? { aiEconCap: true } : {}),
      ...(config.aiEconPlan === true ? { aiEconPlan: true } : {}),
      ...(config.aiCrossSplit === false ? { aiCrossSplit: false } : {}),
      ...(config.aiThreatScale === true ? { aiThreatScale: true } : {}),
      ...(config.aiMass === false ? { aiMass: false } : {}),
      ...(config.aiBreakthrough === false ? { aiBreakthrough: false } : {}),
      ...(config.aiSquad === false ? { aiSquad: false } : {}),
      ...(config.aiNeedSquad === true ? { aiNeedSquad: true } : {}),
      ...(typeof config.aiQualityScale === 'number' && config.aiQualityScale > 0
        ? { aiQualityScale: config.aiQualityScale }
        : {}),
      ...(config.aiRecruitCap === 'auto'
        ? { aiRecruitCap: 'auto' as const }
        : typeof config.aiRecruitCap === 'number' && config.aiRecruitCap >= 0
          ? { aiRecruitCap: config.aiRecruitCap }
          : {}),
      // 统一按注册顺序排好：钩子叠加是有顺序的，顺序漂移会破坏可复现性。
      // 前置没满足的整条剔掉——配置里留着它也没用，反而会让"这局开了什么"
      // 在存档里显示成一句谎话。
      /*
       * 2026-12-24：state.config.expansionIds 写的是「这次真开了哪些」——
       * 包本体（包 id）+ 写出来的子条目 id。**包开不再自动带出子条目**（用户 2026-12-24 定），
       * 所以 `['tactics', 'bloodbath', 'turn-order-comp']` 读回来就是「包本体 + 这两条子条目」，
       * 不会再变成 12 条全开。
       * 规则：按注册顺序排（钩子顺序要稳定）；前置没满足的剔掉；
       *   包生效 → 写包 id；子条目生效（原文写了它 + 前置满足）→ 写子条目 id。
       * 不认识的 id / 前置冲突被剔掉的一律丢掉（和改前一样）。
       */
      expansionIds: (() => {
        const picked = enabledExpansionIds(wantExpansions);
        /* 旧别名（fantasy-heroes → fantasy）要先过表；不能用 normalizeExpansionIds——
         * 它会把「包 + 子条目」压成 `['tactics']`，子条目就丢了 */
        const listed = new Set(aliasExpansionIds(wantExpansions));
        const out: string[] = [];
        for (const e of EXPANSIONS) {
          if (picked.has(e.id)) out.push(e.id);
          for (const r of e.subRules ?? []) {
            if (listed.has(r.id) && picked.has(r.id)) out.push(r.id);
          }
        }
        return out;
      })(),
      enabledUnits: [...pool],
      // 肉鸽：完全无收入。默认不写 = undefined = 老行为（白名单必须逐个抄）
      ...(config.noIncome === true ? { noIncome: true } : {}),
      ...(Array.isArray(config.recruitOnly) ? { recruitOnly: [...config.recruitOnly] } : {}),
      ...(config.holdWinner === true ? { holdWinner: true } : {}),
      ...(Array.isArray(config.noEconomySeats) ? { noEconomySeats: [...config.noEconomySeats] } : {}),
      ...(config.freeRebuild === true ? { freeRebuild: true } : {}),
      ...(config.aiVision === false ? { aiVision: false } : {}),
      /* 允许 AI 看全图（正向语义）：题目/调试显式开，白名单必须抄，漏了就等于被吃掉 */
      ...(config.seeAll === true ? { seeAll: true } : {}),
      // 关掉的那些也要活进 config：兵种池弹层靠它把"关着"的格子画回去，
      // 少了这一行，下一局打开面板会看到整排船又亮了起来。
      disabledUnits: Array.from(disabled).filter((id) => catalog[id]),
      // 人数必须活进 state.config：席位（谁上场、轮到谁、谁还活着）全靠它，
      // 和上面那些开关一样，这个是逐个白名单抄的，漏一个就等于被吃掉。
      playerCount,
      // 时代路线：不填就是 linear（每级 +1 的老科技线）。
      // 必须逐个白名单抄进 config——这里漏一个，存档读回来就退回线性表，
      // 而"这局用的是哪条线"恰恰是最不该悄悄变的东西。
      ...(config.eraRoute ? { eraRoute: config.eraRoute } : {}),
      // 两个字段分工见 MatchConfig：
      //   firstSide = 玩家选的档位（面板记忆）；firstSeat = 实际先手（规则读它）。
      firstSide: config.firstSide === 'B' || config.firstSide === 'random' ? config.firstSide : 'A',
      /*
       * 永远写，哪怕先手就是 A。
       *
       * 一开始只在"不是 A"时才写（想少给老存档加键），结果读的一方分不清
       * "没写"和"写了 A"——自己的测试就先绊了一跤。代价只是一个字段，
       * 换来"读 config 就知道到底谁先动"，值。
       */
      firstSeat,
      commanderMode,
      godMode: config.godMode === true,
      // 上帝模式的能力开关（见 godAbilities；非上帝模式不写，别给普通对局多一个空对象）
      ...(godAbilities ? { god: godAbilities } : {}),
      // 选卡模式要活进 config：读档/联机之后界面才知道"这一局有 BP"
      draftMode,
      // 两档选卡时限同样要活进 config：规则写 deadline 和界面倒计时都读这里。
      // 没填就不写字段，读出来自然回落 DRAFT_BAN_MS / DRAFT_PICK_MS 的默认值。
      ...(config.draftBanMs !== undefined ? { draftBanMs: config.draftBanMs } : {}),
      ...(config.draftPickMs !== undefined ? { draftPickMs: config.draftPickMs } : {}),
      // 逐回合摘要的开关必须活进 state.config：
      // 这个对象的字段是**逐个白名单抄的**，漏一个就等于那个开关在开局瞬间被吃掉。
      // 2026-10-28 就漏了这一个：玩家明明勾了"数据收集"，上传上来却没有摘要，
      // 因为 resetRecorder() 读到的是 undefined。
      recordDetail: config.recordDetail === true,
      /*
       * 脚本强制的战术（窄决策采集用）。产品界面不出这两个字段。
       *
       * 写在这里是因为这个对象是**逐个白名单抄的**——2026-11-06 漏过一次：
       * 加完字段没抄进来，`createMatch` 之后 `state.config.aiDoctrine` 是 undefined，
       * 三组"不同战术"跑出了完全相同的对局，白跑一批。
       * 没值时不写字段，读档老存档不会多出两个空键。
       */
      ...(config.aiDoctrine ? { aiDoctrine: config.aiDoctrine } : {}),
      ...(config.aiDoctrineSeat ? { aiDoctrineSeat: config.aiDoctrineSeat } : {}),
      /*
       * 关卡快照：整包进局面，不是只存 `level:id`。理由见 MatchConfig.level。
       *
       * 这一行绝对不能漏。这个对象是**逐个白名单抄的**，漏一个就等于那个开关在
       * 开局瞬间被吃掉：2026-10-28 漏过 recordDetail（勾了数据收集却没有摘要）、
       * 2026-11-06 漏过 aiDoctrine（三组"不同战术"跑出完全相同的对局）。
       * 关卡漏了比这两个都糟——它不会报错，也不会少一个功能，而是整局**退化成
       * 普通对局**，玩家只会觉得"这关怎么什么都没有"。
       */
      ...(checkedLevel && checkedLevel.ok ? { level: checkedLevel.level } : {}),
      ...(level && supportsLevelChallenges(level) && config.levelChallenges?.length
        ? { levelChallenges: [...new Set(config.levelChallenges)] }
        : {}),
    },
    unitTypes,
    seats: seatTable,
    turn: 1,
    round: 1,
    // 开局第一手是 firstSeat 自己的第 1 个回合（其余席位等轮到它们时从 1 开始）
    seatTurn: { [firstSeat]: 1 },
    current: firstSeat,
    w,
    h,
    tiles,
    cities,
    units,
    // 四个席位都建出来（这一局没坐人的席位名字和金币留着也没人读：
    // 所有遍历都走 seatsOf，不会碰它们）。这样 `players[p]` 永远是定义好的。
    players: {
      A: { id: 'A', name: DEFAULT_PLAYER_NAMES.A, gold: goldOf('A') },
      B: { id: 'B', name: DEFAULT_PLAYER_NAMES.B, gold: goldOf('B') },
      C: { id: 'C', name: DEFAULT_PLAYER_NAMES.C, gold: goldOf('C') },
      D: { id: 'D', name: DEFAULT_PLAYER_NAMES.D, gold: goldOf('D') },
      E: { id: 'E', name: DEFAULT_PLAYER_NAMES.E, gold: goldOf('E') },
      F: { id: 'F', name: DEFAULT_PLAYER_NAMES.F, gold: goldOf('F') },
    },
    nextUnitSeq: initialUnitIds.nextUnitSeq,
    // 雾的初始档（state.fog）。
    //
    // 上帝模式过去一律关雾（`godMode` → fog=false）。2026-12-14（G3）改成
    // 读 `config.god.fogView`：默认组是 `'off'`（关雾，老行为）；显式给了
    // `'A'`/`'B'` 就开雾（以那一方视野看，G7）。
    //
    // 为什么老上帝模式必须关雾：AI 找方向靠两样东西——敌方的城，和**自己视野里**
    // 的敌军（见 ai.ts 的 advanceDistance）。沙盒里常常一座城都不摆，这时候它
    // 唯一的方向来源就是看得见的敌人。实测（12×12、两边各 6 个民兵、一块平地、
    // 没有城）：雾开着，12 个兵两排站到第 80 回合谁都没动一下；雾一关，
    // 5 个回合就打完了一边。所以默认关雾。
    fog: godAbilities ? (godAbilities.fogView ?? 'off') !== 'off' : CONFIG.fogDefault,
    winner: null,
    log: [],
    memory: {
      A: { known: [] },
      B: { known: [] },
      C: { known: [] },
      D: { known: [] },
      E: { known: [] },
      F: { known: [] },
    },
    // 由 `config` 推导的结算规则（2026-12-18 胜负条件重构 第 1 步）：写进 state，
    // `checkWinner` 只读它、不再自己读 godMode / holdWinner / examId / level
    outcome: outcomeOfConfig(config),
  };

  migrateBridges(state);
  // ：本局能查到的物品定义表，按启用的扩展现拼（TOGGLE_RULE 时重建）
  state.itemTable = itemTableFor(state.config.expansionIds);
  /*
   * ── 关卡目标"盯住哪座城"在建局时定死（2026-12-09）────────────────
   *
   * `which: 'strongest'` 指的是**开局时**最强的那座。如果每帧重算，
   * 玩家占领它之后一升级，它就又成了"最强"——目标换成自己刚占的城，
   * 直接判赢（3-3「两张嘴」占领森岭后升级就踩了这个）。
   *
   * 只处理 `takeCity` 且写了 `which` 的；其余目标跟"某座城"无关。
   */
  {
    const goals = state.config.level?.goals ?? [];
    const pinned: Record<string, string> = {};
    goals.forEach((g, i) => {
      if (g.kind !== 'takeCity') return;
      if (g.which !== 'strongest' && g.which !== 'weakest') return;
      const targets = g.target ? [g.target] : seats.filter((p) => p !== g.seat);
      const pool = state.cities.filter((c) => {
        const who = c.originOwner ?? c.formerOwner ?? c.owner;
        return who !== null && who !== undefined && targets.includes(who);
      });
      if (pool.length === 0) return;
      const era = g.which === 'strongest'
        ? Math.max(...pool.map((c) => c.era))
        : Math.min(...pool.map((c) => c.era));
      const pick = pool.filter((c) => c.era === era)[0];
      if (pick) pinned[`goal:${i}`] = pick.id;
    });
    if (Object.keys(pinned).length > 0) {
      state.levelState ??= { fired: [] };
      state.levelState.watchedCities = { ...(state.levelState.watchedCities ?? {}), ...pinned };
    }
  }

  /*
   * 关卡点名的开局兵（`LevelDef.deploy`）。
   *
   * 放在 state 建好之后做，因为"这一格站不站得住"要问规则层（`canStandAt`），
   * 而规则层要一整份 state。
   *
   * 两种摆不上去的情况都**跳过并写进战报**，不让整局建不起来：
   *   · 兵种这一局没有（关卡没把扩展写进 `require`，或者玩家禁用了那个兵）；
   *   · 这一格站不住（作者把兵写到水里、山里、或者跟城/别的兵叠上了）。
   * 静默跳过是最糟的选择——作者会以为"我明明写了"而查不出原因，所以战报里必须有一句。
   */
  const deployedBridges: Unit[] = [];
  for (const p of seats) {
    const list = levelDeploy[p];
    if (!list || list.length === 0) continue;
    for (const d of list) {
      const def = state.unitTypes[d.type];
      if (!def) {
        state.log.push({
          turn: 1,
          player: p,
          text: `关卡部署里的「${d.type}」这一局没有这个兵种，已跳过`,
        });
        continue;
      }
      /*
       * `bridging: !!d.built`（2026-12-07）：开关卡部署里的桥时放行水面。
       *
       * 桥是陆军，站不到水上；但"开局摆一座桥"要放的就是水上那一格。
       * 判据跟着 `built` 走：**只有明说"这是成品桥"的那一刻才放行**，
       * 别的场合它们照样不能站水——不然普通摆兵也能把桥塞进河里。
       */
      if (!canStandAt(state, d.x, d.y, d.type, { bridging: d.built, owner: p })) {
        state.log.push({
          turn: 1,
          player: p,
          text: `关卡部署：${def.name} 在 (${d.x}, ${d.y}) 站不住，已跳过`,
        });
        continue;
      }
      const unit = makeDeployedUnit(state, p, def, d);
      state.units.push(unit);
      if (d.built && isBridgeDef(def)) deployedBridges.push(unit);
    }
  }

  if (level?.musou?.revive && !level.musou.allowProduce) {
    const roster = state.units
      .filter((u) => evolutionsFrom(state, u).length > 0)
      .map((u) => ({ unitId: u.id, type: u.type }));
    if (roster.length) (state.levelState ??= { fired: [] }).musouRoster = roster;
  }

  // 等所有开局兵落位后再铺桥面，避免部署顺序改变其他单位的落点判定。
  for (const unit of deployedBridges) finishDeployedBridge(state, unit);

  /*
   * 无城席位：开局先说一句。
   *
   * 玩家看到对面"没有城"时第一反应是"这是 bug 吧"。一句话讲清三件事：
   * 它没有产线、没有收入、兵打光就输——这样后面看到它不造兵才不会以为是坏了。
   */
  /* 没城的席位（2026-12-18 第 3 步删了 cityless 字段）：按"实际没城"现算，说一句 */
  {
    const citylessNow = seats.filter((p) => !cities.some((c) => c.owner === p));
    if (citylessNow.length > 0) {
      const names = citylessNow.map((p) => state.players[p].name).join('、');
      state.log.push({
        turn: 1,
        player: citylessNow[0]!,
        text: `${names}没有城：没有产线、没有收入。`,
        open: true,
        system: true,
      });
    }
  }

  /*
   * 关卡目标先说一句。
   *
   * 顶栏也有一行常驻的（`levelGoalLine`），但战报里的这一条是"开局那一刻"的记录：
   * 复盘时翻到第 1 条就知道这一局在干什么，不用去猜。
   */
  if (level?.goals && level.goals.length > 0) {
    state.log.push({
      turn: 1,
      player: 'A',
      open: true,
      system: true,
      /*
       * **必须传 `me`**（2026-12-06 修）。
       *
       * 不传的时候 `goalText` 按"目标所有者的口吻"念，而「别硬拼」那关的
       * 目标是 `winner: 'B', loser: 'A', label: '我方弓手'`——所有者是 **B**，
       * 于是念出来是"消灭对方全部**我方弓手**"，主语是乱的。
       * 用户实机看到的正是这一句。
       *
       * 这条战报本来就挂在先手（玩家）名下（上面 `player: 'A'`），
       * 所以按先手视角念才对：`goalText` 会把"我方/敌方"翻过来，
       * 第二关就念成"**别让「对方弓手」被杀**"。
       *
       * 传箭头函数而不是直接 `map(goalText)`：后者会把**下标**当第二个参数
       * 传进 `me`（`goalText(goal, me?)` 的第二个参数），tsc 当场红。
       */
      text: `这一关的目标：${openingObjective(level, state.current) ?? level.goals.map((g) => goalText(g, state.current)).join('；')}`,
    });
  }

  /*
   * 关卡事件：开局也要跑一遍。
   *
   * 为的是 `turn: 1` 那类"这一关一开始就发生"的事件（开场旁白、一开始就在场上的
   * 第三方）。`prev` 传同一份：开局没有"上一手"，所以阵亡/进入区域都不会成立，
   * 只有回合数条件会命中——这正是我们要的。
   */
  runLevelEvents(state, state);

  // 选卡模式：开局先打 BP。放在 state 建好之后——抽样要看 unitTypes 里的池子。
  if (draftMode) {
    state.draft = createDraft(state);
    state.log.push({
      turn: state.turn,
      player: 'A',
      open: true,
      text: `选卡模式：兵种池 ${state.draft.pool.length} 个，各禁 ${state.draft.banSlots} 个、各选 ${state.draft.pickSlots} 个`,
    });
  }

  // "过河只能架桥"这种事必须开局就说清楚。
  // 玩家没有义务从一张缩略图里看出"这条河没有渡口"，
  // 而他要为这件事做的是十个回合的准备。
  if (layout.fordless) {
    state.log.push({
      turn: 1,
      player: 'A',
      text: '这一局的河没有渡口，过河只能架桥',
    });
  }

  /*
   * 开局造星球（2026-12-03 步 8）：**由核心统一做，不交给扩展自己**。
   *
   * 以前是太空包在 `onMatchStart` 里手写"造月球"。那样有两个问题：
   *   ① 扩展必须记得写这个钩子，忘了就不会造图；
   *   ② 核心"造图"和扩展"改初始值"混在一个调用链里，顺序敏感。
   *
   * 现在核心只认 `Expansion.planets` 这份声明，谁的声明谁被造——扩展
   * 不需要任何钩子，只要声明就行。
   *
   * 放在扩展钩子**之前**：扩展的 `onMatchStart` 可能想改刚造出来的图
   * （比如在月球上放点东西），那时图得已经在了。
   */
  initDeclaredBoards(state);

  // 开局类扩展（改变初始金币、城市耐久等）
  for (const e of activeExpansions(state)) {
    e.hooks.onMatchStart?.({ state });
  }
  /*
   * 「规则生效时」钩子（2026-12-20 R2 / E 步）：开局这里调一次，对局中途 `TOGGLE_RULE`
   * 打开某条规则时也调一次（在 `doToggleRule` 里）——**关掉时不调**。紧跟 `onMatchStart`
   * 之后、同一批扩展，顺序一致；中途开包**不补跑** `onMatchStart`，只调这个。
   */
  for (const e of activeExpansions(state)) {
    e.hooks.onRuleEnabled?.({ state });
  }

  if (state.config.campaignEconomy === 'mines' || state.config.mineContest) {
    const sites = placeCampaignMines(state);
    if (sites.length >= 2) state.mineSites = sites;
    else {
      // 无法成对放矿时保留原主重建，经济回退到经典值，避免无矿可争却扣收入。
      if (state.config.campaignV2) state.config.fortifiedRebuild = true;
      delete state.config.campaignV2;
      delete state.config.campaignEconomy;
      delete state.config.mineContest;
      state.log.push({ turn: 1, player: firstSeat, text: '本图缺少双方可达的两处中场矿区，本局采用经典收入。' });
    }
  }

  // 后手补偿：按"实际拿到的开局本金"补一笔。
  // 放在扩展之后算——大征兵那种"开局金币减半"的规则会改本金，补偿要跟着改后的数走，
  // 否则在开了大征兵的局里，5% 会变成"原价本金的 5%"，比预期多一倍。
  //
  // 比例由「先后手补偿」扩展给（按棋盘边长查表），`config.secondGoldBonus` 是
  // 跑批时临时压过它的旋钮：给了正数就以旋钮为准，方便在同一套扩展下扫不同补偿量。
  let bonusRatio = 0;
  for (const e of activeExpansions(state)) {
    bonusRatio += e.hooks.modifySecondGold?.({ state }) ?? 0;
  }
  const override = config.secondGoldBonus ?? 0;
  if (override > 0) bonusRatio = override;
  if (bonusRatio > 0) {
    /*
     * 补偿发给**除了第一个行动者之外的所有人**。
     *
     * 两人局里就是 B——和以前一模一样。三人四人局里，第二个之后的每个人都有
     * "先手已经动过一轮"的劣势，所以都给同样的比例；先手那位一分不补。
     */
    for (const p of seats) {
      // 先手那位不补；其余每人补（两人局就是另一位）
      if (p === firstSeat) continue;
      const extra = Math.round(state.players[p].gold * bonusRatio);
      if (extra <= 0) continue;
      state.players[p].gold += extra;
      state.log.push({
        turn: 1,
        player: p,
        text: `先后手补偿：开局金币 +${extra}（${Math.round(bonusRatio * 1000) / 10}%）`,
      });
    }
  }

  // 先手也要拿到"第一回合收入"。
  // 放在扩展之后：大征兵那种"起始金币减半"应该只减起始本金，不该把这一回合的
  // 收入也一起砍掉——那一份钱是两边都该有的。
  //
  // 想试"先手不领这第一笔"的配平方案时把这个开关打开：
  // 先手就只剩"先动一步"，钱要等自己第一个回合开始才到账。
  if (!config.noFirstIncome) grantOpeningIncome(state, firstSeat);

  /*
   * 关卡写了开局金，就以它为准：**放在所有钩子和"先手第一回合收入"之后强制覆盖**。
   *
   * 为什么不能只在前面给 `players[p].gold` 赋一次：扩展的 `onMatchStart`
   * 和 `grantOpeningIncome` 都会往上加钱（先手实测 +62），前面写的数会被改掉。
   * 作者填的是"这一局开局就该有这么多钱"，那就得是最终值。
   */
  /* 关卡的雾气设定（不写就不动，保持面板/默认） */
  if (level?.setup?.fog !== undefined) state.fog = level.setup.fog;

  const wantGold = level?.setup?.gold;
  if (wantGold) {
    for (const p of seats) {
      const want = wantGold[p];
      if (want !== undefined) state.players[p].gold = want;
    }
  }
  /* 开局金固定（困难词条 `playerGoldFlat`）：盖在 `setup.gold` 之上再夹一次（玩家席位才夹） */
  if ((state.config.levelChallenges ?? []).length > 0) {
    const lim = challengePlayerLimits(state);
    if (lim.goldFlat !== undefined) {
      for (const p of seats) {
        if (isPlayerSeatInChallenge(state, p)) state.players[p].gold = Math.min(state.players[p].gold, lim.goldFlat);
      }
    }
  }

  // 关卡困难模式修饰（仅当玩家勾选 1~3 项困难挑战时生效；未选则零改动）
  const activeChallenges = activeChallengesOf(state);
  if (activeChallenges.length > 0) {
    const limits = challengePlayerLimits(state);
    const enemyBuffs = challengeEnemyBuffs(state);
    if (limits.forceFog) state.fog = true;
    for (const p of seats) {
      if (isPlayerSeatInChallenge(state, p)) {
        state.players[p].gold = challengeOpeningGold(state.players[p].gold, limits.goldPct);
        /* 开局金固定（2027-01-02 加；C-7「囊中羞涩」）：在 % 折扣之后取更少的
         * ——关卡 `setup.gold` 的强制覆盖在后面（`wantGold`），所以这里先按它算，
         * 那边覆盖时再夹一次（见下面 `wantGold` 段） */
        if (limits.goldFlat !== undefined) state.players[p].gold = Math.min(state.players[p].gold, limits.goldFlat);
      } else if (enemyBuffs.goldBonus > 0 && state.cities.some((c) => c.owner === p && !c.ruined)) {
        state.players[p].gold += enemyBuffs.goldBonus;
      }
    }
    /*
     * 「兵微将寡」这类要求：**从玩家手里抽掉开局兵**（2026-12-09）。
     *
     * 只动玩家席位；从后往前抽，等于"部署列表里排在后面的先走"。
     * 抽掉的写一句战报——玩家少了一个兵，得知道是困难要求拿走的，
     * 而不是以为自己看错了。
     */
    for (const { type: goneType, count } of challengeUnitRemovals(state)) {
      let left = count;
      for (let i = state.units.length - 1; i >= 0 && left > 0; i -= 1) {
        const u = state.units[i]!;
        if (u.type !== goneType || !isPlayerSeatInChallenge(state, u.owner)) continue;
        state.units.splice(i, 1);
        left -= 1;
      }
      if (left < count) {
        const name = state.unitTypes[goneType]?.name ?? goneType;
        state.log.push({
          turn: 1,
          player: firstSeat,
          text: `困难要求：开局少一名${name}`,
        });
      }
    }
    /*
     * ── 困难要求：额外敌军 / 敌方兵种加成（2026-12-09）────────────────
     *
     * 顺序：**先摆额外的兵，再套变体**——额外那一个也要吃到射程/视野加成，
     * 不然"多一个弓手"和"弓手更强"这两条在同一个挑战里就对不上。
     */
    {
      const foeSeat = seats.find((p) => !isPlayerSeatInChallenge(state, p));
      const mySeat = seats.find((p) => isPlayerSeatInChallenge(state, p));
      /* 额外给**玩家**摆的兵（2027-01-02 加；C-7「蓝方哨兵」用：开局放些自己阵营的兵在海鳗旁） */
      for (const c of activeChallenges) {
        for (const e of c.modifier?.extraPlayerUnits ?? []) {
          const def = state.unitTypes[e.type];
          const owner = mySeat;
          if (!def || !owner) {
            state.log.push({
              turn: 1,
              player: firstSeat,
              text: `困难要求：额外友军「${e.type}」这一局放不上（兵种不存在或没有玩家席位）`,
            });
            continue;
          }
          if (!canStandAt(state, e.x, e.y, e.type)) {
            state.log.push({
              turn: 1,
              player: firstSeat,
              text: `困难要求：${def.name} 在 (${e.x}, ${e.y}) 站不住，已跳过`,
            });
            continue;
          }
          state.units.push(makeDeployedUnit(state, owner, def, e));
        }
      }
      for (const c of activeChallenges) {
        for (const e of c.modifier?.extraEnemyUnits ?? []) {
          const def = state.unitTypes[e.type];
          /* 1 席关卡（没有敌方席位，C-4「血池」）：若这个兵种带收容物席位（`def.seat`
           * 声明了 `@<type>`，如收割者 `@reaper`），照样能摆——它自己认领收容物席位，
           * 不用“敌方席位”。`fireUnitSpawnedForNew` 结尾会把 owner 收编到那个席位。 */
          const owner = foeSeat ?? (def?.seat !== undefined ? firstSeat : undefined);
          if (!def || !owner) {
            state.log.push({
              turn: 1,
              player: firstSeat,
              text: `困难要求：额外敌军「${e.type}」这一局放不上（兵种不存在或没有敌方席位）`,
            });
            continue;
          }
          if (!canStandAt(state, e.x, e.y, e.type)) {
            state.log.push({
              turn: 1,
              player: firstSeat,
              text: `困难要求：${def.name} 在 (${e.x}, ${e.y}) 站不住，已跳过`,
            });
            continue;
          }
          state.units.push(makeDeployedUnit(state, owner, def, e));
        }
      }
    }
    /*
     * `shiftEnemyUnits`：把敌方某种兵整体挪一段（"敌方信使跑得更远"这类）。
     *
     * 放在额外敌军之后：先把护卫摆好，再整体推——顺序反了的话，
     * 推过去的落点可能正好压上刚补的那个兵。
     * 落点站不住就保留原位并写战报，宁可"没加成"也不要塞进水里。
     */
    for (const c of activeChallenges) {
      for (const sh of c.modifier?.shiftEnemyUnits ?? []) {
        for (const u of state.units) {
          if (u.type !== sh.type || isPlayerSeatInChallenge(state, u.owner)) continue;
          const nx = u.x + (sh.dx ?? 0);
          const ny = u.y + (sh.dy ?? 0);
          if (!canStandAt(state, nx, ny, u.type, { moving: u })) {
            state.log.push({
              turn: 1,
              player: firstSeat,
              text: `困难要求：${state.unitTypes[u.type]?.name ?? sh.type} 挪不到 (${nx}, ${ny})，保持原位`,
            });
            continue;
          }
          u.x = nx;
          u.y = ny;
        }
      }
    }
    /*
     * `enemyTypeStats` 走**逐单位变体**，不改 `unitTypes` 里那份原定义。
     *
     * 上一版是直接改本局兵种表：写法简单，但只要玩家和敌人用同一个兵种，
     * 玩家也会被加射程/视野（"急行靴给敌人也加了"那类担心正是这个形状）。
     * 现在只有**敌方席位**的兵被换成变体 id，原兵种一个字没动。
     */
    for (const c of activeChallenges) {
      for (const st of c.modifier?.enemyTypeStats ?? []) {
        const plus = {
          ...(typeof st.range === 'number' ? { range: st.range } : {}),
          ...(typeof st.vision === 'number' ? { vision: st.vision } : {}),
        };
        if (plus.range === undefined && plus.vision === undefined) continue;
        applyVariantToSeat(state, (owner) => !isPlayerSeatInChallenge(state, owner as PlayerId), st.type, plus);
      }
    }
    for (const u of state.units) applyChallengeUnitBuff(state, u);
    /*
     * 困难词条「涉水而过」：开局把所有**地形桥**都变成浅流。
     *
     * 放在建局最后（在摆完兵、套完加成之后）：桥是开局部署的一部分（单位桥
     * 的桥面在 `finishDeployedBridge` 里铺上），这里统一把它们拆掉、底座改浅流。
     * 桥上的兵如果因此站不住（陆军站在浅流上是能站的，只有桥本身没了），
     * 由 `refreshMemory` 和规则层照常处理；这里只改地形与桥面记录。
     */
    if (isBridgeToShallowActive(state)) {
      const earth = earthTiles(state);
      for (let i = 0; i < earth.length; i += 1) {
        const tile = earth[i];
        if (!tile || (!bridgeAt(tile) && tile.terrain !== 'bridge')) continue;
        const next: Tile = { ...tile, terrain: 'shallow' };
        delete next.bridge;
        earth[i] = next;
      }
      // 开局摆的桥是"桥单位 + 脚下桥面"（挂了 `bridge` 能力的兵）。桥面已经改浅流，
      // 桥单位跟着撤掉——不然场上还飘着一个"桥"对着浅流。
      const bridges = state.units.filter((u) => isBridgeDef(state.unitTypes[u.type]) && u.hp > 0);
      if (bridges.length > 0) state.units = state.units.filter((u) => !bridges.includes(u));
      state.log.push({
        turn: 1,
        player: firstSeat,
        text: '困难要求：桥都被水淹成了浅流',
        open: true,
        system: true,
      });
    }
    /*
     * 困难词条「崎岖难行」（2026-12-30，C-4 用）：开局把整张图（地球）上某种地形改成另一种
     * （例如 平原 → 丘陵）。和「涉水而过」同一时段（建局最后、摆完兵之后）；
     * 只改 `terrain` 字段，城/桥不动；改完刷新视野记忆。
     */
    for (const c of activeChallenges) {
      for (const tb of c.modifier?.terrainBoost ?? []) {
        const earth = earthTiles(state);
        const area = tb.area;
        const ring = tb.ring;
        const mod = tb.when?.mod;
        let changed = 0;
        for (let i = 0; i < earth.length; i += 1) {
          const tile = earth[i];
          if (!tile || tile.terrain !== tb.from) continue;
          const width = earthW(state);
          const x = i % width;
          const y = Math.floor(i / width);
          if (area && (x < area.x0 || x > area.x1 || y < area.y0 || y > area.y1)) continue;
          if (ring) {
            /* 切比雪夫距离（方圈）：`max(|dx|, |dy|)` 在 [min, max] 之间才改 */
            const d = Math.max(Math.abs(x - ring.at[0]), Math.abs(y - ring.at[1]));
            if (d < (ring.min ?? 0) || d > ring.max) continue;
          }
          if (mod && (((x + 2 * y) % mod[0]) + mod[0]) % mod[0] !== mod[1]) continue;
          earth[i] = { ...tile, terrain: tb.to as Tile['terrain'] };
          changed += 1;
        }
        if (changed > 0) {
          state.log.push({
            turn: 1,
            player: firstSeat,
            text: `困难要求：${changed} 格${tb.from}变成了${tb.to}`,
            open: true,
            system: true,
          });
        }
      }
    }
    if (state.config.level && activeChallenges.some(c => c.check?.kind === 'holdHalfWall')) {
      const owner = primaryPlayerSeatOfLevel(state.config.level);
      const city = state.cities.find(c => c.owner === owner && !c.ruined);
      if (city) {
        const ls = state.levelState ??= { fired: [] };
        ls.historic = { ...ls.historic, defendedCity: { id: city.id, owner, initial: city.hp, lowest: city.hp } };
      }
    }
    state.log.push({
      turn: 1,
      player: firstSeat,
      text: `困难模式已激活（★×${activeChallenges.length}）：${activeChallenges.map((c) => c.title).join('、')}`,
    });
  }

  refreshMemory(state);
  // 出场通知收口（2026-12-18）：开局摆的兵（关卡 deploy / 开局编制 / 挑战额外敌军）也要被通知到
  fireUnitSpawnedForNew(state);
  return state;
}

/** 在城外围着城市找一块能站人的空地 */
function freeSpotNear(
  tiles: Tile[],
  w: number,
  h: number,
  city: City,
  units: Unit[],
): { x: number; y: number } | null {
  const cx = city.x + Math.floor(city.size / 2);
  const cy = city.y + Math.floor(city.size / 2);
  for (let r = 2; r <= 7; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) + Math.abs(dy) !== r) continue;
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const t = tiles[y * w + x];
        if (!t || !terrainPassable(surfaceTerrain(t)) || t.terrain === 'city') continue;
        if (units.some((u) => u.x === x && u.y === y)) continue;
        return { x, y };
      }
    }
  }
  return null;
}

/** 生成一个随机的开局种子，UI 用 */
export function randomSeed(): number {
  return Math.floor(Math.random() * 2_000_000_000) + 1;
}
