import { EARTH, xyOn } from './board.ts';
import type { LevelDef } from './level.ts';
import { distToUnit } from './query.ts';
import { attackableTargets, reachableTiles, siegeTargets } from './rules.ts';
import { createMatch, DEFAULT_CONFIG } from './setup.ts';
import type { Action, GameState } from './types.ts';

export const SUPPLY_FIELD = { x: 5, y: 6 };

export const supply: LevelDef = {
  id: 'level:tutorial-supply',
  version: 1,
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

export function createSupplyTutorialMatch(): GameState {
  return createMatch({
    ...DEFAULT_CONFIG, expansionIds: [], level: supply, aiOpponent: false, aiAlly: false,
  }, 20261203);
}

/** 敌军朝城推进，有守军就先交战。每一步仍走普通对局的结算。 */
export function nextSupplyEnemyAction(state: GameState): Action {
  const city = state.cities.find((entry) => entry.owner === 'A' && !entry.ruined);
  if (!city) return { type: 'END_TURN' };
  for (const enemy of state.units) {
    if (enemy.owner !== 'B' || enemy.acted) continue;
    const target = attackableTargets(state, enemy)[0];
    if (target) return { type: 'ATTACK', unitId: enemy.id, targetId: target.id };
    if (siegeTargets(state, enemy).includes(city)) return { type: 'SIEGE', unitId: enemy.id, cityId: city.id };
    if (enemy.moved) continue;

    let nearest = distToUnit(state, enemy, city);
    let destination: { x: number; y: number } | undefined;
    for (const index of reachableTiles(state, enemy).keys()) {
      const point = xyOn(state, EARTH, index);
      const distance = distToUnit(state, point, city);
      if (distance >= nearest) continue;
      nearest = distance;
      destination = point;
    }
    if (destination) return { type: 'MOVE', unitId: enemy.id, ...destination };
  }
  return { type: 'END_TURN' };
}
