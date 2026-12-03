import type { LevelDef } from './level.ts';
import { createMatch, DEFAULT_CONFIG } from './setup.ts';
import { canSiege, firstAttackable, tutorialEnemyAction } from './tutorial-ai.ts';
import type { Action, GameState } from './types.ts';

/**
 * 农民站的那块平原。第三关的"补给"就是这块地：
 * 每回合的收入差额从这里来，提示也指这里。
 */
export const SUPPLY_FIELD = { x: 6, y: 7 };

/**
 * 第三关：守住补给。
 *
 * 阵容是照"民兵挡一下、两个弓手拉扯"配的：
 *   · 玩家有**一个民兵**（13 攻 / 28 血 / 2 甲）——它挡不住两轮，但够把敌人拖住一步，
 *     这一步就是弓手换位置的窗口；
 *   · 玩家有**两个弓手**（11 攻 / 射程 3）。两个才谈得上"拉扯"：
 *     一个被打退，另一个还能输出；一个弓手只是"在远处挨个点掉"；
 *   · 敌人里放了一个**斥候**（移动 4）。它比弓手快，正是它逼着弓手必须换位置——
 *     没有它，"远程拉扯"就只是文案，站着射完也能赢。
 *
 * 2026-12-03 回退过一次：短暂试过给玩家一个长枪兵当"墙"，但那一版让"只用近战"
 * 也能赢（长枪兵射程 2 压住民兵射程 1），跟这一关想教的东西正好相反。
 *
 * 经济仍然留在这一关（农民 + 平原收入），但不作为主教学点：
 * 收入是背景，选择才是内容。
 */
const supply: LevelDef = {
  id: 'level:tutorial-supply',
  version: 2,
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
    A: [
      { type: 'militia', x: 3, y: 4 },
      { type: 'archer', x: 2, y: 4 },
      { type: 'archer', x: 5, y: 5 },
      { type: 'farmer', x: SUPPLY_FIELD.x, y: SUPPLY_FIELD.y },
    ],
    B: [
      { type: 'militia', x: 3, y: 0 },
      { type: 'militia', x: 4, y: 0 },
      { type: 'scout', x: 6, y: 1 },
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

/** 敌军：够得着就打，够得着城就拆，否则朝城推进。 */
export function nextSupplyEnemyAction(state: GameState): Action {
  return tutorialEnemyAction(state, {
    target: (s, enemy) => firstAttackable(s, enemy),
    siege: (s, enemy) => {
      const city = s.cities.find((entry) => entry.owner === 'A' && !entry.ruined);
      if (!city) return undefined;
      return canSiege(s, enemy, city) ? city : undefined;
    },
    goal: (s) => {
      const city = s.cities.find((entry) => entry.owner === 'A' && !entry.ruined);
      return city ? { x: city.x, y: city.y } : null;
    },
  });
}
