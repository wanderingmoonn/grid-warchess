/**
 * 「心脏缺失」状态（黑色人影命中时贴给目标，2026-12-26 用户）：
 *   · 每回合受到 200 点**无视护甲**伤害（`onTurnStart` 的 `c.hurt`）；
 *   · 持续 10 回合（`putStatus(..., 10)` 记剩余回合，引擎自己每回合 −1）；
 *   · 黑色人影**不主动攻击**带这条状态的单位（AI 候选过滤，见 ai.ts）。
 *
 * 机制挂在能力 `ABILITY_HEART_MISSING` 上（信息深度以后可设）：这里的状态定义本身
 * 就是这条能力的载体（`traits['containment:infoDepth']`），能力的 `onHit` 负责「命中即贴」。
 */
import type { StatusDef } from '../../statuses.ts';
import { registerStatus } from '../../statuses.ts';
import {
  DEATH_GATE_DEPTH,
  HEART_MISSING_DAMAGE,
  HEART_MISSING_STATUS,
  HEART_MISSING_TURNS,
} from './data.ts';

export const HEART_MISSING_STATUS_DEF: StatusDef = {
  id: HEART_MISSING_STATUS,
  name: '心脏缺失',
  summary: `被黑色人影夺走了心脏。每回合受到 ${HEART_MISSING_DAMAGE} 点无视护甲伤害，持续 ${HEART_MISSING_TURNS} 回合；黑色人影不会主动攻击带此状态的单位。`,
  polarity: 'debuff',
  tier: 2,
  from: 'containment',
  order: 640,
  traits: { 'containment:infoDepth': DEATH_GATE_DEPTH },
  onTurnStart: (c) => {
    const lost = c.hurt(HEART_MISSING_DAMAGE);
    if (lost <= 0) return null;
    return `${c.statusName ?? '心脏缺失'}：${c.unit.type} 失去 ${lost} 点生命`;
  },
};

registerStatus(HEART_MISSING_STATUS_DEF);
