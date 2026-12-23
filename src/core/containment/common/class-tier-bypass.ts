/**
 * 「收容物负面跳过兵种等级免疫」的统一判定（挂在 `CONTAINMENT.hooks.classTierBypass`）。
 *
 * 口径（用户定的）：**收容物的负面状态走信息深度比较，不和状态 `tier` 的等级免疫比**。
 * 渡劫期修士的「万邪不侵」（`immuneDebuffTier: 3`）只该挡 tier ≤ 3 的普通负面
 * （中毒 / 灼烧 / 减速…），不该挡收容物的负面（烤面包机 26、蜡像化 99、蜡化 103…）。
 *
 * 核心只给时机（`putStatusOn` 里在 `statusApplyGate` 之后、`isImmuneToStatus` 之前问），
 * 判定规则写在这里：**施加来源 `sourceAbility` 指向的是一条带信息深度的能力**（`infoDepth > 0`），
 * 或者那条状态自身在 `traits['containment:infoDepth']` 上写了深度 > 0 → 返回 `true`（跳过等级免疫）。
 */
import { lookupAbility } from './ability-lookup-hook.ts';
import { infoDepthOf, statusInfoDepthOf } from './info-depth.ts';
import { STATUS_REGISTRY } from '../../statuses.ts';

/** 这次状态施加是不是「收容物负面」（来源带信息深度 / 状态自身带信息深度） */
export function containmentSkipsClassTier(c: {
  state: unknown;
  target: unknown;
  status: string;
  source?: unknown;
  sourceAbility?: string;
}): boolean {
  if (c.sourceAbility !== undefined) {
    const d = infoDepthOf(lookupAbility(c.sourceAbility));
    if (d > 0) return true;
    /* 有些来源传的是状态 id（腐烂 `possession-mask-rot`）——也看状态自身的深度 */
    const sd = statusInfoDepthOf(STATUS_REGISTRY[c.sourceAbility]);
    if (sd > 0) return true;
  }
  return false;
}

/** 给 `CONTAINMENT.hooks.classTierBypass` 用（核心给的上下文只有这 5 项） */
export function classTierBypass(c: {
  state: unknown;
  target: unknown;
  status: string;
  source?: unknown;
  sourceAbility?: string;
}): boolean {
  return containmentSkipsClassTier(c);
}
