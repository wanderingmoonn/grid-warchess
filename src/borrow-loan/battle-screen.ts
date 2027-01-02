/**
 * 「借兵还将」实时战棋战斗屏。
 *
 * 严格复用主游戏与肉鸽 2.0 同一套战斗 UI 壳与组件（不另起炉灶重画战斗布局/配色）：
 *   · 布局与皮肤 → `.app > .battle-header (.topbar + .battle-status) + .main (.board-wrap + .side-drawer > .side)`，
 *     完整继承 `src/styles/*` 的 `legacy` / `modern` 双主题与 token；
 *   · 棋盘与战术层 → `ui/board.ts` + `ui/board-tactics.ts`（蓝格可达 `reach` + 红格可攻击范围 `threat` + 红框目标 `targets`）
 *     + `ui/board-rotation.ts` + 缩放/拖拽；
 *   · 右侧栏 → `ui/panel.ts` 的 `renderPanel`（单位卡三页签、地形卡、技能/动作、战报、结束回合、撤回、认输、强制移动/攻击）；
 *   · 战斗反馈 → `ui/combat-feedback.ts`（攻击预览浮层、行动提示、受击/掉血浮字与音效/BGM）。
 *
 * 本模式仅以极简、跟随主题 token 的增量卡片叠加三样专属体验：
 *   1. 三席协战控制：支持「一人双控」「双人同屏」「人机搭档（A 玩家 + B AI）」；
 *   2. 侧栏顶部「甲/乙/敌小徽章带」与「借兵战功追踪卡」（仅当本战有借兵时显示）；
 *   3. 借来「余烬重生」的原生留蛋孵化选格支持。
 */
import { aiEngines } from '../core/ai-loader.ts';
import { AI_MAX_STEPS, DEFAULT_BUDGET, aiActionKey, aiProgressFingerprint, aiStallGuard } from '../core/ai-meta.ts';
import { aiNextCheckedAction } from '../core/ai-action.ts';
import { EARTH } from '../core/board.ts';
import { playerView } from '../core/fog.ts';
import { earthH, earthW } from '../core/query.ts';
import {
  activeSkillsOf,
  applyAction,
  attackableTargets,
  maxHpOf,
  reachableTiles,
  unitsAtOn,
  unitsOf,
  utype,
} from '../core/rules.ts';
import type { Action, GameState, PlayerId, Unit } from '../core/types.ts';
import { computePerspectiveMetrics } from '../ui/angled-camera.ts';
import {
  cellAtPoint,
  coordsFromEvent,
  fitBoardBox,
  paintCombatCues,
  refreshAngledBoardMotion,
  renderActiveBoard,
} from '../ui/board.ts';
import type { BoardUi, UnitBoardBadge } from '../ui/board.ts';
import { boardAngleControlsHtml, createBoardRotation } from '../ui/board-rotation.ts';
import { createBoardTactics, readyUnits } from '../ui/board-tactics.ts';
import { resetMatchBgm, syncBgmForState } from '../ui/bgm.ts';
import { manualBooks, openManualChooser } from '../ui/books.ts';
import {
  actionFeedback,
  actionMovePath,
  collectHpDrops,
  combatForecastHtml,
  combatResultCues,
  forecastCombat,
  hasActionFeedback,
  isCombatAction,
  isCombatTouchPointer,
  shouldConfirmCombat,
  unitImpacts,
} from '../ui/combat-feedback.ts';
import type { CombatAction, CombatForecast } from '../ui/combat-feedback.ts';
import { eggPlacement } from '../ui/egg-placement.ts';
import { openFeedbackPanel } from '../ui/feedback.ts';
import { uiIcon } from '../ui/icons.ts';
import { isRecordingKeybinding, matchesShortcut } from '../ui/keybindings.ts';
import { manualToolsAvailable } from '../ui/manual-dev.ts';
import { battleStatusShell, renderPanel, updateBattleStatus } from '../ui/panel.ts';
import { openSettingsDialog } from '../ui/settings.ts';
import { chimeLabel, loadChimeVolume, playChime } from '../ui/sound.ts';
import { loadTerrainRelief, saveTerrainRelief } from '../ui/terrain-relief.ts';
import { currentUiMotionPreference, UI_MOTION_EVENT } from '../ui/theme.ts';
import { chooseStackTarget, hasCrushAbility, layerName, stackRank } from '../ui/unit-stack.ts';
import {
  battleOutcome,
  buildBorrowBattle,
  createBattleTracker,
  deserializeBattleTracker,
  finalizeBattleReport,
  recordBattleStep,
  uidFromVariantType,
} from './battle.ts';
import type { BattleTracker } from './battle.ts';
import { VETERAN_TITLES, findUnitByUid, hasRelic, unitDisplayName } from './engine.ts';
import type { BorrowOnlineBattleState, BorrowOnlineRoom } from './online.ts';
import { STAT_LABELS, TRAIT_CATALOG } from './roster.ts';
import type { BorrowBattleReport, BorrowRun, LoanUnit, StatKey, TeamId } from './types.ts';

const sleep = (ms: number): Promise<void> => new Promise((r) => window.setTimeout(r, ms));
const AI_SPEEDS = [
  { label: '慢', ms: 120 },
  { label: '正常', ms: 50 },
  { label: '快', ms: 0 },
] as const;
const ZOOM_STEPS = [1, 1.35, 1.8, 2.4] as const;
const UNDO_LIMIT = 30;

export interface BorrowOnlineBattleBridge {
  mySeat: TeamId;
  roomCode: string;
  initialRoom: BorrowOnlineRoom;
  submitAction: (action: Action) => Promise<BorrowOnlineRoom>;
  submitUndo: () => Promise<BorrowOnlineRoom>;
  submitSurrender: () => Promise<BorrowOnlineRoom>;
  onCopyInvite: () => void;
  subscribe: (listener: (room: BorrowOnlineRoom) => void) => () => void;
}

export interface BorrowBattleHandlers {
  onDone: (report: BorrowBattleReport) => void;
  onExit: () => void;
  online?: BorrowOnlineBattleBridge;
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);
}

export function mountBorrowBattle(
  host: HTMLElement,
  run: BorrowRun,
  handlers: BorrowBattleHandlers,
): () => void {
  const online = handlers.online;
  const stage = run.stages[run.stageIdx]!;
  let state: GameState;
  let tracker: BattleTracker;
  let bossUnitId: string | null = null;
  let bossUnitIds: string[] = [];
  let loanInfoByUid = new Map<string, { from: TeamId; to: TeamId }>();
  let onlineCanUndo = false;
  let partnerOnline = true;
  let partnerName = '';
  let lastOnlineEventSeq = -1;

  const hydrateOnlineBattle = (room: BorrowOnlineRoom, b: BorrowOnlineBattleState): void => {
    state = b.state;
    tracker = deserializeBattleTracker(b.tracker);
    bossUnitId = b.bossUnitId;
    bossUnitIds = b.bossUnitIds ?? (b.bossUnitId ? [b.bossUnitId] : []);
    loanInfoByUid = new Map(b.loanInfo);
    if (online) {
      onlineCanUndo = b.canUndo?.[online.mySeat] ?? false;
      const peer = online.mySeat === 'A' ? room.seats.B : room.seats.A;
      partnerOnline = peer.online;
      partnerName = peer.name;
    }
  };

  if (online && online.initialRoom.battle) {
    hydrateOnlineBattle(online.initialRoom, online.initialRoom.battle);
    lastOnlineEventSeq = online.initialRoom.battle.lastEvent?.seq ?? -1;
  } else {
    const bundle = buildBorrowBattle(run);
    state = bundle.state;
    tracker = createBattleTracker(bundle, run);
    bossUnitId = bundle.bossUnitId;
    bossUnitIds = bundle.bossUnitIds;
    loanInfoByUid = bundle.loanInfoByUid;
  }
  const boardTactics = createBoardTactics();

  let selectedId: string | null = null;
  let inspectedId: string | null = null;
  let selectedTile: { x: number; y: number } | null = null;
  let reach: number[] = [];
  let targets: string[] = [];
  let pendingSkill: { unitId: string; skillId: string; targeting: 'point' | 'direction' } | null = null;
  let skillAim: number[] = [];
  let forceMode: 'move' | 'attack' | null = null;
  let previewMode = false;
  let touchCombatInput = false;
  let pendingCombat: CombatForecast | null = null;
  let pick: { key: number; ids: string[]; index: number } | null = null;
  let lastSelKey = '';

  let busy = false;
  let paused = false;
  let finished = false;
  let disposed = false;
  let speedIdx = 1;
  let boardZoom = 1;
  let fitDirty = true;
  let opsOpen = false;
  let logOpen = false;
  let unitTab: 'base' | 'action' | 'pack' = 'base';
  let unitTabFor: string | null = null;
  let readyCursor = 0;
  let feedbackTimer = 0;
  const undoStack: GameState[] = [];

  resetMatchBgm();
  let terrainRelief = loadTerrainRelief(window);
  let chimeVolume = loadChimeVolume();
  let settingsDialog: ReturnType<typeof openSettingsDialog> | undefined;
  const angleEvents = new AbortController();

  const rootContainer = host.closest<HTMLElement>('#borrow-loan-root');
  rootContainer?.classList.add('bl-in-battle');
  host.classList.add('bl-battle-host');

  const isHumanSeat = (p: PlayerId): p is TeamId => {
    if (online) return p === online.mySeat;
    if (p === 'A') return true;
    if (p === 'B') return run.controlMode !== 'coop-ai';
    return false;
  };

  const activeSeat = (): TeamId => {
    if (online) return online.mySeat;
    if (state.current === 'B' && isHumanSeat('B')) return 'B';
    return 'A';
  };

  const roundsNow = (): number => Math.max(1, Math.ceil(state.turn / 3));

  /* ------------------------------------------------------------ 复用主战斗 UI 壳 */
  host.innerHTML = `
    <div class="app bl-battle-app">
      <header class="battle-header">
        <div class="topbar" id="bl-topbar"></div>
        <div class="battle-status" id="bl-battle-status"></div>
      </header>
      <div class="main">
        <div class="board-wrap" id="bl-board-wrap">
          <div class="force-flag" id="bl-force-flag" hidden></div>
          <section class="combat-preview" id="bl-combat-preview" hidden aria-label="攻击结果预览" aria-live="polite"></section>
          <div class="action-feedback" id="bl-action-feedback" hidden role="status" aria-atomic="true"></div>
          <div class="angle-hud" id="bl-angle-hud" hidden aria-hidden="true"></div>
          <div class="board-scroll" id="bl-board-scroll">
            <div class="board bl-board" id="bl-board"></div>
          </div>
          <div class="zoom-bar" id="bl-zoom-bar">
            ${boardAngleControlsHtml()}
            <button class="zoom-btn" data-act="zoom-fit" title="让整张图回到屏幕里">适应</button>
            <button class="zoom-btn" data-act="zoom-out" title="缩小">−</button>
            <button class="zoom-btn" data-act="zoom-in" title="放大">＋</button>
          </div>
        </div>
        <aside class="side-drawer" id="bl-side-drawer" data-expanded="false">
          <div class="mobile-drawer-head">
            <button type="button" class="drawer-toggle" data-act="drawer-toggle" aria-expanded="false" aria-controls="bl-side">
              <span class="drawer-copy"><b>战场概览</b><small>回合、借兵战功与单位详情</small></span>
              <span class="drawer-state">展开详情</span>
            </button>
          </div>
          <div class="side" id="bl-side"></div>
        </aside>
      </div>
    </div>`;

  const rootEl = host.querySelector<HTMLElement>('.bl-battle-app')!;
  const topbarEl = host.querySelector<HTMLElement>('#bl-topbar')!;
  const statusEl = host.querySelector<HTMLElement>('#bl-battle-status')!;
  const boardWrapEl = host.querySelector<HTMLElement>('#bl-board-wrap')!;
  const boardScrollEl = host.querySelector<HTMLElement>('#bl-board-scroll')!;
  const boardEl = host.querySelector<HTMLElement>('#bl-board')!;
  const sideEl = host.querySelector<HTMLElement>('#bl-side')!;
  const drawerEl = host.querySelector<HTMLElement>('#bl-side-drawer')!;
  const drawerTitle = drawerEl.querySelector('.drawer-copy b');
  const drawerCaption = drawerEl.querySelector('.drawer-copy small');
  const idleTitle = drawerTitle?.textContent ?? '战场概览';
  const idleCaption = drawerCaption?.textContent ?? '回合、借兵战功与单位详情';
  const forceFlagEl = host.querySelector<HTMLElement>('#bl-force-flag')!;
  const previewEl = host.querySelector<HTMLElement>('#bl-combat-preview')!;
  const feedbackEl = host.querySelector<HTMLElement>('#bl-action-feedback')!;
  const angleHudEl = host.querySelector<HTMLElement>('#bl-angle-hud')!;

  topbarEl.innerHTML = `
    <div class="brand">借兵还将 <small>第 ${stage.index}/${run.stages.length} 战 · ${escapeHtml(stage.title)}</small></div>
    <div class="turn-chip" title="当前行动方">
      <b data-ref="turn"></b>
      <span class="side-dot a" data-ref="dot"></span>
      <span data-ref="who"></span>
    </div>
    <span class="level-goal" data-ref="goal"></span>
    <div class="topbar-badges" data-ref="badges"></div>
    <div class="topbar-spacer"></div>
    <div class="topbar-actions">
      ${online ? `<button type="button" class="btn btn-sm" data-act="copy-invite" title="复制联机房邀请链接">房码 ${escapeHtml(online.roomCode)}</button>` : ''}
      <button class="btn btn-sm" data-act="pause" data-ref="pause" hidden>暂停 AI</button>
      <button class="btn btn-sm" data-act="speed" data-ref="speed"${online ? ' hidden' : ''}>速度 正常</button>
      <button type="button" class="btn btn-sm btn-ghost-hud" data-act="settings" aria-label="设置" title="主题、视角、声音与规则书">${uiIcon('settings')}<span data-label>设置</span></button>
    </div>`;
  statusEl.innerHTML = battleStatusShell();

  const clearActionFeedback = (): void => {
    if (feedbackTimer) {
      window.clearTimeout(feedbackTimer);
      feedbackTimer = 0;
    }
    feedbackEl.hidden = true;
    feedbackEl.textContent = '';
  };

  const flash = (msg: string): void => {
    if (disposed || !msg) return;
    feedbackEl.textContent = msg;
    feedbackEl.hidden = false;
    if (feedbackTimer) window.clearTimeout(feedbackTimer);
    feedbackTimer = window.setTimeout(() => {
      feedbackTimer = 0;
      feedbackEl.hidden = true;
    }, 2400);
  };

  const setCombatPreview = (forecast: CombatForecast | null): void => {
    if (forecast === pendingCombat) return;
    pendingCombat = forecast;
    previewEl.hidden = !forecast;
    previewEl.innerHTML = forecast ? combatForecastHtml(forecast, true) : '';
    if (forecast) {
      clearActionFeedback();
      paintCombatCues(boardEl, forecast.cues, 'preview');
    } else if (boardEl.querySelector('.combat-cues[data-phase="preview"]')) {
      paintCombatCues(boardEl, []);
    }
  };

  const applyFit = (): void => {
    if (!fitDirty || disposed) return;
    fitDirty = false;
    const availW = Math.max(180, boardWrapEl.clientWidth - 24);
    const availH = Math.max(180, boardWrapEl.clientHeight - 24);
    const w = earthW(state);
    const h = earthH(state);
    const fit = boardEl.classList.contains('has-board-canvas')
      ? (() => {
          const scene = computePerspectiveMetrics(w, h, boardRotation.camera);
          const scale = Math.min(availW / scene.w, availH / scene.h);
          return { w: scene.w * scale, h: scene.h * scale };
        })()
      : fitBoardBox(w, h, availW, availH);
    boardEl.style.width = `${Math.round(fit.w * boardZoom)}px`;
    boardEl.style.height = `${Math.round(fit.h * boardZoom)}px`;
    const zoomed = boardZoom > 1;
    boardEl.classList.toggle('zoomed', zoomed);
    boardScrollEl.classList.toggle('zoomed', zoomed);
    if (zoomed) {
      boardScrollEl.style.width = `${fit.w}px`;
      boardScrollEl.style.height = `${fit.h}px`;
    } else {
      boardScrollEl.style.width = '';
      boardScrollEl.style.height = '';
    }
    const label = host.querySelector<HTMLElement>('[data-act="zoom-fit"]');
    if (label) label.textContent = boardZoom > 1 ? `${boardZoom}×` : '适应';
  };

  const setZoom = (next: number): void => {
    boardZoom = Math.min(ZOOM_STEPS[ZOOM_STEPS.length - 1]!, Math.max(1, next));
    fitDirty = true;
    render();
    if (boardZoom > 1) {
      boardScrollEl.scrollLeft = Math.max(0, (boardScrollEl.scrollWidth - boardScrollEl.clientWidth) / 2);
      boardScrollEl.scrollTop = Math.max(0, (boardScrollEl.scrollHeight - boardScrollEl.clientHeight) / 2);
    } else {
      boardScrollEl.scrollLeft = 0;
      boardScrollEl.scrollTop = 0;
    }
  };

  const zoomStep = (dir: 1 | -1): void => {
    const at = ZOOM_STEPS.indexOf(boardZoom as (typeof ZOOM_STEPS)[number]);
    const idx = at < 0 ? 0 : at;
    setZoom(ZOOM_STEPS[Math.min(ZOOM_STEPS.length - 1, Math.max(0, idx + dir))]!);
  };

  const boardRotation = createBoardRotation({
    boardEl,
    boardWrapEl,
    boardScrollEl,
    angleHudEl,
    getBoardZoom: () => boardZoom,
    getBoardSize: () => state,
    boardCamera: () => ({
      x: (boardScrollEl.scrollLeft + boardScrollEl.clientWidth / 2) / Math.max(1, boardEl.offsetWidth),
      y: (boardScrollEl.scrollTop + boardScrollEl.clientHeight / 2) / Math.max(1, boardEl.offsetHeight),
    }),
    centerBoardCamera: ({ x, y }) => {
      if (boardZoom <= 1) return;
      boardScrollEl.scrollLeft = x * boardEl.offsetWidth - boardScrollEl.clientWidth / 2;
      boardScrollEl.scrollTop = y * boardEl.offsetHeight - boardScrollEl.clientHeight / 2;
    },
    fitBoard: applyFit,
    markBoardDirty: () => {
      fitDirty = true;
    },
    rightButtonOrbit: false,
    storageSuffix: ':borrow-loan',
    clearCombatPreview: () => setCombatPreview(null),
    clearActionFeedback,
    render: () => render(),
  });
  boardRotation.bindAngleOrbit(angleEvents.signal);
  window.addEventListener(UI_MOTION_EVENT, () => refreshAngledBoardMotion(boardEl), { signal: angleEvents.signal });

  const openBattleSettings = (): void => {
    settingsDialog?.close();
    settingsDialog = openSettingsDialog(
      host,
      {
        theme: document.documentElement.dataset.ui === 'modern' ? 'modern' : 'legacy',
        angledBoard: boardRotation.prefersAngled,
        canAngle: boardRotation.canUseAngledBoard(),
        terrainRelief,
        motionPreference: currentUiMotionPreference(),
        chime: chimeVolume,
        chimeText: chimeLabel(chimeVolume),
        rogueBattle: true,
      },
      {
        setAngle: boardRotation.setAngledBoardPreference,
        setRelief: (relief) => {
          if (terrainRelief === relief) return;
          terrainRelief = relief;
          saveTerrainRelief(window, relief);
          render();
        },
        setVolume: (volume) => {
          chimeVolume = volume;
        },
        onAction: (action) => {
          if (action === 'manual') {
            const books = manualBooks(state.config.expansionIds);
            const dev = manualToolsAvailable(window);
            if (books.length === 1) {
              const b = books[0]!;
              window.open(`./${dev && b.devFile ? b.devFile : b.file}`, '_blank', 'noopener');
            } else {
              openManualChooser(books, host, dev);
            }
          } else if (action === 'feedback') {
            openFeedbackPanel({ current: () => state, timeline: () => null }, host);
          }
        },
      },
    );
  };

  /* ---------------------------------------------------------------- 选择与计算 */

  const selectedUnit = (): Unit | undefined =>
    selectedId ? state.units.find((u) => u.id === selectedId && u.hp > 0) : undefined;
  const inspectedUnit = (): Unit | undefined => {
    const id = inspectedId ?? selectedId;
    return id ? state.units.find((u) => u.id === id && u.hp > 0) : undefined;
  };

  const stackAt = (x: number, y: number): Unit[] =>
    unitsAtOn(state, EARTH, x, y)
      .filter((u) => u.hp > 0)
      .sort((a, b) => stackRank(state, a) - stackRank(state, b));

  const pickUnitAt = (x: number, y: number): Unit | undefined => {
    const list = stackAt(x, y);
    if (list.length === 0) {
      pick = null;
      return undefined;
    }
    const key = y * earthW(state) + x;
    const ids = list.map((u) => u.id);
    if (!pick || pick.key !== key) {
      pick = { key, ids, index: 0 };
      return list[0];
    }
    const same = pick.ids.length === ids.length && ids.every((id, i) => id === pick!.ids[i]);
    if (!same) {
      pick = { key, ids, index: 0 };
      return list[0];
    }
    pick.index = (pick.index + 1) % ids.length;
    return list[pick.index];
  };

  const refreshSelection = (): void => {
    const u = selectedUnit();
    const curSeat = state.current;
    if (!u || !isHumanSeat(curSeat) || u.owner !== curSeat || busy || finished) {
      selectedId = null;
      reach = [];
      targets = [];
      pendingSkill = null;
      skillAim = [];
      if (inspectedId && !state.units.some((x) => x.id === inspectedId && x.hp > 0)) inspectedId = null;
      return;
    }
    const isBuilding = utype(state, u.type).category === 'building';
    reach = u.moved || isBuilding ? [] : [...reachableTiles(state, u).keys()];
    targets = u.acted ? [] : attackableTargets(state, u, 'cell').map((t) => t.id);
  };

  const hatchChoices = () => {
    if (isHumanSeat(state.current) && !busy && !finished && !forceMode && !pendingSkill) return eggPlacement(state);
    return undefined;
  };

  /* ------------------------------------------------------------ 顶栏与侧栏增量条 */

  const updateTopbarChrome = (): void => {
    const ref = (name: string) => topbarEl.querySelector<HTMLElement>(`[data-ref="${name}"]`);
    const turn = ref('turn');
    if (turn) turn.textContent = `第 ${roundsNow()} 轮`;
    const dot = ref('dot');
    if (dot) dot.className = `side-dot ${state.current.toLowerCase()}`;
    const who = ref('who');
    if (who) {
      if (online) {
        if (state.current === online.mySeat) {
          who.textContent = online.mySeat === 'A' ? '你的回合（甲方）' : '你的回合（乙方）';
        } else if (state.current === 'A' || state.current === 'B') {
          const peerLabel = partnerName || (state.current === 'A' ? '甲方' : '乙方');
          who.textContent = `等待搭档（${peerLabel}）行动`;
        } else {
          who.textContent = '敌军行动中';
        }
      } else {
        who.textContent =
          state.current === 'A'
            ? '甲方回合'
            : state.current === 'B'
              ? run.controlMode === 'coop-ai'
                ? '乙方 AI 行动中'
                : '乙方回合'
              : '敌军行动中';
      }
    }
    const goal = ref('goal');
    if (goal) {
      const foes = unitsOf(state, 'C').filter((u) => u.hp > 0).length;
      goal.textContent = `消灭敌军 · 剩余 ${foes}`;
    }
    const badges = ref('badges');
    if (badges) {
      const modeLabel = online
        ? `联机 · ${online.mySeat === 'A' ? '你是甲方' : '你是乙方'} · 搭档${partnerOnline ? '在线' : '离线'}`
        : run.controlMode === 'dual'
          ? '一人双控'
          : run.controlMode === 'hotseat'
            ? '双人同屏'
            : '人机搭档';
      const sig = `${modeLabel}:${run.activeLoans.length}`;
      if (badges.dataset.sig !== sig) {
        badges.dataset.sig = sig;
        badges.innerHTML =
          `<span class="topbar-badge">${escapeHtml(modeLabel)}</span>` +
          (run.activeLoans.length > 0 ? `<span class="topbar-badge">借兵 ${run.activeLoans.length} 名</span>` : '');
      }
    }
    const pause = ref('pause');
    if (pause) {
      pause.hidden = Boolean(online) || finished || (!busy && isHumanSeat(state.current));
      pause.textContent = paused ? '继续 AI' : '暂停 AI';
    }
    const speed = ref('speed');
    if (speed) speed.textContent = `速度 ${AI_SPEEDS[speedIdx]?.label ?? '正常'}`;
  };

  const loanUnitForEngineUnit = (u: Unit): LoanUnit | undefined => {
    const uid = tracker.unitIdToUid.get(u.id) ?? uidFromVariantType(u.type);
    return uid ? findUnitByUid(run, uid) : undefined;
  };

  const totalStatBonusOf = (u: LoanUnit): number =>
    u.statBonus.atk + u.statBonus.armor + u.statBonus.hp + u.statBonus.move + u.statBonus.range;

  const isHybridUnit = (u: LoanUnit): boolean => Boolean(u.borrowedTrait) || totalStatBonusOf(u) > 0;

  /** 构建战场单位视觉辨识角标与脚底光环（借兵 / 杂交特性 / 双标 / 首领） */
  const buildUnitBadges = (): Map<string, UnitBoardBadge> => {
    const map = new Map<string, UnitBoardBadge>();
    const bossSet = new Set(bossUnitIds);
    if (bossUnitId) bossSet.add(bossUnitId);

    for (const u of state.units) {
      if (u.hp <= 0) continue;
      if (u.owner === 'C') {
        if (bossSet.has(u.id)) {
          const dName = state.unitTypes[u.type]?.name ?? '';
          map.set(u.id, { tag: dName.includes('护法') ? '护法' : '首领', tone: 'boss' });
        }
        continue;
      }
      const lu = loanUnitForEngineUnit(u);
      if (!lu) continue;
      const loan = loanInfoByUid.get(lu.uid);
      const traitPrefix = lu.borrowedTrait ? TRAIT_CATALOG[lu.borrowedTrait].prefix : '';
      const hasStat = totalStatBonusOf(lu) > 0;
      if (loan) {
        if (traitPrefix) {
          map.set(u.id, { tag: `借·${traitPrefix}`, tone: 'both', originOwner: loan.from });
        } else if (hasStat) {
          map.set(u.id, { tag: '借·淬炼', tone: 'both', originOwner: loan.from });
        } else {
          map.set(u.id, { tag: '借', tone: 'loan', originOwner: loan.from });
        }
      } else if (traitPrefix) {
        map.set(u.id, { tag: traitPrefix, tone: 'hybrid' });
      } else if (hasStat) {
        map.set(u.id, { tag: '淬炼', tone: 'hybrid' });
      }
    }
    return map;
  };

  /** 侧栏「借兵与杂交档案」卡片：选中任意我方单位时直出特性师承、借壳数值来源与老兵履历 */
  const unitLineageCardHtml = (u: Unit | null): string => {
    if (!u || u.owner === 'C') return '';
    const lu = loanUnitForEngineUnit(u);
    if (!lu) return '';
    const loan = loanInfoByUid.get(lu.uid);
    const traitDef = lu.borrowedTrait ? TRAIT_CATALOG[lu.borrowedTrait] : null;
    const bonusKeys: StatKey[] = ['atk', 'armor', 'hp', 'move', 'range'];
    const statPills = bonusKeys
      .filter((k) => lu.statBonus[k] > 0)
      .map((k) => {
        const src = lu.statSources?.[k];
        return `<span class="bl-lineage-pill stat">+${lu.statBonus[k]} ${STAT_LABELS[k]}${src ? `<em>借自${escapeHtml(src)}</em>` : ''}</span>`;
      })
      .join('');
    const ownerTag = lu.owner === 'A' ? '甲方原兵' : '乙方原兵';
    const loanTag = loan
      ? `<span class="bl-lineage-pill loan">借调至${loan.to === 'A' ? '甲方' : '乙方'}作战中</span>`
      : `<span class="bl-lineage-pill origin">${ownerTag}</span>`;
    const vetTag = `<span class="bl-lineage-pill vet">${VETERAN_TITLES[lu.level] ?? '老兵'} Lv.${lu.level}</span>`;
    const historyLines = lu.history.slice(-3).map((h) => `<li>${escapeHtml(h)}</li>`).join('');
    return `
      <div class="bl-lineage-head">
        <b>借兵与杂交档案</b>
        <div class="bl-lineage-tags">${loanTag}${vetTag}</div>
      </div>
      ${
        traitDef
          ? `<div class="bl-lineage-trait">
              <span class="bl-lineage-pill trait">借招 · ${escapeHtml(traitDef.name)}</span>
              ${lu.borrowedTraitFrom ? `<small>师承 ${escapeHtml(lu.borrowedTraitFrom)}</small>` : ''}
              <p>${escapeHtml(traitDef.desc)}</p>
            </div>`
          : `<div class="bl-lineage-empty">尚未习得借来特性（营火借出参战并建功即可领悟）</div>`
      }
      ${statPills ? `<div class="bl-lineage-stats">${statPills}</div>` : ''}
      ${historyLines ? `<ul class="bl-lineage-hist">${historyLines}</ul>` : ''}
    `;
  };

  const lentUnitIds = (): Set<string> => {
    const out = new Set<string>();
    for (const loan of run.activeLoans) {
      for (const u of state.units) {
        if (u.hp > 0 && (tracker.unitIdToUid.get(u.id) === loan.uid || uidFromVariantType(u.type) === loan.uid)) {
          out.add(u.id);
        }
      }
    }
    return out;
  };

  const armyBarHtml = (): string => {
    const lent = lentUnitIds();
    const curSelId = inspectedId ?? selectedId;
    const chip = (u: Unit, tone: 'team-a' | 'team-b' | 'foe'): string => {
      const d = utype(state, u.type);
      const isActiveOwner = u.owner === state.current && isHumanSeat(state.current);
      const done = isActiveOwner && u.moved && u.acted ? ' done' : isActiveOwner && (u.moved || u.acted) ? ' part' : '';
      const sel = u.id === curSelId ? ' sel' : '';
      const isLent = lent.has(u.id);
      const lu = u.owner !== 'C' ? loanUnitForEngineUnit(u) : undefined;
      const hybrid = lu ? isHybridUnit(lu) : false;
      const traitText = lu?.borrowedTrait ? ` · 借招:${TRAIT_CATALOG[lu.borrowedTrait].name}` : '';
      const title = `${d.name} · ${layerName(state, u)} · ${u.hp}/${maxHpOf(state, u)} · (${u.x},${u.y})${isLent ? ' · 【借兵】' : ''}${traitText}`;
      return `<button type="button" class="bl-armychip ${tone}${sel}${done}${hybrid ? ' is-hybrid' : ''}" data-pick-unit="${u.id}" title="${escapeHtml(title)}">
        <b>${escapeHtml(d.short)}</b><span>${u.hp}</span>${isLent ? '<em class="bl-armychip-loan">借</em>' : ''}${hybrid ? '<i class="bl-armychip-hybrid" aria-hidden="true">✦</i>' : ''}
      </button>`;
    };
    const group = (owner: PlayerId, label: string, tone: 'team-a' | 'team-b' | 'foe'): string => {
      const list = unitsOf(state, owner).filter((u) => u.hp > 0);
      if (list.length === 0) return '';
      const activeMark = state.current === owner ? '<i>行动中</i>' : '';
      return `<div class="bl-armygroup">
        <span class="bl-army-tag"><b>${label}</b> ${list.length}${activeMark}</span>
        <div class="bl-army-chips">${list.map((u) => chip(u, tone)).join('')}</div>
      </div>`;
    };
    return [group('A', '甲方', 'team-a'), group('B', '乙方', 'team-b'), group('C', '敌军', 'foe')]
      .filter(Boolean)
      .join('');
  };

  const loanCardHtml = (): string => {
    if (run.activeLoans.length === 0) return '';
    const mutual = run.activeLoans.length === 2;
    const twinEcho = hasRelic(run, 'twin-echo') && mutual;
    const rows = run.activeLoans
      .map((loan) => {
        const u = findUnitByUid(run, loan.uid);
        const m = tracker.metrics.get(loan.uid);
        if (!u || !m) return '';
        let badge = '待建功（助攻或击杀解锁）';
        let cls = 'wait';
        if (twinEcho || m.kills >= 2 || (m.kills >= 1 && m.assists >= 1) || m.damageDealt >= 45) {
          badge = '★ 大成功 · 高数值+特性全解锁';
          cls = 'great';
        } else if (m.kills >= 1 || m.assists >= 1 || m.damageDealt >= 12) {
          badge = '✓ 已达标 · 归队可领悟借壳';
          cls = 'solid';
        }
        const fromLabel = loan.from === 'A' ? '甲' : '乙';
        const toLabel = loan.to === 'A' ? '甲' : '乙';
        return `<button type="button" class="bl-loan-row ${cls}" data-bl-focus="${escapeHtml(loan.uid)}">
          <div class="bl-loan-row-top">
            <span class="bl-loan-route">${fromLabel}→${toLabel}</span>
            <b>${escapeHtml(unitDisplayName(u))}</b>
            <span class="bl-loan-stat">杀${m.kills} 助${m.assists} 伤${m.damageDealt}</span>
          </div>
          <div class="bl-loan-badge">${badge}</div>
        </button>`;
      })
      .filter(Boolean)
      .join('');
    if (!rows) return '';
    return `<div class="bl-loan-title">借兵战功追踪</div><div class="bl-loan-rows">${rows}</div>`;
  };

  /* ------------------------------------------------------------------ 渲染 */

  const render = (effects?: Pick<BoardUi, 'movePath' | 'impacts' | 'hpDrops'>): void => {
    if (disposed) return;
    const me = activeSeat();
    if (!finished) syncBgmForState(state, me, { expedition: true, boss: stage.kind === 'boss', customResult: true });
    refreshSelection();
    const view = playerView(state, me);
    const hatch = hatchChoices();
    const placingEgg = !!hatch?.cells.length;

    // 复用主界面完全一致的战术威胁计算：蓝格 reach + 红格可攻击范围 threat + 红框敌军目标 targets
    const curSelected = selectedUnit();
    const viewSelected = curSelected ? view.state.units.find((u) => u.id === curSelected.id) : undefined;
    const showsThreat =
      !!curSelected &&
      curSelected.owner === state.current &&
      isHumanSeat(state.current) &&
      !busy &&
      !finished &&
      !curSelected.acted &&
      !pendingSkill &&
      !placingEgg;
    const tactics = boardTactics(view.state, reach.length || showsThreat ? viewSelected : undefined, EARTH);
    const threat = showsThreat ? tactics?.threat() ?? [] : [];

    const ui: BoardUi = {
      ...effects,
      boardZoom,
      me,
      selectedId: inspectedId ?? selectedId,
      selectedCityId: null,
      reach: placingEgg ? [] : reach,
      targets: placingEgg ? [] : targets,
      siegeTargets: [],
      aimTiles: placingEgg ? [] : skillAim,
      placingEgg,
      placeable: hatch?.cells ?? [],
      threat,
      unitBadges: buildUnitBadges(),
    };

    renderActiveBoard(
      boardEl,
      view,
      ui,
      boardRotation.camera,
      () => {
        fitDirty = true;
        render();
      },
      terrainRelief,
    );
    boardRotation.syncAngleControls();
    applyFit();

    const canUndoNow = isHumanSeat(state.current) && !busy && !finished && (online ? onlineCanUndo : undoStack.length > 0);
    updateBattleStatus(statusEl, state, me, canUndoNow);
    updateTopbarChrome();

    const selKey = `${inspectedId ?? selectedId ?? ''}|${selectedTile?.x ?? ''},${selectedTile?.y ?? ''}`;
    const selChanged = selKey !== lastSelKey;
    lastSelKey = selKey;
    const shown = inspectedUnit() ?? null;
    renderPanel(sideEl, {
      view,
      eggHint: hatch,
      me,
      selectedUnit: shown,
      ...(shown ? { unitTab: unitTabFor === shown.id ? unitTab : 'base' } : {}),
      selectedCityId: null,
      selectedTile,
      activeBoard: EARTH,
      forceMode,
      battleStatusInHeader: true,
      combatInspectMode: previewMode,
      combatTargetCount: targets.length,
      opsOpen,
      logOpen,
      canUndo: canUndoNow,
      opsHtml: `
        <div class="hint">
          <b>借兵还将规则</b>：甲方（A）与乙方（B）同盟共战，消灭全部敌军即胜。<br />
          <b>棋盘提示</b>：蓝格为移动范围，红格为可攻击范围，红框为当前射程内敌军。<br />
          <b>借兵建功</b>：带「借」标单位打出伤害、助攻或击杀，归队即可学走寄宿方招牌特性并借回高维数值。<br />
          <b>查看与强制</b>：右键棋盘或点上方小徽章可只看不打；<kbd>Alt</kbd>/<kbd>Shift</kbd> 触发强制移动/攻击。
        </div>`,
    });

    // 侧栏顶部叠加：甲/乙/敌小徽章带 + 借兵战功追踪卡 + 选中单位「借兵与杂交档案」（严格走主主题 token，每次先摘旧节点防重复）
    for (const old of sideEl.querySelectorAll(':scope > .bl-army-bar, :scope > .bl-loan-card, :scope > .bl-unit-lineage')) {
      old.remove();
    }
    const detail = sideEl.querySelector<HTMLElement>('.card-detail');
    const hasSel = !!(shown || selectedTile);
    let anchor: HTMLElement | null = null;
    const armyHtml = armyBarHtml();
    if (armyHtml) {
      const bar = document.createElement('div');
      bar.className = 'bl-army-bar';
      bar.innerHTML = armyHtml;
      sideEl.prepend(bar);
      anchor = bar;
    }
    const loanHtml = loanCardHtml();
    if (loanHtml) {
      const card = document.createElement('div');
      card.className = 'bl-loan-card';
      card.innerHTML = loanHtml;
      if (anchor) sideEl.insertBefore(card, anchor.nextSibling);
      else sideEl.prepend(card);
      anchor = card;
    }
    if (hasSel && detail) {
      if (anchor) sideEl.insertBefore(detail, anchor.nextSibling);
      else sideEl.prepend(detail);
      anchor = detail;
    }
    const lineageHtml = unitLineageCardHtml(shown);
    if (lineageHtml) {
      const lineage = document.createElement('div');
      lineage.className = 'bl-unit-lineage';
      lineage.innerHTML = lineageHtml;
      if (anchor) sideEl.insertBefore(lineage, anchor.nextSibling);
      else sideEl.prepend(lineage);
    }
    if (selChanged) sideEl.scrollTop = 0;

    // 移动端抽屉标题与强制模式提示条
    const title = hatch?.title ?? idleTitle;
    const caption = hatch?.caption ?? idleCaption;
    if (drawerTitle && drawerTitle.textContent !== title) drawerTitle.textContent = title;
    if (drawerCaption && drawerCaption.textContent !== caption) drawerCaption.textContent = caption;

    forceFlagEl.hidden = forceMode === null && !pendingSkill;
    forceFlagEl.textContent = pendingSkill
      ? '正在选技能落点：点高亮格施法，点别处取消'
      : forceMode === 'move'
        ? '强制移动：点可达格就走上去（压在别人身上也行）· 再点按钮退出'
        : forceMode === 'attack'
          ? '强制攻击：点目标就开火（含身下那个）· 再点按钮退出'
          : '';
  };

  /* ---------------------------------------------------------------- 动作与结算 */

  const checkEnd = (): boolean => {
    const out = battleOutcome(state);
    if (!out) return false;
    finished = true;
    setCombatPreview(null);
    playChime(chimeVolume);
    const report = finalizeBattleReport(tracker, state, out === 'win');
    flash(out === 'win' ? '战斗胜利！准备结算战利品与还将…' : '全军覆没，本次远征结束…');
    window.setTimeout(() => {
      if (!disposed) handlers.onDone(report);
    }, 650);
    return true;
  };

  const applyRemoteOnlineRoom = (room: BorrowOnlineRoom): void => {
    if (disposed || !online) return;
    if (!room.battle || !room.run || room.run.phase !== 'battle') {
      finished = true;
      return;
    }
    const prev = state;
    const prevSeat = prev.current;
    hydrateOnlineBattle(room, room.battle);
    const ev = room.battle.lastEvent;
    if (ev && ev.seq !== lastOnlineEventSeq) {
      lastOnlineEventSeq = ev.seq;
      if (ev.seat !== online.mySeat) {
        const hpDrops = collectHpDrops(prev, state);
        const impacts = unitImpacts(state, hpDrops, null);
        render({ hpDrops, impacts });
        refreshAngledBoardMotion(boardEl);
        if (ev.summary) flash(ev.summary);
        if (prevSeat !== online.mySeat && state.current === online.mySeat) {
          playChime(chimeVolume);
        }
        return;
      }
    }
    render();
  };

  const unsubscribeOnline = online ? online.subscribe(applyRemoteOnlineRoom) : null;

  const undo = (): void => {
    if (busy || finished || !isHumanSeat(state.current)) return;
    if (online) {
      if (!onlineCanUndo) return;
      busy = true;
      render();
      void online
        .submitUndo()
        .then((room) => {
          if (disposed) return;
          if (room.battle) hydrateOnlineBattle(room, room.battle);
          selectedId = null;
          inspectedId = null;
          pendingSkill = null;
          skillAim = [];
          forceMode = null;
          setCombatPreview(null);
          flash('已撤回一步');
        })
        .catch((err: unknown) => {
          if (!disposed) flash(err instanceof Error ? err.message : '撤回失败');
        })
        .finally(() => {
          busy = false;
          if (!disposed && !finished) render();
        });
      return;
    }
    if (undoStack.length === 0) return;
    state = undoStack.pop()!;
    selectedId = null;
    inspectedId = null;
    pendingSkill = null;
    skillAim = [];
    forceMode = null;
    setCombatPreview(null);
    render();
    flash('已撤回一步');
  };

  const commitAction = (action: Action, recordUndo: boolean): boolean => {
    if (finished || disposed) return false;
    if (online) {
      if (busy || state.current !== online.mySeat) return false;
      const prev = state;
      const localCheck = applyAction(prev, action);
      if (!localCheck.ok) {
        if (localCheck.reason) flash(localCheck.reason);
        return false;
      }
      setCombatPreview(null);
      busy = true;
      const me = online.mySeat;
      const beforeView = hasActionFeedback(action) ? playerView(prev, me) : null;
      void online
        .submitAction(action)
        .then((room) => {
          if (disposed) return;
          if (room.battle) {
            hydrateOnlineBattle(room, room.battle);
            lastOnlineEventSeq = room.battle.lastEvent?.seq ?? lastOnlineEventSeq;
            const movePath = actionMovePath(action, localCheck.movePath);
            const hpDrops = collectHpDrops(prev, state);
            const impacts = unitImpacts(state, hpDrops, isCombatAction(action) ? action.unitId : null);
            if (action.type === 'ATTACK') playChime(chimeVolume * 0.7);
            if (action.type === 'END_TURN') {
              selectedId = null;
              inspectedId = null;
              pendingSkill = null;
              skillAim = [];
              forceMode = null;
            }
            render({ movePath, impacts, hpDrops });
            if (beforeView) {
              const afterView = playerView(state, me);
              const note = actionFeedback(beforeView, afterView, action, localCheck.combatDefeats);
              if (note) {
                flash(note);
                if (isCombatAction(action)) {
                  const cues = combatResultCues(beforeView, afterView, action, localCheck.combatDefeats);
                  if (cues.length > 0) paintCombatCues(boardEl, cues, 'result');
                }
              }
            }
            refreshAngledBoardMotion(boardEl);
          } else {
            finished = true;
            playChime(chimeVolume);
          }
        })
        .catch((err: unknown) => {
          if (!disposed) flash(err instanceof Error ? err.message : '操作同步失败');
        })
        .finally(() => {
          busy = false;
          if (!disposed && !finished) render();
        });
      return true;
    }

    const prev = state;
    const res = applyAction(prev, action);
    if (!res.ok) {
      if (recordUndo && res.reason) flash(res.reason);
      return false;
    }
    if (recordUndo) {
      undoStack.push(prev);
      if (undoStack.length > UNDO_LIMIT) undoStack.shift();
    }
    setCombatPreview(null);
    const me = activeSeat();
    const beforeView = hasActionFeedback(action) ? playerView(prev, me) : null;
    recordBattleStep(tracker, prev, res.state, action);
    state = res.state;
    const afterView = playerView(state, activeSeat());

    const movePath = actionMovePath(action, res.movePath);
    const hpDrops = collectHpDrops(prev, state);
    const impacts = unitImpacts(state, hpDrops, isCombatAction(action) ? action.unitId : null);
    if (action.type === 'ATTACK') playChime(chimeVolume * 0.7);

    if (action.type === 'END_TURN') {
      selectedId = null;
      inspectedId = null;
      pendingSkill = null;
      skillAim = [];
      forceMode = null;
      undoStack.length = 0;
    }
    render({ movePath, impacts, hpDrops });
    if (beforeView) {
      const note = actionFeedback(beforeView, afterView, action, res.combatDefeats);
      if (note) {
        if (recordUndo) flash(note);
        if (isCombatAction(action)) {
          const cues = combatResultCues(beforeView, afterView, action, res.combatDefeats);
          if (cues.length > 0) paintCombatCues(boardEl, cues, 'result');
        }
      }
    }
    refreshAngledBoardMotion(boardEl);
    if (checkEnd()) return true;

    if (!isHumanSeat(state.current)) {
      void runAiLoop();
    } else if (action.type === 'END_TURN' && run.controlMode === 'hotseat') {
      flash(state.current === 'A' ? '轮到甲方指挥！' : '轮到乙方指挥！');
    }
    return true;
  };

  const tryCombat = (action: CombatAction): void => {
    const me = activeSeat();
    if (shouldConfirmCombat(action, touchCombatInput, previewMode)) {
      const forecast = forecastCombat(playerView(state, me), me, action);
      setCombatPreview(forecast);
      if (!forecast) flash('当前无法预览这次攻击，请重新选择单位和目标');
      return;
    }
    commitAction(action, true);
  };

  const castSkill = (unitId: string, skillId: string, input?: string): void => {
    if (busy || finished || !isHumanSeat(state.current)) return;
    const unit = state.units.find((u) => u.id === unitId && u.hp > 0);
    if (!unit || unit.owner !== state.current) return;
    const info = activeSkillsOf(state, unit).find((k) => k.def.id === skillId);
    if (!info) return;
    if (!info.ready) {
      flash(info.notReadyReason ?? '这个技能还不能用');
      return;
    }
    if (info.def.input && input === undefined) {
      const v = window.prompt(info.def.input.label);
      if (v === null) return;
      input = v;
    }
    const targeting = info.def.targeting;
    if (targeting === 'point' || targeting === 'direction') {
      setCombatPreview(null);
      pendingSkill = { unitId, skillId, targeting };
      skillAim =
        targeting === 'direction'
          ? [
              [0, -1],
              [0, 1],
              [-1, 0],
              [1, 0],
            ]
              .map(([dx, dy]) => {
                const x = unit.x + (dx as number);
                const y = unit.y + (dy as number);
                return x >= 0 && y >= 0 && x < earthW(state) && y < earthH(state) ? y * earthW(state) + x : -1;
              })
              .filter((i) => i >= 0)
          : [];
      flash(targeting === 'point' ? '点地图上任意一格施法（点自己脚下取消）' : '点四个方向之一施法');
      render();
      return;
    }
    commitAction(
      {
        type: 'HERO_SKILL',
        unitId,
        skillId,
        targetX: unit.x,
        targetY: unit.y,
        ...(input !== undefined ? { input } : {}),
      },
      true,
    );
  };

  /* ------------------------------------------------------------------ AI 回合 */

  const waitWhilePaused = async (): Promise<void> => {
    while (paused && !disposed && !finished) await sleep(120);
  };

  const runAiLoop = async (): Promise<void> => {
    if (busy || finished || disposed) return;
    busy = true;
    render();
    try {
      const engine = await aiEngines.v3();
      while (!disposed && !finished && !isHumanSeat(state.current)) {
        await waitWhilePaused();
        if (disposed || finished) break;
        const seat = state.current;
        const guard = aiStallGuard();
        const rejected = new Set<string>();
        const budget = { ...DEFAULT_BUDGET, maxRecruit: 0, recruited: 0, upgraded: 0 };
        let steps = 0;

        while (!disposed && !finished && state.current === seat && steps < AI_MAX_STEPS) {
          await waitWhilePaused();
          if (disposed || finished) break;
          steps += 1;
          const egg = eggPlacement(state);
          if (egg && egg.cells.length > 0 && state.pendingEgg?.owner === seat) {
            const idx = egg.cells[0]!;
            const x = idx % earthW(state);
            const y = Math.floor(idx / earthW(state));
            if (!commitAction({ type: 'PLACE_EGG', x, y }, false)) break;
            const delay = AI_SPEEDS[speedIdx]!.ms;
            if (delay > 0) await sleep(delay);
            continue;
          }

          const picked = aiNextCheckedAction(state, engine, budget, rejected);
          if (!picked || picked.type === 'END_TURN') {
            commitAction({ type: 'END_TURN' }, false);
            break;
          }
          const key = aiActionKey(picked);
          if (!commitAction(picked, false)) {
            if (rejected.has(key)) {
              commitAction({ type: 'END_TURN' }, false);
              break;
            }
            rejected.add(key);
            continue;
          }
          rejected.clear();
          if (guard.note(key, aiProgressFingerprint(state))) {
            commitAction({ type: 'END_TURN' }, false);
            break;
          }
          const delay = AI_SPEEDS[speedIdx]!.ms;
          if (delay > 0) await sleep(delay);
        }
        if (!disposed && !finished && state.current === seat) {
          commitAction({ type: 'END_TURN' }, false);
        }
      }
    } finally {
      busy = false;
      if (!disposed && !finished) {
        render();
        playChime(chimeVolume);
        if (run.controlMode === 'hotseat') {
          flash(state.current === 'A' ? '轮到甲方指挥！' : '轮到乙方指挥！');
        }
      }
    }
  };

  /* ---------------------------------------------------------------- 棋盘交互 */

  boardEl.addEventListener('pointerdown', (event) => {
    touchCombatInput = isCombatTouchPointer(event);
  });
  boardEl.addEventListener('pointercancel', () => {
    touchCombatInput = false;
  });

  const onBoardClick = (ev: MouseEvent): void => {
    if (finished || disposed) return;
    const humanNow = isHumanSeat(state.current) && !busy;
    const wantMove = forceMode === 'move' || ev.altKey;
    const wantAttack = forceMode === 'attack' || ev.shiftKey;
    const hatch = hatchChoices();
    const canPickTarget = humanNow && !wantMove && !pendingSkill && !hatch?.cells.length;
    /* 有「碾压」的单位：点可达格**优先移动**（2027-01-02）——先拿原始命中，是可达格
     * 就用它，不让 targets 把这一下改写成"攻击"（想打就 Shift / 强制攻击）。 */
    let coords =
      coordsFromEvent(ev, canPickTarget ? targets : undefined) ??
      cellAtPoint(boardEl, ev.clientX, ev.clientY);
    if (!coords) return;
    if (canPickTarget && !wantAttack && humanNow) {
      const curUnit = selectedUnit();
      const raw = coordsFromEvent(ev) ?? cellAtPoint(boardEl, ev.clientX, ev.clientY);
      if (curUnit && raw && hasCrushAbility(state, curUnit)) {
        const rawIdx = raw.y * earthW(state) + raw.x;
        if (reach.includes(rawIdx)) coords = raw;
      }
    }
    const { x, y } = coords;
    const idx = y * earthW(state) + x;

    // 1) 孵化选格优先
    if (humanNow && hatch?.cells.length) {
      if (hatch.cells.includes(idx)) commitAction({ type: 'PLACE_EGG', x, y }, true);
      else flash(hatch.caption);
      return;
    }

    // 2) 技能落点
    if (humanNow && pendingSkill) {
      const { unitId, skillId, targeting } = pendingSkill;
      const caster = state.units.find((u) => u.id === unitId);
      const onSelf = !!caster && caster.x === x && caster.y === y;
      const picked = targeting === 'point' ? !onSelf : skillAim.includes(idx);
      pendingSkill = null;
      skillAim = [];
      if (!picked) {
        flash('已取消施法');
        render();
        return;
      }
      commitAction({ type: 'HERO_SKILL', unitId, skillId, targetX: x, targetY: y }, true);
      return;
    }

    const cur = selectedUnit();
    const stack = stackAt(x, y);

    // 3) 强制移动 / 强制攻击
    if (humanNow && wantMove) {
      if (!cur) {
        flash('先选中一个兵，再点强制移动');
        return;
      }
      if (reach.includes(idx)) commitAction({ type: 'MOVE', unitId: cur.id, x, y }, true);
      else flash('这一格不在可达范围里');
      return;
    }

    if (humanNow && cur && targets.length > 1) {
      const options = stack.filter((u) => targets.includes(u.id));
      if (options.length > 1) {
        chooseStackTarget(state, options, (targetId) => {
          if (selectedUnit() === cur && targets.includes(targetId)) {
            tryCombat({ type: 'ATTACK', unitId: cur.id, targetId, x, y });
          }
        });
        return;
      }
    }

    if (humanNow && wantAttack) {
      if (!cur) {
        flash('先选中一个兵，再点强制攻击');
        return;
      }
      const targetId = coords.targetUnitId ?? stack.find((u) => targets.includes(u.id))?.id;
      if (targetId && targets.includes(targetId)) {
        tryCombat({ type: 'ATTACK', unitId: cur.id, targetId, x, y });
      } else {
        flash(cur.acted ? '它这一回合已经打过了' : '这一格没有能打的目标');
      }
      return;
    }

    // 4) 已选中我方当前行动席单位：先攻 → 再移
    if (humanNow && cur) {
      const hitId =
        coords.targetUnitId && targets.includes(coords.targetUnitId)
          ? coords.targetUnitId
          : stack.find((u) => targets.includes(u.id))?.id;
      if (hitId) {
        tryCombat({ type: 'ATTACK', unitId: cur.id, targetId: hitId, x, y });
        return;
      }
      if (reach.includes(idx)) {
        commitAction({ type: 'MOVE', unitId: cur.id, x, y }, true);
        return;
      }
    }

    // 5) 选中或查看单位 / 空地地形
    const direct = coords.targetUnitId ? state.units.find((u) => u.id === coords.targetUnitId && u.hp > 0) : undefined;
    const clicked = direct ?? pickUnitAt(x, y);
    if (clicked) {
      inspectedId = clicked.id;
      selectedId = humanNow && clicked.owner === state.current ? clicked.id : null;
      selectedTile = null;
    } else {
      selectedId = null;
      inspectedId = null;
      selectedTile = { x, y };
    }
    setCombatPreview(null);
    render();
  };

  const onBoardContextMenu = (ev: MouseEvent): void => {
    if (finished || disposed) return;
    const coords = coordsFromEvent(ev) ?? cellAtPoint(boardEl, ev.clientX, ev.clientY);
    if (!coords) return;
    const u = pickUnitAt(coords.x, coords.y);
    if (!u) return;
    ev.preventDefault();
    inspectedId = u.id;
    selectedId = isHumanSeat(state.current) && !busy && u.owner === state.current ? u.id : null;
    selectedTile = null;
    setCombatPreview(null);
    render();
  };

  boardEl.addEventListener('click', onBoardClick);
  boardEl.addEventListener('contextmenu', onBoardContextMenu);

  /* ------------------------------------------------------------ 顶栏与侧栏委托 */

  rootEl.tabIndex = -1;
  rootEl.addEventListener('keydown', (e) => {
    if (finished || disposed || isRecordingKeybinding()) return;
    if (matchesShortcut(e, 'undo')) {
      e.preventDefault();
      undo();
    } else if (e.key === 'Escape') {
      selectedId = null;
      inspectedId = null;
      selectedTile = null;
      pendingSkill = null;
      skillAim = [];
      forceMode = null;
      setCombatPreview(null);
      render();
    }
  });

  rootEl.addEventListener('click', (ev) => {
    const target = ev.target as HTMLElement | null;
    if (!target) return;

    const actBtn = target.closest<HTMLElement>('[data-act]');
    const actName = actBtn?.dataset.act;

    // 视角与缩放
    switch (actName) {
      case 'board-angle':
        boardRotation.toggleBoardAngle();
        return;
      case 'board-angle-left':
        boardRotation.rotateBoardAngle(-Math.PI / 6);
        return;
      case 'board-angle-right':
        boardRotation.rotateBoardAngle(Math.PI / 6);
        return;
      case 'board-angle-reset':
        boardRotation.resetBoardAngle();
        return;
      case 'zoom-fit':
        setZoom(1);
        return;
      case 'zoom-in':
        zoomStep(1);
        return;
      case 'zoom-out':
        zoomStep(-1);
        return;
    }

    // 攻击预览确认/取消
    const combatAct = target.closest<HTMLElement>('[data-combat]')?.dataset.combat;
    if (combatAct === 'cancel') {
      setCombatPreview(null);
      return;
    }
    if (combatAct === 'confirm' && pendingCombat) {
      const { action } = pendingCombat;
      if (action.unitId !== selectedId || !commitAction(action, true)) setCombatPreview(null);
      return;
    }

    // 侧栏顶部小徽章选中
    const pickId = target.closest<HTMLElement>('[data-pick-unit]')?.dataset.pickUnit;
    if (pickId) {
      const u = state.units.find((x) => x.id === pickId && x.hp > 0);
      if (u) {
        inspectedId = u.id;
        selectedId = isHumanSeat(state.current) && !busy && u.owner === state.current ? u.id : null;
        selectedTile = null;
        setCombatPreview(null);
        render();
      }
      return;
    }

    // 借兵战功追踪卡点击定位
    const focusUid = target.closest<HTMLElement>('[data-bl-focus]')?.dataset.blFocus;
    if (focusUid) {
      const found = state.units.find(
        (u) => u.hp > 0 && (tracker.unitIdToUid.get(u.id) === focusUid || uidFromVariantType(u.type) === focusUid),
      );
      if (found) {
        inspectedId = found.id;
        selectedId = isHumanSeat(state.current) && !busy && found.owner === state.current ? found.id : null;
        selectedTile = null;
        setCombatPreview(null);
        render();
      }
      return;
    }

    // 主面板标准 data-act 动作
    if (actName === 'copy-invite' && online) {
      online.onCopyInvite();
      flash(`已复制房码 ${online.roomCode} 邀请链接`);
      return;
    }
    if (actName === 'settings') {
      openBattleSettings();
      return;
    }
    if (actName === 'pause') {
      paused = !paused;
      render();
      return;
    }
    if (actName === 'speed') {
      speedIdx = (speedIdx + 1) % AI_SPEEDS.length;
      render();
      return;
    }
    if (actName === 'focus-ready') {
      if (!isHumanSeat(state.current) || busy || finished) return;
      const list = readyUnits(state, state.current);
      if (list.length === 0) return;
      const chosen = list[readyCursor % list.length]!;
      readyCursor = (readyCursor + 1) % list.length;
      selectedId = chosen.id;
      inspectedId = chosen.id;
      selectedTile = null;
      setCombatPreview(null);
      render();
      return;
    }
    if (actName === 'unit-tab') {
      const tab = actBtn?.dataset.tab === 'pack' ? 'pack' : actBtn?.dataset.tab === 'action' ? 'action' : 'base';
      const curId = inspectedUnit()?.id ?? null;
      if (unitTab === tab && unitTabFor === curId) return;
      unitTab = tab;
      unitTabFor = curId;
      render();
      return;
    }
    if (actName === 'end-turn') {
      if (busy || finished || !isHumanSeat(state.current)) return;
      commitAction({ type: 'END_TURN' }, false);
      return;
    }
    if (actName === 'undo') {
      undo();
      return;
    }
    if (actName === 'surrender') {
      if (finished) return;
      if (window.confirm('确认放弃当前战斗并结束本局「借兵还将」吗？')) {
        if (online) {
          busy = true;
          void online
            .submitSurrender()
            .catch((err: unknown) => {
              if (!disposed) flash(err instanceof Error ? err.message : '认输请求失败');
            })
            .finally(() => {
              busy = false;
            });
          return;
        }
        finished = true;
        handlers.onDone(finalizeBattleReport(tracker, state, false));
      }
      return;
    }
    if (actName === 'force-move') {
      forceMode = forceMode === 'move' ? null : 'move';
      setCombatPreview(null);
      pick = null;
      render();
      return;
    }
    if (actName === 'force-attack') {
      forceMode = forceMode === 'attack' ? null : 'attack';
      setCombatPreview(null);
      pick = null;
      render();
      return;
    }
    if (actName === 'combat-aim') {
      previewMode = !previewMode;
      setCombatPreview(null);
      render();
      return;
    }
    if (actName === 'drawer-toggle') {
      const open = drawerEl.dataset.expanded !== 'true';
      drawerEl.dataset.expanded = String(open);
      const btn = drawerEl.querySelector<HTMLElement>('[data-act="drawer-toggle"]');
      btn?.setAttribute('aria-expanded', String(open));
      const stateNode = drawerEl.querySelector<HTMLElement>('.drawer-state');
      if (stateNode) stateNode.textContent = open ? '收起' : '展开详情';
      return;
    }
    if (actName === 'hero-skill') {
      const skillId = actBtn?.dataset.skill;
      const unitId = actBtn?.dataset.id;
      if (!skillId || !unitId) return;
      const item = target.closest<HTMLElement>('.skill-item');
      const inputEl = item?.querySelector<HTMLInputElement>('.skill-input');
      castSkill(unitId, skillId, inputEl ? inputEl.value : undefined);
      return;
    }
    if (actName === 'unit-action') {
      const actionId = actBtn?.dataset.action;
      const unitId = actBtn?.dataset.id;
      if (actionId && unitId) commitAction({ type: 'UNIT_ACTION', unitId, actionId }, true);
      return;
    }
  });

  // 折叠卡片记忆（操作说明 / 战报）
  sideEl.addEventListener(
    'toggle',
    (e) => {
      const el = e.target as HTMLElement | null;
      if (!el || !el.classList.contains('card-fold')) return;
      if (el.dataset.fold === 'ops' || !el.dataset.fold) opsOpen = (el as HTMLDetailsElement).open;
      if (el.dataset.fold === 'log') logOpen = (el as HTMLDetailsElement).open;
    },
    true,
  );

  // 放大后鼠标拖曳平移棋盘
  let dragging = false;
  let dragFrom = { x: 0, y: 0, left: 0, top: 0 };
  boardScrollEl.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || boardZoom <= 1) return;
    dragging = true;
    dragFrom = { x: e.clientX, y: e.clientY, left: boardScrollEl.scrollLeft, top: boardScrollEl.scrollTop };
    boardScrollEl.classList.add('dragging');
  });
  boardScrollEl.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    boardScrollEl.scrollLeft = dragFrom.left - (e.clientX - dragFrom.x);
    boardScrollEl.scrollTop = dragFrom.top - (e.clientY - dragFrom.y);
  });
  const endDrag = (): void => {
    dragging = false;
    boardScrollEl.classList.remove('dragging');
  };
  boardScrollEl.addEventListener('pointerup', endDrag);
  boardScrollEl.addEventListener('pointercancel', endDrag);
  boardScrollEl.addEventListener('pointerleave', endDrag);

  const ro =
    typeof ResizeObserver !== 'undefined'
      ? new ResizeObserver(() => {
          fitDirty = true;
          applyFit();
        })
      : null;
  ro?.observe(boardWrapEl);

  const onResize = (): void => {
    fitDirty = true;
    applyFit();
  };
  window.addEventListener('resize', onResize);

  // 首帧渲染
  render();
  if (run.controlMode === 'hotseat') {
    flash('第一轮 · 甲方先行');
  }
  window.setTimeout(() => {
    if (!disposed) rootEl.focus();
  }, 0);

  return () => {
    disposed = true;
    unsubscribeOnline?.();
    settingsDialog?.close();
    clearActionFeedback();
    angleEvents.abort();
    ro?.disconnect();
    window.removeEventListener('resize', onResize);
    boardEl.removeEventListener('click', onBoardClick);
    boardEl.removeEventListener('contextmenu', onBoardContextMenu);
    host.classList.remove('bl-battle-host');
    rootContainer?.classList.remove('bl-in-battle');
    host.innerHTML = '';
  };
}
