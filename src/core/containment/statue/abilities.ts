/**
 * 雕像的能力定义（给规则书/兵种面板看的名字 + 说明）。
 *
 *   · 「凝视」（`statue-gaze`）——效果在 `gaze.ts` 的 `statueIsWatched` + hooks 里；
 *   · 「粉末雨」（`statue-dust`）——效果在 `dust.ts` 的留痕 + hooks 里；
 *   · 「超感知」（`super-sense`）——**包内共用能力**，定义在 `../common/abilities/super-sense.ts`。
 *
 * 能力本身不挂钩子（引擎按 id 认）——和「超感知」同一个做法。
 */
import type { AbilityDef } from '../../abilities.ts';
import { STATUE_GAZE, STATUE_DUST_ABILITY } from './data.ts';
import { STATUE_DUST_DAMAGE, STATUE_DUST_RADIUS, STATUE_DUST_TURNS } from './dust.ts';

const STATUE_GAZE_ABILITY: AbilityDef = {
  id: STATUE_GAZE,
  name: '凝视',
  summary:
    '被任何敌方（非城市、非雕像）单位的视野罩住时，移动力归 0；不被罩住就能动。',
  group: 'move',
  hooks: {
    // 移动力归 0 的唯一入口：能力的 baseStats.finalMove
    //（只拿得到 def/unit/value，拿不到 state → 所以真正的判定写在
    //  规则的 `modifyMove` 扩展钩子 + AI 里，见 CONTAINMENT.hooks.modifyMove）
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
    `雕像被打碎时，会在周围 ${STATUE_DUST_RADIUS} 格（曼哈顿距离）散落粉末：站在粉末格上的单位（不分敌我，**雕像除外**）在每个自己方回合开始时受 ${STATUE_DUST_DAMAGE} 点伤害（走护甲）；` +
    `3 个自己方回合后粉末重新聚合，在雕像死亡的那一格复活一只满血雕像。后一片粉末会覆盖同一格的前一片（不叠加），但前一只的复活照旧。`,
  group: 'defense',
  valueLabel: () => `${STATUE_DUST_RADIUS} 格 / ${STATUE_DUST_DAMAGE} 伤 / ${STATUE_DUST_TURNS} 回合复活`,
};

/** 雕像专属的能力定义（凝视 + 粉末雨）。 */
export const STATUE_ABILITIES: AbilityDef[] = [STATUE_GAZE_ABILITY, STATUE_DUST_ABILITY_DEF];
