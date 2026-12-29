/**
 * 视线遮挡：纯几何（2026-12-16，「核心视野更新」第 1 步）。
 *
 * ── 这个文件是干什么的 ─────────────────────────────────────────────
 *
 * 以前的视野是**纯圆**：`query.ts` 的 `inVisionRange` 一算，圆里全亮。
 * 这一版开始要「被挡住就看不见」：从观察者拉一条线到目标格，线上的格子
 * 按高度挡住视线。这个文件只放**格子直线怎么画**（超覆盖），
 * 不碰规则、不碰局面，谁都能 import。
 *
 * ── 超覆盖（supercover）是什么 ──────────────────────────────────────
 *
 * 格子直线只保证"线经过的格子"是连着的；**超覆盖**再多保证一件事：
 * 线从哪两格的夹角穿过去，那两格**都算经过**。
 *
 * 不超覆盖的写法（普通 Bresenham）在两格夹角处只挑其中一格，于是
 * "对角线上的墙"会漏挡——线从两堵墙的夹缝里穿过去了。超覆盖把夹角
 * 两侧的格子都算进来，就不会漏。
 *
 * 做法是沿线上参数 t 逐格前进（Amanatides–Woo 的格子遍历）：
 *   · 每走一步只跨过一条格边（横边或竖边）；
 *   · 横竖两条边在同一刻跨过（正好穿过格角）→ 这一次把**对角线那一格**
 *     也加进来，这就是超覆盖多出来的那一格。
 *
 * 比较"先跨哪条边"全用整数交叉相乘，**不用浮点**——否则正好穿格角的那种
 * 情况会被舍入误差判成不相等（超覆盖就丢了）。
 *
 * 返回的格子**按从起点到终点的顺序**，首尾都包含。
 */

import { boardIdOf, boardOf } from './board.ts';
import { coversTile } from './query.ts';
import { surfaceTerrain } from './bridges.ts';
import { terrainHeightOf } from './terrain-defs.ts';
import { blocksVisionOf } from './block-vision-hook.ts';
import type { BoardId, GameState, Unit } from './types.ts';

/** 一格坐标 */
export interface SightCell {
  x: number;
  y: number;
}

/**
 * 从 (x0, y0) 到 (x1, y1) 的**超覆盖**格子直线（首尾都包含、按顺序）。
 *
 * 纯函数，不读局面。起点＝终点返回只剩这一格。
 * 允许负坐标 / 任意方向（调用方自己保证在图内）。
 */
export function visionLineCells(x0: number, y0: number, x1: number, y1: number): SightCell[] {
  const out: SightCell[] = [{ x: x0, y: y0 }];
  if (x0 === x1 && y0 === y1) return out;

  const dx = x1 - x0;
  const dy = y1 - y0;
  const adx = Math.abs(dx);
  const ady = Math.abs(dy);
  const sx = dx > 0 ? 1 : dx < 0 ? -1 : 0;
  const sy = dy > 0 ? 1 : dy < 0 ? -1 : 0;

  // 纯横 / 纯竖：直线就是两步之内各自走一格
  if (ady === 0) {
    for (let x = x0 + sx; x !== x1 + sx; x += sx) out.push({ x, y: y0 });
    return out;
  }
  if (adx === 0) {
    for (let y = y0 + sy; y !== y1 + sy; y += sy) out.push({ x: x0, y });
    return out;
  }

  /*
   * 一般情形：从格子中心 (x0+0.5, y0+0.5) 走到 (x1+0.5, y1+0.5)。
   *
   * 跨竖边的参数：tx = (2*xStep + 1) / (2*adx)   （xStep 从 1 起）
   * 跨横边的参数：ty = (2*yStep + 1) / (2*ady)
   * 比较 tx 与 ty ⇔ 比较 (2*xStep+1)*ady 与 (2*yStep+1)*adx —— 全是整数。
   */
  let x = x0;
  let y = y0;
  let xStep = 0;
  let yStep = 0;

  while (x !== x1 || y !== y1) {
    const tx = (2 * xStep + 1) * ady;
    const ty = (2 * yStep + 1) * adx;
    const canX = x !== x1;
    const canY = y !== y1;

    let doX: boolean;
    let doY: boolean;
    if (!canY) {
      doX = true;
      doY = false;
    } else if (!canX) {
      doX = false;
      doY = true;
    } else if (tx < ty) {
      doX = true;
      doY = false;
    } else if (tx > ty) {
      doX = false;
      doY = true;
    } else {
      // 正好穿过格角：横竖两条边一起跨，对角那一格自然落在中间
      doX = true;
      doY = true;
    }

    if (doX) {
      x += sx;
      xStep += 1;
    }
    if (doY) {
      y += sy;
      yStep += 1;
    }
    out.push({ x, y });
  }
  return out;
}

/* ══════════════════════════════════════════════════════════════════
 * 视线遮挡判定（2026-12-16，第 2~3 步）
 *
 * ── 规则（用户 2026-12-16 定）───────────────────────────────────────
 *
 *   · 地形按**高度**挡：`terrainHeightOf(tile.terrain)`；
 *   · 单位看它有没有能力「挡视野」（`blocks-vision` 的 `hooks.blocksVision`）：
 *     有就挡（挡一切的高度，地面/空中都算），
 *     但**从高处看低处、空中看永远不被遮挡**——所以按"脚下高度 + 1"来比（比
 *     观察者高就挡、不高于观察者不挡）；看它本身不受影响，挡的是它**后面**的格子；
 *   · 观察者是**空中单位** → 不被遮挡（直接看得见）；
 *   · 观察者**所在格高度** ≥ 线上每一格的高度 → 不被遮挡（"从高处看低处"）；
 *   · 线上的格子里只要有一格**比观察者所在格高**（或被单位挡），视线就被挡住；
 *   · 城格不参与（永远可见，也不挡）；
 *   · 观察者自己和目标格本身不算挡路的格子（它们**本身**都看得见）；
 *   · 挡路的那一格本身看得见（它 ≤ 阈值）——它**后面**的才看不见。
 *
 * ── 为什么本文件不判断"是不是空中单位"────────────────────────────
 *
 * 判断空中的函数在 `height-terrain.ts`，而那个文件会把 `height-mapgen`
 * 拖进来；本文件被 `query.ts`（很底层）引用，一 import 就会绕出模块循环
 * （2026-12-16 踩过：`DIRS` 未初始化）。所以"是否空中"由调用方算好当参数传。
 * ======================================================================== */

/** 一个视野来源：哪张图、哪一格、半径、站着的是谁（`unit` 只有单位来源才有） */
export interface VisionSourceInfo {
  board: BoardId;
  x: number;
  y: number;
  r: number;
  unit?: Unit;
}

/**
 * 这一格上有没有"挡视线"的单位（挂「挡视野」能力，见 `blocks-vision`）。按图找，只看活着的。
 * 城格不参与（`cityId` 非空直接跳过——城永远可见、不挡）。
 */
function unitBlocksAt(s: GameState, board: BoardId, x: number, y: number, blockers: readonly Unit[]): boolean {
  const g = boardOf(s, board);
  const tile = g.tiles[y * g.w + x];
  if (tile?.cityId) return false;
  for (const u of blockers) {
    // 2026-12-29 能力化：挡视野从兵种表的 `blocksVision` 字段搬到了能力
    // `blocks-vision` 的 hooks.blocksVision（走注入口，sight 不能引 ability-registry）。
    if (u.hp <= 0 || !blocksVisionOf(s.unitTypes[u.type])) continue;
    if (boardIdOf(u) !== board) continue;
    if (coversTile(s, u, x, y)) return true;
  }
  return false;
}

/**
 * 同一张图上，观察者 (ox, oy) 到目标 (tx, ty) 的视线有没有被挡住。
 *
 * 两个来源：
 *   · **地形**按高度挡：这一格比观察者所在格**高**就挡（`h > oh`）；
 *   · **带「挡视野」能力的单位**：从它到它身后的格子都挡。但"高处看低处、
 *     空中看"永远不被遮挡（用户 2026-12-16 补的口径）——所以它在**高度**上
 *     按"脚下那格 + 1"算：比观察者高就挡（平地挡平地、挡低处），观察者站得
 *     比它高（或空中，由调用方判）就不挡。
 *
 * 观察者脚下那一格和目标格本身不算挡路。城格跳过（永远可见，不参与遮挡）。
 * 挡路的单位自己那格还是要能看得见——循环只走 `1 .. line.length-2`。
 */
export function terrainBlocksSight(
  s: GameState,
  board: BoardId,
  ox: number,
  oy: number,
  tx: number,
  ty: number,
  /**
   * 观察者单位的高度修正：
   * 观察者真实高度 = 地形高度(脚下) + 这个数（`unitHeightOf − 地形高度` 的口径）。
   * 缺省 0 = 与今天一致（纯地形高度）。
   */
  observerHeightDelta = 0,
  /** 只在这批单位里找挡视线的单位（寻路/视野求并集时预筛好的列表）；缺省 = 全图单位 */
  blockers: readonly Unit[] = s.units,
): boolean {
  const g = boardOf(s, board);
  const oTile = g.tiles[oy * g.w + ox] ?? null;
  const oh = (oTile ? terrainHeightOf(surfaceTerrain(oTile) ?? 'plain') : 0) + observerHeightDelta;
  /* 周期边界（无限空间）：视线按「从对面绕过来」的短向量算（tx-ox 绕一圈）。 */
  if ((g as { wrap?: boolean }).wrap === true) {
    const wdx = wrapDelta(tx - ox, g.w);
    const wdy = wrapDelta(ty - oy, g.h);
    if (wdx === 0 && wdy === 0) return false;
    /* 视线沿「最短绕圈路径」走：用 non-wrap 的 visionLineCells 走负坐标（它本来只
     * 用相对差，不做边界检查），再按 mod 折回图内。这样在算遮挡时，别处那一层
     * 平地的地形高度若大于观察者高度，照样会挡住（和普通图的规则一致）。 */
    const line = visionLineCells(0, 0, wdx, wdy);
    for (let i = 1; i < line.length - 1; i++) {
      const { x: lx, y: ly } = line[i]!;
      const x = mod(ox + lx, g.w);
      const y = mod(oy + ly, g.h);
      const tile = g.tiles[y * g.w + x];
      if (!tile) continue;
      if (tile.cityId) continue;
      const terrainH = terrainHeightOf(surfaceTerrain(tile) ?? 'plain');
      if (terrainH > oh) return true;
      if (terrainH + 1 > oh && blockers.length && unitBlocksAt(s, board, x, y, blockers)) return true;
    }
    return false;
  }
  const line = visionLineCells(ox, oy, tx, ty);
  for (let i = 1; i < line.length - 1; i++) {
    const { x, y } = line[i]!;
    const tile = g.tiles[y * g.w + x];
    if (!tile) continue;
    if (tile.cityId) continue;
    const terrainH = terrainHeightOf(surfaceTerrain(tile) ?? 'plain');
    if (terrainH > oh) return true;
    if (terrainH + 1 > oh && blockers.length && unitBlocksAt(s, board, x, y, blockers)) return true;
  }
  return false;
}

/** 周期边界用：把坐标差折回 [-size/2, size/2]（走哪边近就哪边） */
function wrapDelta(d: number, size: number): number {
  if (size <= 0) return d;
  const m = ((d % size) + size) % size;
  return m > size / 2 ? size - m : m;
}

/** 周期边界用：取模（任意整数 → [0, size)） */
function mod(v: number, size: number): number {
  if (size <= 0) return v;
  return ((v % size) + size) % size;
}

/** 曼哈顿圆（和 `query.ts` 的 `inVisionRange` 是同一个判据） */
export function inSightCircle(dx: number, dy: number, r: number): boolean {
  return Math.abs(dx) + Math.abs(dy) <= r;
}

/**
 * 这个视野来源看不看得见 (x, y)：**在半径内 + 视线没被地形挡住**。
 *
 * 圆用 `inSightCircle`（和 `inVisionRange` 同一判据，调用方也在用 query 那一个）。
 * 空中观察者：直接不遮挡。
 */
export function visionSourceSees(
  s: GameState,
  source: VisionSourceInfo,
  x: number,
  y: number,
  airborne = false,
  unblocked = false,
  /** 观察者单位的高度修正（收容 R1：高处看得更远/低处被地形挡） */
  observerHeightDelta = 0,
  /** 只在这批单位里找挡视线的单位（寻路/视野求并集时预筛好的列表）；缺省 = 全图单位（main 侧加的） */
  blockers: readonly Unit[] = s.units,
): boolean {
  if (airborne || unblocked) return true;
  return !terrainBlocksSight(s, source.board, source.x, source.y, x, y, observerHeightDelta, blockers);
}

/** 这一格（`cx,cy` 半径 `r` 的曼哈顿圆里、图内）看得见的格子（已扣除遮挡） */
export function visionCircleCells(
  s: GameState,
  source: VisionSourceInfo,
  airborne = false,
  unblocked = false,
  // 多个落点比较新增视野时，跳过本图已见格，并复用同一份可见遮挡物。
  scan?: { seen: ReadonlySet<number>; blockers: readonly Unit[] },
): SightCell[] {
  const g = boardOf(s, source.board);
  const out: SightCell[] = [];
  const wrap = (g as { wrap?: boolean }).wrap === true;
  const seen = new Set<number>();
  for (let dy = -source.r; dy <= source.r; dy++) {
    for (let dx = -source.r; dx <= source.r; dx++) {
      if (!inSightCircle(dx, dy, source.r)) continue;
      const x = wrap ? ((source.x + dx) % g.w + g.w) % g.w : source.x + dx;
      const y = wrap ? ((source.y + dy) % g.h + g.h) % g.h : source.y + dy;
      if (x < 0 || y < 0 || x >= g.w || y >= g.h) continue;
      /* 绕圈的圆会在另一侧重合（视野比半张图还大时）：同一格只出一份；
       * main 侧多处比较视野时传了 scan.seen（本图已见格）先跳过，这里两套都认 */
      if (scan?.seen.has(y * g.w + x)) continue;
      if (wrap) {
        const k = y * g.w + x;
        if (seen.has(k)) continue;
        seen.add(k);
      }
      if (!visionSourceSees(s, source, x, y, airborne, unblocked, 0, scan?.blockers)) continue;
      out.push({ x, y });
    }
  }
  return out;
}
