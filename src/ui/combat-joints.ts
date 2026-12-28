// 各时代的动作参数只描述原画上的握点、步幅与出手节奏。时钟和目标来自已结算的战斗。
export type Missile =
  | 'stone'
  | 'arrow'
  | 'javelin'
  | 'bolt'
  | 'ballista'
  | 'boulder'
  | 'flame'
  | 'gas'
  | 'round'
  | 'ball'
  | 'shell'
  | 'grenade'
  | 'rocket'
  | 'axe'
  | 'torpedo'
  | 'bomb'
  | 'qi'
  | 'railgun'
  | 'laser'
  | 'plasma'
  | 'emp'
  | 'micromissile'
  | 'cryomissile'
  | 'fusionpulse';
export interface JointMove {
  id: string;
  reach: number;
  hit: number;
  fire: number;
  end: number;
  scale: number;
  interval: number;
  volley?: number;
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
  thrust?: { level: number; pitch: number; projection: number };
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
  /** 致命受击时坐骑屈腿、低头，骑手随鞍落下。 */
  collapse?: number;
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
  const water =
    id === 'boat' ||
    id === 'anc_trireme' ||
    id === 'tower_ship' ||
    id === 'med_cog' ||
    id === 'gunboat' ||
    id === 'gp_shipofline' ||
    id.startsWith('nv_');
  const cart =
    id === 'anc_chariot' ||
    id === 'anc_standard' ||
    id === 'med_siegetower' ||
    id === 'med_wagon' ||
    id === 'gp_quartermaster' ||
    id === 'agribusiness' ||
    id === 'crew' ||
    id === 'mod_supply' ||
    id === 'minelayer-truck' ||
    id === 'engineer';
  const heavy = cart || water || id === 'anc_ram' || id === 'anc_elephant';
  // 长兵先撤手架平，再沿固定枪轴送出。军团前排用剑，仅后排持投枪。
  const spear =
    id === 'halberdier' ||
    id === 'spearman' ||
    id === 'med_pikeman' ||
    id === 'anc_hoplite' ||
    id === 'militia' ||
    id === 'anc_skirmisher';
  const height = id === 'anc_hoplite' ? 15 : 12;
  // 目标在画面正上/下方时先侧移让出身位，沿纵深的枪杆在屏幕上投影变短。
  const depth = spear ? 1 - ease(tx / (reach + 3)) : 0;
  const projection = 1 - 0.26 * depth;
  const limit = 0.16 + 0.29 * depth;
  const pitch = Math.max(-limit, Math.min(limit, Math.atan2(ty + height, Math.max(13, tx))));
  const distance = Math.hypot(tx, ty + 11);
  const step = reach ? Math.max(0.15, Math.min(0.78, 1 - reach / Math.max(distance, 1))) : 0;
  const advance = spear
    ? ease((t / hit - 0.56) / 0.44)
    : ease((t / hit - (heavy ? 0.14 : 0.37)) / (heavy ? 0.86 : 0.61));
  const retreat = ease((t - hit - 0.1) / (end - hit - 0.19));
  const windup = ease(t / (hit * 0.32)) * (1 - advance);
  const travel = step * (advance - retreat);
  // 斜向位移交给跨步，枪尖保持平刺。近身时缩短步幅，避免枪头穿过目标。
  const span = (reach + 4) * projection;
  const forward = tx - Math.cos(pitch) * span;
  const plant = ease(t / (hit * 0.53)) * (1 - ease((t - hit - 0.17) / (end - hit - 0.22)));
  const lunge = Math.min(0, forward) * plant + Math.max(0, forward) * (advance - retreat);
  const rise = ty + height - Math.sin(pitch) * span;
  const x =
    (spear ? lunge : tx * travel) -
    (reach ? (heavy ? 3.2 : 1.65) * windup : 0) +
    (id === 'med_horsearcher' ? 3.6 : id === 'med_wagon' ? 2.6 : 0) * (advance - retreat);
  const y = spear ? rise * (0.66 * depth * plant + (1 - 0.66 * depth) * (advance - retreat)) : (ty + 11) * travel;
  const aim = Math.max(-1.12, Math.min(1.1, Math.atan2(ty - y + 12, Math.max(6, tx - x - 3))));
  const arm = (delay: number, rear = false): LimbPose => {
    const f = t - delay;
    const p = f / fire;
    const stabbing = spear || (rear && id === 'anc_legionary');
    const recovery = (t - hit) / (end - hit);
    const level = stabbing ? ease(t / hit / (rear ? 0.48 : 0.4)) * (1 - ease((recovery - 0.58) / 0.4)) : 0;
    const extension = stabbing
      ? ease((t / hit - (rear ? 0.72 : 0.63)) / 0.29) * (1 - ease((recovery - (rear ? 0.17 : 0.09)) / 0.38))
      : 0;
    const load = stabbing ? level * (1 - extension) : ease(p / 0.5) * (1 - ease((p - 0.51) / 0.43));
    const strike = stabbing
      ? extension
      : ease((p - (heavy ? 0.43 : 0.58)) / (heavy ? 0.56 : 0.41)) * (1 - ease((f - fire - 0.09) / (end - fire - 0.23)));
    const release = ease((f - fire + 0.08) / 0.08) * (1 - ease((f - fire - 0.2) / (end - fire - 0.35)));
    return {
      load,
      strike,
      thrust: stabbing ? { level, pitch, projection } : undefined,
      lean: stabbing ? 0.19 * strike - 0.11 * load : (id === 'anc_slinger' ? 0.14 : 0.27) * strike - 0.21 * load,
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
  const cavalry = id === 'hussar' || id === 'gp_cuirassier';
  const stride = cavalry ? (1.48 * t) / hit : id === 'gp_dragoon' ? 0.75 * t : advance * 1.55 + retreat * 0.93;
  const swing = Math.sin(2 * Math.PI * stride) * pulse;
  const pose: JointPose = {
    front: arm(m.interval),
    back: arm(m.interval ? 0 : 0.11, true),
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
  connect?: (x: number, y: number) => void,
) {
  let dx = push * j.strike - j.load;
  let dy = -0.6 * j.load;
  let turn = (base + j.aim * 0.87 - 0.22) * j.strike - wind * j.load;
  if (j.thrust) {
    // 握点在棋子坐标中沿枪轴滑动，逆转腰部绕 (0, -7) 的前倾，避免出刺时带动枪尖下砸。
    const { level, pitch } = j.thrust;
    const slide = (push + 1.2) * j.strike * j.thrust.projection - 2.8 * j.load;
    const gx = x + Math.cos(pitch) * slide;
    const gy = y + 7 + Math.sin(pitch) * slide;
    const c = Math.cos(j.lean),
      s = Math.sin(j.lean);
    dx = c * gx + s * gy - x;
    dy = c * gy - s * gx - y - 7;
    turn = (base + pitch) * level - j.lean;
  }
  connect?.(x + dx, y + dy);
  hinge(ctx, x, y, turn, dx, dy);
  if (j.thrust && j.thrust.projection < 1) {
    ctx.translate(x, y);
    ctx.rotate(-base);
    ctx.scale(1 - (1 - j.thrust.projection) * j.thrust.level, 1);
    ctx.rotate(base);
    ctx.translate(-x, -y);
  }
}
