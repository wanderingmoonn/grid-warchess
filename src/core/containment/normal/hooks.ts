/**
 * 常态 · 规则实现。
 *
 * 1. `normalOnRoundEnd(s, api)`（挂在 `NORMAL_RULE.hooks.onRoundEnd`，一圈走完那一下）：
 *      · 这一圈里发生过「时代升级 / 种类数新高」（`sawEvent`）→ 静默清零；若在持续态里则**解除**；
 *      · 否则静默 +1；
 *      · 静默达到 `NORMAL_QUIET_ROUNDS`（10）→ 进入持续态；
 *      · **在持续态里 → 这一刻召唤 1 只未进场的收容物进场**（每 round 一次；走 `releaseUnfieldedContainment`，
 *        来源能力 = 「常态」深度 101）。
 * 2. `normalOnTurnStart(s)`（挂在 `onTurnStart`）：每方自己的回合开始时顺手检查一次「种类数新高」
 *    （玩家在这一回合里多造了一种兵，本回合结束前就能被记到；不造成重复——记录只会抬高）。
 * 3. `normalOnRuleEnabled(s)`：开局 / 中途打开时把每方当前种类数记成初始最高。
 */
import type { GameState } from '../../types.ts';
import type { AbilityApi } from '../../ability-hooks.ts';
import { NORMAL_ABILITY, NORMAL_QUIET_ROUNDS } from './data.ts';
import { normalStateFor, checkKindsRecord, initNormalState, markNormalEvent } from './state.ts';
import { releaseUnfieldedContainment } from '../spiral-road/release.ts';
import { boardOf } from '../../board.ts';

/** 一圈走完（`doEndTurn` 的 `roundAdvanced` 那一下）的结算；返回这一下有没有召唤（给测试用） */
export function normalOnRoundEnd(s: GameState, api: Pick<AbilityApi, 'hashPick' | 'releaseIntoMatch' | 'pushLog'>): boolean {
  const st = normalStateFor(s);
  if (st.sawEvent) {
    st.quiet = 0;
    st.active = false;
    st.sawEvent = false;
  } else {
    st.quiet += 1;
    if (!st.active && st.quiet >= NORMAL_QUIET_ROUNDS) st.active = true;
  }
  if (!st.active) return false;
  /* 持续态：这一刻（每 round 一次）召唤 1 只未进场收容物；来源 = 能力「常态」（深度 101） */
  /* 落点建议：地球正中间（按图取宽高——`boardOf(s, 'earth')`） */
  const earth = boardOf(s, 'earth');
  const at = { board: 'earth', x: Math.floor(earth.w / 2), y: Math.floor(earth.h / 2) };
  const by = s.current;
  const released = releaseUnfieldedContainment(
    s,
    api as never,
    at,
    by,
    NORMAL_ABILITY,
  );
  if (released) api.pushLog(s, by, `常态：${released} 被带进了这个世界`, false, true); // 2027-01-02：召唤收容物只给上帝/观战看
  return released !== null;
}

/**
 * 每方回合开始：顺手检查一次种类数新高（新造的兵、新增的兵种在下一手之前就能被会计上）。
 * 也顺手处理「世界事件」通知：
 *   · `era`（城市升了时代）→ 记一次事件（本圈结束清零静默、解除持续态）；
 *   · `kinds`（刚生成/变化了一个单位）→ 检查种类数有没有新纪录，有就记事件。
 */
export function normalOnTurnStart(s: GameState): void {
  /* 递归保护：检查函数自己不会召唤，不会回调 onTurnStart；这里只检查种类数 */
  checkKindsRecord(s);
}

/** 世界事件（核心发来）：时代升级 / 种类数新高 → 记一次事件（本圈结束结算） */
export function normalOnWorldEvent(s: GameState, kind: 'era' | 'kinds'): void {
  if (kind === 'era') {
    markNormalEvent(s);
    return;
  }
  /* 生成/变化了一个单位：看看有没有超过历史最高（`checkKindsRecord` 自己会把 `sawEvent` 置真） */
  checkKindsRecord(s);
}

/** 规则生效时：把每方当前种类数记成初始最高 */
export function normalOnRuleEnabled(s: GameState): void {
  initNormalState(s);
}
