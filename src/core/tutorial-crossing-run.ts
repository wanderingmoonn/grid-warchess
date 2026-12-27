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
import { crossing } from './tutorial-crossing.ts';

export function createCrossingTutorialMatch(): GameState {
  /*
   * 2026-12-05：**去掉了 `expansionIds: ['height-terrain']`**。
   *
   * 那个扩展 2026-12-03 已经删包并进引擎本体（`expansions.ts` 里只剩一个
   * 空名字给老存档兜底），写在这里是无效的旧写法。
   * 而「丘陵射程 +1」是 `height-terrain.ts` 的核心规则，不依赖这个扩展——
   * 所以删掉它不影响这一关要演示的东西（见 `tutorial-crossing.ts` 文件头）。
   */
  return createMatch({
    ...DEFAULT_CONFIG, expansionIds: [], level: crossing, aiOpponent: false, aiAlly: false,
  }, 20261203);
}

/**
 * 敌军：先咬弓手（它脆），够不着就朝它压过去。
 *
 * 推进规则本身在 `tutorial-ai.ts`（打得到人先打人，其次走位）；
 * 这一关没有可拆的城，所以不给 `siege`。
 *
 * 为什么"先咬弓手"而不是"谁近打谁"：
 *   · 弓手血 22 甲 1，民兵血 28 甲 2——咬弓手是对玩家**有威胁**的打法，
 *     这样"弓手别挨打"这条才成立；
 *   · 而且弓手站丘陵上，逼它往高地挪，正好让玩家看到"上去之后射得更远"。
 *   原来的 `landing`（桥南落脚点）随河一起删了：现在没有河，目标就是弓手本人。
 */
export function nextCrossingEnemyAction(state: GameState): Action {
  return tutorialEnemyAction(state, {
    target: (s, enemy) => preferType(s, enemy, 'archer'),
    goal: (s) => {
      const target = s.units.find((u) => u.owner === 'A' && u.type === 'archer');
      return target ? { x: target.x, y: target.y } : null;
    },
  });
}
