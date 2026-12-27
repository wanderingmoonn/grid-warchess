// 火器时代沿用各时代的动作时钟。坐标取自原画，双排武器由后排先开火。
import { close, hinge, ranged, type JointMove, type JointPose, type LimbPose } from './combat-joints.ts';

// 火枪弹在下一排齐射前到达。命中、受击和反击都用同一个时钟。
const bulletFlight = 0.14;
export const powderMoves: JointMove[] = [
  close('halberdier', 20, 1.18, 1.08),
  close('hussar', 17, 0.98, 1.04),
  close('gp_cuirassier', 20, 1.13, 1.08),
  close('planter', 17, 1.07, 0.96, 0.19),
  close('engineer', 12, 1.2, 1.06, 0.21),
  close('gp_sapper', 16, 1.34, 1.1),
  close('combat-engineer', 19, 1.25, 1.02),
  close('gp_quartermaster', 14, 1.06, 1, 0.2),
  // 火枪坐标为抵肩平射时的枪口，计入站位、蹲姿和坐骑的起伏。
  ranged('musketeer', 'round', [9.72, -15.27], 0.95, bulletFlight, [17.02, -9.94]),
  ranged('gp_lineinfantry', 'round', [9.54, -16.63], 0.84, bulletFlight, [16.59, -11.98]),
  ranged('gp_sharpshooter', 'round', [7.48, -15.21], 1.15, bulletFlight, [14.56, -11.83]),
  ranged('gp_dragoon', 'round', [16.72, -16.92], 0.91, bulletFlight),
  ranged('gp_grenadier', 'grenade', [13.4, -14.8], 1.06, 0.76),
  ranged('mortar', 'shell', [7.6, -7], 1.09, 1.05),
  ranged('gp_culverin', 'ball', [18.5, -15.7], 1.03, 0.58),
  ranged('gp_rocket', 'rocket', [12.6, -24.4], 0.92, 0.91, [16.2, -21.6]),
  ranged('gunboat', 'ball', [13.4, -7.2], 0.83, 0.53),
  ranged('gp_shipofline', 'ball', [8.2, -9.4], 0.95, 0.56, [4.8, -6.4]),
  ranged('battery', 'ball', [11.4, -13.6], 0.86, 0.53, [7.8, -10.8]),
  ranged('gp_bastion', 'ball', [11.2, -14.6], 0.94, 0.56),
  ranged('camp3', 'ball', [12.6, -3.4], 0.76, 0.39),
  ranged('factory', 'stone', [6.9, -5.2], 0.71, 0.44),
];

// 以每排枪托为支点。枪口按击发时的姿态定位，后坐与装填不再拖动已出膛的子弹。
export function aimMusket(move: JointMove, pose: JointPose, tx: number, ty: number) {
  const aim = ([x, y]: [number, number], arm: LimbPose, stock: number) => {
    const angle = Math.atan2(ty - y, Math.max(0, tx - stock));
    arm.aim = Math.max(-1.18, Math.min(1.18, angle));
    return { x: stock + (x - stock) * Math.cos(arm.aim), y: y + (x - stock) * Math.sin(arm.aim) };
  };
  if (!move.origin) return [];
  return move.second
    ? [aim(move.origin, pose.back, -2.4), aim(move.second, pose.front, 4.1)]
    : [aim(move.origin, pose.front, 1)];
}

// 枪托抵肩、准星抬起、击发退肩，随后压下枪口装填。骑兵坐姿的支点略高。
export function shoulder(ctx: CanvasRenderingContext2D, j: LimbPose, y: number) {
  hinge(
    ctx,
    0,
    y,
    0.24 * j.load + (j.aim + 0.04) * j.pull - 0.105 * j.kick + 0.36 * j.follow,
    0.62 * j.pull - 1.12 * j.kick - 0.75 * j.follow,
    -0.65 * j.pull + 1.3 * j.follow,
  );
}

// 架炮时从炮耳转动，开火后只沿炮膛轴向后坐。城防工事只转动炮位。
export function pivotGun(
  ctx: CanvasRenderingContext2D,
  j: LimbPose,
  x: number,
  y: number,
  tilt: number,
  recoil: number,
  side = 1,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(side, 1);
  ctx.rotate(tilt * j.pull);
  ctx.translate(-x - recoil * j.kick, -y + recoil * j.kick * 0.22);
}

export function vessel(ctx: CanvasRenderingContext2D, p: JointPose) {
  const shock = p.back.kick + p.front.kick;
  hinge(ctx, 0, -3, 0.034 * p.swing + 0.06 * shock, -0.84 * shock, 0.48 * p.swing);
}

// 马的远后、远前、近后、近前腿分别绕髋/肩摆动：四拍奔袭步态（后双驱动 + 前双伸展），腾空屈膝收蹄更有速度感。
const HORSE_GALLOP_PHASE = [0.0, 2.88, 0.56, 3.44] as const;
export function horseLeg(ctx: CanvasRenderingContext2D, p: JointPose, index: number) {
  const front = index % 2 === 1;
  const a = 2 * Math.PI * p.stride + (HORSE_GALLOP_PHASE[index] ?? 0);
  const lift = Math.max(0, Math.sin(a)) * p.pulse;
  const hip = front ? 5.5 : -6;
  ctx.save();
  ctx.translate(hip, -6);
  const fold = p.collapse ?? 0;
  const stride = (front ? 0.64 : 0.62) * Math.cos(a) * p.pulse + (front ? 0.34 : -0.34) * lift;
  ctx.rotate(stride * (1 - fold) + (front ? 1.72 : -1.76) * fold);
  ctx.scale(1, 1 - 0.36 * lift);
  ctx.translate(-hip, 6);
}
export function mount(ctx: CanvasRenderingContext2D, p: JointPose) {
  const ph = 2 * Math.PI * p.stride;
  const surge = Math.cos(ph - 0.55) * p.pulse;
  const heave = Math.sin(ph - 0.25) * p.pulse;
  hinge(ctx, 0, -8, 0.072 * heave + 0.04 * p.pulse - 0.05 * p.front.kick, 1.25 * surge, -1.55 * Math.max(0, -heave));
}
