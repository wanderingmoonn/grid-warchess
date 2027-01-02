/**
 * 不灭孽蜥 · 把「无限适应」的数值成长接到扩展钩子上（2026-12-17）。
 *
 * 纯函数钩子（读 `custom['lizard:adapt']` 改数值；非不灭孽蜥一律原样返回）：
 *   modifyArmor / modifyStatAtk / modifyMove / modifyRange / modifyVision / modifyAttacks / modifySplash
 *   / modifyDamage / modifySiegeDamage（攻城也乘 atkMul，2027-01-02 加）
 * 带副作用的触发点（改 adapt 成长）：
 *   onUnitDamaged（第 2/4/5/6/9）· onStrike（第 3/7，打单位）· onSiegeStrike（打城不破防也翻倍，2027-01-02 加）
 *   · 第 8 条在 onTurnStart 之外稍后接
 *   第 1 条死亡复活在 revive.ts（onUnitKilled）
 */
import type { ExpansionHooks } from '../../expansions.ts';
import { sameTeam } from '../../query.ts';
import type { GameState, Unit } from '../../types.ts';
import { LIZARD_ADAPT } from './data.ts';
import { addDmgTaken } from './ai.ts';
import { onSplashCountReached } from './adapt.ts';
import {
  adaptOf,
  flushNextTurnAttacks,
  onDamagedLoseOverArmor,
  onDamagedBySourceType,
  resistMulAgainst,
} from './adapt.ts';
import { counterDepthOf, lizardResistCounterId, grantCounter, bumpCounter } from './counter.ts';

/*
 * 2026-12-19：当前有效射程/移动/视野/护甲统一走 `api.effectiveStats`（含地形、光环、
 * 状态、扩展改值，和面板显示同一个数）。以前这里是「基础 + adapt 的 plus」的简化算法，
 * 和实际有效值对不上——比如站在丘陵上的目标护甲比面板显示的低、来源的实际射程比
 * `基础 + 成长` 高。effectiveStats 拿到的是「此刻那个单位真正有多强」。
 */
type EffLike = { armor: number; atk?: number; move?: number; range?: number; vision?: number };
type StatsApi = { effectiveStats?: (s: GameState, u: Unit) => EffLike };
function effStats(api: StatsApi | undefined, s: GameState, u: Unit): EffLike | null {
  try {
    const st = api?.effectiveStats?.(s, u);
    if (st) return st;
  } catch { /* 拿不到就退回简化值 */ }
  return null;
}
function effRange(api: StatsApi | undefined, s: GameState, u: Unit): number {
  const st = effStats(api, s, u);
  if (st && typeof st.range === 'number') return Math.max(1, Math.round(st.range));
  return Math.max(1, (s.unitTypes[u.type]?.range ?? 1) + adaptOf(u).rangePlus);
}
function effMove(api: StatsApi | undefined, s: GameState, u: Unit): number {
  const st = effStats(api, s, u);
  if (st && typeof st.move === 'number') return Math.max(1, Math.round(st.move));
  return Math.max(1, (s.unitTypes[u.type]?.move ?? 1) + adaptOf(u).movePlus);
}
function effVision(api: StatsApi | undefined, s: GameState, u: Unit): number {
  const st = effStats(api, s, u);
  if (st && typeof st.vision === 'number') return Math.max(1, Math.round(st.vision));
  return Math.max(1, (s.unitTypes[u.type]?.vision ?? 1) + adaptOf(u).visionPlus);
}
function effArmor(api: StatsApi | undefined, s: GameState, u: Unit): number {
  const st = effStats(api, s, u);
  if (st) return Math.round(st.armor);
  return Math.round((s.unitTypes[u.type]?.armor ?? 0) * adaptOf(u).armorMul);
}
/**
 * 无限适应（2026-12-18 用户新增）：每回合初，当射程大于视野时，
 * 视野提升到「射程 + 1」——保证「视野比射程大 1」，打得到的地方至少看得见。
 * 只涨不降：射程没超过视野时不动，视原本就比射程大 1 以上时也不动。
 * 用当前有效射程/视野（rangeNow/visionNow，含 adapt 成长）比较，写进 visionPlus 永久生效。
 */
function ensureVisionBeyondRange(s: GameState, u: Unit, api?: StatsApi): void {
  if (!s.unitTypes[u.type]?.abilities?.includes(LIZARD_ADAPT)) return;
  const range = effRange(api, s, u);
  const vision = effVision(api, s, u);
  if (range > vision) {
    const a = adaptOf(u);
    a.visionPlus += range + 1 - vision;
    u.custom = { ...(u.custom ?? {}), 'lizard:adapt': a };
  }
}

export const LIZARD_HOOKS_REAL: ExpansionHooks = {
  // ── 纯函数：改数值 ──
  modifyArmor: ({ state, defender, armor }) =>
    state.unitTypes[defender.type]?.abilities?.includes(LIZARD_ADAPT) ? Math.round(armor * adaptOf(defender).armorMul) : armor,
  modifyStatAtk: ({ state, unit, atk }) =>
    state.unitTypes[unit.type]?.abilities?.includes(LIZARD_ADAPT) ? Math.round(atk * adaptOf(unit).atkMul) : atk,
  modifyMove: ({ state, unit, move }) =>
    state.unitTypes[unit.type]?.abilities?.includes(LIZARD_ADAPT) ? move + adaptOf(unit).movePlus : move,
  modifyRange: ({ state, unit, range }) =>
    state.unitTypes[unit.type]?.abilities?.includes(LIZARD_ADAPT) ? range + adaptOf(unit).rangePlus : range,
  modifyVision: ({ state, unit, base }) =>
    unit && state.unitTypes[unit.type]?.abilities?.includes(LIZARD_ADAPT) ? base + adaptOf(unit).visionPlus : base,
  // 注：新增的「射程大于视野 → 视野提到射程+1」在 onTurnStart 的 ensureVisionBeyondRange 里落盘 visionPlus，
  // 不靠这里临时算：玩家在两次回合之间看到的视野 / 迷雾 / 侦察都要一致。
  modifyAttacks: ({ state, unit, attacks }) =>
    state.unitTypes[unit.type]?.abilities?.includes(LIZARD_ADAPT) ? attacks + adaptOf(unit).attacksPlus : attacks,
  modifySplash: ({ state, attacker, splash }) =>
    state.unitTypes[attacker.type]?.abilities?.includes(LIZARD_ADAPT) ? splash + adaptOf(attacker).splashPlus : splash,
  /**
   * 第 9 条：对来源兵种的伤害抗性（25%×层，4 层=免疫）；
   * 以及：不灭孽蜥**自己打出的伤害**要乘 adapt.atkMul（「攻击翻倍」成长）——
   * `modifyStatAtk` 只改面板（effectiveStats），实际的 `attackPowerNow` 不调它，
   * 所以攻击翻倍要在这里（modifyDamage，扩展级）落到真伤害上。2026-12-17。
   */
  /*
   * 攻城版本（2027-01-02 加）：`modifyDamage` 只在打单位时跑（`computeDamage` 里 `if (!city)`），
   * 孽蜥的攻击翻倍对「砸城」原本一点用没有。这里补上：攻城伤害也乘 atkMul。
   * 和 modifyDamage 同一把尺子（0 层 = 不变），所以没翻倍过的孽蜥砸城和原样一致。
   */
  modifySiegeDamage: ({ state, attacker, damage }) =>
    state.unitTypes[attacker.type]?.abilities?.includes(LIZARD_ADAPT)
      ? Math.round(damage * adaptOf(attacker).atkMul)
      : damage,
  modifyDamage: ({ state, attacker, defender, damage }) => {
    let dmg = damage;
    if (state.unitTypes[attacker.type]?.abilities?.includes(LIZARD_ADAPT)) dmg = Math.round(dmg * adaptOf(attacker).atkMul);
    if (state.unitTypes[defender.type]?.abilities?.includes(LIZARD_ADAPT)) dmg = Math.round(dmg * resistMulAgainst(defender, attacker.type));
    return dmg;
  },
  /* 「xx单位抗性」这条减伤的信息深度：按攻击者兵种报 */
  damageReduceDepth: ({ state, attacker, defender }) => {
    if (!state.unitTypes[defender.type]?.abilities?.includes(LIZARD_ADAPT)) return 0;
    return counterDepthOf(defender, lizardResistCounterId(attacker.type));
  },
  /* 这条抗性被「攻击不能减小伤害」无效化了（法棍压过它）→ 无限适应把它的信息深度翻倍 */
  damageReduceDenied: ({ state, attacker, defender }) => {
    if (!state.unitTypes[defender.type]?.abilities?.includes(LIZARD_ADAPT)) return;
    const id = lizardResistCounterId(attacker.type);
    if (counterDepthOf(defender, id) > 0) bumpCounter(defender, id);
  },

  // ── 带副作用：触发成长 ──
  /**
   * 第 8 条：每回合开始（当前行动方）数「视野内可攻击目标数」，
   * 一旦 > n²（n = 当前溅射半径 + 1）→ 溅射半径长到 n。
   * （纯函数钩子里不能写状态，所以放 onTurnStart。）
   */
  onTurnStart: ({ state, player, api }) => {
    for (const u of state.units) {
      if (!state.unitTypes[u.type]?.abilities?.includes(LIZARD_ADAPT) || u.hp <= 0 || u.owner !== player) continue;
      /*
       * 第 7 条「没杀死 → 下回合攻击次数 +1」（2026-12-17 作者再次确认）：上一回合记的
       * 待生效次数在这一刻转到 `attacksPlus`。放在这里而不是出刀当时直接加：
       * 立即加会让本回合连砍时次数当场翻倍、越砍越多（成长速度失控）。
       */
      flushNextTurnAttacks(state, u, state.seatTurn?.[player] ?? 0);
      // 2026-12-18 用户新增：每回合初，射程大于视野时把视野提到射程 + 1
      ensureVisionBeyondRange(state, u, api);
      const vision = effVision(api, state, u);
      const myBoard = u.board ?? 'earth';
      // 视野内可攻击的目标（不分敌我、不含建筑、不含自己）
      const inVision = state.units.filter(
        (f) => f.id !== u.id && f.hp > 0 && (f.board ?? 'earth') === myBoard &&
          !sameTeam(state, f.owner, u.owner) &&
          Math.abs(f.x - u.x) + Math.abs(f.y - u.y) <= vision &&
          state.unitTypes[f.type]?.category !== 'building',
      ).length;
      onSplashCountReached(state, u, inVision);
    }
  },
  onUnitDamaged: ({ state, unit, amount, source, api }) => {
    if (!state.unitTypes[unit.type]?.abilities?.includes(LIZARD_ADAPT) || amount <= 0) return;
    // AI 的累计伤害账（打伤害最多的单位）
    if (source) addDmgTaken(unit, source.id, amount);
    // 第 9 条：被攻击导致掉血 → 对来源兵种抗性 +1；首次获得这条抗性能力（深度 1）
    if (source) {
      const had = (adaptOf(unit).resist[source.type] ?? 0) > 0;
      onDamagedBySourceType(state, unit, source.type);
      if (!had) grantCounter(unit, lizardResistCounterId(source.type));
      else if (counterDepthOf(unit, lizardResistCounterId(source.type)) === 0) grantCounter(unit, lizardResistCounterId(source.type));
    }
    // 第 2 条：损失血量 > 当前护甲 → 护甲翻倍
    // 2026-12-19：用 effectiveStats（含地形/光环/状态/自己 armorMul）取「当前护甲」，
    // 以前是 round(基础 armor × armorMul)——没算地形光环，和面板显示的护甲对不上。
    const curArmor = effArmor(api, state, unit);
    onDamagedLoseOverArmor(state, unit, amount, curArmor);
    if (source) {
      // 第 4 条：来源当前移动力 ≥ 自己当前移动力 → 移动 +1
      if (effMove(api, state, source) >= effMove(api, state, unit)) {
        const a = adaptOf(unit); a.movePlus += 1;
        unit.custom = { ...(unit.custom ?? {}), 'lizard:adapt': a };
      }
      // 第 5 条：来源当前射程 ≥ 自己当前射程 → 射程 +1
      if (effRange(api, state, source) >= effRange(api, state, unit)) {
        const a = adaptOf(unit); a.rangePlus += 1;
        unit.custom = { ...(unit.custom ?? {}), 'lizard:adapt': a };
      }
      // 第 6 条：受到视野外的攻击 → 视野 +1（source 不在自己视野内）
      const dist = Math.abs(source.x - unit.x) + Math.abs(source.y - unit.y);
      if (dist > effVision(api, state, unit)) {
        const a = adaptOf(unit); a.visionPlus += 1;
        unit.custom = { ...(unit.custom ?? {}), 'lizard:adapt': a };
      }
    }
  },
  /*
   * 2027-01-02 用户：「让无限适应在任何一次攻击行为不破防时都会触发攻击翻倍，不论是打什么」。
   *
   * 「不破防 → 攻翻倍」原本只挂在 `onStrike`（打单位才跑）；砸城走 `doSiege`，不跑 onStrike，
   * 所以攻 10 砸不动护甲 12 的城时不会成长。现在 `doSiege` 结算完多调一次 `onSiegeStrike`：
   * 打掉的血（damage）≤ 城的护甲 → 攻翻倍；和打兵的判据同一把尺子（onStrike 里也是 dmg ≤ armor）。
   * 不碰本刀伤害（翻转写在伤害之后，下一刀才按新攻击算——和打兵一致）。
   */
  onSiegeStrike: ({ state, attacker, city, damage }) => {
    if (!state.unitTypes[attacker.type]?.abilities?.includes(LIZARD_ADAPT)) return;
    if (damage <= city.armor) {
      const a = adaptOf(attacker);
      a.atkMul *= 2;
      attacker.custom = { ...(attacker.custom ?? {}), 'lizard:adapt': a };
    }
  },
};
