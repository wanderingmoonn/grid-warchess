/**
 * 无限空间 · 建图 + 吞人 + 视野外地形刷新 + 出口传送。
 *
 * 规则（作者 2026-12-26）：
 *   1. **尺寸和地球一样大**（`createInfiniteSpaceBoard(earthSize)`）：
 *      初始全是平原（和地球一样大，`w = h = 地球边长`）；
 *   2. **建图 = 进场**（`onSpaceEnteredFromOutside` → `ensureInfiniteSpace`）；
 *   3. **吞人**：每个**圈**开始（`onRoundEnd` 的下一拍？——见 `settleSwallowOnRound`）时 1/10 概率吞人：
 *      随机挑一个地球上的**非建筑**单位（不分阵营、只要活着），
 *      搬进空间里一个**他能站立的随机格**（`pickStandableSpot`）；
 *   4. **视野外地形刷新**：每 turn 末（`onTurnEnd`）：
 *      · 对所有阵营「视野点亮区」取并集（`visibleTilesOn(s, p, INFINITE_BOARD)`）；
 *      · 不在并集里的格子随机换成一个**地球上此刻存在的非城市地形**
 *        （`refreshableTerrains`：核心地形表里 owner==core 且不是城市/城格/出口的，并且此刻地球上有它的格子）；
 *      · 视野里的格不动；
 *      · 刷新完若全场没有出口，就在「视野外」的格子里随机挑一格放上出口（`infinite:exit` 地形）；
 *   5. **出口**：单位走一步落脚在出口格 → 随机传送到地球上一个**可站立的格**
 *      （`pickEarthStandable`：不算城市格、虚空、高山、深水……）；
 *   6. **全部机制挂能力**（信息深度 93）：周期边界 / 吞人 / 刷新 / 出口各一条 `AbilityDef`。
 *
 * 随机全走 `api.hashPick`（确定性；不推进 s.seed）。
 */
import type { AbilityApi } from '../../ability-hooks.ts';
import { isNaval } from '../../naval.ts';
import type { Board, GameState, Terrain, Unit } from '../../types.ts';
import { boardOf } from '../../board.ts';
import { earthW, earthH } from '../../query.ts';
import { terrainPassable, terrainNavigable, terrainHeightOf } from '../../terrain-defs.ts';
import { terrainTableFor } from '../../terrain-defs.ts';
import { TERRAIN_DEFS } from '../../terrain-defs.ts';
import { askDisplaceGate, notifyDisplaced } from '../common/displace-hook.ts';
import {
  ABILITY_EXIT,
  ABILITY_REFRESH,
  ABILITY_SWALLOW,
  INFINITE_BOARD,
  INFINITE_BOARD_KEY,
  INFINITE_DEPTH,
  INFINITE_EXIT_TERRAIN,
  INFINITE_LAST_ROUND_KEY,
  INFINITE_SALT_KEY,
  INFINITE_SWALLOWED_KEY,
  SWALLOW_ODDS,
} from './data.ts';

type HashPick = (s: GameState, salt: number, n: number) => number;

/** 某张图（空间）建过没有 */
export function hasInfiniteSpace(s: GameState): boolean {
  return !!s.boards?.[INFINITE_BOARD];
}

/**
 * 这张图是不是无限空间：看 `Board.wrap === true`（核心也按它绕边界）——
 * 不再读 `board.custom`（核心区的测试会盯「核心不该读图上的 custom」）。
 */
export function isInfiniteBoard(s: GameState, id: string): boolean {
  const b = (s.boards ?? {})[id];
  return (b as { wrap?: boolean } | undefined)?.wrap === true;
}

/** 无限空间里的全部单位（活着的） */
export function spaceUnitsOf(s: GameState): Unit[] {
  return s.units.filter((u) => u.hp > 0 && (u.board ?? 'earth') === INFINITE_BOARD);
}

/**
 * 造无限空间的图：尺寸和地球一样大（`w = h = earthSize`），初始全平原。
 *
 * 平原是新图的起点：地形会随「视野外每 turn 末刷新」自己变，所以开局先平铺。
 */
export function createInfiniteSpaceBoard(earthSize: number): Board {
  const size = Math.max(6, Math.floor(earthSize) || 24);
  const tiles = new Array(size * size).fill(null).map(() => ({ terrain: 'plain' as Terrain, cityId: null }));
  return {
    id: INFINITE_BOARD,
    kind: 'space',
    name: '无限空间',
    w: size,
    h: size,
    tiles,
    /* 核心按 Board.wrap 判「边界是周期性的」（走 / 视线 / 射程绕圈）；
     * custom 里也留一份扩展自己的标记（收容包认图用）。 */
    wrap: true,
    custom: { [INFINITE_BOARD_KEY]: true },
  };
}

/**
 * 建图 = 进场（幂等：已有图就什么都不做）。
 * 进场时在空间里随机一格放上出口。
 */
export function ensureInfiniteSpace(s: GameState, hashPick: HashPick, api?: Pick<AbilityApi, 'pushLog'>): boolean {
  if (hasInfiniteSpace(s)) return false;
  const board = createInfiniteSpaceBoard(earthW(s));
  s.boards = { ...(s.boards ?? {}), [INFINITE_BOARD]: board };
  const spot = pickSpaceCell(s, hashPick, 0x1a2b3c, null);
  if (spot) setTileTerrain(board, spot.x, spot.y, INFINITE_EXIT_TERRAIN);
  api?.pushLog?.(s, s.current, '「无限空间」出现了：一片会吞人的地方。', false, true); // 2027-01-02：只给上帝/观战看
  return true;
}

/* ───────────────────────── 随机盐（打散格子分布） ───────────────────────── */

/** 每张图每次刷新用的一次性「洗牌盐」：用 hashPick 先取一个大数，再和格号混合。 */
function cellSalt(s: GameState, i: number, tier: boolean): number {
  let salt = (s.custom as Record<string, unknown> | undefined)?.[INFINITE_SALT_KEY] as number | undefined;
  if (typeof salt !== 'number') {
    salt = 0x51a7;
    (s.custom ??= {})[INFINITE_SALT_KEY] = salt;
  }
  /* 整数混合（splitmix 风格），避免线性关系产生斜条纹；tier=true 是「选档位」，
   * tier=false 是「档内平权」，两套盐分开放。 */
  let h = (Math.imul(i + 1, 0x9e3779b1) ^ Math.imul(salt, 0x85ebca6b) ^ (tier ? 0x3c6ef372 : 0)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

/* ───────────────────────── 格子读写 ───────────────────────── */

function setTileTerrain(board: Board, x: number, y: number, terrain: Terrain): void {
  const tile = board.tiles[y * board.w + x];
  if (!tile) return;
  board.tiles[y * board.w + x] = { ...tile, terrain };
}

function tileAtOnBoard(board: Board, x: number, y: number) {
  if (x < 0 || y < 0 || x >= board.w || y >= board.h) return null;
  return board.tiles[y * board.w + x] ?? null;
}

/** 出口格（全场唯一）：没有返回 null */
export function findExitCell(s: GameState): { x: number; y: number } | null {
  const board = s.boards?.[INFINITE_BOARD];
  if (!board) return null;
  for (let y = 0; y < board.h; y += 1) {
    for (let x = 0; x < board.w; x += 1) {
      const t = board.tiles[y * board.w + x];
      if (t && t.terrain === INFINITE_EXIT_TERRAIN) return { x, y };
    }
  }
  return null;
}

/* ───────────────────────── 视野点亮区（并集） ───────────────────────── */

/**
 * 这张空间图上「所有阵营的视野点亮区」的并集（格号集合）。
 *
 * 规则（作者 2026-12-26）：**任何一方能看到这格**，地形就稳定；视野外才刷新。
 * 视野来源 = 单位视野 + 点亮 + 额外视野（`visibleTilesOn` 已经把这些都算进去了）。
 *
 * ⚠️ 「被看到」只看**各阵营自己的单位/城市视野**，和 `state.fog` 无关：
 *   · 上帝模式默认关雾（`config.god.fogView === 'off'` → `state.fog = false`）是
 *     **观察**视角，不是任何一方的视野——不该让整张图被当成「被看到」（否则
 *     地形永远不刷新、也没出口，2026-12-26 实机报）；也不该因为它关着就把
 *     兵视野内的格子当视野外刷掉（用户 2026-12-26：「视野内的地形也在变化」）；
 *   · 所以 `s.fog` 不再参与判定：直接按每个席位调 `visibleTilesOn`（它本来
 *     就只认单位/城市的视野，不看 `s.fog`）。
 */
export function litByAnyone(s: GameState, visibleFn?: (s: GameState, p: string, id: string) => Set<number>): Set<number> {
  const board = s.boards?.[INFINITE_BOARD];
  const out = new Set<number>();
  if (!board) return out;
  const fn = visibleFn;
  const seats: string[] = [];
  if (s.players) for (const p of Object.keys(s.players)) seats.push(p);
  for (const p of seats) {
    if (!fn) continue;
    const set = fn(s, p, INFINITE_BOARD);
    for (const i of set) out.add(i);
  }
  return out;
}

/* ───────────────────────── 地形刷新池 ───────────────────────── */

/**
 * 「地球上此刻存在的非城市地形」：
 *   · 核心地形表（`terrainTableFor(expansionIds)`）里存在的；
 *   · 不是城市（`city`）也不是出口地形本身（出口另管）；
 *   · **地球上此刻有它的格子**（`earthTerrainSet`）。
 *
 * 作者原话：刷新任意地形，不用管是否可通行，只要是那个时刻地球上有的非城市地形就行。
 */
export function refreshableTerrains(s: GameState): Terrain[] {
  const earth = boardOf(s, 'earth');
  const onEarth = new Set<string>();
  for (const t of earth.tiles) if (t) onEarth.add(t.terrain);
  const table = terrainTableFor(s.config?.expansionIds ?? []);
  const out: Terrain[] = [];
  for (const id of onEarth) {
    if (id === 'city' || id === INFINITE_EXIT_TERRAIN) continue;
    if (id === 'bridge') continue; // 桥是结构不是地面（和 patchTerrain 同一个口径）
    if (!table[id]) continue;
    if ((TERRAIN_DEFS as Record<string, unknown>)[id] === undefined) continue;
    out.push(id as Terrain);
  }
  // 如果地球上连一个可用地形都没有（极端情况）→ 兜底平原
  if (out.length === 0) out.push('plain');
  return out.sort();
}

/* ───────────────────────── 按高度选地形（方案 A） ───────────────────────── */

/**
 * 「高度」的地形选择（用户 2026-12-26 定）：刷新时一格的新地形从刷新池里挑，
 * **高度越近的地形被选中的概率越高；高度相同的平权**。
 *
 * 高度从哪来？—— 这一格的**参考高度**：
 *   · 取它自己当前地形的高度（`terrainHeightOf`）作为主参考；
 *   · 加上**四个邻格（左、右、上、下，绕圈取模）**的高度平均，权重各占一半
 *     （例：-2 × 0.5 + (邻格高度之和 / 4) × 0.5；不存在的邻格按 0）；
 *   · 于是所有格子共享邻格信息 → **相邻格倾向同高度**，形成一小片一片的
 *     连续地貌，不至于每格都是独立乱抽（「不至于太乱」）。
 *
 * 为什么这么做（用户原话「A 看上去比较好处理边界条件」）：
 *   视野内的格子不动，它们的**高度值**就是边界条件——视野外贴着视野的那格，
 *   参考高度里已经含了视野内邻格的高度，所以它会倾向长成同高度地形，边界自然接上，
 *   不用另外算过渡带或插值。
 *
 * 选法：把刷新池按「和参考高度的距离」排序 → 距离相同的归为同一组 → 按 **1/(2^d)**
 * 的权重从各组里挑一个组 → 组内**平权**随机（用 hashPick）。
 * 高度连续、距离相同就平权，所以看起来是自然过渡，不会出现整片突兀的跳跃。
 */
function pickTerrainByHeight(
  s: GameState,
  board: Board,
  x: number,
  y: number,
  pool: Terrain[],
  hashPick: HashPick,
  i: number,
): Terrain {
  // 参考高度：本格地形高度(50%) + 四邻格高度均值(50%)。邻格绕圈（周期边界）。
  const hSelf = terrainHeightOf(board.tiles[i]?.terrain ?? 'plain');
  let sum = 0;
  for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
    const nx = ((x + dx) % board.w + board.w) % board.w;
    const ny = ((y + dy) % board.h + board.h) % board.h;
    sum += terrainHeightOf(board.tiles[ny * board.w + nx]?.terrain ?? 'plain');
  }
  const hRef = hSelf * 0.5 + (sum / 4) * 0.5;

  if (pool.length <= 1) return pool[0] ?? 'plain';
  // 按「和参考高度的距离」分档：距离越小档位越高，同距离平权
  let bestD = Infinity;
  for (const t of pool) {
    const d = Math.abs(terrainHeightOf(t) - hRef);
    if (d < bestD) bestD = d;
  }
  const groups = new Map<number, Terrain[]>();
  for (const t of pool) {
    const d = Math.abs(terrainHeightOf(t) - hRef);
    const key = Math.round(d * 2); // 0.5 高度一档（地形高度都是整数，够用）
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(t);
  }
  const sorted = [...groups.entries()].sort((a, b) => a[0] - b[0]);
  // 权重 1/2^d：离参考高度越近越容易中，最远的一档也有机会（保留一点随机）
  const weights = sorted.map((_, k) => 1 / Math.pow(2, k));
  const total = weights.reduce((a, b) => a + b, 0);
  const r = (hashPick(s, cellSalt(s, i, true), 1 << 20) / (1 << 20)) * total;
  let acc = 0;
  let chosen = sorted[0]![1];
  for (let k = 0; k < sorted.length; k += 1) {
    acc += weights[k]!;
    if (r <= acc) { chosen = sorted[k]![1]; break; }
  }
  // 组内平权
  const pick = Math.min(chosen.length - 1, Math.max(0, hashPick(s, cellSalt(s, i, false), chosen.length)));
  return chosen[pick]!;
}

/* ───────────────────────── 刷新地形 + 出口维护 ───────────────────────── */

/**
 * 每 turn 末的刷新：
 *   · 视野外（不在 `lit` 并集）的每一格 → 随机换成一个刷新池里的地形；
 *   · 刷新完若没有出口 → 在视野外格子里随机挑一格放出口；
 *   · 若出口本来有、但随机刷新把出口那格刷掉了 → 它自然"没了"，上面这一步会重放。
 *
 * 返回这一刻的状态文本（调试/日志用）。
 */
export function settleInfiniteRefresh(s: GameState, hashPick: HashPick): void {
  const board = s.boards?.[INFINITE_BOARD];
  if (!board) return;
  const lit = litByAnyone(s, (st, p, id) => visibleTilesOnCompat(st, p, id));
  const pool = refreshableTerrains(s);
  for (let y = 0; y < board.h; y += 1) {
    for (let x = 0; x < board.w; x += 1) {
      const i = y * board.w + x;
      if (lit.has(i)) continue; // 视野内稳定
      /* 出口格和普通格一样刷新（2026-12-26 用户定）：没有被视野覆盖的出口也会被
       * 随机地形刷掉；刷掉之后下面「没出口就重放」会在视野外重放一个出口。 */
      setTileTerrain(board, x, y, pickTerrainByHeight(s, board, x, y, pool, hashPick, i));
    }
  }
  // 刷新完若没有出口 → 在视野外的格子里随机挑一格放出口
  if (!findExitCell(s)) placeExit(s, hashPick, lit);
}

/** 在视野外的格子里随机挑一格放出口（`lit` 里的是视野内，不放出口） */
export function placeExit(s: GameState, hashPick: HashPick, lit?: Set<number>): { x: number; y: number } | null {
  const board = s.boards?.[INFINITE_BOARD];
  if (!board) return null;
  const litSet = lit ?? litByAnyone(s, (st, p, id) => visibleTilesOnCompat(st, p, id));
  const pool: Array<{ x: number; y: number }> = [];
  for (let y = 0; y < board.h; y += 1) {
    for (let x = 0; x < board.w; x += 1) {
      if (litSet.has(y * board.w + x)) continue;
      pool.push({ x, y });
    }
  }
  if (pool.length === 0) return null;
  const idx = Math.min(pool.length - 1, Math.max(0, hashPick(s, 0x7e57, pool.length)));
  const pick = pool[idx]!;
  /* 旧出口（若还有）先清掉：全场只留这一个出口 */
  for (let y = 0; y < board.h; y += 1) {
    for (let x = 0; x < board.w; x += 1) {
      const t = board.tiles[y * board.w + x];
      if (t && t.terrain === INFINITE_EXIT_TERRAIN) setTileTerrain(board, x, y, 'plain');
    }
  }
  setTileTerrain(board, pick.x, pick.y, INFINITE_EXIT_TERRAIN);
  return pick;
}

/* ───────────────────────── 吞人 ───────────────────────── */

/**
 * 每个圈开始的吞人判定（1/10）：
 *   · 只在**圈号变了**那一拍判一次（`state.custom['infinite:lastRound']`）；
 *   · 掷一个 1/10 的骰子；没中 → 不吞；
 *   · 中了 → 从**地球上的非建筑单位**（活着、不分阵营）里随机挑一个，
 *     搬进空间里「他能站立的随机格」；
 *     搬之前过 `askDisplaceGate`（信息深度裁决：空间抗性 / 现实稳定锚可挡）；
 *     搬完 `notifyDisplaced`。
 */
export function settleInfiniteSwallow(s: GameState, round: number, hashPick: HashPick): boolean {
  const board = s.boards?.[INFINITE_BOARD];
  if (!board) return false;
  const last = (s.custom as Record<string, unknown> | undefined)?.[INFINITE_LAST_ROUND_KEY];
  if (last === round) return false;
  (s.custom ??= {})[INFINITE_LAST_ROUND_KEY] = round;
  const roll = Math.max(0, hashPick(s, 0x5a11 + round * 131, SWALLOW_ODDS));
  if (roll !== 0) return false;
  return swallowOne(s, hashPick);
}

/** 吞一个地球上的非建筑单位进空间；返回吞到了没有 */
export function swallowOne(s: GameState, hashPick: HashPick, salt = 0x9001): boolean {
  const earth = boardOf(s, 'earth');
  const candidates = s.units.filter((u) => {
    if (u.hp <= 0) return false;
    if ((u.board ?? 'earth') !== 'earth') return false;
    const def = s.unitTypes?.[u.type];
    if (def && def.category === 'building') return false;
    return true;
  });
  if (candidates.length === 0) return false;
  const pk = Math.min(candidates.length - 1, Math.max(0, hashPick(s, salt, candidates.length)));
  const target = candidates[pk]!;
  const spot = pickSpaceStandable(s, hashPick, target, salt + 7919);
  if (!spot) return false;
  // 位移裁决（信息深度）：空间抗性 / 现实稳定锚可挡（sourceAbility = 吞人能力）
  if (askDisplaceGate({ state: s, target, sourceAbility: ABILITY_SWALLOW, to: { board: INFINITE_BOARD, x: spot.x, y: spot.y } }) === true) {
    return false;
  }
  target.board = INFINITE_BOARD;
  target.x = spot.x;
  target.y = spot.y;
  target.custom = { ...(target.custom ?? {}), [INFINITE_SWALLOWED_KEY]: true };
  notifyDisplaced({ state: s, target, sourceAbility: ABILITY_SWALLOW, to: { board: INFINITE_BOARD, x: spot.x, y: spot.y } });
  void earth;
  return true;
}

/* ───────────────────────── 出口传送 ───────────────────────── */

/**
 * 单位走到出口格（`onUnitStep` 落脚格是出口）→ 随机传送到地球上一个可站立的格。
 * 过位移裁决（`ABILITY_EXIT`）。
 */
export function tryExitStep(s: GameState, unit: Unit, toX: number, toY: number, hashPick: HashPick): boolean {
  if (unit.hp <= 0) return false;
  if ((unit.board ?? 'earth') !== INFINITE_BOARD) return false;
  const board = s.boards?.[INFINITE_BOARD];
  const tile = board ? tileAtOnBoard(board, toX, toY) : null;
  if (!tile || tile.terrain !== INFINITE_EXIT_TERRAIN) return false;
  const dest = pickEarthStandable(s, hashPick, unit, 0x3e11);
  if (!dest) return false;
  if (askDisplaceGate({ state: s, target: unit, sourceAbility: ABILITY_EXIT, to: { board: 'earth', x: dest.x, y: dest.y } }) === true) {
    return false;
  }
  unit.board = 'earth';
  unit.x = dest.x;
  unit.y = dest.y;
  notifyDisplaced({ state: s, target: unit, sourceAbility: ABILITY_EXIT, to: { board: 'earth', x: dest.x, y: dest.y } });
  return true;
}

/* ───────────────────────── 落点选择 ───────────────────────── */

/** 这个单位能不能站在这一格地形上（不看占位） */
export function canStandOnTerrain(def: { domain?: string; footprint?: number; abilities?: string[] } | undefined, terrain: Terrain): boolean {
  if (!def) return terrainPassable(terrain);
  if (isNaval(def)) return terrainNavigable(terrain);
  return terrainPassable(terrain) || terrainNavigable(terrain);
}

/** 空间里「他能站立的随机格」（避开出口格？不避开——出口踩上去会传走；随机即可，只要地形能站） */
export function pickSpaceStandable(s: GameState, hashPick: HashPick, unit: Unit, salt: number): { x: number; y: number } | null {
  const board = s.boards?.[INFINITE_BOARD];
  if (!board) return null;
  const def = s.unitTypes?.[unit.type];
  const pool: Array<{ x: number; y: number }> = [];
  for (let y = 0; y < board.h; y += 1) {
    for (let x = 0; x < board.w; x += 1) {
      const t = board.tiles[y * board.w + x];
      if (!t) continue;
      if (!canStandOnTerrain(def, t.terrain)) continue;
      pool.push({ x, y });
    }
  }
  if (pool.length === 0) return null;
  const idx = Math.min(pool.length - 1, Math.max(0, hashPick(s, salt, pool.length)));
  return pool[idx]!;
}

/** 地球上一个「可站立的格」（避开城市/虚空/高山/深水……按兵的域判） */
export function pickEarthStandable(s: GameState, hashPick: HashPick, unit: Unit, salt: number): { x: number; y: number } | null {
  const earth = boardOf(s, 'earth');
  const def = s.unitTypes?.[unit.type];
  const w = earthW(s);
  const h = earthH(s);
  const pool: Array<{ x: number; y: number }> = [];
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const t = earth.tiles[y * w + x];
      if (!t) continue;
      if (t.cityId != null) continue;
      if (!canStandOnTerrain(def, t.terrain)) continue;
      if (s.units.some((u) => u.hp > 0 && (u.board ?? 'earth') === 'earth' && u.x === x && u.y === y)) continue;
      pool.push({ x, y });
    }
  }
  if (pool.length === 0) return null;
  const idx = Math.min(pool.length - 1, Math.max(0, hashPick(s, salt, pool.length)));
  return pool[idx]!;
}

/** 在空间的「任意格」里随机挑一格（视野外优先放在调用方；这里给建图用） */
export function pickSpaceCell(s: GameState, hashPick: HashPick, salt: number, avoid: Set<number> | null): { x: number; y: number } | null {
  const board = s.boards?.[INFINITE_BOARD];
  if (!board) return null;
  const pool: Array<{ x: number; y: number }> = [];
  for (let y = 0; y < board.h; y += 1) {
    for (let x = 0; x < board.w; x += 1) {
      if (avoid?.has(y * board.w + x)) continue;
      pool.push({ x, y });
    }
  }
  if (pool.length === 0) return null;
  const idx = Math.min(pool.length - 1, Math.max(0, hashPick(s, salt, pool.length)));
  return pool[idx]!;
}

/* ───────────────────────── 视野并集（兼容核心） ───────────────────────── */

/**
 * 取某阵营在某张图上的可见格（`rules.visibleTilesOn`）。
 *
 * 收容包不能 import `rules.ts`（成环红线）——所以用零依赖注入口。
 * `common/space-vision-hook.ts` 在核心加载时把 `visibleTilesOn` 塞进来。
 */
import { visibleTilesOnFor } from '../common/space-vision-hook.ts';

function visibleTilesOnCompat(s: GameState, p: string, id: string): Set<number> {
  const fn = visibleTilesOnFor();
  if (!fn) return new Set();
  return fn(s, p, id);
}

/** 常量重导出（给测试用） */
export { INFINITE_DEPTH, ABILITY_REFRESH, ABILITY_SWALLOW, ABILITY_EXIT };
