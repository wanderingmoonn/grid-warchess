/**
 * 「绝对排斥动力装甲」· 隐形状态（2026-12-25 用户定）：
 *   · 穿戴者带「隐形」状态（`grantsHidden`）：敌方看不见它；
 *   · **出手才显形**——核心在出手那一刻把授予隐形的状态整条摘掉（`clearStatusesGrantingHidden`），
 *     下一次自己回合开始（`onTurnStart`）再把「隐形」贴回来；
 *   · **其他情况永远隐形**：挨打掉血也会被核心摘掉（`dmg > 0 && statusGrantsHidden(defender)`），
 *     所以这里同样在回合开始贴回；状态本身 `noDecay`（回合末不 −1），没出手就一直隐形。
 *
 * 状态 id = `power-armor-invisible`；信息深度 = 能力的 5000（状态抗性拿它比大小）。
 */
import type { StatusDef } from '../../statuses.ts';
import { registerStatus, putStatusFromExtension } from '../../statuses.ts';
import { POWER_ARMOR_ABILITY, POWER_ARMOR_DEPTH } from './data.ts';

/** 隐形状态 id */
export const POWER_ARMOR_INVISIBLE_STATUS = 'power-armor-invisible';

export const POWER_ARMOR_INVISIBLE_STATUS_DEF: StatusDef = {
  id: POWER_ARMOR_INVISIBLE_STATUS,
  name: '隐形',
  summary: '敌方看不见；出手（攻击）才会显形，下次自己的回合开始重新隐形。',
  polarity: 'buff',
  tier: 1,
  from: 'containment',
  order: 660,
  grantsHidden: true,
  noDecay: true,
  traits: { 'containment:infoDepth': POWER_ARMOR_DEPTH },
  detail: () => '隐形：敌方看不见；出手才显形，下回合开始恢复',
};

registerStatus(POWER_ARMOR_INVISIBLE_STATUS_DEF);

/** 这个单位身上有没有「隐形」状态 */
export function hasPowerArmorInvisible(u: { status?: Record<string, number | undefined> }): boolean {
  const v = u.status?.[POWER_ARMOR_INVISIBLE_STATUS];
  return typeof v === 'number' && v > 0;
}

/**
 * 给穿戴者贴「隐形」（1 层、不衰减）。
 * 走 `putStatusFromExtension`；来源是装甲自己的能力（5000）——装甲自己的 rejectEffect 会挡 < 5000 的影响，
 * 所以**来源就是自己**时必须放行（见 `powerArmorReject` 的 `source === target` 分支）。
 */
export function applyPowerArmorInvisible(s: import('../../types.ts').GameState, u: import('../../types.ts').Unit, sourceAbility?: string): boolean {
  return putStatusFromExtension(s, u, POWER_ARMOR_INVISIBLE_STATUS, 1, u, sourceAbility ?? POWER_ARMOR_ABILITY);
}
