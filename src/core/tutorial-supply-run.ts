/**
 * 第三关「守住补给」的建局函数和敌方走子（2026-12-05 从 `tutorial-supply.ts` 拆出来）。
 *
 * 拆的原因见 `tutorial-basics-run.ts` 文件头。
 * **这个文件依赖 `setup.ts` / `rules.ts`，属于最上层，`level.ts` 不许引用它。**
 */

import { EARTH, xyOn } from './board.ts';
import { distToUnit } from './query.ts';
import { attackableTargets, reachableTiles, siegeTargets } from './rules.ts';
import { DEFAULT_CONFIG, createMatch } from './setup.ts';
import type { Action, GameState } from './types.ts';
import { supply } from './tutorial-supply.ts';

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
