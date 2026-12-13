/**
 * 编辑器里"一块地形网格"的共用底座。
 *
 * 为什么要有这个文件：画布（E2）、摆兵（E3）、事件选区/落点（E4）都需要同一件事——
 * 把 `rows` 摊成格子、把城标出来、把点击换算成坐标。前两块各写了一份，
 * 到第三块再抄一遍就是三份会各自漂移的实现（第一份改了城标，另两份不会动）。
 *
 * 这里只管共用的底图和手势：
 *   1. 城市占格的计算（一座 2×2 的城压住哪几格）；
 *   2. 把网格画出来（地形 class + 可选覆盖物）；
 *   3. 指针坐标、拖框和选区提示。
 * "点一下要干什么"留在各个面板里，因为那才是它们各自的东西。
 */

import { passable } from '../core/config.ts';
import { cityLookup, DEFAULT_CITY_SIZE as EDITOR_CITY_SIZE, type CityHit } from '../core/fixed-maps.ts';
import { levelCityPoints, levelSeats } from '../core/level-deployment.ts';
import type { LevelDef, LevelZone } from '../core/level.ts';
import { terrainFromChar } from '../core/mapgen.ts';
import { PLAYER_ORDER, type PlayerId, type Terrain } from '../core/types.ts';

export { cityLookup, EDITOR_CITY_SIZE, type CityHit };

export type CityPoints = ReturnType<typeof levelCityPoints>;

/** 快照与编辑副本都保留单座城市的时代，不共享可变的城位。 */
export function cloneCities(src: CityPoints, seats: readonly PlayerId[] = PLAYER_ORDER): CityPoints {
  const copy: CityPoints = {};
  for (const seat of seats) {
    const list = src[seat];
    if (list?.length) copy[seat] = list.map((p) => ({ ...p }));
  }
  return copy;
}

/** 与 levelCityPoints 对应。画布和席位面板用相同的规则拆回地图和席位配置。 */
export function withLevelCities(level: LevelDef, cities: CityPoints): LevelDef {
  const active = levelSeats(level).filter((seat) => !level.seats?.cityless?.includes(seat));
  const { A = [], B = [], ...extra } = cloneCities(cities, active);
  const next: LevelDef = { ...level, map: { ...level.map, citiesA: A, citiesB: B } };
  if (level.seats) {
    next.seats = { ...level.seats };
    if (Object.keys(extra).length) next.seats.cities = extra;
    else delete next.seats.cities;
  }
  return next;
}

/** 造一张 w×h 的字符网格，越界/缺字符一律当平原 */
export function gridFromRows(rows: string[], w: number, h: number): string[][] {
  return Array.from({ length: h }, (_, y) => Array.from({ length: w }, (_, x) => rows[y]?.[x] ?? '.'));
}

/** 摆兵、事件、胜负共用只读底图。画布编辑城位后需要自己重建占格索引。 */
export function levelGrid(level: LevelDef) {
  const { w, h, rows } = level.map;
  return { w, h, grid: gridFromRows(rows, w, h), cityAt: cityLookup(levelCityPoints(level)) };
}

export function terrainAt(grid: string[][], x: number, y: number): Terrain {
  return terrainFromChar(grid[y]?.[x] ?? '.');
}

/** 手工摆城和加席时自动找城位，都要检查整座城的边界、占格和地形。 */
export function cityPlacementIssue(
  grid: string[][],
  cityAt: ReturnType<typeof cityLookup>,
  x: number,
  y: number,
): 'bounds' | CityHit | { terrain: Terrain } | null {
  const size = EDITOR_CITY_SIZE;
  if (x < 0 || y < 0 || x + size > (grid[0]?.length ?? 0) || y + size > grid.length) return 'bounds';
  for (let dy = 0; dy < size; dy += 1) {
    for (let dx = 0; dx < size; dx += 1) {
      const other = cityAt(x + dx, y + dy);
      if (other) return other;
      const terrain = terrainAt(grid, x + dx, y + dy);
      if (!passable(terrain)) return { terrain };
    }
  }
  return null;
}

/** 这一格该用哪套地形样式（城优先于地貌）。单格重绘和整块重绘共用它 */
export function cellTone(grid: string[][], hit: CityHit | null, x: number, y: number): string {
  return hit ? 'city' : terrainAt(grid, x, y);
}

/** 地图坐标从 0 开始，矩形包含两个端点，允许反向拖动。 */
export function zoneBounds(z: LevelZone): LevelZone {
  return {
    x0: Math.min(z.x0, z.x1), y0: Math.min(z.y0, z.y1),
    x1: Math.max(z.x0, z.x1), y1: Math.max(z.y0, z.y1),
  };
}

export function zoneCellCount(z: LevelZone): number {
  return (Math.abs(z.x1 - z.x0) + 1) * (Math.abs(z.y1 - z.y0) + 1);
}

export function zoneText(z: LevelZone): string {
  const { x0, y0, x1, y1 } = zoneBounds(z);
  return `${x0},${y0} → ${x1},${y1}（${zoneCellCount(z)} 格）`;
}

/** 护送默认只选中心一格，事件默认向四周各扩一格。 */
export function centerZone(w: number, h: number, radius = 0): LevelZone {
  const x = Math.floor(w / 2);
  const y = Math.floor(h / 2);
  return { x0: Math.max(0, x - radius), y0: Math.max(0, y - radius), x1: x + radius, y1: y + radius };
}

export interface RenderOptions {
  w: number;
  h: number;
  grid: string[][];
  cityAt?: (x: number, y: number) => CityHit | null;
  /** 只在城市左上角显示一次，省略时显示席位字母。 */
  cityLabel?: (hit: CityHit) => string;
  /** 拖动中的预览或当前编辑的选区 */
  selectedZone?: LevelZone | null;
  /** 每格的额外 HTML（兵棋、落点标记……）。返回空串就是不加 */
  overlay?: (x: number, y: number) => string;
  /** 每格额外的 class（阵营色之类） */
  extraClass?: (x: number, y: number, city: CityHit | null) => string;
}

/**
 * 把网格画进一个元素。
 *
 * 正方形的保证只有一条：容器宽高比 = w/h，格子按 1fr 均分。
 * 和对局棋盘（`fitBoardBox`）同源——那边踩过的"格子变长方形"这里不能再踩一次。
 */
export function renderLevelGrid(el: HTMLElement, o: RenderOptions): void {
  const { w, h } = o;
  const zone = o.selectedZone && zoneBounds(o.selectedZone);
  const inZone = (x: number, y: number): boolean =>
    !!zone && x >= zone.x0 && x <= zone.x1 && y >= zone.y0 && y <= zone.y1;
  el.style.aspectRatio = `${w} / ${h}`;
  el.style.gridTemplateColumns = `repeat(${w}, 1fr)`;
  el.style.gridTemplateRows = `repeat(${h}, 1fr)`;
  el.style.setProperty('font-size', `${Math.max(9, Math.min(16, Math.round(360 / Math.max(w, h))))}px`);

  const parts: string[] = [];
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const hit = o.cityAt?.(x, y) ?? null;
      const terrain = cellTone(o.grid, hit, x, y);
      const label = hit && hit.origin.x === x && hit.origin.y === y ? (o.cityLabel?.(hit) ?? hit.seat) : '';
      const owner = hit ? ` own-${hit.seat}` : '';
      const extra = o.extraClass?.(x, y, hit);
      const selected = inZone(x, y) ? ' is-selected' : '';
      const over = o.overlay?.(x, y) ?? '';
      parts.push(
        `<div class="tile t-${terrain}${owner}${extra ? ' ' + extra : ''}${selected}" data-x="${x}" data-y="${y}" title="${x}, ${y}">${label}${over}</div>`,
      );
    }
  }
  el.innerHTML = parts.join('');
}

type GridCell = { x: number; y: number };

interface GridStrokeOptions {
  enabled?: () => boolean;
  onStart: (cell: GridCell) => void;
  onMove: (cell: GridCell) => void;
  onEnd?: (cell: GridCell | null) => void;
}

/** 一次按下只跟踪同一个指针。让不会被重绘替换的容器接收松手，移出地图后也能结束这一笔。 */
export function bindGridStroke(el: HTMLElement, o: GridStrokeOptions): void {
  let pointer: number | null = null;
  let last: GridCell | null = null;
  el.addEventListener('pointerdown', (ev) => {
    if (pointer !== null || ev.button > 0 || (o.enabled && !o.enabled())) return;
    const cell = cellFromEvent(ev, el);
    if (!cell) return;
    ev.preventDefault();
    pointer = ev.pointerId ?? 0;
    if (ev.isTrusted) el.setPointerCapture?.(pointer);
    last = cell;
    o.onStart(cell);
  });
  el.addEventListener('pointermove', (ev) => {
    if (pointer !== (ev.pointerId ?? 0)) return;
    const cell = cellFromEvent(ev, el);
    if (!cell || (cell.x === last?.x && cell.y === last.y)) return;
    last = cell;
    o.onMove(cell);
  });
  const finish = (ev: PointerEvent): void => {
    if (pointer !== (ev.pointerId ?? 0)) return;
    const end = ev.type === 'pointerup' ? cellFromEvent(ev, el) ?? last : null;
    pointer = null;
    last = null;
    o.onEnd?.(end);
  };
  el.addEventListener('pointerup', finish);
  el.addEventListener('pointercancel', finish);
  el.addEventListener('lostpointercapture', finish);
}

/** 画地形、事件选区和护送目标共用矩形手势。 */
export interface ZoneDragOptions {
  enabled?: () => boolean;
  onUpdate?: (zone: LevelZone | null) => void;
  onCommit: (zone: LevelZone) => void;
}

export function bindZoneDrag(el: HTMLElement, o: ZoneDragOptions): void {
  let anchor: GridCell;
  const zoneOf = (cell: GridCell): LevelZone =>
    zoneBounds({ x0: anchor.x, y0: anchor.y, x1: cell.x, y1: cell.y });

  bindGridStroke(el, {
    enabled: o.enabled,
    onStart: (cell) => {
      anchor = cell;
      o.onUpdate?.(zoneOf(cell));
    },
    onMove: (cell) => o.onUpdate?.(zoneOf(cell)),
    onEnd: (cell) => {
      if (cell) o.onCommit(zoneOf(cell));
      else o.onUpdate?.(null);
    },
  });
}

/** 从鼠标/指针事件里取出格子坐标（点在格子外面返回 null） */
export function cellFromEvent(ev: MouseEvent, root: HTMLElement): GridCell | null {
  // 捕获指针后 target 是容器，仍须按真实坐标找到鼠标下方的格子。
  const target = ev.target === root && ev.isTrusted
    ? root.ownerDocument.elementFromPoint(ev.clientX, ev.clientY)
    : ev.target as Element | null;
  const cell = target?.closest<HTMLElement>('[data-x]');
  if (!cell || !root.contains(cell)) return null;
  const x = Number(cell.dataset.x);
  const y = Number(cell.dataset.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x, y };
}

/** 四块编辑器地图共用同一套格子坐标。 */
export function bindGridCoords(el: HTMLElement, label: HTMLElement): void {
  el.addEventListener('pointermove', (ev) => {
    const cell = cellFromEvent(ev, el);
    if (cell) label.textContent = `第 ${cell.x}, ${cell.y} 格`;
  });
}
