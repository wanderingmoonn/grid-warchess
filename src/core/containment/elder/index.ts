/**
 * 第三只收容物「恐怖老人」的总出口（一物一文件夹）。
 *
 * T0（2026-12-17）：兵种数据 + 能力登记。行为在后续步骤里往这个文件夹加文件：
 *   T1 phase.ts（穿墙）· T2 decay.ts（衰朽）· T3 pocket.ts + hunt.ts（口袋次元/捕猎）
 *   T4 ai.ts（AI）· T5 revive.ts + return.ts（复苏/回归）
 */
import type { ExpansionHooks, UnitAiProfile } from '../../expansions.ts';
import type { AbilityDef } from '../../abilities.ts';
import type { UnitTypeDef } from '../../types.ts';
import { ELDER_DEF } from './data.ts';
import { ELDER_ABILITIES } from './abilities.ts';
import { ELDER_AI, settleElderCooldowns } from './ai.ts';
import { tryHunt, huntCooldownOf } from './hunt.ts';
import { reviveInPocket, canReturnToEarth, returnToEarth } from './revive.ts';

export { ELDER, ELDER_PHASE, ELDER_DECAY, ELDER_HUNT, ELDER_REVIVE, ELDER_RETURN, ELDER_DEF } from './data.ts';
export { ELDER_ABILITIES } from './abilities.ts';
export { ELDER_AI } from './ai.ts';
export { DECAY_STATUS, DECAY_STATUS_DEF, applyDecay, addDecayTurns, decayTurnsOf, decayDamageOf, DECAY_HIT_TURNS } from './decay.ts';

/** 恐怖老人的钩子：onTurnStart = 捕猎冷却递减 + 到点就捕猎（真 state 上做）。 */
export const ELDER_HOOKS: ExpansionHooks = {
  onTurnStart: (c) => {
    settleElderCooldowns(c.state);
    // 当前行动方的恐怖老人：冷却好 + 半径内有效达标猎物 → 捕猎（把猎物拖进口袋次元）
    for (const u of c.state.units) {
      if (u.type !== 'horror-elder' || u.hp <= 0 || u.owner !== c.player) continue;
      if (huntCooldownOf(u) > 0) continue;
      tryHunt(c.state, u, c.api);
    }
    // 回归：在口袋次元里、且口袋里没有敌人 → 回地球任意一个陆地格子（跨图直接搬）
    for (const u of c.state.units) {
      if (u.type !== 'horror-elder' || u.hp <= 0 || u.owner !== c.player) continue;
      if (!canReturnToEarth(c.state, u)) continue;
      const spot = returnToEarth(c.state, u, (st, x, y, type) => c.api.canStandAt(st, 'earth', x, y, type));
      if (!spot) continue;
      u.board = 'earth';
      u.x = spot.x;
      u.y = spot.y;
      c.api.pushLog(c.state, u.owner, '恐怖老人从口袋次元里回归了。', true);
    }
  },
  /* 复苏：恐怖老人被杀死 → 在口袋次元满血复活 */
  onUnitKilled: (c) => {
    if (c.victim.type !== 'horror-elder') return;
    reviveInPocket(c);
  },
};

/** 恐怖老人这个收容物贡献给整个包的全部零件（T0：只有兵种 + 能力）。 */
export const ELDER_MODULE = {
  units: [ELDER_DEF] as UnitTypeDef[],
  abilities: ELDER_ABILITIES as AbilityDef[],
  unitAi: [ELDER_AI] as UnitAiProfile[],
  marks: [] as never[],
  hooks: ELDER_HOOKS,
};
