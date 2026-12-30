/**
 * 现实稳定锚 · 「现实稳定光环」的规则实现。
 *
 * 用户口径：
 *   · 光环：初始信息深度 **90**（2026-12-25 由 100 改 90，可花钱提升，见 `depth.ts`）；
 *     **光环内所有信息深度 >0 且 < 该锚当前深度 的机制被无效化**；
 *   · 半径：建筑 2 / 可移动形态 1 / 单兵物品 1；
 *   · 深度 0 的普通影响（普通攻击、普通状态……）照常；深度 ≥ 锚当前深度的（法棍 101、
 *     蜡像 200、瘦长 1000、药瓶 10000…）**不无效化**。
 *
 * 实现：这是「统计光环内所有信息深度裁决」——凡是走引擎裁决入口的机制（状态施加 / 位移 /
 * 心智 / 死亡 / 伤害 / 即将掉血前…），在裁决时若**目标在某个稳定锚的光环内**，且这次机制
 * 的来源能力深度落在 (0, 覆盖它的最深锚深度) 区间 → 否决（无效化）。
 *
 * 引擎侧给了个统一闸门 `rejectEffect`（信息深度裁决在入口处问一遍）；但稳定锚与装甲不同：
 * 它只挡 (0, 锚深度) 的**有深度**机制（深度 0 的普通攻击要放行）。所以：
 *   · 用 `sourceDepth`（本次影响来源能力的深度）判：> 0 且 < 锚深度 才拒；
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
} from './data.ts';
import { anchorDepthOf, anchorItemDepthOf } from './depth.ts';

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

/** 一个「稳定锚光环源」的半径（建筑 2 / 可移动 1 / 单兵物品 1）——按能力判（`reality-anchor-aura` / `reality-anchor-cart-aura`） */
function anchorRadiusOf(s: GameState, u: Unit): number {
  const ab = s.unitTypes[u.type]?.abilities;
  if (ab?.includes(ANCHOR_AURA_ABILITY)) return ANCHOR_AURA_RADIUS;
  if (ab?.includes(ANCHOR_CART_AURA_ABILITY)) return ANCHOR_CART_AURA_RADIUS;
  /* 背包里带着「单兵现实稳定锚」（被动物品：进背包即生效） */
  if ((u.items ?? []).some((it) => it.id === PERSONAL_ANCHOR)) return PERSONAL_ANCHOR_AURA_RADIUS;
  return 0;
}

/** 场上所有「带稳定锚光环」的单位（建筑 / 可移动形态 / 带单兵锚物品的单位）
 *  以及它自己的光环深度（2026-12-25：可提升；装车前后共用 custom 深度，
 *  单兵物品用实例上的深度——旧物品没这个键按默认（初始）深度）。 */
function anchorSources(s: GameState): Array<{ u: Unit; radius: number; depth: number }> {
  const out: Array<{ u: Unit; radius: number; depth: number }> = [];
  for (const u of s.units) {
    const r = anchorRadiusOf(s, u);
    if (r <= 0) continue;
    let depth: number;
    const ab = s.unitTypes[u.type]?.abilities;
    if (ab?.includes(ANCHOR_AURA_ABILITY) || ab?.includes(ANCHOR_CART_AURA_ABILITY)) depth = anchorDepthOf(u);
    else {
      const it = (u.items ?? []).find((x) => x.id === PERSONAL_ANCHOR);
      depth = anchorItemDepthOf(it ?? {});
    }
    out.push({ u, radius: r, depth });
  }
  return out;
}

/** 这个位置（按格子口径）覆盖它的锚里「最深的光环深度」；没有锚 → 0。
 *  `footprint` = 要落在这格的单位占地（生成前用）。
 *  （2026-12-25：导出成 `anchorDepthAtCell`——半衰期逐格检索城格时，也要按格子查这格的光环深度。） */
export function anchorDepthAtCell(s: GameState, board: string, x: number, y: number, footprint = 1): number {
  const n = Math.max(1, Math.floor(footprint));
  let best = 0;
  for (const { u: src, radius, depth } of anchorSources(s)) {
    if (boardIdOf(src) !== board) continue;
    const sn = footprintOf(s, src);
    const dx = Math.max(0, Math.max(x - (src.x + sn - 1), src.x - (x + n - 1)));
    const dy = Math.max(0, Math.max(y - (src.y + sn - 1), src.y - (y + n - 1)));
    if (dx + dy <= radius && depth > best) best = depth;
  }
  return best;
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
 * **不看 hp**（2026-12-25 口径）：光环是格子属性，尸体也在光环里——尸体同样要过
 * 「稳定锚 vs 死亡终结」的信息深度裁决（66 < 锚深度 → 无效化 → 正常死亡清场）。
 * 所有 `kind` 一律走格子口径 `inRealityAnchorAuraAt`。
 */
function anchorAuraForTarget(s: GameState, target: Unit, _viaKind?: string): boolean {
  // 没有 hp 门槛：光环只看位置。
  return inRealityAnchorAuraAt(s, boardIdOf(target), target.x, target.y, footprintOf(s, target));
}

/**
 * 这个单位此刻在不在「稳定锚光环」内（任一稳定锚到它占地外缘距离 ≤ 半径；不看 hp）。
 *
 * 2026-12-25 用户定：**光环会覆盖自己**——锚自己（建筑 / 可移动形态 / 带着单兵锚的人）
 * 也在自己光环的覆盖范围内（以前这里有个 `src.id === u.id` 的自身豁免，没有别的引擎理由，已删）。
 * 和 `inRealityAnchorAuraAt` 同一口径（按格子，锚自己的格子也在它的光环里）。
 */
export function inRealityAnchorAura(s: GameState, u: Unit): boolean {
  for (const { u: src, radius } of anchorSources(s)) {
    if (boardIdOf(src) !== boardIdOf(u)) continue;
    if (distBetweenUnits(s, u, src) <= radius) return true;
  }
  return false;
}

/**
 * 统一闸门（`rejectEffect`）里稳定锚的判定：
 * 目标在光环内 + 这一下的来源能力深度落在 (0, 该锚深度) → 无效化（返回 `true`）。
 * 深度 0（普通攻击/普通状态）放过；深度 ≥ 锚深度（初始 90；可升级）放过。
 * 2026-12-25：每个锚的光环深度可以花钱提升（深度按锚自己的 custom 读）。
 */
export function realityAnchorReject(c: {
  state: GameState;
  target: Unit;
  kind?: 'damage' | 'status' | 'displace' | 'mind' | 'kill' | 'spawn' | 'item-spawn';
  sourceAbility?: string;
  sourceDepth?: number;
}): boolean {
  const d = typeof c.sourceDepth === 'number' ? c.sourceDepth : abilityDepth(c.sourceAbility);
  if (!(d > 0)) return false;
  if (c.kind === 'spawn') {
    /* 生成单位前裁决（2026-12-24）：光环按**格子**判——生成前还没有真单位 */
    const board = boardIdOf(c.target);
    const fp = footprintOf(c.state, c.target.type);
    const depth = anchorDepthAtCell(c.state, board, c.target.x, c.target.y, fp);
    return depth > 0 && d < depth;
  }
  if (c.kind === 'item-spawn') {
    /* 生成物品前裁决（2026-12-24 晚）：同样按**格子**判（物品只有落点一个坐标，占地按 1×1） */
    const board = boardIdOf(c.target);
    const depth = anchorDepthAtCell(c.state, board, c.target.x, c.target.y, 1);
    return depth > 0 && d < depth;
  }
  /* 状态施加可以落在 hp=0 的单位身上（死亡终结的「身后事」）——按格子判，不看 hp */
  return anchorAuraForTarget(c.state, c.target, c.kind) && d < anchorDepthAtCell(c.state, boardIdOf(c.target), c.target.x, c.target.y, footprintOf(c.state, c.target));
}

/** 测试/调试：这条能力是不是稳定锚的光环能力 */
export const ANCHOR_AURA_ABILITY_IDS: readonly string[] = [
  ANCHOR_AURA_ABILITY,
  ANCHOR_CART_AURA_ABILITY,
  PERSONAL_ANCHOR_AURA_ABILITY,
];

export { ANCHOR_AURA_DEPTH };
export type { PlayerId };
