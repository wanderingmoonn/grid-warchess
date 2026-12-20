import { boardIdOf, boardOf } from '../core/board.ts';
import { bridgeCombatTarget } from '../core/bridges.ts';
import type { PlayerView } from '../core/fog.ts';
import { combatTargetOf, footprintOf, isCityUnit } from '../core/query.ts';
import type { BoardId, CombatAction, CombatDefeats, Unit } from '../core/types.ts';
import { baseUnitType } from '../core/unit-variant.ts';

import { unitArtIdOf } from './angled-units.ts';
import { combatModel } from './combat-art.ts';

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
  surface?: 'water' | 'timber' | 'earth';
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
  // 只给有对应动作的本体播放，雕像等借用外形的单位不借用攻击。
  if (!combatModel(baseUnitType(attacker.type))) return;
  const art = unitArtIdOf(attacker.type, s.unitTypes[attacker.type]?.artId, attacker.custom);
  const model = combatModel(art);
  if (!model) return;
  const { kind, hit, end } = model;
  const target = combatTargetOf(s, action) ?? bridgeCombatTarget(s, attacker, action)?.target;
  if (!target || boardIdOf(target) !== board) return;
  const city = isCityUnit(target);
  const targetType = city ? '' : target.type;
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
  return {
    kind,
    board,
    attacker,
    target: unit,
    surface:
      s.unitTypes[targetType]?.bridges || targetType === 'anc_palisade'
        ? 'timber'
        : s.unitTypes[targetType]?.domain === 'water'
          ? 'water'
          : targetType === 'anc_rammed_wall' || targetType === 'med_wall'
            ? 'earth'
            : undefined,
    x,
    y,
    size: unit ? footprintOf(s, unit) : 1,
    msPerSecond,
    impactMs: hit * msPerSecond,
    durationMs: end * msPerSecond,
  };
}
