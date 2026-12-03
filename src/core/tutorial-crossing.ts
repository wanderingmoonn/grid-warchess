import { EARTH, xyOn } from './board.ts';
import type { LevelDef } from './level.ts';
import { attackableTargets, reachableTiles } from './rules.ts';
import { createMatch, DEFAULT_CONFIG } from './setup.ts';
import type { Action, GameState } from './types.ts';

export const CROSSING_BRIDGE = { x: 3, y: 3 };
export const CROSSING_HILL = { x: 4, y: 4 };

const crossing: LevelDef = {
  id: 'level:tutorial-crossing',
  version: 1,
  name: '守住渡口',
  map: {
    id: 'levelmap:tutorial-crossing',
    name: '守住渡口',
    source: 'builtin',
    w: 8,
    h: 8,
    rows: [
      '........',
      '...v....',
      '........',
      '~~~=~~~~',
      '....h...',
      '........',
      '........',
      '........',
    ],
    citiesA: [],
    citiesB: [],
  },
  seats: { count: 2, cityless: ['A', 'B'] },
  setup: { startEra: 1, firstSide: 'A' },
  deploy: {
    A: [{ type: 'militia', x: 2, y: 4 }, { type: 'archer', x: 4, y: 5 }],
    B: [{ type: 'militia', x: 3, y: 2 }, { type: 'militia', x: 3, y: 1 }],
  },
  goals: [{ kind: 'assassinate', winner: 'B', loser: 'A', unitType: 'archer', label: '我方弓手' }],
};

export function createCrossingTutorialMatch(): GameState {
  const state = createMatch({
    ...DEFAULT_CONFIG, expansionIds: ['height-terrain'], level: crossing, aiOpponent: false, aiAlly: false,
  }, 20261203);
  state.fog = false;
  return state;
}

/** 按部署顺序行动。前兵过桥，后兵跟进，能打到弓手时优先攻击。 */
export function nextCrossingEnemyAction(state: GameState): Action {
  const archer = state.units.find((u) => u.owner === 'A' && u.type === 'archer');
  for (const enemy of state.units) {
    if (enemy.owner !== 'B' || enemy.acted) continue;
    const targets = attackableTargets(state, enemy);
    const target = targets.find((u) => u.id === archer?.id) ?? targets[0];
    if (target) return { type: 'ATTACK', unitId: enemy.id, targetId: target.id };
    if (enemy.moved) continue;

    const landing = { x: CROSSING_BRIDGE.x, y: CROSSING_BRIDGE.y + 1 };
    const goal = enemy.y < CROSSING_BRIDGE.y ? landing : archer ?? landing;
    const distance = (x: number, y: number) => Math.abs(x - goal.x) + Math.abs(y - goal.y);
    let bestDistance = distance(enemy.x, enemy.y);
    let best: { x: number; y: number } | undefined;
    for (const cell of reachableTiles(state, enemy).keys()) {
      const { x, y } = xyOn(state, EARTH, cell);
      const remaining = distance(x, y);
      if (remaining >= bestDistance) continue;
      bestDistance = remaining;
      best = { x, y };
    }
    if (best) return { type: 'MOVE', unitId: enemy.id, ...best };
  }
  return { type: 'END_TURN' };
}
