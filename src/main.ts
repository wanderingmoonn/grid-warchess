/**
 * 组装层：把规则内核、视图过滤、渲染、存档粘在一起。
 *
 * 这一层只做三件事：读事件 → 造 Action → 重绘。
 * 它不允许直接改 state 的任何字段（切换迷雾除外，那不是规则行为）。
 */

import { openingObjective } from './core/level-objective.ts';
import { isNaval } from './core/naval.ts';
import { hasFlag } from './core/ability-registry.ts';
import { installBetaStorageIsolation } from './core/beta-storage.ts';
import { isBetaChannel } from './core/channel.ts';
import { notifyBetaDevtools, registerMainBetaBridge } from './ui/beta-devtools-bridge.ts';
installBetaStorageIsolation();
if (isBetaChannel() && typeof document !== 'undefined') {
  document.title = '【测试服】时代与回旋镖 · 内部预览';
}

import { stackRank, sortForPickCycle, pickOrderRank, chooseStackTarget, cyclePick, hasCrushAbility } from './ui/unit-stack.ts';
import { earthW, earthH, earthTiles } from './core/query.ts';
import { terrainNameOf } from './core/terrain-defs.ts';
import './style.css';
import * as tutorial from './ui/tutorial.ts';
import { createMatchReportFlow } from './ui/match-report-flow.ts';
import { createSideDrawer } from './ui/side-drawer.ts';
import { eggPlacement } from './ui/egg-placement.ts';
import { createBasicsTutorialMatch } from './core/tutorial-basics-run.ts';
import { createCrossingTutorialMatch } from './core/tutorial-crossing-run.ts';
import { createBuildTutorialMatch } from './core/tutorial-build-run.ts';
import { createSupplyTutorialMatch } from './core/tutorial-supply-run.ts';
import { parseTutorialLesson, type TutorialLesson } from './ui/tutorial-lessons.ts';

import { holdOf } from './core/carry.ts';
import { bridgeAt, bridgeCombatTarget, isBridgeDef } from './core/bridges.ts';
import { coversTile, skillsOf as skillsOfQuery, underConstruction } from './core/query.ts';
import { abilityGrantedSkills } from './core/containment/common/skill-grant-hook.ts';
import { isProducer } from './core/produce.ts';
import { ASCEND, ASCEND_PREFIX, SEND } from './core/gods/data.ts';
import { chooseOfferings } from './ui/ascension.ts';
import { owns as hasGateAbility } from './core/gods/faith.ts';
import { activeExpansions, eraCeilingOf, isKnownRuleId } from './core/expansions.ts';
// 上帝模式的「修士境界」：判定谁是修士、以及设等级要用的三个函数
import { isCultivatorDef } from './core/cultivation/identity.ts';
import {
  REALMS, MAX_RANK, getRank, setCultivationRank,
} from './core/cultivation/progression.ts';
import { hidesTerrainInFog } from './core/blackout.ts';
import type { BoardView } from './core/expansions.ts';
// 只取"这一方是不是 AI / 难度叫什么"这几个判断——它们要用来画首屏。
import {

  DEFAULT_BUDGET, aiActionKey, aiLevelOf, aiNameOf, aiProgressFingerprint, aiStallGuard, aiStepCap,
  anyAiSide, engineForAi, isAiSide, isContainmentSeat, viewerSeatOf,
} from './core/ai-meta.ts';
import type { AiBudget } from './core/ai-meta.ts';
import { aiEngines } from './core/ai-loader.ts';
import { aiNextCheckedAction } from './core/ai-action.ts';
import { CITY, CONFIG, eraDef, ORDER_IDLE, ORDER_UPGRADE } from './core/config.ts';
import { GOLD, RESOURCES, resourceName } from './core/resources.ts';
import { devicesOf, isArmorFrame, patchArmorState } from './core/armor.ts';
import { allLevels, applyLevelToConfig, levelById, validateLevel } from './core/level.ts';
import { loadUserLevels } from './core/userLevels.ts';
import {
  canRestart, parseRun,
  restartRun,
  type RunState,
} from './core/roguelike/run-state.ts';
import { initRunner, keepPlaying, MIN_EVAC_TURN, updateActiveRaid, deployRosterAtCity, onPlayerEndTurn, settleStage, type RunnerSnapshot } from './core/roguelike/runner.ts';
import { pickUpItemDrops, pickUpFloorItemAt, isItemDrop } from './core/item-actions.ts';
import { discardUnitGearSlot, pickupFloorDrop, tickRaidEscalation, evacReadiness, type RaidLootEvent } from './core/roguelike/runner.ts';
import { SLICE_STAGES, stageAt } from './core/roguelike/stages.ts';
import { buildableTypes, compileUnits, mergeUnits } from './core/roguelike/compile.ts';
import { ELITE_UNIT_MAP } from './core/roguelike/elites.ts';
import { actLabel, isBossStage } from './core/roguelike/stages.ts';
import { hardResetButton, mountExpeditionPacks, openBase, openCardChoice, openRestPanel, openRunPanel, openSettlePanel, type BaseAction } from './ui/roguelike/run-screen.ts';
import { WALL_STEPS, cityCapacity, citySizeFor } from './core/roguelike/roster.ts';
import { healRoster } from './core/roguelike/roster.ts';
import { sellGearAt } from './core/roguelike/roster.ts';
import {
  depositRun, syncDiscoveredItems, type RogueProfile,
  type RunEnding,
} from './core/roguelike/profile.ts';
import { firstWaveTurn, bindZoneAiAnchors, buildZoneLevel, zoneById, zoneChests, zoneScenario } from './core/roguelike/zones.ts';
import { acceptContract, claimContract, evaluateContracts, refreshProfileContract } from './core/roguelike/contracts.ts';
import {
  buyRecruit, withStarterSquad, swapGearBetweenUnits, deploySquadForRaid, equipFromStash, healAllBarracks,
  moveBarracksUnit, healUnitInBarracks, sellStashItem, settleRaidToProfile, toggleProfileExpansion,
  unequipToStash, unlockUnitWithPermit,
} from './core/roguelike/stash.ts';
import { normalizeExpeditionPacks } from './core/roguelike/packs.ts';
import { clearRogueProgress, exportRogueCode, restoreRogueBackup, loadRogueProgress, storeRogueProgress, type RogueProgress } from './storage/rogue.ts';
import { placeChests, placeGuards } from './core/roguelike/loot-spots.ts';
import { cityUpgradeCost } from './core/roguelike/rewards.ts';
import { itemById, itemWithEffect, isPermitItem, rarityLabel, maxHpWithGear, starterKit } from './core/roguelike/items.ts';
import { cardLevel, cardsToNext, drawCards, rngFrom } from './core/roguelike/cards.ts';
import { TACTICS, TACTIC_RATE, applyTacticNow } from './core/roguelike/tactics.ts';
import {
  cityArmorBonus,
  healsIntake,
  hornFreebies,
  RELIC_BY_ID,
  skipMoney,
} from './core/roguelike/relics.ts';
import { UNIT_TYPES } from './core/config.ts';
import type { LevelDef } from './core/level.ts';
import { playerView, viewOnBoard } from './core/fog.ts';
import { projectBoardOverlays } from './ui/board-overlays.ts';
import { createBoardTactics } from './ui/board-tactics.ts';
import { createUnitOrders, groups, type OrderSnapshot, type UnitGroup } from './ui/unit-orders.ts';
import { unitOrderMenu } from './ui/unit-order-menu.ts';
import { clearBoardTargeting, createBoardOperation } from './ui/board-operation.ts';
import { newHeatCells, visibleHeat } from './core/heat.ts';
import type { PlayerView } from './core/fog.ts';
import {
  abilityApi,
  applyAction,
  applyUnitAiAction,
  attackableTargets,
  bridgeAttackAt,
  buildSiteIndices,
  canAttack,
  canMove,
  cityAt,
  cityById,
  cityDefenseAfterUpgrade,
  citiesOf,
  cityTiles,
  cityName,
  distBetweenUnits,
  distToUnit,
  disbandRefundOf,
  heroBlocked,
  activeSkillsOf,
  maxHpOf,
  movePower,
  hasQuit,
  incomeOf,
  unitLayer,
  isEliminated,
  orderDirectiveOf,
  ordersOf,
  orderSitesOf,
  planBothReady,
  recruitPriceOf,
  recruitSpawnCells,
  refreshMemory,
  siegeTargets,
  terrainWalkable,
  unloadSiteIndices,
  unitsAtOn,
  unitsOf,
  upgradeCostOf,
  utype,
} from './core/rules.ts';
import {
  addBoardForGod,
  addExtraAbility,
  addSeatForGod,
  clearUnits,
  deleteUnitsInRect,
  fillUnitsInRect,
  paintRect,
  paintTerrain,
  placeCity,
  placeItem,
  placeUnit,
  rectH,
  rectOf,
  rectW,
  removeAt,
  removeBoardForGod,
  removeExtraAbility,
  removeSeatWithThings,
  sandboxCityProblem,
  translateUnitsInRect,
  unitsInRect,
} from './core/sandbox.ts';
import type { Rect, SandboxResult } from './core/sandbox.ts';
import { itemTableFor, removeItem, itemDefIn } from './core/items.ts';
/*
 * 上帝模式的「纬度」旋钮要用它：纬度是从种子散列出来的，而沙盒里想试
 * "赤道图长什么样"就得能读出当前是几度、点一下换一条。
 * 这是**界面读扩展的东西**，不是核心认识天气——核心那边早就拆干净了。
 */
import { latitudeOf, stepClimateField } from './core/seasons/field.ts';
import { loadCustomUnits } from './core/customUnits.ts';
import { createMatch, DEFAULT_CONFIG, randomSeed } from './core/setup.ts';
import { CURRENT_VERSION, adoptRemoteState } from './core/save-migrate.ts';
import { godFogOff, PLAYER_ORDER, seatsOf } from './core/types.ts';
import type { Action, BoardId, City, CombatDefeats, GameState, MatchConfig, OrderDirective, PlayerId, Terrain, Unit } from './core/types.ts';
import { lineBetween } from './core/grid-line.ts';
import {
  angledBoardMarker,
  cellAtPoint,
  coordsFromEvent,
  paintCombatCues,
  refreshAngledBoardMotion,
  setBoardCanvasPaused,
  renderActiveBoard,
  setAngledBoardHover,
} from './ui/board.ts';
import { bindBoardKeys } from './ui/board-keys.ts';
import { registerContainmentArtPools } from './ui/containment/index.ts';
import { backfillContainmentArt } from './core/containment/index.ts';
import { bindBoardScrollControls } from './ui/board-scroll-controls.ts';
import { renderBoardList } from './ui/board-list.ts';
import { bindReplayFileInput } from './ui/replay-file-input.ts';
import { boardAngleControlsHtml, createBoardRotation } from './ui/board-rotation.ts';
import { createBoardViewport } from './ui/board-viewport.ts';
import { toast } from './ui/toast.ts';
import { clearSeenCards, highlightTiles, markCardSeen, nextUnseenCard, type StoryCard } from './ui/story-card.ts';
import { earnedChallengeIds } from './core/level-challenges.ts';
import { musouRecruitsLeft } from './core/musou/rules.ts';
import { clearedSet, earnedStarsOf, markCleared, readProgress, starGradeOf, writeProgress } from './storage/chapter-progress.ts';
import { openProgressTransfer } from './ui/progress-transfer.ts';
import { nodeOfLevel, type Chapter, type ChapterNode, clearedLevelIds } from './core/chapter.ts';
import { CHAPTERS } from './levels/chapters.ts';
import { fatalBanner } from './ui/fatal-banner.ts';
import {
  actionFeedback, actionMovePath, cityAttackAt, collectHpDrops, combatForecastHtml, combatResultCues,
  forecastCombat, hasActionFeedback, isCombatAction, isCombatTouchPointer, shouldConfirmCombat, unitImpacts,
} from './ui/combat-feedback.ts';
import type { CombatAction, CombatCue } from './ui/combat-feedback.ts';
import { scopeBoardUi } from './ui/board-scope.ts';
import type { ActionTrace } from './core/rules.ts';
import { combatMotion, type CombatMotion } from './ui/combat-motion.ts';
import { volleyMotion, type VolleyMotion } from './ui/combat-volley.ts';
import type { BoardUi, BoardHit } from './ui/board.ts';
import { fieldTwo } from '../scripts/lib/field-two.ts';
import { boardIdOf, boardKindOf, boardName, boardOf, EARTH, hasBoard, idxOn } from './core/board.ts';
import { WARP_BUBBLE, ensureWarpBubble } from './core/containment/warp-bubble/index.ts';
import { declaredPlanets, ensureBoardBuilt, ensureStarmap, makePlanetBoard } from './core/space/planets.ts';
import { tileAtOn } from './core/query.ts';
import { peekStarmap } from './core/space/starmap.ts';
import { renameStation } from './core/space/station.ts';
import { starLayout } from './ui/star-layout.ts';
import { renderStarMap, type StarSelection } from './ui/star-map.ts';
import { nodeName } from './core/space/starmap.ts';
import type { StarPanelInfo } from './ui/panel.ts';
import {
  aiDraftBan,
  aiDraftPick,
  draftMsOf,
  draftInProgress,
  draftSecondsLeft,
  draftView,
} from './core/draft.ts';
import { draftScreenHtml, paintDraftTimer } from './ui/draft-panel.ts';
import { createRoomChat } from './ui/room-chat.ts';
import { battleStatusShell, invalidatePanel, renderPanel, setWatchCount, TERRAIN_NAMES, topbarShell, updateBattleStatus, updateTopbar } from './ui/panel.ts';
import { openModeGuide, removeModeCoach, syncModeCoach } from './ui/mode-guide.ts';
import { levelGoalDisplay, levelObjectivePoints } from './ui/level-goal-line.ts';
import { objectiveZones } from './ui/level-zones.ts';
import { gridLabel } from './core/grid-label.ts';
import { previousCampaignEvent } from './core/campaign-briefing.ts';
import { campaignTime } from './core/campaign-time.ts';
import { createRecoveryGuide } from './ui/campaign-choices.ts';
import { campaignRuleDetail, campaignRuleName } from './core/campaign-economy.ts';
import type { PanelInput } from './ui/panel.ts';
import type { LoggedAction } from './core/report.ts';
import { battleIntel, battleMoments, type BattleMoment } from './core/battle-moments.ts';
import { loadRecordPref } from './storage/record-detail.ts';
import {
  noteExpeditionEvent,
  noteMatchSettled,
  noteMatchStart,
  notePlayerAction,
  syncCollectionFromProgress,
  type AchievementDef,
} from './storage/collection.ts';
import { openCollectionModal, showAchievementBanners } from './ui/collection-modal.ts';
import {
  newTimeline,
  noteAction,
  noteDeaths,
  sampleTurn,
  sealTimeline,
  type MatchTimeline,
} from './core/timeline.ts';
import { godBarHtml, godItemsHtml, godShelfHtml, godWorldHtml } from './ui/god-panel.ts';
import { openAbilityEdit } from './ui/ability-edit.ts';
import { searchUnitTiles, searchItemTiles, searchAbilityTiles } from './ui/god-search.ts';
import { searchVisibleTiles } from './core/search.ts';
import type { GodBrush } from './ui/god-panel.ts';import { openMapUpload } from './ui/map-upload.ts';
import { openExpansionEdit } from './ui/expansion-edit.ts';
import { chimeLabel, loadChimeVolume, playChime } from './ui/sound.ts';
import { installUiClickSfx, playActionSfx, playSfx } from './ui/sfx.ts';
import { classifyJuiceSeverity, triggerCombatJuice } from './ui/combat-juice.ts';
import { createTacticalMinimap } from './ui/minimap.ts';
import { briefingForLevel, briefingVictoryLine, createCampaignBriefingOverlay, portraitSvgOf } from './ui/campaign-briefing.ts';
import type { BattleCardCampaignMeta } from './ui/battle-card.ts';
import { battleResultTrack, hasVisibleShadow, resetMatchBgm, syncBgmForState, syncBgmScene, syncBgmTitle } from './ui/bgm.ts';
import { openTitle, type TitleOptions } from './ui/title-screen.ts';
import { buildReplayFromText } from './core/replay-file.ts';
import type { ReplaySession } from './core/replay-file.ts';
import { bindReplayShortcuts, replayBarHtml, replayUiOf, syncReplayBar } from './ui/replay-bar.ts';
import { createReplayPlayback } from './ui/replay-playback.ts';
import { createV4HudRenderer, renderAiHud } from './ui/ai-hud.ts';
import { BUILD_VERSION } from './core/build-info.ts';
import { openOnlinePanel } from './ui/online-panel.ts';
import { openEncyclopedia } from './ui/encyclopedia.ts';
import { hideContextTip, maybeShowContextTip } from './ui/context-tips.ts';
import {
  formatShortcut,
  getKeybinding,
  isRecordingKeybinding,
  matchesShortcut,
  subscribeKeybindings,
} from './ui/keybindings.ts';
import { manualToolsAvailable } from './ui/manual-dev.ts';
import { autoReport } from './ui/diagnostics.ts';
import { openFeedbackPanel } from './ui/feedback.ts';
import {
  autoRoomTurn,
  connectRoom,
  loadSeat,
  normalizeCode,
  originMismatch,
  saveSeat,
  undoRoomAction,
  rememberRoomView,
  RoomRequestGate,
  type RoomInfo,
  type RoomSeat,
  type RoomSnapshot,
} from './net/room.ts';
import { createRoomPolling } from './net/room-polling.ts';
import { createRoomSession } from './net/room-session.ts';
import { inviteLink as inviteLinkOf } from './net/invite.ts';
import {
  activeSlot,
  backupMatch,
  clearMatch,
  clearMatchCamera,
  exportMatch,
  flushMatchSave,
  importMatch,
  loadMatch,
  loadMatchCamera,
  queueMatchSave,
  saveMatch,
  saveMatchCamera,
  saveToSlot,
  setSaveSlot,
  setSlotRoom,
  suspendSaves,
} from './storage/save.ts';
import {
  SLOT_AUTO,
  clearSlot,
  currentSlot as storageCurrentSlot,
  exportTextOfSlot,
  listSlots,
  decodeSlotText,
  migrateLegacySlots,
  readSlot,
  resumableLocalSlot,
  rememberSlotRoom,
  setCurrentSlot as rememberCurrentSlot,
  setSlotName,
  slotInfo,
  writeSlotText,
  type SlotRecord,
  type SlotRoomInfo,
} from './storage/save-slots.ts';
import { clearLesson, loadLesson, saveLesson, type LessonCheckpoint } from './storage/lesson-checkpoint.ts';
import { markTutorialSeen, tutorialSeen } from './storage/tutorial-seen.ts';
import { skillDeclOf } from './core/skill-decl.ts';
import { skillTargetPicked } from './ui/skill-aim.ts';
import { applyUiTheme, currentUiMotionPreference, installUiConsole, uiMotionAllowed, UI_MOTION_EVENT } from './ui/theme.ts';
import { applyUiLayout, currentUiLayout, UI_LAYOUT_EVENT } from './ui/layout.ts';
import { uiIcon } from './ui/icons.ts';
import { openSettingsDialog } from './ui/settings.ts';
import { openSaveSlotsPanel, type SlotView } from './ui/save-slots.ts';
import { loadTerrainRelief, saveTerrainRelief } from './ui/terrain-relief.ts';
import { copyText, showManualCopy } from './ui/clipboard.ts';
import { MODULES, deviceTargetOf } from './core/armor.ts';


/*
 * 主题要在**任何渲染之前**落地。
 *
 * `applyUiTheme` 把主题和生效的动效偏好写到根节点。
 * 但必须抢在第一帧之前——放在模块末尾（我第一版就放那儿了）会先按 legacy 画一帧
 * 再跳成 modern，那一闪比不换主题还难受。所以放在 import 之后、所有初始化之前。
 *
 * 切换入口（暂不进设置页）：
 *   · 地址栏 `?ui=modern`（对比用，优先级最高）；
 *   · 控制台 `__ui('modern')` / `__ui('legacy')`（会记住偏好）。
 */
applyUiTheme();
let terrainRelief = loadTerrainRelief(window);
applyUiLayout();
window.addEventListener(UI_LAYOUT_EVENT, () => {
  clearCombatPreview();
  clearActionFeedback();
  boardOperation.combatInspectMode = false;
  boardViewport.markBoardDirty();
  render();
});
installUiConsole();
installUiClickSfx(document);
const boardOperation = createBoardOperation();

/**
 * 邀请链接：在当前地址上加 `?room=CODE`。
 *
 * 必须在**当前地址**上加，不能拼一个干净的 origin+path：分享出来的站点靠
 * `?sharecode=…` 才放行，把它丢了对方点开就是 403。
 */
const inviteLink = (code: string): string => inviteLinkOf(code, location.href);

/** 取元素，取不到直接抛——界面结构缺失属于硬错误，不该静默继续 */
function pick<T extends Element>(parent: ParentNode, sel: string): T {
  const el = parent.querySelector<T>(sel);
  if (!el) throw new Error(`界面结构缺少 ${sel}`);
  return el;
}

const appEl = pick<HTMLElement>(document, '#app');
const pageControllers = new AbortController();
const pageSignal = pageControllers.signal;

/*
 * ── 为什么「结束回合」按钮挂在 `#app` 下、不在侧栏里（2026-12-05 第二次修）──
 *
 * 用户报"右下角看不见，但鼠标点那个位置能结束回合"，并且说**只有他一个人的电脑有**。
 * 那句"只有我"是决定性的——他用 Safari。
 *
 * Safari 有个 Chrome 没有的规矩：**`backdrop-filter` 会给元素建立包含块**，
 * 里面的 `position: fixed` 不再相对视口定位，而是相对那层毛玻璃容器。
 * 侧栏只占屏幕上方一截，按钮就被推到屏幕外去了：外观上"不见了"，
 * 可点击判定还留在原来那个坐标——所以他点得到。
 *
 * 原来 `.side-drawer::before` 承载磨砂、本体不挂，注释里写着"这样就不影响 fixed 了"。
 * **那个假设在 Safari 上不成立**：`::before` 带磨砂，整层照样是包含块。
 * Chrome 没这条规矩，所以别人的电脑都正常；`renderPanel` 反复重建节点
 * 只是让它更容易触发，于是表现成"有时候看得见、有时候看不见"。
 *
 * 搬到这里之后，祖先链上一个磨砂都没有，Safari 也按视口定位。
 */
appEl.innerHTML = `
  <div class="app">
    <header class="battle-header">
      <div class="topbar" id="topbar"></div>
      <div class="battle-status" id="battle-status" hidden></div>
      <button type="button" class="challenge-track" data-ref="challenges" popovertarget="level-goal-info" hidden></button>
    </header>
    <div class="commander-bar" id="commander" hidden></div>
    <div class="replay-bar" id="replay" hidden></div>
    <div class="main">
      <div class="board-wrap" id="board-wrap">
        <div class="force-flag" id="force-flag" hidden></div>
        <section class="combat-preview" id="combat-preview" hidden aria-label="攻击结果预览" aria-live="polite"></section>
        <div class="action-feedback" id="action-feedback" hidden role="status" aria-atomic="true"></div>
        <div class="angle-hud" id="angle-hud" hidden aria-hidden="true"></div>
        <div class="board-scroll" id="board-scroll">
          <div class="board-stage">
            <div class="board" id="board" tabindex="0" role="region" aria-label="棋盘，G 定位，方向键选格，回车确认，P 前往操作区" aria-keyshortcuts="G P"></div>
          </div>
        </div>
        <div class="zoom-bar" id="zoom-bar">
          <button class="zoom-btn idle-unit-btn" data-act="next-idle" data-ref="next-idle" title="定位下一个待命单位（快捷键 Tab）" hidden><span class="idle-unit-dot" aria-hidden="true"></span><span data-label>待命 0</span></button>
          ${boardAngleControlsHtml()}
          <button class="zoom-btn" data-act="zoom-fit" data-ref="zoom-fit" title="让整张图回到屏幕里">${uiIcon('fit')}<span data-label>适应</span></button>
          <button class="zoom-btn zoom-btn-icon" data-act="zoom-out" title="缩小" aria-label="缩小">${uiIcon('minus')}</button>
          <button class="zoom-btn zoom-btn-icon" data-act="zoom-in" title="放大" aria-label="放大">${uiIcon('plus')}</button>
        </div>
        <div class="star-map" id="star-map" hidden></div>
        <div class="board-list" id="board-list"></div>
      </div>
      <aside class="side-drawer" id="side-drawer" data-expanded="false" data-context="idle">
        <div class="desktop-panel-bar">
          <span class="desktop-panel-title" data-ref="desktop-title">战场概览</span>
          <button type="button" class="panel-close-btn" data-act="clear-selection" title="收起右侧面板" aria-label="收起右侧面板">${uiIcon('close')}</button>
        </div>
        <div class="mobile-drawer-head">
          <button type="button" class="drawer-toggle" data-act="drawer-toggle" aria-expanded="false" aria-controls="side">
            <span class="drawer-copy"><b data-ref="drawer-title">战场概览</b><small data-ref="drawer-caption"></small></span>
            <span class="drawer-state" data-ref="drawer-state">展开详情</span>
          </button>
        </div>
        <div class="side" id="side"></div>
      </aside>
      <div id="footer-main"></div>
    </div>
    <div class="draft-mask" id="draft" hidden></div>
  </div>
`;

const boardEl = pick<HTMLElement>(appEl, '#board');
const boardKeys = bindBoardKeys(boardEl, pageSignal, {
  enabled: () => !replay && !handoffOpen && !starOpen && !godMode() &&
    !document.querySelector('.modal-mask, .title-screen, .bc-mask, .draft-mask:not([hidden]), .handoff-mask, .slots-mask'),
  enter: () => {
    if (drawerEl.dataset.expanded === 'true' && drawerEl.querySelector('.drawer-toggle')?.getClientRects().length) {
      sideDrawer.toggleDrawer();
    }
  },
  activate: (event, cell) => onBoardClick(event, cell),
  focus: (x, y) => boardViewport.focusTile(x, y, { onlyIfOutside: true }),
});
window.addEventListener(UI_MOTION_EVENT, () => refreshAngledBoardMotion(boardEl));

/*
 * 截图工具的坐标出口（2026-12-04）。
 *
 * ── 为什么要开这个口子 ──────────────────────────────────────────────
 *
 * `scripts/ui-shot.ts` 需要"点某一格"，但斜俯视下棋盘上**没有格子 DOM**
 * （全画在一块 canvas 上），按矩形比例算出来的屏幕点会落在旁边的格子上。
 * 以前脚本里那个 `canvas[data-projection="flat"]` 选择器更是写错了——
 * 那个属性全项目都不存在，函数从来没工作过。
 *
 * 与其让截图脚本去复现一遍投影数学（相机一动就歪），不如让游戏自己
 * 回答"这一格在屏幕上的哪儿"。这里只挂两个纯查询函数，**不改任何状态**。
 *
 * 只挂 `?debug=point` 时才生效，玩家正常玩碰不到。
 */
if (new URLSearchParams(location.search).get('debug') === 'point') {
  (window as unknown as Record<string, unknown>).__boardPoint = {
    /**
     * 当前局面里修士的等级快照（只读）。
     *
     * 为什么要有：`?debug=rank` 那条验收脚本要确认"点了境界按钮之后
     * state 里的等级真的变了"，而 state 是模块内变量，页面读不到。
     * 这里只吐一个数字，**不改任何状态**。
     */
    ranks: (): Array<{ id: string; type: string; rank: number; hp: number; x: number; y: number }> =>
      state.units
        .filter((u) => isCultivatorDef(state.unitTypes[u.type]))
        .map((u) => ({ id: u.id, type: u.type, rank: getRank(u), hp: u.hp, x: u.x, y: u.y })),
    /**
     * 当前选中单位的**可达格数量**（蓝格）和攻击目标数（红格）。只读。
     *
     * 为什么要它：2026-12-12 用户补报"红格刷新了、蓝格没刷新"——
     * 这两条是不同的计算链（`reach` 只在 refreshSelection 里算），
     * 得能分别数出来才查得动。
     */
    reachInfo: (): { reach: number; targets: number } => ({
      reach: reach.length,
      targets: targets.length,
    }),
    /**
     * **调试用：把场上所有修士设到指定等级**，不经过界面。
     *
     * 为什么需要：验收境界美术时要反复切换等级看效果，而"点选中 → 点按钮"
     * 这条路在脚本里很脆（笔刷状态、格子位置、DOM 重建都会让它失效，
     * 2026-12-12 在 anim-check 里踩过）。这里给一条直达的通道。
     *
     * 只挂 `?debug=point`，玩家碰不到。
     */
    setRanks: (rank: number): number => {
      const list = state.units.filter((u) => isCultivatorDef(state.unitTypes[u.type]));
      for (const u of list) setCultivationRank(u, state, rank);
      cachedView = null;
      refreshSelection();
      boardViewport.markBoardDirty();
      render();
      return list.length;
    },
    /** 格子 → 屏幕坐标（像素）。斜俯视走 marker，平铺按 .tiles 比例算。 */
    of: (x: number, y: number): { clientX: number; clientY: number } | null => {
      const box = boardEl.getBoundingClientRect();
      if (box.width <= 0 || box.height <= 0) return null;
      const m = angledBoardMarker(boardEl, x, y);
      if (!m) return null;
      return { clientX: box.left + m[0] * box.width, clientY: box.top + m[1] * box.height };
    },
    /** 屏幕坐标 → 落在哪一格。直接问游戏自己。 */
    at: (clientX: number, clientY: number): { x: number; y: number } | null =>
      cellAtPoint(boardEl, clientX, clientY),
  };
}

const boardLayoutEl = pick<HTMLElement>(appEl, '.main');
const combatPreviewEl = pick<HTMLElement>(appEl, '#combat-preview');
const actionFeedbackEl = pick<HTMLElement>(appEl, '#action-feedback');
const angleHudEl = pick<HTMLElement>(appEl, '#angle-hud');
const draftEl = pick<HTMLElement>(appEl, '#draft');
const boardWrapEl = pick<HTMLElement>(appEl, '#board-wrap');
/**
 * 真正滚动的容器。
 *
 * 为什么缩放条不能直接挂在 board-wrap 上：board-wrap 一旦自己滚动，
 * 它里面的绝对定位子元素会跟着内容一起走——表现就是"放大之后拖动地图，
 * 按钮跟着跑掉了"。所以滚动挪到内层，缩放条留在外层，
 * 它只认"可视区域"这一个坐标系，永远钉在右下角。
 */
const boardScrollEl = pick<HTMLElement>(appEl, '#board-scroll');
/** 左上角的地图列表：收起时只显示当前图，点开列出所有图 */
const boardListEl = pick<HTMLElement>(appEl, '#board-list');
/** 星图覆盖层：盖在棋盘上，按 Esc / 关闭退出 */
const starMapEl = pick<HTMLElement>(appEl, '#star-map');
/**
 * 强制模式的横幅。
 *
 * 这个模式会**接管整个棋盘的点击**（每一格只有"走过去 / 开火"一种解释），
 * 所以它必须一直看得见。按钮在侧栏里，玩家滚到战报那一段就把它忘了，
 * 之后在棋盘上点什么都没反应——第一反应只会是"卡住了"。
 */
const forceFlagEl = pick<HTMLElement>(appEl, '#force-flag');
const sideEl = pick<HTMLElement>(appEl, '#side');

/*
 * 上帝模式「物品增删」按来源分组的开合状态。
 * `<details>` 的 toggle 不冒泡，只能用捕获阶段挂在 #side 上；面板每次重建按集合回填 open。
 */
sideEl.addEventListener('toggle', (e) => {
  const el = e.target as HTMLElement | null;
  if (!el || el.tagName !== 'DETAILS') return;
  const key = el.dataset.itemGroup;
  if (key === undefined) return;
  if ((el as HTMLDetailsElement).open) godItemGroupsClosed.delete(key);
  else godItemGroupsClosed.add(key);
}, { capture: true });
/** 「结束回合」那一块的独立挂载点（在侧栏外面，见上面那段 Safari 的注释） */
const footerEl = pick<HTMLElement>(appEl, '#footer-main');
const drawerEl = pick<HTMLElement>(appEl, '#side-drawer');

const sideDrawer = createSideDrawer({
  sideEl,
  drawerEl,
  getDrawerState: () => ({
    state,
    starOpen,
    selectedKind: selection.kind,
    camp: (() => { if (selection.kind !== 'unit') return false; const sid: string = selection.id; const u = state.units.find((x) => x.id === sid); return !!u && isProducer(utype(state, u.type)); })(),
    replaying: replay !== null,
    limitedReplay: !!replaySeat,
    moveAvailable: reach.length > 0,
    attackAvailable: targets.length > 0 || siege.length > 0,
    // 上帝模式的侧栏标签页（G4）；非上帝模式 undefined
    godTab: state.config.godMode === true && replay === null ? godTab : undefined,
  }),
  selectedUnit,
  selectedCity,
  me,
  myTurn,
  roomStatus,
  watching,
  godMode,
  spectating,
  showBattleStatus,
  clearSelection,
  markBoardDirty: () => boardViewport.markBoardDirty(),
  render,
}, pageSignal);
const { keepSideScroll, updateDrawer } = sideDrawer;
const recoveryGuide = createRecoveryGuide();
const topbarEl = pick<HTMLElement>(appEl, '#topbar');
const unitOrders = createUnitOrders();
let orderMenu: HTMLDialogElement | undefined;
const battleStatusEl = pick<HTMLElement>(appEl, '#battle-status');
const commanderEl = pick<HTMLElement>(appEl, '#commander');
const replayEl = pick<HTMLElement>(appEl, '#replay');

// 顶栏骨架只插一次。之后每一步只改文字/class/hidden，绝不重建按钮节点——
// 否则 AI 连续行动时 click 会在 mousedown 与 mouseup 之间丢掉目标（按钮点不动）。
topbarEl.innerHTML = topbarShell();
battleStatusEl.innerHTML = battleStatusShell();

// 应急入口：地址栏带 ?fresh=1 就丢掉本机存档重开。
// 留着是因为"存档坏了进不去"这件事，除了让人清缓存之外总得有个说法，
// 而这个入口不需要打开开发者工具、也不需要知道 localStorage 在哪。
if (new URLSearchParams(location.search).get('fresh') === '1') {
  try {
    clearMatch();
  } catch {
    // 隐私模式写不了，忽略
  }
}

/**
 * 本机有没有**真的打过**的一局。
 *
 * 开机时先看有没有存档，之后开局、导入或接手联机局时置 true。
 * 启动用的占位局不落盘，避免刷新后首页把它当作上一局。
 */
/*
 * `?fresh=1`：作者验证新版关卡时的一键清档。
 *
 * 默认**不清**。发布给玩家之后，"静默丢掉存档"是破坏性行为——「继续上一局」会消失，
 * 配置也会跟着回到默认（新开局的默认配置寄生在这一局的 `state.config` 上）。
 * 但作者每改一次关卡就进开发者工具清 localStorage 也很烦，所以留一个显式开关：
 * 地址栏带上 `?fresh=1` 才清，玩家永远碰不到。
 */
if (new URLSearchParams(location.search).has('fresh')) {
  clearMatch();
  console.info('[存档] 已按 ?fresh=1 清掉本机存档');
}

/*
 * **开机不再把上次那局当成"当前局"**（2026-11-19 用户报"一进联机就是那张图"）。
 *
 * 原来这里是 `loadMatch() ?? createMatch(...)`：开机就把存档读进 `state`。
 * 于是"创建房间"上传的是上次那局（比如某个关卡），玩家看到的是一张
 * 他从没打算打的图，而且换房间码也没用——传上去的都是同一张。
 *
 * 现在：内存里先放一局**全新的默认对局**当占位，存档只在你点
 * 「继续上一局」时才装进来。在点之前**挂起自动存档**，
 * 否则这局占位会立刻覆盖掉真正的存档（那才是灾难）。
 */
/*
 * 存档槽：第一次启动先把旧单槽（warchess:match:v1）和旧房间草稿
 * 搬进 1 号槽，再把「当前槽」对齐到上一次用的那个（清单里记着）。
 */
try {
  migrateLegacySlots(localStorage);
} catch {
  // 存储不可用：照样按 0 号槽当纯内存对局跑
}
// 当前槽 + 它挂着的房间（刷新/重开页面之后，房间和槽一起恢复）
{
  const cur = storageCurrentSlot(localStorage);
  setSaveSlot(cur, slotInfo(localStorage, cur).room);
}
const bootSave = loadMatch();
let hasRealSave = bootSave !== null;
/** 当前对局所在的槽（0 自动 / 1~6 手动）；自动存档就写进这里 */
let saveSlotNo = activeSlot();
/*
 * `?loadSave=1`：**开机就装存档**。
 *
 * 正常打开页面是"不自动读档"（2026-11-19 的约定：别把上次那局当成当前局）。
 * 但无头冒烟（`scripts/smoke-dom.ts`）是把一局棋塞进 localStorage 再启动页面，
 * 它依赖开机读档——少了这个开关，那 20 多条点击用例全都点在一个空棋盘上。
 * 只在显式带参数时生效，线上行为不变。
 */
const forceLoadSave = new URLSearchParams(location.search).get('loadSave') === '1';

/**
 * **调试模式：每格画出"势头"**（2026-12-11，战力评价那条线的验证工具）。
 *
 * 开关：地址栏带 `?momentum=1`。**默认关闭**——它不是游戏规则，
 * 是给"这套算法符不符合人的直觉"这件事看的。
 *
 * 它读的是 `scripts/lib/field-momentum.ts`（不在 `src/` 里，跟引擎无关的算法），
 * 只往 `BoardUi.momentum` 塞一张表，渲染层照着染色 + 写百分数。
 */
const SHOW_MOMENTUM = new URLSearchParams(location.search).get('momentum') === '1';

/*
 * `?exam=<题号>`：**按题号直达一个出题局面**（2026-11-23）。
 *
 * 考卷是一个 `dev: true` 的关卡——那种关卡不进选关菜单（见 core/level.ts 的三处过滤），
 * 所以测试员没法在菜单里找到它，只能靠这个参数一步到位。
 *
 * 和「导入对局」是同一类操作：换掉当前局、照常落盘。所以不挂起自动存档
 * （挂起了测试员一刷新就丢进度，比"覆盖存档"更烦人）。
 *
 * **强制打开 `recordDetail`**：答案要能被录下来，判分器才有 `--answers` 可吃。
 * 这一条不能指望测试员自己去设置里勾——他不会知道有这回事。
 */
const examParam = new URLSearchParams(location.search).get('exam');
/*
 * **先把用户关卡读进内存再查**（2026-11-23 踩过）。
 *
 * 玩家自己做的关卡存在 localStorage，`level.ts` 用"注册回调"的方式取它，
 * 而那个回调要 `loadUserLevels()` 先跑过才有内容。没加载就查 `user:xxx`
 * 一律返回 null——表现是"?exam=user:xxx 停在首页，而且日志说找不到题号"。
 */
if (examParam) loadUserLevels();

/**
 * 要不要显示「导出动作」这颗按钮。
 *
 * 两种情况：① 这是 `?exam=` 局（考卷，测试员要交答案）；
 * ② 地址栏带 `?debug`（从「编辑器」里试玩时用得上——那条路不经过 `?exam=`）。
 * 玩家正常打开游戏两个条件都不成立，所以永远看不到它。
 */
/**
 * `?ai=v4`：这一局的 AI 用 v4。
 *
 * 做成 URL 参数而不是设置项：它只是调试通道，玩家不该在菜单里看到
 * "用哪个内核"这种问题（v3 转正那次就是为了删掉同类开关）。
 */
function v4Forced(): boolean {
  return new URLSearchParams(location.search).get('ai') === 'v4';
}

function examActionsWanted(): boolean {
  /*
   * 2026-12-29 用户定：**观测永久开**，不再看 URL 参数。
   *
   * 起因：C-2 的 AI「没开 ?debug=1 就每走一步要人点一下格子，开了就正常；
   * 加 ?aitrace=1 或随便点一格也是同样效果」。这种「只要观测就没事」的毛病
   * 不靠复现来找——**一直开着观测，让问题不再出现，同时也让后来人能看到日志**。
   * 所以这里不再判 `?debug`：任何对局都按「观测中」处理，动作记录一直在记、
   * 导出动作永远可用。只是「显示」仍由 `?debug=1` 控制（见 renderDebugHud），
   * 观测本身不占屏幕。
   */
  return true;
}
/*
 * 题号有两种写法：内置关 `lone-city`（补成 `level:lone-city`）、
 * 玩家关卡 `user:xxxx`（**已经带冒号，一个字都不许再补**）。
 * 第一版只判断了 `startsWith('level:')`，于是 `user:xxx` 被拼成 `level:user:xxx`，
 * 查不到、退回普通开局、还停在首页——2026-11-23 用户报的就是这个。
 */
const examLevel = examParam
  ? levelById(examParam.includes(':') ? examParam : `level:${examParam}`)
  : null;
let musouEvolvedInMatch = false;
let state: GameState = examLevel
  ? createMatch(
      {
        ...DEFAULT_CONFIG,
        level: examLevel,
        recordDetail: true,
        /*
         * **考卷的对手固定用 v1（战术档）**，不跟"高级 = v3"走（2026-11-23）。
         *
         * 两个理由：
         *   ① 可复现——判分器复现的是同一份 `core/ai.ts`，档位一变，同一份答案就打出不同的局面；
         *   ② 难度基准——题库的判据线是按 v1 对手量的，换成 v3 会全线偏移。
         * v4 自己要跟谁比是另一件事，不该塞进考卷里。
         */
        aiLevel: 'tactic',
      },
      /*
       * **固定种子**：AI 的并列取舍是抽签的，随机种子会让"同一份答案"在判分时
       * 打出不同的局面（而且同一道题今天红明天绿）。
       * 判分器复现也用这颗种子（`level-to-exam` 的 `--seed` 默认 1）。
       */
      1,
      loadCustomUnits(),
    )
  : (bootSave ?? createMatch(DEFAULT_CONFIG, randomSeed(), loadCustomUnits()));
if (examLevel) {
  /*
   * 考卷 = **人和电脑打**：除了"我"那一席，其余一律交给电脑。
   *
   * 为什么不信任关卡里写的 `seats.ai`：玩家从「编辑器」存的关卡可能把这条弄丢
   * （2026-11-23 用户实机报"两方都是人类在操作"）。丢了的后果不是报错，是
   * 两个席位都归人——看起来像"对手不动"，其实是在等人去操作它。
   * 考卷的对手本来就应该由 AI 扮演，所以这条在这里兜底。
   *
   * 人坐哪一席：取关卡声明的先手（没写就是 A）。题卡上的"我方"就是它。
   */
  const meSeat: PlayerId = examLevel.setup?.firstSide === 'B' ? 'B' : 'A';
  const foes = seatsOf(state).filter((p) => p !== meSeat);
  state.config.aiSeats = foes;
  state.config.aiOpponent = foes.includes('B');
  state.aiControl = undefined;
  console.info(`[考卷] 已按 ?exam=${examParam} 开局：${examLevel.id}，人坐 ${meSeat}，对手 ${foes.join('/') || '无'}`);
} else if (examParam) {
  console.warn(`[考卷] 找不到题号「${examParam}」，按普通开局走了`);
}
if (!examLevel && hasRealSave && !forceLoadSave) {
  // 占位局：别让它覆盖真正的存档
  state = createMatch(DEFAULT_CONFIG, randomSeed(), loadCustomUnits());
  suspendSaves(true);
}

/*
 * 棋盘视图的开关：悬停看一眼，点一下钉住。
 *
 * **只活在这一层**，绝不进 `GameState`——进去了就会跟着存档、回放、联机快照
 * 一起走，然后出现"读档之后灵气视图还开着"这种既不必要也解释不清的状态。
 *
 * `hover` 优先于 `pinned`：鼠标停在别的 chip 上时先看那个，移开再回到钉住的。
 */
let boardViewHover: string | null = null;
let boardViewPinned: string | null = null;

/** 现在该画哪个视图（都没有就是 null） */
function activeBoardViewId(): string | null {
  return boardViewHover ?? boardViewPinned;
}

/** 这一局所有扩展声明的棋盘视图。每帧都会调，别在里面做重活 */
function boardViewsOf(): BoardView[] {
  const out: BoardView[] = [];
  for (const e of activeExpansions(state)) {
    if (!e.hooks.boardViews) continue;
    out.push(...e.hooks.boardViews({ state }));
  }
  return out;
}

/**
 * 顶栏上的视图 chip。
 *
 * 和顶栏骨架那条注释同一个理由：**绝不在每帧重建按钮节点**——
 * mousedown 和 mouseup 落在不同节点上，click 就直接丢了（AI 托管时最明显）。
 * 所以只在"数量变了"的时候重建一次，之后只改 class。
 */
function syncBoardViewChips(views: BoardView[]): void {
  const box = topbarEl.querySelector<HTMLElement>('[data-ref="board-views"]');
  if (!box) return;

  if (box.dataset.count !== String(views.length)) {
    box.dataset.count = String(views.length);
    const esc = (t: string) =>
      t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
    box.innerHTML = views
      .map(
        (v) =>
          `<button class="view-chip" data-act="board-view" data-id="${esc(v.id)}" ` +
          `title="${esc(v.hint)}">${esc(v.label)}</button>`,
      )
      .join('');
  }

  const active = activeBoardViewId();
  for (const el of box.querySelectorAll<HTMLElement>('.view-chip')) {
    const id = el.dataset.id ?? '';
    el.classList.toggle('on', id === active);
    el.classList.toggle('pinned', id === boardViewPinned);
  }
}

/**
 * 顶栏的常驻徽章（季节这类"整局的一个状态"）。
 *
 * 和 `syncBoardViewChips` 同一套做法：只在内容签名变了时才写 DOM。
 * 以前季节是 `TopbarState.season` 一个具名字段 + 一个 `data-ref="season"`，
 * 那是核心为「季节与气候」这个词专门开的口子——现在它只是"某个扩展的一枚徽章"。
 */
function syncTopbarBadges(): void {
  const box = topbarEl.querySelector<HTMLElement>('[data-ref="topbar-badges"]');
  if (!box) return;
  const badges: Array<{ id: string; text: string; hint: string; beta?: boolean }> = [];
  if (isBetaChannel()) {
    badges.push({ id: '__beta__', text: '测试服', hint: '内部测试服：存档与联机房间与正式服完全隔离', beta: true });
  }
  for (const e of activeExpansions(state)) {
    if (!e.hooks.topbarBadges) continue;
    badges.push(...e.hooks.topbarBadges({ state, viewer: me() ?? state.current }));
  }
  const sig = badges.map((b) => `${b.id}:${b.text}:${b.hint}`).join('|');
  if (box.dataset.sig === sig) return;
  box.dataset.sig = sig;
  const esc = (t: string) =>
    t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  box.innerHTML = badges
    .map((b) => `<span class="topbar-badge${b.beta ? ' is-beta' : ''}" title="${esc(b.hint)}">${esc(b.text)}</span>`)
    .join('');
}

/*
 * 浓雾下点黑格：**不拦，交给面板说"未探明"**。
 *
 * 2026-11-10 之前这里有一对 `blackedOutAt` / `refuseLook`：浓雾里点视野外的格子
 * 直接 toast 一句「看不清」就吞掉这次点击。同日另一条线（Liuks）把遮蔽做到了
 * 面板层——`PlayerView.terrainHidden` + 「未探明」/「记忆里的地形（可能有变）」，
 * 活数据（灵气浓度、脚下天气）只在看得见时才算。
 *
 * 两套叠在一起的结果是：面板那套在浓雾里永远走不到，玩家只能得到一句提示。
 * 所以按"留面板、不留硬拦"收口：点得开，但念不出东西——这比"点不动"信息量更大，
 * 也让普通雾与浓雾共用一条判断（`terrainHidden`）。
 *
 */
type Selection =
  | { kind: 'none' }
  | { kind: 'unit'; id: string }
  | { kind: 'city'; id: string }
  | { kind: 'tile'; x: number; y: number };

let selection: Selection = { kind: 'none' };

// ---------- 复盘 ----------

/**
 * 正在看的复盘（null = 没在看）。
 *
 * 复盘的做法是**把 `state` 换掉**，而不是另养一套渲染管线：棋盘、属性卡、地形提示
 * 全都读 `state`，换掉它之后这些一次都不用改。代价是必须在几个地方把闸门关上——
 * 见 `dispatch` / `onBoardClick` / `saveMatch` 的暂停。三处，不多不少。
 */
let replay: ReplaySession | null = null;
const replayPlayback = createReplayPlayback({
  getReplay: () => replay,
  setFrame: (frame) => { state = frame; },
  focusCity: id => {
    const c = state.cities.find(city => city.id === id);
    if (!c) return;
    const board = boardIdOf(c);
    if (starOpen || (board !== activeBoardId && hasBoard(state, board))) {
      starOpen = false;
      starSel = null;
      if (board !== activeBoardId && hasBoard(state, board)) switchBoard(board);
      render();
    }
    if (board === activeBoardId) boardViewport.focusTile(c.x + (c.size - 1) / 2, c.y + (c.size - 1) / 2, {
      ensureZoom: true, smooth: uiMotionAllowed(boardEl),
    });
  },
  render,
  exitReplay,
}, pageSignal);
let replayName = '';
let replaySeat: PlayerId | undefined;
/** 进复盘之前那一局。退出时必须原样还回去 */
let liveState: GameState | null = null;

/**
 * 撤回栈：每一步成功的操作之前，把旧 state 存进来。
 *
 * 只在本回合、只有自己一个人的局里有效——联机对局一提交就已经推到对面了，
 * 撤回等于改历史，两边会直接对不上。跨回合也不给撤（上一回合的账已经结了）。
 *
 * 存的是 state 的**引用**而不是克隆：applyAction 内部本来就 structuredClone 过，
 * 旧对象不会再被修改，留着引用是安全的，也省掉每步一次深拷贝。
 */
let undoStack: GameState[] = [];
/**
 * 和 `undoStack` 一一对应的"动作日志长度".
 *
 * 撤销只恢复局面、不回退日志的话，被撤掉的那一步还留在日志里，
 * 回放时同一个兵就会"一回合走两次"、被引擎拒——2026-11-24 用户 S-012 的回放
 * 就是这么坏的（导出的动作里有 `该单位本回合已经移动过`）。
 */
let undoLogMarks: number[] = [];
const UNDO_LIMIT = 30;

/** 回合提示音的音量，存在 localStorage 里 */
let chimeVolume = loadChimeVolume();
/** 上一次渲染时的行动方：用来判断"回合是不是换人了" */
let lastTurnPlayer: PlayerId | null = null;
/**
 * 这一局的"打完了"提示放过没有。
 *
 * 放在 render 里做，是因为分出胜负有**八条路**（攻城、认输、城被打光、
 * 联机对面提交、AI 走完、指挥官批次收尾……）。在这些地方各写一句 toast
 * 一定会漏掉其中几条，而且漏掉的那条恰好最需要提示。render 是唯一都经过的地方。
 */
let settledNotified = false;
/**
 * 这一局的战报卡**自动弹过没有**（2026-12-06）。
 *
 * 为什么要单独一个标志、不复用 `settledNotified`：那个管的是"通关记进度"，
 * 两者触发条件不同（这个还要求 `winner === me()`）。
 * 分开记，才不会因为改动了其中一个把另一个带坏。
 */
let autoCardShown = false;
let autoCardTimer = 0;

function cancelAutoCard(): void {
  if (autoCardTimer) window.clearTimeout(autoCardTimer);
  autoCardTimer = 0;
}
/**
 * 这一局有没有人动过（2026-12-05 步 7）。
 *
 * `false` 只代表"从建局到现在一个动作都没成功执行过"——那才是真正的新局。
 * 换局 / 读档 / 关掉重进都会重新算（见 `markMatchTouchedOnLoad`）。
 */
let matchTouched = false;
/**
 * 产兵搜索框里的字。
 *
 * 放在模块级而不是面板里，是因为面板每次都整块重绘：字存进 DOM 的话，
 * 敲一个字就被下一次 render 冲掉。这里存字、重绘时回填，光标落到末尾。
 */
let recruitQuery = '';
/**
 * 产兵列表按扩展包筛选：'' = 全部，'core' = 原版，其它是扩展 id。
 *
 * 和 recruitQuery 一样存在这里而不是 DOM 里：面板整块重绘，状态必须由
 * JS 侧持有。搜索是"找已知的名字"，这个开关是"先圈定范围再找"，两件事。
 */
let recruitPack = '';
/**
 * 产兵列表按时代筛选：0 = 全部，其它是时代等级。
 *
 * 和 recruitPack 同一套：空值＝不筛，两个维度是"与"。同样**不随换城清空**——
 * "我只想看青铜的兵"是这一局的口味，不是对某座城的一时好奇。
 */
let recruitEra = 0;
/**
 * 扩展按钮区（宗门大殿的研发清单、藏经阁的研读清单）的搜索词。
 *
 * 和产兵那一份**故意分开**：两块的用法不同（一个找兵买、一个找法术学），
 * 共用一个变量会出现"在城里搜了个『弓』，回头点开宗门发现法术全被滤没了"。
 */
let actionQuery = '';
/** 扩展按钮区按哪一档筛：'' = 全部。取值由扩展给（修真包＝最低境界） */
let actionFilter = '';

/**
 * 打击感的两个来源：**掉血的单位**与**刚出手的单位**。
 *
 * 掉血不能靠"渲染时和上一帧比"来推——渲染会因为顶栏、横幅、悔棋、
 * 联机拉取、AI 连走被跳过或重放，那个比对会把旧伤当新伤，
 * 表现为"打了一个兵，旁边几个老伤号一起演了一遍掉血"。
 *
 * 所以改成**动作前后对账**：`dispatch` / AI 每落地一个动作，就在
 * 把"这一下真少了血的单位"记进 `pendingDrops`，
 * 绘制时取走并清空。一次动作只可能标记它真正伤到的那几个。
 *
 * 出手那一侧算不出来（它自己没掉血），所以由 dispatch 记一笔，绘制时消费一次。
 */
const pendingDrops = new Map<string, number>();
let lastStrikerId: string | null = null;
let pendingCombat: { view: PlayerView; motion: CombatMotion } | undefined;
let pendingVolley: { view: PlayerView; motion: VolleyMotion } | undefined;
let pendingSkillFx: { view: PlayerView; board: string; unitId: string; skillId: string; x?: number; y?: number } | undefined;

const {
  reportPanel, handleReportOptIn, sendMatchReport, copyMatchReport, downloadMatchReport, openBattleCardFlow,
} = createMatchReportFlow({
  getState: () => state,
  getRecorder: () => recorder,
  getActionHistory: () => ({ actionLog, actionDropped }),
  getCardView: seat => playerView(state, seat, false, false, roomVisibility),
  localResult: seat => {
    if (room || replay || spectating() || state.config.godMode || state.config.examId ||
        state.lootOwner || state.config.extractZoneId || !state.winner) return;
    const start = recordingStart;
    const moments = start && !actionDropped && actionLog?.length ? momentsBySeat.get(seat) : undefined;
    return {
      moments,
      retry: () => {
        if (!room && !replay && state.winner) launchMatch((start ?? state).config, state.seed);
      },
      review: (step, report) => {
        if (start && moments?.some(e => e.step === step) &&
            !enterReplay(JSON.stringify({ ...report, initial: start }), '关键一手 · 你的视野', { step, seat }))
          openBattleCardFlow();
      },
    };
  },
  isReplaying: () => replay !== null,
  watching,
  me,
  render,
  chapterBack,
  chapterNext,
  campaignMeta,
});

/**
 * 这一局的逐回合摘要。
 *
 * 只在 config.recordDetail 打开时存在；**不放进 GameState**——它是观测量，
 * 不是棋局状态，塞进去会让存档、联机同步、规则测试都得为它让路。
 * 代价是刷新页面会丢（记不清了就记不清，报告里本来就有"帧数"可以看出来），
 * 换来的是核心规则一厘米都没变。
 */
let recorder: MatchTimeline | null = null;

/**
 * 动作序列：和 `recorder` 同生共死（同一份"要不要记详细数据"的选择）。
 *
 * 为什么单独存而不塞进 timeline：timeline 是**统计量**（每回合采样、逐兵种计数），
 * 动作序列是**过程**。两者的采样节奏、体积、消费者都不一样——
 * 混在一起会让"只想看曲线"的分析被几十 KB 的动作对象拖累。
 *
 * 上限 1500 步：一局通常 400~1000 步；超了就从尾部截断并计数（`actionsDropped`），
 * 让"这份日志不全"这件事在报告里自己说出来，而不是重放时对不上再让人去猜。
 */
let actionLog: LoggedAction[] | null = null;
let actionDropped = 0;
let actionBytes = 0;
/** 步数上限 */
const ACTION_LOG_CAP = 1500;
/**
 * 字节上限（估算，按紧凑 JSON 计）。
 *
 * 数据库那边有条硬约束 `pg_column_size(payload) < 256 KB`。实测一局 1176 步的
 * 报告缩进后有 232 KB 文本——虽然 jsonb 落盘会压缩、实际远低于上限，但这条线
 * **不能靠"应该压得下"来赌**：一局打满 1500 步就会贴边。
 *
 * 120 KB 是留了一半余量的位置：超过就停止追加并计数（`actionsDropped`），
 * 让"这份日志被截断了"写在报告里，而不是等重放到一半对不上再去猜。
 */
const ACTION_LOG_BYTES = 120_000;

/** 按当前对局的配置决定要不要记；换局 / 读档之后调一次 */
let recordingStart: GameState | undefined;
const momentsBySeat = new Map<PlayerId, BattleMoment[]>();
function resetRecorder(fromStart = false): void {
  const wantDetail = state.config.recordDetail === true && state.config.godMode !== true;
  recorder = wantDetail ? newTimeline(state.turn) : null;
  actionLog = wantDetail ? [] : null;
  recordingStart = wantDetail && fromStart ? state : undefined;
  momentsBySeat.clear();
  actionDropped = 0;
  actionBytes = 0;
  if (recorder) {
    // 先把"开局有哪些单位"记下来，后面才能靠差分认出谁死了
    noteDeaths(recorder, state);
    // 再落一帧基线。没有它的话，"第 1 回合就结束"的局会交上一份 0 帧摘要
    // （2026-10-28 实测：一局认输，上传上来的 timeline 里 samples 是空的）。
    sampleTurn(state, recorder, true);
  }
}

/** 记一步（AI 和玩家都走这里） */
function noteStep(actor: PlayerId, action: Action, before: GameState): void {
  if (actionLog) {
    if (actionLog.length < ACTION_LOG_CAP && actionBytes < ACTION_LOG_BYTES) {
      // 带上行动方（2026-11-11）：END_TURN 归谁光看动作推不准，
      // 而"人这一步怎么想的"恰恰要靠它把人类的决策单独拎出来
      const step = { ...action, by: actor } as LoggedAction;
      actionLog.push(step);
      if (recordingStart && !room && !replay && !state.lootOwner && !state.config.extractZoneId) {
        for (const seat of seatsOf(before)) {
          if (isAiSide(before, seat)) continue;
          const events = battleMoments(before, state, action, seat, actionLog.length);
          if (events.length) {
            const list = momentsBySeat.get(seat) ?? [];
            list.push(...events);
            momentsBySeat.set(seat, list);
          }
        }
      }
      // 粗算就够：这里的用途只是"别撞上限"，不需要精确
      actionBytes += JSON.stringify(step).length + 1;
    } else {
      actionDropped += 1;
    }
  }
  if (!recorder) return;
  noteAction(recorder, actor, action);
  // 死亡是在这一步里发生的，所以每次动作后都要比一次单位集合
  noteDeaths(recorder, state, action);
}

/** 回合结束：采一帧。两处会结束回合——玩家点、AI 循环末尾 */
function noteTurnEnd(): void {
  if (!recorder) return;
  sampleTurn(state, recorder);
}

/**
 * 分出胜负的那一刻补最后一帧。
 *
 * 认输、或者最后一个兵被打死，都不会走"结束回合"，所以只挂在 END_TURN 上是采不到的。
 * 这一帧很重要：它记的是胜负定格时的双方身价与兵力，正是"崩在哪一步"的终点。
 */
function noteFinalFrame(): void {
  if (!recorder || !state.winner) return;
  const last = recorder.samples[recorder.samples.length - 1];
  if (last && last.t === state.turn) return; // 这一回合已经采过了
  sampleTurn(state, recorder, true);
}

const boardTactics = createBoardTactics();
let reach: number[] = [];
let targets: string[] = [];
/** 非空时表示技能正在选方向，里面是四周四个格子的坐标 */
let aimTiles: number[] = [];
/** 技能波及范围格子 */
let skillThreatTiles: number[] = [];
let siege: string[] = [];
let handoffOpen = false;
let touchCombatInput = false;
let confirmingCombat = false;
let actionFeedbackTimer = 0;

/** AI 每一步之间的停顿，三档：慢、快、极快（0 = 不等，但仍然让出主线程） */
const AI_SPEED_MS = [180, 70, 0];
const AI_SPEED_NAME = ['慢', '快', '极快'];
// 默认用最慢档：第一次看 AI 走棋得看清它在干什么，也留出按"暂停"的时间
let aiSpeed = 0;
/** 观战时可以随时按暂停，让 AI 停在当前这一步 */
let aiPaused = false;
/** 每次启动或中止 AI 循环都 +1，旧循环看到自己的令牌过期就自己退出 */
let aiToken = 0;

function invalidateAiRun(): number {
  godRunning = false;
  godRunningSeat = null;
  godPassing = false;
  return ++aiToken;
}

/** 换入另一局或复盘时，先让上一局的执行失效。走子仍直接推进当前局面。 */
function replaceMatchState(next: GameState): void {
  cancelAutoCard();
  closeOrderMenu();
  unitOrders.reset();
  if (tutorial.tutorialOn()) tutorial.tutorialExit();
  recoveryGuide.reset();
  topbarEl.querySelector<HTMLElement>('[data-ref="goal-info"]')?.hidePopover?.();
  storyCardOpen = null;
  lastLessonFrame = null;
  resetMatchBgm();
  invalidateAiRun();
  resetCommanderRun();
  musouEvolvedInMatch = false;
  lastClearNewlyCleared = false;
  dismissedBriefingKey = null;
  removeModeCoach();
  if (state.lootOwner && !next.lootOwner) document.getElementById('rogue-strip')?.remove();
  state = next;
  /*
   * 换了一局：重新判断"动过没有"（2026-12-05 步 7）。
   *
   * 从**存档读回来的**对局不能一律当新局：玩家可能已经打了二十回合。
   * `turn > 1` 说明至少有人按过"结束回合"——那就是动过了。
   *
   * 不完美的地方：打了半天但一直没结束过回合（第 1 回合里走了一步就关页面），
   * 读回来会被当成新局。代价只是"少提醒一次"，不会丢东西，可以接受。
   */
  matchTouched = next.turn > 1;
}

/**
 * 下一步移动要走的路线，只用于画动画。
 *
 * 只活一次：render() 把它交给棋盘、随即清空。留着不清的话，下一次重绘
 * （比如点了个按钮）会拿旧路线再演一遍，看起来像棋子又走了一次。
 */
let moveBudgetMs: number | undefined;
let pendingMovePath: Map<string, Array<{ x: number; y: number }>> | null = null;

/** 记一条"这个单位这一步是从哪走到哪"，供动画用 */
function recordMovePath(action: Action, path: Array<{ x: number; y: number }> | undefined, budgetMs?: number): void {
  moveBudgetMs = budgetMs;
  pendingMovePath = actionMovePath(action, path) ?? null;
}

/** 现在这一方是 AI 在走、且没被暂停 */
function aiBusy(): boolean {
  return isAiSide(state, state.current) && !aiPaused;
}

/** 观战席位：坐在房间里但没有座位，只能看 */
function watching(): boolean {
  return room?.spectator === true;
}

/** 本机对局默认走本机槽。房间缓存须传入当前席位。 */
function persistMatch(mode: 'immediate' | 'queued' = 'immediate', seat: RoomSeat | null = null): void {
  if (replay || (!seat && tutorial.lessonOfGuide(state.config.level?.guide))) return;
  if (seat) {
    if (room !== seat || !seat.code) return;
  } else if (room || watching()) {
    return;
  }
  /* 存档槽 (2026-12-21)：槽键永远有效，房间信息随槽一起记（见 storage/save.ts 的 flushMatchSave） */
  if (state.config.extractZoneId && !activeRogueStage()) return;
  const stage = activeRogueStage();
  if (stage?.run.activeRaid) {
    stage.run.activeRaid.snap = stage.snap;
    stage.run.activeRaid.matchSnapshot = exportMatch(state);
    if (!rogueSave()) return;
  }
  if (mode === 'queued') queueMatchSave(state);
  else saveMatch(state);
}

/**
 * 上帝模式「看谁的视野」（2026-12-14 G7）——`config.god.fogView` 的取值：
 *
 *   · `'off'`（默认）= 关雾看全图（上帝模式一直以来的样子）；
 *   · `'A'`/`'B'`…      = **以这一方的视野看**（雾照常算：只看得见那一方看得见的格子）。
 *
 * 返回要看的那一方；`null` 表示全图 / 非上帝模式。写这一方用 `setGodFogView`。
 */
function godFogSeat(s = state): PlayerId | null {
  if (s.config.godMode !== true) return null;
  const v = s.config.god?.fogView;
  return v && v !== 'off' ? v : null;
}

/** 双 AI 观战 / 观战位 / 上帝模式看全图：谁都还没"入座"，给全图视角，否则看的是某一方的迷雾 */
function spectating(s = state): boolean {
  /*
   * 上帝模式看全图 = `fogView === 'off'`（G3 起 `godFogOff`；G7 改成读它）。
   * 以前这里写死 `godMode ? true` ——「看谁的视野」选到某一方之后就不是全图了，
   * 视角要按那一方的视野裁（`playerView(..., reveal=false)`）。
   */
  if (s.config.godMode === true) return godFogOff(s);
  // 房间观战位是同一回事：没有"我方"，迷雾就没有意义
  if (watching()) return true;
  return isAiSide(s, 'A') && isAiSide(s, 'B');
}

/**
 * 这一局有没有"我的一方"（谁的行动都按当前行动方算）。
 *
 * 观战位 / 双 AI / 上帝模式都没有「我」。**和 `spectating()` 不是一回事**了（G7）：
 * 上帝模式「看谁的视野」选了某一方时 `spectating()` 为 false（因为不全是全图），
 * 但"两边都不是我、能动的是当前行动方"这条语义仍然成立。
 */
function noSeat(): boolean {
  return godMode() || spectating();
}

// ---------- 存档槽 ----------

/**
 * 切「这次读哪个槽」。
 *
 * 2026-12-29 用户定：**默认只读 0 号自动存档**；手动槽 1~6 只能在存档槽里点「继续」读。
 * 所以这里不再把 `current`（首页「继续」看的那个槽）改写成手动槽——`saveSlotNo` 永远
 * 只表示「这次是从哪个槽读出来的」（读槽内那局时临时指向它；下次开新局自动回到 0）。
 */
function switchSaveSlot(n: number, roomInfo: SlotRoomInfo | null = null): void {
  saveSlotNo = n;
  setSaveSlot(n, roomInfo);
  rememberCurrentSlot(localStorage, SLOT_AUTO);
}

/**
 * 继续某个槽：本机局直接装进棋盘；带房间号的槽先用原席位去「认领」房间。
 *
 *   ① 认领成功（`connectRoom` 拿到服务器最新快照）→ 进房，以服务器为准；
 *   ② 服务器明确返回房间不存在时才改用本机存档。断网、超时或席位失效时保留原槽。
 *
 * 切槽一律「先写完排队那一局、再换」——`switchSaveSlot` 会做。
 */
async function continueSlot(n: number): Promise<void> {
  if (n === saveSlotNo && room) {
    // 已经在联机房间里了：先把首页收起来，回到棋盘
    closeTitle?.();
    return;
  }
  const info = slotInfo(localStorage, n);
  if (n === saveSlotNo && hasRealSave && !info.room) {
    // 当前槽就是现在这局（从首页点「继续」进来）：把棋盘交回给玩家
    const saved = loadMatch();
    if (!saved) { toast('暂时无法读取这局存档，原档已保留'); return; }
    closeTitle?.();
    if (saved) {
      if (state.seed !== saved.seed || earthW(state) !== saved.w || earthH(state) !== saved.h || !hasBoard(saved, activeBoardId)) {
        resetZoom();
      }
      replaceMatchState(saved);
      if (saved.lootOwner === 'A') {
        const progress = readRogueProgress();
        if (progress?.run && matchesRaid(saved, progress.run)) resumeRaid(progress, false);
      }
    }
    refreshMemory(state);
    cachedView = null;
    clearSelection();
    suspendSaves(false);
    persistMatch('immediate', room);
    if (!saved.winner) mountGuideIfNeeded();
    renderWithCamera(loadMatchCamera(saved));
    kickAiIfNeeded();
    return;
  }
  if (!info.present) {
    toast(`槽 ${n} 是空的`);
    return;
  }
  const stored = readSlot(localStorage, n);
  if (!stored) {
    toast(`存档槽 ${n} 无法读取（版本不兼容或数据已损坏）`);
    return;
  }
  const roomInfo = info.room;
  if (roomInfo && roomInfo.code) {
    const saved = loadSeat(roomInfo.code);
    const seatHint =
      saved && (saved.spectator === true) === (roomInfo.spectator === true) && saved.seat === roomInfo.seat
        ? saved
        : roomInfo.spectator
          ? { code: roomInfo.code, seat: 'A' as const, token: '', spectator: true }
          : null;
    if (!seatHint) {
      toast(`房间 ${roomInfo.code} 缺少原席位，请到「联机对战 → 我的房间」找回。原槽已保留`);
      return;
    }
    try {
      const joined = await connectRoom(roomInfo.code, roomInfo.spectator === true, seatHint);
      if (joined) {
        if (room) detachRoom();
        if (replay) exitReplay();
        switchSaveSlot(n, { code: joined.seat.code, seat: joined.seat.seat, ...(joined.seat.spectator ? { spectator: true } : {}) });
        closeTitle?.();
        applyRoom(joined.seat, joined.snapshot);
        toast(joined.seat.spectator ? `已回到房间 ${joined.seat.code} 观战` : `已回到房间 ${joined.seat.code}`);
        return;
      }
      toast(`房间 ${roomInfo.code} 已关闭，改用本地存档继续`);
    } catch (err) {
      toast(`房间 ${roomInfo.code} 的存档已保留。${err instanceof Error ? err.message : '请稍后重试'}`);
      return;
    }
    // 房间回不去了：清掉槽上的房间标记，以下按本机对局继续
    rememberSlotRoom(localStorage, n, null);
  }
  if (room) detachRoom();
  if (replay) exitReplay();
  switchSaveSlot(n, null);
  closeTitle?.();
  replaceMatchState(stored);
  resetRecorder();
  resetZoom();
  clearSelection();
  suspendSaves(false);
  /* 2026-12-29：手动槽只能在存档槽里读；读出来之后这局就进了 0 号自动存档
   * （saveMatch 固定写 0 号，saveSlotNo 只是「这次从哪个槽读的」，下一次开局自动回 0）。 */
  persistMatch('immediate');
  hasRealSave = true;
  if (!stored.winner) mountGuideIfNeeded();
  renderWithCamera(loadMatchCamera(state));
  kickAiIfNeeded();
  toast(roomInfo?.code ? `房间已关闭，已将存档槽 ${n} 转为本地对局继续` : `已继续存档槽 ${n} · ${stored.config.level?.name ?? campaignRuleName(stored.config) ?? '本机对局'}`);
}

/** 把现在这一局（含房间号）写进手动槽 1~6；覆盖前先问一句 */
function saveCurrentToSlot(n: number, confirmOverwrite = true): boolean {
  if (replay) {
    toast('复盘模式下无法存档，请先退出复盘');
    return false;
  }
  if (n === saveSlotNo) {
    // 已经在这一槽里：自动存档一直在写，直接提示即可
    toast(`当前对局已位于存档槽 ${n}，将自动保存`);
    return false;
  }
  const existing = slotInfo(localStorage, n);
  if (confirmOverwrite && existing.present) {
    const desc = describeSlotRecord(existing);
    if (!window.confirm(`用当前对局覆盖存档槽 ${n}（${desc}）？`)) return false;
  }
  // 首页用的是展示棋盘。复制存档时只能取真实槽内容，不能把展示局写进玩家的空槽。
  flushMatchSave();
  const match = closeTitle ? readSlot(localStorage, saveSlotNo) : state;
  const roomInfo = closeTitle ? slotInfo(localStorage, saveSlotNo).room
    : room ? { code: room.code, seat: room.seat, ...(room.spectator ? { spectator: true } : {}) } : null;
  if (!match || match.config.level?.guide || match.config.extractZoneId || match.lootOwner) {
    toast('当前没有可单独保存的棋局。教学自动记录，远征请导出进度。');
    return false;
  }
  if (!saveToSlot(n, match, roomInfo ?? null)) {
    toast('无法写入浏览器存储（请检查隐私模式），本次存档未保存');
    return false;
  }
  toast(`已保存至存档槽 ${n}`);
  return true;
}

/** 槽列表里用的一句话 */
function describeSlotRecord(rec: SlotRecord): string {
  if (!rec.present) return '空';
  const sm = rec.summary;
  if (!sm) return '存档损坏';
  const parts: string[] = [];
  if (rec.room?.code) parts.push(rec.room.spectator ? `房间 ${rec.room.code} 观战` : `房间 ${rec.room.code} · 你执 ${rec.room.seat}`);
  parts.push(sm.levelName ? `关卡「${sm.levelName}」` : sm.campaignTime ?? `第 ${sm.round ?? sm.turn} 回合`);
  if (sm.winner) parts.push(`${state.players[sm.winner]?.name ?? sm.winner} 胜`);
  return parts.join(' · ');
}

// ---------- 联机 ----------

/** 当前房间；null 表示这是本机对局 */
let room: RoomSeat | null = null;
/**
 * 本回合有没有还没提交的改动。
 * 有草稿时绝不能让轮询拿云端状态盖掉——那等于把玩家刚摆好的兵删了。
 */
let roomRevision = -1;
let roomCanUndo = false;
/** 联机撤回栈还剩几步（2027-01-02：服务端改成 undoStack 后多给 canUndoCount；旧服务端没有 → 按 canUndo ? 1 : 0 兜底） */
let roomUndoLeft = 0;
/** 联机撤回连点排队：在途时又点了「撤回」，记几下一步，写完再依次补发（2027-01-02） */
let onlineUndoPending = 0;
let roomVisibility: RoomSnapshot['visibleByBoard'];
const roomRequests = new RoomRequestGate();
const roomPolling = createRoomPolling({
  getRoom: () => room,
  getRoomRevision: () => roomRevision,
  isRoomWriting: (): boolean => roomSession.isWriting,
  roomRequests,
  draftInProgress: () => draftInProgress(state),
  watching,
  getChatMode: () => roomChat.mode,
  getChatCursor: () => roomChat.cursor,
  adoptOnlineInfo,
  adoptOnlineSnapshot,
  acceptOnlineChat: (lines, error) => roomChat.acceptOnlineChat(lines, error),
  setWatchCount,
  onlineComputerReady,
  runAiLoop,
  leaveRoom,
  toast,
}, pageSignal);
const { pollRoom, refreshOnlineRoom, scheduleRoomPoll, startRoomPolling } = roomPolling;
const roomSession = createRoomSession({
  getRoom: () => room,
  getRoomRevision: () => roomRevision,
  setRoom: (seat) => { room = seat; },
  resetRoomRevision: () => {
    roomRevision = -1;
    roomCanUndo = false;
    roomUndoLeft = 0;
    onlineUndoPending = 0;
  },
  clearRoom: () => {
    room = null;
    roomRevision = -1;
    roomCanUndo = false;
    roomUndoLeft = 0;
    onlineUndoPending = 0;
    roomVisibility = undefined;
  },
  roomRequests,
  startRoomPolling,
  stopRoomPolling: roomPolling.stopRoomPolling,
  onRoomPending: roomPolling.onRoomPending,
  onRoomInterrupted: roomPolling.onRoomInterrupted,
  refreshOnlineRoom,
  applyRoom,
  adoptOnlineSnapshot,
  onlineComputerReady,
  runAiLoop,
  toast,
});
const {
  detachRoom, enterRoomFromUrl, rememberRoom, resumeRoom, sendOnlineAction, writeOnline,
} = roomSession;
/** 视角玩家：联机时永远是自己那一方，而不是"现在轮到谁" */
function me(s = state): PlayerId | null {
  if (s === state && replay && replaySeat) return replaySeat;
  if (s === state && tutorial.tutorialOn()) return 'A';
  /*
   * 上帝模式："两边都不是我"（用户 2026-12-14 定的，G1）。
   *
   * 以前这里返回 `s.current`——把"现在轮到谁"伪装成"我是谁"。于是所有
   * `u.owner === me()` 的判断都跟着行动方漂：
   *   · 轮到蓝方时，面板把蓝方的兵当成"我的"（产兵 / 升级按钮全亮）；
   *   · 棋盘上"我的单位"高亮按行动方换边；
   *   · 看雾 / 光环归属也都按行动方算。
   *
   * 现在返回 `null`：上帝模式里没有"我的一方"。调用方要区分两件事——
   *   · "我是谁"→ `me()`（上帝模式是 null）
   *   · "现在轮到谁"→ `state.current`
   * `=== me()` 这种归属判断对 null 天然为 false（"不是我的"），正是要的。
   */
  if (s.config.godMode === true) return null;
  // 观战位没有"我的一方"，给谁都一样——渲染走的是全图，
  // 面板里所有"我的"判断都被 spectator 挡住了。
  if (watching()) return 'A';
  if (room) return room.seat;
  // 人机局：AI 那一方永远不是"我"。
  //
  // 以前这里跟着 state.current 走，于是 AI 的回合里面板把 AI 的兵当成自己的，
  // 产兵、升级、技能全都亮着（点下去又被 aiBusy 挡住），视野也跟着 AI 走。
  // 现在"我是谁"是固定的，AI 走它的回合时，面板就是一张只读的卡。
  //
  // ── 判据搬去了 core（2026-12-14）──────────────────────────────
  //
  // 原来这里有一串"只有一个真人就用他，否则跟着 current 走"。它对两人局是对的，
  // 但帝骸渡那种 **A/B 同盟 对 C（AI）** 会错：A、B 都是真人 → 跟着 current 走
  // → C 的回合里视角变成 C → 玩家看见黑暗方的视野（用户报的"迷雾先消失再出现"）。
  //
  // 现在这段判据在 `core/ai-meta.ts` 的 `viewerSeatOf`：纯函数，`test:rules` 钉着，
  // 演算过程和三种情形都写在那边的注释里。这里只保留界面独有的那四层。
  return viewerSeatOf(s);
}

/**
 * 战报用谁的眼睛看：null = 全都看得见。
 *
 * 只看自己这一方，是因为"对面造了什么、走了哪、攒了多少钱"属于迷雾该管的事。
 * 但战损（兵倒下、桥塌、城破）棋盘上看得见，瞒着只会让人以为界面算错了——
 * 所以那类条目带 `open` 标记，两个人都能读到。
 */
function logScope(): PlayerId | null {
  if (replaySeat) return replaySeat;
  // 观战位 / 双 AI 观战：本来就没有"我方"
  if (watching() || spectating()) return null;
  // 热座：一台机器几个人轮流玩，谁都别装看不见
  if (!room && !anyAiSide(state)) return null;
  return me();
}

/** 联机时轮到我操作吗（本机对局恒为 true） */
function myTurn(): boolean {
  /*
   * 复盘里没有"我的回合"。
   *
   * 这条读起来像废话，但它是好几处判断的源头：交接遮罩、「结束行动」按钮、
   * 键盘快捷键、选中单位的动作按钮都挂在它上面。复盘期间 `state` 是别人那一局的
   * 某一帧，`state.current` 恰好是 A 的时候，这一串全会亮起来——看起来能走子，
   * 点下去被闸门挡住，这正是"棋局和界面各说各话"的来源。
   */
  if (replay) return false;
  if (tutorial.tutorialOn()) return state.current === 'A';
  if (!room) return true;
  // 观战位永远"不是我的回合"：这一个判断同时挡住了走子、产兵、提交、认输
  if (room.spectator) return false;
  return roomRevision >= 0 && !roomSession.isWriting && !roomPolling.thinking && state.current === room.seat;
}

function roomStatus(): string | undefined {
  if (!room || replay || state.winner || watching()) return undefined;
  if (roomRevision < 0) return '正在同步棋盘';
  if (roomPolling.thinking || isAiSide(state, state.current)) return '服务器计算中';
  if (roomSession.isWriting) return '正在确认操作';
  return undefined;
}

function turnWaitMessage(): string {
  if (watching()) return '观战位只能看，不能操作';
  return roomStatus() ?? '等对方提交这一回合';
}

function showBattleStatus(): boolean {
  return currentUiLayout(document.documentElement) === 'refined' && !watching() && !replay && !godMode();
}
/**
 * 面板要的全部输入。
 *
 * 抽成函数是为了"只重画面板"这条路：搜索框每敲一个字都要重绘，
 * 走整个 render() 会连棋盘一起重建，白掉一次图层、还丢焦点。
 *
 * `known` 是调用方手上已经算好的雾视图。render() 里刚算过一份，
 * 这里再算一遍纯属白烧——`playerView` 每帧 1.4ms，32×32 上占单帧的 7%。
 * 单独重画面板的那条路没有，就现算。
 */
/**
 * 星图上选中节点/航线时，侧栏那张卡的内容。
 *
 * 只产出"几行已经算好的字"，不把星图数据塞进面板：面板不需要知道
 * 节点画在哪个格、航线连谁，它只负责画。以后星图加东西，改这里就够了。
 */
function starPanelInfo(): StarPanelInfo | null {
  if (!starOpen || !starSel) return null;
  const lay = starLayout(state);
  if (!lay) return null;
  const who = (p: PlayerId): string => state.players[p]?.name ?? p;
  const trips = state.transit ?? [];

  if (starSel.kind === 'node') {
    const n = lay.nodes.find((x) => x.id === starSel!.id);
    if (!n) return null;
    const lines: string[] = [
      n.kind === 'moon' ? '卫星' : n.kind === 'orbit' ? '轨道槽位' : '星球',
    ];
    if (n.stations.length === 0) {
      lines.push('轨道上没有空间站');
    } else {
      lines.push(`轨道上停泊 ${n.stations.length} 座空间站`);
      for (const st of n.stations) {
        lines.push(
          `· ${st.ownerName}的「${st.name}」`
          + `${st.travelTo ? `（正在驶向${st.travelTo}）` : ''}`
          + `${st.ruinLeft ? `（废墟，${st.ruinLeft} 回合后消失）` : ''}`,
        );
      }
    }
    // 正往这儿飞的站：到了才会出现在 n.stations 里，所以单独说一句
    const inbound = (peekStarmap(state)?.stations ?? []).filter((st) => st.travel?.to === n.id);
    for (const st of inbound) {
      const name = state.boards?.[st.board]?.name ?? st.board;
      lines.push(`${who(st.owner)}的「${name}」正在驶来，还有 ${Math.max(0, st.travel!.left)} 回合`);
    }
    const incoming = trips.filter((t) => t.to === n.id);
    if (incoming.length === 0) {
      lines.push('没有东西正在飞来');
    } else {
      for (const t of incoming) {
        lines.push(`${who(t.owner)}的火箭正在飞来，还有 ${Math.max(0, t.left)} 回合`);
      }
    }
    const goto: Array<{ label: string; board: string }> = [];
    if (n.board) goto.push({ label: n.name, board: n.board });
    for (const st of n.stations) goto.push({ label: st.name, board: st.board });
    // 改名不在这里：它挂在核心舱的单位卡上（玩家改名的时机是"我正在看这座站"）
    return { kind: 'node', title: n.name, lines, ...(goto.length > 0 ? { goto } : {}) };
  }

  const lane = lay.lanes.find((l) => l.id === starSel!.id);
  if (!lane) return null;
  const onWay = trips.filter((t) => t.lane === lane.id);
  // 航行中的站也算"路上有东西"——以前这条只数火箭，于是站开着的时候航线卡写着"路上没有东西"
  const sailing = (peekStarmap(state)?.stations ?? []).filter((st) => st.travel?.lane === lane.id);
  /*
   * 2026-12-03 步 5：这里原来写"火箭航程 N 回合"。
   * **火箭不再跨星球飞了**（只飞到自己头顶那座站），所以那句话已经没有意义。
   * 现在写这条航道的**距离**——它是空间站自己开过去要几回合的唯一依据
   * （回合数 = 距离 ÷ 那座站的航速，具体数字在站的卡片上）。
   */
  const lines = [
    `${lane.a.name} ⇄ ${lane.b.name}`,
    `航道距离 ${lane.turns}（站自己开过去：距离 ÷ 航速）`,
  ];
  if (onWay.length === 0 && sailing.length === 0) {
    lines.push('路上没有东西');
  }
  for (const t of onWay) {
    lines.push(`${who(t.owner)}的火箭 → ${nodeName(state, t.to)}，还有 ${Math.max(0, t.left)} 回合`);
  }
  for (const st of sailing) {
    const name = state.boards?.[st.board]?.name ?? st.board;
    const pct = st.travel?.total
      ? Math.round((1 - (st.travel.left ?? 0) / st.travel.total) * 100)
      : 0;
    lines.push(
      `${who(st.owner)}的「${name}」正在驶向${nodeName(state, st.travel!.to)}：` +
        `还有 ${Math.max(0, st.travel!.left)} 回合（已走 ${pct}%）`,
    );
  }
  return { kind: 'lane', title: `航道 · ${lane.a.name} ⇄ ${lane.b.name}`, lines };
}

function selectedUnitId(): string | null {
  return selection.kind === 'unit' ? selection.id : null;
}

function selectedUnit(s: GameState): Unit | undefined {
  const id = selectedUnitId();
  return id ? s.units.find((unit) => unit.id === id) : undefined;
}

function selectedCity(s: GameState): City | undefined {
  if (selection.kind !== 'city') return undefined;
  const { id } = selection;
  return s.cities.find((city) => city.id === id);
}

/**
 * 面板输入。
 *
 * 上帝模式的侧栏片段（`godShelf` 货架）在这里拼好。
 *
 * ⚠️ 别在 `godUi()` 里调 `panelInput()`：`panelInput` → `godShelfHtml(godUi())` →
 * `godUi()` 是个回路（2026-12-14 G4 踩过：`godUi().detail = godDetailHtml()` →
 * `panelInput()`，无限递归）。属性卡现在归普通面板（`panelContent` 的 detail），
 * `godUi()` 里不需要任何 panelInput 的东西。
 */
function panelInput(known?: PlayerView, eggHint?: PanelInput['eggHint']): PanelInput {
  sideDrawer.syncLevelLog(state, replay !== null);

  const view = known ?? viewNow();
  const picked = selectedUnit(view.state) ?? null;
  const orders = commandRoster(view);
  return {
    view,
    orders,
    eggHint,
    reliefHint: picked && unitOrders.filter === 'relief' ? orders?.detail(picked) : undefined,
    me: me(),
    // 注意用 view.state 而不是 state：面板同样不该看到视野外的东西
    /*
     * 星图打开时，棋盘的选中一律不显示。
     *
     * 两套东西没有关系：星图上点的是节点/航线，棋盘上点的是格/单位。
     * 一起摆出来时，玩家会在"星球卡"上面看到刚才点的那块平原——像是没刷新。
     * 选中本身不清（关掉星图还要用），只是这一帧不显示。
     */
    rogueUnit: picked?.rosterUid ? activeRogueStage()?.run.roster.find(r => r.uid === picked.rosterUid) : undefined,
    selectedUnit: starOpen ? null : picked,
    selectedCityId: !starOpen && selection.kind === 'city' ? selection.id : null,
    selectedTile: !starOpen && selection.kind === 'tile' ? selection : null,
    /* 选中单位时也把"它站的那一格"传给面板 → 单位卡里照样能看到/拾取脚下的地上物品 */
    selectedUnitTile: !starOpen && selection.kind === 'unit' ? { x: picked?.x ?? 0, y: picked?.y ?? 0 } : null,
    activeBoard: activeBoardId,
    star: starPanelInfo(),
    opsOpen: sideDrawer.opsOpen,
    logOpen: sideDrawer.logOpen,
    openFolds: sideDrawer.openFolds,
    // 联机同样能撤：提交（结束回合）会把栈清空，所以「还能撤」本身就等于「还没提交」
    canUndo: room ? roomCanUndo : undoStack.length > 0,
    battleStatusInHeader: showBattleStatus(),
    fieldSearchQuery,
    fieldSearchHits: fieldSearchHits(),

    chimeVolume,
    recruitQuery,
    recruitPack,
    recruitEra,
    actionQuery,
    actionFilter,
    logSide: logScope(),
    spawnPick: boardOperation.spawnPlan ? { type: boardOperation.spawnPlan.type } : null,
    /*
     * 复盘时侧栏必须按"别人的棋"渲染。
     *
     * 原来只传 `watching()`（联机观战位），于是复盘里面板认为你就是甲方：
     * 顶上一句「轮到你行动」，城里有「生产」按钮，选中单位还有强制移动 / 拆除 / 结束回合——
     * 全都是死的（dispatch 那道闸会拦），但看上去每一颗都能点。
     * 面板本身早就有"只读"这一档（`readOnly`），缺的只是把复盘也算进去。
     */
    spectator: watching() || replay !== null,
    /* 这一眼是不是看全图（双 AI 观战 / showAll / 上帝模式 fogView=off）→ 扩展的格子说明据此给隐藏信息 */
    reveal: Boolean(replay) || spectating() || state.showAll === true,
    god: state.config.godMode === true,
    roomStatus: roomStatus(),
    replay: replay !== null,
    limitedReplay: !!replaySeat,
    // 指挥官模式也走"只看"这条线：mine 关掉，但提示文案不一样。
    // 复盘里哪怕这一局是 commanders 局，也不该出现"执行一批"的入口。
    commander: replay === null && state.config.commanderMode === true,
    // 底栏那颗按钮在指挥官模式里是"执行一批再交还"的入口，得知道这批打几个回合
    commanderRunning: commanderRun !== null,
    commanderRounds: room ? 1 : CONFIG.commanderSlots,
    // 热座：底栏那颗按钮变成「提交作战计划」，两边都交完才开推
    planHotseat: commanderHotseat(),
    // 上帝模式没有"我"（me() 为 null）→ 热座「已提交」永远不成立，正好
    planReady: me() !== null && state.orderReady?.[me()!] === true,
    forceMode: boardOperation.forceMode,
    combatInspectMode: boardOperation.combatInspectMode,
    combatTargetCount: targets.length + siege.length,
    report: reportPanel(),
    /*
     * 战报卡只排一种情况：复盘。
     *
     * 复盘里 `me()` 是"看棋的人"的席位，拖进来的那局跟你没关系，
     * 生成的卡会把别人那局标成"胜利"——和结算卡替人签同意书是同一类错。
     * 上帝模式、双 AI 观战**给**：前者是自家最常用的模式，
     * 后者打完一局正好发群里。
     */
    /*
     * 战报卡：打完就能生成（2026-12-05 修）。
     *
     * 以前多一个条件 `(tutorial.tutorialLesson() ?? 1) === 1`——只有第 1 关给，
     * 第 2/3/4 关一律不给。那是在"教程局"还是个特殊玩意的时候写的特例；
     * 现在四关都是路线图上的正常关卡，第 2 关打通了却拿不到战报卡，说不通。
     */
    battleCard: state.winner !== null && replay === null,
    /*
     * 上帝模式：侧栏做成「标签页 + 当前页」。
     * 三个字段只在上帝模式传；普通对局面板没有标签页（`godTab === undefined`）。
     *
     *   · `godShelf` — 货架页的内容（godShelfHtml）；
     *   · `godWorld` — 世界修改页（地形 / 纬度手数 / **阵营管理**：兵数·撤走部队·删除阵营·增加阵营）；
     *   · `godItems` — 物品增删页（godItemsHtml）。
     *
     * HTML 在这里拼好——panel.ts 不认识 god-panel（方向反过来）。
     * `withoutGodShelf` 是给 godDetailHtml 打破递归用的（见上面注释）。
     */
    /* 单位侧栏页签：只给"选中的是单位"时；其它选中（城/营/地形）不起页签 */
    ...(picked && selection.kind === 'unit'
      ? {
          unitTab: unitTabFor === picked.id ? unitTab : 'base',
          armorSlot:
            armorSlotFor === picked.id
              ? armorSlot
              : defaultArmorSlotFor(picked),
        }
      : {}),
    ...(state.config.godMode === true && replay === null
      ? {
          // 上帝模式侧栏改两级页签
          //   · 第一级「普通面板 / 上帝面板」；
          //   · 普通面板下：详情｜背包 / 装备（即单位页签，只有选中单位时出现）；
          //   · 上帝面板下：世界修改 / 兵种货架 / 物品增删。
          // 老变量 godTab 仍是「当前上帝页」（panel/shelf/world/items）；这里把它翻译成
          // 第一级的「普通面板」= panel，其余 = 上帝的某个页。
          godTab,
          godTop,
          godShelf: godShelfHtml(godUi()),
          godWorld: godWorldHtml(godUi()),
          godItems: godItemsHtml(godUi()),
        }
      : {}),
  };
}


// ---------- 复盘 ----------

/**
 * 进入复盘。
 *
 * 只有在**没有联机房**的时候才允许：联机时 `state` 会被对端的提交覆盖
 * （`applyRoom`），复盘到一半被人顶掉，看到的就是两份棋搅在一起。
 */
function enterReplay(text: string, name: string, at?: { step: number; seat: PlayerId }): boolean {
  if (room) {
    toast('请先退出联机房间，再进入复盘');
    return false;
  }
  const built = buildReplayFromText(text, at?.seat);
  if (!built.ok) {
    toast(built.reason);
    return false;
  }
  if (at && (built.session.stopReason || built.session.finalMatches === false || at.step > built.session.applied)) {
    toast('这局的动作记录未能完整复原，已保留战报摘要。');
    return false;
  }
  // 直接拖到首页的文件没有经过「更多 → 复盘」。校验通过后再撤掉首页，恢复棋盘绘制。
  closeTitle?.();
  // 已经在复盘里又拖进来一份：只换这一份，别把 liveState 覆盖成上一份复盘的状态
  if (!replay) {
    rememberMatchCamera();
    liveState = state;
  }
  // 复盘期间暂停自动执行，换入帧时让上一局的令牌失效。
  aiPaused = true;
  // 热座交接遮罩：拖文件进来的时候它可能正盖在屏幕上（那层也是 window 级拖放能触发的）
  closeHandoff();
  replayPlayback.replayStopTimer();
  replay = built.session;
  replaySeat = at?.seat;
  replayName = name;
  replayPlayback.resetReplayPlayback(true);
  // 换入复盘棋局前写完已经排队的存档，再暂停棋局和相机存档。
  suspendSaves(true);
  replaceMatchState(replay.stateAt(0));
  clearSelection();
  // 外壳先建一次，之后每帧只改数字
  replayEl.innerHTML = replayBarHtml(replayUiOf({
    replay, state, replayName,
    replayIndex: replayPlayback.index,
    replayPlaying: replayPlayback.playing,
    replaySpeed: replayPlayback.speed,
  }));
  replayEl.hidden = false;
  if (at) replayPlayback.replayStepBy(Math.max(0, at.step - 1));
  else render();
  if (built.session.stopReason) toast(`复盘只能走到第 ${built.session.applied} 步，原因见上方提示`);
  return true;
}

/** 退出复盘：把进之前那一局原样还回去 */
function exitReplay(): void {
  if (!replay) return;
  replayPlayback.replayStopTimer();
  const backToCard = !!replaySeat;
  replay = null;
  replaySeat = undefined;
  replayPlayback.resetReplayPlayback(false);
  replayName = '';
  replayEl.hidden = true;
  replayEl.innerHTML = '';
  suspendSaves(false);
  // 原来那局可能在复盘期间被别处清掉了（换局、清存档）。真没了就开一局新的——
  // 崩在这里比丢一局更糟。
  replaceMatchState(liveState ?? loadMatch() ?? createMatch(DEFAULT_CONFIG, randomSeed(), loadCustomUnits()));
  liveState = null;
  resetZoom();
  clearSelection();
  renderWithCamera(loadMatchCamera(state));
  if (backToCard) {
    if (state.winner) openBattleCardFlow();
    return;
  }
  /*
   * 退出复盘**直接回首页**（2026-11-23 用户：每退一次都落到某一局，
   * 想连着看几个复盘得先手动回首页，太绕）。
   *
   * 仍然先把借来的那局还回去：首页的「继续上一局」读的就是它。
   * 只是不再 `kickAiIfNeeded()` —— 那样会在这里把 AI 跑起来，
   * 而首页用 `pauseAi` 明确要求"别在没人看的时候自己下"。
   */
  showTitle({ pauseAi: true });
}

/** 教程这一步要圈的格子 / 要框的城（转成棋盘渲染认识的两个字段） */
function tutorialMarksOf(): {
  tutorialTiles: number[];
  tutorialCityId: string | null;
  tutorialOwnCityId: string | null;
} {
  const m = tutorial.tutorialMarks(state, selectedUnitId());
  return { tutorialTiles: m.tiles, tutorialCityId: m.cityId, tutorialOwnCityId: m.ownCityId };
}

/** 目标定位只挪相机并标一格，不改变选兵、待确认动作或对局记录。 */
let objectivePin: { state: GameState; index: number } | null = null;
function locateObjective(x: number, y: number): void {
  const grid = boardOf(state, EARTH);
  if (activeBoardId !== EARTH || x < 0 || y < 0 || x >= grid.w || y >= grid.h) return;
  sideDrawer.collapseDrawer();
  objectivePin = { state, index: idxOn(state, EARTH, x, y) };
  render();
  boardViewport.focusTile(x, y, { smooth: uiMotionAllowed(boardEl), ensureZoom: true });
}

/**
 * 贴图清单是异步的：**第一帧一定还没有它**。
 *
 * 所以不能在启动时拉一次就完事——那一刻还没有渲染入口，拉到了也没人重画，
 * 结果就是"打开了开关、棋盘照旧全是汉字"，看着像开关失效。
 * 放在 render 里惰性触发：清单到货后补画一帧，只补一次。
 */

const renderV4Hud = createV4HudRenderer({ getState: () => state, hidden: () => !!replaySeat });

/**
 * 诊断浮层：`?debug=1` 才出现（2026-11-16）。
 *
 * "房间里 AI 不动"这种问题，光看棋盘分不清是**该电脑却没点起来**、
 * 还是**点起来了但提交被挡**。把这几项直接打在屏幕上，一眼就能定位：
 * 轮到的席位、AI 席位表、暂停标记、令牌、以及房间里的进度号。
 */
function renderDebugHud(): void {
  /*
   * 观测永久开（见 examActionsWanted 的说明）；**这里只决定显不显示浮层**：
   * 地址栏带 `?debug=1` 才把观测到的东西打到屏幕上，不带就不显示、不占画面，
   * 但观测和记录一直在跑。排查时加 `?debug=1` 就能看到这一屏内容。
   */
  if (!new URLSearchParams(location.search).has('debug')) {
    document.getElementById('debug-hud')?.remove();
    return;
  }
  if (replaySeat) {
    document.getElementById('debug-hud')?.remove();
    return;
  }
  const { lastSnapAt, lastSnapUpdated, lastSnapHead } = roomPolling;
  const el =
    document.getElementById('debug-hud') ??
    (() => {
      const d = document.createElement('div');
      d.id = 'debug-hud';
      d.style.cssText =
        'position:fixed;left:8px;bottom:8px;z-index:99999;font:12px/1.5 monospace;' +
        'background:rgba(20,20,20,.88);color:#9fe;padding:8px 10px;border-radius:6px;' +
        'white-space:pre;pointer-events:none;max-width:52ch';
      document.body.appendChild(d);
      return d;
    })();
  el.textContent = [
    `turn=${state.turn} current=${state.current} winner=${state.winner ?? '-'}`,
    `aiSeats=${JSON.stringify(state.config.aiSeats)} aiOpp=${state.config.aiOpponent} aiAlly=${state.config.aiAlly}`,
    `aiControl=${JSON.stringify(state.aiControl)} isAiSide(${state.current})=${isAiSide(state, state.current)}`,
    `aiPaused=${aiPaused} aiToken=${aiToken} aiBusy=${aiBusy()} watching=${watching()}`,
    `room=${room ? `${room.code}/${room.seat}${room.spectator ? '(watcher)' : ''}` : 'null'} peerSeated=${peerSeated}`,
    `level=${state.config.level?.id ?? '-'} revision=${roomRevision} 已提交=${roomSession.pushOkCount}`,
    // 最近两条 AI 调度痕迹：排查"电脑不行动"时截图就能读到（2026-11-19）
    `ai: ${aiTrace.slice(-3).join(' | ') || '(无)'}`,
    `aiLoop running=${aiLoopState.running} token=${aiLoopState.token} settled=${aiLoopState.settledCount} since=${aiLoopState.startedAt ? Math.round((Date.now() - aiLoopState.startedAt) / 1000) + 's' : '-'} beat=${aiLoopState.lastBeatAt ? Math.round((Date.now() - aiLoopState.lastBeatAt) / 1000) + 's前' : '-'} kicks=${aiLoopState.kicks} aiTrace.len=${aiTrace.length}`,
    `empty=${aiEmptyTurns} 单位=${state.units.length} 城=${state.cities.map((c) => `${c.owner}:${c.hp}`).join(',')}`,
    `快照=${lastSnapUpdated ? `${Math.round((Date.now() - Date.parse(lastSnapUpdated)) / 1000)}秒前` : '-'}` +
      ` 拉取=${lastSnapAt ? `${Math.round((Date.now() - lastSnapAt) / 1000)}秒前` : '-'} 远端=${lastSnapHead || '-'}`,
    // 布局读数（2026-12-29 用户：换浏览器右侧卡片与顶部的空白就没了——「坐标计算在不同浏览器不一样」）。
    // 排查这类"只在某个浏览器出现的位置怪"：截图里能看到视口、顶栏高、drawer 的屏幕位置/样式，
    // 和另一台浏览器一比就知道是 --chrome 没算对、还是 fixed 定位基准不同、还是 dvh 不同。
    renderDebugHudLayout(),
  ].join('\n');
}

/** debug-hud 最后一行：给「位置怪、换浏览器就正常」类问题用的布局读数（只读，不改任何样式）。 */
function renderDebugHudLayout(): string {
  const drawer = document.getElementById('side-drawer');
  if (!drawer) return 'layout: (无 #side-drawer)';
  const header = drawer.ownerDocument.querySelector<HTMLElement>('.battle-header');
  const r = drawer.getBoundingClientRect();
  const hr = header?.getBoundingClientRect();
  const cs = getComputedStyle(drawer);
  const vv = window.visualViewport;
  return `layout: vp=${innerWidth}x${innerHeight} vv=${vv ? `${Math.round(vv.width)}x${Math.round(vv.height)}@${Math.round(vv.offsetTop)}` : '-'} dpr=${Math.round(devicePixelRatio * 100) / 100} header=${hr ? Math.round(hr.height) : '-'} chrome=${getComputedStyle(document.documentElement).getPropertyValue('--chrome') || '(无)'} drawer=(${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}x${Math.round(r.height)}) pos=${cs.position} top=${cs.top} maxH=${cs.maxHeight} ctx=${drawer.dataset.context ?? '-'} exp=${drawer.dataset.expanded ?? '-'}`;
}

/**
 * 连续绘制地形时把重画合并到浏览器的下一帧。
 *
 * 拖动刷地形时一根手指划过的十几格都要改局面；每格都 `render()` 会让
 * 20×20 的拖动掉到个位数帧。攒到下一帧一次画完就够了——中途没有任何
 * 中间态是玩家需要看见的。
 */
let terrainPaintFrame = 0;
function queueTerrainPaint(): void {
  if (terrainPaintFrame) return;
  terrainPaintFrame = window.requestAnimationFrame(() => {
    terrainPaintFrame = 0;
    render();
  });
}

function commandRoster(view = viewNow()): OrderSnapshot | null {
  const mine = me();
  if (!mine || mine !== state.current || !myTurn() || spectating() || replay || state.winner ||
      godMode() || isAiSide(state, mine) || hasQuit(state, mine)) return null;
  return unitOrders.read(view, mine);
}

function selectedOrderCaption(view: PlayerView): string | undefined {
  const picked = selectedUnit(view.state);
  if (!picked) return;
  const orders = commandRoster(view);
  if (orders?.held.some(u => u.id === picked.id)) return '本轮留守 · 仍可手动操作';
  if (unitOrders.filter === 'relief') return orders?.detail(picked);
}

function closeOrderMenu(): void {
  orderMenu?.remove();
  orderMenu = undefined;
}

function openOrderMenu(orders: OrderSnapshot): void {
  closeOrderMenu();
  const dialog = document.createElement('dialog');
  dialog.id = 'idle-menu';
  dialog.className = 'idle-menu';
  dialog.setAttribute('aria-labelledby', 'idle-menu-title');
  dialog.innerHTML = unitOrderMenu(viewNow().state, orders, unitOrders.filter, selectedUnit(state));
  dialog.addEventListener('keydown', e => e.stopPropagation());
  dialog.addEventListener('close', () => { if (orderMenu === dialog) closeOrderMenu(); });
  dialog.addEventListener('click', e => {
    if (e.target !== dialog) return;
    const b = dialog.getBoundingClientRect();
    if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) closeOrderMenu();
  });
  orderMenu = dialog;
  appEl.append(dialog);
  if (dialog.showModal) dialog.showModal();
  else dialog.open = true;
  (dialog.querySelector<HTMLElement>('.idle-option[aria-pressed="true"]:enabled') ??
    dialog.querySelector<HTMLElement>('.idle-option:enabled'))?.focus();
}

function handleOrder(act: string, el: HTMLElement): void {
  const orders = commandRoster();
  if (!orders || act === 'idle-close') return closeOrderMenu();
  if (act === 'idle-menu') return openOrderMenu(orders);
  closeOrderMenu();
  if (act === 'idle-choose') {
    const group = el.dataset.group as UnitGroup;
    if (!Object.hasOwn(groups, group) || !orders.list(group).length) return;
    unitOrders.choose(group);
    focusNextIdleUnit(1, true);
  } else if (act === 'idle-hold') {
    const id = selectedUnitId();
    if (!id || !unitOrders.toggle(viewNow(), state.current, id)) return;
    render();
    toast(orders.held.some(u => u.id === id) ? '已解除留守' : '本轮留守 · 仍可手动操作');
  } else if (act === 'idle-release') {
    unitOrders.release();
    render();
    toast('已解除全部留守');
  }
}

function syncIdleUnitBadge(hasRecovery: boolean, orders: OrderSnapshot | null): void {
  const filter = unitOrders.filter;
  const count = orders?.all.length ?? 0;
  const list = orders?.list(filter);
  const mode = filter === 'targets' ? '目标' : filter === 'relief' ? '救城' : groups[filter];
  const btn = appEl.querySelector<HTMLButtonElement>('[data-ref="next-idle"]');
  const toggle = battleStatusEl.querySelector<HTMLElement>('.order-filter span');
  const top = battleStatusEl.querySelector<HTMLElement>('[data-ref="battle-ready"]');
  if (!orders) closeOrderMenu();
  if (toggle) toggle.textContent = filter === 'all' ? '筛选' : mode;
  if (btn) {
    btn.hidden = !list?.length && !orders?.held.length;
    const label = btn.querySelector<HTMLElement>('[data-label]');
    if (label) label.textContent = list?.length ? `${mode} ${list.length}` : `留守 ${orders?.held.length ?? 0}`;
    const nextKey = getKeybinding('nextIdle') ? formatShortcut('nextIdle') : null;
    const prevKey = getKeybinding('prevIdle') ? formatShortcut('prevIdle') : null;
    const keyDesc = nextKey && prevKey
      ? ` · ${nextKey} 下一名，${prevKey} 上一名`
      : nextKey
        ? ` · ${nextKey} 下一名`
        : '';
    btn.title = list?.length ? `轮巡${groups[filter]}部队${keyDesc}` : '查看留守部队';
    if (top) top.title = btn.title;
  }
  const wake = unitOrders.takeWake();
  if (wake && orders) toast(`受击或发现新敌军 · ${wake} 支留守部队已回到待命`);

  // 目标卡和模式引导由本局自身驱动，不能让后台预览局消耗或留下迷雾教学。
  if (hasRecovery || replay || watching() || state.winner || closeTitle || (!room && !hasRealSave) ||
      state.config.level || state.config.extractZoneId || tutorial.tutorialOn() ||
      campaignBriefingOverlay.isOpen()) {
    hideContextTip();
  } else {
    maybeShowContextTip({
      state,
      me: me(),
      idleCount: count,
      host: boardWrapEl,
      onOpenWiki: (initialTab, initialQuery) => openManualFlow({ initialTab, initialQuery }),
    });
  }
}

function focusNextIdleUnit(dir: 1 | -1 = 1, first = false): void {
  const orders = commandRoster();
  if (!orders) return;
  const list = orders.list(unitOrders.filter);
  if (!list.length) {
    if (orders.held.length) openOrderMenu(orders);
    return;
  }
  const curId = first ? null : selectedUnitId();
  const curIdx = curId ? list.findIndex(u => u.id === curId) : -1;
  // 先从当前地图起步。之后按同一份列表轮巡，避免多图时在两张图间来回重置。
  const next = curIdx < 0
    ? (dir === 1 ? list.find(u => boardIdOf(u) === activeBoardId) ?? list[0]! : list[list.length - 1]!)
    : list[(curIdx + dir + list.length) % list.length]!;
  if (boardIdOf(next) !== activeBoardId) switchBoard(boardIdOf(next));
  starOpen = false;
  starSel = null;
  clearSelectionActions();
  selectUnit(next);
  boardViewport.focusTile(next.x, next.y, { smooth: uiMotionAllowed(boardEl), ensureZoom: true });
}


function focusCameraOnSelectionOrCapital(): void {
  const u = selectedUnit(state);
  if (u && boardIdOf(u) === activeBoardId) {
    boardViewport.focusTile(u.x, u.y, { smooth: uiMotionAllowed(boardEl), ensureZoom: true });
    return;
  }
  const c = selectedCity(state) ?? state.cities.find((city) => city.owner === me() && !city.ruined && boardIdOf(city) === activeBoardId);
  if (c) {
    boardViewport.focusTile(c.x + c.size / 2 - 0.5, c.y + c.size / 2 - 0.5, {
      smooth: uiMotionAllowed(boardEl),
      ensureZoom: true,
    });
    return;
  }
  const firstOwn = state.units.find((unit) => unit.owner === me() && boardIdOf(unit) === activeBoardId);
  if (firstOwn) {
    boardViewport.focusTile(firstOwn.x, firstOwn.y, { smooth: uiMotionAllowed(boardEl), ensureZoom: true });
  }
}

function musicSeat(): PlayerId | null {
  return replay || watching() || (!room && spectating()) || state.config.godMode ? null : me();
}

function syncCurrentMusic(view?: PlayerView): void {
  // 这些页面自己选曲。后台 AI、联机快照和窗口缩放仍可能触发棋盘重画。
  if (document.querySelector('[data-bgm-overlay], #rogue-root')) return;
  if (document.querySelector('.title-screen')) return syncBgmTitle();
  if (campaignBriefingOverlay.isOpen() && !state.winner) return syncBgmScene('briefing');
  const stage = activeRogueStage();
  const kind = state.boards?.[activeBoardId]?.kind;
  const visible = (view ?? viewNow()).state;
  syncBgmForState(visible, musicSeat(), {
    boss: !!stage && !stage.run.zoneId && isBossStage(stage.run.node),
    customResult: Boolean(stage || state.config.extractZoneId),
    space: activeBoardId === 'moon' || kind === 'station' || kind === 'orbit',
    shadowVisible: hasVisibleShadow(visible),
  });
}

function render(): void {
  if (boardOperation.combatAim && (boardOperation.combatAim.source !== state || boardOperation.combatAim.sourceFog !== state.fog || boardOperation.combatAim.sourceBoard !== activeBoardId ||
    boardOperation.combatAim.forecast.action.unitId !== selectedUnitId() || state.config.commanderMode || godMode() || boardOperation.forceMode === 'move' ||
    !myTurn() || watching() || replay || starOpen || boardOperation.buildPlan || boardOperation.pendingSkill || boardOperation.spawnPlan || boardOperation.loadPlan || boardOperation.unloadPlan)) {
    clearCombatPreview();
  }
  renderDebugHud();
  renderV4Hud();
  renderAiHud(state, replay, !!replaySeat);
  // 选卡没打完时，棋盘只是一个背景：遮罩在它上面，且不响应点击
  renderDraft();
  // 全图选点模式（传送阵）：整张图都是落点，用十字光标说明"这里能点"。
  // 不逐格染红——`.tile.aim` 是红斜纹，铺满全图就没法看了。
  boardEl.classList.toggle('aim-point', boardOperation.pendingSkill?.targeting === 'point');
  // 顶栏可能被整块重建（换局、导入存档），观战人数不在对局状态里，
  // 重建之后要补写一次；不补的话它会一直空着，直到下一次心跳。
  setWatchCount(roomPolling.watchCount);
  // 顶栏的扩展槽位：常驻徽章（季节）+ 棋盘视图 chip。都没有就整块不占位。
  syncTopbarBadges();
  const boardViews = boardViewsOf();
  syncBoardViewChips(boardViews);
  /*
   * 复盘时换一副眼镜：**旁观 + 全信息**。
   *
   * `state` 已经是复盘里那一帧，而迷雾挡的是"当时谁看得见"——复盘要回答的是
   * "整局到底发生了什么"，所以这里直接给全局视野。不这么做还会撞上第二个问题：
   * 迷雾是按 `me()` 算的，而复盘里的双方都不是"我"，怎么算都是在替一方偷看。
   */
  const view = viewNow();
  // 地图列表的待命数/敌人红点跟着视图走；签名没变就不重建 DOM
  const hatch = choosingEgg() ? eggPlacement(state) : undefined;
  updateDrawer(view, selectedOrderCaption(view), hatch);
  syncBoardList(view);
  // 星图：盖在棋盘上的一层。没开就不画，开了才按当前视图算一遍
  starMapEl.hidden = !starOpen;
  // 上帝模式 `me()` 为 null（两边都不是我）→ 占位用**当前行动方**（不是 'A'）
  if (starOpen) renderStarMap(starMapEl, view, me() ?? state.current, starSel, commandRoster(view)?.counts ?? new Map());

  const selected = selectedUnit(state);
  boardEl.classList.toggle('combat-readable', currentUiLayout(document.documentElement) === 'refined' && !!selected &&
    selected.owner === me() && myTurn() && !watching() && !replay && !godMode() &&
    !state.config.commanderMode && !boardOperation.pendingSkill && !boardOperation.forceMode && !boardOperation.buildPlan && !boardOperation.spawnPlan && !boardOperation.loadPlan && !boardOperation.unloadPlan);
  // 三种战术提示共用当前玩家视图里的寻路结果。
  const showsThreat = !replay && selected?.owner === state.current && !selected.acted && !boardOperation.pendingSkill;
  const tactics = boardTactics(view.state, reach.length || showsThreat ? selectedUnit(view.state) : undefined, activeBoardId);
  const threat = showsThreat ? tactics?.threat() ?? [] : [];

  // 战况烈度：**上一次敌方回合**里，对方打过的那些格子（含溅射波及），按次数闪烁。
  //
  // 轮到自己就生效，不依赖"选中了谁"；这一回合**出手一次之后就收起**——
  // 它是"上回合的答卷"，看一眼就该让位给可达格与攻击目标。
  const seenNow = new Set(view.visible);
  const heat = replay
    ? new Map<number, number>()
    // 上帝模式 spectating() 为 true → `active` 自然为 false，visibleHeat 立刻返回
    // undefined（不画热图）；占位用当前行动方
    : visibleHeat(state, me() ?? state.current, {
        visible: seenNow,
        dismissed: heatDismissTurn === state.turn,
        active: state.current === me() && !spectating(),
      });

  // 出手闪烁：和上面那层用同一套色块，区别是它只活在动作后的 0.7 秒里。
  // 复盘不闪——那是别人的历史回放，没有"刚刚"可言；雾外不画，和红层同一口径。
  let heatFlashView: Map<number, number> | undefined;
  if (!replay && heatFlash && Date.now() < heatFlash.until) {
    const out = new Map<number, number>();
    for (const [i, n] of heatFlash.cells) if (seenNow.has(i)) out.set(i, n);
    if (out.size > 0) heatFlashView = out;
  }

  /*
   * ── 调试层：这一帧的势头表（`?momentum=1` 才不为空）──────────────
   *
   * 主体（"我"）取：
   *   ① 选中且是我方战斗兵 → 用它自己的三个数；
   *   ② 否则我方第一个战斗兵。
   *
   * **只对我方视角算**：观战/回放不算（那是别人的局，没有"我占多少便宜"）。
   * 结果按"当前这张图"的格号给——`fieldMomentum` 吃的是 `state` 的宽高，
   * 多图时它会算错行的位置，所以只在**单图/地球**上用。
   */
  let momentumView: Map<number, number> | undefined;
  if (SHOW_MOMENTUM && !replay && !spectating()) {
    /*
     * **用 `fieldTwo`（两张整图相减）**，不再用"一个兵一张图"。
     *
     * 原因（用户 2026-12-11 18:53）：战场上是多对多，单兵那张图回答不了
     * "这一片谁占优"。`fieldTwo` 是"我方一张、敌方一张，对应格相减"，
     * 所以画出来的是**整场的势力图**，不再是"我这个兵站这能怎样"。
     *
     * 每格的值 = 我方势头 − 敌方势头。正 = 我方在这片占优。
     */
    // 这一块在外面有 `!spectating()` 守卫——上帝模式 / 观战位进不来
    const seat = me() ?? state.current;
    const mine = fieldTwo(state, seat);
    const theirs = fieldTwo(state, seat === 'A' ? 'B' : 'A');
    const out = new Map<number, number>();
    for (const [k, c] of mine.cells) {
      if (!seenNow.has(k)) continue;
      const other = theirs.cells.get(k)?.momentum ?? 0;
      /* 不夹 −1~1（用户 20:34），照实给 */
      out.set(k, c.momentum - other);
    }
    if (out.size > 0) momentumView = out;
  }

  // 这一帧要抖谁、谁的血条要演残留：**只认上一个动作里真掉血的单位**
  const hpDrops = new Map(pendingDrops);
  pendingDrops.clear();
  const impacts = unitImpacts(state, hpDrops, lastStrikerId);
  lastStrikerId = null;

  if (objectivePin && objectivePin.state !== state) objectivePin = null;
  const boardUi: BoardUi = {
    boardZoom: boardViewport.zoom,
    selectedId: selectedUnitId(),
    reach,
    targets,
    aimTiles,
    skillThreatTiles, 
    siegeTargets: siege,
    selectedCityId: selection.kind === 'city' ? selection.id : null,
    placingEgg: !!hatch?.cells.length,
    placeable: hatch?.cells ?? computePlaceable(),
    // 框选：拖动中显示临时矩形，松手后显示提交的那一块
    marqueeTiles: godRectIndices(),
    // 搜索高亮（2026-12-24）：货架「搜场上单位」或物品增删「搜物品」命中的格子
    searchTiles: searchHighlightTiles(),
    threat,
    heat,
    // 扩展染的那一层（灵气浓度等）。只在视图打开时有值，且按视野裁过。
    // 可见集按**正在看的那张图**给：地球的索引在月球上不是一个位置
    ...projectBoardOverlays(state, me() ?? state.current, activeBoardId, view.visibleByBoard[activeBoardId] ?? [],
      boardViews.find((entry) => entry.id === activeBoardViewId())),
    heatFlash: heatFlashView,
    flashSeq: heatFlash?.seq ?? 0,
    /*
     * 调试层：每格的势头。只在我方有单位时算——没有"我"就没有"我占多少便宜"。
     * 用**选中的那个兵**当主体（它的血、攻、甲），这样"站哪好"就是在问它。
     * 没选中就用**我方第一个战斗兵**，免得什么都不选时整张图是空的。
     */
    momentum: momentumView,
    movePath: pendingMovePath ?? undefined,
    moveBudgetMs: pendingMovePath ? moveBudgetMs : undefined,
    incomeHints: reach.length && tactics ? tactics.incomeHints() : undefined,
    impacts,
    hpDrops,
    combat: pendingCombat?.view === view && pendingCombat.motion.board === activeBoardId ? pendingCombat.motion : undefined,
    volley: pendingVolley?.view === view && pendingVolley.motion.board === activeBoardId ? pendingVolley.motion : undefined,
    skillHint: pendingSkillFx?.view === view && pendingSkillFx.board === activeBoardId
      ? { board: pendingSkillFx.board, unitId: pendingSkillFx.unitId, skillId: pendingSkillFx.skillId, x: pendingSkillFx.x, y: pendingSkillFx.y }
      : undefined,
    // 地上的东西（水雷/地雷）要按"这是谁的视角"分实心/空心。
    // 上帝模式 `me()` 为 null → 占位用当前行动方（不是 'A'）
    me: me() ?? state.current,
    /*
     * 新手教程的圈和城里红框。走渲染参数而不是渲染完再贴 class：
     * 棋盘每帧重建、首帧还在 rAF 里，贴上去的那一下经常白贴（城市红框就是这么丢的）。
     */
    /*
     * 新手教程的圈 / 剧情卡片的圈，都走这一层（2026-12-05 步 3.8 合的）。
     * 两者不会同时出现：剧情卡是整屏遮罩，开卡的时候教程那套本来就在底下。
     */
    objectiveZones: activeBoardId === EARTH && state.config.level ? objectiveZones(state, me() ?? 'A') : undefined,
    ...(tutorial.tutorialOn() ? tutorialMarksOf()
      : activeBoardId === EARTH && objectivePin?.state === state
        ? { tutorialTiles: [objectivePin.index] } : {}),
  };
  /*
   * 画**当前这一张**图。
   *
   * `viewOnBoard` 给渲染层一份"替身视图"：宽高、格子、单位、城市都换成
   * 那张图的那一份（地球也走这条路——不裁的话月球上的兵会画到地球上）。
   * 没有别的图的东西时它原样返回，一个对象都不建。
   * 选中/可达/染色这类"图内坐标"在 boardUiFor 里按图过滤。
   */
  const scopedView = activeBoardView(view);
  const scopedUi = boardUiFor(boardUi, activeBoardId);

  pendingCombat = undefined;
  pendingVolley = undefined;
  pendingSkillFx = undefined;
  const wasAngled = boardEl.classList.contains('has-board-canvas');
  renderActiveBoard(boardEl, scopedView, scopedUi, boardRotation.camera, render,
    activeBoardId === EARTH ? terrainRelief : undefined);
  boardKeys.update(scopedView, scopedUi);
  const angled = boardEl.classList.contains('has-board-canvas');
  syncAngleControls();
  if (wasAngled !== angled) boardViewport.markBoardDirty();

  /*
   * 笔刷在手时，棋盘自己吃掉触摸手势。
   *
   * `.board-scroll` 在放大档是 `touch-action: pan-x pan-y`，手指一划就变成滚地图，
   * pointermove 直接被浏览器掐掉——拖动绘制在触摸设备上会"划一下就断"。
   * 这个 class 必须在**手势开始之前**就在，所以放在每帧渲染里维护，
   * 而不是等 pointerdown 再贴。
   */
  // 有笔刷 = 在摆东西（G5 后不再问"操控档"：有笔刷就只做落子）
  boardEl.classList.toggle(
    'brush-paint',
    state.config.godMode === true && !replay && godBrush.kind !== 'none',
  );
  // 路线只演一次：下一次重绘不该再播一遍
  pendingMovePath = null;
  syncMinimap(view);
  /* 2026-12-27：把还没分到美术的蜡像/雕像补上（建局时池还没好 / 老存档带上来的「蜡」字方块） */
  if (!replay) backfillContainmentArt(state);
  syncCampaignBriefing();
  syncCurrentMusic(view);

  // 强制模式的横幅。文字只在档位变了才写一次：每帧重写一遍是白干活，
  // 也会让读屏软件把同一句话反复念。
  if (boardOperation.forceMode && state.config.godMode !== true) {
    // 沙盒里点棋盘是"落子"，走的不是这条分支，横幅在那儿没有意义
    const text =
      boardOperation.forceMode === 'move'
        ? '强制移动：点可达格就走上去 · 再点按钮退出'
        : '强制攻击：点目标就开火（含身下那个）· 再点按钮退出';
    forceFlagEl.hidden = false;
    if (forceFlagEl.textContent !== text) forceFlagEl.textContent = text;
    if (forceFlagEl.dataset.mode !== boardOperation.forceMode) forceFlagEl.dataset.mode = boardOperation.forceMode;
  } else {
    forceFlagEl.hidden = true;
  }

  if (state.config.godMode === true && !replay) {
    /*
     * 上帝模式（2026-12-14 G4）：侧栏 ≠ 货架整块替换了。
     *
     * 以前这里 `renderGodShelf()` 直接 `sideEl.innerHTML = godShelfHtml(...)`，
     * 普通面板的卡片（card-seats / card-log / footer …）根本不在 DOM 里——
     * 右下角三颗按钮（阵营/战报/说明）点了全落空（见计划文档 §5）。
     * 现在照常 `renderPanel`，货架只是侧栏顶部标签页里的一个页签：
     * `panelContent` 按 `godTab` 决定画货架还是画普通卡片。
     *
     * 星图不用再特判：星图卡本来就是普通面板里的一张卡（`card 'star'`），
     * 切到「战场概览」时自然显示。
     */
    renderGodBar();
    keepSideScroll(() => renderPanel(sideEl, panelInput(view, hatch), footerEl));
  } else {
    // 离开沙盒（新对局 / 导入 / 切回普通局）：签名作废，下次进上帝模式不拿旧签名挡重绘
    godSig = '';
    keepSideScroll(() => renderPanel(sideEl, panelInput(view, hatch), footerEl));
    renderCommander();
  }

  // 换人了就"叮"一声：手机放在桌上等对手的人，靠这一声回神。
  // AI 之间互打不响（会变成每秒一声），观战也不响。
  if (
    !replay &&
    lastTurnPlayer !== null &&
    lastTurnPlayer !== state.current &&
    !state.winner &&
    !isAiSide(state, state.current) &&
    !spectating()
  ) {
    playChime(chimeVolume);
  }
  lastTurnPlayer = state.current;

  const statusPlayer = showBattleStatus() ? me() : null;
  const canUndo = statusPlayer !== null && (room ? roomCanUndo : undoStack.length > 0) && state.current === statusPlayer &&
    !state.winner && !state.config.commanderMode && !aiBusy() && !hasQuit(state, statusPlayer) &&
    (seatsOf(state).length <= 2 || !isEliminated(state, statusPlayer));
  const orders = commandRoster(view);
  updateBattleStatus(battleStatusEl, state, statusPlayer, canUndo, orders);
  /* 撤回按钮的 title 带上"还能撤几步"（2027-01-02 联机改成真栈后 roomUndoLeft 有用处了）：
   * 本机局是 undoStack 长度，联机局是服务端 canUndoCount。按钮没亮时标题照旧。 */
  {
    const undoBtn = battleStatusEl.querySelector<HTMLButtonElement>('[data-ref="battle-undo"]');
    if (undoBtn && canUndo) {
      const left = room ? roomUndoLeft : undoStack.length;
      const undoKey = getKeybinding('undo') ? `（${formatShortcut('undo')}）` : '';
      undoBtn.title = left > 1 ? `撤回一步，还能撤 ${left} 步${undoKey}` : `撤回一步，仅本回合${undoKey}`;
    }
  }
  const campaignLabel = campaignRuleName(state.config);
  const recoverySeat = campaignLabel && !state.winner && !replay && !spectating() && !state.showAll &&
    activeBoardId === EARTH ? me() : null;
  const recovery = recoverySeat && !isAiSide(state, recoverySeat)
    ? recoveryGuide.update(view, recoverySeat) : undefined;
  syncIdleUnitBadge(!!recovery, orders);
  const topbarChanged = updateTopbar(topbarEl, {
    fog: state.fog,
    blackout: hidesTerrainInFog(state.config.expansionIds),
    // 顶栏「第 N 回合」显示回合数（`round`，走完一圈 +1）；老存档没有 round 时按席位数反推
    round: state.round ?? Math.max(1, Math.ceil(state.turn / Math.max(1, seatsOf(state).length))),
    seats: seatsOf(state).length,
    campaign: !!campaignLabel,
    turn: state.turn,
    current: state.current,
    currentName: state.players[state.current].name,
    aiCurrent: isAiSide(state, state.current),
    timedControl: !!state.aiAutoTurns,
    aiLevelName: aiNameOf(state),
    // 上帝模式不走顶栏那套「暂停 AI / 速度」——它有自己工具栏里的速度与停止。
    // 收容物席（@statue 等）controller 是 ai，anyAiSide 会为真 → 顶栏那两颗按钮
    // 冒出来；点「暂停 AI」会 invalidateAiRun 把正在跑的「打到全灭」令牌抢走，
    // 循环半路退出、工具栏却还停在「正在走」。
    // 上帝模式里一律不显示这两颗（aiAny 只用来决定它们的可见性）。
    aiAny: state.config.godMode === true ? false : anyAiSide(state),
    paused: aiPaused,
    speedName: AI_SPEED_NAME[aiSpeed] ?? '快',
    roomCode: room?.code ?? null,
    waitingForPeer: room !== null && replay === null && state.current !== room.seat && !state.winner,
    roomStatus: roomStatus(),
    spectator: watching(),
    replay: replay !== null,
    limitedReplay: !!replaySeat,
    god: state.config.godMode === true,
    tutorial: tutorial.tutorialOn(),
    commander: state.config.commanderMode === true,
    commanderRunning: commanderRun !== null,
    /*
     * 上帝模式顶栏那颗「撤回」（2026-12-14 23:59 用户：按 B）。
     * 上帝模式没有"我方"，战斗状态条继续藏着（`showBattleStatus()` 的 `!godMode()` +
     * `me() === null` 两层）——只把撤回这颗单独放到顶栏：还能撤（undoStack 非空）、
     * 没分出胜负、AI 没在跑、也不是在替对面补一手的时候才亮。
     */
    canUndo:
      state.config.godMode === true &&
      undoStack.length > 0 &&
      !state.winner &&
      !godRunning &&
      !godPassing,
    /*
     * 第二课（地形和远程兵）不再写死顶栏文案：它的目标就是"保住弓手、消灭对方"，
     * `goalText` 已经会按玩家视角翻译（`winner: 'B', loser: 'A'` → "保住「我方弓手」，消灭对方"）。
     * 以前写死的那句"击退敌军 · 保住弓手"是配旧关卡「守住渡口」的，留着会和文案打架。
     *
     * 第三课仍然写死：它的目标 `cityHp <= 0 → B 赢` 翻出来是"守住城"，
     * 但玩家真正要记的是"别让补给城掉"——那句白话比翻出来的机械句好读。
     */
    /*
     * 2026-12-05：这里**不再写死任何一句**。
     *
     * 原来是 `lesson === 4 ? '击退敌军 · 守住补给城' : ...`。两次踩坑：
     *   ① 编号后移时忘了跟着改，第 3 关顶着第 4 关的目标跑；
     *   ② 第 4 关改版之后（「钱从哪来」+ goals 判"清光敌兵"），
     *      "守住补给城"这句话本身就不对了。
     *
     * 现在第 4 关自己声明了 `goals`（`assassinate`），`levelGoalLine`
     * 会把它翻成「目标：消灭对方全部兵力」——和这一关真正要做的事一致。
     * **写死的文案只在"翻出来的话不好读"时才值得加**，这一课不该有。
     */
    // 上帝模式没有关卡目标（也没有"我"）→ 占位用当前行动方
    ...levelGoalDisplay(state, me() ?? state.current),
    ...(campaignLabel ? {
      goalLine: campaignLabel,
      goalSummary: recovery ? '失城 · 查看对策' : campaignLabel,
      goalAlert: !!recovery,
      goalDetails: campaignLabel + '\n' + campaignRuleDetail(state.config),
    } : {}),
    objectivePoints: activeBoardId === EARTH && !room && !replay && me() === 'A'
      ? levelObjectivePoints(state, 'A').map(pt => pt.label + ' ' + gridLabel(pt.x, pt.y))
      : undefined,
  });
  recovery?.mount(topbarEl, !closeTitle && !starOpen && !campaignBriefingOverlay.isOpen() &&
    !document.querySelector('.modal-mask, .title-screen, .bc-mask, .handoff-mask, .context-tip, .tut-card'), locateObjective);
  syncMatchGuide();
  // 没有观察者就每帧量（老行为）；有就只在它标脏之后量。
  // 这一句从"每帧一次强制布局"变成"改窗口 / 换缩放 / 工具栏变高时一次"。
  // 第三个条件是那道对账单：档位换了但 DOM 没跟上，必须补量一次。
  const remeasure = boardViewport.needsFit;
  if (remeasure) {
    fitBoard();
    /*
     * 尺寸变了必须**重画棋盘位图**（2026-12-12 用户报的）。
     *
     * 原来这里只调 fitBoard()——它对普通 DOM 格子是对的（格子按百分比排，
     * 改布局尺寸就跟着走）。但斜俯视棋盘是**一张 canvas 位图**：
     * 尺寸一变，位图要么被拉伸模糊，要么被清空，看起来就是
     * 「滚轮缩放之后所有贴图全部消失，要旋转一下才重新画出来」
     * （旋转会触发一次真正的重绘，所以一转就恢复了）。
     *
     * markBoardDirty 是棋盘自己的"该重画了"信号，标上之后下一帧就会重绘。
     */
    boardViewport.markBoardDirty();
  }
  // 顶栏内容没动、尺寸也没动，"还能不能往两边滚"就不会变——那道判断要读
  // scrollWidth，是笔强制布局，不值得每帧付一遍。滚动本身另有 scroll 监听。
  if (topbarChanged || remeasure) syncTopbarScroll();

  // 聊天入口跟着房间走：进房间才出现，退出去就收起
  roomChat.renderChatDock();

  // 复盘条：只改数字，不重建节点（重建会把正在拖的滑块抽走）
  if (replay) {
    replayEl.hidden = false;
    syncReplayBar(replayEl, replayUiOf({
      replay, state, replayName,
      replayIndex: replayPlayback.index,
      replayPlaying: replayPlayback.playing,
      replaySpeed: replayPlayback.speed,
    }), replayPlayback.seeking);
  } else if (!replayEl.hidden) {
    replayEl.hidden = true;
  }

  /*
   * 打完了：**自动弹战报卡**（2026-12-06 改）。
   *
   * 用户原话：「每打完一关还要自己点生成战报卡然后点回到路线图太麻烦，
   * 感觉胜利的时候直接自动生成战报卡就行了。」
   *
   * 原来是"只 toast 提示、不自动弹"，理由是"自动弹会挡住最后一眼残局"。
   * 那个顾虑是真的，但**代价不对等**：
   *   · 不弹 → 玩家得自己找到右侧面板里那个按钮（很多人根本没找到），
   *     然后还要再点一次「回路线图」，两下都要找；
   *   · 弹了 → 最多挡一下残局，**关掉就看得到**，而且卡上直接有「回路线图」。
   *
   * 所以改成自动弹。用户定的是「全改了，自动弹出就行了」，主线关和自由对局都弹。
   *
   * 三个不弹的情况（都和「这是不是你自己刚打完的一局」有关）：
   *   · `replay !== null`：复盘别人的局，不是你的战果；
   *   · 教程局：教程有自己的收尾流程，再叠一张卡会打架；
   *   · **输了**：战报卡写的是"你这一局干了什么"，输了直接给复盘没意义。
   */
  if (state.winner && !settledNotified && !replay) {
    settledNotified = true;
    const result = battleResultTrack(state, musicSeat());
    if (result && !state.config.extractZoneId && !state.lootOwner) playSfx(result);
    /*
     * 通关记进度（2026-12-05 步 4）。
     *
     * **只记"我赢了"**：`state.winner === me()`。输了、平了、观战、复盘都不记——
     * 路线图要表达的是"你打过了这一关"，不是"你玩过这一关"。
     *
     * 只记**从路线图进来**的局：`nodeOfLevel` 找不到节点就说明这不是路线图上的关
     * （自由对局、示例关、玩家自制关），那种局没有"节点"可记。
     */
    /*
     * **带引导的局也要记**（2026-12-05 修）。
     *
     * 原来这里有 `!tutorial.tutorialOn()`，理由是"教程局有自己的收尾"。
     * 但现在新手四关全都带引导（`guide` 字段），这一条等于**把 2/3/4 关的
     * 进度全跳过了**——打通第 2 关，第 3 关永远不解锁。
     *
     * 引导只是"额外浮一层卡片"，不影响"这一关打完了"这件事。
     */
    if (replay === null && state.winner === me()) {
      recordChapterClear();
    }
    if (replay === null && !watching()) {
      const seat = me();
      const myLosses = seat ? (state.lossTally?.[seat] ?? 0) : 0;
      try {
        announceAchievements(noteMatchSettled(
          state,
          seat,
          myLosses,
          readProgress(localStorage),
          readRogueProgress(),
          localStorage,
        ));
      } catch { /* 存储不可用时忽略 */ }
    }
    /*
     * 自动弹战报卡。条件判断和置标志**放在同一个 if 里**，不提前算：
     * 提前算的话，"算出来 true 但没走到这一步"（比如以后有人在中间加了 early return）
     * 会让 `autoCardShown` 白白置成 true —— 那一整局就再也不会弹了。
     *
     * 2026-12-15 用户：「失败的时候也不会立刻弹出战报卡」→ **输了也弹**（原来只 `winner === me()`）。
     * 胜负都要给一张"这一局干了什么"的结算卡。主线关输了给「回路线图」（`chapterBack` 已放宽，见那边）。
     */
    if (
      state.winner !== null &&
      replay === null &&
      !tutorial.tutorialOn() &&
      !autoCardShown
    ) {
      autoCardShown = true;
      // 通关和存档照常立即落地。只推迟自动打开的战报，避免挡住最后一击。
      const tail = room ? 0 : Math.max(boardUi.combat?.durationMs ?? 0, boardUi.volley?.durationMs ?? 0);
      if (tail > 0) {
        const finished = state;
        autoCardTimer = window.setTimeout(() => {
          autoCardTimer = 0;
          if (state === finished && state.winner && !replay && !closeTitle && !tutorial.tutorialOn()) openBattleCardFlow();
        }, tail);
      } else {
        openBattleCardFlow();
      }
    }
  } else if (!replay && !state.winner) {
    // 换局 / 读档 / 撤销回到中局：标志要跟着回去，否则下一局打完了不再提示
    cancelAutoCard();
    settledNotified = false;
    autoCardShown = false;
  }

  /*
   * 新手教程的教练层。
   *
   * 放在 render 的最后：卡片要盖在已经画好的棋盘和面板上面，而且棋盘每帧重建，
   * 圈出来的格子也得每帧重挂一次。tutorial 自己判断"还是不是同一张卡片"，
   * 不会每帧新建节点（否则按钮会丢焦点、动画会闪）。
   */
  /*
   * 卡片被收起来时，右下角留一颗"叫回来"的小按钮（2026-12-05）。
   *
   * 用户："如果只能打开不能关掉就出问题了。"反过来也一样——
   * 能关掉却找不回来，玩家会以为教程丢了，而它其实还在后台跑着
   * （蓝方还在被它推着走）。
   */
  syncGuideRestoreChip();

  if (tutorial.tutorialOn()) {
    const before = tutorial.tutorialStep();
    tutorial.tutorialTick(state, selectedUnitId(), selection.kind === 'tile' ? selection : null);
    if (tutorial.tutorialLesson() && !replay && !room && !bootLesson) {
      if ((before === 'goal' || before === 'select') && tutorial.tutorialStep() === 'move') markTutorialSeen();
      checkpointLesson();
    }
    /*
     * 教程刚翻页：这一帧的棋盘还是按**上一步**的标记画的（圈在哪、框哪座城）。
     * 不补一帧的话，红框要等到玩家下一次点击才出现——"该打这座城了"却什么都没框。
     * 用 setTimeout 而不是直接递归，是为了不把 render 套进 render 里。
     */
    if (tutorial.tutorialOn() && tutorial.tutorialStep() !== before) {
      // 手机展开详情才能重建。只在结课翻页时收一次，给下一关按钮腾出位置。
      if (state.winner && tutorial.tutorialLesson()) sideDrawer.collapseDrawer();
      setTimeout(() => { if (tutorial.tutorialOn()) render(); }, 0);
    }
  }
  /*
   * 剧情卡片（2026-12-05 步 3.8）：战报里有没有"该弹还没弹"的 card。
   *
   * 放在 render 末尾而不是"事件执行完"那里，是因为触发点太多：
   * 走一步、结束回合、电脑走棋、事件刷兵之后都可能刚触发一条。
   * 每次 render 检查一次最省心（战报没变时只是一次长度和字段判断）。
   *
   * 复盘、观战、看别人存档时**不弹**：那些不是"我正在经历的剧情"。
   */
  if (!replay && !watching() && !closeTitle && !tutorial.tutorialOn() &&
      !campaignBriefingOverlay.isOpen()) maybeShowStoryCard();
  if (isBetaChannel()) notifyBetaDevtools();
}

/**
 * 「回路线图」该不该出现、点了做什么（2026-12-05 步 4）。
 *
 * ── 什么时候给 ──────────────────────────────────────────────────
 *
 * 三个条件同时成立：
 *   1. 这一局已经分出胜负（**赢了、输了都给**——2026-12-15 用户：「失败后的战报卡
 *      下面也没有胜利后的战报卡里面的那个"回路线图"按钮」）；
 *   2. 这一局打的是路线图上的关（`nodeOfLevel` 找得到）；
 *   3. 不在复盘 / 观战里。
 *
 * ── 点了之后 ────────────────────────────────────────────────────
 *
 * 打开开局面板、直接落在关卡页；**把这一局从"要先确认覆盖"的路径上摘掉**——
 * 玩家刚打完一局，下一件事就是看路线图，不该再问一遍"要替换当前对局吗"。
 *
 * 返回 `null` 就是不显示按钮。
 */
function chapterBack(): { label: string; go: () => void } | null {
  if (!state.winner) return null;
  if (replay !== null || watching()) return null;
  /*
   * 教程局里**卡片还开着**时不给（2026-12-05 用户报的："新手什么按钮都可能按，
   * 按到回路线图就要重新打了"）。
   *
   * 本来上面"赢了才给"这一条已经把大半挡住了，但教程有自己的收尾节奏：
   * 卡片还没走到最后一页时，玩家已经赢了——这时候冒出"回路线图"，
   * 点了会把还没看完的引导一起丢掉。
   *
   * ── 2026-12-05 补：卡片被收起时**要给** ─────────────────────────
   *
   * 用户报的："把卡片关掉之后打赢了，这时生成战报卡时下面就没有「回路线图」了。"
   *
   * 判 `tutorialOn()` 是不够的：收起卡片之后它仍然是 true（这是**故意的**——
   * 教程要在后台继续推蓝方走棋，见 `tutorialCollapse` 的注释）。
   * 可那时候屏幕上根本没有卡片，也就谈不上"点它会把引导丢掉"。
   *
   * 所以判据换成"卡片还开着吗"（`tutorialCollapsed()`）。
   */
  if (tutorial.tutorialCardOnScreen()) return null;
  const hit = nodeOfLevel(CHAPTERS, state.config.level?.id);
  if (!hit) return null;
  return {
    label: '回路线图',
    go: () => {
      /*
       * 走之前把教程收干净（2026-12-05）。
       *
       * 能走到这里说明玩家赢了、而且要么卡片已收起、要么根本没挂引导。
       * 收起状态的教程还在后台跑（推蓝方），离开这一局就该停掉——
       * 不然它会跟着进开局面板、甚至跟到下一局。
       */
      if (tutorial.tutorialOn()) tutorial.tutorialExit();
      newGameFlow('levels', hit.chapter.id);
    },
  };
}

/**
 * 这一关赢了之后点亮谁（2026-12-06）。
 *
 * **`next` 不写时的默认**：紧跟在本节点后面的那个节点。
 *
 * 这条默认和 `requiredNodes()` 是同一个推导的两面——
 * 那边说"我不写 requires，就等于上一个节点的 next"，
 * 这边说"上一个节点不写 next，就等于紧跟的这个"。
 * 两处必须一致，否则会出现"能点进去但打完不知道去哪"。
 *
 * （`main-1` 和教程四关都没写 `next`，全靠这条兜着。）
 */
function nextOfNode(chapter: Chapter, node: ChapterNode): string[] {
  if (node.next) return node.next;
  const i = chapter.nodes.indexOf(node);
  const nextNode = chapter.nodes[i + 1];
  return nextNode ? [nextNode.id] : [];
}

/**
 * 把"这一关通了"记进本机进度（2026-12-05 步 4）。
 *
 * ── 记什么 ──────────────────────────────────────────────────────
 *
 * 节点 id（`tut-1`）、通关时间、这一局打了多少回合。
 * **损失数现在记不了**：报告是终局快照，没有"累计损失"这个量，
 * 而现造一个统计量属于"为了显示一个数字改核心"。等真需要时再加。
 *
 * ── 什么时候不记 ────────────────────────────────────────────────
 *
 * · 不是从路线图进来的局（`nodeOfLevel` 找不到）——自由对局没有节点；
 * · 教程局（`tutorialOn()`）——它有自己的收尾，而且它的棋盘是"借来的"；
 * · 复盘 / 观战——那不是你在打。
 *
 * 这几个条件在调用处就判过了，这里只管写。
 */
let lastClearNewlyCleared = false;
let dismissedBriefingKey: string | null = null;

function campaignMeta(): BattleCardCampaignMeta | null {
  if (!state.winner || replay !== null || watching()) return null;
  const levelId = state.config.level?.id;
  if (!levelId) return null;
  const hit = nodeOfLevel(CHAPTERS, levelId);
  const briefing = briefingForLevel(levelId);
  if (!hit && !briefing) return null;
  const seat = me();
  const victory = seat !== null && state.winner === seat;
  const progressKey = hit ? hit.node.id : levelId;
  const side = !hit && briefing ? levelById(levelId) : null;
  const challenges = state.config.level?.musou ? levelById(levelId)?.challenges : side?.challenges;
  let stars: number | null = null;
  if ((hit && hit.chapter.kind !== 'tutorial') || side?.challenges?.length) {
    try {
      stars = earnedStarsOf(readProgress(localStorage), progressKey, challenges).size;
    } catch {
      stars = 0;
    }
  }
  // 第五章胜利结语是旁白，章末还内含车长或录音的原话。不要再套上指挥官台词和目标复述。
  const narration = victory && (levelId.startsWith('level:main-ch5-') || !!side?.side);
  const objective = narration ? undefined : openingObjective(state.config.level, seat ?? 'A');
  const theme = briefing?.theme ?? (hit?.chapter.id === 'musou' ? 'musou' : hit?.chapter.id === 'containment' ? 'containment' : 'bronze');
  return {
    chapterTitle: hit?.chapter.title ?? side?.chapter ?? '战役',
    levelNum: hit?.node.num,
    levelName: hit?.node.title ?? state.config.level?.name ?? levelId,
    victory,
    newlyCleared: victory && lastClearNewlyCleared,
    stars,
    commander: narration ? undefined : briefing?.commander ?? '前线指挥部',
    portraitSvg: portraitSvgOf(theme),
    epilogue: (!victory && levelId === 'level:main-ford' && seat === 'A' &&
      !state.units.some(u => u.owner === seat && u.type === 'archer' && u.hp > 0)
      ? '我方弓手已阵亡。即使歼灭敌军，也必须让弓手活下来。'
      : objective ? (victory ? '已达成 · ' : '本关目标 · ') + objective.replace(/。$/, '') + '。' : '') + (victory
      ? (briefing ? briefingVictoryLine(briefing, state.levelState?.fired) : '漂亮的一战！阵线已稳，整备之后继续推进。')
      : (briefing?.defeatLine ?? '胜败乃兵家常事，调整阵型与兵种配比再来一战。')),
  };
}

function announceAchievements(unlocked: readonly AchievementDef[]): void {
  if (!unlocked.length) return;
  showAchievementBanners(unlocked, () => {
    openCollectionModal({ host: document.body });
  });
}

function recordChapterClear(): void {
  const levelId = state.config.level?.id;
  if (!levelId) return;
  const hit = nodeOfLevel(CHAPTERS, levelId);
  const progressKey = hit ? hit.node.id : levelId;
  // 上帝模式没有"我"（me() 为 null）→ 关卡进度与它无关，直接退出
  const seat = me();
  if (!seat) return;
  const myLosses = state.lossTally?.[seat] ?? 0;
  // 无双旧存档仍能通关，困难星只认当前选关目录里的要求。
  const challenges = state.config.level?.musou ? levelById(levelId)?.challenges : undefined;
  const earned = earnedChallengeIds(state, seat).filter((id) => !challenges || challenges.some((c) => c.id === id));
  try {
    const before = readProgress(localStorage);
    lastClearNewlyCleared = !before[progressKey];
    const prevStars = earnedStarsOf(before, progressKey, challenges);
    const newlyLit = earned.filter((id) => !prevStars.has(id));
    const after = markCleared(before, progressKey, {
      /*
       * 2026-12-29 用户：关卡卡片上显示的「N 回合」统计的应该是**轮**（round，
       * 所有人都走过一遍才算一轮），不是 `turn`（每次行动 +1，两家局里会翻倍——
       * 卡片上看C-2 变成 83 回合就是这么来的）。
       * 老存档/个别局面没有 `round` 时，按席位数把行动序号折算成轮：
       * ceil(turn / 席位数)——和顶栏「第 N 回合」的兜底算法同一口径。
       */
      turns: state.round ?? Math.max(1, Math.ceil(state.turn / Math.max(1, seatsOf(state).length))),
      myLosses,
      earnedStars: earned,
      challenges,
    });
    if (after === before) return;
    writeProgress(localStorage, after);
    if (newlyLit.length > 0) {
      const totalStars = after[progressKey]?.stars?.length ?? newlyLit.length;
      const g = starGradeOf(newlyLit.length);
      const word = g === 'gold' ? '金星' : g === 'silver' ? '银星' : '铜星';
      toast(`困难挑战达成！新点亮 ${newlyLit.length} 颗${word}（本关 ${totalStars}/3 ★）`);
    }
  } catch {
    /*
     * 隐私模式下 localStorage 会抛。**不提示玩家**：进度记不上不是他做错了什么，
     * 弹一句"存不下来"只会让人以为这一关白打了。他自己也知道这盘赢了。
     */
  }
}

/**
 * 「下一关」该不该出现、点了做什么（2026-12-06）。
 *
 * ── 什么时候给 ──────────────────────────────────────────────────
 *
 * 三个条件：
 *   1. 赢了（和 `chapterBack` 一样）；
 *   2. 打完这一关**只点亮一个**下游节点；
 *   3. 不在复盘 / 观战里。
 *
 * ── 判据为什么是 `next` 而不是"算解锁" ────────────────────────
 *
 * 试过两版都是错的，别再来一次（详见函数里那段注释）：
 *   · 用**真实进度**算 → 重打已通关的关时，下游早就通了，算出来是空，
 *     按钮永远不出现（用户报的"没看到有下一关"就是这个）；
 *   · 用**上游关系**算 → 章首节点（没写 `requires`、永远 open）会混进来，
 *     打完 `main-7` 冒出一个"下一关：渡口"。
 *
 * `next` 是作者写的骨架，不受"玩家打到哪了"影响，天然没这两个毛病。
 * 唯一要补的是**不写 `next` 时的默认**（见 `nextOfNode`）。
 *
 * ── 为什么"点亮两个"就不给 ──────────────────────────────────────
 *
 * 用户原话：「如果有分支的话就没有这个按钮。」
 * 「下一关」这个词默认只有一条路。二选一的时候塞一个按钮，
 * 等于替玩家做决定——那一步该他自己挑。
 */
function chapterNext(): { label: string; go: () => void } | null {
  if (!state.winner || state.winner !== me()) return null;
  if (replay !== null || watching()) return null;
  if (tutorial.tutorialCardOnScreen()) return null;

  const hit = nodeOfLevel(CHAPTERS, state.config.level?.id);
  if (!hit) return null;
  const { chapter, node } = hit;

  /*
   * ── 判据：**先看 `node.next`，没有再推** ────────────────────────
   *
   * 绕了一大圈才想明白：章数据里 `next` **就是**"赢了点亮谁"。
   * `main-3` 写的就是 `['main-4','main-5']`（分叉），`main-4` 写的是 `['main-6']`。
   * 有作者写好的东西不用，非要去猜，是我把事情搞复杂了。
   *
   * 两个前提要先说清（这两条都是踩出来的）：
   *
   * ① **`next` 不写 ≠ 没有下游**。教程四关和 `main-1` 都没写 `next`，
   *    它们的下游靠 lint 那条"不写 `requires` 就取上一个节点的 `next`"推出来。
   *    所以不写时要补一次推导，不能直接当章末。
   *
   * ② **不能靠"算当前局面下哪些能点"**。想过两版都不行：
   *    · 用真实进度算 → 重打已通关的关时下游早通了，算出来是空，按钮不出现；
   *    · 用上游关系算 → 章首节点（没 requires、永远 open）会混进来，
   *      打完 `main-7` 冒出一个"下一关：渡口"。
   *    `next` 是**作者写的骨架**，不受"玩家打到哪了"影响，天然没这两个毛病。
   */
  const ids = nextOfNode(chapter, node);
  /* 恰好一个才给：0 个＝章末，≥2 个＝分叉（用户要的"有分支就不给"） */
  const downstream = ids
    .map((id) => chapter.nodes.find((n) => n.id === id))
    .filter((n): n is ChapterNode => !!n?.levelId);
  if (downstream.length !== 1) return null;
  const target = downstream[0]!;
  const targetLevel = allLevels().find((l) => l.id === target.levelId);
  if (!targetLevel) return null;

  return {
    label: '下一关',
    go: () => {
      if (tutorial.tutorialOn()) tutorial.tutorialExit();
      /*
       * **跳过开局面板**直接开——这正是这个按钮存在的理由：
       * 用户说"每打完一关还要自己点生成战报卡然后点回到路线图太麻烦"，
       * 那就别再让他走一遍"选关 → 简报 → 确定"。
       *
       * 配置照关卡自带的算（`applyLevelToConfig`），种子重新随机：
       * 每开一局都用同一个种子会让"重打"变成背谱。
       */
      launchMatch(applyLevelToConfig(state.config, targetLevel), randomSeed());
    },
  };
}


/**
 * 右下角那颗「教程」小按钮：卡片收起来时出现，点了把卡片叫回来。
 *
 * 只有**收起状态**才画。正常有卡片时它不占地方。
 */
let guideRestoreChip: HTMLElement | null = null;

function syncGuideRestoreChip(): void {
  if (typeof document === 'undefined') return;
  const want = tutorial.tutorialCollapsed();
  if (!want) {
    guideRestoreChip?.remove();
    guideRestoreChip = null;
    return;
  }
  if (guideRestoreChip?.isConnected) return;
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'guide-restore-chip';
  el.textContent = '教程';
  el.title = '把教学卡片叫回来';
  el.addEventListener('click', () => tutorial.tutorialReopen());
  document.body.appendChild(el);
  guideRestoreChip = el;
}

/**
 * 弹一张剧情卡（如果有没看过的话）。
 *
 * 一次只弹一张：多张同时触发时排队，关掉一张之后 `render()` 会挑出下一张。
 * 卡片本身不进 `GameState`，关掉之后只在本机记一笔"看过了"——
 * 所以刷新页面不会重复弹，换台机器会重看一遍（这是对的）。
 */
function maybeShowStoryCard(): void {
  if (storyCardOpen) return;
  if (typeof document === 'undefined') return;
  const card = nextUnseenCard(state);
  if (!card) return;
  storyCardOpen = card.key;
  presentStoryCard(card);
}

let storyCardOpen: string | null = null;

/**
 * 把剧情卡画出来。
 *
 * ── 2026-12-05：不再自己画一套，改走引导卡的壳 ─────────────────────
 *
 * 用户："整屏遮罩 + 居中大卡不好，直接去掉，不要挡死，但是能关闭是好的。
 *       然后把这两个东西合并成一个东西，不要一个'引导玩家提供信息'的目的
 *       有两套实现。"
 *
 * 以前这里是：整屏遮罩（`z-index:90`，拦掉所有点击）+ 居中大卡 + 唯一的「继续」。
 * 那套东西**挡死画面**，而且和引导卡各写一份 DOM、各写一份拖拽、各写一份样式，
 * 改一处必漏一处。
 *
 * 现在剧情卡就是一个"只有一步、没有判定条件"的引导：
 *   · 用同一个壳（可拖动、浮在底部、不挡棋盘）；
 *   · 关掉走 `tutorialCollapse()`（只收卡片，不影响别的东西）；
 *   · 圈格子交给引导已有的 `mark`。
 *
 * ── 为什么不挡死了 ──────────────────────────────────────────────
 *
 * 原来的理由是"剧情要人一定看见"。但那套设计有个代价：玩家**不能一边看一边下棋**。
 * 以后 `card` 会逐步替代 `say`（用户 2026-12-05 定），卡片会变多，
 * 每条都挡死屏幕就没法玩了。改成浮动卡片之后，"要不要停下来读"变成玩家自己的选择。
 */
function presentStoryCard(cardData: StoryCard): void {
  /*
   * 圈出来的格子：交给引导的 `mark`，它已经被 `render` 画在棋盘上了。
   * 不再自己维护 `storyCardMarks`——那是"两套实现"的一部分。
   */
  const oneStep: Array<{
    key: string;
    title: string;
    body: () => string;
    mark?: () => Array<{ x: number; y: number }>;
  }> = [{
    key: 'story',
    title: cardData.title ?? state.config.level?.name ?? '剧情',
    body: () => cardData.text,
    ...(cardData.highlight
      ? { mark: () => highlightTiles(state, cardData.highlight) }
      : {}),
  }];

  tutorial.tutorialStartWith({
    /*
     * 剧情卡上的动作不该改局面——它只是信息。
     * 但引导的 `apply` 是必需的（敌方回合要用），所以照常转发。
     */
    apply: (a) => { void dispatch(a); },
    /*
     * 退出：**只有这一条路才是"真退出"**（卡片关掉、记"看过"）。
     *
     * 注意这里和教程局的 `exit` 不一样：剧情卡不是"这一局是我的"，
     * 它只是一个浮层。退出的后果只有一个——别再弹它。
     */
    exit: () => {
      tutorial.tutorialExit();
      markCardSeen(cardData.key);
      storyCardOpen = null;
      render();
    },
    refresh: () => render(),
  }, oneStep, document.body, `story:${cardData.key}`);
  storyCardOpen = cardData.key;
  render();
}

const boardRotation = createBoardRotation({
  boardEl,
  boardWrapEl,
  boardScrollEl,
  angleHudEl,
  getBoardZoom: (): number => boardViewport.zoom,
  /*
   * **当前这张图**的宽高（2026-12-02）。
   *
   * 从前直接传 `state`——那是地球的宽高。切到月球时，旋转视角后
   * "把某个格子重新居中"的换算会按地球的尺寸算，画面会跳一下。
   */
  getBoardSize: () => boardOf(state, activeBoardId),
  boardCamera: () => boardCamera(),
  centerBoardCamera: (center) => centerBoardCamera(center),
  fitBoard: () => fitBoard(),
  markBoardDirty: () => boardViewport.markBoardDirty(),
  /*
   * main 这里写的是 `activeBoardId === EARTH`——只有地球允许斜俯视。
   * 我们这边（2026-12-02）已经把那道限制拆了：月球和空间站也能切、能转。
   * 所以这里只留教学关的判断（教学步骤是写死的，俯视会挡住要指的那格）。
   */
  allowProjection: () => tutorial.tutorialLesson() !== 1,
  clearCombatPreview,
  clearActionFeedback,
  render,
});
const { resetBoardAngle, rotateBoardAngle, syncAngleControls, toggleBoardAngle } = boardRotation;
/**
 * 当前在看哪张图。
 *
 * 地球之外由图在运行时创建（月球、空间站）。这个变量只决定"画哪一张"，
 * 不参与任何规则计算——规则层认的是单位/动作自带的 `board`。
 */
let activeBoardId: BoardId = EARTH;

/**
 * 星图覆盖层开着吗。**纯界面状态**：不进存档、不进回放，
 * 也不影响任何规则——关掉它跟重新打开页面看到的是同一局。
 */
let starOpen = false;
/** 星图上选中了哪个节点/航线。切图或关星图时清掉 */
let starSel: StarSelection | null = null;
/** 左下角地图列表的展开状态和渲染签名。 */
const boardList = { open: false, signature: '' };
const boardViewport = createBoardViewport({
  appEl,
  boardEl,
  boardLayoutEl,
  boardWrapEl,
  boardScrollEl,
  topbarEl,
  commanderEl,
  getState: () => state,
  getActiveBoardId: () => activeBoardId,
  getAngledCamera: () => boardRotation.camera,
  setActiveBoardId: (id) => { activeBoardId = id; },
  // 2026-12-04 步 3b：读档恢复相机时，目标图可能是懒创建的（还没建）
  ensureBoard: (id) => { ensureBoardBuilt(state, id); },
  resetBoardView: () => {
    activeBoardId = EARTH;
    boardList.open = false;
    boardList.signature = '';
  },
  syncTopbarScroll,
  spectating,
  me,
  render,
});
const tacticalMinimap = createTacticalMinimap(boardWrapEl, (tx, ty, dragging) => {
  boardViewport.focusTile(tx, ty, {
    ensureZoom: !dragging,
    smooth: !dragging && uiMotionAllowed(boardEl),
  });
  syncMinimap(viewNow());
});

const campaignBriefingOverlay = createCampaignBriefingOverlay(boardWrapEl);
let shownBriefingKey: string | null = null;

function syncCampaignBriefing(): void {
  const levelId = state.config.level?.id;
  const briefing = briefingForLevel(levelId);
  const key = briefing && levelId ? `${levelId}:${state.seed}` : null;
  const shouldShow = Boolean(
    briefing &&
      key &&
      !matchTouched &&
      !tutorial.tutorialOn() &&
      state.turn <= 1 &&
      !state.winner &&
      !replay &&
      !watching() &&
      !starOpen &&
      !document.querySelector('.title-screen, .modal-mask') &&
      dismissedBriefingKey !== key,
  );
  if (!shouldShow) {
    if (campaignBriefingOverlay.isOpen()) campaignBriefingOverlay.hide(true);
    shownBriefingKey = null;
    return;
  }
  if (shownBriefingKey === key && campaignBriefingOverlay.isOpen()) return;
  shownBriefingKey = key;
  const levelName = state.config.level?.name ?? levelId!;
  campaignBriefingOverlay.show(briefing!, levelName, () => {
    dismissedBriefingKey = key;
    shownBriefingKey = null;
    render();
  });
}

let lastMinimapView: PlayerView | null = null;
function syncMinimap(view: PlayerView): void {
  lastMinimapView = view;
  const hidden = starOpen || Boolean(document.querySelector('.title-screen'));
  tacticalMinimap.update({
    view,
    boardId: activeBoardId,
    objectiveZones: activeBoardId === EARTH && state.config.level ? objectiveZones(state, me() ?? 'A') : undefined,
    selectedUnitId: selectedUnitId(),
    viewport: boardViewport.viewportRect(),
    detailsOpen: !['idle', 'closed'].includes(drawerEl.dataset.context ?? 'idle'),
    hidden,
  });
}

let minimapScrollRaf = 0;
boardScrollEl.addEventListener(
  'scroll',
  () => {
    if (!tacticalMinimap.isVisible() || tacticalMinimap.isCollapsed() || !lastMinimapView) return;
    if (minimapScrollRaf) return;
    minimapScrollRaf = window.requestAnimationFrame(() => {
      minimapScrollRaf = 0;
      if (lastMinimapView) syncMinimap(lastMinimapView);
    });
  },
  { passive: true },
);
const {
  boardCamera, centerBoardCamera, fitBoard, focusOpeningCamera, renderWithCamera,
  resetZoom, setZoom, watchBoardResize, nextWheelZoom, zoomStep,
} = boardViewport;

function rememberMatchCamera(): void {
  if ((room && roomRevision < 0) || (!hasRealSave && !room) || replay || tutorial.tutorialOn() || watching() ||
      document.querySelector('.title-screen') || boardEl.offsetWidth === 0) return;
  saveMatchCamera(state, boardCamera());
}

function syncBoardList(view: PlayerView): void {
  if (!hasBoard(state, activeBoardId)) activeBoardId = EARTH;
  const inReplay = replay !== null;
  renderBoardList(boardListEl, boardList, {
    state,
    view,
    activeBoardId,
    viewer: inReplay || spectating() ? null : me(),
    readyByBoard: commandRoster(view)?.counts ?? new Map(),
    replay: inReplay,
    devAdd: godMode() && !inReplay,
    spaceWar: hasSpaceWar(),
  });
}

/**
 * 切到另一张图。
 *
 * 只换"渲染的是哪张图"和相机，规则一行不动——单位、视野、动作各自带着
 * 自己的 `board`，切图不影响它们。
 */
function switchBoard(id: BoardId): void {
  /*
   * 2026-12-04 步 3：切过去之前**先把图建出来**。
   *
   * 懒创建之后，地图列表里可能列着一张还没建的图（按声明列的）。
   * 不建就切过去的话，`boardOf` 会退回地球——玩家看到"标题写着月球、
   * 画的是地球"，比崩溃还难查。所以这里是"显式建"的入口之一。
   *
   * 别的方式（在 `boardOf` 里读一下就建）不行：那会让存档、回放、
   * AI 搜索这些"读状态"的地方产生副作用。
   */
  ensureBoardBuilt(state, id);
  if (id === activeBoardId || !hasBoard(state, id)) return;
  clearCombatPreview();
  clearActionFeedback();
  // 走之前把相机存下来
  boardViewport.rememberBoardCamera();

  activeBoardId = id;
  /*
   * 选中、待放技能、待选落点全部清掉。
   *
   * 它们记的是**地球**的格坐标；原样带到 7×7 的空间站上，要么越界，
   * 要么指向完全无关的格子。清掉是最不容易出错的做法——重新点一下就是了。
   */
  selection = { kind: 'none' };
  pendingMovePath = null;
  clearBoardTargeting(boardOperation);
  clearBoardHighlights();
  /*
   * 切图**不动** `boardList.open`：玩家要"保持展开/关闭状态"。
   * 以前这里强制收起，于是"点完一座站想再点另一座"要重新展开一次——
   * 而这个列表本来就是连着点的地方。
   */
  // 星图盖着的时候切了图：把覆盖层收掉，否则新图上还压着一层旧星图
  starOpen = false;
  starSel = null;

  boardViewport.restoreBoardCamera(id);
}

/**
 * 上帝模式里的「＋ 月球」：把月球图**按声明建出来**，然后切过去。
 *
 * 2026-12-04 步 5：以前这里直接调 `createMoonBoard(earthW(state), state.seed)`
 * 手写造图，**绕开了声明机制**——改 `MOON_PLANET`（换尺寸比例、换属性）时
 * 这个按钮不会跟着改，而且很难发现。
 *
 * 现在统一走 `ensureBoardBuilt`：和"切图""投送到达"是同一个入口。
 * 图怎么造、多大、什么属性，全由声明决定。
 */
function addMoonBoard(): void {
  if (!godMode() || replay) return;
  /*
   * 星图可能还没建（这局没开太空包时，声明也不存在 → 建不出来）。
   * 先补星图，它才有地方挂月球节点。
   */
  ensureStarmap(state);
  if (!ensureBoardBuilt(state, 'moon')) {
    // 建不出来（没开带月球的包）就什么都别做，列表里也不会有那个按钮
    if (!state.boards?.moon) return;
  }
  cachedView = null;
  // 迷雾记忆按图刷新一次，切过去不会满屏"未探明"
  refreshMemory(state);
  switchBoard('moon');
}
/* 2026-12-25：「＋ 月球」按钮从地图列表挪到了「上帝模式 → 世界修改 → 地图管理」
 * （见上面的 `case 'god-map-add'` + `godBoardAddablesForUi`）；`addMoonBoard` 暂时留着
 * 给老的热键/别的调用方，别再往界面挂新按钮到这里。 */
void addMoonBoard;

/**
 * 把"整局"的高亮缩到这张图（纯换算，实现在 ui/board-scope.ts，可被测试直接调）。
 *
 * 以前这段对非地球图**无条件清空** `targets` 等字段，于是月面上选中单位后
 * 一个可攻击格都不亮、点也点不动——看着像"月面不能打"，其实是界面把数据扔了。
 */
function boardUiFor(ui: BoardUi, id: BoardId): BoardUi {
  return scopeBoardUi(ui, id, state.units);
}

boardListEl.addEventListener('click', (e) => {
  const el = (e.target as HTMLElement).closest<HTMLElement>('[data-act],[data-board]');
  if (!el) return;
  const act = el.dataset.act;
  if (act === 'bl-toggle') {
    boardList.open = !boardList.open;
    syncBoardList(viewNow());
    return;
  }
  if (act === 'bl-add') {
    addMoonBoard();
    return;
  }
  const id = el.dataset.board;
  if (id) switchBoard(id);
});

/**
 * 顶栏还有没有"藏起来的部分"，用两侧的阴影提示。
 *
 * 滚动条本身很细、移动端干脆不显示，所以必须有个额外信号告诉人"右边还有按钮"。
 */
function syncTopbarScroll(): void {
  const canLeft = topbarEl.scrollLeft > 2;
  const canRight = topbarEl.scrollWidth - topbarEl.scrollLeft - topbarEl.clientWidth > 2;
  topbarEl.classList.toggle('can-scroll-left', canLeft);
  topbarEl.classList.toggle('can-scroll-right', canRight);
}
function selectionReach(): number[] {
  const { state: visible } = viewNow();
  return boardTactics(visible, selectedUnit(visible), activeBoardId)?.reach ?? [];
}

/**
 * 这一方（的部队）现在归不归玩家指挥。
 *
 * 正常对局 = `me()`；**全图视角**（上帝模式 / 观战位）没有"我"，能动的
 * 是**当前行动方**——和下面 `refreshSelection` 的 `spectating()` 分支
 * （地球）同一个口径。2026-12-14 G5：非地球分支以前只认 `me()`，
 * 上帝模式里 `me()` 是 null → 月球上选中的兵没有可达格、点空地也不走。
 */
function commandsSide(owner: PlayerId): boolean {
  return noSeat() ? owner === state.current : owner === me();
}

/** 根据当前选中单位重算可达、可攻击、可攻城集合 */
function refreshSelection(): void {
  /*
   * 别的图还没有动作系统：可达格、攻击目标、技能落点全是**地球**坐标算出来的，
   * 在月球上算一遍只会把地球那套高亮带过去（它们最终也会被 boardUiFor 清掉）。
   * 直接清空，省一次错误的寻路。
   */
  if (activeBoardId !== EARTH && !boardOperation.pendingSkill) {
    /*
     * 别的图也能走（第 8 步起的月面行动）：可达格由 `reachableTiles` 按
     * 单位所在的图算，索引也是那张图的索引，和渲染层对得上。
     *
     * 攻击、攻城、技能选点仍然只在地球：它们的射程、溅射、地形掩护全按
     * `state` 结算，月面战斗是「太空战争」那一包的事。
     */
    reach = [];
    targets = [];
    siege = [];
    aimTiles = [];
    skillThreatTiles = [];
    const unit = selectedUnit(state);
    if (unit && commandsSide(unit.owner) && boardIdOf(unit) === activeBoardId && !unit.acted) {
      reach = selectionReach();
    }
    if ((boardOperation.forceMode === 'move' && reach.length === 0) || boardOperation.forceMode === 'attack') {
      boardOperation.forceMode = null;
    }
    return;
  }

  if (boardOperation.pendingSkill) {
    reach = [];
    targets = [];
    siege = [];
    aimTiles = []; 
    skillThreatTiles = [];
    boardOperation.skillAimKey = '';

    const caster = state.units.find(u => u.id === boardOperation.pendingSkill?.unitId);
    const skillId = boardOperation.pendingSkill.skillId;
    // C-5：预览器按技能 id 查（以前也是 id，现在走声明表）
    const previewer = skillDeclOf(skillId)?.preview;

    if (caster) {
      /*
       * 全图选点（传送阵「挪移」）：**不**逐格高亮。
       *
       * `.tile.aim` 是把整格铺成红色斜纹的样式，给"四选一方向"用的；
       * 一千个格子全点亮会变成一片红海，什么也看不清。所以这里只清空高亮，
       * 落点范围改由鼠标悬停时现算（见 boardEl 上的 skillAimPreview）。
       */
      if (boardOperation.pendingSkill.targeting === 'point') {
        /*
         * 先点亮**可落点的范围圈**。
         *
         * 两条来源，谁有就用谁：
         *   1. 技能登记过"合法落点"（声明里的 `targets`，陨卵就是这种）——
         *      直接把它给的那一片点亮。这是玩家判断"9 格边界在哪"的唯一线索。
         *      2026-11-09 我合 main.ts 时以为这张表没人读，整段删了，
         *      结果陨卵在界面上没有射程圈；这次连"点空地也能放"一起补回来。
         *   2. 没登记的（掌心雷、传送阵这类）——拿"落点 = 自己脚下"问一次预览器：
         *      以自己为圆心的射程圈立刻就有；传送阵在落点=自己时返回空，保持不亮。
         *
         * 点亮只影响观感：选点型的点击判定不查 `aimTiles`（见 skill-aim.ts），
         * 所以"圈外的格子点了会失败"这件事仍然由规则层给说法。
         */
        const skillDef = activeSkillsOf(state, caster).find((k) => k.def.id === skillId)?.def;
        /* C-5：可选格按技能 id 查（这里传 skillDef.castEffect 是因为……见下） */
        const cellsOf = skillDef ? skillDeclOf(skillDef.id)?.targets : undefined;
        if (cellsOf && skillDef) {
          /*
           * 选点格按**技能自己声明的那张图**：缺省是施法者所在的图，
           * 遥感模块这类跨图技能会明确指定"脚下那颗星球表面"。
           * 格号不通用（地球 20 宽的 i=45 和月球 9 宽的 i=45 不是一个位置）。
           */
          const res = cellsOf({ state, board: boardIdOf(caster), self: caster, skill: skillDef }, abilityApi);
          const cells = Array.isArray(res) ? res : res.cells;
          const board = Array.isArray(res) ? boardIdOf(caster) : (res.board ?? boardIdOf(caster));
          for (const p of cells) aimTiles.push(idxOn(state, board, p.x, p.y));
        } else if (previewer && caster) {
          skillThreatTiles = previewer({
            state,
            board: boardIdOf(caster),
            self: caster,
            target: { x: caster.x, y: caster.y },
          });
        }
        return;
      }

      // 方向型：四周四个方向作为点击热区（这符合战棋习惯）
      const dirs = [[0, -1], [0, 1], [-1, 0], [1, 0]];
      const threatSet = new Set<number>();

      for (const [dx, dy] of dirs) {
        const aimX = caster.x + dx;
        const aimY = caster.y + dy;
        
        if (aimX >= 0 && aimY >= 0 && aimX < earthW(state) && aimY < earthH(state)) {
          aimTiles.push(aimY * earthW(state) + aimX);

          // 2. 如果有预览器，就问一下这个方向会打到哪
          if (previewer) {
            const cells = previewer({
              state,
              board: boardIdOf(caster),
              self: caster,
              target: { x: aimX, y: aimY },
            });
            for (const cell of cells) {
              // 把自己脚下和起点的 aim 格剔除
              if (cell !== caster.y * earthW(state) + caster.x && !aimTiles.includes(cell)) {
                threatSet.add(cell);
              }
            }
          }
        }
      }
      skillThreatTiles = Array.from(threatSet);
    }
    return;
  }
  aimTiles = [];
  skillThreatTiles = [];
  if (!selectedUnitId()) {
    reach = [];
    targets = [];
    siege = [];
    boardOperation.forceMode = null;
    return;
  }
  const unit = selectedUnit(state);
  if (!unit) {
    selection = { kind: 'none' };
    reach = [];
    targets = [];
    siege = [];
    boardOperation.forceMode = null;
    return;
  }
  // 观战：只画**当前行动方**这一边的范围。
  //
  // 按归属画不行——观战位的 me() 固定是 A，轮到 B 时整盘一片空白；
  // 两边都画也不行——两堆高亮叠在一起，看不出这一步到底谁有威胁。
  // 观战看的是"这一步它能打到哪"，那就只画这一步的主人。
  if (noSeat()) {
    if (unit.owner !== state.current || unit.acted || state.winner) {
      reach = [];
      targets = [];
      siege = [];
      return;
    }
  } else if (unit.owner !== me() || watching()) {
    reach = [];
    targets = [];
    siege = [];
    boardOperation.forceMode = null;
    return;
  }
  reach = selectionReach();
  const sight = viewNow().confirmedTargets ?? 'cell';
  targets = canAttack(unit) ? attackableTargets(state, unit, sight).map((t) => t.id) : [];
  siege = canAttack(unit) ? siegeTargets(state, unit, sight).map((c) => c.id) : [];
  if (noSeat()) return;
  if (boardOperation.forceMode === 'move' && reach.length === 0) {
    boardOperation.forceMode = null;
  } else if (boardOperation.forceMode === 'attack' && !canAttack(unit)) {
    boardOperation.forceMode = null;
  }
}

function clearBoardHighlights(): void {
  reach = [];
  targets = [];
  siege = [];
  aimTiles = [];
  skillThreatTiles = [];
}

function clearSelectionActions(): void {
  clearCombatPreview();
  boardOperation.combatInspectMode = false;
  boardOperation.forceMode = null;
  boardOperation.pickState = null;
  clearBoardTargeting(boardOperation);
  clearBoardHighlights();
}

function clearSelection(): void {
  clearSelectionActions();
  recruitQuery = '';
  // 招募的扩展包和时代筛选随玩家设置保留。
  selection = { kind: 'none' };
  sideDrawer.closeDesktopDock();
}

/** 玩家当前可以直接点地球格孵化。选址、笔刷或已明确选中的技能先照原指令处理。 */
function choosingEgg(): boolean {
  if (state.pendingEgg?.owner !== state.current || activeBoardId !== EARTH || replay || watching()) return false;
  if (boardOperation.spawnPlan || boardOperation.buildPlan || boardOperation.loadPlan || boardOperation.unloadPlan ||
      boardOperation.pendingSkill || boardOperation.pendingDevice || boardOperation.forceMode) return false;
  return godMode() ? godMyTurn() && godBrush.kind === 'none' : myTurn() && !aiBusy();
}

/** 建造者周围哪些空格可以盖东西（桥是唯一能盖在水上的） */
function computePlaceable(): number[] {
  // 上帝模式：只有"摆城"需要提前点亮格子（2×2 的角放哪儿是有讲究的，
  // 光靠点错再弹提示得试上十几次）。摆兵不点亮——整张图大半都能放，
  // 亮起来只是把棋盘糊成一片橙的。
  if (state.config.godMode === true) return godCitySpots();

  // 水军选下水点：把能下水的几格点亮，点哪格就从哪格出。
  // 放在最前面——它是个"已经上膛"的操作，别的选择都该让位。
  if (boardOperation.spawnPlan) return boardOperation.spawnPlan.cells;

  // 下船选址复用同一层高亮（橙格 = 点这里）。两件事不会同时进行：
  // 一条船在等卸货时，不可能另有一个建造单位在选址。
  if (boardOperation.unloadPlan) {
    const ferry = state.units.find((u) => u.id === boardOperation.unloadPlan?.unitId);
    if (!ferry) return [];
    /*
     * 高亮按**选中的那一个人**算（2026-12-02）：不同单位占地不同，
     * 2×2 的兵和一格的小兵能站的地方本来就不一样。
     *
     * 2026-12-03 合并 main：main 把这段抽成了 `unloadSiteIndices`，
     * 但它是"任一乘客能站就算"。所以给它加了个可选的 `cargo` 参数——
     * 传了人就只按那个人算，不传就是 main 原来的口径。
     */
    const one = ferry.cargo?.find((c) => c.id === boardOperation.unloadPlan?.cargoId);
    return unloadSiteIndices(viewNow().state, ferry, one);
  }

  if (!boardOperation.buildPlan) return [];
  const builder = state.units.find((u) => u.id === boardOperation.buildPlan?.unitId);
  if (!builder) return [];
  const def = state.unitTypes[boardOperation.buildPlan.type];
  if (!def) return [];

  return buildSiteIndices(state, def, builder);
}

/**
 * 当前这一方"看得见"的状态。
 *
 * 点击判定也要走它：直接读 state 会点到视野外的敌方单位（本地还看不见，
 * 但控制台里能查到），既不安全也不符合"只渲染 playerView"的约定。
 */
let cachedView: {
  source: GameState;
  viewer: PlayerId;
  reveal: boolean;
  fog: boolean;
  visibility: typeof roomVisibility;
  view: PlayerView;
  boards: Map<BoardId, PlayerView>;
} | null = null;

function viewNow(): PlayerView {
  /*
   * `viewer` 在上帝模式 / 观战位**没有"我的一方"**（`me()` 返回 null）——
   * 但 `playerView` 要一个 seat 来算可见格。这时的正确口径是：
   *   · 上帝模式 / 观战位：`reveal=true`（spectating()），`playerView` 里
   *     reveal 直接给全图（`allTilesOn`），所以传哪个 seat 都不影响结果；
   *   · 占位用**当前行动方**（用户 2026-12-14 19:38：不是 'A'）。
   * 真正按某一方视野看（G7 的"看谁的雾"）时，viewer 会换成那一方——
   * 那是后话，这里先把 null 兜住。
   */
  // 上帝模式「看谁的视野」选到某一方 → viewer 换成那一方（雾按它算，G7）
  const viewer = replay ? (replaySeat ?? 'A') : godFogSeat() ?? me() ?? state.current;
  const reveal = replay ? !replaySeat : spectating() || state.showAll === true;
  const visibility = replay ? undefined : roomVisibility;
  if (cachedView?.source === state && cachedView.viewer === viewer && cachedView.reveal === reveal &&
      cachedView.fog === state.fog && cachedView.visibility === visibility) return cachedView.view;
  const projected = playerView(state, viewer, reveal, false, visibility);
  const view = replaySeat ? { ...projected, state: battleIntel(projected, replaySeat) } : projected;
  cachedView = { source: state, viewer, reveal, fog: state.fog, visibility, view, boards: new Map() };
  return view;
}

function activeBoardView(view: PlayerView): PlayerView {
  if (cachedView?.view !== view) return viewOnBoard(view, activeBoardId);
  const boards = cachedView.boards;
  let scoped = boards.get(activeBoardId);
  if (!scoped) {
    scoped = viewOnBoard(view, activeBoardId);
    boards.set(activeBoardId, scoped);
  }
  return scoped;
}

/**
 * 选中自己的产兵建筑（军营 / 宗门大殿……）：和普通选中一样，但默认页签落在「动作」页
 *（产兵列表、扩展包/时代筛选、搜索都在动作页）。
 */
function opensActionTab(u: Unit): boolean {
  return u.owner === me() && !godMode() && (isProducer(utype(state, u.type))
    || hasGateAbility(state, u, ASCEND) || hasGateAbility(state, u, SEND));
}
function selectCampDefault(u: Unit): void {
  selectUnit(u);
  recruitQuery = '';
  unitTab = 'action';
  unitTabFor = u.id;
  render();
}

function selectUnit(u: Unit): void {
  const changed = selectedUnitId() !== u.id;
  if (changed) {
    sideEl.scrollTop = 0;
    playSfx('ui-select');
  }
  clearCombatPreview();
  boardOperation.combatInspectMode = false;
  sideDrawer.closeDesktopDock();
  boardOperation.buildPlan = null;
  boardOperation.loadPlan = null;
  boardOperation.unloadPlan = null;
  selection = { kind: 'unit', id: u.id };
  refreshSelection();
  render();
}

function selectCity(cityId: string): void {
  // 换了城就把搜索词清掉：上一座城搜的「龙」，套到下一座城上只会显示「没有匹配」。
  // 同一座城里连着买不清——连买三个弓手不该每次重新打字。
  if (selection.kind !== 'city' || selection.id !== cityId) {
    sideEl.scrollTop = 0;
    recruitQuery = '';
    playSfx('ui-panel');
  }
  sideDrawer.closeDesktopDock();
  boardOperation.buildPlan = null;
  boardOperation.spawnPlan = null;
  boardOperation.loadPlan = null;
  boardOperation.unloadPlan = null;
  reach = [];
  targets = [];
  siege = [];
  selection = { kind: 'city', id: cityId };
  render();
}

/* ===========================================================================
 * 选卡（BP）：开局那一段的用户操作
 *
 * 它不走 dispatch()，因为 dispatch 的整套前提都是"轮到 state.current 走棋"：
 * 选卡期间 current 一直是 A（棋盘还没开始），而禁用是双方同时进行的。
 * 所以这里单开一条通道，把 actor 显式传进 applyAction。
 * ======================================================================== */

/** 本地设备现在替哪一方操作（热座会换手；对 AI 时固定在人类那一方） */
let draftSeat: PlayerId = 'A';
/** 上一次画出来的选卡快照，用来避免每帧重建整块遮罩 */
let draftSig = '';
/** 是否已经排了一次 AI 选卡（防止每帧都排） */
let draftAiPending = false;
/** 正在往云端提交一步 BP：期间不接受新的点击（避免同一手上交两次） */
/** 对面是否已经入座（选卡 lobby 要显示"等待对方加入"） */
let peerSeated = false;

/** 本机现在替哪一方操作：联机以房间席位为准，热座看座位交接 */
function draftActor(): PlayerId {
  return room && !room.spectator ? room.seat : draftSeat;
}

function draftIsAi(side: PlayerId): boolean {
  return isAiSide(state, side);
}

/**
 * 座位交接。
 *
 * 禁用改成轮流之后（2026-11-07），两段的判据其实是同一个了：
 * **轮到谁，设备就跟着谁**。禁用期不再有"我交完就把设备交出去"这一步模糊操作
 * ——只要 `banTurn` 不是我，设备就该在对面的手上。
 */
function syncDraftSeat(): void {
  const view = draftView(state);
  if (!view || view.phase === 'done') return;
  // 联机：设备只代表自己那个席位，不跟着 order 换手
  if (room) {
    if (!room.spectator) draftSeat = room.seat;
    return;
  }
  if (view.phase === 'pick' && view.toAct && !draftIsAi(view.toAct)) {
    draftSeat = view.toAct;
    return;
  }
  if (view.phase === 'ban' && view.banTurn && !draftIsAi(view.banTurn)) {
    draftSeat = view.banTurn;
  }
}

function dispatchDraft(action: Action, actor: PlayerId): boolean {
  if (room) return sendOnlineAction(action);
  const result = applyAction(state, action, actor);
  if (!result.ok) {
    toast(result.reason);
    return false;
  }
  state = result.state;
  persistMatch();
  if (state.draft?.phase === 'done') {
    afterDraft();
  } else {
    render();
  }
  return true;
}

/** 选卡打完：把方向盘交回正常对局 */
function afterDraft(): void {
  draftSig = '';
  draftEl.hidden = true;
  render();
  if (state.draft?.skipped) {
    toast('已跳过选卡：这一局用全部兵种开打');
  } else {
    const names = (side: PlayerId) =>
      (state.draft?.picks[side] ?? []).map((id) => state.unitTypes[id]?.name ?? id).join('、');
    toast(`选卡完成 · 甲方：${names('A')} ／ 乙方：${names('B')}`);
  }
  if (isAiSide(state, state.current)) void runAiLoop();
}

/** 画（或收起）遮罩。每次 render 都会问一次，但只有内容变了才重建 DOM */
function renderDraft(): void {
  /*
   * 复盘期间一律不铺选卡遮罩。
   *
   * 报告里的选卡名单没存（见 replay-file 的说明），重建出来的 `state.draft`
   * 大概率停在"等待开局/禁用"——那层遮罩会盖在**回放**上面，还带着倒计时和
   * 「开始选卡」按钮，看上去像这一局在等你选卡。回放里没有这一屏。
   */
  if (replay || !draftInProgress(state)) {
    if (!draftEl.hidden) draftEl.hidden = true;
    draftSig = '';
    stopDraftTicker();
    return;
  }
  startDraftTicker();
  draftEl.hidden = false;
  syncDraftSeat();
  const view = draftView(state)!;
  const sig = [
    view.phase,
    view.step,
    view.a.bans.join(','),
    view.b.bans.join(','),
    view.a.picks.join(','),
    view.b.picks.join(','),
    draftSeat,
    view.remaining.length,
    room?.code ?? '',
    peerSeated ? '1' : '0',
  ].join('|');
  if (sig !== draftSig) {
    draftSig = sig;
    // 重画之后旧卡片已经不在文档里，浮层再留着就是一片错位的信息
    hideHoverTip();
    draftEl.innerHTML = draftScreenHtml(state, {
      seat: draftSeat,
      now: Date.now(),
      isAi: draftIsAi,
      room: room
        ? { code: room.code, link: inviteLink(room.code), peerSeated }
        : null,
      // 倒计时取"本机看到这一轮之后剩下的秒数"和房间那份的小者：
      // 房间那份可能是别人的钟写的，早就不作数了
      secondsCap: draftLocalSecondsLeft(Date.now()),
    });
    // AI 的那一手：晚半秒再动，让它看起来像在挑，而不是"你点完它就位"
    scheduleDraftAi();
  }
  paintDraftTimer(draftEl, state, Date.now(), draftLocalSecondsLeft(Date.now()));
}

/**
 * 倒计时与超时兜底。
 *
 * 只在选卡期间跑，选完就停：一个永远活着的 400ms 定时器会让页面和
 * 测试都"关不掉"（Node 里它等于一直有关系挂着，进程不肯退出）。
 *
 * 放在界面侧而不是规则里，是因为"现在几点"不是规则的一部分：
 * 规则只认动作里带的 `at`，谁先到点谁提交。这样同一个状态在哪台设备上
 * 都能算出同样的结果，也不会因为某个客户端时钟慢半拍就把对局卡死。
 */
let draftTicker: number | null = null;
/** 上一次为哪个进度号判过超时（防止每 400ms 重复提交同一步） */
let draftTimeoutAt = -1;
/**
 * 本机第一次看到"当前这一轮"的时刻。
 *
 * 为什么不能只信 state 里的 deadline：那个数是**另一台机器**的钟写进来的，
 * 而且可能是几分钟前写的（你入座时对面已经在禁用屏上坐了一会儿）。拿它直接
 * 减 Date.now()，轻则倒计时一进来就是 0，重则当场判"双方禁用超时"。
 * 所以本机自己记一个锚点：超时只在我亲眼看着这一轮走完整个时长之后才发起。
 * 房间那份 deadline 仍然是上限（它更晚就等它）。
 */
let draftAnchor = { key: '', at: 0 };

/** 这一轮的时长（禁用 25 秒 / 每次选人 30 秒） */
function draftPhaseMs(state: GameState): number {
  // 时长必须和规则层写 deadline 时用的是同一份（开局面板可以改这两档）
  return draftMsOf(state);
}

/**
 * 距离本机锚点还有多少秒（倒计时显示用；不小于 0）。
 *
 * 还没立锚点时（刚进这一轮、定时器还没跑过第一拍）按**满格**算：
 * 这一轮就是从这一刻开始的，返回 0 会让界面一进来就写「0s」。
 */
function draftLocalSecondsLeft(now: number): number {
  const ms = draftPhaseMs(state);
  if (!draftAnchor.at) return Math.ceil(ms / 1000);
  return Math.max(0, Math.ceil((draftAnchor.at + ms - now) / 1000));
}

function startDraftTicker(): void {
  if (draftTicker !== null) return;
  draftTicker = window.setInterval(() => {
    if (!draftInProgress(state)) {
      stopDraftTicker();
      return;
    }
    // lobby 不计时（要等人），done 更不用；只有禁用与选人这两段才有倒计时
    const phase = state.draft?.phase;
    if (phase !== 'ban' && phase !== 'pick') return;
    const now = Date.now();
    paintDraftTimer(draftEl, state, now);

    /*
     * ① 先把本机的钟对准这一轮。
     *
     * 换了一轮（阶段或进度号变了）就重新起算：这一拍只记时，不判超时。
     * 少了这一句，刚进禁用屏的那一下会因为拿到的是别人的 deadline 而当场
     * 判"双方禁用超时"——这正是这次要修的那个毛病。
     */
    const key = `${phase}:${state.draft?.seq ?? 0}`;
    if (draftAnchor.key !== key) {
      draftAnchor = { key, at: now };
      return;
    }

    // ② 本机还没走完这一轮 → 不判。
    if (now < draftAnchor.at + draftPhaseMs(state)) return;
    // ③ 房间那份 deadline 也得到点（它更晚就等它）。
    //    联机时多留一点余量：deadline 是对方那台机器的钟写进来的。
    const slack = room ? 1500 : 0;
    if (draftSecondsLeft(state, now + slack) > 0) return;
    /*
     * 到点了。这一步也必须**提交进房间**——以前只改本地，于是两边各超时各的：
     * A 的钟先到点，A 本机补了一手，房间里没有；B 的钟后到点，也补了一手。
     * 两份名单从此分叉，进度号各自往前跑，谁也追不上谁，界面上就是
     * "超时补选之后还得再选一次"（对方的版本被自己这边覆盖/被拉回来）。
     *
     * 超时的结果本身是确定的（禁用＝放弃；选人＝按种子在剩余池里取一个），
     * 所以哪一台机器先提交都一样，谁先到点谁写，另一边拉下来即可。
     */
    const actor = draftActor();
    // 同一格只尝试一次，别每 400ms 反复弹提示
    if (draftTimeoutAt === state.draft?.seq) return;
    draftTimeoutAt = state.draft?.seq ?? 0;
    if (!dispatchDraft({ type: 'DRAFT_TIMEOUT', at: now }, actor)) {
      // 没接住（比如本地时钟还没到房间的 deadline）：解锁，下一拍再试
      draftTimeoutAt = -1;
    }
  }, 400);
}

function stopDraftTicker(): void {
  if (draftTicker === null) return;
  window.clearInterval(draftTicker);
  draftTicker = null;
  draftAnchor = { key: '', at: 0 };
}

function scheduleDraftAi(): void {
  if (room || draftAiPending) return;
  const view = draftView(state);
  if (!view) return;
  // 轮流禁用之后，"轮到谁"才是判据：不能再用"还有谁没禁完"——
  // 对面那一轮里没禁完的那个席位是玩家自己，AI 不该替他下手
  const aiPending =
    view.phase === 'ban'
      ? !!view.banTurn && draftIsAi(view.banTurn)
      : view.phase === 'pick' && !!view.toAct && draftIsAi(view.toAct);
  if (!aiPending) return;

  draftAiPending = true;
  window.setTimeout(() => {
    draftAiPending = false;
    if (!draftInProgress(state)) return;
    const now = draftView(state);
    if (!now) return;
    if (now.phase === 'ban') {
      const side = now.banTurn;
      if (!side || !draftIsAi(side)) return;
      const id = aiDraftBan(state, side);
      if (id) dispatchDraft({ type: 'DRAFT_BAN', unitId: id, at: Date.now() }, side);
      return;
    }
    if (now.phase === 'pick' && now.toAct && draftIsAi(now.toAct)) {
      const id = aiDraftPick(state, now.toAct);
      if (id) dispatchDraft({ type: 'DRAFT_PICK', unitId: id, at: Date.now() }, now.toAct);
    }
  }, 600);
}

/**
 * 选卡界面上的按钮（开始 / 跳过 / 退出 / 复制链接）。
 *
 * 这几个都是"遮罩自己的出口"——遮罩盖住了顶栏，如果没有它们，玩家进了 lobby
 * 就只能干看着，既建不了房也退不出去。
 */
function onDraftCommand(cmd: string): void {
  const view = draftView(state);
  if (!view) return;
  const actor: PlayerId = room && !room.spectator ? room.seat : 'A';

  if (cmd === 'copy-link') {
    if (!room) return;
    const code = room.code;
    const link = inviteLink(code);
    /*
     * 等浏览器确认写入再说「已复制」。
     *
     * 之前是 `void navigator.clipboard?.writeText(link)` 紧跟一句 toast：
     * HTTP 页面上 clipboard 是 undefined，写入被跳过，提示却照样弹「已复制」——
     * 玩家拿去粘贴，什么都没有（2026-11-30 用 Edge 复现）。
     */
    void copyText(link).then((result) => {
      if (result === 'ok') {
        toast(`邀请链接已复制（房间 ${code}）`);
      } else {
        toast('当前浏览器不支持自动复制，请手动复制链接');
        showManualCopy(link, '邀请链接');
      }
    });
    return;
  }

  if (cmd === 'start') {
    dispatchDraft({ type: 'DRAFT_START', at: Date.now() }, actor);
    return;
  }

  if (cmd === 'skip') {
    dispatchDraft({ type: 'DRAFT_SKIP', at: Date.now() }, actor);
    return;
  }

  if (cmd === 'exit') {
    // 放弃这一局：走和顶栏「新对局」同一条路（它会顺带离开房间）
    handleAction('new-game', draftEl);
    toast('已退出选卡，可以重新配置开局');
  }

  if (cmd === 'refresh') void refreshDraftRoom();
}

/**
 * 「刷新房间状态」：把房间那一份硬拉下来。
 *
 * 这是联机选卡的逃生口。选卡每一步都要写房间，写失败之后本机会停在
 * 一份"房间里并不存在"的名单上，表现就是点哪张卡都没反应、或者一直
 * 显示"等对面"。自动轮询要等下一次、还得满足条件，玩家不该被迫等；
 * 点一下立刻对齐，然后重新出这一手。
 */
async function refreshDraftRoom(): Promise<void> {
  if (room) await refreshOnlineRoom(room, true);
}

/**
 * 卡片详情浮层（悬停显示完整数据）。
 *
 * 最早只给选卡池用，现在产兵按钮也挂同一套：任何带 `data-hover-tip` 的宿主里
 * 放一份 `.hover-tip[hidden]` 数据，这里只负责"搬上来 + 定位"——一份数据、
 * 一处渲染逻辑，不用在两边各维护一份文案。
 *
 * 为什么不写在卡片里做 CSS 浮层：池子是 `overflow:auto` 的滚动容器，
 * 卡片内部的绝对定位浮层会被裁掉——最上面一排的详情直接看不见。所以这个节点
 * 挂在 body 上，位置按宿主的视口矩形算，指针事件全部穿透（`pointer-events:none`），
 * 免得它自己把 hover 打断。
 *
 * 宿主**不能是 disabled 按钮**：部分浏览器连鼠标事件都不派发，钱不够时反而
 * 看不到详情。选卡一直用 `.draft-card-wrap` 当宿主，产兵按钮也照此套一层 span。
 */
let hoverTipEl: HTMLElement | null = null;
let hoverTipHost: HTMLElement | null = null;

function hoverTipPanel(): HTMLElement {
  if (hoverTipEl) return hoverTipEl;
  const el = document.createElement('div');
  el.id = 'hover-tip';
  el.hidden = true;
  document.body.appendChild(el);
  hoverTipEl = el;
  return el;
}

function hideHoverTip(): void {
  if (hoverTipEl) hoverTipEl.hidden = true;
  hoverTipHost = null;
}

function showHoverTip(host: HTMLElement): void {
  const src = host.querySelector<HTMLElement>('.hover-tip');
  if (!src) return;
  const panel = hoverTipPanel();
  panel.innerHTML = src.innerHTML;
  panel.hidden = false;

  const r = host.getBoundingClientRect();
  const pw = panel.offsetWidth;
  const ph = panel.offsetHeight;
  const vw = window.innerWidth || 1024;
  const vh = window.innerHeight || 768;
  // 默认放上面（卡片多半在屏幕下半部分）；顶上放不下就翻到下面
  const above = r.top - ph - 8 >= 8;
  const top = above ? r.top - ph - 8 : r.bottom + 8;
  const left = Math.min(Math.max(8, r.left), Math.max(8, vw - pw - 8));
  panel.style.left = `${left}px`;
  panel.style.top = `${Math.min(top, vh - ph - 8)}px`;
  hoverTipHost = host;
}

/** 所有 `data-hover-tip` 宿主共用的悬停：进出时搬运详情 */
function bindHoverTips(): void {
  const hostOf = (t: EventTarget | null): HTMLElement | null =>
    (t as HTMLElement | null)?.closest<HTMLElement>('[data-hover-tip]') ?? null;
  appEl.addEventListener('mouseover', (e) => {
    const host = hostOf(e.target);
    if (!host) {
      hideHoverTip();
      return;
    }
    if (host !== hoverTipHost) showHoverTip(host);
  });
  appEl.addEventListener('mouseout', (e) => {
    const host = hostOf(e.target);
    if (!host || host !== hoverTipHost) return;
    const to = (e as MouseEvent).relatedTarget as HTMLElement | null;
    // 在同一张卡内部移动（图标→文字）不算离开
    if (to && host.contains(to)) return;
    hideHoverTip();
  });
  // 滚动、点击、切走：浮层立刻收起来，别让它飘在旧位置上
  appEl.addEventListener('scroll', hideHoverTip, true);
  document.addEventListener('visibilitychange', hideHoverTip);


appEl.addEventListener('click', hideHoverTip, true);
}

/** 点兵种卡：按当前阶段决定是禁用还是选用 */
function onDraftClick(typeId: string): void {
  const view = draftView(state);
  if (!view) return;
  // 席位一律问 draftActor()：联机以房间为准，热座看交接
  const seat = draftActor();
  if (view.phase === 'ban') {
    // 轮流禁用：先看轮到谁，再看禁没禁满——顺序反过来会给出误导的提示
    if (view.banTurn && view.banTurn !== seat) {
      toast(`现在轮到${state.players[view.banTurn].name}禁用`);
      return;
    }
    const mine = seat === 'A' ? view.a : view.b;
    if (mine.banDone) {
      toast('己方禁用已完成，等待对方操作');
      return;
    }
    dispatchDraft({ type: 'DRAFT_BAN', unitId: typeId, at: Date.now() }, seat);
    return;
  }
  if (view.phase === 'pick') {
    if (view.toAct !== seat) {
      toast(`等${state.players[view.toAct ?? 'A'].name}选完`);
      return;
    }
    dispatchDraft({ type: 'DRAFT_PICK', unitId: typeId, at: Date.now() }, seat);
  }
}

/**
 * 战况烈度的红格在哪一回合已经被"出手"消费掉了。
 *
 * 记回合号而不是布尔：回合一变，旧值自然失效，不用额外挂钩子清理。
 * 撤回不撤销这个标记——玩家已经看过那份情报了，撤一步不该把它又翻出来。
 */
let heatDismissTurn: number | null = null;

/**
 * 刚刚这一手打出去的格子。
 *
 * 不另建账本：每次伤害本来就会被 `noteHeatCell` 记在**挨打方、当前回合**下
 * （溅射逐格各记一次，多段各记一次）。所以动作前后各拍一张记账快照、取差值，
 * 差出来的就是"这一下覆盖了哪"——普攻、溅射、攻城、剑气这类技能全自动覆盖，
 * 不必按动作类型逐个特判。
 *
 * 只要"这一下"，不留"这一回合"：留着就会和常驻的复盘红格抢同一个视觉位置，
 * 而那种"刚才打了哪"的复盘需求，回合结束后也一样没人看。
 */
let heatFlash: { cells: Map<number, number>; seq: number; until: number } | null = null;
let heatFlashTimer = 0;
let heatFlashSeq = 0;
/** 闪烁时长，与 CSS 里 `.fx-heat.flash` 的动画时长保持一致 */
const HEAT_FLASH_MS = 700;

/**
 * 对账：这一步比上一步多记了哪些格子。
 *
 * 差值本身由 `core/heat.ts` 的 `newHeatCells` 算（那边能直接测），
 * 这里只负责把它变成一个 0.7 秒的视觉事件。
 */
function noteStrikeFlash(before: GameState, after: GameState): void {
  const cells = newHeatCells(before, after);
  /*
   * 地形变了也要闪。
   *
   * 和"这一手打到哪"合并成同一次闪烁（同一套色块、同一个 0.7 秒）——
   * 一次动作里既塌桥又挨打是可能的，分两次闪会互相盖掉。
   */
  const terrain = after.levelState?.terrain;
  if (terrain && terrain.seq !== before.levelState?.terrain?.seq) {
    for (const i of terrain.cells) cells.set(i, Math.max(cells.get(i) ?? 0, 1));
  }
  if (cells.size === 0) return;

  heatFlashSeq += 1;
  heatFlash = { cells, seq: heatFlashSeq, until: Date.now() + HEAT_FLASH_MS };
  if (heatFlashTimer) window.clearTimeout(heatFlashTimer);
  heatFlashTimer = window.setTimeout(() => {
    heatFlashTimer = 0;
    // 这期间又打了一下：那一手自己排了新的定时器，这里不要抢先收掉
    if (!heatFlash || Date.now() < heatFlash.until) return;
    heatFlash = null;
    render();
  }, HEAT_FLASH_MS + 16);
}

/**
 * 直接抹掉闪烁状态（连同定时器）。
 *
 * 换局、进房、退房时要调用：那批格子属于**上一张棋盘**，留到新局上会凭空
 * 亮一块红，看起来像是刚有人在那边挨了打。
 */
function dropHeatFlash(): void {
  clearCombatPreview();
  clearActionFeedback();
  heatFlash = null;
  if (heatFlashTimer) window.clearTimeout(heatFlashTimer);
  heatFlashTimer = 0;
}

function clearCombatPreview(): void {
  boardOperation.combatAim = null;
  combatPreviewEl.hidden = true;
  delete appEl.dataset.combatConfirm;
  if (boardEl.querySelector('.combat-cues[data-phase="preview"]')) paintCombatCues(boardEl, []);
  if (actionFeedbackEl.textContent) actionFeedbackEl.hidden = false;
}

function clearActionFeedback(): void {
  if (actionFeedbackTimer) window.clearTimeout(actionFeedbackTimer);
  actionFeedbackTimer = 0;
  actionFeedbackEl.hidden = true;
  actionFeedbackEl.textContent = '';
  delete actionFeedbackEl.dataset.inline;
  if (boardEl.querySelector('.combat-cues[data-phase="result"]')) paintCombatCues(boardEl, []);
}

function showActionFeedback(message: string, cues: readonly CombatCue[] = []): void {
  clearActionFeedback();
  if (cues.length && currentUiLayout(document.documentElement) === 'refined') {
    actionFeedbackEl.dataset.inline = 'true';
    paintCombatCues(boardEl, cues, 'result');
  }
  actionFeedbackEl.textContent = message;
  actionFeedbackEl.hidden = false;
  actionFeedbackTimer = window.setTimeout(clearActionFeedback, 4200);
}

function showCombatPreview(action: CombatAction, pinned: boolean): boolean {
  if (!myTurn() || watching() || replay || state.config.commanderMode || godMode()) return false;
  const key = JSON.stringify(action);
  if (boardOperation.combatAim?.source === state && boardOperation.combatAim.sourceFog === state.fog && boardOperation.combatAim.sourceBoard === activeBoardId &&
    JSON.stringify(boardOperation.combatAim.forecast.action) === key) {
    if (!pinned || boardOperation.combatAim.pinned) return true;
    boardOperation.combatAim.pinned = true;
  } else {
    // showCombatPreview 开头已有 godMode() 守卫，上帝模式走不到这里
    const forecast = forecastCombat(viewNow(), me() ?? state.current, action);
    if (!forecast) return false;
    boardOperation.combatAim = { forecast, source: state, sourceFog: state.fog, sourceBoard: activeBoardId, pinned };
  }
  const compact = currentUiLayout(document.documentElement) === 'refined';
  if (compact) {
    drawerEl.appendChild(combatPreviewEl);
    paintCombatCues(boardEl, boardOperation.combatAim.forecast.cues, 'preview');
  } else if (combatPreviewEl.parentElement !== boardWrapEl) {
    boardWrapEl.appendChild(combatPreviewEl);
  }
  combatPreviewEl.innerHTML = combatForecastHtml(boardOperation.combatAim.forecast, boardOperation.combatAim.pinned, compact);
  combatPreviewEl.hidden = compact && !boardOperation.combatAim.pinned;
  if (compact && boardOperation.combatAim.pinned) appEl.dataset.combatConfirm = 'true';
  actionFeedbackEl.hidden = true;
  return true;
}

combatPreviewEl.addEventListener('click', (event) => {
  const action = (event.target as HTMLElement).closest<HTMLElement>('[data-combat]')?.dataset.combat;
  if (!action) return;
  event.stopPropagation();
  if (action === 'cancel') {
    clearCombatPreview();
    return;
  }
  const aim = boardOperation.combatAim;
  if (!aim || aim.source !== state || aim.sourceFog !== state.fog || aim.sourceBoard !== activeBoardId ||
    aim.forecast.action.unitId !== selectedUnitId()) {
    clearCombatPreview();
    return;
  }
  clearCombatPreview();
  confirmingCombat = true;
  try {
    dispatch(aim.forecast.action);
  } finally {
    confirmingCombat = false;
  }
});

function actionFeedbackView(action?: Action): PlayerView | null {
  return action && hasActionFeedback(action) ? viewNow() : null;
}

/** 已采纳的新局面统一记录受击、烈度与战报；房间只在确认后走这里。 */
function recordActionOutcome(
  before: GameState,
  step?: { action: Action; actor: PlayerId; feedbackBefore?: PlayerView | null; combatDefeats?: CombatDefeats; trace?: ActionTrace },
  ai?: { before?: PlayerView; delay: number },
): number {
  const visible = ai?.before ?? step?.feedbackBefore;
  pendingCombat = undefined;
  pendingVolley = undefined;
  pendingSkillFx = undefined;
  if (step?.action.type === 'HERO_SKILL' && uiMotionAllowed(boardEl) && boardEl.classList.contains('has-board-canvas') && !document.hidden) {
    const view = viewNow();
    const act = step.action;
    const caster = before.units.find((u) => u.id === act.unitId) ?? state.units.find((u) => u.id === act.unitId);
    const board = act.targetBoard ?? (caster ? boardIdOf(caster) : activeBoardId);
    pendingSkillFx = { view, board, unitId: act.unitId, skillId: act.skillId, x: act.targetX, y: act.targetY };
  }
  if (visible && step && (isCombatAction(step.action) || step.trace?.volleys?.length) &&
      uiMotionAllowed(boardEl) && boardEl.classList.contains('has-board-canvas') && !document.hidden) {
    const view = viewNow();
    if (isCombatAction(step.action)) {
      const motion = combatMotion(visible, view, step.action, activeBoardId, step.combatDefeats, ai?.delay, step.trace);
      if (motion) pendingCombat = { view, motion };
    }
    if (step.trace?.volleys?.length) {
      const moving = step.action.type === 'MOVE';
      const toAi = step.action.type === 'END_TURN' && !room && !state.winner && isAiSide(state, state.current);
      const volley = volleyMotion(visible, view, step.action, step.trace, activeBoardId,
        moving ? pendingMovePath ?? undefined : undefined, me() ?? undefined, moving ? moveBudgetMs : undefined,
        ai?.delay ?? (toAi ? AI_SPEED_MS[aiSpeed] : undefined), pendingCombat?.motion);
      if (volley) pendingVolley = { view, motion: volley };
    }
  }
  if (step?.feedbackBefore) {
    const after = viewNow();
    const message = actionFeedback(step.feedbackBefore, after, step.action, step.combatDefeats, step.trace);
    if (message) {
      const cues = isCombatAction(step.action)
        ? combatResultCues(step.feedbackBefore, after, step.action, step.combatDefeats, step.trace) : [];
      showActionFeedback(message, cues);
      // 数字在命中时出现。重选、撤销会直接替换节点，不留延迟回调。
      const impactMs = pendingCombat?.motion.impactMs;
      if (impactMs) {
        const reply = pendingCombat?.motion.reply;
        const returned = reply ? reply.startMs + reply.motion.impactMs : impactMs;
        boardEl.querySelectorAll<HTMLElement>('.combat-cues[data-phase="result"] .combat-cue').forEach(node =>
          node.animate?.([{ opacity: 0 }, { opacity: 0 }], node.dataset.side === 'self' ? returned : impactMs));
      }
    }
  }

  noteStrikeFlash(before, state);
  collectHpDrops(before, state, pendingDrops);
  if (step) {
    const moveSteps =
      'unitId' in step.action && typeof step.action.unitId === 'string'
        ? pendingMovePath?.get(step.action.unitId)?.length
        : undefined;
    playActionSfx(before, state, step.action, {
      motion: pendingCombat?.motion,
      volley: pendingVolley?.motion,
      defeats: step.combatDefeats,
      aiDelay: ai?.delay,
      moveSteps,
    });
    // 战斗微反馈（微顿帧 + 轻镜头震动）与 AI 交火自动镜头追踪
    const stepAction = step.action;
    if (isCombatAction(stepAction)) {
      const targetBefore =
        stepAction.type === 'ATTACK'
          ? before.units.find((u) => u.id === stepAction.targetId)
          : undefined;
      const targetAfter =
        stepAction.type === 'ATTACK'
          ? state.units.find((u) => u.id === stepAction.targetId)
          : undefined;
      const cityBefore =
        stepAction.type === 'SIEGE'
          ? before.cities.find((c) => c.id === stepAction.cityId)
          : stepAction.type === 'ATTACK'
            ? before.cities.find((c) => c.id === stepAction.targetId)
            : undefined;
      const cityAfter = cityBefore ? state.cities.find((c) => c.id === cityBefore.id) : undefined;
      const cityHit = Boolean(cityBefore);
      const cityBroken = Boolean(cityBefore && (!cityAfter || cityAfter.ruined || cityAfter.owner !== cityBefore.owner));
      const beforeHp = cityBefore ? cityBefore.hp : (targetBefore?.hp ?? 0);
      const afterHp = cityBefore ? (cityAfter?.hp ?? 0) : (targetAfter?.hp ?? 0);
      const damage = Math.max(0, beforeHp - afterHp);
      const fatal = Boolean(step.combatDefeats?.target || pendingCombat?.motion.wound?.fatal);
      const severity = classifyJuiceSeverity({
        damage,
        targetBeforeHp: beforeHp,
        fatal,
        cityHit,
        cityBroken,
      });
      if (pendingCombat?.motion || !document.hidden) {
        triggerCombatJuice(boardEl, boardWrapEl, {
          impactMs: pendingCombat?.motion.impactMs ?? 95,
          severity,
          motionAllowed: uiMotionAllowed(boardEl),
          aiFast: ai !== undefined && ai.delay < 150,
        });
      }
      // AI 交火时若镜头已放大且目标落在视口边缘外，则平滑跟拍
      if (ai && visible && boardViewport.zoom > 1) {
        const fx = pendingCombat?.motion.x ?? targetBefore?.x ?? cityBefore?.x;
        const fy = pendingCombat?.motion.y ?? targetBefore?.y ?? cityBefore?.y;
        if (fx !== undefined && fy !== undefined) {
          const grid = boardOf(before, activeBoardId);
          const vis = visible.visibleByBoard[activeBoardId] ?? visible.visible;
          if (vis.includes(fy * grid.w + fx)) {
            boardViewport.focusTile(fx, fy, {
              onlyIfOutside: true,
              smooth: uiMotionAllowed(boardEl),
            });
          }
        }
      }
    }
    noteStep(step.actor, step.action, before);
    if (step.action.type === 'END_TURN') noteTurnEnd();
    noteFinalFrame();
  }
  return pendingCombat?.motion.durationMs ?? 0;
}

/**
 * 执行一个动作。
 *
 * 2026-11-22 用户要求**回撤「攻击确认键」那次改动**：以前 refined UI 里
 * 点敌人就直接开火（传 `quickAttack = true` 绕过确认），现在一律先出预览、
 * 由「攻击预览 / 确认」那颗按钮收口——误触一下就是送一个兵，不值得省这一步。
 */
function dispatch(action: Action, { deferRefresh = false }: { deferRefresh?: boolean } = {}): boolean {
  /*
   * 肉鸽撤离阶段：**每个动作入口都要先把胜负按下**（2026-11-19）。
   *
   * 引擎每走一步都会重新判一次胜负，而敌人已经清空 → 每一步都判"我赢"，
   * 于是下一步 `applyAction` 直接返回"对局已结束"，倒计时、走兵、结束回合
   * 全军覆没（实测：turn 停在 1、current 停在 A、evacLeft 一直 2）。
   */
  /*
   * 肉鸽里"我把敌人清空了"**不等于这一局结束**——后面还有撤离要走。
   *
   * 原来这里只在 `phase === 'evac'` 时清胜负，而**第一手结束时阶段还是
   * battle**（撤离判定发生在这一手之后），于是 `applyAction(END_TURN)`
   * 被"对局已结束"拒掉：回合不前进、`moved` 标记不重置，
   * 玩家看到的就是"撤离只有第一回合能动"（2026-11-19 复现）。
   *
   * 现在只要 run 还在、赢的是玩家自己，就一律把胜负按下不表——
   * 真正的收尾交给撤离结算（`finishRogueStage`）。
   */
  const stage = activeRogueStage();
  if (stage && state.winner === 'A') keepPlaying(state);
  /*
   * 清场那一刻就要把"先别判胜负"打开（2026-11-19）。
   *
   * 只等 hook 里按 phase 打开太晚——第一次按"结束回合"时 phase 还是 battle，
   * `doEndTurn` 已经判胜并早退，回合没推进，于是"撤离只有第一回合能动"。
   */
  if (stage && (stage.snap.phase === 'evac' || foesLeft(state) === 0)) {
    state.config.holdWinner = true;
  }
  // 复盘里只能看：`state` 是别人那一局，往前走一步就是改写历史
  if (replay) {
    toast('当前处于复盘模式，如需继续对局请先「退出复盘」');
    return false;
  }
  /*
   * 教程的"讲解页"：先读完这一页，点了「继续」再动手。
   *
   * 不拦的话，第一步还没开始玩家就能自由走棋（教程卡片只是浮在上面），
   * 兵走偏了后面几步就全对不上。这里拦的是**所有**改局动作，包括面板上的按钮——
   * 屏幕上一个"看起来能按"的东西，按下去什么都不发生，比直接不让按更让人困惑。
   */
  if (tutorial.tutorialOn() && tutorial.tutorialBlocking()) {
    toast('请先阅读当前说明并点击「继续」');
    return false;
  }
  /*
   * 上帝模式里点「结束回合」、而当前方是**收容物阵营**：
   *
   * 收容物席的 controller 是 ai → `aiBusy()` 会为真 → 以前被拦一句「这一方正由 AI 行动」，
   * 点不动。用户口径：**收容物阵营在上帝模式里也可以点结束回合**——点了就是「让这个阵营
   * 执行自己的单兵 AI，然后结束回合」，语义等价于点工具栏的「交给 AI · 一回合」
   *（`runGodFight('round')` 就是让 AI 把当前这一方走完再交还）。
   *
   * ⚠️ 只拦**收容物阵营**（`isContainmentSeat`：席位自己报的 `custom['containment:seat']`）。
   * 海鳗「记忆修改光环」造出来的新阵营（`custom['eel:newSeat']`）**不是收容物阵营**——
   * 它只是个普通的 AI 阵营，上帝模式里点结束回合就该正常翻过去（旧逻辑会把它拦在
   * 「这一方正由 AI 行动」上，因为它的 controller 也是 ai）。
   */
  if (godMode() && state.current && isContainmentSeat(state, state.current) && !(godRunning || godPassing)) {
    if (action.type === 'END_TURN') {
      void runGodFight('round');
      return false;
    }
    // 收容物阵营这一手不归你点：除了「结束回合（=交给 AI）」之外，别的点击一律不生效
    if (aiBusy()) {
      toast('这一方是收容物阵营：点「结束回合」让它的 AI 走完这一手');
      return false;
    }
  }
  /*
   * 上帝模式里**普通 AI 阵营**（海鳗光环造出来的新阵营等）：controller 是 ai 但不算收容物，
   * 不拦——上帝模式本来就是你自己摆自己看，点结束回合就翻过去。
   * 下面这条 `aiBusy()` 只对**非上帝模式**生效。
   */
  // AI 正在走这一方：玩家的点击一律不生效，不然会出现两边同时改同一个状态
  if (aiBusy() && !godMode()) {
    toast('当前方正由 AI 行动，请稍候');
    return false;
  }
  /*
   * 上帝模式：AI 正在跑（「交给 AI · 一回合」/「接管 · 打到全灭」/ 对面补一手）
   * 的时候，任何 dispatch 都不许插进去（2026-12-14 G6）。
   *
   * `aiBusy()` 管不到这里——它看 `isAiSide(state.current)`，而上帝模式两边都不是
   * AI 席位（aiSeats 空）→ 一直是 false。于是「正在打」的时候点右下角那颗
   * 「结束回合」，END_TURN 会直接在 AI 跑到一半时把回合翻掉。
   * 和 `onBoardClick` 里 god 块的那句 toast 用同一套话。
   */
  if (godMode() && (godRunning || godPassing)) {
    toast(godRunning ? 'AI 正在打，请先点击「停止」' : '对方回合行动中，请稍候');
    return false;
  }
  // 联机里轮到对方：能看棋盘，但不能替他走
  if (!myTurn()) {
    toast(turnWaitMessage());
    return false;
  }

  if (!confirmingCombat && !godMode() && shouldConfirmCombat(action, touchCombatInput || boardKeys.navigating, boardOperation.combatInspectMode)) {
    const attacker = action.type === 'ATTACK' ? state.units.find((u) => u.id === action.unitId) : undefined;
    if (!attacker || !bridgeCombatTarget(state, attacker, action)) {
      if (!showCombatPreview(action, true)) toast('当前无法预览这次攻击，请重新选择单位和目标');
      return false;
    }
  }

  if (room) return sendOnlineAction(action);
  const actor = state.current;
  const before = state;
  const feedbackBefore = actionFeedbackView(action);
  /*
   * 教程 / 引导层要记一笔"玩家做了什么"（2026-12-05 修）。
   *
   * ── 为什么在这里 ────────────────────────────────────────────
   *
   * 结算页的"这一局有个地方没练到"靠的是 `actionLog`（第 2 关要判
   * "弓手有没有从丘陵开过火"，第 4 关要判"有没有让近战去砍骠骑兵"）。
   * 而那个日志以前只在引导卡片的按钮里记——**玩家在棋盘上点的那条路没人记**。
   *
   * 表现：弓手明明上了丘陵也开过火，结算还是说"一次都没从丘陵上开火"。
   * 空日志让"要求型"判定永远失败，让"禁止型"判定永远通过——两种错都出过。
   *
   * 确认动作成功后用 before 记录，既保留开火时的地形，也不奖励被规则拒绝的操作。
   */
  const trace: ActionTrace = {};
  const result = applyAction(state, action, actor, trace);
  if (!result.ok) {
    pendingMovePath = null;
    playSfx('ui-deny');
    toast(result.reason);
    return false;
  }
  tutorial.tutorialNote(action, before);
  if (tutorial.tutorialLesson()) markTutorialSeen();
  recordMovePath(action, result.movePath);
  /*
   * 这一局"有人动过了"（2026-12-05 步 7）。
   *
   * 用来判断"从路线图进一关要不要提醒会替换当前对局"：
   * 全新的一局（谁都没动）没什么好保护的，提醒只是噪音；
   * 走了一步以上才值得让人确认一下——那里面有他的棋。
   *
   * 放在这里而不是去读 `state.turn` / 单位的 `moved`：
   *   · `turn` 在"走一步但不结束回合"时不变，判不出来；
   *   · `moved` 会被新造的兵带成 `true`（`makeUnit` 就是这么写的），
   *     造个兵就以为"动过了"。
   * 一个动作成功执行过一次，就是最直接的证据。
   */
  matchTouched = true;
  if (result.irreversible) {
    // 这一步撤不回来（传送阵）：清空撤回栈。
    //
    // 为什么是"清空整个栈"而不是"只封这一步"：撤回是一摞快照，每一步存的都是
    // 它**之前**的整份状态。要"跳过这一步、保留更早的几步"根本做不到——更早的
    // 快照里灵石还在，装回去照样退款。所以只有两种可能：要么整摞作废，
    // 要么这一次施放白扣。战报里那句「传送阵撼动了时空结构」就是在说这件事。
    //
    // 清空之后本回合继续走子照旧可撤，只是撤不回传送之前——够用，也不会让
    // 手滑一次就锁死整回合。
    undoStack = [];
    undoLogMarks = [];
  } else {
    if (stage?.run.activeRaid) raidUndo.set(state, { ...stage.run.activeRaid, matchSnapshot: undefined });
    undoStack.push(state);
    undoLogMarks.push(actionLog ? actionLog.length : -1);
    if (undoStack.length > UNDO_LIMIT) {
      undoStack.shift();
      undoLogMarks.shift();
    }
  }
  const visualBefore = feedbackBefore ?? (trace.volleys?.length ? viewNow() : undefined);
  state = result.state;
  clearCombatPreview();
  boardOperation.combatInspectMode = false;
  if (action.type === 'EVOLVE' && actor === me()) musouEvolvedInMatch = true;
  if (action.type === 'EVOLVE' && !before.levelState?.musouPeak && state.levelState?.musouPeak) {
    const count = musouRecruitsLeft(state, actor);
    if (count) toast(`满级加波！${count} 名新募民兵来袭，主动击杀后可继续攻击。`);
  }
  if (action.type !== 'END_TURN') heatDismissTurn = state.turn;
  if (isCombatAction(action)) lastStrikerId = action.unitId;
  recordActionOutcome(before, { action, actor, feedbackBefore: visualBefore, combatDefeats: result.combatDefeats, trace });
  if (!replay && !watching()) {
    try {
      announceAchievements(notePlayerAction(
        before,
        state,
        action,
        actor,
        me(),
        readProgress(localStorage),
        readRogueProgress(),
        localStorage,
      ));
    } catch { /* 存储不可用时忽略 */ }
  }
  // 肉鸽：每走一步看一眼"敌人是否清空 / 撤离倒计时"
  rogueAfterAction(before, state);
  const ongoingStage = activeRogueStage();
  if (action.type === 'END_TURN' && ongoingStage?.snap.phase === 'evac') {
    const before2 = ongoingStage.snap;
    ongoingStage.snap = onPlayerEndTurn(ongoingStage.snap, rogueCtx());
    if (ongoingStage.snap.phase !== before2.phase) {
      finishRogueStage();
    } else {
      keepPlaying(state);
      toast(`撤离：还剩 ${ongoingStage.snap.evacLeft} 手`);
      render();
    }
  }
  persistMatch(action.type === 'END_TURN' || state.winner ? 'immediate' : 'queued');

  if (action.type === 'END_TURN') {
    clearActionFeedback();
    // 回合结束了，这个回合的走子就不许再撤——账已经结了
    undoStack = [];
    undoLogMarks = [];
    clearSelection();
    const openingShotMs = pendingVolley && pendingVolley.view === viewNow() ? pendingVolley.motion.durationMs : 0;
    render();
    if (!state.winner) {
      /*
       * 上帝模式的「结束回合」（2026-12-14 G6，用户 19:51 定的口径）：
       *
       *   · **不是开关**，也没有"把设备交给对方"这回事（`godMode` 下不会弹交接遮罩）。
       *   · `END_TURN` 本身**就是普通的 END_TURN**：上面 `applyAction` 已经把
       *     行动方翻过去了、turn +1 了。
       *   · 翻完再调 `godAfterTurn()` 只是**收尾**：`godPlay === 'both'`（默认、
       *     也是现在 UI 唯一能到的档位——「操控」档的三颗 chip 早就撤了）时
       *     它只冒一句「轮到 X，接着走」；只有 `godPlay === 'me'` 时才会替对面
       *     补走那一个回合（一步一交，见 `godAfterTurn` 的注释）。
       *   · 「让 AI 走」是**动作**不是配置：工具栏的「交给 AI · 一回合」（`runGodFight('round')`）
       *     和「接管 · 打到全灭」（`runGodFight('dead')`）是另外两颗按钮，和这里无关。
       */
      if (godMode()) {
        void godAfterTurn();
        return true;
      }
      // 轮到 AI 就让它接着走（双 AI 时会一直走回人类或分出胜负）
      if (isAiSide(state, state.current)) {
        void runAiLoop(openingShotMs);
      } else if (!anyAiSide(state) && !tutorial.tutorialOn()) {
        // 只有两边都是人，才需要"把设备交给对方"。
        // 教程局也不弹：那一局的对面板由教程自己代按结束回合（见 ui/tutorial.ts），
        // 弹出「请把设备交给蓝方」会让新手以为要换人打。
        openHandoff();
      }
    }
    return true;
  }

  if (!deferRefresh) {
    refreshSelection();
    render();
  }
  return true;
}

/**
 * 撤回上一步。
 *
 * 能撤的范围：本回合、自己这一方、AI 没在走。
 *
 * 联机撤回由房间服务处理。
 */
/**
 * 发一次联机撤回，回来后如果还排着队就接着发下一次（连点「撤回」）。
 *
 * 每次写完 adoptOnlineSnapshot 会更新状态与 `roomCanUndo`：栈空了就停、提示没有可撤的。
 */
function runOnlineUndo(): void {
  void writeOnline((seat, revision) => undoRoomAction(seat, revision)).then(() => {
    if (onlineUndoPending <= 0) return;
    onlineUndoPending -= 1;
    if (room && roomCanUndo && !roomPolling.thinking) runOnlineUndo();
    else onlineUndoPending = 0;
  });
}

function undoLast(): void {
  if (room) {
    /* 2027-01-02：撤回改成真栈后，玩家会连点「撤回」；以前第一次还没确认时
     * `roomSession.isWriting` 为真，第二次点击被静默丢弃（看着像"只能撤一步"）。
     * 现在连点排队：排几下一步，等本次写完再依次提交（队列上限 12）。 */
    if (roomSession.isWriting) {
      if (onlineUndoPending < 12) onlineUndoPending += 1;
      return;
    }
    if (roomPolling.thinking) {
      toast(turnWaitMessage());
      return;
    }
    if (!roomCanUndo) {
      toast('当前没有可撤回的联机行动');
      return;
    }
    void runOnlineUndo();
    return;
  }
  if (state.config.commanderMode) {
    toast('指挥官模式由 AI 执行走位，不支持撤回');
    return;
  }
  if (aiBusy()) {
    toast('AI 回合行动中，请稍候');
    return;
  }
  if (!myTurn()) {
    toast(turnWaitMessage());
    return;
  }
  const prev = undoStack.pop();
  if (!prev) {
    playSfx('ui-deny');
    toast('没有可以撤回的操作');
    return;
  }
  playSfx('ui-undo');
  state = prev;
  const raid = raidUndo.get(prev);
  if (raid && rogue && matchesRaid(prev, rogue.run)) {
    rogue.run.activeRaid = raid;
    rogue.snap = raid.snap;
    syncRogueHud();
  }
  /*
   * **日志跟着退**。不退的话，被撤掉的动作还在里面，
   * 导出给判分器时就是一个自相矛盾的序列（同一单位一回合走两次）。
   */
  const mark = undoLogMarks.pop();
  if (actionLog && mark !== undefined && mark >= 0) {
    actionLog.length = mark;
    for (const [p, list] of momentsBySeat) momentsBySeat.set(p, list.filter(e => e.step <= mark));
    actionBytes = actionLog.reduce((n, a) => n + JSON.stringify(a).length + 1, 0);
    actionDropped = 0;
  }
  // 撤回来的这一步没有"刚刚打过"这回事：闪着的格子跟着一起撤掉
  dropHeatFlash();
  persistMatch();
  clearSelection();
  render();
}

/**
 * 这一格上压着哪些单位，按"最上面那个先"排。
 *
 * 排序必须和渲染层的绘制顺序一致（见 board.ts：建筑 → 水下 → 地面 → 空中）：
 * 玩家眼睛看到谁在上面，第一次点就该选中谁，第二次点往下翻。
 */
function stackAt(x: number, y: number): Unit[] {
  const view = viewNow().state;
  /*
   * **只收当前这张图上的单位**。
   *
   * `unitsAt` 是按坐标算的，不认识"图"：月球上的兵在 (5,5)，地球的 (5,5)
   * 也会把它找出来。于是玩家在地球点一下那个空格，就选中了月球上的那支兵，
   * 之后的走子指令全按地球坐标下——月球的兵在地球上走，对面还看不见它。
   * 这个幽灵就是这么来的（2026-11-10 实机反馈）。
   */
  const list = unitsAtOn(view, activeBoardId, x, y);
  list.sort((a, b) => stackRank(view, a) - stackRank(view, b));
  return list;
}

/**
 * 点这一格到底选中谁：同格连点就是往下翻一层。
 *
 * preferTarget=true（强制攻击）时，优先挑这一格上"我能打的那个"——
 * 飞行单位停在敌人头顶时，玩家按 Shift 点的意思一定是打脚下那个，
 * 不是选中自己的兵。
 */
function pickUnitId(coords: BoardHit | null, preferTarget: boolean): string | null {
  if (!coords) {
    boardOperation.pickState = null;
    return null;
  }
  const list = stackAt(coords.x, coords.y);
  const key = coords.y * earthW(state) + coords.x;
  /* 2026-12-31 用户定的循环顺序：空中层 → 陆军 → 建筑 → 城市 → 海军 → 水下 → 地形。
   * 单位按这个顺序排（`sortForPickCycle`）；城市 / 地形 由 `cyclePick` 接在后面。 */
  const ordered = sortForPickCycle(viewNow().state, list);
  const ids = ordered.map((u) => u.id);
  /*
   * 这一格**地上有没有物品**（`item:<id>` 的掉落）。
   * 2026-12-30 用户：物品掉在城里时点不到——循环点同一格要能翻到"地形"去看地上的物品。
   * 所以循环列表的尾巴再挂一个「地形」项（排在单位、城市之后）。
   */
  const hasDrops = (state.drops ?? []).some(
    (d) => d.x === coords.x && d.y === coords.y && (d.board ?? 'earth') === activeBoardId &&
      (d.fromType.startsWith('item:') || (state.lootOwner !== undefined && d.fromType !== 'key')),
  );
  /* 这一格属于哪座城（城 4 格全占、只占了 1-2 格都算——只要这一格是城的格子）。
   * 2026-12-31 用户：原来只有「城 4 格全占（`cityOccupied`）」才把城市放进循环，
   * 于是城里站了一个兵就永远翻不到城；现在只要有城就参与循环。 */
  const cityHere = coords.cityId ?? cityAt(state, coords.x, coords.y)?.id ?? null;
  if (list.length === 0 && !hasDrops && !cityHere) {
    boardOperation.pickState = null;
    return null;
  }

  if (preferTarget) {
    const hit = ordered.find((u) => targets.includes(u.id));
    if (hit) {
      boardOperation.pickState = { key, ids, index: ordered.indexOf(hit) };
      return hit.id;
    }
  }

  /*
   * 同格循环点选（2026-12-16 用户定：城 4 格全被占时多次点同一格要能点到城市；
   * 2026-12-30 用户：地上有物品时要能翻到「地形」；2026-12-31 用户：**任何一格都能循环点到所有东西**，
   * 顺序 = 空中层 → 陆军 → 建筑 → 城市 → 海军 → 水下 → 地形）。
   *
   * 翻到「城市」时返回 null（调用点看 pickState 停在哪一项决定 selectCity）；
   * 翻到「地形」时也返回 null（见下面 pickStoppedOnTile）。
   */
  /* 每个单位的循环层序（`pickOrderRank`：空中层 0 → 陆军 1 → 建筑 2 → 海军 4 → 水下 5），
   * 让城市插在「建筑」之后、「海军」之前；地形排最后。 */
  const ranks: Record<string, number> = {};
  for (const u of ordered) ranks[u.id] = pickOrderRank(viewNow().state, u);
  const res = cyclePick(boardOperation.pickState, key, ids, cityHere ? 'city:' + cityHere : null, hasDrops, ranks);
  boardOperation.pickState = res.next;
  if (res.picked === 'city' || res.picked === 'tile') return null;
  return res.picked;
}

/** 强制移动走不上这一格时，说清楚是为什么——静默无反应比报错更让人困惑 */
function moveRefusal(coords: { x: number; y: number }): string {
  const unitId = selectedUnitId();
  const mover = selectedUnit(state);
  const blockers = stackAt(coords.x, coords.y).filter((u) =>
    u.id !== unitId && (!mover || unitLayer(state, mover) === unitLayer(state, u)));
  if (blockers.length > 0) {
    const b = blockers[0]!;
    return `这一格被「${utype(state, b.type).name}」占着，走不上去`;
  }
  if (mover && mover.x === coords.x && mover.y === coords.y) return '它已经站在这了';
  const tile = earthTiles(state)[idxOn(state, EARTH, coords.x, coords.y)];
  const moverDef = mover ? utype(state, mover.type) : null;
  // "水挡不挡它"要按兵种问：飞行/掠水的兵点水面时，以前也会被告一句
  // "水面对陆军不通"——它明明过得去，只是这一格不在移动力范围内。
  const canEnterWater = moverDef ? terrainWalkable(moverDef, 'water') : false;
  if ((tile?.terrain === 'water' || tile?.terrain === 'deep') && !canEnterWater) {
    return tile.terrain === 'deep'
      ? '深水架不了桥：陆军过不去，只能靠船或飞行'
      : '水面对陆军不通：要么从桥上过，要么换成水军';
  }
  if (tile?.terrain === 'mountain') return '高山进不去，得绕开';
  return '这一格不在移动范围内';
}

/**
 * 强制模式这一下能不能落到"手上这个兵"身上。
 *
 * 模式是持续的，所以每次点击都要重新确认主体还成立：轮到我、是自己的兵、
 * 手上没有别的计划（选址/上下船）。不成立就把这一下交回普通流程——
 * 比如对手正好提交了回合，模式不该继续拦着人看棋盘。
 */
function forceSource(): string | null {
  if (!selectedUnitId()) return null;
  if (watching() || !myTurn() || state.config.commanderMode === true) return null;
  if (boardOperation.buildPlan || boardOperation.loadPlan || boardOperation.unloadPlan || boardOperation.spawnPlan) return null;
  const u = selectedUnit(viewNow().state);
  if (!u || u.owner !== me()) return null;
  return u.id;
}

function fireAtBridge(unitId: string, { x, y }: { x: number; y: number }): boolean {
  const view = viewNow().state;
  const unit = view.units.find((u) => u.id === unitId);
  if (!unit || boardIdOf(unit) !== activeBoardId) return false;
  const action = bridgeAttackAt(view, unit, x, y);
  if (!action) return false;
  dispatch(action);
  return true;
}

/**
 * 放完一次技能之后，还能不能接着放同一个。
 *
 * 两个条件缺一不可：
 *   · 技能声明了 `multiCast` —— 没声明的技能，`castSkill` 的 `skillTurn`
 *     会拒掉同一回合的第二次；
 *   · `activeSkillsOf` 说它 `ready` —— 冷却、充能、技能声明里的 `ready`
 *     全都走这一条。剑气纵横就靠最后那一项：攻击次数没打完才 ready。
 *
 * 修的是"每次放完技能都掉回普通操作"这件事。高等级剑修一回合能挥好几下，
 * 每下都要重新点技能按钮再点方向，太碎了。放完还 ready 就留在瞄准模式里，
 * 下一发直接点方向。
 */
function canRepeatSkill(unitId: string, skillId: string): boolean {
  const u = state.units.find((x) => x.id === unitId);
  if (!u) return false;
  const info = activeSkillsOf(state, u).find((k) => k.def.id === skillId);
  if (!info) return false;
  return info.def.multiCast === true && info.ready;
}

/**
 * 只读查看：点这一格能看什么就看什么（单位 → 城市 → 地形），一个动词都不给。
 *
 * 用于"轮不到我"的三种场合：对方在联机里行动、AI 正在思考、自己这一手已经提交。
 * 以前这些时候点棋盘一律弹一句提示就完事，于是一盘棋里有一半时间点不动——
 * 而那段等待恰恰是最想点开对面那个兵、看看它射程几格、还剩多少血的时候。
 * 动词不用在这里挡：面板拿到的 myTurn 是假，产兵/升级/技能本来就是灰的。
 */
function inspectAt(coords: BoardHit | null): void {
  if (!coords) return;

  /* 2026-12-31：总是走同格循环（和普通点选同一条路）——原来 `cityId` 命中时直接开城、
   * 绕过了循环，导致「城 4 格全占 / 徽章命中」或只读查看时翻不到单位。 */
  const id = pickUnitId(coords, false);
  const u = id ? viewNow().state.units.find((x) => x.id === id) : undefined;
  if (u) {
    // 军营现在就是普通单位（页签照旧）；自己的产兵建筑点开先落到「动作」页，
    // 产兵列表和筛选搜索都在那儿（2026-12-30 用户）。
    if (opensActionTab(u)) selectCampDefault(u);
    else selectUnit(u);
    return;
  }

  /* 2026-12-31：同格循环翻到「地形」（pickState 停在 `tile:` 项）→ 选这一格；
   * 翻到「城市」或本来就是城市格 → 打开城市。 */
  const pickStoppedOnTileHere =
    boardOperation.pickState != null &&
    boardOperation.pickState.key === coords.y * earthW(state) + coords.x &&
    boardOperation.pickState.ids[boardOperation.pickState.index]?.startsWith('tile:') === true;
  if (pickStoppedOnTileHere) {
    clearSelection();
    selection = { kind: 'tile', x: coords.x, y: coords.y };
    boardOperation.pickState = null; // 只读查看：翻到地形就到此为止
    render();
    return;
  }

  const city = cityAt(state, coords.x, coords.y);
  if (city) {
    selectCity(city.id);
    return;
  }

  clearSelection();
  selection = { kind: 'tile', x: coords.x, y: coords.y };
  render();
}

function onBoardClick(e: Event, keyed?: { x: number; y: number }): void {
  /*
   * 选点 / 设备落点**优先于一切**：比"这是哪张图"还早。
   *
   * 这个函数一进来就有一个 `if (activeBoardId !== EARTH)` 分支，非地球图的
   * 点击全被它接走（建造选址 → 走子 → 选中）。技能选点如果排在它后面，
   * 在空间站/月球上永远点不到落点——这正是"扩建甲板点不中格子"的真因。
   *
   * "正在等一个落点"是全局状态：此时点棋盘只有一个含义，跟在哪张图、
   * 是不是上帝模式都无关。
   */
  /*
   * 选点 / 设备落点**优先于一切模式**。
   *
   * 这一段以前排在上帝模式分支之后：一开沙盒，点技能按钮虽然进了瞄准模式，
   * 再点棋盘却被 `godMode` 那段接走（落子/选中），技能永远落不了点。
   * "正在等一个落点"是全局状态，不该被任何模式抢走。
   */
  if (handoffOpen) return;
  if (state.winner) {
    /*
     * 肉鸽撤离阶段：引擎每一步都会重新判"我赢"，而这里的判断在 `dispatch`
     * **之前**——不在这里放行，玩家点了棋盘什么都不会发生（2026-11-19 修）。
     */
    if (activeRogueStage()?.snap.phase === 'evac') keepPlaying(state);
    else return;
  }

  // 键盘格已经精确定位。与鼠标共用全部规则、确认、叠放选择和联机指令。
  let coords: ReturnType<typeof coordsFromEvent> = keyed ?? coordsFromEvent(e);
  const mouse = keyed ? e as KeyboardEvent : e instanceof MouseEvent ? e : null;

  // 0.1) 正在等待技能选点
  if (boardOperation.pendingSkill && coords) {
    /*
     * 格号必须按**当前正在看的这张图**算。
     *
     * 这里原来写 `idx(state, ...)`（地球的列宽）。空间站只有 5×5，
     * 按地球 20 宽算出来的格号跟 `aimTiles` 里那串（`idxOn` 算的）
     * 永远对不上——于是 every 一次落点都被判成"不在合法格内"，
     * 表现就是**技能点不中任何格子**，连提示都没有。
     */
    const cell = idxOn(state, activeBoardId, coords.x, coords.y);
    const { unitId, skillId, targeting } = boardOperation.pendingSkill;
    const caster = state.units.find((u) => u.id === unitId);
    // 点自己脚下：全图选点时当作"取消"。技能那边会把"落点 = 自己"判成过载并
    // **照扣灵石**，玩家手一抖点到自家阵上就白亏 10 灵石，没必要。
    //
    // 坐标相同**且在同一张图**才算"自己脚下"：跨图技能（遥感看地表、轨道剪
    // 打对面的站）里，"站上的 (3,3)" 和 "地球/对面站上的 (3,3)" 是两回事，
    // 只比坐标的话，玩家一点就"已取消施法"。
    const onSelf =
      !!caster && boardIdOf(caster) === activeBoardId && caster.x === coords.x && caster.y === coords.y;

    // 选点型技能（传送阵）：地图上任意一格都是合法落点；方向型只认四邻热区。
    // 判定放在 skill-aim.ts 里，测试能直接把两种技能的规则钉住。
    const picked = skillTargetPicked({ targeting, onSelf, aimTiles, cell });

    if (picked) {
      const ok = dispatch({
        type: 'HERO_SKILL',
        unitId,
        skillId,
        targetX: coords.x,
        targetY: coords.y,
        /*
         * 点在哪张图。跨图技能（轨道观测/炮击、轨道空降）的落点不在施法者那张图上，
         * 只带坐标的话规则层只能猜——而格号不通用（地球 20 宽的 i=45 和
         * 空间站 5 宽的 i=45 不是一个位置）。这里直接报当前看着的那张。
         */
        targetBoard: activeBoardId,
        // 需要输入值的技能（钉头七箭书）：把"点按钮那一刻填的值"带进瞄准后的这一发
        input: boardOperation.pendingSkill?.input,
      }, { deferRefresh: true });

      // 放完之后还放不放得出去：
      //   · 成功 + 还能连发（multiCast）→ 留在瞄准模式，下一发直接点方向
      //   · 成功 + 次数/冷却已经不够     → 退出，回到普通操作
      //   · 失败（dispatch 已经 toast 了原因）→ 也退出，别让玩家困在一个必然失败的模式里
      if (!(ok && canRepeatSkill(unitId, skillId))) {
        boardOperation.pendingSkill = null;
        /*
         * 跨图技能放完了要把画面**切回施法者那张图**（2026-12-03）。
         *
         * 否则玩家站在空间站点地球放遥感，放完人还停在地球上——他下一步
         * 想做的是"继续操作那座站"，却要先自己找回去。轨道空降会更明显：
         * 两个单位天天用，每次空降完都停在地面。
         *
         * **连发时不切**（上面的 `canRepeatSkill` 分支）：还在瞄准模式里，
         * 切走等于每发都要重新找图。
         */
        const back = caster ? boardIdOf(caster) : undefined;
        if (back && back !== activeBoardId && hasBoard(state, back)) switchBoard(back);
      }
    } else {
      // 方向型点到 4 格之外、或全图选点点到自己脚下：取消施法
      boardOperation.pendingSkill = null;
      toast('已取消施法');
    }
    refreshSelection(); // 恢复常规的移动/攻击高亮
    render();
    return; // 阻断后续的逻辑
  }

  // 0.15) 正在等待设备选点（弹射钩索）
  if (boardOperation.pendingDevice && coords) {
    const { unitId, deviceId } = boardOperation.pendingDevice;
    boardOperation.pendingDevice = null;
    const self = state.units.find((x) => x.id === unitId);
    // 点回自己脚下 = 放弃：钩索"落点等于原地"本来就是非法目标，
    // 与其让规则层回一句"已经在那一格了"，不如当取消。
    if (self && coords.x === self.x && coords.y === self.y) {
      toast('已取消');
    } else {
      dispatch({ type: 'USE_DEVICE', unitId, deviceId, x: coords.x, y: coords.y }, { deferRefresh: true });
    }
    refreshSelection();
    render();
    return;
  }

  /*
   * 上帝模式的棋盘点击（2026-12-14 G5 统一后的口径）——**排在非地球分支之前**：
   *
   *   · **有笔刷**（兵种／城／地形／橡皮）→ 落子 / 刷地形，交 `onGodClick`；
   *     哪张图都一样（`godPaintAt` 按 `activeBoardId` 落，以前月球上点一下
   *     会被下面的非地球分支接走 → 只弹一句地形名，落不了子）。
   *   · **空手** → 落到普通点击路径（选中 / 走子 / 开火 / 强制移动），
   *     地球、月球同一套。
   *
   * 以前是一条旁路：`if (!godInControl()) onGodClick(); else 走普通`——
   * `godInControl()` = `godPlay !== null && !godRunning && godBrush.kind === 'none'`，
   * 把"有没有笔刷"和"能不能操控"揉在一个布尔里。现在分开：笔刷只看
   * `godBrush.kind`；"能不能走普通路径"的判定（AI 在走 / 没轮到我）在下面。
   */
  if (state.config.godMode === true && !replay) {
    if (godBrush.kind !== 'none') {
      onGodClick(e);
      return;
    }
    if (godRunning || godPassing) {
      toast(godRunning ? 'AI 正在打，请先点击「停止」' : '对方回合行动中，请稍候');
      return;
    }
    if (!godMyTurn()) {
      toast(`当前为${state.players[state.current].name}（AI）回合，请稍候`);
      return;
    }
    // 上一次"交给 AI"那句结论到这儿就过期了：局面马上就要被你自己改。
    // 不清的话它会一直占着状态行，把刚加的"这支兵还剩什么"压住。
    if (godResult) {
      godResult = '';
      godSig = '';
    }
    /*
     * 原来还有一段"空手点空地＝toast 地形名 + 选中这格"的探测。
     * G4 之后属性卡（含地形说明）回到了「战场概览」，走普通路径点空地就会
     * 选中这格并在侧栏出地形卡——不用再弹一句 toast 了。
     */
  }

  // 非地球棋盘使用当前地图的坐标和单位。
  if (activeBoardId !== EARTH) {
    const at = coords;
    if (!at) return;
    const id = activeBoardId;
    const board = boardOf(state, id);
    if (at.x < 0 || at.y < 0 || at.x >= board.w || at.y >= board.h) return;

    if (boardOperation.buildPlan) {
      const plan = boardOperation.buildPlan;
      // 和地球那处同一个拦法（第三课目前只在 10×14 的地球图上，这里留着对称）
      if (tutorial.tutorialOn() && !tutorial.tutorialAllowsBuild(state, at.x, at.y)) {
        toast('请将箭塔建在高亮格附近，以拦截来敌');
        return;
      }
      const built = dispatch({
        type: 'BUILD',
        unitId: plan.unitId,
        unitType: plan.type,
        x: at.x,
        y: at.y,
      }, { deferRefresh: true });
      if (built) boardOperation.buildPlan = null;
      refreshSelection();
      render();
      return;
    }

    if (!replay && (boardOperation.forceMode === 'attack' || mouse?.shiftKey)) {
      const striker = forceSource();
      if (striker && fireAtBridge(striker, at)) return;
      if (striker && boardOperation.forceMode === 'attack') {
        toast('这一格没有能攻击的桥梁');
        return;
      }
    }

    const cell = idxOn(state, id, at.x, at.y);
    const sel = selectedUnit(state);
    // 优先移动：只要当前选中单位能合法走到这一格（含友军建筑/甲板或不同层单位），直接走上去
    if (!replay && !aiBusy() && sel && commandsSide(sel.owner) && boardIdOf(sel) === id && !sel.acted && reach.includes(cell)) {
      if (dispatch({ type: 'MOVE', unitId: sel.id, x: at.x, y: at.y })) return;
    }

    const here = state.units.filter((u) => boardIdOf(u) === id && coversTile(state, u, at.x, at.y));
    // 和地球那条一致：兵压在建筑上面，先选兵
    const pick =
      here.filter((u) => state.unitTypes[u.type]?.category !== 'building').at(-1) ?? here.at(-1);

    // 点空地、手上又选着自己的人：下移动命令（走不走得通由规则层说）
    if (!pick && !replay && !aiBusy() && sel && commandsSide(sel.owner) && boardIdOf(sel) === id && !sel.acted) {
      if (dispatch({ type: 'MOVE', unitId: sel.id, x: at.x, y: at.y })) return;
    }

    // 空地也要交给侧栏，让空间站上的虚空格可以看地形详情。
    selection = pick ? { kind: 'unit', id: pick.id } : { kind: 'tile', x: at.x, y: at.y };
    aimTiles = [];
    skillThreatTiles = [];
    refreshSelection();
    if (!pick) {
      const tile = board.tiles[at.y * board.w + at.x];
      if (tile) toast(TERRAIN_NAMES[tile.terrain] ?? tile.terrain);
    }
    render();
    return;
  }

  /*
   * 复盘里点棋盘只有一个意思：**看看这个兵现在是什么样**。
   *
   * 走子/开火那条路整段跳过——`state` 是历史帧，改它就等于篡改别人的对局。
   * 只保留选中，因为"这一步它为什么这么走"十有八九要从属性卡上的
   * 光环、加成、剩余行动次数里找答案。
   */
  if (replay) {
    const at = coords;
    if (!at) return;
    const here = stackAt(at.x, at.y);
    if (here.length > 0) {
      selection = { kind: 'unit', id: pickUnitId(at, false)! };
    } else {
      /*
       * 城里没站兵的那几格要能点开城。
       *
       * 复盘最常问的一句是"这一步它为什么不敢压上去"，答案往往在城的耐久和
       * 时代上（攻城伤害 = 攻击 − 护甲）。而城不是单位，不在这条 `stackAt` 里，
       * 不单独认一下的话，城市卡在复盘里永远打不开。
       */
      const city = cityAt(viewNow().state, at.x, at.y);
      selection = city ? { kind: 'city', id: city.id } : { kind: 'tile', x: at.x, y: at.y };
    }
    // 只换选中，不重算可达格/目标：那两样会让棋盘看起来像能操作
    reach = [];
    targets = [];
    siege = [];
    render();
    return;
  }
  // AI 正在行动：不许下子，但"看"必须留着。
  //
  // 对手思考、走子、开火，这一段能持续十几秒；以前整块 return，
  // 玩家在这段时间里点什么都没反应，只能干等。
  //
  // 上帝模式里**不拦**——那里 `state.current` 是收容物席（controller=ai）时
  // 你也该能点棋盘看看；真要让收容物走手，点「结束回合」就行（见 dispatch 里那段）。
  if (aiBusy() && !godMode()) {
    inspectAt(coords);
    return;
  }

  // 强制键分两种：按住 Alt/Shift 是一次性修饰键；按钮扣住的模式（forceMode）持续。
  //
  // 这里**不能**再清 forceMode——旧语义"上膛一次、点一下就用掉"正是
  // "强制移动被别的交互打断"的根源（见 forceMode 的注释）。
  const latched = boardOperation.forceMode;
  const wantMove = latched === 'move' || mouse?.altKey === true;
  const wantAttack = latched === 'attack' || mouse?.shiftKey === true;
  const hatch = choosingEgg() ? eggPlacement(state) : undefined;
  const placingEgg = !!hatch?.cells.length;
  /* 有「碾压」的单位：点可达格**优先移动**（2027-01-02 用户定）。
   * 它们的可达格常被射程覆盖（红格/红框），以前点上去会被"优先攻击"抢走——
   * 想碾过去得先点「强制移动」。现在按可达格走，想打就 Shift / 强制攻击。
   * 这里同时让下面的 `coordsFromEvent(e, targets)` 不吃掉点击，否则红框那一层
   * 的 targetUnitId 会把"走"改写成"打"。 */
  const crushes = hasCrushAbility(state, selectedUnit(state));
  if (targets.length && (latched === 'attack' || !wantMove) && !placingEgg &&
    !boardOperation.pendingSkill && !boardOperation.pendingDevice && forceSource()) {
    if (!keyed) {
      const preferMove = crushes && !wantAttack ? coordsFromEvent(e) : null;
      const moveHere = preferMove && reach.includes(idxOn(state, activeBoardId, preferMove.x, preferMove.y));
      if (!moveHere) coords = coordsFromEvent(e, targets);
    }
  }

  // 0) 正在选下水点：点亮的格子就是答案，点别处就当取消。
  // 排在最前面，因为它是一个"已经上膛"的操作——这时候点棋盘的意思
  // 一定是"从这儿下水"，不该被下面任何一条选择逻辑抢走。
  if (boardOperation.spawnPlan) {
    const spot = coords ? idxOn(state, EARTH, coords.x, coords.y) : -1;
    if (coords && spot >= 0 && boardOperation.spawnPlan.cells.includes(spot)) {
      const { cityId, campId, type } = boardOperation.spawnPlan;
      boardOperation.spawnPlan = null;
      dispatch({ type: 'RECRUIT', cityId, unitId: campId, unitType: type, x: coords.x, y: coords.y }, { deferRefresh: true });
      refreshSelection();
      render();
      return;
    }
    boardOperation.spawnPlan = null;
    render();
  }

  // 0.4) 模式扣住了：这一下只按那一个动词解释，绝不落到"选中"上去。
  //
  // 这是"强制移动优先级不足"的正面修法。以前强制是一次性的，第二下点击就
  // 回到普通语义，于是点到别的单位就把手上的兵换掉。现在只要模式还在，
  // 任何一格都只有两种结局：照做，或者被明确拒绝——选择与指令一律不做。
  const city = coords && (coords.cityId ? cityById(state, coords.cityId) : cityAt(state, coords.x, coords.y));
  const forcedFrom = latched && coords ? forceSource() : null;
  const source = forceSource();
  if (source && coords && !coords.cityId && !wantMove && targets.length > 1 &&
      !boardOperation.buildPlan && !boardOperation.loadPlan && !boardOperation.unloadPlan &&
      !boardOperation.pendingSkill && !boardOperation.pendingDevice && !placingEgg) {
    const { x, y } = coords;
    const options = stackAt(x, y).filter(u => targets.includes(u.id));
    if (options.length > 1) {
      chooseStackTarget(state, options, targetId => {
        if (source === forceSource() && targets.includes(targetId)) {
          dispatch({ type: 'ATTACK', unitId: source, targetId, x, y });
        }
      });
      return;
    }
  }
  if (latched && coords && forcedFrom) {
    const cell = idxOn(state, EARTH, coords.x, coords.y);
    if (latched === 'move') {
      if (reach.includes(cell)) {
        // 模式不清：下一格还按"走上去"解释，连点几下都是同一个意思
        dispatch({ type: 'MOVE', unitId: forcedFrom, x: coords.x, y: coords.y });
        return;
      }
      toast(moveRefusal(coords));
      return;
    }
    // 强制攻击：先在这一格里找我打得到的那个——包括压在我身下的那个。
    // 飞行单位停在敌人头顶时，"打它"和"飞到它那格"落在同一格上，
    // 所以这里的顺序是先目标、后走位。
    const targetId = coords.cityId ? undefined :
      coords.targetUnitId ?? stackAt(coords.x, coords.y).find((u) => targets.includes(u.id))?.id;
    if (targetId) {
      dispatch({
        type: 'ATTACK',
        unitId: forcedFrom,
        targetId,
        x: coords.x,
        y: coords.y,
      });
      return;
    }
    const attacker = selectedUnit(state);
    if (city && attacker && siege.includes(city.id)) {
      const action = cityAttackAt(state, attacker, city, coords);
      if (action) dispatch(action);
      else toast('请选择射程内的城墙');
      return;
    }
    if (fireAtBridge(forcedFrom, coords)) return;
    toast('这一格没有能打的目标（再点一次按钮可以退出强制模式）');
    return;
  }

  const unitId = selectedUnitId();

  // 0.5) 强制移动（按住 Alt 的那条路）：无视这一格上压着谁，直接按"走上去"解释。
  //
  // 和上面 0.4 是同一个动词的两条入口：0.4 是按钮扣住的模式，这一条是一次性
  // 的修饰键，也是模式因为"轮不到我 / 手上在选址"而不成立时的后备。
  // 两处都必须"成或明确拒绝，绝不落到选中"，否则压在格子上那枚棋子又把话抢走了。
  //
  // 桥不用修饰键了：桥面可达时直接点就算"走上去"（见 1.2），因为桥没有
  // 自己的操作面板，选中它从来都不是玩家想要的。
  if (
    wantMove &&
    coords &&
    !watching() &&
    myTurn() &&
    !state.config.commanderMode &&
    unitId &&
    !boardOperation.buildPlan &&
    !boardOperation.loadPlan &&
    !boardOperation.unloadPlan
  ) {
    const cell = idxOn(state, EARTH, coords.x, coords.y);
    if (reach.includes(cell)) {
      dispatch({ type: 'MOVE', unitId, x: coords.x, y: coords.y });
      return;
    }
    toast(moveRefusal(coords));
    return;
  }

  // 统一普通点击决策上下文（不提前调用 pickUnitId，避免在移动/开火时污染同格翻层状态）
  const canControlNow = myTurn() && !watching() && !state.config.commanderMode && Boolean(unitId);
  const inPlan = Boolean(
    boardOperation.buildPlan ||
    boardOperation.loadPlan ||
    boardOperation.unloadPlan ||
    // 无合法橙格时要能正常移动和攻击，先腾出一个空中位置。
    placingEgg,
  );
  const cell = coords ? idxOn(state, EARTH, coords.x, coords.y) : -1;
  const stackHere = coords ? stackAt(coords.x, coords.y) : [];
  const attackTargetsHere =
    canControlNow && !inPlan && coords && !coords.cityId
      ? stackHere.filter((u) => targets.includes(u.id))
      : [];
  const nonBridgeTargetsHere = attackTargetsHere.filter((u) => !isBridgeDef(utype(state, u.type)));
  const canWalkHere =
    canControlNow &&
    !inPlan &&
    Boolean(coords) &&
    (reach.includes(cell) || onlineExploreAt(unitId!, coords!.x, coords!.y));

  // 1.1) 带「碾压」的单位 + 可达格 → **优先移动**（2027-01-02 用户定）。
  //      它们的可达格常被射程覆盖（红格/红框），以前点上去会被「先开火」抢走，
  //      想碾过去得先点「强制移动」。现在点可达格就走；要打就按住 Shift / 强制攻击。
  //      走在这里（桥面走子那段之前）：被碾压的敌人所在格本来就在 reach 里，走上去会碾死它。
  if (canWalkHere && coords && unitId && !wantAttack && hasCrushAbility(state, selectedUnit(state))) {
    dispatch({ type: 'MOVE', unitId, x: coords.x, y: coords.y });
    return;
  }

  // 1.2) 点在**可达的桥面**上（且桥上没有可攻击的敌方非桥单位）：默认走上桥，拆桥按住 Shift 或强制攻击。
  const bridgeWalk =
    canWalkHere && !wantAttack && nonBridgeTargetsHere.length === 0
      ? stackHere.find((u) => isBridgeDef(utype(state, u.type)))
      : undefined;

  // 这一格上真正要开火的敌方目标：包含与友军/自身同格叠放的敌人，不再要求切「强制攻击」
  const resolvedAttackTargetId =
    canControlNow && !inPlan && coords && !coords.cityId && !bridgeWalk
      ? (coords.targetUnitId && targets.includes(coords.targetUnitId)
        ? coords.targetUnitId
        : (nonBridgeTargetsHere[0]?.id ?? attackTargetsHere[0]?.id))
      : undefined;

  if (wantAttack && coords && !resolvedAttackTargetId) {
    const striker = forceSource();
    if (striker && fireAtBridge(striker, coords)) return;
  }

  if (bridgeWalk && coords && unitId) {
    dispatch({ type: 'MOVE', unitId, x: coords.x, y: coords.y });
    // 敌桥既能走又能打，两种点法差一个 Shift——不说一句，玩家会以为"打不了"
    if (bridgeWalk.owner !== me()) toast('走上桥面了。想拆这座桥：按住 Shift 点它');
    return;
  }

  // 观战位：两边都不归我，所以"点单位看属性"要对双方都成立；
  // 城市和地形照样能点开看，但一律不给按钮。
  if (watching()) {
    inspectAt(coords);
    return;
  }

  // 指挥官模式：这一方的走位与开火归 AI —— 但"看"是人该有的权利。
  if (state.config.commanderMode) {
    inspectAt(coords);
    return;
  }
  // 对方行动阶段（联机等对手提交）：同样只能看。
  if (!myTurn()) {
    const hitsUnit = stackHere.length > 0;
    const hitsCity = coords ? Boolean(cityAt(state, coords.x, coords.y)) : false;
    if (!hitsUnit && !hitsCity && unitId) {
      if (!roomSession.isWriting) clearSelection();
      toast(turnWaitMessage());
      return;
    }
    inspectAt(coords);
    return;
  }

  // 正在选址：点哪儿就让建造者在那儿开工
  if (boardOperation.buildPlan) {
    if (!coords) return;
    if (tutorial.tutorialOn() && !tutorial.tutorialAllowsBuild(state, coords.x, coords.y)) {
      toast('请将箭塔建在高亮格附近，以拦截来敌');
      return;
    }
    const ok = dispatch({
      type: 'BUILD',
      unitId: boardOperation.buildPlan.unitId,
      unitType: boardOperation.buildPlan.type,
      x: coords.x,
      y: coords.y,
    }, { deferRefresh: true });
    if (ok) {
      boardOperation.buildPlan = null;
      refreshSelection();
      render();
    }
    return;
  }

  // 1.5) 装卸模式：这两件事优先于普通移动、攻击与选中单位
  if (boardOperation.loadPlan) {
    const ferry = state.units.find((u) => u.id === boardOperation.loadPlan);
    const hitId = coords?.cityId ? null : coords?.targetUnitId ?? pickUnitId(coords, false);
    const directCargo = hitId ? state.units.find((u) => u.id === hitId) : null;
    // 同格若有友军空军悬停在待上船陆军头顶，直接穿透找到贴着船的己方陆军
    const cargo =
      ferry && directCargo && directCargo.owner === ferry.owner && distBetweenUnits(state, ferry, directCargo) === 1
        ? directCargo
        : ferry && coords
          ? stackHere.find(
              (u) => u.id !== ferry.id && u.owner === ferry.owner && distBetweenUnits(state, ferry, u) === 1,
            ) ?? directCargo
          : directCargo;
    if (
      ferry &&
      cargo &&
      cargo.owner === ferry.owner &&
      distBetweenUnits(state, ferry, cargo) === 1
    ) {
      dispatch({ type: 'LOAD', unitId: ferry.id, cargoId: cargo.id }, { deferRefresh: true });
      boardOperation.loadPlan = null;
      refreshSelection();
      render();
      return;
    }
    if (ferry) {
      toast('点一个贴着船的己方陆军');
      return;
    }
    boardOperation.loadPlan = null;
  }

  if (boardOperation.unloadPlan) {
    const plan = boardOperation.unloadPlan;
    const ferry = state.units.find((u) => u.id === plan.unitId);
    const cargoId = plan.cargoId;
    if (ferry?.cargo?.some((c) => c.id === cargoId) && coords && distToUnit(state, coords, ferry) === 1) {
      const ok = dispatch({
        type: 'UNLOAD',
        unitId: ferry.id,
        cargoId,
        x: coords.x,
        y: coords.y,
      }, { deferRefresh: true });
      boardOperation.unloadPlan = null;
      const landed = ok ? state.units.find((u) => u.id === cargoId) : undefined;
      if (landed && landed.acted === false) selectUnit(landed);
      else {
        refreshSelection();
        render();
      }
      return;
    }
    if (ferry) {
      toast('点船边一格空地');
      return;
    }
    boardOperation.unloadPlan = null;
  }

  // 手里有蛋且点中合法落蛋格（橙格）：优先落蛋，不被悬停空军抢走
  if (coords && hatch?.cells.includes(cell)) {
    dispatch({ type: 'PLACE_EGG', x: coords.x, y: coords.y });
    return;
  }

  // 1) 可攻击的敌方目标（含同格压在友军/己方脚下或头顶的目标）→ 直接开火
  if (resolvedAttackTargetId && unitId) {
    dispatch({
      type: 'ATTACK',
      unitId,
      targetId: resolvedAttackTargetId,
      x: coords?.x,
      y: coords?.y,
    });
    return;
  }

  // 2) 攻城优先（含敌城上空悬停友军空军时，只要该格在射程内仍直接攻城）
  if (coords && city && unitId && !inPlan && siege.includes(city.id)) {
    const attacker = selectedUnit(state);
    const action = attacker && cityAttackAt(state, attacker, city, coords);
    if (action) {
      dispatch(action);
      return;
    }
    if (!canWalkHere && !stackHere.some((u) => u.owner === me())) {
      toast('请选择射程内的城墙');
      return;
    }
  }

  // 2.5) 明确点中斜俯视城市铭牌 / 城体（未落到可达城格或单位标上）→ 打开城市面板
  //      2026-12-31：这一格上若有单位，也要走同格循环（先翻单位 → … → 城市），
  //      不能因为 picked 带 cityId 就直接开城（这样翻不到单位）。
  if (coords?.cityId && city && !coords.cityOccupied && stackHere.length === 0) {
    selectCity(city.id);
    return;
  }

  // 4) 可达格 → 移动（优先于选中该格上的友军建筑、不同层友军或当前打不到的敌军，无需再切「强制移动」）
  //    · 同层友军单位与自身所在格天然不在 reach 内，点击仍会正常切换选中或同格翻层
  //    · 若想在已选中单位时直接查看/选中可达格上的友军建筑或单位，右键即可只读选中
  if (canWalkHere && coords && unitId) {
    if (tutorial.tutorialOn() && !tutorial.tutorialAllowsMove(state, coords.x, coords.y)) {
      toast('请先移动到高亮格（敌方农民身旁）');
      return;
    }
    dispatch({ type: 'MOVE', unitId, x: coords.x, y: coords.y });
    return;
  }

  // 4) 点到了单位（不可移动上去且不可攻击的友军/敌军/建筑，或同格翻层）→ 选中 / 查看
  //    2026-12-31：**总是走同格循环**（`pickUnitId`）——原来 `coords.cityId` 存在时直接跳过
  //    循环、第一下就开城，于是「城 4 格全占 / 徽章命中」时就永远翻不回单位；
  //    也导致城里站了 1 个兵、那格不是 cityOccupied 时翻不到城（反过来）。
  //    循环顺序由 `pickUnitId` 里的 `cyclePick` 定：空中层 → 陆军 → 建筑 → 城市 → 海军 → 水下 → 地形。
  const clickedUnitId = coords?.targetUnitId ?? pickUnitId(coords, wantAttack);
  if (clickedUnitId) {
    const u = viewNow().state.units.find((x) => x.id === clickedUnitId);
    if (u) {
      if (opensActionTab(u)) selectCampDefault(u);
      else selectUnit(u);
      return;
    }
  }

  if (!coords) return;
  if (hatch?.cells.length) {
    toast(hatch.caption);
    return;
  }

  // 5) 同格循环翻到「城市」→ 打开城市面板；翻到「地形」→ 选中这一格（面板显示地形卡 + 地上的物品）；
  //    都没停在 city/tile 上（比如这一格没单位没城）→ 落到下面的兜底（点空地看地形）。
  //    2026-12-31 用户：循环顺序 = 空中层 → 陆军 → 建筑 → 城市 → 海军 → 水下 → 地形；
  //    任何一格都参与（不再要求「城 4 格全占」`cityOccupied`）。
  //    注意：判「翻到地形」要先于「城 4 格全占 → 直接开城」——否则城全占时地上有物品
  //    就永远轮不到地形。
  const pickStoppedOnTile =
    boardOperation.pickState != null &&
    boardOperation.pickState.key === coords.y * earthW(state) + coords.x &&
    boardOperation.pickState.ids[boardOperation.pickState.index]?.startsWith('tile:') === true;
  if (pickStoppedOnTile) {
    // 直接落到「选中这一格」分支（面板显示地形卡 + 地上的物品）；别走 city 那条。
    // pickState 不动（下次点击接着往下翻，回到第一个单位）。
    const keepPick = boardOperation.pickState;
    clearSelection();
    boardOperation.pickState = keepPick;
    selection = { kind: 'tile', x: coords.x, y: coords.y };
    render();
    return;
  }
  if (city) {
    // 城格（停在城市项 / 城 4 格全占 / 这一格本来就只有城）→ 打开城市；
    // 上面已经把「翻到地形」拦住了，走到这里就一定是该开城的那一下。
    selectCity(city.id);
    return;
  }

  /*
   * ── 点到一座**拆不掉的桥**时说清楚为什么（2026-12-07）──────────────
   *
   * 用户实机报：「现在的桥还是地形桥，也拆不掉。」
   *
   * 其实那一刻他说的是两件事：地图自带的桥（`source: 'map'`）真的拆不掉，
   * 而"拆不掉"这件事**界面上一句解释都没有**——玩家只会以为是 bug 或者
   * 自己不会操作。
   *
   * 桥有两种，能力完全不同：
   *   · `{ source: 'map' }`    地图画的 `=`。**没有耐久、没有单位、打不掉**，
   *    它是"地形"，不是"设施"；
   *   · `{ source: 'built' }`  造出来的。有血、能被攻击。
   *
   * 玩家分不出这两种（长得一模一样、也没有任何标记），所以必须用一句话说清。
   * **必须排在"4) 可达格 → 移动"之后**（2026-12-08 修）：普通点击走的是第 4 段，
   * 前面两个 MOVE 分支都要 `wantMove`（按住 Alt / 锁定强制移动）才进得去。
   * 这段原先排在第 4 段之前，于是点地图桥先弹提示并 return，
   * 玩家永远走不上桥——"建造的桥能走、地图桥不能走"就是这么来的。
   */
  if (coords && myTurn() && !watching()) {
    const tileHere = tileAtOn(state, activeBoardId, coords.x, coords.y);
    const br = bridgeAt(tileHere);
    if (br?.source === 'map') {
      toast('这是地图上原有的桥，拆不掉。只有建造出来的桥能拆。');
      return;
    }
  }

  // 6) 点空地 → 看看这块地是什么
  // 2026-12-30：这一轮循环可能刚翻到「地形」（pickState 正停在地形项上）——
  // clearSelection() 会把 pickState 清掉，下次点击又从第一个单位开始、永远翻不到地形。
  // 所以这里记住这一格；下次点到同一格时把循环接着往下翻（见 onBoardClick 开头）。
  const prevPick = boardOperation.pickState;
  clearSelection();
  if (prevPick && prevPick.key === coords.y * earthW(state) + coords.x) boardOperation.pickState = prevPick;
  selection = { kind: 'tile', x: coords.x, y: coords.y };
  render();
}

function onlineExploreAt(id: string, x: number, y: number): boolean {
  if (!room || !myTurn() || !state.fog || !roomVisibility || !hidesTerrainInFog(state.config.expansionIds)) return false;
  const unit = state.units.find((candidate) => candidate.id === id);
  if (!unit || unit.owner !== room.seat || boardIdOf(unit) !== activeBoardId || !canMove(unit)) return false;
  const board = boardOf(state, activeBoardId);
  const cell = idxOn(state, activeBoardId, x, y);
  if (board.tiles[cell]?.terrain !== 'void' || roomVisibility[activeBoardId]?.includes(cell)) return false;
  // 只尝试移动力范围内的盲探，不推测迷雾下的地形和单位。实际路径由服务端判定。
  const dx = Math.abs(x - unit.x), dy = Math.abs(y - unit.y);
  const distance = 'wrap' in board && board.wrap === true
    ? Math.min(dx, board.w - dx) + Math.min(dy, board.h - dy) : dx + dy;
  return distance > 0 && distance <= movePower(state, unit);
}

/**
 * 星图相关的动作。
 *
 * 独立成一个函数、由 `handleAction` 的**开头**分发，而不是塞进那个大 switch：
 * 星图是"叠在棋盘上的一层视图"，不是对局动作，混在一起既难找，也容易像
 * 上一版那样被插到 `handleReplayAction` 的 switch 里——按钮点下去毫无反应，
 * 因为那条路只在 `rp-` 前缀时才走。
 */
function handleStarAction(act: string, el: HTMLElement): void {
  switch (act) {
    case 'star-open':
      if (!hasSpaceWar()) {
        toast('本局未启用「太空时代」，无星图可查看');
        return;
      }
      if (!starLayout(state)) {
        toast('当前对局仅有一张地图，无星图可查看');
        return;
      }
      starOpen = true;
      starSel = null;
      /*
       * 2026-12-14 G4：星图卡是普通面板里的一张卡（`card 'star'`）。
       * 上帝模式默认停在货架页，星图又盖在棋盘上——不切到「战场概览」
       * 就找不到星图那张卡（以前星图一开会特判 renderPanel，现在没有那个分支了）。
       */
      if (godMode()) { godTab = 'panel'; godTop = 'normal'; }
      render();
      return;
    case 'star-close':
      starOpen = false;
      starSel = null;
      render();
      return;
    case 'star-node':
      starSel = { kind: 'node', id: el.dataset.id ?? '' };
      render();
      return;
    case 'star-lane':
      starSel = { kind: 'lane', id: el.dataset.id ?? '' };
      render();
      return;
    case 'star-go': {
      const id = el.dataset.id;
      if (!id || !hasBoard(state, id)) return;
      starOpen = false;
      starSel = null;
      // 已经在这张图上：switchBoard 会直接返回，那就自己重画一次把覆盖层收掉
      if (id === activeBoardId) render();
      else switchBoard(id);
      return;
    }
    case 'star-rename': {
      /*
       * 改名不在 action 流里（没有这种动作类型），所以**回放里禁止**：
       * 回放是按动作重演的，名字却直接写在 state 上，重演会抹掉它，
       * 表现是"我改的名字过一会儿自己变回去了"。
       */
      if (replay) {
        toast('回放里不能改名字');
        return;
      }
      const id = el.dataset.id;
      if (!id) return;
      const cur = state.boards?.[id]?.name ?? '';
      const next = window.prompt('给这座空间站起个名字（最多 14 个字）', cur);
      if (next === null) return;
      const err = renameStation(state, id, next);
      if (err) {
        toast(err);
        return;
      }
      // 面板标题也读这个名字，重画一次就全同步了
      cachedView = null;
      render();
      return;
    }
  }
}

function handleAction(act: string, el: HTMLElement): void {
  // 复盘控件先处理：它在"对局已经结束/不该能操作"的时候仍然要能按，
  // 所以不能跟着下面那堆对局动作一起被挡掉
  if (act.startsWith('rp-')) {
    replayPlayback.handleReplayAction(act, el);
    return;
  }
  if (act === 'wiki-term') {
    const term = el.dataset.term ?? '';
    openManualFlow({ initialTab: 'abilities', initialQuery: term });
    return;
  }
  if (act === 'locate-fire') {
    const x = Number(el.dataset.x), y = Number(el.dataset.y);
    if (!replay && !spectating() && me() === state.current && Number.isInteger(x) && Number.isInteger(y)) {
      locateObjective(x, y);
    }
    return;
  }
  if (act === 'locate-objective') {
    topbarEl.querySelector<HTMLElement>('[data-ref="goal-info"]')?.hidePopover?.();
    if (room || replay || me() !== 'A') return;
    const pt = levelObjectivePoints(state, 'A')[Number(el.dataset.index)];
    if (pt) locateObjective(pt.x, pt.y);
    return;
  }
  /*
   * 困难详情弹层里的「重新开始」（2026-12-27 用户）：挑战失败时快捷重开。
   * 重开同一关、同配置（含已勾的困难项）、同种子——和战报卡的「同图重试」同一条路。
   * 放在复盘闸之前：复盘里这个按钮本来也不出现（面板只在 challengeProgress 有值且不是复盘时给）。
   */
  if (act === 'restart-challenge') {
    topbarEl.querySelector<HTMLElement>('[data-ref="goal-info"]')?.hidePopover?.();
    if (room || replay || state.config.godMode || state.config.examId || state.lootOwner || state.config.extractZoneId) return;
    /*
     * 和战报卡的「同图重试」同一条路：用本局开局那份配置重开（同种子），不是拿当前局面。
     * `recordingStart` 只有开了「详细数据」才存；没开时退回当前 `state.config`
     * （配置本身不会随着对局被改写，困难挑战勾选、关卡 id 都在里面）。
     */
    const cfg = recordingStart?.config ?? state.config;
    launchMatch(cfg, state.seed);
    toast('已重新开始这一关');
    return;
  }
  if (act.startsWith('idle-')) return handleOrder(act, el);
  if (act === 'next-idle' || act === 'focus-ready') {
    focusNextIdleUnit();
    return;
  }
  // 星图是只读视图，不走对局那道闸（复盘里也要能开）
  if (act.startsWith('star-')) {
    handleStarAction(act, el);
    return;
  }
  /*
   * 复盘里除了"看"，别的对局动作一律不接。
   *
   * 不能只靠 `dispatch` 那道闸：侧栏里有一半按钮根本不走 dispatch
   * （撤回直接弹 undoStack、联机直接换 state、参谋部直接排队列）。
   * 逐个去堵必然漏，所以在这儿统一拦——只放行和"改这一局"无关的事：
   * 规则书、反馈、回首页，以及装这三件的「设置」弹窗本身
   * （它里面的「导出」由 settingsHtml 的 replay 参数自己收起来）。
   */
  if (replay) {
    /*
     * 星图不在这张名单里：它在上面就前置分发掉并 return 了，
     * 压根走不到这道闸（`star-*` 不改这一局的任何东西，复盘里也能开）。
     *
     * `new-match`（Alt+N / 设置里的「新对局」）要放行：它和 `new-game` 一样是
     * "离开这一局"，先 exitReplay 再开面板，所以算无害。
     */
    // 复盘看定位点时允许调整镜头。回放过程中对局和镜头存档仍处于暂停状态。
    const harmless =
      act === 'zoom-in' || act === 'zoom-out' || act === 'zoom-fit' ||
      act === 'board-angle' || act === 'board-angle-left' || act === 'board-angle-right' || act === 'board-angle-reset' ||
      act === 'manual' ||
      act === 'feedback' ||
      act === 'new-game' ||
      act === 'new-match' ||
      act === 'drawer-toggle' ||
      act === 'clear-selection' ||
      act === 'dock-open' ||
      act === 'settings';
    if (!harmless) {
      toast('当前处于复盘模式，如需继续对局请先「退出复盘」');
      return;
    }
    // 「回首页」「新对局」都是"离开这一局"：先把借来的 state 还回去再放行。
    // 不还原的话，开局面板拿到的 `state.config` 是**别人那局**的配置。
    if (act === 'new-game' || act === 'new-match') exitReplay();
  }
  const unitId = selectedUnitId();
  switch (act) {
    case 'drawer-toggle':
      sideDrawer.toggleDrawer();
      return;
    case 'clear-selection':
      sideDrawer.clearSelectionAndDrawer();
      return;
    case 'dock-open':
      /*
       * 2026-12-14 G4：上帝模式下点「阵营 / 战报 / 说明」→ 先切到「战场概览」页。
       * 三颗按钮要打开的东西（对局与阵营 / 战报 / 操作说明）都是普通面板里的卡，
       * 停在货架页时点它们什么也看不到。
       */
      if (godMode()) { godTab = 'panel'; godTop = 'normal'; }
      sideDrawer.openDesktopDock(el);
      return;
    case 'combat-aim': {
      boardOperation.combatInspectMode = !boardOperation.combatInspectMode;
      clearCombatPreview();
      if (boardOperation.combatInspectMode) sideDrawer.collapseDrawer();
      render();
      if (boardOperation.combatInspectMode) toast('点一个红框目标查看交锋结果，确认后再攻击');
      return;
    }
    case 'force-move':
    case 'force-attack': {
      // 点一下进入、再点同一下退出；点另一个就直接切过去。
      // 若当前选中单位已处于无法移动/无法攻击状态，不再允许锁进对应的强制模式。
      const want: 'move' | 'attack' = act === 'force-move' ? 'move' : 'attack';
      if (boardOperation.forceMode === want) {
        boardOperation.forceMode = null;
        render();
        toast('已退出强制模式');
        return;
      }
      const curUnit = selectedUnit(state);
      if (want === 'move' && reach.length === 0) {
        boardOperation.forceMode = null;
        render();
        toast('该单位当前无法移动');
        return;
      }
      if (want === 'attack' && (!curUnit || !canAttack(curUnit))) {
        boardOperation.forceMode = null;
        render();
        toast('该单位当前无法攻击');
        return;
      }
      boardOperation.forceMode = want;
      render();
      if (boardOperation.forceMode === 'move') {
        toast('强制移动：点可达格就走上去，再点一次按钮退出');
      } else {
        toast('强制攻击：点目标就开火，再点一次按钮退出');
      }
      return;
    }

    case 'order-add': {
      // 指挥官模式：产兵面板上的按钮不再是"立刻造"，而是"排进队列"
      enqueueOrder(el.dataset.type ?? '', el.dataset.site ?? '');
      return;
    }

    case 'item-pickup': {
      /* 面板「脚下物品」的「拾取」按钮（新手拾取，走同一套 canPickUp 判定） */
      const id = el.dataset.id ?? '';
      if (!id || !myTurn() || state.winner) return;
      const u = state.units.find((x) => x.id === id);
      const idx = Number(el.dataset.dropIndex);
      if (!u || !Number.isFinite(idx)) return;
      const d = state.drops?.[idx];
      if (!d || d.x !== u.x || d.y !== u.y) return;
      /* 远征里 `drop:<物品>` 掉出来的也可能是"还没换成具体物品"的旧式掉落（`permit:` / `chest:`）——
       * 走 `pickupFloorDrop` 统一处理（它在 `item:` 时走 addItem，在箱子/许可时走 collect）。 */
      const stage = activeRogueStage();
      let picked = false;
      if (stage && isItemDrop(d.fromType)) {
        const res = pickUpItemDrops(state, u);
        picked = res.picked.length > 0;
        if (!picked && res.left.length > 0) toast(res.left[0].reason);
      } else if (stage) {
        const r = pickupFloorDrop(state, rogueCtx(), u.id, idx);
        picked = !!r.itemId;
      } else {
        const res = pickUpItemDrops(state, u);
        picked = res.picked.length > 0;
        if (!picked && res.left.length > 0) toast(res.left[0].reason);
      }
      if (picked) {
        refreshMemory(state);
        cachedView = null;
        refreshSelection();
        boardViewport.markBoardDirty();
        invalidatePanel(sideEl);
        persistMatch();
        syncRogueHud();
        render();
      }
      return;
    }
    case 'item-pickup-at': {
      /* 点格子面板里的「拾取」——这一格地上的物品塞进我方第一个能装的单位 */
      if (!myTurn() || state.winner) return;
      const idx = Number(el.dataset.dropIndex);
      if (!Number.isFinite(idx)) return;
      /* 选中单位时面板里也有这颗按钮（单位卡的「地上的物品」）→ 格子取**单位站的那一格** */
      let gx: number;
      let gy: number;
      if (selection.kind === 'tile') {
        gx = selection.x;
        gy = selection.y;
      } else if (selection.kind === 'unit') {
        const sid = selection.id;
        const u = state.units.find((x) => x.id === sid);
        if (!u) return;
        gx = u.x;
        gy = u.y;
      } else return;
      const r = pickUpFloorItemAt(state, me() ?? state.current, activeBoardId, gx, gy, idx);
      if (!r.ok) {
        toast(r.reason);
        return;
      }
      refreshMemory(state);
      cachedView = null;
      boardViewport.markBoardDirty();
      invalidatePanel(sideEl);
      persistMatch();
      render();
      return;
    }
    case 'rogue-drop-slot':
    case 'rogue-pickup-drop': {
      if (!unitId || unitId !== el.dataset.unitId || !activeRogueStage() || !myTurn() || state.winner) return;
      const ctx = rogueCtx();
      if (act === 'rogue-drop-slot') {
        if (!discardUnitGearSlot(state, ctx, unitId, Number(el.dataset.slot)).ok) return;
      } else {
        const result = pickupFloorDrop(state, ctx, unitId, Number(el.dataset.dropIndex));
        if (!result.itemId) return;
        announceRaidLoot([{ unitId, itemId: result.itemId, placed: true, tier: null, deep: false }]);
      }
      refreshMemory(state);
      cachedView = null;
      refreshSelection();
      boardViewport.markBoardDirty();
      invalidatePanel(sideEl);
      persistMatch();
      syncRogueHud();
      render();
      return;
    }
    case 'end-turn':
      dispatch({ type: 'END_TURN' });
      return;

    /*
     * 指挥官模式里"推进游戏"只有一个意思：**打完一批再交还**。
     *
     * 底栏那颗按钮（以前是「结束行动，交给对方」）和顶栏的「交给 AI」都指到这里。
     * 三条入口（还有参谋部那颗「执行 5 回合」）做同一件事，就不会出现
     * "我顺手点了结束行动，于是只走了半批、对面看到的回合数和我这边对不上"。
     */
    case 'commander-run':
      void runCommanderBatch();
      return;

    // 热座：交自己这一份。交完还差对面就只换人；两边齐了就开始轮流推进
    case 'plan-commit': {
      commitPlan();
      return;
    }

    case 'zoom-in':
      zoomStep(1);
      return;

    case 'zoom-out':
      zoomStep(-1);
      return;

    case 'zoom-fit':
      setZoom(1);
      return;

    case 'board-angle':
      toggleBoardAngle();
      return;

    case 'board-angle-left':
      rotateBoardAngle(-Math.PI / 6);
      return;

    case 'board-angle-right':
      rotateBoardAngle(Math.PI / 6);
      return;

    case 'board-angle-reset':
      resetBoardAngle();
      return;

    case 'undo':
      undoLast();
      return;

    /*
     * 顶栏那颗"铃声：60% → 80% → 0 → 60%"的循环按钮已经拆了（2026-11-11），
     * 音量改在「设置」里用滑块调，那才是"调一个连续量"该有的样子。
     * 原来那个 case 留在这儿只会变成第二条没人管的设置路径。
     */

    case 'surrender': {
      // 认输是不可逆的，必须问一句
      if (!window.confirm('确认认输？这一局会直接判负，且不能撤回。')) return;
      dispatch({ type: 'SURRENDER' });
      return;
    }

    case 'launch': {
      if (!unitId) return;
      dispatch({ type: 'LAUNCH', unitId });
      refreshSelection();
      return;
    }

    case 'recover': {
      const planeId = el.dataset.plane;
      if (!unitId || !planeId) return;
      dispatch({ type: 'RECOVER', unitId, planeId });
      refreshSelection();
      return;
    }

    case 'mount': {
      const mod = el.dataset.mod;
      if (!unitId || !mod) return;
      dispatch({ type: 'MOUNT', unitId, moduleId: mod });
      refreshSelection();
      return;
    }

    case 'unmount': {
      const mod = el.dataset.mod;
      if (!unitId || !mod) return;
      dispatch({ type: 'UNMOUNT', unitId, moduleId: mod });
      refreshSelection();
      return;
    }

    // 用设备。要选落点的那一种（弹射钩索）先进入"等玩家点地图"的状态，
    // 其余的直接结算：整备臂的目标是"相邻友军"，按钮本身就是按友军各出一个，
    // 所以 `data-target` 已经带上了目标 id。
    case 'use-device': {
      const mod = el.dataset.mod;
      if (!unitId || !mod) return;
      const target = el.dataset.target;
      if (target) {
        dispatch({ type: 'USE_DEVICE', unitId, deviceId: mod, targetId: target });
        refreshSelection();
        return;
      }
      const u = selectedUnit(state);
      const kind = u ? MODULES[mod]?.device : undefined;
      if (kind && deviceTargetOf(kind) === 'tile') {
        boardOperation.pendingDevice = { unitId, deviceId: mod };
        toast('在地图上点一个 3 格内的空地作为落点');
        refreshSelection();
        render();
        return;
      }
      dispatch({ type: 'USE_DEVICE', unitId, deviceId: mod });
      refreshSelection();
      return;
    }

    case 'recharge': {
      if (!unitId) return;
      dispatch({ type: 'RECHARGE', unitId });
      refreshSelection();
      return;
    }

    case 'disband': {
      if (!unitId) return;
      const u = selectedUnit(state);
      if (!u) return;
      const def = utype(state, u.type);
      const refund = disbandRefundOf(state, u);
      const hint =
        refund > 0
          ? `回收约 ${refund} 金。`
          : '这支部队已经残破，遣散不回收金币。';
      if (!window.confirm(`确认拆除「${def.name}」？${hint}`)) return;
      if (dispatch({ type: 'DISBAND', unitId }, { deferRefresh: true })) {
        selection = { kind: 'none' };
        refreshSelection();
        render();
      }
      return;
    }

    case 'hero-skill': {
      const unitId = el.dataset.id;
      const skillId = el.dataset.skill;
      if (!unitId || !skillId) return;

      /*
       * 需要输入值的技能：从**同一行**的输入框里取值。
       *
       * 为什么要在这里读而不是把值写进 state：面板每次渲染都会重建 DOM，
       * 而玩家打字不触发渲染——值就存在那个 input 里，点"施放"那一刻才取。
       * 取不到（空着）就交给规则层拒：理由文案在 `castSkill` 里统一给。
       */
      const inputEl = el.parentElement?.querySelector<HTMLInputElement>('.skill-input');
      const inputValue = inputEl ? inputEl.value : undefined;

      // 去兵种表里查出这个技能的原始数据
      const unit = state.units.find(u => u.id === unitId);
      /*
       * 必须查 `skillsOf`（兵种表 + 学来的），不能只查 `def.skills`：
       * "学来的法术"只存在单位的 `extraSkills` 里，兵种表上根本没有。
       * 只查兵种表的话，一个 `targeting: 'point'` 的法术会被当成"不需要选点"
       * 直接派发出去——点一下按钮就白放，而且永远点不到目标。
       */
      const skillDef = unit ? (() => { const base = skillsOfQuery(state, unit); const ids = [...(state.unitTypes[unit.type]?.abilities ?? []), ...(unit.extraAbilities ?? []), ...(unit.tempAbilities ?? []).flatMap((t: any) => t.ids ?? [])]; const seen = new Set(base.map((k: any) => k.id)); const out = [...base]; for (const id of new Set(ids)) for (const sk of abilityGrantedSkills(id)) { if (seen.has(sk.id)) continue; seen.add(sk.id); out.push(sk); } return out; })().find(s => s.id === skillId) : null;

      // 如果数据里声明了需要选点/选方向，就进入等待状态
      if (skillDef && (skillDef.targeting === 'point' || skillDef.targeting === 'direction')) {
        // 先确认它现在放得出去，再进瞄准模式。
        // 旧代码直接进——攻击次数用完之后点技能按钮，会进到一个"点哪都失败"
        // 的模式里。以前这个问题很轻（点一次失败就退回普通操作），现在
        // 连发模式要和它共存，就必须把这道门先关上。
        if (unit && !activeSkillsOf(state, unit).find(k => k.def.id === skillId)?.ready) {
          toast(skillDef.notReadyReason ?? `${skillDef.name} 现在还不能放`);
          return;
        }
        const targeting = skillDef.targeting === 'point' ? 'point' : 'direction';

        /*
         * 跨图选点：技能自己声明"要选哪张图的格子"（遥感模块观测的是脚下星球）。
         * 必须在**进入瞄准模式之前**切过去，否则玩家点的是地球、算的是空间站。
         * `switchBoard` 会清掉 `pendingSkill`，所以顺序不能反过来。
         */
        if (targeting === 'point' && unit) {
          const fn = skillDeclOf(skillDef.id)?.targets;
          const res = fn?.({ state, board: boardIdOf(unit), self: unit, skill: skillDef }, abilityApi);
          const want = res && !Array.isArray(res) ? res.board : undefined;
          if (want && want !== activeBoardId && hasBoard(state, want)) switchBoard(want);
        }

        boardOperation.pendingSkill = { unitId, skillId, targeting, input: inputValue };
        refreshSelection(); // 刷新高亮
        toast(
          targeting === 'point'
            ? skillDef.irreversible
              ? '点击地图上任意位置作为落点（点自己脚下取消）；这一次施放撤不回来'
              : '点击地图上任意位置作为落点（点自己脚下取消）'
            : '请在地图上点击要施放的方向',
        );
        render();
        return;
      }

      // 没声明需要选点，或者找不到数据，维持原来的直接释放
      dispatch({ type: 'HERO_SKILL', unitId, skillId, input: inputValue });
      render();
      return;
    }

    case 'unit-action': {
      // 扩展声明的单位操作（学法术、遗忘法术……）。核心不解释 actionId，
      // 只把它和单位 id 一起派发给规则层，由扩展的 onUnitAction 处理。
      const id = el.dataset.id;
      const actionId = el.dataset.action;
      if (!id || !actionId) return;
      if (actionId.startsWith(ASCEND_PREFIX)) {
        const altar = state.units.find(u => u.id === id && u.owner === state.current);
        const chosen = state.units.find(u => u.id === actionId.slice(ASCEND_PREFIX.length) && u.owner === state.current);
        if (!altar || !chosen) return;
        const original = state;
        chooseOfferings(state, altar, chosen, targetIds => {
          if (original !== state) { toast('局面已变化，请重新选择献祭对象'); return; }
          dispatch({ type: 'UNIT_ACTION', unitId: id, actionId, targetIds });
          render();
        });
        return;
      }
      // 破坏性操作（遗忘法术……）由扩展在按钮上声明确认文案，核心只负责弹
      const confirmText = el.dataset.confirm;
      if (confirmText && !window.confirm(confirmText)) return;
      // dispatch 自己会 toast 失败原因，这里只管发
      dispatch({ type: 'UNIT_ACTION', unitId: id, actionId });
      render();
      return;
    }

    case 'recruit': {
      const type = el.dataset.type;
      if (!type) return;
      const def = state.unitTypes[type];
      const cityId = selection.kind === 'city' ? selection.id : undefined;
      const selId: string | null = selection.kind === 'unit' ? selection.id : null;
      const selUnit = selId ? state.units.find((x) => x.id === selId) : undefined;
      const campId = selUnit && selUnit.owner === me() && isProducer(utype(state, selUnit.type)) ? selUnit.id : undefined;

      // 水军：能下水的位置不止一格时，先让玩家点一格。
      //
      // 临水的城常常挨着好几片水，以前永远从"列表里的第一格"下水——
      // 想让它从另一侧的河道绕过去，唯一的办法是把那格水填了再挖开。
      if (isNaval(def)) {
        const cells = recruitSpawnCells(state, cityId, campId, type);
        if (cells.length > 1) {
          boardOperation.spawnPlan = { cityId, campId, type, cells: cells.map((c) => c.y * earthW(state) + c.x) };
          toast(`${def.name}：点一格亮起来的水面下水（再点一次别的兵种就取消）`);
          render();
          return;
        }
      }

      // 军营和城市同一类操作，只是 action 里填的字段不同
      if (campId) {
        dispatch({ type: 'RECRUIT', unitId: campId, unitType: type });
        render();
        return;
      }
      if (!cityId) return;
      dispatch({ type: 'RECRUIT', cityId, unitType: type });
      render();
      return;
    }

    case 'build': {
      const type = el.dataset.type;
      if (!type || !unitId) return;
      // 再点一次同一个建筑等于取消
      if (boardOperation.buildPlan && boardOperation.buildPlan.type === type) {
        boardOperation.buildPlan = null;
      } else {
        boardOperation.buildPlan = { unitId, type };
        toast('点击高亮的空地开工');
      }
      render();
      return;
    }

    case 'load': {
      if (!unitId) return;
      const ferry = selectedUnit(state);
      if (!ferry || !holdOf(state.unitTypes[ferry.type])) return;
      boardOperation.loadPlan = boardOperation.loadPlan ? null : ferry.id;
      boardOperation.unloadPlan = null;
      if (boardOperation.loadPlan) toast('点一个贴着船的己方陆军，让它上船');
      render();
      return;
    }

    case 'unload': {
      if (!unitId) return;
      const ferry = selectedUnit(state);
      if (!ferry?.cargo || ferry.cargo.length === 0) return;
      /*
       * 2026-12-02：**先选人、再选格子**。
       *
       * 原来是"点卸载 → 点格子 → 卸 cargo[0]"，多货舱的船（渡船、航母）
       * 玩家无法决定先卸谁。现在每个乘客一个按钮，按钮上带着 `data-cargo`，
       * 这里把"要卸的那个"记进去，落点那一步按它去算高亮和合法性。
       */
      const cargoId = el.dataset.cargo;
      if (!cargoId) return;
      const same = boardOperation.unloadPlan?.unitId === ferry.id
        && boardOperation.unloadPlan?.cargoId === cargoId;
      boardOperation.unloadPlan = same ? null : { unitId: ferry.id, cargoId };
      boardOperation.loadPlan = null;
      if (boardOperation.unloadPlan) toast('点船边一格空地，把它放下');
      render();
      return;
    }

    case 'evolve': {
      const { unit: evolveUnit, to: toType } = el.dataset;
      if (evolveUnit && toType) dispatch({ type: 'EVOLVE', unitId: evolveUnit, toType });
      render();
      return;
    }

    case 'rebuild-city': {
      const { unit, city } = el.dataset;
      if (unit && city) dispatch({ type: 'REBUILD', unitId: unit, cityId: city });
      return;
    }

    case 'upgrade': {
      if (selection.kind !== 'city') return;
      dispatch({ type: 'UPGRADE', cityId: selection.id });
      render();
      return;
    }

    case 'board-view': {
      const id = el.dataset.id ?? '';
      // 点一下钉住、再点取消。钉住那一刻顺手清掉 hover：鼠标还停在 chip 上，
      // 不清的话"取消"会立刻被 hover 重新点亮，看起来像点不动。
      boardViewPinned = boardViewPinned === id ? null : id;
      boardViewHover = null;
      render();
      return;
    }
    /*
     * 看全图：**只改显示**（2026-11-21）。
     *
     * 想看清整张地图不该等于"取消迷雾规则"——那样 AI 也跟着全知。
     * 所以这是一个独立的开关，只影响玩家这边的渲染。
     */
    case 'toggle-show-all': {
      if (room && state.fog && !state.winner) {
        toast('联机迷雾由房间统一决定');
        return;
      }
      state.showAll = !state.showAll;
      /*
       * **记一笔"玩家看过全图"**（2026-11-27，用户定）。
       *
       * 玩家常常看一眼就关掉，等轮到 AI 时 `showAll` 已经变回 false，AI 就白瞎一次。
       * 所以开和关都记一笔：AI 读到它就把这一手也当"能看全图"，
       * 并在**自己这一手结束时清掉**（`aiNextActionV4` 返回 null 那一下）。
       *
       * 联机局也记（用户 2026-11-27 定）：3 人局里可能是"两个玩家 + 1 个 AI"，
       * AI 也是某一方的，它该和那一方的玩家看到一样多。
       * 至于"看全图会不会跨客户端互相影响"——服务的迷雾本来就不是安全边界
       * （`net/room.ts` 开头写着），所以这里不为它单独开特例，免得口径分叉。
       */
      state.seeAllSeen = true;
      persistMatch('immediate', room);
      if (!boardOperation.pendingSkill) refreshSelection();
      render();
      toast(state.showAll ? '看全图：开（只影响显示）' : '看全图：关');
      return;
    }

    case 'toggle-ai': {
      if (state.aiAutoTurns) {
        toast('关卡值守期间可暂停或调速，值守结束后自动交还指挥。');
        return;
      }
      if (room) {
        toast('联机电脑席位在开局时确定');
        return;
      }
      if (state.config.commanderMode === true && !room) {
        // 指挥官模式：这一方的走位本来就归 AI，"交给 AI"没有别的意思可讲。
        // 当成"执行一批"处理，顺手点错也不会把对面也丢给 AI。
        void runCommanderBatch();
        return;
      }
      if (godMode()) {
        // 顶栏那个开关是"托管一方"，而沙盒里两边本来就归 AI 打——
        // 用它会把某一方永久交给 AI，回合会自动往前跑，摆兵就摆不安稳了
        toast('沙盒用「交给 AI · 一回合」或「接管 · 打到全灭」');
        return;
      }
      if (room) {
        toast(
          watching()
            ? '观战位不能替任何一方开 AI'
            : '联机房间里两边各走各的，AI 托管用不了',
        );
        return;
      }
      const p = state.current;
      const nowAi = !isAiSide(state, p);
      /*
       * 每个席位都写一遍，避免"收回 A 的托管"时 B 的托管状态被顺手抹掉。
       * 2026-12-18 第 3.2 步：席位 id 开放后不再只认 `PLAYER_ORDER` 六座——
       * 收容物自己的席位（`@statue` 等）、第 7 家也要能托管，所以按这一局
       * 实际在场的席位来写（没坐人的老席位也照旧留 false）。
       */
      const next: Record<PlayerId, boolean> = {};
      for (const seat of seatsOf(state)) next[seat] = isAiSide(state, seat);
      next[p] = nowAi;
      state.aiControl = next;
      // 收回操作权要立刻掐掉正在跑的循环，否则它会把这一回合走完
      invalidateAiRun();
      aiPaused = false;
      clearSelection();
      persistMatch();
      render();
      toast(
        nowAi
          ? `${state.players[p].name}交给 ${aiNameOf(state)}托管`
          : `${state.players[p].name}改由你操作`,
      );
      if (nowAi) void runAiLoop();
      return;
    }

    case 'ai-pause': {
      // 上帝模式有自己工具栏里的速度/停止；顶栏这颗按钮在上帝模式里已经藏掉，
      // 若还有别的路把它点出来，一律当作"上帝模式不听这颗"——否则 invalidateAiRun
      // 会把正在跑的「打到全灭」令牌抢走，循环半路退出、工具栏卡在「正在走」
      // 。
      if (godMode()) return;
      aiPaused = !aiPaused;
      if (!aiPaused) {
        render();
        void runAiLoop();
      } else {
        invalidateAiRun();
        render();
        toast('AI 已暂停');
      }
      return;
    }

    case 'ai-speed': {
      if (godMode()) return;
      aiSpeed = (aiSpeed + 1) % AI_SPEED_MS.length;
      render();
      toast(`AI 速度：${AI_SPEED_NAME[aiSpeed]}`);
      return;
    }

    case 'settings': {
      openSettings();
      return;
    }

    case 'manual': {
      openManualFlow();
      return;
    }

    case 'unit-editor': {
      // 顶栏这颗按钮已经挪到首页（2026-11-04）。分支留着：首页的入口
      // 和首页的入口共用加载与打开流程。
      openUnitEditorFlow();
      return;
    }

    case 'feedback': {
      // 随时可拍：这时候棋可能还没打完，找 bug 要的就是"当时那一刻"
      openFeedbackPanel({
        current: () => state,
        timeline: () => (recorder ? sealTimeline(recorder) : null),
      });
      return;
    }

    case 'online': {
      openOnlinePanel({
        room: () => room,
        enter: (seat, snapshot) => applyRoom(seat, snapshot),
        leave: () => leaveRoom(),
        sync: () => room ? refreshOnlineRoom(room, true) : Promise.resolve(),
        describe: () => {
          /*
           * "要上传的是哪一局"（2026-11-19）。
           *
           * 玩家报过"一进联机就被锁在一张不认识的图上"——本机还停着上次的
           * 关卡存档，创建房间时被原样传上去。把这一行摆在按钮上面，
           * 至少他点之前知道自己在传什么。
           */
          const lv = state.config.level?.name;
          const mine = state.units.filter((u) => u.owner === me()).length;
          const cv = state.cities.filter((c) => c.owner === me()).length;
          /* 回合数写轮（state.round）：和顶栏一致，不拿行动序号 s.turn 充数（2026-12-27） */
          return `${campaignTime(state) ?? `第 ${state.round ?? Math.max(1, Math.ceil(state.turn / 2))} 回合`} · ${earthW(state)}×${earthH(state)} · ${lv ? `关卡「${lv}」` : '普通对局'} · 我 ${mine} 兵 ${cv} 城`;
        },
        newGame: () => newGameFlow(),
        prepareRoom: () => {
          /*
           * 建房先在内存里准备状态，云端创建成功后 applyRoom 才切换本机对局。
           * 不提前改写全局 state、不挂起自动存档：创建失败时本机那局原样保留。
           */
          /* 普通 AI 局建房时，给真人的 B 席留出位置；关卡自带的 AI 席位保留。 */
          if (!state.config.level && state.config.aiOpponent) {
            return {
              ...state,
              config: { ...state.config, aiOpponent: false, aiSeats: [] },
              aiControl: undefined,
            };
          }
          return state;
        },
      });
      return;
    }

    /*
     * 「导出动作」：把这一局人走过的每一步抄出来（`?exam=` 局才有这颗按钮）。
     *
     * 判分器要的是"人工答案"——测试员在游戏里怎么解的，就得有东西记下来。
     * `actionLog` 本来就一步步记着（AI 和人都记，带 `by`），这里只是给它一个出口。
     * 导出的是一段纯文本，粘到文件里存成 `xxx.actions.json`，
     * 再用 `scripts/actions-to-answers.ts` 转成判分器的 `--answers` 格式。
     */
    case 'export-actions': {
      if (!actionLog) {
        toast('这一局没开「记录详细数据」，动作没被记下来——用 ?exam= 开局（会自动打开），或在开局面板勾上它');
        return;
      }
      /* 存成局部量：`actionLog` 是模块级 `let`，进了回调就不再被收窄了 */
      const steps = actionLog;
      const payload = {
        kind: 'exam-actions',
        exam: examLevel?.id ?? null,
        seed: state.seed,
        at: new Date().toISOString(),
        dropped: actionDropped,
        actions: steps,
      };
      const text = JSON.stringify(payload, null, 2);
      /*
       * 报**手数**，不猜"打完没打完"。
       *
       * 一开始想用"最后一步不是 END_TURN = 没打完"来判断，是错的：
       * 结束回合之后对面会先走，再回到你——所以一次正常导出，最后一步几乎不可能是我方的 END_TURN。
       * 真正该看的是"打够手数没有"，那是判分器的活（答案用完会警告空转）。
       */
      void navigator.clipboard
        ?.writeText(text)
        .then(() => toast(`已复制 ${steps.length} 步动作（当前第 ${state.turn} 手）`))
        .catch(() => window.prompt('复制下面的内容存成文件：', text));
      return;
    }

    case 'save-slots': {
      /* 2026-12-21 存档槽：设置里的入口打开同一张槽列表（导出对局挪到槽列表里） */
      closeSettings();
      openSaveSlots();
      return;
    }

    case 'export': {
      /*
       * 复盘期间不许导出。
       *
       * `exportMatch(state)` 导的是**当前**局面，而复盘期间 `state` 是别人那一局的
       * 某一帧。这条路径原来没有闸门，于是"看着别人的棋点导出"发出去的是别人那局，
       * 而玩家以为那是自己的。顶栏那颗按钮在复盘里已经藏起来了，这里再拦一道：
       * 入口将来多一个（快捷键、菜单），不会因为忘了藏就漏。
       */
      if (replay) {
        toast('复盘里导出的是别人的棋：先点复盘条上的「退出」，回到你那局再导');
        return;
      }
      const text = exportMatch(state);
      // 旧的 `navigator.clipboard?.writeText` 在 HTTP 页面上静默失败，统一走 copyText
      void copyText(text).then((result) => {
        if (result === 'ok') toast('对局已复制到剪贴板，可以直接发给对方');
        else showManualCopy(text, '对局');
      });
      return;
    }

    case 'export-save': {
      exportWholeSaveFlow();
      return;
    }

    case 'restore-progress': {
      importWholeSaveFlow(true);
      return;
    }

    case 'import-save': {
      /* 整份存档导入：**合并**进本机（不覆盖本机已有记录），见 importWholeSaveFlow */
      importWholeSaveFlow();
      return;
    }

    case 'import': {
      // 顶栏这颗按钮也挪到首页了，分支留作同一条实现（见 importMatchFlow）
      importMatchFlow();
      return;
    }

    /*
     * 「新对局」：直接开开局面板，**不经过首页**。
     *
     * 首页那颗「开始对局」走的也是 `newGameFlow()`，所以两条入口是同一套实现：
     * 面板里点「开始对局」才会真的换局，点取消等于什么都没发生。
     *
     * 复盘里先退出来：这时 `state` 是别人那局的某一帧，开局面板拿到的
     * `state.config` 也是别人的；不退的话，确认之后新局起来了，
     * 复盘条还挂在上面，`replayIndex` 和新 `state` 对不上。
     */
    case 'new-match': {
      if (replay) exitReplay();
      newGameFlow();
      return;
    }

    case 'new-game': {
      // 复盘里先退出来：首页那层会把棋盘盖住，但 `replay` 还挂着，
      // 点「继续上一局」回来时 `state` 和 `replayIndex` 就对不上了。
      if (replay) exitReplay();
      // 不再直接换一局：回家，由首页的「开始对局」统一开门。
      // 顺手暂停 AI——棋盘还在下面，别让它在没人看的时候接着下。
      showTitle({ pauseAi: true });
      return;
    }

    case 'handoff-start': {
      closeHandoff();
      render();
      return;
    }

    // ---------- 上帝模式 ----------

    case 'god-side': {
      // 合法席位就认：六席局里紫方/青方也要能「摆给」；席位 id 开放后按这一局在场席位认
      godSide = seatsOf(state).find((seat) => seat === el.dataset.side) ?? 'A';
      // 「我打这一方」跟着「摆给」走：换边摆的时候，操控的那一方也跟着换，
      // 否则会出现"摆给蓝方、却还在走红方"，两件事对不上
      godSig = '';
      clearSelection();
      render();
      // 新这一边如果正轮到它就没事；轮到对面就让人家先把这一步走完
      if (godPlay === 'me' && state.current !== godSide) void godAfterTurn();
      return;
    }

    /*
     * 看谁的视野（2026-12-14 G7）：全图 / 某一方。
     * `data-fog="off"` 或某个席位 id；认不出来的值当「全图」。
     */
    case 'god-fog': {
      const v = el.dataset.fog ?? 'off';
      const next: 'off' | PlayerId =
        v === 'off' ? 'off' : (seatsOf(state).find((seat) => seat === v) ?? 'off');
      setGodFogView(next);
      return;
    }

    // 操控档：谁亲手走。和上面的笔刷是两件事——笔刷决定"点下去放什么"，
    // 这一组决定"点下去是走子还是落子"
    case 'god-play': {
      const mode = el.dataset.play;
      godPlay = mode === 'me' ? 'me' : mode === 'both' ? 'both' : null;
      godSig = '';
      // 切档就把上一轮的结论收掉：那句话说的是"上一次 AI 打完的样子"，
      // 而你现在要自己动手了，留着它只会盖住手上这支兵的血量
      godResult = '';
      clearSelection();
      render();
      // 接管时正轮到对面：让它先把这一步走完。不然「我打红方」按下去，
      // 棋盘上一个能点的兵都没有，看着像没生效
      if (godPlay === 'me' && state.current !== godSide) void godAfterTurn();
      return;
    }

    /*
     * `god-end-turn` / `god-quick` 两个 case 已在 2026-12-14 撤掉：
     *   · 结束回合：上帝模式自带普通面板的「结束回合」（`data-act="end-turn"`），
     *     走的是同一个 `dispatch({ type: 'END_TURN' })`，不需要再挂一颗；
     *   · 快捷模式：搬进设置（「上帝模式快捷模式：启动 / 关闭」）。
     * 留着这两个 case 会让人以为工具栏上还有那两颗按钮。
     */

    case 'god-brush': {
      const b = el.dataset.brush;
      godBrush =
        b === 'city' ? { kind: 'city' } : b === 'erase' ? { kind: 'erase' } : { kind: 'none' };
      render();
      return;
    }

    // 按扩展包筛产兵列表：再点一次当前那一档＝回到全部
    case 'report-opt':
      handleReportOptIn(el);
      return;

    case 'report-upload':
      void sendMatchReport();
      return;

    case 'report-copy':
      void copyMatchReport();
      return;

    case 'report-download':
      downloadMatchReport();
      return;

    case 'battle-card':
      cancelAutoCard();
      openBattleCardFlow();
      return;

    case 'recruit-pack': {
      const p = el.dataset.pack ?? '';
      recruitPack = recruitPack === p ? '' : p;
      render();
      return;
    }

    // 空结果里那颗「清掉筛选」：一次把三个维度都放回全部
    case 'recruit-clear': {
      recruitQuery = '';
      recruitPack = '';
      recruitEra = 0;
      render();
      return;
    }

    // 时代的切换规矩和扩展包一致：再点一次当前那一档＝回到全部
    case 'recruit-era': {
      const v = Number(el.dataset.era ?? 0);
      recruitEra = recruitEra === v ? 0 : v;
      render();
      return;
    }

    /*
     * 扩展按钮区（宗门大殿 78 门法术）的筛选档。
     *
     * 和时代 chip 同一条规矩：再点一次当前那一档＝回到全部。档位值由扩展给
     * （修真包是"最低境界"），界面只是原样带回去——核心不解释它是什么。
     */
    case 'action-filter': {
      const v = el.dataset.value ?? '';
      actionFilter = actionFilter === v ? '' : v;
      render();
      return;
    }

    // 空结果里那颗「清掉筛选」：搜索词和档位一起放回全部
    case 'action-clear': {
      actionQuery = '';
      actionFilter = '';
      render();
      return;
    }

    // ---------- 框选之后的批量操作（2026-11-10） ----------
    //
    // 每个 case 都是"纯函数算新状态 → godBatchApply 压一次撤销 → toast 报数"。
    // 报数不是客套：刷一片地形里有城会被跳过，不说清楚玩家会以为漏刷了。
    case 'god-batch-del': {
      if (!godRect) return;
      const r = deleteUnitsInRect(state, godRect);
      if (!r.ok) {
        toast(r.reason);
        return;
      }
      godBatchApply(r.state, `删除 ${r.removed} 个单位（城留着）`);
      return;
    }

    case 'god-batch-terrain': {
      if (!godRect) return;
      // 手上没地形笔刷就刷成平原：沙盒里最常做的是"把这片推平"
      const t: Terrain = godBrush.kind === 'terrain' ? godBrush.terrain : 'plain';
      const r = paintRect(state, godRect, t);
      if (!r.ok) {
        toast(r.reason);
        return;
      }
      godBatchApply(
        r.state,
        `刷上${terrainNameOf(t)} ${r.painted} 格${r.skipped > 0 ? `（跳过 ${r.skipped} 格：城 / 有兵 / 已经是这个地形）` : ''}`,
      );
      return;
    }

    case 'god-batch-fill': {
      if (!godRect) return;
      // 手上没兵种笔刷就填民兵：它是货架上的第一格，也是"凑一支队伍"的默认
      const type = godBrush.kind === 'unit' ? godBrush.type : 'militia';
      const r = fillUnitsInRect(state, godRect, godSide, type);
      if (!r.ok) {
        toast(r.reason);
        return;
      }
      const name = state.unitTypes[type]?.name ?? type;
      const tail = r.capped
        ? '（到上限，没放完）'
        : r.skipped > 0
          ? `（${r.skipped} 格站不下）`
          : '';
      godBatchApply(r.state, `放下 ${r.placed} 个${name}${tail}`);
      return;
    }

    case 'god-shift': {
      if (!godRect) return;
      const dx = Number(el.dataset.dx ?? 0);
      const dy = Number(el.dataset.dy ?? 0);
      const r = translateUnitsInRect(state, godRect, dx, dy);
      if (!r.ok) {
        toast(r.reason);
        return;
      }
      // 选区跟着走一格，才能连着按：挪完还框着同一批人
      godRect = {
        x0: Math.max(0, Math.min(earthW(state) - 1, godRect.x0 + dx)),
        y0: Math.max(0, Math.min(earthH(state) - 1, godRect.y0 + dy)),
        x1: Math.max(0, Math.min(earthW(state) - 1, godRect.x1 + dx)),
        y1: Math.max(0, Math.min(earthH(state) - 1, godRect.y1 + dy)),
      };
      godBatchApply(r.state, `整体平移 ${r.moved} 个单位`);
      return;
    }

    case 'god-sel-clear': {
      godRect = null;
      godSig = '';
      render();
      return;
    }

    // 地形笔刷：再点一次同一种地形＝放下笔刷，和兵种货架一个手感
    case 'god-terrain': {
      const t = el.dataset.terrain as Terrain | undefined;
      if (!t) return;
      godBrush =
        godBrush.kind === 'terrain' && godBrush.terrain === t
          ? { kind: 'none' }
          : { kind: 'terrain', terrain: t };
      render();
      return;
    }

    /*
     * 侧栏标签页（2026-12-14 G4）：战场概览 ↔ 兵种货架。
     * 纯界面切换，不碰局面；切到「战场概览」时把 dock 收起（不然会停在 dock 态）。
     */
    case 'unit-tab': {
      /* 单位侧栏页签：详情 ↔ 背包 / 装备。纯界面切换，不碰局面 */
      const tab = el.dataset.tab === 'pack' ? 'pack' : el.dataset.tab === 'action' ? 'action' : 'base';
      const curId = selectedUnitId();
      if (unitTab === tab && unitTabFor === curId) return;
      unitTab = tab;
      unitTabFor = curId;
      render();
      return;
    }

    case 'armor-slot': {
      /* 装甲装配面板：切换顶部插槽筛选（主 / 副 / 甲 / 背 / 统 / 外 / 全部） */
      const raw = el.dataset.slot ?? 'all';
      const nextSlot: ArmorSlotFilter =
        raw === 'main' || raw === 'sub' || raw === 'plate' || raw === 'pack' || raw === 'system' || raw === 'device'
          ? raw
          : 'all';
      const curId = selectedUnitId();
      if (armorSlot === nextSlot && armorSlotFor === curId) return;
      armorSlot = nextSlot;
      armorSlotFor = curId;
      render();
      return;
    }

    case 'god-top': {
      const top = el.dataset.top === 'god' ? 'god' : 'normal';
      if (godTop === top) return;
      godTop = top;
      // 切到上帝面板时把二级页签落到一个有效页（默认世界修改 = godTab 'world'）；切回普通面板保持 godTab='panel'
      if (top === 'god' && godTab === 'panel') godTab = 'world';
      if (top === 'normal') godTab = 'panel';
      render();
      return;
    }

    case 'god-tab': {
      const tab =
        el.dataset.tab === 'panel' ? 'panel' : el.dataset.tab === 'world' ? 'world' : el.dataset.tab === 'items' ? 'items' : 'shelf';
      if (godTab === tab && (tab === 'panel' || godTop === 'god')) return;
      godTab = tab;
      // 二级页签被点 = 一定在第一级「上帝面板」这一档
      if (tab !== 'panel') godTop = 'god';
      render();
      return;
    }

    case 'god-open-armor': {
      const curId = selectedUnitId();
      godTop = 'normal';
      godTab = 'panel';
      unitTab = 'pack';
      unitTabFor = curId;
      render();
      return;
    }

    // 货架按扩展包切：再点一次当前那一档＝回到全部
    case 'god-pack': {
      const p = el.dataset.pack ?? '';
      godPack = godPack === p ? '' : p;
      render();
      return;
    }

    // 货架按时代切：同一套手感，再点一次回到「全部时代」
    case 'god-era': {
      const v = Number(el.dataset.era ?? 0);
      godEra = godEra === v ? 0 : v;
      render();
      return;
    }

    case 'god-pick': {
      const type = el.dataset.unit ?? '';
      if (!type) return;
      /*
       * 点同一颗 chip **不再取消**笔刷（2026-12-03 改）。
       *
       * 原来是"再点一次＝放下笔刷"，看起来很省事，实际是这次"在月球/站上
       * 放不了兵"的直接原因：玩家切了图、回来再点一次同一种兵，
       * 笔刷被悄悄收成"空手"，于是点棋盘变成"看地形信息"——
       * 屏幕上没有任何东西说明"你的笔刷没了"。
       *
       * 放下笔刷有专门的按钮（工具栏的「查看/操控」），不需要在这里兼职。
       */
      godBrush = { kind: 'unit', type };
      render();
      return;
    }

    /*
     * 城的时代（2026-12-14 23:37 用户）：货架里那排「青铜 / 铁器 / 火药 …」按钮
     * 一直显示、省了"时代"二字——**点一个时代就直接拿「城市」笔刷**并设成那个时代
     * （原来要先点「城市」再点时代，两步并成一步）。
     */
    case 'god-city-era': {
      const n = Number(el.dataset.era ?? 1);
      godCityEra = Math.max(1, Math.min(5, Number.isFinite(n) ? Math.round(n) : 1));
      godBrush = { kind: 'city' };
      render();
      return;
    }

    /*
     * 「修士境界」：改**当前选中的那一个**修士。
     *
     * 第一版是"改全场所有修士"，用户 2026-12-12 纠正：
     * 「我说修改境界就是修改具体一个单位的境界，不是全场，一起修改了我怎么看差异。」
     * 现在只动选中的那个，改完还能立刻在地图上对比旁边的兵。
     *
     * 走 `setCultivationRank`（核心新加的入口），不是 `setCultivationExp`。
     * 后者会删掉 `custom.rank` 让经验反推等级——等于把等级重新绑回经验上，
     * 看着就像"掉级"。用户原话：
     * 「为什么会有掉级，理论上不可能获得经验的时候重置等级，
     *   当初解耦的目的之一就是可以随意修改。」
     *
     * ⚠️ **改完必须 markBoardDirty()**（2026-12-12 用户第二次报的）。
     * 棋盘是"脏了才重画"的，而它判断脏的依据是单位的位置/血量这类字段——
     * 境界只改 `custom`，棋盘察觉不到，于是**移动格和攻击格全是旧的**。
     * 用户原话：「地图上的可移动格子以及可攻击格子也没刷新。」
     * 同理，属性面板也要靠 render() 重写（签名已含 rank）。
     */
    case 'god-rank': {
      const target = selectedUnit(state);
      if (!target || !isCultivatorDef(state.unitTypes[target.type])) {
        toast('先点选一个修士');
        return;
      }
      const n = Number(el.dataset.rank ?? 0);
      const rank = Math.max(0, Math.min(MAX_RANK, Number.isFinite(n) ? Math.round(n) : 0));
      setCultivationRank(target, state, rank);

      /*
       * ⚠️ 三处缓存必须一起作废，少一处就是"改了但显示没变"。
       *
       * 这个 bug 修了三轮才对，记清楚为什么（2026-12-12 用户报了三次）：
       *
       * ① **视野快照 `cachedView`** —— 真正的元凶。
       *    `viewNow()` 的缓存判据是 `cachedView.source === state`，比的是**引用**。
       *    而改境界是**原地改** state 里的单位（`u.custom.rank = r`），引用没变，
       *    于是 viewNow 直接把**改之前的克隆**返回给面板 → 属性卡永远是旧的。
       *    数据其实早改对了，是面板手里拿着一份旧快照。
       *
       * ② **棋盘脏标记**。棋盘按"单位位置/血量变了没"判断要不要重画，
       *    境界只改 custom，它察觉不到 → 移动格/攻击格全是旧的。
       *
       * ③ **侧栏/工具栏签名**。不主动清的话，内容碰巧同长同前缀就会被跳过。
       */
      cachedView = null;
      /*
       * ④ **可达格 `reach`**（2026-12-12 用户第二次补报：红格刷新了、蓝格没刷新）。
       *
       * `reach`（蓝色＝能走到的格）和 `targets`（红色＝能打到的目标）不是同一条链：
       *   · `targets` 在 `render()` 里每次现算，所以它会跟着变；
       *   · `reach` 是模块级变量，**只在 `refreshSelection()` 里重算**。
       * 改境界会改移动力（2 → 4），但没人叫 refreshSelection，蓝格就停在旧范围。
       * 必须显式调一次。
       *
       * 顺序：先 refreshSelection（它内部读 viewNow，得在 cachedView 清空之后），
       * 再标脏重画。
       */
      refreshSelection();
      boardViewport.markBoardDirty();
      invalidatePanel(sideEl);
      // 2026-12-14 G4：`godShelfSig` 已随「侧栏 = 标签页」重构删掉（renderPanel 每次比 html）
      godSig = '';

      persistMatch();
      toast(`这个修士现在是 ${rank} 级（${REALMS[rank]}），${target.hp} 血`);
      render();
      return;
    }


    case 'god-item': {
      /* 上帝模式「塞物品」——给当前选中单位塞一件（免费、不算槽位上限） */
      const u = selectedUnit(state);
      const itemId = el.dataset.item;
      if (!u || !itemId) return;
      const r = placeItem(state, u.id, itemId);
      if (!r.ok) {
        toast(r.reason);
        return;
      }
      godApply(r);
      return;
    }

    case 'god-drop-item': {
      /* 上帝模式「物品增删」——选中的是**空地**时，点物品 → 塞到这一格地上
         （state.drops 加一条 item:<id>）。免费；不检查槽位（地上没有槽位）。 */
      const itemId = el.dataset.item;
      const x = Number(el.dataset.x);
      const y = Number(el.dataset.y);
      if (!itemId || !Number.isFinite(x) || !Number.isFinite(y)) return;
      if (!itemDefIn(state, itemId)) {
        toast('这一局没有这种物品');
        return;
      }
      let next: GameState;
      try {
        const { itemTable: _drop, ...rest } = state as GameState & { itemTable?: unknown };
        next = structuredClone(rest as GameState);
        if ('itemTable' in state) next.itemTable = itemTableFor(next.config.expansionIds);
      } catch {
        toast('放置失败：这一局的状态没法复制');
        return;
      }
      const b = activeBoardId;
      next.drops = next.drops ?? [];
      next.drops.push({ x, y, ...(b !== 'earth' ? { board: b } : {}), fromType: `item:${itemId}` });
      godApply({ ok: true, state: next });
      return;
    }

    case 'god-item-remove-drop': {
      /* 上帝模式「物品增删」——选中空地时，从这一格地上移除一条 item: 掉落 */
      const idx = Number(el.dataset.dropIndex);
      if (!Number.isFinite(idx)) return;
      const d = (state.drops ?? [])[idx];
      if (!d || !isItemDrop(d.fromType)) return;
      let next: GameState;
      try {
        const { itemTable: _drop, ...rest } = state as GameState & { itemTable?: unknown };
        next = structuredClone(rest as GameState);
        if ('itemTable' in state) next.itemTable = itemTableFor(next.config.expansionIds);
      } catch {
        toast('移除失败：这一局的状态没法复制');
        return;
      }
      next.drops = (next.drops ?? []).filter((_, i) => i !== idx);
      godApply({ ok: true, state: next });
      return;
    }

    case 'god-item-del': {
      /* 物品增删页签：从当前选中单位的背包里移除一件（上帝模式免费操作）。
         state.itemTable 里是带函数的物品定义，structuredClone 会抛
         「The object can not be cloned」→ 必须先摘表再拼回（同 sandbox 的 clone）。 */
      const u = selectedUnit(state);
      const uid = el.dataset.uid;
      if (!u || !uid) return;
      let next: GameState;
      try {
        const { itemTable: _drop, ...rest } = state as GameState & { itemTable?: unknown };
        next = structuredClone(rest as GameState);
        if ('itemTable' in state) next.itemTable = itemTableFor(next.config.expansionIds);
      } catch {
        toast('移除失败：这一局的状态没法复制');
        return;
      }
      const target = next.units.find((x) => x.id === u.id);
      if (!target || !removeItem(target, uid)) return;
      godApply({ ok: true, state: next });
      return;
    }

    /*
     * 能力管理：上帝模式「细则修改」页选中单位时的一颗按钮 → 弹出窗口（仿「修改扩展包」弹窗，
     * 改草稿、点「完成」才生效）。窗口里勾选/取消的是这个单位的 `extraAbilities`。
     * AI 正在跑的时候不许开，和地图上传同一套拦法。
     */
    case 'god-ability-edit': {
      if (godRunning || godPassing) {
        toast(godRunning ? 'AI 正在打，先按「停止」' : '对面那一边在走，等它走完');
        return;
      }
      const u = selectedUnit(state);
      if (!u) return;
      const uid = u.id;
      openAbilityEdit({
        unit: u,
        state,
        applyAdd: (abilityId) => {
          const r = addExtraAbility(state, uid, abilityId);
          if (!r.ok) return r;
          undoStack.push(state);
          if (undoStack.length > UNDO_LIMIT) undoStack.shift();
          state = r.state;
          persistMatch();
          render();
          return { ok: true };
        },
        applyRemove: (abilityId) => {
          const r = removeExtraAbility(state, uid, abilityId);
          if (!r.ok) return r;
          undoStack.push(state);
          if (undoStack.length > UNDO_LIMIT) undoStack.shift();
          state = r.state;
          persistMatch();
          render();
          return { ok: true };
        },
      });
      return;
    }

    case 'god-clear': {
      /* 席位 id 开放后按「这一局在场席位」认（不再只认红蓝两家）：找不到就当 A */
      const who = seatsOf(state).find((seat) => seat === el.dataset.side) ?? 'A';
      godApply(clearUnits(state, who));
      return;
    }

    /*
     * 阵营管理（上帝模式「世界修改」页）：删除阵营 / 增加阵营。
     * 两个都走 core/sandbox.ts 的纯函数（清兵清城再摘席 / addSeat 取空座位）；失败把原因 toast 出来。
     */
    case 'god-seat-remove': {
      const who = seatsOf(state).find((seat) => seat === el.dataset.side);
      if (!who) {
        toast('没有这个阵营');
        return;
      }
      godApply(removeSeatWithThings(state, who));
      return;
    }

    case 'god-seat-add': {
      const r = addSeatForGod(state);
      if (!r.ok) {
        toast(r.reason);
        return;
      }
      godApply(r);
      return;
    }

    /*
     * 地图管理（2026-12-25 用户）：上帝模式「世界修改」页里随意增删地图。
     *   · god-map-add：按 data-board-id 造一张图（月球 → 按声明造；曲速泡 → ensureWarpBubble）；
     *   · god-map-del：删掉一张图（图上的单位/物品一起删），正在看这张图就切回地球；
     *   · god-map-go：切过去看那张图。
     */
    case 'god-map-add': {
      const id = el.dataset.boardId ?? '';
      if (!id) return;
      if (id === WARP_BUBBLE) {
        ensureWarpBubble(state, abilityApi.hashPick);
        // 2026-12-26 修（用户实机报「点了曲速泡画出来一张地球副本」）：
        // `ensureWarpBubble` / `ensureBoardBuilt` 是**原地**往 `state.boards` 里塞图（不换 state 引用），
        // 而 `viewNow()` 缓存的 `cachedView` 是按 state 引用判断的 —— 缓存里 `view.state` 是
        // 旧一次 `structuredClone` 的快照，**没有这张新图**；不清缓存，`viewOnBoard` 查不到图
        // 就只能退回地球（`boardOf` 兜底），画出来就是一张「地球副本」。
        cachedView = null;
        godSig = '';
        refreshMemory(state);
        persistMatch();
        switchBoard(WARP_BUBBLE);
        return;
      }
      // 其它：先看声明（月球…）
      ensureStarmap(state);
      if (ensureBoardBuilt(state, id)) {
        cachedView = null; // 同上：原地加图之后旧视图快照里没有它
        godSig = '';
        refreshMemory(state);
        persistMatch();
        switchBoard(id);
        return;
      }
      // 收容物异空间（未来的 spaces）：按 create 造
      const sp = activeExpansions(state).flatMap((e) => e.spaces ?? []).find((x) => x.id === id);
      if (sp) {
        const r = addBoardForGod(state, makePlanetBoard(sp, state));
        if (!r.ok) {
          toast(r.reason);
          return;
        }
        godApply(r);
        switchBoard(id);
        return;
      }
      toast('找不到这张图的造法');
      return;
    }

    case 'god-map-del': {
      const id = el.dataset.boardId ?? '';
      if (!id) return;
      const r = removeBoardForGod(state, id);
      if (!r.ok) {
        toast(r.reason);
        return;
      }
      undoStack.push(state);
      if (undoStack.length > UNDO_LIMIT) undoStack.shift();
      state = r.state;
      if (activeBoardId === id) activeBoardId = EARTH;
      clearSelection();
      cachedView = null;
      refreshMemory(state);
      persistMatch();
      render();
      return;
    }

    case 'god-map-go': {
      const id = el.dataset.boardId ?? '';
      if (!id || id === activeBoardId) return;
      if (hasBoard(state, id)) switchBoard(id);
      return;
    }

    /*
     * 修改扩展包：上帝模式「世界修改」页的按钮 → 弹出扩展包修改窗口。
     *
     * 对局中途开 / 关扩展包和子条目：改完用 `applyAction(TOGGLE_RULE)` 落回规则层
     * （规则层自己会改 `config.expansionIds` + 补表），这里只负责记进撤销栈、重绘。
     * AI 正在跑的时候不许开，和地图上传同一套拦法。
     */
    case 'god-exp-edit': {
      if (godRunning || godPassing) {
        toast(godRunning ? 'AI 正在打，先按「停止」' : '对面那一边在走，等它走完');
        return;
      }
      openExpansionEdit({
        getState: () => state,
        toggleRule: (ruleId, on) => {
          const before = state.config.expansionIds.join('|');
          const r = applyAction(state, { type: 'TOGGLE_RULE', ruleId, on });
          if (!r.ok) return { ok: false, reason: r.reason };
          // 幂等 no-op（本来就是这个状态）不记撤销步、不刷新
          if (r.state.config.expansionIds.join('|') === before) return { ok: true, state: r.state };
          undoStack.push(state);
          if (undoStack.length > UNDO_LIMIT) undoStack.shift();
          state = r.state;
          persistMatch();
          render();
          return { ok: true, state: r.state };
        },
      });
      return;
    }

    /*
     * 上传这张图：沙盒 → 云端地图库（待审核）。
     *
     * 不在这里直接传：地图名要人填，折算和校验的结果也要先说清楚。
     * 弹窗负责那三句话，这里只负责把当前局面递过去。
     */
    case 'god-map-upload': {
      if (godRunning || godPassing) {
        toast(godRunning ? 'AI 正在打，请先点击「停止」' : '对方回合行动中，请稍候');
        return;
      }
      openMapUpload({ state });
      return;
    }

    case 'god-speed': {
      const n = Number(el.dataset.speed ?? 0);
      godSpeed = Math.max(0, Math.min(AI_SPEED_MS.length - 1, Number.isFinite(n) ? n : 0));
      // 跑到一半也能改：runGodFight 每一回合都重新读一次档位，
      // 点完两三步之内就慢下来。这里不改 aiToken，不打断正在跑的那一回合。
      render();
      return;
    }

    /*
     * ── 测试旋钮：纬度 / 轮数（2026-12-14；2027-01-01 手数改轮数）─────
     *
     * 天气那一整套（气温 / 年温差 / 地转偏向力 / 季节曲线）都挂在两个数上：
     * 种子派生的纬度、以及 round（第几轮）。想在沙盒里观察"赤道图会不会有严冬"
     * "第 35 轮是不是仲冬"，就得能原地改这两个数。
     *
     * 两个都**只改状态、不动棋盘**：不重新生成地形、不动兵和城。
     * 所以改完看到的是"同一张图换了个气候前提"，变量只有一个。
     */
    case 'god-lat-reroll': {
      /*
       * 换纬度＝换种子。
       *
       * 为什么不直接写一个 lat 字段：纬度是 `latitudeOf(seed)` 散列出来的，
       * 而回放 / 联机 / 存档全靠种子重算。真塞一个独立的纬度字段，
       * 就得再教所有读档路径认它一遍（见 SAVE-COMPAT.md 的规矩）。
       * 换个种子最省事，而且**顺手保证这张图仍然是可复现的**。
       */
      state.seed = randomSeed();
      refreshAfterKnob('latitude');
      return;
    }

    case 'god-lat-set': {
      /*
       * 调到指定纬度：**在现有种子里找一个最近似的**，不是精确赋值。
       *
       * 用户点「赤道」想的是"给我一张赤道图"，0.3° 和 0.0° 没有区别；
       * 而精确赋值只能靠新开一个字段（见上一条），代价不划算。
       * 扫 1~400 已经够密（每度大约 6 个候选），足够落到目标那一度上。
       */
      const want = Number(el.dataset.lat ?? 0);
      if (!Number.isFinite(want)) return;
      const found = nearestSeedForLatitude(want);
      if (found === null) {
        toast('找不到这个纬度的种子');
        return;
      }
      state.seed = found;
      refreshAfterKnob('latitude');
      return;
    }

    case 'god-round-set': {
      /*
       * 拨轮数。
       *
       * 2027-01-01 用户：季节 / 天气都改成按**轮**（`state.round`，各席位各走一次
       * 才 +1）算，这个旋钮也从"手数"跟着改成"轮数"——拨的就是气候真正吃的那个数。
       * （原来拨 `state.turn` 是行动次数，一轮拨两下才等于过了一轮。）
       *
       * 往前拨（+1/+10）**不走 `doEndTurn`**：那会顺便切行动方、扣维护费、
       * 判一次胜负，副作用太多；这里要的只是"现在当成第 N 轮"。
       *
       * 所以拨完之后**必须重跑一遍气候场**（`refreshAfterKnob` 里做），
       * 否则温度还停在上一轮：季节是由 round 算的，而场是每轮走一步攒出来的。
       * 不重跑的话，玩家会看到"拨到第 35 轮、天还是春天"。
       */
      const delta = Number(el.dataset.round ?? 0);
      if (!Number.isFinite(delta) || delta === 0) return;
      state.round = Math.max(1, (state.round ?? 1) + delta);
      refreshAfterKnob('round');
      return;
    }

    case 'god-run-round': {
      void runGodFight('round');
      return;
    }

    case 'god-run-dead': {
      void runGodFight('dead');
      return;
    }

    case 'god-stop': {
      // 令牌一换，正在跑的 AI 循环下一步就自己退出（和参谋部中断同一个手法）
      invalidateAiRun();
      godResult = '已停止';
      persistMatch();
      render();
      return;
    }
  }
}

// ---------- AI 回合 ----------

const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

/**
 * 一直走到"轮到人"或者分出胜负为止。
 *
 * 双 AI 观战时 A 走完接 B、B 走完接 A，所以必须是循环而不是"走一方就收工"。
 * 每一轮都检查令牌：玩家点了"收回操作权"，旧循环必须在下一步之前认出自己已经作废。
 */
/** 测试服调试开关：冻结敌方 AI，开启后轮到 AI 席位时自动秒过回合（正式服恒为 false）。 */
let betaAiFrozen = false;

/*
 * 2026-12-28 用户报：C-2「蜡」轮到蜡像 AI 时，每一步都要点一下格子才会动（开 ?debug=1 反而正常）。
 * 这类只在真实浏览器里出现的"停一步"最难查，所以在循环旁边留一个只读的活状态：
 * 最近一次 runAiLoop 的 token、是否在跑、以及它的 Promise 有没有 settled。
 * `?aitrace=1` 时写进 debug-hud，方便截图；`__aiLoopState` 给回归测试读。
 */
let aiLoopState: {
  token: number; running: boolean; settledCount: number; startedAt: number;
  /** 最近一次「真走了一步」的时间（看门狗用：loop 还在跑但心跳太久没动 = 卡在半路） */
  lastBeatAt: number;
  /** 看门狗因为心跳超时而强行重新驱动的次数（正常应为 0；>0 说明曾经卡过） */
  kicks: number;
  lastKickAt: number;
  /** 最近一次看门狗重新驱动时，当时循环的状态（排查用） */
  lastKickReason: string;
} = {
  token: 0, running: false, settledCount: 0, startedAt: 0,
  lastBeatAt: 0, kicks: 0, lastKickAt: 0, lastKickReason: '',
};
(window as unknown as { __aiLoopState?: () => typeof aiLoopState }).__aiLoopState = () => ({ ...aiLoopState });
/**
 * 测试口子（只在无头测试用的 `?aitest=1` 下挂）：把局面推到「轮到 AI 但循环不在跑」。
 * 只给冒烟测试模拟"循环半路没了"的现场用，玩家正常玩碰不到（和 __rogueTest 同一手法）。
 */
if (typeof location !== 'undefined' && new URLSearchParams(location.search).has('aitest')) {
  (window as unknown as Record<string, unknown>).__aiTest = {
    /**
     * 模拟"循环半路没了"的现场（只给冒烟测试用）。
     *
     * 把画面翻到 AI 席 → 立刻把循环标成「已退出」→ **把这一刻算作轮次已经停了 10 秒**：
     * 看门狗 500ms 一拍、要求局面 1.5s 没动才动手；翻完回合后 1.5 秒内 AI 的那一手
     * 早跑完了（没东西真的卡住），所以要让测试不空等这一手，就把看门狗的计时器
     * 拨到"已经过去 10s"——这等价于真卡住时「局面一直没动」。
     * 不动**规则**，只动看门狗的计时（`aiWatchAt`）。
     */
    forceStuckAiTurnForTest: (): boolean => {
      const r = applyAction(state, { type: 'END_TURN' });
      if (!r.ok) return false;
      state = r.state;
      cachedView = null;
      render();
      aiLoopState.running = false;
      aiLoopState.settledCount += 1;
      // 看门狗计时器重置只发生一次：把签名同步成新局面的，并把上次变动时间拨到 10 秒前。
      // 但「模拟卡住」必须真的停住 1.5 秒——若这里直接放行，旧的异步 AI 循环尾巴
      // （还在跑的 runAiTurn 收尾）会在看门狗第一拍之前把回合交回去，看门狗再也不会补脚。
      // 所以先暂停再解冻：AI 循环被挡住，真实闹钟照样走 1.5 秒，看门狗到点才动手。
      aiWatchSig = [
        state.turn,
        state.current,
        state.units.length,
        state.units.reduce((n, u) => n + (u.moved ? 1 : 0) + (u.acted ? 1 : 0), 0),
        state.winner ?? '-',
      ].join('|');
      aiWatchAt = Date.now() - 10000;
      aiPaused = true;
      window.setTimeout(() => { aiPaused = false; }, 1600);
      return isAiSide(state, state.current);
    },
  };
}

async function runAiLoop(openingShotMs = 0): Promise<void> {
  if (replay) return;
  if (room) {
    if (onlineComputerReady()) await writeOnline((seat, revision) => autoRoomTurn(seat, revision, false));
    return;
  }
  const token = invalidateAiRun();
  aiLog(`loop+ token=${token} cur=${state.current}`);
  clearSelection();
  /* 活状态（见上方注释）：先记上，函数无论怎么 return 都在 finally 里落回 */
  const loopInfo = aiLoopState;
  loopInfo.token = token;
  loopInfo.running = true;
  loopInfo.startedAt = Date.now();
  loopInfo.lastBeatAt = Date.now();
  try {
    await runAiLoopInner(token, openingShotMs);
  } finally {
    if (loopInfo.token === token) loopInfo.running = false;
    loopInfo.settledCount += 1;
    aiLog(`loop-settled token=${token}/${aiToken} running=${loopInfo.running} cur=${state.current}`);
  }
}

async function runAiLoopInner(token: number, openingShotMs = 0): Promise<void> {

  /*
   * 观战位**不在本地跑 AI**（2026-11-16）。
   *
   * 房间里 AI 只该由坐席那一端驱动：观战方要是也自己算一遍，它算出来的进展
   * 云端没有，15 秒轮询一拉就把画面退回旧局面——用户看到的就是"AI 走一轮、
   * 然后时间倒流"。观战方只要跟着快照看。
   */
  if (watching()) return;

  /*
   * **空转计数**（2026-11-19）：电脑这一回合一个动作都没做就交回去。
   *
   * 用户报的正是这个现象："我一直按结束回合，AI 依然不行动就结束回合"——
   * 不是卡死，是每回合空过。这里用"单位的 moved/acted 有没有变"来判断，
   * 变了就是真做了事，没变就是空转。
   */
  // 换手齐射和第一条 AI 指令会争用同一帧。只有看得见开火时才留一拍。
  if (openingShotMs > 0) {
    await sleep(openingShotMs);
    if (token !== aiToken || aiPaused || state.winner) return;
  }
  const activity = (): string =>
    state.units
      .map((u) => `${u.id}:${u.moved ? 1 : 0}${u.acted ? 1 : 0}:${u.hp}:${u.x},${u.y}`)
      .join('|');
  const before = activity();

  let loops = 0;
  while (token === aiToken && !state.winner && !aiPaused && isAiSide(state, state.current)) {
    loops += 1;
    if (betaAiFrozen && isBetaChannel() && !room) {
      const prev = state;
      const skipped = applyAction(state, { type: 'END_TURN' });
      if (!skipped.ok) break;
      state = skipped.state;
      cachedView = null;
      refreshMemory(state);
      if (activeRogueStage()) {
        rogueAfterAction(prev, state);
      }
      continue;
    }
    await runAiTurn(token);
  }

  if (token !== aiToken) return;
  if (!state.winner && !betaAiFrozen && activity() === before) {
    const aiSideSeat = (state.config.aiSeats ?? []).find((p) =>
      state.units.some((u) => u.owner === p),
    ) ?? state.current;
    aiLog(`empty-turn rounds=${loops} cur=${state.current} ai=${aiSideSeat} token=${aiToken}`);
    aiEmptyTurns += 1;
    const now = Date.now();
    // 决策细节只留在本机。玩家另行开启诊断后才发送故障类别。
    if (aiEmptyTurns >= 1 && now - aiEmptyReportAt > 30000) {
      aiEmptyReportAt = now;
      void autoReport('ai-empty');
    }
  } else {
    aiEmptyTurns = 0;
  }
  aiLog(
    `loop- token=${token}/${aiToken} rounds=${loops} cur=${state.current} aiSide=${isAiSide(state, state.current)} winner=${state.winner ?? '-'} paused=${aiPaused}`,
  );

  render();
  if (state.winner) return;

  if (!isAiSide(state, state.current) && !aiPaused) {
    if (!anyAiSide(state) && !tutorial.tutorialOn()) {
      openHandoff();
    } else {
      toast(`轮到${state.players[state.current].name}`);
    }
  }
}

/**
 * 测试 AI 的内核（策略网络）。
 *
 * 和手写引擎一样按需加载，但**分成两块**：
 *   · 代码（编码器 + 合法动作枚举 + 前向）约 40KB，跟着 `import()` 走；
 *   · 权重 175KB，第一次真要用它走子时才 fetch。
 * 绝大多数玩家一辈子用不到测试 AI，那 215KB 就不该进首屏。
 */
let netBrainPromise: Promise<typeof import('./rl/brain.ts')> | null = null;
function netBrain(): Promise<typeof import('./rl/brain.ts')> {
  netBrainPromise ??= import('./rl/brain.ts');
  return netBrainPromise;
}

/**
 * 网络那一侧的随机流：**一局一家一条**，从种子派生。
 *
 * 不能每回合新建一条：那样每个回合的第一个采样都会拿到同一个随机数，
 * 策略会稳定地偏爱同一个分支。也不能用 Math.random：存档、回放、
 * 双 AI 观战都得重跑出同一局。
 */
const netRands = new Map<string, () => number>();
function netRandFor(seed: number, seat: 'A' | 'B', make: (n: number) => () => number): () => number {
  const key = `${seed}:${seat}`;
  let r = netRands.get(key);
  if (!r) {
    // 只留最近两局：长会话里一直往里塞会慢慢吃内存
    if (netRands.size > 8) netRands.clear();
    r = make((seed * 2654435761 + (seat === 'A' ? 1 : 2)) >>> 0);
    netRands.set(key, r);
  }
  return r;
}

/**
 * 让 AI 把当前这一方走完，然后结束回合。
 *
 * 每一步之间停一下，是为了让玩家看得见它在干什么——
 * 瞬间跳完会让整局变成"我做了什么？对面怎么就满编了？"。
 *
 * `stopWhen` 是"这一仗已经打完了"的外部判据（只有沙盒用得上）：
 * 它每步都问一次，成立就立刻收手并交还回合。以前只在**回合之间**检查，
 * 于是一方在自己回合中途把对面最后一个兵清掉之后，剩下的部队还会继续
 * 原地折腾几十步——沙盒里看到的正是"没有敌人了，它还在动"。
 */
async function runAiTurn(
  token: number,
  overrides?: Partial<AiBudget>,
  delayOverride?: number,
  stopWhen?: () => boolean,
): Promise<void> {
  const player = state.current;
  aiLog(`turn+ p=${player} token=${token}`);
  let applied = 0;
  const budget: AiBudget = {
    ...DEFAULT_BUDGET,
    // 指挥官模式下**每一方**都只有"一回合一个兵"的产能，AI 也不例外。
    // 否则双 AI 观战跑出来的还是普通对局，测不到限制本身。
    ...(state.config.commanderMode ? { maxRecruit: 1 } : {}),
    ...overrides,
  };
  const delay = delayOverride ?? AI_SPEED_MS[aiSpeed] ?? 70;
  /*
   * 排查 AI 卡住用的日志：记下每一步的等待、以及异步回来后 alive() 为什么不算数。
   *
   * 2026-12-29 用户定：**观测永久开**——「只要观测（加 ?debug=1 / ?aitrace=1 / 点一下格子）
   * 就没有 AI 停一步的问题」，那就一直观测着，不再等 URL 参数；`?aitrace=1` 只是把这个
   * 开关显式写出来，效果和默认一样。日志照写不放（控制台里看得到）；这只是观测，
   * 不改变任何规则动作。它现在永远为真，别再加回「只有带参数才记」的门。
   */
  const traceOn = true;
  const alive = () => {
    const ok = token === aiToken && !aiPaused && !state.winner && state.current === player;
    if (!ok && traceOn) console.log(`[aitrace] exit token=${token}/${aiToken} paused=${aiPaused} winner=${state.winner ?? '-'} current=${state.current} player=${player}`);
    return ok;
  };
  /*
   * 2026-12-22 用户（排查「打到全灭」点了没人动、一回合没走就退出来）：
   * 这个函数里每一处「alive() 不成立就 return」以前都是静默的——玩家只看到
   * 工具栏一闪回到按钮，不知道是"被停止了""被暂停了""已经分出胜负"还是
   * "回合已经交给别人"。这里统一记下最后一次为什么退出（只弹一次）。
   */
  let quietExitWhy = '';
  let quietExitShown = false;
  const noteQuietExit = (): void => {
    if (quietExitWhy || quietExitShown) return;
    if (token !== aiToken) quietExitWhy = 'AI 被停止或换了新对局';
    else if (aiPaused) quietExitWhy = 'AI 被暂停了';
    else if (state.winner) quietExitWhy = `已经分出胜负（${state.players[state.winner]?.name ?? state.winner} 胜）`;
    else if (state.current !== player) quietExitWhy = `回合已经交给${state.players[state.current]?.name ?? state.current}`;
    if (quietExitWhy && godMode() && !godRunning) {
      // 只弹在上帝模式手动托管（不是正常走棋）里：正常对局玩家点暂停/停止不需要解释
      quietExitShown = true;
      toast(`AI 停下了：${quietExitWhy}`);
    }
  };
  const rejected = new Set<string>();
  /*
   * 内核选择走 core 的 `engineForAi`（2026-11-22）：
   * **「高级」这一档现在就是 v3**，不再需要单独勾一颗"实验 AI"。
   * 网络内核（`aiBrain === 'net'`）在下面另走一条路，这里不加载手写引擎。
   */
  const engineId = v4Forced() ? 'v4' : engineForAi({ level: aiLevelOf(state), brain: state.config.aiBrain });

  /*
   * 网络内核：只在 `config.aiBrain === 'net'` 时加载。
   *
   * 加载失败**不中断这一局**——退回手写 AI 并说明一句。让玩家在"点了测试 AI"
   * 之后面对一局卡死的棋，比"这一局先用普通 AI"糟得多。
   *
   * 指挥官模式**不认**它：那个模式的核心是"玩家点名这一格造哪个兵、在哪造"，
   * 而策略网络只认局面，不认 `budget.order`（训练口径里根本没有这个字段）。
   * 让它上，队列就变成了摆设，玩家排的计划一条也不会被执行。
   */
  let brain: typeof import('./rl/brain.ts') | null = null;
  let netPolicy: import('./rl/policy.ts').Policy | null = null;
  if (state.config.aiBrain === 'net' && !state.config.commanderMode) {
    try {
      brain = await netBrain();
      if (!alive()) { noteQuietExit(); return; }
      netPolicy = await brain.loadNetPolicy();
    } catch (err) {
      if (alive()) aiLog(`net-load: ${String(err)}`);
    }
    if (!alive()) { noteQuietExit(); return; }
    if (!netPolicy) {
      toast(`测试 AI 没加载起来（${brain?.netLoadError() ?? '无法加载'}），本回合使用手写 AI`);
    }
  }
  let engine;
  if (!netPolicy) {
    try {
      engine = await aiEngines[engineId]();
    } catch (err) {
      if (alive()) {
        aiLog(`load ${engineId}: ${String(err)}`);
        aiPaused = true;
        toast('AI 加载失败，刷新页面后可继续这一局');
      }
      return;
    }
  }
  if (!alive()) { noteQuietExit(); return; }

  /*
   * 这一回合最多走几步：**按规模算**，不是写死的 50。
   *
   * 为什么换：50 是按"24 个兵各走一步"估的，理论上限（24 兵走一步 + 一轮攻击
   * + 招募/升级）确实会超过它。**但实测没撞过**——2026-11-17 跑了 18 局，
   * 平均每回合 8 步、最多 23 步，因为 AI 在"没有值得做的事"时就自己收手。
   * 所以这次换掉不等于修 bug，是给将来留余量：单兵 AI 上线后扩展会主动提动作，
   * 步数才涨得起来，那时再动它会把"名额变化"和"单兵 AI 效果"混在一起。
   *
   * 在**回合开始时**算一次，不在循环里每一步重算：中途招募会让式子变大，
   * 那等于"钱越多这回合越长"，不是我们想要的语义。
   */
  const stepCap = aiStepCap(state);
  let stepsRun = 0;
  /*
   * 卡死检测：防的是"成功但局面没变"的空转（切换形态、开关姿态这类）。
   *
   * 名额兜不住它——那种动作每一步都合法，能把这一回合剩下的步子全烧光，
   * 表现是"boss 反复变身，仆从一个都没动"。实测里还没出现过（18 局 0 次），
   * 但单兵 AI 一上线，动作来源就变成扩展写的，这种风险才真正开始。
   */
  const stall = aiStallGuard();
  for (; stepsRun < stepCap; stepsRun++) {
    if (!alive()) {
      noteQuietExit();
      return;
    }
    // 打完了就别再摆弄部队：只收手，不 return——这一回合还得正常交割，
    // 否则 state.current 会停在半路，沙盒的"轮到谁"和回合数都对不上。
    if (stopWhen?.()) break;
    // 有网络内核就用它；没有（或加载失败）就退回手写 AI
    const action =
      brain && netPolicy
        ? brain.netNextAction(
            state,
            player,
            netRandFor(state.seed, player === 'A' ? 'A' : 'B', brain.mulberry32),
            netPolicy,
            rejected,
          )
        : engine
          ? aiNextCheckedAction(state, engine, budget, rejected)
          : null;
    if (stepsRun === 0) {
      aiLog(`engine=${netPolicy ? 'net' : engineId} first-action=${JSON.stringify(action ?? null)}`);
    }
    if (!action) {
      /*
       * 决策层返回空 = 这一回合什么都不做（2026-11-19）。
       *
       * 把当时的预算和"被拒过的动作数"一起记下来：预算耗尽（recruit/upgrade/step）
       * 与"根本没有可行动作"在外部看起来一模一样，但病因完全不同。
       */
      aiLog(
        `null-action budget=${JSON.stringify(budget)} rejected=${rejected.size} units=${state.units.filter((u) => u.owner === player).length}`,
      );
      break;
    }

    const actor = state.current;
    const before = state;
    /*
     * **守卫：不许往别人的城里造兵**（2026-11-19）。
     *
     * 现场证据（自动上报 #12）：无城席位 B 的决策是
     * `{"type":"RECRUIT","cityId":"c1"}`，而 c1 是**玩家 A 的城**。
     * 这个动作必然被规则拒绝，AI 收不到"为什么不行"，于是这一回合
     * 只剩空转——外部看到的就是"电脑一回合什么都不做"。
     *
     * 这里提前拦掉：不和规则层打架，只是把非法目标当成"这条不可行"，
     * 让它继续去找移动/攻击。属于兜底，不是修复根因（根因在 ai.ts 的目标选取）。
     */
    if (action.type === 'RECRUIT' && 'cityId' in action && action.cityId) {
      const target = state.cities.find((c) => c.id === action.cityId);
      if (!target || target.owner !== player) {
        aiLog(`guard recruit ${action.cityId} owner=${target?.owner ?? '?'} → 跳过`);
        rejected.add(aiActionKey(action));
        await sleep(0);
        continue;
      }
    }

    /*
     * 2026-12-19：`uncontrolled` 删掉后，收容物各占独立席位（`@statue` 等，controller=ai），
     * 玩家本来就指挥不了它们；AI 替它们执行单兵 AI 动作时不需要再分叉——两种入口等价。
     */
    const trace: ActionTrace | undefined = delay > 0 && !document.hidden ? {} : undefined;
    const result = applyUnitAiAction(state, action, trace);
    const combatBefore = trace && (isCombatAction(action) || trace.volleys?.length) ? viewNow() : undefined;
    if (!result.ok) {
      /*
       * **动作被拒要留痕**（2026-11-19）。
       *
       * 这里原来只把动作塞进 `rejected` 就跳过了，什么痕迹都没有——
       * 于是"AI 一回合什么都没做"在外部看来完全无解。现在把拒绝原因记进
       * aiTrace（屏幕上能看到），一眼就知道是"单位已动过"还是"打不到"。
       */
      aiLog(`reject ${String((action as { type?: string }).type ?? '?')}: ${result.reason}`);
      rejected.add(aiActionKey(action));
      await sleep(0);
      continue;
    }
    const walked = result.movePath?.length ?? 0;
    // 移动沿用 AI 原有的动作间隔，不给每个单位另加等待时间。
    const routeDelay = delay > 0 && walked > 2 ? Math.min(560, 70 * (walked - 1)) : 0;
    recordMovePath(action, result.movePath, routeDelay + delay);
    rejected.clear();
    applied += 1;

    state = result.state;
    /*
     * 肉鸽：AI 循环里也要喂状态机（2026-11-19 修）。
     *
     * 撤离倒计时按"轮到玩家"扣，而"轮到玩家"这一下发生在 **AI 走完之后**——
     * 只在 dispatch 里观察的话永远看不到，倒计时卡住不动。
     */
    /*
     * 免费建造次数（2026-11-19 补）：抽到兵种卡会送一次，用来抵扣下一次造兵的钱。
     * 做法是"先照常付钱、成功后把这一笔退还"——不动规则层的扣费逻辑，
     * 也不会出现"钱不够但免单"的怪状态。
     */
    const stage = activeRogueStage();
    if (action.type === 'RECRUIT' && stage && stage.run.freeBuilds > 0) {
      const cost = state.unitTypes[action.unitType]?.cost ?? 0;
      if (cost > 0) {
        state.players.A.gold += cost;
        stage.run.freeBuilds -= 1;
        rogueSave();
        toast(`免费建造：省下 ${cost} 金（还剩 ${stage.run.freeBuilds} 次）`);
        render();
      }
    }
    rogueAfterAction(before, state);
    const attackMs = recordActionOutcome(before, { action, actor, combatDefeats: result.combatDefeats, trace },
      { before: combatBefore, delay });
    persistMatch(state.winner ? 'immediate' : 'queued');
    // 心跳：AI 真的挪了一步（看门狗按它判断"还在动"还是"卡在半路"）
    aiLoopState.lastBeatAt = Date.now();
    if (action.type === 'RECRUIT') budget.recruited += 1;
    if (action.type === 'UPGRADE') budget.upgraded += 1;

    /*
     * 喂一条"成功执行的动作"。判定卡死就交棒——注意**不能** `return`：
     * 这一回合还得正常交割，否则 `state.current` 会停在半路，
     * 和"打完了只收手"是同一个理由。
     */
    if (stall.note(aiActionKey(action), aiProgressFingerprint(state))) {
      console.warn(
        `[ai] ${player} 同一个动作连续成功了 ${stall.repeats + 1} 次，局面却没有任何变化，` +
          `判定卡死，强制交棒。动作：${aiActionKey(action)}`,
      );
      break;
    }

    // 逐帧重绘是为了让人看清；极快档就不必每步都画，每几步刷一次够了
    if (delay > 0 || stepsRun % 6 === 0) {
      render();
      // 走了两格以上就把这条路线"播完"再走下一步：
      // 否则动画刚起头就被下一个动作的重绘打断，观众只看到棋子闪了一下。
      if (routeDelay) {
        await sleep(routeDelay);
        if (!alive()) { noteQuietExit(); return; }
      }
    }

    // 关键：即使 0ms 也要 await。同步跑完一整回合会把主线程占死，
    // 那段时间里按钮点不动、暂停按不下去——"AI 一快，界面就死了"。
    if (traceOn) console.log(`[aitrace] step ${stepsRun} applied=${applied} delay=${delay} attackMs=${attackMs} action=${action.type} wait=${Math.max(delay, attackMs)}`);
    await sleep(Math.max(delay, attackMs));
  }

  /*
   * 撞到自然上限：留一句告警，别静默截断。
   *
   * 这个分支以前是不存在的——老代码撞 50 步就直接退出循环，谁也不知道。
   * 现在它至少能在控制台留痕：如果以后有人看到这句，说明式子该重推了
   * （或者有个"成功但没用"的动作在空转，那是卡死检测该管的事）。
   */
  if (token !== aiToken) { noteQuietExit(); return; }
  aiLog(`turn- p=${player} applied=${applied} cur=${state.current} winner=${state.winner ?? '-'}`);
  if (stepsRun >= stepCap && alive() && !state.winner) {
    const n = state.units.filter((u) => u.owner === player).length;
    const c = state.cities.filter((x) => x.owner === player).length;
    console.warn(
      `[ai] ${player} 本回合用尽 ${stepCap} 步（兵 ${n} / 城 ${c}），强制交棒。` +
        `如果这经常出现，说明 aiStepCap 的式子该重推了。`,
    );
  }

  if (!alive()) { noteQuietExit(); return; }
  /*
   * 结束回合也要记一笔（2026-11-04）。
   *
   * 人类那边走的是 dispatch → noteStep，AI 这边原来是直接 apply，于是
   * **动作日志里缺了 AI 的每一次 END_TURN**——重放到那里就卡在同一方，
   * 后面全部对不上。补上之后，日志才是一份能重放的完整动作序列。
   */
  const endActor = state.current;
  const beforeEnd = state;
  const endTrace: ActionTrace | undefined = delay > 0 && !document.hidden ? {} : undefined;
  const end = applyAction(state, { type: 'END_TURN' }, endActor, endTrace);
  const endView = endTrace?.volleys?.length ? viewNow() : undefined;
  if (end.ok) {
    state = end.state;
    /*
     * 敌人没兵时它一条动作都没有，循环里那个钩子永远不会触发——
     * 而"轮到玩家"恰好就是这一次结束回合造成的（2026-11-19 修）。
     */
    rogueAfterAction(beforeEnd, state);
    if (endView) {
      recordActionOutcome(beforeEnd, { action: { type: 'END_TURN' }, actor: endActor, trace: endTrace },
        { before: endView, delay });
    } else {
      noteStep(endActor, { type: 'END_TURN' }, beforeEnd);
      noteTurnEnd();
    }
  }
  persistMatch();
  render();
  await sleep(delay);
}

/**
 * 回到首页。
 *
 * 三个入口共用它：启动时、顶栏「新对局」、以及「继续上一局」被误触后想找回门口。
 * 2026-11-04 之前顶栏那颗「新对局」是直接换一局（跳过门面），结果是
 * "开局"这件事有两个门：一个有选项、一个没有。现在它只负责回门口。
 */
let closeTitle: (() => void) | null = null;
/** 存档槽弹窗句柄：声明放在前面，避免靠后的 `let` 撞上启动时的暂时性死区 */
let saveSlotsDialog: ReturnType<typeof openSaveSlotsPanel> | null = null;

function showTitle(opts: { pauseAi?: boolean } = {}): void {
  cancelAutoCard();
  hideContextTip();
  removeModeCoach();
  document.getElementById('musou-guide-btn')?.remove();
  /*
   * 挂到 body，不挂 #app：`appEl.innerHTML` 在启动时会被整块写一次，
   * 之后各处面板还会局部换 innerHTML。挂 body 就与这些渲染彻底无关，
   * 不会出现"第一屏刚出现又被谁刷没了"。
   */
  const host = document.body;
  if (!host) return;
  // 回首页时首页可能已经在了（顶栏按钮连点两下）：再 append 一次就是两层叠着，
  // 撤掉上面那层下面那层还在——"点了开始对局却还是首页"这种 bug 最难查。
  if (host.querySelector('.title-screen')) return;

  /*
   * 只有"打对局打到一半、被按了首页"才暂停 AI。
   *
   * 棋盘还在下面（这是「继续上一局」能瞬开的前提）。如果这局正轮到 AI，
   * 它会在没人看的时候自己往下走——玩家盯着门面，回来发现丢了两个城。
   * 暂停是现成的机制；点「继续上一局」时 kickAiIfNeeded 会把它重新点起来。
   *
   * **启动时不暂停**：开机本来就没有循环在跑（没人调 kickAiIfNeeded），
   * 而存档可能正停在 AI 的回合上——那里暂停等于把一局活棋冻住，
   * 上帝模式那条"对面真由 AI 接手"的用例就是这么红的。
   */
  if (opts.pauseAi) {
    rememberMatchCamera();
    invalidateAiRun();
    aiPaused = true;
  }

  // 启动时 state 可能是占位局；首页预览读当前槽。当前槽还没有对局时，看 0 号自动存档
  // （旧存档刚搬进槽 1 时当前槽已经切到 1；这里只是兜底）。
  flushMatchSave();
  const resume = resumableLocalSlot(localStorage);
  const saved = resume?.state;
  const lesson = loadLesson(localStorage);
  const school = CHAPTERS.find(c => c.kind === 'tutorial');
  const cleared = clearedSet(readProgress(localStorage));
  const next = school?.nodes.find(n => !cleared.has(n.id));
  const learned = tutorialSeen() || !!school?.nodes.some(n => cleared.has(n.id));
  const firstVisit = !learned && !saved && !cleared.size;
  // 看过教学与开过战役是两回事。只打过教学的玩家，第一盘仍给单人入口。
  const firstBattle = !room && !saved && !bootSave && [...cleared].every(id => school?.nodes.some(n => n.id === id));
  const canResumeLesson = lesson && school?.nodes.some(n => n.levelId === lesson.state.config.level?.id);
  if (tutorial.tutorialOn()) tutorial.tutorialExit();
  let preview: TitleOptions['preview'];
  if (saved) {
    try {
      // 上帝模式存档没有"我"（me() 为 null）→ 占位用当前行动方；reveal 由 spectating 给
      const viewer = godFogSeat(saved) ?? me(saved) ?? saved.current;
      preview = { viewer, view: playerView(saved, viewer, spectating(saved) || saved.showAll === true) };
    } catch {
      // 无法预览的旧存档仍可从原入口尝试继续。
    }
  }
  // 首次进入首页前静默对账历史章节/远征进度到典藏系统，保证老玩家直接继承成就
  try {
    syncCollectionFromProgress(readProgress(localStorage), readRogueProgress(), localStorage, true);
  } catch { /* 隐私模式忽略 */ }
  setBoardCanvasPaused(boardEl, true);
  closeTitle = openTitle(host, {
    onClose: () => {
      closeTitle = null;
      syncMatchGuide();
      setBoardCanvasPaused(boardEl, false);
      // 新对局和远征会紧接着打开自己的面板，避免先加载一首旧战局音乐。
      queueMicrotask(() => {
        if (!openingSetupPanel && !pageSignal.aborted) syncCurrentMusic();
      });
    },
    hasSave: Boolean(saved || room),
    preview,
    firstVisit,
    lastEvent: saved && previousCampaignEvent(saved),
    continueLabel: saved ? `${saved.config.level?.name ?? campaignRuleName(saved.config) ?? '战役'} · ${campaignTime(saved) ?? `第 ${saved.round ?? saved.turn} 轮`}` : undefined,
    continueLesson: learned && Boolean(canResumeLesson || next),
    expeditionInProgress: !!readRogueProgress()?.run,
    version: BUILD_VERSION,
    saveVersion: CURRENT_VERSION,
    saveSlots: openSaveSlots,
    onNew: () => newGameFlow(undefined, undefined, {
      initial: saved?.config,
      recommendSolo: firstBattle,
    }),
    onRogue: () => newGameFlow('expedition'),
    onPickLesson: showTutorialPicker,
    onTutorial: () => {
      if (canResumeLesson && learned) {
        launchMatch(lesson.state.config, lesson.state.seed, lesson);
        return;
      }
      const id = next?.levelId ?? school?.nodes[0]?.levelId;
      const level = id && levelById(id);
      if (level) launchMatch(applyLevelToConfig(DEFAULT_CONFIG, level), randomSeed());
      else showTutorialPicker();
    },
    onContinue: () => { if (resume) void continueSlot(resume.n); else openSaveSlots(); },
    onOnline: () => {
      const btn = document.querySelector<HTMLButtonElement>('[data-act="online"]');
      if (btn) btn.click();
      else toast('联机面板没打开，先用「开始对局」打一局本机的');
    },
    onManual: openManualFlow,
    onEditor: openUnitEditorFlow,
    onReplay: pickReplayFile,
    onExportSave: exportWholeSaveFlow,
    onImportSave: () => importWholeSaveFlow(),
    onRestoreProgress: () => importWholeSaveFlow(true),
  });
  window.requestIdleCallback?.(() => {
    if (host.querySelector('.title-screen') && !pageSignal.aborted && !setupPanel) {
      void loadSetupPanel().catch(() => { /* 仍由点击入口处理加载失败。 */ });
    }
  });
}

/**
 * 打开开局面板、确认后换一局。
 *
 * 抽成函数是因为它不止一个调用方（首页的「开始对局」、导入失败后的兜底）。
 * 抄一份的话，两处迟早会走岔（比如只在一处记得关掉房间、重置记录器）。
 *
 * 不先 confirm：打开面板本身就说明了意图，点"取消"等于没放弃。
 * 只有点了面板里的"开始对局"才会覆盖当前存档。
 */

type OpenSetupPanel = typeof import('./ui/setup-panel.ts').openSetupPanel;
let setupPanel: OpenSetupPanel | undefined;
let openingSetupPanel = false;
let openingUnitEditor = false;

async function loadSetupPanel(): Promise<OpenSetupPanel> {
  const { openSetupPanel } = await import('./ui/setup-panel.ts');
  setupPanel = openSetupPanel;
  return openSetupPanel;
}

function openUnitEditorFlow(): void {
  if (openingUnitEditor) return;
  openingUnitEditor = true;
  void import('./ui/unit-editor.ts').then(({ openUnitEditor }) => {
    if (!pageSignal.aborted) openUnitEditor(render);
  }).catch(() => {
    if (!pageSignal.aborted) toast('兵种编辑器加载失败，请重试');
  }).finally(() => {
    openingUnitEditor = false;
  });
}

/**
 * @param tab 打开时停在哪一页。不传＝战役页（原来就是这样）。
 *   「回路线图」传 `'levels'` 直接落到关卡页。
 */
type TitleOpening = { initial?: GameState['config']; recommendSolo?: boolean };

function newGameFlow(tab?: 'battle' | 'levels' | 'editor' | 'expedition', chapter?: string, title?: TitleOpening): void {
  if (openingSetupPanel) return;
  if (setupPanel) {
    startSetupPanel(setupPanel, tab, chapter, title);
    return;
  }
  openingSetupPanel = true;
  void loadSetupPanel().then((openSetupPanel) => {
    if (!pageSignal.aborted) startSetupPanel(openSetupPanel, tab, chapter, title);
  }).catch(() => {
    if (!pageSignal.aborted) toast('开局面板加载失败，请重试');
  }).finally(() => {
    openingSetupPanel = false;
  });
}

function startSetupPanel(
  openSetupPanel: OpenSetupPanel,
  tab?: 'battle' | 'levels' | 'editor' | 'expedition',
  chapter?: string,
  title?: TitleOpening,
): void {
  const draft: { selected?: Set<string> } = {};
  void openSetupPanel(room ? DEFAULT_CONFIG : title?.initial ?? state.config, randomSeed(), {
    recommendSolo: title?.recommendSolo,
    ...(tab ? { tab } : {}),
    ...(chapter ? { chapter } : {}),
    mountExpeditionPacks(host) {
      const saved = readRogueProgress();
      if (!saved || saved.run) {
        host.textContent = saved ? '远征进行中，结束本次出勤后可更改扩展。' : '无法读取远征档案，请检查存储权限。';
        return;
      }
      mountExpeditionPacks(host, saved.profile, expeditionSession(saved.profile).change);
    },
    mountExpedition(host, cancel, entered, configure) {
      // 每次切回营地都重新读档，避免沿用上次打开面板时的编队。
      const saved = readRogueProgress();
      if (!saved) return 'unavailable';
      if (saved.run) return 'resume';
      return openExpeditionBase(saved.profile, cancel, { host, entered, configure, draft });
    },
  }).then((result) => {
    /*
     * 取消 → 回主界面（2026-12-05，用户定的）。
     *
     * ── 为什么不是"什么都不做" ──────────────────────────────────
     *
     * 以前这里是 `return`，于是取消之后**露出的是面板背后那一局**——
     * 玩家从关卡页选了一关、点取消，看到的是自己原来那盘棋，
     * 会以为"取消 = 帮我开了个自由对局"。绕一圈才能回到选关。
     *
     * 用户的说法很直接：**取消就是取消掉这个窗口，回到上一层。**
     * 层是"主界面 → 开局窗口 → 关卡简报"，所以：
     *   · 简报里的取消 → 回选关（`brief-cancel`，在面板内部处理，走不到这里）；
     *   · 开局窗口的取消 → 回主界面（就是这里）。
     *
     * 那一局本身没被丢：它在存档里，回主界面点「继续上一局」就能回来。
     */
    if (!result) {
      showTitle();
      return;
    }
    /*
     * 开局了就要撤掉首页（2026-12-05 修）。
     *
     * 以前这里没这句——因为那时开局面板只从"已经在游戏里"的地方打开，
     * 首页早就关了。现在首页能直接进关卡页，不关的话会出现
     * "棋盘和引导卡都在、但首页盖在上面"的画面（截图抓到过）。
     */
    closeTitle?.();
    if (result === 'expedition-entered') {
      syncCurrentMusic();
      return;
    }
    if (result === 'expedition') {
      openRoguelike();
      return;
    }
    /*
     * 这一局要不要提醒"会替换当前对局"（2026-12-05 步 7）。
     *
     * **只在原来那一局有人动过时才提醒**（用户定的）。
     * 理由很直白：谁都没动过的局就是一张刚摆好的棋盘，替换它不损失任何东西，
     * 弹一句"会替换当前对局"只会让人以为自己在做什么危险操作。
     *
     * 判断必须在 `replaceMatchState` **之前**——那里面会把这个标志重新算一遍。
     */
    launchMatch(result.config, result.seed);
  });
}

/**
 * **真正开一局**（2026-12-06 从 `startSetupPanel` 里抽出来的）。
 *
 * 原来这一段埋在"开局面板点了确定"的回调里，写得像流水账。抽出来的原因很实际：
 * 战报卡上要加一个「下一关」按钮，它得**跳过面板**直接开下一关——
 * 不然玩家打完一关还得再走一遍"选关 → 简报 → 确定"。
 *
 * 两条入口共用这一份，谁也别自己再写一遍：
 *   · 开局面板返回 `SetupResult` → 调它；
 *   · 战报卡点「下一关」 → 调它（配置由 `applyLevelToConfig` 现算）。
 *
 * 传进来的 `config` 必须是**已经算好关卡**的那份（`applyLevelToConfig` 处理过）。
 */
function launchMatch(config: MatchConfig, seed: number, lesson?: LessonCheckpoint): void {
  const replacing = matchTouched;
  suspendSaves(false);
  sideDrawer.collapseDrawer();
  /* 2026-12-27：建局前先把收容美术池注册好——关卡摆的雕像/蜡像在 `onUnitSpawned` 那一刻就要
   * 随机挑美术；以前池子要等渲染才注册，建局时挑空 → 永远没美术（「蜡」字方块）。 */
  if ((config.expansionIds ?? []).includes('containment') || config.level?.expansions?.require?.includes('containment')) {
    try { registerContainmentArtPools(); } catch { /* 美术加载失败不该挡住开局 */ }
  }
  replaceMatchState(lesson?.state ?? createMatch(config, seed, loadCustomUnits()));
  /*
   * **开新局就清掉"剧情卡看过了"的记录**（2026-12-06）。
   *
   * 用户报的：「打已经打过的关卡中的 card 动作又消失了」。
   * 那个记录原来是跨局永久的（按"关卡+回合+文本"做键），
   * 重打同一关时三样全一样 → 判定看过 → 不弹。
   *
   * 用户的决定：每次开新局都重弹。所以它现在的语义是
   * "**这一局内**别重复弹同一张"——只防 render 每帧扫到同一条。
   */
  clearSeenCards();
  /*
   * 托管是**这一局**的临时授权，不该跟着开下一局（2026-11-18）。
   * 不清的话：玩家上一局点过一次"托管"，新开一局自己那一席仍是电脑，
   * 表现就是"点了没反应、打不了"——浮层里 `aiControl.A=true` 就是这么来的。
   */
  state.aiControl = undefined;
  dropHeatFlash();
  detachRoom();
  clearMatchCamera();
  resetZoom();
  clearSelection();
  resetRecorder(!lesson);
  try {
    announceAchievements(noteMatchStart(
      state,
      me(),
      readProgress(localStorage),
      readRogueProgress(),
      localStorage,
    ));
  } catch { /* 存储不可用时忽略 */ }
  // 详细记录只影响本机复盘，战报意愿只从玩家在结算时的选择读取。
  if (!tutorial.lessonOfGuide(config.level?.guide)) {
    persistMatch();
    hasRealSave = true;
  }
  mountGuideIfNeeded(lesson?.progress);
  render();
  focusOpeningCamera();
  if (!tutorial.tutorialOn() && !campaignBriefingOverlay.isOpen()) toast(replacing ? '已切换对局' : '新对局开始');
  kickAiIfNeeded();
}


/**
 * 这一局要不要挂分步引导（见 `LevelDef.guide`）。
 *
 * 挂在 `apply` 上的那个函数和 `startTutorial` 里那份是同一套动作：
 * 先记一笔"玩家做了什么"，再走主循环平常那条路。**两处都要维护**——
 * 以后动引导的 `apply` 记得两边一起改。
 */
let lastLessonFrame: { state: GameState; step: string } | null = null;
function checkpointLesson(): void {
  if (!tutorialSeen()) return;
  const step = tutorial.tutorialStep();
  if (lastLessonFrame?.state === state && lastLessonFrame.step === step) return;
  lastLessonFrame = { state, step };
  if (state.winner) clearLesson(localStorage);
  else if (!saveLesson(localStorage, state, { ...tutorial.lessonProgress(), selectedId: selectedUnitId() }))
    toast('无法保存教学进度，请检查浏览器存储空间');
}

function mountGuideIfNeeded(progress?: tutorial.LessonProgress): void {
  const lesson = tutorial.lessonOfGuide(state.config.level?.guide);
  if (lesson === undefined) return;
  tutorial.tutorialStart({
    apply: (a) => {
      const r = applyAction(state, a);
      if (!r.ok) return;
      tutorial.tutorialNote(a, state);
      recordMovePath(a, r.movePath);
      collectHpDrops(state, r.state, pendingDrops);
      state = r.state;
      render();
    },
    /*
     * 退出引导：这里**不还回原来那局**。和 `exitTutorial` 的区别是——
     * 那条路是"教程临时借棋盘"，这条路是"这一局本来就是你的"。
     * 所以只摘掉卡片，棋盘留着继续打。
     */
    exit: () => {
      tutorial.tutorialExit();
      render();
    },
    /*
     * 最后一步的按钮：从路线图进来的局，这一局是**玩家自己的对局**，
     * 说「回到首页」等于让人以为要退出游戏（用户 2026-12-05 报的"点了没反应"）。
     * 所以改成「回路线图」——和他接下来想做的事一致。
     */
    startLesson: (no) => {
      const id = CHAPTERS.find(c => c.kind === 'tutorial')?.nodes[no - 1]?.levelId;
      const target = id && levelById(id);
      if (target) launchMatch(applyLevelToConfig(DEFAULT_CONFIG, target), no === lesson ? state.seed : randomSeed());
    },
    onFirstBattle: lesson === 1 ? () => {
      const ford = levelById('level:main-ford');
      if (!ford || state.winner !== 'A') return;
      // 上课不占用棋局存档。从课后直接开新对局也不覆盖已有槽。
      flushMatchSave();
      if (slotInfo(localStorage, saveSlotNo).present) {
        const free = listSlots(localStorage).find(slot => !slot.present);
        if (!free) {
          toast('现有存档已保留。请先在存档管理中腾出一个空槽');
          openSaveSlots();
          return;
        }
        switchSaveSlot(free.n);
      }
      launchMatch(applyLevelToConfig({ ...DEFAULT_CONFIG, recordDetail: loadRecordPref() ?? true }, ford), randomSeed());
    } : undefined,
    doneLabel: '回路线图',
    onDone: () => {
      tutorial.tutorialExit();
      newGameFlow('levels');
    },
    /*
     * 「跳过教程」＝这一关直接算过、回路线图（用户 2026-12-05 定）。
     *
     * **算过**是对的：这一关的关卡数据本身就是那一课要教的东西（地图、兵力、
     * 目标都对），玩家只是不想看卡片的逐步说明。跳过 ≠ 没玩过。
     * 不给"算过"的话，跳过的人会卡在路线图上——他不想学，但也没法往下走。
     */
    onSkip: () => {
      markTutorialSeen();
      clearLesson(localStorage);
      tutorial.tutorialExit();
      recordChapterClear();
      newGameFlow('levels');
    },
    refresh: render,
  }, document.body, lesson);
  tutorial.tutorialSnapshot(state);
  if (!progress) return;
  if (!tutorial.restoreLessonProgress(progress)) {
    toast('教学步骤已更新，请从当前棋盘继续');
    return;
  }
  const unit = state.units.find(u => u.id === progress.selectedId && u.owner === 'A' && u.hp > 0);
  if (unit && state.current === 'A') {
    selection = { kind: 'unit', id: unit.id };
    refreshSelection();
  }
}

/** 经典九关和自由出勤共用战场，分别在过关和回基地时结算。 */
let rogue: {
  run: RunState;
  snap: RunnerSnapshot;
  settled: boolean;
  /** 重开时还原进关前的资源，续盘时从 activeRaid 取回。 */
  stageStart?: RunState;
  contracts?: RogueProfile['contracts'];
} | null = null;

const raidUndo = new WeakMap<GameState, NonNullable<RunState['activeRaid']>>();

function matchesRaid(s: GameState, run: RunState): boolean {
  const id = run.zoneId ? 'level:' + run.zoneId : stageAt(run.node).level.id;
  return run.activeRaid?.stageNode === run.node && s.seed === run.seed &&
    s.config.level?.id === id && s.config.extractZoneId === run.zoneId;
}

function resumeRaid(saved: RogueProgress, fromTitle: boolean): boolean {
  const run = saved.run;
  const raid = run?.activeRaid;
  if (!run || !raid || room || replay) return false;
  const board = raid.matchSnapshot ? importMatch(raid.matchSnapshot) : fromTitle ? loadMatch() : state;
  if (!board || !matchesRaid(board, run)) return false;
  const start = parseRun(raid.stageStartSnapshot ?? null);
  rogue = { run, snap: raid.snap, settled: false, contracts: saved.profile.contracts,
    stageStart: start?.seed === run.seed && start.node === run.node ? start : undefined };
  replaceMatchState(board);
  if (run.zoneId && !raid.unitGear) run.activeRaid = updateActiveRaid(board, board, raid.snap, rogueCtx());
  undoStack = [];
  undoLogMarks = [];
  suspendSaves(false);
  aiPaused = false;
  if (fromTitle) {
    closeTitle?.();
    resetZoom();
    clearSelection();
    resetRecorder();
    hasRealSave = true;
    saveMatch(state);
    renderWithCamera(loadMatchCamera(state));
  }
  syncRogueHud();
  if (fromTitle) kickAiIfNeeded();
  return true;
}

function changeBase(p: RogueProfile, a: BaseAction): RogueProfile {
  switch (a.kind) {
    case 'move-unit': return moveBarracksUnit(p, a.uid, a.dir);
    case 'zone': return zoneById(a.id, p.expansions) ? { ...p, selectedZoneId: a.id } : p;
    case 'toggle-pack': return toggleProfileExpansion(p, a.id);
    case 'heal': return healUnitInBarracks(p, a.id);
    case 'heal-all': return healAllBarracks(p);
    case 'equip': return equipFromStash(p, a.uid, a.slot, a.index);
    case 'pass-gear': return swapGearBetweenUnits(p, a.from, a.sourceSlot, a.uid, a.slot);
    case 'unequip': return unequipToStash(p, a.uid, a.slot);
    case 'sell-slot': {
      const next = unequipToStash(p, a.uid, a.slot);
      return next === p ? p : sellStashItem(next, next.stash.length - 1);
    }
    case 'sell-item': return sellStashItem(p, a.index);
    case 'sell-permit': return sellStashItem(p, a.index, 'permits');
    case 'unlock': return unlockUnitWithPermit(p, a.id);
    case 'recruit': return buyRecruit(p, a.id);
    case 'accept': return { ...p, contracts: acceptContract(p.contracts, a.id) };
    case 'refresh-contract': return refreshProfileContract(p, a.id);
    case 'claim': return claimContract(p, a.id);
  }
}

function startZoneRaid(zoneId: string, selectedUids: string[]): boolean {
  const saved = readRogueProgress();
  if (!saved || saved.run || !zoneById(zoneId, saved.profile.expansions)) return false;
  const p = withStarterSquad({ ...saved.profile, selectedZoneId: zoneId });
  if (!saved.profile.barracks.length) selectedUids = p.barracks.map(u => u.uid!);
  const deployed = deploySquadForRaid(p, selectedUids, randomSeed());
  if (!deployed || !writeRogueProgress(deployed)) return false;
  rogue = { run: deployed.run, snap: initRunner(), settled: false, contracts: p.contracts };
  startRogueStage();
  return true;
}

function finishZoneRaid(result: ReturnType<typeof settleStage>): void {
  const stage = rogue!;
  const saved = readRogueProgress();
  if (!saved || saved.run?.seed !== stage.run.seed) {
    stage.settled = false;
    toast('进度已更改，请重新打开基地');
    return;
  }
  invalidateAiRun();
  syncRogueHud();
  const success = result.summary.extracted;
  playSfx(success ? 'victory' : 'defeat');
  const ending = !success ? 'wiped' : result.halfDone ? 'abandon' : 'clear';
  const profile = settleRaidToProfile(saved.profile, result, ending);
  profile.extracts = (saved.profile.extracts ?? 0) + Number(success);
  const contracts = profile.contracts.filter((c, i) => c.progress > saved.profile.contracts[i].progress)
    .map(c => `${c.title} · ${c.progress}/${c.target}${c.completed ? ' · 已达成，回基地领奖' : ''}`);
  let committedProfile = '';
  function commitRaid() {
    const latest = readRogueProgress();
    if (latest?.run?.seed !== stage.run.seed) return false;
    if (!writeRogueProgress({ profile, run: null })) return false;
    committedProfile = JSON.stringify(readRogueProgress()?.profile);
    const match = loadMatch();
    if (match && matchesRaid(match, stage.run)) clearMatch();
    hasRealSave = !!match && !matchesRaid(match, stage.run);
    return true;
  }
  let stored = commitRaid();
  openSettlePanel({
    zone: true, detail: result, contracts, halfDone: result.halfDone,
    ending: success ? undefined : 'wiped', gold: success ? result.gold : 0,
    refund: success ? result.refund : 0, taken: result.taken, left: result.left,
    onSellSurplus: () => {
      if (!stored) stored = commitRaid();
      const latest = readRogueProgress();
      if (!stored || !latest || latest.run || JSON.stringify(latest.profile) !== committedProfile) return false;
      const sold = settleRaidToProfile(saved.profile, result, ending, true);
      sold.extracts = profile.extracts;
      return writeRogueProgress({ profile: sold, run: null });
    },
    onNext: () => {
      if (!stored && !commitRaid()) return false;
      rogue = null;
      openRoguelike();
    },
  });
}

function activeRogueStage(s = state): typeof rogue {
  if (!rogue || rogue.settled || room || replay || !matchesRaid(s, rogue.run)) return null;
  return rogue;
}

function readRogueProgress(): RogueProgress | null {
  try {
    return loadRogueProgress(localStorage);
  } catch {
    toast('无法读取远征搜掠存档');
    return null;
  }
}

function writeRogueProgress(progress: RogueProgress): boolean {
  try {
    storeRogueProgress(localStorage, progress);
    return true;
  } catch {
    toast('无法保存远征搜掠进度，请检查浏览器存储空间后重试');
    return false;
  }
}

function rogueSave(): boolean {
  if (!rogue) return false;
  const saved = readRogueProgress();
  if (!saved) return false;
  if (saved.run?.seed !== rogue.run.seed || saved.run.node > rogue.run.node) {
    toast('远征搜掠进度已在另一个页面更新，请重新打开');
    return false;
  }
  saved.profile.discoveredItems = syncDiscoveredItems(saved.profile, rogue.run.activeRaid?.discoveredInRaid);
  return writeRogueProgress({ ...saved, run: rogue.run });
}

function rogueCtx() {
  const st = stageAt(rogue!.run.node);
  return {
    run: rogue!.run,
    stageIndex: rogue!.run.node,
    evacTurns: st.meta.evacTurns,
    expectedTurns: st.meta.expectedTurns,
    playerSeat: 'A' as const,
    // 遗物：军械（带回的兵满血）。兵额不加任何东西——它就是城格数（2026-11-21）
    healIntake: healsIntake(rogue!.run),
  };
}

function hardResetRogue(): boolean {
  const saved = readRogueProgress();
  if (!saved) return false;
  if (saved.run && saved.run.seed !== rogue?.run.seed) {
    toast('另一页已开启新战局，请重新打开远征营地');
    return false;
  }
  try {
    clearRogueProgress(localStorage);
  } catch {
    toast('无法清空远征搜掠进度，请检查浏览器存储权限');
    return false;
  }
  rogue = null;
  syncRogueHud();
  // 同一存档槽也可能是普通对局，只有搜打撤棋盘需要退出。
  if (!room && !replay) {
    const match = loadMatch();
    if (match?.lootOwner === 'A') {
      clearMatch();
      hasRealSave = false;
    }
    if (state.lootOwner === 'A') {
      suspendSaves(true);
      replaceMatchState(createMatch(DEFAULT_CONFIG, randomSeed(), loadCustomUnits()));
      undoStack = [];
      undoLogMarks = [];
      clearSelection();
      resetRecorder();
      render();
    }
  }
  openRoguelike();
  return true;
}

function openRoguelike(): void {
  const saved = readRogueProgress();
  if (!saved) return;
  if (resumeRaid(saved, true)) return;
  if (saved.run?.zoneId && !saved.run.activeRaid) {
    // 编队已扣除而首次棋盘写入中断，按同一个种子完成建局。
    rogue = { run: saved.run, snap: initRunner(), settled: false, contracts: saved.profile.contracts };
    startRogueStage();
    return;
  }
  rogue = saved.run ? { run: saved.run, snap: initRunner(), settled: false, contracts: saved.profile.contracts } : null;
  syncRogueHud();
  showRunPanel();
}

/** 首页和开局面板共享存档校验。成功写入后推进快照，仍拒绝覆盖其他页面的进度。 */
function expeditionSession(profile: RogueProfile) {
  let expected = JSON.stringify(profile);
  function current() {
    const saved = readRogueProgress();
    return saved && !saved.run && JSON.stringify(saved.profile) === expected ? saved : null;
  }
  function change(action: BaseAction) {
    const saved = current();
    if (!saved) return null;
    const next = changeBase(saved.profile, action);
    if (next === saved.profile || !writeRogueProgress({ profile: next, run: null })) return null;
    const fresh = readRogueProgress();
    if (!fresh || fresh.run) return null;
    expected = JSON.stringify(fresh.profile);
    return fresh.profile;
  }
  function reload() {
    const fresh = readRogueProgress();
    if (!fresh || fresh.run) return null;
    expected = JSON.stringify(fresh.profile);
    return fresh.profile;
  }
  return { current, change, reload };
}

function openExpeditionBase(
  profile: RogueProfile,
  cancel: () => void,
  embedded?: { host: HTMLElement; entered: () => void; configure: () => void; draft: { selected?: Set<string> } },
) {
  function leaveOnSuccess(ok: boolean) {
    if (ok) embedded?.entered();
    return ok;
  }
  const { current, change, reload } = expeditionSession(profile);
  return openBase({
    host: embedded?.host,
    configure: embedded?.configure,
    draft: embedded?.draft,
    onHardReset: () => leaveOnSuccess(!!current() && hardResetRogue()),
    profile,
    change,
    reload,
    start: (id, squad) => leaveOnSuccess(!!current() && startZoneRaid(id, squad)),
    exportCode: () => exportRogueCode(loadRogueProgress(localStorage)),
    replace(target) {
      if (!current()) return false;
      try {
        if (target === 'backup') {
          if (!restoreRogueBackup(localStorage)) return false;
        } else {
          if (target.run?.activeRaid) {
            const board = importMatch(target.run.activeRaid.matchSnapshot ?? '');
            if (!board || !matchesRaid(board, target.run)) return false;
          }
          if (!writeRogueProgress(target)) return false;
        }
        openRoguelike();
        return leaveOnSuccess(true);
      } catch { return false; }
    },
    onClose: cancel,
  });
}

function showRunPanel(): void {
  console.info('[rogue] 打开关卡面板', rogue ? `node=${rogue.run.node}` : 'no-run');
  const profile = readRogueProgress()?.profile;
  if (!profile) return;
  if (!rogue) {
    openExpeditionBase(profile, () => showTitle());
    return;
  }
  const st = stageAt(rogue.run.node);
  const playing = activeRogueStage() !== null;
  openRunPanel({
    playing,
    onExport: playing ? () => exportRogueCode(loadRogueProgress(localStorage)) : undefined,
    run: rogue.run,
    stageNo: rogue.run.node + 1,
    total: SLICE_STAGES.length,
    stageTitle: `${actLabel(rogue.run.node)} · ${st.level.name}${isBossStage(rogue.run.node) ? ' · BOSS' : ''}`,
    onStart: playing ? () => {} : startRogueStage,
    profile,
    onHardReset: hardResetRogue,
    onAbandon: rogue.run.zoneId ? undefined : () => {
      if (archiveRun('abandon')) {
        rogue = null;
        syncRogueHud();
      }
      showRunPanel();
    },
    /*
     * 卖掉一件装备换钱（2026-11-30）。
     *
     * 这是 3 格第一次真正可动：以前装备只能"系统发、自动留最好的"，
     * 玩家看着三格却什么都做不了。先给"卖"，"换给别人"等仓库落地。
     */
    onSellGear: (idx, slot) => {
      if (!rogue) return;
      const sold = sellGearAt(rogue.run, idx, slot);
      if (!sold) return;
      toast(`卖掉【${itemById(sold.item)?.name ?? sold.item}】，+${sold.gold} 金`);
      rogueSave();
      showRunPanel();
    },
    onClose: () => { if (!playing) showTitle(); },
  });
}

function startRogueStage(): void {
  if (!rogue) return;
  /*
   * 进关前先拍一份 run（2026-11-21）。
   *
   * 「重开本关」把它整份盖回去就等于"这一关没发生过"——金币、遗物、卡、
   * 免费建造次数、城墙进度、城血全都回到进关那一刻。拍在这里而不是
   * 结算之后，是因为玩家可能在**任何时候**想重开（中途被打崩就该能重来）。
   */
  delete rogue.run.activeRaid;
  rogue.stageStart = structuredClone(rogue.run);
  const st = stageAt(rogue.run.node);
  const zone = zoneById(rogue.run.zoneId);
  const raidPacks = normalizeExpeditionPacks(rogue.run.expansions);
  const checked = validateLevel(zone ? buildZoneLevel(zone, rogue.run.seed, raidPacks) : st.level);
  if (!checked.ok) {
    toast(`这一关的数据有问题：${checked.errors[0] ?? '未知'}`);
    return;
  }
  // 精英怪只存在于肉鸽：必须一起交给建局，否则关卡里的 elite_* 摆不出来
  const units = mergeUnits(mergeUnits(loadCustomUnits(), ELITE_UNIT_MAP), compileUnits(rogue.run.cards));
  /*
   * 第 3 条（"只能造抽到的卡"）**暂不用 enabledUnits 实现**：
   * 它会把 `state.unitTypes` 一起裁掉，而关卡摆兵是按这张表查兵种的——
   * 裁掉 longbow/knight 之后，第 2、3 关的敌人会**静默不出现**。
   * 正确的落点是"产兵候选列表"那一层（只影响玩家能点什么），
   * 那需要改城市面板，不在这一轮里。
   */
  /*
   * **只能造"手上的兵"**（第 3 条）。
   *
   * 用 `recruitOnly` 而不是 `enabledUnits`：后者会把兵种表一起裁掉，
   * 关卡摆兵的骑士/长弓会变成"这一局没有这个兵种"而静默跳过。
   */
  /*
   * 可造清单用**升级后的类型 id**（2026-11-19）：
   * 卡加成不再覆盖原兵种（否则敌人同兵种一起变强），
   * 所以玩家能造的必须是 `militia~L2` 这种专属类型。
   */
  /*
   * 可造清单按**兵种**归并，只留最高级（2026-11-20）。
   * 以前同一兵种会出现 `民兵 +1` 和 `民兵 +2` 两个选项，
   * 点错档位就会觉得"升了级但数值没变"。
   */
  const allowed = buildableTypes(rogue.run);
  const buildable = allowed.length > 0 ? allowed : ['militia', 'archer'];
  replaceMatchState(createMatch(
    {
      ...DEFAULT_CONFIG,
      level: checked.level,
      ...(raidPacks.length ? { expansionIds: raidPacks } : {}),
      ...(zone ? { extractZoneId: zone.id } : {}),
      startEra: rogue.run.cityEra,
      // 城市与经济单位都不产金：肉鸽的钱只能从战果来
      noIncome: true,
      recruitOnly: buildable,
      // 整备关加固过城墙 → 城更大（兵额 4 → 9）
      citySize: citySizeFor(rogue.run.wallProgress),
      /*
       * **Boss 关：Boss 只守不出，占它的城不收重建费**（2026-11-20）。
       *
       * 前一条：Boss 有城就会一回合一个地补兵，玩家打掉一个又出来一个，
       * 这关永远清不完。禁的是"生产"，不是"行动"——它照样会打你。
       * 后一条：肉鸽里占领敌城没有任何回报（这一关打完就结束），
       * 还按普通对局收"城血 × 2.5"的重建费，等于赢了倒贴。
       */
      ...(stageAt(rogue.run.node).meta.slot === 3
        ? { noEconomySeats: ['B'], freeRebuild: true }
        : {}),
    },
    rogue.run.seed,
    units,
  ));
  // 肉鸽才开"地上有战利品"（2026-11-29 真拾取）；普通对局不开，rules 里那段是空转
  state.drops = [];
  // 只有玩家能开箱/捡东西：敌人路过不开箱（2026-11-29）
  state.lootOwner = 'A';
  // 钥匙跨关保留（2026-11-29）：上锁箱要 1 把，一档箱有三成半概率爆
  const scenario = zone && zoneScenario(zone, rogue.run.seed, raidPacks);
  state.lootKeys = (rogue.run.keys ?? 0) + (scenario?.mutator.bonusKeys ?? 0);
  /*
   * 箱子（2026-11-29）：越往后的关卡越多。
   * 第 0 关 3 个，之后每关 +1，封顶 6——再多的话"要不要去搜"就变成"全搜一遍"。
   */
  state.chests = zone ? zoneChests(state, zone, rogue.run.seed) : placeChests(state, Math.min(6, 3 + rogue.run.node), randomSeed());
  /*
   * 三档箱的守卫：**一座塔**（2026-11-29）。
   *
   * 用建筑而不是"驻守的兵"：建筑天然不动、会反应射击，
   * 不需要给 AI 加"守点"角色——那是这整套里最重的一块工作量。
   * 玩家一眼看得出"这箱子有东西罩着"，打不打就成了纯决策。
   */
  {
    const guards = placeGuards(state, state.chests ?? [], rogue.run.cityEra);
    let gseq = state.nextUnitSeq ?? 1;
    for (const g of guards) {
      const def = state.unitTypes[g.type];
      if (!def) continue;
      state.units.push({
        id: `u${gseq++}`,
        type: g.type,
        owner: 'B',
        x: g.x,
        y: g.y,
        hp: def.maxHp,
        kills: 0,
        moved: true,
        acted: true,
        // 守卫不算敌人：不挡撤离（见 types.ts 的 lootGuard）
        lootGuard: true,
      });
    }
    state.nextUnitSeq = gseq;
  }
  /*
   * **只有"手上没人"时才发初始兵**（2026-11-19 用户点名的第 5 条）。
   *
   * `createMatch` 会给没写 deploy 的席位自动撒一队开局兵（3 个战斗兵 + 2 个经济单位）。
   * 原来我只删了经济单位，于是**每一关都凭空多出 3 个兵**——玩家从上一关辛苦带回来的
   * 兵反倒成了"额外附加"，兵额、保留兵力这些设计全被稀释。
   *
   * 现在的规则：
   *   · 花名册非空 → 清掉自动兵，**只摆花名册**（第 2 关起就该是这样）；
   *   · 花名册为空 → 保留自动兵当"紧急征召"（第一关，或全灭后重开），
   *     但仍然删掉经济单位（肉鸽里不产钱）。
   */
  const hasRoster = rogue.run.roster.length > 0;
  /*
   * **只有第 1 关给紧急征召**（2026-11-19 用户指出）。
   *
   * `createMatch` 会给没有部署的席位自动撒 5 个（3 战斗 + 2 经济）。
   * 之前只在"有花名册"时清掉，于是后几关只要花名册是空的（比如刚被打光），
   * 就会白拿 3 个兵——Boss 关尤其明显，看起来像"开局送兵没删干净"。
   *
   * 现在：有花名册 → 只摆花名册；第 1 关 → 留 3 个战斗兵当起步；
   * 第 2 关以后且花名册为空 → 一个都不给（那本来就该判这一局结束了）。
   */
  const firstStage = rogue.run.node === 0;
  state.units = state.units.filter((u) => {
    const def = state.unitTypes[u.type];
    const isCombat = !def || def.category === 'combat';
    if (u.owner !== 'A') return isCombat || !!u.lootGuard; // 敌人那边照常只去经济单位
    if (hasRoster) return false; // 有花名册：一个默认兵都不要
    if (firstStage) return isCombat; // 第 1 关：保留战斗兵
    return false; // 后续关卡且没人：不送
  });
  if (hasRoster) deployRosterAtCity(state, rogue.run.roster, 'A');
  /*
   * 空投援军：上一关攒的战术卡在这里落地（2026-11-19）。
   * 不占兵额——它是"临时工"，结算时照样按城内/城外判定。
   */
  /*
   * 号角（遗物）：只在第 1 关给一次免费援军（2026-11-19）。
   * 和空投援军共用同一段落位逻辑，区别只在"从哪来"。
   */
  const horn = rogue.run.node === 0 ? hornFreebies(rogue.run) : 0;
  if (horn > 0 || rogue.run.tactics.includes('airdrop')) {
    const useAirdrop = rogue.run.tactics.includes('airdrop');
    rogue.run.tactics = rogue.run.tactics.filter((x) => x !== 'airdrop');
    const city = state.cities.find((c) => c.owner === 'A' && !c.ruined);
    const spots = city ? cityTiles(city) : [];
    const taken = new Set(state.units.map((u) => `${u.x},${u.y}`));
    let seq = state.nextUnitSeq;
    let placed = 0;
    const want = Math.max(horn, useAirdrop ? 2 : 0);
    for (const s2 of spots) {
      if (placed >= want) break;
      if (taken.has(`${s2.x},${s2.y}`)) continue;
      const def = state.unitTypes['militia'];
      state.units.push({
        id: `u${seq++}`,
        type: 'militia',
        owner: 'A',
        x: s2.x,
        y: s2.y,
        hp: def?.maxHp ?? 10,
        kills: 0,
        moved: false,
        acted: false,
      });
      placed += 1;
    }
    state.nextUnitSeq = seq;
    rogueSave();
    toast(`${useAirdrop ? '空投援军' : '号角'}到位：${placed} 个民兵`);
  }
  if (zone) {
    bindZoneAiAnchors(state, zone);
    refreshMemory(state);
  }
  applyRogueStageSetup();
  state.aiControl = undefined;
  closeTitle?.();
  dropHeatFlash();
  detachRoom();
  clearMatchCamera();
  resetZoom();
  clearSelection();
  resetRecorder();
  rogue.snap = initRunner();
  rogue.settled = false;
  rogue.run.activeRaid = {
    stageNode: rogue.run.node, snap: rogue.snap, lootLog: [],
    stageStartSnapshot: JSON.stringify(rogue.stageStart),
  };
  if (zone) rogue.run.activeRaid = updateActiveRaid(state, state, rogue.snap, rogueCtx());
  undoStack = [];
  undoLogMarks = [];
  suspendSaves(false);
  aiPaused = false;
  persistMatch();
  hasRealSave = true;
  render();
  focusOpeningCamera();
  toast(zone && scenario ? `出勤 · ${zone.name}（${scenario.biome.name} · ${scenario.mutator.name}）` : `远征搜掠 第 ${rogue.run.node + 1}/${SLICE_STAGES.length} 关：${st.level.name}`);
  syncRogueHud();
  kickAiIfNeeded();
}

/** dispatch 里每走一步之后调：只读局面，推进状态机 */
/**
 * 给所有敌方席位下发"主动进攻"。
 *
 * **每一手都要重发**（2026-11-19 修）：`orderDirectives` 是"这一回合的打法"，
 * AI 用掉之后会清空，所以只在开局发一次的话，第二回合起敌人又原地待着了
 * ——用户看到的"进攻意图只有第一回合"就是这么来的。
 */
function applyRushDirective(): void {
  const foeSeats = [...new Set(state.units.filter((u) => u.owner !== 'A').map((u) => u.owner))];
  if (foeSeats.length === 0) return;
  state.orderDirectives = {
    ...(state.orderDirectives ?? {}),
    ...Object.fromEntries(foeSeats.map((seat) => [seat, { strategy: 'rush' as const }])),
  };
}

/** 已经做过"城血翻倍"的状态（同一份状态只翻一次） */
const cityScaled = new WeakSet<GameState>();

function foesLeft(s: GameState): number {
  return s.units.filter((u) => u.owner !== 'A' && u.hp > 0).length;
}

/**
 * 建局时只跑一次：城血翻倍 / 城血跨关 / 铁壁护甲 / ai.pressure。
 *
 * **2026-11-19 修**：这几段原来被放进了 `rogueAfterAction`（每走一步都跑），
 * 于是城血一路 30→60→120… 变成 `4.53e+24`，城防也每步 +2。
 * 它们属于"开局布置"，只能在新的一局建好之后跑一次。
 */
function applyRogueStageSetup(): void {
  if (!rogue) return;
  /*
   * 遗物「铁壁」：城防 +2（2026-11-19）。城对象在 createMatch 里已经生成，
   * 这里直接加护甲——规则层读的是 `city.armor`，不另设开关。
   */
  /*
   * 城的血跨关保留（2026-11-19）。
   *
   * 之前每关 `createMatch` 都造一座**满血新城**，等于"城自动修满"，
   * 于是整备里的"修城"没有落点。现在：
   *   · 整备选了修城 → 这一关开局补满；
   *   · 否则把上一关结束时的城血带过来（不超过上限）。
   */
  /*
   * 肉鸽的城血翻倍（2026-11-19 用户定）。
   *
   * 理由：三幕九场、城血跨关保留，按普通对局的血量打不到第三幕——
   * 城在第 4~5 场就见底了。翻倍之后"守城"才有余地，
   * 修城也从"救命"变成"规划"。
   *
   * 顺序很重要：**先翻倍上限，再套用上一关带回来的血量**（那个数已经是翻倍后的刻度）。
   */
  const CITY_HP_MULT = 2;
  /*
   * 同一份状态只翻一次（2026-11-19）。
   *
   * 光把 `*= 2` 改成"基础值 × 2"还不够：如果 `startRogueStage` 被重复调用
   * 而 state 是同一份（续局、重开本关），基础值本身已经被翻过了，仍会继续涨。
   * 用一个 WeakSet 记住"这份状态翻过没"，比往 config 里塞字段干净。
   */
  const needScale = !cityScaled.has(state);
  if (needScale) cityScaled.add(state);
  for (const c of state.cities) {
    if (c.owner !== 'A') continue;
    if (!needScale) break;
    /*
     * **按基础值算 2 倍，不能在当前值上乘**（2026-11-19 修）。
     *
     * 之前写的是 `c.maxHp *= 2`：只要这一关的城被重复处理（续局、重开本关、
     * 读档后再建局），就会一路 30→60→120→240…，玩家看到的是
     * `4.53e+24` 这种血条。改成"基础值 × 2"之后，无论跑多少次都是同一个数。
     */
    const baseHp = c.maxHp;
    c.maxHp = Math.round(baseHp * CITY_HP_MULT);
    c.hp = c.maxHp;
    if (rogue.run.repairNext) {
      c.hp = c.maxHp;
    } else if (typeof rogue.run.cityHp === 'number' && Number.isFinite(rogue.run.cityHp)) {
      // 存的数可能是旧版本写坏的：超过上限就按满血算，不要把脏数据带进棋盘
      c.hp = Math.max(1, Math.min(c.maxHp, rogue.run.cityHp));
    }
    // 顺手把 run 里的记录也归一到这一关的真实刻度
    rogue.run.cityHp = c.hp;
  }
  if (rogue.run.repairNext) rogue.run.repairNext = false;
  const armorBonus = cityArmorBonus(rogue.run);
  if (armorBonus > 0) {
    for (const c of state.cities) if (c.owner === 'A') c.armor += armorBonus;
  }
}

function announceRaidLoot(events: RaidLootEvent[]) {
  if (!events.length) return;
  const known = new Set(readRogueProgress()?.profile.discoveredItems);
  toast(events.map(({ unitId, itemId, placed, tier }) => {
    const u = state.units.find(v => v.id === unitId)!;
    const roster = rogue?.run.roster.find(r => r.uid === u.rosterUid);
    const who = [roster?.serial, state.unitTypes[roster?.type ?? u.type]?.name].filter(Boolean).join('·');
    const item = `【${isPermitItem(itemId) ? '许可' : rarityLabel(itemId)}】${itemWithEffect(itemId)}`;
    if (!placed) return `背囊已满！${item}留在脚下，可在右侧面板丢弃旧物品后拾取！`;
    const fresh = itemById(itemId) && !known.has(itemId);
    known.add(itemId);
    const verb = tier ? '开启' + ['', '散落箱', '上锁箱', '守卫箱'][tier] + '获得' : '拾取';
    return `✨ ${who} ${verb}${item}！${fresh ? '（新图鉴！）' : ''}`;
  }).join(' '));
}

function rogueAfterAction(prev: GameState, next: GameState): void {
  const stage = activeRogueStage(next);
  if (!stage) return;
  if (next.winner && next.winner !== 'A') {
    if (stage.run.zoneId) {
      stage.run.activeRaid = updateActiveRaid(prev, next, stage.snap, rogueCtx());
      finishRogueStage();
      return;
    }
    playSfx('defeat');
    stage.settled = true;
    stage.run.keys = next.lootKeys ?? stage.run.keys;
    syncRogueHud();
    // 仍然立即归档，留在已有的结算页播完败局前奏，玩家可随时返回首页。
    const saved = archiveRun('wiped');
    toast('城池失守，这一局结束了');
    openSettlePanel({
      gold: 0, taken: [], left: [], refund: 0, halfDone: true, ending: 'wiped',
      onNext: () => {
        if (!saved && !archiveRun('wiped')) return false;
        closeRogueRun();
        return true;
      },
    });
    return;
  }
  /*
   * 兜底：无城席位必须有 ai.pressure，否则 AI 决策层返回空（2026-11-19）。
   * 关卡校验可能不认识这个字段，所以建局这里再写一次。
   */
  if (state.config.level) {
    state.config.level.ai = { ...(state.config.level.ai ?? {}), pressure: 1 };
  }
  if (!next.config.extractZoneId) applyRushDirective(); // 仅旧九关逐手重发冲锋令
  const before = stage.snap;
  const events: RaidLootEvent[] = [];
  stage.run.activeRaid = updateActiveRaid(prev, next, before, rogueCtx(), events);
  const { spawned, alertLevel, accelerated } = tickRaidEscalation(next, rogueCtx());
  if (spawned.length || events.length) {
    refreshMemory(next);
    cachedView = null;
  }
  announceRaidLoot(events);
  if (events.length) {
    playSfx('chest-open');
    try {
      announceAchievements(noteExpeditionEvent(
        'chest',
        events.length,
        readProgress(localStorage),
        readRogueProgress(),
        localStorage,
      ));
    } catch { /* 存储不可用时忽略 */ }
  }
  if (accelerated) toast('敌军残部清空，指挥部拉响警报！追兵即将抵达！');
  if (spawned.length) {
    playSfx('alert-wave');
    keepPlaying(next);
    toast(`⚠️ 警戒 Lv.${alertLevel}！${spawned.length} 名追兵已从战区外围切入！`);
  }
  const after = stage.run.activeRaid.snap;
  /*
   * 撤离一开始就把"先别判胜负"打开（2026-11-19）：
   * 否则 `doEndTurn` 会以"玩家已赢"为由早退，回合不推进、`moved` 不重置，
   * 于是撤离只有第一手能动。撤离结束（进入下一关/结算）时再关掉。
   */
  // 2026-11-29：撤离改由撤离点触发，清场不再是终点——
  // 所以"先别判胜负"也要覆盖"敌人清空了但玩家还没撤"的那段时间
  state.config.holdWinner = after.phase === 'evac' || foesLeft(state) === 0;
  stage.snap = after;
  // 撤离期间每一步都可能被引擎重新判胜（玩家清场即判胜），见到就抹掉
  if (after.phase !== 'battle' || foesLeft(state) === 0) keepPlaying(state);
  syncRogueHud();
  if (!stage.run.zoneId && before.clearedTurn === null && after.clearedTurn !== null && after.phase === 'battle') {
    toast('敌人清空了。回城（自己的城市）待两个回合就能撤出——也可以继续搜');
  }
  if (after.phase === before.phase && after.evacLeft === before.evacLeft) return;

  if (after.phase !== before.phase) {
    if (after.phase === 'evac') {
      keepPlaying(state);
      toast(`敌人清空！还有 ${after.evacLeft} 手把兵带回城（只有城里的能带走）`);
      render();
    } else if (after.phase === 'done') {
      finishRogueStage();
    }
  } else if (after.phase === 'evac') {
    // 撤离中扣了一手
    keepPlaying(state);
    toast(`撤离：还剩 ${after.evacLeft} 手`);
    render();
  }
}

function finishRogueStage(): void {
  if (!rogue || !activeRogueStage()) return;
  console.info('[rogue] 结算开始');
  // 先置位再干活：结算过程中任何回调都不该再触发一次结算
  rogue.settled = true;
  const st = stageAt(rogue.run.node);
  const res = settleStage(state, rogue.snap, rogueCtx());
  if (rogue.run.zoneId) return finishZoneRaid(res);
  delete rogue.run.activeRaid;
  rogue.run.nextSerial = res.nextSerial;
  rogue.run.gold += res.gold + res.refund;
  // 战利品先入账，再收治疗费：这样"捡到的东西"能拿来付医药费
  rogue.run.gold += res.lootGold;
  rogue.run.keys = res.keys;
  if (res.sold.length > 0) toast(`卖掉战利品 ${res.sold.length} 件，得 ${res.lootGold} 金`);
  if (res.dropped > 0) toast(`${res.dropped} 件战利品因为 3 格装不下丢掉了`);
  /*
   * 治疗（2026-11-29）：缺多少血补多少，最多 25% 单价。
   * 钱不够就先治贵的，治不起的带着伤留在花名册里——不把金币扣成负数。
   */
  const heal = healRoster(
    res.taken,
    rogue.run.gold,
    (u) => state.unitTypes[u.type]?.cost ?? 0,
    (u) => maxHpWithGear(state.unitTypes, u.type, u.gear),
  );
  rogue.run.gold -= heal.paid;
  rogue.run.roster = heal.roster;
  if (heal.paid > 0) toast(`治疗费 ${heal.paid} 金：${heal.healed} 人回满`);
  if (heal.spared > 0) toast(`${heal.spared} 人没钱治，带着伤继续`);
  /*
   * 制式装备（2026-11-29）：**活着回来才发**。
   *
   * 战场上新造的兵这一关是裸装的——装备不是"出厂自带"，而是"带队回来的奖励"，
   * 这样"打完了才发"和搜打撤的"带出去才算"是同一个逻辑。
   * 已经有装备的兵（上一关发的）不覆盖，保留原来的。
   */
  const kit = starterKit(rogue.run.cityEra);
  rogue.run.roster = rogue.run.roster.map((u, i) => ({
    ...u,
    gear: u.gear && u.gear.some((g) => g) ? u.gear : [...kit],
    serial: u.serial ?? i + 1,
  }));
  /*
   * 拿到遗物要**当场说清是什么效果**（2026-11-19）。
   * 之前只往数组里塞个 id，玩家在界面上看不到任何东西。
   */
  if (st.meta.relic && !rogue.run.relics.includes(st.meta.relic)) {
    rogue.run.relics.push(st.meta.relic);
    const def = RELIC_BY_ID[st.meta.relic];
    if (def) toast(`获得遗物【${def.name}】：${def.blurb}`);
  }
  const finished = rogue.run.node + 1;
  const ending = finished >= SLICE_STAGES.length
    ? (res.taken.length > 0 ? 'clear' : 'wiped') : undefined;
  playSfx(ending === 'wiped' ? 'defeat' : 'victory');
  if (!ending) rogue.run.node = finished;
  // 城血要带回下一关（2026-11-19）：不然修城没有意义
  const ownCity = state.cities.find((c) => c.owner === 'A');
  if (ownCity) rogue.run.cityHp = Math.max(1, ownCity.hp);
  let saved = ending ? archiveRun(ending) : rogueSave();
  if (ending !== 'wiped') {
    try {
      announceAchievements(noteExpeditionEvent(
        ending === 'clear' ? 'clear' : 'extract',
        1,
        readProgress(localStorage),
        readRogueProgress(),
        localStorage,
      ));
    } catch { /* 存储不可用时忽略 */ }
  }
  syncRogueHud();
  openSettlePanel({
    gold: res.gold, detail: res, healPaid: heal.paid,
    taken: res.taken,
    left: res.left,
    refund: res.refund,
    halfDone: res.halfDone,
    ending,
    onNext: () => {
      if (!saved) saved = ending ? archiveRun(ending) : rogueSave();
      if (!saved) return false;
      if (ending) {
        closeRogueRun();
        return;
      }
      try {
        offerRogueCards(() => {
          // 从第 2 关起，进关前有一次整备
          maybeRest(() => {
            toast(`下一关：${stageAt(rogue!.run.node).level.name}`);
            showRunPanel();
          });
        });
      } catch (err) {
        /*
         * 三选一挂了也不能让整条链断掉（2026-11-19）：
         * 原来的写法里这里抛错就是"面板消失、什么都不弹"，
         * 玩家看到的就是"打完一关就没下文了"。出错也要能进下一关。
         */
        console.error('[rogue] 三选一失败', err);
        toast('奖励生成异常，已自动跳过本次选择');
        showRunPanel();
      }
    },
  });
}

/**
 * 战后三选一（2026-11-19）。
 *
 * 候选池 = 当前城市时代能用的全部战斗兵种（分支那条线暂停了，见 branches.ts 顶部）。
 * 抽卡不写死随机：同一个 run 的 seed + 节点序号决定三张牌，重开本关不会变成刷奖励。
 */
function offerRogueCards(after: () => void): void {
  if (!rogue) {
    after();
    return;
  }
  console.info('[rogue] 打开三选一');
  const run = rogue.run; // 后面回调里 rogue 可能被置空，这里先抓住这一份
  const eraOf = (id: string): number => UNIT_TYPES[id]?.era ?? 1;
  const pool = Object.values(UNIT_TYPES)
    .filter((d) => d.category === 'combat' && !d.legacy)
    .map((d) => d.id);
  const seed = run.seed + run.node * 7919;
  const picks = drawCards(pool, run.cards, seed, 3, { cityEra: run.cityEra, eraOf });
  const cards = picks.map((id) => {
    const owned = run.cards[id] ?? 0;
    const toNext = cardsToNext(owned);
    return {
      id,
      name: UNIT_TYPES[id]?.name ?? id,
      owned,
      note: `第 ${cardLevel(owned) + 1} 级还差 ${toNext} 张${toNext === 1 ? '（拿了就升）' : ''}`,
    };
  });
  /*
   * 30% 概率把最后一张换成战术卡（2026-11-19）。
   * 用同一个 seed 派生，重开本关不会刷出不同的组合。
   */
  const rollTactic = rngFrom(seed ^ 0x5f3759df)() < TACTIC_RATE;
  if (rollTactic) {
    const tactic = TACTICS[Math.floor(rngFrom(seed ^ 0x1a2b3c4d)() * TACTICS.length)]!;
    cards[cards.length - 1] = {
      id: `tactic:${tactic.id}`,
      name: tactic.name,
      owned: 0,
      note: tactic.blurb,
    };
  }
  const money = skipMoney(run);
  openCardChoice({
    cards,
    money,
    onPick: (id) => {
      if (!rogue) return;
      if (id.startsWith('tactic:')) {
        const tid = id.slice('tactic:'.length) as never;
        const msg = applyTacticNow(tid, rogue.run, (type) => UNIT_TYPES[type]?.maxHp ?? 10);
        toast(msg);
        rogueSave();
        after();
        return;
      }
      rogue.run.cards[id] = (rogue.run.cards[id] ?? 0) + 1;
      // 每抽一张兵种卡送一次免费建造（2026-11-19 补：原来只有卡、没有建造优惠）
      rogue.run.freeBuilds += 1;
      const lv = cardLevel(rogue.run.cards[id]!);
      if (rogue.run.cards[id]! % 3 === 0) {
        const d = UNIT_TYPES[id];
        const pct = 25 * lv;
        toast(
          `${d?.name ?? id} 升到 ${lv} 级（攻 ${d ? Math.round(d.atk * (1 + 0.25 * lv)) : '?'} · 血 ${
            d ? Math.round(d.maxHp * (1 + 0.25 * lv)) : '?'
          }，+${pct}%）· 免费建造 +1`,
        );
      } else {
        toast(`拿到 ${UNIT_TYPES[id]?.name ?? id} · 免费建造 +1`);
      }
      rogueSave();
      after();
    },
    onSkip: () => {
      if (!rogue) return;
      rogue.run.gold += money;
      rogueSave();
      toast(`已放弃选卡，改为领取 ${money} 金`);
      after();
    },
  });
}

function syncMatchGuide(): void {
  const enabled = (state.config.extractZoneId || state.config.level?.musou) &&
    !state.winner && !replay && !tutorial.tutorialOn() && !campaignBriefingOverlay.isOpen() && !spectating() && !closeTitle;
  const expedition = enabled && state.config.extractZoneId && activeRogueStage();
  const musou = enabled && !expedition && state.config.level?.musou;
  const button = document.getElementById('musou-guide-btn');
  if (!musou) button?.remove();
  else if (!button) {
    const guide = document.createElement('button');
    guide.className = 'btn btn-sm';
    guide.id = 'musou-guide-btn';
    guide.textContent = '无双引导';
    guide.onclick = () => openModeGuide('musou');
    document.body.append(guide);
  }
  syncModeCoach({
    // 上帝模式 me() 为 null（G1）→ 占位用当前行动方（和面板 / 关卡目标同一口径）
    state, me: me() ?? state.current, mode: expedition ? 'expedition' : musou ? 'musou' : null,
    evolved: musouEvolvedInMatch,
    evacReady: expedition ? evacReadiness(state, rogueCtx().playerSeat).ok : false,
    looted: expedition ? (activeRogueStage()?.run.activeRaid?.lootLog?.length ?? 0) > 0 : false,
    onOpenGuide: openModeGuide,
  });
}

/** 只在当前棋盘与出勤存档匹配时显示，委托进度按当前城内人员预估。 */
function syncRogueHud(): void {
  const total = SLICE_STAGES.length;
  let el = document.getElementById('rogue-hud') as HTMLButtonElement | null;
  let restart = document.getElementById('rogue-restart') as HTMLButtonElement | null;
  let evac = document.getElementById('rogue-evac') as HTMLButtonElement | null;
  if (!rogue || rogue.settled || !activeRogueStage()) {
    document.getElementById('rogue-strip')?.remove();
    if (document.querySelector('#mode-guide-card[data-mode=expedition]')) removeModeCoach();
    return;
  }
  let strip = document.getElementById('rogue-strip');
  if (!strip) {
    strip = document.createElement('div');
    strip.id = 'rogue-strip';
    // 顶栏的实际高度由棋盘适应逻辑统一扣除，远征信息也要参与测量。
    topbarEl.parentElement!.appendChild(strip);
  }
  if (!el) {
    el = document.createElement('button');
    el.id = 'rogue-hud';
    el.className = 'btn btn-sm rogue-hud';
    el.setAttribute('data-rogue-open', '');
    strip.appendChild(el);
  }
  if (!evac) {
    evac = document.createElement('button');
    evac.id = 'rogue-evac';
    evac.className = 'btn btn-sm rogue-evac';
    evac.setAttribute('data-rogue-evac', '');
    strip.appendChild(evac);
    const guide = document.createElement('button');
    guide.id = 'rogue-guide';
    guide.className = 'btn btn-sm';
    guide.dataset.rogueGuide = '';
    guide.textContent = '引导';
    guide.onclick = () => openModeGuide('expedition');
    strip.append(guide, hardResetButton(hardResetRogue));
  }
  const ready = evacReadiness(state, rogueCtx().playerSeat);
  // 按钮上直接写"带得走几个"，比事后结算才知道强
  const zone = zoneById(rogue.run.zoneId);
  const name = zone?.name ?? `远征搜掠 ${Math.min(rogue.run.node + 1, total)}/${total}`;
  const accepted = zone ? rogue.contracts?.filter(c => c.accepted) ?? [] : [];
  const pending = accepted.length ? evaluateContracts(accepted, settleStage(state, rogue.snap, rogueCtx()).summary) : [];
  const progress = pending.map(c => `${c.title} ${c.progress}/${c.target}`).join(' · ');
  const info = document.createElement('span');
  info.className = 'rogue-info';
  /* 战利品件数：箱子不再记 `state.picked` 账，改数我方差旅背包里的装备件数 */
  const lootCount = state.units.filter((u) => u.owner === 'A').reduce((n, u) => n + (u.items ?? []).filter((it) => it.slot === 'gear').length, 0);
  info.textContent = `${name} · 钥匙 ${state.lootKeys ?? 0} · 战利品 ${state.picked?.length ?? lootCount} 件 · 委托 ${progress || '无'}`;
  el.replaceChildren(info);
  if (zone) {
    const { biome, mutator, theme } = zoneScenario(zone, rogue.run.seed, rogue.run.expansions);
    const chip = document.createElement('span');
    chip.className = 'rogue-chip';
    chip.textContent = `${biome.name} · ${mutator.name}${theme.packId ? ` · ${theme.name}` : ''}`;
    chip.title = mutator.description;
    el.prepend(chip, ' ');
    const raid = rogue.run.activeRaid;
    const left = (raid?.nextWaveTurn ?? firstWaveTurn(zone)) - state.turn;
    const alert = document.createElement('span');
    alert.className = 'rogue-alert' + (left <= 2 ? ' is-warn' : '');
    alert.textContent = `警戒 Lv.${raid?.alertLevel ?? 0} · 追兵 ${Math.max(1, Math.ceil(left / 2))} 回合后`;
    el.append(' ', alert);
  }
  el.title = el.textContent + '\n委托按当前回城人员预估，撤离时结算。点击查看出勤与存档。';
  evac.textContent = `撤离（带走 ${ready.carried} / 丢下 ${ready.lost}）${ready.ok ? '' : ' · ' + ready.reason}`;
  evac.title = ready.ok ? '把城里的兵带回，立刻结算这一关' : ready.reason;
  evac.disabled = !ready.ok;
  evac.classList.toggle('is-off', !ready.ok);

  if (!canRestart(rogue.run)) {
    restart?.remove();
    return;
  }
  if (!restart) {
    restart = document.createElement('button');
    restart.id = 'rogue-restart';
    restart.className = 'btn btn-sm rogue-restart';
    restart.setAttribute('data-rogue-restart', '');
    restart.title = '放弃这一关的进展，用进关时的兵和金币重打（本关成果作废）';
    strip.appendChild(restart);
  }
  restart.textContent = rogue.run.restartsUsed > 0 ? `重开本关 · ${rogue.run.restartsUsed}` : '重开本关';
}

function archiveRun(ending: RunEnding): boolean {
  if (!rogue) return false;
  const saved = readRogueProgress();
  if (!saved) return false;
  if (!saved.run) return true;
  if (saved.run.seed !== rogue.run.seed || saved.run.node > rogue.run.node) {
    toast('远征搜掠进度已在另一个页面更新，请重新打开');
    return false;
  }
  const before = saved.profile;
  const after = saved.run.archived ? before : depositRun(before, rogue.run, ending);
  if (!writeRogueProgress({ profile: after, run: null })) return false;
  const gain = after.gold - before.gold;
  const keys = after.keys - before.keys;
  if (gain > 0 || keys > 0) {
    toast(`已存进仓库：${gain} 金${keys > 0 ? `、${keys} 把钥匙` : ''}`);
  }
  return true;
}
/**
 * 按「撤离」：带着城里的兵立刻结算（2026-11-30）。
 *
 * 为什么不复用撤离倒计时：用户定的口径是"按了就带着城里所有兵一起撤离"，
 * 是一次明确的决定，不是站桩等两回合。三个门槛由 `evacReadiness` 给：
 * 在城里、城里没敌人、过了最低回合。
 */
function evacRogueStage(): void {
  if (!activeRogueStage()) return;
  const ready = evacReadiness(state, rogueCtx().playerSeat);
  if (!ready.ok) {
    toast(ready.reason);
    return;
  }
  /*
   * 城外的兵会被丢下——这是这套玩法最贵的一次失误，所以必须让玩家确认。
   * 不弹确认的话，误触一次等于白丢半支队伍。
   */
  if (ready.lost > 0) {
    const ok = window.confirm(`撤离会带走城里的 ${ready.carried} 人，城外 ${ready.lost} 人会被丢下（按身价折半抚恤）。确定撤？`);
    if (!ok) return;
  }
  console.info(`[rogue] 手动撤离：带走 ${ready.carried}，丢下 ${ready.lost}`);
  finishRogueStage();
}
/**
 * 重开本关（2026-11-21）。
 *
 * 和"放弃这一局"是两件事：这个只把**这一关**退回去，run 本身继续。
 * 拿进关前的快照整份覆盖，所以本关挣的金币、掉的遗物、抽的卡、花掉的免费建造
 * 全部作废——不给"重开一次还能顺走一点"的缝。
 */
function restartRogueStage(): void {
  if (!rogue || !activeRogueStage() || !canRestart(rogue.run)) return;
  const run = rogue.run;
  /*
   * 没有快照（刷新过页面）时退回"只加计数"：那时本关已经花掉的东西（免费建造、
   * 空投）拿不回来，但绝不会多给——宁可少还原，也不能变成刷资源的入口。
   */
  rogue.run = rogue.stageStart ? restartRun(rogue.stageStart, run) : { ...run, restartsUsed: run.restartsUsed + 1 };
  rogue.settled = false;
  rogue.snap = initRunner();
  rogueSave();
  startRogueStage();
  syncRogueHud();
  toast(
    rogue.run.restartsUsed > 0
      ? `重开本关（第 ${rogue.run.restartsUsed} 次）：本关的金币、遗物、兵一律作废`
      : '重开本关',
  );
}

/*
 * 「下一关」常驻按钮的点击委托（2026-11-19 补）。
 *
 * 上一版只创建了按钮、**没绑事件**——点下去毫无反应，用户直接撞上。
 * 用 document 级委托，面板在不在、挂在谁身上都不影响。
 */
document.addEventListener('click', (ev) => {
  const el = ev.target as HTMLElement | null;
  // 「撤离」「重开本关」排在「下一关」前面：都是常驻按钮，别让后者的分支抢走点击
  if (el?.closest?.('[data-rogue-evac]')) {
    ev.preventDefault();
    evacRogueStage();
    return;
  }
  if (el?.closest?.('[data-rogue-restart]')) {
    ev.preventDefault();
    console.info('[rogue] 点击重开本关');
    restartRogueStage();
    return;
  }
  const hit = el?.closest?.('[data-rogue-open]');
  if (!hit) return;
  ev.preventDefault();
  showRunPanel();
});

/*
 * **AI 看门狗**（2026-11-19）。
 *
 * 真机上复现过：第 12 回合轮到电脑，敌人走了一两步之后**再也没人驱动**——
 * `aiBusy` 为真只是"轮到电脑"的派生值，没有任何东西会再去叫醒循环，
 * 于是整局停在那里（玩家看到的就是"敌人不进攻"，而自己还能结束回合）。
 *
 * 判据只看一件事：**轮到电脑 + 局面在 1.5 秒内毫无变化**。变了就说明循环在跑，
 * 不动才补一脚。不碰 AI 决策本身，只保证"它有机会走"。
 */
let aiWatchSig = '';
let aiWatchAt = 0;
let aiWatchKicks = 0;
let aiWatchUploadAt = 0;
let aiEmptyTurns = 0;
let aiEmptyReportAt = 0;

function aiWatchdog(): void {
  if (replay || room || closeTitle || state.winner || spectating() || aiPaused || !isAiSide(state, state.current)) {
    aiWatchKicks = 0;
    aiWatchSig = '';
    return;
  }
  /*
   * 上帝模式不走普通 AI 循环：它的「交给 AI · 一回合 / 打到全灭」由 `runGodFight`
   * 自己驱动（godRunning）。这里若放行，收容物席（@statue 等 controller=ai）或
   * 「看谁的视野」选了某方（spectating() 变 false）时，看门狗会把 `state.current`
   * 当成"轮到电脑"→ `kickAiIfNeeded` → `runAiLoop` → `invalidateAiRun` 把
   * runGodFight 的令牌抢走 → 循环半路退出、工具栏卡在「正在走」。
   */
  if (godMode()) {
    aiWatchSig = '';
    return;
  }
  const sig = [
    state.turn,
    state.current,
    state.units.length,
    state.units.reduce((n, u) => n + (u.moved ? 1 : 0) + (u.acted ? 1 : 0), 0),
    state.winner ?? '-',
  ].join('|');
  const now = Date.now();
  if (sig !== aiWatchSig) {
    aiWatchKicks = 0;
    aiWatchSig = sig;
    aiWatchAt = now;
    return;
  }
  /*
   * 2026-12-29 用户：加 ?debug=1 或 ?aitrace=1 就不会卡，点一下格子也立刻动——
   * 说明**循环本身半路没了**（不是慢）：只看「局面变没变」不够，因为卡住时局面也不变，
   * 看门狗会盲踢 `kickAiIfNeeded`，下一拍又踢，循环从头重来，局面还是那个局面。
   * 现在的第二道判据是循环的**心跳**：`aiLoopState.running` 为真且 `lastBeatAt`
   * 超过 8 秒没刷新 = 循环卡在某个 await 上（跑着的循环每走一步都会写心跳，所以
   * 正常跑再也不是「被看门狗误伤」的对象）；`running` 为假 = 循环已经退出没人叫。
   */
  if (now - aiWatchAt < 1500) return;
  const loop = aiLoopState;
  const heartbeatStale = loop.lastBeatAt > 0 && now - loop.lastBeatAt > 8000;
  if (loop.running && !heartbeatStale) {
    // 循环在跑、而且还在出步——看门狗不插手
    return;
  }
  // 局面确实停在原地：补一脚，并把这件事记下来（下次排查有据可查）
  aiWatchAt = now;
  const why = loop.running ? '循环在跑但 8s 没有一步动作（卡在某个 await）' : '循环已经退出（running=false 没人再叫它）';
  console.warn(`[ai] 看门狗：轮到电脑但局面 1.5s 没动，重新驱动（${why}）`);
  loop.kicks += 1;
  loop.lastKickAt = now;
  loop.lastKickReason = why;
  aiWatchKicks += 1;
  // 多次恢复仍无进展时，按本机诊断偏好记录一次故障。
  if (aiWatchKicks >= 3 && now - aiWatchUploadAt > 60000) {
    aiWatchUploadAt = now;
    void autoReport('ai-stalled');
  }
  kickAiIfNeeded();
}

setInterval(aiWatchdog, 500);

/*
 * 肉鸽调试钩子：只在 `?roguedebug=1` 下挂到 window（2026-11-19）。
 * 用途：撤离/下一关这条链跨 4 个模态面板，无头浏览器要能把整条链跑完。
 */
if (new URLSearchParams(location.search).has('roguedebug')) {
  (window as unknown as Record<string, unknown>).__rogueTest = {
    state: () => state,
    run: () => rogue,
    clearFoes: (): number => {
      const before = state.units.length;
      state.units = state.units.filter((u) => u.owner === 'A');
      cachedView = null;
      render();
      return before - state.units.length;
    },
    act: (action: unknown): boolean => dispatch(action as never),
    panels: (): string[] =>
      [...document.querySelectorAll('.modal-mask')].map((m) =>
        (m.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 70),
      ),
    hud: (): string => (document.getElementById('rogue-hud')?.textContent ?? '').trim(),
    snap: () => rogue?.snap ?? null,
    sel: selectedUnitId,
    /** 撤离期排查：回合/席位/胜负 + 我方的 moved/acted 标记 */
    probeTurn: (): string =>
      `turn=${state.turn} cur=${state.current} winner=${state.winner ?? '-'} | ` +
      state.units
        .filter((u) => u.owner === 'A')
        .map((u) => `${u.id}@${u.x},${u.y} m=${u.moved ? 1 : 0} a=${u.acted ? 1 : 0} hp=${u.hp}`)
        .join(' / '),
    /** AI 调度链的门：卡住时看这四个值就知道断在哪 */
    aiTrace: (): string[] => aiTrace.slice(-14),
    ai: (): string =>
      `busy=${aiBusy()} paused=${aiPaused} token=${aiToken} current=${state.current} turn=${state.turn}`,
    mine: (): Array<{ id: string; x: number; y: number }> =>
      state.units.filter((u) => u.owner === 'A').map((u) => ({ id: u.id, x: u.x, y: u.y })),
    foes: (): string =>
      state.units
        .filter((u) => u.owner !== 'A')
        .map((u) => `${u.type}@${u.x},${u.y}`)
        .sort()
        .join(' '),
  };
}

/**
 * 整备关（2026-11-19）。
 *
 * 只在"已经打过一关之后"出现：第一关之前没什么可整备的（花名册是空的）。
 * 三项各对应一条成长线——兵额（城墙）/ 兵力（回血）/ 兵种强度（卡）。
 */
function maybeRest(after: () => void): void {
  if (!rogue || rogue.run.node === 0) {
    after();
    return;
  }
  const run = rogue.run;
  const size = citySizeFor(run.wallProgress);
  /** 打开整备面板；升城之后要重开一次，把新价钱显示出来 */
  const show = (): void => openRestPanel({
    wallProgress: run.wallProgress,
    wallSteps: WALL_STEPS,
    citySize: size,
    capacity: cityCapacity(size),
    roster: run.roster,
    cardKinds: Object.keys(run.cards).length,
    cityHp: run.cityHp ?? 0,
    cityEra: run.cityEra,
    upgradeCost: run.cityEra >= 8 ? null : cityUpgradeCost(run.cityEra),
    gold: run.gold,
    /*
     * 升城**不占整备次数**（2026-11-19 用户定）：它是花钱买成长，
     * 和"停下来整备一次"是两件事。所以这里不动三选一、也不关面板。
     */
    onUpgradeCity: () => {
      const cost = cityUpgradeCost(run.cityEra);
      if (run.cityEra >= 8 || run.gold < cost) return;
      run.gold -= cost;
      run.cityEra += 1;
      rogueSave();
      toast(`城市升到第 ${run.cityEra} 代（-${cost} 金）：卡池与可造兵种跟着换代`);
      show();
    },
    onPick: (kind) => {
      if (kind === 'wall') {
        run.wallProgress += 1;
        const now = citySizeFor(run.wallProgress);
        toast(`城墙加固：${now}×${now}，兵额 ${cityCapacity(now)}`);
        rogueSave();
        after();
      } else if (kind === 'repairCity') {
        /*
         * 修城（2026-11-19 用户纠正：整备该修的是**城**，不是部队）。
         *
         * 城每关重建，所以"回血"落不到下一关——能落地的是**血量上限 +10**：
         * 城墙本身修厚了，之后每一关的城都更耐打。
         */
        run.repairNext = true;
        toast('修城完成：下一关开局城市回满血');
        rogueSave();
        after();
      } else {
        /*
         * 整备的「升一级兵种卡」= 直接补满一级（2026-11-19 用户指出：
         * 三选一只能拿一张，永远凑不够三张，这一项等于废的）。
         * 所以这里列的是**已拥有的卡**，选中就 +3 张。
         */
        const owned = Object.keys(run.cards);
        if (owned.length === 0) {
          toast('还没有任何兵种卡，先在三选一里拿一张');
          show();
          return;
        }
        openCardChoice({
          cards: owned.slice(0, 3).map((id) => {
            const lv = cardLevel(run.cards[id] ?? 0);
            const d = UNIT_TYPES[id];
            return {
              id,
              name: d?.name ?? id,
              owned: run.cards[id] ?? 0,
              note: `直接升到 ${lv + 1} 级：攻 ${d ? Math.round(d.atk * (1 + 0.25 * lv)) : '?'}→${
                d ? Math.round(d.atk * (1 + 0.25 * (lv + 1))) : '?'
              } · 血 ${d ? Math.round(d.maxHp * (1 + 0.25 * lv)) : '?'}→${
                d ? Math.round(d.maxHp * (1 + 0.25 * (lv + 1))) : '?'
              }`,
            };
          }),
          money: 0,
          onPick: (id) => {
            run.cards[id] = (run.cards[id] ?? 0) + 3;
            toast(`${UNIT_TYPES[id]?.name ?? id} 升到 ${cardLevel(run.cards[id]!)} 级`);
            rogueSave();
            after();
          },
          onSkip: () => {
            show();
          },
        });
      }
    },
  });
  show();
}

function closeRogueRun(): void {
  rogue = null;
  syncRogueHud();
  showTitle();
}

/**
 * 从审核台**直接开一局**这张关卡（2026-11-16）。
 *
 * 审核最需要的是"能不能玩"，而不是"JSON 长什么样"。这里复用"新对局"那条路：
 * 用同一份 `DEFAULT_CONFIG` 加一个 `level` 快照开局，其余设置（AI 速度、动效…）
 * 都沿用当前这局——试玩完再点"新对局"就回到正常流程。
 *
 * 不写进"我的关卡"：那是玩家自己做的东西，审核别人的关卡不该在他的列表里留垃圾。
 * 想留着改，用选关页的"复制成我的关卡"。
 */
function playtestLevel(level: LevelDef): void {
  try {
    replaceMatchState(createMatch({ ...DEFAULT_CONFIG, level }, randomSeed(), loadCustomUnits()));
    state.aiControl = undefined; // 同上：试玩不该继承上一局的托管
    dropHeatFlash();
    detachRoom();
    clearMatchCamera();
    resetZoom();
    clearSelection();
    resetRecorder();
    persistMatch();
    hasRealSave = true;
    /*
     * 首页是挂在 `body` 上的独立一层（见 showTitle 的注释），换局不会自动收掉它。
     * 不摘掉这一层，试玩就变成"棋盘在下面、首页在上面"——看起来像没开。
     */
    closeTitle?.();
    render();
    focusOpeningCamera();
    toast(`试玩：${level.name}（不想要了就点「新对局」）`);
    kickAiIfNeeded();
  } catch (err) {
    toast(err instanceof Error ? err.message : '这张关卡打不开');
  }
}

/**
 * 新手教程：开一局钉死的局面，把教练层挂上。
 *
 * 存档在教程期间**挂起**（`suspendSaves`）。这不是防作弊，是防覆盖：教程每走一步
 * 都会调 saveMatch，不挂起的话玩家正在打的那局会被一张教学棋盘顶掉，
 * 而且没有任何提示——退出教程时再把存档读回来，他原来那局还在原地。
 */
/**
 * 首页「新手教程」（2026-12-05 步 5）。
 *
 * ── 以前 ────────────────────────────────────────────────────────
 *
 * 弹一个窗口列出 1/2/3/4，点哪个打哪个——**没有先后、不记进度**。
 * 第 4 关随时能点，打完也不会解锁什么。
 *
 * ── 现在 ────────────────────────────────────────────────────────
 *
 * 直接去「关卡」页的新手章。那里有路线图、有解锁顺序、打完记进度。
 * 一条路，不再有两个入口说两套话。
 *
 * ── 为什么还留着 `startTutorial` 和选关弹窗 ──────────────────────
 *
 * 老路径（`startTutorial` → 自己造局 → 挂引导）暂时还留着：
 * 引导层最后一步的「下一关 · xxx」按钮走的是它。等确认那条路不再需要，
 * 再一起删（见 `docs/TODO-CHAPTER-MAP.md`）。
 *
 * 但**首页不再通向它**——玩家看到的只有一条路。
 */
function showTutorialPicker(): void {
  newGameFlow('levels', 'tutorial');
}

const TUTORIAL_MATCHES = {
  1: createBasicsTutorialMatch,
  2: createCrossingTutorialMatch,
  3: createBuildTutorialMatch,
  4: createSupplyTutorialMatch,
};

function startTutorial(lesson: TutorialLesson): void {
  suspendSaves(true);
  closeTitle?.();
  replaceMatchState(TUTORIAL_MATCHES[lesson]());
  detachRoom();
  resetZoom();
  clearSelection();
  undoStack = [];
  undoLogMarks = [];
  dropHeatFlash();
  clearActionFeedback();
  aiPaused = true;
  tutorial.tutorialStart({
    apply: (a) => {
      // 记一笔"玩家做了什么"（checkpoint 要用它判断有没有真的练到那个动作）
      const r = applyAction(state, a);
      if (!r.ok) return;
      tutorial.tutorialNote(a, state);
      recordMovePath(a, r.movePath);
      collectHpDrops(state, r.state, pendingDrops);
      state = r.state;
      render();
    },
    exit: exitTutorial,
    startLesson: startTutorial,
    refresh: render,
  }, document.body, lesson);
  tutorial.tutorialSnapshot(state);
  render();
}

/**
 * 退出教程：把玩家原来那局还回去。
 *
 * 从**存档**读，不从内存读——内存里现在是那张教学棋盘。读不到（第一次玩就点教程）
 * 就现造一局默认的，和打开页面时的行为一致。
 */
function exitTutorial(selectLesson = false): void {
  markTutorialSeen();
  tutorial.tutorialExit();
  suspendSaves(false);
  replaceMatchState(loadMatch() ?? createMatch(DEFAULT_CONFIG, randomSeed(), loadCustomUnits()));
  clearSelection();
  undoStack = [];
  undoLogMarks = [];
  render();
  showTitle();
  if (selectLesson) { closeTitle?.(); showTutorialPicker(); }
  kickAiIfNeeded();
}

/** 新开一局 / 导入存档之后，如果当前方是 AI 就让它自己跑起来 */
/** AI 调度追踪：只留最近 40 条，排查"轮到电脑却不动"用 */
const aiTrace: string[] = [];
function aiLog(msg: string): void {
  aiTrace.push(msg);
  if (aiTrace.length > 40) aiTrace.shift();
}

function kickAiIfNeeded(): void {
  aiLog(
    `kick watching=${watching()} aiSide=${isAiSide(state, state.current)} winner=${state.winner ?? '-'} token=${aiToken} paused=${aiPaused}`,
  );
  aiPaused = false;
  // 观战位只跟着快照看，本地不驱 AI（见 runAiLoop 顶部那段）
  if (watching()) return;
  if (room) {
    if (onlineComputerReady()) void runAiLoop();
    return;
  }
  if (isAiSide(state, state.current) && !state.winner) void runAiLoop();
}

function exportWholeSaveFlow(): void {
  openProgressTransfer('export');
}

function importWholeSaveFlow(restore = false): void {
  openProgressTransfer(restore ? 'restore' : 'import', {
    inRaid: () => !!activeRogueStage(),
    onSaved: refreshTitlePreview,
  });
}

/**
 * 导入对局：把对方发来的一串文本变成当前这局。
 *
 * 首页「更多」里的「导入对局」已去掉——导入统一走存档槽弹窗里
 * 每一槽的「导入…」（粘贴文本或选文件），这个函数留作存档槽导入的实现。
 * 换局要重置哪些东西的清单仍只此一份。
 */
function importMatchFlow(): void {
  const text = window.prompt('粘贴对方发来的对局内容：');
  if (!text) return;
  const imported = importMatch(text);
  if (!imported) {
    toast('这段内容不是有效的对局存档，或来自旧版本');
    return;
  }

  // 存档里只有扩展 id，本机没注册的规则会静默失效——必须先告诉用户，
  // 否则两边算出来的结果会不一样，谁都不知道为什么。
  // 2026-12-20 R2 / C 步：子条目 id（如 bloodbath）也是认得的规则
  const missing = imported.config.expansionIds.filter((id) => !isKnownRuleId(id));
  if (missing.length > 0) {
    toast(`注意：这局用了本机没有的规则（${missing.join('、')}），它们不会生效`);
  }

  replaceMatchState(imported);
  detachRoom(); // 换了一局，房间就对不上了
  clearMatchCamera();
  resetZoom(); // 换局可能换尺寸，缩放档位不能跟着上一局走
  clearSelection();
  // 导入的这局要不要记摘要，看它自己的配置；记录器必须跟着换，
  // 否则会把上一局的摘要记到这一局头上
  resetRecorder();
  persistMatch();
  hasRealSave = true;
  render();
  kickAiIfNeeded();
}

/**
 * 打开规则手册。
 *
 * 只有核心那一本时直接开，别为形式多问一次；开了扩展才可能出现"看哪本"。
 * 首页和顶栏的「规则书」共用这一条。
 */
function openManualFlow(extra?: { initialTab?: 'units' | 'abilities' | 'terrain' | 'books'; initialQuery?: string }): void {
  /* 开发者模式只认地址栏参数（?manualdev=1 / ?debug），设置里不再有开关（见 ui/manual-dev.ts） */
  const dev = manualToolsAvailable(window);
  openEncyclopedia({
    enabledExpansions: state.config.expansionIds,
    activeUnits: state.unitTypes,
    dev,
    host: document.body,
    /* 百科也要涂黑（按通关记录，和规则书同一把尺子） */
    clearedLevels: clearedLevelIds(CHAPTERS, clearedSet(readProgress(localStorage))),
    ...extra,
  });
}

// ---------- 指挥官模式 ----------

/** 面板上一次重建时对应的局面签名，用来避免无谓重建（重建会把下拉框抽走） */
let commanderSig = '';
/** 当前批次的令牌。中断 AI 后，该批仍负责收尾，直到棋局被替换。 */
let commanderRun: number | null = null;
/** 批量执行到第几个回合（1..5），0 表示没在跑 */
let commanderRound = 0;

function resetCommanderRun(): void {
  commanderRun = null;
  commanderRound = 0;
  commanderSig = '';
}

/** 批量执行时每步的停顿。比"慢档"快得多：一次要跑 5 个回合，180ms 会拖成一分钟 */
const BATCH_DELAY = 40;

/**
 * 指挥官模式的"我"。
 *
 * 指挥官模式与上帝模式互斥（开局面板里二选一），所以指挥官那条路上
 * `me()` 不会为 null——但 G1（2026-12-14）之后 `me()` 的返回类型是
 * `PlayerId | null`，这里给一个带说明的收窄，而不是到处写 `me()!`。
 *
 * 如果指挥官函数里真拿到 null（理论上不可能），这说明两模式互斥被破坏了——
 * 那时候 `?? state.current` 会算出一个错的结果，但不会炸；测试里会显性暴露。
 */
function commanderSeat(): PlayerId {
  return me() ?? state.current;
}

/** 现在是不是"轮到玩家当指挥官" */
function commanderActive(): boolean {
  // 复盘里没有"参谋部"：那条横条会带着「执行 5 回合」的按钮一起出现，
  // 而它推的是 `state`——也就是别人那局回放的某一帧。点下去等于拿回放当棋下。
  if (replay) return false;
  return !!state.config.commanderMode && !state.winner && !spectating() && state.current === me();
}

/**
 * 双人热座指挥官：两个人共用一台机器、对面不是 AI、也不是联机。
 *
 * 这一档和"人机 / 联机"的区别是**排队这件事本身要不要等对面**：
 *   · 人机：对面是 AI，我排完直接执行，不用等；
 *   · 联机：两边各在自己机器上排，房间进度号就是同步点；
 *   · 热座：两台"人"轮流用同一块屏幕，所以必须先各自排完、再一起开推，
 *     否则第一个人一按执行，第二个人就只剩看的分。
 */
function commanderHotseat(): boolean {
  return (
    state.config.commanderMode === true &&
    room === null &&
    state.config.aiOpponent !== true &&
    !watching()
  );
}

/** 自己的产兵点：城市 + 军营。`era` 是它现在能产到第几代 */
function ownSites(): Array<{ id: string; label: string; era: number; city: boolean }> {
  const out: Array<{ id: string; label: string; era: number; city: boolean }> = [];
  for (const c of citiesOf(state, commanderSeat())) {
    out.push({ id: c.id, label: `${cityName(c)} · ${c.era} 代`, era: c.era, city: true });
  }
  for (const u of unitsOf(state, commanderSeat())) {
    const d = utype(state, u.type);
    if (!isProducer(d)) continue;
    const x = String.fromCharCode(65 + u.x);
    out.push({
      id: u.id,
      label: `${d.name}（${x}${u.y + 1}）· 营`,
      era: d.era,
      city: false,
    });
  }
  return out;
}

/** 这一格为什么造不出来（能造返回空串）。界面据此把估价标红并写一句原因 */
function slotProblem(unitId: string, site: string): string {
  if (!unitId) return '';
  // 「空过」是玩家亲口排的一个决定，不是"排不出来"：它没有任何前置条件
  if (unitId === ORDER_IDLE) return '';
  /*
   * 哨兵要先于兵种表判断。
   *
   * 原来的顺序是"先查 state.unitTypes[unitId]、查不到就报没有这个兵种"，
   * 而「升级时代」这一格存的是 `@upgrade` 这个哨兵——它当然不在兵种表里，
   * 于是每次点升级都弹「没有这个兵种」，明明这一格本来是合法的。
   */
  if (unitId === ORDER_UPGRADE) {
    if (!site) return '';
    const city = state.cities.find((c) => c.id === site);
    if (!city) return '营不升级';
    return upgradeCostOf(state, city) === null ? '升不上去了' : '';
  }
  const def = state.unitTypes[unitId];
  if (!def) return '没有这个兵种';
  if (heroBlocked(state, commanderSeat(), def)) return '已在场';
  // 没指定产兵点时按"最高级那座城"算：AI 会自己挑能造的那一座
  const eras = citiesOf(state, commanderSeat()).map((c) => c.era);
  const era = site
    ? (ownSites().find((s) => s.id === site)?.era ?? (eras.length > 0 ? Math.max(...eras) : 1))
    : eras.length > 0
      ? Math.max(...eras)
      : 1;
  if (def.era > era) return '产不了（时代不够）';
  return '';
}

/**
 * 生产序列里一格要花多少钱。
 *
 * 「升级时代」按"自己几座城里最便宜的那次升级"算——AI 执行时会挑它认为最该升的那座，
 * 个数对不上是常态，所以界面上的金币数字一律标成"≈"，不假装精确。
 *
 * 兵种走 `recruitPriceOf`：英雄**第一次**要连解锁费一起算。
 * 以前这里只算兵价，于是面板上写着「矮人王 · 360 金」、估价也照 360 算，
 * 玩家排了它，执行时规则层还要再收 150 金解锁——钱不够，那一格静默空转。
 *
 * `paid` 是"这条序列里前面已经付过解锁费的英雄"：同一份计划里排两次
 * 同一个英雄（比如第一格造、第四格补），第二格不该再算一次解锁费。
 */
function slotCost(unitId: string, paid?: Set<string>): number {
  if (!unitId || unitId === ORDER_IDLE) return 0;
  if (unitId === ORDER_UPGRADE) {
    const costs = citiesOf(state, commanderSeat())
      .map((c) => upgradeCostOf(state, c))
      .filter((c): c is number => c !== null);
    return costs.length > 0 ? Math.min(...costs) : 0;
  }
  const def = state.unitTypes[unitId];
  if (!def) return 0;
  const quote = recruitPriceOf(state, commanderSeat(), def);
  if (!hasFlag(def, 'hero') || !paid) return quote.gold;
  if (paid.has(def.id)) return Math.max(0, quote.gold - quote.unlockFee);
  paid.add(def.id);
  return quote.gold;
}

/**
 * 每一格执行时手上有多少钱、这一格要花多少（都是估算）。
 *
 * 回合顺序是"我方 → 对方 → 我方…"，而收入是在结束回合时结算给**下一位**的，
 * 所以每轮到我方时正好多进一笔收入。于是：
 *   第 i 格可用 = 现有金币 + i × 每回合收入 − 前面各格的花费
 *
 * 两串一起返回，是因为调用方两个数都要用（一个显示、一个判"钱紧不紧"），
 * 分开算等于把这条走位逻辑（含"英雄解锁费只在第一格收"）抄两遍。
 */
function estimateGold(): { avail: number[]; cost: number[] } {
  const income = incomeOf(state, commanderSeat());
  const queue = ordersOf(state, commanderSeat());
  const paid = new Set<string>();
  const avail: number[] = [];
  const cost: number[] = [];
  let spent = 0;
  for (let i = 0; i < CONFIG.commanderSlots; i++) {
    avail.push(state.players[commanderSeat()].gold + i * income - spent);
    const c = slotCost(queue[i] ?? '', paid);
    cost.push(c);
    spent += c;
  }
  return { avail, cost };
}

/** 只刷新金币提示，不重建队列条——否则玩家刚点出来的那一格会被抽走 */
function refreshEstimates(): void {
  const est = estimateGold();
  const queue = ordersOf(state, commanderSeat());
  const sites = orderSitesOf(state, commanderSeat());
  commanderEl.querySelectorAll<HTMLElement>('[data-est]').forEach((el) => {
    const i = Number(el.dataset.est);
    const avail = est.avail[i] ?? 0;
    const cost = est.cost[i] ?? 0;
    // 造不出来的原因比余额更要紧：钱够、但那座城时代不够，同样是一格空转
    const why = slotProblem(queue[i] ?? '', sites[i] ?? '');
    el.textContent = why
      ? `≈ ${Math.max(0, Math.round(avail))} 金 · ${why}`
      : `≈ ${Math.max(0, Math.round(avail))} 金`;
    el.classList.toggle('tight', cost > avail || why !== '');
  });
  const tail = commanderEl.querySelector<HTMLElement>('[data-est-total]');
  if (tail) {
    const last = est.avail.length - 1;
    const left = (est.avail[last] ?? 0) - (est.cost[last] ?? 0);
    tail.textContent = `跑完这批预计剩 ≈ ${Math.max(0, Math.round(left))} 金`;
  }
}

/**
 * 画指挥官面板（顶端那条生产队列）。
 *
 * 这里是**只读的展示层**：排队动作全部走"点自己的城 → 右侧面板点兵种"，
 * 和常规模式一模一样，只是按钮从「生产」变成「＋队列」（见 panel.ts 的
 * recruitButton）。从前这里挂着 5×2 个下拉框（造什么 / 哪个产兵点），
 * 等于把产兵这件事在两种模式下做成两套操作——同一座城，常规模式点右边，
 * 指挥官模式写下拉框，玩家得先想"我现在是哪种模式"。
 *
 * 重建只在"队列内容 / 产兵点 / 在线与否 / 当前行动方"变化时发生：AI 每走一步
 * 都会 render()，无脑重建会把这排按钮在玩家点到一半时抽走。
 */
/**
 * 指挥官栏里的"策略 / 进攻方向"这一行。
 *
 * 为什么不和排产序列放一起：序列回答"造什么"，这里回答"怎么打"。两者改的频率也
 * 不一样——序列每回合都在动，策略开局定一次、想起来才改。混在一行里，玩家会
 * 以为策略也是"排一格"。
 *
 * 两处都从 `orderDirectiveOf` 读，所以刷新、读档、联机同步之后显示不会和实际行为脱节。
 */
function strategyRow(): string {
  const dir = orderDirectiveOf(state, commanderSeat());
  const strat = dir.strategy;
  const chip = (key: string, label: string, title: string) =>
    `<button class="chip ${strat === key ? 'active' : ''}" data-cmd="strategy" data-strategy="${key}" title="${title}">${label}</button>`;

  // 方向：自动 / 打某一家（多人局才有意义）/ 八向。两家局也留"打某一家"，
  // 让两种模式的界面完全一致——它在那里的含义就是"盯着对面推"。
  const t = dir.target;
  const value = !t ? 'auto' : 'seat' in t ? `seat:${t.seat}` : `dir:${t.dx},${t.dy}`;
  const seatOpts = seatsOf(state)
    .filter((x) => x !== commanderSeat())
    .map((x) => `<option value="seat:${x}" ${value === `seat:${x}` ? 'selected' : ''}>只打 ${x} 方</option>`)
    .join('');
  const dirs: Array<[number, number, string]> = [
    [0, -1, '北'], [1, -1, '东北'], [1, 0, '东'], [1, 1, '东南'],
    [0, 1, '南'], [-1, 1, '西南'], [-1, 0, '西'], [-1, -1, '西北'],
  ];
  const dirOpts = dirs
    .map(([dx, dy, label]) => `<option value="dir:${dx},${dy}" ${value === `dir:${dx},${dy}` ? 'selected' : ''}>朝${label}推</option>`)
    .join('');

  return `
    <span class="cmd-plan-label">策略</span>
    <span class="cmd-plan-chips">
      ${chip('auto', '自动', '交给 AI 自己判断打还是发展')}
      ${chip('rush', '猛攻', '全力进攻：不管经营，兵一出来就往前压')}
      ${chip('boom', '经营', '先发展：攒钱、升城、补经济，只在必要时接战')}
      ${chip('hold', '屯兵不动', '不出击：只在自己城下迎击，兵攒着，生产照常')}
    </span>
    <label class="cmd-plan-dir">方向
      <select data-cmd="dir" aria-label="进攻方向">
        <option value="auto" ${value === 'auto' ? 'selected' : ''}>自动</option>
        ${seatOpts}
        ${dirOpts}
      </select>
    </label>`;
}

function renderCommander(): void {
  if (!commanderActive()) {
    commanderEl.hidden = true;
    commanderSig = '';
    return;
  }
  commanderEl.hidden = false;

  if (commanderRun !== null) {
    const sig = `run|${commanderRound}`;
    if (sig === commanderSig) return;
    commanderSig = sig;
    const rounds = room ? 1 : CONFIG.commanderSlots;
    commanderEl.innerHTML = `
      <div class="cmd-head">
        <b>参谋部</b>
        <span class="cmd-hint">正在执行：第 ${commanderRound} / ${rounds} 回合</span>
      </div>
      <div class="cmd-progress"><i style="width:${(commanderRound / rounds) * 100}%"></i></div>
      <button class="btn" data-cmd="stop">中断</button>
    `;
    return;
  }

  /*
   * 队列条：只显示"排了什么"，不再提供下拉框。
   *
   * 排队只有一条路——点自己的城（或军营），在右侧面板点兵种。这样指挥官模式和
   * 常规模式的手感是同一套：**城市是入口，兵种在右边点**。
   * 这里只负责把结果摆出来：排了哪几格、每格预计花多少、哪一格会空转。
   */
  const queue = ordersOf(state, commanderSeat());
  const sites = orderSitesOf(state, commanderSeat());
  const slots = CONFIG.commanderSlots;
  const online = room !== null;
  // 提交状态进签名：热座里"对面交了没有"会改变文案和按钮，不重画就一直显示旧状态。
  // 策略与方向也要进：改了策略却不重画，玩家点了"屯兵不动"界面还停在"自动"。
  const curDir = orderDirectiveOf(state, commanderSeat());
  const dirKey = !curDir.target
    ? 'auto'
    : 'seat' in curDir.target
      ? `s${curDir.target.seat}`
      : `d${curDir.target.dx},${curDir.target.dy}`;
  const readyKey = seatsOf(state)
    .map((x) => (state.orderReady?.[x] === true ? x : '-'))
    .join('');
  const sig = `${state.turn}|${queue.join(',')}|${sites.join(',')}|${online}|${state.current}|${curDir.strategy}|${dirKey}|${readyKey}`;
  if (sig === commanderSig) {
    refreshEstimates();
    return;
  }
  commanderSig = sig;

  /** 产兵点的短名：城市叫名字，军营叫兵种名，空串＝交给 AI 挑 */
  const siteLabel = (id: string): string => {
    if (!id) return '自动选址';
    const city = state.cities.find((c) => c.id === id);
    if (city) return cityName(city);
    const unit = state.units.find((u) => u.id === id);
    if (unit) return state.unitTypes[unit.type]?.name ?? unit.type;
    return id;
  };

  const chips: string[] = [];
  for (let i = 0; i < slots; i++) {
    const type = queue[i] ?? '';
    if (!type) {
      // 没排到这一格：虚线框，点「空过」可以就地把它变成"这一回合什么都不要"
      chips.push(`<span class="cmd-chip is-empty"><b>${i + 1}</b><span>空</span></span>`);
      continue;
    }
    if (type === ORDER_IDLE) {
      // 排了"空过"：和虚线空格必须长得不一样，否则玩家分不清
      // "我还剩 3 格没排"和"我明确要求这 3 回合不造兵"
      chips.push(`<span class="cmd-chip is-idle">
        <b>${i + 1}</b>
        <span class="cmd-chip-name">空过</span>
        <i>· 这回合不造兵也不升级</i>
        <span class="cmd-chip-est" data-est="${i}"></span>
        <button class="cmd-x" data-cmd="drop" data-idx="${i}" title="把这一格从队列里去掉">×</button>
      </span>`);
      continue;
    }
    const name = type === ORDER_UPGRADE ? '升级时代' : (state.unitTypes[type]?.name ?? type);
    chips.push(`<span class="cmd-chip">
      <b>${i + 1}</b>
      <span class="cmd-chip-name">${name}</span>
      <i>· ${siteLabel(sites[i] ?? '')}</i>
      <span class="cmd-chip-est" data-est="${i}"></span>
      <button class="cmd-x" data-cmd="drop" data-idx="${i}" title="把这一格从队列里去掉">×</button>
    </span>`);
  }

  // 热座：这一格按钮是"交计划"，而且要显示"对面交了没有"
  const hotseat = commanderHotseat();
  const mineReady = state.orderReady?.[commanderSeat()] === true;
  // 三家四家局里"对面"不止一个：只报"还差几家"，不再写死 A/B
  const others = seatsOf(state).filter((x) => x !== commanderSeat());
  const waiting = others.filter((x) => state.orderReady?.[x] !== true);
  const foeLabel =
    others.length <= 1
      ? waiting.length === 0
        ? '对方已提交'
        : '等对方排'
      : waiting.length === 0
        ? '都交齐了'
        : `还差 ${waiting.length} 家`;

  commanderEl.innerHTML = `
    <div class="cmd-head">
      <b>参谋部</b>
      <span class="cmd-hint">${
        online
          ? '点自己的城市 → 在右侧点兵种，就排进这条队列；执行一次打完你自己这一回合并提交。'
          : hotseat
            ? `点自己的城市 → 在右侧点兵种，把自己这 ${slots} 回合排完，然后点「提交作战计划」；两边都交齐才按回合轮流推进。`
            : `点自己的城市 → 在右侧点兵种，就排进这条队列；排好之后点执行，AI 一次打完这 ${slots} 回合。`
      }</span>
      <span class="cmd-count">${
        hotseat
          ? `已排 ${queue.length} / ${slots}　${mineReady ? '你已提交' : '你未提交'} · ${foeLabel}`
          : `已排 ${queue.length} / ${slots}`
      }</span>
    </div>
    <div class="cmd-plan">${strategyRow()}</div>
    <div class="cmd-queue">${chips.join('')}</div>
    <div class="cmd-foot">
      <span class="cmd-total" data-est-total></span>
      <button class="btn btn-sm" data-cmd="idle" ${queue.length >= slots ? 'disabled' : ''}
        title="在序列末尾排一格「这一回合什么都不造」：攒钱、等时代、等对面先动手">空过一回合</button>
      <button class="btn btn-sm" data-cmd="clear" ${queue.length > 0 ? '' : 'disabled'}>清空</button>
      <button class="btn btn-primary" data-cmd="run" ${
        hotseat && mineReady ? 'disabled' : ''
      }>${
        online
          ? '执行本回合并提交'
          : hotseat
            ? mineReady
              ? '已提交，等对方'
              : '提交作战计划'
            : `执行 ${slots} 回合`
      }</button>
    </div>
  `;
  refreshEstimates();
}


/**
 * 队列条上的三颗操作：执行、中断、删一格、清空。
 *
 * 删格是"按位置删"，不是"按兵种删"：同一条队列里可以有两次同一个兵（两个回合各造一个），
 * 按兵种删会把两格一起删掉，而玩家只点了其中一格。
 */
commanderEl.addEventListener('click', (e) => {
  const el = e.target as HTMLElement;
  const cmd = el.closest<HTMLElement>('[data-cmd]')?.dataset.cmd;
  if (!cmd) return;

  // 热座：这一颗按钮是"交计划"，不是"开打"（两边都交完才开推）
  if (cmd === 'run') commanderHotseat() ? commitPlan() : void runCommanderBatch();
  if (cmd === 'idle') enqueueOrder(ORDER_IDLE, '');
  if (cmd === 'stop') {
    // 令牌一换，所有正在跑的 AI 循环下一步就自己退出
    invalidateAiRun();
  }
  if (cmd === 'drop') {
    const idx = Number(el.closest<HTMLElement>('[data-idx]')?.dataset.idx ?? '-1');
    const queue = [...ordersOf(state, commanderSeat())];
    const sites = [...orderSitesOf(state, commanderSeat())];
    if (idx < 0 || idx >= queue.length) return;
    queue.splice(idx, 1);
    sites.splice(idx, 1);
    dispatch({ type: 'SET_ORDERS', queue, sites });
    return;
  }
  if (cmd === 'clear') {
    dispatch({ type: 'SET_ORDERS', queue: [], sites: [] });
  }
  if (cmd === 'strategy') {
    const key = el.closest<HTMLElement>('[data-strategy]')?.dataset.strategy;
    if (!key) return;
    const cur = orderDirectiveOf(state, commanderSeat());
    // 只改策略、保留已选的进攻方向：这两件事是分开定的，改一个不该把另一个清掉
    dispatch({
      type: 'SET_DIRECTIVE',
      directive: { strategy: key as OrderDirective['strategy'], ...(cur.target ? { target: cur.target } : {}) },
    });
  }
});

/*
 * 进攻方向用下拉框，所以走 change 而不是 click。
 *
 * 下拉是原生控件：点它不会触发按钮那套 `[data-cmd]` 逻辑，混在一起会互相吞事件。
 */
commanderEl.addEventListener('change', (e) => {
  const sel = (e.target as HTMLElement).closest<HTMLSelectElement>('select[data-cmd="dir"]');
  if (!sel) return;
  const cur = orderDirectiveOf(state, commanderSeat());
  const v = sel.value;
  let target: OrderDirective['target'];
  if (v.startsWith('seat:')) target = { seat: v.slice(5) as PlayerId };
  else if (v.startsWith('dir:')) {
    const [dx, dy] = v.slice(4).split(',').map(Number);
    target = { dx: dx ?? 0, dy: dy ?? 0 };
  }
  dispatch({
    type: 'SET_DIRECTIVE',
    directive: { strategy: cur.strategy, ...(target ? { target } : {}) },
  });
});

/**
 * 把「这座城 · 这个兵」排进本回合的生产队列。
 *
 * 队列就是一串"每回合造什么"，`orders` 与 `orderSites` 逐格对齐
 * （见 types.ts 的 orders 注释）。这里只做追加，删除在顶端队列条上。
 * 动作走 `dispatch` 而不是直接改 state：SET_ORDERS 是规则层的动作，
 * 联机时它会连同其它动作一起被推给对面。
 */
function enqueueOrder(type: string, site: string): void {
  if (!state.config.commanderMode) return;
  const queue = [...ordersOf(state, commanderSeat())];
  const sites = [...orderSitesOf(state, commanderSeat())];
  if (queue.length >= CONFIG.commanderSlots) {
    toast(`队列满了（${CONFIG.commanderSlots} 格）：先在顶部删掉一格`);
    return;
  }
  queue.push(type);
  sites.push(site);
  if (!dispatch({ type: 'SET_ORDERS', queue, sites })) return;
  if (type === ORDER_IDLE) {
    toast(`已排入第 ${queue.length} 格：这一回合什么都不造，钱留着`);
    return;
  }
  const name = type === ORDER_UPGRADE ? '升级时代' : (state.unitTypes[type]?.name ?? type);
  toast(`已排入队列：${name}`);
}

/** 这一方本回合的命令：三种走法见 runCommanderBatch 的注释 */
function commanderBudget(player: PlayerId): Partial<AiBudget> {
  const head = ordersOf(state, player)[0] ?? '';
  // 队首那一格指定的产兵点：空串＝不指定（AI 自己挑最合适的那座）
  const site = orderSitesOf(state, player)[0] || null;
  if (head === ORDER_UPGRADE) return { maxRecruit: 0, maxUpgrade: 1, order: null, orderSite: site };
  // 空过：这一回合一个兵都不造、也不要升级，钱留着
  if (head === ORDER_IDLE) return { maxRecruit: 0, maxUpgrade: 0, order: null, orderSite: null };
  return { maxRecruit: head ? 1 : 0, maxUpgrade: 0, order: head || null, orderSite: head ? site : null };
}

/**
 * 双人热座：提交这一方的作战计划（底栏按钮和参谋部那颗按钮共用）。
 *
 * 提交**不推进回合**：只把"这一方交了"记下来，然后换人排。
 * 两边齐了才真正开推——这正是"各自排五回合、齐了再轮流推"的意思。
 */
function commitPlan(): void {
  if (!commanderHotseat() || commanderRun !== null) return;
  const r = applyAction(state, { type: 'PLAN_COMMIT' });
  if (!r.ok) {
    toast(r.reason);
    return;
  }
  state = r.state;
  clearSelection();
  persistMatch();
  render();
  if (planBothReady(state)) void runCommanderResolve();
}

/**
 * 双人热座：两份计划都交齐了，按回合轮流推进。
 *
 * 一次循环 = 一个半回合（`runAiTurn` 结尾自己会 END_TURN，顺带把这一方的
 * 序列前移一格）。所以"五回合轮着来"就是 5 × 2 次调用，不用自己数谁先谁后：
 * `PLAN_COMMIT` 已经把 `current` 拨回这一批的开局方，END_TURN 负责交替。
 *
 * 每一方读的都是**自己那份**队列（`commanderBudget(state.current)`），
 * 于是 A 排的两个火枪、B 排的三艘船会各自按自己的顺序落到各自那五个回合里。
 */
async function runCommanderResolve(): Promise<void> {
  if (commanderRun !== null) return;
  const token = invalidateAiRun();
  clearSelection();
  aiPaused = false;
  commanderRun = token;
  commanderRound = 0;
  commanderSig = '';
  render();

  let ownsFinish = false;
  try {
    for (let r = 0; r < CONFIG.commanderSlots; r++) {
      // 一"轮"= 每一席各走一次。两家局就是两半回合，三家四家局跟着席位走。
      for (let half = 0; half < seatsOf(state).length; half++) {
        if (token !== aiToken || state.winner || room) break;
        commanderRound = r + 1;
        commanderSig = '';
        renderCommander();
        await runAiTurn(token, commanderBudget(state.current), BATCH_DELAY);
      }
      if (token !== aiToken || state.winner) break;
    }
  } finally {
    ownsFinish = commanderRun === token;
    if (ownsFinish) {
      // 保留提交标记直到这批跑完，执行中不能再提交计划。
      if (token === aiToken) {
        const end = applyAction(state, { type: 'PLAN_END' });
        if (end.ok) state = end.state;
      }
      resetCommanderRun();
    }
  }

  if (!ownsFinish) return;
  persistMatch();
  render();
}

/**
 * 把计划一次性执行掉。
 *
 * 这是指挥官模式的本意：**减负**。玩家一次排 5 格、点一次，然后看结果，
 * 而不是每回合都要回来点一下——那就只是把"走子"换成了"点按钮"，负担没减。
 *
 * 单机时每一轮：我方按序列队首执行 → 对方（AI）自己排 → 轮回我方，序列各前移一格。
 * 中途分出胜负或玩家点"中断"就停。
 *
 * 联机局必须换一套走法：对面坐的是人，替他跑回合等于替他下棋，而且云端
 * 根本不知道我们本地走了什么。早先这里一视同仁地跑满 5 回合，症状就是
 * "预演一遍然后回退"（15 秒后轮询把云端旧局面套回来）加上"两边一起等对方"
 * （谁都没提交）。所以联机只推进自己这一回合，走完立刻提交，然后等对面。
 */
async function runCommanderBatch(): Promise<void> {
  // 热座不走这条：那边必须先两边都交计划再开推，见 commitPlan / runCommanderResolve
  if (commanderHotseat()) return commitPlan();
  if (!commanderActive() || commanderRun !== null) return;

  if (room) {
    await writeOnline((seat, revision) => autoRoomTurn(seat, revision, true));
    return;
  }
  const rounds = CONFIG.commanderSlots;
  const token = invalidateAiRun();
  clearSelection();
  aiPaused = false;
  // 队列就是状态本身（点城市面板的那一刻就写进去了），执行时不必再"收一遍下拉"。
  // 以前那一步是必需的：下拉是界面的临时值，不收就会把玩家刚改的那一格漏掉。

  commanderRun = token;
  commanderRound = 0;
  commanderSig = '';
  renderCommander();

  let ownsFinish = false;
  try {
    for (let r = 0; r < rounds; r++) {
      if (token !== aiToken || state.winner) break;
      if (state.current !== me()) break;

      commanderRound = r + 1;
      commanderSig = '';
      renderCommander();

      await runAiTurn(token, commanderBudget(state.current), BATCH_DELAY);
      if (token !== aiToken || state.winner) break;

      // 联机：到此为止。对面那一回合该由他自己在另一台机器上走。

      // 单机：对手也是 AI，自己决定这一回合造什么
      while (token === aiToken && !state.winner && state.current !== me()) {
        await runAiTurn(token, undefined, BATCH_DELAY);
      }
    }

  } finally {
    ownsFinish = commanderRun === token;
    if (ownsFinish) resetCommanderRun();
  }

  if (!ownsFinish) return;
  if (state.winner) {
    render();
    return;
  }

  // 单机：把这批计划重新装回序列，玩家满意的话下一次直接点执行，不用重排。
  // 这也正是"减负"——排一次能用很多批，想改再改。
  const rearm = applyAction(state, {
    type: 'SET_ORDERS',
    queue: [...ordersOf(state, commanderSeat())],
    sites: [...orderSitesOf(state, commanderSeat())],
  });
  if (rearm.ok) state = rearm.state;

  persistMatch();
  render();
  // 被"中断"打断时 token 已经换人，这时别报"打完了"
  if (token === aiToken) toast(`这 ${CONFIG.commanderSlots} 个回合打完了`);
}

// ---------- 上帝模式（沙盒） ----------

/**
 * 上帝模式：不要钱、不看回合，直接往盘上摆兵摆城，然后让 AI 打给你看。
 *
 * 它和指挥官模式解决的不是同一件事：
 *   · 指挥官模式是**降低操作负担**，棋盘仍然是一盘正常对局；
 *   · 上帝模式是**想试一件事**——十个长弓手守不守得住一座桥、一辆坦克
 *     能不能捅穿一队枪兵、这个兵种到底值不值那个价。
 *     这类问题拿正常对局去验证，要先攒十分钟钱，打完还得重开一局。
 *
 * 所以这里的按钮只有"打完这一回合"和"打到全灭"，没有一个是在下棋。
 */

/** 摆哪一方 */
let godSide: PlayerId = 'A';
/** 手上拿的是什么 */
let godBrush: GodBrush = { kind: 'none' };

/* ── 框选（2026-11-10） ────────────────────────────────────────────────
 *
 * 一次拖动有三种可能的含义，靠**手上有没有笔刷**分开，不靠修饰键：
 *   · 空手（`brush.kind === 'none'`）→ 斜向拖出矩形选区；
 *   · 拿着地形/兵种/橡皮 → 仍然是"拖动绘制"（老行为，一个字没改）。
 *
 * 为什么不加 Shift/Alt：沙盒里 Shift 已经在正常对局里是"强制攻击"，
 * 而这里最常做的事就是"摆一片"。让"空手"承担框选，符合"手上没工具 =
 * 在指东西"这个直觉，也不需要玩家记住第二个修饰键。
 *
 * 单击不受影响：框选要到**第一次 pointermove** 才算成立（和笔刷拖动同一个
 * 门槛），所以"点一下看看这格是什么"照旧走 `onGodClick`。
 */
let godRect: Rect | null = null;
/** 正在拖的那个（松手才提交给 godRect；没动过就当作单击，不产选区） */
let godMarquee: { a: { x: number; y: number }; b: { x: number; y: number }; pid: number } | null = null;

/** 选区里那几格的索引（给棋盘染色用）；没有选区就是空数组 */
function godRectIndices(): number[] {
  const r = godMarquee ? rectOf(godMarquee.a, godMarquee.b, earthW(state), earthH(state)) : godRect;
  if (!r) return [];
  const out: number[] = [];
  for (let y = r.y0; y <= r.y1; y += 1) {
    for (let x = r.x0; x <= r.x1; x += 1) out.push(y * earthW(state) + x);
  }
  return out;
}

/**
 * 搜索高亮格子（2026-12-24 用户）：兵种货架「按名字搜场上单位」或物品增删「搜物品」命中的格子。
 * 只有上帝模式有用；两个搜索词可以同时有（取并集），按当前正在看的那张图算格号。
 */
/**
 * 场上搜索按谁的视野算（2027-01-01 用户：「从某一方视角在上帝模式……看不到格子高亮」）。
 *
 * 上帝模式「看谁的视野」选到某一方（`fogView = 'A'/'B'`）时，`me()` 是 null，
 * 得用那一方当视角；全图（`fogView = 'off'`）时传后一个、不按视野裁。
 * 普通对局仍是「我」。
 */
function fieldSearchViewer(): { viewer: PlayerId; god: boolean } {
  const godSeat = godFogSeat();
  if (godSeat) return { viewer: godSeat, god: false };
  if (godMode() && godFogOff(state)) return { viewer: me() ?? state.current, god: true };
  return { viewer: me() ?? state.current, god: false };
}

/** 场上搜索命中格数（面板右侧那个「N 格」）；和棋盘高亮同一个来源 */
function fieldSearchHits(): number {
  if (!fieldSearchQuery) return 0;
  const { viewer, god } = fieldSearchViewer();
  return searchVisibleTiles(state, activeBoardId, viewer, fieldSearchQuery, god).length;
}

function searchHighlightTiles(): number[] {
  if (godMode()) {
    const a = godFieldQuery ? searchUnitTiles(state, activeBoardId, godFieldQuery) : [];
    const b = godItemQuery ? searchItemTiles(state, activeBoardId, godItemQuery) : [];
    const c = godAbilityQuery ? searchAbilityTiles(state, activeBoardId, godAbilityQuery) : [];
    const godUnion = [...new Set([...a, ...b, ...c])].sort((x, y) => x - y);
    if (godUnion.length > 0) return godUnion;
  }
  if (!fieldSearchQuery) return [];
  // 普通对局 / 上帝某方视角：按**看的人**的视野裁——只搜看得见的东西（2027-01-01 用户）
  const { viewer, god } = fieldSearchViewer();
  return searchVisibleTiles(state, activeBoardId, viewer, fieldSearchQuery, god);
}

/** 工具栏那块摘要要的三个数 */
function godSelectionForUi(): { w: number; h: number; cells: number; units: number } | null {
  const r = godRect;
  if (!r) return null;
  return { w: rectW(r), h: rectH(r), cells: rectW(r) * rectH(r), units: unitsInRect(state, r).length };
}

/**
 * 改完「测试」旋钮之后统一收尾（纬度 / 轮数，2026-12-14；2027-01-01 手数改轮数）。
 *
 * 三件事：
 *   1. **重跑气候场**。温度、湿度、风都是**攒出来**的（每轮走一步），
 *      换了纬度或 round 之后不重跑，场上还是旧气候——玩家会看到
 *      "明明调到赤道了，还是冷的"。这里从当前轮起跑几步，让场重新收敛。
 *   2. 作废视图缓存：`cachedView` 里存着"这个状态算出来的视野"，
 *      天气一变，气温/风速这些读出来的东西也跟着变。
 *   3. 清掉 `godSig` 与货架签名，让工具栏和侧栏重画（不然那一行"赤道/轮数"
 *      停在旧数上，看着像没生效）。
 *
 * **不压撤销**：这两个旋钮是"改前提再看一遍"，不是一步棋。
 * 压进撤销栈的话，玩家想撤回一手棋会先撤回十次调纬度，很烦。
 */
function refreshAfterKnob(what: 'latitude' | 'round'): void {
  /*
   * 从当前轮起跑三步气候场。
   *
   * 为什么不从第 1 轮重跑一遍：那要跑几十上百步（一年 40 轮 × 每轮 1 步），
   * 沙盒里点一下卡一下。三步足够让温度朝"这一季的目标"靠过去一大半，
   * 而玩家真正要看的"这个纬度上大概多少度"已经能读出来了。
   * 要精确复现某一轮的天气，得重开一局——那是另一件事。
   */
  for (let i = 0; i < 3; i++) stepClimateField(state);
  cachedView = null;
  refreshMemory(state);
  godSig = '';
  godResult = '';
  persistMatch();
  render();
  const lat = latitudeOf(state.seed);
  const where = lat === 0 ? '赤道' : lat > 0 ? `北纬 ${lat}°` : `南纬 ${-lat}°`;
  toast(what === 'latitude' ? `纬度改成 ${where}` : `拨到第 ${state.round ?? 1} 轮`);
}

/**
 * 在种子 1~400 里找一个纬度最接近 `want` 的。
 *
 * 400 个种子够密（每度大约 6 个候选），不必扫全部 20 亿。
 * 找不到就返回 null，调用方提示一句——**不静默**改成别的纬度。
 */
function nearestSeedForLatitude(want: number): number | null {
  const target = Math.max(0, Math.min(60, Math.abs(want)));
  let best: number | null = null;
  let bestErr = Infinity;
  for (let seed = 1; seed <= 400; seed++) {
    const err = Math.abs(Math.abs(latitudeOf(seed)) - target);
    if (err < bestErr) {
      bestErr = err;
      best = seed;
    }
  }
  // 差超过 1° 就不算"找到了"：玩家点「赤道」得到北纬 3° 会以为坏了
  return bestErr <= 1 ? best : null;
}

/**
 * 批量操作的统一出口：**只压一次撤销**。
 *
 * 选二十个兵删掉，撤销一下就全回来——和"一笔拖动 = 一步"是同一条规矩。
 * 复用 `godApply` 不行：那个每次调用压一次栈，二十次操作就是二十层撤销。
 */
function godBatchApply(next: GameState, msg: string): void {
  undoStack.push(state);
  if (undoStack.length > UNDO_LIMIT) undoStack.shift();
  state = next;
  godResult = '';
  godSig = '';
  persistMatch();
  render();
  toast(msg);
}
/** 摆城用哪个时代；0 表示"还没挑过"，按这一局的起始时代走 */
let godCityEra = 0;
/**
 * 玩家亲手操控哪一方。
 *
 * 现在界面上的三档 chip 撤掉了，默认就是 `'both'`：沙盒的用途是自己演一遍，
 * 想歇手的时候有「交给 AI · 一回合」和「接管 · 打到全灭」两颗按钮，那才是正解。
 * 保留这两个取值是因为"我打一边、对面补一手"这条代码路径（`godAfterTurn`）还有用，
 * 只是暂时没有入口——别在没验证的情况下删掉它。
 *
 *   · `'me'`    我打「摆给」那一边，对面交给 AI（一步一交）
 *   · `'both'`  两边都由我走（默认）
 *
 * 为什么不复用 `state.aiControl`：那个开关是"这一方**永久**托管"，一个回合接一个
 * 回合地自己往下跑，沙盒里会跑到你摆不下子。这里的交接是**一步一交**——对面走完
 * 一个回合就停住，等你。两者的区别在 AI 那半边看得很清楚：那边是循环，这边是一回合。
 */
let godPlay: 'me' | 'both' | null = 'both';
/**
 * 右侧栏的标签页（2026-12-14 G4）：`'panel'` = 战场概览（普通面板），`'shelf'` = 兵种货架。
 *
 * 上帝模式过去把侧栏整块换成货架（`renderGodShelf` 直接 `innerHTML =`），
 * 普通面板的卡片根本不在 DOM 里，右下角三颗按钮（阵营/战报/说明）全落空。
 * 现在侧栏照常 `renderPanel`，货架只是一个标签页。
 *
 * **默认停在「战场概览」**（2026-12-14 用户）：上帝模式 = 普通战役模式 + 能力开关，
 * 进去先看到的是正常的面板（属性卡 / 战报 / 席位）；要摆兵就点「兵种货架」页签。
 * 纯界面状态，不进存档。
 */
let godTab: 'panel' | 'shelf' | 'world' | 'items' = 'panel';
/**
 * 上帝模式第一级页签：'normal' = 普通面板（详情｜背包·装备），
 * 'god' = 上帝面板（世界修改｜兵种货架｜物品增删）。纯界面状态，不进存档。
 */
let godTop: 'normal' | 'god' = 'normal';
/**
 * 单位侧栏页签：选中单位时的「详情 / 背包」。默认「详情」；
 * 切换选中单位（或取消选择）时复位回「基础信息」。纯界面状态，不进存档。
 */
let unitTab: 'base' | 'action' | 'pack' = 'base';
/** 上次选中的单位 id：`unitTab` 跟着它复位（切单位 → 回「基础信息」） */
let unitTabFor: string | null = null;
/** 装甲装配面板当前选中的插槽（切单位时自动落到该素体的首个可用插槽） */
type ArmorSlotFilter = 'all' | 'main' | 'sub' | 'plate' | 'pack' | 'system' | 'device';
let armorSlot: ArmorSlotFilter = 'main';
let armorSlotFor: string | null = null;

function defaultArmorSlotFor(u: Unit): ArmorSlotFilter {
  const slots = state.unitTypes[u.type]?.slots;
  if (!slots) return 'all';
  for (const k of ['main', 'sub', 'plate', 'pack', 'system', 'device'] as const) {
    if ((slots[k] ?? 0) > 0) return k;
  }
  return 'all';
}
/**
 * AI 正在替对面走那一个回合。
 *
 * 和 godRunning 分开：godRunning 是"两边都交给 AI，一直打到全灭"，这个只是把
 * 对面那一步补上然后交还。界面上也分开——前者整条工具栏换成进度条，
 * 后者只把「结束回合」换成"对面在想"。
 */
let godPassing = false;
/** 货架按扩展包筛选（'' = 全部）。和侧栏那个分开存：两边看的东西不一样 */
let godPack = '';
/**
 * 上帝模式「物品增删」页里被收起来的来源组（键 = 物品 `owner` / 'core'）。
 * 按物品来源分类、可展开可收起，节约找东西的时间。
 * 面板每帧重建，所以开合状态记在这里（和 sideDrawer 的 openFolds 一个道理）。
 */
const godItemGroupsClosed = new Set<string>();
/** 货架按时代筛选（0 = 全部）。理由同上：沙盒里想看的是"这一代有什么" */
let godEra = 0;
/**
 * 货架的按字搜索词。
 *
 * 和产兵面板那个 `recruitQuery` 分开存：两边在找的东西不一样，
 * 在货架里搜完「弓」再回去造兵，不该发现产兵列表也被筛了。
 */
let godQuery = '';
/**
 * 场上搜索词（2026-12-24 用户）：兵种货架里「按名字搜场上单位」——命中的单位所在格在棋盘上框出来。
 * 和 `godQuery`（筛货架列表）分开：一个筛列表，一个框棋盘。
 */
let godFieldQuery = '';
/** 物品增删页的搜索词：按名字搜物品——持有者所在格 + 地上物品所在格在棋盘上框出来 */
let godItemQuery = '';
/** 「细则修改」页的能力搜索词（2026-12-25 用户）：按名字搜场上能力、框出单位所在格 */
let godAbilityQuery = '';
/**
 * 普通对局的场上搜索词（2027-01-01 用户）：战场概览里的一个框——
 * 兵种 / 地形 / 物品三合一，**只搜玩家看得见的东西**（视野内 + 没藏起来）。
 * 和上帝模式那三个搜索词分开存：沙盒搜全场，对局里只搜看得见的。
 */
let fieldSearchQuery = '';
/**
 * 快捷模式：开着的时候按空格直接结束回合。
 *
 * 记进 localStorage——这是个"手感"偏好，不是每局都要重新做一次的决定。
 * 读取放在启动时（下面的 QUICK_KEY），写回放在切换那一刻。
 */
const GOD_QUICK_KEY = 'warchess.god.quick';
/** 读偏好。注意 key 必须声明在它上面——`const` 在初始化前被访问是 TDZ 报错，
 *  而这条报错会把整个模块初始化掀掉（表现是首页一堆测试连锁失败）。 */
function loadGodQuick(): boolean {
  try {
    return localStorage.getItem(GOD_QUICK_KEY) === '1';
  } catch {
    // 隐私模式 / 禁用存储：读不到就当没开，不影响使用
    return false;
  }
}
let godQuick = loadGodQuick();
/** 写回开关：和读同一份 key，刷新之后手感不变 */
function saveGodQuick(v: boolean): void {
  godQuick = v;
  try {
    localStorage.setItem(GOD_QUICK_KEY, v ? '1' : '0');
  } catch {
    /* 存不上就算了，这一次会话里仍然生效 */
  }
}
/** AI 正在同时操控两边 */
let godRunning = false;
/** 正在让 AI 走的是哪一方的席位（工具栏那句「xx阵营AI正在走第 N 回合」用） */
let godRunningSeat: PlayerId | null = null;
/** 打到第几个回合（工具栏上那个"第 N 回合"）。1 是"正在打第一轮"，不是 0 */
let godRound = 1;
/** 上一次打完的一句话结论 */
let godResult = '';
/** 工具栏上次重建时的局面签名：AI 跑起来时每一步都在变，靠它挡掉无谓重建 */
let godSig = '';
/**
 * 货架那份签名。
 *
 * 单开一份，是因为它变的条件和工具栏不一样：AI 走一步（位置变了、血量变了）
 * 不需要重排 49 个兵种按钮，而重排会把货架的滚动位置清零——
 * 打一场仗要点几百步，站在货架下面看的人会被弹回顶部几百次。
 */

/**
 * 沙盒里的 AI 速度档位。
 *
 * 和外面那条 `aiSpeed` 分开存，理由是两个场景要的东西不一样：
 *   · 正常对局最慢档（180ms）是给"我要看清对手在干什么"用的；
 *   · 沙盒看的是几十回合的走势，用最慢档放一场歼灭战得等一分多钟。
 * 所以这里默认快一档（70ms），和以前写死的 GOD_DELAY=60 基本一致，
 * 但现在是能调的。
 */
let godSpeed = 1;

/**
 * 「打到全灭」的安全上限——**按回合数（`state.round`）算，不是按行动次数**（2026-12-19 用户）。
 *
 * 一场歼灭战正常二三十轮就完了，这里给到 200 轮（2026-12-24 用户：200 个 round），
 * 因为撞上它只有一种情况：几方谁也打不动谁（隔着河、全是高甲单位、或者只剩建筑）。
 * 那种局面继续跑只是在空转，不如停下来告诉玩家"没分出胜负"。
 */
const GOD_MAX_ROUNDS = 200;

/**
 * 沙盒里的 AI 不许产兵、不许升时代。
 *
 * 不是办不到，是那样就当不了试验场：两座城一开产线，五回合之后场上就变成
 * 两支新军，玩家摆上去的那几个兵反而成了配角。这个模式要回答的问题是
 * "我摆的这支部队怎么样"，所以经济这一层直接掐掉。
 */
const GOD_BUDGET: Partial<AiBudget> = { maxRecruit: 0, maxUpgrade: 0 };

function godMode(): boolean {
  return state.config.godMode === true;
}

/**
 * 这一局开没开「太空战争」。
 *
 * 星图与空间站属于那个包，基础包（太空时代）只有月球和发射井。
 * 直接看 `config.expansionIds`：`requires` 在开局时已经把不满足的包滤掉了，
 * 所以这里看到的就是"真的生效了"的列表。
 */
function hasSpaceWar(): boolean {
  return state.config.expansionIds.includes('space-age');
}

/**
 * 现在轮不轮得到玩家自己走一步。
 *
 * `'both'` 档永远算"轮到你"——两边都是你，当前行动方就是你要走的那一方。
 */
function godMyTurn(): boolean {
  if (godPlay === null || godRunning || godPassing) return false;
  if (godPlay === 'both') return true;
  return state.current === godSide;
}

/**
 * 这一方在盘上还有没有**任何**活着的单位（2026-12-18 作者：「打到全灭」的终止条件
 * 改成「其中一方所有单位全部死亡」——以前只看战斗单位（`category === 'combat'`），
 * 战斗单位死完就停，可经济单位/建筑/雕像这些还在，按"全灭"讲不算打完）。
 * 单位死亡后已从 `state.units` 移除（`sweepDead`），所以 `unitsOf` 里活着的就是剩下的全部。
 * 另外认「一枚等着孵的蛋」：不死鸟倒下时先留蛋、下回合才孵，不能在这一瞬判全灭。
 */
function godHasAnyUnit(p: PlayerId): boolean {
  if (unitsOf(state, p).some((u) => u.hp > 0)) return true;
  return state.pendingEgg?.owner === p;
}

/**
 * 上帝模式里**还在打的席位**（2026-12-19：收容物独立成席 `@statue` 之后，
 * 只认 A/B 两席已经不行了——摆一只雕像时它在 `@statue` 席，A/B 都没兵，
 * 「打到全灭」会被「两边都得有单位」拦掉、点了没反应）。
 *
 * 口径：**这一局里的每一个席位都算一方**（A、B、`@statue`、`@horror-elder`…），
 * 有单位的席位就是「还在打」。全灭 = 剩不到 2 席有兵。
 */
function godLiveSeats(): PlayerId[] {
  return seatsOf(state).filter((p) => godHasAnyUnit(p));
}

/**
 * 换「看谁的视野」（2026-12-14 G7）。
 *
 * `next`：`'off'` = 全图（关雾）；`'A'`/`'B'`… = 以那一方的视野看（雾照常算）。
 *
 * 两件事一起改：
 *   · `config.god.fogView` —— 规则层（`canSeeTileOn` 读 `godFogOff`）、`spectating()`、
 *     `viewNow()` 的 viewer/reveal 都读它；
 *   · `state.fog` —— 渲染层判"这一格是不是视野外（`.tile.out`）"看的是 `state.fog`。
 *     开局时 `setup.ts` 按 fogView 给过初值（'off'→false，别的一律 true），这里改档
 *     得同步，否则选回「全图」之后棋盘还压着雾。
 *
 * 切完清掉选中（选中的兵可能在新视野里看不见了），并作废视图缓存。
 */
function setGodFogView(next: 'off' | PlayerId): void {
  if (!godMode()) return;
  const god = { ...(state.config.god ?? {}), fogView: next };
  state = { ...state, config: { ...state.config, god }, fog: next !== 'off' };
  cachedView = null;
  clearSelection();
  persistMatch();
  render();
}

/**
 * 当前选中的那个单位的境界；没选中、或者选中的不是修士就返回 null。
 *
 * 「修士境界」那一排靠它决定显示与否——没选中修士时不出现，
 * 免得工具栏上挂一排点了没反应的按钮。
 */
function pickedCultivatorRank(): number | null {
  const u = selectedUnit(state);
  if (!u || !isCultivatorDef(state.unitTypes[u.type])) return null;
  return getRank(u);
}

function godUi() {
  return {
    state,
    side: godSide,
    brush: godBrush,
    selection: godSelectionForUi(),
    pack: godPack,
    itemGroupsClosed: godItemGroupsClosed,
    era: godEra,
    // 没挑过时代就按这一局的起始时代：从青铜开局的人摆出来的城，
    // 没有理由默认成另一个时代
    cityEra: godCityEra || state.config.startEra,
    pickedRank: pickedCultivatorRank(),
    // 上帝模式「塞物品」给当前选中的那个单位
    pickedUnit: (() => {
      const u = selectedUnit(state);
      if (!u) return null;
      return { id: u.id, name: state.unitTypes[u.type]?.name ?? u.type };
    })(),
    /* 物品增删页签：点空地时改这一格地上的落地物品（state.drops 里的 item: 条目） */
    pickedTile: selection.kind === 'tile' && !selectedUnit(state) ? { x: (selection as { x: number; y: number }).x, y: (selection as { x: number; y: number }).y, board: activeBoardId } : null,
    pickedDrops: (() => {
      if (selection.kind !== 'tile' || selectedUnit(state)) return [];
      const sel = selection as { x: number; y: number };
      const b = activeBoardId;
      return (state.drops ?? [])
        .map((d, index) => ({ d, index }))
        .filter(({ d }) => (d.board ?? 'earth') === b && d.x === sel.x && d.y === sel.y && isItemDrop(d.fromType))
        .map(({ d, index }) => {
          const id = (d.fromType as string).slice(5);
          const def = state.itemTable?.[id];
          return { index, id, name: def?.name ?? id, ...(typeof d.left === 'number' ? { left: d.left } : {}) };
        });
    })(),
    /* 物品增删页签：选中单位当前的背包（物品名 + uid + 次数） */
    pickedItems: (() => {
      const u = selectedUnit(state);
      if (!u) return [];
      return (Array.isArray(u.items) ? u.items : []).map((it) => {
        const def = state.itemTable?.[it.id];
        return { uid: it.uid, id: it.id, name: def?.name ?? it.id, slot: it.slot, ...(it.left !== undefined ? { left: it.left } : {}), active: def?.activate === 'active', consumable: def?.consume === true };
      });
    })(),
    running: godRunning,
    round: godRound,
    runningSeat: godRunningSeat ?? undefined,
    result: godResult,
    speed: godSpeed,
    speedNames: AI_SPEED_NAME,
    log: state.log,
    play: godPlay,
    myTurn: godMyTurn(),
    passing: godPassing,
    query: godQuery,
    fieldQuery: godFieldQuery,
    fieldHits: searchUnitTiles(state, activeBoardId, godFieldQuery).length,
    itemQuery: godItemQuery,
    itemHits: searchItemTiles(state, activeBoardId, godItemQuery).length,
    abilityQuery: godAbilityQuery,
    abilityHits: searchAbilityTiles(state, activeBoardId, godAbilityQuery).length,
    // 看谁的视野（G7）：'off' 全图 / 某一方的席位
    fogView: state.config.god?.fogView ?? 'off',
    // 天气那套全挂在纬度上，沙盒里要能一眼看到现在是几度
    latitude: latitudeOf(state.seed),
    // 地图管理（2026-12-25）：这一局的全部图 + 可以「＋」出来的图
    boards: godBoardsForUi(),
    boardAddable: godBoardAddablesForUi(),
  };
}

/** 地图管理：这一局的全部图（地球 + state.boards），按 id 顺序 */
function godBoardsForUi(): Array<{ id: string; name: string; glyph: string; active: boolean }> {
  const ids = [EARTH, ...Object.keys(state.boards ?? {})];
  return ids.map((id) => {
    const kind = boardKindOf(state, id);
    const glyph = id === EARTH ? '地' : kind === 'station' ? '站' : kind === 'orbit' ? '轨' : kind === 'space' ? '空' : '星';
    return { id, name: boardName(state, id), glyph, active: id === activeBoardId };
  });
}

/**
 * 地图管理：「＋」能加出来的图（2026-12-25）。
 *   · 各扩展 `planets` 声明过、但这一局还没建的（月球…）——按声明造；
 *   · 收容包异空间：曲速泡——走它自己的 `ensureWarpBubble`（建图 + 挑地球传送点）；
 *   · 其它收容物的 `spaces`（未来的异空间）也照这样按 `spaces[].create` 造。
 * 没开那个扩展 / 收容包就没有它。
 */
function godBoardAddablesForUi(): Array<{ id: string; name: string }> {
  const out: Array<{ id: string; name: string }> = [];
  const seen = new Set<string>();
  for (const p of declaredPlanets(state)) {
    if (seen.has(p.id) || state.boards?.[p.id]) continue;
    seen.add(p.id);
    out.push({ id: p.id, name: p.name });
  }
  // 收容包的异空间（曲速泡等）——它们不在 planets 里，是收容物自己的 spaces 声明
  for (const e of activeExpansions(state)) {
    for (const sp of e.spaces ?? []) {
      if (seen.has(sp.id) || state.boards?.[sp.id]) continue;
      seen.add(sp.id);
      out.push({ id: sp.id, name: sp.name });
    }
  }
  // 预算：曲速泡没开收容包时 e.spaces 里不会有；它只认「收容包开着」——检查放在这里
  if (hasContainmentPack(state) && !seen.has(WARP_BUBBLE) && !state.boards?.[WARP_BUBBLE]) {
    seen.add(WARP_BUBBLE);
    out.push({ id: WARP_BUBBLE, name: '曲速泡' });
  }
  return out;
}

/** 这一局开没开收容包（地图管理里判断要不要列出曲速泡） */
function hasContainmentPack(s: GameState): boolean {
  const ids = s.config.expansionIds ?? [];
  return ids.includes('containment') || ids.some((id) => id === 'containment');
}

/**
 * 「手上这支兵」这一路会变的所有状态：血量、还能走/打、技能冷却。
 *
 * 两个签名都要它：工具栏那行状态文字写的是血量与行动力，侧栏那块卡写的是
 * 同一批数字再加技能按钮。只认单位 id 的话，同一个兵挨了一刀、
 * 或者刚开完技能，两块地方都会停在旧内容上——而那正是最需要看准的时刻。
 */
function godPickedSig(): string {
  const u = selectedUnit(state);
  if (!u) return '-';
  /*
   * 境界必须进签名（2026-12-12 用户报的）：
   * 「修改之后右侧的属性面板没更新，我差点以为出错了，
   *   实际上修改了但是显示没跟着变。」
   *
   * 属性卡里的"血量上限 / 攻击"全都随境界变，而改境界**不动 hp 之外的任何
   * 已拼接字段**——签名一样就早退，卡片停在旧内容上。
   * 这里把 rank 拼进来，改一级就重绘一次。
   *
   * 只对修士取 rank：别的兵种没有这个字段，白算一遍没意义。
   */
  const rank = isCultivatorDef(state.unitTypes[u.type]) ? `r${getRank(u)}` : '';
  return `${u.id}:${u.hp}:${u.moved ? 'm' : '-'}${u.acted ? 'a' : '-'}:${
    u.attacksLeft ?? ''
  }:${JSON.stringify(u.skillCd ?? {})}:${rank}`;
}

function renderGodBar(): void {
  if (!godMode()) return;
  commanderEl.hidden = false;
  const sig = [
    state.turn,
    state.current,
    godSide,
    godBrush.kind,
    godBrush.kind === 'unit' ? godBrush.type : '',
    // 地形笔刷换一种地形也要重画，否则 chip 的高亮会停在上一格
    godBrush.kind === 'terrain' ? godBrush.terrain : '',
    godCityEra,
    godSpeed,
    // 操控档：换了谁亲手走、轮到谁、AI 是不是正在替对面走，
    // 这三样都会改工具栏的按钮和提示
    godPlay ?? '-',
    godPassing ? 'pass' : '-',
    // 状态行会显示"手上这支兵还剩多少行动力"，所以不是只看换了没换，
    // 血量/行动力/技能冷却任何一项变了都得重写这一行
    godPickedSig(),
    godRunning ? `run${godRound}` : '-',
    // 快捷模式改的是「结束回合」那一行的提示，必须进签名
    godQuick ? 'q' : '-',
    godResult,
    state.units.length,
    state.cities.length,
    // 有一枚蛋等着孵也要重绘：工具栏上那句结论会从"接着摆"变成
    // "还有一枚蛋"，而蛋出现时单位数正好减一，两边都得算进签名
    state.pendingEgg ? state.pendingEgg.owner : '-',
    // 框选：选区的尺寸/格数/单位数会整条出现或整条消失，四样都要进签名。
    // 漏了它，拖完一次框选工具栏不会变（第一次就踩到了）。
    godRect ? `${godRect.x0},${godRect.y0},${godRect.x1},${godRect.y1}` : '-',
    // 选区里的兵力会随批量操作变（删兵、放兵、平移），所以另算一个数
    godRect ? unitsInRect(state, godRect).length : 0,
    // 看谁的视野换一档：chip 高亮要跟着换
    state.config.god?.fogView ?? 'off',
  ].join('|');
  if (sig === godSig) return;
  godSig = sig;
  // 参谋部那份签名作废：下次回到指挥官模式时必须整块重建，否则会拿着
  // 沙盒的签名去比，面板原地不动
  commanderSig = '';
  commanderEl.innerHTML = godBarHtml(godUi());
}

/** 摆城时能放下 2×2 的角，扔给棋盘点亮成橙格 */function godCitySpots(): number[] {
  if (godBrush.kind !== 'city') return [];
  const out: number[] = [];
  const cs = state.config.citySize ?? CITY.size;
  for (let y = 0; y + cs <= earthH(state); y++) {
    for (let x = 0; x + cs <= earthW(state); x++) {
      if (sandboxCityProblem(state, x, y) === null) out.push(y * earthW(state) + x);
    }
  }
  return out;
}

/** 沙盒里改局面：和 dispatch 一样记撤回栈，但不过规则层（不看回合、不查金币） */
function godApply(result: SandboxResult): void {
  if (!result.ok) {
    toast(result.reason);
    return;
  }
  undoStack.push(state);
  if (undoStack.length > UNDO_LIMIT) undoStack.shift();
  state = result.state;
  godResult = '';
  persistMatch();
  render();
}

/**
 * 把笔刷作用到**一格**：只算，不落撤销栈、不存档、不重绘。
 *
 * 拖动绘制要在一根手指划过的十几格上连着改局面。如果每格都走 `godApply`，
 * 一次拖动会在撤销栈里压十几步——按一下 Ctrl+Z 只退一格，用起来就是"撤销坏了"。
 * 所以把"改局面"和"记一步"拆开：这里只改，提交由 `godStrokeEnd` 统一做一次。
 */
function godPaintAt(base: GameState, x: number, y: number): SandboxResult {
  // 空手不落笔（"空手点一下 = 看看这格是什么"，那是 `onGodClick` 的事）
  if (godBrush.kind === 'none') return { ok: false, reason: '先挑一个笔刷' };
  // 沙盒的所有笔都作用在**当前这张图**上（2026-12-02）：
  // 以前写死地球，于是在月球上点任何一笔都是"什么都没发生"。
  if (godBrush.kind === 'erase') return removeAt(base, x, y, activeBoardId);
  if (godBrush.kind === 'city') {
    return placeCity(base, godSide, x, y, godCityEra || base.config.startEra);
  }
  /*
   * 改地形不看"摆给谁"：地形不属于任何一方。
   *
   * 2026-12-02：**要刷当前这张图**。以前写死地球，在月球上点一下会
   * 改掉地球同一坐标的格子——玩家看不见任何变化，还会以为"月球刷不了地形"。
   * 坐标 `x/y` 本来就是从当前图取的（`coordsFromEvent`），所以这里只需把图传下去。
   */
  if (godBrush.kind === 'terrain') return paintTerrain(base, x, y, godBrush.terrain, activeBoardId);
  return placeUnit(base, godSide, godBrush.type, x, y, activeBoardId);
}

/**
 * 上帝模式的「落子」：**有笔刷**时点棋盘走这里（G5 之后只干这一件事）。
 *
 * 空手点棋盘不进来——那走 `onBoardClick` 的普通路径（选中 / 走子 / 开火），
 * "看看这格是什么"也归那边（战场概览里的地形卡 / 属性卡）。
 */
function onGodClick(e: Event): void {
  if (godRunning || godPassing) {
    toast(godRunning ? 'AI 正在打，请先点击「停止」' : '对方回合行动中，请稍候');
    return;
  }
  const coords = coordsFromEvent(e);
  if (!coords) return;
  const { x, y } = coords;

  // 这一次 click 是刚结束那根拖动的尾巴：那一格拖动时已经画过了，
  // 再走一遍就是重复落子（摆兵/橡皮会直接报"这格已经有东西"）。
  if (godDragTail && performance.now() - godDragTail.at < 600 && godDragTail.x === x && godDragTail.y === y) {
    godDragTail = null;
    return;
  }

  /*
   * 有选区的时候，点棋盘 = 先收选区（并继续做这一下原本要做的事）。
   *
   * 不这么做的话，选区会一直亮着，玩家改完一批想去点别的地方，屏幕上
   * 还挂着一块蓝框，分不清"现在框的是谁"。
   */
  if (godRect) {
    godRect = null;
    godSig = '';
    render();
  }

  // 空手不该走到这里（调用方只在有笔刷时叫 onGodClick）；真到了就当无事发生，
  // 别把「先挑一个笔刷」的报错弹到走子路上。
  if (godBrush.kind === 'none') return;

  godApply(godPaintAt(state, x, y));
}

/* ── 笔刷拖动绘制 ─────────────────────────────────────────────────────────
 *
 * 按下记一笔底账 → 移动时把**上一格到这一格之间的每一格**都补上 → 松开提交。
 *
 * 三件事是刻意这么定的：
 *   · **按下不落笔**。落笔放在第一次 pointermove。这样"点一下"这个手势
 *     根本不会进入拖动路径，松手后照旧由 click 走 `onGodClick`——
 *     单格点击的行为一个字节都没变，也不会和它抢。
 *   · **补线用 Bresenham，不用"逐格点"**。快速拖动时 pointermove 本身会跳格
 *     （60Hz 手指一划就是三四格），只画事件点会画出一条虚线。
 *     有 `getCoalescedEvents` 就把浏览器压掉的中间采样也取出来一起算。
 *   · **撤销只压一次**。整根拖动 = 一步。鼠标划过去的不是十几次操作。
 */
let godStroke: {
  /** 按下之前的局面：撤销栈要压的就是它 */
  base: GameState;
  /** 上一次落笔的格（补线的起点） */
  last: { x: number; y: number };
  /** 这一笔已经画过的格，避免同一个格子反复改（来回划不该刷十遍） */
  cells: Set<number>;
  /** 画成功几格。为 0 就不是拖动，交给 click 走原路 */
  painted: number;
  /** 第一句失败原因：整笔一格都没画上时说出来，画上了就当噪声吞掉 */
  error: string;
  pid: number;
} | null = null;

/** 拖动刚结束的那一格。用来吞掉松手后派生出来的那一下 click */
let godDragTail: { x: number; y: number; at: number } | null = null;

/** 同一笔里每格只画一次。 */
function godStrokePaint(x: number, y: number): void {
  const stroke = godStroke;
  if (!stroke) return;
  const key = y * earthW(state) + x;
  if (stroke.cells.has(key)) return;
  stroke.cells.add(key);
  const r = godPaintAt(state, x, y);
  if (!r.ok) {
    if (!stroke.error) stroke.error = r.reason;
    return;
  }
  state = r.state;
  stroke.painted += 1;
}

/** 能不能起笔：和 `onGodClick` 的门槛保持一致（那边拦什么，这边也拦什么） */
function godStrokeBegin(e: PointerEvent): boolean {
  if (state.config.godMode !== true || replay) return false;
  if (godRunning || godPassing) return false;
  if (e.button !== 0) return false;
  const at = cellAtPoint(boardEl, e.clientX, e.clientY);
  if (!at) return false;

  /*
   * 空手：起一个**框选**，不落笔。
   *
   * 松手之前都不算数（见 `godStrokeEnd`）：这样"点一下"根本不会产生选区，
   * 也就不会和 `onGodClick` 抢——和笔刷拖动"按下不落笔"是同一个理由。
   */
  if (godBrush.kind === 'none') {
    godMarquee = { a: at, b: at, pid: e.pointerId };
    try {
      boardEl.setPointerCapture?.(e.pointerId);
    } catch {
      /* 抓不住只影响"划出边界还能继续"，不该让框选连起点都没有 */
    }
    e.stopPropagation();
    return true;
  }

  // 走到这儿说明手上有笔刷（空手在上面的框选分支就返回了）→ 起笔拖动绘制。
  // G5 之前这里有一道 `if (godInControl()) return false`，那是"操控档不给画"的
  // 门槛；现在口径统一为"有笔刷 → 落子"，没有这道门了。
  godStroke = { base: state, last: at, cells: new Set(), painted: 0, error: '', pid: e.pointerId };
  /*
   * 抓指针：手指/鼠标划出棋盘边界也还算数，不会拖到一半断掉。
   *
   * 包 try：指针已经失效（比如这一下是合成事件、或者系统刚把手势抢走）时，
   * 规范允许 `setPointerCapture` 抛 NotFoundError。抓不住只影响"划出边界还能继续"，
   * 不该把整根拖动连第一格都赔进去。
   */
  try {
    boardEl.setPointerCapture?.(e.pointerId);
  } catch {
    /* 抓不住就算了，拖动本身照旧 */
  }
  // 别让 .board-scroll 顺手把这一下当成"拖地图"（放大档里它也在听 pointerdown）
  e.stopPropagation();
  return true;
}

function godStrokeMove(e: PointerEvent): void {
  if (godMarquee) {
    if (e.pointerId !== godMarquee.pid) return;
    const at = cellAtPoint(boardEl, e.clientX, e.clientY);
    if (!at) return; // 划出棋盘就停在最后一格，不把选区缩成 0
    if (at.x === godMarquee.b.x && at.y === godMarquee.b.y) return;
    godMarquee.b = at;
    render();
    return;
  }
  const stroke = godStroke;
  if (!stroke || e.pointerId !== stroke.pid) return;

  /*
   * 合并采样：高刷新率鼠标/极快的手指一帧里会攒好几个点，浏览器只派发最后一个。
   * 不取出来，补线的起点就会从"上一个派发点"算起，那几格照样漏。
   */
  const coalesced =
    typeof e.getCoalescedEvents === 'function' ? (e.getCoalescedEvents() as PointerEvent[]) : [];
  const points = coalesced.length > 0 ? coalesced : [e];

  let dirty = false;
  /** 这一批真画上的格：地形笔刷只需要重画它们 */
  for (const ev of points) {
    const at = cellAtPoint(boardEl, ev.clientX, ev.clientY);
    if (!at) continue;
    /*
     * 第一笔要把**按下那一格**补上。
     *
     * 落笔是"不含起点、含终点"的（起点算上一笔画过），可按下的时候我们故意
     * 什么都没画——留给"点一下"走 click 那条老路。于是第一格必须在这里补：
     * 不补的话，从 (2,3) 划到 (6,3) 画出来是 (3..6)，起点那个洞永远在。
     */
    if (stroke.cells.size === 0) {
      const beforeFirst = stroke.painted;
      godStrokePaint(stroke.last.x, stroke.last.y);
      if (stroke.painted !== beforeFirst) dirty = true;
    }
    if (at.x === stroke.last.x && at.y === stroke.last.y) continue;
    const before = stroke.painted;
    for (const c of lineBetween(stroke.last, at)) godStrokePaint(c.x, c.y);
    stroke.last = at;
    if (stroke.painted !== before) dirty = true;
  }
  // 一帧最多重绘一次：每个格子都 render 会让 20×20 的拖动掉到个位数帧
  if (dirty) {
    if (godBrush.kind === 'terrain') queueTerrainPaint();
    else render();
  }
}

function godStrokeEnd(e: PointerEvent): void {
  if (godMarquee) {
    if (e.pointerId !== godMarquee.pid) return;
    const m = godMarquee;
    godMarquee = null;
    const r = rectOf(m.a, m.b, earthW(state), earthH(state));
    const clicked = r.x0 === r.x1 && r.y0 === r.y1;
    /*
     * 没拖开就当作单击：不产选区、清掉旧选区，把这一下让给 `onGodClick`。
     * （拖开的门槛是"矩形超过一格"，不是"指针动过"——手抖一像素不该变成 1×1 选区。）
     */
    godRect = clicked ? null : r;
    if (!clicked) {
      const n = unitsInRect(state, r).length;
      toast(`已选 ${rectW(r)}×${rectH(r)} 区域 · ${n} 个单位`);
    }
    // 吞掉松手后浏览器补的那一下 click（它会落到 onGodClick 上）
    godDragTail = { x: m.b.x, y: m.b.y, at: performance.now() };
    render();
    return;
  }
  const stroke = godStroke;
  if (!stroke || e.pointerId !== stroke.pid) return;
  godStroke = null;
  try {
    if (boardEl.hasPointerCapture?.(stroke.pid)) boardEl.releasePointerCapture(stroke.pid);
  } catch {
    /* 同上：抓没抓到都不影响已经画上的格子 */
  }

  // 一格都没画上：要么是"点一下"（该由 click 走原路），要么每格都失败了
  if (stroke.painted === 0) {
    state = stroke.base;
    if (stroke.error) toast(stroke.error);
    return;
  }

  // 整根拖动压一步撤销
  undoStack.push(stroke.base);
  if (undoStack.length > UNDO_LIMIT) undoStack.shift();
  godResult = '';
  persistMatch();
  render();
  // 松手这一格拖动时已经画过了，记下来吞掉随之而来的 click
  godDragTail = { x: stroke.last.x, y: stroke.last.y, at: performance.now() };
}


/**
 * 玩家结束回合之后：把对面那一步补上，然后交还。
 *
 * `'both'` 档什么都不做——两边都是你，棋盘直接交给下一步。
 * `'me'` 档让 AI 走完对面**那一个回合**再停住，而不是像「交给 AI」那样一直打：
 * 沙盒里要的是"我走一步、看它怎么应"，不是看它俩自己打完。
 *
 * 这一步是"一步一交"的关键，也是它和 `aiControl` 托管的区别所在。
 */
async function godAfterTurn(): Promise<void> {
  if (!godMode() || godRunning) return;
  if (godPlay !== 'me') {
    // 两边都归你：提示一句轮到谁，免得摆完忘了刚才走的是哪一边
    if (godPlay === 'both' && !state.winner) {
      toast(`轮到${state.players[state.current].name}，接着走`);
    }
    return;
  }
  // 已经转回自己这一边：上一步是玩家自己结束的，没有对面的事
  if (state.current === godSide) return;

  const token = invalidateAiRun();
  godPassing = true;
  godSig = '';
  render();
  try {
    // 对面这一方也可能没兵了（刚被玩家打光）——那时候让它走一个空回合
    // 反而会把回合数推上去，不如直接判定结束
    if (godHasAnyUnit(state.current)) {
      await runAiTurn(token, GOD_BUDGET, AI_SPEED_MS[godSpeed] ?? 70, () =>
        !godHasAnyUnit(godSide),
      );
    } else {
      const end = applyAction(state, { type: 'END_TURN' });
      if (end.ok) state = end.state;
    }
  } finally {
    if (token === aiToken) godPassing = false;
  }
  // 被「停止」或别人抢了令牌：收尾交给那一下
  if (token !== aiToken) return;

  if (!godHasAnyUnit(godSide)) {
    godResult = `${state.players[godSide].name}的部队打光了`;
  } else {
    godResult = '';
  }
  godSig = '';
  persistMatch();
  render();
  if (godResult) toast(godResult);
}

/** 让 AI 操控当前这一方打。
 *
 * mode='round' 只推**一个回合**——这里说的"回合"就是顶栏那个「第 N 回合」，
 * 一方的一次行动算一个。走完立刻把棋盘还给你；mode='dead' 一直打到一方
 * 没有能打的部队，中途可以按停止。
 *
 * 早先 round 是"两边各推一回合"（`maxTurns = 2`），于是按一下按钮、
 * 顶栏的回合数跳 2——按钮写着"一回合"，账却记了两回合。`state.turn`
 * 在每次 END_TURN 时 +1（rules.ts 的 doEndTurn），界面又直接把它印成
 * 「第 N 回合」，所以"一回合"在这局游戏里只有一个意思，不能有两种口径。
 *
 * 为什么要 AI 来走：沙盒的看点就是"这两支部队对撞会怎样"。玩家亲自
 * 走一边，结果就带上了自己的水平，试数值这件事也就没意义了。
 */
/*
 * 上帝沙盒的胜负判定（**走 `runGodFight` 这一套，不走 `checkWinner`**）。
 *
 * 2026-12-18 胜负条件重构第 5 步的登记：`config.godMode` 在 `outcomeOf(s)` 里归为 `manual` ——
 * 规则层的 `checkWinner` 直接返回 `null`（不判胜负）。沙盒的停止条件由这里算
 * （一回合 / 打到一方没兵为止）。三套 `manual` 入口（肉鸽 `outcomeOf` / 上帝 `runGodFight` /
 * 远征 `settleStage`）**不合并**（判定标准本来就不同），只在这里登记。
 */
async function runGodFight(mode: 'round' | 'dead'): Promise<void> {
  if (!godMode()) {
    /*
     * **非上帝模式点「交给 AI」不要拦**。
     * 这里什么也不做、也不弹提示——非上帝风格的「交给 AI」走的是顶栏那颗 toggle-ai
     * （`runAiLoop`），不经过这里；真点出了这两颗按钮就让它们走原来的普通 AI 循环。
     */
    if (state.config.commanderMode === true) {
      void runCommanderBatch();
      return;
    }
    if (isAiSide(state, state.current) && !state.winner) void runAiLoop();
    return;
  }
  if (godRunning) {
    toast('AI 已经在打了，先按「停止」再点');
    return;
  }
  /*
   * 2026-12-16 用户：**「交给 AI · 一回合」不要「必须两边都有战斗单位」这道护栏**——
   * 沙盒里想拿它模拟"某一方只有收容物（雕像，summonedOnly 但 category=combat 被
   * 当成非战斗兵种）"时也要能点。只有「接管 · 打到全灭」还保留这道护栏
   * （全灭要两边都有兵才好判"打光"）。
   */
  if (mode === 'dead' && godLiveSeats().length < 2) {
    toast('至少需要两方拥有单位才能开始演算');
    return;
  }

  const token = invalidateAiRun();
  godRunning = true;
  godRunningSeat = state.current;
  godRound = Math.max(1, state.round ?? 1);
  godResult = '';
  aiPaused = false;
  clearSelection();
  godSig = '';
  render();

  /* 「一回合」模式只走一手：`maxTurns = 1`。
   * 「打到全灭」的**上限按 round 算**（用户 2026-12-24：「终止兜底变成 200 个 round」）——
   * 以前 `maxTurns` 同时当成了行动次数上限（两人局 200 次行动 = 100 圈），那不是 200 round。
   * 现在 while 只对 round 模式用 `turns < 1`；dead 模式只认 `state.round - round0 >= GOD_MAX_ROUNDS`。 */
  const maxTurns = mode === 'round' ? 1 : Number.POSITIVE_INFINITY;
  let turns = 0;
  const round0 = state.round ?? 0;

  /*
   * 「一回合」模式**不按"两边都有战斗单位"提前收工**（2026-12-16 用户）：
   * 沙盒里可能只摆了一方（比如只有雕像），点「交给 AI · 一回合」走完这一手
   * 就行——让 AI 自己判有没有事可做。「打到全灭」仍按 `godHasArmy` 两头拦。
   */
  /*
   * 「打到全灭」（dead）的终止条件（2026-12-18 作者）：**这一方所有单位全部死亡**才算打完，
   * 不再只看战斗单位（`godHasArmy` 只看 `category === 'combat'`）——经济单位/建筑还在就继续打。
   * 「一回合」模式（round）保持原样，不设这道闸门。
   */
  /*
   * 「打到全灭」的停止条件（2026-12-19 用户）：
   *   · **只剩 1 方还有兵**（或 0 方）→ 打完；
   *   · **回合数（`state.round`）跑到 200 轮** → 停（谁也打不动的空转）。
   * 不是「只要有 1 方没兵就停」——擦掉雕像后 `@statue` 席没兵是常态，不该当成"打完了"。
   */
  const armyGate = () => mode === 'round' || godLiveSeats().length >= 2;
  // 循环为什么停：记下最后一个中断点，收尾时如果没正常走到"打完了"就把它说出来
  let stopWhy = '';
  let turnStartRound = state.round ?? 1;
  try {
    while (token === aiToken && turns < maxTurns) {
      if (state.winner) { stopWhy = `已经分出胜负（${state.players[state.winner]?.name ?? state.winner} 胜）`; break; }
      // 认「蛋」也是认兵：不死鸟倒下那一刻这一方在盘上是空的，
      // 按 godCombatUnits 判断就会在这里收工，复活永远等不到下一回合。
      // 每回合现读一次速度：跑到一半觉得太快，点一下下一回合就变慢。
      if (!armyGate()) {
        stopWhy = `只剩 ${godLiveSeats().length} 方还有单位，没得打了`;
        break;
      }
      godRunningSeat = state.current;
      turnStartRound = state.round ?? 1;
      // 这一手开始时把「第几回合」标成当前 round（而不是按行动次数累加）
      godRound = Math.max(1, turnStartRound);
      render();
      await runAiTurn(token, GOD_BUDGET, AI_SPEED_MS[godSpeed] ?? 70, () => !armyGate());
      if (token !== aiToken) return;
      turns += 1;
      // 走完这一手后，下一手开始前显示的是新的 round（走完一圈才 +1）
      godRound = Math.max(1, state.round ?? 1);
      // 200 轮到了就停（按 round，不按行动次数）
      if (mode === 'dead' && (state.round ?? 0) - round0 >= GOD_MAX_ROUNDS) {
        stopWhy = `打到 ${GOD_MAX_ROUNDS} 轮上限还没分出胜负`;
        break;
      }
      // 这一手 AI 一个单位都没动 / 甚至没把回合交出去：说清楚，别静默退出
      const moved = (state.round ?? 1) !== turnStartRound || state.current !== godRunningSeat;
      if (!moved) {
        stopWhy = `轮到 ${state.players[godRunningSeat ?? state.current]?.name ?? state.current} 时 AI 没走任何一步，直接交还了`;
        break;
      }
      render();
    }
  } finally {
    /*
     * 不管令牌有没有被别处换掉，只要这次是自己开的「正在打」，
     * 退出时都要把它收干净——以前 `token !== aiToken` 就不清 godRunning，
     * 别处（如顶栏「暂停 AI」、看门狗）把令牌抢走后循环已退出，工具栏却永远
     * 停在「xx阵营AI正在走第 N 回合」，直到下一次 render 才"忽然跳出"
     * （用户实机：多雕像 + 粉末雨时卡在「雕像阵营AI正在走第 41 回合」）。
     */
    if (godRunning) {
      godRunning = false;
      godRunningSeat = null;
      godSig = '';
    }
  }

  /*
   * 被「停止」打断（用户按停止）：收尾交给停止那一下，这里不报结论。
   * 被别处打断（令牌换了但没人点停止——例如看门狗/暂停）：补一句为什么停，
   * 并且重画一次把工具栏从「正在走」换回来，别让界面卡在"正在走"。
   */
  if (token !== aiToken) {
    // `god-stop` 自己已经写了「已停止」并重画过；别人抢走令牌时它什么都没说 → 这里补一句
    if (godMode() && godResult === '') {
      godResult = 'AI 被别处停下了';
      godSig = '';
      render();
      toast(godResult);
    }
    return;
  }

  /*
   * 收尾文案（2026-12-19 用户）：只有「剩 ≤1 方有兵」才说打光了——
   * 之前用 `seatsOf(state).filter(!godHasAnyUnit)`，把**每个没兵的席位**
   * 都算成"打光"（擦掉雕像后 `@statue` 席还在、没人 → 就报"雕像的部队打光了"）。
   */
  const liveSeats = godLiveSeats();
  const allSeats = seatsOf(state);
  if (liveSeats.length <= 1 && allSeats.length > 1) {
    if (liveSeats.length === 0) {
      godResult = '全部打光了';
    } else {
      // 只剩一方有兵：点名被打光的那几方，以及谁赢了
      const gone = allSeats.filter((p) => !godHasAnyUnit(p));
      const winnerName = state.players[liveSeats[0]!]?.name ?? liveSeats[0];
      godResult = `${state.players[gone[0]!]?.name ?? gone[0]}的部队打光了，${winnerName}赢了`;
    }
  } else if (state.pendingEgg) {
    // 停在一枚蛋上：不是"打光了"，是还没孵出来。按「打到全灭」再点一次，
    // AI 会先把它孵出来接着打。
    godResult = `${state.players[state.pendingEgg.owner].name}还有一枚蛋没孵`;
  } else if (mode === 'dead') {
    godResult = `打了 ${turns} 次行动，还有 ${liveSeats.length} 方有兵`;
  } else {
    // 交还的那一方要点名：只走了一个回合，回合方翻过面了，
    // 不说清楚就得自己盯顶栏才知道现在轮到谁
    godResult = `这一回合走完了，轮到${state.players[state.current].name}`;
  }
  /*
   * 2026-12-22 用户（排查「打到全灭」点了没人动、一回合没走就退出）：
   * 上面几处 break 以前全是静默的——玩家只看到工具栏一闪回到按钮，
   * 不知道是"没兵了""AI 没找到动作"还是"200 轮上限"。现在只要是被
   * 中途打断（stopWhy 非空），并且没走到"打完了/还剩N方"那种正常结论，
   * 就把中断原因直接拼进结论里弹出来。
   */
  const normalEnd = liveSeats.length <= 1 || !!state.pendingEgg || turns > 0;
  if (stopWhy && !normalEnd) {
    godResult = stopWhy;
  } else if (stopWhy) {
    godResult = `${godResult}（${stopWhy}）`;
  }
  persistMatch();
  render();
  toast(godResult);

  // 收尾要交还给你。
  //
  // 「打到全灭」可能正好停在**对面那一方**的回合上（谁先没兵是随机的）。
  // 操控档下那一方归 AI，而 AI 这时已经停了——不在这里接一下，棋盘就永远
  // 停在"轮到 X（AI）"，按钮也是灰的，看着像卡死。
  //
  // 只对 'dead' 接：'round' 按设计就只走一个回合，走完轮到对面是**应该的**，
  // 在这里补一手等于偷偷把"一回合"变回两回合——那正是这次修掉的毛病。
  if (mode === 'dead' && godPlay === 'me' && !state.winner && state.current !== godSide) {
    void godAfterTurn();
  }
}

// ---------- 联机 ----------

/**
 * 「别人都进来了吗」。
 *
 * 两人局里它就是"对面入座了没有"，三家四家局里是"剩下几个位子都坐了"——
 * 大厅那句"等待对手入座"、邀请链接上的状态、进房那一刻的初值都读它。
 * 写死成 `seat === 'A' ? 'B' : 'A'` 的话，四人局会认为"只要 B 进来就能开局"。
 */
function peersAllSeated(snapshot: RoomInfo, me: PlayerId): boolean {
  const others = PLAYER_ORDER.slice(0, snapshot.playerCount).filter((p) => p !== me && !snapshot.aiSeats.includes(p));
  return others.every((p) => snapshot.seats[p]);
}

/** 进入房间：把云端那一局装进本机，并把存档切到这个房间的草稿槽 */
function applyRoom(seat: RoomSeat, snapshot: RoomSnapshot): void {
  rememberMatchCamera();
  roomRequests.invalidate();
  room = seat;
  rememberRoomView(seat, snapshot);
  roomRevision = snapshot.revision;
  roomCanUndo = snapshot.canUndo;
  roomUndoLeft = snapshot.canUndo ? Math.max(1, snapshot.canUndoCount ?? 1) : 0;
  roomVisibility = snapshot.visibleByBoard;
  roomSession.resetRoomWriting();
  peerSeated = seat.spectator === true ? true : peersAllSeated(snapshot, seat.seat);
  saveSeat(seat);
  rememberRoom(seat.code);
  // 房间信息挂在当前槽上（存档槽 2026-12-21）：自动存档时房间名与席位一起记进槽
  setSlotRoom({ code: seat.code, seat: seat.seat, ...(seat.spectator ? { spectator: true } : {}) });
  dropHeatFlash();
  replaceMatchState(snapshot.state);
  /*
   * 云端房间可能是老版本建的，"我方/敌方"这种旧默认名要换掉。
   *
   * **2026-12-04**：这句原来是手写的 `normalizePlayerNames(state)`，
   * 是"老存档兼容"被抄到第二处的地方。现在统一走 `adoptRemoteState`
   * （转给 `core/save-migrate.ts` 的整条链），和本地读档同一个答案。
   */
  adoptRemoteState(state);
  // 房间里的这一局记不记，看它自己的配置；换了局就得重开一个记录器
  resetRecorder();
  /*
   * 进房间只清**手动托管**，不动"这一局本来就有的电脑席位"（2026-11-16）。
   *
   * 原来这里写的是 `aiControl = { A: false, B: false }`，理由"房间里两边各走各的"。
   * 但关卡模式（`config.level`）的对手本来就是 AI：想开个房让人来观战，
   * 一进房 AI 就被这一行关掉了，对面从此不动——看起来就是"联机房间让 AI 失效"。
   *
   * 现在清成 undefined，AI 席位回到 `config.aiSeats` / `aiOpponent` 的声明：
   *   · 普通联机房：开局面板里 AI 就是关的，清完仍然是关；
   *   · 关卡 / 单人局开房观战：AI 保留，观战的人看到的是真在打的局面。
   */
  state.aiControl = undefined;
  aiPaused = false;
  // 房间作用域已经切好，可以恢复自动存档了
  suspendSaves(false);
  closeHandoff();
  // 换了一局就是换了一张图：上一局放大到 3× 拖着看的位置，到这一局毫无意义
  resetZoom();
  clearSelection();
  persistMatch('immediate', seat);
  renderWithCamera(watching() ? null : loadMatchCamera(state));
  startRoomPolling();
  /*
   * 进房后**主动点一次 AI**（2026-11-16）。
   *
   * 上面只是把 `aiControl` 清干净、把 `aiToken` 换掉，AI 循环本身不会自己醒过来，
   * 要等玩家下一次结束回合才被 `kickAiIfNeeded` 叫起。关卡/单人局开房观战时，
   * 局面常常正好轮到电脑——不主动点，观战的人会看到一局"对面纹丝不动"的棋，
   * 和"AI 失效"一模一样。
   */
  kickAiIfNeeded();
}

function leaveRoom(): void {
  const wasWatching = watching();
  rememberMatchCamera();
  // 退出房间 = 只是断开在线连接；槽里的对局和房间号都留着，之后在存档槽点「继续」就能回房
  detachRoom();
  setSlotRoom(null);
  dropHeatFlash();
  // 设进这一槽的「最近一局」后面再开新对局会直接被覆盖
  replaceMatchState(loadMatch() ?? createMatch(DEFAULT_CONFIG, randomSeed(), loadCustomUnits()));
  resetRecorder();
  resetZoom();
  clearSelection();
  renderWithCamera(loadMatchCamera(state));
  toast(wasWatching ? '已退出观战，回到本机对局' : '已退出房间，回到本机对局');
}


function onlineComputerReady(): boolean {
  if (!room || room.spectator || roomSession.isWriting || roomPolling.thinking || roomRevision < 0 || state.winner) return false;
  if (!draftInProgress(state)) return isAiSide(state, state.current);
  const draft = draftView(state);
  const actor = draft?.phase === 'ban' ? draft.banTurn : draft?.phase === 'pick' ? draft.toAct : null;
  return !!actor && isAiSide(state, actor);
}

function adoptOnlineInfo(info: RoomInfo): void {
  const seat = room;
  if (!seat || info.revision < roomRevision || (info.revision !== roomRevision && !info.deferred)) return;
  const seated = seat.spectator === true || peersAllSeated(info, seat.seat);
  if (peerSeated !== seated) {
    peerSeated = seated;
    renderDraft();
  }
}

function adoptOnlineSnapshot(snapshot: RoomSnapshot, action?: Action): void {
  const seat = room;
  if (!seat || snapshot.revision < roomRevision) return;
  if (snapshot.revision === roomRevision) {
    adoptOnlineInfo(snapshot);
    return;
  }

  const firstSnapshot = roomRevision < 0;
  const before = state;
  const feedbackBefore = actionFeedbackView(action);
  if (action) recordMovePath(action, snapshot.movePath);
  state = snapshot.state;
  rememberRoomView(seat, snapshot);
  roomRevision = snapshot.revision;
  roomCanUndo = snapshot.canUndo;
  roomUndoLeft = snapshot.canUndo ? Math.max(1, snapshot.canUndoCount ?? 1) : 0;
  roomVisibility = snapshot.visibleByBoard;
  peerSeated = seat.spectator === true || peersAllSeated(snapshot, seat.seat);
  if (before.turn !== state.turn || before.current !== state.current || state.winner || !action) {
    // 局面变了，待选落点和攻击预览要清理。仍在当前棋盘可见的单位可以接着查看。
    const visibleUnit = !firstSnapshot && !state.winner && selection.kind === 'unit'
      ? selectedUnit(viewNow().state)
      : undefined;
    if (visibleUnit && boardIdOf(visibleUnit) === activeBoardId) {
      clearSelectionActions();
      if (myTurn() || watching()) refreshSelection();
    } else {
      clearSelection();
    }
  } else {
    clearCombatPreview();
    boardOperation.combatInspectMode = false;
    refreshSelection();
  }
  recordActionOutcome(before, action ? { action, actor: seat.seat, feedbackBefore, combatDefeats: snapshot.combatDefeats } : undefined);
  hasRealSave = true;
  persistMatch(firstSnapshot || before.turn !== state.turn || state.winner ? 'immediate' : 'queued', seat);
  if (firstSnapshot) renderWithCamera(seat.spectator ? null : loadMatchCamera(state));
  else if (draftInProgress(before) && !draftInProgress(state)) afterDraft();
  else render();
}

// ---------- 房间聊天 ----------

const roomChat = createRoomChat({
  getRoom: () => room,
  // 上帝模式没有"我" → 退到当前行动方（聊天是房间功能，上帝模式用不到，但别炸）
  getSpeakerName: () => state.players[me() ?? state.current].name,
  watching,
  isReadingRoom: () => roomPolling.isReading,
  pollRoom,
  scheduleRoomPoll,
}, pageSignal);

// ---------- 交接遮罩 ----------

function openHandoff(): void {
  closeHandoff();
  handoffOpen = true;
  const nextPlayer = state.current;
  // 徽章配色跟着席位走：A/B 是老配色，C/D 是多人局新加的
  const side = nextPlayer.toLowerCase();
  const name = state.players[nextPlayer].name;
  const gold = state.players[nextPlayer].gold;
  // 三人四人局里"对方"不是一个东西：剩下几家都可能是下一个拿设备的人
  const rivals = seatsOf(state).filter((p) => p !== nextPlayer).length;

  const el = document.createElement('div');
  el.className = 'handoff';
  el.id = 'handoff';
  el.innerHTML = `
    <div class="handoff-card">
      <div class="handoff-badge ${side}">轮到 ${name}</div>
      <h2>把设备交给下一位</h2>
      <p>当前金币 ${gold}。点开始之后，屏幕上只会显示你视野内的${
        rivals > 1 ? '别家单位（另外几家都算别人）' : '对方单位'
      }。<br />其余看不见的单位会以虚框标记在最后已知的位置。</p>
      <button class="btn btn-primary btn-block" data-act="handoff-start">我是 ${name}，开始行动</button>
    </div>
  `;
  appEl.appendChild(el);
}

function closeHandoff(): void {
  handoffOpen = false;
  document.getElementById('handoff')?.remove();
}

// ---------- 事件 ----------

// ---------- 拖动看地图 ----------
//
// 放大之后只有滚动条，用鼠标得去够右下角那条细缝，很难受；
// 手机沿用浏览器的触控滚动，鼠标在超过拖动阈值后才捕获指针。
//
// 关键一步是"拖动过就别再算点击"：不然松开的地方正好压着一个格子，
// 会顺带把选中的单位走过去——拖一次地图走一步棋，谁都不敢拖。
let panning = false;
let panMoved = false;
let panFrom = { id: 0, x: 0, y: 0, left: 0, top: 0 };
let suppressClick = false;
/**
 * 拖动结束后，"吞掉下一次点击"这个开关的有效期。
 *
 * 它只该吃掉**这次拖动**甩出来的那一下 click。以前没有任何期限，
 * 于是拖完松手若没换来一个点击（触点被系统手势吃掉、在窗口外松手、
 * 触摸被浏览器 `pointercancel` 掐断），这个标记就一直挂着，
 * 把后面第一次真正的点格子吃掉——表现就是"放大之后，有时候点格子没反应"。
 */
let suppressTimer = 0;

boardScrollEl.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  // 新手势开始时清掉上一轮拖动遗留的点击抑制。
  suppressClick = false;
  if (boardViewport.zoom <= 1 || e.pointerType === 'touch') return;
  panning = true;
  panMoved = false;
  panFrom = { id: e.pointerId, x: e.clientX, y: e.clientY, left: boardScrollEl.scrollLeft, top: boardScrollEl.scrollTop };
  /*
   * 这里**不抓指针**。
   *
   * 指针捕获除了改写 pointer 事件的目标，还会把随后的鼠标事件（mouseup）和
   * 由它派生的 `click` 一起改到捕获元素上。而这段代码以前是无条件捕获的——
   * 于是一放大，每一次普通点击的 target 都变成了 `.board-scroll` 本身，
   * `closest('[data-x]')` 当然找不到格子，整张地图**点不动了**。
   * 浏览器实测（Edge/Chromium，2× 档）：点在任何一格上，click 的 target 都是
   * `board-scroll`；缩回 1× 立刻恢复正常——这就是"放大之后点击失效"。
   *
   * 现在改成"手真的开始拖了才抓"（见 pointermove）。单纯点一下不碰捕获，
   * 事件目标照旧是那一格。
   */
  boardScrollEl.classList.add('dragging');
});

boardScrollEl.addEventListener('pointermove', (e) => {
  if (!panning || e.pointerId !== panFrom.id) return;
  const dx = e.clientX - panFrom.x;
  const dy = e.clientY - panFrom.y;
  if (!panMoved && Math.abs(dx) + Math.abs(dy) < 6) return;
  if (!panMoved) {
    panMoved = true;
    // 这一步才算"拖"，此时才抓指针：手指/鼠标滑出视口也还能继续拖。
    // 抓在 pointerup 之前就释放（见 endPan），不会影响那之后派生的 click。
    try {
      boardScrollEl.setPointerCapture?.(e.pointerId);
    } catch {
      // 指针已失效时仍可在滚动区内拖动，避免整次平移被异常中断。
    }
  }
  boardScrollEl.scrollLeft = panFrom.left - dx;
  boardScrollEl.scrollTop = panFrom.top - dy;
  e.preventDefault();
});

const endPan = (e: PointerEvent): void => {
  if (!panning || e.pointerId !== panFrom.id) return;
  panning = false;
  boardScrollEl.classList.remove('dragging');
  // 松手就把捕获还回去：留着的话，这一下 pointerup 之后派生的 click
  // 仍会被改到 .board-scroll 上，拖动尾巴那次点击就会落到别的地方
  if (boardScrollEl.hasPointerCapture?.(e.pointerId)) {
    boardScrollEl.releasePointerCapture(e.pointerId);
  }
  if (panMoved) {
    suppressClick = true;
    // 400ms 够覆盖"松手→click"这一小段；再长就是在冤枉下一次点击了
    window.clearTimeout(suppressTimer);
    suppressTimer = window.setTimeout(() => {
      suppressClick = false;
    }, 400);
  }
};
boardScrollEl.addEventListener('pointerup', endPan);
boardScrollEl.addEventListener('pointercancel', endPan);
boardScrollEl.addEventListener('pointerleave', (e) => {
  /*
   * 已经抓住指针了就别再因为"离开元素边界"收工。
   *
   * 抓指针的意思正是"拖出这块地方也还算数"——横向拖到视口边上再往外，
   * 边界事件一响就把拖动掐了，手感就是"拖到一半突然卡住"。
   * 没抓住（比如这一下根本没拖起来）才按老规矩收。
   */
  if (boardScrollEl.hasPointerCapture?.(e.pointerId)) return;
  endPan(e);
});

bindBoardScrollControls({
  boardEl,
  boardScrollEl,
  getBoardZoom: () => boardViewport.zoom,
  nextWheelZoom,
  setZoom,
}, pageSignal);

/*
 * 笔刷拖动：按下起笔、移动补格、松开提交。
 *
 * 挂在 `boardEl`（`#board`，一个长期存在的节点）而不是格子上：棋盘每帧都在重建
 * 子节点，监听器挂在格子上，第一次重绘之后就没了。指针捕获也抓在这个节点上，
 * 所以整根拖动的 pointermove 都会回到这里，哪怕手已经划到棋盘外面。
 */
boardEl.addEventListener('pointerdown', (e) => {
  godStrokeBegin(e as PointerEvent);
});
boardEl.addEventListener('pointermove', (e) => {
  // 框选时 `godStroke` 是空的（那一笔没落），所以两个都要判
  if (!godStroke && !godMarquee) return;
  godStrokeMove(e as PointerEvent);
});
boardEl.addEventListener('pointerup', (e) => {
  if (!godStroke && !godMarquee) return;
  godStrokeEnd(e as PointerEvent);
});
boardEl.addEventListener('pointercancel', (e) => {
  // 系统把手势抢走了（来电、切后台）。已经画上去的东西**留着**：
  // 玩家看得见它，回滚等于把他刚画的抹掉，比"提前提交"更没道理。
  if (!godStroke && !godMarquee) return;
  godStrokeEnd(e as PointerEvent);
});

// 悬停看详情：选卡时判断禁不禁、造兵之前判断这个工兵能盖什么，都靠这一套
bindHoverTips();

appEl.addEventListener('click', (e) => {
  const target = e.target as HTMLElement | null;
  if (!target) return;

  // 上一次操作是"拖地图"：这一下 click 是拖动的尾巴，不是点格子。
  // **只吞落在棋盘上的那一下**：缩放条和顶栏按钮不在 .board 里面，
  // 拖着地图松手时正好压在"缩小"上，要是连它一起吞掉，按键看着就是失灵的
  // ——"放大了点缩小没反应"有一部分就是这么来的。
  if (suppressClick) {
    suppressClick = false;
    if (target.closest('.board')) return;
  }

  const draftAct = target.closest<HTMLElement>('[data-draft-act]');
  if (draftAct?.dataset.draftAct) {
    onDraftCommand(draftAct.dataset.draftAct);
    return;
  }

  const draftCard = target.closest<HTMLElement>('[data-draft]');
  if (draftCard?.dataset.draft) {
    onDraftClick(draftCard.dataset.draft);
    return;
  }

  const actionEl = target.closest<HTMLElement>('[data-act]');
  if (actionEl?.dataset.act) {
    handleAction(actionEl.dataset.act, actionEl);
    return;
  }

  if (target.closest('.board')) onBoardClick(e);
});

/**
 * 顶栏放不下时横向滚动。
 *
 * 光有滚动条还不够：鼠标竖轮在横向容器上是不会滚的，
 * 得有人把 deltaY 翻译成 scrollLeft，否则"滚轮"这个动作在预览面板里完全没反应。
 */
topbarEl.addEventListener(
  'wheel',
  (e) => {
    if (topbarEl.scrollWidth <= topbarEl.clientWidth + 1) return;
    if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return; // 已经是横向手势，交给浏览器
    e.preventDefault();
    topbarEl.scrollLeft += e.deltaY;
  },
  { passive: false },
);

topbarEl.addEventListener('scroll', () => syncTopbarScroll(), { passive: true });

/*
 * 棋盘视图 chip 的悬停：进来看一眼、移开就收。
 *
 * 用**委托**而不是逐个绑：chip 是每局重建一次的（扩展列表变了才重建），
 * 绑在节点上的监听会跟着旧节点一起丢。挂在顶栏上，重建多少次都还在。
 */
topbarEl.addEventListener('mouseover', (e) => {
  const chip = (e.target as Element | null)?.closest?.('.view-chip') as HTMLElement | null;
  if (!chip) return;
  const id = chip.dataset.id ?? null;
  if (!id || boardViewHover === id) return;
  boardViewHover = id;
  render();
});

topbarEl.addEventListener('mouseout', (e) => {
  const chip = (e.target as Element | null)?.closest?.('.view-chip') as HTMLElement | null;
  if (!chip) return;
  // 在 chip 内部移动（换到子节点）不算离开
  const to = (e as MouseEvent).relatedTarget as Node | null;
  if (to && chip.contains(to)) return;
  if (boardViewHover === null) return;
  boardViewHover = null;
  render();
});

/**
 * 产兵搜索框。
 *
 * 重绘会换掉整个 input 元素，所以敲字之后必须把焦点还回去。
 *
 * 但**输入法组字期间绝对不许重绘**——这是 "chuan船" 变成一串乱码的根源：
 * 中文输入时 input 元素正身处分词状态，浏览器把这段状态挂在那个 DOM 节点上。
 * 我们在 composition 中途把它整个换掉，浏览器只好把缓冲的按键重新投递进
 * 新元素，于是已经上屏的 "chuan" 又被敲了一遍，最终提交出 "chuanchuan船"。
 * 所以组字期间只记字、不重绘；`compositionend` 一到再统一重画一次。
 *
 * 这也意味着组字期间列表不跟着筛——反正那时候框里是拼音，筛了也没有意义。
 * 英文/数字输入没有 composition 事件，仍然是逐字实时过滤。
 */
/**
 * 带搜索框的地方（产兵面板、上帝的兵种货架）。
 *
 * 这份逻辑**必须只有一份**：它里面那几条全是从"输入法把字打成乱码"里换来的，
 * 复制一遍就等于把同一个 bug 复制一遍。两个搜索框共用同一个 input 元素生命周期。
 */
const SEARCH_ACTS: ReadonlySet<string> = new Set(['recruit-search', 'god-search', 'action-search', 'god-field-search', 'god-item-search', 'god-ability-search', 'field-search']);

const isSearchInput = (el: EventTarget | null): el is HTMLInputElement =>
  el instanceof HTMLInputElement && SEARCH_ACTS.has(el.dataset.act ?? '');

/** 输入法正在组字（分词的临时状态挂在这个 input 节点上，不能动它） */
let searchComposing = false;

/**
 * 重绘侧栏并把焦点、光标还回搜索框。
 *
 * 2026-12-14 G4 起货架也是 `renderPanel` 的一支（`godTab === 'shelf'` 时
 * panelContent 画的是货架），所以这里不分了——都走 renderPanel。
 * 光标一律落在**末尾**——这两个框都是"边打边筛"，没有人在中间插入。
 */
function repaintSearchPanel(act: string): void {
  keepSideScroll(() => renderPanel(sideEl, panelInput(undefined, choosingEgg() ? eggPlacement(state) : undefined), footerEl));

  const again = sideEl.querySelector<HTMLInputElement>(`[data-act="${act}"]`);
  if (!again) return;
  again.focus({ preventScroll: true });
  const end = again.value.length;
  try {
    again.setSelectionRange(end, end);
  } catch {
    // type=search 在某些内核上不支持选区，光标在末尾也无所谓
  }
}

/** 把输入框里的字写回它对应的那份状态（产兵面板和货架各存一份） */
function applySearchQuery(act: string, value: string): void {
  if (act === 'god-search') godQuery = value;
  else if (act === 'god-field-search') godFieldQuery = value;
  else if (act === 'god-item-search') godItemQuery = value;
  else if (act === 'god-ability-search') godAbilityQuery = value;
  else if (act === 'field-search') fieldSearchQuery = value;
  else if (act === 'action-search') actionQuery = value;
  else recruitQuery = value;
}

/** 会改棋盘高亮的搜索框（输入时除了重绘面板还要重画棋盘） */
const BOARD_SEARCH_ACTS: ReadonlySet<string> = new Set([
  'god-field-search', 'god-item-search', 'god-ability-search', 'field-search',
]);

/*
 * 2027-01-01 用户：搜索框打完字一直在焦点上，按 WASD 就变成输入拼音。
 * **回车 = 释放键盘**：输入框失焦，键盘交还给棋盘（WASD 平移、快捷键都能用）；
 * 搜索词和棋盘高亮保留，鼠标点别处也不会把它弄丢。
 */
appEl.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.isComposing) return;
  const el = e.target as HTMLInputElement | null;
  if (!el || !isSearchInput(el)) return;
  e.preventDefault();
  el.blur();
});

appEl.addEventListener('compositionstart', (e) => {
  if (isSearchInput(e.target)) searchComposing = true;
});

appEl.addEventListener('compositionend', (e) => {
  if (!isSearchInput(e.target)) return;
  searchComposing = false;
  const act = e.target.dataset.act ?? '';
  applySearchQuery(act, e.target.value);
  repaintSearchPanel(act);
  /* 场上搜索/物品搜索会改棋盘上的框：要连棋盘一起重画（2026-12-24） */
  if (BOARD_SEARCH_ACTS.has(act)) render();
});

appEl.addEventListener('input', (e) => {
  const el = e.target as HTMLInputElement | null;
  if (!isSearchInput(el)) return;
  const act = el.dataset.act ?? '';
  applySearchQuery(act, el.value);

  // 组字中（包括没拿到 composition 事件、只在 input 上标了 isComposing 的内核）
  if (searchComposing || (e as InputEvent).isComposing === true) return;

  repaintSearchPanel(act);
  /* 场上搜索/物品搜索会改棋盘上的框：要连棋盘一起重画（2026-12-24） */
  if (BOARD_SEARCH_ACTS.has(act)) render();
});

/**
 * 快捷模式：空格 = 结束回合。
 *
 * 为什么单独挂在 window 上而不是 appEl：焦点可能在任何地方（刚点完棋盘、
 * 刚切完时代 chip），而"结束回合"是个全局动作。挂了三个守卫：
 *
 *   1. 正在输入时绝不抢（搜索框、聊天、改名框）——空格在那里是"打一个空格"；
 *   2. 焦点在按钮上时也不抢——空格本来是"激活这个按钮"，抢了就成了
 *      "想按 A 结果结束了回合"；
 *   3. 按住不放（e.repeat）只认第一下，否则连发会把好几个回合一起交出去。
 */
/*
 * 星图开着时，Esc 先关它。
 *
 * 这条必须**排在复盘那条前面**：复盘里也能开星图，而 Esc 在那边是"退出复盘"。
 * 玩家的心理顺序是"先退一层"——按一次 Esc 直接把这局复盘关掉会很突兀。
 * 用 `stopImmediatePropagation` 而不是 `stopPropagation`：两个监听都挂在 window 上，
 * 后者拦不住同级的其他监听器。
 */
window.addEventListener('keydown', (e) => {
  if (!starOpen || e.key !== 'Escape') return;
  e.preventDefault();
  e.stopImmediatePropagation();
  starOpen = false;
  starSel = null;
  render();
});

window.addEventListener('keydown', (e) => {
  if (isRecordingKeybinding()) return;
  // 复盘里空格归复盘（播放/暂停）：这里再拦一道，否则放一段沙盒回放时空格会被
  // 这条抢去当"结束回合"——它 dispatch 不进去（闸门拦着），但 preventDefault 已经执行了。
  if (replay) return;
  if (e.repeat) return;
  const t = e.target as HTMLElement | null;
  const typing = !!(
    t &&
    (t instanceof HTMLInputElement ||
      t instanceof HTMLTextAreaElement ||
      t instanceof HTMLSelectElement ||
      t.isContentEditable)
  );
  if (typing) return;

  // 自定义「结束当前回合」快捷键（默认未绑定；玩家主动设定后在普通对局与上帝模式均可一键结束回合）
  const endTurnBinding = getKeybinding('endTurn');
  if (endTurnBinding && matchesShortcut(e, 'endTurn')) {
    const isPlainSpace = endTurnBinding.code === 'Space' && !endTurnBinding.ctrl && !endTurnBinding.alt && !endTurnBinding.shift;
    if (isPlainSpace && t instanceof HTMLButtonElement) return;
    if (document.querySelector('.modal-mask, .title-screen, .bc-mask, .draft-mask:not([hidden])')) return;
    if (state.winner) return;
    if (state.config.godMode === true) {
      if (godRunning || godPassing || !godMyTurn()) return;
    } else if (watching() || !myTurn() || state.config.commanderMode) {
      return;
    }
    e.preventDefault();
    dispatch({ type: 'END_TURN' });
    return;
  }

  // 上帝模式「快捷模式」：未另绑结束回合键时仍保持按空格结束回合
  if (!godQuick || state.config.godMode !== true) return;
  if (godRunning || godPassing) return;
  if (e.key !== ' ' && e.code !== 'Space') return;
  if (t instanceof HTMLButtonElement) return;
  if (!godMyTurn() || state.winner) return;
  e.preventDefault();
  dispatch({ type: 'END_TURN' });
}, { signal: pageSignal });

const pickReplayFile = bindReplayFileInput({
  appEl,
  enterReplay,
  inRoom: () => room !== null,
}, pageSignal);

bindReplayShortcuts({
  getReplay: () => replay,
  replayStepBy: replayPlayback.replayStepBy,
  replayTogglePlay: replayPlayback.replayTogglePlay,
  exitReplay,
}, pageSignal);

/*
 * 新对局快捷键：Alt + N（设置里写着，见 `settingsHtml`）。
 *
 * 为什么不用单键 N：棋盘上没有任何地方提示"按 N"，误触的代价是丢掉当前这一局
 * 的设置面板——虽然还要在面板里确认，但一个无提示的单键太容易在输入法、
 * 快捷回复这些场景里被按下。Alt + N 不撞浏览器的新建窗口（那是 Ctrl + N，
 * 拦不住也不该拦），也不撞已有的键位（空格 = 上帝模式结束回合，←→ = 复盘逐帧）。
 *
 * 守卫沿用空格那条：输入中不抢；按住不放只认第一下（否则按住 N 会连开面板）。
 *
 * 弹窗规则：**已经有一层弹窗时不开**——首页、规则书、联机面板都盖在棋盘上，
 * 再叠一层开局面板，关的时候要关两次，而且下面那层的状态是旧的。
 * 设置面板是唯一例外：那颗「新对局」按钮本来就在里面，按快捷键等于点它。
 */
window.addEventListener('keydown', (e) => {
  if (!matchesShortcut(e, 'newMatch')) return;
  if (document.querySelector('.bc-mask')) return;
  if (e.repeat) return;
  const t = e.target as HTMLElement | null;
  if (t && (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || t.isContentEditable)) return;
  const openMask = document.querySelector('.modal-mask');
  if (openMask) {
    if (openMask !== settingsDialog?.mask) return;
    closeSettings();
  }
  e.preventDefault();
  handleAction('new-match', document.body);
}, { signal: pageSignal });

replayPlayback.bindReplaySlider(replayEl);

boardEl.addEventListener('pointerdown', (event) => {
  touchCombatInput = isCombatTouchPointer(event);
});

function previewHoveredCombat(event: MouseEvent, coords: ReturnType<typeof coordsFromEvent>): void {
  const unitId = selectedUnitId();
  if (touchCombatInput || boardOperation.combatAim?.pinned || !unitId || !myTurn() || watching() || replay ||
    state.config.commanderMode || godMode() || starOpen || boardOperation.pendingSkill || boardOperation.buildPlan ||
    boardOperation.spawnPlan || boardOperation.loadPlan || boardOperation.unloadPlan || boardOperation.forceMode === 'move') return;
  if (targets.length && activeBoardId === EARTH && (boardOperation.forceMode === 'attack' || !event.altKey) &&
    !state.pendingEgg && !boardOperation.pendingDevice) {
    coords = coordsFromEvent(event, targets);
  }
  if (!coords) return;
  const known = viewNow();
  const hoverCell = idxOn(known.state, activeBoardId, coords.x, coords.y);
  const walkBridgeOnly =
    activeBoardId === EARTH &&
    !event.shiftKey &&
    boardOperation.forceMode !== 'attack' &&
    reach.includes(hoverCell);
  const directId = coords.targetUnitId ?? (event.target as HTMLElement).closest<HTMLElement>('.unit')?.dataset.id;
  const target = coords.cityId ? undefined :
    (known.state.units.find((unit) => unit.id === directId && targets.includes(unit.id) &&
      (!walkBridgeOnly || !isBridgeDef(utype(known.state, unit.type)))) ??
      known.state.units.find((unit) => targets.includes(unit.id) && boardIdOf(unit) === activeBoardId &&
        coversTile(known.state, unit, coords.x, coords.y) &&
        (!walkBridgeOnly || !isBridgeDef(utype(known.state, unit.type)))));
  const attacker = selectedUnit(known.state);
  const city = attacker && known.state.cities.find((entry) => siege.includes(entry.id) && boardIdOf(entry) === activeBoardId &&
    (coords.cityId ? entry.id === coords.cityId : coversTile(known.state, entry, coords.x, coords.y)));
  const action: CombatAction | null = target
    ? { type: 'ATTACK', unitId, targetId: target.id, x: coords.x, y: coords.y }
    : city && attacker ? cityAttackAt(known.state, attacker, city, coords) : null;
  if (action) showCombatPreview(action, false);
  else clearCombatPreview();
}
boardRotation.bindAngleOrbit(pageSignal);

// 右键单击（未拖转视角时）：只读查看/切换选中，不触发移动或攻击，方便随时点开可达格上的友军建筑或同格单位
boardEl.addEventListener('contextmenu', (e) => {
  if (handoffOpen || replay || boardRotation.orbiting || boardRotation.justRightOrbited) return;
  if (state.config.godMode === true && godBrush.kind !== 'none') return;
  if (boardOperation.pendingSkill || boardOperation.pendingDevice || boardOperation.buildPlan ||
      boardOperation.spawnPlan || boardOperation.loadPlan || boardOperation.unloadPlan) return;
  const coords = coordsFromEvent(e);
  if (!coords) return;
  e.preventDefault();
  if (activeBoardId !== EARTH) {
    const board = boardOf(state, activeBoardId);
    if (coords.x < 0 || coords.y < 0 || coords.x >= board.w || coords.y >= board.h) return;
    const here = state.units.filter((u) => boardIdOf(u) === activeBoardId && coversTile(state, u, coords.x, coords.y));
    const pick = here.filter((u) => state.unitTypes[u.type]?.category !== 'building').at(-1) ?? here.at(-1);
    selection = pick ? { kind: 'unit', id: pick.id } : { kind: 'tile', x: coords.x, y: coords.y };
    aimTiles = [];
    skillThreatTiles = [];
    refreshSelection();
    render();
    return;
  }
  inspectAt(coords);
}, { signal: pageSignal });

boardEl.addEventListener('mouseover', (event) => {
  if (!boardEl.classList.contains('has-board-canvas')) previewHoveredCombat(event, coordsFromEvent(event));
});
boardEl.addEventListener('mousemove', (event) => {
  if (!boardEl.classList.contains('has-board-canvas')) return;
  if (boardRotation.orbiting) return;
  const coords = coordsFromEvent(event);
  setAngledBoardHover(boardEl, coords);
  previewHoveredCombat(event, coords);
  // 选点技能在斜俯视画布上同样实时预览落点
  const pending = boardOperation.pendingSkill;
  if (pending && pending.targeting === 'point' && coords) {
    const key = `${coords.x},${coords.y}`;
    if (key !== boardOperation.skillAimKey) {
      const caster = state.units.find((u) => u.id === pending.unitId);
      const previewer = skillDeclOf(pending.skillId)?.preview;
      if (caster && previewer) {
        boardOperation.skillAimKey = key;
        skillThreatTiles = previewer({
          state,
          board: boardIdOf(caster),
          self: caster,
          target: { x: coords.x, y: coords.y },
        });
        render();
      }
    }
  }
});

boardWrapEl.addEventListener('mouseleave', () => {
  setAngledBoardHover(boardEl, null);
  if (!boardOperation.combatAim?.pinned) clearCombatPreview();
});

function syncShortcutHints(): void {
  const focusBoardKey = getKeybinding('focusBoard') ? formatShortcut('focusBoard') : null;
  const focusPanelKey = getKeybinding('focusPanel') ? formatShortcut('focusPanel') : null;
  const boardParts = [
    '棋盘',
    focusBoardKey ? `${focusBoardKey} 定位` : null,
    '方向键选格',
    '回车确认',
    focusPanelKey ? `${focusPanelKey} 前往操作区` : null,
  ].filter(Boolean);
  boardEl.setAttribute('aria-label', boardParts.join('，'));
  const ariaKeys = [focusBoardKey, focusPanelKey].filter(Boolean).join(' ');
  if (ariaKeys) boardEl.setAttribute('aria-keyshortcuts', ariaKeys);
  else boardEl.removeAttribute('aria-keyshortcuts');

  const undoBtn = battleStatusEl.querySelector<HTMLButtonElement>('[data-ref="battle-undo"]');
  if (undoBtn) {
    const undoKey = getKeybinding('undo') ? `（${formatShortcut('undo')}）` : '';
    undoBtn.title = `撤回一步，仅本回合${undoKey}`;
  }
}
syncShortcutHints();
const unsubMainKeybindings = subscribeKeybindings(() => {
  syncShortcutHints();
  invalidatePanel(sideEl);
  render();
});
pageSignal.addEventListener('abort', () => unsubMainKeybindings(), { once: true });

window.addEventListener('keydown', (event) => {
  if (event.defaultPrevented || isRecordingKeybinding() || document.querySelector('.bc-mask')) return;
  if (boardKeys.handle(event)) {
    event.preventDefault();
    return;
  }
  const t = event.target as HTMLElement | null;
  const typing = !!(t && (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || t.isContentEditable));
  if (matchesShortcut(event, 'openManual')) {
    const manualCode = getKeybinding('openManual')?.code ?? '';
    const isFnKey = /^F([1-9]|1[0-2])$/.test(manualCode);
    if (!typing || isFnKey) {
      event.preventDefault();
      const existing = document.querySelector('.wiki-mask');
      if (existing) existing.remove();
      else openManualFlow();
      return;
    }
  }
  const hasOverlay = !!document.querySelector('.modal-mask, .title-screen, .draft-mask:not([hidden])');
  if (!hasOverlay && !typing) {
    const isPrevIdle = matchesShortcut(event, 'prevIdle');
    const isNextIdle = !isPrevIdle && matchesShortcut(event, 'nextIdle');
    if (isPrevIdle || isNextIdle) {
      if (boardKeys.navigating || tutorial.tutorialOn()) return;
      if (!commandRoster()?.list(unitOrders.filter).length) return;
      event.preventDefault();
      focusNextIdleUnit(isPrevIdle ? -1 : 1);
      return;
    }
    if (matchesShortcut(event, 'undo')) {
      if (!replay && !watching() && !state.winner && state.config.godMode !== true && myTurn() && undoStack.length > 0) {
        event.preventDefault();
        undoLast();
        return;
      }
    }
    if (matchesShortcut(event, 'centerCamera')) {
      event.preventDefault();
      focusCameraOnSelectionOrCapital();
      return;
    }
    if (matchesShortcut(event, 'toggleMinimap') && tacticalMinimap.isVisible()) {
      event.preventDefault();
      tacticalMinimap.toggle();
      playSfx('ui-panel');
      return;
    }
  }
  if (event.key !== 'Escape' || document.querySelector('.modal-mask, .title-screen')) return;
  if (!boardOperation.combatAim && !boardOperation.combatInspectMode) return;
  clearCombatPreview();
  boardOperation.combatInspectMode = false;
  render();
}, { signal: pageSignal });

// 悬停可移动格时加深高亮
boardEl.addEventListener('mouseover', (e) => {
  const target = e.target as HTMLElement | null;
  const tile = target?.closest<HTMLElement>('.tile.reach');
  if (!tile) return;
  const x = Number(tile.dataset.x);
  const y = Number(tile.dataset.y);
  if (reach.includes(idxOn(state, EARTH, x, y))) tile.classList.add('reach-hover');
});

boardEl.addEventListener('mouseout', (e) => {
  const target = e.target as HTMLElement | null;
  target?.closest<HTMLElement>('.tile.reach')?.classList.remove('reach-hover');
});

/**
 * 全图选点技能的落点预览（传送阵「挪移」）。
 *
 * 这类技能没有逐格高亮（见 render 里的 `aim-point`），所以改成"鼠标停在哪，
 * 就预览那一格作为落点会把谁挪到哪"。只在 `pendingSkill` 且
 * `targeting === 'point'` 时工作，其它时候这两个监听什么都不做。
 *
 * 换格才重算：同一格里 mousemove 会连发几十次，没必要每次都跑一遍预览再重绘。
 */
boardEl.addEventListener('mouseover', (e) => {
  const pending = boardOperation.pendingSkill;
  if (!pending || pending.targeting !== 'point') return;
  const tile = (e.target as HTMLElement | null)?.closest<HTMLElement>('.tile');
  if (!tile) return;
  const x = Number(tile.dataset.x);
  const y = Number(tile.dataset.y);
  const key = `${x},${y}`;
  if (key === boardOperation.skillAimKey) return;

  const caster = state.units.find((u) => u.id === pending.unitId);
  const previewer = skillDeclOf(pending.skillId)?.preview;
  if (!caster || !previewer) return;
  boardOperation.skillAimKey = key;
  skillThreatTiles = previewer({ state, board: boardIdOf(caster), self: caster, target: { x, y } });
  render();
});

boardEl.addEventListener('mouseout', (e) => {
  if (!boardOperation.pendingSkill || boardOperation.pendingSkill.targeting !== 'point') return;
  // 在格子之间移动不算离开棋盘：relatedTarget 还在棋盘里，预览就该留着
  const to = (e as MouseEvent).relatedTarget as Node | null;
  if (to && boardEl.contains(to)) return;
  // 离开棋盘不清空，而是退回"基础范围"（落点=自己）。技能还端着，
  // 射程就该一直看得见——清空会让人误以为技能已经取消了。
  const caster = state.units.find((u) => u.id === boardOperation.pendingSkill!.unitId);
  const previewer = skillDeclOf(boardOperation.pendingSkill.skillId)?.preview;
  boardOperation.skillAimKey = '';
  skillThreatTiles =
    caster && previewer
      ? previewer({
          state,
          board: boardIdOf(caster),
          self: caster,
          target: { x: caster.x, y: caster.y },
        })
      : [];
  render();
});

let resizeTimer = 0;
window.addEventListener('resize', () => {
  window.clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => render(), 120);
}, { signal: pageSignal });

// 尺寸变化走观察者，不必每帧去量（见 watchBoardResize）
watchBoardResize(pageSignal);

// ---------- 启动 ----------

/**
 * 先尝试"修"存档，而不是直接扔掉。
 *
 * 兵种表是跟着存档一起存快照的，版本一换就可能对不上：存档里记着某个兵种 id，
 * 而这一版的兵种表里已经没有它了。`utype` 碰到这种 id 会 throw，`render()`
 * 又在启动时逐个棋子查兵种——于是一条脏数据就能让整页白屏。
 *
 * 但为了一条脏数据丢掉人家打了一半的局，代价太大了。所以先把它摘掉：
 * 棋盘上少一个兵，棋还能接着下。返回摘掉了几个，好让人知道发生了什么。
 */
function repairLoadedState(): number {
  const dropped: string[] = [];
  state.units = state.units.filter((u) => {
    if (state.unitTypes[u.type]) return true;
    dropped.push(`${u.id}:${u.type}`);
    return false;
  });

  if (dropped.length > 0) {
    console.warn('[时代与回旋镖] 存档里有本版不认识的单位，已移除', dropped);
  }
  return dropped.length;
}

/**
 * 存档读不动了：先把它挪到一边（留证据），再开一局新的把人放进去。
 *
 * 宁可丢掉一局，也不能让人卡在进不去的白屏上——前者是可惜，后者是断绝。
 */
function recoverFromBadSave(err: unknown): void {
  console.error('[时代与回旋镖] 存档读不动了', err);
  const fromRoom = room !== null;
  try {
    let backedUp = false;
    if (fromRoom) detachRoom();
    else {
      backedUp = backupMatch();
      clearMatch();
    }
    replaceMatchState((fromRoom ? loadMatch() : null) ?? createMatch(DEFAULT_CONFIG, randomSeed(), loadCustomUnits()));
    refreshMemory(state);
    if (!fromRoom) persistMatch();
    render();
    if (fromRoom) toast('房间存档读取失败，已返回本机对局');
    else toast(backedUp ? '存档读取失败，已备份并新开一局' : '存档读取失败，已新开一局');
  } catch (err2) {
    fatalBanner(err2, '恢复对局失败');
  }
}

// 运行期兜底：别让一次未捕获的异常变成一个没有任何信息的白屏
window.addEventListener('error', (e) => {
  if (e.error) fatalBanner(e.error, '运行时出错');
});

/*
 * 启动自愈：单人局里"自己那一席被托管"（2026-11-18）。
 *
 * 几乎是误触：点一次托管跳过自己回合，之后存档里就一直是 true，
 * 下次进来发现"怎么点都不动"，还会被误当成"联机坏了"。
 * 房间里不碰（那边有坐席/观战的独立逻辑），观战也不碰。
 */
function dropStaleSelfControl(): void {
  if (room || spectating()) return;
  // 上帝模式 spectating() 为 true 已经早退；这里 null 只是类型兜底
  const seat = me();
  if (!seat) return;
  const my = state.aiControl?.[seat];
  if (my !== true || state.aiAutoTurns?.[seat]) return;
  const next = { ...(state.aiControl ?? {}) };
  delete next[seat];
  state.aiControl = Object.keys(next).length > 0 ? next : undefined;
  invalidateAiRun();
  persistMatch();
  toast('已收回你的托管：这一局由你自己操作');
}

let resuming = false;
try {
  /*
   * 存档读不开时（版本太老/格式认不出），`loadMatch` 会留一份备份并派发这个事件。
   * **必须有人接**：只写日志的话玩家什么也看不到，只会觉得"我的局消失了"。
   * 挂在这里而不是 `save.ts` 里直接 toast，是因为存档层不该依赖界面。
   */
  if (typeof window !== 'undefined') {
    window.addEventListener('warchess:save-unreadable', (e) => {
      const detail = (e as CustomEvent<{ kept: boolean; msg: string }>).detail;
      toast(detail?.msg ?? '上一局存档版本不兼容，已自动保留备份。');
    });
  }
  // 先看看上次是不是在某个房间里：是的话要先把存档作用域切过去，再读草稿
  resuming = resumeRoom();

  /*
   * 存档版本对不上就不再"丢掉重开"了（2026-12-04，旧存档修改器）。
   *
   * 以前这里是 `if (state.version !== 4) { clearMatch(); 重开一局 }`——
   * 等于**每发一次版，玩家那一局就没了**。现在版本升级由
   * `core/save-migrate.ts` 的迁移链负责，读档那一刻已经升到最新的了；
   * 走不到"版本不对"的，只有"太老/认不出"，那时 `loadMatch` 会返回 null，
   * 下面自然就是新开一局——那种情况才该重开，而且不是因为我们改了版。
   */
  if (state.version !== CURRENT_VERSION) {
    // 真走到了这里说明有别的入口塞进来一份没迁移过的局面：报出来，别静默
    console.warn(`[存档] 局面版本 ${state.version} 不是当前版本 ${CURRENT_VERSION}，可能有入口绕过了读档收口`);
  }

  if (!resuming && state.lootOwner === 'A' && state.config.level) {
    const progress = readRogueProgress();
    if (progress?.run && matchesRaid(state, progress.run)) resumeRaid(progress, false);
  }
  const patched = resuming ? 0 : repairLoadedState();
  if (!resuming) refreshMemory(state);
  if (bootSave && !resuming) persistMatch();
  render();
  dropStaleSelfControl();
  if (patched > 0) {
    toast(`存档中 ${patched} 个不兼容单位已自动移除，其余数据正常加载`);
  }
} catch (err) {
  resuming = false;
  recoverFromBadSave(err);
}

// 双 AI 观战局，打开页面就该自己动起来
kickAiIfNeeded();

// 回到这个页面、或者切回这个标签页时，先问一句对面走完没有——
// 轮询是兜底，用户切回来那一下才是真正会被感知到的时机。
window.addEventListener('focus', () => void pollRoom(), { signal: pageSignal });
function saveBeforeLeavingPage(): void {
  flushMatchSave();
  rememberMatchCamera();
}

function disposePageControllers(): void {
  invalidateAiRun();
  resetCommanderRun();
  roomRequests.invalidate();
  window.clearTimeout(resizeTimer);
  pageControllers.abort();
}

window.addEventListener('pagehide', (event) => {
  saveBeforeLeavingPage();
  // 进入浏览器返回缓存时，后续可能恢复这一页。
  if (event.persisted === false) disposePageControllers();
}, { signal: pageSignal });
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') void pollRoom();
  else if (document.visibilityState === 'hidden') {
    roomPolling.clearRoomPollTimer();
    saveBeforeLeavingPage();
  }
}, { signal: pageSignal });

// 邀请链接 ?room=CODE：点开就直接入座，不用再填一遍代码
const invited = normalizeCode(new URLSearchParams(location.search).get('room') ?? '');
if (invited.length >= 4) {
  // 只摘掉 room 参数：sharecode 是站点本身的通行证，一起删掉页面就打不开了
  const clean = new URL(location.href);
  clean.searchParams.delete('room');
  clean.searchParams.delete('s');
  clean.searchParams.delete('t');
  window.history.replaceState(null, '', clean.toString());
  void enterRoomFromUrl(invited);
}

/*
 * 启动时核对一次"页面域名 vs 云端 endpoint"。
 *
 * 这两者必须完全一致：云服务对 Origin 做精确匹配，差一个字就是 403，
 * 而 SDK 会把 403 包成一个没有 code、没有 message 的错误，界面最终只能说
 * "网络不通，稍后再试"——2026-10-27 那次联机全挂就是这么被误判成网络问题的。
 *
 * 这里只写控制台，不弹窗：本机对局完全用不到云端，没必要为一个"以后可能
 * 用不到的能力"在开局挡一次路。真正要用的时候，联机面板顶上那条自检
 * 会把原因摆出来。
 */
// 启动收尾：读回来的存档可能开着"记录详细数据"，那就从现在这一回合接着记。
// 放在文件末尾是因为它要等 recorder 这些模块级变量都初始化完（TDZ）。
resetRecorder();

const drift = originMismatch();
if (drift) {
  console.error(
    `[联机] 云端配置和当前域名不一致：页面在 ${drift.actual}，` +
      `而 CLOUD_CONFIG.endpoint 是 ${drift.configured}。\n` +
      '联机（建房 / 进房 / 提交）一定会失败，并且会报成"网络不通"。\n' +
      '修法：把 src/net/cloud-config.ts 的 endpoint 和 publishableKey 换成这个应用当前下发的 publicConfig。',
  );
}

/*
 * 第一屏。
 *
 * 位置很重要：这一行必须在**启动流程的最末尾**——上面那一大段才是
 * "读存档 / 修存档 / 首次渲染 / 让 AI 跑起来"。我第一次把调用写进了
 * `applyRoom()`（那是以联机入房为入口的函数），于是正常打开页面根本走不到，
 * 表现就是"首页做完了但看不见"。教训：给"启动时的东西"找位置，要认
 * 模块末尾的初始化代码，而不是随便找一个 startRoomPolling 的邻居。
 *
 * 带邀请链接（?room=CODE）直接进房间，不让门面挡路；
 * 想看门面又不想清存档，就在地址后面加 ?home=1。
 */
const forceHome = new URLSearchParams(location.search).get('home') === '1';
/*
 * `?exam=` 时不弹首页：那个参数的用途就是"直接坐到题目前面"，
 * 再盖一张首页上去等于没生效（2026-11-23 用户报的第一版就是这样）。
 * `?home=1` 仍然压过它——想回门面随时能回。
 */
const bootLesson = parseTutorialLesson(new URLSearchParams(location.search).get('tutorial'));
if (!forceHome && invited.length < 4 && !examLevel && bootLesson) {
  startTutorial(bootLesson);
} else if (forceHome || (!resuming && invited.length < 4 && !examLevel)) showTitle();

/*
 * 审核台：`&admin=1` 打开（2026-11-16）。
 *
 * 沿用游戏页面的联机配置。仅在 URL 指定时加载审核界面。
 */
if (new URLSearchParams(location.search).has('admin')) {
  void import('./ui/admin-panel.ts').then(({ openAdminPanel }) => {
    if (!pageSignal.aborted) openAdminPanel({ onPlay: playtestLevel });
  }).catch(() => {
    if (!pageSignal.aborted) toast('审核台加载失败，请重试');
  });
}

/*
 * 测试服专属调试台（仅 `__APP_CHANNEL__ === 'beta'` 编译期保留）。
 * 正式服构建时 Vite 将 `__APP_CHANNEL__` 替换为 `"prod"`，Rollup 彻底剔除整个分支与异步分片。
 */
if (typeof __APP_CHANNEL__ === 'string' && __APP_CHANNEL__ === 'beta') {
  const seatForCheat = (): PlayerId => me() ?? state.current;
  const commitBetaMutation = (): void => {
    cachedView = null;
    refreshMemory(state);
    refreshSelection();
    boardViewport.markBoardDirty();
    if (!room) persistMatch();
    render();
  };
  const guardLocal = (): string | null => {
    if (room) return '联机房间内已禁止局内修改';
    if (replay) return '复盘模式下无法修改局面';
    return null;
  };

  const activeExtraResourceIds = (): Array<{ id: string; name: string }> => {
    const ids = new Set<string>();
    for (const exp of activeExpansions(state)) {
      for (const def of exp.resources ?? []) {
        if (def.id !== GOLD) ids.add(def.id);
      }
    }
    const p = state.players[seatForCheat()];
    for (const k of Object.keys(p?.res ?? {})) {
      if (k !== GOLD) ids.add(k);
    }
    for (const r of RESOURCES) {
      if (r.id !== GOLD && (p?.res?.[r.id] ?? 0) !== 0) ids.add(r.id);
    }
    return [...ids].map((id) => ({ id, name: resourceName(id) }));
  };

  registerMainBetaBridge({
    snapshot: () => {
      const seat = seatForCheat();
      const player = state.players[seat];
      const extraRes = activeExtraResourceIds().map((r) => ({
        id: r.id,
        name: r.name,
        value: player?.res?.[r.id] ?? 0,
      }));
      const sel = selectedUnit(state);
      const selDef = sel ? state.unitTypes[sel.type] : undefined;
      const ownCities = state.cities.filter((c) => c.owner === seat && !c.ruined);
      const ownCityMaxEra = ownCities.reduce((m, c) => Math.max(m, c.era), 0);
      const expStage = activeRogueStage() !== null;
      const evac = expStage ? evacReadiness(state, rogueCtx().playerSeat) : null;
      return {
        turn: state.turn,
        round: state.round ?? Math.ceil(state.turn / Math.max(1, seatsOf(state).length)),
        current: state.current,
        me: me(),
        winner: state.winner ?? null,
        fog: state.fog,
        gold: player?.gold ?? 0,
        resources: extraRes,
        selectedUnit: sel && selDef
          ? {
              id: sel.id,
              name: selDef.name,
              owner: sel.owner,
              hp: sel.hp,
              maxHp: maxHpOf(state, sel),
              underConstruction: underConstruction(sel),
              isCultivator: isCultivatorDef(selDef),
              rank: isCultivatorDef(selDef) ? getRank(sel) : 0,
              isArmor: isArmorFrame(selDef),
            }
          : null,
        ownCityMaxEra,
        eraCeiling: eraCeilingOf(state),
        onlineRoom: room !== null,
        replay: replay !== null,
        aiFrozen: betaAiFrozen,
        expeditionStage: expStage,
        chestsLeft: (state.chests ?? []).length,
        evacReady: evac?.ok ?? false,
        evacReason: evac?.reason ?? '',
        titleVisible: Boolean(document.querySelector('.title-screen')),
        expeditionBaseOpen: Boolean(document.querySelector('.rogue-base')),
      };
    },
    addGold: (delta) => {
      const err = guardLocal();
      if (err) return err;
      const seat = seatForCheat();
      const cur = state.players[seat];
      if (!cur) return '未找到当前席位';
      cur.gold = Math.max(0, cur.gold + Math.floor(delta));
      commitBetaMutation();
      return `${cur.name}金币 ${delta >= 0 ? '+' : ''}${Math.floor(delta)}（当前 ${cur.gold}）`;
    },
    setGold: (value) => {
      const err = guardLocal();
      if (err) return err;
      const seat = seatForCheat();
      const cur = state.players[seat];
      if (!cur) return '未找到当前席位';
      cur.gold = Math.max(0, Math.floor(value));
      commitBetaMutation();
      return `${cur.name}金币已设为 ${cur.gold}`;
    },
    addAllResources: (delta) => {
      const err = guardLocal();
      if (err) return err;
      const seat = seatForCheat();
      const cur = state.players[seat];
      if (!cur) return '未找到当前席位';
      const ids = activeExtraResourceIds();
      if (ids.length === 0) return '本局未启用额外扩展资源';
      cur.res = { ...(cur.res ?? {}) };
      for (const r of ids) cur.res[r.id] = Math.max(0, (cur.res[r.id] ?? 0) + Math.floor(delta));
      commitBetaMutation();
      return `已为 ${ids.map((r) => r.name).join('、')} 各 +${Math.floor(delta)}`;
    },
    skipEnemyTurn: () => {
      const err = guardLocal();
      if (err) return err;
      if (state.winner) return '本局已结束';
      invalidateAiRun();
      aiPaused = false;
      const prevState = state;
      if (!isAiSide(state, state.current)) {
        const endMine = applyAction(state, { type: 'END_TURN' });
        if (!endMine.ok) return endMine.reason ?? '当前无法结束回合';
        state = endMine.state;
      }
      let skipped = 0;
      const maxSteps = seatsOf(state).length + 2;
      while (!state.winner && isAiSide(state, state.current) && skipped < maxSteps) {
        const res = applyAction(state, { type: 'END_TURN' });
        if (!res.ok) break;
        state = res.state;
        skipped += 1;
      }
      if (activeRogueStage()) rogueAfterAction(prevState, state);
      commitBetaMutation();
      return `已跳过 ${skipped} 个敌方/AI 回合（当前第 ${state.turn} 手 · ${state.current} 席）`;
    },
    setAiFrozen: (on) => {
      const err = guardLocal();
      if (err) return err;
      betaAiFrozen = on;
      if (on && isAiSide(state, state.current) && !state.winner) {
        invalidateAiRun();
        void runAiLoop();
      }
      notifyBetaDevtools();
      return on ? '已冻结敌方 AI（敌方回合将自动跳过）' : '已解除敌方 AI 冻结';
    },
    refreshAllOwnUnits: () => {
      const err = guardLocal();
      if (err) return err;
      const seat = seatForCheat();
      let count = 0;
      for (const u of state.units) {
        if (u.owner !== seat) continue;
        count += 1;
        u.moved = false;
        u.acted = false;
        delete u.attacksLeft;
        delete u.skillCd;
        delete u.skillCharge;
        delete u.skillTurn;
        if (isArmorFrame(state.unitTypes[u.type])) {
          const charges: Record<string, number> = {};
          for (const d of devicesOf(u)) {
            if (typeof d.m.charges === 'number') charges[d.id] = d.m.charges;
          }
          patchArmorState(u, { weaponUse: {}, overheatTurn: undefined, ...(Object.keys(charges).length ? { charges } : {}) });
        }
      }
      commitBetaMutation();
      return `已刷新我方 ${count} 个单位的移动/攻击与技能/装甲冷却`;
    },
    toggleFog: () => {
      const err = guardLocal();
      if (err) return err;
      state.fog = !state.fog;
      commitBetaMutation();
      return state.fog ? '已恢复战争迷雾' : '已开启全图透视（关闭战争迷雾）';
    },
    setOwnCitiesEra: (era) => {
      const err = guardLocal();
      if (err) return err;
      const seat = seatForCheat();
      const targetEra = Math.max(1, Math.min(eraCeilingOf(state), Math.floor(era)));
      const targetDef = eraDef(targetEra);
      const cities = state.cities.filter((c) => c.owner === seat && !c.ruined);
      if (cities.length === 0) return '我方当前没有可调整时代的城市';
      for (const c of cities) {
        const next = cityDefenseAfterUpgrade(c, targetDef);
        c.era = next.era;
        c.maxHp = next.maxHp;
        c.hp = next.maxHp;
        c.armor = next.armor;
      }
      commitBetaMutation();
      return `已将我方 ${cities.length} 座城市设为 E${targetEra}（${targetDef.name}）并回满城血`;
    },
    modifySelectedUnit: (action, rank) => {
      const err = guardLocal();
      if (err) return err;
      const u = selectedUnit(state);
      if (!u) return '请先在棋盘上选中一个单位';
      const def = state.unitTypes[u.type];
      if (action === 'heal') {
        u.hp = maxHpOf(state, u);
        commitBetaMutation();
        return `「${def?.name ?? u.type}」已回满生命（${u.hp}）`;
      }
      if (action === 'onehp') {
        u.hp = 1;
        commitBetaMutation();
        return `「${def?.name ?? u.type}」生命已设为 1`;
      }
      if (action === 'finish-build') {
        if (!underConstruction(u)) return '该单位当前不在建造中';
        delete u.buildDone;
        delete u.buildNeed;
        delete (u as unknown as { buildRate?: number }).buildRate;
        delete u.buildLeft;
        u.hp = maxHpOf(state, u);
        commitBetaMutation();
        return `「${def?.name ?? u.type}」已立即完工`;
      }
      if (action === 'reset-armor') {
        if (!isArmorFrame(def)) return '该单位不是装甲素体';
        const charges: Record<string, number> = {};
        for (const d of devicesOf(u)) {
          if (typeof d.m.charges === 'number') charges[d.id] = d.m.charges;
        }
        patchArmorState(u, { weaponUse: {}, overheatTurn: undefined, ...(Object.keys(charges).length ? { charges } : {}) });
        u.moved = false;
        u.acted = false;
        delete u.attacksLeft;
        commitBetaMutation();
        return `「${def?.name ?? u.type}」已清空武器冷却、过热并补满装置充能`;
      }
      if (action === 'set-rank') {
        if (!isCultivatorDef(def)) return '该单位不是修士';
        const targetRank = Math.max(0, Math.min(MAX_RANK, Math.floor(rank ?? 0)));
        setCultivationRank(u, state, targetRank);
        commitBetaMutation();
        return `「${def?.name ?? u.type}」境界已设为 ${REALMS[targetRank] ?? targetRank}`;
      }
      return '未知单位修改指令';
    },
    forceOutcome: (outcome) => {
      const err = guardLocal();
      if (err) return err;
      invalidateAiRun();
      const seat = seatForCheat();
      state.config = { ...state.config, holdWinner: false };
      if (outcome === 'win') {
        state.winner = seat;
      } else {
        const foe = seatsOf(state).find((p) => p !== seat) ?? 'B';
        state.winner = foe;
      }
      commitBetaMutation();
      return outcome === 'win' ? '已触发我方立即胜利结算' : '已触发我方立即失败结算';
    },
    expeditionUnlockEvac: () => {
      const err = guardLocal();
      if (err) return err;
      if (!activeRogueStage()) return '当前不在远征搜掠战局中';
      if (state.turn < MIN_EVAC_TURN) state.turn = MIN_EVAC_TURN;
      syncRogueHud();
      commitBetaMutation();
      return `已跳至第 ${state.turn} 手，解除撤离最低回合限制`;
    },
    expeditionCollectAllChests: () => {
      const err = guardLocal();
      if (err) return err;
      const stage = activeRogueStage();
      if (!stage) return '当前不在远征搜掠战局中';
      const chests = state.chests ?? [];
      if (chests.length === 0) return '地图上已无未开启的宝箱';
      const seat = rogueCtx().playerSeat;
      const bearers = state.units.filter((u) => u.owner === seat && u.hp > 0 && !u.summoned);
      if (bearers.length === 0) return '场上没有可收取战利品的己方单位';
      const prev = { ...state, units: state.units.slice(), chests: chests.slice() };
      const picked = [...(state.picked ?? [])];
      chests.forEach((c, idx) => {
        const carrier = bearers[idx % bearers.length]!;
        picked.push({ unitId: carrier.id, fromType: `chest:${c.tier}` });
      });
      state.picked = picked;
      state.chests = [];
      const events: RaidLootEvent[] = [];
      stage.run.activeRaid = updateActiveRaid(prev, state, stage.snap, rogueCtx(), events);
      announceRaidLoot(events);
      if (events.length) playSfx('chest-open');
      syncRogueHud();
      commitBetaMutation();
      return `已开启全图 ${chests.length} 个宝箱（入包 ${events.length} 件，溢出留待撤离结算）`;
    },
    expeditionEvacNow: () => {
      const err = guardLocal();
      if (err) return err;
      if (!activeRogueStage()) return '当前不在远征搜掠战局中';
      const seat = rogueCtx().playerSeat;
      if (state.turn < MIN_EVAC_TURN) state.turn = MIN_EVAC_TURN;
      const ownCity = state.cities.find((c) => c.owner === seat && !c.ruined);
      if (ownCity) {
        const spots = cityTiles(ownCity);
        const insideSet = new Set(spots.map((p) => `${p.x},${p.y}`));
        // 清走闯入我方城内的敌人，并将城外己方队员安全挪回城内
        state.units = state.units.filter((u) => !(u.owner !== seat && insideSet.has(`${u.x},${u.y}`)));
        const used = new Set(
          state.units.filter((u) => u.owner === seat && insideSet.has(`${u.x},${u.y}`)).map((u) => `${u.x},${u.y}`),
        );
        for (const u of state.units) {
          if (u.owner !== seat || u.hp <= 0 || u.summoned || insideSet.has(`${u.x},${u.y}`)) continue;
          const free = spots.find((p) => !used.has(`${p.x},${p.y}`)) ?? spots[0];
          if (free) {
            u.x = free.x;
            u.y = free.y;
            used.add(`${free.x},${free.y}`);
          }
        }
      }
      finishRogueStage();
      return '已将全员安全回城并完成远征撤离结算';
    },
    openRogue2: () => {
      void import('./roguelike/mount.ts').then(({ openRogue2 }) => openRogue2());
    },
    refreshAfterProgressChange: () => {
      refreshTitlePreview();
    },
  });

  void import('./ui/beta-devtools-entry.ts').then(({ mountBetaDevtools }) => {
    if (!pageSignal.aborted) {
      const unmount = mountBetaDevtools();
      pageSignal.addEventListener('abort', unmount, { once: true });
    }
  });
}

/* ── 设置弹窗 ────────────────────────────────────────────────────────────
 *
 * 顶栏只留每回合都要看的东西；"想起来才改"的都进这里：主题、动效、铃声、
 * 导出、规则书、反馈、回首页。
 *
 * 为什么自己建节点而不进 render()：面板每帧重建，而弹窗是**短暂**的、带输入
 * 焦点（滑块）——扔进渲染循环会被反复冲掉，拖动滑块的手感直接废掉。
 */
/**
 * 存档槽：
 *   · 首页主菜单里有一颗「存档槽」按钮（`data-title="slots"`），点它打开槽弹窗；
 *   · 设置里的「存档槽」也打开同一张弹窗（`openSaveSlots`）。
 *
 * 0 号自动存档 + 1~6 号手动槽，数据与事件共用 `slotPanelOptions`。
 */

/** 槽列表的数据摘要（弹窗与首页嵌版共用） */
function buildSlotViews(): SlotView[] {
  return listSlots(localStorage).map((r) => {
    const sm = r.summary;
    const when = r.savedAt
      ? new Date(r.savedAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
      : '';
    const bits: string[] = [];
    if (sm) {
      bits.push(sm.levelName ? `关卡「${sm.levelName}」` : sm.campaignRule ?? '普通对局');
      bits.push(sm.campaignTime ?? `第 ${sm.round ?? sm.turn} 回合`);
      bits.push(`${sm.w}×${sm.h}`);
      bits.push(`${sm.seats} 家`);
      if (sm.winner) bits.push(`${state.players[sm.winner]?.name ?? sm.winner} 胜`);
    }
    if (r.room?.code) bits.push(r.room.spectator ? '观战' : `你执 ${r.room.seat}`);
    if (when) bits.push(when);
    return {
      n: r.n,
      present: r.present,
      line: r.present
        ? sm
          ? (r.room?.code ? `联机${r.room.spectator ? '观战' : ''}` : '') +
            `${sm.levelName ? (r.room?.code ? ' · ' : '')  + `关卡「${sm.levelName}」` : r.room?.code ? '' : sm.campaignRule ?? '普通对局'}` +
            (sm.winner ? ' · 已打完' : '')
          : '读不出来'
        : '空',
      meta: bits.join(' · '),
      lastEvent: sm?.lastEvent,
      roomCode: r.room && r.present ? r.room.code : null,
      /* 2026-12-29 用户：不要「正在打」标识——current 字段留着给「存入当前」按钮的隐藏条件，
       * 现在永远表示「0 号自动存档」（当前这一局永远在自动存档里，不再跟着 read 的槽跑）。 */
      current: r.n === SLOT_AUTO && hasRealSave && r.present,
      name: r.name ?? '',
    };
  });
}

/** 弹窗版与首页嵌版共用的面板参数（数据刷新回调由各自的 refresh 传入） */
function slotPanelOptions(refresh: () => void) {
  return {
    slots: buildSlotViews(),
    canSaveCurrent: replay === null && hasRealSave && !watching() && !tutorial.tutorialOn()
      && !state.config.extractZoneId && !state.lootOwner,
    exportText: (n: number) => exportTextOfSlot(localStorage, n),
    importText: (n: number, text: string) => {
      // 从「导出对局」或快照文本导入：不带房间（粘来的只是局面本身）
      const match = decodeSlotText(text);
      if (!match) return { ok: false, reason: '棋局无法读取，原档已保留' };
      if (match.config.extractZoneId || match.lootOwner) return { ok: false, reason: '远征出勤需要配套档案，请用「导入进度」' };
      flushMatchSave();
      const slots = listSlots(localStorage);
      const occupied = slots.some(s => s.n === n && s.present);
      const into = occupied ? slots.find(s => !s.present && s.n !== saveSlotNo)?.n : n;
      if (into === undefined) return { ok: false, reason: '所有存档槽都在使用，原档已保留。请先备份并腾出一个空槽。' };
      if (occupied && !window.confirm(`槽 ${n} 已有棋局。保留原档，将导入的棋局存入空槽 ${into}？`))
        return { ok: false, reason: '已取消，未修改存档' };
      if (slotInfo(localStorage, into).present || !writeSlotText(localStorage, into, text)) {
        return { ok: false, reason: '写入失败，请检查空槽和存储空间。原档已保留。' };
      }
      refresh();
      return { ok: true, into };
    },
    /** 存当前这一局进槽：成功时把新槽重算显示（名字/摘要） */
    saveCurrent: (n: number) => {
      const ok = saveCurrentToSlot(n);
      if (ok) refresh();
      return ok;
    },
    clearSlot: (n: number) => {
      clearSlot(localStorage, n);
      if (n === saveSlotNo) {
        // 当前这一局的槽被删了：自动存档切回 0 号（当前内存里这局还在，下一次落盘会进 0 号）
        switchSaveSlot(SLOT_AUTO, null);
        setSlotRoom(null);
      }
      refresh();
    },
    renameSlot: (n: number, name: string) => {
      const ok = setSlotName(localStorage, n, name);
      if (ok) refresh();
      return ok;
    },
    /** 给面板一个「重读槽列表」的回调：存当前 / 改名成功后用它把新列表刷出来 */
    refreshSlots: () => buildSlotViews(),
    continueSlot: (n: number) => continueSlot(n),
  };
}

/** 弹窗版：设置里的「存档槽」（不在首页时也能开同一张列表） */
function openSaveSlots(): void {
  if (saveSlotsDialog) return;
  // 先写完排队那一局，再读槽
  flushMatchSave();
  const handle = openSaveSlotsPanel(document.body, {
    ...slotPanelOptions(() => handle.update(buildSlotViews())),
    onClose: () => {
      saveSlotsDialog = null;
      // 续局时存档层仍会挡住简报和失城引导。等遮罩摘下后再交给正常渲染判定。
      if (document.querySelector('.title-screen')) refreshTitlePreview();
      else render();
    },
  });
  saveSlotsDialog = handle;
}

/** 重建首页（槽面板改过东西之后刷新「继续上一局」的回合数与预览） */
function refreshTitlePreview(): void {
  const host = document.body;
  const layer = host.querySelector<HTMLElement>('.title-screen');
  if (!layer) return;
  if (document.querySelector('.slots-mask')) return;
  // 先把旧层从 DOM 和 closeTitle 上真正摘掉（不然 openTitle 会以为首页还开着，新首页挂不上）
  closeTitle?.();
  showTitle();
}

let settingsDialog: ReturnType<typeof openSettingsDialog> | null = null;

function closeSettings(): void {
  settingsDialog?.close();
  settingsDialog = null;
}

function openSettings(): void {
  closeSettings();
  settingsDialog = openSettingsDialog(document.body, {
    theme: document.documentElement.dataset.ui === 'modern' ? 'modern' : 'legacy',
    angledBoard: boardRotation.prefersAngled,
    canAngle: boardRotation.canUseAngledBoard(),
    terrainRelief,
    motionPreference: currentUiMotionPreference(),
    chime: chimeVolume,
    chimeText: chimeLabel(chimeVolume),
    replay: replay !== null,
    exam: examLevel !== null || examActionsWanted(),
    showAll: state.showAll === true,
    compact: window.matchMedia?.('(max-width: 640px)').matches ?? window.innerWidth <= 640,
    fog: state.fog !== false,
    blackout: hidesTerrainInFog(state.config.expansionIds),
    roomCode: room?.code ?? null,
    // 上帝模式快捷模式（2026-12-14 从工具栏搬进设置）
    godMode: state.config.godMode === true,
    godQuick,
  }, {
    setAngle: boardRotation.setAngledBoardPreference,
    setRelief: (preference) => {
      if (terrainRelief === preference) return;
      terrainRelief = preference;
      saveTerrainRelief(window, preference);
      render();
    },
    setVolume: (volume) => { chimeVolume = volume; },
    // 上帝模式快捷模式：写入 localStorage，并把工具栏签名作废——
    // 工具栏里已经不再显示这颗开关，签名作废是为了让按键提示（如果有）跟上
    setGodQuick: (on) => {
      saveGodQuick(on);
      godSig = '';
      render();
    },
    onAction: (action) => handleAction(action, document.body),
  });
}
