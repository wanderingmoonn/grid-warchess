import { boardIdOf, boardOf } from '../core/board.ts';
import type { ResourceCost } from '../core/resources.ts';
import { canMove, reachableTiles, threatTiles, unitYieldAt } from '../core/rules.ts';
import type { BoardId, GameState, Unit } from '../core/types.ts';

function deriveTactics(state: GameState, unit: Unit, board: BoardId) {
  const movement = canMove(unit) ? reachableTiles(state, unit) : new Map<number, number>();
  const reach = Array.from(movement.keys());
  let threat: number[] | undefined;
  let income: Map<number, ResourceCost> | undefined;
  return {
    reach,
    threat: () => threat ??= Array.from(threatTiles(state, unit, movement)),
    incomeHints(): Map<number, ResourceCost> {
      if (income) return income;
      const { w } = boardOf(state, board);
      income = new Map();
      for (const i of reach) {
        const yields = unitYieldAt(state, unit, i % w, Math.floor(i / w));
        if (Object.keys(yields).length) income.set(i, yields);
      }
      return income;
    },
  };
}

/** 缓存一份选中态计算。state 和 unit 都来自同一份玩家视图。 */
export function createBoardTactics() {
  let cached: { state: GameState; unit: Unit; board: BoardId; data: ReturnType<typeof deriveTactics> } | undefined;

  return (state: GameState, unit: Unit | undefined, board: BoardId) => {
    if (!unit || boardIdOf(unit) !== board) {
      cached = undefined;
      return null;
    }
    if (cached?.state === state && cached.unit === unit && cached.board === board) return cached.data;
    const data = deriveTactics(state, unit, board);
    cached = { state, unit, board, data };
    return data;
  };
}
