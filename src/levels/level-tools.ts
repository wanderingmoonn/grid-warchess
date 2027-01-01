/** 内置关卡的坐标、波次和限时都按玩家在棋盘上能读到的方式写。 */
import type { DeployUnit, LevelEvent } from '../core/level.ts';
import type { LevelChallenge } from '../core/level-challenges.ts';

export function at(cell: string) {
  // 宽地图沿用棋盘的 A…Z、AA…AZ 列号。
  const match = /^([A-Z]+)([1-9]\d*)$/.exec(cell);
  if (!match) throw new Error(`关卡坐标无效：${cell}`);
  let column = 0;
  for (const c of match[1]!) column = column * 26 + c.charCodeAt(0) - 64;
  return { x: column - 1, y: Number(match[2]) - 1 };
}

export function place(type: string, cell: string, profile?: string): DeployUnit {
  return { type, ...at(cell), ...(profile ? { aiProfile: 'core:' + profile, aiAutonomy: 1 } : {}) };
}

export function built(type: string, cell: string): DeployUnit {
  return { ...place(type, cell), built: true };
}

/** 岗位以出发格为锚。没有指定终点的留守，有终点的在两点间巡逻。 */
export function guard(type: string, cell: string, radius: number,
  order: { patrolTo?: string; post?: string; counterTo?: string } = {}): DeployUnit {
  return {
    ...place(type, cell, order.patrolTo ? 'patrol' : 'sentry'),
    aiGuard: {
      radius,
      ...(order.patrolTo ? { patrolTo: at(order.patrolTo) } : {}),
      ...(order.post ? { post: at(order.post) } : {}),
      ...(order.counterTo ? { counterTo: at(order.counterTo) } : {}),
    },
  };
}

/**
 * 两方、红先。用第几次轮到玩家描述，避免把“回合”误读为双方各动一次。
 *
 * 2026-12-29 合并冲突：main 写的是旧口径 `maxTurns`（按行动序号，2×round−1），
 * 本分支 12-27 已按用户要求改成 `maxRounds`（按「轮」，双方各动一次算一轮）。
 * 原来「第 round 轮我方回合内」= 行动序号 2*round−1，正好就是第 round 轮
 * （state.round = ceil((turn+1)/2) 口径下 round 内结束），所以 max = round。
 */
export function deadline(id: string, title: string, round: number): LevelChallenge {
  return {
    id, title,
    desc: `${round} 轮内取胜。`,
    hint: `${round} 轮内获胜`,
    check: { kind: 'maxRounds', max: round },
  };
}

export function arrival(id: string, round: number, text: string, units: DeployUnit[]): LevelEvent {
  return {
    id, when: { kind: 'turn', at: 2 * round - 1 },
    do: [{ kind: 'log', text }, { kind: 'spawn', owner: 'B', units }],
  };
}
