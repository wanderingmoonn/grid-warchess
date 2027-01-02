import { createIdleBudget, idleCycle, idlePainter, stampPadding, touchesViewport, unitStamp, type IdleFrames, type IdlePose, type IdleReuse, type UnitStamp } from './idle.ts';
import { reactionAt, type Reaction } from './combat-reaction.ts';
import { paintActivity, unitActivity, type UnitActivity } from './tactical-marks.ts';
import { boardIdOf, boardOf } from '../core/board.ts';
import { ASCENDED } from '../core/gods/data.ts';
import { terrainRecordOf } from '../core/terrain-defs.ts';
import type { BoardGrid } from '../core/board.ts';
import { mountainCrests, type MountainCrest, type MountainVertex as CrestVertex } from './mountain-crest.ts';
import { bridgeAt } from '../core/bridges.ts';
import { paintFloorDrops } from './floor-drop-art.ts';
import { objectiveEdges } from './level-zones.ts';
import { paintObjectiveEdge } from './zone-paint.ts';
import { bridgeDamageRatio, bridgeVisualKind, type BridgeVisualKind } from './bridge-style.ts';
import { stackRank } from './unit-stack.ts';
import { cityTiles, maxHpOf, unitLayer, unitInLayerOn } from '../core/rules.ts';
import { extraHpOf, modulesOf, offlineModules } from '../core/armor.ts';
import type { PlayerView } from '../core/fog.ts';
import type { City, GameState, Terrain, Unit } from '../core/types.ts';
import type { BoardHit as Cell, BoardUi } from './board.ts';
import { createBoardFaceIndex, type FaceBounds } from './board-face-index.ts';
import { cityDamageStage, createCityArtwork, type CityPt } from './board-city-art.ts';
import {
  unitArtIdOf,
  hasAngledUnitArt,
  isUnitAnimating,
  unitArtRevision,
  unitArtUsesInstance,
  paintAngledUnit,
  angledUnitHitQuad,
  type AngledUnitPaintOpts,
} from './angled-units.ts';
import { createAngledUnitOutlines, type AngledUnitOutline } from './angled-unit-outline.ts';
import { paintTrail, marchFrame, planMarch, type March, type MarchFrame } from './march.ts';
import { createHeroFxController, type TileProjector } from './hero-fx.ts';
import { uiMotionAllowed } from './theme.ts';
import { ELEVATION_EDGES, ELEVATION_RIM, sampleTerrainElevation, terrainElevation, type TerrainExposure } from './terrain-elevation.ts';
import type { TerrainRelief } from './terrain-relief.ts';
import { edgePoint, HILL_SLOPE_INSET, terrainSeams, type EdgeSide, type GroundSeam, type HillSlope, type TerrainSeams } from './terrain-transitions.ts';

import {
  DEFAULT_ANGLED_CAMERA, BASE_SCALE, clampAngledCamera, projectRaw, computePerspectiveMetrics,
  halfWidth, yawDiff,
} from './angled-camera.ts';
import type { AngledCamera, PerspectiveMetrics } from './angled-camera.ts';
export { DEFAULT_ANGLED_CAMERA, ANGLED_TILT_MIN, ANGLED_TILT_MAX, ANGLED_YAW_MIN, ANGLED_YAW_MAX, clampAngledCamera, angledBoardSize } from './angled-camera.ts';
export type { AngledCamera } from './angled-camera.ts';

type Point = readonly [number, number];
interface Face {
  cell: Cell;
  points: readonly Point[];
  unitId?: string;
  cityBadge?: boolean;
  sprite?: { outline: AngledUnitOutline; x: number; y: number; scale: number };
}
const UNIT_CARD = { left: -13, top: -28, width: 26, height: 25, radius: 4, stroke: 2.1 };

// Sandstone under a north-west light, with a brighter plateau above the slope.
const HILL_RAMP_TONES = ['#bda576', '#c2aa7a', '#c7af7f', '#ccb584', '#d1ba89', '#d5be8c', '#d8c291'] as const;
const HILL_FLAT_TONE = '#ddc89a';
const LIFT_PER_TILE = BASE_SCALE * Math.sqrt(1 - DEFAULT_ANGLED_CAMERA.tilt ** 2);

/** 2D 凸包（Monotone Chain）：用于任意 360° 旋转下生成 3D 城体迷雾轮廓与命中热区 */
function convexHull(pts: readonly Point[]): Point[] {
  if (pts.length <= 3) return [...pts];
  const sorted = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o: Point, a: Point, b: Point): number =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Point[] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: Point[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i]!;
    while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  return lower.concat(upper);
}

function contains(face: Face, box: FaceBounds, x: number, y: number): boolean {
  // 保留多边形边线的浮点容差，避免边缘点被包围盒提前排除。
  const margin = 0.001;
  if (x < box.l - margin || x > box.r + margin || y < box.t - margin || y > box.b + margin) return false;
  const { points } = face;
  let above = false;
  let below = false;
  for (let i = 0; i < points.length; i++) {
    const [ax, ay] = points[i]!;
    const [bx, by] = points[(i + 1) % points.length]!;
    const cross = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    above ||= cross > 0.001;
    below ||= cross < -0.001;
    if (above && below) return false;
  }
  return true;
}

/**
 * 迷雾下"会被画出来"的城市格（2026-12-08）。
 *
 * 用途只有一个：这些格子**不立暗幕**。否则敌方城市靠镜头那一角（右下）
 * 没被看见时，城体照样整块画出来，却被一块 40+ 高的幕压住——
 * 观感是"城市缺了一角，纯空白"，玩家会当成渲染坏了。
 *
 * 判据是**整座城**露不露面：任一格可见、或有记忆，就认为城体会被画出来
 * （城市是按锚点整块绘制的，不会只画可见的那几格）。完全没露面的城不算，
 * 否则等于用这条把视野外的信息漏出去。
 */
/**
 * 城市锚点：这座城**最后**被画到的那一格。
 *
 * 城体只画一次（整块 2×2），画在锚点那一格轮到的时候。所以锚点必须是四个格子里
 * 绘制顺序最靠后的——否则城体先画，后面几格的地形（和迷雾罩）会盖上去，
 * 表现就是"城只有一格看得见，其余三格是空地/暗块"。
 *
 * ── 为什么原来会错（2026-12-08 用户报：他们的大本营，正俯视）──────────
 * 原来选的是"离相机最近"，而正俯视把相机钉在棋盘中心 (8,8)。那一关的城就在
 * (7,7)，四个城格到相机的距离**完全相等**（都是 0.500）。格子按距离降序排
 * （远的先画），`Array.sort` 又是稳定排序，平局时保持行优先顺序——于是"最近"
 * 落到 (7,7)，它是四格里**最先**画的那一个。城体画在它上面，剩下三格随后各刷
 * 一遍地形，城就被切得只剩一格。
 *
 * 修法：距离打平时取行优先顺序里最靠后的那一格（y 大优先、再比 x），
 * 正好就是"最后画"的那一格。距离不同时行为完全不变。
 */
export function pickCityAnchor(
  tiles: ReadonlyArray<{ x: number; y: number }>,
  distSq: (x: number, y: number) => number,
): { x: number; y: number } {
  const EPS = 1e-9;
  let anchor = tiles[0] ?? { x: 0, y: 0 };
  let best = distSq(anchor.x + 0.5, anchor.y + 0.5);
  for (const t of tiles) {
    const d = distSq(t.x + 0.5, t.y + 0.5);
    const closer = d < best - EPS;
    const tiedLater = Math.abs(d - best) <= EPS
      && (t.y > anchor.y || (t.y === anchor.y && t.x > anchor.x));
    if (closer || tiedLater) {
      best = Math.min(best, d);
      anchor = t;
    }
  }
  return anchor;
}

export function cityCellsDrawnInFog(
  cities: readonly City[],
  rememberedCities: ReadonlyMap<string, unknown>,
  visible: ReadonlySet<number>,
  boardW: number,
  terrainHidden: boolean,
): Set<number> {
  const cells = new Set<number>();
  for (const city of cities) {
    const seen = !terrainHidden || rememberedCities.has(city.id)
      || cityTiles(city).some(({ x, y }) => visible.has(y * boardW + x));
    if (!seen) continue;
    for (const t of cityTiles(city)) cells.add(t.y * boardW + t.x);
  }
  return cells;
}

/**
 * 城格上的地面物品（2026-12-30 用户：「城市美术永远在地形美术之上的最底层」）。
 *
 * 斜俯视棋盘里的先后是：地形/格子（含地面物品）→ 城体 → 城内驻军 → 城外单位 → 前景。
 * 所以物品掉进城里会被城体压住看不见；用户在城里连点同一格要能翻到「地形」看到它，
 * 眼睛也得看得到。这里挑出**城格上有落在地上的物品**的格子，渲染时在城市层之后再画一遍
 * （放在城体与驻军之上、城外单位之下）。
 */
export function cityDropCells(
  state: GameState,
  cities: Iterable<City>,
  board: string,
): Map<number, { x: number; y: number; here: Array<{ fromType: string; left?: number }>; hasKey: boolean }> {
  const out = new Map<number, { x: number; y: number; here: Array<{ fromType: string; left?: number }>; hasKey: boolean }>();
  if (!state.drops || state.drops.length === 0) return out;
  /* 按传入的棋盘取宽（不能读 `state.w`——那是默认地球的口径，多图会静默错）。 */
  const w = boardOf(state, board).w;
  const lootOn = state.lootOwner !== undefined;
  for (const city of cities) {
    for (const t of cityTiles(city)) {
      const onTile = state.drops.filter((d) => d.x === t.x && d.y === t.y && (d.board ?? 'earth') === board);
      const here = onTile.filter((d) => d.fromType.startsWith('item:') || (lootOn && d.fromType !== 'key'));
      const hasKey = lootOn && onTile.some((d) => d.fromType === 'key');
      if (here.length > 0 || hasKey) out.set(t.y * w + t.x, { x: t.x, y: t.y, here, hasKey });
    }
  }
  return out;
}

export function createAngledBoard(canvas: HTMLCanvasElement, { cacheGround = true, progressive = false } = {}) {
  const win = canvas.ownerDocument.defaultView;
  if (typeof win?.CanvasRenderingContext2D !== 'function' || typeof win.Path2D !== 'function') return null;
  const Path2D = win.Path2D;
  const context = canvas.getContext('2d');
  if (!context) return null;
  const ctx = context;
  const unitOutlines = createAngledUnitOutlines(canvas.ownerDocument);
  const { left, top, width, height, radius, stroke } = UNIT_CARD;
  const edge = stroke / 2;
  const cardBounds = { l: left - edge, r: left + width + edge, t: top - edge, b: top + height + edge };
  const cardOutline = new Path2D();
  // 字牌的圆角和常态描边边缘。脚下淡投影不属于字牌轮廓。
  cardOutline.roundRect(cardBounds.l, cardBounds.t, width + stroke, height + stroke, radius + edge);
  const cardShape = { path: cardOutline, inkPath: cardOutline, solidPath: cardOutline, bounds: cardBounds };
  let cam: AngledCamera = { ...DEFAULT_ANGLED_CAMERA };
  let metrics: PerspectiveMetrics = computePerspectiveMetrics(1, 1, cam);
  let scene = { w: metrics.w, h: metrics.h };
  /**
   * **这一帧画的是哪张图**（2026-12-02 加）。
   *
   * 从前这里写死 `earthW(state)` / `earthH(state)` / `earthTiles(state)`——
   * 2.0 在界面层漏掉的最后一处"默认地球"。多图化之后 `view.state` 的
   * `w` / `h` / `tiles` **已经换成当前那张图**了，但用 `earthXxx()` 读回来的是地球的：
   * 切到月球时宽高错、格子表错、坐标全错位。
   *
   * 改成在 `draw()` 开头按 `view.board` 取一次，下面所有读取都走 `grid`。
   */
  let grid: BoardGrid = { w: 0, h: 0, tiles: [] };
  let paintedState: GameState | null = null;
  /**
   * 当前帧的动画时钟（秒）。**静态层不用**，只有会动的单位读它。
   *
   * 为什么用模块级变量而不是一路传参：`paintUnit` 的调用链有五六层
   * （draw → paintScene → drawUnit → paintUnit），中间好几处是本来就有的
   * 签名，为了一个只有 8 级修士用得到的时间戳去改一整条链不值得。
   *
   * 谁写它：`composeCanvasFrame(timeSec)`——那是水面动画已经在用的时钟。
   * 谁读它：`paintUnit` 里透传给 `paintAngledUnit({ time })`。
   */
  let frameTimeSec = 0;
  let latest: { view: PlayerView; ui?: BoardUi } | undefined;
  let paused = false;
  let terrainRelief: TerrainRelief | null = null;
  let pendingDraw: { view: PlayerView; ui?: BoardUi; camera?: AngledCamera; relief: TerrainRelief | null } | undefined;
  let hoverCell: Cell | null = null;
  let faces: Face[] = [];
  let blackoutHeights = new Map<number, number>();

  function syncCameraVectors(cols: number, rows: number): void {
    metrics = computePerspectiveMetrics(cols, rows, cam);
    scene = { w: metrics.w, h: metrics.h };
  }

  const project = (x: number, y: number, lift = 0): Point => {
    const [rx, ry] = projectRaw(
      x,
      y,
      lift,
      metrics.cx,
      metrics.cy,
      metrics.cosY,
      metrics.sinY,
      metrics.sinP,
      metrics.cosP,
      metrics.focal,
    );
    return [metrics.originX + rx, metrics.originY + ry];
  };

  const perspAt = (x: number, y: number, lift = 0): number =>
    projectRaw(
      x,
      y,
      lift,
      metrics.cx,
      metrics.cy,
      metrics.cosY,
      metrics.sinY,
      metrics.sinP,
      metrics.cosP,
      metrics.focal,
    )[2];

  const camDistSq = (x: number, y: number): number => {
    const dx = x - metrics.camWorldX;
    const dy = y - metrics.camWorldY;
    return dx * dx + dy * dy;
  };

  const camForward = (x: number, y: number): number =>
    (x - metrics.cx) * metrics.sinY + (y - metrics.cy) * metrics.cosY;

  /** 真 3D 透视下按地块/建筑相对真实相机位置判定 4 个侧面朝向 */
  const sidesAt = (x: number, y: number, span = 1) => ({
    east: !cam.topDown && metrics.camWorldX > x + span,
    west: !cam.topDown && metrics.camWorldX < x,
    south: !cam.topDown && metrics.camWorldY > y + span,
    north: !cam.topDown && metrics.camWorldY < y,
  });

  const boardFloor = -13;
  /*
   * 水面是**一个高度**（2026-11-23 用户指出）。
   *
   * 之前浅流 -4 / 水域 -9 / 深水 -10 —— 等于让水自己长成了台阶，河里凭空多出
   * 两道堤。真实的水只有一张水面，深浅差在**河床**上。所以：
   *   · 三种水面统一取 `WATER_SURFACE`，谁跟谁都齐平；
   *   · 深浅改由 `bedDepth` 表达——岸边那堵墙往下扎多深、水色多暗。
   * 这样水面上不会再有互相遮掩的立面，读数只看颜色和岸壁厚度。
   */
  /*
   * 2026-11-23 第二次调：水面**抬回来**。
   *
   * 第一次把三种水都压到 -9（原来是浅 -4 / 水 -9 / 深 -10），河是平了，
   * 但水岸对平原的落差从 4 格变成 9 格，看着像一条深沟。取 -3.5——
   * 比原来的浅流略低半格（避免"水比岸高"），和深水之间不再有台阶。
   */
  const WATER_SURFACE = -3.5;
  /** 已探索的格子与当前视野内的格子之间保留明显对比。 */
  const FOG_SHADE = 'rgba(13, 20, 28, 0.54)';
  const FOG_CITY_SHADE = 'rgba(13, 20, 28, 0.50)';
  /** 浓雾蔽野未知区域的「暗幕高墙」高度，前沿紧邻可见格时分级降低 */
  const BLACKOUT_WALL_Z = 46;
  const BLACKOUT_EDGE_Z = 37;
  const BLACKOUT_FRONT2_Z = 27;
  const BLACKOUT_FRONT_Z = 15.5;
  /** 深度分档：决定水体底床可视度、边缘剖面水层厚度与深浅过渡坡 */
  const bedDepth: Partial<Record<Terrain, number>> = { shallow: 1, water: 4, deep: 9, 'sacrifice-pool': 1 };
  const isWaterTerrain = (t: Terrain | undefined): boolean => t === 'water' || t === 'shallow' || t === 'deep' || t === 'sacrifice-pool';
  /**
   * 「浅流家族」：浅流 + 献祭池。
   * 水体绘制里凡是判断 `=== 'shallow'` 的地方改成 `isShallowLike(t)`，再按 `t === 'sacrifice-pool'` 换血红配色。
   */
  const isShallowLike = (t: Terrain | undefined): boolean => t === 'shallow' || t === 'sacrifice-pool';
  const heights: Partial<Record<Terrain, number>> = {
    deep: WATER_SURFACE, water: WATER_SURFACE, shallow: WATER_SURFACE, 'sacrifice-pool': WATER_SURFACE,
    valley: -3, marsh: -2.2, bridge: 2, hill: 8, plateau: 15, mountain: 25,
    /*
     * ── 月球 / 空间站（2026-12-02 加）──────────────────────────────
     *
     * 这几种地形**颜色表里本来就有**，但高度表里没有，于是 `heightAt()`
     * 一律返回 0 —— 和平原一样高。斜俯视看月球就是"一片平的灰白格子"，
     * 没有起伏也没有侧壁。补上这一条，月面和站立刻"站起来"。
     *
     * 数值取法（用户定："环形山模仿丘陵或台地，高一点"）：
     *   · 月壤  0      —— 月球的"平原"，基准面
     *   · 环形山 **11**  —— 比丘陵(8)高一档、比台地(15)低一档；它是**坑缘的坡**，
     *                     地形说明写的就是"挡一点、走得慢"
     *   · 甲板  2      —— 空间站浮在虚空之上，比虚空高一截才有"平台"的感觉
     *   · 虚空  **-13** = `boardFloor`：直接掉到底，站就成了"孤岛"
     *   · 破损  1      —— 比甲板低一点，像被打穿的凹陷
     */
    regolith: 0,
    crater: 6,
    deck: 2,
    void: -4,
    wreck: 0,
  };
  const colors: Partial<Record<Terrain, string>> = {
    plain: '#dce4c7', forest: '#a8bd86', hill: '#d6c08f', mountain: '#8694a3',
    water: '#8cb9d0', shallow: '#abd3c8', deep: '#4f7fa1', bridge: '#ba9a6d', city: '#c5cbb1',
    'sacrifice-pool': '#a83a3d',
    plateau: '#ddd9c4', valley: '#bfcca4', marsh: '#9aa884', dune: '#e8d9a8',
    shadow: '#2b2140',
    void: '#262824', regolith: '#d8d4ca', crater: '#b6b1a7', deck: '#7c8592', wreck: '#4b413a',
  };
  /* 2026-12-20（R1 / D 步）：地形定义上写了 `color` 的，以它为准（扩展新地形想有自己的颜色） */
  const colorOf = (t: Terrain): string => {
    const c = terrainRecordOf(t).color;
    return c ?? colors[t] ?? colors.plain!;
  };

  type WaterBodyKind = 'river' | 'lake' | 'sea';
  interface WaterCellMeta {
    kind: WaterBodyKind;
    /** 流动/扩散/涌浪主方向（棋盘坐标系单位向量） */
    flowX: number;
    flowY: number;
    /** 到最近陆地的平滑距离（格） */
    distToLand: number;
    /** 湖泊距湖心的距离 / 河流沿程相位 / 海域波程辅助值 */
    phaseCoord: number;
    /** 邻接陆地掩码：bit0=N(y-1), bit1=E(x+1), bit2=S(y+1), bit3=W(x-1) */
    shoreMask: number;
  }
  interface WaterBodyInfo {
    kind: WaterBodyKind;
    cells: Array<{ x: number; y: number; terrain: Terrain; meta: WaterCellMeta }>;
    /** 河流：预先沿拉普拉斯流场追踪的跨格连续流线（棋盘浮点坐标） */
    streamlines: Point[][];
    /** 湖泊：加权深水湖心与半径 */
    centerX: number;
    centerY: number;
    maxRadius: number;
    /** 海域：整体涌浪推进方向与投影范围 */
    swellX: number;
    swellY: number;
    minProj: number;
    maxProj: number;
    minPerp: number;
    maxPerp: number;
  }
  interface WaterField {
    key: string;
    meta: Array<WaterCellMeta | null>;
    bodies: WaterBodyInfo[];
  }
  interface AnimatedWaterCell {
    x: number;
    y: number;
    terrain: Terrain;
    dark: boolean;
    eastEdge: boolean;
    westEdge: boolean;
    southEdge: boolean;
    northEdge: boolean;
    meta: WaterCellMeta;
  }
  type WaterCutaway = {
    cell: AnimatedWaterCell;
    edge: readonly [x0: number, y0: number, x1: number, y1: number, side: 'east' | 'west' | 'south' | 'north'];
  };
  const defaultWaterMeta: WaterCellMeta = {
    kind: 'lake', flowX: 0.707, flowY: 0.707, distToLand: 1, phaseCoord: 0, shoreMask: 0,
  };
  let cachedWaterField: WaterField | null = null;
  let activeWaterBodies: WaterBodyInfo[] = [];

  /**
   * 水体拓扑分析：将连通水面自动识别为「河 (river) / 湖 (lake) / 海 (sea)」，
   * 并为每格预计算平滑流向矢量（河流拉普拉斯势场梯度、湖泊中心径向、海域向岸涌浪法向）。
   */
  function analyzeWater(surfaceGrid: BoardGrid, bedAt: (i: number) => Terrain | undefined): WaterField {
    const { w, h } = surfaceGrid;
    const total = w * h;

    /*
     * **短路：这张图上一滴水都没有，就别算了**（2026-12-02）。
     *
     * `analyzeWater` 是整份渲染里最重的一段：它把全图扫一遍找连通水域、
     * 再给每格算流向矢量、标河/湖/海。地球上有水，值这个价；
     * **月球和空间站一滴水都没有**，却每帧照跑一遍——纯粹白烧。
     *
     * 判据只看"有没有水地形"，扫一遍地形是 O(n) 且极便宜（比起后面的
     * BFS 和梯度计算）。扫不到就直接返回空表，下面所有水体绘制自动跳过。
     */
    let anyWater = false;
    for (let i = 0; i < total; i += 1) {
      if (isWaterTerrain(surfaceGrid.tiles[i]?.terrain)) { anyWater = true; break; }
    }
    if (!anyWater) return { key: `${w}x${h}:dry`, meta: new Array(total).fill(null), bodies: [] };

    let sig = `${w}x${h}:`;
    const isWater = new Uint8Array(total);
    const isConn = new Uint8Array(total);
    const isLand = new Uint8Array(total);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        const t = at(surfaceGrid, x, y);
        if (isWaterTerrain(t)) {
          isWater[i] = 1;
          isConn[i] = 1;
          sig += t === 'shallow' ? 's' : t === 'deep' ? 'D' : t === 'sacrifice-pool' ? 'R' : 'w';
        } else if (t === 'bridge' && isWaterTerrain(bedAt(i))) {
          isConn[i] = 1;
          sig += '=';
        } else {
          const land = t !== undefined && t !== 'void';
          if (land) isLand[i] = 1;
          sig += land ? '.' : '-';
        }
      }
    }
    if (cachedWaterField && cachedWaterField.key === sig) return cachedWaterField;

    const meta: Array<WaterCellMeta | null> = new Array(total).fill(null);
    const bodies: WaterBodyInfo[] = [];

    // 1. 多源 BFS 计算每格水体到最近陆地的距离
    const distLand = new Float32Array(total).fill(99);
    const queue = new Int32Array(total);
    let qHead = 0;
    let qTail = 0;
    for (let i = 0; i < total; i++) {
      if (isLand[i]) {
        distLand[i] = 0;
        queue[qTail++] = i;
      }
    }
    const dirs: ReadonlyArray<readonly [number, number]> = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    while (qHead < qTail) {
      const cur = queue[qHead++]!;
      const cx = cur % w;
      const cy = (cur - cx) / w;
      const nextDist = distLand[cur]! + 1;
      for (const [dx, dy] of dirs) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
        const ni = ny * w + nx;
        if (distLand[ni]! > nextDist) {
          distLand[ni] = nextDist;
          queue[qTail++] = ni;
        }
      }
    }

    // 2. 连通分量拆解（桥面桥接河道连通性，防止一座桥把整条河切成两个湖）
    const visited = new Uint8Array(total);
    const compId = new Int32Array(total).fill(-1);
    let nextComp = 0;
    for (let i = 0; i < total; i++) {
      if (!isConn[i] || visited[i]) continue;
      const cid = nextComp++;
      const nodes: number[] = [];
      let head = 0;
      visited[i] = 1;
      compId[i] = cid;
      nodes.push(i);
      let waterCount = 0;
      let deepCount = 0;
      let edgeSides = 0;
      let edgeCount = 0;
      let maxDist = 0;
      let sumDist = 0;
      let minX = w;
      let maxX = 0;
      let minY = h;
      let maxY = 0;
      const borderNodes: number[] = [];

      while (head < nodes.length) {
        const cur = nodes[head++]!;
        const cx = cur % w;
        const cy = (cur - cx) / w;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;
        const onEdge = cx === 0 || cx === w - 1 || cy === 0 || cy === h - 1;
        if (onEdge) {
          borderNodes.push(cur);
          edgeCount++;
          if (cy === 0) edgeSides |= 1;
          if (cx === w - 1) edgeSides |= 2;
          if (cy === h - 1) edgeSides |= 4;
          if (cx === 0) edgeSides |= 8;
        }
        if (isWater[cur]) {
          waterCount++;
          if (at(surfaceGrid, cx, cy) === 'deep') deepCount++;
          const d = distLand[cur]!;
          if (d > maxDist) maxDist = d;
          sumDist += d;
        }
        for (const [dx, dy] of dirs) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
          const ni = ny * w + nx;
          if (isConn[ni] && !visited[ni]) {
            visited[ni] = 1;
            compId[ni] = cid;
            nodes.push(ni);
          }
        }
      }
      if (waterCount === 0) continue;

      const avgDist = sumDist / waterCount;
      const spanX = maxX - minX + 1;
      const spanY = maxY - minY + 1;
      const majorSpan = Math.max(spanX, spanY);
      const minorSpan = Math.min(spanX, spanY);
      const edgeSideCount =
        ((edgeSides & 1) ? 1 : 0) +
        ((edgeSides & 2) ? 1 : 0) +
        ((edgeSides & 4) ? 1 : 0) +
        ((edgeSides & 8) ? 1 : 0);

      // 3. 判定水体类型：湖 / 河 / 海
      let kind: WaterBodyKind;
      if (edgeCount === 0) {
        // 完全被陆地环抱的内陆水体：除非是极大深水内海，否则归为湖泊
        kind = deepCount >= 22 && maxDist >= 4 && waterCount >= 80 ? 'sea' : 'lake';
      } else {
        // 接触地图边界的水体：区分「狭长水道（河）」与「开阔海域（海）」
        const estWidth = Math.max(1, avgDist * 2);
        const elongation = majorSpan / estWidth;
        const isNarrowChannel =
          (maxDist <= 2 && avgDist <= 1.65 && deepCount <= waterCount * 0.25) ||
          (maxDist <= 3 && avgDist <= 1.95 && elongation >= 2.55 && edgeCount <= Math.max(10, majorSpan * 0.65));
        const looksLikeStraitRiver =
          edgeSideCount >= 2 && maxDist <= 3 && avgDist <= 1.9 && minorSpan <= Math.max(8, majorSpan * 0.55);
        kind = (isNarrowChannel || looksLikeStraitRiver) ? 'river' : 'sea';
      }

      // 4. 按水体类型构建逐格平滑场
      if (kind === 'river') {
        // 把边界格聚成独立出入口段，选最靠近西北/上方的一段作为上游源头
        const bVis = new Set<number>();
        const segments: number[][] = [];
        const bSet = new Set(borderNodes);
        for (const bn of borderNodes) {
          if (bVis.has(bn)) continue;
          const seg: number[] = [];
          const st = [bn];
          bVis.add(bn);
          while (st.length) {
            const u = st.pop()!;
            seg.push(u);
            const ux = u % w;
            const uy = (u - ux) / w;
            for (const [dx, dy] of dirs) {
              const ni = (uy + dy) * w + (ux + dx);
              if (ux + dx >= 0 && ux + dx < w && uy + dy >= 0 && uy + dy < h && bSet.has(ni) && !bVis.has(ni)) {
                bVis.add(ni);
                st.push(ni);
              }
            }
          }
          segments.push(seg);
        }

        const avgIso = (seg: number[]): number => {
          let sum = 0;
          for (const idx of seg) sum += (idx % w) + ((idx - (idx % w)) / w);
          return sum / seg.length;
        };
        segments.sort((a, b) => avgIso(a) - avgIso(b));

        const bfsDist = (seeds: number[]): Float32Array => {
          const d = new Float32Array(total).fill(-1);
          const q: number[] = [];
          for (const s of seeds) {
            d[s] = 0;
            q.push(s);
          }
          let qh = 0;
          while (qh < q.length) {
            const cur = q[qh++]!;
            const cx = cur % w;
            const cy = (cur - cx) / w;
            const nd = d[cur]! + 1;
            for (const [dx, dy] of dirs) {
              const nx = cx + dx;
              const ny = cy + dy;
              if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
              const ni = ny * w + nx;
              if (compId[ni] === cid && d[ni]! < 0) {
                d[ni] = nd;
                q.push(ni);
              }
            }
          }
          return d;
        };

        let sourceSeeds: number[];
        let sinkSeeds: number[];
        if (segments.length >= 2) {
          sourceSeeds = segments[0]!;
          sinkSeeds = segments[segments.length - 1]!;
        } else if (segments.length === 1) {
          const dEdge = bfsDist(segments[0]!);
          let farDist = -1;
          for (const idx of nodes) if (dEdge[idx]! > farDist) farDist = dEdge[idx]!;
          const farNodes = nodes.filter((idx) => dEdge[idx]! >= farDist - 1);
          if (avgIso(farNodes) < avgIso(segments[0]!)) {
            sourceSeeds = farNodes;
            sinkSeeds = segments[0]!;
          } else {
            sourceSeeds = segments[0]!;
            sinkSeeds = farNodes;
          }
        } else {
          let bestMin = Infinity;
          let bestMax = -Infinity;
          let src = nodes[0]!;
          let snk = nodes[0]!;
          for (const idx of nodes) {
            const v = (idx % w) + ((idx - (idx % w)) / w);
            if (v < bestMin) { bestMin = v; src = idx; }
            if (v > bestMax) { bestMax = v; snk = idx; }
          }
          sourceSeeds = [src];
          sinkSeeds = [snk];
        }

        const dSrc = bfsDist(sourceSeeds);
        const dSnk = bfsDist(sinkSeeds);
        const phi = new Float32Array(total);
        const fixed = new Uint8Array(total);
        for (const s of sourceSeeds) fixed[s] = 1;
        for (const s of sinkSeeds) fixed[s] = 2;
        for (const idx of nodes) {
          const a = Math.max(0, dSrc[idx]!);
          const b = Math.max(0, dSnk[idx]!);
          phi[idx] = a + b > 0 ? (a / (a + b)) * majorSpan : 0;
        }
        // 拉普拉斯松弛 6 轮，使河道弯道、分汊与桥洞处的流速势场完全顺滑
        const tmpPhi = new Float32Array(total);
        for (let iter = 0; iter < 6; iter++) {
          for (const idx of nodes) {
            if (fixed[idx]) {
              tmpPhi[idx] = phi[idx]!;
              continue;
            }
            const cx = idx % w;
            const cy = (idx - cx) / w;
            let sum = phi[idx]! * 0.5;
            let cnt = 0.5;
            for (const [dx, dy] of dirs) {
              const nx = cx + dx;
              const ny = cy + dy;
              if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
              const ni = ny * w + nx;
              if (compId[ni] === cid) {
                sum += phi[ni]!;
                cnt += 1;
              }
            }
            tmpPhi[idx] = sum / cnt;
          }
          for (const idx of nodes) phi[idx] = tmpPhi[idx]!;
        }

        const riverFlowX = new Float32Array(total);
        const riverFlowY = new Float32Array(total);
        const bodyCells: WaterBodyInfo['cells'] = [];
        for (const idx of nodes) {
          const cx = idx % w;
          const cy = (idx - cx) / w;
          const pHere = phi[idx]!;
          const pE = cx + 1 < w && compId[idx + 1] === cid ? phi[idx + 1]! : pHere;
          const pW = cx - 1 >= 0 && compId[idx - 1] === cid ? phi[idx - 1]! : pHere;
          const pS = cy + 1 < h && compId[idx + w] === cid ? phi[idx + w]! : pHere;
          const pN = cy - 1 >= 0 && compId[idx - w] === cid ? phi[idx - w]! : pHere;
          let gx = pE - pW;
          let gy = pS - pN;
          const len = Math.hypot(gx, gy);
          if (len > 0.001) {
            gx /= len;
            gy /= len;
          } else {
            gx = 0;
            gy = 1;
          }
          riverFlowX[idx] = gx;
          riverFlowY[idx] = gy;
          if (!isWater[idx]) continue;
          let shoreMask = 0;
          if (cy > 0 && isLand[idx - w]) shoreMask |= 1;
          if (cx + 1 < w && isLand[idx + 1]) shoreMask |= 2;
          if (cy + 1 < h && isLand[idx + w]) shoreMask |= 4;
          if (cx > 0 && isLand[idx - 1]) shoreMask |= 8;
          const cellMeta: WaterCellMeta = {
            kind: 'river',
            flowX: gx,
            flowY: gy,
            distToLand: distLand[idx]!,
            phaseCoord: pHere,
            shoreMask,
          };
          meta[idx] = cellMeta;
          bodyCells.push({ x: cx, y: cy, terrain: at(surfaceGrid, cx, cy) ?? 'water', meta: cellMeta });
        }

        // 沿河道拉普拉斯流场追踪跨格连续流线（RK2 中点积分 + 最小间距排布）
        const sampleFlow = (px: number, py: number): readonly [number, number] | null => {
          const ix = Math.floor(px);
          const iy = Math.floor(py);
          if (ix < 0 || ix >= w || iy < 0 || iy >= h) return null;
          const i0 = iy * w + ix;
          if (compId[i0] !== cid) return null;
          let sx = 0;
          let sy = 0;
          let sw = 0;
          for (let oy = -1; oy <= 1; oy++) {
            for (let ox = -1; ox <= 1; ox++) {
              const nx = ix + ox;
              const ny = iy + oy;
              if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
              const ni = ny * w + nx;
              if (compId[ni] !== cid) continue;
              const dx = px - (nx + 0.5);
              const dy = py - (ny + 0.5);
              const wt = 1 / (0.18 + dx * dx + dy * dy);
              sx += riverFlowX[ni]! * wt;
              sy += riverFlowY[ni]! * wt;
              sw += wt;
            }
          }
          const l = Math.hypot(sx, sy);
          return l > 0.001 ? [sx / l, sy / l] : null;
        };

        const occW = w * 2;
        const occH = h * 2;
        const occupied = new Uint8Array(occW * occH);
        const isFree = (px: number, py: number): boolean => {
          const ox = Math.floor(px * 2);
          const oy = Math.floor(py * 2);
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              const nx = ox + dx;
              const ny = oy + dy;
              if (nx >= 0 && nx < occW && ny >= 0 && ny < occH && occupied[ny * occW + nx]) return false;
            }
          }
          return true;
        };
        const markOcc = (px: number, py: number): void => {
          const ox = Math.floor(px * 2);
          const oy = Math.floor(py * 2);
          if (ox >= 0 && ox < occW && oy >= 0 && oy < occH) occupied[oy * occW + ox] = 1;
        };

        // 优先从上游开始播种流线，其次按沿程顺序补全宽河面或分汊
        const sortedNodes = [...nodes].sort((a, b) => phi[a]! - phi[b]!);
        const streamlines: Point[][] = [];
        const maxSteps = Math.max(24, (w + h) * 3);
        for (const seedIdx of sortedNodes) {
          if (!isWater[seedIdx]) continue;
          const sx = (seedIdx % w) + 0.5;
          const sy = ((seedIdx - (seedIdx % w)) / w) + 0.5;
          if (!isFree(sx, sy)) continue;
          const line: Point[] = [[sx, sy]];
          let cx = sx;
          let cy = sy;
          for (let step = 0; step < maxSteps; step++) {
            const v1 = sampleFlow(cx, cy);
            if (!v1) break;
            const mx = cx + v1[0] * 0.22;
            const my = cy + v1[1] * 0.22;
            const v2 = sampleFlow(mx, my) ?? v1;
            const nx = cx + v2[0] * 0.42;
            const ny = cy + v2[1] * 0.42;
            const nix = Math.floor(nx);
            const niy = Math.floor(ny);
            if (nix < 0 || nix >= w || niy < 0 || niy >= h || compId[niy * w + nix] !== cid) break;
            if (step > 2 && Math.hypot(nx - line[line.length - 1]![0], ny - line[line.length - 1]![1]) < 0.08) break;
            line.push([nx, ny]);
            cx = nx;
            cy = ny;
          }
          if (line.length >= 4) {
            for (const [lx, ly] of line) markOcc(lx, ly);
            streamlines.push(line);
          }
        }

        bodies.push({
          kind: 'river',
          cells: bodyCells,
          streamlines,
          centerX: (minX + maxX + 1) * 0.5,
          centerY: (minY + maxY + 1) * 0.5,
          maxRadius: majorSpan * 0.5,
          swellX: 0,
          swellY: 1,
          minProj: 0,
          maxProj: 1,
          minPerp: 0,
          maxPerp: 1,
        });
      } else if (kind === 'lake') {
        // 计算湖泊深水加权中心，用于安静的完整同心涟漪与镜面柔光
        let wSum = 0;
        let centerX = 0;
        let centerY = 0;
        for (const idx of nodes) {
          if (!isWater[idx]) continue;
          const cx = idx % w;
          const cy = (idx - cx) / w;
          const t = at(surfaceGrid, cx, cy);
          const weight = distLand[idx]! * (t === 'deep' ? 2.6 : t === 'water' ? 1.4 : 0.6);
          centerX += (cx + 0.5) * weight;
          centerY += (cy + 0.5) * weight;
          wSum += weight;
        }
        if (wSum > 0) {
          centerX /= wSum;
          centerY /= wSum;
        }
        const bodyCells: WaterBodyInfo['cells'] = [];
        let maxR = 1;
        for (const idx of nodes) {
          if (!isWater[idx]) continue;
          const cx = idx % w;
          const cy = (idx - cx) / w;
          const rx = cx + 0.5 - centerX;
          const ry = cy + 0.5 - centerY;
          const r = Math.hypot(rx, ry);
          if (r > maxR) maxR = r;
          let shoreMask = 0;
          if (cy > 0 && isLand[idx - w]) shoreMask |= 1;
          if (cx + 1 < w && isLand[idx + 1]) shoreMask |= 2;
          if (cy + 1 < h && isLand[idx + w]) shoreMask |= 4;
          if (cx > 0 && isLand[idx - 1]) shoreMask |= 8;
          const cellMeta: WaterCellMeta = {
            kind: 'lake',
            flowX: r > 0.05 ? rx / r : 0.707,
            flowY: r > 0.05 ? ry / r : 0.707,
            distToLand: distLand[idx]!,
            phaseCoord: r,
            shoreMask,
          };
          meta[idx] = cellMeta;
          bodyCells.push({ x: cx, y: cy, terrain: at(surfaceGrid, cx, cy) ?? 'water', meta: cellMeta });
        }
        bodies.push({
          kind: 'lake',
          cells: bodyCells,
          streamlines: [],
          centerX,
          centerY,
          maxRadius: maxR,
          swellX: 0.707,
          swellY: 0.707,
          minProj: 0,
          maxProj: 1,
          minPerp: 0,
          maxPerp: 1,
        });
      } else {
        // 海域：计算平滑的向岸涌浪方向（近岸顺海岸折向拍岸，外海保持统一斜向涌浪）
        const smDist = new Float32Array(total);
        for (const idx of nodes) smDist[idx] = distLand[idx]!;
        const tmpD = new Float32Array(total);
        for (let iter = 0; iter < 4; iter++) {
          for (const idx of nodes) {
            const cx = idx % w;
            const cy = (idx - cx) / w;
            let sum = smDist[idx]!;
            let cnt = 1;
            for (const [dx, dy] of dirs) {
              const nx = cx + dx;
              const ny = cy + dy;
              if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
              const ni = ny * w + nx;
              if (compId[ni] === cid) {
                sum += smDist[ni]!;
                cnt += 1;
              } else if (isLand[ni]) {
                cnt += 1; // 陆地距离为 0
              }
            }
            tmpD[idx] = sum / cnt;
          }
          for (const idx of nodes) smDist[idx] = tmpD[idx]!;
        }

        // 外海主涌浪基准方向（自东南外海向西北近岸推进，顺应斜俯视光影）
        const baseSwellX = -0.76;
        const baseSwellY = -0.65;
        const bodyCells: WaterBodyInfo['cells'] = [];
        let sumSx = 0;
        let sumSy = 0;
        for (const idx of nodes) {
          if (!isWater[idx]) continue;
          const cx = idx % w;
          const cy = (idx - cx) / w;
          const dHere = smDist[idx]!;
          const dE = cx + 1 < w ? (compId[idx + 1] === cid ? smDist[idx + 1]! : isLand[idx + 1] ? 0 : dHere) : dHere;
          const dW = cx - 1 >= 0 ? (compId[idx - 1] === cid ? smDist[idx - 1]! : isLand[idx - 1] ? 0 : dHere) : dHere;
          const dS = cy + 1 < h ? (compId[idx + w] === cid ? smDist[idx + w]! : isLand[idx + w] ? 0 : dHere) : dHere;
          const dN = cy - 1 >= 0 ? (compId[idx - w] === cid ? smDist[idx - w]! : isLand[idx - w] ? 0 : dHere) : dHere;
          const nx = dW - dE;
          const ny = dN - dS;
          const nLen = Math.hypot(nx, ny);
          const shoreWeight = Math.max(0, Math.min(0.65, 1.05 - dHere * 0.22));
          let fx = baseSwellX * (1 - shoreWeight) + (nLen > 0.01 ? (nx / nLen) * shoreWeight : baseSwellX * shoreWeight);
          let fy = baseSwellY * (1 - shoreWeight) + (nLen > 0.01 ? (ny / nLen) * shoreWeight : baseSwellY * shoreWeight);
          const fLen = Math.hypot(fx, fy) || 1;
          fx /= fLen;
          fy /= fLen;
          sumSx += fx;
          sumSy += fy;
          let shoreMask = 0;
          if (cy > 0 && isLand[idx - w]) shoreMask |= 1;
          if (cx + 1 < w && isLand[idx + 1]) shoreMask |= 2;
          if (cy + 1 < h && isLand[idx + w]) shoreMask |= 4;
          if (cx > 0 && isLand[idx - 1]) shoreMask |= 8;
          const cellMeta: WaterCellMeta = {
            kind: 'sea',
            flowX: fx,
            flowY: fy,
            distToLand: dHere,
            phaseCoord: cx * baseSwellX + cy * baseSwellY,
            shoreMask,
          };
          meta[idx] = cellMeta;
          bodyCells.push({ x: cx, y: cy, terrain: at(surfaceGrid, cx, cy) ?? 'water', meta: cellMeta });
        }
        const sLen = Math.hypot(sumSx, sumSy);
        const swellX = sLen > 0.01 ? sumSx / sLen : baseSwellX;
        const swellY = sLen > 0.01 ? sumSy / sLen : baseSwellY;
        const perpX = -swellY;
        const perpY = swellX;
        let minProj = Infinity;
        let maxProj = -Infinity;
        let minPerp = Infinity;
        let maxPerp = -Infinity;
        for (const c of bodyCells) {
          const p = (c.x + 0.5) * swellX + (c.y + 0.5) * swellY;
          const q = (c.x + 0.5) * perpX + (c.y + 0.5) * perpY;
          if (p < minProj) minProj = p;
          if (p > maxProj) maxProj = p;
          if (q < minPerp) minPerp = q;
          if (q > maxPerp) maxPerp = q;
        }
        bodies.push({
          kind: 'sea',
          cells: bodyCells,
          streamlines: [],
          centerX: (minX + maxX + 1) * 0.5,
          centerY: (minY + maxY + 1) * 0.5,
          maxRadius: majorSpan * 0.5,
          swellX,
          swellY,
          minProj,
          maxProj,
          minPerp,
          maxPerp,
        });
      }
    }

    cachedWaterField = { key: sig, meta, bodies };
    return cachedWaterField;
  }

  function tileHash(x: number, y: number, salt = 0): number {
    let h = Math.imul(x + 37, 0x9e3779b1) ^ Math.imul(y + 73, 0x85ebca6b) ^ Math.imul(salt + 19, 0xc2b2ae35);
    h ^= h >>> 15;
    h = Math.imul(h, 0x2c1b3c6d);
    h ^= h >>> 12;
    return h >>> 0;
  }

  /** 迷雾中森林/高山的零开销纯色压暗缓存（彻底替代高耗时的 ctx.filter，与 FOG_SHADE 54% 精确同色） */
  let fogDim = false;
  const fogDimCache = new Map<string, string>();
  function dimFogColor(color: string): string {
    if (!fogDim || color[0] !== '#') return color;
    const hit = fogDimCache.get(color);
    if (hit !== undefined) return hit;
    const hex = color.length === 4
      ? `#${color[1]}${color[1]}${color[2]}${color[2]}${color[3]}${color[3]}`
      : color;
    if (hex.length !== 7 && hex.length !== 9) return color;
    const r = parseInt(hex.slice(1, 3), 16);
    const g = parseInt(hex.slice(3, 5), 16);
    const b = parseInt(hex.slice(5, 7), 16);
    const a = 0.54;
    const nr = Math.round(r * (1 - a) + 13 * a);
    const ng = Math.round(g * (1 - a) + 20 * a);
    const nb = Math.round(b * (1 - a) + 28 * a);
    const to2 = (n: number) => n.toString(16).padStart(2, '0');
    const out = `#${to2(nr)}${to2(ng)}${to2(nb)}${hex.length === 9 ? hex.slice(7) : ''}`;
    fogDimCache.set(color, out);
    return out;
  }

  function polygon(ctx: CanvasRenderingContext2D, points: readonly Point[], fill: string, edge?: string, lineWidth = 0.85): void {
    ctx.beginPath();
    ctx.moveTo(points[0]![0], points[0]![1]);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i]![0], points[i]![1]);
    ctx.closePath();
    ctx.fillStyle = fogDim ? dimFogColor(fill) : fill;
    ctx.fill();
    if (edge) {
      ctx.strokeStyle = fogDim ? dimFogColor(edge) : edge;
      ctx.lineWidth = lineWidth;
      ctx.stroke();
    }
  }

  function strokeLine(ctx: CanvasRenderingContext2D, a: Point, b: Point, color: string, width = 1): void {
    ctx.beginPath();
    ctx.moveTo(...a);
    ctx.lineTo(...b);
    ctx.strokeStyle = fogDim ? dimFogColor(color) : color;
    ctx.lineWidth = width;
    ctx.stroke();
  }

  function rhombus(x: number, y: number, width: number, lift: number): Point[] {
    return [project(x, y, lift), project(x + width, y, lift), project(x + width, y + width, lift), project(x, y + width, lift)];
  }

  function at(surfaceGrid: BoardGrid, x: number, y: number): Terrain | undefined {
    if (x >= 0 && x < surfaceGrid.w && y >= 0 && y < surfaceGrid.h) {
      return surfaceGrid.tiles[y * surfaceGrid.w + x]?.terrain;
    }
  }

  function heightAt(state: GameState, x: number, y: number): number {
    const terrain = at(state, x, y);
    if (!terrain) return boardFloor;
    return heights[terrain] ?? 0;
  }

  let boardSeams: Array<TerrainSeams | undefined> = [];

  interface TerrainSurface {
    levels: readonly number[];
    rim: Point[];
    patches: { points: Point[]; tone: number; distance: number }[];
  }

  let elevationCache: {
    view: PlayerView;
    field: ReturnType<typeof terrainElevation>;
  } | undefined;
  let terrainCache: {
    view: PlayerView;
    relief: TerrainRelief | null;
    crests: ReturnType<typeof mountainCrests>;
    seams: typeof boardSeams;
    water: WaterField;
  } | undefined;
  const terrainTones = new Map<string, string>();

  function projectTerrainSurface(x: number, y: number, levels: readonly number[]): TerrainSurface {
    const vertices = levels.map((z, i) => {
      const u = (i % 3) / 2;
      const v = Math.floor(i / 3) / 2;
      return { u, v, z, point: project(x + u, y + v, z) };
    });
    const center = vertices[4]!;
    const patches: TerrainSurface['patches'] = [];
    for (let i = 0; i < ELEVATION_RIM.length; i++) {
      const a = vertices[ELEVATION_RIM[i]!]!;
      const next = vertices[ELEVATION_RIM[(i + 1) % ELEVATION_RIM.length]!]!;
      const corner = vertices[ELEVATION_RIM[(i + 2) % ELEVATION_RIM.length]!]!;
      // Two triangles on the same plane share one polygon and one hit face.
      const coplanar = i % 2 === 0 && Math.abs(a.z + corner.z - 2 * next.z) < 1e-8;
      const b = coplanar ? corner : next;
      if (coplanar) i++;

      const az = (a.z - center.z) / LIFT_PER_TILE;
      const bz = (b.z - center.z) / LIFT_PER_TILE;
      const ax = a.u - 0.5, ay = a.v - 0.5, bx = b.u - 0.5, by = b.v - 0.5;
      const nx = ay * bz - az * by;
      const ny = az * bx - ax * bz;
      const nz = ax * by - ay * bx;
      const light = (-0.48 * nx - 0.56 * ny + 0.68 * nz) / Math.hypot(nx, ny, nz);
      patches.push({
        points: [center.point, a.point, b.point],
        tone: Math.round((light - 0.68) * 30),
        distance: camDistSq(x + (0.5 + a.u + b.u) / 3, y + (0.5 + a.v + b.v) / 3),
      });
    }
    patches.sort((a, b) => b.distance - a.distance);
    return { levels, rim: ELEVATION_RIM.map(i => vertices[i]!.point), patches };
  }

  function terrainArtPoint(
    x: number, y: number, elevation: number, surface: TerrainSurface | undefined,
    u: number, v: number, lift = 0,
  ): Point {
    const z = surface ? sampleTerrainElevation(surface.levels, u, v) : elevation;
    return project(x + u, y + v, z + lift);
  }

  function paintTerrainTop(
    ctx: CanvasRenderingContext2D, x: number, y: number, elevation: number,
    base: string, grid: string, surface: TerrainSurface | undefined,
  ): void {
    if (!surface) {
      polygon(ctx, rhombus(x, y, 1, elevation), base, grid);
      return;
    }
    for (const { points, tone } of surface.patches) {
      const key = base + tone;
      let fill = terrainTones.get(key);
      if (fill === undefined) {
        const channels = [1, 3, 5].map(i => {
          const value = parseInt(base.slice(i, i + 2), 16) + tone;
          return Math.max(0, Math.min(255, value)).toString(16).padStart(2, '0');
        });
        fill = '#' + channels.join('');
        terrainTones.set(key, fill);
      }
      polygon(ctx, points, fill, fill, 0.48);
    }
    ctx.beginPath();
    ctx.moveTo(...surface.rim[0]!);
    for (const p of surface.rim.slice(1)) ctx.lineTo(...p);
    ctx.closePath();
    const slopeGrid = '#4b493341';
    ctx.strokeStyle = fogDim ? dimFogColor(slopeGrid) : slopeGrid;
    ctx.lineWidth = 0.9;
    ctx.stroke();
  }

  const terrainSides = [
    { side: 'east', dx: 1, dy: 0, opposite: 'west' },
    { side: 'west', dx: -1, dy: 0, opposite: 'east' },
    { side: 'south', dx: 0, dy: 1, opposite: 'north' },
    { side: 'north', dx: 0, dy: -1, opposite: 'south' },
  ] as const;

  function paintElevationSide(
    ctx: CanvasRenderingContext2D, x: number, y: number,
    terrain: Terrain, neighbor: Terrain | undefined, side: EdgeSide, opposite: EdgeSide,
    upper: number, lower: number, upperLevels: readonly number[] | undefined,
    lowerLevels: readonly number[] | undefined, dark: boolean,
  ): boolean {
    if (!upperLevels && !lowerLevels) return false;
    const edge = ELEVATION_EDGES[side];
    const facing = ELEVATION_EDGES[opposite];
    const top = edge.map(i => upperLevels?.[i] ?? upper);
    const bottom = facing.map(i => lowerLevels?.[i] ?? lower);
    if (top.every(z => z === upper) && bottom.every(z => z === lower)) return false;
    if (top.every((z, i) => z <= bottom[i]!)) return true;

    const [shadow, light, stroke] = faceColors(terrain, neighbor);
    const fill = side === 'north' || side === 'west' ? light : shadow;
    // Water, foundations, and fog use a separate level. Draw only the exposed part of a shared edge.
    for (let i = 0; i < edge.length - 1; i++) {
      const deltaA = top[i]! - bottom[i]!;
      const deltaB = top[i + 1]! - bottom[i + 1]!;
      if (deltaA <= 0 && deltaB <= 0) continue;
      const a = edge[i]!, b = edge[i + 1]!;
      const u = (a % 3) / 2, v = Math.floor(a / 3) / 2;
      const du = (b % 3) / 2 - u, dv = Math.floor(b / 3) / 2 - v;
      const lo = deltaA < 0 ? -deltaA / (deltaB - deltaA) : 0;
      const hi = deltaB < 0 ? deltaA / (deltaA - deltaB) : 1;
      const point = (t: number, z: readonly number[]) =>
        project(x + u + du * t, y + v + dv * t, z[i]! + (z[i + 1]! - z[i]!) * t);
      const points = [point(lo, top), point(hi, top), point(hi, bottom), point(lo, bottom)];
      polygon(ctx, points, fill, stroke, 0.5);
      if (dark) polygon(ctx, points, FOG_SHADE);
      faces.push({ cell: { x, y }, points });
    }
    return true;
  }



  interface HillVertex {
    u: number;
    v: number;
    z: number;
    point: Point;
  }

  interface HillProjection {
    rim: Point[];
    patches: { vertices: readonly HillVertex[]; points: Point[]; fill: string; distance: number }[];
    sides: Record<EdgeSide, HillVertex[]>;
  }

  function hillRampTone(a: HillVertex, b: HillVertex, c: HillVertex): string {
    if (a.z === b.z && a.z === c.z) return HILL_FLAT_TONE;
    // Use the world-space normal, so a strip has the same tone on either side of a grid line.
    const abZ = (b.z - a.z) / LIFT_PER_TILE;
    const acZ = (c.z - a.z) / LIFT_PER_TILE;
    const nx = (b.v - a.v) * acZ - abZ * (c.v - a.v);
    const ny = abZ * (c.u - a.u) - (b.u - a.u) * acZ;
    const nz = (b.u - a.u) * (c.v - a.v) - (b.v - a.v) * (c.u - a.u);
    const light = (-0.48 * nx - 0.56 * ny + 0.68 * nz) / Math.hypot(nx, ny, nz);
    const tone = 4 + Math.round((light - 0.68) * 6);
    return HILL_RAMP_TONES[Math.min(HILL_RAMP_TONES.length - 1, Math.max(0, tone))]!;
  }

  function projectHillSlope(x: number, y: number, elevation: number, field: HillSlope): HillProjection {
    const ticks = [0, HILL_SLOPE_INSET, 1 - HILL_SLOPE_INSET, 1] as const;
    const { sides, corners: [nw, ne, se, sw] } = field;
    // The shared corner samples and the four edge strips make up the outer ring.
    // The center quadrilateral stays at the normal unit placement height.
    const foot = [
      nw, sides.includes('north'), sides.includes('north'), ne,
      sides.includes('west'), false, false, sides.includes('east'),
      sides.includes('west'), false, false, sides.includes('east'),
      sw, sides.includes('south'), sides.includes('south'), se,
    ];
    const dots = ticks.flatMap((v, j) => ticks.map((u, i) => {
      const z = foot[j * 4 + i] ? (heights.plain ?? 0) : elevation;
      return { u, v, z, point: project(x + u, y + v, z) };
    }));
    const points = (indices: readonly number[]) => indices.map(i => dots[i]!.point);
    const sidesAtHeight = {
      north: [0, 1, 2, 3].map(i => dots[i]!),
      east: [3, 7, 11, 15].map(i => dots[i]!),
      south: [15, 14, 13, 12].map(i => dots[i]!),
      west: [12, 8, 4, 0].map(i => dots[i]!),
    };
    const patches: HillProjection['patches'] = [];
    function addPatch(vertices: readonly HillVertex[], distance: number): void {
      patches.push({
        vertices,
        points: vertices.map(vertex => vertex.point),
        fill: hillRampTone(vertices[0]!, vertices[1]!, vertices[2]!),
        distance,
      });
    }

    for (let j = 0; j < 3; j++) {
      for (let i = 0; i < 3; i++) {
        const first = j * 4 + i;
        const [a, b, c, d] = [dots[first]!, dots[first + 1]!, dots[first + 5]!, dots[first + 4]!];
        const distance = camDistSq(x + (ticks[i]! + ticks[i + 1]!) / 2, y + (ticks[j]! + ticks[j + 1]!) / 2);
        const ac = a.z + c.z;
        const bd = b.z + d.z;
        if (ac === bd) {
          addPatch([a, b, c, d], distance);
          continue;
        }
        // Only bent patches need a diagonal. Light each resulting plane from the same direction.
        if (ac > bd) {
          addPatch([a, b, c], distance);
          addPatch([a, c, d], distance);
        } else {
          addPatch([a, b, d], distance);
          addPatch([b, c, d], distance);
        }
      }
    }
    patches.sort((a, b) => b.distance - a.distance);
    return { rim: points([0, 1, 2, 3, 7, 11, 15, 14, 13, 12, 8, 4]), patches, sides: sidesAtHeight };
  }

  function paintHillSkirt(
    ctx: CanvasRenderingContext2D, x: number, y: number, lower: number,
    side: EdgeSide, mesh: HillProjection | undefined, dark: boolean,
  ): boolean {
    if (!mesh) return false;
    const edge = mesh.sides[side];
    const fill = side === 'north' || side === 'west' ? '#b69f72' : '#a88f65';
    for (let i = 0; i < edge.length - 1; i++) {
      const a = edge[i]!;
      const b = edge[i + 1]!;
      if (a.z <= lower && b.z <= lower) continue;
      const points = [a.point, b.point, project(x + b.u, y + b.v, lower), project(x + a.u, y + a.v, lower)];
      polygon(ctx, points, fill, fill, 0.45);
      if (dark) polygon(ctx, points, FOG_SHADE);
      faces.push({ cell: { x, y }, points });
    }
    return true;
  }

  function paintSeamBand(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    elevation: number,
    seams: TerrainSeams,
    kind: GroundSeam,
    width: number,
    color: string,
    roundedBankCorners = false,
    surface?: TerrainSurface,
  ): void {
    const corners = roundedBankCorners ? seams.shoreCorners : [];
    if (!corners.length && !seams.edges.some(({ shared }) => shared.kind === kind)) return;
    ctx.beginPath();
    const atEdge = (side: EdgeSide, offset: number, inset: number): Point => {
      const [u, v] = edgePoint(side, offset, inset);
      return terrainArtPoint(x, y, elevation, surface, u, v);
    };
    const trace = (side: EdgeSide, points: readonly (readonly [number, number])[]): void => {
      for (const [i, [offset, inset]] of points.entries()) {
        const p = atEdge(side, offset, inset);
        if (i === 0) ctx.moveTo(...p);
        else ctx.lineTo(...p);
      }
      ctx.closePath();
    };

    // Fill all sides together to keep joined bands from accumulating opacity.
    for (const { side, shared } of seams.edges) {
      if (shared.kind !== kind) continue;
      if (roundedBankCorners) {
        ctx.moveTo(...atEdge(side, 0, 0));
        ctx.lineTo(...atEdge(side, 1, 0));
        ctx.lineTo(...atEdge(side, 1, width * 0.67));
        ctx.quadraticCurveTo(...atEdge(side, 0.52, width * 1.2 + shared.bend), ...atEdge(side, 0, width * 0.67));
        ctx.closePath();
      } else {
        trace(side, [[0, 0], [1, 0], [1, width * 0.76], [0.55, width + shared.bend], [0, width * 0.76]]);
      }
    }
    for (const side of corners) {
      ctx.moveTo(...atEdge(side, 0, 0));
      ctx.lineTo(...atEdge(side, width * 1.28, 0));
      ctx.quadraticCurveTo(...atEdge(side, width * 0.72, width * 0.72), ...atEdge(side, 0, width * 1.28));
      ctx.closePath();
    }
    ctx.fillStyle = fogDim ? dimFogColor(color) : color;
    ctx.fill();
  }

  /**
   * 侧面（剖面）的三种颜色：东面 / 南面 / 描边。
   *
   * 2026-12-03 步 6：从一条 if-else 链改成查表。**颜色一个都没改**。
   * 查表查不到就走默认土坡色——所以没登记的地形不会崩。
   */
  const FACE_COLORS: Partial<Record<Terrain, readonly [string, string, string]>> = {
    mountain: ['#586675', '#6e7d8d', '#3e4854'],
    plateau: ['#8e8978', '#a9a390', '#5e594c'],
    hill: ['#9e8052', '#b69968', '#6f5735'],
    valley: ['#6f7962', '#879279', '#4f5745'],
    marsh: ['#575f4c', '#6a735d', '#3d4335'],
  };
  /** 临水时的一层浅色（浅流贴着水、平原/森林贴着水） */
  const FACE_COLORS_WATER: readonly [string, string, string] = ['#768264', '#919d7b', '#636f54'];
  const FACE_COLORS_DEFAULT: readonly [string, string, string] = ['#a28357', '#b49a69', '#7b643d'];
  const FACE_COLORS_NONE: readonly [string, string, string] = ['#695c4d', '#81745e', '#534638'];
  const FACE_COLORS_SHALLOW: readonly [string, string, string] = ['#749cab', '#86abb4', '#658999'];
  /* 献祭池（血红浅流）的侧壁剖面色：深红 → 中红 → 暗红 */
  const FACE_COLORS_POOL_RED: readonly [string, string, string] = ['#a84a4e', '#c25a5e', '#7a3236'];

  const BRIDGE_FACE_COLORS: Record<BridgeVisualKind, readonly [string, string, string]> = {
    map: ['#827762', '#9c9079', '#5a5243'],
    wood: ['#8a6335', '#a67d4a', '#583d1e'],
    stone: ['#86909a', '#a3acb4', '#56606a'],
    steel: ['#46505a', '#5a6672', '#262e36'],
  };

  function faceColors(terrain: Terrain, neighbor: Terrain | undefined, bridgeKind?: BridgeVisualKind): readonly [string, string, string] {
    if (!neighbor) return FACE_COLORS_NONE;
    if (terrain === 'bridge' && bridgeKind) return BRIDGE_FACE_COLORS[bridgeKind];
    if (isShallowLike(terrain) && neighbor === 'water') return terrain === 'sacrifice-pool' ? FACE_COLORS_POOL_RED : FACE_COLORS_SHALLOW;
    if ((terrain === 'plain' || terrain === 'forest') && isWaterTerrain(neighbor)) {
      return FACE_COLORS_WATER;
    }
    return FACE_COLORS[terrain] ?? FACE_COLORS_DEFAULT;
  }

  /**
   * 侧面岩层与土层剖面：参照《陷阵之志》沙盘块的层理结构，
   * 让平原草皮、丘陵砂岩、高山断崖在立面上各自有清晰的地质层次。
   */
  function paintCliffFace(
    ctx: CanvasRenderingContext2D,
    terrain: Terrain,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    topZ: number,
    botZ: number,
    side: 'east' | 'west' | 'south' | 'north',
    neighbor: Terrain | undefined,
    dark: boolean,
    softenFoot = false,
    bridgeKind?: BridgeVisualKind,
  ): Point[] {
    const [eastFill, southFill, edge] = faceColors(terrain, neighbor, bridgeKind);
    const coolSide = side === 'east' || side === 'west';
    const baseFill = coolSide ? eastFill : southFill;
    const points: Point[] = [
      project(x0, y0, topZ),
      project(x1, y1, topZ),
      project(x1, y1, botZ),
      project(x0, y0, botZ),
    ];
    polygon(ctx, points, baseFill, edge);

    const drop = topZ - botZ;
    if (drop <= 1.5) {
      if (dark) polygon(ctx, points, FOG_SHADE);
      return points;
    }

    /*
     * 2026-12-03 步 6：土层剖面从"一条 if-else 链"改成查表。
     *
     * `paintCliffFace` 定义在 `FACE_SECTION` **之前**，而表是 `const`——
     * 直接写 `FACE_SECTION[terrain]` 会在 TDZ 里报
     * "Cannot access 'FACE_SECTION' before initialization"。
     * 所以走 `faceSectionTable()`：它是个函数声明（会被提升），
     * 真正读表推迟到**绘制的那一刻**，那时表早就初始化完了。
     */
    faceSectionTable()[terrain]?.({
      ctx, terrain, x0, y0, x1, y1, topZ, botZ, side, neighbor, softenFoot, bridgeKind,
    });

    // 重描外框确保折线干脆（原来在链子后面，搬家时跟丢了这一段）
    ctx.beginPath();
    ctx.moveTo(...points[0]!);
    for (const point of points.slice(1)) ctx.lineTo(...point);
    ctx.closePath();
    ctx.strokeStyle = edge;
    ctx.lineWidth = 0.85;
    ctx.stroke();

    if (dark) polygon(ctx, points, FOG_SHADE);
    return points;
  }

  /**
   * 侧面剖面的画法（2026-12-03 步 6：从 `paintCliffFace` 的 if-else 链搬出来）。
   *
   * **颜色和分层一条都没改**——这是纯搬家。没登记的地形走默认分支
   * （也就是原来链子末尾那条兜底），所以"加了地形却没写剖面"不会崩。
   */
  interface FaceSectionCtx {
    ctx: CanvasRenderingContext2D;
    terrain: Terrain;
    x0: number; y0: number; x1: number; y1: number;
    topZ: number; botZ: number;
    side: 'east' | 'west' | 'south' | 'north';
    neighbor: Terrain | undefined;
    /** 陡坡的"脚"要不要软化（由斜率决定） */
    softenFoot?: boolean;
    /** 桥梁视觉分型：地形古桥 / 木桥 / 石桥 / 钢桥 */
    bridgeKind?: BridgeVisualKind;
  }

  /**
   * 地形 → 用哪一段剖面画法。
   *
   * 原来这些分支写成链子里的 `else if (terrain === …)`。现在查表：加一种地形
   * 只要在这里登记；没登记就走默认土坡（函数体最后那条兜底）。
   */
  const FACE_SECTION: Partial<Record<Terrain, (c: FaceSectionCtx) => void>> = {
    plain: paintFaceSection,
    forest: paintFaceSection,
    hill: paintFaceSection,
    plateau: paintFaceSection,
    valley: paintFaceSection,
    marsh: paintFaceSection,
    mountain: paintFaceSection,
    bridge: paintFaceSection,
  };

  /**
   * 取剖面画法表。
   *
   * 为什么要包一层函数、而不是直接引用 `FACE_SECTION`：这个函数会在
   * `FACE_SECTION` 初始化**之前**被定义（函数声明提升），但**调用**发生在
   * 真正画一格的时候——那时 `const` 已经初始化完了。
   * 直接写 `FACE_SECTION[terrain]` 会落在 TDZ 里抛
   * "Cannot access 'FACE_SECTION' before initialization"。
   */
  function faceSectionTable(): Partial<Record<Terrain, (c: FaceSectionCtx) => void>> {
    return FACE_SECTION;
  }

  function paintFaceSection(c: FaceSectionCtx): void {
    const { ctx, terrain, x0, y0, x1, y1, topZ, botZ, side, neighbor } = c;
    const drop = topZ - botZ;
    // 这两个原来在 paintCliffFace 里算好、直接闭包取用；搬成独立函数后要显式传进上下文
    const coolSide = side === 'east' || side === 'west';
    const { softenFoot = false } = c;

    if (terrain === 'plain' || terrain === 'forest') {
        // 草甸/林地剖面：上层草皮覆顶 + 下层沃土
        const turfZ = Math.max(botZ, topZ - Math.min(2.2, drop * 0.36));
        const turfColor = terrain === 'forest'
          ? (side === 'east' ? '#637a4b' : '#78915d')
          : (side === 'east' ? '#7b8d5f' : '#92a573');
        polygon(ctx, [
          project(x0, y0, topZ),
          project(x1, y1, topZ),
          project(x1, y1, turfZ),
          project(x0, y0, turfZ),
        ], turfColor);
      } else if (terrain === 'hill') {
        // 丘陵层岩剖面：上层暖砂岩 + 中层黄土 + 底部压暗基座
        const upperZ = botZ + drop * 0.62;
        const footZ = botZ + drop * 0.24;
        polygon(ctx, [
          project(x0, y0, topZ),
          project(x1, y1, topZ),
          project(x1, y1, upperZ),
          project(x0, y0, upperZ),
        ], side === 'east' ? '#ad8f5f' : '#c5a977');
        polygon(ctx, [
          project(x0, y0, footZ),
          project(x1, y1, footZ),
          project(x1, y1, botZ),
          project(x0, y0, botZ),
        ], softenFoot ? (coolSide ? '#9c8254' : '#ad9364') : (side === 'east' ? '#7e643d' : '#93774c'));
        strokeLine(ctx, project(x0, y0, upperZ), project(x1, y1, upperZ), '#6e563455', 0.75);
      } else if (terrain === 'plateau') {
        // 台地石灰岩层理峭壁：顶部厚实灰白盖岩层 + 中段水平沉积岩带 + 底部深灰褐岩脚与细垂直节理
        const capZ = Math.max(botZ, topZ - Math.min(3.0, drop * 0.28));
        const midZ = botZ + drop * 0.48;
        const footZ = botZ + drop * 0.22;
        // 顶部石灰岩盖岩层
        polygon(ctx, [
          project(x0, y0, topZ),
          project(x1, y1, topZ),
          project(x1, y1, capZ),
          project(x0, y0, capZ),
        ], side === 'east' ? '#b3ae9a' : '#cdc7b3');
        // 底部压暗碎石岩脚
        polygon(ctx, [
          project(x0, y0, footZ),
          project(x1, y1, footZ),
          project(x1, y1, botZ),
          project(x0, y0, botZ),
        ], side === 'east' ? '#6d6859' : '#837d6d');
        // 水平沉积层理线
        strokeLine(ctx, project(x0, y0, capZ), project(x1, y1, capZ), '#5a554766', 0.8);
        if (drop > 6) {
          strokeLine(ctx, project(x0, y0, midZ), project(x1, y1, midZ), '#635e4f55', 0.7);
        }
        // 纵向风化岩缝
        const fx = x0 + (x1 - x0) * 0.42;
        const fy = y0 + (y1 - y0) * 0.42;
        strokeLine(ctx, project(fx, fy, topZ - 0.8), project(fx + (x1 - x0) * 0.06, fy + (y1 - y0) * 0.06, footZ), '#57524566', 0.75);
      } else if (terrain === 'valley') {
        // 谷地湿润河谷剖面：浅灰绿薄草沿 + 潮湿河泥壤土
        const rimZ = Math.max(botZ, topZ - Math.min(2.0, drop * 0.34));
        polygon(ctx, [
          project(x0, y0, topZ),
          project(x1, y1, topZ),
          project(x1, y1, rimZ),
          project(x0, y0, rimZ),
        ], side === 'east' ? '#819071' : '#98a887');
      } else if (terrain === 'marsh') {
        // 沼泽泥炭剖面：湿苔薄缘 + 深暗泥炭淤泥层
        const rimZ = Math.max(botZ, topZ - Math.min(1.8, drop * 0.30));
        const peatZ = botZ + drop * 0.35;
        polygon(ctx, [
          project(x0, y0, topZ),
          project(x1, y1, topZ),
          project(x1, y1, rimZ),
          project(x0, y0, rimZ),
        ], side === 'east' ? '#6d7c5c' : '#829270');
        polygon(ctx, [
          project(x0, y0, peatZ),
          project(x1, y1, peatZ),
          project(x1, y1, botZ),
          project(x0, y0, botZ),
        ], side === 'east' ? '#424739' : '#505646');
      } else if (terrain === 'mountain') {
        // 高山断崖剖面：三层页岩/花岗岩色带 + 纵向节理裂隙
        const upperZ = botZ + drop * 0.68;
        const lowerZ = botZ + drop * 0.26;
        polygon(ctx, [
          project(x0, y0, topZ),
          project(x1, y1, topZ),
          project(x1, y1, upperZ),
          project(x0, y0, upperZ),
        ], side === 'east' ? '#697888' : '#8090a0');
        polygon(ctx, [
          project(x0, y0, lowerZ),
          project(x1, y1, lowerZ),
          project(x1, y1, botZ),
          project(x0, y0, botZ),
        ], side === 'east' ? '#45515e' : '#556271');
        strokeLine(ctx, project(x0, y0, upperZ), project(x1, y1, upperZ), '#39434f66', 0.8);
        const mx0 = x0 + (x1 - x0) * 0.36;
        const my0 = y0 + (y1 - y0) * 0.36;
        const mx1 = x0 + (x1 - x0) * 0.52;
        const my1 = y0 + (y1 - y0) * 0.52;
        strokeLine(ctx, project(mx0, my0, topZ - 1), project(mx1, my1, botZ + 2), '#37414c77', 0.85);
      } else if (terrain === 'bridge') {
        const kind = c.bridgeKind ?? 'map';
        const overSpan = !neighbor || isWaterTerrain(neighbor) || neighbor === 'marsh' || drop >= 3.4;
        const lerpPt = (f: number, z: number): Point =>
          project(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, z);
        if (kind === 'steel') {
          // 钢桥侧面：铆接深钢工字大梁 + 桥下暗水洞 + 两座厚实暖灰混凝土桥墩
          const beamZ = Math.max(botZ, topZ - 1.9);
          polygon(ctx, [lerpPt(0, topZ), lerpPt(1, topZ), lerpPt(1, beamZ), lerpPt(0, beamZ)],
            coolSide ? '#4b5661' : '#5e6b78');
          strokeLine(ctx, lerpPt(0.02, topZ - 0.35), lerpPt(0.98, topZ - 0.35), '#a5b3bfaa', 0.85);
          strokeLine(ctx, lerpPt(0.02, beamZ + 0.35), lerpPt(0.98, beamZ + 0.35), '#252d34aa', 0.85);
          if (overSpan) {
            polygon(ctx, [lerpPt(0, beamZ), lerpPt(1, beamZ), lerpPt(1, botZ), lerpPt(0, botZ)],
              isWaterTerrain(neighbor) ? '#264457b8' : '#3a424a');
            for (const f of [0.24, 0.76]) {
              polygon(ctx, [
                lerpPt(f - 0.11, beamZ), lerpPt(f + 0.11, beamZ),
                lerpPt(f + 0.13, botZ), lerpPt(f - 0.13, botZ),
              ], coolSide ? '#938d80' : '#b4aea0', '#5a564d88', 0.55);
              polygon(ctx, [
                lerpPt(f - 0.13, beamZ + 0.1), lerpPt(f + 0.13, beamZ + 0.1),
                lerpPt(f + 0.12, Math.max(botZ, beamZ - 0.8)), lerpPt(f - 0.12, Math.max(botZ, beamZ - 0.8)),
              ], coolSide ? '#aaa498' : '#c7c1b3');
            }
          }
        } else if (kind === 'stone') {
          // 石桥侧面：冷灰花岗岩双孔半圆石拱桥 + 浅色拱券石边 + 中央分水石墩
          const capZ = Math.max(botZ, topZ - 1.0);
          polygon(ctx, [lerpPt(0, topZ), lerpPt(1, topZ), lerpPt(1, capZ), lerpPt(0, capZ)],
            coolSide ? '#b9c2ca' : '#d2dae1');
          polygon(ctx, [lerpPt(0, capZ), lerpPt(1, capZ), lerpPt(1, botZ), lerpPt(0, botZ)],
            coolSide ? '#88929c' : '#a1abb4');
          strokeLine(ctx, lerpPt(0, capZ), lerpPt(1, capZ), '#58626c77', 0.75);
          // 临水/沼泽侧绘制两个清晰半圆石拱洞；接陆桥头保持实心石台
          if (overSpan) {
            const archTopZ = Math.min(capZ - 0.35, botZ + drop * 0.64);
            for (const cf of [0.27, 0.73]) {
              const r = 0.16;
              const archPts: Point[] = [];
              const steps = 6;
              for (let k = 0; k <= steps; k++) {
                const ang = Math.PI - (k / steps) * Math.PI;
                const ff = cf + Math.cos(ang) * r;
                const zz = botZ + Math.sin(ang) * (archTopZ - botZ);
                archPts.push(lerpPt(ff, zz));
              }
              polygon(ctx, archPts, isWaterTerrain(neighbor) ? '#223d4fd6' : '#4a535c', '#dde3e8cc', 0.8);
            }
          }
        } else if (kind === 'wood') {
          // 木桥侧面：暖金原木托梁 + 三根细木桩桥墩 + 交叉斜撑木杠
          const beamZ = Math.max(botZ, topZ - 1.5);
          polygon(ctx, [lerpPt(0, topZ), lerpPt(1, topZ), lerpPt(1, beamZ), lerpPt(0, beamZ)],
            coolSide ? '#8e6637' : '#ac824c');
          if (overSpan) {
            polygon(ctx, [lerpPt(0, beamZ), lerpPt(1, beamZ), lerpPt(1, botZ), lerpPt(0, botZ)],
              isWaterTerrain(neighbor) ? '#32556cb0' : '#584126');
            // 交叉木斜撑
            strokeLine(ctx, lerpPt(0.18, beamZ), lerpPt(0.50, botZ + 0.3), '#6c4b27cc', 0.9);
            strokeLine(ctx, lerpPt(0.50, beamZ), lerpPt(0.18, botZ + 0.3), '#6c4b27cc', 0.9);
            strokeLine(ctx, lerpPt(0.50, beamZ), lerpPt(0.82, botZ + 0.3), '#6c4b27cc', 0.9);
            strokeLine(ctx, lerpPt(0.82, beamZ), lerpPt(0.50, botZ + 0.3), '#6c4b27cc', 0.9);
            for (const f of [0.18, 0.50, 0.82]) {
              polygon(ctx, [
                lerpPt(f - 0.06, beamZ), lerpPt(f + 0.06, beamZ),
                lerpPt(f + 0.065, botZ), lerpPt(f - 0.065, botZ),
              ], coolSide ? '#6c4c28' : '#856035');
            }
          }
        } else {
          // 地形古桥侧面：厚实暖砂岩古石墙 + 单个宽低石拱洞阴影 + 水线青苔
          const capZ = Math.max(botZ, topZ - 1.1);
          polygon(ctx, [lerpPt(0, topZ), lerpPt(1, topZ), lerpPt(1, capZ), lerpPt(0, capZ)],
            coolSide ? '#9b9079' : '#b2a68e');
          polygon(ctx, [lerpPt(0, capZ), lerpPt(1, capZ), lerpPt(1, botZ), lerpPt(0, botZ)],
            coolSide ? '#7c725e' : '#928771');
          if (overSpan) {
            const archTopZ = Math.min(capZ - 0.4, botZ + drop * 0.56);
            const archPts: Point[] = [];
            for (let k = 0; k <= 8; k++) {
              const ang = Math.PI - (k / 8) * Math.PI;
              archPts.push(lerpPt(0.5 + Math.cos(ang) * 0.30, botZ + Math.sin(ang) * (archTopZ - botZ)));
            }
            polygon(ctx, archPts, isWaterTerrain(neighbor) ? '#2f4c5ec8' : '#52493b', '#c6bc9f88', 0.75);
            // 两侧石墩底部微弱苔藓带
            const mossZ = Math.min(capZ, botZ + drop * 0.24);
            polygon(ctx, [lerpPt(0.02, mossZ), lerpPt(0.20, mossZ), lerpPt(0.20, botZ), lerpPt(0.02, botZ)], '#6b775466');
            polygon(ctx, [lerpPt(0.80, mossZ), lerpPt(0.98, mossZ), lerpPt(0.98, botZ), lerpPt(0.80, botZ)], '#6b775466');
          }
        }
    }
  }


  /**
   * 月壤建模（2026-12-02，第 3 步）。
   *
   * 参考平原那套"微缩沙盘 + 稀疏细节"的结构，把草换成石头：
   *   · 底板是灰白偏冷的三档微差（月面几乎没有植被色，靠明暗差做肌理）；
   *   · 约 4 成地块带贴地尘斑（像被踩过/被吹积的细尘堆）；
   *   · 稀疏散布 4 种小石子：单石、双石伴生、碎石堆、被尘埋了半截的石头。
   *
   * **为什么石子压得这么低**（2~3px）：和平原草簇同一个理由——
   * 棋子站在格子上，任何高过 4px 的细节都会挡住血条和可行动小圆点。
   */
  function paintRegolithArt(ctx: CanvasRenderingContext2D, x: number, y: number, elevation: number, state: GameState, _surface?: unknown): void {
    const h = tileHash(x, y, 23);
    const pt = (u: number, v: number, dz = 0): Point => project(x + u, y + v, elevation + dz);
    // 三档极接近的灰白：月面没有植被，只能靠这点明暗差表现起伏
    const tonePalette = ['#d8d4ca', '#d3cfc4', '#dcd8cf'] as const;
    const baseTone = tonePalette[(x * 5 + y * 3 + (h & 1)) % 3]!;
    polygon(ctx, rhombus(x, y, 1, elevation), baseTone, '#5b575122');

    // 高边（西北/东北）提亮一档：模拟低角度阳光擦过月面的亮边
    if (heightAt(state, x - 1, y) < elevation) {
      strokeLine(ctx, pt(0, 1, 0), pt(0, 0, 0), '#eeeae0', 1.0);
    }
    if (heightAt(state, x, y - 1) < elevation) {
      strokeLine(ctx, pt(0, 0, 0), pt(1, 0, 0), '#e9e5db', 1.0);
    }

    // 贴地尘斑：约 40% 的地块有，形状是不规则的扁菱形（风积的观感）
    if ((h % 10) < 4) {
      const cu = 0.32 + ((h >>> 4) % 30) * 0.01;
      const cv = 0.32 + ((h >>> 9) % 30) * 0.01;
      const r = 0.15 + ((h >>> 14) % 8) * 0.01;
      polygon(ctx, [
        pt(cu - r, cv, 0),
        pt(cu, cv - r * 0.72, 0),
        pt(cu + r, cv, 0),
        pt(cu, cv + r * 0.72, 0),
      ], (h & 4) ? '#cbc7bb' : '#e2ded5');
    }

    // 石子：大图更稀（>=24 格时 18%），小图 26%
    const bigMap = grid.w >= 24 || grid.h >= 24;
    const wave = 0.5 + 0.5 * Math.sin(x * 0.38 + y * 0.31 + Math.cos(x * 0.22 - y * 0.41));
    const threshold = (bigMap ? 18 : 26) + Math.round(wave * 10);
    if ((h % 100) >= threshold) return;

    const u = 0.28 + ((h >>> 6) % 40) * 0.01;
    const v = 0.30 + ((h >>> 11) % 38) * 0.01;
    const [cx, cy] = pt(u, v, 0);
    const mode = (h >>> 7) % 4;

    if (mode === 0) {
      // 单石：一块扁卵石 + 顶部受光面 + 右侧投影
      polygon(ctx, [[cx - 2.6, cy + 0.9], [cx - 1.4, cy - 1.9], [cx + 1.9, cy - 1.2], [cx + 2.4, cy + 1.0]], '#b9b4a9');
      polygon(ctx, [[cx - 1.4, cy - 1.9], [cx + 1.9, cy - 1.2], [cx + 0.9, cy - 2.6], [cx - 1.0, cy - 2.7]], '#e4e0d7');
      polygon(ctx, [[cx + 1.9, cy - 1.2], [cx + 2.4, cy + 1.0], [cx + 4.2, cy + 1.4], [cx + 3.2, cy - 0.6]], '#a29d93');
    } else if (mode === 1) {
      // 双石伴生：一大一小，小石在右下方
      polygon(ctx, [[cx - 3.0, cy + 0.7], [cx - 1.6, cy - 2.2], [cx + 1.4, cy - 1.5], [cx + 1.8, cy + 0.8]], '#bcb7ac');
      polygon(ctx, [[cx - 1.6, cy - 2.2], [cx + 1.4, cy - 1.5], [cx + 0.4, cy - 2.9], [cx - 1.2, cy - 3.0]], '#e7e3da');
      polygon(ctx, [[cx + 2.6, cy + 1.1], [cx + 3.6, cy - 0.6], [cx + 5.0, cy + 0.1], [cx + 4.6, cy + 1.5]], '#aaa59b');
    } else if (mode === 2) {
      // 碎石堆：三四块小石挤在一起（碎石坡的地面撒落物）
      const bits: Array<[number, number, number]> = [[-2.4, 0.4, 1.3], [0.6, -0.5, 1.1], [2.6, 0.8, 0.95], [-0.6, 1.4, 0.8]];
      for (const [bx, by, br] of bits) {
        polygon(ctx, [
          [cx + bx - br, cy + by + br * 0.4],
          [cx + bx - br * 0.4, cy + by - br],
          [cx + bx + br, cy + by - br * 0.3],
          [cx + bx + br * 0.5, cy + by + br * 0.6],
        ], '#b5b0a5');
        polygon(ctx, [
          [cx + bx - br * 0.4, cy + by - br],
          [cx + bx + br, cy + by - br * 0.3],
          [cx + bx, cy + by - br * 1.2],
        ], '#ded9d0');
      }
    } else {
      // 半埋的石头：只露一个拱背，靠一圈亮边表示"从尘里拱出来"
      polygon(ctx, [[cx - 3.2, cy + 1.2], [cx - 2.0, cy - 1.1], [cx + 1.8, cy - 1.5], [cx + 3.0, cy + 1.2]], '#c2bdb2');
      strokeLine(ctx, [cx - 2.0, cy - 1.1], [cx + 1.8, cy - 1.5], '#efece3', 0.9);
    }
  }

  /**
   * 环形山建模（2026-12-02，第 5 步重写）。
   *
   * 用户："直接抄地球丘陵的形状，包括上面的凸起，但颜色保持现在的颜色。"
   *
   * 用户定："模仿地球的丘陵或台地来设计，高一点"——高度取了 11（丘陵 8 / 台地 15 之间）。
   *
   * 画法参考丘陵的"隆起的土包"，把土换成月岩：
   *   · 底板灰白，中央一块略暗的凹陷区（陨石坑的底部）；
   *   · 坑缘画成一圈断开的亮弧（受光的坑沿），这是"环形山"最强的识别特征；
   *   · 再撒几块碎石在坡上。
   */
  function paintCraterArt(ctx: CanvasRenderingContext2D, x: number, y: number, elevation: number, state: GameState, _surface?: unknown): void {
    const h = tileHash(x, y, 31);
    const pt = (u: number, v: number, dz = 0): Point => project(x + u, y + v, elevation + dz);

    // 1. 连贯的台面底色（和丘陵同一个"跨格柔和过渡 + 淡雅格线"）
    const wave = Math.sin(x * 0.7 + y * 0.5) + Math.cos(x * 0.4 - y * 0.6);
    const baseFill = wave > 0.55 ? '#bab5ab' : wave < -0.55 ? '#b2ada2' : '#b6b1a7';
    polygon(ctx, rhombus(x, y, 1, elevation), baseFill, '#4e4a441c');

    // 2. 外缘迎光亮脊线（只在西北/东北临低地时提亮 1px）
    if (heightAt(state, x - 1, y) < elevation) {
      strokeLine(ctx, pt(0, 1, 0), pt(0, 0, 0), '#ded9cf', 1.25);
    }
    if (heightAt(state, x, y - 1) < elevation) {
      strokeLine(ctx, pt(0, 0, 0), pt(1, 0, 0), '#d8d3c9', 1.15);
    }

    // 城市地基保持平整（和丘陵同一条）
    if (state.cities.some((c) => x >= c.x && x < c.x + c.size && y >= c.y && y < c.y + c.size)) {
      return;
    }

    /*
     * 3. 内腹：**完全照搬丘陵的 7 种模式**，只换色。
     *
     * 用户："直接抄地球丘陵的形状，包括上面的凸起，但颜色保持现在的颜色。"
     * 所以坐标一个字没改——以后调丘陵的手感，环形山会跟着一起变。
     */
    const mode = h % 7;
    if (mode === 0 || mode === 1) {
      // 舒展的低反差缓坡山脊（月岩版）
      const shiftU = mode === 0 ? -0.03 : 0.04;
      const shiftV = mode === 0 ? 0.02 : -0.03;
      const w = pt(0.14 + shiftU, 0.58 + shiftV, 0);
      const nw = pt(0.28 + shiftU, 0.24 + shiftV, 0);
      const n = pt(0.64 + shiftU, 0.16 + shiftV, 0);
      const e = pt(0.86 + shiftU, 0.44 + shiftV, 0);
      const s2 = pt(0.52 + shiftU, 0.82 + shiftV, 0);
      const c1 = pt(0.38 + shiftU, 0.50 + shiftV, 2.4);
      const c2 = pt(0.58 + shiftU, 0.36 + shiftV, 2.6);
      polygon(ctx, [w, nw, c2, c1], '#c8c3b9');
      polygon(ctx, [nw, n, c2], '#c1bcb2');
      polygon(ctx, [w, c1, s2], '#a8a39a');
      polygon(ctx, [c1, c2, e, s2], '#9b968d');
      polygon(ctx, [n, e, c2], '#948f86');
      strokeLine(ctx, c1, c2, '#e3dfd5', 0.9);

      // 坡脚一堆碎石（原来是灌木）
      if (mode === 1) {
        const [bx, by] = pt(0.68, 0.64, 0.4);
        drawHighlandShrub(ctx, bx, by, 0.84, h >>> 4, 'rock');
      }
    } else if (mode === 2 || mode === 3) {
      // 碎石堆（或双堆错落）
      const su = 0.34 + ((h >>> 4) % 30) * 0.01;
      const sv = 0.36 + ((h >>> 9) % 28) * 0.01;
      const [bx, by] = pt(su, sv, 0);
      drawHighlandShrub(ctx, bx, by, mode === 2 ? 0.98 : 0.90, h >>> 3, 'rock');
      if (mode === 3 && (h & 8)) {
        // 碎石旁一小块岩屑（原来是砂岩 / 旱草芽）
        const rx = bx - 5.2;
        const ry = by + 1.8;
        polygon(ctx, [[rx - 2.2, ry + 0.4], [rx - 0.6, ry - 1.4], [rx + 0.6, ry + 0.7]], '#cfcac0');
        polygon(ctx, [[rx - 0.6, ry - 1.4], [rx + 2.0, ry - 0.1], [rx + 0.6, ry + 0.7]], '#8f8a81');
      }
    } else if (mode === 4) {
      // 稀疏碎屑与小砂石（原来是旱草簇）
      const [gx, gy] = pt(0.34 + (h % 29) * 0.01, 0.38 + ((h >>> 5) % 27) * 0.01, 0);
      polygon(ctx, [[gx - 2.5, gy + 0.5], [gx - 1.2, gy - 2.8], [gx + 0.1, gy + 0.6]], '#b6b1a7');
      polygon(ctx, [[gx - 0.1, gy + 0.6], [gx + 1.5, gy - 2.4], [gx + 2.3, gy + 0.5]], '#948f86');
    }
  }

  /**
   * 破损舱段建模（2026-12-02，第 5 步）。
   *
   * 它在玩法上很特殊：**这是敌人唯一能登船的入口**。
   * 所以画面上不能只是"一块破铜烂铁"，必须让人一眼看出"这儿能进"。
   *
   * 三层：
   *   1. **残骸底**：暗褐色的焦痕，比甲板深、比虚空浅（高度 1，夹在两者之间）；
   *   2. **撕开的钢板**：甲板那种分块感还在，但被撕成几块歪斜的碎片，
   *      边缘朝上/朝外翘——"被炸开的"和"被拆开的"区别就在这个翘起的方向；
   *   3. **破口高亮**：一道斜的亮缝 + 边缘几个亮点。这是"入口"的视觉提示，
   *      也是它和普通废墟最大的区别。
   */
  function paintWreckArt(ctx: CanvasRenderingContext2D, x: number, y: number, elevation: number, _state: GameState, _surface?: unknown): void {
    const pt = (u: number, v: number, dz = 0): Point => project(x + u, y + v, elevation + dz);
    const dark = fogDim;
    const hh = tileHash(x, y, 61);

    // 1. 残骸底：焦褐，带一点不规则的暗斑
    polygon(ctx, rhombus(x, y, 1, elevation), '#4b413a', '#241d19aa');
    if ((hh % 10) < 6) {
      const cu = 0.3 + ((hh >>> 5) % 40) * 0.01;
      const cv = 0.3 + ((hh >>> 10) % 40) * 0.01;
      const r = 0.18;
      polygon(ctx, [pt(cu - r, cv), pt(cu, cv - r * 0.7), pt(cu + r, cv), pt(cu, cv + r * 0.7)], '#3a312b');
    }

    /*
     * 2. 撕开的钢板：3 块歪斜的碎片（位置带随机偏移）。
     *   每块都是"上面亮、下面暗"的小四边形，翘起感靠这个明暗差。
     */
    const shards: Array<[number, number, number, number]> = [
      [0.18, 0.30, 0.22, 0.16],
      [0.52, 0.22, 0.20, 0.14],
      [0.26, 0.62, 0.24, 0.15],
    ];
    for (let i = 0; i < shards.length; i += 1) {
      const [su, sv, sw, sh] = shards[i]!;
      const jx = ((hh >>> (i * 5)) % 7) * 0.01;
      const jy = ((hh >>> (i * 5 + 3)) % 7) * 0.01;
      const u0 = su + jx;
      const v0 = sv + jy;
      // 顶面（受光）
      polygon(ctx, [
        pt(u0, v0 + sh, 0.5),
        pt(u0 + sw, v0, 0.5),
        pt(u0 + sw * 0.82, v0 + sh * 0.72, 0.5),
        pt(u0 + sw * 0.18, v0 + sh * 1.1, 0.5),
      ], dark ? '#5a5049' : '#7d7268');
      // 翘起的下沿（暗）
      polygon(ctx, [
        pt(u0 + sw * 0.18, v0 + sh * 1.1, 0.5),
        pt(u0 + sw * 0.82, v0 + sh * 0.72, 0.5),
        pt(u0 + sw * 0.78, v0 + sh * 0.88, 0.2),
        pt(u0 + sw * 0.22, v0 + sh * 1.26, 0.2),
      ], '#2e2823');
    }

    /*
     * 3. 破口高亮：一道斜亮缝。
     *
     * 这道缝就是"能从这里进来"的视觉提示——玩家看不到它，
     * 就不会想到往这儿送人。所以它必须比周围**明显亮**。
     */
    if (!dark) {
      strokeLine(ctx, pt(0.14, 0.76, 0.6), pt(0.74, 0.26, 0.6), '#e8b84a', 1.6);
      strokeLine(ctx, pt(0.16, 0.74, 0.4), pt(0.72, 0.28, 0.4), '#8a6a20', 3.2);
      // 缝边几个火星似的亮点
      for (const [u, v] of [[0.24, 0.68], [0.42, 0.52], [0.62, 0.36]] as const) {
        const [sx, sy] = pt(u, v, 0.6);
        ctx.beginPath();
        ctx.arc(sx, sy, 0.7, 0, Math.PI * 2);
        ctx.fillStyle = '#ffd98a';
        ctx.fill();
      }
    }
  }

  /**
   * 空间站甲板建模（2026-12-02，第 4 步）。
   *
   * 参考桥面那套"人工结构"的画法：菱形底板 + 规整线条。但桥是木头，
   * 这里要的是**金属**，所以换三个特征：
   *
   *   1. **分块拼接**：每格切出十字接缝，板与板之间留细线——
   *      "甲板是一块块焊起来的"最直接的表达；
   *   2. **铆钉**：四块板各一个亮点。密集的小圆点是金属工业感的关键，
   *      木头和石头永远不会有；
   *   3. **边缘警示条**：挨着虚空的那一边画黄黑斜条。这条作用最大——
   *      让玩家一眼看出"这里是站的边界，再走就掉下去了"。
   *      站内部甲板之间不画（那是通道，不是悬崖）。
   *
   * 高度只有 2（用户调过），所以不做任何凸起，纯平面质感。
   */
  function paintDeckArt(ctx: CanvasRenderingContext2D, x: number, y: number, elevation: number, state: GameState, _surface?: unknown): void {
    const pt = (u: number, v: number, dz = 0): Point => project(x + u, y + v, elevation + dz);
    const dark = fogDim; // 迷雾压暗由 polygon / strokeLine 自己处理，这里只用来跳过高光
    const hh = tileHash(x, y, 41);

    // 底板：偏冷的钢板灰，三档极接近的色调里挑一个（避免整片像一块铁板）
    const plate = ['#7c8592', '#79828f', '#7f8895'][(x * 3 + y * 7 + (hh & 1)) % 3]!;
    polygon(ctx, rhombus(x, y, 1, elevation), plate, '#3d4450aa');

    // 十字接缝（格子内部，不画边界——边界由上面的 stroke 负责）
    const seam = dark ? '#5a626e' : '#666e7b';
    strokeLine(ctx, pt(0.5, 0.06), pt(0.5, 0.94), seam, 0.7);
    strokeLine(ctx, pt(0.06, 0.5), pt(0.94, 0.5), seam, 0.7);

    // 高光：左上那两段缝提亮，做"灯从上方打下来"的错觉
    if (!dark) {
      strokeLine(ctx, pt(0.5, 0.06), pt(0.5, 0.5), '#98a2b0', 0.6);
      strokeLine(ctx, pt(0.06, 0.5), pt(0.5, 0.5), '#98a2b0', 0.6);
    }

    // 铆钉：每块小板一个
    if (!dark) {
      for (const [u, v] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]] as const) {
        const [rx, ry] = pt(u, v);
        ctx.beginPath();
        ctx.arc(rx, ry, 0.85, 0, Math.PI * 2);
        ctx.fillStyle = '#5b636f';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(rx - 0.2, ry - 0.25, 0.42, 0, Math.PI * 2);
        ctx.fillStyle = '#a9b3c0';
        ctx.fill();
      }
    }

    /*
     * 边缘警示条：哪一边挨着虚空，就在那一边画黄黑斜条。
     * 只用 4 个方向（n / w / s / e），每个方向单独判。
     */
    const isVoid = (nx: number, ny: number): boolean => {
      const t = at(state, x + nx, y + ny);
      return t === 'void' || t === undefined;
    };
    const sides: Array<['n' | 'w' | 's' | 'e', number, number, number, number, number, number]> = [
      ['n', 0, 0, 1, 0, 0, -1],
      ['w', 0, 0, 0, 1, -1, 0],
      ['s', 0, 1, 1, 1, 0, 1],
      ['e', 1, 0, 1, 1, 1, 0],
    ];
    for (const [side, au, av, bu, bv, nx, ny] of sides) {
      if (!isVoid(nx, ny)) continue;
      const t = 0.10; // 警示条宽度（占一格的比例）
      const insetU = side === 'w' ? t : side === 'e' ? -t : 0;
      const insetV = side === 'n' ? t : side === 's' ? -t : 0;
      polygon(
        ctx,
        [pt(au, av), pt(bu, bv), pt(bu + insetU, bv + insetV), pt(au + insetU, av + insetV)],
        dark ? '#3a3630' : '#2f2c26',
      );
      // 3 段黄块，中间留黑，形成斜条
      const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
      for (let k = 0; k < 3; k += 1) {
        const k0 = (k + 0.15) / 3;
        const k1 = (k + 0.55) / 3;
        const a0 = [lerp(au, bu, k0), lerp(av, bv, k0)] as const;
        const a1 = [lerp(au, bu, k1), lerp(av, bv, k1)] as const;
        polygon(
          ctx,
          [pt(a0[0], a0[1]), pt(a1[0], a1[1]), pt(a1[0] + insetU, a1[1] + insetV), pt(a0[0] + insetU, a0[1] + insetV)],
          dark ? '#6b5b28' : '#c9a520',
        );
      }
    }
  }

  /**
   * 虚空建模（2026-12-02，第 4 步）。
   *
   * 什么都不画是**错的**：那格完全透明的话，站看起来像"纸片贴在黑背景上"，
   * 没有"浮着"的感觉。
   *
   * 给一层极暗的底 + 稀疏星点：
   *   · 底色比页面背景更黑一点，形成"站下面还有一层空间"的深度；
   *   · 星点很淡很稀（每格约 15% 有），多了会变成星空壁纸，抢注意力。
   *
   * 高度现在是 -4（用户调过），甲板是 2 —— 那 6 的落差就是"站的厚度"。
   */
  function paintVoidArt(ctx: CanvasRenderingContext2D, x: number, y: number, elevation: number): void {
    const pt = (u: number, v: number, dz = 0): Point => project(x + u, y + v, elevation + dz);
    polygon(ctx, rhombus(x, y, 1, elevation), '#0b0e12', '#161b21aa');

    const hh = tileHash(x, y, 53);
    if ((hh % 100) < 15) {
      const u = 0.15 + ((hh >>> 6) % 70) * 0.01;
      const v = 0.15 + ((hh >>> 12) % 70) * 0.01;
      const [sx, sy] = pt(u, v);
      ctx.beginPath();
      ctx.arc(sx, sy, 0.55, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(190, 205, 225, 0.55)';
      ctx.fill();
    }
  }

  // 全览拖动时，把等高、同色的连续平原合成条带，格线仍按相机投影。
  // 靠水的立面、雾墙和其他地形保留原先的遮挡顺序，逐格命中和战术层不变。
  function paintPlainRuns(
    ctx: CanvasRenderingContext2D, state: GameState, visible: ReadonlySet<number>, tint: BoardUi['boardView'],
  ): Uint8Array {
    const { w, h, tiles } = state;
    const flat = new Uint8Array(w * h);
    const gridLines = new Path2D();
    const segment = (a: Point, b: Point) => {
      gridLines.moveTo(...a);
      gridLines.lineTo(...b);
    };
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        if (tiles[i]?.terrain !== 'plain' || (state.fog && !visible.has(i)) ||
            tiles[i - 1]?.terrain !== 'plain' || tiles[i + 1]?.terrain !== 'plain' ||
            tiles[i - w]?.terrain !== 'plain' || tiles[i + w]?.terrain !== 'plain') continue;
        flat[i] = 1;
      }
      for (let x = 1; x < w - 1;) {
        const i = y * w + x;
        if (!flat[i]) { x++; continue; }
        const color = tint?.get(i);
        const start = x;
        while (flat[y * w + x] && tint?.get(y * w + x) === color) x++;
        const top = [project(start, y), project(x, y), project(x, y + 1), project(start, y + 1)];
        polygon(ctx, top, '#dce4c7');
        if (color) polygon(ctx, top, color);
        segment(top[0]!, top[1]!);
        segment(top[3]!, top[2]!);
        for (let k = start; k <= x; k++) segment(project(k, y), project(k, y + 1));
      }
    }
    ctx.strokeStyle = '#34422a36';
    ctx.lineWidth = 1;
    ctx.stroke(gridLines);
    return flat;
  }

  /**
   * 平原建模（《陷阵之志》微缩沙盘风格 · 多样化草甸细节）：
   * 干净透气的主色调草甸底板 + 柔和浅草/三叶草斑块 + 6 种不同形态的低矮草甸图案
   * （高低伴生双草簇、微风斜拂长草、野花草簇、趴地苔草丛、青苔卧石伴生草、双叶幼芽）。
   * 严格控制草簇高度（2.8~4.6px），在丰富视觉细节的同时绝不遮挡棋子。
   */
  function paintPlainArt(
    ctx: CanvasRenderingContext2D, x: number, y: number, elevation: number, state: GameState, surface?: TerrainSurface,
  ): void {
    const h = tileHash(x, y, 11);
    const pt = (u: number, v: number, dz = 0): Point => terrainArtPoint(x, y, elevation, surface, u, v, dz);
    const tonePalette = ['#dce4c7', '#d9e2c3', '#dfe7cb'] as const;
    const baseTone = tonePalette[(x * 3 + y * 5 + (h & 1)) % 3]!;
    paintTerrainTop(ctx, x, y, elevation, baseTone, '#34422a22', surface);
    // 快速转动时省去草斑和边缘细线，地形、坡面、迷雾与命中面仍按真实角度投影。
    if (orbitSymbols) return;
    const seams = boardSeams[y * grid.w + x];
    if (seams) {
      if (!surface) paintSeamBand(ctx, x, y, elevation, seams, 'slope', 0.20, '#b99a584f');
      paintSeamBand(ctx, x, y, elevation, seams, 'woods', 0.16, '#91a6683d', false, surface);
      paintSeamBand(ctx, x, y, elevation, seams, 'bank', 0.15, '#85895238', false, surface);
    }

    // 临水或临低谷的西北/东北岸缘亮边
    if (!surface && heightAt(state, x - 1, y) < elevation) {
      strokeLine(ctx, pt(0, 1, 0), pt(0, 0, 0), '#ebf2d8', 1.1);
    }
    if (!surface && heightAt(state, x, y - 1) < elevation) {
      strokeLine(ctx, pt(0, 0, 0), pt(1, 0, 0), '#e7efd3', 1.0);
    }

    // 约 36% 的地块带贴地草皮微斑块，保持开阔草甸的柔和肌理
    if ((h % 11) < 4) {
      const cu = 0.32 + ((h >>> 4) % 32) * 0.01;
      const cv = 0.32 + ((h >>> 9) % 32) * 0.01;
      const r = 0.16 + ((h >>> 14) % 8) * 0.01;
      polygon(ctx, [
        pt(cu - r, cv, 0),
        pt(cu, cv - r, 0),
        pt(cu + r, cv, 0),
        pt(cu, cv + r, 0),
      ], (h & 4) ? '#d1dcb8' : '#e4ebd0');
      if ((h % 11) === 1) {
        const cu2 = Math.min(0.76, cu + 0.16);
        const cv2 = Math.min(0.76, cv + 0.12);
        const r2 = r * 0.65;
        polygon(ctx, [
          pt(cu2 - r2, cv2, 0),
          pt(cu2, cv2 - r2, 0),
          pt(cu2 + r2, cv2, 0),
          pt(cu2, cv2 + r2, 0),
        ], '#c9d6ae');
      }
    }

    // 疏朗分散的 6 种草甸图案：小图约 28%，大图（≥24 格）约 20%，留出充足透气草地留白
    const bigMap = grid.w >= 24 || grid.h >= 24;
    const meadowWave = 0.5 + 0.5 * Math.sin(x * 0.45 + y * 0.35 + Math.cos(x * 0.28 - y * 0.48));
    const threshold = (bigMap ? 14 : 22) + Math.round(meadowWave * 12);
    if ((h % 100) >= threshold) return;

    const tuftMod = (h >>> 7) % 6;
    const u = 0.28 + ((h >>> 6) % 40) * 0.01;
    const v = 0.30 + ((h >>> 11) % 38) * 0.01;
    const [cx, cy] = pt(u, v, 0);

    if (tuftMod === 0) {
      // 图案 A：高低双簇伴生草（主三叶草簇 + 侧旁小幼簇）
      polygon(ctx, [
        [cx - 3.8, cy + 0.6],
        [cx + 0.4, cy - 0.8],
        [cx + 5.8, cy + 1.2],
        [cx + 1.2, cy + 2.2],
      ], '#a6b78a88');
      // 主簇
      polygon(ctx, [[cx - 1.3, cy + 0.8], [cx - 0.4, cy - 4.5], [cx + 0.5, cy + 0.9]], '#90a86c');
      polygon(ctx, [[cx - 0.4, cy - 4.5], [cx + 0.9, cy + 0.8], [cx + 0.1, cy + 0.9]], '#6d844e');
      polygon(ctx, [[cx - 3.4, cy + 0.7], [cx - 2.4, cy - 3.0], [cx - 1.0, cy + 0.8]], '#a1b87c');
      polygon(ctx, [[cx + 0.5, cy + 0.8], [cx + 2.6, cy - 3.3], [cx + 3.3, cy + 0.7]], '#677e49');
      // 伴生副簇
      const sx = cx + 4.2;
      const sy = cy + 1.3;
      polygon(ctx, [[sx - 1.4, sy + 0.4], [sx - 0.6, sy - 2.6], [sx + 0.3, sy + 0.5]], '#9cb477');
      polygon(ctx, [[sx + 0.1, sy + 0.5], [sx + 1.5, sy - 2.2], [sx + 2.1, sy + 0.4]], '#728952');
    } else if (tuftMod === 1) {
      // 图案 B：微风斜拂长草簇（四叶顺风斜倾，富有动态韵律）
      polygon(ctx, [
        [cx - 3.6, cy + 0.7],
        [cx + 1.0, cy - 0.7],
        [cx + 5.2, cy + 0.8],
        [cx + 0.6, cy + 1.9],
      ], '#a4b58888');
      polygon(ctx, [[cx - 3.2, cy + 0.7], [cx - 1.1, cy - 3.2], [cx - 1.4, cy + 0.8]], '#a3ba7e');
      polygon(ctx, [[cx - 1.5, cy + 0.8], [cx + 1.1, cy - 4.4], [cx + 0.2, cy + 0.9]], '#8fa76b');
      polygon(ctx, [[cx + 1.1, cy - 4.4], [cx + 1.6, cy - 3.8], [cx + 0.5, cy + 0.9]], '#6d844e');
      polygon(ctx, [[cx + 0.3, cy + 0.8], [cx + 3.1, cy - 3.6], [cx + 2.1, cy + 0.8]], '#7b9358');
      polygon(ctx, [[cx + 1.9, cy + 0.7], [cx + 4.6, cy - 2.5], [cx + 3.8, cy + 0.7]], '#647b46');
    } else if (tuftMod === 2) {
      // 图案 C：草甸野花簇（阔叶草座 + 两三朵奶油黄小雏菊点缀）
      polygon(ctx, [
        [cx - 3.8, cy + 0.6],
        [cx + 0.2, cy - 0.9],
        [cx + 4.2, cy + 0.7],
        [cx + 0.2, cy + 1.9],
      ], '#a3b48788');
      polygon(ctx, [[cx - 3.4, cy + 0.7], [cx - 2.3, cy - 2.8], [cx - 0.8, cy + 0.8]], '#96ae72');
      polygon(ctx, [[cx - 1.1, cy + 0.8], [cx - 0.1, cy - 4.0], [cx + 1.0, cy + 0.8]], '#829a5e');
      polygon(ctx, [[cx + 0.7, cy + 0.8], [cx + 2.8, cy - 2.9], [cx + 3.5, cy + 0.7]], '#677e49');
      // 野花花蕾（柔和暖白与鹅黄，不刺眼）
      polygon(ctx, [[cx - 2.2, cy - 2.9], [cx - 1.4, cy - 3.7], [cx - 0.6, cy - 2.9], [cx - 1.4, cy - 2.1]], '#f6eed5');
      polygon(ctx, [[cx + 1.4, cy - 2.4], [cx + 2.1, cy - 3.1], [cx + 2.8, cy - 2.4], [cx + 2.1, cy - 1.7]], '#ebd48e');
    } else if (tuftMod === 3) {
      // 图案 D：低矮趴地苔草团（饱满的多面体小草垫 + 侧叶）
      polygon(ctx, [
        [cx - 4.2, cy + 0.7],
        [cx + 0.2, cy - 1.0],
        [cx + 4.6, cy + 0.8],
        [cx + 0.3, cy + 2.0],
      ], '#a1b28588');
      // 左侧迎光草团面
      polygon(ctx, [
        [cx - 3.6, cy + 0.6],
        [cx - 2.2, cy - 2.3],
        [cx + 0.2, cy - 2.9],
        [cx + 0.3, cy + 1.1],
      ], '#9bb277');
      // 右侧背光草团面
      polygon(ctx, [
        [cx + 0.2, cy - 2.9],
        [cx + 2.6, cy - 2.0],
        [cx + 3.8, cy + 0.6],
        [cx + 0.3, cy + 1.1],
      ], '#6c834d');
      // 顶部抽出的细草尖
      polygon(ctx, [[cx - 0.8, cy - 2.2], [cx - 0.1, cy - 4.3], [cx + 0.6, cy - 2.1]], '#88a064');
    } else if (tuftMod === 4) {
      // 图案 E：青苔卧石伴生草（三面立体田间石 + 石畔新芽）
      const [sx, sy] = pt(u, v, 0);
      polygon(ctx, [[sx - 3.2, sy + 0.5], [sx - 1.2, sy - 1.8], [sx + 0.8, sy - 1.4], [sx + 0.2, sy + 1.0]], '#cfd5bd');
      polygon(ctx, [[sx + 0.8, sy - 1.4], [sx + 2.8, sy + 0.2], [sx + 0.2, sy + 1.0]], '#9aa387');
      // 石旁伴生双叶草
      polygon(ctx, [[sx + 1.2, sy + 0.8], [sx + 2.2, sy - 2.8], [sx + 2.9, sy + 0.8]], '#94ac70');
      polygon(ctx, [[sx + 2.5, sy + 0.8], [sx + 4.1, sy - 2.1], [sx + 4.5, sy + 0.7]], '#6c834d');
    } else {
      // 图案 F：疏朗对生双幼芽（相隔少许的两株V字嫩草，丰富轻盈层次）
      polygon(ctx, [[cx - 2.8, cy + 0.5], [cx - 3.6, cy - 2.2], [cx - 1.8, cy + 0.6]], '#9cb378');
      polygon(ctx, [[cx - 2.0, cy + 0.6], [cx - 0.8, cy - 2.5], [cx - 1.1, cy + 0.6]], '#728952');
      const bx = cx + 3.4;
      const by = cy - 1.1;
      polygon(ctx, [[bx - 1.2, by + 0.5], [bx - 1.8, by - 2.0], [bx - 0.3, by + 0.6]], '#9eb57a');
      polygon(ctx, [[bx - 0.5, by + 0.6], [bx + 0.7, by - 2.1], [bx + 0.3, by + 0.6]], '#738a53');
    }
  }

  /**
   * 丘陵高地灌木丛模型（《陷阵之志》式低多边形双球冠灌木）：
   * 采用与暖金丘陵协调的灰黄旱地灌木三色阶块面，包含落地暖影、主灌木冠与伴生副灌木球，
   * 高度介于平原小草与森林乔木之间（约 5~6.5px），一眼可辨是丘陵矮灌木而非森林松树。
   */
  /**
   * 高地灌木（五面体块面）。
   *
   * `tone` 是**配色档**（2026-12-02 加）：
   *   · 缺省 `'grass'` —— 地球的暖黄土色灌木；
   *   · `'rock'` —— 月面上的**碎石堆**：形状一模一样，只把颜色换成月岩灰。
   *
   * 为什么参数化而不是另写一份：环形山要"抄丘陵的形状"（用户定），
   * 复制一遍代码以后两边就分叉了——改一处会忘另一处。
   */
  function drawHighlandShrub(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    scale = 1,
    variant = 0,
    tone: 'grass' | 'rock' = 'grass',
  ): void {
    const s = scale;
    const rock = tone === 'rock';
    const C = {
      shadow: rock ? '#4a463e44' : '#7a5f3644',
      back1: rock ? '#a8a49a' : '#a8a378',
      back2: rock ? '#75716a' : '#757153',
      trunk: rock ? '#5c584f' : '#6e5a3e',
      lit: rock ? '#c4c0b6' : '#b5ae80',
      mid: rock ? '#9b978d' : '#98936a',
      top: rock ? '#b0aca2' : '#a39e72',
      dark: rock ? '#6d6961' : '#6d6a4d',
      edge: rock ? '#d8d4ca99' : '#cac49b99',
    };
    // 1. 贴地投影
    ctx.fillStyle = C.shadow;
    ctx.beginPath();
    ctx.ellipse(cx + 1.0 * s, cy + 0.8 * s, 5.2 * s, 2.3 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // 2. 后侧或侧翼伴生小灌木球（先画后层）
    const sideDir = (variant & 1) === 0 ? 1 : -1;
    const sx = cx + sideDir * 3.1 * s;
    const sy = cy + 0.4 * s;
    polygon(ctx, [
      [sx - 2.6 * s, sy + 0.4 * s],
      [sx - 1.7 * s, sy - 2.6 * s],
      [sx + 0.2 * s, sy - 3.3 * s],
      [sx + 0.3 * s, sy + 0.9 * s],
    ], C.back1);
    polygon(ctx, [
      [sx + 0.2 * s, sy - 3.3 * s],
      [sx + 2.1 * s, sy - 2.3 * s],
      [sx + 2.8 * s, sy + 0.4 * s],
      [sx + 0.3 * s, sy + 0.9 * s],
    ], C.back2);

    // 3. 主灌木冠（五面体块面：西北亮冠 + 顶面灰黄过渡 + 西南中调面 + 东南暗部 + 根部小枝干）
    polygon(ctx, [
      [cx - 0.7 * s, cy + 1.1 * s],
      [cx - 0.4 * s, cy - 0.8 * s],
      [cx + 0.6 * s, cy - 0.8 * s],
      [cx + 0.7 * s, cy + 1.1 * s],
    ], C.trunk);
    // 迎光左上冠面
    polygon(ctx, [
      [cx - 3.8 * s, cy + 0.3 * s],
      [cx - 2.7 * s, cy - 3.5 * s],
      [cx - 0.2 * s, cy - 4.9 * s],
      [cx - 0.4 * s, cy - 1.2 * s],
    ], C.lit);
    // 正前左中调受光面
    polygon(ctx, [
      [cx - 3.8 * s, cy + 0.3 * s],
      [cx - 0.4 * s, cy - 1.2 * s],
      [cx + 0.2 * s, cy + 1.0 * s],
      [cx - 2.1 * s, cy + 0.9 * s],
    ], C.mid);
    // 顶部与右前过渡冠面
    polygon(ctx, [
      [cx - 0.2 * s, cy - 4.9 * s],
      [cx + 2.2 * s, cy - 3.8 * s],
      [cx + 1.1 * s, cy - 1.0 * s],
      [cx - 0.4 * s, cy - 1.2 * s],
    ], C.top);
    // 东南背光暗面
    polygon(ctx, [
      [cx + 2.2 * s, cy - 3.8 * s],
      [cx + 3.7 * s, cy + 0.2 * s],
      [cx + 2.1 * s, cy + 0.9 * s],
      [cx + 0.2 * s, cy + 1.0 * s],
      [cx + 1.1 * s, cy - 1.0 * s],
    ], C.dark);

    // 冠顶微亮折棱
    strokeLine(ctx, [cx - 2.7 * s, cy - 3.5 * s], [cx - 0.2 * s, cy - 4.9 * s], C.edge, 0.75);
  }

  function paintHillContours(
    ctx: CanvasRenderingContext2D, vertices: readonly HillVertex[], elevation: number, fill: string,
  ): void {
    const sunward = fill === HILL_RAMP_TONES[5] || fill === HILL_RAMP_TONES[6];
    // Across the slope the edge stays level at the crest or foot. Edges running down the slope stay unmarked.
    for (let i = 0; i < vertices.length; i++) {
      const a = vertices[i]!;
      const b = vertices[(i + 1) % vertices.length]!;
      if (a.z !== b.z) continue;
      if (a.z === elevation) {
        strokeLine(ctx, a.point, b.point, sunward ? '#f2dfb3' : '#ad905b92', sunward ? 1.15 : 0.85);
      } else {
        strokeLine(ctx, a.point, b.point, '#826f4c88', 1.2);
      }
    }
  }

  /**
   * 丘陵建模（《陷阵之志》连绵高地台原、缓坡山脊与高地灌木点缀）：
   * 顶面保持开阔连贯的暖金砂岩台原 + 迎光外沿亮脊线，
   * 内腹自然交织布置低反差缓坡山脊、立体高地矮灌木丛与旱地草石，富有生机且不挡棋子。
   */
  function paintHillArt(
    ctx: CanvasRenderingContext2D, x: number, y: number, elevation: number, state: GameState,
    mesh?: HillProjection, surface?: TerrainSurface,
  ): void {
    const h = tileHash(x, y, 23);
    const inset = mesh ? HILL_SLOPE_INSET : 0;
    const span = 1 - 2 * inset;
    const pt = (u: number, v: number, dz = 0): Point => terrainArtPoint(x, y, elevation, surface, inset + u * span, inset + v * span, dz);

    // 1. 连贯的高地台面底色（极柔和的跨格暖色过渡 + 淡雅战术格线）
    if (mesh) {
      for (const { vertices, points, fill } of mesh.patches) {
        polygon(ctx, points, fill, fill, 0.45);
        if (fill !== HILL_FLAT_TONE) paintHillContours(ctx, vertices, elevation, fill);
      }
      ctx.beginPath();
      ctx.moveTo(...mesh.rim[0]!);
      for (const p of mesh.rim.slice(1)) ctx.lineTo(...p);
      ctx.closePath();
      ctx.strokeStyle = '#6d56321c';
      ctx.lineWidth = 0.8;
      ctx.stroke();
    } else {
      const wave = Math.sin(x * 0.7 + y * 0.5) + Math.cos(x * 0.4 - y * 0.6);
      const baseFill = wave > 0.55 ? '#dac494' : wave < -0.55 ? '#d3bd8c' : '#d6c08f';
      paintTerrainTop(ctx, x, y, elevation, baseFill, '#6d56321c', surface);
    }

    if (orbitSymbols) return;
    // 2. 高地外缘迎光亮脊线（仅在西北/东北临低地的外沿提亮 1px 棱线，绝不切割台面内部）
    if (!mesh && !surface && heightAt(state, x - 1, y) < elevation) {
      strokeLine(ctx, pt(0, 1, 0), pt(0, 0, 0), '#eee1bf', 1.25);
    }
    if (!mesh && !surface && heightAt(state, x, y - 1) < elevation) {
      strokeLine(ctx, pt(0, 0, 0), pt(1, 0, 0), '#e9dab5', 1.15);
    }

    // 若该格是城市地基，则保持台面平整
    if (state.cities.some((c) => x >= c.x && x < c.x + c.size && y >= c.y && y < c.y + c.size)) {
      return;
    }

    // 3. 丘陵台面内腹：缓坡山脊、高地灌木丛、坡脚伴生灌木与旱草簇有机组合
    const mode = h % 7;
    if (mode === 0 || mode === 1) {
      // 舒展的低反差缓坡山脊
      const shiftU = mode === 0 ? -0.03 : 0.04;
      const shiftV = mode === 0 ? 0.02 : -0.03;
      const w = pt(0.14 + shiftU, 0.58 + shiftV, 0);
      const nw = pt(0.28 + shiftU, 0.24 + shiftV, 0);
      const n = pt(0.64 + shiftU, 0.16 + shiftV, 0);
      const e = pt(0.86 + shiftU, 0.44 + shiftV, 0);
      const s = pt(0.52 + shiftU, 0.82 + shiftV, 0);
      const c1 = pt(0.38 + shiftU, 0.50 + shiftV, 2.4);
      const c2 = pt(0.58 + shiftU, 0.36 + shiftV, 2.6);
      polygon(ctx, [w, nw, c2, c1], '#e6d5ab');
      polygon(ctx, [nw, n, c2], '#e0cda1');
      polygon(ctx, [w, c1, s], '#cfb786');
      polygon(ctx, [c1, c2, e, s], '#c2a775');
      polygon(ctx, [n, e, c2], '#bc9f6e');
      strokeLine(ctx, c1, c2, '#efe2bf', 0.9);

      // 约一半的山脊坡脚点缀一丛伴生矮灌木
      if (mode === 1) {
        const [bx, by] = pt(0.68, 0.64, 0.4);
        drawHighlandShrub(ctx, bx, by, 0.84, h >>> 4);
      }
    } else if (mode === 2 || mode === 3) {
      // 丘陵高地灌木丛（或双灌木错落组合）
      const su = 0.34 + ((h >>> 4) % 30) * 0.01;
      const sv = 0.36 + ((h >>> 9) % 28) * 0.01;
      const [bx, by] = pt(su, sv, 0);
      drawHighlandShrub(ctx, bx, by, mode === 2 ? 0.98 : 0.90, h >>> 3);
      if (mode === 3 && (h & 8)) {
        // 灌木旁伴生一小块砂岩或旱草芽
        const rx = bx - 5.2;
        const ry = by + 1.8;
        polygon(ctx, [[rx - 2.2, ry + 0.4], [rx - 0.6, ry - 1.4], [rx + 0.6, ry + 0.7]], '#e5d4aa');
        polygon(ctx, [[rx - 0.6, ry - 1.4], [rx + 2.0, ry - 0.1], [rx + 0.6, ry + 0.7]], '#b29664');
      }
    } else if (mode === 4) {
      // 稀疏的高地旱草簇与小砂石
      const [gx, gy] = pt(0.34 + (h % 29) * 0.01, 0.38 + ((h >>> 5) % 27) * 0.01, 0);
      polygon(ctx, [[gx - 2.5, gy + 0.5], [gx - 1.2, gy - 2.8], [gx + 0.1, gy + 0.6]], '#a9a379');
      polygon(ctx, [[gx - 0.1, gy + 0.6], [gx + 1.5, gy - 2.4], [gx + 2.3, gy + 0.5]], '#87835f');
    }
  }

  /**
   * 台地建模（《陷阵之志》高耸石灰岩平顶台原）：
   * 对应地形高差 +2 层，比暖金丘陵更明亮干燥偏灰白石质、比青灰高山更平坦开阔；
   * 顶面刻画干裂风化石板肌理、迎光暖白亮沿与低矮平顶石灰岩盖石，绝不遮挡棋子。
   */
  function paintPlateauArt(
    ctx: CanvasRenderingContext2D, x: number, y: number, elevation: number, state: GameState, surface?: TerrainSurface,
  ): void {
    const h = tileHash(x, y, 37);
    const pt = (u: number, v: number, dz = 0): Point => terrainArtPoint(x, y, elevation, surface, u, v, dz);

    // 1. 开阔明亮的干灰米白石灰岩台面底色（跨格柔和变化）
    const wave = Math.sin(x * 0.62 + y * 0.48) + Math.cos(x * 0.35 - y * 0.52);
    const baseFill = wave > 0.55 ? '#e3dfd0' : wave < -0.55 ? '#d7d2be' : '#ddd9c5';
    paintTerrainTop(ctx, x, y, elevation, baseFill, '#645f4f22', surface);

    // 2. 高台迎光外沿亮白崖棱（西北/东北临低地时格外醒目，凸显 +2 层制高点平顶感）
    const dropW = !surface && heightAt(state, x - 1, y) < elevation;
    const dropN = !surface && heightAt(state, x, y - 1) < elevation;
    const dropE = !surface && heightAt(state, x + 1, y) < elevation;
    const dropS = !surface && heightAt(state, x, y + 1) < elevation;
    if (dropW) {
      strokeLine(ctx, pt(0, 1, 0), pt(0, 0, 0), '#f5f2e6', 1.45);
      strokeLine(ctx, pt(0.06, 0.94, 0), pt(0.06, 0.06, 0), '#b9b49f66', 0.75);
    }
    if (dropN) {
      strokeLine(ctx, pt(0, 0, 0), pt(1, 0, 0), '#f0ede0', 1.35);
      strokeLine(ctx, pt(0.06, 0.06, 0), pt(0.94, 0.06, 0), '#b5b09b66', 0.75);
    }
    if (dropE) {
      strokeLine(ctx, pt(0.96, 0.06, 0), pt(0.96, 0.94, 0), '#7d786666', 0.85);
    }
    if (dropS) {
      strokeLine(ctx, pt(0.06, 0.96, 0), pt(0.94, 0.96, 0), '#87826f66', 0.85);
    }

    if (state.cities.some((c) => x >= c.x && x < c.x + c.size && y >= c.y && y < c.y + c.size)) {
      return;
    }

    // 3. 贴地风化石板拼块与干裂岩纹（还原 台地的多边形灰白石板质感）
    if ((h % 9) < 5) {
      const cu = 0.28 + ((h >>> 4) % 36) * 0.01;
      const cv = 0.28 + ((h >>> 9) % 36) * 0.01;
      const r = 0.17 + ((h >>> 14) % 8) * 0.01;
      polygon(ctx, [
        pt(cu - r * 1.05, cv - r * 0.15, 0),
        pt(cu - r * 0.25, cv - r * 0.95, 0),
        pt(cu + r * 0.90, cv - r * 0.30, 0),
        pt(cu + r * 0.75, cv + r * 0.65, 0),
        pt(cu - r * 0.40, cv + r * 0.85, 0),
      ], (h & 4) ? '#e8e5d6' : '#d1ccb7', '#8f8a7738', 0.65);
    }

    // 4. 台地细节：低矮平顶石灰岩盖石、裂纹石台、稀疏灰白旱草
    const mode = h % 8;
    if (mode === 0 || mode === 1) {
      // 平顶圆角石灰岩盖石（呼应 台地的浅灰白台石，高度仅 ~2.6px）
      const su = 0.34 + ((h >>> 4) % 30) * 0.01;
      const sv = 0.34 + ((h >>> 9) % 28) * 0.01;
      const [rx, ry] = pt(su, sv, 0);
      const s = mode === 0 ? 1.05 : 0.84;
      // 柔和贴地暖灰影
      ctx.fillStyle = '#736e5d38';
      ctx.beginPath();
      ctx.ellipse(rx + 1.0 * s, ry + 0.9 * s, 5.2 * s, 2.3 * s, 0, 0, Math.PI * 2);
      ctx.fill();
      // 石座背光东/南侧面
      polygon(ctx, [
        [rx - 3.6 * s, ry + 0.4 * s],
        [rx - 2.6 * s, ry - 1.5 * s],
        [rx + 0.6 * s, ry - 1.1 * s],
        [rx + 0.4 * s, ry + 1.4 * s],
      ], '#b7b29f');
      polygon(ctx, [
        [rx + 0.6 * s, ry - 1.1 * s],
        [rx + 3.5 * s, ry - 1.6 * s],
        [rx + 4.1 * s, ry + 0.4 * s],
        [rx + 0.4 * s, ry + 1.4 * s],
      ], '#8c8878');
      // 迎光平坦石顶面
      polygon(ctx, [
        [rx - 3.0 * s, ry - 1.4 * s],
        [rx - 0.5 * s, ry - 2.7 * s],
        [rx + 3.3 * s, ry - 1.7 * s],
        [rx + 0.5 * s, ry - 0.5 * s],
      ], '#ebe8da', '#7c776755', 0.55);
      // 伴生一小块扁碎石
      if (mode === 0) {
        const bx = rx + 4.4;
        const by = ry + 1.2;
        polygon(ctx, [[bx - 1.8, by + 0.3], [bx - 0.3, by - 1.0], [bx + 1.6, by - 0.2], [bx + 0.3, by + 0.8]], '#e2dfd0');
        polygon(ctx, [[bx + 1.6, by - 0.2], [bx + 2.0, by + 0.6], [bx + 0.3, by + 0.8]], '#959180');
      }
    } else if (mode === 2) {
      // 干爽风化岩阶裂隙 + 细浅草芽
      const p0 = pt(0.20, 0.66, 0);
      const p1 = pt(0.46, 0.52, 0);
      const p2 = pt(0.74, 0.38, 0);
      strokeLine(ctx, p0, p1, '#85806e66', 0.9);
      strokeLine(ctx, p1, p2, '#85806e55', 0.85);
      strokeLine(ctx, [p0[0], p0[1] - 0.8], [p1[0], p1[1] - 0.8], '#f3f0e388', 0.7);
      const [gx, gy] = pt(0.50, 0.48, 0);
      polygon(ctx, [[gx - 1.8, gy + 0.4], [gx - 0.9, gy - 2.1], [gx + 0.1, gy + 0.5]], '#b6b394');
      polygon(ctx, [[gx, gy + 0.5], [gx + 1.2, gy - 1.8], [gx + 1.9, gy + 0.4]], '#918e73');
    } else if (mode === 3) {
      // 零星灰白旱地小草丛（比丘陵灌木更低矮清瘦）
      const [gx, gy] = pt(0.36 + (h % 28) * 0.01, 0.36 + ((h >>> 5) % 26) * 0.01, 0);
      polygon(ctx, [[gx - 2.4, gy + 0.5], [gx - 1.3, gy - 2.4], [gx - 0.1, gy + 0.5]], '#b9b698');
      polygon(ctx, [[gx - 0.3, gy + 0.5], [gx + 0.6, gy - 2.9], [gx + 1.2, gy + 0.5]], '#a29f82');
      polygon(ctx, [[gx + 0.9, gy + 0.5], [gx + 2.3, gy - 2.0], [gx + 2.7, gy + 0.4]], '#878469');
    }
  }

  /**
   * 谷地建模（《陷阵之志》下陷湿润河谷凹地）：
   * 对应地形高差 -1 层，比平原低沉且冷润；
   * 当西北/东北紧邻更高地块时在谷底投下柔和内壁阴影、东南/西南带微亮坡沿，立体呈现“陷下去”的凹谷感；
   * 谷底绘制顺谷延展的柔和浅沙冲积带与湿润溪石/细苔草，与沼泽的不规则积水塘明确区分。
   */
  function paintValleyArt(
    ctx: CanvasRenderingContext2D, x: number, y: number, elevation: number, state: GameState, surface?: TerrainSurface,
  ): void {
    const h = tileHash(x, y, 43);
    const pt = (u: number, v: number, dz = 0): Point => terrainArtPoint(x, y, elevation, surface, u, v, dz);

    // 1. 略偏冷润隐蔽的青灰绿凹谷底板
    const wave = Math.sin(x * 0.52 + y * 0.61) + Math.cos(x * 0.38 - y * 0.44);
    const baseFill = wave > 0.5 ? '#c4d1aa' : wave < -0.5 ? '#b9c69e' : '#bfcca4';
    paintTerrainTop(ctx, x, y, elevation, baseFill, '#48583e24', surface);

    // 2. 顺谷走向的冲积浅沙/细砾丝带（呼应 谷地的流动条带，与沼泽块状水洼截然不同）
    const ribbonShift = ((x + y) % 3 - 1) * 0.06;
    const drawRibbon = (vCenter: number, halfW: number, col: string): void => {
      const v0 = Math.max(0.06, Math.min(0.92, vCenter + ribbonShift));
      const v1 = Math.max(0.06, Math.min(0.92, vCenter - ribbonShift * 0.6));
      polygon(ctx, [
        pt(0.05, Math.max(0.04, v0 - halfW), 0),
        pt(0.52, Math.max(0.04, (v0 + v1) * 0.5 - halfW * 1.15), 0),
        pt(0.95, Math.max(0.04, v1 - halfW * 0.85), 0),
        pt(0.95, Math.min(0.96, v1 + halfW * 0.85), 0),
        pt(0.52, Math.min(0.96, (v0 + v1) * 0.5 + halfW * 1.15), 0),
        pt(0.05, Math.min(0.96, v0 + halfW), 0),
      ], col);
    };
    if ((h % 5) < 4) {
      drawRibbon(0.32 + ((h >>> 4) % 18) * 0.01, 0.075, '#aebba088');
    }
    if ((h % 7) < 3) {
      drawRibbon(0.68 + ((h >>> 8) % 14) * 0.01, 0.06, '#a3b39a77');
    }

    // 3. 凹谷内壁光影：西北/东北若高于谷地则落柔和背光内影，东南/西南若高于谷地则留细微迎光坡沿
    if (!surface && heightAt(state, x - 1, y) > elevation) {
      polygon(ctx, [pt(0, 0, 0), pt(0.22, 0, 0), pt(0.22, 1, 0), pt(0, 1, 0)], 'rgba(48,62,46,0.22)');
      strokeLine(ctx, pt(0, 0, 0), pt(0, 1, 0), 'rgba(38,50,37,0.34)', 1.1);
    }
    if (!surface && heightAt(state, x, y - 1) > elevation) {
      polygon(ctx, [pt(0, 0, 0), pt(1, 0, 0), pt(1, 0.22, 0), pt(0, 0.22, 0)], 'rgba(48,62,46,0.17)');
      strokeLine(ctx, pt(0, 0, 0), pt(1, 0, 0), 'rgba(38,50,37,0.28)', 1.0);
    }
    if (!surface && heightAt(state, x + 1, y) > elevation) {
      strokeLine(ctx, pt(0.97, 0.04, 0), pt(0.97, 0.96, 0), 'rgba(232,240,214,0.38)', 1.1);
    }
    if (!surface && heightAt(state, x, y + 1) > elevation) {
      strokeLine(ctx, pt(0.04, 0.97, 0), pt(0.96, 0.97, 0), 'rgba(232,240,214,0.42)', 1.1);
    }

    if (state.cities.some((c) => x >= c.x && x < c.x + c.size && y >= c.y && y < c.y + c.size)) {
      return;
    }

    // 4. 谷底光滑河卵石与阴湿细苔草（低调清雅，高度 ≤ 3.4px）
    const mode = h % 7;
    if (mode === 0 || mode === 1) {
      // 光滑灰绿溪卵石 + 伴生湿草
      const [sx, sy] = pt(0.32 + ((h >>> 5) % 34) * 0.01, 0.34 + ((h >>> 10) % 32) * 0.01, 0);
      ctx.fillStyle = '#53624d38';
      ctx.beginPath();
      ctx.ellipse(sx + 0.7, sy + 0.7, 3.6, 1.7, -0.1, 0, Math.PI * 2);
      ctx.fill();
      polygon(ctx, [[sx - 2.9, sy + 0.4], [sx - 1.1, sy - 1.4], [sx + 1.2, sy - 1.1], [sx + 0.3, sy + 0.9]], '#c5cfb9');
      polygon(ctx, [[sx + 1.2, sy - 1.1], [sx + 2.8, sy + 0.2], [sx + 0.3, sy + 0.9]], '#8f9d88');
      if (mode === 0) {
        polygon(ctx, [[sx + 1.6, sy + 0.6], [sx + 2.6, sy - 2.4], [sx + 3.2, sy + 0.6]], '#7c966c');
        polygon(ctx, [[sx + 2.8, sy + 0.6], [sx + 4.2, sy - 1.8], [sx + 4.5, sy + 0.5]], '#5e7750');
      }
    } else if (mode === 2) {
      // 柔和谷底细苔草簇
      const [gx, gy] = pt(0.30 + ((h >>> 6) % 38) * 0.01, 0.32 + ((h >>> 11) % 36) * 0.01, 0);
      polygon(ctx, [[gx - 2.6, gy + 0.5], [gx - 1.5, gy - 2.8], [gx - 0.2, gy + 0.6]], '#849f73');
      polygon(ctx, [[gx - 0.4, gy + 0.6], [gx + 0.7, gy - 3.3], [gx + 1.4, gy + 0.6]], '#6b855c');
      polygon(ctx, [[gx + 1.0, gy + 0.6], [gx + 2.6, gy - 2.4], [gx + 3.0, gy + 0.5]], '#59714c');
    }
  }

  /**
   * 沼泽建模（《陷阵之志》淤泥湿地与香蒲水塘）：
   * 对应地形高差 -1 层，比谷地更深暗潮湿；
   * 标志性的深苔淤泥底板 + 不规则暗青灰积水洼（带湿泥边沿、水天高光与浮萍）+ 苔藓泥墩与香蒲芦苇，
   * 视觉上清晰传达“湿滑陷足”的战场直觉，与谷地和水体各自形成鲜明区分。
   */
  function paintMarshArt(
    ctx: CanvasRenderingContext2D, x: number, y: number, elevation: number, state: GameState, surface?: TerrainSurface,
  ): void {
    const h = tileHash(x, y, 59);
    const pt = (u: number, v: number, dz = 0): Point => terrainArtPoint(x, y, elevation, surface, u, v, dz);

    // 1. 深暗潮湿的苔藓泥炭底板
    const wave = Math.sin(x * 0.65 + y * 0.42) + Math.cos(x * 0.47 - y * 0.58);
    const baseFill = wave > 0.5 ? '#a0ae89' : wave < -0.5 ? '#93a27e' : '#9aa884';
    paintTerrainTop(ctx, x, y, elevation, baseFill, '#3e4a342a', surface);

    // 2. 柔缓泥坡内影（比谷地更柔缓，表现软泥淤积缓坡）
    if (!surface && heightAt(state, x - 1, y) > elevation) {
      polygon(ctx, [pt(0, 0, 0), pt(0.18, 0, 0), pt(0.18, 1, 0), pt(0, 1, 0)], 'rgba(38,46,34,0.19)');
    }
    if (!surface && heightAt(state, x, y - 1) > elevation) {
      polygon(ctx, [pt(0, 0, 0), pt(1, 0, 0), pt(1, 0.18, 0), pt(0, 0.18, 0)], 'rgba(38,46,34,0.15)');
    }

    if (state.cities.some((c) => x >= c.x && x < c.x + c.size && y >= c.y && y < c.y + c.size)) {
      return;
    }

    // 3. 贴地深湿淤泥暗斑（增加湿地肌理层次）
    if ((h % 5) < 3) {
      const mu = 0.28 + ((h >>> 3) % 38) * 0.01;
      const mv = 0.28 + ((h >>> 8) % 38) * 0.01;
      const mr = 0.18 + ((h >>> 13) % 10) * 0.01;
      polygon(ctx, [
        pt(mu - mr, mv - mr * 0.2, 0),
        pt(mu + mr * 0.1, mv - mr * 0.9, 0),
        pt(mu + mr * 0.95, mv + mr * 0.2, 0),
        pt(mu - mr * 0.2, mv + mr * 0.85, 0),
      ], '#82906c88');
    }

    // 4. 标志性不规则沼泽积水洼（约 72% 沼泽格含水塘，形态大小交错，带泥缘 + 浊青水色 + 柔和反光）
    const poolRoll = h % 10;
    const hasPool = poolRoll < 7;
    if (hasPool) {
      const pu = 0.34 + ((h >>> 4) % 30) * 0.01;
      const pv = 0.34 + ((h >>> 9) % 30) * 0.01;
      const rx = (poolRoll < 3 ? 0.25 : 0.18) + ((h >>> 14) % 6) * 0.01;
      const ry = (poolRoll < 3 ? 0.21 : 0.15) + ((h >>> 17) % 5) * 0.01;

      const makeBlob = (scale: number): Point[] => [
        pt(pu - rx * 1.02 * scale, pv - ry * 0.18 * scale, 0),
        pt(pu - rx * 0.32 * scale, pv - ry * 0.96 * scale, 0),
        pt(pu + rx * 0.72 * scale, pv - ry * 0.62 * scale, 0),
        pt(pu + rx * 1.06 * scale, pv + ry * 0.20 * scale, 0),
        pt(pu + rx * 0.34 * scale, pv + ry * 0.96 * scale, 0),
        pt(pu - rx * 0.68 * scale, pv + ry * 0.66 * scale, 0),
      ];
      // 外圈暗湿泥缘
      polygon(ctx, makeBlob(1.16), '#6b7759aa');
      // 沼泽浊青绿水面
      polygon(ctx, makeBlob(1.0), '#739590', '#506b6755', 0.55);
      // 池心深淤水底
      polygon(ctx, makeBlob(0.58), '#5a7b78aa');
      // 水面迎光柔和反光细弧（确认这是积水）
      const [gx0, gy0] = pt(pu - rx * 0.48, pv - ry * 0.22, 0.1);
      const [gx1, gy1] = pt(pu + rx * 0.18, pv - ry * 0.42, 0.1);
      strokeLine(ctx, [gx0, gy0], [gx1, gy1], 'rgba(222,243,238,0.52)', 0.95);

      // 偶发绿浮萍/小睡莲叶点缀
      if (poolRoll === 0 || poolRoll === 2) {
        const [lx, ly] = pt(pu + rx * 0.26, pv + ry * 0.18, 0.1);
        ctx.fillStyle = '#89a762';
        ctx.beginPath();
        ctx.ellipse(lx, ly, 2.0, 1.15, 0.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 5. 沼泽苔藓泥丘与香蒲芦苇（约 58% 格出现，避开大水塘中心，高度 4.8~6.4px 绝不挡兵）
    const reedRoll = (h >>> 5) % 12;
    if (reedRoll < 7) {
      const ru = hasPool ? (reedRoll % 2 === 0 ? 0.22 : 0.76) : 0.34 + ((h >>> 7) % 32) * 0.01;
      const rv = hasPool ? (reedRoll % 3 === 0 ? 0.74 : 0.26) : 0.36 + ((h >>> 12) % 30) * 0.01;
      const [rx, ry] = pt(ru, rv, 0);

      // 贴地湿苔泥墩
      polygon(ctx, [
        [rx - 3.6, ry + 0.6],
        [rx - 1.6, ry - 1.3],
        [rx + 0.5, ry - 1.1],
        [rx + 0.4, ry + 1.1],
      ], '#839464');
      polygon(ctx, [
        [rx + 0.5, ry - 1.1],
        [rx + 3.2, ry + 0.4],
        [rx + 0.4, ry + 1.1],
      ], '#5d6c45');

      // 3 茎挺立/微倾的湿地芦苇叶
      polygon(ctx, [[rx - 2.0, ry + 0.4], [rx - 2.6, ry - 4.4], [rx - 1.0, ry + 0.4]], '#778b54');
      polygon(ctx, [[rx - 0.5, ry + 0.4], [rx + 0.2, ry - 5.6], [rx + 0.9, ry + 0.5]], '#627642');
      polygon(ctx, [[rx + 0.9, ry + 0.4], [rx + 2.6, ry - 4.0], [rx + 2.2, ry + 0.4]], '#536537');

      // 标志性暖褐香蒲棒（Cattail），一眼锁定“沼泽湿地”
      if (reedRoll < 4) {
        strokeLine(ctx, [rx - 0.1, ry - 3.1], [rx + 0.1, ry - 5.2], '#7b5535', 1.75);
        strokeLine(ctx, [rx + 0.1, ry - 5.2], [rx + 0.2, ry - 6.1], '#5b6d3f', 0.7);
        if (reedRoll === 0 || reedRoll === 1) {
          strokeLine(ctx, [rx - 2.3, ry - 2.6], [rx - 2.5, ry - 4.1], '#734e30', 1.5);
        }
      }
    }
  }

  /**
   * 单棵 3D 层叠针叶松树模型：
   * 含椭圆落地阴影、双面树干、三层带锯齿裙边的立体圆锥树冠（迎光面/中调面/背光面 + 层间底影），
   * 与正俯视模式的松树（docs/art-reference/forest.png）及《陷阵之志》森林风格完全统一。
   */
  function drawPineTree(ctx: CanvasRenderingContext2D, cx: number, cy: number, scale = 1, tint = 0): void {
    // 斜俯视的松树朝向固定，只随位置和尺寸变化。拖动时复用同一画笔的透明图。
    if (orbitSymbols && grid.w * grid.h > 1024 && ctx.canvas === canvas) {
      const key = tint + '/' + Number(fogDim);
      let tree = orbitSymbols.trees.get(key);
      if (!tree) {
        const tile = canvas.ownerDocument.createElement('canvas');
        tile.width = 40;
        tile.height = 64;
        const buffer = tile.getContext('2d');
        if (buffer) {
          drawPineTree(buffer, 20, 52, 2, tint);
          tree = tile;
          orbitSymbols.trees.set(key, tree);
        }
      }
      if (tree) {
        ctx.drawImage(tree, cx - 10 * scale, cy - 26 * scale, 20 * scale, 32 * scale);
        return;
      }
    }
    const s = scale;
    // 1. 树冠落地柔和投影（向东南微偏）
    ctx.fillStyle = '#2d402245';
    ctx.beginPath();
    ctx.ellipse(cx + 1.6 * s, cy + 0.9 * s, 6.2 * s, 3.1 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // 2. 双色立体树干（左亮右暗）
    const tw = 1.65 * s;
    const th = 3.8 * s;
    polygon(ctx, [
      [cx - tw, cy + 0.6 * s],
      [cx - tw * 0.85, cy - th],
      [cx + 0.1 * s, cy - th],
      [cx + 0.1 * s, cy + 1.0 * s],
    ], '#8b6443');
    polygon(ctx, [
      [cx + 0.1 * s, cy + 1.0 * s],
      [cx + 0.1 * s, cy - th],
      [cx + tw * 0.95, cy - th],
      [cx + tw, cy + 0.6 * s],
    ], '#5e4129');

    // 色相微调（让林间不同树木有微妙的冷暖明度层次）
    const litPalette = tint === 0
      ? ['#789a5a', '#86a866', '#96b874'] as const
      : tint === 1
        ? ['#719355', '#7fa160', '#8fb16e'] as const
        : ['#7f9f5e', '#8dae6a', '#9dbe78'] as const;
    const midPalette = ['#64854a', '#709254', '#7ea060'] as const;
    const shadePalette = tint === 0
      ? ['#4b683c', '#547343', '#5e7f4b'] as const
      : tint === 1
        ? ['#466238', '#4f6d3f', '#587847'] as const
        : ['#506c3f', '#597847', '#638450'] as const;

    // 3. 三层叠冠（从下往上：底裙层 → 中腰层 → 顶冠层）
    const tiers: ReadonlyArray<readonly [number, number, number, number]> = [
      // [baseY, apexY, halfWidth, skirtDrop]
      [-2.4 * s, -10.8 * s, 6.6 * s, 2.0 * s],
      [-6.8 * s, -14.8 * s, 5.4 * s, 1.7 * s],
      [-11.0 * s, -18.6 * s, 4.1 * s, 1.4 * s],
    ];

    for (let i = 0; i < tiers.length; i++) {
      const [baseY, apexY, hw, drop] = tiers[i]!;
      const top: Point = [cx, cy + apexY];
      const farL: Point = [cx - hw, cy + baseY];
      const midL: Point = [cx - hw * 0.42, cy + baseY + drop * 0.72];
      const centerBot: Point = [cx + 0.15 * s, cy + baseY + drop];
      const midR: Point = [cx + hw * 0.48, cy + baseY + drop * 0.68];
      const farR: Point = [cx + hw, cy + baseY];

      // 下层枝叶受上层遮挡的暗部底缘
      if (i < 2) {
        polygon(ctx, [
          farL,
          midL,
          centerBot,
          midR,
          farR,
          [cx, cy + baseY - 0.8 * s],
        ], '#39502d');
      }

      // 迎光西北侧翼（最亮）
      polygon(ctx, [top, farL, midL], litPalette[i]!);
      // 正前偏左过渡面（中调）
      polygon(ctx, [top, midL, centerBot], midPalette[i]!);
      // 背光东南侧翼（深林绿暗部）
      polygon(ctx, [top, centerBot, midR, farR], shadePalette[i]!);

      // 树冠外廓极细暗边，强化《陷阵之志》式清晰剪影
      strokeLine(ctx, top, farL, '#435c3455', 0.65);
      strokeLine(ctx, top, farR, '#2e422466', 0.7);
    }
  }

  /** 林缘低矮灌木丛（双面受光立体小灌木） */
  function drawWoodlandShrub(ctx: CanvasRenderingContext2D, cx: number, cy: number, scale = 1): void {
    const s = scale;
    ctx.fillStyle = '#2d402238';
    ctx.beginPath();
    ctx.ellipse(cx + 0.8 * s, cy + 0.6 * s, 4.2 * s, 2.0 * s, 0, 0, Math.PI * 2);
    ctx.fill();
    // 左侧迎光球冠
    polygon(ctx, [
      [cx - 4.0 * s, cy + 0.3 * s],
      [cx - 2.6 * s, cy - 3.6 * s],
      [cx + 0.3 * s, cy - 4.5 * s],
      [cx + 0.4 * s, cy + 1.0 * s],
    ], '#85a765');
    // 右侧背光球冠
    polygon(ctx, [
      [cx + 0.3 * s, cy - 4.5 * s],
      [cx + 3.1 * s, cy - 3.2 * s],
      [cx + 4.1 * s, cy + 0.4 * s],
      [cx + 0.4 * s, cy + 1.0 * s],
    ], '#567545');
  }

  /** 正俯视下看得到枝冠的放射形和明暗。 */
  function drawCanopy(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, tint: number): void {
    const points: Point[] = [];
    for (let i = 0; i < 12; i++) {
      const angle = i * Math.PI / 6 + tint * 0.23;
      const edge = i % 2 === 0 ? radius : radius * 0.72;
      points.push([x + Math.cos(angle) * edge, y + Math.sin(angle) * edge]);
    }
    polygon(ctx, points.map(([px, py]) => [px + 1.3, py + 1.5]), '#2c472644');
    polygon(ctx, points, '#547442', '#3f59384f', 0.55);
    for (let i = 0; i < points.length; i++) {
      const fill = i >= 5 && i <= 10 ? (i % 2 ? '#86a760' : '#789954')
        : (i % 2 ? '#607f48' : '#527141');
      polygon(ctx, [[x, y], points[i]!, points[(i + 1) % points.length]!], fill);
    }
    polygon(ctx, points.filter((_, i) => i % 2 === 0).map(([px, py]) =>
      [x + (px - x) * 0.34, y + (py - y) * 0.34]), '#9ab66b');
  }

  /**
   * 森林树群建模（与林地底板拆开，支持精灵女王「林海」一格格弹性拔地而起）：
   * 按邻格聚类 2~3 棵立体三层松林与灌木，严格按 (u + v) 由远及近绘制。
   * `growth < 1` 时每棵树绕自身树根锚点 `(px, py)` 垂直生长并略带横向舒展。
   */
  function paintForestTrees(
    ctx: CanvasRenderingContext2D, x: number, y: number, elevation: number, state: GameState, surface?: TerrainSurface,
    growth = 1,
  ): void {
    const h = tileHash(x, y, 37);
    const pt = (u: number, v: number, dz = 0): Point => terrainArtPoint(x, y, elevation, surface, u, v, dz);
    const seams = boardSeams[y * grid.w + x];

    // 统计 8 邻域森林格数，内部密林用 3 棵主树，林缘用 2 棵主树 + 灌木
    let forestNeighbors = 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if ((dx !== 0 || dy !== 0) && at(state, x + dx, y + dy) === 'forest') forestNeighbors++;
      }
    }

    const jx = (((h >>> 3) % 9) - 4) * 0.008;
    const jy = (((h >>> 8) % 9) - 4) * 0.008;
    const dense = forestNeighbors >= 3 || (h % 3) === 0;

    interface GroveItem {
      u: number;
      v: number;
      scale: number;
      kind: 'pine' | 'shrub';
      tint: number;
    }

    const layouts: ReadonlyArray<ReadonlyArray<GroveItem>> = [
      // 布局 0：经典三角密林（后高松 + 左前中松 + 右前松）
      [
        { u: 0.30 + jx, v: 0.28 + jy, scale: 1.02, kind: 'pine', tint: 0 },
        { u: 0.26 - jy, v: 0.66 + jx, scale: 0.90, kind: 'pine', tint: 1 },
        { u: 0.68 + jx, v: 0.46 - jy, scale: 0.94, kind: 'pine', tint: 2 },
      ],
      // 布局 1：错落三松林（左后高松 + 右后中松 + 前方主松）
      [
        { u: 0.24 + jx, v: 0.36 + jy, scale: 0.94, kind: 'pine', tint: 1 },
        { u: 0.56 - jx, v: 0.24 + jy, scale: 0.88, kind: 'pine', tint: 2 },
        { u: 0.58 + jy, v: 0.64 + jx, scale: 1.04, kind: 'pine', tint: 0 },
      ],
      // 布局 2：林缘双松 + 灌木丛
      [
        { u: 0.30 + jx, v: 0.32 + jy, scale: 1.04, kind: 'pine', tint: 0 },
        { u: 0.64 - jx, v: 0.58 + jy, scale: 0.92, kind: 'pine', tint: 1 },
        { u: 0.30 + jy, v: 0.72 - jx, scale: 0.95, kind: 'shrub', tint: 2 },
      ],
    ];

    const margins = seams?.edges.filter(({ shared }) => shared.kind === 'woods');
    const chosen = [...(dense ? layouts[h % 2]! : layouts[2]!)];
    if (margins?.length) {
      // Trade the tree closest to the meadow for an existing low shrub.
      let nearest = -1;
      let depth = 1;
      let edgeSide: EdgeSide = 'north';
      for (const [index, tree] of chosen.entries()) {
        if (tree.kind !== 'pine') continue;
        const distances = { north: tree.v, east: 1 - tree.u, south: 1 - tree.v, west: tree.u };
        for (const { side } of margins) {
          if (distances[side] >= depth) continue;
          nearest = index;
          depth = distances[side];
          edgeSide = side;
        }
      }
      if (nearest !== -1) {
        const [u, v] = edgePoint(edgeSide, 0.38 + (h % 7) * 0.045, 0.24);
        chosen[nearest] = { u, v, scale: 0.86, kind: 'shrub', tint: 1 };
      }
    }
    const sorted = chosen.sort((a, b) => (a.u + a.v) - (b.u + b.v));
    const g = Math.max(0.02, growth);
    const animGrow = growth !== 1;
    const sx = animGrow ? Math.min(1.08, 0.35 + 0.65 * g) : 1;
    const sy = animGrow ? g : 1;
    for (const item of sorted) {
      const [px, py] = pt(item.u, item.v, 0);
      if (animGrow) {
        ctx.save();
        ctx.translate(px, py);
        ctx.scale(sx, sy);
        ctx.translate(-px, -py);
      }
      if (cam.topDown) drawCanopy(ctx, px, py, item.scale * (item.kind === 'pine' ? 5.7 : 3.7), item.tint);
      else if (item.kind === 'pine') drawPineTree(ctx, px, py, item.scale, item.tint);
      else drawWoodlandShrub(ctx, px, py, item.scale);
      if (animGrow) ctx.restore();
    }
  }

  /**
   * 森林建模：
   * 深苔林地底板 + 林下暗苔斑块 + 树群（若正在播放精灵女王「林海」破土动画则暂缓烘进静态层）。
   */
  function paintForestArt(
    ctx: CanvasRenderingContext2D, x: number, y: number, elevation: number, state: GameState, surface?: TerrainSurface,
  ): void {
    const pt = (u: number, v: number, dz = 0): Point => terrainArtPoint(x, y, elevation, surface, u, v, dz);

    // 1. 森林苔原底色（比平原更深沉浓郁的林地绿）
    const floorTones = ['#a8bd86', '#a4ba82', '#acc18a'] as const;
    paintTerrainTop(ctx, x, y, elevation, floorTones[(x + y * 2) % 3]!, '#2b3b2028', surface);
    const seams = boardSeams[y * grid.w + x];
    if (seams) paintSeamBand(ctx, x, y, elevation, seams, 'woods', 0.22, '#dae2ad68', false, surface);

    // 2. 林下苔藓暗斑（将树群底部凝聚成一片林地）
    polygon(ctx, [
      pt(0.16, 0.48, 0),
      pt(0.48, 0.16, 0),
      pt(0.84, 0.50, 0),
      pt(0.52, 0.84, 0),
    ], '#95ab73');

    // 正在破土生长的新林跳过静态树群，由 heroFx.paintRisingForest 逐帧拔地而起
    if (heroFx.isRisingForestCell(x, y, performance.now())) return;
    paintForestTrees(ctx, x, y, elevation, state, surface, 1);
  }

  interface MountainVertex {
    u: number;
    v: number;
    z: number;
    point: Point;
    aboveSnow: number;
  }

  interface MountainSurface {
    rim: Point[];
    faces: { points: Point[]; shade: number; snow: Point[]; order: number }[];
  }

  function projectMountain(
    x: number, y: number, elevation: number, ground: TerrainSurface | undefined, tile: MountainCrest,
  ): MountainSurface {
    const vertex = ([u, v, lift]: CrestVertex): MountainVertex => {
      const floor = ground ? sampleTerrainElevation(ground.levels, u, v) : elevation;
      const z = floor + lift;
      const sx = x + u, sy = y + v;
      const extraSnowHeight = Math.max(0, tile.peakLift - 28.5) * 0.7;
      const snowline = 45.4 + extraSnowHeight
        + Math.sin(sx * 2.1 + sy * 0.68) * 1.7 + Math.cos(sx * 0.73 - sy * 2.35) * 1.15;
      return { u, v, z, aboveSnow: z - snowline, point: project(x + u, y + v, z) };
    };
    const summit = vertex(tile.center);
    const rim = tile.rim.map(vertex);
    const faces = rim.map((a, i) => {
      const b = rim[(i + 1) % rim.length]!;
      const vertices = [summit, a, b];
      const ax = a.u - summit.u, ay = a.v - summit.v, az = (a.z - summit.z) / LIFT_PER_TILE;
      const bx = b.u - summit.u, by = b.v - summit.v, bz = (b.z - summit.z) / LIFT_PER_TILE;
      const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      const lit = (-0.48 * nx - 0.56 * ny + 0.68 * nz) / Math.hypot(nx, ny, nz);
      const shade = Math.max(0, Math.min(5, Math.round((lit + 0.14) * 4.8)));
      const snow: Point[] = [];
      for (let j = 0; j < vertices.length; j++) {
        const start = vertices[j]!;
        const end = vertices[(j + 1) % vertices.length]!;
        if (start.aboveSnow >= 0) snow.push(start.point);
        if ((start.aboveSnow >= 0) === (end.aboveSnow >= 0)) continue;
        const t = start.aboveSnow / (start.aboveSnow - end.aboveSnow);
        snow.push(project(
          x + start.u + (end.u - start.u) * t,
          y + start.v + (end.v - start.v) * t,
          start.z + (end.z - start.z) * t,
        ));
      }
      // Elevation brings a surface toward the eye even when its ground cell is behind another face.
      const depth = camForward(x + (summit.u + a.u + b.u) / 3, y + (summit.v + a.v + b.v) / 3) * metrics.cosP
        + (summit.z + a.z + b.z) / (3 * LIFT_PER_TILE) * metrics.sinP;
      return { points: vertices.map(p => p.point), shade, snow, order: depth };
    });
    faces.sort((a, b) => a.order - b.order);
    return { rim: rim.map(vertex => vertex.point), faces };
  }

  const mountainRock = ['#5c6c7d', '#6a7b8e', '#798b9b', '#8899a9', '#97a7b7', '#a8b6c5'] as const;
  const mountainSnow = ['#a8b7c6', '#b4c2cf', '#c0ccd7', '#cbd6df', '#d6e0e7', '#e1e9ef'] as const;

  function paintMountainSurface(ctx: CanvasRenderingContext2D, mountain: MountainSurface): void {
    for (const { points, shade, snow } of mountain.faces) {
      const rock = mountainRock[shade]!;
      polygon(ctx, points, rock, rock, 0.48);
      if (snow.length >= 3) polygon(ctx, snow, mountainSnow[shade]!, mountainSnow[shade]!, 0.36);
    }
    if (cam.topDown) {
      for (let i = 0; i < mountain.rim.length; i++) {
        const next = (i + 1) % mountain.rim.length;
        strokeLine(ctx, mountain.rim[i]!, mountain.rim[next]!, '#3c465930', 0.7);
      }
    }
  }

  /**
   * 沙盘外边缘水体纵剖面（《陷阵之志》微缩沙盘水层切面）：
   * 水体到达地图边缘时，立面展示半透明水体纵切层 + 下方湿润河床/海床基岩，
   * 水层厚度随浅流/水域/深水逐档加深，并带柔和的水下折射高光线。
   */
  function paintWaterCutawayFace(
    ctx: CanvasRenderingContext2D,
    terrain: Terrain,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    side: 'east' | 'west' | 'south' | 'north',
    dark: boolean,
    timeSec: number,
  ): Point[] {
    const coolSide = side === 'east' || side === 'west';
    const topZ = WATER_SURFACE;
    const botZ = boardFloor;
    const drop = topZ - botZ;
    const points: Point[] = [
      project(x0, y0, topZ),
      project(x1, y1, topZ),
      project(x1, y1, botZ),
      project(x0, y0, botZ),
    ];

    // 1. 下方基岩/底泥地层
    const rockFill = coolSide ? '#635648' : '#7b6e59';
    polygon(ctx, points, rockFill);

    // 2. 上方水体纵剖层（浅流薄而清、水域适中、深水厚重湛蓝；献祭池=血红浅流）
    const poolRed = terrain === 'sacrifice-pool';
    const waterThick = isShallowLike(terrain) ? 2.6 : terrain === 'deep' ? 7.6 : 5.1;
    const waterBotZ = Math.max(botZ + 1.2, topZ - Math.min(drop - 1.2, waterThick));
    const waterFill = poolRed
      ? (coolSide ? '#8f3a3e' : '#b04a4e')
      : isShallowLike(terrain)
        ? (coolSide ? '#79b5ae' : '#90cbc3')
        : terrain === 'deep'
          ? (coolSide ? '#325d7d' : '#407094')
          : (coolSide ? '#5890ae' : '#6ca5c3');
    const waterDeepFill = poolRed
      ? (coolSide ? '#6e2c30' : '#8a3a3e')
      : isShallowLike(terrain)
        ? (coolSide ? '#659e98' : '#78b3ac')
        : terrain === 'deep'
          ? (coolSide ? '#254863' : '#305978')
          : (coolSide ? '#457894' : '#568ca8');

    const midZ = (topZ + waterBotZ) * 0.5;
    polygon(ctx, [
      project(x0, y0, topZ),
      project(x1, y1, topZ),
      project(x1, y1, midZ),
      project(x0, y0, midZ),
    ], waterFill);
    polygon(ctx, [
      project(x0, y0, midZ),
      project(x1, y1, midZ),
      project(x1, y1, waterBotZ),
      project(x0, y0, waterBotZ),
    ], waterDeepFill);

    // 湿润河床/海床交界带
    const siltZ = Math.max(botZ, waterBotZ - 1.3);
    const siltColor = poolRed
      ? (side === 'east' ? '#6d2a2c' : '#843436')
      : isShallowLike(terrain)
        ? (side === 'east' ? '#98906f' : '#aea683')
        : terrain === 'deep'
          ? (side === 'east' ? '#464a49' : '#575c5a')
          : (side === 'east' ? '#686b5c' : '#7e816f');
    polygon(ctx, [
      project(x0, y0, waterBotZ),
      project(x1, y1, waterBotZ),
      project(x1, y1, siltZ),
      project(x0, y0, siltZ),
    ], siltColor);

    // 水下微弱折射光带（缓慢斜移）
    const glint = 0.25 + 0.5 * (((x0 + y0) * 0.37 + timeSec * 0.14) % 1);
    const gx0 = x0 + (x1 - x0) * Math.max(0.12, glint - 0.12);
    const gy0 = y0 + (y1 - y0) * Math.max(0.12, glint - 0.12);
    const gx1 = x0 + (x1 - x0) * Math.min(0.88, glint + 0.08);
    const gy1 = y0 + (y1 - y0) * Math.min(0.88, glint + 0.08);
    strokeLine(ctx, project(gx0, gy0, topZ - 0.4), project(gx1, gy1, waterBotZ + 0.4), '#d9f2fa38', 1.1);

    // 顶部水面弯月面微高光 + 干脆描边
    strokeLine(ctx, project(x0, y0, topZ), project(x1, y1, topZ), '#d9f3f877', 0.9);
    ctx.beginPath();
    ctx.moveTo(...points[0]!);
    for (const point of points.slice(1)) ctx.lineTo(...point);
    ctx.closePath();
    ctx.strokeStyle = '#3d505b99';
    ctx.lineWidth = 0.85;
    ctx.stroke();

    if (dark) polygon(ctx, points, FOG_SHADE);
    return points;
  }

  /**
   * 桥梁顶面与上部结构建模（四类桥严格区分）：
   * - 地形古桥（map）：暖砂岩古石板路 + 青苔路肩 + 低矮风化石护墩
   * - 木桥（wood / bridge）：暖金原木横板 + 车辙纵梁 + 抬高细柱原木栏杆
   * - 石桥（stone / bridge2）：洁净冷灰花岗岩砌石道 + 实心石护墙 + 四角/桥中石柱
   * - 钢桥（steel / bridge3）：深灰柏油车道 + 亮黄虚线中线 + 双侧高耸 3D 钢铁桁架（Warren Truss）
   */
  /*
   * 桥面装饰按**当前这张图**取格（`grid.tiles`），不写 `state.tiles`。
   *
   * `state.tiles` 是"默认地球"的别名；切到月球/空间站时读它会把地球的桥
   * 画到别人家的图上——多图护栏就是拦这个的（2026-12-09 合并时红的）。
   */
  function paintBridgeArt(ctx: CanvasRenderingContext2D, x: number, y: number, elevation: number, state: GameState): void {
    const tile = grid.tiles[y * grid.w + x];
    const kind = bridgeVisualKind(tile, state);
    const dmg = bridgeDamageRatio(tile);

    // 按东西 / 南北非水邻格数量判定通行方向，确保长桥与河岸接续自然
    const isSolid = (nx: number, ny: number): boolean => {
      const nt = at(state, nx, ny);
      return nt !== undefined && !isWaterTerrain(nt);
    };
    const ewScore = (isSolid(x - 1, y) ? 1 : 0) + (isSolid(x + 1, y) ? 1 : 0);
    const nsScore = (isSolid(x, y - 1) ? 1 : 0) + (isSolid(x, y + 1) ? 1 : 0);
    const spanAlongX = ewScore >= nsScore;

    // 规范化桥面坐标：s 沿通行方向 [0, 1]，t 沿桥宽方向 [0, 1]
    const bp = (s: number, t: number, dz = 0): Point =>
      spanAlongX ? project(x + s, y + t, elevation + dz) : project(x + t, y + s, elevation + dz);

    const neighborSameKind = (dx: number, dy: number): boolean => {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || nx >= grid.w || ny < 0 || ny >= grid.h) return false;
      const nt = grid.tiles[ny * grid.w + nx];
      return nt?.terrain === 'bridge' && bridgeVisualKind(nt, state) === kind;
    };
    const prevSame = spanAlongX ? neighborSameKind(-1, 0) : neighborSameKind(0, -1);
    const nextSame = spanAlongX ? neighborSameKind(1, 0) : neighborSameKind(0, 1);

    // 判断两侧护栏谁在远端、谁在近端（适配任意相机偏航角 yaw）
    const nearFirst = bp(0.5, 0.06, 0)[1] > bp(0.5, 0.94, 0)[1];
    const sideOrder: readonly [number, number] = nearFirst ? [0.94, 0.06] : [0.06, 0.94];
    const bandOrder: readonly (readonly [number, number, boolean])[] = nearFirst
      ? [[0.87, 0.98, false], [0.02, 0.13, true]]
      : [[0.02, 0.13, true], [0.87, 0.98, false]];

    if (kind === 'steel') {
      // ── 4. 钢桥（bridge3 · 时代 5）：深灰柏油车道 + 亮黄虚线中线 + 立体亮银钢铁桁架 ──
      polygon(ctx, rhombus(x, y, 1, elevation), '#4c545d', '#242c3488');
      // 两侧钢质人行边梁与端头伸缩缝
      polygon(ctx, [bp(0, 0.02, 0), bp(1, 0.02, 0), bp(1, 0.16, 0), bp(0, 0.16, 0)], '#84929e', '#323c4666', 0.6);
      polygon(ctx, [bp(0, 0.84, 0), bp(1, 0.84, 0), bp(1, 0.98, 0), bp(0, 0.98, 0)], '#707d88', '#323c4666', 0.6);
      if (!prevSame) strokeLine(ctx, bp(0.03, 0.15, 0), bp(0.03, 0.85, 0), '#aebbc6aa', 1.1);
      if (!nextSame) strokeLine(ctx, bp(0.97, 0.15, 0), bp(0.97, 0.85, 0), '#aebbc6aa', 1.1);
      // 醒目工程黄车道虚线中线（顶视与斜俯视皆一秒辨识现代钢桥！）
      for (const [s0, s1] of [[0.08, 0.28], [0.40, 0.60], [0.72, 0.92]] as const) {
        strokeLine(ctx, bp(s0, 0.50, 0.05), bp(s1, 0.50, 0.05), '#ebc14b', cam.topDown ? 1.8 : 1.5);
      }

      const drawTrussFlank = (tPos: number, lit: boolean) => {
        const H = cam.topDown ? 0 : 4.2;
        const metal = lit ? '#cad5de' : '#96a4b0';
        const darkLine = '#262e36';
        if (cam.topDown) {
          // 正俯视：粗实蓝银钢桁上弦带 + 节点钢铆刻度
          const t0 = tPos < 0.5 ? 0.03 : 0.87;
          const t1 = tPos < 0.5 ? 0.13 : 0.97;
          polygon(ctx, [bp(0, t0, 0), bp(1, t0, 0), bp(1, t1, 0), bp(0, t1, 0)], metal, darkLine, 0.85);
          for (const s of [0.16, 0.38, 0.62, 0.84]) {
            strokeLine(ctx, bp(s, t0, 0), bp(s, t1, 0), '#47535e', 0.9);
          }
          return;
        }
        // 斜俯视 3D Warren 立体钢铁桁架（下弦 + 上弦 + 锯齿斜腹杆）
        const sStart = prevSame ? 0.0 : 0.06;
        const sEnd = nextSame ? 1.0 : 0.94;
        strokeLine(ctx, bp(0, tPos, 0.35), bp(1, tPos, 0.35), darkLine, 2.2);
        strokeLine(ctx, bp(0, tPos, 0.35), bp(1, tPos, 0.35), metal, 1.2);
        strokeLine(ctx, bp(sStart, tPos, H), bp(sEnd, tPos, H), darkLine, 2.3);
        strokeLine(ctx, bp(sStart, tPos, H), bp(sEnd, tPos, H), lit ? '#dde6ee' : metal, 1.3);
        // 3 组 Warren 三角斜腹杆
        const segs = 3;
        for (let i = 0; i < segs; i++) {
          const sa = sStart + ((sEnd - sStart) * i) / segs;
          const sb = sStart + ((sEnd - sStart) * (i + 1)) / segs;
          const sm = (sa + sb) * 0.5;
          strokeLine(ctx, bp(sa, tPos, 0.35), bp(sm, tPos, H), darkLine, 1.9);
          strokeLine(ctx, bp(sa, tPos, 0.35), bp(sm, tPos, H), metal, 1.05);
          strokeLine(ctx, bp(sm, tPos, H), bp(sb, tPos, 0.35), darkLine, 1.9);
          strokeLine(ctx, bp(sm, tPos, H), bp(sb, tPos, 0.35), metal, 1.05);
        }
        // 端头竖柱
        if (!prevSame) {
          strokeLine(ctx, bp(sStart, tPos, 0.35), bp(sStart, tPos, H), darkLine, 2.0);
          strokeLine(ctx, bp(sStart, tPos, 0.35), bp(sStart, tPos, H), metal, 1.1);
        }
        if (!nextSame) {
          strokeLine(ctx, bp(sEnd, tPos, 0.35), bp(sEnd, tPos, H), darkLine, 2.0);
          strokeLine(ctx, bp(sEnd, tPos, 0.35), bp(sEnd, tPos, H), metal, 1.1);
        }
      };

      // 先画远侧桁架 → 端头龙门顶横梁（留空中央不遮单位）→ 近侧桁架
      drawTrussFlank(sideOrder[0], sideOrder[0] < 0.5);
      const portalH = cam.topDown ? 0 : 4.2;
      if (!prevSame) {
        strokeLine(ctx, bp(0.06, 0.06, portalH), bp(0.06, 0.94, portalH), '#262e36cc', cam.topDown ? 1.8 : 1.7);
        strokeLine(ctx, bp(0.06, 0.06, portalH), bp(0.06, 0.94, portalH), '#cad5decc', 0.95);
      }
      if (!nextSame) {
        strokeLine(ctx, bp(0.94, 0.06, portalH), bp(0.94, 0.94, portalH), '#262e36cc', cam.topDown ? 1.8 : 1.7);
        strokeLine(ctx, bp(0.94, 0.06, portalH), bp(0.94, 0.94, portalH), '#cad5decc', 0.95);
      }
      drawTrussFlank(sideOrder[1], sideOrder[1] < 0.5);
    } else if (kind === 'stone') {
      // ── 3. 石桥（bridge2 · 时代 3）：洁净冷灰花岗岩石板道 + 实心石护墙与雕花桥头石柱 ──
      polygon(ctx, rhombus(x, y, 1, elevation), '#cbd2d8', '#5e687266');
      // 浅色中轴石道带 + 规整石砖横纵砌缝
      polygon(ctx, [bp(0, 0.34, 0), bp(1, 0.34, 0), bp(1, 0.66, 0), bp(0, 0.66, 0)], '#dde3e888');
      for (let i = 1; i <= 4; i++) {
        const s = i / 5;
        strokeLine(ctx, bp(s, 0.14, 0), bp(s, 0.86, 0), '#7a859066', 0.78);
        // 错缝纵缝体现整齐条石砌筑
        const tMid = i % 2 === 0 ? 0.36 : 0.64;
        strokeLine(ctx, bp(s - 0.2, tMid, 0), bp(s, tMid, 0), '#7a859044', 0.65);
      }
      // 两侧厚实花岗岩实心护墙 + 桥头/桥中方柱
      const wallH = cam.topDown ? 0 : 1.55;
      const postH = cam.topDown ? 0 : 2.15;
      for (const [t0, t1, lit] of bandOrder) {
        const tm = (t0 + t1) * 0.5;
        // 护墙立面与顶盖
        if (!cam.topDown) {
          polygon(ctx, [bp(0, t1, 0), bp(1, t1, 0), bp(1, t1, wallH), bp(0, t1, wallH)],
            lit ? '#a3acb5' : '#858f99', '#555f6966', 0.55);
          polygon(ctx, [bp(0, t0, 0), bp(1, t0, 0), bp(1, t0, wallH), bp(0, t0, wallH)],
            lit ? '#939da7' : '#7b8590');
        }
        polygon(ctx, [bp(0, t0, wallH), bp(1, t0, wallH), bp(1, t1, wallH), bp(0, t1, wallH)],
          lit ? '#e7ecf0' : '#d2d9e0', '#5a657077', 0.7);
        // 桥头与桥中方正花岗岩石柱
        const posts = [
          ...(!prevSame ? [0.08] : []),
          0.50,
          ...(!nextSame ? [0.92] : []),
        ];
        for (const ps of posts) {
          const half = 0.065;
          if (!cam.topDown) {
            polygon(ctx, [
              bp(ps - half, tm + 0.065, 0), bp(ps + half, tm + 0.065, 0),
              bp(ps + half, tm + 0.065, postH), bp(ps - half, tm + 0.065, postH),
            ], lit ? '#adb6bf' : '#8c96a0', '#4d566077', 0.5);
          }
          polygon(ctx, [
            bp(ps - half, tm - 0.065, postH), bp(ps + half, tm - 0.065, postH),
            bp(ps + half, tm + 0.065, postH), bp(ps - half, tm + 0.065, postH),
          ], '#f2f5f8', '#525c6688', 0.65);
        }
      }
    } else if (kind === 'wood') {
      // ── 2. 木桥（bridge · 时代 1）：鲜明暖金原木横板 + 双车辙纵梁 + 细柱高木栏杆 ──
      polygon(ctx, rhombus(x, y, 1, elevation), '#caa067', '#6d4c2566');
      // 6 块明显木板横缝与木纹交替亮暗
      for (let i = 1; i <= 5; i++) {
        const s = i / 6;
        strokeLine(ctx, bp(s, 0.08, 0), bp(s, 0.92, 0), '#6e4c2688', 0.95);
        strokeLine(ctx, bp(s - 0.03, 0.12, 0), bp(s - 0.03, 0.88, 0), '#ead0a25a', 0.7);
      }
      // 两条纵贯木车辙跑板（增强手工原木桥辨识度）
      polygon(ctx, [bp(0, 0.24, 0.04), bp(1, 0.24, 0.04), bp(1, 0.34, 0.04), bp(0, 0.34, 0.04)], '#b2854b88');
      polygon(ctx, [bp(0, 0.66, 0.04), bp(1, 0.66, 0.04), bp(1, 0.76, 0.04), bp(0, 0.76, 0.04)], '#b2854b88');

      // 两侧细柱原木栏杆（明显比石桥/地形桥轻巧镂空）
      const railH = cam.topDown ? 0 : 1.75;
      for (const [t0, t1, lit] of bandOrder) {
        const tm = (t0 + t1) * 0.5;
        // 桥侧压边木梁
        polygon(ctx, [bp(0, t0, 0), bp(1, t0, 0), bp(1, t1, 0), bp(0, t1, 0)],
          lit ? '#9d7440' : '#855f30', '#583d1c66', 0.55);
        if (!cam.topDown) {
          // 4 根垂直木柱 + 抬高木扶手与中横杠
          for (const ps of [0.10, 0.37, 0.63, 0.90]) {
            strokeLine(ctx, bp(ps, tm, 0.1), bp(ps, tm, railH), '#5c3f1d', 1.6);
            strokeLine(ctx, bp(ps, tm, 0.1), bp(ps, tm, railH), lit ? '#b88b52' : '#966d3b', 0.9);
          }
          strokeLine(ctx, bp(0, tm, railH * 0.52), bp(1, tm, railH * 0.52), lit ? '#ba8f57' : '#9a7140', 0.85);
          strokeLine(ctx, bp(0, tm, railH), bp(1, tm, railH), '#583d1c', 1.85);
          strokeLine(ctx, bp(0, tm, railH), bp(1, tm, railH), lit ? '#edd2a3' : '#d6b47e', 1.15);
        } else {
          // 正俯视：顶面木扶手条 + 柱顶圆点
          strokeLine(ctx, bp(0, tm, 0), bp(1, tm, 0), lit ? '#ecd2a2' : '#d3b07a', 1.3);
          for (const ps of [0.12, 0.50, 0.88]) {
            const [px, py] = bp(ps, tm, 0);
            ctx.beginPath();
            ctx.arc(px, py, 1.35, 0, Math.PI * 2);
            ctx.fillStyle = '#7b562b';
            ctx.fill();
          }
        }
      }
    } else {
      // ── 1. 地形古桥（map）：暖砂岩古道石板 + 青苔路肩 + 低矮风化石墩（永久地形桥！） ──
      polygon(ctx, rhombus(x, y, 1, elevation), '#b8ac94', '#6e655366');
      // 两侧微带青苔的古道土石路肩
      polygon(ctx, [bp(0, 0.02, 0), bp(1, 0.02, 0), bp(1, 0.15, 0), bp(0, 0.15, 0)], '#8e886f88');
      polygon(ctx, [bp(0, 0.85, 0), bp(1, 0.85, 0), bp(1, 0.98, 0), bp(0, 0.98, 0)], '#7e786188');
      // 暖砂岩古石板不规则铺面（区别于木板平行密缝与石桥冷灰规整条石）
      polygon(ctx, [bp(0.08, 0.22, 0), bp(0.46, 0.20, 0), bp(0.44, 0.52, 0), bp(0.10, 0.50, 0)], '#c8bda577');
      polygon(ctx, [bp(0.52, 0.46, 0), bp(0.90, 0.44, 0), bp(0.88, 0.78, 0), bp(0.50, 0.80, 0)], '#c4b89f77');
      for (const s of [0.28, 0.54, 0.78]) {
        strokeLine(ctx, bp(s, 0.16, 0), bp(s + (s === 0.54 ? -0.04 : 0.03), 0.84, 0), '#7a705c5a', 0.8);
      }
      strokeLine(ctx, bp(0.10, 0.50, 0), bp(0.90, 0.48, 0), '#7a705c44', 0.7);
      // 低矮圆钝的风化古石护墩（每侧 3 块分立短石墩，区别于连续石护墙与木栏杆）
      const curbH = cam.topDown ? 0 : 0.75;
      for (const [t0, t1, lit] of bandOrder) {
        for (const [s0, s1] of [[0.06, 0.26], [0.40, 0.60], [0.74, 0.94]] as const) {
          if (!cam.topDown) {
            polygon(ctx, [bp(s0, t1, 0), bp(s1, t1, 0), bp(s1, t1, curbH), bp(s0, t1, curbH)],
              lit ? '#928873' : '#7b725f', '#5a524366', 0.45);
          }
          polygon(ctx, [bp(s0, t0, curbH), bp(s1, t0, curbH), bp(s1, t1, curbH), bp(s0, t1, curbH)],
            lit ? '#cec4af' : '#b7ad98', '#62594977', 0.55);
        }
      }
    }

    // 建造桥受损视觉反馈（裂纹与局部破损，耐久越低越明显）
    if (dmg > 0.12) {
      const crackColor = kind === 'steel' ? '#1c2228cc' : '#3a2c1ecc';
      strokeLine(ctx, bp(0.24, 0.26, 0.08), bp(0.46, 0.48, 0.08), crackColor, 1.05);
      strokeLine(ctx, bp(0.46, 0.48, 0.08), bp(0.60, 0.38, 0.08), crackColor, 0.95);
      if (dmg > 0.45) {
        strokeLine(ctx, bp(0.46, 0.48, 0.08), bp(0.74, 0.70, 0.08), crackColor, 1.15);
        polygon(ctx, [bp(0.38, 0.52, 0.06), bp(0.56, 0.48, 0.06), bp(0.52, 0.66, 0.06), bp(0.34, 0.62, 0.06)],
          'rgba(32, 26, 20, 0.36)');
      }
    }
  }

  /**
   * 斜俯视三档水体建模与分型动态水纹（《陷阵之志》式清透微缩沙盘风格）：
   * - 浅流（shallow）：青碧透底、水下沙洲/鹅卵石隐约可见、清亮碎波；
   * - 水域（water）：明净天青蓝、柔和通透的水面高光与流带；
   * - 深水（deep）：沉稳海靛蓝、宏阔水色层次与清晰浪峰。
   * 动画依据自动识别的水体形态自动适配：
   * - 河（river）：沿平滑拉普拉斯流场跨格顺流滑动的清透水流丝带与碎光；
   * - 湖（lake）：自湖心轻缓外扩的宁静同心涟漪与呼吸感微光；
   * - 海（sea）：跨海域协同推进的斜向涌浪明暗带、卷涌白沫浪峰与拍岸浪花。
   */
  /**
   * 水体底层（每格独立）：三档清透水色、柔和水下等深坡带、浅流水下沙洲/鹅卵石与岸壁柔和落影。
   * 刻意不在单格内画零碎短白线，表面光影与流动交由 `paintWaterBodyFlow` 在整片水体上连续绘制。
   */
  function paintWaterBaseTile(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    terrain: Terrain,
    state: GameState,
    meta: WaterCellMeta,
  ): void {
    const h = tileHash(x, y, 71);
    const elevation = WATER_SURFACE;
    const pt = (u: number, v: number, dz = 0): Point => project(x + u, y + v, elevation + dz);
    const top = rhombus(x, y, 1, elevation);

    // 1. 三档水体柔和跨格底色（献祭池 = 血红浅流）
    const poolRed = terrain === 'sacrifice-pool';
    const wWave = Math.sin(x * 0.55 + y * 0.48) + Math.cos(x * 0.36 - y * 0.52);
    const baseFill = poolRed
      ? (wWave > 0.55 ? '#b54a4e' : wWave < -0.55 ? '#a34044' : '#aa4448')
      : terrain === 'shallow'
        ? (wWave > 0.55 ? '#afd6cb' : wWave < -0.55 ? '#a6cfc4' : '#abd3c8')
        : terrain === 'deep'
          ? (wWave > 0.55 ? '#5383a5' : wWave < -0.55 ? '#4b7b9d' : '#4f7fa1')
          : (wWave > 0.55 ? '#90bdd3' : wWave < -0.55 ? '#88b5cd' : '#8cb9d0');
    polygon(ctx, top, baseFill);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(...top[0]!);
    ctx.lineTo(...top[1]!);
    ctx.lineTo(...top[2]!);
    ctx.lineTo(...top[3]!);
    ctx.closePath();
    ctx.clip();

    const seams = boardSeams[y * grid.w + x];
    if (isShallowLike(terrain) && seams) {
      paintSeamBand(ctx, x, y, elevation, seams, 'bank', 0.20, poolRed ? '#5a2a2c43' : '#58694a43', true);
      paintSeamBand(ctx, x, y, elevation, seams, 'bank', 0.09, poolRed ? '#8f3a3e3a' : '#a7af763a', true);
    }

    // 2. 深浅水体之间的三层羽化过渡坡带（浅流 ↔ 水域 ↔ 深水）
    const myDepth = bedDepth[terrain] ?? 4;
    const slopeRgb = (t: Terrain): string =>
      t === 'sacrifice-pool' ? '170,68,72' : t === 'shallow' ? '171,211,200' : t === 'deep' ? '79,127,161' : '140,185,208';
    const paintDepthSlope = (side: 'n' | 'e' | 's' | 'w', neighbor: Terrain | undefined): void => {
      if (!isWaterTerrain(neighbor) || (bedDepth[neighbor!] ?? 4) === myDepth) return;
      const rgb = slopeRgb(neighbor!);
      const band = (w1: number, alpha: number): void => {
        const quad: Point[] = side === 'n'
          ? [pt(0, 0), pt(1, 0), pt(1, w1), pt(0, w1)]
          : side === 'e'
            ? [pt(1 - w1, 0), pt(1, 0), pt(1, 1), pt(1 - w1, 1)]
            : side === 's'
              ? [pt(0, 1 - w1), pt(1, 1 - w1), pt(1, 1), pt(0, 1)]
              : [pt(0, 0), pt(w1, 0), pt(w1, 1), pt(0, 1)];
        polygon(ctx, quad, `rgba(${rgb},${alpha})`);
      };
      band(0.30, 0.14);
      band(0.17, 0.21);
      band(0.08, 0.26);
    };
    paintDepthSlope('n', at(state, x, y - 1));
    paintDepthSlope('e', at(state, x + 1, y));
    paintDepthSlope('s', at(state, x, y + 1));
    paintDepthSlope('w', at(state, x - 1, y));

    // 3. 浅流专属水下沙洲与隐约鹅卵石（柔和低反差，自然传达可涉水浅滩）；献祭池用暗红/血色
    if (isShallowLike(terrain)) {
      if ((h % 7) < 4) {
        const su = 0.28 + ((h >>> 3) % 34) * 0.01;
        const sv = 0.28 + ((h >>> 8) % 34) * 0.01;
        const sr = 0.20 + ((h >>> 13) % 9) * 0.01;
        polygon(ctx, [
          pt(su - sr, sv),
          pt(su, sv - sr * 0.85),
          pt(su + sr, sv),
          pt(su, sv + sr * 0.85),
        ], poolRed ? '#e8b0b038' : '#d4e4ca38');
      }
      if ((h % 6) < 2) {
        const pu = 0.28 + ((h >>> 5) % 42) * 0.01;
        const pv = 0.28 + ((h >>> 10) % 40) * 0.01;
        const [px, py] = pt(pu, pv);
        polygon(ctx, [[px - 2.4, py + 0.4], [px - 0.5, py - 1.0], [px + 1.6, py - 0.4], [px + 0.7, py + 1.1]], poolRed ? '#7a3a3c4e' : '#7da79d4e');
        polygon(ctx, [[px - 1.6, py - 0.2], [px - 0.4, py - 0.9], [px + 0.7, py - 0.3], [px - 0.2, py + 0.2]], poolRed ? '#e0a8a844' : '#cde3d944');
      }
    }

    // 4. 西北/东北岸壁柔和双层羽化落影（增强水体嵌入陆地的立体自然感）
    if (meta.shoreMask & 8) {
      polygon(ctx, [pt(0, 0), pt(0.24, 0), pt(0.24, 1), pt(0, 1)], 'rgba(35,69,91,0.10)');
      polygon(ctx, [pt(0, 0), pt(0.11, 0), pt(0.11, 1), pt(0, 1)], 'rgba(35,69,91,0.14)');
    }
    if (meta.shoreMask & 1) {
      polygon(ctx, [pt(0, 0), pt(1, 0), pt(1, 0.24), pt(0, 0.24)], 'rgba(35,69,91,0.09)');
      polygon(ctx, [pt(0, 0), pt(1, 0), pt(1, 0.11), pt(0, 0.11)], 'rgba(35,69,91,0.12)');
    }

    ctx.restore();
  }

  /**
   * 整片水体连续光影与流动动画（参照《陷阵之志》《筑梦颂》《三角战略》等主流作品处理方式）：
   * 将连通水体合为单一裁切轮廓，统一绘制跨格连续的柔和光晕、顺滑流带与克制高光，
   * 彻底告别“每格一条硬白线”的碎裂感：
   * - 河（river）：沿平滑连续流线缓缓流淌的柔光水带 + 稀疏细柔丝光；
   * - 湖（lake）：大面积镜面天光柔晕 + 轻盈舒缓的完整同心椭圆微涟漪；
   * - 海（sea）：跨整片海域连续起伏的柔和涌浪明暗带 + 疏朗柔美浪脊 + 羽化拍岸潮汐。
   */
  function paintWaterBodyFlow(ctx: CanvasRenderingContext2D, body: WaterBodyInfo, timeSec: number): void {
    if (body.cells.length === 0) return;
    const elevation = WATER_SURFACE;

    ctx.save();
    // 构建整片连通水体的统一裁切轮廓（零格间截断）
    ctx.beginPath();
    for (const c of body.cells) {
      const top = rhombus(c.x, c.y, 1, elevation);
      ctx.moveTo(...top[0]!);
      ctx.lineTo(...top[1]!);
      ctx.lineTo(...top[2]!);
      ctx.lineTo(...top[3]!);
      ctx.closePath();
    }
    ctx.clip();

    const traceSmoothPolyline = (pts: readonly Point[]): void => {
      if (pts.length < 2) return;
      ctx.beginPath();
      ctx.moveTo(...pts[0]!);
      for (let i = 1; i < pts.length - 1; i++) {
        const [x1, y1] = pts[i]!;
        const [x2, y2] = pts[i + 1]!;
        ctx.quadraticCurveTo(x1, y1, (x1 + x2) * 0.5, (y1 + y2) * 0.5);
      }
      ctx.lineTo(...pts[pts.length - 1]!);
    };

    if (body.kind === 'river') {
      // —— 河（River）：连续丝滑水流柔光带 + 稀疏细柔顺流高光 ——
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (let si = 0; si < body.streamlines.length; si++) {
        const raw = body.streamlines[si]!;
        const screenPts: Point[] = raw.map(([gx, gy], k) => {
          // 轻微的慢速横向水波摆动，让流线像活水一样柔顺呼吸
          const sway = Math.sin(k * 0.55 - timeSec * 1.1 + si * 1.7) * 0.045;
          return project(gx + sway, gy - sway * 0.6, elevation);
        });

        // 1. 宽柔水下流道光晕（极低不透明度，柔和勾勒主流走势）
        traceSmoothPolyline(screenPts);
        ctx.setLineDash([]);
        ctx.strokeStyle = 'rgba(222,247,250,0.085)';
        ctx.lineWidth = 5.2;
        ctx.stroke();

        // 2. 中宽顺流柔光丝带（长段、长间距、柔透明度，流畅跨格滑行）
        traceSmoothPolyline(screenPts);
        ctx.setLineDash([26, 44]);
        ctx.lineDashOffset = -(timeSec * 14.5 + si * 23);
        ctx.strokeStyle = 'rgba(234,250,253,0.165)';
        ctx.lineWidth = 2.4;
        ctx.stroke();

        // 3. 稀疏纤细日光丝纹（克制点缀，不密集不刺眼）
        traceSmoothPolyline(screenPts);
        ctx.setLineDash([11, 76]);
        ctx.lineDashOffset = -(timeSec * 18.5 + si * 39 + 17);
        ctx.strokeStyle = 'rgba(248,254,255,0.26)';
        ctx.lineWidth = 0.9;
        ctx.stroke();
      }
      ctx.setLineDash([]);

      // 浅滩处极柔和的水底焦散微光斑（仅少量格、极软径向渐变）；献祭池用血色微光
      for (const c of body.cells) {
        if (!isShallowLike(c.terrain)) continue;
        const h = tileHash(c.x, c.y, 97);
        if ((h % 4) !== 0) continue;
        const pulse = 0.5 + 0.5 * Math.sin(timeSec * 1.6 + (h % 29) * 0.5);
        const [gx, gy] = project(
          c.x + 0.5 + c.meta.flowX * Math.sin(timeSec * 0.9 + h) * 0.14,
          c.y + 0.5 + c.meta.flowY * Math.sin(timeSec * 0.9 + h) * 0.14,
          elevation,
        );
        const r = 8.5 + pulse * 3.0;
        const grad = ctx.createRadialGradient(gx, gy, 0.5, gx, gy, r);
        const glintRgb = c.terrain === 'sacrifice-pool' ? '255,205,205' : '242,253,251';
        grad.addColorStop(0, `rgba(${glintRgb},${(0.11 + pulse * 0.08).toFixed(3)})`);
        grad.addColorStop(1, `rgba(${glintRgb},0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(gx, gy, r, r * 0.58, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (body.kind === 'lake') {
      // —— 湖（Lake）：镜面天光柔晕 + 舒缓完整的同心椭圆微涟漪 ——
      const [scx, scy] = project(body.centerX, body.centerY, elevation);
      const maxR = Math.max(1.8, body.maxRadius);

      // 1. 湖面大尺度天光镜面柔晕（3 处缓慢呼吸的羽化椭圆光池）
      for (let pi = 0; pi < 3; pi++) {
        const ang = pi * 2.1 + timeSec * 0.12;
        const dist = maxR * (pi === 0 ? 0.12 : 0.34);
        const [px, py] = project(
          body.centerX + Math.cos(ang) * dist,
          body.centerY + Math.sin(ang) * dist,
          elevation,
        );
        const breath = 0.5 + 0.5 * Math.sin(timeSec * 0.75 + pi * 2.2);
        const rad = Math.max(24, maxR * halfWidth * (pi === 0 ? 0.62 : 0.44));
        const grad = ctx.createRadialGradient(px, py, 2, px, py, rad);
        grad.addColorStop(0, `rgba(238,250,253,${(0.09 + breath * 0.06).toFixed(3)})`);
        grad.addColorStop(0.55, `rgba(225,245,250,${(0.04 + breath * 0.03).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(225,245,250,0)');
        ctx.save();
        ctx.translate(px, py);
        ctx.scale(1, cam.tilt);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 2. 完整舒缓的同心椭圆微涟漪（由湖心极慢外扩，渐现渐隐、自然断续）
      const ringCount = 3;
      for (let ri = 0; ri < ringCount; ri++) {
        const rawP = (timeSec * 0.13 + ri / ringCount) % 1;
        const fade = Math.sin(rawP * Math.PI);
        if (fade < 0.06) continue;
        const tileR = 0.45 + rawP * (maxR + 0.8);
        const rx = tileR * halfWidth * 1.15;
        const ry = tileR * halfWidth * cam.tilt * 1.15;

        // 外围极柔光晕环
        ctx.beginPath();
        ctx.ellipse(scx, scy, rx, ry, 0, 0, Math.PI * 2);
        ctx.setLineDash([]);
        ctx.strokeStyle = `rgba(232,249,253,${(0.07 * fade).toFixed(3)})`;
        ctx.lineWidth = 3.0;
        ctx.stroke();

        // 轻盈断续的微风涟漪细弧（打破死板几何靶心感）
        ctx.beginPath();
        ctx.ellipse(scx, scy, rx, ry, 0, 0, Math.PI * 2);
        ctx.setLineDash([18, 30]);
        ctx.lineDashOffset = ri * 17 + timeSec * 2.2;
        ctx.lineCap = 'round';
        ctx.strokeStyle = `rgba(246,253,255,${(0.19 * fade).toFixed(3)})`;
        ctx.lineWidth = 0.85;
        ctx.stroke();
      }
      ctx.setLineDash([]);

      // 3. 零星几道极淡的静湖镜面浮光（远低于单格密度，静谧自然）
      const glintCount = Math.min(6, Math.max(2, Math.round(body.cells.length / 12)));
      for (let gi = 0; gi < glintCount; gi++) {
        const cell = body.cells[(gi * 11 + 3) % body.cells.length]!;
        const pulse = 0.5 + 0.5 * Math.sin(timeSec * 1.15 + gi * 1.9);
        if (pulse < 0.25) continue;
        const [gx, gy] = project(cell.x + 0.5, cell.y + 0.5, elevation);
        const len = 4.5 + pulse * 4.5;
        const alpha = (pulse - 0.25) * 0.28;
        strokeLine(ctx, [gx - len, gy], [gx + len, gy], `rgba(248,254,255,${alpha.toFixed(3)})`, 0.9);
      }
    } else {
      // —— 海（Sea）：整海连续舒缓涌浪波带 + 疏朗柔美浪脊 ——
      const sx = body.swellX;
      const sy = body.swellY;
      const px = -sy;
      const py = sx;
      const wavelength = 2.9;
      const travel = (timeSec * 0.34) % wavelength;
      const startProj = body.minProj - wavelength + travel;
      const endProj = body.maxProj + wavelength;
      const perpStart = body.minPerp - 1.2;
      const perpEnd = body.maxPerp + 1.2;
      const perpStep = 0.7;

      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      let waveIdx = 0;
      for (let proj = startProj; proj <= endProj; proj += wavelength, waveIdx++) {
        const crestPts: Point[] = [];
        const troughPts: Point[] = [];
        for (let q = perpStart; q <= perpEnd; q += perpStep) {
          const undulate = Math.sin(q * 0.62 + timeSec * 0.58 + waveIdx * 0.8) * 0.28;
          const pCur = proj + undulate;
          const gx = sx * pCur + px * q;
          const gy = sy * pCur + py * q;
          crestPts.push(project(gx, gy, elevation));
          const pTr = pCur - wavelength * 0.46;
          troughPts.push(project(sx * pTr + px * q, sy * pTr + py * q, elevation));
        }

        // 1. 宽幅柔和波谷暗带（无格间断层）
        traceSmoothPolyline(troughPts);
        ctx.setLineDash([]);
        ctx.strokeStyle = 'rgba(24,58,84,0.08)';
        ctx.lineWidth = 12;
        ctx.stroke();

        // 2. 宽幅柔和迎光涌浪面（自然羽化的斜向海浪体积感）
        traceSmoothPolyline(crestPts);
        ctx.strokeStyle = 'rgba(222,245,253,0.085)';
        ctx.lineWidth = 13.5;
        ctx.stroke();

        // 3. 涌浪顶部疏朗柔美的起伏白沫浪脊（非满屏白线，随波自然聚散）
        const crestGap = 2.9;
        const lateralShift = ((waveIdx * 1.37) % crestGap);
        for (let q = perpStart + lateralShift; q <= perpEnd; q += crestGap) {
          const bloom = Math.sin(q * 0.9 + timeSec * 0.85 + waveIdx * 1.6) ** 2;
          if (bloom < 0.24) continue;
          const vis = (bloom - 0.24) / 0.76;
          const undulate = Math.sin(q * 0.62 + timeSec * 0.58 + waveIdx * 0.8) * 0.28;
          const pCur = proj + undulate;
          const halfSpan = 0.55 + vis * 0.35;
          const pL = project(sx * (pCur - 0.08) + px * (q - halfSpan), sy * (pCur - 0.08) + py * (q - halfSpan), elevation);
          const pM = project(sx * (pCur + 0.10) + px * q, sy * (pCur + 0.10) + py * q, elevation);
          const pR = project(sx * (pCur - 0.08) + px * (q + halfSpan), sy * (pCur - 0.08) + py * (q + halfSpan), elevation);

          // 柔光羽化底
          ctx.beginPath();
          ctx.moveTo(...pL);
          ctx.quadraticCurveTo(...pM, ...pR);
          ctx.strokeStyle = `rgba(228,246,253,${(0.13 * vis).toFixed(3)})`;
          ctx.lineWidth = 3.0;
          ctx.stroke();

          // 轻盈浪脊亮丝
          ctx.beginPath();
          ctx.moveTo(...pL);
          ctx.quadraticCurveTo(...pM, ...pR);
          ctx.strokeStyle = `rgba(247,253,255,${(0.29 * vis).toFixed(3)})`;
          ctx.lineWidth = 1.05;
          ctx.stroke();
        }
      }
    }

    // 统一柔和岸边浪晕（在整片水体裁切内绘制，避免硬白条框死每格）
    ctx.lineCap = 'round';
    for (const c of body.cells) {
      if (!c.meta.shoreMask) continue;
      const pt = (u: number, v: number): Point => project(c.x + u, c.y + v, elevation);
      const paintShore = (bit: number, a0: [number, number], b0: [number, number], inU: number, inV: number): void => {
        if (!(c.meta.shoreMask & bit)) return;
        const shorePhase = c.x * 0.75 + c.y * 0.95 + bit * 0.35;
        const wave = body.kind === 'sea'
          ? 0.5 + 0.5 * Math.sin(timeSec * 1.75 - shorePhase * 0.55)
          : body.kind === 'river'
            ? 0.5 + 0.5 * Math.sin(timeSec * 1.9 + c.meta.phaseCoord * 2.0)
            : 0.5 + 0.5 * Math.sin(timeSec * 1.05 + shorePhase * 0.45);
        const offset = body.kind === 'sea'
          ? 0.045 + wave * 0.07
          : body.kind === 'river'
            ? 0.045 + wave * 0.018
            : 0.042 + wave * 0.025;
        const p1 = pt(a0[0] + inU * offset, a0[1] + inV * offset);
        const p2 = pt(b0[0] + inU * offset, b0[1] + inV * offset);

        // 外层柔和浅水浪晕（自然晕开，消除锐利贴纸边）
        const washAlpha = body.kind === 'sea' ? 0.11 + wave * 0.08 : 0.09 + wave * 0.04;
        strokeLine(ctx, p1, p2, `rgba(235,250,252,${washAlpha.toFixed(3)})`, body.kind === 'sea' ? 3.4 : 2.6);

        // 内层克制柔白水缘线
        const rimAlpha = body.kind === 'sea'
          ? 0.20 + wave * 0.18
          : body.kind === 'river'
            ? 0.15 + wave * 0.10
            : 0.13 + wave * 0.09;
        strokeLine(ctx, p1, p2, `rgba(247,253,254,${rimAlpha.toFixed(3)})`, body.kind === 'sea' ? 1.05 : 0.85);

        // 海域独有：淡淡的退潮第二层水晕
        if (body.kind === 'sea') {
          const offset2 = offset + 0.09;
          const q1 = pt(a0[0] + inU * offset2, a0[1] + inV * offset2);
          const q2 = pt(b0[0] + inU * offset2, b0[1] + inV * offset2);
          strokeLine(ctx, q1, q2, `rgba(230,247,252,${(0.14 * (1 - wave * 0.45)).toFixed(3)})`, 1.4);
        }
      };
      paintShore(1, [0.02, 0], [0.98, 0], 0, 1);
      paintShore(2, [1, 0.02], [1, 0.98], -1, 0);
      paintShore(4, [0.02, 1], [0.98, 1], 0, -1);
      paintShore(8, [0, 0.02], [0, 0.98], 1, 0);
    }

    ctx.restore();
  }

  /** 水体表面极淡战术格线与柔和等深分界线 */
  function paintWaterGridAndContours(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    terrain: Terrain,
    state: GameState,
  ): void {
    const elevation = WATER_SURFACE;
    const top = rhombus(x, y, 1, elevation);
    ctx.beginPath();
    ctx.moveTo(...top[0]!);
    ctx.lineTo(...top[1]!);
    ctx.lineTo(...top[2]!);
    ctx.lineTo(...top[3]!);
    ctx.closePath();
    ctx.strokeStyle = terrain === 'deep' ? '#d8eef811' : '#f2fafb16';
    ctx.lineWidth = 0.7;
    ctx.stroke();

    const myDepth = bedDepth[terrain] ?? 4;
    const contour = (a: Point, b: Point, other: Terrain): void => {
      const deepBoundary = terrain === 'deep' || other === 'deep';
      strokeLine(ctx, a, b, deepBoundary ? '#2f597828' : '#588d9224', 0.85);
    };
    const eastNeighbor = at(state, x + 1, y);
    if (isWaterTerrain(eastNeighbor) && (bedDepth[eastNeighbor!] ?? 0) !== myDepth) {
      contour(project(x + 1, y, elevation), project(x + 1, y + 1, elevation), eastNeighbor!);
    }
    const southNeighbor = at(state, x, y + 1);
    if (isWaterTerrain(southNeighbor) && (bedDepth[southNeighbor!] ?? 0) !== myDepth) {
      contour(project(x, y + 1, elevation), project(x + 1, y + 1, elevation), southNeighbor!);
    }
  }

  /*
   * ── 地形画法表（2026-12-03 步 6）────────────────────────────────
   *
   * 一种地形一条记录：怎么画、画的时候要不要压暗、画完要不要罩雾。
   *
   * 以前 `paintTerrain` 里是一条 if-else 链（11 个分支），渲染层因此**认识
   * 每一种地形**，包括月球和空间站的。加一颗星球就得回这个文件加分支。
   * 现在加地形只要在表里加一行；**不登记就退化成色块**，不会崩。
   *
   * 表里三样东西：
   *   · `paint`  —— 必填，画这一格的顶面
   *   · `fogDim` —— 画的时候临时压暗（森林的树冠、山的岩面在雾里也该暗）
   *   · `after`  —— 画完额外要做的事（原来靠 `return` 跳过收尾的那两条）
   */
  interface TerrainArtCtx {
    ctx: CanvasRenderingContext2D;
    x: number;
    y: number;
    terrain: Terrain;
    elevation: number;
    state: GameState;
    mesh: HillProjection | undefined;
    surface: TerrainSurface | undefined;
    mountain: MountainSurface | undefined;
    /** 这一格在暗处（雾/阴影） */
    dark: boolean;
    colors: Partial<Record<Terrain, string>>;
  }
  interface TerrainArt {
    paint: (c: TerrainArtCtx) => void;
    fogDim?: boolean;
    after?: (c: TerrainArtCtx) => void;
  }

  /** 默认收尾：暗处罩一层雾 */
  function paintFogShade(c: TerrainArtCtx): void {
    if (!c.dark) return;
    polygon(c.ctx, c.surface?.rim ?? c.mesh?.rim ?? rhombus(c.x, c.y, 1, c.elevation), FOG_SHADE);
  }

  const TERRAIN_ART: Partial<Record<Terrain, TerrainArt>> = {
    plain: { paint: (c) => paintPlainArt(c.ctx, c.x, c.y, c.elevation, c.state, c.surface), after: paintFogShade },
    /* 螺旋路：美术照抄平原（作者口径：除了异常效应全部和 "plain" 一样） */
    'spiral-road': { paint: (c) => paintPlainArt(c.ctx, c.x, c.y, c.elevation, c.state, c.surface), after: paintFogShade },
    hill: { paint: (c) => paintHillArt(c.ctx, c.x, c.y, c.elevation, c.state, c.mesh, c.surface), after: paintFogShade },
    plateau: { paint: (c) => paintPlateauArt(c.ctx, c.x, c.y, c.elevation, c.state, c.surface), after: paintFogShade },
    valley: { paint: (c) => paintValleyArt(c.ctx, c.x, c.y, c.elevation, c.state, c.surface), after: paintFogShade },
    marsh: { paint: (c) => paintMarshArt(c.ctx, c.x, c.y, c.elevation, c.state, c.surface), after: paintFogShade },
    regolith: { paint: (c) => paintRegolithArt(c.ctx, c.x, c.y, c.elevation, c.state, c.surface), after: paintFogShade },
    crater: { paint: (c) => paintCraterArt(c.ctx, c.x, c.y, c.elevation, c.state, c.surface), after: paintFogShade },
    deck: { paint: (c) => paintDeckArt(c.ctx, c.x, c.y, c.elevation, c.state, c.surface), after: paintFogShade },
    wreck: { paint: (c) => paintWreckArt(c.ctx, c.x, c.y, c.elevation, c.state, c.surface), after: paintFogShade },
    void: { paint: (c) => paintVoidArt(c.ctx, c.x, c.y, c.elevation), after: paintFogShade },
    bridge: { paint: (c) => paintBridgeArt(c.ctx, c.x, c.y, c.elevation, c.state), after: paintFogShade },
    /* 森林和山：顶面压暗；这两条原来画完就 return，跳过雾罩 */
    forest: {
      fogDim: true,
      paint: (c) => paintForestArt(c.ctx, c.x, c.y, c.elevation, c.state, c.surface),
    },
    mountain: {
      fogDim: true,
      paint: (c) => {
        if (c.mountain) paintMountainSurface(c.ctx, c.mountain);
        else paintTerrainTop(c.ctx, c.x, c.y, c.elevation, '#7f8c9a', '#3f4a5633', c.surface);
      },
    },
  };

  function paintTerrain(
    ctx: CanvasRenderingContext2D, x: number, y: number, state: GameState, dark: boolean,
    mesh: HillProjection | undefined, surface: TerrainSurface | undefined, elevationField: ReturnType<typeof terrainElevation> | undefined,
    mountain: MountainSurface | undefined,
  ): void {
    const terrain = at(state, x, y) ?? 'plain';
    const elevation = heightAt(state, x, y);
    const sides = sidesAt(x, y, 1);
    const seams = terrain === 'hill' ? boardSeams[y * grid.w + x] : undefined;
    const slopeOn = (side: EdgeSide) => seams?.edges.some(edge => edge.side === side && edge.shared.kind === 'slope');
    const neighborElevation = (nx: number, ny: number): number => {
      if (nx < 0 || nx >= grid.w || ny < 0 || ny >= grid.h) return boardFloor;
      const bz = blackoutHeights.get(ny * grid.w + nx);
      return bz !== undefined ? bz : heightAt(state, nx, ny);
    };
    for (const { side, dx, dy, opposite } of terrainSides) {
      if (!sides[side]) continue;
      const nx = x + dx, ny = y + dy;
      const lower = neighborElevation(nx, ny);
      const neighbor = at(state, nx, ny);
      const lowerLevels = neighbor ? elevationField?.[ny * grid.w + nx] : undefined;
      if (paintElevationSide(ctx, x, y, terrain, neighbor, side, opposite, elevation, lower, surface?.levels, lowerLevels, dark)) continue;
      if (elevation <= lower || paintHillSkirt(ctx, x, y, lower, side, mesh, dark)) continue;
      const [a, , b] = ELEVATION_EDGES[side];
      const bKind = terrain === 'bridge' ? bridgeVisualKind(grid.tiles[y * grid.w + x], state) : undefined;
      const points = paintCliffFace(ctx, terrain,
        x + (a % 3) / 2, y + Math.floor(a / 3) / 2, x + (b % 3) / 2, y + Math.floor(b / 3) / 2,
        elevation, lower, side, neighbor, dark, slopeOn(side), bKind);
      faces.push({ cell: { x, y }, points });
    }

    const art: TerrainArtCtx = { ctx, x, y, terrain, elevation, state, mesh, surface, mountain, dark, colors };
    const draw = TERRAIN_ART[terrain];
    if (draw) {
      if (draw.fogDim) fogDim = dark;
      try {
        draw.paint(art);
        /*
         * `after` 必须在 `try` 里、`fogDim` 复位**之前**跑：它要在原地补上
         * "画完再罩一层雾"，而且万一它抛错，`finally` 也能把 `fogDim` 复位。
         *
         * ⚠️ 2026-12-04 修复：2026-12-03 步 6 把 `paintTerrain` 的 if-else 链
         * 搬成 `TERRAIN_ART` 表时，链尾那句 `if (dark) polygon(...FOG_SHADE)`
         * 被搬成了表里的 `after: paintFogShade`，**但这里忘了调用它**。
         * 后果：平原/丘陵/台地/谷地/沼泽/月壤/环形山/甲板/残骸/虚空/桥
         * 在雾里的**顶面全都不罩雾了**，只剩侧壁还有——玩家看到的就是
         * "平原和丘陵的迷雾没了"。森林和高山不受影响（它们走 `fogDim`
         * 整体压暗，本来就不罩雾）。
         *
         * 量过的数字（整图铺一种地形、只留 1 格可见，数 FOG_SHADE 次数）：
         *   修前 24 / 修后 167（平原、丘陵、台地、谷地、沼泽都一致）;
         *   森林、高山前后都是 24，不该变。
         */
        draw.after?.(art);
      } finally {
        if (draw.fogDim) fogDim = false;
      }
    } else {
      // 没登记画法的地形：一块色块（给"以后加星球"留的活口，不崩）
      paintTerrainTop(ctx, x, y, elevation, colorOf(terrain), '#34422a27', surface);
      if (dark) polygon(ctx, surface?.rim ?? mesh?.rim ?? rhombus(x, y, 1, elevation), FOG_SHADE);
    }
  }

  // 席位 id 已开放（2026-12-18 第 3.2 步）：`PlayerId = string`，不再只是 A~F。
  // 老六座保留原色；新席位（如收容物自己的席、或第 7 家）没有登记颜色 → 用灰色兜底。
  const teams: Record<string, string> = {
    A: '#a64b40', B: '#356689', C: '#53714c', D: '#99722d', E: '#6f5aa8', F: '#2f7f80',
  };
  const teamTints: Record<string, string> = {
    A: '#c46357', B: '#4e84ab', C: '#6c8f64', D: '#b88f42', E: '#927dd0', F: '#4fa8a9',
  };

  /**
   * 按 **席位 `Seat.color`** 取色：先查它（烤面包机 `#c98a45` 这类自定义色），没有就落回老六座的 `teams` /
   * `teamTints`，再没有就灰。`state` 省略时只认老表（别处的调用点不用全改）。
   */
  const seatColorOf = (state: GameState | null | undefined, owner: string | null | undefined): string | undefined => {
    if (!owner) return undefined;
    const c = state?.seats?.find((x) => x.id === owner)?.color;
    if (typeof c === 'string' && c.length > 0) return c;
    return teams[owner];
  };
  const seatTintOf = (state: GameState | null | undefined, owner: string | null | undefined): string | undefined => {
    if (!owner) return undefined;
    const c = state?.seats?.find((x) => x.id === owner)?.color;
    if (typeof c === 'string' && c.length > 0) return c;
    return teamTints[owner];
  };

  const cityArtwork = createCityArtwork(polygon, strokeLine);

  function paintCity(
    ctx: CanvasRenderingContext2D,
    city: City,
    target: boolean,
    selected: boolean,
    dark: boolean,
    hitCell: Cell,
    trackHit = true,
  ): void {
    const pad = 0.08;
    const x = city.x + pad;
    const y = city.y + pad;
    const width = city.size - pad * 2;
    const hScale = Math.min(1.25, Math.max(0.65, city.size / 2));
    const st0 = latest?.view?.state;
    const team = seatColorOf(st0, city.owner) ?? '#6e6a60';
    const lightTeam = seatTintOf(st0, city.owner) ?? '#b8ad94';
    const outline = selected ? '#174d76' : target ? '#aa3b31' : team;
    const pt: CityPt = (u, v, dz = 0) => project(x + u * width, y + v * width, dz * hScale);

    // 城市底盘阵营色外描边与柔和落地影（先绘在最底层）
    const basePoly = rhombus(x, y, width, 0);
    polygon(ctx, basePoly.map(([bx, by]) => [bx + 2.2, by + 2.4]), '#2d271e26');

    const stage = cityDamageStage(city);
    if (stage === 3 && (city.era < 1 || city.era > 8)) {
      cityArtwork.paintRuins(ctx, pt, outline);
      if (dark) polygon(ctx, basePoly, FOG_SHADE);
      if (trackHit) faces.push({ cell: hitCell, points: basePoly });
      return;
    }

    if (city.era >= 1 && city.era <= 8) {
      const ringZ = city.era === 1 ? 0.3 : 0.4;
      const ring = rhombus(x - 0.02, y - 0.02, width + 0.04, ringZ);
      const ringCol = stage === 3 && !selected && !target ? '#6b6356cc' : outline;
      // 先在底层绘制完整阵营框（让西北/东北后缘自然贴于城基后方，不穿插建筑）
      ctx.beginPath();
      ctx.moveTo(...ring[0]!);
      for (const p of ring.slice(1)) ctx.lineTo(...p);
      ctx.closePath();
      ctx.strokeStyle = ringCol;
      ctx.lineWidth = target || selected ? 3.2 : stage === 3 ? 1.8 : 2.1;
      ctx.stroke();

      cityArtwork.paintEra(ctx, pt, city.era, team, lightTeam, stage);

      // 仅重描朝向镜头的前缘阵营框，干脆利落且绝不压住 3D 屋顶与高塔
      const sides = sidesAt(city.x, city.y, city.size);
      ctx.beginPath();
      if (sides.east) { ctx.moveTo(...ring[1]!); ctx.lineTo(...ring[2]!); }
      if (sides.west) { ctx.moveTo(...ring[3]!); ctx.lineTo(...ring[0]!); }
      if (sides.south) { ctx.moveTo(...ring[2]!); ctx.lineTo(...ring[3]!); }
      if (sides.north) { ctx.moveTo(...ring[0]!); ctx.lineTo(...ring[1]!); }
      ctx.strokeStyle = ringCol;
      ctx.lineWidth = target || selected ? 3.2 : stage === 3 ? 1.8 : 2.1;
      ctx.stroke();

      if (dark) {
        const fogTop = rhombus(x, y, width, stage === 3 ? 6 : Math.min(26, city.era * 3 + 6));
        polygon(ctx, convexHull([...basePoly, ...fogTop]), FOG_CITY_SHADE);
      }
      // 命中与遮挡范围严格贴合城池地基轮廓，避免 3D 高空透明框遮蔽后方红色可攻击格与兵种
      if (trackHit) faces.push({
        cell: hitCell,
        points: basePoly,
      });
      return;
    }

    // 自定义时代共用简化的城体模型。
    const base = rhombus(x, y, width, 0);
    const roof = rhombus(x, y, width, 13);
    const sides = sidesAt(city.x, city.y, city.size);
    if (sides.east) polygon(ctx, [roof[1]!, roof[2]!, base[2]!, base[1]!], '#625844', '#473e31');
    if (sides.west) polygon(ctx, [roof[0]!, roof[3]!, base[3]!, base[0]!], '#625844', '#473e31');
    if (sides.south) polygon(ctx, [roof[3]!, roof[2]!, base[2]!, base[3]!], '#94856a', '#473e31');
    if (sides.north) polygon(ctx, [roof[0]!, roof[1]!, base[1]!, base[0]!], '#94856a', '#473e31');
    polygon(ctx, roof, '#d6c49a', outline);

    if (dark) polygon(ctx, roof, FOG_SHADE);
    ctx.lineWidth = target || selected ? 3.4 : 2.4;
    ctx.strokeStyle = outline;
    ctx.stroke();
    if (trackHit) faces.push({ cell: hitCell, points: roof });
  }

  /** 雕像：全灰（像素后处理，不再依赖 canvas ctx.filter —— 有些环境/合成会把 filter 吞掉） */
  const MONO_MODE = 'mono' as const;
  /** 蜡像：蜡色（橙黄） */
  const WAX_MODE = 'wax' as const;

  /** 这次调用要用的主 ctx 缩放与偏移（像素 = 场景坐标 × sx + ox）。读不到就退回单位矩阵。 */
  function paintTransformOf(ctx: CanvasRenderingContext2D): { sx: number; sy: number; ox: number; oy: number } {
    try {
      const m = ctx.getTransform?.();
      if (m) return { sx: Math.abs(m.a) || 1, sy: Math.abs(m.d) || 1, ox: m.e || 0, oy: m.f || 0 };
    } catch { /* 旧环境：单位矩阵 */ }
    return { sx: 1, sy: 1, ox: 0, oy: 0 };
  }

  /**
   * 画一只带滤镜的单位（mono 全灰 / wax 蜡色）：**只把这一只画进一块「刚好包住它」的小离屏**，
   * 做像素级后处理后用主 ctx 以 source-over 贴回同一位置。
   *
   * 2026-12-19 防御性加固（用户实机报「旋转视角时雕像贴图跟其他雕像互换、点一下又对」；
   * 无头浏览器没复现出来）：
   *   · 原来离屏是**整个棋盘共用一张**（filterCanvas，按主 canvas 尺寸）＋共用一张 miniCanvas，
   *     且每次调用都要 getImageData 一大块再回贴。Safari 下 GPU 合成与 2D 画布读回的时序
   *     和 Chrome 不同，共用离屏 / 整屏尺寸的 getImageData 是这类「一帧后对、下一帧错」的
   *     典型来源；这里改成**每次调用一张小 canvas**，尺寸只按该单位自己的包围框来，
   *     互不共享、不改全局状态，任何环境都没有跨单位残留的余地。
   *   · 取像素块按「单位实际画在哪」来定：先算 bounds → 平移原点画 → 读整块 → 贴回。
   *     即使坐标算偏（比如旧环境没有 getTransform），也不会读成空白/别的单位的块。
   */
  function paintColoredUnit(
    ctx: CanvasRenderingContext2D,
    opts: AngledUnitPaintOpts,
    mode: 'mono' | 'wax' | undefined,
  ): ReturnType<typeof paintAngledUnit> {
    if (!mode) return paintAngledUnit(ctx, opts);

    // ① 单位在「场景坐标」里的粗包围框：以锚点 (opts.x, opts.y) 为中心，
    //    左右 ±38、上 46、下 20（paintAngledUnit 默认 hitTop 27 + 环 9.8 + 血条 7.4），
    //    下面 pad 再留 18 兜住光环/描边/长枪/翅膀。
    const probe = { l: opts.x - 38, t: opts.y - 46, r: opts.x + 38, b: opts.y + 20 };

    // ② 包围框 → 设备像素矩形（带余量）
    const { sx, sy, ox, oy } = paintTransformOf(ctx);
    const pad = 18; // 场景单位：环 + 血条 + 采样误差
    const cw = ctx.canvas.width;
    const ch = ctx.canvas.height;
    // 屏幕外的单位（或画布极小）：直接按原样画，不碰离屏（旧代码 getImageData 负坐标会抛）
    const lx0 = Math.floor((probe.l - pad) * sx + ox);
    const ly0 = Math.floor((probe.t - pad) * sy + oy);
    const lx1 = Math.ceil((probe.r + pad) * sx + ox);
    const ly1 = Math.ceil((probe.b + pad) * sy + oy);
    if (lx1 <= 0 || ly1 <= 0 || lx0 >= cw || ly0 >= ch) return paintAngledUnit(ctx, opts);
    const x0 = Math.max(0, lx0);
    const y0 = Math.max(0, ly0);
    const x1 = Math.min(cw, lx1);
    const y1 = Math.min(ch, ly1);
    const W = Math.max(1, x1 - x0);
    const H = Math.max(1, y1 - y0);

    // ③ 每次调用一张新画布（不用全局共用的离屏）
    const doc = canvas.ownerDocument;
    const tmp = doc.createElement('canvas');
    tmp.width = W;
    tmp.height = H;
    const tctx = tmp.getContext('2d', { willReadFrequently: true }) ?? tmp.getContext('2d');
    if (!tctx) return paintAngledUnit(ctx, opts);

    // ④ 在同一坐标系里画：把原点平移到「这块小画布」上
    tctx.setTransform(1, 0, 0, 1, 0, 0);
    tctx.clearRect(0, 0, W, H);
    const m = (() => { try { return ctx.getTransform?.(); } catch { return undefined; } })();
    if (m) { tctx.setTransform(m.a, m.b, m.c, m.d, m.e - x0, m.f - y0); }
    else { tctx.setTransform(sx, 0, 0, sy, -x0, -y0); }

    paintAngledUnit(tctx, opts);

    // ⑤ 像素级后处理（mono=灰度；wax=橙黄）：就地改这一块的像素
    let img: ImageData | null = null;
    try {
      img = tctx.getImageData(0, 0, W, H);
    } catch {
      img = null;
    }

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (img) {
      recolorPixels(img, mode);
      // putImageData 会覆盖整块（含透明像素），所以放回离屏再以 source-over 合成 ——
      // 只让不透明像素盖上来，透明处保留原背景。
      tctx.putImageData(img, 0, 0);
      ctx.drawImage(tmp, x0, y0);
    } else {
      // 读不到像素（跨域/安全/旧环境）：直接把这块原样贴回（至少画出来）
      ctx.drawImage(tmp, x0, y0);
    }
    ctx.restore();
    // 命中框（给 unitOutlines.get / faces 用）：按 paintAngledUnit 的默认尺寸给
    // （环 rx 13、hitTop 27、血条底 4.6+2.8）—— 与不带滤镜时的 hitPoly 同口径。
    const hw = Math.max(13, 13) * opts.scale;
    const hTop = 27 * opts.scale;
    const hBot = 7.4 * opts.scale;
    return [
      [opts.x - hw, opts.y - hTop],
      [opts.x + hw, opts.y - hTop],
      [opts.x + hw, opts.y + hBot],
      [opts.x - hw, opts.y + hBot],
    ] as ReturnType<typeof paintAngledUnit>;
  }

  /** 像素后处理：mono=灰度；wax=蜡色（橙黄）。就地改 ImageData。 */
  function recolorPixels(img: ImageData, mode: 'mono' | 'wax'): void {
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      const r = d[i]!, g = d[i + 1]!, b = d[i + 2]!;
      const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      if (mode === 'mono') {
        const v = Math.round(y);
        d[i] = v; d[i + 1] = v; d[i + 2] = v;
      } else {
        // 蜡色（橙黄）：向暖黄偏——保留明度、把色相压向橙
        d[i] = Math.min(255, y * 1.28 + 18);
        d[i + 1] = Math.min(255, y * 1.02 + 6);
        d[i + 2] = Math.max(0, y * 0.55);
      }
    }
  }

  /**
   * 把主 ctx 上「以 (x,y)（场景坐标）为中心、约 40×60（×scale）的一小块区域」做像素后处理
   * （mono=灰度 / wax=蜡色）。兜底卡牌用。2026-12-17。
   */
  function recolorRegion(ctx: CanvasRenderingContext2D, x: number, y: number, scale: number, mode: 'mono' | 'wax'): void {
    let sx = 1, sy = 1;
    try {
      const m = ctx.getTransform?.();
      if (m) { sx = Math.abs(m.a) || 1; sy = Math.abs(m.d) || 1; }
    } catch { /* ignore */ }
    const rw = Math.ceil(31 * scale * sx);
    const rh = Math.ceil(52 * scale * sy);
    const px0 = Math.round(x * sx - rw / 2);
    const py0 = Math.round(y * sy - rh * 0.62);
    try {
      const img = ctx.getImageData(px0, py0, rw, rh);
      recolorPixels(img, mode);
      // 每次自建一块临时画布（不再复用全局 miniCanvas，2026-12-19 防御性加固）
      const mini = canvas.ownerDocument.createElement('canvas');
      mini.width = rw;
      mini.height = rh;
      const mctx = mini.getContext('2d');
      if (mctx) {
        mctx.putImageData(img, 0, 0);
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.drawImage(mini, px0, py0);
        ctx.restore();
      }
    } catch { /* 读不到像素（跨域/安全）→ 放弃着色 */ }
  }

  // 同一份玩家视图里转镜头、播放待机都不改变行动力。每个己方棋子只查一次光环，
  // 下一份视图即使复用了旧 Unit 对象也要重算，其他单位的移动同样能改变光环。
  const activities = new Map<Unit, UnitActivity>();
  function activityFor(state: GameState, unit: Unit): UnitActivity {
    const known = activities.get(unit);
    if (known) return known;
    const activity = unitActivity(state, unit);
    activities.set(unit, activity);
    return activity;
  }

  function paintUnit(
    ctx: CanvasRenderingContext2D,
    unit: Unit,
    state: GameState,
    selected: boolean,
    target: boolean,
    me?: string,
    trackHit: boolean | 'only' = true,
    attack?: AngledUnitPaintOpts['combat'],
    march?: MarchFrame,
    reaction?: Reaction,
    idle?: IdlePose,
  ): void {
    const def = state.unitTypes[unit.type]!;
    const center = (def.footprint ?? 1) / 2;
    const layer = unitLayer(state, unit);
    const airborne = layer === 'air';
    const submerged = layer === 'underwater';
    const offset = submerged && unitInLayerOn(state, boardIdOf(unit), unit.x, unit.y);
    // 规则位置始终是终点，只对画面中的脚点插值。每帧按当前相机重新投影。
    let u = unit.x + center, v = unit.y + center;
    const altitude = airborne ? 10 : 0;
    let lift = heightAt(state, unit.x, unit.y) + altitude;
    let facing: 1 | -1 = unit.owner === 'B' || unit.owner === 'D' ? -1 : 1;
    let heading = 0;
    if (march) {
      const { from, to, fraction } = march;
      u = from.x + center + (to.x - from.x) * fraction;
      v = from.y + center + (to.y - from.y) * fraction;
      const low = heightAt(state, from.x, from.y) + altitude, high = heightAt(state, to.x, to.y) + altitude;
      lift = low + (high - low) * fraction;
      const a = project(from.x + center, from.y + center, low);
      const b = project(to.x + center, to.y + center, high);
      if (Math.abs(b[0] - a[0]) > 0.01) facing = b[0] > a[0] ? 1 : -1;
      heading = Math.atan2(b[1] - a[1], b[0] - a[0]);
    }
    const [cx, cy] = project(u, v, lift);
    const pScale = cam.topDown ? 0.88 : perspAt(u, v, lift);
    // 绘制、轮廓与点击多边形共用偏移后的锚点。
    const x = cx - (offset ? 9 * pScale : 0);
    const groundY = cy + (offset ? 12 * pScale : 0);
    const unitBadge = latest?.ui?.unitBadges?.get(unit.id);
    const paintGroundAura = () => {
      if (!unitBadge || trackHit === 'only') return;
      ctx.save();
      ctx.translate(x, groundY + 1.5 * pScale);
      ctx.scale(pScale, pScale);
      if (unitBadge.tone === 'loan' || unitBadge.tone === 'both') {
        const ringColor = unitBadge.originOwner === 'A' ? '#e55c50' : '#4da3ff';
        ctx.strokeStyle = ringColor;
        ctx.lineWidth = 2;
        ctx.setLineDash([4.5, 2.5]);
        ctx.beginPath();
        ctx.ellipse(0, 0, 14.5, 6.2, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        if (unitBadge.tone === 'both') {
          ctx.strokeStyle = 'rgba(245, 196, 82, 0.85)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.ellipse(0, 0, 11.5, 4.7, 0, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else if (unitBadge.tone === 'hybrid') {
        ctx.strokeStyle = 'rgba(182, 120, 245, 0.85)';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.ellipse(0, 0, 13.8, 5.8, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(245, 200, 92, 0.65)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(0, 0, 15.8, 6.8, 0, 0, Math.PI * 2);
        ctx.stroke();
      } else if (unitBadge.tone === 'boss') {
        ctx.strokeStyle = 'rgba(224, 68, 52, 0.85)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.ellipse(0, 0, 16, 6.8, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(246, 201, 90, 0.85)';
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.ellipse(0, 0, 13, 5.4, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    };
    const badge = () => {
      if (submerged) {
        ctx.save();
        ctx.translate(x - 9 * pScale, groundY);
        ctx.scale(pScale, pScale);
        ctx.fillStyle = selected ? '#036b80' : '#084660';
        ctx.beginPath();
        ctx.arc(0, 0, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = target ? '#ff927b' : '#91e8ed';
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.fillStyle = '#fff';
        ctx.font = 'bold 10px "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('潜', 0, 0);
        ctx.restore();
        if (trackHit) {
          const left = x - 16 * pScale, right = x - 2 * pScale;
          const top = groundY - 7 * pScale, bottom = groundY + 7 * pScale;
          faces.push({ cell: { x: unit.x, y: unit.y }, unitId: unit.id,
            points: [[left, top], [right, top], [right, bottom], [left, bottom]] });
        }
      }
      if (unitBadge && trackHit !== 'only') {
        const label = unitBadge.tag;
        ctx.save();
        ctx.translate(x, groundY - 31 * pScale);
        ctx.scale(pScale, pScale);
        ctx.font = 'bold 9.5px "Microsoft YaHei", sans-serif';
        const tw = Math.max(14, ctx.measureText(label).width);
        const pw = tw + 8;
        const ph = 13.5;
        const bg =
          unitBadge.tone === 'loan'
            ? (unitBadge.originOwner === 'A' ? 'rgba(138, 38, 32, 0.92)' : 'rgba(24, 72, 118, 0.92)')
            : unitBadge.tone === 'both'
              ? 'rgba(66, 30, 96, 0.94)'
              : unitBadge.tone === 'boss'
                ? 'rgba(92, 18, 18, 0.94)'
                : 'rgba(52, 28, 86, 0.92)';
        const border =
          unitBadge.tone === 'loan'
            ? '#ffd97d'
            : unitBadge.tone === 'both' || unitBadge.tone === 'boss'
              ? '#f5c452'
              : '#d5a8ff';
        const fg = unitBadge.tone === 'loan' ? '#ffffff' : '#fff3cc';
        ctx.fillStyle = bg;
        ctx.strokeStyle = border;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.roundRect(-pw / 2, -ph / 2, pw, ph, 6.5);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = fg;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, 0, 0.3);
        ctx.restore();
      }
    };
    const isMine = me !== undefined && unit.owner === me;
    const activity = isMine ? activityFor(state, unit) : 'ready';
    const dim = !attack && !reaction && activity === 'done' && !selected && !target;

    /*
     * 雕像美术（2026-12-17）：单位级 `custom['statue:artId']` 优先于兵种级 artId；
     * 雕像一律 mono（全灰）。
     */
    /*
     * 具体单位的美术（2026-12-18）：统一走 `unitArtIdOf`——任意 `*:artId` 单位级键优先，
     * 再兵种 artId，再变体剥离。渲染层和右侧属性卡头像读同一份。
     */
    const artId = unitArtIdOf(unit.type, def.artId, unit.custom as Record<string, unknown> | undefined);
    const mono = unit.type === 'statue';
    if (hasAngledUnitArt(artId)) {
      /*
       * 美术缩放（`def.artScale`，默认 1）：2026-12-15 用户给 4-4 头目「船督」放大一圈用。
       * 只乘在美术的 scale 上（命中框跟着放大）；规则、占地、数值都不变。
       * 俯视时 `fitToCell` 也同比放大，不然会被"塞进一格"的钳制吃回去。
       */
      /*
       * 不灭孽蜥：每次重生（adapt.hpMul ×2）美术**线性放大一点**（2026-12-17 作者："每次重生都线性变放大一些，不用管会不会超出格子"）。
       * 重生次数 = log2(hpMul)；每重生一次 +10%：hpMul 1/2/4/8/16 → scale 1 / 1.10 / 1.20 / 1.30 / 1.40 …
       */
      const rebirthScale = unit.type === 'immortal-lizard'
        ? 1 + 0.10 * Math.log2(Math.max(1, Number((unit.custom as Record<string, unknown> | undefined)?.['lizard:adapt']
            ? ((unit.custom as Record<string, unknown>)['lizard:adapt'] as { hpMul?: number }).hpMul ?? 1
            : 1)))
        : 1;
      const artScale = (def.artScale ?? 1) * rebirthScale;
      if (march) {
        ctx.save();
        ctx.translate(x, groundY);
        ctx.rotate(heading);
        ctx.scale(pScale, pScale);
        paintTrail(ctx, march);
        ctx.restore();
      }
      const opts: AngledUnitPaintOpts = {
        typeId: artId,
        combat: attack,
        march,
        pose: march?.pose,
        reaction,
        idle: idle ?? march?.marchIdle,
        bare: reaction?.fatal || (attack?.defeated && !attack.motion.counter && attack.elapsed >= attack.motion.impactMs),
        owner: unit.owner,
        hp: unit.hp,
        /*
         * 分母用 `maxHpOf`（基础 + `maxHpBonus`），**不是 `def.maxHp`**。
         * 这里才是地图血条的真正入口——`angled-units` 那个渲染器只是
         * 按传进来的 maxHp 画。用 def.maxHp 的话，有额外血量的兵
         * （修士按境界加血、肉鸽强化、关卡个体化血量）会显示成满格，
         * 而右侧属性卡（走 `maxHpOf`）是对的 —— 两边对不上（2026-12-14 修）。
         */
        maxHp: maxHpOf(state, unit),
        extraHp: extraHpOf(unit),
        selected,
        target,
        dim,
        isMine,
        activity,
        airborne,
        ascended: unit.extraAbilities?.includes(ASCENDED),
        scale: pScale * artScale,
        fitToCell: cam.topDown ? BASE_SCALE * artScale : undefined,
        x,
        y: groundY,
        facing,
        modules: modulesOf(unit),
        offlineModules: modulesOf(unit).length ? offlineModules(state, unit) : undefined,
        footprint: def.footprint,
        // 扩展画笔要读自己的数据（修真读境界），核心不解释——只把对象递过去
        unit,
        // 时钟：同为透传，核心不认识它的含义（8 级大乘的七彩流光要用）
        time: frameTimeSec,
        mono,
      };
      /*
       * 滤镜（2026-12-17 用户「颜色还是没变」）：**不能** 在外层设 ctx.filter 再调 paintAngledUnit——
       * paintAngledUnit 内部（custom 画笔那一段）会 `ctx.restore(); ctx.save()`（恢复外层状态），
       * 把 filter 冲掉。改成：先画到**离屏 canvas**（原样），再用主 ctx 的 filter 把离屏图 drawImage 贴上去
       * —— filter 在 drawImage 这一刻生效。
       */
      const tiles = trackHit === true && !submerged && !mono && unit.type !== 'wax-effigy' ? orbitSymbols : undefined;
      let hitPoly: ReturnType<typeof paintAngledUnit>;
      let outline = tiles?.outlines.get(unit);
      if (trackHit === 'only' || tiles) {
        hitPoly = angledUnitHitQuad(opts);
        if (tiles) {
          const box = bounds(hitPoly);
          let stamp = tiles.poses.get(unit.id);
          // 没有待机贴图时按外观复用拖转贴图。单独计数，避免大量待机单位挤掉静态兵种的缓存。
          if (!stamp && artScale === 1 && center === 0.5 && state.units.length >= 15 &&
              !unitArtUsesInstance(artId)) {
            outline ??= unitOutlines.get(opts, box);
            if (outline) {
              stamp = tiles.still.get(outline);
              if (!stamp && tiles.still.size < 256) {
                // 固定采样位置与倍率，不能让最先转进视口的兵决定全队清晰度。
                const local = { ...opts, x: 0, y: 0, scale: 1 };
                ctx.save();
                ctx.setTransform(1, 0, 0, 1, 0, 0);
                stamp = unitStamp(ctx, bounds(angledUnitHitQuad(local)), c => paintAngledUnit(c, local));
                ctx.restore();
                if (stamp) tiles.still.set(outline, stamp);
              }
            }
          }
          paintGroundAura();
          if (stamp) stamp(ctx, box);
          else paintAngledUnit(ctx, opts);
          badge();
        }
      } else {
        const spawnPose = !trackHit && uiMotionAllowed(canvas) ? heroFx.unitSpawnPose(unit.id, performance.now()) : undefined;
        if (spawnPose && spawnPose.alpha <= 0.01) {
          hitPoly = angledUnitHitQuad(opts);
        } else if (spawnPose) {
          ctx.save();
          ctx.globalAlpha *= spawnPose.alpha;
          ctx.translate(x, groundY + spawnPose.offsetY * pScale);
          ctx.scale(spawnPose.scaleX, spawnPose.scaleY);
          ctx.translate(-x, -groundY);
          paintGroundAura();
          hitPoly = paintColoredUnit(ctx, opts, mono ? MONO_MODE : unit.type === 'wax-effigy' ? WAX_MODE : undefined);
          badge();
          ctx.restore();
        } else {
          paintGroundAura();
          hitPoly = paintColoredUnit(ctx, opts, mono ? MONO_MODE : unit.type === 'wax-effigy' ? WAX_MODE : undefined);
          badge();
        }
      }
      if (trackHit) {
        if (!cam.topDown) outline ??= unitOutlines.get(opts, bounds(hitPoly));
        if (tiles && outline) tiles.outlines.set(unit, outline);
        const sprite = outline && { outline, x, y: groundY, scale: pScale * artScale };
        faces.push({ cell: { x: unit.x, y: unit.y }, points: hitPoly, sprite, unitId: unit.id });
      }
      return;
    }

    const y = groundY + (cam.topDown ? 15.5 : 0);
    /*
     * 无画师走兜底卡牌（2026-12-17）：雕像/蜡像也要着色 —— 照常画，画完对块区域做**像素后处理**
     * （ctx.filter 不靠谱：部分环境/合成会把 filter 吞掉）。
     */
    const cardMode: 'mono' | 'wax' | undefined = mono ? MONO_MODE : unit.type === 'wax-effigy' ? WAX_MODE : undefined;
    /*
     * 2026-12-20 作者：**兜底字牌按占地边长等比放大**（3×3 的海鳗字牌应是 3 倍大，
     * 不是和 1×1 民兵一样大）。在「已有坐标 × pScale」之上再乘一个 fp：
     * 整张牌（框、顶部色条、汉字、血条、角标、命中框）一起放大。
     *
     * ⚠️ 缩放中心必须放在**牌面自己的中心** (x, y-16)，不能放锚点 (x, y)：
     * 第一次写错成以锚点为中心，缩放后牌心被抬到 y - 16·fp，汉字跟着跑出卡框、
     * 在牌上方一截（用户截图：汉字和卡片错位）。2026-12-20 二次修正。
     * 1×1 时 fp=1 与原样逐像素一致。
     */
    const fp = Math.max(1, def.footprint ?? 1);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(pScale, pScale);
    ctx.translate(-x, -y);
    if (dim) ctx.globalAlpha = 0.72;

    /*
     * 缩放中心：牌面的几何中心 (x, y-16)（原字牌卡框 top=-28..-3 的中点）。
     * 以它为中心把整张牌按 fp 放大——框、汉字、顶部色条、血条、角标全部
     * 各就各位；若错以锚点 (x, y) 为中心放大，牌心会被抬到 y-16·fp，
     * 汉字跑出卡框、在牌上方一截（2026-12-20 用户截图：汉字和卡片错位）。
     */
    const cx0 = x;
    const cy0 = y - 16;
    ctx.save();
    ctx.translate(cx0, cy0);
    ctx.scale(fp, fp);
    ctx.translate(-cx0, -cy0);

    // 落地投影（空军投影偏下以体现悬空感）；画在缩放框外，不受 fp 影响
    ctx.fillStyle = airborne ? '#2d271e42' : '#352e2460';
    ctx.beginPath();
    ctx.ellipse(x, y + (airborne ? 6 : 1) * fp, airborne ? 9 : 11 * fp, airborne ? 3.2 : 4 * fp, 0, 0, Math.PI * 2);
    ctx.fill();

    // 卡片几何（以锚点为原点）：卡框 top=-28..-3，字 y=-14，血条 y=-7；
    // 上面的 fp 缩放已把整张牌以牌心 (x, y-16) 为中心放大，3×3 的牌向四周扩出去。
    const bx = x;
    const by = y;
    // 卡片主体
    ctx.beginPath();
    ctx.roundRect(bx + UNIT_CARD.left, by + UNIT_CARD.top, UNIT_CARD.width, UNIT_CARD.height, UNIT_CARD.radius);
    ctx.fillStyle = selected ? '#dceff6' : target ? '#fae8df' : dim ? '#ebe5d3' : '#f9f3df';
    ctx.fill();
    ctx.strokeStyle = selected ? '#23678d' : target ? '#b93831' : (seatColorOf(state, unit.owner) ?? teams[unit.owner]);
    ctx.lineWidth = selected || target ? 3 : UNIT_CARD.stroke;
    ctx.stroke();

    // 顶部阵营色条
    ctx.fillStyle = dim ? '#969081' : (seatColorOf(state, unit.owner) ?? teams[unit.owner]);
    ctx.fillRect(bx - 8, by - 26, 16, 2);

    if (isMine) paintActivity(ctx, bx + 9.5, by - 24.5, activity);

    // 兵种汉字
    ctx.fillStyle = dim ? '#585850' : '#262a22';
    ctx.font = 'bold 17px "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(def.short, bx, by - 14);

    // 生命条与额外护盾条（跟着字牌一起按 fp 放大）
    /*
     * ⚠️ 分母必须是 `maxHpOf`，**不是 `def.maxHp`**（2026-12-14 修）。
     *
     * `def.maxHp` 只是兵种表里的基础值。单位身上还有 `maxHpBonus`
     * （修士按境界加的血、肉鸽的强化、关卡的个体化血量），
     * 属性卡那边一直用的是 `maxHpOf = 基础 + bonus`——所以同一个兵
     * **地图血条和右侧属性卡会对不上**：卡上 100/140，地图上却是一条满格。
     *
     * 这个 bug 只有在"有额外血量的兵"身上才看得见，而基础兵种全是
     * bonus 0，所以一直没暴露。
     */
    const hpMax = paintedState ? maxHpOf(paintedState, unit) : def.maxHp;
    ctx.fillStyle = '#ddd1b5';
    ctx.fillRect(bx - 9, by - 7, 18, 2.2);
    ctx.fillStyle = unit.hp * 2 > hpMax ? '#55906a' : '#ba623f';
    ctx.fillRect(bx - 9, by - 7, 18 * Math.max(0, Math.min(1, unit.hp / Math.max(1, hpMax))), 2.2);
    if (extraHpOf(unit) > 0) {
      ctx.fillStyle = '#43a8d8';
      ctx.fillRect(bx - 9, by - 9.4, Math.min(18, 18 * (extraHpOf(unit) / Math.max(1, hpMax))), 1.6);
    }

    // 可攻击目标角标准星
    if (target) {
      ctx.strokeStyle = '#c4322b';
      ctx.lineWidth = 1.6;
      strokeLine(ctx, [bx - 15, by - 24], [bx - 15, by - 30], '#c4322b', 1.6);
      strokeLine(ctx, [bx - 15, by - 30], [bx - 9, by - 30], '#c4322b', 1.6);
      strokeLine(ctx, [bx + 15, by - 24], [bx + 15, by - 30], '#c4322b', 1.6);
      strokeLine(ctx, [bx + 15, by - 30], [bx + 9, by - 30], '#c4322b', 1.6);
    }

    ctx.restore();
    ctx.restore();
    // 字牌整体缩放倍数 = 透视 × fp；下面命中框与 sprite 用它，与画面逐点对上。
    const cardScale = pScale * fp;
    if (cardMode) recolorRegion(ctx, x, y, cardScale, cardMode);
    badge();
    if (trackHit) {
      // 卡心在 (x, y-16)（缩放后不动，只放大卡框）：sprite 的 outline 以卡心为缩放中心
      const sprite = cam.topDown ? undefined : { outline: cardShape, x, y: y - 16, scale: cardScale };
      const l = x + UNIT_CARD.left * cardScale;
      const r = l + UNIT_CARD.width * cardScale;
      const t = (y - 16) + (UNIT_CARD.top + 16) * cardScale;
      const b = t + UNIT_CARD.height * cardScale;
      faces.push({
        cell: { x: unit.x, y: unit.y },
        points: [[l, t], [r, t], [r, b], [l, b]],
        sprite,
        unitId: unit.id,
      });
    }
  }

  /** 实时悬停格高亮（直接叠在合成帧上，鼠标滑过零重建成本） */
  function paintHoverOverlay(ctx: CanvasRenderingContext2D): void {
    if (!hoverCell || !paintedState) return;
    const { x, y } = hoverCell;
    if (x < 0 || y < 0 || x >= paintedState.w || y >= paintedState.h) return;
    const idxCell = y * paintedState.w + x;
    const bz = blackoutHeights.get(idxCell);
    const elev = bz !== undefined ? bz : heightAt(paintedState, x, y);
    const poly = cityWalkSurfaces.get(idxCell)?.points ?? cellSurfaces.get(idxCell)?.points ?? rhombus(x, y, 1, elev);
    const isReach = Boolean(latest?.ui?.reach?.includes(idxCell));
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(...poly[0]!);
    for (const p of poly.slice(1)) ctx.lineTo(...p);
    ctx.closePath();
    ctx.fillStyle = isReach ? 'rgba(61,142,203,0.22)' : bz !== undefined ? 'rgba(130,170,210,0.20)' : 'rgba(255,253,245,0.18)';
    ctx.fill();
    ctx.strokeStyle = isReach ? '#1c6ca3' : bz !== undefined ? 'rgba(176,204,232,0.52)' : 'rgba(42,50,42,0.52)';
    ctx.lineWidth = isReach ? 1.8 : 1.25;
    ctx.stroke();
    ctx.restore();
  }

  // 视图和镜头变化时重建静态前景。战术高亮、鼠标与动态水面独立合成。
  const staticCanvas = canvas.ownerDocument.createElement('canvas');
  const staticCtx = staticCanvas.getContext('2d');
  let waterCells: AnimatedWaterCell[] = [];
  let cachedBottom: Point[] = [];
  let sceneCache: { idle: boolean; pixels: number; art: number; view: PlayerView; camera: AngledCamera; ui?: BoardUi } | undefined;
  /** 城 4 格全被占时的命中兜底表（2026-12-16）：见 paintCity 处 `cityHitCells` 的注释 */
  let cityHitCache: Map<string, Cell> = new Map();
  let stillWater = false;
  let waterGridInStatic = false;
  let waterBase: {
    source?: AnimatedWaterCell[];
    ctx: CanvasRenderingContext2D;
    edges: { cell: AnimatedWaterCell; cutaways: WaterCutaway[] }[];
  } | undefined;
  type OverlaySite = { order: number; points: readonly Point[] };
  type Surface = OverlaySite & { x: number; y: number; z: number };
  type DrawOverlay = (ctx: CanvasRenderingContext2D) => void;
  let cellSurfaces = new Map<number, Surface>();
  let cityWalkSurfaces = new Map<number, Surface>();
  const idleBudget = createIdleBudget();
  const idleBounds: FaceBounds[] = [];
  let idleTime: number | undefined;
  let lastIdleEnvKey = '';
  let unitSymbols = new Map<string, { dynamic?: boolean; idle?: ReturnType<typeof idlePainter>; idleKey?: string; at: OverlaySite; paint: (ctx: CanvasRenderingContext2D, selected: boolean, target: boolean) => void }>();
  let orbitSymbols: {
    poses: Map<string, UnitStamp>;
    still: Map<AngledUnitOutline, UnitStamp>;
    outlines: Map<Unit, AngledUnitOutline>;
    trees: Map<string, HTMLCanvasElement>;
    fog?: { direction: number; heights: Map<number, number>; alphas: Map<number, number> };
    terrain?: GameState;
    art: number;
  } | undefined;
  let scrollUntil = 0;
  let interactionUntil = 0;

  // 悬停按已有的落点面定位，点兵和缩放优先保留焦点附近的呼吸动作。
  // 镜头拖动仍直接复用整帧，停手后按当前时刻恢复，不补算跳过的动作。
  function interactionFocus(area?: FaceBounds): FaceBounds | undefined {
    if (!interactionUntil || !idleBounds.length || performance.now() >= interactionUntil) return;
    const idx = hoverCell ? hoverCell.y * grid.w + hoverCell.x : -1;
    const selected = latest?.ui?.selectedId;
    const site = cityWalkSurfaces.get(idx) ?? cellSurfaces.get(idx) ?? (selected ? unitSymbols.get(selected)?.at : undefined);
    const box = site ? bounds(site.points) : area ?? viewportBounds(0) ?? { l: 0, r: scene.w, t: 0, b: scene.h };
    const x = (box.l + box.r) / 2, y = (box.t + box.b) / 2, radius = 4 * BASE_SCALE;
    return { l: x - radius, r: x + radius, t: y - radius, b: y + radius };
  }

  function prioritizeInteraction(): void {
    interactionUntil = performance.now() + 190;
  }
  let citySymbols = new Map<string, { at: OverlaySite; paint: (ctx: CanvasRenderingContext2D, selected: boolean, target: boolean) => void }>();
  const cityBadges = new Map<string, { at: OverlaySite; hit: Face; paint: (ctx: CanvasRenderingContext2D, selected: boolean, target: boolean) => Face }>();
  let faceBoxes: FaceBounds[] = [];
  let faceIndex: ReturnType<typeof createBoardFaceIndex> | undefined;
  const overlays: Array<{ order: number; paint: DrawOverlay; extent?: FaceBounds }> = [];
  const extraHits = new Map<number, Array<{ face: Face; box: FaceBounds }>>();
  let rafId = 0;
  let frameRequested = false;
  let lastFrameAt = 0;

  // 独立保存地形与落在地形绘制顺序中的城体、驻军和场景装饰。
  // 画布大小沿用现有的 800 万像素预算，每个渲染器只保留当前场景。
  let groundBitmap: HTMLCanvasElement | undefined;
  let groundCache: {
    key: string;
    faces: Face[];
    surfaces: typeof cellSurfaces;
    walks: typeof cityWalkSurfaces;
    units: typeof unitSymbols;
    cities: typeof citySymbols;
    waterCells: AnimatedWaterCell[];
    waterBodies: WaterBodyInfo[];
    seams: typeof boardSeams;
  } | undefined;

  function clearGroundCache(): void {
    groundCache = undefined;
    if (groundBitmap) groundBitmap.width = groundBitmap.height = 1;
    groundBitmap = undefined;
  }

  function copyPixels(target: CanvasRenderingContext2D, source: HTMLCanvasElement): void {
    target.save();
    target.setTransform(1, 0, 0, 1, 0, 0);
    target.drawImage(source, 0, 0);
    target.restore();
  }

  function groundSignature(
    view: PlayerView,
    terrain: GameState,
    visible: ReadonlySet<number>,
    bedAt: (i: number) => Terrain | undefined,
    garrison: readonly Unit[],
    ui: BoardUi | undefined,
  ): string {
    const state = view.state;
    const ground = terrain.tiles.map((tile, i) => {
      const dmg = tile.terrain === 'bridge' ? bridgeDamageRatio(tile) : 0;
      const bKey = tile.terrain === 'bridge'
        ? `${bedAt(i)}:${bridgeVisualKind(tile, terrain)}:${dmg > 0.45 ? 2 : dmg > 0.12 ? 1 : 0}`
        : '';
      return [
        tile.terrain,
        bKey,
        !state.fog || visible.has(i) ? 1 : view.terrainHidden && view.rememberedTiles.has(i) ? 2 : 0,
      ].join('/');
    }).join(',');
    return JSON.stringify([
      /*
       * ⚠️ **画布像素尺寸必须进签名**（2026-12-12 用户报的）。
       *
       * 这个签名决定静态层要不要重建。原来只有 cam.yaw / cam.tilt / cam.topDown：
       * 鼠标滚轮缩放改的是**位图尺寸**，模型没动、视角没动 → 签名不变 →
       * 静态层被判没变，继续用旧位图 → 尺寸对不上，贴图全没了。
       * 旋转会改 cam.yaw，签名一变就重建，所以转一下就好了。
       *
       * 尺寸放进签名之后，缩放就会触发重建，不需要转。
       */
      staticCanvas.width, staticCanvas.height, unitArtRevision,
      grid.w, grid.h, cam.yaw, cam.tilt, cam.topDown, state.fog, view.terrainHidden, sceneCache?.idle, ui?.me, waterGridInStatic,
      ground, state.cities, [...view.rememberedCities], state.marks, state.drops, state.chests, state.mineSites,
      // 城格上的地面物品（城市层之后重画的那一层）也要进签名：捡走/新掉进去都要重建静态层
      cityDropCells(state, state.cities, view.board),
      garrison.map((unit) => [unit, state.unitTypes[unit.type], inMotion(unit.id)]),
      ui?.boardView ? [...ui.boardView] : null,
      ui?.boardGlyph ? [...ui.boardGlyph] : null,
      // 方向层也要进签名：箭头是"相机转了该重画"的东西，漏了它会留在旧角度上
      ui?.boardArrow ? [...ui.boardArrow].map(([i, d]) => `${i}:${d.x},${d.y}`) : null,
      // 林海破土期间跳过静态树群，破土结束立即重烘静态层
      heroFx.hasRisingForest(performance.now()) ? 1 : 0,
    ]);
  }
  const heroFx = createHeroFxController();
  let effectView: PlayerView | undefined;
  let effectStart = 0;
  let motionEffects: Pick<BoardUi, 'movePath' | 'impacts' | 'hpDrops'> | undefined;
  const effectDuration = 620;
  let combat: BoardUi['combat'];
  let volley: BoardUi['volley'];
  let marching: March | undefined;

  function makeHeroProjector(): TileProjector {
    const state = paintedState!;
    const seen = state.fog ? new Set(latest?.view.visible) : undefined;
    const c0 = project(grid.w * 0.5, grid.h * 0.5, 0);
    const c1 = project(grid.w * 0.5 + 1, grid.h * 0.5, 0);
    const c2 = project(grid.w * 0.5, grid.h * 0.5 + 1, 0);
    const tilePx = (Math.hypot(c1[0] - c0[0], c1[1] - c0[1]) + Math.hypot(c2[0] - c0[0], c2[1] - c0[1])) * 0.5;
    return {
      projectCell: (x, y, lift = 0) => {
        const z = heightAt(state, x, y) + lift;
        const [px, py] = project(x + 0.5, y + 0.5, z);
        return { x: px, y: py, scale: cam.topDown ? 0.88 : perspAt(x + 0.5, y + 0.5, z) };
      },
      tilePx: Math.max(12, tilePx),
      isVisible: (x, y) => !seen || seen.has(y * grid.w + x),
    };
  }

  function inMotion(id: string): boolean {
    return marching?.id === id || !!volley?.shooters.has(id) || !!volley?.victims.has(id) ||
      (!!combat && ((combat.kind >= 0 && combat.attacker.id === id) || combat.target?.id === id || combat.splash.has(id)));
  }

  function combatAnchor(terrain: GameState, x: number, y: number, size: number, unit?: Unit) {
    const layer = unit && unitLayer(terrain, unit);
    const offset = unit && layer === 'underwater' && unitInLayerOn(terrain, boardIdOf(unit), x, y);
    const lift = heightAt(terrain, x, y) + (layer === 'air' ? 10 : 0);
    const u = x + size / 2, v = y + size / 2;
    const [px, py] = project(u, v, lift);
    const scale = cam.topDown ? 0.88 : perspAt(u, v, lift);
    return { x: px - (offset ? 9 * scale : 0), y: py + (offset ? 12 * scale : 0), scale };
  }

  function paintVolley(elapsed: number): void {
    const plan = volley;
    const terrain = paintedState;
    if (!plan || !terrain) return;
    for (const [id, { unit, injury, sourceX, sourceY }] of plan.victims) {
      if (marching?.id === id && elapsed < marching.durationMs) continue;
      const at = combatAnchor(terrain, unit.x, unit.y, terrain.unitTypes[unit.type].footprint ?? 1, unit);
      const from = combatAnchor(terrain, sourceX, sourceY, 1);
      const shown = elapsed < injury.start || injury.fatal ? unit : terrain.units.find(u => u.id === id);
      if (!shown) continue;
      paintUnit(ctx, shown, terrain, latest?.ui?.selectedId === id, false, latest?.ui?.me, false,
        undefined, undefined, reactionAt(injury, elapsed, Math.sign(at.x - from.x) || 1));
    }
    for (const { motion, startMs } of plan.shots) {
      const unit = motion.attacker;
      const target = combatAnchor(terrain, motion.x, motion.y, motion.size, motion.target);
      paintUnit(ctx, unit, terrain, latest?.ui?.selectedId === unit.id, false, latest?.ui?.me, false,
        { motion, elapsed: Math.max(0, elapsed - startMs), target, defeated: false });
    }
  }

  function paintCombat(now: number): void {
    const m = combat;
    const terrain = paintedState;
    if (!m || !terrain) return;
    const elapsed = Math.max(0, now - effectStart);
    const anchor = (x: number, y: number, size: number, unit?: Unit) => combatAnchor(terrain, x, y, size, unit);
    const a = m.attacker;
    const source = anchor(a.x, a.y, terrain.unitTypes[a.type]?.footprint ?? 1, a);
    const dest = anchor(m.x, m.y, m.size, m.target);
    const age = (elapsed - m.impactMs) / m.msPerSecond;
    // 死亡单位只画上一帧的可见快照，不登记点击面，也不写回规则状态。
    const previous = m.target;
    if (previous) {
      const target = age < 0 || m.wound?.fatal ? previous : terrain.units.find(u => u.id === previous.id);
      if (target && terrain.unitTypes[target.type]) {
        const dir = Math.sign(dest.x - source.x) || (previous.owner === 'B' || previous.owner === 'D' ? 1 : -1);
        const reaction = reactionAt(m.wound, elapsed, dir);
        const replying = m.reply && elapsed >= m.reply.startMs;
        const recoil = !replying && !m.wound && age > 0 && age < .35 ? 2.6 * Math.sin(age * Math.PI / .35) : 0;
        ctx.save();
        ctx.translate(recoil * dir, -recoil * .5);
        paintUnit(ctx, target, terrain, latest?.ui?.selectedId === target.id, false, latest?.ui?.me, false,
          replying && m.reply ? {
            motion: m.reply.motion, elapsed: elapsed - m.reply.startMs, target: source, defeated: false,
          } : undefined, undefined, reaction);
        ctx.restore();
      }
    }
    for (const { unit, injury } of m.splash.values()) {
      const victim = age < 0 || injury.fatal ? unit : terrain.units.find(u => u.id === unit.id);
      if (!victim || !terrain.unitTypes[victim.type]) continue;
      const at = anchor(unit.x, unit.y, terrain.unitTypes[victim.type].footprint ?? 1, unit);
      const dir = Math.sign(at.x - dest.x) || Math.sign(at.x - source.x) || 1;
      paintUnit(ctx, victim, terrain, latest?.ui?.selectedId === unit.id, false, latest?.ui?.me, false,
        undefined, undefined, reactionAt(injury, elapsed, dir));
    }
    if (m.kind < 0) return;
    const attacker = terrain.units.find(u => u.id === a.id);
    const shown = elapsed < (m.counter?.start ?? m.impactMs) || !attacker ? a : attacker;
    if (terrain.unitTypes[shown.type]) {
      // 攻击画笔中的局部正向指向目标，反击的冲量向后。
      paintUnit(ctx, shown, terrain, latest?.ui?.selectedId === a.id, false, latest?.ui?.me, false,
        { motion: m, elapsed, target: dest, defeated: !attacker }, undefined, reactionAt(m.counter, elapsed, Math.sign(source.x - dest.x) || -1));
    }
  }

  function hasMotionEffects(now: number): boolean {
    return (!!marching || !!combat || !!volley || heroFx.isActive(now) || (!!motionEffects && now - effectStart < effectDuration)) && uiMotionAllowed(canvas);
  }

  let sceneAnimated = false;
  // 画笔登记的持续动画（如血核、影主和大乘修士）使用比普通待机更高的刷新率。
  function hasAnimatedUnits(): boolean {
    return sceneAnimated && uiMotionAllowed(canvas);
  }

  function captureMotionEffects(view: PlayerView, ui?: BoardUi): void {
    if (view === effectView) return;
    const now = performance.now();
    const combatHint =
      ui?.combat?.board === view.board
        ? {
            attackerId: ui.combat.attacker.id,
            x: ui.combat.x,
            y: ui.combat.y,
            impactMs: ui.combat.impactMs,
            skill: ui?.skillHint?.board === view.board ? ui.skillHint : undefined,
          }
        : ui?.skillHint?.board === view.board
          ? {
              attackerId: ui.skillHint.unitId,
              x: ui.skillHint.x ?? 0,
              y: ui.skillHint.y ?? 0,
              skill: ui.skillHint,
            }
          : undefined;
    if (staticCtx && uiMotionAllowed(canvas) && !canvas.ownerDocument.hidden) {
      heroFx.capture(effectView, view, now, combatHint);
    }
    volley = staticCtx && ui?.volley?.board === view.board && uiMotionAllowed(canvas) && !canvas.ownerDocument.hidden
      ? ui.volley : undefined;
    marching = volley?.march ?? (staticCtx && ui?.movePath && !ui.combat && uiMotionAllowed(canvas) && !canvas.ownerDocument.hidden
      ? planMarch(effectView, view, ui.movePath, ui.me, ui.moveBudgetMs)
      : undefined);
    effectView = view;
    effectStart = now;
    combat = staticCtx && ui?.combat?.board === view.board && uiMotionAllowed(canvas) ? ui.combat : undefined;
    motionEffects = ui && (ui.movePath?.size || ui.impacts?.size || ui.hpDrops?.size)
      ? { movePath: ui.movePath, impacts: ui.impacts, hpDrops: ui.hpDrops }
      : undefined;
  }

  function paintMotionEffects(ctx: CanvasRenderingContext2D): void {
    const now = performance.now();
    if (!paintedState || !hasMotionEffects(now) || !motionEffects) return;
    const age = now - effectStart - (combat?.impactMs ?? volley?.impactMs ?? 0);
    if (age < 0 || age >= effectDuration) return;
    const fade = 1 - age / effectDuration;
    const ground = (x: number, y: number) => project(x + 0.5, y + 0.5, heightAt(paintedState!, x, y));
    const seen = paintedState.fog ? new Set(latest?.view.visible) : undefined;
    const visible = (x: number, y: number) => !seen || seen.has(y * paintedState!.w + x);
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.setLineDash([3, 2]);
    for (const [id, path] of motionEffects.movePath ?? []) {
      if (marching?.id === id) continue;
      for (let i = 1; i < path.length; i++) {
        const from = path[i - 1]!;
        const to = path[i]!;
        if (visible(from.x, from.y) && visible(to.x, to.y)) {
          strokeLine(ctx, ground(from.x, from.y), ground(to.x, to.y), '#1b749d', 2);
        }
      }
    }
    ctx.setLineDash([]);
    for (const [id, strength] of motionEffects.impacts ?? []) {
      if (combat?.attacker.id === id && combat.counter && now - effectStart < combat.counter.start) continue;
      const unit = paintedState.units.find((u) => u.id === id);
      if (!unit || !visible(unit.x, unit.y)) continue;
      const [x, y] = ground(unit.x, unit.y);
      const radius = 8 + (1 - fade) * 8;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.strokeStyle = strength >= 0.9 ? '#b33a30' : '#a9651f';
      ctx.lineWidth = 2;
      ctx.stroke();
      const before = motionEffects.hpDrops?.get(id);
      /*
       * 分母同样要用 `maxHpOf`（2026-12-14 一起修）：
       * 这是"刚刚掉了多少血"的红条动画，按 `def.maxHp` 算的话，
       * 有额外血量的单位掉血动画会画在错误的位置/长度。
       */
      const maxHp = maxHpOf(paintedState, unit);
      if (before !== undefined && maxHp) {
        const current = Math.max(0, Math.min(1, unit.hp / maxHp));
        ctx.fillStyle = '#cc7944';
        ctx.fillRect(x - 8 + current * 16, y + 5, Math.max(0, before - current) * 16, 2);
      }
    }
    ctx.restore();
  }
  const animOrigin = typeof performance !== 'undefined' ? performance.now() : 0;

  function stopAnimation(): void {
    const win = canvas.ownerDocument.defaultView;
    if (rafId && win && typeof win.cancelAnimationFrame === 'function') {
      win.cancelAnimationFrame(rafId);
    }
    rafId = 0;
    frameRequested = false;
  }

  function canAnimateWater(state: GameState): boolean {
    return waterCells.length > 0 && waterMotionAllowed(state);
  }

  function waterMotionAllowed(_state: GameState): boolean {
    // 用 `grid`（当前这张图），不是 `state.w`（地球的宽高）——见文件里 `grid` 的说明
    if (grid.w * grid.h > 1024) return false;
    const win = canvas.ownerDocument.defaultView;
    if (!win || typeof win.requestAnimationFrame !== 'function') return false;
    return uiMotionAllowed(canvas);
  }

  function waterCutawaysOf(cell: AnimatedWaterCell): WaterCutaway[] {
    if (!cell.eastEdge && !cell.westEdge && !cell.southEdge && !cell.northEdge) return [];
    const { x, y } = cell;
    const sides = sidesAt(x, y, 1);
    const faces: WaterCutaway[] = [];
    if (cell.eastEdge && sides.east) faces.push({ cell, edge: [x + 1, y, x + 1, y + 1, 'east'] });
    if (cell.westEdge && sides.west) faces.push({ cell, edge: [x, y, x, y + 1, 'west'] });
    if (cell.southEdge && sides.south) faces.push({ cell, edge: [x, y + 1, x + 1, y + 1, 'south'] });
    if (cell.northEdge && sides.north) faces.push({ cell, edge: [x, y, x + 1, y, 'north'] });
    return faces;
  }

  function paintWaterCutaways(ctx: CanvasRenderingContext2D, cutaways: readonly WaterCutaway[], timeSec: number): void {
    for (const { cell, edge } of cutaways) {
      paintWaterCutawayFace(ctx, cell.terrain, ...edge, cell.dark, timeSec);
    }
  }

  function prepareWaterBase(state: GameState) {
    if (waterBase?.source === waterCells) return waterBase;
    if (!waterBase) {
      const buffer = canvas.ownerDocument.createElement('canvas').getContext('2d');
      if (!buffer) return undefined;
      waterBase = { ctx: buffer, edges: [] };
    }
    const { ctx: buffer } = waterBase;
    if (buffer.canvas.width !== canvas.width) buffer.canvas.width = canvas.width;
    if (buffer.canvas.height !== canvas.height) buffer.canvas.height = canvas.height;
    buffer.setTransform(canvas.width / scene.w, 0, 0, canvas.height / scene.h, 0, 0);
    buffer.clearRect(0, 0, scene.w, scene.h);
    waterBase.edges = [];
    for (const cell of waterCells) {
      const cutaways = waterCutawaysOf(cell);
      if (cutaways.length) waterBase.edges.push({ cell, cutaways });
      else paintWaterBaseTile(buffer, cell.x, cell.y, cell.terrain, state, cell.meta);
    }
    waterBase.source = waterCells;
    return waterBase;
  }

  function clearWaterBase(): void {
    if (!waterBase) return;
    const layer = waterBase.ctx.canvas;
    layer.width = layer.height = 1;
    waterBase = undefined;
  }

  // 只裁剪已经完整绘过的棋盘的连续动画帧。滚动时屏幕外仍有上一帧，
  // 换局面、改变范围/选中、技能收尾、松开镜头和固定时间快照一律重画全图。
  function viewportBounds(pad: number): FaceBounds | undefined {
    const scroll = canvas.closest('#board-scroll');
    if (!scroll) return;
    const vr = scroll.getBoundingClientRect();
    const cr = canvas.getBoundingClientRect();
    if (!cr.width || !cr.height || !vr.width || !vr.height) return;
    const sx = scene.w / cr.width, sy = scene.h / cr.height;
    const l = Math.max(0, (vr.left - cr.left) * sx - pad);
    const r = Math.min(scene.w, (vr.right - cr.left) * sx + pad);
    const t = Math.max(0, (vr.top - cr.top) * sy - pad);
    const b = Math.min(scene.h, (vr.bottom - cr.top) * sy + pad);
    if (l >= r || t >= b || (l === 0 && t === 0 && r === scene.w && b === scene.h)) return;
    return { l, r, t, b };
  }

  function* paintWaterLayer(ctx: CanvasRenderingContext2D, terrain: GameState, timeSec: number, incremental = false): Generator<void> {
    // 1. 棋盘底影与底座
    polygon(ctx, cachedBottom.map(([bx, by]) => [bx + 4, by + 9]), '#62564424');
    polygon(ctx, cachedBottom, '#736953');

    const base = waterGridInStatic && waterCells.length ? prepareWaterBase(terrain) : undefined;
    if (base) {
      // 外沿水柱与它上方的水面一同绘制，保护切面边缘和移动反光的原始顺序。
      for (const { cell, cutaways } of base.edges) {
        paintWaterCutaways(ctx, cutaways, timeSec);
        paintWaterBaseTile(ctx, cell.x, cell.y, cell.terrain, terrain, cell.meta);
      }
      ctx.drawImage(base.ctx.canvas, 0, 0, scene.w, scene.h);
    } else {
      let done = 0;
      for (const cell of waterCells) {
        if (incremental && ++done % 96 === 0) yield;
        paintWaterCutaways(ctx, waterCutawaysOf(cell), timeSec);
        paintWaterBaseTile(ctx, cell.x, cell.y, cell.terrain, terrain, cell.meta);
      }
    }

    // 2b. 整片水体连续世界空间光影与流动动画（河/湖/海各自统一裁切、零碎裂感）
    if (incremental && activeWaterBodies.length) yield;
    let flowCells = 0;
    for (const body of activeWaterBodies) {
      if (incremental && flowCells > 160) {
        yield;
        flowCells = 0;
      }
      paintWaterBodyFlow(ctx, body, timeSec);
      flowCells += body.cells.length;
    }

    // 2c. 极淡战术格线与柔和等深分界
    if (!waterGridInStatic) {
      let lines = 0;
      for (const cell of waterCells) {
        if (incremental && ++lines % 180 === 0) yield;
        paintWaterGridAndContours(ctx, cell.x, cell.y, cell.terrain, terrain);
      }
    }
  }

  let effectOnCanvas = false;
  function composeCanvasFrame(timeSec: number, area?: FaceBounds, snapshot = false): void {
    if (!paintedState || !staticCtx) return;
    // 把时钟交给会动的单位（目前只有修士 8 级大乘的七彩流光）
    frameTimeSec = timeSec;
    idleTime = idleBounds.length && uiMotionAllowed(canvas) ? timeSec : undefined;
    idleBudget.start(snapshot ? undefined : idleBounds, area, snapshot ? undefined : interactionFocus(area));
    const scaleX = canvas.width / scene.w;
    const scaleY = canvas.height / scene.h;
    if (area) {
      // 裁剪边缘对齐到物理像素，防止多次半透明叠印形成细线。
      const x = Math.floor(area.l * scaleX), y = Math.floor(area.t * scaleY);
      const w = Math.ceil(area.r * scaleX) - x, h = Math.ceil(area.b * scaleY) - y;
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      ctx.clearRect(x, y, w, h);
      ctx.drawImage(staticCanvas, x, y, w, h, x, y, w, h);
    }
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    if (!stillWater) {
      ctx.clearRect(0, 0, scene.w, scene.h);
      paintWaterLayer(ctx, paintedState, timeSec).next();
    }
    if (!area) {
      if (stillWater) ctx.globalCompositeOperation = 'copy';
      ctx.drawImage(staticCanvas, 0, 0, scene.w, scene.h);
      if (stillWater) ctx.globalCompositeOperation = 'source-over';
    }

    paintForeground(area);
    if (area) ctx.restore();
  }

  function paintForeground(area?: FaceBounds): void {
    const heroNow = performance.now();
    effectOnCanvas = hasMotionEffects(heroNow);
    const heroActive = uiMotionAllowed(canvas) && heroFx.isActive(heroNow);
    const heroProj = heroActive ? makeHeroProjector() : undefined;
    if (heroActive && heroProj) {
      // 英雄技能地面光环波纹（精灵女王林海翠波、天使降临圣域、至尊法师四系法阵等）
      heroFx.paintUnderUnits(ctx, heroNow, heroProj);
      // 精灵女王「林海」新生松林一格格从地面弹性拔地而起
      if (heroFx.hasRisingForest(heroNow)) {
        const elevField = terrainRelief === 'slope' ? elevationCache?.field : undefined;
        heroFx.paintRisingForest(ctx, heroNow, heroProj, (fx, fy, growth) => {
          const levels = elevField?.[fy * grid.w + fx];
          const surface = levels ? projectTerrainSurface(fx, fy, levels) : undefined;
          paintForestTrees(ctx, fx, fy, heightAt(paintedState!, fx, fy), paintedState!, surface, growth);
        });
      }
    }

    paintInteractionFrame(ctx, area);
    if (heroActive && heroProj) {
      // 英雄技能顶层光柱与微尘（天使降临与回血角色圣光沐浴、陨卵流星、投斧等）
      heroFx.paintOverUnits(ctx, heroNow, heroProj);
    }
  }

  /** 城 4 格全占时：点中城内某格 → 回这座城的 id（2026-12-16） */
  function cityOccupiedIdAt(x: number, y: number): string | undefined {
    for (const [id, cell] of cityHitCache) {
      if (cell.cityOccupied && cell.x === x && cell.y === y) return id;
    }
    return undefined;
  }

  function scheduleCanvasTick(): void {
    const win = canvas.ownerDocument.defaultView;
    if (!win || typeof win.requestAnimationFrame !== 'function' || rafId || paused || canvas.hidden || !canvas.isConnected) return;
    rafId = win.requestAnimationFrame((now) => {
      rafId = 0;
      if (paused || !canvas.isConnected || canvas.hidden) return;
      if (detail) {
        // 一帧可以完成几个较轻的批次，给浏览器留出合成和处理输入的时间。
        const end = performance.now() + 6;
        for (let n = 0; n < 3; n++) {
          if (detail.steps.next().done) {
            detail = undefined;
            return;
          }
          if (performance.now() >= end) break;
        }
        scheduleCanvasTick();
        return;
      }
      if (pendingDraw) {
        const { view, ui, camera, relief } = pendingDraw;
        draw(view, ui, camera, relief);
        return;
      }
      if (!paintedState) return;
      // 林海破土等动态地形结束后重烘一次静态层，将新生松林永久并入底图
      if (latest && heroFx.consumeStaticRefreshNeeded(now)) {
        sceneCache = undefined;
        draw(latest.view, latest.ui);
        return;
      }
      // 战斗两端暂时不烘进底图。结束后只重建一次，恢复正常遮挡、血条和选中层。
      const duration = volley
        ? Math.max(volley.durationMs, combat?.durationMs ?? 0, marching?.durationMs ?? 0)
        : combat?.durationMs ?? marching?.durationMs;
      if (duration !== undefined && latest && (now - effectStart >= duration || !uiMotionAllowed(canvas))) {
        marching = undefined;
        combat = undefined;
        volley = undefined;
        motionEffects = undefined;
        sceneCache = undefined;
        draw(latest.view, latest.ui);
        return;
      }
      // 滚动只移动视口。复用屏幕上的完整帧，战斗、移动和交互仍然优先。
      if (!frameRequested && now < scrollUntil && !hasMotionEffects(now)) {
        scheduleCanvasTick();
        return;
      }
      const water = canAnimateWater(paintedState);
      // 场上有会动的兵（8 级大乘的七彩流光）也要继续请求下一帧
      const living = hasAnimatedUnits();
      const heroRunning = heroFx.isActive(now) && uiMotionAllowed(canvas);
      const active = water || living || hasMotionEffects(now);
      const animating = active || (idleBounds.length > 0 && uiMotionAllowed(canvas));
      if (!canvas.ownerDocument.hidden && (frameRequested || !animating || now - lastFrameAt >= (combat || volley || marching || heroRunning ? 15 : active ? 32 : 60))) {
        const area = stillWater && latest?.ui?.boardZoom !== 1 && !frameRequested && !effectOnCanvas && !hasMotionEffects(now)
          ? viewportBounds(BASE_SCALE) : undefined;
        frameRequested = false;
        lastFrameAt = now;
        /*
         * 时钟**只要在动画就要走**，不能只在有水时走（2026-12-12）。
         *
         * 原来这里是 `water ? (now-animOrigin)/1000 : 0` —— 没有水的地图上
         * 时间恒为 0，8 级的七彩流光会卡死在第一帧（颜色永远不变），
         * 而每帧重画还在跑，等于白烧 CPU。
         *
         * 改成 animating（水 / 会动的兵 / 战斗动效，三者任一）就给真时间。
         */
        composeCanvasFrame(animating ? (now - animOrigin) / 1000 : 0, area);
      }
      if (animating || frameRequested) scheduleCanvasTick();
    });
  }

  /** 悬停、高亮和动画共用同一个待绘制帧。 */
  function queueCanvasFrame(): void {
    if (paused || orbitSymbols || !paintedState || canvas.hidden) return;
    if (!canvas.isConnected || typeof canvas.ownerDocument.defaultView?.requestAnimationFrame !== 'function') {
      composeCanvasFrame(canAnimateWater(paintedState) ? (performance.now() - animOrigin) / 1000 : 0);
      return;
    }
    frameRequested = true;
    scheduleCanvasTick();
  }

  function refreshMotion(): void {
    if (paused || !latest || !staticCtx || !paintedState || canvas.hidden || !canvas.isConnected) return;
    const nextStillWater = !canAnimateWater(paintedState);
    if (stillWater !== nextStillWater || sceneCache?.idle !== (!!latest.ui && uiMotionAllowed(canvas))) draw(latest.view, latest.ui);
    else queueCanvasFrame();
  }

  /** 浓雾蔽野未知区域的「暗幕高墙」（高于高山峰顶 + 前沿紧邻可见格自动降阶半透防遮挡） */
  function paintBlackoutMonolith(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    topZ: number,
    alpha: number,
    state: GameState,
  ): readonly Point[] {
    const sides = sidesAt(x, y, 1);
    const neighborBase = (nx: number, ny: number): number => {
      if (nx < 0 || nx >= grid.w || ny < 0 || ny >= grid.h) return boardFloor;
      const bz = blackoutHeights.get(ny * grid.w + nx);
      return bz !== undefined ? bz : heightAt(state, nx, ny);
    };
    ctx.save();
    ctx.globalAlpha = alpha;
    if (sides.east) {
      const botZ = neighborBase(x + 1, y);
      if (topZ > botZ) {
        polygon(ctx, [
          project(x + 1, y, topZ),
          project(x + 1, y + 1, topZ),
          project(x + 1, y + 1, botZ),
          project(x + 1, y, botZ),
        ], '#17202b', '#0f161f', 0.7);
      }
    }
    if (sides.west) {
      const botZ = neighborBase(x - 1, y);
      if (topZ > botZ) {
        polygon(ctx, [
          project(x, y, topZ),
          project(x, y + 1, topZ),
          project(x, y + 1, botZ),
          project(x, y, botZ),
        ], '#17202b', '#0f161f', 0.7);
      }
    }
    if (sides.south) {
      const botZ = neighborBase(x, y + 1);
      if (topZ > botZ) {
        polygon(ctx, [
          project(x, y + 1, topZ),
          project(x + 1, y + 1, topZ),
          project(x + 1, y + 1, botZ),
          project(x, y + 1, botZ),
        ], '#202c3a', '#0f161f', 0.7);
      }
    }
    if (sides.north) {
      const botZ = neighborBase(x, y - 1);
      if (topZ > botZ) {
        polygon(ctx, [
          project(x, y, topZ),
          project(x + 1, y, topZ),
          project(x + 1, y, botZ),
          project(x, y, botZ),
        ], '#202c3a', '#0f161f', 0.7);
      }
    }
    const top = rhombus(x, y, 1, topZ);
    polygon(ctx, top, '#2a3848', '#42556b88', 0.9);
    if (orbitSymbols && grid.w * grid.h > 1024) {
      ctx.restore();
      return top;
    }
    // 顶部受光棱线（背离镜头的两条外缘微提亮，强化硬朗体块感）
    ctx.beginPath();
    if (!sides.west) { ctx.moveTo(...top[3]!); ctx.lineTo(...top[0]!); }
    if (!sides.east) { ctx.moveTo(...top[1]!); ctx.lineTo(...top[2]!); }
    if (!sides.north) { ctx.moveTo(...top[0]!); ctx.lineTo(...top[1]!); }
    if (!sides.south) { ctx.moveTo(...top[2]!); ctx.lineTo(...top[3]!); }
    ctx.strokeStyle = 'rgba(176, 204, 232, 0.24)';
    ctx.lineWidth = 1.05;
    ctx.stroke();
    ctx.restore();
    return top;
  }

  function bounds(points: readonly Point[]): FaceBounds {
    let l = Infinity, r = -Infinity, t = Infinity, b = -Infinity;
    for (const [x, y] of points) {
      l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y);
    }
    return { l, r, t, b };
  }

  function sameCellMap(a?: ReadonlyMap<number, string>, b?: ReadonlyMap<number, string>): boolean {
    if (a === b) return true;
    if (!a || !b || a.size !== b.size) return false;
    for (const [k, v] of a) if (b.get(k) !== v) return false;
    return true;
  }

  /** 方向层：值是对象，不能照抄上面的 `get(k) !== v`，得比两个分量 */
  function sameArrowMap(
    a?: ReadonlyMap<number, { x: number; y: number }>,
    b?: ReadonlyMap<number, { x: number; y: number }>,
  ): boolean {
    if (a === b) return true;
    if (!a || !b || a.size !== b.size) return false;
    for (const [k, v] of a) {
      const w = b.get(k);
      if (!w || w.x !== v.x || w.y !== v.y) return false;
    }
    return true;
  }

  function site(): OverlaySite {
    const order = faces.length - 1;
    return { order, points: faces[order]!.points };
  }

  /**
   * 重画选中部分前，排除挡在它前面的地块、城市和棋子命中面。
   *
   * ── 2026-12-15 性能：**所有遮挡面合成一个裁剪路径** ──────────────
   *
   * 以前是每个遮挡面各建一个 `Path2D`、每帧各调一次 `ctx.clip()`。
   * 射程内站着很多敌方单位时，每个高亮格前面都压着好几个兵模，一帧里
   * `ctx.clip` 能上千次（实测 512 格威胁 + 十几个兵 = 一次重绘 4000 次），
   * 旋转视角时每一帧都要重放一遍，直接卡成幻灯片。
   *
   * 现在把这些矩形/兵模轮廓（各自带上矩形外框）全部 `addPath` 进**一个**
   * 路径，只调一次 `ctx.clip(path, 'evenodd')`。每个遮挡面只在自己的矩形框里
   * 画、框外是空的，再叠 evenodd 挖掉它——效果和一个个裁完全一致。
   */
  function overlay(at: OverlaySite, margin: number, paint: DrawOverlay, dynamic = false): FaceBounds | undefined {
    const box = bounds(at.points);
    const l = box.l - margin, r = box.r + margin, t = box.t - margin, b = box.b + margin;
    faceIndex ??= createBoardFaceIndex(faceBoxes, scene.w, scene.h);
    const blockers = faceIndex.overlappingAfter({ l, r, t, b }, at.order);
    /*
     * ⚠️ **每个 blocker 都 `addPath(rect)` 是错的**（2026-12-15 用户实机：
     * 「旋转停下来之后地上显示的可移动格子和可攻击格子消失了很多格子」）。
     *
     * 合并成一个 `evenodd` 裁剪路径时，`rect(l,t,r,b)` 只能有 **一份**：
     * 每个 blocker 都塞一遍同一个 rect，则 rect 内的点会被它穿越 N 次；
     * N 为偶数时（很常见：高亮格前面压着 2 个/4 个兵模）穿越次数是偶数，
     * evenodd 判定 "在裁剪区外" → **整格被裁掉、格子凭空消失**。
     * （N 为奇数时恰好看起来正常，所以「转一下有些格子还在、有些没了」。）
     *
     * 正确构造：一次 `rect` + 每个 blocker 自己的轮廓（带变换）；点在 rect 内、
     * 不在任何轮廓内 → 穿越 1 次 → 保留；点在轮廓内 → 穿越 2 次 → 挖掉。
     * 这和"逐个 clip 求交"等价，但只调一次 `clip`。
     */
    let clipPath: Path2D | undefined;
    for (const i of blockers) {
      const { points, sprite, cityBadge, unitId } = faces[i]!;
      // 城市时代铭牌不参与范围裁剪；战斗/移动动画中的占位轮廓也不应提前遮挡目标格红框
      if (cityBadge) continue;
      // 所有动态/待机棋子都不烘进静态底图，统一按远近顺序在前景 overlays 层重绘；
      // 不论下层是红蓝移动攻击格、高亮城体还是后排棋子，都不能按静止姿态轮廓裁洞，
      // 否则翅膀/身体偏离静止姿势时会在红蓝格上留下“透明静态翅膀”残影遮挡判定框。
      if (unitId && (inMotion(unitId) || unitSymbols.get(unitId)?.dynamic)) continue;
      if (!clipPath) {
        clipPath = new Path2D();
        clipPath.rect(l, t, r - l, b - t);
      }
      const part = new Path2D();
      if (sprite) {
        const { outline, x, y, scale } = sprite;
        part.addPath(outline.path, { a: scale, d: scale, e: x, f: y });
      } else {
        part.moveTo(...points[0]!);
        for (let j = 1; j < points.length; j++) part.lineTo(...points[j]!);
        part.closePath();
      }
      clipPath.addPath(part);
    }
    const draw: DrawOverlay = !clipPath && dynamic ? paint : (ctx) => {
      ctx.save();
      if (clipPath) ctx.clip(clipPath, 'evenodd');
      paint(ctx);
      ctx.restore();
    };
    // 待机贴图还包含武器、飘带和烟雾，不能只按脚点裁剪。
    const pad = stampPadding(box) + 4;
    const extent = dynamic ? { l: box.l - pad, r: box.r + pad, t: box.t - pad, b: box.b + pad } : undefined;
    overlays.push({ order: at.order, paint: draw, extent });
    return extent;
  }

  function addHit(at: OverlaySite, face: Face): void {
    const hit = { face, box: bounds(face.points) };
    const list = extraHits.get(at.order);
    if (list) list.push(hit);
    else extraHits.set(at.order, [hit]);
  }

  // 待机和持续特效共用前景顺序、视口裁剪与命中面。选中或锁定目标也只画一遍。
  function prepareUnitOverlays(ui?: BoardUi): void {
    idleBounds.length = 0;
    sceneAnimated = false;
    const targets = new Set(ui?.targets);
    const ids = new Set([...targets, ...(ui?.selectedId ? [ui.selectedId] : [])]);
    for (const [id, symbol] of unitSymbols) {
      if (!symbol.dynamic) continue;
      if (!symbol.idle) sceneAnimated = true;
      ids.add(id);
    }
    for (const id of ids) {
      const symbol = unitSymbols.get(id);
      if (symbol && !inMotion(id)) {
        const extent = overlay(symbol.at, 10, (ctx) => symbol.paint(ctx, id === ui?.selectedId, targets.has(id)), symbol.dynamic);
        if (extent && symbol.idle) idleBounds.push(extent);
      }
    }
  }

  function prepareInteractions(ui?: BoardUi): void {
    overlays.length = 0;
    extraHits.clear();
    if (!ui) return prepareUnitOverlays();
    const moves = new Set(ui.reach);
    const threats = new Set(ui.threat);
    const places = new Set(ui.placeable);
    const aim = new Set([...(ui.aimTiles ?? []), ...(ui.skillThreatTiles ?? [])]);
    const tutorial = new Set(ui.tutorialTiles);
    const borders = ui.objectiveZones?.length && latest
      ? objectiveEdges(ui.objectiveZones, boardOf(latest.view.state, latest.view.board).w) : undefined;
    const marquee = new Set(ui.marqueeTiles);
    const searched = new Set(ui.searchTiles ?? []);
    const highlighted = new Set([
      ...moves, ...threats, ...places, ...aim, ...tutorial, ...marquee, ...searched, ...(ui.incomeHints?.keys() ?? []),
      ...(borders?.keys() ?? []),
      ...(ui.heat?.keys() ?? []), ...(ui.heatFlash?.keys() ?? []),
    ]);
    const visible = paintedState?.fog ? new Set(latest?.view.visible) : undefined;
    for (const i of highlighted) {
      const at = cellSurfaces.get(i);
      if (!at) continue;
      const marks = borders?.get(i);
      const walk = moves.has(i) || marks ? cityWalkSurfaces.get(i) : undefined;
      const tint = walk ?? at;
      const gold = ui.incomeHints?.get(i)?.gold ?? 0;
      overlay(tint, 12, (ctx) => {
        if (threats.has(i) && !moves.has(i)) polygon(ctx, tint.points, '#c94a4236', '#b83c3577');
        if (moves.has(i)) polygon(ctx, tint.points, walk ? '#3d8ecb45' : '#3d8ecb58', '#2873a5cc');
        if (!visible || visible.has(i)) {
          const heat = (ui.heat?.get(i) ?? 0) + (ui.heatFlash?.get(i) ?? 0);
          if (heat > 0) polygon(ctx, tint.points, `rgba(190, 55, 35, ${Math.min(0.5, 0.12 + heat * 0.09)})`);
        }
        if (places.has(i)) polygon(ctx, tint.points, '#e7a34c66', '#ba7830');
        if (aim.has(i)) polygon(ctx, tint.points, '#d6504b54', '#9f302d');
        if (marquee.has(i)) polygon(ctx, tint.points, '#4983c743', '#254d96', 1.8);
        if (searched.has(i)) polygon(ctx, tint.points, '#f3c35933', '#bd760d', 2.4);
        if (tutorial.has(i)) polygon(ctx, tint.points, '#f3c35930', '#bd760d', 2.2);
        if (marks) for (const mark of marks) paintObjectiveEdge(ctx, tint.points, mark);
        if (gold <= 0) return;
        const [hx, hy] = project(at.x + 0.5, at.y + 0.5, at.z + 0.5);
        ctx.fillStyle = 'rgba(255,248,224,0.92)';
        ctx.strokeStyle = '#9e7628';
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.roundRect(hx - 10, hy - 6, 20, 11, 3);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#6c4d14';
        ctx.font = 'bold 8.5px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('+' + gold, hx, hy - 0.3);
      });
      if (walk) addHit(walk, { cell: { x: walk.x, y: walk.y }, points: walk.points });
    }
    /*
     * ── 调试层：每格的"势头"（2026-12-11，战力评价那条线的验证工具）────
     *
     * **只画数字，不染色**（用户 2026-12-11 20:34："颜色不用了，反正是个调试模式，
     * 不用太在乎 ui，有个数字就行"）。
     *
     * 数字是**原始值**，不乘 100、不夹区间——所以可能很大（多兵集火叠到几十）
     * 也可能很负。看到的就是公式算出来的那个数。
     *
     * 单独一遍，不塞进上面那个 `highlighted` 循环：那一圈只在"有高亮"时才跑。
     */
    if (ui.momentum && ui.momentum.size > 0) {
      for (const [i, v] of ui.momentum) {
        const at = cellSurfaces.get(i);
        if (!at) continue;
        if (visible && !visible.has(i)) continue; /* 看不见的格不画 */
        overlay(at, 0, (ctx) => {
          const [hx, hy] = project(at.x + 0.5, at.y + 0.5, at.z + 0.5);
          /* 两位小数：原始值可能是 0.83 这种，全舍入会看不清差别 */
          const text = Math.abs(v) < 0.01 ? '0' : v.toFixed(2);
          ctx.font = 'bold 9px ui-monospace, monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          /* 白描边 + 深色字：压在深浅不一的地形上都读得出 */
          ctx.lineWidth = 2.6;
          ctx.strokeStyle = 'rgba(255,255,255,0.9)';
          ctx.strokeText(text, hx, hy);
          ctx.fillStyle = v >= 0 ? '#123a5c' : '#8a2114';
          ctx.fillText(text, hx, hy);
        });
      }
    }
    prepareUnitOverlays(ui);
    const sieges = new Set(ui.siegeTargets);
    const cityHighlights = new Set([ui.selectedCityId, ui.tutorialCityId, ui.tutorialOwnCityId]);
    for (const id of new Set([...sieges, ...cityHighlights])) {
      if (!id) continue;
      const symbol = citySymbols.get(id);
      if (symbol) overlay(symbol.at, 14, (ctx) => symbol.paint(ctx, cityHighlights.has(id), sieges.has(id)));
      const badge = cityBadges.get(id);
      if (badge) {
        const { at, hit } = badge;
        overlay(at, 14, (ctx) => { badge.paint(ctx, cityHighlights.has(id), sieges.has(id)); });
        addHit(at, hit);
      }
    }
    overlays.sort((a, b) => a.order - b.order);
  }

  function paintInteractionFrame(ctx: CanvasRenderingContext2D, area?: FaceBounds): void {
    for (const { paint, extent } of overlays) {
      if (area && extent && !touchesViewport(extent, area)) continue;
      paint(ctx);
    }
    paintHoverOverlay(ctx);
    const elapsed = performance.now() - effectStart;
    if (marching && paintedState) {
      const arriving = volley?.victims.get(marching.id)?.unit;
      const unit = arriving ?? paintedState.units.find(u => u.id === marching?.id);
      if (unit && (!arriving || elapsed < marching.durationMs)) {
        const frame = marchFrame(marching, elapsed);
        paintUnit(ctx, unit, paintedState, latest?.ui?.selectedId === unit.id, false, latest?.ui?.me, false, undefined, frame);
      }
    }
    if (combat) paintCombat(performance.now());
    if (volley) paintVolley(elapsed);
    paintMotionEffects(ctx);
  }

  // 松手时保留已显示的同角度预览和命中面。高清地形分帧画入静态层，完成后一次换入。
  type PaintMode = 'full' | 'preview' | 'wholePreview' | 'detail';
  let detail: {
    steps: Generator<void>;
    faces: Face[];
    boxes: FaceBounds[];
    surfaces: typeof cellSurfaces;
    symbols: NonNullable<typeof orbitSymbols>;
  } | undefined;
  let previewBounds: FaceBounds | undefined;

  function cancelDetail(): void {
    if (!detail) return;
    orbitSymbols = detail.symbols;
    detail = undefined;
    sceneCache = undefined;
    stopAnimation();
  }

  function draw(view: PlayerView, ui?: BoardUi, camera?: AngledCamera, relief = terrainRelief, preview = false): void {
    const selecting = detail && !preview && !paused && latest?.view === view && latest.ui?.me === ui?.me &&
      (latest.ui?.selectedId !== ui?.selectedId || latest.ui?.selectedCityId !== ui?.selectedCityId) &&
      terrainRelief === relief && (!camera || (camera.yaw === cam.yaw && camera.tilt === cam.tilt && camera.topDown === cam.topDown));
    cancelDetail();
    // 松手后立刻选兵时先显示新范围。换局面、换席位和交战仍然同步提交。
    if (selecting) finishOrbit(view, ui, 'preview');
    else renderScene(view, ui, camera, relief, preview ? 'preview' : 'full').next();
  }

  function finishOrbit(view: PlayerView, ui?: BoardUi, refresh?: 'preview' | 'wholePreview'): void {
    if (!progressive || !orbitSymbols || !staticCtx || grid.w * grid.h <= 1024 ||
        paused || !canvas.isConnected || !win?.requestAnimationFrame) {
      draw(view, ui);
      return;
    }
    if (refresh) renderScene(view, ui, undefined, terrainRelief, refresh).next();
    if (!orbitSymbols) return;
    detail = { steps: renderScene(view, ui, undefined, terrainRelief, 'detail'), faces, boxes: faceBoxes, surfaces: cellSurfaces, symbols: orbitSymbols };
    scheduleCanvasTick();
  }

  function* renderScene(
    view: PlayerView, ui: BoardUi | undefined, camera: AngledCamera | undefined,
    relief: TerrainRelief | null, mode: PaintMode,
  ): Generator<void> {
    const preview = mode === 'preview' || mode === 'wholePreview';
    const incremental = mode === 'detail';
    if (paused) {
      pendingDraw = { view, ui, camera, relief };
      captureMotionEffects(view, ui);
      return;
    }
    pendingDraw = undefined;
    // 只有同一场景的连续旋转可复用旧姿态。换局、换视图、松手都走完整绘制。
    const resume = !preview && latest?.view === view && latest.ui === ui && !camera && orbitSymbols?.art === unitArtRevision
      ? orbitSymbols.poses : undefined;
    if (preview && latest?.view === view && !combat && !marching && !hasMotionEffects(performance.now()) && !cam.topDown) {
      if (!orbitSymbols || orbitSymbols.art !== unitArtRevision) {
        orbitSymbols = { poses: new Map(), still: new Map(), outlines: new Map(), trees: new Map(), art: unitArtRevision };
        if (sceneCache?.art === unitArtRevision) {
          for (const [id, { idle }] of unitSymbols) if (idle?.stamp) orbitSymbols.poses.set(id, idle.stamp);
        }
      }
      stopAnimation();
    } else {
      orbitSymbols = undefined;
    }
    // 每次重画都重建会动的兵清单（地形/单位变了都跟着变）
    if (terrainRelief !== relief) {
      terrainRelief = relief;
      elevationCache = undefined;
      sceneCache = undefined;
      clearGroundCache();
      clearWaterBase();
    }
    if (relief) canvas.dataset.terrainRelief = relief;
    else delete canvas.dataset.terrainRelief;
    if (camera) cam = clampAngledCamera(camera);
    canvas.dataset.projection = cam.topDown ? 'flat' : 'angled';
    if (latest?.view === view && (latest.ui?.boardZoom !== ui?.boardZoom || latest.ui?.selectedId !== ui?.selectedId)) {
      prioritizeInteraction();
    }
    if (latest?.view !== view) activities.clear();
    latest = { view, ui };
    captureMotionEffects(view, ui);
    const nowSec = typeof performance !== 'undefined' ? (performance.now() - animOrigin) / 1000 : 0;
    const idle = !orbitSymbols && !!ui && uiMotionAllowed(canvas);
    const state = view.state;
    grid = boardOf(state, view.board);
    // 大图全览按屏幕像素留采样余量。放大即恢复原分辨率，镜头与命中仍用场景坐标。
    const win = canvas.ownerDocument.defaultView;
    const pixels = win && ui?.boardZoom === 1 && !cam.topDown && grid.w * grid.h > 1024
      ? Math.min(8_000_000, Math.max(2_600_000, win.innerWidth * win.innerHeight * Math.max(2, win.devicePixelRatio ** 2)))
      : 8_000_000;
    if (!orbitSymbols && staticCtx && sceneCache?.view === view && sceneCache.pixels === pixels && sceneCache.art === unitArtRevision &&
        sceneCache.camera.yaw === cam.yaw &&
        sceneCache.camera.tilt === cam.tilt && sceneCache.camera.topDown === cam.topDown && sceneCache.idle === idle && sceneCache.ui?.me === ui?.me &&
        paintedState && stillWater === !canAnimateWater(paintedState) &&
        sameCellMap(sceneCache.ui?.boardView, ui?.boardView) &&
        sameCellMap(sceneCache.ui?.boardGlyph, ui?.boardGlyph) &&
        sameArrowMap(sceneCache.ui?.boardArrow, ui?.boardArrow)) {
      // 缩放与点选沿用同一份动态单位表。重新遍历会把已经由待机画笔绘制的兵再画一遍。
      prepareInteractions(ui);
      queueCanvasFrame();
      return;
    }
    frameRequested = false;
    const prevUnitSymbols = unitSymbols;
    sceneCache = orbitSymbols ? undefined : { idle, pixels, art: unitArtRevision, view, camera: { ...cam }, ui };
    stillWater = false;
    cellSurfaces = new Map();
    cityWalkSurfaces = new Map();
    unitSymbols = new Map();
    idleBudget.start();
    citySymbols = new Map();
    cityBadges.clear();
    syncCameraVectors(grid.w, grid.h);
    // 拖转中视口中心按棋盘比例保持；为城市、高差、越格的棋子和容器宽高变化留出余量。
    const previewArea = mode === 'preview' && orbitSymbols && grid.w * grid.h > 1024 ? viewportBounds(5 * BASE_SCALE) : undefined;
    if (!incremental) previewBounds = previewArea;
    const orbitOverview = !!orbitSymbols && grid.w * grid.h > 1024 && ui?.boardZoom === 1;
    const resolution = orbitSymbols
      ? Math.min(1.25, Math.sqrt((orbitOverview ? 1_050_000 : 1_500_000) / (scene.w * scene.h)))
      : Math.min(2, Math.sqrt(pixels / (scene.w * scene.h)));
    // 旋转时按较粗的尺寸分配位图，避免宽高只变一个像素也重建画布。投影仍用实际场景尺寸。
    const step = orbitSymbols && grid.w * grid.h > 1024 ? 32 : 1;
    const width = Math.ceil(scene.w * resolution / step) * step;
    const height = Math.ceil(scene.h * resolution / step) * step;
    const idleEnvKey = `${width}x${height}|${cam.yaw}|${cam.tilt}|${cam.topDown}|${unitArtRevision}|${ui?.me ?? ''}|${terrainRelief ?? ''}`;
    // 换局面（如 AI 逐个移动或刷出新波次）时复用未变化单位的离屏待机画布与贴图，避免每步重建全军几十张 <canvas>。
    const prevIdlePool = new Map<string, { key: string; reuse: IdleReuse }>();
    if (!orbitSymbols && idle && idleEnvKey === lastIdleEnvKey) {
      for (const [id, sym] of prevUnitSymbols) {
        const reused = sym.idle?.reuse;
        if (reused && sym.idleKey) prevIdlePool.set(id, { key: sym.idleKey, reuse: reused });
      }
    }
    lastIdleEnvKey = !orbitSymbols && idle ? idleEnvKey : '';
    /*
     * 画布尺寸一变，**所有位图缓存必须立刻作废**（2026-12-12 用户第二次报
     * 「依旧有缩放后所有单位贴图全部消失的情况」）。
     *
     * 为什么光把尺寸放进 groundSignature 不够：
     *   · 给 canvas.width 赋值会**清空整张画布**；
     *   · groundBitmap 是另一张固定尺寸的位图，它在下面（第 5293 行附近）
     *     才按新尺寸重建——中间这段时间如果走了"用缓存"的那条路，
     *     drawImage 会拿旧尺寸的位图往新尺寸的画布上贴，位置和大小全错，
     *     看起来就是"贴图全没了"。
     *
     * 所以先判断、再清缓存、最后才改尺寸。
     */
    if (canvas.width !== width || canvas.height !== height) {
      clearGroundCache();
      if (!incremental) {
        canvas.width = width;
        canvas.height = height;
      }
    }

    const useLayerCache = !orbitSymbols && Boolean(staticCtx);
    const targetCtx = useLayerCache ? staticCtx! : ctx;
    if (useLayerCache) {
      if (staticCanvas.width !== width) staticCanvas.width = width;
      if (staticCanvas.height !== height) staticCanvas.height = height;
    }
    targetCtx.setTransform(width / scene.w, 0, 0, height / scene.h, 0, 0);
    targetCtx.clearRect(0, 0, scene.w, scene.h);
    faces = [];
    unitOutlines.beginScene(state.units.length);
    waterCells = [];

    if (incremental) yield;
    const visible = new Set(view.visible);

    /*
     * **会被画出来的城市格，不立暗幕**（2026-12-08 修）。
     *
     * 迷雾遮地形时，每一个"看不见、也没记忆"的格子都会立一块 15~46 高的幕。
     * 敌方城市靠镜头那一角（右下）经常正好看不见，可城体是按锚点整块画的——
     * 于是那一格上又压了一块几乎不透明的幕，观感就是"城市缺了一角，纯空白"。
     *
     * 判据只看这座城本身露不露面：任一格可见、或有记忆，就算"会被画出来"。
     * 完全没露过面的城照旧立幕——不能靠这条把视野外的信息漏出去。
     */
    // 相邻格的 camForward 差只由偏移和朝向决定。连续拖转时，只有跨过四个方向中
    // 任一个的前沿阈值才需要重算两级雾墙。这里只复用高度和透明度，投影、遮挡和命中面仍逐帧绘制。
    const dirs: ReadonlyArray<readonly [number, number, boolean]> = [
      [1, 0, metrics.sinY < -0.35], [-1, 0, metrics.sinY > 0.35],
      [0, 1, metrics.cosY < -0.35], [0, -1, metrics.cosY > 0.35],
    ];
    const direction = dirs.reduce((mask, [, , front], i) => front ? mask | (1 << i) : mask, 0);
    const reuse = grid.w * grid.h > 1024 ? orbitSymbols : undefined;
    const fog = reuse?.fog?.direction === direction ? reuse.fog : undefined;
    blackoutHeights = fog?.heights ?? new Map<number, number>();
    const blackoutAlphas = fog?.alphas ?? new Map<number, number>();
    if (view.terrainHidden && !fog) {
      const drawnCityCells = cityCellsDrawnInFog(
        state.cities, view.rememberedCities, visible, grid.w, view.terrainHidden,
      );
      if (reuse) reuse.fog = { direction, heights: blackoutHeights, alphas: blackoutAlphas };
      const front1 = new Set<number>();
      for (let y = 0; y < grid.h; y++) {
        for (let x = 0; x < grid.w; x++) {
          const idxCell = y * grid.w + x;
          if (visible.has(idxCell) || view.rememberedTiles.has(idxCell)) continue;
          if (drawnCityCells.has(idxCell)) continue;
          let nearExplored = false;
          let frontOfVisible = false;
          for (const [dx, dy, front] of dirs) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || nx >= grid.w || ny < 0 || ny >= grid.h) continue;
            const ni = ny * grid.w + nx;
            if (visible.has(ni) || view.rememberedTiles.has(ni)) {
              nearExplored = true;
              if (visible.has(ni) && front) {
                frontOfVisible = true;
              }
            }
          }
          if (frontOfVisible) {
            front1.add(idxCell);
            blackoutHeights.set(idxCell, BLACKOUT_FRONT_Z);
            blackoutAlphas.set(idxCell, 0.58);
          } else if (nearExplored) {
            blackoutHeights.set(idxCell, BLACKOUT_EDGE_Z);
            blackoutAlphas.set(idxCell, 0.96);
          } else {
            blackoutHeights.set(idxCell, BLACKOUT_WALL_Z);
            blackoutAlphas.set(idxCell, 0.98);
          }
        }
      }
      // 二级前沿缓降：紧贴一级前景雾格更靠镜头的未知格压至 z=27，避免突然拔起 z=46 裁切单位底部
      for (const idxCell of blackoutHeights.keys()) {
        if (front1.has(idxCell)) continue;
        const x = idxCell % grid.w;
        const y = Math.floor(idxCell / grid.w);
        for (const [dx, dy, front] of dirs) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || nx >= grid.w || ny < 0 || ny >= grid.h) continue;
          const ni = ny * grid.w + nx;
          if (front1.has(ni) && front) {
            blackoutHeights.set(idxCell, BLACKOUT_FRONT2_Z);
            blackoutAlphas.set(idxCell, 0.84);
            break;
          }
        }
      }
    }

    const bedAt = (i: number) => view.terrainHidden && !visible.has(i)
      ? view.rememberedTiles.get(i) ?? 'void'
      : grid.tiles[i]?.terrain;
    const tiles = reuse?.terrain?.tiles ?? (view.terrainHidden || grid.tiles.some(bridgeAt)
      ? grid.tiles.map((tile, i) => {
          const bed = bedAt(i) ?? 'void';
          const surface = bed !== 'void' && (!view.terrainHidden || visible.has(i)) && bridgeAt(tile) ? 'bridge' : bed;
          return surface === tile.terrain ? tile : { ...tile, terrain: surface };
        })
      : grid.tiles);
    const terrain = reuse?.terrain ?? (grid === state && tiles === grid.tiles ? state : { ...state, w: grid.w, h: grid.h, tiles });
    if (reuse) reuse.terrain = terrain;
    paintedState = terrain;
    waterGridInStatic = useLayerCache && cacheGround && waterMotionAllowed(terrain);
    const marksByCell = new Map<number, Array<{ owner: string }>>();
    for (const m of state.marks ?? []) {
      const mi = m.y * grid.w + m.x;
      if (state.fog && !visible.has(mi)) continue;
      const arr = marksByCell.get(mi);
      if (arr) arr.push(m);
      else marksByCell.set(mi, [m]);
    }
    const cities = new Map<number, City>();
    for (const city of state.cities) {
      const known = !view.terrainHidden || cityTiles(city).some(({ x, y }) => visible.has(y * grid.w + x));
      const memory = known ? undefined : view.rememberedCities.get(city.id);
      if (!known && !memory) continue;
      const rendered = memory ? { ...city, owner: memory.owner, era: memory.era, ruined: memory.ruined, statsKnown: false as const } : city;
      /*
       * 锚点 = 这座城**最后**被画到的那一格。
       *
       * 城体只画一次（整块 2×2），画在锚点那一格轮到的时候。所以锚点必须是
       * 四个格子里绘制顺序最靠后的——否则城体先画，后面几格的地形（和迷雾罩）
       * 会盖上去，表现就是"城只有一格看得见，其余三格是空地/暗块"。
       *
       * ── 为什么原来会错（2026-12-08 用户报：他们的大本营，正俯视）──────
       * 原来选的是"离相机最近"，而正俯视把相机钉在棋盘中心 (8,8)。这一关的城
       * 就在 (7,7)，四个城格到相机的距离**完全相等**（都是 0.500）。`sort` 是稳定
       * 排序，平局时保持行优先顺序，于是"最近"落到 (7,7)——它是四格里**最先**画的
       * 那一个。城体画在它上面，剩下三格随后各刷一遍地形，城就被切成了一格。
       *
       * 修法：距离相同的时候，取行优先顺序里最靠后的那一格（y 大优先、再比 x），
       * 正好等于"最后画"的那一格。距离不同时行为不变。
       */
      const anchor = pickCityAnchor(cityTiles(city), camDistSq);
      cities.set(anchor.y * grid.w + anchor.x, rendered);
    }
    const units = new Map<number, Unit[]>();
    for (const unit of state.units) {
      if (!state.unitTypes[unit.type]) continue;
      const key = unit.y * grid.w + unit.x;
      const group = units.get(key);
      if (group) group.push(unit);
      else units.set(key, [unit]);
    }
    // 城市占多格：记录每座城占用的所有格与“无驻军的空格”，用于：
    //   1) 推迟绘制城内驻军到 paintCity 之后，避免驻军被 3D 城墙遮挡或被城市命中面吞掉；
    //   2) 点击城市建筑本身时优先返回城内空格（无驻军），防止 (city.x, city.y) 站了 1 个兵就再也点不开城！
    const cityCellIds = new Map<number, string>();
    const cityHitCells = new Map<string, Cell>();
    for (const city of cities.values()) {
      const tilesOfCity = cityTiles(city);
      let emptyCell: Cell = { x: city.x, y: city.y };
      for (const t of tilesOfCity) {
        const ti = t.y * grid.w + t.x;
        cityCellIds.set(ti, city.id);
        if (!units.has(ti) && emptyCell.x === city.x && emptyCell.y === city.y && units.has(city.y * grid.w + city.x)) {
          emptyCell = { x: t.x, y: t.y };
        }
      }
      /*
       * 2026-12-16 用户：「在建筑 4 个位置都被占用的情况下，玩家能不能靠多次点同一个格子循环点到城市」。
       * 城 4 格全被占（驻军或建筑）时，`emptyCell` 还是 (city.x, city.y)——但那一格上
       * 压着单位，城内逐格的 face 不带 cityId，`pick` 的头一下会先选中那个单位；
       * 好在 `pickUnitId` 的同格循环选中会翻到下一层，而城顶铭牌 (`cityBadge`) 仍带
       * `{ cityId }`（见下方 `badgeFace`），所以点铭牌 / 城顶仍能选到城。
       * 这里额外记一个标志：4 格全占时给 `cityHitCells` 挂上 `cityOccupied: true`，
       * 让 `pick` 在"选中了城内单位"的分支里仍能回退（循环点同一个格子能点到城市）。
       */
      const occupied = tilesOfCity.every((t) => units.has(t.y * grid.w + t.x));
      cityHitCells.set(city.id, { ...emptyCell, cityId: city.id, ...(occupied ? { cityOccupied: true } : {}) });
    }
    cityHitCache = cityHitCells;

    cachedBottom = [project(0, 0, boardFloor), project(grid.w, 0, boardFloor),
      project(grid.w, grid.h, boardFloor), project(0, grid.h, boardFloor)];
    if (!useLayerCache) {
      polygon(targetCtx, cachedBottom.map(([bx, by]) => [bx + 4, by + 9]), '#62564424');
      polygon(targetCtx, cachedBottom, '#736953');
    }

    // 全 360° 真 3D 透视画家算法排序（按到相机真实欧氏距离从远到近绘制，保证平行边左右侧壁零穿插）
    const orderedCells: Array<{ x: number; y: number; distSq: number }> = [];
    for (let y = 0; y < grid.h; y++) {
      for (let x = 0; x < grid.w; x++) {
        if (previewArea) {
          const [px, py] = project(x + 0.5, y + 0.5, 0);
          if (px < previewArea.l || px > previewArea.r || py < previewArea.t || py > previewArea.b) continue;
        }
        orderedCells.push({ x, y, distSq: camDistSq(x + 0.5, y + 0.5) });
      }
    }
    orderedCells.sort((a, b) => b.distSq - a.distSq);

    /*
     * 城格上的地面物品（2026-12-30 用户）：「城市美术永远在地形美术之上的最底层」。
     * 这些格子里的物品在上面已经画过一次（被城体压住），这里在城市层之后再画一遍，
     * 让城里掉的东西看得见（城体与驻军之上、城外单位之下）。
     */
    const cityDrops = cityDropCells(state, cities.values(), view.board);

    const idleFrames = new Map<AngledUnitOutline, IdleFrames>();
    const unitIdleKeyOf = (unit: Unit, art: string): string => {
      const isMine = ui?.me !== undefined && unit.owner === ui.me;
      const act = isMine ? activityFor(terrain, unit) : 'r';
      const mods = modulesOf(unit);
      const off = mods.length ? [...offlineModules(terrain, unit)].sort().join(',') : '';
      const layer = unitLayer(terrain, unit);
      const h = heightAt(terrain, unit.x, unit.y);
      const extra = unitArtUsesInstance(art) ? JSON.stringify([unit.status, unit.hatchLeft, unit.custom]) : '';
      return `${unit.type}|${art}|${unit.owner}|${unit.x},${unit.y},${h}|${unit.hp}/${maxHpOf(terrain, unit)}/${extraHpOf(unit)}|${act}|${layer}|${mods.join(',')}|${off}|${extra}`;
    };
    const drawUnit = (unit: Unit): void => {
      // 血核的轮廓会随时间缩放。静态层只能登记命中面，首次合成和后续帧均在前景画一次，避免残影。
      const art = unitArtIdOf(unit.type, state.unitTypes[unit.type]?.artId, unit.custom);
      const grouped = state.units.length > 80 && !cam.topDown && !unitArtUsesInstance(art) && !isUnitAnimating(art, unit);
      const cycle = staticCtx && idle && !inMotion(unit.id)
        ? idleCycle(unit, art, grouped)
        : undefined;
      if (cycle || inMotion(unit.id)) {
        // 只登记命中面。字牌和潜航标记还有独立命中区域，保留原来的空裁剪路径。
        const clip = unitLayer(terrain, unit) === 'underwater' ||
          !hasAngledUnitArt(art);
        if (clip) {
          targetCtx.save();
          targetCtx.beginPath();
          targetCtx.clip();
        }
        paintUnit(targetCtx, unit, terrain, false, false, ui?.me, clip ? true : 'only');
        if (clip) targetCtx.restore();
        if (cycle) {
          const at = site();
          const outline = grouped && !clip ? faces[at.order]!.sprite?.outline : undefined;
          const frames: IdleFrames | undefined = outline && (idleFrames.get(outline) ?? new Map());
          if (outline && frames) idleFrames.set(outline, frames);
          const idleKey = !frames ? unitIdleKeyOf(unit, art) : undefined;
          const prev = idleKey ? prevIdlePool.get(unit.id) : undefined;
          const spawning = !frames && !!heroFx.unitSpawnPose(unit.id, performance.now());
          const reuse: IdleReuse | undefined = prev && !spawning
            ? (prev.key === idleKey ? prev.reuse : (prev.reuse.layer ? { layer: prev.reuse.layer } : undefined))
            : undefined;
          const brush = idlePainter(cycle, (c, selected, target, pose) =>
            paintUnit(c, unit, terrain, selected, target, ui?.me, false, undefined, undefined, undefined, pose),
            bounds(at.points), at.order, resume?.get(unit.id), frames, idleBudget, reuse);
          unitSymbols.set(unit.id, { dynamic: true, idle: brush, idleKey, at, paint: (c, selected, target) =>
            brush.draw(c, selected, target, idleTime, heroFx.isUnitHighFps(unit.id, performance.now()) ? 1 : idleBounds.length) });
        }
        return;
      }
      const dynamic = !!staticCtx && !orbitSymbols && isUnitAnimating(art, unit);
      paintUnit(targetCtx, unit, terrain, false, false, ui?.me, dynamic ? 'only' : true);
      unitSymbols.set(unit.id, { dynamic, at: site(), paint: (ctx, selected, target) =>
        paintUnit(ctx, unit, terrain, selected, target, ui?.me, false) });
    };
    /*
     * 城外单位延后到**所有地形画完**再画（2026-11-30）。
     *
     * 原来单位跟着自己那一格走：格子按"远→近"排序，前方邻格更近、画得更晚，
     * 它的地形就会顺手盖住单位向下伸出的脚底——血条左边的"可行动"小圆点首当其冲，
     * 特定视角下看着像被削掉一块。单位不是贴地的装饰，它必须完整可读。
     *
     * 延后之后仍然是画家算法（按脚点距离从远到近），单位之间该遮挡的还遮挡；
     * 城内驻军留在原地，它们是"在城墙之后"，不能被这一层带出来。
     */
    const garrisons = state.units.filter((unit) => cityCellIds.has(unit.y * grid.w + unit.x));
    const signature = cacheGround && useLayerCache
      ? groundSignature(view, terrain, visible, bedAt, garrisons, ui) : undefined;
    const cached = signature !== undefined && groundCache?.key === signature ? groundCache : undefined;
    if (cached && groundBitmap) {
      copyPixels(targetCtx, groundBitmap);
      faces = cached.faces.slice();
      cellSurfaces = cached.surfaces;
      cityWalkSurfaces = cached.walks;
      unitSymbols = new Map(cached.units);
      citySymbols = cached.cities;
      waterCells = cached.waterCells;
      activeWaterBodies = cached.waterBodies;
      boardSeams = cached.seams;
    } else {
      const exposure = (index: number): TerrainExposure => {
        if (!state.fog || visible.has(index)) return 1;
        return view.terrainHidden && view.rememberedTiles.has(index) ? 2 : 0;
      };
      // 转动镜头只改变投影，不改变同一视野下的地形接缝、水域及山脊。
      if (terrainCache?.view !== view || terrainCache.relief !== relief) {
        // Ordinary fog dims terrain that is already public. Blackout uses remembered terrain only.
        const crestExposure = (index: number): TerrainExposure => exposure(index) || (view.terrainHidden ? 0 : 2);
        terrainCache = {
          view, relief,
          crests: mountainCrests(terrain, crestExposure, cityCellIds),
          seams: terrainSeams(terrain, exposure, cityCellIds, relief === null),
          water: analyzeWater(terrain, bedAt),
        };
      }
      boardSeams = terrainCache.seams;
      if (relief === 'slope' && elevationCache?.view !== view) {
        const field = terrainElevation(terrain, exposure, type => heights[type] ?? 0, cityCellIds);
        elevationCache = { view, field };
      }
      const elevationField = relief === 'slope' ? elevationCache?.field : undefined;
      const waterField = terrainCache.water;
      activeWaterBodies = waterField.bodies;
      if (useLayerCache) {
        for (const { x, y } of orderedCells) {
          const i = y * grid.w + x;
          const cellTerrain = at(terrain, x, y);
          if (cellTerrain === undefined || !isWaterTerrain(cellTerrain) || blackoutHeights.has(i)) continue;
          waterCells.push({
            x, y, terrain: cellTerrain, dark: state.fog && !visible.has(i), meta: waterField.meta[i] ?? defaultWaterMeta,
            eastEdge: x === grid.w - 1, westEdge: x === 0, southEdge: y === grid.h - 1, northEdge: y === 0,
          });
          // 格线在水波上方、地形与单位下方，先画进静态前景。
          if (waterGridInStatic) paintWaterGridAndContours(targetCtx, x, y, cellTerrain, terrain);
        }
        // 保持底座、水体、陆地、单位的绘制顺序。静水与地形一起缓存，换兵和移动不再重铺河海。
        if (!canAnimateWater(terrain)) {
          if (incremental) yield;
          yield* paintWaterLayer(targetCtx, terrain, 0, incremental);
        }
      }
      if (incremental) yield;
      const flat = orbitOverview && !elevationField && !blackoutHeights.size
        ? paintPlainRuns(targetCtx, terrain, visible, ui?.boardView) : undefined;
      const chunk = pixels > 4_000_000 ? 280 : 520;
      let cells = 0;
      for (const { x, y } of orderedCells) {
        if (incremental && ++cells % chunk === 0) yield;
        const index = y * grid.w + x;
        const blackoutZ = blackoutHeights.get(index);
        if (blackoutZ !== undefined) {
          const top = paintBlackoutMonolith(targetCtx, x, y, blackoutZ, blackoutAlphas.get(index) ?? 0.98, terrain);
          faces.push({ cell: { x, y }, points: top });
          // 公开目标可以在未知格的雾面上标出，不读取雾下真实地形。
          if (ui?.objectiveZones?.length) cellSurfaces.set(index, { order: faces.length - 1, points: top, x, y, z: blackoutZ });
          continue;
        }

        const dark = state.fog && !visible.has(index);
        const cellTerrain = at(terrain, x, y) ?? 'plain';
        const elevation = heightAt(terrain, x, y);
        const slope = boardSeams[index]?.hillSlope;
        const mesh = slope ? projectHillSlope(x, y, elevation, slope) : undefined;
        const levels = elevationField?.[index];
        const surface = levels ? projectTerrainSurface(x, y, levels) : undefined;
        const crest = terrainCache.crests[index];
        const mountain = crest ? projectMountain(x, y, elevation, surface, crest) : undefined;
        const top = mountain?.rim ?? surface?.rim ?? mesh?.rim ?? rhombus(x, y, 1, elevation);
        const cellSides = sidesAt(x, y, 1);

        if (isWaterTerrain(cellTerrain)) {
          const eastEdge = x === grid.w - 1;
          const westEdge = x === 0;
          const southEdge = y === grid.h - 1;
          const northEdge = y === 0;
          if (eastEdge && cellSides.east) {
            faces.push({
              cell: { x, y },
              points: [
                project(x + 1, y, elevation),
                project(x + 1, y + 1, elevation),
                project(x + 1, y + 1, boardFloor),
                project(x + 1, y, boardFloor),
              ],
            });
          }
          if (westEdge && cellSides.west) {
            faces.push({
              cell: { x, y },
              points: [
                project(x, y, elevation),
                project(x, y + 1, elevation),
                project(x, y + 1, boardFloor),
                project(x, y, boardFloor),
              ],
            });
          }
          if (southEdge && cellSides.south) {
            faces.push({
              cell: { x, y },
              points: [
                project(x, y + 1, elevation),
                project(x + 1, y + 1, elevation),
                project(x + 1, y + 1, boardFloor),
                project(x, y + 1, boardFloor),
              ],
            });
          }
          if (northEdge && cellSides.north) {
            faces.push({
              cell: { x, y },
              points: [
                project(x, y, elevation),
                project(x + 1, y, elevation),
                project(x + 1, y, boardFloor),
                project(x, y, boardFloor),
              ],
            });
          }
          if (useLayerCache) {
            if (dark) polygon(targetCtx, top, FOG_SHADE);
          } else {
            if (eastEdge && cellSides.east) paintWaterCutawayFace(targetCtx, cellTerrain, x + 1, y, x + 1, y + 1, 'east', dark, nowSec);
            if (westEdge && cellSides.west) paintWaterCutawayFace(targetCtx, cellTerrain, x, y, x, y + 1, 'west', dark, nowSec);
            if (southEdge && cellSides.south) paintWaterCutawayFace(targetCtx, cellTerrain, x, y + 1, x + 1, y + 1, 'south', dark, nowSec);
            if (northEdge && cellSides.north) paintWaterCutawayFace(targetCtx, cellTerrain, x, y, x + 1, y, 'north', dark, nowSec);
            if (orbitSymbols && grid.w * grid.h > 1024) {
              // 拖转期间仍区分水深，省去每格的岸线纹理裁剪。松手恢复完整水面。
              polygon(targetCtx, top, colorOf(cellTerrain), '#39577224');
            } else {
              paintWaterBaseTile(targetCtx, x, y, cellTerrain, terrain, waterField.meta[index] ?? defaultWaterMeta);
              paintWaterGridAndContours(targetCtx, x, y, cellTerrain, terrain);
            }
            if (dark) polygon(targetCtx, top, FOG_SHADE);
          }
        } else if (!flat?.[index]) {
          paintTerrain(targetCtx, x, y, terrain, dark, mesh, surface, elevationField, mountain);
        }

        // 若背风侧紧邻高耸暗幕高墙，投下一道柔和墙影以突出高度落差
        if (blackoutHeights.size > 0) {
          const backX = cellSides.east ? x - 1 : cellSides.west ? x + 1 : -1;
          const backY = cellSides.south ? y - 1 : cellSides.north ? y + 1 : -1;
          const b1 = backX >= 0 && backX < grid.w ? blackoutHeights.get(y * grid.w + backX) : undefined;
          const b2 = backY >= 0 && backY < grid.h ? blackoutHeights.get(backY * grid.w + x) : undefined;
          if ((b1 !== undefined && b1 > elevation + 8) || (b2 !== undefined && b2 > elevation + 8)) {
            polygon(targetCtx, top, 'rgba(14, 22, 32, 0.16)');
          }
        }

        const patches = mountain?.faces ?? (surface ?? mesh)?.patches;
        if (patches) {
          for (const { points } of patches) faces.push({ cell: { x, y }, points });
        } else {
          faces.push({ cell: { x, y }, points: top });
        }

        // 扩展棋盘染色视图
        const viewTint = ui?.boardView?.get(index);
        if (viewTint && !flat?.[index]) polygon(targetCtx, top, viewTint);
        const glyph = ui?.boardGlyph?.get(index);
        if (glyph) {
          const [gx, gy] = project(x + 0.5, y + 0.5, elevation);
          targetCtx.fillStyle = '#24302a';
          targetCtx.font = 'bold 11px system-ui, sans-serif';
          targetCtx.textAlign = 'center';
          targetCtx.textBaseline = 'middle';
          targetCtx.fillText(glyph, gx, gy);
        }
        /*
         * 会跟着视角转的方向标注（风向箭头）。
         *
         * 和上面那枚字符不一样：字符的字形朝向是死的，相机一转就和地形对不上。
         * 这里拿到的是**网格坐标**里的方向，乘上相机旋转、按"平面俯视"算屏幕角度
         * （tilt 只压扁不转向，所以在俯视平面上算完再乘 tilt 就对了）。
         */
        const arrow = ui?.boardArrow?.get(index);
        if (arrow && (arrow.x !== 0 || arrow.y !== 0)) {
          const [ax, ay] = project(x + 0.5, y + 0.5, elevation);
          const rotX = arrow.x * metrics.cosY - arrow.y * metrics.sinY;
          const rotY = (arrow.x * metrics.sinY + arrow.y * metrics.cosY) * metrics.sinP;
          const len = Math.hypot(rotX, rotY);
          if (len > 0.01) {
            const ux = rotX / len;
            const uy = rotY / len;
            const half = 3.4;
            const hx = ax + ux * half;
            const hy = ay + uy * half;
            const wingX = -uy * 2.2;
            const wingY = ux * 2.2;
            targetCtx.save();
            targetCtx.strokeStyle = 'rgba(52, 92, 66, 0.9)';
            targetCtx.fillStyle = 'rgba(52, 92, 66, 0.9)';
            targetCtx.lineWidth = 1.2;
            targetCtx.beginPath();
            targetCtx.moveTo(ax - ux * half, ay - uy * half);
            targetCtx.lineTo(hx, hy);
            targetCtx.stroke();
            targetCtx.beginPath();
            targetCtx.moveTo(hx, hy);
            targetCtx.lineTo(hx - ux * 2.6 + wingX, hy - uy * 2.6 + wingY);
            targetCtx.lineTo(hx - ux * 2.6 - wingX, hy - uy * 2.6 - wingY);
            targetCtx.closePath();
            targetCtx.fill();
            targetCtx.restore();
          }
        }

        cellSurfaces.set(index, { order: faces.length - 1, points: top, x, y, z: elevation });

        // 矿址公开，仅画地表标志，不新增命中面，移动和攻击高亮仍能覆盖它。
        if (state.mineSites?.some(p => p.x === x && p.y === y)) {
          const [mx, my] = project(x + 0.5, y + 0.5, elevation + 0.45);
          targetCtx.save();
          polygon(targetCtx, top, '#ffcd453d', '#ffdf70', 1.4);
          targetCtx.translate(mx, my);
          targetCtx.fillStyle = '#493018';
          targetCtx.strokeStyle = '#ffe18b';
          targetCtx.lineWidth = 1;
          targetCtx.beginPath();
          targetCtx.roundRect(-10, -6.2, 20, 12.4, 3);
          targetCtx.fill();
          targetCtx.stroke();
          targetCtx.fillStyle = '#ffdf6c';
          targetCtx.beginPath();
          targetCtx.moveTo(-8, 0);
          targetCtx.lineTo(-5, -3.6);
          targetCtx.lineTo(-2, 0);
          targetCtx.lineTo(-5, 3.6);
          targetCtx.closePath();
          targetCtx.fill();
          targetCtx.fillStyle = '#fff5cf';
          targetCtx.font = 'bold 8.8px system-ui, sans-serif';
          targetCtx.textAlign = 'center';
          targetCtx.textBaseline = 'middle';
          targetCtx.fillText('矿', 3.5, 0.3);
          targetCtx.restore();
        }

        // 地雷/水雷等地面标记
        const marks = marksByCell.get(index);
        if (marks && marks.length > 0) {
          const [mx, my] = project(x + 0.5, y + 0.5, elevation + 0.5);
          const mine = ui?.me !== undefined && marks[0]!.owner === ui.me;
          targetCtx.save();
          targetCtx.beginPath();
          targetCtx.ellipse(mx, my, 5.2, 3.2, 0, 0, Math.PI * 2);
          if (mine) {
            targetCtx.fillStyle = '#363b40cc';
            targetCtx.fill();
            targetCtx.fillStyle = '#e56847';
            targetCtx.beginPath();
            targetCtx.arc(mx, my - 0.5, 1.5, 0, Math.PI * 2);
            targetCtx.fill();
          } else {
            targetCtx.setLineDash([2.5, 2]);
            targetCtx.strokeStyle = '#c43b33';
            targetCtx.lineWidth = 1.3;
            targetCtx.stroke();
          }
          targetCtx.restore();
        }

        /*
         * 地上的东西（**普通对局也要画**——玩家光看地面看不出有物品）。
         *   · 兜底美术 = 黄圈 + 里面一个数字（和远征一直是同一套）；
         *   · 以后升级美术走 `floorDropArtOf(fromType)` 这个接口（见 ui/floor-drop-art.ts）：
         *     有专属美术就按它画，没有就画兜底黄圈。
         * 视图已按视野裁剪，绘制时再跳过暗格。
         * 只有**兵种阵亡标记**（`fromType` 不是 `item:` / `key` 的远征老写法）才只给远征局——
         * 普通对局杀兵不该冒黄圈「1」。具体物品（`item:<id>`）所有对局都画。
         */
        if (!dark && state.drops && state.drops.length > 0) {
          const onTile = state.drops.filter((d) => d.x === x && d.y === y && (d.board ?? 'earth') === view.board);
          const lootOn = state.lootOwner !== undefined;
          const hasKey = lootOn && onTile.some((d) => d.fromType === 'key');
          const here = onTile.filter((d) => d.fromType.startsWith('item:') || (lootOn && d.fromType !== 'key'));
          if (here.length > 0 || hasKey) {
            const [lx, ly] = project(x + 0.5, y + 0.5, elevation + 0.34);
            /* 2026-12-29 落地物品美术框架（见 ui/floor-drop-art.ts）：≤3 件散开画小图、
             * >3 件画垃圾堆 + 前 3 个图标；没注册真美术的先用占位符布袋。格子像素边长用
             * 同一高程的菱形对角线估一个（近大远小跟着相机走）。 */
            const cell = Math.max(10, Math.hypot(project(x + 1, y, elevation)[0] - project(x, y, elevation)[0],
              project(x + 1, y, elevation)[1] - project(x, y, elevation)[1]));
            paintFloorDrops(targetCtx, lx, ly, cell, here, { hasKey });
          }
        }

        /*
         * 箱子（2026-11-29）：走上去就开。三档用不同颜色，
         * 让玩家远远看一眼就知道"那一个值不值得绕路"。
         */
        if (!dark && state.chests && state.chests.length > 0) {
          const chest = state.chests.find((c) => c.x === x && c.y === y);
          if (chest) {
            const [cx2, cy2] = project(x + 0.5, y + 0.5, elevation + 0.3);
            targetCtx.save();
            targetCtx.beginPath();
            targetCtx.rect(cx2 - 3, cy2 - 2.6, 6, 5.2);
            // 二档以上是上锁的：颜色更深、箱盖上加一道锁扣（2026-11-29）
            targetCtx.fillStyle = chest.tier === 3 ? '#8a5f24' : chest.tier === 2 ? '#6f5a3c' : '#8a7255';
            targetCtx.fill();
            targetCtx.strokeStyle = '#3a2d1c';
            targetCtx.lineWidth = 0.8;
            targetCtx.stroke();
            if (chest.tier >= 2) {
              targetCtx.beginPath();
              targetCtx.arc(cx2, cy2 - 0.2, 1.1, 0, Math.PI * 2);
              targetCtx.fillStyle = '#e6cf8a';
              targetCtx.fill();
            }
            targetCtx.beginPath();
            targetCtx.moveTo(cx2 - 3, cy2 - 0.2);
            targetCtx.lineTo(cx2 + 3, cy2 - 0.2);
            targetCtx.strokeStyle = '#e0c9a0';
            targetCtx.lineWidth = 0.6;
            targetCtx.stroke();
            targetCtx.restore();
          }
        }


        const city = cities.get(index);
        if (city) {
          const hitCell = cityHitCells.get(city.id) ?? { x: city.x, y: city.y };
          paintCity(targetCtx, city, false, false, dark, hitCell);
          const at = site();
          citySymbols.set(city.id, { at, paint: (ctx, selected, target) =>
            paintCity(ctx, city, target, selected, dark, hitCell, false) });
          // 城内逐格压在城体大命中面之上：有驻军的格直接归该格（不带 cityId，点/悬停绝不误选城市或跳格），
          // 空城格仍带 cityId 并精确对应当前格坐标，城顶轮廓与铭牌继续负责随时点开城市。
          // 2026-12-16：**4 格全被占**（`cityOccupied`）时每格仍只带 `{x,y}`——点格子是选单位/建筑，
          // 但城顶铭牌 (`cityBadge`) 和城体大命中面仍带 cityId（见 `cityHitCells` 兜底），
          // 循环点同一格能翻到"城市"（铭牌在单位之上、先中）。
          const walkPolys: Array<{ ct: { x: number; y: number }; ti: number; poly: Point[] }> = [];
          for (const ct of cityTiles(city)) {
            const ti = ct.y * grid.w + ct.x;
            const poly = rhombus(ct.x, ct.y, 1, 0.35);
            walkPolys.push({ ct, ti, poly });
            faces.push({
              cell: units.has(ti) ? { x: ct.x, y: ct.y } : { x: ct.x, y: ct.y, cityId: city.id },
              points: poly,
            });
          }
          const walkOrder = site().order;
          for (const { ct, ti, poly } of walkPolys) {
            cityWalkSurfaces.set(ti, {
              order: walkOrder, points: poly, x: ct.x, y: ct.y, z: 0.35,
            });
          }
          // 城内驻军统一在 3D 城体之后按从远到近绘制，既不被城墙挡住，也能准确点选每个驻军
          const garrisonUnits: Unit[] = [];
          for (const ct of cityTiles(city)) {
            const g = units.get(ct.y * grid.w + ct.x);
            if (g) garrisonUnits.push(...g);
          }
          garrisonUnits.sort(
            (a, b) => camDistSq(b.x + 0.5, b.y + 0.5) - camDistSq(a.x + 0.5, a.y + 0.5) || stackRank(state, b) - stackRank(state, a),
          );
          for (const unit of garrisonUnits) {
            drawUnit(unit);
          }
          /*
           * 2026-12-30 用户：「城市美术永远在地形美术之上的最底层」——城格上的地面物品在格子里
           * 先被城体压住了，所以这里补画一遍：同一格如果有落在地上的物品，画在城体（和城内驻军）
           * 之上，免得物品掉进城里就彻底看不见（面板点不到、循环点同一格也翻不到）。
           * 只画这一格**本来的地形层**（`elevation` 已取 terrain 的高度，不是城的抬升）。
           */
          for (const ct of cityTiles(city)) {
            if (dark) continue;
            const drop = cityDrops.get(ct.y * grid.w + ct.x);
            if (!drop) continue;
            const [lx, ly] = project(ct.x + 0.5, ct.y + 0.5, elevation + 0.34);
            const cell = Math.max(10, Math.hypot(project(ct.x + 1, ct.y, elevation)[0] - project(ct.x, ct.y, elevation)[0],
              project(ct.x + 1, ct.y, elevation)[1] - project(ct.x, ct.y, elevation)[1]));
            paintFloorDrops(targetCtx, lx, ly, cell, drop.here, { hasKey: drop.hasKey });
          }
        }
      }
      if (incremental) yield;
      if (signature !== undefined) {
        groundBitmap ??= canvas.ownerDocument.createElement('canvas');
        const buffer = groundBitmap.getContext('2d');
        if (buffer) {
          if (groundBitmap.width !== width) groundBitmap.width = width;
          if (groundBitmap.height !== height) groundBitmap.height = height;
          buffer.clearRect(0, 0, width, height);
          copyPixels(buffer, staticCanvas);
          groundCache = {
            key: signature, faces: faces.slice(), surfaces: cellSurfaces, walks: cityWalkSurfaces,
            units: new Map(unitSymbols), cities: citySymbols, waterCells, waterBodies: activeWaterBodies, seams: boardSeams,
          };
        }
      }
    }

    // 城市时代铭牌层：画在所有地形、树林与建筑之后，但在城外兵种之前，避免时代标识遮拦邻近兵种
    for (const city of cities.values()) {
      if (city.ruined || city.era < 1 || city.era > 8) continue;
      const cTiles = cityTiles(city);
      const visTiles = state.fog ? cTiles.filter(({ x, y }) => visible.has(y * grid.w + x)) : cTiles;
      if (visTiles.length === 0) continue;
      const team = seatColorOf(state, city.owner) ?? '#6e6a60';
      const citySides = sidesAt(city.x, city.y, city.size);
      let badgeU = citySides.east ? city.x + city.size * 0.94 : citySides.west ? city.x + city.size * 0.06 : city.x + city.size * 0.5;
      let badgeV = citySides.south ? city.y + city.size * 0.94 : citySides.north ? city.y + city.size * 0.06 : city.y + city.size * 0.5;
      // 若城市仅部分露在浓雾边缘、默认铭牌落点位于未知浓雾下，改挂到离镜头最近的可见城格，避免铭牌悬空浮在暗幕高墙上
      const checkBx = Math.max(0, Math.min(grid.w - 1, Math.floor(badgeU)));
      const checkBy = Math.max(0, Math.min(grid.h - 1, Math.floor(badgeV)));
      if (state.fog && !visible.has(checkBy * grid.w + checkBx)) {
        let bestTile = visTiles[0]!;
        let bestDist = Infinity;
        for (const vt of visTiles) {
          const d = camDistSq(vt.x + 0.5, vt.y + 0.5);
          if (d < bestDist) {
            bestDist = d;
            bestTile = vt;
          }
        }
        badgeU = bestTile.x + 0.5;
        badgeV = bestTile.y + 0.5;
      }
      const [bx, by] = project(badgeU, badgeV, 0.2);
      const hitCell = cityHitCells.get(city.id) ?? { x: city.x, y: city.y };
      const pillH = 11;
      const badgeFace = (pillW: number): Face => {
        return {
          cell: { x: hitCell.x, y: hitCell.y, cityId: city.id },
          cityBadge: true,
          points: [
            [bx - pillW / 2, by - pillH / 2],
            [bx + pillW / 2, by - pillH / 2],
            [bx + pillW / 2, by + pillH / 2],
            [bx - pillW / 2, by + pillH / 2],
          ],
        };
      };
      const paintBadge = (ctx: CanvasRenderingContext2D, selected: boolean, target: boolean): Face => {
        const damaged = city.maxHp > 0 && city.hp < city.maxHp;
        const showBar = damaged || target || selected;
        const pillW = showBar ? 38 : 20;
        ctx.fillStyle = 'rgba(250,247,238,0.9)';
        ctx.strokeStyle = target ? '#b93831' : selected ? '#174d76' : team;
        ctx.lineWidth = target || selected ? 1.5 : 1.0;
        ctx.beginPath();
        ctx.roundRect(bx - pillW / 2, by - pillH / 2, pillW, pillH, 3);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#2a2a24';
        ctx.font = 'bold 8.5px system-ui, sans-serif';
        ctx.textAlign = showBar ? 'left' : 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`E${city.era}`, showBar ? bx - pillW / 2 + 3 : bx, by + 0.5);
        if (showBar && city.maxHp > 0) {
          const barX = bx - pillW / 2 + 16;
          const barW = pillW - 19;
          const ratio = Math.max(0, Math.min(1, city.hp / city.maxHp));
          ctx.fillStyle = '#d7cdb8';
          ctx.fillRect(barX, by - 1.5, barW, 3);
          ctx.fillStyle = ratio > 0.5 ? '#55906a' : ratio > 0.25 ? '#cc8838' : '#b93831';
          ctx.fillRect(barX, by - 1.5, barW * ratio, 3);
        }
        return badgeFace(pillW);
      };
      const initFace = paintBadge(targetCtx, false, false);
      faces.push(initFace);
      cityBadges.set(city.id, { at: site(), hit: initFace, paint: paintBadge });
    }

    const pendingUnits: Array<{ unit: Unit; key: number }> = [];
    for (const { x, y, distSq } of orderedCells) {
      const index = y * grid.w + x;
      if (blackoutHeights.has(index) || cityCellIds.has(index)) continue;
      const group = units.get(index);
      if (!group) continue;
      group.sort((a, b) => stackRank(state, b) - stackRank(state, a));
      for (const unit of group) {
        pendingUnits.push({ unit, key: distSq - (unitLayer(state, unit) === 'air' ? 1e6 : 0) });
      }
    }

    // 地形全部落地之后，再把城外单位按脚点距离从远到近补上。
    pendingUnits.sort((a, b) => b.key - a.key);
    if (orbitOverview) targetCtx.imageSmoothingEnabled = false;
    // 关闭动画后，静态层需要实际绘制整支军队，不能按待机贴图的成本估算。
    const unitBatch = idle ? 384 : 64;
    let painted = 0;
    for (const { unit } of pendingUnits) {
      if (incremental && ++painted % unitBatch === 0) yield;
      drawUnit(unit);
    }
    if (orbitOverview) targetCtx.imageSmoothingEnabled = true;

    for (const ghost of view.ghosts) {
      const def = state.unitTypes[ghost.type];
      if (!def) continue;
      const [x, y] = project(ghost.x + 0.5, ghost.y + 0.5, heightAt(terrain, ghost.x, ghost.y));
      targetCtx.save();
      targetCtx.fillStyle = '#333e4a';
      targetCtx.globalAlpha = 0.65;
      targetCtx.textAlign = 'center';
      targetCtx.textBaseline = 'middle';
      targetCtx.font = 'bold 14px system-ui, sans-serif';
      targetCtx.fillText(def.short + '⋯', x, y);
      targetCtx.restore();
    }

    faceBoxes = faces.map(({ points, sprite }) => {
      if (!sprite) return bounds(points);
      const { outline, x, y, scale } = sprite;
      const { l, r, t, b } = outline.bounds;
      return { l: x + l * scale, r: x + r * scale, t: y + t * scale, b: y + b * scale };
    });
    if (incremental) {
      yield;
      if (sceneCache?.art !== unitArtRevision || idle !== (!!ui && uiMotionAllowed(canvas))) {
        draw(view, ui);
        return;
      }
      if (canvas.width !== width) canvas.width = width;
      if (canvas.height !== height) canvas.height = height;
    }
    faceIndex = undefined;
    prepareInteractions(ui);
    if (staticCtx && useLayerCache) {
      // 大图静态水面在地形阶段一次画好，影主、血核等单位单独刷新。
      stillWater = !canAnimateWater(terrain);
      if (stillWater) {
        stopAnimation();
        clearWaterBase();
      }
      const presentSec = incremental ? (performance.now() - animOrigin) / 1000 : nowSec;
      composeCanvasFrame(uiMotionAllowed(canvas) ? presentSec : 0);
      lastFrameAt = performance.now();
      if (!stillWater || hasMotionEffects(lastFrameAt) || hasAnimatedUnits() || (idleBounds.length && uiMotionAllowed(canvas))) {
        scheduleCanvasTick();
      }
    } else {
      paintInteractionFrame(targetCtx);
    }
  }

  const api = {
    draw,
    /**
     * **按指定时间重画一帧**（给 `ui-shot` 验证周期性动效用）。
     *
     * 正常路径的时间是 `(performance.now() - animOrigin)/1000`，
     * `animOrigin` 在构造时取走——**在外面改全局时钟无效**，
     * 截图永远停在同一个相位，所以留这个口子。
     */
    paintAt(timeSec: number): void {
      if (detail && latest) draw(latest.view, latest.ui);
      composeCanvasFrame(timeSec, undefined, true);
    },
    setPaused(next: boolean): void {
      if (paused === next) return;
      paused = next;
      if (paused) {
        if (detail && latest) {
          pendingDraw = { ...latest, relief: terrainRelief };
          cancelDetail();
        }
        stopAnimation();
        clearGroundCache();
        clearWaterBase();
      } else if (pendingDraw) scheduleCanvasTick();
      else refreshMotion();
    },
    refreshMotion,
    noteScroll(): void {
      scrollUntil = performance.now() + 100;
      prioritizeInteraction();
      // 快速平移后把下一帧的更新留给新视口，避免旧视口中排队的姿态占用名额。
      idleBudget.start();
      // 只有快速拖出已画范围才需要补全预览。之后无论滑到哪里都不再重启这次细化。
      if (detail && previewBounds && latest) {
        const next = viewportBounds(3 * BASE_SCALE);
        if (next && next.l >= previewBounds.l && next.r <= previewBounds.r &&
            next.t >= previewBounds.t && next.b <= previewBounds.b) return;
        cancelDetail();
        finishOrbit(latest.view, latest.ui, 'wholePreview');
      }
    },
    suspend(): void {
      cancelDetail();
      stopAnimation();
      clearGroundCache();
      clearWaterBase();
      orbitSymbols = undefined;
      unitOutlines.clear();
      activities.clear();
      latest = undefined;
      scrollUntil = interactionUntil = 0;
      pendingDraw = undefined;
      effectView = undefined;
      marching = undefined;
      motionEffects = undefined;
      combat = undefined;
      volley = undefined;
      sceneCache = undefined;
      elevationCache = undefined;
      terrainCache = undefined;
      overlays.length = 0;
      extraHits.clear();
      cellSurfaces.clear();
      cityWalkSurfaces.clear();
      unitSymbols.clear();
      lastIdleEnvKey = '';
      idleBounds.length = 0;
      idleBudget.start();
      citySymbols.clear();
      cityBadges.clear();
      faceBoxes = [];
      faceIndex = undefined;
      paintedState = null;
      sceneAnimated = false;
      hoverCell = null;
      faces = [];
      blackoutHeights.clear();
      waterCells = [];
      activeWaterBodies = [];
      boardSeams = [];
      cachedBottom = [];
      canvas.width = canvas.height = 1;
      staticCanvas.width = staticCanvas.height = 1;
    },
    getCamera(): AngledCamera {
      return { ...cam };
    },
    isDefaultCamera(): boolean {
      return yawDiff(cam.yaw, DEFAULT_ANGLED_CAMERA.yaw) < 0.01 &&
        Math.abs(cam.tilt - DEFAULT_ANGLED_CAMERA.tilt) < 0.01;
    },
    setCamera(next: Partial<AngledCamera>, preview = false): AngledCamera {
      const clamped = clampAngledCamera({ yaw: next.yaw ?? cam.yaw, tilt: next.tilt ?? cam.tilt });
      if (preview === !!orbitSymbols && clamped.topDown === cam.topDown && yawDiff(clamped.yaw, cam.yaw) < 0.0005 && Math.abs(clamped.tilt - cam.tilt) < 0.0005) {
        return { ...cam };
      }
      const same = clamped.yaw === cam.yaw && clamped.tilt === cam.tilt;
      cam = clamped;
      if (latest && !canvas.hidden) {
        if (!preview && orbitSymbols && !detail) {
          finishOrbit(latest.view, latest.ui, same ? undefined : 'preview');
        } else draw(latest.view, latest.ui, undefined, terrainRelief, preview);
      }
      return { ...cam };
    },
    resetCamera(): AngledCamera {
      cam = { ...DEFAULT_ANGLED_CAMERA };
      if (latest && !canvas.hidden) draw(latest.view, latest.ui);
      return { ...cam };
    },
    sceneSize(): { w: number; h: number } {
      return { ...scene };
    },
    setHover(cell: Cell | null): void {
      if (hoverCell?.x === cell?.x && hoverCell?.y === cell?.y) return;
      hoverCell = cell ? { x: cell.x, y: cell.y } : null;
      if (cell) prioritizeInteraction();
      if (!paintedState || canvas.hidden) return;
      if (staticCtx) {
        queueCanvasFrame();
      } else if (latest) {
        draw(latest.view, latest.ui);
      }
    },
    pick(clientX: number, clientY: number, preferredUnitIds?: readonly string[]): Cell | null {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const x = (clientX - rect.left) * scene.w / rect.width;
      const y = (clientY - rect.top) * scene.h / rect.height;
      const ui = latest?.ui;
      if (ui?.placingEgg) {
        // 只查这枚蛋的橙格，使用屏幕上那一帧的地形面。普通点兵和攻击仍按兵模判定。
        const surfaces = detail?.surfaces ?? cellSurfaces;
        let spot: Surface | undefined;
        for (const i of ui.placeable) {
          const tile = surfaces.get(i);
          if (!tile || (spot && tile.order <= spot.order)) continue;
          if (contains({ cell: tile, points: tile.points }, bounds(tile.points), x, y)) spot = tile;
        }
        if (spot) return { x: spot.x, y: spot.y };
      }
      const preferred = !cam.topDown && preferredUnitIds?.length ? preferredUnitIds : undefined;
      const hitFaces = detail?.faces ?? faces;
      const hitBoxes = detail?.boxes ?? faceBoxes;
      let frontUnit: Cell | undefined;
      let inkUnit: Cell | undefined;
      let gapUnit: Cell | undefined;
      let badgeHit: Cell | undefined;
      for (let i = hitFaces.length - 1; i >= 0; i--) {
        const extra = extraHits.get(i);
        if (extra) {
          for (const { face, box } of extra) {
            if (!contains(face, box, x, y)) continue;
            if (face.cityBadge) {
              badgeHit ??= face.cell;
              continue;
            }
            return frontUnit ?? inkUnit ?? gapUnit ?? face.cell;
          }
        }
        const face = hitFaces[i]!;
        const box = hitBoxes[i]!;
        const sprite = face.sprite;
        if (sprite) {
          if (x < box.l - 1 || x > box.r + 1 || y < box.t - 1 || y > box.b + 1) continue;
          const lx = (x - sprite.x) / sprite.scale;
          const ly = (y - sprite.y) / sprite.scale;
          if (!unitOutlines.contains(sprite.outline, lx, ly)) {
            if (!frontUnit) {
              if (gapUnit && !inkUnit && unitOutlines.containsInk(sprite.outline, lx, ly)) inkUnit = face.cell;
              else if (!gapUnit && unitOutlines.containsSolid(sprite.outline, lx, ly)) gapUnit = face.cell;
            }
            continue;
          }
          // 只在重叠兵模之间按当前指令挑目标。两名可用目标仍按绘制顺序取前景。
          if (!preferred || !face.unitId) return frontUnit ?? face.cell;
          if (preferred.includes(face.unitId)) {
            return { ...face.cell, targetUnitId: face.unitId };
          }
          frontUnit ??= face.cell;
          continue;
        }
        if (!contains(face, box, x, y)) continue;
        // 城市前景铭牌（E1/血条）不抢驻军兵模的命中，也不把空城格的精确悬停坐标拉偏到另一格；
        // 但在满编城市边缘或城体之外点击铭牌时仍稳定命中城市。
        if (face.cityBadge) {
          badgeHit ??= face.cell;
          continue;
        }
        if (frontUnit) return frontUnit;
        if (inkUnit) return inkUnit;
        if (gapUnit) return gapUnit;
        if (badgeHit && !preferred && !face.cell.cityId) return badgeHit;
        /*
         * 2026-12-16 用户：城 4 格全占时「多次点同一个格子循环点到城市」。
         * 这一面是城内某一格（带 x,y、没 cityId）；若这座城的 `cityHitCache`
         * 标着 `cityOccupied`，就把它认作城市命中（`cityId` 带上）——
         * 上层 pickUnitId 的同格循环会在"先单位，再城市"之间翻。
         */
        if (!face.cell.cityId) {
          const cid = cityOccupiedIdAt(face.cell.x, face.cell.y);
          if (cid) return { x: face.cell.x, y: face.cell.y, cityId: cid, cityOccupied: true };
        }
        return face.cell;
      }
      if (frontUnit) return frontUnit;
      if (inkUnit) return inkUnit;
      if (gapUnit) return gapUnit;
      if (badgeHit) return badgeHit;
      /*
       * 兜底：**没压在任何一面上时，取最近的那一面**（2026-12-03）。
       *
       * 为什么需要：斜视图下相邻两格的四边形之间会留下极窄的缝，
       * 点在缝上、格子的上边沿、或者面向远端收起的那一小条时，
       * 上面那圈 `contains` 全都判 false，`pick` 就返回 null。
       * 表现是**"时灵时不灵"**——同一个格子点中间能中、点上沿就没反应，
       * 玩家完全没法从画面上理解为什么。
       *
       * 只有一格宽的限制：最近的面的中心离点击点超过一格对角长度就还是
       * 返回 null（点在天上、点在图外时不该硬塞一个格子给人）。
       */
      let best: Cell | null = null;
      let bestD = Infinity;
      for (let i = 0; i < hitFaces.length; i++) {
        // 只给棋盘缝隙兜底，避免透明像素再次吸附到前景兵模。
        if (hitFaces[i]!.sprite) continue;
        const box = hitBoxes[i];
        if (!box) continue;
        const cx = (box.l + box.r) / 2;
        const cy = (box.t + box.b) / 2;
        const d = (cx - x) * (cx - x) + (cy - y) * (cy - y);
        if (d < bestD) {
          bestD = d;
          best = hitFaces[i]!.cell;
        }
      }
      if (!best || !Number.isFinite(bestD)) return null;
      // 允许的半径：一格的平均边长（按 scene 与网格数估），留一点余量
      const cw = grid.w > 0 ? scene.w / grid.w : scene.w;
      const ch = grid.h > 0 ? scene.h / grid.h : scene.h;
      const limit = cw * cw + ch * ch;
      return bestD <= limit ? best : null;
    },
    marker(x: number, y: number, span = 1, lift = 0): Point {
      const fx = Math.floor(x);
      const fy = Math.floor(y);
      const bz = paintedState && fx >= 0 && fy >= 0 && fx < paintedState.w && fy < paintedState.h
        ? blackoutHeights.get(fy * paintedState.w + fx)
        : undefined;
      const level = bz !== undefined ? bz : (paintedState ? heightAt(paintedState, fx, fy) : 0);
      const [left, top] = project(x + span / 2, y + span / 2, level + lift);
      return [left / scene.w, top / scene.h];
    },
  };
  /*
   * 给截图脚本留口子（只在 `?debug=point` 时生效，玩家碰不到）。
   */
  if (typeof win !== 'undefined' && win) {
    const q = new URLSearchParams(win.location.search);
    if (q.get('debug') === 'point') {
      /*
       * **每次都覆盖**：`solo` 截图会重建 board，只留第一个实例的话
       * `paintAt` 画的是一个已经不在页面上的 canvas（改了三帧都一样，就是撞了这个）。
       */
      (win as unknown as Record<string, unknown>).__angledBoard = api;
    }
  }
  return api;
}
