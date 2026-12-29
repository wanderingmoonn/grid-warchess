import type { PlayerView } from '../core/fog.ts';
import { boardOf } from '../core/board.ts';
import { gridLabel } from '../core/grid-label.ts';
import { surfaceTerrain } from '../core/bridges.ts';
import { terrainNameOf } from '../core/terrain-defs.ts';
import { footprintOf } from '../core/rules.ts';
import { angledBoardMarker, type BoardHit, type BoardUi } from './board.ts';
import { isRecordingKeybinding, matchesShortcut } from './keybindings.ts';
import { unitActivity } from './tactical-marks.ts';
import { inZone, zoneStyles } from './level-zones.ts';

type Cell = Pick<BoardHit, 'x' | 'y'>;

/** 读屏和定位都只取绘制层收到的视图。未知格不读原地形、城、敌兵或地上物。 */
export function cellDescription(view: PlayerView, ui: BoardUi, { x, y }: Cell): string {
  const { state } = view;
  const grid = boardOf(state, view.board);
  const i = y * grid.w + x;
  const visible = !state.fog || (view.visibleByBoard[view.board] ?? view.visible).includes(i);
  const text = [gridLabel(x, y)];
  const tile = grid.tiles[i];
  if (!visible && view.terrainHidden) {
    const last = view.rememberedTiles.get(i);
    text.push(last ? '记忆中为' + terrainNameOf(last) : '未侦察');
  } else if (tile) {
    const terrain = surfaceTerrain(tile);
    if (terrain !== 'city' || !visible) text.push(terrainNameOf(terrain));
  }
  if (!visible) text.push('视野外');
  if (visible) {
    for (const city of state.cities) {
      if (x < city.x || x >= city.x + city.size || y < city.y || y >= city.y + city.size) continue;
      text.push(city.ruined ? '废墟' : city.owner === ui.me ? '己方城市' : '城市');
      if (ui.siegeTargets.includes(city.id)) text.push('可攻城');
    }
    for (const unit of state.units) {
      if (unit.x > x || unit.y > y) continue;
      const n = footprintOf(state, unit);
      if (x >= unit.x + n || y >= unit.y + n) continue;
      const own = unit.owner === ui.me;
      text.push((own ? '己方' : '其他阵营') + (state.unitTypes[unit.type]?.name ?? '单位') + '，生命 ' + unit.hp);
      if (own && state.current === ui.me && (unit.moved || unit.acted)) {
        const action = unitActivity(state, unit);
        text.push(action === 'attack' ? '仍可攻击' : action === 'move' ? '仍可移动' : '行动已用完');
      }
      if (ui.targets.includes(unit.id)) text.push('可攻击');
    }
  }
  if (ui.reach.includes(i)) text.push('可移动');
  else if (ui.threat.includes(i)) text.push('威胁范围');
  if (ui.placeable.includes(i)) text.push('可建造');
  if (ui.tutorialTiles?.includes(i)) text.push('提示格');
  for (const { kind, label, zone } of ui.objectiveZones ?? []) {
    if (inZone(zone, x, y)) text.push(zoneStyles[kind].title + '，' + label);
  }
  return text.join('，');
}

export function bindBoardKeys(board: HTMLElement, signal: AbortSignal, hooks: {
  activate: (event: KeyboardEvent, cell: Cell) => void;
  focus: (x: number, y: number) => void;
  enabled: () => boolean;
  enter: () => void;
}) {
  const doc = board.ownerDocument;
  const cursor = doc.createElement('span');
  cursor.className = 'key-cursor';
  cursor.setAttribute('aria-hidden', 'true');
  cursor.hidden = true;
  const status = doc.createElement('span');
  status.className = 'key-cell-status';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-atomic', 'true');
  board.append(cursor, status);
  let view: PlayerView | undefined;
  let ui: BoardUi | undefined;
  let cell: Cell | undefined;
  let usingKeys = false;

  function clear(): void {
    cursor.hidden = true;
    status.textContent = '';
  }
  function show(reveal = true): void {
    if (!view || !ui || !cell || !usingKeys || doc.activeElement !== board || !hooks.enabled()) {
      clear();
      return;
    }
    const grid = boardOf(view.state, view.board);
    const { x, y } = cell;
    const point = angledBoardMarker(board, x, y);
    cursor.style.left = ((point?.[0] ?? (x + 0.5) / grid.w) * 100) + '%';
    cursor.style.top = ((point?.[1] ?? (y + 0.5) / grid.h) * 100) + '%';
    const name = gridLabel(x, y);
    if (cursor.dataset.label !== name) cursor.dataset.label = name;
    const description = cellDescription(view, ui, cell);
    if (status.textContent !== description) status.textContent = description;
    cursor.hidden = false;
    if (reveal) hooks.focus(x, y);
  }

  function origin(): Cell {
    const { state } = view!;
    const { w, h } = boardOf(state, view!.board);
    const mark = ui!.tutorialTiles?.[0];
    const selected = state.units.find(u => u.id === ui!.selectedId) ?? state.cities.find(c => c.id === ui!.selectedCityId);
    const start = selected ?? (mark !== undefined ? { x: mark % w, y: Math.floor(mark / w) } : undefined)
      ?? state.units.find(u => u.owner === ui!.me) ?? state.cities.find(c => c.owner === ui!.me);
    return start ? { x: start.x, y: start.y } : { x: Math.floor(w / 2), y: Math.floor(h / 2) };
  }

  function commandPanel(): void {
    const unit = view?.state.units.find(u => u.id === ui?.selectedId);
    const finished = unit && unit.owner === ui?.me && view && unitActivity(view.state, unit) === 'done';
    const selectors = [
      '[data-combat=confirm]', '.cb-go', '[data-tut=ford]', '[data-tut=next]', '.tut-ring[data-act]',
      '[data-act=rebuild-city]', ...(finished || (!ui?.selectedId && !ui?.selectedCityId) ? ['[data-act=end-turn]'] : []),
      '.side-drawer[data-expanded=false] .drawer-toggle',
      '#side .btn-primary', '#side button', '[data-act=end-turn]', '[data-tut=done]',
    ];
    for (const q of selectors) {
      const el = [...doc.querySelectorAll<HTMLElement>(q)].find(n =>
        !n.matches(':disabled') && !n.closest('[hidden], [inert]') && n.getClientRects().length && doc.defaultView?.getComputedStyle(n).visibility === 'visible');
      if (el) { el.focus(); return; }
    }
  }

  const directions: Record<string, readonly [number, number]> = {
    ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1],
  };
  board.addEventListener('blur', clear, { signal });
  doc.addEventListener('pointerdown', () => {
    usingKeys = false;
    cell = undefined;
    clear();
  }, { capture: true, signal });
  board.addEventListener('focus', () => {
    if (view && ui && usingKeys) { cell ??= origin(); show(); }
  }, { signal });

  return {
    get navigating(): boolean { return usingKeys; },
    update(next: PlayerView, overlay: BoardUi): void {
      if (view && (view.board !== next.board || view.state.seed !== next.state.seed || view.state.turn !== next.state.turn ||
          ui?.me !== overlay.me || (cell && (cell.x >= boardOf(next.state, next.board).w || cell.y >= boardOf(next.state, next.board).h)))) {
        cell = undefined;
      }
      view = next;
      ui = overlay;
      if (!cursor.hidden) show(false);
    },
    handle(e: KeyboardEvent): boolean {
      if (e.defaultPrevented || e.isComposing || isRecordingKeybinding() || !view || !ui || !hooks.enabled()) return false;
      const target = e.target as HTMLElement | null;
      if (target?.isContentEditable || target?.closest?.('input,textarea,select,[role=textbox]')) return false;
      if (matchesShortcut(e, 'focusPanel')) {
        usingKeys = true;
        commandPanel();
        return true;
      }
      if (matchesShortcut(e, 'focusBoard')) {
        usingKeys = true;
        hooks.enter();
        cell ??= origin();
        board.focus({ preventScroll: true });
        show();
        return true;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return false;
      if (e.key === 'Escape' && usingKeys) {
        usingKeys = false;
        clear();
        if (doc.activeElement === board) board.blur();
        return false;
      }
      if (target !== board) return false;
      const dir = directions[e.key];
      if (!dir && e.key !== 'Enter') return false;
      usingKeys = true;
      const grid = boardOf(view.state, view.board);
      if (!cell) { cell = origin(); show(); return true; }
      if (dir) {
        cell = {
          x: Math.min(grid.w - 1, Math.max(0, cell.x + dir[0])),
          y: Math.min(grid.h - 1, Math.max(0, cell.y + dir[1])),
        };
        show();
      } else if (!e.repeat) {
        hooks.activate(e, cell);
        show(false);
        if (doc.querySelector('[data-combat=confirm], [data-tut=ford]:not([hidden])') && hooks.enabled()) commandPanel();
      }
      return true;
    },
  };
}
