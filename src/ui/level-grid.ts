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
import { levelCityPoints } from '../core/level-deployment.ts';
import type { LevelDef, LevelZone } from '../core/level.ts';
import { terrainFromChar } from '../core/mapgen.ts';
import type { Terrain } from '../core/types.ts';

export { cityLookup, EDITOR_CITY_SIZE, type CityHit };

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
      const extra = o.extraClass?.(x, y, hit) ?? '';
      const selected = inZone(x, y) ? (extra ? ' is-selected' : 'is-selected') : '';
      const over = o.overlay?.(x, y) ?? '';
      parts.push(
        `<div class="tile t-${terrain} ${extra}${selected}" data-x="${x}" data-y="${y}" title="${x}, ${y}">${label}${over}</div>`,
      );
    }
  }
  el.innerHTML = parts.join('');
}

/** 拖拽框选一块矩形区域。事件选区和胜负条件（护送点）都要用它 */
export interface ZoneDragOptions {
  /** 什么时候允许拖（比如"只有点了选区域之后"）。省略 = 一直允许 */
  enabled?: () => boolean;
  /** 拖拽过程中的预览，松手前会一直回调 */
  onUpdate?: (zone: LevelZone | null) => void;
  onCommit: (zone: LevelZone) => void;
}

/**
 * 给一块网格绑上"拖一个矩形"的手势。
 *
 * 抽出来的原因：事件表单的选区和胜负条件的护送区是同一件事。
 * 各写一份的话，早晚出现"事件里拖出来是 3×2，胜负里拖出来是 2×3"这种鬼问题。
 */
export function bindZoneDrag(el: HTMLElement, o: ZoneDragOptions): void {
  let anchor: { x: number; y: number } | null = null;
  let now: { x: number; y: number } | null = null;

  const zoneOf = (): LevelZone | null => {
    if (!anchor || !now) return null;
    return zoneBounds({ x0: anchor.x, y0: anchor.y, x1: now.x, y1: now.y });
  };

  el.addEventListener('pointerdown', (ev) => {
    if (o.enabled && !o.enabled()) return;
    const cell = cellFromEvent(ev, el);
    if (!cell) return;
    ev.preventDefault();
    anchor = cell;
    now = cell;
    o.onUpdate?.(zoneOf());
  });

  el.addEventListener('pointermove', (ev) => {
    if (!anchor) return;
    const cell = cellFromEvent(ev, el);
    if (!cell) return;
    now = cell;
    o.onUpdate?.(zoneOf());
  });

  const finish = (): void => {
    if (!anchor) return;
    const zone = zoneOf() ?? { x0: anchor.x, y0: anchor.y, x1: anchor.x, y1: anchor.y };
    anchor = null;
    now = null;
    o.onCommit(zone);
  };
  el.addEventListener('pointerup', finish);
  el.addEventListener('pointercancel', finish);
}

/** 从鼠标/指针事件里取出格子坐标（点在格子外面返回 null） */
export function cellFromEvent(ev: Event, root: HTMLElement): { x: number; y: number } | null {
  const target = ev.target as HTMLElement | null;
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
