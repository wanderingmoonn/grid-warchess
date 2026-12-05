import type { LevelDef } from './level.ts';
import { createMatch, DEFAULT_CONFIG } from './setup.ts';
import { UNIT_TYPES } from './config.ts';
import type { GameState } from './types.ts';

export const TUTORIAL_SEED = 20261107;
export const TUTORIAL_SIZE = 12;

/** 玩家在教程里指挥的兵 */
export const MY_UNIT = 'militia';
/** 第一个攻击目标：对面一个不会还手的农民 */
export const BAIT_UNIT = 'farmer';

/** 玩家城 / 敌城 / 玩家兵 / 诱饵的固定坐标 */
export const BASICS_MY_CITY = { x: 2, y: 7 };
export const BASICS_FOE_CITY = { x: 5, y: 3 };
export const BASICS_MY_UNIT_AT = { x: 3, y: 7 };
export const BASICS_BAIT_AT = { x: 4, y: 5 };

/** 教程局的城墙上限：一两次攻城就能破，否则新手会以为"打不动" */
const TUTORIAL_CITY_HP = 18;

/**
 * 第一关：攻下第一座城。
 *
 * 为什么单独造一局，而不是"让玩家自己开一局小的"：
 *   · 新手第一眼看到的必须是**能看懂的一局**——一张 12×12 的空板、两座城、
 *     三个兵。默认开局是 16×16、二十几个兵种、六个时代的选项，那不是教学，
 *     那是考试。
 *   · 教程要能**判定"他做到了"**。随机地图上算距离、找格子，判定会天天误判；
 *     钉死的坐标才有一句准话。
 *
 * 三个设计约束，都是踩过才写的：
 *   1. **B 席不接 AI**（`aiOpponent: false`）：教程自己在 B 回合结束时替它按
 *      「结束回合」。接 AI 的话，那个农民会自己乱跑，"走到它旁边打一下"这一步
 *      随时可能扑空，而且 AI 还会拿钱造兵，把教学局走成真局。
 *   2. **地形全抹平**：森林/丘陵/水都会让"走两格"变成"走一格被挡"，第一课不该教地形。
 *   3. **每人只留一座城**：两人局默认各两座，第二座会让"破城即胜"变成"破两座城"。
 *
 * 2026-12-03 起改用 `LevelDef` 描述（原来是在代码里手搓坐标、清地形、重排城市）。
 * 好处是"加一关"从写代码变成写数据；两套写法并存时，改教学节奏要改两个地方。
 */
export const basics: LevelDef = {
  id: 'level:tutorial-basics',
  version: 1,
  name: '攻下第一座城',
  brief: '选兵、移动、攻击，最后把城打下来。',
  map: {
    id: 'levelmap:tutorial-basics',
    name: '攻下第一座城',
    source: 'builtin',
    w: TUTORIAL_SIZE,
    h: TUTORIAL_SIZE,
    // 全平原：第一课不教地形（见文件头第 2 条）
    rows: Array.from({ length: TUTORIAL_SIZE }, () => '.'.repeat(TUTORIAL_SIZE)),
    citiesA: [BASICS_MY_CITY],
    citiesB: [BASICS_FOE_CITY],
  },
  seats: { count: 2 },
  setup: {
    startEra: 1,
    firstSide: 'A',
    /* 这一课要教"升级城市（220）"和"造兵（25 起）"。600 留了余量：
     * 玩家完全可能挑个贵的兵，那之后还要升得起级。 */
    gold: { A: 600, B: 0 },
    fog: false,
  },
  deploy: {
    A: [{ type: MY_UNIT, ...BASICS_MY_UNIT_AT }],
    B: [{ type: BAIT_UNIT, ...BASICS_BAIT_AT }],
  },
};

export function createBasicsTutorialMatch(): GameState {
  const state = createMatch({
    ...DEFAULT_CONFIG,
    size: TUTORIAL_SIZE,
    expansionIds: [],
    enabledUnits: Object.keys(UNIT_TYPES),
    level: basics,
    aiOpponent: false,
    aiAlly: false,
    godMode: false,
  }, TUTORIAL_SEED);

  /*
   * 城墙削矮。`LevelDef` 目前没有"城市血量"这一栏——它本来是给正式关卡用的，
   * 而那些关的城墙就该是真实数值。教学局是个例外，所以留这一行事后调整，
   * 并在注释里说清原因，免得后来的人以为漏了字段。
   */
  for (const city of state.cities) {
    city.hp = Math.min(city.hp, TUTORIAL_CITY_HP);
    city.maxHp = Math.min(city.maxHp, TUTORIAL_CITY_HP);
  }
  return state;
}
