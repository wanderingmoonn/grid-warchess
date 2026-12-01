import { boardOf } from '../core/board.ts';
import type { BoardView } from '../core/expansions.ts';
import type { BoardId, GameState, PlayerId } from '../core/types.ts';

type Cell = { x: number; y: number };

/** 染色和字符使用同一张图的列宽与视野。迷雾外的格子从两层同时裁掉。 */
export function projectBoardOverlays(
  state: GameState,
  viewer: PlayerId,
  board: BoardId,
  visible: readonly number[],
  view: BoardView | undefined,
): { boardView?: Map<number, string>; boardGlyph?: Map<number, string> } {
  if (!view) return {};
  const ctx = { state, viewer, board };
  const cells = view.cells?.(ctx);
  const glyphs = view.glyph?.(ctx);
  if (!cells?.length && !glyphs?.length) return {};
  const width = boardOf(state, board).w;
  const seen = state.fog ? new Set(visible) : null;
  function project<T extends Cell>(entries: readonly T[] | undefined, valueOf: (entry: T) => string) {
    if (!entries?.length) return undefined;
    const out = new Map<number, string>();
    for (const entry of entries) {
      const i = entry.y * width + entry.x;
      if (!seen || seen.has(i)) out.set(i, valueOf(entry));
    }
    return out;
  }
  return { boardView: project(cells, (cell) => cell.color), boardGlyph: project(glyphs, (glyph) => glyph.text) };
}
