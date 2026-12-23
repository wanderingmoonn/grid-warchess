/**
 * 雕像的能力定义（给规则书/兵种面板看的名字 + 说明）。
 *
 *   · 「凝视」（`statue-gaze`）——效果在 `gaze.ts` 的 `statueIsWatched`；本文件
 *     的 `onTurnStart` 在雕像自己回合开始时若被非雕像的敌人看着，就把
 *     `moved` / `acted` 直接置真（= 这一回合已经动过、已经打过）；
 *   · 「粉末雨」（`statue-dust`）——效果在 `dust.ts` 的留痕 + hooks 里；
 *   · 「状态抗性」（`statue-status-resist`）——抵抗一切状态施加（深度 100）；挂在
 *     `diffStatusEffect` 钩子上，和别的收容物能力冲突时按信息深度比大小
 *     （比较逻辑在 `../common/info-depth.ts`）；
 *   · 「超感知」（`super-sense`）——**包内共用能力**，定义在 `../common/abilities/super-sense.ts`。
 */
import type { AbilityDef } from '../../abilities.ts';
import { TURN_START } from '../../ability-hooks.ts';
import { STATUE_GAZE, STATUE_DUST_ABILITY, STATUE_STATUS_RESIST, STATUE_LEAP } from './data.ts';
import { statueIsWatched } from './gaze.ts';
import { STATUE_DUST_DAMAGE, STATUE_DUST_RADIUS } from './dust.ts';
import { depthGate } from '../common/info-depth.ts';

/**
 * 「状态抗性」的信息深度（2026-12-19 用户定：雕像的抗性 100）。
 *
 * 比它浅的施加方（比如普通能力深度 0）都会被挡掉；比它深的（比如熔甲 200）能压过去。
 * 平手（也是 100）不特殊处理——引擎自己给结果。
 */
export const STATUE_STATUS_RESIST_DEPTH = 100;

const STATUE_GAZE_ABILITY: AbilityDef = {
  id: STATUE_GAZE,
  name: '凝视',
  summary:
    '被任何敌方单位的视野罩住时，这回合不能行动。',
  group: 'move',
  hooks: {
    /*
     * 2026-12-19 用户：不用把移动力/攻击次数归零，直接把它这一回合的
     * `moved` / `acted` 置真就行（= 这回合已经动过、已经打过）。
     * 放在自己回合开始（`TURN_START.self`）：此时 `resetUnitsFor` 刚把
     * `moved/acted` 清回 false，正好按「现在有没有被看着」重新判一次。
     * 被看着 → 这回合整个废掉；下一回合若凝视解除，重置后自然能动。
     */
    onTurnStart: [
      {
        stage: TURN_START.self,
        apply: (c) => {
          if (c.self.type !== 'statue') return;
          if (!statueIsWatched(c.state, c.self)) return;
          c.self.moved = true;
          c.self.acted = true;
          // 「不能攻击」也包括不能反击（2026-12-19 用户）：把本回合的反击次数清 0
          // ——挨打时 `canCounter` 读 defender.countersLeft，0 就不还手；
          // `resetUnitsFor` 下回合会把它删掉，届时若凝视解除自然恢复。
          c.self.countersLeft = 0;
        },
      },
    ],
  },
};

/**
 * 「粉末雨」（2026-12-17 00:43 用户）：雕像是怎么炸的。
 *
 * 只是**登记**（名字 + 说明 + 数值标签）给规则书/兵种面板看——效果跑在
 * 留痕 `statue-dust`（站着受伤 150 走护甲 / 3 个自己方回合后原点复活）
 * 和 `CONTAINMENT.hooks` 里，不靠能力钩子。
 */
const STATUE_DUST_ABILITY_DEF: AbilityDef = {
  id: STATUE_DUST_ABILITY,
  name: '粉末雨',
  summary:
    `雕像被打碎时，会在周围 ${STATUE_DUST_RADIUS} 格散落粉末：站在粉末格上的非雕像单位在每个回合开始时受 ${STATUE_DUST_DAMAGE} 点物理伤害；` +
    `3 个回合后粉末重新聚合，在雕像死亡的那一格复活一只满血雕像。后一片粉末会覆盖同一格的前一片，但前一只的复活照旧。`,
  group: 'defense',
  /* 信息深度 1：粉末雨是一种异常（比普通强，但弱于所有其他收容物） */
  infoDepth: 1,
};

/**
 * 「状态抗性」（2026-12-19 用户）：抵抗一切状态施加——不分负面/正面、不分别人/自己，
 * 全部挡掉。和别的收容物的能力打架时靠**信息深度**（100）比大小：比 100 浅的
 * （本体/别的扩展 = 0、或者别的收容物更浅的能力）挡掉；比 100 深的（比如熔甲 200）
 * 压过去，状态照贴；平手不特殊处理。
 *
 * 实现：核心在「状态施加前」问目标的 `diffStatusEffect` 钩子，比较逻辑在
 * `../common/info-depth.ts` 的 `depthGate`——核心只给时机，比较全在收容包。
 */
const STATUE_STATUS_RESIST_ABILITY: AbilityDef = {
  id: STATUE_STATUS_RESIST,
  name: '状态抗性',
  summary: '抵抗一切状态施加。',
  group: 'defense',
  infoDepth: STATUE_STATUS_RESIST_DEPTH,
  hooks: {
    diffStatusEffect: (c) => depthGate(c, STATUE_STATUS_RESIST_DEPTH),
  },
};

/**
 * 「掠过」（2026-12-22 用户）：雕像可以**路过**水面/不可通行地形（像奇想「跳跃」`leap` 那样，
 * 用 `crossesWater`：水面/深水按 1 步走），但**不能停**在那里（不是 `terrainPhase`——那会连站都放行）。
 * 「只是不能站在这些地方，还是能掠过这些地方」——原话。
 */
const STATUE_LEAP_ABILITY: AbilityDef = {
  id: STATUE_LEAP,
  name: '掠过',
  summary: '可以掠过不可通行的地形（路过按 1 步算），但不能停在上面。',
  group: 'move',
  hooks: { leapTerrain: true },
};

/** 雕像专属的能力定义（凝视 + 粉末雨 + 状态抗性 + 掠过）。 */
export const STATUE_ABILITIES: AbilityDef[] = [
  STATUE_GAZE_ABILITY,
  STATUE_DUST_ABILITY_DEF,
  STATUE_STATUS_RESIST_ABILITY,
  STATUE_LEAP_ABILITY,
];
