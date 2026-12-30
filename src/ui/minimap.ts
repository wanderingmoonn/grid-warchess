/**
 * 大地图战术小地图（Minimap）。
 *
 * 定位与原则：
 * - 在大地图（边长 >= 18，如 E2 18×18 ~ E5/E8 32×32 或大型战役/自定义图）在棋盘外的操作区显示；
 * - 严格遵守战争迷雾（PlayerView.visible / memory），绝不泄露雾中敌军或未探明宝箱；
 * - 实时绘制地形底色、城池、己方/可见敌军单位、可见宝箱、当前选中单位金圈与当前视口白框；
 * - **大单位**（`footprintOf` > 1，2×2 / 3×3）按占地画满整块（锚点在左上角，占 n×n 格），
 *   1×1 才画圆点（2026-12-25：以前一律只画锚点那一格）；
 * - 支持点击与拖拽平滑定位主棋盘镜头，右上角按钮 / M 键一键折叠展开（CSS 里 `.mm-body[hidden]{display:none}`
 *   必须留着，否则 `display:flex` 会盖过浏览器默认的 `[hidden]` 规则 → 按钮看起来没反应），jsdom 环境安全降级。
 */

import { boardIdOf, boardOf, EARTH } from '../core/board.ts';
import { footprintOf } from '../core/query.ts';
import type { PlayerView } from '../core/fog.ts';
import type { BoardId, PlayerId, Terrain } from '../core/types.ts';
import { formatShortcut, getKeybinding, subscribeKeybindings } from './keybindings.ts';
import { zoneStyles, type ObjectiveZone } from './level-zones.ts';

const COLLAPSE_KEY = 'warchess:minimap-collapsed:v1';
const MINIMAP_MIN_SIDE = 18;
const CANVAS_CSS = 136;

const TERRAIN_COLOR: Record<Terrain, string> = {
  plain: '#d6ccb4',
  forest: '#5c8559',
  hill: '#ae9671',
  mountain: '#70685d',
  water: '#3f76a3',
  shallow: '#71a3c7',
  bridge: '#b9935f',
  city: '#c9b793',
};

const TERRAIN_MEM_COLOR: Record<Terrain, string> = {
  plain: '#807a6d',
  forest: '#455946',
  hill: '#6e6251',
  mountain: '#4c4842',
  water: '#2e4c66',
  shallow: '#49657a',
  bridge: '#736045',
  city: '#7c7260',
};

const TEAM_COLOR: Record<PlayerId, string> = {
  A: '#2f80ed',
  B: '#e04f47',
  C: '#2ea86f',
  D: '#d99124',
  E: '#9b59b6',
  F: '#17a2b8',
  G: '#e67e22',
  H: '#ec4899',
};

export interface MinimapViewportRect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  zoomed: boolean;
}

export interface MinimapRenderInput {
  view: PlayerView;
  boardId: BoardId;
  objectiveZones?: readonly ObjectiveZone[];
  selectedUnitId: string | null;
  viewport: MinimapViewportRect;
  detailsOpen?: boolean;
  hidden?: boolean;
}

export interface TacticalMinimap {
  el: HTMLElement;
  update(input: MinimapRenderInput): void;
  toggle(): boolean;
  isVisible(): boolean;
  isCollapsed(): boolean;
  destroy(): void;
}

function loadCollapsed(): boolean {
  try {
    return typeof localStorage !== 'undefined' && localStorage.getItem(COLLAPSE_KEY) === '1';
  } catch {
    return false;
  }
}

function saveCollapsed(v: boolean): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(COLLAPSE_KEY, v ? '1' : '0');
  } catch {
    // ignore
  }
}

/** 判别一张棋盘是否达到需要战术小地图的规模（纯函数，可直接单测）。 */
export function shouldShowMinimap(w: number, h: number): boolean {
  return w >= MINIMAP_MIN_SIDE || h >= MINIMAP_MIN_SIDE;
}

export function createTacticalMinimap(
  host: HTMLElement,
  onFocusTile: (tx: number, ty: number, dragging: boolean) => void,
): TacticalMinimap {
  const doc = host.ownerDocument;
  const el = doc.createElement('div');
  el.className = 'tactical-minimap';
  el.hidden = true;
  el.innerHTML = `
    <div class="mm-head">
      <span class="mm-title" data-mm-size>小地图</span>
      <button class="mm-toggle" type="button" data-minimap="toggle" title="展开/收起小地图 (M)" aria-label="展开或收起小地图">收起</button>
    </div>
    <div class="mm-body">
      <canvas class="mm-canvas" width="${CANVAS_CSS}" height="${CANVAS_CSS}"></canvas>
    </div>
  `;
  host.appendChild(el);

  const sizeEl = el.querySelector<HTMLElement>('[data-mm-size]')!;
  const toggleBtn = el.querySelector<HTMLButtonElement>('[data-minimap="toggle"]')!;
  const bodyEl = el.querySelector<HTMLElement>('.mm-body')!;
  const canvas = el.querySelector<HTMLCanvasElement>('.mm-canvas')!;

  const narrow = doc.defaultView?.matchMedia?.('(max-width: 920px), (max-height: 495px)');
  let compact = !!narrow?.matches;
  let preferred = loadCollapsed();
  let collapsed = compact || preferred;
  let lastW = 0;
  let lastH = 0;
  let lastInput: MinimapRenderInput | null = null;
  let dragging = false;

  function syncToggleTitle(): void {
    const key = getKeybinding('toggleMinimap') ? ` (${formatShortcut('toggleMinimap')})` : '';
    toggleBtn.title = `展开/收起小地图${key}`;
  }

  function syncCollapsedUi(): void {
    el.classList.toggle('is-collapsed', collapsed);
    bodyEl.hidden = collapsed;
    toggleBtn.textContent = narrow?.matches ? (collapsed ? '战术图' : '收起图') : (collapsed ? '展开' : '收起');
    toggleBtn.setAttribute('aria-expanded', String(!collapsed));
    syncToggleTitle();
  }
  syncCollapsedUi();
  const unsubKeys = subscribeKeybindings(syncToggleTitle);

  // 打开详情或切到小屏只暂时收起。手动展开后仍能拖动，定位结束自动让出操作区。
  function syncMode(): void {
    const next = !!narrow?.matches || !!lastInput?.detailsOpen;
    if (compact !== next) {
      compact = next;
      collapsed = next || preferred;
    }
    syncCollapsedUi();
  }
  function resized(): void {
    syncMode();
    if (!el.hidden && !collapsed && lastInput) draw(lastInput);
  }
  narrow?.addEventListener?.('change', resized);

  function toggle(): boolean {
    if (el.hidden) return false;
    collapsed = !collapsed;
    if (!compact) {
      preferred = collapsed;
      saveCollapsed(collapsed);
    }
    syncCollapsedUi();
    if (!collapsed && lastInput) draw(lastInput);
    return !collapsed;
  }
  toggleBtn.addEventListener('click', (ev) => {
    ev.stopPropagation();
    toggle();
  });

  function pointerToTile(ev: PointerEvent): { tx: number; ty: number } | null {
    if (lastW <= 0 || lastH <= 0) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const rx = Math.min(0.999, Math.max(0, (ev.clientX - rect.left) / rect.width));
    const ry = Math.min(0.999, Math.max(0, (ev.clientY - rect.top) / rect.height));
    return {
      tx: Math.floor(rx * lastW),
      ty: Math.floor(ry * lastH),
    };
  }

  canvas.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    ev.preventDefault();
    ev.stopPropagation();
    dragging = true;
    canvas.setPointerCapture?.(ev.pointerId);
    const hit = pointerToTile(ev);
    if (hit) onFocusTile(hit.tx, hit.ty, false);
  });

  canvas.addEventListener('pointermove', (ev) => {
    if (!dragging) return;
    ev.preventDefault();
    const hit = pointerToTile(ev);
    if (hit) onFocusTile(hit.tx, hit.ty, true);
  });

  const endDrag = (ev: PointerEvent) => {
    if (!dragging) return;
    dragging = false;
    if (compact && !collapsed) toggle();
    try {
      canvas.releasePointerCapture?.(ev.pointerId);
    } catch {
      // ignore
    }
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  function draw(input: MinimapRenderInput): void {
    const { view, boardId, selectedUnitId, viewport } = input;
    const s = view.state;
    const grid = boardOf(s, boardId);
    const { w, h, tiles } = grid;
    lastW = w;
    lastH = h;

    const ctx = canvas.getContext?.('2d');
    if (!ctx) return;

    const dpr = Math.max(1, Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1));
    const cssW = w >= h ? CANVAS_CSS : Math.max(76, Math.round((CANVAS_CSS * w) / h));
    const cssH = h >= w ? CANVAS_CSS : Math.max(76, Math.round((CANVAS_CSS * h) / w));
    canvas.style.width = `${cssW}px`;
    canvas.style.height = `${cssH}px`;
    const pxW = Math.round(cssW * dpr);
    const pxH = Math.round(cssH * dpr);
    if (canvas.width !== pxW || canvas.height !== pxH) {
      canvas.width = pxW;
      canvas.height = pxH;
    }

    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.fillStyle = '#1b1d22';
    ctx.fillRect(0, 0, cssW, cssH);

    const cw = cssW / w;
    const ch = cssH / h;
    const visArr = view.visibleByBoard[boardId] ?? view.visible;
    const fogOn = s.fog !== false && s.showAll !== true;
    const visSet = fogOn ? new Set(visArr) : null;
    const terrainHidden = fogOn && view.terrainHidden === true;
    const memMap = terrainHidden ? view.rememberedTiles : null;

    // 1. 地形层（遵守常规迷雾与浓雾蔽野记忆地形）
    for (let y = 0; y < h; y += 1) {
      for (let x = 0; x < w; x += 1) {
        const idx = y * w + x;
        const visible = !visSet || visSet.has(idx);
        if (terrainHidden && !visible) {
          const memTerrain = memMap?.get(idx);
          if (!memTerrain) continue;
          ctx.fillStyle = TERRAIN_MEM_COLOR[memTerrain] ?? '#7c7566';
          ctx.fillRect(x * cw, y * ch, Math.ceil(cw), Math.ceil(ch));
          continue;
        }
        const tile = tiles[idx];
        const t = tile?.terrain ?? 'plain';
        ctx.fillStyle = visible ? (TERRAIN_COLOR[t] ?? '#d6ccb4') : (TERRAIN_MEM_COLOR[t] ?? '#7c7566');
        ctx.fillRect(x * cw, y * ch, Math.ceil(cw), Math.ceil(ch));
      }
    }

    // 2. 城池层
    for (const c of s.cities) {
      if (boardIdOf(c) !== boardId) continue;
      const idx = c.y * w + c.x;
      if (terrainHidden && visSet && !visSet.has(idx) && !memMap?.has(idx)) continue;
      const cx = c.x * cw;
      const cy = c.y * ch;
      const sw = Math.max(4, c.size * cw);
      const sh = Math.max(4, c.size * ch);
      ctx.fillStyle = c.ruined ? '#6b7280' : c.owner ? (TEAM_COLOR[c.owner] ?? '#f59e0b') : '#a8a29e';
      ctx.fillRect(cx, cy, sw, sh);
      ctx.strokeStyle = '#fffbeb';
      ctx.lineWidth = 1;
      ctx.strokeRect(cx + 0.5, cy + 0.5, Math.max(1, sw - 1), Math.max(1, sh - 1));
    }

    // 3. 可见远征宝箱（仅地球层可见格）
    if (boardId === EARTH && s.chests?.length) {
      for (const chest of s.chests) {
        const idx = chest.y * w + chest.x;
        if (visSet && !visSet.has(idx)) continue;
        const cx = (chest.x + 0.5) * cw;
        const cy = (chest.y + 0.5) * ch;
        const r = Math.max(2.1, Math.min(cw, ch) * 0.45);
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath();
        ctx.moveTo(cx, cy - r);
        ctx.lineTo(cx + r, cy);
        ctx.lineTo(cx, cy + r);
        ctx.lineTo(cx - r, cy);
        ctx.closePath();
        ctx.fill();
      }
    }

    // 公开目标只画边，不盖住单位和战争迷雾。
    if (boardId === EARTH && input.objectiveZones?.length) {
      ctx.save();
      for (const { kind, zone: { x0, y0, x1, y1 } } of input.objectiveZones) {
        const inset = Math.min(1.4, cw / 4, ch / 4);
        const rect = () => ctx.strokeRect(x0 * cw + inset, y0 * ch + inset,
          (x1 - x0 + 1) * cw - inset * 2, (y1 - y0 + 1) * ch - inset * 2);
        ctx.strokeStyle = '#fff9e8';
        ctx.lineWidth = 2.8;
        rect();
        ctx.strokeStyle = zoneStyles[kind].color;
        ctx.lineWidth = 1.6;
        rect();
      }
      ctx.restore();
    }

    // 4. 单位层（view.state.units 已做迷雾裁剪）
    //   2026-12-25：大单位（2×2 / 3×3，`footprintOf`）以前只画锚点那一格的一个圆点，
    //   看起来像只有左上角那一格有兵。现在按占地画满整块（锚点在左上角，占 n×n 格）：
    //   1×1 仍是圆点，n>1 画整块方块 + 居中圆点 / 选中金框。
    for (const u of s.units) {
      if (boardIdOf(u) !== boardId) continue;
      const idx = u.y * w + u.x;
      if (visSet && !visSet.has(idx)) continue;
      const fp = Math.max(1, footprintOf(s, u));
      const color = TEAM_COLOR[u.owner] ?? '#e5e7eb';
      if (fp > 1) {
        const bx = u.x * cw;
        const by = u.y * ch;
        const bw = Math.max(3, fp * cw);
        const bh = Math.max(3, fp * ch);
        ctx.fillStyle = color;
        ctx.fillRect(bx, by, bw, bh);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.lineWidth = 1;
        ctx.strokeRect(bx + 0.5, by + 0.5, Math.max(1, bw - 1), Math.max(1, bh - 1));
        if (u.id === selectedUnitId) {
          ctx.strokeStyle = '#fef08a';
          ctx.lineWidth = 1.8;
          ctx.strokeRect(bx + 1.2, by + 1.2, Math.max(1, bw - 2.4), Math.max(1, bh - 2.4));
        }
        continue;
      }
      const cx = (u.x + 0.5) * cw;
      const cy = (u.y + 0.5) * ch;
      const r = Math.max(1.9, Math.min(cw, ch) * 0.42);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      if (u.id === selectedUnitId) {
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(cx, cy, r + 1.8, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // 5. 当前视口白框（仅缩放后绘制）
    if (viewport.zoomed) {
      const rx = Math.max(0.5, viewport.x0 * cssW);
      const ry = Math.max(0.5, viewport.y0 * cssH);
      const rw = Math.max(8, (viewport.x1 - viewport.x0) * cssW);
      const rh = Math.max(8, (viewport.y1 - viewport.y0) * cssH);
      ctx.strokeStyle = 'rgba(255, 250, 235, 0.92)';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(rx, ry, Math.min(cssW - rx - 0.5, rw), Math.min(cssH - ry - 0.5, rh));
    }

    ctx.restore();
  }

  return {
    el,
    update(input) {
      lastInput = input;
      const grid = boardOf(input.view.state, input.boardId);
      const show = !input.hidden && shouldShowMinimap(grid.w, grid.h);
      el.hidden = !show;
      if (!show) return;
      if (compact !== (!!narrow?.matches || !!input.detailsOpen)) syncMode();
      sizeEl.textContent = `战术图 ${grid.w}×${grid.h}`;
      if (!collapsed) draw(input);
    },
    toggle,
    isVisible() {
      return !el.hidden;
    },
    isCollapsed() {
      return collapsed;
    },
    destroy() {
      unsubKeys();
      narrow?.removeEventListener?.('change', resized);
      el.remove();
    },
  };
}
