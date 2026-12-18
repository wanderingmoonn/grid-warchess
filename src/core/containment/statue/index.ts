/**
 * 雕像这个收容物的**总出口**（一物一个文件夹的第一个：以后第二只收容物照这个形状
 * 建 `other/<名字>/index.ts`）。
 *
 * 把雕像的兵种数据、能力、单兵 AI、留痕、钩子汇在一起，交给 `containment/index.ts`
 * 拼进 `CONTAINMENT`（`Expansion` 对象）。
 */
import type { ExpansionHooks, UnitAiProfile } from '../../expansions.ts';
import type { AbilityDef } from '../../abilities.ts';
import type { MarkKindDef } from '../../marks.ts';
import type { UnitTypeDef } from '../../types.ts';
import { STATUE_DEF, STATUE } from './data.ts';
import { statueIsWatched } from './gaze.ts';
import { STATUE_ABILITIES } from './abilities.ts';
import { STATUE_AI } from './ai.ts';
import { STATUE_DUST_MARK, settleStatueDust, scatterStatueDust } from './dust.ts';

export {
  STATUE,
  STATUE_GAZE,
  STATUE_DUST_ABILITY,
  STATUE_DEF,
} from './data.ts';
export { statueIsWatched } from './gaze.ts';
export { STATUE_AI } from './ai.ts';
export {
  STATUE_DUST_KIND,
  STATUE_DUST_RADIUS,
  STATUE_DUST_DAMAGE,
  STATUE_DUST_TURNS,
  STATUE_DUST_MARK,
  settleStatueDust,
  scatterStatueDust,
  statueDustTileLines,
} from './dust.ts';

/** 雕像的四个钩子（凝视：modifyMove/modifyAttacks；粉末雨：onTurnStart/onUnitKilled）。 */
export const STATUE_HOOKS: ExpansionHooks = {
  modifyMove: ({ state, unit, move }) => {
    if (unit.type !== STATUE) return move;
    return statueIsWatched(state, unit) ? 0 : move;
  },
  /*
   * 凝视也把**攻击次数**降为 0（2026-12-17 00:36 用户）——雕像被盯着时不该还手。
   * `attacksPerTurn` 读这个钩子；挨打时的反击次数 `countersLeft` 初始值就是
   * `attacksPerTurn` → 0 就不反击了。
   */
  modifyAttacks: ({ state, unit, attacks }) => {
    if (unit.type !== STATUE) return attacks;
    return statueIsWatched(state, unit) ? 0 : attacks;
  },
  onTurnStart: (c) => settleStatueDust(c),
  onUnitKilled: (c) => {
    if (c.victim.type !== STATUE) return;
    scatterStatueDust(c.state, c.victim, c.api);
  },
};

/** 雕像这个收容物贡献给整个包的全部零件。 */
export const STATUE_MODULE = {
  units: [STATUE_DEF] as UnitTypeDef[],
  abilities: STATUE_ABILITIES as AbilityDef[],
  unitAi: [STATUE_AI] as UnitAiProfile[],
  marks: [STATUE_DUST_MARK] as MarkKindDef[],
  hooks: STATUE_HOOKS,
};
