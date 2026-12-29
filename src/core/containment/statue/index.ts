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
import { STATUE_ABILITIES } from './abilities.ts';
import { STATUE_AI } from './ai.ts';
import { STATUE_DUST_MARK, settleStatueDust, scatterStatueDust, statueDustTileLines } from './dust.ts';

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

/**
 * 雕像的钩子（粉末雨：onTurnStart/onUnitKilled）。
 *
 * 「凝视」不在这里：它由雕像能力 `statue-gaze` 的 `onTurnStart` 在雕像自己回合
 * 开始时把 `moved` / `acted` 置真（见 `abilities.ts`），不再从 modifyMove /
 * modifyAttacks 上把移动力、攻击次数归零。
 */
export const STATUE_HOOKS: ExpansionHooks = {
  onTurnStart: (c) => settleStatueDust(c),
  onUnitKilled: (c) => {
    if (c.victim.type !== STATUE) return;
    scatterStatueDust(c.state, c.victim, c.api);
  },
  /* 地形卡里补一行「雕像粉末」（2026-12-17）——走 mergeHooks 的数组钩子，
   * 这样曲速泡的传送点说明（同一个钩子）才不会被它顶掉（2026-12-26 修）。 */
  getTilePanelLines: statueDustTileLines,
};

/** 雕像这个收容物贡献给整个包的全部零件。 */
export const STATUE_MODULE = {
  units: [STATUE_DEF] as UnitTypeDef[],
  abilities: STATUE_ABILITIES as AbilityDef[],
  unitAi: [STATUE_AI] as UnitAiProfile[],
  marks: [STATUE_DUST_MARK] as MarkKindDef[],
  hooks: STATUE_HOOKS,
};
