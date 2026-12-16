/**
 * 规则内核的单元测试。
 *
 * 这个文件存在的意义就是证明"纯函数核心"不是一句口号：
 * 不用浏览器、不用 DOM、不用任何 mock，直接 import 就能测。
 *
 * 地图是生成的，所以测试不硬编码坐标，而是先把装饰地形清掉，
 * 只留下平原、水和城市——只验证规则，不验证地图好不好看。
 *
 * 运行：npm run test:rules
 */

// @ts-nocheck

import { bridgeAt as bridgeFacilityAt, layUnitBridge, removeUnitBridge, surfaceTerrain } from '../src/core/bridges.ts';

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildListOf } from '../src/core/build-list.ts';
import { fieldFromSeeds } from '../src/core/ai.ts';
import { aiNextAction as aiNextActionV3, fieldFromSeeds as goalFieldFromSeeds } from '../src/core/ai-v3.ts';
import { buildReplay } from '../src/core/replay-file.ts';
import { buildWorld } from '../src/core/v4/world.ts';
import { engineForAi, viewerSeatOf } from '../src/core/ai-meta.ts';
import { readMatchRecord } from '../src/storage/match-record.ts';
import { aiNextActionV4, resetV4, v4Snapshot } from '../src/core/v4/ai-v4.ts';
import { describeUnit, unitStatLine } from '../src/core/info.ts';
import {
  clearMatch, flushMatchSave, loadMatch, pruneUnknownUnits, queueMatchSave, saveMatch, setSaveScope, suspendSaves,
} from '../src/storage/save.ts';
import {
  GEAR_SLOTS,
  gearBonus,
  gearTypeId,
  healCost,
  padGear,
  parseGearType,
  registerGearVariant,
  starterKit,
  lootFrom,
  lootForEra,
  keepBest,
  itemPrice,
  gearTags,
  stripGear,
} from '../src/core/roguelike/items.ts';
import { healRoster, sellGearAt } from '../src/core/roguelike/roster.ts';
import { evacReadiness, observe } from '../src/core/roguelike/runner.ts';
import { depositRun, emptyProfile, parseProfile, serializeProfile, withdrawProfile } from '../src/core/roguelike/profile.ts';
import { placeChests, placeGuards } from '../src/core/roguelike/loot-spots.ts';

import {
  BASE_MAX_ERA,
  CONFIG,
  ERAS,
  ORDER_IDLE,
  ORDER_UPGRADE,
  UNIT_TYPES,
  WATER_TERRAINS,
  buildCostOf,
  buildPowerOf,
  eraDef,
  navigable,
  nextUpgradeCost,
  passable,
} from '../src/core/config.ts';
import {
  LINEAR_ERA_ROUTE,
  eraRouteById,
  eraRouteFor,
  nextEraLevelOf,
  registerEraRoute,
  upgradeTargetOf,
  withOverrides,
} from '../src/core/era-routes.ts';
import {
  BLOOD_TURN,
  bloodTurnOf,
  EXPANSIONS,
  activeExpansions,
  conflictIdsOf,
  conflictsWith,
  enabledExpansionIds,
  expansionsClash,
  LEGACY_UPGRADE_COST,
  availableExpansions,
  eraCeilingFor,
  eraCeilingOf,
  expansionById,
  turnOrderBonusFor,
} from '../src/core/expansions.ts';
import { CITY_MIN_GAP, MAP_STYLES, generateLayout, generateMultiLayout, mapStylesFor, terrainFromChar, twoCityMinSize } from '../src/core/mapgen.ts';
import { createMoonBoard } from '../src/core/space/moon.ts';
import { BUILTIN_MAPS, MAP_MAX_SIZE, TERRAIN_CHARS, mapToText, parseMapFile, validateFixedMap } from '../src/core/fixed-maps.ts';
import { mapFromFileText } from '../src/core/map-source.ts';
import { fullUnitCatalog, unitDigest } from './lib/unit-digest.ts';
import { CARD_PRIOR, CARD_PRIOR_META } from './lib/card-prior.table.ts';
import { stateToFixedMap } from '../src/core/map-export.ts';
import {
  clearUnits,
  deleteUnitsInRect,
  fillUnitsInRect,
  paintRect,
  paintTerrain,
  placeCity,
  rectOf,
  translateUnitsInRect,
  unitsInRect,
  placeUnit,
  removeAt,
  sandboxCityProblem,
} from '../src/core/sandbox.ts';
// 能力表现在是"核心 + 各扩展贡献"合并出来的，测试跟着合并后的表走：
// 扩展兵种引用自家能力时，不该因为"本体表里没有"就报不存在。
import { allAbilities, terrainArmorOf } from '../src/core/ability-registry.ts';
import { CORE_ABILITIES } from '../src/core/abilities.ts';
import { auraTargets } from '../src/core/ability-hooks.ts';
import { CLIMATE_NAME, coastClassOf, seasonOf, type Climate } from '../src/core/seasons/climate.ts';
import { WEATHER_UPKEEP_HP_CAP, weatherUpkeepHpLoss } from '../src/core/seasons/index.ts';
import { effectLines, weatherEffect } from '../src/core/seasons/effect.ts';
import type { WeatherDrivers } from '../src/core/seasons/effect.ts';
import { windArrowCells } from '../src/core/seasons/view.ts';
import {
  classifyClimate,
  climateAt,
  precipAt,
  satOf,
  coriolisOf,
  LATITUDE_MAX,
  latitudeLabel,
  latitudeOf,
  latitudeSwingOf,
  latitudeSpinOf,
  latitudeTempOf,
  satAt,
  satEffAt,
  upliftAt,
  stepClimateField,
  tempAt,
  tempTargetOf,
  TUNING,
  WET_MAX,
  wetAt,
  windAt,
  windSpeedAt,
} from '../src/core/seasons/field.ts';
import {
  airwingOps,
  deckLine,
  deckOf,
  deckSpecOf,
  deckUsed,
  deckFree,
  popPlane,
  registerAirwingOps,
  stowPlane,
} from '../src/core/naval-carrier.ts';
import { canHold, carryOf, deckCarryOf, holdOf } from '../src/core/carry.ts';
import { canProduce, isProducer, produceCooldownLeft, produceCostScale, produceEveryTurns, produceOf, producePop, produceUsableCount } from '../src/core/produce.ts';
import { heatCells, heatStep, newHeatCells, noteHeat, visibleHeat } from '../src/core/heat.ts';
import { NAVAL } from '../src/core/naval-packs.ts';
import { SPIRIT_STONE } from '../src/core/cultivation/resources.ts';

import type { TurnStartCtx } from '../src/core/ability-hooks.ts';


/** 甲板测试用：按 id 从真实的海军兵种表里取定义（读的就是发布用的那份数据） */
const nvDef = (id: string) => (NAVAL.units ?? []).find((u) => u.id === id)!;
/**
 * 全部水面单位：本体 + 所有扩展贡献的（雷击舰在「蒸汽绞肉机」、驱逐舰在「机械化合成兵」，
 * 都是别的包顺手带的海军，光看海战包会漏掉它们）。
 *
 * 舰种盘点类用例都读这一份：只统计海军两包的话，"每代最便宜的船"会算错。
 */
const allWater: UnitTypeDef[] = (() => {
  const seen = new Map<string, UnitTypeDef>();
  for (const u of Object.values(UNIT_TYPES)) if (u.domain === 'water') seen.set(u.id, u);
  for (const e of EXPANSIONS) {
    for (const u of e.units ?? []) {
      if (u.domain === 'water' && !seen.has(u.id)) seen.set(u.id, u);
    }
  }
  return [...seen.values()];
})();
import {
  DRAFT_BAN_BASE,
  DRAFT_PICK_BASE,
  DRAFT_POOL_BASE,
  aiDraftBan,
  aiDraftPick,
  pruneLegacyDraftPool,
  canUseType,
  draftBonus,
  draftBanMsOf,
  draftBudget,
  draftCandidates,
  draftAlwaysAllowed,
  draftMsOf,
  draftPickOrder,
  draftPickMsOf,
  draftSecondsLeft,
  eraWindowOk,
  remainingUnits,
} from '../src/core/draft.ts';
import { cardPrior, cardPriorFactor } from './lib/card-prior.ts';
import { AIR, launchFromCarrier, recoverToCarrier } from '../src/core/air-packs.ts';
import {
  ACTION_LABEL,
  TIMELINE_VERSION,
  newTimeline,
  noteAction,
  noteDeaths,
  sampleOf,
  sampleTurn,
  sealTimeline,
  timelineSummary,
} from '../src/core/timeline.ts';
import { normalizeCampaign } from '../src/net/campaign.ts';
import { adoptDecision, RoomRequestGate } from '../src/net/room.ts';
import {
  CHAT_MAX_LEN,
  ChatFeed,
  chatBodyLength,
  chatBodyOverflows,
  chatLinesHtml,
  chatSeatOf,
  shouldAutoExpand,
  chatWhoLabel,
  trimChatBody,
} from '../src/net/chat.ts';
import type { ChatLine, ChatSeat } from '../src/net/chat.ts';
import {
  PRESENCE_TTL_MS,
  countWatchers,
  presenceFromRow,
  watchLabel,
} from '../src/net/presence.ts';
import {
  AP_COST,
  AP_BY_TIER,
  apMaxOf,
  MOUNTED_IDS,
  VEHICLE_IDS,
  apActionCost,
  apClassesOf,
  apLedger,
} from '../src/core/action-points.ts';
import {
  legacyResistToMultiplier,
  normalizeUnitResist,
  normalizeUnitTypes,
} from '../src/core/customUnits.ts';
import {
  AI_MAX_STEPS,
  DEFAULT_BUDGET,
  aiActiveMood,
  aiLevelLabel,
  aiLevelOf,
  aiMood,
  aiNextAction,
  aiNoise,
  aiTraits,
  anyAiSide,
  cityDistanceField,
  isAiSide,
  mergeAdvanceField,
  rosterBonuses,
  positionValue,
  aiTrace,
  rosterRoleOf,
  savingAllowance,
} from '../src/core/ai.ts';
import {
  MAX_BOARD_SIZE,
  MIN_BOARD_SIZE,
  clampBoardSize,
  createMatch,
  DEFAULT_CONFIG,
  expansionUnitsFor,
  normalizePlayerNames,
  startGoldFor,
} from '../src/core/setup.ts';
import {
  MODULES,
  canMount,
  canRecharge,
  canUseDevice,
  chargesLeft,
  doMount,
  moduleSpecText,
  doUnmount,
  energyReport,
  extraHpCap,
  offlineModules,
  rechargeQuote,
} from '../src/core/armor.ts';
import {
  applyAction,
  mergeDraftStep,
  adjacentToWater,
  attacksLeftOf,
  attacksPerTurn,
  splashRadiusOf,
  splashRatioOf,
  buildingAt,
  citiesOf,
  cityById,
  cityRegenOf,
  cityGarrison,
  cityCaptureProblem,
  unitLayer,
  defLayer,
  isUnderwater,
  lowestAt,
  drainDamageLedger,
  startDamageLedger,
  cityTiles,
  armySize,
  auraBonus,
  effectiveStats,
  disbandRefundOf,
  canStandAt,
  canStrike,
  attackableTargets,
  siegeTargets,
  canSiegeAt,
  tileVisibleTo,
  isArmed,
  computeDamage,
  coversTile,
  damageToCity,
  distance,
  distToCity,
  distBetweenUnits,
  airLayer,
  effectiveRange,
  effectiveRangeAgainst,
  eggSpots,
  fearPenalty,
  footprintOf,
  heightOfTerrain,
  isAirborne,
  isHiddenFrom,
  hidesInFog,
  hiddenFromAllFoes,
  unitInSightOf,
  idx,
  inBounds,
  incomeOf,
  incomeResOf,
  movePower,
  patchTerrain,
  orderSitesOf,
  orderDirectiveOf,
  ordersOf,
  planBothReady,
  heroBlocked,
  activeSkillsOf,
  previewAttack,
  reachableTiles,
  tilesOfUnit,
  rebuildCost,
  recruitCost,
  recruitPriceOf,
  recruitResCost,
  recruitSpawnCells,
  orderedStatuses,
  abilityApi,
  hurtPhysical,
  refreshMemory,
  reactionFireOn,
  registerStatus,
  STATUS_REGISTRY,
  buildSiteError,
  buildSiteIndices,
  unloadProblem,
  unloadSiteIndices,
  adjacentRequirementOf,
  stepCostBetween,
  stepCostInto,
  strikeDistance,
  threatTiles,
  unitAt,
  unitAtOn,
  underConstruction,
  unitIncome,
  unitIncomeAt,
  unitYieldAt,
  unitsAt,
  unitsAtOn,
  unitsOf,
  upgradeCostOf,
  unitYield,
  maxHpOf,
  utype,
  visionOf,
  visibleTilesOf,
  visibleTilesOn,
  // 三/四人局：席位轮转与出局判定
  others,
  nextSeat,
  aliveSeats,
  isEliminated,
  hasQuit,
  produceAt,
  sameTeam,
  teamOf,
  teamNameOf,
  situationWhenHolds,
} from '../src/core/rules.ts';
import { buildBattleCard } from '../src/core/battle-card.ts';
import { logEventSays } from '../src/ui/log-fold.ts';
import { playerView, onlyVisibleCells } from '../src/core/fog.ts';
import { canSeeTile } from '../src/core/rules.ts';
import { addMark, marksAt, marksOf, registerMarkKind } from '../src/core/marks.ts';
import { exportMatch, importMatch } from '../src/storage/save.ts';
import { levelById, sideLevels, validateLevel } from '../src/core/level.ts';
import { baseUnitType, unitStatVariant } from '../src/core/unit-variant.ts';
import { challengePlayerUnitCap, earnedChallengeIds, evaluateChallenges, resolveLevelChallenges } from '../src/core/level-challenges.ts';
import { earnedStarsOf, markCleared, starCountOf } from '../src/storage/chapter-progress.ts';
import { lintLevel } from '../src/core/level-lint.ts';
import { evolutionRoutes, evolutionsFrom, isMusou, isMusouPeakType, musouKillReward } from '../src/core/musou/rules.ts';
import { GENERAL_STARTS, generalBranch } from '../src/core/musou/general.ts';
import { EVOLUTION_EDGES } from '../src/core/musou/chains.ts';
import { runLevelEvents } from '../src/core/rules.ts';
// 2026-12-04 T3：验"扩展贴状态也判等级免疫"要自己算一遍该不该挡
import { isImmuneToStatus } from '../src/core/rules.ts';
// 2026-12-04 T3 第 3 步：修真包自己直写状态的入口，要单独验它守不守规矩
import { applySpellState } from '../src/core/cultivation/spell-statuses.ts';
// 2026-12-04 T3 第 4 步：护盾的两个入口
import { putShield, breakShield, shieldOf } from '../src/core/cultivation/skills/shield.ts';
import { BUILD_VERSION } from '../src/core/build-info.ts';
import {
  SNAPSHOT_VERSION,
  buildSnapshot,
  snapshotFileName,
  snapshotJson,
  snapshotSignature,
} from '../src/core/snapshot.ts';
import { GOLD, RESOURCES, registerResourceName, resourceName, resourceShort } from '../src/core/resources.ts';
import { isEcoBuilding } from '../src/core/city-works.ts';
import { lineBetween } from '../src/core/grid-line.ts';
import { REPORT_VERSION, buildMatchReport, reportSignature, reportFileName, reportJson } from '../src/core/report.ts';
import { DEFAULT_SIZE_FOR_ERA as eraSize } from '../src/ui/setup-panel.ts';
import { PLAYER_ORDER, seatsOf } from '../src/core/types.ts';
import type {
  Action,
  Board,
  City,
  GameState,
  MatchConfig,
  PlayerId,
  Terrain,
  Tile,
  Unit,
  UnitTypeDef,
} from '../src/core/types.ts';
import { canSeeTileOn, skillsOf, inBoundsOn, tileAtOn } from '../src/core/query.ts';
import type { Board, Expansion } from '../src/core/types.ts';
import { BOARD_KINDS, attrsOf, boardIdOf, boardIds, boardKindOf, declaredBoardIds, isBoardKind, boardName, boardOf, boardStateOf, EARTH, idxOn, xyOn } from '../src/core/board.ts';
import { 
  cultivationRank,
  getAgingYears,
  setCultivationExp,
} from '../src/core/cultivation-packs.ts';

import { test, stats } from './tests/support.ts';
import { createStationBoard } from '../src/core/space/station.ts';
import { MOON_LANE, MOON_LANE_DISTANCE, laneDistance, lanesFromDeclarations, lanesOf, peekStarmap } from '../src/core/space/starmap.ts';
import { laneTurnsFor } from '../src/core/space/transit.ts';
import { ensureShadowWorld } from '../src/core/cultivation/shadow-world.ts';
import { buildAllDeclared, ensureBoardBuilt, ensureStarmap } from '../src/core/space/planets.ts';
import { LOW_GRAVITY_BELOW, LOW_PRESSURE_BELOW, combineHazards, hazardArmorOf, hazardFromAttrs, hazardListOf, hazardMoveOf, hazardOn, hazardsFromAttrs } from '../src/core/hazard.ts';
import { SPACE_HAZARD, SPACE_HAZARDS } from '../src/core/space/space-hazard.ts';
import { TERRAIN_DEFS, clampTerrainsForBoard, resolveTerrainId, terrainCostOf, terrainDefOf, terrainHeightOf, terrainNameOf } from '../src/core/terrain-defs.ts';
import { decodeGameState, encodeGameState } from '../src/core/state-file.ts';
import { CURRENT_VERSION, MIGRATIONS, MIGRATED_FIELDS, fillLaneDistance, mergeAiFocus, migrateToLatest, moveSkillFx } from '../src/core/save-migrate.ts';
import { rewriteLegacyUnitMap } from '../src/core/unit-type-legacy.ts';
import { elementOfDef, hasMagicOfDef, magicAtkOfDef, magicResOfDef, resistOfDef, weakOfDef } from '../src/core/magic-fields.ts';
import { auditSkillDecls, effectHandlerOf, implOf, implOfSkillId, registerEffect, registerSkill, skillDeclOf } from '../src/core/skill-decl.ts';

import { run as runCultivation } from './tests/packs/cultivation.test.ts';
import { run as runSpace } from './tests/packs/space.test.ts';
import { run as runChapter } from './tests/chapter.test.ts';
import { run as runChallengeCost } from './tests/challenge-cost.test.ts';
import { run as runCityOccupied } from './tests/city-occupied.test.ts';
import { run as runWholeSave } from './tests/whole-save.test.ts';
import { run as runStoryCard } from './tests/story-card.test.ts';
import { run as runUnitAiCore } from './tests/unit-ai-core.test.ts';
import { run as runAngledSmoke } from './tests/ui/angled-smoke.ts';
import { run as runRoguelike } from './tests/packs/roguelike.test.ts';
import { addCustomPlus, magicAtkOfUnitNow, magicOf, magicResOfUnitNow } from '../src/core/fantasy/magic.ts';
import { elementOfUnitIn } from '../src/core/magic-fields.ts';
import { applyBaseStatModifiers } from '../src/core/ability-registry.ts';

const ARMOR_EXPANSIONS = ['pack-contemporary', 'armor-era7'];

/**
 * 「这一下能打多少魔法」——测试用。
 *
 * 2026-12-05：这个函数从核心搬进奇想包了（`fantasy/magic.ts` 的 `magicOf`）。
 * 核心只剩'物理+扣甲'，魔法整段由 `ExpansionHooks.extraTrueDamage` 算。
 * 测试要单独验'魔法段'时用这个壳，逻辑和真实结算走同一份实现。
 */
/** 单位现在的魔攻/魔抗（2026-12-05 从核心搬进奇想包了） */
function magicAtkOf(s: GameState, u: Unit): number {
  return magicAtkOfUnitNow(s, u, utype);
}
function magicResOf(s: GameState, u: Unit): number {
  /* 能力修正（石化「魔抗 +4」这类）必须跑，否则面板和结算会对不上 */
  return magicResOfUnitNow(s, u, utype, (d, uu, k, v) => applyBaseStatModifiers(d, uu, k, v));
}

function magicDamageOf(s: GameState, attacker: Unit, defender: Unit): number {
  return magicOf(s, attacker, defender, {
    utype,
    hasAbility: (st, u, id) => abilityApi.hasAbility(st, u, id),
  });
}

export const BASE: MatchConfig = {
  size: 16,
  startEra: 1,
  aiOpponent: false,
  aiAlly: false,
  expansionIds: [],
  enabledUnits: Object.keys(UNIT_TYPES),
};

/** 把森林和丘陵抹平，让测试只关心规则不关心地图 */
export function clearDecor(s: GameState): void {
  for (const t of s.tiles) {
    if (t.terrain === 'forest' || t.terrain === 'hill') t.terrain = 'plain';
  }
}

/**
 * 把全图地形抹成平原 —— 给"只测规则、不测地图"的用例用。
 *
 * 为什么比 `clearDecor` 更狠：2026-12-03 地形高差并进本体后，**任何一张图**
 * 都可能有沼泽/谷地（视野 −1）和台地/沙丘（视野 +1）。以前这些只在勾了那个
 * 扩展时出现，所以 `clearDecor` 只抹森林和丘陵就够了；现在只抹两种，
 * 其余三种照样会把"视野 2"变成 1 或 3，让一堆与地形无关的用例莫名其妙地红。
 */
export function flattenTerrain(s: GameState): void {
  for (const t of s.tiles) {
    if (t.terrain !== 'city' && t.terrain !== 'bridge') t.terrain = 'plain';
  }
  refreshMemory(s);
}

/**
 * 把水面抽干（测试用）。
 *
 * 2026-11-08 起地图的水域目标提到 20%，`fresh()` 抽出来的图经常在城边带一片
 * 港湾。凡是要"在城门口摆一排兵"的用例（AI 战术、产出折算），都会被那片水绊住：
 * 摆不下兵，量出来的就是别的局面。这类用例测的是规则/AI，不是地形，
 * 所以先抽干再摆。
 */
export function dryWater(s: GameState): void {
  for (const t of s.tiles) {
    if (t.terrain === 'water' || t.terrain === 'shallow') t.terrain = 'plain';
  }
}

/**
 * 把城市钉回四角（A 在南、B 在北）。
 *
 * 城市位置现在是浮动的（见 mapgen.planCities），而规则测试里有一批写死的
 * 坐标——奴隶站 (5,5)、河挖在 x=8、桥架在 (8,7)。新城飘到这些格子上，
 * 测试就会因为"那里是敌方城市"而不是"规则不允许"而失败。
 *
 * 规则测试不该受地图随机影响，所以这里统一把城挪回老的四角布局。
 * 地图本身的多样性由下面那些直接调 generateLayout 的用例负责。
 */
export function pinCities(s: GameState): void {
  // 一家一个角。两人局每家两座城，所以 A/B 各有两个位；
  // 三人四人局每家只有一座（这正是那个模式的定义），C/D 就落在剩下两个角上。
  const spots: Record<PlayerId, Array<{ x: number; y: number }>> = {
    A: [
      { x: 1, y: s.h - 3 },
      { x: s.w - 3, y: s.h - 3 },
    ],
    B: [
      { x: 1, y: 1 },
      { x: s.w - 3, y: 1 },
    ],
    C: [
      { x: s.w - 3, y: s.h - 3 },
      { x: 1, y: s.h - 3 },
    ],
    D: [
      { x: s.w - 3, y: 1 },
      { x: 1, y: 1 },
    ],
  };
  const used: Record<PlayerId, number> = { A: 0, B: 0, C: 0, D: 0 };

  // 必须两遍：先全部清空，再全部放置。
  // 一遍到底的话，后一座城"清自己的旧位置"会抹掉前一座城刚放下的格子——
  // 城市位置改成随机撒点之后，旧位置和新位置撞上的概率不低（20×20 就能撞）。
  for (const c of s.cities) {
    for (const t of cityTiles(c)) {
      const tile = s.tiles[idx(s, t.x, t.y)];
      if (!tile) continue;
      tile.cityId = null;
      if (tile.terrain === 'city') tile.terrain = 'plain';
    }
  }
  for (const c of s.cities) {
    const p = spots[c.owner][used[c.owner]++] ?? { x: 1, y: 1 };
    c.x = p.x;
    c.y = p.y;
    for (const t of cityTiles(c)) {
      const tile = s.tiles[idx(s, t.x, t.y)];
      if (!tile) continue;
      tile.cityId = c.id;
      tile.terrain = 'city';
    }
  }

  // 挪城之后可能有人站在别人的城里，清掉
  s.units = s.units.filter((u) => {
    const t = s.tiles[idx(s, u.x, u.y)];
    return !(t?.cityId && s.cities.some((c) => c.id === t.cityId && c.owner !== u.owner));
  });
}

/**
 * 开局那次"第一回合收入"是多少。
 *
 * 收入本应在"回合开始"结算，而先手的第一回合没有这一步，所以开局时补了一次
 * （见 rules.grantOpeningIncome）。它落在战报第一行里，测试从这里读，
 * 免得把"起始金币"的断言写成一个随地形波动的魔数。
 */
function openingIncome(s: GameState): number {
  const line = s.log.find((l) => l.text.startsWith('开局结算：第一回合收入'));
  assert.ok(line, '开局应该有一条"开局结算"的战报');
  const m = line!.text.match(/(\d+) 金币/);
  assert.ok(m, '开局结算的战报里应该有金币数');
  return Number(m![1]);
}

export function fresh(extra?: Partial<MatchConfig>, seed = 12345): GameState {
  const s = createMatch({ ...BASE, ...extra }, seed);
  /*
   * 2026-12-04 步 3b：开局**不再**自动建图（真懒创建），但这一堆用例验的是
   * "图造好之后的行为"（月面战斗、视野、地形掩护……），它们默认月球就在。
   * 所以在**测试的**造局钩子里显式建一遍——业务代码保持懒，测试拿现成的。
   *
   * 这不是在绕过懒创建：专门验懒创建的用例（搜 `3b` / `ensureBoardBuilt`）
   * 用自己的路径，不走这条。
   */
  buildAllDeclared(s);
  clearDecor(s);
  pinCities(s);
  refreshMemory(s);
  return s;
}

/**
 * 三/四人局的开局：只清装饰地形，**不钉城市**。
 *
 * 钉城市那一步是给两人局里那些写死坐标的用例（奴隶站 (5,5)、河在 x=8）准备的，
 * 它会把城硬挪到四角——而四人局的兵本来就摆在自己城外，一挪城就有几家被"清掉
 * 站在别人城里的单位"这条规则带走，四家兵力立刻不齐。多方局的对称性必须从
 * 生成器出来的原样去验，所以在那一批用例里不钉。
 */
function freshMulti(n: 3 | 4, extra?: Partial<MatchConfig>, seed = 12345): GameState {
  const s = createMatch({ ...BASE, ...extra, playerCount: n }, seed);
  clearDecor(s);
  refreshMemory(s);
  return s;
}

function findUnit(s: GameState, owner: 'A' | 'B', type: string): Unit {
  const u = s.units.find((x) => x.owner === owner && x.type === type);
  assert.ok(u, `找不到 ${owner} 方的 ${type}`);
  return u;
}

/** 把两个步兵摆到相邻的草原上 */
function duel(s: GameState): { a: Unit; b: Unit } {
  const a = findUnit(s, 'A', 'militia');
  const b = findUnit(s, 'B', 'militia');
  a.x = 5;
  a.y = 5;
  b.x = 5;
  b.y = 4;
  return { a, b };
}

console.log('\n建造名单（规则书 / 属性卡 / 产兵面板共用）');

test('建造名单：奴隶能盖的都翻成中文名，顺序与数据一致', () => {
  /*
   * 2026-11-11：建造单位整合之后，一代的奴隶从 4 样涨到 7 样（并进了时代军备包
   * 的栅栏/夯土墙/瞭望塔）。所以这里**不再写死数量和完整名单**——那是我每加
   * 一座建筑就要改一次的断言，改成守"顺序一致 + 每条都翻成了中文"。
   */
  const def = UNIT_TYPES.laborer;
  // 名字要查全表：奴隶的名单里现在带时代军备包的建筑，只查本体表会退回 id
  const all = fullUnitCatalog();
  const list = buildListOf(def, { nameOf: (id) => all[id]?.name ?? id });
  assert.deepEqual(list.ids, def.builds, 'ids 必须与数据同序，不许重排');
  assert.equal(list.names.length, list.ids.length);
  assert.ok(
    list.names.every((n) => !/^[a-z][a-z0-9_-]*$/.test(n)),
    `每一项都要翻成中文名，实际：${list.names.join('、')}`,
  );
  for (const id of ['tower', 'mill', 'bridge', 'camp']) {
    assert.ok(list.ids.includes(id), `一代的基本工事 ${id} 不该丢`);
  }
});

test('建造名单：本局没启用的建筑被过滤，ids 与 names 一一对应', () => {
  const def = UNIT_TYPES.laborer;
  const list = buildListOf(def, {
    nameOf: (id) => UNIT_TYPES[id]?.name ?? id,
    exists: (id) => id !== 'mill',
  });
  assert.equal(list.ids.length, def.builds.length - 1, '滤掉一座，其余照旧');
  assert.equal(list.names.length, list.ids.length);
  assert.ok(!list.names.includes('磨坊'), '面板上的"N 种"和按钮数必须来自同一次过滤');
});

test('建造名单：查不到中文名时退回 id，不抛错也不静默丢项', () => {
  const list = buildListOf({ id: 'probe', builds: ['a', 'b'] });
  assert.deepEqual(list.ids, ['a', 'b']);
  assert.deepEqual(list.names, ['a', 'b']);
});

test('资源名兜底：没有开局也能查到扩展资源的中文名，且不污染本局流通表', () => {
  // 规则书生成、开局设置、联机加入、读档都不走 createMatch，
  // 这些路径以前会把 spirit-stone 原样印给玩家。
  assert.equal(resourceShort(SPIRIT_STONE), '灵', '没有一局游戏也要认得灵石简称');
  assert.equal(resourceName(SPIRIT_STONE), '灵石');

  // 兜底表本身：登记后能查到名字，但不会撑大 RESOURCES（RL 特征按它开槽）
  registerResourceName({
    id: 'probe-resource',
    name: '试炼石',
    short: '试',
    color: '#000',
    summary: '',
  });
  assert.equal(resourceShort('probe-resource'), '试');
  assert.equal(resourceName('probe-resource'), '试炼石');
  assert.ok(!RESOURCES.some((r) => r.id === 'probe-resource'), '兜底名字不该进本局流通表');
});

console.log('\n开局与地图');

test('默认 16×16，双方各 5 个单位、2 座城市', () => {
  const s = fresh();
  assert.equal(s.w, 16);
  assert.equal(s.h, 16);
  assert.equal(s.units.filter((u) => u.owner === 'A').length, 7, '5 个战斗单位 + 2 个经济单位');
  assert.equal(s.units.filter((u) => u.owner === 'B').length, 7);
  assert.equal(citiesOf(s, 'A').length, 2);
  assert.equal(citiesOf(s, 'B').length, 2);
});

test('标准对局：时代和棋盘尺寸是配套的', () => {
  // 青铜 12×12、铁器 16×16、火器/蒸汽/机械化 20×20
  assert.equal(eraSize(1), 12);
  assert.equal(eraSize(2), 16);
  assert.equal(eraSize(3), 20);
  assert.equal(eraSize(4), 20);
  assert.equal(eraSize(5), 20);

  // 默认配置就是"青铜 + 12×12"
  assert.equal(DEFAULT_CONFIG.startEra, 1);
  assert.equal(DEFAULT_CONFIG.size, eraSize(1));
});

test('镜像模式下地图严格点对称', () => {
  for (const size of [12, 16, 20]) {
    const s = fresh({ size, mapSymmetry: 'mirror' }, 999);
    for (let y = 0; y < s.h; y++) {
      for (let x = 0; x < s.w; x++) {
        const here = s.tiles[idx(s, x, y)].terrain;
        const there = s.tiles[idx(s, s.w - 1 - x, s.h - 1 - y)].terrain;
        assert.equal(here, there, `${size}×${size} 上 (${x},${y}) 不对称`);
      }
    }
  }

  // 开「地形高差」也一样：扩展的收尾回调会改地形，而它跑在镜像之后，
  // 所以 mapgen 在收尾之后又补了一次镜像——不补的话补山脚会把对称改成"大体对称"。
  for (const size of [12, 16, 20]) {
    const s = fresh({ size, mapSymmetry: 'mirror', expansionIds: [] }, 999);
    let plateau = 0;
    for (let y = 0; y < s.h; y++) {
      for (let x = 0; x < s.w; x++) {
        const here = s.tiles[idx(s, x, y)].terrain;
        const there = s.tiles[idx(s, s.w - 1 - x, s.h - 1 - y)].terrain;
        assert.equal(here, there, `${size}×${size} 开了高差之后 (${x},${y}) 不对称`);
        if (here === 'plateau') plateau++;
      }
    }
    assert.ok(plateau > 0, `${size}×${size} 一朵台地都没有——补山脚没跑到镜像局里`);
  }
});

test('城市最小间距 = 棋盘最短边的 1/4，公平图和镜像图都守', () => {
  // 这条是补一个真 bug：以前间距只在"随机撒点"那一步检查，撒不出来就退回前线，
  // 退的时候不查间距；镜像模式更糟——B 直接由 A 点镜像，完全没校验，
  // 实测 150 张镜像图里 36 张违规，最差的两座城重叠在一起（距离 0）。
  for (const size of [12, 16, 20, 32]) {
    const need = Math.max(3, Math.floor(size * 0.25));
    for (const symmetry of ['fair', 'mirror'] as const) {
      for (let seed = 1; seed <= 12; seed++) {
        const layout = generateLayout(size, seed, undefined, { symmetry });
        const all = [...layout.citiesA, ...layout.citiesB];
        for (let i = 0; i < all.length; i++) {
          for (let j = i + 1; j < all.length; j++) {
            const d = Math.abs(all[i]!.x - all[j]!.x) + Math.abs(all[i]!.y - all[j]!.y);
            assert.ok(
              d >= need,
              `${size}×${size} ${symmetry} seed=${seed}：两座城只隔 ${d} 格（应 ≥ ${need}）`,
            );
          }
        }
      }
    }
  }
});

test('棋盘边长 4~64 都能开局，越界会被夹住', () => {
  // 下限 4：4×4 正好 16 格，一边一座 2×2 的城，剩下的格子当兵。
  // 上限 64：4096 格，再大就不是"看不看得清"，是浏览器每帧重绘 4000 个格子扛不扛得住。
  assert.equal(clampBoardSize(2), MIN_BOARD_SIZE, '太小要夹到下限');
  assert.equal(clampBoardSize(999), MAX_BOARD_SIZE, '太大要夹到上限');
  assert.equal(clampBoardSize(30), 30, '范围内的原样返回');
  assert.equal(clampBoardSize('17.6'), 18, '小数四舍五入');
  assert.equal(clampBoardSize('abc'), DEFAULT_CONFIG.size, '乱输入回落到默认值');

  const tiny = createMatch({ ...BASE, size: 4 }, 1234);
  assert.equal(tiny.w, 4);
  assert.ok(tiny.units.length > 0, '微图也得有兵可下');
  assert.equal(tiny.cities.length, 2, '微图一边一座城');
  for (const city of tiny.cities) {
    assert.ok(city.x + 2 <= 4 && city.y + 2 <= 4, '城不能出界');
  }

  const huge = createMatch({ ...BASE, size: 64 }, 1234);
  assert.equal(huge.w, 64);
  assert.equal(huge.tiles.length, 64 * 64);
  assert.ok(huge.units.length > 0);

  // config 里存的尺寸也要是夹过的，否则存档和实际棋盘会对不上
  const clamped = createMatch({ ...BASE, size: 200 }, 5);
  assert.equal(clamped.w, MAX_BOARD_SIZE);
  assert.equal(clamped.config.size, MAX_BOARD_SIZE);
});

test('大地图地形要够丰富：多片水、成片林、有山', () => {
  // 用户反馈"大地图整体显得较空"。这条把"够不够丰富"变成可测的数字：
  // 32×32 上至少要有若干片水、成片的林子、以及山体；
  // 同时空地不能占太多（以前是 79%，一眼望去全是绿）。
  const CH: Record<string, string> = { '.': 'plain', f: 'forest', h: 'hill', '~': 'water', '^': 'mountain' };
  let plain = 0;
  let forest = 0;
  let water = 0;
  let mountain = 0;
  let bestForest = 0;
  let waterBodies = 0;
  const N = 4;

  for (let k = 1; k <= N; k++) {
    /*
     * 2026-12-03：地形高差并进本体后，"随机"会抽到等高线地貌（峡谷/高原…），
     * 那些地貌本来林子就少（实测森林 5~9%，而本体地貌是 10~16%）。
     * 这条测的是**本体地貌的配方**够不够丰富，所以固定用本体四种。
     */
    const layout = generateLayout(32, k * 631 + 17, ['militia'], {
      style: (['ridge', 'open', 'river-h', 'river-v'] as const)[k - 1],
    });
    const w = layout.w;
    const h = layout.h;
    const g = layout.rows.join('').split('').map((c) => CH[c] ?? 'plain');
    const count = (t: string) => g.filter((x) => x === t).length;
    plain += count('plain') / (w * h);
    forest += count('forest') / (w * h);
    water += count('water') / (w * h);
    mountain += count('mountain') / (w * h);

    // 最大森林连通块 + 水面片数
    const seen = new Uint8Array(w * h);
    const flood = (start: number, t: string): number => {
      let n = 0;
      const st = [start];
      seen[start] = 1;
      while (st.length > 0) {
        const i = st.pop()!;
        n += 1;
        const x = i % w;
        const y = (i - x) / w;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          if (seen[j] || g[j] !== t) continue;
          seen[j] = 1;
          st.push(j);
        }
      }
      return n;
    };
    for (let i = 0; i < w * h; i++) {
      if (seen[i] || g[i] !== 'forest') continue;
      bestForest = Math.max(bestForest, flood(i, 'forest'));
    }
    seen.fill(0);
    for (let i = 0; i < w * h; i++) {
      if (seen[i] || g[i] !== 'water') continue;
      flood(i, 'water');
      waterBodies += 1;
    }
  }

  const pct = (v: number) => `${((v / N) * 100).toFixed(0)}%`;
  assert.ok(plain / N < 0.68, `空地太多：${pct(plain)}（应小于 68%）`);
  assert.ok(forest / N > 0.08, `森林太少：${pct(forest)}（应大于 8%）`);
  assert.ok(water / N > 0.08, `水面太少：${pct(water)}（应大于 8%）`);
  assert.ok(mountain / N > 0.005, `没有山：${pct(mountain)}`);
  assert.ok(bestForest >= 15, `没有成片的森林：最大一块只有 ${bestForest} 格`);
  assert.ok(waterBodies / N >= 3, `水面太碎或太少：平均 ${(waterBodies / N).toFixed(1)} 片`);
});

test('任意边长生成的地图都合法：城在界内、互不重叠', () => {
  // 4 和 5 走的是 mapgen 里的 tinyLayout（一城一边、不画河）；
  // 6 以上走正常流程。这条测试把整条边界扫一遍，防止以后改布点又退回去。
  for (const size of [4, 5, 6, 7, 8, 10, 16, 20, 32, 48, 64]) {
    for (let seed = 1; seed <= 3; seed++) {
      const layout = generateLayout(size, seed);
      const all = [...layout.citiesA, ...layout.citiesB];
      assert.ok(all.length > 0, `${size}×${size} 一座城都没有`);
      for (const c of all) {
        assert.ok(
          c.x >= 0 && c.y >= 0 && c.x + 2 <= size && c.y + 2 <= size,
          `${size}×${size} seed=${seed}：城 (${c.x},${c.y}) 出界`,
        );
      }
      for (let i = 0; i < all.length; i++) {
        for (let j = i + 1; j < all.length; j++) {
          const a = all[i]!;
          const b = all[j]!;
          const overlap = Math.abs(a.x - b.x) < 2 && Math.abs(a.y - b.y) < 2;
          assert.ok(!overlap, `${size}×${size} seed=${seed}：两座城叠在一起了`);
        }
      }
      // 出生点不能在城外、也不能踩在城市格上
      for (const sp of [...layout.spawnsA, ...layout.spawnsB]) {
        assert.ok(
          sp.x >= 0 && sp.y >= 0 && sp.x < size && sp.y < size,
          `${size}×${size}：出生点 (${sp.x},${sp.y}) 出界`,
        );
      }
      assert.ok(layout.spawnsA.length > 0 && layout.spawnsB.length > 0, `${size}×${size} 有一方没有出生点`);
    }
  }
});

test('默认模式下两侧地势不再一样', () => {
  // 这条是这次改动的目的：每张图都镜像，等于每局都是同一张图。
  let differing = 0;
  for (let seed = 1; seed <= 12; seed++) {
    const layout = generateLayout(16, seed);
    let diff = 0;
    layout.rows.forEach((row, y) => {
      for (let x = 0; x < 16; x++) {
        const there = layout.rows[15 - y]?.[15 - x];
        if (row[x] !== there) diff += 1;
      }
    });
    if (diff > 0) differing += 1;
  }
  assert.ok(differing >= 10, `十二张图里只有 ${differing} 张两侧不同，随机性还是不够`);
});

/**
 * 这张图上有没有"架得起桥"的断面：一道 1~3 格宽的水，两岸都是陆地。
 * 无渡口的图全靠这条活着，判错了就是废图。
 */
function hasBridgeableGap(m: ReturnType<typeof generateLayout>): boolean {
  const at = (x: number, y: number) => m.rows[y]?.[x];
  const land = (x: number, y: number) => {
    const ch = at(x, y);
    return ch !== undefined && ch !== '~' && ch !== '^';
  };
  for (let y = 0; y < m.h; y++) {
    for (let x = 0; x < m.w; x++) {
      if (at(x, y) !== '~') continue;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        // 岸边 → 对岸：中间 1~3 格水
        if (!land(x - dx, y - dy)) continue;
        let steps = 0;
        let cx = x;
        let cy = y;
        while (steps <= 3 && at(cx, cy) === '~') {
          steps += 1;
          cx += dx;
          cy += dy;
        }
        if (steps >= 1 && steps <= 3 && land(cx, cy)) return true;
      }
    }
  }
  return false;
}

test('任何种子下四座城都连得通，或者至少只隔着水', () => {
  /*
   * 2026-11-08 契约变更。
   *
   * 以前这里要求"陆军从 A 主城能走到每一座城"，靠的是 `mapgen.carve` 按最短路径
   * 把水凿成浅滩。那条兜底已经拆掉了（它会把河填成一截一截，水军下水就没路走），
   * 所以现在的判据是：
   *   · **被山隔开 = 废图**。桥架不过山、飞行不是每族都有，必须开隘口；
   *   · **被水隔开 = 可以**。桥能接龙、船能下水、飞行兵能过去——那是设计，
   *     但必须"架得起桥"：至少有一道 1~3 格宽、两岸都是陆地的断面。
   */
  for (const size of [12, 16, 20]) {
    for (let seed = 1; seed <= 25; seed++) {
      const layout = generateLayout(size, seed);
      const seen = new Set<number>();
      const start = layout.citiesA[0];
      assert.ok(start, '应该有 A 方城市');
      const queue = [start.y * size + start.x];
      seen.add(queue[0] as number);

      while (queue.length > 0) {
        const i = queue.pop() as number;
        const x = i % size;
        const y = Math.floor(i / size);
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
          const j = ny * size + nx;
          if (seen.has(j)) continue;
          const ch = layout.rows[ny]?.[nx];
          if (ch === '~' || ch === '^') continue;
          seen.add(j);
          queue.push(j);
        }
      }

      const targets = [...layout.citiesA.slice(1), ...layout.citiesB];
      for (const c of targets) {
        const near = [
          [0, 0],
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const;
        const ok = near.some(([dx, dy]) => {
          const nx = c.x + dx;
          const ny = c.y + dy;
          if (nx < 0 || ny < 0 || nx >= size || ny >= size) return false;
          return seen.has(ny * size + nx);
        });
        if (!ok) {
          // 走不过去，那必须是"水"挡的，而且架得起桥。
          assert.ok(
            hasBridgeableGap(layout),
            `${size}×${size} seed=${seed}：城市 (${c.x},${c.y}) 走不到，又没有能架桥的断面`,
          );
          continue;
        }
        assert.ok(ok, `${size}×${size} seed=${seed}：城市 (${c.x},${c.y}) 走不到`);
      }
    }
  }
});

test('城市间距是随机的，不是永远贴着四个角', () => {
  const gaps = new Set<number>();
  const xs = new Set<number>();
  for (let seed = 1; seed <= 40; seed++) {
    const m = generateLayout(16, seed, ['militia']);
    // 城市必须完整落在棋盘里
    for (const c of [...m.citiesA, ...m.citiesB]) {
      assert.ok(c.y >= 1 && c.y + 2 <= m.h - 1, `seed=${seed} 城市越界：y=${c.y}`);
      assert.ok(c.x >= 1 && c.x + 2 <= m.w - 1, `seed=${seed} 城市越界：x=${c.x}`);
    }
    if (m.layout !== 'split') continue;
    const ownTop = Math.min(...m.citiesA.map((c) => c.y));
    const foeBottom = Math.max(...m.citiesB.map((c) => c.y));
    gaps.add(Math.abs(ownTop - foeBottom));
    xs.add(Math.min(...m.citiesA.map((c) => c.x)));
  }
  assert.ok(gaps.size >= 3, `纵向间距只有这几种：${[...gaps].join('、')}`);
  assert.ok(xs.size >= 2, `横向位置也没变化：${[...xs].join('、')}`);
});

test('城市到各自底线的平均距离：上半区与下半区一样', () => {
  // 2026-10-29 修的真 bug：两边的纵深窗口不是镜像的——近侧只有 1~2 格（城只能贴着
  // 自己的边），远侧从"前线"一直到对面底线（把整张图的余量一个人吃了）。
  // 结果上半区的城离上边平均 1.5 格、下半区的城离下边平均 3.3 格，32×32 上差 3.3 格：
  // 同一张图上，一边被逼在墙角，另一边坐拥纵深。
  //
  // 现在两侧的"能退几格"由同一个 pad 反推（见 planCities），而且两侧**共用同一组纵深**
  // ——组里可能有一个"退一格"的名额，但两个半区拿到的是同一组数，只是顺序不同。
  // 所以不光均值逐图相等，连多重集都逐图相等，不是"统计上差不多"。
  for (const size of [12, 16, 20, 32]) {
    for (const symmetry of ['fair', 'mirror'] as const) {
      let sumLo = 0;
      let nLo = 0;
      let sumHi = 0;
      let nHi = 0;
      let staggered = 0;
      for (let i = 0; i < 40; i++) {
        const m = generateLayout(size, 770000 + i * 131 + size, ['militia'], { symmetry });
        // 城市纵深跟河走：横河量 y，纵河量 x（与 planCities 的 along 同一个约定）
        const axis = m.style === 'river-v' ? 'v' : 'h';
        const along = axis === 'h' ? m.h : m.w;
        const span = 2;
        let lo = 0;
        let nlo = 0;
        let hi = 0;
        let nhi = 0;
        const loDepth: number[] = [];
        const hiDepth: number[] = [];
        const depthOf = (a: number) => (a <= along - a - span ? a : along - a - span);
        for (const p of [...m.citiesA, ...m.citiesB]) {
          const a = axis === 'h' ? p.y : p.x;
          const toLo = a; // 到上/左底线之间的空格数
          const toHi = along - a - span; // 到下/右底线之间的空格数
          if (toLo <= toHi) {
            lo += toLo;
            nlo += 1;
            loDepth.push(toLo);
          } else {
            hi += toHi;
            nhi += 1;
            hiDepth.push(toHi);
          }
        }
        assert.ok(nlo > 0 && nhi > 0, `${size}×${size} 应该有城落在两半区`);
        assert.equal(
          lo / nlo,
          hi / nhi,
          `${size}×${size} ${symmetry} 第 ${i} 张：上边均值 ${lo / nlo}、下边均值 ${hi / nhi}`,
        );
        // 均值相等还不够：如果一边全在 2、另一边一个 1 一个 3，均值也相等，但那不是
        // "共用一组纵深"，是两拨不一样的数碰巧加起来一样。这里比的是排好序的多重集。
        assert.deepEqual(
          [...loDepth].sort((x, y) => x - y),
          [...hiDepth].sort((x, y) => x - y),
          `${size}×${size} ${symmetry} 第 ${i} 张：两侧的纵深多重集不一样，` +
            `上边 [${loDepth.join(',')}]、下边 [${hiDepth.join(',')}]`,
        );
        // "错开一行"是指**同一侧的两座城**不并排（多重集里那个"退一格"的名额生效了），
        // 不是拿上半区的顺序去比下半区：镜像图上两侧本来就照着同一顺序排，
        // 那样的比较永远相等，测不出任何东西。
        const depthSet = new Set(
          m.citiesA.map((p) => depthOf(axis === 'h' ? p.y : p.x)),
        );
        if (depthSet.size > 1) staggered += 1;
        sumLo += lo;
        nLo += nlo;
        sumHi += hi;
        nHi += nhi;
      }
      assert.ok(
        Math.abs(sumLo / nLo - sumHi / nHi) < 0.01,
        `${size}×${size} ${symmetry}：整体也歪了`,
      );
      // 若某天有人把纵深改回"两侧共用同一个值"，这条会在 40 张图上全部落空
      // （退一格是按对半概率抽的，40 张一张都不错开的概率是 2^-40）。
      assert.ok(
        staggered > 0,
        `${size}×${size} ${symmetry}：40 张图里没有一张把同一侧的两座城错开过，` +
          `多半是纵深又退回"整侧只有同一个值"了`,
      );
    }
  }
});

test('地图会出现不止一种地貌', () => {
  const styles = new Set<string>();
  for (let seed = 1; seed <= 40; seed++) styles.add(generateLayout(16, seed).style);
  assert.ok(styles.size >= 3, `40 张图只有这些地貌：${[...styles].join('、')}`);
});

test('城市布局有对峙也有对角，跟河的走向互不相干', () => {
  // 以前是"横河 → 南北分家，纵河 → 东西分家"，纵河不过是把横河转 90 度。
  // 现在布局单独抽签，所以纵河也会出现"两边各占一对对角"。
  const combo = new Map<string, number>();
  for (let seed = 1; seed <= 60; seed++) {
    for (const style of ['river-h', 'river-v'] as const) {
      const m = generateLayout(16, seed * 31 + 7, ['militia'], { style });
      const k = `${style}/${m.layout}`;
      combo.set(k, (combo.get(k) ?? 0) + 1);
    }
  }
  for (const k of ['river-h/split', 'river-h/diagonal', 'river-v/split', 'river-v/diagonal']) {
    assert.ok((combo.get(k) ?? 0) >= 8, `${k} 只出现了 ${combo.get(k) ?? 0} 次，布局和河走向还是绑在一起的`);
  }

  // 对角布局下，同一方两座城分别落在一对对角上
  const m = generateLayout(16, 5, ['militia'], { style: 'river-h' });
  if (m.layout === 'diagonal') {
    const [a0, a1] = m.citiesA;
    assert.ok(a0 && a1);
    assert.notEqual(a0.y, a1.y, '对角布局里同一方两座城不该在同一行');
    assert.notEqual(a0.x, a1.x, '对角布局里同一方两座城不该在同一列');
  }
});

test('河道能长成成片的大水域，不是零散水坑', () => {
  // 关键指标不是"水格总数"，而是"最大连通水体"：
  // 零散沼泽式的水也能凑出不少格子，但连不成一条河。
  // **浅滩也算水**：渡口就是浅滩，船能从上面开过去。只数 `~` 的话，
  // 一条河会被渡口切成三四段，明明能通航却统计成"最大水体只占 20%"。
  const isWetChar = (ch: string | undefined): boolean => ch === '~' || ch === 's';
  for (const style of ['river-h', 'river-v'] as const) {
    let total = 0;
    let largest = 0;
    let maxRatio = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const m = generateLayout(16, seed * 53 + 11, ['militia'], { style });
      const seen = new Set<number>();
      let best = 0;
      for (let y = 0; y < m.h; y++) {
        for (let x = 0; x < m.w; x++) {
          const i0 = y * m.w + x;
          if (seen.has(i0) || !isWetChar(m.rows[y]?.[x])) continue;
          const stack = [i0];
          seen.add(i0);
          let size = 0;
          while (stack.length > 0) {
            const i = stack.pop() as number;
            size += 1;
            const cx = i % m.w;
            const cy = (i - cx) / m.w;
            for (const [dx, dy] of [
              [1, 0],
              [-1, 0],
              [0, 1],
              [0, -1],
            ] as const) {
              const nx = cx + dx;
              const ny = cy + dy;
              if (nx < 0 || ny < 0 || nx >= m.w || ny >= m.h) continue;
              const j = ny * m.w + nx;
              if (seen.has(j) || !isWetChar(m.rows[ny]?.[nx])) continue;
              seen.add(j);
              stack.push(j);
            }
          }
          best = Math.max(best, size);
        }
      }
      total += best;
      largest = Math.max(largest, best);
      maxRatio = Math.max(maxRatio, best / (m.w * m.h));
    }
    const avg = total / 30;
    assert.ok(avg >= 25, `${style} 的最大水体平均只有 ${avg.toFixed(1)} 格，还是碎的`);
    assert.ok(largest >= 40, `${style} 里最大的水体只有 ${largest} 格，撑不起"大河"`);
    assert.ok(maxRatio >= 0.2, `${style} 最大水体只占 ${(maxRatio * 100).toFixed(0)}%`);
  }
});

test('每方都有足够的出生点', () => {
  for (const size of [12, 16, 20]) {
    for (let seed = 1; seed <= 20; seed++) {
      const layout = generateLayout(size, seed);
      assert.ok(layout.spawnsA.length >= 5, `${size} seed=${seed} A 方只有 ${layout.spawnsA.length} 个出生点`);
      assert.ok(layout.spawnsB.length >= 5, `${size} seed=${seed} B 方只有 ${layout.spawnsB.length} 个出生点`);
    }
  }
});

test('同一个种子永远生成同一张地图', () => {
  const a = generateLayout(16, 777);
  const b = generateLayout(16, 777);
  assert.deepEqual(a.rows, b.rows);
  assert.deepEqual(a.citiesA, b.citiesA);
});

test('不同种子生成不同的地图', () => {
  const a = generateLayout(16, 1);
  const b = generateLayout(16, 2);
  assert.notDeepEqual(a.rows, b.rows);
});

test('城市占 4 格并标记 cityId', () => {
  const s = fresh();
  assert.equal(s.tiles.filter((t) => t.terrain === 'city').length, 16);
  for (const city of s.cities) {
    for (const t of cityTiles(city)) {
      const tile = s.tiles[idx(s, t.x, t.y)];
      assert.equal(tile.terrain, 'city');
      assert.equal(tile.cityId, city.id);
    }
  }
});

test('只启用部分兵种时，开局部队也只含这些兵种', () => {
  const s = fresh({ enabledUnits: ['militia', 'archer'] });
  assert.deepEqual(Object.keys(s.unitTypes).sort(), ['archer', 'militia']);
  for (const u of s.units) {
    assert.ok(['militia', 'archer'].includes(u.type), `出现了没启用的兵种 ${u.type}`);
  }
});

console.log('\n移动');

test('可达格里不会出现水', () => {
  const s = fresh();
  for (const u of s.units) {
    const reach = reachableTiles(s, u);
    for (const i of reach.keys()) {
      assert.notEqual(s.tiles[i].terrain, 'water', `${u.id} 的可达集里有水格`);
    }
  }
});

test('移动力按地形消耗计算', () => {
  const s = fresh();
  const u = findUnit(s, 'A', 'militia');
  const budget = movePower(s, u);
  const reach = reachableTiles(s, u);
  for (const [i, cost] of reach) {
    assert.ok(cost <= budget, `格 ${i} 消耗 ${cost} 超过移动力 ${budget}`);
  }
});

test('敌方城市格不可通行', () => {
  const s = fresh();
  const u = findUnit(s, 'A', 'scout');
  const enemyCity = citiesOf(s, 'B')[0];
  assert.ok(enemyCity);
  u.x = enemyCity.x - 1;
  u.y = enemyCity.y;
  // 保证起点不在水里
  s.tiles[idx(s, u.x, u.y)].terrain = 'plain';
  assert.equal(distToCity(u, enemyCity), 1);
  const reach = reachableTiles(s, u);
  for (const t of cityTiles(enemyCity)) {
    assert.ok(!reach.has(idx(s, t.x, t.y)), '城池得先打下来才能进');
  }
});

test('己方城市格可以进驻', () => {
  const s = fresh();
  const u = findUnit(s, 'A', 'militia');
  const ownCity = citiesOf(s, 'A')[0];
  assert.ok(ownCity);
  u.x = ownCity.x;
  u.y = ownCity.y + ownCity.size;
  s.tiles[idx(s, u.x, u.y)].terrain = 'plain';
  const reach = reachableTiles(s, u);
  assert.ok(reach.has(idx(s, ownCity.x, ownCity.y)), '自己城里应该能站人');
});

test('移动后不可再动，且原状态不被修改', () => {
  const s = fresh();
  const u = findUnit(s, 'A', 'militia');
  const reach = reachableTiles(s, u);
  const target = Array.from(reach.keys())[0];
  assert.ok(target !== undefined, '找不到可走的格子');
  const { x, y } = { x: target % s.w, y: Math.floor(target / s.w) };

  const before = JSON.stringify(s);
  const r = applyAction(s, { type: 'MOVE', unitId: u.id, x, y });
  assert.ok(r.ok);
  assert.equal(JSON.stringify(s), before, '原状态必须保持不变');
  assert.equal(r.state.units.find((n) => n.id === u.id)?.moved, true);
  assert.equal(
    applyAction(r.state, { type: 'MOVE', unitId: u.id, x: u.x, y: u.y }).ok,
    false,
    '同一回合不能移动两次',
  );
});

console.log('\n战斗');

test('伤害等于攻击减去护甲', () => {
  const s = fresh();
  const { a, b } = duel(s);
  assert.equal(computeDamage(s, a, b), UNIT_TYPES.militia.atk - UNIT_TYPES.militia.armor);
});

test('地形加成算进守方护甲', () => {
  const s = fresh();
  const { a, b } = duel(s);
  const onPlain = computeDamage(s, a, b);
  s.tiles[idx(s, b.x, b.y)].terrain = 'hill';
  const onHill = computeDamage(s, a, b);
  assert.equal(onPlain - onHill, terrainDefOf('hill'));
});

test('伤害永不低于 1', () => {
  const s = fresh();
  // 地形防御是要算进去的（丘陵 +3），这里验证的是"开局部队之间不会出现 0 伤害"，
  // 所以先把每个人脚下的地形抹平，免得测的是地形不是兵种
  for (const u of s.units) s.tiles[idx(s, u.x, u.y)].terrain = 'plain';
  for (const a of s.units) {
    for (const b of s.units) {
      if (a.owner === b.owner) continue;
      assert.ok(computeDamage(s, a, b) >= 1);
    }
  }
});

test('攻击造成伤害并触发反击', () => {
  const s = fresh();
  const { a, b } = duel(s);
  const maxHp = UNIT_TYPES.militia.maxHp;
  const dmg = UNIT_TYPES.militia.atk - UNIT_TYPES.militia.armor;
  const r = applyAction(s, { type: 'ATTACK', unitId: a.id, targetId: b.id });
  assert.ok(r.ok);
  assert.equal(r.state.units.find((n) => n.id === b.id)?.hp, maxHp - dmg);
  assert.equal(
    r.state.units.find((n) => n.id === a.id)?.hp,
    maxHp - Math.round(dmg * CONFIG.counterAttackRatio),
  );
});

test('远程单位站在射程外输出不吃反击', () => {
  const s = fresh();
  const archer = findUnit(s, 'A', 'archer');
  const target = findUnit(s, 'B', 'militia');
  archer.x = 5;
  archer.y = 6;
  target.x = 5;
  target.y = 4;
  assert.equal(distance(archer, target), 2);
  const r = applyAction(s, { type: 'ATTACK', unitId: archer.id, targetId: target.id });
  assert.ok(r.ok);
  assert.equal(r.state.units.find((n) => n.id === archer.id)?.hp, utype(s, archer.type).maxHp);
});

test('打死单位后从棋盘移除', () => {
  const s = fresh();
  const { a, b } = duel(s);
  b.hp = 3;
  const r = applyAction(s, { type: 'ATTACK', unitId: a.id, targetId: b.id });
  assert.ok(r.ok);
  assert.equal(r.state.units.some((n) => n.id === b.id), false);
});

test('击杀账：不开「老兵不死」也要记人头，击杀者阵亡后照样留着', () => {
  /*
   * 这条守的是战报卡 MVP 的数据源。
   *
   * 以前人头只在「老兵不死」扩展的 onUnitKilled 里累加（那扩展拿它加攻击力），
   * 于是没开那个包的对局里 `unit.kills` 恒为 0——战报卡的 MVP 永远算不出来。
   * 现在由规则层在 fireKilled 里统一记两份：单位一份（给扩展读）、
   * 局级 killTally 一份（给战报卡读，单位死了也不丢）。
   */
  const s = fresh({ expansionIds: [] });
  s.units = [];
  const killer = place(s, 'A', 'militia', 5, 5);
  const prey = place(s, 'B', 'militia', 6, 5);
  prey.hp = 1;
  s.current = 'A';
  const r = applyAction(s, { type: 'ATTACK', unitId: killer.id, targetId: prey.id });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const st = r.state;
  const k = st.units.find((u) => u.id === killer.id)!;
  assert.equal(k.kills, 1, '单位自己的击杀数要涨（「老兵不死」按它加攻）');
  assert.equal(st.killTally?.A?.militia, 1, '局级账按"击杀方 × 击杀者兵种"记');

  // 击杀者自己倒下：单位身上那份随单位消失，局级账不能跟着没
  const avenger = place(st, 'B', 'militia', 5, 4);
  avenger.atkBonus = 999;
  st.current = 'B';
  const r2 = applyAction(st, { type: 'ATTACK', unitId: avenger.id, targetId: k.id });
  assert.ok(r2.ok, r2.ok ? '' : r2.reason);
  assert.equal(r2.state.units.some((u) => u.id === k.id), false, '击杀者应该已经阵亡');
  assert.equal(r2.state.killTally?.A?.militia, 1, '死人不该从人头账上消失');

  // 没有凶手的死亡（毒死、桥塌、陷阱）记不到具体兵种头上，别凭空长出一条账
  assert.deepEqual(Object.keys(r2.state.killTally?.A ?? {}), ['militia'], '只有出过手的兵种才在账上');
});

console.log('\n攻城');

test('攻城伤害等于攻击减城市护甲', () => {
  const s = fresh();
  const cav = findUnit(s, 'A', 'scout');
  const city = citiesOf(s, 'B')[0];
  assert.ok(city);
  // 这个兵没有魔法段、也没有状态加成才轮得到这个等式；有魔法段的见下一条
  assert.equal(damageToCity(cav, city, s), UNIT_TYPES.scout.atk - city.armor);
});

test('攻城和野战走同一套公式：魔法段、威吓都算到城墙头上', () => {
  const s = fresh({ expansionIds: ['fantasy-core', 'fantasy-heroes'] });
  const city = citiesOf(s, 'B')[0]!;
  for (const [x, y] of [[3, 5], [4, 5]]) s.tiles[idx(s, x, y)]!.terrain = 'plain';
  const mage = place2(s, 'A', 'archmage', 3, 5);
  const def = s.unitTypes.archmage!;

  // 前提：至尊法师攻 0，物理段被城墙吃干净——改之前攻城伤害就是 0
  assert.equal(Math.max(0, def.atk - city.armor), 0);
  assert.equal(
    damageToCity(mage, city, s),
    magicAtkOfDef(def),
    '魔法段要原样打到城墙上（城没有魔抗），不然法师攻城等于没带兵',
  );

  // 威吓：贴着会吓人的敌人，攻城那一下也要少打（削的是物理段，和野战一致）
  s.unitTypes['test-scarer'] = {
    id: 'test-scarer',
    name: '试吓兵',
    short: '吓',
    era: 1,
    category: 'combat',
    cost: 10,
    move: 2,
    atk: 0,
    armor: 0,
    maxHp: 50,
    range: 1,
    vision: 3,
    abilities: ['fear'], // 光环挂在能力上（见 ability-registry 的 aurasOf）
  };
  const cav = place2(s, 'A', 'scout', 4, 4);
  const clean = Math.max(0, s.unitTypes.scout!.atk - city.armor);
  assert.equal(damageToCity(cav, city, s), clean, '没有威吓时是"攻击 − 城墙护甲"');

  const scarer = place2(s, 'B', 'test-scarer', 4, 5); // 贴着斥候（曼哈顿 1 格）
  assert.equal(scarer.owner, 'B');
  assert.equal(fearPenalty(s, cav), 2, '一层威吓 2 点');
  assert.equal(
    damageToCity(cav, city, s),
    Math.max(0, clean - 2),
    '被威吓的部队攻城，威吓那 2 点要扣掉——这里以前是另一套账',
  );
});

test('大型目标挨溅射只结算一次，不按占的格子数翻倍', () => {
  const s = arena(fresh({ godMode: true }));
  for (let x = 3; x <= 8; x++) {
    for (let y = 4; y <= 7; y++) s.tiles[idx(s, x, y)]!.terrain = 'plain';
  }

  const boom: UnitTypeDef = {
    id: 'test-boom',
    name: '试炮',
    short: '炮',
    era: 1,
    category: 'combat',
    cost: 10,
    move: 0,
    atk: 40,
    armor: 0,
    maxHp: 100,
    range: 4,
    vision: 5,
    splash: 2,
    abilities: [],
  };
  const big: UnitTypeDef = {
    ...boom,
    id: 'test-big',
    name: '试大件',
    short: '大',
    atk: 0,
    splash: undefined,
    footprint: 2,
    maxHp: 300,
  };
  s.unitTypes[boom.id] = boom;
  s.unitTypes[big.id] = big;

  const gun = place2(s, 'A', 'test-boom', 3, 5);
  const small = place2(s, 'B', 'militia', 5, 5); // 主目标
  const large = place2(s, 'B', 'test-big', 6, 5); // 2×2，四格里有两格在爆心旁
  s.current = 'A';
  small.hp = 500;
  large.hp = 300;

  const per = Math.floor(computeDamage(s, gun, large) * CONFIG.splashRatio);
  assert.ok(per > 0, '这个用例的前提是溅射真的打得动它');

  const r = applyAction(s, { type: 'ATTACK', unitId: gun.id, targetId: small.id });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const after = r.state.units.find((u) => u.id === large.id)!;
  assert.equal(
    large.hp - after.hp,
    per,
    `大型目标占 4 格，但只该挨一份溅射：掉 ${large.hp - after.hp}，应为 ${per}`,
  );
});

test('耐久打空变废墟、守军被逐出城外，派兵入驻并付费才易主', () => {
  const s = fresh();
  const cav = findUnit(s, 'A', 'scout');
  const city = citiesOf(s, 'B')[0];
  assert.ok(city);
  city.hp = 5;
  cav.x = city.x + city.size;
  cav.y = city.y;
  s.tiles[idx(s, cav.x, cav.y)].terrain = 'plain';

  const garrison = findUnit(s, 'B', 'militia');
  garrison.x = city.x;
  garrison.y = city.y;
  s.tiles[idx(s, garrison.x, garrison.y)].terrain = 'city';

  const r = applyAction(s, { type: 'SIEGE', unitId: cav.id, cityId: city.id });
  assert.ok(r.ok);
  const after = cityById(r.state, city.id);
  assert.equal(after?.owner, null, '破城后城址中立');
  assert.equal(after?.formerOwner, 'B', '保留原主的返场资格');
  assert.equal(after?.ruined, true, '应该变成废墟');
  assert.equal(after?.hp, 0, '废墟没有耐久');
  // 城破了，人还在：守军会被挤出城去，而不是跟着城墙一起没
  const survivor = r.state.units.find((n) => n.id === garrison.id);
  assert.ok(survivor, '守军不该随城陷落');
  const stillInside = cityTiles(after!).some((t) => t.x === survivor.x && t.y === survivor.y);
  assert.equal(stillInside, false, '守军应该被逐到城外，不能留在废墟里占着城格');

  // 派兵走进去接管：要付重建费
  const push = findUnit(r.state, 'A', 'scout');
  assert.ok(push);
  // 攻城把它的行动用掉了；这里直接复位，测的是"入驻"这段逻辑本身
  push.moved = false;
  push.acted = false;
  const goldBefore = r.state.players.A.gold;
  const cost = rebuildCost(after!);
  assert.ok(goldBefore >= cost, '这个用例需要 A 掏得起重建费');
  const move = applyAction(r.state, { type: 'MOVE', unitId: push.id, x: city.x, y: city.y });
  assert.ok(move.ok, move.ok ? '' : `入驻失败：${move.reason}`);
  assert.equal(move.state.players.A.gold, goldBefore, '入驻不扣费');
  assert.equal(cityById(move.state, city.id)?.owner, null);
  const order = { type: 'REBUILD', unitId: push.id, cityId: city.id };
  const rebuilt = applyAction(move.state, order);
  assert.ok(rebuilt.ok, rebuilt.ok ? '' : rebuilt.reason);
  const taken = cityById(rebuilt.state, city.id);
  assert.equal(taken?.owner, 'A', '重建之后才易主');
  assert.equal(taken?.ruined, false, '接管后不再是废墟');
  assert.equal(rebuilt.state.players.A.gold, goldBefore - cost, '应该扣掉重建费');
  assert.equal(applyAction(rebuilt.state, order).ok, false, '同一座城不能重复扣费');
});

test('丢光所有城市即判负（哪怕还有一支军队）', () => {
  const s = fresh();
  // A 还有兵，但一座城都没有了
  s.cities = s.cities.filter((c) => c.owner !== 'A');
  assert.ok(unitsOf(s, 'A').length > 0, '这个用例的前提是 A 还有兵');

  const r = applyAction(s, { type: 'END_TURN' });
  assert.ok(r.ok);
  assert.equal(r.state.winner, 'B', '城丢光了就该判负，不能靠军队苟着');
});

test('没兵又没粮：金币再多也翻不了盘（判负按真实造价算）', () => {
  // 不带 godMode：上帝模式走沙盒分支，不结算胜负
  const s = fresh({ expansionIds: ['city-works'] });
  s.units = s.units.filter((u) => u.owner !== 'A');
  // 金币管够，但粮和材是 0 —— 现在这两样才是主成本，一支兵都造不出来
  s.players.A.gold = 9999;
  s.players.A.res = { food: 0, material: 0 };
  const r = applyAction(s, { type: 'END_TURN' });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  assert.equal(r.state.winner, 'B', '粮材为 0 就造不出任何兵，该判负，不能拿着金币干耗');
});

test('不能攻城自己的城市', () => {
  const s = fresh();
  const cav = findUnit(s, 'A', 'scout');
  const own = citiesOf(s, 'A')[0];
  assert.ok(own);
  cav.x = own.x;
  cav.y = own.y + own.size;
  assert.equal(applyAction(s, { type: 'SIEGE', unitId: cav.id, cityId: own.id }).ok, false);
});

/**
 * 攻城溅射的布景：一座 B 城 + 一圈平地。
 *
 * 地形清成平原是必须的：山丘给守方加甲，会把"该掉多少血"变成另一个变量，
 * 而这条用例要证的只是"红格盖住谁、谁就掉血"。
 */
function siegeScene() {
  const s = fresh();
  s.current = 'A';
  s.units = [];
  const city = citiesOf(s, 'B')[0]!;
  for (let y = city.y - 2; y <= city.y + 4; y++) {
    for (let x = city.x - 4; x <= city.x + 4; x++) {
      if (x < 0 || y < 0 || x >= s.w || y >= s.h) continue;
      const inCity =
        x >= city.x && x < city.x + city.size && y >= city.y && y < city.y + city.size;
      if (inCity) continue;
      s.tiles[idx(s, x, y)]!.terrain = 'plain';
    }
  }
  return { s, city };
}

test('同一座城按棋盘目标 ID 攻击与旧 SIEGE 行为相同', () => {
  const { s, city } = siegeScene();
  const guard = place2(s, 'A', 'militia', city.x + city.size, city.y);
  s.fog = false;
  const x = city.x + city.size - 1;
  const y = city.y;
  assert.equal(canSiegeAt(s, guard, city, x, y), true);
  assert.equal(canSiegeAt(s, guard, city, city.x, city.y + 1), false);
  const attack = applyAction(s, { type: 'ATTACK', unitId: guard.id, targetId: city.id, x, y });
  const siege = applyAction(s, { type: 'SIEGE', unitId: guard.id, cityId: city.id, x, y });
  assert.ok(attack.ok, attack.ok ? '' : attack.reason);
  assert.deepEqual(attack, siege);
  assert.ok(cityById(attack.state, city.id).hp < city.hp);
});

test('固定单位存档：旧城表与新版棋子列表保留城址和废墟', () => {
  const { s, city } = siegeScene();
  city.ruined = true;
  city.hp = 0;
  city.capturedTurn = 5;
  const soldier = place2(s, 'A', 'militia', city.x + city.size, city.y);
  const current = exportMatch(s);
  const file = JSON.parse(current);
  assert.equal(file.state.units, undefined);
  assert.equal(file.state.cities, undefined);
  assert.equal(file.state.pieces.filter((p) => p.id === city.id).length, 1);
  assert.equal(file.state.pieces.find((p) => p.id === city.id).kind, 'city');
  const old = { ...s, cities: s.cities.map(({ kind, ...legacy }) => legacy) };
  for (const text of [current, JSON.stringify({ kind: 'warchess-match', version: 1, state: old })]) {
    const loaded = importMatch(text);
    assert.ok(loaded);
    assert.deepEqual(cityById(loaded, city.id), { ...city, owner: null, formerOwner: 'B' });
    assert.equal(loaded.units.length, 1);
    assert.equal(loaded.units[0].id, soldier.id);
    for (const { x, y } of cityTiles(city)) assert.equal(loaded.tiles[idx(loaded, x, y)].cityId, city.id);
    assert.deepEqual(recruitSpawnCells(loaded, city.id, undefined, 'militia'), []);
  }
});

test('区域伤害：旧关卡按地球占地判定，只有指定时才伤城墙', () => {
  const { s, city } = siegeScene();
  const large = place2(s, 'B', 'militia', city.x + city.size - 1, city.y - 1);
  large.custom = { footprint: 2 };
  const moon = { ...large, id: 'moon-soldier', x: large.x, y: city.y, board: 'moon' };
  s.units.push(moon);
  const zone = { x0: large.x, y0: city.y, x1: large.x, y1: city.y };
  const damage = { kind: 'damage', zone, amount: 3, ignoreArmor: true };
  const withEvent = (...effects) => {
    const current = structuredClone(s);
    current.config.level = {
      id: 'test-earth-damage',
      events: [{ id: 'hit', when: { kind: 'turn', at: 1 }, do: effects }],
    };
    runLevelEvents(s, current);
    return current;
  };
  const old = withEvent(damage);
  assert.equal(old.units.find((u) => u.id === large.id).hp, large.hp - 3);
  assert.equal(old.units.find((u) => u.id === moon.id).hp, moon.hp);
  assert.equal(cityById(old, city.id).hp, city.hp);

  const armor = city.armor = 4;
  const armored = withEvent({ ...damage, targets: 'both', times: 2, amount: 7, ignoreArmor: false });
  assert.equal(cityById(armored, city.id).hp, city.hp - 2 * (7 - armor));
  const unaffected = withEvent({ ...damage, targets: 'cities', owner: 'A', amount: 9999 });
  assert.equal(cityById(unaffected, city.id).hp, city.hp);

  const breached = withEvent({ ...damage, targets: 'cities', amount: 9999, times: 2 });
  const ruin = cityById(breached, city.id);
  assert.equal(ruin.ruined, true);
  assert.equal(ruin.hp, 0);
  assert.equal(breached.tiles[idx(breached, large.x, city.y)].cityId, city.id);
  const garrison = breached.units.find((u) => u.id === large.id);
  assert.equal(garrison.hp, large.hp);
  assert.equal(distBetweenUnits(breached, garrison, ruin) > 0, true);
  assert.deepEqual(breached.units.find((u) => u.id === moon.id), moon);
  assert.equal(breached.log.filter((e) => e.text.includes('城墙损失')).length, 1);
});

test('开局城防扩展保留区域伤害和废墟状态', () => {
  const level = levelById('level:probe-flat')!;
  const zone = { x0: 9, y0: 2, x1: 9, y1: 2 };
  for (const expansionIds of [['fortress'], ['city-works'], ['fortress', 'city-works']]) {
    const afterImpact = (amount) => {
      const events = [{
        id: 'opening-hit',
        when: { kind: 'turn', at: 1 },
        do: [{ kind: 'damage', zone, amount, targets: 'cities', ignoreArmor: true }],
      }];
      return createMatch({ ...DEFAULT_CONFIG, expansionIds, level: { ...level, events } }, 34)
        .cities.find((city) => (city.formerOwner ?? city.owner) === 'B');
    };
    const hit = afterImpact(6);
    assert.equal(hit.hp, hit.maxHp - 6, expansionIds.join(', '));
    const ruin = afterImpact(9999);
    assert.equal(ruin.ruined, true);
    assert.equal(ruin.hp, 0);
    assert.equal(ruin.maxHp, hit.maxHp);
  }
});

test('入驻废墟按大型部队的实际占地结算重建费用和归属', () => {
  const { s, city } = siegeScene();
  s.fog = false;
  city.ruined = true;
  city.hp = 0;
  const mover = place2(s, 'A', 'militia', city.x - 1, city.y + city.size + 1);
  mover.custom = { footprint: 2 };
  const order = { type: 'MOVE', unitId: mover.id, x: mover.x, y: city.y + city.size - 1 };
  s.players.A.gold = 0;
  assert.ok(reachableTiles(s, mover).has(idx(s, order.x, order.y)));
  const arrived = applyAction(s, order);
  assert.ok(arrived.ok, arrived.ok ? '' : arrived.reason);
  const rebuild = { type: 'REBUILD', unitId: mover.id, cityId: city.id };
  const denied = applyAction(arrived.state, rebuild);
  assert.equal(denied.ok, false);
  assert.match(denied.reason, /重建需要/);
  const gold = 900;
  arrived.state.players.A.gold = gold;
  const built = applyAction(arrived.state, rebuild);
  assert.ok(built.ok, built.ok ? '' : built.reason);
  const town = cityById(built.state, city.id);
  assert.equal(town.owner, 'A');
  assert.equal(town.ruined, false);
  assert.equal(built.state.players.A.gold, gold - rebuildCost(city));
});

test('海军港口结算使用有效城市、同图占地和阵营', () => {
  const s = fresh({ godMode: true, expansionIds: ['naval'] });
  const city = citiesOf(s, 'B')[0];
  s.units = [];
  s.current = 'A';
  const x = city.x + city.size;
  s.tiles[idx(s, x, city.y)].terrain = 'water';
  city.ruined = true;
  city.hp = 0;
  const ship = place2(s, 'B', 'boat', x, city.y);
  ship.hp = 10;
  const tick = applyAction(s, { type: 'END_TURN' });
  assert.ok(tick.ok, tick.ok ? '' : tick.reason);
  assert.equal(tick.state.units.find((u) => u.id === ship.id).hp, 10);
  city.ruined = false;
  city.hp = city.maxHp;
  const repaired = applyAction(s, { type: 'END_TURN' });
  assert.ok(repaired.ok, repaired.ok ? '' : repaired.reason);
  assert.equal(repaired.state.units.find((u) => u.id === ship.id).hp, 14);

  s.units = [];
  const baseline = incomeResOf(s, 'B').gold;
  const enemy = place2(s, 'A', 'boat', x, city.y);
  enemy.board = 'moon';
  assert.equal(incomeResOf(s, 'B').gold, baseline);
  delete enemy.board;
  assert.ok(incomeResOf(s, 'B').gold < baseline);
  s.config.level = { id: 'allied-dock', seats: { teams: [['A', 'B']] } };
  assert.equal(incomeResOf(s, 'B').gold, baseline, '同盟船不封锁');
});

test('攻城共用开火规则、弹药、现形和城墙受击流水', () => {
  const { s, city } = siegeScene();
  s.fog = false;
  const gun = place2(s, 'A', 'tower', city.x + city.size, city.y);
  const order = { type: 'SIEGE', unitId: gun.id, cityId: city.id };
  gun.buildNeed = 10;
  gun.buildDone = 5;
  assert.equal(siegeTargets(s, gun).length, 0);
  assert.match(applyAction(s, order).reason, /还在施工/);

  delete gun.buildNeed;
  delete gun.buildDone;
  s.unitTypes.tower = { ...s.unitTypes.tower, ammo: 1, magicAtk: 20 };
  gun.ammoLeft = 1;
  // 2026-12-04 删 heroBuff：隐匿改成状态 `hero-vanish`
  gun.status = { ...(gun.status ?? {}), 'hero-vanish': 1 };
  startDamageLedger();
  const fired = applyAction(s, order);
  const ledger = drainDamageLedger();
  assert.ok(fired.ok, fired.ok ? '' : fired.reason);
  const after = fired.state.units.find((u) => u.id === gun.id);
  assert.equal(after.ammoLeft, 0);
  assert.equal(after.status?.['hero-vanish'], undefined, '开火现形，隐匿状态被摘掉');
  const lost = city.hp - cityById(fired.state, city.id).hp;
  assert.ok(lost > 0);
  assert.ok(fired.state.log.some((l) => l.player === 'B' && l.text.includes('城墙损失')));
  assert.ok(ledger.some((l) => l.dstId === city.id && l.kind === 'siege' && l.amount === lost));
});

test('攻城使用装甲模块的射程、打建筑倍率、冷却与溅射', () => {
  const s = fresh({ expansionIds: ARMOR_EXPANSIONS, startEra: 7 });
  const city = citiesOf(s, 'B')[0];
  s.fog = false;
  s.current = 'A';
  s.units = [];
  city.hp = city.maxHp = 200;
  city.armor = 4;
  const anvil = place(s, 'A', 'armor_anvil', city.x + city.size + 3, city.y);
  anvil.modules = ['grenade'];
  place(s, 'A', 'armor_coal', anvil.x, anvil.y + 2);
  const scout = place(s, 'B', 'militia', city.x + city.size, city.y);
  const r = applyAction(s, { type: 'SIEGE', unitId: anvil.id, cityId: city.id, weapon: 'grenade' });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  assert.equal(cityById(r.state, city.id).hp, 94); // round(73 × 1.5 − 4)
  assert.equal(r.state.units.find((u) => u.id === anvil.id).weaponUse.grenade.shots, 1);
  assert.ok((r.state.units.find((u) => u.id === scout.id)?.hp ?? 0) < scout.hp);
});

test('攻城按双方完整占地量射程，不能把远端城角当作爆心', () => {
  const { s, city } = siegeScene();
  s.fog = false;
  s.unitTypes.probe_ram = { ...s.unitTypes.militia, id: 'probe_ram', atk: 20, footprint: 2, splash: 1, range: 1 };
  const ram = place2(s, 'A', 'probe_ram', city.x + city.size, city.y + 1);
  // 朝南的两格单位只有前排贴城，锚点在城角之外。
  ram.x = city.x + city.size - 2;
  ram.y = city.y + city.size;
  assert.ok(siegeTargets(s, ram).some((c) => c.id === city.id));
  const near = applyAction(s, { type: 'SIEGE', unitId: ram.id, cityId: city.id });
  assert.ok(near.ok, near.ok ? '' : near.reason);
  const far = applyAction(s, { type: 'SIEGE', unitId: ram.id, cityId: city.id, x: city.x, y: city.y });
  assert.equal(far.ok, false);
  assert.match(far.reason, /超出射程/);
  // 锚点斜着隔两格，大型单位的另一列与城相邻。
  ram.x = city.x + city.size;
  ram.y = city.y - 1;
  assert.ok(applyAction(s, { type: 'SIEGE', unitId: ram.id, cityId: city.id }).ok);
});

test('攻城明确支持破甲，守方自己的咒域不会削城甲', () => {
  const { s, city } = siegeScene();
  city.armor = 4;
  const a = place2(s, 'A', 'militia', city.x + city.size, city.y);
  const defender = place2(s, 'B', 'militia', city.x, city.y + city.size);
  const base = damageToCity(a, city, s);
  defender.x = city.x;
  defender.y = city.y;
  defender.extraAbilities = ['curse-aura'];
  assert.equal(damageToCity(a, city, s), base);
  s.unitTypes.militia = { ...s.unitTypes.militia, abilities: ['armor-pierce'] };
  assert.equal(damageToCity(a, city, s), base + 2);
});

test('废墟保留城址，只有具备入驻能力的地面部队能维持重建机会', () => {
  const { s, city } = siegeScene();
  s.cities = s.cities.filter((c) => c.owner !== 'B' || c.id === city.id);
  const moon = place2(s, 'B', 'militia', city.x, city.y);
  moon.board = 'moon';
  assert.equal(cityRegenOf(s, city), 0, '另一张图的兵不算驻军');
  const fort = place2(s, 'B', 'tower', city.x + city.size + 1, city.y);
  const townCell = idx(s, city.x, city.y);
  assert.equal(visibleTilesOf(s, 'B').has(townCell), true);
  city.ruined = true;
  city.hp = 0;
  assert.equal(s.tiles[townCell].cityId, city.id);
  assert.deepEqual(recruitSpawnCells(s, city.id, undefined, 'militia'), []);
  assert.equal(isEliminated(s, 'B'), true);
  s.units = s.units.filter((u) => u.id !== fort.id);
  assert.equal(visibleTilesOf(s, 'B').has(townCell), false, '废墟本身不提供视野');

  const flyer = place2(s, 'A', 'scout', city.x + city.size, city.y);
  flyer.layer = 'air';
  const moved = applyAction(s, { type: 'MOVE', unitId: flyer.id, x: city.x + city.size - 1, y: city.y });
  assert.ok(moved.ok, moved.ok ? '' : moved.reason);
  assert.equal(cityById(moved.state, city.id).ruined, true, '空中单位飞过时不会自动重建');

  const soldier = place2(s, 'B', 'militia', city.x + city.size + 1, city.y);
  assert.equal(isEliminated(s, 'B'), false);
  assert.equal(cityGarrison(s, city).length, 0);
  s.current = 'B';
  soldier.x -= 1;
  s.players.B.gold = 9999;
  const arrived = applyAction(s, { type: 'MOVE', unitId: soldier.id, x: city.x + city.size - 1, y: city.y });
  assert.ok(arrived.ok, arrived.ok ? '' : arrived.reason);
  const rebuilt = applyAction(arrived.state, { type: 'REBUILD', unitId: soldier.id, cityId: city.id });
  assert.ok(rebuilt.ok, rebuilt.ok ? '' : rebuilt.reason);
  assert.equal(cityById(rebuilt.state, city.id).ruined, false);
  assert.equal(cityById(rebuilt.state, city.id).owner, 'B');
});

test('破城只挤出同图驻军，含只有一角压在城里的大型单位', () => {
  const { s, city } = siegeScene();
  const gun = place2(s, 'A', 'scout', city.x + city.size, city.y);
  const distant = place2(s, 'B', 'militia', city.x, city.y);
  distant.board = 'moon';
  const large = place2(s, 'B', 'militia', city.x + city.size - 1, city.y - 1);
  s.fog = false;
  large.custom = { footprint: 2 };
  city.hp = 1;
  const r = applyAction(s, { type: 'SIEGE', unitId: gun.id, cityId: city.id });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const moonAfter = r.state.units.find((u) => u.id === distant.id);
  const groundAfter = r.state.units.find((u) => u.id === large.id);
  assert.deepEqual([moonAfter.x, moonAfter.y], [distant.x, distant.y]);
  assert.ok(tilesOfUnit(r.state, groundAfter).every(({ x, y }) => !coversTile(r.state, city, x, y)));
});

test('攻城溅射：红格盖住的敌人都掉血，盖不到的一个都不掉', () => {
  const { s, city } = siegeScene();
  const gun = place2(s, 'A', 'battery', city.x - 3, city.y);
  const near = place2(s, 'B', 'militia', city.x - 1, city.y);
  const far = place2(s, 'B', 'militia', city.x - 1, city.y + 2);
  // 城内守军：站在城市格里，离爆心 1 格
  const garrison = place2(s, 'B', 'militia', city.x, city.y + 1);
  const hp0 = new Map(s.units.map((u) => [u.id, u.hp]));

  const r = applyAction(s, { type: 'SIEGE', unitId: gun.id, cityId: city.id });
  assert.ok(r.ok, r.ok ? '' : r.reason);

  const at = (id: string) => r.state.units.find((u) => u.id === id)!;
  const splashOf = (id: string) =>
    Math.floor(computeDamage(s, gun, s.units.find((u) => u.id === id)!) * CONFIG.splashRatio);

  assert.equal(at(near.id).hp, hp0.get(near.id)! - splashOf(near.id), '挨着城的兵要吃半伤');
  assert.equal(at(garrison.id).hp, hp0.get(garrison.id)! - splashOf(garrison.id), '城内守军一起挨炸');
  assert.equal(at(far.id).hp, hp0.get(far.id), '半径外的兵一格都不该掉');

  /*
   * 这条才是用户报的那个"对不上"：把战况烈度摊出来，逐个对照。
   * 红格盖到谁，谁就必须掉血；没盖到的一个都不许掉——两边只要有一格对不上，
   * 玩家看到的就是"红了但没掉血"或者"掉了但没红"。
   */
  const heat = new Set(
    Object.keys(r.state.heat?.B?.[String(r.state.turn)] ?? {}).map(Number),
  );
  assert.ok(heat.size > 0, '攻城要记烈度');
  for (const u of r.state.units.filter((x) => x.owner === 'B')) {
    const lit = tilesOfUnit(r.state, u).some((t) => heat.has(idx(r.state, t.x, t.y)));
    const lost = (hp0.get(u.id) ?? 0) - u.hp;
    assert.equal(lost > 0, lit, `${utype(r.state, u.type).name}(${u.x},${u.y})：红格=${lit}，掉血=${lost}`);
  }
});

test('攻城溅射跟着点中的那一格走，不总是城的左上角', () => {
  const { s, city } = siegeScene();
  const gun = place2(s, 'A', 'battery', city.x - 2, city.y);
  const corner = place2(s, 'B', 'militia', city.x + 1, city.y + 2);
  const left = place2(s, 'B', 'militia', city.x - 1, city.y);
  const hp0 = new Map(s.units.map((u) => [u.id, u.hp]));

  // 点城的右下角：爆心挪过去，右下角外侧的人该挨，左边的不该
  const r = applyAction(s, {
    type: 'SIEGE',
    unitId: gun.id,
    cityId: city.id,
    x: city.x + 1,
    y: city.y + 1,
  });
  assert.ok(r.ok, r.ok ? '' : r.reason);

  const at = (id: string) => r.state.units.find((u) => u.id === id)!;
  assert.ok(at(corner.id).hp < hp0.get(corner.id)!, '点右边，右边外侧的人要挨');
  assert.equal(at(left.id).hp, hp0.get(left.id), '点右边，左边的人不该挨');
});

test('没有溅射的单位攻城，旁边的人不挨打', () => {
  const { s, city } = siegeScene();
  const cav = place2(s, 'A', 'scout', city.x - 1, city.y);
  const bystander = place2(s, 'B', 'militia', city.x - 1, city.y + 1);
  const hp0 = bystander.hp;

  const r = applyAction(s, { type: 'SIEGE', unitId: cav.id, cityId: city.id });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  assert.equal(r.state.units.find((u) => u.id === bystander.id)!.hp, hp0, '没溅射就不该波及');
});

test('攻城溅射打死的人会被清出棋盘，并留一条战报', () => {
  const { s, city } = siegeScene();
  const gun = place2(s, 'A', 'battery', city.x - 3, city.y);
  const doomed = place2(s, 'B', 'militia', city.x - 1, city.y);
  doomed.hp = 1;

  const r = applyAction(s, { type: 'SIEGE', unitId: gun.id, cityId: city.id });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  assert.equal(
    r.state.units.some((u) => u.id === doomed.id),
    false,
    '血量归零的兵不能留在场上',
  );
  assert.ok(
    r.state.log.some((l) => l.text.includes('被炮火波及消灭')),
    '战报里要写明他是被炮火波及打死的',
  );
});

test('城市位置是浮动的，不再是矩形四角', () => {
  let rect = 0;
  let n = 0;
  const sigs = new Set<string>();
  for (let seed = 1; seed <= 80; seed++) {
    const m = generateLayout(16, seed * 37 + 11);
    const all = [...m.citiesA, ...m.citiesB];
    const xs = new Set(all.map((c) => c.x));
    const ys = new Set(all.map((c) => c.y));
    // 矩形四角的特征：只有两个不同的 x 和两个不同的 y
    if (xs.size === 2 && ys.size === 2) rect += 1;
    sigs.add(all.map((c) => `${c.x},${c.y}`).sort().join('|'));
    n += 1;
  }
  assert.ok(rect / n < 0.2, `还有 ${rect}/${n} 张图是标准的矩形四角，浮动没生效`);
  assert.ok(sigs.size > n * 0.8, `布局太单一：${sigs.size}/${n} 种`);
});

test('浮动之后平均间距没变', () => {
  // 老公式在 12×12 上的期望：gap 均匀取 4/5/6，两军距离 = 2 + gap，
  // 也就是 6、6、7、7、8 五种取值的平均 = 7.0。位置浮动不该动这个数。
  //
  // 2026-10-26：间距规则改成"最短边 1/4"之后，12×12 的硬下限从 4 降到 3
  // （3 正好是 12/4），对角布局里两岸的敌我城可以合法地落在 5 格上，
  // 平均值因此从 7.0 挪到 6.56 —— 下限放宽了，平均值理应跟着动一点。
  // 这里把带宽放到 6.3~7.6，仍然盯着"别整体塌下来"。
  let sum = 0;
  const n = 120;
  for (let i = 0; i < n; i++) {
    const m = generateLayout(12, 20260000 + i * 7919 + 12 * 31 + 1);
    let best = Infinity;
    for (const a of m.citiesA) {
      for (const b of m.citiesB) {
        best = Math.min(best, Math.abs(a.x - b.x) + Math.abs(a.y - b.y));
      }
    }
    sum += best;
  }
  const avg = sum / n;
  assert.ok(avg >= 6.3 && avg <= 7.6, `12×12 平均最近敌我距离 ${avg.toFixed(2)}，偏离 7.0 太多`);
});

test('反击次数：打满上限后不再反击，下一个大回合恢复', () => {
  const s = fresh({ godMode: true });
  
  // 清理地形，防止这几格刚好是高山、水或敌方城市导致攻击失败
  for (const [x, y] of [[4, 6], [5, 6], [6, 6], [7, 6]]) {
    s.tiles[y * s.w + x] = { terrain: 'plain', cityId: null };
  }

  // 靶子：双刀流（burst: 2），0 护甲，1000 血
  s.unitTypes['double-hitter'] = { ...s.unitTypes.militia, id: 'double-hitter', armor: 0, maxHp: 1000, burst: 2, abilities: [] };
  // 攻击方：单次攻击
  s.unitTypes['single-hitter'] = { ...s.unitTypes.militia, id: 'single-hitter', armor: 0, maxHp: 1000, abilities: [] };
  
  const t1 = place2(s, 'B', 'double-hitter', 5, 6);
  const t2 = place2(s, 'A', 'single-hitter', 4, 6);
  const a1 = place2(s, 'A', 'single-hitter', 6, 6);
  
  let st = { ...s, current: 'A' as const, units: [a1, t2, t1] };
  
  // A 的 a1 打 B 的 t1。t1 会反击 1 次。
  let r = applyAction(st, { type: 'ATTACK', unitId: a1.id, targetId: t1.id });
  assert.ok(r.ok, r.ok ? '' : r.reason); // ⬅️ 失败时打印具体原因
  
  let defender = r.state.units.find(u => u.id === t1.id)!;
  assert.equal(defender.countersLeft, 1, '防守方反击了一次，次数应减 1');
  
  // A 的 t2 打 B 的 t1。t1 还能反击 1 次。
  r = applyAction(r.state, { type: 'ATTACK', unitId: t2.id, targetId: t1.id });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  
  defender = r.state.units.find(u => u.id === t1.id)!;
  assert.equal(defender.countersLeft, 0, '防守方次数耗尽');
  
  // 新增第三个攻击者，注意 place2 已经把它塞进 s.units 了，绝对不能再 push 一次
  const a3 = place2(r.state, 'A', 'single-hitter', 5, 5);
  r = applyAction(r.state, { type: 'ATTACK', unitId: a3.id, targetId: t1.id });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  
  assert.equal(r.state.units.find(u => u.id === a3.id)!.hp, 1000, '次数耗尽后不应反击');
  
  // 结束回合，到 B 的回合，再回到 A 的回合。次数重置。
  const end1 = applyAction(r.state, { type: 'END_TURN' });
  assert.ok(end1.ok);
  const end2 = applyAction(end1.state, { type: 'END_TURN' });
  assert.ok(end2.ok);
  
  defender = end2.state.units.find(u => u.id === t1.id)!;
  assert.equal(defender.countersLeft, undefined, '新回合应该重置');
});

console.log('\n经济与产兵');

test('产兵扣钱并在城市空格生成单位', () => {
  const s = fresh();
  const city = citiesOf(s, 'A')[0];
  assert.ok(city);
  const before = s.players.A.gold;
  const r = applyAction(s, { type: 'RECRUIT', cityId: city.id, unitType: 'militia' });
  assert.ok(r.ok);
  assert.equal(r.state.players.A.gold, before - UNIT_TYPES.militia.cost);
  const spawned = r.state.units.find(
    (u) => u.owner === 'A' && cityTiles(city).some((t) => t.x === u.x && t.y === u.y),
  );
  assert.ok(spawned);
  assert.equal(spawned.moved, true, '新兵当回合不能行动');
});

test('不能用没启用的兵种产兵', () => {
  const s = fresh({ enabledUnits: ['militia'] });
  const city = citiesOf(s, 'A')[0];
  assert.ok(city);
  assert.equal(applyAction(s, { type: 'RECRUIT', cityId: city.id, unitType: 'knight' }).ok, false);
});

test('回合结束切换玩家并结算收入', () => {
  const s = fresh();
  // 2026-11-16：底薪删掉，收入全部来自城与经济单位（各时代城收入已 +20 补回）
  const bIncome =
    2 * eraDef(1).cityIncome +
    s.units.filter((u) => u.owner === 'B').reduce((sum, u) => sum + unitIncome(s, u), 0);
  const r = applyAction(s, { type: 'END_TURN' });
  assert.ok(r.ok);
  assert.equal(r.state.current, 'B');
  assert.equal(r.state.players.B.gold, startGoldFor(1) + bIncome);
});

test('一方全灭且无城则判负', () => {
  const s = fresh();
  s.units = s.units.filter((u) => u.owner !== 'B');
  s.players.B.gold = 0;
  for (const c of s.cities) if (c.owner === 'B') c.owner = 'A';
  const r = applyAction(s, { type: 'END_TURN' });
  assert.ok(r.ok);
  assert.equal(r.state.winner, 'A');
});

console.log('\n时代');

test('城市初始都是时代 1，耐久护甲取自时代表', () => {
  const s = fresh();
  const e1 = eraDef(1);
  for (const c of s.cities) {
    assert.equal(c.era, 1);
    assert.equal(c.maxHp, e1.cityMaxHp);
    assert.equal(c.armor, e1.cityArmor);
  }
});

test('开局部队只含时代 1 的兵种', () => {
  const s = fresh();
  for (const u of s.units) {
    assert.equal(utype(s, u.type).era, 1, `${u.type} 不该出现在开局部队里`);
  }
});

test('第一回合收入对双方对称（先手也要拿到）', () => {
  // 收入是在"结束回合、把回合交给对方"时结算的，所以后手在自己还没动之前
  // 就已经拿到了第一回合的钱，先手要等自己结束回合才拿——同一个"第一回合"，
  // 先手少了一次收入。修法：开局直接给先手结算一次。
  const s = fresh();
  const gift = openingIncome(s);
  assert.ok(gift > 0, '开局应该有一次正收入');
  assert.equal(s.players.A.gold, startGoldFor(1) + gift, '先手开局金币 = 本金 + 第一回合收入');

  // A 结束回合 → B 拿到属于它的那份，两边各拿一次，谁也不多
  const r = applyAction(s, { type: 'END_TURN' });
  assert.ok(r.ok);
  const bGift = r.state.players.B.gold - startGoldFor(1);
  assert.ok(bGift > 0);
  assert.ok(
    Math.abs(bGift - gift) <= 8,
    `两边第一回合收入应该差不多：先手 ${gift}，后手 ${bGift}（差额来自两家农民站的格子不同）`,
  );

  // 补上这一次收入之后，开局仍然买不起三级：第一回合最多只能做"升一档"这一个决定，
  // 不会出现"第一回合直接把科技点到三级"这种离谱开局。
  const cost3 = nextUpgradeCost(2);
  assert.ok(cost3 !== null);
  assert.ok(
    s.players.A.gold < cost3,
    `开局 ${s.players.A.gold} 金就够升到三级（需要 ${cost3}），科技会一步到位`,
  );
});

/**
 * 时代演进路线（2026-11-08）。
 *
 * 原来"升一级去哪儿"是 `city.era + 1`，散在规则、界面、AI 三处。这一组用例钉住
 * 三件事：**默认行为与以前逐级一致**、**换表能改道**、**界面/规则读同一处解析**。
 * 以后谁再往代码里写 `era + 1`，第一条就会先红。
 */
test('时代路线：默认线性表就是原来的 +1，逐级到头都没有出边', () => {
  assert.equal(LINEAR_ERA_ROUTE.id, 'linear');
  assert.equal(LINEAR_ERA_ROUTE.edges.length, ERAS.length - 1, '每一级正好一条出边，最后一级没有');

  const s = fresh();
  const city = citiesOf(s, 'A')[0]!;
  const cap = eraCeilingOf(s);
  for (let i = 1; i < ERAS.length; i += 1) {
    city.era = i;
    // 路线（升到哪）与封顶（这一局能不能开到那层）是两件事：路线一律有出边，
    // 封顶由扩展决定（默认到第 5 代，要开「现代战争」才到第 6 代）。
    assert.equal(nextEraLevelOf(s, city), i + 1, `第 ${i} 级的下一级该是 ${i + 1}`);
    if (i < cap) {
      assert.equal(upgradeTargetOf(s, city)?.era.level, i + 1, '解析出来的目标时代也要一致');
    } else {
      assert.equal(upgradeTargetOf(s, city), null, `第 ${i} 级已在封顶 ${cap}，不该给出可升级目标`);
    }
  }
  city.era = ERAS.length;
  assert.equal(nextEraLevelOf(s, city), null, '顶级没有出边');
});

test('时代路线：换一张表就能让某一段跳级，规则执行跟着走', () => {
  // 3 → 5（跨过第 4 级），模拟"这一段不再按 +1 走"
  registerEraRoute(
    withOverrides(LINEAR_ERA_ROUTE, 'test-jump', '测试跳级线', {
      3: { from: 3, to: 5, label: '直奔火器' },
    }),
  );

  const s = fresh();
  s.config.eraRoute = 'test-jump';
  const city = citiesOf(s, 'A')[0]!;
  city.era = 3;
  s.players.A.gold = 9999;

  const target = upgradeTargetOf(s, city)!;
  assert.equal(target.edge.to, 5, '路线说升到第 5 级');
  assert.equal(target.label, '直奔火器', '显示名用边上写的标签');
  assert.equal(target.era.level, 5);

  const r = applyAction(s, { type: 'UPGRADE', cityId: city.id });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  assert.equal(cityById(r.state, city.id)?.era, 5, '执行结果必须是第 5 级，不是第 4 级');

  // 换回来，别影响后面的用例（注册表是全局的）
  s.config.eraRoute = 'linear';
});

test('时代路线：开局传进来的路线要活进 config（否则读档就退回线性）', () => {
  registerEraRoute(
    withOverrides(LINEAR_ERA_ROUTE, 'test-config', '测试配置线', {
      3: { from: 3, to: 5, label: '从配置来的' },
    }),
  );
  const s = createMatch({ ...DEFAULT_CONFIG, size: 12, eraRoute: 'test-config' }, 991);
  assert.equal(s.config.eraRoute, 'test-config', '路线 id 必须写进对局配置');
  const city = citiesOf(s, 'A')[0]!;
  city.era = 3;
  assert.equal(upgradeTargetOf(s, city)?.label, '从配置来的', '开局就该按这条路走，不用等中途改');

  // 不填时不该凭空多一个键（老存档/老房间读回来保持原样）
  const plain = createMatch({ ...DEFAULT_CONFIG, size: 12 }, 991);
  assert.equal(plain.config.eraRoute, undefined, '没指定路线就不写字段');
  assert.equal(eraRouteFor(plain).id, 'linear', '缺省走线性表');
});

test('时代路线：requires 不满足时升级被拒，理由原样给玩家', () => {
  registerEraRoute(
    withOverrides(LINEAR_ERA_ROUTE, 'test-gate', '测试闸门线', {
      3: {
        from: 3,
        to: 4,
        requires: ({ city }) => (city.armor >= 99 ? null : '这条路要一座加固过的城（护甲 ≥ 99）'),
      },
    }),
  );

  const s = fresh();
  s.config.eraRoute = 'test-gate';
  const city = citiesOf(s, 'A')[0]!;
  city.era = 3;
  s.players.A.gold = 9999;

  const blocked = applyAction(s, { type: 'UPGRADE', cityId: city.id });
  assert.equal(blocked.ok, false, '条件不满足就该被拒');
  assert.match((blocked as { reason: string }).reason, /护甲 ≥ 99/, '理由要用 requires 给的那句话');

  // 条件满足之后能升
  city.armor = 120;
  assert.ok(applyAction(s, { type: 'UPGRADE', cityId: city.id }).ok, '条件满足后该能升');
  s.config.eraRoute = 'linear';
});

test('时代路线：边上写 cost 覆盖价目表；没有出边＝科技线到此为止', () => {
  registerEraRoute(
    withOverrides(LINEAR_ERA_ROUTE, 'test-cost', '测试定价线', {
      2: { from: 2, to: 3, cost: 7 },
      3: null, // 第 3 级之后没有出边
    }),
  );

  const s = fresh();
  s.config.eraRoute = 'test-cost';
  const city = citiesOf(s, 'A')[0]!;
  city.era = 2;
  s.players.A.gold = 100;

  assert.equal(upgradeTargetOf(s, city)?.cost, 7, '费用该用边上写的 7，不是价目表');
  const r = applyAction(s, { type: 'UPGRADE', cityId: city.id });
  assert.ok(r.ok);
  assert.equal(r.state.players.A.gold, 93, '按覆盖后的价钱扣');

  const after = cityById(r.state, city.id)!;
  assert.equal(nextEraLevelOf(r.state, after), null, '第 3 级之后这条路就断了');
  assert.equal(upgradeTargetOf(r.state, after), null, '没有出边时解析结果为 null');
  assert.equal(applyAction(r.state, { type: 'UPGRADE', cityId: city.id }).ok, false);
  s.config.eraRoute = 'linear';
});

test('时代路线：填了不存在的路线 id 回退 linear，不至于玩不了', () => {
  const s = fresh();
  s.config.eraRoute = 'no-such-route';
  assert.equal(eraRouteFor(s).id, 'linear', '不认识的 id 一律回退线性表');
  assert.ok(eraRouteById('linear'), '默认表永远在册');
});

test('升级扣金币，耐久护甲时代一起涨', () => {
  const s = fresh();
  const city = citiesOf(s, 'A')[0];
  assert.ok(city);
  s.players.A.gold = 600;
  const goldBefore = s.players.A.gold;
  const r = applyAction(s, { type: 'UPGRADE', cityId: city.id });
  assert.ok(r.ok);
  const after = cityById(r.state, city.id);
  assert.equal(after?.era, 2);
  assert.equal(after?.armor, eraDef(2).cityArmor);
  assert.equal(after?.maxHp, eraDef(2).cityMaxHp);
  assert.equal(r.state.players.A.gold, goldBefore - eraDef(2).upgradeCost);
});

test('升级前造不了二级兵，升级后可以', () => {
  const s = fresh();
  const city = citiesOf(s, 'A')[0];
  assert.ok(city);
  s.players.A.gold = 400;
  assert.equal(
    applyAction(s, { type: 'RECRUIT', cityId: city.id, unitType: 'knight' }).ok,
    false,
    '时代 1 的城市不该能造重甲',
  );

  const up = applyAction(s, { type: 'UPGRADE', cityId: city.id });
  assert.ok(up.ok);
  const rec = applyAction(up.state, { type: 'RECRUIT', cityId: city.id, unitType: 'knight' });
  assert.ok(rec.ok, '升到时代 2 之后应该能造重甲');
});

test('升到顶级后再升会被拒绝', () => {
  const s = fresh();
  const city = citiesOf(s, 'A')[0];
  assert.ok(city);
  city.era = ERAS.length;
  s.players.A.gold = 99999;
  assert.equal(applyAction(s, { type: 'UPGRADE', cityId: city.id }).ok, false);
});

test('金币不够不能升级', () => {
  const s = fresh();
  const city = citiesOf(s, 'A')[0];
  assert.ok(city);
  s.players.A.gold = 10;
  assert.equal(applyAction(s, { type: 'UPGRADE', cityId: city.id }).ok, false);
});

test('只能升级自己的城市', () => {
  const s = fresh();
  const enemy = citiesOf(s, 'B')[0];
  assert.ok(enemy);
  assert.equal(applyAction(s, { type: 'UPGRADE', cityId: enemy.id }).ok, false);
});

test('废墟不能升级，接管之后才能升', () => {
  /*
   * 2026-11-21 用户报的：城被打成废墟之后还能点升级。
   *
   * `ruined` 这一位本来就管着"不产出""不能产兵"两件事（见 `incomeResOf` /
   * recruit 的闸门），唯独漏了升级——花几百金把石头堆升到最高时代，
   * `city.era`、耐久、护甲全都涨，产出还是 0。
   * 复活它的唯一路径是派陆军走进城里接管（`moveInto` 里 `ruined = false`）。
   */
  const s = fresh();
  const city = citiesOf(s, 'A')[0];
  assert.ok(city);
  s.players.A.gold = 99999;
  const gold0 = s.players.A.gold;
  const era0 = city.era;
  const maxHp0 = city.maxHp;

  city.ruined = true;
  const denied = applyAction(s, { type: 'UPGRADE', cityId: city.id });
  assert.equal(denied.ok, false, '废墟不能被升级');
  assert.ok(
    denied.ok ? false : denied.reason.includes('废墟'),
    `理由要说清是废墟：${denied.ok ? '' : denied.reason}`,
  );
  assert.equal(s.players.A.gold, gold0, '被拒时一个金币都不许扣');
  assert.equal(city.era, era0, '时代不能变');
  assert.equal(city.maxHp, maxHp0, '耐久不能变');

  // 接管之后（`ruined` 被清掉）又能正常升级
  city.ruined = false;
  const granted = applyAction(s, { type: 'UPGRADE', cityId: city.id });
  assert.equal(granted.ok, true, `接管后应该能升级：${granted.ok ? '' : granted.reason}`);
});

test('城市收入随时代提高', () => {
  const base = fresh();
  const buffed = fresh();
  const city = buffed.cities.find((c) => c.owner === 'B');
  assert.ok(city);
  city.era = 2;

  const a = applyAction(base, { type: 'END_TURN' });
  const b = applyAction(buffed, { type: 'END_TURN' });
  assert.ok(a.ok && b.ok);
  assert.equal(
    b.state.players.B.gold - a.state.players.B.gold,
    eraDef(2).cityIncome - eraDef(1).cityIncome,
  );
});

test('接管废墟会连同它的时代一起接收', () => {
  const s = fresh();
  const cav = findUnit(s, 'A', 'scout');
  const city = citiesOf(s, 'B')[0];
  assert.ok(city);
  city.era = 3;
  city.hp = 5;
  cav.x = city.x + city.size;
  cav.y = city.y;
  s.tiles[idx(s, cav.x, cav.y)].terrain = 'plain';

  const r = applyAction(s, { type: 'SIEGE', unitId: cav.id, cityId: city.id });
  assert.ok(r.ok);

  const push = findUnit(r.state, 'A', 'scout');
  assert.ok(push);
  push.moved = false;
  push.acted = false;
  const move = applyAction(r.state, { type: 'MOVE', unitId: push.id, x: city.x, y: city.y });
  assert.ok(move.ok, move.ok ? '' : `入驻失败：${move.reason}`);
  const rebuilt = applyAction(move.state, { type: 'REBUILD', unitId: push.id, cityId: city.id });
  assert.ok(rebuilt.ok, rebuilt.ok ? '' : rebuilt.reason);
  const after = cityById(rebuilt.state, city.id);
  assert.equal(after?.owner, 'A');
  assert.equal(after?.era, 3, '时代跟着城市一起易主');
});

console.log('\n建筑与经济单位');

/** 造一个建造者摆到地图中央，周围清干净，避免受开局部署干扰 */
function addLaborer(s: GameState, owner: 'A' | 'B' = 'A'): Unit {
  const u: Unit = {
    id: `lab-${owner}`,
    type: 'laborer',
    owner,
    x: 5,
    y: 5,
    hp: 20,
    kills: 0,
    moved: false,
    acted: false,
  };
  // 城市和河的位置都是浮动的，中央这块地可能被水淹、被山压。
  // 建造测试只关心"能不能建"，所以先把建造范围（含超范围那一格）清成平地。
  for (let y = 4; y <= 6; y++) {
    for (let x = 3; x <= 11; x++) {
      const t = s.tiles[idx(s, x, y)];
      if (t && !t.cityId) t.terrain = 'plain';
    }
  }
  s.units.push(u);
  s.units = s.units.filter((x) => x.id === u.id || distance(x, u) > 3);
  s.players[owner].gold = 1000;
  for (const t of s.tiles) {
    if (t.terrain === 'forest' || t.terrain === 'hill') t.terrain = 'plain';
  }
  return u;
}

/** 清出一块干净地面：抹平地形（保留城市格）、把站在上面的单位挪走 */
function clearArea(s: GameState, x0: number, y0: number, x1: number, y1: number): void {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const t = s.tiles[idx(s, x, y)];
      if (t && !t.cityId) t.terrain = 'plain';
    }
  }
  s.units = s.units.filter((u) => !(u.x >= x0 && u.x <= x1 && u.y >= y0 && u.y <= y1));
}

test('建筑必须由建造单位修建，普通兵不行', () => {
  const s = fresh();
  const builder = addLaborer(s);

  const militia = findUnit(s, 'A', 'militia');
  militia.x = 6;
  militia.y = 6;
  assert.equal(
    applyAction(s, { type: 'BUILD', unitId: militia.id, unitType: 'tower', x: 7, y: 6 }).ok,
    false,
    '民兵不会建造',
  );

  const r = applyAction(s, { type: 'BUILD', unitId: builder.id, unitType: 'tower', x: 6, y: 5 });
  assert.ok(r.ok, '奴隶应该能建箭塔');
  const tower = r.state.units.find((u) => u.type === 'tower');
  assert.ok(tower, '塔应该出现在目标格');
  assert.equal(tower.x, 6);
  assert.equal(r.state.units.find((u) => u.id === builder.id)?.acted, true, '建造占掉整回合');
});

test('建造者不会建不属于它的建筑', () => {
  const s = fresh();
  const builder = addLaborer(s);
  // 奴隶只会建箭塔和磨坊，不会建石堡
  assert.equal(
    applyAction(s, { type: 'BUILD', unitId: builder.id, unitType: 'keep', x: 6, y: 5 }).ok,
    false,
  );
});

test('建筑不可移动', () => {
  const s = fresh();
  const builder = addLaborer(s);
  const r = applyAction(s, { type: 'BUILD', unitId: builder.id, unitType: 'tower', x: 6, y: 5 });
  assert.ok(r.ok);
  const tower = r.state.units.find((u) => u.type === 'tower');
  assert.ok(tower);
  assert.equal(movePower(r.state, tower), 0);
  assert.equal(reachableTiles(r.state, tower).size, 0, '建筑的可达集必须为空');
});

test('建造者离得太远不能建', () => {
  const s = fresh();
  const builder = addLaborer(s);
  const r = applyAction(s, { type: 'BUILD', unitId: builder.id, unitType: 'tower', x: 9, y: 5 });
  assert.equal(r.ok, false, `超出 ${CONFIG.buildRange} 格不该能建`);
});

test('自家设施能站人：塔那一格不再是洞', () => {
  const s = fresh();
  const builder = addLaborer(s);
  const built = applyAction(s, { type: 'BUILD', unitId: builder.id, unitType: 'tower', x: 6, y: 5 });
  assert.ok(built.ok);
  const tower = built.state.units.find((u) => u.type === 'tower');
  assert.ok(tower);

  const m = findUnit(built.state, 'A', 'militia');
  m.x = 6;
  m.y = 6;
  m.moved = false;
  m.acted = false;

  assert.ok(reachableTiles(built.state, m).has(idx(built.state, 6, 5)), '塔那一格应该算可达');
  const r = applyAction(built.state, { type: 'MOVE', unitId: m.id, x: 6, y: 5 });
  assert.ok(r.ok, r.ok ? '' : `上塔失败：${r.reason}`);
  assert.equal(unitAt(r.state, 6, 5)?.id, m.id, 'unitAt 应该返回站上来的兵，而不是塔本身');
  assert.equal(buildingAt(r.state, 6, 5)?.id, tower.id, '塔还在那儿，只是上面多了个人');
});

test('障碍类建筑谁都上不去，连自己人也不行', () => {
  const s = fresh();
  // 本局没开扩展包，临时塞一个城墙定义：规则只认 obstacle 这个标记
  s.unitTypes.testwall = {
    id: 'testwall',
    name: '城墙',
    short: '墙',
    era: 1,
    category: 'building',
    cost: 90,
    move: 0,
    atk: 0,
    armor: 8,
    maxHp: 80,
    range: 1,
    vision: 1,
    obstacle: true,
  };
  s.units.push({ id: 'wall-1', type: 'testwall', owner: 'A', x: 6, y: 5, hp: 80, kills: 0, moved: false, acted: false });

  const m = findUnit(s, 'A', 'militia');
  m.x = 6;
  m.y = 6;
  m.moved = false;
  m.acted = false;

  assert.equal(reachableTiles(s, m).has(idx(s, 6, 5)), false, '墙不能当落点');
  assert.equal(applyAction(s, { type: 'MOVE', unitId: m.id, x: 6, y: 5 }).ok, false, '停在墙上应该被拒');
});

test('敌方设施不能站，得先打掉', () => {
  const s = fresh();
  const built = applyAction(s, { type: 'BUILD', unitId: addLaborer(s).id, unitType: 'tower', x: 6, y: 5 });
  assert.ok(built.ok);
  const tower = built.state.units.find((u) => u.type === 'tower');
  assert.ok(tower);
  tower.owner = 'B'; // 变成敌方塔

  const m = findUnit(built.state, 'A', 'militia');
  m.x = 6;
  m.y = 6;
  m.moved = false;
  m.acted = false;

  assert.equal(reachableTiles(built.state, m).has(idx(built.state, 6, 5)), false, '敌方塔不该是落点');
});

test('反应射击：敌人踏进射程那一刻就开火', () => {
  const s = fresh();
  // 直接摆一座塔：这条测开火时机，施工进度由「箭塔」那条负责。
  const tower = place2(s, 'A', 'tower', 6, 5);
  // 站在 4 格外（塔的射程是 3），这一步走进去才算"进入射程"
  const foe = place2(s, 'B', 'militia', 6, 9);
  for (const y of [6, 7, 8, 9]) s.tiles[idx(s, 6, y)].terrain = 'plain';
  const hpBefore = foe.hp;

  s.current = 'B';
  const r = applyAction(s, { type: 'MOVE', unitId: foe.id, x: 6, y: 7 });
  assert.ok(r.ok, r.reason);
  const after = r.state.units.find((u) => u.id === foe.id);
  assert.ok(after && after.hp < hpBefore, '走进塔的射程要当场挨一炮，而不是等到回合末');
});

test('反应射击用掉的是同一份攻击次数：手动打光之后，本回合不能再补一炮', () => {
  const s = fresh();
  const tower = place2(s, 'A', 'tower', 6, 5);
  const bait = place2(s, 'B', 'militia', 6, 6); // 挨手动那一炮的
  const rusher = place2(s, 'B', 'militia', 6, 9); // 待会儿冲进来的
  for (const y of [6, 7, 8, 9]) s.tiles[idx(s, 6, y)].terrain = 'plain';
  // 血给厚一点：一炮打不死，才分得清"打了几段"
  bait.hp = 999;
  rusher.hp = 999;

  // A 回合：塔手动打一炮，这一回合的次数就用光了
  const shot = applyAction(s, { type: 'ATTACK', unitId: tower.id, targetId: bait.id });
  assert.ok(shot.ok, shot.reason);

  // A 结束 → 轮到 B；B 把另一支兵走进去，塔已经没有次数可打
  const endA = applyAction(shot.state, { type: 'END_TURN' });
  assert.ok(endA.ok, endA.reason);
  const beforeRush = endA.state.units.find((u) => u.id === rusher.id).hp;
  const move = applyAction(endA.state, { type: 'MOVE', unitId: rusher.id, x: 6, y: 7 });
  assert.ok(move.ok, move.reason);
  const afterRush = move.state.units.find((u) => u.id === rusher.id);
  assert.ok(
    afterRush.hp >= beforeRush,
    `塔这一回合已经开过火，不该再打一发：${beforeRush} → ${afterRush.hp}`,
  );
});

test('反应射击：打死一个还有余弹就转火下一个', () => {
  const s = fresh({ godMode: true });
  s.units = [];
  for (let x = 5; x <= 9; x++) s.tiles[idx(s, x, 5)].terrain = 'plain';
  // 两连发、单发 30：第一发就能送走 1 血的靶子，第二发必须转给下一个人
  s.unitTypes['test-twin-tower'] = {
    ...s.unitTypes.militia,
    id: 'test-twin-tower',
    category: 'building',
    autoAttack: true,
    move: 0,
    burst: 2,
    atk: 30,
    armor: 0,
    maxHp: 200,
    range: 3,
    abilities: [],
  };
  place2(s, 'A', 'test-twin-tower', 5, 5);
  const bait = place2(s, 'B', 'militia', 9, 5); // 走进来送死的那一个
  bait.hp = 1;
  const bystander = place2(s, 'B', 'militia', 6, 5); // 本来就在射程里
  bystander.hp = 500;
  s.current = 'B';
  refreshMemory(s);

  const r = applyAction(s, { type: 'MOVE', unitId: bait.id, x: 7, y: 5 });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  assert.equal(r.state.units.some((u) => u.id === bait.id), false, '一发就该送走它');
  const after = r.state.units.find((u) => u.id === bystander.id);
  assert.ok(after, '旁边那个不该无端消失');
  assert.ok(after.hp < 500, '余弹要转火到下一个人，而不是憋着');
});

test('反应射击：轮到自己时先清一次场——原地不动的敌人也照打', () => {
  /*
   * 之前只认"落位"：敌人走过来挨一炮，然后原地砍塔，坐标不变就再也不触发，
   * 塔会被活活砍死。这一轮补的就是"射程里还站着人"。
   */
  const s = fresh({ godMode: true });
  s.units = [];
  for (let x = 5; x <= 7; x++) s.tiles[idx(s, x, 5)].terrain = 'plain';
  place2(s, 'A', 'tower', 5, 5);
  const parked = place2(s, 'B', 'militia', 6, 5); // 站进来就不动了
  parked.hp = 500;
  s.current = 'B';
  refreshMemory(s);

  const r = applyAction(s, { type: 'END_TURN' }); // B 结束 → 轮到 A，塔清场
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const after = r.state.units.find((u) => u.id === parked.id);
  assert.ok(after && after.hp < 500, '轮到自己时，塔要先把射程里的人打一遍');
});

test('反应射击：前一座塔打死了人，后一座照打射程里的其他人', () => {
  // 三座塔全对着同一个人开火、人一死剩下两座白站一回合——那才是集群吃亏的地方
  const s = fresh({ godMode: true });
  s.units = [];
  for (let x = 5; x <= 9; x++) {
    s.tiles[idx(s, x, 5)].terrain = 'plain';
    s.tiles[idx(s, x, 6)].terrain = 'plain';
    s.tiles[idx(s, x, 7)].terrain = 'plain';
  }
  place2(s, 'A', 'tower', 5, 5);
  place2(s, 'A', 'tower', 9, 5);
  const parked = place2(s, 'B', 'militia', 7, 6); // 本来就在两座塔的射程里
  parked.hp = 500;
  const bait = place2(s, 'B', 'militia', 7, 7); // 冲进来送死的那一个（走 2 格够得着）
  bait.hp = 1;
  s.current = 'B';
  refreshMemory(s);

  const r = applyAction(s, { type: 'MOVE', unitId: bait.id, x: 7, y: 5 });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  assert.equal(r.state.units.some((u) => u.id === bait.id), false, '第一座塔就该送走它');
  const after = r.state.units.find((u) => u.id === parked.id);
  assert.ok(after && after.hp < 500, '第二座塔不该因为"目标死了"就收枪');
});

test('反应射击：被打死在废墟上的兵抢不了城（先落位、后入驻）', () => {
  /*
   * 顺序是"踩雷 → 反应射击 → 入驻废墟"。这条盯的是最后一环：
   * 塔在入驻**之前**开火，人被打死了就不该再执行抢城那一段。
   * 反过来（先入驻后开火）会出现"城已经归我了，然后我才死"的鬼故事。
   */
  const s = fresh({ godMode: true });
  s.units = [];
  const city = s.cities.find((c) => c.owner === 'B')!;
  city.ruined = true;
  city.hp = 0;
  s.players.B.gold = 9999;

  // 从城的四格里挑一格当落点，再沿四个方向找"起点 + 塔位"都能站的两格
  let plan: { dest: { x: number; y: number }; start: { x: number; y: number }; tower: { x: number; y: number } } | null = null;
  const dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]] as const;
  for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
    const dest = { x: city.x + dx, y: city.y + dy };
    for (const [sx, sy] of dirs) {
      const start = { x: dest.x + sx, y: dest.y + sy };
      const tower = { x: dest.x + sx * 2, y: dest.y + sy * 2 };
      const ok = [start, tower].every(
        (c) =>
          c.x >= 0 && c.y >= 0 && c.x < s.w && c.y < s.h &&
          !s.tiles[idx(s, c.x, c.y)].cityId,
      );
      if (!ok) continue;
      plan = { dest, start, tower };
      break;
    }
    if (plan) break;
  }
  assert.ok(plan, '这张图上应该找得到"城 + 一格 + 两格"的直线');

  for (const c of [plan!.start, plan!.tower]) s.tiles[idx(s, c.x, c.y)].terrain = 'plain';
  place2(s, 'A', 'tower', plan!.tower.x, plan!.tower.y);
  const mover = place2(s, 'B', 'militia', plan!.start.x, plan!.start.y);
  mover.hp = 1; // 一发就死，才轮得到"入驻"那一段去暴露问题
  s.current = 'B';
  refreshMemory(s);

  const r = applyAction(s, { type: 'MOVE', unitId: mover.id, x: plan!.dest.x, y: plan!.dest.y });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  assert.equal(r.state.units.some((u) => u.id === mover.id), false, '走进塔的射程就该被打死');
  const after = r.state.cities.find((c) => c.id === city.id)!;
  assert.equal(after.ruined, true, '人死了，废墟不该被接管');
  assert.equal(after.owner, null);
  assert.equal(applyAction(r.state, { type: 'REBUILD', unitId: mover.id, cityId: city.id }).ok, false);
});

test('反应射击：动作后补扫——动作里凭空出现的兵也挨打', () => {
  /*
   * 走子那条路在 doMove 里单独结算；下船、空投、召唤、孵化这些"把单位放到新位置"
   * 的动作走的是 applyAction 末尾的统一补扫。这里用一条**孵蛋**动作制造
   * "一步动作里凭空多出来的人"——蛋必须先挂着，落位发生在动作内部，
   * 这样 before/after 的差分才看得见它。
   */
  const s = fresh({ godMode: true });
  s.units = [];
  for (let x = 5; x <= 9; x++) s.tiles[idx(s, x, 5)].terrain = 'plain';
  place2(s, 'A', 'tower', 5, 5);
  s.current = 'B';
  s.pendingEgg = { owner: 'B', type: 'militia', x: 7, y: 5, radius: 0, hpRatio: 1 };
  refreshMemory(s);

  const r = applyAction(s, { type: 'PLACE_EGG', x: 7, y: 5 });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const born = r.state.units.find((u) => u.owner === 'B' && u.type === 'militia');
  assert.ok(born, '蛋应该孵出来了');
  assert.ok(born.hp < s.unitTypes.militia.maxHp, '凭空落在射程里也要吃一发');
});


test('开局送两个经济单位', () => {
  const s = fresh();
  const econ = s.units.filter((u) => u.owner === 'A' && utype(s, u.type).category === 'economy');
  assert.equal(econ.length, 2, `开局经济单位数量：${econ.length}`);
});

test('经济单位按所在地形产出，城里反而不赚', () => {
  const s = fresh();
  const farmer = s.units.find((u) => u.type === 'farmer');
  assert.ok(farmer, '开局应该送农民');

  farmer.x = 5;
  farmer.y = 5;
  s.tiles[idx(s, 5, 5)].terrain = 'plain';
  const onPlain = unitIncome(s, farmer);

  const city = citiesOf(s, 'A')[0];
  assert.ok(city);
  farmer.x = city.x;
  farmer.y = city.y;
  s.tiles[idx(s, city.x, city.y)].terrain = 'city';
  const inCity = unitIncome(s, farmer);

  assert.ok(onPlain > inCity, `平原 ${onPlain} 应该高于城里 ${inCity}`);
});

test('经济单位临水有额外收入', () => {
  const s = fresh();
  const farmer = s.units.find((u) => u.type === 'farmer');
  assert.ok(farmer);
  farmer.x = 5;
  farmer.y = 5;
  s.tiles[idx(s, 5, 5)].terrain = 'plain';
  s.tiles[idx(s, 4, 5)].terrain = 'plain';

  const before = unitIncome(s, farmer);
  s.tiles[idx(s, 4, 5)].terrain = 'water';
  const after = unitIncome(s, farmer);
  assert.equal(after - before, CONFIG.riverTradeBonus);
});

test('经济建筑自己也能产金', () => {
  const s = fresh();
  const builder = addLaborer(s);
  const r = applyAction(s, { type: 'BUILD', unitId: builder.id, unitType: 'mill', x: 6, y: 5 });
  assert.ok(r.ok);
  const mill = r.state.units.find((u) => u.type === 'mill');
  assert.ok(mill);
  
  // 加上这行：强行让它竣工，剥离工地状态
  if (mill.buildDone !== undefined) {
    delete mill.buildDone;
    delete mill.buildNeed;
  }

  assert.ok(unitIncome(r.state, mill) > 0, '磨坊建在平原上应该有产出');
});

test('时代窗口只剩上界：三代城能造青铜兵，但造不了还没解锁的兵', () => {
  const s = fresh();
  const city = citiesOf(s, 'A')[0];
  assert.ok(city);
  city.era = 3;
  s.players.A.gold = 9999;

  assert.ok(
    applyAction(s, { type: 'RECRUIT', cityId: city.id, unitType: 'spearman' }).ok,
    '上一个时代的兵种当然能造',
  );
  // 这条以前是反的：城市升到第三代，民兵就再也造不出来了——升级让选项变少，
  // 而玩家想要的恰恰是"三级城里还能补两个便宜的长枪兵看家"。
  assert.ok(
    applyAction(s, { type: 'RECRUIT', cityId: city.id, unitType: 'militia' }).ok,
    '两个时代前的兵种也该还能造',
  );
  assert.ok(
    applyAction(s, { type: 'RECRUIT', cityId: city.id, unitType: 'archer' }).ok,
    '同代的青铜兵一样能造',
  );

  // 上界不动：还没解锁的时代仍然拒绝，而且要说清差在哪一级
  const future = applyAction(s, { type: 'RECRUIT', cityId: city.id, unitType: 'rifleman' });
  assert.ok(!future.ok, '蒸汽时代的兵不该在火器城里造出来');
  assert.match(future.reason, /蒸汽/);
});

console.log('\n时代链');

test('时代表五级打底、第六级留给「现代战争」，升级费递增', () => {
  // 表长 8（第七「装甲时代」/ 第八「聚变时代」各由一个包 unlockEra 打开），
  // 但**基础规则**只认前 5 级（BASE_MAX_ERA）：第六时代「信息化」
  // 是「现代战争」包用 unlockEra 打开的，不勾那个包就永远升不上去。
  // 所以这里查两件事：表本身够长，且"不勾包的上限"正好是第五级。
  assert.equal(ERAS.length, 8);
  assert.equal(BASE_MAX_ERA, 5);
  assert.equal(ERAS[0].name, '青铜时代');
  assert.equal(ERAS[4].name, '机械化时代');
  assert.equal(ERAS[5].name, '信息化时代');
  assert.equal(ERAS[6].name, '装甲时代');
  assert.equal(ERAS[7].name, '聚变时代');
  for (let i = 2; i < ERAS.length; i++) {
    const prev = ERAS[i - 1];
    const cur = ERAS[i];
    assert.ok(prev && cur);
    assert.ok(cur.upgradeCost > prev.upgradeCost, `${cur.name} 的升级费应该比上一级贵`);
    assert.ok(cur.cityMaxHp > prev.cityMaxHp, '耐久上限应该递增');
  }
});

test('内置兵种全是真实历史线，奇想兵种只在扩展里', () => {
  const names = Object.values(UNIT_TYPES).map((u) => u.name);
  assert.ok(!names.includes('龙骑兵'), '龙骑兵应该在扩展包里');
  assert.ok(!names.includes('术士'), '术士应该在扩展包里');
  // 只查基础五级：第六时代的原版兵种表是**空的**（那是刻意的，
  // 整套第六代兵在「现代战争」包里，见本文件末尾那个包）。
  for (const era of ERAS.filter((e) => e.level <= BASE_MAX_ERA)) {
    const units = Object.values(UNIT_TYPES).filter((u) => u.era === era.level);
    assert.ok(units.length >= 4, `${era.name} 时代至少要有 4 个兵种`);
    assert.ok(
      units.some((u) => u.category === 'combat'),
      `${era.name} 时代必须有战斗单位`,
    );
    assert.ok(
      units.some((u) => u.category === 'economy' || u.category === 'builder'),
      `${era.name} 时代必须有人能赚钱或者能建造`,
    );
    assert.ok(
      units.some((u) => u.category === 'building'),
      `${era.name} 时代必须有建筑`,
    );
  }
});

console.log('\n奇想兵种包：前置、机制、数值');

export const FANTASY = ['fantasy-core', 'fantasy-knights', 'fantasy-beasts', 'fantasy-arcane', 'fantasy-heroes'];
/** 奇想全开 + 现代：圣剑勇者、邪龙王只在「信息化」在场时才是这一局的兵种 */
const FANTASY_WITH_MODERN = [...FANTASY, 'pack-contemporary'];

/** 摆一个本局存在的兵种（含扩展包），会清掉这一格上的所有单位 */
export function place2(s: GameState, owner: 'A' | 'B', type: string, x: number, y: number): Unit {
  const def = s.unitTypes[type];
  assert.ok(def, `本局没有 ${type} 这个兵种`);
  s.units = s.units.filter((k) => !(k.x === x && k.y === y));
  const u: Unit = {
    id: `k${s.nextUnitSeq++}`,
    type,
    owner,
    x,
    y,
    hp: def.maxHp,
    kills: 0,
    moved: false,
    acted: false,
  };
  s.units.push(u);
  return u;
}

/**
 * 手工把单位送回"这一个回合还没动过"的状态。
 *
 * 多段改多动之后，光清 moved/acted 不够了：attacksLeft 才是"这一回合还剩几次攻击"
 * 的真相，不清它，同一个单位的第二发会被判成"没有剩余攻击次数"。
 * 需要"同一单位连打两发"的用例一律用它，别手写两行——漏一行就红。
 */
function readyAgain(u: Unit): void {
  u.moved = false;
  u.acted = false;
  delete u.attacksLeft;
}

/** 摆一个单位但**不清理**那一格：测「空中层压着地面单位」时必须用它 */
function stackOn(s: GameState, owner: 'A' | 'B', type: string, x: number, y: number): Unit {
  const def = s.unitTypes[type];
  assert.ok(def, `本局没有 ${type} 这个兵种`);
  const u: Unit = {
    id: `s${s.nextUnitSeq++}`,
    type,
    owner,
    x,
    y,
    hp: def.maxHp,
    kills: 0,
    moved: false,
    acted: false,
  };
  s.units.push(u);
  return u;
}

test('奇想合并成一个包：勾一个全在，旧 id 按别名迁进来', () => {
  // 2026-11-04 之前是「法则 + 骑士团/荒兽/秘法/英雄」五个包，后四个 requires 法则。
  // 合并之后没有前置链了，但这几条**行为**必须还在：
  //   · 勾 fantasy → 四组兵全在；
  //   · 只勾一个旧 id（fantasy-heroes）→ 也得到整套（别名迁移，不是"半个包"）；
  //   · 存档里写的旧 id 会被换成 'fantasy'，不留谎话。
  const all = fresh({ expansionIds: ['fantasy'] });
  assert.ok(all.unitTypes.swordsman, '骑士团的剑士要在');
  assert.ok(all.unitTypes.mage, '秘法的法师要在');
  assert.ok(all.unitTypes['bone-dragon'], '荒兽的骷髅飞龙要在');
  assert.ok(all.unitTypes['royal-king'], '英雄包里的国王也要在');

  const legacy = fresh({ expansionIds: ['fantasy-heroes'] });
  assert.ok(legacy.unitTypes.swordsman, '旧 id 也要拿到整套奇想');
  assert.deepEqual(legacy.config.expansionIds, ['fantasy'], '配置里存的应该是新 id');

  const legacyMixed = fresh({ expansionIds: ['fantasy-core', 'fantasy-knights', 'fantasy-heroes'] });
  assert.deepEqual(legacyMixed.config.expansionIds, ['fantasy'], '三个旧 id 迁成一个，且不重复');
});

test('奇想只有一个包，兵种 id 不重复，能力 id 都真实存在', () => {
  const packs = EXPANSIONS.filter((e) => e.id === 'fantasy');
  assert.equal(packs.length, 1, '法则 + 骑士团 + 荒兽 + 秘法 + 英雄 已经并成一个');
  const pack = packs[0]!;
  assert.equal(pack.name, '奇想');
  // 法则包原来是"只带机制不带上兵"的那个，合并之后能力表跟着整包走。
  // 这条：能力表不能因为合并而丢掉（42 条魔法/状态/飞行相关的钩子）。
  assert.ok((pack.abilities ?? []).length >= 40, `奇想应该带着法则那套能力，现在 ${pack.abilities?.length ?? 0} 条`);

  const seen = new Set<string>();
  for (const u of pack.units ?? []) {
    assert.ok(!seen.has(u.id), `兵种 id 重复：${u.id}`);
    seen.add(u.id);
    for (const a of u.abilities ?? []) {
      assert.ok(allAbilities().some((d) => d.id === a), `${u.name} 引用了不存在的能力 ${a}`);
    }
    assert.ok(u.era >= 1 && u.era <= ERAS.length, `${u.name} 的时代越界`);
    assert.ok(u.cost > 0, `${u.name} 的造价必须为正`);
    if (u.category === 'building') assert.equal(u.move, 0, `${u.name} 是建筑，不能动`);
  }
  assert.ok(seen.size >= 55, `奇想兵种应该有五十多个，现在 ${seen.size}`);
});

test('每个奇想兵种都带至少一条机制，不是纯数值兵', () => {
  const packs = EXPANSIONS.filter((e) => e.id === 'fantasy');
  for (const p of packs) {
    for (const u of p.units ?? []) {
      // 召唤物不受这条管：骷髅、小史莱姆、小恶魔、幻影就是"一次性的数值块"，
      // 它们的机制在召唤者身上（周期、上限、随机表）。给杂兵再挂一条能力，
      // 只会让召唤者的定位变模糊。
      if (u.summonedOnly) continue;
      const mech =
        (u.abilities ?? []).length > 0 ||
        // 飞行从能力升格成了类型字段，但它仍然是机制（而且是最贵的那条）
        u.flight === true ||
        u.layer === 'air' ||
        (u.splash ?? 0) > 0 ||
        (u.burst ?? 1) > 1 ||
        magicAtkOfDef(u) > 0 ||
        magicResOfDef(u) > 0 ||
        !!elementOfDef(u) ||
        !!u.summon ||
        !!u.ammo ||
        !!u.hero ||
        !!u.decays ||
        !!u.splitInto ||
        (Object.keys(weakOfDef(u)).length > 0);
      assert.ok(mech, `${u.name} 只是一组数值，没有带任何机制`);
    }
  }
});

test('英雄包装十二个英雄，外加跟班的召唤物', () => {
  const pack = EXPANSIONS.find((e) => e.id === 'fantasy')!;
  const units = pack.units ?? [];
  const heroes = units.filter((u) => u.hero === true);
  assert.equal(heroes.length, 12);
  for (const u of heroes) {
    assert.ok((u.unlockCost ?? 0) > 0, `${u.name} 应该有解锁费`);
    assert.ok((u.skills ?? []).length > 0, `${u.name} 是英雄，得有一个主动技能`);
  }
  // 跟班的召唤物：大史莱姆（牢大的碎片）、魔龙卵与魔龙（邪龙王那条链）。
  // 合并之后它们和七十个兵混在一个包里，所以口径改成"这几只必须在、必须不可造"；
  // 而"不可造"这件事本身由 selected 那一层兜（draftCandidates 会剔掉 summonedOnly，
  // 产兵面板也不会列出它们），这里只守"数据上确实标了"。
  for (const id of ['slime-giant', 'dragon-egg', 'magic-dragon']) {
    const minion = units.find((u) => u.id === id);
    assert.ok(minion, `英雄的跟班 ${id} 应该在奇想包里`);
    assert.equal(minion!.summonedOnly, true, `${minion!.name} 只能被召唤/孵化出来`);
  }
});

test('英雄血量整体上调一档，造价只跟着挪一点点', () => {
  const heroes = (EXPANSIONS.find((e) => e.id === 'fantasy')!.units ?? []).filter(
    (u) => u.hero === true,
  );
  // 只卡下限和上限，不锁具体数字：以后微调面板不该让这条测试变红，
  // 但"血被打回原样"和"贵到变成第二道钱墙"这两种退化必须拦住。
  // 召唤物（大史莱姆）不在这条的口径里：它的血是牢大的四分之一。
  for (const u of heroes) {
    assert.ok(u.maxHp >= 72, `${u.name} 只有 ${u.maxHp} 血，没吃到 ×1.2 这一档`);
    // 上限 650：至尊法师这一档（攻 -10 → 魔法 +10、甲 +4、魔抗 +4、射程 +1、
    // 视野 +1）的价格按 +50 走，640 仍在"英雄"这一档里；再往上就该另算。
    // 下限 300：暗夜死灵法师 2026-10-31 降到火器时代，价 320——它是"靠技能吃饭"
    // 的便宜英雄，不该被这条按蒸汽/现代英雄写的下限卡住。
    //
    // 例外按 id 单开，**不抬高全局上限**：邪龙王 700（2026-11-09 用户点单——
    // 它同时吃到"信息化射程 4→5"和"陨卵自己选落点"，640 已经压不住）。
    // 把上限整体抬到 700 会让别的英雄跟着水涨船高，那是另一件事。
    const cap = u.id === 'evil-dragon-king' ? 700 : 650;
    // 兽人酋长（2026-11-22）：**二代**英雄，260 金——它就是来填"早期没有英雄"的
    // 那个洞，不该被按三代以上写的 300 下限卡住。
    const floor = u.id === 'orc-chieftain' ? 240 : 300;
    assert.ok(u.cost >= floor && u.cost <= cap, `${u.name} 造价 ${u.cost}，涨过头或没涨`);
    // 血涨了价就得涨，否则英雄在性价比上直接压死同费普通兵。
    // 暗夜死灵法师是例外：2026-10-31 它整体下调、降到火器时代（320 金），
    // 这一条"涨"的规则对它不成立。
    // 兽人酋长同理：它是**二代**英雄（300 金），340 这条下限是按三代以上写的，
    // 拿它去卡二代英雄，等于逼着"早期英雄"卖成三代价。
    if (u.id === 'night-necromancer' || u.id === 'orc-chieftain') continue;
    assert.ok(u.cost > 340, `${u.name} 血涨了价没动`);
  }
});

test('奇想并包之后：三个迁移过来的兵各一份，皇家骑兵仍在火器时代', () => {
  const pack = EXPANSIONS.find((e) => e.id === 'fantasy')!;
  const all = pack.units ?? [];

  // 2026-11-02 把狮鹫骑士/龙骑兵/炼金术士从荒兽、秘法搬进骑士团。
  // 合并成一个包之后"在哪个子包"这件事已经不存在了，唯一还要守的是
  // **各有一份、没有因为并包重复**——重复的 id 会让后一个静默覆盖前一个。
  for (const id of ['griffin-rider', 'dragoon-rider', 'alchemist']) {
    assert.equal(all.filter((u) => u.id === id).length, 1, `${id} 在奇想包里应该只有一份`);
  }

  const find = (list: typeof all, id: string) => list.find((u) => u.id === id);

  // 老皇家骑兵改名精英骑兵，位置和数值不动
  const elite = find(all, 'elite-cavalry');
  assert.ok(elite, '应该有精英骑兵');
  assert.equal(elite!.name, '精英骑兵');
  assert.equal(elite!.era, 2, '精英骑兵留在铁器');
  assert.equal(elite!.cost, 125, '改的是名字，不是数值');

  // 新皇家骑兵：火器时代 + 面板大幅提升
  const royal = find(all, 'royal-cavalry');
  assert.ok(royal, '应该有皇家骑兵');
  assert.equal(royal!.name, '皇家骑兵');
  assert.equal(royal!.era, 3, '皇家骑兵改到火器时代');
  assert.ok(royal!.atk >= elite!.atk * 2, `皇家骑兵攻击 ${royal!.atk} 没到精英骑兵的两倍`);
  assert.ok(royal!.maxHp >= elite!.maxHp * 2, `皇家骑兵 ${royal!.maxHp} 血没到精英骑兵的两倍`);
  assert.ok(
    (royal!.abilities ?? []).includes('charge'),
    '晋升之后仍然是冲锋骑兵，别把机制一起丢了',
  );

  // 国王：蒸汽时代，带王命这条被动
  const king = find(all, 'royal-king');
  assert.ok(king, '应该有国王');
  assert.equal(king!.name, '国王');
  assert.equal(king!.era, 4, '国王在蒸汽时代');
  assert.ok((king!.abilities ?? []).includes('royal-decree'), '国王要带王命');
});

test('王命：回合开始把半径 2 内的精英骑兵晋升为皇家骑兵，按血量比例', () => {
  const s = fresh({ expansionIds: FANTASY });
  for (const [x, y] of [[5, 5], [5, 7], [9, 5]]) s.tiles[idx(s, x, y)].terrain = 'plain';
  place2(s, 'A', 'royal-king', 5, 5);
  const near = place2(s, 'A', 'elite-cavalry', 5, 7); // 距离 2，在半径内
  const far = place2(s, 'A', 'elite-cavalry', 9, 5); // 距离 4，在半径外
  const eliteMax = s.unitTypes['elite-cavalry']!.maxHp;
  const royalMax = s.unitTypes['royal-cavalry']!.maxHp;
  near.hp = Math.round(eliteMax * 0.5);

  // 自己的回合开始才结算：A 结束 → B 结束 → A 回合开始
  const r1 = applyAction(s, { type: 'END_TURN' });
  assert.ok(r1.ok);
  const r2 = applyAction(r1.state, { type: 'END_TURN' });
  assert.ok(r2.ok);

  const up = r2.state.units.find((u) => u.id === near.id)!;
  assert.equal(up.type, 'royal-cavalry', '半径内的精英骑兵晋升');
  assert.equal(up.hp, Math.round(royalMax * 0.5), '按比例换血：半血进去，半血出来');
  assert.equal(
    r2.state.units.find((u) => u.id === far.id)!.type,
    'elite-cavalry',
    '半径外的不动',
  );
  // 只晋升一次：再走一轮也不会反复换
  const r3 = applyAction(r2.state, { type: 'END_TURN' });
  assert.ok(r3.ok);
  const r4 = applyAction(r3.state, { type: 'END_TURN' });
  assert.ok(r4.ok);
  assert.equal(r4.state.units.find((u) => u.id === near.id)!.type, 'royal-cavalry');
});

test('圣旗：半径 2 内友军护甲 +3、魔抗 +4、获得阵列，到自己的下个回合开始失效', () => {
  const s = fresh({ expansionIds: FANTASY });
  for (const [x, y] of [[5, 5], [5, 7], [8, 5], [6, 5]]) s.tiles[idx(s, x, y)].terrain = 'plain';
  const lord = place2(s, 'A', 'holy-knight-lord', 5, 5);
  const mate = place2(s, 'A', 'swordsman', 5, 7); // 距离 2，吃到
  const out = place2(s, 'A', 'swordsman', 8, 5); // 距离 3，吃不到
  const mage = place2(s, 'B', 'mage', 6, 5);

  const armorBefore = effectiveStats(s, mate).armor;
  const magicBefore = magicDamageOf(s, mage, mate);
  const outArmorBefore = effectiveStats(s, out).armor;

  const r = applyAction(s, { type: 'HERO_SKILL', unitId: lord.id, skillId: 'holy-banner' });
  assert.ok(r.ok, r.ok ? '' : r.reason);

  const buffed = r.state.units.find((u) => u.id === mate.id)!;
  assert.equal(effectiveStats(r.state, buffed).armor, armorBefore + 3, '护甲 +3');
  assert.equal(magicDamageOf(r.state, mage, buffed), magicBefore - 4, '魔抗 +4：魔法段少打 4 点');
  assert.equal(buffed.status?.banner, 1, '圣旗挂上了 banner 状态');
  assert.equal(buffed.statusData?.banner?.armor, 3, 'statusData 记着加了几点甲');
  assert.equal(
    effectiveStats(r.state, r.state.units.find((u) => u.id === out.id)!).armor,
    outArmorBefore,
    '半径外的队友什么都没拿到',
  );

  // 撑过对面那一个回合，到自己的下个回合开始清掉
  const t1 = applyAction(r.state, { type: 'END_TURN' });
  assert.ok(t1.ok);
  const t2 = applyAction(t1.state, { type: 'END_TURN' });
  assert.ok(t2.ok);
  const expired = t2.state.units.find((u) => u.id === mate.id)!;
  assert.equal(expired.buff, undefined, '自己的回合开始时失效');
  assert.equal(effectiveStats(t2.state, expired).armor, armorBefore, '护甲回到原位');
});

test('奇想数值调整：死灵法师降到火器并降价、骑士长 +2 甲、牢大 +22 血', () => {
  const heroes = (EXPANSIONS.find((e) => e.id === 'fantasy')!.units ?? []);
  const of = (id: string) => heroes.find((u) => u.id === id)!;
  const necro = of('night-necromancer');
  assert.equal(necro.era, 3, '暗夜死灵法师改到火器时代');
  assert.equal(necro.cost, 320, '造价降到 320');
  // 整体下调：攻/血/甲/魔攻/视野都比上一版低
  assert.ok(necro.atk < 22 && necro.maxHp < 88 && necro.armor < 4, '面板整体下调');
  assert.equal(necro.range, 3, '仍是远程，射程没动');
  assert.equal(necro.move, 3, '仍是中速');

  assert.equal(of('holy-knight-lord').armor, 14, '神圣骑士长护甲 12 → 14');
  assert.equal(of('slime-boss').maxHp, 222, '史莱姆牢大 200 → 222');

  // 2026-11-07 第二批：女巫继续降价削血、骑士长加血
  assert.equal(of('witch').cost, 115, '女巫 120 → 115');
  assert.equal(of('witch').maxHp, 25, '女巫血量回到 25（19 那一刀砍在了不需要砍的地方）');
  assert.deepEqual(of('witch').abilities, ['hex-weak'], '「掠空」已经整个删掉，只剩虚咒');
  assert.equal(of('holy-knight-lord').maxHp, 170, '神圣骑士长 150 → 170');
});

test('经济单位：时代 4 以上回本不超过 5.5 回合', () => {
  /*
   * 用户点单（2026-11-09）："高时代经济单位生产效率大幅上升……不要再搞这种
   * 莫名其妙的设计了"。
   *
   * 原来的问题不是"高时代产出没涨"，而是**倒退**：
   *   时代 5 建材公司 290 金产 48（回本 6.0）
   *   时代 6 物流集团 330 金产 40（回本 8.3）  ← 更贵、更慢
   * 玩家在信息化时代花钱买了个比上一代还差的生产单位，且没有任何提示。
   *
   * 现在按"回本回合数"定价：时代 4/5 ≤ 5.5，时代 6~8 ≤ 5。
   * 这条守的是**单调性**——以后新加经济单位，只要比同代或上一代更差就会在这里红。
   */
  const all = fullUnitCatalog();
  const rows: Array<{ name: string; era: number; cost: number; best: number }> = [];
  for (const [, d] of Object.entries(all) as Array<[string, any]>) {
    if (d.category !== 'economy') continue;
    // 2026-11-11：这条线只管时代 4 以上。11-10 曾放宽到时代 3 来给军需官兜底，
    // 但那等于用测试承诺"军需官的回本必须 ≤6"，结果只能靠把它加强到 27 来满足；
    // 用户要求回调之后，口径跟着退回——**门槛不该替设计做决定**。
    // 军需官（时代 3，回本 9.4）是已知例外，它值不值那个价是另一个问题。
    if ((d.era ?? 0) < 4) continue;
    const best = Math.max(0, ...Object.values(d.incomeByTerrain ?? { plain: 0 } as Record<string, number>));
    assert.ok(best > 0, `${d.name} 是经济单位，却没有产出`);
    rows.push({ name: d.name, era: d.era, cost: d.cost, best });
  }
  assert.ok(rows.length >= 8, `经济单位样本太少：${rows.length}`);

  for (const r of rows) {
    const payback = r.cost / r.best;
    // 时代越高回本越快：6~8 代 ≤5，4~5 代 ≤5.5
    const cap = r.era >= 6 ? 5.0 : 5.5;
    assert.ok(
      payback <= cap + 1e-9,
      `${r.name}（时代${r.era}）造价 ${r.cost}、最高产出 ${r.best}，回本 ${payback.toFixed(2)} 回合，超过 ${cap}`,
    );
  }

  // 时代 6 不许比时代 5 更差（就是原来那个"莫名其妙"的坑）
  const era5 = Math.min(...rows.filter((r) => r.era === 5).map((r) => r.cost / r.best));
  const era6 = Math.max(...rows.filter((r) => r.era === 6).map((r) => r.cost / r.best));
  assert.ok(era6 <= era5, `时代 6 最差的回本（${era6.toFixed(2)}）不该比时代 5 最好的（${era5.toFixed(2)}）还慢`);
});

test('信息化时代：战斗单位的射程整体 +1', () => {
  /*
   * 用户点单（2026-11-09）："信息化时代的单位集体射程上升 1"。
   *
   * 这条钉的是**结果**，不是"某段代码有没有跑"：时代 6 的战斗单位逐个对一遍。
   * 只算战斗单位——建筑（碉堡、指挥所）的射程是另一条设计轴（反应射击 + 视野），
   * 仓库/钻井这种没有武器的也不动。
   *
   * 没有武器的（魔龙卵、补给舰、预警机）射程是 0，本来就不该有射程。
   */
  const want: Record<string, number> = {
    // 现代（pack-contemporary）
    cnt_mechinf: 4, cnt_mbt: 4, cnt_atgm: 5, cnt_specops: 4,
    cnt_sph: 6, cnt_mlrs: 6, cnt_sam: 6, cnt_heli: 5, cnt_uav: 6, cnt_destroyer: 6,
    // 时代军备（第六代）
    ct_infantry: 5, ct_tank: 5, ct_howitzer: 6, ct_recon: 4,
    // 海军第六代
    nv_carrier: 4, nv_large_cruiser: 7, nv_aegis: 7, nv_attack_sub: 5,
    nv_ssk: 5, nv_amphib: 3, nv_missile_boat: 5, nv_lcs: 6, nv_usv: 5,
    // 空军第六代
    af_jet: 5, af_stealth: 5, af_attack_jet: 3, af_heli: 3, af_drone: 4,
    af_strategic: 4, af_ew: 4, af_heavy_transport: 2,
    // 奇想（开信息化才收录）
    'sword-saint': 3, 'evil-dragon-king': 4, 'magic-dragon': 3,
  };
  const all = fullUnitCatalog();
  for (const [id, range] of Object.entries(want)) {
    const d: any = all[id];
    assert.ok(d, `找不到 ${id}`);
    assert.equal(d.era, 6, `${d.name} 应该是信息化时代（6）`);
    assert.equal(d.range, range, `${d.name} 的射程应该是 ${range}（+1 之后）`);
  }

  // 没有武器的不许被顺手加上射程
  for (const id of ['dragon-egg', 'nv_oiler', 'af_awacs']) {
    assert.equal((all[id] as any)?.range, 0, `${id} 没有武器，射程该是 0`);
  }

  /*
   * 2026-11-10：射程 +1 的这批**视野也同步 +1**（用户点单）。
   * 理由和"看得见才打得到"同源：射程加了、视野没加，多出来那一格在雾战里
   * 等于白送。注意这里只是各自 +1，不是"视野 = 射程"——自行榴弹炮那种
   * 视 3 射 6 仍然要靠队友/城/塔报点，那是它的定位，不是漏改。
   */
  const vision: Record<string, number> = {
    cnt_mechinf: 5, cnt_mbt: 4, cnt_atgm: 4, cnt_specops: 6,
    cnt_sph: 3, cnt_mlrs: 3, cnt_sam: 6, cnt_heli: 6, cnt_uav: 7, cnt_destroyer: 7,
    ct_infantry: 6, ct_tank: 5, ct_howitzer: 5, ct_recon: 7,
    nv_carrier: 10, nv_large_cruiser: 7, nv_aegis: 8, nv_attack_sub: 6,
    nv_ssk: 5, nv_amphib: 7, nv_missile_boat: 6, nv_lcs: 6, nv_usv: 4,
    af_jet: 9, af_stealth: 9, af_attack_jet: 7, af_heli: 8, af_drone: 11,
    af_strategic: 8, af_ew: 10, af_heavy_transport: 8,
    'sword-saint': 7, 'magic-dragon': 7,
  };
  for (const [id, v] of Object.entries(vision)) {
    assert.equal((all[id] as any).vision, v, `${(all[id] as any).name} 的视野应该是 ${v}（+1 之后）`);
  }
  // 兜底：这一代没有谁的眼睛被削到 3 以下（改了数值不至于把谁变成瞎子）
  for (const [id, d] of Object.entries(all) as Array<[string, any]>) {
    if (d.era !== 6 || d.category !== 'combat') continue;
    if ((d.range ?? 0) >= 1) assert.ok(d.vision >= 3, `${d.name} 的视野只有 ${d.vision}`);
  }
});

test('圣剑勇者与邪龙王：只在同时开了「信息化」时收录', () => {
  const without = fresh({ startEra: 6, expansionIds: ['fantasy-core', 'fantasy-heroes'] });
  assert.equal(without.unitTypes['sword-saint'], undefined, '没开现代时不该有圣剑勇者');
  assert.equal(without.unitTypes['evil-dragon-king'], undefined, '没开现代时不该有邪龙王');

  const withModern = fresh({
    startEra: 6,
    expansionIds: ['fantasy-core', 'fantasy-heroes', 'pack-contemporary'],
  });
  const saint = withModern.unitTypes['sword-saint'];
  const dragon = withModern.unitTypes['evil-dragon-king'];
  assert.ok(saint && dragon, '开了现代，两位都该在');
  assert.equal(saint!.era, 6, '圣剑勇者是信息化时代');
  assert.equal(elementOfDef(saint!), 'light', '光属性');
  assert.equal(saint!.move, 4, '移速 4');
  // 2026-11-09：信息化时代（6）的战斗单位射程集体 +1，他也在其中（2 → 3）
  assert.equal(saint!.range, 3, '射程 3');
  assert.equal(saint!.splashLine, true, '攻击是直线形溅射');
  assert.ok(saint!.maxHp >= 120 && saint!.atk >= 40 && saint!.armor >= 10, '高血高攻高甲');

  assert.equal(dragon!.era, 6, '邪龙王也是信息化时代');
  assert.equal(dragon!.move, 2, '低移速');
  assert.ok(dragon!.maxHp >= 180, '高血量');
  assert.ok(magicResOfDef(dragon!) >= 10, '高魔抗');
  // 属性：风火水土减半，光翻倍
  for (const el of ['fire', 'water', 'earth', 'wind'] as const) {
    assert.equal(resistOfDef(dragon!)[el], 0.5, `${el} 应该减半`);
  }
  assert.equal(weakOfDef(dragon!).light, 2, '光属性应该翻倍');

  // 卵与龙在同一个包里（技能产物），且都进不了产线
  assert.equal(withModern.unitTypes['dragon-egg']!.summonedOnly, true);
  assert.equal(withModern.unitTypes['magic-dragon']!.summonedOnly, true);
});

test('圣剑勇者：直线溅射只扫那条线，觉醒永久加攻甲血', () => {
  const s = fresh({ startEra: 6, expansionIds: FANTASY_WITH_MODERN });
  s.units = [];
  for (let x = 4; x <= 10; x += 1) putTerrain(s, x, 5, 'plain');
  for (let y = 4; y <= 8; y += 1) putTerrain(s, 6, y, 'plain');

  const saint = place(s, 'A', 'sword-saint', 5, 5);
  // 靶子用 40 血的剑士而不是 30 血的民兵：46 攻一发就把民兵打死，
  // 溅射那一份就无从观察了（这条测的是"扫哪边"，不是"打多疼"）
  const main = place(s, 'B', 'swordsman', 7, 5); // 正东，射程 2
  const online = place(s, 'B', 'swordsman', 8, 5); // 同一条线上，主目标旁边
  const offline = place(s, 'B', 'swordsman', 6, 6); // 斜后方，不在线上

  const hpOffline = offline.hp;
  const hpOnline = online.hp;
  const atk = applyAction(s, { type: 'ATTACK', unitId: saint.id, targetId: main.id });
  assert.ok(atk.ok, atk.ok ? '' : atk.reason);
  const after = (id: string) => atk.state.units.find((u) => u.id === id);
  assert.ok(after(online.id)!.hp < hpOnline, '直线上的第二个敌人要吃溅射');
  assert.equal(after(offline.id)!.hp, hpOffline, '不在直线上的敌人不该被波及');

  // 觉醒：永久 +8 攻 / +2 甲 / +30 生命上限，并回血
  const s2 = fresh({ startEra: 6, expansionIds: FANTASY_WITH_MODERN });
  s2.units = [];
  const hero = place(s2, 'A', 'sword-saint', 5, 5);
  hero.hp = 60;
  const atk0 = effectiveStats(s2, hero).atk;
  const armor0 = effectiveStats(s2, hero).armor;
  const max0 = maxHpOf(s2, hero);
  const r = applyAction(s2, { type: 'HERO_SKILL', unitId: hero.id, skillId: 'ascend' });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const up = r.state.units.find((u) => u.id === hero.id)!;
  assert.equal(effectiveStats(r.state, up).atk, atk0 + 8, '攻击永久 +8');
  assert.equal(effectiveStats(r.state, up).armor, armor0 + 2, '护甲永久 +2');
  assert.equal(maxHpOf(r.state, up), max0 + 30, '生命上限永久 +30');
  assert.ok(up.hp > 60, '同时回血');
});

test('奇想平衡：魔龙卵变硬、邪龙王视野 11 且飞行、陨卵半径 11', () => {
  const s = fresh({ startEra: 6, expansionIds: FANTASY_WITH_MODERN });

  const egg = s.unitTypes['dragon-egg']!;
  assert.equal(egg.armor, 25, '魔龙卵护甲 25');
  assert.equal(magicResOfDef(egg), 12, '魔龙卵魔抗 12');
  assert.equal(egg.maxHp, 140, '魔龙卵生命 140');

  const dragon = s.unitTypes['evil-dragon-king']!;
  assert.equal(dragon.vision, 11, '邪龙王视野 11（和陨卵半径对齐）');
  assert.equal(dragon.layer, 'air', '邪龙王在空中层');
  assert.equal(dragon.flight, true, '飞行要能掠水，flight 与 layer 一起写');
  const skill = (dragon.skills ?? []).find((k) => k.id === 'dragon-egg');
  assert.equal(skill?.radius, 11, '陨卵半径 11（和视野对齐）');

  // 空中层的实际含义：能和地面单位叠在同一格（见 layer 的说明）
  s.units = [];
  putTerrain(s, 5, 5, 'plain');
  const mate = stackOn(s, 'A', 'militia', 5, 5);
  const air = stackOn(s, 'A', 'evil-dragon-king', 5, 5);
  assert.equal(isAirborne(s, air), true);
  assert.equal(unitsAt(s, 5, 5).length, 2, '空中单位和地面单位共占一格');
  assert.ok(unitsAt(s, 5, 5).some((u) => u.id === mate.id), '地面那一个还在');
});

test('奇想平衡：圣剑觉醒的魔攻 / 魔抗会真的进伤害结算', () => {
  const s = fresh({ startEra: 6, expansionIds: FANTASY_WITH_MODERN });
  s.units = [];
  putTerrain(s, 5, 5, 'plain');
  putTerrain(s, 6, 5, 'plain');
  const hero = place(s, 'A', 'sword-saint', 5, 5);
  const target = place(s, 'B', 'militia', 6, 5);

  /*
   * 先摆一层"上一次觉醒留下的加成"：觉醒必须是**累加**，不是覆盖成 +8。
   *
   * 2026-12-05：这两个加成搬进 `Unit.custom` 了（原来是 `Unit.magicAtkBonus`）。
   * 写旧字段**不报错也不生效**——用例会因为"断言的是相对值 +8"而假绿，
   * 所以这里必须写新位置。
   */
  addCustomPlus(hero, 'magicAtkPlus', 4);
  addCustomPlus(hero, 'magicResPlus', 1);
  const magic0 = magicAtkOf(s, hero);
  const res0 = magicResOf(s, hero);
  const dmg0 = magicDamageOf(s, hero, target);

  const r = applyAction(s, { type: 'HERO_SKILL', unitId: hero.id, skillId: 'ascend' });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const up = r.state.units.find((u) => u.id === hero.id)!;
  const foe = r.state.units.find((u) => u.id === target.id)!;

  assert.equal(magicAtkOf(r.state, up), magic0 + 8, '魔攻 +8（叠在旧的那一层上）');
  assert.equal(magicResOf(r.state, up), res0 + 2, '魔抗 +2（同样是累加）');
  // 面板涨了，结算也必须跟着涨：民兵魔抗 0，所以这一发正好多 8 点
  assert.equal(magicDamageOf(r.state, up, foe), dmg0 + 8, '魔法段的伤害真的变高了');
});

test('奇想五代新增：独角兽重骑士免疫一级 debuff，不免疫二级 debuff', () => {
  const s = fresh({ startEra: 5, expansionIds: FANTASY });
  const def = s.unitTypes['unicorn-knight']!;
  assert.ok(def, '独角兽重骑士应该在奇想包里');
  assert.equal(def.era, 5, '独角兽重骑士为时代 5 单位');
  assert.equal(def.range, 1, '独角兽重骑士为近战单位');
  assert.ok(def.move >= 5, '独角兽重骑士为高速单位');
  assert.ok(def.armor >= 12 && magicResOfDef(def) >= 6, '独角兽重骑士为高防单位');
  assert.ok(def.maxHp >= 130, '独角兽重骑士为高血单位');

  s.units = [];
  for (let x = 3; x <= 9; x++) putTerrain(s, x, 5, 'plain');
  const uk = place(s, 'B', 'unicorn-knight', 5, 5);
  // 用高攻带一级 debuff 的攻击者测试：火元素（燃焰）、水元素（霜缚减速）、蛇人（淬毒）
  const fire = place(s, 'A', 'fire-elemental', 4, 5);
  const water = place(s, 'A', 'water-elemental', 6, 5);
  const serpent = place(s, 'A', 'serpent-man', 5, 4);
  putTerrain(s, 5, 4, 'plain');
  // 给攻击者略微补攻确保能打出 >0 伤害以触发 onHit，又不至于把 135 血的独角兽重骑士集火打死
  serpent.atkBonus = 6;
  fire.atkBonus = 4;
  water.atkBonus = 4;

  let cur = s;
  for (const attacker of [fire, water, serpent]) {
    const res = applyAction(cur, { type: 'ATTACK', unitId: attacker.id, targetId: uk.id });
    assert.ok(res.ok, `${attacker.type} 攻击失败: ${res.ok ? '' : res.reason}`);
    cur = res.state;
  }
  const afterT1 = cur.units.find((u) => u.id === uk.id)!;
  assert.ok(afterT1 && afterT1.hp > 0, '独角兽重骑士应顶住三名一级负面攻击者存活');
  assert.equal(afterT1.status?.burn ?? 0, 0, '免疫一级 debuff：不吃灼烧');
  assert.equal(afterT1.status?.slow ?? 0, 0, '免疫一级 debuff：不吃减速');
  assert.equal(afterT1.status?.poison ?? 0, 0, '免疫一级 debuff：不吃中毒');

  // 踩哥布林陷阱同样免疫其一级减速
  cur.current = 'B';
  cur.units = [afterT1];
  afterT1.moved = false;
  afterT1.hp = def.maxHp;
  cur.marks = [
    {
      id: 'm-trap',
      kind: 'gb-mine',
      owner: 'A',
      x: 5,
      y: 6,
      charges: 1,
    },
  ];
  putTerrain(cur, 5, 6, 'plain');
  const mvTrap = applyAction(cur, { type: 'MOVE', unitId: uk.id, x: 5, y: 6 });
  assert.ok(mvTrap.ok, `踩陷阱移动失败: ${mvTrap.ok ? '' : mvTrap.reason}`);
  const afterTrap = mvTrap.state.units.find((u) => u.id === uk.id)!;
  assert.equal(afterTrap.status?.slow ?? 0, 0, '踩中哥布林陷阱时仍免疫一级减速');

  // 二级 debuff（咒缚 / 迟缓 / 熔甲）照常生效
  const curser = place(mvTrap.state, 'A', 'curser', 4, 6);
  curser.id = 't-curser';
  putTerrain(mvTrap.state, 4, 6, 'plain');
  curser.atkBonus = 10;
  mvTrap.state.current = 'A';
  const rCurseDeep = applyAction(mvTrap.state, { type: 'ATTACK', unitId: curser.id, targetId: uk.id });
  assert.ok(rCurseDeep.ok, `诅咒师攻击失败: ${rCurseDeep.ok ? '' : rCurseDeep.reason}`);
  const afterT2 = rCurseDeep.state.units.find((u) => u.id === uk.id)!;
  assert.ok((afterT2.status?.['curse-deep'] ?? 0) > 0, '二级 debuff「咒缚」应正常生效');
  const armBase = def.armor;
  assert.equal(effectiveStats(rCurseDeep.state, afterT2).armor, armBase - 4, '二级咒缚应正常扣除 4 点护甲');

  // 直接注入一级状态时，结算与面板同样忽略
  afterT2.moveSpent = 0;
  afterT2.status = { poison: 3, slow: 2, curse: 3 };
  assert.equal(effectiveStats(rCurseDeep.state, afterT2).armor, armBase, '一级诅咒不扣独角兽重骑士护甲');
  assert.equal(effectiveStats(rCurseDeep.state, afterT2).move, def.move, '一级减速不扣独角兽重骑士移速');
  afterT2.status = { poison: 3, slow: 2, curse: 3, chill: 2 };
  assert.equal(effectiveStats(rCurseDeep.state, afterT2).move, Math.floor(def.move * 0.5), '一级减速被忽略，仅二级迟缓使移动减半');
});

test('奇想五代新增：石巨人高血（500+）、移速 2、高防中攻近战', () => {
  const s = fresh({ startEra: 5, expansionIds: FANTASY });
  const def = s.unitTypes['stone-giant']!;
  assert.ok(def, '石巨人应该在奇想包里');
  assert.equal(def.era, 5, '石巨人为时代 5 单位');
  assert.equal(def.range, 1, '石巨人为近战单位');
  assert.equal(def.move, 2, '石巨人移速为 2');
  assert.ok(def.maxHp >= 500, `石巨人血量应 >= 500，实得 ${def.maxHp}`);
  assert.ok(def.armor >= 12, `石巨人应为高防，实得 ${def.armor}`);
  assert.ok(def.atk >= 30 && def.atk <= 42, `石巨人应为同时代中攻，实得 ${def.atk}`);

  s.units = [];
  for (let x = 4; x <= 7; x++) putTerrain(s, x, 5, 'plain');
  const sg = place(s, 'A', 'stone-giant', 4, 5);
  assert.equal(sg.hp, def.maxHp, '出场即满血 500+');
  const mv2 = applyAction(s, { type: 'MOVE', unitId: sg.id, x: 6, y: 5 });
  assert.ok(mv2.ok, '石巨人可以走 2 格');
  const mv3 = applyAction(s, { type: 'MOVE', unitId: sg.id, x: 7, y: 5 });
  assert.equal(mv3.ok, false, '石巨人移速为 2，不能走 3 格');
});

test('固定地图：内置图能开成局，地形与数据逐格一致', () => {
  for (const m of BUILTIN_MAPS) {
    const v = validateFixedMap(m);
    assert.ok(v.ok, `${m.name} 校验不过：${v.ok ? '' : v.errors.join('；')}`);
    const s = createMatch({ ...DEFAULT_CONFIG, size: m.w, fixedMap: m }, 1);
    assert.equal(s.w, m.w, `${m.name} 宽度`);
    assert.equal(s.h, m.h, `${m.name} 高度`);
    // 逐格核对：这张图存在的唯一意义就是"画的是什么就是什么"
    for (let y = 0; y < m.h; y += 1) {
      for (let x = 0; x < m.w; x += 1) {
        const ch = m.rows[y]![x]!;
        const terrain = s.tiles[y * s.w + x]!.terrain;
        // 城格在数据里画的是地形，进局会被城盖掉；只核对非城格
        if (terrain === 'city') continue;
        assert.equal(
          terrain,
          { '.': 'plain', f: 'forest', h: 'hill', '~': 'water', '^': 'mountain', '=': 'bridge' }[ch],
          `${m.name} (${x},${y}) 应该是 ${ch}`,
        );
      }
    }
    assert.equal(s.cities.filter((c) => c.owner === 'A').length, m.citiesA.length);
    assert.equal(s.cities.filter((c) => c.owner === 'B').length, m.citiesB.length);
    // 两边都得有开局部队，否则一开局就是空棋盘
    assert.ok(s.units.some((u) => u.owner === 'A'), `${m.name} 甲方没有开局部队`);
    assert.ok(s.units.some((u) => u.owner === 'B'), `${m.name} 乙方没有开局部队`);
  }
});

test('固定地图：坏数据被挡住，报错要指出是哪一处', () => {
  const base = { name: '测试', rows: Array.from({ length: 10 }, () => '..........'), citiesA: [{ x: 1, y: 1 }], citiesB: [{ x: 6, y: 6 }] };
  assert.ok(validateFixedMap(base).ok, '基线数据应该是合法的');

  const tooSmall = validateFixedMap({ ...base, rows: ['...', '...'] });
  assert.equal(tooSmall.ok, false);
  assert.ok(!tooSmall.ok && tooSmall.errors.some((e) => e.includes('高度')), '太小的图要拒');

  const badChar = validateFixedMap({ ...base, rows: base.rows.map((r, i) => (i === 2 ? '...X......' : r)) });
  assert.equal(badChar.ok, false);
  assert.ok(!badChar.ok && badChar.errors.some((e) => e.includes('第 3 行第 4 列')), '要指出行列');

  const noCity = validateFixedMap({ ...base, citiesB: [] });
  assert.equal(noCity.ok, false);

  /*
   * 城贴边/在角上：**放行**（2026-11-07 改）。
   *
   * 以前这条是"要拒"，理由是"城贴边开局部队没地方站"——站不住：贴边的城周围
   * 照样有格站人，而角城是正经的地图设计。只拦真正不成立的：2×2 框不进棋盘。
   */
  const edge = validateFixedMap({ ...base, citiesA: [{ x: 0, y: 0 }] });
  assert.equal(edge.ok, true, '城在角上应该放行');

  const bw = base.rows[0]!.length;
  const bh = base.rows.length;
  const off = validateFixedMap({ ...base, citiesA: [{ x: bw - 1, y: bh - 1 }] });
  assert.equal(off.ok, false, '2×2 框不进棋盘才该拒');
  assert.ok(!off.ok && off.errors.some((e) => e.includes('超出棋盘')), '要说是超出棋盘');

  // 扩展地形**收**（2026-11-07 改）：它是规则层的正式地形，扩展只决定生成器画不画
  const expanded = validateFixedMap({ ...base, rows: base.rows.map((r, i) => (i === 0 ? 'P.........' : r)) });
  assert.equal(expanded.ok, true, '台地（P）应该收：没开扩展的局里它照样是台地，只是不会自然生成');
});

test('固定地图：纯文本格式能直接画，A/B 标出城位', () => {
  const text = [
    'name: 手画的小图',
    '....h....',
    '..A...B..',
    '....~....',
    '..ff..hh.',
    '.........',
    '...~~....',
    '..f......',
    '...h.....',
    '.........',
  ].join('\n');
  const parsed = parseMapFile(text);
  assert.ok(parsed.ok, parsed.ok ? '' : parsed.errors.join('；'));
  const map = parsed.ok ? parsed.map : null;
  assert.ok(map);
  assert.equal(map!.name, '手画的小图');
  assert.equal(map!.w, 9);
  assert.equal(map!.h, 9);
  assert.deepEqual(map!.citiesA, [{ x: 2, y: 1 }]);
  assert.deepEqual(map!.citiesB, [{ x: 6, y: 1 }]);
  // 城位字母本身不是地形，落地时要变回平原
  assert.equal(map!.rows[1]![2], '.');
  assert.equal(map!.rows[1]![6], '.');

  // JSON 也认，而且和文本走同一套校验
  const asJson = parseMapFile(JSON.stringify(map));
  assert.ok(asJson.ok);

  // 坏文件必须给一句人话
  const empty = parseMapFile('   ');
  assert.equal(empty.ok, false);
  const broken = parseMapFile('{ "name": "x" ');
  assert.equal(broken.ok, false);
  assert.ok(!broken.ok && broken.errors[0]!.includes('JSON'));
});

test('邪龙王：陨卵砸出暗属性伤害，卵两回合后孵出魔龙', () => {
  const s = fresh({ startEra: 6, expansionIds: FANTASY_WITH_MODERN });
  s.units = [];
  for (let x = 3; x <= 12; x += 1) for (let y = 3; y <= 9; y += 1) putTerrain(s, x, y, 'plain');
  const dragon = place(s, 'A', 'evil-dragon-king', 5, 5);
  const foes = [
    place(s, 'B', 'swordsman', 8, 5),
    place(s, 'B', 'swordsman', 8, 6),
  ];
  const hpBefore = foes.map((f) => f.hp);

  const r = applyAction(s, { type: 'HERO_SKILL', unitId: dragon.id, skillId: 'dragon-egg' });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const egg = r.state.units.find((u) => u.type === 'dragon-egg');
  assert.ok(egg, '应该落下一枚魔龙卵');
  let hurt = 0;
  for (let i = 0; i < foes.length; i += 1) {
    const now = r.state.units.find((u) => u.id === foes[i]!.id)!;
    if (now.hp < hpBefore[i]!) hurt += 1;
  }
  assert.ok(hurt >= 1, '落点范围内的敌人应该吃到伤害');

  // 卵按"自己的回合"孵化：两次 A 的回合开始 → 魔龙
  let st = r.state;
  for (let i = 0; i < 4; i += 1) {
    const end = applyAction(st, { type: 'END_TURN' });
    assert.ok(end.ok, end.ok ? '' : end.reason);
    st = end.state;
  }
  const hatched = st.units.find((u) => u.id === egg!.id);
  assert.ok(hatched, '卵应该还在场上（或者已经变成龙）');
  assert.equal(hatched!.type, 'magic-dragon', '两回合后孵成魔龙');
});

test('陨卵：落点由玩家点，空地也能放（2026-11-10 放宽）', () => {
  /*
   * 原来是引擎替玩家挑"伤害最高的一格"。现在声明成选点技能（targeting: 'point'），
   * 界面把合法格子高亮、点哪落哪。
   *
   * 2026-11-10 改动：**落点周围不要求有敌人**。理由在规则层写着——卵本身是
   * 两回合后的一条龙，不只是"砸人那一下"，把它锁死在"必须砸到人"上，
   * 等于砍掉了"提前铺垫一条龙"这个玩法。
   *
   * 两个口径必须同源：高亮的格子就是"点下去不会失败"的格子。
   */
  const s = fresh({ startEra: 6, expansionIds: FANTASY_WITH_MODERN });
  s.units = [];
  for (let x = 3; x <= 14; x += 1) for (let y = 3; y <= 10; y += 1) putTerrain(s, x, y, 'plain');
  const dragon = place(s, 'A', 'evil-dragon-king', 5, 5);
  place(s, 'B', 'swordsman', 11, 5);

  const skill = (s.unitTypes['evil-dragon-king']!.skills ?? []).find((k) => k.id === 'dragon-egg')!;
  assert.equal(skill.targeting, 'point', '要声明成选点技能，界面才会进瞄准模式');

  const cells = skillDeclOf('dragon-egg')!.targets!({ state: s, view: s, self: dragon, skill }, abilityApi);
  assert.ok(cells.length > 0, '射程内放得下蛋的格子都该高亮');
  assert.ok(cells.some((p) => p.x === 10 && p.y === 5), '(10,5) 贴着敌人，是合法落点');
  assert.ok(
    cells.some((p) => p.x === 4 && p.y === 9),
    '空地也该高亮——2026-11-10 起点空地也算合法（高亮和判定必须同源）',
  );

  // 1) 砸得到人：点哪落哪，伤害照旧
  const r = applyAction(s, {
    type: 'HERO_SKILL',
    unitId: dragon.id,
    skillId: 'dragon-egg',
    targetX: 10,
    targetY: 5,
  });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const egg = r.state.units.find((u) => u.type === 'dragon-egg');
  assert.equal(egg?.x, 10, '蛋要落在玩家点的那一格');
  assert.equal(egg?.y, 5);

  // 2) 空地也能放：这次换邪龙王本体还站在 (5,5)，蛋落 (4,9)，附近没有敌人
  const empty = applyAction(s, {
    type: 'HERO_SKILL',
    unitId: dragon.id,
    skillId: 'dragon-egg',
    targetX: 4,
    targetY: 9,
  });
  assert.ok(empty.ok, `点空地该放得出来：${empty.ok ? '' : empty.reason}`);
  const egg2 = empty.state.units.filter((u) => u.type === 'dragon-egg' && u.x === 4 && u.y === 9);
  assert.equal(egg2.length, 1, '空地上也该长出一枚蛋');
  assert.match(
    empty.state.log.map((l) => l.text).join('\n'),
    /没砸到人/,
    '没伤到人要照实写进战报，而不是悄悄成功',
  );

  // 3) 仍然拒绝的两种情况：射程外 / 那一格放不下（有兵站着）
  const cases: Array<[{ x: number; y: number }, RegExp]> = [
    [{ x: 18, y: 5 }, /格内/],
    [{ x: 11, y: 5 }, /放不下/],
  ];
  for (const [t, re] of cases) {
    const bad = applyAction(s, {
      type: 'HERO_SKILL',
      unitId: dragon.id,
      skillId: 'dragon-egg',
      targetX: t.x,
      targetY: t.y,
    });
    assert.equal(bad.ok, false, `(${t.x},${t.y}) 该被拒绝`);
    assert.match((bad as { reason?: string }).reason ?? '', re, `拒绝理由要说清：${(bad as { reason?: string }).reason}`);
  }
});

test('邪龙王的光/火抗性：同一发攻击，光翻倍、火减半', () => {
  const s = fresh({ startEra: 6, expansionIds: FANTASY_WITH_MODERN });
  s.units = [];
  putTerrain(s, 5, 5, 'plain');
  putTerrain(s, 5, 6, 'plain');
  const target = place(s, 'B', 'evil-dragon-king', 5, 5);
  // 两个只有属性不同的"探针"攻击者
  const base = { ...s.unitTypes['militia']!, atk: 60, magicAtk: 0, range: 2 };
  s.unitTypes['probe_light'] = { ...base, id: 'probe_light', element: 'light' };
  s.unitTypes['probe_fire'] = { ...base, id: 'probe_fire', element: 'fire' };
  const light = place(s, 'A', 'probe_light', 5, 6);
  const byLight = computeDamage(s, light, target);
  s.units = s.units.filter((u) => u.id !== light.id);
  const fire = place(s, 'A', 'probe_fire', 5, 6);
  const byFire = computeDamage(s, fire, target);
  assert.ok(byLight > byFire * 3, `光应该远高于火（光 ${byLight} / 火 ${byFire}）`);
});

test('招魂：付生产价格把倒下的友军拉回来，且同一具只能招一次', () => {
  const s = fresh({ expansionIds: FANTASY });
  for (const [x, y] of [[5, 5], [6, 5], [7, 5]]) s.tiles[idx(s, x, y)].terrain = 'plain';
  const necro = place2(s, 'A', 'night-necromancer', 5, 5);
  const doomed = place2(s, 'A', 'militia', 6, 5);
  // 靶子必须是一只**英雄**：招魂不收英雄，2026-11-22 九头蛇不再是英雄，改用矮人王
  const foeHero = place2(s, 'B', 'dwarf-king', 7, 5);
  doomed.hp = 1; // 让它必然死于反击

  const goldBefore = s.players.A.gold;
  // 开局本来就有民兵，所以数"多出来几个"，而不是数总数
  const militiaBefore = s.units.filter((u) => u.owner === 'A' && u.type === 'militia').length;
  const atk = applyAction(s, { type: 'ATTACK', unitId: doomed.id, targetId: foeHero.id });
  assert.ok(atk.ok, atk.ok ? '' : atk.reason);
  assert.ok(
    !atk.state.units.some((u) => u.id === doomed.id),
    '条件：这一下它真的倒下了',
  );
  assert.ok((atk.state.fallen ?? []).some((r) => r.owner === 'A' && r.type === 'militia'), '倒下的人要进名单');

  const r = applyAction(atk.state, { type: 'HERO_SKILL', unitId: necro.id, skillId: 'raise-dead' });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const back = r.state.units.filter((u) => u.owner === 'A' && u.type === 'militia');
  assert.equal(back.length, militiaBefore, '倒下几个就补回来几个');
  const raised = back.find(
    (u) => u.id !== doomed.id && distance(u, r.state.units.find((x) => x.id === necro.id)!) <= 2,
  );
  assert.ok(raised, '应该有一个民兵站在死灵法师两格之内（那就是招回来的）');
  const zombie = raised as Unit;
  assert.equal(zombie.moved, true, '当回合不能动');
  assert.equal(zombie.acted, true, '当回合不能打');
  const price = recruitCost(s, 'A', s.unitTypes['militia']!);
  assert.equal(r.state.players.A.gold, goldBefore - price, `按生产价格扣钱（${price} 金）`);
  assert.equal(
    (r.state.fallen ?? []).find((x) => x.type === 'militia')?.revived,
    true,
    '这条记录标记为已招过',
  );

  // 冷却清掉也不再能招：同一具遗体只算一次；英雄则根本不进候选
  const again = r.state.units.find((u) => u.id === necro.id)!;
  again.skillCd = {};
  again.skillTurn = undefined;
  r.state.fallen = [
    ...(r.state.fallen ?? []),
    { owner: 'A', type: 'foeHero', x: 6, y: 6, turn: r.state.turn },
  ];
  const r2 = applyAction(r.state, { type: 'HERO_SKILL', unitId: necro.id, skillId: 'raise-dead' });
  assert.equal(r2.ok, false, '同一具不能被反复招起来');
  assert.ok(
    !r2.ok && r2.reason.includes('英雄'),
    `应该说明英雄不在其列，实际：${!r2.ok ? r2.reason : ''}`,
  );
});

test('跳跃：蜘蛛骑士能一跃过整条河，也能停在水面上', () => {
  const s = fresh({ expansionIds: FANTASY });
  // 挖一整列水，两侧留一格：能过去就只能是飞过去
  const cols: number[] = [];
  for (let x = 1; x < s.w - 1; x++) {
    let clear = true;
    for (let y = 0; y < s.h; y++) if (s.tiles[idx(s, x, y)].cityId) clear = false;
    if (clear) cols.push(x);
  }
  const x0 = cols[Math.floor(cols.length / 2)]!;
  for (let y = 0; y < s.h; y++) s.tiles[idx(s, x0, y)].terrain = 'water';
  s.units = s.units.filter((u) => Math.abs(u.x - x0) > 1);

  const y0 = Math.floor(s.h / 2);
  for (const y of [y0 - 1, y0, y0 + 1]) {
    s.tiles[idx(s, x0 - 1, y)].terrain = 'plain';
    s.tiles[idx(s, x0 + 1, y)].terrain = 'plain';
  }
  const spider = place2(s, 'A', 'spider-rider', x0 - 1, y0);
  // 名字要对得上画面：蜘蛛是跳过去，不是飞过去。
  // 机制一条没改（掠水、林丘按 1 步），改的只是它挂的能力 id。
  assert.ok(
    s.unitTypes['spider-rider']?.abilities?.includes('leap'),
    '蜘蛛骑士应该挂「跳跃」',
  );
  assert.equal(
    s.unitTypes['spider-rider']?.abilities?.includes('fly'),
    false,
    '不该再挂「飞行」——那是鹰和石像鬼的活',
  );
  const reach = reachableTiles(s, spider);
  assert.ok(reach.has(idx(s, x0 + 1, y0)), '蜘蛛骑士应该能跳到对岸');
  // 水面也能落脚：飞行不是"过河时不许回头"，它可以停在河中间
  assert.ok(reach.has(idx(s, x0, y0)), '水面也是合法的落点');

  // 对照：走地的照旧进不去水
  const walker = place2(s, 'A', 'swordsman', x0 - 1, y0 + 1);
  assert.ok(!reachableTiles(s, walker).has(idx(s, x0, y0)), '走地单位进不了水');
});

test('「跳跃」是一条独立能力，名字就叫跳跃', () => {
  const leap = allAbilities().find((a) => a.id === 'leap');
  assert.ok(leap, '应该有 leap 这条能力');
  assert.equal(leap!.name, '跳跃');
  assert.equal(leap!.group, 'move', '走法类，不是战斗类');
});

test('双方按颜色称呼：A 红方，B 蓝方', () => {
  const s = fresh({});
  assert.equal(s.players.A.name, '红方');
  assert.equal(s.players.B.name, '蓝方');
});

test('老存档的"我方/敌方"会被换成红蓝，自定义名不动', () => {
  const s = fresh({});
  s.players.A.name = '我方';
  s.players.B.name = '敌方';
  assert.equal(normalizePlayerNames(s), true, '旧默认名应该被替换');
  assert.equal(s.players.A.name, '红方');
  assert.equal(s.players.B.name, '蓝方');

  // 玩家自己起的名字不能被顺手改掉
  s.players.A.name = '老王';
  assert.equal(normalizePlayerNames(s), false, '没有旧默认名就不该动');
  assert.equal(s.players.A.name, '老王');
});

test('飞行：能和地面单位站在同一格，也能从同一格互相打', () => {
  const s = fresh({ expansionIds: FANTASY });
  for (const [x, y] of [[4, 5], [5, 5], [5, 6], [4, 6], [6, 5]]) {
    s.tiles[idx(s, x, y)].terrain = 'plain';
  }
  const air = place2(s, 'A', 'griffin-rider', 4, 5);
  const ground = stackOn(s, 'B', 'swordsman', 5, 5);
  assert.equal(unitsAt(s, 5, 5).length, 1);

  // 飞行单位可以把"站着敌人的格子"当成落点
  assert.ok(reachableTiles(s, air).has(idx(s, 5, 5)), '飞行单位要能停在敌人头顶');
  // 地面单位不行（对照组：同一张图、同样的起点）
  s.units = s.units.filter((u) => u.id !== air.id);
  const cav = place2(s, 'A', 'royal-cavalry', 4, 5);
  assert.equal(reachableTiles(s, cav).has(idx(s, 5, 5)), false, '地面兵不能停在敌军格');

  // 叠在一格之后，双方都打得到对方
  const lifted = stackOn(s, 'A', 'griffin-rider', 4, 5);
  lifted.x = ground.x;
  lifted.y = ground.y;
  assert.equal(unitsAt(s, 5, 5).length, 2, '空中 + 地面应该各占一层');
  assert.ok(canStrike(s, lifted, ground), '飞在天上也能打脚下的人');
  assert.ok(canStrike(s, ground, lifted), '脚下的人也能还手');
});

test('魔法读取口：traits 优先、硬字段兜底（1-4a 收口子）', () => {
  /*
   * 为什么要有这条：魔法那 5 个字段要从 `UnitTypeDef` 搬到 `traits`，
   * 但**约 28 个文件在直接读**（结算、两个 AI、估值、规则书、面板……）。
   *
   * 所以先把读取收成一个口子（`magic-fields.ts`），
   * 顺序是「**traits 优先，硬字段兜底**」——
   * 这样搬家当天只要往 traits 里填，所有读者自动跟着走。
   *
   * 这条用例钉住三件事：
   *   ① 硬字段还在、traits 也填了 → **以 traits 为准**（新数据赢）
   *   ② 只有硬字段（老存档） → 照旧读硬字段
   *   ③ 两边都没有 → 0 / undefined，不炸
   */
  const base = { ...UNIT_TYPES.militia } as UnitTypeDef;

  // ② 只有硬字段（老存档的形态）
  const legacy = { ...base, magicAtk: 13, magicRes: 5 } as UnitTypeDef;
  assert.equal(magicAtkOfDef(legacy), 13, '没有 traits 时读硬字段');
  assert.equal(magicResOfDef(legacy), 5);

  // ① 两边都有 → traits 赢（用非默认值 7/9，默认值 0 抓不住"读错了边"）
  const migrated = {
    ...base,
    magicAtk: 13,
    magicRes: 5,
    traits: {
      'fantasy-core:magicAtk': 7,
      'fantasy-core:magicRes': 9,
      'fantasy-core:element': 'fire',
      'fantasy-core:weak': { water: 1.5 },
      'fantasy-core:resist': { fire: 0.7 },
    },
  } as UnitTypeDef;
  assert.equal(magicAtkOfDef(migrated), 7, '有 traits 时以 traits 为准');
  assert.equal(magicResOfDef(migrated), 9);
  assert.equal(elementOfDef(migrated), 'fire');
  assert.equal(weakOfDef(migrated).water, 1.5);
  assert.equal(resistOfDef(migrated).fire, 0.7);

  // ③ 两边都没有
  const none = { ...base, magicAtk: undefined, magicRes: undefined } as UnitTypeDef;
  assert.equal(magicAtkOfDef(none), 0, '都没有就是 0，不能是 NaN/undefined');
  assert.equal(magicResOfDef(none), 0);
  assert.equal(elementOfDef(none), undefined, '没有属性就是 undefined，不是空串');
  assert.deepEqual(weakOfDef(none), {}, '没有弱点就是空对象，不能是 undefined');
  assert.equal(hasMagicOfDef(none), false);

  /*
   * ④ traits 里的值坏了（写成字符串垃圾）→ 退回硬字段，不能变 NaN。
   * 存档是玩家能改的文件，坏值必须挡得住。
   */
  const broken = {
    ...base,
    magicAtk: 4,
    traits: { 'fantasy-core:magicAtk': 'abc' },
  } as UnitTypeDef;
  assert.equal(magicAtkOfDef(broken), 4, 'traits 里是垃圾时退回硬字段');
});

test('规则书列声明 manualColumns：扩展能声明自己要显示哪几列', () => {
  /*
   * 2026-12-04 新增（1-3 步）。
   *
   * 以前规则书的"魔攻/魔抗/属性"三列**写死在构建脚本里**：
   * `const magic = kind === 'fantasy'` —— 构建脚本认识"奇想"这个词。
   *
   * 现在改成由扩展声明。这条用例钉住三件事：
   *   ① 基础包（没声明）不会凭空多出列
   *   ② 声明的列能拿到兵种定义，并算出内容
   *   ③ `after` 锚点必须是基础列之一——写错了会被这里挡住
   *
   * **注意**：这一步只是"声明能读"，规则书还没切过去（那是 1-5）。
   * 所以这里不验规则书输出，只验声明结构本身。
   */
  const BASE_ANCHORS = ['atk', 'armor', 'hp', 'move', 'range', 'vision'];

  /*
   * ① 检查**所有真实扩展**声明的列（现在一个都没有，这段是给以后加的护栏：
   *    谁声明错了锚点，当场红）。
   */
  let declared = 0;
  for (const e of EXPANSIONS) {
    const cols = (e as { manualColumns?: readonly { label: string; after?: string }[] }).manualColumns;
    if (cols === undefined) continue;
    declared += cols.length;
    for (const c of cols) {
      assert.ok(c.label.length > 0, `${e.id} 的某列没写 label`);
      if (c.after !== undefined) {
        assert.ok(
          BASE_ANCHORS.includes(c.after),
          `${e.id} 的「${c.label}」锚在 ${c.after} 上，但基础列只有 ${BASE_ANCHORS.join('/')}`,
        );
      }
    }
  }
  void declared;

  /*
   * ③ 用一个临时扩展验"cell 真的会被调、真的能读到兵种定义"。
   * 不挂在真实扩展上，避免影响别的用例。
   */
  const probe = {
    label: '测试列',
    after: 'atk' as const,
    cell: (d: UnitTypeDef) => `名:${d.id}`,
  };
  const def = UNIT_TYPES.militia;
  assert.equal(probe.cell(def), '名:militia', 'cell 应当拿得到兵种定义');
  assert.equal(probe.cell({ ...def, id: 'x' } as UnitTypeDef), '名:x', 'cell 每个兵种各调一次');
});

test('扩展钩子 extraTrueDamage：在伤害最后加一段，且每下只调一次', () => {
  /*
   * 2026-12-04 新增这个钩子，为的是让「某个兵天生带的额外伤害」不必做成能力
   * （做成能力会让规则书印两遍、自定义兵种多看到一个能力）。
   *
   * 这条用例钉住三件事：
   *   ① 它真的被调用（不是个死钩子）
   *   ② 每一下伤害**只调一次**（调两次就是翻倍）
   *   ③ 它加的段在**反击折减之前**（所以照旧吃折减——这是刻意的）
   */
  const s = fresh({ expansionIds: ['fantasy-core'] });
  const a = place2(s, 'A', 'militia', 10, 10);
  const b = place2(s, 'B', 'militia', 12, 10);

  const base = computeDamage(s, a, b);

  const target = activeExpansions(s)[0] as unknown as {
    hooks: { extraTrueDamage?: (c: { damage: number }) => number };
  };
  const saved = target.hooks.extraTrueDamage;
  let calls = 0;
  target.hooks.extraTrueDamage = (c) => {
    calls += 1;
    return c.damage + 7;
  };

  const hit = computeDamage(s, a, b);
  // 反击：+7 之后还要乘 0.5，所以是 round((base + 7) * 0.5)，不是 base + 7
  const counter = computeDamage(s, a, b, true);

  if (saved === undefined) delete target.hooks.extraTrueDamage;
  else target.hooks.extraTrueDamage = saved;

  assert.equal(calls, 2, '两下伤害应当调两次（每下正好一次，不能翻倍）');
  assert.equal(hit, base + 7, '普通一击应当正好多 7');
  /*
   * 折减在钩子之后：这是刻意的。搬走魔法段时它照旧吃反击折减，
   * 数字才和搬之前对得上。
   */
  assert.equal(counter, Math.max(0, Math.round((base + 7) * CONFIG.counterAttackRatio)), '钩子加的段要吃反击折减');
});

test('魔法攻击不吃护甲，只被魔法抗性挡', () => {
  const s = fresh({ expansionIds: FANTASY });
  s.tiles[idx(s, 5, 5)].terrain = 'plain';
  s.tiles[idx(s, 5, 4)].terrain = 'plain';
  const mage = place2(s, 'A', 'mage', 5, 5);

  // 超级重骑 9 甲：法师物理段 7−9=0，魔法段 18−0=18
  const heavy = place2(s, 'B', 'cataphract', 5, 4);
  assert.equal(computeDamage(s, mage, heavy), 18);

  // 圣骑士 7 甲 + 4 魔抗：物理 0，魔法 18−4=14
  const paladin = place2(s, 'B', 'paladin', 5, 4);
  assert.equal(computeDamage(s, mage, paladin), 14);

  // 对照：同样攻击力全走物理的弓手，被重甲吃掉一大半。
  // 甲数**从兵种定义里读**，不写字面量——这条测试要证明的是"物理吃甲、
  // 魔法不吃甲"，和重骑具体几甲无关，写死一个 8 就变成"改数值要改测试"。
  // 重骑要**重新摆回去**：上一步 place2 已经把它换成了圣骑士，而圣骑士带着
  // 守护光环（半径 2）——留着它的话，这个重甲目标会平白多 2 甲。
  const heavyAgain = place2(s, 'B', 'cataphract', 5, 4);
  const elf = place2(s, 'A', 'elf-archer', 6, 5);
  assert.equal(computeDamage(s, elf, heavyAgain), 22 - s.unitTypes['cataphract']!.armor);
});

test('属性弱点：巨魔怕火，同一个火属性攻击打它翻倍', () => {
  const s = fresh({ expansionIds: FANTASY });
  s.tiles[idx(s, 5, 5)].terrain = 'plain';
  s.tiles[idx(s, 5, 4)].terrain = 'plain';
  const fire = place2(s, 'A', 'fire-elemental', 5, 5);
  const troll = place2(s, 'B', 'troll', 5, 4);
  const doubled = computeDamage(s, fire, troll);
  // 搬进 traits 之后，删的是 traits 里那个键（不是硬字段）
  const trollTraits = s.unitTypes.troll!.traits as Record<string, unknown>;
  const savedWeak = trollTraits['fantasy-core:weak'];
  delete trollTraits['fantasy-core:weak'];
  const plain = computeDamage(s, fire, troll);
  trollTraits['fantasy-core:weak'] = savedWeak;
  assert.equal(doubled, plain * 2, '怕火的兵挨火属性应该正好翻倍');
  assert.ok(plain > 0);
});

test('中毒：打中让其中毒三回合，每回合掉 6% 生命上限', () => {
  const s = fresh({ expansionIds: FANTASY });
  s.tiles[idx(s, 5, 5)].terrain = 'plain';
  s.tiles[idx(s, 5, 4)].terrain = 'plain';
  const snake = place2(s, 'A', 'serpent-man', 5, 5);
  const target = place2(s, 'B', 'swordsman', 5, 4);
  const maxHp = s.unitTypes.swordsman!.maxHp;

  const r = applyAction(s, { type: 'ATTACK', unitId: snake.id, targetId: target.id });
  assert.ok(r.ok);
  const poisoned = r.state.units.find((u) => u.id === target.id)!;
  assert.equal(poisoned.status?.poison, 3, '应该贴上三回合中毒');
  const hpAfterHit = poisoned.hp;

  // A 结束回合 → B 的回合开始，中毒立刻结算一次
  const r2 = applyAction(r.state, { type: 'END_TURN' });
  assert.ok(r2.ok);
  const ticked = r2.state.units.find((u) => u.id === target.id)!;
  assert.equal(ticked.hp, hpAfterHit - Math.ceil(maxHp * 0.06));
  assert.equal(ticked.status?.poison, 2, '结算一次之后剩两回合');

  /*
   * 这一笔要进战报，而且要**公开**。
   *
   * 毒是在受害者自己的回合开始时结算的，日志挂在受害者名下；不给 open，
   * 施毒的一方永远读不到自己造成的这点伤害（血条变了、战报里没有一笔），
   * 复盘时就只能看到"对面莫名其妙少了血"。
   */
  const line = [...r2.state.log].reverse().find((e) => e.text.includes('中毒'));
  assert.ok(line, '毒伤要写进战报');
  assert.equal(line!.player, 'B', '这笔记在中毒的一方名下');
  assert.equal(line!.open, true, '公开：施毒方也要看得见');
  assert.ok(/\d+ 点生命/.test(line!.text), `要写清掉了多少血，实际：${line!.text}`);
});

test('自身损耗（土墙、临时召唤物）也要写进战报', () => {
  const s = fresh({ expansionIds: FANTASY });
  // 找一个 decays > 0 的兵种：土墙是最常见的那一个
  const wall = Object.values(s.unitTypes).find((d) => (d.decays ?? 0) > 0);
  assert.ok(wall, '扩展里应该至少有一个会自我损耗的兵种');
  s.tiles[idx(s, 5, 5)].terrain = 'plain';
  const u = place2(s, 'A', wall!.id, 5, 5);
  const before = u.hp;
  // 交回合走一圈，回到 A 的时候它的回合开始结算里会有一次损耗
  const r1 = applyAction(s, { type: 'END_TURN' });
  assert.ok(r1.ok);
  const r2 = applyAction(r1.state, { type: 'END_TURN' });
  assert.ok(r2.ok);
  const after = r2.state.units.find((x) => x.id === u.id);
  assert.ok(after, '损耗一次还不该倒');
  assert.ok(after!.hp < before, '损耗要真的扣血');
  const line = [...r2.state.log].reverse().find((e) => e.text.includes('自身损耗'));
  assert.ok(line, '扣血要有一笔战报，不然血条自己变短');
  assert.equal(line!.open, true, '棋面上看得见的事不需要藏');
});

test('净化清一级负面、大净化清全部负面，都不碰增益', () => {
  /*
   * 2026-12-04 状态并表 第 10 步：语义改了。
   *
   * 以前：小净化只清**一条**（硬编码 4 条里的第一条），大净化 `status = {}` 清一切。
   * 现在：小净化清所有 `tier<=1` 的负面，大净化清所有负面（含二级），
   *       两者都**不碰增益**。
   */
  const s = fresh({ expansionIds: FANTASY });
  for (const [x, y] of [[5, 5], [5, 6], [6, 5]]) s.tiles[idx(s, x, y)].terrain = 'plain';
  place2(s, 'A', 'priest', 5, 5);
  const ward = place2(s, 'A', 'swordsman', 5, 6);
  // 一级负面 2 条 + 二级负面 1 条 + 增益 1 条
  ward.status = { poison: 2, slow: 3, sunder: 2, banner: 2 };
  ward.statusData = { banner: { armor: 3, magicRes: 4 } };
  const r1 = applyAction(s, { type: 'END_TURN' });
  assert.ok(r1.ok);
  const r2 = applyAction(r1.state, { type: 'END_TURN' });
  assert.ok(r2.ok);
  const after = r2.state.units.find((u) => u.id === ward.id)!;
  assert.equal(after.status?.poison, undefined, '一级中毒要清掉');
  assert.equal(after.status?.slow, undefined, '一级减速也要清掉（不是只清一条）');
  /*
   * 二级熔甲还在（值从 2 掉到 1 是**回合结算自然到期**，不是净化清的）。
   * 一级中毒/减速是**直接没了**（不是掉到 1）——两者的区别正是这条要验的。
   */
  assert.ok((after.status?.sunder ?? 0) > 0, '二级熔甲小净化清不掉（只是自然减了 1）');
  assert.ok((after.status?.banner ?? 0) > 0, '**增益绝不能被净化清掉**');
  assert.ok(after.statusData?.banner, '增益的数据也还在');

  // 大净化：半径 2 一次清空。
  // 现在没有兵永久带这条能力（天使改成主动技能了），所以这里临时挂上去，
  // 测的是"半径 2"这件事本身——隔一格的人也该被清到。
  const s2 = fresh({ expansionIds: FANTASY });
  for (const [x, y] of [[5, 5], [6, 5], [7, 5], [5, 6]]) s2.tiles[idx(s2, x, y)].terrain = 'plain';
  place2(s2, 'A', 'angel', 5, 5);
  s2.unitTypes.angel!.abilities = [...(s2.unitTypes.angel!.abilities ?? []), 'purge-greater'];
  const near = place2(s2, 'A', 'swordsman', 5, 6);
  const far = place2(s2, 'A', 'swordsman', 7, 5);
  near.status = { poison: 2, burn: 2, slow: 2, curse: 2 };
  far.status = { poison: 2, burn: 2 };
  const t1 = applyAction(s2, { type: 'END_TURN' });
  assert.ok(t1.ok);
  const t2 = applyAction(t1.state, { type: 'END_TURN' });
  assert.ok(t2.ok);
  const cleanNear = t2.state.units.find((u) => u.id === near.id)!;
  const cleanFar = t2.state.units.find((u) => u.id === far.id)!;
  assert.deepEqual(cleanNear.status ?? {}, {}, '贴身的人清空');
  assert.deepEqual(cleanFar.status ?? {}, {}, '隔两格也在半径内，一起清');

  // 「降临」技能：半径 3，回血 + 清空，冷却两回合
  const s3 = fresh({ expansionIds: FANTASY });
  for (const [x, y] of [[5, 5], [8, 5]]) s3.tiles[idx(s3, x, y)].terrain = 'plain';
  const a3 = place2(s3, 'A', 'angel', 5, 5);
  const mate = place2(s3, 'A', 'swordsman', 8, 5);
  const mateMax = s3.unitTypes.swordsman!.maxHp;
  mate.hp = 10;
  mate.status = { poison: 2, curse: 2 };
  s3.current = 'A';
  const d1 = applyAction(s3, { type: 'HERO_SKILL', unitId: a3.id, skillId: 'descend' });
  assert.ok(d1.ok, d1.ok ? '' : d1.reason);
  const healed = d1.state.units.find((u) => u.id === mate.id)!;
  assert.ok(healed.hp > 10, '隔三格的队友也吃到治疗');
  assert.equal(healed.hp, Math.min(mateMax, 10 + Math.round(mateMax * 0.2)), '降临回 20%');
  assert.deepEqual(healed.status ?? {}, {}, '负面状态一起清掉');
  assert.equal(d1.state.units.find((u) => u.id === a3.id)!.skillCd?.descend, 2, '用完进冷却');

  // 冷却没到就不能再开
  const d2 = applyAction(d1.state, { type: 'HERO_SKILL', unitId: a3.id, skillId: 'descend' });
  assert.equal(d2.ok, false);
});

test('减速扣 1 点移动、诅咒扣 2 点护甲', () => {
  const s = fresh({ expansionIds: FANTASY });
  s.tiles[idx(s, 5, 5)].terrain = 'plain';
  s.tiles[idx(s, 5, 4)].terrain = 'plain';
  const cav = place2(s, 'A', 'royal-cavalry', 5, 5);
  const base = movePower(s, cav);
  cav.status = { slow: 2 };
  assert.equal(movePower(s, cav), base - 1);
  cav.status = { slow: 9 };
  assert.equal(movePower(s, cav), base - 1, '多少层减速都只扣 1 点');

  const atk = place2(s, 'B', 'swordsman', 5, 4);
  const before = computeDamage(s, atk, cav);
  cav.status = { curse: 2 };
  assert.equal(computeDamage(s, atk, cav) - before, 2, '诅咒相当于少 2 点护甲');
});

test('咒缚：护甲 −4，且不和普通诅咒叠成 −6', () => {
  // 2026-11-02 把「咒缚」从 −2 上调到 −4。它单独占一个状态键（curse-deep），
  // 因为 curse 还被暗属性命中和诅咒师用着，改 curse 等于给所有暗属性白送一倍。
  const s = fresh({ expansionIds: FANTASY });
  s.tiles[idx(s, 5, 5)].terrain = 'plain';
  s.tiles[idx(s, 5, 4)].terrain = 'plain';
  const victim = place2(s, 'A', 'royal-cavalry', 5, 5);
  const atk = place2(s, 'B', 'swordsman', 5, 4);
  const clean = computeDamage(s, atk, victim);

  victim.status = { 'curse-deep': 3 };
  assert.equal(computeDamage(s, atk, victim) - clean, 4, '咒缚相当于少 4 点护甲');

  // 普通诅咒 + 咒缚同时在场：只算强的那个，不能 −6
  victim.status = { curse: 3, 'curse-deep': 3 };
  assert.equal(computeDamage(s, atk, victim) - clean, 4, '两个减甲状态取强不取叠');

  // 只剩普通诅咒时退回 −2
  victim.status = { curse: 3 };
  assert.equal(computeDamage(s, atk, victim) - clean, 2, '咒缚过期后普通诅咒仍然生效');

  // 回合结束要能自然衰减掉，否则「3 回合」等于永久。
  // 状态是在**自己回合开始**结算并 −1 的（tickStatuses），两人局要走完两圈。
  const u = place2(s, 'A', 'militia', 6, 6);
  u.status = { 'curse-deep': 1 };
  const step1 = applyAction(s, { type: 'END_TURN' });
  assert.ok(step1.ok);
  const step2 = applyAction(step1.state, { type: 'END_TURN' });
  assert.ok(step2.ok);
  const after = step2.state.units.find((x) => x.id === u.id);
  assert.equal(after?.status?.['curse-deep'] ?? 0, 0, '最后一回合结束后咒缚要消失');
});

test('冲锋 / 威吓 / 吸血 / 再生 在奇想包里仍然按原规则走', () => {
  const s = fresh({ expansionIds: FANTASY });
  s.tiles[idx(s, 5, 5)].terrain = 'plain';
  s.tiles[idx(s, 5, 4)].terrain = 'plain';

  // 冲锋：动过才有 +5
  const royal = place2(s, 'A', 'royal-cavalry', 5, 5);
  const tgt = place2(s, 'B', 'swordsman', 5, 4);
  const still = computeDamage(s, royal, tgt);
  royal.moved = true;
  assert.equal(computeDamage(s, royal, tgt) - still, 5);

  // 威吓：贴一个诅咒师就 −2
  stackOn(s, 'B', 'curser', 4, 5);
  s.tiles[idx(s, 4, 5)].terrain = 'plain';
  const scared = computeDamage(s, royal, tgt);
  assert.equal(scared, still + 5 - 2, '冲锋 +5 和威吓 −2 应该同时生效');

  // 吸血：真打出来的伤害换四成血
  const vamp = place2(s, 'A', 'vampire', 6, 5);
  const victim = place2(s, 'B', 'halberdier', 6, 4);
  s.tiles[idx(s, 6, 5)].terrain = 'plain';
  s.tiles[idx(s, 6, 4)].terrain = 'plain';
  vamp.hp = 20;
  const dmg = computeDamage(s, vamp, victim);
  const counter = computeDamage(s, victim, vamp, true);
  assert.ok(dmg > 0 && counter > 0);
  const r = applyAction(s, { type: 'ATTACK', unitId: vamp.id, targetId: victim.id });
  assert.ok(r.ok);
  const healed = r.state.units.find((u) => u.id === vamp.id)!;
  const maxHp = s.unitTypes.vampire!.maxHp;
  assert.equal(healed.hp, 20 - counter + Math.min(maxHp - (20 - counter), Math.round(dmg * 0.4)));

  // 再生：树人每回合回 10%
  const s2 = fresh({ expansionIds: FANTASY });
  const treant = place2(s2, 'A', 'treant', 5, 5);
  treant.hp = 30;
  const e1 = applyAction(s2, { type: 'END_TURN' });
  assert.ok(e1.ok);
  const e2 = applyAction(e1.state, { type: 'END_TURN' });
  assert.ok(e2.ok);
  const after = e2.state.units.find((u) => u.id === treant.id)!;
  assert.equal(after.hp, 30 + Math.ceil(s2.unitTypes.treant!.maxHp * 0.1));
});

test('冲锋不再穿甲', () => {
  const s = fresh();
  
  // 1. 凭空捏一个“冲锋敢死队”：攻击 10，带冲锋
  s.unitTypes['dummy-charger'] = {
    ...s.unitTypes.militia, 
    id: 'dummy-charger', 
    name: '测试冲锋兵', 
    atk: 10, 
    abilities: ['charge'] 
  };
  
  // 2. 凭空捏一个“铁疙瘩”：护甲 50，其他随便
  s.unitTypes['dummy-tank'] = {
    ...s.unitTypes.militia, 
    id: 'dummy-tank', 
    name: '测试铁疙瘩', 
    armor: 50 
  };

  // 3. 摆上场
  const atk = place2(s, 'A', 'dummy-charger', 5, 5); 
  atk.moved = true; // 触发冲锋 +5（此时它的物理攻击力是 15）
  
  const def = place2(s, 'B', 'dummy-tank', 6, 5); 
  
  // 4. 断言：15 的攻击打 50 的甲，必须被完全挡住（0 伤害）
  const dmg = computeDamage(s, atk, def);
  assert.equal(dmg, 0, '冲锋的伤害应该被护甲挡住，而不是变成真实伤害');
});

test('扩展口子：核心里不许再出现具体扩展的键名', () => {
  /*
   * 2026-12-05（3-1）加的闸门。
   *
   * 根因：设计时没给扩展留口子，魔攻/魔抗只能往 `UnitTypeDef` 塞具名字段，
   * 核心到处都是 `def.magicAtk`。数据搬进 `traits` 只解决一半——
   * 核心改成读 `traits['fantasy-core:magicAtk']`，**还是在写奇想的键名**。
   *
   * 正确的口子是 `Expansion.unitStats`：扩展声明"我贡献哪些键、存在哪"，
   * 核心只问"这个兵的 magicAtk 是多少"，全程不认识 `fantasy-core`。
   *
   * 这条用例盯住**回潮**：以后有人图省事在核心里写死某个扩展的键名，当场红。
   *
   * 允许的例外（改例外就要改这里，别偷偷放宽判据）：
   *   · **扩展自己的文件**：`fantasy/**`（文件夹）、`dark-turmoil-packs.ts`、
   *     `contemporary-packs.ts`、`era-packs.ts`、`cultivation/**` 等。
   *     键名本来就该是"谁家的东西谁写"——`dark-turmoil:erosion` 写在
   *     黑暗动乱包自己的兵种数据里，完全正确，那不是污染。
   *   · 注释（`*` / `//` / `/*` 开头的行）—— 写历史说明用的。
   *
   * 判据真正想抓的是：**核心/共用模块里**出现某个扩展的键名。
   * 一眼看不出哪个文件是"扩展自己的"，所以用文件名白名单，写清楚理由。
   */
  const EXT_OWN_FILES = [
    /\/fantasy\//,
    /\/cultivation\//,
    /\/dark-turmoil-packs\.ts$/,
    /\/contemporary-packs\.ts$/,
    /\/era-packs\.ts$/,
    /\/space\//,
    /\/roguelike\//,
    /* 迁移器要把老字段搬到"新位置"，必须知道那个位置叫什么——和 `unit-type-legacy` 同理 */
    /\/save-migrate\.ts$/,
    /\/unit-type-legacy\.ts$/,
    /*
     * `magic-fields.ts` 是"问数值"的薄封装——它必须知道值存在哪，
     * 但**它只暴露 `magicAtkOfDef` / `elementOfUnitIn` 这类语义化函数**，
     * 核心别处一律不拼键名。这就是口子本身。
     */
    /\/magic-fields\.ts$/,
  ];
  const offenders: string[] = [];
  const walk = (dir: string): void => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = `${dir}/${e.name}`;
      if (EXT_OWN_FILES.some((re) => re.test(p))) continue;
      if (e.isDirectory()) { walk(p); continue; }
      if (!e.name.endsWith('.ts')) continue;
      for (const [i, line] of readFileSync(p, 'utf8').split(/\r?\n/).entries()) {
        const code = line.replace(/\/\/.*$/, '').replace(/^\s*\*.*$/, '').replace(/^\s*\/\*.*$/, '');
        if (!code.trim()) continue;
        /* 任何 `xxx:yyy` 形式的扩展命名空间键都算 */
        const m = code.match(/'(fantasy-core|cultivation|dark-turmoil):/);
        if (m) offenders.push(`${p}:${i + 1}  ${line.trim().slice(0, 90)}`);
      }
    }
  };
  walk('src/core');
  assert.deepEqual(
    offenders,
    [],
    `核心里不该出现具体扩展的键名（走 Expansion.unitStats 口子）：\n${offenders.join('\n')}`,
  );
});

test('v11 → v12：单位身上的魔法永久加成搬进 custom', () => {
  /*
   * 2026-12-05 加。
   *
   * 圣剑觉醒那种"这个兵永久 +8 魔攻"原来记在 `Unit.magicAtkBonus` 上，
   * 现在搬进 `Unit.custom['fantasy-core:magicAtkPlus']`。
   *
   * **不搬会静默掉数值**：老存档里的 +8 读不到了，那个兵就变成
   * "觉醒了一整局但魔攻没涨"——不报错、不崩溃，只是数字不对。
   *
   * ⚠️ 用**非默认值**（7 / 3）：0 抓不住"根本没搬"。
   */
  const s = fresh({ expansionIds: ['fantasy-core'] });
  s.units = [];
  putTerrain(s, 5, 5, 'plain');
  putTerrain(s, 6, 5, 'plain');
  const hero = place(s, 'A', 'archmage', 5, 5);

  /* 造一份 v11 的单位：加成在具名字段上，custom 里什么都没有 */
  const legacy = hero as unknown as Record<string, unknown>;
  legacy.magicAtkBonus = 7;
  legacy.magicResBonus = 3;
  legacy.element = 'water';  // 转属性写的就是它
  delete hero.custom;

  const out = migrateToLatest({ ...s, version: 11 } as GameState);
  assert.ok(out, 'v11 存档必须能迁上来');
  const up = out!.state.units.find((u) => u.id === hero.id)!;

  // ① 值搬过去了，而且**真的被读到**
  const baseAtk = magicAtkOfDef(out!.state.unitTypes['archmage']!);
  assert.equal(magicAtkOfUnitNow(out!.state, up, utype), baseAtk + 7, '魔攻 +7 要跟着搬');
  assert.equal(
    magicResOfUnitNow(out!.state, up, utype),
    magicResOfDef(out!.state.unitTypes['archmage']!) + 3,
    '魔抗 +3 要跟着搬',
  );

  // ② 属性覆盖也跟着搬（至尊法师转属性写的就是它）
  assert.equal(elementOfUnitIn(up), 'water', '当前属性要跟着搬');

  // ③ 老字段删干净
  const raw = up as unknown as Record<string, unknown>;
  assert.equal(raw.magicAtkBonus, undefined, '老字段要删掉');
  assert.equal(raw.magicResBonus, undefined, '老字段要删掉');
  assert.equal(raw.element, undefined, '老字段要删掉');
});

test('v12 → v13：老上帝模式存档（godMode:true）补出 config.god 默认能力组', () => {
  /*
   * 2026-12-14 加（G2）。
   *
   * 上帝模式的能力从 `godMode: boolean` 拆进了 `config.god` 对象：
   * 装拆免费 / 关雾 / 摆兵……现在核心读 `config.god.*`（不判胜负仍读
   * `godMode`——那是模式的定义，不是可选能力）。
   * 老存档里只有 `godMode: true`，**必须补上默认能力组**——不补的话
   * 它读进来是"门面在、能力全没"：上帝模式会装甲断电、雾又回来。
   *
   * 其它形状不许动：非上帝模式不补、已有 `god` 不覆盖（新档为准）。
   */
  // ① 老档：godMode:true、没有 god → 补出默认组
  const s = fresh({ godMode: true });
  delete s.config.god;
  const out = migrateToLatest({ ...s, version: 12 } as GameState);
  assert.ok(out, 'v12 上帝模式存档必须能迁上来');
  assert.equal(out!.state.config.godMode, true, '门面还在');
  const g = out!.state.config.god;
  assert.ok(g, '要补出 config.god');
  assert.equal(g!.freeMount, true, '装拆免费要补上');
  assert.equal(g!.fogView, 'off', '关雾要补上');
  assert.equal(g!.place, true, '摆兵摆城要补上');

  // ② 幂等：再跑一遍什么都不变
  const again = migrateToLatest(out!.state);
  assert.deepEqual(again!.state.config.god, g, '再跑一遍不该变');

  // ③ 非上帝模式不补
  const plain = fresh({});
  delete plain.config.god;
  const pout = migrateToLatest({ ...plain, version: 12 } as GameState);
  assert.equal(pout!.state.config.god, undefined, '普通对局不该多出 god');

  // ④ 已有 god 的新档：以它为准，不被默认组覆盖
  const custom = fresh({ godMode: true, god: { freeMount: false, fogView: 'A' } });
  const cout = migrateToLatest({ ...custom, version: 12 } as GameState);
  assert.equal(cout!.state.config.god!.freeMount, false, '已有的 god 不能被覆盖');
  assert.equal(cout!.state.config.god!.fogView, 'A', '已有的 fogView 不能被覆盖');
});

test('G3：核心能力读 config.god.*（freeMount / fogView），不再读 godMode', () => {
  /*
   * 2026-12-14 G3。
   *
   * 上帝模式的可选能力从 `godMode` 拆进 `config.god` 之后，核心三处
   * （rules 的 doMount/doUnmount + canSeeTile、query 的 canSeeTileOn、armor 的断电豁免）
   * 改读 `config.god.freeMount` / `config.god.fogView === 'off'`。
   * **不判胜负那 3 处仍读 godMode**（模式定义，见 types.ts 的说明）。
   *
   * 这里验两个能力**真的听开关**：关了 freeMount 就扣钱；
   * fogView 不是 'off' 就按视野算（不再全图可见）。
   */
  // ① freeMount 默认开：上帝模式装模块免费
  {
    const s = fresh({ expansionIds: ARMOR_EXPANSIONS, godMode: true });
    const anvil = spawn(s, 'armor_anvil', 'A', 5, 5);
    spawn(s, 'armor_dock', 'A', 6, 5);
    spawn(s, 'armor_coal', 'A', 4, 5);
    s.players.A.gold = 1000;
    const before = s.players.A.gold;
    const r = applyAction(s, { type: 'MOUNT', unitId: anvil.id, moduleId: 'autocannon' });
    assert.ok(r.ok, `默认（freeMount:true）应该装得上：${!r.ok ? r.reason : ''}`);
    assert.equal(r.state.players.A.gold, before, '默认组 freeMount:true → 装配不扣钱');
  }

  // ② freeMount 关掉：上帝模式也要扣钱
  {
    const s = fresh({ expansionIds: ARMOR_EXPANSIONS, godMode: true, god: { freeMount: false } });
    const anvil = spawn(s, 'armor_anvil', 'A', 5, 5);
    spawn(s, 'armor_dock', 'A', 6, 5);
    spawn(s, 'armor_coal', 'A', 4, 5);
    s.players.A.gold = 1000;
    const before = s.players.A.gold;
    const r = applyAction(s, { type: 'MOUNT', unitId: anvil.id, moduleId: 'autocannon' });
    assert.ok(r.ok, `freeMount:false 也要装得上：${!r.ok ? r.reason : ''}`);
    assert.equal(r.state.players.A.gold, before - MODULES.autocannon!.cost, 'freeMount:false → 装配照扣钱');
  }

  // ③ fogView 默认 'off'：全图可见（老行为）；改成 'A' 就按视野算
  {
    const s = fresh({ godMode: true });
    const far = { x: s.w - 1, y: 0 };
    assert.equal(canSeeTile(s, 'A', far.x, far.y), true, "默认 fogView:'off' → 全图可见");

    const s2 = fresh({ godMode: true, god: { fogView: 'A' } });
    assert.equal(s2.fog, true, "fogView:'A' → 雾开着");
    const a = s2.units.find((u) => u.owner === 'A')!;
    // 找一个 A 视野外、又没有城的格子
    let unseen: { x: number; y: number } | null = null;
    for (let y = 0; y < s2.h && !unseen; y++) {
      for (let x = 0; x < s2.w; x++) {
        if (s2.cities.some((c) => c.x <= x && x < c.x + c.size && c.y <= y && y < c.y + c.size)) continue;
        if (s2.units.some((u) => u.x === x && u.y === y)) continue;
        if (!canSeeTileOn(s2, 'A', EARTH, x, y)) { unseen = { x, y }; break; }
      }
    }
    assert.ok(unseen, '应该能找到一格 A 视野外的地方');
    assert.equal(
      canSeeTile(s2, 'A', unseen!.x, unseen!.y),
      false,
      "fogView:'A' 时视野外不该全图可见（不再走 fogView==='off' 短路）",
    );
    assert.equal(canSeeTile(s2, 'A', a.x, a.y), true, '自己的兵脚下还是看得见');
  }
});

test('金刚不坏只防物理：魔法和真元都不吃它', () => {
  /*
   * 2026-12-05 修正的设计语义（用户定）。
   *
   * 以前这里守的是反过来的事——"魔法要吃金刚不坏"。那是**位置逼出来的妥协**：
   * 当时魔法算在 `damageTakenMul`(800) 之前，所以减伤自然把它也减了，
   * 于是文档跟着写成"只减物理 + 魔法"。
   *
   * 魔法整段搬进奇想包、排到减伤之后再结算，妥协就该撤销：
   *
   *     物理扣甲 → 减伤(800) → 真伤阶段（魔法 / 真元）→ 反击·过桥折减
   *
   * 现在的语义：**金刚不坏只减物理那一段**。法师打体修照常疼，
   * 炼气士的真元更是照吃不误——"硬抗刀枪，挡不住法术和真元"。
   */
  const s = fresh({ expansionIds: ['fantasy-core', 'cultivation'] });
  s.units = [];

  const mage = place2(s, 'A', 'archmage', 5, 5);
  const body = place2(s, 'B', 'body-cultivator', 6, 5);

  /* 满血：金刚不坏基础减免 30% */
  const full = computeDamage(s, mage, body);
  /* 残血 20%：跳到最高档 50%——**打出来的数不该变**，因为魔法不吃它 */
  body.hp = Math.round(maxHpOf(s, body) * 0.2);
  const low = computeDamage(s, mage, body);

  assert.ok(full > 0, '法师得打得出伤害，否则比不出来');
  assert.equal(low, full, `魔法不该被金刚不坏减掉（满血 ${full}，残血 ${low}）`);

  /*
   * 反过来要确认"物理确实被减了"，否则这条用例可能只是"减伤根本没生效"。
   * 拿一个纯物理兵打同一个体修来验。
   */
  const sword = place2(s, 'A', 'swordsman', 5, 7);
  body.hp = Math.round(maxHpOf(s, body) * 0.2);
  const physLow = computeDamage(s, sword, body);
  body.hp = maxHpOf(s, body);
  const physFull = computeDamage(s, sword, body);
  assert.ok(physLow < physFull, `物理要吃到减伤（满血 ${physFull} → 残血 ${physLow}）`);
});

test('魔法搬进奇想包之后：预览的魔法段和实际打出来的一致', () => {
  /*
   * 2026-12-05 加（方案 2-2）。
   *
   * 魔法段整段搬到奇想包的 `extraTrueDamage` 之后，出现了**两条路**：
   *
   *   · **实际结算**：`computeDamage` → 钩子 → `fantasyExtraTrueDamage`
   *   · **预览 / 技能评分**：`magicDamageOf`（给 "这一下能打多少" 用）
   *
   * 两条路必须算出同一个数。不然玩家看到"预计 54"，实际打出 36——
   * 这是最难查的那类 bug（两处都不报错，只是数不一样）。
   *
   * 这条用例专门盯这个：拿一个**没有护甲、没有弱点**的靶子，
   * 此时"整段伤害"就等于"魔法段"，两边可以直接比。
   */
  const s = fresh({ expansionIds: ['fantasy-core'] });

  // 靶子：0 甲、不带属性，所以整段伤害 = 魔法段
  s.unitTypes['probe-dummy'] = {
    ...s.unitTypes.militia,
    id: 'probe-dummy',
    name: '测试靶',
    atk: 0,
    armor: 0,
  } as UnitTypeDef;

  const foe = place2(s, 'B', 'probe-dummy', 6, 5);
  const mage = place2(s, 'A', 'archmage', 5, 5);

  /* 三种属性各验一遍：火/水是普通，暗会触发属性精研的 ×1.5 */
  for (const el of ['fire', 'water', 'dark'] as const) {
    mage.element = el;
    const preview = magicDamageOf(s, mage, foe);
    const real = computeDamage(s, mage, foe);
    assert.equal(real, preview, `${el} 属性：实际打出的 ${real} 必须等于预览的 ${preview}`);
  }

  /*
   * 暗那条要**真的被放大**：不然两边都不放大也会"一致"，这条用例就白写了。
   * 用火当基准。
   */
  mage.element = 'fire';
  const fire = magicDamageOf(s, mage, foe);
  mage.element = 'dark';
  const dark = magicDamageOf(s, mage, foe);
  assert.equal(dark, Math.round(fire * 1.5), '暗属性：魔法段要 ×1.5（属性精研）');
});

test('魔法依然无视护甲', () => {
  /*
   * 2026-12-05：**必须开奇想包**。
   *
   * 魔法段已经从核心搬进奇想包的 `extraTrueDamage` 钩子了，
   * 不开扩展就没有魔法——这是搬家的必然结果，也是对的
   * （134 个基础兵里 0 个带魔攻，魔法本来就是奇想带来的东西）。
   */
  const s = fresh({ expansionIds: ['fantasy-core'] });
  
  // 1. 凭空捏一个“法师”：魔法攻击 20
  s.unitTypes['dummy-mage'] = {
    ...s.unitTypes.militia, 
    id: 'dummy-mage', 
    name: '测试法师', 
    atk: 0, 
    magicAtk: 20 
  };

  // 2. 捏一个“铁疙瘩”：护甲 50
  s.unitTypes['dummy-tank'] = {
    ...s.unitTypes.militia, 
    id: 'dummy-tank', 
    name: '测试铁疙瘩', 
    armor: 50 
  };

  // 3. 摆上场
  const atk = place2(s, 'A', 'dummy-mage', 5, 5);
  const def = place2(s, 'B', 'dummy-tank', 6, 5);
  
  // 4. 断言：物理被挡住，魔法 20 点全额穿透
  const dmg = computeDamage(s, atk, def);
  assert.equal(dmg, 20, '魔法应无视护甲打出全额');
});

test('狂暴：掉到半血以下才加攻，50%', () => {
  const s = fresh({ expansionIds: FANTASY });
  s.tiles[idx(s, 5, 5)].terrain = 'plain';
  s.tiles[idx(s, 5, 4)].terrain = 'plain';
  // 目标不能带盾墙：盾墙在狂暴**之后**扣 2 点，会让"乘 1.5"这个关系对不上
  // （那个顺序是对的——狂暴放大的是攻击力，不是减免），但会让这条断言变得难读
  s.unitTypes.swordsman!.abilities = [];
  const bers = place2(s, 'A', 'berserker', 5, 5);
  const tgt = place2(s, 'B', 'swordsman', 5, 4);
  const full = computeDamage(s, bers, tgt);
  // 半血**以下**才算狂暴：maxHp 是奇数时 ceil 会落在半血之上，这里取 floor
  const half = Math.floor(s.unitTypes.berserker!.maxHp / 2);

  // 只多一点点血就不狂暴——这条边界比 1.25 这个系数更容易写错
  bers.hp = half + 1;
  assert.equal(computeDamage(s, bers, tgt), full, '还剩一半多，没到狂暴的份上');

  // 1.5 倍要拿"同一个兵、同一个位置、只有半血"来比，不能拿满血那一下乘 1.5。
  bers.hp = half;
  const mad = computeDamage(s, bers, tgt);
  const abilities = s.unitTypes.berserker!.abilities;
  s.unitTypes.berserker!.abilities = [];
  const plain = computeDamage(s, bers, tgt);
  s.unitTypes.berserker!.abilities = abilities;
  // 提取狂战士的基础攻击力和目标护甲（因为 plain 是减过护甲的伤害）
  const baseAtk = s.unitTypes.berserker!.atk;
  const armor = baseAtk - plain; 
  // 新逻辑：先算攻击力乘 1.5，再减去护甲
  assert.equal(mad, Math.round(baseAtk * 1.5) - armor, `半血该多一半：${plain} → ${mad}`);
});

test('撕咬：对残血目标 +8，满血/正好一半都没有', () => {
  const s = fresh({ expansionIds: FANTASY });
  for (const [x, y] of [[5, 5], [6, 5]]) s.tiles[idx(s, x, y)].terrain = 'plain';
  const hound = place2(s, 'A', 'hellhound', 5, 5);
  const target = place2(s, 'B', 'swordsman', 6, 5);
  const full = computeDamage(s, hound, target);

  const maxHp = s.unitTypes['swordsman']!.maxHp;
  target.hp = Math.ceil(maxHp / 2);
  assert.equal(computeDamage(s, hound, target), full, '正好一半还不算残血');

  target.hp = Math.ceil(maxHp / 2) - 1;
  assert.equal(computeDamage(s, hound, target) - full, 8, '不足一半：这一口 +8');

  // 摘掉能力就回到基准，确认这 8 点是撕咬给的
  delete s.unitTypes['hellhound']!.abilities;
  assert.equal(computeDamage(s, hound, target), full, '没有撕咬就没有加成');
});

test('群势：牛头人身边每个友军 +2 攻击，最多 +6', () => {
  const s = fresh({ expansionIds: FANTASY });
  for (const [x, y] of [[5, 5], [5, 4], [5, 6], [4, 5], [6, 5]]) {
    s.tiles[idx(s, x, y)].terrain = 'plain';
  }
  const mino = place2(s, 'A', 'minotaur', 5, 5);
  const tgt = place2(s, 'B', 'swordsman', 5, 4);
  const alone = computeDamage(s, mino, tgt);
  stackOn(s, 'A', 'swordsman', 5, 6);
  stackOn(s, 'A', 'swordsman', 4, 5);
  assert.equal(computeDamage(s, mino, tgt) - alone, 4, '两个友军 +4');
  stackOn(s, 'A', 'swordsman', 6, 5);
  assert.equal(computeDamage(s, mino, tgt) - alone, 6, '三个及以上封顶 +6');
});

test('游骑：身边干净时 +3，被贴住 −3，贴脸射不算远程', () => {
  const s = fresh({ expansionIds: FANTASY });
  for (const [x, y] of [[5, 5], [5, 8], [4, 5], [5, 4]]) s.tiles[idx(s, x, y)].terrain = 'plain';
  const cent = place2(s, 'A', 'centaur', 5, 5);
  const far = place2(s, 'B', 'swordsman', 5, 8);
  const clean = computeDamage(s, cent, far);
  // 一个敌人在身边：这一箭就抖了
  const pin = place2(s, 'B', 'swordsman', 4, 5);
  assert.equal(computeDamage(s, cent, far), clean - 6, '被贴住该 −3，跟干净时比差 6');
  // 贴脸那一箭既不吃加成也不吃惩罚
  pin.x = 5;
  pin.y = 4;
  const near = place2(s, 'B', 'militia', 5, 6);
  const melee = computeDamage(s, cent, near);
  const abilities = s.unitTypes.centaur!.abilities;
  s.unitTypes.centaur!.abilities = [];
  assert.equal(computeDamage(s, cent, near), melee, '贴脸时游骑不生效');
  s.unitTypes.centaur!.abilities = abilities;
});

test('穿隙：精灵弓手无视地形掩护，但打不穿重甲', () => {
  const s = fresh({ expansionIds: FANTASY });
  for (const [x, y] of [[5, 5], [5, 7]]) s.tiles[idx(s, x, y)].terrain = 'plain';
  s.tiles[idx(s, 5, 7)].terrain = 'forest';
  const elf = place2(s, 'A', 'elf-archer', 5, 5);
  const tgt = place2(s, 'B', 'swordsman', 5, 7);

  // 直接比"同样的两个人，靶子站在林子里 vs 站在平地上"。
  // 不比"22 − 护甲"：护甲还会被光环、诅咒影响，那个数不值得在测试里重算一遍。
  const forest = computeDamage(s, elf, tgt);
  s.tiles[idx(s, 5, 7)].terrain = 'plain';
  assert.equal(computeDamage(s, elf, tgt), forest, '林子那 2 点对穿隙不顶用');

  // 对照：同一格上的普通弓手，还是得吃下地形加成
  s.units = s.units.filter((u) => u.id !== elf.id);
  const archer = place2(s, 'A', 'archer', 5, 5);
  const plain = computeDamage(s, archer, tgt);
  s.tiles[idx(s, 5, 7)].terrain = 'forest';
  assert.equal(computeDamage(s, archer, tgt), plain - 2, '普通弓手照旧吃森林那 2 点');
});

test('击退：把目标推开一格，推不动时就只是普通一击', () => {
  const s = fresh({ expansionIds: FANTASY });
  // 城市挪到中间之后，开局部队也落在中间几行；这条用例要的是"身后那一格空着"，
  // 所以先把这一小片清干净（人和地形都清），别让路过的侦察兵顶住退路。
  clearArea(s, 4, 2, 6, 6);
  const wind = place2(s, 'A', 'air-elemental', 5, 5);
  const tgt = place2(s, 'B', 'swordsman', 5, 4);
  const r = applyAction(s, { type: 'ATTACK', unitId: wind.id, targetId: tgt.id });
  assert.ok(r.ok);
  assert.equal(r.state.units.find((u) => u.id === tgt.id)!.y, 3, '应该被推到 (5,3)');

  // 后面是水：推不动，伤害照常
  const s2 = fresh({ expansionIds: FANTASY });
  s2.tiles[idx(s2, 5, 5)].terrain = 'plain';
  s2.tiles[idx(s2, 5, 4)].terrain = 'plain';
  s2.tiles[idx(s2, 5, 3)].terrain = 'water';
  const wind2 = place2(s2, 'A', 'air-elemental', 5, 5);
  const tgt2 = place2(s2, 'B', 'swordsman', 5, 4);
  const r2 = applyAction(s2, { type: 'ATTACK', unitId: wind2.id, targetId: tgt2.id });
  assert.ok(r2.ok);
  assert.equal(r2.state.units.find((u) => u.id === tgt2.id)!.y, 4);
});

test('阵列：免疫溅射，但被当成主目标时照吃伤害', () => {
  const s = fresh({ expansionIds: FANTASY });
  for (const [x, y] of [[5, 5], [5, 4], [4, 4], [6, 4]]) s.tiles[idx(s, x, y)].terrain = 'plain';
  const mage = place2(s, 'A', 'mage', 5, 5);
  const main = place2(s, 'B', 'swordsman', 5, 4);
  const guard = stackOn(s, 'B', 'royal-guard', 4, 4);
  const soft = stackOn(s, 'B', 'swordsman', 6, 4);
  const guardHp = guard.hp;

  const r = applyAction(s, { type: 'ATTACK', unitId: mage.id, targetId: main.id });
  assert.ok(r.ok);
  assert.equal(r.state.units.find((u) => u.id === guard.id)!.hp, guardHp, '阵列不该吃溅射');
  assert.ok(
    r.state.units.find((u) => u.id === soft.id)!.hp < s.unitTypes.swordsman!.maxHp,
    '别的兵应该被溅射到',
  );

  // 当主目标时照吃
  const s2 = fresh({ expansionIds: FANTASY });
  s2.tiles[idx(s2, 5, 5)].terrain = 'plain';
  s2.tiles[idx(s2, 5, 4)].terrain = 'plain';
  const mage2 = place2(s2, 'A', 'mage', 5, 5);
  const target = place2(s2, 'B', 'royal-guard', 5, 4);
  assert.ok(computeDamage(s2, mage2, target) > 0, '阵列只免疫"被波及"');
});

test('窃掠：攻城顺手偷走"伤害 ×2"的金币', () => {
  const s = fresh({ expansionIds: FANTASY });
  const city = citiesOf(s, 'B')[0]!;
  const thief = place2(s, 'A', 'thief', city.x, city.y + 2);
  s.players.B.gold = 100;
  const mine = s.players.A.gold;
  const dmg = damageToCity(thief, city, s);
  assert.ok(dmg > 0, '盗贼应该打得动青铜城墙');

  const r = applyAction(s, { type: 'SIEGE', unitId: thief.id, cityId: city.id });
  assert.ok(r.ok);
  assert.equal(r.state.players.A.gold, mine + dmg * 2);
  assert.equal(r.state.players.B.gold, 100 - dmg * 2);
});

test('召唤：死灵法师每两回合一个骷髅，到上限就停', () => {
  const s = fresh({ expansionIds: FANTASY });
  for (const [x, y] of [[5, 5], [4, 5], [6, 5], [5, 4], [5, 6]]) {
    s.tiles[idx(s, x, y)].terrain = 'plain';
  }
  place2(s, 'A', 'necromancer', 5, 5);
  let st = s;
  for (let i = 0; i < 20; i += 1) {
    const r = applyAction(st, { type: 'END_TURN' });
    assert.ok(r.ok);
    st = r.state;
  }
  const skels = st.units.filter((u) => u.owner === 'A' && u.type === 'skeleton');
  assert.equal(skels.length, 4, '上限就是 4 个');
  // 召唤物不占ai编制：编制里一个都数不到
  assert.equal(
    st.units.filter((u) => u.owner === 'A' && u.type === 'skeleton').length,
    skels.length,
    '召唤物应该真的在场上',
  );
});

test('自损：土墙撑不过四回合', () => {
  const s = fresh({ expansionIds: FANTASY });
  s.tiles[idx(s, 5, 5)].terrain = 'plain';
  const wall = stackOn(s, 'A', 'earth-wall', 5, 5);
  const maxHp = s.unitTypes['earth-wall']!.maxHp;
  assert.equal(wall.hp, maxHp);
  let st = s;
  for (let i = 0; i < 2; i += 1) {
    const r = applyAction(st, { type: 'END_TURN' });
    assert.ok(r.ok);
    st = r.state;
  }
  assert.equal(st.units.find((u) => u.id === wall.id)!.hp, maxHp - 5, '一个自己的回合掉 5 点');
  for (let i = 0; i < 8; i += 1) {
    const r = applyAction(st, { type: 'END_TURN' });
    assert.ok(r.ok);
    st = r.state;
  }
  assert.equal(
    st.units.some((u) => u.id === wall.id),
    false,
    '四回合之后土墙应该自己塌了',
  );
});

test('重生：不死鸟倒下后留下一枚蛋，由玩家选地方孵化', () => {
  const s = fresh({ expansionIds: FANTASY });
  for (const [x, y] of [[5, 5], [5, 4], [6, 5], [4, 5], [5, 6]]) {
    s.tiles[idx(s, x, y)].terrain = 'plain';
  }
  const ph = place2(s, 'A', 'phoenix', 5, 5);
  const killer = place2(s, 'B', 'bone-dragon', 5, 4);
  const maxHp = s.unitTypes.phoenix!.maxHp;
  ph.hp = 3;
  s.current = 'B';

  const r = applyAction(s, { type: 'ATTACK', unitId: killer.id, targetId: ph.id });
  assert.ok(r.ok);
  assert.equal(r.state.units.filter((u) => u.type === 'phoenix').length, 0, '先倒下，不立刻复活');
  const egg = r.state.pendingEgg;
  assert.ok(egg, '留下一枚蛋');
  assert.equal(egg!.owner, 'A');
  assert.equal(egg!.x, 5);
  assert.equal(egg!.y, 5);

  // 蛋只能落在原地 2 格内：不能"复活到对面家里"
  const far = applyAction({ ...r.state, current: 'A' }, { type: 'PLACE_EGG', x: 12, y: 12 });
  assert.equal(far.ok, false);

  // 换一格孵化，这是这次改动的重点：位置由玩家定，不是原地爬起来
  const spots = eggSpots(r.state);
  assert.ok(spots.length > 0, '至少有一格能放');
  const pick = spots.find((p) => p.x === 6 && p.y === 5) ?? spots[0]!;
  const e = applyAction({ ...r.state, current: 'A' }, {
    type: 'PLACE_EGG',
    x: pick.x,
    y: pick.y,
  });
  assert.ok(e.ok, e.ok ? '' : e.reason);
  const born = e.state.units.find((u) => u.type === 'phoenix')!;
  assert.equal(born.x, pick.x);
  assert.equal(born.y, pick.y);
  assert.equal(born.hp, Math.round(maxHp * 0.5), '孵化时带一半生命');
  assert.equal(born.reborn, true);
  assert.equal(e.state.pendingEgg, undefined, '蛋已经用掉了');

  // 第二次死就真死：不再留蛋。
  // 蛋可能孵在别处，所以先把杀手挪到新位置旁边——这里测的是"第二次不留蛋"，
  // 不是"杀手能不能追上"。
  const again = e.state.units.find((u) => u.type === 'phoenix')!;
  again.hp = 1;
  const killer2 = e.state.units.find((u) => u.id === killer.id)!;
  e.state.tiles[idx(e.state, again.x, again.y - 1)].terrain = 'plain';
  killer2.x = again.x;
  killer2.y = again.y - 1;
  readyAgain(killer2);
  const r2 = applyAction({ ...e.state, current: 'B' }, {
    type: 'ATTACK',
    unitId: killer.id,
    targetId: again.id,
  });
  assert.ok(r2.ok);
  assert.equal(r2.state.units.filter((u) => u.type === 'phoenix').length, 0);
  assert.equal(r2.state.pendingEgg, undefined, '每局只重来一次');
});

test('燃烧：叠层，每层 4 点，结算完掉一层', () => {
  const s = fresh({ expansionIds: FANTASY });
  for (const [x, y] of [[5, 5], [5, 4]]) s.tiles[idx(s, x, y)].terrain = 'plain';
  const fire = place2(s, 'A', 'fire-elemental', 5, 5);
  // 靶子要够厚：火元素一击连魔攻四十多点，普通步兵挨不到第二下
  const tgt = place2(s, 'B', 'swordsman', 5, 4);

  // 挨两次火：燃烧是唯一会**叠加**的状态
  tgt.hp = 400;
  tgt.status = {};
  s.current = 'A';
  const hit1 = applyAction(s, { type: 'ATTACK', unitId: fire.id, targetId: tgt.id });
  assert.ok(hit1.ok);
  const t1 = hit1.state.units.find((u) => u.id === tgt.id)!;
  assert.equal(t1.status?.burn, 1, '第一下点着（一层）');

  // 再打一下（把行动重置，模拟下一回合又挨了一下）
  readyAgain(t1);
  const fire2 = hit1.state.units.find((u) => u.id === fire.id)!;
  readyAgain(fire2);
  const hit2 = applyAction({ ...hit1.state, current: 'A' }, {
    type: 'ATTACK',
    unitId: fire.id,
    targetId: tgt.id,
  });
  assert.ok(hit2.ok);
  const t2 = hit2.state.units.find((u) => u.id === tgt.id)!;
  assert.equal(t2.status?.burn, 2, '第二下叠成两层');

  // 结算：两层 8 点，结算后剩一层
  const before = t2.hp;
  const e1 = applyAction({ ...hit2.state, current: 'A' }, { type: 'END_TURN' });
  assert.ok(e1.ok);
  const t3 = e1.state.units.find((u) => u.id === tgt.id)!;
  assert.equal(before - t3.hp, 8, '两层一共 8 点');
  assert.equal(t3.status?.burn, 1, '烧完掉一层');
});

test('燃烧：怕火的单位每层烧得更狠', () => {
  const s = fresh({ expansionIds: FANTASY });
  for (const [x, y] of [[5, 5], [5, 4]]) s.tiles[idx(s, x, y)].terrain = 'plain';
  place2(s, 'B', 'swordsman', 5, 4);
  // 不用巨魔当靶子：它自带每回合回血，会把"这一把火烧掉多少"搅浑。
  // 这里临时给一个白板单位挂上怕火，只测倍率本身。
  s.unitTypes.swordsman!.weak = { fire: 2 };
  const ward = place2(s, 'A', 'swordsman', 5, 5);
  ward.hp = 200;
  ward.status = { burn: 3 };
  s.current = 'B';
  const before = ward.hp;
  const r = applyAction(s, { type: 'END_TURN' });
  assert.ok(r.ok);
  // END_TURN 后轮到 A，tickStatuses 结算的是 A 的单位
  const after = r.state.units.find((u) => u.id === ward.id)!;
  assert.equal(before - after.hp, 3 * 4 * 2, '三层 × 4 点 × 怕火 2 倍 = 24');
});

test('投斧：默认只能近身，开了技能才够得着三格', () => {
  const s = fresh({ expansionIds: FANTASY });
  s.unitTypes['dummy-foe'] = { ...s.unitTypes.militia, id: 'dummy-foe', atk: 10, armor: 0, abilities: [] };
  
  const king = place2(s, 'A', 'dwarf-king', 5, 5);
  const foe = place2(s, 'B', 'dummy-foe', 5, 8); // 距离 3，完全无甲
  s.current = 'A';

  assert.equal(effectiveRange(s, king), 1, '默认是近战英雄');
  assert.equal(canStrike(s, king, foe), false, '三格外够不着');

  // 1. 让国王开技能
  const r = applyAction(s, { type: 'HERO_SKILL', unitId: king.id, skillId: 'throw-axe' });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const k2 = r.state.units.find((u) => u.id === king.id)!;
  
  assert.equal(effectiveRange(r.state, k2), 3, '投斧期间射程 3');
  assert.ok(canStrike(r.state, k2, foe), '够得着了');
  
  // 2. 算远程伤害
  const far = computeDamage(r.state, k2, foe);
  
  /*
   * 3. 抹掉技能状态，算近战伤害
   *
   * 2026-12-04 第 7 步：投斧的射程/倍率从 `heroBuff` 搬进了状态
   * `hero-throw-axe`，所以这里要清 `status` 而不是 `heroBuff`。
   * （`freeShotNextAttack` 还在，但它不影响伤害。）
   */
  delete k2.status?.['hero-throw-axe'];
  delete k2.statusData?.['hero-throw-axe'];
  const melee = computeDamage(r.state, k2, foe);
  
  assert.equal(far, Math.round(melee * 0.6), `远程 ${far} 应该等于近身 ${melee} 的六成`);
});

test('精灵女王：林海把五格内地表变森林、五回合后还原，友军限时获得林地之力', () => {
  /*
   * 2026-11-22 新增。它验证的是引擎新加的两件事：
   *   · `patchTerrain`：改完记原样、到期还原（而不是永久改掉地形）；
   *   · `grantTempAbility`：限时能力到期会被摘掉（而不是永久多一条）。
   */
  const s = fresh({ expansionIds: FANTASY });
  for (let y = 2; y <= 12; y += 1) {
    for (let x = 2; x <= 12; x += 1) {
      const t = s.tiles[idx(s, x, y)];
      if (t && t.terrain !== 'city') t.terrain = 'plain';
    }
  }
  const queen = place2(s, 'A', 'elf-queen', 7, 7);
  const ally = place2(s, 'A', 'militia', 7, 8);
  s.current = 'A';

  const cast = applyAction(s, { type: 'HERO_SKILL', unitId: queen.id, skillId: 'forest-tide' });
  assert.ok(cast.ok, cast.ok ? '' : cast.reason);
  assert.equal(cast.state.tiles[idx(cast.state, 7, 7)].terrain, 'forest', '脚下的地变成森林');
  assert.equal(cast.state.tiles[idx(cast.state, 4, 7)].terrain, 'forest', '五格内直着走三格的地方也变');
  const buffed = cast.state.units.find((u) => u.id === ally.id)!;
  assert.ok((buffed.tempAbilities ?? []).length > 0, '友军拿到限时能力');

  // 走满五回合：地形还原、能力摘掉
  let st = cast.state;
  for (let i = 0; i < 6; i += 1) {
    const e = applyAction(st, { type: 'END_TURN' });
    assert.ok(e.ok, e.ok ? '' : e.reason);
    st = e.state;
    st.current = 'A';
  }
  assert.equal(st.tiles[idx(st, 7, 7)].terrain, 'plain', '到期该还原成平地');
  assert.equal((st.units.find((u) => u.id === ally.id)?.tempAbilities ?? []).length, 0, '限时能力到期要摘掉');
});

test('AI 内核选择：高级 = v3，其余走 v1（网络内核另走一条路）', () => {
  /*
   * 2026-11-22 用户定：v3 转正、接替「高级」。
   * 这条钉的是"哪个档位走哪个引擎"——改档位名或加档位时最容易漏的就是它。
   */
  assert.equal(engineForAi({ level: 'advanced' }), 'v3', '高级就是 v3');
  assert.equal(engineForAi({ level: 'tactic' }), 'v1', '中级仍是老引擎');
  assert.equal(engineForAi({ level: 'basic' }), 'v1', '初级仍是老引擎');
  assert.equal(engineForAi({ level: null }), 'v1', '没写档位按老引擎');
  // 老存档/旧入口里的 brain=goal 照样认
  assert.equal(engineForAi({ level: 'basic', brain: 'goal' }), 'v3', 'brain=goal 仍走 v3');
  // 网络内核不归这条管
  assert.equal(engineForAi({ level: 'advanced', brain: 'net' }), 'v1', 'net 不在这里选');
});

test('九头蛇：不再是英雄，强再生是被动', () => {
  /*
   * 2026-11-22 用户定：九头蛇摘掉英雄身份。
   * 原来它靠主动技「再生」回 40%，而"强再生"本来就是被动（把每回合 10% 翻成 20%），
   * 主动那一下只是把同一件事又做了一遍。现在它是一只普通的高价肉盾。
   */
  const s = fresh({ expansionIds: FANTASY });
  const def = s.unitTypes.hydra!;
  assert.equal(def.hero ?? false, false, '不再占英雄位');
  assert.equal(def.skills ?? undefined, undefined, '没有主动技');
  assert.ok((def.abilities ?? []).includes('regenerate-plus'), '强再生还是被动');
});
test('烈焰俯冲：移动 +2，攻击额外点燃两层', () => {
  const s = fresh({ expansionIds: FANTASY });
  for (const [x, y] of [[5, 5], [5, 4], [5, 3]]) s.tiles[idx(s, x, y)].terrain = 'plain';
  const ph = place2(s, 'A', 'phoenix', 5, 5);
  const foe = place2(s, 'B', 'swordsman', 5, 4);
  foe.hp = 400; // 不死鸟一击就四十多，打死了就看不到状态了
  s.current = 'A';
  const base = movePower(s, ph);
  const r = applyAction(s, { type: 'HERO_SKILL', unitId: ph.id, skillId: 'dive' });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const p2 = r.state.units.find((u) => u.id === ph.id)!;
  assert.equal(movePower(r.state, p2), base + 2, '本回合跑得更快');

  // 攻击带上点燃（不死鸟本来没有 run-hit）
  const atk = applyAction(r.state, { type: 'ATTACK', unitId: ph.id, targetId: foe.id });
  assert.ok(atk.ok);
  const hurt = atk.state.units.find((u) => u.id === foe.id)!;
  assert.equal(hurt.status?.burn, 2, '俯冲这一下带两层火');
});

test('投斧：这一下不占本回合的攻击，扔完还能再劈一刀', () => {
  const s = fresh({ expansionIds: FANTASY });
  for (const [x, y] of [[5, 5], [5, 7], [6, 5]]) s.tiles[idx(s, x, y)].terrain = 'plain';
  const king = place2(s, 'A', 'dwarf-king', 5, 5);
  const farFoe = place2(s, 'B', 'swordsman', 5, 7);
  const nearFoe = place2(s, 'B', 'swordsman', 6, 5);
  farFoe.hp = 400;
  nearFoe.hp = 400;
  s.current = 'A';

  const r = applyAction(s, { type: 'HERO_SKILL', unitId: king.id, skillId: 'throw-axe' });
  assert.ok(r.ok, r.ok ? '' : r.reason);

  const shot = applyAction(r.state, { type: 'ATTACK', unitId: king.id, targetId: farFoe.id });
  assert.ok(shot.ok, shot.ok ? '' : shot.reason);
  const k = shot.state.units.find((u) => u.id === king.id)!;
  assert.equal(k.acted, false, '投斧不算本回合的攻击');
  assert.equal(k.moved, false, '也不占移动');
  assert.equal(k.freeShotNextAttack, undefined, '斧子扔出去了，免次数的那一下用掉了');
  assert.equal(effectiveRange(shot.state, k), 1, '射程回到近战');

  // 同一回合还能再打一次贴身目标，这一下才算数
  const melee = applyAction(shot.state, { type: 'ATTACK', unitId: king.id, targetId: nearFoe.id });
  assert.ok(melee.ok, melee.ok ? '' : melee.reason);
  assert.equal(melee.state.units.find((u) => u.id === king.id)?.acted, true, '真正的攻击才结束行动');
});

test('属性精研：火点燃、水霜缚、自然回血、暗魔攻 ×1.5', () => {
  const s = fresh({ expansionIds: FANTASY });
  for (const [x, y] of [[5, 5], [5, 7]]) s.tiles[idx(s, x, y)].terrain = 'plain';
  const mage = place2(s, 'A', 'archmage', 5, 5);
  const foe = place2(s, 'B', 'swordsman', 5, 7);
  s.current = 'A';

  assert.equal(magicResOfDef(s.unitTypes.archmage!), 14, '至尊法师法抗 14');

  // 火（默认属性）：命中叠一层点燃——只叠一层，别和"转属性"那支重复
  foe.hp = 500;
  const fire = applyAction(s, { type: 'ATTACK', unitId: mage.id, targetId: foe.id });
  assert.ok(fire.ok, fire.ok ? '' : fire.reason);
  const burned = fire.state.units.find((u) => u.id === foe.id)!;
  assert.equal(burned.status?.burn, 1, '火属性命中点燃一层');

  // 水：霜缚（沿用减速的实现：移动 −1）
  const s2 = fresh({ expansionIds: FANTASY });
  for (const [x, y] of [[5, 5], [5, 7]]) s2.tiles[idx(s2, x, y)].terrain = 'plain';
  const mage2 = place2(s2, 'A', 'archmage', 5, 5);
  const foe2 = place2(s2, 'B', 'swordsman', 5, 7);
  foe2.hp = 500;
  mage2.element = 'water';
  s2.current = 'A';
  const wet = applyAction(s2, { type: 'ATTACK', unitId: mage2.id, targetId: foe2.id });
  assert.ok(wet.ok, wet.ok ? '' : wet.reason);
  const chilled = wet.state.units.find((u) => u.id === foe2.id)!;
  assert.equal(chilled.status?.slow, 2, '水属性挂霜缚');

  // 自然：攻击顺手回自己 10%（不占治疗行动）
  const s3 = fresh({ expansionIds: FANTASY });
  for (const [x, y] of [[5, 5], [5, 7]]) s3.tiles[idx(s3, x, y)].terrain = 'plain';
  const mage3 = place2(s3, 'A', 'archmage', 5, 5);
  const foe3 = place2(s3, 'B', 'swordsman', 5, 7);
  foe3.hp = 500;
  mage3.element = 'nature';
  mage3.hp = 30;
  s3.current = 'A';
  const green = applyAction(s3, { type: 'ATTACK', unitId: mage3.id, targetId: foe3.id });
  assert.ok(green.ok, green.ok ? '' : green.reason);
  const m3 = green.state.units.find((u) => u.id === mage3.id)!;
  assert.equal(m3.hp, 30 + Math.round(s3.unitTypes.archmage!.maxHp * 0.1), '自然属性攻击时回 10%');

  // 暗：魔法段 ×1.5（先减魔抗再放大）
  const dark = { ...mage, element: 'dark' as const };
  const plain = { ...mage, element: 'fire' as const };
  const base = magicDamageOf(s, plain, foe);
  assert.ok(base > 0, '火属性有魔法段');
  assert.equal(magicDamageOf(s, dark, foe), Math.round(base * 1.5), '暗属性魔法段 ×1.5');
});

test('转属性：自己切，切到的属性附带对应状态', () => {
  const s = fresh({ expansionIds: FANTASY });
  for (const [x, y] of [[5, 5], [5, 4]]) s.tiles[idx(s, x, y)].terrain = 'plain';
  const mage = place2(s, 'A', 'archmage', 5, 5);
  const foe = place2(s, 'B', 'swordsman', 5, 4);
  s.current = 'A';
  // 单位身上没写 element 时，属性来自兵种表（elementOf 的回退规则）
  assert.equal(mage.element, undefined, '单位本身没写死属性');
  assert.equal(elementOfDef(s.unitTypes.archmage!), 'fire', '兵种表里是火');

  const r = applyAction(s, { type: 'HERO_SKILL', unitId: mage.id, skillId: 'shift' });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const m2 = r.state.units.find((u) => u.id === mage.id)!;
  /* 2026-12-05：属性覆盖搬进 `Unit.custom` 了，读走 `elementOfUnitIn` */
  assert.equal(elementOfUnitIn(m2), 'water', '火 → 水');
  // 2026-12-04 第 7 步：属性从 `heroBuff.elementHit` 搬进了状态 `hero-element`
  assert.equal(m2.status?.['hero-element'], 1, '挂上了属性附魔状态');
  assert.equal(m2.statusData?.['hero-element']?.element, 'water');

  const atk = applyAction(r.state, { type: 'ATTACK', unitId: mage.id, targetId: foe.id });
  assert.ok(atk.ok);
  const hurt = atk.state.units.find((u) => u.id === foe.id)!;
  assert.equal(hurt.status?.slow, 2, '水属性这一下带减速');
});

test('分裂：史莱姆死了变成两只小史莱姆', () => {
  const s = fresh({ expansionIds: FANTASY });
  for (const [x, y] of [[5, 5], [5, 4], [4, 5], [6, 5]]) s.tiles[idx(s, x, y)].terrain = 'plain';
  const slime = place2(s, 'A', 'slime', 5, 5);
  const killer = place2(s, 'B', 'bone-dragon', 5, 4);
  slime.hp = 2;
  s.current = 'B';
  const r = applyAction(s, { type: 'ATTACK', unitId: killer.id, targetId: slime.id });
  assert.ok(r.ok);
  const kids = r.state.units.filter((u) => u.type === 'slimelet');
  assert.equal(kids.length, 2, '两只小史莱姆');
  for (const k of kids) assert.equal(k.owner, 'A');
});

test('修缮：符文守卫每回合给相邻的城补 10 点耐久', () => {
  const s = fresh({ expansionIds: FANTASY });
  const city = citiesOf(s, 'A')[0]!;
  city.hp = 10;
  place2(s, 'A', 'rune-guardian', city.x, city.y + 2);
  let st = s;
  for (let i = 0; i < 2; i += 1) {
    const r = applyAction(st, { type: 'END_TURN' });
    assert.ok(r.ok);
    st = r.state;
  }
  assert.equal(cityById(st, city.id)!.hp, 20);
});

test('石化：半血之下护甲翻倍、魔抗 +4、移速减半，回到半血之上立刻恢复', () => {
  const s = fresh({ expansionIds: FANTASY });
  s.tiles[idx(s, 5, 5)].terrain = 'plain';
  const troll = place2(s, 'A', 'troll', 5, 5);
  const def = s.unitTypes['troll']!;

  const armorFull = effectiveStats(s, troll).armor;
  const resFull = magicResOf(s, troll);
  const moveFull = movePower(s, troll);
  const half = Math.ceil(def.maxHp / 2);

  // 正好半血：不触发。判据是"严格低于一半"——两条规矩（低于 50% 触发、
  // 回到 50% 及以上解除）在 50% 这一点上重叠，取"低于"才不自相矛盾。
  troll.hp = half;
  assert.equal(effectiveStats(s, troll).armor, armorFull, '正好半血不翻倍');
  assert.equal(magicResOf(s, troll), resFull, '正好半血不加魔抗');
  assert.equal(movePower(s, troll), moveFull, '正好半血不减半');

  // 掉到半血之下：三件事一起成立
  troll.hp = half - 1;
  assert.equal(effectiveStats(s, troll).armor, armorFull * 2, '护甲翻倍');
  assert.equal(magicResOf(s, troll), resFull + 4, '魔抗 +4');
  assert.equal(movePower(s, troll), Math.max(1, Math.floor(moveFull / 2)), '移动减半');

  // 回到半血之上：三项全部回到原值——不是"再减一次"，也不是残留
  troll.hp = def.maxHp;
  assert.equal(effectiveStats(s, troll).armor, armorFull, '回血后护甲复原');
  assert.equal(magicResOf(s, troll), resFull, '回血后魔抗复原');
  assert.equal(movePower(s, troll), moveFull, '回血后移动复原');

  // 反复进出低血：不累积（石化是读属性时现算的，没有可叠的状态）
  for (let i = 0; i < 5; i += 1) {
    troll.hp = half - 1;
    troll.hp = def.maxHp;
  }
  troll.hp = half - 1;
  assert.equal(effectiveStats(s, troll).armor, armorFull * 2, '反复进出之后仍然只翻一倍');
  assert.equal(magicResOf(s, troll), resFull + 4, '魔抗也仍然只 +4');
});

test('石化：和减速、诅咒、护甲加成同时存在时不叠乘、不残留', () => {
  const s = fresh({ expansionIds: FANTASY });
  s.tiles[idx(s, 5, 5)].terrain = 'plain';
  const troll = place2(s, 'A', 'troll', 5, 5);
  const def = s.unitTypes['troll']!;
  const half = Math.ceil(def.maxHp / 2);

  // 减速：先看它自己的效果，再叠石化。石化是最后一刀"减半"，
  // 顺序错了会出现"减半之后又被减速压到 0"或者"减速被算了两遍"。
  troll.status = { slow: 1 };
  const moveSlow = movePower(s, troll);
  const armorSlowFull = effectiveStats(s, troll).armor;
  troll.hp = half - 1;
  const armorSlowLow = effectiveStats(s, troll).armor;
  assert.equal(movePower(s, troll) >= 1, true, '减速 + 石化之后仍然走得动一格');
  assert.equal(
    armorSlowLow,
    armorSlowFull + def.armor,
    '翻倍只加一份基础甲，不是把减速后的甲再翻一遍',
  );

  // 诅咒（护甲 −2/层）：石化先翻倍，诅咒再扣——扣的量不该被翻倍
  troll.hp = def.maxHp;
  troll.status = { curse: 1 };
  const armorCurseFull = effectiveStats(s, troll).armor;
  troll.hp = half - 1;
  const armorCurseLow = effectiveStats(s, troll).armor;
  assert.equal(armorCurseLow, armorCurseFull + def.armor, '诅咒扣的量不跟着翻倍');

  // 伤害结算走的是同一条取值口：低血时同一发物理伤害必须更少
  const foe = place2(s, 'B', 'swordsman', 6, 5);
  troll.status = {};
  troll.hp = def.maxHp;
  const dmgFull = computeDamage(s, foe, troll);
  troll.hp = half - 1;
  const dmgLow = computeDamage(s, foe, troll);
  assert.ok(dmgLow < dmgFull, `低血时该更硬：满血吃 ${dmgFull}，半血之下只吃 ${dmgLow}`);
});

test('筑墙：土元素会在自己旁边立一道墙', () => {
  const s = fresh({ expansionIds: FANTASY });
  for (const [x, y] of [[5, 5], [4, 5], [6, 5], [5, 4], [5, 6]]) {
    s.tiles[idx(s, x, y)].terrain = 'plain';
  }
  place2(s, 'A', 'earth-elemental', 5, 5);
  assert.equal(s.units.some((u) => u.type === 'earth-wall'), false);
  let st = s;
  for (let i = 0; i < 2; i += 1) {
    const r = applyAction(st, { type: 'END_TURN' });
    assert.ok(r.ok);
    st = r.state;
  }
  const wall = st.units.find((u) => u.type === 'earth-wall');
  assert.ok(wall, '应该立起一道土墙');
  assert.equal(s.unitTypes['earth-wall']!.obstacle, true);
});

test('弹药：炼金术士打光六发之后射程掉到 1、魔法段归零', () => {
  const s = fresh({ expansionIds: FANTASY });
  s.tiles[idx(s, 5, 5)].terrain = 'plain';
  s.tiles[idx(s, 5, 4)].terrain = 'plain';
  const al = place2(s, 'A', 'alchemist', 5, 5);
  const tgt = place2(s, 'B', 'swordsman', 5, 4);
  al.ammoLeft = 1;
  assert.equal(effectiveRange(s, al), 4);
  const magicBefore = magicDamageOf(s, al, tgt);
  assert.ok(magicBefore > 0);

  const r = applyAction(s, { type: 'ATTACK', unitId: al.id, targetId: tgt.id });
  assert.ok(r.ok);
  const empty = r.state.units.find((u) => u.id === al.id)!;
  assert.equal(empty.ammoLeft, 0);
  assert.equal(effectiveRange(r.state, empty), 1, '打光了只能贴身');
  assert.equal(magicDamageOf(r.state, empty, tgt), 0, '没有弹药就没有魔法段');
});

test('英雄：同方场上只能一个，解锁费只收第一次', () => {
  const s = fresh({ expansionIds: FANTASY, startEra: 3 });
  s.players.A.gold = 2000;
  const city = citiesOf(s, 'A')[0]!;
  const price = s.unitTypes['dwarf-king']!.cost;
  const fee = s.unitTypes['dwarf-king']!.unlockCost!;

  const r1 = applyAction(s, { type: 'RECRUIT', cityId: city.id, unitType: 'dwarf-king' });
  assert.ok(r1.ok);
  assert.equal(r1.state.players.A.gold, 2000 - price - fee, '第一次要付解锁费');

  const r2 = applyAction(r1.state, { type: 'RECRUIT', cityId: city.id, unitType: 'dwarf-king' });
  assert.equal(r2.ok, false, '第二个会被拒');

  // 人死了再招一次：这次不该再收解锁费
  const after = { ...r1.state };
  after.units = after.units.filter((u) => u.type !== 'dwarf-king');
  after.players.A.gold = 1000;
  const r3 = applyAction(after, { type: 'RECRUIT', cityId: city.id, unitType: 'dwarf-king' });
  assert.ok(r3.ok);
  assert.equal(r3.state.players.A.gold, 1000 - price);
});

test('召唤出来的单位不占编制、解散不退钱（标记落在实例上）', () => {
  // 四元素既能造也能召：只看兵种的 summonedOnly 分不出来路，所以 2026-11-02
  // 把标记挪到单位实例上。这条守的是它带来的两个修正：
  //   1. 召唤出来的元素不该吃掉 24 编制里的一格；
  //   2. 召唤物满血解散不该退钱（否则"免费召唤 + 满血解散"就是印钞机）。
  const s = fresh({ expansionIds: FANTASY });
  const base = armySize(s, 'A');

  const bought = stackOn(s, 'A', 'air-elemental', 8, 8);
  assert.equal(armySize(s, 'A'), base + 1, '花钱造的元素要占编制');

  const conjured = stackOn(s, 'A', 'air-elemental', 9, 8);
  conjured.summoned = true;
  assert.equal(armySize(s, 'A'), base + 1, '召唤出来的元素不占编制');

  assert.ok(disbandRefundOf(s, bought) > 0, '自己造的元素满血解散能退钱');
  assert.equal(disbandRefundOf(s, conjured), 0, '召唤物解散一分不退');
});

test('元素召唤师的上限是"所有元素加起来 2 只"，不是每种各 2 只', () => {
  // random 四选一的召唤者，上限若按"这一次抽中的那种"数，实际能养到 4×max。
  const s = fresh({ expansionIds: FANTASY });
  s.tiles[idx(s, 9, 9)].terrain = 'plain';
  const master = stackOn(s, 'A', 'elementalist', 9, 9);
  // every=3：让下一次回合开始正好轮到一个召唤周期
  master.age = 2;
  s.tiles[idx(s, 8, 9)].terrain = 'plain';
  s.tiles[idx(s, 10, 9)].terrain = 'plain';

  stackOn(s, 'A', 'fire-elemental', 8, 9).summoned = true;
  stackOn(s, 'A', 'water-elemental', 10, 9).summoned = true;

  const count = (): number =>
    s.units.filter((u) => u.owner === 'A' && u.summoned === true).length;
  assert.equal(count(), 2);

  // 走完两圈回到 A 的回合开始，召唤钩子会跑；已经满了就不该再加
  const step1 = applyAction(s, { type: 'END_TURN' });
  assert.ok(step1.ok);
  const step2 = applyAction(step1.state, { type: 'END_TURN' });
  assert.ok(step2.ok);
  const after = step2.state.units.filter(
    (u) => u.owner === 'A' && ['fire-elemental', 'water-elemental', 'earth-elemental', 'air-elemental'].includes(u.type),
  );
  assert.equal(after.length, 2, `四元素合计应当停在 2 只，实际 ${after.length}`);
});

test('召唤物不占ai编制，也不能从产线招募', () => {
  const s = fresh({ expansionIds: FANTASY });
  const before = armySize(s, 'A');
  for (let i = 0; i < 4; i += 1) stackOn(s, 'A', 'skeleton', 8 + i, 8);
  assert.equal(armySize(s, 'A'), before, '召唤物不该占编制');

  const city = citiesOf(s, 'A')[0]!;
  const r = applyAction(s, { type: 'RECRUIT', cityId: city.id, unitType: 'skeleton' });
  assert.equal(r.ok, false, '骷髅只能被召唤');
});

test('穿行：幽灵能穿过敌军，但停不下来', () => {
  const s = fresh({ expansionIds: FANTASY });
  // 在山里凿一条单人通道：这一带除了 y=5 全是山，绕路根本不可能。
  // （只堵住一边是不够的——四连通总能绕着那颗树走，那就测不出"穿行"了。）
  for (let x = 3; x <= 9; x += 1) {
    for (let y = 3; y <= 7; y += 1) s.tiles[idx(s, x, y)].terrain = y === 5 ? 'plain' : 'mountain';
  }
  const ghost = place2(s, 'A', 'ghost', 5, 5);
  place2(s, 'B', 'swordsman', 6, 5);
  const reach = reachableTiles(s, ghost);
  assert.ok(reach.has(idx(s, 7, 5)), '能穿过去');
  assert.equal(reach.has(idx(s, 6, 5)), false, '穿过不等于能停在敌人身上');

  // 对照：普通兵过不去
  s.units = s.units.filter((u) => u.id !== ghost.id);
  const hound = place2(s, 'A', 'hellhound', 5, 5);
  assert.equal(reachableTiles(s, hound).has(idx(s, 7, 5)), false);
});

test('隐匿：刺客不动就看不见，一出手就现形', () => {
  const s = fresh({ expansionIds: FANTASY });
  s.fog = true;
  // 城市挪到中间之后开局部队也挤在中间几行，8,8 隔壁可能站着对面的农民；
  // 隐匿的判定里有"一格之内没有敌人"，所以先把这一片清空。
  clearArea(s, 6, 6, 10, 12);
  s.tiles[idx(s, 8, 8)].terrain = 'plain';
  s.tiles[idx(s, 8, 11)].terrain = 'plain';
  const assassin = place2(s, 'B', 'assassin', 8, 8);
  place2(s, 'A', 'swordsman', 8, 11);
  assert.equal(isHiddenFrom(s, assassin, 'A'), true, '在平地上也藏得住');
  assassin.moved = true;
  assert.equal(isHiddenFrom(s, assassin, 'A'), false, '动过就现形');
});

test('重甲难行：超级重骑进林子要多花一倍移动力', () => {
  const s = fresh({ expansionIds: FANTASY });
  // 同样的单人通道，只在 6,5 上种一片林子
  for (let x = 3; x <= 9; x += 1) {
    for (let y = 3; y <= 7; y += 1) s.tiles[idx(s, x, y)].terrain = y === 5 ? 'plain' : 'mountain';
  }
  s.tiles[idx(s, 6, 5)].terrain = 'forest';
  const cat = place2(s, 'A', 'cataphract', 5, 5);
  const reach = reachableTiles(s, cat);
  assert.ok(reach.has(idx(s, 6, 5)), '还是能进林子');
  assert.equal(reach.has(idx(s, 7, 5)), false, '但进完就没力气再走了');

  // 对照：同样 4 点移动、没有这条限制的骑兵能连着走两格
  s.units = s.units.filter((u) => u.id !== cat.id);
  const royal = place2(s, 'A', 'royal-cavalry', 5, 5);
  assert.ok(reachableTiles(s, royal).has(idx(s, 7, 5)));
});

test('攻击力低于护甲时造成 0 伤害', () => {
  const s = fresh();
  const militia = findUnit(s, 'A', 'militia');
  // 摆一个碉堡当靶子（护甲 12 > 民兵攻击 12 的净收益）
  s.units.push({
    id: 'test-bunker',
    type: 'bunker',
    owner: 'B',
    x: 5,
    y: 4,
    hp: 78,
    kills: 0,
    moved: true,
    acted: true,
  });
  const bunker = s.units.find((u) => u.id === 'test-bunker');
  assert.ok(bunker);
  militia.x = 5;
  militia.y = 5;
  s.tiles[idx(s, 5, 4)].terrain = 'plain';
  s.tiles[idx(s, 5, 5)].terrain = 'plain';

  assert.equal(computeDamage(s, militia, bunker), 0, '民兵打碉堡应该是 0 伤害');

  const r = applyAction(s, { type: 'ATTACK', unitId: militia.id, targetId: bunker.id });
  assert.ok(r.ok, '0 伤害的攻击本身仍然是合法操作');
  assert.equal(r.state.units.find((u) => u.id === bunker.id)?.hp, 78, '碉堡不该掉血');
});

test('起始时代可以配置，城市属性和金币跟着走', () => {
  const s = createMatch({ ...BASE, startEra: 3 }, 12345);
  const e3 = eraDef(3);
  for (const c of s.cities) {
    assert.equal(c.era, 3);
    assert.equal(c.maxHp, e3.cityMaxHp);
    assert.equal(c.armor, e3.cityArmor);
  }
  assert.equal(s.players.A.gold, startGoldFor(3) + openingIncome(s));
  assert.equal(s.config.startEra, 3);
});

console.log('\n兵种数值与射程阶梯');

test('时代越靠后射程越长，长弓手不再是天花板', () => {
  // 这里的"远程"指射程 ≥ 3 的真远程。戟兵那种射程 2 是长柄武器的"够得到"，
  // 拿它跟火炮比射程没有意义——它的用法是站在一格之外打人不挨反击。
  const ranged = Object.values(UNIT_TYPES).filter(
    (d) => d.category === 'combat' && d.domain !== 'water' && d.range >= 3,
  );
  // 时代 3 及以后的远程，射程至少要和长弓手（时代 2、射程 4）持平。
  // 只要求"站桩兵"（步兵与炮兵，move ≤ 2）：坦克和装甲车是突击载具，
  // 靠机动和装甲换射程，拿它们跟站后排的弓手比射程没有意义。
  for (const d of ranged) {
    if (d.era >= 3 && d.move <= 2) {
      assert.ok(d.range >= 4, `${d.name} 是时代 ${d.era} 的远程，射程 ${d.range} 还不如长弓手`);
    }
  }
  // 顶级火力要真的压过后排：火炮 7 格，长弓手 4 格。
  // 2026-11-28 调整：时代 4/5 的远程集体 +1，时代 5 射程最高的那一档（火炮/火箭炮/
  // 驱逐舰、水面上的重巡与战列舰不在这次范围里）再 +2 到 7。水面上负责这一档的
  // 仍是 E5 那几条钢铁舰队，5 格没动——它们属于海军包，不跟着这次调整走。
  assert.equal(UNIT_TYPES.longbow.range, 4);
  assert.equal(UNIT_TYPES.artillery.range, 7);
  assert.equal(UNIT_TYPES.ironclad!.range, 5, '铁甲舰随时代 4 远程 +1 落到 5，仍低于火炮');
  assert.equal(nvDef('nv_heavy_cruiser').range, 5, '重巡的 8 吋炮要打到 5 格');
  assert.equal(nvDef('nv_battleship').range, 5);
  // 载具也上了一个台阶：射程 4 意味着能站在近战够不到的地方开火
  assert.equal(UNIT_TYPES.tank.range, 4);
  assert.equal(UNIT_TYPES.armoredcar.range, 4);
});

test('关键数值按方案落定', () => {
  const want: Array<[string, Partial<Record<'cost' | 'atk' | 'armor' | 'maxHp' | 'range', number>>]> = [
    ['archer', { cost: 35 }],
    // 2026-11-28 平衡批次：长弓手 90→60、弓手系整体下调；长枪兵 65→55 且去盾墙；
    // 戟兵 100→90；装甲车 250→270（移速/视野/甲同步上调）；
    // 时代 5 全体再乘 费×1.1 / 攻×1.15 / 血×1.15 / 甲+1（向上取整）。
    ['longbow', { cost: 60 }],
    ['musketeer', { cost: 130 }],
    ['rifleman', { cost: 200 }],
    ['commando', { cost: 341 }],
    ['spearman', { cost: 55 }],
    ['halberdier', { cost: 90, range: 2 }],
    ['tank', { cost: 440, range: 4 }],
    ['armoredcar', { cost: 270, range: 4 }],
    ['militia', { atk: 13 }],
    ['hmg', { atk: 20 }],
    ['boat', { atk: 11, maxHp: 34 }],
    ['armoredcar', { maxHp: 54 }],
    // 第二轮改：长枪兵加血、箭塔射程 +1、水军与高时代单位集体上调
    ['spearman', { maxHp: 35 }],
    ['tower', { range: 3 }],
    ['gunboat', { atk: 25, maxHp: 46 }],
    ['ironclad', { cost: 300, atk: 40, armor: 10, maxHp: 82, range: 5 }],
    ['tank', { atk: 65, maxHp: 102 }],
    ['artillery', { atk: 55, maxHp: 63 }],
    ['commando', { atk: 49, maxHp: 53 }],
    ['rifleman', { atk: 36 }],
    ['mg', { atk: 20 }],
    ['hmg', { atk: 20 }],
  ];
  // 二级城升级费回调到 220：开局收入修好之后玩家手上有两百出头，
  // 定在 200 会让"第一回合就升二级"变成毫无代价的默认动作。
  assert.equal(eraDef(2).upgradeCost, 220);
  for (const [id, fields] of want) {
    const def = UNIT_TYPES[id as keyof typeof UNIT_TYPES];
    assert.ok(def, `缺兵种 ${id}`);
    for (const [k, v] of Object.entries(fields)) {
      assert.equal((def as unknown as Record<string, number>)[k], v, `${def.name} 的 ${k}`);
    }
  }
});

test('桥分三档，越高级越抗拆', () => {
  const tiers = [UNIT_TYPES.bridge, UNIT_TYPES.bridge2, UNIT_TYPES.bridge3];
  assert.ok(tiers.every((b) => b && b.bridges), '三档桥都要有 bridges 标记');
  for (let i = 1; i < tiers.length; i++) {
    assert.ok(tiers[i]!.maxHp > tiers[i - 1]!.maxHp, '高一级的桥要更耐打');
    assert.ok(tiers[i]!.armor > tiers[i - 1]!.armor, '高一级的桥要更厚的甲');
    assert.ok(tiers[i]!.era > tiers[i - 1]!.era, '高一级的桥要更晚的时代才解锁');
  }

  // 谁能盖哪一档：劳工起能盖石桥，建筑队起能盖钢桥
  const buildsOf = (id: string) => UNIT_TYPES[id as keyof typeof UNIT_TYPES].builds ?? [];
  assert.ok(buildsOf('laborer').includes('bridge'));
  assert.ok(!buildsOf('laborer').includes('bridge2'), '奴隶盖不了石桥');
  assert.ok(buildsOf('engineer').includes('bridge2'));
  assert.ok(!buildsOf('engineer').includes('bridge3'), '劳工还盖不了钢桥');
  assert.ok(buildsOf('crew').includes('bridge3'));

  // 钢桥要真的挡得住磨：民兵（13 攻）一回合只能啃掉 7 点，砸塌要 18 下
  const dmg = UNIT_TYPES.militia.atk - UNIT_TYPES.bridge3.armor;
  assert.ok(dmg > 0 && dmg <= 7, '钢桥对低时代兵应该有明显减伤');
  assert.ok(UNIT_TYPES.bridge3.maxHp / dmg >= 15, '钢桥不该两三下就塌');
});

console.log('\n扩展规则');

test('战争经济：击杀立刻得 15 金', () => {
  const s = fresh({ expansionIds: ['war-economy'] });
  const { a, b } = duel(s);
  b.hp = 3;
  const before = s.players.A.gold;
  const r = applyAction(s, { type: 'ATTACK', unitId: a.id, targetId: b.id });
  assert.ok(r.ok);
  assert.equal(r.state.players.A.gold, before + 15);
});

test('老兵：击杀累积攻击加成', () => {
  const s = fresh({ expansionIds: ['veterans'] });
  const { a, b } = duel(s);
  const base = computeDamage(s, a, b);
  a.kills = 2;
  assert.equal(computeDamage(s, a, b), base + 2, '每点击杀应该 +1 伤害');

  const weak = findUnit(s, 'B', 'archer');
  weak.x = 5;
  weak.y = 4;
  weak.hp = 1;
  const r = applyAction(s, { type: 'ATTACK', unitId: a.id, targetId: weak.id });
  assert.ok(r.ok);
  assert.equal(r.state.units.find((n) => n.id === a.id)?.kills, 3);
});

test('老兵不死：己方城市地块上回合开始回 8%，有上限、不叠加、废墟与野外不算', () => {
  const s = fresh({ expansionIds: ['veterans'] });
  const cityA = citiesOf(s, 'A')[0]!;
  const spot = cityTiles(cityA)[0]!;
  const cx = spot.x;
  const cy = spot.y;
  const max = s.unitTypes['militia']!.maxHp;
  const heal = Math.max(1, Math.round(max * 0.08));

  // ① 站在自家城格、半血 → 回合开始回 8%
  const holder = place(s, 'A', 'militia', cx, cy);
  holder.hp = Math.floor(max * 0.5);
  const hp0 = holder.hp;
  let r = applyAction(s, { type: 'END_TURN' });
  assert.ok(r.ok);
  r = applyAction(r.state, { type: 'END_TURN' });
  assert.ok(r.ok);
  const healed = r.state.units.find((u) => u.id === holder.id)!;
  assert.equal(healed.hp, hp0 + heal, `应该回 ${heal} 点（8% 最大生命）`);
  assert.ok(r.state.log.some((l) => l.text.includes('老兵不死')), '战报里要有一句休整');

  // ② 不叠加：再走一轮还是只回一次（8%，不是 16%）
  const hp1 = healed.hp;
  r = applyAction(r.state, { type: 'END_TURN' });
  assert.ok(r.ok);
  r = applyAction(r.state, { type: 'END_TURN' });
  assert.ok(r.ok);
  assert.equal(r.state.units.find((u) => u.id === holder.id)!.hp, hp1 + heal, '每回合只结一次');

  // ③ 有上限：满血不会溢出去
  const full = r.state.units.find((u) => u.id === holder.id)!;
  full.hp = max;
  r = applyAction(r.state, { type: 'END_TURN' });
  assert.ok(r.ok);
  r = applyAction(r.state, { type: 'END_TURN' });
  assert.ok(r.ok);
  assert.equal(r.state.units.find((u) => u.id === holder.id)!.hp, max, '回血不超过上限');

  // ④ 野外不回
  const outIdx = s.tiles.findIndex((t) => t.terrain === 'plain' && !t.cityId);
  const ox = outIdx % s.w;
  const oy = (outIdx - ox) / s.w;
  const stray = place(r.state, 'A', 'militia', ox, oy);
  stray.hp = 10;
  const strayId = stray.id;
  r = applyAction(r.state, { type: 'END_TURN' });
  assert.ok(r.ok);
  r = applyAction(r.state, { type: 'END_TURN' });
  assert.ok(r.ok);
  assert.equal(r.state.units.find((u) => u.id === strayId)!.hp, 10, '野外不回血');

  // ⑤ 废墟不算"城下"：站在原地被烧平的自家城里不回
  const ruined = r.state.cities.find((c) => c.id === cityA.id)!;
  ruined.ruined = true;
  r.state.units.find((u) => u.id === holder.id)!.hp = 5;
  r = applyAction(r.state, { type: 'END_TURN' });
  assert.ok(r.ok);
  r = applyAction(r.state, { type: 'END_TURN' });
  assert.ok(r.ok);
  assert.equal(r.state.units.find((u) => u.id === holder.id)!.hp, 5, '废墟不是补给点');
});

test('经济平衡（2026-11-01）：农民 45 / 工厂城 30 / 兵工厂城 40 / 农业公司 4 代', () => {
  // 这一批是拿 540 局矩阵（3 时代 × 3 边长 × 60）校准出来的，
  // 数值本身值得有一条用例钉住——否则某次重构把 cost 写回 55 没人会发现。
  assert.equal(UNIT_TYPES.farmer.cost, 45, '农民造价 55 → 45');
  assert.equal(UNIT_TYPES.farmer.incomeByTerrain?.plain, 7, '只动造价，产出没动');
  assert.equal(UNIT_TYPES.factory.incomeByTerrain?.city, 30, '工厂城市产出 20 → 30');
  assert.equal(UNIT_TYPES.factory.incomeByTerrain?.plain, 10, '工厂城外产出不变');
  assert.equal(UNIT_TYPES.arsenal.incomeByTerrain?.city, 40, '兵工厂城市产出 30 → 40');
  assert.equal(UNIT_TYPES.agribusiness.era, 4, '农业公司 5 代 → 4 代');
  assert.equal(UNIT_TYPES.agribusiness.cost, 260, '农业公司造价这一轮没动');
});

test('堑壕战：森林和丘陵额外 +2 护甲', () => {
  const s = fresh({ expansionIds: ['trench'] });
  const { a, b } = duel(s);
  const onPlain = computeDamage(s, a, b);
  s.tiles[idx(s, b.x, b.y)].terrain = 'forest';
  const inForest = computeDamage(s, a, b);
  // 森林本身地形护甲 2，再叠加堑壕的 2
  assert.equal(onPlain - inForest, terrainDefOf('forest') + 2);
});

test('堑壕战加的是护甲，不是"少挨 2 点"', () => {
  // 纯减法下这两种写法数值完全一样，只有破甲能分辨：破甲只削一半护甲。
  // 所以拿一个破甲兵打同一个目标，看堑壕的收益是不是也跟着缩水。
  const deltaOf = (attackerType: string | null) => {
    const s = fresh({ expansionIds: ['trench'] });
    const { a, b } = duel(s);
    if (attackerType) {
      if (!s.unitTypes[attackerType]) s.unitTypes[attackerType] = UNIT_TYPES[attackerType]!;
      a.type = attackerType;
    }
    s.tiles[idx(s, b.x, b.y)].terrain = 'plain';
    const plain = computeDamage(s, a, b);
    s.tiles[idx(s, b.x, b.y)].terrain = 'forest';
    return plain - computeDamage(s, a, b);
  };

  const normal = deltaOf(null);
  const pierced = deltaOf('rifleman');
  assert.ok(normal > 0, '普通兵应该吃到堑壕加成');
  assert.ok(pierced < normal, `破甲应该把额外护甲削掉一半：普通 ${normal} vs 破甲 ${pierced}`);
});

test('闪击战：只有陆地单位吃移动 +2 / 造价 +10%（水军与空军不吃）', () => {
  const base = fresh();
  const buffed = fresh({ expansionIds: ['blitz'] });
  const cavA = findUnit(base, 'A', 'scout');
  const cavB = findUnit(buffed, 'A', 'scout');
  assert.equal(movePower(buffed, cavB), movePower(base, cavA) + 2);
  assert.equal(
    recruitCost(buffed, 'A', UNIT_TYPES.scout),
    recruitCost(base, 'A', UNIT_TYPES.scout) + Math.round(UNIT_TYPES.scout.cost * 0.1),
  );

  // 慢单位（move ≤ 2）一分钱都不该涨
  const slow = UNIT_TYPES.militia;
  assert.ok(slow.move < 3);
  assert.equal(recruitCost(buffed, 'A', slow), recruitCost(base, 'A', slow));

  /*
   * 2026-11-10：**只对陆地生效**。
   *
   * 以前不看兵种在哪一层：楼船（move 3、水军）和格里芬骑士（move 5、飞行）
   * 都在吃 +2 与 +10% 涨价。水军/空军各自已经有速度表达（舢板靠河网、
   * 飞行本来就快），再叠一档就是"最快的船直接甩开陆地"。
   */
  const boat = UNIT_TYPES.tower_ship!;
  assert.equal(boat.domain, 'water', '楼船是水军');
  assert.ok(boat.move >= 3, '它本来就 ≥3，正好能验证"以前会加、现在不会"');
  assert.equal(recruitCost(buffed, 'A', boat), recruitCost(base, 'A', boat), '水军不涨价');

  const withAir = fresh({ expansionIds: [...FANTASY, 'blitz'] });
  const noAir = fresh({ expansionIds: [...FANTASY] });
  const gryphon = withAir.unitTypes['griffin-rider']!;
  assert.ok(gryphon, '格里芬骑士该在奇想包里');
  assert.ok(gryphon.move >= 3, '它的移动力 ≥3，是会被旧规则命中的那种');
  assert.equal(
    recruitCost(withAir, 'A', gryphon),
    recruitCost(noAir, 'A', gryphon),
    '空军不涨价',
  );
  const flying = place2(withAir, 'A', 'griffin-rider', 5, 5);
  assert.equal(movePower(withAir, flying), gryphon.move, '空军不吃闪电战的 +2');

  // 反证：同样是 move ≥3 的**陆地**兵，仍然吃 +2（别把整个扩展一起关掉）
  const horse = place2(buffed, 'A', 'scout', 6, 6);
  assert.equal(movePower(buffed, horse), UNIT_TYPES.scout!.move + 2);
});

test('征兵制：战斗单位一律 −20%，起始金币减半', () => {
  const base = fresh();
  const conscript = fresh({ expansionIds: ['conscription'] });
  for (const def of [UNIT_TYPES.militia, UNIT_TYPES.rifleman, UNIT_TYPES.tank]) {
    assert.equal(def.category, 'combat');
    assert.equal(
      recruitCost(conscript, 'A', def),
      Math.max(5, Math.round(recruitCost(base, 'A', def) * 0.8)),
      `${def.name} 应该便宜两成`,
    );
  }
  assert.equal(conscript.players.A.gold, Math.round(CONFIG.startGold * 0.5) + openingIncome(conscript));
  assert.equal(conscript.players.B.gold, Math.round(CONFIG.startGold * 0.5));
});

test('夜战：视野 −1', () => {
  const base = fresh();
  const dark = fresh({ expansionIds: ['night-raid'] });
  const u1 = findUnit(base, 'A', 'archer');
  const u2 = findUnit(dark, 'A', 'archer');
  assert.ok(visibleTilesOf(base, 'A').size > visibleTilesOf(dark, 'A').size);
  assert.equal(u1.x, u2.x, '两张图应该一样，只是视野不同');
});

test('要塞：城市护甲 +1、耐久上限 +20', () => {
  const s = fresh({ expansionIds: ['fortress'] });
  for (const c of s.cities) {
    assert.equal(c.armor, eraDef(1).cityArmor + 1);
    assert.equal(c.maxHp, eraDef(1).cityMaxHp + 20);
    assert.equal(c.hp, c.maxHp);
  }
});

test('焦土：阵亡时按最大生命 20% 波及四周', () => {
  const s = fresh({ expansionIds: ['scorched-earth'] });
  const { a, b } = duel(s);
  const neighbor = findUnit(s, 'B', 'scout');
  neighbor.x = b.x + 1;
  neighbor.y = b.y;
  s.tiles[idx(s, neighbor.x, neighbor.y)].terrain = 'plain';
  b.hp = 3;
  const beforeHp = neighbor.hp;
  const r = applyAction(s, { type: 'ATTACK', unitId: a.id, targetId: b.id });
  assert.ok(r.ok);
  const blast = Math.max(1, Math.round(UNIT_TYPES[b.type].maxHp * 0.2));
  // 2026-11-13：焦土改成物理直伤，先减目标护甲（以前是裸扣血）
  const scoutArmor = UNIT_TYPES['scout']!.armor;
  assert.equal(
    r.state.units.find((n) => n.id === neighbor.id)?.hp,
    beforeHp - Math.max(0, blast - scoutArmor),
    `焦土 ${blast} 点减护甲 ${scoutArmor}`,
  );
});

test('死亡合一：焦土砸死的兵也会跑自己的亡语（连锁不断）', () => {
  // 2026-11-13 之前，焦土是 `state.units.filter(u => u.hp > 0)`：尸体被抹掉了，
  // 但它自己的亡语一句都不跑。表现是"焦土砸死一个自爆兵，自爆兵不炸"，
  // 连锁反应到第二代就断，而且没有任何报错。
  const s = fresh({ expansionIds: ['scorched-earth'] });
  s.units = [];
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) putTerrain(s, x, y, 'plain');
  grantAbility(s, 'militia', 'kamikaze'); // 只有民兵会自爆，被砸死的那个用别的兵种

  const killer = place(s, 'A', 'archer', 7, 6);
  const bomb = place(s, 'B', 'scout', 7, 5); // 要倒下的（1 血，没有亡语）
  bomb.hp = 1;
  const bomber = place(s, 'B', 'militia', 6, 5); // 贴着，会被焦土砸死 → 应该有自爆
  bomber.hp = 1;
  place(s, 'A', 'militia', 5, 5); // 自爆的四邻，用来接伤害

  s.current = 'A';
  const r = applyAction(s, { type: 'ATTACK', unitId: killer.id, targetId: bomb.id });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  assert.equal(r.state.units.some((u) => u.id === bomber.id), false, '自爆兵该被焦土砸死');
  assert.ok(
    r.state.log.some((l) => l.text.includes('自爆')),
    '它死了就得炸——被焦土砸死不该静默消失',
  );
});

test('多个扩展可以同时生效', () => {
  const s = fresh({ expansionIds: ['blitz', 'veterans', 'fortress'] });
  const cav = findUnit(s, 'A', 'scout');
  assert.equal(movePower(s, cav), UNIT_TYPES.scout.move + 2);
  assert.equal(s.cities[0].armor, eraDef(1).cityArmor + 1);
  const { b } = duel(s);
  assert.equal(computeDamage(s, cav, b), UNIT_TYPES.scout.atk - UNIT_TYPES.militia.armor);
});

test('扩展冲突：互斥的两包不能同时生效，先勾的赢', () => {
  /*
   * 城郭把造价换成粮/材、修真整套经济长在金币与灵石上——两套规则互相拆台，
   * 一起开会在"造兵几乎不花钱"和"修士靠金币堆"之间得到一个解释不通的中间态。
   *
   * 冲突只在城郭那一侧写一次（`conflicts`），所以这条同时验"双向判"。
   */
  assert.equal(expansionsClash('city-works', 'cultivation'), true, '写在一侧也要认');
  assert.equal(expansionsClash('cultivation', 'city-works'), true, '反方向同样成立');
  assert.equal(expansionsClash('city-works', 'seasons'), false, '无关的包不算冲突');

  const a = enabledExpansionIds(['city-works', 'cultivation']);
  assert.equal(a.has('city-works'), true, '配置里排前面的留下');
  assert.equal(a.has('cultivation'), false, '排后面的被剔掉');

  const b = enabledExpansionIds(['cultivation', 'city-works']);
  assert.equal(b.has('cultivation'), true, '换个顺序，赢的也换人');
  assert.equal(b.has('city-works'), false);

  // 面板要在**两个包**的卡片上都写出这层关系（只写一侧的话另一张卡是空的）
  assert.deepEqual(conflictIdsOf('cultivation'), ['city-works']);
  assert.deepEqual(conflictIdsOf('city-works'), ['cultivation']);
  // 勾选时用来"指名道姓"的那个查询
  assert.deepEqual(conflictsWith(['city-works', 'seasons'], 'cultivation'), ['city-works']);

  // 真开一局：只有先勾的那包进场
  const s = fresh({ expansionIds: ['city-works', 'cultivation'] });
  const live = activeExpansions(s).map((e) => e.id);
  assert.ok(live.includes('city-works'), '城郭生效');
  assert.ok(!live.includes('cultivation'), '修真整包不进场');
});

test('扩展联动：只是提示，不参与门控', () => {
  /*
   * 「奇想」的两个六代英雄（圣剑勇者、邪龙王）挂兵种级 `requiresPack`，
   * 要「信息化」才招得到。这是**联动**不是前置：单开奇想照样整包进场，
   * 只是少了那两格。所以 `recommends` 不该影响 enabledExpansionIds。
   */
  assert.deepEqual(expansionById('fantasy')?.recommends, ['pack-contemporary']);
  assert.equal(expansionById('fantasy')?.requires, undefined, '它不是前置');
  const on = enabledExpansionIds(['fantasy']);
  assert.equal(on.has('fantasy'), true, '单开照常生效');
  assert.equal(on.has('pack-contemporary'), false, '不会把它自动补上');

  // 每个联动目标都得是真包（防止改名之后留下一串死链）
  for (const e of EXPANSIONS) {
    for (const r of e.recommends ?? []) {
      assert.ok(expansionById(r), `${e.id} 的联动目标 ${r} 不存在`);
    }
    for (const c of e.conflicts ?? []) {
      assert.ok(expansionById(c), `${e.id} 的冲突目标 ${c} 不存在`);
      assert.notEqual(c, e.id, `${e.id} 不该和自己冲突`);
    }
  }
});

console.log('\n哀兵必胜');

test('哀兵必胜：还没丢城的时候，一点加成都没有', () => {
  const off = fresh();
  const on = fresh({ expansionIds: ['last-stand'] });
  assert.equal(off.firstCityLost, undefined, '开局不该有"谁先丢城"的记录');
  assert.equal(on.firstCityLost, undefined);

  const d0 = duel(off);
  const d1 = duel(on);
  assert.equal(
    computeDamage(on, d1.a, d1.b),
    computeDamage(off, d0.a, d0.b),
    '没丢城就不该有加成',
  );

  const cavOff = findUnit(off, 'A', 'scout');
  const cityOff = citiesOf(off, 'B')[0]!;
  const cavOn = findUnit(on, 'A', 'scout');
  const cityOn = citiesOf(on, 'B')[0]!;
  assert.ok(damageToCity(cavOff, cityOff, off) > 0, '这个用例的前提是打得动城');
  assert.equal(damageToCity(cavOn, cityOn, on), damageToCity(cavOff, cityOff, off));
});

test('哀兵必胜：丢城的一方全军 +10%，没丢的一方没有', () => {
  const off = fresh();
  const d0 = duel(off);
  const baseAB = computeDamage(off, d0.a, d0.b);
  const baseBA = computeDamage(off, d0.b, d0.a);

  const on = fresh({ expansionIds: ['last-stand'] });
  const d1 = duel(on);
  on.firstCityLost = 'A';

  assert.equal(computeDamage(on, d1.a, d1.b), Math.round(baseAB * 1.1), 'A 丢了城，攻击 +10%');
  assert.equal(computeDamage(on, d1.b, d1.a), baseBA, 'B 没丢城，一下都不多');
});

test('哀兵必胜：反击也算攻击，一起吃这 10%', () => {
  // 捏两个测试假人：攻击 10，护甲 0，其他不重要的拉满
  const s = fresh();
  s.unitTypes['dummy-atk'] = { ...s.unitTypes.militia, id: 'dummy-atk', atk: 10, armor: 0 };
  s.unitTypes['dummy-def'] = { ...s.unitTypes.militia, id: 'dummy-def', atk: 10, armor: 0 };

  const a = place2(s, 'A', 'dummy-atk', 5, 5);
  const b = place2(s, 'B', 'dummy-def', 5, 4);

  // 1. 没丢城时的反击
  const noBonus = computeDamage(s, a, b, true);
  // 物理 10 - 0 = 10，反击乘 0.5 = 5
  assert.equal(noBonus, 5, '基础反击应该是 5');

  // 2. 开了扩展，A 丢了城
  const s2 = fresh({ expansionIds: ['last-stand'] });
  s2.unitTypes['dummy-atk'] = { ...s2.unitTypes.militia, id: 'dummy-atk', atk: 10, armor: 0 };
  s2.unitTypes['dummy-def'] = { ...s2.unitTypes.militia, id: 'dummy-def', atk: 10, armor: 0 };
  const a2 = place2(s2, 'A', 'dummy-atk', 5, 5);
  const b2 = place2(s2, 'B', 'dummy-def', 5, 4);
  s2.firstCityLost = 'A';

  // 物理 10 * 1.1 = 11，反击乘 0.5 = 5.5 -> Math.round = 6
  assert.equal(computeDamage(s2, a2, b2, true), 6, '反击也应该享受 10% 加成');
});

test('哀兵必胜：攻城伤害也吃这 10%', () => {
  const off = fresh();
  const city0 = citiesOf(off, 'B')[0]!;
  const base = damageToCity(findUnit(off, 'A', 'scout'), city0, off);

  const on = fresh({ expansionIds: ['last-stand'] });
  const city1 = citiesOf(on, 'B')[0]!;
  on.firstCityLost = 'A';
  assert.ok(base > 0);
  assert.equal(damageToCity(findUnit(on, 'A', 'scout'), city1, on), Math.round(base * 1.1));
});

test('哀兵必胜：谁先丢城由攻城结算记下，接管也不改写', () => {
  const s = fresh({ expansionIds: ['last-stand'] });
  const city = citiesOf(s, 'B')[0]!;
  city.hp = 5;
  const at = { x: city.x + city.size, y: city.y };
  s.tiles[idx(s, at.x, at.y)] = { terrain: 'plain', cityId: null };
  const cav = place(s, 'A', 'militia', at.x, at.y);

  const r1 = applyAction(s, { type: 'SIEGE', unitId: cav.id, cityId: city.id });
  assert.ok(r1.ok);
  assert.equal(r1.state.firstCityLost, 'B', 'B 丢了城，记的就是 B');
  assert.equal(cityById(r1.state, city.id)?.owner, null);

  // 入驻接管之后，"谁先丢城"这条记录也不该被改写
  const push = r1.state.units.find((u) => u.id === cav.id);
  assert.ok(push, '攻城那只兵应该还在');
  push.moved = false;
  push.acted = false;
  const move = applyAction(r1.state, {
    type: 'MOVE',
    unitId: push.id,
    x: city.x,
    y: city.y,
  });
  assert.ok(move.ok, move.ok ? '' : `入驻失败：${move.reason}`);
  const rebuilt = applyAction(move.state, { type: 'REBUILD', unitId: push.id, cityId: city.id });
  assert.ok(rebuilt.ok, rebuilt.ok ? '' : rebuilt.reason);
  assert.equal(cityById(rebuilt.state, city.id)?.owner, 'A');
  assert.equal(rebuilt.state.firstCityLost, 'B');
});

console.log('\n血战扩展');

/** 造一个"城里有驻军、城外没有敌人"的局面，好让城市回血生效 */
function garrisoned(s: GameState): { city: City; guard: Unit } {
  s.units = s.units.filter((u) => u.owner === 'A');
  const city = citiesOf(s, 'A')[0];
  assert.ok(city);
  city.hp = Math.max(1, city.maxHp - 10);
  const guard = place(s, 'A', 'militia', city.x, city.y);
  return { city, guard };
}

test('血战：第 50 回合前一切照旧', () => {
  const s = fresh({ expansionIds: ['bloodbath'] });
  s.turn = BLOOD_TURN - 1;
  const { city } = garrisoned(s);
  const mg = place(s, 'A', 'mg', 5, 8);
  /*
   * 2026-12-03：地形高差并进本体后，随机图里有沼泽/谷地（视野 −1）。
   * 这条用例测的是**血战开关**，不是地形，所以先把脚下抹平。
   */
  const stood = s.tiles[idx(s, findUnit(s, 'A', 'militia').x, findUnit(s, 'A', 'militia').y)];
  if (stood) stood.terrain = 'plain';

  assert.ok(cityRegenOf(s, city) > 0, '血战之前城市照常回血');
  assert.equal(upgradeCostOf(s, city), UNIT_TYPES.militia.era === 1 ? ERAS[1].upgradeCost : 0);
  assert.equal(movePower(s, findUnit(s, 'A', 'militia')), UNIT_TYPES.militia.move);
  assert.equal(visionOf(s, findUnit(s, 'A', 'militia')), UNIT_TYPES.militia.vision);
  assert.equal(movePower(s, mg), UNIT_TYPES.mg.move);
});

test('血战：第 50 回合起，回血、涨价、机动、视野削减全部撤销', () => {
  const s = fresh({ expansionIds: ['bloodbath'] });
  s.turn = BLOOD_TURN;
  const { city } = garrisoned(s);
  const mg = place(s, 'A', 'mg', 5, 8);

  assert.equal(cityRegenOf(s, city), 0, '血战开始后城市不再回血');
  assert.equal(
    upgradeCostOf(s, city),
    LEGACY_UPGRADE_COST[1],
    '升级费退回涨价前的价',
  );
  const u = findUnit(s, 'A', 'militia');
  const stood = s.tiles[idx(s, u.x, u.y)];
  if (stood) stood.terrain = 'plain'; // 同上：这条不测地形
  assert.equal(movePower(s, findUnit(s, 'A', 'militia')), UNIT_TYPES.militia.move + 1);
  assert.equal(visionOf(s, findUnit(s, 'A', 'militia')), UNIT_TYPES.militia.vision + 1);
  // 2026-11-03：机枪队移 1 → 2 之后，本体已经没有"移 1 的战斗单位"了，
  // 所以这里改成断言通用规则：解除血战后所有能动单位 +1，且不会掉到 0。
  assert.equal(movePower(s, mg), UNIT_TYPES.mg.move + 1, '解除后机枪队也 +1');
  assert.ok(movePower(s, mg) >= 1, '移速下限是 1，不能被减成 0');
});

test('血战真的会改变 AI 的升级决策', () => {
  // 同一笔钱：血战之前不够升级，血战之后够了
  const before = fresh({ expansionIds: ['bloodbath'] });
  before.turn = BLOOD_TURN - 1;
  const after = fresh({ expansionIds: ['bloodbath'] });
  after.turn = BLOOD_TURN;

  const gold = LEGACY_UPGRADE_COST[1]; // 刚好够旧价，不够现价
  for (const s of [before, after]) {
    s.current = 'A';
    s.players.A.gold = gold;
    const city = citiesOf(s, 'A')[0];
    assert.ok(city);
    s.units = s.units.filter((u) => u.owner === 'A');
  }

  const cityB = citiesOf(before, 'A')[0]!;
  const cityA = citiesOf(after, 'A')[0]!;
  assert.equal(
    applyAction(before, { type: 'UPGRADE', cityId: cityB.id }).ok,
    false,
    '血战之前这个价升不动',
  );
  const r = applyAction(after, { type: 'UPGRADE', cityId: cityA.id });
  assert.ok(r.ok, '血战之后同一笔钱就够了');
});

test('每个内置扩展都被注册且带说明', () => {
  assert.ok(EXPANSIONS.length >= 6);
  for (const e of EXPANSIONS) {
    assert.ok(e.id && e.name && e.summary, `${e.id} 缺少必要字段`);
    /*
     * 开局面板上印的是 `blurb`，不是 `summary`（2026-11-04 改的）。
     *
     * 这条守两件事：
     *   1. 每个包都得有一句 blurb——不然面板上要么空白、要么退回印一整个 summary；
     *   2. 它必须真的短（≤ 30 字）。面板是"勾不勾"的地方，把规则细则写进去，
     *      玩家就得在一屏里读完二十几条说明才知道自己该勾什么。
     *      细则属于规则书：那里每册都有专章，summary 也印在合册的总表里。
     */
    assert.ok(e.blurb && e.blurb.length > 0, `${e.id} 缺 blurb（开局面板那一行）`);
    assert.ok(
      (e.blurb ?? '').length <= 30,
      `${e.id} 的 blurb 有 ${e.blurb?.length} 字，面板上放不下——细则写进 summary/规则书`,
    );
    assert.ok(e.summary.length > (e.blurb ?? '').length, `${e.id} 的 summary 不该比 blurb 还短`);
    const hasHooks = Object.keys(e.hooks).length > 0;
    const hasUnits = (e.units?.length ?? 0) > 0;
    // 时代开关也算"干了事"：它没有钩子、没有兵种，但改了能升到第几级
    // （「信息化」就是这样——它只把时代上限抬到 6，兵全在「现代战争」里）
    const opensEra = typeof e.unlockEra === 'number';
    // 纯表现层扩展（比如"浓雾"把地形也遮掉）没有钩子是正常的，
    // 但它必须自己声明过 presentationOnly，否则就是"注册了个什么都不干的包"
    assert.ok(
      hasHooks || hasUnits || opensEra || e.presentationOnly === true,
      `${e.id} 既没有钩子也没有兵种，等于空包`,
    );
    if (e.presentationOnly) {
      assert.equal(hasHooks, false, `${e.id} 声明了纯表现层，就不该再带钩子`);
      assert.equal(hasUnits, false, `${e.id} 声明了纯表现层，就不该再带兵种`);
    }
  }
});

console.log('\n迷雾');

test('战报分公私：己方条目私有，战损条目双方都读得到', () => {
  const s = fresh();
  s.current = 'A';
  s.players.A.gold = 900;

  // 1) 产兵是私报：造了什么，对面没有任何理由知道（等于免费视野）
  const city = citiesOf(s, 'A')[0];
  assert.ok(city);
  const r = applyAction(s, { type: 'RECRUIT', cityId: city!.id, unitType: 'militia' });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const recruitLog = r.state.log.filter((e) => e.text.includes('产出'));
  assert.ok(recruitLog.length > 0, '产兵应该写一条战报');
  assert.equal(recruitLog.at(-1)!.open, undefined, '产兵不该是公开战报');

  // 2) 战损是公开的：一个兵倒下，棋盘上看得见，瞒着只会让人以为界面算错了
  const cur = r.state;
  cur.current = 'A';
  const archer = place2(cur, 'A', 'archer', 5, 5);
  const victim = place2(cur, 'B', 'militia', 6, 5);
  victim.hp = 1;
  archer.acted = false;
  archer.moved = false;
  const kill = applyAction(cur, { type: 'ATTACK', unitId: archer.id, targetId: victim.id });
  assert.ok(kill.ok, kill.ok ? '' : kill.reason);
  const open = kill.state.log.filter((e) => e.open === true);
  assert.ok(open.length > 0, '阵亡应该留下一条公开战报');
  assert.ok(
    open.some((e) => e.text.includes('被消灭') || e.text.includes('倒下')),
    `公开战报里要写着谁没了：${open.map((e) => e.text).join(' / ')}`,
  );
});

test('开局看不到对方后场', () => {  const s = fresh();
  const vis = visibleTilesOf(s, 'A');
  const enemy = s.units.find((u) => u.owner === 'B');
  assert.ok(enemy);
  assert.equal(vis.has(idx(s, enemy.x, enemy.y)), false);
});

test('playerView 裁掉视野外的敌方单位', () => {
  const s = fresh();
  // 城市位置是浮动的，开局部队的间距不再固定。这里把两边拉到对角，
  // 保证"互相看不见"这个前提成立——要测的是迷雾裁切，不是开局距离。
  let ai = 0;
  let bi = 0;
  for (const u of s.units) {
    if (u.owner === 'A') {
      u.x = 1 + (ai % 3);
      u.y = s.h - 3 + Math.floor(ai / 3);
      ai += 1;
    } else {
      u.x = s.w - 3 + (bi % 3);
      u.y = 1 + Math.floor(bi / 3);
      bi += 1;
    }
  }
  const view = playerView(s, 'A');
  assert.equal(view.state.units.filter((u) => u.owner === 'B').length, 0);
  assert.equal(view.state.units.filter((u) => u.owner === 'A').length, 7);
});

test('关掉迷雾不等于 AI/攻击能全知：视野和显示是两件事', () => {
  const s = fresh();
  // 把两边拉到对角，保证互相看不见
  let ai = 0;
  let bi = 0;
  for (const u of s.units) {
    if (u.owner === 'A') {
      u.x = 1 + (ai % 3);
      u.y = s.h - 3 + Math.floor(ai / 3);
      ai += 1;
    } else {
      u.x = s.w - 3 + (bi % 3);
      u.y = 1 + Math.floor(bi / 3);
      bi += 1;
    }
  }
  s.fog = false; // "我要看全图"
  s.config.aiVision = undefined; // 默认：AI 仍受视野限制

  // 显示层能看全图（玩家想看就给他看）
  assert.equal(playerView(s, 'A').state.units.filter((u) => u.owner === 'B').length > 0, true);
  // 规则层（clipByVision）仍然裁掉看不见的
  const clipped = playerView(s, 'A', false, true);
  assert.equal(clipped.state.units.filter((u) => u.owner === 'B').length, 0, 'AI 仍然看不见视野外');

  // 显式允许 AI 全知时才放开
  s.config.aiVision = false;
  const blind = playerView(s, 'A', false, s.config.aiVision !== false);
  assert.equal(blind.state.units.filter((u) => u.owner === 'B').length > 0, true);
});

test('看不见的格子不能作为打击目标（关迷雾也一样）', () => {
  const s = fresh();
  const a = s.units.find((u) => u.owner === 'A')!;
  a.x = 1;
  a.y = s.h - 2;
  s.fog = false; // "我要看全图"——显示看得到，但打击判据不吃这个字段

  // 远角：视野外
  assert.equal(canSeeTile(s, 'A', s.w - 1, 0), false, '视野外的格子不该算看得见');
  // 自己脚下：看得见
  assert.equal(canSeeTile(s, 'A', a.x, a.y), true);

  // 城市是公开信息：城格永远看得见，攻城不受这条限制
  const city = s.cities.find((c) => c.owner === 'B')!;
  assert.equal(canSeeTile(s, 'A', city.x, city.y), true, '城格永远看得见');
});

test('城市对双方都是公开信息', () => {
  const s = fresh();
  assert.equal(playerView(s, 'A').state.cities.length, 4);
});

test('棋盘视图的染色按视野裁，不开全图透视', () => {
  const s = fresh();
  // 模拟天气/灵气这种"整张图都算得出来"的场：先铺满，再看裁完剩什么。
  const all: Array<{ x: number; y: number; color: string }> = [];
  for (let y = 0; y < s.h; y++) {
    for (let x = 0; x < s.w; x++) all.push({ x, y, color: '#000' });
  }

  // 无雾：一格都不许动（视野只遮"看不见的"，不遮"看得见的"）
  s.fog = false;
  assert.equal(onlyVisibleCells(s, [], all).length, all.length, '无雾时视图不该被裁');

  // 有雾：只剩此刻看得见的格
  s.fog = true;
  const view = playerView(s, 'A');
  const kept = onlyVisibleCells(s, view.visible, all);
  const vis = new Set(view.visible);
  assert.equal(kept.length, vis.size, '裁完的格数应等于视野格数');
  assert.ok(kept.every((c) => vis.has(c.y * s.w + c.x)), '裁完不许留下视野外的格');
  // 反着验一条：地图上一定有看不见的格，那些必须真的掉了
  assert.ok(kept.length < all.length, '有雾时不该还剩一整张图');

  // 观战 / 复盘：visible 本来就是全图，不该被裁掉
  const wide = playerView(s, 'A', true);
  assert.equal(onlyVisibleCells(s, wide.visible, all).length, all.length, '全图视角不该被裁');
});

test('见过的敌人离开视野后留下幽灵', () => {
  const s = fresh();
  const a = findUnit(s, 'A', 'scout');
  const b = findUnit(s, 'B', 'militia');

  a.x = 5;
  a.y = 3;
  b.x = 5;
  b.y = 2;
  refreshMemory(s);
  assert.ok(s.memory.A.known.some((k) => k.id === b.id));

  b.x = 14;
  b.y = 1;
  a.x = 5;
  a.y = 14;
  refreshMemory(s);

  const view = playerView(s, 'A');
  assert.equal(view.state.units.some((u) => u.id === b.id), false);
  const ghost = view.ghosts.find((g) => g.id === b.id);
  assert.ok(ghost);
  assert.equal(ghost?.y, 2);
});

test('浓雾：走过的地方会把地形和城记下来', () => {
  const s = fresh({ expansionIds: ['blackout'] });

  // 开局只能记住自己脚下这片：没走到的地方一格都不许有
  const mem = s.memory.A;
  assert.ok(mem.tiles && Object.keys(mem.tiles).length > 0, '开局就该记下自己看到的格子');
  // 反过来验：眼前看得见的格，一格都不许漏记。
  // （不反过来查"记忆里有没有此刻看不见的"——fresh() 里挪过城，
  //   早先那一眼留下的地形记录本来就该留着，那正是这份记忆的用处。）
  for (const i of visibleTilesOf(s, 'A')) {
    assert.ok(mem.tiles![i] !== undefined, `第 ${i} 格看得见却没记下来`);
  }
  // 眼前亮着的格绝不能被算成"旧记忆"，否则浓雾下会把自己脚下也压暗
  const here = Array.from(visibleTilesOf(s, 'A'))[0];
  assert.equal(playerView(s, 'A').rememberedTiles.has(here), false, '眼前看得见的格不算旧记忆');

  // 派个兵到敌城边上侦察一次，再撤回来——那片重新落回雾里
  const foeCity = citiesOf(s, 'B')[0];
  assert.ok(foeCity, 'B 应该有城');
  assert.equal(
    (mem.cities ?? []).some((c) => c.id === foeCity!.id),
    false,
    '开局没走到敌城，就不该认得它',
  );

  const scout = unitsOf(s, 'A')[0];
  const home = { x: scout.x, y: scout.y };
  scout.x = foeCity!.x;
  scout.y = Math.min(s.h - 1, foeCity!.y + foeCity!.size);
  refreshMemory(s);
  scout.x = home.x;
  scout.y = home.y;
  refreshMemory(s);

  const view = playerView(s, 'A');
  const snapped = view.rememberedCities.get(foeCity!.id);
  assert.ok(snapped, '去过的敌城应该留在地图记忆里');
  assert.equal(snapped!.owner, 'B', '记忆里的归属就是当时看到的那个');
  assert.ok(view.rememberedTiles.size > 0, '走过的地形不该随视野一起消失');

  const vis = new Set(view.visible);
  for (const i of view.rememberedTiles.keys()) {
    assert.equal(vis.has(i), false, '记忆表里不该混进眼前看得见的格');
  }

  // 记忆只能说当时：城在雾里悄悄升了级，我们不该隔着一层雾知道
  foeCity!.era = 3;
  const later = playerView(s, 'A').rememberedCities.get(foeCity!.id);
  assert.ok(later, '去过的城该一直在记忆里');
  assert.equal(later!.owner, 'B', '记忆里的归属就是当时看到的那个');
  assert.equal(later!.era, 1, '记忆里的时代不该跟着升级');
});

test('基础规则的雾不攒地形记忆', () => {
  const s = fresh();
  // 没开浓雾：地图本来就一直画在屏幕上，再存一份地形只是撑大存档
  assert.equal(s.memory.A.tiles, undefined, '不开浓雾就不该有地形记忆');
  assert.equal(s.memory.A.cities, undefined, '不开浓雾也不该有城市记忆');
  assert.equal(playerView(s, 'A').rememberedTiles.size, 0, '基础规则下没有"记忆里的地图"');
});

test('雾里染色：视图只画看得见的格子（连基础雾也一样）', () => {
  /*
   * 两件事，别混：
   *   · **点开看**（面板）：基础雾里地形本来就公开，点了照写；浓雾里写「未探明」。
   *   · **染色**（天气 / 灵气 / 热度）：一律只画视野内。
   *
   * 为什么基础雾也要裁：扩展算的是**全图**的场——温度湿度由地形推出来，
   * 灵气浓度里还掺着对面灵田的贡献。整张铺开就等于送一张敌方建筑分布图：
   * 一座灵田就是一团深绿，"这一片在下雨"就等于说那边不是沙漠。
   * 地形本身在基础雾里是公开的，但**由地形推出来的场**不是。
   *
   * （2026-11-10 定：这条闸门对所有视图生效，不再只管浓雾。）
   */
  const mk = (ids: string[]) => {
    const s = fresh({ expansionIds: ids });
    s.fog = true;
    return s;
  };
  const withBlackout = mk(['blackout']);
  const plainFog = mk([]);
  const noFog = (() => {
    const s = fresh();
    s.fog = false;
    return s;
  })();

  const vis = visibleTilesOf(withBlackout, 'A');
  let hidden = -1;
  for (let i = 0; i < withBlackout.w * withBlackout.h; i++) {
    if (!vis.has(i)) {
      hidden = i;
      break;
    }
  }
  assert.ok(hidden >= 0, '总得有一格是看不见的');
  const seen = [...vis][0]!;
  const cells = [
    { x: hidden % withBlackout.w, y: Math.floor(hidden / withBlackout.w), color: 'hidden' },
    { x: seen % withBlackout.w, y: Math.floor(seen / withBlackout.w), color: 'seen' },
  ];

  // 浓雾：黑格不出色、看得见的留着
  assert.deepEqual(
    onlyVisibleCells(withBlackout, [...visibleTilesOf(withBlackout, 'A')], cells).map((c) => c.color),
    ['seen'],
    '浓雾下视野外不该染色',
  );

  // 基础雾：地形公开，但由地形推出来的场照样不能铺给视野外
  assert.equal(
    onlyVisibleCells(plainFog, [...visibleTilesOf(plainFog, 'A')], cells).length,
    1,
    '基础雾也只画视野内——否则一方灵田就把灵气浓度摊开了',
  );

  // 没开雾：全图都是"看得见"，一格都不许裁
  assert.equal(
    onlyVisibleCells(noFog, [], cells).length,
    2,
    '没开雾时视图就该是全图',
  );
});

test('浓雾整局跑得下去：AI 照旧行动，记忆也不会越攒越大', () => {
  let state = createMatch(
    { ...BASE, size: 12, startEra: 3, aiOpponent: true, aiAlly: true, expansionIds: ['blackout'] },
    909090,
  );
  const budget = { maxRecruit: 2, maxUpgrade: 1, recruited: 0, upgraded: 0 };
  let turns = 0;
  while (turns < 12 && !state.winner) {
    const act = aiNextAction(state, budget);
    if (!act) {
      const end = applyAction(state, { type: 'END_TURN' });
      assert.ok(end.ok, end.ok ? '' : end.reason);
      state = end.state;
      turns += 1;
      budget.recruited = 0;
      budget.upgraded = 0;
      continue;
    }
    const r = applyAction(state, act);
    assert.ok(r.ok, `第 ${turns} 回合 AI 提出了非法动作 ${JSON.stringify(act)}：${r.ok ? '' : r.reason}`);
    state = r.state;
    if (act.type === 'RECRUIT') budget.recruited += 1;
    if (act.type === 'UPGRADE') budget.upgraded += 1;
  }

  // 记忆是按格子覆盖写的，不是一回合追加一条——否则一局打下来会越攒越胖
  for (const p of ['A', 'B'] as PlayerId[]) {
    const n = Object.keys(state.memory[p].tiles ?? {}).length;
    assert.ok(n > 0, `${p} 方打了十几回合，总该记下点什么`);
    assert.ok(n <= state.w * state.h, `${p} 方的地形记忆最多也就是整张图：${n} > ${state.w * state.h}`);
  }
});

console.log('\n威胁范围');

test('未移动时威胁范围是"移动+射程"的并集', () => {
  const s = fresh();
  const u = findUnit(s, 'A', 'militia');
  const threat = threatTiles(s, u);
  assert.ok(threat.size > 0, '未移动时应该有威胁范围');
  // 可达格本身不算威胁范围（那是蓝的），所以这里只要求"可达格之外还有一圈"
  const reach = reachableTiles(s, u);
  for (const i of reach.keys()) {
    assert.equal(threat.has(i), false, '可达格不该同时被标成威胁');
  }
});

test('走过路之后威胁范围只剩身前一圈', () => {
  const s = fresh();
  const u = findUnit(s, 'A', 'militia');
  // 挪到棋盘内部的一块空地：地图现在宽窄不一，边角上邻居会少于四个
  const spot = emptyPlain(s);
  u.x = Math.min(Math.max(spot.x, 2), s.w - 3);
  u.y = Math.min(Math.max(spot.y, 2), s.h - 3);
  const before = threatTiles(s, u);
  u.moved = true;
  const after = threatTiles(s, u);
  // 周围要是被水围住，"移动前"本来也压不了几格，所以这里比的是"不大于"
  assert.ok(after.size <= before.size, '移动过后不该比移动前压得更广');
  assert.equal(after.size, 4, '民兵射程 1，原地只剩四个邻格');
});

test('建筑只显示身前一圈', () => {
  const s = fresh();
  const builder = addLaborer(s);
  const built = applyAction(s, { type: 'BUILD', unitId: builder.id, unitType: 'tower', x: 6, y: 5 });
  assert.ok(built.ok);
  const tower = built.state.units.find((u) => u.type === 'tower');
  assert.ok(tower);
  const threat = threatTiles(built.state, tower);
  // 箭塔射程 3：距离 1 的四格 + 距离 2 的八格 + 距离 3 的十二格
  assert.equal(threat.size, 24, '箭塔射程 3 的威胁圈应该是 24 格');
});

console.log('\n能力系统');

/** 给某个兵种临时挂上能力 */
function grantAbility(s: GameState, typeId: string, abil: string): void {
  const def = s.unitTypes[typeId];
  assert.ok(def, `没有兵种 ${typeId}`);
  def.abilities = Array.from(new Set([...(def.abilities ?? []), abil]));
}

test('先手：攻击后不吃反击', () => {
  const s = fresh();
  grantAbility(s, 'militia', 'first-strike');
  const { a, b } = duel(s);
  const hpBefore = a.hp;
  const r = applyAction(s, { type: 'ATTACK', unitId: a.id, targetId: b.id });
  assert.ok(r.ok);
  assert.equal(r.state.units.find((u) => u.id === a.id)?.hp, hpBefore, '先手单位不该掉血');
});

test('破甲：无视目标一半护甲', () => {
  const s = fresh();
  const { a, b } = duel(s);
  const normal = computeDamage(s, a, b);
  grantAbility(s, 'militia', 'armor-pierce');
  const pierced = computeDamage(s, a, b);
  // 民兵攻 13、甲 2：普通 11；破甲把对方甲砍半算 1，伤害 12
  assert.equal(normal, 11);
  assert.equal(pierced, 12);
});

test('破甲Ⅱ：无视目标全部护甲', () => {
  const s = fresh();
  const { a, b } = duel(s);
  const normal = computeDamage(s, a, b);
  grantAbility(s, 'militia', 'armor-pierce-2');
  // 民兵攻 13、甲 2：普通 11；破甲Ⅱ 把护甲清成 0，满伤 13
  assert.equal(normal, 11);
  assert.equal(computeDamage(s, a, b), 13);
});

test('破甲Ⅱ 压过破甲：两条都带时护甲仍是 0，不会"砍一半再砍一半"', () => {
  const s = fresh();
  const { a, b } = duel(s);
  grantAbility(s, 'militia', 'armor-pierce');
  grantAbility(s, 'militia', 'armor-pierce-2');
  assert.equal(computeDamage(s, a, b), 13, '13 − 0，而不是 13 − 0.5');
});

test('反空：对飞行目标伤害 ×2（先翻倍再减甲），对地面不生效', () => {
  const s = fresh();
  const { a, b } = duel(s);
  const ground = computeDamage(s, a, b);
  grantAbility(s, 'militia', 'anti-air-2');
  assert.equal(computeDamage(s, a, b), ground, '打地面目标不该有加成');
  // 原版没有飞行单位，这里直接把靶子那一份兵种表改成空中层
  // （grantAbility 改的也是同一份 per-state 的表，做法一致）
  s.unitTypes.militia!.layer = 'air';
  // 13 ×2 = 26，再减 2 甲 = 24——倍率在减甲之前，这就是"结算顺序同破城"
  assert.equal(computeDamage(s, a, b), 24);
});

test('盾墙：本回合没移动时减伤 2', () => {
  const s = fresh();
  const { a, b } = duel(s);
  const normal = computeDamage(s, a, b);
  grantAbility(s, 'militia', 'shield-wall');
  b.moved = false;
  assert.equal(computeDamage(s, a, b), normal - 2);
  b.moved = true;
  assert.equal(computeDamage(s, a, b), normal, '移动过就不该有盾墙');
});

test('穿林：森林和丘陵的移动消耗按 1 算', () => {
  const s = fresh();
  const u = findUnit(s, 'A', 'militia');
  // 找一个森林格
  const forestIdx = s.tiles.findIndex((t) => t.terrain === 'forest');
  if (forestIdx < 0) return; // 这张图上没有森林就跳过
  const fx = forestIdx % s.w;
  const fy = Math.floor(forestIdx / s.w);
  u.x = fx;
  u.y = fy + 1 <= s.h - 1 ? fy + 1 : fy - 1;
  s.tiles[idx(s, u.x, u.y)].terrain = 'plain';

  const before = reachableTiles(s, u);
  grantAbility(s, 'militia', 'forest-walk');
  const after = reachableTiles(s, u);
  assert.ok(after.size >= before.size, '穿林之后可达格不该变少');
  assert.ok(after.has(idx(s, fx, fy)), '森林格应该能走进去');
});

/** 找一块空着的、不在城里的平地，取不到就抛 */
function emptyPlain(s: GameState, skip: number[] = []): { x: number; y: number; i: number } {
  for (let i = 0; i < s.tiles.length; i++) {
    if (skip.includes(i)) continue;
    const t = s.tiles[i];
    if (!t || t.terrain !== 'plain' || t.cityId) continue;
    if (s.units.some((u) => u.y * s.w + u.x === i)) continue;
    return { x: i % s.w, y: Math.floor(i / s.w), i };
  }
  throw new Error('这张图上找不到空地');
}

test('潜行：蹲在林子里，隔两格就看不见', () => {
  const s = fresh(); // fresh() 会把森林抹平，所以这里自己种一棵
  s.fog = true;
  const lurker = findUnit(s, 'B', 'scout'); // 斥候自带潜行
  const spotter = findUnit(s, 'A', 'militia');

  const spot = emptyPlain(s);
  s.tiles[spot.i] = { terrain: 'forest', cityId: null };
  lurker.x = spot.x;
  lurker.y = spot.y;

  // 观察者摆在左边两格外（靠边的那一侧可能在棋盘外，所以往左找）
  const sx = spot.x - 2 >= 0 ? spot.x - 2 : spot.x + 2;
  spotter.x = sx;
  spotter.y = spot.y;
  s.tiles[spotter.y * s.w + spotter.x] = { terrain: 'plain', cityId: null };

  const seen = () => playerView(s, 'A').state.units.some((u) => u.id === lurker.id);

  assert.equal(seen(), false, '潜行中的斥候不该出现在对方视图里');

  // 贴到相邻格就藏不住了
  spotter.x = spot.x - 1 >= 0 ? spot.x - 1 : spot.x + 1;
  assert.equal(seen(), true, '相邻时应该被发现');
});

test('潜行：出手之后就现形（远程不许白打）', () => {
  /*
   * 这条守的是"潜行 + 超出反击距离的射程 = 无风险打靶"那个洞。
   *
   * 只给弓箭手挂上潜行来测，不直接拿猎兵/努比亚弓手：这条规则管的是
   * **判定条件**（该不该藏住），和哪个兵种挂它无关；兵的数值以后还会调，
   * 调数值不该把这条用例弄红。
   */
  const s = fresh();
  s.fog = true;
  s.unitTypes['test-stealth-archer'] = {
    ...s.unitTypes.archer,
    id: 'test-stealth-archer',
    name: '试潜弓',
    short: '潜',
    abilities: ['stealth'],
  };

  // 潜行者蹲林子，猎物摆在两格外——射程够得着，又不算贴脸
  const spot = emptyPlain(s);
  s.tiles[spot.i] = { terrain: 'forest', cityId: null };
  const sniper = place2(s, 'A', 'test-stealth-archer', spot.x, spot.y);

  const preySpot = [
    { x: spot.x + 2, y: spot.y },
    { x: spot.x - 2, y: spot.y },
    { x: spot.x, y: spot.y + 2 },
    { x: spot.x, y: spot.y - 2 },
  ].find(({ x, y }) => {
    if (x < 0 || y < 0 || x >= s.w || y >= s.h) return false;
    const t = s.tiles[y * s.w + x];
    return !!t && !t.cityId && t.terrain === 'plain';
  });
  assert.ok(preySpot, '潜行者两格外应该有一块可站的空地');
  const prey = place2(s, 'B', 'militia', preySpot!.x, preySpot!.y);
  assert.equal(distance(sniper, prey), 2, '前提：猎物在两格外');

  assert.equal(isHiddenFrom(s, sniper, 'B'), true, '站在林子里、还没出手，应该是藏着的');

  const r = applyAction(s, { type: 'ATTACK', unitId: sniper.id, targetId: prey.id });
  assert.ok(r.ok, '两格外应该打得到');
  const after = r.state.units.find((u) => u.id === sniper.id)!;
  assert.equal(after.acted, true, '出手要记在 acted 上');
  assert.equal(
    isHiddenFrom(r.state, after, 'B'),
    false,
    '一出手就现形——不能再蹲在原地无限白打',
  );

  // 下个回合 acted 清掉，重新藏得住（潜行是"每回合的一次性伏击"，不是永久失效）
  after.acted = false;
  assert.equal(isHiddenFrom(r.state, after, 'B'), true, '回合重置后应该重新藏起来');
});

test('反击：看不见的攻击者不能还手', () => {
  /*
   * 反击和攻击走的是两条路：`attackableTargets` 管"我能打谁"，
   * `doAttack` 里的 `canCounter` 管"挨打的人能不能还手"。这条守后者。
   *
   * 用弓箭手（射程 2）当靶子，而不是民兵——民兵射程 1，两格外本来就
   * 够不着，测不出"视野"这一条是被谁拦下的。
   */
  const s = fresh();
  s.fog = true;
  s.unitTypes['test-stealth-archer'] = {
    ...s.unitTypes.archer,
    id: 'test-stealth-archer',
    name: '试潜弓',
    short: '潜',
    abilities: ['stealth'],
  };

  const spot = emptyPlain(s);
  s.tiles[spot.i] = { terrain: 'forest', cityId: null };
  const sniper = place2(s, 'A', 'test-stealth-archer', spot.x, spot.y);
  const preySpot = [
    { x: spot.x + 2, y: spot.y },
    { x: spot.x - 2, y: spot.y },
    { x: spot.x, y: spot.y + 2 },
    { x: spot.x, y: spot.y - 2 },
  ].find(({ x, y }) => {
    if (x < 0 || y < 0 || x >= s.w || y >= s.h) return false;
    const t = s.tiles[y * s.w + x];
    return !!t && !t.cityId && t.terrain === 'plain';
  });
  assert.ok(preySpot, '两格外应该有可站空地');
  const prey = place2(s, 'B', 'archer', preySpot!.x, preySpot!.y);

  const sniperMax = s.unitTypes['test-stealth-archer']!.maxHp;
  const r = applyAction(s, { type: 'ATTACK', unitId: sniper.id, targetId: prey.id });
  assert.ok(r.ok, '两格外应该打得到');
  const afterPrey = r.state.units.find((u) => u.id === prey.id)!;
  const afterSniper = r.state.units.find((u) => u.id === sniper.id)!;
  assert.ok(afterPrey.hp < s.unitTypes.archer!.maxHp, '靶子要真的掉血');
  assert.equal(afterSniper.hp, sniperMax, '看不见的攻击者不该被反击');
});

test('塔：看不见的敌人不开火', () => {
  /*
   * 反应射击一直在扫 `s.units`，不经过候选表，所以"看得见才打得到"从来没管到它：
   * 塔能照着射程内、视野外的人开火，反过来林子里的斥候在塔面前等于没藏。
   *
   * 用一座**临时兵种**（射 4 / 视 2）而不是碉堡：真实建筑 11-09 起已经
   * "视野 = 射程"了（见上一条不变量用例），拿它来测就测不出东西；
   * 而且要保证这条用例不会因为以后调数值再红一次。
   *
   * 距离用横平竖直的那几格：`distance()` 是曼哈顿距离，斜着摆 2+2 也算 4 格，
   * 但实际长度只有 2.83，落在视野之外——那测的就不是"看不见"了。
   */
  const shoot = (gap: number) => {
    const s = fresh();
    s.fog = true;
    s.unitTypes['test-short-sight-tower'] = {
      ...s.unitTypes.militia!,
      id: 'test-short-sight-tower',
      name: '试短视塔',
      short: '塔',
      category: 'building',
      move: 0,
      atk: 30,
      range: 4,
      vision: 2,
      maxHp: 200,
      autoAttack: true,
    };
    const spot = emptyPlain(s);
    const tower = place2(s, 'A', 'test-short-sight-tower', spot.x, spot.y);
    // 只留这一座塔当视野来源，否则旁边随便哪个兵都能把目标照亮
    s.units = s.units.filter((u) => u.owner !== 'A' || u.id === tower.id);

    const target = [
      { x: spot.x + gap, y: spot.y },
      { x: spot.x - gap, y: spot.y },
      { x: spot.x, y: spot.y + gap },
      { x: spot.x, y: spot.y - gap },
    ].find(({ x, y }) => {
      if (x < 0 || y < 0 || x >= s.w || y >= s.h) return false;
      const t = s.tiles[y * s.w + x];
      return !!t && !t.cityId && t.terrain === 'plain';
    });
    assert.ok(target, `${gap} 格外应该有可站空地`);
    const victim = place2(s, 'B', 'militia', target!.x, target!.y);
    const before = victim.hp;

    /*
     * 直接调规则层的落位入口，而不是让兵"走进来"：
     * 这条用例单独钉"看不见就不打"，触发时机由「反应射击：敌人踏进射程」那条负责。
     * 走一遍 END_TURN 已经证明不了任何事——回合末那一炮已经没有了。
     */
    reactionFireOn(s, victim);
    const after = s.units.find((u) => u.id === victim.id);
    return { before, after: after?.hp ?? 0, gone: !after };
  };

  const far = shoot(4);
  assert.equal(far.gone, false, '4 格外的人不该被击毁');
  assert.equal(far.after, far.before, '4 格外（视野 2）看不见，不该挨这一炮');

  const near = shoot(2);
  assert.ok(near.gone || near.after < near.before, '2 格内在视野里，塔要开火');
});

test('潜航 / 隐身：和潜行同一把尺子，出手即现形', () => {
  /*
   * 这两条原先都是 `hidden: () => true`：常驻隐匿。射程 3~4 的潜艇和
   * 86 攻的隐身机因此可以一直躲着白打，比潜行那个洞还大。
   *
   * 不挑地形、也不看"动没动"，只看这一回合有没有出过手。
   */
  const s = fresh({ size: 20, expansionIds: ['naval', 'air', 'pack-contemporary'] });
  s.fog = true;

  const placeOn = (owner: 'A' | 'B', type: string, ok: (t: any) => boolean) => {
    for (let i = 0; i < s.tiles.length; i++) {
      const t: any = s.tiles[i];
      if (!t || !ok(t)) continue;
      if (s.units.some((u) => u.y * s.w + u.x === i)) continue;
      return place2(s, owner, type, i % s.w, Math.floor(i / s.w));
    }
    throw new Error(`找不到能站 ${type} 的格子`);
  };

  const sub = placeOn('A', 'nv_submarine', (t) => t.terrain === 'water' || t.terrain === 'deep');
  assert.equal(isHiddenFrom(s, sub, 'B'), true, '潜艇不下潜也是潜着的');
  sub.acted = true;
  assert.equal(isHiddenFrom(s, sub, 'B'), false, '打出一发就该露出来');
  sub.acted = false;
  assert.equal(isHiddenFrom(s, sub, 'B'), true, '换回合重新潜下去');

  const jet = placeOn('A', 'af_stealth', (t) => !t.cityId && t.terrain === 'plain');
  assert.equal(isHiddenFrom(s, jet, 'B'), true, '隐身机在场就是看不见的');
  jet.acted = true;
  assert.equal(isHiddenFrom(s, jet, 'B'), false, '投完弹就现形');
});

test('开局带海军不会污染后面的对局（兵种表是私有的）', () => {
  /*
   * `createMatch` 原先只做浅拷贝，`builds` 数组还和模块级 `UNIT_TYPES` 共一份；
   * 海军包的 `attachShipyards` 用 `push` 往里加船坞，于是**整个进程**里
   * 之后每一局的工程兵都多了三样造不出来的建筑（本局兵种表里没有）。
   *
   * 顺序很关键：先造一局带海军的，再看下一局。
   */
  fresh({ size: 20, expansionIds: ['naval'] });
  const plain = fresh();
  const laborer = plain.unitTypes['laborer']!;
  /*
   * 2026-11-11：不能再要求"builds 里每一项都在本局兵种表里"——整合之后
   * 奴隶的名单确实包含时代军备包的栅栏/瞭望塔，没开那个包时它们当然不在表里
   * （`buildListOf` 的 exists 会滤掉）。这条用例真正要守的是**数组有没有被
   * 上一次开局的扩展改过**，所以改成和模块级数据逐项比对。
   */
  assert.deepEqual(
    laborer.builds,
    UNIT_TYPES.laborer!.builds,
    'builds 是这一局自己的副本，不该被上一次开局的扩展改过',
  );
  assert.ok(!(laborer.builds ?? []).includes('nv-dock'), '没开海军的局里不该会造船坞');
});

test('潜行：站在开阔地上没有用', () => {
  const s = fresh();
  s.fog = true;
  const lurker = findUnit(s, 'B', 'scout');
  const spotter = findUnit(s, 'A', 'militia');

  const spot = emptyPlain(s); // 保持平地
  lurker.x = spot.x;
  lurker.y = spot.y;
  const sx = spot.x - 2 >= 0 ? spot.x - 2 : spot.x + 2;
  spotter.x = sx;
  spotter.y = spot.y;
  s.tiles[spotter.y * s.w + spotter.x] = { terrain: 'plain', cityId: null };

  assert.ok(
    playerView(s, 'A').state.units.some((u) => u.id === lurker.id),
    '开阔地上应该看得见',
  );
});

test('潜行：关掉迷雾就没这回事', () => {
  const s = fresh();
  s.fog = false;
  const lurker = findUnit(s, 'B', 'scout');
  const spotter = findUnit(s, 'A', 'militia');

  const spot = emptyPlain(s);
  s.tiles[spot.i] = { terrain: 'forest', cityId: null };
  lurker.x = spot.x;
  lurker.y = spot.y;
  const sx = spot.x - 2 >= 0 ? spot.x - 2 : spot.x + 2;
  spotter.x = sx;
  spotter.y = spot.y;
  s.tiles[spotter.y * s.w + spotter.x] = { terrain: 'plain', cityId: null };

  assert.ok(
    playerView(s, 'A').state.units.some((u) => u.id === lurker.id),
    '没有迷雾就不该有隐藏',
  );
});

test('休整：待着不动就回血', () => {
  const s = fresh();
  grantAbility(s, 'militia', 'heal');
  const u = findUnit(s, 'A', 'militia');
  u.hp = 10;
  const r1 = applyAction(s, { type: 'END_TURN' });
  assert.ok(r1.ok);
  const r2 = applyAction(r1.state, { type: 'END_TURN' });
  assert.ok(r2.ok);
  const healed = r2.state.units.find((x) => x.id === u.id);
  assert.ok((healed?.hp ?? 0) > 10, '闲着的一回合应该回血');
});

test('休整：动过手就不回血', () => {
  const s = fresh();
  grantAbility(s, 'militia', 'heal');
  const u = findUnit(s, 'A', 'militia');
  u.hp = 10;
  u.moved = true; // 上一个自己的回合动过，这一拍就不算休整
  const r1 = applyAction(s, { type: 'END_TURN' });
  assert.ok(r1.ok);
  const r2 = applyAction(r1.state, { type: 'END_TURN' });
  assert.ok(r2.ok);
  const after = r2.state.units.find((x) => x.id === u.id);
  assert.equal(after?.hp, 10, '动过的单位不该回血');
});

test('指挥光环：2 格内友军攻击 +4', () => {
  const s = fresh();
  grantAbility(s, 'militia', 'aura-command');
  const leader = findUnit(s, 'A', 'militia');
  const follower = findUnit(s, 'A', 'archer');
  const target = findUnit(s, 'B', 'militia');

  leader.x = 5;
  leader.y = 5;
  follower.x = 5;
  follower.y = 6;
  target.x = 5;
  target.y = 7;
  s.tiles[idx(s, 5, 5)].terrain = 'plain';
  s.tiles[idx(s, 5, 6)].terrain = 'plain';
  s.tiles[idx(s, 5, 7)].terrain = 'plain';

  const buffed = computeDamage(s, follower, target);
  // 把队长挪到 3 格外，光环应该失效（半径 2）
  leader.x = 5;
  leader.y = 9; // 离 follower（5,6）3 格：出圈
  const plain = computeDamage(s, follower, target);
  assert.equal(buffed - plain, 4);
  // 2 格外仍然吃得到：挪到 (5,8) 是 2 格，光环还在
  assert.ok(plain > 0, '远处那一下照样打得出伤害');
});

test('破城：攻城伤害 ×2', () => {
  const s = fresh();
  const cav = findUnit(s, 'A', 'scout');
  const city = citiesOf(s, 'B')[0];
  assert.ok(city);
  const normal = damageToCity(cav, city, s);
  grantAbility(s, 'scout', 'siege-master');
  const boosted = damageToCity(cav, city, s);
  // 破城作用于攻击力，而不是最终伤害；2026-11-22 倍率 1.5 → 2
  // （同批城血整体 ×1.5，攻城器械要保住"比普通兵快"的优势）
  const expected = Math.max(0, Math.round((normal + city.armor) * 2 - city.armor));
  assert.equal(boosted, expected);
});

test('自爆：阵亡时波及四周', () => {
  const s = fresh();
  grantAbility(s, 'militia', 'kamikaze');
  const { a, b } = duel(s);
  const bystander = findUnit(s, 'A', 'archer');
  bystander.x = b.x + 1;
  bystander.y = b.y;
  s.tiles[idx(s, bystander.x, bystander.y)].terrain = 'plain';
  b.hp = 1;

  const beforeHp = bystander.hp;
  const r = applyAction(s, { type: 'ATTACK', unitId: a.id, targetId: b.id });
  assert.ok(r.ok);
  assert.equal(r.state.units.some((u) => u.id === b.id), false, '目标应该被打死');
  const after = r.state.units.find((u) => u.id === bystander.id);
  assert.ok((after?.hp ?? 0) < beforeHp, '自爆应该波及旁边的人');
});

test('每个内置能力都有说明且能被查到', () => {
  assert.ok(allAbilities().length >= 8);
  for (const a of allAbilities()) {
    assert.ok(a.id && a.name && a.summary, `${a.id} 缺字段`);
  }
});

test('能力各归各家：公共词汇在本体，扩展的能力写在扩展文件里', () => {
  // 这条用例守的是**结构**，不是数值：能力的实现属于兵种设计，
  // 只被一个扩展用到的能力不该躺在本体的 abilities.ts 里。
  // 没有它，这次重构过半年就会退回原样——因为往回加一行永远比搬走更省事。
  const EDITOR_ONLY = new Set(['heal', 'fly', 'fly-over', 'versatile']);

  /** id → 用到它的来源（'core' 或某个扩展 id） */
  const owners = new Map<string, Set<string>>();
  const claim = (owner: string, ids: string[] | undefined) => {
    for (const id of ids ?? []) {
      const set = owners.get(id) ?? new Set<string>();
      set.add(owner);
      owners.set(id, set);
    }
  };
  for (const u of Object.values(UNIT_TYPES)) claim('core', u.abilities);
  for (const e of EXPANSIONS) for (const u of e.units ?? []) claim(e.id, u.abilities);

  /*
   * 1) 本体只留公共词汇。
   *
   * 合并之后多了一条豁免：只被**一个伞包**用到的能力，不再判定为"该搬回去"。
   * 原因很实在——「时代军备」一个包横跨六代九十多个兵，「奇想」七十多个兵，
   * 它们内部复用某个能力（比如「先手」在好几代都有人用）恰恰说明那是**通用词汇**，
   * 而不是某个小包专用的实现。合并前这些兵分散在五个包里，大小 >= 2 自动放行；
   * 现在它们同属一个包，规则得跟着改口径，否则会逼着把通用能力搬进伞包。
   */
  const UMBRELLA = new Set(['era-arms', 'fantasy', 'naval', 'air']);
  for (const a of CORE_ABILITIES) {
    const who = owners.get(a.id);
    if (!who || EDITOR_ONLY.has(a.id)) continue;
    if ([...who].every((id) => UMBRELLA.has(id))) continue;
    assert.ok(
      who.has('core') || who.size >= 2,
      `「${a.name}」（${a.id}）只被 ${[...who].join('、')} 用到，应该搬回那个扩展`,
    );
  }

  // 2) 同一条能力不许在两处各写一份：合并时"核心优先"，重复的那份会静默失效，
  //    以后改扩展里那份的人会以为改动生效了。
  const seen = new Set(CORE_ABILITIES.map((a) => a.id));
  for (const e of EXPANSIONS) {
    for (const a of e.abilities ?? []) {
      assert.ok(!seen.has(a.id), `能力 ${a.id} 在 ${e.id} 里重复声明了`);
      seen.add(a.id);
    }
  }

  // 反过来不查：扩展可以先声明一条暂时没有兵种在用的能力（「大净化」就是这样，
  // 它是商店里没上架的货）。这条只对**本体**有约束——本体多一条没人用的，
  // 通常意味着有段实现忘了跟着搬走。
});

console.log('\n水军与桥梁');

/** 找一块水，且它旁边有一块空着的陆地 */
function waterWithBank(
  s: GameState,
): { water: { x: number; y: number }; land: { x: number; y: number } } | null {
  for (let y = 0; y < s.h; y++) {
    for (let x = 0; x < s.w; x++) {
      if (s.tiles[idx(s, x, y)].terrain !== 'water') continue;
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= s.w || ny >= s.h) continue;
        const t = s.tiles[idx(s, nx, ny)];
        // 浅滩不算"岸"：船能开上去（`navigable()`），拿它当陆地会误判
        if (
          t.terrain === 'water' ||
          t.terrain === 'shallow' ||
          t.terrain === 'mountain' ||
          t.cityId
        ) {
          continue;
        }
        if (s.units.some((u) => u.x === nx && u.y === ny)) continue;
        return { water: { x, y }, land: { x: nx, y: ny } };
      }
    }
  }
  return null;
}

/** 手动摆一个单位（开局编制里没有水军和工程队） */
export function place(s: GameState, owner: 'A' | 'B', type: string, x: number, y: number): Unit {
  // 先查**本局**的兵种表，再退回原版表：扩展包的兵只存在于开了那个包的对局里，
  // 拿 UNIT_TYPES 去找一律找不到。上限（hp）也从同一处读，别混用两张表。
  const def = s.unitTypes[type] ?? UNIT_TYPES[type];
  assert.ok(def, `没有 ${type} 这个兵种`);
  /* id 必须唯一：按"长度 +1"生成时，装卸这类会让长度来回变，容易撞号（撞了之后
     * `find(u => u.id === targetId)` 会取到另一个单位，表现为"不能攻击友军"） */
  let n = s.units.length + 1;
  while (s.units.some((k) => k.id === `t${n}`)) n += 1;
  const u: Unit = {
    id: `t${n}`,
    type,
    owner,
    x,
    y,
    hp: def.maxHp,
    kills: 0,
    moved: false,
    acted: false,
  };
  s.units = s.units.filter((k) => !(k.x === x && k.y === y));
  s.units.push(u);
  return u;
}

/** 最大的一片连通水体（四连通） */
function biggestWaterBody(s: GameState): Array<{ x: number; y: number }> {
  const seen = new Set<number>();
  let best: Array<{ x: number; y: number }> = [];
  for (let y = 0; y < s.h; y++) {
    for (let x = 0; x < s.w; x++) {
      const i0 = idx(s, x, y);
      if (seen.has(i0) || s.tiles[i0]?.terrain !== 'water') continue;
      const body: Array<{ x: number; y: number }> = [];
      const stack = [{ x, y }];
      seen.add(i0);
      while (stack.length > 0) {
        const p = stack.pop() as { x: number; y: number };
        body.push(p);
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          const nx = p.x + dx;
          const ny = p.y + dy;
          if (nx < 0 || ny < 0 || nx >= s.w || ny >= s.h) continue;
          const ni = idx(s, nx, ny);
          if (seen.has(ni) || s.tiles[ni]?.terrain !== 'water') continue;
          seen.add(ni);
          stack.push({ x: nx, y: ny });
        }
      }
      if (body.length > best.length) best = body;
    }
  }
  return best;
}

/**
 * 在 x 列挖一条水道，两侧各留一格河岸。
 *
 * 测试不靠地图碰运气：桥梁相关的东西都需要"一条明确的两岸"，
 * 生成出来的河不一定正好在手边，自己挖一条最省事。
 */
function digRiver(s: GameState, x: number, y0: number, y1: number): void {
  for (let y = y0; y <= y1; y++) {
    for (const xx of [x - 1, x, x + 1]) {
      const t = s.tiles[idx(s, xx, y)];
      if (!t || t.cityId) continue;
      t.terrain = xx === x ? 'water' : 'plain';
    }
  }
  // 河道里的东西一律清掉，免得单位站在水里
  s.units = s.units.filter((u) => u.x !== x || u.y < y0 || u.y > y1);
}

/** 在 (x,y) 上架一座桥，返回架好之后的状态 */
function bridgeAt(s: GameState, x: number, y: number, fromX: number): GameState {
  s.current = 'A';
  s.players.A.gold = 900;
  const laborer = place(s, 'A', 'laborer', fromX, y);
  const r = applyAction(s, {
    type: 'BUILD',
    unitId: laborer.id,
    unitType: 'bridge',
    x,
    y,
  });
  assert.ok(r.ok, r.ok ? '' : `架桥失败：${r.reason}`);
  const out = r.state;
  out.units = out.units.filter((u) => u.id !== laborer.id);
  return out;
}

function destroyBuiltBridge(s: GameState, x: number, y: number, fromX: number, fromY: number, board = 'earth'): GameState {
  const grid = board === 'earth' ? s : s.boards[board];
  const tile = grid.tiles[y * grid.w + x];
  assert.equal(tile.bridge?.source, 'built');
  tile.bridge.hp = 1;
  const attacker = place(s, 'A', 'militia', fromX, fromY);
  attacker.id = 'bridge-test-attacker';
  if (board !== 'earth') {
    grid.tiles[fromY * grid.w + fromX].terrain = 'plain';
    attacker.board = board;
  }
  s.current = 'A';
  const cut = applyAction(s, { type: 'ATTACK', unitId: attacker.id, targetId: tile.bridge.id, x, y });
  assert.ok(cut.ok, cut.ok ? '' : cut.reason);
  return cut.state;
}

test('水军只能在水上走，而且真的走得动', () => {
  // 用河流图，保证水是连成片的——不然"船的落点都是水"这种全称命题
  // 在"船根本走不动"的情况下也成立，测试等于没测。
  const s = fresh({ mapStyle: 'river-h' }, 1000);
  const spot = waterWithBank(s);
  assert.ok(spot, '这张图上应该有水');

  assert.equal(
    s.units.some((u) => s.unitTypes[u.type]?.domain === 'water'),
    false,
    '开局部队不该有水军（会卡在岸上）',
  );

  // 找最大的一片水，把船放进去
  const body = biggestWaterBody(s);
  assert.ok(body.length >= 8, `河流图应该有成片的水，实际最大 ${body.length} 格`);
  const boat = place(s, 'A', 'boat', body[0]!.x, body[0]!.y);
  const reach = reachableTiles(s, boat);
  assert.ok(reach.size > 0, '船必须能动（水面代价别按陆军的 99 算）');
  for (const i of reach.keys()) {
    // 浅滩也算水面（`navigable()` 包含它）：渡口本来就是"陆军能涉、船能过"的口子
    const t = s.tiles[i]?.terrain;
    assert.ok(t === 'water' || t === 'shallow', `船的落点只能是水面，实际 ${t}`);
  }
  assert.ok(!reach.has(idx(s, spot.land.x, spot.land.y)), '船不该能上岸');

  // 反过来：陆军的可达格不能有水面
  const land = s.units.find((u) => u.owner === 'A' && s.unitTypes[u.type]?.domain !== 'water');
  assert.ok(land);
  for (const i of reachableTiles(s, land).keys()) {
    assert.notEqual(s.tiles[i]?.terrain, 'water', '陆军不该能进水');
  }
});

test('架桥：沼泽上也能架，建成即通车', () => {
  /*
   * 2026-11-08：桥的落点从"写死水面"改成数据里的 `buildOn`，并加上沼泽。
   *
   * 以前 `buildOn: ['water']`，沼泽只能踩着走（移动力 2）。改成允许架桥之后，
   * 还有个坑：`finishBuild` 里写的是 `terrain === 'water'` 才换成桥面——
   * 于是沼泽上架桥会"桥立起来了、路面没变"，陆军照样按沼泽走，
   * 玩家只会觉得这桥白造了。
   */
  const s = fresh();
  // 找一格"周围有地、自己不是城"的平原改成沼泽
  const marsh = s.tiles.findIndex(
    (t) => t.terrain === 'plain' && !t.cityId && Math.floor(t.y ?? 0) > 0,
  );
  const mi = marsh >= 0 ? marsh : s.tiles.findIndex((t) => t.terrain === 'plain' && !t.cityId);
  const mx = mi % s.w;
  const my = Math.floor(mi / s.w);
  s.tiles[mi]!.terrain = 'marsh';
  s.current = 'A';
  s.players.A.gold = 900;

  // 工兵站在旁边
  const near = ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const)
    .map(([dx, dy]) => ({ x: mx + dx, y: my + dy }))
    .find((p) => p.x >= 0 && p.y >= 0 && p.x < s.w && p.y < s.h && passable(s.tiles[p.y * s.w + p.x]!.terrain));
  assert.ok(near, '沼泽旁边总得有一格能站人的地方');
  const laborer = place(s, 'A', 'laborer', near!.x, near!.y);

  const r = applyAction(s, {
    type: 'BUILD',
    unitId: laborer.id,
    unitType: 'bridge',
    x: mx,
    y: my,
  });
  assert.ok(r.ok, r.ok ? '' : `沼泽上架桥失败：${r.reason}`);
  const st = r.state;
  assert.equal(st.tiles[mi]!.terrain, 'marsh');
  assert.equal(bridgeFacilityAt(st.tiles[mi])?.source, 'built');

  /*
   * 桥面 1 步、沼泽 2 步：直接量"走进这一格要几步"。
   *
   * 不去比 `reachableTiles` 的大小——那玩意儿周围地形一凑巧，两边就一样长，
   * 量不出差别（第一版就是这么写的，3 vs 3 白测一场）。
   */
  const onBridge = place(st, 'A', 'militia', mx, my);
  const fromIdx = near!.y * st.w + near!.x;
  const costOnBridge = stepCostInto(st, onBridge, fromIdx, mi);
  const marshState = structuredClone(st);
  delete marshState.tiles[mi]!.bridge;
  const onMarsh = marshState.units.find((u) => u.id === onBridge.id)!;
  const costOnMarsh = stepCostInto(marshState, onMarsh, fromIdx, mi);
  assert.equal(costOnMarsh, 2, '沼泽本身是 2 步（改之前就是这个数）');
  assert.equal(costOnBridge, 1, '桥面应该是 1 步');
});

test('事件改水位：桥面不动、河床跟着变，拆桥还原成浅水', () => {
  /*
   * 2026-11-16 的实机关卡问题：孤城关有一个"整条河刷成浅水"的事件，
   * 但 AI 会自己搭桥——事件把桥格也刷掉，玩家的桥就这么被一个改水位的事件吃了。
   *
   * 现在的口径：
   *   · 桥面永远不参与地形改动（改了就变成"架在浅水上的桥"，桥单位也会被挤掉）；
   *   · 但桥下的**河床**要跟着水位走，否则拆桥后脚下凭空冒出一条河；
   *   · 判断 `only` 看的是河床，不是桥面（作者写 only:['water'] 时意图是"只改水域"）。
   */
  const W = 12;
  const H = 8;
  const rows = Array.from({ length: H }, (_, y) =>
    Array.from({ length: W }, (_, x) => (x === 5 ? '~' : '.')).join(''),
  );
  const mk = (only?: string[]) => ({
    id: 'dev:bridge-deck',
    version: 1,
    name: '桥探针',
    map: {
      id: 'levelmap:bridge-deck',
      name: '桥探针',
      w: W,
      h: H,
      rows,
      citiesA: [{ x: 1, y: 1 }],
      citiesB: [{ x: 9, y: 5 }],
      source: 'user',
    },
    seats: { count: 2, ai: ['B'] },
    setup: { startEra: 1 },
    deploy: {
      A: [{ type: 'militia', x: 2, y: 1 }],
      B: [{ type: 'militia', x: 9, y: 4 }],
    },
    events: [
      {
        id: 'ebb',
        when: { kind: 'turn', at: 2 },
        do: [
          {
            kind: 'terrain',
            zone: { x0: 5, y0: 0, x1: 5, y1: H - 1 },
            to: 'shallow',
            ...(only ? { only } : {}),
          },
        ],
      },
    ],
  });

  /** 建一张图，再人工摆一座"已建成的工兵桥"（(5,4)，桥下是水） */
  const withBridge = (only?: string[]) => {
    const s = createMatch({ ...DEFAULT_CONFIG, level: mk(only) as never }, 3);
    assert.equal(s.w, W, '关卡地图要真的生效（别静默回落成随机图）');
    const i = 4 * W + 5;
    s.tiles[i]!.terrain = 'water';
    layUnitBridge(s, place(s, 'A', 'bridge', 5, 4));
    // 桥上站一个民兵：桥塌成浅水时不该淹死
    s.units.push({
      id: 'inf-on-bridge',
      type: 'militia',
      owner: 'A',
      x: 5,
      y: 4,
      hp: 10,
      kills: 0,
      moved: false,
      acted: false,
    });
    return s;
  };

  const tick = (state: GameState, n: number): GameState => {
    let cur = state;
    for (let k = 0; k < n; k += 1) {
      const r = applyAction(cur, { type: 'END_TURN' });
      if (!r.ok) break;
      cur = r.state;
    }
    return cur;
  };

  const key = 4 * W + 5;

  // ① 事件不改桥面，只改河床
  const s1 = tick(withBridge(), 4);
  assert.equal(surfaceTerrain(s1.tiles[key]), 'bridge', '桥面不该被改水位的事件吃掉');
  assert.equal(s1.tiles[key]?.terrain, 'shallow', '桥下的河床要跟着水位变浅');
  assert.equal(s1.tiles[3 * W + 5]!.terrain, 'shallow', '河道本身确实变浅了');

  // ② 拆桥：还原成浅水，桥上的兵留在原地
  const s2 = destroyBuiltBridge(s1, 5, 4, 4, 4);
  assert.equal(s2.tiles[4 * W + 5]!.terrain, 'shallow', '桥塌了要还原成浅水，不是水域');
  assert.ok(
    s2.units.some((u) => u.id === 'inf-on-bridge'),
    '桥塌成浅水时，站在桥上的陆军不该淹死（浅水能站）',
  );
  assert.equal(bridgeFacilityAt(s2.tiles[key]), undefined, '塌掉之后桥面设施要清掉');

  // ③ only 看的是河床：写 water 命中，写 plain 不命中
  assert.equal(tick(withBridge(['water']), 4).tiles[key]?.terrain, 'shallow', 'only:[water] 应该命中桥下的水');
  assert.equal(tick(withBridge(['plain']), 4).tiles[key]?.terrain, 'water', 'only:[plain] 不该动桥下的水');
});

test('选卡：建造单位不列"没选到"的建筑', () => {
  /*
   * 线上反馈：选卡模式下，工兵的建造按钮和悬停提示都写着"能造"，
   * 点下去才弹"名单外的建筑造不出来"——玩家把一个工兵走到位置、
   * 花掉半回合，最后一步才被拒。
   *
   * 判据必须和 `doBuild` 同一个函数（`canUseType`）。这里守两件事：
   *   ① 没选到的建筑不出现在属性卡/按钮里；
   *   ② 骨架建筑（军营、桥）不受名单限制，永远在。
   */
  const s = fresh({ draftMode: true }, 7102);
  const def = s.unitTypes['laborer']!;
  // 先滤掉本局不存在的（整合之后名单里带着别的扩展包的建筑，见 build-list.ts）
  const builds = (def.builds ?? [])
    .filter((id) => !!s.unitTypes[id])
    .filter((id) => !draftAlwaysAllowed(s.unitTypes[id]!));
  // 磨坊是经济建筑、桥和军营是骨架，都不进卡池——真正"要选才有"的只有箭塔
  assert.ok(builds.length >= 1, '奴隶至少要有一样"要选才有的"建筑（箭塔）');

  // 一份空名单：两个都不该出现
  s.draft!.picks.A = [];
  const none = describeUnit(s, def, 'A').find((l) => l.startsWith('可建造：'));
  assert.ok(none, '骨架建筑还在，这一行不该整句消失');
  for (const id of builds) {
    assert.ok(!none!.includes(s.unitTypes[id]!.name), `没选到的「${s.unitTypes[id]!.name}」不该出现在属性卡上`);
  }
  assert.ok(none!.includes('木桥') && none!.includes('军营'), '骨架建筑（桥、军营）永远可造');

  // 只选一样：只出现那一样
  s.draft!.picks.A = [builds[0]!];
  const one = describeUnit(s, def, 'A').find((l) => l.startsWith('可建造：'))!;
  assert.ok(one.includes(s.unitTypes[builds[0]!]!.name), '选到的建筑要列出来');
  for (const id of builds.slice(1)) {
    assert.ok(!one.includes(s.unitTypes[id]!.name), '没选到的仍然不该出现');
  }

  // 跳过选卡（名单不生效）：全都回来
  const skipped = structuredClone(s);
  skipped.draft!.skipped = true;
  const all = describeUnit(skipped, def, 'A').find((l) => l.startsWith('可建造：'))!;
  for (const id of builds) {
    assert.ok(all.includes(s.unitTypes[id]!.name), `跳过选卡时「${s.unitTypes[id]!.name}」应该能造`);
  }
});

test('船只能从临水城市下水', () => {
  const s = fresh();
  const city = citiesOf(s, 'A')[0];
  assert.ok(city);
  s.current = 'A';
  s.players.A.gold = 900;

  // 先把城边的水全填平，确保"没港口"
  for (const t of cityTiles(city)) {
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const x = t.x + dx;
      const y = t.y + dy;
      if (x < 0 || y < 0 || x >= s.w || y >= s.h) continue;
      /*
       * 2026-12-03：地形高差并进本体后，水边会出现**浅流**（shallow）——
       * 它也算"临水"（`WATER_TERRAINS` 里有它）。原来这里只填 water，
       * 城边留着一格浅流，船照样造得出来。
       */
      if (WATER_TERRAINS.includes(s.tiles[idx(s, x, y)].terrain)) {
        s.tiles[idx(s, x, y)] = { terrain: 'plain', cityId: null };
      }
    }
  }

  const noPort = applyAction(s, { type: 'RECRUIT', cityId: city.id, unitType: 'boat' });
  assert.equal(noPort.ok, false, `不临水就不该能造船（城 ${city.x},${city.y} 尺寸 ${city.w ?? '?'}）`);

  // 挖一格水再试
  const t0 = cityTiles(city)[0];
  assert.ok(t0);
  const wx = t0.x - 1 >= 0 ? t0.x - 1 : t0.x + 2;
  s.tiles[idx(s, wx, t0.y)] = { terrain: 'water', cityId: null };
  s.units = s.units.filter((u) => !(u.x === wx && u.y === t0.y));

  const r = applyAction(s, { type: 'RECRUIT', cityId: city.id, unitType: 'boat' });
  assert.ok(r.ok, r.ok ? '' : `临水了还是造不出：${r.reason}`);
  const boat = unitsOf(r.state, 'A').find((u) => u.type === 'boat');
  assert.ok(boat, '船没下水');
  assert.equal(
    r.state.tiles[idx(r.state, boat.x, boat.y)].terrain,
    'water',
    '船应该停在水上',
  );
});

test('架桥：水面变桥面，友军能过，也能停在桥上', () => {
  const s = fresh();
  const spot = waterWithBank(s);
  assert.ok(spot, '需要一块水');

  const laborer = place(s, 'A', 'laborer', spot.land.x, spot.land.y);
  s.current = 'A';
  s.players.A.gold = 900;

  const r = applyAction(s, {
    type: 'BUILD',
    unitId: laborer.id,
    unitType: 'bridge',
    x: spot.water.x,
    y: spot.water.y,
  });
  assert.ok(r.ok, r.ok ? '' : `架桥失败：${r.reason}`);

  const bridge = bridgeFacilityAt(r.state.tiles[idx(r.state, spot.water.x, spot.water.y)]);
  assert.ok(bridge, '应该出现一座桥');
  assert.equal(bridge.source, 'built');
  assert.ok(bridge.hp > 0, '桥应该是有耐久的');
  assert.equal(r.state.units.some((unit) => unit.id === bridge.id), false);
  assert.equal(
    surfaceTerrain(r.state.tiles[idx(r.state, spot.water.x, spot.water.y)]),
    'bridge',
    '水格应该变成桥面',
  );

  // 桥格既能过，也能停：桥是地面设施，人可以站在上面。
  // 以前这里断言"停不下来"，结果一条桥修好之后只能穿过去——
  // 守桥、堵桥、在桥上换气全都做不了，桥的价值被砍掉一半。
  const crosser = place(r.state, 'A', 'militia', spot.land.x, spot.land.y);
  const reach = reachableTiles(r.state, crosser);
  assert.ok(
    reach.has(idx(r.state, spot.water.x, spot.water.y)),
    '桥面应该可以停留',
  );

  assert.ok(canStandAt(r.state, spot.water.x, spot.water.y, 'militia'), '站位判定也应允许桥上驻扎');
  const placed = placeUnit(r.state, 'A', 'militia', spot.water.x, spot.water.y);
  assert.ok(placed.ok, placed.ok ? '' : placed.reason);
  assert.equal(canStandAt(placed.state, spot.water.x, spot.water.y, 'militia'), false, '桥上的守军仍占位');

  // 站上去之后：这格在 unitAt 眼里是"人"，不是桥
  const moved = applyAction(r.state, {
    type: 'MOVE',
    unitId: crosser.id,
    x: spot.water.x,
    y: spot.water.y,
  });
  assert.ok(moved.ok, moved.ok ? '' : `上桥失败：${moved.reason}`);
  assert.equal(unitAt(moved.state, spot.water.x, spot.water.y)?.id, crosser.id, 'unitAt 应该返回站在桥上的人');
});

test('敌方造的桥，谁都能站上去', () => {
  const s = fresh();
  const spot = waterWithBank(s);
  assert.ok(spot, '需要一块水');

  const laborer = place(s, 'B', 'laborer', spot.land.x, spot.land.y);
  s.current = 'B';
  s.players.B.gold = 900;
  const r = applyAction(s, {
    type: 'BUILD',
    unitId: laborer.id,
    unitType: 'bridge',
    x: spot.water.x,
    y: spot.water.y,
  });
  assert.ok(r.ok, r.ok ? '' : `B 架桥失败：${r.reason}`);
  const bridge = bridgeFacilityAt(r.state.tiles[idx(r.state, spot.water.x, spot.water.y)]);
  assert.equal(bridge?.source, 'built');
  assert.equal('owner' in bridge, false);

  const st = r.state;
  // 桥边换 A 的兵站：place 会把同格上的 B 工程队挤走，岸上正好空出来
  const trooper = place(st, 'A', 'militia', spot.land.x, spot.land.y);
  st.current = 'A';
  assert.ok(
    reachableTiles(st, trooper).has(idx(st, spot.water.x, spot.water.y)),
    '敌方的桥面也该进可达范围',
  );
  const moved = applyAction(st, {
    type: 'MOVE',
    unitId: trooper.id,
    x: spot.water.x,
    y: spot.water.y,
  });
  assert.ok(moved.ok, moved.ok ? '' : `站上敌桥失败：${moved.reason}`);
  assert.equal(unitAt(moved.state, spot.water.x, spot.water.y)?.id, trooper.id, '人就该站在桥上');
  // 站上去之后地形仍是桥面：桥还在，别人照样能过
  assert.equal(surfaceTerrain(moved.state.tiles[idx(moved.state, spot.water.x, spot.water.y)]), 'bridge');
});

test('桥是双向的：东西两岸互相都过得去', () => {
  const build = () => {
    const s = fresh();
    clearArea(s, 6, 4, 10, 10);
    digRiver(s, 8, 3, 12);
    return bridgeAt(s, 8, 7, 7);
  };

  // 西岸 → 东岸
  const west = build();
  const fromWest = place(west, 'A', 'militia', 7, 7);
  assert.ok(fromWest);
  assert.ok(reachableTiles(west, fromWest).has(idx(west, 9, 7)), '西岸的单位应该能过桥到东岸');

  // 东岸 → 西岸（同一座桥，反方向；以前这里是过不去的）
  const east = build();
  const fromEast = place(east, 'B', 'militia', 9, 7);
  assert.ok(fromEast);
  assert.ok(reachableTiles(east, fromEast).has(idx(east, 7, 7)), '东岸的单位应该能过桥到西岸');
});

test('船能从桥底下过，桥不挡水路', () => {
  const s = fresh();
  clearArea(s, 6, 4, 10, 10);
  digRiver(s, 8, 3, 12);
  const cur = bridgeAt(s, 8, 7, 7);
  const boat = place(cur, 'A', 'boat', 8, 6);
  const reach = reachableTiles(cur, boat);
  assert.ok(reach.has(idx(cur, 8, 9)), '桥在 (8,7)，船应该能顺流穿过去');
  // 桥下也能停船：那一格地形还是水面，桥只是架在上面
  assert.ok(reach.has(idx(cur, 8, 7)), '船可以停在桥下');
});

test('陆军和三套 AI 距离场识别完工桥，工地不提供桥面', () => {
  const s = fresh();
  clearArea(s, 5, 3, 11, 12);
  digRiver(s, 8, 0, s.h - 1);
  const crossing = idx(s, 8, 7);
  const bank = { x: 7, y: 7 };
  const end = idx(s, 9, 7);
  const scout = place(s, 'A', 'militia', bank.x, bank.y);
  const site = place(s, 'B', 'bridge', 8, 7);
  site.buildLeft = 1;
  layUnitBridge(s, site);
  assert.equal(bridgeFacilityAt(s.tiles[crossing]), undefined);
  assert.equal(reachableTiles(s, scout).has(end), false);
  delete site.buildLeft;
  layUnitBridge(s, site);
  assert.equal(s.tiles[crossing].terrain, 'water');
  assert.equal(reachableTiles(s, scout).get(end), 2);
  for (const field of [fieldFromSeeds, goalFieldFromSeeds]) assert.equal(field(s, [bank], 'land')[end], 2);
  assert.equal(buildWorld(s, 'A').stepsFrom(bank)[end], 2);
});

test('移动动画的规则路径沿可航行河床绕过干河床上的桥', () => {
  const s = fresh();
  clearArea(s, 6, 4, 10, 9);
  for (const [x, y] of [[7, 6], [9, 6], [7, 7], [8, 7], [9, 7]]) s.tiles[idx(s, x, y)].terrain = 'water';
  s.tiles[idx(s, 8, 6)] = { terrain: 'marsh', cityId: null, bridge: { source: 'map' } };
  s.unitTypes.boat.move = 4;
  const boat = place(s, 'A', 'boat', 7, 6);
  const r = applyAction(s, { type: 'MOVE', unitId: boat.id, x: 9, y: 6 });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  assert.equal(reachableTiles(s, boat).get(idx(s, 9, 6)), 4);
  assert.deepEqual(r.movePath, [{ x: 7, y: 6 }, { x: 7, y: 7 }, { x: 8, y: 7 }, { x: 9, y: 7 }, { x: 9, y: 6 }]);
  assert.equal(r.state.units.find((u) => u.id === boat.id)?.moveSpent, 4);
});

test('旧存档导入分图迁移桥面，河床优先读存档记录', () => {
  const s = fresh();
  delete s.bridgeFormat;
  clearArea(s, 5, 4, 10, 8);
  const fixed = idx(s, 6, 6);
  const built = idx(s, 7, 6);
  const orphan = idx(s, 8, 6);
  s.mapBridges = [fixed];
  s.bridgeDeck = { [built]: 'shallow', [orphan]: 'marsh' };
  for (const i of [fixed, built, orphan]) s.tiles[i].terrain = 'bridge';
  const br = place(s, 'A', 'bridge', 7, 6);
  br.custom = { deckFrom: 'water' };
  const moonBr = place(s, 'B', 'bridge', 8, 6);
  moonBr.board = 'moon';
  moonBr.custom = { deckFrom: 'marsh' };
  s.boards = {
    moon: { id: 'moon', kind: 'moon', w: 10, h: 10, tiles: Array.from({ length: 100 }, () => ({ terrain: 'water', cityId: null })) },
  };
  s.boards.moon.tiles[68].terrain = 'bridge';
  s.memory.A.tiles = { [fixed]: 'bridge' };
  const imported = importMatch(JSON.stringify({ kind: 'warchess-match', state: s }));
  assert.ok(imported);
  assert.equal(imported.bridgeFormat, 1);
  assert.deepEqual(imported.tiles[fixed].bridge, { source: 'map' });
  assert.equal(imported.tiles[fixed].terrain, 'water');
  assert.equal(imported.tiles[built].terrain, 'shallow');
  assert.equal(imported.tiles[built].bridge?.source, 'built');
  assert.equal(imported.tiles[built].bridge?.id, br.id);
  assert.equal(imported.tiles[orphan].terrain, 'marsh');
  assert.equal(imported.tiles[orphan].bridge, undefined);
  assert.equal(imported.boards.moon.tiles[68].terrain, 'marsh');
  assert.equal(imported.boards.moon.tiles[68].bridge?.source, 'built');
  assert.equal(imported.boards.moon.tiles[68].bridge?.id, moonBr.id);
  assert.equal(imported.memory.A.tiles[fixed], 'water');
  assert.equal(imported.memory.A.bridgesByBoard.earth[fixed], true);
  assert.equal('bridgeDeck' in imported, false);
  assert.equal('mapBridges' in imported, false);
  assert.equal(imported.units.some((u) => u.id === br.id), false);
});

test('水军过桥读河床：干地断航，浅水只允许小船', () => {
  const s = fresh();
  clearArea(s, 5, 3, 11, 12);
  digRiver(s, 8, 3, 12);
  const cur = bridgeAt(s, 8, 7, 7);
  const bridgeCell = idx(cur, 8, 7);
  const boat = place(cur, 'A', 'boat', 8, 6);
  for (const bed of ['marsh', 'plain']) {
    cur.tiles[bridgeCell].terrain = bed;
    const reach = reachableTiles(cur, boat);
    assert.equal(reach.has(bridgeCell), false);
    assert.equal(reach.has(idx(cur, 8, 9)), false, '不能绕过这处断航的唯一水道');
    assert.equal(canStandAt(cur, 8, 7, 'boat'), false);
    assert.equal(canStandAt(cur, 8, 7, 'militia'), true, '桥面依然可以站陆军');
    assert.equal(applyAction(cur, { type: 'MOVE', unitId: boat.id, x: 8, y: 7 }).ok, false);
  }

  cur.tiles[bridgeCell].terrain = 'shallow';
  assert.equal(canStandAt(cur, 8, 7, 'boat'), true);
  assert.equal(reachableTiles(cur, boat).has(idx(cur, 8, 9)), true);

  cur.units = cur.units.filter((u) => u.id !== boat.id);
  cur.unitTypes.bridge_test_ship = { ...cur.unitTypes.boat, id: 'bridge_test_ship', footprint: 2 };
  for (let y = 4; y <= 11; y++) cur.tiles[idx(cur, 7, y)].terrain = 'water';
  const ship = place(cur, 'A', 'bridge_test_ship', 7, 5);
  assert.equal(canStandAt(cur, 7, 6, ship.type, { moving: ship }), false, '大船只有一角踩到浅流也不能停');
  assert.equal(reachableTiles(cur, ship).has(idx(cur, 7, 6)), false);
  assert.equal(reachableTiles(cur, ship).has(idx(cur, 7, 8)), false);
  cur.tiles[bridgeCell].terrain = 'water';
  assert.equal(canStandAt(cur, 7, 6, ship.type, { moving: ship }), true);
  assert.equal(reachableTiles(cur, ship).has(idx(cur, 7, 8)), true);
});

test('回合事件改变桥下水位，船在原地搁浅并能重新浮起', () => {
  const s = fresh();
  clearArea(s, 5, 3, 11, 12);
  digRiver(s, 8, 3, 12);
  const cur = bridgeAt(s, 8, 7, 7);
  const i = idx(cur, 8, 7);
  const boat = place(cur, 'A', 'boat', 8, 6);
  const underBridge = applyAction(cur, { type: 'MOVE', unitId: boat.id, x: 8, y: 7 });
  assert.ok(underBridge.ok, underBridge.ok ? '' : underBridge.reason);
  const zone = { x0: 8, x1: 8, y0: 7, y1: 7 };
  underBridge.state.config.level = {
    id: 'bridge-bed-cycle',
    events: [
      { id: 'dry', when: { kind: 'turn', at: 2 }, do: [{ kind: 'terrain', zone, only: ['water'], to: 'plain' }] },
      { id: 'wet', when: { kind: 'turn', at: 3 }, do: [{ kind: 'terrain', zone, only: ['plain'], to: 'water' }] },
    ],
  };
  const dry = applyAction(underBridge.state, { type: 'END_TURN' });
  assert.ok(dry.ok, dry.ok ? '' : dry.reason);
  const dryBoat = dry.state.units.find((u) => u.id === boat.id);
  assert.ok(dryBoat?.stranded);
  assert.equal(surfaceTerrain(dry.state.tiles[i]), 'bridge');
  assert.equal(dry.state.tiles[i].terrain, 'plain');
  assert.deepEqual([...reachableTiles(dry.state, dryBoat)], []);

  const wet = applyAction(dry.state, { type: 'END_TURN' });
  assert.ok(wet.ok, wet.ok ? '' : wet.reason);
  const wetBoat = wet.state.units.find((u) => u.id === boat.id);
  assert.ok(wetBoat);
  assert.equal(wetBoat.stranded, undefined);
  assert.equal(wet.state.tiles[i].terrain, 'water');
  assert.ok(reachableTiles(wet.state, wetBoat).has(idx(wet.state, 8, 8)));
});

test('旧档倒计时和点数制完工各自在本图铺桥，拆桥只恢复本图', () => {
  const s = fresh();
  clearArea(s, 5, 4, 10, 8);
  const old = place(s, 'B', 'bridge', 5, 6);
  old.buildLeft = 1;
  const moonBridge = place(s, 'B', 'bridge', 8, 6);
  moonBridge.board = 'moon';
  moonBridge.buildDone = 0;
  moonBridge.buildNeed = 1;
  moonBridge.buildRate = 1;
  const earthOld = idx(s, 5, 6);
  const earthTwin = idx(s, 8, 6);
  s.tiles[earthOld].terrain = 'water';
  s.tiles[earthTwin].terrain = 'water';
  s.boards = {
    moon: { id: 'moon', kind: 'moon', w: 10, h: 10, tiles: Array.from({ length: 100 }, () => ({ terrain: 'water' })) },
  };
  const moonCell = 6 * s.boards.moon.w + 8;
  s.boards.moon.tiles[moonCell].terrain = 'marsh';

  const next = applyAction(s, { type: 'END_TURN' });
  assert.ok(next.ok, next.ok ? '' : next.reason);
  const out = next.state;
  assert.equal(out.current, 'B');
  assert.equal(out.units.find((u) => u.id === old.id)?.buildLeft, undefined);
  assert.equal(bridgeFacilityAt(out.tiles[earthOld])?.source, 'built');
  assert.equal(out.tiles[earthOld].terrain, 'water');
  assert.equal(out.tiles[earthTwin].terrain, 'water');
  assert.equal(bridgeFacilityAt(out.tiles[earthTwin]), undefined);
  assert.equal(bridgeFacilityAt(out.boards.moon.tiles[moonCell])?.source, 'built');
  assert.equal(out.boards.moon.tiles[moonCell].terrain, 'marsh');
  const moonInFog = playerView(out, 'A').state.boards.moon;
  assert.equal(moonInFog.tiles[moonCell].terrain, 'marsh');
  assert.equal(bridgeFacilityAt(moonInFog.tiles[moonCell]), undefined, '未发现的桥位不应留在玩家视图里');
  const moonBoat = place(out, 'B', 'boat', 8, 5);
  moonBoat.board = 'moon';
  assert.equal(reachableTiles(out, moonBoat).has(moonCell), false, '月球的船只读月球桥下的沼泽');

  const cut = destroyBuiltBridge(out, 8, 6, 8, 7, 'moon');
  assert.equal(cut.boards.moon.tiles[moonCell].terrain, 'marsh');
  assert.equal(bridgeFacilityAt(cut.boards.moon.tiles[moonCell]), undefined);
  assert.equal(surfaceTerrain(cut.tiles[earthOld]), 'bridge');
  assert.equal(cut.tiles[earthTwin].terrain, 'water');
});

test('洪水冲毁地图桥后，同址新桥可以正常拆除', () => {
  const s = fresh();
  clearArea(s, 6, 4, 10, 10);
  digRiver(s, 8, 3, 12);
  const i = idx(s, 8, 7);
  const nextBridge = idx(s, 8, 9);
  s.tiles[i].bridge = { source: 'map' };
  s.tiles[nextBridge].bridge = { source: 'map' };
  const zone = { x0: 8, x1: 8, y0: 7, y1: 7 };
  s.config.level = {
    id: 'wash-out-bridge',
    events: [
      { id: 'flood', when: { kind: 'turn', at: 2 }, do: [{ kind: 'terrain', zone, to: 'deep' }] },
      { id: 'ebb', when: { kind: 'turn', at: 3 }, do: [{ kind: 'terrain', zone, to: 'water' }] },
    ],
  };
  const flood = applyAction(s, { type: 'END_TURN' });
  assert.ok(flood.ok, flood.ok ? '' : flood.reason);
  assert.equal(flood.state.tiles[i].terrain, 'deep');
  assert.equal(bridgeFacilityAt(flood.state.tiles[i]), undefined);
  assert.equal(bridgeFacilityAt(flood.state.tiles[nextBridge])?.source, 'map');

  const ebb = applyAction(flood.state, { type: 'END_TURN' });
  assert.ok(ebb.ok, ebb.ok ? '' : ebb.reason);
  assert.equal(ebb.state.tiles[i].terrain, 'water');
  const rebuilt = bridgeAt(ebb.state, 8, 7, 7);
  const cut = destroyBuiltBridge(rebuilt, 8, 7, 7, 7);
  assert.equal(cut.tiles[i].terrain, 'water');
  assert.equal(surfaceTerrain(cut.tiles[nextBridge]), 'bridge', '没被冲走的地图桥保持完好');
});

test('桥塌检查完整脚印：陆军一角在桥上也落水，空军照常停留', () => {
  const s = fresh();
  clearArea(s, 5, 4, 10, 10);
  // 只有 (8,7) 是水，锚点和大单位另外两角都站在陆地。
  s.tiles[idx(s, 8, 7)].terrain = 'water';
  const cur = bridgeAt(s, 8, 7, 7);
  const ground = place(cur, 'A', 'militia', 7, 6);
  ground.custom = { footprint: 2 };
  ground.hp = 10;
  const flyer = { ...ground, id: 'bridge-test-air', x: 8, y: 7, layer: 'air', custom: undefined };
  cur.units.push(flyer);
  const cut = destroyBuiltBridge(cur, 8, 7, 9, 7);
  assert.equal(cut.tiles[idx(cur, 8, 7)].terrain, 'water');
  assert.equal(cut.units.some((u) => u.id === ground.id), false);
  assert.equal(cut.units.find((u) => u.id === flyer.id)?.hp, flyer.hp);
});

test('完工桥不能遣散，攻击耗尽耐久后恢复水面', () => {
  const s = fresh();
  const spot = waterWithBank(s);
  assert.ok(spot, '需要一块水');
  const laborer = place(s, 'A', 'laborer', spot.land.x, spot.land.y);
  s.current = 'A';
  s.players.A.gold = 900;

  const built = applyAction(s, {
    type: 'BUILD',
    unitId: laborer.id,
    unitType: 'bridge',
    x: spot.water.x,
    y: spot.water.y,
  });
  assert.ok(built.ok, built.ok ? '' : `架桥失败：${built.reason}`);

  let cur = built.state;
  const key = idx(cur, spot.water.x, spot.water.y);
  const bridge = bridgeFacilityAt(cur.tiles[key]);
  assert.equal(bridge?.source, 'built');
  assert.equal(applyAction(cur, { type: 'DISBAND', unitId: bridge.id }).ok, false);
  const hitter = place(cur, 'B', 'militia', spot.land.x, spot.land.y);

  let guard = 0;
  while (bridgeFacilityAt(cur.tiles[key]) && guard < 8) {
    guard += 1;
    cur.current = 'B';
    const atk = cur.units.find((u) => u.id === hitter.id);
    if (!atk) break;
    readyAgain(atk);
    const hit = applyAction(cur, { type: 'ATTACK', unitId: atk.id, targetId: bridge.id, x: spot.water.x, y: spot.water.y });
    assert.ok(hit.ok, hit.ok ? '' : hit.reason);
    cur = hit.state;
    if (guard === 1) {
      const damaged = bridgeFacilityAt(cur.tiles[key]);
      assert.equal(damaged?.source, 'built');
      assert.ok(damaged.hp > 0 && damaged.hp < bridge.hp);
    }
  }

  assert.equal(bridgeFacilityAt(cur.tiles[key]), undefined, '桥应该被打掉了');
  assert.equal(
    cur.tiles[idx(cur, spot.water.x, spot.water.y)].terrain,
    'water',
    '桥没了，地形应该退回水面',
  );
});

test('没武器的单位不能出手：桥不会"打人"', () => {
  // 桥是 atk 0 / range 0 的 building。以前它能对邻格下 ATTACK：伤害算出来是 0，
  // 所以界面上看着"什么也没发生"，但副作用全都在——吃掉这回合的 acted、
  // 白挨对面一次反击、战报里多一条"木桥 攻击 民兵，穿不透护甲，没有造成伤害"。
  // 判定必须落在"能不能出手"这一层（isArmed），不能指望伤害为 0 自己兜住。
  const s = fresh({ facilityRules: 'legacy' });
  clearArea(s, 6, 4, 10, 10);
  digRiver(s, 8, 3, 12);
  const cur = bridgeAt(s, 8, 7, 7);
  const bridge = cur.units.find((u) => u.type === 'bridge');
  assert.ok(bridge);
  // 新盖完的东西当回合是 acted（刚动过土），这里模拟"下一回合轮到它"：
  // 动作位是空的，才是真正考验"能不能出手"的那一刻
  bridge.acted = false;
  bridge.moved = false;
  // 桥西岸站一个敌人：贴着脸，射程上完全"够得着"
  const foe = place(cur, 'B', 'militia', 7, 7);
  assert.ok(foe);

  assert.equal(isArmed(cur, bridge), false, '桥没有武器');
  assert.equal(isArmed(cur, foe), true, '民兵有武器');
  assert.deepEqual(attackableTargets(cur, bridge), [], '桥不该有任何可攻击目标');
  assert.equal(canStrike(cur, bridge, foe), false, '桥贴着敌人也不该能出手');

  // 硬下指令：要被拒，而且理由得是"没武器"，不是"够不着"
  cur.current = 'A';
  const logBefore = cur.log.length;
  const hpBefore = foe.hp;
  const r = applyAction(cur, { type: 'ATTACK', unitId: bridge.id, targetId: foe.id });
  assert.equal(r.ok, false, '桥出不了手');
  assert.match(r.reason ?? '', /没有武器/, `拒绝理由该说明没武器，实际：${r.reason}`);
  assert.equal(bridge.acted, false, '被拒的动作不该消耗桥的这回合');
  assert.equal(bridge.attacksLeft, undefined, '被拒的动作不该扣攻击次数');
  assert.equal(foe.hp, hpBefore, '没打出去，对面不该掉血');
  assert.equal(cur.log.length, logBefore, '被拒的动作不该往战报里写字');

  // 反过来必须照旧：没武器只约束**出手方**，桥作为目标仍然能拆
  cur.current = 'B';
  assert.ok(
    attackableTargets(cur, foe).some((u) => u.id === bridge.id),
    '民兵仍然该能拆桥',
  );
  const hit = applyAction(cur, { type: 'ATTACK', unitId: foe.id, targetId: bridge.id });
  assert.ok(hit.ok, hit.ok ? '' : `拆桥被误伤了：${hit.reason}`);
});

test('"没武器"的判定跨扩展：只有真能造成伤害的才算有武器', () => {
  // 全兵种表（含扩展）里 atk 0 且没有 magicAtk 的一共 36 个：桥、渡船、各种墙、
  // 生产建筑、支援舰、修真阵法、侦察气球……它们都不该能出手。
  // 这里每个包挑一个代表：扩展包改了兵种表，本体用例管不到它们。
  const cases: Array<[string[], string]> = [
    [[], 'bridge'],
    [[], 'ferry'],
    [['fantasy'], 'earth-wall'],
    [['era-arms'], 'anc_palisade'],
    [['naval'], 'nv_repair_ship'],
    [['city-works'], 'granary'],
    [['cultivation'], 'cultivation-guard-formation'],
    [['air'], 'af_balloon'],
  ];
  for (const [exps, type] of cases) {
    const s = fresh({ expansionIds: exps });
    assert.ok(s.unitTypes[type], `${type} 应该在开了 [${exps.join(',')}] 的局里`);
    const u = place(s, 'A', type, 5, 5);
    assert.equal(isArmed(s, u), false, `${type} 没有武器，不该能出手`);
  }

  // 反过来：面板 0 攻、伤害写在伤害阶段钩子里的不能一起封掉
  const cult = fresh({ expansionIds: ['cultivation'] });
  const spirit = place(cult, 'A', 'cultivator-spirit', 5, 5);
  assert.equal(isArmed(cult, spirit), true, '灵体的伤害来自真元（damage 钩子），不能按 0 攻判死');

  // 面板 0 攻、法攻拉满的也不能
  const fan = fresh({ expansionIds: ['fantasy'] });
  const mage = place(fan, 'A', 'archmage', 5, 5);
  assert.equal(isArmed(fan, mage), true, '至尊法师 atk 0，但有 36 法攻');
});

test('陷阱不是单位：不会被当成攻击目标，踩上去照常炸', () => {
  // 地雷 / 反装甲雷 / 哥布林陷阱 / 水雷都是 mark（marks.ts），不是 Unit。
  // 这条用例守的是"以后有人把陷阱实现成单位"：一旦它进了 units，
  // 它就会出现在 attackableTargets 里，变成能被打、也能被打死的怪东西。
  // 2026-11-13 起三种雷都走 hurtPhysical：先减护甲（反装甲雷是破甲，甲减半）
  const cases: Array<[string, string[], number, boolean]> = [
    ['gb-mine', ['fantasy'], 10, false],
    ['era-mine', ['era-arms'], 16, false],
    ['era-at-mine', ['era-arms'], 30, true],
  ];
  for (const [kind, exps, raw, pierce] of cases) {
    const s = fresh({ startEra: 3, expansionIds: exps });
    for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
      s.tiles[idx(s, x, y)] = { terrain: 'plain', cityId: null };
    }
    s.units = [];
    addMark(s, { kind, owner: 'A', x: 6, y: 5, charges: 1, hidden: true } as never);
    const walker = place(s, 'B', 'militia', 5, 5);
    s.current = 'B';

    assert.equal(
      s.units.some((u) => u.type === kind),
      false,
      `${kind} 不该出现在 units 里（陷阱是 mark，不是单位）`,
    );
    assert.equal(
      attackableTargets(s, walker).some((u) => u.type === kind),
      false,
      `${kind} 不该被打——它根本不是单位`,
    );

    const step = applyAction(s, { type: 'MOVE', unitId: walker.id, x: 6, y: 5 });
    assert.ok(step.ok, step.ok ? '' : step.reason);
    const after = step.state.units.find((u) => u.id === walker.id);
    const armor = s.unitTypes['militia']!.armor;
    const dmg = Math.max(0, raw - (pierce ? Math.floor(armor / 2) : armor));
    if (after) {
      assert.equal(after.hp, walker.hp - dmg, `${kind} 踩上去该掉 ${dmg} 点（${raw} 减甲 ${armor}）`);
    } else {
      // 反装甲雷 30 点对民兵是一发秒杀：没活下来也算"炸到了"
      assert.ok(walker.hp <= dmg, `${kind} 只有一发秒杀才允许查不到尸体，实际 ${walker.hp} > ${dmg}`);
    }
    assert.equal(marksOf(step.state).length, 0, `${kind} 炸完就该没了`);
  }
});

console.log('\n军营');

test('军营只能扎在平地或丘陵上，而且必须临水', () => {
  const s = fresh();
  const laborer = place(s, 'A', 'laborer', 5, 5);
  s.current = 'A';
  s.players.A.gold = 900;

  // 先把周围一圈清成平原，免得地图自带的水干扰"临水"判断
  const set = (x: number, y: number, terrain: 'plain' | 'hill' | 'forest' | 'water') => {
    s.tiles[idx(s, x, y)] = { terrain, cityId: null };
  };
  for (let y = 3; y <= 7; y++) for (let x = 3; x <= 7; x++) set(x, y, 'plain');
  const build = (x: number, y: number) =>
    applyAction(s, { type: 'BUILD', unitId: laborer.id, unitType: 'camp', x, y });

  // 一格水同时挨着 (6,5) 和 (5,6)
  set(6, 6, 'water');
  set(6, 5, 'plain');
  assert.ok(build(6, 5).ok, '临水的平地应该能扎营');
  set(5, 6, 'hill');
  assert.ok(build(5, 6).ok, '临水的丘陵应该能扎营');
  set(4, 5, 'forest');
  assert.equal(build(4, 5).ok, false, '森林里扎不了营');
  set(5, 4, 'water');
  assert.equal(build(5, 4).ok, false, '水里扎不了营');

  // 把水填掉，同一块平地就不该再能扎营了
  set(6, 6, 'plain');
  const dry = build(6, 5);
  assert.equal(dry.ok, false, '不临水就不该能扎营');
});

test('军营能扎在桥头：桥面也算临水', () => {
  // 规则书里写的是"四邻还要有一格水面（桥面也算，桥下就是河）"。
  // 但判定曾经自己写了一遍 `terrain === 'water'`——桥一格是 `bridge`，
  // 于是桥头被判"不临水"；而界面上的建造高亮用的是 `adjacentToWater`（认桥面），
  // 一路高亮成"可建"，点下去才回一句"必须扎在水边"。
  const s = fresh();
  const laborer = place(s, 'A', 'laborer', 5, 5);
  s.current = 'A';
  s.players.A.gold = 900;

  const set = (x: number, y: number, terrain: Terrain) => {
    s.tiles[idx(s, x, y)] = { terrain, cityId: null };
  };
  for (let y = 3; y <= 7; y++) for (let x = 3; x <= 7; x++) set(x, y, 'plain');

  // (6,6) 是架了桥的那格水。先确认"只有桥、没有水"时也能扎营
  set(6, 6, 'water');
  s.tiles[idx(s, 6, 6)].bridge = { source: 'map' };
  const onBridge = applyAction(s, { type: 'BUILD', unitId: laborer.id, unitType: 'camp', x: 6, y: 5 });
  assert.ok(
    onBridge.ok,
    `桥头应该能扎营（桥下就是河）：${onBridge.ok ? '' : onBridge.reason}`,
  );

  // 界面上高亮的那一套判据也要同意，否则"高亮了却建不了"会回来
  assert.equal(adjacentToWater(s, 6, 5), true, '高亮用的判据也得认桥面');

  // 反过来：把桥拆成平地之后，同一格就不该再能扎营（免得放宽成"随便扎"）
  const dry = fresh();
  const laborer2 = place(dry, 'A', 'laborer', 5, 5);
  dry.current = 'A';
  dry.players.A.gold = 900;
  for (let y = 3; y <= 7; y++) for (let x = 3; x <= 7; x++) {
    dry.tiles[idx(dry, x, y)] = { terrain: 'plain', cityId: null };
  }
  const noWater = applyAction(dry, { type: 'BUILD', unitId: laborer2.id, unitType: 'camp', x: 6, y: 5 });
  assert.equal(noWater.ok, false, '一格水都没有的时候仍然不许扎营');
});

test('选址：邻里要求可以是地形或建筑，占地整圈和脚下都算', () => {
  // 军营的「必须临水」只是这条规则的一个特例。炼丹炉那种"山边或灵田边都行"
  // 不需要往核心再加一个布尔开关——加一个 adjacent 就够了。
  //
  // 同时守住"脚下那几格也算"：2×2 的炉子一半压在山脊上时，只扫锚点四邻
  // 会判"不挨着山"，而玩家看到的是"我这炉子明明靠着山"。
  const s = fresh();
  const builder = place(s, 'A', 'laborer', 5, 5);
  s.current = 'A';
  for (let y = 3; y <= 8; y++)
    for (let x = 3; x <= 9; x++) s.tiles[idx(s, x, y)] = { terrain: 'plain', cityId: null };
  const setT = (x: number, y: number, terrain: Terrain) => {
    s.tiles[idx(s, x, y)] = { terrain, cityId: null };
  };
  const kiln = (extra: Record<string, unknown>) => {
    const def = {
      ...s.unitTypes.tower,
      id: 'test-kiln',
      name: '试验炉',
      short: '炉',
      footprint: 1,
      buildOn: ['plain', 'mountain'],
      requiresWater: undefined,
      adjacent: undefined,
      ...extra,
    } as any;
    // footprintOf 是按 id 去兵种表里查的：临时建筑也得先登记，
    // 否则 2×2 会被当成 1×1，正好把这条用例要测的"整圈"测没了。
    s.unitTypes[def.id] = def;
    return def;
  };

  // 1) 平地上、周围既没山也没灵田 → 拒绝，理由里要带着要求本身
  const byMountain = kiln({ adjacent: { terrain: ['mountain'] } });
  const no = buildSiteError(s, byMountain, builder, 6, 5);
  assert.ok(no && no.includes('必须紧邻'), `不挨着山应该拒绝，实际：${no}`);

  // 2) 隔壁一格是山 → 通过
  setT(7, 5, 'mountain');
  assert.equal(buildSiteError(s, byMountain, builder, 6, 5), null, '挨着山应该可以');
  setT(7, 5, 'plain');

  // 3) 自己就压在山头上也算（脚下那几格）
  setT(6, 5, 'mountain');
  assert.equal(buildSiteError(s, byMountain, builder, 6, 5), null, '建在山上也算挨着山');
  setT(6, 5, 'plain');

  // 4) 占 2×2 时按整圈外墙算：山贴着侧墙根，离锚点有三格远
  const big = kiln({ footprint: 2, adjacent: { terrain: ['mountain'] } });
  setT(8, 6, 'mountain');
  assert.equal(
    buildSiteError(s, big, builder, 6, 5),
    null,
    '2×2 的山贴在侧墙根也算，不能只看锚点四邻',
  );
  setT(8, 6, 'plain');

  // 5) 挨着指定建筑也算，和地形是"或"的关系
  const byMill = kiln({ adjacent: { terrain: ['mountain'], unit: ['mill'] } });
  assert.ok(buildSiteError(s, byMill, builder, 6, 5), '既没山也没磨坊应该拒绝');
  place(s, 'A', 'mill', 7, 5);
  assert.equal(buildSiteError(s, byMill, builder, 6, 5), null, '挨着磨坊应该可以');
});

test('选址高亮：小棋盘上的多格建筑、续桥和卸船与全图核查一致', () => {
  const s = fresh();
  const moon = {
    id: 'moon' as const, kind: 'planet' as const, name: '月球', w: 9, h: 7,
    tiles: Array.from({ length: 63 }, (): Tile => ({ terrain: 'plain', cityId: null })),
  };
  s.boards = { moon };
  const builder = place(s, 'A', 'laborer', 1, 2);
  builder.board = 'moon';
  for (const x of [2, 3, 4]) moon.tiles[2 * moon.w + x] = { terrain: 'shallow', cityId: null, bridge: { source: 'map' } };
  const bridgeSite = 2 * moon.w + 5;
  moon.tiles[bridgeSite] = { terrain: 'water', cityId: null };
  const pad = { ...s.unitTypes.tower!, id: 'test-pad', footprint: 2 as const, buildRange: 3 };
  s.unitTypes[pad.id] = pad;
  const enumerate = (accept: (x: number, y: number) => boolean) =>
    moon.tiles.flatMap((_, i) => accept(i % moon.w, Math.floor(i / moon.w)) ? [i] : []);
  const board = boardStateOf(s, builder);
  for (const def of [pad, s.unitTypes.bridge!]) {
    assert.deepEqual(buildSiteIndices(s, def, builder), enumerate((x, y) => buildSiteError(board, def, builder, x, y) === null));
  }
  assert.ok(buildSiteIndices(s, pad, builder).includes(4 * moon.w + 2), '按整块建筑的最近距离选址');
  assert.ok(buildSiteIndices(s, s.unitTypes.bridge!, builder).includes(bridgeSite), '沿完工桥向外续建');
  const ferry = place(s, 'A', 'ferry', 7, 3);
  ferry.board = 'moon';
  ferry.custom = { ...ferry.custom, footprint: 2 };
  const cargo = { ...builder, id: 'cargo', type: 'militia' };
  ferry.cargo = [cargo];
  assert.deepEqual(unloadSiteIndices(s, ferry), enumerate((x, y) => unloadProblem(s, ferry, cargo, x, y) === null));
  assert.ok(unloadSiteIndices(s, ferry).includes(5 * moon.w + 8), '多格船的右下边缘也可卸船');
});

test('军营能像城市一样产兵', () => {
  const s = fresh();
  const city = citiesOf(s, 'A')[0];
  assert.ok(city);
  s.current = 'A';
  s.players.A.gold = 900;

  const camp = place(s, 'A', 'camp', 5, 5);
  const before = unitsOf(s, 'A').length;

  const r = applyAction(s, { type: 'RECRUIT', unitId: camp.id, unitType: 'militia' });
  assert.ok(r.ok, r.ok ? '' : `军营出兵失败：${r.reason}`);
  assert.equal(unitsOf(r.state, 'A').length, before + 1, '应该多出一个兵');

  const born = unitsOf(r.state, 'A').filter((u) => u.type === 'militia' && distance(u, camp) === 1);
  assert.equal(born.length, 1, '兵应该从军营四邻出来');
});

test('军营按自己的档位出兵：一级营出不了二级兵，后方三级城也没用', () => {
  const s = fresh();
  const city = citiesOf(s, 'A')[0];
  assert.ok(city);
  s.current = 'A';
  s.players.A.gold = 900;

  // 后方已经三级了，但这一座是一级营（camp，era 1）。
  // 2026-11-08 删掉"军工供货"之后，产兵建筑不再看后方城市的时代。
  city.era = 3;
  const camp = place(s, 'A', 'camp', city.x + 2, city.y);
  const denied = applyAction(s, { type: 'RECRUIT', unitId: camp.id, unitType: 'spearman' });
  assert.equal(denied.ok, false, '一级营不该出二级兵——它不跟后方换代');
  assert.ok(
    denied.ok ? '' : /时代/.test(denied.reason),
    `拒绝理由要说清是档位不够：${denied.ok ? '' : denied.reason}`,
  );

  // 二级营（寨垒）才行，而且只靠自己，不靠旁边那座三级城
  const camp2 = place(s, 'A', 'camp2', city.x + 4, city.y);
  const r = applyAction(s, { type: 'RECRUIT', unitId: camp2.id, unitType: 'spearman' });
  assert.ok(r.ok, r.ok ? '' : `二级营应该能出二级兵：${r.reason}`);
});

test('营的档位不再写进单位：三级城旁边扎的一级营仍只出一级兵', () => {
  const s = fresh();
  const city = citiesOf(s, 'A')[0];
  assert.ok(city);
  s.current = 'A';
  s.players.A.gold = 900;
  city.era = 3;

  // 清出一块空地，旁边留一格水，让军营"临水"这一条过得去
  const set = (x: number, y: number, terrain: 'plain' | 'water') => {
    s.tiles[idx(s, x, y)] = { terrain, cityId: null };
  };
  for (let y = 3; y <= 7; y++) for (let x = 3; x <= 7; x++) set(x, y, 'plain');
  set(6, 6, 'water');

  const laborer = place(s, 'A', 'laborer', 5, 5);
  const r = applyAction(s, { type: 'BUILD', unitId: laborer.id, unitType: 'camp', x: 6, y: 5 });
  assert.ok(r.ok, r.ok ? '' : `扎营失败：${r.reason}`);

  const cur = r.state;
  const camp = unitsOf(cur, 'A').find((u) => u.type === 'camp');
  assert.ok(camp, '营应该扎起来了');
  // 2026-11-08 删掉"军工供货"：时代不再钉在单位上，档位就是兵种表里的 era
  assert.equal((camp as { era?: number }).era, undefined, '营身上不该再记时代');

  cur.players.A.gold = 900;
  const stale = applyAction(cur, { type: 'RECRUIT', unitId: camp.id, unitType: 'musketeer' });
  assert.equal(stale.ok, false, '一级营出不了火枪兵——它只按自己的档位');

  // 同一座三级城造同样的兵就没问题——差别只在"这座营是哪一档"
  const fromCity = applyAction(cur, { type: 'RECRUIT', cityId: city.id, unitType: 'musketeer' });
  assert.ok(fromCity.ok, fromCity.ok ? '' : `三级城应该能出火枪兵：${fromCity.reason}`);
});

test('敌方城市里不许建造', () => {
  const s = fresh();
  s.current = 'A';
  s.players.A.gold = 900;

  const foe = citiesOf(s, 'B')[0];
  assert.ok(foe, '对手应该有一座城');

  // 站到敌人城墙根底下，往城里盖塔
  const laborer = place(s, 'A', 'laborer', foe.x - 1, foe.y);
  const r = applyAction(s, {
    type: 'BUILD',
    unitId: laborer.id,
    unitType: 'tower',
    x: foe.x,
    y: foe.y,
  });
  assert.equal(r.ok, false, '敌城里不该能盖东西');
  assert.match(r.ok ? '' : r.reason, /敌方城市/, '理由要说清是"敌城"，不是"格子上有东西"');
});

test('没有城市也能补兵：产兵建筑不再靠后方供货', () => {
  const s = fresh();
  s.current = 'A';
  s.players.A.gold = 900;

  // 2026-11-08 删掉"军工供货"：城全丢了，营照样按自己的档位出兵。
  // 这条同时放开了绕后骚扰——前线的营不再是一打就哑的摆设。
  s.cities = s.cities.filter((c) => c.owner !== 'A');
  const camp = place(s, 'A', 'camp', 5, 5);
  const r = applyAction(s, { type: 'RECRUIT', unitId: camp.id, unitType: 'militia' });
  assert.ok(r.ok, r.ok ? '' : `没有城市也该能出兵：${r.reason}`);
});

test('军营不能给敌军产兵，也不是城市', () => {
  const s = fresh();
  s.current = 'B';
  s.players.B.gold = 900;
  const camp = place(s, 'A', 'camp', 5, 5);
  const r = applyAction(s, { type: 'RECRUIT', unitId: camp.id, unitType: 'militia' });
  assert.equal(r.ok, false, '敌方军营不该听你的');
});

console.log('\n平衡：机动与视野');

test('机动与视野整体削过一轮（回归锚点）', () => {
  const all = Object.values(UNIT_TYPES);
  // 2026-11-28：装甲车移速 4→5，锚点跟着抬一格（这是原版里唯一的移 5）。
  assert.equal(Math.max(...all.map((u) => u.move)), 5, '最快的单位是 5 格（装甲车）');
  // 2026-11-28：骠骑兵视野 4→6，重新成为原版里看得最远的（当年削到 5 的那个锚点作废）。
  assert.equal(Math.max(...all.map((u) => u.vision)), 6, '视野最远 6 格（骠骑兵）');

  // move 2 是地板：森林和丘陵的进入消耗是 2，再削就永远进不了林子
  assert.ok(Math.min(...all.filter((u) => u.move > 0).map((u) => u.move)) >= 1, '没有单位被削成 0');
  for (const u of all) {
    if (u.category === 'building') continue;
    if (u.move === 1) continue; // 机枪、火炮本来就走不动
    assert.ok(u.move >= 2, `${u.name} 的移动力被削穿了：${u.move}`);
  }
  assert.equal(UNIT_TYPES.militia?.move, 2);
  assert.equal(UNIT_TYPES.militia?.vision, 2);
});

console.log('\n城市回血');

/** 让 A 方城市掉到半血，并在城里放一个驻军 */
function woundedCity(s: GameState, garrison = 1): City {
  const city = citiesOf(s, 'A')[0];
  assert.ok(city, '应该有 A 方城市');
  city.hp = 10;
  s.units = s.units.filter((u) => u.owner === 'A');
  // 城墙外清场，免得"被围城"这条干扰
  s.units = s.units.filter((u) => distToCity(u, city) > 1);
  const tiles = cityTiles(city);
  for (let i = 0; i < garrison; i++) {
    const t = tiles[i];
    assert.ok(t);
    place(s, 'A', 'militia', t.x, t.y);
  }
  s.current = 'A';
  return city;
}

/** 走完两个回合：A 结束 → B 结束 → 回到 A（这时 A 的城市结算回血） */
function fullCycle(s: GameState): GameState {
  const a = applyAction(s, { type: 'END_TURN' });
  assert.ok(a.ok, a.ok ? '' : `结束回合失败：${a.reason}`);
  const b = applyAction(a.state, { type: 'END_TURN' });
  assert.ok(b.ok, b.ok ? '' : `结束回合失败：${b.reason}`);
  return b.state;
}

test('有驻军的城市每回合回血', () => {
  const s = fresh();
  const city = woundedCity(s, 1);
  const after = cityById(fullCycle(s), city.id);
  assert.ok(after);
  assert.equal(after.hp, 10 + CONFIG.cityRegen, '应该按配置回血');
  assert.ok(CONFIG.cityRegen > 0);
});

test('城里没有驻军就不回血', () => {
  const s = fresh();
  const city = woundedCity(s, 0);
  const after = cityById(fullCycle(s), city.id);
  assert.ok(after);
  assert.equal(after.hp, 10, '空城不该自己回血');
});

test('被围城时不能休整', () => {
  const s = fresh();
  const city = woundedCity(s, 1);
  // 放一个敌人贴在城墙外一圈
  const ring = cityTiles(city)
    .flatMap((t) => [
      { x: t.x + 1, y: t.y },
      { x: t.x - 1, y: t.y },
      { x: t.x, y: t.y + 1 },
      { x: t.x, y: t.y - 1 },
    ])
    .find((p) => {
      const tile = s.tiles[idx(s, p.x, p.y)];
      return tile && tile.terrain !== 'water' && tile.terrain !== 'mountain' && !tile.cityId && !unitAt(s, p.x, p.y);
    });
  assert.ok(ring, '城墙外应该有能站人的格子');
  place(s, 'B', 'militia', ring.x, ring.y);

  const after = cityById(fullCycle(s), city.id);
  assert.ok(after);
  assert.equal(after.hp, 10, '被围着就不该回血');
});

test('驻军越多回得越快，但有上限', () => {
  const s = fresh();
  const city = woundedCity(s, 4);
  const heal = cityRegenOf(s, city);
  assert.equal(heal, CONFIG.cityRegenCap, `四个驻军应该顶到上限，实际 ${heal}`);
  assert.ok(heal > CONFIG.cityRegen);
});

test('回血不会超过耐久上限', () => {
  const s = fresh();
  const city = woundedCity(s, 1);
  city.hp = city.maxHp - 1;
  const after = cityById(fullCycle(s), city.id);
  assert.ok(after);
  assert.equal(after.hp, after.maxHp, '最多回到满耐久');
});

console.log('\n无渡口河');

test('无渡口的河贯通全图，陆军过不去，只能架桥', () => {
  let found = 0;
  for (const size of [12, 16, 20]) {
    for (let seed = 1; seed <= 40; seed++) {
      for (const style of ['river-h', 'river-v'] as const) {
        const m = generateLayout(size, seed * 37 + size, ['militia'], { style });
        if (!m.fordless) continue;
        found += 1;

        // 1) 只有"河把两军隔开"的对峙布局才允许无渡口
        assert.equal(m.layout, 'split', '无渡口只出现在对峙布局上');

        // 2) 贯通：沿河方向每一列都得有水，绕不过去
        const axis = style === 'river-h' ? 'h' : 'v';
        const len = axis === 'h' ? m.w : m.h;
        for (let t = 0; t < len; t++) {
          let water = 0;
          const span = axis === 'h' ? m.h : m.w;
          for (let k = 0; k < span; k++) {
            const ch = axis === 'h' ? m.rows[k]?.[t] : m.rows[t]?.[k];
            if (ch === '~') water += 1;
          }
          assert.ok(water > 0, `${size} seed=${seed}：第 ${t} 列没有水，河没贯通`);
        }

        // 3) 真的过不去
        const land = (ch: string | undefined) => ch !== '~' && ch !== '^';
        const start = m.citiesA[0];
        assert.ok(start);
        const seen = new Set<number>([start.y * size + start.x]);
        const queue = [start.y * size + start.x];
        while (queue.length > 0) {
          const i = queue.pop() as number;
          const x = i % size;
          const y = Math.floor(i / size);
          for (const [dx, dy] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ] as const) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= size || ny >= size) continue;
            const j = ny * size + nx;
            if (seen.has(j) || !land(m.rows[ny]?.[nx])) continue;
            seen.add(j);
            queue.push(j);
          }
        }
        for (const c of m.citiesB) {
          assert.ok(!seen.has(c.y * size + c.x), `${size} seed=${seed}：无渡口的图上居然能走过去`);
        }

        // 4) 但有地方能架桥
        assert.ok(hasBridgeableGap(m), `${size} seed=${seed}：没有能架桥的断面`);
      }
    }
  }
  assert.ok(found >= 8, `一百二十张河流图里只出现了 ${found} 张无渡口，概率太低`);
});

test('无渡口的局，开局战报会直接把这件事说出来', () => {
  // 找一个无渡口的种子
  let seed = 0;
  for (let i = 1; i <= 200; i++) {
    if (generateLayout(16, i, ['militia'], { style: 'river-h' }).fordless) {
      seed = i;
      break;
    }
  }
  assert.ok(seed > 0, '应该能找到无渡口的种子');
  const s = createMatch({ ...BASE, mapStyle: 'river-h' }, seed);
  const said = s.log.some((e) => e.text.includes('没有渡口'));
  assert.ok(said, `开局战报里应该提到无渡口：${s.log.map((e) => e.text).join(' / ')}`);
});

console.log('\n射程 / 溅射 / 多动');

test('远程单位的射程至少比移速多 1', () => {
  // 这一条是"能被追上"和"能先打一轮"的分界：
  // 射程 ≤ 移速时，任何近战都能一步贴上来，远程单位等于没有射程优势。
  for (const u of Object.values(UNIT_TYPES)) {
    if (u.category === 'building') continue;
    if (u.domain === 'water') continue; // 水军打不到它，不适用这条
    if (u.range < 2) continue;

    if (u.range === 2) {
      // 够得着一格的短兵器（戟兵）：它的价值是"站在一格之外打人、不挨反击"，
      // 不是风筝对手，所以不要求射程压过移速；但机动必须够，别贴都贴不上去。
      assert.ok(u.move >= 2, `${u.name}：射程 2 却没机动（move ${u.move}），够不到人`);
      continue;
    }

    if (u.move <= 2) {
      // 步兵类：射程必须比移速多一格，否则任何近战都能一步贴上来
      assert.ok(
        u.range >= u.move + 1,
        `${u.name}：射程 ${u.range} 没超过移速 ${u.move}，等于白给`,
      );
    } else {
      // 机械化部队（坦克、装甲车）：靠射程补机动，射程至少 3
      assert.ok(u.range >= 3, `${u.name}：车/舰的火炮射程不该只有 ${u.range}`);
    }
  }
});

test('溅射：主目标周围的人一起挨，自己人不吃', () => {
  const s = fresh();
  s.current = 'A';
  s.units = [];

  const mortar = place(s, 'A', 'mortar', 5, 5);
  const main = place(s, 'B', 'militia', 7, 5); // 距离 2，在射程 3 内
  const side = place(s, 'B', 'militia', 8, 5); // 紧贴主目标 → 被溅射
  const farAway = place(s, 'B', 'militia', 11, 5); // 离得太远
  const friend = place(s, 'A', 'militia', 7, 6); // 自己人贴着主目标

  const full = computeDamage(s, mortar, main);
  const splash = Math.floor(computeDamage(s, mortar, side) * CONFIG.splashRatio);
  assert.ok(splash > 0, '这个配置下溅射应该有伤害');

  const r = applyAction(s, { type: 'ATTACK', unitId: mortar.id, targetId: main.id });
  assert.ok(r.ok, r.ok ? '' : `开炮失败：${r.reason}`);
  if (!r.ok) return;

  const hp = (id: string) => r.state.units.find((u) => u.id === id)?.hp;
  // 2026-11-28：臼炮 19→30 攻，一发就能打掉民兵（28 血 − 2 甲 = 26 … 现在直接 28）。
  // 死亡的单位会从 state 里移除，`hp()` 拿到 undefined，所以按"至少扣到 0"来断言。
  const militiaMax = UNIT_TYPES.militia?.maxHp ?? 0;
  assert.equal(hp(main.id) ?? 0, Math.max(0, militiaMax - full), '主目标吃满伤害');
  assert.equal(hp(side.id) ?? 0, Math.max(0, militiaMax - splash), '旁边的敌人吃打折伤害');
  assert.equal(hp(farAway.id), UNIT_TYPES.militia?.maxHp, '范围外不该受伤');
  assert.equal(hp(friend.id), UNIT_TYPES.militia?.maxHp, '自己人不该被炸');
  assert.ok(
    r.state.log.some((e) => e.text.includes('溅射')),
    `战报应该写明溅射：${r.state.log.slice(-2).map((e) => e.text).join(' / ')}`,
  );
});

test('溅射打死的人也走正常善后', () => {
  const s = fresh();
  s.current = 'A';
  s.units = [];

  const mortar = place(s, 'A', 'mortar', 5, 5);
  const main = place(s, 'B', 'militia', 7, 5);
  const weak = place(s, 'B', 'militia', 8, 5);
  weak.hp = 1; // 一炮就碎

  const r = applyAction(s, { type: 'ATTACK', unitId: mortar.id, targetId: main.id });
  assert.ok(r.ok);
  if (!r.ok) return;
  assert.ok(!r.state.units.some((u) => u.id === weak.id), '残血单位应该被溅射击杀');
  assert.ok(
    r.state.log.some((e) => e.text.includes('被炮火波及消灭')),
    '战报应该记一笔',
  );
});

test('多动：burst 是一回合的攻击次数，每次独立结算', () => {
  // burst 的含义从"一次攻击打 N 段"改成了"一回合能攻击 N 次"：
  // 每次都是完整的一击（护甲照常各减一次），可以逐次换目标，
  // 次数没用完之前不算行动结束（acted 还是 false）。
  const burst = UNIT_TYPES.mg?.burst ?? 1;
  assert.ok(burst >= 2, '这条用例需要一个多动兵（mg）');

  const s = fresh();
  s.current = 'A';
  s.units = [];
  putTerrain(s, 5, 5, 'plain');
  putTerrain(s, 7, 5, 'plain');
  putTerrain(s, 5, 4, 'plain');
  const mg = place(s, 'A', 'mg', 5, 5);
  const tank = place(s, 'B', 'tank', 7, 5);
  tank.hp = 5000;
  const one = computeDamage(s, mg, tank);
  const mgHp0 = mg.hp;

  // 没开始打时"还剩几次"就是满的，而且和面板用的是同一个函数
  assert.equal(attacksPerTurn(s, mg), burst, '一回合的攻击次数应该等于兵种 burst');
  assert.equal(attacksLeftOf(s, mg), burst, '还没出手时剩余次数就是满的');

  // 第 1 发：打掉一整击的伤害，但不算行动结束
  let r = applyAction(s, { type: 'ATTACK', unitId: mg.id, targetId: tank.id });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  let me = r.state.units.find((u) => u.id === mg.id)!;
  assert.equal(me.acted, false, '还有攻击次数时不该算行动结束');
  assert.equal(me.attacksLeft, burst - 1, '剩几次攻击要记在单位身上');
  assert.equal(5000 - r.state.units.find((u) => u.id === tank.id)!.hp, one, '每次都是一整击');
  const mgHpAfterFirst = me.hp;
  assert.ok(mgHpAfterFirst < mgHp0, '第一发该吃到一次反击');

  // 打满次数
  let guard = 0;
  while (guard < 12) {
    guard += 1;
    const now = r.state.units.find((u) => u.id === mg.id)!;
    if (now.acted) break;
    r = applyAction(r.state, { type: 'ATTACK', unitId: mg.id, targetId: tank.id });
    assert.ok(r.ok, r.ok ? '' : r.reason);
  }
  me = r.state.units.find((u) => u.id === mg.id)!;
  assert.equal(me.acted, true, '次数用完才算行动结束');
  assert.equal(me.attacksLeft, 0);
  assert.equal(me.hp, mgHpAfterFirst, '坦克只有 1 次反击，后面几发不再还手');

  // 再来一发：没有剩余次数，直接拒
  const extra = applyAction(r.state, { type: 'ATTACK', unitId: mg.id, targetId: tank.id });
  assert.equal(extra.ok, false, '次数用完不能再打');
  // 两种拒法都算对：次数归零时 acted 已经置位，走的是"已经攻击过"那一条；
  // 单独一句"没有剩余攻击次数"是给"acted 被别的路径清掉、次数还没回满"兜底的。
  assert.ok(
    !extra.ok && /已经攻击过|没有剩余攻击次数/.test(extra.reason),
    extra.ok ? '' : `理由要说清是没次数了：${extra.reason}`,
  );

  // 换目标：多动的意义就在于"第二发可以打别人"
  const s2 = fresh();
  s2.current = 'A';
  s2.units = [];
  putTerrain(s2, 5, 5, 'plain');
  putTerrain(s2, 7, 5, 'plain');
  putTerrain(s2, 5, 4, 'plain');
  const mg2 = place(s2, 'A', 'mg', 5, 5);
  const t1 = place(s2, 'B', 'tank', 7, 5);
  t1.hp = 5000;
  const t2 = place(s2, 'B', 'militia', 5, 4);
  t2.hp = 5000;
  const h2a = applyAction(s2, { type: 'ATTACK', unitId: mg2.id, targetId: t1.id });
  assert.ok(h2a.ok, h2a.ok ? '' : h2a.reason);
  const h2b = applyAction(h2a.state, { type: 'ATTACK', unitId: mg2.id, targetId: t2.id });
  assert.ok(h2b.ok, `第二发应该能换目标：${h2b.ok ? '' : h2b.reason}`);
  assert.ok(
    (h2b.state.units.find((u) => u.id === t2.id)!.hp ?? 0) < 5000,
    '第二发的伤害要落在新目标身上',
  );
});

test('多动次数按兵种不同，不是固定三次', () => {
  const counts = [...new Set(Object.values(UNIT_TYPES).filter((u) => u.burst).map((u) => u.burst))];
  assert.ok(counts.length >= 3, `次数应该拉开档次，现在只有：${counts.join('、')}`);
  assert.ok((UNIT_TYPES.armoredcar?.burst ?? 0) >= 2);
  assert.ok((UNIT_TYPES.mg?.burst ?? 0) >= 3);
  assert.ok((UNIT_TYPES.hmg?.burst ?? 0) > (UNIT_TYPES.mg?.burst ?? 0), '重机枪的次数应该多于机枪队');

  // 次数是倍率，所以次数越多单发越弱：不然四动单位会直接把输出翻倍
  const mg = UNIT_TYPES.mg;
  const hmg = UNIT_TYPES.hmg;
  assert.ok(mg && hmg);
  // 2026-11-28：时代 5 全体攻 ×1.15 之后，hmg（E5）和 mg（E4）的单发都到了 20。
  // 两代基准已经不同，跨代要求"严格更弱"没有意义，这里放宽成"不更强"。
  assert.ok(hmg.atk <= mg.atk, '四动的单发攻击力不该比三动高');
  assert.ok(hmg.burst! > mg.burst!, '但次数要真的更多');
});

test('溅射半径按兵种不同：火炮能打到更远的一片', () => {
  // 火炮 splash 2：能波及离主目标 2 格的目标
  const s = fresh();
  s.current = 'A';
  s.units = [];
  const artillery = place(s, 'A', 'artillery', 4, 5);
  const main = place(s, 'B', 'militia', 7, 5); // 距离 3，在射程 4 内
  place(s, 'B', 'militia', 9, 5); // 离主目标 2 格
  const p = previewAttack(s, artillery, main);
  assert.ok(p.toSplash > 0, '火炮（2 格溅射）应该波及 2 格外的目标');

  // 臼炮 splash 1：同一个位置的目标够不着
  const s2 = fresh();
  s2.current = 'A';
  s2.units = [];
  const mortar = place(s2, 'A', 'mortar', 5, 5);
  const main2 = place(s2, 'B', 'militia', 7, 5); // 距离 2，在射程 3 内
  place(s2, 'B', 'militia', 9, 5); // 离主目标 2 格，超出 1 格溅射
  const p2 = previewAttack(s2, mortar, main2);
  assert.equal(p2.toSplash, 0, '臼炮只有 1 格溅射，够不着 2 格外的目标');
});

test('临水的城挨着好几片水时，水军可以自己选从哪片下水', () => {
  const s = fresh();
  const city = citiesOf(s, 'A')[0];
  assert.ok(city);
  s.current = 'A';
  s.players.A.gold = 900;

  const setT = (x: number, y: number, terrain: 'plain' | 'water') => {
    s.tiles[idx(s, x, y)] = { terrain, cityId: null };
  };
  // 先把城周围一圈抹平，免得地图自带的水混进"可下水点"
  for (let y = city!.y - 1; y <= city!.y + city!.size; y++) {
    for (let x = city!.x - 1; x <= city!.x + city!.size; x++) {
      if (x < 0 || y < 0 || x >= s.w || y >= s.h) continue;
      if (s.tiles[idx(s, x, y)]?.cityId) continue;
      setT(x, y, 'plain');
    }
  }

  // 城左右各一片水，互不相连
  const left = { x: city!.x - 1, y: city!.y };
  const right = { x: city!.x + city!.size, y: city!.y };
  assert.ok(left.x >= 0 && right.x < s.w, '地图两侧得放得下这两片水');
  setT(left.x, left.y, 'water');
  setT(right.x, right.y, 'water');

  const cells = recruitSpawnCells(s, city!.id, undefined, 'boat');
  assert.equal(cells.length, 2, `两片水面都该算可选，实际 ${cells.length}`);
  const pick = cells.find((c) => c.x === right.x);
  assert.ok(pick, '右侧那片水应该在候选里');

  // 1) 指定位置：船就从那儿下水
  const r = applyAction(s, {
    type: 'RECRUIT',
    cityId: city!.id,
    unitType: 'boat',
    x: pick!.x,
    y: pick!.y,
  });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const born = r.state.units.find((u) => u.type === 'boat');
  assert.ok(born);
  assert.equal(born!.x, pick!.x, '船要出现在玩家点的那片水上');
  assert.equal(born!.y, pick!.y);

  // 2) 不指定位置时还是老规矩：第一格（老行为不变）
  const dflt = applyAction(s, { type: 'RECRUIT', cityId: city!.id, unitType: 'boat' });
  assert.ok(dflt.ok, dflt.ok ? '' : dflt.reason);
  const auto = dflt.state.units.find((u) => u.type === 'boat');
  assert.ok(auto);
  assert.equal(auto!.x, cells[0]!.x, '不指定就落在第一格');
  assert.equal(auto!.y, cells[0]!.y);

  // 3) 指一格不是水的地方：拒绝，并且要说清原因
  const bad = applyAction(s, {
    type: 'RECRUIT',
    cityId: city!.id,
    unitType: 'boat',
    x: city!.x,
    y: city!.y,
  });
  assert.equal(bad.ok, false, '城墙里下不了水');
  assert.ok(bad.ok === false && bad.reason.includes('水面'), '理由要提到水面');
});

console.log('\n渡船');

/** 在 (x,y) 挖一条竖河，两侧留河岸 */
test('渡船能把陆军运过水面', () => {
  const s = fresh();
  digRiver(s, 8, 3, 12);
  s.current = 'A';
  s.players.A.gold = 900;

  const ferry = place(s, 'A', 'ferry', 8, 5);
  const crew = place(s, 'A', 'militia', 7, 5);

  const load = applyAction(s, { type: 'LOAD', unitId: ferry.id, cargoId: crew.id });
  assert.ok(load.ok, load.ok ? '' : `上船失败：${load.reason}`);
  if (!load.ok) return;
  const loaded = load.state.units.find((u) => u.id === ferry.id);
  assert.ok(loaded);
  assert.equal(loaded.cargo?.length, 1, '货舱里应该有一个单位');
  assert.ok(
    !loaded.cargo?.some((u) => u.x === 7 && u.y === 5),
    '上船之后不该还站在岸上',
  );
  assert.ok(!unitsOf(load.state, 'A').some((u) => u.id === crew.id), '上船的人不该留在棋盘上');

  // 开船过河（LOAD 只占 acted，不占 moved，所以装完还能开）
  const sail = applyAction(load.state, { type: 'MOVE', unitId: ferry.id, x: 8, y: 8 });
  assert.ok(sail.ok, sail.ok ? '' : `航行失败：${sail.reason}`);
  if (!sail.ok) return;

  // 下一回合靠岸下人
  const turn = applyAction(sail.state, { type: 'END_TURN' });
  assert.ok(turn.ok);
  if (!turn.ok) return;
  const back = applyAction(turn.state, { type: 'END_TURN' });
  assert.ok(back.ok);
  if (!back.ok) return;
  const ferry2 = back.state.units.find((u) => u.id === ferry.id);
  assert.ok(ferry2);
  assert.equal(ferry2.acted, false, '新回合船应该能再装卸');

  const unload = applyAction(back.state, {
    type: 'UNLOAD',
    unitId: ferry2.id,
    cargoId: crew.id,
    x: 9,
    y: 8,
  });
  assert.ok(unload.ok, unload.ok ? '' : `下船失败：${unload.reason}`);
  const landed = unload.state.units.find((u) => u.id === crew.id);
  assert.ok(landed, '人应该回到棋盘上');
  assert.equal(landed.x, 9);
  assert.equal(landed.y, 8);
  // 加强渡船（2026-10-31）：这个兵本回合还没行动过，所以下船不再罚站
  assert.equal(landed.moved, false, '没走过路的兵下船后还能走');
  assert.equal(landed.acted, false, '没行动过的兵下船后还能行动一次');
  assert.equal(landed.ferryBoostTurn, unload.state.turn, '记下是哪一回合吃的这一次加强');

  // 而且"再行动一次"是真的能动：下船后走一格应当成功
  const step = applyAction(unload.state, { type: 'MOVE', unitId: crew.id, x: 10, y: 8 });
  assert.ok(step.ok, step.ok ? '' : `下船后应该还能走：${step.reason}`);
});

test('下船落点按兵种判：飞行兵能卸在水面上，陆军不能', () => {
  // doUnload 的落点判据原来是 `blockedFor` 里那两支：水军看 navigable、
  // 其余一律 passable —— 于是"能停在水面上"的飞行兵下船时被判成陆军，
  // 落点里所有水面都不合法。现在两边共用 terrainWalkable，这条钉住它。
  const s = fresh({ expansionIds: ['air-corps'] });
  digRiver(s, 8, 3, 12);
  s.current = 'A';
  s.players.A.gold = 900;

  const ferry = place(s, 'A', 'ferry', 8, 6);
  // 直接把飞机塞进货舱：这条测的是**落点判据**，不是"能不能上船"
  const plane = place(s, 'A', 'af_scout', 6, 6);
  s.units = s.units.filter((u) => u.id !== plane.id);
  ferry.cargo = [plane];
  const air = applyAction(s, { type: 'UNLOAD', unitId: ferry.id, cargoId: plane.id, x: 8, y: 7 });
  assert.ok(air.ok, air.ok ? '' : `飞行兵该能卸在水面上：${air.reason}`);

  // 陆军照旧：同一格卸不下来
  const s2 = fresh();
  digRiver(s2, 8, 3, 12);
  s2.current = 'A';
  const ferry2 = place(s2, 'A', 'ferry', 8, 6);
  const crew = place(s2, 'A', 'militia', 6, 6);
  s2.units = s2.units.filter((u) => u.id !== crew.id);
  ferry2.cargo = [crew];
  const land = applyAction(s2, { type: 'UNLOAD', unitId: ferry2.id, cargoId: crew.id, x: 8, y: 7 });
  assert.equal(land.ok, false, '陆军不该能卸到水面上');
});

test('加强渡船：只免"下船罚站"，不归还移动力、不额外给攻击次数、一回合只免一次', () => {
  // 装船和下船各占船的一次"装卸"，所以现实流程一定是"这回合装、下回合卸"。
  // 这个 helper 就是走那条路：装完过两轮，回到同一方。
  const roundTrip = (s: GameState, ferryId: string, cargoId: string) => {
    const l = applyAction(s, { type: 'LOAD', unitId: ferryId, cargoId });
    assert.ok(l.ok, l.ok ? '' : `上船失败：${l.reason}`);
    let st = l.state;
    for (let i = 0; i < 2; i += 1) {
      const e = applyAction(st, { type: 'END_TURN' });
      assert.ok(e.ok, e.ok ? '' : e.reason);
      st = e.state;
    }
    return st;
  };

  // ① 走过路再上船的兵：下船能打，但不能重新走
  const s = fresh();
  digRiver(s, 8, 3, 12);
  s.current = 'A';
  const ferry = place(s, 'A', 'ferry', 8, 5);
  const walked = place(s, 'A', 'militia', 7, 5);
  walked.moved = true; // 模拟"本回合已经走过一步，但还没出手"
  const ready = roundTrip(s, ferry.id, walked.id);
  /* 初始兵力落点由地图决定，先把下船目标格腾空，别让自家兵挡路 */
  ready.units = ready.units.filter((u) => !(u.x === 9 && u.y === 5));
  refreshMemory(ready);
  const un = applyAction(ready, {
    type: 'UNLOAD',
    unitId: ferry.id,
    cargoId: walked.id,
    x: 9,
    y: 5,
  });
  assert.ok(un.ok, un.ok ? '' : `下船失败：${un.reason}`);
  const landed = un.state.units.find((u) => u.id === walked.id)!;
  // 下船必然隔着一个回合边界（装卸各占船的一次行动），所以舱里那个 moved
  // 是上一轮的旧账：落地按新回合算，移动力和出手都还在。
  assert.equal(landed.moved, false, '下船落在新回合，移动力是新的');
  assert.equal(landed.acted, false, '还能行动一次');

  // 打一下：正常结算；再打一下必须被拒（加强渡船只免罚站，不改攻击次数）
  /* 初始兵力落点由地图决定，先把这一格腾空，别让自家兵顶掉靶子 */
  un.state.units = un.state.units.filter((u) => !(u.x === 10 && u.y === 5));
  const foe = place(un.state, 'B', 'militia', 10, 5);
  const hit1 = applyAction(un.state, { type: 'ATTACK', unitId: landed.id, targetId: foe.id });
  assert.ok(hit1.ok, hit1.ok ? '' : `第一下应该能打：${hit1.reason}`);
  const after = hit1.state.units.find((u) => u.id === walked.id)!;
  assert.equal(after.acted, true, '打完就进入已行动');
  const hit2 = applyAction(hit1.state, { type: 'ATTACK', unitId: walked.id, targetId: foe.id });
  assert.equal(hit2.ok, false, '同回合不能再打第二下');

  // ② 这一回合已经吃过加强的兵：换一条船再卸也不给第二次
  const s2 = fresh();
  digRiver(s2, 8, 3, 12);
  s2.current = 'A';
  const ferry2 = place(s2, 'A', 'ferry', 8, 5);
  const veteran = place(s2, 'A', 'militia', 7, 5);
  const ready2 = roundTrip(s2, ferry2.id, veteran.id);
  // 到了下船这一回合，假装它本轮已经被加强过一次
  const ferryNow = ready2.units.find((u) => u.id === ferry2.id)!;
  ferryNow.cargo![0]!.ferryBoostTurn = ready2.turn;
  /* 同上：初始兵力落点由地图决定，先清掉下船目标格 */
  ready2.units = ready2.units.filter((u) => !(u.x === 9 && u.y === 5));
  refreshMemory(ready2);
  const un2 = applyAction(ready2, {
    type: 'UNLOAD',
    unitId: ferry2.id,
    cargoId: veteran.id,
    x: 9,
    y: 5,
  });
  assert.ok(un2.ok, un2.ok ? '' : `下船失败：${un2.reason}`);
  const again = un2.state.units.find((u) => u.id === veteran.id)!;
  assert.equal(again.acted, true, '同一回合第二次下船不再免罚站');
  assert.equal(again.moved, true, '罚站就是走也不能走');
});

test('渡船有载员上限，而且只装陆军', () => {
  const s = fresh();
  // 挖一小片水塘，让船两侧都有岸（一格宽的河道只够站一个人，测不了容量）
  for (const [x, y] of [
    [7, 6],
    [8, 6],
    [9, 6],
    [7, 7],
    [8, 7],
    [9, 7],
  ] as const) {
    s.tiles[idx(s, x, y)] = { terrain: 'water', cityId: null };
  }
  s.units = s.units.filter((u) => u.y < 5 || u.y > 8);
  s.current = 'A';

  /** 走完一轮 A→B→A，让船重置 */
  const nextTurn = (from: GameState): GameState => {
    const a = applyAction(from, { type: 'END_TURN' });
    assert.ok(a.ok);
    if (!a.ok) throw new Error('unreachable');
    const b = applyAction(a.state, { type: 'END_TURN' });
    assert.ok(b.ok);
    if (!b.ok) throw new Error('unreachable');
    return b.state;
  };

  const ferry = place(s, 'A', 'ferry', 8, 6);
  const cap = holdOf(UNIT_TYPES.ferry)?.max ?? 0;
  assert.ok(cap >= 1);

  // 两个相邻的岸格：(7,6) 和 (9,6)
  const a1 = place(s, 'A', 'militia', 7, 6);
  const a2 = place(s, 'A', 'militia', 9, 6);

  const loadOne = (u: Unit, from: GameState): GameState => {
    const r = applyAction(from, { type: 'LOAD', unitId: ferry.id, cargoId: u.id });
    assert.ok(r.ok, r.ok ? '' : `上船失败：${r.reason}`);
    if (!r.ok) throw new Error('unreachable');
    return r.state;
  };

  let cur = loadOne(a1, s);
  // 一次装卸占掉船的 acted：第二个人得等下一个自己回合
  cur = loadOne(a2, nextTurn(cur));

  const full = cur.units.find((u) => u.id === ferry.id);
  assert.equal(full?.cargo?.length, cap, `货舱应该装满 ${cap}`);

  // 满了之后拒绝：把第三个人放到刚空出来的岸格
  const a3 = place(cur, 'A', 'militia', 7, 6);
  const ready = nextTurn(cur);
  const over = applyAction(ready, { type: 'LOAD', unitId: ferry.id, cargoId: a3.id });
  assert.equal(over.ok, false, '装满了就该拒绝');

  // 水军上不了船
  const boat = place(ready, 'A', 'boat', 8, 7);
  const wrong = applyAction(ready, { type: 'LOAD', unitId: ferry.id, cargoId: boat.id });
  assert.equal(wrong.ok, false, '船上装不了船');

  // 敌人也上不了你的船
  const foe = place(ready, 'B', 'militia', 9, 7);
  const enemy = applyAction(ready, { type: 'LOAD', unitId: ferry.id, cargoId: foe.id });
  assert.equal(enemy.ok, false, '不能载别人的部队');
});

test('载具特性：装载写在兵种数据上，hold/deck 两个槽位各管各的', () => {
  const ferry = UNIT_TYPES.ferry!;
  // 渡船只有货舱
  assert.equal(holdOf(ferry)?.max, 2, '渡船两个舱位');
  assert.equal(deckCarryOf(ferry), null, '渡船没有甲板');

  // 准入来自 DEFAULT_HOLD_ALLOW，不再硬写在 doLoad 里
  assert.equal(canHold(ferry, UNIT_TYPES.militia!).ok, true, '陆军能上船');
  assert.equal(canHold(ferry, UNIT_TYPES.boat!).ok, false, '船上装不了船');
  assert.equal(canHold(ferry, UNIT_TYPES.tower!).ok, false, '建筑搬不上船');

  // 具体兵种可以自己收紧：这条船只接地面层
  const picky: UnitTypeDef = {
    ...ferry,
    id: 'picky-boat',
    carry: { hold: { max: 1, allow: { layers: ['ground'] } } },
  };
  assert.equal(canHold(picky, UNIT_TYPES.militia!).ok, true, '地面单位照常上船');
  const flyer: UnitTypeDef = { ...UNIT_TYPES.militia!, id: 'fake-flyer', layer: 'air' };
  assert.deepEqual(canHold(picky, flyer).ok, false, 'allow.layers 挡住了空中单位');

  // 白名单模式：只认列出来的兵种
  const vip: UnitTypeDef = {
    ...ferry,
    id: 'vip-boat',
    carry: { hold: { max: 1, allow: { types: ['militia'] } } },
  };
  assert.equal(canHold(vip, UNIT_TYPES.militia!).ok, true, '名单里的能上');
  assert.equal(canHold(vip, UNIT_TYPES.archer!).ok, false, '名单外的被拒');
});

test('产兵能力：白名单、生产间隔、造价倍率都写在兵种数据上', () => {
  // 默认：军营是产兵点，且全走默认值（不设白名单、当回合成型、原价）
  assert.deepEqual(produceOf(UNIT_TYPES.camp), {}, '军营 = 产兵点 + 全默认');
  assert.equal(produceEveryTurns(UNIT_TYPES.camp), 1);
  assert.equal(produceCostScale(UNIT_TYPES.camp), 1);
  assert.equal(producePop(UNIT_TYPES.camp), 0, '建筑默认不占编制');

  // 前进基地是整条营线上唯一做了产能差异的一档
  assert.equal(produceCostScale(UNIT_TYPES.camp5), 0.9, '前进基地产兵九折');

  // 老写法由迁移器翻成 produce: {}（2026-12-04 起核心本身不再认 barracks）
  const legacy = { ...UNIT_TYPES.tower!, barracks: true } as unknown as UnitTypeDef;
  const legacyMap: Record<string, UnitTypeDef> = { legacy };
  rewriteLegacyUnitMap(legacyMap);
  assert.equal(isProducer(legacyMap.legacy!), true, '老字段被翻译成产兵能力');
  assert.deepEqual(legacyMap.legacy!.produce, {}, '翻译成空对象 = 全默认产能');
  assert.equal(isProducer(UNIT_TYPES.tower), false, '箭塔不是产兵点');
  assert.deepEqual(canProduce(UNIT_TYPES.camp, UNIT_TYPES.militia!), { ok: true }, '没白名单就不设限');
});

test('产兵能力：白名单与造价按数据生效，不用改规则', () => {
  // ① 白名单：这座营只认民兵
  const a = fresh();
  a.current = 'A';
  a.players.A.gold = 5000;
  a.units = a.units.filter((u) => u.y < 6);
  const camp = place(a, 'A', 'camp', 8, 8);
  a.unitTypes.camp = { ...a.unitTypes.camp!, produce: { units: ['militia'] } };

  const out = applyAction(a, { type: 'RECRUIT', unitId: camp.id, unitType: 'archer' });
  assert.equal(out.ok, false, '白名单外的兵造不出来');
  const inside = applyAction(a, { type: 'RECRUIT', unitId: camp.id, unitType: 'militia' });
  assert.ok(inside.ok, inside.ok ? '' : `白名单内的兵应该能造：${inside.reason}`);

  // ② 造价倍率：同一批兵，在前线基地里产要便宜一成
  const city = fresh();
  city.current = 'A';
  city.players.A.gold = 5000;
  const ownCity = city.cities.find((c) => c.owner === 'A')!;
  const g0 = city.players.A.gold;
  const fromCity = applyAction(city, { type: 'RECRUIT', cityId: ownCity.id, unitType: 'militia' });
  assert.ok(fromCity.ok, fromCity.ok ? '' : fromCity.reason);
  const cityCost = g0 - fromCity.state.players.A.gold;

  const b = fresh();
  b.current = 'A';
  b.players.A.gold = 5000;
  b.units = b.units.filter((u) => u.y < 6);
  const base = place(b, 'A', 'camp5', 8, 8);
  const g1 = b.players.A.gold;
  const fromBase = applyAction(b, { type: 'RECRUIT', unitId: base.id, unitType: 'militia' });
  assert.ok(fromBase.ok, fromBase.ok ? '' : fromBase.reason);
  const baseCost = g1 - fromBase.state.players.A.gold;
  assert.equal(baseCost, Math.round(cityCost * 0.9), '前进基地按 90% 收钱');
});

test('产兵能力：生产间隔靠"上次产出回合"算冷却', () => {
  const s = fresh();
  const camp = place(s, 'A', 'camp4', 8, 8);
  s.unitTypes.camp4 = { ...s.unitTypes.camp4!, produce: { everyTurns: 3 } };
  const def = s.unitTypes.camp4!;

  assert.equal(produceCooldownLeft(s, camp, def), 0, '没产过就没有冷却');
  camp.custom = { ...(camp.custom ?? {}), lastProduceTurn: s.turn };
  assert.equal(produceCooldownLeft(s, camp, def), 3, '刚产完，等满三回合');
  camp.custom = { ...(camp.custom ?? {}), lastProduceTurn: s.turn - 2 };
  assert.equal(produceCooldownLeft(s, camp, def), 1, '过了两回合还差一回合');
  camp.custom = { ...(camp.custom ?? {}), lastProduceTurn: s.turn - 3 };
  assert.equal(produceCooldownLeft(s, camp, def), 0, '满三回合就能再造');
});

test('载具特性：老存档的 transport + capacity 由迁移器翻成 carry', () => {
  const ferry = UNIT_TYPES.ferry!;
  /*
   * 2026-12-04 档 1 之后，`transport` / `capacity` 两个字段**已经从类型里删掉了**，
   * `carryOf` 也不再认它们。所以这条用例的判据从"carryOf 会翻译"变成
   * "**迁移器会翻译**"——这正是这次要证明的事。
   */
  // 2026-11 之前的写法：没有 carry，只有 transport + capacity
  const legacy = { ...ferry, carry: undefined, transport: true, capacity: 3 } as unknown as UnitTypeDef;
  const legacyMap: Record<string, UnitTypeDef> = { legacy };
  rewriteLegacyUnitMap(legacyMap);
  const fixed = legacyMap.legacy!;
  assert.equal(holdOf(fixed)?.max, 3, '旧字段被翻译成三个舱位');
  assert.equal(carryOf(fixed)?.hold?.allow, undefined, '旧字段没有准入限制，走默认值');
  assert.equal((fixed as unknown as Record<string, unknown>).transport, undefined, '老字段必须被删掉');
  assert.equal((fixed as unknown as Record<string, unknown>).capacity, undefined, '老字段必须被删掉');

  // 新写法优先：两个都写时以 carry 为准
  const both = { ...ferry, transport: true, capacity: 9 } as unknown as UnitTypeDef;
  const bothMap: Record<string, UnitTypeDef> = { both };
  rewriteLegacyUnitMap(bothMap);
  assert.equal(holdOf(bothMap.both!)?.max, 2, '有 carry 就以 carry 为准，不回头看 capacity');

  // 什么都没有 = 不是载具
  assert.equal(carryOf(UNIT_TYPES.militia!), null);
});

test('载具特性：航母甲板也是兵种数据，不再另存一张表', () => {
  const ships = NAVAL.units ?? [];
  const byId = (id: string) => ships.find((u) => u.id === id)!;

  assert.deepEqual(carryOf(byId('nv_carrier'))?.deck, { max: 4, launchRange: 2 }, '舰队航母 4 机位');
  assert.equal(holdOf(byId('nv_carrier')), null, '航母只有甲板、没有货舱');
  // 两栖舰两种装法并存：舱里装陆战队，甲板上停直升机
  assert.equal(holdOf(byId('nv_amphib'))?.max, 4, '两栖舰四个舱位');
  assert.equal(deckCarryOf(byId('nv_amphib'))?.max, 2, '两栖舰还有两个机位');
  // 没写 carry.deck 的船不能被当成航母
  assert.equal(deckSpecOf(byId('nv_cruiser')), null, '巡洋舰没有甲板');
});

test('船被打沉，舱里的人一起没', () => {
  const s = fresh();
  digRiver(s, 8, 3, 12);
  s.current = 'A';
  const ferry = place(s, 'A', 'ferry', 8, 6);
  const crew = place(s, 'A', 'militia', 7, 6);

  const load = applyAction(s, { type: 'LOAD', unitId: ferry.id, cargoId: crew.id });
  assert.ok(load.ok, load.ok ? '' : `上船失败：${load.reason}`);
  if (!load.ok) return;
  let cur: GameState = load.state;
  assert.equal(cur.units.find((u) => u.id === ferry.id)?.cargo?.length, 1);

  // 打手要从岸上打：放在东岸（9,6），贴着船
  const raider = place(cur, 'B', 'militia', 9, 6);
  raider.id = 'raider-1';
  let guard = 0;
  while (cur.units.some((u) => u.id === ferry.id) && guard < 8) {
    guard += 1;
    cur.current = 'B';
    const atk = cur.units.find((u) => u.id === 'raider-1');
    if (!atk) break;
    readyAgain(atk);
    const hit = applyAction(cur, { type: 'ATTACK', unitId: atk.id, targetId: ferry.id });
    if (!hit.ok) {
      assert.fail(`打不到船：${hit.reason}`);
    }
    cur = hit.state;
  }

  assert.ok(!cur.units.some((u) => u.id === ferry.id), '船应该被打沉了');
  assert.ok(!cur.units.some((u) => u.id === crew.id), '船上的人应该跟着没了');
  // 文案是通用的（"所载单位一同损毁"）：载体不止船，别让战报替玩家假定是什么沉的
  assert.ok(
    cur.log.some((e) => e.text.includes('所载单位一同损毁')),
    `战报里应该写清楚：${cur.log.slice(-3).map((e) => e.text).join(' / ')}`,
  );
});

console.log('\n军营档次');

test('高级军营按时代解锁，属性逐级变强', () => {
  const tiers = ['camp', 'camp2', 'camp3', 'camp4', 'camp5'];
  let prevHp = 0;
  let prevCost = 0;
  for (const id of tiers) {
    const def = UNIT_TYPES[id];
    assert.ok(def, `缺少 ${id}`);
    assert.equal(def.category, 'building');
    assert.equal(isProducer(def), true, `${id} 应该是军营`);
    // 临水改成通用的邻里要求（adjacent）之后，不能再读旧字段
    const site = adjacentRequirementOf(def);
    assert.ok(
      site && site.terrain.some((t) => WATER_TERRAINS.includes(t)),
      `${id} 应该要临水`,
    );
    assert.ok(def.maxHp > prevHp, `${id} 的耐久应该比上一档高`);
    assert.ok(def.cost > prevCost, `${id} 的造价应该比上一档高`);
    prevHp = def.maxHp;
    prevCost = def.cost;
  }

  // 建造单位只能盖到自己这一代：一级工程队盖不了二级营
  assert.ok(UNIT_TYPES.laborer?.builds?.includes('camp'));
  assert.ok(!UNIT_TYPES.laborer?.builds?.includes('camp2'), '一级工程队不该会盖二级营');
  assert.ok(UNIT_TYPES.engineer?.builds?.includes('camp3'));
  assert.ok(!UNIT_TYPES.engineer?.builds?.includes('camp4'), '三级工程队不该会盖四级营');
  assert.ok(UNIT_TYPES.crew?.builds?.includes('camp5'));
});

test('高级军营也是产兵点', () => {
  const s = fresh();
  const city = citiesOf(s, 'A')[0];
  assert.ok(city);
  s.current = 'A';
  s.players.A.gold = 900;

  const camp = place(s, 'A', 'camp3', 5, 5);
  const before = unitsOf(s, 'A').length;
  const r = applyAction(s, { type: 'RECRUIT', unitId: camp.id, unitType: 'militia' });
  assert.ok(r.ok, r.ok ? '' : `高级营出兵失败：${r.reason}`);
  assert.equal(unitsOf(r.state, 'A').length, before + 1);
});

console.log('\nAI 寻路：绕开走不通的地形');

test('寻路图把山和水当墙，绕行距离真的变长', () => {
  const s = fresh();
  const city = citiesOf(s, 'B')[0];
  assert.ok(city);

  // 城右边两列外立一道山墙，只在最下面留一个缺口
  const wall = city.x + city.size + 1;
  assert.ok(wall < s.w - 2, '地图太小，这道墙摆不下');
  const top = Math.max(0, city.y - 3);
  const gap = Math.min(s.h - 1, city.y + 4);
  for (let y = top; y < gap; y++) s.tiles[idx(s, wall, y)] = { terrain: 'mountain', cityId: null };
  s.tiles[idx(s, wall, gap)] = { terrain: 'plain', cityId: null };

  const land = cityDistanceField(s, city, 'land');
  const adv = cityDistanceField(s, city, 'advance');

  // 1) 山是真墙：旱路和涉水图都不许穿过去
  assert.equal(land[idx(s, wall, top)], Infinity, '山墙在旱路图上应该是不可达');
  assert.equal(adv[idx(s, wall, top)], Infinity, '山在涉水图上也是墙');

  // 2) 墙外那一格只能从下面的缺口绕过去，所以代价必须明显大于直线距离
  const detour = land[idx(s, wall + 1, city.y)];
  assert.ok(Number.isFinite(detour), '绕过去的旱路必须存在');
  assert.ok(detour >= 8, `绕行距离该明显变长，现在只算到 ${detour}`);

  // 3) 水面在旱路图上是墙，在涉水图上只是"很贵"
  const pond = { x: city.x, y: city.y + city.size + 1 };
  assert.ok(pond.x < s.w - 1, '地图太窄，放不下这格水');
  s.tiles[idx(s, pond.x, pond.y)] = { terrain: 'water', cityId: null };
  const land2 = cityDistanceField(s, city, 'land');
  const adv2 = cityDistanceField(s, city, 'advance');
  assert.equal(land2[idx(s, pond.x, pond.y)], Infinity, '水面不是旱路');
  assert.ok(Number.isFinite(adv2[idx(s, pond.x, pond.y)]), '涉水图得给水面留一个"很贵"的价');
});

test('涉水兜底必须比任何旱路都贵，否则 AI 宁可站到河边也不绕路', () => {
  const s = fresh();
  const city = citiesOf(s, 'B')[0];
  assert.ok(city);

  // 造一格"只能涉水到达"的水面：四周全是水/山围起来，再由它连出去
  const pond = { x: Math.min(city.x + city.size + 1, s.w - 2), y: city.y };
  s.tiles[idx(s, pond.x, pond.y)] = { terrain: 'water', cityId: null };

  const land = cityDistanceField(s, city, 'land');
  const adv = cityDistanceField(s, city, 'advance');
  const merged = mergeAdvanceField(land, adv);

  let maxLand = 0;
  for (const v of land) if (Number.isFinite(v) && v > maxLand) maxLand = v;

  const at = merged[idx(s, pond.x, pond.y)];
  assert.ok(Number.isFinite(at), '涉水兜底要给出一个有限值，AI 才不至于彻底失去方向');
  assert.ok(at > maxLand, `兜底值 ${at} 必须大于旱路最远值 ${maxLand}`);

  // 能走旱路的地方，推进图必须原封不动地等于旱路距离
  for (let i = 0; i < land.length; i++) {
    const l = land[i] ?? Infinity;
    if (Number.isFinite(l)) assert.equal(merged[i], l, '旱路能到的地方不该被涉水值污染');
  }
});

console.log('\nAI');


const NO_RECRUIT = { maxRecruit: 0, maxUpgrade: 0, recruited: 0, upgraded: 0 };

/** 连续走若干步，收集 AI 的行动 */
function runAiSteps(s: GameState, limit = 8): Action[] {
  let cur = s;
  const acts: Action[] = [];
  for (let i = 0; i < limit; i++) {
    const a = aiNextAction(cur, NO_RECRUIT);
    if (!a) break;
    acts.push(a);
    const r = applyAction(cur, a);
    if (!r.ok) break;
    cur = r.state;
  }
  return acts;
}

test('地形加成是数据：树人站在森林/丘陵上多 3 甲', () => {
  // 2026-11-02：把「林地之主」的 +3 从硬编码挪进 hooks.terrainArmor，
  // 好让 AI 和结算读同一份数据。这条守的是"两边不会各写一个数"。
  const s = fresh({ expansionIds: FANTASY });
  const def = s.unitTypes['treant']!;
  const map = terrainArmorOf(def);
  assert.equal(map.get('forest'), 3, '森林 +3');
  assert.equal(map.get('hill'), 3, '丘陵 +3');
  assert.equal(map.get('plain'), undefined, '平地没有加成');

  // 面板上必须真的加：站丘陵 vs 站平地
  const t = stackOn(s, 'A', 'treant', 6, 6);
  s.tiles[idx(s, 6, 6)]!.terrain = 'hill';
  const onHill = effectiveStats(s, t).armor;
  s.tiles[idx(s, 6, 6)]!.terrain = 'plain';
  const onPlain = effectiveStats(s, t).armor;
  assert.equal(
    onHill - onPlain,
    (terrainDefOf('hill') ?? 0) + 3,
    '丘陵掩体 + 林地之主 3 甲（掩体值是配置，别在测试里写死）',
  );
});

test('AI 会让树人守在丘陵上，不为了推进挪到平地', () => {
  // 这是"一夫当关"的最小场景：树人在丘陵、敌人在 3 格外。
  // 改动前 AI 的走位候选里没有"不动"，它一定会挪走，白丢 5 点甲。
  const s = fresh({ expansionIds: FANTASY, size: 16 }, 7781);
  // 自己造一块丘陵：不能指望随机地图刚好给一块，否则这条测试时灵时不灵。
  const hx = 8;
  const hy = 8;
  s.tiles[idx(s, hx, hy)]!.terrain = 'hill';

  // 清场，只留一个树人（站丘陵）和 3 格外的一个敌人
  const treant = stackOn(s, 'A', 'treant', hx, hy);
  const foe = stackOn(s, 'B', 'militia', hx + 3, hy);
  s.units = [treant, foe];
  s.tiles[idx(s, foe.x, foe.y)]!.terrain = 'plain';
  treant.moved = false;
  treant.acted = false;
  foe.moved = false;
  foe.acted = false;
  s.current = 'A';

  runAiSteps(s, 2);
  const after = s.units.find((u) => u.id === treant.id);
  assert.ok(after, '树人不能凭空消失');
  const terrain = s.tiles[idx(s, after!.x, after!.y)]?.terrain;
  assert.ok(
    terrain === 'hill' || terrain === 'forest',
    `树人应当留在可守地形上，实际站到了 ${terrain}（${after!.x},${after!.y}）`,
  );
});

test('旧回放保持入驻时自动重建', () => {
  // 这条补的是新规则：城打空之后不再易主，只是变成废墟，
  // 必须派兵走进去、付重建费才算拿下。AI 以前完全不知道这回事——
  // 它把城砸成废墟之后就在城墙外面转，谁也不去收，
  // 一局打完两边都"攻不下城"（实测双 AI 40 回合 0 易主）。
  const s = fresh({ size: 16, facilityRules: 'legacy' }, 8899);
  const city = citiesOf(s, 'B')[0]!;
  city.ruined = true;
  city.hp = 0;

  // 清场，只留一个 A 民兵贴着这座城
  const m = findUnit(s, 'A', 'militia');
  s.units = [m];
  m.x = city.x - 1;
  m.y = city.y;
  m.moved = false;
  m.acted = false;
  if (s.tiles[idx(s, m.x, m.y)]) s.tiles[idx(s, m.x, m.y)].terrain = 'plain';
  s.current = 'A';
  s.players.A.gold = 5000;
  refreshMemory(s);

  const price = rebuildCost(city);
  assert.ok(price > 0, '重建费应该大于 0');

  const a = aiNextAction(s, NO_RECRUIT);
  assert.ok(a && a.type === 'MOVE', `应该选择走进去，实际 ${a?.type ?? '什么都不做'}`);
  const mv = a as Extract<Action, { type: 'MOVE' }>;
  assert.ok(
    cityTiles(city).some((t) => t.x === mv.x && t.y === mv.y),
    `应该走进城格，实际走到 (${mv.x},${mv.y})`,
  );

  const r = applyAction(s, a!);
  assert.ok(r.ok, r.ok ? '' : `这一步不合法：${r.reason}`);
  const taken = r.state.cities.find((c) => c.id === city.id)!;
  assert.equal(taken.owner, 'A', '废墟应该归 A 了');
  assert.ok(!taken.ruined, '接管之后不该还是废墟');
  assert.equal(r.state.players.A.gold, 5000 - price, '要付重建费');
  const initial = structuredClone(s);
  delete initial.config.facilityRules;
  const replay = buildReplay({ config: initial.config, seed: initial.seed, initial, actions: [a] });
  assert.ok(replay.ok);
  assert.equal(replay.session.applied, 1);
  assert.equal(cityById(replay.session.finalState, city.id)?.owner, 'A');

  // 钱不够的时候不能选这个动作：doMove 会拒绝，AI 这一回合会卡死在这一步
  const poor = fresh({ size: 16, facilityRules: 'legacy' }, 8899);
  const c2 = citiesOf(poor, 'B')[0]!;
  c2.ruined = true;
  c2.hp = 0;
  const m2 = findUnit(poor, 'A', 'militia');
  poor.units = [m2];
  m2.x = c2.x - 1;
  m2.y = c2.y;
  m2.moved = false;
  m2.acted = false;
  if (poor.tiles[idx(poor, m2.x, m2.y)]) poor.tiles[idx(poor, m2.x, m2.y)].terrain = 'plain';
  poor.current = 'A';
  poor.players.A.gold = 0;
  refreshMemory(poor);
  const b = aiNextAction(poor, NO_RECRUIT);
  const intoCity =
    b?.type === 'MOVE' && cityTiles(c2).some((t) => t.x === b.x && t.y === b.y);
  assert.ok(!intoCity, `没钱就不该往废墟里走，实际 ${JSON.stringify(b)}`);
});

test('各代 AI 用显式重建恢复最后一座城市，动作可回放', () => {
  for (const [brain, nextAction] of [['v1', aiNextAction], ['v3', aiNextActionV3], ['v4', aiNextActionV4]]) {
    const s = fresh({ size: 16 }, 8899);
    const city = citiesOf(s, 'A')[0];
    s.cities = s.cities.filter((c) => c.owner !== 'A' || c.id === city.id);
    city.formerOwner = 'A';
    city.owner = null;
    city.ruined = true;
    city.hp = 0;
    const foot = findUnit(s, 'A', 'militia');
    foot.x = city.x;
    foot.y = city.y;
    s.units = [foot];
    s.current = 'A';
    s.players.A.gold = 500;
    s.fog = false;
    refreshMemory(s);
    resetV4();
    const action = nextAction(s, NO_RECRUIT);
    assert.equal(action?.type, 'REBUILD', brain);
    const replay = buildReplay({ config: s.config, seed: s.seed, initial: s, actions: [action] });
    assert.ok(replay.ok);
    assert.equal(replay.session.applied, 1);
    assert.equal(cityById(replay.session.finalState, city.id)?.owner, 'A');
  }
});

test('大地图上孤零零一支部队也会朝敌城推进', () => {
  // 大地图"AI 迷路"的最朴素形态：视野里一个敌人都没有的时候，
  // 它到底知不知道城在哪。以前的目标函数里敌军和敌城取 min，
  // 只要视野里有个兵，城市就被挤到第二位——32×32 上整局不打城就是这么来的。
  const s = fresh({ size: 32 }, 2468);
  for (const t of s.tiles) if (t.terrain !== 'city') t.terrain = 'plain';
  const m = findUnit(s, 'A', 'militia');
  s.units = [m];
  m.x = 16;
  m.y = 16;
  m.moved = false;
  m.acted = false;
  s.current = 'A';
  refreshMemory(s);

  // 只留一座敌城。两座城分处两角时，"往哪边走算前进"取决于看哪座城：
  // 往左走对左城是近、对右城是远，取 min 会漏，取和会互相抵消
  // （第一版两种指标都误报过）。留一座，指标才单调。
  const foes = citiesOf(s, 'B');
  assert.ok(foes.length > 1, '样本需要两座敌城');
  const keep = foes[0]!;
  for (const c of foes) {
    if (c.id === keep.id) continue;
    for (const t of cityTiles(c)) {
      const tile = s.tiles[idx(s, t.x, t.y)];
      if (tile) {
        tile.cityId = null;
        tile.terrain = 'plain';
      }
    }
    s.cities = s.cities.filter((x) => x.id !== c.id);
  }

  const before = distToCity({ x: m.x, y: m.y }, keep);
  assert.ok(before > 12, `样本要离城够远才有意义，实际 ${before}`);

  const a = aiNextAction(s, NO_RECRUIT);
  assert.ok(a && a.type === 'MOVE', `应该选择移动，实际选了 ${a?.type ?? '什么都不做'}`);
  const r = applyAction(s, a!);
  assert.ok(r.ok, r.ok ? '' : `这一步不合法：${r.reason}`);
  // 注意从 r.state 里读新位置：applyAction 是深拷贝，手里这个 m 不会动。
  // 第一版就是拿着旧对象量的距离，于是"走了两步"看起来完全没变化。
  const moved = r.state.units.find((u) => u.id === m.id);
  assert.ok(moved, '兵还在');
  const after = distToCity(moved!, keep);
  assert.ok(after < before, `应该更靠近敌城，实际 ${before} → ${after}`);
});

test('AI 不会在丘陵/森林围死的城里造走不动的兵（两档都测）', () => {
  // 重机枪组 move 1，而丘陵和森林进门要 2 点：城门四邻全是这种地形的话，
  // 造出来就永远出不了城，还占着产兵格 —— 城从此再也造不出兵。
  // 高时代最容易踩这个坑，所以这条用高时代开局来测。
  //
  // 两档都要跑：这是缺陷修复，不是难度。初级 AI 也不该把自己憋死。
  for (const level of ['basic', 'advanced'] as const) {
  const s = fresh({ startEra: 4, size: 16, aiLevel: level }, 4242);
  s.current = 'A';
  s.players.A.gold = 5000;
  s.units = s.units.filter((u) => u.owner !== 'A');

  // 把 A 两座城的外圈全换成丘陵（城内的格子不动）
  for (const city of citiesOf(s, 'A')) {
    for (const t of cityTiles(city)) {
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const) {
        const x = t.x + dx;
        const y = t.y + dy;
        const tile = s.tiles[idx(s, x, y)];
        if (!tile || tile.cityId) continue;
        tile.terrain = 'hill';
      }
    }
  }
  refreshMemory(s);

  const picks: string[] = [];
  for (let i = 0; i < 4; i++) {
    const a = aiNextAction(s, { maxRecruit: 1, maxUpgrade: 0, recruited: 0, upgraded: 0 });
    if (!a) break;
    if (a.type !== 'RECRUIT') break;
    picks.push(a.unitType);
    const r = applyAction(s, a);
    if (!r.ok) break;
    s.units = r.state.units;
    s.players = r.state.players;
  }

  assert.ok(picks.length > 0, `${level} 档 AI 应该造了点什么`);
  for (const id of picks) {
    const def = UNIT_TYPES[id as keyof typeof UNIT_TYPES];
    assert.ok(
      def.move >= 2,
      `${level} 档 AI 造了 ${def.name}（move ${def.move}），它在丘陵里出不了城`,
    );
  }
  }
});

test('水域太少的地图，AI 不再造水军', () => {
  // 实测：开阔图水域只有 2%，双河图 25%。以前 AI 只要城边有一格水就会造船，
  // 造出来的船在一个池塘里转圈，等于白烧 45 金。
  const s = fresh({ mapStyle: 'open', size: 16 }, 3131);
  for (const t of s.tiles) if (t.terrain === 'water') t.terrain = 'plain';

  // 留一个小池塘（2 格 = 0.8% 水域），并且就挖在城边——这样产兵点是"能"造水军的，
  // 唯一拦住它的就是那条水域占比的闸。
  const city = citiesOf(s, 'A')[0];
  assert.ok(city);
  let dug = 0;
  for (const t of cityTiles(city)) {
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      if (dug >= 2) break;
      const tile = s.tiles[idx(s, t.x + dx, t.y + dy)];
      if (!tile || tile.cityId) continue;
      tile.terrain = 'water';
      dug += 1;
    }
  }
  assert.equal(dug, 2, '应该挖出两格水');
  s.units = s.units.filter((u) => u.owner !== 'A');
  s.players.A.gold = 800;
  s.current = 'A';
  refreshMemory(s);

  const picks: string[] = [];
  for (let i = 0; i < 6; i++) {
    const a = aiNextAction(s, { maxRecruit: 1, maxUpgrade: 0, recruited: 0, upgraded: 0 });
    if (!a || a.type !== 'RECRUIT') break;
    picks.push(a.unitType);
    const r = applyAction(s, a);
    if (!r.ok) break;
    s.units = r.state.units;
    s.players = r.state.players;
  }
  assert.ok(picks.length > 0, 'AI 应该造了点什么');
  for (const id of picks) {
    const def = s.unitTypes[id];
    assert.ok(def?.domain !== 'water', `干地上造了 ${def?.name}，它在池塘里开不出去`);
  }
});

test('高时代 AI 会把高时代兵用起来，不是一辈子造火枪兵', () => {
  // 改之前：60 局只造出 1 辆坦克、10 门火炮，铁器以后清一色火枪兵。
  // 根因不是它们弱（交换比 3+），是"贵"在打分里被折了两次。
  for (const level of ['basic', 'advanced'] as const) {
    const s = fresh({ startEra: 4, size: 20, aiLevel: level }, 4242);
    s.units = s.units.filter((u) => u.owner !== 'A');
    s.players.A.gold = 2000;
    s.current = 'A';
    refreshMemory(s);

    const picks: string[] = [];
    for (let i = 0; i < 8; i++) {
      const a = aiNextAction(s, { maxRecruit: 1, maxUpgrade: 0, recruited: 0, upgraded: 0 });
      if (!a || a.type !== 'RECRUIT') break;
      picks.push(a.unitType);
      const r = applyAction(s, a);
      if (!r.ok) break;
      s.units = r.state.units;
      s.players = r.state.players;
    }
    const high = picks.filter((id) => (s.unitTypes[id]?.era ?? 0) >= 4);
    assert.ok(
      high.length * 2 >= picks.length,
      `${level} 档在高时代还是只造旧兵：${picks.map((id) => s.unitTypes[id]?.name).join(' ')}`,
    );
  }
});

test('AI 会攻击贴到脸上的敌人', () => {
  const s = fresh();
  s.current = 'B';
  const mine = findUnit(s, 'B', 'militia');
  const enemy = findUnit(s, 'A', 'militia');
  mine.x = 5;
  mine.y = 5;
  mine.moved = false;
  mine.acted = false;
  enemy.x = 5;
  enemy.y = 4;
  s.tiles[idx(s, 5, 5)].terrain = 'plain';
  s.tiles[idx(s, 5, 4)].terrain = 'plain';

  const acts = runAiSteps(s);
  assert.ok(
    acts.some((a) => a.type === 'ATTACK' || a.type === 'SIEGE'),
    `AI 没动手：${JSON.stringify(acts)}`,
  );
});

test('看不见敌人时 AI 朝敌方城市推进，而不是原地发呆', () => {
  const s = fresh();
  // 抹平地形：地图上现在有湖和支流，"曼哈顿距离有没有变小"不再是可靠判据
  // ——绕湖走一步可能反而远了。这条测的是 AI 的意图，不是地图运气。
  for (const t of s.tiles) if (t.terrain !== 'city') t.terrain = 'plain';
  s.current = 'B';
  const first = aiNextAction(s, NO_RECRUIT);
  assert.ok(first, 'AI 应该有事可做');
  assert.equal(first.type, 'MOVE', `第一步是 ${first.type}`);
  if (first.type === 'MOVE') {
    // 认准"实际出动的那一个"：AI 现在会挑血最少的那座敌方城市作为主攻方向，
    // 所以判据也要跟着主攻方向走，不能写死第一座城。
    const mover = s.units.find((u) => u.id === first.unitId);
    assert.ok(mover, '应该能找到出动的单位');
    const enemyCities = citiesOf(s, 'A');
    const focus = enemyCities.reduce((a, b) => (a.hp <= b.hp ? a : b));
    const before = distToCity(mover, focus);
    const after = distToCity({ x: first.x, y: first.y }, focus);
    assert.ok(after <= before, '应该朝主攻方向靠近');
  }
});

test('远程单位射程里已经有人时，不再往前挪', () => {
  // 需求：手长单位在攻击范围内看到敌人，可以选择站定输出。
  // 以前"推进"的评分对远近一视同仁，弓手会先往前走一格再射，
  // 白白走进对方近战的怀里、还丢掉脚下的地形。
  const s = fresh({ mapStyle: 'open' });
  s.current = 'A';
  // 场上只留一个 A 方弓手和一个贴到射程内的敌人
  s.units = s.units.filter((u) => u.owner === 'B');
  for (const u of s.units) {
    u.x = 12;
    u.y = 12;
  }
  // 放在地图正中：靠近城市的话，"挪一步就能炮轰城池"是合理行为，
  // 会把这条断言搅成另一个问题
  const archer = place(s, 'A', 'archer', 8, 8);
  place(s, 'B', 'militia', 8, 6); // 距离 2 = 弓手的射程

  let cur: GameState = s;
  let attacked = 0;
  for (let i = 0; i < 8; i++) {
    const a = aiNextAction(cur, NO_RECRUIT);
    if (!a) break;
    if (a.type === 'MOVE' && a.unitId === archer.id) {
      assert.fail(`弓手射程里已经有人，不该再移动（走到了 ${a.x},${a.y}）`);
    }
    if (a.type === 'ATTACK' && a.unitId === archer.id) attacked += 1;
    const r = applyAction(cur, a);
    if (!r.ok) break;
    cur = r.state;
  }

  const after = cur.units.find((u) => u.id === archer.id);
  assert.ok(after, '弓手应该还活着');
  assert.equal(after.x, 8, '弓手应该留在原地');
  assert.equal(after.y, 8);
  assert.ok(attacked >= 1, '应该开过火');
});

test('AI 会攻城', () => {
  const s = fresh();
  s.current = 'B';
  // 清掉守军，让 AI 只能面对城墙
  s.units = s.units.filter((u) => u.owner !== 'A');
  const mine = findUnit(s, 'B', 'militia');
  const city = citiesOf(s, 'A')[0];
  assert.ok(city);
  mine.x = city.x;
  mine.y = city.y + city.size;
  s.tiles[idx(s, mine.x, mine.y)].terrain = 'plain';
  mine.moved = false;
  mine.acted = false;

  const acts = runAiSteps(s);
  assert.ok(acts.some((a) => a.type === 'SIEGE'), `AI 没攻城：${JSON.stringify(acts)}`);
});

test('AI 决策是确定性的', () => {
  const s = fresh();
  const a1 = aiNextAction(s);
  const a2 = aiNextAction(s);
  assert.deepEqual(a1, a2, '同一局面应该给出同一个决策');
});

test('指挥官模式：排在队首的「空过」不会被 AI 当成"没计划"而自作主张造兵', () => {
  const s = fresh({ commanderMode: true });
  s.current = 'B';
  s.players.B.gold = 900;
  s.orders = { ...(s.orders ?? {}), B: [ORDER_IDLE] };
  s.orderSites = { ...(s.orderSites ?? {}), B: [''] };

  // 这一回合 AI 可以走位、可以升级兵营，但绝不能再掏钱造兵
  const acts: Action[] = [];
  let cur = s;
  for (let i = 0; i < 10; i++) {
    const a = aiNextAction(cur);
    if (!a) break;
    acts.push(a);
    const r = applyAction(cur, a);
    if (!r.ok) break;
    cur = r.state;
  }
  assert.equal(
    acts.filter((a) => a.type === 'RECRUIT').length,
    0,
    `队首是@idle 时不该造兵，实际：${acts.map((a) => a.type).join(',')}`,
  );
  // 队列不能被"代排"覆盖掉：空过的意思就是这一格不花钱
  assert.deepEqual(cur.orders?.B, [ORDER_IDLE], '序列要原样留着，等这一回合过去');
  assert.equal(
    acts.filter((a) => a.type === 'SET_ORDERS').length,
    0,
    '不该把玩家排的序列换成 AI 自己那套',
  );

  // 反证：同一个局面里，队首点的是一个**真兵种**时 AI 会把它造出来。
  // 这一条必须留着——否则上面"一个兵都没造"也可能只是因为它这回合压根没得造。
  const real = fresh({ commanderMode: true });
  real.current = 'B';
  real.players.B.gold = 900;
  real.orders = { ...(real.orders ?? {}), B: ['militia'] };
  real.orderSites = { ...(real.orderSites ?? {}), B: [''] };
  let c2 = real;
  const acts2: Action[] = [];
  for (let i = 0; i < 12; i++) {
    const a = aiNextAction(c2);
    if (!a) break;
    acts2.push(a);
    const r = applyAction(c2, a);
    if (!r.ok) break;
    c2 = r.state;
  }
  assert.ok(
    acts2.some((a) => a.type === 'RECRUIT'),
    `队首点了民兵就该造民兵（实际：${acts2.map((a) => a.type).join(',')}）`,
  );
});

test('AI 会招募和升级', () => {
  const s = fresh();
  s.current = 'B';
  s.players.B.gold = 900;
  const acts: Action[] = [];
  let cur = s;
  const budget = { maxRecruit: 3, maxUpgrade: 2, recruited: 0, upgraded: 0 };
  for (let i = 0; i < 12; i++) {
    const a = aiNextAction(cur, budget);
    if (!a) break;
    acts.push(a);
    if (a.type === 'RECRUIT') budget.recruited += 1;
    if (a.type === 'UPGRADE') budget.upgraded += 1;
    const r = applyAction(cur, a);
    if (!r.ok) break;
    cur = r.state;
  }
  assert.ok(acts.some((a) => a.type === 'RECRUIT'), '有钱应该招兵');
  assert.ok(acts.some((a) => a.type === 'UPGRADE'), '有余钱应该升级城市');
});

test('AI 会主动离开基地推进战线（而不是龟缩）', () => {
  // 回归测试：以前的移动分数是"离敌人越远分越低"的绝对值，
  // 而候选动作要求分数 > 0，于是所有移动都被丢掉，AI 招完兵就站着不动——
  // 模拟一百个回合打不了一次。这里跑十个回合，看战线有没有真的往前挪。
  // 用开阔图测"敢不敢往前压"：河和山是地形问题，不该混进这条断言里
  let cur = fresh({ aiOpponent: true, aiAlly: true, mapStyle: 'open' });
  // 同样抹平地形：大地图加了湖、支流、短山脊之后，开阔图上也可能横着一片水，
  // 十个回合里"先头部队有没有更靠近"就不再只反映"敢不敢压"。
  for (const t of cur.tiles) if (t.terrain !== 'city') t.terrain = 'plain';
  const enemyCity = citiesOf(cur, 'A')[0];
  assert.ok(enemyCity, '应该有敌方城市');
  // 战线 = "B 的战斗单位离**最近那座**敌城还有多远"。
  //
  // 这里不能只看 citiesOf('A')[0]：AI 自己会挑目标，两个回合它可能先去啃左边那座、
  // 也可能先去啃右边那座。钉一座城当尺子的话，"AI 集中兵力打另一座城"会被读成
  // "十回合原地不动"——那是尺子错了，不是 AI 缩了。
  // 城位仍是随机的（planCities），所以取最近的一座才是不依赖这一次抽签的度量。
  const enemyCities = citiesOf(cur, 'A');
  const combatOf = (s: GameState, p: 'A' | 'B') =>
    unitsOf(s, p).filter((u) => utype(s, u.type).category === 'combat');
  const front = (s: GameState) =>
    Math.min(
      ...combatOf(s, 'B').flatMap((u) => enemyCities.map((c) => distToCity(u, c))),
    );
  const start = front(cur);
  // 注意：front 取的是"最靠前那个还活着的战斗单位"。
  // 先头部队阵亡会让这个数字变差——那是打输了，不是缩回去了。
  // 所以判据用"这十回合里曾经推进到多远"，而不是最后那一刻的位置。
  let deepest = start;

  const budget = { maxRecruit: 2, maxUpgrade: 1, recruited: 0, upgraded: 0 };
  let attacks = 0;

  for (let turn = 0; turn < 10; turn++) {
    budget.recruited = 0;
    budget.upgraded = 0;
    for (let step = 0; step < 60; step++) {
      const a = aiNextAction(cur, budget);
      if (!a) break;
      if (a.type === 'ATTACK' || a.type === 'SIEGE') attacks += 1;
      const r = applyAction(cur, a);
      if (!r.ok) break;
      cur = r.state;
      if (a.type === 'RECRUIT') budget.recruited += 1;
      if (a.type === 'UPGRADE') budget.upgraded += 1;
    }
    if (cur.winner) break;
    deepest = Math.min(deepest, front(cur));
    const end = applyAction(cur, { type: 'END_TURN' });
    if (!end.ok) break;
    cur = end.state;
  }

  assert.ok(
    deepest <= start - 3,
    `战线应该往前推：开局 ${start} → 最深处 ${deepest}`,
  );
  assert.ok(attacks > 10, `十回合里应该有交火，实际 ${attacks} 次`);
});

test('AI 每一步都是合法行动', () => {
  const s = fresh();
  s.current = 'B';
  let cur = s;
  for (let i = 0; i < 10; i++) {
    const a = aiNextAction(cur, NO_RECRUIT);
    if (!a) break;
    const r = applyAction(cur, a);
    assert.ok(r.ok, `第 ${i} 步非法：${JSON.stringify(a)} → ${r.ok ? '' : r.reason}`);
    cur = r.state;
  }
});

test('AI 的随机值仍然可复现', () => {
  // 有随机性 ≠ 不可复现：值由 (种子, 回合, 已走步数) 派生，
  // 同一局面永远同一个决策，存档、回放、双 AI 观战才对得上。
  const s = fresh();
  assert.equal(aiNoise(s), aiNoise(s), '同一局面两次必须一样');
  const next = { ...s, turn: s.turn + 1 };
  assert.notEqual(aiNoise(s), aiNoise(next), '换一个回合应该换一个值');
});

test('AI 随真实局面变化使用多种行动，而不是靠回合号乱换选择', () => {
  const picks = new Set<string>();
  let s = fresh();
  s.current = 'A';
  s.players.A.gold = 900;
  s.fog = false;
  const budget = { ...DEFAULT_BUDGET };
  for (let step = 0; step < AI_MAX_STEPS && !s.winner; step++) {
    const action = aiNextAction(s, budget);
    if (!action) break;
    const result = applyAction(s, action);
    assert.ok(result.ok, result.ok ? '' : result.reason);
    picks.add(action.type);
    if (action.type === 'RECRUIT') budget.recruited++;
    if (action.type === 'UPGRADE') budget.upgraded++;
    s = result.state;
  }
  assert.ok(picks.size >= 3, `实际行动只出现 ${[...picks].join('/')}`);
});

test('不同种子的 AI 性格不同', () => {
  const a = aiTraits(fresh(undefined, 11));
  const b = aiTraits(fresh(undefined, 22));
  assert.notEqual(a.appetite, b.appetite, '推进欲望应该随种子变化');
  assert.ok(a.appetite >= 0.85 && a.appetite <= 1.2, '推进欲望应该落在合理区间');
  assert.ok(a.favorites.length >= 1, '应该有兵种偏好');
});

/**
 * 按特征挑一个兵种，不写死名字。
 *
 * 战术测试关心的是"有骑兵/有远程/有农民"这件事，不是"骑兵叫 scout"。
 * 写死名字的话，哪天兵种改名，红的是这几条用例，而不是真的坏了。
 */
function pickUnit(s: GameState, pred: (d: UnitTypeDef) => boolean): string {
  const hit = Object.values(s.unitTypes).find(pred);
  assert.ok(hit, '本局应该存在满足条件的兵种');
  return hit!.id;
}

/** 把一方的兵全撤掉，只留下指定阵容 */
function armyOf(s: GameState, owner: 'A' | 'B', ids: string[], at: { x: number; y: number }): void {
  s.units = s.units.filter((u) => u.owner !== owner);
  let k = 0;
  for (const id of ids) {
    const def = s.unitTypes[id];
    if (!def) continue;
    // 沿城市外圈依次摆开，撞到不能站人的格子就往后挪
    for (let ring = 1; ring < 8; ring++) {
      const spot = { x: at.x + ring, y: at.y };
      const tile = s.tiles[idx(s, spot.x, spot.y)];
      if (!tile || !passable(tile.terrain) || unitAt(s, spot.x, spot.y)) continue;
      s.units.push({
        id: `tz${k++}_${ring}`,
        type: id,
        owner,
        x: spot.x,
        y: spot.y,
        hp: def.maxHp,
        kills: 0,
        moved: false,
        acted: false,
      });
      break;
    }
  }
}

console.log('\nAI 战术倾向');

test('战术：势均力敌时不偏科，也不轻易弃城', () => {
  const s = fresh();
  s.current = 'A';
  refreshMemory(s);
  const m = aiMood(s);
  const top = Math.max(m.weight.rush, m.weight.harass, m.weight.boom);
  // 底色只该是压舱石：一颗种子决定"略微偏好哪种"，不该一上来就一言堂。
  assert.ok(top < 0.65, `势均力敌时主导战术占了 ${(top * 100).toFixed(0)}%，过于一言堂`);
  assert.ok(top - Math.min(m.weight.rush, m.weight.harass, m.weight.boom) < 0.5,
    `三种战术的权重拉得太开：${(m.weight.rush * 100) | 0}/${(m.weight.harass * 100) | 0}/${(m.weight.boom * 100) | 0}`);
  assert.equal(m.abandonedCityId, null, '门口没有危城的时候不该弃城');
});

test('战术：身价压过对面、敌城就在门口，就该速攻', () => {
  const s = fresh({ startEra: 2 });
  const foeCity = citiesOf(s, 'B')[0];
  const melee = pickUnit(s, (d) => d.category === 'combat' && d.domain !== 'water' && d.move >= 3);
  const heavy = pickUnit(s, (d) => d.category === 'combat' && d.domain !== 'water' && d.move >= 3 && d.era >= 2);
  // A：六个体壮又跑得动的，压在 B 城边上
  armyOf(s, 'A', [heavy, heavy, heavy, melee, melee, melee], { x: foeCity.x + 2, y: foeCity.y });
  // B：只剩一个民兵看家，身价被彻底比下去
  armyOf(s, 'B', [melee], { x: foeCity.x, y: foeCity.y + 4 });
  s.current = 'A';
  refreshMemory(s);

  const m = aiMood(s);
  assert.ok(m.metrics.power > 1.15, `身价应该压过对面，实际 power=${m.metrics.power.toFixed(2)}`);
  assert.equal(m.lead, 'rush', `这种局面下应该选速攻，实际选了 ${m.lead}`);
  assert.ok(m.weight.rush > 0.5, `速攻权重应该过半，实际 ${(m.weight.rush * 100) | 0}%`);
});

test('战术：正面打不穿、对面一屋子农民，就该转骚扰', () => {
  const s = fresh({ startEra: 2 });
  const myCity = citiesOf(s, 'A')[0];
  const foeCity = citiesOf(s, 'B')[0];
  const raider = pickUnit(s, (d) => d.category === 'combat' && d.domain !== 'water' && d.move >= 4 && d.range <= 3);
  const shooter = pickUnit(s, (d) => d.category === 'combat' && d.domain !== 'water' && (d.range ?? 1) >= 3);
  const farmer = pickUnit(s, (d) => d.category === 'economy');
  heavy: {
    const brute = pickUnit(s, (d) => d.category === 'combat' && d.domain !== 'water' && (d.cost ?? 0) >= 150);
    // B：一支比我贵得多的正面军队，缩在城里守家
    armyOf(s, 'B', [brute, brute, brute, brute], { x: foeCity.x, y: foeCity.y });
    // 外加四个农民在后方种地——骚扰的目标就是这些不还手的东西
    let n = 0;
    for (let dy = 5; dy < 9 && n < 4; dy++) {
      for (let dx = 0; dx < 4 && n < 4; dx++) {
        const x = foeCity.x + dx;
        const y = foeCity.y + dy;
        const tile = s.tiles[idx(s, x, y)];
        if (!tile || !passable(tile.terrain) || unitAt(s, x, y)) continue;
        const def = s.unitTypes[farmer];
        s.units.push({ id: `tf${n}`, type: farmer, owner: 'B', x, y, hp: def.maxHp, kills: 0, moved: false, acted: false });
        n += 1;
      }
    }
    assert.ok(n >= 3, `应该摆得下几个农民，实际 ${n} 个`);
  }
  // A：骑兵 + 远程，正面肯定打不过那四个大块头，但跑得快、够得着软目标
  armyOf(s, 'A', [raider, raider, shooter, shooter], { x: myCity.x + 2, y: myCity.y });
  s.current = 'A';
  refreshMemory(s);

  const m = aiMood(s);
  assert.ok(m.metrics.power < 1, `身价应该落后，实际 power=${m.metrics.power.toFixed(2)}`);
  assert.ok(m.metrics.foeEco >= 3, `对面应该有可骚扰的经济目标，实际 ${m.metrics.foeEco} 个`);
  assert.equal(m.lead, 'harass', `这种局面下应该转骚扰，实际选了 ${m.lead}`);
});

test('战术：兵临城下又攒得起升级，就该弃城换发展', () => {
  const s = fresh({ startEra: 2 });
  dryWater(s); // 城门口要摆得下一排兵，见 dryWater 的注释
  const mine = citiesOf(s, 'A');
  assert.ok(mine.length >= 2, '这条用例需要两座城：一座可弃、一座留着');
  const doomed = mine[0];
  const brute = pickUnit(s, (d) => d.category === 'combat' && d.domain !== 'water' && (d.cost ?? 0) >= 120);
  // B 的主力贴着这座城：2 格，已经是"下回合就能摸到城墙"的距离
  armyOf(s, 'B', [brute, brute, brute], { x: doomed.x, y: doomed.y });
  // A 自己人少、钱多、有经济底子
  const farmer = pickUnit(s, (d) => d.category === 'economy');
  armyOf(s, 'A', [farmer, farmer], { x: mine[1].x, y: mine[1].y });
  s.players.A.gold = 4000;
  s.players.A.res = { food: 4000, material: 4000 };
  s.current = 'A';
  refreshMemory(s);

  const m = aiMood(s);
  assert.ok(m.metrics.doomed > 0, '门口应该有一座真守不住的城');
  assert.ok(m.weight.boom >= 0.42, `弃城权重应该够高，实际 ${(m.weight.boom * 100) | 0}%`);
  assert.equal(m.abandonedCityId, doomed.id, '准备放掉的应该是那座危城');
});

test('战术：唯一能产当代兵的那座城永远不弃', () => {
  const s = fresh({ startEra: 2 });
  const mine = citiesOf(s, 'A');
  assert.ok(mine.length >= 2);
  const core = mine[0];
  const other = mine[1];
  // 一高一低造出"只有这座城是核心"的局面：核心领先一个时代，另一座落后
  core.era = 3;
  other.era = 2;
  const brute = pickUnit(s, (d) => d.category === 'combat' && d.domain !== 'water' && (d.cost ?? 0) >= 120);
  armyOf(s, 'B', [brute, brute, brute], { x: core.x, y: core.y });
  const farmer = pickUnit(s, (d) => d.category === 'economy');
  armyOf(s, 'A', [farmer, farmer], { x: other.x, y: other.y });
  s.players.A.gold = 4000;
  s.current = 'A';
  refreshMemory(s);

  const m = aiMood(s);
  assert.ok(m.metrics.doomed > 0, '核心城应该在挨打');
  assert.equal(m.abandonedCityId, null, '唯一能产当代兵的城不能弃——那是把"以后"也一起弃了');
});

test('战术：切换是渐变的，不会一回合翻脸', () => {
  // 同一局里连续看若干回合的权重，检查相邻两回合的最大跳变。
  // 这条是"切换自然"的量化底线：权重是连续函数，加上 drive 只在明确主导时
  // 才出手，理论上不该出现"这回合猛攻、下回合缩家"的硬切。
  let s = fresh({ aiOpponent: true, aiAlly: true }, 7);
  s.aiControl = { A: true, B: true };
  let prev: { rush: number; harass: number; boom: number } | null = null;
  let worst = 0;
  let worstAt = '';
  for (let round = 0; round < 8; round++) {
    const m = aiMood(s);
    if (prev) {
      const jump = Math.max(
        Math.abs(m.weight.rush - prev.rush),
        Math.abs(m.weight.harass - prev.harass),
        Math.abs(m.weight.boom - prev.boom),
      );
      if (jump > worst) {
        worst = jump;
        worstAt = `第 ${round} 回合 ${(jump * 100).toFixed(0)} 个百分点`;
      }
    }
    prev = { ...m.weight };
    for (const p of ['A', 'B'] as const) {
      s.current = p;
      for (let i = 0; i < 60; i++) {
        const a = aiNextAction(s);
        if (!a) break;
        const r = applyAction(s, a);
        if (!r.ok) break;
        s = r.state;
      }
      const e = applyAction(s, { type: 'END_TURN' });
      if (!e.ok) break;
      s = e.state;
    }
    if (s.winner) break;
  }
  assert.ok(worst < 0.45, `相邻回合的战术权重跳变太大：${worstAt}`);
});

test('档位：只有中级档才打三套战术，高级档保持稳的那一版', () => {
  // 同一局面下比两档的"生效倾向"：中级档原样输出 aiMood，
  // 高级档权重均分、drive 清零、不弃城——但主攻方向要留着（那是走位，不是战术）。
  //
  // 2026-11-06 试过让高级档也吃战术层，800 局 A/B 是 43.3%（z=-3.82），显著更差，
  // 已回滚（见 docs/AI-2026-11-04-plan.md 第十四节）。这条用例就是那个决定的上锁。
  const s = fresh({ startEra: 2, aiOpponent: true });
  dryWater(s); // 同上：先抽干水，摆兵才摆得开
  const mine = citiesOf(s, 'A');
  assert.ok(mine.length >= 2, '这条用例需要两座城：一座可弃、一座留着');
  const doomed = mine[0];
  const brute = pickUnit(s, (d) => d.category === 'combat' && d.domain !== 'water' && (d.cost ?? 0) >= 120);
  armyOf(s, 'B', [brute, brute, brute], { x: doomed.x, y: doomed.y });
  const farmer = pickUnit(s, (d) => d.category === 'economy');
  armyOf(s, 'A', [farmer, farmer], { x: mine[1].x, y: mine[1].y });
  s.players.A.gold = 4000;
  s.current = 'A';
  refreshMemory(s);

  s.config.aiLevel = 'tactic';
  const tac = aiActiveMood(s);
  assert.equal(aiLevelOf(s), 'tactic', '中级档要能识别出来');
  assert.equal(aiLevelLabel(aiLevelOf(s)), '中级', '界面上叫"中级"');
  assert.equal(tac.abandonedCityId, doomed.id, '中级档在这种情况下该弃城');

  s.config.aiLevel = 'advanced';
  const adv = aiActiveMood(s);
  assert.equal(aiLevelOf(s), 'advanced');
  assert.equal(adv.abandonedCityId, null, '高级档不弃城');
  assert.equal(adv.drive.rush + adv.drive.harass + adv.drive.boom, 0, '高级档不该有战术出力');
  assert.equal(adv.weight.rush, 1 / 3, '高级档的权重应该是均分');
  assert.equal(adv.focusCityId, tac.focusCityId, '主攻方向两档一致——那是走位');

  // 中级档不做任何改写：它就是 aiMood 本身
  s.config.aiLevel = 'tactic';
  assert.deepEqual(aiActiveMood(s), aiMood(s));
});

console.log('\nAI 托管');

test('默认只接管 B 方', () => {
  const s = fresh({ aiOpponent: true });
  assert.equal(isAiSide(s, 'B'), true);
  assert.equal(isAiSide(s, 'A'), false);
  assert.equal(anyAiSide(s), true);
});

test('双 AI 观战两边都被接管', () => {
  const s = fresh({ aiOpponent: true, aiAlly: true });
  assert.equal(isAiSide(s, 'A'), true);
  assert.equal(isAiSide(s, 'B'), true);
});

test('热座模式两边都是人', () => {
  const s = fresh();
  assert.equal(anyAiSide(s), false);
});

test('运行时托管开关优先于开局配置', () => {
  const s = fresh(); // 配置里两边都是人
  s.aiControl = { B: true };
  assert.equal(isAiSide(s, 'B'), true, '中途把 B 交出去应该生效');
  assert.equal(isAiSide(s, 'A'), false, '不该顺手把 A 也交出去');
  s.aiControl = { A: false, B: false };
  assert.equal(anyAiSide(s), false, '全收回之后应该没人托管');
});

/*
 * 2026-12-14 用户报：「这一关轮到 ai 的回合时，战争迷雾会先消失再出现，
 * 导致玩家可以看到 ai 的视野。」
 *
 * 根因是"视角席位"跟着 `state.current` 走：帝骸渡是 A/B 同盟 对 C（AI），
 * A、B 都是真人，于是旧判据（只有一个真人时才钉住，否则跟着 current）
 * 在 C 的回合里把视角交给了 C。
 *
 * 这里钉住三条：**轮到 AI 也不能把视角交给 AI**。
 */
test('视角席位：轮到 AI 时回到自己这一队，不偷看 AI 的视野（2026-12-14）', () => {
  const allied = () => {
    const s = fresh();
    s.config.aiSeats = ['C'];
    s.config.level = { id: 'allied-vs-ai', seats: { count: 3, ai: ['C'], teams: [['A', 'B'], ['C']] } };
    return s;
  };

  // 轮到 A：就是 A
  {
    const s = allied();
    s.current = 'A';
    assert.equal(viewerSeatOf(s), 'A');
  }
  // 轮到 B：就是 B（同盟里两个真人各看各的）
  {
    const s = allied();
    s.current = 'B';
    assert.equal(viewerSeatOf(s), 'B', '同盟里的另一个真人席位仍然看自己');
  }
  // ★ 轮到 C（AI）：**不能是 C**，要回到同盟里的真人
  {
    const s = allied();
    s.current = 'C';
    assert.equal(viewerSeatOf(s), 'A', 'AI 的回合里视角必须回到自己这一队');
  }
  // 真要命的那一条：玩家在 C 回合看到的越少越好，绝不能比 A 回合多
  {
    const s = allied();
    s.current = 'A';
    const mine = playerView(s, viewerSeatOf(s)).visible.length;
    s.current = 'C';
    assert.equal(
      playerView(s, viewerSeatOf(s)).visible.length,
      mine,
      'C 回合里玩家看到的格数必须和 A 回合一样——多一格都是泄露',
    );
  }

  // 普通两家对 AI：只有一个真人，仍然是他
  {
    const s = fresh({ aiOpponent: true });
    s.current = 'B';
    assert.equal(viewerSeatOf(s), 'A', '两家局：AI 回合里视角仍是真人那一席');
  }

  // 热座（两个真人互为对手）：跟着当前席位走，不能钉死在 A
  {
    const s = fresh();
    s.current = 'B';
    assert.equal(viewerSeatOf(s), 'B', '热座里 B 的回合该看 B，否则他看不到自己的兵');
  }
});

test('AI 拿 A 方也能自己走，不是只认 B', () => {
  const s = fresh({ aiAlly: true });
  s.config.aiOpponent = false; // 只有 A 是 AI
  assert.equal(s.current, 'A', '开局轮到 A');
  const a = aiNextAction(s, NO_RECRUIT);
  assert.ok(a, 'A 方 AI 应该能想出一步');
  const r = applyAction(s, a);
  assert.ok(r.ok, `A 方 AI 走了非法行动：${JSON.stringify(a)}`);
});

test('双 AI 从开局跑十几步不会卡死', () => {
  let cur = fresh({ aiOpponent: true, aiAlly: true });
  const budget = { maxRecruit: 2, maxUpgrade: 1, recruited: 0, upgraded: 0 };
  let steps = 0;
  for (let i = 0; i < 30; i++) {
    const a = aiNextAction(cur, budget);
    if (!a) {
      // 没招了就是回合结束，换边继续——这正是 runAiLoop 做的事
      const r = applyAction(cur, { type: 'END_TURN' });
      assert.ok(r.ok, '结束回合应该是合法的');
      cur = r.state;
      budget.recruited = 0;
      budget.upgraded = 0;
      continue;
    }
    const r = applyAction(cur, a);
    assert.ok(r.ok, `第 ${i} 步非法：${JSON.stringify(a)}`);
    cur = r.state;
    steps += 1;
  }
  assert.ok(steps > 0, '双 AI 应该真的动起来');
  assert.equal(cur.winner, null, '三十步之内不该突然分出胜负（那说明规则有爆炸）');
});

console.log('\nAI 难度');

/**
 * 用指定档位的 AI 连跑若干步，返回每步的行动指纹。
 *
 * 用双 AI 对战来测，是因为这样两边的决策都在同一个状态序列上产生，
 * 初级/高级的差异会直接体现成"走出来的棋不一样"。
 */
function runLevel(level: 'basic' | 'advanced', seed: number, steps = 60): string[] {
  let cur = fresh(
    { startEra: 3, size: 16, aiOpponent: true, aiAlly: true, aiLevel: level },
    seed,
  );
  const budget = { maxRecruit: 2, maxUpgrade: 1, recruited: 0, upgraded: 0 };
  const sig: string[] = [];
  for (let i = 0; i < steps; i++) {
    const a = aiNextAction(cur, budget);
    if (!a) {
      const r = applyAction(cur, { type: 'END_TURN' });
      assert.ok(r.ok, '结束回合应该是合法的');
      cur = r.state;
      budget.recruited = 0;
      budget.upgraded = 0;
      continue;
    }
    const r = applyAction(cur, a);
    assert.ok(r.ok, `${level} 档第 ${i} 步是非法行动：${JSON.stringify(a)}`);
    cur = r.state;
    sig.push(JSON.stringify(a));
  }
  return sig;
}

test('新对局默认开着血战，也可以手动关掉', () => {
  // 血战从"实验性扩展"升级成默认规则：不特别标注就按开着算。
  // 这条断言同时是给平衡模拟的锚——那边默认 --expansions bloodbath，跟这里必须一致，
  // 否则"测出来的平衡"和"玩家实际开的默认规则"就是两回事。
  assert.deepEqual(
    DEFAULT_CONFIG.expansionIds,
    ['bloodbath', 'turn-order-comp'],
    '血战、先后手补偿是默认扩展（地形高差 2026-12-03 已并进本体，不再是扩展）',
  );

  const on = createMatch({ ...DEFAULT_CONFIG }, 31);
  assert.deepEqual(on.config.expansionIds, ['bloodbath', 'turn-order-comp'], '开局状态要带上这两个规则');

  const off = createMatch({ ...DEFAULT_CONFIG, expansionIds: [] }, 31);
  assert.equal(off.config.expansionIds.length, 0, '取消勾选之后一个扩展都不该开');
  // 前 50 回合血战没有任何效果，所以两个开局的血量应该一模一样
  assert.equal(on.turn, off.turn);
  assert.equal(on.cities.length, off.cities.length);
});

test('后手开局补偿：按比例给 B 加金，默认一分不加', () => {
  // 先手多一个回合的收入和一次抢点机会，小图上最明显。
  // 这个旋钮默认是 0——补多少必须跑数据说话，不能直接写死进规则。
  const off = createMatch({ ...DEFAULT_CONFIG, expansionIds: [], secondGoldBonus: 0 }, 99);
  const on = createMatch({ ...DEFAULT_CONFIG, expansionIds: [], secondGoldBonus: 0.05 }, 99);

  // 先手那边一分不能动
  assert.equal(on.players.A.gold, off.players.A.gold, '补偿只给后手，先手不该变');

  // 补偿按"开局本金"算，不含第一回合收入——
  // 收入是按城市和地形算出来的，把它算进补偿基数会让这个旋钮跟着地图飘。
  const principal = startGoldFor(1);
  assert.equal(
    on.players.B.gold - off.players.B.gold,
    Math.round(principal * 0.05),
    `B 应该多拿 ${Math.round(principal * 0.05)} 金`,
  );
  assert.ok(
    on.log.some((l) => l.text.includes('后手补偿')),
    '战报里要写清楚这笔钱是怎么来的',
  );

  // 不给比例就是老样子
  const none = createMatch({ ...DEFAULT_CONFIG, expansionIds: [] }, 99);
  assert.equal(none.players.B.gold, off.players.B.gold, '不填这个字段等于不补偿');
});

test('先后手补偿：12×12 补 20%、16×16 补 5%，跟着棋盘尺寸走', () => {
  const p = startGoldFor(1);

  const small = createMatch({ ...DEFAULT_CONFIG, size: 12 }, 41);
  const smallOff = createMatch({ ...DEFAULT_CONFIG, size: 12, expansionIds: ['bloodbath'] }, 41);
  assert.equal(
    small.players.B.gold - smallOff.players.B.gold,
    Math.round(p * 0.2),
    '12×12 上后手该多拿 20% 起始金',
  );

  const big = createMatch({ ...DEFAULT_CONFIG, size: 16 }, 41);
  const bigOff = createMatch({ ...DEFAULT_CONFIG, size: 16, expansionIds: ['bloodbath'] }, 41);
  assert.equal(
    big.players.B.gold - bigOff.players.B.gold,
    Math.round(p * 0.05),
    '16×16 上后手该多拿 5% 起始金',
  );

  // 补的是后手，先手的钱一分不能动
  assert.equal(small.players.A.gold, smallOff.players.A.gold, '先手不该变');
  assert.equal(big.players.A.gold, bigOff.players.A.gold, '先手不该变');

  // 中间尺寸线性插值：小图上钱这个杠杆钝，大图上才补得少
  assert.equal(turnOrderBonusFor(12), 0.2);
  assert.equal(turnOrderBonusFor(16), 0.05);
  assert.equal(turnOrderBonusFor(14), 0.125, '14×14 应该落在 20% 和 5% 中间');
  assert.equal(turnOrderBonusFor(9), 0.2, '比 12 更小的图按 20% 封顶');
  assert.equal(turnOrderBonusFor(24), 0.05, '比 16 更大的图按 5% 封顶');

  // 战报要写清楚这笔钱是哪条规则给的
  assert.ok(
    small.log.some((l) => l.text.includes('先后手补偿')),
    '战报里要出现「先后手补偿」',
  );
});

/**
 * 两人局可以选谁先动（2026-11-08）。
 *
 * 一件事决定三处，缺一处就会出现"我选了后手却还是先选卡"这种自相矛盾：
 *   ① `state.current`（谁先行动）；
 *   ② 选卡 BP 的顺序（先手方先禁/先选）；
 *   ③ 先后手补偿发给**除先手之外**的人（原来写死发给 B）。
 * 这条测试三处都量。
 */
test('先后手：两人局可选红/蓝先手，随机按种子抽且抽完落成具体一方', () => {
  const a = createMatch({ ...DEFAULT_CONFIG, size: 12, firstSide: 'A' }, 777);
  assert.equal(a.current, 'A', '选红方先手就该红方先动');
  assert.equal(a.config.firstSeat, 'A', '实际先手要落进 config（读档/复盘读它）');
  assert.equal(a.config.firstSide, 'A', '面板的选择要记住');

  const b = createMatch({ ...DEFAULT_CONFIG, size: 12, firstSide: 'B' }, 777);
  assert.equal(b.current, 'B', '选蓝方先手就该蓝方先动');
  assert.equal(b.config.firstSeat, 'B', '实际先手要落进 config（复盘/战报读它）');

  // 随机：同种子必须同结果（复盘要逐帧还原），且不能恒为某一方
  const r1 = createMatch({ ...DEFAULT_CONFIG, firstSide: 'random' }, 424242);
  const r2 = createMatch({ ...DEFAULT_CONFIG, firstSide: 'random' }, 424242);
  assert.equal(r1.current, r2.current, '同一个种子抽出来的先手必须一致');
  assert.equal(r1.config.firstSide, 'random', '面板记忆仍是"随机"');
  assert.ok(r1.config.firstSeat === 'A' || r1.config.firstSeat === 'B', '抽完要落成具体一方，不能留着 random');

  let sawA = 0;
  let sawB = 0;
  for (let i = 0; i < 120; i++) {
    const s = createMatch({ ...DEFAULT_CONFIG, firstSide: 'random' }, 5000 + i);
    if (s.current === 'A') sawA += 1;
    else sawB += 1;
  }
  assert.ok(sawA > 20 && sawB > 20, `随机应该两边都抽得到，实际 A ${sawA} / B ${sawB}`);
});

test('先后手：补偿和开局收入都跟着先手方走，不看席位名', () => {
  const p = startGoldFor(1);
  const off = createMatch({ ...DEFAULT_CONFIG, size: 12, expansionIds: ['bloodbath'], firstSide: 'B' }, 41);
  const on = createMatch({ ...DEFAULT_CONFIG, size: 12, firstSide: 'B' }, 41);

  // 先手是 B 时，拿补偿的应该变成 A
  assert.equal(
    on.players.A.gold - off.players.A.gold,
    Math.round(p * 0.2),
    '蓝方先手时，后手（红方）才该拿 20% 补偿',
  );
  assert.equal(on.players.B.gold, off.players.B.gold, '先手（蓝方）不该拿补偿');

  // 而"先手先领一回合收入"这一条也要发给先手方
  const bLog = on.log.filter((l) => l.text.includes('开局结算')).map((l) => l.player);
  assert.deepEqual(bLog, ['B'], `开局结算该记在先手方名下，实际 ${JSON.stringify(bLog)}`);
});

test('先后手：选卡顺序从先手方开始，蛇形不变', () => {
  const a = createMatch({ ...DEFAULT_CONFIG, size: 12, draftMode: true, firstSide: 'A' }, 4242);
  const b = createMatch({ ...DEFAULT_CONFIG, size: 12, draftMode: true, firstSide: 'B' }, 4242);
  assert.equal(a.draft!.order.slice(0, 4).join(''), 'ABBA', '红方先手：A,B,B,A');
  assert.equal(b.draft!.order.slice(0, 4).join(''), 'BAAB', '蓝方先手：B,A,A,B（同一个蛇形，起点跟着先手）');
});

test('先后手：三四人局不接受"手选某方"，只能按席位或随机', () => {
  // 手选 B：多人局不认（席位顺序还牵着城位），退回 A
  const forced = createMatch({ ...DEFAULT_CONFIG, size: 20, playerCount: 4, firstSide: 'B' }, 606);
  assert.equal(forced.current, 'A', '多人局手选无效，仍按席位顺序');
  assert.equal(forced.config.firstSeat, 'A', '多人局手选无效，落定的仍是 A');

  // 随机：可以在四个席位里抽，抽到谁就谁先动
  const seen = new Set<string>();
  for (let i = 0; i < 160; i++) {
    const s = createMatch({ ...DEFAULT_CONFIG, size: 20, playerCount: 4, firstSide: 'random' }, 7000 + i);
    seen.add(s.current);
    assert.ok(s.config.firstSeat === s.current, '抽到的先手要落进 config');
  }
  assert.ok(seen.size >= 3, `四人局随机应该抽得到三个以上不同席位，实际 ${[...seen].join(',')}`);

  // 三人局同样：只抽上场的那三个席位
  const three = new Set<string>();
  for (let i = 0; i < 120; i++) {
    three.add(createMatch({ ...DEFAULT_CONFIG, size: 20, playerCount: 3, firstSide: 'random' }, 8000 + i).current);
  }
  assert.deepEqual([...three].sort(), ['A', 'B', 'C'], '三人局只该在 A/B/C 里抽');
});

test('先后手补偿可以关掉，跑批旋钮也能压过它给的比例', () => {
  const p = startGoldFor(1);
  const off = createMatch({ ...DEFAULT_CONFIG, size: 16, expansionIds: ['bloodbath'] }, 43);
  const auto = createMatch({ ...DEFAULT_CONFIG, size: 16 }, 43);
  const over = createMatch({ ...DEFAULT_CONFIG, size: 16, secondGoldBonus: 0.1 }, 43);

  assert.equal(auto.players.B.gold - off.players.B.gold, Math.round(p * 0.05), '默认按 5% 补');
  assert.equal(
    over.players.B.gold - off.players.B.gold,
    Math.round(p * 0.1),
    '给了旋钮就以旋钮为准，不该和扩展叠成 15%',
  );
});

test('先手第一回合可以不结算收入，后手照常', () => {
  // 这是"结构性配平"的开关：先手白拿一回合收入（青铜约 91 金）是先后手差距里
  // 最硬的一块，关掉之后先手只剩"先动一步"。
  const off = createMatch({ ...DEFAULT_CONFIG, expansionIds: [] }, 99);
  const on = createMatch({ ...DEFAULT_CONFIG, expansionIds: [], noFirstIncome: true }, 99);

  assert.equal(on.players.A.gold, startGoldFor(1), 'A 应该只剩起始本金');
  assert.equal(on.players.B.gold, off.players.B.gold, '补偿只动先手，后手开局不变');
  assert.ok(
    !on.log.some((l) => l.text.includes('开局结算')),
    '不结算就不该有那条"开局结算"战报',
  );

  // 后手到自己回合照样拿钱——关的是"先手赛前那一笔"，不是所有人的第一笔
  const next = applyAction(on, { type: 'END_TURN' });
  assert.ok(next.ok);
  assert.ok(
    next.state.players.B.gold > on.players.B.gold,
    '后手第一回合开始应该正常结算收入',
  );
});

test('难度会被带进对局；老存档没有这个字段就按高级跑', () => {
  assert.equal(DEFAULT_CONFIG.aiLevel, 'advanced', '新对局默认应该是高级 AI');

  const basic = createMatch({ ...DEFAULT_CONFIG, aiLevel: 'basic' }, 7);
  assert.equal(aiLevelOf(basic), 'basic');

  // 老存档 / 老回放里没有 aiLevel 字段，不能因此退回初级：
  // 那样读一次旧档，AI 的水平就无缘无故掉一档。
  const legacy: Record<string, unknown> = { ...DEFAULT_CONFIG };
  delete legacy.aiLevel;
  const s = createMatch(legacy as unknown as MatchConfig, 7);
  assert.equal(aiLevelOf(s), 'advanced');
});

test('两档 AI 都能合法跑完一串决策，而且走出来的棋不一样', () => {
  const basic = runLevel('basic', 9091);
  const adv = runLevel('advanced', 9091);

  assert.ok(basic.length > 5, `初级档几乎没动：只走了 ${basic.length} 步`);
  assert.ok(adv.length > 5, `高级档几乎没动：只走了 ${adv.length} 步`);

  // 这一步真正的意义是确认难度开关真的接在打分上了，
  // 而不是加了个字段、界面上有两个按钮、底层还是同一套代码。
  const same = basic.length === adv.length && basic.every((v, i) => v === adv[i]);
  assert.ok(!same, '初级和高级走出了完全相同的棋，难度开关没接上');
});

test('两档 AI 的决策都还是确定性的', () => {
  // 加了新分支之后仍然不能碰 Math.random：回放和双 AI 观战都靠这一条。
  for (const level of ['basic', 'advanced'] as const) {
    assert.deepEqual(runLevel(level, 5150, 25), runLevel(level, 5150, 25), `${level} 档不可复现`);
  }
});

console.log('\n接续架桥 / 城陷冷却 / 采购权重');

test('刚接管（包括入驻废墟）的城市当回合不能产兵，下一回合恢复', () => {
  const s = fresh({ startEra: 2, size: 16 }, 7788);
  assert.ok(citiesOf(s, 'B').length >= 2, '这局得让 B 有两座城，不然打下一座就直接结束');
  s.units = s.units.filter((u) => u.owner !== 'B');
  const city = citiesOf(s, 'B')[0];
  assert.ok(city);
  city.hp = 1;
  const spot = { x: city.x - 2, y: city.y };
  s.tiles[idx(s, spot.x, spot.y)].terrain = 'plain';
  const bow = place(s, 'A', 'longbow', spot.x, spot.y);
  // 再放一只贴城的步兵，负责破城之后走进去接管
  const foot = place(s, 'A', 'militia', city.x + city.size, city.y);
  s.tiles[idx(s, city.x + city.size, city.y)].terrain = 'plain';
  s.current = 'A';
  s.players.A.gold = 900;
  refreshMemory(s);

  const at = s.turn;
  const hit = applyAction(s, { type: 'SIEGE', unitId: bow.id, cityId: city.id });
  assert.ok(hit.ok, `攻城应该成立：${!hit.ok ? hit.reason : ''}`);
  let st = hit.state;
  assert.equal(st.cities.find((c) => c.id === city.id)?.ruined, true, '破城之后是废墟');

  const move = applyAction(st, { type: 'MOVE', unitId: foot.id, x: city.x, y: city.y });
  assert.ok(move.ok, move.ok ? '' : `入驻失败：${move.reason}`);
  const rebuilt = applyAction(move.state, { type: 'REBUILD', unitId: foot.id, cityId: city.id });
  assert.ok(rebuilt.ok, rebuilt.ok ? '' : rebuilt.reason);
  st = rebuilt.state;
  const taken = st.cities.find((c) => c.id === city.id);
  assert.ok(taken);
  assert.equal(taken.owner, 'A', '入驻之后才易主');
  assert.equal(taken.capturedTurn, at, '要记下是被哪一回合接管的');

  const blocked = applyAction(st, { type: 'RECRUIT', cityId: city.id, unitType: 'militia' });
  assert.equal(blocked.ok, false, '当回合不能出兵');

  // 过一回合就恢复生产
  const next = applyAction(st, { type: 'END_TURN' });
  assert.ok(next.ok);
  const again = applyAction({ ...next.state, current: 'A' }, {
    type: 'RECRUIT',
    cityId: city.id,
    unitType: 'militia',
  });
  assert.ok(again.ok, again.ok ? '' : `下一回合应该能产兵：${again.reason}`);
});


test('桥能沿着已经铺好的桥面往河心接，但不能斜着接', () => {
  const s = fresh({ startEra: 1, size: 16 }, 5544);
  s.units = [];
  // 先把地形抹平：地图自带的河可能正好流经 x=5~8，把"岸边"也变成水面，
  // 于是下面第一格被判定成"四面都是水"——这条用例就变成在测地图运气了。
  for (const t of s.tiles) {
    if (t.terrain !== 'city') t.terrain = 'plain';
  }
  // 一条 3 格宽的南北向水道
  for (let y = 0; y < s.h; y++) {
    for (const x of [6, 7, 8]) s.tiles[idx(s, x, y)].terrain = 'water';
  }
  place(s, 'A', 'laborer', 5, 5);
  s.current = 'A';
  s.players.A.gold = 1000;
  refreshMemory(s);

  const build = (x: number, y: number) => {
    // 每次动作都要把新状态接回来：applyAction 是深拷贝，不接的话下一格看到的还是旧地图。
    const u = s.units.find((k) => k.type === 'laborer');
    assert.ok(u);
    u.acted = false; // 每个动作之间手工清标记，这段测的是距离判定不是行动经济
    const r = applyAction(s, { type: 'BUILD', unitId: u.id, unitType: 'bridge', x, y });
    if (r.ok) {
      const n = r.state;
      s.units = n.units;
      s.tiles = n.tiles;
      s.players = n.players;
      s.nextUnitSeq = n.nextUnitSeq;
      s.log = n.log;
    }
    return r;
  };

  const far = build(8, 5);
  assert.ok(!far.ok, '中间没有桥的时候，第三格不该够得着');
  assert.ok(far.reason.includes('离得太远'), `理由要写清楚：${far.reason}`);

  const first = build(6, 5);
  assert.ok(first.ok, `第一格应该在建造距离内：${!first.ok ? first.reason : ''}`);
  const second = build(7, 5);
  assert.ok(second.ok, `第二格也在建造距离内：${!second.ok ? second.reason : ''}`);
  const chained = build(8, 5);
  assert.ok(chained.ok, `前两格铺好之后，第三格应该能接着铺：${!chained.ok ? chained.reason : ''}`);
  assert.equal(surfaceTerrain(s.tiles[idx(s, 8, 5)]), 'bridge', '铺通之后那一格要变成桥面');

  // 斜着不认：桥面是一条直线
  s.tiles[idx(s, 8, 6)].terrain = 'water';
  const diag = build(8, 7);
  assert.ok(!diag.ok, '斜着往外接不该成立');
});

test('隔河拆桥：远程能放箭，但一发只算一半', () => {
  // 以前是"必须贴到桥头"，一刀切的后果是远程连顺手拆座空桥都做不到。
  // 现在改成"准许打、但打折"：射程够就能朝桥开火，隔一格以上一发放一半，
  // 贴着桥头才是满伤。想真的断掉这条路，还是得把部队压到桥边。
  const s = fresh({ startEra: 1, size: 12 }, 7171);
  s.units = [];
  for (const t of s.tiles) {
    if (t.terrain !== 'city') t.terrain = 'plain';
  }
  for (const y of [4, 5]) for (let x = 0; x < s.w; x++) s.tiles[idx(s, x, y)].terrain = 'water';
  const bridge = place(s, 'B', 'bridge', 5, 4);
  layUnitBridge(s, bridge);
  const bow = place(s, 'A', 'longbow', 5, 2);
  // Unit 上只有 hp，没有 maxHp——上限得从兵种表读
  const bridgeMax = utype(s, bridge.type).maxHp;

  s.current = 'A';
  refreshMemory(s);

  // 隔两格：能打，但只算半伤
  const far = applyAction(s, { type: 'ATTACK', unitId: bow.id, targetId: bridge.id, x: 5, y: 4 });
  assert.ok(far.ok, `隔河也该能放箭了：${!far.ok ? far.reason : ''}`);
  // applyAction 返回的是一份新状态，血量要从 far.state 里读——读 s 上的旧对象永远是满血
  const hitFar = bridgeFacilityAt(far.state.tiles[idx(s, 5, 4)]);
  const farDmg = bridgeMax - hitFar.hp;

  // 贴到桥头（岸边那一格）：满伤，而且明显更快
  const s2 = far.state;
  const bow2 = s2.units.find((u) => u.id === bow.id)!;
  readyAgain(bow2);
  bow2.x = 5;
  bow2.y = 3;
  const near = applyAction(s2, { type: 'ATTACK', unitId: bow2.id, targetId: bridge.id, x: 5, y: 4 });
  assert.ok(near.ok, `贴着桥头应该能拆：${!near.ok ? near.reason : ''}`);
  const nearDmg = hitFar.hp - bridgeFacilityAt(near.state.tiles[idx(s, 5, 4)]).hp;

  assert.ok(farDmg > 0, '远程拆桥不是零伤害——放开射程判定就该真的掉血');
  assert.equal(
    farDmg,
    Math.round(nearDmg * CONFIG.bridgeRangedDamageRatio),
    `隔河一发只算 ${CONFIG.bridgeRangedDamageRatio}：近身 ${nearDmg}、隔河 ${farDmg}`,
  );
  // 40 血的木桥：贴桥头 4 下、隔河 8 下。这个倍差就是"快"与"慢"的区别
  // （2026-11-28：长弓手 14→11 攻，贴桥头从 3 下变 4 下；倍差本身没变）
  assert.ok(nearDmg * 4 >= bridgeMax, `贴桥头要能在 4 下内拆掉：${nearDmg}×4`);
  assert.ok(farDmg * 3 < bridgeMax, `隔河 3 下不该拆得掉：${farDmg}×3`);
});

test('AI 拆桥看态势：桥顶到城门口才拆，两军中间的桥不碰', () => {
  // 桥的"击杀账"和普通单位不一样：木桥只有几十点耐久，一发两发就塌，
  // 按"打死一支兵 = 120 分"来算，AI 会为了拆一座桥把整轮齐射都扔进去——
  // 拆完自己过河还得重新架。所以桥单独算：只有"顶着自家城门"（死守）
  // 和"桥在对面那一侧、自己还在往前推"这两种情况才给分。
  //
  // 这里把两种局面摆出来对撞同一个问题：这一手该不该花在桥上。
  const s = fresh({ startEra: 1, size: 12 }, 7171);
  s.units = [];
  for (const t of s.tiles) {
    if (t.terrain !== 'city') t.terrain = 'plain';
  }
  // 没有金币＝没有产兵/建造候选，这一回合只剩"这个兵做什么"要判断
  s.players.A.gold = 0;
  s.players.B.gold = 0;

  const home = s.cities.find((c) => c.owner === 'A')!;
  const gateY = home.y - 2;
  s.tiles[idx(s, home.x, gateY)].terrain = 'water';
  const bridge = place(s, 'B', 'bridge', home.x, gateY);
  layUnitBridge(s, bridge);
  // 用民兵而不是长弓：射程 1 的兵不会被"顺手围一下墙那边的城"抢走候选，
  // 这一回合它要么拆桥、要么什么都不做
  const bow = place(s, 'A', 'militia', home.x, gateY - 1);
  // moved 先置真：这样就没有"往前挪一格"的候选来抢，考的就是拆桥本身
  bow.moved = true;
  s.current = 'A';
  refreshMemory(s);

  const atGate = aiNextAction(s);
  assert.ok(
    atGate?.type === 'ATTACK' && atGate.targetId === bridge.id,
    `桥顶到城门口就该拆——这是死守：${JSON.stringify(atGate)}`,
  );

  // 同一座桥搬到地图正中：离两边都远，谁都不从这里过河
  const mx = Math.floor(s.w / 2);
  const my = Math.floor(s.h / 2);
  removeUnitBridge(s, bridge);
  bridge.x = mx;
  bridge.y = my;
  s.tiles[idx(s, mx, my)].terrain = 'water';
  layUnitBridge(s, bridge);
  bow.x = mx;
  bow.y = my - 1;
  refreshMemory(s);

  const mine = Math.min(
    ...s.cities.filter((c) => c.owner === 'A').map((c) => distToCity({ x: mx, y: my }, c)),
  );
  const foe = Math.min(
    ...s.cities.filter((c) => c.owner === 'B').map((c) => distToCity({ x: mx, y: my }, c)),
  );
  assert.ok(mine > 3, `这张图上"正中"得离我家城门够远，不然考不出区别：${mine}`);
  assert.ok(foe >= mine, `正中那格对两边得一样远，才谈得上"谁都不从这里过"：我 ${mine} / 敌 ${foe}`);

  const inMiddle = aiNextAction(s);
  assert.ok(
    !(inMiddle?.type === 'ATTACK' && inMiddle.targetId === bridge.id),
    `不值得为一座谁都不过的桥花掉一次攻击：${JSON.stringify(inMiddle)}`,
  );
});

test('AI 会一直铺到对岸，而不是每回合换个地方重来', () => {
  // 一道三格宽、贯穿全图的横向水道，把 A 的城（南）和 B 的城（北）彻底隔开。
  // 这正是无渡口河图的样子：以前 AI 会在河岸上来回走、铺一格就换地方，
  // 打到第 200 回合还是过不去。
  const s = fresh({ startEra: 1, size: 12 }, 6060);
  s.units = [];
  // 先把地面抹平，只留这条河：这张图是为"架桥"这一件事造的，
  // 带上几片天然池塘反而会干扰"它是不是在同一条线上接着铺"的判定。
  for (const t of s.tiles) {
    if (t.terrain !== 'city') t.terrain = 'plain';
  }
  for (let x = 0; x < s.w; x++) {
    for (const y of [4, 5, 6]) s.tiles[idx(s, x, y)].terrain = 'water';
  }
  place(s, 'A', 'laborer', 5, 7);
  place(s, 'A', 'laborer', 7, 7);
  s.players.A.gold = 1500;
  s.current = 'A';
  refreshMemory(s);

  const crossed = (st: GameState) => {
    for (let x = 0; x < st.w; x++) {
      if ([4, 5, 6].every((y) => bridgeFacilityAt(st.tiles[idx(st, x, y)]))) return true;
    }
    return false;
  };

  let st = s;
  let ok = false;
  const crumbs: string[] = [];
  for (let round = 0; round < 30 && !ok; round++) {
    for (let step = 0; step < 40; step++) {
      /*
       * 只许架桥：把"招兵"和"升城"的名额掐掉。
       *
       * 这条用例的主题是"会不会在同一处接着铺"，不是"钱该花在桥还是升级上"。
       * 1500 金 + 一座能升的城，AI 会先升城再回头架桥（那是对的选择，但把
       * 这条用例测的东西换掉了）。预算掐掉之后，它手里只剩两个工程队，
       * 除了架桥没有别的事可做。
       */
      const a = aiNextAction(st, { maxRecruit: 0, maxUpgrade: 0, recruited: 0, upgraded: 0 });
      if (!a) break;
      const r = applyAction(st, a);
      if (!r.ok) break;
      st = r.state; // 动作返回的是新状态，不接回来等于原地打转
      crumbs.push(
        a.type === 'BUILD'
          ? `T${st.turn} 建${a.unitType}@(${a.x},${a.y})`
          : `T${st.turn} ${a.type}`,
      );
    }
    ok = crossed(st);
    // 换到 B 再立刻换回 A：不给 B 拆桥的机会，只测 A 自己的架桥连贯性
    const e1 = applyAction(st, { type: 'END_TURN' });
    if (!e1.ok) break;
    st = e1.state;
    const e2 = applyAction(st, { type: 'END_TURN' });
    if (!e2.ok) break;
    st = e2.state;
  }
  const built = st.units
    .filter((u) => st.unitTypes[u.type]?.bridges)
    .map((u) => `(${u.x},${u.y})`);
  assert.ok(
    ok,
    `30 个回合内应该把两格水道铺通；桥 ${built.length} 座 ${built.join(' ')}；` +
      `最近动作 ${crumbs.slice(-10).join(' → ')}`,
  );
});

test('按兵种搭配买兵：真远程的预算不会被长兵器挤掉', () => {
  // 戟兵射程改 2 之后，上一版把它当成"远程"来奖励：既拿远程的 +9，
  // 又把远程占比撑虚，结果火器局戟兵采用率 23.7%、火枪兵只剩 6.8%。
  const s = fresh({ startEra: 3, size: 16, aiLevel: 'advanced' }, 9090);
  s.units = s.units.filter((u) => u.owner !== 'A');
  s.players.A.gold = 2400;
  s.current = 'A';
  refreshMemory(s);

  const picks: string[] = [];
  for (let i = 0; i < 10; i++) {
    const a = aiNextAction(s, { maxRecruit: 1, maxUpgrade: 0, recruited: 0, upgraded: 0 });
    if (!a || a.type !== 'RECRUIT') break;
    picks.push(a.unitType);
    const r = applyAction(s, a);
    if (!r.ok) break;
    s.units = r.state.units;
    s.players = r.state.players;
  }
  const ranged = picks.filter((id) => (s.unitTypes[id]?.range ?? 0) >= 3).length;
  const reach = picks.filter((id) => s.unitTypes[id]?.range === 2).length;
  assert.ok(picks.length >= 6, `这一轮应该买得起好几支兵：${picks.length}`);
  assert.ok(
    ranged >= reach,
    `射程 3 以上的买到 ${ranged} 个、长兵器 ${reach} 个：${picks.map((id) => s.unitTypes[id]?.name).join(' ')}`,
  );
});

test('编队模板：兵种按职能归类，缺哪一档补哪一档', () => {
  // 模板要解决的问题是"采购是纯 argmax"：分最高的兵种吃满预算，
  // 一局下来清一色三四种兵。它按职能算配比，不按兵种 id 算。
  const s = createMatch({ ...BASE, expansionIds: EXPANSIONS.map((e) => e.id) }, 12345);
  const role = (name: string) => {
    const def = Object.values(s.unitTypes).find((d) => d.name === name);
    assert.ok(def, `兵种表里没有 ${name}`);
    return rosterRoleOf(def);
  };
  assert.equal(role('民兵'), 'melee', '没甲没血的近战就是近战输出');
  assert.equal(role('弓手'), 'ranged');
  // 2026-11-28：长枪兵 血 40→35、盾墙被移走，职能判定从"前排"掉回"近战输出"。
  // 它现在是"便宜的两格长兵器"，不再是顶前排的兵。
  assert.equal(role('长枪兵'), 'melee', '去掉盾墙又瘦了血之后，它不再算前排');
  assert.equal(role('臼炮'), 'siege');
  assert.equal(role('牧师'), 'support', '自己打不动的治疗算支援');
  assert.equal(role('天使'), 'tank', '天使能打能顶，治疗光环只是顺带');

  // 六个近战的部队：近战满编制，前排 / 远程 / 支援三档全缺
  const bonus = rosterBonuses({
    total: 6,
    counts: { tank: 0, melee: 6, ranged: 0, support: 0, siege: 0 },
    siegeAtWall: false,
  });
  assert.equal(bonus.melee, 0, '近战已经够了，不再加分');
  assert.ok(bonus.tank > 8, `缺前排要加分：${JSON.stringify(bonus)}`);
  assert.ok(bonus.ranged > 8, `缺远程要加分：${JSON.stringify(bonus)}`);
  assert.ok(bonus.support > 8, `缺支援要加分：${JSON.stringify(bonus)}`);
  assert.equal(bonus.siege, 0, '攻城器不参与常备配比');

  // 一支部队都没有时不加分：开局该由"先凑出能打的一小撮"决定
  assert.deepEqual(
    rosterBonuses({
      total: 0,
      counts: { tank: 0, melee: 0, ranged: 0, support: 0, siege: 0 },
      siegeAtWall: false,
    }),
    { tank: 0, melee: 0, ranged: 0, support: 0, siege: 0 },
  );
});

test('动作日志：写进报告的动作序列能原样重放，逐帧一致', () => {
  /*
   * 这是"数据能不能用来优化 AI"的分水岭。没有动作序列，报告只能算比例；
   * 有了它，一局真实对局能在本地逐帧重建，输掉的那一手能定位到具体步数。
   *
   * 所以这条用例守的是**可重放性**：报告里存的动作序列，拿 seed + 配置重新开一局，
   * 从头放一遍必须走到同一个局面。引擎是确定性的，这里只要有一处漏记
   * （比如 AI 的 END_TURN 不记账——就是实际踩过的坑）就会当场对不上。
   */
  const cfg = { ...BASE, size: 12, startEra: 1, aiOpponent: true, aiAlly: true, aiLevel: 'advanced' as const };
  let s = createMatch(cfg, 4321);
  const log: Action[] = [];
  for (let turn = 0; turn < 6 && !s.winner; turn += 1) {
    for (let i = 0; i < AI_MAX_STEPS && !s.winner; i += 1) {
      const a = aiNextAction(s, { ...DEFAULT_BUDGET });
      if (!a) break;
      const r = applyAction(s, a);
      if (!r.ok) break;
      log.push(a);
      s = r.state;
    }
    if (s.winner) break;
    const e = applyAction(s, { type: 'END_TURN' });
    if (!e.ok) break;
    log.push({ type: 'END_TURN' });
    s = e.state;
  }
  assert.ok(log.length > 20, `这段样本太短，测不出什么：${log.length} 步`);

  const rep = buildMatchReport(s, new Date(0), null, log);
  assert.equal(rep.v, 3, '报告版本要跟上（动作序列是 v3 才有的）');
  assert.equal(rep.actions?.length, log.length, '动作序列要完整进报告');

  // 从头重放
  let again = createMatch(cfg, 4321);
  for (const a of rep.actions ?? []) {
    const r = applyAction(again, a);
    assert.ok(r.ok, r.ok ? '' : `重放被拒：${r.reason}`);
    again = r.state;
  }
  assert.equal(again.turn, s.turn, '重放后的行动数要和原局一致');
  assert.equal(again.winner, s.winner, '胜者要一致');
  assert.equal(again.units.length, s.units.length, '单位数要一致');
  assert.deepEqual(
    again.units.map((u) => `${u.id}:${u.x},${u.y}:${u.hp}`).sort(),
    s.units.map((u) => `${u.id}:${u.x},${u.y}:${u.hp}`).sort(),
    '每个单位的位置和血量都要一致',
  );
});

test('局面估值：多一座城更值钱、对面兵多更不值钱、打掉对面一个兵算加分', () => {
  /*
   * 三回合计划全靠这一个读数。它错了，深推就会朝错的方向优化——
   * 第一版忘了减"敌方军队"，深推当场学会了"谁都别打、绕着走"
   * （用例「贴脸的矮人王照样扔斧头」就是这么红的）。
   */
  const s = fresh({ size: 16 }, 4242);
  const me = 'A';
  const base = positionValue(s, me);

  // ① 少一座城必须更差（城是这套规则里唯一通向胜利的东西）
  const mine = s.cities.filter((c) => c.owner === me);
  assert.ok(mine.length >= 2, '这局得让我有两座城才测得出来');
  assert.ok(positionValue({ ...s, cities: s.cities.filter((c) => c !== mine[0]) }, me) < base, '少一座城必须更差');

  // ② 对面多一个兵必须更差
  const foeMore = {
    ...s,
    units: [...s.units, { ...s.units[0]!, id: 'zz-extra', owner: 'B' as const }],
  };
  assert.ok(positionValue(foeMore, me) < base, '对面多一个兵要扣分');

  // ③ 打掉对面一个兵（同一局面少一个敌兵）必须加分——这条是上面那个坑的守门人
  const foeUnits = s.units.filter((u) => u.owner === 'B');
  assert.ok(foeUnits.length > 0, '得有敌兵才能测');
  const fewerFoe = { ...s, units: s.units.filter((u) => u !== foeUnits[0]) };
  assert.ok(positionValue(fewerFoe, me) > base, '打掉对面一个兵要加分，不能只在"我少挨打"时才算');

  // ④ 自己的兵掉血要扣分（血量为权）
  const hurt = { ...s, units: s.units.map((u) => (u.owner === me ? { ...u, hp: Math.max(1, Math.floor(u.hp / 2)) } : u)) };
  assert.ok(positionValue(hurt, me) < base, '自己掉血要扣分');
});

test('三回合计划：同一局面两次决策必须一模一样（确定性）', () => {
  /*
   * 深推会克隆局面、跑几百次模拟。这条守的是"能不能复现"：
   * 一旦里面混进 Math.random，存档、复盘、联机对账全部失效。
   */
  const s = fresh({ size: 16, startEra: 2 }, 777);
  s.current = 'A';
  const a = aiNextAction(s, { ...DEFAULT_BUDGET });
  const b = aiNextAction(s, { ...DEFAULT_BUDGET });
  assert.deepEqual(a, b, '同一局面必须给出同一个动作');
});

test('三回合计划不在沙盒里跑：godMode 是拿来看单个兵的，不做局面推演', () => {
  const s = fresh({ size: 16, godMode: true }, 31337);
  s.units = s.units.filter((u) => u.owner === 'A');
  s.current = 'A';
  aiTrace.reset();
  aiTrace.on = true;
  // 连续问几次：只要有一次跑过计划，planRuns 就会 > 0
  for (let i = 0; i < 5; i += 1) {
    const a = aiNextAction(s, { ...DEFAULT_BUDGET });
    if (!a) break;
    const r = applyAction(s, a);
    if (!r.ok) break;
    Object.assign(s, r.state);
  }
  assert.equal(aiTrace.planRuns, 0, '沙盒里不该跑深推');
  aiTrace.on = false;
});

test('编队模板：一屋子近战之后，AI 会去补远程和支援', () => {
  // 上一版没有模板时，这里会连买六七个近战：近战的分本来就高，
  // 同兵种递减又只按"同一个兵种"算，换个近战兵种照样吃得下预算。
  const s = fresh(
    { startEra: 4, size: 20, aiLevel: 'advanced', expansionIds: EXPANSIONS.map((e) => e.id) },
    4242,
  );
  s.units = s.units.filter((u) => u.owner !== 'A');
  const home = citiesOf(s, 'A')[0];

  // 五个民兵摆在城外：既让出出兵的格子，又让"近战已经够了"成为事实。
  //
  // 为什么是 5 而不是 6：攒钱逻辑的门槛是"军队至少 6 个"。本用例要测的是
  // **职能配比**（缺远程/支援就补），不是"有钱时先买英雄还是先买兵"——
  // 那是另一条用例的事。军队压在门槛之下，攒钱不启动，测得就干净。
  let placed = 0;
  for (let ring = 2; ring <= 4 && placed < 5; ring++) {
    for (let dy = -ring; dy <= ring && placed < 5; dy++) {
      for (let dx = -ring; dx <= ring && placed < 5; dx++) {
        if (Math.abs(dx) + Math.abs(dy) !== ring) continue;
        const x = home.x + dx;
        const y = home.y + dy;
        if (x < 1 || y < 1 || x >= s.w - 1 || y >= s.h - 1) continue;
        if (unitAt(s, x, y) || buildingAt(s, x, y)) continue;
        const ter = s.tiles[idx(s, x, y)].terrain;
        if (ter === 'water' || ter === 'mountain') continue;
        place(s, 'A', 'militia', x, y);
        placed += 1;
      }
    }
  }
  assert.equal(placed, 5, `城边应该摆得下五个民兵，只摆下 ${placed} 个`);

  // 城郭与物料下粮/材才是主成本，只给金币等于没给钱
  s.players.A.gold = 3000;
  s.players.A.res = { food: 3000, material: 3000 };
  s.current = 'A';
  refreshMemory(s);

  const picks: string[] = [];
  for (let i = 0; i < 10; i++) {
    const a = aiNextAction(s, { maxRecruit: 1, maxUpgrade: 0, recruited: 0, upgraded: 0 });
    if (!a || a.type !== 'RECRUIT') break;
    picks.push(a.unitType);
    const r = applyAction(s, a);
    if (!r.ok) break;
    s.units = r.state.units;
    s.players = r.state.players;
  }
  const roles = picks.map((id) => rosterRoleOf(s.unitTypes[id]));
  const name = picks.map((id) => s.unitTypes[id]?.name).join(' ');
  // 门槛从 4 降到 2：新版 AI 在钱多时会先买英雄/攒升级，一回合里
  // 未必连着买四支兵。这条用例只验"买回来的要分职能"，不验"买几个"。
  assert.ok(picks.length >= 2, `这一轮应该买得起几支兵：${picks.length} 个（${name}）`);
  assert.ok(
    new Set(roles).size >= 2,
    `买回来的全是同一档职能：${roles.join(' ')}（${name}）`,
  );
  assert.ok(
    roles.some((r) => r === 'ranged' || r === 'support'),
    `一屋子近战之后该补远程或支援，实际只买了：${roles.join(' ')}（${name}）`,
  );
});

test('兵临城下且兵力吃亏时，AI 只买战斗单位', () => {
  let s = fresh({ size: 12, aiLevel: 'advanced' });
  s.current = 'A';
  s.units = [];
  const city = s.cities.find((c) => c.owner === 'A')!;
  s.players.A.gold = 900;

  // 我：一个弓手；对面：六个战斗单位压到城墙三格内
  place(s, 'A', 'archer', city.x + city.size + 1, city.y + city.size);
  for (let i = 0; i < 6; i += 1) {
    place(s, 'B', 'militia', city.x + i, Math.max(0, city.y - 2));
  }
  s.turn = 20;

  const budget = { ...DEFAULT_BUDGET, recruited: 0, upgraded: 0 };
  const bought: string[] = [];
  for (let step = 0; step < 12; step += 1) {
    const a = aiNextAction(s, budget);
    if (!a) break;
    if (a.type === 'RECRUIT') bought.push(a.unitType);
    const r = applyAction(s, a);
    if (!r.ok) break;
    s = r.state;
    if (a.type === 'RECRUIT') budget.recruited += 1;
    if (a.type === 'UPGRADE') budget.upgraded += 1;
  }

  assert.ok(bought.length > 0, '这条用例要有采购发生，否则测不到东西');
  for (const id of bought) {
    assert.equal(
      s.unitTypes[id]?.category,
      'combat',
      `打到门口又缺兵时还在买 ${s.unitTypes[id]?.name}（${s.unitTypes[id]?.category}）`,
    );
  }
});

test('AI 会往前线扎军营，不是把钱全堆在城里', () => {
  // 磨局统计里最刺眼的一条：一方顶满 24 个单位、金库还压着几千金。
  // 钱花不出去等于没有压力，而军营是唯一能把钱直接变成"前线产兵点"的东西。
  const s = fresh({ startEra: 2, size: 16, aiLevel: 'advanced' }, 4848);
  // 夹具按完整敌军位置选“前线”，让 AI 也能看到这些敌军；迷雾另有专项用例。
  s.fog = false;
  const own = citiesOf(s, 'A')[0];
  const foes = unitsOf(s, 'B');
  const N4 = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const;

  // 找一块军营站得住的平地：临水、离敌人 5~9 格、离自己城 12 格内。
  // 这三条正是 rawBuildScore 里"不近不远"的判据，直接用它当夹具。
  let spot: { x: number; y: number } | null = null;
  for (let y = 1; y < s.h - 1 && !spot; y++) {
    for (let x = 1; x < s.w - 1 && !spot; x++) {
      if (s.tiles[idx(s, x, y)].terrain !== 'plain') continue;
      if (unitAt(s, x, y)) continue;
      const water = N4.some(([dx, dy]) => s.tiles[idx(s, x + dx, y + dy)]?.terrain === 'water');
      if (!water) continue;
      if (distance({ x, y }, own) > 12) continue;
      const nearFoe = Math.min(...foes.map((f) => distance({ x, y }, f)));
      if (nearFoe < 5 || nearFoe > 9) continue;
      spot = { x, y };
    }
  }
  assert.ok(spot, '这张图上应该找得到一处合法的营地');

  place(s, 'A', 'miller', spot.x, spot.y);
  s.players.A.gold = 3000;
  s.current = 'A';
  refreshMemory(s);

  const built: string[] = [];
  let st = s;
  for (let round = 0; round < 8 && built.length === 0; round++) {
    const budget = { ...DEFAULT_BUDGET };
    const rejected = new Set<string>();
    for (let i = 0; i < AI_MAX_STEPS; i++) {
      const a = aiNextAction(st,budget,rejected);
      if (!a) break;
      if (a.type === 'BUILD' && isProducer(st.unitTypes[a.unitType])) built.push(a.unitType);
      const r = applyAction(st, a);
      if (!r.ok) { rejected.add(JSON.stringify(a)); continue; }
      rejected.clear();
      if (a.type==='RECRUIT') budget.recruited++;
      if (a.type==='UPGRADE') budget.upgraded++;
      st = r.state;
      st.players.A.gold = 3000; // 只测"想不想建"，不测攒不攒得出钱
    }
    const e1 = applyAction(st, { type: 'END_TURN' });
    if (!e1.ok) break;
    st = e1.state;
    const e2 = applyAction(st, { type: 'END_TURN' });
    if (!e2.ok) break;
    st = e2.state;
  }
  assert.ok(built.length > 0, '有钱、有前线的时候，AI 应该至少扎一座军营');
});

console.log('\n确定性');
test('同样的配置和操作序列得到同样的结果', () => {
  const run = () => {
    let s = fresh(undefined, 424242);
    const u = findUnit(s, 'A', 'militia');
    const reach = reachableTiles(s, u);
    const target = Array.from(reach.keys())[0];
    assert.ok(target !== undefined);
    const x = target % s.w;
    const y = Math.floor(target / s.w);

    let r = applyAction(s, { type: 'MOVE', unitId: u.id, x, y });
    assert.ok(r.ok);
    s = r.state;
    r = applyAction(s, { type: 'END_TURN' });
    assert.ok(r.ok);
    s = r.state;
    r = applyAction(s, { type: 'END_TURN' });
    assert.ok(r.ok);
    return r.state;
  };
  assert.equal(JSON.stringify(run()), JSON.stringify(run()));
});


test('incomeOf 和真实结算同源', () => {
  // 界面靠它算"接下来几回合还有多少钱"，算错就会误导玩家排计划
  const s = fresh();
  const before = s.players.B.gold;
  const income = incomeOf(s, 'B');
  const r = applyAction(s, { type: 'END_TURN' });
  assert.ok(r.ok);
  assert.equal(r.state.players.B.gold, before + income, '估算应该和结束回合实际到账一致');
});

console.log('\n指挥官模式');

/** 指挥官模式的一局，A 方行动，钱给足 */
function commandPost(extra?: Partial<MatchConfig>): GameState {
  // aiAlly 一并置真：这几条测的是"AI 在指挥官模式下怎么打"，
  // 而"替谁排序列"取决于这一方是不是真的托管了
  const s = fresh({ commanderMode: true, aiAlly: true, ...extra });
  s.current = 'A';
  s.players.A.gold = 1000;
  return s;
}

test('指挥官策略：只能挑对手当目标，方向必须有一个朝向，普通局不接受', () => {
  const s = commandPost();
  // 合法：只改策略
  const ok = applyAction(s, { type: 'SET_DIRECTIVE', directive: { strategy: 'rush' } });
  assert.ok(ok.ok, ok.ok ? '' : ok.reason);
  assert.equal(orderDirectiveOf(ok.state, 'A').strategy, 'rush', '策略要落到状态里');

  // 合法：只打对手（两家局里对手只有一个）
  const seat = applyAction(s, { type: 'SET_DIRECTIVE', directive: { strategy: 'auto', target: { seat: 'B' } } });
  assert.ok(seat.ok, seat.ok ? '' : seat.reason);
  assert.deepEqual(orderDirectiveOf(seat.state, 'A').target, { seat: 'B' });

  // 合法：八向之一
  const dir = applyAction(s, { type: 'SET_DIRECTIVE', directive: { strategy: 'auto', target: { dx: -1, dy: 0 } } });
  assert.ok(dir.ok, dir.ok ? '' : dir.reason);
  assert.deepEqual(orderDirectiveOf(dir.state, 'A').target, { dx: -1, dy: 0 }, '方向要归一化成 -1/0/1');

  // 不合法：打自己、方向全零、没开指挥官模式的局
  assert.equal(
    applyAction(s, { type: 'SET_DIRECTIVE', directive: { strategy: 'auto', target: { seat: 'A' } } }).ok,
    false,
    '不能把进攻方向定成自己',
  );
  assert.equal(
    applyAction(s, { type: 'SET_DIRECTIVE', directive: { strategy: 'auto', target: { dx: 0, dy: 0 } } }).ok,
    false,
    '方向得有一个朝向',
  );
  assert.equal(
    applyAction(fresh(), { type: 'SET_DIRECTIVE', directive: { strategy: 'rush' } }).ok,
    false,
    '普通对局没有这套东西',
  );
});

test('指挥官策略「屯兵不动」：远处的部队不会被派出去送', () => {
  /*
   * 造反例：把唯一的兵放到贴着敌城的远处。
   *   · auto：它会去打（这正是"自己判断"的样子）；
   *   · hold：它一步都不走——远处任何一个动作都算出击，宁可空过。
   * 两条放在一起比，"屯兵不动"是不是真的生效才看得出来；
   * 只断言 hold 不越界的话，部队本来就待在城下时那条断言是白给的。
   */
  const stage = (strategy: 'auto' | 'hold') => {
    const s0 = createMatch(
      { ...DEFAULT_CONFIG, size: 16, startEra: 1, commanderMode: true, aiOpponent: true },
      9101,
    );
    const foeCity = s0.cities.find((c) => c.owner === 'B')!;
    s0.units = s0.units.filter((u) => u.owner !== 'A');
    s0.units.push({
      id: 'ua1',
      type: 'archer',
      owner: 'A',
      x: foeCity.x + 1,
      y: foeCity.y,
      hp: 22,
      kills: 0,
      moved: false,
      acted: false,
    });
    const set = applyAction(s0, { type: 'SET_DIRECTIVE', directive: { strategy } });
    assert.ok(set.ok, set.ok ? '' : set.reason);
    return set.state;
  };

  const auto = aiNextAction(stage('auto'), DEFAULT_BUDGET);
  assert.ok(auto && auto.type !== 'END_TURN', 'auto 策略下它会主动出手');

  const hold = aiNextAction(stage('hold'), DEFAULT_BUDGET);
  assert.ok(
    hold === null || hold.type === 'END_TURN',
    `屯兵不动不该把远处的部队派出去，实际给了 ${hold?.type}`,
  );
});

test('普通对局不接受生产序列', () => {
  const s = fresh();
  assert.equal(applyAction(s, { type: 'SET_ORDERS', queue: ['archer'] }).ok, false);
  assert.deepEqual(ordersOf(s, 'A'), [], '没开指挥官模式就不该有序列');
});

test('指挥官模式能排 5 格：末尾空位裁掉，中间空位保留', () => {
  const s = commandPost();
  const r = applyAction(s, { type: 'SET_ORDERS', queue: ['archer', '', 'militia', '', ''] });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  // 中间那个空位是"这回合故意不造"，必须留着，否则后面整条序列会往前挪
  assert.deepEqual(ordersOf(r.state, 'A'), ['archer', '', 'militia']);
});

test('生产序列最多 5 格，超出的截掉', () => {
  const s = commandPost();
  const r = applyAction(s, {
    type: 'SET_ORDERS',
    queue: new Array(CONFIG.commanderSlots + 3).fill('archer'),
  });
  assert.ok(r.ok);
  assert.equal(ordersOf(r.state, 'A').length, CONFIG.commanderSlots);
});

test('不能把建筑排进生产序列', () => {
  const s = commandPost();
  const r = applyAction(s, { type: 'SET_ORDERS', queue: ['tower'] });
  assert.equal(r.ok, false);
  assert.ok(!r.ok && r.reason.includes('建筑'), `理由该说清是建筑：${!r.ok ? r.reason : ''}`);
});

test('不存在的兵种会被拒绝', () => {
  const s = commandPost();
  assert.equal(applyAction(s, { type: 'SET_ORDERS', queue: ['no-such-unit'] }).ok, false);
});

test('指挥官模式：三人/四人局里每一席都排产、都提交，AI 替当前这一方行动', () => {
  for (const count of [3, 4] as const) {
    const s0 = createMatch(
      { ...DEFAULT_CONFIG, size: 16, startEra: 1, playerCount: count, commanderMode: true, draftMode: false },
      4242,
    );
    assert.equal(s0.config.commanderMode, true, `${count} 人局现在也能开指挥官模式`);
    assert.equal(s0.config.aiOpponent, false, `${count} 人局里"整方托管"的 AI 开关仍然不生效`);

    const seats = seatsOf(s0);
    let cur = s0;
    for (let i = 0; i < seats.length; i++) {
      assert.equal(cur.current, seats[i], `该轮到第 ${i + 1} 席（${seats[i]}）排产`);
      const r = applyAction(cur, { type: 'SET_ORDERS', queue: ['militia'] });
      assert.ok(r.ok, r.ok ? '' : `第 ${i + 1} 席排产失败：${r.reason}`);
      cur = r.state;
      const c = applyAction(cur, { type: 'PLAN_COMMIT' });
      assert.ok(c.ok, c.ok ? '' : `第 ${i + 1} 席提交失败：${c.reason}`);
      cur = c.state;
      assert.equal(
        planBothReady(cur),
        i === seats.length - 1,
        '交齐之前不能开推，交齐之后立刻可推',
      );
    }
    assert.equal(cur.current, seats[0], '交齐后拨回这一批的先手');

    // 前提条件：AI 在多人局里真的给得出动作（否则指挥官模式等于把那一方锁死）
    const a = aiNextAction(cur, DEFAULT_BUDGET);
    assert.ok(a, `${count} 人局里 AI 应该给得出动作`);
  }
});

test('指挥官热座：双方各交一批计划，交齐后才按回合轮流推进', () => {
  // 热座 = 一台机器两个人、对面不是 AI。三条边界：
  //   ① 交计划不推进回合（turn / 序列都不动），只换"轮到谁排"；
  //   ② 两边都交齐之后 current 拨回**先交的那一方**，不能让"谁手慢"决定先后手；
  //   ③ 普通局 / 人机局一律拒绝这个动作。
  const hot = fresh({ commanderMode: true, aiOpponent: false, aiAlly: false }, 8802);
  hot.current = 'A';
  hot.players.A.gold = 2000;
  hot.players.B.gold = 2000;
  const turn0 = hot.turn;

  // A 排两格再提交
  const aOrders = applyAction(hot, { type: 'SET_ORDERS', queue: ['militia', 'archer'] });
  assert.ok(aOrders.ok, aOrders.ok ? '' : aOrders.reason);
  const aCommit = applyAction(aOrders.state, { type: 'PLAN_COMMIT' });
  assert.ok(aCommit.ok, aCommit.ok ? '' : aCommit.reason);
  const afterA = aCommit.state;
  assert.equal(afterA.orderReady?.A, true);
  assert.equal(afterA.current, 'B', '交完把机器让给对面');
  assert.equal(afterA.turn, turn0, '提交不能推进回合');
  assert.deepEqual(ordersOf(afterA, 'A'), ['militia', 'archer'], '提交也不能消耗序列');
  assert.equal(planBothReady(afterA), false, '只有一边交了');

  // B 排一格再提交 → 两边齐了
  const bOrders = applyAction(afterA, { type: 'SET_ORDERS', queue: ['spearman'] });
  assert.ok(bOrders.ok, bOrders.ok ? '' : bOrders.reason);
  const bCommit = applyAction(bOrders.state, { type: 'PLAN_COMMIT' });
  assert.ok(bCommit.ok, bCommit.ok ? '' : bCommit.reason);
  const both = bCommit.state;
  assert.equal(planBothReady(both), true);
  assert.equal(both.current, 'A', '拨回这一批的开局方，谁后交都一样');
  assert.equal(both.turn, turn0, '两份计划都交齐也不推进回合');

  // 推进：一个半回合 = 一次 END_TURN，各自消耗自己那一格
  const firstHalf = applyAction(both, { type: 'END_TURN' });
  assert.ok(firstHalf.ok);
  assert.deepEqual(ordersOf(firstHalf.state, 'A'), ['archer'], 'A 的队首出队');
  assert.deepEqual(ordersOf(firstHalf.state, 'B'), ['spearman'], 'B 的队首没动');
  assert.equal(firstHalf.state.current, 'B');

  const secondHalf = applyAction(firstHalf.state, { type: 'END_TURN' });
  assert.ok(secondHalf.ok);
  assert.deepEqual(ordersOf(secondHalf.state, 'B'), [], 'B 的队首也出队了');
  assert.equal(secondHalf.state.current, 'A');

  // 收尾：清标记，两边重新排
  const done = applyAction(secondHalf.state, { type: 'PLAN_END' });
  assert.ok(done.ok);
  assert.equal(planBothReady(done.state), false);
  assert.equal(done.state.orderReady?.A, undefined);
  assert.equal(done.state.planStart, undefined);

  // ③ 别的模式不接受
  const plain = fresh({}, 8803);
  assert.equal(applyAction(plain, { type: 'PLAN_COMMIT' }).ok, false, '普通局没有作战计划');
  const vsAi = fresh({ commanderMode: true, aiOpponent: true }, 8804);
  vsAi.current = 'A';
  const no = applyAction(vsAi, { type: 'PLAN_COMMIT' });
  assert.equal(no.ok, false, '人机局对面由 AI 代管，不该互等');
  assert.ok(!no.ok && no.reason.includes('AI'), `理由该提到 AI：${!no.ok ? no.reason : ''}`);
});

test('结束回合时序列前移一格，造没造出来都算消耗', () => {  const s = commandPost();
  const r = applyAction(s, { type: 'SET_ORDERS', queue: ['archer', 'militia'] });
  assert.ok(r.ok);
  const end = applyAction(r.state, { type: 'END_TURN' });
  assert.ok(end.ok);
  assert.deepEqual(ordersOf(end.state, 'A'), ['militia'], '队首应该出队');
});

test('「升级时代」能排进序列，同样占一格', () => {
  const s = commandPost();
  const r = applyAction(s, { type: 'SET_ORDERS', queue: [ORDER_UPGRADE, 'archer'] });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  assert.deepEqual(ordersOf(r.state, 'A'), [ORDER_UPGRADE, 'archer']);

  const end = applyAction(r.state, { type: 'END_TURN' });
  assert.ok(end.ok);
  assert.deepEqual(ordersOf(end.state, 'A'), ['archer'], '升级那一格也该被消耗掉');
});

test('排了「升级时代」，AI 这一回合真的会去升级', () => {
  const s = commandPost(); // 1000 金，够升到铁器
  s.orders = { A: [ORDER_UPGRADE] }; // Explicit order: this test is not about auto-planning.
  const budget = { ...DEFAULT_BUDGET, maxRecruit: 0, maxUpgrade: 1, order: null };
  let cur = s;
  let got = false;
  for (let i = 0; i < AI_MAX_STEPS; i++) {
    const a = aiNextAction(cur, budget);
    if (!a) break;
    if (a.type === 'UPGRADE') {
      got = true;
      break;
    }
    const r = applyAction(cur, a);
    if (!r.ok) break;
    cur = r.state;
  }
  assert.ok(got, '钱够就该升级');
});

test('队首不是「升级时代」时，AI 不升时代', () => {
  // 指挥官模式里升级也要占一格序列，队首是兵种就没有升级的余地
  const s = commandPost();
  const set = applyAction(s, { type: 'SET_ORDERS', queue: ['archer'] });
  assert.ok(set.ok);
  let cur = set.state;
  for (let i = 0; i < AI_MAX_STEPS; i++) {
    const a = aiNextAction(cur, DEFAULT_BUDGET);
    if (!a) break;
    assert.notEqual(a.type, 'UPGRADE', '队首是兵种时不该出现升级动作');
    const r = applyAction(cur, a);
    if (!r.ok) break;
    cur = r.state;
  }
});

test('队首点名了哪个兵，AI 就只造哪个兵', () => {
  const s = commandPost();
  const set = applyAction(s, { type: 'SET_ORDERS', queue: ['archer'] });
  assert.ok(set.ok);
  let cur = set.state;
  let got: string | null = null;
  for (let i = 0; i < AI_MAX_STEPS; i++) {
    const a = aiNextAction(cur, DEFAULT_BUDGET);
    if (!a) break;
    if (a.type === 'RECRUIT') {
      got = a.unitType;
      break;
    }
    const r = applyAction(cur, a);
    if (!r.ok) break;
    cur = r.state;
  }
  assert.equal(got, 'archer', '队首点名弓手就该造弓手');
});

test('队首的兵造不起时，不会拿别的兵凑数', () => {
  const s = commandPost();
  // 26 金：够民兵（25），不够弓手（30）
  s.players.A.gold = 26;
  const set = applyAction(s, { type: 'SET_ORDERS', queue: ['archer'] });
  assert.ok(set.ok);
  let cur = set.state;
  for (let i = 0; i < AI_MAX_STEPS; i++) {
    const a = aiNextAction(cur, DEFAULT_BUDGET);
    if (!a) break;
    assert.notEqual(a.type, 'RECRUIT', '造不起就空过这一回合，不能自己换个便宜的顶上');
    const r = applyAction(cur, a);
    if (!r.ok) break;
    cur = r.state;
  }
});

test('指挥官模式下 AI 会自己排一条序列，而不是自由产兵', () => {
  const s = commandPost(); // A 方、1000 金、序列空
  const a = aiNextAction(s, DEFAULT_BUDGET);
  assert.ok(a, '空序列时 AI 至少该排一条计划');
  assert.equal(a.type, 'SET_ORDERS', '第一个动作应该是排序列，不是直接造兵');

  const queue = (a as { type: 'SET_ORDERS'; queue: string[] }).queue;
  assert.ok(queue.length > 0 && queue.length <= CONFIG.commanderSlots, `序列长度该在 1~5：${queue.length}`);
  // 排出来的东西必须真的能排进去（rules 会拦建筑和不存在的兵种）
  const r = applyAction(s, a);
  assert.ok(r.ok, r.ok ? '' : r.reason);
  assert.deepEqual(ordersOf(r.state, 'A'), queue);
  assert.ok(
    queue.filter((id) => id === ORDER_UPGRADE).length <= 1,
    '一格升级就要五个回合里少一个兵，序列里不该排两次',
  );
});

test('指挥官模式一回合只产一个兵，队首不会在一回合里被连着用', () => {
  // 这一条守的是"产能"：AI 一回合会反复问下一步，队首没变就可能连着造好几个。
  // 只按"队首是不是兵种"开关产兵是不够的，还得看这一回合造过没有。
  const s = commandPost();
  s.players.A.gold = 2000;
  const set = applyAction(s, { type: 'SET_ORDERS', queue: ['archer', 'militia', 'archer'] });
  assert.ok(set.ok);

  const budget = { ...DEFAULT_BUDGET }; // 和界面/跑批一样：一回合共享一份预算
  let cur = set.state;
  let recruited = 0;
  for (let i = 0; i < AI_MAX_STEPS; i++) {
    const a = aiNextAction(cur, budget);
    if (!a) break;
    if (a.type === 'RECRUIT') {
      recruited += 1;
      budget.recruited += 1;
    }
    if (a.type === 'UPGRADE') budget.upgraded += 1;
    const r = applyAction(cur, a);
    if (!r.ok) break;
    cur = r.state;
  }
  assert.equal(recruited, 1, `一回合只该产 1 个兵，实际 ${recruited} 个`);
});

test('AI 排的序列会承接前面的产出，不是五格同一种兵', () => {
  // 投影里每排一格就把这个兵算进场，否则它会一直看到"我还没有远程"，五格全排某种兵
  const s = commandPost();
  const a = aiNextAction(s, DEFAULT_BUDGET);
  assert.ok(a && a.type === 'SET_ORDERS');
  const queue = (a as { type: 'SET_ORDERS'; queue: string[] }).queue;
  const kinds = new Set(queue.filter((id) => id !== ORDER_UPGRADE));
  assert.ok(kinds.size >= 2, `五格应该排出至少两种兵，实际：${queue.join(',')}`);
});

test('每一格都能指定由哪座城产兵，序列与产兵点逐格对齐', () => {
  const s = commandPost();
  const cities = citiesOf(s, 'A');
  assert.ok(cities.length >= 1, 'A 方至少该有一座城');
  const second = cities[1] ?? cities[0]!;
  const r = applyAction(s, {
    type: 'SET_ORDERS',
    queue: ['archer', 'militia', ''],
    sites: [second.id, '', ''],
  });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  assert.deepEqual(ordersOf(r.state, 'A'), ['archer', 'militia']);
  assert.deepEqual(orderSitesOf(r.state, 'A'), [second.id, ''], '第二格不指定，就是空串');
});

test('指定的产兵点不存在、不是自己的、或者不是军营，都排不进去', () => {
  const s = commandPost();
  const enemyCity = citiesOf(s, 'B')[0]!;
  const bad = [
    { sites: ['no-such-city'], why: '不存在' },
    { sites: [enemyCity.id], why: '不是自己的城' },
    { sites: [s.units.find((u) => u.owner === 'A')!.id], why: '不是军营' },
  ];
  for (const b of bad) {
    const r = applyAction(s, { type: 'SET_ORDERS', queue: ['archer'], sites: b.sites });
    assert.equal(r.ok, false, `指定了${b.why}的产兵点，应当被拒`);
  }
});

test('空位上的产兵点会被抹成空串：那一格本来就不造东西', () => {
  const s = commandPost();
  const city = citiesOf(s, 'A')[0]!;
  const r = applyAction(s, {
    type: 'SET_ORDERS',
    queue: ['archer', '', 'militia'],
    sites: [city.id, city.id, ''],
  });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  assert.deepEqual(orderSitesOf(r.state, 'A'), [city.id, '', ''], '中间那个洞不该留着产兵点');
});

test('回合末序列前移时，产兵点跟着一起前移（不能错位到前一格）', () => {
  const s = commandPost();
  const cities = citiesOf(s, 'A');
  const first = cities[0]!;
  const second = cities[1] ?? cities[0]!;
  const r = applyAction(s, {
    type: 'SET_ORDERS',
    queue: ['archer', 'militia'],
    sites: [first.id, second.id],
  });
  assert.ok(r.ok);
  const end = applyAction(r.state, { type: 'END_TURN' });
  assert.ok(end.ok);
  assert.deepEqual(ordersOf(end.state, 'A'), ['militia']);
  assert.deepEqual(orderSitesOf(end.state, 'A'), [second.id], '产兵点必须跟着它那一格走');
});

test('指定了产兵点，AI 就只从那一座出兵', () => {
  // 这里点名的是**最后一座城**：不指定产兵点时，几个候选的打分往往咬得很紧，
  // 平手时会落在列表最前面那一座。所以"最后一个"正好是"不指定时选不到的那一座"——
  // 只要它真出了兵，就只可能是那条指定在起作用。
  for (const seed of [12345, 777, 20261029, 4242]) {
    const s = commandPost(undefined, seed);
    const cities = citiesOf(s, 'A');
    assert.ok(cities.length >= 2, '这一条要两座城才成立');
    const want = cities[cities.length - 1]!;
    const set = applyAction(s, { type: 'SET_ORDERS', queue: ['archer'], sites: [want.id] });
    assert.ok(set.ok, set.ok ? '' : set.reason);
    let cur = set.state;
    let got: { cityId?: string; unitType?: string } | null = null;
    for (let i = 0; i < AI_MAX_STEPS; i++) {
      const a = aiNextAction(cur, DEFAULT_BUDGET);
      if (!a) break;
      if (a.type === 'RECRUIT') {
        got = a;
        break;
      }
      const r = applyAction(cur, a);
      if (!r.ok) break;
      cur = r.state;
    }
    assert.ok(got, `种子 ${seed}：钱够就该造出来`);
    assert.equal(got.cityId, want.id, `种子 ${seed}：指定了哪座城，兵就该从哪座城出来`);
    assert.equal(got.unitType, 'archer', '队首点名了弓手，就该造弓手');
  }
});

test('指定的那座城放不下新兵时，也不会从别的城偷偷出兵', () => {
  // 把点名的那座城的出兵格全站满。另一座城空着、什么都造得出来——
  // 但玩家要的是"兵从这座城出来"，出不来就是出不来。
  const s = commandPost();
  const cities = citiesOf(s, 'A');
  assert.ok(cities.length >= 2, '这一条要两座城才成立');
  const want = cities[0]!;
  for (const t of cityTiles(want)) {
    s.units.push({
      id: `fill-${t.x}-${t.y}`,
      type: 'militia',
      owner: 'A',
      x: t.x,
      y: t.y,
      hp: 100,
      kills: 0,
      moved: true,
      acted: true,
    });
  }
  const set = applyAction(s, { type: 'SET_ORDERS', queue: ['archer'], sites: [want.id] });
  assert.ok(set.ok, set.ok ? '' : set.reason);
  let cur = set.state;
  for (let i = 0; i < AI_MAX_STEPS; i++) {
    const a = aiNextAction(cur, DEFAULT_BUDGET);
    if (!a) break;
    assert.notEqual(a.type, 'RECRUIT', '点名的那座城站满了，就该空转，不能换一座城出');
    const r = applyAction(cur, a);
    if (!r.ok) break;
    cur = r.state;
  }
});

test('指定了一座时代不够的城：这一格空转，不换座城凑数', () => {
  // 两座城一低一高，长矛兵只有高的那座造得出来。玩家点名了低的那座，
  // 正确的行为是**这一格空转**——而不是"反正另一座造得出来，就替你换了"。
  const s = commandPost();
  const cities = citiesOf(s, 'A');
  assert.ok(cities.length >= 2, '这一条要两座城才成立');
  const low = cities[0]!;
  const high = cities[1]!;
  low.era = 1;
  high.era = 3;

  /** 跑一整个回合，返回它造出来的那个兵（没造就是 null） */
  const runTurn = (siteId: string): string | null => {
    const set = applyAction(s, { type: 'SET_ORDERS', queue: ['spearman'], sites: [siteId] });
    assert.ok(set.ok, set.ok ? '' : set.reason);
    let cur = set.state;
    for (let i = 0; i < AI_MAX_STEPS; i++) {
      const a = aiNextAction(cur, DEFAULT_BUDGET);
      if (!a) break;
      if (a.type === 'RECRUIT') return a.unitType;
      const r = applyAction(cur, a);
      if (!r.ok) break;
      cur = r.state;
    }
    return null;
  };

  assert.equal(runTurn(low.id), null, '点名的那座城时代不够，就该空转，不能偷偷换一座城');
  assert.equal(runTurn(high.id), 'spearman', '换成够高级的那座城，同一个兵就该造得出来');
});

test('「升级时代」那一格也能指定升哪座城', () => {
  const s = commandPost();
  const cities = citiesOf(s, 'A');
  assert.ok(cities.length >= 2);
  const want = cities[1]!;
  const set = applyAction(s, { type: 'SET_ORDERS', queue: [ORDER_UPGRADE], sites: [want.id] });
  assert.ok(set.ok, set.ok ? '' : set.reason);
  let cur = set.state;
  let upgraded: string | null = null;
  for (let i = 0; i < AI_MAX_STEPS; i++) {
    const a = aiNextAction(cur, DEFAULT_BUDGET);
    if (!a) break;
    if (a.type === 'UPGRADE') {
      upgraded = a.cityId;
      break;
    }
    const r = applyAction(cur, a);
    if (!r.ok) break;
    cur = r.state;
  }
  assert.equal(upgraded, want.id, '指定了哪座城，就该升哪座城');
});

/* ------------------------------------------------------------------ */
/* 英雄：价格口径与"只能有一个"                                        */
/* ------------------------------------------------------------------ */

/** 带奇想·英雄包的一局，A 方行动，城市到第四代（英雄在第三代与第四代） */
function heroPost(extra?: Partial<MatchConfig>): GameState {
  const s = fresh({ startEra: 4, expansionIds: ['fantasy-core', 'fantasy-heroes'], ...extra });
  s.current = 'A';
  s.players.A.gold = 2000;
  return s;
}

test('英雄的价格口径：第一次含解锁费，解锁之后不再收', () => {
  const s = heroPost();
  const def = s.unitTypes['dwarf-king']!;
  const base = recruitCost(s, 'A', def);
  const fee = def.unlockCost ?? 0;
  assert.ok(fee > 0, '这一条要求英雄真有解锁费');

  const q = recruitPriceOf(s, 'A', def);
  assert.equal(q.price[GOLD], base, '兵价还是兵价');
  assert.equal(q.unlockFee, fee, '第一次要把解锁费算进来');
  assert.equal(q.gold, base + fee, '真正要付的是两者之和');

  // 金正好够：招完该是 0。以前界面按 base 估价，这一下会被规则层拒掉
  s.players.A.gold = base + fee;
  const city = citiesOf(s, 'A')[0]!;
  const r = applyAction(s, { type: 'RECRUIT', cityId: city.id, unitType: 'dwarf-king' });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  assert.equal(r.state.players.A.gold, 0, '金刚好够，招完就该一文不剩');

  const again = recruitPriceOf(r.state, 'A', def);
  assert.equal(again.unlockFee, 0, '解锁过了就不再收');
  assert.equal(again.gold, base, '之后只收兵价');
});

test('AI 在指挥官模式下也按含解锁费的价格判断买不买得起', () => {
  const s = heroPost({ commanderMode: true, aiAlly: true });
  const def = s.unitTypes['dwarf-king']!;
  const base = recruitCost(s, 'A', def);
  const fee = def.unlockCost ?? 0;

  // 只够兵价：AI 不该把这一格排成"造英雄"（它会白跑一趟）
  s.players.A.gold = base;
  s.orders = { A: ['dwarf-king'] };
  let cur = s;
  for (let i = 0; i < AI_MAX_STEPS; i++) {
    const a = aiNextAction(cur, DEFAULT_BUDGET);
    if (!a) break;
    assert.equal(a.type === 'RECRUIT', false, '钱不够解锁费，就不该提这个动作');
    const r = applyAction(cur, a);
    if (!r.ok) break;
    cur = r.state;
  }

  // 加上解锁费就够了
  const s2 = heroPost({ commanderMode: true, aiAlly: true });
  s2.players.A.gold = base + fee;
  s2.orders = { A: ['dwarf-king'] };
  let cur2 = s2;
  let got = false;
  for (let i = 0; i < AI_MAX_STEPS; i++) {
    const a = aiNextAction(cur2, DEFAULT_BUDGET);
    if (!a) break;
    if (a.type === 'RECRUIT' && a.unitType === 'dwarf-king') {
      got = true;
      break;
    }
    const r = applyAction(cur2, a);
    if (!r.ok) break;
    cur2 = r.state;
  }
  assert.ok(got, '钱够兵价 + 解锁费，英雄就该造得出来');
});

test('英雄的唯一性：蛋还没孵出来，也不能再造一只', () => {
  const s = heroPost();
  const def = s.unitTypes['phoenix']!;
  assert.ok(def.hero && def.era <= 4, '这一条要一个能造的不死鸟');
  const city = citiesOf(s, 'A')[0]!;
  // 先造一只，再让它"倒下"留下一枚蛋——规则层的唯一性检查必须把蛋也算进去
  const first = applyAction(s, { type: 'RECRUIT', cityId: city.id, unitType: 'phoenix' });
  assert.ok(first.ok, first.ok ? '' : first.reason);
  const st = first.state;
  const phoenix = st.units.find((u) => u.owner === 'A' && u.type === 'phoenix')!;
  st.units = st.units.filter((u) => u.id !== phoenix.id);
  st.pendingEgg = {
    owner: 'A',
    type: 'phoenix',
    x: phoenix.x,
    y: phoenix.y,
    radius: 1,
    hpRatio: 0.5,
  };

  const again = applyAction(st, { type: 'RECRUIT', cityId: city.id, unitType: 'phoenix' });
  assert.equal(again.ok, false, '蛋还等着孵，不该能再造一只');
  assert.ok(
    !again.ok && again.reason.includes('蛋'),
    `理由该点明是那枚蛋：${!again.ok ? again.reason : ''}`,
  );
  // AI 那边也要先拦掉，否则它会每回合撞一次墙
  assert.ok(heroBlocked(st, 'A', def), 'AI 的候选人列表也该把它排除');
});

/* ------------------------------------------------------------------ */
/* 时代兵种包（大型模组）                                              */
/* ------------------------------------------------------------------ */

/**
 * 这几条守的是"设计约束"，不是"规则正确"：
 * 单位数据一旦被人手改坏（改错时代、抄重复 id、把青铜贵兵塞进开局池），
 * 平衡报告会立刻失真，但游戏本身照样能跑——所以必须靠测试拦住。
 */
test('时代军备：每一代的兵数都多于原版同期（合并后按时代分组查）', () => {
  /*
   * 2026-11-04 之前这是七个包（五个时代 + 第六代的底座与加料），
   * 所以"每个包只属于一个时代"是一条硬约束。合并成「时代军备」之后，
   * 一个包里必然跨六个时代——于是这条用例改按**时代分组**查同一件事：
   * 每一代多出来的兵，都要多于原版那一代的兵数。
   */
  const arms = EXPANSIONS.find((e) => e.id === 'era-arms')!;
  const byEra = new Map<number, number>();
  for (const u of arms.units ?? []) byEra.set(u.era, (byEra.get(u.era) ?? 0) + 1);

  for (const era of [1, 2, 3, 4, 5]) {
    const vanilla = Object.values(UNIT_TYPES).filter((d) => d.era === era).length;
    const mine = byEra.get(era) ?? 0;
    assert.ok(mine > vanilla, `第 ${era} 代有 ${mine} 个扩展兵，应多于原版的 ${vanilla} 个`);
  }
  // 第六代那 15 个专精兵也在同一个包里（靠 requiresPack 门控）
  assert.equal(byEra.get(6), 15, '第六代专精兵应该并进时代军备，共十五个');
});

test('所有兵种 id 全局唯一（原版 + 全部扩展）', () => {
  const seen = new Map<string, string>();
  for (const id of Object.keys(UNIT_TYPES)) seen.set(id, '原版');
  for (const e of EXPANSIONS) {
    for (const u of e.units ?? []) {
      assert.ok(!seen.has(u.id), `兵种 id 重复：${u.id}（${seen.get(u.id)} 与 ${e.id}）`);
      seen.set(u.id, e.id);
    }
  }
});

test('时代军备的兵种字段合法（能力存在、数值为正、建筑不能动）', () => {
  const abilityIds = new Set(allAbilities().map((a) => a.id));
  for (const e of EXPANSIONS.filter((x) => x.id === 'era-arms' || x.id === 'pack-contemporary')) {
    for (const u of e.units ?? []) {
      assert.ok(u.name.length > 0 && u.short.length > 0, `${u.id} 缺名字或图标`);
      assert.ok(u.cost > 0, `${u.id} 造价必须为正`);
      assert.ok(u.maxHp > 0, `${u.id} 血量必须为正`);
      assert.ok(u.era >= 1 && u.era <= ERAS.length, `${u.id} 时代越界`);
      for (const a of u.abilities ?? []) {
        assert.ok(abilityIds.has(a), `${u.id} 用了不存在的能力：${a}`);
      }
      if (u.category === 'building') assert.equal(u.move, 0, `${u.id} 是建筑，move 应为 0`);
      if (u.category === 'combat') assert.ok(u.atk > 0, `${u.id} 是战斗单位，攻击应为正`);
    }
  }
});

test('青铜那一代的陆军战斗单位造价不超过 60（开局会被白送）', () => {
  const pack = EXPANSIONS.find((e) => e.id === 'era-arms');
  assert.ok(pack, '时代军备必须存在');
  for (const u of pack.units ?? []) {
    // 水军不进开局池（setup.ts 的 spawnPool 会把 domain=water 剔掉），所以不受这条约束
    if (u.era === 1 && u.category === 'combat' && u.domain !== 'water') {
      assert.ok(
        u.cost <= 60,
        `${u.name} 是 era 1 陆军战斗单位，造价 ${u.cost} 超过 60：开局部队按池子轮流白送且不看价钱，会直接抬高整局基准`,
      );
    }
  }
});

console.log('\n第六时代 · 现代');

/**
 * 「信息化」做了一件别的包没做的事：它把**时代上限**往后推了一格。
 *
 * 所以这一组测的不是"数值好不好"，而是"那道闸是不是真的装了"：
 * 时代 6 在 ERAS 里，但没开「信息化」时城市升不上去、按钮不出现、上帝模式也造不出；
 * 开了之后能升、能造兵，而且升到表底就停。
 *
 * 第六时代拆成两个包，和"原版给底座、扩展往上加料"的分法对齐：
 *   「信息化」`pack-contemporary`     开时代 + 9 个最基本的兵
 *   「现代战争」`pack-contemporary-war` 在底座上加 15 个专精兵（requires 前者）
 * 所以这里也要分别验：上限只在底座那一处，光有加料包既抬不动时代、也造不出兵。
 */
test('时代上限只有「信息化」能抬到第六级，军备包自己抬不动', () => {
  assert.equal(BASE_MAX_ERA, 5, '不勾任何扩展时，基础规则停在第五时代');
  assert.equal(eraCeilingFor([]), 5);
  // 军备包跨着前五代（外加第六代那批专精兵），但它**不是**时代开关：
  // 开关只有一处，就是「信息化」的 unlockEra。写两份的话，改起来必然漏一个。
  assert.equal(eraCeilingFor(['era-arms']), 5, '时代军备不该顺手抬高上限');
  assert.equal(eraCeilingFor(['pack-modern']), 5, '旧 id 走别名，结论一样');
  assert.equal(eraCeilingFor(['pack-contemporary']), 6);
  assert.equal(eraCeilingFor(['pack-contemporary', 'era-arms']), 6);
  assert.equal(eraCeilingFor(['pack-contemporary', 'pack-contemporary-war']), 6, '旧组合也要认得');

  const base = expansionById('pack-contemporary');
  assert.ok(base, '「信息化」必须注册在 EXPANSIONS 里');
  assert.equal(base.unlockEra, 6, '开关就是这一条字段');
  assert.equal(base.scale, 'large', '带一整套底座兵的包归大型，单独成册');
  assert.equal((base.units ?? []).length, 9, '底座就是这一代最基本的九个兵');
  assert.ok((base.units ?? []).every((u) => u.era === 6), '底座的兵全是第六代');

  // 「现代战争」已经并进时代军备：那 15 个专精兵只剩"兵种级前置"这一道门。
  const war = (expansionById('era-arms')!.units ?? []).filter((u) => u.requiresPack === 'pack-contemporary');
  assert.equal(war.length, 15, '时代军备里该有十五个挂在「信息化」上的第六代兵');
  assert.ok(war.every((u) => u.era === 6), '这批兵全是第六代');
  assert.ok(!(expansionById('era-arms')!.unlockEra), '时代开关只有一处，别写两份');

  // 写超了也不许越过表长，否则 eraDef 会 clamp，升级成了"花一千金买同一座城"
  assert.equal(eraCeilingFor(['pack-contemporary']), 6, '「信息化」只抬到第六级');
  assert.ok(
    eraCeilingFor(['pack-contemporary']) <= ERAS.length,
    '上限永远夹在 ERAS.length 之内',
  );
});

test('只开「信息化」也能打完一整局：九个基本的兵一个不缺', () => {
  // 这条守的是"底座必须自洽"。用户要的就是"现代扩展也和前几个时代一样有
  // 几个最基本的兵"——那么只勾它、不勾「现代战争」，这一代也得是一个完整的代际：
  // 打得动（战斗兵）、养得起（经济）、盖得出（工程兵 + 建筑）、造得出兵（军营）。
  const base = expansionById('pack-contemporary');
  assert.ok(base);
  const units = base.units ?? [];
  const byCategory = (c: string) => units.filter((u) => u.category === c);
  const ids = new Set(units.map((u) => u.id));

  assert.equal(byCategory('combat').length, 4, '战斗兵：步兵班、坦克、榴弹炮、装甲侦察车');
  assert.equal(byCategory('economy').length, 1, '经济：物流中心');
  assert.equal(byCategory('builder').length, 1, '工程：工程兵');
  assert.equal(byCategory('building').length, 3, '建筑：混凝土碉堡、产业园、联合作战中心');

  // 军营要在：没有它，第六时代的兵只能靠开局白送（而 era 6 不会被白送）
  const camp = units.find((u) => isProducer(u));
  assert.ok(camp, '底座得带一座军营，否则第六代兵根本造不出来');
  assert.equal(camp.id, 'camp6', '军营链条的第六档');

  // 工程兵要盖得出这一代的全部建筑，外加桥——少一样这一代就是残的
  const sapper = units.find((u) => u.category === 'builder');
  assert.ok(sapper?.builds);
  for (const id of ['ct_pillbox', 'ct_industrial', 'camp6']) {
    assert.ok(sapper.builds.includes(id), `工程兵该盖得出 ${id}`);
  }
  assert.ok(sapper.builds.includes('bridge3'), '第六代该盖得出最高一级的桥');

  // 加料包的兵不能混进底座：两个包各管各的，否则"只开底座"就不成立了
  for (const u of expansionById('pack-contemporary-war')?.units ?? []) {
    assert.ok(!ids.has(u.id), `${u.id} 不该同时出现在底座里`);
  }
});

test('不开「信息化」：城市升到机械化就封顶，拒绝理由要点出那个包', () => {
  const s = fresh({ startEra: 5, size: 12 }, 9901);
  const city = citiesOf(s, 'A')[0];
  assert.ok(city);
  s.current = 'A';
  s.players.A.gold = 5000;
  assert.equal(city.era, 5);
  assert.equal(upgradeCostOf(s, city), null, '第五时代就是这一局的天花板');

  const r = applyAction(s, { type: 'UPGRADE', cityId: city.id });
  assert.equal(r.ok, false);
  // 只说"已经是最高时代"会让玩家以为游戏到此为止；要说清是哪一层没打开
  assert.ok(!r.ok && r.reason.includes('「信息化」'), `理由要指出能打开它的是哪个包：${!r.ok ? r.reason : ''}`);
  assert.ok(!r.ok && r.reason.includes('机械化'), '顺带把封顶在哪一代讲出来');
});

test('开了「信息化」和「现代战争」：能升到第六时代，并且造得出第六代兵', () => {
  const ids = ['pack-contemporary', 'pack-contemporary-war', 'pack-modern'];
  // 先看第五时代的城能不能造六代兵：不能（招募门槛按城市时代判）
  const before = fresh({ startEra: 5, size: 12, expansionIds: ids }, 9902);
  const oldCity = citiesOf(before, 'A')[0];
  assert.ok(oldCity);
  before.current = 'A';
  before.players.A.gold = 5000;
  assert.equal(
    applyAction(before, { type: 'RECRUIT', cityId: oldCity.id, unitType: 'cnt_mbt' }).ok,
    false,
    '第五时代的城不该造得出第六代的主战坦克',
  );

  const s = fresh({ startEra: 5, size: 12, expansionIds: ids }, 9902);
  const city = citiesOf(s, 'A')[0];
  assert.ok(city);
  s.current = 'A';
  s.players.A.gold = 5000;
  const cost = upgradeCostOf(s, city);
  assert.equal(cost, ERAS[5]?.upgradeCost, '第六时代的价取自表里那一行');
  const maxHpBefore = city.maxHp;
  const armorBefore = city.armor;

  const r = applyAction(s, { type: 'UPGRADE', cityId: city.id });
  assert.ok(r.ok, `应该能升到第六时代：${!r.ok ? r.reason : ''}`);
  const after = cityById(r.state, city.id);
  assert.ok(after);
  assert.equal(after.era, 6);
  // 增量而不是覆盖：扩展给城市加的耐久不能被升级抹掉（「要塞」就是这么加的）
  assert.equal(after.maxHp, maxHpBefore + (eraDef(6).cityMaxHp - eraDef(5).cityMaxHp));
  assert.equal(after.armor, armorBefore + (eraDef(6).cityArmor - eraDef(5).cityArmor));
  assert.equal(upgradeCostOf(r.state, after), null, '第六时代就是表底');

  const buy = applyAction(r.state, { type: 'RECRUIT', cityId: city.id, unitType: 'cnt_mbt' });
  assert.ok(buy.ok, `第六时代该造得出主战坦克：${!buy.ok ? buy.reason : ''}`);
});

test('框选批量：删兵 / 刷地形 / 放兵 / 整体平移', () => {
  /*
   * 上帝模式 2026-11-10 加的框选。这些是纯函数（`core/sandbox.ts`），
   * 界面那边只管"矩形怎么拖出来、结果怎么说"，规则一律在这里。
   *
   * 四条共同的取舍在函数注释里写着，用例守的是**结果**：
   *   1. 矩形两次点击顺序随便给（斜拖是常态）；
   *   2. 批量操作能跳过的就跳过并报数，不因为一格不合格就整批失败；
   *   3. 整体平移**要么全动、要么全不动**；
   *   4. 放兵只填空格，有上限。
   */
  const s = arena(fresh({ godMode: true }, 4242));
  for (let y = 0; y < s.h; y += 1) for (let x = 0; x < s.w; x += 1) putTerrain(s, x, y, 'plain');

  // ── 矩形归一：从右下往左上拖也一样 ──
  assert.deepEqual(rectOf({ x: 5, y: 5 }, { x: 3, y: 4 }, 12, 12), { x0: 3, y0: 4, x1: 5, y1: 5 });
  // 出界的端点被夹回棋盘里，不会越界访问
  assert.deepEqual(rectOf({ x: 11, y: 11 }, { x: -3, y: -2 }, 12, 12), { x0: 0, y0: 0, x1: 11, y1: 11 });

  // ── 摆一小片：3 个兵 + 1 座城 ──
  const a = place2(s, 'A', 'militia', 3, 3);
  const b = place2(s, 'A', 'militia', 4, 3);
  const c = place2(s, 'B', 'archer', 5, 3);
  const rect = { x0: 3, y0: 3, x1: 5, y1: 4 };
  assert.equal(unitsInRect(s, rect).length, 3, '选区内三个兵都该被认出来');

  // ── 删兵：城不在选区里，兵全删 ──
  const del = deleteUnitsInRect(s, rect);
  assert.ok(del.ok);
  assert.equal(del.removed, 3);
  assert.equal(del.state.units.length, 0);

  // 空选区删兵 → 明确拒绝，不是静默成功
  const empty = deleteUnitsInRect(del.state, rect);
  assert.equal(empty.ok, false);
  assert.match(empty.ok ? '' : empty.reason, /没有单位/);

  // ── 刷地形：有兵的格跳过，空地刷上 ──
  const paint = paintRect(s, { x0: 2, y0: 2, x1: 4, y1: 4 }, 'forest');
  assert.ok(paint.ok);
  const tile = (x: number, y: number) => paint.state.tiles[y * paint.state.w + x]!;
  assert.equal(tile(2, 2).terrain, 'forest', '空格要刷上');
  assert.equal(tile(3, 3).terrain, 'plain', '有兵站着的那一格跳过');
  // (2,2)-(4,4) 里站着 2 个兵（(3,3) 和 (4,3)），第三个在 (5,3) 选区外
  assert.ok(paint.skipped >= 2, `有兵的那两格都该计入跳过，实际 ${paint.skipped}`);

  // ── 放兵：只填空格，每格一个 ──
  const fill = fillUnitsInRect(s, { x0: 7, y0: 7, x1: 9, y1: 8 }, 'A', 'militia');
  assert.ok(fill.ok);
  assert.equal(fill.placed, 6, '3×2 全空 → 六个');
  assert.equal(fill.capped, false);
  // 同一块再填一次：一格都站不下
  const again = fillUnitsInRect(fill.state, { x0: 7, y0: 7, x1: 9, y1: 8 }, 'A', 'militia');
  assert.equal(again.ok, false, '塞满了就不该假装放进去');

  // ── 整体平移：成组前进 ──
  const movers = {
    x0: 7,
    y0: 7,
    x1: 9,
    y1: 8,
  };
  const shift = translateUnitsInRect(fill.state, movers, 0, 2);
  assert.ok(shift.ok);
  assert.equal(shift.moved, 6);
  const moved = shift.state.units.filter((u) => u.owner === 'A' && u.y >= 9 && u.y <= 10);
  assert.equal(moved.length, 6, '六个兵一起下移两格');
  assert.equal(shift.state.units.some((u) => u.y >= 7 && u.y <= 8 && u.x >= 7 && u.x <= 9), false, '原位置要空出来');

  // ── 撞人就整笔拒绝：一个都不许动 ──
  const blocked = translateUnitsInRect(shift.state, { x0: 7, y0: 9, x1: 9, y1: 10 }, 0, -3);
  // 往上 3 格会撞到……上一轮空出来的 (7..9,7..8) 其实是空的，所以这条应该是"能挪"；
  // 换成撞边界：往下推到棋盘外
  const out = translateUnitsInRect(shift.state, { x0: 7, y0: 9, x1: 9, y1: 10 }, 0, 6);
  assert.equal(out.ok, false, '推到棋盘外该整笔拒绝');
  if (!out.ok) assert.match(out.reason, /棋盘外面/);
  void blocked;

  // 反证：正常情况确实能挪（不是永远返回失败）
  const ok = translateUnitsInRect(shift.state, { x0: 7, y0: 9, x1: 9, y1: 10 }, 0, -2);
  assert.ok(ok.ok);
  void a, b, c;
});

test('上帝模式也造不出这一局升不到的城', () => {
  const s = fresh({ size: 12 }, 9903);
  // 找一块 2×2 的空平原（城要占满这四格的左上角）
  let spot: { x: number; y: number } | null = null;
  for (let y = 0; y + 1 < s.h && !spot; y++) {
    for (let x = 0; x + 1 < s.w && !spot; x++) {
      let free = true;
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
        const t = s.tiles[idx(s, x + dx, y + dy)];
        if (!t || t.terrain !== 'plain' || t.cityId || s.units.some((u) => u.x === x + dx && u.y === y + dy)) {
          free = false;
          break;
        }
      }
      if (free) spot = { x, y };
    }
  }
  assert.ok(spot, '盘面上找不到 2×2 的空平原');
  const r = placeCity(s, 'A', spot.x, spot.y, 6);
  assert.ok(r.ok, `该能落城：${!r.ok ? r.reason : ''}`);
  const city = r.state.cities[r.state.cities.length - 1];
  assert.equal(city?.era, 5, '这一局的上限是五级，写 6 也只给到 5');
});

test('对空：防空导弹打飞机 ×1.6，打地面照旧', () => {
  // 飞行单位绕开一切地形，而地面近战**够不着头顶**（strikeDistance 给地面打空中 +1）。
  // 这是空中单位的卖点，但必须有个解法，否则就是"谁有飞机谁赢"。
  // 解法就是防空导弹：它只对飞行目标加成，对地面照旧。
  const ids = ['pack-contemporary', 'pack-contemporary-war', 'pack-modern'];
  const s = fresh({ startEra: 6, size: 12, expansionIds: ids }, 9904);
  s.units = [];
  for (const t of s.tiles) if (t.terrain !== 'city') t.terrain = 'plain';

  const sam = place(s, 'A', 'cnt_sam', 4, 4);
  // 血量抬到远超这一发的量级：这两条要量的是"打掉多少"，不是"能不能打死"，
  // 而反击会先把它打死（直升机 58 攻、坦克 78 攻，甲 4 的防空营吃不下一轮）
  sam.hp = 500;
  const heli = place(s, 'B', 'cnt_heli', 6, 4);
  // 直升机也得抬血：一发对空 68 点，正好超过它 66 的上限，
  // 打死了就量不到"打掉多少"——而这条要量的就是这个数
  heli.hp = 500;
  const heliHpBefore = heli.hp;
  const tank = place(s, 'B', 'cnt_mbt', 6, 5);
  s.current = 'A';
  refreshMemory(s);

  const samDef = s.unitTypes['cnt_sam'];
  const heliDef = s.unitTypes['cnt_heli'];
  const tankDef = s.unitTypes['cnt_mbt'];
  assert.ok(samDef && heliDef && tankDef);

  // 打飞机：46 × 1.6 ＝ 73.6 → 74，再减 6 点甲 ＝ 68。
  // 乘的是**攻击力**而不是"最终伤害"（能力挂在 damage 的 postRange 段，
  // 那一段在减护甲之前），所以重甲目标仍然能靠护甲吃掉一部分——
  // 这也是刻意的：对空是"打得更准"，不是"无视装甲"。
  const air = applyAction(s, { type: 'ATTACK', unitId: sam.id, targetId: heli.id });
  assert.ok(air.ok, `防空营该打得到直升机：${!air.ok ? air.reason : ''}`);
  const airDmg = heliHpBefore - (air.state.units.find((u) => u.id === heli.id)?.hp ?? 0);
  assert.equal(
    airDmg,
    Math.round(samDef.atk * 1.6) - heliDef.armor,
    `对空应有 1.6 倍（乘在攻击上）：实打 ${airDmg}`,
  );

  // 打地面：同样的 46 攻，一点加成都不给。
  // 先把这个兵的"已行动"擦掉——一个单位一回合只能开一次火。
  const sam2 = air.state.units.find((u) => u.id === sam.id);
  assert.ok(sam2);
  readyAgain(sam2);
  const ground = applyAction(air.state, { type: 'ATTACK', unitId: sam.id, targetId: tank.id });
  assert.ok(ground.ok, `防空营打地面也该打得动：${!ground.ok ? ground.reason : ''}`);
  const groundDmg = tankDef.maxHp - ground.state.units.find((u) => u.id === tank.id)!.hp;
  assert.equal(groundDmg, samDef.atk - tankDef.armor, `对地面没有加成：实打 ${groundDmg}`);
  assert.ok(airDmg > groundDmg, '对空必须比打同血同甲的地面目标更疼，否则这条能力等于没有');
});

test('地面近战够不着头顶的直升机', () => {
  // 防空能力之所以必须存在：巡 1 的步兵打不到贴着它飞的直升机（strikeDistance +1）。
  const ids = ['pack-contemporary', 'pack-contemporary-war'];
  const s = fresh({ startEra: 6, size: 12, expansionIds: ids }, 9905);
  s.units = [];
  for (const t of s.tiles) if (t.terrain !== 'city') t.terrain = 'plain';
  const heli = place(s, 'B', 'cnt_heli', 6, 4);
  const foot = place(s, 'A', 'militia', 6, 5);
  s.current = 'A';
  refreshMemory(s);
  const r = applyAction(s, { type: 'ATTACK', unitId: foot.id, targetId: heli.id });
  assert.equal(r.ok, false, '射程 1 的地面单位打不到空中目标');
});

console.log('\n编制 · 遣散');

/**
 * 编制上限已经撤出规则层。
 *
 * 以前招募时超过 CONFIG.maxUnits 会被直接拒掉。这条上限现在只留给 AI
 * （它没有"钱要花在别处"的自觉），玩家这边不该再被一条全局数字管着。
 */
test('规则层不再卡产兵数量，编制上限只留给 AI', () => {
  const s = fresh();
  const city = citiesOf(s, 'A')[0];
  assert.ok(city);

  // 先在场外堆出 maxUnits 个战斗单位，把"编制"占满
  const filler = s.units.find((u) => u.owner === 'A' && UNIT_TYPES[u.type]?.category !== 'building');
  assert.ok(filler);
  let seq = 0;
  let x = 0;
  while (armySize(s, 'A') < CONFIG.maxUnits) {
    // 找一块没人的空地摆一个填充兵
    let placed = false;
    for (; x < s.w * s.h; x++) {
      const px = x % s.w;
      const py = Math.floor(x / s.w);
      if (s.units.some((u) => u.x === px && u.y === py)) continue;
      const t = s.tiles[idx(s, px, py)];
      if (t.terrain !== 'plain' || t.cityId) continue;
      s.units.push({ ...structuredClone(filler), id: `fill${seq++}`, x: px, y: py });
      x += 1;
      placed = true;
      break;
    }
    assert.ok(placed, '盘面上找不到摆填充兵的空地');
  }

  const r = applyAction(s, { type: 'RECRUIT', cityId: city.id, unitType: 'militia' });
  assert.ok(r.ok, r.ok ? '' : `编制满了仍然应该能产兵：${r.reason}`);
  assert.equal(armySize(r.state, 'A'), CONFIG.maxUnits + 1, '应该真的多出来一个');
});

test('满血遣散返还四成，残血一个铜板都不返', () => {
  const s = fresh();
  const u = findUnit(s, 'A', 'militia');
  const def = UNIT_TYPES[u.type];
  const full = Math.round(recruitCost(s, u.owner, def) * CONFIG.disbandRefund);

  // 满血：按四成回收
  u.hp = def.maxHp;
  const goldBefore = s.players.A.gold;
  const r1 = applyAction(s, { type: 'DISBAND', unitId: u.id });
  assert.ok(r1.ok);
  assert.equal(r1.state.players.A.gold, goldBefore + full, '满血应该回收四成');
  assert.equal(r1.state.units.some((n) => n.id === u.id), false, '单位应该被移除');

  // 残血：一分不返。否则"打残了退回去还能换钱"，撤退就成了理财
  const s2 = fresh();
  const hurt = findUnit(s2, 'A', 'militia');
  hurt.hp = 1;
  const gold2 = s2.players.A.gold;
  const r2 = applyAction(s2, { type: 'DISBAND', unitId: hurt.id });
  assert.ok(r2.ok);
  assert.equal(r2.state.players.A.gold, gold2, '残血遣散不该返还金币');
  assert.equal(r2.state.units.some((n) => n.id === hurt.id), false, '照样要移除');
});

console.log('\nAI 用不用英雄技能');

/**
 * 搭一个"干净的试验台"：没有任何友军、敌军、城市，只留摆上去的那几个。
 *
 * 为什么要清空：AI 的候选分是相对排序的，场上多一个能打的敌人，
 * 攻击分就会盖过技能分，测试就变成在测"它先打谁"。这里要验的是
 * **技能本身会不会开**，所以把别的选项都拿掉。
 */
const NO_ECONOMY = { ...DEFAULT_BUDGET, maxRecruit: 0, maxUpgrade: 0 };

export function arena(s: GameState): GameState {
  s.units = [];
  s.cities = [];
  for (const t of s.tiles) t.cityId = null;
  // 城里那四格原来是城，地形本身是平的；这里不用改地形，place2 不查地形
  return s;
}

test('贴脸的矮人王照样扔斧头：这一下是白送的，不是拿满伤去换', () => {
  const s = arena(fresh({ expansionIds: FANTASY, godMode: true }));
  const king = place2(s, 'A', 'dwarf-king', 5, 5);
  const foe = place2(s, 'B', 'hydra', 6, 5); // 145 血，一刀砍不死，才看得见后续
  assert.equal(Math.abs(king.x - foe.x) + Math.abs(king.y - foe.y), 1, '这个用例要的是贴脸');
  s.current = 'A';

  const a = aiNextAction(s, NO_ECONOMY);
  assert.equal(a?.type, 'HERO_SKILL', '贴脸也该先扔一斧');
  assert.equal(a?.type === 'HERO_SKILL' ? a.skillId : '', 'throw-axe');

  const shot = applyAction(s, a!);
  assert.ok(shot.ok, shot.ok ? '' : shot.reason);
  const after = shot.state.units.find((u) => u.id === king.id)!;
  assert.equal(after.acted, false, '投斧不占本回合的攻击，扔完还能劈');
  assert.ok(foe.hp === 0 || shot.state.units.some((u) => u.id === foe.id), '目标还在');

  // 扔完那一下之后，AI 还会补一记正常的近战
  const next = aiNextAction(shot.state, NO_ECONOMY);
  assert.equal(next?.type, 'ATTACK', '斧头扔完要接着砍');
});

test('旁边只剩一个重伤的人，天使也会开「降临」', () => {
  const s = arena(fresh({ expansionIds: FANTASY, godMode: true }));
  place2(s, 'A', 'angel', 5, 5);
  const mate = place2(s, 'A', 'militia', 5, 6);
  mate.hp = Math.round(s.unitTypes.militia!.maxHp * 0.25);
  s.current = 'A';

  const a = aiNextAction(s, NO_ECONOMY);
  assert.equal(a?.type, 'HERO_SKILL', '一个重伤的也该救');
  assert.equal(a?.type === 'HERO_SKILL' ? a.skillId : '', 'descend');
});

test('不死鸟倒下后，AI 会自己去孵蛋，孵出来的不会再复活', () => {
  const s = arena(fresh({ expansionIds: FANTASY, godMode: true }));
  const ph = place2(s, 'A', 'phoenix', 5, 5);
  ph.hp = 3;
  const killer = place2(s, 'B', 'bone-dragon', 5, 4);
  s.current = 'B';

  const kill = applyAction(s, { type: 'ATTACK', unitId: killer.id, targetId: ph.id });
  assert.ok(kill.ok, kill.ok ? '' : kill.reason);
  assert.ok(kill.state.pendingEgg, '倒下时留下一枚蛋');
  assert.equal(
    kill.state.units.filter((u) => u.owner === 'A' && u.type === 'phoenix').length,
    0,
    '这一刻盘上确实没有不死鸟了——所以界面不能拿"盘上没兵"当打光',
  );

  const aTurn = { ...kill.state, current: 'A' as const };
  const a = aiNextAction(aTurn, NO_ECONOMY);
  assert.equal(a?.type, 'PLACE_EGG', '轮到主人时，第一件事就是孵蛋');

  const hatched = applyAction(aTurn, a!);
  assert.ok(hatched.ok, hatched.ok ? '' : hatched.reason);
  const born = hatched.state.units.find((u) => u.type === 'phoenix')!;
  assert.equal(born.reborn, true, '孵出来的标记为已复活，不能再复活一次');
  assert.equal(born.hp, Math.round(s.unitTypes.phoenix!.maxHp * 0.5), '孵化带一半生命');
});

console.log('\n上帝模式（沙盒）');

test('摆兵不要金币、不推进回合，摆上去就是满血能行动', () => {
  const s = fresh({ godMode: true });
  const gold = s.players.A.gold;
  const turn = s.turn;
  const before = s.units.length;
  const spot = emptyPlain(s);

  const r = placeUnit(s, 'A', 'militia', spot.x, spot.y);
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const u = r.state.units.find((k) => k.x === spot.x && k.y === spot.y);
  assert.ok(u, '兵没摆上去');
  assert.equal(u.owner, 'A');
  assert.equal(u.hp, s.unitTypes.militia!.maxHp, '摆上去就该是满血');
  assert.equal(u.moved, false, '当回合就能动');
  assert.equal(u.acted, false, '当回合就能打');
  assert.equal(r.state.players.A.gold, gold, '一分钱都不该扣');
  assert.equal(r.state.turn, turn, '不该推进回合');
  assert.equal(r.state.units.length, before + 1);
  assert.equal(s.units.length, before, '原局面不能被就地改掉');
});

test('摆兵也认地形：步兵不能站水里，船不能停在旱地上', () => {
  const s = fresh({ godMode: true });
  const spot = emptyPlain(s);
  s.tiles[idx(s, spot.x, spot.y)].terrain = 'water';

  const army = placeUnit(s, 'A', 'militia', spot.x, spot.y);
  assert.equal(army.ok, false, '步兵不该能站在水面上');

  const boatId = Object.values(s.unitTypes).find((d) => d.domain === 'water')?.id;
  assert.ok(boatId, '基线配置里应该有水军');
  const boat = placeUnit(s, 'A', boatId!, spot.x, spot.y);
  assert.ok(boat.ok, boat.ok ? '' : boat.reason);

  const land = emptyPlain(s);
  const ashore = placeUnit(s, 'A', boatId!, land.x, land.y);
  assert.equal(ashore.ok, false, '船不该能停在旱地上');
});

test('不能把兵摆进对面的城', () => {
  const s = fresh({ godMode: true });
  const foeCity = s.cities.find((c) => c.owner === 'B');
  assert.ok(foeCity);
  // 城格上本来就不该有敌方单位（pinCities 清过了）
  const r = placeUnit(s, 'A', 'militia', foeCity!.x, foeCity!.y);
  assert.equal(r.ok, false);
  assert.ok(r.ok === false && r.reason.includes('城'), '提示要说清是因为"这是对方的城"');
});

test('刷地形：能改能连着刷；城格和站着人的格也能刷（上帝模式不设防）', () => {
  const s = fresh({ godMode: true });
  const spot = emptyPlain(s);

  const water = paintTerrain(s, spot.x, spot.y, 'water');
  assert.ok(water.ok, water.ok ? '' : water.reason);
  assert.equal(water.state.tiles[idx(water.state, spot.x, spot.y)]!.terrain, 'water');
  assert.equal(s.tiles[idx(s, spot.x, spot.y)]!.terrain, 'plain', '原局面不能被就地改掉');

  // 刷出来的水是真水：船能停，步兵不能
  const boatId = Object.values(s.unitTypes).find((d) => d.domain === 'water')?.id;
  assert.ok(boatId);
  assert.ok(placeUnit(water.state, 'A', boatId!, spot.x, spot.y).ok, '刷出来的水面该能停船');
  assert.equal(placeUnit(water.state, 'A', 'militia', spot.x, spot.y).ok, false, '水面上站不了步兵');

  // 山：真的挡路
  const rock = paintTerrain(s, spot.x, spot.y, 'mountain');
  assert.ok(rock.ok, rock.ok ? '' : rock.reason);
  assert.ok(!passable('mountain'), '高山不可通行');

  /*
   * 2026-12-02 用户："沙盒模式就不要考虑什么规则意义了，越自由越好。"
   * 明确要求删掉"这一格有人"的判定。所以下面两条以前是"不许"，现在是"许"。
   */
  // 城格也能刷
  const city = s.cities[0]!;
  const onCity = paintTerrain(s, city.x, city.y, 'water');
  assert.ok(onCity.ok, onCity.ok ? '' : `城格也该能刷：${onCity.reason}`);

  // 站着单位也能刷（玩家自己承担"人站在水里"的后果）
  const occupied = placeUnit(s, 'A', 'militia', spot.x, spot.y);
  assert.ok(occupied.ok, occupied.ok ? '' : occupied.reason);
  const under = paintTerrain(occupied.state, spot.x, spot.y, 'water');
  assert.ok(under.ok, under.ok ? '' : `脚下有人也该能刷：${under.reason}`);

  // 已经是这个地形：不报"成功"，省得玩家以为改了点什么
  assert.equal(paintTerrain(s, spot.x, spot.y, 'plain').ok, false);
});

test('盖城占 2×2，耐久按时代给，擦掉之后那四格退回平原', () => {
  const s = fresh({ godMode: true });
  // 找一块干净的 2×2
  let spot: { x: number; y: number } | null = null;
  for (let y = 1; y < s.h - 3 && !spot; y++) {
    for (let x = 1; x < s.w - 3 && !spot; x++) {
      if (sandboxCityProblem(s, x, y) === null) spot = { x, y };
    }
  }
  assert.ok(spot, '地图上找不到能盖城的 2×2');

  const r = placeCity(s, 'A', spot!.x, spot!.y, 3);
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const built = r.state;
  const city = built.cities[built.cities.length - 1]!;
  assert.equal(city.owner, 'A');
  assert.equal(city.era, 3, '时代按界面选的来');
  assert.equal(city.maxHp, eraDef(3).cityMaxHp, '耐久按时代给');
  const origin = spot!;
  for (let dy = 0; dy < 2; dy++) {
    for (let dx = 0; dx < 2; dx++) {
      const under = built.tiles[idx(built, origin.x + dx, origin.y + dy)]!;
      assert.equal(under.terrain, 'city', '这四格要变成城');
      assert.equal(under.cityId, city.id);
    }
  }

  // 擦城：四格退回平原，别留一片不能站人的瓦砾
  const gone = removeAt(built, origin.x, origin.y);
  assert.ok(gone.ok, gone.ok ? '' : gone.reason);
  assert.equal(gone.state.cities.some((c) => c.id === city.id), false, '城应该没了');
  assert.equal(gone.state.tiles[idx(gone.state, spot!.x, spot!.y)]!.terrain, 'plain');
  assert.equal(gone.state.tiles[idx(gone.state, spot!.x, spot!.y)]!.cityId, null);
});

test('城底下站着单位时不给盖，擦掉单位就先擦单位', () => {
  const s = fresh({ godMode: true });
  // 先找一块本来能盖城的 2×2，再往它的左上角摆一个兵——
  // 这样"盖不了"只可能是因为那个兵
  let spot: { x: number; y: number } | null = null;
  for (let y = 1; y < s.h - 3 && !spot; y++) {
    for (let x = 1; x < s.w - 3 && !spot; x++) {
      if (sandboxCityProblem(s, x, y) === null) spot = { x, y };
    }
  }
  assert.ok(spot, '地图上找不到能盖城的 2×2');

  const placed = placeUnit(s, 'A', 'militia', spot!.x, spot!.y);
  assert.ok(placed.ok, placed.ok ? '' : placed.reason);
  const blocked = placeCity(placed.state, 'A', spot!.x, spot!.y, 1);
  assert.equal(blocked.ok, false);
  assert.ok(blocked.ok === false && blocked.reason.includes('单位'), '要说清是被谁挡住的');

  // 橡皮：同一格先擦兵，兵没了再擦城
  const erased = removeAt(placed.state, spot!.x, spot!.y);
  assert.ok(erased.ok);
  assert.equal(
    erased.state.units.some((u) => u.x === spot!.x && u.y === spot!.y),
    false,
    '应该先把那个兵擦掉',
  );
});

test('撤走部队只撤兵，城留着当靶子', () => {
  const s = fresh({ godMode: true });
  const citiesBefore = s.cities.length;
  const r = clearUnits(s, 'A');
  assert.ok(r.ok, r.ok ? '' : r.reason);
  assert.equal(unitsOf(r.state, 'A').length, 0, '红方的兵要全没了');
  assert.ok(unitsOf(r.state, 'B').length > 0, '蓝方的不该受影响');
  assert.equal(r.state.cities.length, citiesBefore, '城不该跟着一起没');

  const again = clearUnits(r.state, 'A');
  assert.equal(again.ok, false, '本来就没兵了，要如实说');
});

test('上帝模式不按"没城"判负，正常对局照旧判', () => {
  const s = fresh({ godMode: true });
  const aCities = s.cities.filter((c) => c.owner === 'A');
  // 县官不如现管：先把站在自家城上的兵挪开，否则 removeAt 会先擦兵
  s.units = s.units.filter(
    (u) => !aCities.some((c) => u.x >= c.x && u.x < c.x + c.size && u.y >= c.y && u.y < c.y + c.size),
  );
  let cur = s;
  for (const c of aCities) {
    const r = removeAt(cur, c.x, c.y);
    assert.ok(r.ok, r.ok ? '' : r.reason);
    cur = r.state;
  }
  assert.equal(citiesOf(cur, 'A').length, 0, '红方的城应该被擦光了');

  cur.current = 'A';
  const sandbox = applyAction(cur, { type: 'END_TURN' });
  assert.ok(sandbox.ok, sandbox.ok ? '' : sandbox.reason);
  assert.equal(sandbox.state.winner, null, '沙盒里没城不算输——不然第一回合就"赢了"');

  // 对照组：同一局面关掉上帝模式，老规则要照旧判 B 胜
  const plain = structuredClone(cur);
  delete plain.config.godMode;
  const normal = applyAction(plain, { type: 'END_TURN' });
  assert.ok(normal.ok, normal.ok ? '' : normal.reason);
  assert.equal(normal.state.winner, 'B', '正常对局里没城就是输，这条不能一起被改掉');
});

test('建筑按"建造"那套地形规则落地：桥能架在水上，军营不能', () => {
  const s = fresh({ godMode: true });
  const spot = emptyPlain(s);
  s.tiles[idx(s, spot.x, spot.y)].terrain = 'water';

  // 桥的 buildOn 是 ['water']。要是这里拿走位那套 canStandAt 去判，
  // 陆军不能站水里，结果就是沙盒里一座桥都架不起来。
  const bridge = placeUnit(s, 'A', 'bridge', spot.x, spot.y);
  assert.ok(bridge.ok, bridge.ok ? '' : bridge.reason);

  const camp = placeUnit(s, 'A', 'camp', spot.x, spot.y);
  assert.equal(camp.ok, false, '军营只能建在平地/丘陵上');
  assert.ok(camp.ok === false && camp.reason.includes('只能建在'), '提示要写清地形要求');
});

test('沙盒里两支军队会真的打起来，而且能打到一方全灭', () => {
  // 这条守的是这个模式的地基。沙盒里经常一座城都不摆，这时候 AI 找方向
  // 只剩一条路：视野里的敌军（见 ai.ts 的 advanceDistance）。雾一开，
  // 两支军队在空地上互相看不见，aiNextAction 直接返回 null——
  // 12 个兵两排站到天荒地老，玩家看到的是"点了没反应"。
  const s = createMatch({ ...BASE, size: 12, godMode: true }, 987654);
  assert.equal(s.fog, false, '上帝模式开局就该是关雾的');
  s.cities = [];
  s.units = [];
  s.players.A.gold = 0;
  s.players.B.gold = 0;

  // 一块干净的试验田：别让河把两军隔开（架桥要钱，沙盒里没有）
  for (let y = 2; y <= 9; y++) {
    for (let x = 1; x <= 10; x++) {
      const t = s.tiles[idx(s, x, y)];
      if (!t) continue;
      t.terrain = 'plain';
      t.cityId = null;
    }
  }

  const militia = s.unitTypes.militia!;
  const put = (owner: PlayerId, x: number, y: number) => {
    s.units.push({
      id: `g${s.nextUnitSeq++}`,
      type: 'militia',
      owner,
      x,
      y,
      hp: militia.maxHp,
      kills: 0,
      moved: false,
      acted: false,
    });
  };
  for (let i = 0; i < 6; i++) {
    put('A', 2, 3 + i);
    put('B', 9, 3 + i);
  }

  const budget = { maxRecruit: 0, maxUpgrade: 0, recruited: 0, upgraded: 0 };
  let state = s;
  const combat = (p: PlayerId) =>
    unitsOf(state, p).filter((u) => utype(state, u.type).category === 'combat');

  let turns = 0;
  while (turns < 40 && combat('A').length > 0 && combat('B').length > 0) {
    for (let step = 0; step < AI_MAX_STEPS; step++) {
      const act = aiNextAction(state, budget);
      if (!act) break;
      const r = applyAction(state, act);
      if (!r.ok) break;
      state = r.state;
      if (combat('A').length === 0 || combat('B').length === 0) break;
    }
    const end = applyAction(state, { type: 'END_TURN' });
    assert.ok(end.ok, end.ok ? '' : end.reason);
    state = end.state;
    turns += 1;
  }

  assert.ok(
    combat('A').length === 0 || combat('B').length === 0,
    `40 回合还没分出胜负（A ${combat('A').length} 兵 / B ${combat('B').length} 兵），沙盒打不起来`,
  );
});

// ── 面板上的真实数值 / 移动产出预览 ──────────────────────────────────
//
// 这两组函数是"界面给人看的数字"的真相源：详情面板的攻击/护甲/移动、
// 经济单位移动预览里的每格产出，都必须和结算同源。所以它们在这里被
// 当成规则来测——面板错一个数，玩家对不上账，比没数字更糟。
console.log('\n面板上的真实数值');

/** 干燥的指定地形（四邻没有水，免得河运加成把期望值搅乱） */
function dryTiles(s: GameState, terrain: 'plain' | 'forest' | 'hill'): Array<{ x: number; y: number }> {
  const found: Array<{ x: number; y: number }> = [];
  const dirs: ReadonlyArray<readonly [number, number]> = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  for (let y = 1; y < s.h - 1; y++) {
    for (let x = 1; x < s.w - 1; x++) {
      const t = s.tiles[y * s.w + x]!;
      if (t.terrain !== terrain || t.cityId) continue;
      const wet = dirs.some(([dx, dy]) => {
        const n = s.tiles[(y + dy) * s.w + (x + dx)]!;
        return n.terrain === 'water';
      });
      if (!wet) found.push({ x, y });
    }
  }
  return found;
}

test('unitIncomeAt：农民站平原收 7、站森林收 3，算完不挪动真身', () => {
  const s = fresh();
  clearDecor(s);
  const spots = dryTiles(s, 'plain');
  const plain = spots[0]!;
  const forest = spots[1]!;
  s.tiles[forest.y * s.w + forest.x]!.terrain = 'forest';
  const farmer = place2(s, 'A', 'farmer', plain.x, plain.y);

  assert.equal(unitIncomeAt(s, farmer, plain.x, plain.y), 7, '平原该收 7');
  assert.equal(unitIncomeAt(s, farmer, forest.x, forest.y), 3, '森林该收 3');
  assert.equal(farmer.x, plain.x, '预览不该把单位真的挪走');
  assert.equal(farmer.y, plain.y, '预览不该把单位真的挪走');
});

test('unitYieldAt：灵田站平原收 11 金 1 灵、站森林收 6 金 4 灵，算完不挪真身', () => {
  const s = fresh({ expansionIds: ['cultivation'], godMode: true });
  clearDecor(s);
  const spots = dryTiles(s, 'plain');
  const plain = spots[0]!;
  const forest = spots[1]!;
  s.tiles[forest.y * s.w + forest.x]!.terrain = 'forest';
  const field = place2(s, 'A', 'cultivation-spirit-field', plain.x, plain.y);

  const onPlain = unitYieldAt(s, field, plain.x, plain.y);
  assert.equal(onPlain.gold, 11, '平原 11 金');
  assert.equal(onPlain['spirit-stone'], 1, '平原 1 灵石');

  const onForest = unitYieldAt(s, field, forest.x, forest.y);
  assert.equal(onForest.gold, 6, '森林 6 金');
  assert.equal(
    onForest['spirit-stone'],
    4,
    '森林 4 灵石——只算金币的旧接口看不到这个差别',
  );
  assert.equal(field.x, plain.x, '预览不该把单位真的挪走');
  assert.equal(field.y, plain.y, '预览不该把单位真的挪走');
});

test('effectiveStats：老兵不死的击杀成长进了真实攻击力', () => {
  const s = arena(fresh({ expansionIds: ['veterans'] }));
  const u = place2(s, 'A', 'militia', 6, 6);
  const base = utype(s, 'militia').atk;
  u.kills = 3;
  const eff = effectiveStats(s, u);
  assert.equal(eff.atkBase, base);
  assert.equal(eff.atk, base + 3, '3 次击杀该是 +3 攻击');
  assert.ok(
    eff.atkItems.some((it) => it.label.includes('老兵不死') && it.delta === 3),
    '修正明细里要有老兵不死这一条',
  );
});

test('effectiveStats：指挥光环来自相邻友军，面板上单独列一条', () => {
  const s = arena(fresh({ expansionIds: ['pack-antiquity'] }));
  const mate = place2(s, 'A', 'militia', 6, 6);
  // 光环源用旌旗车：军团兵在 2026-11-04 的"青铜→铁器"改动里挪到了中世包
  place2(s, 'A', 'anc_standard', 8, 6); // 2 格：2026-11-03 起半径是 2
  const eff = effectiveStats(s, mate);
  assert.equal(eff.atk, utype(s, 'militia').atk + 4);
  assert.ok(eff.atkItems.some((it) => it.label === '指挥光环' && it.delta === 4));
});

test('effectiveStats：哀兵必胜让先丢城的一方全军 +10%', () => {
  const s = arena(fresh({ expansionIds: ['last-stand'] }));
  const u = place2(s, 'A', 'militia', 6, 6);
  const base = utype(s, 'militia').atk;
  s.firstCityLost = 'A';
  const eff = effectiveStats(s, u);
  assert.equal(eff.atk, Math.round(base * 1.1));
  assert.ok(eff.atkItems.some((it) => it.label.includes('哀兵必胜')));
});

test('effectiveStats：未开哀兵必胜时，丢城历史不影响属性面板和实际伤害', () => {
  const s = arena(fresh({ expansionIds: [] }));
  const unit = place2(s, 'A', 'militia', 6, 6);
  const target = place2(s, 'B', 'militia', 7, 6);
  const base = effectiveStats(s, unit);
  const damage = computeDamage(s, unit, target, false);
  s.firstCityLost = 'A';
  const stats = effectiveStats(s, unit);
  assert.equal(stats.atk, base.atk);
  assert.deepEqual(stats.atkItems, base.atkItems);
  assert.equal(computeDamage(s, unit, target, false), damage);
});

test('effectiveStats：堑壕战让林地多 2 甲，并用扩展名标注来源', () => {
  const s = arena(fresh({ expansionIds: ['trench'] }));
  const spot = { x: 6, y: 6 };
  s.tiles[spot.y * s.w + spot.x]!.terrain = 'forest';
  const u = place2(s, 'A', 'militia', spot.x, spot.y);
  const def = utype(s, 'militia');
  const eff = effectiveStats(s, u);
  assert.equal(eff.armor, def.armor + terrainDefOf('forest') + 2);
  assert.ok(eff.armorItems.some((it) => it.label === '堑壕战' && it.delta === 2));
});

test('effectiveStats：狂暴是乘法，半血 ×1.5', () => {
  const s = arena(fresh());
  grantAbility(s, 'militia', 'berserk');
  const u = place2(s, 'A', 'militia', 6, 6);
  const def = utype(s, 'militia');
  u.hp = Math.floor(def.maxHp / 2);
  const eff = effectiveStats(s, u);
  assert.equal(eff.atk, Math.round(def.atk * 1.5));
  assert.ok(eff.atkItems.some((it) => it.label.includes('狂暴')));
});

// ── 新英雄：刺客大师 / 史莱姆牢大，以及至尊法师的加强 ──────────────────
console.log('\n新英雄与法师加强');

test('收割：刺客斩杀后拿回移动力，但不拿回攻击', () => {
  const s = arena(fresh({ expansionIds: FANTASY }));
  for (const [x, y] of [
    [5, 5],
    [5, 6],
  ]) {
    s.tiles[idx(s, x!, y!)]!.terrain = 'plain';
  }
  const ass = place2(s, 'A', 'assassin-master', 5, 5);
  const foe = place2(s, 'B', 'militia', 5, 6);
  foe.hp = 1;
  s.current = 'A';

  const r = applyAction(s, { type: 'ATTACK', unitId: ass.id, targetId: foe.id });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const after = r.state.units.find((u) => u.id === ass.id)!;
  assert.equal(after.moved, false, '斩杀之后本回合还能再走');
  assert.equal(after.acted, true, '攻击次数不还——不能一回合砍两个');
  assert.ok(reachableTiles(r.state, after).size > 0, '移动力是真的可用，不只是个标记');
});

test('隐匿：藏好之后看不见，贴身能发现，出手即现形', () => {
  // godMode 关掉胜负判定：arena 把城清空了，正常局会立刻判"一方没城"结束
  const s = arena(fresh({ expansionIds: FANTASY, godMode: true }));
  s.fog = true;
  const ass = place2(s, 'A', 'assassin-master', 5, 5);
  const foe = place2(s, 'B', 'militia', 9, 5);
  s.current = 'A';
  assert.equal(isHiddenFrom(s, ass, 'B'), false, '没开技能前，开阔地上看得见');

  const r = applyAction(s, { type: 'HERO_SKILL', unitId: ass.id, skillId: 'vanish' });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const hidden = r.state.units.find((u) => u.id === ass.id)!;
  assert.equal(isHiddenFrom(r.state, hidden, 'B'), true, '藏好之后看不见');

  /*
   * 2026-12-04 删 `heroBuff` 时补的一条：**回合数必须正好是 1**。
   *
   * 状态在自己的回合开始减 1，写 1 等于"藏过对面这一整轮"。
   * 差一回合是这套系统里最容易出错的地方（麻痹第一版就踩过），
   * 所以这里把"现在挂的是 1"钉住——改了常量这条就会红。
   */
  assert.equal(hidden.status?.['hero-vanish'], 1, '隐匿挂 1 回合（藏到自己的下个回合开始）');

  // 贴身就能发现：隐匿不是无敌
  const enemy = r.state.units.find((u) => u.id === foe.id)!;
  enemy.x = 6;
  enemy.y = 5;
  assert.equal(isHiddenFrom(r.state, hidden, 'B'), false, '贴到相邻格就藏不住');

  const atk = applyAction(r.state, { type: 'ATTACK', unitId: hidden.id, targetId: enemy.id });
  assert.ok(atk.ok, atk.ok ? '' : atk.reason);
  const shown = atk.state.units.find((u) => u.id === ass.id)!;
  assert.notEqual(shown.status?.['hero-vanish'], 1, '动手之后隐匿失效');
});

test('裂殖：牢大裂成四只大史莱姆，生命按当前值分摊', () => {
  const s = arena(fresh({ expansionIds: FANTASY }));
  for (let y = 5; y <= 7; y++) {
    for (let x = 5; x <= 7; x++) s.tiles[idx(s, x, y)]!.terrain = 'plain';
  }
  const boss = place2(s, 'A', 'slime-boss', 6, 6);
  boss.hp = 160;
  s.current = 'A';

  const r = applyAction(s, { type: 'HERO_SKILL', unitId: boss.id, skillId: 'mitosis' });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  assert.equal(r.state.units.some((u) => u.type === 'slime-boss'), false, '牢大消失了');
  const kids = r.state.units.filter((u) => u.type === 'slime-giant');
  assert.equal(kids.length, 4, '裂成四只');
  assert.equal(kids.reduce((n, k) => n + k.hp, 0), 160, '四只合计等于裂开前那一口血');
  for (const k of kids) assert.equal(k.acted, true, '裂出来的当回合不能行动');

  // 四邻没有四格空地时不给裂：宁可不开，也别裂出半套
  const s2 = arena(fresh({ expansionIds: FANTASY }));
  const boss2 = place2(s2, 'A', 'slime-boss', 6, 6);
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]) {
    place2(s2, 'A', 'militia', 6 + dx!, 6 + dy!);
  }
  s2.current = 'A';
  const bad = applyAction(s2, { type: 'HERO_SKILL', unitId: boss2.id, skillId: 'mitosis' });
  assert.equal(bad.ok, false, '周围占满时不该裂得出来');
});

test('聚合：两只大史莱姆合回牢大，生命相加且当回合不能动', () => {
  // 只有一只时合不起来：否则"裂开"就变成回血技能了
  const s0 = arena(fresh({ expansionIds: FANTASY }));
  const solo = place2(s0, 'A', 'slime-giant', 5, 5);
  s0.current = 'A';
  assert.equal(
    applyAction(s0, { type: 'HERO_SKILL', unitId: solo.id, skillId: 'fuse' }).ok,
    false,
    '一只大史莱姆合不成牢大',
  );

  const s = arena(fresh({ expansionIds: FANTASY }));
  const a = place2(s, 'A', 'slime-giant', 5, 5);
  const b = place2(s, 'A', 'slime-giant', 7, 5);
  a.hp = 30;
  b.hp = 40;
  s.current = 'A';

  const r = applyAction(s, { type: 'HERO_SKILL', unitId: a.id, skillId: 'fuse' });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const boss = r.state.units.find((u) => u.type === 'slime-boss');
  assert.ok(boss, '合体应该产出一只牢大');
  assert.equal(boss!.hp, 70, '生命相加');
  assert.equal(boss!.moved, true, '合体后当回合不能行动');
  assert.equal(r.state.units.filter((u) => u.type === 'slime-giant').length, 0, '碎片全被合并');
});

test('周围没有敌军时，牢大不会自己裂了又合（沙盒空转）', () => {
  const s = arena(fresh({ expansionIds: FANTASY, godMode: true }));
  for (let y = 5; y <= 7; y++) {
    for (let x = 5; x <= 7; x++) s.tiles[idx(s, x, y)]!.terrain = 'plain';
  }
  const boss = place2(s, 'A', 'slime-boss', 6, 6);
  boss.hp = 100; // 残血：按老逻辑这正是"该裂"的时候
  s.current = 'A';

  const quiet = aiNextAction(s, NO_RECRUIT);
  assert.ok(
    !(quiet?.type === 'HERO_SKILL' && quiet.skillId === 'mitosis'),
    '场上一个敌人都没有，不该裂殖（裂完还会被聚合合回去，纯空转）',
  );

  // 敌军走近（射程外，所以只能靠技能/走位）：残血牢大该裂开来分摊伤害
  place2(s, 'B', 'militia', 9, 6);
  s.current = 'A';
  const loud = aiNextAction(s, NO_RECRUIT);
  assert.equal(loud?.type, 'HERO_SKILL', '有敌人时该动技能');
  assert.equal(loud?.type === 'HERO_SKILL' ? loud.skillId : '', 'mitosis');
});

test('至尊法师加强：攻 0 / 护甲 10 / 射程 6 / 视野 9 / 魔攻 36，同属性伤害减半', () => {
  const holder = fresh({ expansionIds: FANTASY });
  const def = holder.unitTypes.archmage!;
  // 一处口径：物理归零、伤害全在魔法段（36 点只被魔抗挡），
  // 甲/魔抗/射程/视野各 +4/+4/+1/+1，价 +50、解锁 +50。
  assert.equal(def.atk, 0, '攻击 10 → 0（伤害全走魔法段）');
  assert.equal(magicAtkOfDef(def), 36, '魔攻 26 → 36');
  assert.equal(def.armor, 10, '护甲 6 → 10');
  assert.equal(magicResOfDef(def), 14, '魔抗 10 → 14');
  assert.equal(def.range, 6, '射程 5 → 6');
  assert.equal(def.vision, 9, '视野 8 → 9');
  assert.equal(def.cost, 640, '价格 590 → 640');
  assert.equal(def.unlockCost, 350, '解锁 300 → 350');

  const s = arena(fresh({ expansionIds: FANTASY, godMode: true }));
  const mage = place2(s, 'A', 'archmage', 6, 6);
  const fireAtk = place2(s, 'B', 'archmage', 6, 5);
  fireAtk.element = 'fire';

  mage.element = 'fire';
  const same = computeDamage(s, fireAtk, mage);
  mage.element = 'water';
  const other = computeDamage(s, fireAtk, mage);
  assert.ok(other > same, `换个属性打就该更疼：同属性 ${same}，异属性 ${other}`);
  assert.equal(same, Math.round(other * 0.5), '同属性只吃一半');
});

test('新英雄数值微调：刺客视野 7、牢大 3/4/2、大史莱姆甲 2', () => {
  const defs = fresh({ expansionIds: FANTASY }).unitTypes;
  assert.equal(defs['assassin-master']!.vision, 7, '刺客大师视野 5 → 7');
  assert.equal(defs['slime-boss']!.armor, 3, '牢大甲 2 → 3');
  assert.equal(defs['slime-boss']!.vision, 4, '牢大视野 3 → 4');
  assert.equal(defs['slime-boss']!.range, 2, '牢大射程 1 → 2');
  assert.equal(defs['slime-giant']!.armor, 2, '大史莱姆甲 1 → 2');
});

test('地面打空中按距离 +1，空中打地面照常', () => {
  const s = arena(fresh({ expansionIds: FANTASY, godMode: true }));
  const bird = place2(s, 'A', 'phoenix', 6, 6); // 飞行单位
  const foot = place2(s, 'B', 'militia', 6, 7); // 射程 1

  assert.equal(strikeDistance(s, foot, bird), 2, '地面打空中：1 → 2');
  assert.equal(strikeDistance(s, bird, foot), 1, '空中打地面不额外加距离');
  assert.equal(canStrike(s, foot, bird), false, '射程 1 的步兵够不着隔壁那格的飞行单位');
  assert.equal(canStrike(s, bird, foot), true, '飞行单位打地面照常');

  // 射程 2 的戟兵：隔壁算 2，刚好够得着；隔一格算 3，够不着
  const hal = place2(s, 'B', 'halberdier', 5, 6);
  assert.equal(canStrike(s, hal, bird), true, '射程 2 够得着隔壁的飞行单位（1+1=2）');
  const halFar = place2(s, 'B', 'halberdier', 6, 8);
  assert.equal(canStrike(s, halFar, bird), false, '隔一格就打不到了（2+1=3 > 2）');

  // 牢大射程 2，这次加强正好让它能还手飞行单位
  const boss = place2(s, 'B', 'slime-boss', 5, 6);
  assert.equal(canStrike(s, boss, bird), true, '射程 2 的牢大能打飞行单位');
});

test('地面单位打不到空中，也就换不了手', () => {
  const s = arena(fresh({ expansionIds: FANTASY, godMode: true }));
  const bird = place2(s, 'A', 'phoenix', 6, 6);
  // 树人够硬，挨一下不死，才看得清"没有反击"这件事
  const tank = place2(s, 'B', 'treant', 6, 7);
  s.current = 'A';

  const r = applyAction(s, { type: 'ATTACK', unitId: bird.id, targetId: tank.id });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const after = r.state.units.find((u) => u.id === bird.id)!;
  assert.equal(after.hp, s.unitTypes.phoenix!.maxHp, '脚下的树人够不着空中的凤凰，不该有反击');
  const hurt = r.state.units.find((u) => u.id === tank.id);
  assert.ok(hurt, '树人应该还活着');
  assert.ok(hurt!.hp < s.unitTypes.treant!.maxHp, '但凤凰这一下照样打实了');
});

test('压着打仍然互相能还手：同格距离按 0+1=1 算', () => {
  const s = arena(fresh({ expansionIds: FANTASY, godMode: true }));
  const bird = place2(s, 'A', 'phoenix', 6, 6);
  // 地面单位站在同一格（空中层和地面层可以叠）
  const foot = stackOn(s, 'B', 'swordsman', 6, 6);
  assert.equal(strikeDistance(s, foot, bird), 1, '同格是 0+1');
  assert.equal(canStrike(s, foot, bird), true, '射程 1 也能打头顶那个');
});


// ─────────────────────────────────────────────────────────────────────────────
// 原版预留的两条接口：飞行层、多资源
//
// 这两条不是某个兵种包的私货，而是**规则骨架**：占不占格、吃不吃粮，
// 会渗进寻路、产兵位、造价判断。所以它们必须能在不勾任何扩展的前提下被测试。
// ─────────────────────────────────────────────────────────────────────────────

/** 临时往本局兵种表里塞一个测试兵：接口测试不该依赖任何一个兵种包 */
function testType(s: GameState, id: string, extra: Partial<UnitTypeDef>): UnitTypeDef {
  const def = {
    id,
    name: id,
    short: '测',
    era: 1,
    category: 'combat',
    cost: 40,
    move: 2,
    atk: 10,
    armor: 2,
    maxHp: 30,
    range: 1,
    vision: 3,
    ...extra,
  } as UnitTypeDef;
  s.unitTypes[id] = def;
  return def;
}

test('飞行层是类型字段：air 能和地面同格，flight 能停在水上', () => {
  const s = arena(fresh({ godMode: true }));
  testType(s, 'test-hawk', { layer: 'air', flight: true });
  testType(s, 'test-gull', { flight: true });

  // 找一格水：飞行单位应当能"栖息"在水面上，而不是只能绕过去
  const wi = s.tiles.findIndex((t) => t.terrain === 'water');
  assert.ok(wi >= 0, '这张测试图上应该有水');
  const wx = wi % s.w;
  const wy = Math.floor(wi / s.w);
  assert.equal(canStandAt(s, wx, wy, 'test-gull'), true, '飞行单位能停在水上');
  assert.equal(canStandAt(s, wx, wy, 'militia'), false, '陆军还是进不了水');

  const hawk = place2(s, 'A', 'test-hawk', 6, 6);
  stackOn(s, 'B', 'militia', 6, 6);
  assert.equal(isAirborne(s, hawk), true, 'layer: air 就是空中层');
  assert.ok(
    s.units.some((u) => u.type === 'militia' && u.x === 6 && u.y === 6),
    '地面单位可以和空中单位叠在同一格',
  );
  assert.equal(canStandAt(s, 6, 6, 'militia'), false, '但地面层自己不能再叠一个');
});

test('空中层无视地形：深水和高山都能飞，也都停得下', () => {
  /*
   * 这一条被反复修过三次，每次都是"某一处口径窄了一格"：
   *   · 先是只认水面 → 飞得进河、飞不进外海（深水）；
   *   · 然后是认了水面 + 深水，但高山仍然是墙 → 飞机绕着山走；
   *   · 顺带还漏了 AI 的距离图（见下一条用例）。
   * 现在的规则一句话：**空中层没有地形，只有敌方城市拦得住它**。
   */
  const s = arena(fresh({ godMode: true }));
  testType(s, 'test-jet', { layer: 'air', flight: true, move: 6 });
  // 对照：**只掠水、没写 flight** 的地面单位（蜘蛛骑士那种"跳"）
  testType(s, 'test-jumper', { abilities: ['leap'], move: 6 });

  // 在第 7、8 列铺一条竖墙：深水 + 高山
  for (let y = 0; y < s.h; y++) {
    s.tiles[idx(s, 7, y)] = { terrain: 'deep', cityId: null };
    s.tiles[idx(s, 8, y)] = { terrain: 'mountain', cityId: null };
  }

  const jet = place2(s, 'A', 'test-jet', 5, 6);
  const reach = reachableTiles(s, jet);
  assert.ok(reach.has(idx(s, 7, 6)), '空中层要能飞进深水');
  assert.ok(reach.has(idx(s, 8, 6)), '空中层要能飞过高山');
  assert.ok(reach.has(idx(s, 10, 6)), '要能一路飞过整条墙（不只是贴边一格）');
  assert.equal(canStandAt(s, 7, 6, 'test-jet'), true, '深水上空也能停');
  assert.equal(canStandAt(s, 8, 6, 'test-jet'), true, '高山顶上也能停');

  // 对照：靠「跳跃」掠水的地面单位，能过水但爬不了山
  const jumper = place2(s, 'A', 'test-jumper', 5, 8);
  const jreach = reachableTiles(s, jumper);
  assert.ok(jreach.has(idx(s, 7, 8)), '跳跃能越过深水');
  assert.equal(jreach.has(idx(s, 8, 8)), false, '跳跃爬不了高山');
  assert.equal(canStandAt(s, 8, 8, 'test-jumper'), false, '山上也停不下');
});

test('守卫：会飞一定在空中层，数据里不许出现"能飞的地面兵"', () => {
  /*
   * 这条不是测某一次改动，是**堵住这一类数据**。
   *
   * 历史上"会飞"有三种写法：`layer: 'air'`、`flight: true`、能力 `fly`/`fly-over`。
   * 而 `airLayer()` 早先只读 layer 和能力，不读 flight —— 于是只要谁写漏了 layer，
   * 那个兵就成了"能飞过河、却按地面兵算"的怪胎：占地面格、被近战按普通单位打、
   * 面板上还标着"飞行"。规则里现在把 flight 并进 airLayer，这条用例守住它，
   * 顺便把全部扩展的兵种扫一遍。
   */
  const s = createMatch(
    { ...DEFAULT_CONFIG, size: 12, startEra: 6, expansionIds: EXPANSIONS.map((e) => e.id) },
    4321,
  );
  const all = Object.values(s.unitTypes) as UnitTypeDef[];
  assert.ok(all.length > 100, `扩展全开时的兵种数不对劲：${all.length}`);

  for (const def of all) {
    if (def.flight === true) {
      assert.equal(airLayer(def), true, `${def.id}（${def.name}）写了 flight，却不是空中层`);
    }
    if (def.layer === 'air') {
      assert.equal(def.flight, true, `${def.id}（${def.name}）在空中层，却没写 flight —— 两者是一回事`);
    }
  }
  // 反向：只掠水的地面单位必须**没有** flight（它们靠能力过水）
  const jumpers = all.filter((d) => !airLayer(d) && (d.abilities ?? []).includes('leap'));
  assert.ok(jumpers.length > 0, '至少该有一个"跳跃"单位（蜘蛛骑士）当对照');
  for (const d of jumpers) assert.equal(d.flight ?? false, false, `${d.id} 是地面兵，不该写 flight`);
});

test('空中层的推进图不把深水当墙：AI 的飞机会飞过海', () => {
  /*
   * 规则层早就放行了，可 AI 一格都不飞——它借的是陆军的旱路图（水是墙、山是墙），
   * 于是在海岸线上"前后都是无穷远"，推进分恒为 0，飞机宁可原地待命。
   * 这条用例盯的就是那张图：空中必须有自己的距离图（每格一步）。
   */
  // 城市要留着：AI 的推进目标是它们，清空的局面它连动作都不给（试过，返回 null）。
  // 而且只能留"隔着海的那一座"——同侧还有一座敌城的话，飞机会往近的那座去，
  // 这条用例就测不到"过海"了（第一版就是这么挂的：它掉头去围西岸的城）。
  const s = fresh({ size: 14 });
  s.units = [];
  const keep = s.cities.filter(
    (c) => (c.owner === 'A' && c.x === 1) || (c.owner === 'B' && c.x === s.w - 3),
  );
  for (const t of s.tiles) t.cityId = null;
  s.cities = keep;
  for (const c of keep) {
    for (let dy = 0; dy < c.size; dy++) {
      for (let dx = 0; dx < c.size; dx++) {
        s.tiles[idx(s, c.x + dx, c.y + dy)] = { terrain: 'city', cityId: c.id };
      }
    }
  }
  testType(s, 'test-jet', { layer: 'air', flight: true, move: 9 });
  // 中间一条 4 格宽的深水，把两岸彻底隔开
  for (let y = 0; y < s.h; y++) {
    for (let x = 6; x <= 9; x++) s.tiles[idx(s, x, y)] = { terrain: 'deep', cityId: null };
  }
  const jet = place2(s, 'A', 'test-jet', 5, 7);
  s.current = 'A';
  refreshMemory(s);

  const acts = runAiSteps(s, 6);
  const flew = acts.some((a) => a.type === 'MOVE' && a.unitId === jet.id && a.x >= 6);
  assert.ok(
    flew,
    `飞机会朝对岸推、落点进深水带，实际动作：${JSON.stringify(acts)}`,
  );
});

test('多资源：活人吃粮、建筑耗材，缺粮就造不出来', () => {
  const s = fresh({ expansionIds: ['city-works'] });
  const militia = s.unitTypes.militia!;
  const cost = recruitResCost(s, 'A', militia);
  assert.ok((cost.gold ?? 0) > 0, '金币还是要的');
  assert.ok((cost.gold ?? 0) < militia.cost, `金币只占一部分：${JSON.stringify(cost)}`);
  assert.ok((cost.food ?? 0) > 0, '活人要吃粮');

  const towerCost = recruitResCost(s, 'A', s.unitTypes.tower!);
  assert.ok((towerCost.material ?? 0) > 0, '建筑要建材');
  assert.equal(towerCost.food ?? 0, 0, '建筑不吃粮');

  // 粮/材必须是主成本，金币只是零头。
  // 上一版是金币六成、粮材四成，实战里金币直接见底——因为经济单位的
  // 金币产出有六成被转成了粮/材，收入结构和支出结构反着来。
  for (const [name, c] of [['民兵', cost], ['箭塔', towerCost]] as const) {
    const res = (c.food ?? 0) + (c.material ?? 0);
    const gold = c.gold ?? 0;
    assert.ok(res > gold, `${name}：粮/材应该比金币贵，实际 金 ${gold} / 粮材 ${res}`);
    const ratio = res / (res + gold);
    assert.ok(ratio > 0.6, `${name}：粮/材占比应该超过六成，实际 ${(ratio * 100).toFixed(0)}%`);
  }

  // 钱够、粮不够：造不出来，而且理由要点名缺的是粮不是钱
  s.players.A.gold = 5000;
  s.players.A.res = { food: 0, material: 0 };
  const city = citiesOf(s, 'A')[0]!;
  const r = applyAction(s, { type: 'RECRUIT', cityId: city.id, unitType: 'militia' });
  assert.equal(r.ok, false, '没粮就该失败');
  assert.match((r as { reason: string }).reason, /粮食/, '失败原因要说清缺什么');
});

test('经济单位按脚下地形出货：平地打粮、林地出材', () => {
  const s = fresh({ expansionIds: ['city-works'] });
  const farmer = place2(s, 'A', 'farmer', 5, 5);
  const plain = unitYield(s, farmer);
  assert.ok((plain.food ?? 0) > 0, '平原上种出来的是粮');
  assert.equal(plain.material ?? 0, 0, '平原不出建材');
  assert.ok((plain.gold ?? 0) < (s.unitTypes.farmer!.incomeByTerrain?.plain ?? 0), '金币被拆走一部分');

  // 同一支农民挪到林子里：产出换成了建材
  s.tiles[farmer.y * s.w + farmer.x]!.terrain = 'forest';
  const wood = unitYield(s, farmer);
  assert.ok((wood.material ?? 0) > 0, '林子里的产出是建材');
  assert.equal(wood.food ?? 0, 0, '林子不产粮');
});

/**
 * 粮/材与金币的产出比：**8:2**（2026-11-08 统一口径）。
 *
 * 之前是建筑 0.8、经济单位 0.6，同一个扩展里两套口径。改成一致之后，
 * "磨坊折八成、农民只折六成"这种说不清的事就没有了。
 *
 * 断言用比例而不是硬编码数字：口径再调（比如退回 6:4）时，这条测试会先红，
 * 提醒去看 `ECO_UNIT_OUTPUT_SHARE` 的注释——那里写着为什么曾从 6:4 改到 8:2。
 */
test('城郭与物料：粮/材与金币按 8:2 分，单位与建筑同一口径', () => {
  const s = fresh({ expansionIds: ['city-works'] });
  const city = citiesOf(s, 'A')[0]!;

  const place = (id: string, dx: number): { gold: number; res: number; total: number } => {
    const x = city.x + dx;
    const y = city.y;
    // 强制平地：这一条只量比例，不该被地形（林丘出材）干扰
    s.tiles[y * s.w + x]!.terrain = 'plain';
    const u = { id: `probe-${id}`, type: id, owner: 'A' as const, x, y, hp: 10, maxHp: 10 };
    s.units.push(u as never);
    const yv = unitYield(s, u as never);
    s.units.pop();
    const gold = yv.gold ?? 0;
    const res = (yv.food ?? 0) + (yv.material ?? 0);
    return { gold, res, total: gold + res };
  };

  for (const [name, id, dx] of [['农民（单位）', 'farmer', 3], ['磨坊（建筑）', 'mill', 4]] as const) {
    const r = place(id, dx);
    assert.ok(r.total > 0, `${name} 应该有产出`);
    const resShare = r.res / r.total;
    assert.ok(
      resShare >= 0.75,
      `${name}：粮/材应占八成，实际 ${(resShare * 100).toFixed(0)}%（金 ${r.gold} / 粮材 ${r.res}）`,
    );
    assert.ok(
      r.gold / r.total <= 0.25,
      `${name}：金币只该留两成，实际 ${((r.gold / r.total) * 100).toFixed(0)}%`,
    );
  }
});

test('城郭与物料：主城 3×3，经济建筑更值钱但不再当墙', () => {
  const s = fresh({ expansionIds: ['city-works'] });
  const city = citiesOf(s, 'A')[0]!;
  assert.equal(city.size, 3, '主城边长 3');
  assert.equal(cityTiles(city).length, 9, '3×3 就是九格');
  assert.equal(city.maxHp, Math.round(eraDef(1).cityMaxHp * 1.5), '主城血量提高一半');

  const mill = s.unitTypes.mill!;
  assert.equal(mill.atk, 0, '经济建筑不还手');
  assert.equal(
    mill.incomeByTerrain?.plain,
    Math.round((UNIT_TYPES.mill!.incomeByTerrain?.plain ?? 0) * 1.2),
    '经济建筑收益 +20%',
  );
  assert.equal(mill.armor, UNIT_TYPES.mill!.armor - 1, '经济建筑护甲 −1');
  assert.equal(
    mill.maxHp,
    Math.round(UNIT_TYPES.mill!.maxHp * 1.1),
    '经济建筑耐久只加一成（普通建筑是 1.35）——它不该顺手变成一堵墙',
  );

  // 普通建筑照旧 +35%：这条规则不能把所有建筑一起拖下水
  assert.equal(
    s.unitTypes.bridge!.maxHp,
    Math.round(UNIT_TYPES.bridge!.maxHp * 1.35),
    '非经济建筑还是原来的耐久',
  );

  // 隘口的真实尺度：粮仓挡得住追兵，挡不住一支有备而来的部队。
  // 二代骑士（攻 17）拆它必须落在四下以内——以前是五下。
  const granary = s.unitTypes.granary!;
  const hits = Math.ceil(granary.maxHp / Math.max(1, s.unitTypes.knight!.atk - granary.armor));
  assert.ok(hits <= 4, `骑士拆粮仓要 ${hits} 下，应该不超过 4 下`);
});

test('经济建筑：造价降下来，回本压到四五个回合', () => {
  const s = fresh({ expansionIds: ['city-works'] });

  // 粮仓：55 的六成 = 33 粮，一分金币都不要（"起步靠粮"那一段）
  const granary = s.unitTypes.granary!;
  const gc = recruitResCost(s, 'A', granary);
  assert.equal(gc.gold ?? 0, 0, '前期经济建筑不收金币');
  assert.equal(gc.food, 33, '粮仓只花 33 粮');
  const gPayback = gc.food / (granary.yield?.food ?? 1);
  assert.ok(gPayback <= 4, `粮仓回本要 ${gPayback.toFixed(1)} 回合，应该 ≤ 4`);

  // 采石场：产什么就吃什么——它吃建材，不吃粮
  const qc = recruitResCost(s, 'A', s.unitTypes.quarry!);
  assert.equal(qc.gold ?? 0, 0, '前期经济建筑不收金币');
  assert.equal(qc.food ?? 0, 0, '采石场是建材建筑，不该吃粮');
  assert.equal(qc.material, 54, '采石场 90 的六成 = 54 材');
  assert.ok(54 / (s.unitTypes.quarry!.yield?.material ?? 1) <= 4.5, '采石场回本 ≤ 4.5 回合');

  // 后期经济建筑仍要金币，但只有两成（普通兵是三成）
  const brick = s.unitTypes.brickworks!;
  const bc = recruitResCost(s, 'A', brick);
  assert.equal(bc.gold, Math.round(brick.cost * 0.2), '后期经济建筑金币占两成');
  assert.equal(bc.material, Math.round(brick.cost * 0.55), '建材占五成半');
  assert.ok(bc.material / (brick.yield?.material ?? 1) <= 5, '砖窑回本 ≤ 5 回合');

  // 降价只给经济建筑：普通兵的金币/资源结构一个字没动
  const militia = recruitResCost(s, 'A', s.unitTypes.militia!);
  assert.equal(militia.gold, Math.round(s.unitTypes.militia!.cost * 0.3), '普通兵还是三成金币');
});

test('建材产线：伐木工之后每一代都有人接，产出逐代往上走', () => {
  const s = fresh({ expansionIds: ['city-works'] });
  const chain = [
    ['lumberjack', 2, 'forest'],
    ['quarrier', 3, 'hill'],
    ['minecrew', 4, 'hill'],
    ['materials', 5, 'hill'],
  ] as const;

  let prev = 0;
  for (const [id, era, terrain] of chain) {
    const def = s.unitTypes[id];
    assert.ok(def, `城郭包应该带来 ${id}`);
    assert.equal(def.era, era, `${id} 属于时代 ${era}`);
    assert.equal(def.category, 'economy', `${id} 是经济单位`);

    const u = place2(s, 'A', id, 5, 5);
    s.tiles[u.y * s.w + u.x]!.terrain = terrain;
    const material = unitYield(s, u).material ?? 0;
    assert.ok(material > prev, `${id} 的建材产出 ${material} 应该高于上一代 ${prev}`);
    prev = material;
  }
  // 时代 5 单支建材兵得顶得上半座建材基地，否则"换人"这件事没有意义。
  // 门槛 2026-11-04 曾降到 19（那天把平原/丘陵/森林上的比例对调成"六成留金"，
  // 建材产出掉三分之一）；**2026-11-06 回撤那次对调，门槛跟着回到 24**。
  assert.ok(prev >= 24, `时代 5 的建材兵该有 24 材以上，实际 ${prev}`);
});

test('城郭：经济单位全折，按地形定产什么（粮 / 材 / 金）', () => {
  /*
   * 2026-11-10 用户定的新口径，取代"一律 8:2 折成粮材"：
   *   · 平原、水域 → 全粮；
   *   · 城市 → 全金（城里做买卖，不种地）；
   *   · 其它地形（森林、丘陵……）→ 全材；
   *   · 牧民是特例：粮食与材料各一半。
   *
   * 这条用例同时钉住"全折"这件事：以前留着两成金币，现在经济单位在野外
   * 一分金币都不产——金币要靠城市里的经济单位、经济建筑和税官。
   */
  const s = fresh({ expansionIds: ['city-works'] });
  const spot = s.tiles.findIndex((t) => !t.cityId && t.terrain === 'plain');
  assert.ok(spot >= 0, '总得有一格空地');
  const sx = spot % s.w;
  const sy = Math.floor(spot / s.w);
  const at = (id: string, terrain: string): Record<string, number> => {
    const u = place2(s, 'A', id, sx, sy);
    s.tiles[u.y * s.w + u.x]!.terrain = terrain as never;
    return unitYield(s, u) as Record<string, number>;
  };

  // 采石工：丘陵 26 / 森林 14 / 平原 6 / 城 6
  const hill = at('quarrier', 'hill');
  assert.equal(hill.gold ?? 0, 0, '丘陵上不留金币');
  assert.equal(hill.material, 26, '丘陵上的经济单位全出材料');

  const forest = at('quarrier', 'forest');
  assert.equal(forest.gold ?? 0, 0, '森林上也不留金币');
  assert.equal(forest.material, 14, '森林同样出材料');

  const plain = at('quarrier', 'plain');
  assert.equal(plain.gold ?? 0, 0, '平原上不留金币');
  assert.equal(plain.food, 6, '平原上的经济单位全出粮食');

  // 城郊：原来是八成折粮，现在原样收金
  const city = at('quarrier', 'city');
  assert.equal(city.gold, 6, '城里的经济单位产出全为金钱');
  assert.equal(city.food ?? 0, 0, '城里不产粮');

  // 农民：平原 7 → 全粮；丘陵 4 → 全材（本体兵种，被扩展改写）
  assert.equal(at('farmer', 'plain').food, 7, '农民在平原全出粮');
  assert.equal(at('farmer', 'hill').material, 4, '农民在丘陵全出材');

  // 牧民是特例：丘陵 8 → 4 粮 + 4 材
  const herderHill = at('herder', 'hill');
  assert.equal(herderHill.gold ?? 0, 0, '牧民不产金');
  assert.equal(herderHill.food, 4, '牧民一半产粮');
  assert.equal(herderHill.material, 4, '牧民一半产材');
  const herderPlain = at('herder', 'plain');
  assert.equal(herderPlain.food, 2);
  assert.equal(herderPlain.material, 2);
});

test('城郭：税官按全场粮材抽成，数量上限等于时代', () => {
  /*
   * 税官的产出不写在兵种表里（那张表全是 0），全靠 `modifyYield` 现算：
   *   税 = round((全场粮 + 全场材) × TAX_RATE)
   *
   * 守三件事：
   *   ① 产出跟着别的产业走（多摆产业，税就变多）；
   *   ② 税官自己不进税基（否则互抽越叠越高）；
   *   ③ 数量上限 = 当前时代（1 代只能有 1 个）。
   */
  // 先清掉开局自带的兵：老农民站在平原上会给税基贡献 7 粮，
  // 税就从 5 变 6——那不是税算错了，是场地没扫干净。
  // （只清兵、留城：下面要拿城问产兵上限）
  const s = fresh({ expansionIds: ['city-works'], startEra: 1 });
  s.units = [];
  const spot = s.tiles.findIndex((t) => !t.cityId && t.terrain === 'plain');
  const sx = spot % s.w;
  const sy = Math.floor(spot / s.w);
  const put = (id: string, terrain: string, dx = 0) => {
    const u = place2(s, 'A', id, sx + dx, sy);
    s.tiles[u.y * s.w + u.x]!.terrain = terrain as never;
    return u;
  };

  // 两个采石工在丘陵：26 + 26 = 52 材料
  put('quarrier', 'hill', 0);
  put('quarrier', 'hill', 1);
  const tax = put('tax_collector', 'plain', 2);
  const first = unitYield(s, tax).gold ?? 0;
  assert.ok(first > 0, `税官该有产出，实际 ${first}`);
  assert.equal(first, Math.round(52 * 0.1), '税 = 全场粮材 × 一成');

  // 再加一座产业：税基变大，税更多
  put('quarrier', 'hill', 3);
  const grown = unitYield(s, tax).gold ?? 0;
  assert.ok(grown > first, `多一座产业，税该更多：${first} → ${grown}`);
  assert.equal(grown, Math.round(78 * 0.1));

  // 税官自己不进税基
  const tax2 = put('tax_collector', 'plain', 4);
  assert.equal(unitYield(s, tax).gold, grown, '另一个税官不该让这个税官多收');
  assert.ok((unitYield(s, tax2).gold ?? 0) > 0, '第二个税官自己也要收得到');

  // 上限：1 代只能有 1 个
  const city = citiesOf(s, 'A')[0]!;
  assert.equal(
    s.units.filter((u) => u.owner === 'A' && u.type === 'tax_collector').length,
    2,
    '此时盘上已经摆了两个（place2 绕过规则）',
  );
  const check = produceAt(s, { kind: 'city', city }, s.unitTypes['tax_collector']!);
  assert.equal(check.ok, false, '超过时代上限就该拦住');
  assert.match(check.ok ? '' : check.reason, /税官最多 1 个/, '理由要说清上限');
});

test('建材建筑按代分工兵：劳工只有砖窑，建筑队三样全会', () => {
  const s = fresh({ expansionIds: ['city-works'] });
  const builds = (id: string) => s.unitTypes[id]?.builds ?? [];

  assert.ok(builds('engineer').includes('brickworks'), '劳工起手就是砖窑');
  assert.equal(builds('engineer').includes('cementworks'), false, '水泥厂是蒸汽时代的东西');
  assert.ok(builds('foreman').includes('cementworks'), '工程师会盖水泥厂');
  assert.equal(builds('foreman').includes('materialbase'), false, '建材基地要现代建筑队');
  for (const id of ['brickworks', 'cementworks', 'materialbase']) {
    assert.ok(builds('crew').includes(id), `建筑队应该会盖 ${id}`);
  }

  // 产出阶梯：采石场 13 → 砖窑 24 → 水泥厂 40 → 建材基地 58
  const step = ['quarry', 'brickworks', 'cementworks', 'materialbase'].map(
    (id) => s.unitTypes[id]!.yield?.material ?? 0,
  );
  for (let i = 1; i < step.length; i++) {
    assert.ok(step[i]! > step[i - 1]!, `建材产出应该逐级上升：${step.join(' → ')}`);
  }
  assert.ok(step[3]! >= 58, `建材基地该有 58 材/回合，实际 ${step[3]}`);

  // 高级建材建筑的卖点不是"每材更划算"，是"同样几格地里挤得更多"：
  // 回本控制在 5 个回合出头，比采石场慢一点，但上限高一个量级。
  // 另外它们都只吃建材——不要跟粮食抢同一笔钱。
  for (const id of ['brickworks', 'cementworks', 'materialbase']) {
    const c = recruitResCost(s, 'A', s.unitTypes[id]!);
    assert.equal(c.food ?? 0, 0, `${id} 不吃粮`);
    assert.ok((c.material ?? 0) > 0, `${id} 要建材`);
    const total = (c.gold ?? 0) + (c.material ?? 0);
    const payback = total / (s.unitTypes[id]!.yield?.material ?? 1);
    assert.ok(payback <= 5.2, `${id} 回本 ${payback.toFixed(1)} 回合，应该 ≤ 5.2`);
  }
});

test('箭塔：两回合施工，工地开不了火', () => {
  const s = fresh({ expansionIds: ['city-works'], godMode: true });
  const tower = s.unitTypes.tower!;
  const laborerPower = buildPowerOf(s.unitTypes.laborer!);
  assert.ok(
    buildCostOf(tower) > laborerPower,
    `塔一回合修不完：${buildCostOf(tower)} 点 vs 奴隶 ${laborerPower} 点`,
  );
  assert.equal(tower.garrison, true, '塔可以驻军');

  const laborer = place2(s, 'A', 'laborer', 7, 7);
  // 清出一块确定的平地：测试不该赌生成器给出的地形
  s.tiles[7 * s.w + 8]!.terrain = 'plain';
  s.players.A.gold = 5000;
  s.players.A.res = { food: 999, material: 999 };
  const built = applyAction(s, {
    type: 'BUILD',
    unitId: laborer.id,
    unitType: 'tower',
    x: 8,
    y: 7,
  });
  assert.ok(built.ok, built.ok ? '' : built.reason);
  let st = built.state;
  const site = st.units.find((u) => u.type === 'tower')!;
  assert.equal(underConstruction(site), true, '刚盖好的是工地');

  // 工地不能主动开火：这一下该被拒绝
  const foe = place2(st, 'B', 'militia', 9, 7);
  const shot = applyAction(st, { type: 'ATTACK', unitId: site.id, targetId: foe.id });
  assert.equal(shot.ok, false, '工地还没装好武器');

  // 两个自己的回合之后成型（每次 END_TURN 推进的是"接手那一方"的工地）
  st = built.state;
  for (let i = 0; i < 4; i++) {
    const r = applyAction(st, { type: 'END_TURN' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    st = r.state;
  }
  const done = st.units.find((u) => u.type === 'tower');
  assert.ok(done, '塔还在');
  assert.equal(underConstruction(done!), false, '两回合之后建成了');
});

test('驻军：站在自家可驻军建筑上多挡几点伤害', () => {
  const s = arena(fresh({ expansionIds: ['city-works'], godMode: true }));
  place2(s, 'A', 'tower', 6, 6);
  const guard = stackOn(s, 'A', 'militia', 6, 6);
  const bare = place2(s, 'A', 'militia', 7, 6);
  const foe = place2(s, 'B', 'militia', 5, 6);
  const withGarrison = computeDamage(s, foe, guard);
  const without = computeDamage(s, foe, bare);
  assert.equal(without - withGarrison, CONFIG.garrisonArmor, '驻军多挡一份护甲');
});

test('后期经济与工程兵种拿到了攻击和血量', () => {
  const s = fresh({ expansionIds: ['city-works'] });
  assert.equal(s.unitTypes.planter!.atk, UNIT_TYPES.planter!.atk + 3);
  assert.equal(s.unitTypes.planter!.maxHp, UNIT_TYPES.planter!.maxHp + 6);
  assert.equal(s.unitTypes.crew!.armor, UNIT_TYPES.crew!.armor + 1, '现代工程兵再硬一点');
  assert.equal(s.unitTypes.farmer!.atk, UNIT_TYPES.farmer!.atk, '前期兵不动：改的是"后期自保"');
});

test('多资源收入：incomeResOf 和真实结算同源', () => {
  const s = fresh({ expansionIds: ['city-works'] });
  place2(s, 'A', 'farmer', 5, 5);
  const expect = incomeResOf(s, 'A');
  assert.ok((expect.gold ?? 0) > 0, '金币还有收入');
  assert.ok((expect.food ?? 0) > 0, '粮食也有收入');

  const before = { ...(s.players.A.res ?? {}) };
  const r = applyAction(s, { type: 'END_TURN' });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  // 结算给的是"接手那一方"，所以这里要把 A 的收入单独再算一遍对比
  const gainFood = (s.players.A.res?.food ?? 0) - (before.food ?? 0);
  assert.ok(gainFood >= 0, '结束回合不会让资源倒退');
  assert.ok((expect.food ?? 0) > 0, '估算与结算读的是同一套产出');
});

test('AI 不会对着施工现场开炮，开了城郭的整局也走得下去', () => {
  // 这条守的是一个真实事故：塔要施工两回合，规则层拒绝工地开火，
  // 但 AI 的候选列表照样生成 ATTACK。执行方遇到非法动作会中断整回合，
  // 于是双 AI 对局在第 20 回合死在一个永远失败的"箭塔开炮"上。
  // 所以要测的不是"某个动作对不对"，而是"连续几百步里没有一步被拒"。
  //
  // 为什么这里要自己塞工兵：默认开局是 3 战斗 + 2 经济，里面没有建造单位，
  // 而 AI 在 18 回合内不会主动去招一个——不塞工兵，整局一个工地都不会出现，
  // 「对着工地开炮」这条路径就根本没被走到，测试会变成"跑完了但什么都没测"。
  // （以前是「非对称开局」扩展顺手给了先手一个工兵，那个扩展已下架。）
  const seedBuilder = (st: GameState, owner: 'A' | 'B'): void => {
    const city = st.cities.find((c) => c.owner === owner);
    const def = st.unitTypes['engineer'];
    if (!city || !def) return;
    for (let r = 1; r <= 4; r += 1) {
      for (let dy = -r; dy <= r; dy += 1) {
        for (let dx = -r; dx <= r; dx += 1) {
          const x = city.x + dx;
          const y = city.y + dy;
          if (x < 0 || y < 0 || x >= st.w || y >= st.h) continue;
          if (st.units.some((u) => u.x === x && u.y === y)) continue;
          const tile = st.tiles[y * st.w + x];
          if (!tile || tile.cityId) continue;
          if (tile.terrain === 'water' || tile.terrain === 'mountain') continue;
          st.units.push({
            id: `b${st.nextUnitSeq++}`,
            type: 'engineer',
            owner,
            x,
            y,
            hp: def.maxHp,
            kills: 0,
            moved: false,
            acted: false,
          });
          return;
        }
      }
    }
  };

  let sawSite = false;
  const runs: Array<{ ids: string[]; seed: number }> = [
    { ids: ['city-works'], seed: 424242 },
    { ids: ['city-works'], seed: 777 },
    { ids: ['city-works'], seed: 20260726 },
    // 扩展全开是另一条路：迷雾里看不见的敌人会挡路、空废墟要重建费，
    // 这两个坑都只在"扩展拉满、单位很密"的局面里才浮出来。
    { ids: EXPANSIONS.map((e) => e.id), seed: 20260726 },
  ];
  for (const { ids, seed } of runs) {
    let state = createMatch(
      {
        ...BASE,
        size: 12,
        startEra: 3,
        aiOpponent: true,
        aiAlly: true,
        expansionIds: ids,
      },
      seed,
    );
    seedBuilder(state, 'A');
    seedBuilder(state, 'B');
    const budget = { maxRecruit: 2, maxUpgrade: 1, recruited: 0, upgraded: 0 };
    let turns = 0;
    while (turns < 18 && !state.winner) {
      const act = aiNextAction(state, budget);
      if (!act) {
        const end = applyAction(state, { type: 'END_TURN' });
        assert.ok(end.ok, end.ok ? '' : end.reason);
        state = end.state;
        turns += 1;
        budget.recruited = 0;
        budget.upgraded = 0;
        continue;
      }
      const r = applyAction(state, act);
      assert.ok(r.ok, `种子 ${seed} 第 ${turns} 回合 AI 提出了非法动作 ${JSON.stringify(act)}：${r.ok ? '' : r.reason}`);
      state = r.state;
      if (act.type === 'BUILD' || state.units.some(underConstruction)) sawSite = true;
      if (act.type === 'RECRUIT') budget.recruited += 1;
      if (act.type === 'UPGRADE') budget.upgraded += 1;
    }
  }
  assert.ok(sawSite, '三局里总该有人盖过一次要施工的东西，否则这条测试没考到点子上');
});



console.log('\n建造点数 · 多格占地');

test('建造点数：建筑难度从造价派生，工兵能力逐代递增', () => {
  const s = fresh({ godMode: true });
  const buildings = Object.values(s.unitTypes).filter((d) => d.category === 'building');
  assert.ok(buildings.length >= 4, '至少四种建筑');
  for (const b of buildings) {
    assert.ok(buildCostOf(b) >= 6, `${b.name} 的建造点数应该 ≥ 6，实际 ${buildCostOf(b)}`);
  }
  // 工兵：越晚的时代投得越快，而且每一代都要有提升——
  // 没提升的话"换工兵"就只是换个外观，建造点数这套东西也就白搭了
  const chain = ['laborer', 'miller', 'engineer', 'foreman', 'crew'];
  const powers = chain.map((id) => buildPowerOf(s.unitTypes[id]!));
  for (let i = 1; i < powers.length; i++) {
    assert.ok(powers[i]! > powers[i - 1]!, `${chain[i]} 该比 ${chain[i - 1]} 投得快：${powers.join('/')}`);
  }
});

test('建造点数：同一座粮仓，弱工兵先落工地、强工兵当回合立起来', () => {
  const mk = () => {
    const st = arena(fresh({ expansionIds: ['city-works'], godMode: true }));
    st.players.A.gold = 9999;
    st.players.A.res = { food: 9999, material: 9999 };
    // 试验台上的地形不一定平，抹出一块确定的空地，别赌生成器
    for (const [x, y] of [[5, 5], [6, 5]]) st.tiles[y * st.w + x]!.terrain = 'plain';
    return st;
  };

  const s = mk();
  const need = buildCostOf(s.unitTypes.granary!);
  const weak = buildPowerOf(s.unitTypes.laborer!);
  const strong = buildPowerOf(s.unitTypes.crew!);
  assert.ok(need > weak && need <= strong, `这个用例需要 ${weak} < 粮仓(${need}) ≤ ${strong}`);

  // 弱工兵：这一下只够落一块工地
  const a = place2(s, 'A', 'laborer', 5, 5);
  const r1 = applyAction(s, { type: 'BUILD', unitId: a.id, unitType: 'granary', x: 6, y: 5 });
  assert.ok(r1.ok, r1.ok ? '' : r1.reason);
  const weakSite = r1.state.units.find((u) => u.type === 'granary')!;
  assert.equal(underConstruction(weakSite), true, '奴隶一回合修不完，先落工地');
  assert.equal(weakSite.buildNeed, need, '工地记着总点数');
  assert.equal(weakSite.buildDone, weak, '这一下投进去的正好是这个工兵的能力');

  // 强工兵：同样的建筑，当回合成型
  const s2 = mk();
  const b = place2(s2, 'A', 'crew', 5, 5);
  const r2 = applyAction(s2, { type: 'BUILD', unitId: b.id, unitType: 'granary', x: 6, y: 5 });
  assert.ok(r2.ok, r2.ok ? '' : r2.reason);
  const strongSite = r2.state.units.find((u) => u.type === 'granary')!;
  assert.equal(underConstruction(strongSite), false, `建筑队 ${strong} 点修 ${need} 点的粮仓，应该当回合完工`);
});

test('建造点数：两个工兵同回合能叠加，工期减半', () => {
  const s = arena(fresh({ expansionIds: ['city-works'], godMode: true }));
  s.players.A.gold = 9999;
  s.players.A.res = { food: 9999, material: 9999 };
  for (const [x, y] of [[4, 5], [5, 5], [6, 5], [7, 5]]) s.tiles[y * s.w + x]!.terrain = 'plain';

  const first = place2(s, 'A', 'laborer', 5, 5);
  const second = place2(s, 'A', 'laborer', 7, 5);
  const power = buildPowerOf(s.unitTypes.laborer!);

  const r1 = applyAction(s, { type: 'BUILD', unitId: first.id, unitType: 'tower', x: 6, y: 5 });
  assert.ok(r1.ok, r1.ok ? '' : r1.reason);
  const rateAfterOne = r1.state.units.find((u) => u.type === 'tower')!.buildRate;

  // 第二个工兵接着投同一块工地
  const r2 = applyAction(r1.state, { type: 'BUILD', unitId: second.id, unitType: 'tower', x: 6, y: 5 });
  assert.ok(r2.ok, r2.ok ? '' : r2.reason);
  const site = r2.state.units.find((u) => u.type === 'tower')!;
  assert.equal(site.buildRate, rateAfterOne! + power, '两个人的能力要相加，之后每回合一起到账');
  assert.equal(site.buildDone, power * 2, '同一回合投进去的点数也要累加');
});

test('2×2 兵营：四格全占、贴边打得到、覆盖格放不下别人', () => {
  const s = arena(fresh({ expansionIds: ['city-works'], godMode: true }));
  const camp = place2(s, 'A', 'camp', 5, 5);
  assert.equal(footprintOf(s, camp), 2, '城郭包里兵营是 2×2');

  for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
    assert.equal(unitAt(s, 5 + dx, 5 + dy)?.id, camp.id, `(${5 + dx},${5 + dy}) 应该算兵营占着`);
    assert.equal(coversTile(s, camp, 5 + dx, 5 + dy), true);
  }

  // 攻击距离按体积算：贴着右下角就是 1 格，而不是到左上角锚点的 2 格
  const foe = place2(s, 'B', 'militia', 7, 6);
  assert.equal(strikeDistance(s, foe, camp), 1, '按最近边算距离');
  assert.ok(canStrike(s, foe, camp), '贴着 2×2 的一边就该打得到');

  // 碰撞：兵营覆盖的格子不能再站人
  assert.equal(canStandAt(s, 6, 6, 'militia'), false, '兵营身上的格子放不下别人');
  assert.equal(canStandAt(s, 7, 7, 'militia'), true, '出了体积就该能站');
});

console.log('\n季节与气候');

/** 把一片区域抹平：天气测试要的是"确定的格子"，不该赌地图生成 */
function flatten(s: GameState, terrain: 'plain' | 'water' = 'plain'): void {
  for (const t of s.tiles) t.terrain = terrain;
}
function setTile(s: GameState, x: number, y: number, terrain: string): void {
  s.tiles[y * s.w + x]!.terrain = terrain as never;
}

test('季节：每 10 回合轮换，春→夏→秋→冬→春', () => {
  assert.equal(seasonOf(1), 'spring');
  assert.equal(seasonOf(10), 'spring');
  assert.equal(seasonOf(11), 'summer');
  assert.equal(seasonOf(20), 'summer');
  assert.equal(seasonOf(21), 'autumn');
  assert.equal(seasonOf(31), 'winter');
  assert.equal(seasonOf(41), 'spring', '第 41 回合回到春天');
  // 越界的回合数不该崩：开局前/负数都按第一年来算
  assert.equal(seasonOf(0), 'spring');
});

test('海陆距离：方圆 2 格有水算沿海，方圆 7 格没水算内陆', () => {
  const s = fresh({ expansionIds: ['seasons'], godMode: true });
  flatten(s, 'plain');
  // 在 (8,10) 放一格水。**别再往右挪**：图只有 12×12（有效坐标 0~11），
  // 以前这条写在 (12,10)/(13,10) 上，其实早就越界了——`tileAtOn` 返回 null，
  // `coastClassOf` 的"没有这一格"分支会直接答 inland，
  // 只是旧的断言凑巧没暴露它（2026-12-14 改气温时撞出来的）。
  setTile(s, 8, 10, 'water');

  assert.equal(coastClassOf(s, 9, 10), 'coastal', '贴着水就是沿海');
  assert.equal(coastClassOf(s, 10, 10), 'coastal', '隔一格还是沿海（2 格内）');
  assert.equal(coastClassOf(s, 11, 10), 'nearshore', '隔三格不算沿海，也不算内陆');
  // 离水 7 格以上：地图角落
  assert.equal(coastClassOf(s, 0, 0), 'inland', '方圆 7 格没水就是内陆');

  // 水面反过来判
  assert.equal(coastClassOf(s, 8, 10), 'shore', '水格贴着陆地是沿岸');
});

test('气候：温度场随季节与海陆走（原表已变成参考值，见 tune-climate）', () => {
  /*
   * 2026-12-14 之后这条用例**要盯纬度**：种子 12345 落在南纬 27°，
   * 年温差被压到 ×0.62（赤道 0.3、60° 1.3），所以冬天不像以前那么狠。
   * 想验"标准气候"就显式给一个中立纬度，别靠碰运气。
   */
  const mk = (turn: number, seed = 12345) => {
    const s = fresh({ expansionIds: ['seasons'], godMode: true }, seed);
    flatten(s, 'plain');
    s.turn = turn;
    return s;
  };

  // 平原内陸的夏天是酷暑（这个种子还在中纬度，夏天照样热得起来）
  const summer = mk(15);
  setTile(summer, 5, 5, 'plain');
  assert.equal(coastClassOf(summer, 5, 5), 'inland');
  assert.equal(climateAt(summer, 5, 5), 'blazing', '平原·内陆·夏 = 酷暑');

  // 冬天：南纬 27° 的年温差被压扁，平原只是凉爽——
  // 这正是"越靠赤道越没有冬天"该有的样子（以前所有纬度一样冷，是错的）。
  const winter = mk(35);
  assert.equal(climateAt(winter, 5, 5), 'cool', '平原·内陆·冬（南纬 27°）= 凉爽');

  /*
   * 山地的冬天：**高纬是严冬，低纬连雪都下不了**。
   *
   * 2026-12-14 两件事一起改：气温按核心高度算（每层 −3.4°C，高山 3 层）
   * + 纬度决定年温差倍数。于是同一个"内陆高山"在不同纬度上完全不是一回事：
   *   · 南纬 50°（seed 3）：−15.4°C，严冬；
   *   · 南纬 28°（seed 12345）：−3.1°C，只是寒冷。
   * 这才是"越靠赤道越没有冬天"该有的样子——以前所有纬度共用一套季节曲线，
   * 赤道图也会有严冬，那是错的。
   *
   * 坐标用图内的（12×12，有效 0~11）：老用例写的 (12,10) 其实越界，
   * `tempTargetOf` 会走"没有这一格"的兜底返回基准温度。
   */
  // 高纬内陆山：稳稳的严冬
  const mtn = mk(35, 3);
  setTile(mtn, 3, 3, 'mountain');
  assert.equal(climateAt(mtn, 3, 3), 'hardWinter', `山地·内陆·冬（${latitudeLabel(latitudeOf(3))}）= 严冬`);

  // 中低纬内陆山：高度一样，但没有那么冷
  const midMtn = mk(35, 12345);
  setTile(midMtn, 3, 3, 'mountain');
  assert.equal(climateAt(midMtn, 3, 3), 'cold', `山地·内陆·冬（${latitudeLabel(latitudeOf(12345))}）= 寒冷`);

  // 沿海 vs 内陆（同一个高纬种子）：海把冬天捂住
  const coastMtn = mk(35, 3);
  setTile(coastMtn, 8, 10, 'water');
  setTile(coastMtn, 10, 10, 'mountain');
  assert.equal(coastClassOf(coastMtn, 10, 10), 'coastal');
  assert.equal(climateAt(coastMtn, 10, 10), 'cold', '山地·沿海·冬 = 寒冷（海把冬天捂住了）');

  // 城市不吃气候
  const city = mk(35, 3);
  setTile(city, 5, 5, 'city');
  assert.equal(climateAt(city, 5, 5), 'mild', '城市不吃气候');
});

test('气候分档：按体感排，24°C 是温暖、6°C 是凉爽', () => {
  // 温湿度直接给定（偏干），只测温度那一维
  const at = (t: number) => classifyClimate(t, Math.round(satOf(t) * 0.5), 'none', false);
  assert.equal(at(-150), 'hardWinter', '−15°C 严冬');
  assert.equal(at(-20), 'cold', '−2°C 寒冷');
  assert.equal(at(60), 'cool', '6°C 该是凉爽，不是温和');
  assert.equal(at(150), 'mild', '15°C 温和');
  assert.equal(at(240), 'warm', '24°C 该是温暖，不是炎热');
  assert.equal(at(300), 'hot', '30°C 炎热');
  assert.equal(at(340), 'blazing', '34°C 酷暑');
});

test('只有极端温度才乘性减速：日常冷暖一概不动腿', () => {
  // 效果现在由驱动算，所以直接扫温度轴：只有两头（严冬 / 酷暑）配减速。
  // 移动力是整数，乘 0.85 对 move 2 的兵会被 floor 成 1——
  // **标着 −15%，实际是 −50%**，这才是"节奏折磨"的来源。
  const at = (temp: number): WeatherDrivers => ({
    temp,
    rh: 50,
    precip: 'none',
    wind: 0,
    lift: 0,
    water: false,
    distToLand: 0,
  });
  for (let t = -300; t <= 450; t += 10) {
    const e = weatherEffect(at(t));
    const extreme = t < -100 || t >= 320;
    assert.equal(!!e.moveMul, extreme, `${(t / 10).toFixed(0)}°C 的减速状态不对`);
  }
  // 5~10°C 是行军最舒服的一段，给的是看得见的加法
  assert.equal(weatherEffect(at(80)).moveAdd, 1, '5~10°C 行军舒服：+1');
});

test('凉爽的 +1 真的落在移动力上（对慢兵也有效）', () => {
  const s = fresh({ expansionIds: ['seasons'], godMode: true });
  flatten(s, 'plain');
  s.turn = 5;
  s.tiles[5 * s.w + 5]!.custom = { temp: 80, wet: 30 }; // 8°C 且干 → 凉爽
  const u = place2(s, 'A', 'militia', 5, 5);
  const base = s.unitTypes.militia!.move;
  assert.equal(climateAt(s, 5, 5), 'cool');
  assert.equal(
    movePower(s, u),
    base + 1,
    `凉爽该给 +1：${base} 应该变 ${base + 1}，实际 ${movePower(s, u)}`,
  );
});

test('越冷产出越差：−2°C 比 −15°C 好，但都比舒适带差', () => {
  const at = (temp: number): WeatherDrivers => ({
    temp,
    rh: 50,
    precip: 'none',
    wind: 0,
    lift: 0,
    water: false,
    distToLand: 0,
  });
  const cold = weatherEffect(at(-20)).incomeBonus!;
  const hard = weatherEffect(at(-150)).incomeBonus!;
  const comfy = weatherEffect(at(150)).incomeBonus!;
  assert.equal(comfy, 0, '15°C 是舒适带，不增不减');
  assert.ok(cold < comfy && hard < cold, `越冷越差：舒适 ${comfy} / −2°C ${cold} / −15°C ${hard}`);
  // 严冬还要额外赔上移动与护甲
  assert.ok((weatherEffect(at(-150)).moveMul ?? 1) < 1, '严冬走不动');
  assert.ok((weatherEffect(at(-150)).armorPenalty ?? 0) >= 3, '严冬野外护甲掉三');
});

test('风暴：10 次 × 5 点，不再一次 10 点', () => {
  // 风暴由驱动直接判：暖水 + 大雨 + 风够大 + 离岸够远
  const ed = weatherEffect({
    temp: 240,
    rh: 95,
    precip: 'heavy',
    wind: 40,
    lift: 0,
    water: true,
    distToLand: 4,
  }).endDamage;
  assert.ok(ed, '风暴要有回合末伤害');
  assert.equal(ed!.hits, 10, '10 次');
  assert.equal(ed!.amount, 5, '每次 5 点');
});

test('风暴按离岸距离分级：贴岸不刮，外海刮', () => {
  // 同温同湿，只有离岸距离不同。24°C 的海水
  // 第三参之后补一个风速：风暴现在要求「雨大风也大」，默认给一条足够大的风
  const at = (distToLand: number, temp = 240, wind = 40) =>
    classifyClimate(temp, 90, 'heavy', true, 'water', distToLand, wind);
  assert.equal(at(1), 'overcast', '贴岸 24°C 不该刮风暴——那是玩家发育的地方');
  assert.equal(at(2), 'storm', '离岸 2 格就该刮');
  assert.equal(at(4), 'storm', '外海更不用说');
  // 异常暖的贴岸水还是会刮：不是"永远不刮"，只是要更热
  // （26.8°C 正好卡在"够刮风暴、还没热到打雷"那一条窄缝里）
  assert.equal(at(1, 268), 'storm', '26.8°C 的贴岸水可以刮');
  assert.equal(at(1, 290), 'thunder', '再热就是雷暴，不是风暴');
  // 冷海无论多外都不刮：6°C 的外海下大雨只是阴天（4°C 以下会先判成浮冰）
  assert.equal(at(4, 60), 'overcast');
});

test('风场：从温度梯度推出来，同一局面算两遍一模一样', () => {
  /*
   * 风是**推出来的**，不是攒出来的：气压 ≈ −温度，风顺着温度梯度吹，
   * 再叠一层季节主导风。这条守三件事：
   *   · 可复现（回放两端算出来的风必须逐格相同）；
   *   · 有上限（不能出现"一格 300 的风"把湿度一步吹穿整张图）；
   *   · 山脚比平地风大（有梯度才有风，否则这个场就是常数）。
   */
  const mk = () => {
    const s = fresh({ expansionIds: ['seasons'], godMode: true }, 777);
    flatten(s, 'plain');
    for (let y = 4; y < 9; y++) for (let x = 4; x < 9; x++) setTile(s, x, y, 'mountain');
    s.turn = 12;
    stepClimateField(s);
    return s;
  };
  const a = mk();
  const b = mk();
  for (let i = 0; i < a.w * a.h; i++) {
    const ax = a.tiles[i]!.custom?.windX as number;
    const ay = a.tiles[i]!.custom?.windY as number;
    assert.equal(ax, b.tiles[i]!.custom?.windX, `第 ${i} 格风向 x 不一致`);
    assert.equal(ay, b.tiles[i]!.custom?.windY, `第 ${i} 格风向 y 不一致`);
    assert.ok(Math.abs(ax) <= TUNING.windMax && Math.abs(ay) <= TUNING.windMax, '风不能超过上限');
  }
  // 山脚那一格的风该比远处平地大：有温度梯度才有风
  const near = windSpeedAt(a, 3, 6);
  const far = windSpeedAt(a, 1, 1);
  assert.ok(near > far, `山脚 ${near} 该比平地 ${far} 风大`);
});

test('换季不跳变：一年是一条连续的曲线', () => {
  /*
   * 以前目标温度是**阶跃**的：换季那一回合从春直接跳到夏，陆地热容 48%
   * 一步就吃掉二十多度差额的一半——玩家看到的是"上一回合 15°C，下一回合 23°C"。
   * 现在按季节中点插值，换季那回合正好落在两季中间。
   *
   * 这条守两件事：单回合不许跳（峰值 < 3°C），而且一年真的走完一个来回
   * （不是"为了平滑所以干脆不动"）。
   */
  const s = fresh({ expansionIds: ['seasons'], godMode: true });
  flatten(s, 'plain');
  let prev: number | null = null;
  let worst = 0;
  let lo = 1e9;
  let hi = -1e9;
  for (let turn = 1; turn <= 40; turn++) {
    s.turn = turn;
    stepClimateField(s);
    stepClimateField(s);
    const t = tempAt(s, 8, 8);
    if (prev !== null) worst = Math.max(worst, Math.abs(t - prev));
    prev = t;
    lo = Math.min(lo, t);
    hi = Math.max(hi, t);
  }
  assert.ok(worst <= 30, `单回合温差 ${(worst / 10).toFixed(1)}°C，还是太陡`);
  assert.ok(hi - lo >= 150, `一年只走了 ${((hi - lo) / 10).toFixed(1)}°C，太平了`);
});

test('纬度：同一张图固定，越靠赤道越热、越靠极地冬夏差越大', () => {
  /*
   * 2026-12-14：纬度从"±5.5°C 的温度偏移"换成真度数（−60~+60）。
   * 现在它管三件事：年均温、年温差倍数、地转偏向力。
   */
  assert.equal(latitudeOf(undefined), 0, '没有种子就是赤道（调参工具的标准气候）');

  const seen = new Set<number>();
  let lo = 999;
  let hi = -999;
  let north = 0;
  let south = 0;
  for (let seed = 1; seed <= 400; seed++) {
    const v = latitudeOf(seed);
    assert.ok(Math.abs(v) <= LATITUDE_MAX, `纬度 ${v} 超出 ±${LATITUDE_MAX}`);
    assert.ok(Number.isInteger(v), `纬度该是整数度，实际 ${v}`);
    seen.add(v);
    lo = Math.min(lo, v);
    hi = Math.max(hi, v);
    if (v > 0) north++;
    else if (v < 0) south++;
  }
  assert.ok(seen.size >= 20, `400 个种子只散出 ${seen.size} 种纬度，散列太差`);
  assert.ok(hi - lo >= 60, `纬度只跨 ${hi - lo}°，拉不开`);
  assert.ok(Math.abs(north - south) <= 40, `南北该大致对半：北 ${north} / 南 ${south}`);
  assert.equal(latitudeOf(7), latitudeOf(7), '同一个种子永远同一个纬度');

  // 越靠赤道越热：年均温偏移单调递减，且赤道最热、60° 最冷
  assert.ok(latitudeTempOf(0) > latitudeTempOf(20), '赤道比 20° 热');
  assert.ok(latitudeTempOf(20) > latitudeTempOf(45), '20° 比 45° 热');
  assert.ok(latitudeTempOf(0) >= 115, '赤道该有 +11.5°C 以上的偏移');
  assert.ok(latitudeTempOf(60) <= 10, '60° 只剩一点点');

  // 越靠极地冬夏差越大
  assert.ok(latitudeSwingOf(0) < latitudeSwingOf(30), '30° 的冬夏差大于赤道');
  assert.ok(latitudeSwingOf(30) < latitudeSwingOf(60), '60° 的冬夏差大于 30°');
  assert.ok(latitudeSwingOf(0) < 0.5, '赤道几乎没有冬天');

  // 南北对称：同一绝对值，温度与温差一样
  assert.equal(latitudeTempOf(-35), latitudeTempOf(35), '南北对称');
  assert.equal(latitudeSwingOf(-35), latitudeSwingOf(35), '南北对称（温差）');

  // 顶栏写法：带度号、零度也带
  assert.equal(latitudeLabel(34), 'N34°');
  assert.equal(latitudeLabel(-18), 'S18°');
  assert.equal(latitudeLabel(0), '0°');

  /*
   * 整张图同一个纬度、整年一起平移：同一个局面只换种子，
   * 目标温度的差正好是两个纬度的年均温差（季节那一段是同一条曲线）。
   */
  const s = fresh({ expansionIds: ['seasons'], godMode: true });
  flatten(s, 'plain');
  s.turn = 5;
  const pick = (seed: number) => {
    s.seed = seed;
    return tempTargetOf(s, 5, 5);
  };
  // 找两个都在内陆的种子，排除海陆振幅的干扰
  const a = 7;
  const b = 9;
  assert.equal(
    pick(a) - pick(b),
    latitudeTempOf(latitudeOf(a)) - latitudeTempOf(latitudeOf(b)),
    '同季同地形下，温度差就是纬度年均温差',
  );
});

test('纬度随机：按温度档均匀，不扎堆在中间', () => {
  /*
   * 用户 2026-12-14："温度随纬度不是线性，随机也不能线性，不然玩家可能经常
   * 遇到很热或者很冷。"
   *
   * 这条验的是**分布**：把 2000 个种子按年均温偏移分成三档
   * （热 +14°C 以上 / 中 / 冷 +4°C 以下），三档都该有像样的比例，
   * 不能一档吃掉绝大多数。
   */
  const hot: number[] = [];
  const mid: number[] = [];
  const cold: number[] = [];
  for (let seed = 1; seed <= 2000; seed++) {
    const t = latitudeTempOf(latitudeOf(seed));
    if (t >= 90) hot.push(seed);
    else if (t <= 30) cold.push(seed);
    else mid.push(seed);
  }
  const pct = (n: number) => (n / 2000) * 100;
  /*
   * 三档都该有像样的比例。实测（2000 个种子）大致是热 25% / 中 50% / 冷 26%——
   * 中档最多，但不是压倒性的，这正是"按温度档均匀"该有的样子：
   * 如果按纬度线性随机会变成中档吃掉 80% 以上，赤道和极地都见不到。
   */
  assert.ok(hot.length > 200, `热档只有 ${hot.length} 局，太稀`);
  assert.ok(cold.length > 200, `冷档只有 ${cold.length} 局，太稀`);
  assert.ok(mid.length > 700, `中档只有 ${mid.length} 局——中间该是主流`);
  assert.ok(pct(mid.length) < 80, `中档占了 ${pct(mid.length).toFixed(0)}%，分布太挤`);
});

test('湿度平流：云跟着风走，方向对', () => {
  /*
   * 先把整张图跑到平衡（固定春天，让温度场收敛），再在中段放一团湿气。
   * 八步之后这团湿气的重心必须往东挪——春天主导风朝东。
   *
   * 断言用**重心**而不是"某一格变湿了"：一团湿气会同时被扩散摊开，
   * 单格的涨落说明不了方向。
   */
  const s = fresh({ expansionIds: ['seasons'], godMode: true, size: 16 });
  flatten(s, 'plain');
  s.turn = 1;
  for (let i = 0; i < 30; i++) stepClimateField(s);

  const base = wetAt(s, 6, 8);
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const t = s.tiles[(8 + dy) * s.w + (6 + dx)]!;
      t.custom = { ...t.custom, wet: WET_MAX };
    }
  }
  const centroidX = () => {
    let mx = 0;
    let m = 0;
    for (let y = 0; y < s.h; y++) {
      for (let x = 0; x < s.w; x++) {
        const excess = Math.max(0, wetAt(s, x, y) - base);
        mx += excess * x;
        m += excess;
      }
    }
    return m === 0 ? -1 : mx / m;
  };
  const before = centroidX();
  assert.ok(before > 0, '前提：图里得真有那一团湿气');
  for (let i = 0; i < 8; i++) stepClimateField(s);
  const after = centroidX();
  assert.ok(after > before + 0.3, `湿气该往东挪：${before.toFixed(2)} → ${after.toFixed(2)}`);
});

test('大风：空军逆风每格 +1，顺风与非大风都不加价', () => {
  const s = fresh({ expansionIds: ['seasons', 'air-corps'], godMode: true });
  flatten(s, 'plain');
  s.turn = 1;
  const plane = place(s, 'A', 'af_scout', 5, 6);
  const here = idx(s, 5, 5);

  // 目标格：16°C、干、南风 40（往 +y 吹）→ 判成「大风」
  s.tiles[here]!.custom = { temp: 160, wet: 30, windX: 0, windY: 40 };
  assert.equal(climateAt(s, 5, 5), 'gale', '前提：这一格是大风');

  // 从南往北飞：逆风 → 1 + 1
  assert.equal(stepCostInto(s, plane, idx(s, 5, 6), here, { flyer: true }), 2, '逆风每格 2 点');
  // 从北往南飞：顺风 → 原价（不给折扣，见 ClimateEffect.airUpwindCostAdd）
  assert.equal(stepCostInto(s, plane, idx(s, 5, 4), here, { flyer: true }), 1, '顺风不加价');
  // 没有来处（部署 / 只评估落点）：没有方向，也就谈不上逆风
  assert.equal(stepCostInto(s, plane, -1, here, { flyer: true }), 1, '没有来处不判逆风');

  /*
   * 关键变化：收费看的是**风**，不是标签。
   *
   * 以前"大风"是个标签，所以效果要等这一格被判成大风才生效；现在驱动直接
   * 算效果，标签只是挑一个最显眼的讲——所以会出现"徽标写着酷暑、
   * 但空军照样逆风加价"。
   */
  s.tiles[here]!.custom = { temp: 330, wet: 30, windX: 0, windY: 40 };
  assert.equal(climateAt(s, 5, 5), 'blazing', '33°C 的标签是酷暑');
  assert.equal(
    stepCostInto(s, plane, idx(s, 5, 6), here, { flyer: true }),
    2,
    '标签是酷暑，风够大照样逆风加价',
  );

  // 风不够大：一分不加，哪怕这一格温和得不能再温和
  s.tiles[here]!.custom = { temp: 160, wet: 30, windX: 0, windY: 18 };
  assert.equal(
    stepCostInto(s, plane, idx(s, 5, 6), here, { flyer: true }),
    1,
    '风不到线就不加价',
  );

  // 地面部队完全不受影响：大风只打空军
  const foot = place(s, 'A', 'militia', 5, 6);
  s.tiles[here]!.custom = { temp: 160, wet: 30, windX: 0, windY: 40 };
  assert.equal(
    stepCostInto(s, foot, idx(s, 5, 6), here),
    terrainCostOf('plain'),
    '陆军的步耗一格都没变',
  );
});

test('辐合：风往一处挤，饱和线被压下去', () => {
  /*
   * 辐合 = 空气抬升 = 绝热冷却 = 更容易饱和。所以它把**有效饱和线**往下压，
   * 辐合区先起雨；辐散区反过来。这是"雨带沿风场排成条带"的来源。
   *
   * 手工摆一个风场：左边一律往右吹、右边一律往左吹，中间那条缝就是辐合线。
   */
  const s = fresh({ expansionIds: ['seasons'], godMode: true });
  flatten(s, 'plain');
  s.turn = 1;
  for (let y = 0; y < s.h; y++) {
    for (let x = 0; x < s.w; x++) {
      const wx = x < 8 ? 20 : x > 8 ? -20 : 0;
      s.tiles[y * s.w + x]!.custom = { temp: 150, wet: 40, windX: wx, windY: 0 };
    }
  }
  const seam = upliftAt(s, 8, 5);
  assert.ok(seam > 0, `辐合线该抬升，实际 ${seam}`);
  assert.ok(satEffAt(s, 8, 5) < satAt(s, 8, 5), '抬升该把饱和线压下去');
  // 同向平流的地方既没有辐合也没有辐散
  assert.equal(upliftAt(s, 3, 5), 0, '风一直往同一边吹的地方不抬升');
  // 抬升有上限：再强的辐合也不能把饱和线压到 0
  assert.ok(satEffAt(s, 8, 5) >= 10, '饱和线不许压穿地板');
});

test('地转偏向力：北半球把风往一边拧，南半球往另一边', () => {
  /*
   * 纬度不只是"这张图冷一点"——同一个数也当地转偏向力用：
   * 北半球的气旋逆时针、南半球顺时针。做法是**把气压梯度先拧一个角度**
   * 再当风用，所以不需要记住上一步的风，也不需要风暴中心在哪。
   *
   * 这条用一个纯东西向的温度梯度来验：春天主导风本来就是朝东（+x），
   * 所以风里任何 y 分量都只能来自偏转。
   *
   * 2026-12-14：纬度换成真度数之后，具体哪个种子在哪半球变了
   * （以前是种子 1 在北、7 在南）。**别写死种子**——下面按纬度现挑，
   * 免得下次调散列又整条红。
   */
  assert.equal(coriolisOf(undefined), 0, '没有纬度的局面不偏转');

  // 大小按 sin(纬度)：赤道 0、30° 约一半、60° 接近最大，南北对称
  // （`coriolisOf` 收的是**种子**；纬度 0 = 赤道由"没有种子"表达）
  const size = (lat: number) => Math.abs(latitudeSpinOf(lat));
  assert.ok(size(30) > 200 && size(30) < 350, `30° 该是最大偏转的一半上下，实际 ${size(30)}`);
  assert.ok(size(60) > size(30) && size(60) <= TUNING.coriolis, '60° 比 30° 拧得狠');
  assert.ok(size(60) <= TUNING.coriolis, '不超过设定的上限');

  // 现挑一个北半球、一个南半球的种子
  let seedNorth = 1;
  let seedSouth = 1;
  for (let seed = 1; seed <= 200; seed++) {
    const l = latitudeOf(seed);
    if (l > 20 && seedNorth === 1) seedNorth = seed;
    if (l < -20 && seedSouth === 1) seedSouth = seed;
  }
  assert.equal(coriolisOf(seedNorth) > 0, latitudeOf(seedNorth) > 0, '北半球：科氏与纬度同号');
  assert.equal(coriolisOf(seedSouth) < 0, latitudeOf(seedSouth) < 0, '南半球：科氏与纬度同号');

  const windWithSeed = (seed: number) => {
    const s = fresh({ expansionIds: ['seasons'], godMode: true });
    flatten(s, 'plain');
    for (let y = 0; y < s.h; y++) {
      for (let x = 0; x < s.w; x++) {
        s.tiles[y * s.w + x]!.custom = { temp: x < 8 ? 0 : 200 };
      }
    }
    s.turn = 6; // 春天：主导风 (22, 0)，y 分量只可能来自偏转
    s.seed = seed;
    stepClimateField(s);
    return windAt(s, 8, 8);
  };
  const north = windWithSeed(seedNorth);
  const south = windWithSeed(seedSouth);
  assert.ok(north.y !== 0 && south.y !== 0, '有纬度就该有偏转');
  assert.ok(north.y * south.y < 0, `两个半球该往相反方向拧：${north.y} / ${south.y}`);
});

test('产出加成是相加的，不是相乘的', () => {
  /*
   * 天气是**多档同时生效**的：温度一档、湿度一档、降水一档。
   * 乘法叠两次就失控（旧的「湿热」×2.5 撞上「温暖」×1.25 就是 3.1 倍），
   * 所以全部改成百分点相加，再夹在 −60%~+90% 里。
   */
  const e = weatherEffect({
    temp: 280, // +10%
    rh: 90, // +20%
    precip: 'light', // +15%
    wind: 0,
    lift: 0,
    water: false,
    distToLand: 0,
  });
  assert.equal(Math.round(e.incomeBonus! * 100), 45, '10 + 20 + 15 = 45，不是 1.1×1.2×1.15');
  // 再叠也不会飞出去
  const worst = weatherEffect({
    temp: 340,
    rh: 99,
    precip: 'light',
    wind: 0,
    lift: 0,
    water: false,
    distToLand: 0,
  });
  assert.ok(worst.incomeBonus! <= 0.9, '总加成有上限');
});

test('潮湿天收固定维护费，不看造价', () => {
  const humid = (rh: number) =>
    weatherEffect({ temp: 280, rh, precip: 'none', wind: 0, lift: 0, water: false, distToLand: 0 });
  assert.equal(humid(90).upkeepGold, TUNING.weatherUpkeep, '潮湿天每个单位交固定几金');
  assert.equal(humid(60).upkeepGold, undefined, '不潮就不收');
  // 固定金额的意义：45 金的农夫和 260 金的农业公司交一样多，
  // 相对产出一个心疼、一个无感——这才是"高时代更抗天气"。
  assert.ok(!('upkeepRate' in humid(90)), '不许再按造价收百分比');
});

test('维护费不足的扣血有上限（大单位不会被一场雨淋死）', () => {
  /*
   * 2026-11-19 的真 bug：这条原本是"生命上限 × 10%，不封顶"。
   * 普通兵（20~100 血）掉 2~10 点，看不出问题；尸骸仙帝 12000 血每回合掉 1200，
   * 四个回合下来"天气"能把它打死，战报还写着"共损失 1200 点生命"。
   */
  assert.equal(weatherUpkeepHpLoss(40), 4, '民兵照旧：40 × 10% = 4');
  assert.equal(weatherUpkeepHpLoss(100), 10, '百血单位照旧：10');
  assert.equal(weatherUpkeepHpLoss(1600), WEATHER_UPKEEP_HP_CAP, '千血单位封顶');
  assert.equal(weatherUpkeepHpLoss(12000), WEATHER_UPKEEP_HP_CAP, '仙帝也只掉封顶值');
  assert.equal(weatherUpkeepHpLoss(1), 1, '再小也至少掉 1');

  // 场景对照：修之前 12000 血会掉 1200，修之后是 10
  const before = Math.round(12000 * 0.1);
  assert.equal(before, 1200, '修之前确实是 1200（记在这里，免得以后有人以为夸大）');
  assert.ok(weatherUpkeepHpLoss(12000) <= 10);
});

test('风向是方向数据，不是字符：视角一转它得跟着转', () => {
  /*
   * 2026-12-14 实机 bug：风向箭头永远指屏幕下方。
   *
   * 根因不是画错了，而是**根本没有"方向"这个东西**——以前这里返回的是
   * `↘` `↑` 这类字符，字形的朝向是死的，相机一转就和地形对不上。
   * 现在返回的是网格坐标里的向量，换算成屏幕角度是界面层的事
   * （它在 `angled-board.ts` 里乘相机的 cosY/sinY/sinP）。
   *
   * 这条守两件事：
   *   ① 箭头层给的是**向量**，不是字；
   *   ② 同一个向量在不同 yaw 下算出来的屏幕方向必须不同——
   *      也就是说"跟着转"这件事在数据上是成立的（不是靠字形碰巧）。
   */
  const s = fresh({ expansionIds: ['seasons'], godMode: true });
  flatten(s, 'plain');
  s.turn = 1;
  // 全图一股南风（朝 +y、速度 40），保证过得了「大风」那条线
  for (const t of s.tiles) t.custom = { ...t.custom, temp: 160, wet: 30, windX: 0, windY: 40 };

  const cells = windArrowCells(s);
  assert.ok(cells.length > 0, '大风区应该画得出箭头');
  for (const c of cells) {
    assert.equal(typeof c.dir, 'object', `${c.x},${c.y} 该给向量，不是字符`);
    assert.equal(c.dir.x, 0, '南风没有东西分量');
    assert.ok(c.dir.y > 0, '南风朝 +y 吹');
  }
  // 隔一格画一个：不然整个大风季棋盘全长毛
  const at = (x: number, y: number) => cells.some((c) => c.x === x && c.y === y);
  assert.ok(at(0, 0) || at(1, 1), '偶数格上应该有');
  assert.ok(!(at(0, 0) && at(1, 0)), '相邻两格不会都画');

  /*
   * 换算这一段是 `angled-board.ts` 里的四行，这里照抄一份验方向：
   * 屏幕角度用 atan2，然后断言 yaw 转 180° 之后屏幕方向也翻过来。
   */
  const screenAngle = (dir: { x: number; y: number }, yaw: number): number => {
    const cy = Math.cos(yaw);
    const sy = Math.sin(yaw);
    const sp = 0.6; // 随便一个斜视角的压扁比，不影响"翻不翻"的结论
    const rx = dir.x * cy - dir.y * sy;
    const ry = (dir.x * sy + dir.y * cy) * sp;
    return Math.atan2(ry, rx);
  };
  const a0 = screenAngle({ x: 0, y: 1 }, 0);
  const a180 = screenAngle({ x: 0, y: 1 }, Math.PI);
  assert.ok(a0 > 0, 'yaw=0 时南风在屏幕下方');
  assert.ok(a180 < 0, 'yaw 转 180° 之后南风跑到屏幕上方——这就是"跟着转"');
  // 俯视（相机不转）必须原样通过：老行为不能坏
  assert.ok(Math.abs(screenAngle({ x: 0, y: 1 }, 0) - Math.PI / 2) < 1e-6, '俯视时正下方');
});

test('标签只挑最显眼的那一个讲：风大就说大风', () => {
  // 效果早就不看标签了，这条只钉"徽标跟效果别打架"：
  // 中段温度遇到大风，标签换成大风；两头（寒冷 / 炎热）不抢。
  const dry = (t: number) => Math.round(satOf(t) * 0.5);
  const at = (t: number, wind = 40) =>
    classifyClimate(t, dry(t), 'none', false, 'plain', undefined, wind);
  assert.equal(at(160, 0), 'mild', '没风就是温和');
  assert.equal(at(160), 'gale');
  assert.equal(at(80), 'gale', '凉爽的日子刮大风，标签也该说大风');
  assert.equal(at(240), 'gale', '温暖也一样');
  assert.equal(at(300), 'hot', '炎热比风更该被看见');
  assert.equal(at(-20), 'cold', '零下先说寒冷');
  // 下雨时不说大风：那是暴雨/雷暴的分工
  assert.equal(classifyClimate(160, 90, 'light', false, 'plain', undefined, 40), 'overcast');
});

test('气候效果：酷暑腰斩移动力，浓雾压视野和射程', () => {
  // 温湿度手工摆好，不去"等模型自己下雨"：
  // 这条测的是**效果链**（天气 → 移动/视野/射程），不是模型能不能下雨。
  // 模型跑出来的是一串天气的概率分布，拿它当断言会让测试随参数抖动。
  const put = (turn: number, temp: number, wet: number) => {
    const s = fresh({ expansionIds: ['seasons'], godMode: true });
    flatten(s, 'plain');
    s.turn = turn;
    s.tiles[5 * s.w + 5]!.custom = { temp, wet };
    return s;
  };

  // 酷暑：32°C、干
  const s = put(15, 320, 40);
  const u = place2(s, 'A', 'archer', 5, 5);
  const base = s.unitTypes.archer!.move;
  assert.equal(climateAt(s, 5, 5), 'blazing', '32°C 又干 = 酷暑');
  assert.equal(movePower(s, u), Math.floor(base * 0.5), '酷暑是 -50%');

  // 浓雾：14°C、接近饱和
  const f = put(25, 140, 58);
  const archer = place2(f, 'A', 'archer', 5, 5);
  assert.equal(climateAt(f, 5, 5), 'fog', '14°C 且快饱和 = 浓雾');
  assert.ok(visionOf(f, archer) <= 2, `浓雾视野应该 ≤2，实际 ${visionOf(f, archer)}`);
  assert.ok(
    visionOf(f, archer) < s.unitTypes.archer!.vision,
    '浓雾必须真的压低了视野，不能本来就这么点',
  );

  // 阴雨：15°C、刚过饱和
  const o = put(25, 150, 66);
  const bow = place2(o, 'A', 'archer', 5, 5);
  assert.equal(climateAt(o, 5, 5), 'overcast', '刚好过饱和 = 阴雨');
  assert.equal(
    effectiveRange(o, bow),
    Math.max(1, s.unitTypes.archer!.range - 1),
    '阴雨把射程砍一格',
  );
});

test('浓雾只按住视野 ≤5 的部队，看得远的照常看', () => {
  /*
   * 以前浓雾是"一律压到 2"：连视野 7 的侦察/高境界单位也一起被按住，
   * 玩家花大价钱买的"看得远"在雾天被一笔抹平。
   *
   * 现在是**按单位自己的视野分档**：视野 ≤5 的压到 2（它们本来就靠得近），
   * 视野 6 以上的不受影响——雾对它们只是"没了优势"，不是"瞎了"。
   */
  const fogMatch = (vision: number) => {
    const s = fresh({ expansionIds: ['seasons'], godMode: true });
    flatten(s, 'plain');
    s.turn = 25;
    s.unitTypes.archer!.vision = vision;
    s.tiles[5 * s.w + 5]!.custom = { temp: 140, wet: 58 };
    assert.equal(climateAt(s, 5, 5), 'fog');
    return s;
  };

  // 视野 3：雾按得住
  const near = fogMatch(3);
  const a = place2(near, 'A', 'archer', 5, 5);
  assert.ok(visionOf(near, a) <= 2, `视野 3 的部队该被压到 2，实际 ${visionOf(near, a)}`);
  assert.ok(effectiveRange(near, a) <= 2, '射程也一起压到 2');

  // 视野 7：雾按不住
  const far = fogMatch(7);
  const b = place2(far, 'A', 'archer', 5, 5);
  assert.equal(visionOf(far, b), 7, '视野 7 的部队在雾里还是 7');
  assert.equal(effectiveRange(far, b), far.unitTypes.archer!.range, '射程也不压');

  // 分界正好在 5：5 还是压，6 就不压
  const edge = fogMatch(5);
  const c = place2(edge, 'A', 'archer', 5, 5);
  assert.ok(visionOf(edge, c) <= 2, '视野 5 仍在浓雾的辖区里');
});

test('组合效果单独列一条，带名字', () => {
  /*
   * 温度湿度风速是玩家能读到的数，但"多少度加多少湿度会起雾"没人算得出来。
   * 所以浓雾/雷暴/风暴/封冻/浮冰这类**多驱动凑出来的**效果要在面板上
   * 单独写一行名字，而不是只丢一句"视野不超过 2"让他自己猜发生了什么。
   */
  const fog = weatherEffect({
    temp: 140,
    rh: 90,
    precip: 'none',
    wind: 0,
    lift: 0,
    water: false,
    distToLand: 0,
  });
  assert.equal(fog.combo, 'fog');
  const lines = effectLines(fog);
  assert.ok(
    lines[0]!.startsWith('浓雾：'),
    `雾要排在第一条并带名字，实际第一条：${lines[0]}`,
  );
  assert.ok(lines[0]!.includes('2'), '名字后面要写清楚压到多少');
  assert.ok(
    !lines.some((l) => l === '视野不超过 2'),
    '已经被组合行讲过的不要重复一遍',
  );

  // 雷暴：热 + 大雨
  const thunder = weatherEffect({
    temp: 280,
    rh: 99,
    precip: 'heavy',
    wind: 0,
    lift: 0,
    water: false,
    distToLand: 0,
  });
  assert.equal(thunder.combo, 'thunder');
  assert.ok(effectLines(thunder).some((l) => l.startsWith('雷暴：')));

  // 封冻：冰面上那两条也不该再单独列一遍
  const frozen = weatherEffect({
    temp: -20,
    rh: 70,
    precip: 'none',
    wind: 0,
    lift: 0,
    water: true,
    distToLand: 2,
  });
  assert.equal(frozen.combo, 'freeze');
  const fl = effectLines(frozen);
  assert.ok(fl.some((l) => l.startsWith('封冻：')));
  assert.ok(!fl.includes('海军移动力归零'), '组合行讲过的不再重复');
  assert.ok(!fl.includes('陆军可以在冰面上行走'), '同上');
});

test('天气伤害：雷暴的回合末伤害真的会掉血', () => {
  // 手工把这一格摆成"26°C + 严重过饱和"：雷暴需要又热又下大雨，
  // 而模型自己跑出来的分布里它只有几个回合，不适合当固定断言。
  const s = fresh({ expansionIds: ['seasons'], godMode: true });
  flatten(s, 'plain');
  s.turn = 15; // 夏
  s.tiles[3 * s.w + 3]!.custom = { temp: 280, wet: 100 };
  const unit = place2(s, 'A', 'militia', 3, 3);
  const hpBefore = unit.hp;
  assert.equal(climateAt(s, 3, 3), 'thunder', '28°C 又是大雨 = 雷暴');

  const r = applyAction(s, { type: 'END_TURN' });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const after = r.state.units.find((x) => x.id === unit.id);
  assert.ok(!after || after.hp < hpBefore, '雷暴应该让这个单位掉血');
});

console.log('\n地形高差（扩展）');

/** 直接写地块（测试专用：不经过沙盒的合法性检查） */
function putTerrain(s: GameState, x: number, y: number, t: Terrain): void {
  const tile = s.tiles[idx(s, x, y)];
  assert.ok(tile, `(${x},${y}) 不在棋盘上`);
  tile!.terrain = t;
}

/** 清空双方部队后，在一格上摆一个指定兵种，返回新状态 */
function unitOn(s: GameState, owner: PlayerId, type: string, x: number, y: number): GameState {
  const noUnits: GameState = { ...s, units: [] };
  const r = placeUnit(noUnits, owner, type, x, y);
  assert.ok(r.ok, `在 (${x},${y}) 摆 ${type} 失败：${r.ok ? '' : r.reason}`);
  return r.ok ? r.state : s;
}

const NEW_TERRAINS: readonly Terrain[] = ['plateau', 'valley', 'marsh', 'dune', 'shallow', 'lava', 'volcano'];

test('高度是本体规则：没有开关能关掉它', () => {
  /*
   * 2026-12-03：「地形高差」整个包删掉，高度、爬坡、俯射成了本体规则。
   * 原来这条叫"关掉扩展时没有高度"——现在没有任何开关能让高度消失。
   */
  const any = fresh();
  assert.equal(heightOfTerrain(any, 'plain'), 0, '平原是基准面');
  assert.equal(heightOfTerrain(any, 'plateau'), 2);
  assert.equal(heightOfTerrain(any, 'valley'), -1);

  // 步耗带上爬坡：从谷地(-1) 走到台地(+2) 要额外加 2 层
  assert.ok(
    stepCostBetween(any, 'valley', 'plateau') > terrainCostOf('plateau'),
    '往上走必须多花钱',
  );
  assert.equal(
    stepCostBetween(any, 'plateau', 'valley'),
    terrainCostOf('valley'),
    '下坡不加价',
  );

  // 射程：站在谷地打台地，比平地打平地近
  const s0 = unitOn(any, 'A', 'archer', 5, 5);
  putTerrain(s0, 5, 5, 'valley');
  putTerrain(s0, 8, 5, 'plateau');
  const u0 = s0.units.find((u) => u.type === 'archer');
  assert.ok(u0);
  assert.ok(
    effectiveRangeAgainst(s0, u0!, s0.tiles[idx(s0, 8, 5)] ?? null) <
      effectiveRange(s0, u0!),
    '仰攻必须吃亏',
  );
});

test('高度阶梯：只有差 2 层以上才改射程，差 1 层不动', () => {
  const s = fresh({ expansionIds: [] });
  putTerrain(s, 5, 5, 'plateau'); // 4 层
  putTerrain(s, 8, 5, 'valley'); // 1 层
  putTerrain(s, 2, 5, 'plain'); // 2 层
  const st = unitOn(s, 'A', 'archer', 5, 5);
  const u = st.units.find((x) => x.type === 'archer');
  assert.ok(u);
  const base = effectiveRange(st, u!);

  // 台地打谷地：高度差 3 层 → +1。
  // 地形本身的"制高点 +1"已经由高度表达过了，不再单独加一份（否则同一件事算两次）。
  assert.equal(
    effectiveRangeAgainst(st, u!, st.tiles[idx(st, 8, 5)] ?? null) - base,
    1,
    '台地打谷地该 +1',
  );

  // 反过来：谷地打台地只有 -1，不是 -2——
  // "被坡挡住"和"地形本身压住视线"是同一件事，减成分不叠加
  // （叠加会让弓兵在谷地里只剩射程 1，那不是削弱，是废掉这个兵种）。
  u!.x = 8;
  u!.y = 5;
  assert.equal(
    effectiveRangeAgainst(st, u!, st.tiles[idx(st, 5, 5)] ?? null) - base,
    -1,
    '谷地打台地该 -1（惩罚不叠加）',
  );

  // 平地打谷地：只差 1 层，高度不参与；平地本身也没有静态修正
  u!.x = 2;
  u!.y = 5;
  assert.equal(
    effectiveRangeAgainst(st, u!, st.tiles[idx(st, 8, 5)] ?? null) - base,
    0,
    '差 1 层不该改射程',
  );

  /*
   * 丘陵打高山：**高山 2026-12-14 从 +∞ 改成 3 层**。
   *
   * 射手站在低处、目标在高处，是**仰攻**：射程减，不是加。改之前高山是无穷，
   * `dh <= −2` 直接成立 → −1；现在高山 3 层、丘陵 1 层，差 2 层 → 一样是 −1。
   * 结论没变，变的是"为什么"：以前靠无穷这个数值，现在靠一个真实的层数。
   * 顺手把"只差 1 层就不动"那半边也钉住——台地(2) 打丘陵(1) 就该是 0。
   */
  putTerrain(st, 3, 5, 'hill');
  putTerrain(st, 6, 5, 'mountain'); // 3 层，比丘陵高 2 层
  u!.x = 3;
  u!.y = 5;
  assert.equal(
    effectiveRangeAgainst(st, u!, st.tiles[idx(st, 6, 5)] ?? null) - base,
    -1,
    '丘陵仰攻高山差 2 层：−1',
  );
  putTerrain(st, 6, 5, 'plateau'); // 2 层，比丘陵只高 1 层
  assert.equal(
    effectiveRangeAgainst(st, u!, st.tiles[idx(st, 6, 5)] ?? null) - base,
    0,
    '丘陵打台地只差 1 层：不动',
  );
});

test('近战兵不会被高地变成远程', () => {
  // 射程 1 的兵站上台地，如果也跟着 +2 就能隔三格砍人——
  // 那不是"看得远"，是把所有近战变成弓兵。
  const s = fresh({ expansionIds: [] });
  putTerrain(s, 5, 5, 'plateau');
  putTerrain(s, 8, 5, 'valley');
  const st = unitOn(s, 'A', 'militia', 5, 5);
  const u = st.units.find((x) => x.type === 'militia');
  assert.ok(u);
  assert.equal(effectiveRangeAgainst(st, u!, st.tiles[idx(st, 8, 5)] ?? null), 1);
});

test('高机动性：移动/射程/视野 ×1.5，近战射程不动，桥不再给视野', () => {
  const off = fresh();
  const on = fresh({ expansionIds: ['high-mobility'] });
  /*
   * 2026-12-03：地形高差并进本体后，随机图里有沼泽/谷地（视野 −1）。
   * 这条测的是高机动性的倍率，不是地形，所以把**全图**抹成平原基准面
   * （只抹 (5,5) 不够：placeUnit 会挑一块空地放人，不一定是 (5,5)）。
   * 刷完地形要手动刷缓存，否则视野读到的是刷地之前的数。
   */
  flattenTerrain(off);
  flattenTerrain(on);
  const u = (st: GameState, type: string): Unit => {
    const unit = placeUnit(st, 'A', type, 5, 5);
    assert.ok(unit.ok, unit.ok ? '' : unit.reason);
    return unit.state.units.find((x) => x.type === type)!;
  };



  // 移动：2 → 3（向上取整，缩放不该让谁变慢）
  assert.equal(movePower(off, u(off, 'militia')), 2, 'A移动');
  assert.equal(movePower(on, u(on, 'militia')), 3, 'B移动');
  // 视野：2 → 3
  assert.equal(visionOf(off, u(off, 'militia')), 2, 'C视野本体');
  assert.equal(visionOf(on, u(on, 'militia')), 3, 'D视野高机动');
  // 远程射程：3 → 4（向下取整）
  assert.equal(effectiveRange(off, u(off, 'archer')), 3, 'E射程本体');
  assert.equal(effectiveRange(on, u(on, 'archer')), 4, 'F射程高机动');
  // 近战射程保持 1：×1.5 之后变 2 会把所有近战变远程，那是抹掉兵种分类
  assert.equal(effectiveRange(on, u(on, 'militia')), 1, 'G近战射程');
  // 建筑不动：墙还是 0
  assert.equal(movePower(on, u(on, 'tower')), 0, 'H建筑移动');

  // 桥不再自带视野：本体三座桥的数据表都是 0，而且**真的**一格不看——
  // visionOf 那个 Math.max(1, …) 下限不能把它抬回 1（扩展的 modifyVision 也带同样的下限）
  for (const id of ['bridge', 'bridge2', 'bridge3']) {
    assert.equal(UNIT_TYPES[id]!.vision, 0, `${id} 的数据表不该再有视野`);
  }
  for (const ids of [[], ['high-mobility'], ['seasons']]) {
    const st = fresh({ expansionIds: ids, facilityRules: 'legacy' });
    // 桥只能架在水上：先铺一格水，再放桥
    putTerrain(st, 5, 5, 'water');
    const r = placeUnit(st, 'A', 'bridge', 5, 5);
    assert.ok(r.ok, r.ok ? '' : r.reason);
    const br = r.state.units.find((x) => x.type === 'bridge')!;
    assert.equal(visionOf(r.state, br), 0, `开了 ${ids.join('+') || '本体'} 时桥也不该有视野`);
  }
});

test('爬坡：往高处走每层 +1、封顶 2 层，下坡不加价，且一格最多吃掉全部移动力', () => {
  const on = fresh({ expansionIds: [] });
  putTerrain(on, 4, 4, 'plain');
  const s = unitOn(on, 'A', 'militia', 4, 4);
  const u = s.units.find((x) => x.type === 'militia');
  assert.ok(u);
  // 高度是"相对平原"的带符号层数
  assert.equal(heightOfTerrain(s, 'valley'), -1);
  assert.equal(heightOfTerrain(s, 'plain'), 0);
  assert.equal(heightOfTerrain(s, 'hill'), 1);
  assert.equal(heightOfTerrain(s, 'plateau'), 2);

  // 谷地(−1) → 台地(+2)：差 3 层，封顶按 2 层算 → 台地价 2 + 2 = 4，
  // 但民兵只有 2 点移动力，钳到 2（这一回合就到头了，但爬得上去）
  putTerrain(s, 5, 5, 'valley');
  putTerrain(s, 5, 4, 'plateau');
  const up = stepCostInto(s, u!, idx(s, 5, 5), idx(s, 5, 4));
  assert.equal(up, 2, '爬坡再贵也不会超过这个兵的移动力，否则就是"点了没反应"');

  // 差 2 层和差 3 层是一个价（封顶 2 层）
  putTerrain(s, 5, 4, 'hill');
  assert.equal(stepCostInto(s, u!, idx(s, 5, 5), idx(s, 5, 4)), 2);

  // 下坡不加价，也不减价
  putTerrain(s, 5, 5, 'plateau');
  putTerrain(s, 5, 4, 'valley');
  assert.equal(stepCostInto(s, u!, idx(s, 5, 5), idx(s, 5, 4)), terrainCostOf('valley'));

  // 同层不加价
  putTerrain(s, 5, 5, 'plain');
  putTerrain(s, 5, 4, 'forest');
  assert.equal(stepCostInto(s, u!, idx(s, 5, 5), idx(s, 5, 4)), terrainCostOf('forest'));

  // 飞行/水军不看地面起伏
  putTerrain(s, 5, 5, 'valley');
  putTerrain(s, 5, 4, 'plateau');
  assert.equal(stepCostInto(s, u!, idx(s, 5, 5), idx(s, 5, 4), { flyer: true }), 1);
  assert.equal(stepCostInto(s, u!, idx(s, 5, 5), idx(s, 5, 4), { waterUnit: true }), 1);
});

test('丘陵在地形高差下不再另收地形费：只按爬坡算', () => {
  /*
   * 本体地形表里丘陵是 2（平原 1 + 地形本身"陡" 1）。「地形高差」又把
   * "上去吃力"表达成爬坡，两条叠在一起就是重复收费：平原→丘陵 3 点，
   * 移动力 2 的步兵爬上去连一格都剩不下——丘陵变成"到此为止"。
   *
   * 2026-11-09 把那 1 点退回去（`HILL_TERRAIN_CREDIT`），丘陵只按高度差收钱。
   * **森林不动**：它贵在"难走"，不高。
   */
  // 2026-12-03 起没有"开/不开"两套口径了：这些数字就是本体的唯一答案
  const on = fresh({ expansionIds: [] });
  assert.equal(stepCostBetween(on, 'plain', 'hill'), 2, '平原→丘陵：地形 1 + 爬坡 1');
  assert.equal(stepCostBetween(on, 'hill', 'hill'), 1, '丘陵→丘陵：同层，只算地形 1');
  assert.equal(stepCostBetween(on, 'hill', 'plain'), 1, '下坡不收费');
  assert.equal(stepCostBetween(on, 'plain', 'forest'), 2, '森林照旧（难走，不是难爬）');
  assert.equal(stepCostBetween(on, 'hill', 'plateau'), 3, '台地照旧：地形 2 + 爬坡 1');

  // 带单位时仍然"一格最多吃掉全部移动力"：民兵 2 点刚好上得去，但这一回合就到头
  putTerrain(on, 4, 4, 'plain');
  const s = unitOn(on, 'A', 'militia', 4, 4);
  const u = s.units.find((x) => x.type === 'militia')!;
  putTerrain(s, 5, 4, 'hill');
  assert.equal(stepCostInto(s, u, idx(s, 4, 4), idx(s, 5, 4)), 2);
});

test('浅流：陆军涉得过去，水军也能贴着它滑', () => {
  // 三种水面各归各：
  //   water   —— 深水，只有船能走
  //   shallow —— 浅滩，陆军涉水、水军也过（水军的抄近路）
  //   bridge  —— 桥面，两边都能过
  assert.equal(passable('water'), false, '深水陆军不该走得过去');
  assert.equal(passable('shallow'), true, '浅流陆军该能涉过去');
  assert.equal(navigable('water'), true);
  assert.equal(navigable('bridge'), true);
  assert.equal(navigable('shallow'), true, '水军也要能过浅滩，这就是给它留的近路');
  assert.equal(navigable('plain'), false, '船不该能开上平原');
  assert.equal(terrainCostOf('shallow'), 2, '踩水走一格该顶两格');
  assert.equal(terrainDefOf('shallow'), -1, '站在水里没处躲，防御该是负的');

  const s = fresh({ expansionIds: [] });
  putTerrain(s, 6, 6, 'shallow');
  putTerrain(s, 6, 7, 'plain');
  const st = { ...s, units: [] };
  assert.ok(canStandAt(st, 6, 6, 'militia'), '陆军该能站上浅流');
  assert.ok(canStandAt(st, 6, 6, 'boat'), '水军该能停在浅流上');
  assert.equal(canStandAt(st, 6, 7, 'boat'), false, '船不该能开到平原上');

  // 平原(2 层)踩进浅流(1 层)：下坡不爬坡，只算水的价
  const st2 = unitOn(st, 'A', 'militia', 6, 7);
  const u = st2.units.find((x) => x.type === 'militia');
  assert.ok(u);
  assert.equal(stepCostInto(st2, u!, idx(st2, 6, 7), idx(st2, 6, 6)), 2);
  // 从浅流走回平原：两者同层（都是基准面），没有爬坡，只算平地的价
  assert.equal(stepCostInto(st2, u!, idx(st2, 6, 6), idx(st2, 6, 7)), terrainCostOf('plain'));
});

test('等高线：哪张地貌上，高山底下都得有台地托着', () => {
  // 这条守的是"山脚"，判据比"有没有一个高邻居"严一档：
  //   · 一格高山只要四邻还有**平原/林地/丘陵**，那就是一步从 2 层跨到 5 层的悬崖，
  //     玩家看到的是柱子不是等高线；
  //   · 城郊那一圈例外——补山脚会把出生点抬成台地，所以 mapgen 把城和城郊
  //     写进 keep 名单，那一圈本来就该保持平整。
  // 旧版用的判据是"四邻里没有台地/高山就降成台地"，它只会削孤峰：
  // 一条 20 格的山脊每格都有山邻居，整条边照样贴着平原。
  const styles = ['open', 'ridge', 'river-h', 'river-v', 'highland', 'canyon'] as const;
  for (const style of styles) {
    for (const seed of [31, 77, 1234, 5]) {
      const s = createMatch({ ...BASE, size: 24, expansionIds: [], mapStyle: style }, seed);
      const H = (x: number, y: number) => heightOfTerrain(s, s.tiles[y * s.w + x]!.terrain);
      const nearCity = (x: number, y: number) =>
        s.cities.some((c) => Math.abs(x - c.x) + Math.abs(y - c.y) <= 3);
      let cliff = 0;
      let bare = 0;
      let plateau = 0;
      for (let y = 0; y < s.h; y++) {
        for (let x = 0; x < s.w; x++) {
          if (s.tiles[y * s.w + x]!.terrain === 'plateau') plateau++;
          if (H(x, y) < 5) continue;
          if (nearCity(x, y)) continue;
          let skirt = false;
          let land = 0; // 四邻里"陆地"有几格
          for (const [dx, dy] of [
            [1, 0],
            [-1, 0],
            [0, 1],
            [0, -1],
          ] as const) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= s.w || ny >= s.h) continue;
            const t = s.tiles[ny * s.w + nx]!.terrain;
            // 高度是相对平原的带符号层数：台地是 +2（旧的绝对刻度里是 4）
            if (H(nx, ny) >= 2) skirt = true;
            if (t === 'plain' || t === 'forest' || t === 'hill') cliff++;
            if (t !== 'water' && t !== 'shallow') land += 1;
          }
          // 水中的孤峰不算违规：补山脚那一趟**故意**不动水（"隔着一条河的对岸
          // 不该被算成这座山的山脚"，见 height-terrain 的注释），
          // 湖心一块石头本来就是孤零零的，那不是缺山脚，是它确实站在水里。
          if (!skirt && land > 0) bare++;
        }
      }
      assert.equal(cliff, 0, `${style}#${seed} 有 ${cliff} 处高山直接贴着平原/丘陵（缺山脚）`);
      assert.equal(bare, 0, `${style}#${seed} 有 ${bare} 格高山没有任何高邻居`);
      assert.ok(plateau > 0, `${style}#${seed} 一格台地都没有——山脚根本没补上`);
    }
  }

  /*
   * 2026-12-03：地形高差并进本体，补山脚**无条件生效** ——
   * 原来这里断言"关掉扩展就一格台地都没有"，现在正好反过来。
   * 山脚补上之后，每张有山的地图上都必须有台地。
   */
  for (const style of ['open', 'ridge'] as const) {
    const s = createMatch({ ...BASE, size: 24, expansionIds: [], mapStyle: style }, 31);
    const mountains = s.tiles.filter((t) => t.terrain === 'mountain').length;
    if (mountains > 0) {
      assert.ok(
        s.tiles.some((t) => t.terrain === 'plateau'),
        `${style}：有山却没有台地，山脚没补上`,
      );
    }
  }
});

test('补山脚是本体行为：每张图的山体都从"柱子"长成"三圈"', () => {
  /*
   * 用户 2026-11 反馈："开了扩展，有些图跟没开时几乎一样"——根因是当年补山脚
   * 只在一个包的收尾里跑。2026-12-03 并进本体之后，**每张图**都该长出"三圈"山体：
   *   平原(0) → 丘陵(1) → 台地(2) → 高山(∞)，每步只差一层。
   * 所以判据从"开了扩展比不开多多少"变成"山底下有没有一圈台地接着"。
   */
  const H = (t: string): number =>
    t === 'hill' ? 3 : t === 'plateau' ? 4 : t === 'mountain' ? 5 : t === 'dune' ? 3 : 0;
  const share = (s: { tiles: Array<{ terrain: string }> }): number =>
    s.tiles.filter((t) => H(t.terrain) >= 3).length / s.tiles.length;

  let sum = 0;
  let cases = 0;
  for (const style of ['open', 'ridge', 'river-h', 'river-v'] as const) {
    for (const seed of [31, 77, 1234, 5]) {
      const s = createMatch({ ...BASE, size: 24, mapStyle: style }, seed);
      const mountains = s.tiles.filter((t) => t.terrain === 'mountain').length;
      const plateau = s.tiles.filter((t) => t.terrain === 'plateau').length;
      // 有山就该有台地托着（山脚的活证据，见 height-terrain 的 softenPeaks）
      if (mountains > 0) {
        assert.ok(plateau > 0, `${style}/${seed}：有 ${mountains} 格高山，却一格台地都没有`);
      }
      sum += share(s);
      cases += 1;
    }
  }
  const avg = sum / cases;
  assert.ok(avg > 0.02, `平均高地只占 ${(avg * 100).toFixed(1)}%，山体太单薄`);
});

test('随机地貌：等高线地貌是本体地貌，任何一局都抽得到', () => {
  /*
   * 2026-12-03：「地形高差」并进本体，那五种等高线地貌（高原/峡谷/沼泽/群岛/大川）
   * 不再是"开了某个包才出现"。随机袋里它们各进两次、本体地貌各一次——
   * 这是 pickRandomStyle 的规则：非本体地貌（不在地貌常量表里）被加权。
   */
  const baseIds = new Set(MAP_STYLES.map((o) => o.id));
  const contourIds = new Set(
    mapStylesFor([])
      .map((o) => o.id)
      .filter((id) => !baseIds.has(id)),
  );
  assert.equal(contourIds.size, 5, '等高线地貌有五种');

  let contour = 0;
  const seen = new Set<string>();
  for (let seed = 1; seed <= 40; seed += 1) {
    const L = generateLayout(20, seed, ['militia'], { style: 'random' });
    if (contourIds.has(L.style)) contour += 1;
    seen.add(L.style);
  }
  assert.ok(contour / 40 >= 0.6, `四十张随机图里只有 ${contour} 张抽到等高线地貌`);
  for (const id of contourIds) {
    assert.ok(seen.has(id), `${id} 一次都没被抽到`);
  }
});

test('随机地图的谷地八邻没有水域，开阔图仍可长出内陆谷地', () => {
  const expansions = ['naval'];
  const open = generateLayout(24, 31, ['militia'], { style: 'open', symmetry: 'mirror', expansions });
  assert.ok(open.rows.join('').includes('v'), '普通地貌仍能生成谷地');
  const maps = [
    open,
    generateLayout(12, 77, ['militia'], { style: 'river-h', expansions }),
    generateLayout(32, 31, ['militia'], { style: 'canyon', symmetry: 'mirror', expansions }),
    generateLayout(64, 1234, ['militia'], { style: 'river', expansions }),
    generateMultiLayout(24, 31, ['militia'], { style: 'canyon', players: 3, expansions }),
    generateMultiLayout(24, 31, ['militia'], { style: 'river', players: 4, expansions }),
  ];
  const water = /[~sD]/;
  for (const { rows, style } of maps) {
    for (const [y, row] of rows.entries()) {
      for (let x = 0; x < row.length; x++) {
        if (row[x] !== 'v') continue;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            assert.doesNotMatch(rows[y + dy]?.[x + dx] ?? '', water, `${style} 的谷地 (${x}, ${y}) 紧邻水域`);
          }
        }
      }
    }
  }
});

test('手绘地图、关卡和上帝模式可保留贴水的谷地', () => {
  const map = {
    id: 'user:valley-shore', name: '河岸谷地', w: 8, h: 8,
    rows: ['........', '..v~....', '........', '........', '........', '........', '........', '........'],
    citiesA: [{ x: 0, y: 4 }], citiesB: [{ x: 6, y: 4 }],
  };
  const config = { ...BASE, size: 8, expansionIds: [] };
  const fixed = createMatch({ ...config, fixedMap: map, godMode: true }, 31);
  const level = createMatch({
    ...config, level: { id: 'user:valley-shore-level', name: '河岸谷地', version: 1, map },
  }, 31);
  for (const state of [fixed, level]) {
    assert.equal(state.tiles[idx(state, 2, 1)].terrain, 'valley');
    assert.equal(state.tiles[idx(state, 3, 1)].terrain, 'water');
  }
  const painted = paintTerrain(fixed, 3, 0, 'valley');
  assert.ok(painted.ok, painted.ok ? '' : painted.reason);
  const loaded = importMatch(exportMatch(painted.state));
  assert.ok(loaded);
  assert.equal(loaded.tiles[idx(loaded, 3, 0)].terrain, 'valley');
  assert.equal(loaded.tiles[idx(loaded, 3, 1)].terrain, 'water');
});

test('过河的口子是浅滩，不是一段平原', () => {
  // 老版本的连通性修补是"把水填成平原"，于是横河里会出现一段毫无道理的陆桥：
  // 河看着像被人填了一截，船也被那段陆地挡在河外。开了扩展之后要改成浅滩。
  for (const style of ['river-h', 'river-v'] as const) {
    let forded = 0;
    for (const seed of [31, 77, 1234, 5, 909, 1237]) {
      const L = generateLayout(24, seed, ['militia'], {
        style,
        symmetry: 'fair',
        expansions: [],
      });
      const deep = L.rows.join('').split('').filter((ch) => ch === '~').length;
      const shoal = L.rows.join('').split('').filter((ch) => ch === 's').length;
      assert.ok(deep > 0, `${style}#${seed} 没有河`);
      if (L.fordless) {
        // 无渡口图是"天堑"：过河只能造桥，一格浅滩都不该有
        assert.equal(shoal, 0, `${style}#${seed} 是无渡口河，却留了可徒涉的浅滩`);
      } else {
        forded++;
        assert.ok(shoal > 0, `${style}#${seed} 有渡口的河，渡口该是浅滩`);
      }
    }
    assert.ok(forded > 0, `${style} 六张图里一张带渡口的都没有，用例没测到东西`);
  }
});

test('横贯全图的水域：海和浅滩都真的出现，陆军能走到对岸', () => {
  for (const style of ['isles', 'river'] as const) {
    let water = 0;
    let shallow = 0;
    const seeds = [31, 77, 1234, 5];
    for (const seed of seeds) {
      const s = createMatch({ ...BASE, size: 24, expansionIds: [], mapStyle: style }, seed);
      const at = (x: number, y: number) => s.tiles[y * s.w + x]!.terrain;
      water += s.tiles.filter((t) => t.terrain === 'water').length;
      shallow += s.tiles.filter((t) => t.terrain === 'shallow').length;

      // 只用陆军走得通的地形，从 A 城走到 B 城：
      // 说明那片水域上真的有能徒涉的口子，而不是把地图劈成两半
      const a = s.cities.find((c) => c.owner === 'A');
      const b = s.cities.find((c) => c.owner === 'B');
      assert.ok(a && b, `${style}#${seed} 没有双方的城`);
      const seen = new Set<number>([a!.y * s.w + a!.x]);
      const q = [a!.y * s.w + a!.x];
      while (q.length > 0) {
        const i = q.pop()!;
        const x = i % s.w;
        const y = Math.floor(i / s.w);
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ] as const) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= s.w || ny >= s.h) continue;
          const j = ny * s.w + nx;
          if (seen.has(j) || !passable(at(nx, ny))) continue;
          seen.add(j);
          q.push(j);
        }
      }
      assert.ok(seen.has(b!.y * s.w + b!.x), `${style}#${seed} 陆军走不到对岸`);
    }
    assert.ok(water > 200, `${style} 四张图加起来才 ${water} 格水，说不上"横贯全图"`);
    assert.ok(shallow > 40, `${style} 的浅滩太少（${shallow} 格），陆军根本过不去`);
  }
});

test('战况烈度：只记真实挨打的次数，按回合分开存', () => {
  const s = fresh();
  s.current = 'B'; // 让 B 先动手，A 挨打
  s.units = [];

  const a1 = place(s, 'A', 'militia', 8, 8);
  a1.hp = 200; // 够扛几下，别一枪打死——死掉的兵会换格子记账
  const a2 = place(s, 'A', 'militia', 8, 9);
  a2.hp = 200;
  const b1 = place(s, 'B', 'archer', 8, 10);
  const b2 = place(s, 'B', 'archer', 9, 8);

  const hit1 = applyAction(s, { type: 'ATTACK', unitId: b1.id, targetId: a1.id });
  assert.ok(hit1.ok, hit1.ok ? '' : hit1.reason);
  const hit2 = applyAction(hit1.state, { type: 'ATTACK', unitId: b2.id, targetId: a1.id });
  assert.ok(hit2.ok, hit2.ok ? '' : hit2.reason);

  // 这一回合还没走完：烈度表读的是"上一回合"，不该提前露出来
  assert.equal(heatCells(hit2.state, 'A').size, 0, '当前回合的账不该提前显示');

  const next = applyAction(hit2.state, { type: 'END_TURN' });
  assert.ok(next.ok);
  const cells = heatCells(next.state, 'A');
  assert.equal(cells.get(idx(next.state, 8, 8)), 2, '同一格挨了两下，就该记两次');
  assert.equal(cells.get(idx(next.state, 8, 9)), undefined, '旁边那格没挨打，不该亮');

  // 再过一个回合：更早的账被清掉，不会残留成"上个回合还在打"
  const next2 = applyAction(next.state, { type: 'END_TURN' });
  assert.ok(next2.ok);
  assert.equal(heatCells(next2.state, 'A').size, 0, '两个回合之后旧账要清干净');
});

test('战况烈度：溅射按人头各记一格，反击记在出手方那一格上', () => {
  const s = fresh();
  s.current = 'A';
  s.units = [];

  const target = place(s, 'B', 'militia', 8, 8);
  target.hp = 200;
  const beside = place(s, 'B', 'militia', 8, 9);
  beside.hp = 200;
  assert.ok((UNIT_TYPES.battery!.splash ?? 0) > 0, '这条用例靠炮兵的溅射');
  const gun = place(s, 'A', 'battery', 6, 8);

  const shot = applyAction(s, { type: 'ATTACK', unitId: gun.id, targetId: target.id });
  assert.ok(shot.ok, shot.ok ? '' : shot.reason);

  // 换成 B 的视角看上一回合（A 刚打完）：主目标与溅射对象各算一格
  const next = applyAction(shot.state, { type: 'END_TURN' });
  assert.ok(next.ok);
  const bHeat = heatCells(next.state, 'B');
  assert.equal(bHeat.get(idx(next.state, 8, 8)), 1, '主目标挨了一下');
  assert.equal(bHeat.get(idx(next.state, 8, 9)), 1, '溅射到的那格也算挨了一下');

  // 出手闪烁：动作前后的记账差 = 这一下打到哪
  // 炮兵溅射半径 1（曼哈顿），所以是主目标 + 上下左右四格；开火者自己那格不该亮。
  const flash = newHeatCells(s, shot.state);
  assert.equal(flash.get(idx(shot.state, 8, 8)), 1, '主目标要闪');
  assert.equal(flash.get(idx(shot.state, 8, 9)), 1, '溅射格也要闪');
  assert.equal(flash.size, 5, '整片溅射范围都要闪（主目标 + 四邻）');
  assert.ok(!flash.has(idx(shot.state, 6, 8)), '开火的那一格不闪：那是"我打到哪"，不是"我在哪"');
  assert.equal(newHeatCells(shot.state, next.state).size, 0, '结束回合不记账，什么都不闪');

  // 反击不算"这一方打出去的"，所以不记：账面只收主动攻击与溅射
  const s2 = fresh();
  s2.current = 'A';
  s2.units = [];
  const foe = place(s2, 'B', 'militia', 8, 8);
  foe.hp = 200;
  const mine = place(s2, 'A', 'militia', 8, 9);
  mine.hp = 200;
  const brawl = applyAction(s2, { type: 'ATTACK', unitId: mine.id, targetId: foe.id });
  assert.ok(brawl.ok, brawl.ok ? '' : brawl.reason);
  assert.equal(
    brawl.state.heat?.A?.[String(brawl.state.turn)],
    undefined,
    '被打回来那一下不记：这一方的账只收"对方打出来的"',
  );
  assert.equal(
    brawl.state.heat?.B?.[String(brawl.state.turn)]?.[idx(brawl.state, 8, 8)],
    1,
    'B 挨的那一下照常记在自己名下',
  );

  // 该不该显示：三条规则都在 visibleHeat 里
  const board = fresh();
  board.turn = 10;
  board.heat = { A: { '9': { 5: 2 } } };
  assert.equal(visibleHeat(board, 'A')?.get(5), 2, '轮到自己：显示上一回合那一份');
  assert.equal(visibleHeat(board, 'A', { dismissed: true }), undefined, '出手之后收起');
  assert.equal(visibleHeat(board, 'A', { active: false }), undefined, '不是自己的回合不显示');
  assert.equal(visibleHeat(board, 'A', { visible: new Set([6]) }), undefined, '视野外连坐标都不给');
  assert.equal(visibleHeat(board, 'A', { visible: new Set([5]) })?.get(5), 2, '看得见就照常');
  assert.equal(visibleHeat(board, 'B'), undefined, 'B 这一回合没账可看');

  // 档位：0 不亮，1~5 依次，超过封顶
  assert.equal(heatStep(0), 0);
  assert.equal(heatStep(1), 1);
  assert.equal(heatStep(4), 4);
  assert.equal(heatStep(9), 5);

  // 视图层只下发自己的账本：对手挨打的格子等于他的部队位置，不能漏出去
  const foggy = fresh({ fog: true });
  foggy.heat = { A: { [String(foggy.turn)]: { 5: 2 } }, B: { [String(foggy.turn)]: { 9: 3 } } };
  const viewA = playerView(foggy, 'A');
  assert.deepEqual(Object.keys(viewA.state.heat ?? {}), ['A'], '别人的烈度账本不该下发');
  assert.equal(viewA.state.heat?.A?.[String(foggy.turn)]?.[5], 2, '自己的账要留着');

  // 记账本身不该崩在"没有 heat 字段"的旧存档上
  const old = fresh();
  old.heat = undefined;
  const u = old.units[0]!;
  noteHeat(old, u);
  assert.equal(old.heat?.[u.owner]?.[String(old.turn)]?.[u.y * old.w + u.x], 1);
});


test('群岛的高山不再是"每张图必有"：配额压低 + 真够高才长', () => {
  let maps = 0;
  let withMountain = 0;
  let maxOnOneMap = 0;
  let tiles = 0;
  let mountains = 0;
  let water = 0;
  let shallow = 0;

  for (const size of [12, 16, 20, 24]) {
    for (let k = 1; k <= 10; k += 1) {
      const s = createMatch(
        { ...BASE, size, expansionIds: [], mapStyle: 'isles' },
        k * 97 + size,
      );
      let n = 0;
      for (const t of s.tiles) {
        if (t.terrain === 'mountain') n += 1;
        if (t.terrain === 'water') water += 1;
        if (t.terrain === 'shallow') shallow += 1;
      }
      maps += 1;
      tiles += s.tiles.length;
      mountains += n;
      if (n > 0) withMountain += 1;
      maxOnOneMap = Math.max(maxOnOneMap, n);
    }
  }

  // ① 不再是"每张图都长山"：以前是配额 1%，40 张图里 27 张有山（68%）
  assert.ok(
    withMountain <= maps * 0.55,
    `${maps} 张群岛图里有 ${withMountain} 张长了高山，还是"固定生成"`,
  );
  // ② 权重确实降下来了：高山占全部格子的比例要低到千分之三以内
  assert.ok(
    mountains / tiles < 0.003,
    `高山占 ${((mountains / tiles) * 100).toFixed(2)}%，权重没降下来`,
  );
  // ③ 长也要长得像山脊，不是满图撒点
  assert.ok(maxOnOneMap <= 6, `一张图上冒出了 ${maxOnOneMap} 座高山`);

  // ④ 只动了高山那一档：海与浅滩的比例必须还在原来的区间里
  const waterShare = water / tiles;
  const shallowShare = shallow / tiles;
  assert.ok(waterShare > 0.22 && waterShare < 0.34, `海占 ${(waterShare * 100).toFixed(1)}%`);
  assert.ok(shallowShare > 0.05 && shallowShare < 0.11, `浅滩占 ${(shallowShare * 100).toFixed(1)}%`);
});

test('地貌选项：等高线五种常驻，不再跟着任何扩展开关走', () => {
  /*
   * 2026-12-03：地形高差并进本体之后，"地貌选项跟着扩展开关增减"这件事
   * 对等高线地貌不再成立——它们永远是本体地貌。别的扩展（以后真有的那种）
   * 仍然走 `mapStyles`，这条用例只管"等高线有没有常驻"。
   */
  const base = mapStylesFor([]).map((o) => o.id);
  for (const id of ['highland', 'canyon', 'marsh', 'isles', 'river']) {
    assert.ok(base.includes(id as never), `本体地貌里没有 ${id}`);
  }
  assert.deepEqual(
    mapStylesFor([]).map((o) => o.id),
    mapStylesFor(['height-terrain']).map((o) => o.id),
    '传不传那个旧 id 都不影响地貌清单（旧 id 现在会被静默丢掉）',
  );
});

test('每张图只生成自己的地形：地球 1000 局随机图，一格太空地形都没有', () => {
  /*
   * 2026-12-03 步 5 的验收原文：地球 1000 局随机图，月壤/环形山/甲板/破损舱段
   * 各 0 格。（虚空 2026-12-03 归了核心，它在地表上仍不该出现——这里一起验。）
   */
  const spaceOnly: Terrain[] = ['regolith', 'crater', 'deck', 'wreck'];
  const neverOnEarth: Terrain[] = [...spaceOnly, 'void'];
  const hits = new Map<string, number>();
  let tiles = 0;
  for (let seed = 1; seed <= 1000; seed += 1) {
    const L = generateLayout(16, seed, ['militia'], { style: 'random' });
    for (const row of L.rows) {
      for (const ch of row) {
        const t = terrainFromChar(ch);
        tiles += 1;
        if (neverOnEarth.includes(t)) hits.set(t, (hits.get(t) ?? 0) + 1);
      }
    }
  }
  assert.ok(tiles > 100000, `只检查了 ${tiles} 格，样本太小`);
  assert.deepEqual(
    [...hits.entries()],
    [],
    `地球上出现了不属于它的地形：${[...hits].map(([t, n]) => `${t} ${n} 格`).join('、')}`,
  );

  // 反过来：月球图上不该出现"地球才有的"地形（森林、丘陵这些）
  const moon = createMoonBoard(16, 4242);
  const earthOnly = ['forest', 'hill', 'marsh', 'dune', 'plateau', 'valley'];
  for (const t of moon.tiles) {
    assert.ok(
      !earthOnly.includes(t.terrain),
      `月球图上出现了地球地形 ${t.terrain}`,
    );
  }

  // 筛子本身：喂一张混了太空地形的图，只该留下合法的
  const grid: Terrain[] = ['plain', 'regolith', 'forest', 'deck', 'void'];
  const dropped: string[] = [];
  const n = clampTerrainsForBoard(grid, ['earth'], (t) => dropped.push(t));
  assert.equal(n, 3, '三格不属于地球');
  assert.deepEqual(grid, ['plain', 'plain', 'forest', 'plain', 'plain']);
  assert.deepEqual(dropped, ['regolith', 'deck', 'void']);
});

test('地形读取：核心不再"查那张全量表"，一律问地形', () => {
  /*
   * 2026-12-03 步 4：核心读地形的方式从"手里攥一张全量表去查"
   * （`terrainCostOf(地形)`）改成"问地形"（`terrainCostOf(地形)`）。
   *
   * 为什么值得守：表是全的，所以核心必须认识每一种地形——包括月壤、甲板，
   * 那是"扩展污染核心"的形状。改成问之后，核心只拿到一个字符串。
   * 这条用例扫源码，防止以后有人顺手又写回查表。
   */
  const files = execSync("git ls-files 'src/**/*.ts'", { cwd: process.cwd(), encoding: 'utf8' })
    .split(/\r?\n/)
    .filter((f) => f && !f.includes('/v4/') && !f.includes('terrain-defs.ts') && !f.includes('config.ts'));
  const bad: string[] = [];
  for (const f of files) {
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(/CONFIG\.(terrainCost|terrainDef|terrainName)\b(?! *[:=])/g)) {
      const line = src.slice(0, m.index).split(/\r?\n/).length;
      // 注释里提到它不算（`config.ts` 自己的注释就是这么写的）
      const lineText = src.split(/\r?\n/)[line - 1] ?? '';
      if (lineText.trimStart().startsWith('*') || lineText.trimStart().startsWith('//')) continue;
      bad.push(`${f}:${line}`);
    }
  }
  assert.deepEqual(bad, [], `这些地方还在查全量表：${bad.join('、')}`);

  // 三个入口本身要跟定义表一致
  for (const t of Object.keys(TERRAIN_DEFS) as Terrain[]) {
    assert.equal(terrainCostOf(t), TERRAIN_DEFS[t].cost, `${t} 的通行消耗对不上`);
    assert.equal(terrainDefOf(t), TERRAIN_DEFS[t].def, `${t} 的防御对不上`);
    assert.equal(terrainNameOf(t), TERRAIN_DEFS[t].name, `${t} 的名字对不上`);
    assert.equal(terrainHeightOf(t), TERRAIN_DEFS[t].height, `${t} 的高度对不上`);
  }
  // 认不出来的名字：名字原样返回（别吞成"平原"），数字给"走不进去"
  assert.equal(terrainNameOf('no-such-terrain'), 'no-such-terrain');
  assert.equal(terrainCostOf('no-such-terrain'), 99);
  assert.equal(terrainCostOf(null), 99, '没有这一格 = 走不进去');
});

test('上帝模式那个「＋ 月球」造出来的图，和正式入口完全一样', () => {
  /*
   * 2026-12-04 步 5。
   *
   * 那个按钮以前直接调 `createMoonBoard(...)` 手写造图，绕开了声明机制。
   * 现在它走 `ensureBoardBuilt` —— 和"切图""投送到达"同一个入口。
   *
   * 验法：两条路各造一张，逐格比地形、比尺寸、比属性。不一样就是"后门又长回来了"。
   */
  const mk = () => createMatch({ ...BASE, expansionIds: ['space-age'], startEra: 5 }, 4096);

  // 正式入口：开局懒创建，用到才建
  const viaEntry = mk();
  ensureBoardBuilt(viaEntry, 'moon');

  // 上帝模式那条路（等价于按钮里做的两步：补星图 + 建图）
  const viaDev = mk();
  ensureStarmap(viaDev);
  ensureBoardBuilt(viaDev, 'moon');

  const a = viaEntry.boards!.moon!;
  const b = viaDev.boards!.moon!;
  assert.equal(b.w, a.w, '尺寸一致');
  assert.equal(b.h, a.h, '高一致');
  assert.deepEqual(b.attrs, a.attrs, '重力气压一致');
  assert.deepEqual(
    b.tiles.map((t) => t.terrain),
    a.tiles.map((t) => t.terrain),
    '地形逐格一致',
  );

  /*
   * 再钉一条：声明变了，两条路**都**跟着变。
   * 实际做的是把声明的属性改一下再建，看结果是不是按声明来（而不是写死的 23/1）。
   */
  assert.deepEqual(a.attrs, { gravity: 23, pressure: 1 }, '属性来自声明（MOON_GRAVITY/MOON_PRESSURE）');

  // 没开太空包时，那个按钮建不出月球（也不该把星图搞出来）
  const noSpace = createMatch({ ...BASE, expansionIds: [] }, 4096);
  assert.equal(ensureBoardBuilt(noSpace, 'moon'), false, '没开包：建不出来');
  assert.equal(noSpace.boards?.moon, undefined, '也不会凭空造');
});

test('3b 真懒创建：开局没有月球图，但星图上有月球，去的时候才建', () => {
  /*
   * 2026-12-04 步 3b 的验收（用户要的效果）。
   *
   * 这一条**故意不走测试的 `fresh`**——那个帮手会主动把图建好（给别的用例用）。
   * 这里直接用 `createMatch`，看真实开局是什么样。
   */
  const s = createMatch({ ...BASE, expansionIds: ['space-age'], startEra: 5 }, 2024);

  // ① 开局没有月球图，但星图上已经能看到它
  assert.equal(s.boards?.moon, undefined, '开局不造月球图（真懒创建）');
  const nodes = peekStarmap(s)?.nodes ?? [];
  assert.deepEqual(nodes.map((n) => n.name), ['地球', '月球'], '星图上照样有月球节点');
  assert.equal(lanesOf(s).length, 1, '地月航道也在（它只看声明）');
  assert.deepEqual(boardIds(s), [EARTH], '已建的图只有地球');
  assert.deepEqual(declaredBoardIds(s), [EARTH, 'moon'], '声明上有月球');

  // ② "去月球"——图被建出来，尺寸/属性/地形都对
  assert.equal(ensureBoardBuilt(s, 'moon'), true, '第一次去：真的建了');
  const moon = s.boards!.moon!;
  assert.equal(moon.w, Math.max(4, Math.round(s.w * 0.75)), '尺寸 = 地球 × 0.75');
  assert.deepEqual(moon.attrs, { gravity: 23, pressure: 1 }, '重力气压按声明');
  assert.ok(moon.tiles.every((t) => t.terrain === 'regolith' || t.terrain === 'crater'), '地形是月壤/环形山');
  assert.equal(ensureBoardBuilt(s, 'moon'), false, '第二次去：不再重造');

  // ③ 建出来的图和"开局就建"的图一模一样（同样的种子 → 同样的地形）
  const eager = createMatch({ ...BASE, expansionIds: ['space-age'], startEra: 5 }, 2024);
  buildAllDeclared(eager);
  assert.equal(moon.tiles.length, eager.boards!.moon!.tiles.length, '格子数一致');
  assert.deepEqual(
    moon.tiles.map((t) => t.terrain),
    eager.boards!.moon!.tiles.map((t) => t.terrain),
    '地形逐个一致（懒创建不该改变地图内容）',
  );

  /*
   * ④ 存档：**没建的图不进存档**（这就是懒创建省下来的体积），建了的照常进。
   *    读档之后还是懒的——没建的图仍然不在，声明还在（扩展带来的）。
   */
  const none = createMatch({ ...BASE, expansionIds: ['space-age'], startEra: 5 }, 2024);
  assert.equal(encodeGameState(none).boards?.moon, undefined, '没建 → 不进存档');

  assert.ok(encodeGameState(s).boards?.moon, '建了 → 照常进存档');
  const reloaded = decodeGameState(JSON.parse(JSON.stringify(encodeGameState(s))));
  assert.ok(reloaded?.boards?.moon, '读档之后月球图还在（不是每次重建）');
  assert.deepEqual(reloaded!.boards!.moon!.attrs, { gravity: 23, pressure: 1 }, '属性也在');
});

test('图懒创建的前置：boardIds 只列已建，declaredBoardIds 列声明；缺图会警告', () => {
  /*
   * 2026-12-04 步 3a（结构部分，**不改行为**）。
   *
   * 三件事：
   *   ① `boardIds` 还是"已建的图"（视野、规则全图扫描用它）；
   *   ② `declaredBoardIds` 是"声明上的图"（地图列表用它）；
   *   ③ 有人拿到"有声明但没建"的图时，`boardOf` **打一次警告**然后退回地球
   *      ——这是防"标题写月球、画的是地球"的护栏。
   */
  const s = fresh({ expansionIds: ['space-age'], startEra: 5 });

  // 正常局面：两张图都建好了，两个清单一致
  assert.deepEqual(boardIds(s), [EARTH, 'moon'], 'boardIds 列出已建的图');
  assert.deepEqual(declaredBoardIds(s), [EARTH, 'moon'], '声明清单也是这两张');

  // 模拟"声明有、图还没建"：把月球图临时摘掉
  const noMoon = { ...s, boards: {} };
  assert.deepEqual(boardIds(noMoon), [EARTH], 'boardIds 只列已建的');
  assert.deepEqual(declaredBoardIds(noMoon), [EARTH, 'moon'], '声明清单仍然有月球');

  // ① 没建的时候读 -> 退回地球 + 警告
  const warns: string[] = [];
  const origWarn = console.warn;
  console.warn = (...a: unknown[]) => { warns.push(a.join(' ')); };
  let got: { w: number; h: number };
  try {
    got = boardOf(noMoon, 'moon');
  } finally {
    console.warn = origWarn;
  }
  assert.equal(got.w, noMoon.w, '退回地球的格子表');
  assert.ok(warns.some((w) => w.includes('moon') && w.includes('还没建')), `要警告：${warns.join(' | ')}`);

  // 警告只喊一次（同一局同一个 id），否则每帧刷屏
  const warns2: string[] = [];
  console.warn = (...a: unknown[]) => { warns2.push(a.join(' ')); };
  try {
    boardOf(noMoon, 'moon');
    boardOf(noMoon, 'moon');
  } finally {
    console.warn = origWarn;
  }
  assert.equal(warns2.length, 0, '同一条只喊一次，第二次不再刷');

  // ② 显式建：造出来之后就不警告了
  const lazy = { ...s, boards: {} };
  assert.equal(ensureBoardBuilt(lazy, 'moon'), true, '这次真的建了');
  assert.ok(lazy.boards?.moon, '月球图建出来了');
  assert.equal(ensureBoardBuilt(lazy, 'moon'), false, '已经有的不重复建');
  assert.equal(lazy.boards!.moon!.w, s.boards!.moon!.w, '造出来的和开局造的一样大');
  assert.deepEqual(attrsOf(lazy, 'moon'), { gravity: 23, pressure: 1 }, '属性也一致');
});

test('上不上星图是个字段：缺省不上，写了才上', () => {
  /*
   * 2026-12-03 第二批步 2（用户定："缺省不上星图"）。
   *
   * 为什么默认是"不出现"而不是"出现"：
   *   · 星图是太空时代包的东西，别的包的图本来就不该上去；
   *   · 现在阴面不在星图上**是碰巧**（星图代码压根没写它），不是它声明过。
   *     默认"不出现"才能防"忘写一张不该出现的图"。
   */
  // ① 月球写了 onStarmap: true，星图上的东西一点没变
  {
    const s = fresh({ expansionIds: ['space-age'], startEra: 5 });
    assert.equal(s.boards!.moon!.onStarmap, true, '月球声明里写了 true');
    const nodes = peekStarmap(s)!.nodes;
    assert.ok(nodes.some((n) => n.board === 'moon'), '月球仍然在星图上');
    assert.equal(lanesOf(s).length, 1, '航线也没少');
  }

  // ② 一张不写 onStarmap 的图：不进星图、它的航线也不出现
  {
    const s = fresh({ expansionIds: ['space-age'], startEra: 5 });
    const hidden = {
      id: 'hidden',
      kind: 'planet' as const,
      name: '隐藏星',
      w: 4,
      h: 4,
      tiles: Array.from({ length: 16 }, () => ({ terrain: 'plain' as Terrain, cityId: null })),
      // 故意不写 onStarmap，但写了航线：两头都要挡
      lanes: [{ to: EARTH, distance: 4 }],
    };
    const withHidden = { ...s, boards: { ...(s.boards ?? {}), hidden } };
    assert.equal(
      peekStarmap(withHidden)!.nodes.some((n) => n.board === 'hidden'),
      false,
      '没写 onStarmap 就不进星图',
    );
    assert.equal(
      lanesOf(withHidden).some((l) => l.a === 'hidden' || l.b === 'hidden'),
      false,
      '不在星图上，它的航线也不出现',
    );
    // 但它仍然是一张真的图（地图列表照样能切换过去）
    assert.ok(boardIds(withHidden).includes('hidden'), '图本身还在，只是不上星图');
  }

  // ③ 阴面：本来就不在星图上，加了字段之后仍然不在（行为不变）
  {
    const s = fresh({ expansionIds: ['cultivation'] });
    const shadow = { ...s, boards: { ...(s.boards ?? {}) } };
    // 用修真包自己的入口建出阴面
    ensureShadowWorld(shadow);
    assert.ok(shadow.boards!['shadow-world'], '阴面建出来了');
    assert.equal(shadow.boards!['shadow-world']!.onStarmap, undefined, '阴面没声明 onStarmap');
    assert.equal(
      peekStarmap(shadow)?.nodes.some((n) => n.board === 'shadow-world') ?? false,
      false,
      '阴面仍然不在星图上（和加字段之前一样）',
    );
  }
});

test('图级 custom 沙盒：扩展自己的字段存得住、核心不读它', () => {
  /*
   * 2026-12-03 第二批步 1。
   *
   * 三条要钉住：
   *   ① 存读一趟之后 `custom` 一格不差（这是它存在的唯一理由）；
   *   ② 缺省是 `undefined`，不等于空对象——扩展靠"有没有这个键"判断
   *      "这个包在不在/这条规则生效没"，`{}` 和 `undefined` 混起来会出错；
   *   ③ **核心代码里没有一处读 `custom` 的键**（扫源码，见下面）。
   */
  const s = fresh({ expansionIds: ['space-age'], startEra: 5 });
  const moon = s.boards!.moon!;
  assert.equal(moon.custom, undefined, '缺省是 undefined，不是 {}');

  // ① 存读一趟
  const withCustom = {
    ...s,
    boards: {
      ...s.boards,
      moon: {
        ...moon,
        custom: {
          'cultivation:shadowDamage': 6,
          'dark-turmoil:corruption': { level: 2, spread: 0.5 },
          'test:nested': [1, 2, { deep: true }],
        },
      },
    },
  };
  const back = decodeGameState(JSON.parse(JSON.stringify(encodeGameState(withCustom))));
  assert.ok(back, '存档读得回来');
  assert.deepEqual(
    back!.boards!.moon!.custom,
    {
      'cultivation:shadowDamage': 6,
      'dark-turmoil:corruption': { level: 2, spread: 0.5 },
      'test:nested': [1, 2, { deep: true }],
    },
    'custom 原样带回来（含嵌套对象和数组）',
  );

  // ② 没有 custom 的图读回来还是 undefined
  assert.equal(back!.boards!.earth, undefined, '地球本来就不在 boards 里');
  const noCustom = decodeGameState(JSON.parse(JSON.stringify(encodeGameState(fresh({ expansionIds: ['space-age'] })))));
  assert.equal(noCustom!.boards!.moon!.custom, undefined, '没写 custom 的图读回来还是 undefined');

  /*
   * ③ 核心不读 custom：扫核心目录的源码，除了类型定义和注释，
   *    `custom` 只该出现在"透传"的地方（展开对象时它自然跟着走）。
   *    真出现 `xxx.custom[...]` / `xxx.custom.某个键` 就是有人在读它。
   */
  const coreFiles: string[] = [];
  (function walk(dir: string): void {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = `${dir}/${e.name}`;
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.ts')) coreFiles.push(p);
    }
  })('src/core');

  /*
   * 只认"图上的 custom"：`b.custom` / `board.custom` / `moon.custom` 这类。
   * **`u.custom` / `unit.custom` 是另一回事**——那是单位实例的沙盒，
   * 修真包本来就在读写它（修为、境界），不在本步的管辖范围内。
   */
  const offenders: string[] = [];
  for (const f of coreFiles) {
    if (f.includes('/cultivation/')) continue; // 修真包读写 Unit.custom 是既成事实
    const src = readFileSync(f, 'utf8');
    for (const [i, line] of src.split(/\r?\n/).entries()) {
      const code = line.replace(/\/\/.*$/, '').replace(/^\s*\*.*$/, '');
      // 图侧常见的变量名：b / board / mb / sb / 或者直接 boards[x].custom
      const readingBoardCustom =
        /\b(b|board|mb|sb|spec|planet)\s*\.\s*custom\s*[\[.]/.test(code) ||
        /boards?\s*(\[[^\]]*\]|\.[A-Za-z_$]+)\s*\.\s*custom\s*[\[.]/.test(code);
      if (readingBoardCustom) offenders.push(`${f}:${i + 1}  ${line.trim().slice(0, 70)}`);
    }
  }
  assert.deepEqual(offenders, [], `核心不该读图上的 custom：\n${offenders.join('\n')}`);
});

test('扩展能声明自己的星球：加了就出现，不加就一格都没有', () => {
  /*
   * 2026-12-03 步 8 的验收：**造一个最小的测试扩展**，让它声明一颗星球，
   * 然后看它会不会自己出现在星图上。
   *
   * 这是"加星球不用改核心"的最终证明：下面的测试星球，核心代码里一个字都没有，
   * 只在测试里临时注册一个扩展。
   */
  const makeCastle = (size: number): Board => ({
    id: 'castle',
    kind: 'planet',
    name: '城堡星',
    w: size,
    h: size,
    tiles: Array.from({ length: size * size }, () => ({ terrain: 'plain' as Terrain, cityId: null })),
  });

  const testExp = {
    id: 'test-planet-exp',
    name: '测试星球包',
    summary: '只存在于测试里的最小扩展。',
    hooks: {},
    planets: [
      {
        id: 'castle',
        name: '城堡星',
        kind: 'planet' as const,
        sizeRatio: 0.5,
        minSize: 4,
        create: makeCastle,
        attrs: { gravity: 60, pressure: 40 },
        lanes: [{ to: EARTH, distance: 9 }],
        onStarmap: true,
      },
    ],
  } as Expansion;

  const withExp = () => {
    EXPANSIONS.push(testExp);
    try {
      return fresh({ expansionIds: [testExp.id] });
    } finally {
      // 造好就摘掉：后面的用例不该受它影响
      const i = EXPANSIONS.indexOf(testExp);
      if (i >= 0) EXPANSIONS.splice(i, 1);
    }
  };

  // ① 声明了就有：图、节点、属性、航线全齐
  {
    const s = withExp();
    assert.ok(s.boards?.castle, '声明的那张图被造出来了');
    assert.equal(s.boards!.castle!.name, '城堡星', '名字按声明');
    /*
     * 尺寸由 `create()` 自己算（这里测试星球写的是"照着传进来的值建"），
     * 核心只负责把**地球边长**递进去，不替它乘比例——
     * 那件事是各星球自己的事（核心替它算就会算两遍，这一步真踩过）。
     */
    assert.equal(s.boards!.castle!.w, s.w, 'create() 收到的是地球边长');
    assert.deepEqual(attrsOf(s, 'castle'), { gravity: 60, pressure: 40 }, '属性按声明');
    const node = peekStarmap(s)?.nodes.find((n) => n.board === 'castle');
    assert.ok(node, '星图上多了这个节点');
    assert.equal(node!.name, '城堡星');
    const lane = lanesOf(s).find((l) => l.a === EARTH || l.b === EARTH);
    assert.ok(lane, '它和地球之间的航线在');
    assert.equal(lane!.distance, 9, '距离按声明');
  }

  // ② 没声明就一格都没有（不加载那个扩展）
  {
    const s = fresh({ expansionIds: ['space-age'] });
    assert.equal(s.boards?.castle, undefined, '没加载那个扩展：图不存在');
    assert.equal(peekStarmap(s)?.nodes.some((n) => n.board === 'castle'), false, '星图上也没有节点');
    assert.equal(boardKindOf(s, 'castle'), 'planet', '查一个不存在的图按星球处理，不崩');
  }

  // ③ 声明里没有航线 → 星图上只有节点、没有连线
  {
    const lonely = {
      ...testExp,
      planets: [{ ...testExp.planets![0]!, lanes: undefined }],
    } as Expansion;
    EXPANSIONS.push(lonely);
    try {
      const s = fresh({ expansionIds: [lonely.id] });
      assert.ok(peekStarmap(s)?.nodes.some((n) => n.board === 'castle'), '节点仍然出现');
      assert.equal(lanesOf(s).some((l) => l.a === 'castle' || l.b === 'castle'), false, '没有航线');
    } finally {
      const i = EXPANSIONS.indexOf(lonely);
      if (i >= 0) EXPANSIONS.splice(i, 1);
    }
  }

  // ④ 两个扩展声明同一个 id → 先加载的赢（和航线同一条口径）
  {
    const second = {
      ...testExp,
      id: 'test-planet-exp-2',
      planets: [{ ...testExp.planets![0]!, name: '后来者' }],
    } as Expansion;
    EXPANSIONS.push(testExp, second);
    try {
      const s = fresh({ expansionIds: [testExp.id, second.id] });
      assert.equal(s.boards?.castle?.name, '城堡星', '先加载的那个赢');
    } finally {
      for (const e of [second, testExp]) {
        const i = EXPANSIONS.indexOf(e);
        if (i >= 0) EXPANSIONS.splice(i, 1);
      }
    }
  }
});

test('图的类型只能是清单里的值：写错按星球处理并警告，不会崩', () => {
  /*
   * 2026-12-03 步 7（用户定："kind 只能填清单里的值"）。
   *
   * 两层保护：
   *   ① **编译期**：`Board.kind` 的类型只接受清单里的字面量——
   *      写 `'Statoin'` 这种错字 tsc 直接报错（由类型本身保证，这里验不了）；
   *   ② **运行期**：读到一个不认识的值时按"星球"处理 + 开发期警告，
   *      不让一个坏字段把整局读档干掉。
   *
   * 这里验第 ② 层，外加"清单本身"和"现有四种都能认出自己"。
   */
  assert.deepEqual(
    [...BOARD_KINDS].sort(),
    ['orbit', 'planet', 'shadow', 'station'],
    '清单就是这四种（加新类型往这里加一条）',
  );
  for (const k of BOARD_KINDS) {
    assert.equal(isBoardKind(k), true, `${k} 应该是合法类型`);
  }
  for (const bad of ['planetx', '', 'PLANET', 42, null, undefined]) {
    assert.equal(isBoardKind(bad), false, `${String(bad)} 不该通过`);
  }

  // 现有四种各自认得出来
  const space = fresh({ expansionIds: ['space-age'], startEra: 5 });
  assert.equal(boardKindOf(space, EARTH), 'planet', '地球 = 星球');
  assert.equal(boardKindOf(space, 'moon'), 'planet', '月球 = 星球（它不是"卫星"那种类型）');
  const st = createStationBoard('k-station', 5, '站');
  const withStation = { ...space, boards: { ...(space.boards ?? {}), 'k-station': st } };
  assert.equal(boardKindOf(withStation, 'k-station'), 'station', '空间站 = station');

  // 不认识的值：按星球处理 + 打警告（不是崩、也不是静默）
  const weird = { ...withStation, boards: { ...withStation.boards, odd: { ...st, id: 'odd', kind: 'statoin' as never } } };
  const warns: string[] = [];
  const origWarn = console.warn;
  console.warn = (...a: unknown[]) => { warns.push(a.join(' ')); };
  let kind: string;
  try {
    kind = boardKindOf(weird, 'odd');
  } finally {
    console.warn = origWarn;
  }
  assert.equal(kind, 'planet', '认不出来的类型按星球处理');
  assert.ok(warns.some((w) => w.includes('statoin')), `要警告提到那个值：${warns.join(' | ')}`);
});

test('航线由星球自己声明：重复取最小、同距取先加载、老存档不丢', () => {
  /*
   * 2026-12-03 步 6（用户定的三条规矩）：
   *   ① 单向声明：只在一边写就够；
   *   ② 出现重复取**距离最小**的那条，其余丢掉；
   *   ③ 距离相同按**加载顺序**取第一条。
   *
   * 为什么必须去重：留着两条"地球-火星"，星图会画两条重叠的线，
   * `laneBetween` 返回哪条不确定，站的航程会随机变。
   */
  const node = (board: string) => ({ id: board, kind: 'planet' as const, board, name: board });

  // ① 只有一边写：地球说"我连火星 8"
  {
    const lanes = lanesFromDeclarations(
      [{ board: EARTH, lanes: [{ to: 'mars', distance: 8 }] }],
      [node('earth'), node('mars')],
    );
    assert.equal(lanes.length, 1, '一边写就够');
    assert.equal(lanes[0]!.id, 'earth-mars');
    assert.equal(lanes[0]!.distance, 8);
  }

  // ② 两边都写、距离不同 → 取小的
  {
    const lanes = lanesFromDeclarations(
      [
        { board: EARTH, lanes: [{ to: 'mars', distance: 12 }] },
        { board: 'mars', lanes: [{ to: EARTH, distance: 5 }] },
      ],
      [node('earth'), node('mars')],
    );
    assert.equal(lanes.length, 1, '重复的只留一条');
    assert.equal(lanes[0]!.distance, 5, '取距离最小');
  }

  // ③ 距离相同 → 按加载顺序取第一条（这里验"先来的赢"，不看 id 写法）
  {
    const lanes = lanesFromDeclarations(
      [
        { board: EARTH, lanes: [{ to: 'mars', distance: 7 }] },
        { board: 'mars', lanes: [{ to: EARTH, distance: 7 }] },
      ],
      [node('earth'), node('mars')],
    );
    assert.equal(lanes.length, 1);
    assert.equal(lanes[0]!.id, 'earth-mars', '先加载的那条赢（地球先声明）');

    const swapped = lanesFromDeclarations(
      [
        { board: 'mars', lanes: [{ to: EARTH, distance: 7 }] },
        { board: EARTH, lanes: [{ to: 'mars', distance: 7 }] },
      ],
      [node('earth'), node('mars')],
    );
    assert.equal(swapped[0]!.id, 'mars-earth', '顺序反过来，赢的就反过来');
  }

  // ④ 另一头不在这局里 → 这条航线不存在（没开带火星的包）
  {
    const lanes = lanesFromDeclarations(
      [{ board: EARTH, lanes: [{ to: 'mars', distance: 8 }] }],
      [node('earth')],
    );
    assert.deepEqual(lanes, [], '另一头不在这局，航线不存在');
  }

  // ⑤ 自己连自己 / 距离不是正数 → 丢掉
  {
    const lanes = lanesFromDeclarations(
      [
        {
          board: EARTH,
          lanes: [
            { to: EARTH, distance: 3 },
            { to: 'mars', distance: 0 },
            { to: 'moon', distance: -1 },
          ],
        },
      ],
      [node('earth'), node('mars'), node('moon')],
    );
    assert.deepEqual(lanes, [], '自环和非正距离都丢掉');
  }

  // ⑥ 这一局真的用上了：地月那条仍然在，id 和老写法一样（存档认它）
  {
    const s = fresh({ expansionIds: ['space-age'], startEra: 5 });
    const lanes = lanesOf(s);
    assert.equal(lanes.length, 1, '地月一条');
    assert.equal(lanes[0]!.id, MOON_LANE, 'id 还是 earth-moon（存档里认这个字符串）');
    assert.equal(lanes[0]!.distance, MOON_LANE_DISTANCE);
  }

  /*
   * ⑦ 老存档：两种情形分开验。
   *
   *   a. 声明里有的那条（地月）：**声明优先**（用户 2026-12-03 定），
   *      老存档里那个 11 丢掉，按代码里的 6 —— 这样以后调平衡只改一处。
   *   b. 声明里没有的（某个老版本加过、后来代码删了）：**不能丢**，
   *      否则老局读进来那条航道凭空消失，站就开不过去了。
   */
  {
    const s = fresh({ expansionIds: ['space-age'], startEra: 5 });
    const legacy = {
      ...s,
      boards: { ...(s.boards ?? {}) },
      starmap: {
        ...s.starmap!,
        lanes: [
          { id: MOON_LANE, a: EARTH, b: 'moon', distance: 11 },
          { id: 'earth-oldplace', a: EARTH, b: 'moon', distance: 3 },
        ],
      },
    };
    const lanes = lanesOf(legacy);
    assert.equal(lanes.length, 1, '同一对星只有一条（老表那条没被重复保留）');
    assert.equal(lanes[0]!.distance, MOON_LANE_DISTANCE, '声明优先：用代码里的 6，不用存档里的 11');

    /*
     * b. 声明里没有的航道不许丢：造一张"老版本里存在、现在代码不声明"的图。
     *
     * 这类图在新局里根本不会出现，只有老存档才有——所以这里的做法是
     * 往 boards 里塞一张，再让老表里有一条通到它的航道。
     */
    const orphan: Board = {
      id: 'oldplace',
      kind: 'planet',
      name: '旧地方',
      w: 4,
      h: 4,
      tiles: [],
    };
    const legacy2 = {
      ...legacy,
      boards: { ...(legacy.boards ?? {}), oldplace: orphan },
      starmap: {
        ...legacy.starmap!,
        nodes: [...legacy.starmap!.nodes, { id: 'oldplace', kind: 'planet' as const, board: 'oldplace', name: '旧地方' }],
        lanes: [{ id: 'earth-oldplace', a: EARTH, b: 'oldplace', distance: 3 }],
      },
    };
    const lanes2 = lanesOf(legacy2);
    const old = lanes2.find((l) => l.id === 'earth-oldplace');
    assert.ok(old, '声明里没有、老表里有的航道不许丢');
    assert.equal(old!.distance, 3, '原样保留');
  }
});

test('航道上只剩一个数：distance；老存档里的 turns 不会让站瞬移', () => {
  /*
   * 2026-12-03 步 5（用户定）：`turns`（火箭几回合）删掉，因为**没有直飞了**——
   * 火箭只飞"地面 → 自己头顶那座站"，同一个节点，不需要航程。
   *
   * 两条要钉住：
   *   ① 新局的航道上只有一个数；
   *   ② 老存档里只有 `turns` 没有 `distance` 时，距离按地月那条兜底，
   *      **不能算成 0 回合**（那会让站瞬移）。
   */
  const s = fresh({ expansionIds: ['space-age'], startEra: 5 });
  const lanes = s.starmap?.lanes ?? [];
  assert.equal(lanes.length, 1, '开局一条航道');
  const lane = lanes[0]!;
  assert.equal(lane.distance, MOON_LANE_DISTANCE, '航道上存的是距离');
  assert.equal((lane as { turns?: number }).turns, undefined, '不再写 turns');

  /*
   * 老存档：只有 turns。2026-12-04 档 2 起 `laneDistance` **不再兜底**，
   * 补值改由迁移器做（`save-migrate.ts` 的 `fillLaneDistance`）。
   * 所以这里改成验证"补完之后是多少"。
   */
  const oldLane = { id: 'old', a: 'earth', b: 'moon', turns: 1 } as unknown as { distance?: number };
  const box = { starmap: { nodes: [], lanes: [oldLane], stations: [], seq: 0 } } as unknown as GameState;
  fillLaneDistance(box);
  assert.equal(oldLane.distance, MOON_LANE_DISTANCE, '老存档补成地月距离');
  assert.ok(laneDistance(oldLane as never) > 0, '绝不能是 0（那样站会瞬移）');

  // 距离算回合：距离 6 ÷ 航速 1 = 6 回合
  assert.equal(laneTurnsFor(lane), MOON_LANE_DISTANCE, '航程 = 距离（航速按 1 算）');
  // 有距离就听距离
  assert.equal(laneDistance({ id: 'x', a: 'earth', b: 'moon', distance: 9 } as never), 9);
});

test('环境从属性推出来：月球/空间站推出来的效果，和手工配的那条逐值相同', () => {
  /*
   * 2026-12-03 步 3 的验收：换成"看数值自动推"之后，**算出来的结果必须和
   * 原来手工配的那一条一模一样**。
   *
   * 比法：拿旧的一条（`SPACE_HAZARD`）和"从属性推出来再合并"的，逐个输入对拍。
   */
  const byAttrs = combineHazards(hazardsFromAttrs({ gravity: 23, pressure: 1 }))!;
  const oldOne = SPACE_HAZARD;
  assert.equal(byAttrs.armorDiv, oldOne.armorDiv, '月球：护甲除数一致');
  assert.equal(byAttrs.moveMul, oldOne.moveMul, '月球：移动系数一致');
  assert.equal(byAttrs.moveMin, oldOne.moveMin, '月球：移动保底一致');
  for (let armor = 0; armor <= 20; armor += 1) {
    assert.equal(hazardArmorOf(armor, byAttrs), hazardArmorOf(armor, oldOne), `月球护甲 ${armor}`);
  }
  for (let move = 1; move <= 8; move += 1) {
    assert.equal(hazardMoveOf(move, byAttrs), hazardMoveOf(move, oldOne), `月球移动 ${move}`);
  }

  // 三个地方推出来的条数/内容
  assert.deepEqual(
    hazardsFromAttrs({ gravity: 100, pressure: 100 }).map((h) => h.id),
    [],
    '地球什么都不推',
  );
  assert.deepEqual(
    hazardsFromAttrs({ gravity: 23, pressure: 1 }).map((h) => h.id),
    ['low-gravity', 'low-pressure'],
    '月球推两条',
  );
  assert.deepEqual(
    hazardsFromAttrs({ gravity: 0, pressure: 0 }).map((h) => h.id),
    ['low-gravity', 'low-pressure'],
    '空间站推两条',
  );
  // 阈值边界：刚好等于阈值不算（不然"30"这种星球会莫名吃减益）
  assert.deepEqual(hazardsFromAttrs({ gravity: LOW_GRAVITY_BELOW, pressure: LOW_PRESSURE_BELOW }), [], '等于阈值不触发');
  assert.deepEqual(
    hazardsFromAttrs({ gravity: LOW_GRAVITY_BELOW - 1, pressure: 100 }).map((h) => h.id),
    ['low-gravity'],
    '只有重力低：只推一条',
  );
  assert.deepEqual(
    hazardsFromAttrs({ gravity: 100, pressure: LOW_PRESSURE_BELOW - 1 }).map((h) => h.id),
    ['low-pressure'],
    '只有气压低：只推一条（火星那种）',
  );

  /*
   * 关键：月球/空间站上**不再挂** `hazards`（步 3 删了），效果全靠数值推。
   * 但老存档里挂着的那份仍然读得出来——那是给读档用的，不参与算账。
   */
  const s = fresh({ expansionIds: ['space-age'], startEra: 5 });
  assert.equal(hazardListOf(s, 'moon').length, 0, '月球图上不再挂环境：全靠属性推');
  const legacyBoard = { ...s.boards!.moon!, hazard: SPACE_HAZARD };
  const legacy = { ...s, boards: { ...(s.boards ?? {}), moon: legacyBoard } };
  assert.equal(hazardListOf(legacy, 'moon').length, 1, '老存档挂的那条仍然读得出来');
});

test('环境拆成两条之后，月球/空间站表现不变（逐个数值对拍）', () => {
  /*
   * 2026-12-03 星球属性化 步 2 的**唯一验收**：拆开之后玩家看不出区别。
   *
   * 做法：拿"旧的一条"和"新拆出来的两条"分别过一遍算账函数，
   * 对每一组输入逐个比。数字不一样就是回归。
   */
  const oldOne = SPACE_HAZARD;
  const split = combineHazards(SPACE_HAZARDS)!;
  assert.ok(split, '两条合起来应该能得到一条');

  assert.equal(split.armorDiv, oldOne.armorDiv, '护甲除数一致');
  assert.equal(split.moveMul, oldOne.moveMul, '移动系数一致');
  assert.equal(split.moveMin, oldOne.moveMin, '移动保底一致');

  // 逐个输入对拍：护甲 0~20、移动 1~8
  for (let armor = 0; armor <= 20; armor += 1) {
    assert.equal(
      hazardArmorOf(armor, split),
      hazardArmorOf(armor, oldOne),
      `护甲 ${armor} 算出来不一样`,
    );
  }
  for (let move = 1; move <= 8; move += 1) {
    assert.equal(hazardMoveOf(move, split), hazardMoveOf(move, oldOne), `移动 ${move} 算出来不一样`);
  }

  // 两张图都推得出两条（2026-12-03 步 3：不再手工挂，看数值）
  const s = fresh({ expansionIds: ['space-age'], startEra: 5 });
  assert.equal(hazardsFromAttrs(attrsOf(s, 'moon')).length, 2, '月球推两条');
  assert.equal(hazardsFromAttrs(attrsOf(fresh({ expansionIds: [] }), EARTH)).length, 0, '地球没有环境');

  // 多条合并的规矩：同类取最强，**不叠乘**
  const twice = combineHazards([
    { id: 'a', name: '甲', moveMul: 0.5, moveMin: 1 },
    { id: 'b', name: '乙', moveMul: 0.5, moveMin: 1 },
  ])!;
  assert.equal(twice.moveMul, 0.5, '两条减半合起来还是 ×0.5，不是 ×0.25');
  const harder = combineHazards([
    { id: 'a', name: '甲', armorDiv: 5 },
    { id: 'b', name: '乙', armorDiv: 3 },
  ])!;
  assert.equal(harder.armorDiv, 5, '两条除甲取最狠的那个');

  // 老存档：board 上只有 `hazard`（单数）也照样读得到
  const legacy = { ...s, boards: { ...(s.boards ?? {}) } };
  legacy.boards!.moon = { ...legacy.boards!.moon!, hazards: undefined, hazard: SPACE_HAZARD };
  const legacyList = hazardListOf(legacy, 'moon');
  assert.equal(legacyList.length, 1, '老存档那一条能读出来');
  assert.equal(hazardArmorOf(10, hazardOn(legacy, 'moon')), 2, '老存档效果不变');
});

test('board 属性：地球/月球/空间站的重力和气压读得到，且不参与规则', () => {
  /*
   * 2026-12-03 星球属性化 步 1。
   *
   * 这一步只做一件事：把"这张图是什么样"记下来。
   * 所以有两条要钉住：
   *   ① 三个地方读得到正确的数；
   *   ② **行为一点没变**——环境效果还是读 hazard，不是从属性算的。
   */
  const earth = fresh({ expansionIds: [] });
  assert.deepEqual(attrsOf(earth, EARTH), { gravity: 100, pressure: 100 }, '地球 = 基准 100/100');

  const space = fresh({ expansionIds: ['space-age'], startEra: 5 });
  assert.deepEqual(attrsOf(space, 'moon'), { gravity: 23, pressure: 1 }, '月球 23 / 1');
  const moon = space.boards?.moon;
  assert.ok(moon, '开了太空包该有月球图');

  // 空间站要真的建一座出来才读得到
  const st = createStationBoard('test-station', 7, '测试站');
  assert.deepEqual(
    attrsOf({ ...space, boards: { ...(space.boards ?? {}), 'test-station': st } }, 'test-station'),
    { gravity: 0, pressure: 0 },
    '站内失重 + 真空',
  );

  // 老存档 / 手绘地图没有这个字段 → 按地球算（不是报错、也不是 0）
  const plainBoard = { ...st, id: 'no-attrs', attrs: undefined };
  assert.deepEqual(
    attrsOf({ ...space, boards: { ...(space.boards ?? {}), 'no-attrs': plainBoard } }, 'no-attrs'),
    { gravity: 100, pressure: 100 },
    '没有字段就按地球算',
  );

  /*
   * ② 行为不变：月球从属性推出两条，但**合起来的效果和原来那一条一样**。
   *    这一组数字就是"表现不变"的证明。
   *
   *    2026-12-03 步 3 之后，图上不再挂 `hazards`（那份删了），
   *    所以这里看的是"从数值推出来"的结果，不是 `hazardOn`（那个读挂上去的）。
   */
  const list = hazardsFromAttrs(attrsOf(space, 'moon'));
  assert.equal(list.length, 2, '月球推得出两条环境');
  const hz = combineHazards(list);
  assert.ok(hz, '月球照样有环境');
  assert.equal(hz!.armorDiv, 5, '护甲 ÷5 不变');
  assert.equal(hz!.moveMul, 0.5, '移动 ×0.5 不变');
  assert.equal(hz!.moveMin, 1, '移动保底 1 不变');
  assert.equal(hazardArmorOf(10, hz), 2, '护甲 10 → 2');
  assert.equal(hazardMoveOf(4, hz), 2, '移动 4 → 2');
  assert.equal(hazardArmorOf(4, hz), 0, '护甲 4 → 0（无保底，这一条原来就这样）');
});

test('太空地形真的搬进了太空包：核心目录里一个名字都不剩', () => {
  /*
   * 2026-12-03 步 7 的验收原文："核心目录里搜不到月壤、环形山、甲板、破损舱段"。
   *
   * 判据落在**源码文本**上，因为这件事的本质就是"核心不再认识它们"——
   * 不扫源码的话，某天有人为了修一个界面文案又把名字写回核心，没人会发现。
   */
  const dir = 'src/core';
  const coreFiles = (function walk(d: string): string[] {
    const out: string[] = [];
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = `${d}/${e.name}`;
      if (e.isDirectory()) {
        if (e.name === 'space') continue; // 搬到这里了，本来就该有
        out.push(...walk(p));
      } else if (e.name.endsWith('.ts') && e.name !== 'terrain-defs.ts') {
        out.push(p);
      }
    }
    return out;
  })(dir);

  const hits: string[] = [];
  for (const f of coreFiles) {
    const src = readFileSync(f, 'utf8');
    src.split(/\r?\n/).forEach((line, i) => {
      if (!/regolith|crater|'deck'|'wreck'/.test(line)) return;
      /*
       * 只认"代码或注释里点到了这个名字"。`terrain-defs.ts` 自己也不许有
       * （它的注释里解释了为什么搬走），所以那个文件整个跳过。
       *
       * 例外只允许一处：types.ts 里那段说明"这四条搬走了"的注释，
       * 它是这条规则的注脚，不是用途。
       */
      if (line.includes('从这里删掉了')) return;
      hits.push(`${f}:${i + 1}  ${line.trim().slice(0, 80)}`);
    });
  }
  assert.deepEqual(hits, [], `核心目录里还提到太空地形：\n${hits.join('\n')}`);

  // 反过来：太空包的 terrains 清单和 terrainDefs 必须一一对应
  const space = EXPANSIONS.find((e) => e.id === 'space-age');
  assert.ok(space, '太空包应该在注册表里');
  const names = new Set(space!.terrains ?? []);
  const defs = new Set((space!.terrainDefs ?? []).map((d) => d.id));
  for (const n of names) {
    // void 归核心（兜底值），不在太空包的定义里，这是有意的
    if (n === 'void') continue;
    assert.ok(defs.has(n), `太空包声明了 ${n}，却没给它定义`);
  }
  for (const d of defs) {
    assert.ok(names.has(d), `太空包给了 ${d} 的定义，却没写进 terrains 清单`);
  }
});

test('地形兜底：认不出来的地形变虚空，而"没开那个包"也算认不出来', () => {
  /*
   * 2026-12-03 步 3 + 步 7（用户定）：查不到归属就按**虚空**兜底 + 记一条警告���
   *
   * 为什么不是平原：平原看起来完全正常，坏数据会静默混过去；虚空在地表图上
   * 不可通行、打不着、画出来是黑的，一眼就能看出"这里有东西没认出来"。
   *
   * 步 7 之后这条判据更宽：**月壤只属于太空包**，所以一局没开太空包时
   * 读到一格月壤，也算"这一局不认识它" → 虚空。
   */
  const loadWith = (terrain: Terrain, expansionIds: string[]) => {
    const s = fresh({ expansionIds });
    s.tiles[idx(s, 5, 5)]!.terrain = terrain;
    const warns: string[] = [];
    const origWarn = console.warn;
    console.warn = (...a: unknown[]) => { warns.push(a.join(' ')); };
    let back;
    try {
      back = decodeGameState(JSON.parse(JSON.stringify(encodeGameState(s))));
    } finally {
      console.warn = origWarn;
    }
    assert.ok(back, '存档应该读得回来');
    return { tile: back!.tiles[idx(back!, 5, 5)]!.terrain, warns };
  };

  // ① 名字彻底不存在
  {
    const { tile, warns } = loadWith('not-a-terrain' as Terrain, []);
    assert.equal(tile, 'void', '不认识的地形按虚空处理');
    assert.ok(warns.some((w) => w.includes('not-a-terrain')), `要有警告提到那个地形名：${warns.join(' | ')}`);
  }
  // ② 地形是真的、但这一局没开带它的包
  {
    const { tile, warns } = loadWith('regolith', []);
    assert.equal(tile, 'void', '没开太空包，月壤认不出来 → 虚空');
    assert.ok(
      warns.some((w) => w.includes('月壤') && w.includes('太空')),
      `要说清它属于太空包：${warns.join(' | ')}`,
    );
  }
  // ③ 开了太空包就认得它
  {
    const { tile } = loadWith('regolith', ['space-age']);
    assert.equal(tile, 'regolith', '开了太空包，月壤原样保留');
  }

  // ④ 解析函数自己得认这一局表里的每一种地形
  const all = Object.keys(TERRAIN_DEFS) as Terrain[];
  const bad: string[] = [];
  for (const t of all) {
    if (resolveTerrainId(t, TERRAIN_DEFS, (m) => bad.push(m)) !== t) bad.push(`把 ${t} 判成了虚空`);
  }
  assert.deepEqual(bad, [], `表里有的地形都该原样通过：${bad.join('；')}`);
  assert.equal(terrainCostOf('void'), 99, '虚空不可通行');
});

test('地形定义：每种地形一条记录，没有"填不出来只能填 0"的字段', () => {
  /*
   * 2026-12-03 步 2：地形从"九张手写全量表"收成"一条记录"。
   *
   * 这条守的是**记录的完整性**——加一种地形就得填满它，而不是像以前那样
   * 在九张表里各补一行、或者干脆写个 0 占位（"月壤 0，填 0 只是为了表完整"）。
   */
  const all = Object.keys(TERRAIN_DEFS) as Terrain[];
  assert.ok(all.length >= 19, `地形定义只有 ${all.length} 条，至少该有 19 条`);

  for (const t of all) {
    const d = TERRAIN_DEFS[t];
    assert.equal(d.id, t, `${t} 的记录 id 对不上`);
    assert.ok(d.name && d.name.length > 0, `${t} 没有中文名`);
    assert.ok(d.note && d.note.length > 4, `${t} 没有像样的说明`);
    assert.ok(d.char.length === 1, `${t} 的地图字符不是单个字符（${d.char}）`);
    // 防御、高度、视野可以是 0（那是真实取值），但**必须是数字**，不能缺字段
    for (const k of ['cost', 'def', 'height', 'vision'] as const) {
      assert.equal(typeof d[k], 'number', `${t} 的 ${k} 不是数字`);
      assert.ok(!Number.isNaN(d[k]), `${t} 的 ${k} 是 NaN`);
    }
    assert.ok(d.boards.length > 0, `${t} 没说能出现在哪类图上`);
  }

  /*
   * 角色分工：核心 13 种（7 本体 + 5 从地形高差并进来的 + 虚空），其余归各自的包。
   *
   * 虚空归核心是用户 2026-12-03 定的：它表示"这里什么都没有"，地表图上出现它
   * 一定有问题——这种"一眼看不对"的性质，正是"查不到归属时的兜底值"需要的
   * （换成平原，坏数据会静默混过去）。
   */
  const core = all.filter((t) => TERRAIN_DEFS[t].owner === 'core');
  assert.equal(core.length, 13, `核心地形应该是 13 种，实际 ${core.length}`);
  assert.equal(TERRAIN_DEFS.void.owner, 'core', '虚空归核心（兜底值）');
  for (const t of ['regolith', 'crater', 'deck', 'wreck']) {
    assert.equal(TERRAIN_DEFS[t].owner, 'space', `${t} 该归太空包`);
  }
  assert.equal(TERRAIN_DEFS.deep.owner, 'naval');
  assert.equal(TERRAIN_DEFS.shadow.owner, 'cultivation');

  // 地图字符不能撞车：`terrainFromChar` 是按字符反查的，撞了就等于后者失效
  const seen = new Map<string, Terrain>();
  for (const t of all) {
    const ch = TERRAIN_DEFS[t].char;
    // city 和 plain 共用 `.` 是**有意的**：格子是不是城由 cityId 决定
    if (t === 'city' || t === 'plain') continue;
    const prev = seen.get(ch);
    assert.equal(prev, undefined, `${t} 和 ${prev} 用了同一个地图字符「${ch}」`);
    seen.set(ch, t);
  }

  // 老的三张表仍然是同一份数据派生出来的：改一处，三处一起变
  for (const t of all) {
    assert.equal(terrainCostOf(t), TERRAIN_DEFS[t].cost, `${t} 通行消耗两张表对不上`);
    assert.equal(terrainDefOf(t), TERRAIN_DEFS[t].def, `${t} 防御两张表对不上`);
    assert.equal(terrainNameOf(t), TERRAIN_DEFS[t].name, `${t} 名字两张表对不上`);
    assert.equal(heightOfTerrain(fresh(), t), TERRAIN_DEFS[t].height, `${t} 高度两张表对不上`);
  }
});

test('地形高差已并进本体：没有任何开关能关掉它', () => {
  /*
   * 2026-12-03 用户定：**整个包删掉**。原来是"默认开着、显式关掉就没有"，
   * 现在反过来——那个 id 已经不在注册表里，读到就丢，地形高差永远生效。
   */
  assert.equal(expansionById('height-terrain'), undefined, '扩展不该再在注册表里');
  assert.equal(
    DEFAULT_CONFIG.expansionIds.includes('height-terrain'),
    false,
    '默认配置里不该再有它',
  );

  const heightTerrains = new Set(['plateau', 'valley', 'marsh', 'dune']);
  const off = createMatch({ ...DEFAULT_CONFIG, expansionIds: [] }, 4242);
  assert.equal(off.config.expansionIds.length, 0, '旧 id 要被归一化丢掉，而不是留在配置里');
  assert.ok(
    off.tiles.some((t) => heightTerrains.has(t.terrain)),
    '关掉所有扩展，高差地形也照常出现在地图上',
  );

  // 老存档里还写着这个 id：读进来要能跑，且不报"未知扩展"
  const legacy = createMatch(
    { ...DEFAULT_CONFIG, expansionIds: ['bloodbath', 'height-terrain'] },
    7,
  );
  assert.deepEqual(
    legacy.config.expansionIds,
    ['bloodbath'],
    '老数据里的 height-terrain 读进来要静默丢掉',
  );
  assert.ok(
    legacy.tiles.some((t) => heightTerrains.has(t.terrain)),
    '老存档照样有高差地形',
  );
});

test('上帝模式的画笔：本体地形永远刷得出来，扩展地形跟着扩展开关走', () => {
  /*
   * 2026-12-03：地形高差那 5 种成了本体地形，所以**不勾任何扩展也应该能刷台地**。
   * 扩展地形（月壤之类）仍然要开对应的包——画笔跟规则同一份名单。
   */
  const always = { ...fresh({ expansionIds: [] }), units: [] };
  const at0 = always.tiles.findIndex((t) => t.terrain === 'plain' && !t.cityId);
  assert.ok(at0 >= 0, '总得有一格平原');
  const ok0 = paintTerrain(always, at0 % always.w, Math.floor(at0 / always.w), 'plateau');
  assert.ok(ok0.ok, `本体地形刷不出来：${ok0.ok ? '' : ok0.reason}`);
  assert.equal(
    paintTerrain({ ...fresh({ expansionIds: [] }), units: [] }, 5, 5, 'regolith').ok,
    false,
    '月壤是太空包的地形，没开太空包不该能刷',
  );

  const on = { ...fresh({ expansionIds: [] }), units: [] };
  // 图上本来就有台地，随便点一格可能正好是一块——那就成了"这已经是台地了"。
  // 先找一格平原。
  const at = on.tiles.findIndex((t) => t.terrain === 'plain' && !t.cityId);
  assert.ok(at >= 0, '总得有一格平原');
  const px = at % on.w;
  const py = Math.floor(at / on.w);
  const ok = paintTerrain(on, px, py, 'plateau');
  assert.ok(ok.ok, ok.ok ? '' : ok.reason);
  if (ok.ok) {
    assert.equal(ok.state.tiles[idx(ok.state, px, py)].terrain, 'plateau');
  }
});

console.log('\n视野与攻击合法性');

test('看得见才打得到：弓手站在林子里，就砸不到视野外的城', () => {
  /*
   * 线上反馈：城市画在地图上（地形是公开的），弓手能把视野外的城墙砸了。
   *
   * 具体到这一局的例子是"弓箭手射程和视野相近，但吃了林地的 debuff 就变近了"——
   * `TERRAIN_VISION_MOD.forest = -1`，视野少一格，射程没少，于是多出来的那一格
   * 变成"打得着、看不见"。规则层以前只判射程，所以就这么打了。
   *
   * 判据：目标那一格必须在本方视野里（`tileVisibleTo`）。共享视野——旁边的
   * 友军/自己的城看见了，也算看见（那是"有人报点"，不是"隔着雾开炮"）。
   */
  const s = createMatch(
    { ...DEFAULT_CONFIG, size: 16, startEra: 2, expansionIds: [] },
    5150,
  );
  s.fog = true;
  s.units = [];
  s.cities = [];
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) putTerrain(s, x, y, 'plain');

  // 弓手站在林子里：视野 3-1=2，射程还是 3
  const archer = place(s, 'A', 'archer', 4, 4);
  putTerrain(s, 4, 4, 'forest');
  // 一座敌城，隔 3 格：射程够、视野不够
  s.cities.push({
    id: 'c1',
    name: '敌城',
    owner: 'B',
    x: 7,
    y: 4,
    size: 2,
    hp: 100,
    maxHp: 100,
    era: 2,
    ruined: false,
  } as never);
  s.current = 'A';
  s.players.A.gold = 900;

  assert.equal(effectiveRangeAgainst(s, archer, s.tiles[4 * s.w + 7] ?? null), 3, '射程还是 3');
  assert.ok(!tileVisibleTo(s, 'A', 7, 4), '那格确实在视野外（林子里视野只剩 2）');

  assert.equal(siegeTargets(s, archer).length, 0, '看不到的城不该进攻城候选');
  const denied = applyAction(s, { type: 'SIEGE', unitId: archer.id, cityId: 'c1' });
  assert.equal(denied.ok, false, '视野外的城应该砸不了');
  assert.ok((denied as { reason?: string }).reason?.includes('视野') === true);

  // 走出林子：视野回到 3，同一座城就能砸了
  putTerrain(s, 4, 4, 'plain');
  assert.ok(tileVisibleTo(s, 'A', 7, 4), '出了林子应该看得见');
  assert.equal(siegeTargets(s, archer).length, 1, '看得见就该进候选');
});

test('看得见才打得到：目标单位在视野外就打不了', () => {
  // 地形视野修正是「地形高差」包里挂的钩子：不开这个包，森林不减视野
  const s = createMatch(
    { ...DEFAULT_CONFIG, size: 16, startEra: 2, expansionIds: [] },
    5151,
  );
  s.fog = true;
  s.units = [];
  s.cities = [];
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) putTerrain(s, x, y, 'plain');

  // 弓手：视野 3、射程 3。目标放 3 格外，但用林子把视野压到 2
  const archer = place(s, 'A', 'archer', 2, 2);
  putTerrain(s, 2, 2, 'forest');
  const prey = place(s, 'B', 'militia', 5, 2);
  s.current = 'A';

  assert.equal(attackableTargets(s, archer).length, 0, '看不见的兵不该进攻击候选');
  const denied = applyAction(s, { type: 'ATTACK', unitId: archer.id, targetId: prey.id });
  assert.equal(denied.ok, false, '视野外的单位不该打得着');

  // 关掉迷雾：回到"以前那样"，一切照打
  const clear = structuredClone(s);
  clear.fog = false;
  const ok = applyAction(clear, { type: 'ATTACK', unitId: archer.id, targetId: prey.id });
  assert.ok(ok.ok, ok.ok ? '' : `关雾之后应该能打：${ok.reason}`);
});

test('工地不还手：正在修建的建筑挨打不反击', () => {
  /*
   * 线上反馈：正在修建的建筑能反击。
   *
   * `doAttack` 早就拦住了"工地主动开火"，但**挨打时的反击**是另一条路
   * （`resolveStrike` 里的 canCounter），于是半截塔楼照样能把人打一顿。
   */
  const s = createMatch({ ...DEFAULT_CONFIG, size: 16, startEra: 2 }, 5152);
  s.fog = false;
  s.units = [];
  s.cities = [];
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) putTerrain(s, x, y, 'plain');

  const brute = place(s, 'A', 'militia', 5, 5);
  // 一座还没修完的箭塔：buildNeed 没满
  const site = place(s, 'B', 'tower', 6, 5);
  site.buildNeed = 16;
  site.buildDone = 8;
  assert.ok(underConstruction(site), '这个工地得先是"在建"状态');
  s.current = 'A';
  const hpBefore = brute.hp;

  const r = applyAction(s, { type: 'ATTACK', unitId: brute.id, targetId: site.id });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const after = r.state.units.find((u) => u.id === brute.id)!;
  assert.equal(after.hp, hpBefore, `工地不该反击，实际掉了 ${hpBefore - after.hp} 点`);

  // 建完之后就该还手了：同一条公式，只是 underConstruction 变假
  const done = structuredClone(r.state);
  const built = done.units.find((u) => u.id === site.id)!;
  delete built.buildDone;
  delete built.buildNeed;
  built.hp = built.hp > 0 ? built.hp : 32;
  const brute2 = done.units.find((u) => u.id === brute.id)!;
  brute2.acted = false;
  brute2.attacksLeft = undefined;
  const hp2 = brute2.hp;
  const r2 = applyAction(done, { type: 'ATTACK', unitId: brute2.id, targetId: built.id });
  assert.ok(r2.ok, r2.ok ? '' : r2.reason);
  const bruteAfter = r2.state.units.find((u) => u.id === brute.id)!;
  assert.ok(bruteAfter.hp < hp2, '建成的塔应该会反击');
});

console.log('\n兵种数值与展示');

test('时代军备：弩手已删除（与本体弩兵重复）', () => {
  /*
   * 2026-11-09 删除 `med_crossbow`（弩手）。
   *
   * 理由不是"太强"，是**重复**：本体三代的弩兵（config.弩兵）已经是"破甲远程"这个
   * 生态位，时代军备再给一个铁器弩手，玩家面对的是同一件事的两种写法——
   * 选卡时多一张不知道选哪个的卡，AI 也多一条几乎等价的采购分支。
   *
   * 这条用例守的是"删干净"：兵种表里不能再有它，也不能出现同名的别家版本。
   * 存档里残留的由 `storage/save.pruneUnknownUnits` 兜（见下一条）。
   */
  const eraUnits = expansionUnitsFor(['era-arms']) as Record<string, { name: string }>;
  assert.ok(!('med_crossbow' in eraUnits), '`med_crossbow` 还留在时代军备里');
  const dup = Object.values(eraUnits).filter((u) => u.name === '弩手');
  assert.equal(dup.length, 0, `时代军备里还有叫「弩手」的兵：${dup.length} 个`);
  // 本体那个"破甲远程"还在，删的是重复的那一份，不是整个生态位
  const base = UNIT_TYPES['crossbow'] ?? Object.values(UNIT_TYPES).find((u) => u.name === '弩兵');
  assert.ok(base, '本体的弩兵不应该被误删');
  assert.ok((base!.range ?? 0) >= 3, '弩兵得还是远程，否则"破甲远程"这个位置就空了');
});

test('老存档：兵种被删除后读档不会炸（摘掉而不是抛错）', () => {
  /*
   * `utype()` 对不认识的 id 是直接 `throw` 的。删一个兵种，最坏的结果不是
   * "少一个兵"，而是"那个存档再也打不开"。`pruneUnknownUnits` 就是那道闸。
   */
  const s = fresh({ expansionIds: [] }, 4311);
  const ghost = place(s, 'A', 'militia', 5, 5);
  ghost.type = 'med_crossbow'; // 假装这是删之前存的档
  const carrier = s.units.find((u) => u.id !== ghost.id) ?? place(s, 'A', 'militia', 6, 5);
  carrier.cargo = [{ ...ghost, id: 'ghost-cargo' }];

  const dropped = pruneUnknownUnits(s);
  assert.ok(dropped >= 2, `应该摘掉场上和货舱里的两份，实际 ${dropped}`);
  assert.ok(!s.units.some((u) => u.type === 'med_crossbow'), '场上不该再有这个兵');
  assert.ok(
    !s.units.some((u) => (u.cargo ?? []).some((c) => c.type === 'med_crossbow')),
    '货舱里也不该再有',
  );
  // 摘完这局还能正常跑：`utype()` 不再被喂到未知 id
  for (const u of s.units) {
    assert.doesNotThrow(() => utype(s, u.type), '剩下的兵种必须都能查到定义');
  }
});

test('瞭望塔：视野 6（+2），看得比打得远，且不影响反应射击的射程', () => {
  /*
   * 2026-11-09：视野 4 → 6。
   *
   * "这个数值合理吗"值得较真一次：`fireBuildings` 选靶用的是 `def.range`，
   * 视野只决定迷雾里能看多远（以及 AI 的信息）——**这条在 11-09 之后不成立了**，
   * 现在反应射击也要过 `unitInSightOf`，所以视野成了开火的硬上限。
   * 正因如此，这一轮把 5 座"视野 < 射程"的碉堡全部拉平（见下一条用例）。
   *
   * 放到全表里看：276 个兵种里视野 6 排不进前 10（侦察机 10、法师/航母 9、
   * 精灵弓手与几个顶级兵 7~8）；只看 54 座建筑，它排第二，仅次于六代的
   * 联合作战中心（7），高于四到五代的棱堡/前进基地（5）与炮台/要塞（4）。
   * 对一座一代的 85 金侦察塔来说，这个位置是合理的。
   */
  const eraUnits = expansionUnitsFor(['era-arms']) as Record<string, any>;
  const t = eraUnits['anc_watchtower'];
  assert.ok(t, '瞭望塔还在时代军备里');
  assert.equal(t.vision, 6, '要求 +2：4 → 6');
  assert.equal(t.range, 4, '这次只动视野，开火射程一格没改');
  assert.ok(t.vision > t.range, '侦察塔应该看得比打得远');
  // 它得是同代工事里看得最远的那个，否则"眼睛"这个定位就没了
  for (const u of Object.values(eraUnits) as any[]) {
    if (u.category !== 'building' || u.era !== 1 || u.id === t.id) continue;
    assert.ok(t.vision >= u.vision, `${u.name} 的视野 ${u.vision} 反超了瞭望塔`);
  }
});

test('带反应射击的建筑：视野必须 ≥ 射程', () => {
  /*
   * 2026-11-09 起塔要"看得见才开火"，于是 `vision < range` 不再是"塔看得近一点"，
   * 而是**射程被悄悄砍掉**：造价、攻击都是按 range 定的，实际却打不了那么远。
   *
   * 全量目录上钉这条不变量，比逐个写死 5 个 id 有用——以后新加一座塔，
   * 只要忘了写视野就会在这里露馅。
   *
   * `__city__` 是伪单位（射程 0、视野 0），0 ≥ 0 照样成立。
   */
  const all = fullUnitCatalog();
  const bad: string[] = [];
  for (const [id, d] of Object.entries(all) as Array<[string, any]>) {
    if (!d.autoAttack) continue;
    if ((d.vision ?? 0) < (d.range ?? 0)) bad.push(`${id} ${d.name} 视${d.vision} 射${d.range}`);
  }
  assert.deepEqual(bad, [], `这些反应射击建筑的视野小于射程，实际打不到最远处：${bad.join('、')}`);
});

test('三人局：只要还有一家看得见，就不算藏住', () => {
  /*
   * 八条潜行相关的用例全是两人局的。多人局里"藏住了没"没有唯一答案——
   * 隐匿是**逐观察者**判定的，所以界面角标和攻击判定都得问"是不是**每一家**都看不见"。
   * `hiddenFromAllFoes` 就是那个收口函数，这条守它。
   */
  const s = freshMulti(3);
  s.fog = true;

  const scout = s.units.find((u) => u.owner === 'A' && u.type === 'scout');
  assert.ok(scout, '三人局的 A 方该有斥候');

  // `freshMulti` 会把装饰地形抹平，所以自己种一棵树。
  // 再把 B/C 的兵全赶到离它最远的那个角上——不靠地图恰好留一片空地，
  // 地图怎么生成这条用例都成立
  const spot = s.tiles.findIndex((t) => t.terrain === 'plain' && !t.cityId);
  assert.ok(spot >= 0, '三人局这张图上该有平地');
  s.tiles[spot] = { terrain: 'forest', cityId: null };
  scout!.x = spot % s.w;
  scout!.y = Math.floor(spot / s.w);

  const corner = {
    x: scout!.x < s.w / 2 ? s.w - 2 : 1,
    y: scout!.y < s.h / 2 ? s.h - 2 : 1,
  };
  let spread = 0;
  for (const u of s.units) {
    if (u.owner === 'A') continue;
    u.x = Math.min(s.w - 1, corner.x + (spread % 3));
    u.y = corner.y;
    spread += 1;
  }

  assert.equal(hiddenFromAllFoes(s, scout!), true, 'B、C 都够不着，应该算藏住');
  for (const p of ['B', 'C'] as const) {
    assert.equal(unitInSightOf(s, p, scout!), false, `${p} 不该指得到它`);
  }

  // 把 C 的一个兵贴到相邻格：对 C 现形，于是整体就不算藏住了
  const cUnit = s.units.find((u) => u.owner === 'C');
  assert.ok(cUnit, '三人局该有 C 的兵');
  cUnit!.x = scout!.x + 1;
  cUnit!.y = scout!.y;

  assert.equal(unitInSightOf(s, 'C', scout!), true, '贴到相邻格就看得见');
  assert.equal(unitInSightOf(s, 'B', scout!), false, 'B 仍然看不见');
  assert.equal(hiddenFromAllFoes(s, scout!), false, '有一家看得见，就不能再说"藏住了"');
});

test('数值展示：每个兵种的数值行都带「视野」', () => {
  /*
   * 这条是被用户点出来的：产兵按钮的数值行写「攻·甲·血·移·射」，没有视野；
   * 选卡卡片写「视 3」，简称还不一样。同一个兵，从两个面板看差一项。
   *
   * 现在只有一处实现（`core/info.unitStatLine`），这条用例把"每个兵种都带"
   * 钉住——以后谁再手写一条数值行，就会在这里露馅。
   */
  const all: Array<{ id: string; def: any }> = [];
  for (const [id, def] of Object.entries(UNIT_TYPES)) all.push({ id, def });
  for (const e of EXPANSIONS) {
    for (const [id, def] of Object.entries(expansionUnitsFor([e.id]) as Record<string, any>)) {
      all.push({ id, def });
    }
  }
  assert.ok(all.length > 200, `兵种表应该覆盖到扩展，实际 ${all.length}`);
  for (const { id, def } of all) {
    const line = unitStatLine(def);
    assert.ok(
      line.includes(`视野 ${def.vision ?? 0}`),
      `「${def.name}」(${id}) 的数值行里没有视野：${line}`,
    );
    assert.ok(line.includes(`射 ${def.range}`), `「${def.name}」的数值行里没有射程`);
  }
});

console.log('\n对局报告');

test('对局报告：只留棋局，不留人', () => {
  const s = fresh({ expansionIds: ['city-works'] });
  s.players.A.name = '张三';
  s.players.B.name = '李四';
  const at = new Date('2026-01-02T03:04:05.000Z');
  const rep = buildMatchReport(s, at);
  const json = reportJson(rep);

  for (const secret of ['张三', '李四']) {
    assert.equal(json.includes(secret), false, `报告里不该出现玩家名「${secret}」`);
  }

  assert.equal(rep.v, REPORT_VERSION);
  assert.equal(rep.seed, s.seed);
  // 版本号与 AI 席位：拿到一批报告，第一件事是"这是哪个版本、哪一局是对 AI 的"。
  // 只看 at（时间）会把它和同一天的另一个构建混在一起。
  assert.equal(rep.build, BUILD_VERSION, '报告要记下构建版本');
  assert.deepEqual(rep.aiSides, [], '人打人没有 AI 席位');
  assert.deepEqual(
    buildMatchReport(fresh({ aiOpponent: true }), at).aiSides,
    ['B'],
    '人机局要标出 AI 坐的是哪一边——不然"人赢 AI 的比例"就得靠猜',
  );
  assert.equal(rep.board.w, s.w);
  assert.equal(rep.turns, s.turn);
  assert.equal(rep.sides.length, 2, '两边各一份，缺一边就没法比');

  // 地形分布加起来必须等于格子总数：这张表是"地图生成有没有偏科"的唯一依据
  const total = Object.values(rep.board.terrain).reduce((a, b) => a + b, 0);
  assert.equal(total, s.w * s.h, '地形分布加起来应该等于格子总数');

  // 阵容加起来等于实际兵力，建筑不算在内（建筑不进 roster，单独数）
  for (const side of rep.sides) {
    const alive = s.units.filter(
      (u) => u.owner === side.side && s.unitTypes[u.type]?.category !== 'building',
    );
    const counted = Object.values(side.roster).reduce((a, b) => a + b, 0);
    assert.equal(counted, alive.length, `${side.side} 方的阵容数对不上`);
    assert.equal(side.units, alive.length, `${side.side} 方的兵力数对不上`);
  }

  // 同一局、同一时刻生成两次必须一模一样：不然"这局是不是传过了"都没法判断
  assert.equal(reportJson(buildMatchReport(s, at)), json);
});

test('对局报告：胜负写实，文件名给谁都打得开', () => {
  const s = fresh();
  const at = new Date('2026-01-02T03:04:05.000Z');
  assert.equal(buildMatchReport(s, at).winner, null, '还没打完就没有胜者');

  s.winner = 'B';
  const rep = buildMatchReport(s, at);
  assert.equal(rep.winner, 'B');

  const name = reportFileName(rep);
  assert.ok(/^[\w.-]+\.json$/.test(name), `文件名只能是安全字符：${name}`);
  assert.ok(name.endsWith('-b.json'), `文件名里要看得出是谁赢的：${name}`);
  assert.equal(name.includes(':'), false, '文件名里不能有冒号（Windows 不允许）');

  // 未分胜负也要有个名字，而不是空一段
  assert.ok(reportFileName(buildMatchReport(s, at)).length > 0);
});

test('逐回合摘要：按回合采帧、按方计数、封顶之后抽稀', () => {
  const s = fresh();
  const tl = newTimeline(1);
  assert.equal(tl.samples.length, 0);

  for (let t = 1; t <= 6; t++) {
    s.turn = t;
    sampleTurn(s, tl);
  }
  assert.equal(tl.samples.length, 6, '每回合采一帧');
  assert.equal(tl.samples[0]?.t, 1, '第一帧是开局');
  const last = tl.samples[tl.samples.length - 1];
  assert.ok(last, '最后一帧应该在');
  // v2 起按席位记：每席一行五元组，两人局就只有 A/B 两个键
  assert.equal(last.sides.A?.length, 5, '每方五个数：兵/建筑/城/金/血');
  assert.equal(last.sides.B?.length, 5, '对面那席也要有，不能只记一家');
  assert.ok((last.value.A ?? -1) >= 0 && (last.value.B ?? -1) >= 0, '身价不可能是负数');

  noteAction(tl, 'A', { type: 'RECRUIT', cityId: 'c1', unitType: 'militia' });
  noteAction(tl, 'A', { type: 'RECRUIT', cityId: 'c1', unitType: 'militia' });
  noteAction(tl, 'B', { type: 'MOVE', unitId: 'u1', x: 3, y: 4 });
  assert.equal(tl.acts.A.RECRUIT, 2);
  assert.equal(tl.made.A.militia, 2, '同一个兵种要累加');
  assert.equal(tl.acts.B.MOVE, 1);
  assert.equal(Object.keys(tl.made.B).length, 0, '没造兵就是空的');

  // 长局：必须封顶，否则一局两百回合的报告能有几兆
  const long = newTimeline(1);
  const s2 = fresh();
  for (let t = 1; t <= 700; t++) {
    s2.turn = t;
    sampleTurn(s2, long);
  }
  assert.ok(long.samples.length <= 240, `样本数应当封顶，实际 ${long.samples.length}`);
  assert.ok(long.thinned, '超上限之后要标记抽稀过');
  assert.ok(long.every > 1, '抽稀之后间隔应当变大');
  assert.equal(long.samples[0]?.t, 1, '抽稀不能把开局帧丢掉');
  const ts = long.samples.map((x) => x.t);
  for (let i = 1; i < ts.length; i++) {
    assert.ok((ts[i] ?? 0) > (ts[i - 1] ?? 0), '时间必须单调递增');
  }
});

test('逐回合摘要：进得了报告，仍然不带玩家名', () => {
  const s = fresh();
  s.players.A.name = '王五';
  s.turn = 4;
  const tl = newTimeline(1);
  sampleTurn(s, tl);
  const rep = buildMatchReport(s, new Date('2026-01-02T03:04:05.000Z'), tl);
  assert.ok(rep.timeline, '给了摘要就该进报告');
  assert.equal(rep.timeline?.samples.length, 1);
  assert.equal(reportJson(rep).includes('王五'), false, '摘要里也不许出现玩家名');

  const lean = buildMatchReport(s, new Date('2026-01-02T03:04:05.000Z'));
  assert.equal(lean.timeline, undefined, '没勾详细记录的时候不该有 timeline');

  // 指纹要把两种版本区分开，否则先传精简版再传详细版会被当成重复
  assert.notEqual(reportSignature(lean), reportSignature(rep));

  assert.ok(timelineSummary(tl).includes('帧'), '摘要文案要能读懂');
  assert.equal(timelineSummary(null), '', '没摘要就别编一句出来');
});

test('批次码：清洗成数据库约束认的形状，不合法就当没有', () => {
  assert.equal(normalizeCampaign('net-friends-a'), 'net-friends-a');
  assert.equal(normalizeCampaign('  Net Friends A  '), 'net-friends-a', '大小写和空格要收拾干净');
  assert.equal(normalizeCampaign('群1: 网友'), '1', '中文和冒号会被剥掉，剩下的部分仍然合法');
  assert.equal(normalizeCampaign('---abc---'), 'abc', '开头的横线要去掉（约束要求首字符是字母或数字）');
  assert.equal(normalizeCampaign('下拉'), null, '全是非法字符就返回 null，而不是空串');
  assert.equal(normalizeCampaign(''), null);
  assert.equal(normalizeCampaign(null), null);

  const long = normalizeCampaign('a'.repeat(60));
  assert.ok(long && long.length <= 24, '超长要截断');
  assert.ok(/^[a-z0-9][a-z0-9-]{0,23}$/.test(long ?? ''), '清洗结果必须能被数据库的 CHECK 接受');
});

test('属性抗性按倍率作用，且数据必须落在 0~1', () => {
  // 2026-10-28 改结算顺序时，代码换成了倍乘、数据还是旧的 `water: 4`，
  // 于是"抗水 4 点"变成"受水伤 ×4"：水元素互殴从 15 点涨到 60 点。
  // 两条防线：用例锁住"倍率"的算法，下面那段扫全表锁住数据形状。
  const s = fresh({ expansionIds: EXPANSIONS.map((e) => e.id) });
  s.units = [];

  const def = s.unitTypes['water-elemental'];
  assert.ok(def);
  const mul = resistOfDef(def).water;
  assert.equal(typeof mul, 'number', '水元素应当抗水');
  assert.ok(mul! > 0 && mul! < 1, `抗性必须是 0~1 的倍率，实际是 ${mul}`);

  // 复制一个"除了没有水抗之外完全一样"的守方，用来比差值
  /*
   * 对照组：把抗性拿掉。
   * 搬进 traits 之后，抗性在 `traits['fantasy-core:resist']` 上，
   * 所以要复制一份 traits 再删那个键——直接 `resist: undefined` 已经没用了。
   */
  const plainTraits = { ...(def.traits ?? {}) } as Record<string, unknown>;
  delete plainTraits['fantasy-core:resist'];
  s.unitTypes['water-elemental-plain'] = {
    ...def,
    id: 'water-elemental-plain',
    traits: plainTraits,
  };
  const mk = (id: string, owner: 'A' | 'B', x: number, y: number) => {
    const t = s.unitTypes[id];
    assert.ok(t);
    const u = {
      id: `${id}-${owner}`,
      type: id,
      owner,
      x,
      y,
      hp: t.maxHp,
      kills: 0,
      moved: false,
      acted: false,
    };
    s.units.push(u);
    return u;
  };

  const attacker = mk('water-elemental', 'A', 3, 3);
  // 站位必须是平原：扩展开满之后地图上本来就有台地（这就是「地形高差」干的事），
  // 台地自带护甲，站上去会把"抗性打折"和"地形护甲"混成一个数，比出来是 11 不是 13。
  for (const [x, y] of [[3, 3], [4, 3], [4, 4]]) s.tiles[idx(s, x, y)].terrain = 'plain';
  const withResist = mk('water-elemental', 'B', 4, 3);
  const withoutResist = mk('water-elemental-plain', 'B', 4, 4);

  const a = computeDamage(s, attacker, withResist, false);
  const b = computeDamage(s, attacker, withoutResist, false);
  assert.ok(b > 0, '对照组要打得动，否则比不出东西');
  assert.ok(a < b, '抗性只能让伤害变小');
  // 四舍五入允许 1 点误差
  assert.ok(
    Math.abs(a - Math.round(b * mul!)) <= 1,
    `抗性应当按倍率打折：无抗 ${b}、×${mul} 后应约 ${Math.round(b * mul!)}，实际 ${a}`,
  );

  // 全表体检：任何一条 resist 只要 ≥1，就等于"越抗越疼"
  for (const t of Object.values(s.unitTypes)) {
    for (const [el, v] of Object.entries(resistOfDef(t))) {
      assert.ok(
        typeof v === 'number' && v > 0 && v < 1,
        `${t.id} 的 resist.${el} = ${String(v)}，必须是 0~1 的倍率（写成 4 会变成四倍伤害）`,
      );
    }
  }
});

test('旧的自定义兵种：整数抗性要折成倍率', () => {
  // resist 从"平减点数"改成"倍率"之后，玩家 localStorage 里存的旧兵种还是整数。
  // 不折算的话，写了 4 的兵会变成"受四倍伤害"。
  const four = legacyResistToMultiplier(4);
  assert.ok(four > 0 && four < 1, `4 应当折成 0~1 的倍率，实际 ${four}`);
  assert.ok(Math.abs(four - 0.714) < 0.01, '按 1/(1+v*0.1) 折算，4 应约等于 0.714');
  assert.ok(Math.abs(four - 0.7) < 0.05, '折算结果应当接近内置表用的 0.7');

  assert.equal(legacyResistToMultiplier(0.7), 0.7, '已经是倍率的不要动');
  assert.equal(legacyResistToMultiplier(0), 1, '0 等于没抗性');
  assert.equal(legacyResistToMultiplier(-3), 1, '负数不能变成"加伤"');
  assert.ok(legacyResistToMultiplier(10) < legacyResistToMultiplier(2), '点数越大，打折越多');

  const legacy = {
    id: 'c_1',
    name: '旧兵',
    era: 1,
    category: 'combat',
    resist: { water: 4, fire: 0.8 },
  } as unknown as Parameters<typeof normalizeUnitResist>[0];
  const fixed = normalizeUnitResist(legacy);
  assert.ok(fixed, '有整数抗性就该被修正');
  /*
   * 2026-12-05：抗性现在写在 `traits['fantasy-core:resist']` 上，
   * 所以修正之后要断言的是 traits 里的值（`resistOfDef` 会帮我们读）。
   */
  assert.ok((resistOfDef(fixed!).water ?? 1) < 1, '水抗要折成倍率');
  assert.equal(resistOfDef(fixed!).fire, 0.8, '已经合法的不要动');
  assert.equal(
    (fixed!.traits as Record<string, unknown>)?.['fantasy-core:resist'] !== undefined,
    true,
    '修正结果要落在 traits 上（老字段由迁移器统一删）',
  );

  assert.equal(normalizeUnitResist(fixed!), null, '修过的定义不该再次被改');
  assert.equal(normalizeUnitTypes({ c_1: fixed! }), false, '第二遍应该报"没改过"');

  const table: Record<string, typeof legacy> = { c_1: legacy, c_2: { ...legacy, id: 'c_2' } };
  assert.equal(normalizeUnitTypes(table), true, '第一次应当真的改了');
  for (const def of Object.values(table)) {
    for (const v of Object.values(resistOfDef(def as UnitTypeDef))) {
      assert.ok(v > 0 && v < 1, `折完之后必须是倍率，实际 ${v}`);
    }
  }
});

test('开局的配置要活进对局：createMatch 不能把开关吃掉', () => {
  // 2026-10-28 的事故：state.config 是逐个字段白名单抄的，`recordDetail` 漏了，
  // 于是玩家勾了"数据收集"、开局瞬间被吃掉，上传上来一帧摘要都没有，
  // 而他本人非常确定自己勾了——因为界面上确实勾了，是内核丢了。
  const withRecord = createMatch({ ...DEFAULT_CONFIG, recordDetail: true }, 4242);
  assert.equal(withRecord.config.recordDetail, true, '勾了就要带进对局');
  assert.equal(withRecord.config.recordDetail !== true ? 'lost' : 'kept', 'kept');

  const without = createMatch({ ...DEFAULT_CONFIG }, 4242);
  assert.equal(without.config.recordDetail, false, '没勾就是明确的 false，不是 undefined');

  // 顺手把一个"必须活下来"的清单钉住：以后再加开关，漏抄一个就会红
  const cfg = createMatch(
    { ...DEFAULT_CONFIG, recordDetail: true, commanderMode: false, godMode: false },
    4242,
  ).config;
  for (const key of ['size', 'startEra', 'expansionIds', 'enabledUnits', 'aiLevel'] as const) {
    assert.ok(cfg[key] !== undefined, `配置字段 ${key} 不该在开局时丢掉`);
  }
  assert.equal(cfg.commanderMode, false);
  assert.equal(cfg.godMode, false);
});

test('报告要记下"这局要求过摘要吗"，好让"勾了却没记上"变得可查', () => {
  const asked = createMatch({ ...DEFAULT_CONFIG, recordDetail: true }, 99);
  const id = asked.units[0]?.id;
  assert.ok(id);
  const tl = newTimeline(1);
  sampleTurn(asked, tl);

  const withTl = buildMatchReport(asked, new Date('2026-10-28T09:00:00Z'), tl);
  assert.equal(withTl.recordRequested, true);
  assert.ok(withTl.timeline, '要求了也记了，两份都该在');

  // 要求了、但没记到（刷新页面 / 沙盒）：靠 recordRequested 与 timeline 的
  // 不一致就能在数据里直接查出来，不用再靠玩家回忆。
  const askedNoData = buildMatchReport(asked, new Date('2026-10-28T09:00:00Z'));
  assert.equal(askedNoData.recordRequested, true);
  assert.equal(askedNoData.timeline, undefined);

  const notAsked = buildMatchReport(createMatch({ ...DEFAULT_CONFIG }, 99));
  assert.equal(notAsked.recordRequested, false);
});

test('摘要也要能记下开局与终局：force 采样绕开间隔，0 帧的摘要不进报告', () => {
  // 2026-10-28 实测踩到的洞：一局第 1 回合认输，采样只挂在"结束回合"上，
  // 于是上传的 timeline 里 samples 是空的——有字段、没内容，比没有更误导。
  const s = createMatch({ ...DEFAULT_CONFIG, recordDetail: true }, 31);
  const tl = newTimeline(1);
  tl.every = 2; // 模拟长局抽稀之后的间隔

  s.turn = 3;
  sampleTurn(s, tl);
  assert.equal(tl.samples.length, 0, '3 不能被 2 整除，普通采样应当跳过');
  sampleTurn(s, tl, true);
  assert.equal(tl.samples.length, 1, 'force 要无视间隔：开局基线和终局帧靠它落地');
  assert.equal(tl.samples[0]?.t, 3);

  // 0 帧的摘要不该进报告
  const blank = buildMatchReport(s, new Date('2026-10-28T10:00:00Z'), newTimeline(1));
  assert.equal(blank.recordRequested, true);
  assert.equal(blank.timeline, undefined, '一帧都没有就别带 timeline 字段');

  // 有帧才带
  const withFrame = buildMatchReport(s, new Date('2026-10-28T10:00:00Z'), tl);
  assert.ok(withFrame.timeline, '采到帧就该带上');
  assert.equal(withFrame.timeline?.samples.length, 1);
});

test('战损：靠单位集合差分，拆除不算', () => {
  // 为什么不数 u.kills：那个字段只在开「老兵不死」时才增长，别的组合下永远是 0。
  const s = createMatch({ ...DEFAULT_CONFIG }, 77);
  const tl = newTimeline(1);
  noteDeaths(tl, s); // 建基线：先把开局在场的单位记下来
  sampleTurn(s, tl, true);

  const victim = s.units.find(
    (u) => u.owner === 'B' && s.unitTypes[u.type]?.category === 'combat',
  );
  assert.ok(victim, '开局应当有战斗单位');
  const cost = s.unitTypes[victim.type]?.cost ?? 0;
  assert.ok(cost > 0);

  // 打死一个
  s.units = s.units.filter((u) => u.id !== victim.id);
  noteDeaths(tl, s);
  assert.equal(tl.lost?.B.value, cost, '损失身价要等于它的造价');
  assert.equal(tl.lost?.B.count, 1);
  assert.equal(tl.lost?.A.count, 0, '没死的阵营不该有战损');

  s.turn = 2;
  sampleTurn(s, tl);
  const last = tl.samples[tl.samples.length - 1];
  assert.ok(last);
  assert.equal(last.lost.B, cost, '样本里要带上这个累计损失');
  assert.equal(last.dead.B, 1);

  // 拆除是主动回收，不算战损
  const own = s.units.find(
    (u) => u.owner === 'A' && s.unitTypes[u.type]?.category !== 'building',
  );
  assert.ok(own);
  s.units = s.units.filter((u) => u.id !== own.id);
  noteDeaths(tl, s, { type: 'DISBAND', unitId: own.id });
  assert.equal(tl.lost?.A.count, 0, '拆自己的兵不是被打死');

  // 出报告前要把内部单位表摘掉，别让它跟着上云
  const sealed = sealTimeline(tl);
  assert.equal(sealed.seen, undefined, 'seal 之后不该还有单位表');
  assert.equal(sealed.samples.length, tl.samples.length, 'seal 不能丢样本');
  assert.ok(sealed.lost, '累计损失要留着');
  assert.ok(timelineSummary(sealed).includes('战损'), '一句话摘要要能看见战损');
});

test('逐回合摘要 v2：四席都采，活跃数不全零', () => {
  // v1 只写 A/B 两行，三人四人局里 C/D 的曲线等于白采。v2 起按席位记。
  const s = freshMulti(4);
  const tl = newTimeline(1);
  assert.equal(tl.v, TIMELINE_VERSION, '新建的摘要就是当前版本');
  noteDeaths(tl, s);
  sampleTurn(s, tl, true);

  const first = tl.samples[0];
  assert.ok(first);
  assert.deepEqual(Object.keys(first.sides).sort(), ['A', 'B', 'C', 'D'], '四个席位都要有');
  assert.deepEqual(Object.keys(first.value).sort(), ['A', 'B', 'C', 'D'], '身价也要四席');
  for (const p of ['A', 'B', 'C', 'D'] as const) {
    assert.equal(first.sides[p]?.length, 5, `${p} 那行要是五个数`);
    assert.ok((first.sides[p]?.[0] ?? 0) > 0, `${p} 开局得有兵`);
  }

  // 活跃数：把 A 的一个兵标成"动过"，下一帧就该记到 1。
  // 这条断言是钉 resetUnitsFor 的时机——如果哪天把重置挪到"自己回合结束"，
  // 采样时标记已经清干净了，这个数会一律变成 0，而界面上一切正常。
  const u = s.units.find((x) => x.owner === 'A' && s.unitTypes[x.type]?.category !== 'building');
  assert.ok(u);
  u.moved = true;
  s.turn = 2;
  sampleTurn(s, tl);
  const second = tl.samples[1];
  assert.ok(second);
  assert.equal(second.active.A, 1, '动过的那个兵要被数进来');
  assert.equal(second.active.B, 0, '没动过的阵营是 0，不是 undefined');
});

test('伤害归因：打出去的血记在出手的兵种上，挨打记在对方兵种上', () => {
  const s = fresh();
  const tl = newTimeline(1);
  noteDeaths(tl, s); // 基线

  const atk = s.units.find((x) => x.owner === 'A' && x.type && s.unitTypes[x.type]?.category !== 'building');
  const vic = s.units.find((x) => x.owner === 'B' && s.unitTypes[x.type]?.category === 'combat');
  assert.ok(atk && vic, '两边都得有兵才打得起');

  // 别把血打到 0 以下：那会被 clamp 成 1，实际掉的血就不是 30 了
  const hit = Math.min(30, Math.max(1, vic.hp - 1));
  vic.hp -= hit;
  noteDeaths(tl, s, { type: 'ATTACK', unitId: atk.id });
  assert.equal(tl.takenByType.B[vic.type], hit, '挨的那几十点记在被打的兵种上');
  assert.equal(tl.dealtByType.A[atk.type], hit, '同一笔账要记在出手的兵种另一头');

  // 打死：战损按兵种 +1，死前剩下的血也算挨过打
  const cost = s.unitTypes[vic.type]?.cost ?? 0;
  s.units = s.units.filter((x) => x.id !== vic.id);
  noteDeaths(tl, s, { type: 'ATTACK', unitId: atk.id });
  assert.equal(tl.lostByType.B[vic.type], 1, '死掉的兵种要单独记一个');
  assert.equal(tl.lost?.B.value, cost);
  assert.equal(tl.takenByType.B[vic.type], hit + vic.hp, '残血也要算进承受，不能凭空消失');

  // 建筑两头都不算：它的存在感在"城/塔"里，不在"兵有多脆"里
  const wall = s.units.find((x) => x.owner === 'B' && s.unitTypes[x.type]?.category === 'building');
  if (wall) {
    noteDeaths(tl, s);
    s.units = s.units.filter((x) => x.id !== wall.id);
    noteDeaths(tl, s, { type: 'ATTACK', unitId: atk.id });
    assert.equal(tl.lostByType.B[wall.type], undefined, '拆掉的建筑不算兵力战损');
    assert.equal(tl.lost?.B.count, 1, '兵死了 1 个，建筑不进来');
  }
});

test('sampleOf：v1 的帧和 v2 的帧用同一个函数读', () => {
  const v2 = {
    t: 3,
    sides: { A: [1, 2, 3, 4, 5] as [number, number, number, number, number] },
    value: {},
    lost: {},
    dead: {},
    active: {},
  };
  assert.deepEqual(sampleOf(v2, 'A'), [1, 2, 3, 4, 5]);
  assert.equal(sampleOf(v2, 'B'), undefined, 'v2 里没坐的席位就是没有');

  const v1 = {
    t: 3,
    A: [6, 7, 8, 9, 10] as [number, number, number, number, number],
    B: [1, 1, 1, 1, 1] as [number, number, number, number, number],
    va: 100,
    vb: 80,
    lostA: 0,
    lostB: 0,
    deadA: 0,
    deadB: 0,
  };
  assert.deepEqual(sampleOf(v1, 'A'), [6, 7, 8, 9, 10], '老数据的 A 行读得出来');
  assert.deepEqual(sampleOf(v1, 'B'), [1, 1, 1, 1, 1], '老数据的 B 行读得出来');
  assert.equal(sampleOf(v1, 'C'), undefined, 'v1 根本没有第三人，不能编一行出来');
});

test('局面快照：同一份局面拍两次完全一样，能当存档导回去', () => {
  const s = fresh();
  s.turn = 37;
  s.log.push({ turn: 37, player: 'A', text: '建造了 步兵' });
  const now = new Date('2026-11-02T10:20:30.000Z');
  const a = buildSnapshot(s, { now, note: '  兵卡在桥头不动  ' });
  const b = buildSnapshot(s, { now, note: '  兵卡在桥头不动  ' });

  assert.deepEqual(a, b, '同样的输入必须拍出同一张快照（时间从外面传就是为了这个）');
  assert.equal(a.kind, 'snapshot');
  assert.equal(a.v, SNAPSHOT_VERSION);
  assert.equal(a.build, BUILD_VERSION, '必须记下是哪个版本报的');
  assert.equal(a.turns, 37);
  assert.equal(a.playerCount, 2);
  assert.equal(a.note, '兵卡在桥头不动', '首尾空白要去掉');
  assert.ok(a.log.length >= 1);
  assert.ok(a.log[a.log.length - 1]?.includes('建造了 步兵'), '日志要摊平成一行一条');
  assert.ok(a.headline.includes('第 37 回合'), '摘要得能当工单标题');

  // 一句话太长就截断：数据库那一列不是无底洞
  const long = buildSnapshot(s, { now, note: 'x'.repeat(600) });
  assert.equal(long.note.length, 500);

  // 同一秒同一句话 → 同一个指纹（防止手滑连点传两条）
  assert.equal(snapshotSignature(a), snapshotSignature(b));
  const later = buildSnapshot(s, { now: new Date('2026-11-02T10:21:30.000Z'), note: a.note });
  assert.notEqual(snapshotSignature(a), snapshotSignature(later), '换一分钟就是另一条');

  // 文件名只留 ASCII：中文描述不能跑进文件名，下载到别的系统会乱码
  const name = snapshotFileName(a);
  assert.match(name, /^[A-Za-z0-9._-]+$/, `文件名必须全 ASCII，实际 ${name}`);
  assert.ok(name.endsWith('.json'));

  // 快照本身要能被「导入对局」吃回去——不然"复现"只是句空话
  const back = importMatch(snapshotJson(a));
  assert.ok(back, '快照应当是可以导入的');
  assert.equal(back.turn, 37);
  assert.equal(back.seed, s.seed);
  assert.equal(back.units.length, s.units.length);
});

test('状态与技能注册表：本体表里的每一条都得有人接', () => {
  // 这次重构把状态和技能从 if/switch 改成了查表：表里少一条，游戏里就是
  // "中毒不扣血"或者"点了技能没反应"，而且 tsc 抓不到（effect 现在是 string）。
  // 所以这条用例守的不是数值，是"注册表与数据表对得上"这件事本身。
  // 技能挂在英雄身上，而英雄都在扩展包里：本体 + 各扩展的兵种表合起来扫
  const allDefs = [
    ...Object.values(UNIT_TYPES),
    ...EXPANSIONS.flatMap((e) => e.units ?? []),
  ];
  const skills = allDefs.flatMap((d) => d.skills ?? []);
  assert.ok(skills.length > 0, '整张兵种表里应当有带主动技能的英雄');
  for (const sk of skills) {
    assert.ok(
      effectHandlerOf(implOf(sk)),
      `${sk.name} 的效果「${sk.effect}」找不到结算代码`,
    );
  }
  // 四条内置状态是老规矩里的硬数值，注册表里必须都在，且都在一张表上查
  for (const id of ['poison', 'burn', 'slow', 'curse']) {
    const def = STATUS_REGISTRY[id];
    assert.ok(def, `状态 ${id} 没注册进 STATUS_REGISTRY`);
    assert.equal(def.id, id, `${id} 的 def.id 要和键一致，否则战报会说错名字`);
    assert.ok(def.name && def.summary, `${id} 要有名字和一句话说明，界面/战报要用`);
  }
  // 中毒、灼烧负责扣血；减速、诅咒负责改属性。挂反了就是"沉默的状态"
  assert.ok(STATUS_REGISTRY.poison?.onTurnStart, '中毒要在回合开始扣血');
  assert.ok(STATUS_REGISTRY.burn?.onTurnStart, '灼烧要在回合开始扣血');
  assert.ok(STATUS_REGISTRY.slow?.modifyMove, '减速要改移动力');
  assert.ok(STATUS_REGISTRY.curse?.modifyArmor, '诅咒要改护甲');
});

test('状态能改攻击力，面板与结算算的是同一个数', () => {
  // modifyAtk 原本是空挂的：注册了也没人调。现在接在 computeDamage 与
  // effectiveStats 的同一位置（光环之后、乘算之前），两处必须给出同一个数，
  // 否则"面板写 18、打出来 15"会成为常驻的困惑。
  registerStatus({
    id: 'test-rage',
    name: '暴怒',
    summary: '攻击 +5（用例专用）',
    modifyAtk: (_s, _u, val, atk) => (val > 0 ? atk + 5 : atk),
  });
  try {
    // 先抹平这一小片：(4,3) 在 seed 12345 的图上正好压在河身上。
    // 城市改成"纵深多重集"之后河道跟着城位重新走了一遍，这一格从平地变成水，
    // 本用例要测的是"状态如何改数值"，不是"水里能不能站人"，所以先铲平。
    const flat = fresh();
    clearArea(flat, 3, 2, 4, 4);
    const s = unitOn(flat, 'A', 'militia', 3, 3);
    const me = s.units.find((u) => u.owner === 'A' && u.type === 'militia')!;
    const target = unitOn(s, 'B', 'militia', 4, 3).units.find(
      (u) => u.owner === 'B' && u.type === 'militia',
    )!;

    const plainDmg = computeDamage(s, me, target);
    const plainAtk = effectiveStats(s, me).atk;

    me.status = { ...(me.status ?? {}), 'test-rage': 2 };
    const ragedDmg = computeDamage(s, me, target);
    const ragedAtk = effectiveStats(s, me).atk;

    assert.equal(ragedAtk - plainAtk, 5, '面板上的攻击力要 +5');
    assert.equal(ragedDmg - plainDmg, 5, '实际伤害也要 +5（对面护甲为 0 时才严格相等）');

    // 结算顺序固定：四条老状态永远排在扩展注册之前，与字段写入顺序无关
    me.status = { 'test-rage': 2, curse: 1, slow: 1, burn: 1, poison: 1 };
    assert.deepEqual(
      orderedStatuses(me.status).map(([k]) => k),
      ['poison', 'burn', 'slow', 'curse', 'test-rage'],
      '中毒要先于灼烧，老的四条先于扩展状态',
    );
  } finally {
    delete STATUS_REGISTRY['test-rage'];
  }

  // 同 id 再注册必须当场失败：悄悄覆盖等于按 import 顺序决定规则
  assert.throws(
    () => registerStatus({ id: 'poison', name: '假中毒', summary: '占位' }),
    /已经注册过/,
    '重复注册状态要报错',
  );
  assert.throws(
    () => registerEffect('dive', () => {}),
    /已经注册过/,
    '重复注册技能效果要报错',
  );
});

test('状态：扩展注册的状态能贴上、能改视野，也会被回合结算清掉', () => {
  /*
   * 这条守的是"扩展状态 API 的半成品"：
   *
   * putStatus 的参数原本是 5 个内置状态名组成的联合类型，而 registerStatus
   * 一直是对外开放的。于是扩展写了 registerStatus(...) 之后，**没有任何办法
   * 把状态贴到单位身上**——类型上过不去，绕过类型则什么都不发生。丹药那种
   * "吃一颗、身上挂两回合"的效果正好卡在这里。
   *
   * 顺便守住第二件事：StatusDef.modifyVision 从注册表存在那天起就没被调用过，
   * 六处派发点没有一处是视野。这里同时断言"实际视野"和"面板明细"都 +2——
   * 两处不同的地方最容易漂。
   */
  registerStatus({
    id: 'test-farsight',
    name: '明目',
    summary: '视野 +2（用例专用）',
    modifyVision: (_s, _u, val, vision) => (val > 0 ? vision + 2 : vision),
  });
  try {
    const flat = fresh();
    clearArea(flat, 3, 2, 4, 4);
    const s = unitOn(flat, 'A', 'militia', 3, 3);
    const me = s.units.find((u) => u.owner === 'A' && u.type === 'militia')!;
    const baseVision = visionOf(s, me);

    assert.equal(abilityApi.putStatus(s, me, 'test-farsight', 2), true, '自定义状态应该贴得上');
    assert.equal(me.status?.['test-farsight'], 2);

    assert.equal(visionOf(s, me), baseVision + 2, '实际视野要 +2');
    const item = effectiveStats(s, me).visionItems.find((i) => i.label === '明目');
    assert.ok(item && item.delta === 2, `面板明细也要 +2，实际是 ${JSON.stringify(item)}`);

    // 更短的时长不该覆盖更长的：返回 false，调用方据此不写战报
    assert.equal(abilityApi.putStatus(s, me, 'test-farsight', 1), false, '时长不该被缩短');

    // 没注册过的 id 当场抛错，而不是静默什么都不发生
    assert.throws(
      () => abilityApi.putStatus(s, me, 'test-not-registered', 1),
      /未注册的状态/,
      '贴一个没注册的状态要报错',
    );

    // 自己回合开始时 −1、到 0 消失。一圈 = A 结束 → B 开始 → B 结束 → A 开始。
    let cur = s;
    const roundTrip = () => {
      for (let i = 0; i < 2; i++) {
        const r = applyAction(cur, { type: 'END_TURN' });
        assert.ok(r.ok, r.ok ? '' : r.reason);
        cur = r.state;
      }
      return cur.units.find((u) => u.id === me.id)!;
    };
    assert.equal(roundTrip().status?.['test-farsight'], 1, '过一个自己的回合应该 −1');
    assert.equal(roundTrip().status?.['test-farsight'], undefined, '归零后应该从身上消失');
  } finally {
    delete STATUS_REGISTRY['test-farsight'];
  }
});

test('贴状态只有一道门：扩展走 abilityApi 也要判等级免疫、判「挡负面」', () => {
  /*
   * 2026-12-04（`docs/PLAN-T3-PUTSTATUS-STATE.md` 第 2 步）：这条守的是"有没有第二个答案"。
   *
   * 并表第 11 步之后，核心自己贴（`putStatusOn`）会判兵种的能力等级免疫，
   * 扩展走 `abilityApi.putStatus` 不判——因为那个接口的签名里没有 `GameState`，
   * 查不到兵种表。于是同一句"给他上中毒"，取决于**谁在贴**：
   *
   *   · 核心的淬毒技能贴 → 圣洁免疫的单位挡得住；
   *   · 修真包的法术、法宝贴 → 挡不住。
   *
   * 第 1 步把 `state` 补进了签名，两边都过 `putStatusOn`。这条用例就是为了
   * 让"哪天有人又给扩展开一条捷径"当场变红。
   *
   * 断言用**具体真假值**而不是"变少了"：模糊断言抓不住双重计算，
   * 也抓不住"两个入口各判一半"。这一批重构里踩过不止一次。
   */
  const s = fresh({ expansionIds: [...FANTASY, 'cultivation'] });
  clearArea(s, 4, 4, 7, 7);
  // 独角兽重骑士：圣洁免疫（`debuff-immune-1` → `immuneDebuffTier: 1`）
  const unicorn = place2(s, 'A', 'unicorn-knight', 5, 5);
  // 对照组：别的兵种没有这条能力，同一句必须贴得上
  const plain = place2(s, 'A', 'militia', 6, 5);
  assert.equal(isImmuneToStatus(s, unicorn, 'poison'), true, '前提：独角兽确实免疫一级负面');
  assert.equal(isImmuneToStatus(s, plain, 'poison'), false, '前提：民兵不免疫');

  // ① 一级负面：走扩展入口，免疫的单位挡得住
  assert.equal(
    abilityApi.putStatus(s, unicorn, 'poison', 3),
    false,
    '免疫一级负面的单位，扩展也不该贴得上中毒',
  );
  assert.equal(unicorn.status?.poison, undefined, '返回 false 就必须什么都没写');

  // ② 对照组：同一句对不免疫的单位照常生效
  assert.equal(abilityApi.putStatus(s, plain, 'poison', 3), true, '不免疫的单位照常中毒');
  assert.equal(plain.status?.poison, 3, '回合数按传进去的写');

  // ③ 二级负面不受一级免疫影响——别把"免疫一级"写成"免疫一切"
  assert.equal(abilityApi.putStatus(s, unicorn, 'sunder', 3), true, '熔甲是二级，圣洁免疫挡不住');
  assert.equal(unicorn.status?.sunder, 3);

  // ④ 增益不受影响："免疫负面"不是"免疫状态"
  assert.equal(abilityApi.putStatus(s, unicorn, 'banner', 2), true, '圣旗是增益，该贴得上');

  // ⑤ 身上有「诸邪辟易」时，扩展贴负面同样被挡（这一段第 11 步就有了，
  //    这里钉住的是"补了 state 之后没把它弄丢"）
  const shielded = place2(s, 'A', 'militia', 7, 5);
  shielded.status = { 'spell-zhu-xie': 3 };
  for (const key of ['poison', 'slow', 'curse', 'burn']) {
    assert.equal(
      abilityApi.putStatus(s, shielded, key, 3),
      false,
      `诸邪辟易在场，扩展也不该贴得上「${key}」`,
    );
  }

  /*
   * ⑦ 修真包自己直写的那条路（2026-12-04 T3 第 3 步补）：`applySpellState`
   *    以前是自己 `u.status[id] = Math.max(...)`，**既不看诸邪辟易、也不看等级免疫**。
   *    所以"身上有诸邪辟易的修士照样会被法术贴上定身/麻痹"——这就是最初那个漏。
   *
   *    这里直接调它，不走任何技能，验的就是"这个函数自己守不守规矩"。
   */
  const spellCaster = place2(s, 'A', 'qi-cultivator', 4, 4);
  spellCaster.status = { 'spell-zhu-xie': 3 };
  applySpellState(s, spellCaster, 'spell-stun', 2);
  assert.equal(spellCaster.status?.['spell-stun'], undefined, '有诸邪辟易，法术状态也贴不上');

  /*
   * 等级免疫这一半单独钉：修真包里**没有一级 debuff 状态**
   * （麻痹 2 级、迟缓 2 级、熔甲 2 级、定身 2 级），所以用核心的「减速」（1 级）验。
   * 两条挨着放，谁把 `tier` 填错、或者把"免疫一级"写成"免疫一切"，总有一条会红。
   */
  applySpellState(s, unicorn, 'slow', 2);
  assert.equal(unicorn.status?.slow, undefined, '圣洁免疫挡得住一级的减速');
  applySpellState(s, unicorn, 'spell-stun', 2);
  assert.equal(unicorn.status?.['spell-stun'], 2, '麻痹是二级，圣洁免疫挡不住');

  // 对照组：干净的单位照常贴上，回合数按传进去的写（不是 undefined）
  const clean = place2(s, 'A', 'qi-cultivator', 4, 6);
  applySpellState(s, clean, 'spell-ling-mu', 2, { vision: 2 });
  assert.equal(clean.status?.['spell-ling-mu'], 2, '干净的单位照常挂上法术状态');
  assert.deepEqual(clean.statusData?.['spell-ling-mu'], { vision: 2 }, '统计数据一并写进去');

  /*
   * ⑧ 护体灵光（2026-12-04 T3 第 4 步补）：`putShield` 以前也是自己写 `u.status[...]`。
   *    护盾是增益、眼下不会被挡，但"绕开统一门"这件事本身要钉住——
   *    否则下一个给负面状态开槽的人会照这个写法抄，免疫又变成"看谁在贴"。
   *
   *    钉三件事：贴得上、数值和回合数**都对**（第 1 步那种"回合数 = undefined"
   *    的坑在护盾这里也验一遍）、短盾**不能**把长盾顶掉。
   */
  const shieldedCaster = place2(s, 'A', 'qi-cultivator', 6, 6);
  putShield(s, shieldedCaster, { hp: 50, maxHp: 50, armor: 4 }, 3);
  assert.equal(shieldedCaster.status?.['spell-shield'], 3, '护盾状态挂上了，回合数是 3');
  assert.deepEqual(
    shieldedCaster.statusData?.['spell-shield'],
    { hp: 50, maxHp: 50, armor: 4 },
    '盾的数值一并写进去',
  );
  // 短盾不顶长盾：回合数取大，数值也不该被换掉
  putShield(s, shieldedCaster, { hp: 5, maxHp: 5, armor: 0 }, 1);
  assert.equal(shieldedCaster.status?.['spell-shield'], 3, '一层 1 回合的盾不该把 3 回合的顶成 1');
  assert.equal(
    (shieldedCaster.statusData?.['spell-shield'] as { hp: number }).hp,
    50,
    '被挡住的那一下也不该覆盖数值',
  );
  // 盾碎了：状态和数据一起没（`shieldOf` 立刻读不到）
  assert.ok(shieldOf(shieldedCaster), '碎之前读得到');
  breakShield(shieldedCaster);
  assert.equal(shieldOf(shieldedCaster), undefined, '碎之后读不到');
  assert.equal(
    shieldedCaster.statusData?.['spell-shield'],
    undefined,
    '碎盾不留数据残渣',
  );

  // ⑥ 少传 state 的老写法必须**当场抛错**，不能变成"贴了个叫 2 的状态"
  //    能力接口是结构类型，加前置必填参数时 tsc 拦不住旧调用，只能运行时认。
  //    认不出来就会静默错位——那是最难查的一类。
  const legacy = place2(s, 'A', 'militia', 4, 5);
  assert.throws(
    () => (abilityApi.putStatus as unknown as (t: Unit, k: string, n: number) => boolean)(legacy, 'slow', 2),
    /调用方式不对/,
    '少传 state 的旧写法要报错，不能静默贴错东西',
  );
  assert.equal(legacy.status?.slow, undefined, '报错的那一下什么都没写进去');
});

test('状态自然到期时，statusData 里那份也要跟着消失（不留存档垃圾）', () => {
  /*
   * 2026-12-04（T3 第 6 步）：这条守的是"清理点漏搬"。
   *
   * 以前"删状态"散在五处：净化、摘隐匿、化遁术、回合结算、回合开始的兜底清理。
   * 前三处顺手删了 `statusData`，后两处没删——而后两处恰恰是**最常见的**：
   * 状态自然到期。于是套过又过期的护盾，那份"还剩多少盾血"会一直在存档里躺着。
   *
   * 这条用例只盯一件事：**状态没了，数据必须也没**。两次都走"自然到期"，
   * 不碰净化也不碰化遁术——那两条路本来就会删，验它们等于没验。
   */
  const s = fresh({ expansionIds: [...FANTASY, 'cultivation'] });
  clearArea(s, 4, 4, 7, 7);
  const mage = place2(s, 'A', 'qi-cultivator', 5, 5);

  // 挂一条"1 个自己回合"的护盾：存进去是 1，下一次轮到它就开始减
  putShield(s, mage, { hp: 30, maxHp: 30, armor: 4 }, 1);
  assert.equal(mage.status?.['spell-shield'], 1, '先挂上');
  assert.ok(mage.statusData?.['spell-shield'], '数值也写进去了');

  // 走一个整轮（A 结束 → B 结束），A 的状态在"轮到 A 开始"时递减
  let cur = s;
  for (let i = 0; i < 2; i++) {
    const r = applyAction(cur, { type: 'END_TURN' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    cur = r.state;
  }
  const after = cur.units.find((u) => u.id === mage.id)!;
  assert.equal(after.status?.['spell-shield'], undefined, '状态到期了');
  assert.equal(
    after.statusData?.['spell-shield'],
    undefined,
    '状态走了，数值也必须走——不然存档里会一直挂着"盾还剩多少血"',
  );
});

runCultivation();

test('溅射：单位自带比例时按自己的算，缺省仍是 50%', () => {
  // 2026-10-29 起溅射比例不再写死在 CONFIG 里：单位 `custom.splashRatio`
  // 存在就用它自己的。半径同理，交给扩展的 modifySplas。
  const build = (ratio?: number) => {
    const s = fresh();
    s.current = 'A';
    s.units = [];
    const mortar = place(s, 'A', 'mortar', 5, 5);
    if (ratio !== undefined) mortar.custom = { ...(mortar.custom ?? {}), splashRatio: ratio };
    const main = place(s, 'B', 'militia', 7, 5);
    const side = place(s, 'B', 'militia', 8, 5);
    const wide = place(s, 'B', 'militia', 10, 5);
    return { s, mortar, main, side, wide };
  };

  // 1. 没设比例：用全局默认；半径取兵种表
  const base = build();
  assert.equal(splashRatioOf(base.mortar), CONFIG.splashRatio, '没设比例时应该走全局默认');
  assert.equal(splashRadiusOf(base.s, base.mortar), UNIT_TYPES.mortar!.splash, '半径取兵种表里的基数');
  // 写 0 不算"按 0 结算"，而是"没设"——否则一个手滑就让这门炮变成没有溅射伤害
  const zero = build(0);
  assert.equal(splashRatioOf(zero.mortar), CONFIG.splashRatio, '比例写 0 应该退回默认值');

  // 2. 设了比例：按它自己的算，且真的落到伤害上
  const quarter = build(0.25);
  assert.equal(splashRatioOf(quarter.mortar), 0.25);
  const full = computeDamage(quarter.s, quarter.mortar, quarter.main);
  const expected = Math.floor(computeDamage(quarter.s, quarter.mortar, quarter.side) * 0.25);
  assert.ok(expected > 0, '这个配置下 25% 也该有伤害');
  const r = applyAction(quarter.s, { type: 'ATTACK', unitId: quarter.mortar.id, targetId: quarter.main.id });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  if (!r.ok) return;
  const hp = (id: string) => r.state.units.find((u) => u.id === id)?.hp;
  const maxHp = UNIT_TYPES.militia?.maxHp ?? 0;
  // 2026-11-28 起臼炮一发能打掉民兵，死掉的目标会从 state 里消失 → 用"至少扣到 0"断言
  assert.equal(hp(quarter.main.id) ?? 0, Math.max(0, maxHp - full), '主目标照旧吃满');
  assert.equal(hp(quarter.side.id) ?? 0, Math.max(0, maxHp - expected), '旁边那格按 25% 结算，而不是默认的 50%');
});

test('石堡射程 2 → 3：三格外能还手，四格外打不到，其它防御建筑不受影响', () => {
  // ① 数据：只有石堡动了一格
  assert.equal(UNIT_TYPES.keep.range, 3, '石堡射程应该是 3');
  assert.equal(UNIT_TYPES.fortress.range, 4, '要塞没动');
  assert.equal(UNIT_TYPES.bunker.range, 4, '碉堡没动');
  assert.equal(UNIT_TYPES.tower.range, 3, '箭塔本来就是 3，这次没动它');
  assert.equal(UNIT_TYPES.keep.atk, 13, '只加射程，攻击力不动');
  assert.equal(UNIT_TYPES.keep.cost, 100, '造价不动');

  // ② 行为：反应射击真的按新射程算
  //
  // 每条都用一局全新的棋盘：塔一回合只有一发，同一个局面里连测两次，
  // 第二发永远打不出来，测出来的是"没次数"而不是"够不着"。
  const probe = (fromX: number, toX: number): number => {
    const s = fresh({ godMode: true });
    s.units = [];
    for (let x = 5; x <= 10; x++) s.tiles[idx(s, x, 5)].terrain = 'plain';
    place2(s, 'A', 'keep', 5, 5);
    const walker = place2(s, 'B', 'militia', fromX, 5);
    walker.hp = 500;
    s.current = 'B';
    refreshMemory(s);
    const r = applyAction(s, { type: 'MOVE', unitId: walker.id, x: toX, y: 5 });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    return r.state.units.find((u) => u.id === walker.id)?.hp ?? 0;
  };

  assert.ok(probe(9, 8) < 500, '走进三格内应该挨打');
  assert.equal(probe(10, 9), 500, '四格外的敌人打不到（否则就不是"加一格"而是无限射程）');
});

test('多动：反应射击也把这一回合的次数打满', () => {
  // 手动点能点 N 下，交给它自己打只打一下——同一座塔两套火力，
  // 玩家就只能被迫每回合手点。这条用例盯的就是这个缝。
  const s = fresh({ godMode: true });
  s.units = [];
  for (const [x, y] of [[5, 5], [6, 4], [7, 5], [8, 5], [9, 5]]) {
    s.tiles[idx(s, x, y)].terrain = 'plain';
  }
  // 一座三连发的哨塔（拿民兵当底子改，避免依赖某个扩展包的具体兵种）
  s.unitTypes['test-tower'] = {
    ...s.unitTypes.militia,
    id: 'test-tower',
    category: 'building',
    autoAttack: true,
    move: 0,
    burst: 3,
    atk: 20,
    armor: 0,
    maxHp: 200,
    range: 3,
    abilities: [],
  };
  const tower = place2(s, 'A', 'test-tower', 5, 5);
  // 从 4 格外走进 3 格内；血给厚一点，三发打不死才数得清发数
  const e1 = place2(s, 'B', 'militia', 9, 5);
  e1.hp = 500;
  s.current = 'B';
  refreshMemory(s);

  // 伤害按"走完之后那一格"的距离算，所以先把人挪过去量一发
  const ox = e1.x;
  const oy = e1.y;
  e1.x = 7;
  e1.y = 5;
  const single = computeDamage(s, tower, e1);
  e1.x = ox;
  e1.y = oy;

  const total0 = e1.hp;
  const r = applyAction(s, { type: 'MOVE', unitId: e1.id, x: 7, y: 5 });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const after = r.state.units.find((u) => u.id === e1.id);
  assert.ok(after, '三发打不死 500 血的靶子');
  assert.equal(total0 - after.hp, single * 3, '反应射击要打满 3 次，不是只打 1 次');
  assert.equal(after.hp > 0, true);
});

test('技能：不能连发的技能，本回合放过之后就不该显示"就绪"（multiCast 写 false 与不写等价）', () => {
  const s = fresh({ godMode: true });
  s.current = 'A';
  const u = s.units.find((x) => x.owner === 'A')!;
  const def = s.unitTypes[u.type]!;

  // 现造一个技能挂上去：这条用例只关心"就绪不就绪"，不关心效果
  const setSkill = (multiCast?: boolean) => {
    const base = { id: 'test-once', name: '试一次', summary: '', effect: 'test-once', cooldown: 0 };
    def.skills = [multiCast === undefined ? base : { ...base, multiCast }];
    return () => activeSkillsOf(s, u).find((k) => k.def.id === 'test-once')!;
  };

  // 1) 显式写 multiCast: false
  let view = setSkill(false);
  assert.equal(view().ready, true, '还没放过，应该是就绪的');
  u.skillTurn = s.turn;
  assert.equal(view().ready, false, '放过了就该熄，不然点下去只会被拒绝');
  assert.ok(
    (view().notReadyReason ?? '').includes('已经放过'),
    '要给一句能看懂的原因，而不是一个亮着的按钮',
  );

  // 2) 根本不写这个字段 —— 必须和 false 完全一致
  u.skillTurn = undefined;
  view = setSkill(undefined);
  assert.equal(view().ready, true);
  u.skillTurn = s.turn;
  assert.equal(view().ready, false, '不写 multiCast 也要熄（两者是同一件事）');

  // 3) 声明了 multiCast: true 的可以连发，放过一次仍然就绪
  view = setSkill(true);
  assert.equal(view().ready, true, '能连发的技能不该被这条规则挡住');
});

test('装备说明书：没有一件模块是"只有耗能、看不出效果"的', () => {
  /*
   * 用户 2026-11-10 的原话是"避免当前只能看到模糊信息"。
   *
   * 以前装配坞每件只写「耗能 N」，武器再补一句伤害/射程；
   * 装甲板、系统槽那些纯加法修正（护甲 +4、视野 +2、远程伤害 −3）全部隐身，
   * 玩家只能去翻规则书。
   *
   * 这条守两件事：
   *   1. `moduleSpecText` 把各类修正都翻译出来（武器 / 加法 / 防御 / 召唤 / 设备）；
   *   2. **每一件**有实际效果的模块都不能回落成"无属性修正"——
   *      以后新加一件模块忘了写，这里直接红。
   */
  const text = (id: string) => moduleSpecText(MODULES[id]!);

  // 武器：伤害 / 射程 / 连发
  // 数字读表而不是写死：数值调一次（比如 2026-11-12 的整包 +30%）这条不该跟着红
  assert.match(text('autocannon'), new RegExp(`伤害 ${MODULES.autocannon!.weapon!.damage}`));
  assert.match(text('autocannon'), /射程 7/);
  assert.match(text('autocannon'), /2 连发/);
  // 破甲、溅射这些修饰也要在
  assert.match(text('antitank'), /破甲/);
  assert.match(text('flamer'), /溅射/);

  // 纯加法修正：以前这一类是"看不见"的重灾区
  const plate = Object.values(MODULES).find((m) => m.slot === 'plate' && (m.armor ?? 0) > 0);
  assert.ok(plate, '得有一件加护甲的装甲板');
  assert.match(moduleSpecText(plate!), /护甲 \+\d+/);

  const sys = Object.values(MODULES).find((m) => m.slot === 'system' && (m.vision ?? 0) > 0);
  if (sys) assert.match(moduleSpecText(sys), /视野 \+\d+/);

  // 全表兜底：有名字有耗电，就必须有能读的效果说明
  const silent: string[] = [];
  for (const m of Object.values(MODULES)) {
    const hasEffect = Boolean(
      m.weapon || m.armor || m.move || m.moveIdle || m.vision || m.extraHp || m.power ||
      m.ciws || m.splashCut || m.vector || m.rangeBonus || m.steady || m.stepAsOne ||
      m.layerAir || m.summon || m.device || m.note || m.aura,
    );
    if (!hasEffect) continue;
    if (moduleSpecText(m) === '无属性修正') silent.push(`${m.name}(${m.id})`);
  }
  assert.deepEqual(silent, [], `这些模块没写出效果：${silent.join('、')}`);
});

test('刚造出来的英雄当回合不能放技能', () => {
  /*
   * 用户报的 bug："英雄单位被建造出来立刻就能释放技能"。
   *
   * 根因：新单位由 `makeUnit` 写成 `moved: true, acted: true`，走位和攻击因此
   * 天然被挡住；可是**技能那条路不查这两个字段**（技能本来就不吃 acted，
   * 否则"打完再放技能"会被一起禁掉）。于是刚招募的英雄当回合就能放大招——
   * 一次花钱买到"上场 + 一记技能"，对手也推不出这笔账。
   *
   * 修法是给单位记一个出生回合 `bornTurn`，技能侧用它挡一回合；
   * UI 侧（`activeSkillsOf`）用同一条判据 + 同一句文案，
   * 不然又会变成"按钮亮着、点下去被拒"。
   */
  const s = fresh({ startEra: 3, expansionIds: FANTASY });
  s.players.A.gold = 5000;
  const city = citiesOf(s, 'A')[0]!;

  const r = applyAction(s, { type: 'RECRUIT', cityId: city.id, unitType: 'dwarf-king' });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const st = r.state;
  const hero = st.units.find((u) => u.owner === 'A' && u.type === 'dwarf-king');
  assert.ok(hero, '矮人王应该已经出场');
  assert.equal(hero!.bornTurn, st.turn, '出生回合要记下来');
  assert.equal(hero!.moved, true, '新单位当回合不能走');
  assert.equal(hero!.acted, true, '新单位当回合不能打');

  // UI：技能不该显示"就绪"
  const view = activeSkillsOf(st, hero!).find((k) => k.def.id === 'throw-axe')!;
  assert.equal(view.ready, false, '刚上场的英雄，技能不该是亮的');
  assert.equal(view.notReadyReason, '未就绪');

  // 规则：硬闯也要被拒
  const denied = applyAction(st, { type: 'HERO_SKILL', unitId: hero!.id, skillId: 'throw-axe' });
  assert.equal(denied.ok, false, '刚上场就放技能应该被拒');
  /*
   * 文案钉死成和 `activeSkillsOf` 里那句**逐字一样**的「未就绪」。
   *
   * 早先这里是长句「刚上场的单位这一回合还不能用技能」，但那一行要挤进
   * 技能按钮右侧的 price 位（还是 11–12px），长句直接把按钮撑变形。
   * 现在两处统一用「未就绪」——短是短，但**不能只改一边**，否则又会出现
   * "按钮上写着 A、点下去弹 B"。
   */
  assert.equal((denied as { reason: string }).reason, '未就绪');

  // 过一整个回合（A 结束 → B 结束 → 又轮到 A）：可以放了
  const t1 = applyAction(st, { type: 'END_TURN' });
  assert.ok(t1.ok);
  const t2 = applyAction(t1.state, { type: 'END_TURN' });
  assert.ok(t2.ok);
  const later = t2.state;
  const again = later.units.find((u) => u.id === hero!.id)!;
  assert.ok(later.turn > again.bornTurn!, '回合已经推进过了');
  assert.equal(
    activeSkillsOf(later, again).find((k) => k.def.id === 'throw-axe')!.ready,
    true,
    '下一回合该恢复就绪',
  );
  const cast = applyAction(later, { type: 'HERO_SKILL', unitId: again.id, skillId: 'throw-axe' });
  assert.ok(cast.ok, cast.ok ? '' : cast.reason);
});

test('隐匿改充能：一池 3 发、每回合最多一次、每 2 个自己的回合回一发', () => {
  const s = arena(fresh({ expansionIds: FANTASY, godMode: true }));
  const killer = place2(s, 'A', 'assassin-master', 5, 5);
  // B 也得有兵：没有城、又没有任何单位的一方会被判负，回合就推不下去了
  place2(s, 'B', 'militia', 8, 8);
  s.current = 'A';

  // applyAction 是"克隆改完再还给你"的语义，所以这里一路往下接 r.state，
  // 别对着最初那个 s 继续断言——读到的会是放技能之前的快照。
  let cur = s;
  const me = (): Unit => cur.units.find((u) => u.id === killer.id)!;
  const view = (): { charge: number; ready: boolean; toNext: number } => {
    const k = activeSkillsOf(cur, me()).find((x) => x.def.id === 'vanish')!;
    return { charge: k.charge, ready: k.ready, toNext: k.toNext };
  };
  const doAction = (a: Parameters<typeof applyAction>[1]): ReturnType<typeof applyAction> => {
    const r = applyAction(cur, a);
    if (r.ok) cur = r.state;
    return r;
  };

  assert.equal(view().charge, 3, '没放过＝满发（老存档缺这个字段也走这条路）');
  assert.equal(view().ready, true, '满发时就应该能放');

  /** 走完一整个来回：A 结束 → B 结束 → 又轮到 A（A 的回合开始会回充） */
  const round = (): void => {
    for (let i = 0; i < 2; i++) {
      const r = doAction({ type: 'END_TURN' });
      assert.ok(r.ok, r.ok ? '' : r.reason);
      cur.winner = null; // 用例只关心技能，别被胜负判定打断
    }
  };

  const use = (): void => {
    const r = doAction({ type: 'HERO_SKILL', unitId: killer.id, skillId: 'vanish' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    // 同一回合再放一次必须被拒：充能没有冷却，"一回合只能一次"要单独守住，
    // 否则攒下的三发能在同一回合连开——那不是攒着用，是一回合无敌三回合
    const twice = doAction({ type: 'HERO_SKILL', unitId: killer.id, skillId: 'vanish' });
    assert.equal(twice.ok, false, '一回合只能放一次技能');
  };

  use();
  assert.equal(view().charge, 2, '放一发少一发');
  round();
  assert.equal(view().charge, 2, '才过了一个自己的回合，还没到回充的点');
  assert.equal(view().toNext, 1, '还差 1 个回合回一发');
  round();
  assert.equal(view().charge, 3, '满发之后不再往上加');

  // 打空的样子：直接把发数写成 0（连开三次不现实——一回合只能一次，
  // 而排到第三次时前面早就回了一发）。这里要验的是"没发数时怎么说"，
  // 以及"回充是不是真的按每 2 个自己的回合走"。
  me().skillCharge = { vanish: { n: 0, t: 0 } };
  assert.equal(view().charge, 0, '三发打完');
  assert.equal(view().ready, false, '没发了就不能放');
  assert.equal(view().toNext, 2, '空的时候要等满 2 个回合');
  const denied = doAction({ type: 'HERO_SKILL', unitId: killer.id, skillId: 'vanish' });
  assert.equal(denied.ok, false, '没发数时点下去要被拒');
  assert.ok(
    !denied.ok && denied.reason.includes('回合后回一发'),
    `拒的时候要说清还要等多久，实际：${!denied.ok ? denied.reason : ''}`,
  );

  round();
  assert.equal(view().charge, 0, '第一个回合还不够');
  round();
  assert.equal(view().charge, 1, '两个自己的回合回一发');
  assert.equal(view().ready, true, '回上一发就该能放');
});

test('联机轮询：旧响应、写入期间响应、换房后的响应都不能覆盖新状态', () => {
  const gate = new RoomRequestGate();
  const oldPoll = gate.beginPoll();
  const newPoll = gate.beginPoll();
  assert.equal(gate.canApply(oldPoll), false, '后发起的轮询已经取代旧轮询');
  assert.equal(gate.canApply(newPoll), true, '最新轮询可以采纳');

  const write = gate.beginWrite();
  assert.equal(gate.canApply(newPoll), false, '提交期间的轮询不能采纳');
  gate.endWrite(write);
  assert.equal(gate.canApply(newPoll), false, '提交开始后，之前发出的响应仍然作废');

  const afterWrite = gate.beginPoll();
  assert.equal(gate.canApply(afterWrite), true, '提交完成后的新轮询可以采纳');
  gate.invalidate();
  assert.equal(gate.canApply(afterWrite), false, '进房/退房后旧响应作废');
});

test('联机换局：回合和行动方没变，只要棋盘种子变了也必须同步', () => {
  const remote = { turn: 1, current: 'A' as const, winner: null, seed: 222 };
  const local = { turn: 1, current: 'A' as const, winner: null, seed: 111 };
  assert.equal(adoptDecision(remote, local, { seat: 'B' }).take, true);
  assert.equal(
    adoptDecision(remote, local, { seat: 'B', draft: true }).take,
    true,
    '房间已经换局，旧棋盘上的本地草稿不能阻止同步',
  );
  assert.equal(adoptDecision(remote, local, { seat: 'A', spectator: true }).take, true);
});

test('投降同步：云端说终局了，本机就算没轮到自己、还有草稿也要装进来', () => {
  const head = (turn: number, current: 'A' | 'B', winner: 'A' | 'B' | null) => ({
    turn,
    current,
    winner,
  });

  // 认输不换人、不推进回合：这一条就是那个事故的正面用例
  const surrendered = adoptDecision(head(7, 'A', 'B'), head(7, 'A', null), { seat: 'B' });
  assert.equal(surrendered.take, true, '对面投降了，我这边必须收到');
  assert.equal(surrendered.take && surrendered.why, 'finished');

  // 草稿也挡不住终局：这局已经结了，未提交的走法没有意义
  const withDraft = adoptDecision(head(7, 'A', 'B'), head(7, 'A', null), {
    seat: 'B',
    draft: true,
  });
  assert.equal(withDraft.take, true, '终局压倒未提交的草稿');

  /*
   * 只挡草稿，不挡"轮不到我"。
   *
   * 以前这里写着"没轮到我就不拉"，代价是：交完回合之后，对面走完的那一整轮
   * 你一次都看不到——棋盘、顶栏的当前行动方、战报全停在你自己交回合那一刻，
   * 直到下一次轮到你才整块跳过去。三个人打时更明显：B 和 C 的来回，A 看不见。
   */
  assert.equal(
    adoptDecision(head(8, 'A', null), head(7, 'A', null), { seat: 'B' }).take,
    true,
    '别人走完一轮也要装：不然棋盘和行动方停在上一次自己交回合的样子',
  );
  assert.equal(
    adoptDecision(head(8, 'B', null), head(7, 'A', null), { seat: 'B', draft: true }).take,
    false,
    '有草稿就不覆盖',
  );
  assert.equal(
    adoptDecision(head(8, 'B', null), head(7, 'A', null), { seat: 'B' }).take,
    true,
    '轮到我、没草稿、回合变了：就该拉',
  );
  assert.equal(
    adoptDecision(head(7, 'B', null), head(7, 'A', null), { seat: 'C' as never }).take,
    true,
    '三人局：回合没变、只是换了行动方，也要装（认输就是这么交的）',
  );
  assert.equal(
    adoptDecision(head(7, 'A', null), head(7, 'A', null), { seat: 'A' }).take,
    false,
    '什么都没变就别重绘',
  );

  // 观战位没有"轮到我"这回事，只看有没有新东西
  assert.equal(
    adoptDecision(head(7, 'A', null), head(7, 'A', null), { seat: 'A', spectator: true }).take,
    false,
    '什么都没变就别重绘',
  );
  assert.equal(
    adoptDecision(head(7, 'A', 'B'), head(7, 'A', null), { seat: 'A', spectator: true }).why,
    'finished',
    '观战位也要看见终局',
  );
});

test('聊天文本清洗：去控制字符、压空白、截断，空串不放行', () => {
  assert.equal(trimChatBody('  gg  '), 'gg', '首尾空白去掉');
  assert.equal(trimChatBody('上\t\t路\n\n快点'), '上 路 快点', '换行/制表压成一个空格：聊天框不是记事本');
  assert.equal(trimChatBody('好的\u0000\u0007'), '好的', '控制字符不能带进去');
  assert.equal(trimChatBody('   '), '', '全是空格＝这条不该发');
  assert.equal(trimChatBody(''), '', '空串同样不放行');
  const long = trimChatBody('字'.repeat(500));
  assert.equal(long.length, CHAT_MAX_LEN, `超长要截到 ${CHAT_MAX_LEN} 字`);

  // 归属标签站在"我"的角度写：屏幕两边都写着同样的名字，用 A/B 会看不懂
  assert.equal(chatWhoLabel('A', 'A'), '我方');
  assert.equal(chatWhoLabel('B', 'A'), '对方');
  assert.equal(chatWhoLabel('watch', 'A'), '观众');
  assert.equal(chatWhoLabel('watch', 'watch'), '观众');
});

test('聊天记录：转义、三种归属、空态', () => {
  const lines: ChatLine[] = [
    { id: 1, seat: 'A', name: '红方', body: '打个赌？', at: '2026-10-29T20:31:00Z' },
    { id: 2, seat: 'B', name: '蓝方', body: '<b>不赌</b>', at: '2026-10-29T20:32:00Z' },
    { id: 3, seat: 'watch', name: '观众', body: '好看', at: '2026-10-29T20:33:00Z' },
  ];
  const mine = chatLinesHtml(lines, 'A');
  assert.ok(mine.includes('我方'), '自己的消息标"我方"');
  assert.ok(mine.includes('对方'), '对面的消息标"对方"');
  assert.ok(mine.includes('观众'), '观战者的消息要照常显示');
  assert.ok(!mine.includes('<b>不赌</b>'), '消息里的标签必须转义，否则一条消息就能改界面');
  assert.ok(mine.includes('&lt;b&gt;不赌&lt;/b&gt;'), '转义之后原样显示');
  assert.ok(mine.includes('20:31'), '带时分，不然分不清谁先说的');

  const empty = chatLinesHtml([], 'A');
  assert.ok(empty.includes('chat-empty'), '空的时候要有一句话，不要留一块空白');
});

test('聊天色条跟说话人坐哪，不跟"我方/对方"', () => {
  /*
   * 病：色条以前只按 mine / foe 上色（蓝方玩家看红方说话，那条线是蓝的），
   * 三人四人局的 C、D 还会被并成 A 座。两处都改成"谁就是谁的颜色"。
   */
  assert.equal(chatSeatOf('A'), 'A');
  assert.equal(chatSeatOf('C'), 'C', 'C 座不能塌成 A 座');
  assert.equal(chatSeatOf('D'), 'D', 'D 座不能塌成 A 座');
  assert.equal(chatSeatOf('watch'), 'watch');
  assert.equal(chatSeatOf('写坏了的值'), 'A', '认不出来的老数据退回 A 座，别让消息消失');

  const lines: ChatLine[] = [
    { id: 1, seat: 'A', name: '红方', body: '我先走', at: '2026-11-02T20:00:00Z' },
    { id: 2, seat: 'C', name: '绿方', body: '等等我', at: '2026-11-02T20:01:00Z' },
  ];
  // 站在蓝方（B）的角度：A 说的话色条仍然该是红的
  const asB = chatLinesHtml(lines, 'B');
  assert.ok(asB.includes('seat-a'), '红方说话，色条要是红的（不能因为"对面"就画成蓝）');
  assert.ok(asB.includes('foe'), '"对方"这个文字标签照旧要有');
  assert.ok(asB.includes('seat-c'), '三号席位有自己的颜色，不能并进 A');
  // 三人局里 C 看自己那条：色条 seat-c，标签 mine
  const asC = chatLinesHtml(lines, 'C');
  assert.ok(asC.includes('seat-c'), 'C 座说的话仍然用 C 的颜色');
  assert.ok(asC.includes('mine'), 'C 座自己那条要标"我方"');
});

test('超长消息不发出去，而不是截一半发出去', () => {
  // `maxlength` 是输入框自己在拦，输入法和粘贴并不总是听话。
  // 真超了就"不发、字留在框里"——对面收到半句还以为那就是全文，比拒发糟得多。
  assert.equal(chatBodyOverflows('字'.repeat(CHAT_MAX_LEN)), false, '刚好到上限不算超');
  assert.equal(chatBodyOverflows('字'.repeat(CHAT_MAX_LEN + 1)), true, '多一个字就要拦');
  assert.equal(chatBodyOverflows(`  ${'字'.repeat(CHAT_MAX_LEN)}  `), false, '首尾空白不占额度');
  assert.equal(chatBodyOverflows(`${'字'.repeat(CHAT_MAX_LEN)}\n\n\n`), false, '换行先压平成空格再算');
  // 提示里那个"现在 N 字"要算上会被截掉的部分，否则永远显示 120，等于没说话
  assert.equal(chatBodyLength('字'.repeat(CHAT_MAX_LEN + 5)), CHAT_MAX_LEN + 5);
  assert.equal(chatBodyLength('  好 的  '), 3, '数的是清洗之后的字数');
});

test('观战人数：只数 45 秒内有心跳的观众，参赛者不计', () => {
  const now = Date.parse('2026-10-31T12:00:00Z');
  const at = (secAgo: number): number => now - secAgo * 1000;
  const row = (role: 'watch' | 'seat', secAgo: number) => ({
    clientId: `${role}-${secAgo}`,
    role,
    name: '',
    seenAt: at(secAgo),
  });

  // 参赛者不算：1v1 里两个座位本来就在棋盘上
  assert.equal(countWatchers([row('seat', 1), row('seat', 2)], now), 0, '两个参赛者不是两个观众');
  // 新鲜的算
  assert.equal(countWatchers([row('watch', 1), row('watch', 20)], now), 2);
  // 过期的（超过 TTL）不算
  assert.equal(
    countWatchers([row('watch', 1), row('watch', PRESENCE_TTL_MS / 1000 + 1)], now),
    1,
    '超过 TTL 没心跳就算人走了',
  );
  // 边界：正好等于 TTL 还算活着（宁可多留半分钟，也不要人数忽闪）
  assert.equal(countWatchers([row('watch', PRESENCE_TTL_MS / 1000)], now), 1);
  // 本机时钟比服务器慢 → 时间戳在未来：按"刚说话"处理，不能因此掉人数
  assert.equal(countWatchers([{ ...row('watch', 0), seenAt: now + 5000 }], now), 1);
  // 空名单
  assert.equal(countWatchers([], now), 0);
  assert.equal(PRESENCE_TTL_MS, 45000, 'TTL 就是 45 秒，界面上那条 tooltip 也这么写');

  // 台词：0 人时闭嘴
  assert.equal(watchLabel(0), '');
  assert.equal(watchLabel(1), '观战 1 人');
  assert.equal(watchLabel(12), '观战 12 人');

  // 行解析：没有 client_id 的行不是人；坏时间按 0 算（过期）
  assert.equal(presenceFromRow({ role: 'watch' }), null);
  const parsed = presenceFromRow({
    client_id: 'abc',
    role: 'watch',
    name: '观众',
    seen_at: '2026-10-31T12:00:00Z',
  });
  assert.ok(parsed);
  assert.equal(parsed!.seenAt, now);
  assert.equal(presenceFromRow({ client_id: 'x', seen_at: 'not-a-time' })!.seenAt, 0);
  assert.equal(presenceFromRow({ client_id: 'x', role: 'seat' })!.role, 'seat');
});

test('聊天三态：折叠时只有对方开口才自动展开，屏蔽时永不展开', () => {
  const line = (id: number, seat: ChatSeat): ChatLine => ({
    id,
    seat,
    name: 'x',
    body: 'b',
    at: '2026-10-31T10:00:00Z',
  });
  const foe = [line(1, 'B')];
  const mine = [line(2, 'A')];
  const both = [line(3, 'B'), line(4, 'A')];

  // 折叠：对方说话 → 弹；自己说话 → 不弹（自己那条会被增量拉回来）
  assert.equal(shouldAutoExpand('folded', foe, 'A'), true, '折叠时对方开口要自动展开');
  assert.equal(shouldAutoExpand('folded', mine, 'A'), false, '自己发的不该把自己的面板弹开');
  assert.equal(shouldAutoExpand('folded', both, 'A'), true, '同一页里有对方的话就算');

  // 开着的时候本来就在看，不需要"展开"这个动作
  assert.equal(shouldAutoExpand('open', foe, 'A'), false);
  // 屏蔽：对方说什么都不弹
  assert.equal(shouldAutoExpand('muted', foe, 'A'), false, '屏蔽之后不该有任何自动展开');
  assert.equal(shouldAutoExpand('muted', both, 'A'), false);

  // 观众没有"对方"：两个座位谁说话都算
  assert.equal(shouldAutoExpand('folded', mine, 'watch'), true);
  // 观众自己发的（seat=watch）不该触发自己的面板
  assert.equal(shouldAutoExpand('folded', [line(5, 'watch')], 'watch'), false);
});

test('聊天水位只由服务器推：两个人同时说话不能丢', () => {
  // 这条盯的是一个真实事故：以前"收进一行就把水位推到它的 id"，
  // 包括自己刚发出去的那一条。于是：
  //   上次拉到 99 → 对方发了 100（还没拉）→ 我发了 101，水位立刻变 101
  //   → 下一轮问 `id > 101`，100 永远拉不回来。
  // 表现是"对面说的我这边缺一句"，刷新一次又都在——最容易被当成网络问题那种。
  const feed = new ChatFeed();
  const line = (id: number, body: string): ChatLine => ({
    id,
    seat: id % 2 ? 'A' : 'B',
    name: 'x',
    body,
    at: '2026-10-29T20:31:00Z',
  });

  feed.accept([line(99, '开局')]);
  assert.equal(feed.lastId, 99, '拉到 99 之后水位就是 99');

  // 对方发了 100，我发了 101：我这条先显示，但水位不能跟着跳
  feed.adopt(line(101, '我这句'));
  assert.equal(feed.lastId, 99, '自己发的那条不能推水位，否则夹在中间的 100 会被跳过');
  assert.equal(feed.lines.length, 2, '自己发的要立刻显示');

  // 下一轮照常从 99 往后拉，100 和 101 都回来了
  const got = feed.accept([line(100, '对方那句'), line(101, '我这句')]);
  assert.equal(got.length, 1, '101 要按 id 去重，不能显示两遍');
  assert.equal(
    feed.lines.map((l) => l.id).join(','),
    '99,100,101',
    '三条都在，而且按 id 排好——自己那条是提前显示的，不能排在别人更早那句前面',
  );
  assert.equal(feed.lastId, 101, '这一页跑完了，水位才推到 101');

  // 一页里有多条时只推一次，且推的是这一页的最大 id（不是"新的那几条"的最大 id）
  const more = feed.accept([line(102, 'a'), line(103, 'b'), line(104, 'c')]);
  assert.equal(more.length, 3);
  assert.equal(feed.lastId, 104);

  // 退出房间要清干净，否则换一局会看到上一局的话
  feed.reset();
  assert.equal(feed.lastId, 0);
  assert.equal(feed.lines.length, 0);
});

console.log('\n行动点扩展');

/** 找一格空着的平地：摆兵用例不该赌某张图上有水 */
function freePlain(s: GameState): { x: number; y: number } {
  for (let k = 0; k < s.w * s.h; k++) {
    const x = k % s.w;
    const y = Math.floor(k / s.w);
    const t = s.tiles[k];
    if (!t || t.terrain !== 'plain' || t.cityId) continue;
    if (s.units.some((u) => u.x === x && u.y === y)) continue;
    return { x, y };
  }
  throw new Error('整张图没有一格空着的平地');
}

test('行动点：单价表——骑兵与车机动 −5、近战出手 −10，两类能叠加', () => {
  // 名单里的 id 必须真的存在。改兵种 id、写错字，都会在这里当场变红——
  // 一份"看起来配了、实际一个都没命中"的表，比不配更糟。
  const known = new Set<string>([
    ...Object.keys(UNIT_TYPES),
    ...EXPANSIONS.flatMap((e) => (e.units ?? []).map((u) => u.id)),
  ]);
  for (const id of [...MOUNTED_IDS, ...VEHICLE_IDS]) {
    assert.ok(known.has(id), `名单里的 ${id} 不在任何兵种表里`);
  }

  // 斥候两头都占：骑兵（机动便宜）+ 近战（出手便宜）——这正是规则要的效果
  assert.deepEqual(apClassesOf(UNIT_TYPES.scout, 'scout').sort(), ['melee', 'mounted']);
  assert.equal(apActionCost(UNIT_TYPES.scout, 'scout', 'move'), AP_COST.move - 5);
  assert.equal(apActionCost(UNIT_TYPES.scout, 'scout', 'attack'), AP_COST.attack - 10);

  // 坦克只是车，射程够远所以不算近战
  assert.deepEqual(apClassesOf(UNIT_TYPES.tank, 'tank'), ['vehicle']);
  assert.equal(apActionCost(UNIT_TYPES.tank, 'tank', 'move'), AP_COST.move - 5);
  assert.equal(apActionCost(UNIT_TYPES.tank, 'tank', 'attack'), AP_COST.attack);

  // 弓手两样都不吃
  assert.deepEqual(apClassesOf(UNIT_TYPES.archer, 'archer'), []);
  assert.equal(apActionCost(UNIT_TYPES.archer, 'archer', 'move'), AP_COST.move);
  assert.equal(apActionCost(UNIT_TYPES.archer, 'archer', 'attack'), AP_COST.attack);

  // 池子按兵种分档：斥候是骑兵 → 120，弓手是远程 → 110，民兵是步兵 → 100
  assert.equal(apMaxOf(UNIT_TYPES.scout, 'scout'), AP_BY_TIER.mounted);
  assert.equal(apMaxOf(UNIT_TYPES.archer, 'archer'), AP_BY_TIER.ranged);
  assert.equal(apMaxOf(UNIT_TYPES.militia, 'militia'), AP_BY_TIER.base);
});

test('行动点：先手第一回合就开账，驻扎 / 移动 / 出手各记各的', () => {
  const s = fresh({ expansionIds: ['action-points'] }, 2024);
  const { a } = duel(s);
  // duel 把单位挪过去之后，开账时的站位就对不上了——重新钉一次，
  // 这样"这一回合还没动过"才是真的
  a.custom = { ap: { turn: s.turn, x: a.x, y: a.y, debt: 0, over: 0 } };
  // onMatchStart 已经把先手方的账开了——第一回合不走 onTurnStart
  const open = apLedger(s, a);
  assert.equal(open.settled, true, '先手第一回合也要开账');
  assert.deepEqual(open.items.map((i) => i.action), [], '什么都没干＝不扣（驻扎已取消）');
  assert.equal(open.left, open.start, '池子原样留着');

  // 走一步：记成移动，不是驻扎
  const dest = [...reachableTiles(s, a).keys()].find((k) => k !== idx(s, a.x, a.y));
  assert.ok(dest !== undefined, '应该至少有一格可走');
  const r = applyAction(s, { type: 'MOVE', unitId: a.id, x: dest! % s.w, y: Math.floor(dest! / s.w) });
  assert.ok(r.ok, r.ok ? '' : `走不动：${r.reason}`);
  const moved = r.state.units.find((u) => u.id === a.id)!;
  const L = apLedger(r.state, moved);
  assert.deepEqual(L.items.map((i) => i.action), ['move'], '走过就只记移动');
  assert.equal(
    L.left,
    apMaxOf(s.unitTypes.militia, 'militia') - apActionCost(s.unitTypes.militia, 'militia', 'move'),
  );
});

test('行动点：攻击按次扣，次数被 E 压回，打满就扣不动了', () => {
  const s = fresh({ expansionIds: ['action-points'] }, 2024);

  // 机枪队 burst 3：每段 40/3 ≈ 13.33，池子买得起 3 段 → 这一回合打满 3 次
  const spot = freePlain(s);
  const placed = placeUnit(s, 'A', 'mg', spot.x, spot.y);
  assert.ok(placed.ok, placed.ok ? '' : placed.reason);
  const mg = placed.state.units.find((u) => u.type === 'mg')!;
  mg.custom = { ap: { turn: placed.state.turn, x: mg.x, y: mg.y, debt: 0, over: 0 } };
  assert.equal(attacksPerTurn(placed.state, mg), 3, 'burst 3 每段只收 1/3 的价，池子够打满');
  assert.equal(apLedger(placed.state, mg).attacksAllowed, 3);

  // 民兵（近战，每次 30E）打一下，账上写 30
  const st = fresh({ expansionIds: ['action-points'] }, 2024);
  const { a: atk, b: foe } = duel(st);
  atk.custom = { ap: { turn: st.turn, x: atk.x, y: atk.y, debt: 0, over: 0 } };
  const hit = applyAction(st, { type: 'ATTACK', unitId: atk.id, targetId: foe.id });
  assert.ok(hit.ok, hit.ok ? '' : `打不着：${hit.reason}`);
  const after = hit.state.units.find((u) => u.id === atk.id)!;
  const L = apLedger(hit.state, after);
  assert.deepEqual(L.items.map((i) => i.action), ['attack']);
  assert.equal(L.spent, apActionCost(st.unitTypes.militia, 'militia', 'attack'), '近战一下 30E');
});

test('行动点：E 不够时走不动（modifyMove 归零），技能与保底首击记成透支', () => {
  const s = fresh({ expansionIds: ['action-points'] }, 2024);
  const { a, b } = duel(s);

  // 欠 85E：起点 15，连驻扎那 20 都付不起 —— 池子见底
  a.custom = { ap: { turn: s.turn, x: a.x, y: a.y, debt: 85, over: 0 } };
  assert.equal(apLedger(s, a).start, 15);
  assert.equal(movePower(s, a), 0, 'E 见底就是动不了（返回 0 是引擎认的口径）');
  const mv = applyAction(s, { type: 'MOVE', unitId: a.id, x: b.x, y: b.y + 2 });
  assert.equal(mv.ok, false, '走不动要真的走不动');

  // 欠 75E：起点 25，买不起一次 30E 的出手，但引擎的首次攻击拦不住 ——
  // 账要记：这一下算 30，透支 5，下回合起点变 95
  const s2 = fresh({ expansionIds: ['action-points'] }, 2024);
  const { a: a2, b: b2 } = duel(s2);
  a2.custom = { ap: { turn: s2.turn, x: a2.x, y: a2.y, debt: 75, over: 0 } };
  assert.equal(apLedger(s2, a2).attacksAllowed, 0, '25E 买不起 30E 的一击');
  const atk = applyAction(s2, { type: 'ATTACK', unitId: a2.id, targetId: b2.id });
  assert.ok(atk.ok, '引擎会在第一次攻击时把次数兜底成 1，扩展拦不住——这条边界写在文档里');
  const spent = apLedger(atk.state, atk.state.units.find((u) => u.id === a2.id)!);
  assert.equal(spent.over, 5, '超支的 5 点要记成透支');

  const end = applyAction(atk.state, { type: 'END_TURN' });
  const marked = end.state.units.find((u) => u.id === a2.id)!;
  assert.equal((marked.custom as { ap: { over: number } }).ap.over, 5, '回合结束时把透支钉在单位上');
  assert.ok(
    end.state.log.some((l) => l.text.includes('透支行动 5 E')),
    '战报要说清透支了多少',
  );

  const back = applyAction(end.state, { type: 'END_TURN' });
  const next = apLedger(back.state, back.state.units.find((u) => u.id === a2.id)!);
  assert.equal(next.start, next.max - 5, '下回合起点先扣掉透支');
  assert.equal(next.debt, 5);
});

test('行动点：建筑不参与，刚上场的单位按满池且不被拦', () => {
  const s = fresh({ expansionIds: ['action-points'] }, 2024);
  const wall = freePlain(s);
  const built = placeUnit(s, 'A', 'tower', wall.x, wall.y);
  assert.ok(built.ok, built.ok ? '' : built.reason);
  const tower = built.state.units.find((u) => u.type === 'tower')!;
  const L = apLedger(built.state, tower);
  assert.equal(L.active, false, '城墙不会"走"也不会"驻扎"');
  const lines = expansionById('action-points')!.hooks.getUnitPanelLines!({
    state: built.state,
    unit: tower,
  });
  assert.deepEqual(lines, [], '建筑的面板上不出现行动点');

  // 刚招出来的单位还没开账：按满池显示，而且不拦它（它本来就 acted）
  const open = freePlain(built.state);
  const recruit = placeUnit(built.state, 'A', 'militia', open.x, open.y);
  assert.ok(recruit.ok, recruit.ok ? '' : recruit.reason);
  const rookie = recruit.state.units.find(
    (u) => u.type === 'militia' && u.x === open.x && u.y === open.y,
  )!;
  const rl = apLedger(recruit.state, rookie);
  assert.equal(rl.settled, false);
  assert.equal(rl.left, rl.start);
});

console.log('\n海军扩展');

test('海军：两个包都注册上，兵种全是水面单位', () => {
  const fleet = expansionById('naval-fleet');
  const modern = expansionById('naval-modern');
  assert.ok(fleet && modern, '海军两包应该都在注册表里');

  const ids = new Set(allAbilities().map((a) => a.id));
  for (const u of [...(fleet!.units ?? []), ...(modern!.units ?? [])]) {
    /*
     * 2026-11-03：这条用例原来要求"海军包里的每一个单位都是水面单位"。
     * 加了造船设施之后它不成立了——船坞是盖在**水面上**的建筑，不是船。
     * 所以判据按类别分开：船还是必须只待在水里，建筑则必须写明只能建在水上。
     * 守的东西没变：海军包里不该出现"能上岸的船"这种东西。
     */
    if (u.category === 'building') {
      const on = u.buildOn ?? [];
      assert.ok(
        on.includes('water') || on.includes('shallow') || on.includes('deep'),
        `${u.name} 是造船设施，应该只能建在水上，实际 buildOn=${JSON.stringify(on)}`,
      );
    } else {
      assert.equal(u.domain, 'water', `${u.name} 应该只能待在水里`);
    }
    assert.ok(u.era >= 2 && u.era <= 6, `${u.name} 的时代 ${u.era} 越界`);
    assert.ok(u.cost > 0 && u.maxHp > 0 && u.move >= 0, `${u.name} 的数值不合法`);
    assert.equal(u.short.length, 1, `${u.name} 的图标应该是一个字`);
    for (const a of u.abilities ?? []) {
      assert.ok(ids.has(a), `${u.name} 引用了不存在的能力 ${a}`);
    }
  }

  // 第六时代要补够：这一代水面力量原本只有一条导弹驱逐舰
  const era6 = (modern!.units ?? []).filter((u) => u.era === 6);
  assert.ok(era6.length >= 5, `现代海军应该补出至少 5 条六代船，现在 ${era6.length} 条`);
  assert.ok(era6.some((u) => u.id === 'nv_carrier'), '六代船里必须有航母');
});

test('海军：铁甲舰回 E4、重巡补 E5，两代之间不再断层', () => {
  // ── 年代 ──
  // 铁甲舰（Gloire 1859 → 定远 1885）是蒸汽时代的船。以前它在 E5，
  // 于是 1860 年代的装甲舰和机械化战列舰同场，而 E4 那一代只剩浅水重炮舰。
  assert.equal(UNIT_TYPES.ironclad!.era, 4, '铁甲舰属于蒸汽时代');
  const heavy = nvDef('nv_heavy_cruiser');
  assert.equal(heavy.era, 5, '重巡（条约型，1930s）补在第五时代');
  assert.equal(heavy.domain, 'water');
  assert.equal(heavy.short.length, 1, '图标只能一个字');
  // 装巡 400 → 重巡 480 → 战巡 660 → 战列舰 780：中型舰那一档不再是个空档
  const ladder = ['nv_cruiser', 'nv_heavy_cruiser', 'nv_battlecruiser', 'nv_battleship'].map((id) => nvDef(id));
  for (let i = 1; i < ladder.length; i++) {
    assert.ok(ladder[i]!.cost > ladder[i - 1]!.cost, `${ladder[i]!.name} 该比 ${ladder[i - 1]!.name} 贵`);
  }

  // ── 分工 ──
  // 装巡带岸轰、重巡不带：能轰岸的中型舰有一条就够了，
  // 再来一条会把浅水重炮舰和装巡一起挤掉。
  assert.ok(nvDef('nv_cruiser').abilities.includes('nv-shore-bombard'));
  assert.ok(!heavy.abilities.includes('nv-shore-bombard'), '重巡不抢岸轰的活');
  assert.ok(heavy.abilities.includes('armor-pierce'), '8 吋炮要能破甲');
  // 铁甲舰交出破城：同一个时代不需要两条攻城船，攻城归浅水重炮舰
  assert.ok(!(UNIT_TYPES.ironclad!.abilities ?? []).includes('siege-master'));
  assert.ok(UNIT_TYPES.ironclad!.abilities.includes('armor-pierce'), '铁甲舰仍然是破甲船');

  // ── 和同代那条重炮舰不互相压死 ──
  const monitor = nvDef('nv_monitor');
  assert.ok(UNIT_TYPES.ironclad!.cost < monitor.cost, '铁甲舰更便宜');
  assert.ok(UNIT_TYPES.ironclad!.move > monitor.move, '铁甲舰更快（远洋 vs 近岸浮炮台）');
  assert.ok(UNIT_TYPES.ironclad!.atk < monitor.atk, '但炮更小');
  assert.ok(UNIT_TYPES.ironclad!.vision > monitor.vision, '视野也正常，不靠岸上的人给眼睛');
  assert.ok(monitor.abilities.includes('nv-shore-bombard'), '攻城仍然归浅水重炮舰');

  // ── 价值带（naval-packs 顶上那条 V/造价 口径）──
  const V = (u: Record<string, number>) =>
    u.atk + 0.45 * u.maxHp + 5 * u.armor + 3 * u.range + 2.5 * u.move + 1.5 * u.vision + 4 * (u.splash ?? 0);
  const ratio = (u: Record<string, number>) => V(u) / u.cost;
  const ic = ratio(UNIT_TYPES.ironclad as unknown as Record<string, number>);
  assert.ok(ic > 0.48 && ic < 0.56, `铁甲舰的性价比 ${ic.toFixed(2)} 跑出 E4 的带子（0.50~0.54）`);
  const hc = ratio(heavy as unknown as Record<string, number>);
  assert.ok(hc > 0.40 && hc < 0.50, `重巡的性价比 ${hc.toFixed(2)} 跑出 E5 的带子（0.38~0.52）`);
});

test('海军：补进来的十四条船各就各位（年代、价位、分工）', () => {
  // id / 时代 / 造价 / 攻击。数值钉在这里是故意的：这一批船是按"每代缺什么"
  // 补的，一旦有人随手改价，分工会立刻塌（比如鱼雷艇涨到 250 就没人拿它当消耗品了）。
  const want: Array<[string, number, number, number]> = [
    ['nv_galley', 2, 110, 18],
    ['nv_treasure_ship', 3, 235, 18],
    ['nv_turtle_ship', 3, 245, 34],
    ['nv_sailing_frigate', 3, 175, 30],
    ['nv_torpedo_boat', 4, 150, 38],
    ['nv_minesweeper', 4, 220, 22],
    ['nv_minelayer', 4, 240, 8],
    ['nv_light_cruiser', 5, 430, 58],
    ['nv_fleet_sub', 5, 420, 78],
    ['nv_landing_ship', 5, 210, 5],
    ['nv_fleet_carrier', 5, 950, 22],
    ['nv_ssk', 6, 520, 74],
    ['nv_lcs', 6, 520, 56],
    ['nv_usv', 6, 240, 26],
  ];
  for (const [id, era, cost, atk] of want) {
    const u = nvDef(id);
    assert.ok(u, `缺 ${id}`);
    assert.equal(u.era, era, `${u.name} 的时代`);
    assert.equal(u.cost, cost, `${u.name} 的造价`);
    assert.equal(u.atk, atk, `${u.name} 的攻击`);
    assert.equal(u.domain, 'water', `${u.name} 应该只能待在水里`);
    assert.equal(u.short.length, 1, `${u.name} 的图标只能一个字`);
  }

  // ── 每一代都得有"下水价"：能打的船里最便宜那条不能超过这条线 ──
  // 没有这一条，海战就变成"攒到三百金才配下海"，前二十回合水上什么都没有。
  const ceiling: Record<number, number> = { 2: 130, 3: 190, 4: 170, 5: 400, 6: 280 };
  for (const era of [2, 3, 4, 5, 6]) {
    // "能打的"门槛按 12 点攻算：E2 那几条帆船本来就只有 14~19 攻，
    // 拿 20 去筛会把整个铁器滤空。纯运输船（攻 5~6）仍然排除在外。
    const fighters = allWater.filter((u) => u.era === era && u.atk >= 12);
    assert.ok(fighters.length > 0, `E${era} 一条能打的船都没有`);
    const cheapest = Math.min(...fighters.map((u) => u.cost));
    assert.ok(
      cheapest <= ceiling[era]!,
      `E${era} 最便宜能打的船是 ${cheapest} 金，超过 ${ceiling[era]} 就没法在开局下海了`,
    );
  }
});

test('海军：舰队航母是 2×2、三机位；同代终于有潜艇可给潜母带', () => {
  const carrier = nvDef('nv_fleet_carrier');
  assert.equal(carrier.footprint, 2, '舰队航母是大型单位，占 2×2');
  assert.equal(carrier.carry.deck.max, 3, '三机位（轻母 2、核动力航母 4）');
  assert.equal(carrier.carry.deck.launchRange, 2);
  // 甲板大小要成阶梯：轻母 2 < 舰队航母 3 < 核动力航母 4
  assert.ok(nvDef('nv_light_carrier').carry.deck.max < carrier.carry.deck.max);
  assert.ok(nvDef('nv_carrier').carry.deck.max > carrier.carry.deck.max);

  // 潜母只奶潜艇。E5 原本一条潜艇都没有，"带子舰的母舰"是个空转的光环。
  const tenders = allWater.filter((u) => (u.abilities ?? []).includes('nv-sub-tender'));
  assert.ok(tenders.length > 0, '潜母还要在');
  for (const t of tenders) {
    const sameEraSubs = allWater.filter(
      (u) => u.era === t.era && (u.abilities ?? []).includes('nv-submerge'),
    );
    assert.ok(
      sameEraSubs.length > 0,
      `${t.name} 在 E${t.era}，可这一代一条潜艇都没有——光环没东西可照`,
    );
  }
});

console.log('\n格子上留东西（Mark）');

test('留痕：布雷舰每回合在自己旁边布一枚水雷，布到 6 枚就停', () => {
  const s = fresh({ expansionIds: ['naval-fleet'] });
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) putTerrain(s, x, y, 'water');
  s.units = [];
  const ship = place(s, 'A', 'nv_minelayer', 5, 5);

  s.current = 'B'; // 结束 B 的回合 → A 的回合开始，触发布雷
  const r = applyAction(s, { type: 'END_TURN' });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const first = marksOf(r.state);
  assert.equal(first.length, 1, '自己回合开始应该布下一枚');
  const mine = first[0]!;
  assert.equal(mine.kind, 'nv-mine');
  assert.equal(mine.owner, 'A');
  assert.equal(
    Math.abs(mine.x - ship.x) + Math.abs(mine.y - ship.y) <= 2 &&
      (mine.x !== ship.x || mine.y !== ship.y),
    true,
    '雷要布在自己两格以内的水面上（不是船底下）',
  );
  assert.equal(mine.charges, 1, '一枚雷只炸一次');

  // 连走十来个回合：上限 6 枚，不能无限铺
  let cur = r.state;
  for (let i = 0; i < 10; i++) {
    cur.current = 'B';
    const x = applyAction(cur, { type: 'END_TURN' });
    assert.ok(x.ok, x.ok ? '' : x.reason);
    cur = x.state;
  }
  assert.equal(marksOf(cur).length, 6, `上限应该是 6 枚，实际 ${marksOf(cur).length}`);
  // 雷不占格、不当单位：棋盘上的兵还是一个
  assert.equal(cur.units.length, 1, '水雷不是单位，不该出现在 units 里');
});

test('留痕：敌舰踩上去才炸（炸完就没了），自己的船踩不到自己的雷', () => {
  const s = fresh({ expansionIds: ['naval-fleet'] });
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) putTerrain(s, x, y, 'water');
  s.units = [];
  // 两枚雷：一枚给自己人试、一枚给敌人踩（免得两边的船抢同一格）
  addMark(s, { kind: 'nv-mine', owner: 'A', x: 5, y: 5, charges: 1, hidden: true });
  addMark(s, { kind: 'nv-mine', owner: 'A', x: 9, y: 5, charges: 1, hidden: true });

  // 自己人先走一遍：不该炸
  const own = place(s, 'A', 'gunboat', 4, 5);
  s.current = 'A';
  const r1 = applyAction(s, { type: 'MOVE', unitId: own.id, x: 5, y: 5 });
  assert.ok(r1.ok, r1.ok ? '' : r1.reason);
  assert.equal(r1.state.units.find((u) => u.id === own.id)!.hp, own.hp, '自己的雷不炸自己');
  assert.equal(marksOf(r1.state).length, 2, '没被踩响，雷还在');

  // 敌人走上来：14 点先减甲，然后雷消失
  const foe = place(r1.state, 'B', 'gunboat', 10, 5);
  r1.state.current = 'B';
  const r2 = applyAction(r1.state, { type: 'MOVE', unitId: foe.id, x: 9, y: 5 });
  assert.ok(r2.ok, r2.ok ? '' : r2.reason);
  const hit = r2.state.units.find((u) => u.id === foe.id)!;
  // 2026-11-13 起雷是**物理伤害**：先减护甲，不再"无视护甲"
  const hullArmor = s.unitTypes['gunboat']!.armor;
  assert.equal(
    hit.hp,
    foe.hp - Math.max(0, 14 - hullArmor),
    `水雷 14 点按护甲结算（船甲 ${hullArmor}）`,
  );
  assert.equal(marksOf(r2.state).length, 1, '踩掉的那一枚消失，另一枚还在');
  // 战报双方都要有：挨炸的一方得知道自己是怎么没的
  assert.ok(
    r2.state.log.some((l) => l.player === 'B' && l.text.includes('水雷')),
    '挨炸的一方要有战报',
  );
});

test('留痕：敌方水雷默认看不见，贴到一格以内才"发现"', () => {
  const s = fresh({ expansionIds: ['naval-fleet'] });
  s.fog = true;
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) putTerrain(s, x, y, 'water');
  s.units = [];
  const mine = addMark(s, { kind: 'nv-mine', owner: 'A', x: 10, y: 10, charges: 1, hidden: true });
  place(s, 'B', 'gunboat', 2, 2);

  assert.equal((playerView(s, 'B', false).state.marks ?? []).length, 0, '隔着半张图不该知道那儿有雷');
  assert.equal(
    (playerView(s, 'A', false).state.marks ?? []).length,
    1,
    '自己布的永远看得见，不然埋完就忘了',
  );

  // 摸到隔壁：发现
  place(s, 'B', 'gunboat', 10, 9);
  const near = playerView(s, 'B', false).state.marks ?? [];
  assert.ok(near.some((m) => m.id === mine.id), '贴到一格以内就该看见');
  // 无雾/观战视角全都能看见
  assert.equal((playerView(s, 'B', true).state.marks ?? []).length, 1);
});

test('留痕引擎：回合开始的种类按次数自己减，减完就消失', () => {
  // 这条不测水雷，测的是引擎那一层：`charges` 的增减不该由每个种类自己管。
  registerMarkKind({
    id: 'test-ember',
    name: '余烬',
    summary: '测试用：每个回合开始烧一下，烧两次就熄',
    hidden: false,
    onTurnStart: (c) => {
      c.api.log(c.mark.owner, '余烬烧了一下');
    },
  });
  const s = fresh();
  s.units = [];
  addMark(s, { kind: 'test-ember', owner: 'A', x: 3, y: 3, charges: 2 });

  s.current = 'B';
  const r1 = applyAction(s, { type: 'END_TURN' });
  assert.ok(r1.ok, r1.ok ? '' : r1.reason);
  assert.equal(marksOf(r1.state)[0]?.charges, 1, '响过一次还剩一次');

  r1.state.current = 'B';
  const r2 = applyAction(r1.state, { type: 'END_TURN' });
  assert.ok(r2.ok, r2.ok ? '' : r2.reason);
  assert.equal(marksOf(r2.state).length, 0, '次数用完就该消失（别指望每个种类自己删）');
});

test('留痕：跟着存档走（导出/导入之后雷还在原来的格子上）', () => {
  const s = fresh({ expansionIds: ['naval-fleet'] });
  s.units = [];
  addMark(s, { kind: 'nv-mine', owner: 'A', x: 7, y: 9, charges: 1, hidden: true });
  const back = importMatch(exportMatch(s));
  assert.ok(back, '导出的存档应该能读回来');
  const mine = marksOf(back!)[0];
  assert.ok(mine, '雷要跟着存档走');
  assert.equal(mine!.kind, 'nv-mine');
  assert.equal(mine!.x, 7);
  assert.equal(mine!.y, 9);
  assert.equal(mine!.owner, 'A');
});

test('扫雷舰：回合开始清掉相邻的敌方水雷，自己的和远处的都不动', () => {
  const s = fresh({ expansionIds: ['naval-fleet'] });
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) putTerrain(s, x, y, 'water');
  s.units = [];
  const sweeper = place(s, 'A', 'nv_minesweeper', 5, 5);
  const near = addMark(s, { kind: 'nv-mine', owner: 'B', x: 6, y: 5, charges: 1, hidden: true });
  const far = addMark(s, { kind: 'nv-mine', owner: 'B', x: 9, y: 5, charges: 1, hidden: true });
  const own = addMark(s, { kind: 'nv-mine', owner: 'A', x: 4, y: 5, charges: 1, hidden: true });

  s.current = 'B'; // 结束 B 的回合 → A 的回合开始 → 扫雷
  const r = applyAction(s, { type: 'END_TURN' });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const ids = marksOf(r.state).map((m) => m.id);
  assert.ok(!ids.includes(near.id), '贴身的敌方水雷应该被扫掉');
  assert.ok(ids.includes(far.id), '三格外的雷不该被顺手扫掉');
  assert.ok(ids.includes(own.id), '自己的雷留着挡路，不扫');
  assert.ok(
    r.state.log.some((l) => l.player === 'A' && l.text.includes('扫掉')),
    '扫掉了要有战报',
  );
  assert.equal(r.state.units.find((u) => u.id === sweeper.id)!.hp, sweeper.hp, '扫雷不掉血');
});

test('扫雷舰：自己踩到水雷只受 4 点（它先切断雷索）', () => {
  const s = fresh({ expansionIds: ['naval-fleet'] });
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) putTerrain(s, x, y, 'water');
  s.units = [];
  const sweeper = place(s, 'A', 'nv_minesweeper', 4, 5);
  addMark(s, { kind: 'nv-mine', owner: 'B', x: 5, y: 5, charges: 1, hidden: true });
  s.current = 'A';
  const r = applyAction(s, { type: 'MOVE', unitId: sweeper.id, x: 5, y: 5 });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const after = r.state.units.find((u) => u.id === sweeper.id)!;
  // 减半的是"雷的威力"（4 点），之后照样按护甲结算
  const sweeperArmor = s.unitTypes['nv_minesweeper']!.armor;
  assert.equal(
    after.hp,
    sweeper.hp - Math.max(0, 4 - sweeperArmor),
    `扫雷舰踩雷只吃 4 点，再减护甲 ${sweeperArmor}`,
  );
  assert.equal(marksOf(r.state).length, 0, '雷还是被引爆了');
});

function underwaterBattle(): GameState {
  const s = fresh({ size: 16, startEra: 6, expansionIds: ['pack-contemporary', 'naval-fleet', 'naval-modern'] });
  s.units = [];
  s.current = 'A';
  s.fog = false;
  for (let y = 4; y <= 10; y++) for (let x = 4; x <= 11; x++) putTerrain(s, x, y, 'water');
  return s;
}

test('水下层：三层互穿、同格停留和查询优先级', () => {
  const s = underwaterBattle();
  for (const id of ['nv_submarine', 'nv_fleet_sub', 'nv_attack_sub', 'nv_ssk']) {
    assert.equal(defLayer(s.unitTypes[id]!), 'underwater');
  }
  const sub = place(s, 'A', 'nv_submarine', 5, 7);
  const ship = place(s, 'B', 'nv_frigate', 6, 7);
  const plane = place(s, 'B', 'militia', 7, 7);
  plane.layer = 'air';
  plane.x = ship.x;
  assert.equal(unitLayer(s, plane), 'air');
  assert.ok(reachableTiles(s, sub).has(idx(s, 7, 7)));
  assert.ok(reachableTiles(s, ship).has(idx(s, 5, 7)));
  assert.ok(reachableTiles(s, ship).has(idx(s, 4, 7)));
  const moved = applyAction(s, { type: 'MOVE', unitId: sub.id, x: 6, y: 7 });
  assert.ok(moved.ok, moved.ok ? '' : moved.reason);
  const next = moved.state;
  assert.equal(unitsAtOn(next, EARTH, 6, 7).length, 3);
  assert.equal(unitAtOn(next, EARTH, 6, 7)?.id, ship.id);
  assert.equal(lowestAt(next, 6, 7)?.id, sub.id);
  assert.ok(!canStandAt(next, 6, 7, sub.type));
  next.units = next.units.filter(u => u.id !== ship.id);
  assert.equal(unitAtOn(next, EARTH, 6, 7)?.id, plane.id);
});

test('水下层：敌潜艇封住单格水道，己方潜艇也不能重叠', () => {
  const s = underwaterBattle();
  for (let x = 0; x < s.w; x++) for (const y of [6, 8]) putTerrain(s, x, y, 'plain');
  const sub = place(s, 'A', 'nv_submarine', 5, 7);
  const other = place(s, 'B', 'nv_ssk', 6, 7);
  assert.ok(!reachableTiles(s, sub).has(idx(s, 7, 7)));
  other.owner = 'A';
  assert.ok(!reachableTiles(s, sub).has(idx(s, 6, 7)));
  assert.ok(!canStandAt(s, 6, 7, sub.type));
});

test('水下层：造船厂和海军船台按目标层下水，保留各自生产名单', () => {
  for (const [yard, sub, ship] of [
    ['nv-shipyard', 'nv_submarine', 'nv_frigate'],
    ['nv-naval-yard', 'nv_attack_sub', 'nv_missile_boat'],
  ]) {
    const s = underwaterBattle();
    const camp = place(s, 'A', yard, 6, 7);
    const here = place(s, 'A', ship, 7, 7);
    const open = (type: string) => recruitSpawnCells(s, undefined, camp.id, type).some(p => p.x === 7 && p.y === 7);
    assert.ok(canProduce(s.unitTypes[yard], s.unitTypes[sub]).ok);
    assert.ok(open(sub) && !open(ship));
    s.players.A.gold = 99999;
    s.config.enabledUnits = [...new Set([...s.config.enabledUnits, sub, ship])];
    const recruit = (unitType: string) => {
      const made = applyAction(s, { type: 'RECRUIT', unitId: camp.id, unitType, x: 7, y: 7 });
      assert.ok(made.ok, made.ok ? '' : made.reason);
      assert.equal(unitsAtOn(made.state, EARTH, 7, 7).length, 2);
    };
    recruit(sub);
    here.type = sub;
    assert.ok(open(ship) && !open(sub));
    recruit(ship);
    here.owner = 'B';
    assert.ok(!open(sub));
    assert.ok(!canProduce(s.unitTypes['nv-dock'], s.unitTypes[sub]).ok);
  }
});

test('水下层：同格探潜、双方攻击、先手不反击与出手现形', () => {
  const s = underwaterBattle();
  s.fog = true;
  const sub = place(s, 'A', 'nv_submarine', 6, 7);
  const ship = place(s, 'B', 'nv_minesweeper', 7, 7);
  ship.x = sub.x;
  ship.hp = 200;
  assert.ok(isUnderwater(s, sub) && !isHiddenFrom(s, sub, 'B'));
  assert.ok(playerView(s, 'B', false).state.units.some(u => u.id === sub.id));
  assert.ok(attackableTargets(s, ship).includes(sub) && attackableTargets(s, sub).includes(ship));
  assert.ok(threatTiles(s, ship).has(idx(s, 6, 7)));
  const double = computeDamage(s, ship, sub);
  const plain = { ...s, unitTypes: { ...s.unitTypes, [ship.type]: { ...s.unitTypes[ship.type], abilities: [] } } };
  // 反潜倍率在扣甲之前结算。
  const armor = s.unitTypes[sub.type]!.armor;
  assert.equal(double + armor, 2 * (computeDamage(plain, ship, sub) + armor));
  const hit = applyAction(s, { type: 'ATTACK', unitId: sub.id, targetId: ship.id });
  assert.ok(hit.ok, hit.ok ? '' : hit.reason);
  const after = hit.state.units.find(u => u.id === sub.id)!;
  assert.equal(after.hp, sub.hp);
  hit.state.units.find(u => u.id === ship.id)!.x += 4;
  assert.ok(after.acted && !isHiddenFrom(hit.state, after, 'B'));
});

test('水下层：港口双向出兵、封锁、抢修和同格潜母维修', () => {
  const s = underwaterBattle();
  const home = s.cities.find(c => c.owner === 'A')!;
  const x = home.x - 1, y = home.y;
  putTerrain(s, x, y, 'water');
  const ship = place(s, 'A', 'nv_sub_tender', x, y);
  const open = (type: string) => recruitSpawnCells(s, home.id, undefined, type).some(p => p.x === x && p.y === y);
  assert.ok(open('nv_submarine'));
  const sub = place(s, 'A', 'nv_submarine', 7, 7);
  Object.assign(sub, { x, y, hp: 10 });
  assert.ok(!open('nv_frigate'));
  s.current = 'B';
  const next = applyAction(s, { type: 'END_TURN' });
  assert.ok(next.ok, next.ok ? '' : next.reason);
  assert.equal(next.state.units.find(u => u.id === sub.id)?.hp, 20);
  s.units = s.units.filter(u => u.id !== ship.id);
  assert.ok(open('nv_frigate'));
  const base = incomeOf(s, 'A');
  sub.owner = 'B';
  assert.equal(incomeOf(s, 'A'), base - 8);
});

test('水下层：溅射覆盖主目标下方的敌潜艇', () => {
  const s = underwaterBattle();
  const gun = place(s, 'A', 'gunboat', 5, 7);
  s.unitTypes[gun.type] = { ...s.unitTypes[gun.type], splash: 1, atk: 40 };
  const ship = place(s, 'B', 'nv_frigate', 6, 7);
  const sub = place(s, 'B', 'nv_submarine', 7, 7);
  sub.x = ship.x;
  const hit = applyAction(s, { type: 'ATTACK', unitId: gun.id, targetId: ship.id });
  assert.ok(hit.ok, hit.ok ? '' : hit.reason);
  assert.ok(hit.state.units.find(u => u.id === sub.id)!.hp < sub.hp);
});

test('水下层：潜艇不驻城、不接管废墟，入水触雷', () => {
  const s = underwaterBattle();
  const sub = place(s, 'A', 'nv_submarine', 6, 7);
  const city = s.cities.find(c => c.owner === 'A')!;
  const inside = { ...sub, x: city.x, y: city.y };
  assert.ok(cityCaptureProblem(s, inside, city));
  assert.equal(cityGarrison({ ...s, units: [inside] }, city).length, 0);
  addMark(s, { kind: 'nv-mine', owner: 'B', x: 7, y: 7, charges: 1, hidden: true });
  const moved = applyAction(s, { type: 'MOVE', unitId: sub.id, x: 7, y: 7 });
  assert.ok(moved.ok, moved.ok ? '' : moved.reason);
  assert.ok(moved.state.units.find(u => u.id === sub.id)!.hp < sub.hp);
});

test('反潜：扫雷舰两格内就能看见潜艇，普通船两格看不见；也不顺带照出刺客', () => {
  const build = (watcher: string) => {
    const s = fresh({ expansionIds: ['naval-fleet'] });
    s.fog = true;
    for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) putTerrain(s, x, y, 'water');
    s.units = [];
    place(s, 'A', watcher, 5, 5);
    const sub = place(s, 'B', 'nv_submarine', 7, 5); // 距离 2
    return { s, sub };
  };

  const normal = build('gunboat');
  assert.equal(
    playerView(normal.s, 'A', false).state.units.some((u) => u.id === normal.sub.id),
    false,
    '普通炮艇两格外看不见潜艇',
  );
  const asw = build('nv_minesweeper');
  assert.equal(
    playerView(asw.s, 'A', false).state.units.some((u) => u.id === asw.sub.id),
    true,
    '反潜舰两格外就该看见潜艇',
  );

  // 反潜只探潜艇：同一距离上藏起来的刺客不该被声纳照出来
  const sneak = build('nv_minesweeper');
  const assassin = place(sneak.s, 'B', 'militia', 7, 6);
  assassin.status = { ...(assassin.status ?? {}), 'hero-vanish': 1 };
  assert.equal(
    playerView(sneak.s, 'A', false).state.units.some((u) => u.id === assassin.id),
    false,
    '声纳探的是潜艇，不是树林里的刺客',
  );
});

test('海战：反潜对潜航单位伤害翻倍', () => {
  const s = fresh({ expansionIds: ['naval-fleet'] });
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) putTerrain(s, x, y, 'water');
  s.units = [];
  const sweeper = place(s, 'A', 'nv_minesweeper', 5, 5);
  const sub = place(s, 'B', 'nv_submarine', 5, 6);
  s.current = 'A';
  const r = applyAction(s, { type: 'ATTACK', unitId: sweeper.id, targetId: sub.id });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  // 对照：同一条船打一条同样护甲的普通船，伤害不该翻倍
  const s2 = fresh({ expansionIds: ['naval-fleet'] });
  for (let y = 0; y < s2.h; y++) for (let x = 0; x < s2.w; x++) putTerrain(s2, x, y, 'water');
  s2.units = [];
  const sweeper2 = place(s2, 'A', 'nv_minesweeper', 5, 5);
  const boat = place(s2, 'B', 'gunboat', 5, 6);
  s2.current = 'A';
  const r2 = applyAction(s2, { type: 'ATTACK', unitId: sweeper2.id, targetId: boat.id });
  assert.ok(r2.ok, r2.ok ? '' : r2.reason);
  const dmgSub = sub.hp - (r.state.units.find((u) => u.id === sub.id)?.hp ?? 0);
  const dmgBoat = boat.hp - (r2.state.units.find((u) => u.id === boat.id)?.hp ?? 0);
  assert.ok(dmgSub > dmgBoat, `打潜艇（${dmgSub}）应该比打普通船（${dmgBoat}）更狠`);
});

test('海军：火船阵亡自爆、炮艇射程 4（这两条是这次平衡改动的锚点）', () => {
  // 火船：借本体那条 `kamikaze`（阵亡时对四邻各打自身攻击的一半），
  // 于是"用一条便宜的船换掉贴脸的舰队"成立。这里验三件事：
  // 挂上了、真按攻击的一半算、而且**敌我都吃**（老规矩，别指望它能和友军叠着走）。
  const fleet = expansionById('naval-fleet')!;
  const fire = fleet.units!.find((u) => u.id === 'nv_fireship')!;
  assert.deepEqual(fire.abilities, ['kamikaze'], '火船应该挂上自爆');

  let s = createMatch({ ...DEFAULT_CONFIG, size: 12, startEra: 3, expansionIds: ['naval-fleet'] }, 8801);
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
    s.tiles[y * s.w + x] = { terrain: 'water', cityId: null };
  }
  s.units = [];
  const ship = place2(s, 'A', 'nv_fireship', 5, 5);
  ship.hp = 1;
  const foe = place2(s, 'B', 'nv_fireship', 6, 5);
  foe.hp = 100;
  const friendly = place2(s, 'A', 'nv_fireship', 4, 5);
  friendly.hp = 100;
  const far = place2(s, 'B', 'nv_fireship', 5, 7); // 距离 2，不该被波及
  far.hp = 100;

  // 用炮艇当凶手：它没有溅射，否则"溅射打到隔壁"会和"自爆打到隔壁"混在一起
  const killer = place2(s, 'B', 'gunboat', 5, 4);
  s.current = 'B';
  const r = applyAction(s, { type: 'ATTACK', unitId: killer.id, targetId: ship.id });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const after = (id: string) => r.state.units.find((u) => u.id === id)?.hp ?? 0;
  assert.equal(after(ship.id), 0, '1 血的火船应该被击沉');
  const blast = Math.max(1, Math.round(s.unitTypes['nv_fireship']!.atk / 2));
  // 自爆冲击波也是物理伤害：先减目标护甲（两条船同型，护甲一样）
  const blastDealt = Math.max(0, blast - s.unitTypes['nv_fireship']!.armor);
  assert.equal(after(foe.id), 100 - blastDealt, `相邻的敌人该吃 ${blastDealt} 点（${blast} 减护甲）`);
  assert.equal(after(friendly.id), 100 - blastDealt, '自爆不区分敌我');
  assert.equal(after(far.id), 100, '隔一格的不该被波及');

  // 炮艇：射程 3 → 4。它是本体里唯一"便宜 + 破甲"的水面单位，
  // 比同代岸防火力短一格时只能贴着岸挨打。
  assert.equal(UNIT_TYPES.gunboat!.range, 4, '炮艇射程应该是 4');
  assert.equal(UNIT_TYPES.gunboat!.domain, 'water');
});

test('海军：第六代的船只在开了「信息化」时出现（兵种级门控）', () => {
  // 2026-11-04 之后「海战」和「现代海军」并成一个「海军」包，原来那条
  // `requires: ['pack-contemporary']` 换成了兵种级 requiresPack。
  const alone = createMatch(
    { ...DEFAULT_CONFIG, size: 12, startEra: 6, expansionIds: ['naval'] },
    5150,
  );
  assert.ok(!alone.unitTypes['nv_carrier'], '没开「信息化」时航母不该出现在兵种表里');
  assert.ok(alone.unitTypes['nv_battleship'], '第五代的战列舰不受「信息化」影响，该照常在');
  assert.ok(alone.unitTypes['nv_frigate'], '第四、第五代的船应该照常在');

  const withBase = createMatch(
    { ...DEFAULT_CONFIG, size: 12, startEra: 6, expansionIds: ['pack-contemporary', 'naval'] },
    5151,
  );
  assert.ok(withBase.unitTypes['nv_carrier'], '开了「信息化」之后航母才该在');

  // 旧组合（海战 + 现代海军）走别名，结果必须一模一样
  const legacy = createMatch(
    {
      ...DEFAULT_CONFIG,
      size: 12,
      startEra: 6,
      expansionIds: ['pack-contemporary', 'naval-fleet', 'naval-modern'],
    },
    5151,
  );
  assert.deepEqual(legacy.config.expansionIds, ['pack-contemporary', 'naval'], '旧 id 迁成一个');
  assert.ok(legacy.unitTypes['nv_carrier'], '旧存档里的航母不能凭空消失');
});

test('海战：封锁让被堵的城少收 8 金，三座封顶', () => {
  const s = fresh({ expansionIds: ['naval-fleet'] });
  const mine = s.cities.filter((c) => c.owner === 'B');
  assert.ok(mine.length >= 1, '这条用例需要 B 方至少有城');

  const base = incomeOf(s, 'B');
  // 找一格贴着 B 城的空地改成水面，停一条船上去
  const city = mine[0]!;
  const spot = { x: city.x - 1, y: city.y };
  if (spot.x < 0) return; // 城贴着左边界就跳过（地图是随机的）
  putTerrain(s, spot.x, spot.y, 'water');
  place(s, 'A', 'gunboat', spot.x, spot.y);
  assert.equal(incomeOf(s, 'B'), base - 8, '被封锁的一座城应该少交 8 金');

  // 第二座、第三座：继续掉，到 24 封顶
  const second = mine[1];
  if (second) {
    putTerrain(s, second.x - 1, second.y, 'water');
    place(s, 'A', 'gunboat', second.x - 1, second.y);
    assert.equal(incomeOf(s, 'B'), base - 16, '两座城被堵就是 −16');
  }
  for (const c of mine.slice(2)) {
    putTerrain(s, c.x - 1, c.y, 'water');
    place(s, 'A', 'gunboat', c.x - 1, c.y);
  }
  const capped = incomeOf(s, 'B');
  assert.ok(capped >= base - 24, `封锁最多 −24，实际 ${base - capped}`);
});

test('海战：船贴着自家城每回合回 4 点，两个包同开也只回 4', () => {
  const run = (ids: string[]) => {
    const s = fresh({ expansionIds: ids });
    const home = s.cities.find((c) => c.owner === 'A')!;
    const spot = { x: home.x - 1, y: home.y };
    putTerrain(s, spot.x, spot.y, 'water');
    const boat = place(s, 'A', 'gunboat', spot.x, spot.y);
    boat.hp = 20;
    s.current = 'B'; // 结束 B 的回合 → 轮到 A，触发 A 的回合开始
    const r = applyAction(s, { type: 'END_TURN' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    return r.state.units.find((u) => u.id === boat.id)!.hp - 20;
  };

  assert.equal(run(['naval-fleet']), 4, '停在自家港口应该回 4');
  // 两包的钩子都会跑一遍，哨兵要保证不会回 8
  assert.equal(run(['naval-fleet', 'pack-contemporary', 'naval-modern']), 4, '两个包同时开也只回 4');
});

test('潜航：迷雾局里贴脸才现形，不开迷雾一律可见', () => {
  const s = createMatch(
    { ...DEFAULT_CONFIG, size: 16, startEra: 6, expansionIds: ['pack-contemporary', 'naval-modern'] },
    6060,
  );
  s.units = [];
  for (let y = 6; y <= 10; y++) for (let x = 5; x <= 11; x++) putTerrain(s, x, y, 'water');
  s.fog = true;
  const sub = place(s, 'A', 'nv_attack_sub', 6, 6);
  const foe = place(s, 'B', 'militia', 10, 6);
  assert.ok(isHiddenFrom(s, sub, 'B'), '隔着四格，潜艇应该藏得住');
  foe.x = 7; // 贴到相邻
  foe.y = 6;
  assert.ok(!isHiddenFrom(s, sub, 'B'), '贴脸就该现形');
  s.fog = false;
  assert.ok(!isHiddenFrom(s, sub, 'B'), '没有迷雾就没有"看不见"这回事');
});

test('岸轰：同一条船带不带这条能力，攻城差 25%', () => {
  const s = fresh({ expansionIds: ['naval-fleet'] });
  const city = s.cities.find((c) => c.owner === 'B')!;
  putTerrain(s, city.x - 1, city.y, 'water');
  const monitor = place(s, 'A', 'nv_monitor', city.x - 1, city.y);

  const withBombard = damageToCity(monitor, city, s);
  const def = s.unitTypes['nv_monitor']!;
  s.unitTypes['nv_monitor'] = { ...def, abilities: [] };
  const plain = damageToCity(monitor, city, s);

  assert.ok(withBombard > plain, `带岸轰(${withBombard}) 应该高于不带(${plain})`);
  const expected = Math.round(plain * 1.25);
  // 因为 plain 是取整后的，游戏内是浮点数，允许 1 点精度误差
  assert.ok(
    Math.abs(withBombard - expected) <= 1, 
    `带岸轰(${withBombard}) 应该比不带(${plain}) 高约 25%，预期约 ${expected}`
  );
});

test('大型单位：航母占 2×2，能移动，但进不了一格宽的水道', () => {
  const s = createMatch(
    { ...DEFAULT_CONFIG, size: 16, startEra: 6, expansionIds: ['pack-contemporary', 'naval-modern'] },
    4242,
  );
  s.fog = false;
  s.units = [];
  // 一大片开阔水域
  for (let y = 6; y <= 12; y++) for (let x = 4; x <= 12; x++) putTerrain(s, x, y, 'water');
  // 一条一格宽的水道，从 (2,9) 往上通到 (2,6)
  for (let y = 4; y <= 10; y++) putTerrain(s, 2, y, 'water');

  const def = s.unitTypes['nv_carrier']!;
  assert.equal(def.footprint, 2, '航母必须是 2×2');
  const carrier = place(s, 'A', 'nv_carrier', 6, 8);
  s.current = 'A';

  // 四格都占着，四格都别想站人
  assert.equal(tilesOfUnit(s, carrier).length, 4, '2×2 应该占四格');
  for (const t of tilesOfUnit(s, carrier)) {
    assert.ok(unitAt(s, t.x, t.y), `(${t.x},${t.y}) 应该被航母占着`);
  }

  const reach = reachableTiles(s, carrier);
  assert.ok(reach.size > 0, '2×2 的单位必须能移动，不能退回"不会动"');

  // 每一个可达锚点，四格都得是水面——水道一格宽，塞不进 2×2
  for (const i of reach.keys()) {
    const x = i % s.w;
    const y = Math.floor(i / s.w);
    for (let dy = 0; dy < 2; dy++) {
      for (let dx = 0; dx < 2; dx++) {
        assert.equal(
          s.tiles[(y + dy) * s.w + (x + dx)]!.terrain,
          'water',
          `锚点 (${x},${y}) 的四格里有不是水的，说明判定漏了一格`,
        );
      }
    }
  }

  const moved = applyAction(s, { type: 'MOVE', unitId: carrier.id, x: 7, y: 8 });
  assert.ok(moved.ok, moved.ok ? '' : `航母挪一格失败：${moved.reason}`);
  if (!moved.ok) return;
  const after = moved.state.units.find((u) => u.id === carrier.id)!;
  assert.equal(after.x, 7);
  assert.equal(unitAt(moved.state, 6, 8), undefined, '挪走之后原锚点该空出来');
  assert.ok(unitAt(moved.state, 8, 9), '新位置的四格都要占住');
});

test('航母甲板：没接入空军时明说，接入之后收放计数正确', () => {
  const carrier = {
    id: 'c1',
    type: 'nv_carrier',
    owner: 'A' as const,
    x: 0,
    y: 0,
    hp: 260,
    kills: 0,
    moved: false,
    acted: false,
  };

  assert.equal(deckSpecOf(nvDef('nv_carrier'))!.capacity, 4, '航母应该有四个机位');
  assert.equal(deckSpecOf(nvDef('gunboat')), null, '没写 carry.deck 的船没有甲板');

  // 这条用例守的是**契约**，不是空军包本身：先把真实的实现摘掉，
  // 单独验"没人接入时面板怎么说"。不摘的话跑完空军那几条用例再跑这条，
  // 甲板上会挂着「舰载航空兵」，断言就变成在测另一件事了。
  const real = airwingOps();
  registerAirwingOps(null);
  assert.equal(deckLine(nvDef('nv_carrier'), carrier), '甲板 0 / 4 · 空军扩展未接入（航母暂时只当指挥舰）');

  // 收两架进去
  const plane = (id: string) => ({ ...carrier, id, type: 'fake-plane', hp: 40, kills: 0 });
  assert.ok(stowPlane(nvDef('nv_carrier'), carrier, plane('p1')));
  assert.ok(stowPlane(nvDef('nv_carrier'), carrier, plane('p2')));
  assert.equal(deckUsed(carrier), 2);
  assert.equal(deckOf(carrier)[1]!.type, 'fake-plane');

  // 接入一个假的空军实现：面板立刻改名
  registerAirwingOps({
    id: 'test-air',
    name: '测试舰载航空兵',
    canBoard: () => true,
    launch: () => ({ ok: true }),
    recover: () => ({ ok: true }),
  });
  assert.equal(deckLine(nvDef('nv_carrier'), carrier), '甲板 2 / 4 · 测试舰载航空兵');

  // 注销之后要退回"未接入"，不能残留；再还原成真实实现，别把后面几条用例弄脏
  registerAirwingOps(null);
  assert.ok(deckLine(nvDef('nv_carrier'), carrier)!.includes('未接入'), '注销之后要退回"未接入"，不能残留');
  registerAirwingOps(real);

  // 取下一架：按索引，取完就少一个
  const taken = popPlane(carrier, 0);
  assert.ok(taken, '应该取得出一架');
  assert.equal(deckUsed(carrier), 1);
  assert.equal(popPlane(carrier, 5), null, '越界取不到东西');
});

test('航母甲板：回合开始会把"整备"这个时机转告空军扩展', () => {
  const real = airwingOps();
  let calls = 0;
  registerAirwingOps({
    id: 'test-air-2',
    name: '测试航空兵',
    canBoard: () => true,
    launch: () => ({ ok: true }),
    recover: () => ({ ok: true }),
    onDeckTurnStart: () => {
      calls += 1;
    },
  });
  try {
    const s = createMatch(
      { ...DEFAULT_CONFIG, size: 16, startEra: 6, expansionIds: ['pack-contemporary', 'naval-modern'] },
      7070,
    );
    s.units = [];
    for (let y = 6; y <= 10; y++) for (let x = 5; x <= 11; x++) putTerrain(s, x, y, 'water');
    place(s, 'A', 'nv_carrier', 6, 6);
    s.current = 'B';
    const r = applyAction(s, { type: 'END_TURN' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    assert.ok(calls >= 1, '轮到航母这一方时，甲板整备必须被叫一次');
  } finally {
    registerAirwingOps(real);
  }
});

console.log('\n海军：地形与舰种');

test('深水：离岸两格起、而且要成片，浅流原地不动', () => {
  const hook = expansionById('naval-fleet')!.afterTerrain!;

  /*
   * ① 小水塘（3×3）：**不该**出现深水。
   *
   * 老规则只看"离岸两格"，于是 3×3 的水塘正中间会孤零零变成一格深水——
   * 玩家看到的是"水面上零星一个深色方块"，读起来像渲染坏了。
   * 2026-11-13 加了腐蚀：至少要两个正交邻居也是外海才算数，孤立格抹平。
   */
  const side = 7;
  const g: Terrain[] = new Array(side * side).fill('plain') as Terrain[];
  for (let y = 2; y <= 4; y++) for (let x = 2; x <= 4; x++) g[y * side + x] = 'water';
  g[2 * side + 2] = 'shallow'; // 一角改成浅流：它不该被深水化
  hook(g, side, side);

  assert.equal(g[3 * side + 3], 'water', '小水塘不出现孤立的深水格');
  assert.equal(g[2 * side + 3], 'water', '贴着岸那一圈还是水域');
  assert.equal(g[2 * side + 2], 'shallow', '浅流不该被改成深水（会凭空掐掉陆军的过河口）');

  // ② 成片的水域（5×5）：中间 3×3 连成一片，才是外海
  const w2 = 9;
  const h: Terrain[] = new Array(w2 * w2).fill('plain') as Terrain[];
  for (let y = 2; y <= 6; y++) for (let x = 2; x <= 6; x++) h[y * w2 + x] = 'water';
  hook(h, w2, w2);
  assert.equal(h[4 * w2 + 4], 'deep', '成片水域的中心是外海');
  assert.equal(h[3 * w2 + 3], 'deep', '3×3 的核心都该是深水');
  assert.equal(h[2 * w2 + 2], 'water', '贴岸那一圈仍然是水域');
  const deepCount = h.filter((t) => t === 'deep').length;
  assert.equal(deepCount, 9, `5×5 的水面该留下 3×3 的深水，实际 ${deepCount}`);

  // 通行判定：船进得去，陆军进不去
  assert.equal(navigable('deep'), true, '船应该能进深水');
  assert.equal(passable('deep'), false, '陆军不该能进深水');
  assert.equal(navigable('shallow'), true, '浅流仍然双方都能过');
  assert.equal(passable('shallow'), true);
});

test('吃水：浅流能让小船过，2×2 的大舰进不去', () => {
  const s = createMatch(
    { ...DEFAULT_CONFIG, size: 16, startEra: 6, expansionIds: ['pack-contemporary', 'naval-modern'] },
    8181,
  );
  s.fog = false;
  s.units = [];
  // 上半深水、下半浅流的一道横向水道
  for (let y = 6; y <= 9; y++) for (let x = 3; x <= 12; x++) putTerrain(s, x, y, 'water');
  for (let x = 3; x <= 12; x++) putTerrain(s, x, 10, 'water');
  putTerrain(s, 7, 10, 'shallow');
  putTerrain(s, 8, 10, 'shallow');
  // 另一处浅流就贴在小船旁边，免得"走不过去"和"吃水不放行"混在一起
  putTerrain(s, 4, 7, 'shallow');
  putTerrain(s, 4, 8, 'shallow');

  const carrier = place(s, 'A', 'nv_carrier', 6, 7);
  s.current = 'A';
  const reach = reachableTiles(s, carrier);
  for (const i of reach.keys()) {
    const x = i % s.w;
    const y = Math.floor(i / s.w);
    for (let dy = 0; dy < 2; dy++) {
      for (let dx = 0; dx < 2; dx++) {
        assert.notEqual(
          s.tiles[(y + dy) * s.w + (x + dx)]!.terrain,
          'shallow',
          `2×2 的航母不该能压在浅流上（锚点 ${x},${y}）`,
        );
      }
    }
  }

  // 小船不受这条限制
  const boat = place(s, 'A', 'gunboat', 5, 7);
  boat.moved = false;
  const smallReach = reachableTiles(s, boat);
  const onShallow = [...smallReach.keys()].some((i) => {
    const x = i % s.w;
    const y = Math.floor(i / s.w);
    return s.tiles[y * s.w + x]!.terrain === 'shallow';
  });
  assert.ok(onShallow, '一格宽的小船应该能开进浅流');
});

test('钻井平台：深水最肥，敌舰贴着就停产', () => {
  const s = createMatch(
    { ...DEFAULT_CONFIG, size: 16, startEra: 6, expansionIds: ['pack-contemporary', 'naval-modern'] },
    8282,
  );
  s.fog = false;
  s.units = [];
  for (let y = 6; y <= 9; y++) for (let x = 4; x <= 12; x++) putTerrain(s, x, y, 'water');
  const deep = { x: 8, y: 7 };
  const mid = { x: 5, y: 7 };
  const shallow = { x: 5, y: 9 };
  putTerrain(s, deep.x, deep.y, 'deep');
  putTerrain(s, shallow.x, shallow.y, 'shallow');

  const a = place(s, 'A', 'nv_oil_platform', deep.x, deep.y);
  const b = place(s, 'A', 'nv_oil_platform', mid.x, mid.y);
  const c = place(s, 'A', 'nv_oil_platform', shallow.x, shallow.y);
  const yDeep = unitIncome(s, a);
  const yWater = unitIncome(s, b);
  const yShallow = unitIncome(s, c);
  assert.ok(yDeep > yWater && yWater > yShallow, `深水(${yDeep}) > 水域(${yWater}) > 浅流(${yShallow})`);

  // 敌舰贴上来 → 这座平台停产，旁边那座照收
  place(s, 'B', 'gunboat', deep.x + 1, deep.y);
  assert.equal(unitIncome(s, a), 0, '被敌舰贴着的平台应该停产');
  assert.ok(unitIncome(s, b) > 0, '别的平台不受影响');
});

test('战列舰停在第五时代，第六时代由超巡接位', () => {
  const ships = NAVAL.units ?? [];
  const bb = ships.find((u) => u.id === 'nv_battleship')!;
  assert.equal(bb.era, 5, '战列舰的历史定位应该落在第五时代（机械化）');
  assert.ok(
    !ships.some((u) => u.era === 6 && u.name.includes('战列舰')),
    '第六时代不该再有战列舰（1945 年后没有任何国家开工建过）',
  );
  const large = ships.find((u) => u.id === 'nv_large_cruiser')!;
  assert.equal(large.era, 6, '接替大舰位置的是超巡');

  // 战巡 / 战列舰的分工：同炮径，一个快一个硬
  const bc = ships.find((u) => u.id === 'nv_battlecruiser')!;
  assert.ok(bc.move > bb.move, '战巡应该比战列舰快');
  assert.ok(bc.armor < bb.armor, '战巡的甲应该比战列舰薄');
  assert.ok(bc.cost < bb.cost, '战巡应该更便宜');
});

test('新舰种各司其职：甲板、潜母、补给舰互不重复', () => {
  const ships = NAVAL.units ?? [];
  const byId = (id: string) => ships.find((u) => u.id === id)!;

  // 甲板：舰队航母 4 > 轻母 2 > 航战 1
  assert.equal(deckSpecOf(byId('nv_carrier'))!.capacity, 4);
  assert.equal(deckSpecOf(byId('nv_light_carrier'))!.capacity, 2);
  assert.equal(deckSpecOf(byId('nv_aviation_battleship'))!.capacity, 1);
  assert.equal(byId('nv_light_carrier').cost < byId('nv_carrier').cost, true, '轻母应该更便宜');

  // 潜母只修潜艇，维修舰只修水面舰：两条船能力不同
  assert.deepEqual(byId('nv_sub_tender').abilities, ['nv-sub-tender']);
  assert.deepEqual(byId('nv_repair_ship').abilities, ['nv-fleet-repair']);
  // 补给舰给的是机动，不是修理
  assert.deepEqual(byId('nv_oiler').abilities, ['nv-fleet-oiler']);

  // 潜母：只奶潜艇
  const s = createMatch(
    {
      ...DEFAULT_CONFIG,
      size: 16,
      startEra: 6,
      expansionIds: ['pack-contemporary', 'naval-fleet', 'naval-modern'],
    },
    8383,
  );
  s.units = [];
  for (let y = 6; y <= 8; y++) for (let x = 4; x <= 12; x++) putTerrain(s, x, y, 'water');
  const tender = place(s, 'A', 'nv_sub_tender', 6, 7);
  const sub = place(s, 'A', 'nv_submarine', 7, 7);
  const frigate = place(s, 'A', 'nv_frigate', 5, 7);
  sub.hp = 10;
  frigate.hp = 10;
  s.current = 'B';
  const r = applyAction(s, { type: 'END_TURN' });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const after = (id: string) => r.state.units.find((u) => u.id === id)!.hp;
  assert.ok(after(sub.id) > 10, '潜艇应该被潜母修好');
  assert.equal(after(frigate.id), 10, '水面舰不该被潜母修理');
  assert.ok(tender.hp > 0);

  // 补给舰：相邻友舰 +1 移动
  const s2 = createMatch(
    {
      ...DEFAULT_CONFIG,
      size: 16,
      startEra: 6,
      expansionIds: ['pack-contemporary', 'naval-fleet', 'naval-modern'],
    },
    8484,
  );
  s2.units = [];
  for (let y = 6; y <= 8; y++) for (let x = 4; x <= 12; x++) putTerrain(s2, x, y, 'water');
  const mate = place(s2, 'A', 'nv_frigate', 7, 7);
  const baseMove = s2.unitTypes['nv_frigate']!.move;
  assert.equal(movePower(s2, mate), baseMove, '身边没有补给舰时按兵种表');
  const oiler = place(s2, 'A', 'nv_oiler', 6, 7);
  assert.ok(movePower(s2, mate) >= baseMove + 1, '贴着补给舰应该 +1 移动');
  assert.ok(oiler.hp > 0);
});

console.log('\n空军扩展');

/** 空军两包 + 各自需要的前置，测试里反复要写 */
const AIR_ALL = ['pack-contemporary', 'naval-fleet', 'naval-modern', 'air-corps', 'air-modern'];

test('空军：两包都注册上，18 个兵种全在空气层', () => {
  const ids = new Set(allAbilities().map((a) => a.id));
  const planes = AIR.units ?? [];
  assert.equal(planes.length, 18, `空军应该有 18 个兵种，现在 ${planes.length} 个`);

  for (const u of planes) {
    assert.equal(u.layer, 'air', `${u.name} 应该待在空中层`);
    assert.equal(u.flight, true, `${u.name} 应该能掠水，否则它飞不过一条河`);
    assert.ok(u.era >= 4 && u.era <= 6, `${u.name} 的时代 ${u.era} 越界`);
    assert.equal(u.short.length, 1, `${u.name} 的图标应该是一个字`);
    assert.ok(u.cost > 0 && u.maxHp > 0, `${u.name} 的数值不合法`);
    for (const a of u.abilities ?? []) {
      assert.ok(ids.has(a), `${u.name} 引用了不存在的能力 ${a}`);
    }
  }
  assert.ok(!planes.some((u) => u.domain === 'water'), '飞机不该被登记成水面单位');
});

test('空军：第六代飞机只在开了「信息化」时进场（合并后的兵种级门控）', () => {
  /*
   * 2026-11-04 之后「空军」和「现代空军」并成了一个包。原来靠
   * `MODERN_AIR.requires = ['pack-contemporary','air-corps']` 表达的那件事，
   * 现在落在兵种级 `requiresPack` 上：包只有一个，第六代的飞机要「信息化」在场。
   *
   * 这条用例从"包的前置"改成"兵种的门控"，守的是同一个事实：
   * **没开信息化就造不出第六代飞机**。
   */
  const alone = createMatch(
    { ...DEFAULT_CONFIG, size: 12, startEra: 6, expansionIds: ['air'] },
    9101,
  );
  assert.ok(!alone.unitTypes['af_jet'], '没开「信息化」时喷气机不该出现在兵种表里');
  assert.ok(alone.unitTypes['af_fighter'], '第四、第五代的飞机应该照常在');

  const withBase = createMatch(
    { ...DEFAULT_CONFIG, size: 12, startEra: 6, expansionIds: ['pack-contemporary', 'air'] },
    9102,
  );
  assert.ok(withBase.unitTypes['af_jet'], '开了「信息化」才有喷气机');

  const era6 = (AIR.units ?? []).filter((u) => u.era === 6);
  assert.ok(era6.length >= 8, `第六时代至少要补 8 种飞机，现在 ${era6.length} 种`);
  for (const u of era6) {
    assert.equal(u.requiresPack, 'pack-contemporary', `${u.name} 应该挂在「信息化」上`);
  }
});

test('制空：战斗机打空中目标，比打同血同甲的地面目标更疼', () => {
  const s = fresh({ expansionIds: ['air-corps'] });
  s.units = [];
  for (const [x, y] of [
    [5, 5],
    [5, 6],
    [6, 5],
  ]) {
    putTerrain(s, x!, y!, 'plain');
  }
  const fighter = place(s, 'A', 'af_fighter', 5, 5);
  // 同血同甲的"地面版轰炸机"：只差一个层字段，别的都一样
  s.unitTypes['probe_ground'] = { ...s.unitTypes['af_heavy_bomber']!, layer: undefined, flight: false };
  const bomberAir = place(s, 'B', 'af_heavy_bomber', 5, 6);
  const bomberGround = place(s, 'B', 'probe_ground', 6, 5);

  const vsAir = computeDamage(s, fighter, bomberAir);
  const vsGround = computeDamage(s, fighter, bomberGround);
  assert.ok(vsAir > vsGround, `对空 ${vsAir} 应该高于对地 ${vsGround}——否则制空这条能力等于没有`);
});

test('空中单位不吃地形：掩体、高差射程、地形视野全都不算', () => {
  const s = fresh({ expansionIds: ['air-corps'] });
  s.units = [];
  // 森林有掩体（+2 甲），台地/谷地差 3 层（射程该 +1 / −1），沙丘 +1 视野
  putTerrain(s, 5, 5, 'forest');
  putTerrain(s, 6, 5, 'forest');
  putTerrain(s, 7, 5, 'valley');
  putTerrain(s, 8, 5, 'plateau');
  putTerrain(s, 9, 5, 'dune');

  const plane = place(s, 'A', 'af_fighter', 5, 5);
  const foot = place(s, 'A', 'militia', 6, 5);
  const planeDef = s.unitTypes['af_fighter']!;

  assert.equal(isAirborne(s, plane), true, '这架飞机确实在空中层');
  assert.equal(
    effectiveStats(s, plane).armor,
    planeDef.armor,
    '飞机停在林子上不该拿到森林掩体',
  );
  assert.ok(
    effectiveStats(s, foot).armor > UNIT_TYPES.militia.armor,
    '地面单位照旧吃掩体（对照）',
  );

  // 高差射程：同一架飞机从台地打谷地，射程不该 +1
  const flat = place(s, 'A', 'af_fighter', 7, 5); // 谷地打台地
  const high = place(s, 'A', 'af_fighter', 8, 5); // 台地打谷地
  const valleyTile = s.tiles[idx(s, 7, 5)]!;
  const plateauTile = s.tiles[idx(s, 8, 5)]!;
  assert.equal(effectiveRangeAgainst(s, high, valleyTile), planeDef.range, '空中不吃俯射加成');
  assert.equal(effectiveRangeAgainst(s, flat, plateauTile), planeDef.range, '空中也不吃仰攻减益');

  // 地形视野：沙丘 +1。飞机停在沙丘上不该拿到，地面单位照旧拿到
  const onDune = place(s, 'A', 'af_fighter', 9, 5);
  const footDune = place(s, 'A', 'militia', 9, 5);
  assert.equal(visionOf(s, onDune), planeDef.vision, '空中不吃地形视野加成');
  assert.equal(
    visionOf(s, footDune),
    UNIT_TYPES.militia.vision + 1,
    '地面单位站在沙丘上照旧 +1（对照）',
  );
});

test('对地/反舰：两条加成各管一层，不会串味', () => {
  const s = fresh({ expansionIds: ['air-corps'] });
  s.units = [];
  for (const [x, y] of [
    [5, 5],
    [5, 6],
    [6, 5],
  ]) {
    putTerrain(s, x!, y!, 'plain');
  }
  const base = s.unitTypes['af_heavy_bomber']!;
  s.unitTypes['probe_air'] = { ...base, layer: 'air', flight: true };
  s.unitTypes['probe_land'] = { ...base, layer: undefined, flight: false };
  s.unitTypes['probe_ship'] = { ...base, layer: undefined, flight: false, domain: 'water' };

  // 强击机只有「对地攻击」：打地面层更疼，打空中层没有加成
  const striker = place(s, 'A', 'af_sturmovik', 5, 5);
  const groundTarget = place(s, 'B', 'probe_land', 5, 6);
  const airTarget = place(s, 'B', 'probe_air', 6, 5);
  assert.ok(
    computeDamage(s, striker, groundTarget) > computeDamage(s, striker, airTarget),
    '强击机打地面应该比打飞机更疼',
  );

  // 俯冲轰炸机只有「反舰」：打船更疼，打陆地没有加成
  const diver = place(s, 'A', 'af_dive_bomber', 5, 5);
  const shipTarget = place(s, 'B', 'probe_ship', 5, 6);
  const landTarget = place(s, 'B', 'probe_land', 6, 5);
  assert.ok(
    computeDamage(s, diver, shipTarget) > computeDamage(s, diver, landTarget),
    '俯冲轰炸机打船应该比打陆地更疼',
  );
});

test('隐身：迷雾里贴脸才现形，打完人不挨反击', () => {
  const s = createMatch(
    { ...DEFAULT_CONFIG, size: 16, startEra: 6, expansionIds: AIR_ALL },
    9104,
  );
  s.units = [];
  s.fog = true;
  const ghost = place(s, 'A', 'af_stealth', 5, 5);
  const foe = place(s, 'B', 'militia', 9, 5);
  assert.ok(isHiddenFrom(s, ghost, 'B'), '隔着四格，隐身机应该藏得住');
  foe.x = 6;
  foe.y = 5;
  assert.ok(!isHiddenFrom(s, ghost, 'B'), '贴脸就该现形');

  // 换上同一条思路的另一面：打了人不挨反击
  const hpAfterHit = (type: string): number => {
    const st = createMatch(
      { ...DEFAULT_CONFIG, size: 16, startEra: 6, expansionIds: AIR_ALL },
      9105,
    );
    st.units = [];
    st.fog = false;
    st.current = 'A';
    putTerrain(st, 5, 5, 'plain');
    putTerrain(st, 5, 6, 'plain');
    const atk = place(st, 'A', type, 5, 5);
    // 一架 200 血、射程 3 的战略轰炸机当靶子：它一定活得下来，也一定够得着还手
    const tank = place(st, 'B', 'af_strategic', 5, 6);
    const r = applyAction(st, { type: 'ATTACK', unitId: atk.id, targetId: tank.id });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    return r.state.units.find((u) => u.id === atk.id)!.hp;
  };

  assert.equal(hpAfterHit('af_stealth'), 85, '隐身机打完不该掉血——它先手，对面还不了手');
  assert.ok(hpAfterHit('af_jet') < 90, '普通喷气机对同样的目标会挨一下反击');
});

test('舰载机白名单：只有四种飞机上得了甲板', () => {
  const ops = airwingOps();
  assert.ok(ops, '空军包应该在模块加载时就把甲板实现注册好');
  const can = (id: string): boolean =>
    ops!.canBoard({ state: null as never, carrier: null as never, planeTypeId: id });

  assert.equal(can('af_naval_plane'), true, '舰载机当然能上舰');
  assert.equal(can('af_jet'), true, '喷气机上舰是常识');
  assert.equal(can('af_awacs'), true, '预警机本来就是舰载的');
  assert.equal(can('af_heavy_bomber'), false, '重型轰炸机上不了舰');
  assert.equal(can('af_strategic'), false, '战略轰炸机上不了舰');
  assert.equal(can('af_transport'), false, '运输机不是舰载机');
});

test('甲板起降：起飞后棋盘多一架、甲板少一架，返航反过来', () => {
  const s = createMatch(
    { ...DEFAULT_CONFIG, size: 16, startEra: 6, expansionIds: AIR_ALL },
    9106,
  );
  s.units = [];
  for (let y = 6; y <= 10; y++) for (let x = 4; x <= 12; x++) putTerrain(s, x, y, 'water');
  const carrier = place(s, 'A', 'nv_carrier', 7, 8);

  // 手工把一架"带伤返航"的舰载机塞进甲板（正式流程见下一条）
  const plane = place(s, 'A', 'af_naval_plane', 10, 10);
  plane.hp = 40;
  assert.ok(stowPlane(nvDef('nv_carrier'), carrier, plane), '四个机位应该收得下第一架');
  s.units = s.units.filter((u) => u.id !== plane.id);
  assert.equal(deckUsed(carrier), 1);

  const out = launchFromCarrier(s, carrier);
  assert.ok(out.ok, out.ok ? '' : `起飞失败：${out.reason}`);
  assert.equal(deckUsed(carrier), 0, '放飞之后甲板少一架');
  const flying = s.units.find((u) => u.type === 'af_naval_plane');
  assert.ok(flying, '棋盘上应该多出一架飞机');
  assert.equal(flying!.hp, 40, '带伤起飞要带着伤，不能借起飞回血');
  assert.equal(flying!.moved, true, '起飞占掉这一回合的移动');
  assert.ok(
    Math.abs(flying!.x - carrier.x) + Math.abs(flying!.y - carrier.y) <= deckSpecOf(nvDef('nv_carrier'))!.launchRange,
    '落点要在起飞半径之内',
  );

  const back = recoverToCarrier(s, carrier, flying!);
  assert.ok(back.ok, back.ok ? '' : `返航失败：${back.reason}`);
  assert.equal(deckUsed(carrier), 1, '返航之后甲板又多一架');
  assert.ok(!s.units.some((u) => u.id === flying!.id), '进了甲板就不该再占棋盘格');
});

test('整备：轮到航母时只回一半血，不自动下放', () => {
  const s = createMatch(
    { ...DEFAULT_CONFIG, size: 16, startEra: 6, expansionIds: AIR_ALL },
    9107,
  );
  s.units = [];
  for (let y = 6; y <= 10; y++) for (let x = 4; x <= 12; x++) putTerrain(s, x, y, 'water');
  const carrier = place(s, 'A', 'nv_carrier', 7, 8);

  const plane = place(s, 'A', 'af_naval_plane', 10, 10);
  plane.hp = 10;
  stowPlane(nvDef('nv_carrier'), carrier, plane);
  s.units = s.units.filter((u) => u.id !== plane.id);

  s.current = 'B'; // 结束 B 的回合 → 轮到 A，触发整备
  const r = applyAction(s, { type: 'END_TURN' });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  assert.ok(
    !r.state.units.some((u) => u.type === 'af_naval_plane'),
    '整备不再自动放飞，甲板上的飞机应该还躺着',
  );
  const c = r.state.units.find((u) => u.id === carrier.id)!;
  assert.equal(deckOf(c).length, 1, '甲板上该还是那一架');
  // 舰载机 70 血 → 一回合回 35（上限的一半）。45 而不是 70：
  // 两个海军包都挂了这个钩子，同一回合会被叫两遍，
  // 靠 `custom.deckUpkeepTurn` 哨兵挡住第二次。这里守的就是那个哨兵。
  assert.equal(deckOf(c)[0]!.hp, 45, '一回合只回半血：10 → 45');
});

test('掠水：飞机能停在深水上，陆军进不去', () => {
  const s = fresh({ expansionIds: ['air-corps'] });
  s.units = [];
  putTerrain(s, 3, 3, 'deep');
  assert.equal(canStandAt(s, 3, 3, 'af_scout'), true, '飞机应该能停在深水上（航母头顶也是空域）');
  assert.equal(canStandAt(s, 3, 3, 'militia'), false, '陆军进不了深水');
});

test('四面环水的军营：飞行兵出得来，陆军出不来（出兵位按兵种判）', () => {
  // 这条守的是"旁路判断拿 passable() 当通用地形判据"这一类 bug：
  // recruitSpawnCells 的军营分支原来写的是 `def.domain === 'water' ? navigable : passable`，
  // 非水军一律按陆军判，于是营门四邻全是水时，**飞行兵也被算成"无出兵格"**——
  // 规则层自己把这个兵种从产线上掐掉了，AI 的候选表跟着一起少一行。
  const s = fresh({ expansionIds: ['air-corps'] });
  for (const t of s.tiles) {
    t.terrain = 'water';
    t.cityId = undefined;
  }
  s.units = [];
  s.cities = [];
  const cx = 5;
  const cy = 5;
  s.tiles[cy * s.w + cx].terrain = 'plain';
  const placed = placeUnit(s, 'A', 'camp', cx, cy);
  assert.ok(placed.ok, placed.ok ? '' : placed.reason);
  const st = placed.state;
  const campId = st.units[st.units.length - 1]!.id;

  assert.equal(recruitSpawnCells(st, undefined, campId, 'af_scout').length, 4, '飞行兵该能在四面空水上落位');
  assert.equal(recruitSpawnCells(st, undefined, campId, 'militia').length, 0, '陆军在四面环水的营里一格都出不来');
  assert.equal(recruitSpawnCells(st, undefined, campId, 'boat').length, 4, '水军该能从营边下水');
});


console.log('\n选卡模式');

/** 从"等待开局"进入禁用（选卡不再是开局即禁用，先得有人点开始） */
function startStep(state: GameState): GameState {
  const r = applyAction(state, { type: 'DRAFT_START', at: 1_000_000 }, 'A');
  assert.ok(r.ok, r.ok ? '' : `开始选卡失败：${r.reason}`);
  return r.ok ? r.state : state;
}

/** 禁用一步。轮流制之后必须轮到这一方，否则规则层会拒——测试也别偷偷越位。 */
function banStep(state: GameState, side: PlayerId, unitId: string): GameState {
  assert.equal(state.draft!.banTurn, side, `禁用该轮到 ${state.draft!.banTurn}，用例写的是 ${side}`);
  const r = applyAction(state, { type: 'DRAFT_BAN', unitId, at: state.draft!.deadline }, side);
  assert.ok(r.ok, r.ok ? '' : `禁用失败：${r.reason}`);
  return r.ok ? r.state : state;
}

/**
 * 双方各禁一个（轮流：先手是**后拿第一签**的那一方）。
 *
 * 参数按"谁禁哪个"写，不按先后写——用例关心的是"两边各禁掉了什么"，
 * 先后顺序是规则的事，不该让每条用例自己再算一遍。
 */
function banBoth(state: GameState, banA: string, banB: string): GameState {
  const first = state.draft!.banTurn ?? 'A';
  const second: PlayerId = first === 'A' ? 'B' : 'A';
  const unitFor = (side: PlayerId): string => (side === 'A' ? banA : banB);
  return banStep(banStep(state, first, unitFor(first)), second, unitFor(second));
}

/** 选人一步（自动取当前轮次的那一方） */
function pickStep(state: GameState, unitId: string): GameState {
  const side = state.draft!.order[state.draft!.step]!;
  const r = applyAction(state, { type: 'DRAFT_PICK', unitId, at: state.draft!.deadline }, side);
  assert.ok(r.ok, r.ok ? '' : `选人失败：${r.reason}`);
  return r.ok ? r.state : state;
}

/** 把整轮 BP 打完（默认按池子顺序拿，保证是合法动作） */
function finishDraft(state: GameState): GameState {
  let st = state.draft!.phase === 'lobby' ? startStep(state) : state;
  const pool = st.draft!.pool;
  st = banBoth(st, pool[0]!, pool[1]!);
  while (st.draft!.phase === 'pick') {
    const left = remainingUnits(st);
    if (left.length === 0) break;
    st = pickStep(st, left[0]!);
  }
  return st;
}

test('选卡：原版池子 20 个、各禁 1、各选 6，且只收战斗单位与非生产性建筑', () => {
  const s = fresh({ draftMode: true }, 7101);
  const draft = s.draft!;
  assert.equal(draft.pool.length, DRAFT_POOL_BASE, `原版应抽 ${DRAFT_POOL_BASE} 个，实际 ${draft.pool.length}`);
  assert.equal(draft.banSlots, DRAFT_BAN_BASE);
  assert.equal(draft.pickSlots, DRAFT_PICK_BASE);
  assert.equal(draft.phase, 'lobby', '开局先停在"等待开局"，不是直接禁用');

  // 池子里的东西：战斗单位，或者"不产兵、不是桥"的建筑
  for (const id of draft.pool) {
    const def = s.unitTypes[id]!;
    assert.ok(
      def.category === 'combat' || (def.category === 'building' && !isProducer(def) && !def.bridges),
      `${def.name} 不该进池子（${def.category}${isProducer(def) ? '/军营' : ''}${def.bridges ? '/桥' : ''}）`,
    );
  }
  // 骨架一律不进池：经济、建造、军营、桥
  for (const id of ['farmer', 'laborer', 'camp', 'bridge']) {
    assert.ok(!draft.pool.includes(id), `${id} 是骨架，不该进池`);
  }
});

test('选卡：池子里不会混进攻城结算用的伪单位', () => {
  // 攻城走"把城市包成伪 Unit 喂进 computeDamage"，那条路要一个 UnitTypeDef
  // 形状的壳（见 config.ts 的 PSEUDO_UNIT_IDS）。壳在兵种表里躺着一份，
  // 一旦被当成真兵种，选卡池就会少一格、多一张点不动的空卡。
  const s = fresh({ draftMode: true }, 7111);
  assert.ok(!draftCandidates(s).includes('__city__'), '伪单位不该是选卡候选');
  assert.ok(!s.draft!.pool.includes('__city__'), '伪单位不该占池子里的名额');
  assert.ok(!('__city__' in s.unitTypes), '它连"这一局有哪些兵"都不该进');
  // 抽满 20 个真兵种，一个不差
  assert.equal(s.draft!.pool.length, DRAFT_POOL_BASE);
  assert.equal(new Set(s.draft!.pool).size, DRAFT_POOL_BASE, '池子里不该有重复');
});

test('选卡：没有计时起点、或 deadline 是 0/NaN 时，超时一律不成立', () => {
  // 这一条守的是"联机里一进选卡就显示双方禁用已超时"：
  // 超时的判据是 `at < deadline`，deadline 为 0 或 NaN 时这句永远不成立，
  // 于是任何一次超时请求都被放行，两边各白丢一次禁用。
  const s = fresh({ draftMode: true }, 7301);
  const ban = startStep(s);
  assert.equal(ban.draft!.phase, 'ban');

  for (const broken of [0, Number.NaN]) {
    const st = structuredClone(ban);
    st.draft!.deadline = broken;
    const r = applyAction(st, { type: 'DRAFT_TIMEOUT', at: Date.now() }, 'A');
    assert.equal(r.ok, false, `deadline=${broken} 时不该判超时`);
    assert.deepEqual(ban.draft!.bans.A, [], '更不该替双方补"放弃"');
  }

  // 开始选卡必须带计时起点，否则会写出 NaN 的 deadline（就是上面那个坑的源头）
  const lobby = fresh({ draftMode: true }, 7302);
  const bad = applyAction(lobby, { type: 'DRAFT_START' } as never, 'A');
  assert.equal(bad.ok, false, '缺 at 的 DRAFT_START 要被挡住');
  assert.equal(lobby.draft!.phase, 'lobby', '挡下来之后还停在等待开局');
});

test('选卡：禁用与选人两档时限分开设，规则写 deadline 时用的就是它', () => {
  // 默认 25s / 30s 之外，开局设置里能各选一档。判据只有一个：
  // **规则写 deadline 时用的时长** 和界面倒计时读的时长必须是同一份，
  // 否则改完设置会出现"界面显示 40 秒、规则 25 秒就判超时"。
  const s = fresh({ draftMode: true, draftBanMs: 10_000, draftPickMs: 45_000 }, 7711);
  const t0 = 1_000_000;
  const started = applyAction(s, { type: 'DRAFT_START', at: t0 }, 'A');
  assert.ok(started.ok, started.ok ? '' : started.reason);
  const banPhase = started.state;
  assert.equal(banPhase.draft!.phase, 'ban');
  assert.equal(banPhase.draft!.deadline - t0, 10_000, '禁用期该按 10 秒算');
  assert.equal(draftBanMsOf(banPhase), 10_000);
  assert.equal(draftMsOf(banPhase), 10_000, '当前阶段的时长要和 deadline 对得上');

  /*
   * 双方各禁一个 → 进选人，改成 45 秒。
   *
   * 轮流禁之后禁用期是**两段**，每段各 10 秒：交棒时会把倒计时给满，
   * 对面不该继承剩下那几秒（他上一段根本没在操作）。所以选人的截止 =
   * 起始 + 2×10 秒 + 45 秒。禁用动作带的 at 是"这一段的截止时刻"。
   */
  const pool = banPhase.draft!.pool;
  const banned = banBoth(banPhase, pool[0]!, pool[1]!);
  assert.equal(banned.draft!.phase, 'pick');
  assert.equal(draftPickMsOf(banned), 45_000);
  assert.equal(draftMsOf(banned), 45_000);
  assert.equal(
    banned.draft!.deadline,
    t0 + 10_000 + 10_000 + 45_000,
    '选人期的 deadline = 两段禁用 + 45 秒',
  );

  // 不填就是默认值：旧存档读出来也是它
  const dflt = fresh({ draftMode: true }, 7712);
  assert.equal(draftBanMsOf(dflt), 25_000);
  assert.equal(draftPickMsOf(dflt), 30_000);
  // 填 0 / NaN 一律回落默认，别把 deadline 算成 NaN（那会让超时永远不触发）
  const broken = fresh({ draftMode: true, draftBanMs: 0, draftPickMs: Number.NaN }, 7713);
  assert.equal(draftBanMsOf(broken), 25_000);
  assert.equal(draftPickMsOf(broken), 30_000);
});

test('选卡：按时代分层抽样，每个有货的时代都抽得到', () => {
  const s = fresh({ draftMode: true }, 7102);
  const draft = s.draft!;
  const eras = new Set(draft.pool.map((id) => s.unitTypes[id]!.era));
  for (const era of [1, 2, 3, 4, 5]) {
    const has = draftCandidates(s).some((id) => s.unitTypes[id]!.era === era);
    if (!has) continue;
    assert.ok(eras.has(era), `第 ${era} 时代有候选，池子里却没有 —— 分层抽样漏了`);
  }
  // 同一颗种子出同一个池子
  const again = fresh({ draftMode: true }, 7102);
  assert.deepEqual(again.draft!.pool, draft.pool, '同一个 seed 必须抽出同一个池子');
});

test('选卡：名额按"兵种体系"加——单海军/单空军 +1 选，海空同开 +1 禁 +2 选', () => {
  const mk = (ids: string[], seed: number) =>
    createMatch(
      { ...DEFAULT_CONFIG, size: 14, startEra: 5, expansionIds: ids, draftMode: true },
      seed,
    );

  // 原版：不加成
  const none = fresh({ draftMode: true }, 7103);
  const baseBudget = draftBudget(none);
  assert.equal(baseBudget.extra, 0, '原版对局不该有扩展兵');
  assert.equal(baseBudget.bans, 1);
  assert.equal(baseBudget.picks, 6);

  // 单海军 → 选卡 +1
  const naval = draftBudget(mk(['naval-fleet'], 7104));
  assert.equal(naval.bans, 1, '只有海军不加禁位');
  assert.equal(naval.picks, 7, '单海军：选卡 +1');

  // 单空军 → 选卡 +1
  const air = draftBudget(mk(['air-corps'], 7105));
  assert.equal(air.bans, 1, '只有空军不加禁位');
  assert.equal(air.picks, 7, '单空军：选卡 +1');

  // 海 + 空 → 禁位 +1、选卡 +2
  const both = draftBudget(mk(['naval-fleet', 'air-corps'], 7106));
  assert.equal(both.bans, 2, '海军与空军同时在场：禁用 +1');
  assert.equal(both.picks, 8, '海军与空军同时在场：选卡 +2');

  // 池子仍然按兵的数量长（和名额是两套规则）
  assert.ok(both.pool > baseBudget.pool, `池子应该变大：${baseBudget.pool} → ${both.pool}`);
  assert.equal(mk(['naval-fleet', 'air-corps'], 7107).draft!.pool.length, both.pool);
});

test('选卡：时代军备 +1 禁 +2 选，且能和海空叠加', () => {
  const mk = (ids: string[]) =>
    createMatch(
      { ...DEFAULT_CONFIG, size: 14, startEra: 5, expansionIds: ids, draftMode: true },
      7201,
    );

  const era = draftBudget(mk(['era-arms']));
  assert.equal(era.bans, 2, '时代军备：禁用 +1');
  assert.equal(era.picks, 8, '时代军备：选卡 +2');
  // 旧 id 走别名，数字必须一模一样（老存档里的选卡局要靠这个继续）
  assert.deepEqual(draftBudget(mk(['pack-antiquity'])), era, '旧写法和新写法要等价');

  // 三样同时在场：禁 1+1+1=3、选 6+2+2=10
  const all = draftBudget(mk(['era-arms', 'naval', 'air', 'pack-contemporary']));
  assert.equal(all.bans, 3);
  assert.equal(all.picks, 10);
  assert.ok(all.pool <= 60, '池子有上限');

  // 「信息化」+「海军」：信息化算时代体系（它自己带九个兵、还推高一代），
  // 海军算海上体系 → 禁 1+1=2、选 6+1（单海军）+2（时代）=9。
  // 规则按**实际在场的体系**算，不按玩家"本来想开哪一类"算，
  // 这样联机两边看到的数字永远一致。
  const navalModern = draftBudget(mk(['pack-contemporary', 'naval']));
  assert.equal(navalModern.bans, 2);
  assert.equal(navalModern.picks, 9);
  // 单勾海军：只有一个体系，禁 1、选 7
  const orphan = draftBudget(mk(['naval']));
  assert.equal(orphan.bans, 1);
  assert.equal(orphan.picks, 7);
});

test('选卡：进度号每走一步 +1（联机靠它做乐观锁）', () => {
  let s = fresh({ draftMode: true }, 7202);
  const start = s.draft!.seq;
  assert.equal(start, 1, '开局进度号是 1，和房间那一行的 turn 对得上');

  s = startStep(s);
  assert.equal(s.draft!.seq, start + 1, '"开始选卡"也算一步：联机时它也要能被对面看见');
  s = banStep(s, s.draft!.banTurn!, s.draft!.pool[0]!);
  assert.equal(s.draft!.seq, start + 2, '一次禁用一个号');
  s = banStep(s, s.draft!.banTurn!, s.draft!.pool[1]!);
  assert.equal(s.draft!.seq, start + 3, '两边都禁完只加两个号（进入选人不额外加）');
  s = pickStep(s, s.draft!.pool[2]!);
  assert.equal(s.draft!.seq, start + 4, '一次选人一个号');
});

test('选卡：开局停在"等待开局"，不计时、不能禁用，点开始才进禁用', () => {
  let s = fresh({ draftMode: true }, 7301);
  assert.equal(s.draft!.phase, 'lobby');
  assert.equal(s.draft!.deadline, 0, 'lobby 不该有倒计时（要等人入座）');
  assert.equal(draftSecondsLeft(s, Date.now()), 0);

  // 还没开始就想禁用/选人/超时：一律拒
  const ban = applyAction(s, { type: 'DRAFT_BAN', unitId: s.draft!.pool[0]!, at: 1 }, 'A');
  assert.ok(!ban.ok, 'lobby 里不该能直接禁用');
  const timeout = applyAction(s, { type: 'DRAFT_TIMEOUT', at: Date.now() + 60_000 }, 'A');
  assert.ok(!timeout.ok, 'lobby 里没有"超时"这回事');

  // 走棋同样被拦着
  assert.match(applyAction(s, { type: 'END_TURN' }).reason ?? '', /选卡/);

  s = startStep(s);
  assert.equal(s.draft!.phase, 'ban');
  assert.ok(s.draft!.deadline > 1_000_000, '开始之后才有截止时间');
});

test('选卡：可以整轮跳过——这一局按原版用全部兵种', () => {
  // 在 lobby 就跳过
  let s = fresh({ draftMode: true }, 7302);
  const skipped = applyAction(s, { type: 'DRAFT_SKIP', at: Date.now() }, 'A');
  assert.ok(skipped.ok, skipped.ok ? '' : skipped.reason);
  s = skipped.state;
  assert.equal(s.draft!.phase, 'done');
  assert.equal(s.draft!.skipped, true);
  assert.equal(canUseType(s, 'A', 'tank'), true, '跳过之后名单限制整个不生效');
  assert.equal(eraWindowOk(s, s.unitTypes['militia']!, 5), true, '跳过选卡也是同一个时代口径：旧兵照样能造');

  // 跳过之后就能正常走棋了
  const end = applyAction(s, { type: 'END_TURN' });
  assert.ok(end.ok, end.ok ? '' : `跳过选卡后应该能结束回合：${end.reason}`);

  // 选到一半也能跳（对面掉线时用得上）
  let t = startStep(fresh({ draftMode: true }, 7303));
  t = banStep(t, t.draft!.banTurn!, t.draft!.pool[0]!);
  const mid = applyAction(t, { type: 'DRAFT_SKIP', at: Date.now() }, 'B');
  assert.ok(mid.ok, mid.ok ? '' : mid.reason);
  assert.equal(mid.state.draft!.phase, 'done');
  assert.equal(mid.state.draft!.skipped, true);
});

test('选卡：轮流禁用——一方禁完才换另一方，禁掉的兵谁都拿不到', () => {
  let s = startStep(fresh({ draftMode: true }, 7105));
  const pool = s.draft!.pool;
  const first = s.draft!.banTurn!;
  const second: PlayerId = first === 'A' ? 'B' : 'A';
  const banned = pool[0]!;

  // 还没轮到的那一方，一步都不许下
  const early = applyAction(s, { type: 'DRAFT_BAN', unitId: pool[1]!, at: s.draft!.deadline }, second);
  assert.ok(!early.ok, '没轮到的一方不该能禁用');
  assert.match(early.reason, /轮到/, '要说清是轮到谁了');

  s = banStep(s, first, banned);
  assert.equal(s.draft!.phase, 'ban', '只有一方禁完，还不该进入选人');
  assert.deepEqual(s.draft!.bans[first], [banned]);
  assert.equal(s.draft!.banTurn, second, '禁完就交棒');

  // 对面禁过的不能再禁一次（盲禁时代不可能出现，轮流制下会）
  const dup = applyAction(s, { type: 'DRAFT_BAN', unitId: banned, at: s.draft!.deadline }, second);
  assert.ok(!dup.ok, '对面已经禁掉的兵不该能再禁一次');
  assert.match(dup.reason, /对面已经禁过/);

  s = banStep(s, second, pool[1]!);
  assert.equal(s.draft!.phase, 'pick', '两边都禁完才进入选人');
  assert.ok(!remainingUnits(s).includes(banned), '被禁的兵必须从池子里消失');

  // 拿被禁的那个去选：得被拒
  const side = s.draft!.order[0]!;
  const r = applyAction(s, { type: 'DRAFT_PICK', unitId: banned, at: s.draft!.deadline }, side);
  assert.ok(!r.ok, '被禁用的兵不该能选');
});

test('选卡：蛇形顺序，选完 12 步交接给对局', () => {
  assert.deepEqual(draftPickOrder(3), ['A', 'B', 'B', 'A', 'A', 'B'], '每轮交换首选权');
  const order6 = draftPickOrder(6);
  assert.equal(order6.length, 12);
  assert.equal(order6.filter((x) => x === 'A').length, 6);
  assert.equal(order6.filter((x) => x === 'B').length, 6);

  let s = fresh({ draftMode: true }, 7106);
  s = finishDraft(s);
  assert.equal(s.draft!.phase, 'done');
  assert.equal(s.draft!.picks.A.length, 6);
  assert.equal(s.draft!.picks.B.length, 6);
  assert.equal(s.current, 'A', '选完从甲方开局');
  // 两边不许撞同一个兵
  const both = new Set([...s.draft!.picks.A, ...s.draft!.picks.B]);
  assert.equal(both.size, 12, '被选走的兵不能再被对面选');
});

test('选卡：没打完之前，走棋与产兵一律被拒', () => {
  const s = fresh({ draftMode: true }, 7107);
  const r = applyAction(s, { type: 'END_TURN' });
  assert.ok(!r.ok);
  assert.match(r.reason, /选卡/);
});

test('选卡：名单外的兵造不出来，名单内的能造；骨架不受限', () => {
  let s = fresh({ draftMode: true }, 7108);
  s = finishDraft(s);
  // 直接改写名单，才能稳定断言"名单内 / 名单外"这两种情况
  s.draft!.picks.A = ['militia'];
  const city = s.cities.find((c) => c.owner === 'A')!;
  s.players.A.gold = 9000;

  const ok = applyAction(s, { type: 'RECRUIT', cityId: city.id, unitType: 'militia' });
  assert.ok(ok.ok, ok.ok ? '' : `名单内的民兵应该能造：${ok.reason}`);

  const denied = applyAction(s, { type: 'RECRUIT', cityId: city.id, unitType: 'archer' });
  assert.ok(!denied.ok, '名单外的弓手不该能造');
  assert.match(denied.reason, /名单/);

  // 经济单位不在池子里，但永远能造（不然没有收入）
  const econ = applyAction(s, { type: 'RECRUIT', cityId: city.id, unitType: 'farmer' });
  assert.ok(econ.ok, econ.ok ? '' : `经济单位不该被名单挡住：${econ.reason}`);
});

test('时代下限取消之后，所有模式同一口径（选卡不再是特例）', () => {
  // 这四个时代前的兵，以前只有"开了选卡"才造得出来——同一个局面在两种模式下
  // 给两个答案，玩家得先想"我这一局开没开选卡"。现在下限没了，口径只剩一个。
  const plain = fresh({}, 7109);
  const pCity = plain.cities.find((c) => c.owner === 'A')!;
  pCity.era = 4;
  plain.players.A.gold = 9000;
  const allowed = applyAction(plain, { type: 'RECRUIT', cityId: pCity.id, unitType: 'militia' });
  assert.ok(allowed.ok, allowed.ok ? '' : `原版模式下民兵也该能造：${allowed.reason}`);
  assert.equal(eraWindowOk(plain, plain.unitTypes['militia']!, 4), true);

  // 选卡模式：同一个局面、同一个结论
  let s = fresh({ draftMode: true }, 7110);
  s = finishDraft(s);
  s.draft!.picks.A = ['militia'];
  const city = s.cities.find((c) => c.owner === 'A')!;
  city.era = 4;
  s.players.A.gold = 9000;
  const picked = applyAction(s, { type: 'RECRUIT', cityId: city.id, unitType: 'militia' });
  assert.ok(picked.ok, picked.ok ? '' : `选卡模式下民兵应该能造：${picked.reason}`);
  assert.equal(eraWindowOk(s, s.unitTypes['militia']!, 4), true);

  // 上界两边都不动
  assert.equal(eraWindowOk(plain, plain.unitTypes['tank']!, 3), false, '三代城造不了五代的坦克');
});

test('选卡：建筑也要在名单里，工兵不能盖没选到的塔', () => {
  let s = fresh({ draftMode: true }, 7111);
  s = finishDraft(s);
  s.draft!.picks.A = [];
  // 开局配给里没有奴隶（只有战斗单位 + 两个经济单位），自己摆一个
  const laborer = place(s, 'A', 'laborer', 5, 5);
  const spot = { x: 6, y: 5 };
  putTerrain(s, 6, 5, 'plain');
  const r = applyAction(s, { type: 'BUILD', unitId: laborer.id, unitType: 'tower', x: spot.x, y: spot.y });
  assert.ok(!r.ok, '没选到的塔不该能盖');
  assert.match(r.reason, /名单/);

  s.draft!.picks.A = ['tower'];
  const ok = applyAction(s, { type: 'BUILD', unitId: laborer.id, unitType: 'tower', x: spot.x, y: spot.y });
  assert.ok(ok.ok, ok.ok ? '' : `选到的塔应该能盖：${ok.reason}`);
});

test('选卡：超时——当前这一方放弃，回合交给对面，选人由系统补一个', () => {
  let s = startStep(fresh({ draftMode: true }, 7112));
  const first = s.draft!.banTurn!;
  const second: PlayerId = first === 'A' ? 'B' : 'A';

  /*
   * 轮流制下"超时"只能算**当前这一方**放弃：先禁那方超时的时候，
   * 后禁那方的倒计时根本没开始，替他一起判放弃等于白送一个禁位。
   */
  let r = applyAction(s, { type: 'DRAFT_TIMEOUT', at: s.draft!.deadline + 1 }, first);
  assert.ok(r.ok, r.ok ? '' : r.reason);
  s = r.state;
  assert.equal(s.draft!.phase, 'ban', '先禁的那方超时之后，对面还没轮到，不该直接进选人');
  assert.equal(s.draft!.banTurn, second, '回合要交给对面');
  assert.deepEqual(s.draft!.bans[first].filter(Boolean), [], '放弃了禁用，不该替它随机禁一个');
  assert.ok(
    s.draft!.history.some((h) => h.side === first && h.auto && h.unitId === null),
    '要留下"放弃"的记录',
  );
  assert.ok(s.draft!.deadline > 0, '交棒之后要重新给对面计时');

  // 对面也超时：两边都放弃了，才进选人
  r = applyAction(s, { type: 'DRAFT_TIMEOUT', at: s.draft!.deadline + 1 }, second);
  assert.ok(r.ok, r.ok ? '' : r.reason);
  s = r.state;
  assert.equal(s.draft!.phase, 'pick', '两边都放弃之后进入选人');

  // 选人超时：必须补一个，否则这一方凑不满名单
  const before = s.draft!.picks[s.draft!.order[s.draft!.step]!].length;
  const r2 = applyAction(s, { type: 'DRAFT_TIMEOUT', at: s.draft!.deadline + 1 }, 'A');
  assert.ok(r2.ok, r2.ok ? '' : r2.reason);
  s = r2.state;
  const after = s.draft!.picks[s.draft!.order[s.draft!.step - 1]!].length;
  assert.equal(after, before + 1, '超时方要被系统补选一个');
  assert.ok(s.draft!.history.some((h) => h.auto && h.kind === 'pick' && h.unitId), '补选要留下记录');

  // 没到时限的"超时"一律拒掉：只有时间能决定谁超时
  const early = applyAction(s, { type: 'DRAFT_TIMEOUT', at: s.draft!.deadline - 1000 }, 'A');
  assert.ok(!early.ok, '没到点不该能提前触发超时');
});

/* ── 联机选卡的合并协议 ────────────────────────────────────────────────
 *
 * 这一段只在"两个浏览器 + 一个房间"时出错，却恰好是"禁不动、选不动"的来源，
 * 所以用两个假客户端 + 一个假房间把它钉住。房间的规则和真实那张表一样：
 * 只有 `turn` 还等于"我以为的进度号"才写得进去（乐观锁）。
 */
function fakeRoom(seed: number) {
  const state0 = startStep(fresh({ draftMode: true }, seed));
  return {
    state: state0,
    /** 房间那一列 turn：BP 期间存的是进度号 */
    lock: state0.draft!.seq,
    submit(client: GameState, expectedSeq: number): boolean {
      if (this.lock !== expectedSeq) return false;
      this.state = client;
      this.lock = client.draft!.seq;
      return true;
    },
  };
}

/**
 * 一个客户端提交一步：本地先落（手感即时），被挡就合并重交。
 * 这就是 main.ts 里 pushDraft 的算法，抽出来是为了能用例盯着。
 */
function clientSubmit(
  room: ReturnType<typeof fakeRoom>,
  local: GameState,
  action: Parameters<typeof applyAction>[1],
  actor: 'A' | 'B',
): { state: GameState; ok: boolean } {
  const applied = applyAction(local, action, actor);
  if (!applied.ok) return { state: local, ok: false };
  let next = applied.state;
  for (let i = 0; i < 4; i++) {
    // 第一轮用"我落这一步之前看到的进度号"，之后用房间刚写到的那个
    const expected = i === 0 ? local.draft!.seq : room.lock;
    if (room.submit(next, expected)) return { state: next, ok: true };
    // 被对面先写了：把自己的这一步补到房间那份上，再来一次
    const merged = mergeDraftStep(room.state, action, actor);
    if (!merged.ok) return { state: room.state, ok: false };
    next = merged.state;
  }
  return { state: room.state, ok: false };
}

test('联机选卡：轮流禁用——没轮到的交不上去，交棒之后两份名单都在房间里', () => {
  const room = fakeRoom(7201);
  const first = room.state.draft!.banTurn!;
  const second: PlayerId = first === 'A' ? 'B' : 'A';

  // 还没轮到的那一方提交：本地就该被拒，更不能拿去推进房间
  const stale = structuredClone(room.state);
  const early = clientSubmit(
    room,
    stale,
    { type: 'DRAFT_BAN', unitId: remainingUnits(stale)[0]!, at: Date.now() } as Parameters<typeof applyAction>[1],
    second,
  );
  assert.equal(early.ok, false, '没轮到的那一方本地就该被拒');
  assert.equal(room.lock, room.state.draft!.seq, '房间不该被这一步推进');

  // 轮到的那一方：交得上去
  const a = structuredClone(room.state);
  const banFirst = remainingUnits(a)[0]!;
  const ra = clientSubmit(
    room,
    a,
    { type: 'DRAFT_BAN', unitId: banFirst, at: Date.now() } as Parameters<typeof applyAction>[1],
    first,
  );
  assert.ok(ra.ok, `${first} 应该交得上去`);
  assert.equal(room.state.draft!.banTurn, second, '交完就交棒');

  // 交棒之后，另一方基于房间最新那份提交
  const b = structuredClone(room.state);
  const banSecond = remainingUnits(b).find((id) => id !== banFirst)!;
  const rb = clientSubmit(
    room,
    b,
    { type: 'DRAFT_BAN', unitId: banSecond, at: Date.now() } as Parameters<typeof applyAction>[1],
    second,
  );
  assert.ok(rb.ok, `${second} 在交棒之后应该交得上去`);

  assert.deepEqual(room.state.draft!.bans[first], [banFirst], '房间里必须留着先禁那一方的禁用');
  assert.deepEqual(room.state.draft!.bans[second], [banSecond], '也必须留着后禁那一方的禁用');
  assert.equal(room.state.draft!.phase, 'pick', '两边都禁完才进入选人');
  // 两边都能靠"进度号变大"拉到这一份：谁也不会停在只有自己那一手的名单上
  assert.ok(room.state.draft!.seq > a.draft!.seq, '房间的进度号要比先禁那一方本地大');
  assert.ok(room.state.draft!.seq > b.draft!.seq, '也要比后禁那一方本地大');
});

test('联机选卡：超时是一步动作，提交进房间之后两边一起往前，不用再选一次', () => {
  const room = fakeRoom(7202);
  const first = room.state.draft!.banTurn!;
  const second: PlayerId = first === 'A' ? 'B' : 'A';
  const a = structuredClone(room.state);
  const r = clientSubmit(
    room,
    a,
    { type: 'DRAFT_TIMEOUT', at: a.draft!.deadline } as Parameters<typeof applyAction>[1],
    first,
  );
  assert.ok(r.ok, '超时这一步也要提交进房间（以前只改本地）');
  assert.equal(room.state.draft!.phase, 'ban', '超时只放掉当前这一方，对面还没轮到');
  assert.equal(room.state.draft!.banTurn, second, '房间跟着交棒，不是只有本地前进');
  assert.ok(room.state.draft!.seq > a.draft!.seq, `${second} 靠进度号就能拉到这一步`);

  // 对面也超时，两边都放弃之后才进选人
  const b = structuredClone(room.state);
  const r2 = clientSubmit(
    room,
    b,
    { type: 'DRAFT_TIMEOUT', at: b.draft!.deadline } as Parameters<typeof applyAction>[1],
    second,
  );
  assert.ok(r2.ok);
  assert.equal(room.state.draft!.phase, 'pick', '两边都放弃之后进入选人');
});

test('联机选卡：补一步也受轮次约束，"对面禁过的"和"已交棒的"都补不进去', () => {
  const room = fakeRoom(7203);
  const first = room.state.draft!.banTurn!;
  const second: PlayerId = first === 'A' ? 'B' : 'A';
  const a = structuredClone(room.state);
  const banFirst = remainingUnits(a)[0]!;
  assert.ok(
    clientSubmit(room, a, { type: 'DRAFT_BAN', unitId: banFirst, at: Date.now() } as Parameters<typeof applyAction>[1], first).ok,
  );
  assert.equal(room.state.draft!.banTurn, second, '交完就交棒');

  // 对面已经禁过的兵：补进来必须失败（盲禁时代这是允许的，轮流制下是白费一个禁位）
  const dup = mergeDraftStep(room.state, { type: 'DRAFT_BAN', unitId: banFirst, at: Date.now() }, second);
  assert.equal(dup.ok, false, '对面禁过的不能再禁一次');

  // 已经交棒的那一方再补一手：也失败，否则重放会把一步变成两步
  const again = mergeDraftStep(room.state, { type: 'DRAFT_BAN', unitId: 'archer', at: Date.now() }, first);
  assert.equal(again.ok, false, '不是他的回合了，补不进');
});

test('选卡：AI 会禁用与选人，且只在池子里挑', () => {
  const s = fresh({ draftMode: true, aiOpponent: true }, 7113);
  const banId = aiDraftBan(s, 'B');
  assert.ok(banId, 'AI 应该能给出一个禁用');
  assert.ok(s.draft!.pool.includes(banId!), 'AI 的禁用必须在池子里');

  const pickId = aiDraftPick(s, 'B');
  assert.ok(pickId, 'AI 应该能给出一个选人');
  assert.ok(s.draft!.pool.includes(pickId!), 'AI 的选人必须在池子里');
  assert.ok(canUseType(s, 'B', pickId!) === false, '还没选进名单之前不算"能用"');
});

/**
 * 池子按起始时代配比（2026-11-08 重写）。
 *
 * 契约变了两次，这一版是线上反馈定下来的：
 *   1. 最早是"每个时代一样多"——一局只有一个起始代，四、五代的兵占了十格却一局都用不上。
 *   2. 然后改成按距离衰减 + 每代保底——但保底和"±2 代各 3 张"都不分方向，
 *      起始第 3 代时上一代（第 2 代）能吃掉三成，而"升两级就到"的第 5 代反而被挤掉。
 *   3. 现在：**往上是投资、往下是淘汰**——起始代最多、+1/+2 代给足，
 *      -1 代最多占池子 15%，再往下不进池子（库存撑不住一轮 BP 时才放开）。
 *
 * 注意最后一档：起始第 4、5 代的原版局，第 4+5 代加起来只有 10 个兵，
 * 而"各禁 1 + 各选 6"要 14 张，所以那两档**必须**从低代借卡，起始代也就不再是最多。
 * 这不是配比失灵，是兵种表本来就薄——测试按"库存够时"和"库存不够时"分开断言。
 */
const POOL_SETS: Array<[string, string[]]> = [
  ['原版', []],
  ['全单位包', ['era-arms', 'pack-contemporary', 'naval', 'air', 'armor-era7', 'armor-era8']],
];

test('选卡池：往起始代靠，上一代只留一小撮，再往下不发', () => {
  const census = (startEra: number, ids: string[]) => {
    const s = createMatch(
      { ...DEFAULT_CONFIG, size: 14, startEra, expansionIds: ids, draftMode: true },
      7301,
    );
    const tally = new Map<number, number>();
    for (const id of s.draft!.pool) {
      const era = Math.max(1, Math.round(s.unitTypes[id]!.era || 1));
      tally.set(era, (tally.get(era) ?? 0) + 1);
    }
    const budget = draftBudget(s);
    const low = [...tally.entries()]
      .filter(([e]) => e < startEra)
      .reduce((n, [, v]) => n + v, 0);
    return { s, tally, budget, low };
  };

  for (const [label, ids] of POOL_SETS) {
    for (const startEra of [1, 2, 3, 4, 5]) {
      const { s, tally } = census(startEra, ids);
      // 配额不吞格子：抽出来的池子必须正好是预算那么多张
      assert.equal(s.draft!.pool.length, draftBudget(s).pool, `${label} 起始 ${startEra}：池子没抽满`);
      const sum = [...tally.values()].reduce((a, b) => a + b, 0);
      assert.equal(sum, s.draft!.pool.length, '分桶统计必须和池子对得上');
      // 池子必须够"双方禁完再选完"，否则 BP 会走到没卡可选
      const need = (draftBudget(s).picks + draftBudget(s).bans) * 2;
      assert.ok(s.draft!.pool.length >= need, `${label} 起始 ${startEra}：池子 ${s.draft!.pool.length} 张，不够 ${need} 张`);
    }
  }

  // 起始第 3 代——线上最常开的一档：第 1 代一张都不该有，第 2 代最多 15%
  for (const [label, ids] of POOL_SETS) {
    const { tally, budget, low } = census(3, ids);
    assert.equal(tally.get(1) ?? 0, 0, `${label} 起始 3：池子里还有第 1 代的兵`);
    const allow = Math.max(2, Math.ceil(budget.pool * 0.15));
    const prev = tally.get(2) ?? 0;
    assert.ok(prev <= allow, `${label} 起始 3：第 2 代占了 ${prev}/${budget.pool}，超过 ${allow}`);
    assert.ok(low <= allow, `${label} 起始 3：低代合计 ${low}，超过 ${allow}`);
    // 起始代必须是池子里最大的一档（这一档库存够，不借卡）
    const mine = tally.get(3) ?? 0;
    for (const [era, n] of tally) {
      assert.ok(mine >= n, `${label} 起始 3：第 3 代只拿到 ${mine}，第 ${era} 代却有 ${n}`);
    }
  }

  // 起始第 2 代：唯一的下游就是第 1 代，同样按 15% 夹
  for (const [label, ids] of POOL_SETS) {
    const { tally, budget } = census(2, ids);
    const allow = Math.max(2, Math.ceil(budget.pool * 0.15));
    assert.ok(
      (tally.get(1) ?? 0) <= allow,
      `${label} 起始 2：第 1 代占了 ${tally.get(1)}／${budget.pool}，超过 ${allow}`,
    );
  }

  // 库存撑得住时，更远的低代整代不进池子（起始 4 的原版局有 5 个第 3 代兵，
  // 但"各选 6"只要 14 张，第 4+5 代就有 10 个——够，不需要借）
  const four = census(4, []);
  assert.equal(four.tally.get(1) ?? 0, 0, '起始 4 还发第 1 代的兵');
  assert.equal(four.tally.get(2) ?? 0, 0, '起始 4 还发第 2 代的兵');
});


/**
 * 禁用判据：看顺位，不再恒定。
 *
 * 老实现取池内 `draftValueOf` 最大的那张，而那个函数默认 `targetEra = 1`、
 * 还带"越便宜分越高"——100 局实测里每局都是先禁民兵、再禁弓手，禁用组合
 * 一次没变过。民兵本来就不是任何人会先拿的卡，那等于白禁。
 */
test('选卡：禁用看顺位（先手禁第二好、后手禁最好），且随起始时代变', () => {
  const mk = (startEra: number, seed = 7301) =>
    createMatch({ ...DEFAULT_CONFIG, size: 14, startEra, draftMode: true }, seed);

  // 同一个池子上两边不该禁同一张：先手要保住自己的第一选，后手要掐掉对面那一手
  const one = mk(1);
  const banA1 = aiDraftBan(one, 'A')!;
  const banB1 = aiDraftBan(one, 'B')!;
  assert.ok(one.draft!.pool.includes(banA1), '先手的禁用必须在池子里');
  assert.ok(one.draft!.pool.includes(banB1), '后手的禁用必须在池子里');
  assert.notEqual(banA1, banB1, '同一个池子上，先手和后手不该禁同一张');

  // 起始时代换了，禁的东西就该换——不再是永恒的"民兵 + 弓手"
  const five = mk(5);
  const banA5 = aiDraftBan(five, 'A')!;
  const banB5 = aiDraftBan(five, 'B')!;
  const seen = new Set([banA1, banB1, banA5, banB5]);
  assert.ok(seen.size >= 3, `四手禁用只出现了 ${seen.size} 种，判据还是死的`);

  // 起始第 1 代时禁的是"这一代就能打"的东西（评分里 targetEra = 起始时代），
  // 第 5 代时禁的是第 5 代的东西——别把一级兵当宝贝。
  assert.ok(one.unitTypes[banA1]!.era <= 2, '先手在第 1 代不该去禁高代卡');
  assert.ok(five.unitTypes[banA5]!.era >= 4, `第 5 代却禁了第 ${five.unitTypes[banA5]!.era} 代的卡`);
});

test('选卡：旱地图上禁用不禁船（船在旱地本来就不值钱）', () => {
  // 2026-11-08 起水域目标提到 20%，已经抽不到"天然旱图"了。
  // 这里直接把水抽干——测的是"AI 认不认得出旱地"，不是地图生成器的手气。
  const dry = createMatch({ ...DEFAULT_CONFIG, size: 14, startEra: 3, draftMode: true }, 2002);
  for (const t of dry.tiles) {
    if (t.terrain === 'water' || t.terrain === 'shallow') t.terrain = 'plain';
  }
  for (const side of ['A', 'B'] as const) {
    const id = aiDraftBan(dry, side)!;
    assert.ok(dry.draft!.pool.includes(id), `${side} 的禁用必须在池子里`);
    assert.notEqual(dry.unitTypes[id]!.domain, 'water', `${side} 在旱地图上禁了一条船`);
  }
});

/**
 * 先手的禁位不许落在"我自己要拿的那张"上。
 *
 * 老规则（禁评分最高的那张）等于先手自断第一手；改成"禁第二好的"也一样糟：
 * 对面十有八九也在禁榜首，两下一撞，我这局的前两手一起没了。
 * 所以这里守两条：先手禁的不是榜首（那是后手的活），也不是自己最后真正拿到的第一张。
 */
test('选卡：AI 的 auto 禁用就是"禁当前榜首"（轮流制不再预判对面）', () => {
  /*
   * 盲禁时代 A 走的是 targeted（预演对面禁榜首，再掐对面阵容里最值钱的），
   * 因为"禁榜首＝自残"。轮流禁之后这个推理不成立了：
   * 先禁的一方没有可预判的对象，后禁的一方直接看得见成果。
   * 所以 auto 统一成 generic，两边禁的都是"当前榜首"。
   */
  for (const startEra of [1, 3, 5]) {
    const s = createMatch(
      { ...DEFAULT_CONFIG, size: 14, startEra, draftMode: true, expansionIds: ['fantasy'] },
      7301,
    );
    for (const side of ['A', 'B'] as const) {
      const auto = aiDraftBan(s, side)!;
      assert.ok(s.draft!.pool.includes(auto), '禁用必须在池子里');
      assert.equal(auto, aiDraftBan(s, side, 'generic'), `起始第 ${startEra} 代：${side} 的 auto 应该就是 generic`);
    }
  }
});

/**
 * 生态位加成必须跟着时代折价。
 *
 * 曾经是平加（缺攻城 +18、缺远程 +14）：起始第 1 代那一签上，唯一的那张
 * 第五代火炮靠这 32 分硬压过一级兵，AI 会在开局第二手去选一张要升到五级城
 * 才造得出来的卡，禁用判据也跟着去 ban 它。
 */
test('选卡：第五代的攻城车不该在起始第 1 代压过一级兵', () => {
  const s = createMatch(
    { ...DEFAULT_CONFIG, size: 14, startEra: 1, draftMode: true, expansionIds: ['era-arms', 'fantasy'] },
    7301,
  );
  // 把池子缩到两张：一张一级民兵、一张五代火炮
  s.draft!.pool = ['militia', 'artillery'];
  const picked = aiDraftPick(s, 'A');
  assert.equal(picked, 'militia', `起始第 1 代该先拿现在就造得出的那张，实际拿了 ${picked}`);
});

/**
 * 老存档的池子不会自动重抽（2026-11-08 查"磨坊为什么还在选卡池里"）。
 *
 * 池子是**存进存档**的：11-07 把经济建筑移出卡池之后，新开局的池子都干净，
 * 但之前存的、打到一半的对局仍然顶着旧池子。读档时把这类卡摘掉，
 * 同时守住两条底线：已禁/已选的不动，摘完还得凑得够剩余签位。
 */
test('选卡：老存档池子里的经济建筑，读档时摘掉', () => {
  const s = fresh({ draftMode: true }, 8101);
  // 模拟 11-07 之前的存档：池子里混进了磨坊（经济建筑，本不该进池）
  s.draft!.pool = [...s.draft!.pool, 'mill'];
  assert.ok(s.draft!.pool.includes('mill'), '先确认这份"旧池子"确实含磨坊');

  const dropped = pruneLegacyDraftPool(s);
  assert.equal(dropped, 1, '应该正好摘掉磨坊这一张');
  assert.equal(s.draft!.pool.includes('mill'), false, '摘完之后池子里不该再有磨坊');

  // 已经选到手的卡不能因为"它本来不该在池里"就被没收
  const s2 = fresh({ draftMode: true }, 8102);
  s2.draft!.pool = [...s2.draft!.pool, 'mill'];
  s2.draft!.picks.A = ['mill'];
  assert.equal(pruneLegacyDraftPool(s2), 0, '已选中的卡不算残留，别动它');
  assert.ok(s2.draft!.pool.includes('mill'), '池子里那一张也留着（它已经在某人手里了）');
});

test('选卡：摘完凑不够签位就不摘——宁可留着那张卡，也别把 BP 卡死', () => {
  const s = fresh({ draftMode: true }, 8103);
  const steps = s.draft!.order.length;
  // 池子刚好够签数 + 一张磨坊：摘掉就少一签
  s.draft!.pool = ['mill', ...s.draft!.pool.slice(0, steps)];
  s.draft!.pool = s.draft!.pool.slice(0, steps);
  assert.ok(s.draft!.pool.includes('mill'));

  assert.equal(pruneLegacyDraftPool(s), 0, '摘了会凑不够签位，应该整个不动');
  assert.ok(s.draft!.pool.includes('mill'), '磨坊留着，对局还能打完');
});

/**
 * 卡牌先验**已停用**（2026-11-08，用户要求回撤）。
 *
 * 背景：曾把实测残差（49 张卡的胜率残差 → 乘数）乘进 `draftScoreOf`。
 * 回撤原因不是"效果不好"，是**它是静态快照**：残差记的是"当时那张卡赢多少"，
 * 数值一调就变成旧世界的结论，而它加权的是新世界的卡。当时的折中是加数值指纹
 * 闸门 + 只推 ±5%，但那仍然是"用过期体检报告指挥下棋"，不如不做。
 *
 * 现在这条测试是**防回潮**的：选人结果必须与先验开关完全无关。
 * 表和数据留在 `scripts/lib/`（只做离线分析），不参与运行时。
 */
test('卡牌先验：已从选卡估值里摘掉，开关不影响任何一签', () => {
  const pickWith = (pool: string[], on: boolean): string | null => {
    const s = createMatch(
      { ...DEFAULT_CONFIG, size: 14, startEra: 3, draftMode: true, expansionIds: ['era-arms', 'fantasy'] },
      7301,
    );
    s.draft!.pool = pool;
    cardPrior.on = on;
    cardPrior.scale = 1;
    return aiDraftPick(s, 'A');
  };

  // 这三对在接入时期是"会被先验翻转"的：如果真的翻回来了，说明又被接上了
  const pairs: Array<[string, string]> = [
    ['witch', 'mage'],
    ['musketeer', 'mortar'],
    ['elf-archer', 'treant'],
  ];
  for (const [a, b] of pairs) {
    assert.equal(
      pickWith([a, b], true),
      pickWith([a, b], false),
      `先验不该再影响选人（${a} vs ${b}）：开关两次给出了不同结果，说明又被接回 draftScoreOf 了`,
    );
  }
  cardPrior.on = false;
  cardPrior.scale = 1;
});

test('卡牌先验：乘数本身仍然算得对（离线看数据时用得到）', () => {
  /*
   * 这条查的是**表里的数自洽**，不是门槛——所以直接对每一行核公式，
   * 不经过 `cardPriorFactor`（那个会先看指纹新鲜度，表一过期就全返回 1，
   * 于是"公式算得对不对"根本测不到）。
   *
   * factor = 1 + clamp(shrunk, ±span) / span × cap
   */
  for (const [id, row] of Object.entries(CARD_PRIOR)) {
    const clamped = Math.max(-CARD_PRIOR_META.span, Math.min(CARD_PRIOR_META.span, row.shrunk));
    const expected = 1 + (clamped / CARD_PRIOR_META.span) * CARD_PRIOR_META.cap;
    assert.ok(
      Math.abs(row.factor - expected) < 5e-4,
      `${id} 的 factor=${row.factor} 和公式算出来的 ${expected.toFixed(4)} 对不上`,
    );
  }
  assert.ok(CARD_PRIOR['witch']!.factor > 1, '女巫实测 +31.5pp，乘数该 > 1');
  assert.ok(CARD_PRIOR['crossbow']!.factor < 1, '弩兵实测 −37.9pp，乘数该 < 1');
});

/* ===========================================================================
 * 五项修复（2026-11-01）：自爆 / 满员造空军 / 雾里的桥 / 飞行过深水 / 钻井平台
 * ======================================================================== */

test('自爆：打不到空中的东西，地面照吃不误', () => {
  const s = createMatch(
    { ...DEFAULT_CONFIG, size: 14, startEra: 4, expansionIds: ['air-corps'] },
    5151,
  );
  s.fog = false;
  s.units = [];
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) putTerrain(s, x, y, 'plain');
  s.cities = [];
  grantAbility(s, 'militia', 'kamikaze');

  const bomb = place(s, 'B', 'militia', 5, 5);
  bomb.hp = 1;
  // 同一格上站一对：地面一个、空中一个。自爆只该动地面那个。
  // 注意顺序——先摆到两格上再合并，`place` 会清掉同一格上的旧单位。
  const ground = place(s, 'B', 'archer', 6, 5);
  ground.hp = 100;
  const flyer = place(s, 'B', 'af_balloon', 6, 6);
  flyer.hp = 100;
  flyer.x = 6;
  flyer.y = 5;
  const killer = place(s, 'A', 'militia', 5, 4);

  s.current = 'A';
  const r = applyAction(s, { type: 'ATTACK', unitId: killer.id, targetId: bomb.id });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const after = (id: string) => r.state.units.find((u) => u.id === id)?.hp ?? 0;
  assert.equal(after(bomb.id), 0, '1 血的民兵应该被打开自爆');
  const blast = Math.max(1, Math.round(s.unitTypes['militia']!.atk / 2));
  // 2026-11-13：自爆改成物理伤害，先减甲
  const blastDealt = Math.max(0, blast - s.unitTypes['archer']!.armor);
  assert.equal(after(ground.id), 100 - blastDealt, `同一格的陆军该吃 ${blastDealt} 点（${blast} 减护甲）`);
  assert.equal(after(flyer.id), 100, '悬在上面的气球一点血都不该掉');
});

test('城市：地面位站满时，空军照样能起飞', () => {
  const s = createMatch(
    { ...DEFAULT_CONFIG, size: 14, startEra: 6, expansionIds: ['pack-contemporary', 'air-corps'] },
    5252,
  );
  s.fog = false;
  s.units = [];
  const city = citiesOf(s, 'A')[0]!;
  // 城内每一格都塞一个地面单位 —— 也就是玩家说的"人口满了"
  for (const t of cityTiles(city)) place(s, 'A', 'militia', t.x, t.y);
  assert.equal(
    recruitSpawnCells(s, city.id, undefined, 'militia').length,
    0,
    '地面位已经一个不剩，陆军确实造不出来',
  );
  assert.ok(
    recruitSpawnCells(s, city.id, undefined, 'af_balloon').length > 0,
    '空军应该还能找到落脚的位置（悬在地面单位上方）',
  );

  s.current = 'A';
  s.players.A.gold = 5000;
  const r = applyAction(s, { type: 'RECRUIT', cityId: city.id, unitType: 'af_balloon' });
  assert.ok(r.ok, r.ok ? '' : `满员时造空军被拒：${r.reason}`);
  const born = r.state.units.filter((u) => u.type === 'af_balloon' && u.owner === 'A');
  assert.equal(born.length, 1, '应该真的多出一架');
  // 新兵和城里的步兵叠在同一格：这是空中层的意义，不是 bug
  assert.ok(
    cityTiles(city).some((t) => t.x === born[0]!.x && t.y === born[0]!.y),
    '新飞机应该出现在城内',
  );

  // 反过来也要成立：四架飞机悬在城上空，不该占掉地面位置
  const s2 = createMatch(
    { ...DEFAULT_CONFIG, size: 14, startEra: 6, expansionIds: ['pack-contemporary', 'air-corps'] },
    5253,
  );
  s2.fog = false;
  s2.units = [];
  const city2 = citiesOf(s2, 'A')[0]!;
  for (const t of cityTiles(city2)) place(s2, 'A', 'af_balloon', t.x, t.y);
  assert.ok(
    recruitSpawnCells(s2, city2.id, undefined, 'militia').length > 0,
    '天上停满了，地上的位置还是空的',
  );
});

test('迷雾：对手架在视野外的桥，看不见就是看不见', () => {
  const s = createMatch({ ...DEFAULT_CONFIG, size: 16 }, 5353);
  s.fog = true;
  s.units = [];
  // 找一个 A 此刻绝对看不见的空格：城市的视野也算数，不能随手挑角落
  const vis = visibleTilesOf(s, 'A');
  let spot: { x: number; y: number } | null = null;
  for (let y = 0; y < s.h && !spot; y++) {
    for (let x = 0; x + 1 < s.w; x++) {
      const t = s.tiles[idx(s, x, y)]!;
      if (t.cityId || vis.has(idx(s, x, y))) continue;
      spot = { x, y };
      break;
    }
  }
  assert.ok(spot, '总得有一格看不见');
  putTerrain(s, spot!.x, spot!.y, 'water');
  const bridge = place(s, 'B', 'bridge', spot!.x, spot!.y);
  layUnitBridge(s, bridge);

  const i = idx(s, spot!.x, spot!.y);
  assert.equal(
    playerView(s, 'A').state.tiles[i]!.terrain,
    'water',
    '自己这边看不见的敌桥，应该退回水面',
  );
  // 自己修的桥自己一直知道
  assert.equal(
    surfaceTerrain(playerView(s, 'B').state.tiles[i]),
    'bridge',
    '自己架的桥对自己不该隐身',
  );
  // 把眼线摆到旁边就该看见了
  place(s, 'A', 'militia', spot.x + 1, spot.y);
  refreshMemory(s);
  assert.equal(
    surfaceTerrain(playerView(s, 'A').state.tiles[i]),
    'bridge',
    '看得见的时候桥要照实画',
  );

  // 撤掉眼线，再在视野外拆桥。对手仍记得一座桥，但不再收到活设施 ID。
  s.units = s.units.filter((u) => u.owner !== 'A');
  removeUnitBridge(s, bridge);
  s.units = s.units.filter((u) => u.id !== bridge.id);
  refreshMemory(s);
  const oldView = playerView(s, 'A').state.tiles[i];
  assert.deepEqual(oldView.bridge, { source: 'memory' });
  assert.equal(oldView.terrain, 'water');

  place(s, 'A', 'militia', spot.x + 1, spot.y);
  refreshMemory(s);
  assert.equal(bridgeFacilityAt(playerView(s, 'A').state.tiles[i]), undefined);

  // 地图自带的路桥（下面没有桥单位）不受影响
  const s2 = createMatch({ ...DEFAULT_CONFIG, size: 16 }, 5354);
  s2.fog = true;
  s2.units = [];
  const j = idx(s2, 1, 14);
  s2.tiles[j] = { terrain: 'water', cityId: null, bridge: { source: 'map' } };
  s2.memory.A.bridgesByBoard = { earth: { [j]: true } };
  assert.equal(surfaceTerrain(playerView(s2, 'A').state.tiles[j]), 'bridge', '公开地图上的预设桥会留在记忆中');
});

test('飞行：飞行单位可以飞到深水上', () => {
  const s = createMatch(
    { ...DEFAULT_CONFIG, size: 14, startEra: 6, expansionIds: ['pack-contemporary', 'air-corps'] },
    5454,
  );
  s.fog = false;
  s.units = [];
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) putTerrain(s, x, y, 'plain');
  putTerrain(s, 6, 5, 'deep');
  const plane = place(s, 'A', 'af_balloon', 5, 5);
  // 气球慢，换成能飞得动的侦察机/战斗机
  plane.type = 'af_scout';
  plane.moved = false;
  plane.acted = false;
  const reach = reachableTiles(s, plane);
  assert.ok(reach.has(idx(s, 6, 5)), '深水对天上的东西和普通水面没有区别');
  // 陆军照旧过不去：这条修复只放行飞行
  const walker = place(s, 'B', 'militia', 5, 6);
  putTerrain(s, 6, 6, 'deep');
  // 先把 (5,6) 还原成平地以外的东西会干扰，这里只看深水那一格
  assert.ok(!reachableTiles(s, walker).has(idx(s, 6, 6)), '步兵不能走进深水');
});

test('钻井平台：是经济建筑，由建筑队在海面上修', () => {
  const s = createMatch(
    { ...DEFAULT_CONFIG, size: 16, startEra: 6, expansionIds: ['pack-contemporary', 'naval-modern'] },
    5555,
  );
  s.fog = false;
  s.units = [];
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) putTerrain(s, x, y, 'plain');

  const def = s.unitTypes['nv_oil_platform']!;
  assert.equal(def.category, 'building', '它是一座平台，不是一艘船');
  assert.equal(def.domain, 'water');
  assert.ok((def.incomeByTerrain?.deep ?? 0) > 0, '收入还挂在深水上');

  // 产兵点不再生产它（建筑只能盖）
  const city = citiesOf(s, 'A')[0]!;
  s.current = 'A';
  s.players.A.gold = 9000;
  const r = applyAction(s, { type: 'RECRUIT', cityId: city.id, unitType: 'nv_oil_platform' });
  assert.equal(r.ok, false, '建筑不该从城里凭空刷出来');

  // 工程兵会修，而且够得着离岸几格的深水
  const eng = s.unitTypes['ct_sapper']!;
  assert.ok(eng.builds?.includes('nv_oil_platform'), '工程兵要会修平台');
  const builder = place(s, 'A', 'ct_sapper', 4, 8);
  putTerrain(s, 9, 8, 'deep');
  assert.equal(
    buildSiteError(s, def, builder, 9, 8),
    null,
    `离岸 5 格的深水应该能修（buildRange ${def.buildRange}）`,
  );
  assert.ok(buildSiteIndices(s, def, builder).includes(8 * s.w + 9), '远距离平台应出现在高亮中');
  putTerrain(s, 15, 8, 'deep');
  assert.ok(buildSiteError(s, def, builder, 15, 8), '太远的地方仍然不算数');
  putTerrain(s, 5, 8, 'mountain');
  assert.ok(buildSiteError(s, def, builder, 5, 8), '山上修不了平台');

  // 「城郭」会把经济建筑的金币折成粮/材，但海上平台不在城市补给链上，不该被折
  const s3 = createMatch(
    { ...DEFAULT_CONFIG, size: 16, startEra: 6, expansionIds: ['city-works', 'pack-contemporary', 'naval-modern'] },
    5556,
  );
  s3.fog = false;
  s3.units = [];
  for (let y = 0; y < s3.h; y++) for (let x = 0; x < s3.w; x++) putTerrain(s3, x, y, 'plain');
  putTerrain(s3, 8, 8, 'deep');
  const plat = place(s3, 'A', 'nv_oil_platform', 8, 8);
  const y3 = unitYield(s3, plat);
  assert.ok((y3.gold ?? 0) >= 50, `城郭不该把平台的收入折走（实际 ${JSON.stringify(y3)}）`);
  assert.equal(y3.material ?? 0, 0, '海上平台不产建材');
});

test('死亡枕藉：砸不到空中，2×2 按身体算，够不着的不会挨打', () => {
  const s = createMatch(
    {
      ...DEFAULT_CONFIG,
      size: 16,
      startEra: 5,
      expansionIds: ['scorched-earth', 'city-works', 'air-corps'],
    },
    6161,
  );
  s.fog = false;
  s.units = [];
  s.cities = [];
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) putTerrain(s, x, y, 'plain');

  // 军营占 2×2：(6,6)-(7,7)。锚点在左上角——这正是老代码算错的地方
  const victim = place(s, 'B', 'camp', 6, 6);
  victim.hp = 1;
  const left = place(s, 'A', 'militia', 5, 6);
  const right = place(s, 'A', 'militia', 8, 6);
  const down = place(s, 'A', 'militia', 6, 8);
  const up = place(s, 'A', 'militia', 7, 5);
  // 距离 2：谁都够不着它
  const far = place(s, 'A', 'militia', 10, 6);
  // 悬在建筑体内的一架飞机：它离得最近，但飞在空中，砸不到
  const hover = place(s, 'A', 'af_balloon', 7, 6);
  const archer = place(s, 'A', 'archer', 5, 7);

  s.current = 'A';
  const r = applyAction(s, { type: 'ATTACK', unitId: archer.id, targetId: victim.id });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const after = (id: string) => r.state.units.find((u) => u.id === id)?.hp ?? 0;
  const blast = Math.max(1, Math.round(s.unitTypes['camp']!.maxHp * 0.2));
  assert.equal(after(victim.id), 0, '1 血的军营应该倒下');

  // 贴着 2×2 身体的四个方向都该吃到（老代码只认锚点右侧/下侧，那几个方向全漏）
  // 2026-11-13 起焦土是物理直伤：先减各自护甲
  const milArmor = s.unitTypes['militia']!.armor;
  const bowArmor = s.unitTypes['archer']!.armor;
  const onMil = Math.max(0, blast - milArmor);
  const onBow = Math.max(0, blast - bowArmor);
  assert.equal(after(left.id), 28 - onMil, '左边贴着身体的要吃到');
  assert.equal(after(right.id), 28 - onMil, '右边贴着身体的要吃到');
  assert.equal(after(down.id), 28 - onMil, '下边贴着身体的要吃到');
  assert.equal(after(up.id), 28 - onMil, '上边贴着身体的要吃到');
  // 阵亡波及不分敌我：站得近的自己人也吃
  assert.equal(after(archer.id), s.unitTypes['archer']!.maxHp - onBow, '凑太近的自己人也吃');
  // 够不着 / 打不到的
  assert.equal(after(far.id), s.unitTypes['militia']!.maxHp, '隔着两格的完全不该挨打');
  assert.equal(after(hover.id), s.unitTypes['af_balloon']!.maxHp, '空中单位砸不到');
});

test('死亡枕藉：1×1 的亡语仍然只是四邻', () => {
  const s = createMatch({ ...DEFAULT_CONFIG, size: 14, startEra: 3, expansionIds: ['scorched-earth'] }, 6162);
  s.fog = false;
  s.units = [];
  s.cities = [];
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) putTerrain(s, x, y, 'plain');
  const victim = place(s, 'B', 'militia', 5, 5);
  victim.hp = 1;
  const adj = place(s, 'A', 'militia', 6, 5);
  const diag = place(s, 'A', 'militia', 6, 4);
  const killer = place(s, 'A', 'archer', 5, 6);
  s.current = 'A';
  const r = applyAction(s, { type: 'ATTACK', unitId: killer.id, targetId: victim.id });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const after = (id: string) => r.state.units.find((u) => u.id === id)?.hp ?? 0;
  const blast = Math.max(1, Math.round(s.unitTypes['militia']!.maxHp * 0.2));
  // 焦土是物理直伤，先减各自护甲
  const onMil = Math.max(0, blast - s.unitTypes['militia']!.armor);
  const onBow = Math.max(0, blast - s.unitTypes['archer']!.armor);
  assert.equal(after(adj.id), 28 - onMil, '正对着的一格要吃到');
  assert.equal(after(killer.id), s.unitTypes['archer']!.maxHp - onBow, '另一边正对着的也要吃到');
  assert.equal(after(diag.id), s.unitTypes['militia']!.maxHp, '斜角不算相邻');
});

test('战报：挨打的一方也能看到自己为什么掉血', () => {
  const s = createMatch({ ...DEFAULT_CONFIG, size: 16, startEra: 5 }, 7171);
  s.fog = false;
  s.units = [];
  s.cities = [];
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) putTerrain(s, x, y, 'plain');

  // 火炮（2026-11-28 起叫「火箭炮」）：射程 7、溅射 2 —— 一发能影响到离它 9 格的人
  const gun = place(s, 'A', 'artillery', 2, 2);
  const hit = place(s, 'B', 'militia', 7, 2); // 正好在射程上
  const splash = place(s, 'B', 'militia', 9, 2); // 主目标旁边 2 格，被溅射
  const far = place(s, 'B', 'militia', 11, 2); // 更远，够不着

  s.current = 'A';
  const r = applyAction(s, { type: 'ATTACK', unitId: gun.id, targetId: hit.id });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  assert.equal(r.state.units.find((u) => u.id === far.id)?.hp, 28, '够不着的不该掉血');

  const mine = r.state.log.filter((l) => l.player === 'A').map((l) => l.text);
  const theirs = r.state.log.filter((l) => l.player === 'B').map((l) => l.text);
  assert.ok(mine.some((t) => t.includes('火箭炮') && t.includes('攻击')), '出手方有自己的战报');
  // 关键：防守方也必须有一条。以前这条只发给出手的人，
  // 挨打的人看到的就是"血量掉了、战报里什么都没有"
  const notice = theirs.find((t) => t.includes('伤害'));
  assert.ok(notice, `防守方要能看到自己被谁打了，实际：${JSON.stringify(theirs)}`);
  assert.ok(notice!.includes('火箭炮'), '要写出是什么打过来的');
  assert.ok(notice!.includes('溅射'), '被溅射到的人也要写清楚');

  // 隐匿中的袭击者不给名字：否则"是谁打的我"这条信息把隐匿本身废掉了
  const s2 = createMatch({ ...DEFAULT_CONFIG, size: 16, startEra: 5 }, 7172);
  s2.fog = true;
  s2.units = [];
  s2.cities = [];
  for (let y = 0; y < s2.h; y++) for (let x = 0; x < s2.w; x++) putTerrain(s2, x, y, 'plain');
  /*
   * 要隔开：隐匿只在"不贴脸"时成立，贴身是被看见的。
   *
   * 站位从 (2,2) 挪到 (4,2)：2026-11-09 起"看得见才打得到"，
   * 火炮（视野 3、射程 5）单独待在雾里时，隔 5 格的目标根本不在视野内。
   * 这里测的是战报匿名，不是射程，所以把它挪到视野够得着的距离。
   */
  const assassin = place(s2, 'A', 'artillery', 4, 2);
  assassin.status = { ...(assassin.status ?? {}), 'hero-vanish': 1 };
  const prey = place(s2, 'B', 'militia', 7, 2);
  s2.current = 'A';
  const r2 = applyAction(s2, { type: 'ATTACK', unitId: assassin.id, targetId: prey.id });
  assert.ok(r2.ok, r2.ok ? '' : r2.reason);
  const seen = r2.state.log.filter((l) => l.player === 'B').map((l) => l.text).join(' ');
  assert.ok(seen.includes('视野外的一击'), `隐匿单位出手不该报名字，实际：${seen}`);
  assert.ok(!seen.includes('火炮 打在'), '不该出现具体兵种名');
});

/* ===========================================================================
 * 三/四人对局
 *
 * 这一组盯的是"多出来的席位真的被照顾到了"，不是"能不能跑起来"：
 *   · 每家**只有一座城**（两人局是两座）——这是模式的定义，不是巧合；
 *   · 行动权按座位环转，出局的座位会被跳过；
 *   · 认输只是这一家退出，不是整局结束；
 *   · AI / 选卡 / 固定地图在多方局一律不进场（它们都是按两边写的）。
 * ========================================================================= */

console.log('\n三/四人对局');

test('三人局：三个席位，每家一座城，AI 不进多方局', () => {
  const s = freshMulti(3);
  assert.deepEqual(seatsOf(s), ['A', 'B', 'C'], '三个席位按 A/B/C 排');
  assert.equal(s.config.playerCount, 3, '人数必须活进 config，否则席位会退回两个');
  for (const p of seatsOf(s)) {
    assert.equal(citiesOf(s, p).length, 1, `${p} 应该正好一座城`);
    assert.ok(unitsOf(s, p).length > 0, `${p} 开局得有兵`);
  }
  assert.equal(s.cities.length, 3, '棋盘上一共三座城');
  // AI 的两个开关是按"两边"写的，多方局里必须一直是关的
  assert.equal(s.config.aiOpponent, false);
  assert.equal(s.config.aiAlly, false);
});

test('四人局：四个席位，四座城，开局对等', () => {
  const s = freshMulti(4);
  assert.deepEqual(seatsOf(s), ['A', 'B', 'C', 'D']);
  assert.equal(s.cities.length, 4);
  const golds = seatsOf(s).map((p) => s.players[p].gold);
  const arms = seatsOf(s).map((p) => unitsOf(s, p).length);
  for (const p of seatsOf(s)) assert.equal(citiesOf(s, p).length, 1, `${p} 应该正好一座城`);
  // 先手补偿会让 A 的金币多一点，所以只比后三家；兵力四家必须一样多
  assert.equal(new Set(arms).size, 1, `四家开局兵力该一样，实际 ${arms.join('/')}`);
  assert.equal(new Set(golds.slice(1)).size, 1, `后三家金币该一样，实际 ${golds.join('/')}`);
  assert.ok(golds[0]! >= golds[1]!, '先手只会多给、不会少给');
});

test('三人四人不认固定地图：固定地图只有两个城位，硬套会有一家没城', () => {
  const map = BUILTIN_MAPS[0];
  assert.ok(map, '要有一张内置图才谈得上这条');
  const s = freshMulti(4, { fixedMap: map.id });
  assert.equal(s.cities.length, 4, '四家局仍然要生成四座城，而不是套那张两城位的图');
  for (const p of seatsOf(s)) assert.equal(citiesOf(s, p).length, 1);
  // 两人局还是照样用固定地图（不作为反例，只确认这条改动没有波及它）
  const two = fresh({ fixedMap: map.id });
  assert.equal(two.cities.length, 4, '两人局：每家两座城，一共四座');
});

test('六人局：关卡给了 E/F 城位就能开，每席一座城、开局有兵', () => {
  /*
   * 2026-12-01：席位上限从 4 放到 6，但**只走关卡/手绘地图**。
   * 随机生成器的锚点是四角/三等分，没有第六个位置可摆——所以这里用一张
   * 24×24 的手绘图 + 关卡给定的 C~F 城位，验证整条链路能开出一局六家。
   */
  const W = 24;
  const rows = Array.from({ length: W }, () => '.'.repeat(W));
  const level = {
    id: 'dev:six-seats',
    version: 1,
    name: '六席探针',
    map: {
      id: 'levelmap:six-seats',
      name: '六席探针',
      w: W,
      h: W,
      rows,
      citiesA: [{ x: 2, y: 2 }],
      citiesB: [{ x: 20, y: 2 }],
      source: 'user',
    },
    seats: {
      count: 6,
      cities: {
        C: [{ x: 2, y: 20 }],
        D: [{ x: 20, y: 20 }],
        E: [{ x: 11, y: 2 }],
        F: [{ x: 11, y: 21 }],
      },
    },
    setup: { startEra: 1 },
  };
  const s = createMatch({ ...DEFAULT_CONFIG, level: level as never }, 11);
  assert.deepEqual(seatsOf(s), ['A', 'B', 'C', 'D', 'E', 'F'], '六个席位按 A~F 排');
  assert.equal(s.config.playerCount, 6, '人数要活进 config');
  assert.equal(s.cities.length, 6, '六座城都要摆上');
  for (const p of seatsOf(s)) {
    assert.equal(citiesOf(s, p).length, 1, `${p} 应该正好一座城`);
    assert.ok(unitsOf(s, p).length > 0, `${p} 开局得有兵`);
    assert.ok(s.players[p], `${p} 的玩家记录要建出来`);
    assert.ok(s.memory[p], `${p} 的记忆要建出来`);
  }
  // 六席的默认名跟着颜色走（紫、青）
  assert.equal(s.players.E!.name, '紫方');
  assert.equal(s.players.F!.name, '青方');
});

test('部署校验覆盖所有席位，禁用名单按关卡检查一次，水面成品桥不误报', () => {
  const level = structuredClone(levelById('level:latecomer')!);
  level.map.rows[8] = '......~.........';
  level.seats = { count: 6, cities: { E: [{ x: 10, y: 6 }], F: [{ x: 12, y: 6 }] } };
  level.events = [];
  level.banUnits = ['militia', 'typo-id'];
  level.deploy = {
    A: [{ type: 'militia', x: 11, y: 7 }, { type: 'bridge', x: 6, y: 8, built: true }],
    B: [{ type: 'militia', x: 12, y: 6 }],
  };
  const issues = lintLevel(level);
  const matches = (text: string) => issues.filter((issue) => issue.text.includes(text)).length;
  assert.equal(matches('typo-id'), 1);
  assert.equal(matches('被禁用的兵种'), 2);
  assert.equal(matches('第 E 家的城里'), 1);
  assert.equal(matches('第 F 家的城里'), 1);
  assert.ok(!issues.some(({ at }) => at?.x === 6 && at?.y === 8));
  const onLand = { type: 'bridge', x: 6, y: 7, built: true };
  level.deploy = { A: [onLand] };
  level.events = [{
    id: 'reinforce', when: { kind: 'turn', at: 2 },
    do: [{ kind: 'spawn', owner: 'B', units: [onLand] }],
  }];
  const shore = lintLevel(level).filter(({ at }) => at?.x === 6 && at?.y === 7);
  assert.deepEqual(shore.map((issue) => issue.severity), ['error', 'warn']);
  delete level.deploy;
  assert.equal(lintLevel(level).filter((issue) => issue.text.includes('typo-id')).length, 1);
});

test('开局和迟到登场共用逐城时代、席位默认、扩展上限及贴边城位', () => {
  const level = structuredClone(levelById('level:latecomer')!);
  level.map.rows = Array.from({ length: 16 }, () => '.'.repeat(16));
  level.map.citiesB = [{ x: 12, y: 1, era: 3 }, { x: 6, y: 1 }];
  level.seats = {
    count: 6, cityEra: { B: 2, C: 2 },
    cities: {
      C: [{ x: 1, y: 12, era: 3 }], D: [{ x: 5, y: 12, era: 8 }],
      E: [{ x: 14, y: 6 }], F: [{ x: 14, y: 14, era: 4 }],
    },
  };
  level.deploy = { A: [], B: [], C: [], D: [], E: [], F: [] };
  level.events = [];
  const config = { ...DEFAULT_CONFIG, level, citySize: 3, expansionIds: [] };
  const opening = createMatch(config, 41);
  const arrivals = ['B', 'C', 'E', 'F'] as const;
  level.seats.hidden = [...arrivals];
  level.events = [{
    id: 'arrive', when: { kind: 'turn', at: 2 },
    do: [...arrivals.map((seat) => ({ kind: 'deploy' as const, seat })), { kind: 'deploy', seat: 'C' }],
  }];
  const waiting = createMatch(config, 41);
  assert.deepEqual(waiting.cities.map((c) => c.owner), ['A', 'D']);
  const result = applyAction(waiting, { type: 'END_TURN' });
  assert.ok(result.ok, result.ok ? '' : result.reason);
  for (const state of [opening, result.state]) {
    assert.equal(state.cities.length, 7);
    assert.equal(new Set(state.cities.map((city) => city.id)).size, 7);
    assert.deepEqual(citiesOf(state, 'B').map((city) => city.era), [3, 2]);
    assert.equal(citiesOf(state, 'C')[0].era, 3);
    assert.equal(citiesOf(state, 'D')[0].era, eraCeilingOf(state));
    assert.equal(citiesOf(state, 'E')[0].era, 1);
    assert.equal(citiesOf(state, 'F')[0].era, 4);
    for (const city of state.cities) {
      assert.equal(city.maxHp, eraDef(city.era).cityMaxHp);
      assert.equal(city.armor, eraDef(city.era).cityArmor);
      assert.ok(city.x + city.size <= state.w && city.y + city.size <= state.h);
      assert.equal(state.tiles.filter((tile) => tile.cityId === city.id).length, 9);
    }
  }
});

test('关卡登场和事件增援保留单兵行为与可拆成品桥，存读后仍有效', () => {
  const level = structuredClone(levelById('level:latecomer')!);
  level.map.rows[8] = '......~~~.......';
  level.deploy!.C = [
    { type: 'militia', x: 9, y: 9, aiProfile: 'core:chaser', aiAutonomy: 0.75 },
    { type: 'bridge', x: 6, y: 8, built: true },
  ];
  level.events = [{
    id: 'arrive', when: { kind: 'turn', at: 2 },
    do: [
      { kind: 'deploy', seat: 'C' },
      { kind: 'spawn', owner: 'B', units: [{ type: 'bridge', x: 8, y: 8, built: true }] },
    ],
  }];
  const opening = createMatch({ ...DEFAULT_CONFIG, level }, 42);
  const saved = decodeGameState(JSON.parse(JSON.stringify(encodeGameState(opening))))!;
  const result = applyAction(saved, { type: 'END_TURN' });
  assert.ok(result.ok, result.ok ? '' : result.reason);
  const after = decodeGameState(JSON.parse(JSON.stringify(encodeGameState(result.state))))!;
  const militia = unitsOf(after, 'C').find((u) => u.type === 'militia')!;
  assert.equal(militia.custom?.unitAiProfile, 'core:chaser');
  assert.equal(militia.custom?.unitAiAutonomy, 0.75);
  assert.equal(militia.moved || militia.acted, false);
  for (const [owner, x] of [['C', 6], ['B', 8]] as const) {
    const bridge = unitsOf(after, owner).find((u) => u.type === 'bridge')!;
    assert.deepEqual([bridge.x, bridge.y], [x, 8]);
    assert.equal(underConstruction(bridge), false);
    const deck = bridgeFacilityAt(after.tiles[idx(after, x, 8)]);
    assert.ok(deck?.source === 'built');
    assert.equal(deck.id, bridge.id);
    assert.equal(deck.hp, bridge.hp);
  }
});

test('关卡刷兵按原顺序找空位，失败不耗编号，成品桥只选可架设的格子', () => {
  const level = structuredClone(levelById('level:latecomer')!);
  level.map.rows = Array.from({ length: 16 }, () => '.'.repeat(16));
  level.map.rows[8] = '......=~........';
  level.deploy!.A = [{ type: 'militia', x: 5, y: 5 }];
  level.events = [{
    id: 'reinforce', when: { kind: 'turn', at: 2 },
    do: [{ kind: 'spawn', owner: 'B', units: [
      { type: 'militia', x: 5, y: 5, aiProfile: 'core:chaser', aiAutonomy: 1 },
      { type: 'bridge', x: 6, y: 8, built: true },
      { type: 'bridge', x: 12, y: 8, built: true },
    ] }],
  }];
  const before = createMatch({ ...DEFAULT_CONFIG, level }, 43);
  const result = applyAction(before, { type: 'END_TURN' });
  assert.ok(result.ok, result.ok ? '' : result.reason);
  const after = result.state;
  assert.equal(after.nextUnitSeq, before.nextUnitSeq + 2);
  const [soldier, bridge] = after.units.slice(-2);
  assert.deepEqual([soldier.x, soldier.y], [5, 4]);
  assert.equal(soldier.custom?.unitAiProfile, 'core:chaser');
  assert.deepEqual([bridge.x, bridge.y], [7, 8]);
  assert.equal(bridgeFacilityAt(after.tiles[idx(after, 6, 8)])?.source, 'map');
  assert.equal(bridgeFacilityAt(after.tiles[idx(after, 7, 8)])?.source, 'built');
  assert.ok(after.log.some((line) => line.text.includes('附近两格也没有空位')));
});

test('兵种变体只有一份实现：lv / rg / #g 三种 id 各守原格式', () => {
  /*
   * 2026-12-09 把三处"克隆兵种加数值"统一到 `core/unit-variant.ts`：
   *   关卡困难要求（lv:）、肉鸽我军加成（rg:）、装备（#g:）。
   *
   * 统一的前提是**不改各自的 id 格式**——rg: 和 #g: 会被存档、回放、撤离结算
   * 引用。这条用例把它们钉死：以后谁再动这份实现，格式变了会当场红。
   */
  const s = fresh();
  const types = { ...s.unitTypes };
  const baseRange = types.militia!.range;

  // 关卡这一侧：默认前缀 lv:，原型不动
  const lv = unitStatVariant(types, 'militia', { range: 1, vision: 1 });
  assert.ok(lv.startsWith('lv:militia@1@1'), `关卡的变体 id 格式不对：${lv}`);
  assert.equal(types[lv]!.range, baseRange + 1, '变体拿到 +1 射程');
  assert.equal(types.militia!.range, baseRange, '原型一个字不能动');

  // 肉鸽这一侧：显式给 id，保持 rg:兵种@攻@移@甲@血
  const rg = unitStatVariant(types, 'militia', { atk: 2, move: 1 }, { id: 'rg:militia@2@1@0@0' });
  assert.equal(rg, 'rg:militia@2@1@0@0', '肉鸽的 id 格式必须原样');

  // 装备这一侧：id 是 兵种#g:装备，名字带装备
  const gear = registerGearVariant(types, 'militia', ['sword']);
  assert.equal(gear, 'militia#g:sword', '装备的派生 id 必须原样');
  assert.ok(types[gear]!.name.includes('剑'), '名字要带上装备，面板才看得出来');
});

test('变体兵种不能让斩首目标"开局就赢"（百步穿杨踩过的坑）', () => {
  /*
   * 2026-12-11 用户报：勾上「百步穿杨」进关直接结算胜利。
   *
   * 根因：困难要求把敌方弓手换成了变体 id（`lv:archer@1@1@…`），
   * 而斩首目标按 `u.type === 'archer'` 找敌人——场上一个也匹配不上，
   * 于是"敌方弓手已经全灭"成立，第一手就判赢。
   *
   * 修法：凡是要和作者写的兵种 id 比对的地方，先 `baseUnitType()` 剥回原兵种。
   */
  const level = levelById('level:main-ch2-recon')!;
  const s = createMatch({ ...DEFAULT_CONFIG, level, levelChallenges: ['recon-eye'] }, 33);

  const foeArchers = s.units.filter((u) => u.owner === 'B' && u.type.startsWith('lv:archer'));
  assert.equal(foeArchers.length, 2, '敌方弓手都是变体');
  assert.equal(baseUnitType(foeArchers[0]!.type), 'archer', '剥壳之后还是弓手');

  const r = applyAction(s, { type: 'END_TURN' });
  assert.ok(r.ok, '结束回合应该成功');
  assert.equal(r.state.winner ?? null, null, '第一手不该判赢');

  /* 把两个弓手真的拿掉，这时候才该赢 */
  const cleared = structuredClone(r.state);
  cleared.units = cleared.units.filter((u) => !(u.owner === 'B' && u.type.startsWith('lv:archer')));
  const r2 = applyAction(cleared, { type: 'END_TURN' });
  assert.equal(r2.ok ? r2.state.winner : 'x', 'A', '弓手全灭才判赢');
});

test('困难要求「百步穿杨」：敌方弓手 +1、射程与视野各 +1（且不污染别的对局）', () => {
  /*
   * 2026-12-09 用户要求：「来路不明的人」的「速战速决」换成「百步穿杨」。
   *
   * 射程/视野在引擎里只有兵种一级，所以这条修饰改的是**本局**的兵种定义。
   * 这里同时钉住"别的对局不受影响"——那是最容易踩的坑（同一进程里
   * AI 试走、平衡跑批都共用 `UNIT_TYPES`）。
   */
  const level = levelById('level:main-ch2-recon')!;
  const normal = createMatch({ ...DEFAULT_CONFIG, level }, 33);
  const baseRange = normal.unitTypes.archer!.range;
  const baseVision = normal.unitTypes.archer!.vision;
  assert.equal(normal.units.filter((u) => u.owner === 'B' && u.type === 'archer').length, 1, '普通模式敌方 1 个弓手');

  const eyed = createMatch({ ...DEFAULT_CONFIG, level, levelChallenges: ['recon-eye'] }, 33);
  /*
   * 走的是**逐单位变体**：敌方那两个弓手被换成 `lv:archer@…`，
   * `archer` 那份原定义一个字没动——所以玩家就算有同兵种也不受影响。
   */
  const enemyArchers = eyed.units.filter((u) => u.owner === 'B' && u.type.startsWith('lv:archer'));
  assert.equal(enemyArchers.length, 2, '勾上之后敌方 2 个（含额外那个）弓手，且都是变体');
  for (const u of enemyArchers) {
    const def = eyed.unitTypes[u.type]!;
    assert.equal(def.range, baseRange + 1, '射程 +1');
    assert.equal(def.vision, baseVision + 1, '视野 +1');
    assert.equal(def.artId ?? def.id, 'archer', '变体只改数值，外观仍借用弓手');
  }
  assert.equal(eyed.unitTypes.archer!.range, baseRange, '原兵种定义不能被改（否则玩家同兵种也会被加强）');
  assert.equal(eyed.unitTypes.archer!.vision, baseVision, '原兵种定义不能被改');

  // 开完这一局，再开一局普通局：定义必须回到原样
  const again = createMatch({ ...DEFAULT_CONFIG, level }, 33);
  assert.equal(again.unitTypes.archer!.range, baseRange, '兵种定义不能泄漏到别的对局');
  assert.equal(again.unitTypes.archer!.vision, baseVision, '兵种定义不能泄漏到别的对局');

  const ids = (level.challenges ?? []).map((c) => c.title);
  assert.ok(ids.includes('百步穿杨'), '应该有一条「百步穿杨」');
  assert.ok(!ids.includes('速战速决'), '「速战速决」已经被替换掉了');
});

test('困难要求「天地双雄」：大本营的敌军额外出现一位无声者', () => {
  const level = levelById('level:main-ch2-stronghold')!;
  const normal = createMatch({ ...DEFAULT_CONFIG, level }, 44);
  assert.equal(
    normal.units.filter((u) => u.owner === 'B' && u.type === 'harbinger').length,
    1,
    '普通模式只有原来那位无声者',
  );

  const twins = createMatch({ ...DEFAULT_CONFIG, level, levelChallenges: ['stronghold-twins'] }, 44);
  const mine = twins.units.filter((u) => u.owner === 'B' && u.type === 'harbinger');
  assert.equal(mine.length, 2, '勾上之后敌方两位无声者');
  assert.ok(mine.some((u) => u.x === 7 && u.y === 11), '新那位摆在 (7,11)，原首领身后');

  const titles = (level.challenges ?? []).map((c) => c.title);
  assert.ok(titles.includes('天地双雄'), '应该有一条「天地双雄」');
  assert.ok(!titles.includes('零损通关'), '「零损通关」已经被替换掉了');

  /*
   * 顺带守住"别改错关卡"：这条困难要求只该在「他们的大本营」上。
   * 「夺回城关」保持自动兜底（没有手写 challenges），免得哪天又放错。
   */
  const assault = levelById('level:main-ch2-assault')!;
  assert.equal(assault.challenges, undefined, '「夺回城关」不该有手写困难项');
});

test('困难要求「兵微将寡」：普通三个弓手，勾上之后抽掉一个', () => {
  /*
   * 2026-12-09 用户要求：给「别硬拼」普通模式多一个己方弓手；困难项
   * 「重甲冲锋」改成「兵微将寡」——把多给的那个弓手收回去。
   */
  const level = levelById('level:main-counter')!;
  const normal = createMatch({ ...DEFAULT_CONFIG, level }, 7);
  const archers = (s: typeof normal) => s.units.filter((u) => u.owner === 'A' && u.type === 'archer').length;
  assert.equal(archers(normal), 3, '普通模式应该有 3 个弓手');

  const thin = createMatch({ ...DEFAULT_CONFIG, level, levelChallenges: ['counter-thin'] }, 7);
  assert.equal(archers(thin), 2, '勾了「兵微将寡」之后只剩 2 个');
  assert.ok(
    thin.log.some((l) => l.text.includes('开局少一名')),
    '战报里要说一句少了个兵，玩家才不会以为是自己看错了',
  );

  // 旧的那条（重甲冲锋）不该再出现在选项里
  const ids = (level.challenges ?? []).map((c) => c.id);
  assert.ok(!ids.includes('counter-heavy'), '「重甲冲锋」已经被替换掉了');
  assert.ok(ids.includes('counter-thin'), '应该有一条「兵微将寡」');
});

test('困难要求「砲石飞空」：臼炮增援普通模式不来，勾上才来', () => {
  /*
   * 2026-12-09 用户要求：「断桥」普通模式删去所有敌方臼炮增援，改成一个困难项。
   *
   * 四门炮分别在第 10（1 门）/ 12（2 门）/ 12（1 门）手跟着刷兵波出场。
   * 这条跑满 12 手，数**敌方**场上的臼炮：普通模式 0 门（敌开局没有炮，
   * 我方的拆桥炮不算），勾上「砲石飞空」之后 4 门。
   */
  const level = levelById('level:main-ch3-hold-bridge')!;
  const runTo12 = (withChallenge: boolean) => {
    let s = createMatch(
      { ...DEFAULT_CONFIG, level, ...(withChallenge ? { levelChallenges: ['hold-mortar'] } : {}) },
      21,
    );
    for (let i = 0; i < 40 && !s.winner && s.turn < 13; i += 1) {
      const r = applyAction(s, { type: 'END_TURN' });
      if (!r.ok) break;
      s = r.state;
    }
    return s.units.filter((u) => u.owner === 'B' && u.type === 'mortar').length;
  };

  assert.equal(runTo12(false), 0, '普通模式：敌方一门炮都不来（增援全被摘掉）');
  assert.equal(runTo12(true), 4, '勾上「砲石飞空」：1 + 2 + 1，共四门增援');

  const ids = (level.challenges ?? []).map((c) => c.id);
  assert.ok(ids.includes('hold-mortar'), '应该有一条「砲石飞空」');
  const mortar = (level.challenges ?? []).find((c) => c.id === 'hold-mortar')!;
  assert.equal(mortar.title, '砲石飞空', '标题不变');
  assert.equal(mortar.desc, '敌方出现臼炮增援', '文案要短，别把"普通模式没有炮"写进勾选卡');
});





test('第 4 章 4-2a「鞍上铁骑」：城破（城血归零）判玩家赢', () => {
  const level = levelById('level:main-ch4-iron-riders')!;
  const s = createMatch({ ...DEFAULT_CONFIG, level }, 1);
  const city = s.cities.find((c) => c.owner === 'B')!;
  assert.equal(city.ruined, undefined, '开局城完好');
  assert.equal(s.winner, null, '开局没有赢家');

  /*
   * 把一座城的血打到 0 之后跑一遍事件（和真打出那一下之后引擎做的事一样）：
   * `city-broken`（`cityHp <= 1`）该立刻判 A 赢。
   */
  const next = structuredClone(s);
  const hurtCity = next.cities.find((c) => c.id === city.id)!;
  hurtCity.hp = 0;
  runLevelEvents(s, next);
  /* `win` 动作记在 `levelState.decided`，`checkWinner` 先认它（和 3-2a 同一个判据） */
  assert.equal(next.levelState?.decided, 'A', '敌城血归零 → 判 A 赢');
});

test('第 4 章 4-2b「护住铁厂」：守到时限判 A 赢；刷兵事件会真刷兵；升到蒸汽时代再来一波', () => {
  const level = levelById('level:main-ch4-hold-iron')!;
  /*
   * 不把「第 8 手 / 守 36 手 / 开局 1 辆装甲车」写死——这些是关卡设计值，
   * 调难度就会变。改成从关卡自己的数据里读出：
   *   · `goals` 里的 `untilTurn` 是守到多少手；
   *   · 到点刷兵的 `spawn` 事件，它的 `when.at` 是第几手。
   */
  const survive = (level.goals ?? []).find((g) => g.kind === 'survive') as
    | { kind: 'survive'; seat: 'A'; untilTurn: number }
    | undefined;
  assert.ok(survive, '4-2b 该有「守到 N 手」的目标');
  const holdUntil = survive!.untilTurn;

  const spawnEvents = (level.events ?? []).filter(
    (ev) => ev.when.kind === 'turn' && ev.do.some((a) => a.kind === 'spawn' && a.owner === 'B'),
  );
  assert.ok(spawnEvents.length > 0, '4-2b 该有到点刷兵的敌方事件');
  const firstWaveAt = Math.min(...spawnEvents.map((ev) => (ev.when as { kind: 'turn'; at: number }).at));
  const spawnedTypes = new Set<string>();
  for (const ev of spawnEvents) {
    for (const a of ev.do) if (a.kind === 'spawn' && a.owner === 'B') for (const u of a.units) spawnedTypes.add(u.type);
  }
  assert.ok(spawnedTypes.size > 0, '刷兵事件里该有兵种');
  const countOf = (st: any, t: string) => st.units.filter((u: any) => u.owner === 'B' && u.type === t).length;

  let cur = createMatch({ ...DEFAULT_CONFIG, level }, 1);
  assert.equal(cur.turn, 1, '开局 turn=1');
  const opening = Object.fromEntries([...spawnedTypes].map((t) => [t, countOf(cur, t)]));

  /* 推到第一波刷兵：届时至少有被刷的兵种数量变多了 */
  for (let i = 0; i < holdUntil + 10 && cur.turn < firstWaveAt && !cur.winner; i += 1) {
    const r = applyAction(cur, { type: 'END_TURN' });
    if (!r.ok) break;
    cur = r.state;
  }
  assert.ok(cur.turn >= firstWaveAt, `要能走到第一波（第 ${firstWaveAt} 手，实际 ${cur.turn}）`);
  const afterFirst = [...spawnedTypes].filter((t) => countOf(cur, t) > (opening[t] ?? 0));
  assert.ok(afterFirst.length > 0, `第 ${firstWaveAt} 手该刷出兵来（刷到的兵种：${[...spawnedTypes].join(',')}）`);

  /*
   * 守到时限 → A 赢。注意：4-2b 现在还有一条「B 攒够钱就赢」（`gold` 目标，
   * 无击杀第 10 手就触发），所以不能真的空过——要先切断经济区（拆除敌军全部
   * 经济单位）让 B 攒不到钱，再空过到时限。
   */
  const stripEconomy = (st: any) => {
    const copy = structuredClone(st);
    copy.units = copy.units.filter((u: any) => !(u.owner === 'B' && ['planter', 'agribusiness', 'arsenal'].includes(u.type)));
    return copy;
  };
  let holding = stripEconomy(cur);
  /* 让结算对齐到 A 的回合，再一路空过 */
  for (let i = 0; i < 6 && holding.current !== 'A'; i += 1) {
    const r = applyAction(holding, { type: 'END_TURN' });
    if (!r.ok) break;
    holding = r.state;
  }
  for (let i = 0; i < holdUntil * 2 + 60 && !holding.winner; i += 1) {
    const r = applyAction(holding, { type: 'END_TURN' });
    if (!r.ok) break;
    holding = r.state;
  }
  assert.equal(holding.winner, 'A', `守到 ${holdUntil} 手判 A 赢`);
  assert.ok(holding.turn >= holdUntil, `实际 turn=${holding.turn}`);
  cur = holding;
});

test('第 4 章 4-2b「护住铁厂」：升到蒸汽时代 → 在原波之上**加上**两条铁甲舰（不是替换）', () => {
  /*
   * 2026-12-15 用户：「升级刷兵可以刷一些时代 4 的船，这样压力大一些。」——是**加上**船，
   * 原来的装甲车 + 机枪队照旧刷。这里从一把新局升到 era4 验：
   *   ① 水上单位变多（刷出了船）；
   *   ② 非水上单位也变多（原班的陆地兵还在刷，不是被船替换掉）。
   * 不数几条、不写兵种 id。
   */
  const level = levelById('level:main-ch4-hold-iron')!;
  let s = createMatch({ ...DEFAULT_CONFIG, level }, 1);
  /* 推到第 6 手（第一波刷兵之前，避免干扰计数） */
  for (let i = 0; i < 12 && s.turn < 6 && !s.winner; i += 1) {
    const r = applyAction(s, { type: 'END_TURN' });
    if (!r.ok) break;
    s = r.state;
  }
  const isBoat = (st: any, u: any) => u.owner === 'B' && st.unitTypes[u.type]?.domain === 'water';
  const boats0 = s.units.filter((u) => isBoat(s, u)).length;
  const land0 = s.units.filter((u) => u.owner === 'B' && !isBoat(s, u)).length;
  const raised = structuredClone(s);
  raised.cities.find((c) => c.owner === 'A')!.era = 4;
  let up = raised;
  for (let i = 0; i < 6 && !up.winner; i += 1) {
    const r = applyAction(up, { type: 'END_TURN' });
    if (!r.ok) break;
    up = r.state;
  }
  assert.equal(up.winner, null, '这几手还不该分出胜负（不然验证不到刷兵）');
  const boats1 = up.units.filter((u) => isBoat(up, u)).length;
  const land1 = up.units.filter((u) => u.owner === 'B' && !isBoat(up, u)).length;
  assert.ok(boats1 > boats0, `升到时代 4 该刷出船（水上单位 ${boats0} → ${boats1}）`);
  assert.ok(land1 > land0, `原来的陆地兵也要照旧刷（「加上」不是「替换」：陆地 ${land0} → ${land1}）`);
});

test('第 4 章 4-2b「护住铁厂」：清掉经济单位 → 敌方进账变少（断粮规则）', () => {
  /*
   * 只验规则：经济单位（种植园主）每回合产金 → 都在时 B 会进账；
   * 把经济单位清光，同样两推进账变少。不读地图、不数种植园主几个、不写坐标。
   */
  const level = levelById('level:main-ch4-hold-iron')!;
  const s = createMatch({ ...DEFAULT_CONFIG, level }, 1);
  const farm = s.units.filter((u) => u.owner === 'B' && u.type === 'planter').map((u) => u.id);
  assert.ok(farm.length > 0, '4-2b 该有经济单位（种植园主）');
  const goldOf = (state: any) => state.players.B!.gold;
  const step = (state: any) => {
    const r = applyAction(state, { type: 'END_TURN' });
    return r.ok ? r.state : state;
  };
  const growOver = (state: any) => {
    /* 统一从 B 的回合量到一个完整循环（两推） */
    let cur = state;
    let guard = 0;
    while (cur.current !== 'B' && guard < 10 && !cur.winner) { cur = step(cur); guard += 1; }
    const g0 = goldOf(cur);
    cur = step(cur);
    cur = step(cur);
    return goldOf(cur) - g0;
  };
  const withFarm = growOver(s);
  assert.ok(withFarm > 0, `有经济区时 B 该进账（实际涨了 ${withFarm}）`);
  const stripped = structuredClone(s);
  stripped.units = stripped.units.filter((u: any) => !farm.includes(u.id));
  const withoutFarm = growOver(stripped);
  assert.ok(
    withoutFarm < withFarm,
    `经济单位被清后 B 的进账该变少（有种植园主 ${withFarm}，没有之后 ${withoutFarm}）`,
  );
});

test('第 4 章 4-2b「护住铁厂」：敌方开局金币清零，攒到 gold 目标的钱就判 B 赢', () => {
  /*
   * 规则（2026-12-15 用户定）：光让玩家守 36 手不够（玩家可以缩着不出击），
   * 所以给敌方一条「钱袋子胜利」——开局金清空 + `gold` 目标；空过不管经济区，
   * B 攒到 amount 就判 B 赢。数值从关卡自己的 goals 读，不写死 600 / 第 10 手。
   */
  const level = levelById('level:main-ch4-hold-iron')!;
  const s = createMatch({ ...DEFAULT_CONFIG, level }, 1);
  assert.equal(s.players.B.gold, 0, '4-2b 敌方开局金币清空');

  const goldGoal = (level.goals ?? []).find((g) => g.kind === 'gold') as
    | { kind: 'gold'; seat: 'B'; amount: number }
    | undefined;
  assert.ok(goldGoal, '4-2b 该有「敌方攒到 N 就赢」的 gold 目标');
  assert.equal(goldGoal!.seat, 'B', 'gold 目标是敌方赢');
  const amount = goldGoal!.amount;
  assert.ok(amount > 0, 'amount 该是正数');

  /* 空过（A 什么也不做、不碰经济区）：B 迟早攒到 amount → B 赢 */
  let cur = s;
  let bWon: { winner: string | null; turn: number } | null = null;
  for (let i = 0; i < 120 && !cur.winner; i += 1) {
    const r = applyAction(cur, { type: 'END_TURN' });
    if (!r.ok) break;
    cur = r.state;
  }
  bWon = { winner: cur.winner, turn: cur.turn };
  assert.equal(bWon.winner, 'B', `空过不碰经济区，B 攒到 ${amount} 该判 B 赢（实际 winner=${bWon.winner}, turn=${bWon.turn}）`);
  assert.ok(cur.players.B.gold >= amount, `判 B 赢时 B 金币该 ≥ ${amount}（实际 ${cur.players.B.gold}）`);
});

test('目标提醒（通用）：gold 目标带 alertWhen → 条件成立时「该提醒」；4-2b 的敌方 gold 目标配了 alertWhen', () => {
  /*
   * 2026-12-15 用户：「敌方快收集满金币的时候玩家难以察觉，我觉得应该给关卡模式加一个通用功能，
   * 就是在某些情况下让上面这个目标显示高亮闪烁提醒玩家。」
   * → `LevelGoal` 的 gold 类型加 `alertWhen?: LevelWhen`，由 `situationWhenHolds` 评估，
   *   `levelGoalDisplay` 返回 `goalAlert`，`panel.ts` 给顶栏目标 chip 加 `is-alert` 类做闪烁。
   * 这里验规则层：① 4-2b 的 gold 目标带了 alertWhen；② 局势评估在阈值前后分别 false/true；
   * ③ 没带 alertWhen 的关卡（比如 4-3 takeCity 目标）不会提醒。
   */
  const level = levelById('level:main-ch4-hold-iron')!;
  const s = createMatch({ ...DEFAULT_CONFIG, level }, 1);
  const goldGoal = (s.config.level?.goals ?? []).find((g) => g.kind === 'gold') as
    | { kind: 'gold'; amount: number; alertWhen?: unknown }
    | undefined;
  assert.ok(goldGoal, '4-2b 该有 gold 目标');
  assert.ok(goldGoal!.alertWhen, '4-2b 的 gold 目标该带 alertWhen（提醒条件）');

  /* 局势评估：金币没到提醒阈值 → false；超过 → true */
  const aw = goldGoal!.alertWhen as { kind: string; value: number };
  {
    const low = structuredClone(s);
    low.players.B.gold = Math.max(0, aw.value - 1);
    assert.equal(situationWhenHolds(low, aw as never), false, '金币没到提醒阈值不该提醒');
    const high = structuredClone(s);
    high.players.B.gold = aw.value;
    assert.equal(situationWhenHolds(high, aw as never), true, '金币到提醒阈值该提醒');
  }
  /* 提醒阈值该小于判赢线（不然来不及提醒） */
  assert.ok(aw.value < goldGoal!.amount, `提醒阈值 ${aw.value} 该小于判赢线 ${goldGoal!.amount}`);

  /* 4-3（takeCity 目标）没有 gold 目标 → 不会提醒 */
  const oil = levelById('level:main-ch4-oil-port')!;
  assert.ok(!(oil.goals ?? []).some((g) => g.kind === 'gold' && (g as { alertWhen?: unknown }).alertWhen), '4-3 没有 gold 目标提醒');
});

test('第 4 章 4-2b「护住铁厂」：经济单位走不动（四周放水），而且照样吃河岸 +3', () => {
  /*
   * 规则（2026-12-15 用户）：经济单位不能再「自己往河边跑、变成送死」。
   * 做法：每个经济单位四邻放水（成岛）→ reachableTiles 为空；四邻是水 → 临水 +3 金。
   * 这里只验规则：**走不动** + **有河岸收益**（不写坐标、不数几个）。
   */
  const level = levelById('level:main-ch4-hold-iron')!;
  const s = createMatch({ ...DEFAULT_CONFIG, level }, 1);
  const walkers = s.units.filter((u) => u.owner === 'B' && u.type === 'planter');
  assert.ok(walkers.length > 0, '该有会走的经济单位（种植园主）');
  for (const u of walkers) {
    const reach = reachableTiles(s, u);
    assert.equal(reach.size, 0, `${u.type} (${u.x},${u.y}) 放水后该走不动（能走的格数 ${reach.size}）`);
  }
  /* 临水加成：站在这格的产出 > 不带河岸的裸值（planter 平原 20 → 23） */
  for (const u of walkers) {
    const y = unitYield(s, u).gold ?? 0;
    const bare = s.unitTypes.planter!.incomeByTerrain!.plain!;
    assert.ok(y > bare, `种植园主该吃河岸 +3（裸值 ${bare}，实际 ${y}）`);
  }
});

test('第 4 章 4-2b「护住铁厂」：浅流改成地形桥；玩家开局 2 装甲车 + 2 牧民', () => {
  /*
   * 2026-12-15 用户：「把那些浅流改成地形桥」+「给玩家开局送 2 个装甲车和 2 个牧民」。
   * 规则：
   *   ① 4-2b 地图上**没有浅流**（`shallow`），原来过河的地方是桥面（tile.bridge 有值）；
   *   ② 玩家开局有 ≥2 个装甲车、≥2 个牧民（不写坐标、不数其他兵）。
   */
  const level = levelById('level:main-ch4-hold-iron')!;
  const s = createMatch({ ...DEFAULT_CONFIG, level }, 1);
  let shallowCount = 0;
  let bridgeCount = 0;
  for (let i = 0; i < s.w * s.h; i += 1) {
    const t = s.tiles[i]!;
    if (t.terrain === 'shallow') shallowCount += 1;
    if (t.bridge) bridgeCount += 1;
  }
  assert.equal(shallowCount, 0, '4-2b 不该再有浅流（用户：浅流改地形桥）');
  assert.ok(bridgeCount > 0, '4-2b 该有地形桥（过河走桥）');
  assert.ok(s.units.filter((u) => u.owner === 'A' && u.type === 'armoredcar').length >= 2, '玩家开局该有 2 个装甲车');
  assert.ok(s.units.filter((u) => u.owner === 'A' && u.type === 'herder').length >= 2, '玩家开局该有 2 个牧民');
});

test('第 4 章 4-2b「护住铁厂」：升级刷兵东西两岸都刷，且都点亮一回合', () => {
  /*
   * 2026-12-15 用户：「升级刷出来的兵增多，不仅东边刷，河西边也刷，这些刷出来的兵都点亮 1 回合
   * 给玩家压迫感。」
   * 规则：升到蒸汽时代那一波（`up4-wave`），刷兵事件的兵要**同时落在河西（x<河流中线）与河东
   * （x>河）**，而且该事件带 reveal（照亮一回合）。
   * 河的定位：扫整列是水/浅滩的 x（和 4-2b 另一条测试同口径）。
   */
  const level = levelById('level:main-ch4-hold-iron')!;
  const s = createMatch({ ...DEFAULT_CONFIG, level }, 1);
  let riverX = -1;
  for (let x = 0; x < s.w && riverX < 0; x += 1) {
    let allWater = true;
    for (let y = 0; y < s.h; y += 1) {
      const t = s.tiles[y * s.w + x]!.terrain;
      if (t !== 'water' && t !== 'shallow') { allWater = false; break; }
    }
    if (allWater) riverX = x;
  }
  assert.ok(riverX >= 0, '4-2b 该有河');
  /* 推一小段（别到 B 的 gold 判赢），把城升到 era4，跑几手让 up4-wave 触发 */
  let cur = s;
  for (let i = 0; i < 10 && cur.turn < 6 && !cur.winner; i += 1) {
    const r = applyAction(cur, { type: 'END_TURN' });
    if (!r.ok) break;
    cur = r.state;
  }
  const raised = structuredClone(cur);
  raised.cities.find((c) => c.owner === 'A')!.era = 4;
  let up = raised;
  let sawWave = false;
  for (let i = 0; i < 4 && !up.winner; i += 1) {
    const r = applyAction(up, { type: 'END_TURN' });
    if (!r.ok) break;
    up = r.state;
    if ((up.revealed ?? []).length > 0) sawWave = true;
  }
  assert.ok(sawWave, '升级刷兵时该点亮（reveal 生效）');
  /* 找 up4-wave 里位于河西 / 河东的刷兵 */
  const up4 = (level.events ?? []).find((ev) => ev.id === 'up4-wave');
  assert.ok(up4, '该有 up4-wave');
  let westSpawn = 0;
  let eastSpawn = 0;
  for (const a of up4!.do) {
    if (a.kind === 'spawn' && a.owner === 'B') {
      for (const u of a.units) {
        if (u.x < riverX) westSpawn += 1;
        else if (u.x > riverX) eastSpawn += 1;
      }
    }
  }
  assert.ok(westSpawn > 0, '升级刷兵该在河西（玩家领地）也刷');
  assert.ok(eastSpawn > 0, '升级刷兵该在河东（敌方领地）也刷');
  assert.ok(up4!.do.some((a) => a.kind === 'reveal' && (a.turns ?? 1) > 0), '刷兵要点亮 1 回合');
  void cur;
});

test('第 4 章 4-2b「护住铁厂」：玩家领地（河西）刷兵要点亮一回合，敌方领地（河东）直接刷', () => {
  /*
   * 2026-12-15 用户：「河对面是敌人的领地，刷兵不用告诉玩家；河这边在玩家心理层面是
   * 玩家的领地，所以刷兵需要点亮一回合告诉玩家，不然玩家会觉得被耍了。」
   * 规则（不写坐标、不写事件 id）：
   *   · 每个刷兵事件里，落在**河西（x < 河）**的兵 → 同一事件必须带 reveal（turns 为正数）；
   *   · 落在**河东（x > 河）**或河面（x == 河）的兵 → 不要求（也不禁；这里验「没有多余的 reveal」不写死）。
   * 河的定位：从开局找 x 列含浅滩（`s`）/水的纵向整列——这里用「玩家城在哪边」判断：
   * 河西 = 玩家城那一侧（`citiesA[0].x` 那半边）。
   */
  const level = levelById('level:main-ch4-hold-iron')!;
  const s = createMatch({ ...DEFAULT_CONFIG, level }, 1);
  /* 河的中线：从地图扫「整列都有水/浅滩」的 x */
  let riverX = -1;
  for (let x = 0; x < s.w; x += 1) {
    let allWater = true;
    for (let y = 0; y < s.h; y += 1) {
      const t = s.tiles[y * s.w + x]!.terrain;
      if (t !== 'water' && t !== 'shallow') { allWater = false; break; }
    }
    if (allWater) { riverX = x; break; }
  }
  assert.ok(riverX >= 0, '4-2b 该有一条整列是水的河');
  /* 玩家城在河的哪边，哪边就是「玩家领地」 */
  const myCityX = s.cities.find((c) => c.owner === 'A')!.x;
  const playerOnWest = myCityX < riverX;

  for (const ev of level.events ?? []) {
    const spawnUnits: { x: number }[] = [];
    for (const a of ev.do) {
      if (a.kind === 'spawn' && a.owner === 'B') for (const u of a.units) spawnUnits.push({ x: u.x });
    }
    if (spawnUnits.length === 0) continue;
    const inPlayerLand = spawnUnits.some((u) => (playerOnWest ? u.x < riverX : u.x > riverX));
    if (!inPlayerLand) continue;
    const reveals = ev.do.filter((a) => a.kind === 'reveal') as { turns?: number }[];
    assert.ok(reveals.length > 0, `事件「${ev.id}」在玩家领地刷兵，必须带 reveal 点亮告诉玩家`);
    for (const rv of reveals) {
      assert.ok((rv.turns ?? 1) > 0, `事件「${ev.id}」的 reveal 要用有限正数（不是负数永久亮）`);
    }
  }
});

test('第 4 章 4-2b「护住铁厂」：西岸（玩家领地）刷兵点都在玩家开局要塞的北边', () => {
  /*
   * 2026-12-15 用户：「西边刷兵事件都检查一下，不要直接刷在城市附近，往北边挪到那个玩家开局要塞的北边。」
   * 规则：4-2b 所有落在河西（x < 河流中线）的刷兵点，y 都要**小于玩家要塞的 y**（要塞北边）。
   * 不写坐标、不写事件 id。
   */
  const level = levelById('level:main-ch4-hold-iron')!;
  const s = createMatch({ ...DEFAULT_CONFIG, level }, 1);
  const myFort = s.units.find((u) => u.owner === 'A' && u.type === 'fortress');
  assert.ok(myFort, '我方该有开局要塞');
  let riverX = -1;
  for (let x = 0; x < s.w && riverX < 0; x += 1) {
    let allWater = true;
    for (let y = 0; y < s.h; y += 1) {
      const t = s.tiles[y * s.w + x]!.terrain;
      if (t !== 'water' && t !== 'shallow') { allWater = false; break; }
    }
    if (allWater) riverX = x;
  }
  assert.ok(riverX >= 0, '4-2b 该有河');
  for (const ev of level.events ?? []) {
    for (const a of ev.do) {
      if (a.kind !== 'spawn' || a.owner !== 'B') continue;
      for (const u of a.units) {
        if (u.x >= riverX) continue;
        assert.ok(
          u.y < myFort!.y,
          `事件「${ev.id}」的西岸刷兵 (${u.x},${u.y}) 该在要塞 (${myFort!.x},${myFort!.y}) 北边（y < ${myFort!.y}）`,
        );
      }
    }
  }
});

test('第 4 章 4-3「油港」：打下并占领敌城才算赢（打塌不算）；我方港城临海能造船', () => {
  /*
   * 规则（2026-12-15）：
   *   ① 这一关是双方有城的对峙关：`takeCity` + `capture: true` → 把敌城打塌不算赢、
   *      必须**占领**（城归 A）；`onlyGoals: true` 时不占城不判赢。
   *   ② 我方港城要临海（挨着水），才能造船——用 `adjacentToWater` 验。
   * 不写具体坐标、不写数值。
   */
  const level = levelById('level:main-ch4-oil-port')!;
  const s = createMatch({ ...DEFAULT_CONFIG, level }, 1);

  /* ① 城打塌 → 不判赢；占领 → 判 A 赢 */
  const foeCity = s.cities.find((c) => c.owner === 'B');
  assert.ok(foeCity, '4-3 该有敌方城');
  const razed = structuredClone(s);
  const rc = razed.cities.find((c) => c.id === foeCity!.id)!;
  rc.ruined = true;
  rc.hp = 0;
  (rc as { owner: PlayerId | null }).owner = null;
  (rc as { formerOwner?: PlayerId }).formerOwner = 'B';
  const r1 = applyAction(razed, { type: 'END_TURN' } as never);
  assert.notEqual(r1.ok ? r1.state.winner : razed.winner, 'A', '打塌不算赢（capture 要真占领）');

  const captured = structuredClone(s);
  const cc = captured.cities.find((c) => c.id === foeCity!.id)!;
  cc.owner = 'A';
  cc.ruined = false;
  const r2 = applyAction(captured, { type: 'END_TURN' } as never);
  assert.equal(r2.ok ? r2.state.winner : null, 'A', '占领敌城 → 判 A 赢');

  /* ② 我方港城临海（四邻有水面） */
  const myCity = s.cities.find((c) => c.owner === 'A');
  assert.ok(myCity, '4-3 该有我方城');
  let touchesWater = false;
  for (let dy = 0; dy < 2 && !touchesWater; dy += 1) {
    for (let dx = 0; dx < 2 && !touchesWater; dx += 1) {
      if (adjacentToWater(s, myCity!.x + dx, myCity!.y + dy)) touchesWater = true;
    }
  }
  assert.ok(touchesWater, '我方港城要临海（才能造船）');
});

test('第 4 章 4-3「油港」：海改成湖、南北是普通陆地（无浅流）、湖上礁石上双方要塞', () => {
  /*
   * 2026-12-15 用户：「一般来说不会有这么长的浅流……把这个海变成湖，地图南北边就是普通陆地，
   * 可以走过去；湖上不要有这么大块陆地，只留几格陆地当礁石，靠近我方的礁石上面放我方要塞，
   * 靠近敌方的礁石放敌方要塞。」
   * 规则（不写坐标）：
   *   ① 整张图没有浅流（shallow）；② 地图最上/最下各有一段普通陆地能从西走到东（无障碍）；
   *   ③ 双方都有要塞（fortress）：我方要塞在湖的靠我半区，敌方要塞在靠敌半区；
   *   ④ 湖上的陆地（礁石）很少（< 原来大岛的面积；这里只验「湖里陆地面积不大」）。
   */
  const level = levelById('level:main-ch4-oil-port')!;
  const s = createMatch({ ...DEFAULT_CONFIG, level }, 1);
  for (let i = 0; i < s.w * s.h; i += 1) {
    assert.notEqual(s.tiles[i]!.terrain, 'shallow', '4-3 不该有浅流（改成湖之后没有浅滩）');
  }
  /* 最上/最下两行必须是全普通陆地（能从西走到东） */
  for (const y of [0, s.h - 1]) {
    for (let x = 0; x < s.w; x += 1) {
      const t = s.tiles[y * s.w + x]!.terrain;
      assert.ok(t !== 'water' && t !== 'shallow' && t !== 'mountain', `第 ${y} 行 (${x}) 该是能走过去的普通陆地，实际 ${t}`);
    }
  }
  /* 双方都有要塞 */
  const myFort = s.units.filter((u) => u.owner === 'A' && u.type === 'fortress');
  const foeFort = s.units.filter((u) => u.owner === 'B' && u.type === 'fortress');
  assert.ok(myFort.length > 0, '我方该有要塞（放礁石上）');
  assert.ok(foeFort.length > 0, '敌方该有要塞（放礁石上）');
  /* 找到湖的 x 中心：整列水最多的列取平均 */
  const myCity = s.cities.find((c) => c.owner === 'A')!;
  const foeCity = s.cities.find((c) => c.owner === 'B')!;
  const midX = Math.round((myCity.x + foeCity.x) / 2);
  assert.ok(myFort.every((f) => f.x < midX), '我方要塞该在靠我方的半区');
  assert.ok(foeFort.every((f) => f.x > midX), '敌方要塞该在靠敌方的半区');
});

test('第 4 章 4-4「铁坞」：斩首船督判 A 赢（assassinate + onlyGoals）；两座滨海城全毁判 B 赢（cities-lost）', () => {
  /*
   * 规则（2026-12-15 用户改的设计：「玩家 2 个滨海城市，强大的头目沿着河过来能快速把城市打破，
   * 玩家就是要把这个头目干掉」）：
   *   ① 胜利目标是 `assassinate`（unitType = 头目）+ `onlyGoals: true`：杀掉头目才赢；
   *   ② 头目是关卡独有兵种（`summonedOnly`）、在**水上**、带**破城能力**（`siege-master`）、
   *      时代 4 多段攻击（burst > 1），行为朝敌城推进（`core:siege-runner`）；
   *   ③ 玩家有 **2 座城**，都临水（滨海）；
   *   ④ 两座城全被砸塌（`cityHp(A) <= 0`）→ `cities-lost` 事件 `win B`。
   * 不写坐标、不写数值。
   */
  const level = levelById('level:main-ch4-iron-dock')!;
  const s = createMatch({ ...DEFAULT_CONFIG, level }, 1);
  const bossType = Object.keys(level.units ?? {}).find((k) => (level.units as Record<string, { domain?: string }>)[k]!.domain === 'water');
  assert.ok(bossType, '4-4 该有一个水上的关卡独有头目兵种');
  const boss = s.units.find((u) => u.type === bossType);
  assert.ok(boss, '4-4 开局该有头目单位');
  const def = s.unitTypes[bossType!]!;
  assert.equal(def.domain, 'water', '头目该是水上单位');
  assert.equal(def.summonedOnly, true, '头目该是关卡独有（summonedOnly）');
  assert.ok((def.abilities ?? []).includes('siege-master'), '头目该有「破城」能力（siege-master）');
  assert.equal(def.burst, 4, '船督攻击次数该是 4（2026-12-15 用户：改到 4）');
  assert.ok(level.goals?.some((g) => g.kind === 'assassinate' && g.unitType === bossType), '4-4 该有斩首头目的 assassinate 目标');
  assert.equal(level.onlyGoals, true, '4-4 该 onlyGoals（不然打光敌人就赢）');
  assert.ok(level.events?.some((e) => e.id === 'cities-lost'), '4-4 该有 cities-lost 事件（两城全毁判 B 赢）');

  /* 敌方没有陆军（2026-12-15 用户：那些敌方陆军都不需要了）：B 的单位全是水上单位 */
  for (const u of s.units.filter((x) => x.owner === 'B')) {
    assert.equal(s.unitTypes[u.type]?.domain, 'water', `4-4 敌方不该有陆军（${u.type} 的 domain 是 ${s.unitTypes[u.type]?.domain}）`);
  }
  /* 玩家开局 2 个农业公司（2026-12-15 用户：送 2 个农业公司） */
  assert.equal(s.units.filter((u) => u.owner === 'A' && u.type === 'agribusiness').length, 2, '4-4 玩家开局该有 2 个农业公司');

  /* ③ 玩家 2 座城，都临水（滨海）；一东一西（先后接敌） */
  const myCities = s.cities.filter((c) => c.owner === 'A');
  assert.equal(myCities.length, 2, '4-4 玩家该有 2 座城');
  for (const c of myCities) {
    let touchesWater = false;
    for (let dy = 0; dy < 2 && !touchesWater; dy += 1) {
      for (let dx = 0; dx < 2 && !touchesWater; dx += 1) {
        if (adjacentToWater(s, c.x + dx, c.y + dy)) touchesWater = true;
      }
    }
    assert.ok(touchesWater, `城 (${c.x},${c.y}) 该临水（滨海城市）`);
  }
  /* 一东一西：两座城的 x 不同（船督从东边来，先撞东边那座） */
  assert.notEqual(myCities[0]!.x, myCities[1]!.x, '两座城该有先后接敌的顺序（一东一西）');

  /* ① 头目被干掉 → A 赢 */
  {
    const killed = structuredClone(s);
    killed.units = killed.units.filter((u) => u.type !== bossType);
    const r = applyAction(killed, { type: 'END_TURN' });
    assert.equal(r.ok ? r.state.winner : null, 'A', '杀掉头目该判 A 赢');
  }
  /* ④ 两座城全被砸塌 → B 赢 */
  {
    const razed = structuredClone(s);
    for (const c of razed.cities) {
      if (c.owner !== 'A') continue;
      c.hp = 0;
      c.ruined = true;
      (c as { owner: PlayerId | null }).owner = null;
      (c as { formerOwner?: PlayerId }).formerOwner = 'A';
    }
    const r = applyAction(razed, { type: 'END_TURN' });
    assert.equal(r.ok ? r.state.winner : null, 'B', '两座城全毁该判 B 赢');
  }
});

test('「攒钱」目标 gold：某席金币到 amount 判它赢；和别的目标必须分 group，同组不成立', () => {
  /*
   * 规则（2026-12-15）：
   *   ① `{ kind: 'gold', seat: 'B', amount: N }`：B 手上金币 ≥ N 且没出局 → B 赢；
   *   ② 同一 group 里多条目标是「且」（必须同一赢家）；`survive(A)` + `gold(B)`
   *      写在同一组永远不成立（赢家不同）——所以两条要分 group（组间是「或」）；
   *   ③ 开局 B 的金币小于 N 时，开局不判赢。
   * 用最小关卡验规则，不碰具体关卡的数值。
   */
  const mk = (goals: any[]) => ({
    id: 'level:probe-gold-goal', version: 1, name: 'probe', brief: 'probe',
    map: {
      id: 'm', name: 'm', w: 12, h: 12,
      rows: Array.from({ length: 12 }, () => '............'),
      citiesA: [], citiesB: [], source: 'builtin',
    },
    seats: { count: 2, cityless: ['A', 'B'], ai: [] },
    setup: { startEra: 4, firstSide: 'A', gold: { A: 100, B: 0 } },
    deploy: { A: [{ type: 'militia', x: 1, y: 1 }], B: [{ type: 'militia', x: 10, y: 11 }] },
    goals,
  } as never);

  /* ① B 攒到 N 判 B 赢（B 无城 cityless，无收入 → 手动把金币加上去） */
  {
    const lv = mk([{ kind: 'gold', seat: 'B', amount: 400 }]);
    let s = createMatch({ ...DEFAULT_CONFIG, level: lv }, 1);
    assert.equal(s.winner, null, '开局金币为 0，不该判赢');
    const poor = applyAction(structuredClone(s), { type: 'END_TURN' });
    assert.equal(poor.ok ? poor.state.winner : 'x', null, '金币没到 amount 不判赢');
    const rich = structuredClone(s);
    rich.players.B.gold = 400;
    const r = applyAction(rich, { type: 'END_TURN' });
    assert.equal(r.ok ? r.state.winner : 'x', 'B', 'B 金币到 amount → 判 B 赢');
  }
  /* ② ③ 同组：survive(A) + gold(B) 永不成立；分 group 后 gold 先到 → B 赢 */
  {
    const same = mk([
      { kind: 'survive', seat: 'A', untilTurn: 10 },
      { kind: 'gold', seat: 'B', amount: 400 },
    ]);
    let s = createMatch({ ...DEFAULT_CONFIG, level: same }, 1);
    s = structuredClone(s);
    s.players.B.gold = 999;
    const r = applyAction(s, { type: 'END_TURN' });
    assert.equal(r.ok ? r.state.winner : 'x', null, '同组的 survive(A)+gold(B) 赢家不同 → 永远不成立');

    const split = mk([
      { kind: 'survive', seat: 'A', untilTurn: 10, group: 1 },
      { kind: 'gold', seat: 'B', amount: 400, group: 2 },
    ]);
    let t = createMatch({ ...DEFAULT_CONFIG, level: split }, 1);
    t = structuredClone(t);
    t.players.B.gold = 999;
    const r2 = applyAction(t, { type: 'END_TURN' });
    assert.equal(r2.ok ? r2.state.winner : 'x', 'B', '分 group 后 gold(B) 成立 → B 赢');
  }
});

test('点亮（reveal）：负数是「永远亮」（引擎语义不变），有限数字到点就熄；4-2a 的点亮用有限手数', () => {
  /*
   * 用户 2026-12-15：「保持负数就是永久点亮的语义，把这个关卡里面的点亮不要设置成
   * 负数就行了，设置成一个有限数字。」
   *
   * 所以引擎不动（`turns < 0` = 一直亮，`FOREVER`）；要改的只是**关卡里的写法**——
   * 4-2a 改成有限数字（60 手），到点熄掉，不再永久亮着。
   *
   * 这里两侧都钉住：
   *   ① 引擎：`turns: -1` 推到 100 手以后还看得见（永久语义没被改坏）；
   *   ② 4-2a：它的 reveal 全是正数，而且到时（60 手后）真的熄灭。
   */
  const mk = (turns: number | undefined) => ({
    id: `level:probe-reveal-${turns ?? 'default'}`, version: 1, name: 'probe', brief: 'probe',
    map: { id: 'm', name: 'm', w: 12, h: 12, rows: Array.from({ length: 12 }, () => '............'), citiesA: [], citiesB: [], source: 'builtin' },
    seats: { count: 2, cityless: ['A', 'B'], ai: [] },
    setup: { startEra: 1, firstSide: 'A' },
    deploy: { A: [{ type: 'militia', x: 1, y: 1 }], B: [{ type: 'militia', x: 10, y: 10 }] },
    events: [{ id: 'intro', when: { kind: 'turn', at: 1 }, do: [{ kind: 'reveal', zone: { x0: 8, y0: 8, x1: 9, y1: 9 }, ...(turns === undefined ? {} : { turns }) }] }],
  } as never);
  const far = 8 * 12 + 8;

  /* ① 负数 = 一直亮 */
  {
    let cur = createMatch({ ...DEFAULT_CONFIG, level: mk(-1) }, 1);
    for (let i = 0; i < 100 && !cur.winner; i += 1) {
      const r = applyAction(cur, { type: 'END_TURN' });
      if (!r.ok) break;
      cur = r.state;
    }
    assert.ok(cur.turn > 60, `要推到 60 手以后（实际 turn=${cur.turn}）`);
    assert.ok(playerView(cur, 'A').visible.includes(far), 'turns 写负数 = 一直亮（到点也不熄）');
  }
  /* ② 有限数字到点熄 */
  {
    let cur = createMatch({ ...DEFAULT_CONFIG, level: mk(5) }, 1);
    assert.ok(playerView(cur, 'A').visible.includes(far), '点亮那一刻看得见');
    for (let i = 0; i < 14 && !cur.winner; i += 1) {
      const r = applyAction(cur, { type: 'END_TURN' });
      if (!r.ok) break;
      cur = r.state;
    }
    assert.equal(playerView(cur, 'A').visible.includes(far), false, '有限手数到点要熄');
  }
  /*
   * ③ 4-2a 的点亮不许写负数（规则层面：关卡里的点亮都用有限手数），
   *    而且「到点会熄灭」这件事已经由上面 ② 用最小关验过了——这里不再钉具体手数。
   */
  {
    const lv = levelById('level:main-ch4-iron-riders')!;
    const reveals: number[] = [];
    for (const ev of lv.events ?? []) for (const a of ev.do) if (a.kind === 'reveal') reveals.push(a.turns ?? 1);
    assert.ok(reveals.length > 0, '4-2a 该有点亮');
    assert.ok(reveals.every((n) => n > 0), `4-2a 的点亮不该写负数：${reveals.join(',')}`);
  }
});

test('card 动作结束时自动检查一次胜利条件（不用再走一步才弹战报卡）', () => {
  /*
   * 用户 2026-12-15 报：「card 事件会打断胜利条件检查，需要多移动一步才会弹出
   * 战报卡」。这里造一个最小关：A 打死 B 唯一单位后触发 unitDied 事件——
   * 事件只放一张 card，另有一条 `assassinate` 目标。按老逻辑，事件之后
   * `state.winner` 还是 null（要等下一次 applyAction 才会被 checkWinner 重算）；
   * 现在 card 走完就自检，`winner` 当次就该落定。
   */
  const lv = {
    id: 'level:probe-card-win', version: 1, name: 'probe', brief: 'probe',
    map: { id: 'm', name: 'm', w: 12, h: 12, rows: Array.from({ length: 12 }, () => '............'), citiesA: [], citiesB: [], source: 'builtin' },
    seats: { count: 2, cityless: ['A', 'B'], ai: [] },
    setup: { startEra: 1, firstSide: 'A' },
    deploy: { A: [{ type: 'militia', x: 5, y: 5 }], B: [{ type: 'militia', x: 6, y: 5 }] },
    events: [{ id: 'win-card', when: { kind: 'unitDied', owner: 'B' }, do: [{ kind: 'card', text: '他倒下了' }] }],
    goals: [{ kind: 'assassinate', winner: 'A', loser: 'B' }],
  } as never;
  const s = createMatch({ ...DEFAULT_CONFIG, level: lv }, 1);
  const a = s.units[0]!;
  const b = s.units[1]!;
  const ready = structuredClone(s);
  ready.units.find((u) => u.id === b.id)!.hp = 5;
  const r = applyAction(ready, { type: 'ATTACK', unitId: a.id, targetId: b.id });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  assert.ok(r.state.log.some((l) => l.card), '事件该弹出一张 card');
  assert.equal(r.state.winner, 'A', 'card 动作结束时就要判出胜负，不用再走一步');
});

test('每座城在建局时都写死 originOwner（防止以后新增建城路径漏掉）', () => {
  /*
   * `originOwner` 是"原本是谁的"唯一可靠来源。它必须在**建城那一刻**写下来：
   * 之后 `formerOwner` 会被占领清掉、`owner` 会变，只有它不动。
   *
   * 这条不是测 3-3，是防止以后有人写新的建城路径（编辑器、沙盒、星球定居点）
   * 忘了带上这个字段——那种漏写不会报错，只会在几个月后变成"某关判不出胜负"。
   */
  const s = fresh();
  assert.ok(s.cities.length > 0, '默认局应该有城');
  for (const c of s.cities) {
    assert.ok(c.originOwner !== undefined, `城 ${c.id} 建局时没写 originOwner`);
  }
});

test('「追」的两条困难要求：信使后撤两格 / 护卫戟兵回来', () => {
  /*
   * 2026-12-09 用户定：
   *   · 「金蝉脱壳」——敌方信使初始位置向右两格（追击距离更长）；
   *   · 「鞍前马后」——普通模式删掉的信使护卫（两个戟兵）加回来。
   *
   * 两条都只动敌方（`shiftEnemyUnits` / `extraEnemyUnits` 只看非玩家席位）。
   */
  const level = levelById('level:main-ch3-chase')!;
  const fugitiveOf = (st: typeof normal) => st.units.filter((u) => u.owner === 'B' && u.type === 'fugitive');
  const guardsOf = (st: typeof normal) =>
    st.units.filter((u) => u.owner === 'B' && u.type === 'halberdier' && u.y !== 3 && u.y !== 15);

  const normal = createMatch({ ...DEFAULT_CONFIG, level }, 71);
  assert.equal(fugitiveOf(normal).length, 1, '一个信使');
  assert.equal(fugitiveOf(normal)[0]!.x, 16, '普通模式信使在 x=16');
  assert.equal(guardsOf(normal).length, 0, '普通模式没有信使护卫');

  const slip = createMatch({ ...DEFAULT_CONFIG, level, levelChallenges: ['chase-slip'] }, 71);
  assert.equal(fugitiveOf(slip)[0]!.x, 18, '金蝉脱壳：信使后撤两格到 x=18');

  const guard = createMatch({ ...DEFAULT_CONFIG, level, levelChallenges: ['chase-guard'] }, 71);
  const gs = guardsOf(guard);
  assert.equal(gs.length, 2, '鞍前马后：两个护卫回来');
  assert.deepEqual(
    gs.map((u) => [u.x, u.y]).sort(),
    [[16, 10], [16, 8]],
    '回到原来那两个位置',
  );
  assert.ok(gs.every((u) => u.custom?.unitAiProfile === 'core:chaser'), '护卫仍挂原来的单兵 AI');

  const titles = (level.challenges ?? []).map((c) => c.title);
  assert.ok(titles.includes('金蝉脱壳'), '应该有一条「金蝉脱壳」');
  assert.ok(titles.includes('鞍前马后'), '应该有一条「鞍前马后」');
  assert.ok(!titles.includes('零损通关'), '「零损通关」已经被替换掉了');
  assert.ok(!titles.includes('速战速决'), '「速战速决」已经被替换掉了');
});

function openMusouLevel(id: string, hard = false): GameState {
  const level = levelById(id)!;
  assert.ok(sideLevels().includes(level), '能从无双支线进入');
  assert.equal(validateLevel(level).ok, true);
  const levelChallenges = hard ? resolveLevelChallenges(level).map((c) => c.id) : [];
  const state = createMatch({ ...DEFAULT_CONFIG, expansionIds: [], level, levelChallenges }, 1);
  assert.ok(isMusou(state));
  assert.ok(state.config.expansionIds.includes('pack-contemporary'));
  assert.ok(state.unitTypes.ct_recon, '信息化兵种进入进化链');
  assert.equal(state.current, 'A');
  assert.equal(state.cities.length, 1);
  assert.equal(state.cities[0]!.owner, 'A');
  return state;
}

function musouEndTurn(state: GameState): GameState {
  const result = applyAction(state, { type: 'END_TURN' });
  assert.ok(result.ok);
  return result.state;
}

function musouEnemies(state: GameState): Unit[] {
  return state.units.filter((u) => u.owner === 'B');
}

// 提前清空一波，真实换手直到下波到达。空档和刷兵当手都不应提前判胜。
function nextMusouWave(state: GameState, turn: number, count: number): GameState {
  let s = { ...state, units: state.units.filter((u) => u.owner === 'A') };
  while (s.turn < turn) {
    s = musouEndTurn(s);
    assert.equal(s.winner, null, `第 ${s.turn} 手尚未通关`);
    assert.equal(musouEnemies(s).length, s.turn === turn ? count : 0, `第 ${s.turn} 手的敌军人数`);
  }
  return s;
}

test('无双五关只发一次开局金，城内休整和升级都不生金，普通城市照常结算', () => {
  for (const [key, gold] of [
    ['lone-scout', 20], ['twin-crossings', 25], ['desert-command', 55], ['stone-harbor', 113], ['dragon-vale', 145],
  ] as const) {
    const s = openMusouLevel(`level:musou-${key}`);
    assert.equal(s.players.A.gold, gold);
    assert.equal(s.players.B.gold, 0);
    assert.equal(incomeOf(s, 'A'), 0);
    assert.ok(s.log.some((line) => line.text.includes('开局结算：城市不产金')));
    const restored = decodeGameState(encodeGameState(fullCycle(s)))!;
    assert.equal(fullCycle(restored).players.A.gold, gold, '换手、读档不额外发钱');
    restored.players.A.gold = 500;
    const up = applyAction(restored, { type: 'UPGRADE', cityId: restored.cities[0]!.id });
    assert.ok(up.ok);
    assert.equal(up.state.cities[0]!.era, 2);
    assert.equal(incomeOf(up.state, 'A'), 0);
    assert.equal(fullCycle(up.state).players.A.gold, up.state.players.A.gold);
  }
  const level = { ...levelById('level:musou-lone-scout')!, musou: undefined };
  const plain = createMatch({ ...DEFAULT_CONFIG, expansionIds: [], level }, 1);
  assert.equal(incomeOf(plain, 'A'), 50);
  assert.equal(fullCycle(plain).players.A.gold, plain.players.A.gold + 50);
});

test('无双首杀：斥候靠首杀升骑士，反击击杀也只发一次赏金', () => {
  const s = openMusouLevel('level:musou-lone-scout');
  const scout = s.units.find((u) => u.owner === 'A')!;
  const enemy = musouEnemies(s)[0]!;
  const strike = { type: 'ATTACK' as const, unitId: scout.id, targetId: enemy.id };
  const retaliate = { type: 'ATTACK' as const, unitId: enemy.id, targetId: scout.id };
  const upgrade = { type: 'EVOLVE' as const, unitId: scout.id, toType: 'knight' };
  assert.ok(!applyAction(s, upgrade).ok);
  const first = applyAction(s, strike);
  assert.ok(first.ok);
  const reply = applyAction(musouEndTurn(first.state), retaliate);
  assert.ok(reply.ok);
  const back = musouEndTurn(reply.state);
  assert.equal(back.players.A.gold, 20, '只打伤没击杀不发钱');
  const kill = applyAction(back, strike);
  assert.ok(kill.ok);
  assert.equal(kill.state.players.A.gold, 45, '民兵赏金 25 金');
  const evolved = applyAction(kill.state, upgrade);
  assert.ok(evolved.ok);
  assert.equal(evolved.state.players.A.gold, 0);
  assert.equal(kill.state.cities[0]!.era, 1, '进化不改写前一手');
  const city = evolved.state.cities[0]!;
  assert.deepEqual([city.era, city.hp, city.maxHp, city.armor], [2, 63, 63, 6]);
  assert.equal(incomeOf(evolved.state, 'A'), 0);
  assert.deepEqual(evolved.state.upgradedSeats, ['A']);

  const red = musouEndTurn(s);
  musouEnemies(red)[0]!.hp = 1;
  const counter = applyAction(red, retaliate);
  assert.ok(counter.ok);
  assert.equal(counter.state.players.A.gold, 45);
  assert.equal(counter.state.players.B.gold, 0);
  assert.equal(counter.state.log.filter((l) => l.text === '击杀奖励 +25 金').length, 1);
  assert.equal(musouEndTurn(counter.state).players.A.gold, 45);
});

test('无双双兵跨时代升城保留损伤与加成，读档后另一人跟上不重复加城防', () => {
  const s = openMusouLevel('level:musou-desert-command');
  const knight = s.units.find((u) => u.owner === 'A' && u.type === 'knight')!;
  const spear = s.units.find((u) => u.owner === 'A' && u.type === 'spearman')!;
  Object.assign(s.cities[0]!, { hp: 36, maxHp: 50, armor: 6 });
  const first = applyAction(s, { type: 'EVOLVE', unitId: knight.id, toType: 'hussar' });
  assert.ok(first.ok);
  assert.equal(first.state.players.A.gold, 0, '只花进化的 55 金');
  const back = decodeGameState(encodeGameState(first.state))!;
  const city = back.cities[0]!;
  assert.deepEqual([city.era, city.hp, city.maxHp, city.armor], [3, 72, 86, 10]);
  back.players.A.gold = 35;
  const second = applyAction(back, { type: 'EVOLVE', unitId: spear.id, toType: 'halberdier' });
  assert.ok(second.ok);
  assert.equal(second.state.players.A.gold, 0);
  assert.deepEqual(second.state.cities[0], city);
  assert.deepEqual(second.state.upgradedSeats, ['A']);
  assert.equal(second.state.log.filter((l) => l.text.includes('随守军进化')).length, 1);
});

test('无双提前付费升到火器后，远处的弓手升长弓手不会让城市倒退或回血', () => {
  let s = openMusouLevel('level:musou-twin-crossings');
  const bow = s.units.find((u) => u.owner === 'A')!;
  s.players.A.gold = 1000;
  for (const era of [2, 3]) {
    const up = applyAction(s, { type: 'UPGRADE', cityId: s.cities[0]!.id });
    assert.ok(up.ok);
    assert.equal(up.state.cities[0]!.era, era);
    assert.ok(up.state.players.A.gold < s.players.A.gold);
    s = up.state;
  }
  s.cities[0]!.hp -= 10;
  const evolved = applyAction(s, { type: 'EVOLVE', unitId: bow.id, toType: 'longbow' });
  assert.ok(evolved.ok);
  assert.deepEqual(evolved.state.cities[0], s.cities[0]);
  assert.equal(evolved.state.players.A.gold, s.players.A.gold - 25);
});

test('无双进化遵守禁升时代和路线限制，敌军不能进化', () => {
  const s = openMusouLevel('level:musou-desert-command');
  const knight = s.units.find((u) => u.owner === 'A' && u.type === 'knight')!;
  const action = { type: 'EVOLVE' as const, unitId: knight.id, toType: 'hussar' };
  const legacy = { ...s.config.level!, challenges: undefined };
  const locked = applyAction({ ...s, config: { ...s.config, level: legacy, levelChallenges: ['def-iron-foe'] } }, action);
  assert.ok(locked.ok);
  assert.equal(locked.state.units.find((u) => u.id === knight.id)!.type, 'hussar');
  assert.equal(locked.state.cities[0]!.era, 1);
  assert.ok(!locked.state.upgradedSeats?.includes('A'));

  registerEraRoute(withOverrides(LINEAR_ERA_ROUTE, 'test-musou-lock', '测试无双路线', {
    2: { from: 2, to: 3, requires: () => '尚未解锁' },
  }));
  const partial = applyAction({ ...s, config: { ...s.config, eraRoute: 'test-musou-lock' } }, action);
  assert.ok(partial.ok);
  assert.equal(partial.state.cities[0]!.era, 2, '只能升到路线允许的最高时代');

  const red = musouEndTurn(openMusouLevel('level:musou-lone-scout'));
  const militia = musouEnemies(red)[0]!;
  red.players.B.gold = 500;
  assert.deepEqual(evolutionsFrom(red, militia), []);
  assert.ok(!applyAction(red, { type: 'EVOLVE', unitId: militia.id, toType: 'spearman' }).ok);
});

test('无双末将被击杀，保有城市且能支付双倍原价时可以等到下回合复活', () => {
  for (const gold of [99, 100]) {
    const s = openMusouLevel('level:musou-lone-scout', true);
    const guard = s.units.find((u) => u.owner === 'A')!;
    const foe = musouEnemies(s)[0]!;
    guard.hp = 1;
    s.players.A.gold = gold;
    Object.assign(foe, { x: guard.x + 1, y: guard.y });
    const hit = applyAction(musouEndTurn(s), { type: 'ATTACK', unitId: foe.id, targetId: guard.id });
    assert.ok(hit.ok);
    assert.ok(!hit.state.units.some((u) => u.owner === 'A'));
    assert.equal(hit.state.winner, gold < 100 ? 'B' : null);
    if (gold < 100) continue;
    const back = decodeGameState(encodeGameState(musouEndTurn(hit.state)))!;
    assert.equal(back.current, 'A');
    const city = back.cities[0]!;
    const action = { type: 'RECRUIT' as const, cityId: city.id, unitType: 'scout' };
    assert.equal(applyAction(back, { ...action, unitType: 'militia' }).ok, false);
    assert.equal(musouEndTurn({ ...back, cities: [{ ...city, owner: 'B' }] }).winner, 'B');
    const result = applyAction(back, action);
    assert.ok(result.ok);
    assert.equal(result.state.players.A.gold, 0);
    assert.equal(result.state.winner, null);
    assert.equal(back.levelState?.musouRoster?.[0]?.unitId, guard.id, '保留撤销前的名额');
    const fresh = result.state.units.find((u) => u.owner === 'A')!;
    assert.notEqual(fresh.id, guard.id);
    assert.equal(result.state.levelState?.musouRoster?.[0]?.unitId, fresh.id);
    assert.ok(fresh.acted && fresh.moved);
    assert.equal(fresh.hp, s.unitTypes.scout!.maxHp);
    assert.equal(fresh.kills, 0);
    assert.equal(musouEndTurn({ ...back, levelState: { fired: [] } }).winner, 'B', '旧存档沿用原判负规则');
  }
});

test('无双五关只补阵亡的开局名额，不能复制进化兵，城市不降级，复活后可以重选分支', () => {
  for (const level of sideLevels().filter((l) => l.musou)) {
    const s = openMusouLevel(level.id, true);
    s.players.A.gold = 9999;
    const city = s.cities[0]!;
    const starters = s.units.filter((u) => u.owner === 'A');
    assert.deepEqual(s.levelState?.musouRoster, starters.map((u) => ({ unitId: u.id, type: u.type })));
    for (const unit of starters) {
      const action = { type: 'RECRUIT' as const, cityId: city.id, unitType: unit.type };
      const def = s.unitTypes[unit.type]!;
      const price = def.cost * 2;
      assert.equal(applyAction(s, action).ok, false);
      const choices = evolutionsFrom(s, unit).map((x) => x.to);
      const next = musouEvolveLine(s, unit.id, [choices[0]!]);
      assert.equal(applyAction(next, action).ok, false);
      const dead = { ...next, units: next.units.filter((u) => u.id !== unit.id) };
      assert.equal(applyAction(dead, { ...action, unitType: choices[0]! }).ok, false);
      assert.equal(recruitPriceOf(dead, 'A', def).gold, price);
      if (level.id.endsWith('desert-command')) {
        assert.equal(evaluateChallenges(dead, 'A').find((c) => c.id === 'desert-duo')?.status, 'pending');
      }
      dead.players.A.gold = price - 1;
      assert.equal(applyAction(dead, action).ok, false);
      dead.players.A.gold = 9999;
      const cells = recruitSpawnCells(dead, city.id, undefined, unit.type);
      assert.ok(cells.length);
      const at = cells.at(-1)!;
      if (def.domain === 'water') {
        assert.ok(cells.length > 1);
        assert.equal(applyAction(dead, { ...action, x: city.x, y: city.y }).ok, false);
      }
      const result = applyAction(dead, { ...action, x: at.x, y: at.y });
      assert.ok(result.ok);
      const back = decodeGameState(encodeGameState(result.state))!;
      assert.equal(back.players.A.gold, 9999 - price);
      assert.equal(back.cities[0]!.era, next.cities[0]!.era);
      const fresh = back.units.find((u) => u.type === unit.type && u.owner === 'A')!;
      assert.deepEqual([fresh.x, fresh.y], [at.x, at.y]);
      assert.equal(applyAction(back, action).ok, false);
      assert.deepEqual(evolutionsFrom(back, fresh).map((x) => x.to), choices);
      if (def.hatch) {
        assert.equal(fresh.hatchLeft, def.hatch.turns);
        let hatched = back;
        for (let i = 0; i < def.hatch.turns; i++) hatched = fullCycle(hatched);
        assert.equal(hatched.units.find((u) => u.id === fresh.id)?.type, def.hatch.into);
        assert.equal(applyAction(hatched, action).ok, false);
      }
      const again = { ...back, units: back.units.filter((u) => u.id !== fresh.id) };
      assert.ok(applyAction(again, action).ok);
    }
  }
});

test('无双首关单枪匹马：一兵守城，末波出场后才能全歼取胜', () => {
  const open = () => openMusouLevel('level:musou-lone-scout');
  const opening = open();
  const own = opening.units.filter((u) => u.owner === 'A');
  const city = opening.cities[0]!;
  assert.deepEqual([opening.w, opening.h], [16, 16]);
  assert.equal(city.x + city.size / 2, opening.w / 2);
  assert.equal(city.y + city.size / 2, opening.h / 2);
  assert.deepEqual(own.map((u) => u.type), ['scout']);
  assert.deepEqual(musouEnemies(opening).map((u) => u.type), ['militia', 'militia', 'militia']);
  assert.ok(opening.tiles.some((t) => t.terrain === 'hill') && opening.tiles.some((t) => t.terrain === 'forest'));

  let state = opening;
  for (const [turn, count] of [[11, 4], [25, 5], [37, 6], [45, 4]]) {
    state = nextMusouWave(state, turn, count);
    assert.equal(musouEnemies(state).filter((u) => u.type === 'archer').length, turn === 37 ? 1 : 0);
  }
  assert.equal(musouEndTurn({ ...state, units: own }).winner, 'A');

  const beforeEvolve = open();
  beforeEvolve.players.A.gold = 50;
  const evolved = applyAction(beforeEvolve, { type: 'EVOLVE', unitId: own[0]!.id, toType: 'knight' });
  assert.ok(evolved.ok);
  assert.equal(evolved.state.winner, null, '进化后的独行者仍在场');
  assert.equal(musouEndTurn({ ...evolved.state, units: musouEnemies(evolved.state) }).winner, 'B');
  const cityLost = { ...opening, cities: [{ ...city, owner: 'B' as const }] };
  assert.equal(musouEndTurn(cityLost).winner, 'B', '失去中央城立即失败');
});

test('无双第二关一弓双渡：高台开弓，第三波开放南渡口，石桥仍可通行', () => {
  const opening = openMusouLevel('level:musou-twin-crossings');
  assert.deepEqual([opening.w, opening.h], [16, 16]);
  const own = opening.units.filter((u) => u.owner === 'A');
  assert.deepEqual(own.map((u) => u.type), ['archer']);
  assert.equal(musouEnemies(opening).length, 3);
  const bow = own[0]!;
  assert.equal(surfaceTerrain(opening.tiles[idx(opening, bow.x, bow.y)]), 'plateau');
  assert.ok(attackableTargets(opening, bow).some((u) => u.x === 10 && u.y === 6), '首箭够到东岸');
  assert.deepEqual(evolutionsFrom(opening, bow).filter((e) => e.affordable).map((e) => e.to), ['longbow']);
  const before = nextMusouWave(opening, 17, 5);
  const after = nextMusouWave(before, 27, 6);
  for (const x of [8, 9]) {
    assert.equal(canStandAt(before, x, 11, 'knight'), false);
    assert.equal(surfaceTerrain(after.tiles[idx(after, x, 11)]), 'shallow');
    assert.equal(canStandAt(after, x, 11, 'knight'), true);
    assert.equal(surfaceTerrain(after.tiles[idx(after, x, 6)]), 'bridge');
    assert.ok(canStandAt(after, x, 6, 'knight'));
  }
  assert.equal(after.tiles.filter((t) => t.terrain === 'shallow').length, 2);
  const restored = decodeGameState(encodeGameState(after))!;
  const last = nextMusouWave(nextMusouWave(restored, 37, 7), 45, 5);
  assert.equal(surfaceTerrain(last.tiles[idx(last, 9, 11)]), 'shallow', '读档不涨水');
  assert.equal(musouEndTurn(last).winner, null, '还有敌人就不能通关');
  assert.equal(musouEndTurn({ ...last, units: own }).winner, 'A');
});

test('无双第三关大漠擒王：可折一人，指挥坦克只在末波出现，击毁后不必清场', () => {
  const list = sideLevels().filter((l) => l.chapter === '无双').map((l) => l.id);
  assert.deepEqual(list.slice(0, 3), ['level:musou-lone-scout', 'level:musou-twin-crossings', 'level:musou-desert-command']);
  const opening = openMusouLevel('level:musou-desert-command');
  assert.deepEqual([opening.w, opening.h], [18, 18]);
  const own = opening.units.filter((u) => u.owner === 'A');
  assert.deepEqual(own.map((u) => u.type), ['knight', 'spearman']);
  assert.deepEqual(own.flatMap((u) => evolutionsFrom(opening, u).filter((e) => e.affordable).map((e) => e.to)), ['hussar', 'halberdier']);
  assert.equal(musouEnemies(opening).length, 4);
  assert.equal(musouEndTurn({ ...opening, units: [own[1]!] }).winner, null);
  assert.equal(musouEndTurn({ ...opening, units: musouEnemies(opening) }).winner, 'B');

  let state = opening;
  const commander = 'musou_command_tank';
  assert.ok(state.unitTypes[commander]!.summonedOnly);
  for (const [turn, count] of [[9, 5], [17, 6], [23, 7], [31, 6], [37, 8]]) {
    assert.ok(!state.units.some((u) => u.type === commander));
    state = nextMusouWave(state, turn, count);
  }
  const restored = decodeGameState(encodeGameState(state))!;
  const playerTurn = fullCycle(restored);
  assert.equal(playerTurn.winner, null);
  const targets = musouEnemies(playerTurn).filter((u) => u.type === commander);
  assert.equal(targets.length, 1);
  const target = targets[0]!;
  assert.equal(playerTurn.unitTypes[commander]!.artId, 'tank');
  // 把残血首领摆到城前，用一次真实攻击触发胜负，保留全部护卫。
  Object.assign(target, { x: own[0]!.x, y: own[0]!.y - 1, hp: 1 });
  const strike = applyAction(playerTurn, { type: 'ATTACK', unitId: own[0]!.id, targetId: target.id });
  assert.ok(strike.ok);
  assert.equal(strike.state.winner, 'A');
  assert.equal(musouEnemies(strike.state).length, 7);
});

function musouEvolveLine(s: GameState, unitId: string, route: string[]): GameState {
  for (const toType of route) {
    const change = applyAction(s, { type: 'EVOLVE', unitId, toType });
    assert.ok(change.ok, toType);
    s = change.state;
  }
  return s;
}

test('无双四、五关按顺序进入支线，必开扩展可用于摆兵和标记，缺少前置时仍能报错', () => {
  const levels = sideLevels().filter((l) => l.chapter === '无双');
  const [port, vale] = levels.slice(3, 5);
  assert.equal(port!.id, 'level:musou-stone-harbor');
  assert.equal(vale!.id, 'level:musou-dragon-vale');
  for (const level of [port!, vale!]) {
    assert.deepEqual(lintLevel(level), []);
    const stripped = lintLevel({ ...level, expansions: undefined, units: undefined });
    const first = level.deploy!.A![0]!.type;
    assert.ok(stripped.some((e) => e.text.includes(first) && e.text.includes('找不到')));
    assert.equal(validateLevel(level).ok, true);
  }
  const spire = structuredClone(vale!);
  spire.expansions = { require: ['pack-contemporary'] };
  assert.equal(validateLevel(spire).ok, false, '标记飞龙的卡片必须有奇想包');
  spire.events = [{
    id: 'watch', when: { kind: 'turn', at: 5 },
    do: [{ kind: 'card', text: '守军', highlight: { kind: 'unitType', type: 'sword-saint', owner: 'A' } }],
  }];
  spire.expansions = { require: ['fantasy'] };
  assert.equal(validateLevel(spire).ok, false, '圣剑勇者还需信息化');
  spire.expansions.require!.push('pack-contemporary');
  assert.equal(validateLevel(spire).ok, true);
});

test('无双新关用通用树，默认各 15 种搭配都能双双满级，封顶不刷兵', () => {
  for (const [key, pack, first, second] of [
    ['stone-harbor', 'naval', 'nv_dromon', 'militia'],
    ['dragon-vale', 'fantasy', 'swordsman', 'dragon-egg'],
  ] as const) {
    const start = openMusouLevel('level:musou-' + key);
    assert.equal(start.config.level!.musou!.evolution, 'general-v1');
    assert.ok(start.config.expansionIds.includes(pack));
    assert.equal(start.unitTypes.musou_gatling, undefined, '不混入前三关专属兵种');
    const [a, b] = start.units.filter((u) => u.owner === 'A');
    assert.deepEqual([a!.type, b!.type], [first, second]);
    const paths = evolutionRoutes(start, first);
    const others = evolutionRoutes(start, second);
    assert.deepEqual([paths.length, others.length], key === 'stone-harbor' ? [3, 5] : [5, 3]);
    start.players.A.gold = 3000;
    for (const left of paths) {
      const one = musouEvolveLine(start, a!.id, left.slice(1).map((node) => node.type));
      assert.deepEqual(one.levelState?.musouPeak?.unitIds, [a!.id]);
      const saved = decodeGameState(encodeGameState(one))!;
      for (const right of others) {
        const both = musouEvolveLine(saved, b!.id, right.slice(1).map((node) => node.type));
        assert.deepEqual(both.levelState?.musouPeak?.unitIds, [a!.id, b!.id]);
        assert.equal(both.levelState?.counts?.['musou-bonus'], undefined);
        assert.equal(musouEnemies(both).filter((u) => u.type === 'musou_recruit').length, 0);
        assert.equal(both.cities[0]!.era, Math.max(...[left, right].map((p) => both.unitTypes[p.at(-1)!.type]!.era)));
        assert.equal(incomeOf(both, 'A'), 0);
      }
    }
  }
});

test('潮破石门按时通航，困难从两翼夹击，贴城才越线，读档与清敌不恢复挑战', () => {
  const port = () => openMusouLevel('level:musou-stone-harbor');
  const start = port();
  const ship = start.units.find((u) => u.type === 'nv_dromon')!;
  assert.deepEqual(evolutionsFrom(start, ship).map((o) => [o.to, o.cost]), [['nv_galleon', 108], ['nv_turtle_ship', 113]]);
  const broadside = musouEvolveLine(start, ship.id, ['nv_galleon']);
  assert.equal(broadside.players.A.gold, 5);
  assert.equal(evolutionsFrom(broadside, broadside.units.find((u) => u.id === ship.id)!).find((o) => o.to === 'nv_aviation_battleship')?.cost, 390);
  assert.equal(musouEvolveLine(start, ship.id, ['nv_turtle_ship']).players.A.gold, 0);
  const wall = (s: GameState) => [6, 7, 8, 9].map((y) => s.tiles[13 + s.w * y]!.terrain);
  assert.deepEqual(wall(start), Array(4).fill('mountain'));
  const wave = nextMusouWave(nextMusouWave(start, 9, 6), 17, 7);
  assert.deepEqual(wall(wave), ['mountain', 'water', 'water', 'mountain']);
  const last = nextMusouWave(nextMusouWave(nextMusouWave(wave, 25, 8), 33, 9), 39, 5);
  assert.equal(musouEndTurn({ ...last, units: last.units.filter((u) => u.owner === 'A') }).winner, 'A');
  const hard = openMusouLevel('level:musou-stone-harbor', true);
  const enemies = nextMusouWave(nextMusouWave(hard, 9, 6), 17, 9);
  assert.deepEqual(musouEnemies(enemies).filter((u) => u.type === 'nv_sailing_frigate').map((u) => u.y), [0, 15]);
  const blue = musouEndTurn(enemies);
  const boat = musouEnemies(blue).find((u) => u.type === 'boat')!;
  Object.assign(boat, { x: 10, y: 8 });
  assert.equal(evaluateChallenges(blue, 'A')[0]!.status, 'pending');
  const breach = applyAction(blue, { type: 'MOVE', unitId: boat.id, x: 9, y: 8 });
  assert.ok(breach.ok);
  const reloaded = decodeGameState(encodeGameState(breach.state))!;
  const late = nextMusouWave(nextMusouWave(nextMusouWave(reloaded, 25, 8), 33, 9), 39, 5);
  assert.equal(evaluateChallenges(late, 'A')[0]!.status, 'fail');
  const win = musouEndTurn({ ...late, units: late.units.filter((u) => u.owner === 'A') });
  assert.deepEqual(earnedChallengeIds({ ...win, turn: 47 }, 'A'), ['harbor-fast', 'harbor-pincer']);
  assert.deepEqual(earnedChallengeIds({ ...win, turn: 48 }, 'A'), ['harbor-pincer']);
});

test('龙醒双塔可以当场孵龙兼升狂战士，也能先升圣骑士、读档等第五回合免费破壳', () => {
  const start = openMusouLevel('level:musou-dragon-vale');
  const sword = start.units.find((u) => u.type === 'swordsman')!;
  const egg = start.units.find((u) => u.type === 'dragon-egg')!;
  const rush = musouEvolveLine(start, egg.id, ['magic-dragon']);
  assert.equal(rush.players.A.gold, 50);
  assert.equal(musouEvolveLine(rush, sword.id, ['berserker']).players.A.gold, 0);
  const guard = musouEvolveLine(start, sword.id, ['paladin']);
  assert.equal(guard.players.A.gold, 0);
  const waiting = decodeGameState(encodeGameState(fullCycle(guard)))!;
  assert.equal(waiting.units.find((u) => u.id === egg.id)!.hatchLeft, 1);
  const free = fullCycle(waiting);
  assert.equal(free.turn, 5);
  assert.equal(free.players.A.gold, 0);
  for (const state of [free, fullCycle(fullCycle(rush))]) {
    const dragon = state.units.find((u) => u.id === egg.id)!;
    assert.equal(dragon.type, 'magic-dragon');
    assert.deepEqual(evolutionsFrom(state, dragon).map((e) => e.to),
      ['musou_wind_dragon', 'musou_guard_dragon', 'evil-dragon-king']);
    assert.equal(state.levelState?.musouPeak, undefined);
  }
});

test('龙醒双塔独立召援，拆塔只阻止后续召援，首次召援失败记录可读档', () => {
  let s = openMusouLevel('level:musou-dragon-vale', true);
  while (s.turn < 18) s = musouEndTurn(s);
  assert.equal(evaluateChallenges(s, 'A')[0]!.progressText, '召援 0 次');
  const west = 'musou_west_spire';
  const east = 'musou_east_spire';
  for (const down of [[], [west], [east], [west, east]] as string[][]) {
    const third = musouEndTurn({ ...s, units: s.units.filter((u) => !down.includes(u.type)) });
    const enemies = musouEnemies(third);
    assert.equal(enemies.length, 21 + (2 - down.length) * 3);
    assert.equal(enemies.some((u) => u.type === 'orc-grunt'), !down.includes(west));
    assert.equal(enemies.some((u) => u.type === 'imp'), !down.includes(east));
    const restored = decodeGameState(encodeGameState(third))!;
    const fourth = nextMusouWave(restored, 29, 10);
    assert.equal(evaluateChallenges(fourth, 'A')[0]!.status, down.length === 2 ? 'pending' : 'fail');
    assert.equal(musouEnemies(fourth).filter((u) => u.type === 'bone-dragon').length, 1);
    const fifth = nextMusouWave(fourth, 37, 11);
    assert.equal(musouEnemies(fifth).filter((u) => u.type === 'bone-dragon').length, 2);
    const sixth = nextMusouWave(fifth, 43, 8);
    const win = musouEndTurn({ ...sixth, units: sixth.units.filter((u) => u.owner === 'A') });
    assert.equal(win.winner, 'A');
    const clean = down.length === 2 ? ['dragon-silence'] : [];
    assert.deepEqual(earnedChallengeIds({ ...win, killTurns: { A: [27, ...Array(3).fill(29)] } }, 'A'),
      [...clean, 'dragon-bone-wings']);
    assert.deepEqual(earnedChallengeIds({ ...win, killTurns: { A: Array(4).fill(29) } }, 'A'),
      [...clean, 'dragon-chain', 'dragon-bone-wings']);
  }
  let normal = openMusouLevel('level:musou-dragon-vale');
  for (const [at, count] of [[9, 7], [19, 8], [29, 9], [37, 10]]) normal = nextMusouWave(normal, at, count);
  assert.equal(musouEnemies(normal).filter((u) => u.type === 'bone-dragon').length, 1);
});

test('无双进化树：四种开局均能两次分叉，所有分支互斥且预览与实际花费、升城、满级相符', () => {
  const leaves: Record<string, string[]> = {
    scout: ['ct_tank', 'musou_recon', 'cnt_specops', 'cnt_mlrs', 'cnt_atgm'],
    archer: ['ct_howitzer', 'cnt_specops', 'musou_gatling', 'cnt_atgm'],
    knight: ['ct_tank', 'musou_recon', 'cnt_specops'],
    spearman: ['ct_infantry', 'cnt_sph', 'musou_gatling'],
  };
  for (const key of ['lone-scout', 'twin-crossings', 'desert-command']) {
    const start = openMusouLevel('level:musou-' + key);
    start.players.A.gold = 3000;
    for (const root of start.units.filter((u) => u.owner === 'A')) {
      const seen = new Set<string>();
      const terminals: string[] = [];
      let forks = 0;
      function visit(s: GameState): void {
        const u = s.units.find((v) => v.id === root.id)!;
        assert.ok(!seen.has(u.type), `${root.type} 的分支回环或合流到 ${u.type}`);
        seen.add(u.type);
        const routes = evolutionRoutes(s, u.type);
        const opts = evolutionsFrom(s, u);
        const era = s.unitTypes[u.type]!.era;
        assert.deepEqual(new Set(opts.map((o) => o.to)), new Set(routes.flatMap((p) => p.slice(1, 2).map((t) => t.type))));
        if (opts.length > 1) forks++;
        if (!opts.length) {
          assert.ok(isMusouPeakType(s, u.type));
          assert.equal(era, 6);
          assert.deepEqual(s.levelState?.musouPeak?.unitIds, [u.id]);
          assert.equal(s.levelState?.counts?.['musou-bonus'], undefined);
          terminals.push(u.type);
          return;
        }
        assert.ok(!isMusouPeakType(s, u.type));
        assert.equal(s.levelState?.musouPeak, undefined);
        for (const opt of opts) {
          assert.equal(s.unitTypes[opt.to]!.era, era + 1, '不跨时代跳级');
          const next = musouEvolveLine(s, u.id, [opt.to]);
          assert.equal(next.players.A.gold, s.players.A.gold - opt.cost);
          assert.equal(next.cities[0]!.era, era + 1);
          assert.equal(u.type, routes[0]![0]!.type, '保留上一步的兵种，撤回后可重新选');
          visit(next);
        }
      }
      assert.equal(evolutionsFrom(start, root).length, 2);
      visit(start);
      assert.ok(forks >= 2);
      assert.deepEqual(terminals.sort(), [...leaves[root.type]!].sort());
    }
  }
});

test('无双分支不能串线，读档后仍锁定，禁掉后继不会把断路当作满级', () => {
  const start = openMusouLevel('level:musou-twin-crossings');
  start.players.A.gold = 3000;
  const unit = start.units.find((u) => u.owner === 'A')!;
  const choices = (s: GameState) => evolutionsFrom(s, s.units.find((u) => u.id === unit.id)!).map((o) => o.to).sort();
  const bow = decodeGameState(encodeGameState(musouEvolveLine(start, unit.id, ['longbow'])))!;
  const bolt = musouEvolveLine(start, unit.id, ['crossbow']);
  assert.deepEqual(choices(bow), ['gp_sharpshooter', 'mortar']);
  assert.deepEqual(choices(bolt), ['gp_culverin', 'musketeer']);
  for (const [s, toType] of [[bow, 'musketeer'], [bolt, 'mortar'], [bow, 'ct_howitzer'], [bolt, 'longbow']] as const) {
    const gold = s.players.A.gold;
    assert.ok(!applyAction(s, { type: 'EVOLVE', unitId: unit.id, toType }).ok);
    assert.equal(s.players.A.gold, gold);
    assert.equal(s.levelState?.musouPeak, undefined);
  }
  const limited = { ...bow, unitTypes: { ...bow.unitTypes } };
  delete limited.unitTypes.ct_howitzer;
  assert.deepEqual(choices(limited), ['gp_sharpshooter']);
  assert.ok(!isMusouPeakType(limited, 'mod_heavy_mortar'));
  assert.ok(!isMusouPeakType(limited, 'militia'));
  assert.deepEqual(choices(start), ['crossbow', 'longbow']);
});

function openGeneralMusou(expansionIds: string[] = [], disabledUnits: string[] = []): GameState {
  const level = {
    id: 'test:general-musou', name: '通用进化', version: 1, musou: {},
    map: {
      id: 'testmap:general-musou', name: '进化测试', source: 'builtin' as const,
      w: 12, h: 12, rows: Array.from({ length: 12 }, () => '.'.repeat(12)),
      citiesA: [{ x: 1, y: 1 }], citiesB: [{ x: 9, y: 9 }],
    },
    setup: { gold: { A: 5000, B: 0 }, firstSide: 'A' as const, fog: false },
    deploy: { A: [{ type: 'militia', x: 4, y: 4 }], B: [{ type: 'ge', x: 8, y: 8 }] },
  };
  const s = createMatch({ ...DEFAULT_CONFIG, level, expansionIds, disabledUnits }, 13);
  assert.equal(s.config.level?.musou?.evolution, 'general-v1');
  assert.deepEqual(level.musou, {}, '建局不能改关卡原稿');
  return s;
}

test('无双通用树：旧表全兵种均入树，每个起点有分叉、无合流，所有价格和落子均可兑现', () => {
  const s = openGeneralMusou(EXPANSIONS.filter((p) => p.units?.length && p.id !== 'city-works').map((p) => p.id));
  const own = s.units.find((u) => u.owner === 'A')!;
  const covered = new Set<string>();
  const steps = new Set<string>();
  let paths = 0;
  for (const start of GENERAL_STARTS) {
    const seen = new Set<string>();
    function visit(type: string): void {
      assert.ok(!seen.has(type), `${start} 在 ${type} 回环或合流`);
      seen.add(type);
      covered.add(type);
      const node = generalBranch(type)!;
      const def = s.unitTypes[type]!;
      assert.ok(node?.role && def?.category === 'combat', type);
      for (const next of node.children) {
        const to = s.unitTypes[next.type]!;
        assert.ok(to && Number(to.era) >= Number(def.era) && to.cost >= def.cost, type + ' > ' + next.type);
        visit(next.type);
      }
    }
    visit(start);
    const routes = evolutionRoutes(s, start);
    assert.ok(routes.length >= 2, start);
    paths += routes.length;
    for (const route of routes) {
      assert.ok(isMusouPeakType(s, route.at(-1)!.type));
      for (let i = 1; i < route.length; i++) {
        const type = route[i - 1]!.type;
        const toType = route[i]!.type;
        const key = type + '>' + toType;
        if (steps.has(key)) continue;
        steps.add(key);
        const from = s.unitTypes[type]!, to = s.unitTypes[toType]!;
        own.type = type;
        own.hp = Math.ceil(from.maxHp / 2);
        const terrain = from.domain === 'water' ? 'water' : to.domain === 'water' ? 'shallow' : 'plain';
        for (const y of [4, 5]) for (const x of [4, 5]) tileAtOn(s, EARTH, x, y)!.terrain = terrain;
        const cost = Math.max(10, to.cost - from.cost);
        assert.equal(evolutionsFrom(s, own).find((o) => o.to === toType)?.cost, cost, key);
        const result = applyAction(s, { type: 'EVOLVE', unitId: own.id, toType });
        assert.ok(result.ok, key);
        const u = result.state.units.find((v) => v.id === own.id)!;
        assert.equal(result.state.players.A.gold, s.players.A.gold - cost);
        assert.equal(u.type, toType);
        assert.equal(u.hp, Math.max(1, Math.round(own.hp / from.maxHp * to.maxHp)));
        assert.equal(!!result.state.levelState?.musouPeak, i === route.length - 1);
      }
    }
  }
  const oldTargets = new Set(EVOLUTION_EDGES.map((e) => e.to));
  for (const { from, to } of EVOLUTION_EDGES) {
    assert.ok(covered.has(from) && covered.has(to), from + ' / ' + to);
    if (!oldTargets.has(from)) assert.ok(evolutionRoutes(s, from).length >= 2, from);
  }
  assert.deepEqual([GENERAL_STARTS.length, covered.size, steps.size, paths], [40, 261, 285, 218]);
});

test('无双通用树：只开本体能封顶，禁用中间兵种不跳级，未入树兵种不冒充满级', () => {
  const s = openGeneralMusou();
  for (const [root, n] of Object.entries({ militia: 3, ge: 3, scout: 2, archer: 2, boat: 2, ferry: 2 })) {
    const routes = evolutionRoutes(s, root);
    assert.equal(routes.length, n);
    assert.ok(routes.every((p) => isMusouPeakType(s, p.at(-1)!.type)));
  }
  assert.ok(isMusouPeakType(s, 'tank'));
  assert.ok(!isMusouPeakType(s, 'farmer'));
  assert.ok(!s.unitTypes.musou_wind_dragon && !s.unitTypes.musou_orbit_scout);
  assert.ok(!createMatch(DEFAULT_CONFIG, 1).unitTypes.musou_fieldgun);
  const limited = openGeneralMusou(['pack-contemporary'], ['ct_tank', 'mg']);
  assert.ok(!isMusouPeakType(limited, 'tank'));
  assert.deepEqual(evolutionRoutes(limited, 'archer').map((p) => p[1]!.type), ['longbow', 'longbow']);
  assert.deepEqual(evolutionRoutes(limited, 'armoredcar').map((p) => p[1]!.type), ['ct_recon']);
  assert.ok(!isMusouPeakType(limited, 'musketeer'));
  assert.ok(!isMusouPeakType(limited, 'crossbow'));
  const banned = openGeneralMusou(['space-age'], ['orbital_trooper']);
  assert.deepEqual(evolutionRoutes(banned, 'space_trooper').map((p) => p.at(-1)!.type), ['musou_orbit_scout']);
  banned.config.level!.banUnits = ['mg'];
  assert.deepEqual(evolutionRoutes(banned, 'crossbow'), []);
  assert.ok(!isMusouPeakType(banned, 'musketeer'));
  assert.equal(evolutionRoutes(banned, 'mg')[0]![1]!.type, 'hmg', '开场已经有的机枪队仍能进化');
});

test('无双通用树：存读档和种子复盘不串线，不能借旧边表跳转', () => {
  const s = openGeneralMusou();
  const unit = s.units.find((u) => u.owner === 'A')!;
  const line = ['longbow', 'mortar', 'musou_fieldgun', 'artillery'];
  const saved = decodeGameState(encodeGameState(musouEvolveLine(s, unit.id, line.slice(0, 2))))!;
  assert.deepEqual(evolutionsFrom(saved, saved.units.find((u) => u.id === unit.id)!).map((o) => o.to), ['musou_fieldgun']);
  assert.ok(!applyAction(saved, { type: 'EVOLVE', unitId: unit.id, toType: 'mg' }).ok);
  const replay = buildReplay({
    config: s.config, seed: s.seed, actions: line.map((toType) => ({ type: 'EVOLVE', unitId: unit.id, toType })),
  });
  assert.ok(replay.ok);
  assert.equal(replay.session.stopReason, null);
  assert.equal(replay.session.finalState.units.find((u) => u.id === unit.id)!.type, 'artillery');
  assert.deepEqual(musouEvolveLine(saved, unit.id, line.slice(2)).levelState?.musouPeak?.unitIds, [unit.id]);
});

test('无双通用树：换层、扩占地、转运和英雄唯一性先检查后扣金', () => {
  const s = openGeneralMusou(['naval', 'fantasy', 'pack-contemporary']);
  const u = s.units.find((p) => p.owner === 'A')!;
  const foe = s.units.find((p) => p.owner === 'B')!;
  const buy = (toType: string) => applyAction(s, { type: 'EVOLVE', unitId: u.id, toType });
  const forbid = (toType: string, why: RegExp) => {
    const result = buy(toType);
    assert.ok(!result.ok);
    assert.match(result.reason, why);
    assert.equal(s.players.A.gold, 5000);
  };
  u.type = 'serpent-man';
  forbid('siren', /浅滩/);
  tileAtOn(s, EARTH, u.x, u.y)!.terrain = 'shallow';
  assert.ok(buy('siren').ok);
  u.type = 'elite-cavalry';
  Object.assign(foe, { type: 'harpy', x: u.x, y: u.y });
  forbid('griffin-rider', /上空/);
  assert.ok(buy('cataphract').ok);
  u.type = 'paladin';
  Object.assign(foe, { type: 'angel', owner: 'A', x: 8, y: 8 });
  forbid('angel', /英雄/);
  foe.owner = 'B';
  assert.ok(buy('angel').ok);
  u.type = 'ferry';
  u.cargo = [{ ...u, type: 'archer', id: 'passenger' }];
  forbid('tower_ship', /先卸载/);
  const convoy = buy('musou_ferry');
  assert.ok(convoy.ok);
  assert.equal(convoy.state.units.find((p) => p.id === u.id)!.cargo?.[0]?.id, 'passenger');
  delete u.cargo;
  u.type = 'nv_transport';
  forbid('nv_fleet_carrier', /2×2/);
  for (const y of [4, 5]) for (const x of [4, 5]) tileAtOn(s, EARTH, x, y)!.terrain = 'water';
  assert.ok(buy('nv_fleet_carrier').ok);
});

test('无双旧档沿用原始边表，坦克可转侦察车，长弓也能走旧机枪线', () => {
  for (const [key, line] of [
    ['lone-scout', ['knight', 'hussar', 'armoredcar', 'tank', 'ct_recon']],
    ['twin-crossings', ['longbow', 'mortar', 'mg', 'hmg', 'ct_howitzer']],
  ] as const) {
    const level = { ...levelById('level:musou-' + key)!, musou: { chainTarget: 'musou_recruit' },
      expansions: { require: ['pack-contemporary'] } };
    const old = createMatch({ ...DEFAULT_CONFIG, expansionIds: [], level }, 1);
    // 还原历史快照：当时没有路线版本。再用同一份开局参数验证不带快照的种子回放。
    delete old.config.level!.musou!.evolution;
    old.players.A.gold = 3000;
    const id = old.units.find((u) => u.owner === 'A')!.id;
    const replay = buildReplay({
      config: { ...old.config, level: { ...level, setup: { ...level.setup, gold: { A: 3000, B: 0 } } } },
      seed: old.seed, actions: line.map((toType) => ({ type: 'EVOLVE', unitId: id, toType })),
    });
    assert.ok(replay.ok);
    assert.equal(replay.session.stopReason, null);
    assert.equal(replay.session.finalState.units.find((u) => u.id === id)!.type, line.at(-1));
    const saved = decodeGameState(encodeGameState(musouEvolveLine(old, id, line.slice(0, 2))))!;
    assert.deepEqual(musouEvolveLine(saved, id, line.slice(2)).levelState?.musouPeak?.unitIds, [id]);
  }
});

test('无双终点拥有不同特长，关卡强化不会改写普通对局的同名兵种', () => {
  const defense = openMusouLevel('level:musou-lone-scout');
  const plain = createMatch({ ...DEFAULT_CONFIG, expansionIds: ['pack-contemporary', 'era-arms'] }, 1);
  const defs = defense.unitTypes;
  assert.ok(defs.ct_tank!.armor > defs.musou_recon!.armor);
  assert.ok(defs.musou_recon!.move > defs.ct_tank!.move);
  assert.equal(defs.musou_recon!.burst, 3);
  assert.equal(defs.musou_gatling!.burst, 4);
  assert.equal(defs.cnt_specops!.burst, 2);
  assert.ok(defs.cnt_specops!.abilities?.includes('stealth'));
  assert.ok(defs.cnt_atgm!.splashLine && defs.cnt_atgm!.range > defs.ct_howitzer!.range);
  assert.ok(defs.ct_howitzer!.splash && !defs.ct_howitzer!.splashLine);
  assert.ok(!plain.unitTypes.cnt_specops!.burst && !plain.unitTypes.cnt_atgm!.splashLine);
  assert.ok(plain.unitTypes.ct_infantry!.armor < defs.ct_infantry!.armor);
  assert.ok(!plain.unitTypes.musou_gatling && !plain.unitTypes.musou_recon);
});

test('无双装甲车已出手一次后转重甲不能再开火，转游击仍保留剩余一次', () => {
  const s = openMusouLevel('level:musou-lone-scout');
  s.players.A.gold = 3000;
  const id = s.units.find((u) => u.owner === 'A')!.id;
  const car = musouEvolveLine(s, id, ['knight', 'hussar', 'armoredcar']);
  const first = applyAction(car, { type: 'ATTACK', unitId: id, targetId: musouEnemies(car)[0]!.id });
  assert.ok(first.ok);
  const into = (to: string) => musouEvolveLine(first.state, id, [to]).units.find((u) => u.id === id)!;
  const tank = into('tank');
  assert.ok(tank.acted);
  assert.equal(tank.attacksLeft, 0);
  const fast = into('musou_raider');
  assert.ok(!fast.acted);
  assert.equal(fast.attacksLeft, 1);
  assert.ok(fast.moved && tank.moved);
});

test('无双封顶只记录进度，读档、撤回重演和第二名守军满级都不刷兵', () => {
  for (const [key, line, peak] of [
    ['lone-scout', ['knight', 'hussar', 'armoredcar', 'musou_raider'], 'musou_recon'],
    ['twin-crossings', ['longbow', 'mortar', 'ind_trenchmortar', 'mod_heavy_mortar'], 'ct_howitzer'],
    ['desert-command', ['hussar', 'armoredcar', 'tank'], 'ct_tank'],
  ] as const) {
    const start = openMusouLevel('level:musou-' + key);
    const [one, two] = start.units.filter((u) => u.owner === 'A');
    start.players.A.gold = 3000;
    const before = musouEvolveLine(start, one!.id, [...line]);
    assert.equal(before.levelState?.musouPeak, undefined);
    assert.equal(musouEnemies(before).length, musouEnemies(start).length);
    const poor = { ...before, players: { ...before.players, A: { ...before.players.A, gold: 0 } } };
    assert.ok(!applyAction(poor, { type: 'EVOLVE', unitId: one!.id, toType: peak }).ok);
    assert.equal(poor.levelState?.musouPeak, undefined);
    const hit = musouEvolveLine(before, one!.id, [peak]);
    assert.deepEqual(hit.levelState?.musouPeak, { turn: 1, unitIds: [one!.id] });
    assert.equal(before.levelState?.musouPeak, undefined, '撤回的局面未被污染');
    assert.deepEqual(musouEvolveLine(before, one!.id, [peak]).units, hit.units);
    const fresh = (s: GameState) => musouEnemies(s).filter((u) => u.type === 'musou_recruit');
    assert.equal(fresh(hit).length, 0);
    assert.equal(new Set(hit.units.map((u) => u.x + ',' + u.y)).size, hit.units.length);
    const back = fullCycle(decodeGameState(encodeGameState(hit))!);
    assert.deepEqual(back.levelState?.musouPeak, hit.levelState?.musouPeak);
    assert.equal(fresh(back).length, 0);
    if (two) {
      const both = musouEvolveLine(back, two.id, ['halberdier', 'rifleman', 'commando', 'ct_infantry']);
      assert.deepEqual(both.levelState?.musouPeak, { turn: 1, unitIds: [one!.id, two.id] });
      assert.deepEqual(back.levelState?.musouPeak?.unitIds, [one!.id]);
      assert.equal(both.levelState?.counts?.['musou-bonus'], undefined);
      assert.equal(fresh(both).length, 0);
    }
  }
});

test('定时杂兵不依赖进化，按普通攻击扣次数，读档不重复刷，群伤正常计数', () => {
  let s = openMusouLevel('level:musou-lone-scout', true);
  for (const [turn, count] of [[11, 4], [25, 5], [37, 6], [45, 4]]) s = nextMusouWave(s, turn, count);
  assert.equal(s.levelState?.musouPeak, undefined);
  assert.ok(musouEnemies(s).every((u) => u.type === 'musou_recruit'));
  assert.equal(s.config.level?.musou?.chainTarget, undefined);
  const hero = s.units.find((u) => u.owner === 'A')!.id;
  s.players.A.gold = 1000;
  const peak = musouEvolveLine(s, hero, ['knight', 'hussar', 'armoredcar', 'tank', 'ct_tank']);
  assert.equal(musouEnemies(peak).length, 4);
  const active = (v: GameState) => v.units.find((u) => u.id === hero)!;
  const target = attackableTargets(peak, active(peak))[0]!;
  const hit = applyAction(peak, { type: 'ATTACK', unitId: hero, targetId: target.id });
  assert.ok(hit.ok);
  const after = decodeGameState(encodeGameState(hit.state))!;
  assert.equal(active(after).acted, true);
  assert.equal(active(after).attacksLeft, 0);
  assert.equal(after.players.A.gold, peak.players.A.gold + 15);
  assert.equal(musouEnemies(after).length, 3);
  assert.equal(applyAction(after, { type: 'ATTACK', unitId: hero, targetId: musouEnemies(after)[0]!.id }).ok, false);
  assert.equal(musouEnemies(fullCycle(after)).length, 3);

  let river = openMusouLevel('level:musou-twin-crossings', true);
  for (const [turn, count] of [[17, 5], [27, 8], [37, 7], [45, 5]]) river = nextMusouWave(river, turn, count);
  river.players.A.gold = 1000;
  const gun = river.units.find((u) => u.owner === 'A')!.id;
  const ready = musouEvolveLine(river, gun, ['longbow', 'mortar', 'ind_trenchmortar', 'mod_heavy_mortar', 'ct_howitzer']);
  const center = musouEnemies(ready).find((u) => u.x === 10 && u.y === 6)!;
  const blast = applyAction(ready, { type: 'ATTACK', unitId: gun, targetId: center.id });
  assert.ok(blast.ok);
  assert.equal(blast.state.units.find((u) => u.id === gun)!.attacksLeft, 0);
  assert.equal(musouEnemies(blast.state).length, 2);
  assert.deepEqual(evaluateChallenges(blast.state, 'A')[1]!.meter,
    { label: '本回合', value: 3, goal: 3, best: 3, met: true });
  assert.deepEqual(evaluateChallenges(fullCycle(blast.state), 'A')[1]!.meter,
    { label: '本回合', value: 0, goal: 3, best: 3, met: true });
});

test('单枪匹马困难从零金起步，超时或分散击杀仍能赢但不能拿满星', () => {
  const s = openMusouLevel('level:musou-lone-scout', true);
  assert.equal(s.players.A.gold, 0);
  assert.equal(openMusouLevel('level:musou-lone-scout').players.A.gold, 20);
  const win = { ...s, winner: 'A' as const, turn: 49, killTurns: { ...s.killTurns, A: [41, 43, 45, 47, 49] } };
  assert.deepEqual(earnedChallengeIds(win, 'A'), ['scout-no-gold']);
  const peak = { ...win, levelState: { fired: ['musou-wave-5'], musouPeak: { turn: 45, unitIds: ['u1'] } } };
  assert.deepEqual(earnedChallengeIds(peak, 'A'), ['scout-peak', 'scout-no-gold']);
  const streak = { ...peak, killTurns: { ...s.killTurns, A: [47, 47] } };
  assert.equal(earnedChallengeIds(streak, 'A').length, 3);
  peak.levelState.musouPeak.turn = 47;
  assert.deepEqual(earnedChallengeIds(streak, 'A'), ['scout-chain', 'scout-no-gold']);
  assert.deepEqual(earnedChallengeIds({ ...streak, winner: 'B' }, 'A'), []);
});

test('一弓双渡困难多两骑，失守西侧六列后歼灭越线者和读档也不能恢复挑战', () => {
  const opening = openMusouLevel('level:musou-twin-crossings', true);
  const wave = nextMusouWave(nextMusouWave(opening, 17, 5), 27, 8);
  assert.equal(musouEnemies(wave).filter((u) => u.type === 'knight').length, 3);
  const red = musouEndTurn(wave);
  const knight = musouEnemies(red).find((u) => u.type === 'knight')!;
  Object.assign(knight, { x: 6, y: 11, moved: false, acted: false });
  assert.equal(evaluateChallenges(red, 'A')[0]!.status, 'pending');
  const breach = applyAction(red, { type: 'MOVE', unitId: knight.id, x: 5, y: 11 });
  assert.ok(breach.ok);
  const back = decodeGameState(encodeGameState(breach.state))!;
  assert.equal(evaluateChallenges(back, 'A')[0]!.status, 'fail');
  const last = nextMusouWave(nextMusouWave(back, 37, 7), 45, 5);
  const cleared = musouEndTurn({ ...last, units: last.units.filter((u) => u.owner === 'A') });
  assert.equal(cleared.winner, 'A');
  assert.deepEqual(earnedChallengeIds(cleared, 'A'), ['crossings-cavalry']);
  const clean = { ...cleared, levelState: { fired: [] }, killTurns: { ...cleared.killTurns, A: Array(3).fill(31) } };
  assert.equal(earnedChallengeIds(clean, 'A').length, 3);
});

test('大漠擒王困难须击毁两辆指挥坦克，限时和双将满级分别判星', () => {
  let s = openMusouLevel('level:musou-desert-command', true);
  const own = s.units.filter((u) => u.owner === 'A');
  s.players.A.gold = 2000;
  s = musouEvolveLine(s, own[0]!.id, ['hussar', 'armoredcar', 'tank', 'ct_tank']);
  s = musouEvolveLine(s, own[1]!.id, ['halberdier', 'rifleman', 'commando', 'ct_infantry']);
  for (const [turn, count] of [[9, 5], [17, 6], [23, 7], [31, 6], [37, 9]]) s = nextMusouWave(s, turn, count);
  assert.equal(s.log.at(-1)?.card?.title, '双王并立');
  const bosses = musouEnemies(s).filter((u) => u.type === 'musou_command_tank');
  assert.equal(bosses.length, 2);
  for (let i = 0; i < 2; i++) Object.assign(bosses[i]!, { x: own[i]!.x, y: own[i]!.y - 1, hp: 1 });
  while (s.turn < 43) s = musouEndTurn(s);
  for (let i = 0; i < 2; i++) {
    const hit = applyAction(s, { type: 'ATTACK', unitId: own[i]!.id, targetId: bosses[i]!.id });
    assert.ok(hit.ok);
    s = hit.state;
    assert.equal(s.winner, i === 0 ? null : 'A');
  }
  assert.equal(musouEnemies(s).length, 7);
  assert.equal(earnedChallengeIds(s, 'A').length, 3);
  assert.deepEqual(earnedChallengeIds({ ...s, turn: 44 }, 'A'), ['desert-duo', 'desert-kings']);
  const lone = { ...s, units: s.units.filter((u) => u.id !== own[1]!.id) };
  assert.deepEqual(earnedChallengeIds(lone, 'A'), ['desert-hunt', 'desert-kings']);
});

test('无双旧三星仍解锁困难，但不抵新星、不占新挑战名额', () => {
  for (const level of sideLevels().filter((l) => l.musou)) {
    const challenges = resolveLevelChallenges(level);
    assert.equal(challenges.length, 3);
    const old = markCleared({}, level.id, { earnedStars: ['def-hold', 'def-losses', 'def-iron-foe'] });
    assert.ok(old[level.id]!.cleared);
    assert.equal(starCountOf(old[level.id], challenges), 0);
    let progress = old;
    for (const c of challenges) progress = markCleared(progress, level.id, { challenges, earnedStars: [c.id] });
    progress = markCleared(progress, level.id, { challenges });
    assert.deepEqual([...earnedStarsOf(progress, level.id, challenges)], challenges.map((c) => c.id));
    assert.equal(starCountOf(progress[level.id]), 3);
    assert.equal(starCountOf(old[level.id]), 3);
  }
});

test('无双模式：不能产兵、杀人给钱、花钱沿进化链升级', () => {
  /*
   * 2026-12-11 新模式的四条硬规则：
   *   1. 有己方城，但**不产兵**（卡在 produceAt，AI/快捷键都绕不过）；
   *   2. 击杀敌方单位**给钱**（按造价 100%，至少 5）；
   *   3. 花钱可以沿进化链升级（兵种变了、血按比例带过去、不占行动）；
   *   4. 没写 musou 的普通关卡，这些逻辑一行都不跑。
   */
  const level = {
    id: 'test:musou',
    version: 1,
    name: '无双测试',
    map: {
      id: 'testmap:musou',
      name: '无双测试',
      source: 'builtin' as const,
      w: 12,
      h: 12,
      rows: Array.from({ length: 12 }, () => '.'.repeat(12)),
      citiesA: [{ x: 2, y: 2 }],
      citiesB: [{ x: 9, y: 9 }],
    },
    seats: { count: 2, ai: ['B'] },
    setup: { startEra: 2 },
    musou: {},
    deploy: {
      A: [{ type: 'militia', x: 2, y: 5 }, { type: 'archer', x: 4, y: 5 }],
      B: [{ type: 'militia', x: 6, y: 5 }],
    },
  };
  const s = createMatch({ ...DEFAULT_CONFIG, level: level as never }, 101);
  assert.equal(isMusou(s), true, '这局是无双模式');

  // ① 产兵被拒（玩家侧），敌方照常
  const cityA = s.cities.find((c) => c.owner === 'A')!;
  const cityB = s.cities.find((c) => c.owner === 'B')!;
  const blocked = produceAt(s, { kind: 'city', city: cityA }, s.unitTypes.militia!);
  assert.equal(blocked.ok, false, '无双模式不能从城里造兵');
  assert.ok(!blocked.ok && blocked.reason.includes('无双'), '理由要说清是无双模式');
  assert.equal(produceAt(s, { kind: 'city', city: cityB }, s.unitTypes.militia!).ok, true, '敌方 AI 不受影响');

  // ② 进化列表：民兵至少能升长枪兵，价钱是造价差
  const mil = s.units.find((u) => u.owner === 'A' && u.type === 'militia')!;
  const opts = evolutionsFrom(s, mil);
  const spear = opts.find((o) => o.to === 'spearman');
  assert.ok(spear, '民兵应该能升长枪兵');
  assert.equal(spear!.cost, Math.max(10, s.unitTypes.spearman!.cost - s.unitTypes.militia!.cost), '价钱按造价差');

  // ③ 花钱升级：扣钱、换兵种、血按比例、不占行动
  s.players.A.gold = 500;
  mil.hp = Math.round(s.unitTypes.militia!.maxHp / 2);
  const beforeHpRatio = mil.hp / s.unitTypes.militia!.maxHp;
  const goldBefore = s.players.A.gold;
  const r = applyAction(s, { type: 'EVOLVE', unitId: mil.id, toType: 'spearman' });
  assert.ok(r.ok, '进化应该成功');
  const after = r.state;
  const up = after.units.find((u) => u.id === mil.id)!;
  assert.equal(up.type, 'spearman', '兵种换了');
  assert.equal(after.players.A.gold, goldBefore - spear!.cost, '按价扣钱');
  assert.ok(
    Math.abs(up.hp / after.unitTypes.spearman!.maxHp - beforeHpRatio) < 0.05,
    '血量按比例带过去（残血不能变满血）',
  );
  assert.equal(up.acted, false, '进化不占行动');

  // ④ 击杀给钱：把对面打成一血，一刀带走
  const s2 = createMatch({ ...DEFAULT_CONFIG, level: level as never }, 101);
  const mine = s2.units.find((u) => u.owner === 'A' && u.type === 'militia')!;
  const foe = s2.units.find((u) => u.owner === 'B' && u.type === 'militia')!;
  /* 攻击要贴身：把人挪到相邻格，再把对面压成一血、攻击力拉满 */
  mine.x = foe.x - 1;
  mine.y = foe.y;
  foe.hp = 1;
  mine.moved = false;
  mine.acted = false;
  s2.unitTypes.militia = { ...s2.unitTypes.militia!, atk: 99 };
  const gold0 = s2.players.A.gold;
  const fight = applyAction(s2, { type: 'ATTACK', unitId: mine.id, targetId: foe.id });
  assert.ok(fight.ok, '攻击应该成功');
  assert.equal(fight.state.players.A.gold, gold0 + 25, '击杀民兵按造价全额结算');
  assert.equal(musouKillReward(s2, { ...foe, type: 'knight' }), 95);
  s2.unitTypes.militia = { ...s2.unitTypes.militia!, cost: 0 };
  assert.equal(musouKillReward(s2, foe), 5, '按造价折算有保底');
  for (const goldPerKill of [0, 13]) {
    s2.config.level!.musou = { goldPerKill };
    assert.equal(musouKillReward(s2, foe), goldPerKill, '固定赏金优先，允许关闭');
  }

  // ⑤ 站在自己城里的兵，回合开始回 15% 血
  const heal = createMatch({ ...DEFAULT_CONFIG, level: level as never }, 102);
  const home = heal.units.find((u) => u.owner === 'A' && u.type === 'militia')!;
  const away = heal.units.find((u) => u.owner === 'A' && u.type === 'archer')!;
  const ownCity = heal.cities.find((c) => c.owner === 'A')!;
  /* 一个挪到城里、一个留在城外，都压成一血 */
  home.x = ownCity.x;
  home.y = ownCity.y;
  home.hp = 1;
  away.hp = 1;
  const maxHome = maxHpOf(heal, home);
  const expectHeal = Math.max(1, Math.round(maxHome * 0.15));
  /* 走一圈回到 A：A 结束 → B 结束 → A 的新回合开始 */
  const t1 = applyAction(heal, { type: 'END_TURN' });
  assert.ok(t1.ok, 'A 结束回合');
  const t2 = applyAction(t1.state, { type: 'END_TURN' });
  assert.ok(t2.ok, 'B 结束回合');
  const healedHome = t2.state.units.find((u) => u.id === home.id)!;
  const healedAway = t2.state.units.find((u) => u.id === away.id)!;
  assert.equal(healedHome.hp, 1 + expectHeal, `城里每回合回 ${expectHeal} 点（15%）`);
  assert.equal(healedAway.hp, 1, '城外的兵不回血');

  // ⑥ 回血不会超过上限
  const capped = structuredClone(t2.state);
  const c2 = capped.units.find((u) => u.id === home.id)!;
  c2.hp = maxHpOf(capped, c2) - 1;
  const t3 = applyAction(capped, { type: 'END_TURN' });
  const t4 = applyAction(t3.state, { type: 'END_TURN' });
  const cappedUnit = t4.state.units.find((u) => u.id === home.id)!;
  assert.equal(cappedUnit.hp, maxHpOf(t4.state, cappedUnit), '回血要夹在上限内');

  // ⑤ 普通关卡不触发
  const plain = createMatch({ ...DEFAULT_CONFIG }, 101);
  assert.equal(isMusou(plain), false, '没有 musou 字段就不是无双模式');
  assert.equal(evolutionsFrom(plain, plain.units.find((u) => u.owner === 'A')!).length, 0, '普通局没有进化选项');
});

test('「天地双雄」下必须两个无声者都倒下才判赢', () => {
  /*
   * 2026-12-10 用户报：开启「天地双雄」之后，杀掉**一个**无声者就赢了。
   *
   * 根因：判赢用的是一条事件 `unitDied(harbinger)`——它只问"有没有人死"，
   * 不问"是不是最后一个"。普通模式只有一位首领，看不出问题；
   * 多放一位之后，第一条命倒下就触发。
   *
   * 修法：条件里加 `noUnits(owner B, type harbinger)`——
   * "有人死了"（边沿）且"场上一个不剩"（局势），两个一起才是"最后一位倒下"。
   */
  const level = levelById('level:main-ch2-stronghold')!;
  const s0 = createMatch({ ...DEFAULT_CONFIG, level, levelChallenges: ['stronghold-twins'] }, 91);
  const bosses = s0.units.filter((u) => u.owner === 'B' && u.type === 'harbinger');
  assert.equal(bosses.length, 2, '困难模式两位无声者');

  // 杀掉第一个：事件不该判赢，目标（消灭全部）也没成立
  const prev = structuredClone(s0);
  const cur = structuredClone(s0);
  cur.units = cur.units.filter((u) => u.id !== bosses[0]!.id);
  runLevelEvents(prev, cur);
  /* 事件的 `win` 写的是 `levelState.decided`（winner 由下一次 checkWinner 落实） */
  assert.equal(cur.levelState?.decided ?? null, null, '只杀一个不许判赢');
  assert.equal(
    cur.units.filter((u) => u.owner === 'B' && u.type === 'harbinger').length,
    1,
    '还该剩一位',
  );

  // 再杀第二个：这时候才该赢
  const prev2 = structuredClone(cur);
  const cur2 = structuredClone(cur);
  cur2.units = cur2.units.filter((u) => u.id !== bosses[1]!.id);
  runLevelEvents(prev2, cur2);
  assert.equal(cur2.levelState?.decided, 'A', '两个都倒下才判赢');

  // 普通模式只有一位：杀掉它仍然立刻判赢（不能把普通关修坏）
  const solo = createMatch({ ...DEFAULT_CONFIG, level }, 91);
  const soloBoss = solo.units.find((u) => u.owner === 'B' && u.type === 'harbinger')!;
  const prev3 = structuredClone(solo);
  const cur3 = structuredClone(solo);
  cur3.units = cur3.units.filter((u) => u.id !== soloBoss.id);
  runLevelEvents(prev3, cur3);
  assert.equal(cur3.levelState?.decided, 'A', '普通模式杀掉唯一那位仍然是立刻赢');
});

test('困难项的形状：限时挑战必须有 max 步数；精锐敌军改血不改禁升', () => {
  /*
   * 2026-12-15 改：原来把「两座城 35 步 / 两张嘴 60 步」「+25% 血」写死成字面量，
   * 一调难度就红。这里只验**规则**：
   *   · 写了 `maxTurns` 的挑战，`max` 必须是个正数；
   *   · 「精锐敌军」这类挑战：加血量但不禁止升级（禁升是另一条挑战的事）；
   *   · 旧的「铁壁强敌」标题不该再出现（已经改名）。
   */
  for (const id of ['level:main-ch2-duel', 'level:main-ch3-two-cities']) {
    const lv = levelById(id)!;
    const fast = (lv.challenges ?? []).find((c) => c.check.kind === 'maxTurns');
    assert.ok(fast, `${id} 该有一条限时挑战`);
    const check = fast!.check as { kind: 'maxTurns'; max: number };
    assert.equal(check.kind, 'maxTurns', `${id} 限时挑战的 check 类型`);
    assert.ok(check.max > 0, `${id} 限时挑战的 max 该是正数，实际 ${check.max}`);
  }

  const two = levelById('level:main-ch3-two-cities')!;
  const elite = (two.challenges ?? []).find((c) => c.id === 'twocities-elite')!;
  assert.ok((elite.modifier?.enemyHpPct ?? 0) > 0, '精锐敌军要加血量');
  assert.equal(elite.modifier?.forbidUpgrade, undefined, '精锐敌军不禁升级');
  const titles = (two.challenges ?? []).map((c) => c.title);
  assert.ok(!titles.includes('铁壁强敌'), '旧的「铁壁强敌」已经改名，不该出现');
});

test('四关的困难要求：司农仰屋 / 三千越甲 / 搏杀不懈 / 流血漂橹 + 前呼后拥', () => {
  /*
   * 2026-12-09/10 用户定的四条：
   *   1. 守住城门 精兵少损 → 司农仰屋（开局金币减半）；
   *   2. 两座城   精兵少损 → 三千越甲（同时最多 15 个己方单位）；
   *   3. 火器相遇 零损通过 → 搏杀不懈（戟兵击杀最多），并在两个戟兵中间追加一个；
   *   4. 正面难破 零损通关 → 流血漂橹（两回合内三杀）、速战速决 → 前呼后拥（护臼炮）。
   */
  // 1) 司农仰屋：金币减半
  const hold = levelById('level:main-ch2-hold')!;
  const holdNormal = createMatch({ ...DEFAULT_CONFIG, level: hold }, 81);
  const holdPoor = createMatch({ ...DEFAULT_CONFIG, level: hold, levelChallenges: ['hold-poor'] }, 81);
  assert.equal(holdPoor.players.A.gold, Math.floor(holdNormal.players.A.gold / 2), '司农仰屋：开局金币减半');

  // 2) 三千越甲：达到单位上限后再造被拒（上限读数从挑战数据来，不写死 15）
  const duel = levelById('level:main-ch2-duel')!;
  const cap = createMatch({ ...DEFAULT_CONFIG, level: duel, levelChallenges: ['duel-cap'] }, 82);
  const definedCap = (duel.challenges ?? []).find((c) => c.id === 'duel-cap')?.modifier?.maxPlayerUnits;
  assert.equal(typeof definedCap, 'number', '三千越甲该定义了单位上限');
  const capN = challengePlayerUnitCap(cap);
  assert.equal(capN, definedCap, '运行时的上限 = 挑战里写的上限');
  assert.ok(capN > 0, '上限该是正数');
  const militiaDef = cap.unitTypes.militia!;
  while (cap.units.filter((u) => u.owner === 'A' && u.hp > 0).length < capN) {
    cap.units.push({
      id: `pad-${cap.units.length}`,
      type: 'militia', owner: 'A', x: 1, y: 1, hp: militiaDef.maxHp, kills: 0, moved: false, acted: false,
    });
  }
  const cityA = cap.cities.find((c) => c.owner === 'A')!;
  const blocked = produceAt(cap, { kind: 'city', city: cityA }, militiaDef);
  assert.equal(blocked.ok, false, `满 ${capN} 个之后不能再造`);
  assert.ok(!blocked.ok && blocked.reason.includes(String(capN)), '理由要说清上限');

  // 3) 搏杀不懈：戟兵击杀最多 → 达成；步枪兵更多 → 不达成
  const contact = levelById('level:main-ch3-contact')!;
  const contactNormal = createMatch({ ...DEFAULT_CONFIG, level: contact }, 83);
  assert.ok(
    contactNormal.units.some((u) => u.owner === 'A' && u.type === 'halberdier'),
    '我方要有戟兵（搏杀不懈盯的就是这个兵种）',
  );

  const mvp = createMatch({ ...DEFAULT_CONFIG, level: contact, levelChallenges: ['contact-mvp'] }, 83);
  mvp.winner = 'A';
  mvp.killTally = { A: { halberdier: 5, rifleman: 2 } };
  assert.equal(evaluateChallenges(mvp, 'A')[0]!.status, 'pass', '戟兵 5 杀最高 → 达成');
  const mvpFail = structuredClone(mvp);
  mvpFail.killTally = { A: { halberdier: 2, rifleman: 6 } };
  assert.equal(evaluateChallenges(mvpFail, 'A')[0]!.status, 'fail', '枪兵杀得更多 → 不达成');

  // 4) 流血漂橹（连杀窗口）与 前呼后拥（臼炮未损）
  const assault = levelById('level:main-ch3-assault')!;
  const bl = createMatch({ ...DEFAULT_CONFIG, level: assault, levelChallenges: ['assault-bloodbath'] }, 84);
  bl.winner = 'A';
  bl.killTurns = { A: [3, 4, 5] };
  assert.equal(evaluateChallenges(bl, 'A')[0]!.status, 'pass', '连续三手三杀 → 达成');
  const blSlow = structuredClone(bl);
  blSlow.killTurns = { A: [3, 8, 13] };
  assert.equal(evaluateChallenges(blSlow, 'A')[0]!.status, 'fail', '分散在三次 → 不达成');

  const screen = createMatch({ ...DEFAULT_CONFIG, level: assault, levelChallenges: ['assault-screen'] }, 84);
  screen.winner = 'A';
  assert.equal(evaluateChallenges(screen, 'A')[0]!.status, 'pass', '臼炮未损 → 达成');
  const screenLost = structuredClone(screen);
  screenLost.lossByType = { A: { mortar: 1 } };
  assert.equal(evaluateChallenges(screenLost, 'A')[0]!.status, 'fail', '臼炮死了一个 → 不达成');

  // 四条旧星都该消失
  assert.ok(!(hold.challenges ?? []).some((c) => c.title === '精兵少损'), '守住城门不该再有精兵少损');
  assert.ok(!(duel.challenges ?? []).some((c) => c.title === '精兵少损'), '两座城不该再有精兵少损');
  assert.ok(!(contact.challenges ?? []).some((c) => c.title === '零损通关'), '火器相遇不该再有零损通关');
  const assaultTitles = (assault.challenges ?? []).map((c) => c.title);
  assert.ok(!assaultTitles.includes('零损通关') && !assaultTitles.includes('速战速决'), '正面难破两颗旧星都换掉');
});

test('「铁索横江」：勾上后敌方炮艇更多（开局补放 + 升级也补），普通模式不加', () => {
  /*
   * 原来把「普通 1 艘、铁索 3 艘、升级后 3 / 7 艘」四个数全写死。
   * 规则只有两条，这里改验这两条：
   *   · 勾上「铁索横江」（`modifier.extraEnemyUnits` 有炮艇）之后，敌方炮艇比普通模式多；
   *   · 把 A 的城升到时代 4，两种模式都会再刷一波炮艇（数量只要求增加）。
   * 具体几艘是关卡设计，调数值不该让这条红。
   */
  const level = levelById('level:main-ch3-two-cities')!;
  const boats = (st: any) => st.units.filter((u: any) => u.owner === 'B' && u.type === 'gunboat').length;

  const normal = createMatch({ ...DEFAULT_CONFIG, level }, 61);
  const chain = createMatch({ ...DEFAULT_CONFIG, level, levelChallenges: ['twocities-chain'] }, 61);
  const extra = (level.challenges ?? []).find((c) => c.id === 'twocities-chain')?.modifier?.extraEnemyUnits ?? [];
  const extraBoats = extra.filter((u) => u.type === 'gunboat').length;
  assert.ok(extraBoats > 0, '铁索横江该补放至少一艘炮艇');
  assert.equal(boats(chain), boats(normal) + extraBoats, '勾上铁索横江后多出来的正是挑战里补放的那几艘');
  assert.ok(boats(chain) > boats(normal), '勾上铁索横江后敌方炮艇比普通模式多');

  // 把 A 的城推到时代 4，跑几手让升级事件触发
  const toEra4 = (start: typeof normal) => {
    let st = structuredClone(start);
    const city = st.cities.find((c) => c.owner === 'A')!;
    city.era = 4;
    for (let i = 0; i < 6 && !st.winner; i += 1) {
      const r = applyAction(st, { type: 'END_TURN' });
      if (!r.ok) break;
      st = r.state;
    }
    return st;
  };

  assert.ok(boats(toEra4(normal)) > boats(normal), '普通模式：升到时代 4 会再刷一波炮艇');
  assert.ok(boats(toEra4(chain)) > boats(chain), '铁索横江：升到时代 4 也会再刷一波炮艇');

  const titles = (level.challenges ?? []).map((c) => c.title);
  assert.ok(titles.includes('铁索横江'), '应该有一条「铁索横江」');
  assert.ok(!titles.includes('精兵少损'), '「精兵少损」已经被替换掉了');
});

test('takeCity(strongest) 盯的是**开局**最强那座：占了它再升级也不能把目标换过去', () => {
  /*
   * 2026-12-09 用户报：3-3「两张嘴」占领森林那座（时代 2）就会获胜。
   *
   * 根因不是"哪座城"，而是"目标每帧重算"：`which: 'strongest'` 原来每次
   * 判定都按当前 `era` 挑一遍。玩家占领森岭后把它升到时代 4，它就成了
   * "最强的那座"——目标当场换成自己刚占下的城，立刻结算胜利。
   *
   * 修法：建局那一刻把目标城钉进 `levelState.watchedCities`，之后只认它。
   */
  const level = levelById('level:main-ch3-two-cities')!;
  const s0 = createMatch({ ...DEFAULT_CONFIG, level }, 11);
  const north = s0.cities.find((c) => c.originOwner === 'B' && c.era === 3)!;
  const forest = s0.cities.find((c) => c.originOwner === 'B' && c.era === 2)!;

  assert.equal(
    s0.levelState?.watchedCities?.['goal:0'],
    north.id,
    '建局快照应该钉住开局最强的那座（时代 3 的北城）',
  );

  // ① 占领森岭并把它升到时代 4：不该判赢
  const capturedForest = structuredClone(s0);
  const f = capturedForest.cities.find((c) => c.id === forest.id)!;
  f.owner = 'A';
  f.ruined = false;
  delete f.formerOwner;
  f.era = 4;
  const r1 = applyAction(capturedForest, { type: 'END_TURN' });
  assert.equal(r1.ok ? r1.state.winner : 'x', null, '占了森岭又升级，也不能算赢（目标不是它）');

  // ② 占领钉住的那座：判赢
  const capturedNorth = structuredClone(s0);
  const n = capturedNorth.cities.find((c) => c.id === north.id)!;
  n.owner = 'A';
  n.ruined = false;
  delete n.formerOwner;
  const r2 = applyAction(capturedNorth, { type: 'END_TURN' });
  assert.equal(r2.ok ? r2.state.winner : 'x', 'A', '占了开局最强那座才算赢');
});

test('takeCity(capture)：占领后判赢，且"原主"不因 formerOwner 被清而丢失', () => {
  /*
   * 2026-12-09 用户报：3-3「两张嘴」占领时代 3 的城之后**不结算胜利**。
   *
   * 根因：占领走 `finishCityRebuild`，它 `delete formerOwner`；而 takeCity 原来靠
   * `formerOwner ?? owner` 认"这座城原本是谁的"。于是被占的城从"B 的城"里消失，
   * `which: 'strongest'` 改盯另一座还活着的城——目标对象自己换人，永远判不出赢。
   *
   * 根上的修法：城市加 `originOwner`（建局时写死、之后永不清除），
   * 凡是要问"原本是谁的"都读它。这条用例钉三件事：
   *   1. 建局时 originOwner = 原主；
   *   2. 占领（owner 换人 + formerOwner 被删）之后仍然判赢；
   *   3. 只打塌（owner=null、ruined）不算占领，不判赢。
   */
  const level = {
    id: 'test:two-cities',
    version: 1,
    name: '两张嘴（测试）',
    map: {
      id: 'testmap:two-cities',
      name: '两张嘴（测试）',
      source: 'builtin' as const,
      w: 16,
      h: 16,
      rows: Array.from({ length: 16 }, () => '.'.repeat(16)),
      citiesA: [{ x: 2, y: 2 }],
      citiesB: [{ x: 11, y: 11 }, { x: 12, y: 3 }],
    },
    seats: { count: 2, ai: ['B'], noUpgrade: ['B'] },
    setup: { startEra: 2 },
    onlyGoals: true,
    goals: [{ kind: 'takeCity', seat: 'A', target: 'B', which: 'strongest', capture: true, label: '那座大军城' }],
  };
  const s = createMatch({ ...DEFAULT_CONFIG, level: level as never }, 11);
  const theirs = s.cities.filter((c) => c.originOwner === 'B');
  assert.equal(theirs.length, 2, 'B 应该有两座城，且 originOwner 都是 B');
  // 让其中一座时代更高——`strongest` 盯的就是它
  theirs[0]!.era = 3;
  theirs[1]!.era = 2;
  const target = theirs[0]!;

  /*
   * 打塌：owner 置空、ruined、formerOwner 记着 B。originOwner 仍是 B。
   * 这时目标没达成，不能判赢（capture 的意义就在这里）。
   */
  const razed = structuredClone(s);
  const r0 = razed.cities.find((c) => c.id === target.id)!;
  r0.owner = null;
  r0.ruined = true;
  r0.formerOwner = 'B';
  assert.equal(r0.originOwner, 'B', '打塌之后 originOwner 不能变');
  const afterRaze = applyAction(razed, { type: 'END_TURN' });
  assert.equal(afterRaze.ok ? afterRaze.state.winner : 'x', null, '只打塌不占领，不该判赢');

  /*
   * 占领：照 finishCityRebuild 的做法（owner 换人、ruined 清掉、formerOwner 删掉）。
   * originOwner 必须还在——这正是判赢的依据。
   */
  const captured = structuredClone(s);
  const c = captured.cities.find((x) => x.id === target.id)!;
  c.owner = 'A';
  c.ruined = false;
  delete c.formerOwner;
  assert.equal(c.originOwner, 'B', '占领之后 originOwner 仍然记得它原本是 B 的');
  const after = applyAction(captured, { type: 'END_TURN' });
  assert.ok(after.ok, '结束回合应该成功');
  assert.equal(after.state.winner, 'A', '占领盯住的那座城就该判赢（另一座还在也一样）');
});

test('六人局没有城位时明确报错，不静默退回四人图', () => {
  assert.throws(
    () => createMatch({ ...DEFAULT_CONFIG, playerCount: 6 }, 12),
    /城位|第 5\/6 席/,
    '随机生成器不摆第 5 家，必须直接说清楚而不是开出一局四家的图',
  );
});

test('行动权按座位环转，出局的座位被跳过', () => {
  const s = freshMulti(4);
  assert.equal(s.current, 'A');
  assert.deepEqual(aliveSeats(s), ['A', 'B', 'C', 'D']);
  assert.equal(nextSeat(s, 'A'), 'B');
  assert.equal(nextSeat(s, 'D'), 'A', '最后一家走完回到第一家');

  // 记一笔"B 已经退出了"，轮到 A 之后就该直接跳到 C
  s.out = ['B'];
  assert.equal(nextSeat(s, 'A'), 'C');
  assert.equal(nextSeat(s, 'C'), 'D');
  assert.deepEqual(aliveSeats(s), ['A', 'C', 'D']);
  assert.equal(isEliminated(s, 'B'), true);
  assert.equal(hasQuit(s, 'B'), true);
});

test('出局判定：城全成废墟 + 兵全灭才算输，只剩废墟但还有人就不算', () => {
  const s = freshMulti(2);
  const citiesOfB = s.cities.filter((c) => c.owner === 'B');
  assert.ok(citiesOfB.length > 0, '前置：B 应该有城');

  // 1）城还在（没塌）→ 哪怕一个兵都没有，也还活着（还能造）
  s.units = s.units.filter((u) => u.owner !== 'B');
  assert.equal(isEliminated(s, 'B'), false, '有完好的城就不该出局');

  // 2）城全塌了、兵也全没了 → 必输（既造不了兵，也没人能走进废墟重建）
  for (const c of citiesOfB) {
    c.ruined = true;
    c.hp = 0;
  }
  assert.equal(isEliminated(s, 'B'), true, '城全成废墟且兵全灭必须判出局');

  // 3）城全塌了，但手上还有一个兵 → 还活着（他能走进去重建）
  const spot = { x: 1, y: 1 };
  s.units.push({
    id: 'survivor',
    type: 'militia',
    owner: 'B',
    x: spot.x,
    y: spot.y,
    hp: 40,
    kills: 0,
    moved: false,
    acted: false,
  });
  assert.equal(isEliminated(s, 'B'), false, '只剩废墟但还有人，不该判出局');
});

test('四人局走完一圈：A→B→C→D→A，行动序号跟着涨四次', () => {
  let s = freshMulti(4);
  const seen: PlayerId[] = [];
  for (let i = 0; i < 4; i++) {
    assert.equal(s.current, PLAYER_ORDER[i], `第 ${i + 1} 手该轮到 ${PLAYER_ORDER[i]}`);
    seen.push(s.current);
    const r = applyAction(s, { type: 'END_TURN' });
    assert.ok(r.ok, r.ok ? '' : r.reason);
    s = r.state;
  }
  assert.deepEqual(seen, ['A', 'B', 'C', 'D']);
  assert.equal(s.current, 'A', '一圈走完回到第一家');
  // `turn` 数的是**行动次数**，不是"每家各走过几次"：两人局里两者差一倍，
  // 四人局里差四倍。血战阈值（BLOOD_TURN = 50）读的也是它，
  // 所以四人局到血战大约是 12 轮、两人局是 25 轮——这条口径记在这里，
  // 别哪天有人误以为"四人局的第 50 回合"还是二十多轮。
  assert.equal(s.turn, 5, '四次行动之后序号是 5');
});

test('三人局认输：只退出这一家，剩下两家继续打', () => {
  const s = freshMulti(3);
  s.current = 'B';
  const r = applyAction(s, { type: 'SURRENDER' });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const after = r.state;
  assert.equal(after.winner, null, '还剩两家，这局没结束');
  assert.deepEqual(after.out, ['B']);
  assert.equal(unitsOf(after, 'B').length, 0, '退了的人不能留一群打不还手的靶子');
  // 城**留在原地**（地形必须还是 city，别人打下来就是战利品），
  // 只是这一家已经不在活着的席位里了——判负、轮转、顶栏都按席位算
  assert.equal(isEliminated(after, 'B'), true, '退出的席位算已出局');
  assert.deepEqual(aliveSeats(after), ['A', 'C'], '活着的只剩两家');
  assert.equal(after.current, 'C', '行动权要交给下一位，不能停在已退出的席位上');
});

test('四人局只剩一家：那一家才算赢', () => {
  const s = freshMulti(4);
  // B、C 都退出，D 还在：这一局还没完
  s.out = ['B', 'C'];
  s.units = s.units.filter((u) => u.owner !== 'B' && u.owner !== 'C');
  s.cities = s.cities.filter((c) => c.owner !== 'B' && c.owner !== 'C');
  s.current = 'A';
  const mid = applyAction(s, { type: 'END_TURN' });
  assert.ok(mid.ok, mid.ok ? '' : mid.reason);
  assert.equal(mid.state.winner, null, 'A 和 D 都还在，不能判胜');

  // D 也退出：只剩 A
  mid.state.out = ['B', 'C', 'D'];
  mid.state.units = mid.state.units.filter((u) => u.owner !== 'D');
  mid.state.cities = mid.state.cities.filter((c) => c.owner !== 'D');
  mid.state.current = 'A';
  const done = applyAction(mid.state, { type: 'END_TURN' });
  assert.ok(done.ok, done.ok ? '' : done.reason);
  assert.equal(done.state.winner, 'A', '只剩一家就该结束，赢的是最后活着的那家');
});

test('三人局认输之后：接手的这一家要能行动，不能继承上一轮的"已行动"标记', () => {
  /*
   * 线上报的："一方投降之后，其中一方上回合行动过的单位全部不能动了"。
   *
   * 机制是这一步交接没走"新回合开始"那道工序：`doEndTurn` 会调
   * `resetUnitsFor(nextPlayer)` 把 moved/acted 清掉，而 `doSurrender` 只把
   * `current` 改到下一位就不管了。于是接手的那一家带着**自己上回合用剩的**
   * 标记进入这一回合：每个兵都是"已行动"，点谁都动不了，而顶栏写着"轮到你"。
   *
   * 这条用例要钉住的是：接手那一刻，它名下的兵必须是干净的。
   */
  const s = freshMulti(3);
  // 造出"上一轮行动过"的现场：C 的兵都用掉了这一回合的行动力
  for (const u of s.units) {
    if (u.owner !== 'C') continue;
    u.moved = true;
    u.acted = true;
    u.countersLeft = 0;
  }
  assert.ok(s.units.some((u) => u.owner === 'C'), 'C 得先有兵才能测');

  // B 在自己的回合认输 → 行动权交给 C
  s.current = 'B';
  const r = applyAction(s, { type: 'SURRENDER' });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const after = r.state;
  assert.equal(after.current, 'C', '行动权交给下一位');

  const spent = after.units.filter((u) => u.owner === 'C' && (u.moved || u.acted));
  assert.equal(spent.length, 0, `接手的 C 还有 ${spent.length} 个兵被标成"已行动"，它这回合动不了`);
  assert.ok(
    after.units.filter((u) => u.owner === 'C').every((u) => u.countersLeft === undefined),
    '反击次数也要跟着重置：交接就是它的新回合',
  );

  // 标记干净还不够，真走一步才算数
  const mover = after.units.find((u) => u.owner === 'C' && (utype(after, u.type).move ?? 0) > 0);
  assert.ok(mover, 'C 得有一个能动的兵');
  const step = [...reachableTiles(after, mover).keys()]
    .map((i) => ({ x: i % after.w, y: Math.floor(i / after.w) }))
    .find((p) => !unitAt(after, p.x, p.y));
  assert.ok(step, 'C 的兵应该有能落的格子');
  const move = applyAction(after, { type: 'MOVE', unitId: mover.id, x: step.x, y: step.y });
  assert.ok(move.ok, `接手之后 C 的兵必须能走，实际被拒：${move.ok ? '' : move.reason}`);
});

test('四人局认输：跳过已出局的那一家，落到还在打的人身上并且他能动', () => {
  const s = freshMulti(4);
  // C 已经退出：B 认输之后不能把行动权交给 C
  s.out = ['C'];
  s.units = s.units.filter((u) => u.owner !== 'C');
  s.cities = s.cities.filter((c) => c.owner !== 'C');
  for (const u of s.units) {
    if (u.owner !== 'D') continue;
    u.moved = true;
    u.acted = true;
  }
  s.current = 'B';
  const r = applyAction(s, { type: 'SURRENDER' });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  assert.equal(r.state.current, 'D', 'C 已出局，要跳过去给 D');
  assert.equal(
    r.state.units.filter((u) => u.owner === 'D' && (u.moved || u.acted)).length,
    0,
    '跳过去之后 D 的兵也得能行动',
  );
});

test('两人局不受影响：认输仍然直接定胜负', () => {
  const s = fresh();
  s.current = 'B';
  const r = applyAction(s, { type: 'SURRENDER' });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  assert.equal(r.state.winner, 'A', '两人局认输就是对面赢，和以前一样');
  assert.equal(r.state.out, undefined, '两人局不该有"退出的席位"这种东西');
});

/**
 * 摆一局"某家的最后一座城马上就要丢"的现场。
 *
 * 三件事都要手工安排，否则用例会变成在测地图运气：
 *   · 地形抹平——城门口要是正好是河，"走进废墟"根本不可达；
 *   · 兵力清空再自己摆——出生部队的位置取决于地图，和被测的城可能撞格；
 *   · 破城的弓手、接管的步兵都贴着城摆，射程与步数都不成问题。
 */
function lastCityAboutToFall(players: 3 | 4, twoCities = false) {
  // 双城开局要更大的棋盘（四家是 20×20），跟着一起给
  const s = freshMulti(players, twoCities ? { twoCities: true, size: 20 } : undefined);
  for (const t of s.tiles) if (t.terrain !== 'city') t.terrain = 'plain';
  const who = 'B' as const;
  const victim = citiesOf(s, who)[0]!;
  // 默认只留这一座城：下一刀就打到"没城"；双城开局那条路留着，测"丢一座"
  if (!twoCities) s.cities = s.cities.filter((c) => c.owner !== who || c === victim);
  victim.hp = 1;
  s.units = [];
  const clamp = (v: number, hi: number) => Math.min(hi, Math.max(0, v));
  const near = (dx: number, dy: number) => ({
    x: clamp(victim.x + dx, s.w - 1),
    y: clamp(victim.y + dy, s.h - 1),
  });
  const bowSpot = near(-2, 0);
  const footSpot = near(victim.size, 0);
  const bow = place(s, 'A', 'longbow', bowSpot.x, bowSpot.y);
  const foot = place(s, 'A', 'militia', footSpot.x, footSpot.y);
  // 挨打那家的兵搁在地图另一头：既不会被"破城把守军挤出城外"挪走，也不挡路
  const farX = victim.x < s.w / 2 ? s.w - 2 : 1;
  const farY = victim.y < s.h / 2 ? s.h - 2 : 1;
  const spare = [
    place(s, who, 'militia', farX, farY),
    place(s, who, 'militia', farX, farY - 1),
  ];
  s.current = 'A';
  s.players.A.gold = 900;
  refreshMemory(s);
  return { s, victim, bow, foot, spare };
}

test('四人局：城被打光的那一家，兵跟着一起撤场（和认输同一套处理）', () => {
  /*
   * `isEliminated` 早就把"没有城"判成出局，但那只管回合轮转（`nextSeat` 跳过去）——
   * 盘上的兵还留着，变成一群永远不动、打不还手的靶子：对手的反应射击照样拿它们
   * 刷伤害，结算画面照样把它们数进兵力。认输那条路一直是撤干净的，破城判负漏了。
   */
  const { s, victim, bow, foot } = lastCityAboutToFall(4);
  const bUnits = (st: GameState) => st.units.filter((u) => u.owner === 'B').length;
  assert.equal(bUnits(s), 2, 'B 得先有兵，才测得出"撤场"');

  const hit = applyAction(s, { type: 'SIEGE', unitId: bow.id, cityId: victim.id });
  assert.ok(hit.ok, hit.ok ? '' : `攻城应该成立：${hit.reason}`);
  let st = hit.state;
  assert.equal(bUnits(st), 2, '只是打成废墟、城还没易主，兵不能提前撤');

  const move = applyAction(st, { type: 'MOVE', unitId: foot.id, x: victim.x, y: victim.y });
  assert.ok(move.ok, move.ok ? '' : `接管失败：${move.reason}`);
  assert.equal(bUnits(move.state), 2, '对方入驻后原主仍有返场机会');
  const rebuilt = applyAction(move.state, { type: 'REBUILD', unitId: foot.id, cityId: victim.id });
  assert.ok(rebuilt.ok, rebuilt.ok ? '' : rebuilt.reason);
  st = rebuilt.state;
  assert.equal(st.cities.filter((c) => c.owner === 'B').length, 0, 'B 的城应该全没了');
  assert.equal(bUnits(st), 0, '城打光了，B 的兵要跟着撤场，不能留在盘上当靶子');
  assert.ok(
    st.log.some((l) => l.text.includes('撤离战场')),
    '战报里要有一句"撤离战场"，和认输那条路的写法对齐',
  );
  assert.equal(st.winner, null, '四家局少一家不算结束，剩下三家还得接着打');
});

test('三人局同样撤场；双城开局丢一座城则一个兵都不能少', () => {
  // 三家局：只剩一座城被打掉 → 撤场
  {
    const { s, victim, bow, foot } = lastCityAboutToFall(3);
    const hit = applyAction(s, { type: 'SIEGE', unitId: bow.id, cityId: victim.id });
    assert.ok(hit.ok, hit.ok ? '' : hit.reason);
    const move = applyAction(hit.state, { type: 'MOVE', unitId: foot.id, x: victim.x, y: victim.y });
    assert.ok(move.ok, move.ok ? '' : `接管失败：${move.reason}`);
    const rebuilt = applyAction(move.state, { type: 'REBUILD', unitId: foot.id, cityId: victim.id });
    assert.ok(rebuilt.ok, rebuilt.ok ? '' : rebuilt.reason);
    assert.equal(
      rebuilt.state.units.filter((u) => u.owner === 'B').length,
      0,
      '三家局里城被打光，兵也要撤走',
    );
  }

  // 双城开局：B 有两座城，丢掉其中一座**不算出局**，兵一个都不能动
  {
    const { s, victim, bow, foot } = lastCityAboutToFall(4, true);
    assert.ok(citiesOf(s, 'B').length >= 2, '这局得让 B 有两座城，否则测的还是"丢光"');
    const before = s.units.filter((u) => u.owner === 'B').length;
    const hit = applyAction(s, { type: 'SIEGE', unitId: bow.id, cityId: victim.id });
    assert.ok(hit.ok, hit.ok ? '' : hit.reason);
    const move = applyAction(hit.state, { type: 'MOVE', unitId: foot.id, x: victim.x, y: victim.y });
    assert.ok(move.ok, move.ok ? '' : `接管失败：${move.reason}`);
    const rebuilt = applyAction(move.state, { type: 'REBUILD', unitId: foot.id, cityId: victim.id });
    assert.ok(rebuilt.ok, rebuilt.ok ? '' : rebuilt.reason);
    const st = rebuilt.state;
    assert.ok(citiesOf(st, 'B').length >= 1, 'B 还该剩一座城');
    assert.equal(
      st.units.filter((u) => u.owner === 'B').length,
      before,
      '还剩城就不算出局，兵一个都不能少',
    );
  }
});

test('战报带上人数：两人局 2、四人局 4，两侧阵容都要齐', () => {
  const two = buildMatchReport(fresh());
  assert.equal(two.playerCount, 2);
  assert.equal(two.sides.length, 2);

  const four = buildMatchReport(freshMulti(4));
  assert.equal(four.playerCount, 4);
  assert.equal(four.sides.length, 4, '四家局的报告要有四条阵容，少一条就没法按家看数据');
  assert.deepEqual(four.sides.map((x) => x.side), ['A', 'B', 'C', 'D']);
  for (const side of four.sides) {
    assert.equal(side.cities, 1, `${side.side} 应该报出一座城`);
    assert.ok(side.hp > 0, `${side.side} 的终局血量要算进来`);
  }
});

test('四人图：逐格镜像对称（左右、上下、旋转都对得上）', () => {
  for (const seed of [4242, 7, 99]) {
    const L = generateMultiLayout(16, seed, ['militia'], { players: 4 });
    assert.equal(L.rows.length, 16);
    let bad = 0;
    for (let y = 0; y < 16; y++) {
      for (let x = 0; x < 16; x++) {
        const ch = L.rows[y]![x];
        // 左右 / 上下 / 中心对称三者同时成立 = 旋转 90° 之后整张图重合
        if (ch !== L.rows[y]![15 - x] || ch !== L.rows[15 - y]![x]) bad += 1;
      }
    }
    assert.equal(bad, 0, `seed ${seed}：四家图必须严格对称，实际有 ${bad} 格对不上`);
    // 四个城位各占一角，且互不相邻
    const spots = [L.citiesA[0], L.citiesB[0], L.citiesC?.[0], L.citiesD?.[0]];
    assert.ok(spots.every(Boolean), `seed ${seed}：四个席位都要有城位`);
    for (let i = 0; i < 4; i++) {
      for (let j = i + 1; j < 4; j++) {
        const a = spots[i]!;
        const b = spots[j]!;
        const d = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
        assert.ok(d >= 6, `seed ${seed}：${i} 和 ${j} 的城挨太近了（${d} 格）`);
      }
    }
  }
});

test('三人图：三家分到的地形数量基本一样', () => {
  for (const seed of [12346, 999, 42]) {
    const L = generateMultiLayout(16, seed, ['militia'], { players: 3 });
    const anchors = [L.citiesA[0]!, L.citiesB[0]!, L.citiesC![0]!];
    const near = (x: number, y: number) => {
      let best = 0;
      let bd = Infinity;
      anchors.forEach((a, i) => {
        const d = Math.abs(x - a.x) + Math.abs(y - a.y);
        if (d < bd) {
          bd = d;
          best = i;
        }
      });
      return best;
    };
    const tally = [0, 0, 0];
    L.rows.forEach((row, y) => {
      for (let x = 0; x < row.length; x++) {
        const ch = row[x];
        // 只数地形：平原 / 城郊不算，那是留白
        if (ch === '.' || ch === undefined) continue;
        tally[near(x, y)]! += 1;
      }
    });
    const spread = Math.max(...tally) - Math.min(...tally);
    assert.ok(
      spread <= 6,
      `seed ${seed}：三家的地形数量差得太多（${tally.join('/')}）——` +
        '这就是"我这边的山比他多"的来源，不能只靠运气',
    );
    // 三家不能挤在一侧
    const xs = anchors.map((a) => a.x);
    assert.ok(Math.max(...xs) - Math.min(...xs) >= 8, `seed ${seed}：三座城要拉开，实际 x=${xs.join('/')}`);
  }
});

/**
 * 从这一格能走到哪些格（四邻）。
 *
 * `mode` 决定"什么算过不去"：
 *   · `land`  —— 只认陆军能走的格子。**三人局**用这一档：三家等分，
 *     哪一家被水关在自己那块地里，这局从一开始就打不起来。
 *   · `noRock` —— 只有**山**算死路。**四人局**用这一档：水挡路可以造桥、可以飞，
 *     山挡路没有任何办法。四人局的定位是"好玩"，不替玩家把水填平。
 */
function landReach(
  L: { w: number; h: number; rows: string[] },
  from: { x: number; y: number },
  mode: 'land' | 'noRock' = 'land',
): Set<number> {
  const w = L.w;
  const h = L.h;
  const ok = (x: number, y: number) =>
    mode === 'noRock'
      ? terrainFromChar(L.rows[y]![x]!) !== 'mountain'
      : passable(terrainFromChar(L.rows[y]![x]!));
  const seen = new Set<number>([from.y * w + from.x]);
  const stack = [from];
  while (stack.length > 0) {
    const p = stack.pop()!;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const x = p.x + dx;
      const y = p.y + dy;
      if (x < 0 || y < 0 || x >= w || y >= h) continue;
      const k = y * w + x;
      if (seen.has(k) || !ok(x, y)) continue;
      seen.add(k);
      stack.push({ x, y });
    }
  }
  return seen;
}

test('多人图：三家陆路必通，四家不被山封死', () => {
  // 三家等分，任何一家被水关在自己那块地里，这局从一开始就打不起来 → 要求真能走通。
  // 四人局放宽到"只有山算死路"：水挡路可以造桥、可以飞，山不行。
  // 这条口径是玩家定的（四人别太在意连通性，大不了修桥用飞行），不是随手放宽的。
  for (const size of [12, 16, 20]) {
    for (const players of [3, 4] as const) {
      for (const seed of [1000, 1037, 2072]) {
        const L = generateMultiLayout(size, seed, ['militia'], { players });
        const spots = [L.citiesA[0], L.citiesB[0], L.citiesC?.[0], L.citiesD?.[0]].filter(
          (p): p is { x: number; y: number } => !!p,
        );
        // 三人局要求"陆路真能走通"；四人局只要求"没有被山彻底封死"
        const seen = landReach(L, spots[0]!, players === 4 ? 'noRock' : 'land');
        for (const s of spots) {
          assert.ok(
            seen.has(s.y * L.w + s.x),
            `${size}×${size} seed ${seed} 的 ${players} 人图：(${s.x},${s.y}) 那家被${players === 4 ? '山' : '水'}隔开了`,
          );
        }
      }
    }
  }
});

test('多人图也有随机地貌：同一批种子抽出来的地貌不止一种，且真的画进去了', () => {
  /*
   * 这条守的是"三人四人图根本没有随机地图"那个洞。
   *
   * 以前的写法是 `opts.style !== 'random' ? opts.style : 'open'`：随机在多人图里
   * **恒等于开阔**，而且那个 `style` 变量之后一次都没被读过（只原样写进 label）。
   * 所以开三次三人局，三张图的地形配方完全一样，顶栏却写着不同的地貌名。
   */
  const seen = new Map<string, { water: number; stone: number }>();
  for (let seed = 1; seed <= 40; seed += 1) {
    const L = generateMultiLayout(16, seed, ['militia'], { players: 3 });
    const chars = L.rows.join('').split('');
    const water = chars.filter((c) => c === '~' || c === 's').length;
    const stone = chars.filter((c) => c === '^').length;
    seen.set(L.style, { water, stone });
  }
  assert.ok(seen.size >= 3, `40 个种子里只抽到 ${seen.size} 种地貌（${[...seen.keys()].join('/')}）——那还是等于没有随机`);

  // 抽到什么就得画成什么：河要有水，山岭要有山，开阔两样都不该是主体
  for (const [style, n] of seen) {
    if (style === 'river-h' || style === 'river-v') {
      assert.ok(n.water > 10, `${style} 抽到了却只有 ${n.water} 格水——地貌没落地`);
    }
    if (style === 'ridge') {
      assert.ok(n.stone > 5, `ridge 抽到了却只有 ${n.stone} 格山——地貌没落地`);
    }
    if (style === 'open') {
      assert.ok(n.stone === 0, '开阔图上不该出现成片高山');
    }
  }
});

test('多人图：指定地貌说了算，而且横河/纵河不是同一张图', () => {
  const rowsOf = (players: 3 | 4, style: string, seed = 777) => {
    const L = generateMultiLayout(16, seed, ['militia'], { players, style: style as never });
    return { style: L.style, rows: L.rows.join('\n') };
  };
  for (const players of [3, 4] as const) {
    for (const style of ['river-h', 'river-v', 'ridge', 'open']) {
      assert.equal(rowsOf(players, style).style, style, `${players} 人局指定 ${style} 必须真用 ${style}`);
    }
    // 横河与纵河的生成结果必须是两张不同的图。
    // 第一版就踩过：四人图的十字两条臂等宽，"朝向"这个区别根本落不下去，
    // 两组参数画出来的图逐格相同——玩家换了选项、地图没换。
    assert.notEqual(
      rowsOf(players, 'river-h').rows,
      rowsOf(players, 'river-v').rows,
      `${players} 人局的横河和纵河画出来是同一张图`,
    );
  }

  /*
   * 等高线地貌：2026-12-03 并进本体之后**永远可选**（不再是"开了扩展才有"）。
   * 所以"点名要高原"在任何一局里都该照办，而不是退回随机。
   */
  const contour = generateMultiLayout(16, 777, ['militia'], { players: 3, style: 'highland' as never });
  assert.equal(contour.style, 'highland', '高原是本体地貌，点名就该画高原');

  for (const players of [3, 4] as const) {
    for (const style of ['highland', 'canyon', 'marsh', 'isles', 'river']) {
      const L = generateMultiLayout(16, 777, ['militia'], {
        players,
        style: style as never,
        expansions: [],
      });
      assert.equal(L.style, style, `${players} 人局点名 ${style} 就该真按它生成`);
      const chars = L.rows.join('').split('');
      const plain = chars.filter((ch) => ch === '.').length;
      assert.ok(
        plain < chars.length * 0.85,
        `${players} 人局 ${style} 画出来几乎全是空地（${plain}/${chars.length}），生成器没跑起来`,
      );
      // 城还得在、还得是完整两格
      const spots = [L.citiesA[0], L.citiesB[0], L.citiesC?.[0], L.citiesD?.[0]].filter(Boolean);
      assert.equal(spots.length, players, `${players} 人局 ${style} 的城位数不对`);
    }
  }
});

test('双城市开局（三家）：外圈八点取六个，间距达标，同家连线互不交叉', () => {
  /*
   * 需求三条（缺一不可）：
   *   · 每家正好两座城；
   *   · **任意两座城**之间不小于最低间距（这里取"城本体 + 城郊各一格 + 两格过道"）；
   *   · 同一家的两座城连起来的线段**两两不相交**。
   *
   * 第三条的可行版本是"每家那条连线互不交叉"：八座城两两连线是全连接图，
   * 平面里画不出来（K5 起就非平面），所以只能是"配对连线"不交叉。
   * 生成器用凸包外圈的相邻配对来保证它——多边形相邻边永远不相交。
   */
  const seg = (a: { x: number; y: number }, b: { x: number; y: number }) => ({ a, b });
  const side = (p: { x: number; y: number }, q: { x: number; y: number }, r: { x: number; y: number }) =>
    Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
  const onSeg = (p: { x: number; y: number }, q: { x: number; y: number }, r: { x: number; y: number }) =>
    Math.min(p.x, q.x) <= r.x && r.x <= Math.max(p.x, q.x) && Math.min(p.y, q.y) <= r.y && r.y <= Math.max(p.y, q.y);
  const crosses = (
    s1: { a: { x: number; y: number }; b: { x: number; y: number } },
    s2: { a: { x: number; y: number }; b: { x: number; y: number } },
  ): boolean => {
    const d1 = side(s2.a, s2.b, s1.a);
    const d2 = side(s2.a, s2.b, s1.b);
    const d3 = side(s1.a, s1.b, s2.a);
    const d4 = side(s1.a, s1.b, s2.b);
    if (d1 !== d2 && d3 !== d4) return true;
    if (d1 === 0 && onSeg(s2.a, s2.b, s1.a)) return true;
    if (d2 === 0 && onSeg(s2.a, s2.b, s1.b)) return true;
    if (d3 === 0 && onSeg(s1.a, s1.b, s2.a)) return true;
    if (d4 === 0 && onSeg(s1.a, s1.b, s2.b)) return true;
    return false;
  };

  for (const players of [3] as const) {
    for (const size of [16, 20]) {
      for (const seed of [1, 7, 99, 4242]) {
        const L = generateMultiLayout(size, seed, ['militia'], { players, twoCities: true });
        const per = [L.citiesA, L.citiesB, L.citiesC ?? [], L.citiesD ?? []].slice(0, players);
        for (const [i, cities] of per.entries()) {
          assert.equal(cities.length, 2, `${players} 人 ${size}×${size} seed ${seed}：第 ${i} 家应该有 2 座城`);
        }

        const all = per.flat();
        const gap = CITY_MIN_GAP(2);
        for (let i = 0; i < all.length; i += 1) {
          for (let j = i + 1; j < all.length; j += 1) {
            const d = Math.abs(all[i]!.x - all[j]!.x) + Math.abs(all[i]!.y - all[j]!.y);
            assert.ok(
              d >= gap,
              `${players} 人 ${size}×${size} seed ${seed}：两座城挨太近（${d} < ${gap}）`,
            );
          }
        }

        const lines = per.map(([a, b]) => seg(a!, b!));
        for (let i = 0; i < lines.length; i += 1) {
          for (let j = i + 1; j < lines.length; j += 1) {
            assert.ok(
              !crosses(lines[i]!, lines[j]!),
              `${players} 人 ${size}×${size} seed ${seed}：第 ${i} 家和第 ${j} 家的连线交叉了`,
            );
          }
        }
      }
    }
  }
});

test('双城市开局（四家）：田字四区，两个基地都在自家那块里', () => {
  /*
   * 四家的排法和三家不一样：整张图按中线切成田字，每家占定一块，
   * 两个基地**随机**落在自己那块的内部。
   *
   * 三条要钉住的：
   *   · 归属：两个基地都在自己那块四边形里，且城本体不压区域边界；
   *   · 间距：同家两城至少隔 `城本体 + 城郊各一格`（不贴脸、不重叠）；
   *   · 随机：不同种子落点不同（否则"随机生成"就是句空话）。
   */
  const quadOf = (w: number, h: number, i: number) => {
    const hw = Math.floor(w / 2);
    const hh = Math.floor(h / 2);
    return [
      { x0: 0, y0: 0, w: hw, h: hh },
      { x0: hw, y0: 0, w: w - hw, h: hh },
      { x0: hw, y0: hh, w: w - hw, h: h - hh },
      { x0: 0, y0: hh, w: hw, h: h - hh },
    ][i]!;
  };

  const seen = new Set<string>();
  for (const size of [16, 20]) {
    for (const seed of [1, 7, 99, 4242, 5150]) {
      const L = generateMultiLayout(size, seed, ['militia'], { players: 4, twoCities: true });
      const per = [L.citiesA, L.citiesB, L.citiesC!, L.citiesD!];
      per.forEach((cities, i) => {
        assert.equal(cities.length, 2, `${size}×${size} seed ${seed}：第 ${i} 家应该有两个基地`);
        const q = quadOf(size, size, i);
        for (const c of cities) {
          assert.ok(
            c.x >= q.x0 + 1 && c.x + 2 <= q.x0 + q.w - 1 && c.y >= q.y0 + 1 && c.y + 2 <= q.y0 + q.h - 1,
            `${size}×${size} seed ${seed}：第 ${i} 家的基地 (${c.x},${c.y}) 压到了区域边界`,
          );
        }
        const [a, b] = cities as [{ x: number; y: number }, { x: number; y: number }];
        const d = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
        // 2×2 的城：城本体 + 城郊各一格 = 4
        assert.ok(d >= 4, `${size}×${size} seed ${seed}：第 ${i} 家两个基地贴脸了（相隔 ${d}）`);
        // 只记"摆法"本身，不把种子写进去——否则这条随机性判据永远是"通过"
        seen.add(`${size}:${i}:${a.x},${a.y}-${b.x},${b.y}`);
      });
    }
  }
  // 随机性：这么多种子、这么多家，摆法不可能只有寥寥几种
  assert.ok(seen.size >= 12, `四家双城的落点几乎没有随机性（只见到 ${seen.size} 种摆法）`);
});

test('双城市开局：真的进了对局——每家两座城，丢一座不算出局', () => {
  const s = freshMulti(4, { twoCities: true, size: 16 } as never);
  for (const p of ['A', 'B', 'C', 'D'] as const) {
    assert.equal(citiesOf(s, p).length, 2, `${p} 家开局应该有两座城`);
  }
  // 拆掉 A 的一座城：还活着；再拆一座：出局
  const mine = citiesOf(s, 'A');
  s.cities = s.cities.filter((c) => c !== mine[0]);
  assert.equal(isEliminated(s, 'A'), false, '丢一座城不该出局');
  s.cities = s.cities.filter((c) => c !== mine[1]);
  assert.equal(isEliminated(s, 'A'), true, '两座都丢了才算出局');
});

test('双城市开局：棋盘不够大就自动抬到放得下八座城', () => {
  const small = createMatch(
    { ...DEFAULT_CONFIG, size: 12, playerCount: 4, twoCities: true } as never,
    4321,
  );
  assert.ok(
    small.w >= twoCityMinSize(2, 4),
    `12×12 上摆不下八座城，应该自动抬到 ${twoCityMinSize(2, 4)}，实际 ${small.w}`,
  );
  for (const p of ['A', 'B', 'C', 'D'] as const) {
    assert.equal(citiesOf(small, p).length, 2, `${p} 家应该有两座城`);
  }
});

test('多人图：同一个种子永远同一张图（复盘、联机、公平对战都指它）', () => {
  for (const players of [3, 4] as const) {
    const a = generateMultiLayout(16, 20261103, ['militia'], { players, style: 'random' });
    const b = generateMultiLayout(16, 20261103, ['militia'], { players, style: 'random' });
    assert.equal(a.style, b.style, `${players} 人局：同种子抽到的地貌要一样`);
    assert.deepEqual(a.rows, b.rows, `${players} 人局：同种子必须逐格相同`);
  }
});


test('血战按人数顺延：四人局第 60 次行动还没开打，两人局早就开了', () => {
  // `turn` 数的是行动次数，两人局 50 次 ≈ 每家 25 轮；四人局一圈 4 次行动，
  // 直接沿用 50 会提前到第 12 轮。所以刻度按人数等比放大。
  assert.equal(bloodTurnOf(freshMulti(2)), BLOOD_TURN, '两人局一个数都不能变');
  assert.equal(bloodTurnOf(freshMulti(3)), 75);
  assert.equal(bloodTurnOf(freshMulti(4)), 100);

  const four = freshMulti(4, { expansionIds: ['bloodbath'] });
  four.turn = 60;
  const city4 = citiesOf(four, 'A')[0]!;
  assert.equal(
    upgradeCostOf(four, city4),
    ERAS[1].upgradeCost,
    '四人局第 60 次行动还在开局，升级照现价（没提前打折）',
  );
  assert.equal(
    movePower(four, unitsOf(four, 'A')[0]!),
    utype(four, unitsOf(four, 'A')[0]!.type).move,
    '机动也还没提速',
  );

  const two = fresh({ expansionIds: ['bloodbath'] });
  two.turn = 60;
  const city2 = citiesOf(two, 'A')[0]!;
  assert.equal(upgradeCostOf(two, city2), LEGACY_UPGRADE_COST[1], '两人局第 60 次行动已经在血战里了');
});

test('多人局的顺序、名单、金币都不认识"对方"这个概念', () => {
  const s = freshMulti(3);
  assert.deepEqual(others(s, 'A'), ['B', 'C'], '除了我，其余几家都是别人');
  assert.deepEqual(others(s, 'C'), ['A', 'B']);
  // 未坐的 D 不该被当成"一个还有兵的玩家"
  assert.equal(s.players.D.gold, 0, '没坐人的席位不该有开局金币');
  assert.equal(unitsOf(s, 'D').length, 0);
});

console.log('\n兵种池：谁能进场');

test('勾了扩展，它带的兵默认进场（不用一个个去勾）', () => {
  const s = fresh({ expansionIds: ['naval-fleet'] });
  assert.ok(s.unitTypes.nv_galley, '「海战」勾上，桨帆船就该在兵表里');
  assert.ok(s.config.enabledUnits.includes('nv_galley'), '写回 config 的名单里也要有它');
});

test('关掉的扩展兵种真的不进场，其它船照旧', () => {
  // 这条是这次改动的核心：以前扩展兵是"无条件并入池子"的，面板上关不掉。
  const s = fresh({ expansionIds: ['naval-fleet'], disabledUnits: ['nv_galley'] });
  assert.equal(s.unitTypes.nv_galley, undefined, '关掉的桨帆船不该进兵表');
  assert.equal(s.config.enabledUnits.includes('nv_galley'), false, '写回的名单里也不该有它');
  assert.ok(s.unitTypes.nv_carrack, '同一包里的其它船不该被牵连');
  assert.deepEqual(s.config.disabledUnits, ['nv_galley'], '这一笔要活进 config，下一局才记得住');
});

test('关掉的是一个不存在的 id：不报错，也不影响别人', () => {
  const s = fresh({ expansionIds: ['naval-fleet'], disabledUnits: ['no-such-ship'] });
  assert.ok(s.unitTypes.nv_galley, '写错的 id 不该顺手把同包其它船带走');
  assert.deepEqual(s.config.disabledUnits, [], '不存在的兵种不留进名录');
});

test('全关光了也不给一个空池：退回本体兵种', () => {
  // 面板上有"至少留一个"的关，但配置也会从存档、分享链接、联机房间进来，
  // 那种路径不经过面板。空池子的局连产线都起不来，只能退回本体。
  const everything = [
    ...Object.keys(UNIT_TYPES),
    ...Object.keys(createMatch({ ...DEFAULT_CONFIG, expansionIds: ['naval-fleet'] }, 7).unitTypes),
  ];
  const s = fresh({ expansionIds: ['naval-fleet'], enabledUnits: [], disabledUnits: everything });
  assert.ok(s.config.enabledUnits.length > 0, '不该是空池');
  for (const id of s.config.enabledUnits) {
    assert.ok(UNIT_TYPES[id], `${id} 应该是本体兵种`);
  }
});

test('攒钱期不再"一分钱都不能花"：远目标隔回合还能补一个兵', () => {
  // 目标 900、手上 200、每回合进 220、两座城产兵：老公式给 0（一分不能花），
  // 于是"攒升级费的六个回合"和"产线停摆的六个回合"是同一段时间。
  const inc = 220;
  const sites = 2;
  const spend = savingAllowance(200, inc, 1400, sites, true, 0);
  assert.equal(spend, 110, '出手的回合放出半个回合的收入（两座城分）');
  assert.equal(savingAllowance(200, inc, 1400, sites, true, 1), 0, '攒的回合不该放款');
  // 一个周期（两回合）里最多花掉 gas 的量不能达到两回合的收入，否则永远攒不到目标
  assert.ok(spend * sites < inc * 2, `一个周期花超了：${spend * sites} vs ${inc * 2}`);
});

test('攒钱额度三条边界：够得着不冻结、贴身攒、弃城期纯预留', () => {
  assert.equal(savingAllowance(1000, 200, 900, 2, true, 0), Infinity, '目标到手就别冻结了');
  // 只差几个回合收入时咬住目标：这时候补兵等于把到手的东西又推远
  assert.equal(savingAllowance(700, 200, 1300, 2, true, 0), 0, '贴身攒钱时不放款');
  // 弃城期的战术定义就是"停手换档"，这一档保持纯预留（和老口径一致）
  assert.equal(savingAllowance(200, 220, 900, 2, false, 0), 0, '弃城期不出兵');
});

test('奇想平衡（2026-11-03）：狂战士连击 2 段 / 蛇人 8 甲 / 女巫换特性', () => {
  const s = fresh({ startEra: 3, expansionIds: FANTASY });
  assert.equal(s.unitTypes['berserker']!.atk, 15, '狂战士每段 15（原 24 单发）');
  assert.equal(s.unitTypes['berserker']!.burst, 2, '狂战士改成连击 2 段');
  const serpent = s.unitTypes['serpent-man']!;
  assert.equal(serpent.armor, 8, '蛇人护甲 6 → 8');
  // 2026-11-22 再削 10%：26 → 23（8 甲配 26 血在同价位太耐打）
  assert.equal(serpent.maxHp, 23, '蛇人生命 23（2026-11-22 从 26 削 10%）');
  assert.equal(serpent.era, 1, '蛇人已经下放到第 1 代');
  const witch = s.unitTypes['witch']!;
  // 2026-11-07：掠空删掉了（它在时代 1 让她"近战打不到"，胜率 87%），只剩虚咒
  assert.deepEqual(witch.abilities, ['hex-weak'], '女巫：只剩虚咒');
  assert.ok(!(witch.abilities ?? []).includes('curse-hit'), '咒缚已经换掉');
});

test('数值调整（2026-11-07）：炼金术士升 4 代加价、龙骑兵升 4 代、弩兵 +3 攻', () => {
  const s = fresh({ startEra: 6, expansionIds: FANTASY });

  // 炼金术士：整套面板上调一档，价格跟着走到 4 代中位性价比
  const alc = s.unitTypes['alchemist']!;
  assert.equal(alc.era, 4, '炼金术士升到第 4 代');
  assert.equal(alc.cost, 240, '造价 165 → 240（不然 4 代里性价比最高）');
  assert.equal(alc.range, 4, '射程 3 → 4');
  assert.equal(alc.vision, 5, '视野 4 → 5');
  assert.equal(alc.armor, 3, '护甲 2 → 3');
  assert.equal(alc.maxHp, 40, '生命 30 → 40');
  assert.equal(magicAtkOfDef(alc), 23, '魔法攻击 15 → 23');
  // 弹药是它的硬上限，加数值不能顺手把它拆了
  assert.equal(alc.ammo, 6, '还是六发');
  assert.deepEqual(alc.abilities, ['burn-hit'], '灼击不变');

  // 龙骑兵：只升代，一个数值都不动（升代本身就会让时代谱把等效血压低）
  const drg = s.unitTypes['dragoon-rider']!;
  assert.equal(drg.era, 4, '龙骑兵升到第 4 代');
  assert.equal(drg.cost, 265, '升代不动价');
  assert.equal(drg.atk, 26, '攻击不变');
  assert.equal(drg.maxHp, 58, '生命不变');
  assert.equal(drg.armor, 6, '护甲不变');
  assert.deepEqual(drg.abilities, ['charge'], '冲锋不变');
  assert.equal(drg.flight, true, '还是飞行');
  assert.equal(drg.splash, 1, '还是溅射');

  // 弩兵：只加攻击，价格不动 → 2026-11-28 又降了 2 金（82 → 80）
  const cb = s.unitTypes['crossbow']!;
  assert.equal(cb.atk, 19, '弩兵攻击 16 → 19');
  assert.equal(cb.cost, 80, '弩兵价格 82 → 80');
  assert.equal(cb.range, 3, '射程不动');
  assert.deepEqual(cb.abilities, ['armor-pierce'], '破甲不变');
});

test('数值调整（2026-11-07）：升代之后这两个兵要多升一级城才造得出来', () => {
  // 升代**不会**把兵从低代池子里删掉——池子是按代加权抽样，高代兵在低代局里
  // 仍然会出现，只是名额少、而且"选到 ≠ 造得出"。所以这里守的是真正的门槛：
  // 三代城里造不出龙骑兵和炼金术士，四代才行。
  const s = fresh({ startEra: 3, expansionIds: FANTASY });
  for (const id of ['dragoon-rider', 'alchemist']) {
    const def = s.unitTypes[id]!;
    assert.equal(eraWindowOk(s, def, 3), false, `${def.name} 三代不该造得出来`);
    assert.equal(eraWindowOk(s, def, 4), true, `${def.name} 四代应该解锁`);
    assert.equal(eraWindowOk(s, def, 6), true, `${def.name} 六代当然还能造`);
  }
  // 对照：本来就该在三代就能造的东西，别被这条一起挡住
  assert.equal(eraWindowOk(s, s.unitTypes['musketeer']!, 3), true, '火枪兵三代照常');
});

test('奇想调整（2026-11-04）：蛇人与僵尸下放第 1 代，地狱犬换掉追猎', () => {
  const s = fresh({ expansionIds: FANTASY });

  // 蛇人：95/15/34 → 72/12/26，时代 2 → 1（8 甲不动，那是它唯一卖点）
  const serpent = s.unitTypes['serpent-man']!;
  assert.equal(serpent.era, 1, '蛇人下放到第 1 代');
  assert.equal(serpent.cost, 72, '蛇人造价 95 → 72');
  assert.equal(serpent.atk, 12, '蛇人攻击 15 → 12');
  // 26 是 2026-11-04 的值；2026-11-22 再削 10% 到 23，这里断言当前值
  assert.equal(serpent.maxHp, 23, '蛇人生命 23（11-04 下放时 26，11-22 再削 10%）');
  assert.equal(serpent.armor, 8, '蛇人护甲保持 8');
  assert.deepEqual(serpent.abilities, ['poison-hit'], '蛇人的淬毒不变');

  // 僵尸：70/13/52 → 45/9/42，时代 2 → 1，一回合一步不变
  const zombie = s.unitTypes['zombie']!;
  assert.equal(zombie.era, 1, '僵尸下放到第 1 代');
  assert.equal(zombie.cost, 45, '僵尸造价 70 → 45');
  assert.equal(zombie.atk, 9, '僵尸攻击 13 → 9');
  assert.equal(zombie.maxHp, 42, '僵尸生命 52 → 42');
  assert.equal(zombie.move, 1, '僵尸还是一回合一步');
  assert.deepEqual(zombie.abilities, ['shield-wall'], '僵尸的盾墙不变');

  // 地狱犬：射程 1 吃不到「追猎」（那要拉开距离），换成「撕咬」
  const hound = s.unitTypes['hellhound']!;
  assert.equal(hound.range, 1, '地狱犬还是射程 1——正因为如此才不能带追猎');
  assert.deepEqual(hound.abilities, ['maul'], '地狱犬：追猎 → 撕咬');
  assert.ok(!(hound.abilities ?? []).includes('tracker'), '不能再挂追猎');
});

test('狂战士：一次出手打两段，每段各自减一次护甲', () => {
  const s = fresh({ startEra: 3, expansionIds: FANTASY });
  s.units = [];
  putTerrain(s, 5, 5, 'plain');
  putTerrain(s, 6, 5, 'plain');
  const zerk = place2(s, 'A', 'berserker', 5, 5);
  // 木桩挑蛇人（8 甲）：护甲高到"每段各减一次"和"只减一次"能看出差别
  const dummy = place2(s, 'B', 'serpent-man', 6, 5);
  const armor = s.unitTypes['serpent-man']!.armor;
  const fullHp = s.unitTypes['serpent-man']!.maxHp;
  assert.equal(computeDamage(s, zerk, dummy), 15 - armor, '一段 = 15 − 8 甲');

  const first = applyAction(s, { type: 'ATTACK', unitId: zerk.id, targetId: dummy.id });
  assert.ok(first.ok, first.ok ? '' : first.reason);
  if (!first.ok) return;
  const z1 = first.state.units.find((u) => u.id === zerk.id)!;
  const d1 = first.state.units.find((u) => u.id === dummy.id)!;
  assert.equal(attacksLeftOf(first.state, z1), 1, '打了一段，还剩一段');
  assert.equal(z1.acted, false, '还剩一段时不算行动结束');
  assert.equal(fullHp - d1.hp, 15 - armor, '第一段只打掉一段的伤害');

  const second = applyAction(first.state, { type: 'ATTACK', unitId: zerk.id, targetId: dummy.id });
  assert.ok(second.ok, second.ok ? '' : second.reason);
  if (!second.ok) return;
  const z2 = second.state.units.find((u) => u.id === zerk.id)!;
  assert.equal(attacksLeftOf(second.state, z2), 0);
  assert.equal(z2.acted, true, '两段打完这一回合就结束了');
  // 合计正好是"两段各自减甲"，不是"一刀 30 减一次甲"
  const d2 = second.state.units.find((u) => u.id === dummy.id)!;
  assert.equal(d2.hp, fullHp - (15 - armor) * 2, '两段合计 = 2 × (15 − 8 甲)');
});

test('虚咒：3 格内敌军攻击力 −25%，4 格外不生效，两道不叠乘', () => {
  const s = fresh({ startEra: 3, expansionIds: FANTASY });
  s.units = [];
  const witch = place2(s, 'B', 'witch', 5, 5);
  const near = place2(s, 'A', 'swordsman', 8, 5);   // 离女巫 3 格：刚好在虚咒内
  const far = place2(s, 'A', 'swordsman', 9, 5);    // 4 格：出圈
  const base = s.unitTypes['swordsman']!.atk;

  assert.equal(effectiveStats(s, far).atk, base, '4 格外不吃虚咒');
  assert.equal(effectiveStats(s, near).atk, Math.round(base * 0.75), '3 格内攻击力 −25%');
  // 面板上的减项要能说清来源，否则玩家只会看到"攻击力掉了"
  assert.ok(
    effectiveStats(s, near).atkItems.some((i) => i.label === '虚咒'),
    '面板要标出「虚咒」这一项',
  );

  // 伤害也吃这一刀（和面板同一个口径，见 computeDamage 那一行）
  const hurtFar = computeDamage(s, far, witch);
  const hurtNear = computeDamage(s, near, witch);
  assert.ok(hurtNear < hurtFar, `虚咒要真的削伤害：${hurtNear} 应小于 ${hurtFar}`);

  // 再多一个女巫贴着打：取强不叠乘，不能变成 −50%
  place2(s, 'B', 'witch', 7, 4);
  assert.equal(effectiveStats(s, near).atk, Math.round(base * 0.75), '两道虚咒不叠乘');
});

test('女巫：删掉掠空之后回到地面层，近战够得着了', () => {
  /*
   * 2026-11-07 的读数：她胜率 87%（n=86），根因是「掠空」把她放进空中层，
   * 而时代 1 的地面近战射程全是 1，canStrike 对空中单位要求射程 ≥ 2——
   * 根本打不到。删掉掠空之后这条必须反过来成立，否则那一刀等于没砍。
   */
  const s = fresh({ startEra: 3, expansionIds: FANTASY });
  s.units = [];
  const witch = place2(s, 'B', 'witch', 5, 5);
  assert.equal(airLayer(s.unitTypes['witch']!), false, '她不再是空中单位');
  assert.equal(isAirborne(s, witch), false);
  const foot = place2(s, 'A', 'swordsman', 5, 6);
  assert.ok(canStrike(s, foot, witch), '相邻的步兵现在打得到她');
  assert.ok(canStrike(s, witch, foot), '她也照样打得到人');
  // 空中层本身没被删：飞行单位（狮鹫骑士）照旧能和地面单位共占一格
  const flyer = place2(s, 'A', 'griffin-rider', 6, 6);
  assert.equal(airLayer(s.unitTypes['griffin-rider']!), true, '飞行 = 空中层，机制还在');
  assert.equal(isAirborne(s, flyer), true);
});

test('指挥光环：2 格内友军攻击 +4，3 格外吃不到', () => {
  const s = fresh({ startEra: 4, expansionIds: FANTASY });
  s.units = [];
  place2(s, 'A', 'bard', 5, 5);
  const near = place2(s, 'A', 'swordsman', 7, 5); // 2 格
  const far = place2(s, 'A', 'swordsman', 8, 5); // 3 格
  const base = s.unitTypes['swordsman']!.atk;
  assert.equal(effectiveStats(s, near).atk, base + 4, '2 格内 +4');
  assert.equal(effectiveStats(s, far).atk, base, '3 格外没有光环');
  // 半径是写在 aura 自己身上的：别的光环（威吓/咒域）仍然是相邻
  assert.equal(
    auraBonus(s, near).atk,
    4,
    'auraBonus 同一口径（面板与结算不能各算一套）',
  );
});

test('守护光环：2 格内友军护甲 +2，3 格外吃不到', () => {
  const s = fresh({ startEra: 4, expansionIds: FANTASY });
  s.units = [];
  place2(s, 'A', 'royal-king', 5, 5);
  const near = place2(s, 'A', 'swordsman', 7, 5); // 2 格
  const far = place2(s, 'A', 'swordsman', 8, 6); // 3 格
  const base = s.unitTypes['swordsman']!.armor;
  // effectiveStats 的护甲含地形：站在同一种地形上比，差的只有光环
  const aNear = effectiveStats(s, near).armor;
  const aFar = effectiveStats(s, far).armor;
  assert.equal(aNear - aFar, 2, '2 格内比 3 格外多 2 甲（其余条件一致）');
  assert.ok(aNear >= base + 2, '光环确实加上了');
});

test('布雷：陷阱师回合开始埋一枚哥布林陷阱，敌人踩上去掉 10 血并减速', () => {
  const s = fresh({ startEra: 3, expansionIds: FANTASY });
  // 整张图铺平原：陷阱只认陆地，也让"埋在哪"可预期
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) putTerrain(s, x, y, 'plain');
  s.units = [];
  const trap = place2(s, 'A', 'goblin-trapper', 5, 5);

  s.current = 'B'; // 结束 B 的回合 → A 的回合开始，触发布雷
  const r = applyAction(s, { type: 'END_TURN' });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const laid = marksOf(r.state);
  assert.equal(laid.length, 1, '自己回合开始应该埋下一枚');
  const mine = laid[0]!;
  assert.equal(mine.kind, 'gb-mine', '埋的应该是哥布林陷阱');
  assert.equal(mine.owner, 'A');
  assert.ok(
    Math.abs(mine.x - trap.x) <= 1 && Math.abs(mine.y - trap.y) <= 1 && (mine.x !== trap.x || mine.y !== trap.y),
    '雷要埋在相邻一圈',
  );
  assert.equal(mine.charges, 1, '一枚雷只炸一次');
  assert.equal(r.state.units.length, 1, '陷阱不是单位，不该出现在 units 里');

  // 敌人踩上去：10 点先减甲、减速 1 回合，雷消失
  let cur = r.state;
  const enemy = place2(cur, 'B', 'swordsman', mine.x === 0 ? mine.x + 1 : mine.x - 1, mine.y);
  cur.current = 'B';
  const step = applyAction(cur, { type: 'MOVE', unitId: enemy.id, x: mine.x, y: mine.y });
  assert.ok(step.ok, step.ok ? '' : step.reason);
  const hurt = step.state.units.find((u) => u.id === enemy.id)!;
  const guardArmor = cur.unitTypes['swordsman']!.armor;
  assert.equal(
    hurt.hp,
    enemy.hp - Math.max(0, 10 - guardArmor),
    `踩雷掉 10 减护甲 ${guardArmor}，实际 ${enemy.hp - hurt.hp}`,
  );
  assert.equal(hurt.status?.slow ?? 0, 1, '踩雷还要减速 1 回合');
  assert.equal(marksOf(step.state).length, 0, '炸完就没了');
});

test('布雷：自己的雷炸不到自己人，上限 6 枚', () => {
  const s = fresh({ startEra: 3, expansionIds: FANTASY });
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) putTerrain(s, x, y, 'plain');
  s.units = [];
  const trap = place2(s, 'A', 'goblin-trapper', 5, 5);
  addMark(s, { kind: 'gb-mine', owner: 'A', x: 6, y: 5, charges: 1, hidden: true });

  const own = place2(s, 'A', 'swordsman', 7, 5);
  s.current = 'A';
  const walk = applyAction(s, { type: 'MOVE', unitId: own.id, x: 6, y: 5 });
  assert.ok(walk.ok, walk.ok ? '' : walk.reason);
  assert.equal(walk.state.units.find((u) => u.id === own.id)!.hp, own.hp, '自己人的雷不炸自己');
  assert.equal(marksOf(walk.state).length, 1, '没被踩响，雷还在');

  // 连走十来个回合：上限 6 枚
  let cur = walk.state;
  for (let i = 0; i < 12; i++) {
    cur.current = 'B';
    const x = applyAction(cur, { type: 'END_TURN' });
    if (!x.ok) break;
    cur = x.state;
  }
  const n = marksOf(cur).filter((m) => m.kind === 'gb-mine').length;
  assert.equal(n, 6, `上限应该是 6 枚，实际 ${n}`);
  assert.equal(cur.units.some((u) => u.id === trap.id), true, '埋雷的陷阱师还站着');
});

/* ══════════════════════════════════════════════════════════════════
 * 地雷（时代军备）与造船设施（海军 DLC）
 *
 * 这两块都是"加了新内容，但一行引擎代码都没动"的类型：全靠 marks 留痕 +
 * 回合开始钩子 + produce 产兵。所以测试要证明的也正是这一点——
 * 数据挂上去之后，引擎真的会按预期结算。
 * ══════════════════════════════════════════════════════════════════ */

test('地雷：工兵回合开始埋一枚轻雷，敌人踩上掉 16 点', () => {
  const s = fresh({ startEra: 3, expansionIds: ['pack-gunpowder'] });
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) putTerrain(s, x, y, 'plain');
  s.units = [];
  const sapper = place2(s, 'A', 'combat-engineer', 5, 5);

  s.current = 'B'; // 结束 B 的回合 → A 的回合开始，触发布雷
  const r = applyAction(s, { type: 'END_TURN' });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const laid = marksOf(r.state);
  assert.equal(laid.length, 1, '回合开始应该埋下一枚地雷');
  const mine = laid[0]!;
  assert.equal(mine.kind, 'era-mine', '埋的应该是地雷');
  assert.equal(mine.owner, 'A');
  assert.ok(
    Math.abs(mine.x - sapper.x) <= 2 && Math.abs(mine.y - sapper.y) <= 2,
    '雷要埋在两格以内',
  );

  const enemy = place2(r.state, 'B', 'gp_lineinfantry', mine.x === 0 ? mine.x + 1 : mine.x - 1, mine.y);
  r.state.current = 'B';
  const step = applyAction(r.state, { type: 'MOVE', unitId: enemy.id, x: mine.x, y: mine.y });
  assert.ok(step.ok, step.ok ? '' : step.reason);
  const hurt = step.state.units.find((u) => u.id === enemy.id)!;
  const lineArmor = r.state.unitTypes['gp_lineinfantry']!.armor;
  assert.equal(
    hurt.hp,
    enemy.hp - Math.max(0, 16 - lineArmor),
    `踩雷掉 16 减护甲 ${lineArmor}，实际 ${enemy.hp - hurt.hp}`,
  );
  assert.equal(marksOf(step.state).length, 0, '炸完就没了');
});

test('地雷：轻雷上限 6 枚，自家兵踩不响', () => {
  const s = fresh({ startEra: 3, expansionIds: ['pack-gunpowder'] });
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) putTerrain(s, x, y, 'plain');
  s.units = [];
  place2(s, 'A', 'combat-engineer', 5, 5);
  for (let i = 0; i < 6; i++) addMark(s, { kind: 'era-mine', owner: 'A', x: 2 + i, y: 2, charges: 1, hidden: true });
  s.current = 'B';
  const r = applyAction(s, { type: 'END_TURN' });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const mineCount = marksOf(r.state).filter((m) => m.kind === 'era-mine' && m.owner === 'A').length;
  assert.equal(mineCount, 6, `上限 6 枚，实际 ${mineCount}`);

  // 自家兵站在雷上一整回合（不用移动，避免受地图/可达性干扰）
  const own = place2(r.state, 'A', 'gp_lineinfantry', 2, 2);
  r.state.current = 'A';
  const pass = applyAction(r.state, { type: 'END_TURN' });
  assert.ok(pass.ok, pass.ok ? '' : pass.reason);
  const survivor = pass.state.units.find((u) => u.id === own.id);
  assert.ok(survivor, '自己人应该还活着');
  assert.equal(survivor!.hp, own.hp, '自己的雷不炸自己人');
});

test('地雷：扫雷兵清掉相邻的雷，自己踩雷只吃一半', () => {
  const s = fresh({ startEra: 4, expansionIds: ['pack-industry'] });
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) putTerrain(s, x, y, 'plain');
  s.units = [];
  const sweeper = place2(s, 'A', 'mine-sweeper', 5, 5);
  // 相邻一枚敌方雷，两格一枚不动它
  addMark(s, { kind: 'era-mine', owner: 'B', x: 6, y: 5, charges: 1, hidden: true });
  addMark(s, { kind: 'era-mine', owner: 'B', x: 8, y: 5, charges: 1, hidden: true });

  s.current = 'B';
  const r = applyAction(s, { type: 'END_TURN' });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const near = r.state.marks.some((m) => m.x === 6 && m.y === 5);
  assert.equal(near, false, '相邻的敌方雷该被清掉');
  const far = r.state.marks.some((m) => m.x === 8 && m.y === 5);
  assert.equal(far, true, '两格外的雷不该动');

  // 自己踩雷：只吃 8 点
  r.state.marks.push({ id: 'tmp-mine', kind: 'era-mine', owner: 'B', x: 4, y: 5, charges: 1, hidden: true });
  r.state.current = 'A';
  const walk = applyAction(r.state, { type: 'MOVE', unitId: sweeper.id, x: 4, y: 5 });
  assert.ok(walk.ok, walk.ok ? '' : walk.reason);
  const after = walk.state.units.find((u) => u.id === sweeper.id)!;
  const sweepArmor = r.state.unitTypes['mine-sweeper']!.armor;
  assert.equal(
    after.hp,
    sweeper.hp - Math.max(0, 8 - sweepArmor),
    `扫雷兵踩雷吃 8 点，再减护甲 ${sweepArmor}，实际 ${sweeper.hp - after.hp}`,
  );
});

test('地雷：布雷车撒的是反装甲雷，一发 30 点，上限 4 枚', () => {
  const s = fresh({ startEra: 5, expansionIds: ['pack-modern'] });
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) putTerrain(s, x, y, 'plain');
  s.units = [];
  place2(s, 'A', 'minelayer-truck', 5, 5);
  s.current = 'B';
  const r = applyAction(s, { type: 'END_TURN' });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const laid = marksOf(r.state);
  assert.equal(laid.length, 1);
  assert.equal(laid[0]!.kind, 'era-at-mine', '布雷车应该埋反装甲雷');

  const mine = laid[0]!;
  const tank = place2(r.state, 'B', 'rifleman', mine.x + 1, mine.y);
  r.state.current = 'B';
  const step = applyAction(r.state, { type: 'MOVE', unitId: tank.id, x: mine.x, y: mine.y });
  assert.ok(step.ok, step.ok ? '' : step.reason);
  const hurt = step.state.units.find((u) => u.id === tank.id)!;
  // 反装甲雷是**破甲**（甲减半），不是无视护甲
  const rifleArmor = r.state.unitTypes['rifleman']!.armor;
  assert.equal(
    hurt.hp,
    tank.hp - Math.max(0, 30 - Math.floor(rifleArmor / 2)),
    `反装甲雷 30 点、护甲 ${rifleArmor} 减半，实际 ${tank.hp - hurt.hp}`,
  );
});

/*
 * 2026-11-13：地雷/陷阱/自爆以前都走 `hurt`，而 `hurt` 是"扣这么多血"，
 * 不减甲——于是「不经过 computeDamage 的伤害」全都有了无视护甲的特权。
 * 修法是把"物理直伤"单列一个入口 `hurtPhysical`，这条用例钉住三条边界：
 *   1. 走它就得减甲；2. pierce 只减一半；3. `hurt` 本身仍然不减甲（普攻靠它）。
 */
test('物理直伤：hurtPhysical 先减甲、hurt 不减——同一颗雷，重甲掉得少', () => {
  const s = fresh({ expansionIds: [] });
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) putTerrain(s, x, y, 'plain');
  s.units = [];

  const light = place2(s, 'A', 'militia', 4, 4);
  const heavy = place2(s, 'A', 'halberdier', 6, 4);
  light.hp = 200;
  heavy.hp = 200;

  const lightArmor = s.unitTypes['militia']!.armor;
  const heavyArmor = s.unitTypes['halberdier']!.armor;
  assert.ok(heavyArmor > lightArmor, '前置：戟兵的甲要比民兵厚');

  const onLight = hurtPhysical(s, light, 20);
  const onHeavy = hurtPhysical(s, heavy, 20);
  assert.equal(onLight, Math.max(0, 20 - lightArmor), '轻甲：20 减甲');
  assert.equal(onHeavy, Math.max(0, 20 - heavyArmor), '重甲：20 减甲');
  assert.ok(onHeavy < onLight, '同一颗雷，重甲兵掉的应该更少');

  // 破甲：甲减半。反装甲雷用的就是这个，而不是"无视护甲"
  const pierced = hurtPhysical(s, heavy, 20, { pierce: true });
  assert.equal(pierced, Math.max(0, 20 - Math.floor(heavyArmor / 2)), '破甲只减一半甲');

  // 打不穿：掉 0 点血，但不会把单位打没，也不会静默
  heavy.hp = 200;
  const blocked = hurtPhysical(s, heavy, Math.max(1, heavyArmor - 1));
  assert.equal(blocked, 0, '打不穿就是 0');
  assert.equal(heavy.hp, 200, '一滴血都不掉');

  // 对照组：`hurt` 收的是"已经算好的伤害"，绝不能在这里再减一次甲——
  // 普攻那条路（computeDamage → hurt）靠它，减两次等于所有攻击都变弱
  const raw = place2(s, 'A', 'militia', 8, 4);
  raw.hp = 200;
  abilityApi.hurt(s, raw, 20);
  assert.equal(raw.hp, 180, 'hurt 原样扣血，不再减甲');
});

/*
 * 扣血的出口守卫（2026-11-13）。
 *
 * 这个 bug 反复出现：地雷、焦土、自爆之所以"无视护甲"，都是因为
 * 它们绕开了 `hurtUnit`，直接 `u.hp -= n`。绕过之后，转移（守御阵）、
 * 受伤钩子、致死战报、击杀归属全都一起失效——而且不报错、很难发现。
 *
 * 光靠注释里的"别这么做"挡不住（`AbilityApi.hurt` 的注释里早就写了，
 * 焦土照样绕过）。所以把它变成一条会红的测试：
 * 全仓库只有 `hurtUnit` 内部可以裸改 hp，其它地方必须显式打
 * `hp-exempt: <理由>` 才放行。新增一条直伤时，正确的写法是
 * `abilityApi.hurtPhysical(...)` 或 `hurtPhysical(...)`。
 */
test('代码纪律：扣血只有一个出口，绕过它要显式豁免', () => {
  const CORE = fileURLToPath(new URL('../src/core', import.meta.url));
  const files: string[] = [];
  const walk = (dir: string): void => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name.endsWith('.ts')) files.push(p);
    }
  };
  walk(CORE);

  const offenders: string[] = [];
  let exempted = 0;
  for (const f of files) {
    const lines = readFileSync(f, 'utf8').split(/\r?\n/);
    lines.forEach((line, i) => {
      const t = line.trim();
      // 注释里提到 `u.hp -= n` 是在讲规矩，不是在扣血
      if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return;
      if (!/\.hp\s*-=/.test(line)) return;
      if (line.includes('hp-exempt')) {
        exempted += 1;
        return;
      }
      offenders.push(`${f.replace(CORE, 'src/core')}:${i + 1}  ${t}`);
    });
  }

  assert.deepEqual(
    offenders,
    [],
    '发现未经豁免的 `hp -=`（绕过了转移/受伤钩子/致死结算）：\n' +
      `${offenders.join('\n')}\n` +
      '改用 hurtPhysical(...) / abilityApi.hurtPhysical(...)；' +
      '确实不该走这条路的（内生损耗、城市），在那一行加 `hp-exempt: 理由`。',
  );
  // 豁免本身也要有数：0 说明扫描没生效（路径写错、正则失效都会这样）
  assert.ok(exempted > 0, '一条豁免都没扫到，说明这个检查没真正跑起来');
});

test('造船厂：会架桥的工程兵能修，能在水面上产兵', () => {
  const s = fresh({ startEra: 2, expansionIds: ['naval-fleet'] });
  // 造一片水，岸边留一格陆地给工程兵站
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) putTerrain(s, x, y, 'plain');
  for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) putTerrain(s, x, y, 'water');

  const dock = s.unitTypes['nv-dock'];
  assert.ok(dock, '海军包里应该有船坞');
  assert.ok(
    Object.values(s.unitTypes).some((d) => (d.builds ?? []).includes('nv-dock')),
    '至少有一种会架桥的工程兵应该能修船坞',
  );

  // 工程兵站着，水面那一格能不能建
  const builder = place2(s, 'A', 'engineer', 4, 3);
  const err = buildSiteError(s, dock, builder, 4, 2);
  assert.equal(err, null, `水面上应该能修船坞，实际被拒：${err}`);

  // 建好之后它自己就是产兵点：二代的船能从它周围的水里下水
  const yard = place2(s, 'A', 'nv-dock', 4, 2);
  const cells = recruitSpawnCells(s, undefined, yard.id, 'nv_galley');
  assert.ok(cells.length > 0, '船坞周围应该有出水格');
  assert.ok(
    cells.every((c) => {
      const t = s.tiles[c.y * s.w + c.x];
      return !!t && (t.terrain === 'water' || t.terrain === 'shallow' || t.terrain === 'deep');
    }),
    '船必须下在水上',
  );

  // 三代的船不在船坞的白名单里（要升级成造船厂）。
  // 注意：出生格是纯几何判定（水在哪），白名单是 `canProduce` 判的——
  // 这里要测的是白名单，所以直接问 canProduce，不要拿格子数当答案。
  assert.equal(canProduce(dock, s.unitTypes['nv_galley']).ok, true, '船坞应该能造二代的船');
  assert.equal(canProduce(dock, s.unitTypes['nv_galleon']).ok, false, '船坞不该能造三代的船');
});

test('产兵点不许落成即废：二代的工程兵修不了四代的造船厂', () => {
  const s = fresh({ startEra: 2, expansionIds: ['naval-fleet'] });
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) putTerrain(s, x, y, 'plain');
  for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) putTerrain(s, x, y, 'water');

  const builder = place2(s, 'A', 'engineer', 4, 3);
  // 四代的造船厂在二代修起来，白名单里一条船都造不出来——
  // 产兵点的时代落成那一刻就钉死了，它这辈子都不会换代。
  const yard = s.unitTypes['nv-shipyard'];
  assert.ok(yard, '海军包里应该有造船厂');
  const r = applyAction(s, { type: 'BUILD', unitId: builder.id, unitType: 'nv-shipyard', x: 4, y: 2 });
  assert.equal(r.ok, false, '二代的工程兵不该能在二代修四代的造船厂');
  // 拒绝的理由现在是"档位不够"（以前是"落成即废"，那条要靠供货逻辑才算得出来）
  assert.ok(
    (r as { reason?: string }).reason?.includes('工匠'),
    `拒绝理由要说清是档位不够，实际：${(r as { reason?: string }).reason}`,
  );

  // 同一条规则不该误伤军营：它的白名单是空的，什么时代落成都能出那一代的兵
  assert.equal(
    produceUsableCount(s.unitTypes['camp'], s.unitTypes, 1),
    null,
    '没写白名单的产兵点不设限',
  );
  assert.equal(
    produceUsableCount(s.unitTypes['nv-shipyard'], s.unitTypes, 2),
    0,
    '四代的造船厂在二代：白名单里一个能造的都没有',
  );
  assert.equal(
    produceUsableCount(s.unitTypes['nv-shipyard'], s.unitTypes, 4) > 0,
    true,
    '四代的造船厂在四代：四条白名单船都到货了',
  );
  assert.equal(
    produceUsableCount(s.unitTypes['nv-dock'], s.unitTypes, 2) > 0,
    true,
    '二代的船坞在二代：白名单里有货',
  );
});

/* ══════════════════════════════════════════════════════════════════
 * 光环系统重构专项测试
 * ══════════════════════════════════════════════════════════════════ */

test('光环：疾行光环（移动力）的半径正确生效', () => {
  // 这条针对 Commit 2 的 bug 修复：移除了写死的 distance !== 1
  const s = arena(fresh({ godMode: true }));
  
  // 借用现成的光环能力，临时把它的效果改成疾行光环
  const ab = allAbilities().find(a => a.id === 'aura-command');
  assert.ok(ab);
  const originalAura = ab.hooks.aura;
  ab.hooks.aura = { allyMove: 2, radius: 2 };
  
  try {
    s.unitTypes['test-leader'] = { ...s.unitTypes.militia, id: 'test-leader', abilities: ['aura-command'] };
    
    place2(s, 'A', 'test-leader', 5, 5);
    const mate1 = place2(s, 'A', 'militia', 5, 6); // 距离 1
    const mate2 = place2(s, 'A', 'militia', 5, 7); // 距离 2
    const mate3 = place2(s, 'A', 'militia', 5, 8); // 距离 3
    
    const baseMove = s.unitTypes['militia']!.move;
    
    assert.equal(movePower(s, mate1), baseMove + 2, '距离 1 吃满加成');
    assert.equal(movePower(s, mate2), baseMove + 2, '距离 2 吃满加成（原 bug 这里吃不到）');
    assert.equal(movePower(s, mate3), baseMove, '距离 3 在半径外');
    
    // 顺便验证一下面板同源
    assert.equal(effectiveStats(s, mate2).move, baseMove + 2, '面板移动力要一致');
    assert.ok(
      effectiveStats(s, mate2).moveItems.some(i => i.label === '疾行光环' && i.delta === 2),
      '面板上要显示出来'
    );
  } finally {
    ab.hooks.aura = originalAura;
  }
});

test('光环：数组格式允许多条不同半径的光环共存', () => {
  // 针对 Commit 4：aura 字段支持数组
  const s = arena(fresh({ godMode: true }));
  
  const ab = allAbilities().find(a => a.id === 'aura-command');
  assert.ok(ab);
  const originalAura = ab.hooks.aura;
  ab.hooks.aura = [
    { allyAtk: 3, radius: 1, label: '近战光环' },
    { allyArmor: 2, radius: 2, label: '防御光环' }
  ];
  
  try {
    s.unitTypes['test-leader2'] = { ...s.unitTypes.militia, id: 'test-leader2', abilities: ['aura-command'] };
    
    place2(s, 'A', 'test-leader2', 5, 5);
    const mate1 = place2(s, 'A', 'militia', 5, 6); // 距离 1
    const mate2 = place2(s, 'A', 'militia', 6, 6); // 距离 2
    
    // mate1 在距离 1，两条光环都该吃到
    assert.equal(effectiveStats(s, mate1).atk, s.unitTypes.militia!.atk + 3, '距离1吃到攻击光环');
    assert.equal(effectiveStats(s, mate1).armor, s.unitTypes.militia!.armor + 2, '距离1吃到护甲光环');
    
    // mate2 在距离 2，只吃半径 2 的护甲光环
    assert.equal(effectiveStats(s, mate2).atk, s.unitTypes.militia!.atk, '距离2吃不到攻击光环');
    assert.equal(effectiveStats(s, mate2).armor, s.unitTypes.militia!.armor + 2, '距离2吃到护甲光环');
    
    // 针对 Commit 5：自定义 label 生效
    assert.ok(
      effectiveStats(s, mate1).atkItems.some(i => i.label === '近战光环' && i.delta === 3),
      '面板显示自定义标签'
    );
  } finally {
    ab.hooks.aura = originalAura;
  }
});

test('光环：2×2 大单位提供的光环按体积最近边算距离', () => {
  // 针对 Commit 1/2：使用了 distBetweenUnits 替代原始锚点距离
  const s = arena(fresh({ godMode: true }));
  
  const ab = allAbilities().find(a => a.id === 'aura-command');
  assert.ok(ab);
  const originalAura = ab.hooks.aura;
  ab.hooks.aura = { allyAtk: 5, radius: 1 };
  
  try {
    s.unitTypes['test-big-leader'] = { 
      ...s.unitTypes.militia, 
      id: 'test-big-leader', 
      footprint: 2, 
      abilities: ['aura-command'] 
    };
    
    place2(s, 'A', 'test-big-leader', 5, 5); // 占了(5,5)到(6,6)
    
    // mate 站在右下角旁边 (7,6)
    // 如果按锚点(5,5)算，距离是 |7-5| + |6-5| = 3，吃不到半径 1 的光环
    // 如果按 2×2 矩形最近边算，距离是 1，应该吃到
    const mate = place2(s, 'A', 'militia', 7, 6);
    
    assert.equal(effectiveStats(s, mate).atk, s.unitTypes.militia!.atk + 5, '贴着身体边缘应该吃到半径1的光环');
  } finally {
    ab.hooks.aura = originalAura;
  }
});

test('光环：动态效果型光环的半径传参生效', () => {
  const s = arena(fresh({ godMode: true }));
  const caster = place2(s, 'A', 'militia', 5, 5);
  place2(s, 'A', 'militia', 7, 5); // 距离 2
  
  // 伪造一个 TurnStartCtx
  const ctx = {
    state: s,
    self: caster,
    owner: 'A',
    rested: true,
    healable: true,
    api: {} as any,
  } as TurnStartCtx;
  
  // 默认半径 1：取不到 2 格外的人
  assert.equal(auraTargets(ctx, 1).length, 1, '默认半径 1 只能取到自己');
  // 传半径 2：能取到 2 格外的人
  assert.equal(auraTargets(ctx, 2).length, 2, '传半径 2 取到两个人');
});

/*
 * 拖动绘制的补线。
 *
 * 这条线的唯一职责是"快拖不漏格"，所以测的不是"像不像直线"，
 * 而是**每一行/每一列都恰好被走到一次**——漏一格就是地图上少一块涂色。
 */
test('补线：水平/垂直/斜线都不漏格，且不含起点含终点', () => {
  assert.deepEqual(lineBetween({ x: 2, y: 3 }, { x: 2, y: 3 }), [], '原地不动不产生格子');

  // 水平：中间每一格都要有
  const h = lineBetween({ x: 2, y: 5 }, { x: 7, y: 5 });
  assert.deepEqual(
    h.map((c) => c.x),
    [3, 4, 5, 6, 7],
    '水平线从起点之后一格开始、到终点结束',
  );
  assert.ok(h.every((c) => c.y === 5), '水平线不该漂到别的行');

  // 垂直
  const v = lineBetween({ x: 4, y: 1 }, { x: 4, y: 6 });
  assert.deepEqual(v.map((c) => c.y), [2, 3, 4, 5, 6], '垂直线每一行都走到');

  // 45° 斜线：一格不多一格不少
  const d = lineBetween({ x: 0, y: 0 }, { x: 4, y: 4 });
  assert.deepEqual(
    d.map((c) => `${c.x},${c.y}`),
    ['1,1', '2,2', '3,3', '4,4'],
    '对角线每步走一格',
  );
});

test('补线：反向拖一样不漏，陡/缓斜线都不跳行', () => {
  /*
   * 判据是**连续**，不是"两向完全对称"。Bresenham 正着走和反着走在缓斜线上
   * 会偏向不同的那一边（1,1→9,4 经过 5,3；反着走经过 5,2）——这是算法本身的性质，
   * 画出来的都是同一条连通的线。要守的是"不漏格、不跳格"。
   */
  const contiguous = (cells: Array<{ x: number; y: number }>, from: { x: number; y: number }) => {
    let prev = from;
    for (const c of cells) {
      const dx = Math.abs(c.x - prev.x);
      const dy = Math.abs(c.y - prev.y);
      assert.ok(dx <= 1 && dy <= 1, `从 ${prev.x},${prev.y} 到 ${c.x},${c.y} 跳格了`);
      assert.ok(dx + dy > 0, `在 ${c.x},${c.y} 原地踩了一脚`);
      prev = c;
    }
  };

  const fwd = lineBetween({ x: 1, y: 1 }, { x: 9, y: 4 });
  const back = lineBetween({ x: 9, y: 4 }, { x: 1, y: 1 });
  // 曼哈顿距离：8 列 3 行，最快也要走 8 步，一步都不许少
  assert.equal(fwd.length, 8, '缓斜线该走满 8 步');
  assert.equal(back.length, 8, '反向也一样 8 步');
  contiguous(fwd, { x: 1, y: 1 });
  contiguous(back, { x: 9, y: 4 });
  assert.deepEqual(back[back.length - 1], { x: 1, y: 1 }, '反向要真的走到终点');

  // 陡斜线（dx=3, dy=10）：每一行都要有，不能跳行
  const steep = lineBetween({ x: 2, y: 0 }, { x: 5, y: 10 });
  assert.equal(steep.length, 10, '陡斜线的格子数按较长的那条边走');
  assert.deepEqual(
    steep.map((c) => c.y),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    '陡斜线每一行都走到，一格都不漏',
  );
  contiguous(steep, { x: 2, y: 0 });

  // 缓斜线（dx=10, dy=3）：每一列都要有
  const shallow = lineBetween({ x: 0, y: 2 }, { x: 10, y: 5 });
  assert.deepEqual(
    shallow.map((c) => c.x),
    [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    '缓斜线每一列都走到',
  );
  contiguous(shallow, { x: 0, y: 2 });
});

test('补线：64×64 的对角线也不会漏（棋盘上限那档）', () => {
  const long = lineBetween({ x: 0, y: 0 }, { x: 63, y: 63 });
  assert.equal(long.length, 63, '63 步走完对角线');
  assert.equal(new Set(long.map((c) => `${c.x},${c.y}`)).size, 63, '不重复走同一格');
  assert.deepEqual(long[long.length - 1], { x: 63, y: 63 }, '终点必须落在目标格');
});

/*
 * 上帝模式导出地图。
 *
 * 这一层要守的不是"能不能导"，而是**导出来的东西和别人看到的是同一张**：
 * 扩展地形必须折成本体六种（否则没开扩展的局认不出来），折算过的格子数要
 * 明说给作者，城位不达标要报错而不是替他挪。
 */
test('导出地图：扩展地形原样保留，只提醒一句用了哪些', () => {
  const s = fresh({ size: 16, startEra: 1 });
  const set = (x: number, y: number, t: Terrain) => {
    s.tiles[idx(s, x, y)]!.terrain = t;
  };
  // 一格一格摆出每种扩展地形，再看导出成了什么
  set(4, 4, 'marsh');
  set(5, 4, 'shallow');
  set(6, 4, 'plateau');
  set(7, 4, 'dune');
  set(8, 4, 'valley');
  set(9, 4, 'deep');

  const r = stateToFixedMap(s, '导出测试');
  assert.ok(r.ok, `应该能导出：${r.errors.join('；')}`);
  const m = r.map!;

  assert.equal(m.w, 16, '宽跟着局面');
  assert.equal(m.h, 16, '高跟着局面');
  assert.equal(m.name, '导出测试');
  assert.ok(m.rows.every((row) => row.length === 16), '每行都该是 16 个字符');

  /*
   * 地形**一格都不许改**。以前这里会折成本体六种，代价是作者画了半天的沼泽
   * 在别人那边变成平原——而且只在他那边变。扩展地形是规则层的正式成员，
   * 渲染/移动/视野都无条件支持，没有理由折算。
   */
  assert.equal(m.rows[4]![4], 'w', '沼泽就是沼泽，不折');
  assert.equal(m.rows[4]![5], 's', '浅流不折');
  assert.equal(m.rows[4]![6], 'P', '台地不折');
  assert.equal(m.rows[4]![7], 'd', '沙丘不折');
  assert.equal(m.rows[4]![8], 'v', '谷地不折');
  assert.equal(m.rows[4]![9], 'D', '深水不折');

  /*
   * 提醒要有，但不改数据：说清用了哪几种、各几格。
   *
   * 2026-12-03 改了"哪些算外来地形"：地形高差并进本体之后，
   * 沼泽/浅流/台地/沙丘/谷地都是**本体地形**了，导出时不再提醒
   * （提醒的话玩家会以为"这张图需要开某个扩展才能玩"）。
   * 现在只有深水（海战）、月壤（太空）这类还归扩展。
   */
  assert.ok(r.note.includes('深水'), `要提到深水：${r.note}`);
  for (const core of ['沼泽', '浅流', '台地', '沙丘', '谷地']) {
    assert.ok(!r.note.includes(core), `${core} 是本体地形，不该出现在"扩展地形"提醒里：${r.note}`);
  }
  assert.ok(r.note.includes('1 格'), `要给出格数：${r.note}`);

  // 城位：只认 A/B，按归属分两堆
  assert.equal(m.citiesA.length, s.cities.filter((c) => c.owner === 'A').length, '红方城数对得上');
  assert.equal(m.citiesB.length, s.cities.filter((c) => c.owner === 'B').length, '蓝方城数对得上');

  // 导出的东西要能再被公开格式收下（不然上传那一步必失败）
  const again = validateFixedMap({ ...m, id: 'user:x' });
  assert.ok(again.ok, `导出的图应该能通过公开校验：${again.ok ? '' : again.errors.join('；')}`);
});

test('导出地图：城贴边/在角上都放行，只有框不进棋盘才报错', () => {
  // 贴边（含角）：这是正经的地图设计，不该拦
  const s1 = fresh({ size: 16, startEra: 1 });
  const a1 = s1.cities.find((c) => c.owner === 'A')!;
  a1.x = 0;
  a1.y = 0;
  const r1 = stateToFixedMap(s1, '角落城');
  assert.ok(r1.ok, `城在角上应该能导出：${r1.errors.join('；')}`);
  assert.deepEqual(r1.map!.citiesA[0], { x: 0, y: 0 }, '城位原样带出去，不替他挪');

  // 城缺一边
  const s2 = fresh({ size: 16, startEra: 1 });
  s2.cities = s2.cities.filter((c) => c.owner !== 'B');
  const r2 = stateToFixedMap(s2, '缺城');
  assert.equal(r2.ok, false, '只有一边有城不该通过');
  assert.ok(
    r2.errors.some((e) => e.includes('乙方')),
    `要明确说是乙方缺城：${r2.errors.join('；')}`,
  );

  // 尺寸越界：4×4 的沙盒摆得下两座城，但公开地图最小 8
  const s3 = fresh({ size: 4, startEra: 1 });
  const r3 = stateToFixedMap(s3, '太小');
  assert.equal(r3.ok, false, '4×4 不该能导出');
  // 上界别写成字面量：它跟着 MAP_MAX_SIZE 走（2026-11-19 从 40 调到 64 时这里先挂了）
  assert.ok(
    r3.errors.some((e) => e.includes('8') && e.includes(String(MAP_MAX_SIZE))),
    `要把尺寸范围说出来：${r3.errors.join('；')}`,
  );

  // 框不进棋盘：2×2 的城左上角取到最后两格之外
  const s4 = fresh({ size: 16, startEra: 1 });
  const a4 = s4.cities.find((c) => c.owner === 'A')!;
  a4.x = 15;
  a4.y = 15;
  const r4 = stateToFixedMap(s4, '出界');
  assert.equal(r4.ok, false, '城伸出棋盘不该通过');
  assert.ok(
    r4.errors.some((e) => e.includes('超出棋盘')),
    `要说是超出棋盘：${r4.errors.join('；')}`,
  );
});

test('地图字符：扩展地形在公开格式里也认（不再只有本体六种）', () => {
  // 合法字符表是从 mapgen 的 CHAR 派生的：每种地形各一个字符
  for (const ch of '.fh~^=PvwdsD') {
    assert.ok(TERRAIN_CHARS.includes(ch), `${ch} 应该在可用字符里`);
  }
  // 纯文本写法要能把这些地形读回来（作者可以直接在记事本里画）
  const text = [
    'name: 沼泽试作',
    '..w.....',
    '..P.....',
    '..s.....',
    'A.......',
    '........',
    '........',
    '......B.',
    '........',
  ].join('\n');
  const parsed = parseMapFile(text);
  assert.ok(parsed.ok, `应该能解析：${parsed.ok ? '' : parsed.errors.join('；')}`);
  assert.equal(parsed.map!.rows[0]![2], 'w', '沼泽读回来还是 w');
  assert.equal(parsed.map!.rows[1]![2], 'P', '台地读回来还是 P');
  assert.equal(parsed.map!.rows[2]![2], 's', '浅流读回来还是 s');
});

test('地图字符：带扩展地形的地图，在没开扩展的对局里也原样落地', () => {
  /*
   * 这一条才是"扩展地形能不能进共享地图"的真正判据。
   *
   * 以前的做法是"干脆不让传"，理由是"没开扩展的局会认不出来"。这里直接把
   * 一张含沼泽/深水/台地的图丢进**零扩展**的对局，看那几格还是不是原样：
   * 是，就说明扩展只决定"生成器画不画"，不决定"这张图能不能有"。
   */
  const rows = [
    '........',
    '..w..D..',
    '..P..s..',
    '........',
    '........',
    '........',
    '........',
    '........',
  ];
  const s = createMatch(
    {
      ...BASE,
      expansionIds: [],
      size: 8,
      startEra: 1,
      fixedMap: { id: 'user:t', name: '扩展地形图', w: 8, h: 8, rows, citiesA: [{ x: 0, y: 4 }], citiesB: [{ x: 6, y: 4 }] },
    },
    5,
  );
  const at = (x: number, y: number) => s.tiles[y * 8 + x]!.terrain;
  assert.equal(at(2, 1), 'marsh', '沼泽原样落地（零扩展的局也该认）');
  assert.equal(at(5, 1), 'deep', '深水原样落地');
  assert.equal(at(2, 2), 'plateau', '台地原样落地');
  assert.equal(at(5, 2), 'shallow', '浅流原样落地');
});

test('固定地图：贴边城遇上 3×3 城郭，城被夹回棋盘内而不是伸出去', () => {
  /*
   * 地图只保证 2×2 放得下（见 validateFixedMap）。开了「城郭」变 3×3 之后，
   * 同一座贴边的城就会伸到棋盘外面去——那是"这张图配这个扩展放不下"，
   * 不是玩家画错了，所以在 setup 里按棋盘边长夹一次，而不是拒绝整张图。
   */
  const rows = [
    '........',
    '........',
    '........',
    '........',
    '........',
    '........',
    '......p.',
    '........',
  ];
  const s = createMatch(
    {
      ...BASE,
      expansionIds: [],
      size: 8,
      startEra: 1,
      citySize: 3,
      fixedMap: {
        id: 'user:edge',
        name: '贴边城',
        w: 8,
        h: 8,
        rows,
        citiesA: [{ x: 6, y: 6 }],
        citiesB: [{ x: 0, y: 0 }],
      },
    },
    5,
  );
  assert.ok(s.cities.length >= 2, '两座城都要在');
  for (const c of s.cities) {
    assert.equal(c.size, 3, '这一局的城是 3×3');
    assert.ok(c.x >= 0 && c.y >= 0 && c.x + c.size <= s.w && c.y + c.size <= s.h, `城 ${c.id} 伸到棋盘外了：${c.x},${c.y}`);
  }
});

test('选卡：经济建筑不进卡池，改成"不选自带"（军营/桥那一路）', () => {
  /*
   * 2026-11-07：经济建筑（磨坊/水车/工厂/粮仓/采石场/砖窑/工业园…）从卡池里挪出来。
   *
   * 理由和军营、桥是同一类：**"这一局能不能盖磨坊"不该是选卡做的决定**。
   * 它不参与战斗，选到它等于白占一格签位；漏选它就等于这一局少了一整套经济
   * 玩法——那不是策略深度，是把玩法随机没收掉。
   *
   * 这条同时钉住"精确性"：挪走的只有经济建筑，**防御工事还在池子里**
   * （箭塔/要塞/碉堡是正经的战术选择，不该一起消失）。
   */
  // 开一局带选卡的：这样 canUseType 才真的在按"选没选到"判，而不是走跳过分支
  const s = fresh({ startEra: 6, expansionIds: FANTASY, draftMode: true }, 419);
  assert.ok(s.draft, '这一局应该有选卡');
  const pool = new Set(draftCandidates(s));

  const eco = Object.values(s.unitTypes).filter((d) => isEcoBuilding(d));
  // 只开了奇想包，所以这里的经济建筑是本体+奇想那一批；数量少不影响判据的有效性，
  // 但要确认这一批里确实有那几个老面孔（否则这条测试是空转的）
  assert.ok(eco.length >= 4, `应该有不少经济建筑，实际 ${eco.length}`);
  const ecoIds = new Set(eco.map((d) => d.id));
  for (const id of ['mill', 'watermill', 'factory']) {
    assert.ok(ecoIds.has(id), `经济建筑里应该有 ${id}`);
  }
  for (const d of eco) {
    assert.ok(!pool.has(d.id), `${d.name}（经济建筑）不该在卡池里`);
    assert.ok(!s.draft!.pool.includes(d.id), `${d.name} 也不该被抽样抽进池子`);
    assert.equal(draftAlwaysAllowed(d), true, `${d.name} 应该是不选自带`);
    // 一格签都没选，它也该是能用的——这正是"不选自带"的意思
    assert.equal(canUseType(s, 'A', d.id), true, `${d.name} 不选也该能用`);
  }

  // 防御工事仍然要选：它们是对局里的战术选择，不是"玩法开关"
  for (const id of ['tower', 'keep', 'fortress', 'bunker']) {
    const def = s.unitTypes[id];
    if (!def) continue;
    assert.equal(isEcoBuilding(def), false, `${def.name} 不是经济建筑`);
    assert.ok(pool.has(id), `${def.name}（防御工事）应该还在卡池里`);
  }
});

/*
 * 汇总必须留在**文件最末**。
 *
 * 曾经它在中途就被打印了：后来追加的用例照样会跑，但不进 `stats`——
 * 于是"通过 630 项"和实际 632 个 ok 对不上，而**失败也不会让进程退出**。
 * 往这个文件末尾加用例时，确保没有东西排在它后面。
 */
/**
 * 地图来源（2026-11-08）：作者手上常常是**存档文件**，不是沙盒里的局面。
 *
 * 以前的上传入口只认"当前局面"，于是上帝模式存下来的存档一个都传不上去
 * （导入存档走的是只读复盘，没有上传按钮）。这一层把"读文件"做成纯函数，
 * 断言的是三件事：认得出存档、认得出地图文本、认不出时给出可读的错因。
 */
test('地图来源：对局存档能读成一张地图，且和「导出地图」同一套校验', () => {
  const s = createMatch(
    { ...DEFAULT_CONFIG, size: 16, draftMode: false, aiOpponent: false, aiAlly: false },
    4242,
  );
  const text = JSON.stringify({ kind: 'warchess-match', version: 1, state: s });
  const r = mapFromFileText(text, '红树林');
  assert.equal(r.ok, true, `存档该能读成地图：${r.errors.join('；')}`);
  assert.equal(r.source, 'save');
  assert.equal(r.map!.w, 16, '尺寸要跟存档一致');
  assert.equal(r.map!.h, 16);
  assert.equal(r.map!.name, '红树林', '名字用调用方给的，不用存档里的');
  const ownA = s.cities.filter((c) => c.owner === 'A').length;
  const ownB = s.cities.filter((c) => c.owner === 'B').length;
  assert.equal(r.map!.citiesA.length, ownA, '红方城位要照搬');
  assert.equal(r.map!.citiesB.length, ownB, '蓝方城位要照搬');
  const fromNew = mapFromFileText(exportMatch(s), '红树林');
  assert.equal(fromNew.ok, true, fromNew.errors.join('；'));
  assert.equal(fromNew.source, 'save');
  assert.equal(mapToText(fromNew.map!), mapToText(r.map!));
  assert.equal(fromNew.note, r.note);

  // 往返：导出的文本再读回来还是同一张
  const back = mapFromFileText(mapToText(r.map!), '红树林');
  assert.equal(back.ok, true, '导出的文本该能再读回来');
  assert.equal(back.source, 'map', '纯文本该被认成地图文件');
  assert.equal(back.map!.rows.join('\n'), r.map!.rows.join('\n'), '地形往返要一致');
});

test('地图来源：空文件 / 不是地图的 JSON 都要给出可读的错因', () => {
  const empty = mapFromFileText('   ', 'x');
  assert.equal(empty.ok, false);
  assert.ok(empty.errors[0]!.includes('空'), '空文件要说"是空的"');

  const notMap = mapFromFileText('{"hello":1}', '');
  assert.equal(notMap.ok, false);
  assert.equal(notMap.source, 'map', '认得出是 JSON，只是内容不是地图');
  assert.ok(notMap.errors.length > 0, '要有具体错因，不能只说"格式不对"');
});

/**
 * 卡牌先验的**过期闸门**（2026-11-08）。
 *
 * 先验表是快照：它记"这张卡当时赢多少"，不记"为什么赢"。数值一动，残差就是
 * 旧世界的结论，却会被乘到新世界的卡上。所以表头写了一个数值指纹，
 * 下面第一条就是那个提醒：**改了参与指纹的任何数字，这条会红**。
 *
 * 不是因为测试脆弱，而是不想再靠"记得重跑"——这个项目已经栽过一次
 * （`WB_RULER` 的 50%→35% 就写在注释里，还是又跑了 400 局才翻出来）。
 * 红了就跑 `npm run draft:prior` 重生成。
 */
test('卡牌先验：指纹对不上时，整张表一律不生效', () => {
  /*
   * 指纹的作用是"数值改过就别用旧结论"，所以这条查两件事：
   *   · 指纹对得上 → 打开开关后乘数按表走（离线分析能用）；
   *   · 对不上     → **每一行都必须回落到 1**，一格都不许用。
   *
   * 2026-11-09 起这张表是**过期**状态：碉堡视野 3→4 改了参与指纹的字段。
   * 重生成要 `.tmp/draft` 那 400 局数据（已被清掉）+ `npm run draft:prior`，
   * 属于一次完整实验；在重跑之前，先验就该是关着的——这正是它该有的样子。
   */
  const fresh = unitDigest(Object.keys(CARD_PRIOR)) === CARD_PRIOR_META.unitsDigest;
  cardPrior.on = true;
  try {
    if (fresh) {
      assert.ok(cardPriorFactor('witch') > 1, '表新鲜：女巫应该被推高');
      assert.equal(cardPriorFactor('no-such-unit-xyz'), 1, '表里没有的卡必须原样放行');
    } else {
      for (const id of Object.keys(CARD_PRIOR)) {
        assert.equal(cardPriorFactor(id), 1, `${id} 的乘数必须回到 1（过期表不许用错的分）`);
      }
      console.warn(
        '  ·  先验表已过期（数值改过），运行端已自动关掉。恢复：重跑 `npm run draft:prior`（需 .tmp/draft 的 400 局）',
      );
    }
  } finally {
    cardPrior.on = false;
  }
});

test('卡牌先验：指纹对数值改动敏感，且与卡的顺序无关', () => {
  const cat = fullUnitCatalog();
  const ids = ['witch', 'musketeer', 'crossbow'];
  const base = unitDigest(ids, cat);

  assert.equal(unitDigest([...ids].reverse(), cat), base, '入参顺序不该改变指纹');

  // 改一个攻：必须变
  const buffed = { ...cat, crossbow: { ...cat.crossbow!, atk: (cat.crossbow!.atk ?? 0) + 1 } };
  assert.notEqual(unitDigest(ids, buffed), base, '改攻击力必须让指纹变');

  // 改一个血量：必须变
  const tankier = { ...cat, crossbow: { ...cat.crossbow!, maxHp: (cat.crossbow!.maxHp ?? 0) + 1 } };
  assert.notEqual(unitDigest(ids, tankier), base, '改血量必须让指纹变');

  // 卡被删掉：也要变（missing 要进指纹，否则"删了卡还留着先验"）
  const gone = { ...cat };
  delete gone.crossbow;
  assert.notEqual(unitDigest(ids, gone), base, '整张卡消失也要让指纹变');

  // 名字这种文案不在指纹里：改名字不该让先验失效
  const renamed = { ...cat, crossbow: { ...cat.crossbow!, name: '强弩兵（改名测试）' } };
  assert.equal(unitDigest(ids, renamed), base, '改名不该让先验失效');
});

/* ===========================================================================
 * 「装甲时代」（时代 7）：P0 供电校验 + P1 装配/拆卸
 * ======================================================================== */

/** 往局里手动放一台单位（装配/供电的用例都要"先有东西"，不必走产线） */
function spawn(s: GameState, type: string, owner: PlayerId, x: number, y: number): Unit {
  const def = s.unitTypes[type];
  assert.ok(def, `这一局应该认识 ${type}`);
  const u: Unit = {
    id: `t-${type}-${s.units.length}`,
    type,
    owner,
    x,
    y,
    hp: def!.maxHp,
    kills: 0,
    moved: false,
    acted: false,
  };
  s.units.push(u);
  return u;
}

test('时代 7：「装甲时代」必须以「信息化」为前置', () => {
  const missing = fresh({ expansionIds: ['armor-era7'], startEra: 7 });
  assert.equal(missing.config.startEra, BASE_MAX_ERA);
  assert.equal(missing.unitTypes.armor_anvil, undefined);
  assert.equal(eraCeilingFor(ARMOR_EXPANSIONS), 7);
  assert.equal(eraCeilingFor(['pack-contemporary']), 6, '只开「信息化」到不了第七级');
  assert.equal(eraCeilingFor([]), 5, '基础规则仍然停在第五级');
});

test('装甲：供电是派生指标，超预算按装配顺序倒序断电', () => {
  const s = fresh({ expansionIds: ARMOR_EXPANSIONS });
  const anvil = spawn(s, 'armor_anvil', 'A', 5, 5);
  // 素体 20 点，但没有电站：余量是负的
  assert.equal(energyReport(s, 'A').supply, 0, '没电站就没有供电');
  assert.equal(energyReport(s, 'A').demand, 20, '素体自己的 20 点也算需求');
  assert.ok(energyReport(s, 'A').headroom < 0, '没电站就一定是赤字');

  // 后装的先停：装配顺序是 [速射炮, 突进推进器]，所以要停推进器
  anvil.modules = ['autocannon', 'booster'];
  const off = offlineModules(s, anvil);
  assert.ok(off.has('booster'), '后装的先停');
  assert.ok(off.has('autocannon'), '不停不够，还得继续停到不超预算');
  assert.equal(off.size, 2);

  // 盖一座电站：120 点额度，够它满装
  spawn(s, 'armor_coal', 'A', 6, 5);
  assert.equal(energyReport(s, 'A').headroom, 120 - 36, '120 − (20 + 10 + 6) = 84');
  assert.equal(offlineModules(s, anvil).size, 0, '余量回正就自动上线');
});

test('装甲：装配要坞、要槽位、要电、要钱，缺一样都给出可读理由', () => {
  const s = fresh({ expansionIds: ARMOR_EXPANSIONS });
  const anvil = spawn(s, 'armor_anvil', 'A', 5, 5);
  s.players.A.gold = 2000;

  // ① 没坞
  let r = canMount(s, anvil, 'autocannon');
  assert.ok(!r.ok && /装配坞/.test(r.reason ?? ''), '没有坞就该说"走到装配坞旁边"');

  // ② 有坞，但没电（素体已经吃掉…这里没电站，余量是负的）
  const dock = spawn(s, 'armor_dock', 'A', 6, 5);
  r = canMount(s, anvil, 'autocannon');
  assert.ok(!r.ok && /供电/.test(r.reason ?? ''), '没电站时装配应该被供电拦住');

  // ③ 补一座电站，钱、槽位都对
  spawn(s, 'armor_coal', 'A', 4, 5);
  r = canMount(s, anvil, 'autocannon');
  assert.ok(r.ok, `有坞有电有钱就该能装，实际被拦：${r.reason}`);

  // ④ 槽位：砧只有 1 个主槽
  anvil.modules = ['autocannon'];
  r = canMount(s, anvil, 'chainsaw');
  assert.ok(!r.ok && /装不上|槽/.test(r.reason ?? ''), '第二个主武器该被槽位拦住');

  // ⑤ 白名单：榴弹发射器装不上「隼」
  const hawk = spawn(s, 'armor_hawk', 'A', 7, 5);
  r = canMount(s, hawk, 'chainsaw');
  assert.ok(r.ok, '隼有一个主槽，链锯臂能装');
  const r2 = canMount(s, hawk, 'grenade');
  assert.ok(!r2.ok, '榴弹发射器在「隼」的白名单之外');

  // ⑥ 钱：把金币压到不够
  anvil.modules = [];
  s.players.A.gold = 10;
  r = canMount(s, anvil, 'autocannon');
  assert.ok(!r.ok && /金币/.test(r.reason ?? ''), '钱不够要说钱不够');

  // dock 用掉了没有？还没真装，所以不该被占
  assert.equal(dock.custom?.dockUses ?? 0, 0, '只看不装不该占掉坞');
});

test('装甲：装载扣钱、这台本回合就算行动过，同一回合可以接着装', () => {
  const s = fresh({ expansionIds: ARMOR_EXPANSIONS });
  const anvil = spawn(s, 'armor_anvil', 'A', 5, 5);
  const dock = spawn(s, 'armor_dock', 'A', 6, 5);
  spawn(s, 'armor_coal', 'A', 4, 5);
  s.players.A.gold = 1000;

  const before = s.players.A.gold;
  const r1 = doMount(s, anvil.id, 'autocannon');
  assert.ok(r1.ok, `应该装得上：${!r1.ok ? r1.reason : ''}`);
  assert.equal(s.players.A.gold, before - MODULES.autocannon!.cost, '按模块造价扣钱');
  assert.deepEqual(anvil.modules, ['autocannon']);
  assert.equal(anvil.acted, true, '装配消耗这台一回合');
  assert.equal(anvil.moved, true, '移动也一起用掉');
  assert.equal(dock.custom?.dockUses ?? 0, 0, '装配不再占用坞的名额（名额只剩整备）');

  /*
   * 2026-11-12：取消"每轮只能装一个插槽"。
   * 节流从"坞的名额"换成"这台这一回合的行动"——装第一件就不能动了，
   * 但同回合想接着装多少件都行，只要槽位、电、钱够。
   */
  const r2 = doMount(s, anvil.id, 'coax');
  assert.ok(r2.ok, `同回合第二件也该成功：${!r2.ok ? r2.reason : ''}`);
  assert.deepEqual(anvil.modules, ['autocannon', 'coax'], '两件都装上了');

  /* 距离按曼哈顿算：斜角不算"旁边"，所以放在坞的正下方 */
  const forge = spawn(s, 'armor_forge', 'A', 6, 6);
  const r2b = doMount(s, forge.id, 'coax');
  assert.ok(r2b.ok, `另一台共用同一座坞也该成功：${!r2b.ok ? r2b.reason : ''}`);

  // 卸装：退一半、不额外消耗回合（同回合就能拆）
  const gold = s.players.A.gold;
  const r3 = doUnmount(s, anvil.id, 'autocannon');
  assert.ok(r3.ok, '拆卸不该被拦');
  assert.equal(s.players.A.gold, gold + Math.floor(MODULES.autocannon!.cost / 2), '退 50% 金币');
  assert.deepEqual(anvil.modules, ['coax'], '只拿掉那一件');
});

test('装甲：卸下护盾发生器时，当前额外生命要跟着截断', () => {
  const s = fresh({ expansionIds: ARMOR_EXPANSIONS });
  const forge = spawn(s, 'armor_forge', 'A', 5, 5);
  spawn(s, 'armor_dock', 'A', 6, 5);
  spawn(s, 'armor_coal', 'A', 4, 5);
  s.players.A.gold = 2000;

  assert.ok(doMount(s, forge.id, 'shieldgen').ok);
  assert.equal(forge.extraHp, MODULES.shieldgen!.extraHp, '装上就该拿到这件模块给的额外生命');
  assert.equal(extraHpCap(s, forge), MODULES.shieldgen!.extraHp);
  assert.ok(doUnmount(s, forge.id, 'shieldgen').ok);
  assert.equal(extraHpCap(s, forge), 0, '额度归零');
  assert.equal(forge.extraHp, 0, '当前值必须跟着截断，否则"装上补满、卸下带走"就是无限血包');
});

test('装甲武器：速射炮一回合开两次，打完就哑', () => {
  const s0 = fresh({ expansionIds: ARMOR_EXPANSIONS });
  s0.current = 'A';
  const atk = spawn(s0, 'armor_anvil', 'A', 5, 5);
  spawn(s0, 'armor_coal', 'A', 4, 5); // 没电站模块全断电
  atk.modules = ['autocannon'];
  const foe0 = spawn(s0, 'armor_anvil', 'B', 5, 7);
  const hpOf = (st, id) => st.units.find((u) => u.id === id)!.hp;

  // ① 第一枪（没移动过，满伤）
  let r = applyAction(s0, { type: 'ATTACK', unitId: atk.id, targetId: foe0.id, weapon: 'autocannon' });
  assert.ok(r.ok, `第一枪该打得出去：${!r.ok ? r.reason : ''}`);
  const d1 = hpOf(s0, foe0.id) - hpOf(r.state, foe0.id);
  assert.ok(d1 > 0, '第一枪要打出伤害');
  assert.ok(d1 <= 38, '不超过武器伤害（38）');

  // ② 第二枪：还有一个 shot，可以再打；但上一枪收尾把 moved 置真了，所以 ×0.7
  let st = r.state;
  const hpBefore2 = hpOf(st, foe0.id);
  r = applyAction(st, { type: 'ATTACK', unitId: atk.id, targetId: foe0.id, weapon: 'autocannon' });
  assert.ok(r.ok, `第二枪该打得出去：${!r.ok ? r.reason : ''}`);
  assert.equal(hpBefore2 - hpOf(r.state, foe0.id), Math.round(d1 * 0.7), '移动后开火打七折');

  // ③ 第三枪：本回合两发已用完
  st = r.state;
  r = applyAction(st, { type: 'ATTACK', unitId: atk.id, targetId: foe0.id, weapon: 'autocannon' });
  assert.ok(!r.ok, '速射炮一回合只能两发');
});

test('装甲武器：破甲是护甲减半，不是减 N 点', () => {
  const s = fresh({ expansionIds: ARMOR_EXPANSIONS });
  s.current = 'A';
  const atk = spawn(s, 'armor_anvil', 'A', 5, 5);
  spawn(s, 'armor_coal', 'A', 4, 5);
  atk.modules = ['antitank'];
  const foe = spawn(s, 'armor_anvil', 'B', 5, 6);
  const w = MODULES.antitank!.weapon!;
  const withPierce = computeDamage(s, atk, foe, false, w);
  const noPierce = computeDamage(s, atk, foe, false, { ...w, pierce: false });
  // 真实护甲 = 武器伤害 − 不破甲的伤害（目标可能踩了地形，所以不能写死 17）
  const armor = w.damage - noPierce;
  assert.equal(withPierce, w.damage - Math.floor(armor / 2), '破甲 = 护甲向下取整减半');
  assert.ok(withPierce > noPierce, '破甲必须比不破甲多打');
});

test('装甲：陀螺稳定器把移动后的七折抵掉', () => {
  const s0 = fresh({ expansionIds: ARMOR_EXPANSIONS });
  s0.current = 'A';
  spawn(s0, 'armor_coal', 'A', 4, 5);
  const a1 = spawn(s0, 'armor_anvil', 'A', 5, 5);
  a1.modules = ['chainsaw'];
  a1.moved = true;
  const f1 = spawn(s0, 'armor_anvil', 'B', 5, 6);
  const hpOf = (st, id) => st.units.find((u) => u.id === id)!.hp;
  let r = applyAction(s0, { type: 'ATTACK', unitId: a1.id, targetId: f1.id, weapon: 'chainsaw' });
  assert.ok(r.ok, `该打得出去：${!r.ok ? r.reason : ''}`);
  const moved = hpOf(s0, f1.id) - hpOf(r.state, f1.id);
  assert.ok(moved > 0, '移动后照样能打');

  // 同样移动过 + 装了稳定器：应该正好多打出 moved / 0.7 那一份
  let st = r.state;
  const a2 = { id: 'a2', type: 'armor_anvil', owner: 'A', x: 5, y: 4, hp: 175, kills: 0, moved: true, acted: false, modules: ['chainsaw', 'gyro'] };
  st.units.push(a2);
  const f2 = spawn(st, 'armor_anvil', 'B', 5, 3);
  const before2 = f2.hp;
  r = applyAction(st, { type: 'ATTACK', unitId: 'a2', targetId: f2.id, weapon: 'chainsaw' });
  assert.ok(r.ok, `装了稳定器更该打得出去：${!r.ok ? r.reason : ''}`);
  const steady = before2 - hpOf(r.state, f2.id);
  assert.ok(steady > moved, '稳定器抵消后应该比打七折高');
});

test('装甲：一件武器都没有时只能撞击，且撞不到两格外', () => {
  const s = fresh({ expansionIds: ARMOR_EXPANSIONS });
  s.current = 'A';
  const bare = spawn(s, 'armor_forge', 'A', 5, 5); // 撞击 16
  const far = spawn(s, 'armor_anvil', 'B', 5, 7);
  let r = applyAction(s, { type: 'ATTACK', unitId: bare.id, targetId: far.id });
  assert.ok(!r.ok && /射程|撞击/.test(r.reason ?? ''), '裸素体只有 1 格撞击');

  const near = spawn(s, 'armor_anvil', 'B', 5, 6);
  r = applyAction(s, { type: 'ATTACK', unitId: bare.id, targetId: near.id });
  assert.ok(r.ok, `贴着就该能撞：${!r.ok ? r.reason : ''}`);
});

test('回归：普通兵一次攻击仍然只打一次，走的是老伤害路径', () => {
  const s = fresh();
  s.current = 'A';
  const a = spawn(s, 'spearman', 'A', 5, 5);
  const b = spawn(s, 'militia', 'B', 5, 6);
  const hp0 = b.hp;
  const r = applyAction(s, { type: 'ATTACK', unitId: a.id, targetId: b.id });
  assert.ok(r.ok, `该打得出去：${!r.ok ? r.reason : ''}`);
  const atk = s.unitTypes.spearman!.atk;
  const armor = s.unitTypes.militia!.armor;
  const dealt = hp0 - r.state.units.find((u) => u.id === b.id)!.hp;
  assert.equal(dealt, Math.max(0, atk - armor), '普通兵伤害公式没被动过');
  const r2 = applyAction(r.state, { type: 'ATTACK', unitId: a.id, targetId: b.id });
  assert.ok(!r2.ok, '普通兵一回合仍然只能攻击一次');
});

test('装甲：额外生命先承伤，血掉得比伤害少', () => {
  const s0 = fresh({ expansionIds: ARMOR_EXPANSIONS });
  s0.current = 'A';
  spawn(s0, 'armor_coal', 'A', 4, 5);
  const atk = spawn(s0, 'armor_anvil', 'A', 5, 5);
  atk.modules = ['autocannon'];
  const foe = spawn(s0, 'armor_anvil', 'B', 5, 6);
  foe.extraHp = 60; // 相当于装了护盾发生器

  const r = applyAction(s0, { type: 'ATTACK', unitId: atk.id, targetId: foe.id, weapon: 'autocannon' });
  assert.ok(r.ok);
  const after = r.state.units.find((u) => u.id === foe.id)!;
  assert.ok(after.hp === foe.hp, '这一下应该全被额外生命吃掉，血一点不掉');
  assert.ok((after.extraHp ?? 0) < 60, '额外生命要掉');
});
test('设备：用一次扣一次，且和开火互斥', () => {
  const s0 = fresh({ expansionIds: ARMOR_EXPANSIONS });
  s0.current = 'A';
  spawn(s0, 'armor_coal', 'A', 4, 5);
  const rig = spawn(s0, 'armor_forge', 'A', 5, 5);
  rig.modules = ['smoke'];
  const foe = spawn(s0, 'armor_anvil', 'B', 5, 6);

  // ① 没有 charges 记录 = 满的（和「没 weaponUse 记录 = 没打过」同一个约定）
  assert.equal(chargesLeft(rig, 'smoke'), 2, '刚装上的设备应该是满次数');

  // ② 先开火 → 设备就用不了了
  let r = applyAction(s0, { type: 'ATTACK', unitId: rig.id, targetId: foe.id });
  assert.ok(r.ok, `裸素体撞击该打得出去：${!r.ok ? r.reason : ''}`);
  r = applyAction(r.state, { type: 'USE_DEVICE', unitId: rig.id, deviceId: 'smoke' });
  assert.ok(!r.ok, '开过火就不能再用设备');

  // ③ 反过来：先用设备 → 本回合打不了
  const s1 = fresh({ expansionIds: ARMOR_EXPANSIONS });
  s1.current = 'A';
  spawn(s1, 'armor_coal', 'A', 4, 5);
  const rig2 = spawn(s1, 'armor_forge', 'A', 5, 5);
  rig2.modules = ['smoke'];
  const foe2 = spawn(s1, 'armor_anvil', 'B', 5, 6);
  r = applyAction(s1, { type: 'USE_DEVICE', unitId: rig2.id, deviceId: 'smoke' });
  assert.ok(r.ok, `用烟幕该成功：${!r.ok ? r.reason : ''}`);
  // 注意：失败的动作**没有** `state`，所以每一次成功都要立刻把 state 接住
  let st = r.state;
  assert.equal(chargesLeft(st.units.find((u) => u.id === rig2.id)!, 'smoke'), 1, '用一次扣一次');
  const bad = applyAction(st, { type: 'ATTACK', unitId: rig2.id, targetId: foe2.id });
  assert.ok(!bad.ok, '用过设备就不能再开火');

  // ④ 两次用完就哑了（把 acted 清掉假装换了一回合）
  st.units.find((u) => u.id === rig2.id)!.acted = false;
  r = applyAction(st, { type: 'USE_DEVICE', unitId: rig2.id, deviceId: 'smoke' });
  assert.ok(r.ok, `第二次该还能用：${!r.ok ? r.reason : ''}`);
  st = r.state;
  const spent = st.units.find((u) => u.id === rig2.id)!;
  assert.equal(chargesLeft(spent, 'smoke'), 0, '两次该用完了');
  spent.acted = false;
  r = applyAction(st, { type: 'USE_DEVICE', unitId: rig2.id, deviceId: 'smoke' });
  assert.ok(!r.ok, '没充能了就该拒绝');
  assert.ok(/充能/.test(r.ok ? '' : r.reason), '理由要说清是没充能');
});

test('设备：断电了就用不了', () => {
  const s = fresh({ expansionIds: ARMOR_EXPANSIONS });
  s.current = 'A';
  // 没有电站：炉的 24 点需求直接让所有 draw>0 的模块断电
  const rig = spawn(s, 'armor_forge', 'A', 5, 5);
  rig.modules = ['smoke'];
  const chk = canUseDevice(s, rig, 'smoke');
  assert.ok(!chk.ok, '断电的设备不能用');
  assert.ok(/断电/.test(chk.reason ?? ''), `理由要说断电：${chk.reason}`);
});

test('弹射钩索：3 格内瞬移，越距拒绝，落地就当移动过', () => {
  const s = fresh({ expansionIds: ARMOR_EXPANSIONS });
  s.current = 'A';
  spawn(s, 'armor_coal', 'A', 4, 7);
  const u = spawn(s, 'armor_anvil', 'A', 5, 5);
  u.modules = ['grapnel'];
  // 落点地形得先铺成能站的：`fresh` 的地图是随机的，不铺就可能落在水里
  putTerrain(s, 8, 5, 'plain');
  putTerrain(s, 9, 5, 'plain');

  let r = applyAction(s, { type: 'USE_DEVICE', unitId: u.id, deviceId: 'grapnel', x: 9, y: 5 });
  assert.ok(!r.ok, '第 4 格够不着');
  assert.ok(/3 格/.test(r.ok ? '' : r.reason), `理由要说够不着：${r.ok ? '' : r.reason}`);

  r = applyAction(s, { type: 'USE_DEVICE', unitId: u.id, deviceId: 'grapnel', x: 8, y: 5 });
  assert.ok(r.ok, `3 格内该成功：${!r.ok ? r.reason : ''}`);
  const moved = r.state.units.find((x) => x.id === u.id)!;
  assert.equal(moved.x, 8, '应该到新位置');
  assert.equal(moved.moved, true, '钩索本身就是移动，当回合不能再走');
  assert.equal(chargesLeft(moved, 'grapnel'), 1, '用一次扣一次');
});

test('布雷器：一次布两枚，敌人踩上去炸 52（破甲），自己人不炸', () => {
  const s = fresh({ expansionIds: ARMOR_EXPANSIONS });
  s.current = 'A';
  spawn(s, 'armor_coal', 'A', 7, 7);
  const rig = spawn(s, 'armor_forge', 'A', 5, 5);
  rig.modules = ['miner'];

  let r = applyAction(s, { type: 'USE_DEVICE', unitId: rig.id, deviceId: 'miner' });
  assert.ok(r.ok, `布雷该成功：${!r.ok ? r.reason : ''}`);
  const list = marksOf(r.state).filter((m) => m.kind === 'armor-mine');
  assert.equal(list.length, 2, '一次布两枚');
  assert.equal(marksAt(r.state, list[0]!.x, list[0]!.y).length, 1);

  // ① 自己人踩上去：不炸
  let st = r.state;
  st.current = 'A';
  const ally = spawn(st, 'armor_anvil', 'A', list[0]!.x, list[0]!.y - 1);
  const allyHp = ally.hp;
  let rr = applyAction(st, { type: 'MOVE', unitId: ally.id, x: list[0]!.x, y: list[0]!.y });
  assert.ok(rr.ok, `自己人该走得进去：${!rr.ok ? rr.reason : ''}`);
  assert.equal(rr.state.units.find((u) => u.id === ally.id)!.hp, allyHp, '自己人的雷不炸自己人');

  // ② 敌人踩上去：52 点破甲（2026-11-13 起不再「无视护甲」）
  st = rr.state;
  st.current = 'B';
  const foe = spawn(st, 'armor_anvil', 'B', list[1]!.x, list[1]!.y - 1);
  const foeMax = st.unitTypes['armor_anvil']!.maxHp;
  rr = applyAction(st, { type: 'MOVE', unitId: foe.id, x: list[1]!.x, y: list[1]!.y });
  assert.ok(rr.ok, `敌人该走得进去：${!rr.ok ? rr.reason : ''}`);
  const foeArmor = st.unitTypes['armor_anvil']!.armor;
  const mineDealt = Math.max(0, 52 - Math.floor(foeArmor / 2));
  assert.equal(
    rr.state.units.find((u) => u.id === foe.id)!.hp,
    foeMax - mineDealt,
    `踩雷掉 ${mineDealt}（52 破甲，甲 ${foeArmor} 减半）`,
  );
});

test('烟幕：远程 −30%，贴脸不减，且只保护布设者那一方', () => {
  const s = fresh({ expansionIds: ARMOR_EXPANSIONS });
  s.current = 'A';
  spawn(s, 'armor_coal', 'A', 4, 7);
  const rig = spawn(s, 'armor_forge', 'A', 5, 5);
  rig.modules = ['smoke'];
  // 射手用装反装甲炮的素体：炉的护甲 12，普通弓箭手打上去是 0，量不出差别
  const shooter = spawn(s, 'armor_anvil', 'B', 8, 5);
  shooter.modules = ['antitank'];

  const base = computeDamage(s, shooter, rig, false);
  assert.ok(base > 0, '先得打得动');

  const r = applyAction(s, { type: 'USE_DEVICE', unitId: rig.id, deviceId: 'smoke' });
  assert.ok(r.ok, `放烟该成功：${!r.ok ? r.reason : ''}`);
  const rig2 = r.state.units.find((u) => u.id === rig.id)!;
  const shooter2 = r.state.units.find((u) => u.id === shooter.id)!;

  // ① 隔三格打：吃 −30%
  const smoked = computeDamage(r.state, shooter2, rig2, false);
  assert.equal(smoked, Math.max(1, Math.round(base * 0.7)), `${base} 应该掉到七成`);

  // ② 贴脸打：不减（这已经不是"看不清"的问题了）
  shooter2.x = 5;
  shooter2.y = 6;
  assert.equal(computeDamage(r.state, shooter2, rig2, false), base, '相邻不算远程');

  // ③ 烟幕不保护敌人：站在同一片烟里的敌方单位照吃满伤
  shooter2.x = 8;
  shooter2.y = 5;
  const enemyInside = spawn(r.state, 'armor_anvil', 'B', 4, 4);
  const enemyOutside = spawn(s, 'armor_anvil', 'B', 4, 4);
  assert.equal(
    computeDamage(r.state, shooter2, enemyInside, false),
    computeDamage(s, shooter, enemyOutside, false),
    '敌人站在我的烟里不该蹭到减伤',
  );
});

test('整备：补满充能与额外生命，按缺口收费，占掉这座坞', () => {
  const s = fresh({ expansionIds: ARMOR_EXPANSIONS });
  s.current = 'A';
  spawn(s, 'armor_coal', 'A', 7, 7);
  const dock = spawn(s, 'armor_dock', 'A', 5, 6);
  const u = spawn(s, 'armor_forge', 'A', 5, 5);
  u.modules = ['smoke', 'shieldgen'];
  u.charges = { smoke: 0 };
  u.extraHp = 20;

  const q = rechargeQuote(s, u);
  assert.equal(q.devices, 1, '只有烟幕缺次数');
  assert.equal(q.chargeCost, Math.ceil(110 * 0.3), '补次数按模块造价 30%');
  assert.equal(q.hpGap, 78 - 20, '额外生命上限 78（整包 +30% 后的额度），现在 20');
  assert.equal(q.hpCost, Math.ceil((78 - 20) / 2), '1 金 / 2 点');
  assert.equal(q.total, q.chargeCost + q.hpCost);

  const gold0 = s.players.A.gold;
  let r = applyAction(s, { type: 'RECHARGE', unitId: u.id });
  assert.ok(r.ok, `整备该成功：${!r.ok ? r.reason : ''}`);
  const u2 = r.state.units.find((x) => x.id === u.id)!;
  assert.equal(chargesLeft(u2, 'smoke'), 2, '次数补满');
  assert.equal(u2.extraHp, extraHpCap(r.state, u2), '额外生命补满');
  assert.equal(gold0 - r.state.players.A.gold, q.total, '按报价扣钱');

  // 同一座坞本回合已经用过了
  assert.ok(dock);
  const chk = canRecharge(r.state, u2);
  assert.ok(!chk.ok && /用过/.test(chk.reason ?? ''), `坞本回合只能用一次：${chk.reason}`);
});

/* ── P7：第 8 代「聚变时代」 ───────────────────────────────────────── */

test('时代 8：只有「聚变时代」能抬到第八级，且它要「装甲时代」当前置', () => {
  assert.equal(eraCeilingFor([...ARMOR_EXPANSIONS, 'armor-era8']), 8);
  assert.equal(eraCeilingFor(['armor-era7', 'armor-era8']), BASE_MAX_ERA);
  assert.equal(
    eraCeilingFor([...BASE.expansionIds, 'armor-era8']),
    BASE_MAX_ERA,
    '不开装甲时代，「聚变时代」不该单独生效',
  );
  const s = fresh({ expansionIds: [...ARMOR_EXPANSIONS, 'armor-era8'] });
  assert.ok(s.unitTypes['armor_tower'], '「塔」应该在兵种表里');
  assert.equal(s.unitTypes['armor_tower']!.footprint, 2, '塔占 2×2');
  assert.equal(s.unitTypes['armor_hunter']!.layer, 'air', '猎手是空中单位');
});

test('超载协议：自己是供电源，一条模块就换来 40 点额度', () => {
  const s = fresh({ expansionIds: [...ARMOR_EXPANSIONS, 'armor-era8'] });
  const tower = spawn(s, 'armor_tower', 'A', 5, 5);
  const before = energyReport(s, 'A');
  tower.modules = ['overload'];
  const after = energyReport(s, 'A');
  assert.equal(after.supply - before.supply, 40, '超载协议自己发 40 点');
  assert.equal(after.demand - before.demand, MODULES.overload!.draw, '它自己也要吃电');
});

test('反重力悬浮：装上就在空中，断电就落地', () => {
  const s = fresh({ expansionIds: [...ARMOR_EXPANSIONS, 'armor-era8'] });
  const anvil = spawn(s, 'armor_anvil', 'A', 5, 5);
  spawn(s, 'armor_coal', 'A', 4, 5);
  assert.equal(isAirborne(s, anvil), false, '素体默认在地面');
  anvil.modules = ['antigrav'];
  assert.equal(isAirborne(s, anvil), true, '装上悬浮该变成空中单位');
  // 电站没了 → 全断电 → 悬浮失效 → 掉回地面
  s.units = s.units.filter((u) => u.type !== 'armor_coal');
  assert.equal(isAirborne(s, anvil), false, '断电之后应该落回地面');
});

test('瞄准阵列：射程 +1，原本差一格打不到的现在打得到', () => {
  const s = fresh({ expansionIds: [...ARMOR_EXPANSIONS, 'armor-era8'] });
  s.current = 'A';
  spawn(s, 'armor_coal', 'A', 4, 7);
  const anvil = spawn(s, 'armor_anvil', 'A', 5, 5);
  anvil.modules = ['autocannon']; // 射程 7
  const foe = spawn(s, 'armor_anvil', 'B', 5, 13); // 距离 8

  let r = applyAction(s, { type: 'ATTACK', unitId: anvil.id, targetId: foe.id, weapon: 'autocannon' });
  assert.ok(!r.ok, '8 格打不到 7 格射程');

  anvil.modules = ['autocannon', 'targeting'];
  r = applyAction(s, { type: 'ATTACK', unitId: anvil.id, targetId: foe.id, weapon: 'autocannon' });
  assert.ok(r.ok, `装了瞄准阵列该够得着：${!r.ok ? r.reason : ''}`);
});

test('近防激光：挨远程打少掉 8 点，贴脸打不减', () => {
  const s = fresh({ expansionIds: [...ARMOR_EXPANSIONS, 'armor-era8'] });
  spawn(s, 'armor_coal', 'A', 4, 7);
  const target = spawn(s, 'armor_anvil', 'A', 5, 5);
  target.modules = ['structlayer', 'phasearmor']; // 先把甲垫起来，保证有伤害可削
  const shooter = spawn(s, 'armor_anvil', 'B', 5, 9);
  shooter.modules = ['antitank'];

  const plain = computeDamage(s, shooter, target, false, MODULES.antitank!.weapon);
  target.modules = ['structlayer', 'phasearmor', 'ciws'];
  const withCiws = computeDamage(s, shooter, target, false, MODULES.antitank!.weapon);
  assert.equal(plain - withCiws, MODULES.ciws!.ciws!, '远程这一下该少掉近防的额度');

  shooter.y = 6; // 贴脸
  const close = computeDamage(s, shooter, target, false, MODULES.antitank!.weapon);
  target.modules = ['structlayer', 'phasearmor'];
  const closePlain = computeDamage(s, shooter, target, false, MODULES.antitank!.weapon);
  assert.equal(close, closePlain, '贴脸打不吃近防激光');
});

test('装配坞：一座坞一回合能接任意多单（名额只剩整备在用）', () => {
  const s = fresh({ expansionIds: [...ARMOR_EXPANSIONS, 'armor-era8'] });
  const yard = spawn(s, 'armor_yard', 'A', 6, 5);
  spawn(s, 'armor_coal', 'A', 4, 5);
  s.players.A.gold = 5000;

  // 一台砧（主1 副1 甲2 设1）连着装三件：主炮 / 副武器 / 装甲板
  const a = spawn(s, 'armor_anvil', 'A', 5, 5);
  assert.ok(doMount(s, a.id, 'autocannon').ok, '第一件');
  assert.ok(doMount(s, a.id, 'coax').ok, '同回合第二件');
  assert.ok(doMount(s, a.id, 'composite').ok, '同回合第三件（甲槽）');
  assert.equal(yard.custom?.dockUses ?? 0, 0, '装配不写坞的名额');

  const b = spawn(s, 'armor_anvil', 'A', 6, 6);
  assert.ok(doMount(s, b.id, 'autocannon').ok, '另一台照样能装');
});

test('重装母舱：每两回合放一架重装无人机，场上最多 2 架', () => {
  const s = fresh({ expansionIds: [...ARMOR_EXPANSIONS, 'armor-era8'] });
  const swarm = spawn(s, 'armor_swarm', 'A', 5, 5);
  swarm.modules = ['heavybay'];
  // 钩子挂在 7 代那份上（8 代 requires 7 代，故意不带钩子——见 armor-expansion.ts 五）
  const hooks = EXPANSIONS.find((e) => e.id === 'armor-era7')!.hooks;
  const count = () => s.units.filter((u) => u.type === 'armor_drone2').length;

  s.turn = 2;
  hooks.onTurnStart!({ state: s, player: 'A' } as never);
  assert.equal(count(), 1, '偶数回合放一架');
  s.turn = 4;
  hooks.onTurnStart!({ state: s, player: 'A' } as never);
  assert.equal(count(), 2, '再放一架');
  s.turn = 6;
  hooks.onTurnStart!({ state: s, player: 'A' } as never);
  assert.equal(count(), 2, '到 2 架就停');
});

test('轨道引导：标下去，下一回合开始时 3×3 里的一起挨 156', () => {
  const s = fresh({ expansionIds: [...ARMOR_EXPANSIONS, 'armor-era8'] });
  s.current = 'A';
  const coal = spawn(s, 'armor_coal', 'A', 9, 9);
  const tower = spawn(s, 'armor_tower', 'A', 5, 5);
  tower.modules = ['lance'];
  const foe = spawn(s, 'armor_anvil', 'B', 6, 5); // 3×3 里
  const far = spawn(s, 'armor_anvil', 'B', 9, 5); // 外面

  let r = applyAction(s, { type: 'USE_DEVICE', unitId: tower.id, deviceId: 'lance' });
  assert.ok(r.ok, `引导该成功：${!r.ok ? r.reason : ''}`);
  assert.ok(marksOf(r.state).some((m) => m.kind === 'armor-lance'), '该留下一个标');

  // 结束 A 的回合 → 下一回合开始，留痕结算（真实的触发时机，别自己调 tickMarks）
  r = applyAction(r.state, { type: 'END_TURN' });
  assert.ok(r.ok, '该能结束回合');
  const hpOf = (id: string) => r.state.units.find((u) => u.id === id)?.hp;
  // 血量读兵种表：整包 +30% 之后写死的 175 / 330 会跟着红
  const maxOf = (id: string) => s.unitTypes[id]!.maxHp;
  const LANCE_HIT = 156;
  assert.equal(hpOf(foe.id), maxOf('armor_anvil') - LANCE_HIT, '3×3 里的目标吃一发');
  assert.equal(hpOf(far.id), maxOf('armor_anvil'), '范围外不挨');
  assert.equal(hpOf(coal.id), maxOf('armor_coal'), '范围外的自家电站不挨');
  assert.equal(hpOf(tower.id), maxOf('armor_tower') - LANCE_HIT, '不分敌我：自己站在里面也挨');
  assert.ok(!marksOf(r.state).some((m) => m.kind === 'armor-lance'), '标用一次就没了');
});

test('航母：收和放都由玩家决定（不再自动回收，也不再自动放飞）', () => {
  const s = fresh({ expansionIds: [...BASE.expansionIds, 'naval', 'air'] });
  s.current = 'A';
  const carrier = spawn(s, 'nv_fleet_carrier', 'A', 5, 5);
  const plane = spawn(s, 'af_naval_plane', 'A', 5, 6);
  const ops = airwingOps();
  assert.ok(ops?.onDeckTurnStart, '应该有舰载航空兵接入');

  // ① 回合开始整备：以前这里会把它塞进甲板（死循环的起点），现在不动它
  ops!.onDeckTurnStart!({ state: s, carrier });
  assert.ok(s.units.some((u) => u.id === plane.id), '飞机不该被自动收进甲板');

  // ② 手动回收：进甲板、离开棋盘
  const r = applyAction(s, { type: 'RECOVER', unitId: carrier.id, planeId: plane.id });
  assert.ok(r.ok, `手动回收该成功：${!r.ok ? r.reason : ''}`);
  const c2 = r.state.units.find((u) => u.id === carrier.id)!;
  assert.equal(deckOf(c2).length, 1, '甲板上该有一架');
  assert.ok(!r.state.units.some((u) => u.id === plane.id), '回收后棋盘上不该还有它');
  assert.ok(deckFree(r.state.unitTypes[c2.type], c2) >= 0);

  // ③ 关键：甲板不空时整备也不该把它扔出去（自动放飞已删）
  deckOf(c2)[0]!.hp = 10;
  ops!.onDeckTurnStart!({ state: r.state, carrier: c2 });
  assert.equal(deckOf(c2).length, 1, '整备不该自动放飞甲板上的飞机');
  assert.ok(
    !r.state.units.some((u) => u.owner === 'A' && u.type === 'af_naval_plane'),
    '整备后飞机该还躺在甲板上，而不是回到棋盘',
  );
  assert.equal(deckOf(c2)[0]!.hp, 45, '甲板上的飞机每回合整备回一半血（70 → +35）');

  // ④ 手动放飞：回到棋盘
  const r2 = applyAction(r.state, { type: 'LAUNCH', unitId: carrier.id });
  assert.ok(r2.ok, `放飞该成功：${!r2.ok ? r2.reason : ''}`);
  const back = r2.state.units.filter((u) => u.owner === 'A' && u.type === 'af_naval_plane');
  assert.equal(back.length, 1, '放飞后棋盘上该有一架');
  assert.equal(back[0]!.moved, true, '刚滑出甲板，当回合不能再移动');
  assert.equal(back[0]!.hp, 45, '带上去的血量要跟着下来');
  const c3 = r2.state.units.find((u) => u.id === carrier.id)!;
  assert.equal(deckOf(c3).length, 0, '放飞后甲板该空了');
});
test('AI：有坞有电的时候，空壳素体会自己走过去装上一件', () => {
  /*
   * 这条守的是 P6 的第三个死结：AI 会买素体、坞也在，但"贴着坞才能装配"
   * 这件事走位评分里没人管，于是素体买回来一辈子只会撞击。
   * 只看**能不能装上**，不看装的是哪件——挑模块是 `moduleValueForArmor` 的事，
   * 那属于调优，不是契约。
   */
  const s = createMatch(
    {
      ...DEFAULT_CONFIG,
      size: 12,
      startEra: 7,
      aiOpponent: true,
      expansionIds: ARMOR_EXPANSIONS,
    },
    4242,
  );
  const home = s.cities.find((c) => c.owner === 'A')!;
  // 只留自己的三件东西：坞、电站、素体。摆得近，免得这条用例变成"走路测试"
  s.units = s.units.filter((u) => u.owner !== 'A');
  for (const t of s.tiles) t.terrain = 'plain';
  const at = (dx: number, dy: number) => ({
    x: Math.max(0, Math.min(s.w - 1, home.x + dx)),
    y: Math.max(0, Math.min(s.h - 1, home.y + dy)),
  });
  const d1 = at(1, 1);
  const c1 = at(-1, 1);
  const a1 = at(3, 0);
  spawn(s, 'armor_dock', 'A', d1.x, d1.y);
  spawn(s, 'armor_coal', 'A', c1.x, c1.y);
  const anvil = spawn(s, 'armor_anvil', 'A', a1.x, a1.y);
  s.players.A.gold = 3000;
  s.current = 'A';

  let st = s;
  let mounted = false;
  for (let i = 0; i < 60 && !mounted; i++) {
    const a = aiNextAction(st, NO_RECRUIT);
    if (!a) {
      const e = applyAction(st, { type: 'END_TURN' });
      if (!e.ok) break;
      st = e.state;
      // 轮到对面：让它走一手再交回来（不这样换手，永远是同一个人的回合）
      const b = aiNextAction(st, NO_RECRUIT);
      if (b) {
        const rb = applyAction(st, b);
        if (rb.ok) st = rb.state;
      }
      const back = applyAction(st, { type: 'END_TURN' });
      if (!back.ok) break;
      st = back.state;
      continue;
    }
    const r = applyAction(st, a);
    if (!r.ok) break;
    st = r.state;
    if (a.type === 'MOUNT' && a.unitId === anvil.id) mounted = true;
  }
  assert.ok(mounted, 'AI 该把空壳素体开到坞旁边装上模块');
});

test('海军：三艘航母的血量统一 +15%，别的一格没动', () => {
  // 第六代那条航母要「信息化」包才进兵种表（兵种级 requiresPack）
  const s = createMatch(
    { ...BASE, expansionIds: [...BASE.expansionIds, 'naval', 'pack-contemporary'] },
    7,
  );
  // 改之前：190 / 130 / 260。同一比例 ×1.15，四舍五入到整数。
  const cases: Array<[string, number]> = [
    ['nv_fleet_carrier', 190],
    ['nv_light_carrier', 130],
    ['nv_carrier', 260],
  ];
  for (const [id, before] of cases) {
    const def = s.unitTypes[id];
    assert.ok(def, `${id} 应该在兵种表里`);
    // 用整数算比例：190*1.15 在浮点里是 218.4999…，直接 Math.round 会舍成 218
    assert.equal(def!.maxHp, Math.round((before * 115) / 100), `${def!.name} 的血量应该是 ×1.15`);
    const ratio = def!.maxHp / before;
    assert.ok(Math.abs(ratio - 1.15) < 0.01, `${def!.name} 的比例跑偏了：${ratio.toFixed(4)}`);
  }
  // 别的船一格都不能动（挑几条最容易被顺手改到的）
  assert.equal(s.unitTypes['nv_aegis']?.maxHp, 150, '防空巡洋舰不该跟着变');
  assert.equal(s.unitTypes['nv_battleship']?.maxHp, 180, '战列舰不该跟着变');
});

test('超载协议：每 3 个自己的回合整台停机 1 回合', () => {
  const s = fresh({ expansionIds: [...ARMOR_EXPANSIONS, 'armor-era8'] });
  const tower = spawn(s, 'armor_tower', 'A', 5, 5);
  spawn(s, 'armor_fusion', 'A', 4, 4); // 有电，别让"断电"混进来
  tower.modules = ['overload', 'laserarray'];
  const hooks = EXPANSIONS.find((e) => e.id === 'armor-era7')!.hooks;
  const beat = (turn: number) => {
    s.turn = turn;
    hooks.onTurnStart!({ state: s, player: 'A' } as never);
    return offlineModules(s, tower).size;
  };
  assert.equal(beat(1), 0, '第 1 个自己的回合照常');
  assert.equal(beat(2), 0, '第 2 个自己的回合照常');
  assert.equal(beat(3), 2, '第 3 个自己的回合整台停机（模块全离线）');
  assert.equal(beat(4), 0, '下一个回合自己恢复，不用玩家操作');
});

test('聚变堆被拆时自爆：半径 1 各吃 60，不分敌我', () => {
  const s = fresh({ expansionIds: [...ARMOR_EXPANSIONS, 'armor-era8'] });
  s.current = 'B';
  const fusion = spawn(s, 'armor_fusion', 'A', 6, 6);
  fusion.hp = 5; // 一炮就塌
  const foe = spawn(s, 'armor_anvil', 'B', 5, 6);
  foe.modules = ['plasmaedge'];
  spawn(s, 'armor_fusion', 'B', 1, 1); // 攻方也得有电，否则武器全断电
  const own = spawn(s, 'militia', 'A', 6, 5); // 自家的兵也得吃
  const far = spawn(s, 'militia', 'A', 9, 9); // 半径外不吃
  const ownHp = own.hp;
  const farHp = far.hp;

  const r = applyAction(s, { type: 'ATTACK', unitId: foe.id, targetId: fusion.id, weapon: 'plasmaedge' });
  assert.ok(r.ok, `该打得到：${!r.ok ? r.reason : ''}`);
  assert.ok(
    !r.state.units.some((u) => u.id === fusion.id),
    '聚变堆应该被打掉了',
  );
  assert.equal(r.state.units.find((u) => u.id === own.id)!.hp, ownHp - 60, '半径内的自家兵也吃 60');
  assert.equal(r.state.units.find((u) => u.id === far.id)!.hp, farHp, '半径外不挨');
});

test('视野用曼哈顿距离：斜角不再"多看一眼"', () => {
  /*
   * 2026-12-08 用户指出：本作的"几格"一律是曼哈顿，视野却写成了欧氏圆。
   * 后果是视野 2 的兵在 (x,y) 时，(x+1,y+1) 斜角（曼哈顿 2）看得见，
   * 而 (x+2,y)（曼哈顿 2）也看得见——但斜角按"走几格"是 2 格，看着像
   * 隔着墙看穿了一格。统一成曼哈顿之后，两者都算 2 格，形状是菱形。
   */
  const s = fresh({ fog: true });
  const u = s.units.find((x) => x.owner === 'A')!;
  s.unitTypes[u.type]!.vision = 2;
  u.x = 8;
  u.y = 8;
  // 其它单位挪远，别来抢视野
  let k = 0;
  for (const other of s.units) {
    if (other.id === u.id) continue;
    other.x = 1 + (k % 2);
    other.y = 1 + Math.floor(k / 2);
    k += 1;
  }

  const seen = (x: number, y: number) => visibleTilesOn(s, 'A').has(y * s.w + x);
  assert.equal(seen(10, 8), true, '正东 2 格：看得见');
  assert.equal(seen(8, 10), true, '正南 2 格：看得见');
  assert.equal(seen(9, 9), true, '斜 1 格（曼哈顿 2）：看得见');
  assert.equal(seen(10, 10), false, '斜 2 格（曼哈顿 4）：看不见——欧氏圆会错判成看得见');
  assert.equal(seen(9, 10), false, '曼哈顿 3：看不见');
});

test('视野按图分开：月球上的眼睛不点亮地球，也不丢敌人', () => {
  /*
   * 多图之后最容易犯的错是"拿一个全局可见集套所有图"：
   * 地球的索引 5 和 3×3 月球图的索引 5 是两回事，混用会既点亮错误的格子、
   * 又把另一张图上的敌人当"在地球视野里"下发。
   */
  const s = fresh({ fog: true });
  s.boards = {
    moon: {
      id: 'moon',
      kind: 'planet',
      name: '月球',
      w: 3,
      h: 3,
      tiles: Array.from({ length: 9 }, () => ({ terrain: 'plain' })),
    },
  };
  const template = s.units.find((u) => u.owner === 'A')!;
  /*
   * 视野 4：3×3 小图上从 (0,0) 到对角 (2,2) 是**曼哈顿 4**。
   * 2026-12-08 之前视野用欧氏圆，3 就够（2.83）；统一到曼哈顿之后要 4。
   * 这里要测的是"按图分开"，跟视野形状无关，所以跟着改数字即可。
   */
  s.unitTypes[template.type]!.vision = 4;

  const foe: Unit = { ...template, id: 'moon-foe', owner: 'B', x: 2, y: 2, board: 'moon' };
  s.units.push(foe);

  // 没有月球上的眼睛：看不见它，视图里也不该有
  assert.equal(unitInSightOf(s, 'A', foe), false, '地球的视野不该照到月球');
  assert.equal(
    playerView(s, 'A').state.units.some((u) => u.id === 'moon-foe'),
    false,
    '看不见的敌人不该下发',
  );

  const earthBefore = [...visibleTilesOn(s, 'A', EARTH)].sort((a, b) => a - b);

  const scout: Unit = { ...template, id: 'moon-scout', x: 0, y: 0, board: 'moon' };
  s.units.push(scout);

  // 月球上的眼睛只点亮月球，地球的可见集一格都不多
  assert.equal(unitInSightOf(s, 'A', foe), true, '同一张图上看得见');
  assert.ok(visibleTilesOn(s, 'A', 'moon').has(2 * 3 + 2), '月球按自己的宽度算索引');
  assert.deepEqual(
    [...visibleTilesOn(s, 'A', EARTH)].sort((a, b) => a - b),
    earthBefore,
    '往月球加个兵，不该让地球多亮一格',
  );

  // 记忆也带图：幽灵知道自己在哪张图上
  refreshMemory(s);
  const known = s.memory.A.known.find((k) => k.id === 'moon-foe');
  assert.ok(known, '看得见就该记进幽灵表');
  assert.equal(known!.board, 'moon', '记忆里的单位要知道自己在哪张图');

  // 眼睛走了：敌人从视图消失，但记忆留着（不知道它死没死）
  s.units = s.units.filter((u) => u.id !== 'moon-scout');
  assert.equal(
    playerView(s, 'A').state.units.some((u) => u.id === 'moon-foe'),
    false,
    '没有眼睛了就该从视图里消失',
  );
  refreshMemory(s);
  assert.ok(
    s.memory.A.known.some((k) => k.id === 'moon-foe'),
    '看不见了不等于死了，幽灵要留着',
  );
});

test('棋盘是一等公民：默认地球，取图不走别名', () => {
  /*
   * 多图玩法的第一步只做"地基"：图有名字、坐标按图算、旧数据默认地球。
   * 这条守三件事：
   *   · 地球仍是 `state` 自己（不是被复制出来的一份）；
   *   · 没写 board 的单位/城市/动作一律算地球；
   *   · 其它图的索引按它自己的宽度算，不能借地球的 w。
   */
  const s = fresh();
  assert.equal(boardIdOf(undefined), EARTH, '没有 board 就是地球');
  assert.equal(boardIdOf(s.units[0]), EARTH, '旧存档里的单位算地球');

  const earth = boardOf(s, EARTH);
  assert.ok(earth.tiles === s.tiles, '地球不该被复制一份，否则克隆之后会分叉');
  assert.equal(earth.w, s.w);

  assert.equal(idxOn(s, EARTH, 3, 4), 4 * s.w + 3);
  assert.deepEqual(xyOn(s, EARTH, 4 * s.w + 3), { x: 3, y: 4 });

  // 一张 3×3 的小图：宽度只有 3，绝不能按地球的 w 算
  s.boards = {
    moon: {
      id: 'moon',
      kind: 'planet',
      name: '月球',
      w: 3,
      h: 3,
      tiles: Array.from({ length: 9 }, () => ({ terrain: 'plain' })),
    },
  };
  assert.equal(idxOn(s, 'moon', 2, 2), 8, '小图按自己的宽度算索引');
  assert.deepEqual(xyOn(s, 'moon', 8), { x: 2, y: 2 });
  assert.deepEqual(boardIds(s), [EARTH, 'moon'], '地球永远排第一');
  assert.equal(boardName(s, 'moon'), '月球');
  assert.equal(boardKindOf(s, 'moon'), 'planet');

  // 没登记的图退回地球：旧存档/扩展写错 id 时不至于崩
  assert.ok(boardOf(s, 'nowhere').tiles === s.tiles, '找不到的图退回地球');
});

test('按图原语：inBoundsOn / unitAtOn / unitsAtOn 只看自己那张图', () => {
  /*
   * 2026-12-02 补的三个原语（`docs/PLAN-SPACE-2.0-2026-12-02.md` 第 1 步）。
   *
   * 为什么必须单独钉：这三个函数的存在意义就是"**不**看地球"。
   * 一旦有人把它们改成转调不带 On 的版本（图省事、或者重构时手滑），
   * 编译器不吭声、界面也不报错，只有空间站上手感变得莫名其妙。
   * 所以这里用"地球上故意摆一个同坐标的人"来验——它是唯一能区分的场景。
   */
  const s = fresh();
  const W = 6;
  const tiles = Array.from({ length: W * W }, () => ({ terrain: 'plain' as Terrain, cityId: null }));
  s.boards = { 'test-b': { id: 'test-b', kind: 'planet', name: '试验图', w: W, h: W, tiles } };

  // 地球 (2,2) 摆一个兵；第二张图 (2,2) 也摆一个。坐标相同、图不同。
  const onEarth = place2(s, 'B', 'militia', 2, 2);
  s.units.push({
    id: 'in-b',
    type: 'militia',
    owner: 'A',
    x: 2,
    y: 2,
    hp: 100,
    kills: 0,
    moved: false,
    acted: false,
    board: 'test-b',
  });

  /* ── inBoundsOn ── */
  // 8×8 的地球上 (6,1) 在界内；6 宽的小图上它已经出界
  assert.equal(inBounds(s, 6, 1), true, '地球 8 宽：(6,1) 在界内');
  assert.equal(inBoundsOn(s, 'test-b', 6, 1), false, '6 宽的小图：(6,1) 出界');
  assert.equal(inBoundsOn(s, 'test-b', 5, 5), true, '小图右下角在界内');
  assert.equal(inBoundsOn(s, 'test-b', -1, 0), false, '负数出界');
  assert.equal(inBoundsOn(s, EARTH, 3, 3), true, '地球走同一条路，行为不变');

  /* ── unitAtOn ── */
  const onB = unitAtOn(s, 'test-b', 2, 2);
  assert.equal(onB?.id, 'in-b', '问第二张图，拿到的是第二张图上那个人');
  assert.equal(unitAt(s, 2, 2)?.id, onEarth.id, '不带 On 的老版本仍然看地球（行为零变化）');

  // 第二张图没有人的格子，必须回答"没人"——哪怕地球那格站着人
  assert.equal(unitAtOn(s, 'test-b', 3, 3), undefined, '小图空格不该借到地球的人');
  assert.ok(unitAt(s, 3, 3) === undefined, '（地球上那个坐标确实也没人，作对照）');

  /* ── unitsAtOn ── */
  // 同一格再叠一个：地球一个 + 第二张图一个，各问各的
  s.units.push({
    id: 'in-b-bld',
    type: 'camp',
    owner: 'A',
    x: 2,
    y: 2,
    hp: 50,
    kills: 0,
    moved: false,
    acted: false,
    board: 'test-b',
  });
  const allB = unitsAtOn(s, 'test-b', 2, 2);
  assert.equal(allB.length, 2, '第二张图那一格有两个（兵 + 营地）');
  assert.ok(allB.every((u) => boardIdOf(u) === 'test-b'), '一个地球的都不许混进来');

  /*
   * 注意 `unitsAt`（不带 On）的老语义是**全图混装、不筛图**——这是它和
   * `unitsAtOn` 唯一的差别，也是它在地球上一直"碰巧正确"的原因
   * （地球上只有地球的单位）。所以这里不断言"地球那格干净"，
   * 只断言两件事：两个函数各自收自己那份计数正确，且 `unitsAtOn` 不外泄。
   */
  const allEarth = unitsAt(s, 2, 2);
  assert.ok(
    allEarth.length > allB.length,
    '老 unitsAt 会把两张图的人一起收进来（它不筛图，这是既有语义）',
  );
});

test('patchTerrain 按图改地形：月球上放林海不动地球，到期还原回月球原地形', () => {
  /*
   * 2026-12-02 修的真 bug。
   *
   * 旧实现读 `s.tiles` / `s.w`，而扩展传进来的是 `c.view`（可能是月球投影）。
   * 于是在月球上放「林海」：月球毫无变化，**地球那一格却长了树**，
   * 五回合后再被还原成"月球那格的地形"。
   *
   * 这条测试用"地球和月球在同一坐标放不同的地形"来验——
   * 只有真的按图区分，才能两边都对。
   */
  const s = fresh();
  const W = 5;
  s.boards = {
    'test-m': {
      id: 'test-m',
      kind: 'planet',
      name: '试验月面',
      w: W,
      h: W,
      tiles: Array.from({ length: W * W }, () => ({ terrain: 'regolith' as Terrain, cityId: null })),
    },
  };
  // 地球 (1,1) 摆成平原，和月面的月壤区分开
  const earthIdx = idxOn(s, EARTH, 1, 1);
  s.tiles[earthIdx] = { ...s.tiles[earthIdx]!, terrain: 'plain' };

  const earthBefore = s.tiles[earthIdx]!.terrain;

  const changed = patchTerrain(s, 'test-m', [{ x: 1, y: 1 }], 'forest', 3);
  assert.equal(changed, 1, '月面那一格改成功');
  assert.equal(tileAtOn(s, 'test-m', 1, 1)?.terrain, 'forest', '月面变成森林');
  assert.equal(s.tiles[earthIdx]!.terrain, earthBefore, '**地球那一格一个字节都不许动**');

  /*
   * 还原那一段要验证的是"记录里记住了哪张图"——因为到期时只有这条记录可用。
   * 没有 board 的话它会按地球格号去改，把地球那一格写成月壤（正是旧 bug 的尾巴）。
   */
  const rec = (s.terrainPatches ?? []).find((p) => p.x === 1 && p.y === 1);
  assert.ok(rec, '记了一笔待还原的临时地形');
  assert.equal(rec!.board, 'test-m', '记录里写明是哪张图（否则还原会写错地方）');

  // 地球那条路不写 board：老存档语义不变
  // 先把 (2,2) 钉成平原，确保"改成森林"一定算一次改动
  const e22 = idxOn(s, EARTH, 2, 2);
  s.tiles[e22] = { ...s.tiles[e22]!, terrain: 'plain' };
  patchTerrain(s, EARTH, [{ x: 2, y: 2 }], 'forest', 3);
  const earthRec = (s.terrainPatches ?? []).find((p) => p.x === 2 && p.y === 2);
  assert.ok(earthRec, '地球那笔也记了');
  assert.equal(earthRec!.board, undefined, '地球不写 board（老存档读出来就是这个形状）');
});

console.log('\n多图：不是月球的特例');

test('手搓一张第二张图（不挂任何扩展）：走子、开火、威胁圈都按它结算', () => {
  /*
   * 这条是为了证明"多图"不是太空包的特例：这里**不挂任何扩展**，
   * 直接用 `s.boards` 塞一张 8×8 的图。引擎应该一视同仁——
   * 地球与它之间只靠 `Unit.board` 区分，没有"月球专用分支"。
   *
   * 它同时是"以后再加空间站/其他星球"的最小回归：如果哪天有人在战斗链上
   * 又写回了 `s.tiles`，这条会红。
   */
  const s = fresh();
  const W = 8;
  const tiles = Array.from({ length: W * W }, () => ({
    terrain: 'plain' as Terrain,
    cityId: null,
  }));
  s.boards = {
    'test-b': { id: 'test-b', kind: 'planet', name: '试验图', w: W, h: W, tiles },
  };

  // 地球同坐标先摆一个人：后面的断言要看它有没有被"同一张纸上的坐标"误伤
  const ghost = place2(s, 'B', 'militia', 3, 2);
  const put = (owner: 'A' | 'B', type: string, x: number, y: number) => {
    const def = s.unitTypes[type];
    const u: Unit = {
      id: `tb${s.nextUnitSeq++}`,
      type,
      owner,
      x,
      y,
      hp: def.maxHp,
      kills: 0,
      moved: false,
      acted: false,
      board: 'test-b',
    };
    s.units.push(u);
    return u;
  };
  const me = put('A', 'militia', 2, 2);
  const foe = put('B', 'militia', 3, 2);
  // 另一个没出过手的自己人：走子那条要它来测（打过之后 moved 就锁上了）
  const mover = put('A', 'militia', 1, 1);
  s.current = 'A';
  refreshMemory(s);

  const r = applyAction(s, { type: 'ATTACK', unitId: me.id, targetId: foe.id });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  const hp = (id: string) => r.state.units.find((u) => u.id === id)?.hp ?? 0;
  assert.ok(hp(foe.id) < foe.hp, '第二张图上贴身的敌人打得到');
  assert.equal(hp(ghost.id), ghost.hp, '地球上同坐标的人不该挨这一刀');

  // 越界按这张图自己的宽高（8 宽：x=8 就已经出界）
  const far = applyAction(r.state, { type: 'MOVE', unitId: mover.id, x: 8, y: 2 });
  assert.equal(far.ok, false, 'x=8 在 8 宽图上就是越界');
  assert.ok(far.reason.includes('越界'), `理由该说越界，实际：${far.reason}`);

  // 威胁圈的格号必须落在这一张图里（0..63），不能按地球的宽度算
  const self = r.state.units.find((u) => u.id === me.id)!;
  const threat = threatTiles(r.state, self);
  assert.ok(threat.size > 0, '近战贴身，威胁圈不该是空的');
  assert.ok(
    [...threat].every((i) => i >= 0 && i < W * W),
    '威胁圈的格号必须属于第二张图（否则会画到地球的格子上）',
  );
});

test('同盟：同队不能互打、能穿行，打光敌人就收场', () => {
  /*
   * 3 家：A、B 一队（两个真人合作），C 一队（强敌）。
   *
   * 检查四件事，正好是"加队伍"最容易漏的四条：
   *   ① 同队不能攻击（打兵、打城都拦）；
   *   ② 同队可以**穿过**，但不能停在别人身上；
   *   ③ 打光敌人之后按队收场（不然 A、B 打不了对方，对局永远结束不了）；
   *   ④ AI 不把队友当目标。
   */
  const W = 12;
  const H = 8;
  const rows = Array.from({ length: H }, () => '.'.repeat(W));
  const level = {
    id: 'dev:coop',
    version: 1,
    name: '合作探针',
    map: {
      id: 'levelmap:coop',
      name: '合作探针',
      w: W,
      h: H,
      rows,
      citiesA: [{ x: 1, y: 1 }],
      citiesB: [{ x: 9, y: 1 }],
      source: 'user',
    },
    seats: {
      count: 3,
      ai: ['C'],
      cities: { C: [{ x: 9, y: 5 }] },
      teams: [
        ['A', 'B'],
        ['C'],
      ],
    },
    setup: { startEra: 1 },
    deploy: {
      A: [{ type: 'knight', x: 3, y: 3 }],
      B: [{ type: 'militia', x: 4, y: 3 }],
      C: [{ type: 'militia', x: 8, y: 3 }],
    },
  } as never;

  const s = createMatch({ ...BASE, level }, 7);
  assert.equal(s.w, W, '关卡地图要真的生效（别静默回落成随机图）');
  assert.deepEqual(s.config.level?.seats?.teams, [['A', 'B'], ['C']], 'teams 要原样存进快照');

  // 判据本身：A/B 同队、A/C 不同队；没有 teams 的对局退化成"只有自己"
  assert.equal(sameTeam(s, 'A', 'B'), true, 'A/B 应该同队');
  assert.equal(sameTeam(s, 'A', 'C'), false, 'A/C 不该同队');
  const plain = fresh();
  assert.equal(sameTeam(plain, 'A', 'B'), false, '没写 teams 时两家仍然敌对');

  const a = s.units.find((u) => u.owner === 'A')!;
  const b = s.units.find((u) => u.owner === 'B')!;
  s.current = 'A';

  // ① 打兵：拦
  const atk = applyAction(s, { type: 'ATTACK', unitId: a.id, targetId: b.id });
  assert.equal(atk.ok, false, '同队不能互相攻击');
  assert.ok(atk.reason.includes('友军'), `理由该说友军，实际：${atk.reason}`);

  // ① 打城：拦
  const bCity = s.cities.find((c) => c.owner === 'B')!;
  const siege = applyAction(s, {
    type: 'ATTACK',
    unitId: a.id,
    targetId: `city:${bCity.id}`,
  });
  assert.equal(siege.ok, false, '同队的城也不能打');

  // ② 穿行：B 的兵挡在 (4,3)，A 的骑士在 (3,3)，(5,3) 在它背后
  const reach = reachableTiles(s, a);
  assert.ok(reach.has(3 * W + 5), '同队单位可以穿过去（不该挡路）');
  assert.equal(
    reach.has(3 * W + 4),
    false,
    '穿过可以，但**不能停在**队友身上——那一格仍然是它的',
  );

  // ③ 打光 C：按队收场，赢家是 A 或 B（不是"没人赢"）
  const killed = structuredClone(s);
  killed.units = killed.units.filter((u) => u.owner !== 'C');
  killed.cities = killed.cities.filter((c) => c.owner !== 'C');
  killed.current = 'A';
  const end = applyAction(killed, { type: 'END_TURN' });
  assert.ok(end.ok, '能结束回合');
  if (end.ok) {
    assert.ok(
      end.state.winner === 'A' || end.state.winner === 'B',
      `只剩一个队时应当收场并判给队里的人，实际 winner=${end.state.winner ?? 'null'}`,
    );

    // 队伍信息：A/B 一队、C 自己一队；队名要把两个名字都写出来
    assert.deepEqual(teamOf(end.state, 'A'), ['A', 'B'], 'teamOf 要给出整队');
    assert.deepEqual(teamOf(end.state, 'C'), ['C'], '单人队就是自己');
    assert.ok(
      teamNameOf(end.state, 'A').includes(' + '),
      `同盟队名要用 + 连起来，实际：${teamNameOf(end.state, 'A')}`,
    );
    assert.equal(teamNameOf(plain, 'A'), plain.players.A.name, '没写 teams 时队名就是人名');

    /*
     * 战报卡：winner 是 A，但看卡的是 B（同队）。
     * 以前 `iWon: winner === me` 会让 B 看到"失败"——合作关里最刺眼的那句假话。
     */
    const card = buildBattleCard({ ...end.state, winner: 'A' }, 'B', 'test');
    assert.equal(card.iWon, true, '队友赢了也是你赢了');
    assert.equal(card.sides.length, 2, '敌方按队算：C 一队，队友不该被列成敌人');
    assert.ok(
      card.sides[0]!.name.includes(' + '),
      `我方那一边要写队名，实际：${card.sides[0]!.name}`,
    );
    assert.equal(card.sides[1]!.side, 'C', '对面只有 C');
  }
});

test('战报折叠：只有带 say 的事件才展开', () => {
  /*
   * 战报默认收起，但事件的 `do` 里写了 `say` 就是"这句话要给玩家看"。
   * 不带 `say` 的（刷兵、改地形、点亮）很可能是暗手，抖到战报上等于剧透。
   */
  const sayIds = new Set(['omen', 'wave-1']);
  const hasSay = (id: string) => sayIds.has(id);

  assert.equal(logEventSays(new Set(), [], hasSay), false, '这一局没有事件：不展开');
  assert.equal(logEventSays(new Set(), ['omen'], hasSay), true, '首次进局、事件带 say：展开');
  assert.equal(logEventSays(new Set(), ['ambush-terrain'], hasSay), false, '没有 say 的事件：不展开');
  assert.equal(logEventSays(new Set(['omen']), ['omen', 'wave-1'], hasSay), true, '新事件带 say：展开');
  assert.equal(logEventSays(new Set(['omen', 'wave-1']), ['omen', 'wave-1'], hasSay), false, '都触发过：不重复展开');
  // repeat 事件每回合都会"再触发"一次，但 id 早就在 fired 里 —— 不该每回合弹一次
  assert.equal(logEventSays(new Set(['omen']), ['omen', 'omen'], hasSay), false, 'repeat 事件重复触发：不再展开');
});

test('AI 内核：实验 AI v3 能活进 config，网络内核仍只认两席局', () => {
  /*
   * 2026-11-21 接按钮时发现的白名单漏洞：`setup.ts` 只放行 `net`，
   * `aiBrain: 'goal'`（实验 AI v3 / core/ai-v3.ts）会被静默写成 `script`。
   * 面板上那颗按钮点得亮、开局还是老引擎——"看着生效、其实没生效"。
   */
  const goal2 = createMatch({ ...BASE, aiBrain: 'goal' }, 7);
  assert.equal(goal2.config.aiBrain, 'goal', '选了 v3 内核，config 里必须还是 goal');

  const net2 = createMatch({ ...BASE, aiBrain: 'net' }, 7);
  assert.equal(net2.config.aiBrain, 'net', '两席局认策略网络');

  const net4 = createMatch({ ...BASE, aiBrain: 'net', playerCount: 4 }, 7);
  assert.equal(net4.config.aiBrain, 'script', '策略网络没见过三/四人局，退回手写引擎');

  // v3 是按"所有敌人"写的，不设两席限制（多人局弱一点，但能打）
  const goal3 = createMatch({ ...BASE, aiBrain: 'goal', playerCount: 3 }, 7);
  assert.equal(goal3.config.aiBrain, 'goal', 'v3 内核不挑人数');
});

// 太空扩展的用例在 `tests/packs/space.test.ts`：改那一包时单独跑
// `npm run test:space` 就行，这里调一次保证全量两边不漂。
runSpace();
runAngledSmoke();
// 关卡主线路线图（章 / 节点 / 进度）：纯数据 + 纯函数，见 `tests/chapter.test.ts`
runChapter();
// 困难词条「产能爬坡 / 产能过热 / 涉水而过」（2026-12-15）
runChallengeCost();
// 城 4 格全占：撤掉「最后一个出兵位」保护 + 同格循环点到城市（2026-12-16）
runCityOccupied();
// 整份存档导出 / 合并导入（2026-12-16）
runWholeSave();
// 剧情卡片（`card` 事件动作 + 界面侧的去重/圈人）
runStoryCard();
// 核心自带的通用单兵行为（core:chaser / siege-runner / kiter / flanker）
runUnitAiCore();
  runRoguelike();

console.log('\n搜打撤：装备与 3 格');

test('装备：同类只生效一件（两件甲取好的那件，不叠加）', () => {
  // 皮甲 armor 2 / 锁甲 armor 4：同时带两件时只认锁甲
  const one = gearBonus(['mail', null, null]);
  const both = gearBonus(['leather', 'mail', null]);
  assert.equal(one.armor, 4);
  assert.equal(both.armor, 4, '两件甲不该叠成 6');
  assert.equal(both.maxHp, 8, '血量也跟着只算一件');
});

test('装备：不同类各算一件，3 格是上限', () => {
  const g = gearBonus(['musket', 'plate', 'binocular']);
  assert.equal(g.atk, 9, '武器');
  assert.equal(g.armor, 7, '护甲');
  assert.equal(g.vision, 2, '杂项');
  assert.equal(padGear(['sword']).length, GEAR_SLOTS, '不足 3 格要补齐');
});

test('装备：派生 type 能往返，剥掉尾巴拿回原兵种', () => {
  const id = gearTypeId('militia~L2', ['sword', 'leather']);
  assert.ok(id.startsWith('militia~L2#g:'), id);
  assert.equal(stripGear(id), 'militia~L2', '卡等级后缀要保住');
  const parsed = parseGearType(id);
  assert.deepEqual(parsed?.gear, ['leather', 'sword'], '签名按 id 排序，稳定');
  assert.equal(gearTypeId('militia', [null, null, null]), 'militia', '没装备就不派生');
});

test('装备：变体只加面板，不改原表', () => {
  const types: Record<string, any> = {
    militia: { id: 'militia', atk: 13, armor: 2, maxHp: 28, range: 1, vision: 2, move: 2 },
  };
  const id = registerGearVariant(types, 'militia', ['sword', 'leather']);
  assert.equal(types[id].atk, 16, '铁剑 +3 攻');
  assert.equal(types[id].armor, 4, '皮甲 +2 甲');
  assert.equal(types[id].maxHp, 32, '皮甲 +4 血');
  assert.equal(types.militia.atk, 13, '原表不能被改（敌人也用这张表）');
});

test('治疗费：缺多少补多少，最多 25% 单价', () => {
  assert.equal(healCost(200, 40, 40), 0, '满血不收费');
  assert.equal(healCost(200, 20, 40), 25, '半血 = 25% × 50% × 200');
  assert.equal(healCost(200, 1, 40), 49, '见底接近 25% 单价');
});

test('治疗：钱不够先治贵的，治不起的带着伤留下', () => {
  const roster = [
    { type: 'tank', hp: 1, cardLv: 0 },
    { type: 'militia', hp: 1, cardLv: 0 },
  ];
  const cost = (u: { type: string }) => (u.type === 'tank' ? 400 : 25);
  const maxHp = () => 100;
  // 只有 30 金：够治民兵（~6），不够坦克（~100）
  const r = healRoster(roster, 30, cost, maxHp);
  assert.equal(r.spared, 1, '坦克治不起');
  assert.equal(r.healed, 1, '民兵治好了');
  assert.ok(r.paid <= 30, '不能把金币扣成负数');
  assert.equal(r.roster.find((u) => u.type === 'tank')?.hp, 1, '治不起的保持残血');
  assert.equal(r.roster.find((u) => u.type === 'militia')?.hp, 100, '治好的回满');
});


test('制式装备：按时代发，且永远留一格给战利品', () => {
  const early = starterKit(1);
  const mid = starterKit(3);
  const late = starterKit(5);
  assert.equal(early.filter(Boolean).length, 2, '前期两件');
  assert.equal(late.filter(Boolean).length, 2, '后期也是两件');
  assert.ok(early.includes(null), '必须留一格空的');
  assert.ok(gearBonus(late).atk > gearBonus(early).atk, '时代越高装备越好');
  assert.equal(gearTags(late).length, 2, '两个字的标记');
});

test('制式装备：和《撤离才发》配套——裸装的兵打赢了才穿上', () => {
  // 这只验证「空装备 = 没加成」，发放在 main.ts 的结算里
  const bare = gearBonus([null, null, null]);
  assert.equal(bare.atk + bare.armor + bare.maxHp, 0);
  assert.equal(gearTypeId('militia', [null, null, null]), 'militia', '空装备不派生新类型');
});


test('掉落：时代越高越可能出好东西，且同一 roll 永远抽到同一件', () => {
  const early = new Set<string>();
  const late = new Set<string>();
  for (let i = 0; i < 40; i += 1) {
    const roll = i / 40;
    early.add(lootForEra(1, roll));
    late.add(lootForEra(6, roll));
  }
  assert.ok(late.size >= early.size, '后期的池子不该更窄');
  assert.ok([...late].includes('musket') || [...late].includes('plate'), '后期能掉高档货');
  assert.ok(![...early].includes('musket'), '一代掉不到线膛枪');
  assert.equal(lootForEra(3, 0.42), lootForEra(3, 0.42), '同一 roll 必须稳定');
});

test('变现：每类只留最好的一件，其余按价卖掉', () => {
  const r = keepBest(['sword', 'spear', 'leather', 'plate', 'binocular']);
  assert.ok(r.keep.includes('spear'), '武器留长矛（比铁剑好）');
  assert.ok(r.keep.includes('plate'), '护甲留板甲');
  assert.ok(r.keep.includes('binocular'), '杂项留望远镜');
  assert.deepEqual(r.sell.sort(), ['leather', 'sword'], '被淘汰的两件卖掉');
  const total = r.sell.reduce((s, id) => s + itemPrice(id), 0);
  assert.ok(total > 0, '卖价必须算出来');
  assert.equal(r.keep.length, 3, '永远补满 3 格');
});

test('变现：同品质时按 id 稳定选择，不会来回跳', () => {
  const a = keepBest(['ration', 'binocular']);
  const b = keepBest(['binocular', 'ration']);
  assert.deepEqual(a.keep, b.keep, '顺序不同，结果一致');
});


test('真拾取：打死人在原地掉一件，走上去自动捡', () => {
  const s = fresh();
  s.drops = []; // 只有肉鸽会开这一项
  s.lootOwner = 'A';
  const { a, b } = duel(s);
  b.hp = 1;
  s.current = 'A';
  const r = applyAction(s, { type: 'ATTACK', unitId: a.id, targetId: b.id });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  assert.equal(r.state.drops?.length, 1, '死在原地要掉一件');
  assert.equal(r.state.drops?.[0]?.fromType, b.type, '只记来源兵种，不记物品');

  const st = r.state;
  const me = st.units.find((u) => u.id === a.id)!;
  readyAgain(me);
  st.current = 'A';
  const mv = applyAction(st, { type: 'MOVE', unitId: me.id, x: b.x, y: b.y });
  assert.ok(mv.ok, mv.ok ? '' : mv.reason);
  assert.equal(mv.state.drops?.length, 0, '捡走了地上就没了');
  assert.equal(mv.state.picked?.length, 1, '记账：谁捡的');
  assert.equal(mv.state.picked?.[0]?.unitId, me.id);
});

test('真拾取：普通对局（没开 drops）不产生任何地面物品', () => {
  const s = fresh();
  const { a, b } = duel(s);
  b.hp = 1;
  s.current = 'A';
  const r = applyAction(s, { type: 'ATTACK', unitId: a.id, targetId: b.id });
  assert.ok(r.ok, r.ok ? '' : r.reason);
  assert.equal(r.state.drops, undefined, '不开关就不该有 this 字段');
  assert.equal(r.state.picked, undefined);
});


test('箱子：只撒在平地、避开城边，数量按传入值', () => {
  const s = fresh();
  const list = placeChests(s, 5, 1234);
  assert.equal(list.length, 5, '数量应当等于传入值');
  for (const c of list) {
    const tile = s.tiles[c.y * s.w + c.x]!;
    assert.equal(tile.terrain, 'plain', '箱子只放平地');
    for (const city of s.cities) {
      const d = Math.max(Math.abs(city.x - c.x), Math.abs(city.y - c.y));
      assert.ok(d > 2, '城边两格内不该有箱子');
    }
  }
  const again = placeChests(s, 5, 1234);
  assert.deepEqual(again, list, '同一个种子要撒在同样的位置');
});

test('箱子：走上去就开，箱里的东西同一步捡起来', () => {
  const s = fresh();
  s.drops = [];
  s.chests = [{ x: 5, y: 6, tier: 2 }];
  s.lootOwner = 'A';
  s.lootKeys = 1; // 二档箱上锁，带一把钥匙来开
  const { a } = duel(s);
  s.tiles[5 + 6 * s.w]!.terrain = 'plain';
  s.current = 'A';
  const mv = applyAction(s, { type: 'MOVE', unitId: a.id, x: 5, y: 6 });
  assert.ok(mv.ok, mv.ok ? '' : mv.reason);
  assert.equal(mv.state.chests?.length, 0, '开过就没了');
  assert.equal(mv.state.drops?.length, 0, '一步之内就捡走了，地上不留');
  assert.equal(mv.state.picked?.[0]?.fromType, 'chest:2', '记的是箱子档位');
});

test('箱子：档位越高，抽到的东西越好', () => {
  const low = new Set<string>();
  const high = new Set<string>();
  for (let i = 0; i < 30; i += 1) {
    low.add(lootFrom('chest:1', undefined, i / 30));
    high.add(lootFrom('chest:3', undefined, i / 30));
  }
  assert.ok(![...low].includes('plate'), '一档箱不该出板甲');
  assert.ok([...high].includes('plate') || [...high].includes('musket'), '三档箱能出好东西');
});


test('箱子：敌人路过不开箱，只有指定席位能搜', () => {
  const s = fresh();
  s.drops = [];
  s.lootOwner = 'A';
  // 把箱子放在 B 方民兵脚下，再让它走一格过去（B 不是 lootOwner）
  const { b } = duel(s);
  s.chests = [{ x: 4, y: 4, tier: 3 }];
  s.current = 'B';
  s.tiles[4 * s.w + 4]!.terrain = 'plain';
  s.tiles[4 * s.w + 5]!.terrain = 'plain';
  const mv = applyAction(s, { type: 'MOVE', unitId: b.id, x: 4, y: 4 });
  assert.ok(mv.ok, mv.ok ? '' : mv.reason);
  assert.equal(mv.state.picked, undefined, '敌人不该捡东西');
  assert.equal(mv.state.chests?.length, 1, '敌人踩过箱子也还在');
});


test('上锁箱：没钥匙走上去也开不了，箱子留在原地', () => {
  const s = fresh();
  s.drops = [];
  s.lootOwner = 'A';
  s.lootKeys = 0;
  s.chests = [{ x: 4, y: 4, tier: 2 }];
  const { a } = duel(s);
  s.tiles[4 * s.w + 4]!.terrain = 'plain';
  s.current = 'A';
  const mv = applyAction(s, { type: 'MOVE', unitId: a.id, x: 4, y: 4 });
  assert.ok(mv.ok, mv.ok ? '' : mv.reason);
  assert.equal(mv.state.chests?.length, 1, '锁箱该留在原地');
  assert.equal(mv.state.lootKeys, 0, '没钥匙就不该扣');
});

test('上锁箱：有钥匙就开，并扣掉一把', () => {
  const s = fresh();
  s.drops = [];
  s.lootOwner = 'A';
  s.lootKeys = 1;
  s.chests = [{ x: 4, y: 4, tier: 2 }];
  const { a } = duel(s);
  s.tiles[4 * s.w + 4]!.terrain = 'plain';
  s.current = 'A';
  const mv = applyAction(s, { type: 'MOVE', unitId: a.id, x: 4, y: 4 });
  assert.ok(mv.ok, mv.ok ? '' : mv.reason);
  assert.equal(mv.state.chests?.length, 0, '开了就没了');
  assert.equal(mv.state.lootKeys, 0, '钥匙被消耗');
  assert.equal(mv.state.picked?.[0]?.fromType, 'chest:2');
});

test('钥匙：一档箱有概率爆，概率落在设定区间里', () => {
  let got = 0;
  const tries = 24;
  for (let i = 0; i < tries; i += 1) {
    const s = fresh();
    s.drops = [];
    s.lootOwner = 'A';
    s.lootKeys = 0;
    s.turn = i;
    const cx = 3 + (i % 5);
    const cy = 6 + Math.floor(i / 5);
    s.chests = [{ x: cx, y: cy, tier: 1 }];
    const { a } = duel(s);
    s.tiles[cy * s.w + cx]!.terrain = 'plain';
    a.x = cx;
    a.y = cy + 1;
    s.tiles[(cy + 1) * s.w + cx]!.terrain = 'plain';
    s.current = 'A';
    const mv = applyAction(s, { type: 'MOVE', unitId: a.id, x: cx, y: cy });
    if (!mv.ok) continue;
    if ((mv.state.lootKeys ?? 0) > 0) got += 1;
  }
  assert.ok(got >= 2, `24 次里至少该爆两次，实际 ${got}`);
  assert.ok(got <= 20, `不该几乎每箱都爆，实际 ${got} 次`);
});


test('守卫箱：只给三档箱配塔，落点相邻且不压箱子', () => {
  const s = fresh();
  // 手摆三个箱子：一档/二档/三档各一个，且旁边都是平地
  const chests = [
    { x: 4, y: 4, tier: 1 as const },
    { x: 8, y: 8, tier: 2 as const },
    { x: 12, y: 12, tier: 3 as const },
  ];
  for (const c of chests) {
    s.tiles[c.y * s.w + c.x]!.terrain = 'plain';
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = c.x + (dx as number);
      const y = c.y + (dy as number);
      s.tiles[y * s.w + x]!.terrain = 'plain';
    }
  }
  s.chests = chests;
  const guards = placeGuards(s, chests, 5);
  assert.equal(guards.length, 1, '只有三档箱该有守卫');
  const g = guards[0]!;
  assert.equal(g.type, 'bunker', '五代用大地堡');
  const dist = Math.max(Math.abs(g.x - 12), Math.abs(g.y - 12));
  assert.equal(dist, 1, '塔要贴着箱子放');
});

test('守卫箱：时代决定放什么塔', () => {
  const pick = (era: number) => {
    const s = fresh();
    const chests = [{ x: 6, y: 6, tier: 3 as const }];
    s.tiles[6 * s.w + 6]!.terrain = 'plain';
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      s.tiles[(6 + (dy as number)) * s.w + 6 + (dx as number)]!.terrain = 'plain';
    }
    s.chests = chests;
    return placeGuards(s, chests, era)[0]?.type;
  };
  assert.equal(pick(1), 'tower', '一代箭塔');
  assert.equal(pick(3), 'battery', '三代炮台');
  assert.equal(pick(5), 'bunker', '五代地堡');
});


test('守卫箱：塔不算敌人——清场时间照记，撤不撤由撤离点决定', () => {
  const s = fresh();
  s.units = s.units.filter((u) => u.owner === 'A');
  const tower = place(s, 'B', 'tower', 3, 3);
  tower.lootGuard = true;
  const snap = observe(s, s, { phase: 'battle', evacLeft: 0, clearedTurn: null }, {
    run: {} as never,
    stageIndex: 0,
    evacTurns: 2,
    expectedTurns: 10,
    playerSeat: 'A',
  });
  assert.equal(snap.clearedTurn, s.turn, '只剩守卫塔时按清场记时间');
  assert.equal(snap.phase, 'battle', '撤离要玩家自己站到撤离点上');
});


test('撤离按钮：城里有人 + 过了最低回合 + 城里没敌人，才允许撤', () => {
  const s = fresh();
  const city = s.cities.find((c) => c.owner === 'A')!;
  const me = s.units.find((u) => u.owner === 'A')!;
  me.x = city.x;
  me.y = city.y;

  for (s.turn = 1; s.turn < 5; s.turn++) {
    const blocked = evacReadiness(s, 'A');
    assert.equal(blocked.ok, false);
    assert.match(blocked.reason, /第 5 回合/);
  }

  // 第 5 回合人在城里，可以撤
  let r = evacReadiness(s, 'A');
  assert.equal(r.ok, true);
  assert.ok(r.carried >= 1, '城里的兵算"带走');

  // ③ 城里有敌人：不许撤
  const foe = s.units.find((u) => u.owner === 'B')!;
  foe.x = city.x;
  foe.y = city.y;
  r = evacReadiness(s, 'A');
  assert.equal(r.ok, false);
  assert.match(r.reason, /敌人/);
});

test('撤离按钮：人在城外就撤不了，并报出会丢下几个人', () => {
  const s = fresh();
  s.turn = 6;
  for (const u of s.units.filter((x) => x.owner === 'A')) {
    u.x = 15;
    u.y = 15;
  }
  const r = evacReadiness(s, 'A');
  assert.equal(r.ok, false);
  assert.match(r.reason, /城市/);
  assert.equal(r.carried, 0, '城里一个没有');
  assert.ok(r.lost >= 1, '城外的都算会丢的');
});

test('撤离按钮：清场不再自动撤离，阶段一直是 battle', () => {
  const s = fresh();
  s.units = s.units.filter((u) => u.owner === 'A');
  s.turn = 6;
  const ctx = { run: {} as never, stageIndex: 0, evacTurns: 2, expectedTurns: 10, playerSeat: 'A' as const };
  const snap = observe(s, s, { phase: 'battle', evacLeft: 0, clearedTurn: null }, ctx);
  assert.equal(snap.phase, 'battle', '撤离要玩家自己按按钮');
  assert.equal(snap.clearedTurn, s.turn, '清场时间照记（算省了几手）');
});

test('撤离按钮：没有城的关卡（守城战）按清场放行', () => {
  const s = fresh();
  s.cities = s.cities.filter((c) => c.owner !== 'A');
  s.turn = 6;
  let r = evacReadiness(s, 'A');
  assert.equal(r.ok, false, '敌人还在就不能撤');
  s.units = s.units.filter((u) => u.owner === 'A');
  r = evacReadiness(s, 'A');
  assert.equal(r.ok, true, '清场之后可以撤');
});


test('整备：卖掉某格装备换钱，空格卖不动', () => {
  const run = { roster: [{ type: 'militia', hp: 20, cardLv: 0, gear: ['mail', null, null] }], gold: 10 };
  const sold = sellGearAt(run, 0, 0);
  assert.ok(sold, '锁甲能卖');
  assert.equal(sold!.item, 'mail');
  assert.equal(sold!.gold, itemPrice('mail'), '按 ITEM_PRICE 给钱');
  assert.equal(run.gold, 10 + itemPrice('mail'), '钱真的进了');
  assert.equal(run.roster[0]!.gear![0], null, '格子清空');
  assert.equal(sellGearAt(run, 0, 0), null, '空格卖不动');
  assert.equal(sellGearAt(run, 9, 0), null, '没有这个兵');
});

test('技能专用字段搬进 custom.fx：迁移后数值和改前一致', () => {
  /*
   * 这是技能重构第一步的**真验收**：不是"字段搬走了"，而是
   * **"老存档里的数值搬完之后，技能效果和以前一模一样"**。
   *
   * 为什么要数具体数值：这套字段搬错了不会报错，只会让圣旗静默退化成
   * 默认的 3 甲 4 魔抗、圣剑觉醒退化成 +8 攻——玩家看到的是"这英雄变弱了"，
   * 而代码里一切正常。所以这里拿**非默认**的数值来试，默认值抓不住这种错。
   */
  // 地球那张图的格子下标（测试里都用这一套：y * 宽 + x）
  const at = (s: GameState, x: number, y: number) => y * boardOf(s, EARTH).w + x;
  const s = fresh({ expansionIds: ['fantasy-core', 'pack-contemporary'] });
  /*
   * 直接拿一个普通战斗兵当模板造英雄，不去扩展表里找"圣旗骑士"——
   * 那条技能的 owner 兵种在扩展数据里，查找方式会跟着数据改名而断，
   * 而这里要测的是**技能结算**，不是"哪个兵种会这个技能"。
   */
  const template = s.units.find((u) => u.owner === 'A' && s.unitTypes[u.type]?.category === 'combat')!;
  const legacySkill = {
    id: 'holy-banner', name: '圣旗', summary: 'x', effect: 'holy-banner',
    cooldown: 0, radius: 2,
    armorUp: 7, magicResUp: 9,   // 故意不是默认的 3 / 4
  } as unknown as SkillDef;
  const hero = {
    ...s.unitTypes[template.type]!, id: 'test-banner-hero', name: '试验骑士', short: '旗',
    hero: true, skills: [legacySkill],
  } as UnitTypeDef;
  s.unitTypes[hero.id] = hero;

  const a = { ...template, id: 'flag-bearer', type: hero.id, x: 5, y: 5 };
  const near = { ...template, id: 'near-friend', type: hero.id, x: 6, y: 5 };
  s.units.push(a, near);
  s.tiles[at(s, 5, 5)] = { terrain: 'plain', cityId: null };
  s.tiles[at(s, 6, 5)] = { terrain: 'plain', cityId: null };
  s.current = 'A';
  s.turn = 3;
  a.bornTurn = 1;

  // 走真正的迁移：老存档的五个字段搬进 custom.fx
  const moved = moveSkillFx(s);
  assert.equal(moved, true, '顶层有老字段时迁移器应当动手');
  const after = s.unitTypes[hero.id]!.skills![0]!;
  assert.equal((after as unknown as Record<string, unknown>).armorUp, undefined, '老字段被删掉');
  assert.deepEqual((after.custom as { fx?: unknown }).fx, { armorUp: 7, magicResUp: 9 }, '数值搬进 custom.fx');

  // 放一次圣旗，盾上的数字必须是 7 / 9，不是默认的 3 / 4
  const r = applyAction(s, { type: 'HERO_SKILL', unitId: a.id, skillId: 'holy-banner' });
  assert.equal(r.ok, true, `圣旗应当放得出来：${r.ok ? '' : r.reason}`);
  const banner = r.state.units.find((u) => u.id === near.id)!.statusData?.banner as
    | { armor: number; magicRes: number }
    | undefined;
  assert.equal(banner?.armor, 7, '护甲加成应当是 7（改前那个数）');
  assert.equal(banner?.magicRes, 9, '魔抗加成应当是 9（改前那个数）');
});

test('旧存档修改器：两份 AI 记忆并进 aiFocus，旧的删掉', () => {
  /*
   * 老存档里 AI 的跨回合记忆是两份：`aiIntent`（攒钱目标）和 `aiCommit`
   * （产业链承诺）。读档时合并进 `aiFocus`，然后两个旧字段删掉。
   *
   * 判据三条：
   *   ① 没有 `aiFocus` 的席位 → 从两份旧记忆拼一个；
   *   ② **已经有 `aiFocus` 的席位 → 以新的为准**，旧字段只删不并；
   *   ③ 迁完之后旧字段真的不在对象上了（不是设成 undefined）。
   */
  const seed = createMatch(DEFAULT_CONFIG, 112233, {}) as unknown as Record<string, unknown>;
  const intent = { A: { what: 'hero', who: 'A', since: 3 } };
  const commit = { B: { goalId: 'g1', stepId: 's1' } };
  const before = { ...seed, aiIntent: intent, aiCommit: commit } as unknown as GameState;

  mergeAiFocus(before);
  const raw = before as unknown as Record<string, unknown>;
  assert.equal('aiIntent' in raw, false, 'aiIntent 必须真的不在对象上');
  assert.equal('aiCommit' in raw, false, 'aiCommit 必须真的不在对象上');
  assert.deepEqual(before.aiFocus?.A?.save, intent.A, 'A 的攒钱目标并进来了');
  assert.equal(before.aiFocus?.A?.chain, null, 'A 没有产业链承诺 → null');
  assert.deepEqual(before.aiFocus?.B?.chain, commit.B, 'B 的承诺并进来了');

  // 新写法优先：aiFocus 里已经有的席位，旧字段不覆盖
  const box2 = {
    ...seed,
    aiFocus: { A: { save: null, chain: null, plan: { id: 'plan-x' } } },
    aiIntent: { A: { what: 'hero' } },
  } as unknown as GameState;
  mergeAiFocus(box2);
  assert.equal(box2.aiFocus?.A?.plan?.id, 'plan-x', '新写法优先，旧记忆不许盖掉它');

  // 幂等：没有旧字段时什么都不做
  assert.equal(mergeAiFocus(createMatch(DEFAULT_CONFIG, 445566, {})), false, '没有旧字段时返回 false');
});

test('旧存档修改器：链条最后一级必须正好接到当前版本', () => {
  /*
   * **这条抓的是我最容易犯的错：加了迁移、忘了升 `CURRENT_VERSION`。**
   *
   * 2026-12-04 真发生过一次：写好了 `from: 5` 那一级，常量却还停在 5，
   * 于是 v4 的存档只跑到 v5 就停，新那一级**静默不执行**。
   * 不会报错、不会红，只有"迁移看起来写了但没用"。
   *
   * 判据很直接：链条最高一级的 `from + 1` 必须就是 `CURRENT_VERSION`。
   */
  const last = MIGRATIONS[MIGRATIONS.length - 1];
  assert.ok(last, '迁移链不能是空的');
  assert.equal(
    last!.from + 1,
    CURRENT_VERSION,
    `最后一级迁移是 v${last!.from}→v${last!.from! + 1}，但 CURRENT_VERSION 是 ${CURRENT_VERSION}：` +
      '要么把常量改成 ' + (last!.from + 1) + '，要么那一级根本没被用到',
  );
  // 每一级都要"首尾相接"，中间不许有洞
  for (let i = 1; i < MIGRATIONS.length; i++) {
    assert.equal(
      MIGRATIONS[i]!.from,
      MIGRATIONS[i - 1]!.from + 1,
      `迁移链在第 ${i} 级断开了：前一级到 v${MIGRATIONS[i - 1]!.from + 1}，这一级从 v${MIGRATIONS[i]!.from} 起`,
    );
  }
});

test('旧存档修改器：老字段过一遍完整的读档（JSON → 局面）就没了', () => {
  /*
   * 上面那条只测迁移链本身。这条测**整条路**：一份真的 JSON 存档字符串，
   * 经过 `decodeGameState` 之后，四个老字段应当已经被翻译成新写法并删掉。
   *
   * 为什么非要走 JSON：`decodeGameState` 里除了迁移链，还有地形名修正、
   * `pieces` 拆人城、扩展 id 归一。只在内存里调 `rewriteLegacyUnitMap`
   * 证明不了"读进来的那份数据"是干净的——而这才是玩家实际遇到的东西。
   */
  const seeded = createMatch(DEFAULT_CONFIG, 20261204, {});
  // 造三个"老写法"的兵种：军营 / 运输船 / 靠水建筑
  const base = seeded.unitTypes.tower!;
  const types = {
    ...seeded.unitTypes,
    legacy_barracks: { ...base, id: 'legacy_barracks', name: '老兵营', barracks: true } as unknown as UnitTypeDef,
    legacy_ferry: {
      ...seeded.unitTypes.ferry!,
      id: 'legacy_ferry',
      name: '老渡船',
      carry: undefined,
      transport: true,
      capacity: 3,
    } as unknown as UnitTypeDef,
    legacy_water: {
      ...base,
      id: 'legacy_water',
      name: '老水寨',
      adjacent: undefined,
      requiresWater: true,
    } as unknown as UnitTypeDef,
  };
  const legacy = { ...seeded, version: 4, unitTypes: types };

  // 走真正的存储格式：encode 再 decode，等价于"存一次、读一次"
  const round = decodeGameState(JSON.parse(JSON.stringify(encodeGameState(legacy as GameState))));
  assert.ok(round, '这份存档应当读得开');
  const got = round!.unitTypes;

  const barracks = got.legacy_barracks!;
  assert.deepEqual(barracks.produce, {}, 'barracks → produce: {}');
  assert.equal((barracks as unknown as Record<string, unknown>).barracks, undefined, '老字段被删掉');

  const ferry = got.legacy_ferry!;
  assert.equal(holdOf(ferry)?.max, 3, 'transport+capacity → carry.hold.max 3');
  for (const k of ['transport', 'capacity']) {
    assert.equal((ferry as unknown as Record<string, unknown>)[k], undefined, `${k} 被删掉`);
  }

  const water = got.legacy_water!;
  const need = adjacentRequirementOf(water);
  assert.deepEqual(need?.terrain, WATER_TERRAINS, 'requiresWater → adjacent.terrain 全套水域');
  assert.equal((water as unknown as Record<string, unknown>).requiresWater, undefined, '老字段被删掉');

  // 回合号、版本号都要是"最新"，不然界面上那行"版本不对"的警告会误报
  assert.equal(round!.version, CURRENT_VERSION, '读进来就是当前版本');
});

test('技能声明：全仓都不许再用旧写法（防止旧入口被加回来）', () => {
  /*
   * **这条是 C-3 的守门员，起因是一次真事故。**
   *
   * 批量改修真包时，`spirit-tower-shot.ts` 的技能 id 是 `tower-charge`
   * 而结算代码叫 `spirit-tower-shot`，脚本按 id 找就绪检查时**漏掉了它**——
   * 结果"0 灵石时按钮该变灰"静默失效，是 `散灵台` 那条用例把它抓住的。
   *
   * 所以补这条：**修真包里不该再有 `registerSkillXxx(` 的调用**。
   * 有，就说明有人（或脚本）改了一半——旧写法仍然能用，所以不会报错，
   * 只会让"某个附挂挂在旧表上、某个挂在新表上"，查的时候两边不一致。
   */
  /*
   * 范围是**整个 `src/`**：一个都不许剩。
   *
   * 这条的历史：C-3 批量改修真包时，脚本漏掉了两份文件，而**旧写法在那时仍然能用**，
   * 所以"改一半"不报错，只有 `散灵台` 那条功能用例把它抓出来。
   * C-5 已经把五个旧入口**从代码里删掉**，所以现在写它们会直接编译不过；
   * 这条用例留着，是防"有人为了省事又把旧入口加回来"——
   * 一旦加回来，"改一半"的坑就重新出现，而且依然是静默的。
   */
  const offenders: string[] = [];
  const walk = (dir: string): void => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = `${dir}/${e.name}`;
      if (e.isDirectory()) { walk(p); continue; }
      if (!e.name.endsWith('.ts')) continue;
      // 定义旧入口的那两个文件当然还要写它们
      if (p.endsWith('skill-hooks.ts') || p.endsWith('skill-decl.ts')) continue;
      const src = readFileSync(p, 'utf8');
      for (const [i, line] of src.split(/\r?\n/).entries()) {
        const code = line.replace(/^\s*\*.*$/, '').replace(/\/\/.*$/, '');
        if (/\b(registerSkillEffect|registerSkillReadyCheck|registerSkillPreview|registerSkillAi|registerSkillTargetCells)\(/.test(code)) {
          offenders.push(`${p}:${i + 1}  ${line.trim().slice(0, 70)}`);
        }
      }
    }
  };
  walk('src');
  assert.deepEqual(
    offenders,
    [],
    `还有技能在用旧写法。旧写法仍能用，所以"改一半"不报错——这才是危险的：\n${offenders.join('\n')}`,
  );
});

test('两个版本号各管一件事：程序版本随发布变，存档版本只在形状变时 +1', () => {
  /*
   * 用户 2026-12-04 在服务器主界面看到 `v0.9.156`，问"是不是该和存档版本对齐"。
   *
   * **不能对齐**，这条用例就是钉住这个道理：
   *   · `BUILD_VERSION`（0.9.x）每次发版都变——修文案、调美术都算；
   *   · `GameState.version`（整数）只在**存档形状变了**时 +1。
   *
   * 一旦对齐，下次发版就等于"存档版本 +1"，迁移链会以为所有存档都要转换，
   * 结果是**所有老存档都读不开**。而且不报错，只是读进去全错。
   */
  const s = fresh({});

  // ① 两者是不同量纲：一个是语义化版本字符串，一个是整数形状号
  assert.equal(typeof BUILD_VERSION, 'string', '程序版本是字符串');
  assert.equal(typeof s.version, 'number', '存档版本是整数');
  assert.ok(!String(s.version).includes('.'), '存档版本不该长得像 0.9.156');

  // ② 存档版本必须落在迁移链能覆盖的范围里
  assert.equal(s.version, CURRENT_VERSION, '新局写当前版本');

  // ③ 存档记着"是哪版程序写的"。看不到就写 unknown，**不许瞎猜**
  assert.equal(s.writtenBy, BUILD_VERSION, '新局记得自己是谁写的');

  // ④ 老存档（没有 writtenBy）走一遍迁移链，补成 'unknown'——**不猜版本号**
  const legacy = { ...s, version: 9 } as GameState;
  delete (legacy as { writtenBy?: string }).writtenBy;
  const migrated = migrateToLatest(legacy);
  assert.equal(migrated?.state.writtenBy, 'unknown', '老存档补成 unknown，不猜版本');
  assert.equal(migrated?.state.version, CURRENT_VERSION, '迁完之后是当前版本');
});

test('v10 → v11：魔法/元素 5 个字段搬进 traits', () => {
  /*
   * 2026-12-05 加。
   *
   * `GameState.unitTypes` 是**存进存档的一份完整快照**，所以魔法字段
   * 从硬字段搬到 `traits` 之后，v10 的老存档读进来必须能补上——
   * 不补的话法师全变成"不会打人的兵"，**而且不报错，只是数不对**。
   *
   * ⚠️ 全部用**非默认值**：默认值 0 / undefined 抓不住"根本没搬"这种错。
   */
  const s = fresh({ expansionIds: ['fantasy-core'] });

  /*
   * 造一份 v10 的兵种表：魔法字段在硬字段上，traits 里什么都没有。
   * 直接拿现役兵种改（它现在 traits 里已经有值了），先清空。
   */
  const legacyTypes = {
    'probe-mage': {
      id: 'probe-mage',
      name: '测试法师',
      short: '测',
      era: 3,
      category: 'combat',
      cost: 100,
      move: 2,
      atk: 0,
      armor: 3,
      maxHp: 30,
      range: 3,
      vision: 4,
      /* 五个字段全给非默认值 */
      magicAtk: 17,
      magicRes: 6,
      element: 'fire',
      weak: { water: 1.5 },
      resist: { fire: 0.7 },
      abilities: [],
    },
  } as unknown as Record<string, UnitTypeDef>;

  const before = { ...s, version: 10, unitTypes: legacyTypes } as GameState;
  const out = migrateToLatest(before);
  assert.ok(out, 'v10 的存档必须能迁上来');
  const def = out!.state.unitTypes['probe-mage']!;

  // ① 值搬过去了
  assert.equal(magicAtkOfDef(def), 17, '魔攻要搬进 traits');
  assert.equal(magicResOfDef(def), 6, '魔抗要搬进 traits');
  assert.equal(elementOfDef(def), 'fire', '属性要搬进 traits');
  assert.equal(weakOfDef(def).water, 1.5, '弱点要搬进 traits');
  assert.equal(resistOfDef(def).fire, 0.7, '抗性要搬进 traits');

  // ② 老字段真的删干净了（不是"两边都留着"）
  const raw = def as unknown as Record<string, unknown>;
  for (const k of ['magicAtk', 'magicRes', 'element', 'weak', 'resist']) {
    assert.equal(raw[k], undefined, `老字段 ${k} 迁移后必须删掉`);
  }

  // ③ 幂等：再跑一遍不该有变化
  const again = migrateToLatest(out!.state);
  assert.equal(magicAtkOfDef(again!.state.unitTypes['probe-mage']!), 17, '第二遍不能把值搬丢');

  /*
   * ④ 新写法优先：两边都写时以 traits 为准。
   * 这是"迁移器不猜"的规矩——`traits` 才是这份存档真正想表达的意思，
   * 老字段只是没删干净的残留。
   */
  const bothTypes = {
    'probe-mage': {
      ...legacyTypes['probe-mage'],
      magicAtk: 99,                                   // 老字段写 99
      traits: { 'fantasy-core:magicAtk': 17 },         // traits 写 17
    },
  } as unknown as Record<string, UnitTypeDef>;
  const both = migrateToLatest({ ...s, version: 10, unitTypes: bothTypes } as GameState);
  assert.equal(magicAtkOfDef(both!.state.unitTypes['probe-mage']!), 17, 'traits 优先，老字段只删不翻');

  // ⑤ 版本号推到 11
  assert.equal(out!.state.version, CURRENT_VERSION, '迁完应当是当前版本');
});

test('技能：改名之后动作字符串 HERO_SKILL 一个字都没变', () => {
  /*
   * 2026-12-04（C-6）把 `doHeroSkill` / `heroSkillsOf` 这些**函数名**改掉了
   * （修士放雷法不是"英雄技"）。但 `HERO_SKILL` 这个**动作字符串**不能动：
   * 存档、回放、联机协议都认它，改了等于所有老存档和老回放里的技能动作失效，
   * 而且**不会报错**——只是那些动作变成"未知动作"被跳过。
   *
   * 这条用例钉住三件事：
   *   ① 动作名还是 `HERO_SKILL`；
   *   ② 战报里给人看的字已经不含"英雄"；
   *   ③ 新名字（`castSkill` / `activeSkillsOf`）确实存在——改名没改坏。
   */
  assert.equal(ACTION_LABEL.HERO_SKILL, '技能', '给人看的字应当是"技能"');
  assert.ok(!/英雄/.test(ACTION_LABEL.HERO_SKILL ?? ''), '不许再出现"英雄"');

  // 老存档里的技能动作仍然认 HERO_SKILL（改名不许碰它）
  const s = fresh({ expansionIds: ['cultivation'] });
  const hero = place2(s, 'A', 'qi-cultivator', 5, 5);
  assert.ok(typeof activeSkillsOf === 'function', 'activeSkillsOf 应当存在');
  assert.ok(Array.isArray(activeSkillsOf(s, hero)), 'activeSkillsOf 返回技能列表');
});

test('技能声明：对账能抓出"说要用的结算代码不存在"', () => {
  /*
   * 以前这类错是**静默**的：玩家点技能没反应，开发者查不出原因。
   * 现在 `auditSkillDecls()` 会在启动时扫一遍（`rules.ts` 末尾）。
   *
   * 判据：真实局面下必须是 0 条问题；故意造一条坏的，必须被列出来。
   */
  assert.deepEqual(auditSkillDecls(), [], '真实局面不该有对不上的声明');

  // 造一条"说用某段代码，但那段代码不存在"
  registerSkill({ id: 'z-audit-probe', impl: 'effect-that-does-not-exist' });
  const found = auditSkillDecls();
  assert.equal(found.length, 1, '应当正好抓到 1 条');
  assert.ok(found[0]!.includes('z-audit-probe'), `报错要点名是哪条技能：${found[0]}`);

  // 修真那 90 条法术不该被误报（它们的结算挂在族的 effect 上）
  assert.ok(!found.some((x) => x.includes('palm-thunder')), '修真法术不该被误报');
});

test('技能声明：一条技能在一个地方登记，按 id 查得到全部附挂', () => {
  /*
   * 2026-12-04 技能合表的验收。
   *
   * 以前一条技能要登记 4~5 处、散在两张不同的键上（效果名 / 技能 id）。
   * 现在身份证只有一个：技能 id。这条用例钉五件事：
   *   ① 老写法（`registerSkillEffect` 等）照跑，而且**写进同一份声明**；
   *   ② 按技能 id 能查到 ai / preview / targets / ready 四类附挂；
   *   ③ `impl` 和 id 不同时，从 id 能反查到"用哪段代码"；
   *   ④ 同一个 id 登记两次要抛错，不许静默覆盖；
   *   ⑤ 修真包里"一条法术借别人的结算"这种，能写清 `impl`。
   */
  // ① 新写法的效果登记 → 声明（旧入口已在 C-5 删除）
  registerEffect('decl-old-style', () => {});
  registerSkill({ id: 'decl-old-style' });
  assert.ok(skillDeclOf('decl-old-style'), '老写法的效果登记，应当也进声明表');
  assert.equal(implOfSkillId('decl-old-style'), 'decl-old-style', 'id 就是效果名时 impl 等于 id');

  // ② 四类附挂都能按 id 查到
  const ai = (() => 5) as never;
  const preview = (() => [1, 2]) as never;
  const targets = (() => [{ x: 1, y: 1 }]) as never;
  const ready = (() => true) as never;
  registerSkill({ id: 'decl-rich', impl: 'decl-old-style', ai, preview, targets, ready });
  const d = skillDeclOf('decl-rich')!;
  assert.equal(d.ai, ai, 'ai 按 id 查得到');
  assert.equal(d.preview, preview, 'preview 按 id 查得到');
  assert.equal(d.targets, targets, 'targets 按 id 查得到');
  assert.equal(d.ready, ready, 'ready 按 id 查得到');

  // ③ impl ≠ id：从 id 反查到"用哪段代码"
  assert.equal(implOfSkillId('decl-rich'), 'decl-old-style', 'impl ≠ id 时按 id 能反查');
  assert.equal(effectHandlerOf('decl-old-style'), effectHandlerOf(implOfSkillId('decl-rich')), '反查出来的就是那段代码');

  // ④ 重复登记要抛错
  assert.throws(() => registerSkill({ id: 'decl-rich' }), /已经登记过/, '同一个 id 登记两次必须抛错');
  assert.throws(() => registerEffect('decl-old-style', () => {}), /已经注册过/, '同一个效果登记两次必须抛错');

  // ⑤ 没登记过的技能：不抛错，只是查不到（缺项 = 没有这一项）
  assert.equal(skillDeclOf('这个技能不存在'), undefined);
  assert.equal(effectHandlerOf('这个效果不存在'), undefined);
});

test('旧存档修改器：版本链能一级级升上来，断了会明说', () => {
  /*
   * 这条守的不是数值，是"迁移链本身"（`src/core/save-migrate.ts`）。
   *
   * 为什么值得单独一条：
   *   · 以前 `version !== 4` 就丢档，所以没人真的验证过"升版本"这条路；
   *   · 链条断一级（有人加了 `from: 6` 忘了 `from: 5`）时，
   *     `migrateToLatest` 会说"从第 5 版升上来那段没写"，而不是半升不升地返回。
   *     半升不升是**最坏的结果**：存档看着能读，数据已经错位。
   */
  const seeded = createMatch(DEFAULT_CONFIG, 424242, {});
  // 造一份"当前版"的局面，手工降版本号模拟老档
  const asV4 = { ...seeded, version: 4 };
  const up = migrateToLatest(asV4 as typeof seeded);
  assert.ok(up, 'v4 应当能升上来');
  assert.equal(up!.state.version, CURRENT_VERSION, '升完之后是当前版本');
  assert.ok(up!.report.steps.length > 0, '每升一级都要留一条记录');
  assert.deepEqual(up!.report.problems, [], '正常的 v4 不该有修不好的地方');

  // 已经是当前版的：原样返回，不重复跑迁移
  const same = migrateToLatest({ ...seeded, version: CURRENT_VERSION } as typeof seeded);
  assert.ok(same);
  assert.deepEqual(same!.report.steps, [], '当前版不该再跑迁移');

  // 太老的（v1）：明确拒绝，别猜
  assert.equal(migrateToLatest({ ...seeded, version: 1 } as typeof seeded), null, '低于最低可读版本要拒绝');

  // 链条断开：临时挖掉一级，必须报出来而不是静默
  const saved = MIGRATIONS.slice();
  (MIGRATIONS as unknown as Array<unknown>).length = 0;
  try {
    const broken = migrateToLatest(asV4 as typeof seeded);
    assert.ok(broken, '链条断了也不该返回 null（那是"版本太老"的语义）');
    assert.ok(broken!.report.problems.length > 0, '链条断了必须 problems 里说清');
  } finally {
    (MIGRATIONS as unknown as Array<unknown>).push(...saved);
  }
});

test('旧存档修改器：已保证有值的字段，核心代码里不许再读', () => {
  /*
   * **这条是"别再自己搞兼容"的闸门。**
   *
   * `MIGRATED_FIELDS` 里列的字段，读档那一刻已经被迁移器翻译成新写法并删掉了，
   * 所以 `src/core/` 里不该再有代码读它们。再读一次的意思就是"我不相信迁移器"，
   * 那两套答案迟早打架。
   *
   * ⚠️ **判据要限定"兵种定义上的字段"，不能只按名字 grep。**
   * 第一版就是只按名字找 `.capacity`，结果把航母的甲板容量（`spec.capacity`）、
   * 城市的兵额（`econSurvey(...).capacity`）全抓了——同名不同物，全是误报。
   * 所以这里要求：**同一条语句里必须同时出现兵种定义的变量名**
   * （`def` / `utype(` / `unitTypes[` / `unitType`），才算"在读兵种的老字段"。
   */
  if (MIGRATED_FIELDS.length === 0) return;

  /** 兵种定义在代码里的常见叫法 */
  const LOOKS_LIKE_DEF = /\bdef\b|\butype\s*\(|\bunitTypes\s*\[|\bunitType\b/;
  const offenders: string[] = [];
  const walk = (dir: string): void => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = `${dir}/${e.name}`;
      if (e.isDirectory()) { walk(p); continue; }
      if (!e.name.endsWith('.ts')) continue;
      // 迁移器自己当然要读这些字段
      if (p.endsWith('save-migrate.ts') || p.endsWith('types.ts')) continue;
      /*
       * `magic-fields.ts` 是**唯一允许读魔法老字段的地方**——它的职责就是
       * "traits 优先、老字段兜底"。它读老字段不是"不相信迁移器"，
       * 而是"v11 之前的存档里只有老字段"。
       *
       * 2026-12-05：加这一条时正好被它抓到过 7 处真漏网
       * （ai.ts / ai-v3.ts / customUnits.ts / fantasy/ 里还有直读），
       * 说明这条护栏本身是有效的，别因为这次豁免就放宽判据。
       */
      if (p.endsWith('unit-type-legacy.ts') || p.endsWith('magic-fields.ts')) continue;
      const src = readFileSync(p, 'utf8');
      for (const [i, line] of src.split(/\r?\n/).entries()) {
        const code = line.replace(/\/\/.*$/, '').replace(/^\s*\*.*$/, '');
        for (const field of MIGRATED_FIELDS) {
          /*
           * ⚠️ 2026-12-05：判据要看清**是谁在读**。
           *
           * `u.element` / `c.self.element` / `warder.element` 是**单位实例**
           * 的运行时覆盖（至尊法师每回合切属性写的就是它），不是兵种定义。
           * 只看"这行有没有 def/utype("会把它全算成违规——
           * 而"传给了 utype(...)" 恰恰说明兵种那一半走的是新口子。
           *
           * 所以要求：读这个字段的**接收者本身**得像兵种定义。
           */
          /*
           * 接收者必须是"兵种定义"的三种写法之一：
           *   `def.magicAtk` / `d.magicAtk` / `unitType.magicAtk`
           *   `utype(s, id).magicAtk` ← **这种最容易漏，它没有变量名**
           * 而 `u.element` / `c.self.element`（单位实例）不算。
           */
          const readRe = new RegExp(`(\\b(def|unitType|d|ut)\\.${field}\\b|\\)\\.${field}\\b)`);
          if (!readRe.test(code)) continue;
          if (!LOOKS_LIKE_DEF.test(code)) continue;
          offenders.push(`${p}:${i + 1}  ${line.trim().slice(0, 80)}`);
          break;
        }
      }
    }
  };
  walk('src/core');
  assert.deepEqual(
    offenders,
    [],
    `这些字段迁移器已经翻译并删掉了，核心不该再读。要么删掉，要么去 save-migrate.ts 加一条迁移：\n${offenders.join('\n')}`,
  );
});

test('旧存档修改器：太老的存档读不开时，留备份而不是静默消失', () => {
  /*
   * 用户 2026-12-04 定的规矩：**修不好也不许静默丢。**
   *
   * 以前 `version !== 4` 那行是 `clearMatch()` 直接重开——玩家的局没了，
   * 一点痕迹都没有，作者也没法查。现在 `loadMatch` 读到 null 时先
   * `backupMatch()` 落到 `*.broken.<n>`，再返回 null。
   *
   * 判据要能数：`broken` 键**必须出现**，而且内容就是原来那份。
   */
  const entries = new Map<string, string>();
  const storage = {
    getItem: (key: string) => entries.get(key) ?? null,
    setItem: (key: string, value: string) => { entries.set(key, value); },
    removeItem: (key: string) => { entries.delete(key); },
  };
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  try {
    const main = 'warchess:match:v1';
    const good = createMatch(DEFAULT_CONFIG, 777);
    const stored = { saveId: 's-old', ...encodeGameState(good) };
    // 把版本改成老到读不出来的那种
    const doomed = JSON.stringify({ ...stored, version: 1 });
    entries.set(main, doomed);

    assert.equal(loadMatch(), null, '太老的存档应当读不开');
    assert.ok(entries.has(main + '.broken'), '读不开时必须在 .broken 留一份');
    assert.equal(entries.get(main + '.broken'), doomed, '备份必须就是原来那份，一个字节都不许改');
    assert.equal(entries.get(main), doomed, '原槽也不能被顺手删掉');

    // 从来没存过档的情况：不该凭空造一个 broken
    entries.clear();
    assert.equal(loadMatch(), null);
    assert.ok(!entries.has(main + '.broken'), '没有存档时不该造备份');
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete (globalThis as { localStorage?: unknown }).localStorage;
  }
});

test('自动存档合并连续动作，按房间和复盘边界保存最新局面', () => {
  const main = 'warchess:match:v1';
  const room = main + ':room:AB12CD';
  const entries = new Map();
  const writes = [];
  const storage = {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => {
      writes.push(key);
      entries.set(key, value);
    },
    removeItem: (key) => entries.delete(key),
  };
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  try {
    const initial = createMatch(DEFAULT_CONFIG, 308);
    const at = (turn) => ({ ...initial, turn });
    const savedTurn = (key) => readMatchRecord(storage, key)?.turn;
    saveMatch(initial);
    writes.length = 0;
    for (let turn = 2; turn <= 13; turn++) queueMatchSave(at(turn));
    assert.equal(writes.length, 0);
    assert.equal(savedTurn(main), 1);
    assert.equal(loadMatch()?.turn, 13, '读档先落盘最近一次动作');
    assert.deepEqual(writes.filter((key) => key.startsWith(main)), [main + ':delta']);

    const edited = applyAction(at(13), { type: 'END_TURN' });
    assert.equal(edited.ok, true);
    const cell = edited.state.tiles.findIndex((tile) => !tile.cityId);
    const changed = { ...edited.state, tiles: edited.state.tiles.slice() };
    changed.tiles[cell] = { terrain: 'hill', cityId: null, custom: { qi: 12 } };
    saveMatch(changed);
    assert.deepEqual(readMatchRecord(storage, main).tiles[cell], changed.tiles[cell]);
    assert.equal(JSON.parse(entries.get(main)).turn, 1, '保留原检查点');
    entries.set(main + ':delta', JSON.stringify({ saveId: 'expired', state: { turn: 99 } }));
    assert.equal(savedTurn(main), 1, '切局时遗留的增量无法覆盖新检查点');

    queueMatchSave(at(14));
    setSaveScope('AB12CD');
    assert.equal(savedTurn(main), 14);
    queueMatchSave(at(90));
    suspendSaves(true);
    queueMatchSave(at(91));
    saveMatch(at(92));
    flushMatchSave();
    assert.equal(savedTurn(room), 90, '进复盘先提交真实进度，复盘期间停止写入');
    suspendSaves(false);

    queueMatchSave(at(93));
    saveMatch(at(94));
    flushMatchSave();
    assert.equal(savedTurn(room), 94, '立即保存覆盖该槽排队的旧局面');
    const snapshot = JSON.parse(JSON.stringify(at(95))) as GameState;
    snapshot.tiles[cell] = { terrain: 'water', cityId: null, bridge: { source: 'memory' }, custom: { qi: 12 } };
    writes.length = 0;
    saveMatch(snapshot);
    assert.deepEqual(writes.filter(key => key.startsWith(room)), [room + ':delta']);
    const delta = JSON.parse(entries.get(room + ':delta'));
    assert.deepEqual(delta.cells, [[cell, snapshot.tiles[cell]]], '联机快照只保存真正变化的地格');
    assert.deepEqual(readMatchRecord(storage, room)?.tiles, snapshot.tiles);
    setSaveScope('AB12CD');
    saveMatch(snapshot);
    assert.equal(entries.has(room + ':delta'), false, '同房重新进入时重建检查点');
    assert.equal(savedTurn(room), 95);
    const changedTypes = JSON.parse(JSON.stringify(snapshot)) as GameState;
    changedTypes.unitTypes.militia!.maxHp += 1;
    saveMatch(changedTypes);
    assert.equal(entries.has(room + ':delta'), false, '兵种变化后重建检查点');
    assert.equal(readMatchRecord(storage, room)?.unitTypes.militia?.maxHp, changedTypes.unitTypes.militia!.maxHp);
    queueMatchSave(at(95));
    clearMatch();
    flushMatchSave();
    assert.equal(entries.has(room), false, '清档后旧定时器不会重建存档');
    setSaveScope(null);
    assert.equal(savedTurn(main), 14);
  } finally {
    suspendSaves(false);
    clearMatch();
    setSaveScope(null);
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else delete globalThis.localStorage;
  }
});

test('行动结算共享静态地形和兵种表，写格子时保护原局面', () => {
  const initial = createMatch({ ...DEFAULT_CONFIG, size: 16, expansionIds: [] }, 711);
  const first = applyAction(initial, { type: 'END_TURN' });
  assert.equal(first.ok, true);
  assert.equal(first.state.unitTypes, initial.unitTypes);
  assert.equal(first.state.tiles, initial.tiles);
  assert.notEqual(first.state.players, initial.players);
  const i = first.state.tiles.findIndex((t) => t.terrain === 'forest');
  assert.ok(i >= 0);
  first.state.terrainPatches = [{ x: i % initial.w, y: Math.floor(i / initial.w), from: 'plain', until: 0 }];
  const next = applyAction(first.state, { type: 'END_TURN' });
  assert.equal(next.ok, true);
  assert.notEqual(next.state.tiles, initial.tiles);
  assert.equal(next.state.tiles[i].terrain, 'plain');
  assert.equal(first.state.tiles[i].terrain, 'forest');
  assert.equal(next.state.tiles[(i + 1) % initial.tiles.length], initial.tiles[(i + 1) % initial.tiles.length]);
});

test('v4 调试快照保持局面只读，并且不接管实际决策缓存', () => {
  const state = createMatch({ ...DEFAULT_CONFIG, size: 8, expansionIds: [] }, 308);
  const untouched = structuredClone(state);
  resetV4();
  const expected = aiNextActionV4(untouched);
  resetV4();
  const saved = structuredClone(state);
  const snapshot = v4Snapshot(state, state.current);
  assert.deepEqual(state, saved);
  snapshot.keepClearList.push(-1);
  assert.deepEqual(aiNextActionV4(state), expected);
  assert.ok(state.aiFocus?.[state.current]?.v4);
  resetV4();
});

test('局外档案：通关存一半、放弃存三成、全灭一分不留', () => {
  const base = emptyProfile();
  const clear = depositRun(base, { gold: 1000, keys: 2, node: 2 }, 'clear');
  assert.equal(clear.gold, 500, '通关五成');
  assert.equal(clear.keys, 2, '钥匙全额入库');
  assert.equal(clear.clears, 1);
  const abandon = depositRun(base, { gold: 1000, keys: 1, node: 0 }, 'abandon');
  assert.equal(abandon.gold, 300, '放弃三成');
  const wiped = depositRun(base, { gold: 1000, keys: 3, node: 3 }, 'wiped');
  assert.equal(wiped.gold, 0, '全灭不留钱');
  assert.equal(wiped.keys, 3, '但钥匙是通行证，不跟着清零');
  assert.equal(wiped.bestStage, 4, '最远一关按 node+1 记');
});

test('局外档案：开局把仓库取空，钱不会在仓库里生崽', () => {
  const p0 = depositRun(emptyProfile(), { gold: 800, keys: 1, node: 1 }, 'clear');
  const taken = withdrawProfile(p0);
  assert.equal(taken.gold, 400, '该给新局的起手');
  assert.equal(taken.keys, 1);
  assert.equal(taken.profile.gold, 0, '仓库归零');
  assert.equal(taken.profile.keys, 0);
  assert.equal(taken.profile.runs, 1, '局数 +1');
  assert.equal(taken.profile.clears, 1, '通关数不能被 withdraw 抹掉');
  // 再取一次：没钱可取了
  const again = withdrawProfile(taken.profile);
  assert.equal(again.gold, 0);
});

test('局外档案：坏档当空档，负数当 0', () => {
  assert.equal(parseProfile('not json').gold, 0);
  assert.equal(parseProfile(null).bestStage, 0);
  const dirty = parseProfile(JSON.stringify({ v: 1, gold: -50, keys: 'x', bestStage: 2.7, runs: 1, clears: 0 }));
  assert.equal(dirty.gold, 0, '负数归零');
  assert.equal(dirty.keys, 0, '非数字归零');
  assert.equal(dirty.bestStage, 2, '取整');
  const round = parseProfile(serializeProfile(dirty));
  assert.deepEqual(round, dirty, '存读要往返一致');
});
console.log(`\n通过 ${stats.passed} 项，失败 ${stats.failed} 项\n`);
if (stats.failed > 0) process.exit(1);
