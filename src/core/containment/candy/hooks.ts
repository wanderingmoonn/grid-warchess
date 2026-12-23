/**
 * 「甜味空气糖」的钩子（2026-12-22 R4 / C 步）。
 *
 * 一、**维护费**（每回合开始）：`onTurnStart` 里对每个「身上有生物力场能力」的单位，
 *     从**所属阵营**（单位 owner 这一席）的金库扣 `CANDY_UPKEEP_GOLD`（50）金币：
 *       · 扣得起 → 记 `custom['air-candy:activeTurn'] = 这一席的回合号`（= 本回合有效）；
 *       · 扣不起 → 把标记清掉（本回合失效；下回合再扣、扣得起就恢复）。
 *     为什么用「这一席的回合号」而不是全局 `s.turn`：`seatTurn[owner]` 只在轮到这一席时才 +1，
 *     而回合开始的钩子就是这一席的回合——两者一致。写 `seatTurn` 不对时退回 `s.turn`。
 *
 * 二、**数值翻倍**：`isFieldOn(s, u)` 为真（有生物力场能力且本回合有效）时，
 *     `modifyRange` / `modifyVision` / `modifyMove` / `modifyAttacks` / `modifyArmor`
 *     各把入参 ×2。这些是扩展级钩子（按顺序链式），别人的加成（如不灭孽蜥的成长）
 *     会先加进来、这里再翻倍——「翻倍」按字面就是 ×2。
 *     注意 `effectiveRange` 有 `Math.max(1, …)` 下限、`modifyArmor` 也有别处兜底，
 *     这里只负责乘法，别的照旧。
 *
 * 三、**减伤**（「即将掉血前」）：`onBeforeLoseHp` 返回 `min(CANDY_DAMAGE_CUT, amount)`
 *     （减 10 点，不足则减到 0）；`onBeforeLoseHpDepth` 只给「力场本回合生效」的
 *     victim 报 37（生物力场的信息深度），供「攻击不能减小伤害」（法棍 101）按深度裁决。
 *     别的 victim 报 0——不能因为场上有糖就替所有人报 37。
 */
import type { ExpansionHooks } from '../../expansions.ts';
import type { GameState, Unit } from '../../types.ts';
import { CANDY_FIELD_ABILITY, CANDY_FIELD_DEPTH, CANDY_DAMAGE_CUT, CANDY_ACTIVE_TURN_KEY, CANDY_UPKEEP_GOLD, CANDY_EAT_COUNT_KEY } from './data.ts';

/** 这一席的「回合号」（`seatTurn[owner]`；没有就用全局 `s.turn`） */
function seatTurnOf(s: GameState, owner: string): number {
  const n = s.seatTurn?.[owner as keyof typeof s.seatTurn];
  return typeof n === 'number' ? n : s.turn;
}

/** 这个单位身上有没有「生物力场」能力（兵种能力 + 后天能力 + 物品授予） */
function hasFieldAbility(s: GameState, u: Unit): boolean {
  return (abilitiesOfUnit(s, u) ?? []).includes(CANDY_FIELD_ABILITY);
}

/** 无 GameState 的能力判定（只看 `u.extraAbilities`，够用于「吃过没吃过」） */
function hasFieldAbilityIn(u: Unit): boolean {
  return (u.extraAbilities ?? []).includes(CANDY_FIELD_ABILITY);
}

/**
 * 读一个单位的全部能力 id（不走 rules.abilitiesOf：收容包不能 import rules）。
 * 合并：兵种 `abilities` + `u.extraAbilities` + 未到期的 `u.tempAbilities`。
 * 「生物力场」是**吃糖（能力的 onUse）时写进 `extraAbilities`** 的，不是物品自身的
 * `ItemDef.ability` 给的（`grantsAbility` 已删）——所以这里不需要查物品。
 */
function abilitiesOfUnit(s: GameState, u: Unit): string[] {
  const out: string[] = [...(s.unitTypes[u.type]?.abilities ?? [])];
  for (const id of u.extraAbilities ?? []) if (!out.includes(id)) out.push(id);
  const now = seatTurnOf(s, u.owner);
  for (const t of u.tempAbilities ?? []) if (t.until > now) for (const id of t.ids) if (!out.includes(id)) out.push(id);
  return out;
}

/**
 * 生物力场「这个回合有效吗」：有这条能力，且本回合已交过维护费
 * （`custom['air-candy:activeTurn'] === 这一席的回合号`）。
 */
export function isCandyFieldOn(s: GameState, u: Unit): boolean {
  if (u.hp <= 0) return false;
  if (!hasFieldAbility(s, u)) return false;
  /* 测试/模拟开关 `config.candyIgnoreUpkeep`：不扣维护费、有这条能力就直接算生效。
   * 上帝模式**不豁免**维护费（用户 2026-12-22 定：上帝模式也要扣，方便模拟）。 */
  if (s.config?.candyIgnoreUpkeep === true) return true;
  const mark = (u.custom as Record<string, unknown> | undefined)?.[CANDY_ACTIVE_TURN_KEY];
  return typeof mark === 'number' && mark === seatTurnOf(s, u.owner);
}

/**
 * 「能力在不在身上」（给面板/查询用）：有生物力场能力就算——不管这个回合交没交维护费。
 * 和 `isCandyFieldOn` 的区别：那个是「这个回合数值/减伤生不生效」。
 */
export function hasCandyField(s: GameState, u: Unit): boolean {
  return hasFieldAbility(s, u);
}

/**
 * 「生物力场 n」的 n = 吃糖次数（2026-12-22 用户：多次吃糖 → 能力带变量 n，n 为吃糖次数；
 * 只影响减伤：减少 10*n 伤害）。
 * 存在 `custom['air-candy:eatCount']`；老存档/没有记录但有能力的单位按 1 算（吃过一次）。
 */
export function candyEatCountOf(u: Unit): number {
  const raw = (u.custom as Record<string, unknown> | undefined)?.[CANDY_EAT_COUNT_KEY];
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0) return Math.floor(raw);
  return hasFieldAbilityIn(u) ? 1 : 0;
}

/** 记一次吃糖：n +1（返回新的 n） */
export function bumpCandyEatCount(u: Unit): number {
  /* 只认「已记录」的次数：老存档没记录但已有能力 = 吃过一次 → 本次算第 2 次；
   * 第一次吃（之前没能力）→ 1。**不能**用 candyEatCountOf（它会把"没记录但有能力的"
   * 默认算 1，第一次吃完能力已挂上后 +1 就变成 2 了——踩过）。 */
  const raw = (u.custom as Record<string, unknown> | undefined)?.[CANDY_EAT_COUNT_KEY];
  const prev = typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
  const n = prev > 0 ? prev + 1 : 1;
  u.custom = { ...(u.custom ?? {}), [CANDY_EAT_COUNT_KEY]: n };
  return n;
}

/** 这次的减伤 = CANDY_DAMAGE_CUT × n（吃糖次数）；没能力返回 0 */
export function candyDamageCutOf(u: Unit): number {
  if (!hasFieldAbilityIn(u)) return 0;
  return CANDY_DAMAGE_CUT * candyEatCountOf(u);
}

/**
 * 「生物力场 n」的显示名（2026-12-22 用户：能力带变量 n → 「生物力场 n」，n = 吃糖次数）。
 * 不在 `u.extraAbilities` 里改 id（id 是 `air-candy-biofield` 不变，钩子/信息深度照旧）；
 * 只在**显示层**把名字换成带 n 的形式。n ≤ 1 时仍叫「生物力场」（已吃过一次就是 1）。
 */
export function candyAbilityDisplayName(baseName: string, u: Unit): string {
  const n = candyEatCountOf(u);
  return n > 1 ? `${baseName} ${n}` : baseName;
}

/** 面板词条 chip 用的：`生物力场 2`、`生物力场`（n=1）——只针对这条能力 */
export function candyAbilityNameForChip(abilityId: string, baseName: string, u: Unit): string {
  return abilityId === CANDY_FIELD_ABILITY ? candyAbilityDisplayName(baseName, u) : baseName;
}

/**
 * 每回合开始：给所有带生物力场的单位扣维护费（从它 owner 这一席的金库扣）。
 * 扣得起 → 记本回合有效；扣不起 → 清标记（本回合失效）。
 *
 * 同一个单位（同一席）一回合只扣一次：用 `custom['air-candy:paidTurn']` 记。
 * 放在 `onTurnStart`（收容包的 `CONTAINMENT.hooks.onTurnStart` 里会被调用）。
 */
export function settleCandyUpkeep(s: GameState, player: string): void {
  /* 测试/模拟开关 `config.candyIgnoreUpkeep`：只给测试用，跳过扣费（不碰金库、不写标记）。
   * 上帝模式照常扣（用户 2026-12-22 定）。 */
  if (s.config?.candyIgnoreUpkeep === true) return;
  const turn = seatTurnOf(s, player);
  for (const u of s.units) {
    if (u.owner !== player) continue;
    if (u.hp <= 0) continue;
    if (!hasFieldAbility(s, u)) continue;
    const custom = (u.custom ?? {}) as Record<string, unknown>;
    if (custom['air-candy:paidTurn'] === turn) continue;
    const p = s.players[player];
    const gold = p?.gold ?? 0;
    const next: Record<string, unknown> = { ...custom, 'air-candy:paidTurn': turn };
    if (gold >= CANDY_UPKEEP_GOLD) {
      if (p) p.gold = gold - CANDY_UPKEEP_GOLD;
      next[CANDY_ACTIVE_TURN_KEY] = turn;
      s.log = s.log ?? [];
      // 维护费不刷屏：安静扣（失败才在下面记一条）
    } else {
      delete next[CANDY_ACTIVE_TURN_KEY];
    }
    u.custom = next;
  }
}

export const CANDY_HOOKS: ExpansionHooks = {
  onTurnStart: (c) => {
    settleCandyUpkeep(c.state, c.player);
  },
  /* ── 数值翻倍（只对「生物力场本回合有效」的单位）── */
  modifyRange: ({ state, unit, range }) => (isCandyFieldOn(state, unit) ? range * 2 : range),
  modifyVision: ({ state, unit, base }) => (unit && isCandyFieldOn(state, unit) ? base * 2 : base),
  modifyMove: ({ state, unit, move }) => (isCandyFieldOn(state, unit) ? move * 2 : move),
  modifyAttacks: ({ state, unit, attacks }) => (isCandyFieldOn(state, unit) ? attacks * 2 : attacks),
  modifyArmor: ({ state, defender, armor }) => (isCandyFieldOn(state, defender) ? armor * 2 : armor),
  /* ── 减伤：即将掉血前减 10×n 点（n = 吃糖次数；不足则减到 0）── */
  onBeforeLoseHp: ({ state, victim, amount, attrition, sourceAbility }) => {
    if (!isCandyFieldOn(state, victim)) return 0;
    /* 内源损耗（attrition：中毒/腐烂/自损）也走这里了。
     * 生物力场（深度 37）对深度更浅的内源损耗**照减**——例如占据面具「腐烂」深度 7：
     * 37 > 7 → 力场减伤生效（「腐烂也经过深度裁决」的预期结果）。
     * 以后若有更深的内源损耗（>37）要压过力场，在这里按 sourceAbility 的深度比。 */
    void attrition; void sourceAbility;
    return Math.min(candyDamageCutOf(victim), Math.max(0, amount));
  },
  onBeforeLoseHpDepth: ({ state, victim }) => {
    /* 只给「这个回合生物力场真的生效」的 victim 报 37（和 `absorbDamageDepth`
     * 一样按 victim 判，不是「场上有糖的单位就报」）。交没交上维护费由
     * `isCandyFieldOn` 说了算——力场没生效就没有减伤可挡，深度不该报。 */
    return isCandyFieldOn(state, victim) ? CANDY_FIELD_DEPTH : 0;
  },
};
