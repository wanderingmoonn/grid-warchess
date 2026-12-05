/**
 * 第四关「别硬拼」的建局函数和敌方走子（2026-12-05 从 `tutorial-counter.ts` 拆出来）。
 *
 * 拆的原因见 `tutorial-basics-run.ts` 文件头。
 * **这个文件依赖 `setup.ts` / `rules.ts`，属于最上层，`level.ts` 不许引用它。**
 */

import { distBetweenUnits } from './query.ts';
import { DEFAULT_CONFIG, createMatch } from './setup.ts';
import { firstAttackable, tutorialEnemyAction } from './tutorial-ai.ts';
import type { Action, GameState } from './types.ts';
import { counter } from './tutorial-counter.ts';

export function createCounterTutorialMatch(): GameState {
  return createMatch({
    ...DEFAULT_CONFIG, expansionIds: [], level: counter, aiOpponent: false, aiAlly: false,
  }, 20261203);
}

/** 骠骑兵：谁近打谁，够不着就朝最近的玩家单位压过去。 */
export function nextCounterEnemyAction(state: GameState): Action {
  return tutorialEnemyAction(state, {
    target: (s, enemy) => firstAttackable(s, enemy),
    goal: (s, enemy) => {
      let nearest: { x: number; y: number } | null = null;
      let best = Number.POSITIVE_INFINITY;
      for (const unit of s.units) {
        if (unit.owner === 'B') continue;
        const d = distBetweenUnits(s, enemy, unit);
        if (d < best) {
          best = d;
          nearest = { x: unit.x, y: unit.y };
        }
      }
      return nearest;
    },
  });
}
