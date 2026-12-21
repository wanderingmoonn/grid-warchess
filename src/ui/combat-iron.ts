import { close, ranged, type LimbPose } from './combat-joints.ts';

// 沿用铁器时代原画的局部坐标。双人齐射共享一次规则结算。
export const ironMoves = [
  close('spearman', 21, 1.18, 1.1),
  close('med_pikeman', 24, 1.26, 1.1),
  close('med_manatarms', 15, 1.25, 1.12, 0.29),
  close('med_doppelsoldner', 21, 1.33, 1.16, 0.32),
  close('anc_hoplite', 19, 1.1, 1.05),
  close('anc_legionary', 15, 1.02, 0.96),
  close('lumberjack', 15, 1.25, 1.05, 0.21),
  close('miller', 14, 1.12, 0.97, 0.2),
  close('med_sapper', 14, 1.2, 1.06, 0.24),
  close('anc_elephant', 22, 1.43, 1.16, 0.34),
  close('med_siegetower', 16, 1.48, 1.18, 0.295),
  ranged('longbow', 'arrow', [11, -20], 1.2, 0.74, [18, -15]),
  ranged('crossbow', 'bolt', [9, -16], 0.87, 0.44, [16, -10]),
  ranged('med_horsearcher', 'arrow', [18, -18], 1.08, 0.58),
  ranged('anc_ballista', 'ballista', [18, -19.6], 1.24, 0.52),
  ranged('med_trebuchet', 'boulder', trebuchetSling(1, 0, 0).stone, 1.46, 1.04),
  ranged('med_wagon', 'bolt', [14, -13], 0.91, 0.43, [8, -10]),
  ranged('tower_ship', 'arrow', [6, -11], 0.74, 0.53, [2, -10]),
  ranged('med_cog', 'bolt', [11, -11], 0.83, 0.54),
  ranged('keep', 'arrow', [5, -11], 0.62, 0.52),
  ranged('med_donjon', 'bolt', [5, -16], 0.71, 0.47),
  ranged('camp2', 'javelin', [7, -8], 0.63, 0.35),
  ranged('watermill', 'stone', [7, -6], 0.59, 0.4),
];

// 铁毂固定，配重竖直悬垂。松索前石弹跟随索端，离索后由弹道接手。
export function trebuchetSling(strike: number, load: number, kick: number) {
  const angle = 1.21 * strike - 0.42 * load + 0.07 * kick;
  const x = 1.2 - 15 * Math.cos(angle) + 11.2 * Math.sin(angle);
  const y = -17.4 - 15 * Math.sin(angle) - 11.2 * Math.cos(angle);
  const sweep = 1.429 + 4.26 * strike - 0.18 * load;
  const length = Math.min(24.04, Math.max(8, -y - 4) / Math.max(0.1, Math.sin(sweep)));
  return { angle, x, y, stone: [x + length * Math.cos(sweep), y + length * Math.sin(sweep)] as [number, number] };
}

// 固定工事的射孔随目标朝向选边，地基保持原有朝向。
export function drawPort(ctx: CanvasRenderingContext2D, j: LimbPose | undefined, x: number, y: number, dir: number) {
  if (!j || j.empty || j.pull === 0) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(dir, 1);
  ctx.rotate(j.aim * 0.48);
  ctx.globalAlpha *= j.pull;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(5, 0);
  ctx.strokeStyle = '#6d482a';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#dddccd';
  ctx.beginPath();
  ctx.moveTo(4, -1);
  ctx.lineTo(7, 0);
  ctx.lineTo(4, 1);
  ctx.fill();
  ctx.restore();
}
