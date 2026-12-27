// 机械化时代。沿用蒸汽时代的炮耳定位、枪口采样和连发时钟。
// 普通坦克保留独立的炮塔动作，在 combat-art 的基础模型中登记。
import { close, ranged, type JointMove } from './combat-joints.ts';
import { mounted, burst } from './combat-steam.ts';
import type { CombatPose } from './combat-art.ts';
import type { AngledUnitPaintOpts } from './angled-units.ts';

export const modernMoves: JointMove[] = [
  burst('commando', [4.52, -14.7], 0.74, 3),
  mounted(burst('hmg', [14.8, -8.8], 0.66, 4), [5.4, -7.9], 0.82, 0.75),
  mounted(burst('mod_paratrooper', [6.63, -11.02], 0.72, 2), [0.4, -10.04], 0.64, 1.18),
  mounted(burst('mod_mgbunker', [7.6, -10.8], 0.62, 4), [0, -9.2], 0.62, 0.69),
  mounted(ranged('bunker', 'ball', [13.4, -2.6], 0.77, 0.24), [9, -4.2], 0.8, 1.26),
  ranged('industrialpark', 'round', [-4.2, -5.6], 0.69, 0.115),
  ranged('camp5', 'round', [-3.8, -6.1], 0.6, 0.115),
  mounted(ranged('mod_heavytank', 'ball', [23.5, -14.8], 1.19, 0.255), [0, -9.2], 2.8, 1.48),
  mounted(ranged('mod_atgun', 'ball', [21.6, -7.3], 0.79, 0.19), [0, -5.8], 2.2, 0.54),
  mounted(ranged('mod_flak', 'ball', [11.9, -29.4], 0.85, 0.21, [15.2, -28.7]), [0, -7.2], 1.36, 1.62),
  mounted(ranged('mod_destroyer', 'ball', [18.8, -8.6], 0.88, 0.32, [18.4, -7.4]), [11, -5], 1.03, 0.97),
  mounted(ranged('mod_spg', 'shell', [18, -25.9], 1.04, 0.93), [-2, -10], 3.3, 0.5, -0.2),
  mounted(ranged('mod_heavy_mortar', 'shell', [10.7, -20.2], 1.09, 1.13), [-1, 1], 1.55, 0.5, -0.16),
  mounted(ranged('artillery', 'rocket', [18.5, -23.3], 1.07, 0.88), [-1, -5.4], 1.48, 0.4, -0.15),
  close('crew', 13, 1.16, 1.04),
  close('mod_pioneer', 12, 1.08, 1.01),
  close('mod_supply', 15, 1.16, 1.07),
  close('minelayer-truck', 14, 1.04, 1.09),
];

// 原画后左、后右、前中共三人。站位和缩放也由画笔读取，枪口不会跟着后坐漂移。
export const squadRanks = [
  { x: -4.6, y: -3, scale: 0.86, tip: 10.6, rise: -1.2, drop: 0 },
  { x: 2.6, y: -3.4, scale: 0.84, tip: 9.4, rise: -0.4, drop: 0 },
  { x: 1.2, y: 2, scale: 0.95, tip: 9.4, rise: -0.4, drop: 1.8 },
];
export function squadAim(pose: CombatPose, tx: number, ty: number, t: number, fire: number, offsets: number[]) {
  const ease = (p: number) => {
    const u = Math.min(1, Math.max(0, p));
    return u * u * (3 - 2 * u);
  };
  const rifles: NonNullable<CombatPose['rifles']> = [];
  pose.rifles = rifles;
  return squadRanks.map(({ x, y, scale, tip, rise, drop }, i) => {
    const shoulder = y + (drop - 12.4) * scale;
    const a = Math.atan2(ty - shoulder, Math.max(0, tx - x)) - Math.atan2(rise, tip);
    const turn = Math.min(1.43, Math.max(-1.32, a));
    const age = t - fire - offsets[i];
    const kick = ease(age / 0.044) * (1 - ease((age - 0.044) / 0.25));
    rifles.push({ turn: turn * ease(1 + age / 0.51) * (1 - ease((age - 0.12) / 0.53)), kick });
    return {
      x: x + scale * (tip * Math.cos(turn) - rise * Math.sin(turn)),
      y: shoulder + scale * (tip * Math.sin(turn) + rise * Math.cos(turn)),
    };
  });
}

// 履带接地段逆车向滚动，按走过的距离分配链节，不按帧计数。
export function tread(
  c: CanvasRenderingContext2D,
  o: AngledUnitPaintOpts,
  x: number,
  y: number,
  dx: number,
  dy: number,
) {
  const travel = o.march?.travel ?? o.pose?.joints?.travel;
  if (!travel) return;
  const count = Math.round(dx / 2.45);
  const offset = ((travel * count) / dx) % 1;
  c.save();
  c.strokeStyle = '#a1a295';
  c.lineWidth = 0.63;
  c.beginPath();
  for (let i = 0; i < count; i++) {
    const f = (i + 1 - offset) / count;
    c.moveTo(x + dx * f - 0.34, y + dy * f - 0.28);
    c.lineTo(x + dx * f + 0.16, y + dy * f + 0.38);
  }
  c.stroke();
  c.restore();
}

export function headlight(c: CanvasRenderingContext2D, o: AngledUnitPaintOpts, x: number, y: number) {
  if (!o.idle) return;
  c.save();
  c.globalAlpha *= 0.4 + 0.32 * o.idle.breath;
  c.fillStyle = '#fffac6';
  c.beginPath();
  c.arc(x, y, 1.35, 0, 2 * Math.PI);
  c.fill();
  c.restore();
}
