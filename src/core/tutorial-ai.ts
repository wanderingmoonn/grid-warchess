/**
 * 教学关共用的敌人"推进"逻辑。
 *
 * 教学关的敌人不该用正式 AI：正式 AI 会分兵、会佯退、会去偷另一座城——玩家在
 * 第五分钟就被打懵，而他正在学的只是"弓手站远一点"。所以教学关的敌人只有一条
 * 行为线：**够得着就打，拆得动就拆，否则朝目标走一步**。
 *
 * 为什么要抽出来：第二关和第三关各写了一份几乎一样的循环（遍历未行动敌人 →
 * 找可攻击目标 → 找拆迁目标 → 在可达格里挑离目标最近的一格）。加一关就多一份
 * 复制，而这份逻辑一旦分叉，"某一关的敌人会莫名其妙不动"这种 bug 就得一关一关查。
 *
 * 每关只需要回答三个问题，见 `TutorialEnemyPlan`。
 */
import { EARTH, xyOn } from './board.ts';
import { attackableTargets, reachableTiles, siegeTargets } from './rules.ts';
import type { Action, City, GameState, Unit } from './types.ts';

export interface TutorialEnemyPlan {
  /**
   * 这一下打谁。返回 `undefined` = 先不打，去走位。
   *
   * 参数里的 `enemy` 是当前这个还没行动的敌人——每关可以按兵种给不同目标
   * （比如第二关所有人都优先咬弓手）。
   */
  target?: (state: GameState, enemy: Unit) => Unit | undefined;
  /**
   * 这一下拆哪座城。**在 `target` 之后判定**：手边有活人就先打人，
   * 否则玩家会看到"敌人贴着我方弓手不打、去拆墙"这种不合直觉的画面。
   */
  siege?: (state: GameState, enemy: Unit) => City | undefined;
  /**
   * 往哪走。返回目标坐标，函数会挑一个"离它最近"的可达格；**没有更近的就不动**。
   *
   * 不做寻路绕远：教学关的图都是一眼看完的小图，绕路只会让玩家看不懂敌人在干嘛。
   */
  goal: (state: GameState, enemy: Unit) => { x: number; y: number } | null;
}

/** 走一步：在可达格里挑离目标最近的；没有更近的返回 undefined */
function stepToward(
  state: GameState,
  enemy: Unit,
  goal: { x: number; y: number },
): { x: number; y: number } | undefined {
  let bestDistance = Math.abs(enemy.x - goal.x) + Math.abs(enemy.y - goal.y);
  let best: { x: number; y: number } | undefined;
  for (const cell of reachableTiles(state, enemy).keys()) {
    const { x, y } = xyOn(state, EARTH, cell);
    const distance = Math.abs(x - goal.x) + Math.abs(y - goal.y);
    if (distance >= bestDistance) continue;
    bestDistance = distance;
    best = { x, y };
  }
  return best;
}

/**
 * 敌方一回合里的一个动作。调用方一次取一个、应用、再取下一个，
 * 直到拿到 `END_TURN`——这样玩家能看见敌人一格一格挪过来，而不是瞬移。
 */
export function tutorialEnemyAction(state: GameState, plan: TutorialEnemyPlan): Action {
  for (const enemy of state.units) {
    if (enemy.owner !== 'B' || enemy.acted) continue;

    const target = plan.target?.(state, enemy);
    if (target) return { type: 'ATTACK', unitId: enemy.id, targetId: target.id };

    const city = plan.siege?.(state, enemy);
    if (city) return { type: 'SIEGE', unitId: enemy.id, cityId: city.id };

    if (enemy.moved) continue;
    const goal = plan.goal(state, enemy);
    if (!goal) continue;
    const to = stepToward(state, enemy, goal);
    if (to) return { type: 'MOVE', unitId: enemy.id, ...to };
  }
  return { type: 'END_TURN' };
}

/** 够得着的第一个敌人（"谁近打谁"），教学关里最常用的一档 */
export function firstAttackable(state: GameState, enemy: Unit): Unit | undefined {
  return attackableTargets(state, enemy)[0];
}

/** 优先打某个兵种，够不着就退回"谁近打谁" */
export function preferType(state: GameState, enemy: Unit, type: string): Unit | undefined {
  const targets = attackableTargets(state, enemy);
  return targets.find((u) => u.type === type) ?? targets[0];
}

/** 这一下能不能拆到这座城 */
export function canSiege(state: GameState, enemy: Unit, city: City): boolean {
  return siegeTargets(state, enemy).includes(city);
}
