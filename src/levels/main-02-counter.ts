/**
 * 主线第 2 关「别硬拼」（2026-12-05 从新手教程搬过来）。
 *
 * ── 这一关教什么 ────────────────────────────────────────────────
 *
 * **反击**：防守方每次挨打都会还手一半伤害（`counterAttackRatio: 0.5`）。
 * 所以"我先打他"不等于"我占便宜"——对着高攻单位硬拼，换掉的是自己。
 *
 * 数值对照（都用现成兵种）：
 *   · 骠骑兵 26 攻 / 38 血 / 4 甲 / 移动 4 / 射程 1；
 *   · 民兵 13 攻：打它 9 点、被反 11 点，三刀之后先倒的是民兵；
 *   · 弩兵射程 3、弓手射程 3 —— **两个远程兵**是这一关的形状：
 *     骠骑兵移动 4 追得上任何一个，所以"站得远"不够，得**交替退**。
 *     只给一个远程兵的话，它贴上来就只能干挨打，这一关会变成"必输"。
 *
 * ── 为什么搬去主线 ──────────────────────────────────────────────
 *
 * 新手教程只教基础动作和基础信息（用户 2026-12-05 定）。
 * 交换比、拉扯走位是**战术**，属于主线。
 *
 * ── 改动 ────────────────────────────────────────────────────────
 *
 * 只删 `guide` 字段，其余原样。主线关不带分步卡片。
 */

import type { LevelDef } from '../core/level.ts';

/** 骠骑兵开局位置：玩家一眼看见它从北边压下来 */
export const MAIN_COUNTER_GUARD = { x: 3, y: 1 };

export const mainCounter: LevelDef = {
  id: 'level:main-counter',
  version: 1,
  name: '别硬拼',
  brief: '骠骑兵会还手。用两个远程兵轮流退、轮流打，近战只管挡路。',
  map: {
    id: 'levelmap:main-counter',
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
  /** `ai: ['B']` 同上：主线没有教程那套定时器，敌方得是电脑 */
  seats: { count: 2, cityless: ['A', 'B'], ai: ['B'] },
  setup: { startEra: 3, firstSide: 'A', fog: false },
  deploy: {
    A: [
      { type: 'militia', x: 2, y: 5 },
      { type: 'militia', x: 4, y: 5 },
      { type: 'crossbow', x: 3, y: 6 },
      { type: 'archer', x: 5, y: 6 },
    ],
    B: [{ type: 'hussar', x: MAIN_COUNTER_GUARD.x, y: MAIN_COUNTER_GUARD.y }],
  },
  /** 把骠骑兵打掉就算赢 */
  goals: [{ kind: 'assassinate', winner: 'A', loser: 'B', unitType: 'hussar', label: '骠骑兵' }],
};
