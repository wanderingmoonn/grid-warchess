/**
 * 「借兵还将」实时战棋战斗屏。
 *
 * 直接复用主游戏的 3D 斜视棋盘（`ui/board.ts`）、侧栏面板（`ui/panel.ts`）、
 * 战斗反馈与浮字动效（`ui/combat-feedback.ts`）与音效/BGM，额外叠加：
 *   1. 三席协战控制：支持「一人双控」「双人同屏」「人机搭档（A 玩家 + B AI）」；
 *   2. 顶部「借兵战功实时追踪条」：实时显示每名借出单位的击杀 / 助攻 / 伤害与领悟档位；
 *   3. 借来「余烬重生」的原生留蛋孵化选格支持。
 */
import { aiEngines } from '../core/ai-loader.ts';
import { AI_MAX_STEPS, DEFAULT_BUDGET, aiActionKey, aiProgressFingerprint, aiStallGuard } from '../core/ai-meta.ts';
import { aiNextCheckedAction } from '../core/ai-action.ts';
import { EARTH } from '../core/board.ts';
import { playerView } from '../core/fog.ts';
import { earthH, earthW } from '../core/query.ts';
import {
  applyAction,
  attackableTargets,
  reachableTiles,
  unitsAtOn,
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
import type { BoardUi } from '../ui/board.ts';
import { boardAngleControlsHtml, createBoardRotation } from '../ui/board-rotation.ts';
import { resetMatchBgm, syncBgmForState } from '../ui/bgm.ts';
import {
  actionFeedback,
  actionMovePath,
  collectHpDrops,
  combatResultCues,
  hasActionFeedback,
  isCombatAction,
  unitImpacts,
} from '../ui/combat-feedback.ts';
import { eggPlacement } from '../ui/egg-placement.ts';
import { renderPanel } from '../ui/panel.ts';
import { loadChimeVolume, playChime } from '../ui/sound.ts';
import { loadTerrainRelief } from '../ui/terrain-relief.ts';
import { stackRank } from '../ui/unit-stack.ts';
import {
  battleOutcome,
  buildBorrowBattle,
  createBattleTracker,
  finalizeBattleReport,
  recordBattleStep,
  uidFromVariantType,
} from './battle.ts';
import { findUnitByUid, hasRelic, unitDisplayName } from './engine.ts';
import type { BorrowBattleReport, BorrowRun, TeamId } from './types.ts';

const sleep = (ms: number): Promise<void> => new Promise((r) => window.setTimeout(r, ms));
const AI_SPEEDS = [
  { label: '慢', ms: 120 },
  { label: '正常', ms: 50 },
  { label: '快', ms: 0 },
] as const;
const UNDO_LIMIT = 30;

export interface BorrowBattleHandlers {
  onDone: (report: BorrowBattleReport) => void;
  onExit: () => void;
}

export function mountBorrowBattle(
  host: HTMLElement,
  run: BorrowRun,
  handlers: BorrowBattleHandlers,
): () => void {
  const stage = run.stages[run.stageIdx]!;
  const bundle = buildBorrowBattle(run);
  const tracker = createBattleTracker(bundle, run);
  let state: GameState = bundle.state;

  let selectedId: string | null = null;
  let inspectedId: string | null = null;
  let selectedTile: { x: number; y: number } | null = null;
  let reach: number[] = [];
  let targets: string[] = [];
  let busy = false;
  let finished = false;
  let disposed = false;
  let speedIdx = 1;
  let boardZoom = 1;
  let unitTab: 'base' | 'action' | 'pack' = 'base';
  let unitTabFor: string | null = null;
  const undoStack: GameState[] = [];

  resetMatchBgm();
  const terrainRelief = loadTerrainRelief(window);
  const chimeVolume = loadChimeVolume();
  const angleEvents = new AbortController();

  const isHumanSeat = (p: PlayerId): p is TeamId => {
    if (p === 'A') return true;
    if (p === 'B') return run.controlMode !== 'coop-ai';
    return false;
  };

  const activeSeat = (): TeamId => {
    if (state.current === 'B' && isHumanSeat('B')) return 'B';
    return 'A';
  };

  // 构建战斗界面骨架
  host.innerHTML = `
    <div class="bl-battle-shell">
      <header class="bl-battle-top">
        <div class="bl-battle-head">
          <span class="bl-stage-pill">第 ${stage.index} / ${run.stages.length} 战</span>
          <strong>${stage.title}</strong>
          <span class="bl-turn-pill" data-bl-turn>甲方回合</span>
          <span class="bl-round-tag" data-bl-round>第 1 轮</span>
        </div>
        <div class="bl-battle-tools">
          <button type="button" class="bl-mini-btn" data-bl-act="undo" disabled>撤回</button>
          <button type="button" class="bl-mini-btn" data-bl-act="speed">AI：正常</button>
          <button type="button" class="bl-mini-btn" data-bl-act="zoom">缩放 1.0×</button>
          <span class="bl-angle-hud" data-bl-angle-hud>${boardAngleControlsHtml()}</span>
          <button type="button" class="bl-mini-btn primary" data-bl-act="endturn">结束本队回合</button>
          <button type="button" class="bl-mini-btn danger" data-bl-act="retreat">认输撤回</button>
        </div>
      </header>
      <div class="bl-loan-hud" data-bl-loan-hud ${run.activeLoans.length === 0 ? 'hidden' : ''}></div>
      <div class="bl-battle-main">
        <div class="bl-board-wrap" data-bl-wrap>
          <div class="bl-turn-toast" data-bl-toast hidden></div>
          <div class="bl-board-stage" data-bl-stage>
            <div class="board" data-bl-board></div>
          </div>
        </div>
        <aside class="bl-battle-side" data-bl-side></aside>
      </div>
    </div>
  `;

  const wrapEl = host.querySelector<HTMLElement>('[data-bl-wrap]')!;
  const stageEl = host.querySelector<HTMLElement>('[data-bl-stage]')!;
  const boardEl = host.querySelector<HTMLElement>('[data-bl-board]')!;
  const angleHudEl = host.querySelector<HTMLElement>('[data-bl-angle-hud]')!;
  const sideEl = host.querySelector<HTMLElement>('[data-bl-side]')!;
  const turnEl = host.querySelector<HTMLElement>('[data-bl-turn]')!;
  const roundEl = host.querySelector<HTMLElement>('[data-bl-round]')!;
  const loanHudEl = host.querySelector<HTMLElement>('[data-bl-loan-hud]')!;
  const toastEl = host.querySelector<HTMLElement>('[data-bl-toast]')!;
  const undoBtn = host.querySelector<HTMLButtonElement>('[data-bl-act="undo"]')!;
  const speedBtn = host.querySelector<HTMLButtonElement>('[data-bl-act="speed"]')!;
  const zoomBtn = host.querySelector<HTMLButtonElement>('[data-bl-act="zoom"]')!;
  const endTurnBtn = host.querySelector<HTMLButtonElement>('[data-bl-act="endturn"]')!;

  let fitDirty = true;
  let toastTimer: number | null = null;
  const showToast = (msg: string): void => {
    toastEl.textContent = msg;
    toastEl.hidden = false;
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toastEl.hidden = true;
    }, 1800);
  };

  const applyFit = (): void => {
    if (!fitDirty || disposed) return;
    fitDirty = false;
    const rect = stageEl.getBoundingClientRect();
    const availW = Math.max(200, rect.width - 16);
    const availH = Math.max(200, rect.height - 16);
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
  };

  const boardRotation = createBoardRotation({
    boardEl,
    boardWrapEl: wrapEl,
    boardScrollEl: stageEl,
    angleHudEl,
    getBoardZoom: () => boardZoom,
    getBoardSize: () => state,
    boardCamera: () => ({
      x: (stageEl.scrollLeft + stageEl.clientWidth / 2) / Math.max(1, boardEl.offsetWidth),
      y: (stageEl.scrollTop + stageEl.clientHeight / 2) / Math.max(1, boardEl.offsetHeight),
    }),
    centerBoardCamera: ({ x, y }) => {
      if (boardZoom <= 1) return;
      stageEl.scrollLeft = x * boardEl.offsetWidth - stageEl.clientWidth / 2;
      stageEl.scrollTop = y * boardEl.offsetHeight - stageEl.clientHeight / 2;
    },
    fitBoard: applyFit,
    markBoardDirty: () => {
      fitDirty = true;
    },
    rightButtonOrbit: false,
    storageSuffix: ':borrow-loan',
    clearCombatPreview: () => {},
    clearActionFeedback: () => {},
    render: () => render(),
  });
  boardRotation.bindAngleOrbit(angleEvents.signal);

  const onResize = (): void => {
    fitDirty = true;
    applyFit();
  };
  window.addEventListener('resize', onResize);

  const selectedUnit = (): Unit | undefined =>
    selectedId ? state.units.find((u) => u.id === selectedId && u.hp > 0) : undefined;
  const inspectedUnit = (): Unit | undefined =>
    inspectedId ? state.units.find((u) => u.id === inspectedId && u.hp > 0) : undefined;

  const stackAt = (x: number, y: number): Unit[] =>
    unitsAtOn(state, EARTH, x, y)
      .filter((u) => u.hp > 0)
      .sort((a, b) => stackRank(state, a) - stackRank(state, b));

  const refreshSelection = (): void => {
    const u = selectedUnit();
    const me = state.current;
    if (!u || !isHumanSeat(me) || u.owner !== me || busy || finished) {
      reach = [];
      targets = [];
      return;
    }
    reach = u.moved ? [] : [...reachableTiles(state, u).keys()];
    targets = u.acted ? [] : attackableTargets(state, u, 'cell').map((t) => t.id);
  };

  const hatchChoices = () => {
    if (isHumanSeat(state.current) && !busy && !finished) return eggPlacement(state);
    return undefined;
  };

  const renderLoanHud = (): void => {
    if (run.activeLoans.length === 0) return;
    const mutual = run.activeLoans.length === 2;
    const twinEcho = hasRelic(run, 'twin-echo') && mutual;
    loanHudEl.innerHTML = run.activeLoans
      .map((loan) => {
        const u = findUnitByUid(run, loan.uid);
        const m = tracker.metrics.get(loan.uid);
        if (!u || !m) return '';
        let badge = '待建功（助攻或击杀解锁特性）';
        let cls = 'wait';
        if (twinEcho || m.kills >= 2 || (m.kills >= 1 && m.assists >= 1) || m.damageDealt >= 45) {
          badge = '★ 大成功！高数值继承 + 特性全解锁';
          cls = 'great';
        } else if (m.kills >= 1 || m.assists >= 1 || m.damageDealt >= 12) {
          badge = '✓ 战功达成！归队可学特性 + 借高数值';
          cls = 'solid';
        }
        const fromLabel = loan.from === 'A' ? '甲' : '乙';
        const toLabel = loan.to === 'A' ? '甲' : '乙';
        return `
          <button type="button" class="bl-loan-chip ${cls}" data-bl-focus="${loan.uid}">
            <span class="bl-loan-route">${fromLabel} → ${toLabel}</span>
            <b>${unitDisplayName(u)}</b>
            <span class="bl-loan-stat">杀 ${m.kills} · 助 ${m.assists} · 伤 ${m.damageDealt}</span>
            <span class="bl-loan-badge">${badge}</span>
          </button>
        `;
      })
      .join('');
  };

  const render = (
    effects?: Pick<BoardUi, 'movePath' | 'impacts' | 'hpDrops'>,
  ): void => {
    if (disposed) return;
    const me = activeSeat();
    if (!finished) syncBgmForState(state, me, { expedition: true, boss: stage.kind === 'boss', customResult: true });
    refreshSelection();
    const view = playerView(state, me);
    const hatch = hatchChoices();
    const placingEgg = !!hatch?.cells.length;

    const ui: BoardUi = {
      ...effects,
      me,
      selectedId: inspectedId ?? selectedId,
      selectedCityId: null,
      reach: placingEgg ? [] : reach,
      targets: placingEgg ? [] : targets,
      siegeTargets: [],
      aimTiles: [],
      placingEgg,
      placeable: hatch?.cells ?? [],
      threat: [],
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

    const rounds = Math.max(1, Math.ceil(state.turn / 3));
    roundEl.textContent = `第 ${rounds} 轮`;
    const curLabel =
      state.current === 'A'
        ? '甲方回合'
        : state.current === 'B'
          ? run.controlMode === 'coop-ai'
            ? '乙方 AI 行动中…'
            : '乙方回合'
          : '敌军行动中…';
    turnEl.textContent = curLabel;
    turnEl.className = `bl-turn-pill seat-${state.current.toLowerCase()}`;

    const humanNow = isHumanSeat(state.current) && !busy && !finished;
    undoBtn.disabled = !humanNow || undoStack.length === 0;
    endTurnBtn.disabled = !humanNow;
    endTurnBtn.textContent =
      state.current === 'A' ? '结束甲方回合' : state.current === 'B' ? '结束乙方回合' : '等待行动…';

    renderLoanHud();

    const shown = inspectedUnit() ?? selectedUnit() ?? null;
    renderPanel(sideEl, {
      view,
      eggHint: hatch,
      me,
      selectedUnit: shown,
      ...(shown ? { unitTab: unitTabFor === shown.id ? unitTab : 'base' } : {}),
      selectedCityId: null,
      selectedTile,
      activeBoard: EARTH,
      forceMode: null,
      battleStatusInHeader: true,
      combatInspectMode: false,
      combatTargetCount: targets.length,
      opsOpen: false,
      logOpen: true,
      canUndo: !undoBtn.disabled,
      opsHtml: `
        <div class="hint">
          <b>借兵还将规则</b>：甲方（A）与乙方（B）同盟共战，消灭全部敌军即胜。<br/>
          <b>借兵建功</b>：带着【借】标单位参战，只要打出伤害、助攻或击杀，归队时即可带回寄宿方招牌特性与高维数值！<br/>
          <b>操作</b>：左键选兵 → 点蓝格移动 / 红框攻击；右键可只查看任意敌我面板。
        </div>`,
    });
  };

  const checkEnd = (): boolean => {
    const out = battleOutcome(state);
    if (!out) return false;
    finished = true;
    playChime(chimeVolume);
    const report = finalizeBattleReport(tracker, state, out === 'win');
    showToast(out === 'win' ? '战斗胜利！准备结算战利品与还将…' : '全军覆没，本次远征结束…');
    window.setTimeout(() => {
      if (!disposed) handlers.onDone(report);
    }, 650);
    return true;
  };

  const commitAction = (action: Action, recordUndo: boolean): boolean => {
    if (finished || disposed) return false;
    const prev = state;
    const res = applyAction(prev, action);
    if (!res.ok) {
      if (recordUndo && res.reason) showToast(res.reason);
      return false;
    }
    if (recordUndo) {
      undoStack.push(prev);
      if (undoStack.length > UNDO_LIMIT) undoStack.shift();
    }
    const me = activeSeat();
    const beforeView = hasActionFeedback(action) ? playerView(prev, me) : null;
    recordBattleStep(tracker, prev, res.state, action);
    state = res.state;
    const afterView = playerView(state, me);

    const movePath = actionMovePath(action, res.movePath);
    const hpDrops = collectHpDrops(prev, state);
    const impacts = unitImpacts(state, hpDrops, isCombatAction(action) ? action.unitId : null);
    if (action.type === 'ATTACK') playChime(chimeVolume * 0.7);

    if (action.type === 'END_TURN') {
      selectedId = null;
      inspectedId = null;
      undoStack.length = 0;
    }
    render({ movePath, impacts, hpDrops });
    if (beforeView) {
      const note = actionFeedback(beforeView, afterView, action, res.combatDefeats);
      if (note && isCombatAction(action)) {
        const cues = combatResultCues(beforeView, afterView, action, res.combatDefeats);
        if (cues.length > 0) paintCombatCues(boardEl, cues, 'result');
      }
    }
    refreshAngledBoardMotion(boardEl);
    if (checkEnd()) return true;

    if (!isHumanSeat(state.current)) {
      void runAiLoop();
    } else if (action.type === 'END_TURN' && run.controlMode === 'hotseat') {
      showToast(state.current === 'A' ? '轮到甲方指挥！' : '轮到乙方指挥！');
    }
    return true;
  };

  const runAiLoop = async (): Promise<void> => {
    if (busy || finished || disposed) return;
    busy = true;
    render();
    const engine = await aiEngines.v3();

    while (!disposed && !finished && !isHumanSeat(state.current)) {
      const seat = state.current;
      const guard = aiStallGuard();
      const rejected = new Set<string>();
      const budget = { ...DEFAULT_BUDGET, maxRecruit: 0, recruited: 0, upgraded: 0 };
      let steps = 0;

      while (!disposed && !finished && state.current === seat && steps < AI_MAX_STEPS) {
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

    busy = false;
    if (!disposed && !finished) {
      render();
      if (run.controlMode === 'hotseat') {
        showToast(state.current === 'A' ? '轮到甲方指挥！' : '轮到乙方指挥！');
      }
    }
  };

  // 棋盘交互（左键选兵/移动/攻击/孵蛋，右键只查看）
  const onBoardClick = (ev: MouseEvent): void => {
    if (finished || disposed) return;
    const humanNow = isHumanSeat(state.current) && !busy;
    const hatch = hatchChoices();
    const coords =
      coordsFromEvent(ev, humanNow && !hatch?.cells.length ? targets : undefined) ??
      cellAtPoint(boardEl, ev.clientX, ev.clientY);
    if (!coords) return;
    const { x, y } = coords;
    const idx = y * earthW(state) + x;
    selectedTile = { x, y };

    if (humanNow && hatch && hatch.cells.includes(idx)) {
      commitAction({ type: 'PLACE_EGG', x, y }, true);
      return;
    }

    const cur = selectedUnit();
    const stack = stackAt(x, y);

    // 1) 若已有选中兵且点了可攻击目标 → 直接攻击
    if (humanNow && cur && targets.length > 0) {
      const hitEnemy = stack.find((u) => targets.includes(u.id));
      if (hitEnemy) {
        commitAction({ type: 'ATTACK', unitId: cur.id, targetId: hitEnemy.id }, true);
        return;
      }
    }

    // 2) 若已有选中兵且点了可达格 → 直接移动
    if (humanNow && cur && reach.includes(idx)) {
      commitAction({ type: 'MOVE', unitId: cur.id, x, y }, true);
      return;
    }

    // 3) 否则选中/查看该格单位（同格多单位循环切换）
    if (stack.length > 0) {
      const curIdx = stack.findIndex((u) => u.id === (inspectedId ?? selectedId));
      const chosen = stack[(curIdx + 1) % stack.length]!;
      inspectedId = chosen.id;
      if (humanNow && chosen.owner === state.current) {
        selectedId = chosen.id;
      }
      render();
      return;
    }

    selectedId = null;
    inspectedId = null;
    render();
  };

  const onBoardContextMenu = (ev: MouseEvent): void => {
    ev.preventDefault();
    const coords = coordsFromEvent(ev) ?? cellAtPoint(boardEl, ev.clientX, ev.clientY);
    if (!coords) return;
    selectedTile = { x: coords.x, y: coords.y };
    const stack = stackAt(coords.x, coords.y);
    if (stack.length > 0) {
      inspectedId = stack[0]!.id;
    }
    render();
  };

  boardEl.addEventListener('click', onBoardClick);
  boardEl.addEventListener('contextmenu', onBoardContextMenu);

  // 侧栏页签切换
  sideEl.addEventListener('click', (ev) => {
    const tabBtn = (ev.target as HTMLElement).closest<HTMLElement>('[data-unit-tab]');
    if (tabBtn) {
      const t = tabBtn.dataset.unitTab as 'base' | 'action' | 'pack';
      const shown = inspectedUnit() ?? selectedUnit();
      if (shown && (t === 'base' || t === 'action' || t === 'pack')) {
        unitTab = t;
        unitTabFor = shown.id;
        render();
      }
    }
  });

  // 借兵追踪条点击定位
  loanHudEl.addEventListener('click', (ev) => {
    const chip = (ev.target as HTMLElement).closest<HTMLElement>('[data-bl-focus]');
    const uid = chip?.dataset.blFocus;
    if (!uid) return;
    const found = state.units.find(
      (u) => u.hp > 0 && (tracker.unitIdToUid.get(u.id) === uid || uidFromVariantType(u.type) === uid),
    );
    if (!found) return;
    inspectedId = found.id;
    if (isHumanSeat(state.current) && found.owner === state.current) selectedId = found.id;
    render();
  });

  // 顶栏按钮事件
  host.addEventListener('click', (ev) => {
    const btn = (ev.target as HTMLElement).closest<HTMLElement>('[data-bl-act]');
    if (!btn) return;
    const act = btn.dataset.blAct;
    if (act === 'undo') {
      if (busy || finished || !isHumanSeat(state.current) || undoStack.length === 0) return;
      state = undoStack.pop()!;
      selectedId = null;
      inspectedId = null;
      render();
    } else if (act === 'speed') {
      speedIdx = (speedIdx + 1) % AI_SPEEDS.length;
      speedBtn.textContent = `AI：${AI_SPEEDS[speedIdx]!.label}`;
    } else if (act === 'zoom') {
      const steps = [1, 1.25, 1.5, 1.85];
      const next = steps[(steps.indexOf(boardZoom) + 1) % steps.length]!;
      boardZoom = next;
      zoomBtn.textContent = `缩放 ${boardZoom.toFixed(1)}×`;
      fitDirty = true;
      render();
    } else if (act === 'endturn') {
      if (busy || finished || !isHumanSeat(state.current)) return;
      commitAction({ type: 'END_TURN' }, false);
    } else if (act === 'retreat') {
      if (finished) return;
      if (window.confirm('确认放弃当前战斗并结束本局「借兵还将」吗？')) {
        finished = true;
        handlers.onDone(finalizeBattleReport(tracker, state, false));
      }
    }
  });

  const onKey = (ev: KeyboardEvent): void => {
    if (finished || disposed) return;
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') {
      if (!busy && isHumanSeat(state.current) && undoStack.length > 0) {
        ev.preventDefault();
        state = undoStack.pop()!;
        render();
      }
    }
  };
  window.addEventListener('keydown', onKey);

  // 首帧渲染
  render();
  if (run.controlMode === 'hotseat') {
    showToast('第一回合 · 甲方先行');
  }

  return () => {
    disposed = true;
    angleEvents.abort();
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    window.removeEventListener('resize', onResize);
    window.removeEventListener('keydown', onKey);
    boardEl.removeEventListener('click', onBoardClick);
    boardEl.removeEventListener('contextmenu', onBoardContextMenu);
  };
}
