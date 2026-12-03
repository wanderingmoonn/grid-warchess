/**
 * 星图——把"一堆并列的图"变成"有距离、有路、有位置"的东西。
 *
 * 基础包（太空时代）里，地球和月球只是两张碰巧存在的图：发射井自己知道
 * 月球在哪，落点写在 `moonLandingTile` 里，`MOON_BOARD` 是硬编码的常量。
 * 那样做不出三件事：
 *
 *   · **选择**——只有一条路，没有"走哪条"；
 *   · **在途**——点火即到达，中间没有可以被看见、被等待的那一段；
 *   · **空间站**——没有"站点"这个概念，站只能是一个建筑。
 *
 * 所以这一层只做一件很小的事：给节点和航道一张表。
 * 它不懂战斗、不懂发射，只回答"从 A 到 B 有路吗、要几回合"。
 *
 * ── 数据放哪 ────────────────────────────────────────────
 *
 * `state.starmap`，和 `pendingEgg` 一样是**扩展专用、核心不知道**的可选字段。
 * 好处是存档、回放、联机快照全都天然带上——它们在克隆整个 state，不需要兼容层。
 */

import type { BoardId, BoardLane, GameState, StarLane, StarNode, StarNodeId, Starmap, Unit } from '../types.ts';
import { boardIdOf, boardName, EARTH } from '../board.ts';
import { MOON_BOARD, MOON_LANES, MOON_LANE_DISTANCE } from './moon.ts';

/** 地球的节点 id。和 `EARTH` 同值，但语义是"星图上的点"，别混着用 */
export const EARTH_NODE: StarNodeId = EARTH;

/** 月球的节点 id */
export const MOON_NODE: StarNodeId = MOON_BOARD;

/**
 * 地月航道的太空距离 —— 定义在 `moon.ts`（月球自己那一侧的事实）。
 * 这里 re-export，老的 `import { MOON_LANE_DISTANCE } from 'starmap.ts'` 照旧能用。
 */
export { MOON_LANE_DISTANCE };

/** 地月航道的 id（存档里认这个字符串，别改） */
export const MOON_LANE = 'earth-moon';

/**
 * **地球自己声明的航线**（2026-12-03 步 6）。
 *
 * 为什么地球也声明而不是在 `createStarmap` 里写死：加星球时不该回核心
 * 加一条 `lanes.push`。地球和别的星球地位一样——都说"我和谁连着"。
 *
 * 单向声明：这里写了"地球连月球"，月球那边就不用再写一遍
 * （月球那份在 `moon.ts` 里，主要是为了让"月球这个包"自带它那一半）。
 * 两边都写也没关系，合并时按距离取最小。
 */
export const EARTH_LANES: readonly BoardLane[] = [
  { to: MOON_BOARD, distance: MOON_LANE_DISTANCE },
];

/**
 * 造一张默认星图。
 *
 * 只有"有棋盘的节点"进 `nodes`：没开太空包的对局根本没有月球，
 * 也就没有星图（`starmap` 保持 undefined）——那种局里发射井也不存在。
 */
export function createStarmap(
  opts: {
    moon?: boolean;
    boards?: readonly { id: BoardId; name: string; lanes?: readonly BoardLane[]; onStarmap?: boolean }[];
  } = {},
): Starmap {
  const nodes: StarNode[] = [{ id: EARTH_NODE, kind: 'planet', board: EARTH, name: '地球' }];
  /* 地球也能自己声明航线（它是玩家主动开的扩展带来的，不是硬编码） */
  const declared: Array<{ board: BoardId; lanes: readonly BoardLane[] }> = [
    { board: EARTH, lanes: EARTH_LANES },
  ];
  if (opts.moon) {
    nodes.push({ id: MOON_NODE, kind: 'moon', board: MOON_BOARD, name: '月球' });
    declared.push({ board: MOON_BOARD, lanes: MOON_LANES });
  }
  /*
   * 2026-12-03 步 6：航道不再在这里一条条 push，而是**问每张图自己**。
   * 谁声明了就合并谁，重复的按规则去重（见 `lanesFromDeclarations`）。
   */
  /*
   * 2026-12-03 步 8：传进来的是**星球声明**（`PlanetSpec`），不只是带航线的。
   * 节点也从这里出——以前是 `if (opts.moon)` 手写一句 `nodes.push`。
   */
  for (const b of opts.boards ?? []) {
    if (b.id === EARTH) continue;
    /*
     * 2026-12-03 第二批步 2：只有声明了 `onStarmap` 的才进星图。
     * 缺省 false——见 `Board.onStarmap` 的注释。
     */
    if (!b.onStarmap) continue;
    nodes.push({ id: b.id, kind: 'planet', board: b.id, name: b.name });
    if (b.lanes && b.lanes.length > 0) declared.push({ board: b.id, lanes: b.lanes });
  }
  return { nodes, lanes: lanesFromDeclarations(declared, nodes), stations: [], seq: 0 };
}

/**
 * 把"每张图声明的航线"合并成一张航道表（2026-12-03 步 6）。
 *
 * ── 用户 2026-12-03 定的三条规矩 ──────────────────────
 *
 * 1. **单向声明**：每条航线只在一侧写。地球说"我连火星"，
 *    但单向说的是**声明**只写一遍，不是"这条路只能往一个方向走"——
 *    航道本身就双向。
 *
 * 2. **重复就取距离最小的**：两个扩展都声明了同一对星球（或者两边
 *    各写了一遍），只留距离最小的那条，其余丢掉。
 *
 * 3. **距离相同**：按**加载顺序**取第一条，后面的丢掉。
 *
 * ── 为什么必须去重 ────────────────────────────────────
 *
 * 如果留着两条"地球-火星"，星图上会画两条重叠的线；
 * `laneBetween()` 返回哪条也不确定；站的航行回合数会随机变。
 * 一份数据只能有一个答案。
 *
 * 参数 `declared` 的**顺序就是加载顺序**（调用方按这个顺序传）。
 */
export function lanesFromDeclarations(
  declared: readonly { board: BoardId; lanes: readonly BoardLane[] }[],
  known: readonly StarNode[] = [],
): StarLane[] {
  /** 这一对星的"规范键"：两个 board id 排序后拼起来，方向无关 */
  const pairKey = (x: BoardId, y: BoardId): string => (x < y ? `${x}|${y}` : `${y}|${x}`);
  const hasBoard = (id: BoardId): boolean => id === EARTH || known.some((n) => n.board === id);
  const best = new Map<string, StarLane>();

  for (const d of declared) {
    if (!hasBoard(d.board)) continue; // 声明的一方不在这局里，这条航线不存在
    for (const l of d.lanes) {
      if (l.to === d.board) continue; // 自己连自己：没有意义
      if (!hasBoard(l.to)) continue; // 另一头不在这局里
      if (!(l.distance > 0)) continue; // 距离必须是正数
      const key = pairKey(d.board, l.to);
      const prev = best.get(key);
      /*
       * 冲突裁决：距离更小就替换；**距离相同保留先来的**（严格小于才替换）。
       * 这就是"距离一样按加载顺序取第一个"。
       */
      if (prev && !(l.distance < laneDistance(prev))) continue;
      best.set(key, {
        /*
         * id 用**老规矩**（`earth-moon` 这种），不是内部去重键（`earth|moon`）。
         *
         * 为什么：存档里认这个字符串（`Transit.lane`、站航行的 `travel.lane`），
         * 换一种写法等于让老存档里的在途火箭和航行中的站找不到自己的航道。
         * 排序只是为了去重，不该泄露成 id。
         */
        id: laneIdOf(d.board, l.to),
        a: d.board,
        b: l.to,
        distance: l.distance,
      });
    }
  }
  return [...best.values()];
}

/**
 * 看一眼"这一局该有哪些航道"：把每张图声明的航线收集起来合并。
 *
 * 读到老存档（航道表里有、图上没有声明）时，**并起来**：
 * 老表里那些先占位，图上声明的再补——冲突按"取最小"裁决，
 * 所以升级上来的存档不会丢航道，也不会出现两份。
 */
export function lanesOf(s: GameState): StarLane[] {
  const map = peekStarmap(s);
  const declared: Array<{ board: BoardId; lanes: readonly BoardLane[] }> = [
    { board: EARTH, lanes: EARTH_LANES },
  ];
  for (const [id, b] of Object.entries(s.boards ?? {})) {
    if (!b) continue;
    // 不在星图上的图，航线也无处可去（步 2）
    if (!b.onStarmap) continue;
    if (b.lanes && b.lanes.length > 0) declared.push({ board: id, lanes: b.lanes });
  }
  if (s.boards?.[MOON_BOARD]) {
    declared.push({ board: MOON_BOARD, lanes: MOON_LANES });
  }
  const merged = lanesFromDeclarations(declared, map?.nodes ?? []);
  /*
   * 老存档兜底：老航道表里还有、声明里没有的那些，补进来。
   * 它们本来就是这一局真实存在的航道，不能因为"搬家"就消失。
   *
   * ── 冲突时**声明优先**（用户 2026-12-03 定）────────────
   *
   * 老存档里"地月距离 11"，代码里声明的是 6 —— 以 **6** 为准，
   * 老存档那个数丢掉。理由：以后调平衡只改代码一处；
   * 如果让存档赢，老局会永远停在旧数上，越升越乱。
   *
   * 所以只有"声明里压根没提到"的航道才从老表里补。
   */
  const have = new Set(merged.map((l) => pairKeyOf(l.a, l.b)));
  for (const l of map?.lanes ?? []) {
    if (have.has(pairKeyOf(l.a, l.b))) continue;
    merged.push(l);
  }
  return merged;
}

function pairKeyOf(a: BoardId, b: BoardId): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/**
 * 一对星的航道 id。沿用老写法 `<a>-<b>`，让存档里的引用不用改。
 *
 * 顺序按参数来（谁声明就谁在前），所以同一条航道可能写成
 * `earth-moon` 或 `moon-earth`——去重键是 `pairKeyOf`，它才不管顺序。
 * 但同一局里地球和月球都声明时，地球那份（按加载顺序在前）会赢，
 * 于是 id 稳定是 `earth-moon`，和以前一样。
 */
function laneIdOf(a: BoardId, b: BoardId): string {
  return `${a}-${b}`;
}


/**
 * 航道的太空距离（空间站航行用）。
 *
 * 老存档没有这个字段：按"火箭 1 回合 = 距离 6"的比例补一个，
 * 让升级上来的存档也能航行，而不是算成 0 回合瞬移。
 */
export function laneDistance(l: StarLane): number {
  /*
   * 2026-12-03 步 5：老存档兜底的写法从 `distance ?? turns * 6` 改成常量
   * `MOON_LANE_DISTANCE`。
   *
   * `turns` 字段已经从类型里删了，但不排除某个更老的存档里只有它——
   * 那时按"地月那条"的距离算，至少不会变成 0 回合瞬移。
   * 现在只有一条航道，所以这个兜底不会算错。
   */
  return Math.max(1, l.distance ?? MOON_LANE_DISTANCE);
}

/**
 * 拿到这一局的星图，没有就按现有棋盘补一张。
 *
 * 为什么要补：11-12 之前的存档只有月球图、没有星图。读进来之后如果直接
 * `s.starmap.nodes` 就是崩，所以入口统一走这里，老存档自动追上。
 * 返回 undefined = 这一局既没有星图也没有月球，太空那套完全不参与。
 */
export function starmapOf(s: GameState): Starmap | undefined {
  if (s.starmap) return s.starmap;
  const moon = !!s.boards?.[MOON_BOARD];
  if (!moon) return undefined;
  s.starmap = createStarmap({ moon });
  return s.starmap;
}

/** 只读版本：不改 state（给 UI、面板这类"看一眼"的地方用） */
export function peekStarmap(s: GameState): Starmap | undefined {
  if (s.starmap) return s.starmap;
  return s.boards?.[MOON_BOARD] ? createStarmap({ moon: true }) : undefined;
}

/**
 * 某个单位所在那座站**下方那颗星球**的棋盘 id（不在站上 / 站不在轨道上 → null）。
 *
 * 这是"跨图选点"最常用的那句查询：轨道观测、轨道空降、回轨道都是
 * "站在轨道上，要选脚下那颗星球的格子"。
 *
 * ── 为什么放在这里而不是 `station.ts` ──────────────────────
 *
 * 它只依赖星图本身。放进 `station.ts` 会形成
 * `astronaut → orbital-drop → station → expansions → space-age → astronaut`
 * 的循环，模块初始化顺序一乱就炸——2026-12-03 真炸过一次：
 * 跑规则书时报 `Cannot access 'EXPANSIONS' before initialization`。
 *
 * 注意星图上**没有独立的"轨道节点"**：建站时 `map.stations.push({ at: node.id })`，
 * 那个 node 就是星球节点（`kind: 'planet'` / `'moon'`）。
 */
export function stationSurfaceBoard(s: GameState, u: Unit): BoardId | null {
  const board = boardIdOf(u);
  const rec = peekStarmap(s)?.stations.find((st) => st.board === board);
  if (!rec) return null;
  return nodeById(s, rec.at)?.board ?? null;
}

export function nodeById(s: GameState, id: StarNodeId): StarNode | undefined {
  return peekStarmap(s)?.nodes.find((n) => n.id === id);
}

/** 这张棋盘对应星图上的哪个节点（地球、月球、生成出来的空间站） */
export function nodeOfBoard(s: GameState, board: BoardId): StarNode | undefined {
  return peekStarmap(s)?.nodes.find((n) => n.board === board);
}

/** 这个单位/城市所在的节点（缺省地球） */
export function nodeOf(s: GameState, o: { board?: BoardId }): StarNode | undefined {
  return nodeOfBoard(s, boardIdOf(o));
}

export function laneById(s: GameState, id: string): StarLane | undefined {
  return lanesOf(s).find((l) => l.id === id);
}

/** 两个节点之间有没有直达航道（无向：A→B 和 B→A 是同一条） */
export function laneBetween(s: GameState, a: StarNodeId, b: StarNodeId): StarLane | undefined {
  return lanesOf(s).find((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a));
}

/**
 * 从某个节点出发能去哪儿：一条边两个方向都算出口。
 *
 * 没有"封锁"这一档（见 `StarLane` 的注释）：连着的就是连着的，
 * 这里只回答"有哪些邻居、各要几回合"。
 */
export function lanesFrom(
  s: GameState,
  from: StarNodeId,
): Array<{ lane: StarLane; to: StarNodeId }> {
  const out: Array<{ lane: StarLane; to: StarNodeId }> = [];
  for (const l of lanesOf(s)) {
    if (l.a === from) out.push({ lane: l, to: l.b });
    else if (l.b === from) out.push({ lane: l, to: l.a });
  }
  return out;
}

/** 节点的显示名，拿不到就用棋盘名兜底 */
export function nodeName(s: GameState, id: StarNodeId): string {
  const n = nodeById(s, id);
  if (n) return n.name;
  return boardName(s, id);
}
