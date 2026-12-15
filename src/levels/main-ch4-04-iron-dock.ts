/**
 * 主线第 4 章「蒸汽」第 4 关「铁坞」—— 章末头目（攻坚 + 斩首，追一条船）（2026-12-15）。
 *
 * ══════════════════════════════════════════════════════════════
 * 这一关教什么
 * ══════════════════════════════════════════════════════════════
 *
 * **追一条船——堵河口、封河面。**
 *
 * 敌方头目「船督」（一条铁甲舰）停在河的中段码头，一开局就沿河往东逃。
 * 河尽头（东缘）是它的出口：**船督走进东缘 = 你输**（`escape` 事件 → `win B`）。
 * 它射 5、甲 14、血 130，而且**一回合打 3 段（burst 3）**——不是靠一艘船能拦下来的。
 *
 * **追击的要点是「陆军拦截海军」**（2026-12-15 用户）：
 *   · 船督移 4；你的**装甲车移 5 比它快**——从浅滩渡口上岸，跑到船头前面堵它；
 *   · 这是蒸汽时代最后一关，我方开局直接给**时代 4 的铁甲舰**（不再用落后的炮艇）。
 *
 * 敌方还有：
 *   · 河上两条炮艇护航；
 *   · 北岸一座**要塞**（autoAttack 射程 4）；
 *   · 两个**火枪兵**守在北岸；
 *   · 每 4 手从码头/河港刷一波援军（炮艇 + 装甲车）。
 *
 * 两条路：
 *   · **追**：装甲车先冲（移 5 > 移 4），过浅滩渡口上岸堵船头；
 *   · **堵**：铁甲舰从水面压上去，岸上的机枪队/步枪兵打它的射程边缘；
 *     但岸上有要塞和守军。
 *
 * 为什么比 3-4「追」难：3-4 追的是一个人，这一关追的是**一条船**——
 * 它沿河跑，你要同时封水面（铁甲舰）和堵两岸（渡口上岸），还有援军和要塞。
 *
 * ══════════════════════════════════════════════════════════════
 * 地图 32×24：横河 + 两个浅滩渡口 + 北岸丘陵缺口
 * ══════════════════════════════════════════════════════════════
 *
 *   y=0..9    北岸（敌方）：丘陵带 y=8 有几个缺口；北岸中部有要塞 + 火枪兵；
 *   y=10..12  河（~）：横贯 x=0..31，东缘 x=30..31 是船督的出口；
 *             x=4..5 和 x=16..17 是浅滩渡口（s）——陆军从这里过河；
 *   y=13..23  南岸（我方）：我方城 2×2 在西南 (3,18)；南岸 y=14 也有丘陵带。
 *
 * 船督在河的中段 (10,11)，`core:flee-east`：它会沿这一行一直往东跑，
 * 到东缘没得跑（堵住了就原地等）；被堵住 / 跑到头 = 输。
 *
 * ══════════════════════════════════════════════════════════════
 * 开局（startEra: 4，A 有城、B 无城 cityless；noUpgrade: ['B']）
 * ══════════════════════════════════════════════════════════════
 *
 *   A（玩家，南岸西南）：
 *     城 1 座（蒸汽城，时代 4）
 *     步枪兵 ×2、装甲车 ×2、**铁甲舰 ×2**（时代 4 的船）、机枪队 ×2、工程师 ×1
 *   B（敌方，河上 + 北岸）：
 *     「船督」×1（关卡独有兵种，summonedOnly，借铁甲舰的模型；atk55/甲14/血130/burst3，`core:flee-east`）
 *     炮艇 ×2（`core:kiter`）、要塞 ×1（北岸）、火枪兵 ×2（`core:kiter-sniper`）
 *
 * ══════════════════════════════════════════════════════════════
 * 胜负
 * ══════════════════════════════════════════════════════════════
 *
 * `assassinate`（unitType `boat_boss`）+ `onlyGoals: true`：**杀掉船督**你才算赢
 * （不写 onlyGoals 的话，把对方兵打光 / 占了他的城会先判赢，斩首形同虚设）。
 * 船督走进东缘（x=30..31）→ `enter` + `win B` 判你输。
 *
 * ══════════════════════════════════════════════════════════════
 * 困难三星：先无星
 * ══════════════════════════════════════════════════════════════
 *
 * 先不写 `challenges`，等实机打出基线再补（数值不猜）。
 */

import type { LevelDef } from '../core/level.ts';

export const mainCh4IronDock: LevelDef = {
  id: 'level:main-ch4-iron-dock',
  version: 1,
  name: '铁坞',
  brief: '一条船停在河段码头，一开战就沿河往东跑。河尽头就是它的出口——追上、拦住它，别让它跑掉。',
  map: {
    id: 'levelmap:main-ch4-iron-dock',
    name: '铁坞',
    source: 'builtin',
    w: 32,
    h: 24,
    /*
     * 32×24。地形字符：. 平原  h 丘陵  f 森林  ~ 水  s 浅流  ^ 山
     *
     * y=10..12 横河（~）贯穿 x=0..31；东缘 x=30..31 是船督的出口。
     * 渡口：x=4..5、x=16..17 两处（三行都是 s，陆军从这里过河）。
     * 丘陵带 y=8（北岸）/ y=14（南岸）：每段留 3 格缺口（x=8..10、x=20..21、x=27..28）当刷援军的口子。
     * 我方城 2×2 左上角 (3,18)。四角是山（^）。
     */
    rows: [
      '^^............................^^', // 0
      '^..............................^', // 1
      '..ff............................', // 2
      '..f.......ff............ff......', // 3
      '................................', // 4
      '................................', // 5
      '................................', // 6
      '................................', // 7
      'hhhhhhhh...hhhhhhhhh..hhhhh..hhh', // 8  北岸丘陵带（缺口 x=8~10 / 20~21 / 27~28）
      '................................', // 9
      '~~~~ss~~~~~~~~~~ss~~~~~~~~~~~~~~', // 10 河 + 渡口（x=4~5、x=16~17）
      '~~~~ss~~~~~~~~~~ss~~~~~~~~~~~~~~', // 11
      '~~~~ss~~~~~~~~~~ss~~~~~~~~~~~~~~', // 12
      '................................', // 13
      'hhhhhhhh...hhhhhhhhh..hhhhh..hhh', // 14 南岸丘陵带
      '................................', // 15
      '................................', // 16
      '................................', // 17
      '...............ff...............', // 18 我方城在 (3,18) 附近
      '................................', // 19
      '..f.......................ff....', // 20
      '...f............................', // 21
      '^..............................^', // 22
      '^^............................^^', // 23
    ],
    /* 我方城在西南 (3,18)（2×2 占 (3,18)~(4,19)）；敌方无城 */
    citiesA: [{ x: 3, y: 18 }],
    citiesB: [],
  },
  /* 敌方无城、不升级；B 交给 AI */
  seats: { count: 2, ai: ['B'], cityless: ['B'], noUpgrade: ['B'] },
  /* 开局：时代 4，我方 400 金（够造补给 / 补炮艇） */
  setup: { startEra: 4, firstSide: 'A', gold: { A: 400 } },
  /*
   * 关卡独有兵种「船督」：借铁甲舰的模型（artId），行为是 `core:flee-east`
   * —— 只沿河往东跑（一开局就挂着 = 一直在跑）。
   *
   * 2026-12-15 用户：「头目的数值要高不少，考虑到时代 4 的特点是多段攻击，
   * 所以给他多段攻击次数要更多。」
   * → 比铁甲舰（atk40/armor10/hp82/burst1）高一大截，并且 **burst: 3**（一回合 3 段攻击，
   *   和时代 4 的机枪队/装甲车（burst 3 / burst 2）同一个「多段攻击」的味道）。
   * `summonedOnly: true` = 不进产线、AI 不采购，全图只有部署上来的这一条。
   */
  units: {
    boat_boss: {
      id: 'boat_boss',
      name: '船督',
      artId: 'ironclad',
      short: '督',
      era: 4,
      category: 'combat',
      cost: 300,
      move: 4,
      atk: 55,
      armor: 14,
      maxHp: 130,
      range: 5,
      vision: 5,
      domain: 'water',
      abilities: ['armor-pierce'],
      /** 时代 4 的特点是多段攻击——船督一回合打 3 段（比机枪队/装甲车更狠的一档） */
      burst: 3,
      summonedOnly: true,
      aiProfile: 'core:flee-east',
      aiAutonomy: 1,
    },
  },
  deploy: {
    A: [
      /* 西南城周边：步枪兵 2 + 装甲车 2 + 机枪队 2 + 工程师 1 */
      { type: 'rifleman', x: 2, y: 17 },
      { type: 'rifleman', x: 2, y: 18 },
      { type: 'armoredcar', x: 6, y: 17 },
      { type: 'armoredcar', x: 6, y: 18 },
      { type: 'mg', x: 4, y: 16 },
      { type: 'mg', x: 5, y: 16 },
      { type: 'foreman', x: 2, y: 19 },
      /*
       * 两条**铁甲舰**（时代 4 的船，不是炮艇）：2026-12-15 用户「我方用炮艇也有些落后了，
       * 这是蒸汽时代最后一关，不如直接开局用时代 4 的船」。
       * 河面上（x=8 的西段）——追船就靠它们；但船督多段攻击更狠，**主角是陆军拦截**：
       * 装甲车移 5 比船（移 4）快，从浅滩渡口上岸堵它。
       */
      { type: 'ironclad', x: 8, y: 11, aiProfile: 'core:kiter', aiAutonomy: 1 },
      { type: 'ironclad', x: 8, y: 12, aiProfile: 'core:kiter', aiAutonomy: 1 },
    ],
    B: [
      /* 头目：船督，在河的中段码头 (10,11)，一开局就沿河往东跑 */
      { type: 'boat_boss', x: 10, y: 11 },
      /* 护航船：河上炮艇 ×2 */
      { type: 'gunboat', x: 12, y: 11, aiProfile: 'core:kiter', aiAutonomy: 1 },
      { type: 'gunboat', x: 12, y: 12, aiProfile: 'core:kiter', aiAutonomy: 1 },
      /* 北岸要塞（autoAttack 射程 4，压在北岸 14,9） */
      { type: 'fortress', x: 14, y: 9 },
      /* 北岸守军：火枪兵 ×2（远程） */
      { type: 'musketeer', x: 15, y: 9, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
      { type: 'musketeer', x: 16, y: 9, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
    ],
  },
  onlyGoals: true,
  goals: [
    {
      kind: 'assassinate',
      winner: 'A',
      loser: 'B',
      unitType: 'boat_boss',
      label: '船督',
    },
  ],
  events: [
    {
      id: 'intro',
      when: { kind: 'turn', at: 1 },
      do: [
        /* 点亮河的中段与东段（有限 3 手，不写负数）+ 北岸要塞附近 */
        { kind: 'reveal', zone: { x0: 8, y0: 8, x1: 20, y1: 13 }, turns: 3 },
        { kind: 'reveal', zone: { x0: 26, y0: 8, x1: 31, y1: 14 }, turns: 3 },
        {
          kind: 'card',
          title: '铁坞',
          text:
            '「斥候」河当中有条船，没帆，烟囱冒着黑烟，正往东走——后头还跟着一条。\n' +
            '「队长」它要往东边河口跑。跑出去我们就追不上了。它炮多，一回合能打三下——' +
            '铁甲舰压上去，装甲车比它快，从渡口绕过去堵它前头。',
        },
      ],
    },
    /*
     * 援军：每 4 手从河港码头（x=19~20，河段东侧）与北岸缺口刷一波
     * （炮艇 + 装甲车），写死到第 24 手（够打到任何结局）。
     */
    {
      id: 'reinforce-1',
      when: { kind: 'turn', at: 4 },
      do: [
        { kind: 'log', text: '码头那边又开出来一条船。' },
        {
          kind: 'spawn',
          owner: 'B',
          units: [
            { type: 'gunboat', x: 20, y: 11, aiProfile: 'core:kiter', aiAutonomy: 1 },
            { type: 'armoredcar', x: 20, y: 8, aiProfile: 'core:chaser', aiAutonomy: 1 },
          ],
        },
      ],
    },
    {
      id: 'reinforce-2',
      when: { kind: 'turn', at: 8 },
      do: [
        { kind: 'log', text: '又一条船，岸上也来车了。' },
        {
          kind: 'spawn',
          owner: 'B',
          units: [
            { type: 'gunboat', x: 21, y: 11, aiProfile: 'core:kiter', aiAutonomy: 1 },
            { type: 'gunboat', x: 21, y: 12, aiProfile: 'core:kiter', aiAutonomy: 1 },
            { type: 'armoredcar', x: 20, y: 9, aiProfile: 'core:chaser', aiAutonomy: 1 },
          ],
        },
      ],
    },
    {
      id: 'reinforce-3',
      when: { kind: 'turn', at: 12 },
      do: [
        { kind: 'log', text: '码头那边越来越吵。' },
        {
          kind: 'spawn',
          owner: 'B',
          units: [
            { type: 'gunboat', x: 22, y: 11, aiProfile: 'core:kiter', aiAutonomy: 1 },
            { type: 'armoredcar', x: 21, y: 8, aiProfile: 'core:chaser', aiAutonomy: 1 },
            { type: 'armoredcar', x: 21, y: 9, aiProfile: 'core:chaser', aiAutonomy: 1 },
          ],
        },
      ],
    },
    {
      id: 'reinforce-4',
      when: { kind: 'turn', at: 16 },
      do: [
        { kind: 'log', text: '东边又开出来两条船。' },
        {
          kind: 'spawn',
          owner: 'B',
          units: [
            { type: 'gunboat', x: 23, y: 11, aiProfile: 'core:kiter', aiAutonomy: 1 },
            { type: 'gunboat', x: 23, y: 12, aiProfile: 'core:kiter', aiAutonomy: 1 },
            { type: 'armoredcar', x: 22, y: 9, aiProfile: 'core:chaser', aiAutonomy: 1 },
          ],
        },
      ],
    },
    {
      id: 'reinforce-5',
      when: { kind: 'turn', at: 20 },
      do: [
        { kind: 'log', text: '河港里的人全出来了。' },
        {
          kind: 'spawn',
          owner: 'B',
          units: [
            { type: 'gunboat', x: 24, y: 11, aiProfile: 'core:kiter', aiAutonomy: 1 },
            { type: 'armoredcar', x: 23, y: 9, aiProfile: 'core:chaser', aiAutonomy: 1 },
            { type: 'armoredcar', x: 22, y: 9, aiProfile: 'core:chaser', aiAutonomy: 1 },
          ],
        },
      ],
    },
    {
      id: 'reinforce-6',
      when: { kind: 'turn', at: 24 },
      do: [
        { kind: 'log', text: '最后一波船从码头冲出来了。' },
        {
          kind: 'spawn',
          owner: 'B',
          units: [
            { type: 'gunboat', x: 25, y: 11, aiProfile: 'core:kiter', aiAutonomy: 1 },
            { type: 'gunboat', x: 25, y: 12, aiProfile: 'core:kiter', aiAutonomy: 1 },
            { type: 'armoredcar', x: 24, y: 9, aiProfile: 'core:chaser', aiAutonomy: 1 },
          ],
        },
      ],
    },
    /*
     * 船督跑到东缘 = 你输了（照 3-4 的 `escape` 事件）。
     *
     * 东缘 x=30..31 整片（河面/两岸）算「跑出河口」。`flee-east` 会一直往东走，
     * 走到头不判输的话，这一局永远结束不了。
     */
    {
      id: 'escape',
      when: { kind: 'enter', zone: { x0: 30, y0: 0, x1: 31, y1: 23 }, owner: 'B' },
      do: [
        { kind: 'log', text: '船督冲出河口了。追不回来了。' },
        { kind: 'win', seat: 'B' },
        {
          kind: 'card',
          title: '没追上',
          text: '「斥候」船出河口了。\n' + '「队长」……回去报告吧。',
        },
      ],
    },
    /* 船督被打沉 → 章末卡（照 3-4 口径：一句话给钩子，不解释） */
    {
      id: 'boss-down',
      when: { kind: 'noUnits', owner: 'B', type: 'boat_boss' },
      do: [
        {
          kind: 'card',
          title: '铁坞',
          text:
            '「斥候」船沉了，河面上就剩一圈油。\n' +
            '「队长」……那边还有更大的东西在动。先回去。',
        },
      ],
    },
  ],
};
