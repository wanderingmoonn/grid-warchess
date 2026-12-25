/**
 * 「弹力球」的四条能力（机制全部挂在能力上，方便信息深度比较）。
 *
 *   · 坚不可摧（`bouncy-ball-indestructible`，深度 102）：
 *       完全不掉血 —— 任何伤害对球无效（`absorbDamage` 全吞）；
 *   · 神速（`bouncy-ball-swift`，深度 99）：
 *       **速度就是移动力**：`baseStats.finalMove` 把球的移动力覆盖成它的速度 `speed`（基础 2；每撞一次 ×2，
 *       越跑越快）；全地形直角每步消耗 1、斜向每步消耗 2（与引擎斜向 2 格口径一致，由球的运动结算
 *       自己算）；移动力没消耗完 `moved` 不会变成 true（核心 afterMove 钩子）；
 *   · 异常弹性（`bouncy-ball-elastic`，深度 99）：
 *       每撞一次速度翻倍（每回合最多 3 次）、撞单位/城市造成速度²的伤害、
 *       镜面反射（8 向，正撞原路返回、斜撞折成另一条斜向）+ 一点点随机扰动；
 *       实际结算在 `motion.ts`（`settleBouncyBallMovement`）；
 *   · 可拾取（`bouncy-ball-pickable`，无深度）：
 *       可以被任何阵营的相邻单位拾取（`motion.ts` 的「拾取」按钮 + 任何阵营可捡）。
 */
import type { AbilityDef } from '../../abilities.ts';
import { BOUNCY_THROW_SKILL_DEF } from './throw.ts';
import {
  BOUNCY_BALL_UNIT,
} from './data.ts';
import { ballSpeedOf } from './motion.ts';
import {
  BOUNCY_INDESTRUCTIBLE_ABILITY,
  BOUNCY_INDESTRUCTIBLE_DEPTH,
  BOUNCY_SWIFT_ABILITY,
  BOUNCY_SWIFT_DEPTH,
  BOUNCY_ELASTIC_ABILITY,
  BOUNCY_ELASTIC_DEPTH,
  BOUNCY_PICKABLE_ABILITY,
  BOUNCY_IMPACT_ABILITY,
  BOUNCY_IMPACT_DEPTH,
} from './data.ts';

/**
 * 「坚不可摧」：球完全不掉血。
 *
 * 走 `absorbDamage`（深度 102）把这一下伤害整块吞掉（返回 amount）；
 * 深度由 `absorbDamageDepth` 按 victim 报 102 —— 法棍 101 的「攻击不能减小伤害」压不过它。
 * 只对弹力球有效（`c.victim.type === BOUNCY_BALL_UNIT`）。
 */
export const BOUNCY_INDESTRUCTIBLE_ABILITY_DEF: AbilityDef = {
  id: BOUNCY_INDESTRUCTIBLE_ABILITY,
  name: '坚不可摧',
  summary: '完全不掉血：任何伤害对弹力球都无效。信息深度 102。',
  group: 'defense',
  infoDepth: BOUNCY_INDESTRUCTIBLE_DEPTH,
};

/** 「神速」：**速度就是移动力**（`baseStats.finalMove` 把 move 覆盖成球的 speed）；全地形直角 1 步 / 斜向 2 步。 */
export const BOUNCY_SWIFT_ABILITY_DEF: AbilityDef = {
  id: BOUNCY_SWIFT_ABILITY,
  name: '神速',
  summary: '弹力球的移动力 = 它的速度（基础 2，每撞一次 ×2 越跑越快）；除高山/台地/单位/城市外，所有地形直角消耗 1、斜向消耗 2。信息深度 99。',
  group: 'support',
  infoDepth: BOUNCY_SWIFT_DEPTH,
  hooks: {
    /* 速度 = 移动力：兵种天赋的「最终移动力」直接取这颗球的速度 `speed`
     *（`baseStats.finalMove` —— `movePower`（寻路 / 回合预算）与面板 `effectiveStats` 都读这里） */
    baseStats: {
      finalMove: {
        label: '神速',
        modify: (_def, unit, move) => (isBouncyBallUnit(unit) ? ballSpeedOf(unit) : move),
      },
    },
    /* 全地形 1 步（直角）：步耗以这个数为准（= 忽略地形差价）；斜向的 2 步由球的运动结算自己算 */
    moveCost: (c) => (isBouncyBallUnit(c.unit) ? 1 : undefined),
    /* 「除高山/台地/单位/城市外，所有地形都能走」——水/深水/沼泽等不可通行地形
     * 也照走（不拦、不撞）：`leapTerrain` 让 blockedFor 放行这些地形（且步耗由上面的
     * moveCost 压到 1）；球能开到这些格上（拦截判定在 motion.ts 的 blockerAt，只认
     * 高山/台地/单位/城市）。
     * 注意：不再用「掠过不能停」的特殊豁免——`canStandAt` 对 leapTerrain 会判
     * "原本不可通行的地形不能停"；球的直线运动不走 `applyAction(MOVE)`，直接改坐标，
     * 不经过那条判据。 */
    leapTerrain: true,
  },
};

/** 「异常弹性」：撞击后翻倍 / 伤害 / 反射（结算在 `motion.ts`）。 */
export const BOUNCY_ELASTIC_ABILITY_DEF: AbilityDef = {
  id: BOUNCY_ELASTIC_ABILITY,
  name: '异常弹性',
  summary: '每撞一次速度翻倍（每回合最多 3 次）；撞到单位或城市造成速度²的物理伤害；撞击后镜面反射并带随机扰动。信息深度 99。',
  group: 'attack',
  infoDepth: BOUNCY_ELASTIC_DEPTH,
};

/** 「可拾取」：任何阵营的相邻单位都能把它收进背包（无信息深度）。 */
export const BOUNCY_PICKABLE_ABILITY_DEF: AbilityDef = {
  id: BOUNCY_PICKABLE_ABILITY,
  name: '可拾取',
  summary: '任何阵营的相邻单位都可以把它拾取进背包。',
  group: 'support',
};

/** 给 `absorbDamage`/`absorbDamageDepth` 用的辅助：是不是弹力球单位 */
export function isBouncyBallUnit(u: { type?: string } | undefined): boolean {
  return u?.type === BOUNCY_BALL_UNIT;
}

/**
 * 「撞击伤害」：弹力球直线运动时撞到单位/城市造成的速度²物理伤害。
 *
 * 信息深度 **0**（显式写）：撞击本身不带「异常」——异常只来自「反常加速」
 * （异常弹性 99：每撞一次速度翻倍）。所以现实稳定锚（只挡 (0, 锚当前深度)）初始不会挡它（99 > 90），
 * 生物力场（37）这类按深度比的减伤也照常生效。
 */
export const BOUNCY_IMPACT_ABILITY_DEF: AbilityDef = {
  id: BOUNCY_IMPACT_ABILITY,
  name: '撞击伤害',
  summary: '弹力球直线运动时撞到单位或城市，造成速度²的物理伤害（忽略护甲）。撞击本身不是异常（信息深度 0）；异常来自反常加速（异常弹性 99）。',
  group: 'attack',
  infoDepth: BOUNCY_IMPACT_DEPTH,
};

/**
 * 「弹力球持有者」：物品被某个单位拿着时生效的能力（`ItemDef.ability`）。
 * 带技能「扔」（`BOUNCY_THROW_SKILL`，direction 型）——只有持有者能朝某个方向把球扔出去。
 */
export const BOUNCY_THROW_ABILITY_DEF: AbilityDef = {
  id: 'bouncy-ball-holder',
  name: '弹力球持有者',
  summary: '持有弹力球时可以把它朝某个方向扔出去（技能「扔」）。',
  group: 'support',
  skills: [BOUNCY_THROW_SKILL_DEF],
};
