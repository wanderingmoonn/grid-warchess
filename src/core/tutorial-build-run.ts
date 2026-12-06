/**
 * 第三关「造建筑」的建局函数和敌方走子（2026-12-05 新写）。
 *
 * 拆成两个文件的原因见 `tutorial-basics-run.ts` 文件头：`level.ts` 要直接引用
 * 关卡数据，而建局要用 `setup.ts`，放一起会形成循环依赖。
 *
 * **这个文件依赖 `setup.ts` / `rules.ts`，属于最上层，`level.ts` 不许引用它。**
 */

import { DEFAULT_CONFIG, createMatch } from './setup.ts';
import { firstAttackable, tutorialEnemyAction } from './tutorial-ai.ts';
import type { Action, GameState } from './types.ts';
import { build } from './tutorial-build.ts';

export function createBuildTutorialMatch(): GameState {
  return createMatch({
    ...DEFAULT_CONFIG,
    expansionIds: [],
    level: build,
    /*
     * B 席不接 AI（`aiOpponent: false`）：和第一、二关同一个理由——
     * 接了 AI 它会拿钱造兵、会自己挑目标，这一关就变成真对局了。
     * 敌方怎么走由下面的 `nextBuildEnemyAction` 一条条决定，教程这边
     * 在 B 的回合结束时替它按「结束回合」。
     */
    aiOpponent: false,
    aiAlly: false,
  }, 20261205);
}

/**
 * 敌军：朝玩家的城压过去，路上顺手打得到的就打。
 *
 * ── 为什么目标是"城"而不是"塔" ─────────────────────────────────
 *
 * 这一关玩家要盖塔。如果敌人直奔塔去，塔刚立起来就被砍，
 * 学到的就是"盖塔没用"——和这一关要教的相反。
 *
 * 所以敌人朝**城**走。这条路上他们会经过塔的射程（塔在 (3,4)、
 * 城在 (3,7)，敌人从上方来，正好从塔旁边过），于是"塔自己开火"
 * 会自然发生。而且真被打了，游戏也回一句"塔有用"。
 *
 * 走不过去的时候（城被围住之类）`stepToward` 返回 null，
 * `tutorialEnemyAction` 会跳过这个兵，不会卡死。
 */
export function nextBuildEnemyAction(state: GameState): Action {
  return tutorialEnemyAction(state, {
    /*
     * 打得到的就打（"最近可攻击目标"）。
     *
     * 不自己算距离：`firstAttackable` 走的是引擎的 `attackableTargets`，
     * 那里面已经处理了射程、视野、工地在不在建（工地不可被攻击）这些事。
     * 自己拿坐标比 `d <= 1` 会漏掉射程和地形，还会让"塔刚建好就被打"变成
     * 只看坐标的巧合。
     */
    target: (s, enemy) => firstAttackable(s, enemy),
    goal: (s) => {
      const city = s.cities.find((c) => c.owner === 'A' && !c.ruined);
      return city ? { x: city.x, y: city.y } : null;
    },
  });
}
