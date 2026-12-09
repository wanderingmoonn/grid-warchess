/**
 * **可通行节点图（Reach）**：一个算法、三个参数、四个输出。
 *
 * 设计依据：`docs/DESIGN-REACH-GRAPH-2026-12-09.md`。
 * 施工进度：`docs/PLAN-V5-1-2026-12-09.md`。
 *
 * ── 一句话 ──────────────────────────────────────────────────
 *
 * 所有"从哪走到哪要几步 / 能不能到 / 下一步往哪"的问题，都是同一件事：
 *
 *     field(S, T, G)
 *       S = 起点集　T = 终点集（可为 null）　G = 可通行节点图
 *
 * 输出：
 *     d(v)    从 S 到 v 的代价（单位由 G.scale 决定：一格 / 一回合）
 *     nxt(v)  往 S 走一步（v 的父节点）—— 顺它走就能回到 S
 *     inT(v)  从 v 走到 T 的代价（T 为 null 时不给）
 *
 * ── 三件事别搞错 ────────────────────────────────────────────
 *
 * ① **`nxt` 和"到 t 的上一格"是同一组父指针**（一个正读一个反读）。
 *    所以没有"要不要前驱"这个开关：父指针总是算，`Int32Array` 一个，成本可忽略。
 * ② **`inT` 要单独一次从 T 出发的 BFS**。它**不能**从 `d` 推出来——
 *    `d(v)` 是"S 到 v"，不是"v 到 T"。这一点我用小程序验过（4×4 方格
 *    `d[(1,1)]=2`、`inT[(1,1)]=4`，相加 6 是巧合且只在最短路上成立）。
 * ③ **一次 `MOVE` 走完全程**（`rules.ts:6290` 的 `doMove`：走完就 `moved = true`）。
 *    所以 `G` 的一层边 = 引擎的一次 `MOVE`，`nxt` 给出的落点可以直接发出去。
 *    引擎里**没有"走了半步"**这回事。
 *
 * ── 深度上限为什么是 w×h ────────────────────────────────────
 *
 * 最短路不会重复经过同一格（重复了就不是最短路），所以路径长度最多 `w×h`。
 * **不是 `w+h`**：有障碍绕路时可以更长——实测蛇形 3×7 的最短路是 14，
 * 而 `w+h = 10`。用 `w+h` 会把"还有路"误判成"到不了"，而且不报错。
 */
import type { GameState, PlayerId, UnitTypeDef } from '../types.ts';

/** 一张可通行节点图的规模（格子总数） */
export interface Reach {
  readonly w: number;
  readonly h: number;
  /** 一层代表几格：`'cell'` = 一格，`'turn'` = 一回合（建图时按兵种移动力折叠） */
  readonly scale: 'cell' | 'turn';
  /** 深度上限（`w×h`；`'turn'` 尺度时是 `ceil(w×h/move)`） */
  readonly maxDepth: number;
  /**
   * **这一格能不能进**（只看地形和步）；`null` = 不能进。
   *
   * 返回 `null` 而不是 `false`，是为了让"不在图里"和"代价未知"区分开：
   * 距离场用 `Number.isFinite` 判"到没到过"，返回 null 的格永远不会被写进表。
   */
  enterCost(k: number): number | null;
  /**
   * **从这一格能直接走到哪些格**（一层之内）。
   *
   * 一格一层的图：四个方向各一格。
   * 一回合一层的图：这一回合能到的所有格（可能几十个）。
   */
  neighbors(k: number, out: number[]): readonly number[];
}

/** 造图的参数：**这些是"图长什么样"，不是"这次问什么"** */
export interface GraphOpts {
  /** 谁能走。默认 `'land'`（= 现在的 `passable`） */
  walk?: 'land' | 'water' | 'all';
  /**
   * 按哪个兵种走（用 `terrainWalkable`，会认 `domain` / `flight` / `crossesWater`）。
   * 给了它就用它，`walk` 被忽略。
   */
  unit?: UnitTypeDef;
  /**
   * **一回合能走几格**。给了就建"一回合一层"的图，`d` 直接是回合数。
   * 不给就是一格一层。
   *
   * ⚠️ 建"一回合一层"时不能用曼哈顿圆——中间隔着水绕过去就超了。
   * 要用引擎的 `searchMovement`（见 `docs/PLAN-V5-1` 第 7 步）。
   * **第 1 版还没接这个**，给了 move 会抛错，避免静默算错。
   */
  move?: number;
  /**
   * 穿不穿过自己人：
   *   · `'none'`（默认）——完全不看单位（只算地形）；
   *   · `'units'`——穿过自己人算一步（他得先让开），敌人挡死；
   *   · `'empty'`——只走空格，碰到人就停。
   */
  through?: 'none' | 'units' | 'empty';
  /** `through` 不是 none 时，"自己人"是谁。默认当前行动方 */
  ally?: PlayerId;
  /** 挖掉这些格（必须让开的格、以及类似的东西）。**吃 `needs` 的口子** */
  exclude?: readonly number[];
  /** 每格的进入代价（默认全 1）。森林 2、穿林 1 这类差异走这里 */
  cost?: (terrain: string) => number;
}

/**
 * 一组格（起点 / 终点）。
 *
 * 为什么允许多种写法：现在调用方各写一段循环去拼格号列表
 * （"城的 2×2 外一圈"、"这个矩形里所有格"），每个都要自己对边边角角。
 * 收成几种写法之后，边界判断只有一份。
 */
export type Where =
  | { cells: readonly number[] }
  | { rect: { x0: number; y0: number; x1: number; y1: number } }
  | { unit: { x: number; y: number } }
  | { units: ReadonlyArray<{ x: number; y: number }> };

/** `field()` 的输出。四个量都在同一张图上 */
export interface Field {
  /** 从 S 到每格的代价；不可达 = Infinity */
  d: Float64Array;
  /** 往 S 走一步（父节点）；S 自己、不可达都是 -1 */
  nxt: Int32Array;
  /** 从每格走到 T 的代价；`T` 传 null 时为 null */
  inT: Float64Array | null;
  /** 这次用的图（调用方要读 `scale` / `maxDepth` 时不用再传一遍） */
  g: Reach;
}

/* ══════════════════════════════════════════════════════════════
 * 建图
 * ══════════════════════════════════════════════════════════════ */

import { passable, navigable } from '../config.ts';
import { surfaceTerrain, bridgeSupportedBy } from '../bridges.ts';
import { boardOf, EARTH } from '../board.ts';
import { airLayer, terrainWalkable } from '../rules.ts';
import { isActiveCity, sameTeam } from '../query.ts';

/**
 * 造一张可通行节点图。
 *
 * **默认参数必须复现 `world.ts` 里原来那套**（一格一层、`passable`、不看单位），
 * 否则第 3、4 步的"等价替换"就不可能等价。这不是风格问题，是验收前提。
 */
export function graph(s: GameState, opts: GraphOpts = {}): Reach {
  const board = boardOf(s, EARTH);
  const w = board.w;
  const h = board.h;
  const n = w * h;
  if (opts.move !== undefined) {
    /*
     * 一回合一层还没接（要用 `searchMovement` 逐格算"这一回合能到哪"）。
     * **抛错而不是静默退化**：退化成曼哈顿圆会算错，而且不报错。
     */
    throw new Error('reach.graph: move（一回合一层）还没实现，见 docs/PLAN-V5-1 第 7 步');
  }
  const walk = opts.walk ?? 'land';
  const through = opts.through ?? 'none';
  const ally = opts.ally ?? s.current;
  const cost = opts.cost ?? ((): number => 1);
  const excluded = new Set(opts.exclude ?? []);

  /** 这一格能不能进（只看地形 + 排除 + 单位）；能进返回进入代价 */
  const enterCost = (k: number): number | null => {
    if (k < 0 || k >= n) return null;
    if (excluded.has(k)) return null;
    const tile = board.tiles[k];
    if (!tile) return null;
    const t = surfaceTerrain(tile);
    if (t === undefined) return null;
    /*
     * **谁能走**。三层判断，和规则层 `searchMovement` 的 `terrainOk` 对齐：
     *
     *   ① 飞行（`airLayer`）：**地形一律不管**，唯一挡它的是敌方城市（防空）。
     *      —— 这一条 v4 从来没有，因为 v4 只有一个 `passable`。
     *      规则层的注释写得很清楚（`rules.ts:3316`）：河、深水、高山、火山都从上面过。
     *   ② 给了 `unit`：按兵种判（`terrainWalkable`，认 domain / crossesWater）。
     *   ③ 只给大类：陆地 / 水面 / 全部。
     *
     * 为什么必须把 ① 单独拎出来：`terrainWalkable` 回答的是"这一格地形能不能进"，
     * 而飞行兵的问题不是"地形能不能进"，是"**这一层根本不管地形**"。
     * 混在一起会让飞行兵被判成"能游泳"（`crossesWater` 让水面为真），
     * 于是它会停在河心——规则层不允许（只有掠水的兵能贴水，但那是另一回事）。
     */
    const flying = opts.unit ? airLayer(opts.unit) : false;
    if (flying) {
      /* 敌方城市挡（防空）；自己的城、废墟、野外都不挡 */
      const city = tile.cityId ? s.cities.find((c) => c.id === tile.cityId) : undefined;
      if (city && isActiveCity(city) && !sameTeam(s, city.owner, ally)) return null;
    } else {
      const ok = opts.unit
        ? terrainWalkable(opts.unit, t)
        : walk === 'water'
          ? navigable(t)
          : walk === 'all'
            ? true
            : passable(t);
      if (!ok) return null;
    }
    /* 单位占位（`through` 见 `GraphOpts` 的注释） */
    if (through !== 'none') {
      const occ = s.units.find((u) => u.y * w + u.x === k && !bridgeSupportedBy(tile, u));
      if (occ) {
        if (occ.owner !== ally) return null; /* 敌人一律挡死 */
        if (through === 'empty') return null; /* 正着用：只走空格 */
        /* `units`：自己人可以穿，算一步（他得先让开） */
      }
    }
    return cost(t);
  };

  /** 四个方向的邻格（一格一层） */
  const neighbors = (k: number, out: number[]): readonly number[] => {
    out.length = 0;
    const x = k % w;
    const y = (k - x) / w;
    if (x > 0) out.push(k - 1);
    if (x + 1 < w) out.push(k + 1);
    if (y > 0) out.push(k - w);
    if (y + 1 < h) out.push(k + w);
    return out;
  };

  return {
    w,
    h,
    scale: 'cell',
    /*
     * 深度上限 = 格子总数。
     *
     * **不是 w+h**：最短路不重复经过同一格，所以最多 w×h 步；
     * 有障碍绕路时能超过 w+h（实测蛇形 3×7 最短路 14，w+h 只有 10）。
     */
    maxDepth: n,
    enterCost,
    neighbors,
  };
}

/* ══════════════════════════════════════════════════════════════
 * 查
 * ══════════════════════════════════════════════════════════════ */

/** 把 `Where` 展开成格号列表 */
export function cellsOf(where: Where, g: Reach): number[] {
  const w = g.w;
  const h = g.h;
  const push = (out: number[], x: number, y: number): void => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const k = y * w + x;
    if (!out.includes(k)) out.push(k);
  };
  const out: number[] = [];
  if ('cells' in where) {
    for (const k of where.cells) if (k >= 0 && k < w * h) out.push(k);
  } else if ('rect' in where) {
    const { x0, y0, x1, y1 } = where.rect;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) push(out, x, y);
  } else if ('unit' in where) {
    push(out, where.unit.x, where.unit.y);
  } else {
    for (const u of where.units) push(out, u.x, u.y);
  }
  return out;
}

/**
 * **核心：三个桶的 BFS**（算法照抄 `world.ts` 的 `distanceField`，一行没改）。
 *
 * ── 为什么照抄不重写 ────────────────────────────────────────
 *
 * 那套"三个桶 + 桶内先进先出"是验过的（`PLAN-V4-PHASE3` 的纯重构验收：
 * `probe:ai-goal` 四个种子指纹一位没变）。**换算法 = 换行为**，
 * 而这一步（V5-1 第 3、4 步）的验收恰恰是"读数一字不变"。
 *
 * 所以这里只换**接口**，不动**引擎**。唯一的变化是邻格来源从"四个方向写死"
 * 变成 `g.neighbors()`——一格一层的图返回的就是那四个方向，逐字节一致。
 */
function bfs(sources: number[], g: Reach): { d: Float64Array; nxt: Int32Array } {
  const n = g.w * g.h;
  const d = new Float64Array(n).fill(Infinity);
  const nxt = new Int32Array(n).fill(-1);
  const K = 3;
  const buckets: number[][] = [[], [], []];
  const head = [0, 0, 0];
  const maxDist = g.maxDepth;
  const nbr: number[] = [];

  for (const src of sources) {
    if (src < 0 || src >= n) continue;
    if (Number.isFinite(d[src])) continue;
    /* 起点自己不要求"能进"——洞搬迁的起点可能是被占的格 */
    d[src] = 0;
    buckets[0]!.push(src);
  }

  for (let dd = 0; ; dd++) {
    let any = false;
    for (let i = 0; i < K; i++) if (head[i]! < buckets[i]!.length) any = true;
    if (!any) break;
    const bi = dd % K;
    const bucket = buckets[bi]!;
    while (head[bi]! < bucket.length) {
      const k = bucket[head[bi]++]!;
      if (d[k] !== dd) continue; /* 过期记录：这一格已被更短的路重写过 */
      if (dd >= maxDist) continue; /* 超过图的深度上限，不往外扩 */
      for (const nk of g.neighbors(k, nbr)) {
        if (Number.isFinite(d[nk])) continue;
        const c = g.enterCost(nk);
        if (c === null) continue;
        const nd = dd + c;
        if (nd < d[nk]!) {
          d[nk] = nd;
          nxt[nk] = k;
          buckets[nd % K]!.push(nk);
        }
      }
    }
  }
  return { d, nxt };
}

/**
 * **查一次**：`field(S, T, G)`。
 *
 * `T` 传 `null` 就不算 `inT`（省一次 BFS）。要 `inT` 就传，
 * 它会从 T 再跑一次 BFS——**这是必须的，不是可以省的**（见文件头 `②`）。
 */
export function field(S: Where, T: Where | null, g: Reach): Field {
  const srcCells = cellsOf(S, g);
  const { d, nxt } = bfs(srcCells, g);
  if (T === null) return { d, nxt, inT: null, g };
  const tgt = cellsOf(T, g);
  const back = bfs(tgt, g);
  /*
   * `inT(v)` = 从 v 走到 T 的代价 = 从 T 出发的 BFS 在 v 上的距离。
   *
   * 无向图上这两个是同一个数（走过去的步数 = 走回来的步数），所以直接搬。
   * 如果以后加了**有向**的边（单向通道），这里要改成"反图 BFS"。
   */
  return { d, nxt, inT: back.d, g };
}
