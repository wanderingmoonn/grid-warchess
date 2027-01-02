/**
 * 收容扩展 · 第 6 关「否决人类」（2027-01-02 立；C-6；关名 2027-01-02 从「奇术打击」改来）。
 *
 * ── 场景 ────────────────────────────────────────────────────────
 * 玩家（A）在西南有一座城；两只「否决人类」（俗称鸡人）开局在东北。
 * **把场上的否决人类全部清光（连带它们下的卵）** 就赢。
 *
 * ── 这关教什么：不用收容物，也能解决收容物 ──────────────────────
 * C-2「蜡」教的是「打不过就找另一只收容物（法棍）」；这一关反过来：
 * 否决人类没有锁血、没有深度门槛——75 血 5 甲、3 回合产一枚卵、卵 3 回合孵一只鸡人、
 * 鸡人死了会原地留卵。**只要单次伤害够高**就能清掉：奇想的魔法真伤（魔攻）可以，
 * 高科技的高伤害（高攻单发打 100 血 40 甲的卵）也可以。卵每隔一回合回 10 血，
 * 单发打 ≤ 55 的兵打不死卵（理论），所以「拿什么兵打卵」才是这关真正的题。
 * 开局开：收容、奇想、信息化、时代兵备（`era-arms`）、空军。
 *
 * ── 地图（18×14）────────────────────────────────────────────────
 * 西南角是玩家城 (2,11)；东北角是鸡人的窝 (14,2) / (15,3)。中间一条南北向的河（x=9 ~ x=10 曲折），
 * 两处浅滩渡口：北 (9,3)/(10,3) 与南 (9,7)/(10,7)。两岸有丘陵、森林、沼泽、台地、谷地——
 * 行军要绕；鸡人 AI 只认视野 6，渡口的位置决定它们多久能扑到玩家身上。
 *
 * ── 胜负 ─────────────────────────────────────────────────────────
 *   胜：`killTarget`（否决人类和卵**全部**清掉：`unitType` + `unitTypes: ['chicken-human','chicken-egg']`）。
 *   负：玩家城被攻破 / 我方全灭（普通判负，`onlyGoals` 只关「我能赢」不关「我会输」）。
 *
 * ── 困难三星（2027-01-02 用户定；同日改）────────────────────────
 *   ① 奇术打击：**每只卵**死亡时，击杀者必须有魔法攻击力（`magicKills` 判据，只判 `chicken-egg`）；
 *   ② 种群控制：全场否决人类不超过 5 个（`unitMax`）；
 *   ③ 不损精兵：我方阵亡 ≤ 2（`maxLosses`；解散也记阵亡，不能靠解散逃课）。
 *   （2027-01-02 14:50 用户：不要「廿轮清场」——种群控制本身就逼玩家早战；「不损精兵」留着、解散算阵亡）
 */
import type { LevelDef } from '../core/level.ts';

/** 种群控制：否决人类在场数量上限 */
export const C06_POP_MAX = 5;

/** 不损精兵：我方阵亡上限（解散也算阵亡） */
export const C06_MAX_LOSSES = 2;

/**
 * 18×14。`.` 平原 `f` 森林 `h` 丘陵 `~` 水 `s` 浅滩 `P` 台地 `v` 谷地 `w` 沼泽
 * 玩家城 2×2 占 (2,11)~(3,12)（地形清成平原）；鸡人开局 (14,2) 与 (15,3)。
 * 河在 x=9~10 一带；渡口两处：北 (9,3)、(10,3) 与南 (9,7)、(10,7)。
 */
const ROWS = [
  '....ff..~~.hh..f..', // 0
  '...fhhh..~~.h.....', // 1
  '....hh....~.f.h.h.', // 2   鸡人 (14,2)
  '.....hh..ss..hhh..', // 3   鸡人 (15,3)；北渡口 (9,3)(10,3)
  '......h~~.f....h..', // 4
  '...f....~..hh...h.', // 5
  '..ff...~~...f.....', // 6
  '....h....ss.hh....', // 7   南渡口 (9,7)(10,7)
  '...hh...~~...f....', // 8
  '..f..h..~~...hh...', // 9
  '..h.h...w....f....', // 10
  '...h....w.........', // 11  玩家城 (2,11)~(3,12)
  '........w..hh.....', // 12
  '..f.h..f..w.......', // 13
];

/** 玩家开局兵（时代 5 起步；城边，不挡路）：坦克 / 重机枪组 / 突击队 / 装甲车 + 时代 4 经济单位（农业公司） */
const PLAYER_OPEN = [
  { type: 'tank', x: 4, y: 11 },
  { type: 'hmg', x: 5, y: 11 },
  { type: 'commando', x: 4, y: 10 },
  { type: 'armoredcar', x: 5, y: 10 },
  { type: 'agribusiness', x: 2, y: 10 },
  { type: 'agribusiness', x: 3, y: 10 },
  { type: 'agribusiness', x: 5, y: 12 },
];

export const containment06Chicken: LevelDef = {
  id: 'level:containment-06-chicken',
  version: 1,
  name: '否决人类',
  brief: '两只否决人类在东北角。清光它们——还有它们下的卵。',
  map: {
    id: 'levelmap:containment-06-chicken',
    name: '否决人类',
    source: 'builtin',
    w: 18,
    h: 14,
    rows: ROWS,
    citiesA: [{ x: 2, y: 11 }],
    citiesB: [],
  },
  /*
   * A 玩家 + B 空席（电脑，无城）——鸡人不归 B：开局事件 `spawn` 后它们会认领自己的
   * 独立席位 `@chicken-human`（见 `fireUnitSpawnedForNew` → `onUnitSpawned`）。
   */
  seats: { count: 2, ai: ['B'] },
  /*
   * 收容包本体 + 奇想/信息化/时代军备/空军（2027-01-02 用户定）。
   * 四条世界规则子条目显式 forbid（照 C-3/C-5a 惯例：不让它们被带进这一关）。
   *
   * 「信息化」（`pack-contemporary`）：升到时代 6 才用得上（本关开局时代 5）；按 2027-01-02 用户定开，
   * 但没有「信息化」子包里的第六代兵种「时代军备」自己也会带（`era-arms` 的第六代专精兵挂 requiresPack）。
   */
  expansions: {
    require: ['containment', 'fantasy', 'pack-contemporary', 'era-arms', 'air'],
    forbid: ['halving', 'dawn-time', 'normal', 'death-end'],
  },
  /*
   * 开局时代 5（用户定）。**照 C-3 的 `noUpgrade`？** —— 不：本关没有用户要的禁升时代；
   * 玩家想升到时代 6 用信息化/时代军备的第六代兵（圣剑勇者等带魔攻、主战坦克等），是「高科技高伤害」那条路。
   */
  setup: { startEra: 5, firstSide: 'A' },
  deploy: {
    A: PLAYER_OPEN,
  },
  /* 鸡人两只：开局 (14,2) 与 (15,3)（互不贴脸）。走开局事件 spawn（spawn 后会认领席位）。 */
  events: [
    {
      id: 'c06-chickens',
      when: { kind: 'turn', at: 1 },
      do: [{
        kind: 'spawn',
        owner: 'B',
        units: [
          { type: 'chicken-human', x: 14, y: 2 },
          { type: 'chicken-human', x: 15, y: 3 },
        ],
      }],
    },
  ],
  /* 胜：否决人类和卵**全部**清掉（2027-01-02 用户：单写 chicken-human 会漏掉卵导致提前赢） */
  goals: [{ kind: 'killTarget', seat: 'A', unitType: 'chicken-human', unitTypes: ['chicken-human', 'chicken-egg'], label: '否决人类和卵' }],
  onlyGoals: true,
  challenges: [
    {
      id: 'c06-magic',
      title: '奇术打击',
      desc: '每只卵都必须由有魔法攻击力的单位打死',
      check: { kind: 'magicKills', types: ['chicken-egg'] },
    },
    {
      id: 'c06-pop',
      title: '种群控制',
      desc: `全场否决人类的数量不要超过 ${C06_POP_MAX} 个`,
      check: { kind: 'unitMax', types: ['chicken-human'], max: C06_POP_MAX },
    },
    {
      id: 'c06-losses',
      title: '不损精兵',
      desc: `通关时我方阵亡单位不超过 ${C06_MAX_LOSSES} 个（解散也算）`,
      check: { kind: 'maxLosses', max: C06_MAX_LOSSES },
    },
  ],
};
