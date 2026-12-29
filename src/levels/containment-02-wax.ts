/**
 * 收容扩展 · 第 2 关「蜡」（2026-12-27 改版）。
 *
 * ── 场景 ────────────────────────────────────────────────────────
 * 玩家（A）在西侧有一座城，要**把场上的增殖蜡像全部杀光**。
 * 地图 22×16：中间一条南北向的河（x=10）把图分成两半，只有两处浅滩渡口
 * （y=2..3 与 y=12..13）能走过去。蜡像在东岸，玩家在西岸，必须过河。
 *
 * ── 这关教什么：两种收容物冲突时，信息深度大的赢 ────────────────
 *   1. 蜡像打掉血的人会「蜡像化」，死了原地变成一只新的蜡像 → 不能硬顶；
 *   2. 蜡像每 3 个自己的回合在相邻空格复制一只 → 不清会越来越多；
 *   3. **全场只剩 1 只蜡像时它「锁血」**（信息深度 100，彻底锁：挨打、毒烧都不掉血）；
 *   4. **法棍**（信息深度 101）：近战打人时让伤害变小的修正（深度比 101 浅的全部）
 *      都不生效 → 101 > 100，拿法棍的近战补最后一刀才能破锁血。
 * 法棍放在地图东北角（离蜡像、离玩家城都最远），要专门绕路去拿。
 *
 * ── 胜负 ─────────────────────────────────────────────────────────
 *   胜：`killTarget`——对手（B 席）的 `wax-effigy` 全部被杀光 → A 赢。
 *   负：A 的城被攻破 / 军队被全灭（普通判负）。
 * 没有时间压力：不设 `waxBelow`、不做 AI 交权。
 *
 * ── 规则书解锁 ───────────────────────────────────────────────────
 * 通关后：蜡像的增殖 / 同化 / 熔甲 / 锁血 + **法棍**（`manual-unlocks.ts`）。
 */
import type { LevelDef } from '../core/level.ts';

/**
 * 22×16。地形字符：`.` 平原  `f` 森林  `h` 丘陵  `~` 水（不可通行）  `s` 浅滩（可通行）
 *
 *   x=10 整列是河；只有 y=2..3 和 y=12..13 是浅滩渡口。
 *   两岸散布丘陵/森林；玩家城在西南 (1,6) 2×2 占地；蜡像在东岸；法棍在东北角 (20,1)。
 */
const ROWS = [
  '.........f~f.........h', // 0
  '..........~..........h', // 1
  '......hh..s..hh.......', // 2
  '......h...s..h....f...', // 3
  '..........~.......f...', // 4
  '........f.~.f.........', // 5
  '........f.~.f.........', // 6
  '..........~.....hh....', // 7
  '..........~...........', // 8
  '......h...~..hh.......', // 9
  '......h...~...h.......', // 10
  '........f.~.f.........', // 11
  '...ff.....s.f.........', // 12
  '..........s...........', // 13
  '.....hh...~....hh.....', // 14
  '..........~...........', // 15
];

/** 法棍摆放的格子（东北角，离蜡像与玩家城都最远） */
export const WAX_BAGUETTE_SPOT = { x: 20, y: 1 } as const;

export const containment02Wax: LevelDef = {
  id: 'level:containment-02-wax',
  version: 3,
  name: '蜡',
  brief: '把地上这些增殖蜡像全部杀光。最后一只打不死——除非你手里有对的东西。',
  map: {
    id: 'levelmap:containment-02-wax',
    name: '蜡',
    source: 'builtin',
    w: 22,
    h: 16,
    rows: ROWS,
    citiesA: [{ x: 1, y: 6 }],
    citiesB: [],
  },
  /* B 无城（只有蜡像） */
  seats: { count: 2, ai: ['B'] },
  /* 兵种来自「收容」扩展包（蜡像 / 法棍）：关卡强制开这个包 */
  expansions: { require: ['containment'] },
  /* 2026-12-28 用户：时代 3 起步打三星太难，改时代 4 起步 */
  setup: { startEra: 4, firstSide: 'A' },
  deploy: {
    /* A 城开局给几个兵（会自己造兵；时代 4 起步） */
    A: [
      { type: 'musketeer', x: 2, y: 6 },
      { type: 'musketeer', x: 2, y: 7 },
      { type: 'halberdier', x: 3, y: 7 },
      { type: 'crossbow', x: 3, y: 6 },
    ],
    /* 蜡像：东岸，2 只（过河才打得到；打剩最后一只时锁血） */
    B: [
      { type: 'wax-effigy', x: 16, y: 6, aiProfile: 'wax-spread', aiAutonomy: 1 },
      { type: 'wax-effigy', x: 16, y: 10, aiProfile: 'wax-spread', aiAutonomy: 1 },
    ],
  },
  /*
   * 法棍：通用「放物品」关卡动作（`drop`，2026-12-27 用户：关卡放物品做成通用动作）。
   * 原来是在 `containment/index.ts` 的 onMatchStart 里按关卡 id 写特例塞进 drops 的——已删。
   * 开局事件（turn at 1）把它摆到东北角 (20,1) 的地上，走近就能捡。
   */
  events: [
    {
      id: 'wax-baguette',
      when: { kind: 'turn', at: 1 },
      do: [{ kind: 'drop', items: [{ id: 'sharpest-baguette', x: WAX_BAGUETTE_SPOT.x, y: WAX_BAGUETTE_SPOT.y }] }],
    },
  ],
  goals: [{ kind: 'killTarget', seat: 'A', unitType: 'wax-effigy', label: '蜡像' }],
  /*
   * 困难三星（2026-12-27 用户定）：
   *   ① 开局多一只蜡像：东岸再摆一只（放在 (16,8)，两只大蜡像中间）；
   *   ② 开局少兵：抽掉开局的一个戟兵（`removePlayerUnits` 从后往前抽）；
   *   ③ 产能过热：每造出某个兵种，该兵种立刻涨价，过自己的回合才回落。
   *
   * 为什么不用默认那几条（2026-12-27 用户）："禁升时代"这关过不去（造兵不升时代打不动），
   * "零损/少损"对靠城产兵硬顶蜡像的关卡也不成立；难的应该是"多了只蜡像 / 少了兵 / 钱不够花"。
   */
  challenges: [
    {
      id: 'wax-extra-effigy',
      title: '多出一只',
      desc: '东岸开局多出一只蜡像',
      modifier: {
        extraEnemyUnits: [
          { type: 'wax-effigy', x: 16, y: 8, aiProfile: 'wax-spread', aiAutonomy: 1 },
        ],
      },
      check: { kind: 'clearWithModifier' },
    },
    {
      id: 'wax-fewer-troops',
      title: '缺兵少将',
      desc: '开局少一个戟兵',
      modifier: { removePlayerUnits: [{ type: 'halberdier', count: 1 }] },
      check: { kind: 'clearWithModifier' },
    },
    {
      id: 'wax-overheat',
      title: '产能过热',
      desc: '同一兵种造出一次后，它立刻变贵，过自己的回合才慢慢回落',
      modifier: { productionOverheat: true },
      check: { kind: 'clearWithModifier' },
    },
  ],
};
