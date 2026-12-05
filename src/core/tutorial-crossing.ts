import type { LevelDef } from './level.ts';

export const CROSSING_BRIDGE = { x: 3, y: 3 };
export const CROSSING_HILL = { x: 4, y: 4 };

export const crossing: LevelDef = {
  id: 'level:tutorial-crossing',
  version: 1,
  guide: 'crossing',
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
