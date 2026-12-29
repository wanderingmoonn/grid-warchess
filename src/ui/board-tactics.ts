import { boardIdOf, boardOf } from '../core/board.ts';
import type { ResourceCost } from '../core/resources.ts';
import { enterMemoScope, exitMemoScope } from '../core/memo.ts';
import { canAttack, canMove, isArmed, movePower, reachableTiles, rebuildProblem, threatTiles, underConstruction, unitsOf, unitYieldAt } from '../core/rules.ts';
import type { BoardId, GameState, PlayerId, Unit } from '../core/types.ts';

/** 顶栏、回合按钮、轮巡共用同一规则。各用调用方的局面，不能跨席位或跨迷雾复用。 */
export function readyUnits(s: GameState, side: PlayerId): Unit[] {
  // 仅在这次同步、只读的查询内复用光环。多数战斗单位仍能攻击，无需再扫描全场计算移动力。
  enterMemoScope();
  try {
    const ruins = s.current === side ? s.cities.filter(c => c.ruined) : [];
    return unitsOf(s, side).filter(u => {
      const def = s.unitTypes[u.type];
      if (!def || u.hp <= 0 || def.category === 'building' || underConstruction(u)) return false;
      // 重建有独立的行动条件。刚打完、走完但已经进驻废墟的部队仍能下令。
      return (canAttack(u) && isArmed(s, u)) || (canMove(u) && movePower(s, u) > 0) ||
        ruins.some(c => !rebuildProblem(s, u, c));
    });
  } finally {
    exitMemoScope();
  }
}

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
