/**
 * 不灭孽蜥 · 把「无限适应」的数值成长接到扩展钩子上（L2，2026-12-17）。
 *
 * 纯函数钩子（读 `custom['lizard:adapt']` 改数值；非不灭孽蜥一律原样返回）：
 *   modifyArmor / modifyStatAtk / modifyMove / modifyRange / modifyVision / modifyAttacks / modifySplash / modifyDamage
 * 带副作用的触发点（改 adapt 成长）：
 *   onUnitDamaged（第 2/4/5/6/9）· onStrike（第 3/7）· 第 8 条在 onTurnStart 之外稍后接
 *   第 1 条死亡复活在 revive.ts（onUnitKilled）
 */
import type { ExpansionHooks } from '../../expansions.ts';
import type { GameState, Unit } from '../../types.ts';
import { LIZARD } from './data.ts';
import { addDmgTaken } from './ai.ts';
import { splashThresholdOf } from './adapt.ts';
import {
  adaptOf,
  flushNextTurnAttacks,
  onDamagedLoseOverArmor,
  onDamagedBySourceType,
  resistMulAgainst,
} from './adapt.ts';

/** 当前有效射程（给“来源射程 ≥ 自己”的判断用；不含地形高差——足够）。 */
function rangeNow(s: GameState, u: Unit): number {
  const a = adaptOf(u);
  return Math.max(1, (s.unitTypes[u.type]?.range ?? 1) + a.rangePlus);
}
/** 当前有效移动（基础 + movePlus + 状态？简化：基础 + movePlus） */
function moveNow(s: GameState, u: Unit): number {
  const a = adaptOf(u);
  return Math.max(1, (s.unitTypes[u.type]?.move ?? 1) + a.movePlus);
}
/** 当前有效视野 */
function visionNow(s: GameState, u: Unit): number {
  const a = adaptOf(u);
  return Math.max(1, (s.unitTypes[u.type]?.vision ?? 1) + a.visionPlus);
}
/**
 * 无限适应（2026-12-18 用户新增）：每回合初，当射程大于视野时，
 * 视野提升到「射程 + 1」——保证「视野比射程大 1」，打得到的地方至少看得见。
 * 只涨不降：射程没超过视野时不动，视原本就比射程大 1 以上时也不动。
 * 用当前有效射程/视野（rangeNow/visionNow，含 adapt 成长）比较，写进 visionPlus 永久生效。
 */
function ensureVisionBeyondRange(s: GameState, u: Unit): void {
  if (u.type !== LIZARD) return;
  const range = rangeNow(s, u);
  const vision = visionNow(s, u);
  if (range > vision) {
    const a = adaptOf(u);
    a.visionPlus += range + 1 - vision;
    u.custom = { ...(u.custom ?? {}), 'lizard:adapt': a };
  }
}

export const LIZARD_HOOKS_REAL: ExpansionHooks = {
  // ── 纯函数：改数值 ──
  modifyArmor: ({ defender, armor }) =>
    defender.type === LIZARD ? Math.round(armor * adaptOf(defender).armorMul) : armor,
  modifyStatAtk: ({ unit, atk }) =>
    unit.type === LIZARD ? Math.round(atk * adaptOf(unit).atkMul) : atk,
  modifyMove: ({ unit, move }) =>
    unit.type === LIZARD ? move + adaptOf(unit).movePlus : move,
  modifyRange: ({ unit, range }) =>
    unit.type === LIZARD ? range + adaptOf(unit).rangePlus : range,
  modifyVision: ({ unit, base }) =>
    unit && unit.type === LIZARD ? base + adaptOf(unit).visionPlus : base,
  // 注：新增的「射程大于视野 → 视野提到射程+1」在 onTurnStart 的 ensureVisionBeyondRange 里落盘 visionPlus，
  // 不靠这里临时算：玩家在两次回合之间看到的视野 / 迷雾 / 侦察都要一致。
  modifyAttacks: ({ unit, attacks }) =>
    unit.type === LIZARD ? attacks + adaptOf(unit).attacksPlus : attacks,
  modifySplash: ({ attacker, splash }) =>
    attacker.type === LIZARD ? splash + adaptOf(attacker).splashPlus : splash,
  /**
   * 第 9 条：对来源兵种的伤害抗性（25%×层，4 层=免疫）；
   * 以及：不灭孽蜥**自己打出的伤害**要乘 adapt.atkMul（「攻击翻倍」成长）——
   * `modifyStatAtk` 只改面板（effectiveStats），实际的 `attackPowerNow` 不调它，
   * 所以攻击翻倍要在这里（modifyDamage，扩展级）落到真伤害上。2026-12-17。
   */
  modifyDamage: ({ attacker, defender, damage }) => {
    let dmg = damage;
    if (attacker.type === LIZARD) dmg = Math.round(dmg * adaptOf(attacker).atkMul);
    if (defender.type === LIZARD) dmg = Math.round(dmg * resistMulAgainst(defender, attacker.type));
    return dmg;
  },

  // ── 带副作用：触发成长 ──
  /**
   * 第 8 条：每回合开始（当前行动方）数“射程里可攻击的单位数” ≥ ceil(射程面积/4) → 溅射 +1。
   * （纯函数钩子里不能写状态，所以放 onTurnStart。）
   */
  onTurnStart: ({ state, player }) => {
    for (const u of state.units) {
      if (u.type !== LIZARD || u.hp <= 0 || u.owner !== player) continue;
      /*
       * 第 7 条「没杀死 → 下回合攻击次数 +1」（2026-12-17 作者再次确认）：上一回合记的
       * 待生效次数在这一刻转到 `attacksPlus`。放在这里而不是出刀当时直接加：
       * 立即加会让本回合连砍时次数当场翻倍、越砍越多（成长速度失控）。
       */
      flushNextTurnAttacks(u, state.seatTurn?.[player] ?? 0);
      // 2026-12-18 用户新增：每回合初，射程大于视野时把视野提到射程 + 1
      ensureVisionBeyondRange(state, u);
      const range = rangeNow(state, u);
      const myBoard = u.board ?? 'earth';
      const inRange = state.units.filter(
        (f) => f.id !== u.id && f.hp > 0 && (f.board ?? 'earth') === myBoard &&
          Math.abs(f.x - u.x) + Math.abs(f.y - u.y) <= range &&
          state.unitTypes[f.type]?.category !== 'building',
      ).length;
      if (inRange >= splashThresholdOf(range)) {
        const a = adaptOf(u);
        a.splashPlus += 1;
        u.custom = { ...(u.custom ?? {}), 'lizard:adapt': a };
      }
    }
  },
  onUnitDamaged: ({ state, unit, amount, source }) => {
    if (unit.type !== LIZARD || amount <= 0) return;
    // AI 的累计伤害账（打伤害最多的单位）
    if (source) addDmgTaken(unit, source.id, amount);
    // 第 9 条：被攻击导致掉血 → 对来源兵种抗性 +1
    if (source) onDamagedBySourceType(unit, source.type);
    // 第 2 条：损失血量 > 当前护甲 → 护甲翻倍
    const curArmor = Math.round((state.unitTypes[unit.type]?.armor ?? 0) * adaptOf(unit).armorMul);
    onDamagedLoseOverArmor(unit, amount, curArmor);
    if (source) {
      // 第 4 条：来源当前移动力 ≥ 自己当前移动力 → 移动 +1
      if (moveNow(state, source) >= moveNow(state, unit)) {
        const a = adaptOf(unit); a.movePlus += 1;
        unit.custom = { ...(unit.custom ?? {}), 'lizard:adapt': a };
      }
      // 第 5 条：来源当前射程 ≥ 自己当前射程 → 射程 +1
      if (rangeNow(state, source) >= rangeNow(state, unit)) {
        const a = adaptOf(unit); a.rangePlus += 1;
        unit.custom = { ...(unit.custom ?? {}), 'lizard:adapt': a };
      }
      // 第 6 条：受到视野外的攻击 → 视野 +1（source 不在自己视野内）
      const dist = Math.abs(source.x - unit.x) + Math.abs(source.y - unit.y);
      if (dist > visionNow(state, unit)) {
        const a = adaptOf(unit); a.visionPlus += 1;
        unit.custom = { ...(unit.custom ?? {}), 'lizard:adapt': a };
      }
    }
  },
};
