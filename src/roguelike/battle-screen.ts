import { stackRank, layerName, chooseStackTarget, hasCrushAbility } from '../ui/unit-stack.ts';
/**
 * 战斗屏：**照抄战役模式的那一套**，只删掉肉鸽用不到的部分。
 *
 * 2026-11-28 重做。上一版是自己画了一条顶栏 + 右侧四张卡（我军/战况/技能/操作），
 * 看着"能用"，但和本体是两套东西：单位详情只有五行字、没有地形卡、没有城卡、
 * 没有技能输入框、没有天气/灵气的扩展面板、没有攻击预览与缩放。玩家每换一个模式
 * 就得重学一遍界面。
 *
 * 现在的做法不是"照着战役的样子再画一遍"，而是**直接用战役的组件**：
 *   · 侧栏 → `ui/panel.ts` 的 `renderPanel`（回合徽章、资源、席位、单位/城/地形卡、
 *     技能、扩展面板、战报、结束行动、认输，全是同一份实现）；
 *   · 顶栏 → `topbarShell` 里那些类的子集（回合、关卡目标、扩展徽章、棋盘视图）；
 *   · 资源条 → `battleStatusShell` / `updateBattleStatus`（金币、每回合、撤回）；
 *   · 棋盘 → `ui/board.ts`（连同缩放、强制模式、棋盘视图染色）。
 *
 * 删掉的是战役里有、肉鸽没有对应玩法的：联机、回放、上帝模式、迷雾开关、
 * 选卡、指挥官、战报上传、城市生产/升级（前三层玩家没有城）。
 *
 * 肉鸽自己只有三样要补：
 *   1. **出征军**没有城 —— 所以胜负看"战斗单位打光"，不是"城全丢"；
 *   2. **守城战的波次**在敌方回合结束时往 `state.units` 追加（不碰规则层）；
 *   3. **场外交涉**（中立单位）—— 战役里没有这种东西，单独补一张小卡。
 */
import { earthW, earthH } from '../core/query.ts';
import { aiEngines } from '../core/ai-loader.ts';
import { AI_MAX_STEPS, DEFAULT_BUDGET, aiActionKey, aiProgressFingerprint, aiStallGuard } from '../core/ai-meta.ts';
import { aiNextCheckedAction } from '../core/ai-action.ts';
import type { AiBudget } from '../core/ai-meta.ts';
import { EARTH } from '../core/board.ts';
import { eggPlacement } from '../ui/egg-placement.ts';
import { activeExpansions } from '../core/expansions.ts';
import {
  applyAction,
  attackableTargets,
  cityAt,
  cityById,
  activeSkillsOf,
  maxHpOf,
  reachableTiles,
  siegeTargets,
  unitsAtOn,
  unitsOf,
  utype,
} from '../core/rules.ts';
import { playerView } from '../core/fog.ts';
import { cellAtPoint, coordsFromEvent, fitBoardBox, paintCombatCues, refreshAngledBoardMotion, renderActiveBoard } from '../ui/board.ts';
import { isRecordingKeybinding, matchesShortcut } from '../ui/keybindings.ts';
import { computePerspectiveMetrics } from '../ui/angled-camera.ts';
import { boardAngleControlsHtml, createBoardRotation } from '../ui/board-rotation.ts';
import { createBoardTactics } from '../ui/board-tactics.ts';
import { loadTerrainRelief, saveTerrainRelief } from '../ui/terrain-relief.ts';
import { openSettingsDialog } from '../ui/settings.ts';
import { chimeLabel, loadChimeVolume, playChime } from '../ui/sound.ts';
import { resetMatchBgm, syncBgmForState } from '../ui/bgm.ts';
import { currentUiMotionPreference, UI_MOTION_EVENT } from '../ui/theme.ts';
import { manualBooks, openManualChooser } from '../ui/books.ts';
import { manualToolsAvailable } from '../ui/manual-dev.ts';
import { openFeedbackPanel } from '../ui/feedback.ts';
import { uiIcon } from '../ui/icons.ts';
import type { BoardUi } from '../ui/board.ts';
import {
  actionFeedback,
  actionMovePath,
  cityAttackAt,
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
import type { CombatAction, CombatCue, CombatForecast } from '../ui/combat-feedback.ts';
import {
  battleStatusShell,
  renderPanel,
  updateBattleStatus,
} from '../ui/panel.ts';
import type { Action, ActionResult, GameState, Unit } from '../core/types.ts';
import { buildBattle, baseTypeOf, outcomeOf, resultOf, spawnWave } from './battle.ts';
import type { BattleInit, BattleResult } from './types.ts';
import { growthOf, unitName } from './data.ts';
import { isBetaChannel } from '../core/channel.ts';
import { notifyBetaDevtools, type Rogue2BattleBetaHooks } from '../ui/beta-devtools-bridge.ts';

const sleep = (ms: number): Promise<void> => new Promise((r) => window.setTimeout(r, ms));
/** 撤回上限：一回合里走不到这么多步，够用又不会把内存拖大 */
const UNDO_LIMIT = 40;

/** AI 每步之间的停顿（毫秒）：慢 / 正常 / 快 */
const AI_SPEEDS = [
  { label: '慢', ms: 110 },
  { label: '正常', ms: 45 },
  { label: '快', ms: 0 },
] as const;

/** 缩放档位（和本体同一个序列） */
const ZOOM_STEPS = [1, 1.35, 1.8, 2.4] as const;

interface BattleHandlers {
  onDone: (result: BattleResult) => void;
  onBetaHooks?: (hooks: Rogue2BattleBetaHooks | null) => void;
}

export function mountBattle(host: HTMLElement, init: BattleInit, handlers: BattleHandlers): () => void {
  let state: GameState = buildBattle(init);
  const boardTactics = createBoardTactics();
  /** 选中**自己的**单位（决定可达格/可攻击目标，能下指令） */
  let selectedId: string | null = null;
  /**
   * 正在**查看**的单位（可以是敌人）。
   *
   * 和 `selectedId` 分开是必须的：点敌人只是想看它的射程/护甲/技能，
   * 不应该让「攻击」按钮拿着敌人的 id 去发指令；而点自己的兵时两者相同。
   */
  let inspectedId: string | null = null;
  let lastSelKey = '';
  let selectedCityId: string | null = null;
  let selectedTile: { x: number; y: number } | null = null;
  let reach: number[] = [];
  let targets: string[] = [];
  let sieges: string[] = [];
  let busy = false;
  let aiError: string | null = null;
  resetMatchBgm();
  let finished = false;
  let disposed = false;
  let paused = false;
  let aiFrozen = false;
  let skipRequested = false;
  let speedIdx = 1;
  let boardZoom = 1;
  let activeView: string | null = null;
  let opsOpen = true;
  let logOpen = true;
  /** 撤回栈：每次我方动作之前压一份，结束回合清空（和本体一个口径） */
  const undoStack: GameState[] = [];
  /** 敌人这一场已经补了几个兵（`AiBudget.maxRecruit` 是**每回合**的额度，得自己累计） */
  let enemyRecruited = 0;
  /** 守城战：下一波还没到的那一波 */
  let waveIdx = 0;
  /** 三席守城：B 是友军、C 是攻方；两席局敌人仍是 B */
  const foeSeat = init.allyCity ? ('C' as const) : ('B' as const);
  /** 这一局几个席位：回合按"每人一次"算，不能写死 /2 */
  const passiveSeats = Object.entries(state.config.level?.seats?.state ?? {})
    .filter(([, st]) => st !== 'active')
    .map(([p]) => p);
  const seats = Math.max(1, (state.config.playerCount ?? 2) - passiveSeats.length);
  const roundsNow = (): number => Math.ceil(state.turn / seats);

  /** 正在等落点的技能（和本体一个节奏：点技能 → 点地图） */
  let pendingSkill: { unitId: string; skillId: string; targeting: 'point' | 'direction' } | null = null;
  let skillAim: number[] = [];
  /** 强制模式：这一下点击只按一个动词解释（空地叠在同格时必需） */
  let forceMode: 'move' | 'attack' | null = null;
  /** 攻击预览（战役的 combat-aim）：开着时点目标先出预估，确认才打 */
  let previewMode = false;
  let touchCombatInput = false;
  let pendingCombat: CombatForecast | null = null;
  let feedbackTimer = 0;
  /** 同一格连点翻页 */
  let pick: { key: number; ids: string[]; index: number } | null = null;
  /** 棋盘尺寸缓存 */
  let fitDirty = true;
  host.classList.add('rg-battle-host');

  host.innerHTML = `
    <div class="app rg-battle-app">
      <header class="battle-header">
        <div class="topbar" id="rg-topbar"></div>
        <div class="battle-status" id="rg-battle-status"></div>
      </header>
      <div class="main">
        <div class="board-wrap" id="rg-board-wrap">
          <div class="force-flag" id="rg-force-flag" hidden></div>
          <section class="combat-preview" id="rg-combat-preview" hidden aria-label="攻击结果预览" aria-live="polite"></section>
          <div class="action-feedback" id="rg-action-feedback" hidden role="status" aria-atomic="true"></div>
          <div class="angle-hud" id="rg-angle-hud" hidden aria-hidden="true"></div>
          <div class="board-scroll" id="rg-board-scroll">
            <div class="board rg-board" id="rg-board"></div>
          </div>
          <div class="zoom-bar" id="rg-zoom-bar">
            ${boardAngleControlsHtml()}
            <button class="zoom-btn" data-act="zoom-fit" title="让整张图回到屏幕里">适应</button>
            <button class="zoom-btn" data-act="zoom-out" title="缩小">−</button>
            <button class="zoom-btn" data-act="zoom-in" title="放大">＋</button>
          </div>
        </div>
        <aside class="side-drawer" id="rg-side-drawer" data-expanded="false">
          <div class="mobile-drawer-head">
            <button type="button" class="drawer-toggle" data-act="drawer-toggle" aria-expanded="false" aria-controls="rg-side">
              <span class="drawer-copy"><b>战场概览</b><small>回合、资源与单位详情</small></span>
              <span class="drawer-state">展开详情</span>
            </button>
          </div>
          <div class="side" id="rg-side"></div>
        </aside>
      </div>
    </div>`;

  const rootEl = host.querySelector<HTMLElement>('.rg-battle-app');
  const topbarEl = host.querySelector<HTMLElement>('#rg-topbar');
  const statusEl = host.querySelector<HTMLElement>('#rg-battle-status');
  const boardEl = host.querySelector<HTMLElement>('#rg-board');
  const boardWrapEl = host.querySelector<HTMLElement>('#rg-board-wrap');
  const boardScrollEl = host.querySelector<HTMLElement>('#rg-board-scroll');
  const sideEl = host.querySelector<HTMLElement>('#rg-side');
  const drawerEl = host.querySelector<HTMLElement>('#rg-side-drawer');
  const drawerTitle = drawerEl?.querySelector('.drawer-copy b');
  const drawerCaption = drawerEl?.querySelector('.drawer-copy small');
  const idleTitle = drawerTitle?.textContent;
  const idleCaption = drawerCaption?.textContent;
  const forceFlagEl = host.querySelector<HTMLElement>('#rg-force-flag');
  const previewEl = host.querySelector<HTMLElement>('#rg-combat-preview');
  const feedbackEl = host.querySelector<HTMLElement>('#rg-action-feedback');
  const angleHudEl = host.querySelector<HTMLElement>('#rg-angle-hud');
  if (!rootEl || !topbarEl || !statusEl || !boardEl || !boardWrapEl || !boardScrollEl || !sideEl || !drawerEl || !forceFlagEl || !previewEl || !feedbackEl || !angleHudEl) {
    throw new Error('战斗界面结构缺失');
  }
  const angleEvents = new AbortController();
  let terrainRelief = loadTerrainRelief(window);
  let chimeVolume = loadChimeVolume();
  let settingsDialog: ReturnType<typeof openSettingsDialog> | undefined;
  const boardRotation = createBoardRotation({
    boardEl, boardWrapEl, boardScrollEl, angleHudEl,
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
    markBoardDirty: () => { fitDirty = true; },
    rightButtonOrbit: false,
    storageSuffix: ':rogue2',
    clearCombatPreview: () => setCombatPreview(null),
    clearActionFeedback,
    render,
  });
  boardRotation.bindAngleOrbit(angleEvents.signal);
  window.addEventListener(UI_MOTION_EVENT, () => refreshAngledBoardMotion(boardEl), { signal: angleEvents.signal });

  /* ------------------------------------------------------------------ 顶栏 */

  topbarEl.innerHTML = `
    <div class="brand">肉鸽 2.0 <small>第 ${init.layer} 层 · ${escapeHtml(init.label)}</small></div>
    <div class="turn-chip" title="当前行动方">
      <b data-ref="turn"></b>
      <span class="side-dot a" data-ref="dot"></span>
      <span data-ref="who"></span>
    </div>
    <span class="level-goal" data-ref="goal" hidden></span>
    <div class="topbar-badges" data-ref="badges"></div>
    <div class="topbar-ext" data-ref="views"></div>
    <div class="topbar-spacer"></div>
    <div class="topbar-actions">
      <button class="btn btn-sm" data-act="pause" data-ref="pause">暂停 AI</button>
      <button class="btn btn-sm" data-act="retry-ai" data-ref="retry-ai" hidden>重试 AI</button>
      <button class="btn btn-sm" data-act="speed" data-ref="speed">速度 正常</button>
      <button type="button" class="btn btn-sm btn-ghost-hud" data-act="settings" aria-label="设置" title="主题、视角、声音与规则书">${uiIcon('settings')}<span data-label>设置</span></button>
    </div>`;
  statusEl.innerHTML = battleStatusShell();

  function topbarBadges(): void {
    const box = topbarEl!.querySelector<HTMLElement>('[data-ref="badges"]');
    if (!box) return;
    const badges: Array<{ id: string; text: string; hint: string }> = [];
    for (const e of activeExpansions(state)) {
      if (e.hooks.topbarBadges) badges.push(...e.hooks.topbarBadges({ state }));
    }
    const sig = badges.map((b) => `${b.id}:${b.text}:${b.hint}`).join('|');
    if (box.dataset.sig === sig) return;
    box.dataset.sig = sig;
    box.innerHTML = badges
      .map((b) => `<span class="topbar-badge" title="${escapeHtml(b.hint)}">${escapeHtml(b.text)}</span>`)
      .join('');
  }

  function boardViews(): Array<{ id: string; label: string; hint: string; cells?: (c: { state: GameState; viewer: 'A'; board: string }) => Array<{ x: number; y: number; color: string }>; glyph?: (c: { state: GameState; viewer: 'A'; board: string }) => Array<{ x: number; y: number; text: string }>; arrows?: (c: { state: GameState; viewer: 'A'; board: string }) => Array<{ x: number; y: number; dir: { x: number; y: number } }> }> {
    const out: ReturnType<typeof boardViews> = [];
    for (const e of activeExpansions(state)) {
      if (e.hooks.boardViews) out.push(...e.hooks.boardViews({ state }));
    }
    return out;
  }

  function renderViewChips(): void {
    const box = topbarEl!.querySelector<HTMLElement>('[data-ref="views"]');
    if (!box) return;
    const views = boardViews();
    box.hidden = views.length === 0;
    const sig = views.map((v) => v.id).join('|');
    if (box.dataset.sig !== sig) {
      box.dataset.sig = sig;
      box.innerHTML = views
        .map(
          (v) =>
            `<button class="view-chip" data-act="board-view" data-id="${escapeHtml(v.id)}" title="${escapeHtml(v.hint)}">${escapeHtml(v.label)}</button>`,
        )
        .join('');
    }
    for (const el of box.querySelectorAll<HTMLElement>('.view-chip')) {
      el.classList.toggle('on', el.dataset.id === activeView);
    }
  }

  function updateTopbarChrome(): void {
    const ref = (name: string) => topbarEl!.querySelector<HTMLElement>(`[data-ref="${name}"]`);
    const turn = ref('turn');
    if (turn) turn.textContent = `第 ${roundsNow()} 回合`;
    const dot = ref('dot');
    if (dot) dot.className = `side-dot ${state.current === 'A' ? 'a' : 'b'}`;
    const who = ref('who');
    if (who) {
      who.textContent = aiError ? 'AI 回合中断'
        : state.current === 'A' ? '轮到你' : `${state.players[state.current]?.name ?? '对方'}行动`;
    }
    const goal = ref('goal');
    if (goal) {
      const text = goalText();
      goal.hidden = text === '';
      goal.textContent = text;
    }
    const pause = ref('pause');
    if (pause) {
      pause.hidden = finished || aiError !== null || busy === false && state.current === 'A';
      pause.textContent = paused ? '继续 AI' : '暂停 AI';
    }
    const retry = ref('retry-ai');
    if (retry) {
      retry.hidden = !aiError || busy || finished;
      retry.title = aiError ?? '';
    }
    const speed = ref('speed');
    if (speed) speed.textContent = `速度 ${AI_SPEEDS[speedIdx]?.label ?? '正常'}`;
  }

  function goalText(): string {
    if (init.holdRounds > 0) {
      const rounds = roundsNow();
      const left = init.waves.filter((w) => w.atRound > rounds).length;
      return `守住 ${init.holdRounds} 轮 · 已守 ${Math.min(rounds, init.holdRounds)} · 还有 ${left} 波`;
    }
    if (init.kind === 'siege' || init.kind === 'boss') {
      const cities = state.cities.filter((c) => c.owner === foeSeat && !c.ruined).length;
      return `攻破敌城 ${cities} 座 · 回合上限 ${init.roundLimit}`;
    }
    if (init.kind === 'elite') return `摧毁据点 · 回合上限 ${init.roundLimit}`;
    return `击溃敌军 · 回合上限 ${init.roundLimit}`;
  }

  function openBattleSettings(): void {
    settingsDialog?.close();
    settingsDialog = openSettingsDialog(host, {
      theme: document.documentElement.dataset.ui === 'modern' ? 'modern' : 'legacy',
      angledBoard: boardRotation.prefersAngled,
      canAngle: boardRotation.canUseAngledBoard(),
      terrainRelief,
      motionPreference: currentUiMotionPreference(),
      chime: chimeVolume,
      chimeText: chimeLabel(chimeVolume),
      rogueBattle: true,
    }, {
      setAngle: boardRotation.setAngledBoardPreference,
      setRelief: (relief) => {
        if (terrainRelief === relief) return;
        terrainRelief = relief;
        saveTerrainRelief(window, relief);
        render();
      },
      setVolume: (volume) => { chimeVolume = volume; },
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
    });
  }

  /* ------------------------------------------------------------------ 棋盘尺寸 */

  function applyFit(): void {
    if (!fitDirty) return;
    fitDirty = false;
    const w = earthW(state);
    const h = earthH(state);
    const availW = Math.max(180, boardWrapEl!.clientWidth - 24);
    const availH = Math.max(180, boardWrapEl!.clientHeight - 24);
    const fit = boardEl!.classList.contains('has-board-canvas')
      ? (() => {
          const scene = computePerspectiveMetrics(w, h, boardRotation.camera);
          const scale = Math.min(availW / scene.w, availH / scene.h);
          return { w: scene.w * scale, h: scene.h * scale };
        })()
      : fitBoardBox(w, h, availW, availH);
    const pxW = Math.round(fit.w * boardZoom);
    const pxH = Math.round(fit.h * boardZoom);
    boardEl!.style.width = `${pxW}px`;
    boardEl!.style.height = `${pxH}px`;
    const zoomed = boardZoom > 1;
    boardEl!.classList.toggle('zoomed', zoomed);
    boardScrollEl!.classList.toggle('zoomed', zoomed);
    if (zoomed) {
      boardScrollEl!.style.width = `${fit.w}px`;
      boardScrollEl!.style.height = `${fit.h}px`;
    } else {
      boardScrollEl!.style.width = '';
      boardScrollEl!.style.height = '';
    }
    const label = host.querySelector<HTMLElement>('[data-act="zoom-fit"]');
    if (label) label.textContent = boardZoom > 1 ? `${boardZoom}×` : '适应';
  }

  function setZoom(next: number): void {
    const clamped = Math.min(ZOOM_STEPS[ZOOM_STEPS.length - 1]!, Math.max(1, next));
    boardZoom = clamped;
    fitDirty = true;
    render();
    if (boardZoom > 1) {
      boardScrollEl!.scrollLeft = Math.max(0, (boardScrollEl!.scrollWidth - boardScrollEl!.clientWidth) / 2);
      boardScrollEl!.scrollTop = Math.max(0, (boardScrollEl!.scrollHeight - boardScrollEl!.clientHeight) / 2);
    } else {
      boardScrollEl!.scrollLeft = 0;
      boardScrollEl!.scrollTop = 0;
    }
  }

  function zoomStep(dir: 1 | -1): void {
    const at = ZOOM_STEPS.indexOf(boardZoom as (typeof ZOOM_STEPS)[number]);
    const idx = at < 0 ? 0 : at;
    setZoom(ZOOM_STEPS[Math.min(ZOOM_STEPS.length - 1, Math.max(0, idx + dir))]!);
  }

  /* ------------------------------------------------------------------ 选择 */

  function selected(): Unit | undefined {
    return selectedId ? state.units.find((u) => u.id === selectedId) : undefined;
  }

  /** 侧栏要展示的单位：查看对象优先，没有就看选中的自己人 */
  function inspected(): Unit | undefined {
    const id = inspectedId ?? selectedId;
    return id ? state.units.find((u) => u.id === id) : undefined;
  }

  function stackAt(x: number, y: number): Unit[] {
    return unitsAtOn(state, EARTH, x, y)
      .filter((u) => u.hp > 0)
      .sort((a, b) => stackRank(state, a) - stackRank(state, b));
  }

  function pickUnitAt(x: number, y: number, preferTarget: boolean): Unit | undefined {
    const list = stackAt(x, y);
    if (list.length === 0) {
      pick = null;
      return undefined;
    }
    const key = y * earthW(state) + x;
    const ids = list.map((u) => u.id);
    if (preferTarget) {
      const hit = list.find((u) => targets.includes(u.id));
      if (hit) {
        pick = { key, ids, index: list.indexOf(hit) };
        return hit;
      }
    }
    if (!pick || pick.key !== key) {
      pick = { key, ids, index: 0 };
      return list[0];
    }
    const cur = pick;
    const same = cur.ids.length === ids.length && ids.every((id, i) => id === cur.ids[i]);
    if (!same) {
      pick = { key, ids, index: 0 };
      return list[0];
    }
    cur.index = (cur.index + 1) % ids.length;
    return list[cur.index];
  }

  function refreshSelection(): void {
    const unit = selected();
    if (!unit || unit.owner !== 'A' || state.current !== 'A' || unit.hp <= 0) {
      selectedId = null;
      reach = [];
      targets = [];
      sieges = [];
      pendingSkill = null;
      skillAim = [];
      // 查看对象死了/不在场就收起；活着的敌人继续留在侧栏里给玩家读
      if (inspectedId && !state.units.some((u) => u.id === inspectedId && u.hp > 0)) inspectedId = null;
      return;
    }
    const isWork = utype(state, unit.type).category === 'building';
    reach = unit.moved || isWork ? [] : [...reachableTiles(state, unit).keys()];
    targets = unit.acted ? [] : attackableTargets(state, unit, 'cell').map((u) => u.id);
    sieges = unit.acted ? [] : siegeTargets(state, unit).map((c) => c.id);
  }

  /* ------------------------------------------------------------------ 渲染 */

  function hatchChoices() {
    if (state.current === 'A' && !forceMode && !pendingSkill) return eggPlacement(state);
  }

  function render(
    view?: ReturnType<typeof playerView>,
    effects?: Pick<BoardUi, 'movePath' | 'impacts' | 'hpDrops'>,
  ): void {
    if (disposed) return;
    if (!finished) syncBgmForState(state, 'A', { expedition: true, boss: init.kind === 'boss', customResult: true });
    refreshSelection();
    view ??= playerView(state, 'A');
    const hatch = hatchChoices();
    const placingEgg = !!hatch?.cells.length;
    const curSelected = selected();
    const viewSelected = curSelected ? view.state.units.find((u) => u.id === curSelected.id) : undefined;
    const showsThreat =
      !!curSelected &&
      curSelected.owner === state.current &&
      state.current === 'A' &&
      !busy &&
      !finished &&
      !curSelected.acted &&
      !pendingSkill &&
      !placingEgg;
    const tactics = boardTactics(view.state, reach.length || showsThreat ? viewSelected : undefined, EARTH);
    const threat = showsThreat ? tactics?.threat() ?? [] : [];
    const ui: BoardUi = {
      ...effects,
      me: 'A',
      selectedId: inspectedId ?? selectedId,
      selectedCityId,
      reach: placingEgg ? [] : reach,
      targets: placingEgg ? [] : targets,
      siegeTargets: placingEgg ? [] : sieges,
      aimTiles: placingEgg ? [] : skillAim,
      placingEgg,
      placeable: hatch?.cells ?? [],
      threat,
    };
    const wanted = boardViews().find((v) => v.id === activeView);
    if (wanted?.cells) {
      const cells = wanted.cells({ state, viewer: 'A', board: EARTH });
      if (cells.length > 0) {
        ui.boardView = new Map(cells.map((c) => [c.y * earthW(state) + c.x, c.color]));
      }
    }
    if (wanted?.glyph) {
      const glyphs = wanted.glyph({ state, viewer: 'A', board: EARTH });
      if (glyphs.length > 0) {
        ui.boardGlyph = new Map(glyphs.map((g) => [g.y * earthW(state) + g.x, g.text]));
      }
    }
    if (wanted?.arrows) {
      const arrows = wanted.arrows({ state, viewer: 'A', board: EARTH });
      if (arrows.length > 0) {
        ui.boardArrow = new Map(arrows.map((a) => [a.y * earthW(state) + a.x, a.dir]));
      }
    }
    renderActiveBoard(boardEl!, view, ui, boardRotation.camera, () => { fitDirty = true; render(); }, terrainRelief);
    boardRotation.syncAngleControls();
    applyFit();

    updateBattleStatus(statusEl!, state, 'A', !busy && state.current === 'A' && undoStack.length > 0);
    updateTopbarChrome();
    topbarBadges();
    renderViewChips();

    renderCampaignPanel(view, hatch);
    const title = hatch?.title ?? idleTitle;
    const caption = hatch?.caption ?? idleCaption;
    if (drawerTitle && title && drawerTitle.textContent !== title) drawerTitle.textContent = title;
    if (drawerCaption && caption && drawerCaption.textContent !== caption) drawerCaption.textContent = caption;

    forceFlagEl!.hidden = forceMode === null && !pendingSkill;
    forceFlagEl!.textContent =
      pendingSkill
        ? '正在选技能落点：点高亮格施法，点别处取消'
        : forceMode === 'move'
          ? '强制移动：点可达格就走上去（压在别人身上也行）· 再点按钮退出'
          : forceMode === 'attack'
            ? '强制攻击：点目标就开火（含身下那个）· 再点按钮退出'
            : '';
  }

  /**
   * 侧栏直接用战役的 `renderPanel`。
   *
   * 传进去的只有"肉鸽真的有的东西"：单位、城、地形、强制模式、撤回栈。
   * 城市生产/联机/回放那些字段根本不传，面板自己就不会画。
   */
  /**
   * 单位侧栏页签：战役那边有「基础信息｜动作｜背包」三页，肉鸽战斗屏也共用同一份 panel ——
   * 这一份是它自己的页签状态（技能/单位动作在「动作」页，和战役一致）。
   */
  let unitTab: 'base' | 'action' | 'pack' = 'base';
  let unitTabFor: string | null = null;
  type ArmorSlotFilter = 'all' | 'main' | 'sub' | 'plate' | 'pack' | 'system' | 'device';
  let armorSlot: ArmorSlotFilter = 'main';
  let armorSlotFor: string | null = null;
  const defaultArmorSlot = (u: Unit): ArmorSlotFilter => {
    const slots = state.unitTypes[u.type]?.slots;
    if (!slots) return 'all';
    for (const k of ['main', 'sub', 'plate', 'pack', 'system', 'device'] as const) {
      if ((slots[k] ?? 0) > 0) return k;
    }
    return 'all';
  };

  function renderCampaignPanel(view: ReturnType<typeof playerView>, eggHint: ReturnType<typeof eggPlacement>): void {
    const cityId = selectedCityId && state.cities.some((c) => c.id === selectedCityId) ? selectedCityId : null;
    const selKey = `${inspectedId ?? ''}|${cityId ?? ''}|${selectedTile?.x ?? ''},${selectedTile?.y ?? ''}`;
    const selChanged = selKey !== lastSelKey;
    lastSelKey = selKey;
    const shownUnit = inspected() ?? selected() ?? null;
    renderPanel(sideEl!, {
      view,
      eggHint,
      me: 'A',
      selectedUnit: shownUnit,
      ...(shownUnit
        ? {
            unitTab: unitTabFor === shownUnit.id ? unitTab : 'base',
            armorSlot: armorSlotFor === shownUnit.id ? armorSlot : defaultArmorSlot(shownUnit),
          }
        : {}),
      selectedCityId: cityId,
      selectedTile,
      activeBoard: EARTH,
      forceMode,
      battleStatusInHeader: true,
      combatInspectMode: previewMode,
      combatTargetCount: targets.length + sieges.length,
      opsOpen,
      logOpen,
      canUndo: !busy && state.current === 'A' && undoStack.length > 0,
      opsHtml: `
        <div class="hint">
          <b>单位</b>：蓝格移动，红框攻击。走完还能接着打，不用重新选。<br />
          <b>查看</b>：点侧栏上方的「敌军」徽章，或**右键**棋盘上的单位（右键只看不打）；详情卡会直接排到最上。<br />
          <b>强制移动 / 攻击</b>：<kbd>Alt</kbd> / <kbd>Shift</kbd>；也可以打开「进阶操作」里的两个按钮。
          空地叠在同一格时，只有强制模式能指到下面那个。<br />
          <b>撤回</b>：<kbd>Ctrl</kbd>+<kbd>Z</kbd>，只在同一回合内可用。<br />
          <b>这一仗没有城</b>：所以没有生产、升级和招募——兵只从战利品、商店与事件里来。
        </div>`,
    });
    // 不占回合的席位（中立单位用的 C）不该出现在席位栏里：它不占回合、不参与胜负
    if (passiveSeats.length > 0) {
      for (const row of sideEl!.querySelectorAll<HTMLElement>('.seat-row')) {
        const dot = row.querySelector('.vs-dot');
        const seat = dot ? [...dot.classList].find((c) => c.length === 1)?.toUpperCase() : null;
        if (seat && passiveSeats.includes(seat as never)) row.hidden = true;
      }
    }
    /*
     * 肉鸽独有的两张卡/条，补在战役面板上：
     *   · 我军/敌军条 —— 战役里兵围着城，点棋盘就够；肉鸽没有城，队伍会散在
     *     地图边缘，而且要能快速查敌方数据。做成一条横向的小徽章，不占侧栏；
     *   · 外人 —— 中立单位的场外交涉，战役里没有这种对象。
     * 每次先把上一次插的摘掉，再插新的：`renderPanel` 在 HTML 没变时会早退
     * （不动 DOM），不清就会一帧多一张。
     */
    for (const old of sideEl!.querySelectorAll(':scope > .rg-army-bar, :scope > .rg-parley-card')) old.remove();
    const detail = sideEl!.querySelector<HTMLElement>('.card-detail');
    const hasSel = !!(inspectedId || cityId || selectedTile);
    const bar = armyBarHtml();
    if (bar) {
      const el = document.createElement('div');
      el.className = 'rg-army-bar';
      el.innerHTML = bar;
      /*
       * 条永远在最上（约 60px，两行），详情卡紧随其后。
       *
       * 上一版把条插在详情卡后面——详情卡本身很高，条就被顶到屏幕底，
       * 「快速换一个兵看」变成了先滚到底。条在最上、详情第二，两个入口
       * 都不用滚。
       */
      sideEl!.prepend(el);
      if (hasSel && detail) sideEl!.insertBefore(detail, el.nextSibling);
    } else if (hasSel && detail) {
      sideEl!.prepend(detail);
    }
    const parley = parleyCardHtml();
    if (parley) {
      const card = document.createElement('div');
      card.className = 'card rg-parley-card';
      card.innerHTML = parley;
      sideEl!.appendChild(card);
    }
    if (selChanged) sideEl!.scrollTop = 0;
  }

  /** 一只兵的小徽章：短名 + 血。点一下 = 查看（自己人同时接管指令权） */
  function armyChip(u: Unit, side: 'mine' | 'ally' | 'foe'): string {
    const d = utype(state, u.type);
    const grow = growthOf(baseTypeOf(u.type), init.layer);
    const growTag = grow && grow.step < grow.fullAt ? ` · 成长 ${grow.step}/${grow.fullAt}` : '';
    const done = u.owner === 'A' && u.moved && u.acted ? ' done' : u.owner === 'A' && (u.moved || u.acted) ? ' part' : '';
    const sel = u.id === (inspectedId ?? selectedId) ? ' sel' : '';
    const stateText =
      d.category === 'building'
        ? '工事'
        : `${u.hp}/${maxHpOf(state, u)} · ${u.x},${u.y}${done === ' done' ? ' · 已行动' : done ? ' · 行动中' : ''}${growTag}`;
    const title = `${d.name} · ${layerName(state, u)} · ${u.owner === 'A' ? '我军' : side === 'ally' ? '友军' : '敌军'} · ${stateText}`;
    const growMark =
      grow && grow.step < grow.fullAt
        ? `<em class="rg-armychip-grow" data-grow="${grow.step}/${grow.fullAt}" title="成长 ${grow.step}/${grow.fullAt}">↑</em>`
        : '';
    return `<button class="rg-armychip ${side}${sel}${done}" data-pick-unit="${u.id}" title="${escapeHtml(title)}">
      <b>${escapeHtml(d.short)}</b><span>${u.hp}</span>${growMark}
    </button>`;
  }

  function armyGroup(owner: 'A' | 'B' | 'C' | 'D', label: string, side: 'mine' | 'ally' | 'foe'): string {
    const list = unitsOf(state, owner).filter((u) => u.hp > 0);
    if (list.length === 0) return '';
    const combat = list.filter((u) => utype(state, u.type).category === 'combat').length;
    const works = list.length - combat;
    return `<div class="rg-armygroup ${side}">
      <span class="rg-army-tag">${label} <b>${combat}</b>${works > 0 ? `<i>+${works} 工事</i>` : ''}</span>
      <div class="rg-army-chips">${list.map((u) => armyChip(u, side)).join('')}</div>
    </div>`;
  }

  /** 一条横向的「我军 / 友军 / 敌军」徽章条：点谁看谁，不占侧栏 */
  function armyBarHtml(): string {
    const parts = [armyGroup('A', '我军', 'mine')];
    if (init.allyCity) {
      parts.push(armyGroup('B', '友军', 'ally'));
      parts.push(armyGroup('C', '攻方', 'foe'));
    } else {
      parts.push(armyGroup(foeSeat, '敌军', 'foe'));
    }
    return parts.filter(Boolean).join('');
  }

  function parleyCardHtml(): string {
    const ns = neutrals();
    if (ns.length === 0) return '';
    const idle = state.current !== 'A' || busy || finished;
    return `<div class="card-title">外人 <span class="hint">不占回合 · 场外交涉</span></div>
      ${ns
        .map((u) => {
          const d = utype(state, u.type);
          const cost = recruitCost(u.type);
          const poor = state.players.A.gold < cost;
          return `<div class="rg-parley-row">
            <span class="rg-parley-name"><b>${escapeHtml(d.name)}</b><i>${u.hp}/${maxHpOf(state, u)} · 身价 ${d.cost ?? 0}</i></span>
            <button class="btn btn-sm" data-parley="${u.id}" ${poor || idle ? 'disabled' : ''}>招募 ${cost}</button>
            <button class="btn btn-sm" data-dismiss="${u.id}" ${idle ? 'disabled' : ''}>请走</button>
          </div>`;
        })
        .join('')}`;
  }

  function setCombatPreview(forecast: CombatForecast | null): void {
    if (forecast === pendingCombat) return;
    pendingCombat = forecast;
    previewEl!.hidden = !forecast;
    previewEl!.innerHTML = forecast ? combatForecastHtml(forecast, true) : '';
    if (forecast) {
      clearActionFeedback();
      paintCombatCues(boardEl!, forecast.cues, 'preview');
    } else if (boardEl!.querySelector('.combat-cues[data-phase="preview"]')) {
      paintCombatCues(boardEl!, []);
    }
  }

  /* ---------------------------------------------------------------- 动作 */

  function presentAction(action: Action, result: Extract<ActionResult, { ok: true }>, announce = false): void {
    const before = state;
    const beforeView = announce && hasActionFeedback(action) ? playerView(before, 'A') : null;
    state = result.state;
    const view = playerView(state, 'A');
    const hpDrops = collectHpDrops(before, state);
    render(view, {
      movePath: actionMovePath(action, result.movePath),
      hpDrops,
      impacts: unitImpacts(state, hpDrops, isCombatAction(action) ? action.unitId : null),
    });
    if (beforeView) {
      const note = actionFeedback(beforeView, view, action, result.combatDefeats);
      if (note) flash(note, isCombatAction(action) ? combatResultCues(beforeView, view, action, result.combatDefeats) : []);
    }
  }

  function act(action: Action): boolean {
    if (busy || finished || state.current !== 'A') return false;
    const r = applyAction(state, action);
    if (!r.ok) {
      flash(r.reason);
      return false;
    }
    if (r.irreversible || action.type === 'END_TURN') {
      undoStack.length = 0;
    } else {
      undoStack.push(state);
      if (undoStack.length > UNDO_LIMIT) undoStack.shift();
    }
    if (action.type === 'END_TURN') {
      selectedId = null;
      inspectedId = null;
    }
    setCombatPreview(null);
    previewMode = false;
    pendingSkill = null;
    skillAim = [];
    selectedCityId = null;
    selectedTile = null;
    presentAction(action, r, true);
    if (action.type !== 'END_TURN') checkEnd();
    return true;
  }

  function undo(): void {
    if (busy || finished || state.current !== 'A') return;
    const prev = undoStack.pop();
    if (!prev) {
      flash('没有可以撤回的操作');
      return;
    }
    state = prev;
    selectedId = null;
    inspectedId = null;
    selectedCityId = null;
    selectedTile = null;
    pendingSkill = null;
    skillAim = [];
    setCombatPreview(null);
    clearActionFeedback();
    render();
  }

  function clearActionFeedback(): void {
    window.clearTimeout(feedbackTimer);
    feedbackTimer = 0;
    feedbackEl!.hidden = true;
    feedbackEl!.textContent = '';
    if (boardEl!.querySelector('.combat-cues[data-phase="result"]')) paintCombatCues(boardEl!, []);
  }

  function flash(msg: string, cues: readonly CombatCue[] = []): void {
    clearActionFeedback();
    if (cues.length) paintCombatCues(boardEl!, cues, 'result');
    feedbackEl!.textContent = msg;
    feedbackEl!.hidden = false;
    feedbackTimer = window.setTimeout(clearActionFeedback, 2600);
  }

  function checkEnd(): void {
    if (finished) return;
    const outcome = outcomeOf(state, init);
    if (!outcome) {
      if (roundsNow() > init.roundLimit) {
        finished = true;
        flash('拖太久了：这一战按撤退算。');
        window.setTimeout(() => {
          if (!disposed) handlers.onDone(resultOf(state, false));
        }, 900);
      }
      return;
    }
    finished = true;
    window.setTimeout(() => {
      if (!disposed) handlers.onDone(resultOf(state, outcome === 'win'));
    }, 900);
  }

  /* ---------------------------------------------------------------- 技能 */

  function castSkill(unitId: string, skillId: string, input?: string): void {
    if (busy || finished || state.current !== 'A') return;
    const unit = state.units.find((u) => u.id === unitId);
    if (!unit) return;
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
    act({
      type: 'HERO_SKILL',
      unitId,
      skillId,
      targetX: unit.x,
      targetY: unit.y,
      ...(input !== undefined ? { input } : {}),
    });
  }

  /* ---------------------------------------------------------------- 中立 */

  function recruitCost(type: string): number {
    const c = utype(state, type).cost ?? 0;
    return Math.max(20, Math.round((c * 1.8) / 10) * 10);
  }

  function neutrals(): Unit[] {
    if (!init.neutral || init.neutral.length === 0 || init.allyCity) return [];
    return state.units.filter((u) => u.owner === 'C' && u.hp > 0);
  }

  function recruitNeutral(u: Unit): void {
    if (busy || finished || state.current !== 'A') return;
    const cost = recruitCost(u.type);
    if (state.players.A.gold < cost) {
      flash(`钱不够：招他得 ${cost} 金`);
      return;
    }
    setCombatPreview(null);
    undoStack.push(state);
    if (undoStack.length > UNDO_LIMIT) undoStack.shift();
    state = {
      ...state,
      units: state.units.map((x) =>
        x.id === u.id ? { ...x, owner: 'A' as const, moved: false, acted: false } : x,
      ),
      players: {
        ...state.players,
        A: { ...state.players.A, gold: state.players.A.gold - cost },
      },
    };
    render();
    flash(`${utype(state, u.type).name} 入了队（−${cost} 金）`);
  }

  function dismissNeutral(u: Unit): void {
    if (busy || finished || state.current !== 'A') return;
    setCombatPreview(null);
    undoStack.push(state);
    if (undoStack.length > UNDO_LIMIT) undoStack.shift();
    state = { ...state, units: state.units.filter((x) => x.id !== u.id) };
    render();
    flash('它走开了');
  }

  /* ---------------------------------------------------------------- AI */

  async function waitWhilePaused(): Promise<void> {
    while (paused && !disposed && !finished) await sleep(120);
  }

  async function runAi(): Promise<void> {
    if (busy || finished || disposed) return;
    busy = true;
    aiError = null;
    undoStack.length = 0;
    try {
      updateTopbarChrome();
      const engine = await aiEngines.v1();
      const budget: AiBudget = {
        ...DEFAULT_BUDGET,
        maxRecruit: Math.max(0, init.enemyRecruit - enemyRecruited),
        maxUpgrade: 0,
      };
      while (!disposed && !finished && state.current !== 'A' && !outcomeOf(state, init)) {
        await waitWhilePaused();
        if (disposed || finished) break;
        const seat = state.current;
        const rejected = new Set<string>();
        const stall = aiStallGuard();
        try {
          for (let i = 0; i < AI_MAX_STEPS; i += 1) {
            await waitWhilePaused();
            if (aiFrozen || skipRequested) break;
            if (disposed || finished || state.current !== seat || outcomeOf(state, init)) break;
            const action = aiNextCheckedAction(state, engine, budget, rejected);
            if (!action || action.type === 'END_TURN') break;
            const key = aiActionKey(action);
            const result = applyAction(state, action);
            if (!result.ok) {
              if (rejected.has(key)) break;
              rejected.add(key);
              continue;
            }
            rejected.clear();
            if (action.type === 'RECRUIT') {
              budget.recruited += 1;
              enemyRecruited += 1;
            }
            if (action.type === 'UPGRADE') budget.upgraded += 1;
            presentAction(action, result);
            if (stall.note(key, aiProgressFingerprint(state))) break;
            await sleep(AI_SPEEDS[speedIdx]?.ms ?? 45);
          }
        } catch (error) {
          // 出不了下一步时仍按规则结束这一席。已结算的动作无需重放。
          console.warn('[肉鸽 2.0] AI 行动中断', { seat, turn: state.turn, error });
        }
        if (!disposed && !finished && state.current === seat && !outcomeOf(state, init)) {
          finishAiTurn();
        }
      }
      skipRequested = false;
    } catch (error) {
      aiError = error instanceof Error ? error.message : String(error);
      console.error('[肉鸽 2.0] 无法交回行动权', { seat: state.current, turn: state.turn, error });
    } finally {
      busy = false;
      if (!disposed) {
        try {
          if (state.current === 'A') arrivalWaves();
          checkEnd();
          render();
          if (state.current === 'A' && !finished) playChime(chimeVolume);
        } catch (error) {
          updateTopbarChrome();
          console.error('[肉鸽 2.0] AI 回合后重绘失败', error);
        }
        if (aiError) flash(`AI 回合中断：${aiError}。可点击「重试 AI」。`);
      }
    }
  }

  function finishAiTurn(): void {
    const action = { type: 'END_TURN' } as const;
    let failure: unknown;
    // 只重试尚未提交的结束回合，避免重复发放收入或施加回合钩子。
    for (let attempt = 0; attempt < 2; attempt += 1) {
      let result: ActionResult;
      try {
        result = applyAction(state, action);
        if (!result.ok) throw new Error(result.reason);
        if ((result.state.turn <= state.turn || result.state.current === state.current) && !outcomeOf(result.state, init)) {
          throw new Error('结束回合后局面未推进');
        }
      } catch (error) {
        failure = error;
        continue;
      }
      try {
        presentAction(action, result);
      } catch (error) {
        console.warn('[肉鸽 2.0] 结束回合已结算，重绘失败', error);
      }
      return;
    }
    throw failure;
  }

  /* ---------------------------------------------------------------- 波次 */

  function arrivalWaves(): void {
    if (finished || disposed) return;
    while (waveIdx < init.waves.length) {
      const wave = init.waves[waveIdx] as BattleInit['waves'][number];
      if (wave.atRound > roundsNow()) break;
      waveIdx += 1;
      const units = spawnWave(state, wave.types, init.seed ^ (waveIdx * 7919), foeSeat);
      if (units.length > 0) flash(`第 ${waveIdx + 1} 波到了：${units.length} 个兵`);
    }
  }

  /* ---------------------------------------------------------------- 点击 */

  function tryCombat(action: CombatAction): void {
    if (shouldConfirmCombat(action, touchCombatInput, previewMode)) {
      const forecast = forecastCombat(playerView(state, 'A'), 'A', action);
      setCombatPreview(forecast);
      if (!forecast) flash('当前无法预览这次攻击，请重新选择单位和目标');
      return;
    }
    act(action);
  }

  boardEl!.addEventListener('pointerdown', (event) => {
    touchCombatInput = isCombatTouchPointer(event);
  });
  boardEl!.addEventListener('pointercancel', () => {
    touchCombatInput = false;
  });

  boardEl!.addEventListener('click', (e) => {
    if (busy || finished || state.current !== 'A') return;
    const mouse = e instanceof MouseEvent ? e : null;
    const wantMove = forceMode === 'move' || mouse?.altKey === true;
    const wantAttack = forceMode === 'attack' || mouse?.shiftKey === true;
    const hatch = hatchChoices();
    const canPickTarget = !wantMove && !pendingSkill && !hatch?.cells.length;
    /* 有「碾压」的单位：点可达格**优先移动**（2027-01-02）——先看这一格是不是
     * 可达格，是就不让 targets 把点击改写成"攻击"（想打就 Shift / 强制攻击）。 */
    let coords = coordsFromEvent(e, canPickTarget ? targets : undefined);
    const crushMove = (() => {
      if (!canPickTarget || wantAttack) return null;
      const sel = selected();
      const raw = coordsFromEvent(e);
      if (!sel || !raw || !hasCrushAbility(state, sel)) return null;
      if (!reach.includes(raw.y * earthW(state) + raw.x)) return null;
      return raw;
    })();
    if (crushMove) coords = crushMove;
    if (!coords) return;
    const { x, y } = coords;

    // 只有点中橙格才孵化。空中被占满时仍能选中友军，先飞出去腾位置。
    const cell = y * earthW(state) + x;
    if (hatch?.cells.length) {
      if (hatch.cells.includes(cell)) act({ type: 'PLACE_EGG', x, y });
      else flash(hatch.caption);
      return;
    }

    if (pendingSkill) {
      const { unitId, skillId, targeting } = pendingSkill;
      const caster = state.units.find((u) => u.id === unitId);
      const onSelf = !!caster && caster.x === x && caster.y === y;
      const picked = targeting === 'point' ? !onSelf : skillAim.includes(cell);
      pendingSkill = null;
      skillAim = [];
      if (!picked) {
        flash('已取消施法');
        render();
        return;
      }
      act({ type: 'HERO_SKILL', unitId, skillId, targetX: x, targetY: y });
      return;
    }

    const unit = selected();

    if (wantMove) {
      if (!unit) {
        flash('先选中一个兵，再点强制移动');
        return;
      }
      if (reach.includes(cell)) {
        act({ type: 'MOVE', unitId: unit.id, x, y });
        return;
      }
      flash('这一格不在可达范围里');
      return;
    }
    const city = coords.cityId ? cityById(state, coords.cityId) : cityAt(state, x, y);
    const siegeCity = city && unit && sieges.includes(city.id) ? city : undefined;
    const siegeAction = siegeCity && unit ? cityAttackAt(state, unit, siegeCity, coords) : null;
    if (unit && !coords.cityId && targets.length > 1) {
      const options = stackAt(x, y).filter(u => targets.includes(u.id));
      if (options.length > 1) {
        chooseStackTarget(state, options, targetId => {
          if (selected() === unit && targets.includes(targetId)) tryCombat({ type: 'ATTACK', unitId: unit.id, targetId, x, y });
        });
        return;
      }
    }
    if (wantAttack) {
      if (!unit) {
        flash('先选中一个兵，再点强制攻击');
        return;
      }
      const targetId = coords.cityId ? undefined :
        coords.targetUnitId ?? stackAt(x, y).find((u) => targets.includes(u.id))?.id;
      if (targetId) {
        tryCombat({ type: 'ATTACK', unitId: unit.id, targetId, x, y });
        return;
      }
      if (siegeCity) {
        if (siegeAction) tryCombat(siegeAction);
        else flash('请选择射程内的城墙');
        return;
      }
      flash(unit.acted ? '它这一回合已经打过了' : '这一格没有能打的目标');
      return;
    }

    const stackHere = stackAt(x, y);
    const attackTargetsHere = unit && !coords.cityId ? stackHere.filter((u) => targets.includes(u.id)) : [];
    const attackTargetId =
      unit && !coords.cityId
        ? (coords.targetUnitId && targets.includes(coords.targetUnitId)
          ? coords.targetUnitId
          : attackTargetsHere[0]?.id)
        : undefined;
    const canWalkHere = Boolean(unit && reach.includes(cell));

    // 已选中我方单位：攻击（含叠在友军/己方脚下的敌人）→ 攻城 → 可达格移动（含友军建筑/不同层友军/当前打不到的敌军）
    if (unit) {
      if (attackTargetId) {
        tryCombat({ type: 'ATTACK', unitId: unit.id, targetId: attackTargetId, x, y });
        return;
      }
      if (siegeCity) {
        if (siegeAction) {
          tryCombat(siegeAction);
          return;
        }
        if (!canWalkHere && !stackHere.some((u) => u.owner === 'A')) {
          flash('请选择射程内的城墙');
          return;
        }
      }
      if (canWalkHere && (!coords.cityId || coords.cityOccupied)) {
        act({ type: 'MOVE', unitId: unit.id, x, y });
        return;
      }
    }

    if (coords.cityId) pick = null;
    const directTarget = coords.targetUnitId;
    const clicked = coords.cityId ? undefined :
      directTarget ? state.units.find((u) => u.id === directTarget) : pickUnitAt(x, y, false);

    // 不可移动且不可攻击时：点自己的兵切换选中，点敌人/城市/空地只读查看
    if (clicked && clicked.owner === 'A') {
      selectedId = clicked.id;
      inspectedId = clicked.id;
      selectedCityId = null;
      selectedTile = null;
      setCombatPreview(null);
      render();
      return;
    }

    if (clicked) {
      // 敌人只查看，不接管指令权
      selectedId = null;
      inspectedId = clicked.id;
      selectedCityId = null;
      selectedTile = null;
    } else if (city) {
      selectedId = null;
      inspectedId = null;
      selectedCityId = city.id;
      selectedTile = null;
    } else {
      selectedId = null;
      inspectedId = null;
      selectedCityId = null;
      selectedTile = { x, y };
    }
    setCombatPreview(null);
    render();
  });

  /**
   * 右键 = **只看不打 / 不移动**。
   *
   * 右键查看敌军属性，或在不触发移动/攻击的情况下选中可达格上的友军建筑/同格单位。
   */
  boardEl!.addEventListener('contextmenu', (e) => {
    if (busy || finished) return;
    const coords = coordsFromEvent(e) ?? cellAtPoint(boardEl!, e.clientX, e.clientY);
    if (!coords) return;
    const u = pickUnitAt(coords.x, coords.y, false);
    if (!u) return;
    e.preventDefault();
    inspectedId = u.id;
    if (u.owner === 'A' && state.current === 'A') selectedId = u.id;
    else selectedId = null;
    selectedCityId = null;
    selectedTile = null;
    setCombatPreview(null);
    render();
  });

  /* ---------------------------------------------------------------- 面板/按钮 */

  rootEl!.addEventListener('keydown', (e) => {
    if (isRecordingKeybinding()) return;
    if (matchesShortcut(e, 'undo')) {
      e.preventDefault();
      undo();
    }
    if (e.key === 'Escape') {
      selectedId = null;
      inspectedId = null;
      selectedCityId = null;
      selectedTile = null;
      pendingSkill = null;
      skillAim = [];
      setCombatPreview(null);
      forceMode = null;
      render();
    }
  });
  // 让键盘事件能进 root：棋盘/侧栏本身不是可聚焦元素
  rootEl!.tabIndex = -1;

  rootEl!.addEventListener('click', (e) => {
    const target = e.target as HTMLElement | null;

    switch (target?.closest<HTMLElement>('[data-act]')?.dataset.act) {
      case 'board-angle': boardRotation.toggleBoardAngle(); return;
      case 'board-angle-left': boardRotation.rotateBoardAngle(-Math.PI / 6); return;
      case 'board-angle-right': boardRotation.rotateBoardAngle(Math.PI / 6); return;
      case 'board-angle-reset': boardRotation.resetBoardAngle(); return;
    }

    /* ---- 棋盘缩放 ---- */
    const zoomAct = target?.closest<HTMLElement>('[data-act="zoom-fit"],[data-act="zoom-in"],[data-act="zoom-out"]')?.dataset.act;
    if (zoomAct) {
      if (zoomAct === 'zoom-fit') setZoom(1);
      else if (zoomAct === 'zoom-in') zoomStep(1);
      else zoomStep(-1);
      return;
    }

    /* ---- 我军清单（侧栏） ---- */
    const pickUnit = target?.closest<HTMLElement>('[data-pick-unit]')?.dataset.pickUnit;
    if (pickUnit) {
      const u = state.units.find((x) => x.id === pickUnit);
      // 点敌人只查看；点自己人同时接管指令权
      selectedId = u && u.owner === 'A' && state.current === 'A' ? pickUnit : null;
      inspectedId = pickUnit;
      selectedCityId = null;
      selectedTile = null;
      setCombatPreview(null);
      render();
      return;
    }

    /* ---- 顶栏 ---- */
    const topAct = target?.closest<HTMLElement>('[data-act="pause"],[data-act="speed"]')?.dataset.act;
    if (topAct === 'pause') {
      paused = !paused;
      render();
      return;
    }
    if (topAct === 'speed') {
      speedIdx = (speedIdx + 1) % AI_SPEEDS.length;
      render();
      return;
    }
    const viewId = target?.closest<HTMLElement>('[data-act="board-view"]')?.dataset.id;
    if (viewId) {
      activeView = activeView === viewId ? null : viewId;
      render();
      return;
    }

    /* ---- 攻击预览的确认/取消 ---- */
    const combat = target?.closest<HTMLElement>('[data-combat]')?.dataset.combat;
    if (combat === 'cancel') {
      setCombatPreview(null);
      return;
    }
    if (combat === 'confirm' && pendingCombat) {
      const { action } = pendingCombat;
      if (action.unitId !== selectedId || !act(action)) setCombatPreview(null);
      return;
    }

    /* ---- 面板动作 ---- */
    const actName = target?.closest<HTMLElement>('[data-act]')?.dataset.act;
    if (actName === 'settings') {
      openBattleSettings();
      return;
    }
    if (actName === 'unit-tab') {
      const el = target?.closest<HTMLElement>('[data-act="unit-tab"]');
      const tab = el?.dataset.tab === 'pack' ? 'pack' : el?.dataset.tab === 'action' ? 'action' : 'base';
      const curId = (inspected() ?? selected() ?? null)?.id ?? null;
      if (unitTab === tab && unitTabFor === curId) return;
      unitTab = tab;
      unitTabFor = curId;
      render();
      return;
    }
    if (actName === 'armor-slot') {
      const el = target?.closest<HTMLElement>('[data-act="armor-slot"]');
      const raw = el?.dataset.slot ?? 'all';
      const nextSlot: ArmorSlotFilter =
        raw === 'main' || raw === 'sub' || raw === 'plate' || raw === 'pack' || raw === 'system' || raw === 'device'
          ? raw
          : 'all';
      const curId = (inspected() ?? selected() ?? null)?.id ?? null;
      if (armorSlot === nextSlot && armorSlotFor === curId) return;
      armorSlot = nextSlot;
      armorSlotFor = curId;
      render();
      return;
    }
    if (actName === 'end-turn') {
      try {
        act({ type: 'END_TURN' });
      } catch (error) {
        console.error('[肉鸽 2.0] 玩家结束回合失败', error);
        if (state.current === 'A') flash('结束回合失败，请重试。');
      } finally {
        // 规则已换席时，即使这一帧画失败，AI 仍需接管。
        if (state.current !== 'A') void runAi();
        else checkEnd();
      }
      return;
    }
    if (actName === 'retry-ai') {
      if (aiError && state.current !== 'A') {
        paused = false;
        void runAi();
      }
      return;
    }
    if (actName === 'undo') {
      undo();
      return;
    }
    if (actName === 'surrender') {
      if (busy || finished) return;
      finished = true;
      handlers.onDone({ win: false, survivors: [], gold: state.players.A.gold, turns: state.turn });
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
    if (actName === 'disband') {
      const unit = selected();
      if (unit && unit.owner === 'A') act({ type: 'DISBAND', unitId: unit.id });
      return;
    }
    if (actName === 'drawer-toggle') {
      const open = drawerEl!.dataset.expanded !== 'true';
      drawerEl!.dataset.expanded = String(open);
      const btn = drawerEl!.querySelector<HTMLElement>('[data-act="drawer-toggle"]');
      btn?.setAttribute('aria-expanded', String(open));
      const stateEl = drawerEl!.querySelector<HTMLElement>('.drawer-state');
      if (stateEl) stateEl.textContent = open ? '收起' : '展开详情';
      return;
    }

    const skillId = target?.closest<HTMLElement>('[data-act="hero-skill"]')?.dataset.skill;
    if (skillId) {
      const unitId = target?.closest<HTMLElement>('[data-act="hero-skill"]')?.dataset.id;
      if (!unitId) return;
      const item = target?.closest<HTMLElement>('.skill-item');
      const inputEl = item?.querySelector<HTMLInputElement>('.skill-input');
      castSkill(unitId, skillId, inputEl ? inputEl.value : undefined);
      return;
    }

    const actionId = target?.closest<HTMLElement>('[data-act="unit-action"]')?.dataset.action;
    if (actionId) {
      const unitId = target?.closest<HTMLElement>('[data-act="unit-action"]')?.dataset.id;
      if (unitId) act({ type: 'UNIT_ACTION', unitId, actionId });
      return;
    }

    // 生产/建造/升级：肉鸽前三层没有城，也不让在战场上补员
    if (actName === 'recruit' || actName === 'build' || actName === 'upgrade') {
      flash('肉鸽里不能造兵：兵只从战利品、商店和事件来');
      return;
    }

    const rec = target?.closest<HTMLElement>('[data-parley]')?.dataset.parley;
    if (rec) {
      const u = state.units.find((x) => x.id === rec);
      if (u) recruitNeutral(u);
      return;
    }
    const dis = target?.closest<HTMLElement>('[data-dismiss]')?.dataset.dismiss;
    if (dis) {
      const u = state.units.find((x) => x.id === dis);
      if (u) dismissNeutral(u);
      return;
    }
  });

  /* ---- 折叠状态、缩放拖拽 ---- */
  sideEl!.addEventListener(
    'toggle',
    (e) => {
      const el = e.target as HTMLElement | null;
      if (!el || !el.classList.contains('card-fold')) return;
      if (el.dataset.fold === 'ops' || !el.dataset.fold) opsOpen = (el as HTMLDetailsElement).open;
      if (el.dataset.fold === 'log') logOpen = (el as HTMLDetailsElement).open;
    },
    true,
  );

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

  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => {
    fitDirty = true;
    applyFit();
  }) : null;
  ro?.observe(boardWrapEl);

  /* ---------------------------------------------------------------- 启动 */

  arrivalWaves();
  render();
  /*
   * 带伤进场时说一句。
   *
   * 上一战活下来的人只回 40%（`HEAL_PER_BATTLE`），换层才回满——这是设计，
   * 但界面以前只在血条上体现，玩家会以为"开局自己掉血"。把"为什么"写在
   * 战斗开始的第一条提示里，比事后解释有用。
   */
  const wounded = Object.entries(init.wounds ?? {}).filter(([, ratio]) => ratio < 0.995);
  if (wounded.length > 0) {
    flash(
      `带伤进场：${wounded
        .map(([type, ratio]) => `${unitName(type)} ${Math.round(ratio * 100)}%`)
        .join('、')}（每战恢复 40%，换层回满）`,
    );
  }
  // 让根节点拿到焦点，Ctrl+Z / Esc 才能用
  window.setTimeout(() => rootEl.focus(), 0);
  if (handlers.onBetaHooks && isBetaChannel()) {
    handlers.onBetaHooks({
      snapshot: () => ({ turn: state.turn, current: state.current, aiFrozen }),
      skipEnemyTurn: () => {
        if (finished || disposed) return '本场战斗已结束';
        if (busy) {
          skipRequested = true;
          return '已请求中断敌方本回合行动';
        }
        if (state.current === 'A') {
          const endRes = applyAction(state, { type: 'END_TURN' });
          if (endRes.ok) state = endRes.state;
        }
        let guard = 0;
        while (!finished && state.current !== 'A' && !outcomeOf(state, init) && guard < 8) {
          guard += 1;
          finishAiTurn();
        }
        if (state.current === 'A') arrivalWaves();
        checkEnd();
        render();
        notifyBetaDevtools();
        return `已跳过敌方回合（当前手 ${state.turn} · ${state.current} 席）`;
      },
      setAiFrozen: (on: boolean) => {
        aiFrozen = on;
        if (on && busy) skipRequested = true;
        notifyBetaDevtools();
        return on ? '已冻结肉鸽敌方 AI（敌方回合自动秒过）' : '已解除肉鸽敌方 AI 冻结';
      },
      refreshOwnUnits: () => {
        if (finished || disposed) return '本场战斗已结束';
        let count = 0;
        state = {
          ...state,
          units: state.units.map((u) => {
            if (u.owner !== 'A') return u;
            count += 1;
            const next = { ...u, moved: false, acted: false };
            delete next.attacksLeft;
            delete next.skillCd;
            delete next.skillCharge;
            delete next.skillTurn;
            return next;
          }),
        };
        render();
        notifyBetaDevtools();
        return `已刷新我方 ${count} 个单位的移动/攻击与技能冷却`;
      },
      healOwnUnits: () => {
        if (finished || disposed) return '本场战斗已结束';
        let count = 0;
        state = {
          ...state,
          units: state.units.map((u) => {
            if (u.owner !== 'A') return u;
            count += 1;
            return { ...u, hp: maxHpOf(state, u) };
          }),
        };
        render();
        notifyBetaDevtools();
        return `已将我方 ${count} 个单位回满生命`;
      },
      weakenEnemies: () => {
        if (finished || disposed) return '本场战斗已结束';
        let count = 0;
        state = {
          ...state,
          units: state.units.map((u) => {
            if (u.owner === 'A' || (init.allyCity && u.owner === 'B')) return u;
            count += 1;
            return { ...u, hp: 1 };
          }),
        };
        render();
        notifyBetaDevtools();
        return `已将 ${count} 个敌方单位设为 1 血`;
      },
      instantWin: () => {
        if (finished || disposed) return '本场战斗已结束';
        finished = true;
        handlers.onBetaHooks?.(null);
        handlers.onDone(resultOf(state, true));
        return '已直接判胜本场战斗';
      },
    });
  }
  if (state.current !== 'A') void runAi();

  return () => {
    disposed = true;
    handlers.onBetaHooks?.(null);
    settingsDialog?.close();
    clearActionFeedback();
    angleEvents.abort();
    ro?.disconnect();
    host.innerHTML = '';
  };
}

function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);
}

