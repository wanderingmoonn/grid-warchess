/**
 * 第 19 只收容物「弹力球」的模块出口——**物品 / 单位双形态收容物**。
 *
 *   · 物品 `bouncy-ball`（不占槽、被动；`unitForm` 指向兵种 `bouncy-ball`，放出来是单位）；
 *   · 兵种 `bouncy-ball`（独立席位 `@bouncy-ball` + 单兵 AI）；
 *   · 能力：坚不可摧 102 / 神速 99 / 异常弹性 99 / 可拾取（无深度）；
 *   · 钩子：`onTurnStart`（翻倍计数清零 + 球自己沿方向走完移动力：撞上就结算速度²伤害、
 *     速度翻倍、镜面反射、沿新方向继续走）、`absorbDamage`/`absorbDamageDepth`（坚不可摧：
 *     完全不掉血）、`afterMove`（神速：移动力没花完 moved 不置 true）、
 *     `unitActions`/`onUnitAction`（可拾取）。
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
  BOUNCY_IMPACT_ABILITY_DEF,
} from './abilities.ts';
import { BOUNCY_BALL_ITEM, BOUNCY_BALL_UNIT_DEF } from './data.ts';
import { BOUNCY_BALL_AI } from './ai.ts';
import {
  settleBouncyBallOnTurnStart,
  settleBouncyBallMovementOnTurnStart,
  bouncyUnitActions,
  bouncyOnUnitAction,
  isBouncyBall,
  bouncyAfterMove,
  bouncyOnSpawned,
} from './motion.ts';
import { BOUNCY_INDESTRUCTIBLE_ABILITY, BOUNCY_INDESTRUCTIBLE_DEPTH } from './data.ts';

export * from './data.ts';
export {
  isBouncyBall,
  ballSpeedOf,
  ballDirOf,
  ballDoubledOf,
  initBall,
  setBallDir,
  blockerAt,
  reflectDir,
  settleBouncyBallOnTurnStart,
  settleBouncyBallMovementOnTurnStart,
  settleBouncyBallDropsOnTurnStart,
  moveBouncyBall,
  bouncyUnitActions,
  bouncyOnUnitAction,
  bouncyBallSummary,
} from './motion.ts';
export { BOUNCY_BALL_AI } from './ai.ts';

/** 这个单位身上有没有「坚不可摧」（按单位自身能力判断，不限兵种）；自己就是一颗球也算 */
function hasIndestructible(c: { state: import('../../types.ts').GameState; victim: import('../../types.ts').Unit }): boolean {
  const u = c.victim;
  if (isBouncyBall(u)) return true;
  if (u.extraAbilities?.includes(BOUNCY_INDESTRUCTIBLE_ABILITY)) return true;
  return (c.state.unitTypes[u.type]?.abilities ?? []).includes(BOUNCY_INDESTRUCTIBLE_ABILITY);
}

/** 坚不可摧：完全不掉血（全吞伤害，深度 102） */
export function bouncyAbsorbDamage(c: { state: import('../../types.ts').GameState; victim: import('../../types.ts').Unit; amount: number; source?: import('../../types.ts').Unit }): number {
  if (!hasIndestructible(c)) return 0;
  /* 只吞HP伤害（不是地形/城市那类）——全吞 */
  return c.amount;
}

export function bouncyAbsorbDamageDepth(c: { state: import('../../types.ts').GameState; victim: import('../../types.ts').Unit }): number {
  return hasIndestructible(c) ? BOUNCY_INDESTRUCTIBLE_DEPTH : 0;
}

/** 弹力球的钩子 */
export const BOUNCY_BALL_HOOKS: ExpansionHooks = {
  /* 坚不可摧：完全不掉血 */
  absorbDamage: (c) => bouncyAbsorbDamage(c),
  absorbDamageDepth: (c) => bouncyAbsorbDamageDepth(c),
  /* 球自己的回合：先清零翻倍计数，再沿方向直线走完移动力（撞上就结算 + 反射 + 继续走） */
  onTurnStart: (c) => {
    settleBouncyBallOnTurnStart(c.state, c.player);
    settleBouncyBallMovementOnTurnStart(c.state, c.player, c.api as never);
  },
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
    BOUNCY_IMPACT_ABILITY_DEF,
  ] as AbilityDef[],
  unitAi: [BOUNCY_BALL_AI],
  hooks: BOUNCY_BALL_HOOKS,
};
