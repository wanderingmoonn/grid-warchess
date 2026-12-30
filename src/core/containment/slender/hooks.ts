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

import { slenderWatchersOf } from './gaze.ts';
import {
  pruneTargets,
  pushTargets,
  distToFirstTarget,
  strideBonus,
  rememberRealState,
  firstWantedTarget,
  rageMulFor,
} from './targets.ts';
import { absorbSlenderDamage, restoreSlenderHp, rememberSlenderHp, SLENDER_LOCK_DEPTH } from './immortal.ts';
import { teleportToCrossBoardTarget } from './crossboard.ts';

/** 回合开始：每只瘦长鬼影刷新名单（清死的、追加新看到的） */
export function settleSlenderTargets(c: {
  state: import('../../types.ts').GameState;
  player: import('../../types.ts').PlayerId;
  /** 没传就不用传送（老测试直接调 settleSlenderTargets({state, player}) 的兼容） */
  canStand?: (s: import('../../types.ts').GameState, board: string, x: number, y: number, type: string) => boolean;
}): void {
  const { state, player } = c;
  rememberRealState(state);
  const slenders = state.units.filter((u) => state.unitTypes[u.type]?.abilities?.includes('slender-immortal') && u.hp > 0 && u.owner === player);
  if (slenders.length === 0) return;
  for (const u of slenders) {
    pruneTargets(state, u);
    const seen = slenderWatchersOf(state, u).map((o) => o.id);
    if (seen.length > 0) pushTargets(u, seen);
    /*
     * 「步影随形」跨图：第一个想打的目标在别的图上（地球↔口袋次元……）
     * → 移动力加了也没用，直接传送到目标所在格（有人就最近可站空格）。
     * 注意：要在**追加新看到的目标之前**？不——先看传送（目标可能已经被 prune 掉死目标）。
     * 顺序：prune → 传送（按名单里第一个还活着且跨图的）→ 再追加新看到的（同图的）。
     */
    if (c.canStand) teleportToCrossBoardTarget(state, u, c.canStand);
  }
}

export const SLENDER_HOOKS: ExpansionHooks = {
  onTurnStart: (c) => {
    settleSlenderTargets({ state: c.state, player: c.player, canStand: (st, board, x, y, type) => c.api.canStandAt(st, board, x, y, type) });
    for (const u of c.state.units) if (c.state.unitTypes[u.type]?.abilities?.includes('slender-immortal') && u.hp > 0 && u.owner === c.player) rememberSlenderHp(u);
  },
  modifyMove: ({ state, unit, move }) => {
    if (!state.unitTypes[unit.type]?.abilities?.includes('slender-stride')) return move;
    const d = distToFirstTarget(state, unit);
    // 没有目标：不加速（基础 4）
    return move + strideBonus(d);
  },
  /*
   * 「愈杀愈强」：对同一目标每攻击一次，下一次基础攻击力翻倍；换目标回到基础。
   * 倍率 = 2^hits（hits 记在 custom['slender:rage']，每次攻击成功后由 onStrike 或
   * onUnitDamaged? 记——见下）。这里只改“攻击力”，伤害结算仍走引擎。
   */
  modifyStatAtk: ({ state, unit, atk }) => {
    if (!state.unitTypes[unit.type]?.abilities?.includes('slender-escalate')) return atk;
    const t = firstWantedTarget(state, unit);
    const mul = rageMulFor(unit, t?.id);
    return Math.round(atk * mul);
  },
  /*
   * 实战伤害：modifyStatAtk 只改面板（effectiveStats），`attackPowerNow` 不调它
   * （孽蜥踩过同一个坑）→ 翻倍要在这里（modifyDamage，攻击−护甲之前的伤害）落到真伤害上。
   * 只对「正在打的单位目标」翻倍；打城/打挡路建筑不翻倍（rage 只在打单位时记）。
   */
  modifyDamage: ({ state, attacker, defender, damage }) => {
    if (!state.unitTypes[attacker.type]?.abilities?.includes('slender-escalate')) return damage;
    if (!defender || !defender.id) return damage;
    const mul = rageMulFor(attacker, defender.id);
    return mul === 1 ? damage : Math.round(damage * mul);
  },
  absorbDamage: (c) => absorbSlenderDamage(c),
  /* 锁血的信息深度；按 victim 报 */
  absorbDamageDepth: (c) => (c.state.unitTypes[c.victim.type]?.abilities?.includes('slender-immortal') ? SLENDER_LOCK_DEPTH : 0),
  onUnitDamaged: (c) => {
    if (!c.state.unitTypes[c.unit.type]?.abilities?.includes('slender-immortal')) return;
    restoreSlenderHp(c.unit);
  },
};
