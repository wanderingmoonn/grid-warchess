/**
 * 现实稳定锚 · 建筑废墟 + 「装车 / 变回建筑」+ 单兵 AI。
 *
 * ── 废墟（仿城市废墟）──
 * 用户口径：「模仿城市废墟那样变成中立单位、走上去可以重建」：
 *   · 建筑被打死 → **不删除**，改成废墟：`owner = null`（中立）、`hp = 0`、
 *     `custom['reality-anchor:ruined'] = true`（还留着原主 `formerOwner` 记在 custom 里）；
 *   · 废墟**走上去**就能重建（仿城市：陆军入驻废墟 → 重建）：重建 = 变回建筑、回血、归重建者；
 *   · 废墟期间不能被攻击/不能被锁（`hp <= 0` 本来就进不了攻击目标），
 *     但玩家可以走上去触发重建。
 *
 * 怎么做到「被打死 → 变废墟不删除」：核心 `killUnit` 无条件删除单位；这里用**锁血式**
 * 拦截——`absorbDamage` 在「这一下会打死」时把伤害吞掉并立刻把锚切成废墟（hp 设 0、
 * owner 设 null），不触发死亡流程（单位还在 s.units 里）。
 *
 * ── 装车（建筑 ⇄ 可移动形态）──
 *   · 建筑（`reality-anchor`）的单位动作「装车」（按钮）→ 原地变成「可移动现实稳定锚」
 *     `reality-anchor-cart`（移动力 3、陆地、光环半径 1）；
 *   · 可移动形态的单位动作「变成建筑」→ 原地变回「现实稳定锚」建筑。
 *   都走核心的 `transformUnitType`（只改兵种 + 按血量比例换算）；坐标不变。
 */
import type { Action, GameState, PlayerId, Unit } from '../../types.ts';
import type { ExpansionHooks, UnitAiCtx, UnitAiProfile, UnitAiResult } from '../../expansions.ts';
import { forcedWalkDeps } from '../common/forced-walk-hook.ts';
import {
  ANCHOR_ACT_PACK,
  ANCHOR_ACT_UNPACK,
  ANCHOR_ACT_UPGRADE,
  ANCHOR_ACT_CRAFT,
  ANCHOR_CRAFT_COST,
  ANCHOR_AI_PROFILE,
  ANCHOR_RUINED_KEY,
  ANCHOR_DEPTH_STEP,
  ANCHOR_AURA_DEPTH,
  ANCHOR_AURA_ABILITY,
  ANCHOR_CART_AURA_ABILITY,
  REALITY_ANCHOR,
  REALITY_ANCHOR_CART,
} from './data.ts';
import { anchorDepthOf, anchorUpgradeCost, upgradeAnchorDepth as anchorUpgrade } from './depth.ts';
import { craftPersonalAnchor } from './craft.ts';

/** 这个单位是不是「现实稳定锚」建筑（挂了 `reality-anchor-aura` 能力） */
export function isAnchorBuilding(s: GameState, u: { type: string }): boolean {
  return s.unitTypes[u.type]?.abilities?.includes(ANCHOR_AURA_ABILITY) === true;
}

/** 这个单位是不是「可移动现实稳定锚」（挂了 `reality-anchor-cart-aura` 能力） */
export function isAnchorCart(s: GameState, u: { type: string }): boolean {
  return s.unitTypes[u.type]?.abilities?.includes(ANCHOR_CART_AURA_ABILITY) === true;
}

/** 这个单位现在是废墟吗（`hp <= 0` 且带废墟标记） */
export function isAnchorRuined(u: { hp: number; custom?: Record<string, unknown> }): boolean {
  return u.hp <= 0 && u.custom?.[ANCHOR_RUINED_KEY] !== undefined;
}

/**
 * 把锚切成「废墟」：不删除单位、`owner = null`（中立）、`hp = 0`、留原主。
 * 只在建筑/可移动形态上调用。
 */
export function turnIntoRuin(_s: GameState, u: Unit): void {
  const former = u.owner;
  u.hp = 0;
  /* **中立**：`Unit.owner` 的类型是 `PlayerId`（不能是 null —— 放宽会给全仓 1000+ 处
   * 「有主」假设的读法制造编译错）。这里用空串 `''` 表示中立：不是任何席位，
   * `sameTeam('')` 为 false（跟谁都不是同队）、`unitsOf('')` 不会把它算成谁的兵。
   *
   * 还要给两个「不会被挡路/不会被查玩家」的标记（`Unit.custom`）：
   *   · `containment:ruined` = true：寻路时**废墟不挡路**（走上去就是重建）；
   *   · `unitAiProfile` 清掉（没有 AI；`owner=''` 不在任何席位的回合里）。 */
  u.owner = '' as unknown as PlayerId;
  const next: Record<string, unknown> = {
    ...(u.custom ?? {}),
    [ANCHOR_RUINED_KEY]: true,
    'reality-anchor:formerOwner': former,
    'containment:ruined': true,
  };
  delete next.unitAiProfile;
  delete next.unitAiAutonomy;
  u.custom = next;
}

/**
 * `absorbDamage` 拦截：**这一下会打死这只锚**时，把伤害吞掉并立刻切废墟。
 *
 * 返回吞掉的伤害（= amount 全部）→ 引擎 `toHp` 归 0 → 不扣血、不触发死亡流程；
 * 我们自己在吞掉前把 `hp` 设 0 并标废墟/中立。
 * （用户口径：被打死就变废墟；所以「会打死」的那一下触发，不挨打的伤害照常正常扣。）
 */
export function absorbDeadlyAnchorDamage(c: { state: GameState; victim: Unit; amount: number }): number {
  const u = c.victim;
  if (!isAnchorBuilding(c.state, u) && !isAnchorCart(c.state, u)) return 0;
  if (u.hp <= 0) return 0;
  if (isAnchorRuined(u)) return 0;
  const dmg = Math.max(0, Math.round(c.amount));
  if (dmg <= 0) return 0;
  /* 这一下不足以打死 → 正常挨打（不拦截） */
  if (dmg < u.hp) return 0;
  /* 会打死 → 吞掉 + 立刻切废墟 */
  turnIntoRuin(c.state, u);
  return dmg;
}

/** 深度：这一下「吞伤害」自己的信息深度 —— 跟锚的初始光环深度一致（2026-12-25 初始 90）。
 *  实际运行时读锚自己的当前深度（`anchorDepthOf`，可提升）；这个常量只当默认值用。 */
export const ANCHOR_ABSORB_DEPTH = ANCHOR_AURA_DEPTH;

/**
 * 废墟上重建：走上去的**地面部队**（当值席位的单位）→ 变回建筑、归重建者。
 * 由 `onUnitStep` 在单位踏进废墟格时触发（每一步都查）。
 * 返回是否重建了。
 */
export function tryRebuildAnchorAt(s: GameState, mover: Unit, toX: number, toY: number): boolean {
  if (mover.hp <= 0) return false;
  if (!mover.owner) return false;
  const u = s.units.find((x) => x.id !== mover.id && isAnchorBuilding(s, x) && isAnchorRuined(x)
    && x.x === toX && x.y === toY && (x.board ?? 'earth') === (mover.board ?? 'earth'));
  if (!u) return false;
  u.hp = Math.max(1, Math.ceil((s.unitTypes[REALITY_ANCHOR]?.maxHp ?? 120)));
  u.owner = mover.owner;
  const cur = { ...(u.custom ?? {}) };
  delete cur[ANCHOR_RUINED_KEY];
  delete cur['reality-anchor:formerOwner'];
  delete cur['containment:ruined'];
  u.custom = cur;
  return true;
}

/** 装车：建筑 → 可移动形态（`transformUnitType`；原地、按血量比例换算） */
export function packAnchor(s: GameState, u: Unit): boolean {
  if (!isAnchorBuilding(s, u) || u.hp <= 0) return false;
  const deps = forcedWalkDeps() as unknown as { transform?: (s: GameState, u: Unit, to: string) => boolean } | null;
  if (deps?.transform) return deps.transform(s, u, REALITY_ANCHOR_CART);
  return false;
}

/** 变回建筑：可移动形态 → 建筑 */
export function unpackAnchor(s: GameState, u: Unit): boolean {
  if (!isAnchorCart(s, u) || u.hp <= 0) return false;
  const deps = forcedWalkDeps() as unknown as { transform?: (s: GameState, u: Unit, to: string) => boolean } | null;
  if (deps?.transform) return deps.transform(s, u, REALITY_ANCHOR);
  return false;
}

/** 单位动作按钮（建筑 → 「装车」；可移动形态 → 「变成建筑」；两者都可以「提高现实稳定度」） */
export function anchorUnitActions(c: { state: GameState; unit: Unit; viewer: PlayerId }): Array<{
  id: string; label: string; detail?: string; group?: string; note?: string; disabled?: boolean;
}> {
  const u = c.unit;
  if (u.hp <= 0) return [];
  const curDepth = anchorDepthOf(u);
  const cost = anchorUpgradeCost(curDepth);
  const gold = c.state.players[u.owner]?.gold ?? 0;
  const upgrade = {
    id: ANCHOR_ACT_UPGRADE,
    label: '提高现实稳定度',
    detail: `花 ${cost} 金把光环的现实稳定度从 ${curDepth} 提到 ${curDepth + ANCHOR_DEPTH_STEP}（可一回合多次）`,
    group: '现实稳定锚',
    note: gold >= cost ? `${cost} 金` : `金币不足（需 ${cost} 金）`,
    disabled: gold < cost,
  };
  if (isAnchorBuilding(c.state, u)) {
    return [
      { id: ANCHOR_ACT_PACK, label: '装车', detail: '原地变成可移动现实稳定锚（移动力 3、光环半径 1）', group: '现实稳定锚' },
      {
        id: ANCHOR_ACT_CRAFT,
        label: '制造单兵现实稳定锚',
        detail: `花 ${ANCHOR_CRAFT_COST} 金造一件单兵现实稳定锚，自动放进相邻格子的单位背包（没单位就丢到空陆地）`,
        group: '现实稳定锚',
        note: gold >= ANCHOR_CRAFT_COST ? `${ANCHOR_CRAFT_COST} 金` : `金币不足（需 ${ANCHOR_CRAFT_COST} 金）`,
        disabled: gold < ANCHOR_CRAFT_COST,
      },
      upgrade,
    ];
  }
  if (isAnchorCart(c.state, u)) {
    return [
      { id: ANCHOR_ACT_UNPACK, label: '变成建筑', detail: '原地变回现实稳定锚建筑（光环半径 2）', group: '现实稳定锚' },
      upgrade,
    ];
  }
  return [];
}

/** 处理 `UNIT_ACTION`：装车 / 变成建筑 / 提高现实稳定度 / 制造单兵现实稳定锚 */
export function anchorOnUnitAction(c: { state: GameState; unit: Unit; actionId: string }): string | null {
  if (c.actionId === ANCHOR_ACT_PACK) {
    if (!packAnchor(c.state, c.unit)) return '现在不能装车';
    return null;
  }
  if (c.actionId === ANCHOR_ACT_UNPACK) {
    if (!unpackAnchor(c.state, c.unit)) return '现在不能变成建筑';
    return null;
  }
  if (c.actionId === ANCHOR_ACT_UPGRADE) {
    return anchorUpgrade(c.state, c.unit);
  }
  if (c.actionId === ANCHOR_ACT_CRAFT) {
    return craftPersonalAnchor(c.state, c.unit);
  }
  return '不认识的锚操作';
}

/**
 * 锚的单兵 AI：**原地不动**（保留给「如果给锚指定了 aiProfile」的场景）。
 * 现实稳定锚的兵种定义**不写 `aiProfile`**（不自动接管）；2026-12-25 起写 `seat`（`@reality-anchor`）——
 * 进场带自己的收容物阵营。
 */
export const ANCHOR_AI: UnitAiProfile = {
  id: ANCHOR_AI_PROFILE,
  handler: (_c: UnitAiCtx): UnitAiResult => ({
    claim: { actions: [] as Action[], reason: '现实稳定锚：守着不动' },
  }),
};

/** `absorbDamageDepth` 用的「按 victim 报深度」：锚的单位返回它自己当前的信息深度
 *  （可提升；没提升 = ANCHOR_ABSORB_DEPTH = 初始深度），别的 0。 */
export function absorbDeadlyAnchorDamageDepth(c: { state: GameState; victim: Unit }): number {
  if (!isAnchorBuilding(c.state, c.victim) && !isAnchorCart(c.state, c.victim)) return 0;
  const d = anchorDepthOf(c.victim);
  return d > 0 ? d : ANCHOR_ABSORB_DEPTH;
}

/** 锚的钩子（不进 mergeHooks 的那几个：absorbDamage 走模块 hooks，装车走单位动作） */
export const ANCHOR_UNIT_HOOKS: Pick<ExpansionHooks, 'absorbDamage' | 'absorbDamageDepth' | 'unitActions' | 'onUnitAction'> = {
  absorbDamage: (c) => absorbDeadlyAnchorDamage(c),
  absorbDamageDepth: (c) => absorbDeadlyAnchorDamageDepth(c),
  unitActions: (c) => anchorUnitActions(c) as never,
  onUnitAction: (c) => anchorOnUnitAction(c),
};

