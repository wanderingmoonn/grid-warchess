import { boardIdOf, boardOf } from '../core/board.ts';
import { bridgeCombatTarget } from '../core/bridges.ts';
import type { PlayerView } from '../core/fog.ts';
import { combatTargetOf, footprintOf, isCityUnit } from '../core/query.ts';
import type { BoardId, CombatAction, CombatDefeats, Unit } from '../core/types.ts';
import { baseUnitType } from '../core/unit-variant.ts';

// 画笔只决定出手的样子。命中次数、伤害和反击全部取自已结算的动作。
const attacks = [
  { types: ['swordsman', 'anc_bronzesword', 'med_doppelsoldner'], hit: 1.3, end: 2.34 },
  { types: ['knight', 'hussar', 'elite-cavalry', 'royal-cavalry'], hit: 1.04, end: 1.96 },
  { types: ['archer', 'longbow'], hit: 1.79, end: 2.68 },
  { types: ['mortar', 'gp_siegecannon', 'gp_culverin', 'ind_howitzer', 'artillery'], hit: 2.13, end: 3.44 },
  { types: ['tank', 'cnt_mbt'], hit: 1.66, end: 2.97 },
  { types: ['cnt_mlrs', 'cnt_sam'], hit: 2.51, end: 4.15 },
];
export const attackTimes = attacks.map((row) => row.hit);
export interface CombatMotion {
  kind: number;
  board: BoardId;
  attacker: Unit;
  target?: Unit;
  x: number;
  y: number;
  size: number;
  msPerSecond: number;
  impactMs: number;
  durationMs: number;
}

/** 只从玩家可见信息取姿势。失去视野不能当作阵亡，也不沿弹道透露雾内的攻击者。 */
export function combatMotion(
  before: PlayerView,
  after: PlayerView,
  action: CombatAction,
  board: BoardId,
  defeats?: CombatDefeats,
  aiDelay?: number,
): CombatMotion | undefined {
  const s = before.state;
  const attacker = s.units.find((u) => u.id === action.unitId);
  if (!attacker || boardIdOf(attacker) !== board || aiDelay === 0) return;
  const type = baseUnitType(attacker.type);
  const kind = attacks.findIndex((row) => row.types.includes(type));
  if (kind < 0) return;
  const target = combatTargetOf(s, action) ?? bridgeCombatTarget(s, attacker, action)?.target;
  if (!target || boardIdOf(target) !== board) return;
  const city = isCityUnit(target);
  const unit = city ? undefined : s.units.find((u) => u.id === target.id);
  const x = unit ? unit.x : (action.x ?? target.x),
    y = unit ? unit.y : (action.y ?? target.y);
  if (!defeats?.attacker && !after.state.units.some((u) => u.id === attacker.id)) return;
  if (unit && !defeats?.target && !after.state.units.some((u) => u.id === unit.id)) return;
  for (const view of [before, after]) {
    const visible = view.visibleByBoard[board];
    const { w } = boardOf(view.state, board);
    if (!visible?.includes(attacker.y * w + attacker.x) || !visible.includes(y * w + x)) return;
  }
  const msPerSecond = aiDelay === undefined ? (kind === 1 ? 650 : 485) : aiDelay >= 150 ? 235 : 150;
  const { hit, end } = attacks[kind];
  return {
    kind,
    board,
    attacker,
    target: unit,
    x,
    y,
    size: unit ? footprintOf(s, unit) : 1,
    msPerSecond,
    impactMs: hit * msPerSecond,
    durationMs: end * msPerSecond,
  };
}
