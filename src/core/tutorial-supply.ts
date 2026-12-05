import type { LevelDef } from './level.ts';

export const SUPPLY_FIELD = { x: 5, y: 6 };

export const supply: LevelDef = {
  id: 'level:tutorial-supply',
  version: 1,
  guide: 'supply',
  name: '守住补给',
  map: {
    id: 'levelmap:tutorial-supply',
    name: '守住补给',
    source: 'builtin',
    w: 8,
    h: 8,
    rows: [
      '........',
      '........',
      '........',
      '........',
      '........',
      '........',
      '........',
      '........',
    ],
    citiesA: [{ x: 3, y: 5 }],
    citiesB: [],
  },
  seats: { count: 2, cityless: ['B'] },
  setup: { startEra: 1, firstSide: 'A', gold: { A: 165, B: 0 }, fog: false },
  deploy: {
    A: [{ type: 'militia', x: 3, y: 4 }, { type: 'farmer', x: 4, y: 6 }],
    B: [
      { type: 'militia', x: 3, y: 0 },
      { type: 'militia', x: 4, y: 0 },
    ],
  },
  events: [{
    id: 'supply-city-fell',
    when: { kind: 'cityHp', seat: 'A', op: '<=', value: 0 },
    do: [{ kind: 'win', seat: 'B' }],
  }],
};
