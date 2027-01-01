/** 两卷共用固定编队。用局内事件承载机关和挑战进度，存读档随原有事件记录走。 */
import type {
  DeployUnit,
  LevelDef,
  LevelDo,
  LevelEvent,
  LevelGoal,
  LevelTerrain,
  LevelWhen,
  LevelZone,
} from '../core/level.ts';
import type { LevelChallenge, LevelChallengeCheck, LevelChallengeModifier } from '../core/level-challenges.ts';
import type { PlayerId } from '../core/types.ts';
import { at, place } from './level-tools.ts';

interface FantasyMission
  extends Required<Pick<LevelDef, 'name' | 'brief' | 'deploy' | 'goals' | 'challenges' | 'events'>> {
  key: string;
  volume: '恶龙的急件' | '王冠借我一天';
  era: number;
  rows: string[];
  gold?: number;
  units?: LevelDef['units'];
}

export function mission({ key, volume, era, rows, gold = 0, ...data }: FantasyMission): LevelDef {
  return {
    id: 'level:fantasy-' + key,
    version: 1,
    side: true,
    chapter: '奇想 · ' + volume,
    map: {
      id: 'levelmap:fantasy-' + key,
      name: data.name,
      source: 'builtin',
      w: rows[0].length,
      h: rows.length,
      rows,
      citiesA: [],
      citiesB: [],
    },
    seats: { count: 2, ai: ['B'], noUpgrade: ['B'] },
    setup: { startEra: era, firstSide: 'A', fog: false, gold: { A: gold, B: 0 } },
    // 邪龙王、圣剑勇者同时需要信息化。只在这局启用，不改玩家的战役扩展。
    expansions: { require: era === 6 ? ['fantasy', 'pack-contemporary'] : ['fantasy'] },
    onlyGoals: true,
    ...data,
  };
}

export function zone(start: string, end: string): LevelZone {
  const lo = at(start),
    hi = at(end);
  return { x0: lo.x, y0: lo.y, x1: hi.x, y1: hi.y };
}

export function escort(unitType: string, zone: LevelZone, label: string): LevelGoal {
  return { kind: 'escort', seat: 'A', unitType, zone, label, group: 1 };
}
export function protect(unitType: string, label: string): LevelGoal {
  return { kind: 'keepTarget', seat: 'A', unitType, label, group: 2 };
}
/** 红方先动。等最后一个蓝方回合也结算完，再判守满。 */
export function defend(rounds: number): LevelGoal {
  return { kind: 'survive', seat: 'A', untilTurn: rounds * 2 + 1, group: 1 };
}

export function event(id: string, when: LevelWhen, ...actions: (LevelDo | string)[]): LevelEvent {
  return { id, when, do: actions.map((a) => (typeof a === 'string' ? { kind: 'log', text: a } : a)) };
}

export const lost = (owner: PlayerId, type: string): LevelWhen => ({ kind: 'unitDied', owner, type });
export const none = (owner: PlayerId, type: string): LevelWhen => ({ kind: 'noUnits', owner, type });
export const enter = (owner: PlayerId, zone: LevelZone, type?: string): LevelWhen => ({
  kind: 'enter',
  zone,
  owner,
  ...(type ? { type } : {}),
});
export const round = (at: number): LevelWhen => ({ kind: 'turn', at, clock: 'round' });
export const fired = (id: string): LevelWhen => ({ kind: 'fired', id });
export const active = (id: string): LevelWhen => ({ kind: 'challenge', id });
export const rush = (type: string, cell: string) => place(type, cell, 'chaser');
export const reinforcements = (...units: DeployUnit[]): LevelDo => ({ kind: 'spawn', owner: 'B', units });
export const wave = (id: string, n: number, text: string, ...units: DeployUnit[]) =>
  event(id, round(n), text, reinforcements(...units));
export const recede = (zone: LevelZone, to: LevelTerrain): LevelDo => ({
  kind: 'terrain',
  zone,
  to,
  only: ['water'],
});

export function avoid(eventId: string, pending: string, failed: string): LevelChallengeCheck {
  return { kind: 'avoidEvent', eventId, progress: [pending, failed] };
}

export function challenge(
  id: string,
  title: string,
  desc: string,
  hint: string,
  check: LevelChallengeCheck,
  modifier?: LevelChallengeModifier,
): LevelChallenge {
  return { id, title, desc, hint, check, ...(modifier ? { modifier } : {}) };
}
