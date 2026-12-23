/**
 * 占据面具 ·「腐烂」状态（2026-12-23，R4 / C 步 E）。
 *
 * 口径（用户 2026-12-22 / 23 定）：
 *   · 戴上面具的单位每回合开始被「腐烂」侵蚀：**损失 10% 最大生命（固定）、无视护甲**；
 *   · **层数 = 1 不动**（不是「剩余回合」）：状态系统新增 `noDecay` 标志，引擎回合末
 *     不再对这个状态 −1；层数只是「挂着没有」的开关；
 *   · **信息深度 7**：每回合掉血走 `c.hurt`（`hurtUnit` 的 attrition 路径），
 *     **也进「即将掉血前」的减伤裁决**（`onBeforeLoseHp`）——比 7 深的减伤
 *     （如生物力场 37）能挡住它；
 *   · 戴上当回合立刻结算一次（用户 2026-12-23：不需要把代码复杂化）——戴上时
 *     直接按一次 tick 结算：掉血 + 写战报。
 */
import type { GameState, Unit } from '../../types.ts';
import { registerStatus, putStatusFromExtension, type StatusDef, type StatusTickCtx } from '../../statuses.ts';
import { MASK_ROT_STATUS, MASK_ROT_DEPTH } from './data.ts';

/** 每回合伤害：最大生命的 10%，向上取整（和恐怖老人「衰朽」同一算数） */
export function rotDamageOf(maxHp: number): number {
  return Math.max(1, Math.ceil(maxHp * 0.1));
}

/** 腐烂状态定义（`noDecay`：不随回合递减） */
export const MASK_ROT_STATUS_DEF: StatusDef = {
  id: MASK_ROT_STATUS,
  name: '腐烂',
  summary: '每回合损失等于最大生命 10% 的生命（无视护甲）',
  polarity: 'debuff',
  tier: 2,
  from: 'containment',
  order: 640,
  noDecay: true,
  /* 信息深度 7（用户 2026-12-22 定）：比 7 深的减伤能压住它 */
  traits: { 'containment:infoDepth': MASK_ROT_DEPTH },
  onTurnStart: (c: StatusTickCtx) => {
    const u = c.unit;
    if (u.hp <= 0) return null;
    const dmg = rotDamageOf(c.maxHpOf(u));
    const name = c.utypeOf?.(u.type)?.name ?? u.type;
    const dealt = c.hurt(dmg);
    return `${name} 受腐烂侵蚀，损失 ${dealt} 点生命`;
  },
  detail: () => '腐烂：每回合损失 10% 最大生命（无视护甲）',
};

registerStatus(MASK_ROT_STATUS_DEF);

/**
 * 给单位贴上「腐烂」（始终 1 层）。返回是否贴上了（被状态免疫/裁决挡掉 → false）。
 * 走统一入口 `putStatusFromExtension`（免疫、状态施加前裁决都过）。
 */
export function applyRot(s: GameState, target: Unit, source?: Unit): boolean {
  return putStatusFromExtension(s, target, MASK_ROT_STATUS, 1, source, MASK_ROT_STATUS);
}

/** 这个单位身上有没有腐烂（有 = 被面具占据着） */
export function hasRot(u: Unit): boolean {
  const v = u.status?.[MASK_ROT_STATUS];
  return typeof v === 'number' && v > 0;
}

/** 清掉腐烂（单位不再被占据时用） */
export function clearRot(u: Unit): void {
  if (!u.status || !(MASK_ROT_STATUS in u.status)) return;
  const next = { ...u.status };
  delete next[MASK_ROT_STATUS];
  u.status = next;
}

/** 这个单位此刻一次腐烂要掉多少血（按最大生命 10%） */
export function rotDamageAmount(s: GameState, u: Unit): number {
  const def = s.unitTypes[u.type];
  const max = (def?.maxHp ?? 0) + (u.maxHpBonus ?? 0);
  return rotDamageOf(max);
}

/**
 * 「戴上当回合立刻结算腐烂」：贴状态 + 立刻掉一次血（等价于回合开始时那一次结算）。
 * 返回是否成功贴上。
 *
 * `api` 只需 `hurt`（`abilityApi.hurt`，透传 opts）与 `pushLog`——收容包不能 import rules。
 */
export function playRotImmediate(
  s: GameState,
  target: Unit,
  api: {
    hurt: (s: GameState, u: Unit, amount: number, opts?: { attrition?: boolean; sourceAbility?: string }) => unknown;
    pushLog: (s: GameState, p: string, text: string, open?: boolean) => void;
  },
  source?: Unit,
): boolean {
  if (target.hp <= 0) return false;
  const ok = applyRot(s, target, source);
  if (!ok) return false;
  const dmg = rotDamageAmount(s, target);
  if (dmg <= 0) return true;
  const before = target.hp;
  api.hurt(s, target, dmg, { attrition: true, sourceAbility: MASK_ROT_STATUS });
  const dealt = Math.max(0, before - target.hp);
  const name = s.unitTypes[target.type]?.name ?? target.type;
  api.pushLog(s, target.owner, `${name} 受腐烂侵蚀，损失 ${dealt} 点生命`, true);
  return true;
}
