/**
 * 收容扩展 · 第 4 关「血池」（2026-12-30 首稿；C-4，地形关 —— 收容物是「献祭池」）。
 *
 * ── 场景 ────────────────────────────────────────────────────────
 * 玩家守城。地图中间有一片**献祭池**（`Z`，地形型收容物），把战场分成左右两半；
 * 敌人（B 席，无城、电脑）从东北方向来打城。池子会自己「长」：一片连续池子连续
 * 3 回合没杀到人 → 随机往外扩 1 格；连续 9 回合没杀到人 → 冒出一只「收割者」
 * （飞行、攻 40 / 甲 8 / 血 190 / 射程 4 / 视野 11、走过的格子都变池子）。
 * 谁都有可能在池子上：踩上去又走出去不死，但**回合结束时还站在池上的地面单位**
 * 会吃「最大生命 101% 的无视护甲伤害」（基本即死；空中/水上不受影响）。
 *
 * ── 这关教什么（作者 2026-12-30 定）──────────────────────────────
 *   · 让玩家**自己摸索**献祭池的规律——不教「拿敌人喂池子」之类的复杂操作；
 *   · 目标就一条：**守到第 N 轮活着**（`survive`，不设别的胜利条件）；
 *   · 困难星之一是「若干轮后池子范围不扩大到一定程度」。
 *
 * ── 地图（20×14）────────────────────────────────────────────────
 *   池子是一条竖向的带子（x=9~11, y=4~9，**18 格**）+ 外围一小块（x=13, y=7）；
 *   玩家城在西南 (0,12)；敌人从东北角来；`h` 丘陵散布在池子两侧和城外。
 *
 * ── 胜负 ─────────────────────────────────────────────────────────
 *   胜：守到第 `C04_SURVIVE_ROUNDS`（=30）轮。
 *   负：城被攻破、或玩家全灭（普通判负，`onlyGoals` 只关「我能赢」不关「我会输」）。
 *
 * ── 困难三星（2026-12-30 作者定）──────────────────────────────────
 *   ① 血池别长太大：整局献祭池最高格数不超过 `C04_POOL_MAX`（=40）格（`terrainMax` 判据，看历史峰值）；
 *   ② 开局收割者：开局就多一只「收割者」在场上（`extraEnemyUnits` + 收割者的单兵 AI）；
 *   ③ 崎岖难行：开局把平原变丘陵（`terrainBoost`），通往池子的路更难走。
 */
import type { LevelDef } from '../core/level.ts';

/** 守到第几轮：守到第 30 轮 = 赢 */
export const C04_SURVIVE_ROUNDS = 30;

/**
 * 血池别长太大：献祭池格数上限（整局历史峰值 ≤ 这个数）。
 * 初始 19 格；30 轮里会自己长（普通局 AI 模拟 3 个种子约 22~46 格；
 * 带「开局收割者」+「崎岖难行」时 37~61 格）——40 是「普通打法勉强过、乱放不管就不过」的档，
 * 具体数值等实机再调。
 */
export const C04_POOL_MAX = 40;

/**
 * 20×14。`.` 平原 `f` 森林 `h` 丘陵 `v` 谷地 `Z` 献祭池（`passage: 'both'` 可走可站）。
 * 池子：竖带 x=9~11 × y=4~9（18 格）+ (13,7) 一格；玩家城 2×2 占 (0,12)~(1,13)。
 */
const ROWS = [
  '............hh......', // 0
  '.......h....h.......', // 1
  '......h..h..........', // 2
  '............h.......', // 3
  '.........ZZZ....h...', // 4
  '....h....ZZZ........', // 5
  '.........ZZZ.....h..', // 6
  '.........ZZZ.Z......', // 7
  '.........ZZZ...h....', // 8
  '....h....ZZZ........', // 9
  '....f...............', // 10
  '.........h..h.......', // 11
  '....................', // 12
  '..h.................', // 13
];

/**
 * 玩家开局兵（本体兵，时代 4：火枪兵/戟兵/弩手）。
 * 守城用的 4 个兵摆在城边，不挡池子。
 */
const PLAYER_OPEN = [
  { type: 'musketeer', x: 2, y: 12 },
  { type: 'musketeer', x: 3, y: 12 },
  { type: 'halberdier', x: 2, y: 11 },
  { type: 'crossbow', x: 3, y: 11 },
];

/**
 * 开局收割者的落点（池子上的一格，空着没兵）。困难「开局收割者」把它摆在这。
 * 收割者用兵种自带的单兵 AI（`sacrifice-pool-reaper`）：见人就追、看不见就随机游走。
 */
export const C04_OPEN_REAPER_AT = { x: 10, y: 6 } as const;

export const containment04Pool: LevelDef = {
  id: 'level:containment-04-pool',
  version: 1,
  name: '血池',
  brief: '城外多了一片血红色的池子。池子会自己长。守住就够了，别让人掉进去。',
  map: {
    id: 'levelmap:containment-04-pool',
    name: '血池',
    source: 'builtin',
    w: 20,
    h: 14,
    rows: ROWS,
    citiesA: [{ x: 0, y: 12 }],
    citiesB: [],
  },
  /* 2 席：A 玩家（有城）、B 敌人（无城、电脑、从东北来） */
  seats: { count: 2, ai: ['B'] },
  /* 地形型收容物「献祭池」来自收容包；本关没有别的扩展要禁 */
  expansions: { require: ['containment'] },
  setup: { startEra: 4, firstSide: 'A' },
  /*
   * 敌人（B 席，无城）的 AI 旋钮（照 C-3 的经验）：不加的话无城席位的 AI 会「压到射程外就不动」；
   * pressure 3 = 督战推进 + 朝目标推进分随回合加码；riskAversion 0.2 = 愿意用伤亡换推进。
   */
  ai: { riskAversion: 0.2, cohesion: 0, appetite: 3, pressure: 3 },
  deploy: {
    A: PLAYER_OPEN,
    B: [
      { type: 'militia', x: 17, y: 2 },
      { type: 'militia', x: 18, y: 3 },
      { type: 'archer', x: 16, y: 1 },
      { type: 'knight', x: 17, y: 4 },
    ],
  },
  events: [
    /* 第 6 轮补一小波（很稀：守城有压力，又不至于把池子的戏抢走） */
    {
      id: 'c04-wave-2',
      when: { kind: 'turn', at: 6, clock: 'round' },
      do: [{
        kind: 'spawn', owner: 'B', units: [
          { type: 'militia', x: 18, y: 1 }, { type: 'militia', x: 19, y: 2 },
          { type: 'archer', x: 16, y: 3 },
        ],
      }],
    },
    /* 第 12 轮再补一波 */
    {
      id: 'c04-wave-3',
      when: { kind: 'turn', at: 12, clock: 'round' },
      do: [{
        kind: 'spawn', owner: 'B', units: [
          { type: 'knight', x: 18, y: 1 }, { type: 'militia', x: 17, y: 2 },
          { type: 'archer', x: 19, y: 3 },
        ],
      }],
    },
    /* 第 18 轮再补一波 */
    {
      id: 'c04-wave-4',
      when: { kind: 'turn', at: 18, clock: 'round' },
      do: [{
        kind: 'spawn', owner: 'B', units: [
          { type: 'knight', x: 17, y: 2 }, { type: 'knight', x: 18, y: 3 },
          { type: 'archer', x: 16, y: 1 },
        ],
      }],
    },
    /* 第 24 轮最后一波 */
    {
      id: 'c04-wave-5',
      when: { kind: 'turn', at: 24, clock: 'round' },
      do: [{
        kind: 'spawn', owner: 'B', units: [
          { type: 'knight', x: 18, y: 1 }, { type: 'militia', x: 17, y: 2 },
          { type: 'archer', x: 19, y: 3 }, { type: 'militia', x: 16, y: 3 },
        ],
      }],
    },
  ],
  /*
   * 胜利只有一条：守到第 30 轮活着（`survive`，clock:round）。
   * 2026-12-30 用户：「献祭池就让玩家自己摸索其规律，若干回合后活着就行了」。
   */
  goals: [
    { kind: 'survive', seat: 'A', untilTurn: C04_SURVIVE_ROUNDS, clock: 'round' },
  ],
  /*
   * 困难三星（2026-12-30 作者定）：
   *   ① 血池别长太大：到结算时献祭池格数不超过 `C04_POOL_MAX`（新判据 `terrainMax`）——
   *      「若干轮后献祭池范围不扩大到一定程度」；
   *   ② 开局收割者：开局多一只「收割者」在池子上（`extraEnemyUnits` + 它自己的单兵 AI）；
   *   ③ 崎岖难行：开局把平原变丘陵（`terrainBoost`），通往池子的路更难走。
   */
  challenges: [
    {
      id: 'c04-pool',
      title: '血池别长太大',
      desc: `到结算时献祭池不超过 ${C04_POOL_MAX} 格`,
      check: { kind: 'terrainMax', terrain: 'sacrifice-pool', max: C04_POOL_MAX },
    },
    {
      id: 'c04-reaper',
      title: '开局收割者',
      desc: '开局就多一只收割者在池子上',
      modifier: {
        extraEnemyUnits: [
          { type: 'reaper', x: C04_OPEN_REAPER_AT.x, y: C04_OPEN_REAPER_AT.y, aiProfile: 'sacrifice-pool-reaper', aiAutonomy: 1 },
        ],
      },
    },
    {
      id: 'c04-rough',
      title: '崎岖难行',
      desc: '开局把平原变成丘陵：通往献祭池的路更难走',
      modifier: { terrainBoost: [{ from: 'plain', to: 'hill' }] },
    },
  ],
  onlyGoals: true,
};
