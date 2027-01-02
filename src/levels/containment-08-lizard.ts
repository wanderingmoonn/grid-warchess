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
 *   · 它砸城：攻 10 打不动时代 5 城的护甲 12（0 伤害）——但砸城不破防也触发「攻击翻倍」
 *     （2027-01-02 加 `onSiegeStrike` 钩子 + 攻城伤害乘 atkMul），几刀之后就能砸出伤害、拆城。
 *
 * ── 胜负（2027-01-02 用户定：守 30 轮）──────────────────────────
 *   胜：守到第 `C08_SURVIVE_ROUNDS`（=30）轮（`survive`，clock:round）。
 *   负：红方城被拆、或红方全灭（城毁 + 兵光）。
 *   · 红方兵被打光、只剩城 → 不算败（`seats.keepStandingWithCity: ['A']`：城在就还能造兵）——
 *     否则按默认规则「兵光=被清光」会判孽蜥赢，变成「只打败蓝方就被判输」。用户 2027-01-02：
 *     「只要不是只打败蓝方就蜥蜴赢就行了；孽蜥打败蓝方后又打败红方最后胜利，没问题」。
 *   · 蓝方出局本身不判孽蜥赢；红方城被毁（地狱般的孽蜥或蓝方干的）才判负。
 *
 * ── 地图（22×14）────────────────────────────────────────────────
 *   西南角是红方城 (2,11)（2×2）；东北是蓝方城 (15,2)（2×2）；
 *   两城之间 x=13~14 是一条南北向的河（`~`），渡口在 (13..14, 7..8) 浅滩（`s`）；
 *   孽蜥开局在**河东岸（蓝方一侧）** (18,8) 的陆地上（2027-01-02 用户：蜥蜴放到河对岸蓝方一侧）；
 *   红方城到蓝方城必须先过南边渡口再涉水。
 *
 * ── 困难三星（2027-01-02 用户改）────────────────────────────────
 *   ① 久守不怠：多守 `C08_EXTRA_ROUNDS`（10）轮（守到第 40 轮才算赢；`modifier.extraSurviveRounds`）。
 *      （原「城池不失」太难，用户 2027-01-02 19:12 换成「多守 10 轮」）
 *   ② 精锐敌军：敌军全员生命 +25%、攻击 +15%（`clearWithModifier`）；
 *   ③ 流毒无穷：勾上后要求「不灭孽蜥被击杀不到 `C08_POISON_KILLS`（5）次」——
 *      它每死一次就翻倍复活、越打越强；被打死 5 次就算失星（「孽蜥已变得几乎无敌」）。
 *      用 `avoidEvent` 判：重复计数事件 `c08-liz-died` + 阈值事件 `c08-liz-died-5`。
 *      （原来的「恶兽横行：多刷一只孽蜥」太难，用户换掉。）
 *
 * ── 开局配置（2027-01-02 19:12 用户定）──────────────────────────
 *   · 扩展包：收容 + 信息化 + **空军**（`air`）+ **时代军备**（`era-arms`）——多几种兵种对策孽蜥
 *     （它按攻击者兵种长伤害抗性，换兵种打才有用）；
 *   · 玩家开局多给时代 6 经济单位：5 个物流中心（`ct_logistics`，平原产 62 金）放在城边。
 */
import type { LevelDef } from '../core/level.ts';

/** 守到第几轮：守到第 30 轮 = 赢 */
export const C08_SURVIVE_ROUNDS = 30;

/** 「久守不怠」：多守这么多轮才判赢 */
export const C08_EXTRA_ROUNDS = 10;

/** 「流毒无穷」：孽蜥被击杀达到这个次数 → 失星（变得几乎无敌） */
export const C08_POISON_KILLS = 5;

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
  'P..........h.~~.......', // 5
  '..ff.f.w.f...~~..ffh..', // 6
  '...P.........ss..h.h..', // 7   渡口 (13..14, 7..8)
  '....f......f.ss......w', // 8   孽蜥开局 (18,8)（东岸）
  '.P..hP.......~~.ww....', // 9
  '............f~~.v.f.f.', // 10
  '......hfh.wf.~~.PP..w.', // 11  红方城 (2,11)~(3,12)
  'f...........f~~..f....', // 12
  'h.....P.fh...~~..fw.P.', // 13
];

/** 玩家开局（红方，时代 5 起步，开时代军备 + 空军）：车 + 步兵，摆在城边 */
const PLAYER_OPEN = [
  { type: 'tank', x: 4, y: 11 },
  { type: 'hmg', x: 5, y: 11 },
  { type: 'commando', x: 4, y: 12 },
  { type: 'armoredcar', x: 5, y: 12 },
  /* 时代 6 经济单位（2027-01-02 用户：开局多放几个给玩家方）：物流中心，平原产 62 金 */
  { type: 'ct_logistics', x: 2, y: 10 },
  { type: 'ct_logistics', x: 3, y: 10 },
  { type: 'ct_logistics', x: 4, y: 10 },
  { type: 'ct_logistics', x: 0, y: 11 },
  { type: 'ct_logistics', x: 1, y: 10 },
];

/** 蓝方开局（B 电脑，时代 5 起步）：城边 4 个正规军 */
const BLUE_OPEN = [
  { type: 'tank', x: 16, y: 4 },
  { type: 'tank', x: 17, y: 4 },
  { type: 'rifleman', x: 15, y: 5 },
  { type: 'rifleman', x: 16, y: 5 },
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
  seats: {
    count: 2,
    ai: ['B'],
    /* 红方兵被打光只剩城 → 不算败（还能造兵守到第 30 轮）；城被拆才算红方败 */
    keepStandingWithCity: ['A'],
  },
  /* 收容 + 信息化 + 空军 + 时代军备（2027-01-02 用户：必开空军/时代军备，多兵种对策孽蜥）；四条世界规则子条目显式 forbid */
  expansions: {
    require: ['containment', 'pack-contemporary', 'air', 'era-arms'],
    forbid: ['halving', 'dawn-time', 'normal', 'death-end'],
  },
  setup: { startEra: 5, firstSide: 'A' },
  deploy: {
    A: PLAYER_OPEN,
    B: BLUE_OPEN,
  },
  events: [
    /* 开局把不灭孽蜥放进场（河东岸 (18,8)，蓝方一侧）；spawn 后认领 @immortal-lizard 席位 */
    {
      id: 'c08-lizard',
      when: { kind: 'turn', at: 1 },
      do: [{
        kind: 'spawn',
        owner: 'B',
        units: [{ type: 'immortal-lizard', x: 18, y: 8 }],
      }],
    },
    {
      id: 'c08-hint',
      when: { kind: 'turn', at: 1 },
      do: [{ kind: 'log', text: '河东岸蓝方那一侧有一只不灭孽蜥。它每死一次就翻倍复活、被打得越多越耐打——别让它一直打下去。守到第 30 轮。' }],
    },
    /* 「流毒无穷」计数：孽蜥每被击杀一次（死亡即复活、血量翻倍）计一次 */
    {
      id: 'c08-liz-died',
      repeat: true,
      when: { kind: 'unitDied', type: 'immortal-lizard' },
      do: [{ kind: 'log', text: '不灭孽蜥倒下了——血翻倍，又站了起来。' }],
    },
    /* 孽蜥被击杀达到 C08_POISON_KILLS 次 → 触发阈值事件（「流毒无穷」判据看它有没有触发） */
    {
      id: 'c08-liz-died-5',
      when: { kind: 'fired', id: 'c08-liz-died', times: C08_POISON_KILLS },
      do: [{ kind: 'log', text: '不灭孽蜥已经倒下又站起好几回——它变得几乎无敌了。' }],
    },
  ],
  goals: [{ kind: 'survive', seat: 'A', untilTurn: C08_SURVIVE_ROUNDS, clock: 'round' }],
  onlyGoals: false,
  challenges: [
    {
      id: 'c08-hold',
      title: '久守不怠',
      desc: `多守 ${C08_EXTRA_ROUNDS} 轮——守到第 ${C08_SURVIVE_ROUNDS + C08_EXTRA_ROUNDS} 轮才算赢（比正常多熬 ${C08_EXTRA_ROUNDS} 轮）`,
      modifier: { extraSurviveRounds: C08_EXTRA_ROUNDS },
      check: { kind: 'clearWithModifier' },
    },
    {
      id: 'c08-elite',
      title: '精锐敌军',
      desc: '敌军全员生命 +25%、攻击 +15%',
      modifier: { enemyHpPct: 25, enemyAtkPct: 15 },
      check: { kind: 'clearWithModifier' },
    },
    {
      id: 'c08-poison',
      title: '流毒无穷',
      desc: `别让不灭孽蜥被击杀 ${C08_POISON_KILLS} 次——它每死一次就翻倍复活、越打越强，被击杀 ${C08_POISON_KILLS} 次后就几乎无敌了`,
      hint: `孽蜥被击杀满 ${C08_POISON_KILLS} 次失星`,
      check: { kind: 'avoidEvent', eventId: 'c08-liz-died-5', progress: ['孽蜥还没变无敌', '孽蜥已几乎无敌'] },
    },
  ],
};
