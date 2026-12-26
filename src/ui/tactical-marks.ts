import { canAttack, canMove, isArmed, movePower } from '../core/rules.ts';
import type { GameState, Unit } from '../core/types.ts';

export type UnitActivity = 'ready' | 'move' | 'attack' | 'done';

/** 只用于己方。已走仍可攻、已攻仍可走、用尽行动要分别提示。 */
export function unitActivity(state: GameState, unit: Unit): UnitActivity {
  if (!unit.moved && !unit.acted) return 'ready';
  if (canMove(unit) && movePower(state, unit) > 0) return 'move';
  if (canAttack(unit) && isArmed(state, unit)) return 'attack';
  return 'done';
}

/** 与血条并排，轮廓在浅地形、暗影和灰阶里都能分辨。 */
export function paintActivity(ctx: CanvasRenderingContext2D, x: number, y: number, activity: UnitActivity): void {
  ctx.save();
  ctx.beginPath();
  if (activity === 'done') {
    ctx.moveTo(x - 2.5, y);
    ctx.lineTo(x - 0.7, y + 1.9);
    ctx.lineTo(x + 2.6, y - 2);
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.strokeStyle = '#282e2b';
    ctx.lineWidth = 2.9;
    ctx.stroke();
    ctx.strokeStyle = '#fffdf4';
    ctx.lineWidth = 1.3;
  } else {
    if (activity === 'attack') {
      ctx.moveTo(x - 2, y - 2.7);
      ctx.lineTo(x + 2.7, y);
      ctx.lineTo(x - 2, y + 2.7);
      ctx.closePath();
    } else if (activity === 'move') {
      ctx.moveTo(x, y - 2.9);
      ctx.lineTo(x + 2.6, y);
      ctx.lineTo(x, y + 2.9);
      ctx.lineTo(x - 2.6, y);
      ctx.closePath();
    } else ctx.arc(x, y, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = activity === 'attack' ? '#ba6313' : activity === 'move' ? '#2268a4' : '#28864c';
    ctx.fill();
    ctx.strokeStyle = '#fffdf4';
    ctx.lineWidth = 0.85;
  }
  ctx.stroke();
  ctx.restore();
}

/** 圆心标落点，双斜线标威胁。半径随透视变化，不增加命中面。 */
export function paintCellMark(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, move: boolean): void {
  ctx.save();
  ctx.beginPath();
  if (move) ctx.arc(x, y, r * 0.68, 0, Math.PI * 2);
  else {
    ctx.moveTo(x - r * 1.4, y + r * 0.9);
    ctx.lineTo(x + r * 0.25, y - r * 0.9);
    ctx.moveTo(x - r * 0.25, y + r * 0.9);
    ctx.lineTo(x + r * 1.4, y - r * 0.9);
  }
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255,253,244,0.85)';
  ctx.lineWidth = r * 0.9;
  ctx.stroke();
  ctx.strokeStyle = move ? '#184b73' : '#812f29';
  ctx.lineWidth = r * 0.44;
  ctx.stroke();
  ctx.restore();
}
