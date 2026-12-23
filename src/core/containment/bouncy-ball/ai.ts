/**
 * 弹力球 · 单兵 AI（独立席位 `@bouncy-ball` 的回合驱动）。
 *
 * 每回合：朝当前方向走 1 格（`MOVE`）；如果 `moved` 不置 true 且还有移动力它会继续被问、
 * 一直走——这就是「直线运动」。
 *
 * ⚠️ 球自己「沿方向走」：`doMove` 只允许一次移动（`moved` 置 true）。「神速」能力语义是
 * 「移动力不消耗完 moved 不会变成 true」——这要在核心 `doMove` 里给神速能力放行（见 TODO），
 * 本 AI 只负责每回合提交一个朝当前方向的 MOVE。
 */
import type { Action } from '../../types.ts';
import type { UnitAiCtx, UnitAiProfile, UnitAiResult } from '../../expansions.ts';
import { boardOf, boardIdOf } from '../../board.ts';
import { BOUNCY_BALL_AI_PROFILE } from './data.ts';
import { ballDirOf, initBall, isBouncyBall } from './motion.ts';

export const BOUNCY_BALL_AI: UnitAiProfile = {
  id: BOUNCY_BALL_AI_PROFILE,
  handler: (c: UnitAiCtx): UnitAiResult => {
    const me = c.unit;
    const state = c.state;
    if (!isBouncyBall(me) || me.hp <= 0) return { claim: { actions: [], reason: '弹力球：不是球' } };
    /* 还没初始化方向 → 随机一个（hashPick 确定性） */
    let d = ballDirOf(me);
    if (d[0] === 0 && d[1] === 0) {
      const pick = Math.abs(c.api.hashPick(state, me.x * 31 + me.y * 7 + state.turn, 4)) % 4;
      const dirs: Array<[number, number]> = [[1, 0], [-1, 0], [0, 1], [0, -1]];
      d = dirs[pick]!;
      initBall(state, me, d);
    }
    const board = boardIdOf(me);
    const bw = boardOf(state, board).w;
    const bh = boardOf(state, board).h;
    const nx = me.x + d[0];
    const ny = me.y + d[1];
    if (nx < 0 || ny < 0 || nx >= bw || ny >= bh) {
      /* 出不了界 → 掉头 */
      const nd: readonly [number, number] = [-d[0], -d[1]];
      me.custom = { ...(me.custom ?? {}), 'bouncy-ball:dir': [nd[0], nd[1]] };
      return { claim: { actions: [], reason: '弹力球：撞到边界，掉头' } };
    }
    return {
      claim: {
        actions: [{ type: 'MOVE', unitId: me.id, x: nx, y: ny } as Action],
        reason: '弹力球：沿方向直线运动',
      },
    };
  },
};
