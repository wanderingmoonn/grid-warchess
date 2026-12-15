/**
 * 主线第 4 章「蒸汽」第 2a 关「鞍上铁骑」——攻坚（2026-12-15）。
 *
 * ══════════════════════════════════════════════════════════════
 * 这一关的题
 * ══════════════════════════════════════════════════════════════
 *
 * **你慢了，点就变成他的。**
 *
 * 前几关的攻坚靠"找路绕"或"先拆炮台"；这一关不是——是三座**要塞**钉在
 * 通往东北角蒸汽城的三条路上，而**每过 6 手就有一队装甲车从东面开过来**。
 * 装甲车移 5（全图最快），车灯一亮你就追不上；它钻进要塞里，一座再要塞
 * （甲 11、攻 29、射 4）就比原来更难啃。
 *
 * 两条路：
 *   · **硬打**：先拿下西南角那座要塞当落脚点，再一座一座往东北推；
 *     每打一座都要把人耗在要塞射程里。
 *   · **绕**：把兵直接投到东北角砸城——快，但三座要塞（和后面的装甲车）
 *     会一路咬你的后路。你无城、兵打光就输。
 *
 * 「你比第 3 章难」不靠加血加甲，靠四件：
 *   ① 地图放大（24×22，第 3 章 16×16）；
 *   ② 速度差：装甲车移 5，你追不上，只能预判站位；
 *   ③ 射程/多段：机枪队射 5、三连发，站在你够不着的地方削你；
 *   ④ 时间压力：每 6 手一批装甲车。
 *
 * ══════════════════════════════════════════════════════════════
 * 地图（24×22）
 * ══════════════════════════════════════════════════════════════
 *
 *   y=0  ┌───────────────────────[城]┐   ← 敌城 2×2 在 (21,1)~(22,2)
 *        │          ~~~~~             │
 *        │          ~~~~~~            │
 *        │  …丘陵带…  [要塞2 12,9]      │
 *        │             [要塞3 16,13]    │
 *        │  [要塞1 6,6]               │
 *        │        ~~~~                │
 *        │  ▲我方 2 装甲车 + 机枪队    │
 *   y=21 └────────────────────────────────┘
 *
 * 三座要塞卡住三条通路：
 *   · 北线：要塞2（12,9）挡住北面丘陵带的缺口；
 *   · 中路：要塞3（16,13）挡在直扑城的最近路上；
 *   · 南线/西线：要塞1（6,6）在最西面，是"先拿一座落脚"的选择。
 *
 * ══════════════════════════════════════════════════════════════
 * 开局（startEra: 4，A 无城、B 有 1 座蒸汽城；noUpgrade: ['B']）
 * ══════════════════════════════════════════════════════════════
 *
 *   A（玩家，西南）：
 *     步枪兵 3（攻 36 / 射 5 / 破甲）
 *     装甲车 2（移 5 / 攻 22×2 / 甲 7 / 血 54）
 *     机枪队 1（攻 20×3 / 射 5）
 *     工程师 1（可在场上盖建筑）
 *     戟兵 2（便宜前排）
 *   B（敌方，东北）：
 *     要塞 3（(6,6)(12,9)(16,13)）—— 建筑，自动开火，不挂 AI
 *     机枪队 2（core:kiter-sniper）
 *     火枪兵 2（core:kiter-sniper）
 *     戟兵 2（core:chaser）
 *
 * ══════════════════════════════════════════════════════════════
 * 事件
 * ══════════════════════════════════════════════════════════════
 *
 *   · 第 6 / 12 / 18 手：从东面（x=23）刷出装甲车，挂 core:raider，
 *     往最近的敌方要塞填（要塞是你的肉盾、也是他们的落脚点）。
 *   · 城血 <= 1（或城被占）：判 A 赢。
 *
 * ══════════════════════════════════════════════════════════════
 * 约束
 * ══════════════════════════════════════════════════════════════
 *
 *   · 只用本体时代 1~4 兵种，不开任何扩展包；
 *   · 敌人不升级（noUpgrade: ['B']）；
 *   · 玩家没有城（cityless: ['A']）—— 兵死了补不回来；
 *   · 先无星（不写 challenges，系统给默认三项），实机定基线后再补三星。
 */

import type { LevelDef } from '../core/level.ts';

export const mainCh4IronRiders: LevelDef = {
  id: 'level:main-ch4-iron-riders',
  version: 1,
  name: '鞍上铁骑',
  brief: '三条路，三座要塞。每 6 手一队装甲车从东面开过来——你慢了，路口就变成他的。',
  map: {
    id: 'levelmap:main-ch4-iron-riders',
    name: '鞍上铁骑',
    source: 'builtin',
    w: 24,
    h: 22,
    /*
     * 24×22 原图。字符含义见 `terrain-defs.ts`：
     *   . 平原   h 丘陵   f 森林   （没有河——这一关的难点是速度与时间）
     *
     * 三座要塞是 deploy 里的单位，不是地形，所以地图上看不到它们；
     * 标在下面注释里：F1 (6,6) / F2 (12,9) / F3 (16,13)。
     * 敌城 2×2 左上角 (21,1)。
     */
    rows: [
      '........................', // 0
      '........................', // 1
      '........................', // 2
      '.............hhh........', // 3
      '....hhhhh.....hhh.......', // 4
      '....hhh............f....', // 5
      '...................f....', // 6  F1 (6,6)
      '........................', // 7
      '..f..........hh.........', // 8
      '..ff.........h..........', // 9  F2 (12,9)
      '.........hh.............', // 10
      '.........h..............', // 11
      '........................', // 12
      '........................', // 13 F3 (16,13)
      '........................', // 14
      '...hhhh.............ff..', // 15
      '.....hh........hhh..f...', // 16
      '................hh......', // 17
      '........ff..............', // 18
      '..ff.....f..............', // 19
      '...f....................', // 20
      '........................', // 21
    ],
    citiesA: [],
    citiesB: [{ x: 21, y: 1 }],
  },
  seats: { count: 2, cityless: ['A'], ai: ['B'], cityEra: { B: 4 }, noUpgrade: ['B'] },
  setup: { startEra: 4, firstSide: 'A', gold: { B: 0 } },
  deploy: {
    A: [
      /* 西南角进场：离最近的要塞 F1 (6,6) 约 10 格（装甲车 2 手，步兵 4~5 手） */
      { type: 'armoredcar', x: 2, y: 17 },
      { type: 'armoredcar', x: 3, y: 17 },
      { type: 'rifleman', x: 2, y: 18 },
      { type: 'rifleman', x: 3, y: 18 },
      { type: 'rifleman', x: 4, y: 18 },
      { type: 'mg', x: 4, y: 17 },
      { type: 'halberdier', x: 2, y: 19 },
      { type: 'halberdier', x: 3, y: 19 },
      { type: 'foreman', x: 4, y: 19 },
    ],
    B: [
      /* 三座要塞（建筑，自动开火，不挂 AI） */
      { type: 'fortress', x: 6, y: 6 },
      { type: 'fortress', x: 12, y: 9 },
      { type: 'fortress', x: 16, y: 13 },
      /* 守军：机枪队 / 火枪兵（远程，站射程边缘）+ 戟兵（近战下城） */
      { type: 'mg', x: 18, y: 6, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
      { type: 'mg', x: 19, y: 5, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
      { type: 'musketeer', x: 17, y: 9, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
      { type: 'musketeer', x: 18, y: 9, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
      { type: 'halberdier', x: 16, y: 4, aiProfile: 'core:chaser', aiAutonomy: 1 },
      { type: 'halberdier', x: 16, y: 5, aiProfile: 'core:chaser', aiAutonomy: 1 },
    ],
  },
  /*
   * 不写 `goals`：见 3-2a 的说明——`LevelGoal` 没有"打下城"这个种类，
   * 硬凑一条 assassinate 只会让顶栏说一句意思不对的话。
   * 真正的胜负由下面 `city-broken` 那条事件判（`cityHp <= 1` → `win`）。
   * 顶栏没有目标条，但 `brief` 已经说了这关要干嘛。
   *
   * 不写 `challenges`：按方案先无星；实机定基线后逐关补三星
   * （草稿：maxTurns / maxLosses / clearWithModifier）。
   */
  events: [
    {
      id: 'intro',
      when: { kind: 'turn', at: 1 },
      do: [
        /* 只点亮敌方城和三座要塞所在的东北角；其余地方靠玩家自己探 */
        { kind: 'reveal', zone: { x0: 17, y0: 0, x1: 23, y1: 5 }, turns: -1 },
        { kind: 'reveal', zone: { x0: 4, y0: 4, x1: 8, y1: 8 }, turns: -1 },
        { kind: 'reveal', zone: { x0: 10, y0: 7, x1: 14, y1: 11 }, turns: -1 },
        { kind: 'reveal', zone: { x0: 14, y0: 11, x1: 18, y1: 15 }, turns: -1 },
        {
          kind: 'card',
          title: '鞍上铁骑',
          text:
            '「斥候」三个路口各蹲着一个铁疙瘩，烟囱还没冒烟。\n' +
            '「队长」东北角那座城，路就三条。别磨蹭——东面的大路上有烟。',
        },
      ],
    },
    /* 第 6 / 12 / 18 手：东面边缘刷出装甲车（最慢的一波也要在 4 手内跑到城边） */
    {
      id: 'reinforce-1',
      when: { kind: 'turn', at: 6 },
      do: [
        { kind: 'log', text: '东面来了一队装甲车，车灯朝城的方向去了。' },
        {
          kind: 'spawn',
          owner: 'B',
          units: [
            { type: 'armoredcar', x: 23, y: 4, aiProfile: 'core:raider', aiAutonomy: 1 },
            { type: 'armoredcar', x: 23, y: 6, aiProfile: 'core:raider', aiAutonomy: 1 },
          ],
        },
      ],
    },
    {
      id: 'reinforce-2',
      when: { kind: 'turn', at: 12 },
      do: [
        { kind: 'log', text: '第二队装甲车到了。' },
        {
          kind: 'spawn',
          owner: 'B',
          units: [
            { type: 'armoredcar', x: 23, y: 8, aiProfile: 'core:raider', aiAutonomy: 1 },
            { type: 'armoredcar', x: 23, y: 10, aiProfile: 'core:raider', aiAutonomy: 1 },
            { type: 'mg', x: 23, y: 12, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
          ],
        },
      ],
    },
    {
      id: 'reinforce-3',
      when: { kind: 'turn', at: 18 },
      do: [
        { kind: 'log', text: '第三队装甲车从东面压上来了。' },
        {
          kind: 'spawn',
          owner: 'B',
          units: [
            { type: 'armoredcar', x: 23, y: 3, aiProfile: 'core:raider', aiAutonomy: 1 },
            { type: 'armoredcar', x: 23, y: 5, aiProfile: 'core:raider', aiAutonomy: 1 },
            { type: 'mg', x: 23, y: 7, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
          ],
        },
      ],
    },
    /* 城破即胜 */
    {
      id: 'city-broken',
      when: { kind: 'cityHp', seat: 'B', op: '<=', value: 1 },
      do: [
        { kind: 'card', title: '鞍上铁骑', text: '城墙塌了一段。城头的人开始往船上搬东西。' },
        { kind: 'win', seat: 'A' },
      ],
    },
  ],
};
