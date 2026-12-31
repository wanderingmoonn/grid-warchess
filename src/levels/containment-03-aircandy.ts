/**
 * 收容扩展 · 第 3 关「异次元入侵」（2026-12-30 定稿；曾用名「甜味空气糖」，
 * 关卡 id 仍是 `level:containment-03-aircandy`——存档/章节表都指着它，别改）。
 *
 * ── 场景 ────────────────────────────────────────────────────────
 * 玩家守城。奇想包开着，但玩家造不了任何奇想兵（`banUnits` = 奇想包全部兵种），
 * 只能靠本体同时代的兵；敌人（C 席，无城、电脑）按回合在东北方向刷奇想兵。
 *
 * ── 这关教什么 ───────────────────────────────────────────────────
 *   1. 收容物是「超模」的：糖（吃了以后射程/视野/移动/攻击次数/护甲翻倍 + 减伤）
 *      和药瓶（不占行动、无限次清负面 + 回满血）；
 *   2. 不好好利用就会输：普通兵扛不住带负面状态的奇想兵；
 *   3. 用了就能赢：守到第 30 轮，或提前打掉陨石坑中心的「传送石碑」。
 *
 * ── 地图（21×19，陨石坑）──────────────────────────────────────────
 *   玩家城在西南 (0,15)；奇想敌人从东北角的**陨石坑**里刷出来——
 *   坑心 (17,4)：坑底谷地(v) → 内壁台地(P) → 坑缘丘陵(h) → 坑外放射状沟壑(v/h 交替)；
 *   中间是开阔地 + 零散丘陵/森林，距离够远，刷兵不会直接刷在脸上。
 *
 * ── 胜负 ─────────────────────────────────────────────────────────
 *   胜：守到第 `C03_SURVIVE_ROUNDS` 轮（=30，`survive`），或提前打掉坑心的「传送石碑」
 *      （`killTarget`）——两个目标组间任选其一。
 *   困难第 3 星「直捣黄龙」：只能靠打碑赢（守够轮数不算），且碑要在第 29 轮前打掉。
 *   负：城被攻破、或玩家全灭（普通判负，onlyGoals 只关「我能赢」不关「我会输」）。
 */
import type { LevelDef } from '../core/level.ts';

/** 守到第几轮（普通模式）：守到第 30 轮 = 赢 */
export const C03_SURVIVE_ROUNDS = 30;

/** 糖 / 药瓶摆的格子（城外西南角的两格，玩家开局就能捡） */
export const C03_DROPS = {
  candy: { x: 1, y: 16 },
  potion: { x: 2, y: 16 },
} as const;

/**
 * 21×19（陨石坑）。`.` 平原 `f` 森林 `h` 丘陵 `P` 台地 `v` 谷地。
 * 陨石坑心 (17,4)：坑底 `v` → 内壁 `P` → 坑缘 `h` → 放射沟（`v`/`h` 交替）。
 * 玩家城 2×2 占 (0,15)~(1,16)。
 */
const ROWS = [
  '..........h....hhhhh.', // 0
  '...........vh.hhhhhhh', // 1
  '.............hhhPPPhh', // 2
  '.............hhPvvvPh', // 3
  '.............hhPvvvPh', // 4
  '........vhvhvhhPvvvPh', // 5
  '.............hhhPPPhh', // 6
  '..........h...hhhhhhh', // 7
  '............v..hhhhh.', // 8
  '...........hv...v....', // 9
  '.........hv....h.....', // 10
  '........h......v.....', // 11
  '.........f...........', // 12
  '.............h.......', // 13
  '.......h.............', // 14
  '............f..h.....', // 15
  '...........f..h......', // 16
  '.....................', // 17
  '.....................', // 18
];

/**
 * 玩家开局兵（本体兵，**时代 ≥4**：步枪兵 4、重机枪组 5、突击队 5）。
 * 2026-12-30 用户：初始时代改到 5，初始兵也不要用低于时代 4 的。
 */
const PLAYER_OPEN = [
  { type: 'rifleman', x: 2, y: 15 },
  { type: 'rifleman', x: 3, y: 15 },
  { type: 'hmg', x: 2, y: 13 },
  { type: 'commando', x: 3, y: 13 },
];

/** 「传送石碑」：关卡自定义建筑（没有传送作用），蹲在陨石坑坑心。 */
export const C03_PORTAL_STONE = 'portal-stone';
/** 石碑摆的格子（坑心 (17,4)，坑底谷地中央） */
export const C03_PORTAL_STONE_AT = { x: 17, y: 4 } as const;

/**
 * 石碑的「守卫」（2026-12-30 用户）：蹲在坑里、视野广的远程奇想兵，
 * 挂单兵 AI `core:sentry`（守点警戒：在警戒圈内就近拦截、开枪，圈外归位）。
 *
 * 选兵标准：奇想包里**射程 ≥4、视野 ≥6**、而且这一关真能进场的兵
 * （圣剑勇者/邪龙王那批第六代英雄要「信息化」包才进场，本关没开，不能选）——
 *   · 精灵弓手  elf-archer    射 5 / 视 7 / 攻 22 / 血 30 / 移 3（便宜、看得远）
 *   · 精灵女王  elf-queen     射 6 / 视 6 / 攻 36 / 血 105 / 移 4
 *   · 魔龙      magic-dragon  射 4 / 视 8 / 攻 34 / 血 150 / 移 5
 * 站位贴着石碑一圈（都在坑底/台地上，不挡坑心格）。
 * `aiAutonomy: 1` = 完全交给单兵 AI；`aiGuard.radius` = 警戒圈半径（以站位为圆心）：
 * 在这个圈 + 射程内看到敌人就开枪，圈里的敌人逼近就挪过去，圈外一律不追。
 */
export const C03_GUARDS = [
  { type: 'elf-archer', x: 19, y: 6, radius: 4 },
  { type: 'elf-queen', x: 15, y: 6, radius: 4 },
  { type: 'magic-dragon', x: 19, y: 3, radius: 4 },
] as const;

export const containment03AirCandy: LevelDef = {
  id: 'level:containment-03-aircandy',
  version: 1,
  name: '异次元入侵',
  brief: '异次元的敌人正在入侵，但是近期却有报告说我们收集到了2个奇怪的物品。',
  map: {
    id: 'levelmap:containment-03-aircandy',
    name: '异次元入侵',
    source: 'builtin',
    w: 21,
    h: 19,
    rows: ROWS,
    citiesA: [{ x: 0, y: 15 }],
    citiesB: [],
  },
  /* 3 席：A 玩家（有城）、B 空席（不占回合）、C 奇想敌人（无城、电脑） */
  seats: { count: 3, ai: ['B', 'C'] },
  /*
   * 收容包 + 奇想包（敌人用奇想兵），但玩家造不了奇想兵（banUnits）。
   * 收容包的 4 条世界规则（半衰期/破晓之时/常态/死亡终结）显式禁用——
   * 关卡「必须开」只开包本体（2026-12-24 口径：包和子条目各是各的）；
   * 不写 forbid 的话玩家若曾勾过这几条子条目就会带进这一关，把这关变成大乱斗。
   */
  expansions: {
    require: ['containment', 'fantasy'],
    forbid: ['halving', 'dawn-time', 'normal', 'death-end'],
  },
  setup: { startEra: 5, firstSide: 'A' },
  /*
   * 敌人（C 席，无城）的 AI 旋钮（2026-12-30 加）：不加的话无城席位的 AI 会「压到射程外就不动」
   * （实测 8 轮里 44 次全是 MOVE、0 次 ATTACK）；pressure 3 = 督战推进（无城席专属）+
   * 朝目标推进分随回合加码；riskAversion 0.2 = 愿意用伤亡换推进。cohesion 0 / appetite 3 同「黄雀」那关。
   */
  ai: { riskAversion: 0.2, cohesion: 0, appetite: 3, pressure: 3 },
  /*
   * 奇想包的兵全部禁造（= FANTASY.units 的全部 84 个 id；其中圣剑勇者/邪龙王要
   * 「信息化」包才进场，本关没开，列着只是对齐清单）。敌人照样由事件刷出来。
   */
  banUnits: [
    'swordsman', 'elite-cavalry', 'royal-cavalry', 'royal-king', 'ranger', 'priest', 'thief',
    'cataphract', 'mage', 'assassin', 'berserker', 'paladin', 'rune-guardian', 'royal-guard',
    'griffin-rider', 'dragoon-rider', 'alchemist', 'unicorn-knight', 'serpent-man', 'wolf-rider',
    'spider-rider', 'poison-bat', 'centaur', 'slime', 'goblin-trapper', 'treant', 'ogre',
    'minotaur', 'troll', 'gargoyle', 'harpy', 'werewolf', 'two-head-giant', 'bone-dragon',
    'stone-giant', 'goblin-spearthrower', 'orc-shaman', 'goblin-kayak', 'siren', 'dwarf-siegecart',
    'goblin-warcamp', 'goblin-grunt', 'orc-grunt', 'zombie', 'bard', 'druid', 'necromancer',
    'witch-doctor', 'witch', 'cursed-knight', 'curser', 'illusionist', 'fire-elemental',
    'water-elemental', 'earth-elemental', 'air-elemental', 'ghost', 'hellhound', 'elf-archer',
    'elementalist', 'vampire', 'clockwork-golem', 'demon', 'skeleton', 'slimelet', 'imp',
    'phantom', 'earth-wall', 'elf-queen', 'orc-chieftain', 'dwarf-king', 'hydra', 'phoenix',
    'archmage', 'angel', 'assassin-master', 'slime-boss', 'slime-giant', 'night-necromancer',
    'holy-knight-lord', 'sword-saint', 'evil-dragon-king', 'dragon-egg', 'magic-dragon',
  ],
  /*
   * 关卡自定义建筑物「传送石碑」（2026-12-30 用户）：
   *   · 没有传送作用——只是敌人刷怪点（陨石坑中心）里立的一块碑；
   *   · 把它打掉 = 胜利（`goals` 里的 killTarget）；困难第 3 星「直捣黄龙」只认这一条；
   *   · 建筑（category: 'building'、move 0），不会动，也不会主动开火（atk 0 / range 0）；
   *   · 站位在坑心 (17,4)。借 `tower` 的美术（本体兵种，不依赖扩展包）。
   */
  units: {
    [C03_PORTAL_STONE]: {
      id: C03_PORTAL_STONE,
      name: '传送石碑',
      short: '碑',
      artId: 'tower',
      category: 'building',
      era: 5,
      cost: 0,
      summonedOnly: true,
      move: 0,
      atk: 0,
      armor: 3,
      maxHp: 60,
      range: 0,
      vision: 3,
    },
  },
  deploy: {
    A: PLAYER_OPEN,
    B: [],
    C: [
      { type: C03_PORTAL_STONE, x: C03_PORTAL_STONE_AT.x, y: C03_PORTAL_STONE_AT.y },
      /* 石碑的守卫：视野广的远程奇想兵，挂单兵 AI 守点警戒（见 C03_GUARDS） */
      ...C03_GUARDS.map((g) => ({
        type: g.type,
        x: g.x,
        y: g.y,
        aiProfile: 'core:sentry',
        aiAutonomy: 1,
        aiGuard: { radius: g.radius },
      })),
      { type: 'curser', x: 18, y: 3 },
      { type: 'necromancer', x: 18, y: 4 },
      { type: 'gargoyle', x: 16, y: 3 },
      { type: 'hellhound', x: 17, y: 5 },
      { type: 'vampire', x: 15, y: 4 },
    ],
  },
  events: [
    /* 开局把糖和药瓶摆在玩家城边（通用 drop 动作） */
    {
      id: 'c03-drops',
      when: { kind: 'turn', at: 1 },
      do: [
        {
          kind: 'drop',
          items: [
            { id: 'sweet-air-candy', x: C03_DROPS.candy.x, y: C03_DROPS.candy.y },
            { id: 'omnipotent-potion', x: C03_DROPS.potion.x, y: C03_DROPS.potion.y },
          ],
        },
      ],
    },
    {
      id: 'c03-wave-1',
      when: { kind: 'turn', at: 1, clock: 'round' },
      do: [{
        kind: 'spawn', owner: 'C', units: [
          { type: 'skeleton', x: 16, y: 2 }, { type: 'skeleton', x: 17, y: 2 },
          { type: 'skeleton', x: 18, y: 2 }, { type: 'harpy', x: 19, y: 3 },
          /* 挂负面状态：剑士（光系命中→诅咒 3 回合） */
          { type: 'swordsman', x: 20, y: 1 },
        ],
      }],
    },
    {
      id: 'c03-wave-2',
      when: { kind: 'turn', at: 3, clock: 'round' },
      do: [{
        kind: 'spawn', owner: 'C', units: [
          { type: 'gargoyle', x: 15, y: 2 }, { type: 'gargoyle', x: 19, y: 5 },
          { type: 'hellhound', x: 16, y: 4 }, { type: 'hellhound', x: 18, y: 6 },
          { type: 'harpy', x: 20, y: 2 },
          /* 水元素（霜缚：减速 2 回合） */
          { type: 'water-elemental', x: 16, y: 1 },
        ],
      }],
    },
    {
      id: 'c03-wave-3',
      when: { kind: 'turn', at: 6, clock: 'round' },
      do: [{
        kind: 'spawn', owner: 'C', units: [
          { type: 'vampire', x: 17, y: 1 }, { type: 'vampire', x: 20, y: 4 },
          { type: 'elf-archer', x: 19, y: 4 }, { type: 'elf-archer', x: 18, y: 5 },
          { type: 'werewolf', x: 15, y: 5 }, { type: 'werewolf', x: 17, y: 6 },
          /* 蜘蛛骑士（自然命中→中毒） */
          { type: 'spider-rider', x: 19, y: 2 },
        ],
      }],
    },
    {
      id: 'c03-wave-4',
      when: { kind: 'turn', at: 9, clock: 'round' },
      do: [{
        kind: 'spawn', owner: 'C', units: [
          { type: 'ogre', x: 16, y: 1 }, { type: 'ogre', x: 20, y: 3 },
          { type: 'gargoyle', x: 14, y: 4 }, { type: 'gargoyle', x: 18, y: 7 },
          { type: 'hellhound', x: 16, y: 5 }, { type: 'vampire', x: 19, y: 1 },
          /* 火元素（燃焰：点燃）、诅咒骑士（咒域：相邻护甲 −2） */
          { type: 'fire-elemental', x: 17, y: 4 }, { type: 'cursed-knight', x: 20, y: 5 },
        ],
      }],
    },
    {
      id: 'c03-wave-5',
      when: { kind: 'turn', at: 12, clock: 'round' },
      do: [{
        kind: 'spawn', owner: 'C', units: [
          { type: 'hydra', x: 17, y: 3 }, { type: 'werewolf', x: 16, y: 6 },
          { type: 'werewolf', x: 20, y: 5 }, { type: 'elf-archer', x: 15, y: 3 },
          { type: 'elf-archer', x: 19, y: 6 }, { type: 'ogre', x: 18, y: 1 },
          { type: 'gargoyle', x: 14, y: 2 }, { type: 'hellhound', x: 17, y: 5 },
          /* 压轴状态兵：火元素（燃焰：点燃）、诅咒骑士（咒域：相邻护甲 −2） */
          { type: 'fire-elemental', x: 13, y: 5 }, { type: 'cursed-knight', x: 20, y: 4 },
        ],
      }],
    },
    /*
     * ── 困难第 3 星专属：满 30 轮之后的无穷增援（2026-12-30 用户）──────────
     * 只在这个挑战激活时刷：从第 30 轮起**每轮**从坑心周围涌出一大波奇想兵
     * （`repeat: true` + `fired` 自引用 = 每轮各触发一次，见 main-ch2-03-duel 的模板）。
     * 目的：30 轮后不可能靠"再守几轮"赢，只剩"打掉传送石碑"一条路。
     */
    {
      id: 'c03-overflow',
      repeat: true,
      when: {
        all: [
          { kind: 'turn', at: 30, op: '>=', clock: 'round' },
          { kind: 'challenge', id: 'c03-clear' },
          {
            not: {
              all: [
                { kind: 'fired', id: 'c03-overflow-seen' },
                { kind: 'fired', id: 'c03-overflow', times: 1 },
              ],
            },
          },
        ],
      },
      do: [
        {
          kind: 'spawn', owner: 'C', units: [
            { type: 'demon', x: 14, y: 1 }, { type: 'demon', x: 20, y: 1 },
            { type: 'hydra', x: 13, y: 3 }, { type: 'hydra', x: 20, y: 6 },
            { type: 'bone-dragon', x: 15, y: 2 }, { type: 'bone-dragon', x: 19, y: 7 },
            { type: 'evil-dragon-king', x: 17, y: 1 },
            { type: 'night-necromancer', x: 18, y: 2 },
          ],
        },
      ],
    },
    {
      id: 'c03-overflow-seen',
      when: {
        all: [
          { kind: 'turn', at: 30, op: '>=', clock: 'round' },
          { kind: 'challenge', id: 'c03-clear' },
        ],
      },
      do: [{ kind: 'log', text: '陨石坑里的传送石碑开始共鸣，敌人无穷无尽地涌出来。' }],
    },
  ],
  /*
   * 两个目标，组间 or：
   *   1. 守到第 30 轮（`survive`，clock:round）
   *   2. 打掉「传送石碑」（`killTarget`，坑心那块碑）→ 提前胜利
   * 2026-12-30 用户：清光敌人容易出差错，改成打掉石碑。
   */
  goals: [
    { kind: 'survive', seat: 'A', untilTurn: C03_SURVIVE_ROUNDS, clock: 'round', group: 1 },
    { kind: 'killTarget', seat: 'A', unitType: C03_PORTAL_STONE, label: '对方传送石碑', group: 2 },
  ],
  /*
   * 困难三星（2026-12-30 用户定第 3 星）：
   *   ① 城防过半：守下时城血全程不掉一半；
   *   ② 精兵少损：守下时阵亡 ≤6；
   *   ③ 直捣黄龙：守到第 30 轮不算赢——必须打掉坑心的「传送石碑」；且满 30 轮后
   *      每轮会刷一大波敌人（不可能守赢），只剩"打碑"一条路（事件 `c03-overflow`，
   *      由激活挑战触发）。判据：maxRounds 29（第 29 轮及以前打掉碑）+ 禁止 `survive`
   *      那条胜利（`modifier.forbidSurvive`，见 `level-challenges` 与 `rules.ts`
   *      的 `singleGoalWinner`）。
   */
  challenges: [
    {
      id: 'c03-hold',
      title: '城防过半',
      desc: '守下时城池全程损血不超过一半',
      check: { kind: 'holdHalfWall' },
    },
    {
      id: 'c03-loss',
      title: '精兵少损',
      desc: '守下时我方阵亡单位不超过 6 个',
      check: { kind: 'maxLosses', max: 6 },
    },
    {
      id: 'c03-clear',
      title: '直捣黄龙',
      desc: '守到第 30 轮不算赢：必须打掉陨石坑中心的「传送石碑」；满 30 轮后敌人会无穷增援',
      modifier: { forbidSurvive: true },
      check: { kind: 'maxRounds', max: 29 },
    },
  ],
  onlyGoals: true,
};
