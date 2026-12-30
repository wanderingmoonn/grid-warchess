/**
 * 收容扩展 · 第 4 关「血池」（2026-12-30；C-4，地形关 —— 收容物是「献祭池」）。
 *
 * ── 场景 ────────────────────────────────────────────────────────
 * 玩家守城。地图**东侧**有一片**4×4 的献祭池**（`Z`，地形型收容物），离玩家城很远；
 * 带「崎岖难行」时池子**外面 5 层**全变成丘陵/森林/沼泽/浅流，像一圈厚墙把它围住。
 * 敌人（B 席，无城、电脑）从东北角来打城。
 * 池子会自己「长」：一片连续池子连续 3 回合没杀到人 → 随机往外扩 1 格；连续 9 回合没杀到人
 * → 冒出一只「收割者」（飞行、攻 40 / 甲 8 / 血 190 / 射程 4 / 视野 11、走过的格子都变池子）。
 * 谁都有可能在池子上：踩上去又走出去不死，但**回合结束时还站在池上的地面单位**会吃
 * 「最大生命 101% 的无视护甲伤害」（基本即死；空中/水上不受影响）。
 *
 * ── 这关教什么（作者 2026-12-30 定）──────────────────────────────
 *   · 让玩家**自己摸索**献祭池的规律——不教「拿敌人喂池子」之类的复杂操作；
 *   · 目标就一条：**守到第 N 轮活着**（`survive`，不设别的胜利条件）；
 *   · 困难星之一是「若干轮后池子范围不扩大到一定程度」。
 *
 * ── 地图（26×16）────────────────────────────────────────────────
 *   池子在东侧：**4×4**（x=19~22, y=5~8，**16 格**）；玩家城在西南 (0,12)；
 *   敌人从东北角来。池子周围平时是平原，带「崎岖难行」时池子外面 5 层全变难走地形
 *   （`terrainBoost` 的 `ring`：到池心 (21,7) 的方环距离 2~6）。
 *
 * ── 胜负 ─────────────────────────────────────────────────────────
 *   胜：守到第 `C04_SURVIVE_ROUNDS`（=30）轮。
 *   负：城被攻破、或玩家全灭（普通判负，`onlyGoals` 只关「我能赢」不关「我会输」）。
 *
 * ── 困难三星（2026-12-30 作者定；标题一律 4 字）────────────────────
 *   ① 池子别长：整局献祭池最高格数不超过 `C04_POOL_MAX` 格（`terrainMax` 判据，看历史峰值）；
 *   ② 开局收割：开局就多一只「收割者」在池子上（`extraEnemyUnits` + 收割者的单兵 AI）；
 *   ③ 崎岖难行：**围着血池往外 5 层**全变难走（`terrainBoost` 的 `ring`：以池心
 *      (21,7) 为中心、方环距离 2~6 的格子 → 丘陵/森林/沼泽/浅流混合），把池子围成一圈
 *      绕不过去的墙；墙外不动。
 */
import type { LevelDef } from '../core/level.ts';

/** 守到第几轮：守到第 30 轮 = 赢 */
export const C04_SURVIVE_ROUNDS = 30;

/**
 * 池子别长：献祭池格数上限（整局历史峰值 ≤ 这个数；初始 16 格）。
 * 数值按 AI 模拟先定，实机再调。
 */
export const C04_POOL_MAX = 40;

/**
 * 血池的 4×4 区域（左上角），用于「崎岖难行」的方环中心与开局收割者落点。
 * 池子占 x=19~22、y=5~8（**16 格**）。
 */
export const C04_POOL_AT = { x: 19, y: 5, w: 4, h: 4 } as const;

/** 方环中心（池子的几何中心，取整：池子右下中央那一格） */
export const C04_POOL_CENTER = { x: 21, y: 7 } as const;

/**
 * 26×16。`.` 平原 `f` 森林 `h` 丘陵 `s` 浅流 `w` 沼泽 `Z` 献祭池。
 * 池子：x=19~22 × y=5~8（**4×4 = 16 格**），在东侧；玩家城 2×2 占 (0,12)~(1,13)。
 * 平时整张图基本是平原——难走地形由困难「崎岖难行」在池子外圈 5 层现铺（`ring`）。
 */
const ROWS = [
  '..........................', // 0
  '..........................', // 1
  '..........................', // 2
  '..........................', // 3
  '..........................', // 4
  '...................ZZZZ...', // 5
  '...................ZZZZ...', // 6
  '...................ZZZZ...', // 7
  '...................ZZZZ...', // 8
  '..........................', // 9
  '..........................', // 10
  '..........................', // 11
  '..........................', // 12
  '..........................', // 13
  '..........................', // 14
  '..........................', // 15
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
 * 「崎岖难行」：围着血池往外 **5 层**（`terrainBoost` 的 `ring`）。
 * 以池心 `C04_POOL_CENTER` 为中心、方环距离（切比雪夫 `max(|dx|,|dy|)`）**2~6** 的格子
 * 全改成难走地形（池子自己 d≤1，不动）：远离池子的房/城/平原不碰——
 * 想进池子只能穿这 5 层，绕不开。
 * 四条按 (x + 2y) 的模数分工，混出 丘陵 / 森林 / 沼泽 / 浅流：
 *   · (x+2y) 偶  → 丘陵；  · (x+2y)%3==2 → 森林；  · %5==1 → 沼泽；  · %7==3 → 浅流；
 *   都不中 → 还是丘陵（兜底）。
 */
export const C04_POOL_RING = { at: [C04_POOL_CENTER.x, C04_POOL_CENTER.y] as [number, number], min: 2, max: 6 } as const;

/**
 * 开局收割者的落点（池子上的一格，空着没兵）。困难「开局收割」把它摆在这。
 * 收割者用兵种自带的单兵 AI（`sacrifice-pool-reaper`）：见人就追、看不见就随机游走。
 */
export const C04_OPEN_REAPER_AT = { x: 21, y: 7 } as const;

export const containment04Pool: LevelDef = {
  id: 'level:containment-04-pool',
  version: 1,
  name: '血池',
  brief: '城外多了一片血红色的池子。池子会自己长。守住就够了，别让人掉进去。',
  map: {
    id: 'levelmap:containment-04-pool',
    name: '血池',
    source: 'builtin',
    w: 26,
    h: 16,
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
      { type: 'militia', x: 23, y: 2 },
      { type: 'militia', x: 24, y: 3 },
      { type: 'archer', x: 22, y: 1 },
      { type: 'knight', x: 23, y: 4 },
    ],
  },
  events: [
    /* 第 6 轮补一小波（很稀：守城有压力，又不至于把池子的戏抢走） */
    {
      id: 'c04-wave-2',
      when: { kind: 'turn', at: 6, clock: 'round' },
      do: [{
        kind: 'spawn', owner: 'B', units: [
          { type: 'militia', x: 24, y: 1 }, { type: 'militia', x: 25, y: 2 },
          { type: 'archer', x: 22, y: 3 },
        ],
      }],
    },
    /* 第 12 轮再补一波 */
    {
      id: 'c04-wave-3',
      when: { kind: 'turn', at: 12, clock: 'round' },
      do: [{
        kind: 'spawn', owner: 'B', units: [
          { type: 'knight', x: 24, y: 1 }, { type: 'militia', x: 23, y: 2 },
          { type: 'archer', x: 25, y: 3 },
        ],
      }],
    },
    /* 第 18 轮再补一波 */
    {
      id: 'c04-wave-4',
      when: { kind: 'turn', at: 18, clock: 'round' },
      do: [{
        kind: 'spawn', owner: 'B', units: [
          { type: 'knight', x: 23, y: 2 }, { type: 'knight', x: 24, y: 3 },
          { type: 'archer', x: 22, y: 1 },
        ],
      }],
    },
    /* 第 24 轮最后一波 */
    {
      id: 'c04-wave-5',
      when: { kind: 'turn', at: 24, clock: 'round' },
      do: [{
        kind: 'spawn', owner: 'B', units: [
          { type: 'knight', x: 24, y: 1 }, { type: 'militia', x: 23, y: 2 },
          { type: 'archer', x: 25, y: 3 }, { type: 'militia', x: 16, y: 3 },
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
   * 困难三星（2026-12-30 作者定；标题一律 4 字）：
   *   ① 池子别长（`c04-pool`）：整局献祭池最高格数不超过 `C04_POOL_MAX`（新判据 `terrainMax`，看历史峰值）；
   *   ② 开局收割（`c04-reaper`）：开局多一只「收割者」在池子上（`extraEnemyUnits` + 它自己的单兵 AI）；
   *   ③ 崎岖难行（`c04-rough`）：`terrainBoost` 的 `ring` 围着血池往外 **5 层**
   *      （`C04_POOL_RING`：到池心方环距离 2~6）全变成丘陵 / 森林 / 沼泽 / 浅流混合，
   *      像一圈厚墙把池子围死；墙外（城、东北角）不动。
   */
  challenges: [
    {
      id: 'c04-pool',
      title: '池子别长',
      desc: `整局献祭池最高不超过 ${C04_POOL_MAX} 格`,
      check: { kind: 'terrainMax', terrain: 'sacrifice-pool', max: C04_POOL_MAX },
    },
    {
      id: 'c04-reaper',
      title: '开局收割',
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
      desc: '围着血池往外 5 层全是难走地形：丘陵、森林、沼泽、浅流',
      modifier: {
        terrainBoost: [
          /* 围着池心 `C04_POOL_RING.at` 方环距离 2~6 的平原，按模数分工混出四种地形。 */
          { from: 'plain', to: 'hill', ring: C04_POOL_RING, when: { mod: [2, 0] } },
          { from: 'plain', to: 'forest', ring: C04_POOL_RING, when: { mod: [3, 2] } },
          { from: 'plain', to: 'marsh', ring: C04_POOL_RING, when: { mod: [5, 1] } },
          { from: 'plain', to: 'shallow', ring: C04_POOL_RING, when: { mod: [7, 3] } },
          /* 没被上面模数选中的也变成丘陵（兜底，保证 5 层里全是难走地形） */
          { from: 'plain', to: 'hill', ring: C04_POOL_RING },
        ],
      },
    },
  ],
  onlyGoals: true,
};
