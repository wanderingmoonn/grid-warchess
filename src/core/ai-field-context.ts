import type { TacticalMap } from './ai-tactics.ts';
import type { Action, ActiveCity, GameState, Unit, UnitTypeDef } from './types.ts';
import { DIRS } from './ability-hooks.ts';
import { EARTH } from './board.ts';
import { inBoundsOn } from './query.ts';

export type Cell = { x: number; y: number };
export type Duty = { move?: Cell; action?: Action; score?: number; firing?: boolean };
export type Bid = { spawn: Cell; score: number; fleetSupport?: boolean };
export interface FieldContext {
  s: GameState;
  own: Unit[];
  ships: Unit[];
  foes: Unit[];
  targets: ActiveCity[];
  dry: ReadonlyMap<string, number[]>;
  map: TacticalMap;
  busy: ReadonlySet<string>;
  duties: Map<string, Duty>;
  lane: Map<number, string>;
  defend: boolean;
}

export function* adjacent(s: GameState, pos: Cell): Iterable<Cell> {
  for (const [dx, dy] of DIRS) {
    const x = pos.x + dx, y = pos.y + dy;
    if (inBoundsOn(s, EARTH, x, y)) yield { x, y };
  }
}

export function probe(s: GameState, d: UnitTypeDef, at: Cell): Unit {
  return {
    id: 'preview-' + d.id, owner: s.current, type: d.id, x: at.x, y: at.y,
    hp: d.maxHp, kills: 0, moved: false, acted: false,
  };
}
