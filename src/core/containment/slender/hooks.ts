/**
 * 瘦长鬼影 · 钩子汇总（2026-12-19）。
 *
 *   · onUnitSpawned（收容包统一处理席位；这里只记锁定血量）
 *   · onTurnStart：清掉死掉的目标 + 把新看到的敌对单位追加进名单 + 锁血的「锁定血量」同步；
 *   · modifyMove：移动力 = 基础 + 距离加成（每 3 格 +1，不封顶）；
 *   · absorbDamage：锁血（伤害全吞）。
 *   · onUnitDamaged：损耗（毒/烧）这类不走 absorbDamage 的，把血补回去。
 */
import type { ExpansionHooks } from '../../expansions.ts';
import { SLENDER } from './data.ts';
import { slenderWatchersOf } from './gaze.ts';
import { pruneTargets, pushTargets, distToFirstTarget, strideBonus, rememberRealState } from './targets.ts';
import { absorbSlenderDamage, restoreSlenderHp, rememberSlenderHp } from './immortal.ts';

/** 回合开始：每只瘦长鬼影刷新名单（清死的、追加新看到的） */
export function settleSlenderTargets(c: { state: import('../../types.ts').GameState; player: import('../../types.ts').PlayerId }): void {
  const { state, player } = c;
  rememberRealState(state);
  const slenders = state.units.filter((u) => u.type === SLENDER && u.hp > 0 && u.owner === player);
  if (slenders.length === 0) return;
  for (const u of slenders) {
    pruneTargets(state, u);
    const seen = slenderWatchersOf(state, u).map((o) => o.id);
    if (seen.length > 0) pushTargets(u, seen);
  }
}

export const SLENDER_HOOKS: ExpansionHooks = {
  onTurnStart: (c) => {
    settleSlenderTargets(c);
    for (const u of c.state.units) if (u.type === SLENDER && u.hp > 0 && u.owner === c.player) rememberSlenderHp(u);
  },
  modifyMove: ({ state, unit, move }) => {
    if (unit.type !== SLENDER) return move;
    const d = distToFirstTarget(state, unit);
    // 没有目标：不加速（基础 4）
    return move + strideBonus(d);
  },
  absorbDamage: (c) => absorbSlenderDamage(c),
  onUnitDamaged: (c) => {
    if (c.unit.type !== SLENDER) return;
    restoreSlenderHp(c.unit);
  },
};
