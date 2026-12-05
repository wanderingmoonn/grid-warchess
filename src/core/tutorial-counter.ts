import type { LevelDef } from './level.ts';
import { distBetweenUnits } from './query.ts';
import { createMatch, DEFAULT_CONFIG } from './setup.ts';
import { firstAttackable, tutorialEnemyAction } from './tutorial-ai.ts';
import type { Action, GameState } from './types.ts';

/** 骠骑兵开局位置：玩家一眼看见它从北边压下来 */
export const COUNTER_GUARD = { x: 3, y: 1 };

/**
 * 第四关：别硬拼（教反击）。
 *
 * 要教的一件事：**防守方每次挨打都会还手一半伤害**（`counterAttackRatio: 0.5`）。
 * 所以"我先打他"不等于"我占便宜"——对着高攻单位硬拼，换掉的是自己。
 *
 * 敌人为什么选**骠骑兵**（而不是骑士）：
 *   这一关的敌人必须是"高伤近战"，而且伤要高到**一眼看出不划算**：
 *     · 骠骑兵 26 攻 → 反击 13，民兵只有 2 甲，实打实吃 11 点；
 *     · 民兵 28 血，三次硬拼就倒下；而它给骠骑兵造成的伤害是 9×3 = 27，
 *       连 38 血的七成都不到。**换不过**，这就是全部的教学内容。
 *   骑士（17 攻）也能教，但反击只有 8.5、民兵能吃四轮，玩家容易误以为
 *   "再顶一下就好了"。选骠骑兵是为了让"亏"这件事立刻发生。
 *
 * 为什么用"软判定"而不是"硬拼必输"：
 *   把数值调到"硬拼一定输"很难做得不别扭，玩家会觉得这一关在作弊；而且他一旦
 *   找到某个角位站桩，硬拼又突然能赢，教学就变成"猜作者心思"。所以这一关
 *   **两种打法都能通关**：近战硬顶会死人，弩兵在射程外削血则只死挡路的那个。
 *   结算时的 checkpoint 负责说清"你赢了，但代价是什么"。
 *
 * 数值对照（都用现成兵种，不另造关卡专属单位）：
 *   · 骠骑兵 26 攻 / 38 血 / 4 甲 / 移动 4 / 射程 1；
 *   · 民兵 13 攻：打它 9 点、被反 11 点，三刀之后先倒的是民兵；
 *   · 弩兵 19 攻 / 射程 3：一发 15 点；弓手 11 攻 / 射程 3：一发 7 点。
 *     **两个远程兵**是这一关的形状：它移动 4 追得上任何一个（弓手移动 2、弩兵移动 2），
 *     所以"站得远"不够，得**交替退**——它追弩兵时弓手在打，追弓手时弩兵在打。
 *     只给一个远程兵的话，它贴上来就只能干挨打，这一关会变成"必输"。
 */
export const counter: LevelDef = {
  id: 'level:tutorial-counter',
  version: 1,
  name: '别硬拼',
  brief: '骠骑兵会还手。用两个远程兵轮流退、轮流打，近战只管挡路。',
  map: {
    id: 'levelmap:tutorial-counter',
    name: '别硬拼',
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
    citiesA: [],
    citiesB: [],
  },
  seats: { count: 2, cityless: ['A', 'B'] },
  setup: { startEra: 3, firstSide: 'A', fog: false },
  deploy: {
    A: [
      { type: 'militia', x: 2, y: 5 },
      { type: 'militia', x: 4, y: 5 },
      { type: 'crossbow', x: 3, y: 6 },
      { type: 'archer', x: 5, y: 6 },
    ],
    B: [{ type: 'hussar', x: COUNTER_GUARD.x, y: COUNTER_GUARD.y }],
  },
  goals: [{ kind: 'assassinate', winner: 'A', loser: 'B', unitType: 'hussar', label: '骠骑兵' }],
};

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
