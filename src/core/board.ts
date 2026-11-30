/**
 * 棋盘（Board）—— 多图玩法的地基。
 *
 * ── 为什么要这一层 ───────────────────────────────────────
 *
 * 这套引擎原本假设"这一局只有一张图"：`s.w / s.h / s.tiles` 是全局的，
 * 所有坐标换算都写成 `y * s.w + x`。太空扩展要同时有地球、月球、
 * 以及若干座由玩家自己长大的空间站，这个假设必须拆掉。
 *
 * 拆法不是把 369 处 `s.w` 一次全改掉（那是一次无法验证的大爆炸），
 * 而是先把"图"变成一个有名字的东西：
 *   · 地球固定叫 `earth`，它的格**仍然**放在 `s.w / s.h / s.tiles` 里；
 *   · 别的图放在 `s.boards[id]`，由扩展在运行时创建（月球、空间站……）；
 *   · 任何"可能不是地球"的坐标计算，都改走本文件的 `boardOf / idxOn / xyOn`。
 *
 * 为什么地球不放进 `boards`：`structuredClone` 会把两份指向同一个数组的
 * 引用克隆成两份独立的副本。`playerView` 每次渲染都要克隆一次 state，
 * 一旦别名分叉，地球的格子就会在两个地方各改各的——这种 bug 极难查。
 * 所以地球保持原样，`boardOf(s, 'earth')` 直接返回 `s` 自己（它天然满足
 * `{ w, h, tiles }`），零拷贝、零别名。
 *
 * ── 迁移契约 ────────────────────────────────────────────
 *
 *   · 只处理地球的代码，可以继续用 `s.w / s.tiles`，不需要改；
 *   · 任何拿到 `Unit`、`City`、`Action` 的代码，先问 `boardIdOf(x)`，
 *     再用 `boardOf(s, id)` 取图——**不要假设它在地球**；
 *   · 默认值只有这里一处（`boardIdOf`），别在业务代码里写 `?? 'earth'`。
 */

import type { BoardId, BoardKind, GameState, Terrain, Tile } from './types.ts';

/** 地球的 id。所有缺省值都指向它。 */
export const EARTH: BoardId = 'earth';

/** 一张图的最小形状——地球（`GameState`）和 `Board` 都满足它 */
export interface BoardGrid {
  w: number;
  h: number;
  tiles: Tile[];
  mapBridges?: number[];
  bridgeDeck?: Record<string, Terrain>;
}

const sharedTiles = new WeakSet<Tile[]>();

/** 保存视图或上一手的地形。之后的棋局写入通过 setBoardTile 分离数组。 */
export function shareBoardTiles(tiles: Tile[]): Tile[] {
  sharedTiles.add(tiles);
  return tiles;
}

export function setBoardTile(board: BoardGrid, index: number, tile: Tile): void {
  if (sharedTiles.has(board.tiles)) board.tiles = board.tiles.slice();
  board.tiles[index] = tile;
}

/** 优先读棋盘当前的河床，兼容只在桥单位上留有记录的旧档。 */
export function bridgeBedAt(board: BoardGrid, i: number, recorded?: unknown): Terrain {
  return board.bridgeDeck?.[i] ?? (typeof recorded === 'string' ? recorded as Terrain : 'water');
}

/** 水军走河道：桥面下的通行条件由河床决定。 */
export function navalTerrainAt(board: BoardGrid, i: number): Terrain | undefined {
  const terrain = board.tiles[i]?.terrain;
  return terrain === 'bridge' ? bridgeBedAt(board, i) : terrain;
}

/**
 * 取一张图的格子。
 *
 * 找不到就退回地球：这只可能出现在两种情况下——旧存档（`boards` 是 undefined）
 * 或者扩展写了错的 id。退回地球至少不会崩，而且地球永远存在。
 * 真要严格报错，等有了"删图"的逻辑再说。
 */
export function boardOf(s: GameState, id: BoardId = EARTH): BoardGrid {
  if (id === EARTH) return s;
  return s.boards?.[id] ?? s;
}

/** 这个东西在哪张图上。undefined（旧存档/旧回放/单图玩法）一律算地球。 */
export function boardIdOf(o: { board?: BoardId } | null | undefined): BoardId {
  return o?.board ?? EARTH;
}

/** 这一局一共有哪些图，地球永远排第一（地图列表的顺序也照它） */
export function boardIds(s: GameState): BoardId[] {
  return [EARTH, ...Object.keys(s.boards ?? {})];
}

/** 图的名字：扩展可以给"月球"这种名字，没给就用 id */
export function boardName(s: GameState, id: BoardId): string {
  if (id === EARTH) return '地球';
  return s.boards?.[id]?.name ?? id;
}

/** 图是什么类型：地图列表的图标、"要不要跑气候"都看它 */
export function boardKindOf(s: GameState, id: BoardId): BoardKind {
  if (id === EARTH) return 'planet';
  return s.boards?.[id]?.kind ?? 'planet';
}

/** 这一格里有没有真正的棋盘（用来提前发现"扩展写了不存在的 id"） */
export function hasBoard(s: GameState, id: BoardId): boolean {
  return id === EARTH || !!s.boards?.[id];
}

/*
 * 下面两个是 `query.ts` 的 `idx / xyOf` 的"按图"版本。
 *
 * 保留两套而不是把旧的改签名：地球上的调用点太多，一次全改没法验证。
 * 新代码（尤其是处理非地球单位的路径）一律用这一对。
 */

/** 图内的格坐标 → 这张图里的格索引 */
export function idxOn(s: GameState, id: BoardId, x: number, y: number): number {
  return y * boardOf(s, id).w + x;
}

/** 这张图里的格索引 → 格坐标 */
export function xyOn(s: GameState, id: BoardId, i: number): { x: number; y: number } {
  const w = boardOf(s, id).w;
  return { x: i % w, y: Math.floor(i / w) };
}

/**
 * 按图取一格（越界返回 null）。
 *
 * 和 `rules.tileAtOn` 是同一件事，但放在这里是为了**避开循环依赖**：
 * `space/transit.ts` 需要它，而 rules 那条链会绕回扩展（rules → mark-registry
 * → expansions → space-age → silo → transit）。`board.ts` 只依赖 types，
 * 谁都能安全地引它。
 */
export function tileOn(s: GameState, id: BoardId, x: number, y: number): Tile | null {
  const b = boardOf(s, id);
  if (x < 0 || y < 0 || x >= b.w || y >= b.h) return null;
  return b.tiles[y * b.w + x] ?? null;
}

/**
 * 把一份 state 投影成"只在某一张图上"的视角，给**只读**的几何/规则计算用。
 *
 * 为什么要有它：走子、选址、寻路这些函数是按"一个 state 一张图"写的，
 * 里面到处是 `s.w / s.tiles / idx()`。与其把它们逐个改成"按图取格子"
 * （369 处引用，改完没法验证），不如在**入口**换一副眼镜：
 * 宽高和格子换成目标图的，单位和城市只留那张图的，其余字段原样沿用。
 *
 * 关键约束（写下来免得以后被误用）：
 *   · 只读。**不要**拿它 `push` 单位或改 `players`——改动会落在临时对象上，
 *     真状态看不见。要改状态就用真的 `state`。
 *   · 地球直接返回 `state` 自己，零开销；所以地球那条路上的代码行为不变。
 *   · `marks` 清空：水雷、火场目前只在地球，别的图上不该凭空出现。
 */
export function boardState(s: GameState, id: BoardId = EARTH): GameState {
  if (id === EARTH || !s.boards?.[id]) return s;
  const b = s.boards[id]!;
  return {
    ...s,
    w: b.w,
    h: b.h,
    tiles: b.tiles,
    mapBridges: b.mapBridges,
    bridgeDeck: b.bridgeDeck,
    units: s.units.filter((u) => boardIdOf(u) === id),
    cities: s.cities.filter((c) => boardIdOf(c) === id),
    marks: [],
  };
}

/** 单位所在那张图的视角（地球单位就是原 state，零拷贝） */
export function boardStateOf(s: GameState, u: { board?: BoardId }): GameState {
  return boardState(s, boardIdOf(u));
}
