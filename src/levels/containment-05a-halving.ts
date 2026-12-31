/**
 * 收容扩展 · 第 5 关岔路 a「半衰期」（2026-12-30 立，2026-12-31 定稿；C-5a，世界规则关 —— 收容物是「半衰期」）。
 *
 * ── 场景 ────────────────────────────────────────────────────────
 * 一场普通的守城战：A（玩家，城在西南）对 B（电脑，城在东北）。
 * 不同之处只有一个：开了世界规则「半衰期」——每方回合开始、收入结算之后，
 * 这一方的**所有资源减半**（向下取整，1 变 0）。敌我双方都吃这条规矩。
 *
 * ── 这关教什么（作者 2026-12-30 定）──────────────────────────────
 *   · 钱在缩水：攒着不花，每回合就被砍半 → 逼你每回合把钱花出去、把兵造出来；
 *   · 守到第 `C05A_SURVIVE_ROUNDS`（=30）轮活着，或者占领敌城提前取胜；
 *   · 守城关，不是「收容」关：不用把半衰期怎么样，只要在它手底下守住。
 *
 * ── 地图（20×16）────────────────────────────────────────────────
 *   玩家城在西南 (2,12)（离左边缘 2 格），敌城在东北 (16,2)；中间是开阔地
 *   + 零散丘陵/森林（不挡路，只是自然地形）。
 *
 * ── 胜负 ─────────────────────────────────────────────────────────
 *   胜：守到第 30 轮（`survive`，clock:round）**或**占领敌城提前取胜（`takeCity` 目标，组间 or）。
 *   负：城被攻破、或玩家全灭（普通判负，`onlyGoals` 只关「我能赢」不关「我会输」）。
 *
 * ── 困难三星（2026-12-31 作者定；标题一律 4 字）──────────────────────
 *   ① 围魏救赵：**占领敌城**就提前取胜（`takeCity` 目标 + `takeCityAll` 判据）——
 *      守到轮数照常算赢；可一旦敌方城被打掉/占领，就只认占城（`forbidSurviveOn: 'takeCity'`）；
 *   ② 痛击来敌：**一轮内**击杀 3 个敌军（`killWindow` count 3 / withinTurns 3）；
 *   ③ 备战充足：**任意一回合**的收入结算不少于 `C05A_KEEP_MIN` 金（`incomeMin`，看增量不看存量）。
 */
import type { LevelDef } from '../core/level.ts';

/** 守到第几轮：守到第 30 轮 = 赢 */
export const C05A_SURVIVE_ROUNDS = 30;

/** 「备战充足」：单回合金币收入的下限（`incomeMin`）——看每回合挣了多少（增量），不看手里剩多少（存量） */
export const C05A_KEEP_MIN = 500;

/**
 * 20×16。`.` 平原 `f` 森林 `h` 丘陵。玩家城 2×2 占 (2,12)~(3,13)；
 * 敌城 2×2 占 (16,2)~(17,3)。
 */
const ROWS = [
  '....................', // 0
  '....................', // 1
  '....................', // 2  敌城 (16,2)~(17,3)
  '....................', // 3
  '...h................', // 4
  '...hh...............', // 5
  '....................', // 6
  '....................', // 7
  '..............h.....', // 8
  '....................', // 9
  '.....ff.............', // 10
  '....................', // 11
  '....................', // 12 玩家城 (2,12)~(3,13)
  '....................', // 13
  '....................', // 14
  '....................', // 15
];

/**
 * 玩家开局兵（照 C-4：初始时代 5、不低于时代 4、带空军）：
 * 坦克 / 重机枪组 / 突击队 / 装甲车 + 强击机 / 活塞战斗机。都在城边、不挡路。
 */
const PLAYER_OPEN = [
  { type: 'tank', x: 4, y: 12 },
  { type: 'hmg', x: 5, y: 12 },
  { type: 'commando', x: 4, y: 11 },
  { type: 'armoredcar', x: 5, y: 11 },
  { type: 'af_sturmovik', x: 3, y: 11 },
  { type: 'af_fighter', x: 3, y: 13 },
];

/** 敌方开局兵（电脑 B）：守在自己城边，不会开局就冲过来 */
const ENEMY_OPEN = [
  { type: 'tank', x: 15, y: 3 },
  { type: 'hmg', x: 14, y: 3 },
  { type: 'commando', x: 15, y: 4 },
  { type: 'armoredcar', x: 14, y: 4 },
  { type: 'af_fighter', x: 16, y: 4 },
];

export const containment05aHalving: LevelDef = {
  id: 'level:containment-05a-halving',
  version: 1,
  name: '半衰期',
  brief: '城还在，账本却一天比一天薄。守到第 30 轮，学会怎么在缩水的世界里过日子。',
  map: {
    id: 'levelmap:containment-05a-halving',
    name: '半衰期',
    source: 'builtin',
    w: 20,
    h: 16,
    rows: ROWS,
    citiesA: [{ x: 2, y: 12 }],
    citiesB: [{ x: 16, y: 2 }],
  },
  /* A 玩家 + B 电脑（两席的普通守城对局） */
  seats: { count: 2, ai: ['B'] },
  /*
   * 只开「半衰期」这一条世界规则子条目（`halving`）——收容包本体由它带进来
   * （`resolveExpansionSelection`：子条目的前置包会一并生效）。另外开「空军」和
   * 「信息化」包（开局有空军、可升级时代 6，照 C-4 的规格）。
   * 别的世界规则（破晓之时/常态/死亡终结）不写 forbid——它们没被 require 就不会开。
   */
  expansions: {
    require: ['halving', 'air', 'pack-contemporary'],
    forbid: ['dawn-time', 'normal', 'death-end'],
  },
  setup: { startEra: 5, firstSide: 'A' },
  deploy: {
    A: PLAYER_OPEN,
    B: ENEMY_OPEN,
  },
  /*
   * 两个目标（组间 or）：
   *   1. 守到第 30 轮（`survive`，clock:round）；
   *   2. **占领敌城**（`takeCity`，`capture: true`：必须占领，打塌不算）→ 提前取胜。
   */
  goals: [
    { kind: 'survive', seat: 'A', untilTurn: C05A_SURVIVE_ROUNDS, clock: 'round', group: 1 },
    { kind: 'takeCity', seat: 'A', target: 'B', which: 'all', capture: true, label: '敌方城池', group: 2 },
  ],
  /*
   * 困难三星（标题一律 4 字）：
   *   ① 围魏救赵：占领敌城提前取胜（`takeCityAll` 判据 + `forbidSurviveOn: 'takeCity'`）——
   *      占了敌城之后，守到第 30 轮不再算赢；
   *   ② 痛击来敌：一轮内击杀 3 个敌军（`killWindow` 3 / 3）；
   *   ③ 备战充足：任意一回合的收入结算不少于 C05A_KEEP_MIN 金（`incomeMin`，增量）。
   */
  challenges: [
    {
      id: 'c05a-take',
      title: '围魏救赵',
      desc: '占领敌城：占领敌城提前取胜；占了敌城之后守到轮数不再算赢',
      modifier: { forbidSurviveOn: 'takeCity' },
      check: { kind: 'takeCityAll' },
    },
    {
      id: 'c05a-kill',
      title: '痛击来敌',
      desc: '一轮内击杀 3 个敌军',
      check: { kind: 'killWindow', count: 3, withinTurns: 3 },
    },
    {
      id: 'c05a-keep',
      title: '备战充足',
      desc: `任意一回合的收入不少于 ${C05A_KEEP_MIN} 金`,
      check: { kind: 'incomeMin', min: C05A_KEEP_MIN },
    },
  ],
  onlyGoals: true,
};
