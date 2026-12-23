/**
 * 弹力球 · 单兵 AI（独立席位 `@bouncy-ball` 的回合驱动）。
 *
 * 球每回合的运动（沿方向直线走、撞上反弹、继续走完剩余移动力）**不是**单兵 AI
 * 出 MOVE 动作，而是 `settleBouncyBallMovementOnTurnStart` 在 `@bouncy-ball` 的回合
 * 开始时直接逐格走（见 `motion.ts` 文件头：`doMove` 不接受撞向单位/地形的 MOVE）。
 *
 * 这里只做一件事：**接管声明**——告诉核心 AI "这个兵归我，这一回合不要替我出
 * 走位/攻击动作"。返回 `{ claim: { actions: [] } }` = 接管了但 AI 层不动它
 * （空数组≠null，见 `unit-ai.ts` 的 `unitAiClaimsOf` 注释）。
 */
import type { UnitAiCtx, UnitAiProfile, UnitAiResult } from '../../expansions.ts';
import { BOUNCY_BALL_AI_PROFILE } from './data.ts';
import { isBouncyBall } from './motion.ts';

export const BOUNCY_BALL_AI: UnitAiProfile = {
  id: BOUNCY_BALL_AI_PROFILE,
  handler: (c: UnitAiCtx): UnitAiResult => {
    const me = c.unit;
    if (!isBouncyBall(me) || me.hp <= 0) return {};
    return { claim: { actions: [], reason: '弹力球：由自身运动驱动（回归投掷）' } };
  },
};
