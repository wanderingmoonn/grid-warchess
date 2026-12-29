/**
 * 「我是一个烤面包机」状态（烤面包机光环贴出来的负面状态）。
 *
 * 口径：
 *   · **层数 = 剩余回合数**（和普通状态一样每回合 -1，到期消失）；
 *   · 光环每个「单位的回合初」给它 +2 层；
 *   · **层数 > 10 → 触发阵营转变**：这个单位变成「烤面包机」阵营，单兵 AI 随机乱走、不攻击。
 *
 * 状态本身只是个「倒计时/计数器」：不扣血、不改属性；阵营转变在结算时
 * （`settleToasterOnTurnStart`）判。
 * 信息深度 26（和光环同深）：被「状态移除前」裁决（药瓶 10000 等）时，比 26 浅的清不掉。
 */
import type { StatusDef } from '../../statuses.ts';
import { registerStatus } from '../../statuses.ts';
import {
  TOASTER_STATUS,
  TOASTER_STATUS_DEPTH,
  TOASTER_TURN_LIMIT,
} from './data.ts';

export const TOASTER_STATUS_DEF: StatusDef = {
  id: TOASTER_STATUS,
  name: '我是一个烤面包机',
  summary: '被烤面包机的光环影响：层数 = 剩余回合数；层数超过 10 会变成烤面包机阵营。',
  polarity: 'debuff',
  tier: 2,
  from: 'containment',
  order: 650,
  traits: { 'containment:infoDepth': TOASTER_STATUS_DEPTH },
  detail: (val) => `我是一个烤面包机：还剩 ${val} 回合${val > TOASTER_TURN_LIMIT ? '（已超出，会变成烤面包机）' : ''}`,
};

registerStatus(TOASTER_STATUS_DEF);

/** 这个单位身上「我是一个烤面包机」的层数（没有 = 0） */
export function toasterStacksOf(u: { status?: Record<string, number | undefined> }): number {
  const v = u.status?.[TOASTER_STATUS];
  return typeof v === 'number' && v > 0 ? v : 0;
}

/** 层数是否已超过上限（该触发阵营转变） */
export function toasterStacksOverLimit(u: { status?: Record<string, number | undefined> }): boolean {
  return toasterStacksOf(u) > TOASTER_TURN_LIMIT;
}
