/**
 * 主线第 4 章「蒸汽」第 4 关「铁坞」—— 章末头目（守两座滨海城，干掉沿河而来的船督）（2026-12-15）。
 *
 * ══════════════════════════════════════════════════════════════
 * 这一关教什么
 * ══════════════════════════════════════════════════════════════
 *
 * **一条强得离谱的船顺着河过来，要在它把两座城砸塌之前把它干掉。**
 *
 * 2026-12-15 用户改掉了原来的「追一条船」设计（「追击这件事已经玩过一次了，这里再搞一次
 * 有些重复」），换成：
 *   · 玩家有 **2 座滨海城市**（河口南北两岸，都临水、能造船）；
 *   · 敌方头目「船督」沿着河**从东边开过来**，**能快速把城市打破**（给它 `siege-master`
 *     「破城」能力——`siegeDamage` 钩子 ×2，是引擎里现成的；再加上 burst 3 的多段攻击：
 *     实测**一次攻城动作就把 99 血的蒸汽城打塌**）；
 *   · 玩家要做的就是**把船督干掉**（`assassinate` + `onlyGoals`）。
 *
 * 头目的 AI：`core:siege-runner`（朝最近的敌城推进、原地/走近就 `SIEGE`）。
 * 它是水上单位，只能沿河走——从东边一路开到你西边的河口城下。
 *
 * ── 输：两座城全被砸塌 ────────────────────────────────────────────
 *
 * `onlyGoals: true` 时不走通用规则（城没了也不自动判负），所以自己写一条：
 * `cityHp(A) <= 0`（这一席的城全没了 → 0）→ `win B` + 一张卡。
 *
 * ══════════════════════════════════════════════════════════════
 * 地图 32×24：横河 + 西端河口海湾 + 南北两座滨海城
 * ══════════════════════════════════════════════════════════════
 *
 *   y=10..12  河（~）贯穿 x=0..31（船督从东边沿河开过来）；
 *   西端 x=0..3、y=8..14 是河口海湾（~，接地图西缘）——两座城就趴在湾的南北岸：
 *     · 北岸城 2×2 左上角 (4,8)（(4,9)(5,9) 邻 y=10 河水；左边邻海湾水 → 临水能造船）；
 *     · 南岸城 2×2 左上角 (4,13)（(4,13)(5,13) 邻 y=12 河水；左边邻海湾水 → 临水）；
 *   北岸 y=8 与南岸 y=14 的中段（x=13..17）各有一段丘陵（h）；
 *   几片森林（f）点缀在南北两岸。
 *
 * ══════════════════════════════════════════════════════════════
 * 开局（startEra: 4，A 有城 ×2、B 无城 cityless；noUpgrade: ['B']）
 * ══════════════════════════════════════════════════════════════
 *
 *   A（玩家，西岸半岛）：
 *     城 2 座（蒸汽城，时代 4，都临水）
 *     步枪兵 ×2、装甲车 ×2、机枪队 ×2、工程师 ×1、**铁甲舰 ×2**（时代 4 的船，海湾里）
 *   B（敌方，河上 + 东岸）：
 *     「船督」×1（关卡独有兵种：summonedOnly、水上、atk55/甲14/血130/射5/移4/**burst 3**、
 *                **`siege-master` 破城**、`core:siege-runner`）
 *     炮艇 ×2（`core:kiter`，护航）、要塞 ×1（东岸河边）、火枪兵 ×2（`core:kiter-sniper`，东岸）
 *
 * ══════════════════════════════════════════════════════════════
 * 胜负
 * ══════════════════════════════════════════════════════════════
 *
 * `assassinate`（unitType `boat_boss`）+ `onlyGoals: true`：**杀掉船督**你才算赢
 * （不写 onlyGoals 的话，把对方兵打光会先判赢，斩首目标形同虚设）。
 * 两座城全被砸塌（`cityHp(A) <= 0`）→ `win B`：你输。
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
  version: 2,
  name: '铁坞',
  brief: '一条强得离谱的船顺着河从东边开过来，两座滨海城挡在河口——在它把城砸塌之前，把它干掉。',
  map: {
    id: 'levelmap:main-ch4-iron-dock',
    name: '铁坞',
    source: 'builtin',
    w: 32,
    h: 24,
    /*
     * 32×24。地形字符：. 平原  h 丘陵  f 森林  ~ 水
     *
     * y=10..12 横河（~）贯穿 x=0..31；西端 x=0..3、y=8..14 是河口海湾。
     * 北岸城 2×2 (4,8)、南岸城 2×2 (4,13)（都临水）。丘陵段 x=13..17（y=8 / y=14）。
     */
    rows: [
      '................................', // 0
      '................................', // 1
      '................................', // 2
      '.......ff...........ff..........', // 3
      '.......f......f.................', // 4
      '................................', // 5
      '................................', // 6
      '................................', // 7
      '~~~~.........hhhhh..............', // 8  海湾 + 北岸城 (4,8) 在其东侧；丘陵段 x=13..17
      '~~~~............................', // 9
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~', // 10 河（x=0..31）
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~', // 11
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~', // 12
      '~~~~............................', // 13 南岸城 (4,13)
      '~~~~.........hhhhh..............', // 14 南岸丘陵段 x=13..17
      '................................', // 15
      '................................', // 16
      '................................', // 17
      '................................', // 18
      '.........ff..............f......', // 19
      '..................f.............', // 20
      '................................', // 21
      '................................', // 22
      '................................', // 23
    ],
    /* 两座滨海城（河口海湾的南北岸），2×2 各占：建局时按左上角铺开 (4,8) / (4,13) */
    citiesA: [{ x: 4, y: 8 }, { x: 4, y: 13 }],
    citiesB: [],
  },
  /* 敌方无城、不升级；B 交给 AI */
  seats: { count: 2, ai: ['B'], cityless: ['B'], noUpgrade: ['B'] },
  /* 开局：时代 4，我方 400 金（两座城、两条产线） */
  setup: { startEra: 4, firstSide: 'A', gold: { A: 400 } },
  /*
   * 关卡独有兵种「船督」：借铁甲舰的模型（artId）。
   *
   * 2026-12-15 用户两次定调：
   *   ① 「头目的数值要高不少，考虑到时代 4 的特点是多段攻击，所以给他多段攻击次数要更多」
   *      → atk 55（铁甲舰 40）、甲 14（10）、血 130（82）、**burst: 3**（铁甲舰 1）。
   *   ② 「强大的头目沿着河过来，能快速把城市打破（给头目加一个破城的能力，复用已经有的东西）」
   *      → 能力 `siege-master`（「破城」：`siegeDamage` 钩子 ×2，`abilities.ts` 里现成的）：
   *        实测一次攻城动作（burst 3 段）就能把 99 血的蒸汽城打塌。
   *   行为 `core:siege-runner`：朝最近的敌城推进，走到射程内就 `SIEGE`。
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
      /** 破甲（铁甲舰原有）+ **破城**（`siege-master`：攻城伤害 ×2） */
      abilities: ['armor-pierce', 'siege-master'],
      /** 时代 4 的特点是多段攻击——船督一回合打 3 段（机枪队 3、装甲车 2） */
      burst: 3,
      summonedOnly: true,
      aiProfile: 'core:siege-runner',
      aiAutonomy: 1,
    },
  },
  deploy: {
    A: [
      /* 北岸城旁：步枪兵 + 装甲车 + 机枪队 + 工程师 */
      { type: 'rifleman', x: 6, y: 8 },
      { type: 'armoredcar', x: 6, y: 9 },
      { type: 'mg', x: 7, y: 9 },
      { type: 'foreman', x: 7, y: 8 },
      /* 南岸城旁：步枪兵 + 装甲车 + 机枪队 + 工程师 */
      { type: 'rifleman', x: 6, y: 13 },
      { type: 'armoredcar', x: 6, y: 14 },
      { type: 'mg', x: 7, y: 14 },
      { type: 'foreman', x: 7, y: 13 },
      /*
       * 两条**铁甲舰**（时代 4 的船，不是炮艇）——泊在两城之间的海湾/河面 (6,10)(6,12)，
       * 正挡在船督西进的路上。这是蒸汽时代最后一关，开局直接给时代 4 的船。
       */
      { type: 'ironclad', x: 6, y: 10, aiProfile: 'core:kiter', aiAutonomy: 1 },
      { type: 'ironclad', x: 6, y: 12, aiProfile: 'core:kiter', aiAutonomy: 1 },
    ],
    B: [
      /* 头目：船督，从东边河面 (26,11) 沿河往西开过来 */
      { type: 'boat_boss', x: 26, y: 11 },
      /* 护航船：河上炮艇 ×2 */
      { type: 'gunboat', x: 24, y: 11, aiProfile: 'core:kiter', aiAutonomy: 1 },
      { type: 'gunboat', x: 24, y: 12, aiProfile: 'core:kiter', aiAutonomy: 1 },
      /* 东岸河边要塞（autoAttack 射程 4）+ 火枪兵 ×2（挡住玩家从东岸绕过去打船督） */
      { type: 'fortress', x: 18, y: 8 },
      { type: 'musketeer', x: 19, y: 8, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
      { type: 'musketeer', x: 20, y: 8, aiProfile: 'core:kiter-sniper', aiAutonomy: 1 },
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
        /* 点亮河的东段 + 东岸守军（有限 3 手，不写负数） */
        { kind: 'reveal', zone: { x0: 16, y0: 7, x1: 31, y1: 15 }, turns: 3 },
        {
          kind: 'card',
          title: '铁坞',
          text:
            '「斥候」河的上游下来一条黑船，比哪条都大，正往我们这边开。\n' +
            '「队长」它是冲着这两座城来的。一炮下来城墙就掉一块——趁它还没到城下，把它打沉。',
        },
      ],
    },
    /*
     * 援军：每 4 手从东边河面/码头刷一波（炮艇 + 装甲车），写死到第 24 手（够打到任何结局）。
     */
    {
      id: 'reinforce-1',
      when: { kind: 'turn', at: 4 },
      do: [
        { kind: 'log', text: '上游又开出来一条船。' },
        {
          kind: 'spawn',
          owner: 'B',
          units: [
            { type: 'gunboat', x: 20, y: 11, aiProfile: 'core:kiter', aiAutonomy: 1 },
            { type: 'armoredcar', x: 20, y: 9, aiProfile: 'core:chaser', aiAutonomy: 1 },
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
        { kind: 'log', text: '上游越来越吵。' },
        {
          kind: 'spawn',
          owner: 'B',
          units: [
            { type: 'gunboat', x: 22, y: 11, aiProfile: 'core:kiter', aiAutonomy: 1 },
            { type: 'armoredcar', x: 21, y: 9, aiProfile: 'core:chaser', aiAutonomy: 1 },
            { type: 'armoredcar', x: 22, y: 9, aiProfile: 'core:chaser', aiAutonomy: 1 },
          ],
        },
      ],
    },
    {
      id: 'reinforce-4',
      when: { kind: 'turn', at: 16 },
      do: [
        { kind: 'log', text: '又开出来两条船。' },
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
        { kind: 'log', text: '上游的人全出来了。' },
        {
          kind: 'spawn',
          owner: 'B',
          units: [
            { type: 'gunboat', x: 24, y: 11, aiProfile: 'core:kiter', aiAutonomy: 1 },
            { type: 'armoredcar', x: 23, y: 9, aiProfile: 'core:chaser', aiAutonomy: 1 },
            { type: 'armoredcar', x: 21, y: 9, aiProfile: 'core:chaser', aiAutonomy: 1 },
          ],
        },
      ],
    },
    {
      id: 'reinforce-6',
      when: { kind: 'turn', at: 24 },
      do: [
        { kind: 'log', text: '最后一波船也开出来了。' },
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
     * 两座城都被砸塌了 = 你输了（`onlyGoals: true` 时不走通用「城没了」判负，所以自己写）。
     * `cityHp` 看这一席**最低**的城血；城全没了 → 0。
     */
    {
      id: 'cities-lost',
      when: { kind: 'cityHp', seat: 'A', op: '<=', value: 0 },
      do: [
        { kind: 'log', text: '两座城都被砸塌了。' },
        { kind: 'win', seat: 'B' },
        {
          kind: 'card',
          title: '城破了',
          text: '「斥候」两座城都塌了，河面上还漂着那条黑船的烟。\n' + '「队长」……让城里的人先走。',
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
