/**
 * 收容扩展 · 第 1 关「撤离」（2026-12-17）。
 *
 * ── 场景 ────────────────────────────────────────────────────────
 * 横条地图（18×8）。玩家（A）从**西侧**出发，要把**牧民**送进**最东一列**（x=17）的撤离区。
 * 玩家没有城、没有收入：2 辆装甲车 + 1 个步枪兵 + 1 个牧民，就是全部家底。
 *
 * ── 敌人：1 尊「雕像」────────────────────────────────────────────
 * 雕像（100 血 / 100 甲 / 150 攻 / 移 8 / 射 1 / 视 9）站在**地图正中**——
 * 路线上下都被它视野罩住（视野 9），绕不开。它按单兵 AI 追最近的目标。
 *
 * ── 玩家怎么过（这一关教的核心）─────────────────────────────────
 * **「凝视」**：雕像被**敌方视野**罩住时，移动力、攻击都归 0（`statueIsWatched`）。
 * 所以装甲车（视野 5）要上去"盯住"它，牧民趁机从视野圈外挪过去；
 * 反过来，雕像视野 9 也会先看见你——**谁先看见谁**，是这一关的题。
 * 硬拼不行（雕像 150 攻、100 甲，装甲车 54 血挨一下就没）。
 *
 * ── 地形：中间有高低起伏挡视线 ─────────────────────────────────
 * rows 里 `h` 丘陵（高 1）、`^` 高原（高 2）、`v` 谷地（低 -1）。
 * 高度差会挡视线（`terrainBlocksSight`）：站高地看得远、被别人挡；
 * 站谷地视野被削。中间段故意布了几列丘陵/高原，逼你找"看得见雕像 / 不被它看见"的位置。
 *
 * ── 胜负 ─────────────────────────────────────────────────────────
 *    胜：牧民走进最东一列（x=17, y 任意）的撤离区 → `escort` 目标。
 *    负：牧民死亡 / 全灭（cityless）。
 */
import type { LevelDef } from '../core/level.ts';
import { winByTurn } from '../core/level-challenges.ts';

/** 撤离区：最东一列（x=17 整列） */
export const EVAC_ZONE = { x0: 17, y0: 0, x1: 17, y1: 7 } as const;

/**
 * 18×8 地图。
 *   `h` 丘陵(高1) `^` 高原(高2) `v` 谷地(低-1) `.` 平原
 * 中间（x=7~11）布了一片高低起伏，挡出若干"视线死角"；两侧留平地给部队展开。
 */
const ROWS = [
  '........h..h......',
  '...h....h.^^......',
  '....h..vh..h......',
  '.....h..v..h..h...',
  '...h..v...h...^...',
  '....h..vh..h......',
  '...h....h..h..h...',
  '........h..h......',
];

export const containment01Evac: LevelDef = {
  id: 'level:containment-01-evac',
  version: 1,
  name: '撤离',
  brief: '横穿地图。把牧民送到最东一列。不要丢失雕像的视野。',
  map: {
    id: 'levelmap:containment-01-evac',
    name: '撤离',
    source: 'builtin',
    w: 18,
    h: 8,
    rows: ROWS,
    citiesA: [],
    citiesB: [],
  },
  seats: { count: 2, ai: ['B'] },
  /* 兵种来自「收容」扩展包（雕像/装甲车/步枪兵/牧民）：关卡强制开这个包 */
  expansions: { require: ['containment'] },
  setup: { startEra: 4, firstSide: 'A' },
  deploy: {
    /* 玩家西侧起步：2 辆装甲车（视野 5，负责盯雕像）+ 1 步枪兵（range 5，远处帮打）+ 牧民（要护送的） */
    A: [
      { type: 'armoredcar', x: 0, y: 2 },
      { type: 'armoredcar', x: 0, y: 5 },
      { type: 'rifleman', x: 1, y: 3 },
      { type: 'herder', x: 1, y: 4 },
    ],
    /* 雕像：地图正中，视野 9 罩住上下整条走廊 → 绕不开 */
    B: [{ type: 'statue', x: 9, y: 3, aiProfile: 'statue-stalk', aiAutonomy: 1 }],
  },
  goals: [{ kind: 'escort', seat: 'A', zone: EVAC_ZONE, unitType: 'herder', label: '牧民' }],
  /*
   * 困难三星（2026-12-27 用户定）：
   *   ① 速战速决：7 轮内把牧民送进撤离区；
   *   ② 零损通关：我方没有任何单位阵亡（意思和"速战速决"完全一样）；
   *   ③ 敌情不明（玩家看到的名字）：在原雕像东北方向的高原后面再放一尊雕像——
   *      (14,4) 是 `^`（高原，高 2，挡视线），第二尊放它东侧 (15,4)：
   *      站在西边的兵看不见山后那尊，它也不在山前那尊的视线上，得绕过去。
   *      两尊都用和原雕像一样的 `statue-stalk` 单兵 AI。
   *      名字只写"敌人比看上去多"，不把"山后藏像"直接剧透（2026-12-27 用户）。
   */
  challenges: [
    {
      id: 'evac-fast',
      title: '速战速决',
      ...winByTurn(10, '把牧民送进撤离区'),
    },
    {
      id: 'evac-zero-loss',
      title: '零损通关',
      desc: '通关时我方没有任何单位阵亡',
      check: { kind: 'maxLosses', max: 0 },
    },
    {
      id: 'evac-second-statue',
      title: '敌情不明',
      desc: '敌人比看上去多',
      modifier: {
        extraEnemyUnits: [
          { type: 'statue', x: 12, y: 0, aiProfile: 'statue-stalk', aiAutonomy: 1 },
        ],
      },
      check: { kind: 'clearWithModifier' },
    },
  ],
};
