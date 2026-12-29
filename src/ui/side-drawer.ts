import type { PlayerView } from '../core/fog.ts';
import { evolutionsFrom } from '../core/musou/rules.ts';
import { citiesOf, cityName, musouEvolutionRestriction, utype } from '../core/rules.ts';
import type { City, GameState, PlayerId, Unit } from '../core/types.ts';
import { logEventSays } from './log-fold.ts';
import { extraResourceSummary } from './panel.ts';

/** 每页建立一次，折叠监听跟随侧栏节点。 */
export function createSideDrawer(deps: {
  sideEl: HTMLElement;
  drawerEl: HTMLElement;
  getDrawerState: () => {
    state: GameState;
    starOpen: boolean;
    selectedKind: string;
    camp: boolean;
    replaying: boolean;
    limitedReplay?: boolean;
    moveAvailable: boolean;
    attackAvailable: boolean;
    /** 上帝模式的侧栏标签页（G4，2026-12-14）：非上帝模式是 undefined */
    godTab?: 'panel' | 'shelf' | 'world' | 'items';
  };
  selectedUnit: (state: GameState) => Unit | undefined;
  selectedCity: (state: GameState) => City | undefined;
  me: () => PlayerId | null;
  myTurn: () => boolean;
  roomStatus?: () => string | undefined;
  watching: () => boolean;
  godMode: () => boolean;
  spectating: () => boolean;
  showBattleStatus: () => boolean;
  clearSelection: () => void;
  markBoardDirty: () => void;
  render: () => void;
}, signal?: AbortSignal) {
  const {
    sideEl, drawerEl, getDrawerState, selectedUnit, selectedCity, me, myTurn, watching,
    godMode, spectating, showBattleStatus, clearSelection, markBoardDirty, render,
  } = deps;

  /**
   * 侧栏折叠卡是否展开（「操作」「战报」各一个）。
   *
   * 面板是**整块重建**的（每回合、每次金币变动都会重写 innerHTML），`<details>`
   * 的 open 状态一重建就没了。所以状态存在这里，渲染时带上去；`<details>` 的
   * toggle 不冒泡，监听挂在 sideEl 上用捕获。
   */
  let opsOpen = false;
  let drawerExpanded = false;
  let logOpen = false;
  /** 桌面 Canvas-First 模式下，玩家通过右下角快捷入口主动展开右侧概况/战报/说明面板 */
  let desktopDockOpen = false;
  /**
   * 右上角「叉」= 把右侧面板整个收起来（取消选中之外，侧栏也收起）。
   * 收起后侧栏 `data-context='closed'`，桌面端 CSS 整块隐藏；
   * 再点棋盘上任何东西 / 右下角快捷入口 / 重新选中，都会重新展开。
   */
  let panelClosed = false;

  /**
   * 长列表里哪几个「还有 N 种」被点开了。
   *
   * 用集合而不是单个布尔：一座城按类别有三组（战斗/经济/建造），军营还多一组
   * 「还造不出来」，它们各开各的。键里带着城/营的 id，所以换一座城是新的账，
   * 不会串味。
   */
  const openFolds = new Set<string>();
  /**
   * 上一次渲染时，这一局已经触发过哪些关卡事件（id）。
   *
   * 只用来判断"**刚刚**触发了哪几条"，进而在它们带 `say` 时把战报展开。
   * 用集合而不是计数：`fired` 是 Set，重复触发同一 id 不会让长度变化，
   * 而我们要的正是"这条 id 是不是新的"。
   */
  const lastFired = new Set<string>();

  /*
   * 侧栏两张折叠卡（「操作」「战报」）的开合状态记录点。
   *
   * `<details>` 的 `toggle` 事件**不冒泡**，所以只能用捕获阶段挂在容器上。
   * 面板每次重建都会按这个标记重新加 `open`，收起/展开才不会一刷新就弹回去。
   */
  sideEl.addEventListener(
    'toggle',
    (e) => {
      const el = e.target as HTMLElement | null;
      if (!el) return;
      const open = (el as HTMLDetailsElement).open;
      /*
       * 长列表的「还有 N 种」：键由面板生成（`recruit:<id>:<组>`），开合记进集合。
       * 这一支必须放在 `card-fold` 判断**之前**吗？不必——两个 class 不会同时出现，
       * 但先判哪一个都得用 classList，不能只看 `data-fold`：卡片的 data-fold 是
       * `log`/`ops`，键的命名空间和这里不一样。
       */
      if (el.classList.contains('list-fold')) {
        const key = el.dataset.fold;
        if (key) {
          if (open) openFolds.add(key);
          else openFolds.delete(key);
        }
        return;
      }
      if (!el.classList.contains('card-fold')) return;
      // 用 data-fold 区分是哪一张：以后再加折叠卡只要加一个分支，不用改写这一处
      if (el.dataset.fold === 'log') logOpen = open;
      else if (!el.dataset.fold || el.dataset.fold === 'ops') opsOpen = open;
    },
    { capture: true, signal },
  );

  function syncLevelLog(state: GameState, replaying: boolean): void {
    /*
     * 关卡事件刚触发 → 把战报展开。
     *
     * 战报默认是收起的（它一场能滚几十行），事件却可能只在战报里说一句话：
     * 援军来了、桥塌了、邪龙又下了一颗蛋。收着的时候玩家根本不知道发生了什么，
     * 只能靠棋盘上突然多出来的一队兵自己猜。所以每次有新事件触发就展开一次，
     * 不管玩家上一秒是不是刚把它收起来——这是"有事发生了"的强制提示。
     *
     * 复盘里不展开：那是回放别人（或自己）的棋，翻到某一手时不该突然把面板撑开。
     */
    /*
     * 战报只在**带 `say` 的事件**触发时展开。
     *
     * 不带 `say` 的事件（刷兵、改地形、点亮一片）很可能是作者有意不让玩家知道的
     * 暗手，替它写进战报等于剧透；带 `say` 的则是作者明确要说的那句话。
     */
    const fired = state.levelState?.fired ?? [];
    if (!replaying) {
      const events = state.config.level?.events ?? [];
      const says = logEventSays(lastFired, fired, (id) => {
        const ev = events.find((e) => e.id === id);
        return ev?.do.some((a) => a.kind === 'log' || a.kind === 'card') ?? false;
      });
      if (says) logOpen = true;
      /*
       * 复盘期间不动基线：回放的 `state` 是另一份（跳到某一手的快照），
       * 拿它当基线，退出复盘后会把老事件当成"刚刚发生"再展开一次。
       */
      lastFired.clear();
      for (const id of fired) lastFired.add(id);
    }
  }

  /**
   * 侧栏整块重绘，但保住滚动位置。
   *
   * innerHTML 一换，滚动条就回到顶端。普通对局里这不过是"面板跳了一下"，
   * 在沙盒里却很致命：一场几十回合的仗打完，玩家正顺着战报往下读，
   * 收尾那一帧就把他甩回顶部，得重新往下滚一遍才找得到刚才看到哪。
   *
   * 内外两层一起记：侧栏自己会滚（.side），战报和货架还各有一个内层滚动条。
   */
  function keepSideScroll(paint: () => void): void {
    const outer = sideEl.scrollTop;
    const inner = Array.from(sideEl.querySelectorAll<HTMLElement>('.log, .god-shelf')).map(
      (el) => el.scrollTop,
    );

    paint();

    sideEl.scrollTop = outer;
    Array.from(sideEl.querySelectorAll<HTMLElement>('.log, .god-shelf')).forEach((el, i) => {
      el.scrollTop = inner[i] ?? 0;
    });
  }

  function updateDrawer(view: PlayerView, orderCaption?: string, egg?: { title: string; caption: string }): void {
    const { state, starOpen, selectedKind, camp, replaying, limitedReplay, moveAvailable, attackAvailable, godTab } = getDrawerState();
    const unit = selectedUnit(view.state);
    const city = selectedCity(view.state);
    const godShelf = godMode() && godTab === 'shelf';
    const godWorld = godMode() && godTab === 'world';
    const godItems = godMode() && godTab === 'items';
    const title = state.winner ? '战局结算' : starOpen ? '星图详情' : unit ? utype(view.state, unit.type).name : city ? cityName(city) : selectedKind === 'tile' ? '地形详情' : godShelf ? '沙盒兵种库' : godWorld ? '世界修改' : godItems ? '物品增删' : '战场概览';
    /*
     * 2026-12-14 G4：`godMode()` 不再**无条件**短路成 'god'。
     *
     * 以前上帝模式永远 `data-context='god'` → 侧栏是一直展开的浮层；而且那时
     * 侧栏被 `renderGodShelf` 整块替换，右下角三颗按钮（阵营/战报/说明）
     * 点下去要开的卡不在 DOM 里，全部落空（计划文档 §5）。
     * 现在 godMode 只当**兜底**（什么都没选、没开 dock 时的展开态）——
     * 选中单位 → 'unit'、点 dock → 'dock' 都按普通对局的规则来。
     */
    // 2026-12-21：收起态在"又选了什么 / 星图 / 结算 / 主动开了快捷入口"时自动重新展开。
    // 上帝模式不自动展开（不然收起后又弹回来）——要看得点棋盘或右下角。
    if (panelClosed && (unit || city || selectedKind === 'tile' || starOpen || state.winner || desktopDockOpen)) {
      panelClosed = false;
    }
    const context = panelClosed
      ? 'closed'
      : state.winner
      ? 'winner'
      : starOpen
        ? 'star'
        : unit
          ? 'unit'
          : city
            ? 'city'
            : selectedKind === 'tile'
              ? 'tile'
              : desktopDockOpen
                ? 'dock'
                : godMode()
                  ? 'god'
                  : 'idle';
    if (drawerEl.dataset.context !== context) drawerEl.dataset.context = context;
    /*
     * 上帝模式标记（2026-12-14）：侧栏标签页（战场概览 / 兵种货架）是一整块面板，
     * 宽度不该跟着 context 变——CSS 用 `[data-god='true']` 把它钉成固定 368px。
     * 复盘里不算（那会儿 `panelInput` 也不传 godTab）。
     */
    const godOn = godMode() && !replaying;
    if (drawerEl.dataset.god !== String(godOn)) drawerEl.dataset.god = String(godOn);
    const compactUnit = !!unit && selectedKind === 'unit' && !camp &&
      unit.owner === me() && !state.config.commanderMode && !spectating() && !replaying && !starOpen;
    drawerEl.dataset.compactUnit = String(compactUnit);
    const readiness = compactUnit && myTurn() ? [moveAvailable ? '可移动' : '', attackAvailable ? '当前有目标' : ''].filter(Boolean) : [];
    if (compactUnit && unit && myTurn() && state.config.level?.musou) {
      const cheapest = evolutionsFrom(view.state, unit).find((o) => !musouEvolutionRestriction(view.state, unit, o.to));
      if (cheapest) readiness.push(cheapest.affordable ? '可进化' : `进化差 ${cheapest.cost - view.state.players[unit.owner].gold} 金`);
    }
    const caption = (compactUnit && orderCaption) || (unit ? [`生命 ${unit.hp}`, ...(readiness.length ? readiness : [view.state.players[unit.owner].name])].join(' · ')
      : limitedReplay ? '你的视野 · 点棋盘查看详情'
      : watching() || replaying ? '全知视角 · 点棋盘查看详情'
      : godMode()
        ? '上帝模式 · 点棋盘查看详情'
        : (() => {
            const seat = me();
            // 上帝模式 / 观战位这条走不到（上面 godMode/watching 已经兜住了）——
            // 这里 seat 只可能是真的席位。真到了 null 就退一句保守的话，别下标炸掉。
            if (!seat) return '点棋盘查看详情';
            const extra = showBattleStatus() ? '' : extraResourceSummary(view.state, seat);
            const resPrefix = showBattleStatus()
              ? ''
              : `${view.state.players[seat].gold} 金${extra ? ` · ${extra}` : ''} · `;
            return `${resPrefix}${citiesOf(view.state, seat).length} 座城市 · ${myTurn() ? '轮到你行动' : deps.roomStatus?.() ?? '等待对方'}`;
          })());
    drawerEl.dataset.expanded = String(drawerExpanded);
    drawerEl.querySelector('[data-act="drawer-toggle"]')?.setAttribute('aria-expanded', String(drawerExpanded));
    const desktopTitle = drawerEl.querySelector<HTMLElement>('[data-ref="desktop-title"]');
    if (desktopTitle && desktopTitle.textContent !== title) desktopTitle.textContent = title;
    for (const [key, value] of [['title', egg?.title ?? title], ['caption', egg?.caption ?? caption], ['state', drawerExpanded ? '收起详情' : '展开详情']]) {
      const label = drawerEl.querySelector<HTMLElement>(`[data-ref="drawer-${key}"]`);
      if (label && label.textContent !== value) label.textContent = value;
    }
  }

  function closeDesktopDock(): void {
    desktopDockOpen = false;
  }

  /** 切换棋局和点选目标时留出棋盘。调用方会在同一帧重绘。 */
  function collapseDrawer(): void {
    if (!drawerExpanded) return;
    drawerExpanded = false;
    markBoardDirty();
  }

  function toggleDrawer(): void {
    drawerExpanded = !drawerExpanded;
    markBoardDirty();
    render();
  }

  /** 右上角「叉」：取消选中**并且**把右侧面板整个收起来。 */
  function clearSelectionAndDrawer(): void {
    clearSelection();
    opsOpen = false;
    logOpen = false;
    desktopDockOpen = false;
    panelClosed = true;
    render();
  }



  function openDesktopDock(el: HTMLElement): void {
    const tab = el.dataset.dock ?? 'match';
    clearSelection();
    desktopDockOpen = true;
    if (tab === 'log') {
      logOpen = true;
      opsOpen = false;
    } else if (tab === 'ops') {
      opsOpen = true;
    }
    render();
    if (tab === 'match') {
      const fold = sideEl.querySelector<HTMLDetailsElement>('[data-panel-fold="match"]');
      if (fold) fold.open = true;
      sideEl.scrollTop = 0;
    } else if (tab === 'log') {
      const node = sideEl.querySelector<HTMLElement>('.card-log');
      if (node && typeof node.scrollIntoView === 'function') node.scrollIntoView({ block: 'nearest' });
    } else if (tab === 'ops') {
      const node = sideEl.querySelector<HTMLElement>('.card-detail');
      if (node && typeof node.scrollIntoView === 'function') node.scrollIntoView({ block: 'nearest' });
    }
  }

  return {
    get opsOpen() { return opsOpen; },
    get logOpen() { return logOpen; },
    get openFolds(): ReadonlySet<string> { return openFolds; },
    keepSideScroll,
    updateDrawer,
    closeDesktopDock,
    syncLevelLog,
    collapseDrawer,
    toggleDrawer,
    clearSelectionAndDrawer,
    openDesktopDock,
  };
}
