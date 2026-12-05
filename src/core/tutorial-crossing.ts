import type { LevelDef } from './level.ts';
import { createMatch, DEFAULT_CONFIG } from './setup.ts';
import { preferType, tutorialEnemyAction } from './tutorial-ai.ts';
import type { Action, GameState } from './types.ts';

export const CROSSING_BRIDGE = { x: 3, y: 3 };
export const CROSSING_HILL = { x: 4, y: 4 };

export const crossing: LevelDef = {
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

/**
 * 敌军：先咬弓手，够不着就压向桥南的落脚点。
 *
 * 推进规则本身在 `tutorial-ai.ts`（打得到人先打人，其次走位）；
 * 这一关没有可拆的城，所以不给 `siege`。
 */
export function nextCrossingEnemyAction(state: GameState): Action {
  return tutorialEnemyAction(state, {
    target: (s, enemy) => preferType(s, enemy, 'archer'),
    goal: (s, enemy) => {
      const landing = { x: CROSSING_BRIDGE.x, y: CROSSING_BRIDGE.y + 1 };
      // 还没过河：先抢桥南的落脚点；过了河就直扑弓手
      if (enemy.y < CROSSING_BRIDGE.y) return landing;
      const target = s.units.find((u) => u.owner === 'A' && u.type === 'archer');
      return target ? { x: target.x, y: target.y } : landing;
    },
  });
}
