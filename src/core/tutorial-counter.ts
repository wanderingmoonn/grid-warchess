import type { LevelDef } from './level.ts';
import { distBetweenUnits } from './query.ts';
import { createMatch, DEFAULT_CONFIG } from './setup.ts';
import { firstAttackable, tutorialEnemyAction } from './tutorial-ai.ts';
import type { Action, GameState } from './types.ts';

/** 铁卫开局位置：玩家一眼看见它从北边压下来 */
export const COUNTER_GUARD = { x: 3, y: 1 };

/**
 * 第四关：别硬拼（教反击）。
 *
 * 要教的一件事：**防守方每次挨打都会还手一半伤害**（`counterAttackRatio: 0.5`）。
 * 所以"我先打他"不等于"我占便宜"——对着高攻单位硬拼，换掉的是自己。
 *
 * 为什么用"软判定"而不是"硬拼必输"：
 *   把数值调到"硬拼一定输"很难做得不别扭，玩家会觉得这一关在作弊；而且他一旦
 *   找到某个角位站桩，硬拼又突然能赢，教学就变成"猜作者心思"。所以这一关
 *   **两种打法都能通关**：近战硬顶会死兵，弩兵在射程外削血则全员无恙。
 *   结算时的 checkpoint 负责说清"你赢了，但代价是什么"。
 *
 * 数值（都用现成兵种，不另造关卡专属单位）：
 *   · 骑士 17 攻 / 40 血 / 4 甲 / 移动 3 / 射程 1 —— 反击 8.5，民兵吃 7 点；
 *   · 民兵 13 攻，打骑士 9 点、被反 7 点：28 血撑 4 轮，40 血的骑士还剩 4 点——
 *     **单挑必死**，这就是这一关要玩家看见的事实；
 *   · 弩兵 19 攻 / 射程 3：一发 15 点，三发解决，而且**站在射程外不会触发反击**。
 */
const counter: LevelDef = {
  id: 'level:tutorial-counter',
  version: 1,
  name: '别硬拼',
  brief: '骑士会还手。用弩兵在射程外拆它，近战只负责挡路。',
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
  setup: { startEra: 2, firstSide: 'A', fog: false },
  deploy: {
    A: [
      { type: 'militia', x: 2, y: 5 },
      { type: 'militia', x: 4, y: 5 },
      { type: 'crossbow', x: 3, y: 6 },
    ],
    B: [{ type: 'knight', x: COUNTER_GUARD.x, y: COUNTER_GUARD.y }],
  },
  goals: [{ kind: 'assassinate', winner: 'A', loser: 'B', unitType: 'knight', label: '骑士' }],
};

export function createCounterTutorialMatch(): GameState {
  return createMatch({
    ...DEFAULT_CONFIG, expansionIds: [], level: counter, aiOpponent: false, aiAlly: false,
  }, 20261203);
}

/** 骑士：谁近打谁，够不着就朝最近的玩家单位压过去。 */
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
