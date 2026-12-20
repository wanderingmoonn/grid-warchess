/**
 * 瘦长鬼影 · 「步影随形」的跨图效果（2026-12-20，作者）。
 *
 * 口径：
 *   · 当**第一个想打的目标**和自己**不在同一张图**上（比如一个在地球、一个在口袋次元）——
 *     怎么加移动力都没用，所以直接**传送到目标所在格**；
 *   · 目标格上有人（或站不下）→ 就在目标附近**找最近的可站空格**（曼哈顿距离升序，逐圈找）；
 *   · 传送发生在自己的回合开始（`hooks.ts` 的 onTurnStart，真局上做）；传送后继续走同图追杀流程。
 *
 * 为什么不放 AI handler：和恐怖老人「回归」一样——跨图要靠真 state 直接改 `board/x/y`，
 * `MOVE` 动作做不了跨图，而且 handler 拿的 `state` 是雾图投影（别图单位被裁掉）。
 */
import type { GameState, Unit } from '../../types.ts';
import { boardIdOf, boardOf } from '../../board.ts';
import { targetsOf, ignoreListOf } from './targets.ts';

/** 到某图上目标格「最近的可站空格」：先试目标格本身，再按曼哈顿距离逐圈。 */
export function nearestStandableOn(
  s: GameState,
  board: string,
  tx: number,
  ty: number,
  type: string,
  canStand: (s: GameState, board: string, x: number, y: number, type: string) => boolean,
): { x: number; y: number } | null {
  if (canStand(s, board, tx, ty, type)) return { x: tx, y: ty };
  const grid = boardOf(s, board);
  const maxR = Math.max(grid.w, grid.h);
  for (let r = 1; r <= maxR; r += 1) {
    for (let dy = -r; dy <= r; dy += 1) {
      for (let dx = -r; dx <= r; dx += 1) {
        if (Math.abs(dx) + Math.abs(dy) !== r) continue;
        const x = tx + dx;
        const y = ty + dy;
        if (x < 0 || y < 0 || x >= grid.w || y >= grid.h) continue;
        if (canStand(s, board, x, y, type)) return { x, y };
      }
    }
  }
  return null;
}

/**
 * 名单里第一个「还活着、没被无视」的**跨图**目标（与自己不在同一张图）。没有 → null。
 * （已经在同一张图上的不算——那种走正常追杀。）
 */
export function crossBoardTarget(s: GameState, u: Unit): Unit | null {
  const ignored = new Set(ignoreListOf(u));
  for (const id of targetsOf(u)) {
    if (ignored.has(id)) continue;
    const t = s.units.find((x) => x.id === id && x.hp > 0);
    if (!t) continue;
    if (boardIdOf(t) !== boardIdOf(u)) return t;
  }
  return null;
}

/**
 * 若当前第一个想打的目标在别的图上 → 把鬼影传送到目标所在格（有人的话找最近可站空格）。
 * 返回是否传送了（传送成功返回去向）。
 */
export function teleportToCrossBoardTarget(
  s: GameState,
  u: Unit,
  canStand: (s: GameState, board: string, x: number, y: number, type: string) => boolean,
): { x: number; y: number; board: string } | null {
  const t = crossBoardTarget(s, u);
  if (!t) return null;
  const toBoard = boardIdOf(t);
  const spot = nearestStandableOn(s, toBoard, t.x, t.y, u.type, canStand);
  if (!spot) return null;
  u.board = toBoard;
  u.x = spot.x;
  u.y = spot.y;
  return { x: spot.x, y: spot.y, board: toBoard };
}
