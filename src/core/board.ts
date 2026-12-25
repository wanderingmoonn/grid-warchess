/**
 * 棋盘（Board）—— 多图玩法的地基。
 *
 * ── 为什么要这一层 ───────────────────────────────────────
 *
 * 这套引擎原本假设"这一局只有一张图"：`s.w / s.h / s.tiles` 是全局的，
 * 所有坐标换算都写成 `y * s.w + x`。太空扩展要同时有地球、月球、
 * 以及若干座由玩家自己长大的空间站，这个假设必须拆掉。
 *
 * 拆法是分批做的（2026-12-02 全部做完，共 1071 处）：先把"图"变成一个有名字的东西，
 * 再一类一类把读 `s.w / s.h / s.tiles` 的地方换过去。
 *   · 地球固定叫 `earth`，它的格**仍然**放在 `s.w / s.h / s.tiles` 里
 *     （因为克隆会让别名分叉，见下）；
 *   · 别的图放在 `s.boards[id]`，由扩展在运行时创建（月球、空间站……）；
 *   · 任何坐标计算都走 `boardOf / idxOn / xyOn`（吃 board 参数）；
 *     只处理地球的代码用 `earthW / earthH / earthTiles`（query.ts）。
 *
 * 为什么地球不放进 `boards`：`structuredClone` 会把两份指向同一个数组的
 * 引用克隆成两份独立的副本。`playerView` 每次渲染都要克隆一次 state，
 * 一旦别名分叉，地球的格子就会在两个地方各改各的——这种 bug 极难查。
 * 所以地球保持原样，`boardOf(s, 'earth')` 直接返回 `s` 自己（它天然满足
 * `{ w, h, tiles }`），零拷贝、零别名。
 *
 * ── 迁移契约（2026-12-02 起，`scripts/lint-boards.ts` 零容忍）─────
 *
 *   · **不要直接读 `s.w / s.h / s.tiles`**。这三样已经被护栏盯着，
 *     出现即红（`GameState` 上对应的字段注释也标了"新代码不要直接读"）。
 *   · 只处理地球 → `earthW(s)` / `earthH(s)` / `earthTiles(s)`。
 *     名字里就写着"我要地球"，不是靠"碰巧"。
 *   · 知道是哪张图 → `boardOf(s, boardId)` + `idxOn / xyOn / tileAtOn`。
 *   · 手里有 `Unit` / `City` → 先 `boardIdOf(x)`，**不要假设它在地球**。
 *   · 扩展里 → `c.board` + `(board, x, y)`（见 ability-hooks 的接口注释）。
 *   · 默认值只有这里一处（`boardIdOf`），别在业务代码里写 `?? 'earth'`。
 *
 * `boardState(s, id)` 会把 state 投影成"只有那一张图"的替身。它是对的，
 * 但**只许三个出口用**：本文件、`rules.ts`（按单位那张图算选址）、
 * `main.ts`（建造预览）。别处请用 `boardOf` —— 投影造出来的副本
 * 一旦被拿去写状态，改动会落在副本上。
 */

import type { BoardAttrs, BoardId, BoardKind, GameState, Tile } from './types.ts';

/** 地球的 id。所有缺省值都指向它。 */
export const EARTH: BoardId = 'earth';

/** 一张图的最小形状——地球（`GameState`）和 `Board` 都满足它 */
export interface BoardGrid {
  w: number;
  h: number;
  tiles: Tile[];
}

const sharedTiles = new WeakSet<Tile[]>();

/** 保存视图或上一手的地形。之后的棋局写入通过 setBoardTile 分离数组。 */
export function shareBoardTiles(tiles: Tile[]): Tile[] {
  sharedTiles.add(tiles);
  return tiles;
}

export function setBoardTile(board: Pick<BoardGrid, 'tiles'>, index: number, tile: Tile): void {
  if (sharedTiles.has(board.tiles)) board.tiles = board.tiles.slice();
  board.tiles[index] = tile;
}

/**
 * 「声明上有哪些图」——由**扩展包自己登记**进来。
 *
 * 为什么不直接问 `expansions.ts` / `space/planets.ts`：`board.ts` 是核心最底层，
 * 几乎谁都 import 它。反过来 import 星球那一套会成环（实测报错：
 * `Cannot access 'EARTH' before initialization`）。
 *
 * 所以这里只放一个登记点：谁提供"声明清单"（现在是 `space/planets.ts`），
 * 谁来登记。核心不关心它从哪来。
 */
let declaredIdsOf: ((s: GameState) => string[]) | null = null;

export function registerDeclaredBoardIds(fn: (s: GameState) => string[]): void {
  declaredIdsOf = fn;
}

function declaredPlanetIds(s: GameState): string[] {
  return declaredIdsOf ? declaredIdsOf(s) : [];
}

/**
 * "有声明、但图还没建"的那些 id（2026-12-04 步 3 起的护栏用）。
 *
 * 为什么要它：步 3 要做"图懒创建"，而 `boardOf` 找不到图时会**静默退回地球**。
 * 那会导致最糟的一种错——"标题写着月球，实际画的是地球"，不崩、不报错，
 * 玩家只觉得游戏坏了。所以在开发期把这种情况喊出来。
 *
 * 只看**声明**（`Expansion.planets`），不看 `s.boards`：
 * 已经在 `s.boards` 里的图当然建好了。
 */
function declaredButMissing(s: GameState, id: BoardId): boolean {
  if (id === EARTH) return false;
  if (s.boards?.[id]) return false;
  return declaredPlanetIds(s).includes(id);
}

/** 开发期警告用：同一条 id 只喊一次，免得每帧刷屏 */
const warnedMissing = new Set<string>();

function warnMissingBoard(s: GameState, id: BoardId, who: string): void {
  if (!declaredButMissing(s, id)) return;
  const key = `${s.seed}:${id}`;
  if (warnedMissing.has(key)) return;
  warnedMissing.add(key);
  console.warn(
    `[board] 图「${id}」有声明但还没建，${who} 拿到的是地球。` +
      `如果是"进入某张图"的入口，那里应该先建图（见 docs/AUDIT-BOARD-LAZY）。`,
  );
}

/**
 * 取一张图的格子。
 *
 * 找不到就退回地球：旧存档（`boards` 是 undefined）、扩展写了错的 id、
 * **或者这张图还没建（懒创建）**。退回地球至少不会崩，而且地球永远存在。
 *
 * 2026-12-04 步 3：退回之前先看一眼"它是不是有声明但没建"——是的话打一次警告。
 * 不改成报错，是因为这里每天要跑几十万次（AI 搜索、视野计算），
 * 报错会把正常的"图还没建"也变成炸点。
 */
export function boardOf(s: GameState, id: BoardId = EARTH): BoardGrid {
  if (id === EARTH) return s;
  const b = s.boards?.[id];
  if (b) return b;
  warnMissingBoard(s, id, 'boardOf');
  return s;
}

/** 这个东西在哪张图上。undefined（旧存档/旧回放/单图玩法）一律算地球。 */
export function boardIdOf(o: { board?: BoardId } | null | undefined): BoardId {
  return o?.board ?? EARTH;
}

/**
 * **已经建好**的图（地球永远排第一）。
 *
 * 2026-12-04 步 3：和 `declaredBoardIds` 分开。
 *   · 这个函数回答"现在真正有哪些格子表"——视野、规则全图扫描、存档都用它；
 *   · `declaredBoardIds` 回答"这一局有哪些图（含还没建的）"——地图列表用它。
 *
 * 分开的理由：懒创建之后，这两件事不再是同一件事。用错的后果很具体——
 * "遍历所有图算视野"如果拿到没建的图，就是白算一遍（还会触发退回地球的警告）。
 */
export function boardIds(s: GameState): BoardId[] {
  return [EARTH, ...Object.keys(s.boards ?? {})];
}

/**
 * 这一局**声明上有**的图（含还没建的），地球永远排第一。
 *
 * 来源是扩展的 `Expansion.planets` 声明 + 已经建出来的图。
 * 地图列表用它：玩家在星图上看到月球，就该能从列表切过去；
 * 切过去的那一步才真的把图建出来（显式建，见 `AUDIT-BOARD-LAZY`）。
 */
export function declaredBoardIds(s: GameState): BoardId[] {
  const out = [EARTH];
  const seen = new Set<BoardId>([EARTH]);
  for (const id of Object.keys(s.boards ?? {})) {
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  for (const id of declaredPlanetIds(s)) {
    if (seen.has(id)) continue;
    seen.add(id);
    out.push(id);
  }
  return out;
}

/** 图的名字：扩展可以给"月球"这种名字，没给就用 id */
export function boardName(s: GameState, id: BoardId): string {
  if (id === EARTH) return '地球';
  return s.boards?.[id]?.name ?? id;
}

/**
 * 这张图的物理属性（重力、气压）。
 *
 * 缺省 = **地球那种地方**（重力 100、气压 100）。理由：
 *   · 地球本身不在 `s.boards` 里（见文件头），没有地方挂；
 *   · 老存档、手绘地图、关卡图也都没有这个字段，而它们本来就都是地表。
 *
 * 所以"查不到"不是异常，是"按地球算"。这一点和地形那边**不一样**：
 * 地形名查不到要按虚空兜底（那是坏数据），属性查不到只是"没填，就是地球"。
 *
 * 2026-12-03 步 1：这两个数现在只用来**显示**，不参与任何规则。
 * 步 3 才会改成"环境效果从它们推出来"。
 */
export const EARTH_ATTRS: BoardAttrs = { gravity: 100, pressure: 100 };

export function attrsOf(s: GameState, id: BoardId = EARTH): BoardAttrs {
  if (id === EARTH) return EARTH_ATTRS;
  return s.boards?.[id]?.attrs ?? EARTH_ATTRS;
}

/**
 * 「图的类型」的**清单**（2026-12-03 步 7）。
 *
 * 加一种新类型（比如"小行星带"）就往这里加一条，别处不用改。
 * 但填的值**必须是这里的一员**——见下面的 `isBoardKind()`。
 *
 * 哪些地方按它分支（加类型时值得看一眼）：
 *   · `station.ts` 的 `isStationBoard()` —— "这格是不是站内"，站内一堆规则的总开关；
 *   · `fog.ts` —— 站内不做视野遮蔽；
 *   · `board-list.ts` —— 地图列表上那个字（站 / 轨 / 星 / 空）。
 *
 * 第五种 `space`（2026-12-25 起；原来是 `shadow`）——**异空间**：一张不在正常世界里的
 * 棋盘，懒创建（没人进去就不建）。世界阴面（修真「虚空放逐」）、口袋次元（恐怖老人）、
 * 曲速泡（异空间类收容物）都归这一类。`'shadow'` 是旧名，读档时由
 * `save-migrate.ts` 改成 `'space'`（见那里的 `fixLegacyBoardKinds`）。
 */
export const BOARD_KINDS = ['planet', 'station', 'orbit', 'space'] as const;

/** 旧名字（`'shadow'` → `'space'`）：读档迁移用，别在别处引用 */
export const LEGACY_BOARD_KIND_ALIAS: Readonly<Record<string, BoardKind>> = { shadow: 'space' };

/** 这个字符串是不是一份"合法的图类型" */
export function isBoardKind(v: unknown): v is BoardKind {
  return typeof v === 'string' && (BOARD_KINDS as readonly string[]).includes(v);
}

/**
 * 图是什么类型：地图列表的图标、"要不要跑气候"都看它。
 *
 * 存进来的值不认识时**按星球处理**，并且只在开发期打警告：
 * 这个字段是"显示 + 分支"，不是"数据完整性"的关键，不该让读档失败。
 * （真正的把关在写入侧：`Board.kind` 的类型只接受清单里的值。）
 */
export function boardKindOf(s: GameState, id: BoardId): BoardKind {
  if (id === EARTH) return 'planet';
  const k = s.boards?.[id]?.kind;
  if (k === undefined) return 'planet';
  if (!isBoardKind(k)) {
    if (typeof process !== 'undefined' && process.env?.NODE_ENV !== 'production') {
      console.warn(`[board] 图「${id}」的类型「${String(k)}」不在清单里，按星球处理`);
    }
    return 'planet';
  }
  return k;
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

/*
 * 取一格的函数（原 `tileOn`）2026-12-02 搬去了 `query.ts` 的 `tileAtOn`。
 *
 * 当年在这里另抄一份，是为了绕开 `rules → 扩展 → space → transit` 的循环依赖。
 * 现在 `query.ts` 只依赖 `types.ts` 和本文件，谁都引得起，两份实现合并成一份。
 * 老调用点用的是 `tileAtOn`（`rules.ts` 也 re-export 这个名字）。
 */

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
    units: s.units.filter((u) => boardIdOf(u) === id),
    cities: s.cities.filter((c) => boardIdOf(c) === id),
    marks: [],
  };
}

/** 单位所在那张图的视角（地球单位就是原 state，零拷贝） */
export function boardStateOf(s: GameState, u: { board?: BoardId }): GameState {
  return boardState(s, boardIdOf(u));
}
