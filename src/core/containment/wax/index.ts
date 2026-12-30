/**
 * 第二只收容物「增殖蜡像」的总出口（一物一文件夹，照 `statue/` 的形状）。
 *
 * 兵种数据 + 三个能力（`abilities.ts`）+ 四个行为文件：增殖 `proliferate.ts`、
 * 锁血 `ward.ts`、同化 `assimilate.ts`、熔甲/蜡化 `waxing.ts`，以及单兵 AI `ai.ts`。
 */
import type { ExpansionHooks, UnitAiProfile } from '../../expansions.ts';
import type { AbilityDef } from '../../abilities.ts';
import type { MarkKindDef } from '../../marks.ts';
import type { UnitTypeDef } from '../../types.ts';
import { WAX_DEF } from './data.ts';
import { WAX_ABILITIES } from './abilities.ts';
import { settleWaxProliferate } from './proliferate.ts';
import { absorbSoleWaxDamage, WAX_LOCK_DEPTH, rememberWaxHp, restoreSoleWaxHp } from './ward.ts';
import { assimilateOnWaxDamage } from './assimilate.ts';
import { petrifyOnKilled } from './petrify.ts';
import { WAX_AI } from './ai.ts';

export { WAX, WAX_PROLIFERATE, WAX_ASSIMILATE, WAX_MELT_ARMOR, WAX_DEF } from './data.ts';
export { WAX_ABILITIES } from './abilities.ts';
export { settleWaxProliferate, WAX_PROLIFERATE_TURNS, WAX_PROLIF_COUNTER } from './proliferate.ts';
export { absorbSoleWaxDamage, aliveWaxCount, rememberWaxHp, restoreSoleWaxHp, WAX_LOCK_DEPTH, WAX_LOCK_HP_KEY } from './ward.ts';
export { assimilateOnWaxDamage } from './assimilate.ts';
export { WAX_PETRIFY_STATUS_DEF, WAX_PETRIFY_STATUS, applyWaxPetrify, petrifyOnKilled, hasWaxPetrify } from './petrify.ts';
export { WAX_AI } from './ai.ts';
export { WAXING_STATUS, WAXING_TURNS, waxingStacksOf, applyWaxing, meltArmorOnStrike } from './waxing.ts';

/** 增殖蜡像的钩子：onTurnStart = 增殖；absorbDamage = 锁血；onUnitDamaged = 同化。熔甲挂在能力自己的 onStrike 上。 */
export const WAX_HOOKS: ExpansionHooks = {
  onTurnStart: (c) => {
    settleWaxProliferate(c);
    /* 记下每只蜡像的锁定血量（出场时没记到的在这里补；只写一次） */
    for (const u of c.state.units) if (c.state.unitTypes[u.type]?.abilities?.includes('wax-ward') && u.hp > 0) rememberWaxHp(u);
  },
  onUnitSpawned: (c) => rememberWaxHp(c.unit),
  absorbDamage: (c) => absorbSoleWaxDamage(c),
  /* 锁血的信息深度 = 100：比法棍 101 浅 → 法棍能压过；比瘦长 1000 浅 */
  absorbDamageDepth: (c) => (c.state.unitTypes[c.victim.type]?.abilities?.includes('wax-ward') ? WAX_LOCK_DEPTH : 0),
  onUnitDamaged: (c) => {
    assimilateOnWaxDamage(c);
    /* 彻底锁血：损耗（毒/烧）不走 absorbDamage，这里把血补回锁定值（只在全场只剩 1 只时） */
    restoreSoleWaxHp(c.state, c.unit);
  },
  /* 蜡像化到期打死的人 → 原地变一只蜡像（`fireKilled` 里调；看死者身上的标记） */
  onUnitKilled: (c) => petrifyOnKilled(c),
};

/** 增殖蜡像这个收容物贡献给整个包的全部零件。 */
export const WAX_MODULE = {
  units: [WAX_DEF] as UnitTypeDef[],
  abilities: WAX_ABILITIES as AbilityDef[],
  unitAi: [WAX_AI] as UnitAiProfile[],
  marks: [] as MarkKindDef[],
  hooks: WAX_HOOKS,
};
