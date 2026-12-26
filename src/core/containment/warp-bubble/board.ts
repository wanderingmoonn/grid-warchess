/**
 * 曲速泡 · 造图 + 地球上的传送点（2026-12-25）。
 *
 * 口径：
 *   · 泡：**6×6，全浅流**（2026-12-26 用户改：浅流陆军能涉水、水军能滑过，船也开得进来，
 *     也更快赶到传送点；左下角固定 4 格入口、右上角固定 4 格出口，都是浅流格，只按坐标认）；
 *   · 建图 = 进场：`ensureWarpBubble` 往 `state.boards['warp-bubble']` 塞一张 `Board`（懒创建）；
 *   · 同时在地球上随机挑 **4 格入口 + 4 格出口**（**除城市外完全随机**：城市格不选，
 *     水/山/单位格照选——作者口径），写进 `earth.custom['warp:portals']`；
 *   · 四个传送点每张图两对：
 *       地球入口 ↔ 泡内入口
 *       泡内出口 ↔ 地球出口
 *     （走进去 → 在对面那格造复制品；具体配对在 `warp()` 里）。
 */
import type { Board, GameState } from '../../types.ts';
import { boardOf } from '../../board.ts';
import { earthW, earthH } from '../../query.ts';
import {
  WARP_BOARD_KEY,
  WARP_BUBBLE,
  WARP_EARTH_KEY,
  WARP_ENTRY_CELLS,
  WARP_EXIT_CELLS,
  WARP_PORTAL_COUNT,
  WARP_SIZE,
  type WarpPortal,
} from './data.ts';

/** 泡这张图建过没有（= 曲速泡进场没进场） */
export function hasWarpBubble(s: GameState): boolean {
  return !!s.boards?.[WARP_BUBBLE];
}

/** 造泡的格子表：6×6 全浅流 */
export function createWarpBubbleBoard(): Board {
  const tiles = [];
  for (let i = 0; i < WARP_SIZE * WARP_SIZE; i++) tiles.push({ terrain: 'shallow' as const, cityId: null });
  return {
    id: WARP_BUBBLE,
    kind: 'space',
    name: '曲速泡',
    w: WARP_SIZE,
    h: WARP_SIZE,
    tiles,
    /* 图级沙盒：标一句"这张图是曲速泡的泡"（`isWarpBubbleBoard` 靠它认，
     * 不靠 `kind`——`'space'` 是世界阴面 / 口袋次元也在用的类型） */
    custom: { [WARP_BOARD_KEY]: true },
  };
}

/**
 * 地球上的传送点：随机挑 4 格入口 + 4 格出口。
 * **除城市外完全随机**（作者口径）：城市格（`tile.cityId != null`）不选，
 * 其余（水、山、有单位的格）照选。
 *
 * 随机用 `api.hashPick`（确定性：种子 + 回合 + 盐），不推进 `s.seed`——和螺旋路 / 资料卷
 * 的「随机放出」同一把尺子。
 */
export function pickEarthPortals(
  s: GameState,
  hashPick: (s: GameState, salt: number, n: number) => number,
): WarpPortal[] {
  const w = earthW(s);
  const h = earthH(s);
  const earth = boardOf(s, 'earth');
  const pool: Array<{ x: number; y: number }> = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const t = earth.tiles[y * w + x];
      if (!t) continue;
      if (t.cityId != null) continue; // 城市格不选（唯一的排除）
      pool.push({ x, y });
    }
  }
  const out: WarpPortal[] = [];
  const take = (role: 'entry' | 'exit', count: number, salt: number) => {
    for (let i = 0; i < count && pool.length > 0; i++) {
      const idx = Math.min(pool.length - 1, Math.max(0, hashPick(s, salt + i * 7919, pool.length)));
      const picked = pool.splice(idx, 1)[0]!;
      out.push({ x: picked.x, y: picked.y, role });
    }
  };
  take('entry', WARP_PORTAL_COUNT, 0x5a71);
  take('exit', WARP_PORTAL_COUNT, 0x5a71 + 0x1000);
  return out;
}

/** 地球上的传送点（没建 / 没挑过 → 空数组） */
export function earthPortalsOf(s: GameState): WarpPortal[] {
  const raw = s.custom?.[WARP_EARTH_KEY];
  if (!Array.isArray(raw)) return [];
  return raw as WarpPortal[];
}

/** 记下地球上的传送点（写进 `state.custom`，跟着存档走） */
export function setEarthPortals(s: GameState, list: WarpPortal[]): void {
  const c = (s.custom ??= {});
  c[WARP_EARTH_KEY] = list;
}

/** 这张图是不是某只曲速泡的泡 */
export function isWarpBubbleBoard(s: GameState, board: string): boolean {
  if (board === 'earth') return false;
  return s.boards?.[board]?.custom?.[WARP_BOARD_KEY] === true;
}

/** 全部的泡（按 id） */
export function warpBubbleBoardsOf(s: GameState): string[] {
  return Object.keys(s.boards ?? {}).filter((id) => isWarpBubbleBoard(s, id));
}

/**
 * 懒创建：没有就建一张（**建图 = 进场**，同时挑地球传送点）。
 * 返回是否这次真的建了（幂等）。
 */
export function ensureWarpBubble(
  s: GameState,
  hashPick: (s: GameState, salt: number, n: number) => number,
): boolean {
  if (hasWarpBubble(s)) return false;
  s.boards = { ...(s.boards ?? {}), [WARP_BUBBLE]: createWarpBubbleBoard() };
  if (earthPortalsOf(s).length === 0) setEarthPortals(s, pickEarthPortals(s, hashPick));
  return true;
}

/** 泡内这一格是不是入口（左下角 4 格） */
export function isBubbleEntry(x: number, y: number): boolean {
  return WARP_ENTRY_CELLS.some((c) => c.x === x && c.y === y);
}

/** 泡内这一格是不是出口（右上角 4 格） */
export function isBubbleExit(x: number, y: number): boolean {
  return WARP_EXIT_CELLS.some((c) => c.x === x && c.y === y);
}

/**
 * 格子「说明」里补的一行（2026-12-26 用户）：**只给上帝模式和旁观席位看**。
 *
 * 玩家玩的时候不显示传送点（要有神秘感）；上帝模式 / 旁观的人点一格，说明里要能
 * 认出这格是不是传送点、是入口还是出口。
 *
 * `omniscient` = 这个人「看全图」（上帝模式全图视野 / 旁观席位）——由界面层判好传进来。
 * 返回空数组 = 不是传送点 / 不给看。
 */
export function getWarpTileLines(
  s: GameState,
  board: string,
  x: number,
  y: number,
  opts: { omniscient?: boolean },
): string[] {
  if (!opts.omniscient) return [];
  const role =
    board === 'earth'
      ? earthPortalsOf(s).find((p) => p.x === x && p.y === y)?.role ?? null
      : isWarpBubbleBoard(s, board)
        ? isBubbleEntry(x, y)
          ? 'entry'
          : isBubbleExit(x, y)
            ? 'exit'
            : null
        : null;
  if (!role) return [];
  return [role === 'entry' ? '传送点 · 入口（走上来会传送到对面那张图的入口）' : '传送点 · 出口（走上来会传送到对面那张图的出口）'];
}
