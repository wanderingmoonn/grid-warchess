// 信息化时代（Era 6）战斗动作定义与现代光电/旋翼/雷达辅助。
// 远程火箭炮（cnt_mlrs）保留独立齐射模型，在 combat-art 的基础模型中登记。
import { close, ranged, type JointMove } from './combat-joints.ts';
import { mounted, burst } from './combat-steam.ts';
import type { AngledUnitPaintOpts } from './angled-units.ts';

export const infoMoves: JointMove[] = [
  // E6 本体 9 个单位
  mounted(burst('ct_infantry', [12.0, -12.6], 0.68, 3), [1.8, -11.2], 0.65, 0.95),
  mounted(ranged('ct_tank', 'ball', [20.6, -12.6], 1.12, 0.24), [0, -9.0], 2.5, 1.38),
  mounted(ranged('ct_howitzer', 'shell', [20.4, -26.0], 1.06, 0.92), [-4.0, -11.5], 3.2, 0.52, -0.18),
  mounted(burst('ct_recon', [13.8, -13.6], 0.66, 3), [0.5, -11.2], 0.85, 1.12),
  close('ct_logistics', 14, 1.12, 1.06),
  close('ct_sapper', 12, 1.08, 1.02),
  mounted(burst('ct_pillbox', [13.8, -15.4], 0.62, 4), [0, -13.0], 0.72, 0.92),
  ranged('ct_industrial', 'round', [-4.0, -7.2], 0.68, 0.115),
  ranged('camp6', 'round', [-3.0, -8.5], 0.62, 0.115),

  // E6 扩展 14 个单位（cnt_mlrs 已在 combat-art 独立登记，cnt_armorwall 为无攻击防御工事）
  mounted(ranged('cnt_heli', 'rocket', [4.8, -7.8], 0.86, 0.52, [4.4, -8.6]), [0, -11.4], 0.55, 0.35),
  mounted(ranged('cnt_uav', 'rocket', [3.0, -9.6], 0.88, 0.62, [0.2, -7.0]), [0, -13.6], 0.42, 0.28),
  ranged('cnt_destroyer', 'rocket', [10.4, -3.2], 0.88, 0.72, [11.6, -2.8]),
  mounted(ranged('cnt_mbt', 'ball', [23.0, -13.6], 1.15, 0.24), [0, -9.6], 2.75, 1.44),
  mounted(ranged('cnt_sph', 'shell', [18.2, -28.0], 1.08, 0.94), [-7.4, -10.6], 3.4, 0.48, -0.18),
  mounted(ranged('cnt_sam', 'rocket', [-2.0, -26.0], 0.94, 0.72, [1.0, -26.4]), [-8.0, -4.6], 1.1, 0.36, -0.14),
  mounted(burst('cnt_mechinf', [11.8, -14.6], 0.68, 3), [-2.4, -12.6], 0.88, 1.05),
  mounted(burst('cnt_specops', [14.8, -9.5], 0.64, 3), [3.4, -10.0], 0.62, 1.15),
  mounted(ranged('cnt_atgm', 'rocket', [15.2, -12.7], 0.88, 0.56), [5.4, -8.8], 1.35, 0.82),
  close('cnt_engineer', 13, 1.12, 1.05),
  close('cnt_logistics', 15, 1.16, 1.08),
  mounted(burst('cnt_bunker', [3.8, 2.8], 0.62, 4), [1.0, -2.0], 0.65, 0.75),
  ranged('cnt_hq', 'round', [-4.0, -6.0], 0.64, 0.115),
];

/** 信息化光电/雷达信标呼吸微光（青蓝或警示橙） */
export function beaconPulse(
  c: CanvasRenderingContext2D,
  o: AngledUnitPaintOpts,
  x: number,
  y: number,
  r = 1.6,
  color = '#62e0f5',
  phaseOffset = 0,
): void {
  const wave = o.idle ? Math.sin(o.idle.wheel * 2.6 + phaseOffset) : o.march ? Math.sin(o.march.travel * 0.4 + phaseOffset) : 0;
  if (!o.idle && !o.march && !o.combat) return;
  const alpha = 0.22 + 0.36 * (0.5 + 0.5 * wave);
  c.save();
  c.globalAlpha *= alpha;
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r * (1 + 0.28 * (0.5 + 0.5 * wave)), 0, Math.PI * 2);
  c.fill();
  c.restore();
}

/** 连续相位（用于旋翼、螺旋桨、悬停呼吸） */
export function rotorPhase(o: AngledUnitPaintOpts, speed = 11): number {
  if (o.idle) return o.idle.wheel * speed;
  if (o.march) return o.march.travel * 0.55;
  if (o.combat) return o.combat.elapsed * 0.014 * speed;
  return 0;
}
