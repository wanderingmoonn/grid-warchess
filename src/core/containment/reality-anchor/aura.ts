/**
 * 现实稳定锚 · 「现实稳定光环」的规则实现。
 *
 * 用户口径：
 *   · 光环：信息深度 **100**；**光环内所有信息深度 >0 且 <100 的机制被无效化**；
 *   · 半径：建筑 2 / 可移动形态 1 / 单兵物品 1；
 *   · 深度 0 的普通影响（普通攻击、普通状态……）照常；深度 ≥ 100 的（法棍 101、蜡像 200、
 *     瘦长 1000、药瓶 10000、另一位稳定锚 100）**不无效化**。
 *
 * 实现：这是「统计光环内所有信息深度裁决」——凡是走引擎裁决入口的机制（状态施加 / 位移 /
 * 心智 / 死亡 / 伤害 / 即将掉血前…），在裁决时若**目标在某个稳定锚的光环内**，且这次机制
 * 的来源能力深度落在 (0,100) 区间 → 否决（无效化）。
 *
 * 引擎侧给了个统一闸门 `rejectEffect`（信息深度裁决在入口处问一遍）；但稳定锚与装甲不同：
 * 它只挡 (0,100) 的**有深度**机制（深度 0 的普通攻击要放行）。所以：
 *   · 用 `rejectEffectDepth`（本次影响来源能力的深度）判：> 0 且 < 100 才拒；
 *   · 归谁拒：这一下有谁在 `rejectEffect` 里说「我在场、这是我的光环范围」。为让稳定锚能
 *     拿到「来源能力深度」，核心把 `sourceDepth` 也塞进 `rejectEffect` 的上下文。
 */
import type { GameState, PlayerId, Unit } from '../../types.ts';
import { boardIdOf } from '../../board.ts';
import { distBetweenUnits, footprintOf } from '../../query.ts';
import { lookupAbility } from '../common/ability-lookup-hook.ts';
import { STATUS_REGISTRY } from '../../statuses.ts';
import {
  ANCHOR_AURA_ABILITY,
  ANCHOR_AURA_DEPTH,
  ANCHOR_AURA_RADIUS,
  ANCHOR_CART_AURA_ABILITY,
  ANCHOR_CART_AURA_RADIUS,
  PERSONAL_ANCHOR_AURA_ABILITY,
  PERSONAL_ANCHOR,
  PERSONAL_ANCHOR_AURA_RADIUS,
  REALITY_ANCHOR,
  REALITY_ANCHOR_CART,
} from './data.ts';

/** 某条能力的信息深度（查不到 = 0）。查不到时再看它是不是一条「状态」的 id
 *  （如腐烂 `possession-mask-rot` 的 sourceAbility 传的是状态 id：深度写在状态自己的
 *  `traits['containment:infoDepth']` 上 = 7）。 */
function abilityDepth(id: string | undefined): number {
  if (id === undefined) return 0;
  const d = lookupAbility(id)?.infoDepth;
  if (typeof d === 'number' && Number.isFinite(d)) return d;
  const st = STATUS_REGISTRY[id]?.traits?.['containment:infoDepth'];
  return typeof st === 'number' && Number.isFinite(st) ? st : 0;
}

/** 一个「稳定锚光环源」的半径（建筑 2 / 可移动 1 / 单兵物品 1） */
function anchorRadiusOf(u: Unit): number {
  if (u.type === REALITY_ANCHOR) return ANCHOR_AURA_RADIUS;
  if (u.type === REALITY_ANCHOR_CART) return ANCHOR_CART_AURA_RADIUS;
  /* 背包里带着「单兵现实稳定锚」（被动物品：进背包即生效） */
  if ((u.items ?? []).some((it) => it.id === PERSONAL_ANCHOR)) return PERSONAL_ANCHOR_AURA_RADIUS;
  return 0;
}

/** 场上所有「带稳定锚光环」的单位（建筑 / 可移动形态 / 带单兵锚物品的单位） */
function anchorSources(s: GameState): Array<{ u: Unit; radius: number }> {
  const out: Array<{ u: Unit; radius: number }> = [];
  for (const u of s.units) {
    if (u.hp <= 0) continue;
    const r = anchorRadiusOf(u);
    if (r > 0) out.push({ u, radius: r });
  }
  return out;
}

/**
 * 这个**格子**此刻在不在「稳定锚光环」内（按「要在这里生成一个占地 `footprint` 的单位」判：
 * 任一稳定锚的占地到这块占地的距离 ≤ 半径。光环按格子而不是按人判——生成前还没有单位可问）。
 */
export function inRealityAnchorAuraAt(
  s: GameState,
  board: string,
  x: number,
  y: number,
  footprint = 1,
): boolean {
  const n = Math.max(1, Math.floor(footprint));
  for (const { u: src, radius } of anchorSources(s)) {
    if (boardIdOf(src) !== board) continue;
    const sn = footprintOf(s, src);
    const dx = Math.max(0, Math.max(x - (src.x + sn - 1), src.x - (x + n - 1)));
    const dy = Math.max(0, Math.max(y - (src.y + sn - 1), src.y - (y + n - 1)));
    if (dx + dy <= radius) return true;
  }
  return false;
}

/**
 * 这个单位此刻在不在「稳定锚光环」内（任一稳定锚到它占地外缘距离 ≤ 半径）。
 *
 * `hp > 0` 的门槛只对**「伤害 / 位移 / 心智 / 死亡」**这些「打在活人身上」的裁决有意义；
 * 对「状态施加」这种**可以落在 hp=0 单位身上**的裁决（死亡终结的「身后事」）不能按 hp 一刀切——
 * 否则 hp=0 的单位永远判「不在光环内」、稳定锚就挡不住它被贴状态。所以按 `kind` 分开：
 *   · `status`（以及 `kill` / `mind` 等）→ 用 `inRealityAnchorAuraAt(state, board, x, y, footprint)`
 *     按格子判，**不看 hp**；
 *   · 其余（`damage` / `displace`）→ 照旧 `inRealityAnchorAura`（hp<=0 早返回 false）。
 */
function anchorAuraForTarget(s: GameState, target: Unit, viaKind?: string): boolean {
  /* `status`（贴「身后事」）必须按格子判（不看 hp）：光环内的 hp=0 单位贴不上身后事，
   * 按 §442 的口径要「**卡在 hp=0**」。
   * `kill`（拦截死亡）只在**目标还活着（hp > 0）**时按格子判——把「被打到 0 血的那一下」挡住；
   * 已经是 hp<=0 的尸体再走 `killUnit`（sweepDead）时**不算**这次拦截被无效化，
   * 否则「卡在 hp=0」的尸体会被当成正常死亡删掉（实机：稳定锚光环内的尸体被删）。
   * 其余（damage / displace / mind）仍按活人判（hp<=0 早返回 false）。 */
  if (viaKind === 'status' || (viaKind === 'kill' && target.hp > 0)) {
    return inRealityAnchorAuraAt(s, boardIdOf(target), target.x, target.y, footprintOf(s, target));
  }
  return inRealityAnchorAura(s, target);
}

/** 这个单位此刻在不在「稳定锚光环」内（任一稳定锚到它占地外缘距离 ≤ 半径） */
export function inRealityAnchorAura(s: GameState, u: Unit): boolean {
  if (u.hp <= 0) return false;
  for (const { u: src, radius } of anchorSources(s)) {
    if (src.id === u.id) continue;
    if (boardIdOf(src) !== boardIdOf(u)) continue;
    if (distBetweenUnits(s, u, src) <= radius) return true;
  }
  return false;
}

/**
 * 统一闸门（`rejectEffect`）里稳定锚的判定：
 * 目标在光环内 + 这一下的来源能力深度落在 (0,100) → 无效化（返回 `true`）。
 * 深度 0（普通攻击/普通状态）放过；深度 ≥ 100（法棍 101 等）放过。
 */
export function realityAnchorReject(c: {
  state: GameState;
  target: Unit;
  kind?: 'damage' | 'status' | 'displace' | 'mind' | 'kill' | 'spawn' | 'item-spawn';
  sourceAbility?: string;
  sourceDepth?: number;
}): boolean {
  const d = typeof c.sourceDepth === 'number' ? c.sourceDepth : abilityDepth(c.sourceAbility);
  if (!(d > 0 && d < ANCHOR_AURA_DEPTH)) return false;
  if (c.kind === 'spawn') {
    /* 生成单位前裁决（2026-12-24）：光环按**格子**判——生成前还没有真单位 */
    const board = boardIdOf(c.target);
    const fp = footprintOf(c.state, c.target.type);
    return inRealityAnchorAuraAt(c.state, board, c.target.x, c.target.y, fp);
  }
  if (c.kind === 'item-spawn') {
    /* 生成物品前裁决（2026-12-24 晚）：同样按**格子**判（物品只有落点一个坐标，占地按 1×1） */
    const board = boardIdOf(c.target);
    return inRealityAnchorAuraAt(c.state, board, c.target.x, c.target.y, 1);
  }
  /* 状态施加可以落在 hp=0 的单位身上（死亡终结的「身后事」）——按格子判，不看 hp */
  return anchorAuraForTarget(c.state, c.target, c.kind);
}

/** 测试/调试：这条能力是不是稳定锚的光环能力 */
export const ANCHOR_AURA_ABILITY_IDS: readonly string[] = [
  ANCHOR_AURA_ABILITY,
  ANCHOR_CART_AURA_ABILITY,
  PERSONAL_ANCHOR_AURA_ABILITY,
];

export { ANCHOR_AURA_DEPTH };
export type { PlayerId };
