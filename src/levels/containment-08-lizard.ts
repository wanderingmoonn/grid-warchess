/**
 * 收容扩展 · 第 8 关「不灭孽蜥」（2027-01-02 第一版；C-8，断头支线）。
 *
 * ── 场景（2027-01-02 用户定）────────────────────────────────────
 * 场上有红蓝两方「人类」：玩家操作红方（A，城在西南）；核心 AI 操作蓝方（B，城在东北）。
 * **蓝方城附近有一只不灭孽蜥**——它不分敌我，蓝方会去打它，它会反打。
 * 玩家要做的：**在不灭孽蜥变得无敌之前阻止蓝方，并活下来**。
 *
 * ── 这关教什么：不灭孽蜥 ───────────────────────────────────────
 *   · 不灭孽蜥（`immortal-lizard`）：20 血 / 1 甲 / 攻 10 / 射 1 / 移 2 / 视 2，认领独立席位 `@immortal-lizard`。
 *   · 死了**原地复活、血翻倍**（20 → 40 → 80 → 160 …），无限次；
 *   · **无限适应**：被打就永久成长——护甲翻倍（1 → 2 → 4 → 8 → 32）、攻击翻倍、移动 +1、射程 +1、
 *     视野 +1、单次没打死 → 下回合攻击次数 +1、对某兵种伤害抗性每次 +25%（4 次完全免疫）……
 *     越打越强、越打越砍不动 → 这就是「变得无敌」。
 *   · AI 优先打「对它伤害账最多」的单位，一回合射程内能打就打满。
 *
 * ── 胜负（2027-01-02 用户定：守 30 轮）──────────────────────────
 *   胜：守到第 `C08_SURVIVE_ROUNDS`（=30）轮（`survive`，clock:round）。
 *   负：红方城被拆、或红方全灭。
 *
 * ── 地图（22×14）────────────────────────────────────────────────
 *   西南角是红方城 (2,11)（2×2）；东北是蓝方城 (15,2)（2×2）；
 *   两城之间 x=13~14 是一条南北向的河（`~`），渡口在 (13..14, 7..8) 浅滩（`s`）；
 *   孽蜥开局在河西岸 (10,6) 的陆地上，离蓝方城 8 格——蓝方兵会先过来打它；
 *   红方城到蓝方城必须先过南边渡口再涉水。
 *
 * ── 困难三星：第一版先占位（用户：不要零损失这类，具体还没想好）────────
 *   ① 民心堡寨：我方城池全程未失守（`noCityLost`）；
 *   ② 精锐敌军：敌军全员生命 +25%、攻击 +15%（`clearWithModifier`）；
 *   ③ 恶兽横行：开局在半路（渡口东岸）多刷一只不灭孽蜥（事件按 `challenge` 条件刷）。
 *   后两颗先用现成判据，等用户定了再换。
 */
import type { LevelDef } from '../core/level.ts';

/** 守到第几轮：守到第 30 轮 = 赢 */
export const C08_SURVIVE_ROUNDS = 30;

/**
 * 22×14。`.` 平原 `f` 森林 `h` 丘陵 `~` 水 `s` 浅滩 `P` 台地 `v` 谷地 `w` 沼泽
 * 红方城 2×2 占 (2,11)~(3,12)；蓝方城 2×2 占 (15,2)~(16,3)；河在 x=13~14，
 * 渡口浅滩在 (13..14, 7..8)。
 */
const ROWS = [
  '..f....h.....~~.h.....', // 0
  '..P.P.f.v.f..~~....h..', // 1
  '.vhhh.f.f....~~....h.h', // 2   蓝方城 (15,2)~(16,3)
  '.h......hPP..~~...h..h', // 3
  '.Pf..whvh..fw~~.....f.', // 4
  'P..........h.~~.......', // 5   孽蜥开局 (10,6) 附近
  '..ff.f.w.f...~~..ffh..', // 6
  '...P.........ss..h.h..', // 7   渡口 (13..14, 7..8)
  '....f......f.ss......w', // 8
  '.P..hP.......~~.ww....', // 9
  '............f~~.v.f.f.', // 10
  '......hfh.wf.~~.PP..w.', // 11  红方城 (2,11)~(3,12)
  'f...........f~~..f....', // 12
  'h.....P.fh...~~..fw.P.', // 13
];

/** 玩家开局（红方，时代 5 起步）：车 + 步兵，摆在城边 */
const PLAYER_OPEN = [
  { type: 'tank', x: 4, y: 11 },
  { type: 'hmg', x: 5, y: 11 },
  { type: 'commando', x: 4, y: 12 },
  { type: 'armoredcar', x: 5, y: 12 },
];

/** 蓝方开局（B 电脑，时代 5 起步）：城边（河岸东侧）4 个正规军，离孽蜥 8~9 格、会先过来打它 */
const BLUE_OPEN = [
  { type: 'tank', x: 16, y: 4 },
  { type: 'tank', x: 17, y: 4 },
  { type: 'rifleman', x: 15, y: 5 },
  { type: 'rifleman', x: 16, y: 5 },
];

/** 「恶兽横行」：困难词条勾选时，在半路（渡口东岸）多刷一只不灭孽蜥 */
export const C08_EXTRA_LIZARDS: Array<{ type: string; x: number; y: number }> = [
  { type: 'immortal-lizard', x: 16, y: 8 },
];

export const containment08Lizard: LevelDef = {
  id: 'level:containment-08-lizard',
  version: 1,
  name: '不灭孽蜥',
  brief: '红蓝两方夹着一只不灭孽蜥。蓝方会去打它，它会越打越强。在不灭孽蜥变得无敌之前阻止蓝方，守到第 30 轮。',
  map: {
    id: 'levelmap:containment-08-lizard',
    name: '不灭孽蜥',
    source: 'builtin',
    w: 22,
    h: 14,
    rows: ROWS,
    citiesA: [{ x: 2, y: 11 }],
    citiesB: [{ x: 15, y: 2 }],
  },
  /* A 玩家（红方）+ B 电脑（蓝方）：两方都有城有兵，会互相打，也会打孽蜥 */
  seats: { count: 2, ai: ['B'] },
  /* 收容包本体 + 信息化（照 C-6/C-7）；四条世界规则子条目显式 forbid */
  expansions: {
    require: ['containment', 'pack-contemporary'],
    forbid: ['halving', 'dawn-time', 'normal', 'death-end'],
  },
  setup: { startEra: 5, firstSide: 'A' },
  deploy: {
    A: PLAYER_OPEN,
    B: BLUE_OPEN,
  },
  events: [
    /* 开局把不灭孽蜥放进场（河西岸 (10,6)）；spawn 后认领 @immortal-lizard 席位 */
    {
      id: 'c08-lizard',
      when: { kind: 'turn', at: 1 },
      do: [{
        kind: 'spawn',
        owner: 'B',
        units: [{ type: 'immortal-lizard', x: 10, y: 6 }],
      }],
    },
    /* 勾「恶兽横行」：在渡口东岸再刷一只 */
    {
      id: 'c08-extra-lizards',
      when: { all: [{ kind: 'turn', at: 1 }, { kind: 'challenge', id: 'c08-beasts' }] },
      do: [{
        kind: 'spawn',
        owner: 'B',
        units: C08_EXTRA_LIZARDS,
      }],
    },
    {
      id: 'c08-hint',
      when: { kind: 'turn', at: 1 },
      do: [{ kind: 'log', text: '蓝方城边有一只不灭孽蜥。它每死一次就翻倍复活、被打得越多越耐打——别让它一直打下去。守到第 30 轮。' }],
    },
  ],
  goals: [{ kind: 'survive', seat: 'A', untilTurn: C08_SURVIVE_ROUNDS, clock: 'round' }],
  onlyGoals: false,
  challenges: [
    {
      id: 'c08-city',
      title: '城池不失',
      desc: '守住我方城池，全程没有城池沦陷',
      check: { kind: 'noCityLost' },
    },
    {
      id: 'c08-elite',
      title: '精锐敌军',
      desc: '敌军全员生命 +25%、攻击 +15%',
      modifier: { enemyHpPct: 25, enemyAtkPct: 15 },
      check: { kind: 'clearWithModifier' },
    },
    {
      id: 'c08-beasts',
      title: '恶兽横行',
      desc: '开局在渡口东岸再多一只不灭孽蜥',
      hint: '额外 1 只不灭孽蜥',
    },
  ],
};
