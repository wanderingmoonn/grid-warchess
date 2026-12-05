/**
 * 第一关的建局函数（2026-12-05 从 `tutorial-basics.ts` 拆出来）。
 *
 * ── 为什么要拆 ───────────────────────────────────────────────────
 *
 * `tutorial-basics.ts` 里原来装了两样东西：关卡的**数据**和**怎么把数据变成一局**。
 * 后者要用 `createMatch()`，而 `setup.ts` 又 import `level.ts`——于是 `level.ts`
 * 没法反过来引用这张关卡的数据（会形成循环依赖，启动时炸）。
 *
 * 拆开之后 `level.ts` 就能直接 import 数据文件，不需要外面再"注册"一遍。
 *
 * ── 这个文件不该被 `level.ts` 或 `core/chapter.ts` 引用 ───────────
 *
 * 它依赖 `setup.ts`（建局器），属于"最上层"。按 id 查关卡的人只需要数据。
 */

import { DEFAULT_CONFIG, createMatch } from './setup.ts';
import { UNIT_TYPES } from './config.ts';
import type { GameState } from './types.ts';
import { basics, TUTORIAL_SEED, TUTORIAL_SIZE } from './tutorial-basics.ts';

/** 教程局的城墙上限：一两次攻城就能破，否则新手会以为"打不动" */
const TUTORIAL_CITY_HP = 18;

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
