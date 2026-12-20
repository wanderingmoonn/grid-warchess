// 青铜时代的动作参数只描述原画上的握点、步幅与出手节奏。时钟和目标来自已结算的战斗。
export type Missile = 'stone' | 'arrow' | 'javelin';
export interface BronzeMove {
  id: string;
  reach: number;
  hit: number;
  fire: number;
  end: number;
  scale: number;
  interval: number;
  missile?: Missile;
  origin?: [number, number];
  second?: [number, number];
}
function close(id: string, reach: number, hit: number, recovery: number, scale = 0.245): BronzeMove {
  return { id, reach, hit, end: hit + recovery, fire: hit, scale, interval: 0 };
}
function ranged(
  id: string,
  missile: Missile,
  origin: [number, number],
  fire: number,
  flight: number,
  second?: [number, number],
): BronzeMove {
  return {
    id,
    missile,
    origin,
    second,
    reach: 0,
    hit: fire + flight,
    fire,
    end: fire + flight + 1,
    scale: 0.255,
    interval: second ? 0.18 : 0,
  };
}
export const bronzeMoves = [
  close('militia', 18, 1.13, 1.04),
  close('ge', 17, 1.24, 1.08),
  close('scout', 14, 0.84, 0.89),
  close('farmer', 14, 1.22, 0.95, 0.19),
  close('herder', 13, 1.18, 1, 0.19),
  close('laborer', 13, 1.32, 1.04, 0.22),
  close('anc_axeman', 14, 1.34, 1.18, 0.33),
  close('anc_skirmisher', 17, 1.08, 1.02),
  close('anc_engineer', 13, 1.26, 1.04, 0.23),
  close('anc_chariot', 21, 1.22, 1.15, 0.32),
  close('anc_standard', 21, 1.35, 1.13, 0.21),
  close('anc_ram', 22, 1.48, 1.22, 0.355),
  close('boat', 15, 1.11, 1.04),
  close('anc_trireme', 18, 1.38, 1.14, 0.31),
  ranged('anc_slinger', 'stone', [7, -23], 1.11, 0.64, [16, -21]),
  ranged('anc_javelineer', 'javelin', [20, -16], 1.09, 0.54),
  ranged('anc_nubian', 'arrow', [7, -18], 1.19, 0.65, [15, -14]),
  ranged('tower', 'arrow', [6, -21], 0.6, 0.56),
  ranged('anc_watchtower', 'arrow', [5, -30], 0.68, 0.65),
  ranged('camp', 'javelin', [9, -7], 0.57, 0.34),
  ranged('mill', 'stone', [8, -7], 0.54, 0.38),
];
export const bronzeById = new Map(bronzeMoves.map((m) => [m.id, m]));
export interface BronzeJoint {
  load: number;
  strike: number;
  lean: number;
  aim: number;
  release: number;
  empty: boolean;
  spin: number;
}
export interface BronzePose {
  front: BronzeJoint;
  back: BronzeJoint;
  stride: number;
  pulse: number;
  travel: number;
  swing: number;
  wave: number;
}
const ease = (n: number) => {
  const p = Math.max(0, Math.min(1, n));
  return p * p * (3 - 2 * p);
};
export function bronzeAction(m: BronzeMove, t: number, tx: number, ty: number) {
  const { id, hit, fire, end, reach } = m;
  const water = id === 'boat' || id === 'anc_trireme';
  const cart = id === 'anc_chariot' || id === 'anc_standard';
  const heavy = cart || water || id === 'anc_ram';
  const distance = Math.hypot(tx, ty + 11);
  const step = reach ? Math.max(0.15, Math.min(0.78, 1 - reach / Math.max(distance, 1))) : 0;
  const advance = ease((t / hit - (heavy ? 0.14 : 0.37)) / (heavy ? 0.86 : 0.61));
  const retreat = ease((t - hit - 0.1) / (end - hit - 0.19));
  const windup = ease(t / (hit * 0.32)) * (1 - advance);
  const travel = step * (advance - retreat);
  const x = tx * travel - (reach ? (heavy ? 3.2 : 1.65) * windup : 0);
  const y = (ty + 11) * travel;
  const aim = Math.max(-1.12, Math.min(1.1, Math.atan2(ty - y + 12, Math.max(6, tx - x - 3))));
  const arm = (delay: number): BronzeJoint => {
    const f = t - delay;
    const p = f / fire;
    const load = ease(p / 0.5) * (1 - ease((p - 0.51) / 0.43));
    const strike =
      ease((p - (heavy ? 0.43 : 0.58)) / (heavy ? 0.56 : 0.41)) * (1 - ease((f - fire - 0.09) / (end - fire - 0.23)));
    const release = ease((f - fire + 0.08) / 0.08) * (1 - ease((f - fire - 0.2) / (end - fire - 0.35)));
    return {
      load,
      strike,
      lean: (id === 'anc_slinger' ? 0.14 : 0.27) * strike - 0.21 * load,
      aim,
      release,
      empty: f >= fire && f < end - 0.38,
      spin: (id === 'anc_slinger' ? Math.min(1, Math.max(0, p)) ** 1.65 : ease(p)) * Math.PI * 2,
    };
  };
  const pulse = ease(t / 0.2) * (1 - ease((t - end + 0.4) / 0.4));
  const stride = advance * 1.55 + retreat * 0.93;
  const swing = Math.sin(2 * Math.PI * stride) * pulse;
  const pose: BronzePose = {
    front: arm(m.interval),
    back: arm(m.interval ? 0 : 0.11),
    stride,
    pulse,
    swing,
    travel: x,
    wave: water ? swing : 0,
  };
  return { pose, x, y: y + (water ? pose.wave * 0.85 : 0), water, cart };
}

// 画笔在每个活动部件之前保存局部坐标。静止时不增加任何矩阵运算。
export function hinge(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, dx = 0, dy = 0) {
  ctx.save();
  ctx.translate(x + dx, y + dy);
  ctx.rotate(angle);
  ctx.translate(-x, -y);
}
export function hand(
  ctx: CanvasRenderingContext2D,
  j: BronzeJoint,
  x: number,
  y: number,
  base: number,
  wind: number,
  push: number,
) {
  hinge(ctx, x, y, (base + j.aim * 0.87 - 0.22) * j.strike - wind * j.load, push * j.strike - j.load, -0.6 * j.load);
}
