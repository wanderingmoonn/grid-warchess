/**
 * 第二关「守住渡口」的建局函数和敌方走子（2026-12-05 从 `tutorial-crossing.ts` 拆出来）。
 *
 * 拆的原因见 `tutorial-basics-run.ts` 文件头：`level.ts` 要能直接引用关卡数据，
 * 而建局要用 `setup.ts`，两者放在同一个文件里就形成循环依赖。
 *
 * **这个文件依赖 `setup.ts` / `rules.ts`，属于最上层，`level.ts` 不许引用它。**
 */

import { DEFAULT_CONFIG, createMatch } from './setup.ts';
import { preferType, tutorialEnemyAction } from './tutorial-ai.ts';
import type { Action, GameState } from './types.ts';
import { CROSSING_BRIDGE, crossing } from './tutorial-crossing.ts';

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
