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
 *   · 敌方开局金币**清空**（`setup.gold: { A: 400, B: 0 }`）；
 *   · `gold` 目标：B 手上金币到 `OVERFLOW_GOLD` = **1000** → 判 **B** 赢；
 *   · 经济区满编时每回合（一个 B 回合 = 两推）进账 **134**（放水后临水 +3：农业公司 51 +
 *     兵工厂 14 + 3 个种植园主各 23；实测 134）；
 *   · 用户定的口径是「**玩家来不及救**」：**前 10 手（turn ≤ 10）只打掉 1 个经济单位
 *     不够**——实测（空过 B、只靠规则结算）：
 *       - 什么都不做 → 第 16 手 B 攒到 1072 ≥ 1000 判赢；
 *       - 前 10 手内打掉 1 个种植园主 → 每回合少 23（134→111），第 18 手仍攒到 1091 判赢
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
 *     种植园主 (12,10)(13,12)(15,13)；东岸北面还有机枪队 ×2 + 装甲车 ×1 守着；
 *   **经济单位四周放水**（y=8~14 的 `~`）：2026-12-15 用户报「经济单位会自己往河边跑
 *     （河边产量大），变成送死了」——把每个经济单位四邻的可走格改成水，它们就成了
 *     四邻是水的小岛：走不出去（move 2 也挪不动），又照样吃河岸贸易 +3 金；
 *   **三个要塞护着经济区**（F1 (10,10) 渡口入口、F2 (14,6) 北、F3 (13,14) 南）——用户
 *     「放个几个要塞保护一下敌方经济单位」；要塞 autoAttack 射程 4。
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
 *     机枪队 ×2（core:kiter-sniper）、装甲车 ×1（core:chaser）、**要塞 ×3**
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
 *   · **刷兵点亮的规则**（2026-12-15 用户定）：「河对面是敌人的领地，刷兵不用告诉玩家（直接刷）；
 *     河这边在玩家心理层面是玩家的领地，所以刷兵需要点亮一回合告诉玩家，不然玩家会觉得被耍了。」
 *     → 刷在**西岸（x<8，玩家领地）**的波次带 `reveal` turns: 1（覆盖这一手和下一手，一个完整轮次）：
 *       wave-1（北 x=0）、wave-3（北 x=0）、wave-4（北 x=0）；
 *     → 刷在**东岸（x>8，敌方领地）**的（wave-2 的 x=19、wave-3/4 的 x=19）和**河面**（铁甲舰 x=8）
 *       直接刷、不点亮；
 *   · up4-seen / up4-wave（`cityEra(A) >= 4` + 自引用）：玩家升到蒸汽时代时——
 *       - **西岸（玩家领地，往北挪到 x=0~1, y=0~3）**：4 装甲车 + 4 步枪兵（之前贴城市边，用户改北）；
 *       - **东岸（x=19, y=6~13）**：4 装甲车 + 4 步枪兵；
 *       - **河面**：两条铁甲舰（时代 4 的船，x=8 的 y=0 / y=15）；
 *       - **全部点亮 1 回合**（reveal turns: 1）。
 *     2026-12-15 用户：「升级刷兵可以刷一些时代 4 的船，这样压力大一些。」「(后来) 西边往北挪，
 *     河西/河东都改成 4 装甲车 + 4 步枪兵。」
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
 * 实测（B 开局 0 金；经济单位放水后**临水 +3**，满编每两推进账 **134**：
 * 农业公司 51 + 兵工厂 14 + 3 个种植园主各 23）：
 *   · 什么都不做 → 第 16 手攒到 1072 ≥ 1000 → **B 赢**；
 *   · 前 10 手内只打掉 1 个种植园主 → 第 18 手仍攒到 1091 → **B 赢**（来不及）；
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
      '........~.....~.....', // 8
      '........~...~~.~....', // 9
      '........=..~.~~.....', // 10 地形桥（原浅滩 `s` 改成桥 `=`）：陆军能过、水军不能穿
      '........=...~~......', // 11
      '........=...~.~~....', // 12
      '........~....~~.~...', // 13
      '........~.hhh..~....', // 14
      '........~.hh........', // 15
    ],
    citiesA: [{ x: 2, y: 11 }],
    citiesB: [],
  },
  /* B 无城（cityless）→ 靠经济区供血；不升级（noUpgrade） */
  seats: { count: 2, ai: ['B'], noUpgrade: ['B'], cityless: ['B'] },
  /*
   * 开局金：A **400**（2026-12-15 用户：200→300→400，「这关还是有些难度」）；
   * **B = 0**（用户：清空，攒钱目标才有意义）。
   */
  setup: { startEra: 3, firstSide: 'A', gold: { A: 400, B: 0 } },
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
      /*
       * 送玩家一座要塞（2026-12-15 用户：「给玩家送一个要塞放在靠近城市的那团森林里面」）。
       * 城 (2,11) 北面那团森林是 (1,6)(2,6)(1,7)；要塞放 (2,6)（森林正中、正对城上方）。
       * 要塞是 autoAttack 建筑（射程 4），谁从北面压过来都会挨打。
       */
      { type: 'fortress', x: 2, y: 6 },
      /*
       * 2026-12-15 用户：「给玩家开局送 2 个装甲车和 2 个牧民」。
       * 装甲车（core:chaser，移 5）放在城东空地、牧民（era1 经济单位，移 3）放在城北平原。
       */
      { type: 'armoredcar', x: 6, y: 8, aiProfile: 'core:chaser', aiAutonomy: 1 },
      { type: 'armoredcar', x: 7, y: 9, aiProfile: 'core:chaser', aiAutonomy: 1 },
      { type: 'herder', x: 3, y: 7 },
      { type: 'herder', x: 4, y: 7 },
    ],
    B: [
      /*
       * 经济区：两座经济建筑（move 0，不动）+ 三个经济单位（都挂 AI——无城席位的兵要配单兵 AI）。
       * 2026-12-15 用户报「经济单位会自己往河边跑（河边 +3 金）、变成送死」：
       * → 把每个经济单位四周的可走格**放水**（它们站在四邻是水的小岛上）：
       *   ① 走不出去（四邻水，move 2 也挪不动）；
       *   ② 四邻都是水 → 照样吃河岸贸易 +3（实测 planter 23、农业公司 51）。
       * 改的是 `map.rows`（见上面 y=8~14 的 `~`）。兵工厂本身 move 0，不用放水。
       */
      { type: 'agribusiness', x: 14, y: 9, aiProfile: 'core:marcher', aiAutonomy: 1 },
      { type: 'arsenal', x: 16, y: 11, aiProfile: 'core:marcher', aiAutonomy: 1 },
      { type: 'planter', x: 12, y: 10, aiProfile: 'core:marcher', aiAutonomy: 1 },
      { type: 'planter', x: 13, y: 12, aiProfile: 'core:marcher', aiAutonomy: 1 },
      { type: 'planter', x: 15, y: 13, aiProfile: 'core:marcher', aiAutonomy: 1 },
      /*
       * 三个**要塞**护着经济区（2026-12-15 用户：「放个几个要塞保护一下敌方经济单位」）：
       * 要塞是 `autoAttack` 建筑（反应射击、射程 4），谁踏进射程就挨打。
       *   · F1 (10,10)：渡口东岸入口，盯着 x=9 这一列；
       *   · F2 (14,6)：北侧，护农业公司 (14,9)；
       *   · F3 (13,14)：南侧，护两个种植园主 (13,12)(15,13)。
       * 射程内覆盖：F1→(12,10)；F2→(14,9)；F3→(13,12)(15,13)。
       */
      { type: 'fortress', x: 10, y: 10 },
      { type: 'fortress', x: 14, y: 6 },
      { type: 'fortress', x: 13, y: 14 },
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
    {
      kind: 'gold',
      seat: 'B',
      amount: OVERFLOW_GOLD,
      group: 2,
      /*
       * 目标提醒（2026-12-15 用户）：「敌方快收集满金币的时候玩家难以察觉」→ 顶栏目标
       * 高亮闪烁。阈值 700（= 1000 的 70%）：无击杀时 turn 13 的 804 起开始闪，
       * turn 15 938，turn 16 判赢 —— 给玩家 2~3 手反应时间。
       */
      alertWhen: { kind: 'gold', seat: 'B', op: '>=', value: 700 },
    },
  ],
  /*
   * 困难三星（2026-12-15 草稿，数值待实机校准）：
   *   ① 城池不失：全程一座城都不能丢（守城关的基本功）；
   *   ② 涉水而过：把地图上的桥都冲成浅流（架不了桥、也没有桥可守）——"守桥"这条捷径堵死；
   *   ③ 产能过热：造完某兵种后它 2 倍贵，过几个回合才回落——逼你错峰买兵。
   */
  challenges: [
    {
      id: 'holdiron-wall',
      title: '城池不失',
      desc: '守住全部我方城池，全程没有城池沦陷',
      check: { kind: 'noCityLost' },
    },
    {
      id: 'holdiron-river',
      title: '涉水而过',
      desc: '开局所有桥都被水淹成浅流——没有桥可守，只能蹚水过河',
      modifier: { bridgeToShallow: true },
      check: { kind: 'clearWithModifier' },
    },
    {
      id: 'holdiron-overheat',
      title: '产能过热',
      desc: '同一兵种造出一次后立刻贵一倍，过几回合才回落',
      modifier: { productionOverheat: true },
      check: { kind: 'clearWithModifier' },
    },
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
            '「队长」他们种的东西变成子弹。城守好——过河的路，也守好。\n' +
            '「哨兵」还有——一升蒸汽时代，他们就知道我们来了：河两岸会涌出很多很多敌人。\n' +
            '「队长」或许存在一种偷渡的方法。',
        },
      ],
    },
    /*
     * 第 8 手：北面来一队装甲车 + 机枪队。
     * 刷在 **x=0（西岸=玩家这边领地）**：2026-12-15 用户定「河这边在玩家心理层面是
     * 玩家的领地，所以刷兵需要点亮一回合告诉玩家」→ `reveal` turns: 1（= 这一手和
     * 下一手都看得见，一个完整轮次）。
     */
    {
      id: 'wave-1',
      when: { kind: 'turn', at: 8 },
      do: [
        { kind: 'log', text: '北边有车灯。' },
        { kind: 'reveal', zone: { x0: 0, y0: 1, x1: 2, y1: 5 }, turns: 1 },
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
    /*
     * 第 20 手：两路一起压。西岸 (0,5)(1,5)（**要塞 (2,6) 的北边**，不贴城）是玩家领地 → 点亮一回合；
     * 东岸 (19,12) 是敌方领地 → 直接刷、不点亮（2026-12-15 用户口径）。
     * 2026-12-15 二次（用户）：「西边刷兵事件都检查一下，不要直接刷在城市附近，
     * 往北边挪到那个玩家开局要塞的北边」→ 原 (0,6)(0,7) 挪到 (0,5)(1,5)。
     */
    {
      id: 'wave-3',
      when: { kind: 'turn', at: 20 },
      do: [
        { kind: 'log', text: '两路人马一起压上来了。' },
        { kind: 'reveal', zone: { x0: 0, y0: 0, x1: 3, y1: 6 }, turns: 1 },
        {
          kind: 'spawn',
          owner: 'B',
          units: [
            { type: 'armoredcar', x: 0, y: 5, aiProfile: 'core:chaser', aiAutonomy: 1 },
            { type: 'mg', x: 1, y: 5, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
            { type: 'armoredcar', x: 19, y: 12, aiProfile: 'core:chaser', aiAutonomy: 1 },
          ],
        },
      ],
    },
    /*
     * 第 26 手：最后一波。西岸 (3,5)（**要塞 (2,6) 的北边**）是玩家领地 → 点亮一回合；
     * 东岸 (19,3)(19,4) 是敌方领地 → 直接刷、不点亮。
     * 原 (0,10) 贴城，挪到 (3,5)。
     */
    {
      id: 'wave-4',
      when: { kind: 'turn', at: 26 },
      do: [
        { kind: 'log', text: '他们把所有能动的都派出来了。' },
        { kind: 'reveal', zone: { x0: 0, y0: 0, x1: 4, y1: 6 }, turns: 1 },
        {
          kind: 'spawn',
          owner: 'B',
          units: [
            { type: 'armoredcar', x: 3, y: 5, aiProfile: 'core:chaser', aiAutonomy: 1 },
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
        { kind: 'log', text: '他们看见我们升了。东面来了车，河面开来两条铁甲舰。' },
        /*
         * 2026-12-15 用户：「升级刷出来的兵增多，不仅东边刷，河西边也刷，这些刷出来的兵
         * 都点亮 1 回合给玩家压迫感。」
         * 2026-12-15 二次（用户）：「西边的升级刷兵直接刷城市边上了，这样不好，往北边挪，
         * 并且这几个升级刷在河西边的兵改成 4 个装甲车和 4 个步枪兵，升级刷在河东边的兵
         * 也改成这个。」
         * → 西岸（x=0~2, y=0~3 北边）4 装甲车 + 4 步枪兵；
         *    东岸（x=19, y=6~13）4 装甲车 + 4 步枪兵；
         *    河面 2 条铁甲舰（x=8 的 y=0 / y=15）；
         *    **全部点亮 1 回合**（turns: 1）。
         */
        { kind: 'reveal', zone: { x0: 0, y0: 0, x1: 3, y1: 15 }, turns: 1 },
        { kind: 'reveal', zone: { x0: 17, y0: 0, x1: 19, y1: 15 }, turns: 1 },
        { kind: 'reveal', zone: { x0: 7, y0: 0, x1: 9, y1: 15 }, turns: 1 },
        {
          kind: 'spawn',
          owner: 'B',
          units: [
            /* 东岸（x=19，敌方领地）：4 装甲车 + 4 步枪兵 */
            { type: 'armoredcar', x: 19, y: 6, aiProfile: 'core:chaser', aiAutonomy: 1 },
            { type: 'armoredcar', x: 19, y: 8, aiProfile: 'core:chaser', aiAutonomy: 1 },
            { type: 'armoredcar', x: 19, y: 10, aiProfile: 'core:chaser', aiAutonomy: 1 },
            { type: 'armoredcar', x: 19, y: 12, aiProfile: 'core:chaser', aiAutonomy: 1 },
            { type: 'rifleman', x: 19, y: 7, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
            { type: 'rifleman', x: 19, y: 9, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
            { type: 'rifleman', x: 19, y: 11, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
            { type: 'rifleman', x: 19, y: 13, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
            /* 西岸（x=0~2，玩家领地，往北挪到 y=0~3）：4 装甲车 + 4 步枪兵 */
            { type: 'armoredcar', x: 0, y: 0, aiProfile: 'core:chaser', aiAutonomy: 1 },
            { type: 'armoredcar', x: 0, y: 2, aiProfile: 'core:chaser', aiAutonomy: 1 },
            { type: 'armoredcar', x: 1, y: 0, aiProfile: 'core:chaser', aiAutonomy: 1 },
            { type: 'armoredcar', x: 1, y: 2, aiProfile: 'core:chaser', aiAutonomy: 1 },
            { type: 'rifleman', x: 0, y: 1, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
            { type: 'rifleman', x: 0, y: 3, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
            { type: 'rifleman', x: 1, y: 1, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
            { type: 'rifleman', x: 1, y: 3, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
            /* 河面（x=8） */
            { type: 'ironclad', x: 8, y: 0, aiProfile: 'core:kiter', aiAutonomy: 1 },
            { type: 'ironclad', x: 8, y: 15, aiProfile: 'core:kiter', aiAutonomy: 1 },
          ],
        },
      ],
    },
  ],
};
