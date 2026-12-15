/**
 * 主线第 4 章「蒸汽」第 2b 关「护住铁厂」（2026-12-15）。
 *
 * ══════════════════════════════════════════════════════════════
 * 这一关教什么
 * ══════════════════════════════════════════════════════════════
 *
 * **城和钱袋子，顾不过来。**
 *
 * 你是守方：蒸汽城在西南角（西岸），一条河把地图分成东西两半。
 * 河对岸（东岸）是一片不设防的**敌方经济区**——农业公司、兵工厂、三个种植园主。
 * 这些经济建筑/单位**本身每回合就产金**（引擎自带的 `unitYield`：种植园主按脚下地形的
 * `incomeByTerrain` 产金，农业公司/兵工厂也各有 `income`；**不需要事件额外塞金币**）。
 * **把经济单位打光，进账就断**——这就是「断粮」的抓手。
 *
 * 敌军主力从北面、东面两路刷过来（第 8/14/20/26 手，装甲车 + 机枪队，一次比一次多）；
 * 你升到蒸汽时代时还会再多来一波（`up4-wave`）。
 *
 * 两条线同时要人：
 *   · **守城**：装甲车移 5、机枪队射 5 三连发，兵往城下堆；出城打不着它们，不出城又只能挨打；
 *   · **断粮**：经济区在河对岸，过河只有一条浅滩渡口（x=8, y=10~12）；派兵过去 = 分兵，
 *     不派 = 敌方持续有钱。
 *
 * ── 「敌方攒钱到 N 就赢」（2026-12-15 用户定）────────────────────
 *
 * 光守城不行，玩家可以缩着不出击（尤其是 `survive` 撑 36 手那种）。所以敌方有一条
 * **钱袋子胜利**：
 *   · 敌方开局金币**清空**（`setup.gold: { A: 200, B: 0 }`）；
 *   · `gold` 目标：B 手上金币到 `OVERFLOW_GOLD` = **1000** → 判 **B** 赢；
 *   · 经济区满编时每回合（一个 B 回合 = 两推）进账 122（农业公司 48 + 兵工厂 14 +
 *     3 个种植园主各 20；临水还有河岸贸易加成 +3；实测 122）；
 *   · 用户定的口径是「**玩家来不及救**」：**前 10 手（turn ≤ 10）只打掉 1 个经济单位
 *     不够**——实测（空过 B、只靠规则结算）：
 *       - 什么都不做 → 第 18 手 B 攒到 1098 ≥ 1000 判赢；
 *       - 前 10 手内打掉 1 个种植园主 → 每回合只少 20（122→102），第 20 手仍攒到 1100 判赢
 *         —— 来不及；
 *       - 前 10 手内把 3 个种植园主 + 农业公司都清掉（进账掉到 14）→ 36 手到不了 1000
 *         → 靠 `survive` 36 手判 A 赢。
 *   · 所以正确打法是**前 10 手就把经济区清到半死以上**（种植园主离渡口 4 手步程，
 *     农业公司 48/回合是大头）——只杀 1 个救不了。
 *
 * 注：`gold` 目标读的是**当前金币**（`singleGoalWinner`）；B 是 `noUpgrade`、无城也不造兵，
 * 这条曲线单调。若以后给 B 加了"花钱"行为，N 要跟着重算。开局 B=0，所以 `gold` 不会一开局就成立。
 *
 * ══════════════════════════════════════════════════════════════
 * 地图 20×16：一条竖河 + 一条浅滩渡口
 * ══════════════════════════════════════════════════════════════
 *
 *   x=8 一整列是河（~），贯穿全部 16 行；y=10~12 三行是浅滩（s）——陆军唯一陆路渡口；
 *   西岸（x<8）：我方蒸汽城 2×2 在 (2,11)~(3,12)，守军沿河西岸摆开；
 *   东岸（x>8）：敌方经济区在 (12~16, 9~13) 一带——农业公司 (14,9)、兵工厂 (16,11)、
 *     种植园主 (12,10)(13,12)(15,13)；东岸北面还有机枪队 ×2 + 装甲车 ×1 守着。
 *
 * 为什么河是竖的：方案说「河对岸（东南）一片敌方经济区」——竖河把"我的城（西）"
 * 和"他的钱袋子（东）"隔开，渡口在中间，一条路、一个口子。
 *
 * ══════════════════════════════════════════════════════════════
 * 开局（startEra: 3，A 有城、B 无城 cityless；noUpgrade: ['B']）
 * ══════════════════════════════════════════════════════════════
 *
 *   A（玩家，西岸）：
 *     城 1 座（蒸汽城，时代 3 起步——玩家能升到 4，触发升级刷兵）
 *     步枪兵 3、机枪队 1、工程师 1、戟兵 2
 *     （`startEra: 3` 按方案：玩家从火器城升到蒸汽，升到 4 时触发那波刷兵）
 *   B（敌方，东岸）：
 *     农业公司 ×1（建筑，经济）、兵工厂 ×1（建筑，经济）、种植园主 ×3（经济单位）
 *     机枪队 ×2（core:kiter-sniper）、装甲车 ×1（core:chaser）
 *
 * ══════════════════════════════════════════════════════════════
 * 事件
 * ══════════════════════════════════════════════════════════════
 *
 *   · intro（第 1 手）：点亮东岸经济区（**有限 3 手**，不写负数——用户 2026-12-15 定）
 *     + 开场卡；
 *   · （没有单独的进账事件）经济区每回合产的金钱来自经济单位/经济建筑自身的产出；
 *     种植园主被清光 → 产出断掉（断粮）；
 *   · wave-1/2/3/4（第 8 / 14 / 20 / 26 手）：从北面（x=0~1）与东面（x=19）两路刷
 *     装甲车 + 机枪队（`core:chaser` / `core:kiter-sniper`）；
 *   · up4-seen / up4-wave（`cityEra(A) >= 4` + 自引用）：玩家升到蒸汽时代时东面再刷一波。
 *
 * ══════════════════════════════════════════════════════════════
 * 胜负
 * ══════════════════════════════════════════════════════════════
 *
 * `survive` 守到第 36 手（`untilTurn: 36` = 敌人 18 个回合）。城被打光 = 输（通用规则）。
 * 敌方无城（cityless）→ 兵打光即出局（但刷兵事件还在的时候不会提前判死）。
 *
 * ══════════════════════════════════════════════════════════════
 * 困难三星：先无星
 * ══════════════════════════════════════════════════════════════
 *
 * 先不写 `challenges`，等实机打出基线再补（数值不猜）。
 */

import type { LevelDef } from '../core/level.ts';

/**
 * 敌方攒到这个金币就赢（`gold` 目标）。
 *
 * 实测（B 开局 0 金、满编经济区每两推进账 122）：
 *   · 什么都不做 → 第 18 手攒到 1098 ≥ 1000 → **B 赢**；
 *   · 前 10 手内只打掉 1 个种植园主（每回合少 20）→ 第 20 手仍攒到 1100 → **B 赢**（来不及）；
 *   · 前 10 手内清掉 3 个种植园主 + 农业公司（进账只剩 14）→ 36 手到不了 1000 → **A 靠 survive 赢**。
 * 所以 1000 这条线 = 「前 10 手只打掉 1 个救不了；必须把经济区清到半死以上」。
 */
export const OVERFLOW_GOLD = 1000;

export const mainCh4HoldIron: LevelDef = {
  id: 'level:main-ch4-hold-iron',
  version: 1,
  name: '护住铁厂',
  brief: '城在河西，钱袋子在河东。守城，还是过河去断他的粮——两边都要人。',
  map: {
    id: 'levelmap:main-ch4-hold-iron',
    name: '护住铁厂',
    source: 'builtin',
    w: 20,
    h: 16,
    /*
     * 20×16。x=8 是整列河（~），y=10~12 是浅滩（s，陆军渡口）。
     * 西岸：我方城 2×2 左上角 (2,11)。
     * 东岸：敌方经济区 + 守军。
     */
    rows: [
      '........~...........', // 0
      '...ff...~......hhh..', // 1
      '...f....~........h..', // 2
      '....hhh.~...hhh.....', // 3
      '.....h..~....h......', // 4
      '........~.......ff..', // 5
      '.ff.....~.......f...', // 6
      '.f......~...........', // 7
      '........~...........', // 8
      '........~...........', // 9
      '........s...........', // 10 浅滩渡口
      '........s...........', // 11
      '........s...........', // 12
      '........~...........', // 13
      '........~.hhh.......', // 14
      '........~.hh........', // 15
    ],
    citiesA: [{ x: 2, y: 11 }],
    citiesB: [],
  },
  /* B 无城（cityless）→ 靠经济区供血；不升级（noUpgrade） */
  seats: { count: 2, ai: ['B'], noUpgrade: ['B'], cityless: ['B'] },
  /*
   * 开局金：A 200（够造一两个兵，不够立刻升级——和 3-2b 一个口径）；
   * **B = 0**（2026-12-15 用户定：清空，攒钱目标才有意义）。
   */
  setup: { startEra: 3, firstSide: 'A', gold: { A: 200, B: 0 } },
  deploy: {
    A: [
      /* 守军沿河西岸摆开（城 (2~3,11~12) 东侧） */
      { type: 'rifleman', x: 5, y: 11 },
      { type: 'rifleman', x: 5, y: 12 },
      { type: 'rifleman', x: 4, y: 10 },
      { type: 'mg', x: 4, y: 12 },
      { type: 'foreman', x: 5, y: 13 },
      { type: 'halberdier', x: 6, y: 11 },
      { type: 'halberdier', x: 6, y: 12 },
    ],
    B: [
      /* 经济区：两座经济建筑（move 0，不动）+ 三个经济单位（都挂 AI——无城席位的兵要配单兵 AI） */
      { type: 'agribusiness', x: 14, y: 9, aiProfile: 'core:marcher', aiAutonomy: 1 },
      { type: 'arsenal', x: 16, y: 11, aiProfile: 'core:marcher', aiAutonomy: 1 },
      { type: 'planter', x: 12, y: 10, aiProfile: 'core:marcher', aiAutonomy: 1 },
      { type: 'planter', x: 13, y: 12, aiProfile: 'core:marcher', aiAutonomy: 1 },
      { type: 'planter', x: 15, y: 13, aiProfile: 'core:marcher', aiAutonomy: 1 },
      /* 东岸守军：机枪队 ×2（远程，站射程边缘）+ 装甲车 ×1（移 5） */
      { type: 'mg', x: 12, y: 6, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
      { type: 'mg', x: 13, y: 6, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
      { type: 'armoredcar', x: 14, y: 5, aiProfile: 'core:chaser', aiAutonomy: 1 },
    ],
  },
  /*
   * 两条目标，**必须分 group**：
   *   · group 1：A 守到 36 手 → A 赢
   *   · group 2：B 攒到 OVERFLOW_GOLD → B 赢
   * 不写 group 时两条会被当成同一组「且」——要求同一个赢家，永远不成立
   * （实测：gold 单独能触发，和 survive 同组时 winner 一直是 null）。
   */
  goals: [
    { kind: 'survive', seat: 'A', untilTurn: 36, group: 1 },
    { kind: 'gold', seat: 'B', amount: OVERFLOW_GOLD, group: 2 },
  ],
  events: [
    {
      id: 'intro',
      when: { kind: 'turn', at: 1 },
      do: [
        /* 点亮东岸经济区（有限 3 手，不写负数——用户 2026-12-15 定） */
        { kind: 'reveal', zone: { x0: 10, y0: 4, x1: 19, y1: 15 }, turns: 3 },
        {
          kind: 'card',
          title: '护住铁厂',
          text:
            '「斥候」对岸那几个人在种地。他们没拿枪。\n' +
            '「队长」他们种的东西变成子弹，一颗颗打过来。城守好——过河的这条路，也守好。',
        },
      ],
    },
    /* 第 8 手：北面来一队装甲车 + 机枪队 */
    {
      id: 'wave-1',
      when: { kind: 'turn', at: 8 },
      do: [
        { kind: 'log', text: '北边有车灯。' },
        {
          kind: 'spawn',
          owner: 'B',
          units: [
            { type: 'armoredcar', x: 0, y: 2, aiProfile: 'core:chaser', aiAutonomy: 1 },
            { type: 'armoredcar', x: 0, y: 4, aiProfile: 'core:chaser', aiAutonomy: 1 },
            { type: 'mg', x: 0, y: 3, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
          ],
        },
      ],
    },
    /* 第 14 手：东面来一队 */
    {
      id: 'wave-2',
      when: { kind: 'turn', at: 14 },
      do: [
        { kind: 'log', text: '东边又有烟。' },
        {
          kind: 'spawn',
          owner: 'B',
          units: [
            { type: 'armoredcar', x: 19, y: 7, aiProfile: 'core:chaser', aiAutonomy: 1 },
            { type: 'armoredcar', x: 19, y: 9, aiProfile: 'core:chaser', aiAutonomy: 1 },
            { type: 'mg', x: 19, y: 8, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
            { type: 'mg', x: 19, y: 10, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
          ],
        },
      ],
    },
    /* 第 20 手：两路一起压 */
    {
      id: 'wave-3',
      when: { kind: 'turn', at: 20 },
      do: [
        { kind: 'log', text: '两路人马一起压上来了。' },
        {
          kind: 'spawn',
          owner: 'B',
          units: [
            { type: 'armoredcar', x: 0, y: 6, aiProfile: 'core:chaser', aiAutonomy: 1 },
            { type: 'mg', x: 0, y: 7, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
            { type: 'armoredcar', x: 19, y: 12, aiProfile: 'core:chaser', aiAutonomy: 1 },
          ],
        },
      ],
    },
    /* 第 26 手：最后一波 */
    {
      id: 'wave-4',
      when: { kind: 'turn', at: 26 },
      do: [
        { kind: 'log', text: '他们把所有能动的都派出来了。' },
        {
          kind: 'spawn',
          owner: 'B',
          units: [
            { type: 'armoredcar', x: 0, y: 10, aiProfile: 'core:chaser', aiAutonomy: 1 },
            { type: 'armoredcar', x: 19, y: 3, aiProfile: 'core:chaser', aiAutonomy: 1 },
            { type: 'mg', x: 19, y: 4, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
          ],
        },
      ],
    },
    /*
     * 升级刷兵（照 3-3 的模板：记号事件 + 自引用）：
     * 玩家升到蒸汽（cityEra(A)>=4）→ 东面再刷一波。
     */
    {
      id: 'up4-seen',
      when: { kind: 'cityEra', seat: 'A', value: 4 },
      do: [{ kind: 'log', text: '时代的门槛跨过去了。对面也看得见。' }],
    },
    {
      id: 'up4-wave',
      repeat: true,
      when: {
        all: [
          { kind: 'cityEra', seat: 'A', value: 4 },
          {
            not: {
              all: [
                { kind: 'fired', id: 'up4-seen' },
                { kind: 'fired', id: 'up4-wave', times: 1 },
              ],
            },
          },
        ],
      },
      do: [
        { kind: 'log', text: '他们看见我们升了。东面来了车。' },
        {
          kind: 'spawn',
          owner: 'B',
          units: [
            { type: 'armoredcar', x: 19, y: 8, aiProfile: 'core:chaser', aiAutonomy: 1 },
            { type: 'mg', x: 19, y: 9, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
          ],
        },
      ],
    },
  ],
};
