// 各时代的动作参数只描述原画上的握点、步幅与出手节奏。时钟和目标来自已结算的战斗。
export type Missile = 'stone' | 'arrow' | 'javelin' | 'bolt' | 'ballista' | 'boulder';
export interface JointMove {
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
export function close(id: string, reach: number, hit: number, recovery: number, scale = 0.245): JointMove {
  return { id, reach, hit, end: hit + recovery, fire: hit, scale, interval: 0 };
}
export function ranged(
  id: string,
  missile: Missile,
  origin: [number, number],
  fire: number,
  flight: number,
  second?: [number, number],
): JointMove {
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
export interface LimbPose {
  load: number;
  strike: number;
  lean: number;
  aim: number;
  release: number;
  empty: boolean;
  spin: number;
  pull: number;
  kick: number;
  slack: number;
  follow: number;
}
export interface JointPose {
  front: LimbPose;
  back: LimbPose;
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
export function jointAction(m: JointMove, t: number, tx: number, ty: number) {
  const { id, hit, fire, end, reach } = m;
  const water = id === 'boat' || id === 'anc_trireme' || id === 'tower_ship' || id === 'med_cog';
  const cart = id === 'anc_chariot' || id === 'anc_standard' || id === 'med_siegetower' || id === 'med_wagon';
  const heavy = cart || water || id === 'anc_ram' || id === 'anc_elephant';
  const distance = Math.hypot(tx, ty + 11);
  const step = reach ? Math.max(0.15, Math.min(0.78, 1 - reach / Math.max(distance, 1))) : 0;
  const advance = ease((t / hit - (heavy ? 0.14 : 0.37)) / (heavy ? 0.86 : 0.61));
  const retreat = ease((t - hit - 0.1) / (end - hit - 0.19));
  const windup = ease(t / (hit * 0.32)) * (1 - advance);
  const travel = step * (advance - retreat);
  const x =
    tx * travel -
    (reach ? (heavy ? 3.2 : 1.65) * windup : 0) +
    (id === 'med_horsearcher' ? 3.6 : id === 'med_wagon' ? 2.6 : 0) * (advance - retreat);
  const y = (ty + 11) * travel;
  const aim = Math.max(-1.12, Math.min(1.1, Math.atan2(ty - y + 12, Math.max(6, tx - x - 3))));
  const arm = (delay: number): LimbPose => {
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
      empty: f >= fire && f < end - (id === 'med_trebuchet' ? 0.15 : 0.38),
      pull: ease(p / 0.86) * (1 - ease((f - fire - 0.07) / (end - fire - 0.35))),
      kick: ease((f - fire) / 0.055) * (1 - ease((f - fire - 0.055) / 0.29)),
      follow: ease((f - fire) / 0.24) * (1 - ease((f - end + 0.65) / 0.49)),
      slack: ease((f - fire + 0.045) / 0.045) * (1 - ease((f - fire - 0.18) / (end - fire - 0.48))),
      spin: (id === 'anc_slinger' ? Math.min(1, Math.max(0, p)) ** 1.65 : ease(p)) * Math.PI * 2,
    };
  };
  const pulse = ease(t / 0.2) * (1 - ease((t - end + 0.4) / 0.4));
  const stride = advance * 1.55 + retreat * 0.93;
  const swing = Math.sin(2 * Math.PI * stride) * pulse;
  const pose: JointPose = {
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
  j: LimbPose,
  x: number,
  y: number,
  base: number,
  wind: number,
  push: number,
) {
  hinge(ctx, x, y, (base + j.aim * 0.87 - 0.22) * j.strike - wind * j.load, push * j.strike - j.load, -0.6 * j.load);
}
