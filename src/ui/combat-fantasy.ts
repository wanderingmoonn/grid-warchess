// 奇想扩展（Fantasy）时代 1~2 战斗动作定义与魔法/翅膀/软体辅助。
import { close, ranged, type JointMove } from './combat-joints.ts';
import type { AngledUnitPaintOpts } from './angled-units.ts';

export const fantasyMoves: JointMove[] = [
  // 奇想时代 1（7 个单位）
  close('goblin-grunt', 15, 0.96, 0.92),
  ranged('goblin-spearthrower', 'javelin', [12.5, -18.2], 1.02, 0.52, [4.0, -22.0]),
  close('poison-bat', 18, 0.88, 0.85),
  close('zombie', 13, 1.32, 1.15, 0.22),
  close('serpent-man', 17, 1.16, 1.06, 0.26),
  ranged('orc-shaman', 'bolt', [6.6, -22.8], 0.94, 0.48),
  ranged('goblin-warcamp', 'javelin', [8, -7], 0.62, 0.36),

  // 奇想时代 2A（10 个战斗单位；earth-wall 为纯防御工事）
  close('swordsman', 16, 1.12, 1.04, 0.24),
  close('elite-cavalry', 22, 1.16, 1.08, 0.3),
  ranged('ranger', 'arrow', [9.2, -13.1], 1.12, 0.64, [1.8, -16.6]),
  ranged('priest', 'bolt', [5.9, -22.6], 0.86, 0.46),
  close('thief', 16, 0.88, 0.86),
  ranged('bard', 'bolt', [7.5, -19.2], 0.88, 0.48),
  ranged('witch', 'bolt', [7.0, -20.8], 0.88, 0.48),
  close('skeleton', 15, 1.06, 0.98, 0.22),
  close('slimelet', 14, 0.98, 0.92),
  close('phantom', 18, 0.96, 0.92),

  // 奇想时代 2B（9 个单位）
  close('wolf-rider', 20, 1.04, 0.98, 0.28),
  close('spider-rider', 20, 1.06, 1.0, 0.26),
  ranged('centaur', 'arrow', [14.6, -17.8], 1.04, 0.56),
  close('slime', 16, 1.24, 1.1, 0.25),
  close('goblin-trapper', 14, 1.08, 1.0, 0.2),
  ranged('goblin-kayak', 'javelin', [15.8, -13.7], 0.96, 0.5),
  close('dwarf-siegecart', 22, 1.44, 1.2, 0.34),
  close('orc-grunt', 16, 1.2, 1.08, 0.28),
  close('orc-chieftain', 19, 1.28, 1.14, 0.32),
];

/** 魔法/草药/圣光/咒雾的呼吸微晕 */
export function magicGlow(
  c: CanvasRenderingContext2D,
  o: AngledUnitPaintOpts,
  x: number,
  y: number,
  r: number,
  color: string,
  phaseOffset = 0,
): void {
  if (!o.idle && !o.march && !o.combat) return;
  const wave = o.idle
    ? Math.sin(o.idle.wheel * 2.4 + phaseOffset)
    : o.combat
      ? Math.sin(o.combat.elapsed * 0.018 + phaseOffset)
      : Math.sin((o.march?.travel ?? 0) * 0.35 + phaseOffset);
  const boost = o.combat ? 1.28 : 1;
  c.save();
  c.globalAlpha *= (0.34 + 0.34 * (0.5 + 0.5 * wave)) * boost;
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r * (0.92 + 0.22 * (0.5 + 0.5 * wave)) * boost, 0, Math.PI * 2);
  c.fill();
  c.restore();
}

/** 飞行翼拍打或幽灵漂浮的连续相位 */
export function flapPhase(o: AngledUnitPaintOpts, speed = 8.5, offset = 0): number {
  if (o.idle) return o.idle.wheel * speed + offset;
  if (o.march) return o.march.travel * 0.42 + offset;
  if (o.combat) return o.combat.elapsed * 0.016 * speed + offset;
  return offset;
}

/** 史莱姆软体果冻弹性挤压拉伸（保留底部接地） */
export function slimeSquash(c: CanvasRenderingContext2D, o: AngledUnitPaintOpts, offset = 0): void {
  let sq = 0;
  if (o.idle) sq = Math.sin(o.idle.wheel * 2.8 + offset) * 0.075;
  else if (o.march) sq = Math.sin(o.march.front.phase + offset) * 0.14 * o.march.front.weight;
  const strike = o.pose?.joints?.front.strike ?? 0;
  const load = o.pose?.joints?.front.load ?? 0;
  sq += load * 0.16 - strike * 0.18;
  if (sq) c.scale(1 + sq, 1 - sq * 0.88);
}
