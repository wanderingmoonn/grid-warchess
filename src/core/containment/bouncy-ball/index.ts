/**
 * 第 19 只收容物「弹力球」的模块出口——**物品 / 单位双形态收容物**。
 *
 *   · 物品 `bouncy-ball`（不占槽、被动；`unitForm` 指向兵种 `bouncy-ball`，放出来是单位）；
 *   · 兵种 `bouncy-ball`（独立席位 `@bouncy-ball` + 单兵 AI）；
 *   · 能力：坚不可摧 102 / 神速 99 / 异常弹性 99 / 可拾取（无深度）；
 *   · 钩子：`onUnitStep`（撞上就结算：速度²伤害、速度翻倍、镜面反射）、`onTurnStart`（翻倍计数清零）、
 *     `absorbDamage`/`absorbDamageDepth`（坚不可摧：完全不掉血）、`unitActions`/`onUnitAction`（可拾取）。
 */
import { addItem } from '../../items.ts';
import type { ContainmentModule } from '../index.ts';
import type { ExpansionHooks } from '../../expansions.ts';
import type { AbilityDef } from '../../abilities.ts';
import {
  BOUNCY_INDESTRUCTIBLE_ABILITY_DEF,
  BOUNCY_SWIFT_ABILITY_DEF,
  BOUNCY_ELASTIC_ABILITY_DEF,
  BOUNCY_PICKABLE_ABILITY_DEF,
  BOUNCY_THROW_ABILITY_DEF,
} from './abilities.ts';
import { BOUNCY_BALL_ITEM, BOUNCY_BALL_UNIT_DEF } from './data.ts';
import { BOUNCY_BALL_AI } from './ai.ts';
import {
  onBouncyBallStep,
  settleBouncyBallOnTurnStart,
  bouncyUnitActions,
  bouncyOnUnitAction,
  isBouncyBall,
  bouncyAfterMove,
  bouncyOnSpawned,
} from './motion.ts';
import { BOUNCY_INDESTRUCTIBLE_DEPTH } from './data.ts';

export * from './data.ts';
export {
  isBouncyBall,
  ballSpeedOf,
  ballDirOf,
  initBall,
  blockerAt,
  reflectDir,
  onBouncyBallStep,
  settleBouncyBallOnTurnStart,
  settleBouncyBallDropsOnTurnStart,
  moveBouncyBall,
  bouncyUnitActions,
  bouncyOnUnitAction,
} from './motion.ts';
export { BOUNCY_BALL_AI } from './ai.ts';

/** 坚不可摧：完全不掉血（全吞伤害，深度 102） */
export function bouncyAbsorbDamage(c: { state: import('../../types.ts').GameState; victim: import('../../types.ts').Unit; amount: number; source?: import('../../types.ts').Unit }): number {
  if (!isBouncyBall(c.victim)) return 0;
  /* 只吞HP伤害（不是地形/城市那类）——全吞 */
  return c.amount;
}

export function bouncyAbsorbDamageDepth(c: { state: import('../../types.ts').GameState; victim: import('../../types.ts').Unit }): number {
  return isBouncyBall(c.victim) ? BOUNCY_INDESTRUCTIBLE_DEPTH : 0;
}

/** 弹力球的钩子 */
export const BOUNCY_BALL_HOOKS: ExpansionHooks = {
  /* 坚不可摧：完全不掉血 */
  absorbDamage: (c) => bouncyAbsorbDamage(c),
  absorbDamageDepth: (c) => bouncyAbsorbDamageDepth(c),
  /* 球走了一格：撞上就结算 */
  onUnitStep: (c) => onBouncyBallStep({ state: c.state, unit: c.unit, toX: c.toX, toY: c.toY, fromX: c.fromX, fromY: c.fromY, api: c.api as never }),
  onTurnStart: (c) => settleBouncyBallOnTurnStart(c.state, c.player),
  /* 神速：移动力没消耗完 moved 不置 true（核心 afterMove 钩子） */
  afterMove: (c) => bouncyAfterMove({ state: c.state, unit: c.unit }),
  /* 落地/放出来：没指定方向就随机一个 */
  onUnitSpawned: (c) => bouncyOnSpawned({ state: c.state, unit: c.unit, api: c.api as never }),
  /* 相邻的任何阵营单位都可以拾取 */
  unitActions: (c) => bouncyUnitActions(c) as never,
  onUnitAction: (c) => bouncyOnUnitAction({ state: c.state, unit: c.unit, actionId: c.actionId, api: { addItem: (s, u, id) => addItem(s, u, id) } }),
};

export const BOUNCY_BALL_MODULE: ContainmentModule = {
  units: [BOUNCY_BALL_UNIT_DEF],
  items: [BOUNCY_BALL_ITEM],
  abilities: [
    BOUNCY_THROW_ABILITY_DEF,
    BOUNCY_INDESTRUCTIBLE_ABILITY_DEF,
    BOUNCY_SWIFT_ABILITY_DEF,
    BOUNCY_ELASTIC_ABILITY_DEF,
    BOUNCY_PICKABLE_ABILITY_DEF,
  ] as AbilityDef[],
  unitAi: [BOUNCY_BALL_AI],
  hooks: BOUNCY_BALL_HOOKS,
};
