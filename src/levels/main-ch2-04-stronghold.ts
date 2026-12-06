/**
 * 主线第 2 章「铁器」第 4 关「他们的大本营」（2026-12-06）。
 *
 * ── 这一关教什么 ────────────────────────────────────────────────
 *
 * 收尾：**先清外围，再打首领。**
 *
 * 首领（`harbinger`）血厚、护甲高，直接扑上去会被拖住，然后被外围的守军
 * 从侧面吃掉。正确顺序是先用长弓点掉城边的守军，再合围首领。
 *
 * ── 只露一点点背景 ──────────────────────────────────────────────
 *
 * 这一关开始出现"有个东西在指挥他们"的暗示，但**不解释它是什么**。
 * 为什么反对升级是第 5 章的事，这里不能提前说破——说破了最后一章就没有悬念了。
 *
 * ── 首领必须是 `summonedOnly` ───────────────────────────────────
 *
 * 否则敌人会一边死一边补同型的兵，`assassinate` 永远不成立，
 * 玩家会觉得"我明明杀了他"（`level-lint.ts` 有一条专门查这个）。
 */

import type { LevelDef } from '../core/level.ts';

export const mainCh2Stronghold: LevelDef = {
  id: 'level:main-ch2-stronghold',
  version: 1,
  name: '他们的大本营',
  brief: '城中间站着个东西，周围的兵都不动。先清外围，再找它。',
  map: {
    id: 'levelmap:main-ch2-stronghold',
    name: '他们的大本营',
    source: 'builtin',
    w: 16,
    h: 16,
    rows: [
      '................',
      '................',
      '................',
      '.....hh..hh.....',
      '................',
      '................',
      '................',
      '................',
      '................',
      '................',
      '................',
      '.....hh..hh.....',
      '................',
      '................',
      '................',
      '................',
    ],
    /* 只有敌方有城，而且它就在正中间 */
    citiesA: [],
    citiesB: [{ x: 7, y: 7 }],
  },
  seats: { count: 2, cityless: ['A'], ai: ['B'] },
  /*
   * 敌城铁器：他们抢来的最好的一座。
   * 玩家这一关是**纯部队攻坚**——没有城，兵打完就没了，
   * 所以这一关比 2a 更狠：2a 有 6 个兵，这里给 8 个但对面也多。
   */
  setup: { startEra: 2, firstSide: 'A', fog: false },
  /*
   * 关卡独有兵种：那个"东西"。
   *
   * 数值取向：**不好打，但不至于打不动**。
   *   · 70 血、8 甲：长枪兵 15 攻打它只有 7 点，要打十下；
   *   · 攻击 20、射程 1：贴上来很疼，但不会远程点到人；
   *   · 移动 1：它几乎不动，所以玩家有时间先清外围。
   *
   * 这一关的难点是"清外围时不要被它吸引走兵力"，不是"打得过不过它"。
   */
  units: {
    harbinger: {
      id: 'harbinger',
      name: '无声者',
      short: '声',
      era: 2,
      category: 'combat',
      // 不可建造：钱数只是占位，产线根本不列它
      cost: 100,
      move: 1,
      atk: 20,
      armor: 8,
      maxHp: 70,
      range: 1,
      vision: 3,
      summonedOnly: true,
    },
  },
  deploy: {
    /* 玩家从左上角进场，一路推到正中 */
    A: [
      { type: 'spearman', x: 2, y: 2 },
      { type: 'spearman', x: 3, y: 3 },
      { type: 'spearman', x: 1, y: 3 },
      { type: 'longbow', x: 2, y: 1 },
      { type: 'longbow', x: 4, y: 2 },
      { type: 'longbow', x: 1, y: 1 },
      { type: 'knight', x: 3, y: 1 },
      { type: 'knight', x: 4, y: 4 },
    ],
    /* 守军围着城转，首领蹲在城北 */
    B: [
      { type: 'harbinger', x: 7, y: 6 },
      { type: 'spearman', x: 9, y: 7 },
      { type: 'spearman', x: 9, y: 8 },
      { type: 'longbow', x: 10, y: 7 },
      { type: 'longbow', x: 10, y: 8 },
      { type: 'militia', x: 6, y: 9 },
      { type: 'militia', x: 9, y: 9 },
    ],
  },
  events: [
    {
      id: 'intro',
      when: { kind: 'turn', at: 1 },
      do: [
        {
          kind: 'card',
          title: '他们的大本营',
          text: '城中心的那个东西，看不出是人。\n周围的人都站着不动，像在等它说话。',
          /* 圈出那个东西——让玩家一眼看见"要打的是它" */
          highlight: { kind: 'unitType', type: 'harbinger', owner: 'B' },
        },
      ],
    },
    /*
     * 首领一开始不动。给它 `hold`，它就会守着城不冲出来——
     * 玩家才有时间清外围。这一条是"先清外围再打首领"这个打法成立的前提。
     */
    {
      id: 'harbinger-hold',
      when: { kind: 'turn', at: 1 },
      do: [{ kind: 'doctrine', seat: 'B', strategy: 'hold' }],
    },
    /* 首领被杀 → 这一章结束 */
    {
      id: 'harbinger-down',
      when: { kind: 'unitDied', owner: 'B', type: 'harbinger' },
      do: [
        { kind: 'say', text: '那个东西倒下去的时候没有声音。周围的兵立刻散了，像断了线。' },
        { kind: 'win', seat: 'A' },
      ],
    },
  ],
  goals: [
    /* 显示用：顶栏说清"打谁"。真判赢的是上面那条 unitDied 事件 */
    { kind: 'assassinate', winner: 'A', loser: 'B', unitType: 'harbinger', label: '无声者' },
  ],
};
