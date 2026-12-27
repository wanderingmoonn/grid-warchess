/**
 * 主线第 3 章「火器」第 4 关「追」（2026-12-08）。
 *
 * ══════════════════════════════════════════════════════════════
 * 这一关的题：**你要同时做两件事，而它们互相冲突。**
 * ══════════════════════════════════════════════════════════════
 *
 *   · **追**：前面那个人发现你了，他要跑。跑掉就再没机会。
 *   · **守**：你的兵全追出去，城外那几座炮台和守军就会把你剩下的部队吃掉。
 *
 * 而且 **拖不得**：每过几手，他就叫一波援军，越拖越打不完。
 *
 * ── 难点是"取舍"，不是"数值厚" ──────────────────────────────────
 *
 * 用户 2026-12-08 定的难度判断标准（原话）：
 *   「设计关卡时 ai 能通过说明对于人类来说很简单，要难就不能看 ai 算法。」
 *
 * 所以这一关**不是**靠"敌人血厚、兵多"来变难——那种难只是拖时间。
 * 这一关的难在于：
 *
 *   ① **目标会移动**。你要杀的东西不会站在原地等你，它在跑。
 *   ② **退路不止一条**。它往三个方向都可能跑，你没法提前全堵。
 *   ③ **时间在流失**。锚点是"每 3 手一波援军"，不是"敌人有多少血"。
 *   ④ **最后一击要在火力里完成**。守军和炮台都在城周围，
 *      你把它逼回城附近的时候，正好是它火力最密的地方。
 *
 * 这四条里**任何一条单独拿出来都不难**，叠在一起才逼出决策：
 * 谁去追、谁留下、先打哪边、什么时候放弃。
 *
 * ══════════════════════════════════════════════════════════════
 * 结构
 * ══════════════════════════════════════════════════════════════
 *
 *      西北退路                东北退路
 *         fff                    fff
 *          ╲                      ╱
 *           ╲      ┌────┐      ╱
 *            ╲     │ 城 │     ╱        ← 头目从城里出来
 *             ╲    └────┘    ╱
 *              ╲            ╱
 *       我方 ─────────────── 东南退路
 *
 * - **我方（西南）**：有城、有钱、能补兵。这是这一关和 3-2a 最大的不同——
 *   你不是一次性部队，**你有产线**，可以边打边补。但那要花手数。
 * - **敌方**：一座城（正中）+ 头目 + 守军 + 三座炮台。
 *
 * ── 为什么我方有城 ──────────────────────────────────────────────
 *
 * 规划文档里 3-4 写的是"无城、纯部队攻坚"。这里改成**有城**，理由：
 *   1. 无城 = 兵打光就没了，玩法变成"一波流"，没有取舍；
 *   2. 有城才有"补兵要花几手 → 那几手头目就跑了"这个矛盾；
 *   3. 3-3 刚教了"占领要花钱重建"，这一关顺势用上。
 *
 * ══════════════════════════════════════════════════════════════
 * 赢法：斩首
 * ══════════════════════════════════════════════════════════════
 *
 * `assassinate` + `onlyGoals`。
 *
 * **必须两个一起写**：
 *   · `assassinate` 判的是"场上没有这个兵种的兵"；
 *   · 不写 `onlyGoals` 的话，占了他的城 / 把他兵打光都会先判你赢，
 *     斩首目标形同虚设（2-4 那关的注释里记着这个坑）。
 */

import type { LevelDef } from '../core/level.ts';

export const mainCh3Chase: LevelDef = {
  id: 'level:main-ch3-chase',
  version: 1,
  name: '追',
  brief: '前面那个人带着东西往边境去。他比我们快。拦不住他，这东西就再也追不回来了。',
  map: {
    id: 'levelmap:main-ch3-chase',
    name: '追',
    source: 'builtin',
    w: 32,
    h: 19,
    /*
     * ── 地图 32×19：**南北奇数行，正中一条中线** ─────────────────
     *
     * 用户原话（2026-12-08 第五轮）：「还是不对称，因为南北格子数是偶数，
     * 想要让头目在中间不可能实现，把地图南北搞成奇数。」
     *
     * **18 行 → 19 行**。偶数行没有正中那一行（中间落在 y=8.5），
     * 所以头目无论放 8 还是 9 都是偏的。19 行才有真正的中线 **y=9**。
     *
     *      y=0~1    ·
     *      y=2      ^^^^^^^  ^^^^^^^  ^^^^^^^   ← 北山脉（7+7+7 格，居中）
     *      y=3~15   ·                          ← 中线 y=9 在这里
     *      y=16     ^^^^^^^  ^^^^^^^  ^^^^^^^   ← 南山脉（和北边完全一样）
     *      y=17~18  ·
     *
     * 山脉本身：**三段各 7 格**，段间空 3 格，左右各留 2 格 —— 上下左右全对称。
     * 缺口在 x=9~11 / 19~21 / 29~31，**也是刷兵的口子**。
     *
     * ── 为什么对称很重要 ──────────────────────────────────────────
     *
     * 这是"卡走位"的前提：头目在正中，他才**必须选往北还是往南绕**。
     * 一旦偏了，总有一边天然更顺，那条路就成了唯一解，选择就没了。
     */
    rows: [
      '................................',
      '................................',
      '..^^^^^^^...^^^^^^^...^^^^^^^...',
      '................................',
      '................................',
      '................................',
      '................................',
      '................................',
      '................................',
      '................................',
      '................................',
      '................................',
      '................................',
      '................................',
      '................................',
      '................................',
      '..^^^^^^^...^^^^^^^...^^^^^^^...',
      '................................',
      '................................',
    ],
    /* 我方城在西南（占 (1,14)~(2,15)） */
    citiesA: [],
    /* 敌城在正中（占 (9,8)~(10,9)） */
    citiesB: [],
  },
  seats: { count: 2, ai: ['B'] },
  /*
   * 开局：时代 3，我方 260 金。
   *
   * **260 是算过的**：最便宜的兵 90（戟兵），最贵的 150（骠骑）。
   * 给 260 你**第一手只能补两个兵**——补哪两个，就是这一关第一个决策。
   * 给多了（400）可以随便补，给少了（150）只能补一个，都失去意义。
   */
  setup: { startEra: 3, firstSide: 'A', gold: { A: 260 } },
  /*
   * ── 头目：会跑的人 ──────────────────────────────────────────────
   *
   * 用户 2026-12-08 要求「难一点」。这个兵种就是难度的一半：
   * **他移 4，和你最快的兵（骠骑移 4）一样快**——你追不上，只能围。
   */
  units: {
    fugitive: {
      id: 'fugitive',
      name: '信使',
      /*
       * 借骠骑兵的棋盘模型：他是**骑马的传令兵**，不是怪物。
       * 主线里要一直保持"这些人都是人"的口径。
       */
      artId: 'hussar',
      short: '信',
      era: 3,
      category: 'combat',
      /* 不可建造：钱数只是占位 */
      cost: 150,
      /*
       * ── 数值：用户 2026-12-08 第四次定的口径 ───────────────────────
       *
       * 用户原话：「护甲再提高，让一个火枪兵打站着不动的头目需要的时间
       * 等于头目跑到东边地图边缘的时间，不用照顾其他兵种。」
       *
       * ── 这条规则怎么换算 ──────────────────────────────────────────
       *
       *   头目 x=14，东边界 x=30，移 3  →  **6 回合**到边界
       *   火枪每回合 1 发              →  **要 6 下打死**
       *
       * 火枪攻 25、有破甲（无视一半护甲），所以：
       *   伤害 = 25 - 甲/2
       * 要让 6 下打死，同时**甲尽量高**（别人打不动）：
       *
       * | 甲 | 火枪 | 血 | 臼炮要几发 | 骠骑要几发 |
       * |---|---|---|---|---|
       * | 16 | 17 | 94 | 7 | 10 |
       * | **24** | **13** | **72** | **12** | **36** |
       * | 32 | 9 | 50 | 50 | 50 |
       *
       * **取甲 24 / 血 72**：火枪正好 6 下，
       * 臼炮要 12 发（打不动，只能清援军），
       * **骠骑要 36 发（彻底打不动，只能堵路）**。
       *
       * 甲再高（32）血量就只剩 50，被溅射一碰就碎，反而更容易死。
       *
       * ── 用户明确说的：不用照顾其他兵种 ──────────────────────────
       *
       * 所以甲 24 不需要再平衡"别人打起来舒不舒服"——
       * 这一关的设计就是**只有火枪能造成有效伤害**。
       */
      move: 3,
      atk: 24,
      armor: 24,
      maxHp: 60,
      range: 2,
      burst: 2,
      vision: 6,
      summonedOnly: true,
      /*
       * ⚠️ **`core:flee-east`，不是 `core:flee` 也不是 `core:kiter`**
       *
       * 三个都试过，只有第三个成立：
       *
       * | profile | 行为 | 结果 |
       * |---|---|---|
       * | `core:kiter` | 保持射程边缘打架 | **朝玩家跑过来**（它是要打架的） |
       * | `core:flee` | 往"离最近敌人最远"的方向跑 | 玩家从东边压，他就掉头往西，**带着你跑圈** |
       * | **`core:flee-east`** | **永远往东** | 玩家能预判，**可以跑到他前面堵** |
       *
       * `core:flee-east` 一件事全包了：**射程内有人先打（优先打最东边的），
       * 没人就往东跑**。用户原话：「优先攻击东边的敌人」——
       * 西边是追兵、东边才是挡路的，所以先清前面才走得通。
       *
       * 固定东边之后，"追"才成立：**你知道他要去哪，所以你能卡位**。
       * 用 `flee` 的话，他往哪跑取决于你在哪，堵路就变成了猜谜。
       */
      aiProfile: 'core:flee-east',
      aiAutonomy: 1,
    },
  },
  deploy: {
    /*
     * ══════════════════════════════════════════════════════════════
     * 我方：**一队骠骑 + 一队火枪 + 一门臼炮**（2026-12-08 用户定的编成）
     * ══════════════════════════════════════════════════════════════
     *
     * 用户原话：「让玩家有一队骠骑兵，骠骑兵速度比头目略快，
     * 可以跑到头目身后堵路。」
     *
     * | 兵 | 数量 | 干什么 |
     * |---|---|---|
     * | 骠骑兵（移 4） | **4** | **唯一能追上他的**。头目移 3，骠骑快 1 格 |
     * | 火枪兵（移 2） | 4 | 主力输出，但追不上，只能压上去 |
     * | 臼炮（移 2） | **1** | 打头目最快（5.5 下 vs 枪的 5.7 下） |
     *
     * **为什么骠骑要 4 个**：头目会往东跑，而且每回合有援军。
     * 一个骠骑去堵路会被援军吃掉，得有两三个轮着上。
     * 四个是"够用但不富裕"——你得决定留几个在后面挡援军。
     *
     * 没有城：这一关是纯部队追击，兵打完就没了。
     */
    A: [
      /*
       * ══════════════════════════════════════════════════════════
       * 编成：**骠骑 4（堵路） + 火枪 3（唯一输出） + 臼炮 4（清援军）**
       * ══════════════════════════════════════════════════════════
       *
       * 用户原话：「火枪减少到3个，炮增加到4个利用溅射清理刷出来的敌人。」
       *
       * 三个兵种的分工，见 `units.fugitive` 那张表：
       *   · **火枪 ×2** —— 唯一打得动头目的（5 下），必须送到位
       *   · **臼炮 ×4** —— 打头目要 8 下（太慢），但**溅射清援军**一打一片
       *   · **骠骑 ×4** —— 打头目要 10 下（打不死），**专门堵路**
       *
       * ── 位置是按距离算出来的（用户要求）────────────────────────
       *
       * 用户原话：「因为绕后需要额外多走2回合，所以开局距离还需要近一些，
       * 这个距离应该恰好让最前排的火枪手走完后够不到，并且骑兵再走2回合
       * 就能挡路了，开局敌方的戟兵可以适当卡骑兵的位置。」
       *
       * 换成数字（头目 x=14，移 3；骑兵移 4；火枪移 2、射程 4）：
       *
       * | 要求 | 换算 | 结果 |
       * |---|---|---|
       * | 火枪走完够不到 | `14 - 火枪x > 2 + 4` | 火枪 **x ≤ 7** |
       * | 骑兵 2 回合能挡路 | `骑兵x + 8 ≥ 14 + 6` | 骑兵 **x ≥ 12** |
       *
       * ── ⚠️ 骑兵为什么**不能**贴近头目（2026-12-08 实测改）─────────
       *
       * 第一版把骑兵放在 (12,7~11)（头目 x=14 的侧后方 2 格），
       * 结果**第 1 手骑兵就贴脸上去了**：距离 3，移 4 直接够到。
       * 然后每下 10 点伤害打了 8 下，**第 9 手头目被骑兵打死**——
       * 用户实机反馈的正是这个：「我打都是靠骑兵把头目干掉的」。
       *
       * 那"堵路"就变成了"围殴"，三个兵种的分工全废。
       *
       * 所以骑兵**摆在头目的北侧/南侧**（y=5~6 和 y=12~13，距他 7 格）：
       *   · 开局**打不到**（移 4 + 射程 1，够不到 7 格）；
       *   · 斜着插到挡路点 (20,9) 要 **4 回合** —— 这就是"绕后多走 2 回合"；
       *   · 头目跑到边界要 6 回合，**刚好来得及**。
       *
       * 骑兵的作用从此是**堵**，不是打：他 10 点伤害打 10 下也弄不死头目。
       */
      /* ── 骠骑：4 个，贴着头目（落后 2 格）────────────────────── */
      { type: 'hussar', x: 14, y: 7 },
      { type: 'hussar', x: 14, y: 8 },
      { type: 'hussar', x: 14, y: 10 },
      { type: 'hussar', x: 14, y: 11 },
      /*
       * ── 火枪：2 个，中线上下对称（2026-12-08 第五轮从 3 减到 2）──
       *
       * 用户原话：「减少一个火枪兵，南北对称放。」
       *
       * 放在 y=8 和 y=10，**关于 y=9 镜像**。
       * 走 2 格到 x=11，射程 4 够到 x=15；头目在 16 → **够不到**（差 1 格）。
       * 这 1 格就是要"追"的距离。
       */
      { type: 'musketeer', x: 9, y: 8 },
      { type: 'musketeer', x: 9, y: 10 },
      /*
       * ── 臼炮：4 个，最后排 ─────────────────────────────────────
       *
       * 移 2、射程 4 —— 和火枪一样够不到头目（x=3，走 2 格够到 9）。
       * 它们的作用不是打头目，是**用溅射清从缺口刷出来的援军**。
       * 摆在南北两侧，因为援军就从那两个方向来。
       */
      { type: 'mortar', x: 9, y: 6 },
      { type: 'mortar', x: 9, y: 7 },
      { type: 'mortar', x: 9, y: 11 },
      { type: 'mortar', x: 9, y: 12 },
      /*
       * ── 两个戟兵：守 1 号缺口（我方背后）────────────────────────
       *
       * 用户原话：「开局时最左边的南北缺口就各放2个敌方骠骑兵，
       * 我方各放一个戟兵对峙。」
       *
       * 1 号缺口在 x=0~1（地图最西边），而敌方骠骑从 y=0 / y=18 刷出。
       * 戟兵摆在**缺口内侧的 y=3 / y=15**，正好堵在他们往中间冲的路上。
       *
       * 这两个兵离主力（x=9~16）很远 —— 这是故意的：
       * **你一边往东追头目，一边背后有人压上来，必须分兵。**
       */
      { type: 'halberdier', x: 0, y: 3 },
      { type: 'halberdier', x: 0, y: 15 },
    ],
    /*
     * ══════════════════════════════════════════════════════════
     * 敌方
     * ══════════════════════════════════════════════════════════
     */
    B: [
      /*
       * ── 头目：x=14，一开局就看见我们了（视 6，骑兵在 12）→ 立刻往东跑 ──
       */
      { type: 'fugitive', x: 16, y: 9 },

      /*
       * ── 两个戟兵：卡在骑兵正前方（用户原话：「开局敌方的戟兵可以
       *    适当卡骑兵的位置」）────────────────────────────────────
       *
       * 摆在 (13,8) 和 (13,10)：骑兵想直冲东边，必须先绕开它们。
       * 挂 `core:chaser`（看见谁打谁），作用不是杀伤，是**挡路**。
       * 骑兵绕这一步，就是"绕后多走 2 回合"的来源。
       */
      /*
       * **普通模式没有这两个护卫**（2026-12-09 用户定）。
       *
       * 原来它们卡在信使两侧、专门挡骑兵路线。现在挪进困难要求「鞍前马后」：
       * 普通模式的信使只有自己跑，玩家能靠直线追击咬住；
       * 勾上之后两个戟兵回来，绕路那一步又出现了。
       *
       * 位置和 AI 原样保留在困难项里（`extraEnemyUnits`），不是另写一套。
       */

      /*
       * ── 1 号缺口外侧：南北各 2 个骠骑（开局就压上来的）───────────
       *
       * 用户原话：「开局时最左边的南北缺口就各放2个敌方骠骑兵，
       * 我方各放一个戟兵对峙。」
       *
       * 刷在缺口的**最外沿**（y=0 / y=18），他们要先穿过缺口
       * 才能进场 —— 玩家能看见一队骑兵从山梁缝里压下来。
       */
      { type: 'hussar', x: 0, y: 0, aiProfile: 'core:chaser', aiAutonomy: 1 },
      { type: 'hussar', x: 1, y: 0, aiProfile: 'core:chaser', aiAutonomy: 1 },
      { type: 'hussar', x: 0, y: 18, aiProfile: 'core:chaser', aiAutonomy: 1 },
      { type: 'hussar', x: 1, y: 18, aiProfile: 'core:chaser', aiAutonomy: 1 },
    ],
  },
  onlyGoals: true,
  /*
   * ── 困难要求（2026-12-09 用户定）────────────────────────────────
   *
   *   · 「金蝉脱壳」：信使开局再往东挪两格（(16,9) → (18,9)），追击距离更长。
   *   · 「鞍前马后」：把普通模式删掉的两个护卫戟兵加回来。
   *   · 第三星「精锐敌军」沿用自动兜底。
   *
   * 两条都在改"追得上追不上"这一件事：一个拉长起点，一个加路障。
   * 原第二星是"零损通关"、第一星是"速战速决"，都被替换掉了。
   */
  challenges: [
    {
      id: 'chase-slip',
      title: '金蝉脱壳',
      desc: '敌方信使初始距离更远',
      modifier: { shiftEnemyUnits: [{ type: 'fugitive', dx: 2 }] },
      check: { kind: 'clearWithModifier' },
    },
    {
      id: 'chase-guard',
      title: '鞍前马后',
      desc: '敌方信使获得护卫',
      modifier: {
        extraEnemyUnits: [
          { type: 'halberdier', x: 16, y: 8, aiProfile: 'core:chaser', aiAutonomy: 1 },
          { type: 'halberdier', x: 16, y: 10, aiProfile: 'core:chaser', aiAutonomy: 1 },
        ],
      },
      check: { kind: 'clearWithModifier' },
    },
    {
      id: 'chase-elite',
      title: '精锐敌军',
      desc: '敌军全员生命 +25%、攻击 +15%',
      modifier: { enemyHpPct: 25, enemyAtkPct: 15 },
      check: { kind: 'clearWithModifier' },
    },
  ],
  goals: [
    {
      kind: 'killTarget',
      seat: 'A',
      unitType: 'fugitive',
      label: '那个信使',
    },
  ],
  events: [
    {
      id: 'intro',
      when: { kind: 'turn', at: 1 },
      do: [
        /*
         * ── 把四个山口**整列点亮**（2026-12-08 用户要求）──────────────
         *
         * 用户原话：「把几个山口部分一直点亮，给玩家一些视觉压力。」
         *
         * 四个缺口在 x=0~1 / 9~11 / 19~21 / 29~31，是**整列贯通**的
         * （从 y=0 到底）。点亮整列的意思是：玩家开局就知道**这几条缝里
         * 会一直有人下来**，不用等他被从背后捅一下才反应过来。
         *
         * `turns: -1` = 永久亮着，不会被雾重新盖回去。
         */
        { kind: 'reveal', zone: { x0: 0, y0: 0, x1: 1, y1: 18 }, turns: -1 },
        { kind: 'reveal', zone: { x0: 9, y0: 0, x1: 11, y1: 18 }, turns: -1 },
        { kind: 'reveal', zone: { x0: 19, y0: 0, x1: 21, y1: 18 }, turns: -1 },
        { kind: 'reveal', zone: { x0: 29, y0: 0, x1: 31, y1: 18 }, turns: -1 },
        {
          kind: 'card',
          title: '追',
          text:
            '「斥候」前面有个背包袱的，一直往东走。看到我们就跑。\n' +
            '「队长」跑不快的。\n' +
            '「斥候」可东边那道口子一过，就到他们地界了。\n' +
            '「队长」骠骑先上，去他前头拦住。剩下的跟紧——那些山梁缝里会一直有人出来。',
        },
      ],
    },

    /*
     * ══════════════════════════════════════════════════════════════
     * **每回合从南北山脉的缺口刷兵**（2026-12-08 用户定的核心机制）
     * ══════════════════════════════════════════════════════════════
     *
     * 用户原话：「每回合从南北山脉之间的缺口刷出一队人，有时刷骠骑兵，
     * 有时刷火枪或者臼炮，玩家必须争分夺秒的去追，不仅要追还要卡走位，
     * 不然就会来不及杀死头目被敌军淹没。」
     *
     * ── 为什么用 `repeat: true` + `counts` 轮换，而不是随机 ────────
     *
     * 规则层**不许用随机**（回放要对得上）。所以"有时刷骠骑、有时刷火枪"
     * 用**按次序轮换**表达：第 1 波骠骑、第 2 波火枪、第 3 波臼炮、然后循环。
     * 玩家玩两把就能看出规律——**这是好事**：能预判才有"卡走位"的余地。
     *
     * ── 刷在哪 ────────────────────────────────────────────────────
     *
     * 南北山脉各有三个缺口：x=8~9、x=16~17、x=26~31（见地图）。
     * 每波同时刷**北缺口 + 南缺口**各一个，逼玩家两头分兵——
     * **只守一头就会被另一头抄后路**。
     *
     * 从**东边的缺口**开始（x=26~31 那一带的南北口），
     * 因为头目在东边，援军从他那头出来最自然。
     */
    /*
     * ══════════════════════════════════════════════════════════════
     * **每回合从缺口刷兵**（2026-12-08 用户要求"更狠"）
     * ══════════════════════════════════════════════════════════════
     *
     * 用户原话（第二轮）：「刷兵不够狠」。
     *
     * 第一版是"每 2 手一波、每波南北各 1 个"，实测太温和——
     * 玩家只要一路往前推，援军根本追不上。
     *
     * 现在改成：**从第 2 回合起，每一回合都刷**，而且**南北各刷 2 个**。
     * 一轮下来 4 个人，三四个回合就是十几个——
     * 这正是用户说的「来不及杀死头目被敌军淹没」。
     *
     * ── 轮换（四手一循环）──────────────────────────────────────────
     *
     * | 手 | 刷什么 |
     * |---|---|
     * | 2, 6, 10… | 骠骑×2 + 火枪×2 + 戟兵×2 |
     * | 3, 7, 11… | 火枪×2 + 戟兵×2 + 臼炮×2 |
     * | 4, 8, 12… | 臼炮×2 + 骠骑×2 + 火枪×2 |
     * | 5, 9, 13… | 骠骑×2 + 火枪×2 + 戟兵×2 |
     *
     * 南北两边的兵种**永远成对**，保持对称。
     */
    /*
     * ══════════════════════════════════════════════════════════════
     * **每回合从缺口刷兵**（2026-12-08 用户要求"更狠"）
     * ══════════════════════════════════════════════════════════════
     *
     * 用户原话（第二轮）：「刷兵不够狠」。
     *
     * 第一版是"每 2 手一波、每波南北各 1 个"，实测太温和——
     * 玩家一路往前推，援军根本追不上。
     *
     * 现在：**从第 2 手起，每一手都刷，南北各 2 个（一轮 4 个）**。
     * 十手下来就是四十几个 —— 这正是用户说的
     * 「来不及杀死头目被敌军淹没」。
     *
     * ── 为什么写 14 条而不是一条循环 ──────────────────────────────
     *
     * 事件引擎的 `fired` 计数只能判"触发过几次"，没有"每 4 手一次"的写法。
     * 而且**规则层不许用随机**（回放要对得上）。
     * 所以直接写死 14 条（第 2~15 手）—— 够打到任何正常结局。
     * 条数多，但每条只有 4 个单位，一眼能看出规律。
     *
     * ── 轮换（四手一循环）──────────────────────────────────────────
     *
     * | 手 | 刷什么 | 刷哪 |
     * |---|---|---|
     * | 2, 6, 10… | 骠骑×2 + 火枪×2 | 东缺口(x=18) + 最东(x=30) |
     * | 3, 7, 11… | 火枪×2 + 戟兵×2 | 中部(x=18) + 西门(x=9) |
     * | 4, 8, 12… | 臼炮×2 + 骠骑×2 | 最东(x=30) + 西门(x=9) |
     * | 5, 9, 13… | 戟兵×2 + 火枪×2 | 中部(x=18) + 西门(x=9) |
     *
     * **方位每次都换**，逼玩家不能只守一头。
     */
    /*
     * ══════════════════════════════════════════════════════════════
     * **每回合从山口刷兵**（2026-12-08 第四轮：更狠、从远处走上来）
     * ══════════════════════════════════════════════════════════════
     *
     * 用户原话：「刷兵还是不够狠，我都看不到刷出来的兵从山口走出来到我面前。」
     *
     * 上一版把援军直接刷在 x=9 / x=18 / x=30 的**半路上**，
     * 结果是"凭空出现在脸上"，看不到他们走过来。
     *
     * 现在改成**从南北山脉的缺口最外沿刷**（y=0 和 y=17），
     * 他们要先穿过缺口（y=2 / y=15 那两行山的缝）才能进场 ——
     * 玩家能看见一队人从山梁上下来、再往中间走。
     *
     * 缺口位置（山脉 7/7/7 三段，段间空 3 格）：x=9~11 / 19~21 / 29~31
     * 每波从**三个缺口各刷一对**（南北各一个），一手 6 个。
     *
     * 轮换：骠骑/火枪/戟兵 → 火枪/戟兵/臼炮 → 臼炮/骠骑/火枪 → 循环
     */
    /*
     * ══════════════════════════════════════════════════════════════
     * **刷兵节奏**（2026-12-08 第六轮，用户指定的循环）
     * ══════════════════════════════════════════════════════════════
     *
     * 用户原话：「把从左到右4对缺口标记为1-4号的话，第一次1-2号4处
     * 各刷2个骠骑兵，第二次2号各刷1火枪兵，第三次3号刷各刷1炮，然后循环。」
     *
     * 缺口位置（山脉 7/7/7 三段，段间空 3 格）：
     *
     * | 号 | x | 在哪 |
     * |---|---|---|
     * | 1号 | 0~1   | **我方背后**（最西边） |
     * | 2号 | 9~11  | 我方火枪/炮所在（x=9） |
     * | 3号 | 19~21 | 头目东侧 |
     * | 4号 | 29~31 | 东边界旁边（本次没用到） |
     *
     * ── 三手一循环 ──────────────────────────────────────────────
     *
     * | 手 | 刷什么 |
     * |---|---|
     * | 第 1 步 | **1号 + 2号，共 4 处，各 2 个骠骑** |
     * | 第 2 步 | **2号 南北各 1 个火枪** |
     * | 第 3 步 | **3号 南北各 1 个臼炮** |
     * | 然后回到第 1 步 |
     *
     * 第 3 手开始，每手一条，写死到第 20 手（够打到任何结局）。
     *
     * ── 为什么 1号在我方背后 ──────────────────────────────────────
     *
     * 1号是地图最西边，我方主力在 x=9~16。
     * 所以每轮第一步，**有一队骠骑从你背后压上来** ——
     * 你正往东追头目，回头一看家里来人了。这就是"被淹没"的压力。
     */
    /*
     * ══════════════════════════════════════════════════════════════
     * **刷兵节奏**（2026-12-08 第七轮：数量翻倍）
     * ══════════════════════════════════════════════════════════════
     *
     * 用户原话（本轮）：「敌人刷兵数量翻倍」。
     *
     * 缺口位置（山脉 7/7/7 三段，段间空 3 格）：
     *
     * | 号 | x | 在哪 |
     * |---|---|---|
     * | 1号 | 0~1   | **我方背后**（最西边） |
     * | 2号 | 9~11  | 我方火枪/炮所在（x=9） |
     * | 3号 | 19~21 | 头目东侧 |
     * | 4号 | 29~31 | 东边界旁边（本次没用到） |
     *
     * ── 三手一循环（数量已翻倍）──────────────────────────────────
     *
     * | 手 | 刷什么 | 数量 |
     * |---|---|---|
     * | 第 1 步 | 1号 + 2号，共 4 处 | **各 4 个骠骑 = 16 个** |
     * | 第 2 步 | 2号 南北 | **各 2 个火枪 = 4 个** |
     * | 第 3 步 | 3号 南北 | **各 2 个臼炮 = 4 个** |
     *
     * 第 3 手开始，每手一条，写死到第 20 手。
     *
     * ── 为什么往缺口内侧多铺一行 ──────────────────────────────────
     *
     * 缺口只有 2~3 格宽，一处要放 4 个放不下。
     * 所以第 2 行铺在 y=1 / y=17（缺口内侧一格），**还是从山口进场**，
     * 玩家照样看得见他们从山梁缝里压下来。
     *
     * 1 号在我方背后，每轮第一步都是 16 个骠骑从背后压上来。
     */
    /* 第 3 手：1号 + 2号 共 4 处，各刷 4 个骠骑（16 个） */
    {
      id: 'wave-3',
      when: { kind: 'turn', at: 3 },
      do: [
        { kind: 'log', text: '西、中两处南北山口涌出大批敌方骠骑，正在包抄后路。' },
        { kind: 'spawn', owner: 'B', units: [
        { type: 'hussar', x: 0, y: 0, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 1, y: 0, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 0, y: 1, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 1, y: 1, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 0, y: 18, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 1, y: 18, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 0, y: 17, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 1, y: 17, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 9, y: 0, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 10, y: 0, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 11, y: 0, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 9, y: 1, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 9, y: 18, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 10, y: 18, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 11, y: 18, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 9, y: 17, aiProfile: 'core:chaser', aiAutonomy: 1 },
        ] },
      ],
    },
    /* 第 4 手：2号 南北各刷 2 个火枪（4 个） */
    {
      id: 'wave-4',
      when: { kind: 'turn', at: 4 },
      do: [
        { kind: 'log', text: '中段南北山口出现敌方火枪援军。' },
        { kind: 'spawn', owner: 'B', units: [
        { type: 'musketeer', x: 9, y: 0, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        { type: 'musketeer', x: 10, y: 0, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        { type: 'musketeer', x: 9, y: 18, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        { type: 'musketeer', x: 10, y: 18, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        ] },
      ],
    },
    /* 第 5 手：3号 南北各刷 2 个炮（4 个） */
    {
      id: 'wave-5',
      when: { kind: 'turn', at: 5 },
      do: [
        { kind: 'log', text: '东段南北山口推进 4 门敌方臼炮。' },
        { kind: 'spawn', owner: 'B', units: [
        { type: 'mortar', x: 19, y: 0, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        { type: 'mortar', x: 20, y: 0, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        { type: 'mortar', x: 19, y: 18, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        { type: 'mortar', x: 20, y: 18, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        ] },
      ],
    },
    /* 第 6 手：1号 + 2号 共 4 处，各刷 4 个骠骑（16 个） */
    {
      id: 'wave-6',
      when: { kind: 'turn', at: 6 },
      do: [
        { kind: 'log', text: '西、中山口再现敌方骠骑增援。' },
        { kind: 'spawn', owner: 'B', units: [
        { type: 'hussar', x: 0, y: 0, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 1, y: 0, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 0, y: 1, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 1, y: 1, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 0, y: 18, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 1, y: 18, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 0, y: 17, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 1, y: 17, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 9, y: 0, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 10, y: 0, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 11, y: 0, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 9, y: 1, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 9, y: 18, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 10, y: 18, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 11, y: 18, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 9, y: 17, aiProfile: 'core:chaser', aiAutonomy: 1 },
        ] },
      ],
    },
    /* 第 7 手：2号 南北各刷 2 个火枪（4 个） */
    {
      id: 'wave-7',
      when: { kind: 'turn', at: 7 },
      do: [
        { kind: 'log', text: '中段山口增援：火枪队（4）。' },
        { kind: 'spawn', owner: 'B', units: [
        { type: 'musketeer', x: 9, y: 0, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        { type: 'musketeer', x: 10, y: 0, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        { type: 'musketeer', x: 9, y: 18, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        { type: 'musketeer', x: 10, y: 18, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        ] },
      ],
    },
    /* 第 8 手：3号 南北各刷 2 个炮（4 个） */
    {
      id: 'wave-8',
      when: { kind: 'turn', at: 8 },
      do: [
        { kind: 'log', text: '东段山口增援：臼炮队（4）。' },
        { kind: 'spawn', owner: 'B', units: [
        { type: 'mortar', x: 19, y: 0, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        { type: 'mortar', x: 20, y: 0, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        { type: 'mortar', x: 19, y: 18, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        { type: 'mortar', x: 20, y: 18, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        ] },
      ],
    },
    /* 第 9 手：1号 + 2号 共 4 处，各刷 4 个骠骑（16 个） */
    {
      id: 'wave-9',
      when: { kind: 'turn', at: 9 },
      do: [
        { kind: 'log', text: '西、中山口增援：骠骑（16）。' },
        { kind: 'spawn', owner: 'B', units: [
        { type: 'hussar', x: 0, y: 0, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 1, y: 0, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 0, y: 1, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 1, y: 1, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 0, y: 18, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 1, y: 18, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 0, y: 17, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 1, y: 17, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 9, y: 0, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 10, y: 0, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 11, y: 0, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 9, y: 1, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 9, y: 18, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 10, y: 18, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 11, y: 18, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 9, y: 17, aiProfile: 'core:chaser', aiAutonomy: 1 },
        ] },
      ],
    },
    /* 第 10 手：2号 南北各刷 2 个火枪（4 个） */
    {
      id: 'wave-10',
      when: { kind: 'turn', at: 10 },
      do: [
        { kind: 'log', text: '中段山口增援：火枪队（4）。' },
        { kind: 'spawn', owner: 'B', units: [
        { type: 'musketeer', x: 9, y: 0, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        { type: 'musketeer', x: 10, y: 0, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        { type: 'musketeer', x: 9, y: 18, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        { type: 'musketeer', x: 10, y: 18, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        ] },
      ],
    },
    /* 第 11 手：3号 南北各刷 2 个炮（4 个） */
    {
      id: 'wave-11',
      when: { kind: 'turn', at: 11 },
      do: [
        { kind: 'log', text: '东段山口增援：臼炮队（4）。' },
        { kind: 'spawn', owner: 'B', units: [
        { type: 'mortar', x: 19, y: 0, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        { type: 'mortar', x: 20, y: 0, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        { type: 'mortar', x: 19, y: 18, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        { type: 'mortar', x: 20, y: 18, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        ] },
      ],
    },
    /* 第 12 手：1号 + 2号 共 4 处，各刷 4 个骠骑（16 个） */
    {
      id: 'wave-12',
      when: { kind: 'turn', at: 12 },
      do: [
        { kind: 'log', text: '西、中山口增援：骠骑（16）。' },
        { kind: 'spawn', owner: 'B', units: [
        { type: 'hussar', x: 0, y: 0, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 1, y: 0, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 0, y: 1, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 1, y: 1, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 0, y: 18, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 1, y: 18, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 0, y: 17, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 1, y: 17, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 9, y: 0, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 10, y: 0, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 11, y: 0, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 9, y: 1, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 9, y: 18, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 10, y: 18, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 11, y: 18, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 9, y: 17, aiProfile: 'core:chaser', aiAutonomy: 1 },
        ] },
      ],
    },
    /* 第 13 手：2号 南北各刷 2 个火枪（4 个） */
    {
      id: 'wave-13',
      when: { kind: 'turn', at: 13 },
      do: [
        { kind: 'log', text: '中段山口增援：火枪队（4）。' },
        { kind: 'spawn', owner: 'B', units: [
        { type: 'musketeer', x: 9, y: 0, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        { type: 'musketeer', x: 10, y: 0, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        { type: 'musketeer', x: 9, y: 18, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        { type: 'musketeer', x: 10, y: 18, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        ] },
      ],
    },
    /* 第 14 手：3号 南北各刷 2 个炮（4 个） */
    {
      id: 'wave-14',
      when: { kind: 'turn', at: 14 },
      do: [
        { kind: 'log', text: '东段山口增援：臼炮队（4）。' },
        { kind: 'spawn', owner: 'B', units: [
        { type: 'mortar', x: 19, y: 0, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        { type: 'mortar', x: 20, y: 0, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        { type: 'mortar', x: 19, y: 18, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        { type: 'mortar', x: 20, y: 18, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        ] },
      ],
    },
    /* 第 15 手：1号 + 2号 共 4 处，各刷 4 个骠骑（16 个） */
    {
      id: 'wave-15',
      when: { kind: 'turn', at: 15 },
      do: [
        { kind: 'log', text: '西、中山口增援：骠骑（16）。' },
        { kind: 'spawn', owner: 'B', units: [
        { type: 'hussar', x: 0, y: 0, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 1, y: 0, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 0, y: 1, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 1, y: 1, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 0, y: 18, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 1, y: 18, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 0, y: 17, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 1, y: 17, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 9, y: 0, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 10, y: 0, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 11, y: 0, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 9, y: 1, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 9, y: 18, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 10, y: 18, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 11, y: 18, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 9, y: 17, aiProfile: 'core:chaser', aiAutonomy: 1 },
        ] },
      ],
    },
    /* 第 16 手：2号 南北各刷 2 个火枪（4 个） */
    {
      id: 'wave-16',
      when: { kind: 'turn', at: 16 },
      do: [
        { kind: 'log', text: '中段山口增援：火枪队（4）。' },
        { kind: 'spawn', owner: 'B', units: [
        { type: 'musketeer', x: 9, y: 0, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        { type: 'musketeer', x: 10, y: 0, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        { type: 'musketeer', x: 9, y: 18, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        { type: 'musketeer', x: 10, y: 18, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        ] },
      ],
    },
    /* 第 17 手：3号 南北各刷 2 个炮（4 个） */
    {
      id: 'wave-17',
      when: { kind: 'turn', at: 17 },
      do: [
        { kind: 'log', text: '东段山口增援：臼炮队（4）。' },
        { kind: 'spawn', owner: 'B', units: [
        { type: 'mortar', x: 19, y: 0, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        { type: 'mortar', x: 20, y: 0, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        { type: 'mortar', x: 19, y: 18, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        { type: 'mortar', x: 20, y: 18, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        ] },
      ],
    },
    /* 第 18 手：1号 + 2号 共 4 处，各刷 4 个骠骑（16 个） */
    {
      id: 'wave-18',
      when: { kind: 'turn', at: 18 },
      do: [
        { kind: 'log', text: '西、中山口增援：骠骑（16）。' },
        { kind: 'spawn', owner: 'B', units: [
        { type: 'hussar', x: 0, y: 0, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 1, y: 0, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 0, y: 1, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 1, y: 1, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 0, y: 18, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 1, y: 18, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 0, y: 17, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 1, y: 17, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 9, y: 0, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 10, y: 0, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 11, y: 0, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 9, y: 1, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 9, y: 18, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 10, y: 18, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 11, y: 18, aiProfile: 'core:chaser', aiAutonomy: 1 },
        { type: 'hussar', x: 9, y: 17, aiProfile: 'core:chaser', aiAutonomy: 1 },
        ] },
      ],
    },
    /* 第 19 手：2号 南北各刷 2 个火枪（4 个） */
    {
      id: 'wave-19',
      when: { kind: 'turn', at: 19 },
      do: [
        { kind: 'log', text: '中段山口增援：火枪队（4）。' },
        { kind: 'spawn', owner: 'B', units: [
        { type: 'musketeer', x: 9, y: 0, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        { type: 'musketeer', x: 10, y: 0, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        { type: 'musketeer', x: 9, y: 18, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        { type: 'musketeer', x: 10, y: 18, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        ] },
      ],
    },
    /* 第 20 手：3号 南北各刷 2 个炮（4 个） */
    {
      id: 'wave-20',
      when: { kind: 'turn', at: 20 },
      do: [
        { kind: 'log', text: '东段山口最后一波增援：臼炮队（4）。' },
        { kind: 'spawn', owner: 'B', units: [
        { type: 'mortar', x: 19, y: 0, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        { type: 'mortar', x: 20, y: 0, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        { type: 'mortar', x: 19, y: 18, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        { type: 'mortar', x: 20, y: 18, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
        ] },
      ],
    },

    /*
     * ══════════════════════════════════════════════════════════════
     * **他跑到东边界 = 你输了**
     * ══════════════════════════════════════════════════════════════
     *
     * 东边界最后两列（x=30~31）整片算"跑到他们地界了"。
     *
     * 为什么**必须**写这一条：`flee-east` 会一直往东走，
     * 走到边界就没得走了、原地等——不判输的话，
     * 玩家追不上也不输，**这一局永远结束不了**（3-4 上一版踩过）。
     */
    {
      id: 'escape',
      when: { kind: 'enter', zone: { x0: 30, y0: 0, x1: 31, y1: 17 }, owner: 'B' },
      do: [
        { kind: 'log', text: '他跑过那道口子了。追不回来了。' },
        { kind: 'win', seat: 'B' },
        {
          kind: 'card',
          title: '没追上',
          text:
            '「斥候」他进去了。\n' +
            '「队长」……回去报告吧。',
        },
      ],
    },
  ],
};
