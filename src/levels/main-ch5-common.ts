/** 第五章的坐标、波次和限时都按玩家在棋盘上能读到的方式写。 */
import type { DeployUnit, LevelEvent } from '../core/level.ts';
import type { LevelChallenge } from '../core/level-challenges.ts';

export function at(cell: string) {
  return { x: cell.charCodeAt(0) - 65, y: Number(cell.slice(1)) - 1 };
}

export function place(type: string, cell: string, profile?: string): DeployUnit {
  return { type, ...at(cell), ...(profile ? { aiProfile: 'core:' + profile, aiAutonomy: 1 } : {}) };
}

export function built(type: string, cell: string): DeployUnit {
  return { ...place(type, cell), built: true };
}

/** 两方、红先。用第几次轮到玩家描述，避免把“回合”误读为双方各动一次。 */
export function deadline(id: string, title: string, round: number): LevelChallenge {
  const max = 2 * round - 1;
  return {
    id, title,
    desc: `最迟在第 ${round} 轮我方回合内取胜（总回合 ${max}）。`,
    hint: `第 ${round} 轮内获胜`,
    check: { kind: 'maxTurns', max },
  };
}

export function arrival(id: string, round: number, text: string, units: DeployUnit[]): LevelEvent {
  return {
    id, when: { kind: 'turn', at: 2 * round - 1 },
    do: [{ kind: 'log', text }, { kind: 'spawn', owner: 'B', units }],
  };
}
