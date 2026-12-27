/**
 * 主线第 2 章「铁器」第 2b 关「守住城门」（2026-12-06）。
 *
 * ── 这一关教什么 ────────────────────────────────────────────────
 *
 * **城不会自己赢：你得派兵出去打，光缩在城里会被围死。**
 *
 * 守城关最容易犯的错是"把兵都堆进城里等"。这一关的三波刷兵分别从三个方向来，
 * 如果玩家一直缩着，就会被三面夹击。正确的打法是**前出到城外的窄口上拦**。
 *
 * ── 和 2a 的分工 ────────────────────────────────────────────────
 *
 * 2a 是"你没有城，得自己想办法"；2b 是"你有城，但城不帮你打"。
 * 两条路都是"主动出手"，只是资源状况不同。
 *
 * ── 三波兵的时间点 ──────────────────────────────────────────────
 *
 * 第 3 / 9 / 15 次行动各一波，最后一波带**一个骑士**（铁器兵）——
 * 表达"他们抢到了更好的东西"。这一波会让玩家意识到"他们真的会越来越强"，
 * 哪怕他们自己不会升级。
 */

import type { LevelDef } from '../core/level.ts';

export const mainCh2Hold: LevelDef = {
  id: 'level:main-ch2-hold',
  version: 1,
  name: '守住城门',
  brief: '这座城刚拿回来，他们没走远。来回三波，守到他们死光。',
  map: {
    id: 'levelmap:main-ch2-hold',
    name: '守住城门',
    source: 'builtin',
    w: 12,
    h: 12,
    rows: [
      '..........w.',
      '............',
      '....h.......',
      '............',
      '............',
      '............',
      '.....~......',
      '............',
      '............',
      '............',
      '............',
      '............',
    ],
    citiesA: [{ x: 1, y: 9 }],
    citiesB: [],
  },
  seats: { count: 2, ai: ['B'] },
  setup: { startEra: 2, firstSide: 'A' },
  deploy: {
    /* 守军：两把长枪 + 两把长弓，开局都在城门里 */
    A: [
      { type: 'spearman', x: 3, y: 9 },
      { type: 'spearman', x: 3, y: 10 },
      { type: 'longbow', x: 4, y: 9 },
      { type: 'longbow', x: 4, y: 10 },
      /*
       * **两个农民在城外收钱**（2026-12-06 加的）。
       *
       * 加它们是为了让敌方的 `core:raider`（绕后偷经济）有真东西可偷：
       * 没有经济单位时它只能退化成普通冲锋，"绕后"这个角色就没了。
       *
       * 摆在城外的空旷处、离城 3~4 格：玩家要分出人来护，
       * 不护就掉一个农民的收入。这一关的收入来源不只是城，
       * 所以偷农民是有实际代价的——这正是守城关该有的"顾不过来的感觉"。
       */
      { type: 'farmer', x: 5, y: 11 },
      { type: 'farmer', x: 2, y: 7 },
    ],
    /*
     * 敌军开局这一波：**四个全接管**（2026-12-06 从"混合接管"改成全接管）。
     *
     * 原来是"两个冲门的 + 两个交给 AI"。改的理由：
     *
     * ① 用户定的规矩（2026-12-06）：**无城席位的兵不许发呆**，
     *    每个兵都要配 `aiProfile`。没配的那两个会站着不动，
     *    守城关里看着就像"敌人卡住了"。
     * ② 原来"留几个给 AI"顾虑的那条已知限制（被接管的兵对 AI 隐形、
     *    AI 会低估自己）**在这一关不成立**：这条限制说的是 AI 算
     *    "我有几个兵能守这里 / 要不要造兵"时会偏，而 **B 是无城席位、
     *    没有产线**，它不做那种判断。所以全接管没有副作用。
     *
     * 为什么冲门兵要接管：这一关原来"什么都不做也能过"（实测 40 手敌兵攒到 9 个、
     * 我方城一滴血没掉）。AI 在无城时会判断"战力不足"就不往前压，
     * 而调 `riskAversion` / `pressure` 对 v3 不灵（那两个旋钮是给通用对局准备的）。
     */
    B: [
      { type: 'militia', x: 9, y: 4, aiProfile: 'core:siege-runner', aiAutonomy: 1 },
      { type: 'militia', x: 10, y: 5, aiProfile: 'core:siege-runner', aiAutonomy: 1 },
      { type: 'militia', x: 9, y: 3, aiProfile: 'core:siege-runner', aiAutonomy: 1 },
      { type: 'militia', x: 10, y: 4, aiProfile: 'core:siege-runner', aiAutonomy: 1 },
    ],
  },
  /*
   * ── 困难要求（2026-12-09 用户定）────────────────────────────────
   *
   * 第二星「司农仰屋」：开局金币减半。原来是"精兵少损"（阵亡 ≤2）。
   *
   * 这一关是守城：金币 = 补员速度。减半之后"能不能撑住这一波"从战术问题
   * 变成预算问题，正好压在这一关的痛点上。
   */
  challenges: [
    {
      id: 'hold-wall',
      title: '城防稳固',
      desc: '守住开局城池，耐久全程不低于开局的一半。跌破后修复也不算达成',
      check: { kind: 'holdHalfWall' },
    },
    {
      id: 'hold-poor',
      title: '司农仰屋',
      desc: '开局金币减半',
      modifier: { playerGoldPct: 50 },
      check: { kind: 'clearWithModifier' },
    },
    {
      id: 'hold-iron',
      title: '铁壁强敌',
      desc: '敌军全员生命 +25%、攻击 +15%，且不升级时代获胜',
      modifier: { enemyHpPct: 25, enemyAtkPct: 15, forbidUpgrade: true },
      check: { kind: 'noUpgrade' },
    },
  ],
  events: [
    {
      id: 'intro',
      when: { kind: 'turn', at: 1 },
      do: [
        {
          kind: 'card',
          title: '守住城门',
          text: '这座城是你刚拿回来的。他们没走远，在外面等着。',
        },
      ],
    },
    /* 第二波：从上面来。多一个弓手，逼玩家出城迎 */
    {
      id: 'wave-2',
      when: { kind: 'turn', at: 6 },
      do: [
        { kind: 'card', title: '守住城门', text: '北边又来了一拨人。' },
        {
          kind: 'spawn',
          owner: 'B',
          units: [
            /*
             * 第二波：**三个冲门的 + 一个绕后偷经济的 + 两个交给 AI**。
             *
             * 绕后那个用 `core:raider`：它去找农民（这一关玩家有农民在城外
             * 收钱），逼玩家分出人来护。这就形成"正面要顶、后面也要顾"的压力。
             *
             * 冲门的从两个增加到三个（2026-12-06 实测之后调的）：
             * 两个冲门的还不够狠——玩家什么都不做也能守满 18 手、只掉 35 点血。
             * 那一关的目标是"不出去打就会被围死"，两个做不到。
             */
            /*
             * 出生点**拆成两个方向**（2026-12-06 实测之后改的）。
             *
             * 原来六个兵全从北边 (7~10, 0~3) 出生，于是它们在城前挤成一团、
             * 互相挡路——一整局只有两个兵真的走到城下，城血只掉了一半。
             * 拆成"北边 + 东北"之后，两条路各走各的，不堵。
             */
            { type: 'militia', x: 6, y: 0, aiProfile: 'core:siege-runner', aiAutonomy: 1 },
            { type: 'militia', x: 7, y: 0, aiProfile: 'core:siege-runner', aiAutonomy: 1 },
            { type: 'militia', x: 11, y: 5, aiProfile: 'core:siege-runner', aiAutonomy: 1 },
            { type: 'militia', x: 11, y: 6, aiProfile: 'core:raider', aiAutonomy: 1 },
            /*
             * 弓手用 `core:kiter`（保持射程边缘、被贴脸就退），不是 `chaser`：
             * 远程兵往前顶等于自杀。
             *
             * **原来这两个没写 `aiProfile`**（2026-12-06 补）：刷出来之后
             * 站着不动，玩家看到的是"后两波敌人不还手"。
             */
            { type: 'archer', x: 9, y: 0, aiProfile: 'core:kiter', aiAutonomy: 1 },
            { type: 'archer', x: 11, y: 4, aiProfile: 'core:kiter', aiAutonomy: 1 },
          ],
        },
      ],
    },
    /* 第三波：带一个骑士（铁器兵）——他们抢到了更好的东西 */
    {
      id: 'wave-3',
      when: { kind: 'turn', at: 11 },
      do: [
        { kind: 'card', title: '守住城门', text: '最后那拨人里，有个骑马的。他们捡到了铁。' },
        {
          kind: 'spawn',
          owner: 'B',
          units: [
            /*
             * 第三波（最后一波）：骑士 + 两个民兵冲门，一个绕后，一个交给 AI。
             *
             * 骑士交给 `core:siege-runner` 而不是 AI：它是这波的矛头，
             * 让它慢慢磨蹭的话"最后一波"就没有压力了。
             *
             * 冲门的从两个增加到三个（同第二波的理由）。
             */
            /* 第三波也拆开：两个骑士从北、两个民兵从东南 */
            { type: 'knight', x: 6, y: 0, aiProfile: 'core:siege-runner', aiAutonomy: 1 },
            { type: 'knight', x: 7, y: 0, aiProfile: 'core:siege-runner', aiAutonomy: 1 },
            { type: 'militia', x: 11, y: 8, aiProfile: 'core:siege-runner', aiAutonomy: 1 },
            { type: 'militia', x: 11, y: 10, aiProfile: 'core:raider', aiAutonomy: 1 },
            /* 这个原来没写 aiProfile（2026-12-06 补）：刷出来站着不动 */
            { type: 'militia', x: 10, y: 11, aiProfile: 'core:siege-runner', aiAutonomy: 1 },
          ],
        },
      ],
    },
  ],
  /*
   * 守满 30 次行动算赢（2026-12-06 从 18 调上来）。
   *
   * **`untilTurn` 数的是"行动次数"，不是"自己的回合"**——`s.turn` 每过一手
   * 就 +1，敌我各算一次。所以 18 手实际只给敌人 **9 个自己的回合**，
   * 只够砸三四次城（城 63 血，一次约 14 点）。实测：玩家什么都不做，
   * 城血停在 28 —— 也就是**躺赢**，那和这一关的设计正好相反。
   *
   * 30 手 = 敌人 15 个回合，足够把城砸穿。改完重新实测：
   * 玩家什么都不做 → 城被打下来 → 输。
   *
   * 波次也一起提前了（第 6 / 11 手），因为刷在 15 手的兵只剩 3 手跑不到城下。
   */
  goals: [{ kind: 'survive', seat: 'A', untilTurn: 30 }],
  /*
   * 2026-12-18（胜负条件重构第 3 步）：只认 `goals`。
   * 原来靠 `hasPendingSpawn` 豁免「援军还没来别判死」；那个豁免删了，
   * 清光 B 的兵就会走到默认胜负里被直接判 A 赢（12-06 修过的 bug 会回来）。
   * 改成 `onlyGoals`：只有守到第 30 手才赢——中途清光 B 也不提前结束。
   * 城破输不掉的顾虑：守城关 A 有城，城破兵光时走 `onlyGoals` 分支
   * 「目标方站不住 → 判对手赢」（`stillStands`）补上了。
   */
  onlyGoals: true,
};
