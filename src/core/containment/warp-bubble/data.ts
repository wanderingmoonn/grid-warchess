/**
 * 第 24 只收容物「曲速泡」——**异空间类收容物**（R4 · H 步，2026-12-25）。
 *
 * 口径（作者 2026-12-25 定；2026-12-26 改泡的尺寸与地形）：
 *   · 异空间的本体 = **一张 6×6 的新棋盘**，全浅流（船也能开进来、陆军也能踩）。**建出来 = 进场**
 *     （不选落点、不选单位）；
 *   · 泡内：**左下角 4 格是入口，右上角 4 格是出口**；
 *   · 进场时**地球**上随机 4 格标成入口、随机 4 格标成出口（**除城市外完全随机**）；
 *   · 单位走到传送点（地球入口 / 泡内入口 / 泡内出口 / 地球出口）→ 对面格**造一个完全相同的复制品**；
 *     · 对面格被别的单位占着 → **不生成复制品**（作者口径）；
 *   · 传送点上的两个单位（原件 + 复制品）：**任意一方离开传送点格** → 另一方受
 *     **无视护甲的最大生命 101% 伤害**（抹杀）；
 *   · 能力「曲速泡」深度 **9999**（近乎必杀）——抹杀走 `api.hurt(..., sourceAbility: 'warp-bubble')`，
 *     按信息深度裁决，被更深的减伤 / 稳定光环挡住就是没死。
 *
 * 图 id = 收容物 id = 能力 id = `'warp-bubble'`。
 */
export const WARP_BUBBLE = 'warp-bubble';
/** 曲速泡能力的 id（= 图 id） */
export const WARP_ABILITY = WARP_BUBBLE;
/** 曲速泡能力的信息深度（作者 2026-12-25 定：近乎必杀） */
export const WARP_DEPTH = 9999;

/** 泡的边长（6×6，2026-12-26 用户改：船也能开进来、更快赶到传送点） */
export const WARP_SIZE = 6;

/** 泡内入口 4 格（左下角 2×2：x∈{0,1}, y∈{4,5}） */
export const WARP_ENTRY_CELLS: ReadonlyArray<{ x: number; y: number }> = [
  { x: 0, y: 4 }, { x: 1, y: 4 }, { x: 0, y: 5 }, { x: 1, y: 5 },
];
/** 泡内出口 4 格（右上角 2×2：x∈{4,5}, y∈{0,1}） */
export const WARP_EXIT_CELLS: ReadonlyArray<{ x: number; y: number }> = [
  { x: 4, y: 0 }, { x: 5, y: 0 }, { x: 4, y: 1 }, { x: 5, y: 1 },
];
/** 地球上的入口 / 出口各几格 */
export const WARP_PORTAL_COUNT = 4;

/** `unit.custom` 键：这个单位此刻站在传送点上（`{ board, x, y, partnerId }`） */
export const WARP_LINK_KEY = 'warp:link';
/** `unit.custom` 键：复制品追的"原件 id"（调试用；规则只认 `WARP_LINK_KEY`） */
export const WARP_COPY_OF_KEY = 'warp:copyOf';

/** 跨图 / 跨格传送的来源（进信息深度裁决） */
export const WARP_SOURCE_ABILITY = WARP_ABILITY;

/**
 * `board.custom` 键：这张图是曲速泡的泡（全场唯一一张：`s.boards['warp-bubble']`）。
 * 地球上的传送点（随机 4 入口 + 4 出口）存在 `state.custom['warp:earth']`。
 */
export const WARP_BOARD_KEY = 'warp:board';
export const WARP_EARTH_KEY = 'warp:earth';

/**
 * 一格传送点上的单位（`{ board, x, y, role }`）：
 *   · 泡内入口 / 出口是**写死的**（不存）；
 *   · 地球入口 / 出口是随机的，存在 `earth.custom['warp:portals']`。
 */
export interface WarpPortal {
  x: number;
  y: number;
  role: 'entry' | 'exit';
}

/** 传送点上的单位与"对面"配对（存在 `unit.custom['warp:link']`） */
export interface WarpLink {
  /** 对面那张图（泡 or 地球） */
  board: string;
  /** 对面那一格 */
  x: number;
  y: number;
  /** 对面那个单位的 id */
  partnerId: string;
}
