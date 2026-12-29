import { attacksPerTurn, type ActionTrace } from '../core/rules.ts';
import type { GameState, Unit } from '../core/types.ts';

/** 反伤、献祭、吸血都会改变进攻方生命。只有还手事件或反击次数实际消耗才算反击。 */
export function returnedFire(s: GameState, defender: Unit, current?: Unit, trace?: ActionTrace): boolean {
  if (trace) return trace.countered === true;
  // 旧房间不传本地结算记录。双方都看见同一枚棋子时可按次数还原，其他情况不猜。
  if (!current || current.id !== defender.id || current.type !== defender.type || current.owner !== defender.owner ||
      current.countersLeft == null) return false;
  return current.countersLeft < (defender.countersLeft ?? attacksPerTurn(s, defender));
}
