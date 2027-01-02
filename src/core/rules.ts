/**
 * 规则引擎。整个游戏的唯一真相来源。
 *
 * 铁律：
 *   1. 这个文件里不许出现 document、window、fetch、Date.now、Math.random。
 *   2. 每个函数要么是纯查询，要么返回一份新的 state，绝不原地修改。
 *   3. 任何非法操作都必须返回明确的失败原因，而不是抛异常或静默忽略。
 *   4. **所有距离用曼哈顿距离**（`|dx| + |dy|`）。
 *
 * 扩展规则通过 expansions.ts 的钩子挂进来，本文件不认识任何具体扩展，
 * 只知道"在这些时机问一下所有启用的扩展"。
 */

/**
 * 能力钩子。
 *
 * 这里只"在正确的时机问一句"，不问"你是哪条能力"——具体怎么算由能力自己回答
 * （见 ability-hooks.ts 的说明）。以前这一层是一长串 `if (hasAbility(def,'xxx'))`，
 * 于是每加一个扩展兵种都要改这个文件，rules.ts 慢慢变成了一张兵种清单。
 */
import { campaignEconomyGold, riverEconomy, terrainIncomeOf } from './campaign-economy.ts';
import { isNaval } from './naval.ts';
import { CITY_DIVERSION, mineGold, type MineSite } from './campaign-mines.ts';
import {
  ARMOR_STAGE,
  DAMAGE_STAGE,
  DIRS,
  HIT_STAGE,
  STRIKE_STAGE,
  TURN_START,
  runStaged,
} from './ability-hooks.ts';
import type { TurnEndCtx } from './ability-hooks.ts';
import {
  activeChallengesOf,
  applyChallengeUnitBuff,
  challengeCostMultiplier,
  challengeCostWithMultiplier,
  challengePlayerUnitCap,
  isPlayerSeatInChallenge,
  challengeEnemyAtkPct,
  isChallengeActive,
  isChallengeUnitBanned,
  isChallengeUpgradeForbidden,
  noteChallengeEvents,
  noteChallengeProductionMade,
  tickChallengeOverheat,
} from './level-challenges.ts';
import { clearFiredTurn, markFiredTurn } from './ability-hooks.ts';
// 地形高差（2026-12-03 并进本体）：高度表 + 爬坡 / 俯射 / 地形视野三条算法
import { isAirborneUnit, rangeHeightAdjust, stepCostAdjust, visionHeightAdjust } from './height-terrain.ts';
import { transformUnitType } from './unit-transform.ts';
import { baseUnitType } from './unit-variant.ts';
import {
  doEvolve,
  isMusou,
  isMusouPlayer,
  musouAllowsProduce,
  musouCityHealPct,
  musouKillReward,
  usesEvolutionTree,
} from './musou/rules.ts';
import { terrainCostOf, terrainDefOf, terrainHeightOf, terrainNameOf, terrainPassable, terrainNavigable, terrainRecordOf } from './terrain-defs.ts';
import { runTerrainAbilityKilled, runTerrainAbilityTerrainChange, runTerrainEnter, runTerrainRoundStart } from './terrain-ability.ts';
import { terrainBlocksSight, visionSourceSees } from './sight.ts';
import type {
  AbilityHooks,
  AbilityApi,
  DamagedCtx,
  DeathCtx,
  HitCtx,
  HookCtx,
  KillCtx,
  SiegeDamageCtx,
  SiegeLootCtx,
  Side,
  Staged,
  StatItem,
  StrikeCtx,
  TurnStartCtx,
} from './ability-hooks.ts';
import {
  abilityById,
  applyBaseStatModifiers,
  canBeHealed,
  hasAbilityIn,
  buildPowerSpecOf,
  decayAmountOf,
  ammoOf,
  hasFlag,
  hatchSpecOf,
  hooksFor,
  immuneDebuffTierOf,
  stagedFor,
} from './ability-registry.ts';
import type { StagedKey } from './ability-registry.ts';
import {
  CITY,
  UNIT_TYPES,
  supportsFortifiedRebuild,
  CONFIG,
  WATER_TERRAINS,
  ERAS,
  ORDER_IDLE,
  ORDER_UPGRADE,
  type EraDef,
  buildCostOf,
  eraDef,
} from './config.ts';
import {
  EXPANSIONS,
  activeExpansions,
  enabledExpansionIds,
  enabledSubRuleIds,
  eraCeilingOf,
  expansionById,
  expansionNameOf,
  expansionUnitsFor,
  lockedEraPacks,
  subRuleOwnerOf,
  EXTERNAL_HOOK_OF_KIND,
} from './expansions.ts';
import type { ExternalKind } from './expansions.ts';
import { planToggleRule } from './rule-toggle.ts';
import { injectDisplaceGate, injectDisplacedNotifier } from './containment/common/displace-hook.ts';
import { injectKillGate } from './containment/common/kill-hook.ts';
import { injectMindGate, askMindGate, injectMindAppliedNotifier, notifyMindApplied } from './containment/common/mind-hook.ts';
import { injectMindAction } from './containment/common/mind-action-hook.ts';
import { injectForcedWalkDeps } from './containment/common/forced-walk-hook.ts';
import { injectVisibleTilesOn } from './containment/common/space-vision-hook.ts';
import { injectAttackableCells } from './containment/common/attackable-cells-hook.ts';
import { registerContainmentCanStrike, registerContainmentSeesTarget, registerContainmentStrikeCover } from './containment/common/strike-hook.ts';
import { injectItemAbilityApi } from './item-ability-bridge.ts';
import { refreshDynamicLayersAfterMove } from './containment/common/stratum-hook.ts';
import { hidesTerrainInFog } from './blackout.ts';
import { upgradeTargetOf } from './era-routes.ts';
import {
  doMount,
  doUnmount,
  doRecharge,
  doUseDevice,
  armorRangeBonus,
  ramRangeOf,
  energyReport,
  hasGyro,
  hasHoverModule,
  fitsFrame,
  moduleById,
  offlineModules,
  weaponsOf,
  noteWeaponFired,
  resolveArmorWeapon,
  shotsLeftThisTurn,
  modulesOf,
  extraHpOf,
  setExtraHp,
  patchArmorState,
  type WeaponProfile,
} from './armor.ts';
import { itemTableFor, itemModsOf, itemDefIn, itemActiveAbilityIdsOf, itemUidOf } from './items.ts';
import { pickUpItemDrops, pickUpUnitForm, pickUpUnitFormById, useItemAction, dropItemAction, releaseItemAction, dropItemsOnDeath, droppableItemsOf, parseItemActionId, isItemDrop, pickUpLootItem, raidLootOn } from './item-actions.ts';
import { isPermitItem, lootForEra } from './roguelike/items.ts';
import { canHold, holdCapacityOf, holdOf } from './carry.ts';
import {
  allLiveUnits,
  allOwnedUnits,
  hasOwnedUnitMatching,
  recordStowedLoss,
  stowedAirwingRecords,
  stowedEntries,
  stowedUnitsOfCarrier,
  syncCarrierCargoCoords,
  type StowedEntry,
} from './stowed-units.ts';
import { airwingOps, deckOf, deckSpecOf } from './naval-carrier.ts';
import {
  clearHeatFor,
  noteHeatFrom,
  noteHeatCell,
  strikeCoverCells
} from './heat.ts';
// 格子上留下的东西（水雷/地雷/火场……）。注册表要在这里 import 一次：
// 它的副作用就是把各扩展声明的种类登记进全局表，没这两行 marks 一条都查不到。
import { enterTile, marksOf, tickMarks } from './marks.ts';
import type { MarkApi } from './marks.ts';
import './mark-registry.ts';
import {
  canProduce,
  isProducer,
  produceCooldownLeft,
  produceCostScale,
  produceOf,
  producePop,
  produceUsableCount,
  productionEraFor,
  scaleCost,
} from './produce.ts';
import {
  applyDraftAction,
  canUseType,
  draftInProgress,
  eraWindowOk,
} from './draft.ts';
import {
  GOLD,
  addRes,
  canPay,
  cleanCost,
  costLabel,
  missingLabel,
  payRes,
  registerResource,
  type ResourceCost,
  incomeLabel,
  resourceLiveUnder,
} from './resources.ts';
import type {
  ActionResult,
  Action,
  BoardId,
  BoardUnit,
  BuiltBridge,
  City,
  CombatAction,
  CombatDefeats,
  Element,
  FallenRecord,
  GameState,
  NearSpec,
  OrderDirective,
  SkillDef,
  SeatController,
  SeatInit,
  SeatState,
  PlayerId,
  ResourceId,
  Terrain,
  Tile,
  Unit,
  UnitLayer,
  UnitTypeDef,
  ProduceSource,
} from './types.ts';
import { defaultSeats, godFreeMount, normalizeController, PLAYER_ORDER, seatsOf } from './types.ts';
import { boardIdOf, boardIds, boardOf, boardState, boardStateOf, EARTH, idxOn, setBoardTile, shareBoardTiles } from './board.ts';
import { installOrbitalDrop } from './space/orbital-drop.ts';
import { installContainmentPlacement } from './containment/placement.ts';
import { installReturnToOrbit } from './space/return-to-orbit.ts';
import { bridgeAt, bridgeCombatTarget, bridgeSupportedBy, canLayBridgeDeck, layUnitBridge, migrateBridges, removeUnitBridge, settleCompletedBridges, surfaceTerrain, isBridgeDef } from './bridges.ts';
import { cityTiles, migrateRuins, neutralFacilities, placeCityUnit } from './city.ts';
import type { MapPoint } from './fixed-maps.ts';
import type { DeployUnit } from './level.ts';
import { clampCityInto, deployedCityEra, finishDeployedBridge, makeDeployedUnit } from './level-deployment.ts';
import { elementOfDef, elementOfUnitIn, magicAtkOfDef, weakOfDef } from './magic-fields.ts';
import { rawUnitStat, unitStatKeys, numUnitStat } from './unit-stats.ts';
import { canSeeTileOn, inVisionRange, isRevealedTile, registerVisionSources, registerVisionSourceHeight, registerVisionRadius, registerReachableTiles, registerCanStrike, registerUnitSight } from './query.ts';
import { wrapDelta } from './query.ts';
import { clearSpotlightsOfOthers, spotlightCellsOn } from './spotlight.ts';
import { hazardArmorOf, hazardFromAttrs, hazardMoveOf } from './hazard.ts';
import { reconCellsOn } from './recon.ts';
import { memoByState, memoTable } from './memo.ts';
import { hashPick, fnv1a, keyDropRollRand } from './rng.ts';
import { combatTargetOf, isActiveCity, isCityUnit, sameTeam, skillsOf } from './query.ts';
import { abilityGrantedSkills } from './containment/common/skill-grant-hook.ts';
export { isActiveCity, sameTeam } from './query.ts';
export { cityTiles, seatsOf };
import { auditSkillDecls, effectHandlerOf, implOf, skillDeclOf } from './skill-decl.ts';
import type { SkillApi, SkillCtx, SkillHandler } from './skill-hooks.ts';
import {
  distance, 
  underConstruction, 
  footprintOf, 
  coversTile, 
  tilesOfUnit,
  distToUnit,
  distBetweenUnits,
  tileAtOn,
  inBoundsOn,
  xyOn,
} from './query.ts';
// 老调用点从 `rules.ts` 引 `tileAtOn`；实现只有 query.ts 那一份。
export { tileAtOn, inBoundsOn } from './query.ts';
/** 旧名字，只给冻结的 AI 基线快照用（见 `query.ts` 里的说明）。新代码别用 */
export { tileAt } from './query.ts';
import { 
  auraSourcesOf, 
  auraBonusOf, 
  allyArmorPctOf,
  allyAtkPctOf,
  allyAuraOf,
  foeMovePctOf,
  foeMoveFlatOf,
  fearPenaltyOf, 
  hexWeakPctOf, 
  curseAuraPenaltyOf,
  fearSourcesOf, 
  hexSourcesOf, 
  curseSourcesOf
} from './auras.ts';

export type { SkillCtx, SkillHandler };
export {
  idx, 
  xyOf,
  inBounds, 
  distance, 
  underConstruction, 
  footprintOf, 
  coversTile, 
  tilesOfUnit,
  distToUnit,
  distBetweenUnits,
} from './query.ts';

// 四方向移动。不用八方向是为了让移动力有真实取舍，斜穿会削弱地形作用。
// （DIRS 现在定义在 ability-hooks.ts：扩展写能力时也要用它遍历四邻，
//   放在接口层两边都能拿到，不用各自抄一份。）

/**
 * 这一格是不是临水。
 *
 * 桥面也算"临水"：桥底下就是河，军营扎在桥头是有水可用的。
 * 做成对外导出的判断，是因为它不只是一条合法性检查——
 * 地图生成、AI 选址、界面高亮都要用同一套口径，各写一份必然走偏。
 */
export function adjacentToWater(
  s: GameState,
  x: number,
  y: number,
  /** 哪张图；不传 = 地球（老调用点一个都不用改） */
  board: BoardId = EARTH,
): boolean {
  return DIRS.some(([dx, dy]) => {
    const t = tileAtOn(s, board, x + dx, y + dy);
    if (!t) return false;
    // 临水就是临水，不分深浅：浅流踩得过去、深水只有船能进，
    // 但"挨着水"这件事对贸易、港口、造船位是一回事。
    // 浅流漏判过一次（农民站在渡口边上拿不到河运加成），和桥那次是同一类错。
    return WATER_TERRAINS.includes(t.terrain);
  });
}

/**
 * 把"邻里要求"归一成一个 `NearSpec`。
 *
 * 2026-12-04：老字段 `requiresWater` 的翻译搬去了 `save-migrate.ts`
 * （读档那一刻已经改成 `adjacent: { terrain: WATER_TERRAINS }`）。
 * 这里只剩 `adjacent` 一条路——以前是"两条路谁优先"，那正是同一件事
 * 有两个答案的来源。
 */
export function adjacentRequirementOf(
  def: UnitTypeDef,
): NearSpec | null {
  /* 选址要求由能力 `placement` 表达（数据仍在 `def.adjacent`）。 */
  if (!hasFlag(def, 'placement')) return null;
  if (!def.adjacent) return null;
  const terrain = def.adjacent.terrain ?? [];
  const unit = def.adjacent.unit ?? [];
  if (terrain.length === 0 && unit.length === 0) return null;
  return { terrain, unit, count: def.adjacent.count };
}

/**
 * 给界面/规则书用的一句话：`必须紧邻山脉或灵田`。
 *
 * 兵种名从外面传进来，是因为扩展兵种不在核心的 `UNIT_TYPES` 里——
 * 只有开局后的 `state.unitTypes` 才认得它们。
 */
export function adjacentRequirementText(
  def: UnitTypeDef,
  nameOf: (id: string) => string,
): string | null {
  const adj = adjacentRequirementOf(def);
  if (!adj) return null;
  const names = [
    ...(adj.terrain ?? []).map((t) => terrainNameOf(t)),
    ...(adj.unit ?? []).map(nameOf),
  ];
  return `必须紧邻${names.join('或')}`;
}

// ── 能力查找的"带实例"版本 ────────────────────────────
//
// ability-registry 的 hooksFor/hasFlag/stagedFor/aurasOf/canBeHealed 只吃 def，
// 但实例上可能动态挂了能力（如修士 rank 4 自动获得的「灵体道果」）。这一组
// helper 把"实例的 extraAbilities"合并进去，让规则层各处统一使用。
//
// 只在这些地方调用：手里**已经有 Unit 对象**时。手里只有 def 的场合
// （canStandAt / recruitSpawnCells / eggSpots 等"还没生成单位"的判定）
// 继续走原函数——那些地方的 extra 必然为空，合并也没意义。
/**
 * 这个单位**此刻**拥有的全部能力 id：永久附加 + 还没到期的临时能力。
 *
 * 2026-11-22 加：精灵女王的「林海」要给友军 5 回合的穿林 + 林地之主，
 * 而临时能力必须和永久能力走**同一条查询路径**——否则 AI 的估值、面板的
 * 显示、结算的判定会各自读一份，迟早出现"面板写着有、打起来没有"。
 */
/**
 * 某席位自己的「第几手」（`seatTurn`）；没有就按 0。
 *
 * 2026-12-18 第 8 节（C1~C4）：`tempAbilities.until` / `terrainPatches.until` /
 * `revealed.until` 这些「持续 N 回合」的东西**按持有者/施放者自己的回合数**算，
 * 不再用行动序号 `s.turn`。两人局里两者差不多（1 手 = 半轮），3 人局按自己回合
 * 才对应玩家理解的「轮到我的第几个回合」。
 */
function ownTurnOf(s: GameState, owner: PlayerId): number {
  return s.seatTurn?.[owner] ?? 0;
}

/**
 * 这个单位此刻的全部能力 id（兵种天赋 + `extraAbilities` + 未到期 `tempAbilities` + 生效中物品授予）。
 * 公开给 UI 用（面板的能力词条要显示「生物力场」这种后天挂上的能力）。
 */
export function unitAbilityIdsOf(s: GameState, u: Unit): string[] {
  return unitEffectiveAbilityIds(s, u);
}

/**
 * 这个单位此刻**真正生效**的能力 id：兵种自带（减去 `abilitiesOff` 屏蔽的先天）+ `abilitiesOf`。
 * （2026-12-25 上帝模式「能力管理」：先天也能删；删 = 进 abilitiesOff。）
 */
function unitEffectiveAbilityIds(s: GameState, u: Unit): string[] {
  const ids = abilitiesOf(s, u);
  const def = utype(s, u.type);
  const off = u.abilitiesOff;
  const out: string[] = [];
  for (const id of [...(def?.abilities ?? []), ...(ids ?? [])]) {
    if (out.includes(id)) continue;
    if (off && off.includes(id)) continue;
    out.push(id);
  }
  return out;
}

/**
 * 这个单位「此刻实际生效的后天能力」：`extraAbilities` + 未到期 `tempAbilities` + 生效中物品授予。
 *
 * 先天能力（兵种自带 `def.abilities`）不在返回值里——它们由各处 `[...(def.abilities ?? []), ...(ids ?? [])]`
 * 合并进来；**被上帝模式「能力管理」关掉的先天性**（`u.abilitiesOff`）在合并时过滤（见 `mergedAbilityIds`）。
 * `abilitiesOff` 也在本函数末尾过滤掉（罕见：后天 id 和先天同名时一并不算）。
 */
function abilitiesOf(s: GameState, u: Unit): string[] | undefined {
  const now = ownTurnOf(s, u.owner);
  const temps = (u.tempAbilities ?? []).filter((t) => t.until > now).flatMap((t) => t.ids);
  /* 背包里**生效中**的物品（`ItemDef.ability`）→ 它的那条能力
   * 算进单位的能力表；放下 / 拿走 / 用完 → 不再生效 → 自动不在表里。
   * （以前是 `grantsAbility` 隐式列表 删掉换成这条。） */
  const items = itemActiveAbilityIdsOf(s, u);
  if (temps.length === 0 && items.length === 0) return u.extraAbilities;
  return [...(u.extraAbilities ?? []), ...temps, ...items];
}

/**
 * 这个单位此刻拥有的全部技能：兵种天赋 + `extraSkills`（`query.skillsOf`）
 * + **生效中能力带来的技能**（`AbilityDef.skills`，2026-12-22 甜味空气糖「生物力场」→「踏空」）。
 * 按 id 去重，天赋/已学的在前。
 */
function skillsOfUnit(s: GameState, u: Unit): SkillDef[] {
  const base = skillsOf(s, u);
  const ids = abilitiesOf(s, u);
  const def = utype(s, u.type);
  const grants: SkillDef[] = [];
  const seenIds = new Set(base.map((k) => k.id));
  const off = u.abilitiesOff;
  for (const id of new Set([...(def?.abilities ?? []), ...(ids ?? [])])) {
    if (off && off.includes(id)) continue;
    for (const sk of abilityGrantedSkills(id)) {
      if (seenIds.has(sk.id)) continue;
      seenIds.add(sk.id);
      grants.push(sk);
    }
  }
  return grants.length === 0 ? base : [...base, ...grants];
}

/** 给单位一组限时能力（`turns` 个**它自己的回合**后自动失效） */
export function grantTempAbility(s: GameState, u: Unit, ids: string[], turns: number): void {
  if (ids.length === 0) return;
  const until = ownTurnOf(s, u.owner) + Math.max(1, Math.round(turns));
  u.tempAbilities = [...(u.tempAbilities ?? []), { ids, until }];
}

/**
 * 把一片格子临时改成某种地形（`turns` 个回合后还原）。
 *
 * ── 2026-12-02 修：这里以前是**真 bug** ───────────────────────────────
 *
 * 旧注释说"只接受同一张图上的格子，调用方从 `c.view` 取坐标"，但实现写的是
 * `s.tiles` / `s.w`。而 `c.view` 可能是月球或空间站的投影——于是在月球上放
 * 「林海」，改的是**地球那一格**：月球毫无变化，地球却凭空长出一片林子，
 * 五回合后再被还原成"月球那格的地形"（可能根本不是地球那里的地形）。
 *
 * 根因是把"读投影"和"写真身"混用了。修法是**显式收一个 board**：
 * 读、写、记三处都用同一张图。
 */
/**
 * 「改地形前裁决」：某条机制要把 `(board,x,y)` 这格的地形
 * 从现在的改成 `to` 之前，先问这一格当前地形挂的地形能力（`TerrainAbilityHooks.terrainChange`）。
 *
 * 返回 `true` = **否决**这次改地形（这格保持原样）；`false`/`undefined` = 放行。
 * 深度比较写在能力自己的钩子里（`containment/common/abilities/anomaly-field.ts`），
 * 核心只负责问——和「状态施加前」「强制位移前」「死亡前」同一套。
 *
 * `sourceAbility`：是哪条能力在改（用来比深度；没来源按 0）。
 */
export function terrainChangeVeto(
  s: GameState,
  board: BoardId,
  x: number,
  y: number,
  to: Terrain,
  sourceAbility?: string,
): boolean {
  const t = tileAtOn(s, board, x, y);
  if (!t) return false;
  const verdict = runTerrainAbilityTerrainChange(
    { state: s, terrain: t.terrain, board, x, y, to, sourceAbility },
    (tid) => terrainRecordOf(tid).abilities ?? [],
  );
  return verdict === true;
}

/**
 * 改一格地形（带上面的「改地形前裁决」）。返回是否真的改了。
 * 把关卡事件/地形工具/扩展里所有「把某一格改成另一种地形」都收到这里。
 */
export function changeTerrain(
  s: GameState,
  board: BoardId,
  x: number,
  y: number,
  to: Terrain,
  sourceAbility?: string,
): boolean {
  const tile = tileAtOn(s, board, x, y);
  if (!tile || tile.terrain === to) return false;
  if (terrainChangeVeto(s, board, x, y, to, sourceAbility)) return false;
  setBoardTile(boardOf(s, board), idxOn(s, board, x, y), { ...tile, terrain: to });
  return true;
}

export function patchTerrain(
  s: GameState,
  board: BoardId,
  cells: Array<{ x: number; y: number }>,
  terrain: Terrain,
  turns: number,
  /** 谁的回合数（施法者席位）；不传 = 当前行动方（`s.current`） */
  owner?: PlayerId,
  /** 是哪条能力在改地形（异常场比深度用；不传按 0） */
  sourceAbility?: string,
): number {
  // 2026-12-18 第 8 节（C2）：「持续 N 回合」按**施放者自己的回合数**（seatTurn）算
  const until = ownTurnOf(s, owner ?? s.current) + Math.max(1, Math.round(turns));
  const patch = (s.terrainPatches ??= []);
  let changed = 0;
  for (const { x, y } of cells) {
    const t = tileAtOn(s, board, x, y);
    if (!t) continue;
    if (t.terrain === terrain) continue;
    /*
     * **结构不是地形**：城格和桥面一律不动（2026-11-22 修正）。
     *
     * 它们不是"一片地长什么样"，而是"这里有一座城/一座桥"：
     *   · 城格被改成森林、`cityId` 被清掉之后，还原时那个 id 是补不回来的——
     *     等于这座城永久少一格（`cityTiles`、兵额、驻军全跟着错）；
     *   · 桥面改成森林，那 5 回合里桥就不是桥了；更糟的是这期间桥被打掉，
     *     到期会把 `'bridge'` 又写回去，凭空长出一段没有桥的桥面。
     * 所以判据放在这里，而不是让每个扩展各自记得避开。
     */
    if (t.terrain === 'city' || bridgeAt(t)) continue;
    // 2026-12-22「异常场」：这格地形挂着异常场、且它比施放方更深 → 拒绝改这一格
    if (terrainChangeVeto(s, board, x, y, terrain, sourceAbility)) continue;
    // board 只在地球以外的图才写进记录：老存档/地球那条路一个字节都不变
    const who = owner ?? s.current;
    patch.push(board === EARTH ? { x, y, from: t.terrain, until, owner: who } : { x, y, board, from: t.terrain, until, owner: who });
    setBoardTile(boardOf(s, board), idxOn(s, board, x, y), { ...t, terrain });
    changed += 1;
  }
  return changed;
}

/** 回收到期的临时地形与临时能力（每回合开始时跑一次） */
function expireTemps(s: GameState): void {
  if (s.terrainPatches?.length) {
    const keep = [];
    for (const p of s.terrainPatches) {
      // 2026-12-18 第 8 节（C2）：按**施放者自己的回合数**判到期（老记录没 owner → 当成当前行动方）
      const now = ownTurnOf(s, p.owner ?? s.current);
      if (p.until > now) {
        keep.push(p);
        continue;
      }
      // 记录里没写 board 的就是地球（老存档、以及绝大多数普通对局）
      const board = p.board ?? EARTH;
      const t = tileAtOn(s, board, p.x, p.y);
      if (t) setBoardTile(boardOf(s, board), idxOn(s, board, p.x, p.y), { ...t, terrain: p.from });
    }
    s.terrainPatches = keep;
  }
  for (const u of s.units) {
    if (!u.tempAbilities?.length) continue;
    // 按**这个单位自己的回合数**判到期（同 C1）
    const live = u.tempAbilities.filter((t) => t.until > ownTurnOf(s, u.owner));
    if (live.length === 0) delete u.tempAbilities;
    else u.tempAbilities = live;
  }
}

function hooksOfUnit(s: GameState, u: Unit): AbilityHooks[] {
  return hooksFor(undefined, unitEffectiveAbilityIds(s, u));
}
function stagedOfUnit<C>(s: GameState, u: Unit, key: StagedKey): Staged<C>[] {
  return stagedFor<C>(undefined, key, unitEffectiveAbilityIds(s, u));
}
/** 即便净伤害为零也会执行 onStrike。onHit 只在实际造成伤害时触发。 */
export function hasStrikeEffect(s: GameState, u: Unit): boolean {
  return stagedOfUnit<StrikeCtx>(s, u, 'onStrike').length > 0;
}
function hasAbilityOn(s: GameState, u: Unit, id: string): boolean {
  return hasAbilityIn(undefined, id, unitEffectiveAbilityIds(s, u));
}
/** 单位身上可能有的"标记"。兵种能力能给，状态也能临时给（见 StatusDef.grantsFlags） */
type FlagName = 'passThrough' | 'crossesWater' | 'airLayer' | 'immuneSplash' | 'noCounter' | 'terrainPhase' | 'amphibious' | 'leapTerrain' | 'blocksVision' | 'reactionShot' | 'carryHold' | 'carryDeck' | 'carrierCapable' | 'carrierDeck' | 'terrainIncome' | 'camp' | 'placement' | 'bridge' | 'navalSurface' | 'navalUnderwater' | 'hero' | 'hatch' | 'fuse' | 'obstacle' | 'decays' | 'swordCultivator' | 'bodyCultivator' | 'bloodCultivator' | 'soulCultivator' | 'mineMountainBonus' | 'produceNear' | 'builder' | 'crush';

function hasFlagOn(s: GameState, u: Unit, flag: FlagName): boolean {
  if (hasFlag(utype(s, u.type), flag, abilitiesOf(s, u))) return true;
  /*
   * 状态也能临时给一个标记（圣旗给「阵列」就是这么来的）。
   *
   * 2026-12-04：收在这一个函数里，而不是在调用点各写一遍。
   * 以前 `immuneSplash` 有两个来源（兵种能力、`Unit.buff`），
   * 每个来源各写一处，加第三种就要改三个地方。
   */
  return statusGrantsFlag(s, u, flag);
}
function canBeHealedOn(s: GameState, u: Unit): boolean {
  return canBeHealed(utype(s, u.type), abilitiesOf(s, u));
}

/**
 * 注入给能力实现的那套工具。
 *
 * 扩展里的能力**不 import rules**：一是会形成运行时循环依赖（rules → 扩展 → rules），
 * 二是扩展一旦能手抓内核，它就会开始依赖内核内部细节，"写在扩展里"就只剩个位置。
 * 所以内核把自己的能力整理成这张小接口递过去，扩展只认这张接口。
 *
 * 导出它只为"让测试和工具直接走同一条路"（比如验证自定义状态贴得上去）。
 * 扩展仍然应该用注入的 `c.api`，不要 import 这张表——那会绕开注入约定，
 * 也把扩展绑死在这个文件上。
 */
export const abilityApi: AbilityApi = {
  utype,
  // 扩展侧签名是 (s, board, x, y)：查格子必须先说哪张图
  tileAt: (s, board, x, y) => tileAtOn(s, board, x, y),
  distance,
  strikeDistance,
  canStandAt: (s, board, x, y, type, opts) => canStandAt(s, x, y, type, opts, board),
  standTest: (s, board, type) => {
    const opts = { occupied: indexOccupants(s, board, boardOf(s, board)) };
    return (x, y) => canStandAt(s, x, y, type, opts, board);
  },
  canSiegeAt: (s, attacker, city, x, y) => canSiegeAt(s, attacker, city, x, y),
  freeNeighbor,
  // 所有"凭空出现"的单位都从这条路走（召唤 / 分裂 / 孵化 / 裂殖 / 聚合）。
  // 在这里统一打标记，比让五个调用点各自记得打要可靠。
  //
  // `board`：出生在哪张图上，不传 = 地球。**在别的图上施法时必须传**，
  // 否则会在同样的坐标上凭空多出一个地球单位（月面幽灵）。
  spawn: (s, owner, type, x, y, board, source, sourceAbility) => {
    /*
     * 生成单位前的信息深度裁决（2026-12-24）：这一格被现实稳定光环覆盖时，
     * 来源深度 < 100 的生成被无效化（不生成）。
     */
    if (rejectSpawnGate(s, owner, type, x, y, board, sourceAbility)) return;
    const u = makeUnit(s, owner, type, x, y, board);
    u.summoned = true;
    s.units.push(u);
    // 出场钩子（2026-12-17）：扩展在单位生成的那一刻定美术/打标记
    fireUnitSpawned(s, u);
    /* 「世界事件：种类数新高」（R4 / D3「常态」用，2026-12-24 晚加）：生成完立刻看一次 */
    notifyKindsIfNew(s, owner);
    // 只有显式标了 `'external'` 的才是"从外部进来的"（螺旋路放出来的收容物）
    if (source === 'external') fireExternalEnter(s, 'unit', type, { board: board ?? EARTH, x, y });
  },
  tileOf: (s, u) => tileUnder(s, u),
  /**
   * 找空地 + 生成，一步做完。
   *
   * 分成 `freeNeighbor` + `spawn` 两步写的时候，落点和出生点各算各的：
   * 前者默认按地球找空地，后者默认生在地球——在月面上就会得到
   * "月球找的空地、地球多的人"。合成一个函数之后，两个坐标由同一个单位决定。
   */
  spawnNear: (s, owner, type, near, sourceAbility) => {
    const view = boardStateOf(s, near);
    const spot = freeNeighbor(view, near, type);
    if (!spot) return null;
    const board = boardIdOf(near);
    /* 生成单位前的信息深度裁决（2026-12-24）：这一格被现实稳定光环覆盖 → 深度 < 锚当前深度的生成无效化 */
    if (rejectSpawnGate(s, owner, type, spot.x, spot.y, board, sourceAbility)) return null;
    const u = makeUnit(s, owner, type, spot.x, spot.y, board);
    u.summoned = true;
    s.units.push(u);
    return u;
  },
  drown: (s, u) => {
    drownUnit(s, u, false);
    return u.hp > 0;
  },
  grantTempAbility: (s, u, ids, turns) => grantTempAbility(s, u, ids, turns),
  patchTerrain: (s, board, cells, terrain, turns, owner, sourceAbility) => patchTerrain(s, board, cells, terrain, turns, owner, sourceAbility),
  changeTerrain: (s, board, x, y, to, sourceAbility) => changeTerrain(s, board, x, y, to, sourceAbility),
  /**
   * 往某格放一件**具体物品**（写 `state.drops`；2026-12-24 晚加，和 `spawn` 对称）。
   * 先过「生成物品前裁决」（`rejectItemSpawnGate`）：这一格被现实稳定光环覆盖且来源深度在 (0, 锚当前深度) → 放不下来。
   */
  spawnItem: (s, x, y, board, fromType, opts) => {
    if (rejectItemSpawnGate(s, x, y, board, opts?.sourceAbility)) return false;
    s.drops = s.drops ?? [];
    s.drops.push({
      x, y,
      ...(board && board !== EARTH ? { board } : {}),
      fromType,
      ...(opts?.left !== undefined ? { left: opts.left } : {}),
    } as never);
    /* 物品落地通知（核心→扩展）；只对 `item:<id>` 这类具体物品吹哨 */
    if (typeof fromType === 'string' && fromType.startsWith('item:')) {
      fireItemDropped(s, x, y, board ?? EARTH, fromType.slice('item:'.length));
    }
    return true;
  },
  pushLog,
  citiesOf,
  distToCity,
  cityName,
  hashPick,
  hasAbility: (s, u, id) => hasAbilityOn(s, u, id),
  ammoOf: (s, u) => ammoOf(utype(s, u.type)),
  canBeHealed: (s, u) => canBeHealed(utype(s, u.type), abilitiesOf(s, u)), 
  /*
   * 2026-12-04（`docs/PLAN-T3-PUTSTATUS-STATE.md` 第 1 步）：签名补上了 `s`，
   * 于是扩展贴状态也能判兵种的能力等级免疫——以前这里只有"挡负面"那一半。
   *
   * ⚠️ **参数个数必须照着签名写**（`(s, target, key, turns)`），不许省成 3 个装进
   * `arguments` 里再猜。原因：`AbilityApi` 是**结构类型**，给它加一个前置必填参数
   * 时，旧的 3 参调用**不会被 tsc 拦住**——`(me, 'test-farsight', 2)` 会被当成
   * `(s = 单位, target = 'test-farsight', key = 2, turns = undefined)`，
   * 运行时全部错位、状态名变成「2」，而且不报错。实测就是这条淹掉了 3 个用例。
   *
   * 所以这里把 4 个形参老老实实写出来，**并逐个校验类型**：`s` 得是对象、
   * `target` 得是对象、`key` 得是字符串。少传 `s` 时这四个值会整体左移一格，
   * 校验当场就能发现。**不要写成三个参数 + `arguments` 去猜**——那是把
   * 类型系统关掉了之后再手写一遍。
   */
  putStatus: (s, target, key, turns, source, sourceAbility) => {
    /*
     * ── 形参校验（不是兜底，永久留着）──────────────────────────
     *
     * 少传 `s` 的调用不会被 tsc 拦住（见上面那段），所以只能在运行时认。
     * 认出之后**抛错**，不静默退回老路径：错位之后连"没生效"都看不出来，
     * 用户的口径是「静默失效比报错难查」。
     */
    if (s == null || typeof target !== 'object' || target === null || typeof key !== 'string') {
      throw new Error(
        `abilityApi.putStatus 调用方式不对：签名是 (state, target, key, turns)，`
        + `实际收到 s=${String(s)}, target=${String(target)}, key=${String(key)}。`
        + `旧的三参写法 (target, key, turns) 会被当成 (s, target, key) 而全部错位。`,
      );
    }
    return putStatusOn(s, target, key, turns, source, sourceAbility);
  },
  addBurnLayer: (target) => addStatusLayer((target.status ??= {}), 'burn') ?? 0,
  hurt: (s, target, amount, opts) => {
    hurtUnit(s, target, amount, opts);
  },
  hurtPhysical: (s, target, amount, opts) => hurtPhysical(s, target, amount, opts),
  convert: (s, unit, owner, logText, mind) => convertUnit(s, unit, owner, logText, mind),
  occupiedByOther: (s, u, x, y) => occupiedByOther(s, u, x, y),
  maxHpOf: (s, u) => maxHpOf(s, u),
  computeDamage: (s, attacker, defender, isCounter) => computeDamage(s, attacker, defender, isCounter),
  effectiveStats: (s, u) => effectiveStats(s, u),
  splashRadiusOf: (s, u) => splashRadiusOf(s, u),
  attacksPerTurn: (s, u) => attacksPerTurn(s, u),
  killUnit: (s, victim, killer, logText) => killUnit(s, victim, killer, logText),
  destroyCity: (s, city, attackerOwner) => destroyCity(s, city, attackerOwner),
  hurtCity,
  sameTeam,
  noteHeat: (s, x, y, board) => {
    // 只记地球：格号在两张图上会撞（见 ability-hooks 的说明）
    if (board && board !== EARTH) return;
    noteHeatCell(s, x, y);
  },
  unitLayer,
  isAirborne: (s, u) => isAirborne(s, u),
  // 扩展侧签名是 (s, board, x, y)：按图筛，别把别的图上同坐标的人算进来
  unitsAt: (s, board, x, y) => unitsAtOn(s, board, x, y),
  movePower: (s, u) => movePower(s, u),
  /*
   * 中途加席位的统一入口（2026-12-18 第 2 步）。
   * 扩展 / 能力 / 关卡事件 / 上帝模式……都调这一个——别各自往 `s.seats` 里 push。
   * 走规则层的 `addSeat`（同一个函数，行为一致）。
   */
  addSeat: (s, init) => addSeat(s, init),
  /*
   * 收容物"认领自己的独立席位"（2026-12-18 · 第 3.3 步）。
   * 收容扩展的 onUnitSpawned 调它：一只收容物生成时找 `@<兵种>` 这个席位，
   * 没有就 addSeat 开一个，然后把它的 owner 改成这个席位。幂等（custom 里记着）。
   */
  adoptContainmentSeat: (s, unit, name, seatKey, color) => adoptContainmentSeat(s, unit, name, seatKey, color),
  /* 拿掉一个席位（2026-12-20）：海鳗记忆修改光环新建的空阵营靠它清理 */
  removeSeat: (s, id) => removeSeat(s, id),
  /*
   * 对局中途开关世界规则（2026-12-20 R2 / D 步）：和 `applyAction(TOGGLE_RULE)` 同一条规则。
   * 只有能力/收容物钩子拿得到这个 api（普通单位没有路径），开关权威在规则层。
   * 返回是否真的改了（幂等 no-op 返回 false）。
   */
  setRuleOn: (s, ruleId, on, by) => {
    const plan = planToggleRule(s.config.expansionIds, ruleId, on);
    if (!plan.ok || !plan.changed) return false;
    return doToggleRule(s, ruleId, on, by).ok;
  },
  /*
   * 把一样"未进场"的收容物从外部带进这一局：
   *   · 世界规则 → 走 `setRuleOn` 打开它，再通知 `onRuleEnteredFromOutside`；
   *   · 其余四类 → 调各扩展的 `on*EnteredFromOutside`（收容物自己决定放哪、归谁），
   *     没人认领时才按默认落一个（见 `fireExternalEnter`）。
   */
  releaseIntoMatch: (s, kind, id, opts) => fireExternalEnter(s, kind, id, opts?.at, opts?.by, opts?.sourceAbility),
  /*
   * 造一个"完全相同的复制品"（2026-12-25 · 异空间收容物「曲速泡」用）：
   * 原单位的全部字段（血、装备、能力、状态、行动状态、custom）原样抄一份，
   * 只换 id、换位置（落点被别的单位占着就不能放 → 返回 null）。
   * `source` / `sourceAbility` 走和 `spawn` 同一个「生成前裁决」（现实稳定光环可挡）。
   * 新单位算「内部生成」（不触发 `onUnitEnteredFromOutside`）。
   */
  cloneUnit: (s, source, to, sourceAbility) => cloneUnit(s, source, to, sourceAbility),
  /*
   * 2026-12-27：单兵 AI 的可达格（距离场）——走 `searchMovement`，按单位所在图、按地形步耗
   * （浅流 2 步、水阻挡、坡道加价……）算，和界面高亮/规则判定是同一把尺子。
   * 扩展里的 handler 用 `c.api.reachableTilesOn(c.state, c.unit)` 拿，不要自己写 BFS。
   */
  reachableTilesOn: (s, unit) => searchMovement(s, unit),
};

/**
 * 「外部纳入」统一通知：把一样收容物从外部带进这一局。
 *
 * 做到两件事：① 把对应类的 `on*EnteredFromOutside` 钩子按 `activeExpansions(s)` 顺序调一遍
 * （收容物自己在钩子里落地）；② 若没有任何扩展认领（没有钩子真落了地），按默认规则落：
 *   单位 → 在 `at` 或地图中心找空格 `spawn(..., 'external')`；物品 → `state.drops` 一条
 *   `item:<id>`；地形 → 改 `at` 那格；世界规则 → `setRuleOn`。
 * 返回是否真的放出去了。
 */
export function fireExternalEnter(
  s: GameState,
  kind: ExternalKind,
  id: string,
  at?: { board?: BoardId; x: number; y: number },
  by?: PlayerId | null,
  sourceAbility?: string,
): boolean {
  const ctx = { state: s, api: abilityApi, kind, id, by: by ?? null, at, sourceAbility } as const;
  let handled = false;
  // 规则类在调钩子前先打开（setRuleOn 有它自己的规则校验）；其余让钩子自己动手
  if (kind === 'rule') {
    const opened = abilityApi.setRuleOn(s, id, true, by ?? s.current);
    if (!opened) return false;
  }
  const hookOf = EXTERNAL_HOOK_OF_KIND[kind];
  for (const e of activeExpansions(s)) {
    // 查表：`EXTERNAL_HOOK_OF_KIND` 只有类别清单，这张钩子表是 `ExpansionHooks` 的键
    const h = (e.hooks as Record<string, ((c: typeof ctx) => boolean | void) | undefined>)[hookOf];
    if (!h) continue;
    const res = h({ ...ctx });
    if (res === true) handled = true;
  }
  if (handled) return true;
  // 默认落地（没人认领时）——兜底保证"放出去的东西真的在场"
  if (kind === 'rule') return true; // setRuleOn 已经生效
  const x = at?.x ?? Math.floor(boardOf(s, at?.board ?? EARTH).w / 2);
  const y = at?.y ?? Math.floor(boardOf(s, at?.board ?? EARTH).h / 2);
  if (kind === 'unit') {
    // 放出来 = 进场：兵种表里还没有它（未进场的收容物），先从引擎的定义里补进本局 `unitTypes`，
    // 否则 `makeUnit → utype` 会抛「本局没有兵种」。找不到定义就放不了。
    if (!s.unitTypes[id]) {
      let def: UnitTypeDef | undefined;
      for (const e of EXPANSIONS) {
        def = (e.units ?? []).find((u) => u.id === id);
        if (def) break;
        for (const r of e.subRules ?? []) {
          def = (r.units ?? []).find((u) => u.id === id);
          if (def) break;
        }
        if (def) break;
      }
      if (!def) return false;
      s.unitTypes[id] = { ...def };
    }
    /* 默认落点也要过「生成单位前裁决」（2026-12-24 晚：三种召唤都带来源能力） */
    if (rejectSpawnGate(s, (by ?? s.current) as PlayerId, id, x, y, at?.board ?? EARTH, sourceAbility)) return false;
    const u = makeUnit(s, (by ?? s.current) as PlayerId, id, x, y, at?.board ?? EARTH);
    u.summoned = true;
    s.units.push(u);
    fireUnitSpawned(s, u);
    return true;
  }
  if (kind === 'item') {
    /* 默认落点也要过「生成物品前裁决」 */
    if (rejectItemSpawnGate(s, x, y, at?.board, sourceAbility)) return false;
    s.drops = s.drops ?? [];
    s.drops.push({ x, y, ...(at?.board ? { board: at.board } : {}), fromType: `item:${id}` });
    return true;
  }
  if (kind === 'terrain') {
    // 外部纳入地形也过「改地形前裁决」（异常场可挡）；带上来源能力（2026-12-24 晚）
    return changeTerrain(s, at?.board ?? EARTH, x, y, id as Terrain, sourceAbility);
  }
  if (kind === 'ability') {
    // 默认：挂到 `at` 那格上的一个地面单位（谁站那格就挂给谁）
    const tgt = s.units.find((u) => u.hp > 0 && coversTile(s, u, x, y));
    if (!tgt) return false;
    const list = tgt.extraAbilities ?? [];
    if (!list.includes(id)) tgt.extraAbilities = [...list, id];
    return true;
  }
  // `space`：没人认领（没有扩展挂 `onSpaceEnteredFromOutside`）→ 放不出去（返回 false），
  // 由收容物自己建图；核心不替扩展凭空造一张图。
  return false;
}

/**
 * 单位出场通知（2026-12-17）：`api.spawn` 与上帝模式 `placeUnit` 等处调用。
 * 扩展的 `onUnitSpawned` 钩子在这里拿得到刚生成的单位。
 *
 * **幂等**：一个单位只通知一次（标记 `custom['unit:spawned']`）。
 * 多处会调（api.spawn / 补触发扫描），没有这个标记会重复触发。
 */
function fireUnitSpawned(s: GameState, unit: Unit): void {
  const c = (unit.custom ??= {});
  if (c['unit:spawned'] === true) return;
  c['unit:spawned'] = true;
  for (const e of activeExpansions(s)) {
    e.hooks.onUnitSpawned?.({ state: s, unit, api: abilityApi });
  }
}

/**
 * 把「还没通知过出场的单位」补通知一遍（2026-12-18，收口）。
 *
 * 背景（用户报的）：`onUnitSpawned` 是「单位第一次出现在场上时」的钩子，但以前只有
 * `api.spawn` / 上帝摆兵这几条路会调它。**关卡摆兵（`makeDeployedUnit`）、事件刷兵、
 * 招募、孵化、肉鸽刷兵**等一堆出口都是直接 `s.units.push(...)`，钩子从来没响——
 * 表现就是「关卡里摆的雕像没有美术贴图（还是汉字小卡片）」——因为收容的美术初始化
 * 和「给自己开席位」都挂在 `onUnitSpawned` 上。
 *
 * 收口办法：**不逐处加调用**，而是每步扫一遍 `s.units`——凡是还没打过「已出场」标记的
 * 单位，都补触发一次（幂等：标记挂在单位自己的 `custom['unit:spawned']` 上）。
 * 这样无论哪个出口、哪条路径产出的单位，最终都会被通知到。
 */
export function fireUnitSpawnedForNew(s: GameState): void {
  for (const u of s.units) {
    const c = (u.custom ??= {});
    if (c['unit:spawned'] === true) continue;
    fireUnitSpawned(s, u);
  }
}

/**
 * 物品落地通知（2027-01-01）：一件具体物品（`item:<id>`）刚被放到 `state.drops` 里的那一刻。
 *
 * 扩展的 `onItemDropped` 钩子在这里拿得到位置和物品 id。可以改 `state`（例如把刚
 * 放下的那条 drop 从 `state.drops` 里摘掉、收进某个背包或销毁）——所以调用方在
 * `fireItemDropped` 之后不要再用「刚才 push 进去的那条是不是还在」做判断。
 *
 * 触发器只在「物品落地」这三条路：`dropItemAction`（放下）、`dropItemsOnDeath`（阵亡掉落）、
 * `api.spawnItem`（外部放物品）。核心只发通知，**不认识任何具体扩展**。
 */
export function fireItemDropped(s: GameState, x: number, y: number, board: BoardId, itemId: string): void {
  for (const e of activeExpansions(s)) {
    e.hooks.onItemDropped?.({ state: s, x, y, board, itemId });
  }
}

/**
 * 收容物单位"认领它自己的席位"（2026-12-18 · 席位与回合流转 第 3.3 步）。
 *
 * 为什么要有这一步：收容物（雕像 / 蜡像 / 恐怖老人 / 不灭孽蜥）**不该挂在某个玩家名下**。
 * 以前它们挂在 A/B 名下时，只能靠 `uncontrolled`（不听玩家命令）+ `canHitAllies`（能打自己人）
 * 两样补丁撑出"非中立的中立"；同一只收容物的两只单位挂在同一席位又会天然互打。
 * 2026-12-19 两个补丁都删了，全靠各自的独立席位。
 *
 * 现在：**每种收容物各占一个自己的席位**（席位 id = `@<兵种 id>`，如 `@statue`）。
 *   · 一只收容物生成时：找有没有自己的席位（找 `@<type>`），没有就 `addSeat` 开一个；
 *     然后把它的 `owner` 改成这个席位——同一只收容物在同一席位 = 同队 → 天然不互打；
 *     别的席位（玩家、别的收容物）= 不同队 → 天然互打。
 *   · 席位不给城、不产兵（空席，`nextSeat` 会跳过空壳）。
 *
 * 这是**幂等**的：同一只单位只认一次席（`custom['containment:seat']` 记下来），
 * 后面 `fireUnitSpawnedForNew` 每步重扫也不会再改。
 *
 * 返回它认领到的席位（失败时保持原 owner 并返回 null）。
 */
export function adoptContainmentSeat(s: GameState, unit: Unit, name?: string, seatKey?: string, color?: string): PlayerId | null {
  const c = (unit.custom ??= {});
  if (typeof c['containment:seat'] === 'string') {
    markContainmentSeat(s, c['containment:seat'] as PlayerId);
    return c['containment:seat'] as PlayerId;
  }
  const seatId = seatKey ?? `@${unit.type}`;
  let seat = seatsOf(s).find((p) => p === seatId);
  if (!seat) {
    try {
      const r = addSeat(s, {
        id: seatId,
        controller: { kind: 'ai' },
        priority: -1,
        team: seatId,
        name: name ?? nameOfUnitType(s, unit.type),
        color,
      });
      seat = r.seat;
    } catch {
      return null;
    }
  }
  markContainmentSeat(s, seat);
  unit.owner = seat;
  c['containment:seat'] = seat;
  return seat;
}

/** 给收容物席位打标记（2026-12-20 用户定）：`seat.custom['containment:seat'] = true`。
 *  记忆修改光环按席位自己报的标记跳过收容物阵营（不再硬编码"哪些阵营是收容物"）。 */
function markContainmentSeat(s: GameState, seatId: PlayerId): void {
  const seat = s.seats?.find((x) => x.id === seatId);
  if (!seat) return;
  if (seat.custom?.['containment:seat'] === true) return;
  seat.custom = { ...(seat.custom ?? {}), 'containment:seat': true };
}

function nameOfUnitType(s: GameState, type: string): string {
  return s.unitTypes[type]?.name ?? type;
}


const skillApi: SkillApi = {
  ...abilityApi,
  freeSpotWithin,
  makeUnit,
  recruitCost,
  recruitResCost,
  sweepDead,
  splashVictims: (s, c) => splashVictims(s, c.attacker, c.rect, {
    hit: c.hit,
    excludeIds: c.excludeIds,
    onBoard: c.onBoard,
    radius: c.radius,
  }),
  // 和攻城/普攻同一个算式（第三条腿：不给伤害计算再开一条路）
  strikeDamage: (s, attacker, target, splash = false) =>
    strikeDamage(s, attacker, target, undefined, undefined, splash),
  // 技能打出的实际伤害 → 走和普攻同一个"造成伤害"通知（修真战斗历练等挂在这里）
  dealDamage: notifyDealDamage,
};

/**
 * 这一次伤害要不要换个人接（守御阵）。
 *
 * 只取**一个**答案：第一个返回非空、且合法的接替者就定下来，之后不再追问。
 * 这条约束是防死循环的——A 转给 B、B 又转回 A 的话，这一下永远落不到地上。
 *
 * 三层合法性检查都是给扩展兜底的，扩展自己不用防：
 * 接替者不能是原目标（等于没转）、不能已经倒下、必须在册。
 */
function redirectOf(s: GameState, victim: Unit, amount: number, source: Unit | undefined): Unit | null {
  for (const e of activeExpansions(s)) {
    const taker = e.hooks.redirectDamage?.({ state: s, victim, amount, source });
    if (!taker) continue;
    if (taker.id === victim.id) continue;
    if (taker.hp <= 0) continue;
    if (!s.units.some((u) => u.id === taker.id)) continue;
    return taker;
  }
  return null;
}

/**
 * 全引擎唯一的"扣血"出口。
 *
 * 以前 `hp -= dmg` 散在八处（普攻、溅射、反击、塔反应射击、地雷、技能直伤……），
 * 于是任何"对伤害本身做手脚"的规则——转移、减伤、护盾——都得改八遍，
 * 漏一处就是"普攻挡得住、溅射挡不住"这种半生效的 bug。
 *
 * 顺序是三件事，不能换：
 *   1. 问钩子由谁接（`redirectDamage`）；
 *   2. 扣血，然后跑受伤者的 `onDamaged`（守御阵在这里吸守阵修士的血补自己）；
 *   3. **最后**才判死——所以被打成 −5 但吸回来 9 点的单位能活下来。
 *
 * 返回值是"实际承受者"，调用方要按它写战报（转移之后挨打的不是原来那个人）。
 */
/**
 * 一条伤害流水。只在跑批/体检时记，正常对局里一条都不会产生。
 *
 * 为什么要这个东西：`balance-report` 是按"动作前后血量差"归因的，只有 ATTACK
 * 那一步才算账。反应射击发生在 MOVE / 下船 / 召唤这些动作里，血量差分根本
 * 看不见它——一座塔打出成吨伤害，统计上照样是 0。与其到处改归因逻辑，
 * 不如在**唯一的伤害出口**留一条流水，跑批时把它抽干。
 */
export interface DamageEvent {
  srcId: string;
  srcType: string;
  dstId: string;
  dstType: string;
  /** 真正掉的血（额外生命吸收掉的那部分不算） */
  amount: number;
  /** 出手方式：`attack` / `react` / ……没标的一律算 `attack` */
  kind: string;
  lethal: boolean;
}

let damageLedger: DamageEvent[] | null = null;

/** 单次本地结算的表现信息。可选，既不写入局面也不随房间快照发送。 */
export interface ActionTrace {
  weapon?: string;
  countered?: boolean;
  volleys?: Array<{
    sourceId: string;
    targetId: string;
    board: BoardId;
    x: number;
    y: number;
    splash: boolean;
    defeated: boolean;
  }>;
}

// 绑定正在结算的副本，把嵌套模拟、预览及其他对局隔开。常规 AI 搜索和服务端不订阅。
const actionTraces = new WeakMap<GameState, ActionTrace>();

function recordVolley(trace: ActionTrace, source: Unit, target: Unit, splash: boolean): void {
  (trace.volleys ??= []).push({
    sourceId: source.id,
    targetId: target.id,
    board: boardIdOf(target),
    x: target.x,
    y: target.y,
    splash,
    defeated: target.hp <= 0,
  });
}


/** 开始记伤害流水（跑批脚本在开局前调一次） */
export function startDamageLedger(): void {
  damageLedger = [];
}

/** 取走并清空流水 */
export function drainDamageLedger(): DamageEvent[] {
  const out = damageLedger ?? [];
  damageLedger = [];
  return out;
}

function recordDamage(target: BoardUnit, amount: number, source?: Unit, kind = 'attack'): void {
  if (!damageLedger || !source || amount <= 0) return;
  damageLedger.push({
    srcId: source.id,
    srcType: source.type,
    dstId: target.id,
    dstType: isCityUnit(target) ? '__city__' : target.type,
    amount,
    kind,
    lethal: target.hp <= 0,
  });
}

function debitHealth(target: BoardUnit, amount: number): void {
  target.hp -= amount; // hp-exempt: 兵和城墙共用扣血入口
}

/**
 * 通知扩展"这一下真的打出了伤害"（2026-12-14）。
 *
 * 调用方：`doAttack`（主命中一次、每一下溅射各一次，**反击不调**）；
 * 以及技能自己打完伤害后经 `skillApi.dealDamage` 报上来（血祭、法术、剑气纵横…）。
 *
 * **打自己人不算战斗**：参战双方同一阵营（或者根本没换边——血祭抽友军）时不报。
 * 否则血祭抽死自家兵也能换历练。
 *
 * 为什么单独抽成一个函数而不是在调用点直接写 for：
 * 所有调用点必须长得一模一样，包括"damage <= 0 就跳过"这条判断——少写一次
 * 就是"溅射能攒历练、主伤害不能"这种没人查得出来的 bug。
 */
function notifyDealDamage(
  s: GameState,
  attacker: Unit,
  defender: Unit,
  damage: number,
  splash: boolean,
): void {
  if (damage <= 0) return;
  if (sameTeam(s, attacker.owner, defender.owner)) return;
  for (const e of activeExpansions(s)) {
    e.hooks.onDealDamage?.({ state: s, attacker, defender, damage, splash });
  }
}

function hurtUnit(
  s: GameState,
  target: Unit,
  amount: number,
  opts: {
    source?: Unit;
    logText?: string | ((dealt: number) => string);
    /** 跑批统计用的伤害标签（缺省 'attack'，反应射击是 'react'） */
    kind?: string;
    /**
     * **损耗**（attrition）：这一下是"血在自己掉"，不是"挨了一下打"
     * （维护费不足、中毒、灼烧、自损）。
     *
     * 它描述的是**伤害的性质**，不是某条能力的开关。现在读它的有两处，
     * 都是"只在真的挨打时才该发生"的规则：
     *   · 伤害转移（守御阵替友军挨刀）——没道理替人交维护费；
     *   · 受伤钩子（挨打反击、受击回血）——交税不该触发反击。
     *
     * 以后再加「护盾先吸收」「荆棘反伤」这类机制，读的是同一个标记，
     * 不必为每条能力各开一个后门。反过来说，如果哪天要让**某一条**防御
     * 只挡物理、不挡法术，那应该把伤害种类传进 `redirectDamage` 让防御方自己判，
     * 而不是在这里加第二个布尔。
     *
     * 另外它**仍然从这里走**：扣血、战报、致死清场只有一处。
     * 以前这几条路各自 `u.hp -=`，代价是战报口径不一、死了不算任何人杀的。
     */
    attrition?: boolean;
    /**
     * 这一下从哪条能力来（信息深度比较用：`onBeforeLoseHp` 的减伤挂钩子按它判要不要拦）。
     * 例：腐烂每回合掉血 = `'possession-mask-rot'`（深度 7）。不写 = 无来源（深度 0）。
     */
    sourceAbility?: string;
    /**
     * 这一下伤害的**来源名字**：单位名 / 技能名 / 状态名 / 地形名 /
     * 能力名 / 物品名 / 场名。不传 = 空名（不算「雷/电」之类按名字判的规则）。
     * 例：普攻 = 兵种名、掌心雷 = 技能名、灼烧 = 状态名、献祭池 = 地形名。
     */
    sourceName?: string;
    /**
     * 这一下是**魔法伤害**（2027-01-02 加）：调用方按自己扩展的口径标
     * （如邪龙王「陨卵」：暗属性魔法伤害）。核心不判谁该标——只把它记到
     * 这次致死伤害的账上，给 `magicKills` 判据判"是不是用魔法打死的"。
     */
    magical?: boolean;
  } = {},
): { victim: Unit; amount: number; redirected: boolean } {
  const dmg = Math.max(0, Math.round(amount));
  if (dmg <= 0) return { victim: target, amount: 0, redirected: false };

  /* 统一闸门：这一下伤害作用到 `target` 身上时，有没有谁把它**无效化**（信息深度裁决）。
   * 例：「绝对排斥动力装甲」深度 5000 → 深度 < 5000 的伤害（含普通攻击 0）直接无效化（掉 0 血）；
   * 内生损耗（`attrition`：中毒/腐烂/维护费）不走这一闸。 */
  if (rejectEffectGate(s, target, 'damage', opts.sourceAbility, opts.source, opts.attrition === true)) {
    return { victim: target, amount: 0, redirected: false };
  }

  const taker = opts.attrition ? null : redirectOf(s, target, dmg, opts.source);
  const victim = taker ?? target;
  const redirected = victim.id !== target.id;

  /*
   * 「装甲时代」的额外生命：先掉这一层，再掉血。
   *
   * 只在挨打的是装甲素体（有 `extraHp`）时生效——普通兵没有这个字段，
   * 这一整段对它们是零成本的。额度由模块给（`extraHpCap`），卸下模块会截断，
   * 所以这里不需要再判上限：`extraHp` 本身就不该超过额度。
   */
  let toHp = dmg;

  /*
   * 护盾层（扩展提供）：在扣血之前把伤害吃掉。
   *
   * 位置放在 `extraHp` 之前：护盾是"法术给的临时外层"，会比装甲模块更先挨打
   * ——玩家看到的是"盾先碎，然后才轮到装甲"。
   *
   * 和转移一样，**损耗不吃盾**（中毒、维护费是"血在自己掉"，盾挡不住）。
   */
  if (!opts.attrition) {
    for (const e of activeExpansions(s)) {
      if (!e.hooks.absorbDamage) continue;
      /* 2026-12-22「攻击不能减小伤害」（法棍）：攻方（source）是近战打过来的、且
       * 这条 absorb 的深度比攻方能力浅 → 这一下「吞伤害」被否决（伤害照原值扣）。
       * 深度由扩展在 `absorbDamageDepth` 里按 `victim` 报（不是包级一个数）。 */
      const absorbDepth = typeof e.hooks.absorbDamageDepth === 'function'
        ? e.hooks.absorbDamageDepth({ state: s, victim })
        : 0;
      if (opts.source && strikeDistance(s, opts.source, victim) <= 1
          && damageReduceGateInner(s, opts.source, victim, 'absorb', absorbDepth, toHp, toHp)) {
        continue;
      }
      const absorbed = e.hooks.absorbDamage({ state: s, victim, amount: toHp, source: opts.source });
      if (absorbed > 0) {
        toHp = Math.max(0, toHp - absorbed);
        if (toHp <= 0) break;
      }
    }
  }

  /*
   * 「即将掉血前」的减伤（甜味空气糖「生物力场」的「受到伤害时减少 10 点」）：
   * 在护盾/吸收之后、真正扣血之前问一次。每条减伤都要先和攻方的「不许减小伤害」
   * 能力按信息深度比一次（法棍 101 压得过生物力场 37）。
   * **内源损耗也问**（原来 `if (!opts.attrition)` 直接跳过）。
   * 上下文多带 `attrition` 与 `sourceAbility`：哪些减伤拦内源损耗、哪些不拦由扩展自己按
   * 「这一下是从哪来的（深度）」判（生物力场 37 > 腐烂 7 → 力场去减；法棍 101 只拦对攻方
   * 的减伤，不拦腐烂）。
   */
  for (const e of activeExpansions(s)) {
    if (!e.hooks.onBeforeLoseHp) continue;
    const cutDepth = typeof e.hooks.onBeforeLoseHpDepth === 'function'
      ? e.hooks.onBeforeLoseHpDepth({ state: s, victim })
      : 0;
    if (opts.source && strikeDistance(s, opts.source, victim) <= 1
        && damageReduceGateInner(s, opts.source, victim, 'damage', cutDepth, toHp, toHp)) {
      continue;
    }
    const cut = e.hooks.onBeforeLoseHp({
      state: s, victim, amount: toHp, source: opts.source,
      attrition: opts.attrition === true, sourceAbility: opts.sourceAbility,
      sourceName: opts.sourceName,
    });
    if (cut > 0) {
      toHp = Math.max(0, toHp - cut);
      if (toHp <= 0) break;
    }
  }

  if (extraHpOf(victim) > 0) {
    const absorb = Math.min(extraHpOf(victim), toHp);
    setExtraHp(victim, extraHpOf(victim) - absorb);
    toHp -= absorb;
  }
  debitHealth(victim, toHp);
  /* 这一下是魔法伤害的话，记在单位上（`magicHit`）：致死清场（killUnit）那一刻看它判
   * 「是不是用魔法打死的」（`magicKills` 判据）。普通攻击的致死清场在 hurtUnit 之后马上调
   * `killUnit`，技能走 `sweepDead`——两步之间没有别的伤害插进来，所以挂在单位上就够。
   * 只有标了的才写；没标（普通物理）顺手把它清掉，免得旧标记影响下一次致死。 */
  if (opts.magical === true && toHp > 0) {
    (victim.custom ??= {})['magicHit'] = true;
  } else if (toHp > 0) {
    const c = victim.custom;
    if (c && c['magicHit'] !== undefined) { const rest = { ...c }; delete rest['magicHit']; victim.custom = rest; }
  }

  /*
   * 转移的战报必须写，而且默认公开。
   *
   * 不写的话，攻击方看到"造成 17 伤害"、防守方看到自己的兵血没掉，
   * 两边都会以为是显示错误。这条也是"阵在替他挡"的唯一提示——
   * 地图上只有一座建筑的血条在变短。
   */
  if (redirected) {
    pushLog(
      s,
      target.owner,
      `${unitDisplayName(s, victim)} 替 ${unitDisplayName(s, target)} 承受了 ${dmg} 点伤害`,
      true,
    );
  } else if (opts.logText) {
    // logText 允许写成函数：地雷那种"攻击力"要**先减甲才知道掉了多少血**，
    // 文案里的数字只能是结算之后的。写成字符串就会把 16 点写成 6 点。
    const text = typeof opts.logText === 'function' ? opts.logText(dmg) : opts.logText;
    pushLog(s, victim.owner, text, true);
  }

  const dctx: DamagedCtx = {
    state: s, self: victim, amount: dmg, source: opts.source, api: abilityApi,
    ...(opts.sourceName !== undefined ? { sourceName: opts.sourceName } : {}),
  };
  // 内生损耗不算"挨打"：中毒、交税不该触发反击/受击回血
  if (!opts.attrition) for (const h of hooksOfUnit(s, victim)) h.onDamaged?.(dctx);

  /*
   * `dormant` 席位被打醒（2026-12-19 预留，用户定）：
   * 平时按 passive 对待（不轮、不算胜负）；**一旦这一席有单位挨打**（真的掉了血），
   * 整个席位转 `active`——之后正常进回合流转、正常参与胜负。
   * 只认真的打到（`!attrition` 且 `dmg > 0`）：中毒、维护费这些自己掉的不到算「被打」。
   */
  if (!opts.attrition) wakeDormantSeat(s, victim.owner);

  /*
   * 扩展层的"真的掉血了"通知（数值已写进 hp）。
   * 给"挨打就作废"这类规则用，见 ExpansionHooks.onUnitDamaged。
   * 传的是 `victim`：伤害被守御阵接走时，掉血的是接替者，不是原目标。
   */
  for (const e of activeExpansions(s)) {
    e.hooks.onUnitDamaged?.({
      state: s, unit: victim, amount: toHp, source: opts.source, api: abilityApi,
      ...(opts.sourceName !== undefined ? { sourceName: opts.sourceName } : {}),
    });
  }

  /*
   * 转移把接替者打死了，得由这里收场。
   *
   * 不能指望调用方：doAttack 只判 `defender.hp <= 0`，而接替者根本不是 defender，
   * 于是那具「血量为 0 却还站在场上」的阵会挂到下一次 sweepDead 为止，
   * 期间还能继续替人挡刀。非转移的情况仍由原调用方判死（各条路径的战报文案不同）。
   */
  if (redirected && victim.hp <= 0) {
    abilityApi.killUnit(s, victim, opts.source, `${unitDisplayName(s, victim)} 被击毁`);
  }

  // 流水放在最后：`victim.hp` 已经被钩子们处理过，`lethal` 才是真的结论
  recordDamage(victim, toHp, opts.source, opts.kind);

  return { victim, amount: dmg, redirected };
}

/**
 * 物理直伤：**先减护甲**，再把剩下的血扣掉。地雷、陷阱、自爆冲击波走这条。
 *
 * 为什么需要它（2026-11-13 的约定）：
 * `hurtUnit` 收的是"该掉多少血"，它自己是**不减甲**的——因为普攻那条路
 * 已经在 `computeDamage` 里减过一次，再减就是扣两遍。于是"不经过
 * computeDamage 的伤害"全都有了一个隐形的特权：无视护甲。
 * 地雷、水雷、哥布林陷阱、自爆冲击波都是这么漏过去的，
 * 表现是"重甲兵踩雷和民兵踩雷掉一样多"——那等于让重甲白买。
 *
 * 现在的分工写在 `AbilityApi.hurtPhysical` 的注释里，一句话：
 * **数值是攻击力就走这里，数值是算好的伤害就走 hurt。**
 *
 * 护甲只取 `ownArmorOf`（兵种基础 + 圣剑/石化），**既不含地形掩护，
 * 也不含临时护甲**（圣旗、护体丹）。那两样都是"这一仗的准备"，
 * 而地雷是踩上去才炸的埋伏——不给你摆阵的时间。这条是刻意的分界，
 * 不是漏了：想让药力扛雷，得把它并进 `ownArmorOf`，那会连带改掉普攻。
 *
 * `pierce` 是给"反装甲雷"那种名字里就写着破甲的东西准备的（甲减半）。
 * 返回实际扣掉的血——0 表示这一下被甲完全吃掉了，调用方据此决定要不要报"毫发无伤"。
 */
export function hurtPhysical(
  s: GameState,
  target: Unit,
  amount: number,
  opts: { source?: Unit; logText?: string | ((dealt: number) => string); pierce?: boolean; ignoreArmor?: boolean; sourceAbility?: string; sourceName?: string; magical?: boolean } = {},
): number {
  const raw = Math.max(0, Math.round(amount));
  if (raw <= 0) return 0;
  const armor = ownArmorOf(s, target);
  const effective = opts.ignoreArmor ? 0 : opts.pierce ? Math.floor(armor / 2) : armor;
  const dealt = Math.max(0, raw - effective);
  if (dealt <= 0) {
    /*
     * 全被甲吃掉了也要留一条账。
     *
     * 不留的话，玩家只会看到"雷没了、人没掉血"，然后怀疑是不是没触发。
     * 这条是**给防守方看的私有战报**（和普攻那条"刀砍不动"同一个口径）。
     */
    pushLog(s, target.owner, `${unitDisplayName(s, target)} 扛住了这一下（护甲 ${effective}）`, false);
    return 0;
  }
  hurtUnit(s, target, dealt, { source: opts.source, logText: opts.logText, sourceAbility: opts.sourceAbility, sourceName: opts.sourceName, magical: opts.magical });
  return dealt;
}

/**
 * 一次"被水淹没"的结算：**不直接移除，而是受一次大伤害**（2026-11-20）。
 *
 * 为什么改成伤害而不是直接消失：玩家看到的是"水来了，人凭空没了"——
 * 中间少了一个可以理解的环节。给它一次伤害，至少有三件事能解释得通：
 *   · 血厚的能扛住（活下来的由调用方挤到岸边）；
 *   · 装甲模块的额外生命能吸收（"密封的素体泡在水里没死"）；
 *   · 战报里有一条具体的"谁被水吞没"。
 *
 * `attrition: true` 是刻意的：溺水不是"挨打"，守御阵不该替人挡、也不该触发反击。
 * 同时也意味着**不吃护盾**——护盾是法术给的外层，不是氧气瓶。
 *
 * 返回值：还活着吗。调用方决定"活着就挤上岸 / 死了从场上移除"。
 */
const DROWN_SHALLOW = 50;
const DROWN_DEEP = 999;
function drownUnit(s: GameState, u: Unit, deadly: boolean): boolean {
  const name = unitDisplayName(s, u);
  const dmg = deadly ? DROWN_DEEP : DROWN_SHALLOW;
  hurtUnit(s, u, dmg, { attrition: true, logText: `${name}${deadly ? '掉进深水' : '被水冲倒'}` });
  return u.hp > 0;
}

/** 一条钩子 + 它挂在谁身上、站在哪一边 */
interface BoundHook<C> {
  stage: number;
  /** 写这条能力的人 */
  self: Unit;
  /** 它当时面对的对手（护甲/伤害阶段要拿来判属性、判距离） */
  foe: Unit | undefined;
  /** 这一下它是出手的，还是挨打的 */
  side: Side;
  hook: Staged<C>;
}

function bindHooks<C>(
  def: UnitTypeDef | undefined,
  self: Unit,
  foe: Unit | undefined,
  side: Side,
  key: 'armorPhase' | 'damage',
  extra?: string[],
  cityTarget = false,
): BoundHook<C>[] {
  const out: BoundHook<C>[] = [];
  for (const h of stagedFor<C>(def, key, extra)) {
    /*
     * 默认**全部生效**，`onlyVsCity` 是反向特例（2026-12-14 用户定）。
     *
     * 老写法是 `!cityTarget || h.againstCity`——攻城时默认跳过所有钩子，
     * 谁忘了写标记谁的加成就静默消失（实测 18 个 damage 钩子里 17 个中招：
     * 冲锋 +5、狂暴 ×1.5、对地 +14 全都攻不下城）。
     * 城市就是一块血，打上去的加成不该按"是不是城"再筛一遍。
     */
    if (h.onlyVsCity && !cityTarget) continue;
    out.push({ stage: h.stage, self, foe, side, hook: h });
  }
  return out;
}

/**
 * 跑一组"绑好主人"的钩子。
 *
 * 为什么必须绑：同一个时机上，攻方的能力（冲锋、破甲）和守方的能力（盾墙、
 * 林地之主）改的是同一个 ctx。ctx.self 得临时指向**这条能力的主人**，
 * 否则盾墙会拿攻方的"这回合动没动"去判断，而穿隙会去扣自己的地形加成。
 */
function runBound<C extends { self: Unit; foe?: Unit; side: Side }>(
  list: BoundHook<C>[],
  ctx: C,
  range?: { from?: number; to?: number },
): void {
  const from = range?.from ?? -Infinity;
  const to = range?.to ?? Infinity;
  const picked = list.filter((b) => b.stage >= from && b.stage < to);
  if (picked.length === 0) return;
  picked.sort((a, b) => a.stage - b.stage);
  for (const b of picked) {
    const prevSelf = ctx.self;
    const prevFoe = ctx.foe;
    const prevSide = ctx.side;
    ctx.self = b.self;
    ctx.foe = b.foe;
    ctx.side = b.side;
    b.hook.apply(ctx);
    ctx.self = prevSelf;
    ctx.foe = prevFoe;
    ctx.side = prevSide;
  }
}

/**
 * 两人局专用：取另一个席位。
 *
 * 三人以上不要用它——那时候"敌人"不唯一，问 `others(s, p)` 或 `aliveSeats(s)`。
 * AI 的整套判断（威胁场、推进方向、集火目标）都建立在"只有一个对手"上，
 * 所以它只在 2 人局里出场（见 ai.ts 顶部那段），`other` 也就只服务于它。
 */
export function other(p: PlayerId): PlayerId {
  return p === 'A' ? 'B' : 'A';
}


/** 除自己以外的全部席位（含已出局的：战报、统计要看得见全场） */
export function others(s: GameState, p: PlayerId): PlayerId[] {
  return seatsOf(s).filter((x) => x !== p);
}

/**
 * 这一席是不是已经出局了。
 *
 * 两条：城被打光（胜负判定里的第一条），或者主动退出（认输 / 判弃权）。
 *
 * **上帝模式不算**：沙盒里"没城"是常态——玩家就摆几个兵在空地上试兵种，
 * 按城判出局会让回合推都推不动（这条以前是藏在 checkWinner 里的同一个特例，
 * 现在抽出来给回合轮转也用）。
 */
/**
 * 这一席是否已经**退出 / 出局**（2026-12-18 · 第 3.5 步胜负目标翻转，第 3 步删豁免）。
 *
 * `isEliminated` 只回答「这一席已经不在这局里了」：
 *
 *   1. 认输 / 被判弃权（`hasQuit`）→ 真（任何模式都算退出）；
 *   2. **≥3 席的标准战役**里「无城又无兵」→ 真；
 *   3. 其余（两人局、关卡、上帝、肉鸽、沙盒…）→ 假 —— 交给各自的胜利目标。
 *
 * **「无城无兵=出局」只在标准模式 ≥3 人时才有**（用户 2026-12-18）：
 * 别处「无城」是常态（关卡双方无城、上帝沙盒、收容物空席…），
 * 不该有这种「出局/移除席位」的规则。
 *
 * 删掉的三件豁免（2026-12-18 第 3 步）：`cityless`、`hasPendingSpawn`、`freshSeats`。
 *   · `cityless`：只有标准模式要求有城；「没城不算被占光」改用 `originOwner` 看
 *     （见 `checkWinner` 的 `hadCity`）——设计上没城的席位本来就没城位。
 *   · `hasPendingSpawn`（守城关援军没来别判死）：只在「占光城/清光兵」里起作用；
 *     那类关卡都走 `goals`，不再靠这个判负。
 *   · `freshSeats`（`addSeat` 新席位无城无兵不算出局）：出局只在 ≥3 席标准战役里判，
 *     而 `addSeat` 用在新席位登场那一刻——**只要它在标准局里就要保证一登场有城或有兵**。
 *
 * 注意「退出」不等于「不在这局里」：退出的席位还留在 `seatsOf` 里（`removeSeat` 才是彻底拿掉）。
 */
export function isEliminated(s: GameState, p: PlayerId): boolean {
  if (hasQuit(s, p)) return true;
  const standard = outcomeOf(s) === 'standard';
  if (!standard) return false; // 关卡 / 上帝 / 肉鸽…：没有「无城无兵出局」这条
  if (seatsOf(s).length < 3) return false; // 两人局：也不判
  // 上帝模式由 outcomeOf 归入 manual（上面已经返回），不用再单独判
  return !seatStillHolds(s, p);
}

/**
 * 这一席手上还有没有「能算还在这局里」的东西——**有运营中的城，或还有兵**。
 *
 * 只给 `isEliminated` 的「≥3 席标准战役」分支用。判据：
 *   · 有一座没塌的城 → 有（哪怕一个兵都没有，还能造）；
 *   · 有兵 → 有（哪怕没城，兵还能打/占）；
 *   · 否则 → 没有。
 */
function seatStillHolds(s: GameState, p: PlayerId): boolean {
  if (citiesOf(s, p).some(isActiveCity)) return true;
  if (unitsOf(s, p).length > 0) return true;
  return false;
}

/**
 * 这一席这一回合**有没有东西可以动**——没兵又没城（也造不了兵）的空壳不该占回合。
 *
 * 2026-12-18 第 3 步：原来 `nextSeat` 里的"空壳跳过"和 `isEliminated` 各判各的
 * （`isEliminated` 说「不算出局」，`nextSeat` 又说「无城无兵就跳过」）。
 * 现在合成这一处判据：`nextSeat` 问的就是这一句。
 *
 * 上帝模式里「没兵」是常态（沙盒摆一块空地试兵），不按这条跳。
 */
function canTakeTurn(s: GameState, p: PlayerId): boolean {
  if (s.config.godMode === true) return true;
  return seatStillHolds(s, p);
}

/**
 * 从 `config` 推这一局**按什么规则结算胜负**（2026-12-18 胜负条件重构 第 1 步）。
 *
 * 以前 `checkWinner` 里每个模式各占一个早退（`godMode` / `holdWinner` / `examId`…），
 * 加一个模式多一个 if。现在由 `config` 推一个枚举出来，`checkWinner` 只认它；
 * 优先级和原来的早退顺序一致：
 *
 *   · `manual`   上帝 / 肉鸽守城 / 远征 / 考试 —— `checkWinner` 返回 null，外部结算
 *   · `goals`    关卡（`config.level` 存在）—— 只按关卡 `goals`
 *   · `standard` 其余（普通战役，2 人 / ≥3 人都算）
 *
 * 建局时把结果抄一份进 `state.outcome` 留底；`outcomeOf(s)` 每次按 config 现推
 * （见它的注释）——所以不依赖缓存，老存档也一样对。
 */
export function outcomeOfConfig(config: import('./types.ts').MatchConfig): import('./types.ts').MatchOutcome {
  const c = config;
  if (c.godMode === true || c.holdWinner === true || c.examId) return 'manual';
  if (c.extractZoneId) return 'manual';
  if (c.level) return 'goals';
  return 'standard';
}

/**
 * 这一局按什么规则结算胜负（以 `config` 为准，`state.outcome` 是建局时抄的一份提示）。
 *
 * 为什么不直接信 `state.outcome`：测试和调试会 `structuredClone` 一份局面再改 config
 * （比如把上帝模式关掉当对照组），改完 config 而 outcome 还是旧的 → 读错了。
 * 结算规则本来就完全由 config 决定，现场推一次是纯函数，比缓存一份更不容易漂。
 */
export function outcomeOf(s: GameState): import('./types.ts').MatchOutcome {
  return outcomeOfConfig(s.config);
}

/**
 * 这一局是不是「战役模式」——普通对战（没有关卡、不是上帝、不是肉鸽/沙盒/考试）。
 *
 * 口径照 `supportsFortifiedRebuild` 那一组（配置层对"标准战役"的定义）：
 * 关卡（`level`）、上帝（`godMode`）、肉鸽（`holdWinner`）、远征（`extractZoneId`）、考试（`examId`）都不算。
 */
export function isCampaignMode(s: GameState): boolean {
  const c = s.config;
  return !c.level && c.godMode !== true && c.holdWinner !== true && !c.extractZoneId && !c.examId;
}

/** 「≥3 席的战役」——只有这种对局才有「无城无兵自动移除该席位」那条额外规则 */
export function isCampaignMulti(s: GameState): boolean {
  return isCampaignMode(s) && seatsOf(s).length >= 3;
}

/** 还没出局的席位 */
export function aliveSeats(s: GameState): PlayerId[] {
  return seatsOf(s).filter((p) => !isEliminated(s, p));
}

/** 这一席是不是已经退出（认输 / 判弃权）。两人局里通常没人会走到这儿 */
export function hasQuit(s: GameState, p: PlayerId): boolean {
  return (s.out ?? []).includes(p);
}

/**
 * 下一个该行动的席位：按**优先级**环转（`seatsOf` 已按 priority 降序、同值比 id 排好），
 * 跳过已经出局的与未登场的。
 *
 * 2026-12-18（席位与回合流转重构 第 2 步）：以前按 `PLAYER_ORDER` 的固定顺序转，
 * 现在按席位表的 `priority`（数字大的先动，相同再比 id）——`seatsOf` 就给出这个序。
 * 老对局（`defaultSeats` 把先手 priority 设最高、其余按原顺序递减）走同一条路，
 * 行为一个字不变。
 *
 * 三个人打，一个人出局之后，剩下两家的回合要接得上，不能空转到出局者身上。
 * 全部出局（或只剩自己）时返回自己——调用方（doEndTurn）在那之前就判完胜负了。
 */
/**
 * 这一席的**状态**（2026-12-19 预留，用户定）：`'active' | 'passive' | 'dormant'`。
 *
 *   · `'active'`   正常，进回合流转、参与胜负统计；
 *   · `'passive'`  不进回合流转（`nextSeat` 跳过它）、不参与「还剩几家」的胜负统计
 *                   （肉鸽 2.0 的中立单位）；
 *   · `'dormant'`  中间态：平时同 `'passive'`，**被打后整个席位转 `'active'`**
 *                   （见 `hurtUnit` 里的激活）。现在还没人用，先留着。
 *
 * 不写 `state` 的席位一律当 `'active'`（老数据、普通对局）。
 */
export function seatStateOf(s: GameState, p: PlayerId): SeatState {
  return s.seats?.find((x) => x.id === p)?.state ?? 'active';
}

/**
 * 这一席「现在不占回合」吗？——`'passive'` 和 `'dormant'` 都算（dormant 是"平时 passive"）。
 *
 * 肉鸽 2.0 的中立单位（`'passive'`）：站在场上、有兵、能被攻击，但不轮到它行动、
 * 不参与「还剩几家」的胜负统计。`nextSeat` / `checkWinner` 都跳过它。
 */
export function isPassiveSeat(s: GameState, p: PlayerId): boolean {
  return seatStateOf(s, p) !== 'active';
}

/**
 * 把「冬眠」的席位打醒（2026-12-19 预留）：`dormant` → `active`，写一句战报。
 *
 * 只在 `hurtUnit`（真的挨打、不是自己掉血）里调。**整个席位一起醒**：
 * 这一席的任何单位挨打，整席（它所有的兵和城）下一手起都进回合流转。
 * 已经是 `active` / `passive` 的不动（`passive` 不会被动醒——那是不占回合的中立）。
 */
function wakeDormantSeat(s: GameState, p: PlayerId): void {
  const seat = s.seats?.find((x) => x.id === p);
  if (!seat || seat.state !== 'dormant') return;
  seat.state = 'active';
  pushLog(s, p, `${s.players[p]?.name ?? p} 被惹醒了，全员参战`, true);
}

export function nextSeat(s: GameState, from: PlayerId): PlayerId {
  const seats = seatsOf(s);
  const start = Math.max(0, seats.indexOf(from));
  for (let k = 1; k <= seats.length; k += 1) {
    const cand = seats[(start + k) % seats.length]!;
    if (cand === from) break;
    if (isEliminated(s, cand)) continue;
    if (isPassiveSeat(s, cand)) continue;
    /*
     * 2026-12-18 第 3 步：原来这里的「无城无兵空壳跳过」和 `isEliminated` 各判各的。
     * 现在都收进 `canTakeTurn`（= 没兵又没城的空壳不该占回合）。
     */
    if (!canTakeTurn(s, cand)) continue;
    return cand;
  }
  return from;
}

/**
 * 一场战斗**中途**加一个新席位（2026-12-18 · 席位与回合流转重构 第 2 步）。
 *
 * 「席位的 id 是写死的 A~F、开局钉死」是老的；现在席位是数据（`s.seats`），
 * 想加就能加——这是「战斗过程中加入新阵营」「每种收容物单独一个阵营」的地基。
 *
 * 加完之后：
 *   · 新席位进 `s.seats`，**参与轮转**（`seatsOf` 按优先级排序，所以按 `priority` 自然轮到）；
 *   · `players[id]` / `memory[id]` / `seatTurn[id]` 补齐（老数据只给 6 个席位建过）。
 *
 * `init` 可带：`id`（不写就取一个没用过的座位）、`controller`、`priority`
 * （不写就用「比现有最低的还低」）、`team`（不写就自己一队）、`color`、
 * 以及可选的 `city`（{x,y}）——给了就地建一座城。
 *
 * 2026-12-18 第 3 步：删掉了 `cityless` 标记和 `freshSeats` 豁免。
 * 标准模式 ≥3 人里「无城无兵=出局」——新席位一登场就要有城或有兵（`city` 或 `units`），
 * 否则它会立刻被 `isEliminated` 判出局；`canTakeTurn` 也会让它跳过回合。
 */
export function addSeat(s: GameState, init: SeatInit = {}): { seat: PlayerId; state: GameState } {
  const used = new Set(seatsOf(s));
  const id = init.id ?? PLAYER_ORDER.find((p) => !used.has(p));
  if (!id) throw new Error('没有空余的座位 id 了（A~F 全被占用）');
  if (used.has(id)) throw new Error(`席位 ${id} 已经在场上了`);

  const prios = s.seats && s.seats.length > 0 ? s.seats.map((x) => x.priority) : seatsOf(s).map(() => 0);
  const priority = init.priority ?? Math.min(0, ...prios) - 1;
  const controller: SeatController = init.controller !== undefined
    ? normalizeController(init.controller)
    : { kind: 'human', playerId: 'local' };

  const seats = [...(s.seats && s.seats.length > 0 ? s.seats : defaultSeats(s))];
  seats.push({
    id, controller, priority, team: init.team ?? id, color: init.color,
    ...(init.state && init.state !== 'active' ? { state: init.state } : {}),
    ...(init.custom ? { custom: { ...init.custom } } : {}),
  });
  s.seats = seats;

  // 老存档只给 6 个座位建过 players/memory；缺的就补一份默认值
  if (!s.players[id]) s.players[id] = { id, name: init.name ?? `玩家${id}`, gold: 0 };
  else if (init.name !== undefined) s.players[id].name = init.name;
  if (!s.memory[id]) s.memory[id] = { known: [] };

  // 可选：就地给一座城（可写时代）；可选：摆它登场时的兵
  if (init.city) addCityFor(s, id, init.city, init.cityEra);
  if (init.units && init.units.length > 0) {
    for (const d of init.units) {
      const why = spawnFromEvent(s, id, d);
      if (why) {
        s.log.push({ turn: s.turn, player: 'A', text: `加入席位 ${id}：${why}（${d.type}）`, open: true, system: true });
      }
    }
  }

  refreshMemory(s);
  return { seat: id, state: s };
}

/**
 * 把一个席位从这一局里**拿掉**（认输 / 被淘汰 / 清场）。
 *
 * 注意区分「退出」(`hasQuit` / `s.out`) 和「不在这局里」：
 *   · 退出 = 还在 `seatsOf` 里、但 `isEliminated` 为真（认输/城全没了）；
 *   · 拿掉 = 从 `s.seats` 里删掉，彻底不在这一局——「这一局坐几家」变少。
 * 两者不混用：拿掉会让 `seatsOf` 的长度变，所有按席位遍历的地方都少一家。
 *
 * 已有单位/城不清（调用方要先处理）；`s.players[id]`/`memory[id]` 保留，免得别处读空。
 */
export function removeSeat(s: GameState, id: PlayerId): void {
  if (!s.seats || s.seats.length === 0) return;
  s.seats = s.seats.filter((x) => x.id !== id);
  refreshMemory(s);
}

/** 从本局的兵种表里取定义（不是全局表，因为对局可能只启用了部分兵种） */
export function utype(s: GameState, id: string): UnitTypeDef {
  // 攻城和威胁预估共用伤害钩子。城池只提供目标属性，不能放进本局的可招募兵种表。
  const def = s.unitTypes[id] ?? (id === '__city__' ? UNIT_TYPES[id] : undefined);
  if (!def) throw new Error(`本局没有兵种: ${id}`);
  return def;
}

/**
 * **这个单位此刻显示的名字**（收容物「烤面包机」的「名字篡改」入口）。
 *
 * 规则：
 *   · 单位身上有**永久名**（`custom['toaster:name']`）→ 用它（被烤面包机同化后的名字）；
 *   · 否则看有没有收容包钩子 `unitDisplayName`（由 `CONTAINMENT.hooks.unitDisplayName` 提供）：
 *     返回非空字符串 → 用它（烤面包机光环内的单位显示成「烤面包机」）；
 *   · 否则退回兵种名 `utype(s, u.type).name`。
 *
 * 所有「读单位名字给人看」的地方都走这里（面板、侧栏、战报、提示），不再直接 `utype(...).name`。
 */
export function unitDisplayName(s: GameState, u: Unit): string {
  const custom = u.custom as Record<string, unknown> | undefined;
  const forced = custom?.['toaster:name'];
  if (typeof forced === 'string' && forced.length > 0) return forced;
  for (const e of activeExpansions(s)) {
    const name = e.hooks.unitDisplayName?.({ state: s, unit: u });
    if (typeof name === 'string' && name.length > 0) return name;
  }
  return utype(s, u.type).name;
}

/**
 * **这一格上真正挡路的单位**（桥不算）。
 *
 * 为什么不能用 `unitAt` / `s.units.some(格相同)` 直接问：
 *   · 桥在局面里是**一条建筑单位**（`category: 'building'` + 能力 `bridge`），
 *     同时把脚下那格的地形改成 `'bridge'`；
 *   · 引擎的口径是"**桥是双向的，谁都能站**"（`blockedAnchor` 对桥返回 `false`），
 *     所以"桥格上同时有桥和一个兵"是合法局面。
 * 把桥当成占位者，就等于"AI 自己造的桥，AI 自己走不上去"：
 * `P-2-03` 实测三格桥满血 40/40、40 手内 14 个兵全在河西、一次没上桥；
 * 而 `P-4-01` 的桥是**纯地形**（没有桥单位）所以能过 —— 差别就在这个函数。
 *
 * 只放行桥：城/产兵格之类仍然算占位（那是产兵口，不该拿来站队）。
 * `excludeId` 用来排除"自己"（问"这格还能不能再站一个人"时）。
 */
export function occupantAt(
  s: GameState,
  x: number,
  y: number,
  excludeId?: string,
): Unit | undefined {
  const mover = excludeId ? unitById(s, excludeId) : undefined;
  const layer = mover ? unitLayer(s, mover) : 'ground';
  return s.units.find(
    (u) => u.id !== excludeId && boardIdOf(u) === boardIdOf(mover) && coversTile(s, u, x, y) &&
      unitLayer(s, u) === layer && !isBridgeDef(utype(s, u.type)),
  );
}

/**
 * 某一格的地形，**按图取**。
 *
 * 不带 `On` 的 `tileAt` 已经删了（2026-12-02）：它读 `s.tiles`（地球那张），
 * 月球单位拿它查会得到"地球上同一坐标"的地形——月面上站在环形山里，
 * 护甲却按地球那块草地算。战斗链上凡是
 * "拿目标坐标去查地形"的地方，一律走这个。
 *
 * 地球那条路不绕：`boardOf(s, EARTH)` 直接返回 `s` 自己。
 *
 * 实现就在 `query.ts`（2026-12-02 起只留一份，`board.ts::tileOn` 已合并进去）；
 * 本文件在顶部 import 了它，并 re-export 给老调用点。
 */

/** 某个单位脚下（锚点）的地形，按它所在的那张图算 */
function tileUnder(s: GameState, u: { board?: BoardId; x: number; y: number }): Tile | null {
  return tileAtOn(s, boardIdOf(u), u.x, u.y);
}

// ── 地形高度：射程与机动的共同尺度 ────────────────────────────────────
//
// 2026-12-03 起高度是**本体规则**（原来是「地形高差」扩展的钩子）。
// 表在 `height-terrain.ts`，爬坡/俯射/地形视野的算法也在那里，这里只负责把它接到
// 具体的一步移动和一次射击上。

/** 某类地形的高度（相对平原的层数） */
export function heightOfTerrain(_s: GameState, terrain: Terrain): number {
  return terrainHeightOf(terrain);
}

/**
 * **某个单位此刻的高度**（相对平原的层数）。
 *
 * = 脚下地形的高度 + 扩展给这个单位的修正（`ExpansionHooks.unitHeightAdjust`）。
 * 步耗爬坡、射程高差、视线遮挡三处都读它——"高度就影响所有和高度有关的东西"。
 * 没扩展挂这个钩子时，结果与 `terrainHeightOf(脚下地形)` 完全一致。
 */
export function unitHeightOf(s: GameState, u: Unit): number {
  const here = surfaceTerrain(tileUnder(s, u)) ?? 'plain';
  let h = terrainHeightOf(here);
  for (const e of activeExpansions(s)) {
    if (!e.hooks.unitHeightAdjust) continue;
    const next = e.hooks.unitHeightAdjust({ state: s, unit: u, base: h });
    if (typeof next === 'number' && Number.isFinite(next)) h = next;
  }
  return h;
}

/**
 * "从某类地形走进某类地形"的步耗：不带具体单位的那一版。
 *
 * AI 的地形距离图需要它（那张图是给全军用的静态图，没有"正在走的单位"）。
 * 单位相关的改价（穿林、重甲难行）不在这条路上——它们挂在能力钩子里，
 * 由 budgetMove 在真实移动时叠加。
 */
export function stepCostBetween(
  s: GameState,
  from: Terrain | null,
  to: Terrain,
): number {
  const base = terrainCostOf(to);
  if (base >= 99) return 99;
  /* 先算本体那层（爬坡、丘陵退费），再让扩展在它上面加价。
   * 顺序和当年「地形高差」还是个包的时候完全一样：它在注册表里排在其他包前面。 */
  let cost = stepCostAdjust(s, null, from, to, base);
  for (const e of activeExpansions(s)) {
    if (!e.hooks.modifyStepCost) continue;
    const over = e.hooks.modifyStepCost({ state: s, unit: null, from, to, cost });
    if (over !== undefined) cost = over;
  }
  return cost;
}

/**
 * 从一格走进另一格的移动力消耗。
 *
 * 基础价来自地形表；扩展可以再加（爬坡）。`fromIdx < 0` 表示"没有来处"
 * （部署、凭空出现、只评估落点），这时只算地形价——没有坡可爬。
 * 水军和飞行不走这条：水军航道一格一步，飞行从空中过不看地面起伏。
 */
/**
 * "这个地形我按 1 步走"的能力名。
 *
 * 表里没有的地形 = 没有任何能力能让人走进去（深水、高山仍是谁都过不去）。
 * 加新条目时要同时确认 `config.ts` 的 `terrainCost` 里那条是 99，
 * 否则这行永远不会被走到。
 */
const TERRAIN_STEP_ONE: Partial<Record<Terrain, string>> = {
  void: 'void-walk',
};

/**
 * 这个单位身上有没有某条能力（含后天挂上的）。
 *
 * 和 `hazard.ts` 里那个同名工具是一个思路：**能力名判据只写一处**，
 * 免得"面板说有天，走起来没有"。
 */
function hasAbilityId(s: GameState, unit: Unit, id: string): boolean {
  if (unit.abilitiesOff?.includes(id)) return false;
  const def = s.unitTypes[unit.type];
  if (def?.abilities?.includes(id)) return true;
  /* 走 `abilitiesOf`（extraAbilities + 未到期临时能力 + 生效中物品授予的能力，2026-12-22 补齐） */
  return (abilitiesOf(s, unit) ?? []).includes(id);
}


export function stepCostInto(
  s: GameState,
  unit: Unit,
  fromIdx: number,
  toIdx: number,
  opts: { waterUnit?: boolean; flyer?: boolean } = {},
): number {
  // lint-boards: ok —— 参数是格号，调用方已经按图算好；这里按格号索引是对的
  const to = s.tiles[toIdx];
  if (!to) return 99;
  if (opts.waterUnit) return 1;
  /*
   * 飞行：默认一格 1 点，**不看地形**（连高山都过得去，没理由按 99 点收费）。
   *
   * 但"天气"和"地形"是两回事：风把飞机拖慢，和地面起伏无关。所以这里不是
   * 直接 return 1，而是给扩展留一个只问"空中这一步"的钩子（见 airStepCost）。
   * 没开晴天以外的扩展时它恒为 undefined，代价和从前一模一样。
   */
  if (opts.flyer) {
    let cost = 1;
    for (const e of activeExpansions(s)) {
      const over = e.hooks.airStepCost?.({ state: s, unit, fromIdx, toIdx, cost });
      if (over !== undefined) cost = over;
    }
    return cost;
  }
  const surface = surfaceTerrain(to);
  const base = terrainCostOf(surface);
  if (base >= 99) {
    /*
     * **本来不可通行的地形**（虚空、深水对陆军、高山），除非兵种带了一条
     * "这类地形我按 1 步走"的能力。
     *
     * 为什么能力放在这道闸**之前**判、而不是走 `modifyStepCost`：
     * 那个钩子在 `base >= 99` 之后才轮到，拿到手已经是 99 了——
     * 改价的能力永远救不了"根本不许进"的地形。所以这里单独开一个口子。
     *
     * 现在的用法只有「太空步」（`void-walk`，见 `space/astronaut.ts`）：
     * 虚空对它是 1 步。深水和高山没有对应的能力，行为一个字没变。
     */
    const stepOne = TERRAIN_STEP_ONE[surface];
    if (stepOne && hasAbilityId(s, unit, stepOne)) return 1;
    return 99;
  }
  // lint-boards: ok —— 同 toIdx：格号已经属于某一张图
  const from = fromIdx >= 0 ? (s.tiles[fromIdx] ?? null) : null;
  // 本体那层先算：丘陵退费 + 爬坡（含"一格最多吃掉全部移动力"的钳位）。
  // 单位的高度修正也进爬坡（unitHeightOf − 脚下地形高度）。
  const fromSurface = surfaceTerrain(from) ?? null;
  const heightDelta = unitHeightOf(s, unit) - terrainHeightOf(fromSurface ?? 'plain');
  let cost = stepCostAdjust(s, unit, fromSurface, surface, base, heightDelta);
  for (const e of activeExpansions(s)) {
    if (!e.hooks.modifyStepCost) continue;
    const over = e.hooks.modifyStepCost({
      state: s,
      unit,
      from: surfaceTerrain(from) ?? null,
      to: surface,
      cost,
    });
    if (over !== undefined) cost = over;
  }
  return cost;
}

/**
 * 对某个目标的实际射程：兵种射程（含天气等全局修正）+ 扩展给的"打它时"修正。
 */
export function effectiveRangeAgainst(
  s: GameState,
  attacker: Unit,
  targetTile: Tile | null,
  /** 可选：目标格坐标。给了才去查"这一格上的目标单位"自己的高度修正。 */
  targetAt?: { x: number; y: number },
): number {
  let range = effectiveRange(s, attacker);
  const targetTerrain = surfaceTerrain(targetTile) ?? null;
  /* 本体那条（高差俯射）先加，扩展的瞄准修正叠在它上面——
   * 顺序与当年「地形高差」还是个包时相同。
   *
   * 空中单位**整条跳过**：它不在坡上，也不在谷底。当年那个包在钩子里自己判了一次，
   * 现在轮到调用方判——漏了这一句就是"飞机也在吃俯射加成"，实测射程 4 变 3。 */
  if (unitLayer(s, attacker) === 'ground') {
    const here = surfaceTerrain(tileUnder(s, attacker)) ?? null;
    // 射手 / 目标各自的高度修正（unitHeightOf − 自身地形高度）
    const attackerDelta = unitHeightOf(s, attacker) - terrainHeightOf(here ?? 'plain');
    let targetDelta = 0;
    if (targetAt) {
      const tb = boardIdOf(attacker);
      const tgtUnit = s.units.find(
        (u) =>
          u.hp > 0 && u !== attacker && boardIdOf(u) === tb && coversTile(s, u, targetAt.x, targetAt.y) && unitLayer(s, u) !== 'air',
      );
      if (tgtUnit) targetDelta = unitHeightOf(s, tgtUnit) - terrainHeightOf(targetTerrain ?? 'plain');
    }
    range = rangeHeightAdjust(here, targetTerrain, range, s.unitTypes[attacker.type]?.range ?? 1, attackerDelta, targetDelta);
  }
  for (const e of activeExpansions(s)) {
    if (!e.hooks.modifyRangeAgainst) continue;
    range = e.hooks.modifyRangeAgainst({ state: s, unit: attacker, targetTerrain, range });
  }
  return Math.max(1, range);
}

/**
 * 这个单位在不在**地球**上。
 *
 * 多图之后，"拿 (x,y) 去 `state.tiles` 里查"的那批位置判定，要么改成按图
 * 投影（走子、建造已经这么做了，见 `boardStateOf`），要么先挡在门外。
 *
 * ── 2026-11-11：开火与攻城**已经按图接上**，这条不再是战斗的闸门 ──────
 *
 * 月面战斗接上时走过的路（留给下一个人照抄）：
 *   · 几何按图取：`tileAtOn` / `tileUnder` 查地形掩护与射程，
 *     `strikeCellsOf` 用**攻击者那张图**的宽高算覆盖格，`splashVictims` 只波及同图单位；
 *   · 闸门换成"同图判定"（`doAttack` / `doSiege` / `canStrike`）——
 *     跨图的两个单位哪怕坐标挨着，中间也隔着一个天空；
 *   · 变更仍然写在真 `state` 上，只有**读**才按图；
 *   · 战况烈度（heat）暂时只记地球：它存的是格号，没带"图"这一维。
 *
 * 还挡着的只剩两处，都是因为对象压根不在别的图上：
 *   · **装卸**（`doLoad` / `doUnload`）：货舱单位（船、发射井）都只在地球，
 *     月面没有任何带 hold 的东西；真要在月面装卸，把里面的 `inBounds` /
 *     `unitAt` / `blockedFor` 换成 `boardStateOf` 的投影即可；
 *   · **地雷/火场**（`marks`）：只在地球生成，`boardState` 投影时也是清空的。
 */
export function offWorld(u: Unit): boolean {
  return boardIdOf(u) !== EARTH;
}

/**
 * 这一格上的单位。
 *
 * 同一格可能同时站着"建筑"和"站在建筑上的部队"（驻军、桥面）。
 * 优先返回**不是建筑**的那个：否则站在桥上的兵会被桥自己挡住——
 * 移动判定会说"那格已经有人了"，玩家看到的是一个明明站着自己的兵却动不了的格子。
 */
export function unitAt(s: GameState, x: number, y: number): Unit | undefined {
  // null = 不按图筛。按地面、空中、水下、建筑顺序挑选。
  // 要按图问就用 `unitAtOn`。
  return pickUnitAt(s, null, x, y);
}

/**
 * 这一格上的单位，**只看某一张图**。
 *
 * 和 `unitAt` 的差别不只是"换了个宽高"：`s.units` 是**全图混装**的，
 * 一座 7×7 空间站上的 `(3, 3)` 和地球上的 `(3, 3)` 在数组里挨着。
 * 拿 `unitAt` 问空间站的格子，会先撞上地球那个兵，然后回答"这格有人"——
 * 于是站内明明空的甲板盖不了舱段，或者反过来，站里的核心舱把地球某格"占住"了。
 *
 * 过滤放在**取单位之前**（`boardIdOf(u) === board`），不是取到之后再筛：
 * 顺序筛的话，"地球那格站着一个飞行单位"会让这里提前返回空。
 */
export function unitAtOn(
  s: GameState,
  board: BoardId,
  x: number,
  y: number,
): Unit | undefined {
  return pickUnitAt(s, board, x, y);
}

/** `unitAt` / `unitAtOn` 共用的挑选规则。`board` 为 null 时不按图筛（老行为） */
function pickUnitAt(
  s: GameState,
  board: BoardId | null,
  x: number,
  y: number,
): Unit | undefined {
  let building: Unit | undefined;
  let air: Unit | undefined;
  let sub: Unit | undefined;
  for (const u of s.units) {
    if (board !== null && boardIdOf(u) !== board) continue;
    if (!coversTile(s, u, x, y)) continue;
    const cat = s.unitTypes[u.type]?.category;
    if (cat === 'building') {
      building ??= u;
      continue;
    }
    const layer = unitLayer(s, u);
    if (layer === 'underwater') {
      sub ??= u;
      continue;
    }
    if (layer === 'air') {
      air ??= u;
      continue;
    }
    return u;
  }
  return air ?? sub ?? building;
}

/** 这一格上压在下面的那个（建筑优先）。强制选中/循环选中靠它。 */
export function lowestAt(s: GameState, x: number, y: number): Unit | undefined {
  let building: Unit | undefined;
  let ground: Unit | undefined;
  let sub: Unit | undefined;
  for (const u of s.units) {
    if (!coversTile(s, u, x, y)) continue;
    if (s.unitTypes[u.type]?.category === 'building') building ??= u;
    else if (isUnderwater(s, u)) sub ??= u;
    else if (unitLayer(s, u) === 'ground') ground ??= u;
  }
  return building ?? sub ?? ground;
}

/** 这一格上的建筑（桥、塔、墙……）；没有就是 undefined */
export function buildingAt(s: GameState, x: number, y: number, candidates = s.units): Unit | undefined {
  return candidates.find(
    (u) => s.unitTypes[u.type]?.category === 'building' && coversTile(s, u, x, y),
  );
}



export interface BuildProgress {
  /** 已投入的点数 */
  done: number;
  /** 目标点数 */
  need: number;
  /** 每回合自动到账的点数 */
  rate: number;
  /** 还要几个自己的回合（按当前速率向下取整，至少 1） */
  turnsLeft: number;
  /** 0..1 */
  ratio: number;
}

/**
 * 一个工地的进度条数据。
 *
 * `turnsLeft` 是"按当前速率还要几个回合"的估算，给玩家看的——它不是规则，
 * 实际到账发生在自己回合开始时（advanceConstruction）。
 */
export function buildProgress(s: GameState, u: Unit): BuildProgress {
  const need = u.buildNeed ?? 0;
  const done = Math.min(u.buildDone ?? 0, need);
  /* 每回合到账 = 罩着这座工地的所有建造光环之和（2026-12-30 光环方案，现算；没光环 = 0）。 */
  const rate = buildAuraRateOn(s, u);
  const left = Math.max(0, need - done);
  return {
    done,
    need,
    rate,
    turnsLeft: left === 0 ? 0 : rate > 0 ? Math.max(1, Math.ceil(left / rate)) : Infinity,
    ratio: need > 0 ? done / need : 1,
  };
}

/**
 * 一座工地的「建造光环」每回合能收到多少点（2026-12-30 建筑系统重构）。
 *
 * 同图、同阵营、带能力 `builder` 的活单位，如果它的光环半径罩得到工地，就把它那份
 * `power` 加进来。半径 `-1` = 全图。多个工人罩同一座 → 相加（= 合力）。
 * 没光环覆盖 → 0（工地停摆，进度不涨）。
 */
export function buildAuraRateOn(s: GameState, site: Unit): number {
  let total = 0;
  for (const w of s.units) {
    if (w.hp <= 0 || w === site) continue;
    if (w.owner !== site.owner) continue;
    if (boardIdOf(w) !== boardIdOf(site)) continue;
    const bp = buildPowerSpecOf(utype(s, w.type));
    if (!bp || bp.power <= 0) continue;
    if (!coversAuraRadius(s, w, site, bp.radius)) continue;
    total += bp.power;
  }
  return total;
}

/** 工人的建造光环是否罩得到工地（曼哈顿距离，按占地覆盖格；半径 -1 = 全图） */
function coversAuraRadius(s: GameState, worker: Unit, target: Unit, radius: number): boolean {
  if (radius < 0) return true;
  const n = footprintOf(s, target);
  // 工人在目标覆盖格上的最近距离（同格也算 0）
  const dx = Math.max(target.x - worker.x, 0, worker.x - (target.x + n - 1));
  const dy = Math.max(target.y - worker.y, 0, worker.y - (target.y + n - 1));
  return dx + dy <= radius;
}

/**
 * 驻军加成：站在自家「可驻军」建筑上的部队多一层掩护。
 *
 * 为什么给护甲而不是"藏进建筑里"：藏进去要一整套进出动作和"里面的人算不算占格"
 * 的判定，而玩家真正想要的是"这座塔是个可以守的地方"。护甲 + 视野就是这句话。
 */
export function garrisonBonus(s: GameState, unit: Unit): number {
  if (unitLayer(s, unit) !== 'ground') return 0;
  const here = buildingAt(s, unit.x, unit.y);
  if (!here || here.owner !== unit.owner) return 0;
  if (here.id === unit.id) return 0;
  const d = utype(s, here.type);
  if (!d.garrison) return 0;
  if (underConstruction(here)) return 0;
  return CONFIG.garrisonArmor;
}

export function unitById(s: GameState, id: string): Unit | undefined {
  return s.units.find((u) => u.id === id);
}

export function unitsOf(s: GameState, p: PlayerId): Unit[] {
  return s.units.filter((u) => u.owner === p);
}

/**
 * 战斗单位数。**规则层不再拿它卡人**，只剩 AI 用它给自己设产兵上限。
 *
 * 编制只数战斗单位，建筑不算。以前的写法是"谁在场上都算一个编制"，
 * 于是盖了四座磨坊 + 两座军营，编制就先去掉了六个，产线直接堵死——
 * 模拟里出现过一方 24 个单位里只有 4 个能打仗、金库压着一万二，
 * 然后就再也造不出兵、也打不下城，两边耗到第 200 回合。
 * 建筑本来就不该住人：它是工地，不是部队。
 */
export function armySize(s: GameState, p: PlayerId): number {
  // 召唤物的上限由召唤者自己的 summon.max 管。
  // 统计含货舱、太空货箱、在途火箭、烂柯棋局与航母甲板上的己方存活单位，避免装车绕开编制计数。
  let n = 0;
  for (const u of allOwnedUnits(s, p, { includeTimeGap: true })) {
    const d = utype(s, u.type);
    if (d.category === 'building') {
      // 建筑一般不计编制，但产兵点可以按数据吃编制（produce.pop）：
      // 一座能就地补兵的前线基地，本来就该占掉你一格常备名额。
      n += producePop(d);
      continue;
    }
    if (d.summonedOnly || u.summoned) continue;
    n += 1;
  }
  for (const rec of stowedAirwingRecords(s)) {
    if (rec.owner !== p) continue;
    const d = utype(s, rec.plane.type);
    if (d.category === 'building' || d.summonedOnly) continue;
    n += 1;
  }
  return n;
}

export function cityById(s: GameState, id: string): City | undefined {
  return s.cities.find((c) => c.id === id);
}

/**
 * 某格属于哪座城市。
 *
 * `board` 不给就是地球。城市目前只在地球上，所以这条的默认值**恰好**是对的；
 * 但将来往月面/站里放城时，调用点必须显式传图，否则会"问月球那一格、
 * 拿到地球同坐标的城"。
 */
export function cityAt(s: GameState, x: number, y: number, board: BoardId = EARTH): City | undefined {
  const tile = tileAtOn(s, board, x, y);
  if (!tile?.cityId) return undefined;
  return cityById(s, tile.cityId);
}

/** 某方控制的城市 */
/** 接管一座废墟要花的重建费：按城市的耐久规模算，越高级的城越贵 */
export function rebuildCost(city: City, free = false): number {
  // 肉鸽里占领敌城没有回报，再收重建费就是倒贴（见 MatchConfig.freeRebuild）
  if (free) return 0;
  return Math.round(city.maxHp * 2.5);
}

export function cityCaptureProblem(s: GameState, unit: Unit, city: City): string | null {
  const def = utype(s, unit.type);
  if (unit.hp <= 0 || boardIdOf(unit) !== boardIdOf(city) || def.category === 'building' ||
      isNaval(def) || def.move <= 0 || unitLayer(s, unit) !== 'ground') {
    return '只有同一张图上能走动的地面部队可以入驻重建';
  }
  for (const h of hooksOfUnit(s, unit)) {
    const reason = h.canCaptureCity?.({ state: s, unit, city });
    if (reason) return reason;
  }
  return null;
}

export function cityGarrison(s: GameState, city: City): Unit[] {
  const board = boardIdOf(city);
  return s.units.filter((u) =>
    u.hp > 0 && u.owner === city.owner && boardIdOf(u) === board && unitLayer(s, u) === 'ground' &&
    utype(s, u.type).category !== 'building' &&
    distBetweenUnits(s, u, city) === 0);
}

export function citiesOf(s: GameState, p: PlayerId): City[] {
  return s.cities.filter((c) => c.owner === p);
}

/** 进出废墟照常走子。选择重建时才检查入驻、敌军和费用。 */
export function rebuildProblem(s: GameState, unit: Unit, city: City): string | null {
  if (!neutralFacilities(s.config) || !city.ruined) return '此处没有可重建的废墟';
  if (unit.owner !== s.current) return '只能用当值席位的单位重建';
  const problem = cityCaptureProblem(s, unit, city);
  if (problem) return problem;
  if (distBetweenUnits(s, unit, city) !== 0) return '陆军入驻废墟后才能重建';
  if (s.units.some((u) => u.hp > 0 && boardIdOf(u) === boardIdOf(city) && unitLayer(s, u) === 'ground' &&
      !sameTeam(s, u.owner, unit.owner) && distBetweenUnits(s, u, city) === 0)) {
    return '敌军仍在城址内，暂时无法重建';
  }
  const price = rebuildCost(city, s.config.freeRebuild === true);
  return s.players[unit.owner].gold < price ? `重建需要 ${price} 金` : null;
}

export function rebuildActionFor(s: GameState, city: City): Extract<Action, { type: 'REBUILD' }> | null {
  if (!city.ruined || !neutralFacilities(s.config)) return null;
  const unit = s.units.find((u) => u.owner === s.current &&
    boardIdOf(u) === boardIdOf(city) && distBetweenUnits(s, u, city) === 0 &&
    rebuildProblem(s, u, city) === null);
  return unit ? { type: 'REBUILD', unitId: unit.id, cityId: city.id } : null;
}

/** 重建按钮和结算共用此值。在清除 formerOwner 之前按本次破城归属计算。 */
export function rebuiltCityHp(s: GameState, city: City, owner: PlayerId): number {
  const fortified = (s.config.campaignV2 || s.config.fortifiedRebuild) && city.formerOwner === owner &&
    supportsFortifiedRebuild(s.config);
  return Math.max(1, Math.ceil(city.maxHp * (fortified ? CITY.fortifiedRebuildHpRatio : CITY.captureHpRatio)));
}

function finishCityRebuild(s: GameState, unit: Unit, city: City): void {
  const price = rebuildCost(city, s.config.freeRebuild === true);
  const previous = city.formerOwner ?? city.owner;
  city.hp = rebuiltCityHp(s, city, unit.owner);
  s.players[unit.owner].gold -= price;
  city.owner = unit.owner;
  city.ruined = false;
  delete city.formerOwner;
  city.capturedTurn = s.turn;
  const prefix = neutralFacilities(s.config) ? '' : '入驻废墟，';
  pushLog(s, unit.owner, `${prefix}支付 ${price} 金重建，${cityName(city)} 归你`, true);
  for (const h of hooksOfUnit(s, unit)) {
    h.onCityCaptured?.({ state: s, unit, city, prevOwner: previous ?? unit.owner });
  }
  s.winner = checkWinner(s);
  if (previous) retireLostSeat(s, previous);
}

function doRebuild(s: GameState, unitId: string, cityId: string): ActionResult {
  const unit = unitById(s, unitId);
  const city = cityById(s, cityId);
  if (!unit || !city) return { ok: false, reason: '单位或城址不存在' };
  const problem = rebuildProblem(s, unit, city);
  if (problem) return { ok: false, reason: problem };
  finishCityRebuild(s, unit, city);
  refreshMemory(s);
  return { ok: true, state: s };
}

/**
 * 这一局的城市边长（缺省 2，扩展可以要求 3）。
 *
 * 读 config 而不是 CITY.size：城市会大到 3×3，而"建一座城要占几格"
 * 在建城、画城、摆城（沙盒）三处都要问，各读各的常量迟早对不上。
 */
export function citySizeOf(s: GameState): number {
  const n = Math.round(s.config.citySize ?? CITY.size);
  if (!Number.isFinite(n) || n < CITY.size) return CITY.size;
  return n;
}

/** 单位到城市方块的最短曼哈顿距离 */
export function distToCity(unit: { x: number; y: number }, city: City): number {
  const cx = Math.min(Math.max(unit.x, city.x), city.x + city.size - 1);
  const cy = Math.min(Math.max(unit.y, city.y), city.y + city.size - 1);
  return Math.abs(unit.x - cx) + Math.abs(unit.y - cy);
}

/**
 * 某一格（**含它自己的四邻**）是否满足一组邻里要求。
 *
 * 选址（`adjacent`）和产地条件（`produceNear`）共用这一份几何：
 * 两处如果各写一遍，"2×2 的建筑一半压在山脊上"这种边界迟早会算出两个答案
 * ——玩家看到的是"炉子明明靠着山，怎么说没有森林"。
 */
/**
 * 一块占地 n×n 的地，命中了多少**不同**的邻里目标。
 *
 * 数"目标"而不是"格数"：2×2 的炉子四邻会重复看到同一块灵田，
 * 按格数会数成两块，于是玩家遇到"我明明只有一块灵田，怎么就能造了"。
 * 地形按坐标去重、单位按 id 去重，两种命中合在一个计数里
 * （spec 只写一种时，就是那种东西的个数）。
 *
 * 单位按**阵营**过滤：敌方灵田不该给你的炉子供灵。以前这里不判阵营，
 * "挨着敌方军营"这类要求会稀里糊涂地被敌人满足。
 */
function nearSpecCount(
  s: GameState,
  board: BoardId,
  x: number,
  y: number,
  n: number,
  spec: NearSpec,
  owner: PlayerId,
): number {
  const terrain = spec.terrain ?? [];
  const units = spec.unit ?? [];
  if (terrain.length === 0 && units.length === 0) return 0;
  const hits = new Set<string>();
  const look = (tx: number, ty: number): void => {
    if (!inBoundsOn(s, board, tx, ty)) return;
    const tile = tileAtOn(s, board, tx, ty);
    if (tile && terrain.includes(tile.terrain)) hits.add(`t:${tx},${ty}`);
    for (const u of unitsAtOn(s, board, tx, ty)) {
      if (u.owner === owner && units.includes(u.type)) hits.add(`u:${u.id}`);
    }
  };
  for (let dy = 0; dy < n; dy++) {
    for (let dx = 0; dx < n; dx++) {
      const tx = x + dx;
      const ty = y + dy;
      look(tx, ty);
      for (const [ox, oy] of DIRS) look(tx + ox, ty + oy);
    }
  }
  return hits.size;
}

/** 一组邻里要求满不满足（`count` 默认 1 = 有其中之一就够了） */
function adjacentSatisfied(
  s: GameState,
  board: BoardId,
  x: number,
  y: number,
  n: number,
  spec: NearSpec,
  owner: PlayerId,
): boolean {
  return nearSpecCount(s, board, x, y, n, spec, owner) >= (spec.count ?? 1);
}

/**
 * 一条邻里要求怎么说给玩家听：`森林`、`2 个灵田`。
 *
 * 产地条件（produceAt 的拒绝理由）和兵种说明（info.ts）共用一份：
 * 两处各写一遍就会出现"面板说缺 2 块灵田、点下去只说缺灵田"这种对不上的提示。
 */
export function nearSpecText(spec: NearSpec, nameOf: (id: string) => string): string {
  const parts = [
    ...(spec.terrain ?? []).map((t) => terrainNameOf(t)),
    ...(spec.unit ?? []).map(nameOf),
  ];
  const need = spec.count ?? 1;
  return need > 1 ? `${need} 个${parts.join('或')}` : parts.join('或');
}



/**
 * @deprecated 2026-11-08 起「军工供货」已删除，**生产代码不要再调用**。
 *
 * 产兵建筑现在按自己的档位出兵（见 doRecruit 的 camp 分支），这条"离它最近的
 * 己方城市的时代"不再是任何规则的一部分。
 *
 * 留着它只有一个原因：`scripts/baselines/ai-*.ts` 是冻结的 AI 快照，带 sha256
 * 校验、一个字都不能改，而那几份快照仍然 import 这个名字来做 A/B 对照。
 * 新写的任何东西都不要用它——那等于把删掉的供货逻辑又请回来。
 */
export function supplyEraAt(
  s: GameState,
  owner: PlayerId,
  at: { x: number; y: number },
): number {
  const own = citiesOf(s, owner);
  if (own.length === 0) return 1;
  return own.reduce((a, b) => (distToCity(at, a) <= distToCity(at, b) ? a : b)).era;
}

/**
 * 克隆状态时的预处理：`state.itemTable` 里是带 `onUse` 函数的物品定义（缓存，不是存档数据）；
 * `structuredClone` 遇到函数会抛。克隆前摘掉，克隆后重新按扩展拼回来——
 * 否则 `next` 上的物品动作会找不到定义。
 */
function withoutItemTable(s: GameState): GameState {
  if (!('itemTable' in s)) return s;
  const { itemTable: _drop, ...rest } = s as GameState & { itemTable?: unknown };
  return rest as GameState;
}

export function cloneState(s: GameState): GameState {
  const next = structuredClone(withoutItemTable(s));
  if ('itemTable' in s) next.itemTable = itemTableFor(next.config.expansionIds);
  return next;
}

/** 单步结算复制可写字段。兵种定义归这一局共享，地形在实际改格子时复制。 */
function cloneActionState(s: GameState): GameState {
  const { tiles, unitTypes, boards, ...mutable } = s;
  const next: GameState = { ...structuredClone(withoutItemTable(mutable as GameState)), tiles: shareBoardTiles(tiles), unitTypes };
  if ('itemTable' in s) next.itemTable = itemTableFor(next.config.expansionIds);
  if (boards) {
    next.boards = Object.fromEntries(Object.entries(boards).map(([id, { tiles, ...grid }]) =>
      [id, { ...structuredClone(grid), tiles: shareBoardTiles(tiles) }]));
  }
  return next;
}

// ── 奇想兵种包：魔法、属性、状态 ─────────────────────────────────────────
//
// 这一整段只在"兵种自己写了对应字段"时才有非零结果，所以内置兵种
// 和旧扩展一个都不受影响。之所以可以无条件待在 rules.ts 里而不是挂在
// 扩展钩子上：钩子只能改数值，而状态、召唤、复活这些是**副作用**，
// 塞进纯函数钩子会让界面上的伤害预览偷偷改变游戏状态。
//
// 代价是规则层仍然"认识"这些机制；收益是它是纯的、可测的、存档不用记
// "这局有没有开魔法"。选中了「奇想·法则」这个前置包才让这些字段的兵进场，
// 于是前置包本身就成了总开关。

/**
 * 这个兵种在不在空中层。
 *
 * 能力化之后（2026-12-30）判据是能力钩子 `airLayer`（「飞行」`fly-over`）；
 * `layer === 'air'` 只留作旧数据兼容（老存档 / 兵种编辑器捏的兵种表）。
 * 飞行层是原版规则的一部分（占不占格渗进寻路、产兵位、攻击距离），
 * 能力只是表达方式，规则代码不依赖某个扩展包。
 */
export function airLayer(def: UnitTypeDef): boolean {
  /*
   * 两条判据：
   *   · 能力钩子 `airLayer` —— 「飞行」（id `fly-over`，hooks: { crossesWater: true, airLayer: true }）。
   *     所有飞行兵种都挂它（2026-12-30 能力化）。
   *   · `layer === 'air'` —— 旧写法兼容：老存档 / 兵种编辑器捏出来的旧数据里
   *     兵种表还写着这个字段，照旧当空中层。
   *
   * 「掠空」（`fly`，只带 crossesWater、不带 airLayer）是另一种状态：能过水但在地面层。
   */
  return hasFlag(def, 'airLayer') || def.layer === 'air';
}

/** 静态占格层。水域通行仍由 domain 决定。 */
export function defLayer(def: UnitTypeDef): UnitLayer {
  return airLayer(def) ? 'air' : def.layer === 'underwater' ? 'underwater' : 'ground';
}

export function underwaterLayer(def: UnitTypeDef): boolean {
  return defLayer(def) === 'underwater';
}

export function unitLayer(s: GameState, u: Unit): UnitLayer {
  /* 击落状态最优先：生效期间把飞行单位按到地上（修真包「击落」负面影响，状态键 `grounded`）。
   * 放在实例层之前——被击落的单位即使之前被御空写过 `u.layer='air'` 也要按到地上。 */
  if ((u.status?.['grounded'] ?? 0) > 0) return 'ground';
  /* 实例层（御空/踏空/腾空/主动落地/海鳗）——美术也读这里定高度 */
  if (u.layer) return u.layer;
  if (modulesOf(u).length > 0 && hasHoverModule(s, u)) return 'air';
  return defLayer(utype(s, u.type));
}

export function isAirborne(s: GameState, u: Unit): boolean {
  return unitLayer(s, u) === 'air';
}

export function isUnderwater(s: GameState, u: Unit): boolean {
  return unitLayer(s, u) === 'underwater';
}

/** 占格查询只看指定层。展示和攻击选择用 unitsAtOn 获取整叠。 */
export function unitInLayerOn(s: GameState, board: BoardId, x: number, y: number, layer: UnitLayer = 'ground'): Unit | undefined {
  return s.units.find(u => boardIdOf(u) === board && coversTile(s, u, x, y) && unitLayer(s, u) === layer);
}

/** 同一格上的全部单位。水下、地面、空中各一名，另计可驻军建筑。 */
export function unitsAt(s: GameState, x: number, y: number): Unit[] {
  return s.units.filter((u) => coversTile(s, u, x, y));
}

/**
 * 同一格上的全部单位，**只看某一张图**。
 *
 * 和 `unitsAt` 一样是"全收"（三层和建筑都算），区别只有按图过滤。
 * 这一层多图判定尤其要紧：空间站是 5×5 / 7×7 的小图，坐标很容易和地球撞号，
 * 不按图筛的结果就是"站里空着的甲板显示有 3 个人"。
 */
export function unitsAtOn(s: GameState, board: BoardId, x: number, y: number): Unit[] {
  return s.units.filter((u) => boardIdOf(u) === board && coversTile(s, u, x, y));
}

/** 这个单位这一下的攻击属性（运行时覆盖优先，至尊法师轮换写的就是它） */
export function elementOf(s: GameState, u: Unit): Element | undefined {
  return elementOfUnitIn(u) ?? elementOfDef(utype(s, u.type));
}

/**
 * 弹药：原来是 `Unit.ammoLeft`。
 *
 * 只有奇想包的炼金术士用（兵种字段 `ammo` = 上限）；键存在 `custom.ammoPlus.left`，
 * 读写只走下面两个函数（和 `firedTurn` 同一个套路）。
 */
export const AMMO_KEY = 'ammoPlus';

/** 这个单位还剩几发弹药（没写过 = 满的；没写 ammo 的兵种 = 0） */
export function ammoLeftOf(s: GameState, u: Unit): number {
  const def = utype(s, u.type);
  const max = ammoOf(def);
  const v = (u.custom?.[AMMO_KEY] as { left?: number } | undefined)?.left;
  return typeof v === 'number' ? Math.max(0, v) : max;
}

/** 改弹药余量（≥ 0；没写 ammo 的兵种无操作） */
export function setAmmoLeft(s: GameState, u: Unit, n: number): void {
  const def = utype(s, u.type);
  if (ammoOf(def) <= 0) return;
  const c = { ...(u.custom ?? {}) };
  c[AMMO_KEY] = { left: Math.max(0, Math.round(n)) };
  u.custom = c;
}

/** 弹药打光了吗：没写 ammo 的兵种永远 false */
export function outOfAmmo(s: GameState, u: Unit): boolean {
  const def = utype(s, u.type);
  if (ammoOf(def) <= 0) return false;
  return ammoLeftOf(s, u) <= 0;
}

/**
 * 实际射程。
 *
 * 只有一种情况会和兵种表不一样：弹药打光。炼金术士扔完六瓶之后不是"废了"，
 * 而是"退回近战"——它还有 atk，只是不再有那一段魔法伤害。
 */
export function effectiveRange(s: GameState, u: Unit, expansions = activeExpansions(s)): number {
  const def = utype(s, u.type);
  // 物品（远征装备等）：`ItemDef.mods.range`
  // 和 `def.range` 一起进：弹药打光退回近战时射程本来就是 1（不叠加）。
  let range = def.range + (u.items?.length ? itemModsOf(s, u).range : 0);
  if (ammoOf(def) > 0 && outOfAmmo(s, u)) return 1;
  // 状态改射程（2026-12-04 状态并表 第 3 步；族 6 的灵目术用它 +1）
  //
  // 放在扩展之前：和面板 `effectiveStats()` 的顺序保持一致，
  // 否则会出现"面板写 4 格、实际只够 3 格"。两边顺序不一致是这个仓库
  // 反复踩过的坑（护甲百分比那条注释讲过同一个问题）。
  for (const [key, val] of orderedStatuses(u.status)) {
    if (isImmuneToStatus(s, u, key)) continue;
    if (val <= 0) continue;
    const sdef = STATUS_REGISTRY[key];
    if (sdef?.modifyRange) range = sdef.modifyRange(s, u, val, range);
  }
  // 扩展可以再改（浓雾封顶、暴雨缩短）。放在技能之后，
  // 因为"天气"是场上条件，该对任何来源的射程一视同仁。
  for (const e of expansions) {
    if (e.hooks.modifyRange) range = e.hooks.modifyRange({ state: s, unit: u, range });
  }
  return Math.max(1, range);
}

/** 只用于排除一定够不到的目标。高差最多延伸一格，独立武器和目标相关的扩展交给完整判定。 */
export function attackSearchRadius(s: GameState, u: Unit, expansions = activeExpansions(s)): number {
  const def = utype(s, u.type);
  if (def.armorFrame || expansions.some((e) => e.hooks.modifyRangeAgainst)) return Infinity;
  return effectiveRange(s, u, expansions) + 1;
}

/**
 * 攻击距离：**地面打空中时 +1**。
 *
 * 同格上空占一格射程。地面近战能打正上方，移到相邻格的上空才够不着。
 *   · 射程 1 的步兵打不到**隔壁那格**的飞行单位；
 *   · 射程 2 的弓手只在"零到一格"内打得中，两格开外就够不着了；
 *   · 但飞行单位"压着打"（同一格）时距离算 0+1=1，脚下的兵还是能还手——
 *     这是空中单位本来就有的交易：贴脸打会被反击，隔着一格才是安全的。
 * 空中打地面、空中打空中、地面打地面都按正常距离算。
 *
 * 攻击判定、反击判定、以及所有"隔几格才打折/才加成"的能力都读它，
 * 免得出现"射程算得到、伤害却按旧距离打折"这种两套账。
 */
export function strikeDistance(s: GameState, attacker: Unit, defender: Unit): number {
  // 多格单位按最近边算：打一座 2×2 兵营的右下角，本该是一格
  // 周期边界（无限空间）：distBetweenUnits 已经按 wrap 绕圈，这里不用再判
  const d = distBetweenUnits(s, attacker, defender);
  if (!isAirborne(s, attacker) && isAirborne(s, defender)) return d + 1;
  return d;
}

/** 单位自身的护甲，地形和光环等修正另算。 */
function ownArmorOf(s: GameState, u: Unit, items?: StatItem[]): number {
  const def = utype(s, u.type);
  // 物品（远征装备等）：`ItemDef.mods.armor` / `armorPct`
  const im = itemModsOf(s, u);
  let base = def.armor + (u.armorBonus ?? 0) + im.armor;
  if (im.armorPct) base += Math.max(1, Math.round(base * (im.armorPct / 100)));
  if (items && (im.armor || im.armorPct)) items.push({ label: '装备', delta: base - (def.armor + (u.armorBonus ?? 0)) });
  return applyBaseStatModifiers(def, u, 'ownArmor', base, items);
}

/*
 * ── 魔法段 / 元素倍率：**已经全搬进奇想包**（2026-12-05，3-1 收尾）──
 *
 * 原来这里有三个函数：`magicSegment` / `magicDamageOf` / `applyElementMul`。
 * 归位检查发现**只有奇想包在用**（`fantasy/skills.ts` 走 `c.api` 调的），
 * 核心自己一次都不调——所以它们跟着魔法一起搬走了（`fantasy/magic.ts`
 * 的 `magicOf` / `elementMul`）。
 *
 * 需要"这一下能打多少魔法"的地方，去调 `magicDamageOf` 的替代品：
 *   · 结算 → `ExpansionHooks.extraTrueDamage`（奇想包 `fantasyExtraTrueDamage`）
 *   · 预览/技能评分 → `fantasy/magic.ts` 的 `magicOf`
 *
 * `applyElementMul` 也一起走了：属性倍率只对带属性的兵有意义，
 * 而带属性的兵只有奇想包有。
 */

/**
 * 出手方的攻击力：基础 + 光环 + 状态修正（威吓、狂暴……）。
 * 单位和城市共用这一段——攻城时"我的兵被威吓了"照样该少打几下城墙，
 */
export function attackPowerNow(s: GameState, attacker: Unit): number {
  // 圣剑勇者这类"永久变强"的加成记在单位身上，不进兵种表（见 types 的 atkBonus）
  let atkNow = utype(s, attacker.type).atk + (attacker.atkBonus ?? 0) + auraBonusOf(s, attacker).atk;
  // 物品（远征装备等）：`ItemDef.mods.atk` / `atkPct`
  {
    const im = itemModsOf(s, attacker);
    atkNow += im.atk;
    if (im.atkPct) atkNow = Math.round(atkNow * (1 + im.atkPct / 100));
  }
  /*
   * 百分比光环（杀伐阵）：加在"基础 + 加法光环"之后、状态之前。
   *
   * 位置要和 effectiveStats 里那段一模一样——面板写 +10%、打出来 +0 是
   * 这套代码里最难查的偏差（护甲那边专门留过一条注释讲同一个坑）。
   * 取整用四舍五入，和另一处百分比（虚咒）一致。
   */
  const atkPct = allyAtkPctOf(s, attacker);
  if (atkPct) atkNow = Math.round(atkNow * (1 + atkPct.value));
  const chalAtkPct = challengeEnemyAtkPct(s, attacker.owner);
  if (chalAtkPct > 0) atkNow = Math.round(atkNow * (1 + chalAtkPct / 100));
  for (const [key, val] of orderedStatuses(attacker.status)) {
    if (isImmuneToStatus(s, attacker, key)) continue;
    const sdef = STATUS_REGISTRY[key];
    if (sdef?.modifyAtk) atkNow = sdef.modifyAtk(s, attacker, val, atkNow);
  }
  return atkNow;
}

import {
  STATUS_REGISTRY,
  addStatusLayer,
  registerStatus,
  registerPutStatusImpl,
  registerStatusRemoveGateImpl,
  dropStatusData,
  consumedByFreeShot,
  blocksDebuffsOf,
  isDebuffStatus,
  statusTraitDepth,
  statusGrantsHidden,
  clearStatusesGrantingHidden,
} from './statuses.ts';
import type { StatusDef } from './statuses.ts';

/*
 * 状态注册表已经搬到 `statuses.ts`（那一层扩展能 import，不会把 rules 拖进环）。
 * 这里 re-export 只是为了让既有的 `import { STATUS_REGISTRY } from './rules.ts'`
 * 继续能用；新代码请直接从 `./statuses.ts` 取。
 */
export { STATUS_REGISTRY, registerStatus };

/*
 * 核心自己保留的五条状态。
 *
 * 中毒、灼烧已经搬到奇想包（`fantasy-packs.ts`）：它们是那个包的内容，
 * 关掉奇想之后核心不该还留着一份"没人会贴的状态"。注册表本身在
 * `statuses.ts`——那一层扩展也能 import，且不会把 rules 拖进环里。
 */
/** 此单位是否免疫指定状态（按状态的 debuffTier 与单位的 immuneDebuffTier 比对） */
export function isImmuneToStatus(s: GameState, target: Unit, key: string): boolean {
  const def = STATUS_REGISTRY[key];
  /*
   * 2026-12-04 状态并表 第 9 步：改读 `tier` + 判 `polarity`，不再读 `debuffTier`。
   *
   * 为什么要改：`debuffTier` 是并表前的旧字段，迁移时只给 5 条状态填了
   * （中毒/灼烧/诅咒/减速/咒缚/虚弱/仙帝凝视），而 `tier` 35 条全填了。
   * 免疫读旧字段，结果「沉默」——明明是一级负面——免疫挡不住。
   *
   * 判 `polarity` 是**让语义正确**：只有负面才该被"免疫负面"挡。
   * 中立（仙帝凝视）没有等级、不算负面；增益更不该被"免疫负面"挡掉，
   * 否则圣洁免疫的单位连自己的治疗丹都吃不上。
   */
  if (def?.polarity !== 'debuff') return false;
  const tier = def.tier;
  if (tier == null || tier <= 0) return false;
  if (immuneDebuffTierOf(utype(s, target.type), abilitiesOf(s, target)) >= tier) return true;
  /* 免疫所有负面（`diffBlocksDebuff`，渡劫「万邪不侵」这类）：不知道施加来源时
   * 按"来源深度 0"问——普通负面被挡；收容物负面（状态自身带深度）也放行。 */
  return rejectsAllDebuffsOn(s, target, key);
}


/**
 * 贴状态的**唯一实现**：注册校验 + 挡负面（诸邪辟易）+ 取较大的回合数。
 *
 * 三件事只写在这一处，`putStatusOn` 也调它。**不判兵种等级免疫**——
 * 那件事需要 `GameState`，所以在 `putStatusOn` 那一层加。
 *
 * ── 2026-12-04（T3 第 1、3、4 步之后）谁在调它 ────────────────────
 *
 * 只有 `putStatusOn` 一个调用点。以前 `abilityApi.putStatus` 也直接调它
 * （因为接口签名里没有 `state`，判不了等级免疫），现在签名补上了 `s`，
 * 那个入口已经改走 `putStatusOn`。
 *
 * **新代码不要直接调它**：少判一道等级免疫，就等于开了第二个答案。
 */
function putStatusNoState(target: Unit, key: string, turns: number): boolean {
  if (!Object.prototype.hasOwnProperty.call(STATUS_REGISTRY, key)) {
    throw new Error(`未注册的状态「${key}」：先用 registerStatus() 注册，再调用 putStatus()`);
  }
  if (STATUS_REGISTRY[key]?.polarity === 'debuff' && blocksDebuffsOf(target)) return false;
  const st = (target.status ??= {});
  if ((st[key] ?? 0) >= turns) return false;
  st[key] = turns;
  return true;
}

/**
 * 状态施加前的「能力裁决」（2026-12-19，用户定的「信息深度」时机）。
 *
 * 核心只负责**问**：把「谁要给谁贴什么状态」交给目标身上挂着 `diffStatusEffect`
 * 钩子的能力；至于「该不该被挡」的深度比较，全由收容物扩展在自己的钩子里算。
 * 返回值：
 *   · `undefined` → 没有任何能力表态，核心照它原来的免疫规则走；
 *   · `true`      → 有能力的裁决结果是「否决这次施加」；
 *   · `false`     → 有能力的裁决结果是「放行」——连目标的一般免疫也压掉。
 *
 * 只有目标身上的能力会被问（「状态抗性」挂在目标上）。施加方那条能力的深度由
 * 扩展钩子自己从 `sourceAbility` 去查（`abilityById(...)`）。
 */
function statusApplyGate(
  s: GameState,
  target: Unit,
  key: string,
  turns: number,
  source?: Unit,
  sourceAbility?: string,
): boolean | undefined {
  if (rejectEffectGate(s, target, 'status', sourceAbility, source)) return true;
  const ids = abilitiesOf(s, target);
  const def = utype(s, target.type);
  const all = [...(def.abilities ?? []), ...(ids ?? [])].filter((id) => !( target.abilitiesOff ?? []).includes(id));
  for (const id of new Set(all)) {
    const hook = abilityById(id)?.hooks?.diffStatusEffect;
    if (!hook) continue;
    const verdict = hook({ state: s, target, status: key, turns, source, sourceAbility });
    if (verdict === true) return true;
    if (verdict === false) return false;
  }
  return undefined;
}

/**
 * 目标身上有没有能力声明「这条负面不收」（`AbilityHooks.diffBlocksDebuff`）。
 *
 * 2027-01-02：渡劫「万邪不侵」从「只挡 tier≤3 的负面」改成「免疫所有负面」。
 * 和 `diffStatusEffect` 分开：那个按信息深度比大小（更深的能力能压过抵抗方），
 * 这条是「免疫所有负面」——收容物的负面不归它管（`infoDepth > 0` 的来源 / 状态自身
 * 有深度都算收容物），所以这里把查好的 `infoDepth` 交给钩子自己判。
 *
 * 只看目标身上的能力：天赋 + 后天的（和 `statusApplyGate` 同一套筛选）。
 */
function rejectsAllDebuffsOn(s: GameState, target: Unit, key: string, sourceAbility?: string): boolean {
  if (!isDebuffStatus(key)) return false;
  const ids = abilitiesOf(s, target);
  const def = utype(s, target.type);
  const all = [...(def?.abilities ?? []), ...(ids ?? [])].filter((id) => !(target.abilitiesOff ?? []).includes(id));
  const infoDepth = Math.max(abilityInfoDepthOf(sourceAbility), statusTraitDepth(STATUS_REGISTRY[key]));
  for (const id of new Set(all)) {
    const hook = abilityById(id)?.hooks?.diffBlocksDebuff;
    if (!hook) continue;
    if (hook({ state: s, target, status: key, sourceAbility, infoDepth }) === true) return true;
  }
  return false;
}

/**
 * 「强制位移前」的裁决（2026-12-19，给孽蜥的「空间抗性」这类对策用）。
 *
 * 和 `statusApplyGate` 同形：核心只问目标身上挂着 `diffDisplace` 钩子的能力，拿回
 * 「能不能被搬走」的结论：`true` = 否决（留在原地）、`false` = 放行、`undefined` = 不表态。
 *
 * 目前只有恐怖老人的三处强制位移会调它（捕猎 / 回归 / 口袋脉冲），以及收容物自己的
 * 强拉强拽类效果要调的话也走这一个。
 */
function displaceGateInner(
  s: GameState,
  target: Unit,
  source?: Unit,
  sourceAbility?: string,
  to?: { board?: BoardId; x?: number; y?: number },
): boolean | undefined {
  if (rejectEffectGate(s, target, 'displace', sourceAbility, source)) return true;
  const ids = abilitiesOf(s, target);
  const def = utype(s, target.type);
  const all = [...(def.abilities ?? []), ...(ids ?? [])].filter((id) => !( target.abilitiesOff ?? []).includes(id));
  for (const id of new Set(all)) {
    const hook = abilityById(id)?.hooks?.diffDisplace;
    if (!hook) continue;
    const verdict = hook({ state: s, target, source, sourceAbility, to });
    if (verdict === true) return true;
    if (verdict === false) return false;
  }
  return undefined;
}

/**
 * **「这一下影响到这名单位」的统一闸门**（信息深度裁决）。
 *
 * 引擎在「对某单位产生影响」的地方（伤害 / 状态 / 位移 / 心智 / 死亡）问一遍扩展：
 * 有没有谁不允许这个影响落在 `target` 身上。返回 `true` = **无效化**（不产生任何后果）。
 *
 * 判深度归扩展（`rejectEffect` 钩子）自己算——例：「绝对排斥动力装甲」深度 5000，
 * 凡是深度 < 5000 的影响（含普通攻击 0）全部拒收；内生损耗（`attrition`）不拒。
 * 不挂这个钩子 = 没有闸门（行为与以前完全一样）。
 */
function rejectEffectGate(
  s: GameState,
  target: Unit,
  kind: 'damage' | 'status' | 'displace' | 'mind' | 'kill' | 'spawn' | 'item-spawn',
  sourceAbility?: string,
  source?: Unit,
  attrition?: boolean,
  /** 显式给这次影响的深度（`killUnit` 的「拦截死亡」用：拦截方是死亡终结本身，能力 id 不在凶手身上） */
  sourceDepth?: number,
): boolean {
  for (const e of activeExpansions(s)) {
    const hook = e.hooks.rejectEffect;
    if (!hook) continue;
    const depth = typeof sourceDepth === 'number'
      ? sourceDepth
      : (sourceAbility !== undefined ? abilityInfoDepthOf(sourceAbility) : 0);
    if (hook({ state: s, target, kind, sourceAbility, sourceDepth: depth, source, attrition: attrition === true })) return true;
  }
  return false;
}

/** 「世界事件」通知（R4 / D3「常态」用，2026-12-24 晚加）：核心知道哪儿是时代升级 / 种类数新高，通知扩展 */
function fireWorldEvent(s: GameState, kind: 'era' | 'kinds', player?: PlayerId): void {
  for (const e of activeExpansions(s)) {
    e.hooks.onWorldEvent?.({ state: s, kind, player });
  }
}

/**
 * 「有单位刚生成 / 变化」：发一次 `onWorldEvent(kind:'kinds')` 让扩展（常态）自己看一眼
 * 某方单位种类数有没有超过它自己记的历史最高（核心不认识「种类数」的口径，也不 import 收容包）。
 */
function notifyKindsIfNew(s: GameState, player?: PlayerId): void {
  fireWorldEvent(s, 'kinds', player);
}

/**
 * 「生成单位前的信息深度裁决」（2026-12-24 用户定）。
 *
 * 某一格要**造 / 生成一个单位**时，如果这个格子被现实稳定光环（初始深度 90）覆盖，
 * 就进行信息深度裁决：来源能力深度 < 100 的生成被**无效化**（不生成）。
 *
 * 和别的 rejectEffect 一样：核心只问，判定交给扩展的 `rejectEffect` 钩子
 * （它是按「目标单位」问的；生成前还没有单位，这里临时造一个**归属待定/不落盘**的
 * 目标壳，只为了让钩子拿到「这一格」——钩子只看 target 的坐标/兵种/主人）。
 * `sourceAbility` 是「哪条能力在生成这个单位」（没来源 = 深度 0）。
 */
function rejectSpawnGate(
  s: GameState,
  owner: PlayerId,
  type: string,
  x: number,
  y: number,
  board?: BoardId,
  sourceAbility?: string,
  copyOf?: Unit,
): boolean {
  const def = s.unitTypes[type];
  if (!def) return false;
  /* 目标壳：不进 s.units、不占 id（seq 不动）——只给钩子看「这一格 / 这个兵种 / 这个主人」 */
  const shell: Unit = { id: '', type, owner, x, y, hp: def.maxHp, kills: 0, moved: false, acted: false };
  if (board && board !== EARTH) shell.board = board;
  const sourceDepth = sourceAbility !== undefined ? abilityInfoDepthOf(sourceAbility) : 0;
  for (const e of activeExpansions(s)) {
    const hook = e.hooks.rejectEffect;
    if (!hook) continue;
    if (hook({ state: s, target: shell, kind: 'spawn', source: copyOf, sourceAbility, sourceDepth })) return true;
  }
  return false;
}

/**
 * 「生成物品前的信息深度裁决」（2026-12-24 晚用户定）：和 `rejectSpawnGate` 对称——
 * 某一格要**放一件物品**（写进 `state.drops`）时，如果这一格被现实稳定光环（初始深度 90）覆盖，
 * 就进行信息深度裁决：来源能力深度 < 100 的物品放不下来（无效化）。
 *
 * 生成前还没有"单位"，这里临时造一个**壳体**（`type = ''`、`x/y/board` 是落点）交给扩展的
 * `rejectEffect` 钩子（`kind: 'item-spawn'`）判——稳定锚按坐标/格子判光环，不看兵种。
 */
function rejectItemSpawnGate(
  s: GameState,
  x: number,
  y: number,
  board: BoardId | undefined,
  sourceAbility?: string,
): boolean {
  const shell: Unit = { id: '', type: '', owner: s.current, x, y, hp: 0, kills: 0, moved: false, acted: false };
  if (board && board !== EARTH) shell.board = board;
  const sourceDepth = sourceAbility !== undefined ? abilityInfoDepthOf(sourceAbility) : 0;
  for (const e of activeExpansions(s)) {
    const hook = e.hooks.rejectEffect;
    if (!hook) continue;
    if (hook({ state: s, target: shell, kind: 'item-spawn', sourceAbility, sourceDepth })) return true;
  }
  return false;
}

/* 收容包（恐怖老人等）不能 import rules.ts → 通过零依赖注入口子把它转出去 */
injectDisplaceGate((c) => displaceGateInner(c.state, c.target, c.source, c.sourceAbility, c.to));
injectDisplacedNotifier((c) => fireDisplaced(c.state, c.target, c.source, c.sourceAbility, c.to));
injectKillGate((c) => killGateInner(c.state, c.victim, c.killer, c.killerAbility));
injectMindGate((c) => mindGateInner(c.state, c.target, c.source, c.sourceAbility));
injectMindAction((s, action, mind) => applyMindAction(s, action, mind));
injectMindAppliedNotifier((c) => fireMindApplied(c.state, c.target, c.source, c.sourceAbility));
/* 无限空间（视野外刷新）：收容包要「某阵营在某张图上的可见格」并集，同样不能 import rules */
injectVisibleTilesOn((s, p, id) => visibleTilesOn(s, p as PlayerId, id));
/* 破晓之时「破晓的呼唤」不刷在某方的可攻击格里：把「某方的可攻击格」转出去（收容包不能 import rules） */
injectAttackableCells((s, p, id) => attackableCellsOf(s, p, id));

/** 心智扭曲真的生效了：通知目标身上挂着 `onMindApplied` 的能力（心灵坚壁翻倍） */
function fireMindApplied(
  s: GameState,
  target: Unit,
  source?: Unit,
  sourceAbility?: string,
): void {
  const ids = abilitiesOf(s, target);
  const def = utype(s, target.type);
  const all = [...(def.abilities ?? []), ...(ids ?? [])].filter((id) => !( target.abilitiesOff ?? []).includes(id));
  for (const id of new Set(all)) {
    const hook = abilityById(id)?.hooks?.onMindApplied;
    if (hook) hook({ state: s, target, source, sourceAbility });
  }
}

/**
 * 「心智扭曲前」的裁决。
 *
 * 和 `displaceGateInner` 同形：核心只问目标身上挂着 `diffMind` 钩子的能力。
 * 深度比较在能力自己的钩子里算（`containment/common/info-depth.ts` 的 `mindGate`）。
 * 返回 `true` = 否决（这次心智效果不生效）、`false` = 放行、`undefined` = 不表态。
 */
function mindGateInner(
  s: GameState,
  target: Unit,
  source?: Unit,
  sourceAbility?: string,
): boolean | undefined {
  if (rejectEffectGate(s, target, 'mind', sourceAbility, source)) return true;
  const ids = abilitiesOf(s, target);
  const def = utype(s, target.type);
  const all = [...(def.abilities ?? []), ...(ids ?? [])].filter((id) => !( target.abilitiesOff ?? []).includes(id));
  for (const id of new Set(all)) {
    const hook = abilityById(id)?.hooks?.diffMind;
    if (!hook) continue;
    const verdict = hook({ state: s, target, source, sourceAbility });
    if (verdict === true) return true;
    if (verdict === false) return false;
  }
  return undefined;
}

/**
 * 「状态移除前」的裁决。
 *
 * 和 `statusApplyGate` 镜像对称：核心只问**目标身上**挂着 `diffStatusRemoval` 钩子的能力
 * （当「要保住这条状态」的那一边）；深度比较在能力自己的钩子里算。
 * 返回 `true` = 否决（不许移除这条状态）、`false` = 放行、`undefined` = 不表态（照常移除）。
 */
function statusRemoveGateInner(
  s: GameState,
  target: Unit,
  status: string,
  removerAbility?: string,
  removerDepth?: number,
  stateDepth?: number,
): boolean | undefined {
  /* ① 先问目标身上的能力钩子（`diffStatusRemoval`，和 `diffStatusEffect` 镜像） */
  const ids = abilitiesOf(s, target);
  const def = utype(s, target.type);
  const all = [...(def.abilities ?? []), ...(ids ?? [])].filter((id) => !( target.abilitiesOff ?? []).includes(id));
  const removerD = typeof removerDepth === 'number' ? removerDepth : (removerAbility !== undefined ? abilityInfoDepthOf(removerAbility) : 0);
  for (const id of new Set(all)) {
    const hook = abilityById(id)?.hooks?.diffStatusRemoval;
    if (!hook) continue;
    const verdict = hook({ state: s, target, status, removerAbility, removerDepth: removerD, stateDepth });
    if (verdict === true) return true;
    if (verdict === false) return false;
  }
  /* ② 没有能力表态时，用「状态自己的深度」（`traits['containment:infoDepth']`）比：
   *    移除方更深 → 放行；状态更深 → 否决；平手 → 不表态（照常清）。
   *    和 `containment/common/info-depth.ts` 的 `statusRemoveGate` 同一口径。 */
  if (stateDepth !== undefined && stateDepth > 0) {
    if (removerD > stateDepth) return false;
    if (removerD < stateDepth) return true;
    return undefined;
  }
  return undefined;
}
/** 按能力 id 查它的信息深度（缺省 0）——`rules.ts` 里自带一份，不依赖收容包 */
function abilityInfoDepthOf(id: string | undefined): number {
  if (!id) return 0;
  const d = abilityById(id)?.infoDepth;
  if (typeof d === 'number' && Number.isFinite(d)) return d;
  /* 查不到能力时再看它是不是一条**状态**的 id：有些「来源」传的是状态 id（如腐烂
   * `possession-mask-rot` 的 sourceAbility = 状态 id，深度写在状态自己的
   * `traits['containment:infoDepth']` 上 = 7）。 */
  const st = STATUS_REGISTRY[id]?.traits?.['containment:infoDepth'];
  return typeof st === 'number' && Number.isFinite(st) ? st : 0;
}
/* 收容包（药瓶等）要通过 `purgeDebuffsWith` 调这条裁决 → 注入给 `statuses.ts` */
registerStatusRemoveGateImpl((c) => statusRemoveGateInner(c.state, c.target, c.status, c.removerAbility, c.removerDepth, c.stateDepth));

/**
 * 「攻击不能减小伤害」裁决。
 *
 * 一次攻击算伤害时，**任何会让伤害变小的修正**（护甲、减伤倍率、扣减……）都先来问
 * **攻方**身上挂着 `diffDamageReduce` 钩子的能力：「这一刀，让不让它减？」
 *   · 能力返回 `false` → 这条修正被否决（伤害保持原值，不许变小）；
 *   · 返回 `true` / `undefined` → 照常生效。
 *
 * `reduceDepth` 是那条减伤修正自己的深度（能力 → `infoDepth`；护甲/地形掩护 = 0）。
 * 没有任何能力挂在 `diffDamageReduce` 上时直接返回 false（没有谁要求「不许减」）。
 */
function damageReduceGateInner(
  s: GameState,
  attacker: Unit,
  defender: BoardUnit,
  kind: 'armor' | 'damage' | 'absorb',
  reduceDepth: number,
  originalDamage: number,
  currentDamage: number,
): boolean {
  /* 返回 true = 这一条减伤被否决（不许变小）；false = 照常可减 */
  const at = utype(s, attacker.type);
  const all = [...(at.abilities ?? []), ...(abilitiesOf(s, attacker) ?? [])];
  for (const id of new Set(all)) {
    const hook = abilityById(id)?.hooks?.diffDamageReduce;
    if (!hook) continue;
    const attackerDepth = abilityInfoDepthOf(id);
    const verdict = hook({
      state: s, attacker, defender, attackerAbility: id, attackerDepth,
      reduceDepth, kind, originalDamage, currentDamage,
    });
    if (verdict === false) return true;  // 攻方说不许减 → 这一条修正被否决
    if (verdict === true) return false;  // 攻方显式放行
  }
  return false; // 没有能力要求「不许减」→ 照常可减
}

/** 攻方「不许减小伤害」那条能力的深度（没有这样的能力 → 0）。 */
function forbidReduceDepthOf(s: GameState, attacker: Unit): number {
  const at = utype(s, attacker.type);
  const all = [...(at.abilities ?? []), ...(abilitiesOf(s, attacker) ?? [])];
  for (const id of new Set(all)) {
    if (abilityById(id)?.hooks?.diffDamageReduce) return abilityInfoDepthOf(id);
  }
  return 0;
}

/** 守方 `modifyDamage` 那条减伤（孽蜥抗性）的信息深度（没有 → 0）。 */
function defenderResistDepthOf(s: GameState, attacker: Unit, defender: BoardUnit): number {
  for (const e of activeExpansions(s)) {
    if (!e.hooks.damageReduceDepth) continue;
    const d = e.hooks.damageReduceDepth({ state: s, attacker, defender: defender as Unit });
    if (d > 0) return d;
  }
  return 0;
}

/** 这一刀还有没有「不许任何减伤」的攻方能力在生效（护甲 / 每条修正各问一次） */
export function damageCanBeReduced(s: GameState, attacker: Unit, defender: BoardUnit, reduceDepth: number, kind: 'armor' | 'damage' | 'absorb' = 'damage'): boolean {
  return !damageReduceGateInner(s, attacker, defender, kind, reduceDepth, 0, 0);
}

/**
 * 这次动作是不是「心智扭曲」：动作上下文里「源头单位」不是「发出者单位」自己。
 * 见 `GameState.actCtx`。没设过 actCtx → false（正常动作）。
 */
export function isMindTwisted(s: GameState, unit: Unit): boolean {
  const ctx = s.actCtx;
  if (!ctx || !ctx.originUnitId) return false;
  if (ctx.originUnitId === unit.id) return false;
  return true;
}
// 逐格走（恐惧光环 / 勾魂使）：拿引擎的寻路、站位判定、动态层刷新
injectItemAbilityApi(abilityApi);
injectForcedWalkDeps({
  transform: transformUnitType,
  movePath: (s, u, x, y) => movePathOf(s, u, x, y),
  canStand: (s, u, x, y) => canStandAt(s, x, y, u.type, { moving: u }),
  refrLayer: (s) => refreshDynamicLayersAfterMove(s),
  api: abilityApi,
});

/** 从单位现在的位置走到 `(x,y)` 的完整路径（含起点）；走不到返回 null。 */
function movePathOf(s: GameState, u: Unit, x: number, y: number): Array<{ x: number; y: number }> | null {
  const previous = new Map<number, number>();
  const dest = idxOn(s, boardIdOf(u), x, y);
  const cost = searchMovement(s, u, previous).get(dest);
  if (cost === undefined) return null;
  const path = [xyOn(s, boardIdOf(u), dest)];
  for (let i = previous.get(dest); i !== undefined; i = previous.get(i)) path.push(xyOn(s, boardIdOf(u), i));
  path.reverse();
  return path;
}

/**
 * 「死亡前」的裁决。
 *
 * 和 `statusApplyGate` / `displaceGateInner` 同形：核心只问目标身上挂着
 * `diffKill` 钩子的能力，拿回「这次死亡让不让生效」的结论：
 *   · `true`  → 否决（单位活着留在原地）；
 *   · `false` → 放行；
 *   · `undefined` → 不表态。
 *
 * 深度比较在能力自己的钩子里算（`containment/common/info-depth.ts` 的
 * `killGate`）——核心不认识「信息深度」。目前只有收容物挂这个钩子。
 */
function killGateInner(
  s: GameState,
  victim: Unit,
  killer?: Unit,
  killerAbility?: string,
): boolean | undefined {
  if (rejectEffectGate(s, victim, 'kill', killerAbility, killer)) return true;
  const ids = abilitiesOf(s, victim);
  const def = utype(s, victim.type);
  const all = [...(def.abilities ?? []), ...(ids ?? [])].filter((id) => !( victim.abilitiesOff ?? []).includes(id));
  for (const id of new Set(all)) {
    const hook = abilityById(id)?.hooks?.diffKill;
    if (!hook) continue;
    const verdict = hook({ state: s, victim, killer, killerAbility });
    if (verdict === true) return true;
    if (verdict === false) return false;
  }
  return undefined;
}

/** 强制位移真的发生了：通知目标身上挂着 `onDisplaced` 的能力（2026-12-19） */
function fireDisplaced(
  s: GameState,
  target: Unit,
  source?: Unit,
  sourceAbility?: string,
  to?: { board?: BoardId; x?: number; y?: number },
): void {
  const ids = abilitiesOf(s, target);
  const def = utype(s, target.type);
  const all = [...(def.abilities ?? []), ...(ids ?? [])].filter((id) => !( target.abilitiesOff ?? []).includes(id));
  for (const id of new Set(all)) {
    const hook = abilityById(id)?.hooks?.onDisplaced;
    if (hook) hook({ state: s, target, source, sourceAbility, to });
  }
}

function putStatusOn(
  s: GameState,
  target: Unit,
  key: string,
  turns: number,
  source?: Unit,
  sourceAbility?: string,
): boolean {
  /*
   * 2026-12-04 第 11 步：这里原来和 `abilityApi.putStatus` 是**两份实现**，
   * 而且只有这一份判免疫。所以"能不能贴状态"取决于**谁在贴**：
   * 核心贴会判，扩展贴不判。
   *
   * 现在：核心这一份 = "兵种能力等级免疫" + 共用的 `putStatusNoState`
   * （后者管注册校验、挡负面、取较大回合数）。
   *
   * 2026-12-19：在这之前先问「状态施加前」的能力裁决（信息深度，收容物扩展用）。
   * 裁决放行（false）就把下面的等级免疫也跳过——那是「更深的能力」压过普通免疫；
   * 否决（true）就直接不贴；不表态（undefined）照旧走原来的路。
   */
  const gate = statusApplyGate(s, target, key, turns, source, sourceAbility);
  if (gate === true) return false;
  /* 免疫所有负面（渡劫「万邪不侵」这类）：走目标身上的 `diffBlocksDebuff` 能力钩子。
   * 它管的是**普通负面**——收容物的负面（来源带信息深度 / 状态自身带深度）不归它管，
   * 钩子拿到 `infoDepth` 自己放行（见 defier）。所以这里必须排在 `statusApplyGate`
   * 之后、等级免疫之前：更深的收容物施加方先被 info-depth 裁决放行，
   * 普通负面才落进这条。只对 debuff 生效，增益 / 中性不受影响。 */
  if (rejectsAllDebuffsOn(s, target, key, sourceAbility)) return false;
  /* 扩展可以声明「这次施加跳过兵种等级免疫」（收容包：收容物负面永远走信息深度，不和 tier 比）。
   * 核心只给时机，判定规则在扩展的 `classTierBypass` 里。 */
  const bypassTier = gate !== false && activeExpansions(s).some((e) => e.hooks.classTierBypass?.({
    state: s, target, status: key, source, sourceAbility,
  }) === true);
  if (gate !== false && !bypassTier && isImmuneToStatus(s, target, key)) return false;
  const ok = putStatusNoState(target, key, turns);
  /*
   * 2026-12-19：状态「没被挡住、真的走完了施加流程」就通知一次（哪怕值没变——
   * 已有同等回合数时 putStatusNoState 返回 false，但状态确实贴在身上）。
   * 孽蜥的对策靠这个翻倍：被同一种手段再次施加 = 没挡住 = 深度翻倍。
   */
  fireStatusApplied(s, target, key, source, sourceAbility);
  return ok;
}

/** 状态真的贴上去了：通知目标身上挂着 `onStatusApplied` 的能力（2026-12-19） */
function fireStatusApplied(
  s: GameState,
  target: Unit,
  key: string,
  source?: Unit,
  sourceAbility?: string,
): void {
  const ids = abilitiesOf(s, target);
  const def = utype(s, target.type);
  const all = [...(def.abilities ?? []), ...(ids ?? [])].filter((id) => !( target.abilitiesOff ?? []).includes(id));
  for (const id of new Set(all)) {
    const hook = abilityById(id)?.hooks?.onStatusApplied;
    if (hook) hook({ state: s, target, status: key, source, sourceAbility });
  }
}

/**
 * 给修真包工具函数用的贴状态入口（2026-12-04 T3 第 3 步）。
 *
 * ── 为什么需要它 ──────────────────────────────────────────────
 *
 * `cultivation/spell-statuses.ts` 的 `applySpellState` 是修真包**所有法术挂状态的
 * 唯一出口**，以前自己 `u.status[id] = ...`，绕开了免疫。要让它走统一门，
 * 它得能拿到一个"带 `GameState` 的贴状态函数"。
 *
 * 但它**不能** import `rules.ts`（`rules → 扩展 → rules` 是运行时环，
 * 见 `ability-hooks.ts` 顶部三条纪律），手里也没有 `c.api`。
 *
 * 所以注入点开在 `statuses.ts`（扩展和核心都合法 import 的那一层），
 * 这里在**加载时**把 `putStatusOn` 塞进去。谁注册、谁调用，都在修真包自己的文件里。
 */
registerPutStatusImpl(putStatusOn);

/** 带免疫校验的叠灼烧入口 */
function addBurnLayerOn(s: GameState, target: Unit): number {
  if (isImmuneToStatus(s, target, 'burn')) return 0;
  const st = (target.status ??= {});
  const limit = STATUS_REGISTRY.burn?.stackLimit ?? 3;
  const now = st.burn ?? 0;
  if (now >= limit) return 0;
  st.burn = now + 1;
  return st.burn;
}

const CORE_STATUS_DEFS: Record<string, StatusDef> = {
  slow: {
    id: 'slow',
    name: '减速',
    summary: '移动力 −1',
    polarity: 'debuff',
    tier: 1,
    from: 'core',
    order: 300,
    // 原逻辑：只要 slow > 0，就扣 1 点移动
    modifyMove: (_s, _u, val, move) => (val > 0 ? move - 1 : move),
  },
};

for (const def of Object.values(CORE_STATUS_DEFS)) registerStatus(def);

/**
 * 状态结算的固定顺序。
 *
 * ── 2026-12-04 状态并表 第 4 步：从"硬编码清单"改成"读 StatusDef.order" ──
 *
 * 以前这里写死 7 个 id。问题有三个：
 *   ① 扩展注册的状态**一律排在后面、按写入顺序**——两条会改同一属性的
 *      扩展状态谁先算，取决于谁先进那个对象，是个隐藏的不确定性；
 *   ② 第 1 步已经把 chill / curse / sunder / curse-deep 搬去各扩展包了，
 *      这张核心清单里留着它们，说明"核心还记得扩展的内容"；
 *   ③ 每加一条状态就得回来改这行，漏了就静默排错位置。
 *
 * 现在改成读每条状态自己的 `order`（小的先算）。核心那 7 条的相对顺序
 * **与改动前一致**（数字是第 1 步按原清单搬过去的）：
 *
 *   poison(100) → burn(200) → slow(300) → chill(400) → curse(500)
 *   → sunder(600) → curse-deep(620)
 *
 * ⚠️ **但整体顺序确实变了**，这就是第 4 步要暴露的东西：
 *
 *   旧逻辑里，清单之外的扩展状态**一律排最后、按对象写入顺序**。
 *   新逻辑里它们按自己的 `order` 插到该去的位置：
 *   麻痹(50)/沉默(60) 跑到中毒(100) 前面，定身(250) 跑到减速(300) 前，
 *   虚弱(350) 插在减速和迟缓之间……
 *
 *   实测（2026-12-04）：`test:rules` 1116 项、`test:ui` 391 项全绿，
 *   说明目前没有"两条状态同时改同一个属性、且顺序影响结果"的场景。
 *   真要影响，只会体现在两处：**同时挂两种状态时的战报行序**，
 *   以及**改护甲/移动的先后**（减半和定值混着算时会有 1~2 点差）。
 *
 * 没填 `order` 的状态排在所有填了的后面，按写入顺序（和以前一样）。
 * 保留这个兜底是因为：新加一条状态忘了填 order，它至少还能跑，
 * 而不是直接崩掉或跳到最前面。
 */
const FALLBACK_ORDER = Number.MAX_SAFE_INTEGER;

/**
 * 把身上的状态按 `StatusDef.order` 摊成 [id, 值]，只留 > 0 的。
 *
 * 排序是**稳定**的：`order` 相同的保持写入顺序，这样"两条同样优先级的
 * 状态"不会因为排序实现变化而互换 —— 战报行序变了玩家会以为规则改了。
 *
 * 找不到定义的状态（比如读了一份不认识的新存档）排在最后，照样返回，
 * 不吞掉它：面板上看得见"有个不认识的状态"，比悄悄消失好。
 */
export function orderedStatuses(status: Unit['status']): Array<[string, number]> {
  if (!status) return [];
  const out: Array<[string, number]> = [];
  for (const [k, v] of Object.entries(status)) {
    if (typeof v !== 'number' || v <= 0) continue;
    out.push([k, v]);
  }
  /*
   * Array.prototype.sort 在 ES2019 之后保证稳定，所以同 order 的
   * 会保持上面的写入顺序。不用自己记序号。
   */
  out.sort((a, b) => orderOf(a[0]) - orderOf(b[0]));
  return out;
}

function orderOf(id: string): number {
  return STATUS_REGISTRY[id]?.order ?? FALLBACK_ORDER;
}

/**
 * 攻击命中后把状态贴上去。返回贴上了哪几种，给战报用。
 *
 * 只在"真打出伤害、目标还活着"时生效：打不穿护甲的一下不该带毒，
 * 否则淬毒就成了"无视护甲的软刀"，那是另一条规则了。
 */
function applyOnHitStatus(s: GameState, attacker: Unit, target: Unit, dmg: number): string[] {
  if (dmg <= 0 || target.hp <= 0) return [];
  const touched: string[] = [];
  // 即使一条状态都没贴上，也要把 status 建出来：老实现在这里 `??= {}`，
  // 一旦哪天不建了，"空对象"和"没有字段"的区别会从存档和战报里漏出来。
  const status = (target.status ??= {});
  // 为 onHit 钩子与扩展技能增益绑定带状态免疫校验的 putStatus / addBurnLayer
  const hitApi: AbilityApi = {
    ...abilityApi,
    putStatus: (_s, t, key, turns, src, ability) =>
      putStatusOn(s, t, key, turns, src ?? attacker, ability),
    addBurnLayer: (t) => addBurnLayerOn(s, t),
  };
  const hitCtx: HitCtx = { state: s, self: attacker, target, damage: dmg, api: hitApi, touched };
  const hitHooks = stagedOfUnit<HitCtx>(s, attacker, 'onHit');

  // 先跑"命中即贴"那批（淬毒/燃焰/霜缚/咒缚）
  runStaged(hitHooks, hitCtx, { to: HIT_STAGE.postStatus });

  // 空槽：普通状态之后，属性精研之前（150 ~ 199）
  runStaged(hitHooks, hitCtx, { from: HIT_STAGE.postStatus, to: HIT_STAGE.element });

  const hasElementHook = hitHooks.some((hook) => hook.stage >= HIT_STAGE.element);
  // 技能增益属于单位数据，旧局关闭扩展时也需要结算。
  for (const expansion of EXPANSIONS) expansion.onSkillBuffHit?.(hitCtx, status, hasElementHook);

  if (hasElementHook) {
    // 属性精研
    runStaged(hitHooks, hitCtx, { from: HIT_STAGE.element, to: HIT_STAGE.postElement });
    // 属性精研之后
    runStaged(hitHooks, hitCtx, { from: HIT_STAGE.postElement });
  }

  return touched;
}

/** 造一个单位对象。招募、召唤、分裂三条路都走这里，字段不会走散。 */
function makeUnit(
  s: GameState,
  owner: PlayerId,
  type: string,
  x: number,
  y: number,
  /**
   * 出生在哪张图上。不传 = 地球。
   *
   * 地球单位**不写这个字段**：老存档、老回放、联机快照里都没有它，
   * `boardIdOf` 缺省就是地球，所以一个字节都不用多存。
   * 别的图必须写——漏了就会被当成地球单位，正是 6e3e86f 修过的"月面幽灵"。
   */
  board?: BoardId,
): Unit {
  const def = utype(s, type);
  return {
    id: `u${s.nextUnitSeq++}`,
    type,
    owner,
    x,
    y,
    hp: def.maxHp,
    kills: 0,
    // 召唤物/分裂体出场即"这一回合不能动"：否则一个死灵法师每两回合
    // 就凭空多出一次攻击，等于它自己偷偷多打了一刀。
    moved: true,
    acted: true,
    // 出生回合：技能那条路（activeSkillsOf / castSkill）拿它挡"刚上场就放大招"。
    // 走位和攻击靠上面两个 true 就够了，技能不查它们，所以得单独记。
    bornTurn: s.turn,
    ...(ammoOf(def) > 0 ? { custom: { [AMMO_KEY]: { left: ammoOf(def) } } } : {}),
    // 卵一落地就开始倒计时：写在这里而不是"第一次回合开始"，
    // 否则每颗卵都会比自己写的 `turns` 多待一个回合。
    ...(hatchSpecOf(def) ? { hatchLeft: hatchSpecOf(def)!.turns } : {}),
    ...(board && board !== EARTH ? { board } : {}),
  };
}

/**
 * 造一个**完全相同的复制品**（2026-12-25 · 异空间收容物「曲速泡」用）。
 *
 * 口径（作者 2026-12-25）：「完全复制」= 原单位的**全部字段**（血量、装备、
 * 能力、状态、自定义数据、当前行动状态）原样抄一份；只换 **id** 和 **位置**
 * （`board / x / y`）。落点被别的单位占着 → 不生成、返回 `null`。
 *
 * 两个走的路和 `spawn` 一样：① 过「生成前裁决」（`rejectSpawnGate`：现实稳定光环
 * 可能挡掉这次生成）；② 生成后 `fireUnitSpawned`（美术 / 独立席位…还挂在它上面）。
 * 不走 `notifyKindsIfNew`（复制品不算「兵种种类新高」——它和原件同兵种已算过）。
 * 也不触发 `onUnitEnteredFromOutside`（这是这一局**内部**生成的复制品）。
 */
function cloneUnit(
  s: GameState,
  source: Unit,
  to: { board?: BoardId; x: number; y: number },
  sourceAbility?: string,
): Unit | null {
  const board = to.board ?? EARTH;
  // 落点被别的单位占着 → 不生成
  const occupied = s.units.some(
    (u) => u.hp > 0 && u.id !== source.id && (u.board ?? EARTH) === board && u.x === to.x && u.y === to.y,
  );
  if (occupied) return null;
  if (rejectSpawnGate(s, source.owner, source.type, to.x, to.y, board, sourceAbility, source)) return null;
  const copy = structuredClone(source) as Unit;
  copy.id = `u${s.nextUnitSeq++}`;
  copy.board = board;
  copy.x = to.x;
  copy.y = to.y;
  s.units.push(copy);
  fireUnitSpawned(s, copy);
  return copy;
}

export function maxHpOf(s: GameState, u: Unit): number {
  let base = utype(s, u.type).maxHp + (u.maxHpBonus ?? 0);
  // 物品（远征装备等）：`ItemDef.mods.maxHp` / `maxHpPct` —— 与攻击/护甲同口径：先加固定值再乘百分比
  const im = itemModsOf(s, u);
  base += im.maxHp;
  if (im.maxHpPct) base = Math.round(base * (1 + im.maxHpPct / 100));
  if (u.status) {
    for (const [key, val] of orderedStatuses(u.status)) {
      const modify = STATUS_REGISTRY[key]?.modifyMaxHp;
      if (modify && !isImmuneToStatus(s, u, key)) base = modify(s, u, val, base);
    }
  }
  return base;
}

/**
 * 这个单位身上有没有状态在**免疫溅射**（圣旗的「阵列」）。
 *
 * 2026-12-04 第 5 步从 `v.buff?.splashImmune` 搬过来。
 * 和兵种自带的 `immuneSplash` 能力是两回事：那个是永久的，
 * 这个是临时的、有回合数的。
 *
 * 注意只看"被波及"：当主目标时照吃（调用点已经保证——主目标不走这个分支）。
 */
function statusGrantsFlag(s: GameState, u: Unit, flag: FlagName): boolean {
  for (const [key] of orderedStatuses(u.status)) {
    if (isImmuneToStatus(s, u, key)) continue;
    if (STATUS_REGISTRY[key]?.grantsFlags?.includes(flag)) return true;
  }
  return false;
}

/**
 * 这个兵种能不能掠水。
 *
 * 认两样：空中层（`airLayer`，能力「飞行」`fly-over` 带）当然过水；
 * 其余看能力钩子 `crossesWater`（「掠空」`fly`、跳跃 `leap`、编辑器里勾的飞行）。
 *
 * 收在一个函数里，是因为漏掉任何一处都会长出那种只在特定局面才炸的 bug
 * （"蜘蛛能过河，但 AI 算不出它能过河"）。
 */
export function crossesWater(def: UnitTypeDef): boolean {
  // 空中层（`fly-over` 带 airLayer）当然过水；「掠空」（`fly`）靠自己的 crossesWater 钩子。
  return airLayer(def) || hasFlag(def, 'crossesWater');
}

/**
 * 这个兵种能不能**走进**这一格——只看地形，不看占位与城市归属。
 *
 * 存在的理由：外面（AI 的出城判定、各种"走不走得过去"的估算）到处在写
 * `terrainPassable(tile.terrain)`，而 `passable` 说的是"**陆军**能不能走"：
 * 对它来说水永远是墙。于是水军（本来就活在水上）和掠水/飞行的兵
 * 在每个这样写的地方都会被判成"过不去"。
 *
 * 规则层的 `reachableTiles` 早就按兵种判了（`terrainOk`），所以这类 bug
 * 只出现在**旁路判断**上：能走，但 AI 和预览都说不能走。
 */
export function terrainWalkable(def: UnitTypeDef, terrain: Terrain): boolean {
  if (isNaval(def)) return terrainNavigable(terrain);
  if (terrainPassable(terrain)) return true;
  // 两栖（2026-12-20 巨型海鳗）：水/深水/浅水/陆地/桥/城全都能待
  if (hasFlag(def, 'amphibious')) return true;
  // 穿墙：所有陆地地形都走得过去（山、河、丘陵都算"陆地"—— 2026-12-17）
  if (hasFlag(def, 'terrainPhase')) return true;
  // 掠过：能路过任何地形，但**不能停**在上面（停的判定在 tileStandsOk / 终点过滤）
  if (hasFlag(def, 'leapTerrain')) return true;
  // 掠水/飞行：水面、深水都能过（空中层连山都能过，这里只回答"水"这一档）
  return crossesWater(def) && (terrain === 'water' || terrain === 'deep');
}

/**
 * 「掠过」（`leapTerrain`）能不能**停**在这一格。
 *
 * 掠过 = 能路过任何地形，但原本不可通行的（水面/深水/山…）不许停。
 * 判定 = 去掉 leapTerrain 之后这个兵种还能不能走这格（能走 = 本来就能站）。
 */
function terrainBlockedForStand(def: UnitTypeDef, tile: Tile): boolean {
  const terrain = isNaval(def) ? tile.terrain : surfaceTerrain(tile);
  /* 本来就能走的（可通行 / 水军可航行 / 两栖 / 穿墙 / 掠水或飞行）→ 能站。
     只有「原本不可通行、纯粹靠 leapTerrain 路过」的才不能站。 */
  if (isNaval(def)) return false;
  if (terrainPassable(terrain)) return false;
  if (hasFlag(def, 'amphibious') || hasFlag(def, 'terrainPhase')) return false;
  if (crossesWater(def) && (terrain === 'water' || terrain === 'deep')) return false;
  return true;
}


/** 陆军走桥面，水军按河床和吃水通行。 */
export function terrainWalkableOn(def: UnitTypeDef, tile: Tile, footprint: number = def.footprint ?? 1): boolean {
  const terrain = isNaval(def) ? tile.terrain : surfaceTerrain(tile);
  if (isNaval(def) && terrain === 'shallow' && footprint > 1) return false;
  return terrainWalkable(def, terrain);
}

function indexOccupants(s: GameState, board: BoardId, grid: { w: number; h: number }): Map<number, Unit[]> {
  // 一次寻路内位置不变。按格索引占地，穿行和落点共用，叠放的兵和桥都要保留。
  const occupied = new Map<number, Unit[]>();
  for (const u of s.units) {
    if (boardIdOf(u) !== board) continue;
    const size = footprintOf(s, u);
    const right = Math.min(grid.w, u.x + size);
    const bottom = Math.min(grid.h, u.y + size);
    for (let y = Math.max(0, u.y); y < bottom; y++) {
      for (let x = Math.max(0, u.x); x < right; x++) {
        const i = y * grid.w + x;
        const here = occupied.get(i);
        if (here) here.push(u);
        else occupied.set(i, [u]);
      }
    }
  }
  return occupied;
}

type StandOptions = {
  /** 仅在一次只读落点搜索期间有效。 */
  occupied?: Map<number, Unit[]>;
  avoidCityId?: string;
  ignoreUnits?: boolean;
  /** 挪动已有单位时，用它的实际占地，并从同层占位里豁免自身。 */
  moving?: Unit;
  /**
   * **这个单位是来架桥的**（2026-12-07）。
   *
   * 桥（挂了 `bridge` 能力）是陆军，正常情况下站不到水上——可它要架的地方就是水。
   * 建造流程里那条路是 `layUnitBridge` 自己处理的，**关卡部署走的是
   * `canStandAt`**，所以必须在这里开一个口子，否则"开局摆一座桥"永远摆不上
   * （表现是战报里一句"木桥在 (6,3) 站不住，已跳过"，桥面压根不存在）。
   *
   * 只放行"水面这一档"，不放行山、不放行越界：
   * 桥架在水上，不该能架在山顶上。
   */
  bridging?: boolean;
  /**
   * 问「某个兵种站这一格行不行」时，这个「将来要站的人」属于谁（2026-12-31）。
   * 部署摆兵时还没有单位对象（`moving` 是空的），要靠它判「这一格上的建筑是不是自家/友军的」。
   */
  owner?: string;
};

/** 单格站位判定。桥面可供驻扎，桥上的其他同层单位照常占位。 */
function tileStandsOk(
  s: GameState,
  board: BoardId,
  x: number,
  y: number,
  def: UnitTypeDef,
  footprint: number,
  opts: StandOptions,
): boolean {
  const tile = tileAtOn(s, board, x, y);
  if (!tile || (opts.avoidCityId && tile.cityId === opts.avoidCityId)) return false;
  const layer = opts.moving ? unitLayer(s, opts.moving) : defLayer(def);
  if (opts.bridging && isBridgeDef(def)) {
    // 事件会搜索附近落点，成品桥只能落在可架桥的河床上。
    if (!canLayBridgeDeck(def, tile)) return false;
  } else if (layer !== 'air' && !terrainWalkableOn(def, tile, footprint)) {
    return false;
  } else if (layer !== 'air' && hasFlag(def, 'leapTerrain') && terrainBlockedForStand(def, tile)) {
    /* 掠过：原本不可通行的地形（水/山/深水…）只能路过、不能停 */
    return false;
  }
  if (tile.cityId) {
    const city = cityById(s, tile.cityId);
    if (city?.ruined && layer === 'ground' && !neutralFacilities(s.config)) return false;
  }
  if (opts.ignoreUnits) return true;
  const candidates = opts.occupied ? opts.occupied.get(y * boardOf(s, board).w + x) : s.units;
  if (!candidates) return true;
  return !candidates.some((u) => {
    if (boardIdOf(u) !== board) return false;
    if (u.id === opts.moving?.id || !coversTile(s, u, x, y) || unitLayer(s, u) !== layer) return false;
    /*
     * 同层的**建筑**不占格（2026-12-31）：和移动落点 `blockedAnchor` 同一个口径——
     * 自家/友军的建筑（塔、军营、工厂、工业园……）上可以站人；敌方的建筑照旧挡住。
     * 没有这条，`canStandAt` 会把「农业公司站自家工业园上」判成站不住（部署时整段
     * 被跳过）、也没法把兵停回自己刚建的建筑上。
     *
     * 桥是特例：只有「要站的这个人本身就是桥」时才看 `bridgeSupportedBy`（原样保留：
     * 桥面被别的桥占掉就不行）；普通单位站在自家桥上照旧放行。
     */
    if (isBridgeDef(def)) return true;
    const bd = utype(s, u.type);
    if (bd.category === 'building') {
      if (isBridgeDef(bd) && !bridgeSupportedBy(tile, u)) return true; // 桥面被占/被毁 → 挡住
      if (hasFlag(bd, 'obstacle')) return true; // 墙：自己人也过不去
      return !sameTeam(s, u.owner, opts.moving?.owner ?? opts.owner ?? u.owner); // 自家/友军设施能站，敌方的先打掉
    }
    return true; // 非建筑：同层照旧占位，不能站
  });
}

/**
 * 判定锚点能否落脚，覆盖范围内每格都须成立。
 *
 * `board` 不给就是地球（2026-12-02：以前只能问地球，月球/空间站上问"这格能站吗"
 * 会拿到地球同坐标的答案）。
 */
export function canStandAt(
  s: GameState,
  x: number,
  y: number,
  type: string,
  opts: StandOptions = {},
  board: BoardId = boardIdOf(opts.moving),
): boolean {
  const def = utype(s, type);
  const n = footprintOf(s, opts.moving ?? type);
  for (let dy = 0; dy < n; dy++) {
    for (let dx = 0; dx < n; dx++) {
      if (!tileStandsOk(s, board, x + dx, y + dy, def, n, opts)) return false;
    }
  }
  return true;
}

/**
 * 找一格**半径 r 以内**的空地（先近后远，同一圈里按左上到右下）。
 *
 * 招魂从"只能放在身边"改成"两格以内"之后需要它：相邻四格在混战里几乎永远是满的，
 * 而"复活"失败的理由如果总是"身边没地方站"，这个技能就只在空旷时才成立。
 * 由近及远而不是随机，是为了让落点可预期——玩家能大概猜到人会站在哪。
 */
function freeSpotWithin(
  s: GameState,
  unit: Unit,
  type: string,
  radius: number,
  opts: StandOptions = {},
): { x: number; y: number } | null {
  return findNearbySpot(unit, radius, (x, y) => canStandAt(s, x, y, type, opts));
}

/** 由近到远，同一曼哈顿距离按行、列查找。候选顺序决定刷兵和挪位结果。 */
function findNearbySpot(
  origin: { x: number; y: number },
  radius: number,
  placeable: (x: number, y: number) => boolean,
): { x: number; y: number } | null {
  for (let r = 1; r <= radius; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        // 只看这一圈的边，圈内更近的上一轮已经找过了
        if (Math.abs(dx) + Math.abs(dy) !== r) continue;
        const x = origin.x + dx;
        const y = origin.y + dy;
        if (placeable(x, y)) return { x, y };
      }
    }
  }
  return null;
}

/** 找一格相邻空地放召唤物/分裂体。找不到返回 null。 */
function freeNeighbor(s: GameState, unit: Unit, type: string): { x: number; y: number } | null {
  for (const [dx, dy] of DIRS) {
    const x = unit.x + dx;
    const y = unit.y + dy;
    if (canStandAt(s, x, y, type)) return { x, y };
  }
  return null;
}

export function canMove(u: Unit): boolean {
  return !u.moved && !u.stranded;
}

/**
 * 这个单位一回合能攻击几次。
 *
 * 兵种的 burst 是基数，扩展的 modifyAttacks 在它上面改。攻击次数、
 * 反击次数、界面上的显示都走这一个函数——三处各写一遍的话，
 * 以后改 hook 只改到两处，玩家就会看到"面板说 2 次，实际只打 1 次"。
 */
export function attacksPerTurn(s: GameState, u: Unit): number {
  let attacks = Math.max(0, utype(s, u.type).burst ?? 1);
  for (const e of activeExpansions(s)) {
    if (e.hooks.modifyAttacks) attacks = e.hooks.modifyAttacks({ state: s, unit: u, attacks });
  }
  /*
   * 状态改攻击次数（2026-12-04 状态并表 第 3 步）。
   *
   * **放在扩展之后**，和射程相反。理由：攻击次数是"这一回合还能出手几次"
   * 的最终值，而状态是挂在单位身上的实时效果（天魔解体 +1 次），
   * 它该在扩展算完之后再加。射程那边反过来，是因为射程有个"上限"
   * 需要天气最后压一遍，顺序错了会多打一格。
   */
  for (const [key, val] of orderedStatuses(u.status)) {
    if (val <= 0 || isImmuneToStatus(s, u, key)) continue;
    const sdef = STATUS_REGISTRY[key];
    if (sdef?.modifyAttacks) attacks = sdef.modifyAttacks(s, u, val, attacks);
  }
  return Math.max(0, attacks);
}

/** 这回合还剩几次攻击（没开始打时就是满的）。 */
export function attacksLeftOf(s: GameState, u: Unit): number {
  return u.attacksLeft ?? attacksPerTurn(s, u);
}

/** 普通单位保留行动点扩展的透支首击。自动射击建筑从第一发起就必须有可用次数。 */
function hasStrikeLeft(s: GameState, u: Unit): boolean {
  if (u.attacksLeft !== undefined) return u.attacksLeft > 0;
  return !hasFlagOn(s, u, 'reactionShot') || attacksPerTurn(s, u) > 0;
}

export function canAttack(u: Unit): boolean {
  return !u.acted && (u.attacksLeft ?? 1) > 0;
}

/**
 * 这个单位有没有"武器"：面板攻、法攻、或写在伤害阶段钩子里的伤害，至少有一项。
 *
 * 桥、渡船、土墙、魔龙卵、城墙、补给舰、灵体/阵法以外的支援单位……都是
 * `atk: 0` 且没有 `magicAtk` 的东西（全兵种表里一共 36 个）。以前它们照样能下
 * ATTACK / SIEGE 指令——打不出伤害（`computeDamage` 归零），**但动作本身有副作用**：
 * 吃掉这回合的 `acted`、挨对面一次反击、朝战报里写一条
 * "木桥 攻击 民兵，穿不透护甲，没有造成伤害"。伤害为 0 不等于这个动作是空的，
 * 所以要在"能不能出手"这一层拦，而不是在伤害那一层拦。
 *
 * 判据的顺序和边界：
 *   · 先看兵种表（`atk` / `magicAtk`）——99% 的兵种在这里就返回 true；
 *   · 面板是 0 时，再看**伤害阶段**的钩子：修真包的灵体就是 `atk: 0`，伤害全部
 *     来自「真元」（按境界算，不进兵种表）。只看面板会把这种"真能打"的兵种
 *     一起封掉，所以有 damage 钩子就算有武器；
 *   · **不看**光环和状态（`attackPowerNow` / `effectiveStats`）：那是临时加成，
 *     一座桥挨着指挥光环不该"临时长出武器"。
 *
 * 只约束**出手方**。桥作为**目标**仍然能打——拆桥是正经战术，见 canStrike 的注释。
 */
export function isArmed(s: GameState, u: Unit): boolean {
  const def = utype(s, u.type);
  if ((def.atk ?? 0) > 0 || (u.atkBonus ?? 0) > 0 || magicAtkOfDef(def) > 0) return true;
  // stagedFor 的结果按"能力 id 串"缓存，热循环里不会反复拼数组
  if (stagedFor<HookCtx>(def, 'damage', abilitiesOf(s, u)).length > 0) return true;
  /*
   * ── 兵种定义上带「扩展属性」的也算有武器（2026-12-14）──────────
   *
   * 修真把真元**从能力改成了属性**（`traits['cultivation:trueDamage']`），
   * 于是上面那条"有 damage 钩子"的判据对它失效了——灵体 `atk: 0`、
   * 靠真元打人，改完之后会变成"没有武器、不能出手"。
   *
   * 判据用 **`rawUnitStat` 有没有这个键**，不是"值 > 0"：
   * 灵体重生时的真元由境界决定（0 级确实是 0），但"它有没有真元这项属性"
   * 是一件事，"现在是多少"是另一件事——有这项属性就该能出手，
   * 打出来 0 伤害是结算的事。
   *
   * 走 `unit-stats` 这个**通用口子**，核心不认识"trueDamage"这个词：
   * 以后别的扩展给自己的兵加一个"能造成伤害"的属性，这里自动认得。
   */
  for (const key of unitStatKeys()) {
    if (rawUnitStat(def, key) !== undefined) {
      // 只有"伤害类"的属性才算武器——目前扩展声明的键里，攻击性的是这些
      if (OFFENSIVE_UNIT_STATS.has(key)) return true;
    }
  }
  return false;
}

/**
 * 哪些扩展属性算"能让这个兵出手"。
 *
 * 为什么不让 `unitStats` 自己声明：那会让"伤害能力"混进"数值提供"这个接口，
 * 两个概念。这里列一张小表，加新键时补一行即可。
 */
const OFFENSIVE_UNIT_STATS = new Set(['trueDamage']);

//旧代码残留，现在已经移动到aura.ts，这里只保留薄包装
export function auraBonus(s: GameState, unit: Unit): { atk: number; armor: number } {
  const b = auraBonusOf(s, unit);
  return { atk: b.atk, armor: b.armor };
}
export function fearPenalty(s: GameState, unit: Unit): number {
  return fearPenaltyOf(s, unit);
}
export function hexWeakPct(s: GameState, unit: Unit): number {
  return hexWeakPctOf(s, unit);
}
export function curseAuraPenalty(s: GameState, unit: Unit): number {
  return curseAuraPenaltyOf(s, unit);
}

/** 算上扩展规则后的移动力。建筑（move 0）永远是 0，也不吃加速。 */
export function movePower(s: GameState, unit: Unit): number {
  const def = utype(s, unit.type);
  const base = def.move;
  if (base <= 0) return 0;
  let move = base;


  // 状态修正移动力（按 StatusDef.order，2026-12-04 第 4 步）
  for (const [key, val] of orderedStatuses(unit.status)) {
    if (isImmuneToStatus(s, unit, key)) continue;
    const def = STATUS_REGISTRY[key];
    /*
     * 封住移动的状态（回轨充能）：直接归零并**跳过**下面的"保底 1"。
     * 保底那一条是给减速类状态准备的——它不该被人用来彻底封死一个单位，
     * 但也意味着 `modifyMove: () => 0` 是封不住的。见 `StatusDef.locksMove`。
     */
    if (def?.locksMove) return 0;
    if (def?.modifyMove) move = def.modifyMove(s, unit, val, move);
  }

  // 疾行光环：半径内的友军各 +1，可以叠（吟游诗人多了确实快）
  move += auraBonusOf(s, unit).move;

  // 先保底 1：减速、光环这些加减法算完，最少留一格移动力。
  // 这条要在钩子**之前**——否则"钩子把移动力压到 0"和"减速扣成 0"
  // 会长得一模一样，而前者是规则（封冻），后者是 bug。
  move = Math.max(1, move);

  /*
   * 封印阵这类"按比例压速度"：必须在保底之后。
   *
   * 提在保底前面的话，移动力 1 的单位被砍成 0 又会被抬回 1，永远封不住；
   * 放在这里则 0 是真的 0，和扩展钩子"返回 0 = 这回合动不了"是同一个语义。
   */
  const sealMove = foeMovePctOf(s, unit);
  if (sealMove.value < 1) move = Math.floor(move * sealMove.value);
  // 固定扣减排在比例之后，而且可以扣到 0（封印阵 + 守阵修士就靠这一步）。
  const sealFlat = foeMoveFlatOf(s, unit);
  if (sealFlat.value > 0) move = Math.max(0, move - sealFlat.value);

  for (const e of activeExpansions(s)) {
    if (e.hooks.modifyMove) {
      move = e.hooks.modifyMove({ state: s, unit, move, visionOf: (x) => visionOf(s, x) });
    }
  }
  // 地图环境先作用于整张图，兵种天赋再修正单位的最终移动力。
  move = hazardMoveOf(move, hazardFromAttrs(s, unit));
  move = applyBaseStatModifiers(def, unit, 'finalMove', move);
  // 钩子返回 0 = 这一回合动不了（封冻的海军）。
  move -= unit.moveSpent ?? 0; 
  return Math.max(0, move);
}

/**
 * 状态对视野的修正：实际视野（`visionOf`）和面板明细（`effectiveStats`）共用这一段。
 *
 * `StatusDef.modifyVision` 从注册表存在那天起就没人调过——钩子写好了，
 * 但六处派发点（攻击 / 移动 / 攻击面板 / 护甲×2 / 回合结算）没有一处是视野。
 * 丹药的「明目」这类效果要改视野，得先把它接上。
 *
 * 抽成一个函数而不是在两处各写一遍：面板写"视野 +2"、实际却按原值算，
 * 是这套代码里最难查的一类偏差（护甲那边就专门为它留过一条注释）。
 */
function applyStatusVision(
  s: GameState,
  u: Unit,
  base: number,
  items?: StatItem[],
): number {
  // 快路径：绝大多数单位身上没有任何状态。visionOf 会被迷雾每帧为每个单位调一次，
  // 别为了一个空表去建数组。
  if (!u.status) return base;
  let r = base;
  for (const [key, val] of orderedStatuses(u.status)) {
    if (isImmuneToStatus(s, u, key)) continue;
    const def = STATUS_REGISTRY[key];
    if (!def?.modifyVision) continue;
    const before = r;
    r = def.modifyVision(s, u, val, r);
    if (items && r !== before) items.push({ label: def.name, delta: r - before });
  }
  return r;
}

/**
 * 视野半径的缓存（只在决策作用域内生效，见 `memo.ts`）。
 *
 * 这个函数单次不贵，贵在它每次都要 `buildingAt` 扫一遍全场找"我是不是站在
 * 自家塔上"。而"看得见才打得到"那条判据会把每个兵 × 每个目标都问一遍，
 * 于是它被乘成了 O(单位³)：32×32、一百个兵时，一次决策里光这一项就一亿次级别。
 * 结果只取决于局面对象（兵的兵种、状态、落点、脚下有没有自家建筑），
 * 所以在同一次思考里问第二遍没有意义。
 */
const VISION_TABLE = 'vision';

type VisionBatch = { buildings: Unit[]; shared: Map<string, number> };

/** 算上扩展规则后的视野半径 */
export function visionOf(s: GameState, unit: Unit, batch?: VisionBatch): number {
  const cache = memoTable<Map<string, number>>(VISION_TABLE);
  if (cache) {
    const byUnit = memoByState(cache, s, () => new Map<string, number>());
    const hit = byUnit.get(unit.id);
    if (hit !== undefined) return hit;
    const r = visionOfNow(s, unit, batch);
    byUnit.set(unit.id, r);
    return r;
  }
  return visionOfNow(s, unit, batch);
}

function visionOfNow(s: GameState, unit: Unit, batch?: VisionBatch): number {
  const selfDef = utype(s, unit.type);
  // 物品（远征装备等）：`ItemDef.mods.vision`
  let r = selfDef.vision + itemModsOf(s, unit).vision;
  // 驻军：塔上的哨位看得比平地远——这是"兵进驻"最直接的收益
  const host = unitLayer(s, unit) === 'ground' ? buildingAt(s, unit.x, unit.y, batch?.buildings) : undefined;
  if (host && host.id !== unit.id && host.owner === unit.owner) {
    const hostDef = utype(s, host.type);
    if (hostDef.garrison && !underConstruction(host)) r = Math.max(r, hostDef.vision);
  }
  for (const e of activeExpansions(s)) {
    if (e.hooks.modifyVision) r = e.hooks.modifyVision({ state: s, player: unit.owner, unit, base: r, shared: batch?.shared });
  }
  /*
   * 地形给的视野修正（2026-12-03 并进本体，原来在「地形高差」的钩子里）。
   *
   * 排在扩展钩子之后，与当年它作为包排在注册表中间时一致；空中单位不吃。
   * 注意它**不能**抬高"本来就不看"的东西（兵种表 vision 0 = 桥）：
   * 当年钩子的输入 `base` 已经是 0，它内部那句 `Math.max(1, …)` 会把它抬成 1，
   * 但紧接着下面那道"本体里视野就是 0 就一格都不给"会再压回 0。
   * 这里保持同样的先后顺序，所以判据挪到了修正之后。
   */
  let here: Terrain | null = null;
  if (unitLayer(s, unit) === 'ground') here = surfaceTerrain(tileUnder(s, unit)) ?? null;
  if (here) r = visionHeightAdjust(here, r);
  // 显式的零视野定义（例如旧档建筑）不受加成和最低视野保护。
  if (selfDef.vision <= 0) return 0;
  r = applyStatusVision(s, unit, r);
  return Math.max(1, r);
}

// 面板上的一条算式现在定义在 ability-hooks.ts：能力的钩子要往里 push，
// 它得是接口层的东西。这里转出去，老的 import 路径不用改。
export type { StatItem };

export interface EffectiveStats {
  /** 当前状态下的有效攻击力（不含"打谁"才决定的项） */
  atk: number;
  atkBase: number;
  atkItems: StatItem[];
  /** 当前格上的有效护甲（含地形、光环、诅咒、扩展改甲） */
  armor: number;
  armorBase: number;
  armorItems: StatItem[];
  /** 算上减速/光环/扩展的移动力 */
  move: number;
  moveBase: number;
  moveItems: StatItem[];
  /** 有效视野 */
  vision: number;
  visionBase: number;
  visionItems: StatItem[];
  /** 有效射程 */
  range: number;
  rangeBase: number;
  rangeItems: StatItem[];
  /** 有效溅射半径 */
  splash: number;
  splashBase: number;
  splashItems: StatItem[];
  /** 有效溅射比例 */
  splashRatio: number;
}

/**
 * 点击单位时面板要显示的"真实数值"：把当前状态下就会生效的修正全算进去。
 *
 * 只收"现在就成立"的项——光环、击杀成长、威吓、狂暴、哀兵必胜、
 * 所在格地形、诅咒、扩展改甲。依赖"打谁"的项（冲锋、群势、追猎、
 * 长短皆可、魔法段、属性弱点）不进来：那些是"这一下打多疼"的问题，
 * 伤害预览给得出带目标的真数，塞进来只会让"我的攻击力"变成一个没人能对上号的数字。
 *
 * modifyArmor 钩子以本单位自己充当攻击者来估——现有钩子都只看防守方；
 * 以后有看攻击者的钩子，这里要跟着改（注释就是防这件事的）。
 */
export function effectiveStats(s: GameState, u: Unit): EffectiveStats {
  const def = utype(s, u.type);
  const expansions = activeExpansions(s);

  // ── 攻击 ──
  const atkBase = def.atk + (u.atkBonus ?? 0);
  const atkItems: StatItem[] = [];
  let atk = atkBase;
  if (u.atkBonus) atkItems.push({ label: '永久强化', delta: u.atkBonus });
  // 物品（远征装备等）：`ItemDef.mods.atk` / `atkPct` —— 和 attackPowerNow 同一处（基础之后、光环之前）
  {
    const im = itemModsOf(s, u);
    const before = atk;
    atk += im.atk;
    if (im.atkPct) atk = Math.round(atk * (1 + im.atkPct / 100));
    if (atk !== before) atkItems.push({ label: '装备', delta: atk - before });
  }
  for (const src of auraSourcesOf(s, u, 'allyAtk')) {
    atk += src.value;
    atkItems.push({ label: src.label, delta: src.value });
  }
  // 百分比光环要和 attackPowerNow 算在同一处，否则面板和实际会分家
  const atkPctSrc = allyAtkPctOf(s, u);
  if (atkPctSrc) {
    const before = atk;
    atk = Math.round(atk * (1 + atkPctSrc.value));
    if (atk !== before) {
      atkItems.push({ label: atkPctSrc.label, delta: atk - before });
    }
  }
  const chalAtkPct = challengeEnemyAtkPct(s, u.owner);
  if (chalAtkPct > 0) {
    const before = atk;
    atk = Math.round(atk * (1 + chalAtkPct / 100));
    if (atk !== before) {
      atkItems.push({ label: '困难模式', delta: atk - before });
    }
  }
  // 老兵不死：击杀数只在扩展开启时增长，kills > 0 就说明加成真实存在
  // 状态修正攻击力面板：与 computeDamage 同一段逻辑，位置也在光环之后
  for (const [key, val] of orderedStatuses(u.status)) {
    if (isImmuneToStatus(s, u, key)) continue;
    const sdef = STATUS_REGISTRY[key];
    if (!sdef?.modifyAtk) continue;
    const before = atk;
    atk = sdef.modifyAtk(s, u, val, atk);
    if (atk !== before) atkItems.push({ label: sdef.name, delta: atk - before });
  }
  // 扩展修改攻击力明细
  for (const e of expansions) {
    if (e.hooks.modifyStatAtk) {
      const before = atk;
      atk = e.hooks.modifyStatAtk({ state: s, unit: u, atk });
      if (atk !== before) {
        atkItems.push({ label: e.name, delta: atk - before });
      }
    }
  }
  for (const src of fearSourcesOf(s, u)) {
    atk -= src.value;
    atkItems.push({ label: src.label, delta: -src.value });
  }
  for (const src of hexSourcesOf(s, u)) {
    const before = atk;
    atk = Math.round(atk * (1 - src.value));
    atkItems.push({ label: src.label, delta: atk - before });
  }
  // 面板上的攻击力修正（狂暴，以及以后任何"现在就成立"的攻击加成）。
  // 放在威吓之后、哀兵必胜之前：原来就在这个位置，而乘法必须吃满前面的加减。
  const atkCtx: HookCtx = {
    state: s,
    // 图：`self` 会被 runBound 逐个改绑，所以必须用 getter——
    // 写成固定字段的话，第二条能力拿到的是第一个主人的那张图。
    get board() {
      return boardIdOf(this.self);
    },
    self: u,
    // 面板没有对手：算攻击时它当自己是出手的一方，算护甲时当自己挨打。
    // 这样看 side 的能力在面板上也会按玩家预期生效。
    side: 'attacker',
    atk,
    armor: 0,
    damage: 0,
    items: atkItems,
    isCounter: false,
    terrainBonus: 0,
    ignoreCover: false,
    distance: 0,
    api: abilityApi,
  };
  runStaged(stagedOfUnit<HookCtx>(s, u, 'statAttack'), atkCtx);
  atk = atkCtx.atk;
  for (const expansion of expansions) {
    const adjustment = expansion.adjustDisplayedAttack?.(s, u, atk);
    if (!adjustment) continue;
    atkItems.push({ label: adjustment.label, delta: adjustment.value - atk });
    atk = adjustment.value;
  }

  // ── 护甲（按当前所在格算）──
  const armorItems: StatItem[] = [];
  if (u.armorBonus) armorItems.push({ label: '圣剑觉醒', delta: u.armorBonus });
  const armorBase = ownArmorOf(s, u, armorItems);
  let armor = armorBase;
  // 地形加成按**这个单位所在的图**取：月球上站在环形山里，面板该写环形山的 +2 甲
  const tile = tileUnder(s, u);
  for (const src of auraSourcesOf(s, u, 'allyArmor')) {
    armor += src.value;
    armorItems.push({ label: src.label, delta: src.value });
  }
  /*
   * 护甲百分比光环（玄石印）。
   *
   * 位置和攻击那侧的 `allyAtkPct` 对齐：**加法光环之后、地形之前**。
   * 放在地形之前是有意的——地形是"掩体 +2"，它不该被百分比放大，
   * 否则同一条光环在山地上比在平原上值钱，玩家没法估算。
   *
   * 保底 +1：`round(3 × 0.1) = 0`，不给保底的话这条光环在前期等于不存在，
   * 而 2 代的玄石印主要就是给低境界修士保命用的。
   */
  const armorPctSrc = allyArmorPctOf(s, u);
  if (armorPctSrc) {
    const before = armor;
    armor += Math.max(1, Math.round(before * armorPctSrc.value));
    armorItems.push({ label: armorPctSrc.label, delta: armor - before });
  }
  // 地形护甲：**空中层不吃这一条**。飞机不在林子里、不在山脊上，
  // 脚下是什么对它没有任何意义——给它 +2 掩体等于让"贴着树林飞"变成一种战术，
  // 而空中层存在的理由恰恰是"从上面过去，地面的事与它无关"。
  const terrainDef = tile && unitLayer(s, u) === 'ground' ? terrainDefOf(surfaceTerrain(tile)) : 0;
  if (terrainDef !== 0) {
    armor += terrainDef;
    armorItems.push({ label: `地形 · ${terrainNameOf(surfaceTerrain(tile!) ?? 'plain')}`, delta: terrainDef });
  }
  // 面板上的护甲修正（林地之主）：和地形加成同一种东西，所以紧跟在它后面，
  // 也在驻军、诅咒之前——那两项排在它之后，面板上的算式才和结算顺序一致。
  const armorCtx: HookCtx = {
    state: s,
    // 图：`self` 会被 runBound 逐个改绑，所以必须用 getter——
    // 写成固定字段的话，第二条能力拿到的是第一个主人的那张图。
    get board() {
      return boardIdOf(this.self);
    },
    self: u,
    side: 'defender',
    atk: 0,
    armor,
    damage: 0,
    items: armorItems,
    isCounter: false,
    terrainBonus: 0,
    ignoreCover: false,
    distance: 0,
    api: abilityApi,
  };
  runStaged(stagedOfUnit<HookCtx>(s, u, 'statArmor'), armorCtx);
  armor = armorCtx.armor;
  const garrison = garrisonBonus(s, u);
  if (garrison !== 0) {
    armor += garrison;
    armorItems.push({ label: '驻军', delta: garrison });
  }
  /*
   * 状态修正护甲（面板，按 StatusDef.order）。
   *
   * **跳过 `ward-pill`**：它加的是百分比，必须等扩展钩子（境界护甲）
   * 跑完再乘，否则修士 0 期护甲是 0、+25% 算成 0。它由下面第二段处理。
   * 2026-12-04 第 5 步：这里原本是通用循环，加了百分比类状态之后
   * 必须把"固定值"和"百分比"分成两段（顺序要求不同）。
   */
  for (const [key, val] of orderedStatuses(u.status)) {
    if (isImmuneToStatus(s, u, key)) continue;
    if (key === 'ward-pill') continue;
    const def = STATUS_REGISTRY[key];
    if (def?.modifyArmor) {
      const before = armor;
      armor = def.modifyArmor(s, u, val, armor);
      if (armor !== before) armorItems.push({ label: def.name, delta: armor - before });
    }
  }
  // 圣旗（神圣骑士长）：**固定值**临时护甲。面板和结算必须读同一个字段，
  // 否则会出现"面板写着 10 点、实际按 7 点算"这种只能靠猜的偏差。
  //
  // 注意它和 `armorPct` 是**两个位置**：固定值加在这里（基础护甲那一层），
  // 百分比要等扩展钩子（境界护甲）跑完再加——否则修士 0 期护甲是 0，
  // "+25%" 会变成 "+0"。这条是实测踩出来的，别合并回去。
  //
  // ⚠️ 它**不进 `armorItems`**（药力/技能增益都不进）：属性下面那串修正项是
  // "这个数字为什么是这样"，读起来像地形或永久加成；而 buff 是会到期的，
  // 它真正的家在面板的状态栏里（`statusRow` 会画成「护体丹 2 回合」）。
  // 两处都写一遍，玩家反而会以为有两个不同的东西。
  for (const src of curseSourcesOf(s, u)) {
    armor -= src.value;
    armorItems.push({ label: src.label, delta: -src.value });
  }

  // 扩展改甲（堑壕战等）：一条钩子一行，标签用扩展名
  for (const e of activeExpansions(s)) {
    if (e.hooks.modifyArmor) {
      const before = armor;
      armor = e.hooks.modifyArmor({
        state: s,
        attacker: u,
        defender: u,
        armor,
        isCounter: false,
        // 查自己直接给当前值：否则「按友军护甲加甲」那条钩子会转回来再算一次自己
        armorOf: (x) => (x.id === u.id ? armor : effectiveStats(s, x).armor),
        visionOf: (x) => visionOf(s, x),
      });
      if (armor !== before) armorItems.push({ label: e.name, delta: armor - before });
    }
  }

  // 百分比护甲（护体丹）：必须等扩展钩子（修真包的境界护甲）跑完再乘。
  // 放在那之前，修士的护甲还是 0，+25% 会算成 0——实测踩过一次。
  //
  // 同样不进 `armorItems`，理由见上面那条：buff 由状态栏负责表达。
  /*
   * 状态的**百分比**护甲加值（护体丹 `ward-pill` 的 armorPct）。
   *
   * 必须等扩展钩子（境界护甲）跑完再乘，否则修士 0 期护甲是 0、+25% 算成 0。
   * 所以它**不能**和上面那批固定加值放在同一个循环里——这就是为什么
   * 上面那个循环要跳过 `ward-pill`。
   */
  for (const [key, val] of orderedStatuses(u.status)) {
    if (isImmuneToStatus(s, u, key)) continue;
    if (key !== 'ward-pill') continue;
    const sdef = STATUS_REGISTRY[key];
    if (sdef?.modifyArmor) armor = sdef.modifyArmor(s, u, val, armor);
  }

  /*
   * 地图环境：护甲整除数、无保底。
   *
   * 放在**所有加成之后**：穿什么甲都挡不住没有空气这件事，
   * "甲不值钱"是环境决定的，不是某一层加成能抵消的。
   * 面板必须和 `computeDamage` 同一位置，否则会出现"面板 2 甲、实际按 2 甲算"
   * 之外的第三种数——那种偏差最难查。
   */
  const hz = hazardFromAttrs(s, u);
  if (hz) {
    const before = armor;
    armor = hazardArmorOf(armor, hz);
    if (armor !== before) armorItems.push({ label: hz.name, delta: armor - before });
  }

  // ── 移动力 (严格按照 movePower 的执行顺序) ──
  const moveBase = def.move;
  const moveItems: StatItem[] = [];
  let moveNow = moveBase;
  if (moveBase > 0) {
    for (const [key, val] of orderedStatuses(u.status)) {
      if (isImmuneToStatus(s, u, key)) continue;
      const sdef = STATUS_REGISTRY[key];
      if (sdef?.modifyMove) {
        const before = moveNow;
        moveNow = sdef.modifyMove(s, u, val, moveNow);
        if (moveNow !== before) moveItems.push({ label: sdef.name, delta: moveNow - before });
      }
    }
    for (const src of auraSourcesOf(s, u, 'allyMove')) {
      moveNow += src.value;
      moveItems.push({ label: src.label, delta: src.value });
    }
    const beforeClamp = moveNow;
    moveNow = Math.max(1, moveNow);
    if (moveNow !== beforeClamp) moveItems.push({ label: '保底', delta: moveNow - beforeClamp });

    // 封印阵：和 movePower 同一位置（保底之后）
    const sealSrc = foeMovePctOf(s, u);
    if (sealSrc.value < 1) {
      const before = moveNow;
      moveNow = Math.floor(moveNow * sealSrc.value);
      if (moveNow !== before) moveItems.push({ label: sealSrc.label, delta: moveNow - before });
    }
    const sealFlatSrc = foeMoveFlatOf(s, u);
    if (sealFlatSrc.value > 0) {
      const before = moveNow;
      moveNow = Math.max(0, moveNow - sealFlatSrc.value);
      if (moveNow !== before) moveItems.push({ label: sealFlatSrc.label, delta: moveNow - before });
    }

    for (const e of activeExpansions(s)) {
      if (e.hooks.modifyMove) {
        const before = moveNow;
        moveNow = e.hooks.modifyMove({
        state: s,
        unit: u,
        move: moveNow,
        visionOf: (x) => visionOf(s, x),
      });
        if (moveNow !== before) moveItems.push({ label: e.name, delta: moveNow - before });
      }
    }
    // 与 movePower 一样，先应用地图环境，再应用兵种天赋。
    if (hz) {
      const before = moveNow;
      moveNow = hazardMoveOf(moveNow, hz);
      if (moveNow !== before) moveItems.push({ label: hz.name, delta: moveNow - before });
    }
    moveNow = applyBaseStatModifiers(def, u, 'finalMove', moveNow, moveItems);
    const spent = u.moveSpent ?? 0;
    if (spent > 0) {
      moveNow = Math.max(0, moveNow - spent);
      moveItems.push({ label: '已消耗', delta: -spent });
    }
  }

  // ── 视野 (按 visionOf 展开) ──
  const visionBase = def.vision;
  const visionItems: StatItem[] = [];
  let visionNow = visionBase;
  {
    const iv = itemModsOf(s, u).vision;
    if (iv) {
      visionNow += iv;
      visionItems.push({ label: '装备', delta: iv });
    }
  }
  const host = unitLayer(s, u) === 'ground' ? buildingAt(s, u.x, u.y) : undefined;
  if (host && host.id !== u.id && host.owner === u.owner) {
    const hostDef = utype(s, host.type);
    if (hostDef.garrison && !underConstruction(host) && hostDef.vision > visionNow) {
      visionItems.push({ label: '驻军', delta: hostDef.vision - visionNow });
      visionNow = hostDef.vision;
    }
  }
  for (const e of activeExpansions(s)) {
    if (e.hooks.modifyVision) {
      const before = visionNow;
      visionNow = e.hooks.modifyVision({ state: s, player: u.owner, unit: u, base: visionNow });
      if (visionNow !== before) visionItems.push({ label: e.name, delta: visionNow - before });
    }
  }
  visionNow = applyStatusVision(s, u, visionNow, visionItems);

  // ── 射程 ──
  const rangeBase = def.range;
  const rangeItems: StatItem[] = [];
  let rangeNow = rangeBase;
  {
    const ir = itemModsOf(s, u).range;
    if (ir) {
      rangeNow += ir;
      rangeItems.push({ label: '装备', delta: ir });
    }
  }
  if (ammoOf(def) > 0 && outOfAmmo(s, u)) {
    rangeItems.push({ label: '弹药耗尽', delta: 1 - rangeNow });
    rangeNow = 1;
  } else {
    // 状态改射程：顺序与 `effectiveRange()` 一致（状态 → 扩展）
    for (const [key, val] of orderedStatuses(u.status)) {
      if (val <= 0 || isImmuneToStatus(s, u, key)) continue;
      const sdef = STATUS_REGISTRY[key];
      if (!sdef?.modifyRange) continue;
      const before = rangeNow;
      rangeNow = sdef.modifyRange(s, u, val, rangeNow);
      if (rangeNow !== before) rangeItems.push({ label: sdef.name, delta: rangeNow - before });
    }
    for (const e of activeExpansions(s)) {
      if (e.hooks.modifyRange) {
        const before = rangeNow;
        rangeNow = e.hooks.modifyRange({ state: s, unit: u, range: rangeNow });
        if (rangeNow !== before) rangeItems.push({ label: e.name, delta: rangeNow - before });
      }
    }
  }

  // ── 溅射 ──
  const splashBase = def.splash ?? 0;
  const splashItems: StatItem[] = [];
  let splashNow = splashBase;
  // 状态改溅射（2026-12-04 第 6 步；修真「天魔解体大法」+1 格）
  for (const [key, val] of orderedStatuses(u.status)) {
    if (isImmuneToStatus(s, u, key)) continue;
    const sdef = STATUS_REGISTRY[key];
    if (!sdef?.modifySplash) continue;
    const before = splashNow;
    splashNow = sdef.modifySplash(s, u, val, splashNow);
    if (splashNow !== before) splashItems.push({ label: sdef.name, delta: splashNow - before });
  }
  for (const e of activeExpansions(s)) {
    if (e.hooks.modifySplash) {
      const before = splashNow;
      splashNow = e.hooks.modifySplash({ state: s, attacker: u, splash: splashNow });
      if (splashNow !== before) splashItems.push({ label: e.name, delta: splashNow - before });
    }
  }

  return {
    atk, atkBase, atkItems,
    armor, armorBase, armorItems,
    move: moveNow, moveBase, moveItems,
    vision: visionNow, visionBase, visionItems,
    range: rangeNow, rangeBase, rangeItems,
    splash: splashNow, splashBase, splashItems,
    splashRatio: (u.custom?.splashRatio as number) ?? CONFIG.splashRatio,
  };
}

/** 算上扩展规则后的兵种造价 */
export function recruitCost(
  s: GameState,
  player: PlayerId,
  def: UnitTypeDef,
  source?: ProduceSource,
): number {
  if (revivalType(s, player, def.id)) return def.cost * 2;
  // 2027-01-01：供奉（gate-offering）——**造价不被任何机制修正，只花金币**。
  // 不走任何 modifyCost；原价返回（城郭/大征兵/闪电战/月球翻倍…全部不生效）。
  if (def.abilities?.includes('gate-offering')) return Math.max(0, def.cost);
  let cost = def.cost;
  for (const e of activeExpansions(s)) {
    if (e.hooks.modifyCost) cost = e.hooks.modifyCost({ state: s, player, unitType: def, cost, source });
  }
  /*
   * 困难词条「产能爬坡 / 产能过热」（2026-12-15）。
   *
   * 放在扩展钩子之后、只对**玩家席位**生效（敌人不涨）：倍率是
   * 1.1 的已造次方（爬坡）乘 过热倍率（2 倍起、每过一回合 -0.5），
   * 最后向上取整。没有勾这两个词条时 `challengeCostMultiplier` 返回 1，零影响。
   * 只涨金币这一段（扩展的粮/材不涨）——所以放在 `recruitCost` 里，不碰 `recruitResCost` 的额外资源。
   */
  if (isPlayerSeatInChallenge(s, player)) {
    const mult = challengeCostMultiplier(s, player, def.id);
    if (mult > 1) cost = challengeCostWithMultiplier(Math.max(0, cost), mult);
  }
  return Math.max(0, cost);
}

/**
 * 一个兵种的**完整价格**：金币 + 其它资源。
 *
 * 金币那一段走老的 modifyCost（所有既有扩展都在改它），其它资源走
 * modifyResourceCost。两个钩子分开而不是合成一个"价格对象"：
 * 合并等于把所有既有扩展的签名改一遍，而它们关心的事情本来就只有金币。
 *
 * `source` 是"从哪儿造"（城 / 哪座产兵建筑）。不传 = 不分产兵点，
 * 这正是老调用方的行为；传了之后扩展才能做"同一件兵，城里卖金币、
 * 宗门里卖灵石"这种按产地的定价（修真包就是这么用的）。
 */
export function recruitResCost(
  s: GameState,
  player: PlayerId,
  def: UnitTypeDef,
  source?: ProduceSource,
): ResourceCost {
  const gold = recruitCost(s, player, def, source);
  if (revivalType(s, player, def.id)) return { [GOLD]: gold };
  // 供奉：只花金币——资源那一段不（多出）加；原 costRes 照旧（理论上供奉单位不带 costRes）
  if (def.abilities?.includes('gate-offering')) return gold > 0 ? { [GOLD]: gold } : {};
  let extra: ResourceCost = { ...(def.costRes ?? {}) };
  for (const e of activeExpansions(s)) {
    if (e.hooks.modifyResourceCost) {
      extra = e.hooks.modifyResourceCost({
        state: s,
        player,
        unitType: def,
        baseCost: def.cost,
        goldCost: gold,
        cost: extra,
        source,
      });
    }
  }
  const out: ResourceCost = { ...cleanCost(extra) };
  if (gold > 0) out[GOLD] = gold;
  return out;
}

/**
 * 招这一个兵，这一下**真正要从国库里扣多少**。
 *
 * 和 `recruitResCost` 的差别只有一条：英雄**第一次**招要额外付解锁费。
 * 抽成函数是因为这笔钱有三个地方要算，而它们以前各算各的：
 *   · 规则层（`doRecruit`）——扣钱；
 *   · 指挥官面板（硬币图标旁边那个"≈ 多少金"）——给玩家预估；
 *   · AI 采购（`recruitCandidate` / `planOrders`）——判断买不买得起。
 *
 * 三处只要有一处漏了解锁费，症状都一样：面板说买得起、AI 也以为买得起，
 * 到了规则层被"资源不足"拒掉，那一格生产序列就静默空转——玩家排了英雄，
 * 结果什么都没发生，还找不出原因。所以这个口径只能有一份。
 *
 * `price` 是兵价、`unlockFee` 是这次要额的解锁费、`total` 是两者之和
 * （多资源扩展下 `price` 里可能还有矿石/木头等资源），`gold` 是 `total` 里的金币段——
 * 界面和 AI 平时只关心这一个数，省得各自去查 `GOLD`。
 */
export function recruitPriceOf(
  s: GameState,
  player: PlayerId,
  def: UnitTypeDef,
  source?: ProduceSource,
): { price: ResourceCost; unlockFee: number; total: ResourceCost; gold: number } {
  const price = recruitResCost(s, player, def, source);
  const needUnlock = hasFlag(def, 'hero') && !revivalType(s, player, def.id) && !(s.unlocked?.[player] ?? []).includes(def.id);
  const unlockFee = needUnlock ? Math.max(0, numUnitStat(def, 'unlockCost')) : 0;
  const total: ResourceCost = { ...price };
  if (unlockFee > 0) total[GOLD] = (total[GOLD] ?? 0) + unlockFee;
  return { price, unlockFee, total, gold: total[GOLD] ?? 0 };
}

/** 面板和扣费使用同一份产地报价。延续原来的整笔折扣，合计只取整一次。 */
export function productionQuote(s: GameState, player: PlayerId, def: UnitTypeDef, source?: ProduceSource) {
  const quote = recruitPriceOf(s, player, def, source);
  if (source?.kind !== 'camp') return quote;
  const scale = produceCostScale(utype(s, source.camp.type));
  if (scale === 1) return quote;
  const price = scaleCost(quote.price, scale);
  const total = scaleCost(quote.total, scale);
  const gold = total[GOLD] ?? 0;
  return { price, unlockFee: gold - (price[GOLD] ?? 0), total, gold };
}

/**
 * 这个英雄现在能不能再招一个：场上已经有、或者蛋还等着孵，都不行。
 *
 * 为什么单拎出来：规则层（`doRecruit`）和 AI 采购（`recruitCandidate`）都要判，
 * 两处各写一遍必然漂——以前 `doRecruit` 只看 `units`，于是不死鸟倒下、
 * 蛋还没孵的时候能再买一只，场上最后站起来两只不死鸟。
 */
export function heroBlocked(s: GameState, player: PlayerId, def: UnitTypeDef): string | null {
  if (!hasFlag(def, 'hero')) return null;
  const sameHero = (type: string): boolean => type === def.id || baseUnitType(type) === def.id;
  if (s.units.some((u) => u.owner === player && u.hp > 0 && sameHero(u.type))) {
    return `${def.name} 是英雄，场上只能有一个`;
  }
  if (
    stowedEntries(s, { includeTimeGap: true }).some(
      (entry) => entry.unit.owner === player && entry.unit.hp > 0 && sameHero(entry.unit.type),
    ) ||
    stowedAirwingRecords(s).some((rec) => rec.owner === player && sameHero(rec.plane.type))
  ) {
    return `${def.name} 是英雄，场上只能有一个（已在载具或转运中）`;
  }
  const egg = s.pendingEgg;
  if (egg && egg.owner === player && sameHero(egg.type)) {
    return `${def.name} 的蛋还在原地等着孵，别急着再造一只`;
  }
  return null;
}

/** 这一格能不能站人：水不行，敌方城市也不行（城池得先打下来） */
/**
 * 这一格对某个单位来说能不能进。
 *
 * 地形一律问 `terrainWalkable`（它按兵种回答）：陆军进不了水，水军上不了岸
 * （桥面算岸），掠水/飞行能进水，高山谁都不能进。城市格按归属判定。
 */
/**
 * 这一席所在的队伍（含自己）。
 *
 * 没写 `seats.teams` 的对局返回 `[p]` —— 一个人一队，界面上"队名"就等于人名，
 * 所以下面那个 `teamNameOf` 在既有对局里输出和以前一模一样。
 *
 * 只在有队伍的对局里，返回值才可能多于一个。席位顺序跟着 `teams` 走（作者写的顺序），
 * 这样"红方 + 蓝方"这类文案不会因为遍历顺序不同而在两次渲染里换位置。
 */
export function teamOf(s: GameState, p: PlayerId): PlayerId[] {
  const teams = s.config.level?.seats?.teams;
  if (!teams || teams.length === 0) return [p];
  return teams.find((group) => group.includes(p)) ?? [p];
}

/**
 * 这一席所在队伍的名字。
 *
 * 单人队就是那个席位名；同盟队用「 + 」连起来（"红方 + 蓝方"）。
 * 界面层所有"谁赢了"的地方都该走这个函数，别直接写 `players[winner].name`——
 * 那会让"两个真人合作打赢了"显示成"只有红方赢了"，蓝方看着像输了。
 */
export function teamNameOf(s: GameState, p: PlayerId): string {
  return teamOf(s, p)
    .map((x) => s.players[x]?.name ?? `${x} 方`)
    .join(' + ');
}

export function blockedFor(
  s: GameState,
  x: number,
  y: number,
  unit: {
    type: string;
    owner: PlayerId;
    modules?: string[];
    layer?: UnitLayer;
    id?: string;
    custom?: Record<string, unknown>;
    /**
     * 这个"人"在哪张图上（2026-12-02 加）。
     *
     * 规则层的口径：**问"这一格能不能进"必须先知道问的是哪张图**。
     * 不传就是地球——旧存档、旧回放、所有单图玩法都没这个字段，
     * 行为逐位不变。真实单位（`Unit`）本身就带 `board`，所以传整只即可。
     */
    board?: BoardId;
  },
): boolean {
  const board = boardIdOf(unit);
  const tile = tileAtOn(s, board, x, y);
  if (!tile) return true;

  /*
   * 扩展加的"软墙"（梦境相位这类**位置约束**）。
   *
   * 问在这里而不是在 `doMove` 里：`blockedFor` 是寻路高亮、实际移动、
   * 上船下船**共用**的那一处，只改它才不会出现"看着能走、点了走不过去"。
   */
  for (const e of activeExpansions(s)) {
    if (!e.hooks.canEnterTile) continue;
    if (!e.hooks.canEnterTile({ state: s, unit, x, y })) return true;
  }

  const def = utype(s, unit.type);
  /*
   * 「反重力悬浮」：地面素体装上之后走的是空中那一套。
   *
   * 为什么要在这一层单独判：`terrainWalkable` 只看**兵种**，而悬浮是**模块**，
   * 不在这里补一刀，装了悬浮的砧照样过不了河——面板写着"空中单位"，
   * 实际一步都走不动。
   * 高山仍然进不去：连飞行兵都进不去（`terrainWalkable` 的既有口径），
   * 悬浮没有理由比飞行更自由。
   */
  const hover =
    !unit.layer && modulesOf(unit as Unit).length > 0 && hasHoverModule(s, unit as Unit);
  if (hover) {
    if (tile.terrain === 'mountain') return true;
  } else if (!terrainWalkableOn(def, tile, footprintOf(s, unit))) {
    return true;
  }

  if (tile.cityId) {
    const city = cityById(s, tile.cityId);
    // 废墟可以进：进城那一下就是"接管"这个动作本身
    // 友军的城也不挡：合作关里两人可以走对方的城（但入驻仍然按各家的城算）
    if (city && isActiveCity(city) && !sameTeam(s, city.owner, unit.owner)) return true;
  }
  return false;
}

/**
 * 潜行：站在森林/丘陵上的单位，只有贴到相邻格的敌人才发现得了它。
 *
 * 这是"迷雾 + 地形"两条机制的交叉点，不是面板数值：
 * 开阔地上一点用没有，蹲在林子里才成立，而破解办法是走过去或者绕路。
 * 关掉迷雾时也一律无效——没有迷雾就没有"看不见"这回事。
 */
export function isHiddenFrom(s: GameState, unit: Unit, viewer: PlayerId): boolean {
  if (!s.fog) return false;
  if (unit.owner === viewer) return false;
  /*
   * 技能带来的隐匿（刺客大师）：不挑地形、也不看"动没动过"——
   * 它是主动藏起来的，藏到自己的下个回合开始。
   *
   * 2026-12-04 删 `heroBuff`：改成问"身上有没有状态在给隐匿"。
   */
  const skillHidden = statusGrantsHidden(unit);
  // 能力带来的隐匿：各自说自己的成立条件（潜行要看地形，隐匿要看这回合动没动）。
  // 一条兵种挂了几条隐匿就都问一遍，任一成立就算藏住了。
  // 2026-12-26：记下「是哪条能力的 hidden 成立」+ 它的信息深度——给观察者的
  // `seeHidden`（超感知）做深度裁决用。
  let byAbility = false;
  let hiddenAbility: string | undefined;
  let hiddenDepth = 0;
  for (const id of unitEffectiveAbilityIds(s, unit)) {
    const def = abilityById(id);
    const hiddenHook = def?.hooks?.hidden;
    if (!hiddenHook) continue;
    if (hiddenHook({ state: s, self: unit, viewer, api: abilityApi })) {
      byAbility = true;
      hiddenAbility = id;
      hiddenDepth = typeof def?.infoDepth === 'number' && Number.isFinite(def.infoDepth) ? def.infoDepth : 0;
      break;
    }
  }
  if (!skillHidden && !byAbility) return false;

  /*
   * **看穿隐形**（信息深度裁决，2026-12-26）：观察者的能力里挂 `seeHidden`（超感知）的，
   * 自己按深度判能不能看穿这条能力隐形（`hiddenAbility` / `hiddenDepth`）。
   * 状态给的隐匿（`skillHidden`，如刺客大师）没有能力 id — `hiddenDepth` = 0、
   * `hiddenAbility` undefined，`seeHidden` 自己决定要不要管。
   * 只在「能力隐形」成立时问（`byAbility`）；核不替扩展比深度。
   */
  if (byAbility) {
    for (const v of unitsOf(s, viewer)) {
      if (boardIdOf(v) !== boardIdOf(unit)) continue;
      for (const id of unitEffectiveAbilityIds(s, v)) {
        const hook = abilityById(id)?.hooks?.seeHidden;
        if (!hook) continue;
        if (hook({ state: s, self: v, target: unit, hiddenAbility, hiddenDepth, api: abilityApi })) return false;
      }
    }
  }

  // 贴脸就能看见——这是所有隐匿效果共同的破法。
  // 「反潜」这类能力可以把这一格往外推（`detect` 钩子），推几格由能力自己按
  // 目标类型决定：声纳探的是潜艇，不该顺手把树林里的刺客一起照出来。
  for (const v of unitsOf(s, viewer)) {
    if (boardIdOf(v) === boardIdOf(unit) && distBetweenUnits(s, v, unit) <= 1 + detectBonus(s, v, unit)) return false;
  }
  return true;
}

/**
 * 这个兵种有没有"会藏起来"的本事（潜行 / 隐匿 / 潜航 / 隐身 / 刺客大师）。
 *
 * 只回答"它有没有这类能力"，不回答"此刻藏住了没"——后者要按观察者逐个算，
 * 见 `isHiddenFrom`。界面要显示角标，两件事都得问，所以分开两个函数。
 */
export function hidesInFog(s: GameState, unit: Unit): boolean {
  if (statusGrantsHidden(unit)) return true;
  return hooksOfUnit(s, unit).some((h) => !!h.hidden);
}

/**
 * 对**每一个**敌人是不是都藏住了。
 *
 * 隐匿是逐观察者判定的（潜行看地形、刺客看这回合动没动、贴脸会破），
 * 所以"我藏住了没"在多人局里没有唯一答案。界面给自家单位挂角标时，
 * 只要还有一家看得见它，就得说"已现形"——那才是它真正面临的风险。
 */
export function hiddenFromAllFoes(s: GameState, unit: Unit): boolean {
  if (!s.fog) return false;
  for (const p of Object.keys(s.players) as PlayerId[]) {
    if (p === unit.owner) continue;
    if (!isHiddenFrom(s, unit, p)) return false;
  }
  return true;
}

/** 这个单位对"目标"的额外发现距离（多条能力取最大的那条，不叠加） */
function detectBonus(s: GameState, viewerUnit: Unit, target: Unit): number {
  const hooks = hooksOfUnit(s, viewerUnit);
  let best = 0;
  for (const h of hooks) {
    if (!h.detect) continue;
    const v = h.detect({ state: s, self: viewerUnit, target, api: abilityApi });
    if (v > best) best = v;
  }
  return best;
}

/**
 * 可达格（Dijkstra，因为地形消耗不同，BFS 会算错）。
 * 返回 格索引 -> 累计消耗。被友军占据的格子会从结果里去掉：
 * 己方单位可以穿过友军，但不能停在友军身上。
 */
export function reachableTiles(s: GameState, unit: Unit): Map<number, number> {
  return searchMovement(s, unit);
}

/**
 * **这一回合内走得到哪些格**（key = 格号，value = 要几步）。
 *
 * `export`：v5 的"一回合一层"距离场要用它（`core/v5/reach.ts` 的
 * `graph({ move })`）。规则层自己也在用——**这是同一把尺子**，
 * 所以距离场算出来的"能到哪"和引擎真正允许的"能到哪"不会有两个答案。
 *
 * 预算来自 `movePower(s, unit)`，所以 `unit` 必须是**真实的单位对象**
 * （它要读类型、位置、状态、能力）。建图时要给每个格造一个临时单位。
 */

/** 周期边界（无限空间）：把坐标按图宽高绕回界内 */
function wrapCoord(v: number, size: number): number {
  if (size <= 0) return v;
  return ((v % size) + size) % size;
}
/** 同上（同义，visibleTilesOn 里用） */
function wrapMod(v: number, size: number): number {
  if (size <= 0) return v;
  return ((v % size) + size) % size;
}

/**
 * 这个单位能**碾压**它吗（2027-01-02「碾压」能力）。
 *
 * 三个条件，缺一不可：
 *   1. 我有「碾压」能力（`crush` 钩子，兵种天赋 / 后天 / 临时 / 状态授予都算）且**我自己**
 *      在地面层（`unitLayer(s, attacker) === 'ground'`）——水下的海鳗、空中的单位碾压失效；
 *   2. 它是**敌方地面层**的单位（空中、水下层不算；同队不算）；
 *   3. 它的**当前血量**不到**我的最大血量**的一半（`hp * 2 < 我的 maxHp`）——
 *      注意比的是"我的"，不是它自己的。
 *
 * 桥是例外：桥谁都能从下面过，既不挡路也碾不掉；废墟同理（走上去是重建）。
 * 建筑**不算例外**（除了桥）：所以「碾过一堵半血的碉堡」是成立的。
 *
 * 城市单列成 `canCrushCity`（同一个门槛，读城市的当前 `hp`）。
 */
export function canCrush(s: GameState, attacker: Unit, victim: Unit): boolean {
  if (!hasFlagOn(s, attacker, 'crush')) return false;
  // 碾压只在陆地层生效：潜进水下的巨型海鳗（3×3、水陆两栖）不算陆地单位
  if (unitLayer(s, attacker) !== 'ground') return false;
  if (victim.id === attacker.id) return false;
  if (sameTeam(s, victim.owner, attacker.owner)) return false;
  if (unitLayer(s, victim) !== 'ground') return false;
  if (utype(s, victim.type).category === 'building' && isBridgeDef(utype(s, victim.type))) return false;
  if (victim.custom?.['containment:ruined'] === true) return false;
  const max = maxHpOf(s, attacker);
  return victim.hp * 2 < max;
}

/**
 * 能不能把这座**敌方城市**碾平（2027-01-02）：
 * 同一个门槛——城当前耐久 `< 碾压者最大血量 / 2`；同队/废墟不算。
 * 结果和攻城打空一样：`destroyCity` → 城变废墟（驻军被逐出）。
 */
export function canCrushCity(s: GameState, attacker: Unit, city: City): boolean {
  if (!hasFlagOn(s, attacker, 'crush')) return false;
  if (unitLayer(s, attacker) !== 'ground') return false;
  if (!isActiveCity(city)) return false;
  if (sameTeam(s, city.owner, attacker.owner)) return false;
  if (boardIdOf(city) !== boardIdOf(attacker)) return false;
  const max = maxHpOf(s, attacker);
  return city.hp * 2 < max;
}

export function searchMovement(s0: GameState, unit: Unit, previous?: Map<number, number>): Map<number, number> {
  if (unit.stranded) return new Map();
  /*
   * 按**单位所在的那张图**算：月球上的兵不能用地球的地形和宽度寻路。
   * 换成的是一份只读投影（`boardStateOf`），地球单位拿到的就是原 state。
   */
  const s = boardStateOf(s0, unit);
  const board = boardIdOf(unit);

  // 占地 2 的单位也能移动（2026-10-30）。
  //
  // 以前这里是一句"占地 2 一律返回空集"——那时 2×2 只有炮台、兵营这类
  // 移动力 0 的建筑，等于没写。航空母舰要做成 2×2 之后，"不会动"就成了
  // 规则错误，所以这一版把它做成真的：
  //
  //   · 锚点走一步，n×n 四格跟着挪 → 每一步都要求**四格地形全过**；
  //   · 敌军只挡同一层（和单格完全一致），桥仍然可以从下面过；
  //   · 自己的四格要豁免——否则它当前踩着的两格会把自己挡住，一步都动不了；
  //   · 步耗按**锚点落的那一格**算。四格取最大或取和都会让"横向挪一格"
  //     在岸边莫名其妙翻倍，而玩家看的是锚点那个格子，口径跟肉眼一致最要紧。
  const n = footprintOf(s, unit);
  const budget = movePower(s, unit);
  if (!Number.isFinite(budget) || budget <= 0) return new Map();
  const def = utype(s, unit.type);
  const hooks = hooksOfUnit(s, unit);
  // 掠空：可以掠过水面，森林和丘陵也按 1 步算。
  // 这条不是"更强的穿林"——穿林的收益是省一步，掠空的收益是**河防对它不成立**。
  // 「飞行」（fly-over）是掠空的加强版：同样掠水，另外还能和地面单位同格。
  // 注意 id 和名字是反的（2026-11-08 对调过名字）：fly = 掠空，fly-over = 飞行。
  const flyer = crossesWater(def);
  const layer = unitLayer(s, unit);
  const air = layer === 'air';
  // 穿行：可以穿过敌军，只是不能停在上面
  const phasing = hasFlag(def, 'passThrough');
  // 水面地形代价是 99（对陆军而言就是"走不了"），所以水军必须单独给价格：
  // 不然船一步都动不了 —— 这一条曾经真的漏过，测试也没抓住（可达格为空，
  // "所有可达格都是水"这种全称命题反而是成立的）。
  const waterUnit = isNaval(def);

  /** 锚点落在 (ax,ay) 时它占的那 n×n 格（n=1 时就是它自己） */
  const cellsAt = (ax: number, ay: number): Array<{ x: number; y: number }> => {
    if (n === 1) return [{ x: ax, y: ay }];
    const out: Array<{ x: number; y: number }> = [];
    for (let dy = 0; dy < n; dy++) for (let dx = 0; dx < n; dx++) out.push({ x: ax + dx, y: ay + dy });
    return out;
  };

  /*
   * 走进 (nx,ny) 这一步的基础步耗（2026-12-20 用户定，放宽到任意 n×n）：
   *   · 1×1 不变：只看落脚那一格（stepCostInto 原样）；
   *   · n×n（n>1）：这一步**进入**的 n² 格各自地形步耗的**平均值，四舍五入**（2026-12-20 作者改）。
   *     "进入的格子" = 新的 n×n 覆盖格（同层地形），不再只看锚点。
   *     水军 / 飞行 / 空中 / 穿墙这类本来就每格 1 步的，平均后还是 1；
   *     地面单位经过丘陵、爬坡时按覆盖格平均。
   *     陆地步耗用 stepCostBetween（没有来处的静态价），避免"锚点那一格"的坡被算 n² 遍。
   *     moveCost / moveCostMul 钩子仍作用在平均后的这一步上（调用方照旧）。
   */
  const stepBaseCost = (curIdx: number, nx: number, ny: number): { cost: number; terrain: Terrain } => {
    const anchorTile = tileAtOn(s0, board, nx, ny) ?? s0.tiles[0]!;
    const anchorTerrain = waterUnit ? anchorTile.terrain : surfaceTerrain(anchorTile);
    if (n === 1) {
      return { cost: stepCostInto(s, unit, curIdx, idxOn(s0, board, nx, ny), { waterUnit, flyer: flyer || air }), terrain: anchorTerrain };
    }
    if (waterUnit || flyer || air) return { cost: 1, terrain: anchorTerrain };
    // 两栖单位（2026-12-20）：水/深水/浅水按水军价 1 步算，不按陆军的 99 平均进来
    const amphibious = hasFlag(def, 'amphibious');
    let sum = 0;
    let count = 0;
    for (const c of cellsAt(nx, ny)) {
      const ft = tileAtOn(s0, board, c.x, c.y);
      const terrain = waterUnit ? ft?.terrain ?? anchorTerrain : surfaceTerrain(ft ?? anchorTile);
      if (amphibious && (terrain === 'water' || terrain === 'deep' || terrain === 'shallow')) {
        sum += 1;
      } else {
        sum += stepCostBetween(s, null, terrain);
      }
      count += 1;
    }
    if (count === 0) return { cost: 99, terrain: anchorTerrain };
    // 四舍五入（2026-12-20 作者改：向上取整太苛刻——1 格森林 + 8 格平原本来 1.11 步，向上取整要 2 步）
    return { cost: Math.round(sum / count), terrain: anchorTerrain };
  };

  /**
   * 地形与城市：四格全部合规才算过。
   *
   * 两条豁免，粗细不同，别再混成一条：
   *   · **空中层（`layer: 'air'`）没有地形这回事**——河、深水、高山、火山
   *     一律从上面过，唯一还挡得住它的是**敌方城市**（那是防空，不是地形）。
   *   · **掠水（`flight` 但不是空中层）**只放行水面与深水：一只鹰能贴水飞，
   *     但它仍然爬不过高山。
   *
   * 以前这里只写了水面和深水，于是飞机飞得进外海、飞不过山；更早的版本
   * 连深水都没写，表现是"能停在深水，却飞不进去"。这类"两处口径不一致"
   * 的 bug 每次都长得一样：能站的地方进不去，或进得去的地方站不住。
   */
  const terrainOk = (ax: number, ay: number): boolean => {
    for (const c of cellsAt(ax, ay)) {
      if (!blockedFor(s, c.x, c.y, unit)) continue;
      const ft = tileAtOn(s0, board, c.x, c.y);
      if (!ft) return false;
      if (air) {
        // 敌方（未成废墟的）城市仍然拦：那一段是防空火力，不是地形
        const city = ft.cityId ? cityById(s, ft.cityId) : null;
        // 同队豁免（和地面单位走同一个判据，否则友军的城会拦住空军）
        if (!city || !isActiveCity(city) || sameTeam(s, city.owner, unit.owner)) continue;
        return false;
      }
      // 敌方城市：被 `blockedFor` 挡住。**碾压**（2027-01-02）——城耐久不到我最大血量
      // 一半时，同样当空气：可以穿过、也可以停在城格上（落定时把它碾成废墟）。
      {
        const city = ft.cityId ? cityById(s, ft.cityId) : null;
        if (city && canCrushCity(s, unit, city)) continue;
      }
      // 掠水（不是空中层）曾经在这里单独放行水面——那条豁免现在在
      // `blockedFor` 里（它按兵种判地形），所以这里只剩"被挡住就是挡住"。
      return false;
    }
    return true;
  };

  const grid = boardOf(s0, board);
  const occupied = indexOccupants(s, board, grid);

  /** 敌军挡路：任一格被同层的非桥敌军占着就不能进（除非会穿行，或者碾压得掉） */
  const enemyBlocks = (ax: number, ay: number): boolean => {
    if (phasing) return false;
    for (const c of cellsAt(ax, ay)) {
      const hit = occupied.get(c.y * grid.w + c.x)?.some((u) => {
        /* 废墟（现实稳定锚的废墟，`custom['containment:ruined']`）：不挡路 —— 走上去就是重建 */
        if (u.custom?.['containment:ruined'] === true) return false;
        // 同队不挡路：能穿过去，但停不下来（见 blockedAnchor）
        if (sameTeam(s, u.owner, unit.owner)) return false;
        if (unitLayer(s, u) !== layer) return false;
        if (bridgeSupportedBy(tileAtOn(s0, board, c.x, c.y), u)) return false;
        // 碾压：半血以下的敌军当空气（能穿、也能停在它那一格——见 blockedAnchor）
        return !canCrush(s, unit, u);
      });
      if (hit) return true;
    }
    return false;
  };

  const best = new Map<number, number>();
  const start = idxOn(s0, board, unit.x, unit.y);
  best.set(start, 0);

  const queue: Array<{ i: number; cost: number }> = [{ i: start, cost: 0 }];

  while (queue.length > 0) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    if (!cur) break;
    if (cur.cost > (best.get(cur.i) ?? Infinity)) continue;

    const { x, y } = xyOn(s0, board, cur.i);
    for (const [dx, dy] of DIRS) {
      /* 周期边界（无限空间，infoDepth 93「无限回廊」）：越界的邻格从对面回来。
       * 核心只在 `board.wrap === true` 的图上这样绕（别的图不绕）。 */
      const wrap = (grid as { wrap?: boolean }).wrap === true;
      const nx = wrap ? wrapCoord(x + dx, grid.w) : x + dx;
      const ny = wrap ? wrapCoord(y + dy, grid.h) : y + dy;
      if (!inBoundsOn(s0, board, nx, ny)) continue;
      // 地形与城市：四格全过（n=1 时就是原来那一格）。
      // 飞行只放行"水面"这一种阻挡：敌方城市、高山、越界照旧拦住。
      // 放行的代价是不能停在水上（见下面的终点过滤），所以它只是过河，不是潜水。
      if (!terrainOk(nx, ny)) continue;

      const tile = tileAtOn(s0, board, nx, ny);
      if (!tile) continue;

      // 敌军挡路：既不能进，也不能穿（除非你会穿行）。
      // **只有同一层会挡**：地面的兵挡地面，天上的挡天上。
      // 不同层可以共格，所以它们彼此既不挡路、也不占位——
      // 这正是「飞行」那半句"可以和地面单位重叠"的全部实现。
      // 桥仍然是双向的：谁都能从桥上过。
      if (enemyBlocks(nx, ny)) continue;

      // 单格步耗。三道：先看这一格的基础价（水军/飞行固定 1，地面单位还要
      // 加上"爬坡附加"——往高处走更贵，见 stepCostInto），
      // 再让"改价"类能力覆盖它（穿林：森林丘陵按 1），最后让"倍率"类能力乘上去
      // （重甲难行 ×2）。三步走而不是一步算出来，是因为穿林和重甲难行都挂在
      // 同一格上时，先减半再翻倍才是玩家预期的那个数。
      //
      // 多格单位（n×n）：基础步耗取**新进入的 n² 格**地形价的平均、向上取整
      // （见上面 stepBaseCost）；1×1 仍是原来那一格。界面上高亮的还是锚点格。
      // 空中层一律 1 步：它连高山都过得去（见 terrainOk），没理由在那上面
      // 按地形的 99 点收费。写成 `flyer || air` 而不是只写 flyer，是因为
      // 这两件事本来就该分家：一只鹰能掠水但爬不了山，飞机两样都能。
      const baseStep = stepBaseCost(cur.i, nx, ny);
      let stepCost = baseStep.cost;
      const moveCtx = { state: s, unit, def, terrain: baseStep.terrain, cost: stepCost };
      for (const h of hooks) {
        if (!h.moveCost) continue;
        const over = h.moveCost(moveCtx);
        if (over !== undefined) {
          moveCtx.cost = over;
          stepCost = over;
        }
      }
      for (const h of hooks) {
        if (h.moveCostMul) stepCost = Math.round(h.moveCostMul(moveCtx) * stepCost);
      }
      const nextCost = cur.cost + stepCost;
      if (nextCost > budget) continue;

      const ni = idxOn(s0, board, nx, ny);
      if (nextCost < (best.get(ni) ?? Infinity)) {
        best.set(ni, nextCost);
        previous?.set(ni, cur.i);
        queue.push({ i: ni, cost: nextCost });
      }
    }
  }

  // 己方单位所在的格子不能作为终点。
  //
  // 建筑是例外，分两种：
  //   · **能站的建筑**（塔、军营、磨坊、工厂、桥……）：站在自己的建筑上是可以的。
  //     一座塔占掉一格却永远空着，只会让布阵时莫名其妙地缺一个洞；
  //     桥更明显——修好了却只能穿过去、停不下来，守桥和换气都没法做。
  //   · **障碍**（墙、栅栏、拒马、铁丝网）：连友军也停不上去。
  //     它们的全部作用就是"这一格不存在"，能站就等于把它删了。
  //
  // 敌方的建筑（非桥）一律不能站：那一格还被它占着，得先打掉。
  //
  // 多格单位逐格看：**只要有一格停不下，整个锚点就不算落点**。
  const blockedAnchor = (x: number, y: number): boolean =>
    cellsAt(x, y).some(({ x: cx, y: cy }) => {
      const here = occupied.get(cy * grid.w + cx);
      if (!here) return false;
      return here.some((u) => {
        if (u.id === unit.id) return false;
        /* 废墟（现实稳定锚的废墟）可以站上去：走进去就是重建（仿城市废墟「进出废墟照常走子」） */
        if (u.custom?.['containment:ruined'] === true) return false;
        // 不同层不占位：脚底下站着敌人，头上那格照样能停
        if (unitLayer(s, u) !== layer) return false;
        // 碾压：碾得掉的敌军可以停（停在它那一格，落定时把它碾死）
        if (canCrush(s, unit, u)) return false;
        const d = utype(s, u.type);
        if (d.category !== 'building') return true;
        if (isBridgeDef(d)) return !bridgeSupportedBy(tileAtOn(s0, board, cx, cy), u);
        if (hasFlag(d, 'obstacle')) return true; // 墙：自己人也过不去
        return !sameTeam(s, u.owner, unit.owner); // 自家/友军设施能站，敌方的先打掉
      });
    });

  for (const i of Array.from(best.keys())) {
    const { x, y } = xyOn(s0, board, i);
    if (blockedAnchor(x, y)) best.delete(i);
  }
  // 飞行单位可以停在水面上（见 canStandAt 的同一条说明）。
  // 这里以前有一句"落点必须在岸上"，删掉之后飞行才真正是"水里也能歇脚"，
  // 而不是"过河时不许回头"。
  best.delete(start);

  return best;
}

/**
 * 威胁范围：这个单位这一回合还能打到哪些格。
 *
 * 分两种情况，差别很大：
 *   · 还没动过 → 可达格 + 每个落点的射程，也就是"我能压住哪一片"
 *   · 已经走过了 → 只剩原地开火的那一圈，别再画一大片骗人
 *
 * 建筑（移动力 0）永远按第二种算。
 */
export function threatTiles(
  state: GameState,
  unit: Unit,
  movement?: ReadonlyMap<number, number>,
): Set<number> {
  /*
   * 纯几何，按**这个单位所在的那张图**算。
   *
   * 返回的是"这张图的格号"：地球的 45 和月球的 45 不是一个位置，
   * 所以调用方画在哪张图上，就得拿哪张图的格号。以前它默认读 `s.tiles`，
   * 月面上的单位会算出一圈"地球上能打到哪"——月面战斗接上之后这就是错的。
   */
  const s = boardStateOf(state, unit);
  const board = boardIdOf(unit);
  const out = new Set<number>();
  const targets = [...new Map(boardOf(s, board).tiles.map(t => [surfaceTerrain(t),t])).values()];
  // 多格单位：距离要量到**整个矩形**，不能量锚点。
  // 量锚点的话，2×2 的船右边和下边会少画一排——玩家看到"打不到"，
  // 实际能打，这种错比不画还糟。
  const n = footprintOf(s, unit);
  /* 周期边界（无限空间）：威胁圈也按「绕圈后的距离」算（和射程判定同一口径）。 */
  const gridOfBoard = boardOf(s, board);
  const wrapThreat = (gridOfBoard as { wrap?: boolean }).wrap === true;
  const gapTo = (cx: number, cy: number, x: number, y: number) => {
    const gx = Math.max(0, Math.max(cx - x, x - (cx + n - 1)));
    const gy = Math.max(0, Math.max(cy - y, y - (cy + n - 1)));
    if (wrapThreat) return wrapDelta(gx, gridOfBoard.w) + wrapDelta(gy, gridOfBoard.h);
    return gx + gy;
  };

  const addAround = (cx: number, cy: number) => {
    const projected = { ...unit, x: cx, y: cy, moved: unit.moved || cx !== unit.x || cy !== unit.y };
    const ranges = new Map(targets.map(t => [surfaceTerrain(t),effectiveRangeAgainst(s,projected,t)]));
    const range = Math.max(...ranges.values());
    const pad = range + n - 1;
    for (let dy = -pad; dy <= pad; dy++) {
      for (let dx = -pad; dx <= pad; dx++) {
        const x = wrapThreat ? wrapMod(cx + dx, gridOfBoard.w) : cx + dx;
        const y = wrapThreat ? wrapMod(cy + dy, gridOfBoard.h) : cy + dy;
        if (!inBoundsOn(state, board, x, y)) continue;
        const gap = gapTo(cx, cy, x, y);
        if (gap === 0) continue; // 自己身体那几格不算威胁
        if (gap <= ranges.get(surfaceTerrain(tileAtOn(state, board, x, y)!))!) out.add(idxOn(state, board, x, y));
      }
    }
  };

  // 走过了、或者根本不能动：只剩身前这一圈
  // 叠放时原地也有攻击目标。只标出已看见的敌人，避免用威胁格探潜。
  const markStackedTargets = () => {
    for (const cell of tilesOfUnit(s, unit)) {
      if (unitsAtOn(s, board, cell.x, cell.y).some(v =>
        !sameTeam(s, unit.owner, v.owner) && canStrike(s, unit, v) && unitInSightOf(s, unit.owner, v))) {
        out.add(idxOn(state, board, cell.x, cell.y));
      }
    }
  };
  if (unit.moved || movePower(s, unit) === 0) {
    addAround(unit.x, unit.y);
    markStackedTargets();
    return out;
  }

  const reach = movement ?? reachableTiles(s, unit);
  addAround(unit.x, unit.y);
  for (const i of reach.keys()) {
    const { x, y } = xyOn(state, board, i);
    addAround(x, y);
  }

  // 能走到的格子不用再叠一层红
  for (const i of reach.keys()) out.delete(i);
  out.delete(idxOn(state, board, unit.x, unit.y));
  markStackedTargets();

  return out;
}

/**
 * 选敌纪律只约束直接出手。武器的层级限制还要约束波及伤害。
 * 按目标当前所在层判断，包含同格叠放、临时升空和装甲悬浮。
 */
function attackRestriction(s: GameState, attacker: Unit, target: Unit, kind: 'direct' | 'damage'): string | null {
  for (const h of hooksOfUnit(s, attacker)) {
    const blocked = h.blockedTargetLayers?.[unitLayer(s, target)];
    if (blocked) return blocked;
    if (kind === 'direct') {
      const why = h.canAttackTarget?.({ state: s, unit: attacker, target });
      if (why) return why;
    }
  }
  return null;
}

/** 主动攻击、反击和威胁判断共用同一组目标限制；`ignoreAttackHooks` 只看几何（幸运儿用它数目标）。 */
export function canStrike(s: GameState, attacker: Unit, target: Unit, opts?: { ignoreAttackHooks?: boolean }): boolean {
  if (!opts?.ignoreAttackHooks && attackBlockedByHooks(s, attacker, target)) return false;
  return inStrikeRange(s, attacker, target);
}

/**
 * 只判武器和射程，选敌限制由调用方统一处理。
 *
 * 桥曾经是个例外——"拆桥必须贴到桥头"（隔着河放箭打不塌）。那条规则是为了治
 * 一个真实的毛病：两边各架七八座、隔着河互相对射桥头，打满 200 回合谁也过不去。
 * 但一刀切也治出了新毛病：远程连"顺手拆一座没人守的桥"都做不到，
 * 而近战要贴到桥头才能动手，实际打起来又常常够不着。
 *
 * 现在的做法是**准许打、但打折**（见 computeDamage 的收尾）：射程够就能朝桥开火，
 * 只是一发只算一半；贴着桥头打才是满伤。于是"隔着河拆桥"变成一个又慢又费的
 * 消耗动作——想真的断掉这条路，还是得把部队压到桥边。
 */
/**
 * 「能不能打这个目标」的合并口径（2026-12-25 幸运儿统一）：
 * 问**双方**身上挂的 `canAttackTarget` 钩子——攻击者（纪律：留食 / 恐惧）与目标
 * （目标自带的「不能被选为目标」类规则：幸运儿）都算；`c.unit` 始终是**出手的那一个**，
 * `c.target` 是被瞄的。返回第一个非空理由；都不拦返回 null。
 *
 * 2026-12-29 合 main：main 把选敌纪律拆成 `attackRestriction(s, attacker, target, kind)`
 * （多了「武器打不到这一层」`blockedTargetLayers`，直接打和波及都管）；这里把本地的
 * 「双方都问」并进去：`kind === 'direct'` 时才问双方的 `canAttackTarget`。
 */
function attackBlockedByHooks(s: GameState, attacker: Unit, target: Unit): boolean {
  return attackBlockedReason(s, attacker, target) !== null;
}

/** 出手被拦的「第一个理由」（给玩家看）：先问 attackRestriction（含层级限制），再问目标一侧的钩子。 */
function attackBlockedReason(s: GameState, attacker: Unit, target: Unit): string | null {
  const why = attackRestriction(s, attacker, target, 'direct');
  if (why) return why;
  if (target.id === attacker.id) return null;
  for (const h of hooksOfUnit(s, target)) {
    const w = h.canAttackTarget?.({ state: s, unit: attacker, target, api: abilityApi });
    if (w) return w;
  }
  return null;
}

function inStrikeRange(s: GameState, attacker: Unit, target: Unit): boolean {
  /*
   * 不同图上的两个单位，哪怕坐标在纸上"挨着"，也是隔着一个天空的。
   *
   * 以前靠 `offWorld` 在 `doAttack` 门口一刀切（月面一律不许开火），
   * 现在月面能打了，这条判据就必须各自成立：**几何只看同一张图**。
   * 放在最前面，后面那些射程/地形计算才不会拿两张图的坐标互相比。
   */
  if (boardIdOf(attacker) !== boardIdOf(target)) return false;
  // 没武器的单位不能出手（桥、渡船、土墙、魔龙卵）。必须放在最前面：
  // 下面的 `range` 判定会把 `range: 0` 兜底成"打到隔壁"（effectiveRange 至少 1），
  // 所以不在这里拦，"0 射程"也能对邻格开火——见 isArmed 的注释。
  if (!isArmed(s, attacker)) return false;
  /*
   * 装甲素体：射程写在**武器**上，素体本身只有撞击（1 格）。
   *
   * 不在这一层按武器判的话，受影响的不是"能不能打"——doAttack 里另有一段
   * 按武器判的闸门，玩家手点没问题——而是**所有"谁够得着我"的推断**：
   * AI 的 `attackableTargets`、界面的可攻击高亮、威胁圈，全都只认 1 格，
   * 装了 7 格炮的砧在它们眼里还是一台贴脸单位。
   */
  if (utype(s, attacker.type).armorFrame) {
    const off = offlineModules(s, attacker);
    const layer = unitLayer(s, target);
    let reach = 0;
    for (const x of weaponsOf(attacker)) {
      if (off.has(x.id)) continue;
      const t = x.w.targets ?? 'both';
      if (t !== 'both' && t !== layer) continue;
      reach = Math.max(reach, x.w.range + armorRangeBonus(attacker));
    }
    // 一件能用的武器都没有 → 只剩撞击
    return strikeDistance(s, attacker, target) <= (reach > 0 ? reach : ramRangeOf(attacker));
  }
  // 射程要按"这一发从哪打到哪"算：站丘陵上俯射多一格，往高处仰攻少一格，
  // 站在林子里连平射都被树冠吃掉一格（见 rangeModAgainst）。
  const range = effectiveRangeAgainst(s, attacker, tileUnder(s, target), { x: target.x, y: target.y });
  // 地面打空中要多算一格（见 strikeDistance）；同格判定仍然看"真实相对位置"，
  // 否则"空中压着地面"这个免费的第一刀会被 +1 顺手吃掉
  /* 周期边界（无限空间）：distBetweenUnits / strikeDistance 已按 wrap 绕圈（query.ts） */
  const real = distBetweenUnits(s, attacker, target);
  const d = strikeDistance(s, attacker, target);
  if (d > range) return false;
  if (real === 0) return unitLayer(s, attacker) !== unitLayer(s, target);
  return true;
}

/** 纯几何攻击范围判定（含射程修正与高差；不查阵营/视野/出手次数，同格且已武装亦视作覆盖）。 */
export function inUnitAttackRange(s: GameState, attacker: Unit, target: Unit): boolean {
  if (attacker === target || attacker.hp <= 0 || target.hp <= 0) return false;
  if (boardIdOf(attacker) !== boardIdOf(target)) return false;
  if (inStrikeRange(s, attacker, target)) return true;
  return isArmed(s, attacker) && distBetweenUnits(s, attacker, target) === 0;
}

// 棋盘点射要有可见落点。AI 还会用假想位置查询只有 ID 的攻击，此时观察者尚未移动。
// 迷雾房间只传本席已确认的目标，客户端不必知道点亮该格的技能或私有状态。
type AimSight = 'cell' | ReadonlySet<string>;
type Targeting = AimSight | 'id';

/** 手动候选、轮巡、落位触发和自动转火共用。调用方先检查出手次数。 */
export function isAttackTarget(s: GameState, unit: Unit, target: Unit, by: Targeting = 'id'): boolean {
  return (
    target.hp > 0 &&
    target.id !== unit.id &&
    target.owner !== unit.owner &&
    !sameTeam(s, unit.owner, target.owner) &&
    canStrike(s, unit, target) &&
    (by === 'id' ? unitSeesTarget(s, unit, target) : canAimAtUnit(s, unit.owner, target, by))
  );
}

/**
 * 某一方在某张图上的**可攻击格**（2026-12-31 用户定，破晓之时「破晓的呼唤」用）：
 *   **视野并集 ∩ 射程并集**——「这一方此刻打得着、也看得见的地方」。
 *
 *   · 视野并集 = 这一方在这张图上的可见格（`visibleTilesOn`，含单位/城视野、点亮、侦察、
 *     额外视野——和「能不能看见这一格」同一把尺子）。
 *   · 射程并集 = 这一方**每个单位从它现在站的格**、按它的射程够得着的格：
 *     用和 `threatTiles` 同一套几何（多格单位量到整个矩形、按目标地形取
 *     `effectiveRangeAgainst` 的射程、周期边界绕圈、不含自己身体那几格）。
 *     **不算它这回合走得到的格**——用户说的是「射程并集」，不是「走位后的威胁圈」。
 *     射程走 `effectiveRangeAgainst`（和 `canStrike` 同一把尺子：高差俯仰、地形、
 *     扩展的 `modifyRangeAgainst` 都算；它的下限是 1，`range:0` 的建筑也有 1 格，
 *     和 `effectiveRange` 的既有口径一致）。
 *
 * 只看这一方自己的兵（`s.units` 里 `owner === p` 且活着、同图）。
 *
 * 返回的格号是**这张图**的 `y*w+x`（和 `threatTiles` / `idxOn` 同口径）。
 */
export function attackableCellsOf(s: GameState, p: PlayerId, board: BoardId): Set<number> {
  const cells = new Set<number>();
  for (const u of s.units) {
    if (u.hp <= 0 || u.owner !== p || boardIdOf(u) !== board) continue;
    addStrikeRangeAt(s, u, cells);
  }
  /* 射程并集 ∩ 视野并集：看不见的格不算 */
  const seen = visibleTilesOn(s, p, board);
  for (const i of [...cells]) {
    if (seen.has(i)) continue;
    const { x, y } = xyOn(s, board, i);
    if (!canSeeTile(s, p, x, y, board)) cells.delete(i);
  }
  return cells;
}

/**
 * 把「这个单位此刻从它站的格能打到哪些格」并进 `out`——和 `threatTiles` 的
 * `addAround(unit.x, unit.y)` 同一套几何（只算原地那一圈，不含走位；私有，不导出）。
 */
function addStrikeRangeAt(s: GameState, unit: Unit, out: Set<number>): void {
  const board = boardIdOf(unit);
  const g = boardOf(s, board);
  const n = footprintOf(s, unit);
  const ranges = new Map<Terrain, number>();
  for (const t of g.tiles) {
    const tr = surfaceTerrain(t);
    if (!ranges.has(tr)) ranges.set(tr, effectiveRangeAgainst(s, unit, t));
  }
  const wrap = (g as { wrap?: boolean }).wrap === true;
  const gapTo = (cx: number, cy: number, x: number, y: number) => {
    const gx = Math.max(0, Math.max(cx - x, x - (cx + n - 1)));
    const gy = Math.max(0, Math.max(cy - y, y - (cy + n - 1)));
    if (wrap) return wrapDelta(gx, g.w) + wrapDelta(gy, g.h);
    return gx + gy;
  };
  const range = Math.max(1, ...ranges.values());
  const pad = range + n - 1;
  for (let dy = -pad; dy <= pad; dy++) {
    for (let dx = -pad; dx <= pad; dx++) {
      const x = wrap ? wrapMod(unit.x + dx, g.w) : unit.x + dx;
      const y = wrap ? wrapMod(unit.y + dy, g.h) : unit.y + dy;
      if (!inBoundsOn(s, board, x, y)) continue;
      const gap = gapTo(unit.x, unit.y, x, y);
      if (gap === 0) continue; // 自己身体那几格不算
      const tile = tileAtOn(s, board, x, y)!;
      const r = ranges.get(surfaceTerrain(tile)) ?? 0;
      if (gap <= r) out.add(idxOn(s, board, x, y));
    }
  }
}

export function attackableTargets(s: GameState, unit: Unit, by: Targeting = 'id'): Unit[] {
  if (hasFlagOn(s, unit, 'reactionShot') ? buildingShots(s, unit) <= 0 : !canAttack(unit)) return [];
  return s.units.filter((u) => isAttackTarget(s, unit, u, by));
}

export function bridgeAttackAt(s: GameState, unit: Unit, x: number, y: number): Extract<CombatAction, { type: 'ATTACK' }> | null {
  const id = boardIdOf(unit);
  const bridge = bridgeAt(tileAtOn(s, id, x, y));
  if (bridge?.source !== 'built' || strikeReadiness(s, unit) || !canSeeTile(s, unit.owner, x, y, id)) return null;
  const action = { type: 'ATTACK', unitId: unit.id, targetId: bridge.id, x, y } as const;
  const target = bridgeCombatTarget(s, unit, action)?.target;
  if (!target) return null;
  if (!utype(s, unit.type).armorFrame) return canStrike(s, unit, target) ? action : null;
  const weapon = chooseSiegeWeapon(s, unit, strikeDistance(s, unit, target));
  if (!weapon || weapon.kind === 'reject') return null;
  if (weapon.kind === 'ram' && strikeDistance(s, unit, target) > weapon.w.range) return null;
  return weapon.kind === 'weapon' ? { ...action, weapon: weapon.moduleId } : action;
}

function chooseSiegeWeapon(s: GameState, attacker: Unit, distance: number, weaponId?: string) {
  if (!utype(s, attacker.type).armorFrame) return null;
  return resolveArmorWeapon(s, attacker, weaponId, s.turn,
    (w) => w.targets !== 'air' && distance <= w.range + armorRangeBonus(attacker));
}

function siegeRange(s: GameState, attacker: Unit, city: City, weapon: ReturnType<typeof chooseSiegeWeapon>): number {
  if (weapon?.kind === 'reject') return 0;
  if (weapon?.kind === 'ram') return weapon.w.range;
  if (weapon?.kind === 'weapon') return weapon.w.range + armorRangeBonus(attacker);
  return effectiveRangeAgainst(s, attacker, tileAtOn(s, boardIdOf(city), city.x, city.y), { x: city.x, y: city.y });
}

/** 射程内可用武器攻击的敌方城市。 */
export function siegeTargets(s: GameState, unit: Unit, sight: AimSight = 'cell'): City[] {
  if (unit.acted || !hasStrikeLeft(s, unit) || underConstruction(unit) || !isArmed(s, unit)) return [];
  return s.cities.filter((city) => {
    if (!isActiveCity(city)) return false;
    if (sameTeam(s, city.owner, unit.owner)) return false;
    if (boardIdOf(city) !== boardIdOf(unit)) return false;
    if (sight === 'cell' ? !cityInSightOf(s, unit.owner, city) : !sight.has(city.id)) return false;
    return siegeAim(s, unit, city).ok;
  });
}

/**
 * 对单位的伤害：攻击 − （护甲 + 地形加成），最低 0，然后过一遍扩展钩子。
 * 钩子必须是纯函数——这个函数也会在 UI 的伤害预览里被调用。
 */
export function computeDamage(
  s: GameState,
  attacker: Unit,
  target: BoardUnit,
  isCounter = false,
  /**
   * 装甲武器：这一发用的那件武器。
   *
   * 只在"装甲素体 + 指定了武器"时传进来；不传就是老路径，
   * `attackPowerNow` 照旧读兵种 atk —— 普通兵一行都不用改。
   */
  weapon?: WeaponProfile,
  /**
   * 这一下是溅射余波。默认 false，只有 `splashVictims` 会传 true。
   *
   * 为什么放在签名最后而不是塞进 weapon：判定它的是"怎么打出去的"，
   * 不是"用什么打的"——同一个武器当主目标打和当余波打，规则不一样。
   */
  splash = false,
  hitDistance?: number,
  neutralFacility = false,
): number {
  const owner = target.owner;
  if (owner === null) return 0;
  const isCity = isCityUnit(target);
  if (!isCity && attackRestriction(s, attacker, target, 'damage')) return 0;
  const city = isCity ? target : undefined;
  const defender = isCity ? cityHookView(target, owner) : target;
  const dt = city ? undefined : utype(s, defender.type);
  const at = utype(s, attacker.type);

  // 城墙使用自己的护甲。空中单位同样不吃地形掩护。
  // 地形掩护按**挨打的那个人所在的那张图**取：月球单位站在环形山里，
  // 该拿环形山的 +2 甲，而不是地球上同一坐标那块地的掩护。
  const tile = city ? null : tileUnder(s, defender);
  const terrainBonus = tile && unitLayer(s, defender) === 'ground' ? terrainDefOf(surfaceTerrain(tile)) : 0;
  const fixed = !!city || neutralFacility;
  const defenderAura = fixed ? { atk: 0, armor: 0, move: 0 } : auraBonusOf(s, defender);

  // 状态修正攻击力：放在最前面，后面那些乘算（射程折扣、属性倍率）才吃得到。
  // 装甲武器直接用它自己的伤害：素体 atk 只是撞击，不进这条线。
  const weaponMultiplier = city || dt?.category === 'building' ? weapon?.vsBuilding ?? 1 : 1;
  const atkNow = weapon ? weapon.damage * weaponMultiplier : attackPowerNow(s, attacker);

  // 3. 核心：真实护甲是动态读取城市的，而不是读全局表里的 0
  //    石化翻倍也在这里生效：ownArmorOf 是"自己的甲"的唯一取值口
  const actualArmor = city ? city.armor : ownArmorOf(s, defender);

  // 护甲百分比光环：面板（effectiveStats）里有这一段，这里也必须有——
  // 少一处就是"面板写着 12 甲、实际按 9 甲挨打"。
  const armorPctSrc = fixed ? null : allyArmorPctOf(s, defender);
  const armorBaseNow =
    actualArmor + defenderAura.armor + (armorPctSrc
      ? Math.max(1, Math.round((actualArmor + defenderAura.armor) * armorPctSrc.value))
      : 0);

  const ctx: HookCtx = {
    state: s,
    // 图：`self` 会被 runBound 逐个改绑，所以必须用 getter——
    // 写成固定字段的话，第二条能力拿到的是第一个主人的那张图。
    get board() {
      return boardIdOf(this.self);
    },
    self: defender,
    foe: attacker,
    side: 'defender',
    atk: atkNow,
    armor: armorBaseNow + terrainBonus,
    damage: atkNow,
    items: [],
    isCounter,
    terrainBonus,
    ignoreCover: false,
    distance: hitDistance ?? (city ? distBetweenUnits(s, attacker, city) : strikeDistance(s, attacker, defender)),
    api: abilityApi,
  };

  // 护甲阶段的钩子：攻方和守方的都进同一张表，
  // 按 stage 排；每条跑的时候 ctx.self 临时指向它自己的主人。
  const armorHooks = [
    ...bindHooks<HookCtx>(at, attacker, defender, 'attacker', 'armorPhase', abilitiesOf(s, attacker), !!city),
    ...bindHooks<HookCtx>(dt, defender, attacker, 'defender', 'armorPhase', abilitiesOf(s, defender)),
  ];

  // 地形掩护之前，穿隙
  runBound(armorHooks, ctx, { to: ARMOR_STAGE.postIgnoreCover });

  // 驻军：站在自家可驻军建筑上，多一层掩护（和地形加成同一种东西）
  if (!fixed) ctx.armor += garrisonBonus(s, defender);

  // 林地之主之前
  runBound(armorHooks, ctx, { from: ARMOR_STAGE.postIgnoreCover, to: ARMOR_STAGE.postWoodland });

  // 林地之主，直到小型扩展之前
  runBound(armorHooks, ctx, { from: ARMOR_STAGE.postWoodland, to: ARMOR_STAGE.expanded });

  // 状态修正护甲（按 StatusDef.order，和面板同一个顺序）
  // 跳过 ward-pill：百分比要等扩展钩子之后（见下面第二段）
  for (const [key, val] of orderedStatuses(defender.status)) {
      if (isImmuneToStatus(s, defender, key)) continue;
      if (key === 'ward-pill') continue;
      const def = STATUS_REGISTRY[key];
      if (def?.modifyArmor) ctx.armor = def.modifyArmor(s, defender, val, ctx.armor);
    }
  // 咒域光环
  if (!fixed) ctx.armor -= curseAuraPenalty(s, defender);

  // 小型扩展
  for (const e of activeExpansions(s)) {
    if (e.hooks.modifyArmor) {
      ctx.armor = e.hooks.modifyArmor({
        state: s,
        attacker,
        defender,
        armor: ctx.armor,
        isCounter,
        armorOf: (x) => (x.id === defender.id ? ctx.armor : effectiveStats(s, x).armor),
        visionOf: (x) => visionOf(s, x),
      });
    }
  }

  // 百分比护甲（护体丹）：和 effectiveStats 一样，必须等扩展钩子跑完再乘。
  // 结算这条还得赶在**破甲之前**——破甲削的是"这个人本来有多少甲"，
  // 药力加成也是那部分甲的一部分。
  if (!city) {
    for (const [key, val] of orderedStatuses(defender.status)) {
      if (isImmuneToStatus(s, defender, key)) continue;
      if (key !== 'ward-pill') continue;
      const sdef = STATUS_REGISTRY[key];
      if (sdef?.modifyArmor) ctx.armor = sdef.modifyArmor(s, defender, val, ctx.armor);
    }
  }

  // 地图环境：护甲整除数（和 effectiveStats 同一个位置：所有加成之后、破甲之前）
  if (!city) {
    const hz = hazardFromAttrs(s, defender);
    if (hz) ctx.armor = hazardArmorOf(ctx.armor, hz);
  }

  // 小型扩展到破甲之前
  runBound(armorHooks, ctx, { from: ARMOR_STAGE.expanded, to: ARMOR_STAGE.pierce });

  // 武器自带的破甲：和「破甲」能力同一个阶段、同一个算法（向下取整减半）。
  // 写成扩展钩子不行——钩子不知道自己这一发用的是哪件武器。
  if (weapon?.pierce) ctx.armor = Math.floor(ctx.armor / 2);

  // 破甲
  runBound(armorHooks, ctx, { from: ARMOR_STAGE.pierce, to: ARMOR_STAGE.postPierce });
  
  // 破甲之后
  runBound(armorHooks, ctx, { from: ARMOR_STAGE.postPierce });

  // ── 攻击不能减小伤害──
  // 在扣甲之后、所有伤害修正之前：这一刀如果有攻方能力要求「不许减」，
  // 护甲那一步就整段跳过（伤害保持扣甲前的值 = 原值），后面的减伤类修正
  // 压下来也一律抬回原值。
  const forbidReduce = damageReduceGateInner(s, attacker, defender, 'armor', 0, ctx.damage, ctx.damage);
  /* 只对「近战」（攻击距离 ≤ 1，含同格）生效：法棍原文「对相邻格子的攻击」 */
  const meleeHit = (hitDistance ?? (city ? distBetweenUnits(s, attacker, city) : strikeDistance(s, attacker, defender))) <= 1;
  /*
   * 按深度逐条裁决：攻方「不许减」这条也有深度（法棍 101）——
   * 守方那条 `modifyDamage` 减伤（孽蜥「xx单位抗性」）有自己的深度；**抗性深度 ≥ 攻方深度时
   * 抗性照常生效**（法棍压不过它）。只有抗性更浅时才被无效化（并通知守方：翻倍）。
   */
  const attackerForbidDepth = forbidReduceDepthOf(s, attacker);
  const defenderResistDepth = !city ? defenderResistDepthOf(s, attacker, defender) : 0;
  const forbidReduceNow = forbidReduce && meleeHit && !(defenderResistDepth > 0 && defenderResistDepth >= attackerForbidDepth);
  /* 这条减伤被无效化了（守方抗性深度比攻方浅）→ 通知守方扩展（孽蜥：深度翻倍） */
  if (forbidReduce && meleeHit && defenderResistDepth > 0 && !(defenderResistDepth >= attackerForbidDepth)) {
    for (const e of activeExpansions(s)) {
      e.hooks.damageReduceDenied?.({ state: s, attacker, defender: defender as Unit });
    }
  }

  // ── 伤害计算 ──
  const damageHooks = [
    ...bindHooks<HookCtx>(at, attacker, defender, 'attacker', 'damage', abilitiesOf(s, attacker), !!city),
    ...bindHooks<HookCtx>(dt, defender, attacker, 'defender', 'damage', abilitiesOf(s, defender)),
  ];

  // ── 物理加成阶段 ──
  // 冲锋、群势、追猎
  runBound(damageHooks, ctx, { to: DAMAGE_STAGE.rangeMul });
  /* 攻击不能减小伤害：这里只记「加成阶段之前伤害最高到多少」，
   * 真正的抬回在扣甲那一步（damageFloor）做，避免中间阶段被别的逻辑影响。 */
  const damageBeforeMods = ctx.damage;

  // 威吓
  ctx.damage -= fearPenalty(s, attacker);
  // 虚咒：按比例削这一刀的底子，和面板 effectiveStats 同一处口径
  const hexPct = hexWeakPct(s, attacker);
  if (hexPct > 0) ctx.damage = Math.round(ctx.damage * (1 - hexPct));

  // 长短皆可：隔着一格以上打，只有六成伤害。近身才是本职。
  //
  // 矮人王的「投斧」不走能力，而是走 heroBuff：技能期间射程拉到 3、同样只给六成。
  // 两者共用同一个折扣，是因为它们说的是同一件事——"这一下是扔出去的"。
  runBound(damageHooks, ctx, { from: DAMAGE_STAGE.rangeMul, to: DAMAGE_STAGE.rangeFlat });
  /*
   * 2026-12-04 第 7 步：`heroBuff.rangeMul` 搬进了状态。
   *
   * 走通用钩子 `StatusDef.modifyDamage`，**核心不认是哪门技能**——
   * 它只问"身上有没有状态要改这一下伤害"。"隔 2 格以上才打折"
   * 这个判断由状态自己写在钩子里（投斧的语义，不是核心的）。
   */
  for (const [key, val] of orderedStatuses(attacker.status)) {
    if (isImmuneToStatus(s, attacker, key)) continue;
    const sdef = STATUS_REGISTRY[key];
    if (sdef?.modifyDamage) {
      ctx.damage = sdef.modifyDamage(s, attacker, val, ctx.damage, ctx.distance);
    }
  }

  // 游骑（半人马）
  runBound(damageHooks, ctx, { from: DAMAGE_STAGE.rangeFlat, to: DAMAGE_STAGE.postRange });

  /*
   * 防空 / 对空（挂 `postRange`，"先翻倍再减护甲"）。
   * 上界写 `damageTakenMul`：800 那段是"最终减伤"，必须排在下面所有伤害之后。
   */
  runBound(damageHooks, ctx, { from: DAMAGE_STAGE.postRange, to: DAMAGE_STAGE.damageTakenMul });

  if (!city) {
    let dmg = ctx.damage;
    for (const e of activeExpansions(s)) {
      if (e.hooks.modifyDamage) {
        dmg = e.hooks.modifyDamage({ state: s, attacker, defender, damage: dmg, armor: ctx.armor, splash, isCounter });
      }
    }
    ctx.damage = dmg;
  }

  // ── 城市：攻城加成（破城×1.5 / 扩展 modifySiegeDamage）──
  if (city) {
    const sctx: SiegeDamageCtx = {
      state: s,
      self: attacker,
      city: city,
      damage: ctx.damage,
      api: abilityApi,
    };
    runStaged(stagedOfUnit<SiegeDamageCtx>(s, attacker, 'siegeDamage'), sctx);
    ctx.damage = sctx.damage;
    for (const e of activeExpansions(s)) {
      if (e.hooks.modifySiegeDamage) {
        ctx.damage = e.hooks.modifySiegeDamage({
          state: s, attacker, city: city, damage: ctx.damage,
        });
      }
    }
  }

  // 物理伤害减去护甲，并保底为 0
  const damageFloor = Math.max(0, ctx.damage - ctx.armor);
  ctx.damage = forbidReduceNow ? Math.max(0, damageBeforeMods) : damageFloor;

  /*
   * ── 最终减伤（800）：金刚不坏这类。──
   *
   * 语义：**只管物理那一段**。魔法和真元都不吃。
   *
   *   物理扣甲 → 减伤(800) → 真伤层（魔法 / 真元）→ 反击·过桥折减
   *
   * ── 历史（重要，别再改回去）────────────────────────────────
   *
   * 2026-12-05 之前魔法算在减伤**之前**，所以金刚不坏被迫"连魔法一起减"，
   * `body-ward.ts` 里也照着写了"只减物理 + 魔法"。那只是**引擎位置逼出来的妥协**，
   * 不是设计意图——"硬抗刀枪"挡不住法术，更挡不住真元。
   *
   * 魔法整段搬进奇想包、排到减伤之后结算，这个妥协就撤销了（用户 2026-12-05 定）。
   * 现在法师打体修照常疼，炼气士/剑修的真元更是照吃不误。
   */
  runBound(damageHooks, ctx, { from: DAMAGE_STAGE.damageTakenMul, to: DAMAGE_STAGE.trueDamage });
  /* 最终减伤（金刚不坏这类）压下来的伤害也抬回原值（法棍「不许减」） */
  if (forbidReduceNow && ctx.damage < damageFloor) ctx.damage = damageFloor;

  /*
   * ── 真实伤害层：**只有一个**。──
   *
   * 语义是「**无视防御的那一段**」。两种东西长在同一层：
   *
   *   ① 能力钩子（`DAMAGE_STAGE.trueDamage`）：真元这种"兵种自带一条能力"的；
   *   ② 扩展钩子（`ExpansionHooks.extraTrueDamage`）：魔法这类"**不该**在
   *      `abilities` 里多一条"的——否则规则书里数值印一列、能力又印一条，
   *      自定义兵种时还多看到一个能力。
   *
   * **两者写在同一个位置**，对外只有"真伤层"一个概念。谁先谁后无所谓：
   * 都是往同一段伤害里加的加法。
   *
   * ⚠️ **别再拆成两个位置。** 2026-12-05 之前就是拆开的（能力在 1000、
   * 扩展在 1000 之后另起一段），"魔法到底算不算真伤"只能靠人记，
   * 结果 2-3 连续改错两次（先是被金刚不坏减了、后是躲过了减伤）。
   *
   * 攻城也要跑：城墙没有魔抗，魔法段本该原样打上去。
   * （一开始写了 `if (!city)`，结果是「法师攻城等于没带兵」。）
   */
  {
    // ① 能力：真元这类
    runBound(damageHooks, ctx, { from: DAMAGE_STAGE.trueDamage });

    // ② 扩展：魔法这类
    for (const e of activeExpansions(s)) {
      if (!e.hooks.extraTrueDamage) continue;
      ctx.damage = e.hooks.extraTrueDamage({
        state: s,
        attacker,
        defender,
        damage: ctx.damage,
        isCounter,
        distance: ctx.distance,
        splash,
        utype,
        hasAbility: hasAbilityOn,
        ammoOf: (st, un) => ammoOf(utype(st, un.type)),
        /*
         * 通用光环查询：扩展自己说要问哪个键，核心只负责"查表取最强的一条"。
         * 核心不认识那个键的含义——见 `TrueDamageAddCtx.allyAuraPct` 的说明。
         */
        allyAuraPct: (key) => {
          const v = allyAuraOf(s, attacker, key);
          return typeof v === 'number' ? v : 0;
        },
      });
    }
  }

  if (!city && isCounter) {
    ctx.damage = Math.max(0, Math.round(ctx.damage * CONFIG.counterAttackRatio));
  }

  if (isBridgeDef(dt) && ctx.distance > 1) {
    ctx.damage = Math.round(ctx.damage * CONFIG.bridgeRangedDamageRatio);
  }

  return Math.max(0, Math.round(ctx.damage));
}

/** 给仍接收 Unit 的能力钩子提供城市的完整棋盘身份。 */
function cityHookView(city: City, owner: PlayerId): Unit {
  return { ...city, owner, type: '__city__', moved: false, acted: false, kills: 0 };
}

function strikeDamage(s: GameState, attacker: Unit, target: BoardUnit, weapon?: WeaponProfile, hitDistance?: number, splash = false, neutralFacility = false): number {
  const damage = computeDamage(s, attacker, target, false, weapon, splash, hitDistance, neutralFacility);
  return weapon && utype(s, attacker.type).armorFrame && attacker.moved && !hasGyro(attacker)
    ? Math.round(damage * 0.7)
    : damage;
}

/** 给评分和预览使用的城墙伤害。 */
export function damageToCity(attacker: Unit, city: City, s: GameState): number {
  const distance = distBetweenUnits(s, attacker, city);
  const weapon = chooseSiegeWeapon(s, attacker, distance);
  return strikeDamage(s, attacker, city, weapon && weapon.kind !== 'reject' ? weapon.w : undefined, distance);
}

/** 预估伤害，给 UI 的攻击预览用，不改变状态 */
export function previewAttack(
  s: GameState,
  attacker: Unit,
  defender: Unit,
): {
  toDefender: number;
  toAttacker: number;
  counter: boolean;
  hits: number;
  toSplash: number;
} {
  const toDefender = computeDamage(s, attacker, defender);
  if (!toDefender && attackRestriction(s, attacker, defender, 'damage')) {
    return { toDefender: 0, toAttacker: 0, counter: false, hits: 0, toSplash: 0 };
  }

  const survives = defender.hp - toDefender > 0;
  // 这次打完还吃不吃得到反击：看防守方剩余的反击次数
  const countersLeft = defender.countersLeft ?? Math.max(0, attacksPerTurn(s, defender));
  // 修改反击判定条件（要和真正结算那处逐条对齐，否则预览会画出一次不存在的反击）
  const counter =
    survives &&
    !hasFlagOn(s, attacker, 'noCounter') &&
    countersLeft > 0 &&
    unitInSightOf(s, defender.owner, attacker) &&
    canStrike(s, defender, attacker);

  const toAttacker = counter ? computeDamage(s, defender, attacker, true) : 0;

  let toSplash = 0;
  for (const v of splashVictims(
    s, attacker,
    { x: defender.x, y: defender.y, n: footprintOf(s, defender) },
    { excludeIds: [defender.id] },
  )) toSplash += v.dmg;

  return { toDefender, toAttacker, counter, hits: 1, toSplash };
}

/**
 * 这个单位现在的溅射半径。
 *
 * 兵种表给基数，扩展的 `modifySplash` 在它上面改（修真按境界撑大）。
 * 结算、预览、侧栏、兵种卡都走这一个函数——四处各算一遍的话，
 * 界面上写着"1 格"而实际波及 2 格，玩家只会觉得规则在骗人。
 */
export function splashRadiusOf(s: GameState, u: Unit, override?: number): number {
  // 装甲武器：溅射写在武器上，由调用方把半径传进来（素体的 splash 是 0）
  let radius = override ?? utype(s, u.type).splash ?? 0;
  // 状态改溅射：和面板同一个顺序（状态 → 扩展）
  for (const [key, val] of orderedStatuses(u.status)) {
    if (isImmuneToStatus(s, u, key)) continue;
    const sdef = STATUS_REGISTRY[key];
    if (sdef?.modifySplash) radius = sdef.modifySplash(s, u, val, radius);
  }
  for (const e of activeExpansions(s)) {
    if (e.hooks.modifySplash) radius = e.hooks.modifySplash({ state: s, attacker: u, splash: radius });
  }
  return Math.max(0, radius);
}

/**
 * 这个单位的溅射比例。
 *
 * 单位自己带了 `custom.splashRatio` 就按它算，没带用全局默认（50%）。
 * 允许正数以外的值没有意义：0 和负数等于"没有溅射"，交给半径去表达，
 * 所以这里只在 0 < r 时才采信，免得一个手滑写成 0 的单位静默变成"没伤害"。
 */
export function splashRatioOf(u: Unit): number {
  const own = u.custom?.splashRatio;
  return typeof own === 'number' && own > 0 ? own : CONFIG.splashRatio;
}

/**
 * 这一下**实际覆盖到**的格索引：爆心 = 点中的那一格，按溅射半径铺开。
 *
 * 战况烈度的红格、出手闪烁、以及"谁挨溅射"必须用同一份格子表。
 * 以前伤害用的是"目标矩形到受害者矩形"的距离、烈度用的是"爆心到格"，
 * 2×2 的单位上两者会差一格——于是出现"红格明明盖住了他，血却一点没掉"。
 * 现在只有一个几何来源：红格盖到哪几格，就按这几格找人。
 *
 * 半径 0（没有溅射）时返回的就是爆心那一格：烈度要记"挨了一下"，
 * 但调用方得自己判"有没有溅射"，别把贴身砍的那一格当成溅射。
 */
function strikeCellsOf(
  s: GameState,
  attacker: Unit,
  rect: { x: number; y: number; n: number },
  hit?: { x?: number; y?: number },
  weapon?: WeaponProfile,
  onBoard?: BoardId,
  radiusOverride?: number,
): number[] {
  /*
   * `onBoard` 缺省 = 攻击者所在的那张图。
   *
   * 跨图打击（质量投射器：站在月球、打地球）必须显式指定，否则格号会按
   * 月球的宽度算，命中一片"地球上根本不存在的格"。默认值只是为了让
   * 同图开火那十几处调用点不用改。
   */
  const board = onBoard ?? boardIdOf(attacker);
  const center = pickHitCell(attacker, rect, hit);
  const radius = radiusOverride
    ?? splashRadiusOf(s, attacker, weapon?.splash ?? (weapon ? 0 : undefined));
  const line = utype(s, attacker.type).splashLine === true;
  // 覆盖格是"格号"的集合，而格号只在某一张图里成立：地球 20 宽的一个格号，
  // 在 9 宽的月球上指向完全不同的位置。所以按目标那张图的宽高算。
  return strikeCoverCells(boardOf(s, board), attacker, center, radius, line);
}

/**
 * 溅射范围内的敌人：主目标周围的敌人各吃一份打折的伤害。
 *
 * 只打敌人，不打自己人——"炮火误伤"听起来很真实，但在回合制里
 * 它只会变成"我不敢开炮"，而不是"我要算清楚再开炮"。
 *
 * 判据只有一条：**身体占到被覆盖的任意一格**就算中弹。和棋盘上那片红是
 * 同一份格子表（`strikeCellsOf`），所以玩家看见红格盖住了谁，谁就掉血；
 * 2×2 的单位只要有任意一角在范围内就吃一份，不会因为锚点在圈外被漏掉。
 *
 * `excludeIds` 是已经被结算过的人（普攻的主目标已经吃过全额，不能再吃一份）。
 * 城市也能当爆心：传城市的矩形即可，城里站着的守军距离 0，会一起挨炸。
 */
/**
 * 溅射**波及**之后的钩子：只问开火那一方的 `onSplash`，只传被波及的人。
 *
 * 主目标不经过这里——它吃全额伤害、走 `onHit`。两条钩子分开是有意的：
 * 现有三十多个溅射兵种的毒/火都只对主目标生效，把范围并到 onHit 会一次
 * 改掉它们的平衡；而"冻住一片"这种设计又确实需要"溅射也算命中"。
 */
function runSplashHooks(s: GameState, attacker: Unit, victim: Unit, damage: number): void {
  for (const h of hooksOfUnit(s, attacker)) {
    h.onSplash?.({ state: s, attacker, victim, damage, api: abilityApi });
  }
}

function splashVictims(
  s: GameState,
  attacker: Unit,
  rect: { x: number; y: number; n: number },
  opts: {
    hit?: { x?: number; y?: number };
    excludeIds?: readonly string[];
    weapon?: WeaponProfile;
    /** 在哪张图上铺。缺省 = 攻击者所在那张（同图开火的默认行为） */
    onBoard?: BoardId;
    /** 覆盖半径；缺省读兵种/武器。跨图的技能要自己给 */
    radius?: number;
    /** 是否把覆盖到的敌方城市也当溅射对象（默认是；传 false 关掉） */
    cities?: boolean;
  } = {},
): Array<{ unit: Unit; dmg: number }> {
  const radius = opts.radius ?? splashRadiusOf(s, attacker, opts.weapon?.splash ?? (opts.weapon ? 0 : undefined));
  if (radius <= 0) return [];

  const covered = new Set(strikeCellsOf(s, attacker, rect, opts.hit, opts.weapon, opts.onBoard, radius));
  if (covered.size === 0) return [];

  const skip = new Set(opts.excludeIds ?? []);
  const ratio = splashRatioOf(attacker);
  const out: Array<{ unit: Unit; dmg: number }> = [];
  /*
   * 只有**同一张图**上的人会被波及。
   *
   * 覆盖格是攻击者那张图的格号；地球和月球的格号在数值上会撞（都是 0..w*h-1），
   * 不判图的话，月面上一炮"溅射"过去的会是地球上某个坐标恰好相同的人——
   * 这是接月面战斗时最容易犯、也最难查的错。
   */
  const board = opts.onBoard ?? boardIdOf(attacker);
  for (const v of s.units) {
    if (sameTeam(s, v.owner, attacker.owner)) continue;
    if (boardIdOf(v) !== board) continue;
    if (skip.has(v.id)) continue;
    // 占到任意一格就算被覆盖：多格单位只挨一份（名单按单位去重）
    if (!tilesOfUnit(s, v).some((t) => covered.has(idxOn(s, board, t.x, t.y)))) continue;
    // 阵列：只免疫"被波及"，当主目标时那一下照吃
    if (hasFlagOn(s, v, 'immuneSplash')) continue;
    // 圣旗给的阵列是临时的，所以不能只认兵种表上的那条能力
    if (statusGrantsFlag(s, v, 'immuneSplash')) continue;
    const dmg = Math.floor(strikeDamage(s, attacker, v, opts.weapon, undefined, true) * ratio);
    if (dmg <= 0) continue;
    out.push({ unit: v, dmg });
  }
  /*
   * 2026-12-20 作者：**溅射也要伤城**（原来只循环单位，城墙只能靠 SIEGE 打）。
   * 没有任何单位受害者的规则里城市也要挨溅射——这里把「溅射覆盖到的敌方城市」当成一份
   * 打击对象附在列表后面（unit 字段放城——城市也是 BoardUnit）。调用方用 `isCityUnit`
   * 判它走 `hurtCity` 而不是 `hurtUnit`。
   */
  if (opts.cities !== false) {
    for (const c of s.cities) {
      if (!isActiveCity(c)) continue;
      if (sameTeam(s, c.owner, attacker.owner)) continue;
      if (boardIdOf(c) !== board) continue;
      if (skip.has(c.id)) continue;
      if (!coversAnySplashCell(c, covered, s, board)) continue;
      const dmg = Math.floor(strikeDamage(s, attacker, c, opts.weapon, undefined, true) * ratio);
      if (dmg <= 0) continue;
      out.push({ unit: c as unknown as Unit, dmg });
    }
  }
  return out;
}

/** 城市的任一格是否落在溅射覆盖格集合里 */
function coversAnySplashCell(c: City, covered: Set<number>, s: GameState, board: BoardId): boolean {
  for (const t of cityTiles(c)) {
    if (covered.has(idxOn(s, board, t.x, t.y))) return true;
  }
  return false;
}

/**
 * 这一下溅射**波及**的所有格索引（含空格、含免疫格）。
 *
 * 和 splashVictims 的分工：那个回答"谁挨打"，这个回答"地上哪几片红了"。
 * 但两边的格子表必须是同一份（都走 `strikeCellsOf`）——否则就会出现
 * "红格盖住了他、血没掉"这种各说各话。这里也就是棋盘上那片红的来源。
 */
export function splashTilesOf(s: GameState, attacker: Unit, defender: Unit): number[] {
  return strikeCellsOf(s, attacker, {
    x: defender.x,
    y: defender.y,
    n: footprintOf(s, defender),
  });
}

/**
 * 写一条战报。
 *
 * `open=true` 表示"对面也看得见"（战损那类：兵倒下、桥塌、城破）。
 * 默认只给自己的主人看——造了什么、走了哪、攒了多少钱，对面没理由知道。
 */
function pushLog(s: GameState, p: PlayerId, text: string, open = false, gmOnly = false): void {
  s.log.push({
    turn: s.turn, round: s.round, player: p, text,
    ...(open ? { open: true } : {}),
    ...(gmOnly ? { gmOnly: true } : {}),
  });
  // 80 → 120 → 500（2026-12-24 用户：120 条还是太少了）：每一次交火现在双方各记一条，
  // 条数翻倍而窗口不变的话，玩家回头查"我这一下是怎么挨的"时已经翻不到了。
  if (s.log.length > 500) s.log.splice(0, s.log.length - 500);
}

/** 通知所有扩展：有单位阵亡了 */
/**
 * 载体被摧毁，货舱里的单位一起没。
 *
 * 不写这条会出现最糟的一种情形：船被打沉了，但船上那两个兵凭空回到了
 * 棋盘上（因为它们的对象还挂在货舱里），玩家只会觉得"这游戏算错了"。
 * 所以凡是从 s.units 里删单位的地方，载的货一并清掉。
 *
 * 载体不止船：货舱是通用机制（船、渡船、太空的发射井都带 hold）。
 * 所以文案写"载体"而不写"船"，也不必为每种载体各写一句——
 * 谁被摧毁对玩家是明摆着的，战报只需要说清**里面的人也没了**。
 */
function loseCargo(s: GameState, dead: Unit): void {
  const stowed = stowedUnitsOfCarrier(dead);
  const planes = deckOf(dead);
  if (stowed.length === 0 && planes.length === 0) return;
  const names: string[] = [];
  for (const u of stowed) {
    if (u.hp <= 0) continue;
    recordStowedLoss(s, u);
    names.push(utype(s, u.type).name);
  }
  for (const p of planes) {
    if (p.hp <= 0) continue;
    recordStowedLoss(s, { owner: dead.owner, type: p.type });
    names.push(utype(s, p.type).name);
  }
  if (names.length > 0) {
    pushLog(s, dead.owner, `所载单位一同损毁：${names.join('、')}`, true);
  }
}

/** 清理一只在收纳容器内死亡的单位（中毒/灼烧/自损/寿元耗尽等）。 */
function killStowedUnit(s: GameState, entry: StowedEntry, logText?: string): void {
  const { unit } = entry;
  entry.remove();
  recordStowedLoss(s, unit);
  if (logText) pushLog(s, unit.owner, logText, true);
}

/** 清理全部收纳容器里 `hp <= 0` 的单位，与 `sweepDead` 保持同一出口。 */
function sweepDeadStowed(s: GameState): void {
  for (const entry of stowedEntries(s)) {
    if (entry.unit.hp > 0) continue;
    killStowedUnit(s, entry, `${utype(s, entry.unit.type).name} 在载具中倒下了`);
  }
}

/** 敌军面板和实际击杀使用同一笔赏金。 */
export function musouBountyFor(s: GameState, player: PlayerId, victim: Unit): number {
  if (!isMusouPlayer(s, player) || sameTeam(s, player, victim.owner)) return 0;
  return musouKillReward(s, victim);
}

function musouRewardOnKill(s: GameState, killer: Unit, victim: Unit): void {
  const reward = musouBountyFor(s, killer.owner, victim);
  if (reward <= 0) return;
  s.players[killer.owner].gold += reward;
  pushLog(s, killer.owner, `击杀奖励 +${reward} 金`, true);
}

/**
 * 记一个人头：单位自己的 `kills` + 局级 `killTally`。
 *
 * 两处都要记，因为它们回答的不是同一个问题：
 *   · `unit.kills` 是"这个兵现在有多强"（「老兵不死」每杀一人 +1 攻），
 *     它只对活着的单位有意义，所以随单位走；
 *   · `killTally` 是"这局我哪个兵种最猛"（战报卡的 MVP），
 *     死人也要算进去，所以必须落在局级状态里。
 *
 * 只认 `killer` 明确的击杀：毒死、烧死、桥塌、陷阱这些"没有凶手"的死亡
 * 不记在人头账上——它们没法归到某个兵种，硬塞给对面会让 MVP 变成
 * "谁清小兵清得多"。那些伤害由 timeline 的差分统计去管。
 */
function creditKill(s: GameState, killer: Unit): void {
  killer.kills = (killer.kills ?? 0) + 1;
  const tally = (s.killTally ??= {});
  const side = (tally[killer.owner] ??= {});
  /* 按**原始兵种**记：装备/肉鸽/困难要求生成的变体不该各记一笔 */
  const killerType = baseUnitType(killer.type);
  side[killerType] = (side[killerType] ?? 0) + 1;
  /* 击杀发生的行动序号：困难要求「流血漂橹」按窗口判连杀 */
  const turns = (s.killTurns ??= {});
  (turns[killer.owner] ??= []).push(s.turn);
}

/**
 * 一个单位"死了"的**唯一实现**（2026-11-13 合一）。
 *
 * 死一次要做五件事，一件都不能少：
 *   1. 从 `s.units` 移除（幂等——亡语可能连带杀掉别人，同一个人不能被处理两次）；
 *   2. 写一条战报（默认写给它自己，有凶手就写给凶手）；
 *   3. 清掉货舱（船沉了，船上的人跟着没，不能凭空回到棋盘上）；
 *   4. 通知扩展 `onUnitKilled`（击杀奖励、招魂名单）；
 *   5. 跑亡语 `onDeath`（自爆、分裂、灵体化）。
 *
 * 以前这五件事在四个地方各写了一遍（普攻、溅射、反击阵亡、sweepDead），
 * 焦土更是直接 `filter`——结果"被焦土砸死的单位"不会触发它自己的亡语，
 * 连锁反应到第二代就断了，而且没人看得出为什么。
 *
 * 注意：**"死"和"清场"是两件事**。血归零只代表"待清场"，
 * 真正执行的是这里（或 `sweepDead` 批量转进来）。留出这个缝是因为
 * 「油尽灯枯」要让修士在清场前再撑一拍——玩家还有机会救他。
 *
 * ── 边界：什么该走这里，什么不该 ──────────────────────────
 *
 * 走这里 = "这个单位死了"：被打死、被毒死、被烧死、自损而亡、坐化。
 * 跟着它一起生效的有：战报、沉船、`onUnitKilled`（击杀奖励/招魂）、
 * 亡语 `onDeath`（自爆、分裂、灵体化）。
 *
 * 不走这里 = "这个单位被移除了"：遣散、投降、分裂合体、桥塌落水。
 * 这几件事没有凶手，也不该触发亡语（自爆兵掉进河里不该再炸一次）。
 */
function killUnit(s: GameState, victim: Unit, killer: Unit | undefined, logText?: string): void {
  if (!s.units.some((u) => u.id === victim.id)) return; // 幂等
  /* 已经变成「废墟」的单位（现实稳定锚：被打死时 `absorbDamage` 把它切成 hp=0 + `containment:ruined`
   * ++ `owner=''` 的中立单位）**不是死掉的单位**——它被保留在场上，等别人走上来重建。
   * 攻击流程在 `hurtUnit` 之后还会 `if (defender.hp <= 0) killUnit(...)`——不拦这一句，
   * 刚切好的锚废墟就会被这一下删掉（实机：攻击打死锚 → 日志「现实稳定锚 被消灭」、场上没了）。
   * 判据用扩展写在单位上的标记（核心不认识「现实稳定锚」这个兵种）。 */
  if (victim.custom?.['containment:ruined'] === true) return;
  /*
   * 「拦截死亡」（2026-12-24 R4 / D4「死亡终结」）：先看有没有扩展要把这次死亡**拦下来**。
   *
   *   · 建筑不拦（`category === 'building'` 照常死）；城市本来就不走 `killUnit`（走 `destroyCity`）。
   *   · 拦截本身是**有信息深度的机制**：扩展的 `interceptDeath` 返回 `{ block: true, depth }`
   *     带上**自己的能力深度**（死亡终结 = 66）——核心**不认识这个数**，拿到之后先过统一裁决
   *     `rejectEffect`（`kind: 'kill'`）：被现实稳定光环（初始深度 90）覆盖的地方，66 < 90
   *     → **无效化这次拦截** → 走正常死亡（掉 `fireKilled`、`onUnitKilled`、记击杀…）。
   *   · 没被无效化才真拦下：`hp` 夹到 0、不删单位、不跑亡语、**不记击杀**、不掉落，写一条「没死」战报，return。
   *
   * 注意：这里不 `pushLog` 成「被消灭」——写一条说明这次死亡被拦下的战报（死亡终结自己写）。
   */
  {
    const isBuilding = utype(s, victim.type).category === 'building';
    if (!isBuilding) {
      for (const e of activeExpansions(s)) {
        const res = e.hooks.interceptDeath?.({ state: s, victim, killer });
        const block = res === true || (typeof res === 'object' && res !== null && res.block === true);
        if (!block) continue;
        const depth = typeof res === 'object' && res !== null && typeof res.depth === 'number' ? res.depth : undefined;
        /* 拦截方自己的深度（扩展报上来的）先过统一裁决；被稳定锚无效化 → 不拦、照常死 */
        if (depth !== undefined && rejectEffectGate(s, victim, 'kill', undefined, killer, false, depth)) continue;
        if (typeof res === 'object' && res.reviveFraction && res.reviveFraction > 0) {
          victim.hp = Math.ceil(maxHpOf(s, victim) * Math.min(1, res.reviveFraction));
          pushLog(s, victim.owner, unitDisplayName(s, victim) + ' 原地复生，恢复至 ' + victim.hp + ' 点生命');
          return;
        }
        if (victim.hp > 0) victim.hp = 0;
        /* 拦截方可以要求「这次不写战报」（2026-12-25：同一个 hp=0 的单位被反复扫到时不刷屏） */
        const blockLog = typeof res === 'object' && res !== null ? res.blockLog !== false : true;
        if (blockLog) pushLog(s, killer?.owner ?? victim.owner, `${unitDisplayName(s, victim)} 倒下了，但没有真正死去（死亡终结）`, true);
        return;
      }
    }
  }
  /*
   * 阵亡掉落（2026-11-29）：肉鸽里死掉的兵会在地上留一件战利品。
   * 只记"从哪个兵种掉的"，具体物品由上层折算——规则层不认装备表。
   *
   * （两条要求一起看）：
   *   · 普通对局不要冒出「黄圈 1」这种远征标记 → 那条兵种掉落只给远征（`raidLootOn`）；
   *   · 身上物品死亡时**都过一遍放下逻辑**：该变单位的变单位、该掉地上的掉地上、
   *     该销毁的销毁 → `dropItemsOnDeath` 对两种对局都跑（它自己判断有没有地上这一层）。
   */
  if (raidLootOn(s)) {
    s.drops = s.drops ?? [];
    s.drops.push({ x: victim.x, y: victim.y, fromType: victim.type });
  }
  /* 阵亡掉落：先记下死前身上哪些物品会落地（`onDropOnDeath: 'drop'`），
     等 `dropItemsOnDeath` 把它们推进 `state.drops` 之后再逐个发「物品落地」通知。 */
  const droppedItemIds = droppableItemsOf(s, victim).map((it) => it.id);
  dropItemsOnDeath(s, victim);
  for (const itemId of droppedItemIds) fireItemDropped(s, victim.x, victim.y, boardIdOf(victim), itemId);

  s.units = s.units.filter((u) => u.id !== victim.id);
  /* 「奇术打击」记账（2027-01-02，C-6「否决人类」用）：按被击杀兵种记谁杀的、击杀者算不算「魔法击杀」。
   * 算：击杀者兵种魔攻 > 0（`magicAtkOfDef`，经 `unitStats` 口子问，不认识具体扩展的键）
   * 或这一下带 `magical` 标记（技能自己写明是魔法伤害，见 hurtUnit → custom.magicHit）；
   * 没有凶手（毒死/烧死）按不算算。 */
  {
    const victimType = baseUnitType(victim.type);
    const lv = s.config.level;
    const wanted = lv?.challenges?.some(
      (c) => c.check?.kind === 'magicKills' && c.check.types.some((t) => baseUnitType(t) === victimType),
    );
    if (wanted) {
      const ls0 = s.levelState; const mk = ls0?.historic ?? {};
      const cur = mk.magicKills?.[victimType] ?? { bad: 0, total: 0 };
      const magicAtk = killer ? magicAtkOfDef(utype(s, killer.type)) : 0;
      /* 有魔攻的兵种杀的算魔法；**技能标了 `magical` 的伤害**（如邪龙王的陨卵）也算
       * ——兵种本身没魔攻但技能写明是魔法伤害的，不该算"非魔攻击杀"（2027-01-02 用户报）。 */
      const magicalHit = victim.custom?.['magicHit'] === true;
      const next = { bad: cur.bad + (magicAtk > 0 || magicalHit ? 0 : 1), total: cur.total + 1 };
      s.levelState = { ...(ls0 ?? { fired: [] }), historic: { ...mk, magicKills: { ...(mk.magicKills ?? {}), [victimType]: next } } };
    }
  }
  if (utype(s, victim.type).category !== 'building') {
    const losses = (s.lossTally ??= {});
    losses[victim.owner] = (losses[victim.owner] ?? 0) + 1;
    /* 按兵种也记一笔：困难要求「前呼后拥」要问"臼炮死没死过" */
    const byType = (s.lossByType ??= {});
    const side = (byType[victim.owner] ??= {});
    const victimType = baseUnitType(victim.type);
    side[victimType] = (side[victimType] ?? 0) + 1;
  }
  /*
   * 战报给谁看：有凶手就写给凶手那边；没有凶手（毒死、烧死、坐化、
   * 反击同归于尽）就写给它自己——棋盘上血条归零是公开信息，
   * 而且"我的人怎么没的"这条，防守方比谁都该看到。
   */
  pushLog(s, killer?.owner ?? victim.owner, logText ?? `${unitDisplayName(s, victim)} 被消灭`, true);
  loseCargo(s, victim);
  fireKilled(s, victim, killer);
}

/**
 * 换主：把一个单位交给另一方。
 *
 * ── 为什么要有唯一出口 ──────────────────────────────────────────
 *
 * "改个 `owner` 就完事"看着简单，但漏掉其中任何一条都会出一类难查的 bug：
 *   · **本回合不能再动**（`moved/acted` 置真）。不置的话策反完当场就能打，
 *     等于一个法术白赚一次行动，而且是"抢过来的兵替你出手"；
 *   · **本回合击杀额度清零**：`killExpTurn/killExpThisTurn` 是"这个回合从
 *     击杀拿了多少"的账，跟着人走会让新主人的额度被上一个人的消费卡住；
 *   · **战报写给双方**（`open = true`）：棋盘上换旗是公开信息，
 *     只写给一边会变成"我的兵突然不动了"。
 *
 * 境界、经验、寿元、学过的法术、随身丹药**一律保留**——这是 2026-11-14
 * 作者定下的口径：策反一个高期修士就该是一笔巨大的战利品。
 * 它们本来就存在单位和 `custom` 上，这里不需要搬。
 */
export function convertUnit(
  s: GameState,
  unit: Unit,
  newOwner: PlayerId,
  logText?: string,
  /** 源头：哪条能力 / 哪个单位在改（过「心灵坚壁」裁决用；没有来源 = 深度 0） */
  mind?: { source?: Unit; sourceAbility?: string },
): void {
  if (unit.owner === newOwner) return;
  /* 改阵营**永远**是心智扭曲（不再有「开不开」的开关）：一律先问目标的「心灵坚壁」。
   * 没有来源的能力深度按 0 算——普通能力（没写深度）照样会被心灵坚壁 1 挡下。 */
  if (askMindGate({ state: s, target: unit, source: mind?.source, sourceAbility: mind?.sourceAbility }) === true) return;
  if (mind?.source && mind.source.id !== unit.id) {
    s.actCtx = { ...(s.actCtx ?? {}), actorUnitId: unit.id, originUnitId: mind.source.id, originAbility: mind.sourceAbility };
  }
  const from = unit.owner;
  unit.owner = newOwner;
  unit.moved = true;
  unit.acted = true;
  if (unit.custom) {
    const rest = { ...unit.custom };
    delete rest['killExpTurn'];
    delete rest['killExpThisTurn'];
    unit.custom = rest;
  }
  // 载具易主时，货舱/货箱内收纳的单位一并易主，防止卸载出原阵营敌军
  for (const pax of stowedUnitsOfCarrier(unit)) {
    pax.owner = newOwner;
    pax.moved = true;
    pax.acted = true;
    if (pax.custom) {
      const rest = { ...pax.custom };
      delete rest['killExpTurn'];
      delete rest['killExpThisTurn'];
      pax.custom = rest;
    }
  }
  pushLog(
    s,
    newOwner,
    logText ?? `${unitDisplayName(s, unit)} 转投 ${newOwner} 旗下（原属 ${from}）`,
    true,
  );
  // 心智扭曲真的生效了 → 通知目标（心灵坚壁翻倍）
  notifyMindApplied({ state: s, target: unit, source: mind?.source, sourceAbility: mind?.sourceAbility });
}

/**
 * 批量清场：把场上所有 hp ≤ 0 的单位交给 `killUnit`。
 *
 * 它是"死亡"的第二入口，不是第二套实现——里面只调 `killUnit`。
 * 谁想让尸体立刻消失，就调这个，别自己 `filter`。
 */
function sweepDead(s: GameState): void {
  // 先取快照：亡语可能在清理过程中再生出新的尸体（自爆连锁）
  for (const u of [...s.units]) {
    if (u.hp > 0) continue;
    killUnit(s, u, undefined, `${unitDisplayName(s, u)} 倒下了`);
  }
  sweepDeadStowed(s);
}

function fireKilled(s: GameState, victim: Unit, killer: Unit | undefined): void {
  // 1) 先记账：人头数进两处——单位自己的 `kills`（「老兵不死」的加成来源），
  //    以及局级的 `killTally`（战报卡的 MVP 来源，单位死了也不丢）。
  //
  // 为什么不放在各扩展里各记一遍：以前只有「老兵不死」写 `kills`，
  // 于是没开那个包的对局所有击杀数都是 0，战报卡的 MVP 永远是空的。
  // 击杀是**事实**，不是那个扩展的属性，所以归规则层管。
  if (killer) {
    creditKill(s, killer);
    musouRewardOnKill(s, killer, victim);
  }
  // 没有凶手（毒死、烧死、桥塌）时，两人局记在对面头上；三人以上没有"对面"
  // 这回事，就记在自己头上——宁可少给一份击杀奖励，也不能凭空发给出局的人。
  const killerOwner = killer
    ? killer.owner
    : seatsOf(s).length === 2
      ? other(victim.owner)
      : victim.owner;

  // 2) 再通知击杀方：此刻 victim 还是死前那一刻的形态。
  //
  // 先告诉世界"谁死了、死时是什么"，再处理"死后变成了什么"。
  // 亡语属于后者——它是死亡之后发生的事，不该污染死亡这件事本身。
  const killCtx: import('./expansions.ts').KillCtx = {
    state: s,
    victim,
    killer,
    killerOwner,
    api: abilityApi,
    // 清场入口：扩展在钩子里打死人之后必须调它（见 KillCtx.sweepDead）
    sweepDead: () => sweepDead(s),
  };
  for (const e of activeExpansions(s)) {
    e.hooks.onUnitKilled?.(killCtx);
  }
  /* 地形能力：有单位死了，扫一遍场上出现过、挂了能力的 terrains（少见的钩子，全扫可接受） */
  {
    const withAbilities = new Set<string>();
    for (const b of boardIds(s)) {
      const g = boardOf(s, b);
      for (const t of g.tiles) {
        if (!t) continue;
        if ((terrainRecordOf(t.terrain).abilities ?? []).length > 0) withAbilities.add(t.terrain);
      }
    }
    if (withAbilities.size > 0) {
      runTerrainAbilityKilled(killCtx, withAbilities, (t) => terrainRecordOf(t).abilities ?? []);
    }
  }

  // 3) 再执行亡语/转化（自爆、重生、分裂、灵体化）。
  //
  // 主流程只做两件通用的事：把 result 里的"要不要清场"落实下去，
  // 以及通知扩展"亡语跑完了"。清场放在这里而不是各能力里自己删，
  // 是为了避免两段能力交叉删列表、把刚分裂出来的小史莱姆一起删掉。
  const dctx: DeathCtx = {
    state: s,
    // 死在月面上的，亡语也该在月面上结算（见 ability-hooks 里 view 的契约）
    board: boardIdOf(victim),
    victim,
    killer,
    api: abilityApi,
    result: { blasts: 0 },
  };
  for (const h of hooksOfUnit(s, victim)) h.onDeath?.(dctx);
  // 自爆会波及旁人：这一步做完得扫一遍，把 hp 归零的清掉，
  // 否则下面的"解散/分裂"会看到一个已经死了的邻居。
  if (dctx.result.blasts > 0) sweepDead(s);
}

/**
 * 关卡目标现在成立吗？成立就返回赢家。
 *
 * 只回答"谁赢"，不回答"谁输"——失败照旧走原来的出局判定（城丢光、没兵又造不起）。
 * 这是批次 4 敢动这块地基的原因：**只加"提前宣布赢"，不改任何原有判定**。
 */
/**
 * 这个目标"盯住"的那座城（建局快照）。
 *
 * 键是目标在 `level.goals` 里的下标——目标对象本身在每次 `checkWinner` 里
 * 都是同一份（`config.level.goals`），所以下标是稳定的。
 */
function watchedCityOf(s: GameState, goal: import('./level.ts').LevelGoal): City | undefined {
  const goals = s.config.level?.goals;
  if (!goals) return undefined;
  const i = goals.indexOf(goal);
  if (i < 0) return undefined;
  const id = s.levelState?.watchedCities?.[`goal:${i}`];
  return id ? s.cities.find((c) => c.id === id) : undefined;
}

/** 没有快照时的兜底：按 `which` 当场挑一座（同级取先列出的那座，结果稳定） */
function pickByWhich(
  pool: City[],
  goal: Extract<import('./level.ts').LevelGoal, { kind: 'takeCity' }>,
): City[] {
  if (goal.which !== 'strongest' && goal.which !== 'weakest') return pool;
  const era = goal.which === 'strongest'
    ? Math.max(...pool.map((c) => c.era))
    : Math.min(...pool.map((c) => c.era));
  return pool.filter((c) => c.era === era).slice(0, 1);
}

/** 原本属于敌方（非 `seat`）的城里，有没有哪一座「已经被打掉或占领」了（`takeCity` 同款归属口径） */
function anyFoeCityGone(s: GameState, seat: PlayerId): boolean {
  const foes = new Set<PlayerId>(seatsOf(s).filter((p) => p !== seat));
  for (const p of Object.keys(s.players ?? {})) if (p !== seat) foes.add(p);
  for (const u of s.units) if (u.owner && u.owner !== seat) foes.add(u.owner);
  for (const c of s.cities) {
    const origin = c.originOwner ?? c.formerOwner ?? c.owner;
    if (origin === null || origin === undefined || !foes.has(origin)) continue;
    if (!(c.owner !== null && !c.ruined && foes.has(c.owner))) return true;
  }
  return false;
}

/** `killTarget` 要清掉的兵种列表（`unitType` + `unitTypes` 去重；空 = 对方全灭）。 */
function killTargetTypesOf(goal: { unitType?: string; unitTypes?: string[] }): string[] {
  return [...new Set([...(goal.unitType ? [goal.unitType] : []), ...(goal.unitTypes ?? [])])];
}

function singleGoalWinner(s: GameState, goal: import('./level.ts').LevelGoal): PlayerId | null {
  if (goal.kind === 'survive') {
    // 困难要求「只认击杀」（`modifier.forbidSurvive`）激活时：守到第 N 轮不算胜利
    // （2026-12-30 C-3 第 3 星「直捣黄龙」用）
    if (activeChallengesOf(s).some((c) => c.modifier?.forbidSurvive === true)) return null;
    // `modifier.forbidSurviveOn: 'takeCity'`（2026-12-31 C-5a「围魏救赵」）：守到轮数照常算赢，
    // 但**一旦敌方城被打掉/占领过**，就只认占城——这时 survive 不再成立。
    // 口径和 `takeCity` 目标一致（看 `originOwner`：原本属于敌方的城「没塌且还归敌方」就算还在）。
    if (activeChallengesOf(s).some((c) => c.modifier?.forbidSurviveOn === 'takeCity') && anyFoeCityGone(s, goal.seat)) {
      return null;
    }
    // 还没到点（困难词条「守得更久」`extraSurviveRounds` 会把截止轮数往后推 N 轮）
    const extra = activeChallengesOf(s).reduce((n, c) => n + (c.modifier?.extraSurviveRounds ?? 0), 0);
    if ((goal.clock === 'round' ? s.round ?? 1 : s.turn) < goal.untilTurn + extra) return null;
    // 到点了。守方要是已经出局，那就轮不到它赢（这一手之前的 checkWinner 早该判完了）
    return isEliminated(s, goal.seat) ? null : goal.seat;
  }
  if (goal.kind === 'gold') {
    // 出局的人不该靠"手上还有钱"赢：城丢光之后金币只是数字
    if (isEliminated(s, goal.seat)) return null;
    return (s.players[goal.seat]?.gold ?? 0) >= goal.amount ? goal.seat : null;
  }
  if (goal.kind === 'waxBelow') {
    // 到 afterTurn 次行动时：全场活着的「增殖蜡像」< max → seat 赢（2026-12-17，收容第 2 关）
    if (s.turn < goal.afterTurn) return null;
    if (isEliminated(s, goal.seat)) return null;
    const n = allLiveUnits(s, { includeTimeGap: true }).filter((u) => u.type === 'wax-effigy').length;
    return n < goal.max ? goal.seat : null;
  }
  if (goal.kind === 'escort') {
    const arrived = s.units.some(
      (u) =>
        u.owner === goal.seat &&
        (!goal.unitType || baseUnitType(u.type) === goal.unitType) &&
        u.x >= goal.zone.x0 &&
        u.x <= goal.zone.x1 &&
        u.y >= goal.zone.y0 &&
        u.y <= goal.zone.y1,
    );
    return arrived ? goal.seat : null;
  }
  if (goal.kind === 'takeCity') {
    /*
     * 打掉（或占掉）**指定的某座城**算赢（2026-12-08 加的，用户提的）。
     *
     * ── 为什么按"归属"判，不按"坐标上的城 hp" ──────────────────────
     *
     * 作者写的坐标**会被 `validateFixedMap` 悄悄挪**（城压在河上就挪，
     * 2026-12-07 踩过：桥的两格永远铺不上，查了半天是城压住了）；而城 id
     * 又会随关卡编辑变。所以只看"这座城还属不属于目标方"，作者不用关心
     * 它最后落在哪。
     *
     * "打下"包含两种结局，都算：
     *   · 被打成废墟 —— `ruined` 且 `owner` 变 null（破城 ≠ 易主）；
     *   · 被占了     —— `owner` 换成别人。
     *
     * ── `which` ─────────────────────────────────────────────────────
     *
     * 对方有多座城时挑哪座。3-3 用 `'strongest'`：敌方有时代 3 和时代 2
     * 两座城，打下时代 3 那座就赢，森林里那座经济城打不打都行。
     *
     * 取"时代最高"时用 `Math.max`，同级取**先列出的那座**——顺序稳定，
     * 不会因为数组顺序抖一下就换目标。
     */
    const targets = goal.target ? [goal.target] : seatsOf(s).filter((p) => p !== goal.seat);
    /*
     * ⚠️ **别只收 `owner !== null` 的城**（2026-12-08 踩的）。
     *
     * 第一版写的是 `s.cities.filter(c => c.owner !== null && targets.includes(c.owner))`，
     * 看着很自然，但它有个致命的副作用：**城全被打掉之后这个列表就空了**，
     * 于是 `theirs.length === 0` 直接 `return null`——**赢了反而判不出来**。
     *
     * 城被打掉时会 `owner = null, ruined = true`，废墟上还记着 `formerOwner`。
     * 所以要按 **`formerOwner ?? owner`** 认"这座城原本是谁的"。
     */
    /*
     * **"原本是谁的"只读 `originOwner`**（2026-12-09 起）。
     *
     * `formerOwner` 是"上一任"，城被占领时会被删掉——用它认原主，占完这座城
     * 它就从候选里消失，`which: 'strongest'` 改盯另一座，目标自己换人。
     * `originOwner` 建局时写死、之后不动，所以占领、打塌、易主都还在候选里。
     */
    const theirCities = s.cities.filter((c) => {
      const who = c.originOwner ?? c.formerOwner ?? c.owner;
      return who !== null && who !== undefined && targets.includes(who);
    });
    /* 还"属于他们、没塌"的才算守着 */
    const held = theirCities.filter((c) => c.owner !== null && !c.ruined && targets.includes(c.owner));
    /*
     * ── `capture: true`：**必须占领，打塌不算**（2026-12-08 用户要的）──
     *
     * 用户原话：「把胜利改成占领城市，光打掉城市还是太简单了。」
     *
     * 差别很大：把城打成废墟只要"对城造成足够伤害"，而**占领**要在城血归零
     * 之后派兵进城、付重建金（`doRebuild`）。多了两步，而且占领的时候
     * 你的兵就站在城边上——**那是炮台射程里最危险的位置**。
     *
     * 判据：这几座盯住的城里，**有一座已经归 `goal.seat` 了**就算赢。
     * 注意"归我"要看 `owner === goal.seat`，`ruined` 的废墟**不算**
     * （废墟要花钱重建才算真正占领，那一步必须走）。
     */
    if (goal.capture === true) {
      /*
       * 判据：**盯住的那座城现在归 `goal.seat`**（`ruined` 的废墟不算——
       * 废墟要花钱重建才算真正占领，那一步必须走）。
       *
       * "盯住哪座"取**建局时的快照**（`levelState.watchedCities`）。
       * 不能每帧按 `which` 重算：玩家占领那座城之后再一升级，它就成了
       * "最强的那座"，目标当场换成自己刚占下的城，立刻判赢
       * （3-3「两张嘴」占领森岭后升级，就是这么赢的）。
       *
       * 没有快照时（老存档 / 非关卡对局）回退到当场挑一次。
       */
      const pinned = watchedCityOf(s, goal);
      const watched = pinned ? [pinned] : pickByWhich(theirCities, goal);
      const captured = watched.some((c) => c.owner === goal.seat && !c.ruined);
      return captured && goal.seat ? goal.seat : null;
    }

    if (theirCities.length === 0) return null;

    if (held.length === 0) {
      /*
       * 一座都没了 = 全打掉了。这时 `which` 该盯哪一座？
       * 已经没得挑了，直接判赢（作者要的就是"这些城都没了"）。
       */
      return goal.seat;
    }
    /*
     * ⚠️ **挑"哪一座"要在 `theirCities`（原本属于他们的全部城）里挑，
     * 不能只在 `held`（还没被打掉的）里挑**（2026-12-08 踩的）。
     *
     * 第一版图省事，在 `held` 里取 `Math.max(era)`。结果：3-3 里时代 3 那座
     * 一被打掉，它就从 `held` 里消失了，于是"最强的那座"变成了**时代 2 那座**——
     * 判定盯着的目标对象被自己打掉之后**自动换人**，永远判不出赢。
     *
     * 正确做法：`which` 定义的是"**盯住哪一座**"，是**固定的**，
     * 打掉之后它就没了 —— 那才叫赢。所以在全集里挑好，再看它还在不在。
     */
    /*
     * 盯住的那座城：优先建局快照，没有就当场挑一次（老存档 / 非关卡对局）。
     * 快照的理由和上面 `capture` 那段一样——`"最强"是开局的事实，不是每帧的事实`。
     */
    const pinnedNow = watchedCityOf(s, goal);
    const watched = pinnedNow ? [pinnedNow] : pickByWhich(held.length > 0 ? held : theirCities, goal);
    /*
     * 挑出错现在这座之后，看它还在不在。
     *
     * 注意"在"的判据要**重新查一遍**（`s.cities.some`），不能用上面 `held` 里那份
     * 快照——`held` 是这一瞬间筛的，同一帧里城可能已经变了。
     */
    const stillHolding = watched.some((c) =>
      s.cities.some((x) => x.id === c.id && x.owner !== null && x.owner === c.owner && !x.ruined));
    return stillHolding ? null : goal.seat;
  }

  /*
   * ── 击杀目标 `killTarget` / 保护目标 `keepTarget`（2026-12-18 第 2 步）──
   *
   * 原来一种 `assassinate { winner, loser, unitType }` = "`loser` 的某兵种打光 → `winner` 赢"。
   * 2 人局里两种语义碰巧等价（打死对面就是赢），≥3 人局会歧义，拆开：
   *
   *   · `killTarget { seat, unitType }` = **对手的这个兵种打光 → `seat` 赢**
   *     （"对手" = 不同队的所有席位；2 人局就是那一家）
   *   · `keepTarget { seat, unitType }` = **`seat` 的这个兵种死光 → `seat` 输**
   *     （多人局只判这一席输，其他席位继续打；只有"只剩一家对手"时它才返回那一家）
   */
  if (goal.kind === 'keepTarget') return keepTargetWinner(s, goal);
  if (goal.kind !== 'killTarget') return null;
  /*
   * 先确认这个兵种在本局**存在**。
   *
   * 不确认的话，关卡把兵种 id 写错（或者那个兵根本没法部署上去），
   * "场上没有它"就恒为真，第一手直接判玩家赢——一条配置错误变成通关。
   * 宁可这条目标不成立，也不要白送一场胜利。
   */
  /* 要清掉的兵种：`unitTypes`（多兵种，全部清掉才算赢）和 `unitType` 并起来；都空 = 对方全灭 */
  const killTypes = killTargetTypesOf(goal);
  if (killTypes.length > 0 && killTypes.some((t) => !s.unitTypes[t])) return null;
  /* 对手 = 除了 seat 和它队友以外的席位 */
  const foes = seatsOf(s).filter((p) => p !== goal.seat && !sameTeam(s, p, goal.seat));
  const stillThere = foes.some((p) =>
    hasOwnedUnitMatching(
      s,
      p,
      (type) => killTypes.length === 0 || killTypes.includes(baseUnitType(type)),
      { includeTimeGap: true, includeAirwing: true },
    ),
  );
  if (stillThere) return null;
  if (killTypes.length === 0 && s.levelState?.musouRoster && s.cities.some((city) =>
    foes.includes(city.owner ?? '') && musouRevivalOptions(s, city).some((o) => !o.reason))) return null;
  return goal.seat;
}

/**
 * `keepTarget`：这一席的某个兵种死光 → 这一席输。
 *
 * 返回**已经输了的那一席**（不是赢家）。多人局口径（用户 2026-12-18）：
 * 只判这一席输，其他席位继续战斗决出后续胜负；不凭空给某个对手判赢。
 *
 * 兵种不存在（写错了 id）= 条件不生效，免得一开局就把这一席判死。
 */
function keepTargetLoser(s: GameState, goal: import('./level.ts').LevelGoal): PlayerId | null {
  if (goal.kind !== 'keepTarget') return null;
  if (goal.unitType && !s.unitTypes[goal.unitType]) return null;
  const stillThere = hasOwnedUnitMatching(
    s,
    goal.seat,
    (type) => !goal.unitType || baseUnitType(type) === goal.unitType,
    { includeTimeGap: true, includeAirwing: true },
  );
  if (stillThere) return null;
  return goal.seat;
}

/**
 * `keepTarget` 在 `singleGoalWinner` 里：**这一席输了 → 对手赢**。
 *
 * 只在「只剩一家对手」（2 人局，或盟友之外只剩一家）时成立；≥3 人局里返回 null
 * （其他席位继续战斗，由 `checkWinner` 后面的默认胜负去算）。
 * 这条给无双守城这种 **onlyGoals 且 `keepTarget` 用来当"守军全灭即败"** 的关卡用：
 * 它的 `goalSeats` 里全是自己人（takeCity seat=B 之类），不靠 `goalSeats` 那套
 * 「目标方全灭 → 判对手赢」推不出来。
 */
function keepTargetWinner(s: GameState, goal: import('./level.ts').LevelGoal): PlayerId | null {
  if (goal.kind !== 'keepTarget') return null;
  if (keepTargetLoser(s, goal) === null) return null;
  /* 无双守城：守军打光但城还在、钱够复活 → 先不判输（等玩家点城市复活） */
  if (!goal.unitType && s.levelState?.musouRoster && s.cities.some((city) =>
    city.owner === goal.seat && musouRevivalOptions(s, city).some((o) => !o.reason))) return null;
  const foes = seatsOf(s).filter((p) => p !== goal.seat && !sameTeam(s, p, goal.seat));
  if (foes.length !== 1) return null;
  return foes[0]!;
}

function checkWinner(s: GameState): PlayerId | null {
  /*
   * 按结算规则分流（2026-12-18 胜负条件重构 第 1 步）。
   *
   * 以前这里是三句各自的早退（`holdWinner` / `godMode` / `examId`），
   * 现在收进 `outcomeOf(s)` 一个枚举：`manual` = 不归核心判（肉鸽撤离、
   * 上帝沙盒、考试）；`goals` = 关卡（只按关卡 goals）；`standard` = 其余。
   */
  if (outcomeOf(s) === 'manual') return null;

  /*
   * 这一席「站不站得住」—— 默认胜负与 `onlyGoals` 的「目标方出局 → 判对手赢」共用：
   *   · 有活着的单位；
   *   · 并且：本来有城位（`originOwner`）的话，得还有一座运营中的城。
   * 「没城不算被占光」：设计上没城的席位（originOwner 不是它）只看兵。
   * 提到这里是因为 `onlyGoals` 分支（下面）也要用。
   */
  const hadCity = (p: PlayerId): boolean =>
    s.cities.some((c) => (c.originOwner ?? c.formerOwner) === p);
  /* 关卡可点名「有城就算站得住」的席位（2027-01-02 C-8）：兵打光但城还在 → 不算出局 */
  const keepsStandingWithCity = new Set(s.config.level?.seats?.keepStandingWithCity ?? []);
  const stillStands = (p: PlayerId): boolean => {
    if (hasOwnedUnitMatching(s, p, () => true, { includeTimeGap: true, includeAirwing: true })) {
      return !hadCity(p) || citiesOf(s, p).some(isActiveCity);
    }
    return keepsStandingWithCity.has(p) && citiesOf(s, p).some(isActiveCity);
  };

  /*
   * 困难词条「两城俱全」这类："关卡里丢了城就判负"（2026-12-15）。
   *
   * 挂在关卡挑战上（`modifier.loseOnCityLost`）而不是写成关卡事件：城被打塌
   * 之后它的 `owner` 会被置空，`cityHp` 读的是**当前**城血（拆掉废墟后 `min`
   * 又回到另一座城的血）——事件那一下根本成立不了。这里用 `cityLostSeats`
   * （丢城那一刻记下的）来判。必须排在 `decided` 之前：事件判出的胜负和它无关，
   * 但排在所有常规判定前面才不会被后面的 onlyGoals 分支吞掉。
   */
  if (activeChallengesOf(s).some((c) => c.modifier?.loseOnCityLost)) {
    const lost = s.cityLostSeats ?? [];
    for (const p of seatsOf(s)) {
      if (!lost.includes(p) || !isPlayerSeatInChallenge(s, p)) continue;
      const foe = seatsOf(s).find((x) => x !== p && !isPlayerSeatInChallenge(s, x));
      if (foe) return foe;
    }
  }

  /*
   * 事件里 `{ kind: 'win' }` 判出的胜者（2026-11-17）。
   *
   * 必须排在所有常规判定前面：那个动作是作者**明确说"这一局到此为止"**，
   * 用 `decided` 记一笔而不是直接写 `s.winner`，是因为 `applyAction` 结尾会
   * 用 `checkWinner` 重新赋 winner——直接写会被下一次判定覆盖。
   */
  if (s.levelState?.decided) return s.levelState.decided;

  /*
   * ── 保护目标 `keepTarget`（2026-12-18 第 2 步）──
   *
   * 这一席的某个兵种死光 → **这一席输**（不是"判谁赢"）。
   * 多人局口径（用户 2026-12-18）：只判这一席输，其他席位继续战斗决出后续胜负。
   * 所以这里不直接 return 赢家，而是把这一席按「已经退出」记进 `s.out`——
   * 和认输同一口径（`isEliminated` 认它），它不再轮回合、不再参与"剩几家"；
   * 剩下的席位照常由后面的分组 / 默认胜负算出赢家。
   *
   * 两人局里「这一席输了」= 对手赢——后面那截自然会得出这个结论。
   */
  const keepTargetFails = (s.config.level?.goals ?? [])
    .map((g) => keepTargetLoser(s, g))
    .filter((x): x is PlayerId => x !== null);
  if (keepTargetFails.length > 0) {
    /*
     * 无双「同归于尽且仍能复活」：守军打光但城还在、钱够复活 →
     * 先判"输"会让玩家没机会点城市复活。所以这一条留给后面的 musou 判断处理。
     */
    const musouRevivable = (loser: PlayerId): boolean =>
      !!s.levelState?.musouRoster && isMusouPlayer(s, loser) &&
      s.cities.some((city) => city.owner === loser && musouRevivalOptions(s, city).some((o) => !o.reason));
    for (const loser of keepTargetFails) {
      if (musouRevivable(loser)) continue;
      if ((s.out ?? []).includes(loser)) continue;
      s.out = [...(s.out ?? []), loser];
      pushLog(s, loser, `${s.players[loser]?.name ?? loser} 的目标兵种全灭，出局`, true);
    }
  }

  /*
   * 关卡目标：**提前**宣布赢。
   *
   * 排在扩展的特殊胜利之前：扩展那条是"通用规则的一个例外"（比如占了月球就赢），
   * 而关卡目标说的是"这一局本来是怎么设计的"，后者更该优先。
   *
   * 注意这里只做"提前赢"，**不接管"怎么算输"**——城丢光、没兵又造不起，
   * 仍然由下面的老判定处理。所以守城关城破了自然输，作者不用另写一条失败条件，
   * 普通对局也一个字都不受影响。
   */
  const goals = s.config.level?.goals;
  /*
   * `onlyGoals` 写了却没写 `goals`：这一关会**永远结束不了**（下面全被跳过）。
   * 那是作者的漏写，`lintLevel` 会报。这里按"没写 `onlyGoals`"处理，
   * 至少这一局还能打完——宁可目标失效，也不要让人卡在一盘没有终局的棋里。
   */
  const onlyGoals = s.config.level?.onlyGoals === true && !!goals && goals.length > 0;
  if (goals && goals.length > 0) {
    /*
     * 分组判定（2026-11-17）：**组内 and，组间 or**。
     *
     * 同一组里的每一条都必须成立，而且必须指向**同一个人**——不然"甲攒到钱 &&
     * 乙被斩首"这种组会同时成立两家，谁赢说不清。
     * 组按下标顺序试，先成立的那组说了算（作者把最想让人达成的写在前面）。
     *
     * 不写 `group` 的条件当第 1 组：老关卡全是这种，于是它们仍然走
     * "第一条成立即赢"的老路——除非作者自己把两条写进同一组。
     */
    const groups = new Map<number, import('./level.ts').LevelGoal[]>();
    for (const g of goals) {
      const key = g.group ?? 1;
      const list = groups.get(key);
      if (list) list.push(g);
      else groups.set(key, [g]);
    }
    for (const key of [...groups.keys()].sort((a, b) => a - b)) {
      const list = groups.get(key)!;
      let seat: PlayerId | null = null;
      let allHold = true;
      for (const g of list) {
        const winner = singleGoalWinner(s, g);
        if (!winner || (seat !== null && winner !== seat)) {
          allHold = false;
          break;
        }
        seat = winner;
      }
      if (allHold && seat) {
        // 同归于尽且仍能复活时，等守军真正回场后再结算末波。
        if (s.levelState?.musouRoster && isMusouPlayer(s, seat) &&
          goals.some((g) => g.kind === 'keepTarget' && g.seat === seat && !g.unitType) &&
          !s.units.some((u) => u.owner === seat && u.hp > 0)) continue;
        return seat;
      }
    }
    /*
     * **只认目标**的关卡（2026-12-06）：目标都没成立时，到这里就收手，
     * 不再往下走"城丢光 / 没兵"那套通用判负。
     *
     * 玩家反馈：「boss 关占领城市后直接赢了，不用打 boss」。
     * B 只有一座城，玩家一占 `isEliminated(B)` 就成了——斩首目标形同虚设。
     *
     * 放在 `return` 而不是"跳过下面某一段"，是因为下面还有扩展的
     * `checkWinner`：那些也是"和这一关的设计无关的通用规则"，
     * 该一起关掉。作者写 `onlyGoals` 的意思就是"这一关只按我写的算"。
     */
    /*
     * **`onlyGoals` 只关"我能赢"，不关"我会输"**（2026-12-08 改）。
     *
     * 原来这里是 `if (onlyGoals) return null` —— 干净利落，但它有个副作用：
     * **目标方被打光也判不出输**。3-3 实测：玩家什么都不做，敌方把城打没了，
     * 这一局**永远不结束**（跑到 999 手都没赢家）。2-4 那关没暴露这个问题，
     * 只因为它的目标（打死首领）迟早会成立。
     *
     * 现在的口径：
     *   · 关卡目标成立  → 判赢（上面那几组已经处理过）；
     *   · 目标**没**成立，但目标方已经出局 → **判对手赢**（这是失败条件，必须留）；
     *   · 对手出局、目标方还活着 → **不判赢**（这就是 `onlyGoals` 的本意）。
     *
     * 换句话说：`onlyGoals` 只管"别让对手出局变成我的胜利"，
     * "我出局＝我输"这条通用规则照样生效。
     */
    if (onlyGoals) {
      const goalSeats = new Set<PlayerId>();
      for (const g of goals) {
        /*
         * 有 `seat` 的所有目标（含 2026-12-18 第 2 步新拆的 `killTarget` / `keepTarget`）。
         * 少了 `keepTarget` 的话，这一关「目标方被打光」就永远判不出输——
         * 例：无双守城 A 的兵打光（`keepTarget seat=A`），只有它还活着才不判；
         * 它的兵打光了就该判 B 赢。
         */
        if (g.kind === 'takeCity' || g.kind === 'gold' || g.kind === 'escort' || g.kind === 'survive' || g.kind === 'waxBelow'
          || g.kind === 'killTarget' || g.kind === 'keepTarget') {
          goalSeats.add(g.seat);
        }
      }
      const mine = [...goalSeats];
      /*
       * 「目标方出局」用 `stillStands`（站得住吗）判，不用 `isEliminated`：
       * 第 3 步之后 `isEliminated` 只为「standard ≥3 人」服务，关卡模式下恒为 false
       * （上面说了关卡没有「无城无兵出局」那条）——继续读它的话这个分支永远不生效。
       * 「站得住」= 有活兵，并且本来有城位的话还有运营中的城（与默认胜负同一把尺）。
       */
      const myAlive = mine.some((p) => stillStands(p));
      /* 目标方全灭 → 输。不写这条的话这一局永远收不了场 */
      if (!myAlive && mine.length > 0) {
        const others = seatsOf(s).filter((p) => !goalSeats.has(p) && stillStands(p));
        if (others.length === 1) return others[0]!;
      }
      /* 目标方还活着 → 只认目标，不看别人出没出局 */
      return null;
    }
  }

  // 扩展特殊胜利条件
  for (const e of activeExpansions(s)) {
    if (e.hooks.checkWinner) {
      const winner = e.hooks.checkWinner(s);
      if (winner !== undefined) {
        return winner;
      }
    }
  }

  /*
   * ── 默认胜负：占光所有敌对阵营的城市 **和** 清光所有敌对阵营的单位（2026-12-18 第 3.5 步）──
   *
   * 以前这里靠 `isEliminated`（「无城＝出局」/「没兵又造不起＝出局」）推「只剩一家」。
   * 那套判据是全局默认，关卡、上帝、肉鸽都得打补丁绕；并且「无城自动出局」其实只是
   * 战役多人局才有的规则，被当成了默认。
   *
   * 现在反过来：
   *   · 默认胜负 = **占领全部城市 + 清理干净所有敌对阵营的城市和单位**（两个都要）：
   *     敌对阵营没有「运营中的城」且没有「活着的单位」→ 它站不住了 → 只剩一队 → 那一队赢；
   *   · 退出（认输）的席位不再参与；同盟按**队**判（`teams` 优先，其次席位表的 team）；
   *   · **不走这条**的：请看 `checkWinner` 开头 —— `outcome === 'manual'` 直接 `return null`。
   *     关卡与远征（`level` / `extractZoneId`）走 —— 它们不是特殊模式，只是给默认胜负
   *     加了层 `goals`（通关目标 / `onlyGoals`）；3.5 以前就是靠默认胜负收场的
   *     （远征普通节点的胜负在 `outcomeOf` 里读 `s.winner`）。
   */
  const seats = seatsOf(s);
  // 还在这一局里的席位：排除「已退出 / 已出局」（`isEliminated` 现在只表示这两件事）
  // 和「不占回合的席位」（passive，肉鸽中立——不参与胜负统计）
  const inPlay = seats.filter((p) => !isEliminated(s, p) && !isPassiveSeat(s, p));
  if (inPlay.length <= 1) return inPlay[0] ?? null;
  /*
   * 一个席位是不是 "对手"：不同队（`sameTeam`）——同队之间本来就不能互打，
   * 所以"清光敌对单位"按队算，而不是按单一席位算。
   */
  const foesOf = (p: PlayerId): PlayerId[] => inPlay.filter((o) => o !== p && !sameTeam(s, p, o));

  /*
   * 谁已经「被清了」——用户原话（2026-12-18）：
   *   「**占领了所有城市**，或者**清理干净所有城市或者单位**，就能赢，
   *     不是非要把城市全占领并且把单位杀光。」
   *
   * 两条**满足其一**就赢：
   *   ① 城市全没了（被占走 或 被打成废墟）——占光城 / 打破了城；
   *   ② 单位全没了（杀光/打没）。
   * 所以站得住 = `有活着的单位` **并且** `有城（运营中）`——两样都在，才还在打。
   *
   * `hadCity` / `stillStands` 定义在 `checkWinner` 开头（onlyGoals 分支也要用）。
   */
  const standing = inPlay.filter((p) => stillStands(p));
  /*
   * "还剩几家站得住" —— 按「队」数：同队的几家算一队。
   * 只剩一队（或一席）站得住 → 那一队赢。
   */
  const teamKey = (p: PlayerId): string => {
    // 找它的队：先看关卡 teams，其次席位表 team（和 sameTeam 同一口径）
    const lv = s.config.level?.seats?.teams;
    if (lv && lv.length > 0) {
      const gi = lv.findIndex((g) => g.includes(p));
      if (gi >= 0) return `lv:${gi}`;
    }
    const seat = s.seats?.find((x) => x.id === p);
    return seat?.team !== undefined && seat.team !== '' ? `t:${seat.team}` : `s:${p}`;
  };
  const standingTeams: PlayerId[] = [];
  const seenTeams = new Set<string>();
  for (const p of standing) {
    const k = teamKey(p);
    if (seenTeams.has(k)) continue;
    seenTeams.add(k);
    standingTeams.push(p);
  }
  if (standingTeams.length === 0) return null; // 全没了：同归于尽
  if (standingTeams.length > 1) return null;
  const winner = standingTeams[0]!;
  /*
   * 同队有多个席位时，返回队内第一个「还在打」的席位（`winner` 是 PlayerId 不是队）。
   * 这里直接返回第一个站得住的席位即可 —— 界面会把它翻译成「盟友胜利」。
   */
  void foesOf;
  return winner;
}

/**
 * 一个单位每回合产出些什么（金币 + 其它资源）。
 *
 * 经济单位的收入看它**站在哪儿**：农民在平原富、牧民在丘陵富、伐木工在森林富。
 * 所以"把农民挪到平原上"本身就是一个决策，而不再是"造完就忘"。
 * 相邻有水再加一点金币（灌溉和运输），这就是水利的价值。
 *
 * 多资源版本把"产出"从"一个金币数字"变成了一张表：同一种单位站在不同地形上
 * 可以产不同的东西（平原打粮、森林出木头）。金币仍然走 income / incomeByTerrain
 * 这两个老字段，所以原版两百多个兵种条目一个字都不用改。
 */
export function unitYield(s: GameState, u: Unit): ResourceCost {
  if (underConstruction(u)) return {};
  const def = utype(s, u.type);
  // 产出看脚下那块地，而"脚下"是**它所在那张图**的那一格。
  // 现在月球上没有经济单位，但少这一层的话，以后往月面放农场就会按地球的地形结算。
  const tile = tileUnder(s, u);
  const out: ResourceCost = {};
  const add = (id: ResourceId, n: number | undefined): void => {
    if (!n) return;
    out[id] = (out[id] ?? 0) + n;
  };

  if (tile) {
    const byTerrain = def.yieldByTerrain?.[surfaceTerrain(tile)];
    if (byTerrain) {
      for (const [id, n] of Object.entries(byTerrain)) add(id, n);
    } else if (def.yield) {
      for (const [id, n] of Object.entries(def.yield)) add(id, n);
    }
    // 金币沿用老的两条：写了表就按表（站错地方就是 0），没写表才用固定值。
    // 地形产金表要走 `terrain-income` 能力（没挂能力 = 不产金）。
    const terrainIncome = terrainIncomeOf(def);
    if (terrainIncome) add(GOLD, terrainIncome[surfaceTerrain(tile)] ?? 0);
    else add(GOLD, def.income);
  } else if (def.yield) {
    for (const [id, n] of Object.entries(def.yield)) add(id, n);
  }

  const river = riverEconomy(s.config);
  const gold = out[GOLD] ?? 0;
  if (gold > 0) {
    // 相邻多格水域也只算一次。浅流、深水和桥下的河水同样计入。
    const nearWater = adjacentToWater(s, u.x, u.y, boardIdOf(u));
    if (river) out[GOLD] = campaignEconomyGold(s.config, def, gold) * (nearWater ? 2 : 1);
    else if (nearWater) add(GOLD, CONFIG.riverTradeBonus);
  }

  let yields = out;
  const inAttackRange = (attacker: Unit, target: Unit) => inUnitAttackRange(s, attacker, target);
  for (const e of activeExpansions(s)) {
    if (e.hooks.modifyYield) yields = e.hooks.modifyYield({ state: s, unit: u, yields, inAttackRange });
  }
  for (const e of activeExpansions(s)) {
    if (e.hooks.modifyYieldPost) yields = e.hooks.modifyYieldPost({ state: s, unit: u, yields, inAttackRange });
  }
  // 旧矿区规则先结算临水和扩展，再折半，最后单独加矿金。
  if (s.config.campaignV2 && !river && yields[GOLD]) {
    yields = { ...yields, [GOLD]: campaignEconomyGold(s.config, def, yields[GOLD]) };
  }
  if (s.mineSites && canWorkMine(s, u)) {
    for (const site of s.mineSites) {
      if (coversTile(s, u, site.x, site.y)) yields = { ...yields, [GOLD]: (yields[GOLD] ?? 0) + mineGold(s.config) };
    }
  }
  return cleanCost(yields);
}

/** 一个单位每回合产出多少**金币**（老接口，等价于 unitYield 的金币那一段） */
export function unitIncome(s: GameState, u: Unit): number {
  return unitYield(s, u)[GOLD] ?? 0;
}

/**
 * 经济单位**如果**站在 (x,y)，每回合能收多少。
 *
 * 给移动预览用：选中农民时，可达的每个格子都要印出"来这儿能收几金"。
 * 不动真身——只临时借用坐标算完就还，整个过程同步、无副作用。
 * (x,y) 必须是 reachableTiles 给出的可达格，落点合法性由调用方保证。
 */
export function unitIncomeAt(s: GameState, u: Unit, x: number, y: number): number {
  return unitYieldAt(s, u, x, y)[GOLD] ?? 0;
}

/** 金币和多资源落格预览共用实际的收益判定。扩展计算失败时也须还原棋子坐标。 */
export function unitYieldAt(s: GameState, u: Unit, x: number, y: number): ResourceCost {
  const ox = u.x;
  const oy = u.y;
  u.x = x;
  u.y = y;
  try {
    return unitYield(s, u);
  } finally {
    u.x = ox;
    u.y = oy;
  }
}

/** 以当前站位为准，进出矿区本身不发钱。空地和地面驻军上方的飞机都不占矿。 */
export function canWorkMine(s: GameState, u: Unit): boolean {
  const def = s.unitTypes[u.type];
  return !!def && boardIdOf(u) === EARTH && u.hp > 0 && def.category !== 'building' &&
    !isNaval(def) && def.move > 0 && !isAirborne(s, u);
}

export function mineOccupant(s: GameState, site: MineSite): Unit | undefined {
  return s.units.find(u => coversTile(s, u, site.x, site.y) && canWorkMine(s, u));
}

export function mineCount(s: GameState, p: PlayerId): number {
  if (!s.mineSites) return 0;
  return s.mineSites.filter(site => mineOccupant(s, site)?.owner === p).length;
}

/** 单城基础产金。无双的城只负责守备和休整，升级时代也不产金。 */
export function cityIncomeOf(s: GameState, city: City): number {
  if (!isActiveCity(city) || isMusou(s) || s.config.noIncome) return 0;
  const diverted = s.mineSites?.length && boardIdOf(city) === EARTH;
  return Math.max(0, eraDef(city.era).cityIncome - (diverted ? CITY_DIVERSION : 0));
}

/**
 * 这一方现在每回合能收多少（**全部资源**）。纯函数，不写状态。
 *
 * **没有"底薪"**（2026-11-16 删掉）。以前每方每回合先拿 20 金、与城无关，
 * 于是"没有城"也能攒钱——那让"无城对战"这种玩法在数据上说不通
 * （攒着钱却造不出兵，界面上一栏数字还在涨）。现在收入全部来自：
 * 城（按各自时代）、经济单位（按脚下地形）、扩展钩子。
 * 于是"没有城市 = 没有产出"成了一句话就能讲清的规则。
 *
 * 各时代 `cityIncome` 已经各自 +20 补回原来的底薪，**单城局的总收入没有变**；
 * 双城局每回合多 20（见 `DESIGN-CITYLESS-2026-11-16.md` 2.5）。
 *
 * 金币那一段仍然过一遍 modifyIncome 钩子（战争经济之类的老扩展读它），
 * 其它资源暂时没有钩子——它们本来就只在多资源扩展里出现，
 * 而那个扩展自己就是唯一的生产者。
 */
export function incomeResOf(s: GameState, p: PlayerId): ResourceCost {
  // 肉鸽模式：一分收入都没有，金币只能从战果来（见 MatchConfig.noIncome）
  if (s.config.noIncome === true) return {};
  const out: ResourceCost = {};
  const add = (id: ResourceId, n: number | undefined): void => {
    if (!n) return;
    out[id] = (out[id] ?? 0) + n;
  };
  for (const city of citiesOf(s, p)) add(GOLD, cityIncomeOf(s, city));
  for (const u of unitsOf(s, p)) {
    const yields = unitYield(s, u);
    for (const [id, n] of Object.entries(yields)) add(id, n);
  }
  let gold = out[GOLD] ?? 0;
  for (const e of activeExpansions(s)) {
    if (e.hooks.modifyIncome) gold = e.hooks.modifyIncome({ state: s, player: p, income: gold });
  }
  out[GOLD] = Math.max(0, gold);
  return cleanCost(out);
}

/**
 * 这一方现在每回合能收多少金。**纯函数，不写状态。**
 *
 * 单独抽出来是因为界面要拿它算"接下来几回合大概还有多少钱可花"。
 * 估算和真实结算必须同源——各写一遍的话，指挥官排计划时看到的数字
 * 早晚会和实际扣钱对不上，而这个模式的全部乐趣就是算这笔账。
 */
export function incomeOf(s: GameState, p: PlayerId): number {
  return incomeResOf(s, p)[GOLD] ?? 0;
}

/** 回合结束时给当前玩家结算收入：基础 + 每座城 + 每个经济单位按其所在地形 */
function settleIncome(s: GameState, p: PlayerId): ResourceCost {
  const income = incomeResOf(s, p);
  const player = s.players[p];
  for (const [id, n] of Object.entries(income)) addRes(player, id, n ?? 0);
  /* 记一笔「这一回合收入了多少金」（增量，不是存量）——困难要求「备战充足」看这个；
   * 放在加完钱之后、任何「结算后再动资源」的钩子（半衰期）之前，记的是挣到的数。 */
  const earned = income[GOLD] ?? 0;
  if (earned > 0) {
    const tally = (s.incomeTally ??= {});
    if (earned > (tally[p] ?? 0)) tally[p] = earned;
  }
  return income;
}

/**
 * 开局给先手补一次回合收入。
 *
 * 收入是在"结束回合、把回合交给对方"那一刻结算的（doEndTurn 里给 nextPlayer 结算）。
 * 所以后手 B 在自己还没动之前就已经拿到了第一回合的钱，而先手 A 要等到
 * 自己第一回合结束才拿——同一个"第一回合"，A 少了一次收入。
 *
 * 两边都拿，等于谁都没占便宜；这比"让 B 也别拿"更好，因为开局就有钱
 * 才能在第一回合做出有意义的选择（造第二个兵、升级、架桥）。
 */
export function grantOpeningIncome(s: GameState, first: PlayerId = 'A'): ResourceCost {
  // 发给**先手方**，不是写死的 A：两人局现在可以选谁先动（见 MatchConfig.firstSide）
  const income = settleIncome(s, first);
  const hasIncome = Object.keys(income).length > 0;
  const summary = !hasIncome && isMusou(s)
    ? '城市不产金'
    : `第一回合收入 ${hasIncome ? incomeLabel(income) : '没有收入'}`;
  pushLog(s, first, `开局结算：${summary}`);
  return income;
}

/**
 * 城市回血：有驻军、且城外没有敌人时，每回合恢复耐久。
 *
 * 为什么需要这条：城市被打到只剩几点耐久、你夺回来之后，它就一直是那几点。
 * 攻方只要留一支小队就能第二轮再摘下它 —— "占领"等于没占。
 * 加上回血之后，守住一座城变成一个需要投入兵力的动作：
 *   · 有驻军才回血 → 光占着不算，得留人
 *   · 城外有敌人就不回血 → 想拆掉对方城，就得先把它围起来
 * 这两条合起来，让"围城"从一个说法变成一个动作。
 */
function recoverCities(s: GameState, p: PlayerId): void {
  for (const city of citiesOf(s, p)) {
    if (city.hp >= city.maxHp) continue;
    const heal = cityRegenOf(s, city);
    if (heal <= 0) continue;
    city.hp = Math.min(city.maxHp, city.hp + heal);
  }
}

/**
 * 这座城市这一回合能回多少耐久。0 表示回不了血。
 *
 * 单独导出来，是因为界面要把它写明白（"驻军 1 · 每回合 +4"），
 * 而这些数字必须和规则完全同源，不能各算一遍。
 */
export function cityRegenOf(s: GameState, city: City): number {
  if (!isActiveCity(city)) return 0;
  const garrison = cityGarrison(s, city).length;
  if (garrison === 0) return 0;
  const board = boardIdOf(city);
  if (s.units.some((u) => u.hp > 0 && boardIdOf(u) === board &&
    !sameTeam(s, u.owner, city.owner) && distBetweenUnits(s, u, city) <= 1)) return 0;

  const bonus = Math.min(
    CONFIG.cityRegenCap - CONFIG.cityRegen,
    Math.max(0, garrison - 1) * CONFIG.cityRegenPerExtra,
  );
  let regen = CONFIG.cityRegen + bonus;
  for (const e of activeExpansions(s)) {
    if (e.hooks.modifyCityRegen) regen = e.hooks.modifyCityRegen({ state: s, city, regen });
  }
  return Math.max(0, regen);
}

/**
 * 这座城市升下一级要多少钱（算上扩展规则）；已封顶返回 null。
 *
 * 单独导出来，是因为界面、AI、规则三处都要问同一个问题，
 * 而扩展（血战）会让这个价随时间变——各算一遍一定会对不上。
 *
 * **封顶判定在钩子之前**：能不能升是规则（`eraCeilingOf`，取决于开没开
 * 「现代战争」），多少钱是扩展的事。反过来的话，「血战」那种
 * "照旧价目表收钱"的钩子会在封顶之后把 null 又变回一个价格，
 * 玩家就会看见一个点得动、点了却没反应的按钮。
 */
export function upgradeCostOf(s: GameState, city: City): number | null {
  /*
   * 判据全搬到 `core/era-routes.ts` 了：路线（升到哪一级）、封顶、费用钩子、
   * 额外条件，一处解析、三处（规则/界面/AI）共用。这里只保留老签名，
   * 免得十几个调用点跟着改。
   *
   * **条件不满足时仍然返回价钱**：界面上那颗按钮要能显示"要 200 金"，
   * 点下去再由 `doUpgrade` 报出 `requires` 给的原因——先报价再解释，
   * 比把按钮变灰、什么都不说清楚要好。
   */
  const target = upgradeTargetOf(s, city);
  return target ? target.cost : null;
}

/** 反应射击可以发生在对方的回合，但不能绕过施工、行动限制和充能次数。 */
function buildingShots(s: GameState, b: Unit): number {
  if (b.hp <= 0 || underConstruction(b) || !canAttack(b) || unitCommandBlock(s, b)) return 0;
  return attacksLeftOf(s, b);
}

/**
 * 一座带反应射击的建筑，把**这一回合剩下的攻击次数**打光。
 *
 * 以前那套是"守方在敌人接手回合时白打一轮"，和手动开火各算各的：一座塔
 * 在自己回合点一炮、敌人回合再白打一炮，一回合等于两次火力。现在改成
 * **反应射击**——敌人踏进射程的那一刻就打，打出去的发数从 `attacksLeft`
 * 里扣。于是"自己回合手动开过两发、敌人再进来"只剩其余几发：一回合总共
 * 还是那么几次，变的只是时机，从"挨完打才还手"变成"进门就打"。
 *
 * `focus` 是刚踏进射程的那个单位：先打它，它倒了还有余弹就按老规矩
 * （最近、血最少）转火。这条口径也说得通——塔的价值在"让冲得最快的那一个
 * 先死"，而不是把伤害均匀摊给所有人。
 *
 * 返回打出的总伤害。
 */
function buildingVolley(s: GameState, b: Unit, focus?: Unit): number {
  let shots = buildingShots(s, b);
  if (shots <= 0) return 0;
  const trace = actionTraces.get(s);
  const def = utype(s, b.type);

  let hits = 0;
  let totalDmg = 0;
  const hitNames = new Set<string>();
  const splashNames = new Set<string>();
  /**
   * 按"挨打的是谁家"分账：三人四人局里一座塔的射程可能同时覆盖两家，
   * 一条战报发给一边就成了漏报。
   */
  const byVictim = new Map<PlayerId, { names: Set<string>; dmg: number }>();
  const noteVictim = (u: Unit, dmg: number): void => {
    if (sameTeam(s, u.owner, b.owner)) return;
    const box = byVictim.get(u.owner) ?? { names: new Set<string>(), dmg: 0 };
    box.names.add(unitDisplayName(s, u));
    box.dmg += dmg;
    byVictim.set(u.owner, box);
  };

  // 每发重查焦点和备选目标。先用占地最近距离排掉远处的单位，再与手动攻击共用完整判定。
  const targetOf = (): Unit | null => {
    if (focus && s.units.includes(focus) && isAttackTarget(s, b, focus)) return focus;
    let best: Unit | null = null;
    let bestD = attackSearchRadius(s, b);
    for (const u of s.units) {
      const d = distBetweenUnits(s, b, u);
      if (d > bestD || !isAttackTarget(s, b, u)) continue;
      if (!best || d < bestD || (d === bestD && u.hp < best.hp)) {
        best = u;
        bestD = d;
      }
    }
    return best;
  };

  while (shots > 0) {
    const target = targetOf();
    if (!target) break;

    const dmg = computeDamage(s, b, target);
    // `kind: 'react'`：跑批按这个标签把反应射击的输出单独记一笔
    const primary = hurtUnit(s, target, dmg, { source: b, kind: 'react', sourceName: unitDisplayName(s, b) });
    if (trace) {
      recordVolley(trace, b, target, false);
      if (primary.victim !== target) recordVolley(trace, b, primary.victim, true);
    }
    totalDmg += dmg;
    hits += 1;
    shots -= 1;
    hitNames.add(unitDisplayName(s, target));
    noteVictim(target, dmg);

    /*
     * 战况烈度：这次反应射击（b 打的）覆盖到的格子 → 记给所有不是 b.owner 的席位
     * （2026-12-18 第 8 节 C6 的窗口模型：不再用 book 指定记到谁账上）。
     */
    noteStrikeHeat(
      s, b,
      { x: target.x, y: target.y, n: footprintOf(s, target) },
    );

    // 炮台/要塞也吃溅射：不然"炮"这种单位反应射击时反而比手动开炮弱
    const splashed = splashVictims(
      s, b,
      { x: target.x, y: target.y, n: footprintOf(s, target) },
      { excludeIds: [target.id] },
    );
    for (const v of splashed) {
      if (isCityUnit(v.unit)) {
        hurtCity(s, v.unit as unknown as City, v.dmg, b, 'splash');
        splashNames.add(cityName(v.unit as unknown as City));
        continue;
      }
      const hit = hurtUnit(s, v.unit, v.dmg, { source: b, kind: 'react', sourceName: unitDisplayName(s, b) });
      if (trace) recordVolley(trace, b, hit.victim, true);
      splashNames.add(unitDisplayName(s, v.unit));
      noteVictim(v.unit, v.dmg);
      if (v.unit.hp > 0) runSplashHooks(s, b, v.unit, v.dmg);
    }

    if (target.hp <= 0) {
      // 走完整死亡流程：删除 + 战报 + 沉船 + onDeath / onUnitKilled
      abilityApi.killUnit(s, target, b, `${unitDisplayName(s, target)} 被击毁`);
    }
    for (const v of splashed) {
      if (isCityUnit(v.unit)) continue; // 城走 hurtCity，killUnit 不认城市
      if (v.unit.hp > 0) continue;
      if (!s.units.some((u) => u.id === v.unit.id)) continue;
      abilityApi.killUnit(s, v.unit, b, `${unitDisplayName(s, v.unit)} 被炮火波及消灭`);
    }
  }

  // 打出去的发数留在单位身上，下个自己回合开始时由 resetUnitsFor 清掉
  b.attacksLeft = shots;
  if (hits === 0) return 0;

  const splashText = splashNames.size > 0 ? `，溅射 ${[...splashNames].join('、')}` : '';
  pushLog(
    s,
    b.owner,
    `${def.name} 反应射击${hits > 1 ? ` ${hits} 次` : ''}，对 ${[...hitNames].join('、')} 共造成 ${totalDmg} 点伤害${splashText}`,
  );
  // 挨打的一方也要有一条：不然防守方看到的是"我的兵凭空掉血"
  for (const [who, box] of byVictim) {
    pushLog(s, who, `${def.name} 对 ${[...box.names].join('、')} 开火，共造成 ${box.dmg} 点伤害`);
  }
  return totalDmg;
}

/**
 * 有单位**踏进射程**：射程内的敌方建筑立刻各打一轮。
 *
 * 触发点只有"落位"这一件事，所以走子、下船、空投、召唤、孵化、出生全都算——
 * 谁能绕开落地直接站到塔跟前，谁就白嫖了这座塔。
 *
 * ── 为什么按回合去重 ──────────────────────────────────────────────
 *
 * `reactedTurn` 记"这一回合已经触发过"。一个单位一回合只走一次，去重是为了
 * 让"走子时结算"和"动作后统一补扫"这两条路不会对同一个单位各开一轮火。
 *
 * ── 为什么要有深度上限 ────────────────────────────────────────────
 *
 * 反应射击会打死人，亡语可能又召唤一个，而召唤出来的新兵同样算"落位"。
 * 没有上限的话，一条链能在一步动作里打到底，回放都不好复现。给 6：
 * 正常局面根本到不了，真到了就说明有循环。
 */
let reactionDepth = 0;
const REACTION_MAX_DEPTH = 6;

export function reactionFireOn(s: GameState, unit: Unit): void {
  if (unit.hp <= 0 || !s.units.includes(unit)) return;
  if (unit.reactedTurn === s.turn) return;
  if (reactionDepth >= REACTION_MAX_DEPTH) return;
  unit.reactedTurn = s.turn;

  // 先按落位目标确定哪些塔能响应，避免盟军、隐匿或超距单位触发无关的转火。
  const expansions = activeExpansions(s);
  const foes = s.units.filter(
    (b) =>
      b.owner !== unit.owner &&
      hasFlagOn(s, b, 'reactionShot') &&
      b.hp > 0 &&
      !underConstruction(b) &&
      canAttack(b) &&
      distBetweenUnits(s, b, unit) <= attackSearchRadius(s, b, expansions) &&
      isAttackTarget(s, b, unit),
  );
  if (foes.length === 0) return;

  reactionDepth += 1;
  try {
    for (const b of foes) {
      if (!s.units.includes(b) || b.hp <= 0) continue;
      /*
       * 火力不因为"焦点死了"停下。
       *
       * 打头那一个被第一座塔解决掉之后，后面几座塔没有理由收枪——射程里
       * 还站着别人，而且那才是"集群冲锋"真正吃亏的地方：三座塔全对着
       * 同一个人开火，人一死剩下两座就白站一回合。现在每座塔各自挑
       * 自己射程内"最近、血最少"的目标（`focus` 没了自然退化成那个）。
       */
      buildingVolley(s, b, unit.hp > 0 && s.units.includes(unit) ? unit : undefined);
    }
  } finally {
    reactionDepth -= 1;
  }
  sweepDead(s);
}

/**
 * 回合开始时的"清场射击"：射程里已经站着敌人的建筑，先打一轮。
 *
 * 反应射击只认"落位"，可是敌人走过来挨了一炮之后如果**原地砍塔**，
 * 坐标不变，就再也不会触发——塔会被活活砍死而不还手。这一轮补的正是这个洞。
 *
 * 它不会让建筑多打：这一轮打掉的发数就是本回合的全部份额，剩下的要靠反应
 * 射击，而反应射击扣的是同一份 `attacksLeft`。所以"一回合 N 发"的规矩没变，
 * 变的只是"这 N 发一定会打出去，不会因为没人靠近就烂在手里"。
 */
function reactionVolleyAtTurnStart(s: GameState, owner: PlayerId): void {
  const buildings = s.units.filter(
    (u) => u.owner === owner && u.hp > 0 && hasFlagOn(s, u, 'reactionShot') && !underConstruction(u),
  );
  for (const b of buildings) {
    // 这一轮可能已经把塔自己打没了（连环爆），每座都重新确认一次
    if (!s.units.includes(b) || b.hp <= 0) continue;
    buildingVolley(s, b);
  }
  sweepDead(s);
}

/**
 * 动作结束后补扫一遍"落位"。
 *
 * 走子那条路在 `doMove` 里按"踩雷 → 反应射击 → 入驻废墟"的顺序单独结算了，
 * 这里负责其余所有会把单位放到新位置的动作：下船、空投、召唤、孵化、击退、
 * 以及各扩展自己搬人的技能。判据是"id 还在、坐标变了"，站着不动的不会误触。
 */
function reactionSweep(before: GameState, after: GameState): void {
  const was = new Map<string, string>();
  for (const u of before.units) was.set(u.id, `${boardIdOf(u)}:${u.x},${u.y}`);
  for (const u of [...after.units]) {
    const now = `${boardIdOf(u)}:${u.x},${u.y}`;
    if (was.get(u.id) === now) continue;
    reactionFireOn(after, u);
  }
}

/**
 * 工地成型的收尾：桥要在这时候才变成桥面。
 *
 * 建到一半的桥如果提前通车，陆军会从一座"还不存在"的桥上走过去，
 * 而画面上的工地看起来随时会塌——先绕路，建完再通，才说得通。
 */
function finishBuild(s: GameState, u: Unit): void {
  layUnitBridge(s, u);
  for (const e of activeExpansions(s)) e.hooks.onUnitBuilt?.({ state: s, unit: u });
}

/**
 * 施工进度：自己回合开始时，工地到账一波建造点数，够了就算建成。
 *
 * 放在"重置行动力"之后、"再生/休整"之前：这一回合刚建成的塔应该能开火。
 *
 * 点数而不是回合：到账量取决于建它的工兵（buildRate），所以"老兵带新兵"
 * 和"换个更强的工兵"在同一座塔上会读出不同的工期——这才是工兵差异的落点。
 */
function advanceConstruction(s: GameState, p: PlayerId): void {
  /*
   * 2026-12-30 建筑系统重构（光环方案）：
   *   · 新档的工地点数**不再在回合开始按工地自身 rate 涨**——改由工人的建造光环在
   *     **自己回合末**（`onTurnEnd` 能力钩子，见 `builder` 能力 → `hooks.buildPower`）往
   *     半径内每个工地加 `power`；工兵死了光环没了，工地自然停摆。
   *   · 这里只剩旧存档的兜底：老档工地还带 `buildRate`（数字）→ 按老法加；
   *     更老的只有 `buildLeft`（回合数）→ 每回合 −1。
   */
  for (const u of s.units) {
    if (u.owner !== p) continue;
    if (!underConstruction(u)) continue;
    if ((u.buildNeed ?? 0) > 0) {
      const legacyRate = (u as unknown as { buildRate?: number }).buildRate;
      if (typeof legacyRate !== 'number') continue;
      u.buildDone = (u.buildDone ?? 0) + Math.max(1, legacyRate);
      if ((u.buildDone ?? 0) >= (u.buildNeed ?? 0)) {
        delete u.buildDone;
        delete u.buildNeed;
        delete (u as unknown as { buildRate?: number }).buildRate;
        finishBuild(s, u);
      }
      continue;
    }
    // 旧存档：只有剩余回合数，按 1 点/回合往前推
    u.buildLeft = (u.buildLeft ?? 0) - 1;
    if (u.buildLeft <= 0) {
      delete u.buildLeft;
      finishBuild(s, u);
    }
  }
}

/**
 * 建造光环到账（2026-12-30）：`prevPlayer` 的每个带 `builder` 能力的活工人，
 * 给自己光环半径内（同图、同阵营）的每座在建工地加 `power` 点；够了就当场建成。
 *
 * 施工中的判定都走 `underConstruction`（同别处一条口径）。
 */
function applyBuildAuras(s: GameState, p: PlayerId): void {
  for (const w of [...s.units]) {
    if (w.owner !== p || w.hp <= 0) continue;
    const bp = buildPowerSpecOf(utype(s, w.type));
    if (!bp || bp.power <= 0) continue;
    for (const u of s.units) {
      if (u === w || u.owner !== p || u.hp <= 0) continue;
      if (!underConstruction(u)) continue;
      if (boardIdOf(u) !== boardIdOf(w)) continue;
      if (!coversAuraRadius(s, w, u, bp.radius)) continue;
      u.buildDone = (u.buildDone ?? 0) + bp.power;
      if ((u.buildDone ?? 0) >= (u.buildNeed ?? 0)) {
        delete u.buildDone;
        delete u.buildNeed;
        finishBuild(s, u);
      }
    }
  }
}

/**
 * 无双模式：站在自己城里的单位，回合开始回一点血（2026-12-11）。
 *
 * 放在 `resetUnitsFor` 里，是因为它就是"这一家新回合开始"的唯一入口
 * （正常交接和认输让位都走它）。另开一个循环会漏掉后者。
 *
 * 只治**兵**：建筑和墙不需要回血，城市本身也不是这个接口管的。
 */
function musouCityHeal(s: GameState, p: PlayerId): void {
  const pct = musouCityHealPct(s);
  if (pct <= 0 || !isMusouPlayer(s, p)) return;
  for (const u of s.units) {
    if (u.owner !== p) continue;
    const def = utype(s, u.type);
    if (def.category === 'building') continue;
    /* "在自己城里" = 站在自己没塌的城的格子上（城是 2×2，用距离 0 判） */
    const home = s.cities.some(
      (c) => c.owner === p && !c.ruined && boardIdOf(c) === boardIdOf(u) && distToCity(u, c) === 0,
    );
    if (!home) continue;
    const cap = maxHpOf(s, u);
    if (u.hp >= cap) continue;
    const heal = Math.max(1, Math.round((cap * pct) / 100));
    const before = u.hp;
    u.hp = Math.min(cap, u.hp + heal);
    if (u.hp > before) pushLog(s, p, `${def.name} 在城中休整，回复 ${u.hp - before} 点生命`);
  }
}

function resetUnitsFor(s: GameState, p: PlayerId): void {
  /* 先回血再重置行动：回血不该消耗任何行动力 */
  musouCityHeal(s, p);
  const resetOne = (u: Unit): void => {
    if (u.owner !== p) return;
    u.moved = false;
    u.acted = false;
    delete u.attacksLeft;
    delete u.moveSpent;
    // "这回合开过火"只在这一回合里有效。它是**扩展要用的标记**，
    // 所以放在 `custom`（核心给的通用口袋）里，不往 `Unit` 上加字段——
    // 核心只负责"记一个数、换回合抹掉"，怎么解释由扩展自己判。
    clearFiredTurn(u);
  };
  for (const u of s.units) resetOne(u);
  for (const entry of stowedEntries(s)) resetOne(entry.unit);
}

/**
 * 把一个"干净的回合"交到 `to` 手上：行动力、反击次数都归零重来。
 *
 * 抽出来是因为**交接有两条路**，而它们必须给出同一个结果：
 *   · `doEndTurn` —— 正常打完这一回合，轮到下一家；
 *   · `doSurrender` —— 一家退出，把它剩下的回合让给下一位。
 *
 * 第二条以前没走这一步，只把 `current` 改了个名字。后果是接手的那一家带着
 * **自己上回合用剩的** moved/acted 进场：顶栏写着"轮到你"，可点哪个兵都动不了，
 * 那是它上一轮留下的标记。反击次数同理会少一截（`countersLeft` 是防守时
 * 一个个扣掉的，只有"新回合"才清零）。
 */
function grantTurnTo(s: GameState, to: PlayerId): void {
  // 新回合开始，所有单位的反击次数重置（不分敌我：这是"每回合一次"的额度）
  for (const u of s.units) delete u.countersLeft;
  for (const entry of stowedEntries(s)) delete entry.unit.countersLeft;
  resetUnitsFor(s, to);
}

/**
 * 唯一的状态迁移入口。
 * 所有 UI 操作、AI、未来的联机请求，都必须走这里。
 */
/**
 * 把"我这一手"补到房间里的**最新**状态上（联机选卡的合并规则）。
 *
 * 联机 AB 同时禁用时，两边都会先在本机落一步再提交。后交的那一方一定被
 * 进度号挡回来——这不是冲突，是常态。挡回来之后**不能**直接覆盖房间：
 * 那会把对面刚提的那一步抹掉，两边从此各拿一份对方没有的名单互相等
 * （界面上就是"禁不动、选不动"）。正确做法是把手里这一步补到房间那份上，
 * 再用新的进度号重交。抽成纯函数是为了能有用例盯着这段协议。
 *
 * 补不进去（对面已经禁过、轮到别人选、这一格已经不是你的）就返回失败，
 * 调用方按"房间是权威"处理：退回房间那份，把出手权还给玩家。
 */
export function mergeDraftStep(
  remote: GameState,
  action: Action,
  actor: PlayerId,
): ActionResult {
  return applyAction(remote, action, actor);
}

/**
 * 这条指令是不是被"外力"挡住了（封印、眩晕、冰冻……）。
 *
 * 只问这几类**主动命令**：移动、攻击、攻城、放技能、建造、用设备。像"结束回合"
 * "上船"这种不该被一并封掉——被封印的单位总得还能放弃行动。
 *
 * 统一在动作分发之前挡一次，而不是在 doMove / doAttack 里各写一遍：
 * 漏掉一个入口就是"能走不能打"这种半封印的 bug，而且很难发现。
 */
function commandBlockedBy(s: GameState, action: Action): string | null {
  if (
    action.type !== 'MOVE' &&
    action.type !== 'ATTACK' &&
    action.type !== 'SIEGE' &&
    action.type !== 'HERO_SKILL' &&
    action.type !== 'BUILD' &&
    action.type !== 'USE_DEVICE' &&
    action.type !== 'UNIT_ACTION'
  ) {
    return null;
  }
  const unit = s.units.find((x) => x.id === action.unitId);
  return unit ? unitCommandBlock(s, unit) : null;
}

function unitCommandBlock(s: GameState, unit: Unit): string | null {
  for (const e of activeExpansions(s)) {
    const reason = e.hooks.canCommand?.({ state: s, unit });
    if (reason) return reason;
  }
  return null;
}

/* ===========================================================================
 * 关卡事件
 * ======================================================================== */

/**
 * 事件刷兵：不看钱、不看出兵点、不看编制，只看"这一格站不站得住"。
 *
 * 和沙盒的 `placeUnit` 是同一条判据（别人的城里不放兵 + 站得住），
 * 但**没有直接复用它**：`sandbox.ts` 反过来依赖 rules，rules 再去 import sandbox
 * 就成了环。两边各写一遍判断是这里唯一能接受的做法，所以下面这三条一旦要改，
 * 记得 `sandbox.placeUnit` 里也有一份。
 *
 * 返回失败原因（null = 成功）。
 */
function spawnFromEvent(s: GameState, owner: PlayerId, deployment: DeployUnit): string | null {
  const { type, x, y, built } = deployment;
  const def = s.unitTypes[type];
  if (!def) return `本局没有「${type}」这个兵种`;
  // 关卡事件只作用于地球那张图（`applyTerrainEvent` 同理），所以这里写死 EARTH
  if (!inBoundsOn(s, EARTH, x, y)) return '坐标在棋盘外';

  const placeable = (px: number, py: number): boolean => {
    if (!inBoundsOn(s, EARTH, px, py)) return false;
    const c = cityAt(s, px, py);
    if (c && c.owner !== owner) return false;
    return canStandAt(s, px, py, type, { bridging: built });
  };

  /*
   * 落点被占时**就近找空位**，而不是放弃。
   *
   * 内容作者写波次时，坐标是"大概位置"——上一波的人还没走、或者两波写了同一个点，
   * 兵就刷不出来，而这件事**只在战报里留一句**（"这一格站不住"），没人会去看。
   * 表现就是"我明明写了增援，游戏里一个都没有"。
   *
   * 先试正上方一格圈，再试两格；都找不到才放弃（那说明这一片真的挤满了）。
   */
  const spot = placeable(x, y) ? deployment : findNearbySpot(deployment, 2, placeable);
  if (!spot) return '这一格站不住，附近两格也没有空位';

  const spawned = makeDeployedUnit(s, owner, def, { ...deployment, x: spot.x, y: spot.y });
  applyChallengeUnitBuff(s, spawned);
  s.units.push(spawned);
  if (built && isBridgeDef(def)) finishDeployedBridge(s, spawned);
  return null;
}

/**
 * 一次动作里最多让多少条事件生效。防的是"写错的条件每次动作都成立"把一局刷爆。
 *
 * 2026-11-17 从 12 提到 32：`turn` 现在支持 `=` / `<`，被截断的事件**下一手
 * 不一定还成立**，所以不能再指望"留到下一手"兜底。同时超限不再是静默 break——
 * 打一条控制台日志，作者能查到"我写了 40 条，为什么只跑了 32 条"。
 */
const MAX_EVENTS_PER_ACTION = 32;

/**
 * 最多扫几遍。
 *
 * 事件之间可以靠 `fired` 引用串起来（A 触发后 B 才成立）。一遍扫完只看得到
 * **这一遍开头**的 fired，所以 A→B 需要第二遍、A→B→C 需要第三遍。
 * 3 遍够覆盖实际剧本；再多说明作者写出了环（校验那边会另外提示）。
 */
const MAX_EVENT_PASSES = 3;

/**
 * 跑一遍关卡事件表。
 *
 * ── 三件必须记住的事 ────────────────────────────────────────────────
 *
 * 1. **只读局面，不读外面的东西**。电脑试走会跑同一套结算，事件也会被演练；
 *    只读局面，演练结果才和真走一致（试完扔掉即可）。
 *
 * 2. **"发生过没有"记在 `s.levelState.fired` 里**，不放模块级变量。
 *    放程序里会被试走改乱，表现是"有时候事件不触发"，而且查不出来。
 *
 * 3. **差量只看 `prev → cur`**，事件自己刷出来的兵不参与判断。
 *    否则"在区域里刷一个兵"会立刻触发"有人进入区域"，自己点燃自己。
 *
 * 参数是"这一手之前"和"这一手之后"两份局面；`cur` 会被就地修改。
 */
export function runLevelEvents(prev: GameState, cur: GameState): void {
  const events = cur.config.level?.events;
  if (!events || events.length === 0) return;
  /*
   * 先把"还没触发的"挑出来，一条都没有就直接走人。
   *
   * 这条早退不是优化洁癖：电脑试走时**每一步**都会调用本函数，
   * 一局里绝大多数动作都不含"新事件"（该触发的早触发了）。不早退的话，
   * 下面那次差量比较要为每一步付一次钱——实测会把电脑想一手的耗时抬高一截。
   */
  const fired = new Set(cur.levelState?.fired ?? []);
  if (events.every((e) => e.repeat !== true && fired.has(e.id))) return;
  /*
   * 触发次数。
   *
   * 2026-12-04：老存档缺 `counts` 的情况由迁移器补（`save-migrate.ts` 的
   * `fillLevelEventCounts`——按 `fired` 补成 1）。这里只做本回合的增量，
   * 不再为"老存档可能没有"兜底：那种兜底会在每一步都被重复执行一次，
   * 而它只在读档那一刻才该发生。
   */
  const counts: Record<string, number> = { ...(cur.levelState?.counts ?? {}) };

  /*
   * 差量用 id 建表来算，不写 `filter + some`。
   *
   * 那种写法是 O(n²)：20 个兵就是 400 次比较，而它会被电脑试走的每一步调用。
   * 换成 Map/Set 之后是一次遍历，和兵数成正比。
   */
  const aliveById = new Map<string, Unit>();
  for (const u of cur.units) aliveById.set(u.id, u);
  /** 这一手没了的兵（可能不止一个：溅射、桥塌落水） */
  const died: Unit[] = [];
  /** 这一手挪过位置、且挪完活着的兵 */
  const moved: Array<{ id: string; owner: PlayerId; type: string; fromX: number; fromY: number; x: number; y: number }> = [];
  for (const u of prev.units) {
    const now = aliveById.get(u.id);
    if (!now) {
      died.push(u);
      continue;
    }
    if (now.x !== u.x || now.y !== u.y) {
      moved.push({ id: u.id, owner: u.owner, type: u.type, fromX: u.x, fromY: u.y, x: now.x, y: now.y });
    }
  }

  /*
   * 多遍扫描（2026-11-17）。
   *
   * 每一遍都用**这一遍开始时**的 fired 快照去判断，所以"谁写在前面"不影响结果：
   * A 在第一遍执行完，第二遍时引用 A 的 B 才看到它。
   * 同一批里执行过的事件（尤其是 `repeat`）记在 `executed` 里，不会因为多扫一遍
   * 而重复执行。
   */
  const executed = new Set<string>();
  let total = 0;
  let truncated = false;
  for (let pass = 0; pass < MAX_EVENT_PASSES; pass += 1) {
    const snapshot = new Set(fired);
    // 次数也取"这一遍开头"的：同一遍里 A 触发两次不会串成 2，和 fired 一个道理
    const snapshotCounts = { ...counts };
    let ranThisPass = 0;
    for (const ev of events) {
      if (total >= MAX_EVENTS_PER_ACTION) {
        truncated = true;
        break;
      }
      if (executed.has(ev.id)) continue;
      if (ev.repeat !== true && snapshot.has(ev.id)) continue;
      if (!eventMatches(ev.when, cur, died, moved, snapshot, snapshotCounts)) continue;

      fired.add(ev.id);
      counts[ev.id] = (counts[ev.id] ?? 0) + 1;
      executed.add(ev.id);
      ranThisPass += 1;
      total += 1;
      const triggerUnit = eventTriggerUnit(ev.when, cur, moved);
      for (const act of ev.do) runEventAction(cur, act, { died, moved, fired: snapshot, counts: snapshotCounts, triggerUnit });
    }
    if (ranThisPass === 0) break;
  }

  if (truncated) {
    console.warn(
      `[level] 一次动作触发了超过 ${MAX_EVENTS_PER_ACTION} 条事件，剩下的被截断：` +
        `这一关可能有条件写得过宽（每次都成立）。`,
    );
  }

  if (total > 0) {
    /*
     * 注意是 `{ ...cur.levelState, fired }`，不是 `{ fired }`。
     *
     * `levelState` 里还躺着 `hidden`（谁还没登场）。整块替换会把它抹掉——
     * 表现是"事件一触发，未登场的席位就被当成已登场"，而它既没城也没兵，
     * 立刻被判出局。
     */
    cur.levelState = { ...cur.levelState, fired: [...fired], counts };
    noteChallengeEvents(cur, executed);
  }
}

/** 数字和比较符的比较。`turn` 和「已经发生过几次」共用这一份 */
function cmpNum(a: number, op: '>=' | '<=' | '=' | '>' | '<' | undefined, b: number): boolean {
  if (op === '<=') return a <= b;
  if (op === '=') return a === b;
  if (op === '>') return a > b;
  if (op === '<') return a < b;
  return a >= b;
}

/**
 * **局势条件**单独评估（2026-12-15，关卡目标高亮提醒用）。
 *
 * `eventMatches` 需要「这一手」的上下文（died / moved / fired），界面层拿不到也不该造；
 * 而提醒只用得到**读当前局面**的那几种叶子：金币 `gold`、城时代 `cityEra`、城血 `cityHp`、
 * 无双峰值 `musouPeak`、困难项 `challenge`、场上无某兵 `noUnits`——外加 `all` / `any` / `not` 组合。
 * 带时间或边沿的叶子（turn / fired / enter / unitDied）在这里恒为 false（"不知道"就当不提醒）。
 *
 * 纯函数：只读 `s`，不写。界面（`levelGoalDisplay`）和规则共用这一把尺子。
 */
export function situationWhenHolds(s: GameState, when: import('./level.ts').LevelWhen): boolean {
  if ('all' in when) return when.all.every((w) => situationWhenHolds(s, w));
  if ('any' in when) return when.any.some((w) => situationWhenHolds(s, w));
  if ('not' in when) return !situationWhenHolds(s, when.not);
  if (when.kind === 'gold') return cmpNum(s.players[when.seat]?.gold ?? 0, when.op, when.value);
  if (when.kind === 'cityEra' || when.kind === 'cityHp') {
    const own = s.cities.filter((c) => c.owner === when.seat && !c.ruined);
    const actual = own.length === 0
      ? 0
      : when.kind === 'cityEra'
        ? Math.max(...own.map((c) => c.era))
        : Math.min(...own.map((c) => c.hp));
    return cmpNum(actual, when.op, when.value);
  }
  if (when.kind === 'musouPeak') return !!s.levelState?.musouPeak;
  if (when.kind === 'challenge') return isChallengeActive(s, when.id);
  if (when.kind === 'noUnits') {
    return !s.units.some((u) => u.owner === when.owner && baseUnitType(u.type) === when.type && u.hp > 0);
  }
  return false;
}

/** 区域触发与机关归属用同一判定。只点名兵种时，其他友军仍可自由通过。 */
function entersZone(
  when: Extract<import('./level.ts').LevelWhen, { kind: 'enter' }>,
  m: Omit<EventCtx['moved'][number], 'id'>,
): boolean {
  if (when.owner && m.owner !== when.owner) return false;
  if (when.type && baseUnitType(m.type) !== when.type) return false;
  const z = when.zone;
  const inside = (x: number, y: number) => x >= z.x0 && x <= z.x1 && y >= z.y0 && y <= z.y1;
  return !inside(m.fromX, m.fromY) && inside(m.x, m.y);
}

function eventMatches(
  when: import('./level.ts').LevelWhen,
  cur: GameState,
  died: Unit[],
  moved: Array<{ owner: PlayerId; type: string; fromX: number; fromY: number; x: number; y: number }>,
  fired: ReadonlySet<string>,
  counts: Readonly<Record<string, number>>,
): boolean {
  /*
   * 组合节点先展开。短路是有意的：`all` 里前面一条不成立就不再看后面——
   * 每一个叶子都是纯读，没有副作用，短路安全。
   */
  if ('all' in when) return when.all.every((w) => eventMatches(w, cur, died, moved, fired, counts));
  if ('any' in when) return when.any.some((w) => eventMatches(w, cur, died, moved, fired, counts));
  if ('not' in when) return !eventMatches(when.not, cur, died, moved, fired, counts);

  if (when.kind === 'fired') {
    const n = counts[when.id] ?? 0;
    // 不写 times ＝ "发生过就行"（老语义）
    if (when.times === undefined) return n > 0;
    return cmpNum(n, when.op, when.times);
  }

  /* 局势：这一方场上已经一个这种兵都不剩（"最后一个人倒下"用它） */
  if (when.kind === 'noUnits') {
    return !cur.units.some(
      (u) => u.owner === when.owner && baseUnitType(u.type) === when.type && u.hp > 0,
    );
  }
  if (when.kind === 'musouPeak') return !!cur.levelState?.musouPeak;
  /* 困难要求是否勾选：普通对局没有 `levelChallenges`，恒为 false */
  if (when.kind === 'challenge') {
    return isChallengeActive(cur, when.id);
  }
  if (when.kind === 'turn') {
    /*
     * 用 `>=` 而不是 `===`。
     *
     * 事件的意图是"到第 N 次行动时发生"，而不是"恰好第 N 次行动那一下发生"。
     * 用等号的话，一旦某次结算没有跑事件（比如动作被拒、或者扩展里某条路径
     * 直接改了局面），这一刻就永远错过了，而且不报错——作者只会觉得"事件没生效"。
     */
    // 清空一波后，空席会跳过行动。按轮预告的援军仍要在同一轮出现。
    return cmpNum(when.clock === 'round' ? cur.round ?? 1 : cur.turn, when.op, when.at);
  }
  if (when.kind === 'unitDied') {
    return died.some(
      (u) =>
        (!when.owner || u.owner === when.owner) &&
        (!when.type || baseUnitType(u.type) === when.type),
    );
  }
  /*
   * 局势条件（2026-11-17）：读的是**当前局面**，和边沿无关。
   * 城全没了按 0 算：`cityHp <= 0` 就是"城被打光了"，作者不用另写一条。
   */
  if (when.kind === 'cityEra' || when.kind === 'cityHp' || when.kind === 'gold') {
    let actual: number;
    if (when.kind === 'gold') {
      actual = cur.players[when.seat]?.gold ?? 0;
    } else {
      const own = cur.cities.filter((c) => c.owner === when.seat && !c.ruined);
      actual =
        own.length === 0
          ? 0
          : when.kind === 'cityEra'
            ? Math.max(...own.map((c) => c.era))
            : Math.min(...own.map((c) => c.hp));
    }
    return cmpNum(actual, when.op, when.value);
  }

  // enter：从区域外走进区域内（原本就在里面、只是挪了一格的不算"进入"）
  return when.kind === 'enter' && moved.some(m => entersZone(when, m));
}

/** 若事件由 enter 踩点触发，找回踩进区域的那名存活单位（供落石等机关结算击杀归属与赏金）。 */
function eventTriggerUnit(
  when: import('./level.ts').LevelWhen,
  cur: GameState,
  moved: Array<{ id: string; owner: PlayerId; type: string; fromX: number; fromY: number; x: number; y: number }>,
): Unit | undefined {
  if ('all' in when) {
    for (const w of when.all) {
      const hit = eventTriggerUnit(w, cur, moved);
      if (hit) return hit;
    }
    return undefined;
  }
  if ('any' in when) {
    for (const w of when.any) {
      const hit = eventTriggerUnit(w, cur, moved);
      if (hit) return hit;
    }
    return undefined;
  }
  if ('kind' in when && when.kind === 'enter') {
    const m = moved.find(item => entersZone(when, item));
    return m ? cur.units.find((u) => u.id === m.id && u.hp > 0) : undefined;
  }
  return undefined;
}

/** 分支条件要用的"这一手"上下文：和事件触发时是同一份 */
interface EventCtx {
  died: Unit[];
  moved: Array<{ id: string; owner: PlayerId; type: string; fromX: number; fromY: number; x: number; y: number }>;
  fired: ReadonlySet<string>;
  counts: Readonly<Record<string, number>>;
  triggerUnit?: Unit;
}

function runEventAction(s: GameState, act: import('./level.ts').LevelDo, ctx: EventCtx): void {
  if (act.kind === 'branch') {
    /*
     * 条件读**执行到这一步时**的 `s`（不是事件触发那一刻）：所以"先加钱再判断
     * 有没有钱"能工作。边沿条件用的是同一次动作的差量（`ctx`）。
     */
    const hit = eventMatches(act.when, s, ctx.died, ctx.moved, ctx.fired, ctx.counts);
    const list = hit ? act.then : (act.else ?? []);
    for (const sub of list) runEventAction(s, sub, ctx);
    return;
  }

  if (act.kind === 'win') {
    /*
     * 记在 `levelState.decided` 而不是直接写 `s.winner`：`applyAction` 结尾会用
     * `checkWinner` 重新赋一次 winner，直接写会被下一次判定覆盖掉。
     * 一局只认第一次（先判先赢）。
     */
    if (!s.levelState?.decided) {
      s.levelState = { ...s.levelState, fired: s.levelState?.fired ?? [], decided: act.seat };
      s.log.push({
        turn: s.turn,
        player: act.seat,
        text: `${s.players[act.seat]?.name ?? act.seat} 达成条件，这一局结束了。`,
        open: true,
        system: true,
      });
    }
    return;
  }
  if (act.kind === 'damage') {
    const z = act.zone;
    const x0 = Math.min(z.x0, z.x1);
    const x1 = Math.max(z.x0, z.x1);
    const y0 = Math.min(z.y0, z.y1);
    const y1 = Math.max(z.y0, z.y1);
    // 选区坐标属于关卡的地球图。占地和区域相交时，每段只命中一次。
    const inZone = (piece: BoardUnit): boolean => {
      if (piece.hp <= 0 || boardIdOf(piece) !== EARTH || (act.owner && piece.owner !== act.owner)) return false;
      const size = footprintOf(s, piece);
      return piece.x <= x1 && piece.x + size > x0 && piece.y <= y1 && piece.y + size > y0;
    };
    const rounds = act.times ?? 1;
    for (let round = 0; round < rounds; round += 1) {
      const victims = act.targets === 'cities' ? [] : s.units.filter(inZone);
      const cities = act.targets === 'cities' || act.targets === 'both'
        ? s.cities.filter((city) => isActiveCity(city) && inZone(city)) : [];
      if (victims.length === 0 && cities.length === 0) break;
      for (const u of victims) {
        if (u.hp <= 0) continue;
        const name = unitDisplayName(s, u);
        if (act.ignoreArmor) {
          hurtUnit(s, u, act.amount, { logText: `${name} 受到 ${act.amount} 点伤害`, kind: 'event' });
        } else {
          hurtPhysical(s, u, act.amount, { logText: `${name} 受到 ${act.amount} 点伤害` });
        }
        if (u.hp <= 0) {
          const killer = ctx.triggerUnit && !sameTeam(s, ctx.triggerUnit.owner, u.owner) ? ctx.triggerUnit : undefined;
          killUnit(s, u, killer, `${name} 被击毁`);
          // 记进这一手的差量：同一批里靠 `unitDied` 触发的其他事件能看到
          ctx.died.push(u);
        }
      }
      for (const city of cities) {
        const damage = act.amount - (act.ignoreArmor ? 0 : city.armor);
        hurtCity(s, city, damage, undefined, 'event');
      }
    }
    return;
  }
  if (act.kind === 'log') {
    /*
     * 只进战报、不挡屏（2026-12-06 取代 `say`）。
     *
     * 旁白写进战报，**公开**（`open`）——这一关发生的事双方都该看到。
     * `player` 只是给界面配色的占位：战报条目必须有这么个字段。
     *
     * 剧情别用这个：玩家正在操作时不会去看战报，整段剧情就这么漏了。
     * 剧情用 `card`。
     */
    s.log.push({ turn: s.turn, player: 'A', text: act.text, open: true, system: true });
    return;
  }
  if (act.kind === 'card') {
    /*
     * 弹卡（2026-12-05 步 3.8）。
     *
     * 引擎这一层**只做"把这条记下来 + 标记要弹"**，不负责弹——弹窗是界面的事，
     * 引擎连 DOM 都不认识。界面读战报时挑出 `card` 字段的新条目弹出来，
     * 点过之后自己在本地记一笔"看过了"（不进存档：换个设备重看一遍不算错）。
     */
    s.log.push({
      turn: s.turn, player: 'A', text: act.text, open: true, system: true,
      card: { ...(act.title ? { title: act.title } : {}), ...(act.highlight ? { highlight: act.highlight } : {}) },
    });
    /*
     * ── card 结束时要**自动再查一遍胜利条件**（2026-12-15 用户报）────────
     *
     * 用户原话：「貌似 card 事件会打断胜利条件检查，需要多移动一步才会弹出
     * 战报卡，让 card 动作结束的时候自动检查一遍胜利条件。」
     *
     * 背景：`applyAction` 的结尾是用 `checkWinner` 给 `result.state.winner`
     * **重新赋值**的（见文件尾 `result.state.winner = result.state.winner ??
     * checkWinner(result.state)`），而事件动作是在那**之后**才跑的——于是
     * 事件里判出的胜负（`card` 之后紧接着 / 同时成立的目标、`win` 动作）
     * 要等到下一手 `applyAction` 结束再查一次，才落到 `state.winner` 上。
     * 中间这一手玩家看到的还是"没打完"，得再动一步才弹战报卡。
     *
     * 现在 card 动作走完就自检一次：常规目标（`goals`）与事件 `win`
     * （`decided`）任一成立就把 `s.winner` 落定。只写不覆盖已定胜负；
     * 普通对局里没有 level 目标时 checkWinner 仍然返回 null（不会误判）。
     */
    if (!s.winner) {
      const decided = checkWinner(s);
      if (decided) s.winner = decided;
    }
    return;
  }
  if (act.kind === 'spawn') {
    for (const u of act.units) {
      const why = spawnFromEvent(s, act.owner, u);
      // 摆不上去就说一声：静默跳过会让作者以为"我明明写了"
      if (why) s.log.push({ turn: s.turn, player: 'A', text: `关卡刷兵：${why}（${u.type}）`, open: true, system: true });
    }
    return;
  }
  if (act.kind === 'addSeat') {
    /*
     * 关卡事件：中途加一个新席位（2026-12-18 第 2 步；第 4 步起城/时代/兵也在这里给）。
     * 包一层 try：重复加 / 座位满了就让事件失败但不炸整局——写一句战报说明。
     */
    try {
      const r = addSeat(s, {
        id: act.seat,
        ...(act.controller ? { controller: act.controller } : {}),
        ...(act.priority !== undefined ? { priority: act.priority } : {}),
        ...(act.team ? { team: act.team } : {}),
        ...(act.color ? { color: act.color } : {}),
        ...(act.city ? { city: act.city } : {}),
        ...(act.cityEra !== undefined ? { cityEra: act.cityEra } : {}),
        ...(act.units ? { units: act.units } : {}),
      });
      s.log.push({ turn: s.turn, player: 'A', text: `第 ${r.seat} 家加入了这一局`, open: true, system: true });
    } catch (err) {
      s.log.push({ turn: s.turn, player: 'A', text: `加入席位失败：${err instanceof Error ? err.message : String(err)}`, open: true, system: true });
    }
    return;
  }
  if (act.kind === 'aiControl') {
    /*
     * 把某席位交给 AI 托管 `turns` 个「该席位的回合」（2026-12-17，收容第 2 关）。
     * 写 `s.aiControl[seat] = true`（isAiSide 会读它 → main 的 runAiLoop 会自动走这一方）；
     * 倒计时记在 `s.aiAutoTurns[seat]`，该席位每完成一轮才扣 1，到 0 收回。
     */
    if (s.levelState?.historic?.waxAtHandover === undefined &&
        isPlayerSeatInChallenge(s, act.seat) &&
        activeChallengesOf(s).some(c => c.check?.kind === 'waxHandover')) {
      const waxAtHandover = s.units.filter(u => u.type === 'wax-effigy' && u.hp > 0).length;
      const ls = s.levelState ?? { fired: [] };
      s.levelState = { ...ls, historic: { ...ls.historic, waxAtHandover } };
    }
    s.aiControl = { ...(s.aiControl ?? {}), [act.seat]: true };
    s.aiAutoTurns = { ...(s.aiAutoTurns ?? {}), [act.seat]: act.turns };
    return;
  }
  if (act.kind === 'drop') {
    /* 2026-12-27：把物品摆到地上（通用关卡动作）。走 `state.drops`；`fromType: item:<id>` 的
     * 东西靠近时能捡（普通对局的拾取入口已能读它）。不归谁、不看钱、不看产线。 */
    s.drops = s.drops ?? [];
    for (const it of act.items) {
      s.drops.push({ x: it.x, y: it.y, fromType: `item:${it.id}` } as never);
    }
    return;
  }
  if (act.kind === 'claim') {
    /* 2026-12-27：关卡事件写「关键一步」（战报卡第 2 条）。同 key 只记第一次（先到先得）。 */
    const ls = s.levelState ?? (s.levelState = { fired: [] });
    if (!ls.claim) ls.claim = { key: act.key, turn: s.turn, text: act.text };
    return;
  }
  if (act.kind === 'terrain') {
    applyTerrainEvent(s, act);
    return;
  }
  if (act.kind === 'reveal') {
    revealZone(s, act.zone, act.turns);
    return;
  }
  if (act.kind === 'gold') {
    /*
     * 加减金币。**封底 0**：负数扣到 0 就停，不让某一席变成负债。
     * 变负会渗到 AI 的估值里（它会算"我这回合能造几个"），而"造不起"和
     * "倒欠钱"在规则上是同一件事，没必要让后者存在。
     */
    const p = s.players[act.seat];
    if (p) {
      const before = p.gold;
      p.gold = Math.max(0, p.gold + act.amount);
      const delta = p.gold - before;
      if (delta !== 0) {
        s.log.push({
          turn: s.turn,
          player: act.seat,
          text: `${p.name} ${delta > 0 ? `获得 ${delta}` : `失去 ${-delta}`} 金币`,
          open: true,
          system: true,
        });
      }
    }
    return;
  }
  if (act.kind === 'doctrine') {
    // 给这一席电脑换一句"怎么打"。下一手 AI 就按它来
    s.orderDirectives = {
      ...(s.orderDirectives ?? {}),
      [act.seat]: {
        strategy: act.strategy,
        ...(act.targetSeat ? { target: { seat: act.targetSeat } } : {}),
      },
    };
  }
}

/** 登场前可能已经建过城，接着现有的最大编号往后排。 */
function addCityFor(s: GameState, owner: PlayerId, point: MapPoint, eraOverride?: number): void {
  const size = citySizeOf(s);
  const { x, y } = clampCityInto(point, s, size);
  const era = deployedCityEra(
    point,
    eraOverride ?? s.config.level?.seats?.cityEra?.[owner],
    s.config.startEra,
    eraCeilingOf(s),
  );
  const maxSeq = s.cities.reduce((m, c) => Math.max(m, Number(String(c.id).replace(/\D/g, '')) || 0), 0);
  const id = `c${maxSeq + 1}`;
  s.cities.push(placeCityUnit(s, {
    id,
    x,
    y,
    size,
    owner,
    era,
  }));
}

/**
 * 改地形（事件用）。
 *
 * 三条兜底，对应设计文档第七章：
 *   1. **城格跳过**——城压在格子上，格子指向城，把城格改成水会得到一座悬空的城；
 *   2. **格上有兵就挤走**——挤到最近能站的空地；实在无处可去才没了（并说一声）；
 *      桥本身挤不走（它不会爬），地没了就是没了；
 *   3. **必须播报**——玩家记住的是"东边有座桥"，桥在他没看的时候没了，
 *      他不会觉得是剧情，他会觉得是 bug。
 *
 * **不拦截"把地图切成两块"**：那是一种合法设计（"断了桥才能守住"）。
 * 这一关能不能打通，是批量自检的事，不是引擎的事。
 */
/**
 * 点亮一片区域：这些格子此后一直可见（见 `GameState.revealed`），除非 `turns` 给了正数，
 * 那就只亮到 `until` 那个行动序号为止、到期重新没入迷雾。
 *
 * 不播报：作者会自己配一句 `say`，引擎再补一句"视野点亮了 N 格"只会把战报弄脏。
 * 重复点亮同一片是幂等的（Set 去重），所以可以放心放进 `repeat` 的事件里。
 */
function revealZone(
  s: GameState,
  zone: Extract<import('./level.ts').LevelDo, { kind: 'reveal' }>['zone'],
  turns = 1,
): void {
  /*
   * 亮到"第几轮"。
   *
   * 2026-12-18 第 8 节（C3）：`until = round + turns`（`s.round`，走完一圈才 +1）。
   * 以前是 `s.turn + turns`（行动序号）——两人局里 turns=1 正好覆盖一个完整轮次，
   * 3 人局只覆盖 1/3 轮。`reveal` 没有「谁的回合」可指（关卡事件），所以用「轮」：
   * 一轮对所有席位各走一手，节拍与两人局的「一整个轮次」等价。
   * 判定在各处都是 `until >= s.round`。
   */
  /*
   * 负数 = 一直亮（语义保持不变，2026-12-15 用户定：保持负数=永久点亮）。
   * 用一个大数而不是 `Infinity`：`Infinity` 存进 JSON 会变成 null，
   * 存档再读出来就成了"亮到 0"，反而全灭。999999 比任何一局的行动数都大。
   *
   * 「一直亮着的格子后期容易让人误解」是**关卡作者**的事（别在关卡里写负数，
   * 写一个有限的手数就行），不是把引擎能力砍掉。
   */
  const FOREVER = 999999;
  const until = turns < 0 ? FOREVER : (s.round ?? 1) + Math.max(1, Math.round(turns));
  // 同格取更晚的那个过期点；顺手把已经过期的清掉，别让状态无限长
  const keep = new Map<number, number>();
  for (const r of s.revealed ?? []) {
    if (r.until < (s.round ?? 1)) continue;
    keep.set(r.i, Math.max(keep.get(r.i) ?? 0, r.until));
  }
  let added = 0;
  for (let y = zone.y0; y <= zone.y1; y += 1) {
    for (let x = zone.x0; x <= zone.x1; x += 1) {
      // 「点亮」只记地球（见 `GameState.revealed` 的注释），所以格号也按地球算
      if (!inBoundsOn(s, EARTH, x, y)) continue;
      const i = idxOn(s, EARTH, x, y);
      const prev = keep.get(i);
      if (prev !== undefined && prev >= until) continue;
      if (prev === undefined) added += 1;
      keep.set(i, until);
    }
  }
  if (added === 0 && keep.size === (s.revealed ?? []).length) return;
  s.revealed = [...keep].map(([i, at]) => ({ i, until: at }));
}

/** 地貌改变和桥塌共用落水、搁浅及撤到邻近空地的结算。 */
function settleTerrainOccupants(
  s: GameState,
  id: BoardId,
  changed: ReadonlySet<number>,
  say: (u: Unit, text: string) => void,
): void {
  const board = boardState(s, id);
  const view = id === EARTH && s.boards
    ? { ...board, units: s.units.filter((u) => boardIdOf(u) === id) }
    : board;
  const gone = new Set<string>();

  for (const u of view.units) {
    if (isAirborne(s, u)) continue;
    const affected = tilesOfUnit(view, u).filter(({ x, y }) => inBoundsOn(s, id, x, y) && changed.has(idxOn(s, id, x, y)));
    if (affected.length === 0) continue;

    const def = utype(s, u.type);
    if (canStandAt(view, u.x, u.y, u.type, { ignoreUnits: true, moving: u })) {
      delete u.stranded;
      continue;
    }
    if (isNaval(def)) {
      if (!u.stranded) say(u, `${def.name}搁浅了`);
      u.stranded = true;
      continue;
    }
    if (isBridgeDef(def)) {
      gone.add(u.id);
      say(u, `${def.name}塌了`);
      continue;
    }

    const terrain = affected.map(({ x, y }) => tileAtOn(s, id, x, y)?.terrain);
    const deep = terrain.includes('deep');
    const flooded = deep || terrain.includes('water');
    if (flooded && !drownUnit(s, u, deep)) {
      gone.add(u.id);
      continue;
    }
    const spot = freeSpotWithin(view, u, u.type, 6, { moving: u });
    if (spot) {
      u.x = spot.x;
      u.y = spot.y;
      say(u, `${def.name}${flooded ? '被冲上岸' : '被挤到'} (${spot.x}, ${spot.y})`);
    } else {
      gone.add(u.id);
      say(u, `${def.name}${flooded ? '没能上岸' : '无处可退，没了'}`);
    }
  }
  if (gone.size > 0) s.units = s.units.filter((u) => !gone.has(u.id));
}

function applyTerrainEvent(s: GameState, act: Extract<import('./level.ts').LevelDo, { kind: 'terrain' }>): void {
  const say = (text: string): void => {
    s.log.push({ turn: s.turn, player: 'A', text, open: true, system: true });
  };

  const cells = new Set<number>();
  const changed = new Set<number>();
  const washedOut = new Set<string>();
  for (let y = act.zone.y0; y <= act.zone.y1; y += 1) {
    for (let x = act.zone.x0; x <= act.zone.x1; x += 1) {
      // 关卡事件（`LevelDo` 的 terrain）只作用地球那张图，坐标就是地球坐标
      const tile = tileAtOn(s, EARTH, x, y);
      if (!tile || tile.cityId || (act.only && !act.only.includes(tile.terrain as never))) continue;

      const i = idxOn(s, EARTH, x, y);
      const bridge = bridgeAt(tile);
      // 2026-12-22「异常场」：关卡事件改地形也问一句
      if (terrainChangeVeto(s, EARTH, x, y, act.to)) continue;
      const next: Tile = { ...tile, terrain: act.to };
      if (bridge && act.to === 'deep') {
        if (bridge.source === 'unit') washedOut.add(bridge.unitId);
        delete next.bridge;
      } else if (tile.terrain === act.to) continue;

      setBoardTile(s, i, next);
      changed.add(i);
      if (!bridge || act.to === 'deep') cells.add(i);
    }
  }
  if (washedOut.size > 0) s.units = s.units.filter((u) => !washedOut.has(u.id));
  if (changed.size === 0) return;
  if (cells.size > 0) say(`地形变了：${cells.size} 格成为${terrainNameOf(act.to)}`);
  settleTerrainOccupants(s, EARTH, changed, (_u, text) => say(text));
  if (cells.size === 0) return;

  // 地形影响视野（高地看得远），改完要重新算一遍雾
  refreshMemory(s);

  /*
   * 记下"这一手改了哪几格"，让界面闪一下。
   *
   * 播报是写给"读战报的人"的，闪烁是写给"正盯着棋盘的人"的——同一件事要两种交代：
   * 桥在他没留意的时候没了，他不一定会去翻战报，但一定会觉得画面出错了。
   */
  s.levelState = {
    ...(s.levelState ?? { fired: [] }),
    terrain: {
      seq: (s.levelState?.terrain?.seq ?? 0) + 1,
      cells: [...cells],
    },
  };
}

export function simulateCombat(s: GameState, action: Extract<Action, { type: 'ATTACK' | 'SIEGE' }>, trace?: ActionTrace): ActionResult {
  const ledger = damageLedger;
  damageLedger = null;
  try {
    return applyAction({
      ...s,
      config: {
        ...s.config,
        level: s.config.level ? { ...s.config.level, events: [] } : undefined,
      },
    }, action, undefined, trace);
  } finally {
    damageLedger = ledger;
  }
}

export function applyAction(s: GameState, action: Action, actor?: PlayerId, trace?: ActionTrace): ActionResult {
  return applyActionRaw(s, action, actor, trace);
}

/**
 * 心智扭曲：**让一个单位在别人的操控下做一个引擎动作**（``applyAction`` 的同一套流程）。
 *
 * 心智扭曲 = 「一次动作，只是源头和执行者不同」——所以**必须走
 * `applyAction` 的完整流程**（踩雷、反应射击、进废墟、onUnitStep、地形钩子、moved…
 * 全都在）。自己重写一套（旧的 `forcedWalk`）会把这些全漏掉，是 bug。
 *
 * 和 `applyAction` 的区别只有三点：
 *   · 先把 `s.actCtx` 设成「源头 = `source`（`sourceAbility` 是它的能力）」——动作里
 *     `isMindTwisted` 读得到；
 *   · 先过目标的「心灵坚壁」（`askMindGate`）——被否决就不做（返回 `{ ok:false }`）；
 *   · 做成功了通知 `notifyMindApplied`（孽蜥心灵坚壁翻倍）。
 *
 * **不过 `askDisplaceGate`**（空间抗性）：用户定「空间抗性不挡心智扭曲，心灵坚壁才挡」。
 * `applyAction` 的 MOVE 路径本来就不调 `askDisplaceGate`（那是旧 `forcedWalk` 的错）。
 */
export function applyMindAction(
  s: GameState,
  action: Action,
  mind: { source?: Unit; sourceAbility?: string },
): ActionResult {
  const unit = s.units.find((u) => u.id === (action as { unitId?: string }).unitId);
  if (!unit) return { ok: false, reason: '单位不存在' };
  /* 心灵坚壁（diffMind）：源头是哪条能力、深度多少，由目标身上的能力自己判 */
  if (askMindGate({ state: s, target: unit, source: mind.source, sourceAbility: mind.sourceAbility }) === true) {
    return { ok: false, reason: '被目标的心灵坚壁挡住' };
  }
  const r = applyActionRaw(s, action, s.current, undefined, mind);
  if (!r.ok) return r;
  /*
   * `applyActionRaw` 会克隆出一份**新 state** 返回；但心智动作的调用方（`onTurnStart` 之类）
   * 手里拿的是原 `s` 的引用，后面还要接着用它（地形钩子、marks…）。所以这里把新 state
   * **写回原引用**（字段全量替换），返回的也是同一个 `s`——调用方不用接新引用。
   */
  replaceStateInPlace(s, r.state);
  /* 心智扭曲真的生效了（没被心灵坚壁挡下）→ 通知目标（心灵坚壁翻倍） */
  notifyMindApplied({ state: s, target: unit, source: mind.source, sourceAbility: mind.sourceAbility });
  return { ...r, state: s };
}

/**
 * 把 `next` 的字段整体写回 `s`（保持 `s` 的引用不变），**并把 unit 对象也「就地」保留**：
 * 调用方手里常拿着 `u` / `victim` 这些旧对象引用——如果只 `Object.assign(s, next)`，
 * 它们会指向旧数据（被克隆的新 unit 对象取代了），后面读到的是过期值。
 * 所以：同 id 的单位把 next 的字段写回旧对象、旧数组仍用着；新增的 push、删掉的移走。
 */
function replaceStateInPlace(s: GameState, next: GameState): void {
  const oldUnits = s.units;
  const nextById = new Map(next.units.map((u) => [u.id, u]));
  /* 1) 旧 unit 对象就地更新；不存在于 next 的移出去 */
  const kept: Unit[] = [];
  for (const ou of oldUnits) {
    const nu = nextById.get(ou.id);
    if (!nu) continue;
    /* 先清掉旧对象上 next 没有的键（保留对象身份） */
    for (const k of Object.keys(ou)) {
      if (!(k in nu)) delete (ou as unknown as Record<string, unknown>)[k];
    }
    Object.assign(ou, nu);
    kept.push(ou);
  }
  /* 2) next 里的新单位（不在旧数组里的）追加 */
  const oldIds = new Set(oldUnits.map((u) => u.id));
  for (const nu of next.units) {
    if (!oldIds.has(nu.id)) kept.push(nu);
  }
  /* 3) 其余字段整体替换（unit 数组换成 kept） */
  for (const k of Object.keys(s)) {
    if (!(k in next)) delete (s as unknown as Record<string, unknown>)[k];
  }
  Object.assign(s, next);
  s.units = kept;
}

/**
 * AI 替「收容物/单兵 AI」单位执行它自己单兵 AI 要来的动作（2026-12-17）。
 *
 * 2026-12-19：`uncontrolled`（不受玩家控制）这套删掉后，收容物各自有独立席位
 * （`@statue` 等，controller=ai），玩家本来就不能指挥它们——不再需要单独的入口。
 * 这个函数保留成 `applyAction(s, action, s.current)` 的别名（AI 主循环仍走它）。
 */
export function applyUnitAiAction(s: GameState, action: Action, trace?: ActionTrace): ActionResult {
  return applyActionRaw(s, action, s.current, trace);
}

/** 内部入口：动作分发（`applyAction` 与 `applyUnitAiAction` 都走这里） */
/**
 * 记下「某种地形的历史最高格数」（2026-12-30，C-4 的 `terrainMax` 判据用）。
 *
 * 只在勾了带 `terrainMax` 判据的挑战时记（没有挑战的局一行都不跑，零开销）。
 * 数的是**地球**那张图（`s.tiles`）——关卡事件和献祭池扩散都只作用地球。
 */
function recordTerrainPeaks(s: GameState): void {
  const checks = (s.config.levelChallenges ?? []).length > 0
    ? (s.config.level?.challenges ?? []).filter((c) => c.check?.kind === 'terrainMax')
    : [];
  if (checks.length === 0) return;
  const want = new Set<string>();
  for (const c of checks) {
    const k = c.check as { kind: 'terrainMax'; terrain: string };
    if (s.config.levelChallenges!.includes(c.id)) want.add(k.terrain);
  }
  if (want.size === 0) return;
  const counts: Record<string, number> = {};
  for (const t of boardOf(s, EARTH).tiles) {
    if (t && want.has(t.terrain)) counts[t.terrain] = (counts[t.terrain] ?? 0) + 1;
  }
  const ls = s.levelState ?? (s.levelState = { fired: [] });
  const prev = ls.historic?.terrainPeak ?? {};
  const next = { ...prev };
  for (const [terr, n] of Object.entries(counts)) {
    if (n > (next[terr] ?? 0)) next[terr] = n;
  }
  if (Object.keys(next).length > 0 && JSON.stringify(next) !== JSON.stringify(prev)) {
    s.levelState = { ...ls, historic: { ...ls.historic, terrainPeak: next } };
  }
}

/**
 * 记下「某些兵种的历史最高在场数」（2027-01-02，C-6「种群控制」`unitMax` 判据用）。
 *
 * 只在勾了带 `unitMax` 判据的挑战时记（别的局一行都不跑）；数的是场上活着的单位（`hp > 0`），
 * 按原始兵种（`baseUnitType`，关卡/肉鸽变体后缀先剥掉）。
 */
function recordUnitPeaks(s: GameState): void {
  const checks = (s.config.levelChallenges ?? []).length > 0
    ? (s.config.level?.challenges ?? []).filter((c) => c.check?.kind === 'unitMax')
    : [];
  if (checks.length === 0) return;
  const want = new Set<string>();
  for (const c of checks) {
    const k = c.check as { kind: 'unitMax'; types: string[] };
    if (s.config.levelChallenges!.includes(c.id)) for (const t of k.types ?? []) want.add(baseUnitType(t));
  }
  if (want.size === 0) return;
  const counts: Record<string, number> = {};
  for (const u of s.units) {
    if (u.hp <= 0) continue;
    const t = baseUnitType(u.type);
    if (want.has(t)) counts[t] = (counts[t] ?? 0) + 1;
  }
  const ls = s.levelState ?? (s.levelState = { fired: [] });
  const prev = ls.historic?.unitPeak ?? {};
  const next = { ...prev };
  for (const [t, n] of Object.entries(counts)) {
    if (n > (next[t] ?? 0)) next[t] = n;
  }
  if (Object.keys(next).length > 0 && JSON.stringify(next) !== JSON.stringify(prev)) {
    s.levelState = { ...ls, historic: { ...ls.historic, unitPeak: next } };
  }
}

function applyActionRaw(
  s: GameState,
  action: Action,
  actor?: PlayerId,
  trace?: ActionTrace,
  /** 心智扭曲入口（`applyMindAction`）带来的源头：会把 `next.actCtx` 设成它 */
  mind?: { source?: Unit; sourceAbility?: string },
): ActionResult {
  if (trace) {
    delete trace.weapon;
    delete trace.countered;
    delete trace.volleys;
  }
  if (s.winner) return { ok: false, reason: '对局已结束' };

  const by = actor ?? s.current;

  /*
   * 选卡模式：开局这一段走的是另一套状态机。
   *
   * 两个方向都要挡：
   *   1. 选卡动作 → 直接交给 draft.applyDraftAction（它不管 `s.current`，
   *      因为禁用期是双方同时进行的）；
   *   2. 普通动作 → 选卡没打完一律拒掉。不挡的话玩家能在 BP 期间就开始
   *      造兵走子，那这一局的名单就成了装饰。
   */
  if (
    action.type === 'DRAFT_START' ||
    action.type === 'DRAFT_SKIP' ||
    action.type === 'DRAFT_BAN' ||
    action.type === 'DRAFT_PICK' ||
    action.type === 'DRAFT_TIMEOUT'
  ) {
    const staged = migrateRuins(migrateBridges(cloneActionState(s)));
    return applyDraftAction(staged, action, by);
  }
  if (draftInProgress(s)) {
    return { ok: false, reason: '先完成选卡，然后才轮到走棋' };
  }
  if (by !== s.current) return { ok: false, reason: '还没轮到你行动' };

  const next = migrateRuins(migrateBridges(cloneActionState(s)));
  // 每次 applyAction = 一个「动作」，动作上下文默认清空（发出者与源头都是这步的单位自己；
  // 只有当某个入口显式设了 actCtx 才算「源头不是它自己」= 心智扭曲）。见 `GameState.actCtx`。
  delete next.actCtx;
  /* 心智扭曲入口：源头 ≠ 执行者 —— 把源头记进 actCtx（放到 delete 之后，
   * 否则会被清掉）。`isMindTwisted` 与「心智畸形」相关钩子都读这个。 */
  if (mind?.source) {
    next.actCtx = {
      actorUnitId: (action as { unitId?: string }).unitId,
      originUnitId: mind.source.id,
      originAbility: mind.sourceAbility,
    };
  }
  // 招魂要读"本回合谁没了"，所以每一个动作前后各数一次人头（见 recordDeaths）
  const rosterBefore = rosterOf(next);

  const blocked = commandBlockedBy(next, action);
  if (blocked) return { ok: false, reason: blocked };
  if (trace) actionTraces.set(next, trace);

  const result: ActionResult = (() => {
    switch (action.type) {
      // 选卡动作在上面就被分流走了，类型在这里已经被排除，不用也不该再列分支
      case 'MOVE':
        return doMove(next, action.unitId, action.x, action.y);
      case 'REBUILD':
        return doRebuild(next, action.unitId, action.cityId);
      case 'EVOLVE': {
        /* 无双模式：花钱沿进化链升级。日志在这里写，musou 模块只管改状态 */
        const before = next.units.find((u) => u.id === action.unitId);
        const fromType = before?.type;
        // 已经开火再换型，不能把多射兵种的余弹带给单射兵种，也不补发新次数。
        // 只对新进化树结算，历史回放保留原来的行动顺序。
        const spent = usesEvolutionTree(next) && before?.attacksLeft !== undefined
          ? Math.max(0, attacksPerTurn(next, before) - before.attacksLeft) : 0;
        const evolved = doEvolve(next, action.unitId, action.toType, musouEvolutionRestriction);
        if (evolved.ok && fromType) {
          if (spent > 0 && before?.attacksLeft !== undefined) {
            before.attacksLeft = Math.min(before.attacksLeft, Math.max(0, attacksPerTurn(next, before) - spent));
            if (before.attacksLeft === 0) before.acted = true;
          }
          const toName = next.unitTypes[action.toType]?.name ?? action.toType;
          pushLog(next, by, `${utype(next, fromType).name} 进化成了 ${toName}`, true);
          for (const { city, era } of musouCityUpgrades(next, by, action.toType)) {
            applyCityUpgrade(next, city, era, true);
          }
        }
        return evolved;
      }
      case 'ATTACK':
      case 'SIEGE': {
        /*
         * 目标格必须**看得见**（2026-11-21）。
         *
         * 原来这条只靠界面挡：迷雾一关，玩家和 AI 都能打视野外。
         * 现在规则层自己判——`state.fog` 只是显示偏好，不再决定打击范围。
         */
        const shooter = next.units.find((u) => u.id === action.unitId);
        if (shooter && action.x !== undefined && action.y !== undefined) {
          if (!canSeeTile(next, shooter.owner, action.x, action.y, boardIdOf(shooter))) {
            return { ok: false, reason: '看不见那个位置（视野外）' };
          }
        }
        if (!shooter) return { ok: false, reason: '单位不存在' };
        const target = combatTargetOf(next, action);
        if (!target) {
          const neutral = bridgeCombatTarget(next, shooter, action);
          if (neutral) return doAttack(next, shooter, neutral.target, action.x, action.y, action.weapon, neutral.bridge);
        }
        if (!target) return { ok: false, reason: action.type === 'SIEGE' ? '城市不存在' : '目标不存在' };
        return isCityUnit(target)
          ? doSiege(next, shooter, target, action.x, action.y, action.weapon)
          : doAttack(next, shooter, target, action.x, action.y, action.weapon);
      }
      case 'RECRUIT':
        return doRecruit(
          next,
          action.cityId,
          action.unitId,
          action.unitType,
          typeof action.x === 'number' && typeof action.y === 'number'
            ? { x: action.x, y: action.y }
            : undefined,
        );
      case 'BUILD':
        return doBuild(next, action.unitId, action.unitType, action.x, action.y);
      // 装甲装配 / 拆卸：判定与结算都在 core/armor.ts，这里只做转发。
      // 它们直接改 next，所以成功时要自己把 state 包回来。
      case 'MOUNT': {
        // 上帝模式：免费装配、不吃回合（见 canMount 的说明）
        // 上帝模式「装拆免费」读 config.god.freeMount（G3，2026-12-14；不再读 godMode）
        const r = doMount(next, action.unitId, action.moduleId, { free: godFreeMount(next) });
        return r.ok ? { ok: true, state: next } : { ok: false, reason: r.reason };
      }
      case 'UNMOUNT': {
        const r = doUnmount(next, action.unitId, action.moduleId, { free: godFreeMount(next) });
        return r.ok ? { ok: true, state: next } : { ok: false, reason: r.reason };
      }
      // 设备与整备（P5）。判定与效果都在 core/armor.ts，这里只转发。
      case 'USE_DEVICE': {
        const r = doUseDevice(next, action.unitId, action.deviceId, {
          x: action.x,
          y: action.y,
          targetId: action.targetId,
        });
        return r.ok ? { ok: true, state: next } : { ok: false, reason: r.reason };
      }
      case 'RECHARGE': {
        const r = doRecharge(next, action.unitId);
        return r.ok ? { ok: true, state: next } : { ok: false, reason: r.reason };
      }
      // 航母甲板：起飞与回收。
      // 回收以前是回合开始自动做的，和「自动放飞」撞成死循环（飞机永远出不了
      // 母舰旁边那一格），现在改成玩家动作；判定仍归空军扩展那份实现。
      case 'LAUNCH': {
        const carrier = unitById(next, action.unitId);
        const ops = airwingOps();
        if (!carrier) return { ok: false, reason: '没有这艘船' };
        if (!ops?.launch) return { ok: false, reason: '这一局没有接入舰载航空兵' };
        const plane = deckOf(carrier)[0];
        if (!plane) return { ok: false, reason: '甲板是空的' };
        const r = ops.launch({ state: next, carrier, plane });
        return r.ok ? { ok: true, state: next } : { ok: false, reason: r.reason };
      }
      case 'RECOVER': {
        const carrier = unitById(next, action.unitId);
        const plane = unitById(next, action.planeId);
        const ops = airwingOps();
        if (!carrier || !plane) return { ok: false, reason: '找不到船或飞机' };
        if (!ops?.recover) return { ok: false, reason: '这一局没有接入舰载航空兵' };
        const r = ops.recover({ state: next, carrier, plane });
        return r.ok ? { ok: true, state: next } : { ok: false, reason: r.reason };
      }
      case 'LOAD':
        return doLoad(next, action.unitId, action.cargoId);
      case 'UNLOAD':
        return doUnload(next, action.unitId, action.cargoId, action.x, action.y);
      case 'UPGRADE':
        return doUpgrade(next, action.cityId);
      case 'SET_ORDERS':
        return doSetOrders(next, action.queue, action.sites);
      case 'SET_DIRECTIVE':
        return doSetDirective(next, action.directive);
      case 'PLAN_COMMIT':
        return doPlanCommit(next);
      case 'PLAN_END':
        return doPlanEnd(next);
      case 'DISBAND':
        return doDisband(next, action.unitId);
      case 'HERO_SKILL':
        return castSkill(next, action.unitId, action.skillId, action.targetX, action.targetY, action.input, action.targetBoard as BoardId | undefined);
      case 'UNIT_ACTION':
        return doUnitAction(next, action.unitId, action.actionId, action.targetIds);
      case 'PLACE_EGG':
        return doPlaceEgg(next, action.x, action.y);
      case 'SURRENDER':
        return doSurrender(next);
      case 'TOGGLE_RULE':
        return doToggleRule(next, action.ruleId, action.on, by);
      case 'END_TURN':
        return doEndTurn(next);
    }
  })();

  if (result.ok) {
    const completedBridges = settleCompletedBridges(result.state);
    for (const id of completedBridges) rosterBefore.delete(id);
    /*
     * 反应射击补扫：走子那条路已经在 doMove 里按"踩雷 → 反应射击 → 入驻"
     * 结算过了（`reactedTurn` 会把它挡在门外），这里管其余所有"把单位放到
     * 新位置"的动作——下船、空投、召唤、孵化、击退、扩展技能搬人。
     *
     * 必须在 recordDeaths 之前：被打死的要算进这一手的战损，
     * 否则招魂读不到"本回合谁没了"，战报上也会少一截。
     */
    reactionSweep(s, result.state);
    syncBridges(result.state);
    // 放在 syncBridges 之后：桥塌落水也算"这一下没的"，早写就漏掉那一批
    const combatDefeats = recordDeaths(result.state, rosterBefore, action);
    if (combatDefeats) result.combatDefeats = combatDefeats;
    result.state.winner = result.state.winner ?? checkWinner(result.state);
    refreshMemory(result.state);
    /*
     * 关卡事件：**放在最后**，这一手的结算、战损、胜负全判完之后再跑。
     *
     * 放前面的坏处是实实在在的：事件刷出来的兵会被算进"这一手干掉了多少人"，
     * 事件里判的胜负会被后面的 checkWinner 覆盖掉。
     */
    runLevelEvents(s, result.state);
    settleCompletedBridges(result.state);
    // 2026-12-20：本手有单位被挪过/地形变过 → 重算动态层（海鳗上岸/入水，见 stratum-hook）
    refreshDynamicLayersAfterMove(result.state);
    /*
     * 出场通知收口（2026-12-18）：这一步里新冒出来的单位（招募/孵化/事件刷兵/…）
     * 可能从没走过 `fireUnitSpawned`。每步扫一遍 `s.units`，没通知过的补一次。
     * 放在最后：runLevelEvents 里刷出来的兵也要被通知到（它们同样有美术/席位要初始化）。
     */
    fireUnitSpawnedForNew(result.state);
    for (const e of activeExpansions(result.state)) {
      e.hooks.afterAction?.({ state: result.state, previous: s, action, api: abilityApi });
    }
    recordTerrainPeaks(result.state);
    recordUnitPeaks(result.state);
  }

  if (trace) actionTraces.delete(next);
  return result;
}

/** 逐图清理失去支撑的桥面，河床一直保存在格子里。 */
function syncBridges(s: GameState): void {
  const completed = new Map<string, Unit>();
  for (const u of s.units) {
    if (u.hp > 0 && isBridgeDef(utype(s, u.type)) && !underConstruction(u)) completed.set(u.id, u);
  }
  for (const id of boardIds(s)) {
    const board = boardOf(s, id);
    const collapsed = new Set<number>();
    for (let i = 0; i < board.tiles.length; i++) {
      const tile = board.tiles[i];
      const bridge = bridgeAt(tile);
      if (!tile || bridge?.source !== 'unit') continue;
      const u = completed.get(bridge.unitId);
      if (u && boardIdOf(u) === id && idxOn(s, id, u.x, u.y) === i) continue;
      const next = { ...tile };
      delete next.bridge;
      setBoardTile(board, i, next);
      collapsed.add(i);
    }
    if (collapsed.size > 0) settleTerrainOccupants(s, id, collapsed, (u, text) => pushLog(s, u.owner, text, true));
  }
}

/**
 * 留痕种类能用的那几件东西。
 *
 * 为什么不把 `pushLog` / `utype` 直接传给 kind：marks.ts 只依赖类型，
 * 一旦它 import 规则层就是循环。给一个小接口，扩展拿到的能力和
 * 兵种能力的钩子（`c.api`）是同一套语义，写起来不用换脑子。
 *
 * 雷炸出来的伤害是**物理伤害**：按目标护甲结算、不吃地形、不引发反击。
 * 地雷不跟你讲武德，但"重甲"也不该白买——踩雷和挨刀在这一点上是同一件事，
 * 区别只在于它没有攻方、不触发反击。见 `hurtPhysical`。
 */
function markApi(s: GameState): MarkApi {
  return {
    utype: (typeId) => utype(s, typeId),
    log: (owner, text, open = true) => pushLog(s, owner, text, open),
    hurt: (unit, amount, text, opts) => {
      // 地雷也走唯一出口：它是"敌方影响"，没理由绕过转移。
      // 取整、非正数早退都交给 hurtUnit；原本那条战报作为 logText 传进去。
      hurtUnit(s, unit, amount, { logText: text, ...(opts?.sourceName !== undefined ? { sourceName: opts.sourceName } : {}) });
    },
    hurtPhysical: (unit, amount, text, opts) =>
      hurtPhysical(s, unit, amount, { logText: text, pierce: opts?.pierce, ...(opts?.sourceName !== undefined ? { sourceName: opts.sourceName } : {}) }),
    putStatus: (unit, key, turns) => putStatusOn(s, unit, key, turns),
  };
}

/** 仅供扩展逐格判断碰撞。撞击由扩展处理，不给普通移动开落点例外。 */
function occupiedByOther(s: GameState, u: Unit, x: number, y: number): boolean {
  return s.units.some(
    (o) =>
      o.id !== u.id &&
      o.hp > 0 &&
      boardIdOf(o) === boardIdOf(u) &&
      coversTile(s, o, x, y) &&
      unitLayer(s, o) === unitLayer(s, u) &&
      hasFlag(utype(s, o.type), 'obstacle'),
  );
}

function doMove(s: GameState, unitId: string, x: number, y: number): ActionResult {
  const unit = unitById(s, unitId);
  if (!unit) return { ok: false, reason: '单位不存在' };
  if (unit.owner !== s.current) return { ok: false, reason: '这不是你的单位' };
  /*
   * 搁浅的船动不了（2026-11-20）。地形变回水会自动解除，
   * 所以这不是一条死状态——作者用事件改出一条河道就能把它救回来。
   */
  if (unit.stranded) return { ok: false, reason: '这条船搁浅了，动不了' };
  /*
   * 走子按**单位所在的那张图**结算：月球上的兵走月球的格子。
   * 这里显式取 board，不再走 `boardStateOf` 投影——投影只适合"整段都用它算"，
   * 而这个函数后半段要写回真 state，混着用正是"读投影、写真身"的隐患来源。
   */
  if (unit.moved) return { ok: false, reason: '该单位本回合已经移动过' };
  if (!Number.isInteger(x) || !Number.isInteger(y) || !inBoundsOn(s, boardIdOf(unit), x, y)) {
    return { ok: false, reason: '目标越界' };
  }

  const previous = new Map<number, number>();
  const destination = idxOn(s, boardIdOf(unit), x, y);
  const cost = searchMovement(s, unit, previous).get(destination);
  // 迷雾里客户端不知道落脚格是否被占用。最终落点和消耗一律服从完整棋盘的寻路结果。
  if (cost === undefined) return { ok: false, reason: '目标格不可达' };
  const movePath = [xyOn(s, boardIdOf(unit), destination)];
  for (let i = previous.get(destination); i !== undefined; i = previous.get(i)) movePath.push(xyOn(s, boardIdOf(unit), i));
  movePath.reverse();
  unit.moveSpent = (unit.moveSpent ?? 0) + cost;

  // 走进废墟 = 接管。钱要在动之前就查：走到一半发现掏不起重建费，
  // 会留下一个"已经站在城里但城市还是别人的"的中间态，很难收拾。
  let rebuilding: City | undefined;
  if (!neutralFacilities(s.config) && unitLayer(s, unit) === 'ground') {
    const cityIds = new Set(tilesOfUnit(s, { ...unit, x, y }).map((p) => tileAtOn(s, boardIdOf(unit), p.x, p.y)?.cityId));
    for (const id of cityIds) {
      if (!id) continue;
      const city = cityById(s, id);
      if (!city || isActiveCity(city) || boardIdOf(city) !== boardIdOf(unit)) continue;
      if (rebuilding) return { ok: false, reason: '一次只能入驻一座废墟' };
      rebuilding = city;
    }
  }
  if (rebuilding) {
    const reason = cityCaptureProblem(s, unit, rebuilding);
    if (reason) return { ok: false, reason };
    const price = rebuildCost(rebuilding, s.config.freeRebuild === true);
    if (s.players[unit.owner].gold < price) {
      return { ok: false, reason: `接管这座废墟要 ${price} 金重建，金币不够` };
    }
  }

  /*
   * 地形离开钩子（2026-12-20 R1 / E 步）：走出旧那一格之前，问旧格地形有没有
   * `hooks.onLeave`——调了再说（坐标还没改，钩子拿到的是"离开时的站位"）。
   */
  {
    const fromTile = tileAtOn(s, boardIdOf(unit), unit.x, unit.y);
    const leave = fromTile ? terrainRecordOf(fromTile.terrain).hooks?.onLeave : undefined;
    if (leave && fromTile) {
      leave({ state: s, terrain: fromTile.terrain, unit, api: abilityApi });
    }
  }

  unit.x = x;
  unit.y = y;
  unit.moved = true;
  syncCarrierCargoCoords(unit);
  /* 扩展可改「走完这一步后的 moved」（返回 false → 改回 false，这一回合还能再走）：
   * 例「神速」——移动力没消耗完 moved 不置 true。 */
  {
    const fromX = movePath[0]?.x ?? unit.x;
    const fromY = movePath[0]?.y ?? unit.y;
    for (const e of activeExpansions(s)) {
      const r = e.hooks.afterMove?.({ state: s, unit, fromX, fromY, toX: x, toY: y });
      if (r === false) unit.moved = false;
    }
  }

  /*
   * 逐格移动通知：把这一手 `movePath` 的**每一格**按顺序发给扩展
   * （`onUnitStep`，`from → to`）。收容物「螺旋路」要按每一步判顺/逆时针、"路径上有没有出现
   * 非螺旋路"——只给起点终点会漏掉"绕一圈回到原地"这种路径。
   * `movePath[0]` 是出发时那一格（doMove 开头 `unit.x/y` 还没被改），`movePath[i] → movePath[i+1]` 才是第 i 步。
   */
  for (let i = 0; i + 1 < movePath.length; i += 1) {
    const from = movePath[i]!;
    const to = movePath[i + 1]!;
    for (const e of activeExpansions(s)) {
      e.hooks.onUnitStep?.({
        state: s,
        unit,
        fromX: from.x,
        fromY: from.y,
        toX: to.x,
        toY: to.y,
        api: abilityApi,
      });
    }
  }

  /* 地形进入钩子（同上）：落脚之后问新格地形的 `hooks.onEnter` + 它挂的地形能力 */
  {
    const toTile = tileAtOn(s, boardIdOf(unit), x, y);
    if (toTile) {
      runTerrainEnter(
        toTile.terrain,
        { state: s, terrain: toTile.terrain, unit, api: abilityApi },
        (t) => terrainRecordOf(t).abilities ?? [],
        (t) => terrainRecordOf(t).hooks,
      );
    }
  }

  /*
   * 落脚就把地上的东西捡起来（2026-11-29）。
   *
   * 放在踩雷之前也无妨：捡到的记在 `picked` 上、按"拾取者"归属，
   * 这个兵要是当场被雷炸死，结算时它不在幸存名单里，捡的也就一起没了。
   */
  pickUpAt(s, unit);

  // 落脚之后再算雷：**先站上去，再挨炸**。
  // 顺序不能反——反过来的话"能不能进这一格"要先去问一遍地上的东西，
  // 于是"踩雷"变成"这一步走不成"，雷就从陷阱变成了空气墙。
  // 留痕（水雷、火场）只在地球有，别的图上不查
  if (!offWorld(unit) && marksOf(s).length > 0) {
    enterTile(s, unit, markApi(s));
    // 炸死的就地清场：不清的话，下一步"入驻废墟"会由一个 0 血的单位执行
    if (unit.hp <= 0) {
      sweepDead(s);
      return { ok: true, state: s, movePath };
    }
  }

  /*
   * 站定之后才轮到炮口：先踩雷、再挨反应射击、最后才入驻废墟。
   *
   * 顺序是玩家定的，也说得出道理——
   *   · 雷是地上的东西，脚一落地就炸，跑不掉；
   *   · 塔打的是"到达"这一件事，人还没站稳就开火才是"阻击"，要是等抢完城
   *     才打，塔就成了马后炮；
   *   · 入驻是走子**成功之后**的结果，人被打死了就不该再抢下一座城。
   *
   * 没开太空包、也没造塔的局这里是一次空转（先筛建筑再判射程，都是一次遍历）。
   */
  reactionFireOn(s, unit);
  if (unit.hp <= 0 || !s.units.includes(unit)) {
    sweepDead(s);
    return { ok: true, state: s, movePath };
  }

  /*
   * 碾压（2027-01-02）：**站定之后**沿路径逐格碾掉能碾死的敌方单位。
   *
   * 为什么放这里：寻路已把它们当空气（`canCrush` → `enemyBlocks` / `blockedAnchor`），
   * 「碾死」是真正走到那里才发生的事——只对**路径经过**的格子算，不在路径上的人没事。
   * 放在踩雷 / 反应射击之后：那几个流程（雷、塔）是"到达这一格"的后果，先让它们炸完、
   * 别让碾压把人碾死之后那些判定又去查一个已经不在场上的单位；停在被反应射击打死的
   * 情况本来就早退，不会被碾压补刀。
   *
   * **按脚印算**（2027-01-02）：`movePath` 里每一格是**锚点**走过的位置；N×N 单位
   * （巨型海鳗 3×3）身体覆盖的 n² 格都要碾——所以要把每个锚点展开成它覆盖的
   * n² 格、去重，得到「这次真正扫过的格子集合」，再逐格判断。1×1 单位展开后
   * 就是它自己，行为不变。同一格叠着多个单位也逐个碾。
   * 被碾者走统一的 `killUnit`：击杀记账归碾压者、战报公开、亡语/掉落照常。
   */
  const foot = footprintOf(s, unit);
  const swept = new Set<number>();
  const sweptCells: Array<{ x: number; y: number }> = [];
  for (const cell of movePath) {
    for (let dy = 0; dy < foot; dy++) {
      for (let dx = 0; dx < foot; dx++) {
        const sx = cell.x + dx;
        const sy = cell.y + dy;
        const key = sy * boardOf(s, boardIdOf(unit)).w + sx;
        if (swept.has(key)) continue;
        swept.add(key);
        sweptCells.push({ x: sx, y: sy });
      }
    }
  }
  for (const cell of sweptCells) {
    const here = unitsAtOn(s, boardIdOf(unit), cell.x, cell.y).filter(
      (u) => u.id !== unit.id && u.hp > 0 && canCrush(s, unit, u),
    );
    for (const victim of here) {
      killUnit(s, victim, unit, `${unitDisplayName(s, unit)} 碾过 ${unitDisplayName(s, victim)}`);
    }
  }
  /* 城市同门槛：脚印压到城格就碾成废墟（同一座城只碾一次；驻军被逐出） */
  const crushedCities = new Set<string>();
  for (const cell of sweptCells) {
    const tile = tileAtOn(s, boardIdOf(unit), cell.x, cell.y);
    const city = tile?.cityId ? cityById(s, tile.cityId) : null;
    if (!city || crushedCities.has(city.id)) continue;
    if (canCrushCity(s, unit, city)) {
      crushedCities.add(city.id);
      pushLog(s, unit.owner, `${unitDisplayName(s, unit)} 碾过 ${cityName(city)}`, true);
      destroyCity(s, city, unit.owner, unit);
    }
  }

  if (rebuilding?.ruined) {
    finishCityRebuild(s, unit, rebuilding);
  }

  // 2026-12-20：落定后按新位置重算「动态层」（海鳗：全身水/深水 → 水下层，否则普通层）。
  // 只重算带 amphibious 能力的兵种（收容包注入的实现），别的单位不受影响。
  refreshDynamicLayersAfterMove(s);

  return { ok: true, state: s, movePath };
}

/**
 * 决定"主命中格"：鼠标点了哪一格就用哪一格；没点（AI / 旧存档）就退到
 * "矩形上离攻击者最近的那一格"——那是玩家如果点鼠标一定会点的位置。
 * `hit` 必须落在矩形内，否则当作没点。
 */
function pickHitCell(
  attacker: { x: number; y: number },
  rect: { x: number; y: number; n: number },
  hit?: { x?: number; y?: number },
): { x: number; y: number } {
  if (typeof hit?.x === 'number' && typeof hit?.y === 'number') {
    const inRect =
      hit.x >= rect.x && hit.x < rect.x + rect.n &&
      hit.y >= rect.y && hit.y < rect.y + rect.n;
    if (inRect) return { x: hit.x, y: hit.y };
  }
  return {
    x: Math.min(Math.max(attacker.x, rect.x), rect.x + rect.n - 1),
    y: Math.min(Math.max(attacker.y, rect.y), rect.y + rect.n - 1),
  };
}

/**
 * 一次攻击的战况烈度记录：几何覆盖的所有格子各记一次。
 *
 * 攻击单位 / 攻城 / 塔的反应射击共用——"打了哪儿"必须同一套几何，而且要和
 * `splashVictims` 用**同一份格表**：玩家看见红格盖住了谁，谁就该掉血。
 * 以前三处各写各的（doAttack 用了旧签名的 noteHeat、doSiege 压根没写），
 * 症状就是"打到城的这一面，整个城都红"和"溅射覆盖到的城外空地不红"。
 */
function noteStrikeHeat(
  s: GameState,
  attacker: Unit,
  rect: { x: number; y: number; n: number },
  hit?: { x?: number; y?: number },
  weapon?: WeaponProfile,
): void {
  /*
   * 战况烈度目前**只记地球**。
   *
   * 它存的是一串格号（`heat[玩家][格号]`），而格号只在某一张图里成立；
   * 界面的红格层读的也是地球那份可见格。月面往上写只会得到两类问题：
   * 和地球同号的格子互相串味，或者画在没人的地方。
   * 真要月面也显示，得先给 heat 加上"图"这一维——那是独立的一件事。
   *
   * 2026-12-18 第 8 节（C6 · 用户定的窗口）：这次攻击（`attacker.owner` 打的）
   * 覆盖到的每一格 → 记给**所有不是攻击方**的席位（他们的「当前窗口」）。
   * 不再用 `book` 指定「记到谁账上」——窗口模型下看客自动是「其他 seat」。
   */
  if (boardIdOf(attacker) !== EARTH) return;
  for (const i of strikeCellsOf(s, attacker, rect, hit, weapon)) {
    const { x, y } = xyOn(s, EARTH, i);
    noteHeatFrom(s, attacker.owner, x, y);
  }
}

function strikeReadiness(s: GameState, attacker: Unit): string | null {
  if (attacker.owner !== s.current) return '这不是你的单位';
  if (underConstruction(attacker)) return `${unitDisplayName(s, attacker)} 还在施工，没装好武器`;
  if (attacker.acted) return '该单位本回合已经攻击过';
  if (!isArmed(s, attacker)) return `${unitDisplayName(s, attacker)} 没有武器，不能攻击`;
  if (!hasStrikeLeft(s, attacker)) return '该单位本回合没有剩余攻击次数';
  return null;
}

/** 普攻和攻城共用每次开火的资源与行动结算。 */
function finishStrike(s: GameState, attacker: Unit, weapon?: WeaponProfile, moduleId?: string | null): void {
  const def = utype(s, attacker.type);
  if (def.armorFrame && weapon) {
    const trace = actionTraces.get(s);
    if (trace) trace.weapon = moduleId ?? 'ram';
  }
  const name = def.name;
  if (ammoOf(def) > 0) {
    setAmmoLeft(s, attacker, ammoLeftOf(s, attacker) - 1);
  }
  if (attacker.freeShotNextAttack) {
    attacker.freeShotNextAttack = undefined;
    /*
     * 2026-12-04 第 7 步：射程/倍率已经搬进状态，这里改成把**那条状态**摘掉。
     *
     * 以前删的是 `heroBuff.range` / `rangeMul`（同一批数据的旧位置）。
     * 搬走之后如果还删旧位置，射程状态会留下来——测试报的就是这个
     * （"射程回到近战 3 !== 1"）。
     *
     * 核心仍然**不认识**具体是哪个状态：它只问"谁声明了自己会被免费射击消耗"。
     */
    for (const id of consumedByFreeShot(Object.keys(attacker.status ?? {}))) {
      if (attacker.status) delete attacker.status[id];
      if (attacker.statusData) {
        const d = { ...attacker.statusData };
        delete d[id];
        attacker.statusData = d;
      }
    }
    pushLog(s, attacker.owner, `${name} 的这一下不占本回合的攻击`);
  } else {
    attacker.attacksLeft = Math.max(0, (attacker.attacksLeft ?? 1) - 1);
    if (def.armorFrame && moduleId && weapon) {
      noteWeaponFired(attacker, moduleId, weapon, s.turn);
      if (shotsLeftThisTurn(s, attacker, s.turn) > 0) attacker.attacksLeft = 1;
    }
    attacker.moved = true;
    // 记下"这一回合开过火"（存在 `custom` 里，扩展按需读；见 `markFiredTurn`）
    markFiredTurn(attacker, s.turn);
    if (attacker.attacksLeft <= 0) attacker.acted = true;
  }
  /*
   * 出手破隐。2026-12-04 删 `heroBuff`：改成摘掉那条隐匿状态。
   * 核心仍然不认识"隐匿"——它只问"谁声明自己给了隐匿"。
   */
  if (statusGrantsHidden(attacker)) {
    clearStatusesGrantingHidden(attacker);
    pushLog(s, attacker.owner, `${name} 动手，隐匿失效`);
  }
}

function doAttack(
  s: GameState,
  attacker: Unit,
  defender: Unit,
  hitX?: number,
  hitY?: number,
  weaponId?: string,
  neutralBridge?: BuiltBridge,
): ActionResult {
  const reason = strikeReadiness(s, attacker);
  if (reason) return { ok: false, reason };
  /*
   * 原来这里是 `if (offWorld(attacker) || offWorld(defender)) 这张图还不能开火`。
   *
   * 月面战斗接上之后，那条"一刀切"换成了**同图判定**：几何（射程、溅射、
   * 地形掩护）本来就只在同一张图里有意义，跨图的两个单位哪怕坐标挨着，
   * 中间也隔着一个天空。所有几何函数都改成了按图取（`tileUnder` /
   * `strikeCellsOf` / `splashVictims` 各自认自己那张图），闸门只留这一条。
   */
  if (boardIdOf(attacker) !== boardIdOf(defender)) {
    return { ok: false, reason: '不在同一张图上，打不到' };
  }
  if (!neutralBridge && sameTeam(s, defender.owner, attacker.owner)) {
    return { ok: false, reason: '不能攻击友军' };
  }
  /*
   * 看得见才打得到。
   *
   * 迷雾只遮单位、不遮地形，所以"那一格是不是亮的"在界面上看得一清二楚；
   * 但规则层以前只看射程，于是可以对着自己视野外的东西开火。
   * 这条放在 `isArmed` 之后：先告诉玩家"这兵没武器"，再谈看不看得见。
   */
  /*
   * 2026-12-17 修：不受控单位**不给 owner 提供视野**之后，`unitInSightOf(attacker.owner, defender)`
   * 对它永远是 false（owner 看不见）→ 它的 ATTACK 全被拒 → 不灭孽蜥“不会移动/打不了”。
   * 改用 `unitSeesTarget(s, attacker, defender)`：不受控单位按**自己的视野**判（和 attackableTargets 同口径）。
   */
  if (!neutralBridge && !unitSeesTarget(s, attacker, defender)) {
    return { ok: false, reason: `看不见 ${unitDisplayName(s, defender)}（在视野外）` };
  }

  // 反击按还手方的距离算。地面近战能还击同格上空的对手，相邻格上空才超距。
  // 下方的 canStrike(s, defender, attacker) 会从防守方重新计算攻击距离。
  // 装甲素体走"武器分支"：射程、伤害、溅射全看选中的那一件。
  // 普通兵 `armorFrame` 是 undefined，`wpn` 恒为 null，下面每一处都退回老路径。
  const frameDef = utype(s, attacker.type);
  const picked = neutralBridge
    ? chooseSiegeWeapon(s, attacker, strikeDistance(s, attacker, defender), weaponId)
    : frameDef.armorFrame ? resolveArmorWeapon(s, attacker, weaponId, s.turn) : null;
  if (picked && picked.kind === 'reject') return { ok: false, reason: picked.reason };
  // 拆成两个普通变量（profile / 模块 id），后面就不用跟联合类型角力
  const wpn: WeaponProfile | null = picked ? picked.w : null;
  const wpnId: string | null = picked && picked.kind === 'weapon' ? picked.moduleId : null;
  const isRam = picked?.kind === 'ram';

  if (!frameDef.armorFrame && !inStrikeRange(s, attacker, defender)) {
    return {
      ok: false,
      // 桥现在不再是"必须贴到桥头"：这一条只在射程真的不够时才会走到。
      // 隔河能打、但只算半伤，见 computeDamage 收尾的拆桥折扣。
      reason: isBridgeDef(utype(s, defender.type))
        ? '射程不够，还够不着这座桥'
        : '目标超出射程',
    };
  }

  // 装甲的射程与"能不能打空中"都写在武器上，所以绕开 canStrike 自己判一遍。
  // （canStrike 读的是兵种射程——素体只有撞击，永远 1 格。）
  if (frameDef.armorFrame && wpn) {
    const dist = strikeDistance(s, attacker, defender);
    // 「瞄准阵列」：射程 +1，只对武器生效（撞击本来就是贴脸）
    const effRange = wpn.range + (isRam ? 0 : armorRangeBonus(attacker));
    if (dist > effRange) {
      return { ok: false, reason: `目标超出射程（这${isRam ? '只能撞击' : '件武器'} ${effRange} 格）` };
    }
    const t = wpn.targets ?? 'both';
    const layer = unitLayer(s, defender);
    if (t === 'air' && layer !== 'air') return { ok: false, reason: '这件武器只能打空中目标' };
    if (t === 'ground' && layer !== 'ground') return { ok: false, reason: '这件武器只能打地面目标' };
  }

  /*
   * 这支兵愿不愿意打这个目标（「留食」那种纪律）。
   *
   * 放在射程判完之后：先确保"打得到"，再问"想不想打"——
   * 反过来的话，玩家会看到"不打"的理由盖住"够不着"，反而更糊涂。
   */
  /* 2026-12-29 合并：main 的 attackRestriction（含 blockedTargetLayers）先给理由；
   * 本地「幸运儿 / 留食 / 恐惧」里问目标一侧的钩子由 attackBlockedReason 兜底。 */
  {
    const why = attackRestriction(s, attacker, defender, 'direct')
      ?? attackBlockedReason(s, attacker, defender);
    if (why) return { ok: false, reason: why };
  }

  const atkDef = utype(s, attacker.type);
  const atName = atkDef.name;
  const dfName = unitDisplayName(s, defender);

  attacker.attacksLeft ??= Math.max(1, attacksPerTurn(s, attacker));
  const dmg = strikeDamage(s, attacker, defender, wpn ?? undefined, undefined, false, !!neutralBridge);
  // 走唯一出口：守御阵可能把这一下接走。注意 `defender` 仍然是他，
  // 所以反击判定、命中状态、击退都还作用在他身上（只有伤害被转走）。
  if (!neutralBridge) hurtUnit(s, defender, dmg, { source: attacker, sourceName: atName });
  /*
   * 历练：主命中这一下（2026-12-14）。
   *
   * 放在 `hurtUnit` 之后、`dmg` 还是那个净值——和溅射那条同一个口径。
   * `neutralBridge` 那种（中立桥被炮火波及）不算"我打出的伤害"：
   * 那不是冲着人去的，给历练会让"轰桥刷经验"成为一条路。
   */
  if (!neutralBridge) notifyDealDamage(s, attacker, defender, dmg, false);

  // 武器自带的状态（8 代的电磁脉冲炮 / 缓速弹）：打中了活人才能贴上（经过免疫校验）。
  // 这里把"层数"当"回合数"用——状态表本来就是按剩余回合记的，
  // 多一层和久一回合在这套引擎里是同一件事（见 STATUS_REGISTRY 的 slow）。
  if (!neutralBridge && wpn?.status && defender.hp > 0) {
    putStatusOn(s, defender, wpn.status.id, wpn.status.stacks, attacker);
  }

    // 战况烈度：一次攻击覆盖到的所有格，纯几何
  // （主命中格 = 鼠标点的格；溅射 = 以它为圆心扩 radius 格）
  noteStrikeHeat(
    s, attacker,
    { x: defender.x, y: defender.y, n: footprintOf(s, defender) },
    { x: hitX, y: hitY },
    wpn ?? undefined,
  );

  // 溅射和上面那片红用同一份格表：红格盖住了谁，谁就掉一份。
  // 主目标已经吃过全额，按 id 排掉——他脚下那几格当然也在覆盖范围里。
  const splashed = splashVictims(
    s, attacker,
    { x: defender.x, y: defender.y, n: footprintOf(s, defender) },
    { hit: { x: hitX, y: hitY }, excludeIds: [defender.id], weapon: wpn ?? undefined },
  );
  for (const v of splashed) {
    // 溅射波及到的城市（2026-12-20）：走 hurtCity（城墙扣耐久、破城结算），不按单位扣血
    if (isCityUnit(v.unit)) {
      hurtCity(s, v.unit as unknown as City, v.dmg, attacker, 'splash');
      continue;
    }
    // 每个受害者单独判一次：一座守御阵可能同时替好几个人挨溅射
    hurtUnit(s, v.unit, v.dmg, { source: attacker, sourceName: atName });
    // 波及也算"命中"：寒水镜冻一片、赤炎珠熔一片都靠这里
    if (v.unit.hp > 0) runSplashHooks(s, attacker, v.unit, v.dmg);
    /*
     * 历练：溅射也算"我打出来的伤害"（2026-12-14）。
     *
     * 放在 `hurtUnit` 之后：那一刻 v.dmg 已经是过完护甲的净值，
     * 和主命中那条同源。分开通知（带 `splash: true`）而不是合并成一个总数，
     * 是因为扩展可能需要区分"主目标"和"余波"——修真目前不区分，
     * 但别让下一个人为这件事改协议。
     */
    notifyDealDamage(s, attacker, v.unit, v.dmg, true);
  }

  if (neutralBridge) {
    for (const v of splashed) {
      if (isCityUnit(v.unit)) continue; // 城走 hurtCity（已在上面处理），不走 killUnit
      if (v.unit.hp <= 0) killUnit(s, v.unit, attacker, `${unitDisplayName(s, v.unit)} 被炮火波及消灭`);
    }
    finishStrike(s, attacker, wpn ?? undefined, wpnId);
    strikeBridge(s, attacker, defender, neutralBridge, dmg);
    return { ok: true, state: s };
  }

  const noCounter = hasFlagOn(s, attacker, 'noCounter');
  let counterDmg = 0;
  let counterKiller: Unit | undefined;
  // 防守方的反击次数也按"一回合能攻击几次"算，第一次挨打时填满
  if (defender.countersLeft === undefined) {
    defender.countersLeft = Math.max(0, attacksPerTurn(s, defender));
  }

  // 判断是否反击：不仅要活下来、不能先手，还要反击次数 > 0
  /*
   * 工地不还手。
   *
   * `doAttack` 早就拦住了"工地主动开火"，但**挨打时的反击**走的是另一条路
   * （这里），于是半截塔楼照样能把人打一顿——建到一半的墙，凭什么有攻击力。
   * 判据和主动开火共用 `underConstruction`，不另写一套。
   */
  const canCounter =
    !noCounter &&
    defender.hp > 0 &&
    defender.countersLeft > 0 &&
    !attackBlockedByHooks(s, defender, attacker) &&
    !underConstruction(defender) &&
    // 看不见的东西没法还手。挨了远程冷枪、连人影都没看见，不该凭空反击；
    // 潜行/潜航/隐身那一发之所以能白打，靠的正是这条。
    unitInSightOf(s, defender.owner, attacker) &&
    canStrike(s, defender, attacker);

  if (canCounter) {
    counterDmg = computeDamage(s, defender, attacker, true);
    // 反击也会被守御阵接走——"替友军挨打"不该挑来源
    hurtUnit(s, attacker, counterDmg, { source: defender, sourceName: unitDisplayName(s, defender) });
    // 无双的反击击杀也走同一套战报和赏金。只记反击本身造成的阵亡，排除后续自损、亡语。
    if (counterDmg > 0 && attacker.hp <= 0 && isMusouPlayer(s, defender.owner)) counterKiller = defender;
    
    // 消耗一次反击机会
    const trace = actionTraces.get(s);
    if (trace) trace.countered = true;
    defender.countersLeft -= 1; 
  }

  // 出手流程里的补充：吸血在这一步（反击之后、命中状态之前），
  // 击退在后面（命中状态之后）。同一条兵种挂了两条时按 abilities 的顺序跑。
  const sctx: StrikeCtx = {
    state: s,
    // 出手方与目标一定同图（doAttack 的门槛），取出手方那张
    board: boardIdOf(attacker),
    self: attacker,
    target: defender,
    damage: dmg,
    api: abilityApi,
    result: { healed: 0, pushed: false },
  };
  const strikeHooks = stagedOfUnit<StrikeCtx>(s, attacker, 'onStrike');

  // 吸血：把这一下真打出来的伤害换成血。放在反击之后结算
  runStaged(strikeHooks, sctx, { to: STRIKE_STAGE.postDamage });
  const healed = sctx.result.healed;
  runStaged(strikeHooks, sctx, { from: STRIKE_STAGE.postDamage, to: STRIKE_STAGE.afterStatus });

  const hitText = '';

  // 命中附带的状态 / 击退，都排在"打完之后、结算死亡之前"
  const statusTouched = applyOnHitStatus(s, attacker, defender, dmg);
  // 命中附带的状态，例如击退
  runStaged(strikeHooks, sctx, { from: STRIKE_STAGE.afterStatus, to: STRIKE_STAGE.postStatus });
  // 击退之后
  runStaged(strikeHooks, sctx, { from: STRIKE_STAGE.postStatus });
  const { pushed, pulled } = sctx.result;
  const splashNameOf = (v: { unit: Unit }): string =>
    isCityUnit(v.unit) ? cityName(v.unit as unknown as City) : unitDisplayName(s, v.unit);
  const splashText =
    splashed.length > 0
      ? `，溅射 ${splashed.map(splashNameOf).join('、')}`
      : '';
  const statusText = statusTouched.length > 0 ? `，附带 ${statusTouched.join('、')}` : '';
  const pushText = (pushed ? '，被推开 1 格' : '') + (pulled ? `，被拖近 ${pulled} 格` : '');
  pushLog(
    s,
    attacker.owner,
    dmg > 0
      ? `${atName} 攻击 ${dfName}，${hitText}造成 ${dmg} 伤害${splashText}${statusText}${pushText}${counterDmg > 0 ? `，遭到 ${counterDmg} 反击` : ''}`
      : `${atName} 攻击 ${dfName}，穿不透护甲，没有造成伤害${splashText}${pushText}`,
  );
  /*
   * 挨打的那一方也要有一条战报。
   *
   * 上面那条是按出手方写的（`pushLog` 不传 `open` 就只有他自己看得见）。
   * 于是防守方遇到的是：血量掉了，战报里一个字都没有——远程单位尤其明显，
   * 一门射程 5、溅射 2 的火炮能把「离它 7 格」的人一起打到，
   * 而挨打的人那边连"我被打了"都没记一笔，看起来就像凭空掉血。
   *
   * 写什么：打中谁、掉多少、波及了谁。**不写攻击者站哪**——
   * 那是迷雾该管的事。只有隐匿（潜行 / 刺客大师）中的袭击者才连名字都不给，
   * 否则"是谁打的我"这条信息就把隐匿本身废掉了。
   */
  if (dmg > 0 || splashed.length > 0) {
    const unseen = isHiddenFrom(s, attacker, defender.owner);
    pushLog(
      s,
      defender.owner,
      `${unseen ? '视野外的一击' : atName} 打在 ${dfName} 身上，造成 ${dmg} 伤害${splashText}${statusText}${pushText}`,
    );
  }
  if (healed > 0) pushLog(s, attacker.owner, `${atName} 吸取 ${healed} 点生命`);

  const shotsBefore = attacker.attacksLeft;
  finishStrike(s, attacker, wpn ?? undefined, wpnId);
  if (sctx.result.moveBack && attacker.hp > 0) {
    attacker.moved = false;
  }

  // 挨了实伤一样暴露：刀落在身上，隐身衣挡不住
  if (dmg > 0 && statusGrantsHidden(defender)) {
    clearStatusesGrantingHidden(defender);
  }

  if (defender.hp <= 0) {
    killUnit(s, defender, attacker, `${dfName} 被消灭`);
    // 收割（刺客大师）：亲手斩掉一个，本回合的移动力就还回来。
    //
    // 只还移动、不还攻击。攻击次数由 acted 管着，这里刻意不碰——
    // "杀完再走一步"是脱战，而"杀完再砍一刀"是另一档强度，不在这个技能里。
    // 死在反击里的情况（attacker.hp <= 0）不给：人都倒了，走给谁看。
    if (attacker.hp > 0 && s.units.some((u) => u.id === attacker.id)) {
      // 只退这次主动点杀耗掉的一发。反击、溅射和免费射击都不额外送次数。
      if (s.config.level?.musou?.chainTarget === defender.type && defender.owner !== attacker.owner &&
          isMusouPlayer(s, attacker.owner) && shotsBefore > (attacker.attacksLeft ?? 0)) {
        attacker.attacksLeft = shotsBefore;
        attacker.acted = false;
        pushLog(s, attacker.owner, `${atName} 击破${dfName}，可以继续攻击`);
      }
      const kctx: KillCtx = {
        state: s,
        board: boardIdOf(attacker),
        self: attacker,
        victim: defender,
        api: abilityApi,
        result: { moveBack: false },
      };
      for (const h of hooksOfUnit(s, attacker)) h.onKill?.(kctx);
      if (kctx.result.moveBack) {
        attacker.moved = false;
        pushLog(s, attacker.owner, `${atName} 斩杀得手，本回合还能再走一次`);
      }
    }
  }

  // 溅射打死的也走同一个出口（战报 / 沉船 / 亡语 / 击杀钩子都在里面）
  for (const v of splashed) {
    if (isCityUnit(v.unit)) continue; // 城走 hurtCity，killUnit 不认城市
    if (v.unit.hp > 0) continue;
    killUnit(s, v.unit, attacker, `${unitDisplayName(s, v.unit)} 被炮火波及消灭`);
  }
  if (attacker.hp <= 0) {
    killUnit(s, attacker, counterKiller, `${atName} 在反击中阵亡`);
  }

  s.winner = checkWinner(s);
  return { ok: true, state: s };
}

function strikeBridge(s: GameState, attacker: Unit, target: Unit, bridge: BuiltBridge, damage: number): void {
  const id = boardIdOf(target);
  const i = idxOn(s, id, target.x, target.y);
  const board = boardOf(s, id);
  const tile = board.tiles[i]!;
  const name = utype(s, bridge.type).name;
  const hp = Math.max(0, bridge.hp - damage);
  pushLog(s, attacker.owner, `${name} 耐久 ${bridge.hp} → ${hp}`);
  if (hp > 0) {
    setBoardTile(board, i, { ...tile, bridge: { ...bridge, hp } });
    return;
  }
  const next = { ...tile };
  delete next.bridge;
  setBoardTile(board, i, next);
  pushLog(s, attacker.owner, `${name} 已拆除`);
  settleTerrainOccupants(s, id, new Set([i]), (unit, message) => pushLog(s, unit.owner, message));
}

/**
 * 攻破城市：将城市变为废墟，并挤出城内的守军。
 *
 * 这个函数是所有攻城行为的唯一真相来源。无论是物理攻城、剑修剑气还是天降陨石，
 * 只要城市耐久归零，都必须走这里。
 *
 * 注意：这里只负责“破城”，不负责“接管”。接管依然需要派陆军走进废墟。
 */
export function destroyCity(
  s: GameState,
  city: City,
  logSeat?: PlayerId,
  byUnit?: Unit,
): void {
  if (!isActiveCity(city)) return;

  const prevOwner = city.owner;
  const garrison = cityGarrison(s, city);
  const recipient = logSeat ?? prevOwner;
  if (s.firstCityLost === undefined) s.firstCityLost = prevOwner;

  // 破城 ≠ 易主。城墙打塌，城市变废墟
  Object.assign(city, { ruined: true });
  city.hp = 0;
  city.capturedTurn = s.turn;
  if (prevOwner && !(s.cityLostSeats ?? []).includes(prevOwner)) {
    (s.cityLostSeats ??= []).push(prevOwner);
  }
  if (neutralFacilities(s.config)) {
    Object.assign(city, { owner: null, formerOwner: prevOwner });
  }

  /*
   * 通知"亲手砸开这座城"的那个兵。
   *
   * 放在废墟落地之后、守军被挤出去之前：这样能力里的世界已经一致
   * （城确实是废墟了），而挤出去的单位还有落脚点时就能先改城的状态。
   */
  if (byUnit) {
    for (const h of hooksOfUnit(s, byUnit)) {
      h.onCityRazed?.({ state: s, unit: byUnit, city, prevOwner });
    }
  }
  /*
   * 扩展也要知道"这座城塌了"：月球定居点靠它做到**不留废墟**。
   *
   * 放在守军被挤出去之前——城这一刻还占着那 2×2，扩展要把地形还原、
   * 把人从 `s.cities` 里拿掉，都得趁现在；再往后守军已经散到周围了。
   */
  for (const e of activeExpansions(s)) e.hooks.onCityRazed?.({ state: s, city, prevOwner });

  const board = boardIdOf(city);
  const view = boardState(s, board);
  const unitsHere = board === EARTH && s.boards
    ? { ...view, units: s.units.filter((u) => boardIdOf(u) === board) }
    : view;

  let spilled = 0;
  let stuck = 0;
  
  for (const g of garrison) {
    const spot = freeSpotWithin(unitsHere, g, g.type, city.size + 1, { moving: g, avoidCityId: city.id });
    if (!spot) {
      stuck += 1;
      continue;
    }
    g.x = spot.x;
    g.y = spot.y;
    spilled += 1;
  }
  
  if (garrison.length > 0) {
    const parts: string[] = [];
    if (spilled > 0) parts.push(`${spilled} 个守军被逐出城外`);
    if (stuck > 0) parts.push(`${stuck} 个被围在废墟里无路可退`);
    pushLog(s, recipient, `破城，${parts.join('，')}`, true);
  }

  pushLog(s, recipient, `${cityName(city)} 被攻破——派兵入驻后可重建`, true);
}

function debitCityWall(s: GameState, city: City, damage: number, source: Unit | undefined, kind: string): number {
  if (!isActiveCity(city)) return 0;
  const dealt = Math.min(Math.max(0, city.hp), Math.max(0, Math.round(damage)));
  if (dealt <= 0) return 0;
  debitHealth(city, dealt);
  const ls = s.levelState;
  const wall = ls?.historic?.defendedCity;
  if (ls && wall?.id === city.id && city.hp < wall.lowest) {
    s.levelState = { ...ls, historic: { ...ls.historic, defendedCity: { ...wall, lowest: city.hp } } };
  }
  recordDamage(city, dealt, source, kind);
  const name = source ? (unitInSightOf(s, city.owner, source) ? utype(s, source.type).name : '视野外的一击') : '区域伤害';
  pushLog(s, city.owner, `${name} 命中 ${cityName(city)}，城墙损失 ${dealt} 点耐久`);
  return dealt;
}

function hurtCity(s: GameState, city: City, damage: number, source?: Unit, kind = 'skill'): number {
  const dealt = debitCityWall(s, city, damage, source, kind);
  if (dealt > 0 && city.hp <= 0) destroyCity(s, city, source?.owner, source);
  return dealt;
}

type SiegeAim =
  | { ok: true; hit: { x: number; y: number }; distance: number; weapon?: WeaponProfile; moduleId?: string | null }
  | { ok: false; reason: string };

function siegeAim(
  s: GameState, attacker: Unit, city: City, hitX?: number, hitY?: number, weaponId?: string,
): SiegeAim {
  const rect = { x: city.x, y: city.y, n: city.size };
  const n = footprintOf(s, attacker);
  const front = {
    x: Math.min(Math.max(city.x, attacker.x), attacker.x + n - 1),
    y: Math.min(Math.max(city.y, attacker.y), attacker.y + n - 1),
  };
  if (hitX !== undefined && hitY !== undefined &&
    (!Number.isInteger(hitX) || !Number.isInteger(hitY) || !coversTile(s, city, hitX, hitY))) {
    return { ok: false, reason: '命中位置不在所选城墙上' };
  }
  const hit = pickHitCell(front, rect, { x: hitX, y: hitY });
  const distance = distToUnit(s, hit, attacker);
  const picked = chooseSiegeWeapon(s, attacker, distance, weaponId);
  if (picked?.kind === 'reject') return { ok: false, reason: picked.reason };
  if (picked?.w.targets === 'air') return { ok: false, reason: '这件武器只能打空中目标' };
  if (distance <= 0 || distance > siegeRange(s, attacker, city, picked)) {
    return { ok: false, reason: '所选城墙超出射程' };
  }
  return { ok: true, hit, distance, weapon: picked?.w, moduleId: picked?.moduleId };
}

/**
 * 某个单位自己能不能看见一座城：用 owner 的视野（同一席位的单位共享视野）。
 * 城是 2×2（边长 size），任一格看得见就算看见。
 *
 * 2026-12-19：`uncontrolled` 删掉后不再有「单位不给 owner 提供视野」的特例，
 * 这里和普通单位一样直接看 owner 的视野。
 */
function attackerCanSeeCity(s: GameState, attacker: Unit, city: City): boolean {
  if (!s.fog) return true;
  return cityInSightOf(s, attacker.owner, city);
}

/** 指向指定城格时，使用与实际开火相同的射程、占地和武器判定。 */
export function canSiegeAt(s: GameState, attacker: Unit, city: City, x: number, y: number): boolean {
  // 口径要和 doSiege 一致；否则 AI 会以为能砸、执行时又被拒，卡在城边。
  if (sameTeam(s, city.owner, attacker.owner)) return false;
  return siegeAim(s, attacker, city, x, y).ok;
}

function doSiege(
  s: GameState,
  attacker: Unit,
  city: City,
  hitX?: number,
  hitY?: number,
  weaponId?: string,
): ActionResult {
  const reason = strikeReadiness(s, attacker);
  if (reason) return { ok: false, reason };
  if (boardIdOf(attacker) !== boardIdOf(city)) return { ok: false, reason: '不在同一张图上，够不着这座城' };
  if (sameTeam(s, city.owner, attacker.owner)) {
    return { ok: false, reason: '不能攻击友军的城市' };
  }
  if (!isActiveCity(city)) return { ok: false, reason: '这已经是废墟了，派兵入驻才能接管' };
  /*
   * 看得见那座城才砸得到（2026-11-21）——但**不受控单位**按它**自己的视野**判
   * （2026-12-17 修：AI 席位的孽蜥"走过去砸城"总被「看不见那座城（在视野外）」拒掉：
   * 不受控单位不给 owner 提供视野，`cityInSightOf(owner)` 于是看不见它自己眼前的城）。
   * 同 `doAttack` 用 `unitSeesTarget` 的那条口径。
   */
  if (!attackerCanSeeCity(s, attacker, city)) return { ok: false, reason: '看不见那座城（在视野外）' };

  const aim = siegeAim(s, attacker, city, hitX, hitY, weaponId);
  if (!aim.ok) return aim;
  const { hit, distance, weapon } = aim;
  const rect = { x: city.x, y: city.y, n: city.size };

  attacker.attacksLeft ??= Math.max(1, attacksPerTurn(s, attacker));
  const atName = unitDisplayName(s, attacker);
  const dmg = debitCityWall(s, city, strikeDamage(s, attacker, city, weapon, distance), attacker, 'siege');

  /*
   * 一次真实的攻城结算完了（2027-01-02 加）：通知扩展一声。
   * 给「打了就成长」这类能力用（不灭孽蜥·无限适应：砸城不破防也要攻翻倍）。
   * 只在真实结算里调；`damageToCity`（预览/试算）不调，不会污染预览。
   */
  for (const e of activeExpansions(s)) {
    e.hooks.onSiegeStrike?.({ state: s, attacker, city, damage: dmg, api: abilityApi });
  }

  /*
   * 溅射：炮火砸在城墙上，附近挨得近的敌兵一样吃一份。
   *
   * 以前这里只扣城的耐久，于是玩家看到的是"红格把城外那圈盖住了，
   * 旁边的人一点血没掉"——红格和伤害各算各的。现在两边共用
   * `strikeCellsOf`：爆心就是点中的那一格，红格盖到哪几格就按哪几格找人。
   *
   * 城里站着的守军距离是 0，一起挨；打谁不打谁全交给 `splashVictims`，
   * 攻城这条路不再自己判一遍。
   */
  const splashed = splashVictims(
    s, attacker,
    rect,
    { hit, weapon, excludeIds: [city.id] },
  );
  for (const v of splashed) {
    if (isCityUnit(v.unit)) {
      hurtCity(s, v.unit as unknown as City, v.dmg, attacker, 'splash');
      continue;
    }
    hurtUnit(s, v.unit, v.dmg, { source: attacker, sourceName: unitDisplayName(s, attacker) });
    if (v.unit.hp > 0) runSplashHooks(s, attacker, v.unit, v.dmg);
  }

  // 战况烈度：攻城按几何覆盖记，和攻击单位走同一套
  noteStrikeHeat(s, attacker, rect, hit, weapon);

  // 窃掠：砸墙还能顺手捞一笔。上限按对方金库算，
  // 不然一个盗贼反复敲同一座城就成了印钞机。
  // 捞多少由能力自己算（它拿到的是乘过攻城加成的 dmg），
  // 但"从谁身上扣、扣多少"必须留在规则里——钱是真的会少的。
  let loot = 0;
  const lctx: SiegeLootCtx = { state: s, self: attacker, city, damage: dmg, api: abilityApi, result: { loot: 0 } };
  for (const h of hooksOfUnit(s, attacker)) h.siegeLoot?.(lctx);
  if (lctx.result.loot > 0) {
    loot = Math.min(s.players[city.owner].gold, lctx.result.loot);
    if (loot > 0) {
      s.players[attacker.owner].gold += loot;
      s.players[city.owner].gold -= loot;
    }
  }

  const splashText =
    splashed.length > 0
      ? `，溅射 ${splashed.map((v) => (isCityUnit(v.unit) ? cityName(v.unit as unknown as City) : unitDisplayName(s, v.unit))).join('、')}`
      : '';
  pushLog(
    s,
    attacker.owner,
    dmg > 0
      ? `${atName} 攻城，城市损失 ${dmg} 点耐久${loot > 0 ? `，顺手偷走 ${loot} 金` : ''}${splashText}`
      : `${atName} 攻城，但打不动这座城的城墙${splashText}`,
  );

  /*
   * 被波及的一方也要有一条：不然他那边看到的是"城里挨了一下，我营长凭空少了 30 血"。
   * 和 doAttack 同一个口径——只写"被谁打的、掉了多少"，不写袭击者站哪；
   * 隐匿中的袭击者连名字都不给。
   */
  if (splashed.length > 0) {
    const byOwner = new Map<PlayerId, string[]>();
    for (const v of splashed) {
      const list = byOwner.get(v.unit.owner) ?? [];
      list.push(isCityUnit(v.unit) ? cityName(v.unit as unknown as City) : unitDisplayName(s, v.unit));
      byOwner.set(v.unit.owner, list);
    }
    for (const [owner, names] of byOwner) {
      const unseen = isHiddenFrom(s, attacker, owner);
      pushLog(s, owner, `${unseen ? '视野外的一击' : atName} 攻城，炮火波及 ${names.join('、')}`);
    }
  }

  // 溅射打死的要走完整善后：删人、战报、沉船、击杀钩子。
  // 少这一段就会留下"血量 0 还站在场上"的兵——收口到 hurtUnit 时踩过这个坑。
  for (const v of splashed) {
    if (isCityUnit(v.unit)) continue; // 城走 hurtCity，killUnit 不认城市
    if (v.unit.hp > 0) continue;
    killUnit(s, v.unit, attacker, `${unitDisplayName(s, v.unit)} 被炮火波及消灭`);
  }

  finishStrike(s, attacker, weapon, aim.moduleId);

  if (city.hp <= 0) {
    destroyCity(s, city, attacker.owner, attacker);
  }

  s.winner = checkWinner(s);
  return { ok: true, state: s };
}

const BRIDGE_CHAIN_RANGE = CONFIG.buildRange + 2;

/**
 * 桥能不能从建造者这里"接着往前铺"。
 *
 * 工程队可以沿着已完工的桥面向前接桥，省去每铺一段就往前挪一步。
 *
 * 只认横平竖直：桥面是一条直线，斜着接没有物理意义。
 */
export function bridgeChainOk(builder: Unit, x: number, y: number, s: GameState): boolean {
  const dx = x - builder.x;
  const dy = y - builder.y;
  if (Math.abs(dx) + Math.abs(dy) <= CONFIG.buildRange) return true;
  if (dx !== 0 && dy !== 0) return false;
  const steps = Math.abs(dx) + Math.abs(dy);
  // 最多再接两节：再长就不是"过河"，是在水上修路了
  if (steps > BRIDGE_CHAIN_RANGE) return false;
  const sx = Math.sign(dx);
  const sy = Math.sign(dy);
  for (let k = 1; k < steps; k++) {
    const t = tileAtOn(s, boardIdOf(builder), builder.x + sx * k, builder.y + sy * k);
    if (!bridgeAt(t)) return false;
  }
  return true;
}

/**
 * 由建造单位在野外盖建筑。
 *
 * 建筑不是凭空出现的：得有一个建造者走过去，花钱，把这一回合搭进去。
 * 所以"在哪儿修磨坊"和"派谁去修"都是要算的事。
 */
/**
 * 上船。
 *
 * 上船的单位整条从棋盘上摘掉，存进船的货舱里 —— 这样"船上的人不占格、
 * 不吃攻击、不受地形影响"全部自动成立。上船要花掉那个单位这一回合，
 * 所以"撤退"和"上岸进攻"之间有真实的时间成本。
 */
function doLoad(s: GameState, ferryId: string, cargoId: string): ActionResult {
  const ferry = unitById(s, ferryId);
  if (!ferry) return { ok: false, reason: '船不存在' };
  if (ferry.owner !== s.current) return { ok: false, reason: '这不是你的船' };

  /*
   * 不再拦"非地球"。装卸本来就是"两个同图单位贴身"，那张图是什么无所谓：
   * 月面基地补给、空间站对接都要走这条。跨图由下面那条同图判定挡住，
   * 那才是真正要防的错（坐标再近也隔着一个天空）。
   */
  const ferryDef = utype(s, ferry.type);
  // "能不能装、能装谁、装几个"全在兵种数据的 carry.hold 上，这里只读不猜。
  const hold = holdOf(ferryDef);
  if (!hold) return { ok: false, reason: '这个单位没有货舱' };
  if (ferry.acted) return { ok: false, reason: '这条船本回合已经装卸过了' };

  const cargo = unitById(s, cargoId);
  if (!cargo) return { ok: false, reason: '目标单位不存在' };
  if (cargo.owner !== s.current) return { ok: false, reason: '不能载别人的部队' };

  const cargoDef = utype(s, cargo.type);
  // 身份判定（水路/建筑/白名单……）也归数据：拒绝理由由 canHold 给，
  // 这样面板、AI、规则书说的是同一句话。
  const verdict = canHold(ferryDef, cargoDef);
  if (!verdict.ok) return { ok: false, reason: verdict.reason };
  if (stowedUnitsOfCarrier(cargo).length > 0 || deckOf(cargo).length > 0) {
    return { ok: false, reason: '装有单位的载具不能再被装载' };
  }
  if (cargo.acted) return { ok: false, reason: '这个单位本回合已经行动过了' };
  if (boardIdOf(cargo) !== boardIdOf(ferry)) return { ok: false, reason: '不在同一张图上，装不上' };
  /*
   * 贴身判据按**占地**算，不是按锚点。
   *
   * 2×2 的载具（航母、发射井）锚点在左上角，站在它右下角旁边时锚点距离是 3：
   * 画面上两个人明明挨着，规则却说"要贴着船"。这和建造距离那次是同一个坑
   * （见 buildSiteError 里"整块地到工匠最近一格"）。
   */
  if (distBetweenUnits(s, ferry, cargo) !== 1) return { ok: false, reason: '要贴着船才能上船' };

  /*
   * 容量按**两层**算（2026-12-02）：`hold.max` 是一个货箱装几个，
   * 货箱数量看 `carry.pods`（缺省 1）。既有载具只写了 `hold.max`，
   * 所以总容量 = 原来的数 × 1，一个不差。
   */
  const load = ferry.cargo ?? [];
  if (load.length >= holdCapacityOf(ferryDef)) {
    return { ok: false, reason: `这条船装满了（${holdCapacityOf(ferryDef)}）` };
  }

  // 上船：从棋盘上摘下来，整个对象存进货舱。
  //
  // `moved` / `acted` **原样保留**，不强行写成 true：加强渡船要知道
  // "这个兵本回合到底动没动过"——一律抹成 true，那份信息就没了，
  // 下船时只能按"谁也不能再动"处理。
  // （`acted` 在上面的前置里已经确认是 false，真正的差别在 `moved`。）
  s.units = s.units.filter((u) => u.id !== cargo.id);
  ferry.cargo = [...load, { ...cargo, x: ferry.x, y: ferry.y }];
  ferry.acted = true;

  // 2027-01-02 用户：登船/下船不写战报。
  return { ok: true, state: s };
}

/** 枚举货舱里任一单位可上岸的落点。 */
/**
 * 船周围能卸下货的那几格。
 *
 * `cargo` 可选（2026-12-02 我们加的"点名卸货"）：不传就按"任一乘客能站"算
 * （main 原来的口径）；传了就只按那**一个人**算——2×2 的兵和一格的小兵
 * 能站的地方本来就不一样，高亮必须跟着选中的那个人走。
 */
export function unloadSiteIndices(s: GameState, ferry: Unit, cargo?: Unit): number[] {
  if (!ferry.cargo?.length) return [];
  const only = cargo ?? null;
  const board = boardStateOf(s, ferry);
  const size = footprintOf(board, ferry);
  const out: number[] = [];
  for (let y = Math.max(0, ferry.y - 1); y <= Math.min(board.h - 1, ferry.y + size); y++) {
    for (let x = Math.max(0, ferry.x - 1); x <= Math.min(board.w - 1, ferry.x + size); x++) {
      const candidates = only ? [only] : ferry.cargo;
      if (candidates.some((one) => unloadSiteError(board, ferry, one, x, y) === null)) {
        out.push(idxOn(s, boardIdOf(ferry), x, y));
      }
    }
  }
  return out;
}

export function unloadProblem(s: GameState, ferry: Unit, cargo: Unit, x: number, y: number): string | null {
  /*
   * 2026-12-03 合并 main：main 把这段抽成了 `unloadSiteError`（按"船那张图的投影"判）。
   * 结构用 main 的，**越界判定沿用我们的 `inBoundsOn`**——它显式带上图 id，
   * 多图护栏认得出来；`inBounds(view, ...)` 是在投影上判，护栏看不见是哪张图。
   */
  return unloadSiteError(boardStateOf(s, ferry), ferry, cargo, x, y);
}

function unloadSiteError(view: GameState, ferry: Unit, cargo: Unit, x: number, y: number): string | null {
  // `view` 已经是船那张图的投影，所以直接用它的宽高判越界就够了
  if (!inBoundsOn(view, boardIdOf(ferry), x, y)) return '目标越界';
  if (distToUnit(view, { x, y }, ferry) !== 1) return '只能在船边一格下船';
  const n = footprintOf(view, cargo);
  for (let dy = 0; dy < n; dy++) {
    for (let dx = 0; dx < n; dx++) {
      if (blockedFor(view, x + dx, y + dy, cargo)) return '那里上不了岸';
    }
  }
  return canStandAt(view, x, y, cargo.type, { moving: cargo }) ? null : '那一格已经有人了';
}

/**
 * 下船：把人放到相邻的空地上。
 *
 * 落点用 blockedFor 判：不能是水、不能是高山、不能是敌方城市格。
 *
 * ── 加强渡船（2026-10-31）──────────────────────────────────────────────
 * 默认规则是"下船即罚站"：这一回合不能再动也不能再打。否则运输船就成了一条
 * 隔河空投骑兵连的传送门。但罚站也把"过河进攻"整条路堵死了——船靠岸那一回合
 * 什么都做不了，等于白送对方一轮。
 *
 * 现在的口径是：**下船那一刻还没行动过的兵，允许它照常行动一次**。
 * 三条边界把它锁在"一次"上：
 *   1. `cargo.acted !== true`：本回合已经行动过的（打过、或打完又动过）不给；
 *   2. `cargo.ferryBoostTurn !== s.turn`：同一个兵**一回合只吃一次**，
 *      换一条船再卸也不行——否则两艘船能把一次冲锋拆成两段；
 *   3. 只免掉"下船罚站"，不动行动次数：攻击仍受 burst / attacksLeft 约束。
 *
 * 落地时一律 `moved: false, acted: false`。原因是**下船必然发生在下一回合**：
 * 装船占掉船的一次装卸，下船还要再占一次，所以中间一定隔着一个回合边界。
 * 舱里带着的 `moved` 是上一轮的值，拿它当"这个兵这回合走没走过"就是读旧账了。
 */
function doUnload(
  s: GameState,
  ferryId: string,
  cargoId: string,
  x: number,
  y: number,
): ActionResult {
  const ferry = unitById(s, ferryId);
  if (!ferry) return { ok: false, reason: '船不存在' };
  if (ferry.owner !== s.current) return { ok: false, reason: '这不是你的船' };

  const ferryDef = utype(s, ferry.type);
  if (!holdOf(ferryDef)) return { ok: false, reason: '这个单位没有货舱' };
  if (ferry.acted) return { ok: false, reason: '这条船本回合已经装卸过了' };

  const load = ferry.cargo ?? [];
  const cargo = load.find((u) => u.id === cargoId);
  if (!cargo) return { ok: false, reason: '船上没有这个单位' };
  if (cargo.hp <= 0) {
    ferry.cargo = load.filter((u) => u.id !== cargoId);
    return { ok: false, reason: '该单位已在载具中阵亡' };
  }

  /*
   * 落点判定全部按**船所在的那张图**：越界、占地、能不能站，都是那张图的格子。
   * 以前这里读的是地球的格子表，在月球/空间站上下船会拿到"地球上同一坐标"
   * 的地形——一个明明能站的地方被说成上不了岸，反过来也成立。
   */
  const reason = unloadProblem(s, ferry, cargo, x, y);
  if (reason) return { ok: false, reason };

  ferry.cargo = load.filter((u) => u.id !== cargoId);

  /**
   * 这个兵能不能吃「加强渡船」：本回合没行动过，而且这一回合还没吃过。
   *
   * 注意判的是**它自己**的行动状态，不是船的。船的 `acted` 管的是
   * "这条船本回合还能不能再装卸"（上面已经查过），两件事不能混。
   */
  const boosted = cargo.acted !== true && cargo.ferryBoostTurn !== s.turn;
  const landed: Unit = {
    ...cargo,
    x,
    y,
    // 吃不到加强的照旧罚站（走也不能走、打也不能打）；
    // 吃到的按新回合处理：这一轮它还没动过，移动力和出手都还在。
    moved: !boosted,
    acted: !boosted,
    ...(boosted ? { ferryBoostTurn: s.turn } : {}),
  };
  if (ferry.board !== undefined) landed.board = ferry.board;
  else delete landed.board;
  s.units.push(landed);
  ferry.acted = true;

  // 2027-01-02 用户：登船/下船不写战报。
  return { ok: true, state: s };
}

function buildOutOfRange(
  s: GameState,
  builder: Unit,
  x: number,
  y: number,
  size: number,
  reach: number,
  overWater: boolean,
): boolean {
  const cx = Math.min(Math.max(builder.x, x), x + size - 1);
  const cy = Math.min(Math.max(builder.y, y), y + size - 1);
  const gap = Math.abs(builder.x - cx) + Math.abs(builder.y - cy);
  /*
   * `-1` = 覆盖整张图（空间站核心舱在自己站上建舱段就是这种，见 `buildRange`）。
   * 这时候距离这一条直接放行，别的条件一条不少。
   */
  if (reach < 0) return false;
  return gap > reach && !(overWater && bridgeChainOk(builder, x, y, s));
}

/** 先枚举距离内的锚点，再沿用建造动作的选址判定和棋盘顺序。 */
export function buildSiteIndices(s: GameState, def: UnitTypeDef, builder: Unit): number[] {
  const boardId = boardIdOf(builder);
  const board = boardStateOf(s, builder);
  const size = footprintOf(board, def.id);
  const reach = def.buildRange ?? CONFIG.buildRange;
  const overWater = Boolean(isBridgeDef(def));
  const range = Math.max(0, reach, overWater ? BRIDGE_CHAIN_RANGE : 0);
  const radius = Number.isNaN(range) ? Infinity : range;
  const minX = Math.max(0, Math.ceil(builder.x - radius - size + 1));
  const minY = Math.max(0, Math.ceil(builder.y - radius - size + 1));
  const maxX = Math.min(board.w - 1, Math.floor(builder.x + radius));
  const maxY = Math.min(board.h - 1, Math.floor(builder.y + radius));

  const out: number[] = [];
  for (let y = minY; y <= maxY; y++) {
    for (let x = minX; x <= maxX; x++) {
      if (buildOutOfRange(board, builder, x, y, size, reach, overWater)) continue;
      if (buildSiteError(board, def, builder, x, y) === null) out.push(idxOn(s, boardId, x, y));
    }
  }
  return out;
}

/**
 * 建造选址检查：这一格（或这 2×2 块）能不能让这个建造者在这儿盖这个建筑。
 *
 * 规则和 AI 共用这一份。以前 AI 自己复制了一套"扫周围九格"的判据，
 * 结果规则改了它不知道——它会提出一个必被拒绝的 BUILD，而执行方
 * 遇到非法动作就中断整回合。判据只能有一处。
 *
 * 返回 null = 可以建；否则是给人看的理由（AI 直接丢掉这个候选）。
 */
export function buildSiteError(
  s: GameState,
  def: UnitTypeDef,
  builder: Unit,
  x: number,
  y: number,
): string | null {
  const n = footprintOf(s, def.id);
  const overWater = !!isBridgeDef(def);

  /*
   * 盖房子也要看时代：二代的工匠修不了四代的造船厂。
   *
   * 2026-11-08 删掉"军工供货"之前，这条是被顺手挡住的——早修起来也造不出东西，
   * 于是"落成即废"那一关把它拒了。现在产兵建筑按**自己的时代**产出，
   * 二代修出来的造船厂直接能下四代的船，一步跨两个时代。所以必须显式拦。
   *
   * 只对显式声明的跨代项目借用己方城市时代。上级造船厂等仍要求相应时代的工匠。
   */
  const builderDef = utype(s, builder.type);
  if (def.era > productionEraFor(builderDef, def.id, s, builder.owner)) {
    if (builderDef.cityEraUnlocks?.includes(def.id)) {
      return `${def.name}需要己方拥有「${eraDef(def.era).name}」或更高时代的城市`;
    }
    return `${def.name}要「${eraDef(def.era).name}」的工匠才修得起来`;
  }

  // 占地逐格过一遍：界内、空着、地形合规。
  // 2×2 的建筑只要有一格落空，整块就不算数——部分落在水里再补半间房，
  // 是没法解释给玩家听的。
  for (let dy = 0; dy < n; dy++) {
    for (let dx = 0; dx < n; dx++) {
      const tx = x + dx;
      const ty = y + dy;
      if (!inBoundsOn(s, boardIdOf(builder), tx, ty)) return '目标越界';
      if (boardIdOf(builder) === EARTH && s.mineSites?.some(m => m.x === tx && m.y === ty)) {
        return '矿区须留给地面部队驻守，不可建造';
      }
      const tile = tileAtOn(s, boardIdOf(builder), tx, ty);
      if (!tile) return '目标越界';
      /*
       * 占位（2026-12-31 用户定）：建造只排除**敌方**的兵和建筑——同一方（含友军）的单位
       * 站着的地方照样能盖（和站位规则一致：自家/友军建筑能站人、单位和建筑能同格）。
       * 以前这里 `unitInLayerOn` 一律拒「这里有单位或建筑」，于是自己城里站满兵就盖不了
       * 工业园/碉堡，明明「单位+建筑同格」是规则允许的。
       */
      const here = unitInLayerOn(s, boardIdOf(builder), tx, ty);
      if (here && here.owner !== builder.owner && !sameTeam(s, here.owner, builder.owner)) {
        return '这里已经有敌方单位或建筑了';
      }

      // 敌方的城里不许动土。
      //
      // 城格是对方的领土：在别人城墙里面砌一座箭塔、或者跨着敌城架一段桥，
      // 等于不费一兵就插了面旗。以前只判「这里是空地」，于是可以趁城刚易手、
      // 出兵位还空着的一瞬间把一块建筑塞进去，等于凭空在敌国境内落一颗钉子。
      // 废墟也不例外——废墟仍挂在原主名下，重建是另一套流程。
      const host = cityAt(s, tx, ty);
      if (host && !isActiveCity(host)) return '这座城市已成废墟，先派兵入驻重建';
      const hostOwner = host?.owner;
      if (hostOwner && hostOwner !== builder.owner) {
        return '这里属于敌方城市，不能在里面建造';
      }

      // 地形要求写在数据里（buildOn）：军营要平地/丘陵，桥要水面
      // 要有 `placement` 能力才算选址约束（数据仍在 buildOn）
      if (def.buildOn && hasFlag(def, 'placement')) {
        if (!def.buildOn.includes(tile.terrain)) {
          const names = def.buildOn.map((t) => terrainNameOf(t)).join('、');
          return `${def.name} 只能建在${names}上`;
        }
      } else if (!terrainPassable(tile.terrain)) {
        return '水面和高山上不能建造';
      }
      if (bridgeAt(tile)) {
        return '桥面上不能再盖东西';
      }
    }
  }

  if (overWater) {
    // 桥只能跨"一窄条水"：要有一侧是陆地，否则是一片汪洋，架不起来
    const touchesLand = DIRS.some(([dx, dy]) => {
      const nb = tileAtOn(s, boardIdOf(builder), x + dx, y + dy);
      return !!nb && terrainPassable(surfaceTerrain(nb));
    });
    if (!touchesLand) return '这里四面都是水，架不了桥';
  }

  // 邻里要求：军营的"必须临水"、炼丹炉的"山边或灵田边"都走这一条。
  //
  // 占地的每一格**连同它自己的四邻**一起看：2×2 的建筑可能一半压在山脊上、
  // 一半落在平地，只扫外圈会把"山就在房子底下"漏掉，而玩家看到的是
  // "我这炉子明明靠着山"。军营不受影响——它的 buildOn 本来就禁止建在水上。
  //
  // 判据必须走 adjacentRequirementOf，**不要**在这里再写一遍 `terrain === 'water'`。
  // 以前就是各写一份：界面上的建造高亮用 `adjacentToWater`（它把桥面也算水面），
  // 这里只认 `water`，于是"在桥头扎营"会被高亮成可建、点下去才回一句"必须扎在水边"。
  const adjacent = adjacentRequirementOf(def);
  if (adjacent && !adjacentSatisfied(s, boardIdOf(builder), x, y, n, adjacent, builder.owner)) {
    return `${def.name}${adjacentRequirementText(def, (id) => s.unitTypes[id]?.name ?? id)}`;
  }

  /*
   * 2026-12-16 用户：「城市里面造建筑如果把 3 个格子都占用的话，最后一个格子会阻止玩家操作，
   * 但是这个保护是在能拆除单位之前的东西，现在不需要了，直接把这个保护撤掉。」
   * 所以这里不再拦"最后一个出兵位"——城全被占满是玩家自己的选择，能拆回来。
   */

  // 距离：绝大多数建筑按 CONFIG.buildRange 算；少数"本来就要盖在远处"的
  // （海上钻井平台）在兵种数据里自己写一个更大的数——放宽的只是距离，
  // 选址条件照旧一条不少。
  //
  // 2×2 的建筑按**整块地到建造者的最近一格**算，不是按左上角锚点：
  // 锚点算法下，贴着它右下角站也会被拒（"离得太远"），玩家没法从画面推出规则。
  // n = 1 时这个式子和 `distance(builder, {x,y})` 完全一样。
  /*
   * 距离看**建造者**的 `buildRange`，不是被建的那个。
   *
   * 原来这里读的是 `def.buildRange`（要建的东西），那是"海上钻井平台
   * 可以离岸远一点"的用法。空间站核心舱是反过来的：**它自己**要能够到
   * 整站的甲板，所以 `-1` 写在它身上。两处都要认，取两者里更宽的：
   * 被建的东西自己写了大数（钻井平台）也仍然有效。
   */
  const builderReach = utype(s, builder.type).buildRange;
  const reach = builderReach === -1 ? -1 : Math.max(
    builderReach ?? CONFIG.buildRange,
    def.buildRange ?? CONFIG.buildRange,
  );
  if (buildOutOfRange(s, builder, x, y, n, reach, overWater)) {
    return overWater
      ? `建造者离得太远（最多 ${reach} 格；桥可以沿已有的桥面再往外接两节）`
      : `建造者离得太远（最多 ${reach} 格）`;
  }

  /*
   * 扩展自己的上限（每颗星球每方一座接驳站这类）。
   *
   * 放最后：通用条件先给出更基础的理由（"离得太远"比"已经有一座了"更该先说）。
   * 传进来的 `s` 已经是**建造者那张图**的投影，所以扩展可以直接数
   * `state.units`——那就是这颗星球上的全部东西。
   */
  for (const e of activeExpansions(s)) {
    const reason = e.hooks.buildProblem?.({
      state: s,
      player: builder.owner,
      typeId: def.id,
      x,
      y,
    });
    if (reason) return reason;
  }

  return null;
}

/**
 * 对一个 n×n 块里的每一格做一次判断，任一成立就返回 true。
 *
 * 选址里"临水""是不是全是陆地"这类条件说的都是整块地，不是锚点那一格。
 */
function levelProductionBan(s: GameState, owner: PlayerId, target: UnitTypeDef): string | undefined {
  if (s.config.level?.banUnits?.includes(target.id)) return `这一关禁用「${target.name}」`;
  if (isChallengeUnitBanned(s, owner, target.id)) return `困难模式挑战禁用「${target.name}」`;
}

function doBuild(
  s: GameState,
  unitId: string,
  unitTypeId: string,
  x: number,
  y: number,
): ActionResult {
  const builder = unitById(s, unitId);
  if (!builder) return { ok: false, reason: '建造者不存在' };
  if (builder.owner !== s.current) return { ok: false, reason: '这不是你的单位' };
  const builderDef = utype(s, builder.type);
  if (!builderDef.builds || builderDef.builds.length === 0) {
    return { ok: false, reason: `${builderDef.name} 不是建造单位` };
  }
  const bp = buildPowerSpecOf(builderDef);
  /* `sitesPerTurn: -1` = 不占回合、可连立（原 `buildsFree`，空间站核心舱）。 */
  const freeSites = bp?.sitesPerTurn === -1;
  /*
   * "已经行动过"这条闸对**不占回合的工人**（`sitesPerTurn: -1`）不生效：
   * 它一回合就是拿来连造好几座的，被自己第一座挡住就没法用了。
   */
  if (builder.acted && !freeSites) {
    return { ok: false, reason: '该单位本回合已经行动过' };
  }
  /*
   * 施工按**建造者所在的那张图**结算：月面上的工程队盖的是月面的格子。
   * `st` 是只读投影，真正的变更（扣钱、落单位）仍然写在 `s` 上。
   */
  const st = boardStateOf(s, builder);

  if (!builderDef.builds.includes(unitTypeId)) {
    return { ok: false, reason: `${builderDef.name} 不会建造这个` };
  }
  /* 每回合能**新建**几座工地（2026-12-30 建筑系统重构）：默认 1；-1 = 不限（不占回合）。 */
  if (!freeSites) {
    const quota = Math.max(1, bp?.sitesPerTurn ?? 1);
    const built = builder.custom?.['build:newSites'] as { turn?: number; count?: number } | undefined;
    const used = built && built.turn === s.turn ? built.count ?? 0 : 0;
    if (used >= quota) {
      return { ok: false, reason: `${builderDef.name} 每回合只能新建 ${quota} 座工地` };
    }
  }

  const def = s.unitTypes[unitTypeId];
  if (!def) return { ok: false, reason: '本局没有这个建筑' };
  if (def.category !== 'building') return { ok: false, reason: '只有建筑可以修建' };
  // 关卡禁造也适用于现场施工。已部署的桥梁和建筑仍可使用。
  if (!canUseType(s, builder.owner, unitTypeId)) {
    const ban = levelProductionBan(s, builder.owner, def);
    if (ban) return { ok: false, reason: ban };
    return { ok: false, reason: `${def.name} 不在本局的选用名单里` };
  }

  /*
   * 落成即废的产兵点不许修。
   *
   * 产兵建筑按**自己的档位**出兵（见 doRecruit 的 camp 分支），所以"建起来之后
   * 有没有东西可造"完全由它的白名单和自己的时代决定，与后方城市无关。
   * 带白名单的产兵点如果白名单里全是更高代的东西，修好也是一块石头——
   * 玩家花了 460 金买到一块石头，而界面上不会告诉他这一点。
   *
   * 判据放在这里而不是各个包里：包只管数据，规则管"这笔钱花得对不对"。
   * 军营不受影响——它的白名单是空的，什么时代落成都能出那一代的兵。
   */
  const usable = produceUsableCount(def, s.unitTypes, def.era);
  if (usable === 0) {
    const need = (produceOf(def)?.units ?? [])
      .map((id) => s.unitTypes[id])
      .filter((u): u is UnitTypeDef => !!u)
      .reduce((m, u) => Math.min(m, u.era), 99);
    return {
      ok: false,
      reason: `${def.name}现在建起来一艘都造不出来（要到「${eraDef(need).name}」）。先升时代，或者改修低一档的。`,
    };
  }

  /* 2026-12-30 建筑系统重构：**不再有续建**——工人只立新工地，进度全由建造光环在回合末给。 */
  const problem = buildSiteError(st, def, builder, x, y);
  if (problem) return { ok: false, reason: problem };

  const price = recruitResCost(s, s.current, def);
  if (!canPay(s.players[s.current], price)) {
    return {
      ok: false,
      reason: `资源不足（需要 ${costLabel(price)}，${missingLabel(s.players[s.current], price)}）`,
    };
  }
  payRes(s.players[s.current], price);

  // 建造点数：动工那一刻把工兵的能力投进去。投够了当回合就成型，
  // 投不够就先落一个工地，之后每回合末由**工人的建造光环**给半径内的工地上进度。
  const need = buildCostOf(def);
  const power = Math.max(0, Math.round(bp?.power ?? 0));
  const done = Math.min(power, need);
  const unfinished = done < need;

  s.units.push({
    id: `u${s.nextUnitSeq++}`,
    type: def.id,
    owner: s.current,
    x,
    y,
    hp: def.maxHp,
    kills: 0,
    moved: true,
    acted: true,
    ...(unfinished ? { buildDone: done, buildNeed: need } : {}),
    // 在月球上盖的就留在月球上（地球建筑没有这个字段 = 缺省地球）
    ...(boardIdOf(builder) === EARTH ? {} : { board: boardIdOf(builder) }),
  });
  /* 记一笔本回合新建了几座（每回合配额 `sitesPerTurn`）。 */
  if (!freeSites) {
    const prev = builder.custom?.['build:newSites'] as { turn?: number; count?: number } | undefined;
    const count = prev && prev.turn === s.turn ? (prev.count ?? 0) + 1 : 1;
    builder.custom = { ...(builder.custom ?? {}), 'build:newSites': { turn: s.turn, count } };
  }

  // 桥建成才把那一格换成桥面：工地桥不许提前通车（船也要先绕）
  if (isBridgeDef(def) && !unfinished) {
    const built = s.units[s.units.length - 1];
    if (built) layUnitBridge(s, built);
  }

  /*
   * 建造要占掉这个单位的整回合——除非它是"不占回合的工人"（`sitesPerTurn: -1`，
   * 原 `buildsFree`：空间站核心舱 `move: 0`，一回合要连造好几座）。
   */
  if (!freeSites) {
    builder.moved = true;
    builder.acted = true;
  } else {
    /* 不占回合的工人也不该被"这一回合已经行动过"挡住（新入轨带 acted:true）。 */
    builder.moved = false;
    builder.acted = false;
  }

  // 建造/开始修建不写战报（2027-01-02 用户：产兵、建造建筑、升级时代都不写战报）。
  return { ok: true, state: s };
}

/** 通用树可跨水陆、空地和占地尺寸。暂时站不下仍能看路线，但不能扣钱落子。 */
export function musouEvolutionRestriction(s: GameState, u: Unit, toType: string): string | null {
  if (s.config.level?.musou?.evolution !== 'general-v1') return null;
  const def = s.unitTypes[toType];
  if (!def) return '本局没有这个兵种';
  const blocked = heroBlocked(s, u.owner, def);
  if (blocked) return blocked;
  const cargo = u.cargo ?? [];
  if (cargo.length > holdCapacityOf(def) || cargo.some((pax) => !canHold(def, utype(s, pax.type)).ok)) {
    return '新兵种装不下现有乘员，请先卸载';
  }
  if (deckOf(u).length > (deckSpecOf(def)?.capacity ?? 0)) return '甲板容量不足，请先放飞舰载机';
  const moving = { ...u, type: toType };
  const mods = modulesOf(u);
  if (mods.length > 0) {
    /* 换型后的机体要能装得下现有的模块：先拷一份新机体的模块表，逐个验兼容 */
    const kept: string[] = [];
    for (const id of mods) {
      const module = moduleById(id);
      if (!module || !fitsFrame(moving, def, module)) return '新机体不兼容现有模块，请先拆卸';
      kept.push(id);
    }
    patchArmorState(moving, { modules: kept });
  }
  if (!canStandAt(s, u.x, u.y, toType, { moving })) {
    if (footprintOf(s, moving) > 1) return '请移到能容纳 2×2 占地的空位';
    if (isNaval(def)) return '请移到可通航的浅滩或桥面';
    return airLayer(def) ? '此格上空已被占用，请先移开' : '当前格无法落脚，请先移到空地';
  }
  return null;
}

/** 关卡和挑战对升城的限制，同时适用于手动升级和无双进化。 */
export function cityUpgradeRestriction(s: GameState, owner: PlayerId): string | null {
  if (s.config.level?.seats?.noUpgrade?.includes(owner)) return '这座城市升不上去';
  if (isChallengeUpgradeForbidden(s, owner)) return '困难模式挑战禁止升级时代';
  return null;
}

/** 按时代差额增强城防，保留已有损伤和「要塞」等额外加成。 */
export function cityDefenseAfterUpgrade(city: City, to: EraDef): Pick<City, 'era' | 'hp' | 'maxHp' | 'armor'> {
  const from = eraDef(city.era);
  const hpGain = to.cityMaxHp - from.cityMaxHp;
  const maxHp = city.maxHp + hpGain;
  return {
    era: to.level,
    hp: Math.min(maxHp, city.hp + hpGain),
    maxHp,
    armor: city.armor + to.cityArmor - from.cityArmor,
  };
}

/** 进化按钮和实际结算共用。只追到新兵种的时代，不倒退、不因第二名守军跟上而重复升城。 */
export function musouCityUpgrades(
  s: GameState,
  owner: PlayerId,
  toType: string,
): { city: City; era: EraDef }[] {
  if (!isMusouPlayer(s, owner) || cityUpgradeRestriction(s, owner)) return [];
  const limit = Math.min(s.unitTypes[toType]?.era ?? 0, eraCeilingOf(s));
  const upgrades: { city: City; era: EraDef }[] = [];
  for (const city of citiesOf(s, owner)) {
    if (!isActiveCity(city) || city.hp <= 0 || city.era >= limit) continue;
    // 第三关能从青铜直接追到火器。逐级检查科技路线，免费只免金币，不跳过解锁条件。
    let projected = city;
    while (projected.era < limit) {
      const next = upgradeTargetOf(s, projected);
      if (!next || next.blocked || next.cost === null || next.era.level <= projected.era || next.edge.to > limit) break;
      projected = { ...projected, ...cityDefenseAfterUpgrade(projected, next.era) };
    }
    if (projected.era > city.era) upgrades.push({ city, era: eraDef(projected.era) });
  }
  return upgrades;
}

/** 手动升级城市时代。 */
function doUpgrade(s: GameState, cityId: string): ActionResult {
  const city = cityById(s, cityId);
  if (!city) return { ok: false, reason: '城市不存在' };
  if (city.ruined) return { ok: false, reason: '这座城市已成废墟，入驻并重建后才能升级' };
  if (city.owner !== s.current) return { ok: false, reason: '只能升级自己的城市' };
  /*
   * 关卡把这一席锁在"升不上去"（`seats.noUpgrade`，2026-12-06）。
   *
   * 主线那伙人的设定是"抢来什么城就用什么城"：AI 的升级评分里有一条
   * "对手时代更高就 +26"（AI 别被科技甩开），和这个设定直接冲突，
   * 光调参数改不掉——只能在这里拒。
   *
   * 排在费用检查**之前**：钱不够是"再攒攒"，这一条是"这条路根本走不通"，
   * 玩家/AI 看到的原因不一样，下一步动作也不一样（和上面路线 `blocked` 同一个道理）。
   */
  const restriction = cityUpgradeRestriction(s, city.owner);
  if (restriction) return { ok: false, reason: restriction };

  const target = upgradeTargetOf(s, city);
  const cost = target ? target.cost : null;
  if (cost === null) {
    // 封顶有两种，说法不能一样：真到表底、和"这一局没开那一层"。
    // 后者要指出路（哪个包能打开），不然玩家会以为科技线到此为止。
    const cap = eraCeilingOf(s);
    const locked = lockedEraPacks(s.config.expansionIds);
    if (cap < ERAS.length && locked.length > 0) {
      return {
        ok: false,
        reason: `已经是最高时代（没开${locked.map((n) => `「${n}」`).join('、')}，科技线到${eraDef(cap).name}封顶）`,
      };
    }
    return { ok: false, reason: '已经是最高时代' };
  }

  // 路线上的额外条件（`requires`）。放在钱之前：钱不够是"再攒攒"，
  // 条件不满足是"这条路现在走不了"，两者的下一步动作不一样。
  if (target!.blocked) return { ok: false, reason: target!.blocked };

  const player = s.players[s.current];
  if (player.gold < cost) return { ok: false, reason: `金币不足（需要 ${cost}）` };

  player.gold -= cost;
  applyCityUpgrade(s, city, target!.era);
  return { ok: true, state: s };
}

/** 手动付费或进化联动都只记录一次升城。 */
function applyCityUpgrade(s: GameState, city: City, to: EraDef, _fromEvolution = false): void {
  Object.assign(city, cityDefenseAfterUpgrade(city, to));
  if (city.owner && !(s.upgradedSeats ?? []).includes(city.owner)) {
    (s.upgradedSeats ??= []).push(city.owner);
  }
  /* 「世界事件：时代升级」（R4 / D3「常态」用，2026-12-24 晚加）：有主、非废墟的城把时代升高了 */
  if (city.owner && city.ruined !== true) {
    fireWorldEvent(s, 'era', city.owner);
  }

  // 升级时代不写战报（2027-01-02 用户）。
}

/**
 * 产兵点能往哪些格子出兵。
 *
 * 城市和军营各有一套扫描（城要看四周的水面，营要沿自家所有格子往外一圈），
 * 而界面现在也要用这份结果——"临水的城挨着好几片水域时自己选从哪下水"
 * 得先把可选的格子点亮。所以判据只留这一份，规则和界面都从这里取。
 */
export function extraProductionReady(s: GameState, source: ProduceSource): boolean {
  return activeExpansions(s).some((e) => e.hooks.extraProduction?.({ state: s, source }));
}

/** 正常落点已满时只拓一圈。预览与结算都由原规则检查占位、地形、层和城市。 */
export function recruitSpawnCells(
  s: GameState,
  cityId: string | undefined,
  campId: string | undefined,
  unitTypeId: string,
  usedExtra?: () => void,
): Array<{ x: number; y: number }> {
  const normal = normalRecruitCells(s, cityId, campId, unitTypeId);
  if (normal.length || !activeExpansions(s).some((e) => e.hooks.extraProduction)) return normal;
  const def = s.unitTypes[unitTypeId];
  const camp = campId ? unitById(s, campId) : undefined;
  const city = !campId && cityId ? cityById(s, cityId) : undefined;
  if (!def || (!camp && (!city || !isActiveCity(city)))) return normal;
  const source: ProduceSource = camp ? { kind: 'camp', camp } : { kind: 'city', city: city! };
  if (!extraProductionReady(s, source)) return normal;
  const site = camp ?? city!;
  const board = boardIdOf(site);
  const ring = camp || isNaval(def) ? 2 : 1;
  const out = new Map<number, { x: number; y: number }>();
  // 只允许从原本地形合法且已满员的出口外扩一步，不能隔岸下水或穿山部署。
  for (const cell of normalRecruitCells(s, cityId, campId, unitTypeId, true)) {
    for (const [dx, dy] of DIRS) {
      const x = cell.x + dx;
      const y = cell.y + dy;
      if (!inBoundsOn(s, board, x, y) || distToUnit(s, { x, y }, site) !== ring) continue;
      const t = tileAtOn(s, board, x, y);
      if (!t || t.cityId || !terrainWalkableOn(def, t) || !canStandAt(s, x, y, def.id, {}, board)) continue;
      out.set(idxOn(s, board, x, y), { x, y });
    }
  }
  if (out.size) usedExtra?.();
  return [...out.values()];
}

function normalRecruitCells(
  s: GameState,
  cityId: string | undefined,
  campId: string | undefined,
  unitTypeId: string,
  ignoreUnits = false,
): Array<{ x: number; y: number }> {
  const def = s.unitTypes[unitTypeId];
  if (!def) return [];

  if (campId) {
    const camp = unitById(s, campId);
    if (!camp) return [];
    // 兵从营地外围出来。占 2×2 的军营门口有十来格，逐个四邻去掉自家的格子，
    // 拿"锚点四邻"算的话，右半边永远出不了一个人。
    const campBoard = boardIdOf(camp);
    const self = new Set(tilesOfUnit(s, camp).map((p) => idxOn(s, campBoard, p.x, p.y)));
    const seen = new Set<number>();
    const out: Array<{ x: number; y: number }> = [];
    for (const cell of tilesOfUnit(s, camp)) {
      for (const [dx, dy] of DIRS) {
        const x = cell.x + dx;
        const y = cell.y + dy;
        if (!inBoundsOn(s, campBoard, x, y)) continue;
        const k = idxOn(s, campBoard, x, y);
        if (self.has(k) || seen.has(k)) continue;
        const t = tileAtOn(s, campBoard, x, y);
        if (!t) continue;
        // 判据必须是**这个兵种**的，不是"陆军能不能走"。
        // 这里以前写 `terrainPassable()`，于是军营一圈全是水时，飞行兵也算"没地方出兵"——
        // 而它明明能停在水面上（canStandAt 放行）。规则层自己把兵卡在了产线上。
        if (!terrainWalkableOn(def, t)) continue;
        if (!canStandAt(s, x, y, unitTypeId, { ignoreUnits }, campBoard)) continue;
        seen.add(k);
        out.push({ x, y });
      }
    }
    return out;
  }

  const city = cityId ? cityById(s, cityId) : undefined;
  if (!city || !isActiveCity(city)) return [];
  if (isNaval(def)) {
    // 水军要下到城边那一格水面上——判据只有一个：**这一格船站不站得住**（`canStandAt`：
    // 地形能走、同层没别的单位）。2026-12-31 用户定：以前这里还额外写死「桥面不算」
    // （`!bridgeAt(nb)`），可船本来就能开到桥下面（`terrainWalkableOn` 对水军看河床，
    // 桥面格对船是通的）——船能开到、却不能从那儿造出来，两边两套尺子。
    // 现在统一成「船能不能站在那儿」：桥面格船站得住 → 也能从那儿下水。
    return cityTiles(city)
      .flatMap((t) => DIRS.map(([dx, dy]) => ({ x: t.x + dx, y: t.y + dy })))
      .filter((p) => {
        const nb = tileAtOn(s, boardIdOf(city), p.x, p.y);
        return !!nb && terrainWalkableOn(def, nb) && canStandAt(s, p.x, p.y, unitTypeId, { ignoreUnits }, boardIdOf(city));
      });
  }
  return cityTiles(city).filter((t) => canStandAt(s, t.x, t.y, unitTypeId, { ignoreUnits }, boardIdOf(city)));
}

/**
 * 这个产兵点能不能造这个兵——**唯一**的判据。
 *
 * 以前它散在三处：`doRecruit` 问白名单、面板问白名单、AI 一次都不问。
 * 于是"AI 在船坞里点了一条民兵"这种动作能被提出来，执行时被规则层拒掉，
 * 一整回合就白扔了。加到第三条判据（产地条件）之后，三处各写一遍必然跑偏，
 * 所以收成一条链，谁都只问它：
 *
 *   1. 建筑要用建造单位去盖，召唤物只认召唤者；
 *   2. `campOnly` —— 城市造不了，只能出自产兵建筑；
 *   3. 产兵建筑的白名单（`produce.units`）；
 *   4. 时代：产兵建筑按**自己**的时代，城市按自己的时代；
 *   5. 选卡名单（`canUseType`）；
 *   6. 产地条件：`produceNear`（贴着指定地形/单位）与扩展钩子 `produceBlocked`。
 *
 * 出兵格不在这里判：那是"站在哪儿"的问题（见 recruitSpawnCells），
 * 和"能不能造"分开，否则一座四邻全堵的营会让整条产线显示成"不能造"。
 */
export function produceAt(
  s: GameState,
  source: ProduceSource,
  target: UnitTypeDef,
): { ok: true } | { ok: false; reason: string } {
  if (target.category === 'building') {
    return { ok: false, reason: '建筑要在野外选址修建，不能从产兵点生产' };
  }
  const owner = source.kind === 'city' ? source.city.owner : source.camp.owner;
  if (!owner) return { ok: false, reason: '废墟无法产兵，先入驻重建' };
  const revival = !musouAllowsProduce(s) && isMusouPlayer(s, owner);
  if (revival) {
    if (!s.levelState?.musouRoster) return { ok: false, reason: '无双模式不能生产单位' };
    if (source.kind !== 'city' || !revivalType(s, owner, target.id)) {
      return { ok: false, reason: '无双模式只能在城市复活阵亡的开局守军' };
    }
    if (!fallenSlot(s, target.id)) return { ok: false, reason: '无双守军仍在场' };
  }
  if (!revival && target.summonedOnly) {
    return { ok: false, reason: `${target.name} 只能被召唤出来` };
  }

  const era = source.kind === 'city'
    ? source.city.era
    : productionEraFor(utype(s, source.camp.type), target.id, s, owner);

  if (source.kind === 'city') {
    if (!isActiveCity(source.city)) return { ok: false, reason: '废墟无法产兵，先入驻重建' };
    // 城市是不设限的产兵点，所以"只能由产兵建筑造"的东西要在这里显式挡掉
    if (!revival && target.campOnly) {
      return { ok: false, reason: `${target.name} 只能由产兵建筑造，城市产线不供` };
    }
  } else {
    const campDef = utype(s, source.camp.type);
    const allowed = canProduce(campDef, target);
    if (!allowed.ok) return allowed;

    // 产地条件：贴着某些地形/单位才造得出来（炼器炉挨森林出木器那一类）。
    //
    // 支持**数组**（任一满足）：青木剑要的"相邻森林 或 2 块灵田"就是两条并列。
    // 单条 spec 里的 `count` 是"至少几个"，所以第二块灵田那条写 count: 2。
    const near = hasFlag(target, 'produceNear') ? target.produceNear : undefined;
    if (near) {
      const specs = Array.isArray(near) ? near : [near];
      const n = footprintOf(s, source.camp);
      const ok = specs.some((sp) =>
        adjacentSatisfied(s, boardIdOf(source.camp), source.camp.x, source.camp.y, n, sp, owner),
      );
      if (!ok) {
        const need = specs
          .map((sp) => nearSpecText(sp, (id) => s.unitTypes[id]?.name ?? id))
          .join('，或 ');
        return { ok: false, reason: `${target.name}要在${need}旁边才造得出来` };
      }
    }
  }

  if (!revival && !eraWindowOk(s, target, era)) {
    return { ok: false, reason: `${target.name} 需要「${eraDef(target.era).name}」时代` };
  }
  /*
   * 关卡禁用：单独给一句话。
   *
   * 不分开的话，玩家看到的是 `canUseType` 那句"不在本局选用的名单里"——
   * 那是**选卡模式**的措辞，会让人以为"我还没抽到它"，而不是"这一关不许造"。
   */
  const ban = levelProductionBan(s, owner, target);
  if (ban) return { ok: false, reason: ban };
  /*
   * 困难要求「三千越甲」这类：玩家同时拥有的作战单位有上限（2026-12-09）。
   *
   * 卡在 `produceAt` 而不是界面：AI、城市产线、快捷键全都走这里，
   * 只挡界面的话，AI 照样能造满，玩家一按快捷键也绕过去了。
   * 建筑不算——墙和塔是"地皮"，不是"人头"。
   */
  {
    const cap = challengePlayerUnitCap(s);
    if (cap > 0 && isPlayerSeatInChallenge(s, owner)) {
      const have = s.units.filter(
        (u) => u.owner === owner && u.hp > 0 && utype(s, u.type).category !== 'building',
      ).length;
      if (have >= cap) {
        return { ok: false, reason: `困难模式：同时最多 ${cap} 个作战单位` };
      }
    }
  }
  if (revival) return { ok: true };
  if (!canUseType(s, owner, target.id)) {
    return { ok: false, reason: `${target.name} 不在本局选用的名单里` };
  }

  // 扩展的逃生口：境界、资源、周围要站某个人……数据说不清的都走这里。
  // 返回字符串 = 不能造，字符串本身是给玩家看的理由。
  for (const e of activeExpansions(s)) {
    const reason = e.hooks.produceBlocked?.({ state: s, source, target });
    if (reason) return { ok: false, reason };
  }

  return { ok: true };
}

function revivalType(s: GameState, owner: PlayerId, type: string): boolean {
  return !!s.levelState?.musouRoster?.some((slot) => slot.type === type) &&
    isMusouPlayer(s, owner) && !musouAllowsProduce(s);
}

function fallenSlot(s: GameState, type: string) {
  return s.levelState?.musouRoster?.find((slot) =>
    slot.type === type && !s.units.some((u) => u.id === slot.unitId && u.hp > 0));
}

/** 城市按钮和全灭判定共用，不依赖当前行动方（敌方回合也可能阵亡）。 */
export function musouRevivalOptions(s: GameState, city: City) {
  const owner = city.owner;
  const roster = s.levelState?.musouRoster;
  if (!owner || !roster || !isMusouPlayer(s, owner) || musouAllowsProduce(s)) return [];
  const source = { kind: 'city' as const, city };
  return [...new Set(roster.map((slot) => slot.type))].map((type) => {
    const def = s.unitTypes[type]!;
    const cost = recruitPriceOf(s, owner, def, source).gold;
    const allowed = produceAt(s, source, def);
    const cells = recruitSpawnCells(s, city.id, undefined, type).length;
    const gap = cost - s.players[owner].gold;
    const reason = !allowed.ok ? allowed.reason
      : city.capturedTurn === s.turn ? '下回合可复活'
      : heroBlocked(s, owner, def) ?? (
        !cells ? (isNaval(def) ? '城边没有空闲水面' : '城内没有空位')
        : gap > 0 ? '还差 ' + gap + ' 金' : '');
    return { def, cost, reason, cells };
  });
}

function doRecruit(
  s: GameState,
  cityId: string | undefined,
  campId: string | undefined,
  unitTypeId: string,
  at?: { x: number; y: number },
): ActionResult {
  const def = s.unitTypes[unitTypeId];
  if (!def) return { ok: false, reason: '本局没有这个兵种' };
  // 建筑 / 召唤物 / 名单 / 时代 / 产地这些统一走下面的 produceAt，这里只补它管不到的。
  // 装甲素体：造它之前先看供电余量。
  //
  // 为什么卡在"造"而不是"装"：只在装配时校验的话，"先囤十台光素体、等电站盖好
  // 再一次性装满"就绕开了上限——那正是这个机制唯一想防的事。素体本身也有 draw，
  // 所以"造出来"就该占额度。
  if (def.armorFrame) {
    const rep = energyReport(s, s.current);
    if (rep.headroom < (def.draw ?? 0)) {
      return {
        ok: false,
        reason: `供电不足：${def.name} 要 ${def.draw ?? 0} 点，余量只有 ${Math.max(0, rep.headroom)}`,
      };
    }
  }
  // 英雄：同一方场上只能有一个。这条在这里拦，是因为界面和 AI 两边的
  // 候选人列表都只是"能造什么"，管不了"已经有一个了"。
  // 「一个」也包括还没孵出来的那只（不死鸟的蛋），见 heroBlocked。
  // 其余"能不能造"（建筑/召唤物/campOnly/白名单/时代/选卡/产地）统一走 produceAt。
  const blocked = heroBlocked(s, s.current, def);
  if (blocked) return { ok: false, reason: blocked };

  /** 这个产兵点叫什么、能往哪些格子出兵 */
  let label = '';
  let slots: Array<{ x: number; y: number }> = [];
  /**
   * 这次"从哪儿造"。往下传给 recruitPriceOf，扩展才能按产地定不同的价
   * （修真包的宗门：同一件修士，城里卖金币，宗门里卖灵石）。
   */
  let priceSource: ProduceSource | undefined;
  let extra = false;
  const usedExtra = () => { extra = true; };

  if (campId) {
    const camp = unitById(s, campId);
    if (!camp) return { ok: false, reason: '产兵点不存在' };
    const campDef = utype(s, camp.type);
    if (!isProducer(campDef)) return { ok: false, reason: '这不是产兵建筑' };
    if (underConstruction(camp)) return { ok: false, reason: `${campDef.name} 还在施工，营门都没立起来` };
    if (camp.owner !== s.current) return { ok: false, reason: '这不是你的产兵建筑' };

    // 白名单 + 产地条件 + 时代，一处判完（和面板、AI 是同一个函数）
    const allowed = produceAt(s, { kind: 'camp', camp }, def);
    if (!allowed.ok) return allowed;
    const wait = produceCooldownLeft(s, camp, campDef);
    if (wait > 0 && !extraProductionReady(s, { kind: 'camp', camp })) {
      return { ok: false, reason: `${campDef.name}刚产出一批，还要 ${wait} 回合才能再产` };
    }
    if (wait > 0) extra = true;
    label = campDef.name;
    priceSource = { kind: 'camp', camp };

    slots = recruitSpawnCells(s, undefined, campId, unitTypeId, usedExtra);
  } else {
    const city = cityId ? cityById(s, cityId) : undefined;
    if (!city) return { ok: false, reason: '城市不存在' };
    if (city.owner !== s.current) return { ok: false, reason: '只能在自己的城市产兵' };
    label = cityName(city);
    if (!isActiveCity(city)) {
      return { ok: false, reason: '这座城市已成废墟，先派兵入驻接管' };
    }
    if (city.capturedTurn === s.turn) {
      return { ok: false, reason: `${label}刚被打下来，本回合还没恢复生产` };
    }

    const allowed = produceAt(s, { kind: 'city', city }, def);
    if (!allowed.ok) return allowed;

    slots = recruitSpawnCells(s, cityId, undefined, unitTypeId, usedExtra);
    priceSource = { kind: 'city', city };
    // 水军没有下水的位置时要说清原因：城不临水，还是水面已经站满了船
    if (isNaval(def) && slots.length === 0) {
      return { ok: false, reason: '这座城市不临水（或水面已被占），造不了船' };
    }
  }

  const player = s.players[s.current];

  // 英雄解锁：只在第一次招它时收，之后这个兵种就永久开放。
  // 记在 state 里而不是兵种表里——兵种表是全局限定的，
  // 我解锁了天使不该等于对手也解锁了天使。
  //
  // 产线折扣与英雄解锁只算一次，按钮、差额提示与实扣一致。
  const quote = productionQuote(s, s.current, def, priceSource);
  const { total: payCost, unlockFee } = quote;

  if (!canPay(player, payCost)) {
    const missing = missingLabel(player, payCost);
    return {
      ok: false,
      reason: unlockFee > 0
        ? `资源不足（英雄要 ${costLabel(quote.price)} + 解锁 ${unlockFee} 金，${missing}）`
        : `资源不足（需要 ${costLabel(payCost)}，${missing}）`,
    };
  }
  // 编制上限只在 AI 那边生效（见 ai.ts 的产兵判断），规则层不拦人。
  // 钱、格子、每回合的行动次数本身就是更硬的约束。
  //
  // 玩家指定了出水位置就用它：临水的城常挨着好几片水，不指定的话
  // 永远从列表第一格下水，想让它从另一侧绕过去也做不到。
  let slot = slots[0];
  if (typeof at?.x === 'number' && typeof at?.y === 'number') {
    const want = slots.find((p) => p.x === at.x && p.y === at.y);
    if (!want) {
      return {
        ok: false,
        reason: underwaterLayer(def)
          ? '这里无法下水（水下层已被占，或者不在产兵点旁边）'
          : '这一格没法让新兵下水（水面已被占，或者不在产兵点旁边）',
      };
    }
    slot = want;
  }
  if (!slot) {
    return {
      ok: false,
      reason: campId ? `${label}周围没有空地放下新兵` : '城市里已经站满了，先挪出位置',
    };
  }

  payRes(player, payCost);
  if (unlockFee > 0) {
    const unlocked = (s.unlocked ??= {});
    const mine = (unlocked[s.current] ??= []);
    if (!mine.includes(def.id)) mine.push(def.id);
    pushLog(s, s.current, `解锁英雄「${def.name}」，花费 ${unlockFee} 金`);
  }

  s.units.push({
    id: `u${s.nextUnitSeq++}`,
    type: def.id,
    owner: s.current,
    x: slot.x,
    y: slot.y,
    hp: def.maxHp,
    kills: 0,
    // 新兵当回合不能行动，否则等于凭空多一次攻击
    moved: true,
    acted: true,
    // 出生回合：技能那条路靠它挡"刚造出来就放大招"
    // （走位和攻击看上面两个 true，技能不查它们，所以得单独记）
    bornTurn: s.turn,
    ...(ammoOf(def) > 0 ? { custom: { [AMMO_KEY]: { left: ammoOf(def) } } } : {}),
  });

  // 新兵也可能直接落在雷上：这一格如果被人布过东西，照样触发。
  // 不这么做的后果很具体：把城门口铺满雷，就能让对面永远造不出水军。
  const fresh = s.units[s.units.length - 1];
  const slotToFill = revivalType(s, s.current, def.id) && fallenSlot(s, def.id);
  if (fresh && slotToFill && s.levelState?.musouRoster) {
    const hs = hatchSpecOf(def);
    if (hs) fresh.hatchLeft = hs.turns;
    s.levelState = {
      ...s.levelState,
      musouRoster: s.levelState.musouRoster.map((item) =>
        item === slotToFill ? { ...item, unitId: fresh.id } : item),
    };
  }
  if (fresh) applyChallengeUnitBuff(s, fresh);
  if (fresh && fresh.type === def.id && marksOf(s).length > 0) {
    enterTile(s, fresh, markApi(s));
    if (fresh.hp <= 0) sweepDead(s);
  }

  // 记一笔产出回合：produce.everyTurns > 1 的营靠它算冷却
  if (campId) {
    const camp = unitById(s, campId);
    if (camp) camp.custom = { ...(camp.custom ?? {}), lastProduceTurn: s.turn };
  }
  for (const e of activeExpansions(s)) {
    e.hooks.onProduced?.({ state: s, source: priceSource, extra });
  }

  // 困难词条：记下"玩家造出了这个兵种"（产能爬坡 +1 次 / 产能过热该兵种倍率 +1.5）。
  // 只在真的扣完钱、放出兵之后记——被拒的动作不该让价格涨。
  if (isPlayerSeatInChallenge(s, s.current)) noteChallengeProductionMade(s, s.current, def.id);
  return { ok: true, state: s };
}

/**
 * 指挥官模式下这一方的生产序列（只读副本）。普通对局返回空数组。
 */
/**
 * 这一方"怎么打"：策略 + 进攻方向。
 *
 * 两个来源，语义一样（都是"给 AI 的一句话"）：
 *   · 指挥官模式里玩家排的；
 *   · 关卡事件里作者写的（"第 6 回合起转猛攻"）。
 *
 * 2026-11-15 之前这里有一句 `if (!s.config.commanderMode) return auto`——
 * 那是"只有指挥官模式才会有这个字段"时代的护栏。关卡事件要复用同一个字段、
 * 让同一套 AI 读取逻辑生效，所以把护栏去掉了。
 *
 * 去掉是安全的：`orderDirectives` 目前只有这两处会写，普通对局读出来仍是 undefined，
 * 返回 `{ strategy: 'auto' }` 和以前一字不差。老存档、老复盘不受影响。
 */
export function orderDirectiveOf(s: GameState, player: PlayerId): OrderDirective {
  return s.orderDirectives?.[player] ?? { strategy: 'auto' };
}

export function ordersOf(s: GameState, player: PlayerId): string[] {
  return [...(s.orders?.[player] ?? [])];
}

/**
 * 每一格指定的产兵点（和 `ordersOf` 逐格对齐，空串＝哪座都行）。
 *
 * 旧存档没有这个字段：长度按序列补齐成空串，语义就是"全部不指定"，
 * 于是老存档读出来还是原来那条"AI 自己挑产兵点"的序列。
 */
export function orderSitesOf(s: GameState, player: PlayerId): string[] {
  const queue = ordersOf(s, player);
  const raw = s.orderSites?.[player] ?? [];
  return queue.map((_, i) => raw[i] ?? '');
}

/**
 * 这一格指定的产兵点还成立吗：返回 null 表示"没指定/指定得上"，否则给一句原因。
 *
 * 为什么单独抽出来：`doSetOrders` 要拦住"指定了一个不存在的城"，
 * 界面要据此把不成立的格子标红——以前只有一处用，现在两处，将来还会有第三处。
 */
export function orderSiteProblem(s: GameState, player: PlayerId, site: string): string | null {
  if (!site) return null;
  const city = s.cities.find((c) => c.id === site);
  if (city) {
    if (city.owner !== player) return '那座城不是你的';
    return null;
  }
  const camp = s.units.find((u) => u.id === site);
  if (!camp) return '这个产兵点不存在了';
  if (camp.owner !== player) return '那座军营不是你的';
  if (!isProducer(utype(s, camp.type))) return '指定的产兵点不是军营';
  return null;
}

/**
 * 指挥官模式下排生产序列。
 *
 * 只校验四件事：是不是指挥官模式、长度有没有超、点名的兵种存不存在、是不是建筑；
 * 外加一条"指定的产兵点得真的存在而且是你的"。
 * **不校验钱够不够、城市够不够高级**——那是 AI 执行时的现实约束，
 * 提前拦下来等于把"排了造不出来"这个后果替玩家抹掉，而它正是这个模式的核心取舍。
 * 同理也不校验"这座城的时代够不够造它"：让那一格空转，是这个模式要的后果。
 *
 * 空字符串是"这一格故意空着"：玩家可能想排"这回合不造、下回合造坦克"。
 * 所以中间的洞要留着（否则后面整条序列会往前挪），只把末尾的空位裁掉。
 *
 * `sites` 与 `queue` 逐格对齐。空位上的 `sites` 一律抹成空串：那一格既然
 * "这回合什么都不造"，留着产兵点只会在界面回显时对不上。
 */
/**
 * 定这一方的作战策略与进攻方向。
 *
 * 三件事要挡住：
 *   ① 普通对局没有这套东西（和 SET_ORDERS 同一道闸，理由一样）；
 *   ② 方向不能朝自己（"专打自己"没有意义，多半是界面传错了）；
 *   ③ 方向与目标只能填一种——两个都填的话，AI 不知道听哪个。
 */
function doSetDirective(s: GameState, directive: OrderDirective): ActionResult {
  if (!s.config.commanderMode) return { ok: false, reason: '普通对局没有作战策略' };

  const strategy = directive?.strategy ?? 'auto';
  if (strategy !== 'auto' && strategy !== 'rush' && strategy !== 'boom' && strategy !== 'hold') {
    return { ok: false, reason: `不认识的策略：${String(strategy)}` };
  }

  let target = directive?.target;
  if (target) {
    if ('seat' in target) {
      if (!seatsOf(s).includes(target.seat)) return { ok: false, reason: '没有这个席位' };
      if (target.seat === s.current) return { ok: false, reason: '进攻方向不能定成自己' };
    } else {
      const dx = Math.sign(target.dx ?? 0);
      const dy = Math.sign(target.dy ?? 0);
      if (!Number.isFinite(dx) || !Number.isFinite(dy) || (dx === 0 && dy === 0)) {
        return { ok: false, reason: '方向得有一个朝向（八个方向之一）' };
      }
      target = { dx, dy };
    }
  }

  s.orderDirectives = {
    ...(s.orderDirectives ?? {}),
    [s.current]: target ? { strategy, target } : { strategy },
  };
  return { ok: true, state: s };
}

function doSetOrders(s: GameState, queue: string[], sites?: string[]): ActionResult {
  if (!s.config.commanderMode) return { ok: false, reason: '普通对局没有生产序列' };

  const cleaned = queue.slice(0, CONFIG.commanderSlots).map((id) => id ?? '');
  const where = cleaned.map((id, i) => (id ? (sites?.[i] ?? '') : ''));
  while (cleaned.length > 0 && cleaned[cleaned.length - 1] === '') {
    cleaned.pop();
    where.pop();
  }

  for (let i = 0; i < cleaned.length; i += 1) {
    const id = cleaned[i] as string;
    if (!id) continue;
    // 哨兵值：这一格是"升级时代"或者"空过"，都不是兵种
    if (id === ORDER_IDLE) continue;
    if (id !== ORDER_UPGRADE) {
      const def = s.unitTypes[id];
      if (!def) return { ok: false, reason: `没有这个兵种：${id}` };
      if (def.category === 'building') {
        return { ok: false, reason: '建筑要由建造单位去盖，不能排进生产序列' };
      }
    }
    const problem = orderSiteProblem(s, s.current, where[i] ?? '');
    if (problem) return { ok: false, reason: `第 ${i + 1} 格：${problem}` };
  }

  s.orders = { ...(s.orders ?? {}), [s.current]: cleaned };
  s.orderSites = { ...(s.orderSites ?? {}), [s.current]: where };
  return { ok: true, state: s };
}

/**
 * 双人热座：把这一批计划交上去，然后把机器让给对面。
 *
 * 三条边界，都是"别把别的模式搅进来"：
 *   · 只在指挥官模式下存在（普通对局没有生产序列，更没有"交计划"这一步）；
 *   · 只在**两边都是人**时存在——人机局对面是 AI，它不需要排、也不需要等；
 *   · 不推进回合：`turn` 不动、序列不前移、不发收入。它只做两件事——
 *     记下"这一方交了"，以及把 `current` 拨到还没交的那一方去排。
 *
 * 两边都交齐之后把 `current` 拨回**这一批开始的那个人**（`planStart`），
 * 界面据此开始按回合交替推进。谁后交谁先动是不能接受的：先后手在这个游戏里
 * 是要用钱和回合去配平的东西，不能让它由"谁手慢"决定。
 */
function doPlanCommit(s: GameState): ActionResult {
  if (!s.config.commanderMode) return { ok: false, reason: '普通对局没有作战计划' };
  /*
   * 场上有电脑就不需要"互等提交"：它不用排计划，也不会点提交。
   *
   * 原来这里判的是 `aiOpponent === true`——两家局时代的写法。三家四家局里
   * 电脑可能坐在 C/D（见 `MatchConfig.aiSeats`），那两个布尔永远是 false，
   * 于是"有人机还要等人交计划"，对局就卡在那儿了。
   */
  const anyAi = (s.config.aiSeats?.length ?? 0) > 0
    || s.config.aiOpponent === true
    || s.config.aiAlly === true;
  if (anyAi) {
    return { ok: false, reason: '人机局里对面由 AI 代管，不需要互等提交' };
  }
  if (s.winner) return { ok: false, reason: '对局已结束' };

  const me = s.current;
  const ready = { ...(s.orderReady ?? {}), [me]: true };
  s.orderReady = ready;
  // 第一批：记下"从谁开始"，推进时以此为准
  s.planStart = s.planStart ?? me;

  /*
   * 交完把机器交给"下一个还没交的人"。
   *
   * 这里原来写的是 `other(me)`——只有两个席位。三人四家局里那样写会造出
   * "A、B 都交完了，C 还没排，但 A 已经开推"的死局：C 这一批根本没有序列，
   * AI 只能自己乱造。改成"按席位顺序找下一个没交的"，两边局下行为不变。
   * 已经被淘汰的席位不用等（等它等于永远开不了推）。
   */
  const pending = seatsOf(s).filter((x) => ready[x] !== true && !isEliminated(s, x));
  s.current = pending.length === 0 ? s.planStart : pending[0]!;
  return { ok: true, state: s };
}

/** 一批推完了：清掉提交标记，让两边重新排下一批 */
function doPlanEnd(s: GameState): ActionResult {
  if (!s.config.commanderMode) return { ok: false, reason: '普通对局没有作战计划' };
  s.orderReady = {};
  s.planStart = undefined;
  return { ok: true, state: s };
}

/**
 * 对局中途开关一条世界规则（2026-12-20 R2 / D 步）。
 *
 * 这是 **`TOGGLE_RULE` 动作**的本体（`applyAction` 的 switch 里直接调它）；
 * 扩展/收容物钩子想开关规则也走 `AbilityApi.setRuleOn`，它调的是同一个内部函数。
 *
 * 语义见 `docs/PLAN-WORLD-RULE-REFACTOR-2026-12-20.md` §2 的拍板记录：
 *   · 改 `config.expansionIds`（包 id 或子条目 id 都行）；
 *   · **关**：只是该规则的钩子退出（`activeExpansions` 不再包含它）——不删 `state.unitTypes`、
 *     不回滚已落地的数值（城的耐久/护甲、起始金币……都留着）；
 *   · **开**：补 `state.unitTypes`（该规则带兵时）与 `RESOURCES`（该规则带资源时）、
 *     把前置一起打开；**不补跑 `onMatchStart`**（那是在开局才该做的事）；
 *   · 写一条战报，随动作进回放。
 */
function doToggleRule(s: GameState, ruleId: string, on: boolean, by?: PlayerId): ActionResult {
  const plan = planToggleRule(s.config.expansionIds, ruleId, on);
  if (!plan.ok) return { ok: false, reason: plan.reason };
  if (!plan.changed) {
    /* 已经就是这个状态：幂等成功，不写战报、不动任何东西 */
    return { ok: true, state: s };
  }
  const closing = on ? [] : activeExpansions(s).filter(e => plan.closed.includes(e.id));
  s.config.expansionIds = plan.ids;
  for (const e of closing) e.hooks.onRuleDisabled?.({ state: s, api: abilityApi });
  // 包开了/关了，本局能查到的物品定义表跟着重建（开和关都要）
  s.itemTable = itemTableFor(plan.ids);
  if (on) {
    /*
     * 打开：把新开规则带的兵种补进 `state.unitTypes`。
     * 用 `expansionUnitsFor`（它自己会按前置/requiresPack 过滤），已有的不覆盖——
     * 局内的兵种表可能被关卡/自定义改过，别冲掉。
     */
    const units = expansionUnitsFor(plan.ids);
    for (const [id, def] of Object.entries(units)) {
      if (!s.unitTypes[id]) s.unitTypes[id] = { ...def };
    }
    /* 新开规则带的资源：登记进本局流通表（`registerResource` 幂等） */
    const livePacks = enabledExpansionIds(plan.ids);
    const liveSubs = enabledSubRuleIds(plan.ids);
    for (const id of livePacks) {
      for (const r of expansionById(id)?.resources ?? []) {
        // E1 联动开关：资源写了 requiresPack / requiresAny 的，要开着那个包才注册（照 UnitTypeDef.requiresPack）
        if (!resourceLiveUnder(r, livePacks)) continue;
        registerResource(r);
      }
    }
    for (const e of EXPANSIONS) {
      for (const r of e.subRules ?? []) {
        if (liveSubs.has(r.id)) for (const res of r.resources ?? []) {
          if (!resourceLiveUnder(res, livePacks)) continue;
          registerResource(res);
        }
      }
    }
  }
  /* 战报：说清楚「哪条规则生效 / 失效了」——随动作进回放 */
  const who = by ?? s.current;
  const name = expansionNameOf(ruleId);
  /* 关包时如果连带把依赖它的包也关了（2026-12-24），战报里点一句，别让人以为无缘无故没了 */
  const cascaded = !on
    ? plan.closed.filter((id) => !!expansionById(id) && expansionNameOf(id) !== name)
    : [];
  const text = on
    ? `${name} 开始生效`
    : cascaded.length > 0
      ? `${name} 失效（连带关掉依赖它的：${cascaded.map((id) => expansionNameOf(id)).join('、')}）`
      : `${name} 失效`;
  pushLog(s, who, text, true);
  /*
   * 「规则生效时」钩子（2026-12-20 R2 / E 步）：只在**开**的那一下调，按 `plan.opened`
   * （真正从关变开的规则 id，子条目粒度）——开包时包本身 + 包内每条子条目都会被调到；
   * 只开某一条子条目时，包本身不算「开」、不会调它；**关掉时不调**。
   * `activeExpansions(s)` 此时已经是新集合（`config.expansionIds` 上面刚改过）。
   * 这里 `plan.opened` 的 id 可能是整包 id、也可能是子条目 id，两种都要能查到那个 Expansion。
   */
  if (on) {
    const active = activeExpansions(s);
    for (const id of plan.opened) {
      const e = active.find((x) => x.id === id) ?? subRuleOwnerOf(id)?.subRules?.find((r) => r.id === id);
      e?.hooks.onRuleEnabled?.({ state: s });
    }
  }
  return { ok: true, state: s };
}

/**
 * 该交的都交了没有（界面据此决定"还差谁"还是"可以开推"）。
 *
 * 不再写死 A/B：三人四家局里每一席都要排自己那份。被淘汰的席位不算
 * （它没有兵、也没有产线，等它等于永远开不了推）。
 */
export function planBothReady(s: GameState): boolean {
  if (s.config.commanderMode !== true) return false;
  const r = s.orderReady ?? {};
  return seatsOf(s).every((x) => r[x] === true || isEliminated(s, x));
}

/**
 * 遣散单位 / 拆除建筑。
 *
 * 三条约束：
 *   · 只能动自己的（"帮对手拆塔"显然不行）；
 *   · 船里还有货就不能拆（否则货舱里的陆军凭空蒸发，玩家会以为是 bug）；
 *   · 回收按**当前造价**的四成（`CONFIG.disbandRefund`），扩展改了价就跟着变。
 *
 * 但只有完整无损的才回收，见 `disbandRefundOf`。
 *
 * 这个动作不消耗行动：拆完还能接着动别的单位，一回合拆几座是自己的事。
 */
function doDisband(s: GameState, unitId: string): ActionResult {
  const u = s.units.find((x) => x.id === unitId);
  if (!u) return { ok: false, reason: '这里已经没有单位了' };
  if (u.owner !== s.current) return { ok: false, reason: '只能拆自己的' };
  for (const e of activeExpansions(s)) {
    const problem = e.hooks.disbandProblem?.({ state: s, unit: u });
    if (problem) return { ok: false, reason: problem };
  }
  if (deckOf(u).length > 0) return { ok: false, reason: '甲板上还有舰载机，先放飞' };
  if ((u.cargo?.length ?? 0) > 0 || stowedUnitsOfCarrier(u).length > 0) {
    return { ok: false, reason: '载具里还有单位，先卸货' };
  }

  const def = utype(s, u.type);
  const refund = disbandRefundOf(s, u);
  if (refund > 0) {
    s.players[u.owner].gold += refund;
    pushLog(s, u.owner, `拆除「${def.name}」，回收 ${refund} 金`);
  } else {
    // 说清楚为什么一分钱没有，否则玩家会以为是 bug
    pushLog(s, u.owner, `遣散残破的「${def.name}」，不回收金币`);
  }
  /*
   * ── 拆掉的是桥：桥面得跟着塌（2026-12-07，用户报的）────────────────
   *
   * 用户实机报「桥拆不掉」。查下来有两层：
   *
   *   ① 桥**归玩家所有**，所以 `ATTACK` 那条路走不通（`不能攻击友军`）——
   *      这是对的，玩家不该拿枪打自家桥；
   *   ② 但走「拆除」这条路**能拆**……只是拆完**桥面还在**
   *      （`bridge` 记录没清），于是"桥没了但人照样过河"。
   *
   * ②是真 bug：`removeUnitBridge` 只有单位还活着时才管用，这里单位刚被删掉。
   * 所以先清桥面，再删单位。**顺序不能反**——`removeUnitBridge` 要按
   * `bridge.unitId` 找那一格。
   */
  if (isBridgeDef(utype(s, u.type))) removeUnitBridge(s, u);
  /*
   * 解散 = 阵亡（2027-01-02 用户定）：原来解散快死的兵可以躲过关卡「不损精兵」这类
   * `maxLosses` 判据。现在解散一个非建筑单位，也照 `killUnit` 同一口径记一笔阵亡
   * （`lossTally` 总数 + `lossByType` 按兵种）。建筑拆了不算（建筑本来就不计阵亡）。
   */
  if (utype(s, u.type).category !== 'building') {
    const losses = (s.lossTally ??= {});
    losses[u.owner] = (losses[u.owner] ?? 0) + 1;
    const byType = (s.lossByType ??= {});
    const side = (byType[u.owner] ??= {});
    const base = baseUnitType(u.type);
    side[base] = (side[base] ?? 0) + 1;
  }
  s.units = s.units.filter((x) => x.id !== unitId);
  return { ok: true, state: s };
}

/**
 * 遣散/拆除能回收多少金币。
 *
 * 只有**完整无损**的才回收。残血的部队是"打剩的"，不是"没用的"；
 * 让它按造价折现，等于在战场上开了一个兑现口：这支兵打残了、眼看要死，
 * 退回去还能换回四成钱——那"撤退"就变成了一门理财，而不是一次损失。
 * 所以血量不满一律不给钱，重建/修好才谈回收。
 *
 * 建筑照同一条规矩办：塌了半边的箭塔拆掉也不退。否则"盖塔挡路、
 * 挨两下、趁没塌干净拆了回本"会比老老实实守城划算得多。
 */
export function disbandRefundOf(s: GameState, u: Unit): number {
  const def = utype(s, u.type);
  if (u.hp < maxHpOf(s, u)) return 0;
  /*
   * 召唤物一分钱不退。
   *
   * 这一条是 2026-11-02 查出来的漏洞：四元素、大史莱姆能造也能召，
   * 而"能造"就意味着它们有 cost —— 召唤师每几回合白送一个，满血解散还能拿
   * 40% 的钱（风元素 165 金 → 66 金）。这不叫"整理阵型"，这是印钞机。
   * 只堵解散、不堵召唤：召唤出来的兵照样能打，只是不能变现。
   */
  if (u.summoned) return 0;
  return Math.round(recruitCost(s, u.owner, def) * CONFIG.disbandRefund);
}

/**
 * 这个英雄现在能用哪些技能：冷却好了的列出来，没好的也列出来（带剩余回合）。
 *
 * 界面要同时显示两种状态——只列可用的，玩家会以为"技能没了"；
 * 全列出来才知道"再等一回合就能开"。
 */
/**
 * 这个单位的技能现在能不能放。
 *
 * 两种模型：
 *   · 冷却（`cooldown`）：一次性技能，用完等 N 个自己的回合；
 *   · 充能（`charges`）：一池 N 发，每 `regen` 个自己的回合回一发。
 *
 * 界面和 AI 都读这里，不要各自去翻 `skillCd`——不然会出现"按钮亮着、
 * 点下去说没充能"这种只有玩家会发现的对不上号。
 */
export function activeSkillsOf(
  s: GameState,
  u: Unit,
): Array<{
  def: SkillDef;
  cd: number;
  ready: boolean;
  charge: number;
  chargeMax: number;
  toNext: number;
  notReadyReason?: string; // 返回给 UI 的原因
}> {
  return skillsOfUnit(s, u).map((k) => {
    const cd = u.skillCd?.[k.id] ?? 0;
    const chargeMax = k.charges ?? 0;
    
    let ready = false;
    let charge = 0;
    let toNext = 0;

    // 计算基础就绪状态
    if (chargeMax <= 0) {
      // 冷却
      ready = cd <= 0;
    } else {
      // 充能技能
      const box = u.skillCharge?.[k.id];
      charge = Math.max(0, Math.min(chargeMax, box?.n ?? chargeMax));
      const t = Math.max(0, box?.t ?? 0);
      const regen = Math.max(1, k.regen ?? 2);
      ready = charge > 0;
      toNext = charge >= chargeMax ? 0 : Math.max(1, regen - t);
    }

    let notReadyReason = k.notReadyReason; // 默认用静态配置

    /*
     * 这一回合已经放过技能、而这个技能不能连发 —— 现在按下去只会被
     * `castSkill` 拒掉，按钮就不该还亮着。
     *
     * 判据必须和那边那句 `if (!skill.multiCast && u.skillTurn === s.turn)` 完全一致：
     * `multiCast: false` 和"根本不写这个字段"是同一件事（都是 falsy）。
     * 以前这里漏了这一段，于是不能连发的技能放过一次之后仍然显示"就绪"，
     * 点下去却报"这一回合已经放过技能"——按钮和规则各说各话。
     */
    if (ready && !k.multiCast && u.skillTurn === s.turn) {
      ready = false;
      notReadyReason = '这一回合已经放过技能';
    }

    /*
     * 刚上场的单位这一回合不能放技能。
     *
     * 新单位由 `makeUnit` 写成 `moved: true, acted: true`，所以"不能走、不能打"
     * 本来就是成立的；但技能这条路不查那两个字段，于是刚招出来的英雄
     * 当回合就能放大招——等于一次招募买到"上场 + 一记技能"。
     *
     * 判据用自带的 `bornTurn`（详见 types.ts 那段），文案要和 `castSkill`
     * 里那句一字不差，否则又会出现"按钮亮着、点下去被拒"。
     */
    if (ready && u.bornTurn === s.turn) {
      ready = false;
      notReadyReason = '未就绪';
    }

    // 核心扩展：如果基础条件是“就绪”，再问一句扩展有没有别的限制
    const readyCheck = skillDeclOf(k.id)?.ready;
    if (ready && readyCheck) {
      const checkResult = readyCheck(s, u, abilityApi);
      if (checkResult !== true) {
        ready = false;
        // 如果扩展返回了字符串，说明是具体的动态原因（比如“移动力不足”）
        if (typeof checkResult === 'string') {
          notReadyReason = checkResult;
        }
      }
    }

    return {
      def: k,
      cd,
      ready,
      charge,
      chargeMax,
      toNext,
      notReadyReason,
    };
  });
}

/**
 * 扩展自定义的单位操作（`UNIT_ACTION`）。
 *
 * 核心只做三件事：认人、确认是谁的回合、把 `actionId` 原样交给扩展。
 * "能不能学、学了扣什么、写不写战报"全在扩展的 `onUnitAction` 里——
 * 规则层对它一无所知，所以加一类新操作（遗忘法术、宗门传功）不用回来改这里。
 *
 * 没有扩展声明 `unitActions` 时直接拒绝：否则一个手搓的回放文件能往状态里
 * 塞任意 actionId，虽然什么都不会发生，但也会让"这一步为什么无效"无从查起。
 */
function doUnitAction(s: GameState, unitId: string, actionId: string, targetIds?: string[]): ActionResult {
  const u = s.units.find((x) => x.id === unitId);
  if (!u) return { ok: false, reason: '这里已经没有这个单位了' };
  if (u.owner !== s.current) return { ok: false, reason: '只能给自己人下命令' };

  /*
   * `use:<物品 uid>` / `drop:<物品 uid>` 是**核心自己认**的
   * 两种物品操作，不归任何扩展——所以先于扩展的 `onUnitAction` 分流。
   * （物品 id 也是 uid 形式 `i1、i2…`，和修真的 `use:<丹药 id>` 不会撞。）
   */
  const itemOp = parseItemActionId(actionId);
  if (itemOp) {
    if (itemOp.kind === 'drop') {
      const inst = itemUidOf(u, itemOp.uid);
      const itemId = inst?.id;
      /* 扩展可以先认领这次「放下」（例如藏经阁把书塞给附近修士）——核心不认识扩展语义 */
      if (itemId) {
        for (const e of activeExpansions(s)) {
          const claimed = e.hooks.beforeItemDrop?.({ state: s, unit: u, uid: itemOp.uid, itemId });
          if (claimed === true) return { ok: true, state: s };
        }
      }
      const reason = dropItemAction(s, u, itemOp.uid);
      if (reason) return { ok: false, reason };
      /* 物品落地通知（核心→扩展）：由扩展自己决定要不要把它收走 / 销毁 */
      if (itemId) fireItemDropped(s, u.x, u.y, boardIdOf(u), itemId);
      return { ok: true, state: s };
    }
    const reason =
      itemOp.kind === 'use'
        ? useItemAction(s, u, itemOp.uid)
        : itemOp.kind === 'release'
          ? releaseItemAction(s, u, itemOp.uid)
          : itemOp.kind === 'pickup-unit'
            ? pickUpUnitFormById(s, u, itemOp.unitId)
            : '这个物品操作不支持';
    if (reason) return { ok: false, reason };
    return { ok: true, state: s };
  }

  /*
   * **谁列出了这个按钮，就由谁执行**。
   *
   * 以前是"取第一个声明了 unitActions 的扩展"——那时候只有一个修真包，
   * 写成 find 也能跑。现在太空包也挂上了单位动作，而它在扩展表里排在
   * 修真之前：照旧写法，修真的学法术/炼丹药会被太空包一口回绝，
   * 而报错会是"认不出这个操作"——一个跟玩家操作毫无关系的错。
   *
   * 所以判据从"谁先声明"改成"谁认领"：先问每个扩展的 `unitActions`
   * 有没有这个 id，有才把动作交给它。按钮和处理器因此永远成对出现，
   * 也不会因为扩展顺序不同而行为不同（联机时两端顺序必须一致）。
   */
  const impls = activeExpansions(s).filter((e) => e.hooks.onUnitAction && e.hooks.unitActions);
  const impl = impls.find((e) =>
    (e.hooks.unitActions!({ state: s, unit: u, viewer: u.owner }) ?? []).some((o) => o.id === actionId),
  );
  if (!impl) return { ok: false, reason: '当前规则里没有这种操作' };
  const reason = impl.hooks.onUnitAction!({ state: s, unit: u, actionId, targetIds, api: abilityApi });
  if (reason) return { ok: false, reason };
  return { ok: true, state: s };
}

function castSkill(
  s: GameState,
  unitId: string,
  skillId: string,
  targetX?: number,
  targetY?: number,
  input?: string,
  targetBoard?: BoardId,
): ActionResult {
  const u = s.units.find((x) => x.id === unitId);
  if (!u) return { ok: false, reason: '这里已经没有这个单位了' };
  if (u.owner !== s.current) return { ok: false, reason: '只能给自己人下命令' };

  const def = utype(s, u.type);
  const skill = skillsOfUnit(s, u).find((k) => k.id === skillId);
  if (!skill) return { ok: false, reason: '这个单位没有这个技能' };

  // 如果技能不允许连发，且这回合已经放过，就拦住
  if (!skill.multiCast && u.skillTurn === s.turn) {
    return { ok: false, reason: '这个单位这一回合已经放过技能了' };
  }

  // 刚上场的单位这一回合不能放技能（和 `activeSkillsOf` 里那条逐字对应）。
  // 招募出来的英雄以前当回合就能放大招：一次花钱买到"上场 + 技能"，
  // 而且对手算不出这笔账。
  if (u.bornTurn === s.turn) {
    return { ok: false, reason: '未就绪' };
  }

  const cd = u.skillCd?.[skill.id] ?? 0;
  const chargeMax = skill.charges ?? 0;
  const regen = Math.max(1, skill.regen ?? 2);
  const box = u.skillCharge?.[skill.id];
  const charge = chargeMax > 0 ? Math.max(0, Math.min(chargeMax, box?.n ?? chargeMax)) : 0;
  if (chargeMax > 0) {
    if (charge <= 0) {
      const wait = Math.max(1, regen - Math.max(0, box?.t ?? 0));
      return { ok: false, reason: `${skill.name} 已经用光了，${wait} 个回合后回一发` };
    }
  } else if (cd > 0) {
    return { ok: false, reason: `${skill.name} 还要等 ${cd} 回合` };
  }

  /*
   * 要输入却没输入：**在动手之前**拒掉。
   *
   * 不在这里挡的话，法术会带着 `undefined` 跑到结算里——钉头七箭书会把
   * `Number('') = 0` 当成"猜年龄 0"，玩家看到的是"我明明没填，它却说我猜错了"。
   */
  if (skill.input && (input === undefined || String(input).trim() === '')) {
    return { ok: false, reason: `${skill.name}要先填「${skill.input.label}」` };
  }

  /*
   * 沉默这类"嘴被封住"的限制：只封法术，不封移动和普攻。
   * 问在查结算之前——它连"这个效果有没有实现"都不该走到。
   */
  for (const e of activeExpansions(s)) {
    if (!e.hooks.canCastSkill) continue;
    const no = e.hooks.canCastSkill({ state: s, unit: u, skill: { id: skill.id, effect: skill.effect } });
    if (no) return { ok: false, reason: no };
  }

  /*
   * 2026-12-04（C-5）：不再按"效果名"查表，改走 `implOf`——它按
   * ① 声明的 impl ② 技能定义自己的 effect ③ 技能 id 三级回退。
   * 修真那 90 条法术的 effect 写在数据行里，所以第二级正是给它们用的。
   */
  const handler = effectHandlerOf(implOf(skill));
  if (!handler) return { ok: false, reason: `未实现的技能效果：${skill.effect}` };

  const c: SkillCtx = {
    state: s, 
    // 施法者在哪张图（查"施法者脚下一格"用它）
    board: boardIdOf(u),
    // 选点落在哪张图：跨图技能才和 `board` 不同（见 `SkillCtx.targetBoard`）
    targetBoard,
    self: u, 
    skill, 
    api: skillApi,
    target: (typeof targetX === 'number' && typeof targetY === 'number') ? { x: targetX, y: targetY } : undefined,
    input,
    result: { ok: true, log: `${def.name} 使用「${skill.name}」` }
  };

  handler(c);

  if (!c.result.ok) {
    return { ok: false, reason: c.result.reason ?? '技能无法使用' };
  }

  // 写出战报（如果 c.result.log 被修改或覆盖，则用新的）
  if (c.result.log) pushLog(s, u.owner, c.result.log, false, c.result.gmOnly === true);

  if (chargeMax > 0) {
    // 充能型：扣一发，不动冷却。t 保留——"用完最后一发之后还要攒两回合"
    // 这件事必须从放的那一回合就开始算，否则连开两发能白赚两回合。
    u.skillCharge = { ...(u.skillCharge ?? {}), [skill.id]: { n: charge - 1, t: Math.max(0, box?.t ?? 0) } };
    pushLog(s, u.owner, `${skill.name} 还剩 ${charge - 1}/${chargeMax} 发`);
  } else {
    // 进冷却
    u.skillCd = { ...(u.skillCd ?? {}), [skill.id]: skill.cooldown ?? 0 };
  }

  u.skillTurn = s.turn;

  sweepDead(s);

  // 走到这里才算"真的放出去了"：灵石不足之类的拒绝在上面就返回了，
  // 不会把撤回封死。界面拿这个字段清空撤回栈。
  return { ok: true, state: s, irreversible: skill.irreversible === true };
}

/**
 * 蛋能落在哪些格。给界面高亮用，也给 AI 挑位置用。
 *
 * 和 doPlaceEgg 共用一套判断，避免"界面高亮了、点下去说不行"。
 */
export function eggSpots(s: GameState): Array<{ x: number; y: number }> {
  const egg = s.pendingEgg;
  if (!egg || !s.unitTypes[egg.type] || !Number.isInteger(egg.x) || !Number.isInteger(egg.y) ||
      !inBoundsOn(s, EARTH, egg.x, egg.y) || !Number.isSafeInteger(egg.radius) || egg.radius < 0) return [];
  const out: Array<{ x: number; y: number }> = [];
  const { w, h } = boardOf(s, EARTH);
  // 联机投影也要列出落点。无论导入的半径多大，最多看一张棋盘。
  for (let y = Math.max(0, egg.y - egg.radius); y <= Math.min(h - 1, egg.y + egg.radius); y++) {
    const reach = egg.radius - Math.abs(y - egg.y);
    for (let x = Math.max(0, egg.x - reach); x <= Math.min(w - 1, egg.x + reach); x++) {
      if (canStandAt(s, x, y, egg.type, {}, EARTH)) out.push({ x, y });
    }
  }
  return out;
}

/** 把蛋放到指定格并孵出来。范围外或同层位置被占用时拒绝。 */
function doPlaceEgg(s: GameState, x: number, y: number): ActionResult {
  const egg = s.pendingEgg;
  if (!egg) return { ok: false, reason: '现在没有等待孵化的蛋' };
  if (egg.owner !== s.current) return { ok: false, reason: '这不是你的蛋' };
  const spots = eggSpots(s);
  if (!spots.some((p) => p.x === x && p.y === y)) {
    return { ok: false, reason: `请在原地 ${egg.radius} 格内选择空中没有单位的橙格` };
  }
  const def = utype(s, egg.type);
  const born = makeUnit(s, egg.owner, egg.type, x, y);
  born.hp = Math.max(1, Math.round(maxHpOf(s, born) * egg.hpRatio));
  born.reborn = true;
  s.units.push(born);
  s.pendingEgg = undefined;
  pushLog(s, egg.owner, `${def.name} 的蛋孵化了（${born.hp} 生命）`);
  return { ok: true, state: s };
}

/**
 * 把没人管的蛋自动安置掉。
 *
 * 只在玩家结束回合时兜底：蛋等着落位，玩家不选就一直卡在这儿，
 * 局面永远轮不下去。挑"离原格最近的空格"，不问玩家。
 */
function autoPlaceEgg(s: GameState): void {
  const egg = s.pendingEgg;
  if (!egg) return;
  const spots = eggSpots(s);
  if (spots.length === 0) {
    // 方圆两格都被堵死：这一局就别重生了，蛋烂在原地
    s.pendingEgg = undefined;
    pushLog(s, egg.owner, `${utype(s, egg.type).name} 的蛋无处安放，熄灭了`);
    return;
  }
  const best = spots.reduce((a, b) => {
    const da = Math.abs(a.x - egg.x) + Math.abs(a.y - egg.y);
    const db = Math.abs(b.x - egg.x) + Math.abs(b.y - egg.y);
    return db < da ? b : a;
  });
  doPlaceEgg(s, best.x, best.y);
}

/**
 * 把某一家的单位从盘上撤干净，返回撤走了几个。
 *
 * 认输和"城被打光"在盘面上必须是同一个样子，所以两条路共用这里。
 * 单位是一棵树（船、运输队里还坐着人），按 owner 过滤等于连货舱一起扔掉；
 * 车里的人算不算"死"？不算——他们既没进战报，也不进阵亡名单，
 * 就是随主人一起离场，和认输时一模一样。
 */
function withdrawUnits(s: GameState, p: PlayerId): number {
  let gone = s.units.filter((u) => u.owner === p).length;
  if (gone > 0) s.units = s.units.filter((u) => u.owner !== p);
  if (s.transit && s.transit.length > 0) {
    const before = s.transit.length;
    s.transit = s.transit.filter((t) => t.owner !== p);
    gone += before - s.transit.length;
  }
  if (s.timeGap && s.timeGap.length > 0) {
    const before = s.timeGap.length;
    s.timeGap = s.timeGap.filter((rec) => rec.unit.owner !== p);
    gone += before - s.timeGap.length;
  }
  return gone;
}

/**
 * 某一家的最后一座城被人接管之后：撤兵，必要时交棒。
 *
 * `isEliminated` 早就把"没有城"判成出局了，但那只管回合轮转（`nextSeat` 跳过去）——
 * **盘上的兵还留着**。于是出局者的部队变成一群永远不动、打不还手的靶子：
 * 对手的反应射击照样拿它们刷伤害，结算画面照样把它们数进兵力，
 * 界面上还能看见一支"没人指挥的军队"杵在那儿。认输那条路一直是清干净的
 * （见 `doSurrender`），破城判负这条路漏了，这里补上。
 *
 * 几处刻意的边界：
 *   · **两人局不处理**：城破就是终局，胜负已定，留着兵是战报的一部分；
 *   · **上帝模式不处理**：沙盒里"没城"是常态（和 `isEliminated` 同一条理由）；
 *   · **认输的不重复处理**：`doSurrender` 自己撤过了。这也是幂等的关键——
 *     已经撤空的席位再来一次是 0 个，连战报都不会重复写；
 *   · **交棒只在它自己正轮到时做**：正常路径下夺城发生在对手回合，
 *     `current` 不是它，这条只是兜底（比如扩展在它的回合里改了城）。
 */
function retireLostSeat(s: GameState, p: PlayerId): void {
  if (seatsOf(s).length === 2) return;
  if (s.config.godMode === true) return;
  if (hasQuit(s, p)) return;
  /*
   * 这一条要表达的是**「这个席位已经一座运营中的城都没有了（丢光城）」**——
   * 直接看 `isActiveCity`，和 `isEliminated` 的语义解耦。
   * 2026-12-18 第 3 步删掉了 `hasPendingSpawn` 那行（援军没来就先不撤）——
   * 守卫者这局里没有援军也会按标准模式判出局。
   */
  if (citiesOf(s, p).some(isActiveCity)) return;
  const gone = withdrawUnits(s, p);
  if (gone === 0) return;
  pushLog(s, p, `${s.players[p].name} 的城市全部失守，${gone} 个单位撤离战场`, true);
  if (!s.winner && s.current === p) {
    s.current = nextSeat(s, p);
    grantTurnTo(s, s.current);
  }
}

/** 认输：直接判负。磨局里除了城破，总得有个体面的出口 */
function doSurrender(s: GameState): ActionResult {
  const me = s.current;
  if (seatsOf(s).length === 2) {
    // 两人局：认输就是这局结束，对面赢（和以前一模一样）
    s.winner = other(me);
    pushLog(s, me, `${s.players[me].name} 认输`, true);
    return { ok: true, state: s };
  }
  /*
   * 三人四人局：认输只是**我**退出，剩下的人接着打。
   *
   * 两条要落实：把这家的兵从盘上撤走（留着就是一群打不还手的靶子，
   * 还会一直挨别人的反应射击），以及把当前行动权交给下一位——
   * 否则 `current` 停在一个已经退出的席位上，局面就卡住了。
   */
  s.out = [...(s.out ?? []), me];
  withdrawUnits(s, me);
  pushLog(s, me, `${s.players[me].name} 认输，退出这局`, true);
  s.winner = checkWinner(s);
  if (!s.winner) {
    s.current = nextSeat(s, me);
    /*
     * 交接必须走 `grantTurnTo`，不能只改 `current`。
     *
     * 只改名字的话，接手的那一家带着自己上回合用剩的 moved/acted 进场：
     * 顶栏说"轮到你"，但点哪个兵都是"已经行动过"——这就是
     * "一方投降之后，其中一方上回合行动过的单位无法行动"那条报障。
     * 认定它是一段**新的回合**（而不是"接着用完别人剩下的半个回合"），
     * 是因为等待它的人看到的本来就是一次完整的轮到。
     */
    grantTurnTo(s, s.current);
  }
  return { ok: true, state: s };
}

/**
 * 动作开始前的在册名单：id → 兵种/主人/位置。
 *
 * 船里的人也算在册——他们只是换了个地方放，不是死了。漏了这一步，
 * 每次装船都会在"阵亡名单"里留下一条，招魂就能把船上的人凭空再拉出来一个。
 */
type RosterEntry = FallenRecord & { unit: Unit };
function rosterOf(s: GameState): Map<string, RosterEntry> {
  const out = new Map<string, RosterEntry>();
  const add = (u: Unit, x = u.x, y = u.y): void => {
    // 2026-12-18 第 8 节（C11）：`turn` 这里存的是**轮**（s.round），招魂按「最近 2 轮」找
    out.set(u.id, { unit: u, owner: u.owner, type: u.type, x, y, turn: s.round ?? 1 });
  };
  for (const u of s.units) add(u);
  for (const entry of stowedEntries(s, { includeTimeGap: true })) {
    const c = entry.carrier;
    add(entry.unit, c?.x ?? entry.unit.x, c?.y ?? entry.unit.y);
  }
  return out;
}

/**
 * 清算这一下动作里"谁没了"，写进 `s.fallen`。
 *
 * 用前后对照而不是在每处死亡代码里各写一条：阵亡路径有战斗、反击、
 * 自爆波及、桥塌落水、城破守军五处，分散写必然漏一处，而漏的那处
 * 在玩家眼里就是一个说不清的"招魂点了没反应"。
 */
function recordDeaths(s: GameState, before: Map<string, RosterEntry>, action: Action): CombatDefeats | undefined {
  // 遣散是自己拆的，不是"倒下"——招魂把它拉回来等于花一次技能退钱
  if (action.type === 'DISBAND') return;
  const alive = new Set<string>();
  for (const u of s.units) alive.add(u.id);
  for (const entry of stowedEntries(s, { includeTimeGap: true })) alive.add(entry.unit.id);
  const fresh: FallenRecord[] = [];
  for (const [id, entry] of before) {
    if (alive.has(id)) continue;
    const { unit, ...record } = entry;
    if (activeExpansions(s).some(e => e.hooks.recordFallen?.({ state: s, unit, record, action }) === false)) continue;
    fresh.push(record);
  }
  // 只留"最近 2 轮"（本轮 + 上一轮）：死亡大多发生在**对手**回合/别人的回合里
  // （你的兵是被人打死的），严格按"当前轮"比会变成"轮到你时名单已经清空"，招魂永远扑空。
  // 2026-12-18 第 8 节（C11）：`r.turn` 存的是轮（s.round），不是行动序号。
  const kept = (s.fallen ?? []).filter((r) => r.turn >= (s.round ?? 1) - 1);
  if (fresh.length || kept.length !== (s.fallen ?? []).length) s.fallen = [...kept, ...fresh];
  if (action.type !== 'ATTACK' && action.type !== 'SIEGE') return;
  const attacker = before.has(action.unitId) && !alive.has(action.unitId);
  const target = action.type === 'ATTACK' && before.has(action.targetId) && !alive.has(action.targetId);
  if (attacker || target) return { attacker, target };
}

/** 对单个单位结算一次回合初状态（场上与货舱/转运中的单位共用，防止上船冻结毒火或无限续杯增益） */
function tickUnitStatuses(s: GameState, u: Unit, p: PlayerId): void {
  if (u.owner !== p || !u.status) return;

  // 1. 按固定顺序遍历身上的状态，查表执行效果
  for (const [key, val] of orderedStatuses(u.status)) {
    if (isImmuneToStatus(s, u, key)) continue;
    const def = STATUS_REGISTRY[key];
    if (def?.onTurnStart) {
      /*
       * 状态掉血也走统一出口（`attrition`：内生损耗，不转移、不触发受伤钩子）。
       * 战报仍由状态自己返回——所以 `c.hurt` 刻意不写日志，否则一条战报两遍。
       */
      const logText = def.onTurnStart({
        state: s,
        unit: u,
        val,
        statusName: def.name,
        hurt: (amount) => hurtUnit(s, u, amount, { attrition: true, sourceName: def.name }).amount,
        hurtPhysical: (amount) => hurtPhysical(s, u, amount, { sourceName: def.name }),
        maxHpOf: (x) => maxHpOf(s, x),
        utypeOf: (typeId) => {
          const d = utype(s, typeId);
          return { name: d.name, armor: d.armor, weakOf: () => weakOfDef(d) };
        },
      });
      if (logText) pushLog(s, p, logText, true);
    }
  }

  // 1.5) 到期前钩子（本地收容线）：状态从 1 → 0 被删之前问一次 `onExpire`——
  //      返回 'doom' 的单位判死（hp 置 0，交给最后 sweepDead 走死亡流程）。
  const tickCtx = (unit: Unit, val: number, statusKey?: string) => ({
    state: s,
    unit,
    val,
    statusName: statusKey ? STATUS_REGISTRY[statusKey]?.name : undefined,
    hurt: (amount: number) => hurtUnit(s, unit, amount, { attrition: true, sourceName: statusKey ? STATUS_REGISTRY[statusKey]?.name : undefined }).amount,
    hurtPhysical: (amount: number) => hurtPhysical(s, unit, amount, { sourceName: statusKey ? STATUS_REGISTRY[statusKey]?.name : undefined }),
    maxHpOf: (x: Unit) => maxHpOf(s, x),
    utypeOf: (typeId: string) => {
      const d = utype(s, typeId);
      return { name: d.name, armor: d.armor, weakOf: () => weakOfDef(d) };
    },
  });
  for (const k of Object.keys(u.status)) {
    const v = u.status[k];
    if (typeof v !== 'number' || v > 1) continue;
    const expDef = STATUS_REGISTRY[k];
    if (!expDef?.onExpire) continue;
    // 不衰减状态（noDecay 腐烂用）：永远不会自己到 0，skip 掉到期钩子
    if (expDef.noDecay) continue;
    if (isImmuneToStatus(s, u, k)) continue;
    const verdict = expDef.onExpire(tickCtx(u, v, k));
    if (verdict === 'doom' && u.hp > 0) {
      u.hp = 0;
      pushLog(s, p, `${unitDisplayName(s, u)} 寿元耗尽`, true);
    }
  }

  // 2. 状态时长/层数减 1（persistent 常驻状态不随回合递减）
  for (const k of Object.keys(u.status)) {
    if (STATUS_REGISTRY[k]?.persistent) continue;
    const v = u.status[k];
    if (typeof v !== 'number') continue;
    // 不衰减状态（noDecay 腐烂用）：跳过递减，永远留在原值
    if (STATUS_REGISTRY[k]?.noDecay) continue;
    if (v <= 1) {
      delete u.status[k];
      /*
       * 2026-12-04（T3 第 6 步）：到期的同时把数值也删掉。
       * 清理逻辑只在 `statuses.ts` 的 `dropStatusData` 一处，**别在这里
       * 自己再写一遍"复制—delete—写回"**——那就是第二份实现。
       */
      dropStatusData(u, k);
    } else u.status[k] = v - 1;
  }
}

/** 中毒/燃烧每回合结算一次，然后把剩余回合数 −1（含货舱/货箱/在途单位） */
function tickStatuses(s: GameState, p: PlayerId): void {
  for (const u of s.units) tickUnitStatuses(s, u, p);
  for (const entry of stowedEntries(s)) tickUnitStatuses(s, entry.unit, p);
  sweepDead(s);
}

/**
 * 自我消耗：土墙、临时召唤物每回合掉血，掉完自己消失（含货舱/货箱/在途单位）。
 *
 * 以前这里一声不响地扣血：棋盘上血条自己变短，战报一个字没有，
 * 玩家只会觉得"这个兵怎么莫名其妙少了血"。掉多少、为什么掉，得写出来。
 */
function decayUnits(s: GameState, p: PlayerId): void {
  const applyDecay = (u: Unit): void => {
    if (u.owner !== p || u.hp <= 0) return;
    // 自损数值写在能力钩子里（`hooks.decays: 5`）。
    const d = decayAmountOf(utype(s, u.type));
    if (d <= 0) return;
    // 自损也是"扣血"，但它不是受伤（没人打它）：走 attrition，不转移、不触发钩子
    hurtUnit(s, u, d, { attrition: true });
    pushLog(s, p, `${unitDisplayName(s, u)} 自身损耗 ${d} 点生命`, true);
  };
  for (const u of s.units) applyDecay(u);
  for (const entry of stowedEntries(s)) applyDecay(entry.unit);
  sweepDead(s);
}

/**
 * 回合开始的一串结算：冷却、临时状态、以及那些"自然发生"的被动。
 *
 * 这里只留被动。**英雄技能不在这里**——它们由玩家点（castSkill），
 * 冷却在这里 −1。把主动效果也塞进来的话，玩家就成了旁观者：
 * 英雄强不强只取决于数值，什么时候开、开在谁身上都没得选。
 */
function turnStartSkills(s: GameState, p: PlayerId): void {
  // 0）到期回收：临时地形还原、限时能力摘掉
  expireTemps(s);
  // 0.5）新回合：清掉上回合的临时状态，技能冷却 −1，充能型技能攒一发（含载具/转运内单位）
  const tickPersonalTurnStart = (u: Unit): void => {
    if (u.owner !== p) return;
    /*
     * 2026-12-04：`heroBuff` 已删除，这里清掉它剩下的那个字段。
     *
     * `freeShotNextAttack` 是"下一次开火不占次数"的记账。到自己的回合开始
     * 还没用掉，说明这一回合根本没开火——那就作废（不然会攒到下一回合）。
     */
    u.freeShotNextAttack = undefined;

    /* 孵化倒计时由能力「孵化」(hatch) 的 onTurnStart 钩子做，这里不写死。 */
    if (u.status) {
      // 遍历全部 key，不写死内置状态清单。
      // 原来只清 ['poison','burn','slow','curse'] 四个，连内置的「咒缚」
      // （curse-deep）都漏在外面，扩展注册的状态更是一个都清不到。
      for (const [k, v] of Object.entries(u.status)) {
        // 2026-12-04（T3 第 6 步）：这里删状态时也要顺手删数值，理由见 tickStatuses
        if (typeof v !== 'number' || v <= 0) {
          delete u.status[k];
          dropStatusData(u, k);
        }
      }
    }
    if (u.skillCd) {
      for (const [id, cd] of Object.entries(u.skillCd)) {
        if (cd <= 1) delete u.skillCd[id];
        else u.skillCd[id] = cd - 1;
      }
    }

    // 充能型技能：满发时计时归零（攒着不浪费），没满就往前走一格，
    // 走够 regen 回合回一发。按"自己的回合"数，不按全局 turn——
    // 全局回合两边共用，先手方永远只碰到奇数回合，周期 2 就成了永不触发。
    for (const k of skillsOfUnit(s, u)) {
      const max = k.charges ?? 0;
      if (max <= 0) continue;
      const regen = Math.max(1, k.regen ?? 2);
      const box = u.skillCharge?.[k.id] ?? { n: max, t: 0 };
      const n = Math.max(0, Math.min(max, box.n));
      if (n >= max) {
        if (box.t !== 0) u.skillCharge = { ...(u.skillCharge ?? {}), [k.id]: { n: max, t: 0 } };
        continue;
      }
      const t = box.t + 1;
      const next = t >= regen ? { n: n + 1, t: 0 } : { n, t };
      u.skillCharge = { ...(u.skillCharge ?? {}), [k.id]: next };
    }
  };
  for (const u of s.units) tickPersonalTurnStart(u);
  for (const entry of stowedEntries(s)) tickPersonalTurnStart(entry.unit);

  const mine = () => s.units.filter((u) => u.owner === p && u.hp > 0);

  // 1.5）长一岁（含载具/太空货箱/在途火箭内的单位，保证寿元随时间照常推进；烂柯棋局时间静止除外）。
  // 召唤周期按这个数算（见第 4 段），不按全局 turn——
  // 全局回合是两边共用的，先手方永远只碰到奇数回合，周期 2 就永不触发。
  for (const u of s.units) {
    if (u.owner !== p) continue;
    u.age = (u.age ?? 0) + 1;
  }
  for (const entry of stowedEntries(s)) {
    if (entry.unit.owner !== p) continue;
    entry.unit.age = (entry.unit.age ?? 0) + 1;
  }

  // 2）光环类（aura）
  for (const u of mine()) runTurnStart(s, u, p, TURN_START.aura, TURN_START.postAura, false);
  // 2.5）空槽
  for (const u of mine()) runTurnStart(s, u, p, TURN_START.postAura, TURN_START.support, false);

  // 3）动手类（support）
  for (const u of mine()) runTurnStart(s, u, p, TURN_START.support, TURN_START.postSupport, false);
  // 伤害类结算完立刻清场
  sweepDead(s);
  // 3.5）空槽
  for (const u of mine()) runTurnStart(s, u, p, TURN_START.postSupport, TURN_START.summon, false);

  // 4）召唤（summon）
  for (const u of mine()) runTurnStart(s, u, p, TURN_START.summon, TURN_START.postSummon, false);
  // 4.5）空槽
  for (const u of mine()) runTurnStart(s, u, p, TURN_START.postSummon, Infinity, false);
}

/**
 * 一个单位在某个回合开始时机上的全部能力。
 *
 * 四段（自愈 / 光环 / 动手 / 召唤）由 rules 决定什么时候问，能力只声明自己属于哪一段。
 * `rested` 只有"自愈"那一段用得到（休整要看上回合动没动），别的段传什么都无所谓。
 */
function runTurnStart(s: GameState, u: Unit, p: PlayerId, from: number, to: number, rested: boolean): void {
  if (u.owner !== p) return;
  const hooks = stagedOfUnit<TurnStartCtx>(s, u, 'onTurnStart');
  if (hooks.length === 0) return;
  runStaged(
    hooks,
    { state: s, board: boardIdOf(u), self: u, owner: p, rested, healable: canBeHealedOn(s, u), api: abilityApi },
    { from, to },
  );
}

/**
 * 关卡事件 `aiControl` 的倒计时（2026-12-17）：完成 `p` 的回合后，若 `aiAutoTurns[p]` 有值就 -1，
 * 到 0 时把 `aiControl[p]` 收回（交给玩家操作）。`aiControl` 全空就删掉这个字段。
 */
function tickAiAutoTurns(s: GameState, p: PlayerId): void {
  const left = s.aiAutoTurns?.[p];
  if (left === undefined) return;
  const next = left - 1;
  if (next > 0) {
    s.aiAutoTurns = { ...(s.aiAutoTurns ?? {}), [p]: next };
    return;
  }
  // 到 0：收回
  const at = { ...(s.aiAutoTurns ?? {}) };
  delete at[p];
  s.aiAutoTurns = Object.keys(at).length > 0 ? at : undefined;
  const ac = { ...(s.aiControl ?? {}) };
  delete ac[p];
  s.aiControl = Object.keys(ac).length > 0 ? ac : undefined;
}

function doEndTurn(s: GameState): ActionResult {
  // 手里还有没落位的蛋：走之前替玩家放好，否则这一方永远等不到下一回合
  if (s.pendingEgg && s.pendingEgg.owner === s.current) autoPlaceEgg(s);

  s.winner = checkWinner(s);
  if (s.winner) {
    pushLog(s, s.winner, '对局结束');
    return { ok: true, state: s };
  }

  const prevPlayer = s.current;
  // 指挥官模式：这回合过完了，序列前移一格。
  //
  // 不管兵有没有造出来都照样消耗——"排了一格、钱不够、这回合空了"
  // 正是这个模式要玩家学会预判的东西。要是失败就原地保留，
  // 序列会悄悄滑期，玩家反而看不出自己在哪一步就走了岔。
  //
  // 两串必须一起前移：`orderSites` 是按位置对齐的，只挪队列会让
  // 后一格的"造在哪座城"错位到前一格上去——那比不做还要糟。
  const prevQueue = s.orders?.[prevPlayer];
  if (prevQueue && prevQueue.length > 0) prevQueue.shift();
  const prevSites = s.orderSites?.[prevPlayer];
  if (prevSites && prevSites.length > 0) prevSites.shift();

  /*
   * 「点亮一回合」到这里熄灯：`prevPlayer` 的回合刚结束，站在他对面的
   * 那些单位已经亮了他一整回合（见 spotlight.ts）。
   *
   * 放在切人**之前**清，是因为 `spotlightCellsOn` 只看 `s.current`：
   * 先把 current 换掉再清，中间那一瞬谁都不该看见。
   */
  clearSpotlightsOfOthers(s, prevPlayer);
  /*
   * 战况烈度的窗口：`prevPlayer` 结束了回合 → 它的「当前窗口」清空，从这一刻起
   * 重新记（2026-12-18 第 8 节 C6：X 看到的格子 = 自上次 X 结束回合起、到 X 第一次行动前，
   * 其他 seat 攻击覆盖的格子）。
   */
  clearHeatFor(s, prevPlayer);

  const nextPlayer = nextSeat(s, s.current);
  s.current = nextPlayer;
  s.turn += 1;
  /*
   * 回合计数（2026-12-18 · 席位与回合流转重构 第 0 步）。
   *
   * `turn` 数的是**行动次数**（每结束一次回合 +1）——两人局里 A 结束 +1、
   * B 结束再 +1，所以"第 3 回合"其实是 A 的第二手，敌方回合也被数进去了。
   *
   * 现在补两个真正的计数：
   *   · `seatTurn[nextPlayer]`：每个人自己的第几手（轮到自己 +1）；
   *   · `round`：走完一圈（从第一席轮到最后一席、又回到起点）才 +1。
   *
   * 判定（血战门槛、等 N 回合、冷却）以后读这两个；`turn` 只留做版本号/流水。
   * 幂等：一开始发的那一席也算它自己的第 1 个回合，所以开局默认是 1。
   */
  s.seatTurn = { ...(s.seatTurn ?? {}) };
  s.seatTurn[nextPlayer] = (s.seatTurn[nextPlayer] ?? 0) + 1;
  /* 走完一圈：这一手结束的位置 ≥ 上一手结束的位置（按轮转顺序环比）。 */
  const order = seatsOf(s);
  const prevIdx = order.indexOf(prevPlayer);
  const nextIdx = order.indexOf(nextPlayer);
  const wrapped = prevIdx >= 0 && nextIdx >= 0 && nextIdx <= prevIdx;
  const roundAdvanced = wrapped;
  s.round = (s.round ?? 0) + (wrapped ? 1 : 0);
  /* 一圈走完：给世界规则（R4 / D3「常态」）的「一圈结束」时机（2026-12-24 晚加） */
  if (roundAdvanced) {
    for (const e of activeExpansions(s)) {
      e.hooks.onRoundEnd?.({ state: s, round: s.round ?? 0, api: abilityApi });
    }
  }
  /*
   * 困难词条「产能过热」：**只在自己的回合开始时**降一次温（2026-12-15 晚改）。
   *
   * 以前按行动序号差在 `challengeCostMultiplier` 里现算，对手结束回合也会让
   * 玩家的兵种凉 0.5——比"自己的回合"快一倍。现在改由这里、在把手交给
   * nextPlayer 之后，仅当下一手是玩家席位时调用（`tickChallengeOverheat` 内部
   * 会对敌方席位直接跳过——它只看 `overheat[nextPlayer]`，本来也没记敌人的）。
   */
  if (isPlayerSeatInChallenge(s, nextPlayer)) tickChallengeOverheat(s, nextPlayer);

  /*
   * 到期的点亮直接丢掉。
   *
   * `fog` 那边已经按 `until` 过滤了，所以这一步**不影响"看得见什么"**——
   * 它只是不让 `revealed` 随着一局越打越长（每波伏兵都留一条永远过期的记录）。
   */
  if (s.revealed && s.revealed.length > 0) {
    const live = s.revealed.filter((r) => r.until >= (s.round ?? 1));
    if (live.length !== s.revealed.length) s.revealed = live;
  }

  // 回合末钩子（天气、维护费一类）。钩子只负责把血扣到 0，
  // 清场仍然由下面的 sweepDead 统一做——扩展不该各自造一套死亡逻辑。
  for (const e of activeExpansions(s)) {
    e.hooks.onTurnEnd?.({
      state: s,
      player: prevPlayer,
      hurt: (u, amount) => {
        /*
         * 维护费不足、天气持续伤害走这里：**不吃护甲**（这是有意的——
         * 交不起税跟穿什么甲没关系），也没有攻击方。
         *
         * 但"不吃护甲"不等于"要另开一条扣血的路"。曾经这里直接
         * `u.hp -= amount`，代价是守御阵挡不住它、受伤钩子不触发、
         * 战报口径和别处对不上。现在统一走 `attrition`：
         * 跳过转移和受伤钩子（语义正确），其余照旧。
         */
        hurtUnit(s, u, amount, { attrition: true });
      },
      log: (p, text) => pushLog(s, p, text),
      api: abilityApi,
    });
  }
  /*
   * 能力的回合结束钩子（2026-11-18）。
   *
   * 位置很关键：**切人之后、`resetUnitsFor` 之前**——`acted / moved` 还留着，
   * 所以"本回合攻击过就起飞"这类判断才成立。跑在这里也意味着它能看到
   * 这一回合打出来的所有结果（谁死了、谁站在旁边），但改不了"这一回合还能做什么"。
   */
  /*
   * **先取快照**：回合末钩子会生成新单位（黑蝗繁殖、骸骨拼装……），
   * 直接遍历活数组的话，新生的那一批会在**同一个回合**里继续跑自己的回合末钩子
   * ——黑蝗因此能在一回合内连锁翻倍（实测 41 个行动长到 96 只）。
   * `sweepDead` 用的是同一个写法，理由一样。
   */
  for (const u of [...s.units]) {
    if (u.owner !== prevPlayer || u.hp <= 0) continue;
    const hooks = stagedOfUnit<TurnEndCtx>(s, u, 'onTurnEnd');
    if (hooks.length === 0) continue;
    runStaged(hooks, {
      state: s,
      board: boardIdOf(u),
      self: u,
      owner: prevPlayer,
      api: abilityApi,
      // 和扩展层 `TurnEndCtx.hurt` 同一条路：只把血扣到 0，清场归 sweepDead
      hurt: (target: Unit, amount: number) => hurtUnit(s, target, amount, { attrition: true }),
    });
  }
  if (activeExpansions(s).some((e) => e.hooks.onTurnEnd)) sweepDead(s);

  /*
   * 建造光环（2026-12-30 建筑系统重构）：**自己回合末**，每个带 `builder` 能力的活工人
   * 给**自己光环半径内**（同图、同阵营）的每座工地加 `power` 点建造点数。
   *   · 工兵死了/走远 → 他的光环不覆盖了，工地自然停摆（不再「人死力留」）；
   *   · 一个工人罩着多座 → 每座都加（效率翻倍，用户已接受）；
   *   · 多个工人罩同一座 → 各加各的（= 合力）。
   * 放在 onTurnEnd 能力钩子之后、切人之前（这里 `s.current` 还是 `prevPlayer`）。
   */
  applyBuildAuras(s, prevPlayer);

  // 回合开始的伤害类结算：先中毒/灼烧，再自损。
  // 必须在下面算"休整"之前——被毒死的人不该还在名单里等着回血。
  tickStatuses(s, nextPlayer);
  decayUnits(s, nextPlayer);

  // 休整：只有上回合没移动、也没攻击的单位才算"歇过来了"。
  // 这个判断必须在 resetUnitsFor 之前做——重置会把这两个标记清掉。
  const rested = new Set(
    s.units.filter((u) => u.owner === nextPlayer && !u.moved && !u.acted).map((u) => u.id),
  );

  // 新回合开始，所有单位的反击次数重置 + 行动力满血（见 grantTurnTo）
  grantTurnTo(s, nextPlayer);
  advanceConstruction(s, nextPlayer);
  // 在交棒前扣掉刚刚完成的一轮，避免托管 1 轮时还没出手就被收回。
  tickAiAutoTurns(s, prevPlayer);

  for (const u of s.units) {
    if (u.owner !== nextPlayer) continue;
    runTurnStart(s, u, nextPlayer, TURN_START.self, TURN_START.postSelf, rested.has(u.id));
  }
  for (const u of s.units) {
    if (u.owner !== nextPlayer) continue;
    runTurnStart(s, u, nextPlayer, TURN_START.postSelf, TURN_START.aura, rested.has(u.id));
  }

  // 光环、净化、修缮、筑墙、布雷、召唤、转属——全部自动触发
  turnStartSkills(s, nextPlayer);

  /*
   * 接手方的建筑先清一次场：射程里已经站着人的，就在这一刻打。
   *
   * 位置和以前那句 `fireBuildings(s, prevPlayer)` 一样，主语换了：
   * 以前是"守方在敌人接手时白打一轮"（和手动开火各算各的），
   * 现在是"轮到自己时，把这一回合的火力花在射程里还在的人身上"——
   * 同一份 `attacksLeft`，不会多打一发。
   */
  reactionVolleyAtTurnStart(s, nextPlayer);

  s.winner = s.winner ?? checkWinner(s);
  if (s.winner) {
    pushLog(s, s.winner, '对局结束');
    return { ok: true, state: s };
  }

  // 战报那句「回合开始，获得 X 金（含矿区…）」删掉（右上角已经有），
  // 但**收入结算本身照旧**——以前连 settleIncome 一起删了，经济规则不生效、9 条收入测试红。
  settleIncome(s, nextPlayer);
  /* 电力接入（2027-01-01 由武装时代开放）：收入结算后、扩展钩子之前叫一声，
   * 让各扩展的「吃电设备」（城郭的真空熔炼炉等）在这一步结电下料。 */
  for (const e of activeExpansions(s)) {
    e.hooks.onPowerSettled?.({ state: s, player: nextPlayer });
  }
  /* 收入刚结算完的口子（2026-12-24 R4/D1「半衰期」）：夹在收入之后、城市回血与
   * onTurnStart 之前，让「结算完收入再对资源动手」的规则（半衰期=减半）能挂上。 */
  for (const e of activeExpansions(s)) {
    e.hooks.onIncomeSettled?.({ state: s, player: nextPlayer, api: abilityApi });
  }

  // 回血放在收入之后、扩展钩子之前：先把这一回合的资源算清楚，
  // 再让城市在"自己的回合开始"这一刻修好城墙。
  recoverCities(s, nextPlayer);
  pushLog(s, nextPlayer, `回合开始`);

  for (const e of activeExpansions(s)) {
    e.hooks.onTurnStart?.({ state: s, player: nextPlayer, api: abilityApi });
  }
  // 清理在扩展回合初钩子中 hp 归零的载具/转运内单位（不触碰场上「油尽灯枯」的回光返照）
  sweepDeadStowed(s);

  /*
   * 地形自己的回合开始钩子（2026-12-20 R1 / E 步）：扫**当前玩家**的单位，
   * 脚下那一格的地形定义里带 `hooks.onTurnStart` 的就调一次——和修真包原来
   * 手扫「世界阴面每回合撕一次」同一拍（每个单位每轮在自己回合开始挨一次）。
   * 先调扩展钩子、再调地形钩子：扩展先改局面（如涨潮改地形），地形再按最终
   * 站位算——和上面 marks 的先后顺序同一个理由。
   */
  for (const u of [...s.units]) {
    if (u.hp <= 0 || u.owner !== nextPlayer) continue;
    const tile = tileAtOn(s, boardIdOf(u), u.x, u.y);
    if (!tile) continue;
    const th = terrainRecordOf(tile.terrain).hooks?.onTurnStart;
    if (!th) continue;
    th({ state: s, terrain: tile.terrain, unit: u, player: nextPlayer, api: abilityApi });
  }

  /*
   * 地形级的「回合开始」：**每种正在用的地形调一次** `hooks.onRoundStart`，
   * 不管有没有单位站上去，而且**只在走完一圈（`s.round` 才刚 +1）时调**——
   * "连续 3 回合没杀人"按整圈算，不是每个玩家的回合都算（一回合 = 所有席位各走一次）。
   * 走完一圈的那一刻在 `doEndTurn` 里有 `roundChanged` 传进来（见它的调用）。
   */
  if (roundAdvanced) {
    const seenTerrains = new Set<string>();
    for (const b of boardIds(s)) {
      const g = boardOf(s, b);
      for (const t of g.tiles) if (t) seenTerrains.add(t.terrain);
    }
    runTerrainRoundStart(
      s,
      seenTerrains,
      nextPlayer,
      abilityApi,
      (t) => terrainRecordOf(t).abilities ?? [],
      (t) => terrainRecordOf(t).hooks,
    );
  }

  // 地上的东西也在"回合开始"这一刻结算（火场、毒雾、自爆引信……）。
  // 放在扩展钩子之后：扩展先把局面改完（比如涨潮把浅滩变成水），
  // 再由留痕按最终地形判断，省得同一步里两种效果各算一次地形。
  if (marksOf(s).length > 0) {
    tickMarks(s, nextPlayer, markApi(s));
    sweepDead(s);
  }

  return { ok: true, state: s };
}

/** 城市名，用左上角坐标表示，比如 C8 */
export function cityName(city: City): string {
  return `${String.fromCharCode(65 + city.x)}${city.y + 1}`;
}

/**
 * 视野计算。
 *
 * 地形是全图已知的（战场地图本来就该是已知信息），迷雾只遮敌方单位。
 * 这是"星际式"迷雾而不是"文明式"地形探索，对回合制战棋更合适：
 * 你不需要为"这片地是什么"消耗决策，只需要为"敌人在哪"消耗决策。
 */
/**
 * 本方所有的"眼睛"：每个自己单位的视野半径，加每座自己城市的城郊视野。
 *
 * 抽出来是因为**可见性有两个消费者**：整张可见格表（`visibleTilesOf`，渲染和记忆用）
 * 和单格判定（`tileVisibleTo`，攻击合法性用）。两边各写一遍来源，
 * 迟早出现"画出来是亮的、却打不着"或者反过来。来源只此一份。
 */
/** `query.ts` 的 `canSeeTileOn` 靠这个拿到"谁看得见"（几何那一层只认圆） */
registerVisionSources((s, p, fn) => {
  forEachVisionSource(s, p, (board, x, y, r, unit) => fn({ board, x, y, r, unit, airborne: isAirborneUnit(s, unit) }));
});
/* 视线遮挡也要知道观察者自己的高度修正（`query.ts` 不能 import 本文件，注入） */
registerVisionSourceHeight((s, unit) => {
  const tile = tileUnder(s, unit);
  return unitHeightOf(s, unit) - terrainHeightOf(surfaceTerrain(tile) ?? 'plain');
});

/**
 * 给收容等下层模块用的**实际视野**读数（2026-12-17）。
 * 那些模块要判"某单位的视野罩不罩得住"，但不能 import 本文件（会成环，
 * 见 `src/core/containment/README.md`）。这里把 `visionOf` 注入进 `query.ts`。
 */
registerVisionRadius((s, unit) => visionOf(s, unit));

/** 给收容单兵 AI 用的**可达格**（同一把尺子：searchMovement，含地形/占位/扩展改价；2026-12-18） */
registerReachableTiles((s, unit) => searchMovement(s, unit));

/** 给收容单兵 AI 用的「能不能打到」（同一把尺子：canStrike；2026-12-20 海鳗 AI 用） */
registerCanStrike((s, attacker, target) => canStrike(s, attacker, target));
registerUnitSight(unitInSightOf);
/** 给收容包能力用的「能不能打到」（同一把尺子：canStrike；2026-12-25 幸运儿「敌人视野里多目标时不可选」用） */
registerContainmentCanStrike((s, attacker, target, opts) => canStrike(s, attacker, target, opts));
registerContainmentSeesTarget((s, viewer, target) => unitSeesTarget(s, viewer, target));
/** 给收容包能力用的「溅射覆盖格」（和兵种攻击的溅射同一张图；渡劫者回合结束那一下用） */
registerContainmentStrikeCover((g, a, hit, radius, line) => strikeCoverCells(g, a, hit, radius, line));

/**
 * 遍历这一方的视野来源：每个自己的兵（带 unit），每座自己的城的每一格。
 *
 * 2026-12-16 起多带一个 `unit`：视线遮挡要问"这个来源是不是空中单位"
 * （空中不被遮挡）。城的来源没有 unit。
 */
function forEachVisionSource(
  s: GameState,
  p: PlayerId,
  fn: (board: BoardId, x: number, y: number, r: number, unit?: Unit) => void,
  onlyBoard?: BoardId,
): void {
  // 只在本次遍历复用驻军建筑与通讯站加成。切图时先排除其它棋盘上的观察者。
  const batch: VisionBatch = {
    buildings: s.units.filter(u => s.unitTypes[u.type]?.category === 'building'), shared: new Map(),
  };
  for (const u of s.units) {
    if (u.owner !== p || (onlyBoard !== undefined && boardIdOf(u) !== onlyBoard)) continue;
    fn(boardIdOf(u), u.x, u.y, visionOf(s, u, batch), u);
  }
  for (const city of s.cities) {
    if (city.owner !== p || !isActiveCity(city)) continue;
    for (const t of cityTiles(city)) fn(boardIdOf(city), t.x, t.y, CONFIG.cityVision);
  }
}

/**
 * **一张图**的可见格。
 *
 * 多图之后，"谁看得见哪"必须按图分开算：月球上的侦察兵不该点亮地球的格。
 * 视野来源（单位、城市）带着自己的 `board`，这里只收同一张图的那些。
 *
 * `id` 缺省地球：绝大部分调用点（AI 威胁图、寻路、热度）只关心地球，
 * 保持原来的签名，行为一格不变。
 */

/**
 * 这一方**真正看得见**这一格吗（2026-11-21）。
 *
 * 和 `playerView` 的裁剪同源，但**不看 `state.fog` / `showAll`**：
 * 那两个是"玩家想不想看全图"，不是"能不能打到"。
 * 关掉迷雾之后双方都看得见整张地图，但打一个没人看见的目标依然不该成立——
 * 这条判据就是"看全图 ≠ 能打全图"。
 */
export function canSeeTile(s: GameState, side: PlayerId, x: number, y: number, board = EARTH): boolean {
  /*
   * 几何部分（视野圈 / 城格 / 点亮 / 侦察）在 `query.ts` 的 `canSeeTileOn`：
   * 那个文件只做纯查询，扩展可以直接 import 它，不会把整个规则层拖进来。
   *
   * 这里只补**扩展那一层**（`extraVision`）——它只有规则层知道，
   * 因为它要跑钩子。顺序和以前一样：先问几何，问不到再看扩展给了什么。
   */
  return canSeeTileOn(s, side, board, x, y) || extraVisionAt(s, side, board, x, y);
}

/** 落点和可见性查询都认同一批扩展视野，旧的单图钩子只给地球格。 */
function extraVisionAt(s: GameState, player: PlayerId, board: BoardId, x: number, y: number): boolean {
  const i = idxOn(s, board, x, y);
  for (const e of activeExpansions(s)) {
    if (board === EARTH && e.hooks.extraVision?.({ state: s, player })?.includes(i)) return true;
    if (e.hooks.extraVisionBoard?.({ state: s, player, board })?.includes(i)) return true;
  }
  return false;
}

export function visibleTilesOn(s: GameState, p: PlayerId, id: BoardId = EARTH): Set<number> {
  const out = new Set<number>();
  const board = boardOf(s, id);
  // 仅对这一次视野求并集有效。单位移动、击杀或换图后重新筛选，不会沿用旧遮挡。
  const blockers = s.units.filter(u => boardIdOf(u) === id && hasFlagOn(s, u, 'blocksVision'));

  forEachVisionSource(s, p, (b, cx, cy, r, unit) => {
    if (b !== id) return;
    // 视线遮挡（2026-12-16）：「圆 ∩ 视线没被地形高度挡住」；空中观察者不遮挡
    const airborne = unit !== undefined && isAirborneUnit(s, unit);
    // 「超感知」：视野不被遮挡（地形高度、挡视线的单位都挡不住）
    const unblocked = unit !== undefined && (s.unitTypes[unit.type]?.abilities ?? []).includes('super-sense');
    // 观察者自己的高度修正也进视线遮挡（unitHeightOf − 地形高度）
    const obsDelta = unit !== undefined
      ? unitHeightOf(s, unit) - terrainHeightOf(surfaceTerrain(tileAtOn(s, b, cx, cy)) ?? 'plain')
      : 0;
    const wrapVis = (board as { wrap?: boolean }).wrap === true;
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (!inVisionRange(dx, dy, r)) continue;
        const x = wrapVis ? wrapMod(cx + dx, board.w) : cx + dx;
        const y = wrapVis ? wrapMod(cy + dy, board.h) : cy + dy;
        if (x < 0 || y < 0 || x >= board.w || y >= board.h) continue;
        const index = y * board.w + x;
        if (out.has(index)) continue;
        if (!airborne && !unblocked && terrainBlocksSight(s, b, cx, cy, x, y, obsDelta, blockers)) continue;
        out.add(index);
      }
    }
  }, id);

  /*
   * 扩展的"额外视野"。
   *
   * 放在这里而不是视图层（fog.ts）是有意的：这条规则**连 AI 一起生效**——
   * 修真修士突破时点的"异象"要让对面不但看得见，还能据此派兵去劫杀。
   * 只改画面不改决策的话，单机打 AI 这个机制就等于不存在。
   *
   * 代价是它进了热路径（寻路、威胁圈、记忆刷新都会调这个函数），
   * 所以钩子必须是纯函数且尽早返回；扩展那边先判 `s.current !== player`
   * 再遍历单位，空手而归的时候只花一次比较。
   *
   * **目前只在地球上生效**：钩子返回的是地球的格索引，把它当成别的图的索引
   * 会点亮完全无关的格子。等有扩展真的要给月球加视野时，把钩子的返回值
   * 改成"按图分组"再放开这条限制。
   */
  if (id === EARTH) {
    for (const e of activeExpansions(s)) {
      const extra = e.hooks.extraVision?.({ state: s, player: p });
      if (!extra || extra.length === 0) continue;
      for (const i of extra) out.add(i);
    }
  }
  // 按图的额外视野（任何图都认，2026-12-17：口袋次元全图视野）
  for (const e of activeExpansions(s)) {
    const extra = e.hooks.extraVisionBoard?.({ state: s, player: p, board: id });
    if (!extra || extra.length === 0) continue;
    for (const i of extra) out.add(i);
  }

  /*
   * 「点亮一回合」：核心机制，**不经过扩展钩子**，所以任何图都能用
   * （钩子那条还是地球专供，见上面的说明）。
   * 修真的异象、太空的发射井都记在这里，规则层与 AI 一起认。
   */
  for (const i of spotlightCellsOn(s, p, id)) out.add(i);
  // 侦察情报：遥感模块看到的那几格，和"自己视野"同一层
  for (const i of reconCellsOn(s, p, id)) out.add(i);
  // 关卡的大块临时照明只合并一次，供视图、记忆和同一次选敌查询共用。
  if (id === EARTH && s.revealed) {
    for (const mark of s.revealed) if (mark.until >= (s.round ?? 1)) out.add(mark.i);
  }

  return out;
}

/** 地球的可见格。老名字保留：调用点太多，而且它们本来也只看地球。 */
export function visibleTilesOf(s: GameState, p: PlayerId): Set<number> {
  return visibleTilesOn(s, p, EARTH);
}

/**
 * 这一格此刻在不在 `p` 的视野里。
 *
 * 存在的理由：**看得见才打得到**。以前规则层完全不看视野——地图是公开的
 * （基础迷雾只遮单位、不遮地形），于是"城里明明是一片雾，弓手照样能把城墙砸了"。
 * 视图层用 `visibleTilesOf` 画明暗，规则层却用射程判合法，两套口径必然对不上。
 *
 * 用单格判定而不是整张可见格表：这条进了攻击合法性，是热路径
 * （AI 每回合要把每个兵 × 每个目标都问一遍），而建一张全图集合太贵。
 */
export function tileVisibleTo(
  s: GameState,
  p: PlayerId,
  x: number,
  y: number,
  id: BoardId = EARTH,
): boolean {
  if (!s.fog) return true;
  /*
   * 决策作用域里改查"整张可见格表"。
   *
   * 逐格扫来源在单次调用上是省钱的（建全图集合确实更贵），但它被乘在
   * "每个兵 × 每个目标"上：一百个兵时，一次思考要把同一张可见表算几万遍。
   * 作用域内按 (局面, 阵营, 图) 建一次表，之后每格一次哈希。
   *
   * 两种算法等价：`visibleTilesOn` 就是把下面这个循环收集成集合，
   * 再并上额外视野 / 点亮 / 侦察——三条这里也逐个查了。
   */
  const cache = memoTable<Map<string, Set<number>>>(VISION_TABLE + ':cells');
  if (cache) {
    const byKey = memoByState(cache, s, () => new Map<string, Set<number>>());
    const key = `${p}:${id}`;
    let set = byKey.get(key);
    if (!set) {
      set = visibleTilesOn(s, p, id);
      byKey.set(key, set);
    }
    return set.has(y * boardOf(s, id).w + x);
  }
  if (isRevealedTile(s, id, x, y)) return true;
  let lit = false;
  /* 周期边界（无限空间）：逐格判定也按「绕圈后的最短差」算在不在视野半径内。 */
  const visGrid = boardOf(s, id);
  const visWrap = (visGrid as { wrap?: boolean }).wrap === true;
  forEachVisionSource(s, p, (b, cx, cy, r, unit) => {
    if (lit) return;
    if (b !== id) return;
    const vdx = visWrap ? wrapDelta(x - cx, visGrid.w) : x - cx;
    const vdy = visWrap ? wrapDelta(y - cy, visGrid.h) : y - cy;
    if (!inVisionRange(vdx, vdy, r)) return;
    const unblocked = unit !== undefined && (s.unitTypes[unit.type]?.abilities ?? []).includes('super-sense');
    const obsDelta = unit !== undefined
      ? unitHeightOf(s, unit) - terrainHeightOf(surfaceTerrain(tileAtOn(s, b, cx, cy)) ?? 'plain')
      : 0;
    if (!visionSourceSees(s, { board: b, x: cx, y: cy, r, unit }, x, y, unit !== undefined && isAirborneUnit(s, unit), unblocked, obsDelta)) return;
    lit = true;
  }, id);
  if (lit || extraVisionAt(s, p, id, x, y)) return true;
  // 点亮 / 侦察：按这张图的格号比对（任何图都认）
  const spotCell = y * boardOf(s, id).w + x;
  if (spotlightCellsOn(s, p, id).includes(spotCell)) return true;
  if (reconCellsOn(s, p, id).includes(spotCell)) return true;
  return false;
}

/**
 * 这座城此刻在不在 `p` 的视野里：**任意一格**被看见就算。
 *
 * 和 `fog.ts` 的 `cityInSight` 是同一条判据（那边手里已经有整张可见格表，
 * 就地查更省）。一座城的城墙露出一角，就知道那儿有座城——但攻城打的是整座城，
 * 所以只要有一面墙在视野里，它就打得。
 */
export function cityInSightOf(s: GameState, viewer: PlayerId, city: City): boolean {
  if (!s.fog) return true;
  const id = boardIdOf(city);
  for (const t of cityTiles(city)) {
    if (tileVisibleTo(s, viewer, t.x, t.y, id)) return true;
  }
  return false;
}

/**
 * `p` 能不能**指到**这个单位：它站的格子看得见，而且它没有藏起来。
 *
 * 这是"看得见才打得到"的统一判据，攻击候选、塔的反应射击、挨打后的反击
 * 三处共用。分成两个条件是因为它们回答的是不同的问题：
 *
 *   · `tileVisibleTo` —— 那片地你熟不熟（地形是公开的，只要视野够）；
 *   · `isHiddenFrom`  —— 那个**兵**露不露头（潜行/潜航/隐身另算）。
 *
 * 只查地形会漏掉后者：一个蹲在林子里、刚结束回合的斥候，格子看得见，
 * 但它在迷雾里就是不显形。以前靠"界面不画、AI 只吃 playerView"侥幸成立，
 * 换成塔的反应射击（它直接读 `s.units`）就立刻能打到看不见的人了。
 */
export function unitInSightOf(s: GameState, p: PlayerId, u: Unit): boolean {
  if (!s.fog) return true;
  return tileVisibleTo(s, p, u.x, u.y, boardIdOf(u)) && !isHiddenFrom(s, u, p);
}

/**
 * 从**某个单位**的视角看：它能看见目标单位 u 吗。
 *
 * 2026-12-19：`uncontrolled` 删掉后所有单位一样看 owner 的视野（收容物有独立席位，
 * 自己就是 owner），不再有「不受控单位改用自身视野」的特例。
 */
export function unitSeesTarget(s: GameState, viewer: Unit, u: Unit): boolean {
  // 兼容关雾时只给目标 ID 的旧指令。带落点的攻击另由 applyAction 检查实际格。
  return (!s.fog && !hasFlagOn(s, viewer, 'reactionShot')) || canAimAtUnit(s, viewer.owner, u);
}

/** 红框、轮巡和自动射击都要有可瞄准的格。全图显示时仍用本方所有观察者的实际视野。 */
export function canAimAtUnit(s: GameState, side: PlayerId, u: Unit, sight: AimSight = 'cell'): boolean {
  if (sight !== 'cell') return sight.has(u.id);
  if (s.fog) return unitInSightOf(s, side, u);
  const board = boardIdOf(u);
  if (canSeeTile(s, side, u.x, u.y, board)) return true;
  return footprintOf(s, u) > 1 && tilesOfUnit(s, u).some((p) => canSeeTile(s, side, p.x, p.y, board));
}

/**
 * 把"谁现在看到了什么"写回记忆。
 *
 * 必须每次状态迁移后都跑一次，否则幽灵位置会停在上上个回合。
 * 这段逻辑放在规则内核里而不是 UI 里，就是为了让它不可被忘记。
 */
/**
 * 「黑暗动乱 × 浓雾蔽野」要抹掉记忆的格（2026-12-01）。
 *
 * 两个扩展没同时开 → 返回 `null`（连一次数组分配都不做）。
 * 同时开 → 返回当前暗影覆盖的地球格号。
 *
 * 为什么单独抽一个函数：`refreshMemory` 里有四处要问这件事，
 * 而且这个判断以后可能还要加条件（比如"只有仙境以上才抹"），
 * 散在四处迟早改漏一处。
 */
function shadowErasureCells(s: GameState): ReadonlySet<number> | null {
  const ids = s.config.expansionIds ?? [];
  if (!hidesTerrainInFog(ids)) return null;
  if (!ids.includes('dark-turmoil')) return null;
  const cells = s.overlays?.shadow;
  if (!cells || cells.length === 0) return null;
  return new Set(cells);
}

export function refreshMemory(s: GameState): void {
  if (!s.fog) return;

  // 只有「浓雾蔽野」需要地形与城市的记忆：它把地图也遮了，
  // 走过的地方必须留下个样子，否则第二次经过等于第一次来。
  const keepMap = hidesTerrainInFog(s.config.expansionIds);
  const ids = boardIds(s);

  for (const p of seatsOf(s)) {
    /*
     * 可见格按图各算一份。
     *
     * 这一步不能省成"只算地球"：月球上的侦察兵不该刷新地球的记忆，
     * 反过来地球的视野也不该把月球上的敌人记进幽灵表。
     */
    const visByBoard: Record<BoardId, Set<number>> = {};
    for (const id of ids) visByBoard[id] = visibleTilesOn(s, p, id);

    const mem = s.memory[p];
    const aliveIds = new Set(s.units.map((u) => u.id));

    for (const u of s.units) {
      if (u.owner === p) continue;
      const id = boardIdOf(u);
      const vis = visByBoard[id];
      if (!vis || !vis.has(idxOn(s, id, u.x, u.y))) continue;
      // 潜行中的单位不该刷新坐标：它"还在原地"这件事本身也是情报
      if (isHiddenFrom(s, u, p)) continue;

      const known = mem.known.find((k) => k.id === u.id);
      if (known) {
        known.x = u.x;
        known.y = u.y;
        known.type = u.type;
        known.board = id;
        known.seenAt = s.turn;
      } else {
        mem.known.push({ id: u.id, type: u.type, x: u.x, y: u.y, board: id, seenAt: s.turn });
      }
    }

    // 记忆中的单位如果在视野里消失了，说明确实被消灭了，可以忘掉。
    // 如果那格看不见，就继续保留——你不知道它死了还是走了。
    mem.known = mem.known.filter((k) => {
      if (aliveIds.has(k.id)) return true;
      const id = k.board ?? EARTH;
      const vis = visByBoard[id];
      return !vis || !vis.has(idxOn(s, id, k.x, k.y));
    });

    const ownBridges = new Set(s.units.filter((u) => u.owner === p && isBridgeDef(s.unitTypes[u.type])).map((u) => u.id));
    for (const id of ids) {
      const board = boardOf(s, id);
      const remembered = mem.bridgesByBoard?.[id] ?? {};
      for (const i of visByBoard[id]!) {
        const bridge = bridgeAt(board.tiles[i]);
        if (bridge?.source === 'map' || bridge?.source === 'built' ||
            (bridge?.source === 'unit' && !ownBridges.has(bridge.unitId))) remembered[i] = true;
        else delete remembered[i];
      }
      if (Object.keys(remembered).length > 0) (mem.bridgesByBoard ??= {})[id] = remembered;
    }

    if (!keepMap) continue;

    /*
     * 地形按"此刻亲眼看得到的"刷新，**每张图一份**。
     *
     * 以前看过、现在看不见的格不会被抹掉——那正是这份记忆存在的意义。
     * 地球同时往老的 `mem.tiles` 里写一份：那个字段已经进了老存档，
     * 浓雾扩展也只作用于地球，两边都留着最省事。
     */
    mem.tilesByBoard ??= {};
    for (const id of ids) {
      const vis = visByBoard[id]!;
      const board = boardOf(s, id);
      const store = (mem.tilesByBoard[id] ??= {});
      for (const i of vis) {
        const tile = board.tiles[i];
        if (!tile) continue;
        // 反侦察：记忆里也记"这个视角看到的地形"（螺旋路记成平原），
        // 否则走过一圈回来仍然记得它是螺旋路，反侦察就漏了。
        let seenTerrain = tile.terrain;
        for (const e of activeExpansions(s)) {
          const h = e.hooks.hideTerrain;
          if (!h) continue;
          const seen = h({ state: s, board: id, x: i % board.w, y: Math.floor(i / board.w), terrain: tile.terrain, viewer: p });
          if (seen && seen !== seenTerrain) seenTerrain = seen;
        }
        store[i] = seenTerrain;
      }
      /*
       * ── 黑暗动乱 × 浓雾蔽野：暗影把记忆抹掉（2026-12-01，作者纠正）──
       *
       * 语义是**"这格变回从没探索过"**，不是"这一帧不给看"。
       *
       * ── 为什么必须在这里删，而不是"暗影在时不写"──────────────
       *
       * 第一版只做了"暗影格别写进记忆"。那有个致命的洞：
       * **暗影移开之后**，那格就重新被正常写进记忆 —— 于是玩家看到
       * "刚才黑的那片现在又能看了"，直接反推出"那里刚才有诡异"。
       * 这比不做还糟：等于给玩家一个免费的怪物位置提示。
       *
       * 现在改成**主动删**：每回合末把暗影覆盖的格从记忆里抹掉。
       * 它立刻退回"未探索"，下次玩家自己走过去，走正常的开视野流程
       * 就能重新记住——直到暗影再来一次。
       *
       * 删完再 `store` 里那份也要同步（下面 `mem.tiles` 是从 `store` 拷过去的）。
       */
      if (id === EARTH) {
        const shadow = shadowErasureCells(s);
        if (shadow) {
          for (const i of shadow) delete store[i];
        }
      }
      if (id === EARTH) {
        mem.tiles ??= {};
        mem.tiles = {...store};
      }
    }

    // 城目前只在地球：其它图不放城（见 board 的迁移约定）
    mem.cities ??= [];
    const earthVis = visByBoard[EARTH]!;
    for (const city of s.cities) {
      if (boardIdOf(city) !== EARTH) continue;
      // 沾到城的任意一格就算见过：城格是实心的，视野一定先落在它身上
      if (!cityTiles(city).some((t) => earthVis.has(idxOn(s, EARTH, t.x, t.y)))) continue;
      const snap = { owner: city.owner, era: city.era, ruined: city.ruined === true, seenAt: s.turn };
      const known = mem.cities.find((c) => c.id === city.id);
      if (known) Object.assign(known, snap);
      else mem.cities.push({ id: city.id, ...snap });
    }
  }
}

/** 当前玩家还能做什么，给 UI 判断按钮是否可用 */
export function playerHasActions(s: GameState): boolean {
  return unitsOf(s, s.current).some((u) => canMove(u) || canAttack(u));
}

/**
 * 把这一格上的战利品收进 `picked`（按拾取者记账）。
 *
 * 只有肉鸽会开 `drops`；普通对局里这是空转。
 */
/** 一档箱爆钥匙的概率（2026-11-29 定：三成半，够用又不至于满地是钥匙） */
const KEY_DROP_CHANCE = 0.35;

/**
 * 箱子/守卫箱掉落（`chest:1/2/3`）开出来是什么物品。
 *
 * 箱子不再记进 `state.picked` 账，而是在 `pickUpAt`
 * 里**当场开出来**（同一套确定性算法：按位置、回合、兵种哈希）→ 一件具体物品（`item:<id>`）
 * 塞进 `Unit.items`。非箱子掉落（`permit:` 等不是箱子的）返回 null，退回老路。
 */
function rollLootFromDrop(s: GameState, fromType: string, unit: Unit): string | null {
  if (fromType !== 'chest:1' && fromType !== 'chest:2' && fromType !== 'chest:3') return null;
  const tier = Number(fromType.slice(6)) || 1;
  const h = fnv1a(`${s.seed ?? 0}:${s.turn}:${unit.id}:${fromType}:${s.lootKeys ?? 0}:${unit.x},${unit.y}`);
  const roll = (h % 1000) / 1000;
  const era = Math.min(6, tier * 2);
  return lootForEra(era, roll, s.config.expansionIds ?? []);
}

/**
 * 2026-12-27：**玩家捡起地上的物品** → 记一条「关键一步」（战报卡第 2 条）。
 *
 * 用户：「关键一步要能外部修改内容，比如这里（C-2）是拿到世界上最锋利的法棍」。
 * 最省事又准确的来源就是**真的捡到的这双时刻**：只在 `s.levelState.claim` 还没被
 * 关卡事件写过、且捡的是玩家自己队伍的东西时记一条「拿到 <物品名>」。
 * 关卡作者想写别的话，在事件里用 `{ kind: 'claim' }` 先占住就行（先到先得）。
 */
function recordItemClaim(s: GameState, unit: Unit, res: { picked: Array<{ id: string }> }): void {
  if (!res.picked.length) return;
  if (s.levelState?.claim) return; // 关卡事件已经指定过关键一步
  // 只认"我"这一边（收容物/敌人捡的不算玩家成就）
  const meId = s.config.firstSide ?? 'A';
  if (!sameTeam(s, unit.owner, meId)) return;
  const it = res.picked[0]!;
  const def = itemDefIn(s, it.id);
  const name = def?.name ?? it.id;
  const ls = s.levelState ?? (s.levelState = { fired: [] });
  ls.claim = { key: `pick:${it.id}`, turn: s.turn, text: `拿到「${name}」` };
}

function pickUpAt(s: GameState, unit: Unit): void {
  /*
   * 只有"能结算的人"才开箱/捡箱子类掉落（2026-11-29）。
   * 不然敌人一路走过把箱子吃干净，玩家到那儿只剩空气。
   *
   * 具体物品（`item:<id>`，比如扔在地上的丹药）不受这个限制——
   * 普通对局里谁走到那一格都能捡（自己的、别人的都行，按 `canPickUp` 判槽位）。
   * 下面这段「开箱 + 老式 picked 账」仍然只给远征（有 lootOwner）的人走。
   */
  // 召唤物属于战时临时单位，不代开宝箱、不拾取战利品，避免白白吞掉掉落物
  if (unit.summoned || s.unitTypes[unit.type]?.summonedOnly) return;
  const lootOwner = s.lootOwner === unit.owner;
  if (!lootOwner) {
    recordItemClaim(s, unit, pickUpItemDrops(s, unit));
    pickUpUnitForm(s, unit);
    return;
  }
  /*
   * 先开箱（2026-11-29）：脚下的箱子把里面的东西摊到地上，
   * 然后走正常的拾取流程——**"开"和"捡"是同一步**，玩家不用多点一次。
   */
  if (s.chests && s.chests.length > 0) {
    const here = s.chests.filter((c) => c.x === unit.x && c.y === unit.y);
    if (here.length > 0) {
      s.drops = s.drops ?? [];
      const opened: number[] = [];
      for (const c of here) {
        /*
         * 二档以上是上锁的（2026-11-29）：**得先有钥匙**。
         * 没钥匙就留在原地——这一步只是"走到了锁着的箱子前"，不开。
         */
        if (c.tier >= 2) {
          if ((s.lootKeys ?? 0) <= 0) continue;
          s.lootKeys = (s.lootKeys ?? 0) - 1;
        }
        s.drops.push({ x: c.x, y: c.y, fromType: `chest:${c.tier}` });
        opened.push(c.tier);
        /*
         * 一档箱有概率顺手给一把钥匙（2026-11-29 用户点名）。
         * 用确定性公式而不是 Math.random：同一局同一格永远同一个结果，回放才对得上。
         */
        if (c.tier === 1) {
          const roll = keyDropRollRand(c.x, c.y, s.turn);
          if (roll < KEY_DROP_CHANCE) s.drops.push({ x: c.x, y: c.y, fromType: 'key' });
        }
      }
      if (opened.length > 0) {
        s.chests = s.chests.filter((c) => !(c.x === unit.x && c.y === unit.y));
      }
    }
  }
  if (!s.drops || s.drops.length === 0) return;
  const left: { x: number; y: number; board?: string; fromType: string }[] = [];
  for (const d of s.drops) {
    if ((d.board ?? 'earth') !== boardIdOf(unit) || d.x !== unit.x || d.y !== unit.y) {
      left.push(d);
      continue;
    }
    /* 具体物品（`item:<id>`）走物品层（下面的 `pickUpItemDrops`）——不进 `picked` 账 */
    if (isItemDrop(d.fromType)) {
      left.push(d);
      continue;
    }
    if (d.fromType === 'key') {
      // 钥匙直接进计数，不占 3 格、也不进拾取账
      s.lootKeys = (s.lootKeys ?? 0) + 1;
      continue;
    }
    /*
     * **落地即入包**——箱子（`chest:N`）当场开出具体物品，
     * 许可（`permit:`）/押运封条（`cargo:seal`）等本身也是物品定义，统统经 `pickUpLootItem`
     * 进 `Unit.items`（`slot:'gear'`）；槽满或不认识的，留在原地（`left.push`）或记旧账。
     */
    const rolled = rollLootFromDrop(s, d.fromType, unit) ?? (itemDefIn(s, d.fromType) || isPermitItem(d.fromType) ? d.fromType : null);
    if (rolled) {
      const leftOver = pickUpLootItem(s, unit, rolled);
      if (leftOver) left.push(d);
      continue;
    }
    s.picked = s.picked ?? [];
    s.picked.push({ unitId: unit.id, fromType: d.fromType });
  }
  s.drops = left;
  /* 具体物品（`item:<id>`）走物品层——槽满了留原地 */
  recordItemClaim(s, unit, pickUpItemDrops(s, unit));
  /* R3 F 步：贴着己方的双形态单位（法器）也自动收进背包（同一个拾取口径） */
  pickUpUnitForm(s, unit);
}

/*
 * 给太空包的几个技能注入规则层的查询。
 *
 * ── 为什么要在**这里**装 ──────────────────────────────────
 *
 * `space/orbital-drop.ts` 需要 `visibleTilesOn`（视野）。直接从那个文件
 * `import { visibleTilesOn } from '../rules.ts'` 会形成
 * `rules → expansions → space-age → orbital-drop → rules` 的**静态环**，
 * 于是 `mark-registry.ts` 在环里读到 `EXPANSIONS` 时报
 * `Cannot access 'EXPANSIONS' before initialization`（2026-12-03 踩过，
 * 当时规则书直接生成不出来）。
 *
 * 本文件处在环的末端：模块顶层跑完时一切都已就绪。在这里把函数**传进去**，
 * 那个文件就只需要拿到一个变量，不再 import 本文件。
 *
 * 函数声明会提升，所以放在文件末尾也拿得到 `visibleTilesOn`。
 */
installOrbitalDrop({ visibleTilesOn });
installReturnToOrbit();
/* 收容物落点：把「这格某方看不看得见」注入给收容包的 `placement.ts`（避免它反向 import 本文件成环） */
installContainmentPlacement({ visibleTo: (s, p, x, y, board) => tileVisibleTo(s, p, x, y, board as never) });

/*
 * 技能声明对账（2026-12-04，C-5 末一步）。
 *
 * 放在这里而不是各个包自己检查：本文件处在依赖环的末端，模块顶层跑完时
 * 所有扩展都已经注册好了。**放在别处会误报"还没注册"**。
 *
 * 查的是"声明带了自己的结算函数、但那段代码不在"这种错——以前它会静默，
 * 玩家只看到"点技能没反应"，开发者查不出原因。
 */
{
  const problems = auditSkillDecls();
  if (problems.length > 0) {
    console.warn(`[技能] ${problems.length} 条技能声明对不上，放技能会没反应：`);
    for (const p of problems) console.warn(`  · ${p}`);
  }
}
