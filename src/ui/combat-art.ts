// 一套造型共用静止姿态、出手、回位、头像和轮廓采样。类型导入避免反向初始化棋盘。
import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';
import type { CombatMotion } from './combat-motion.ts';

const models = [
  { types: ['swordsman', 'anc_bronzesword', 'med_doppelsoldner'], hit: 1.3, end: 2.34, scale: 0.3, top: 30 },
  { types: ['knight', 'hussar', 'elite-cavalry', 'royal-cavalry'], hit: 1.04, end: 1.96, scale: 0.218, top: 31 },
  { types: ['archer', 'longbow'], hit: 1.79, end: 2.68, scale: 0.29, top: 26 },
  {
    types: ['mortar', 'gp_siegecannon', 'gp_culverin', 'ind_howitzer', 'artillery'],
    hit: 2.13,
    end: 3.44,
    scale: 0.31,
    top: 22,
  },
  { types: ['tank', 'cnt_mbt'], hit: 1.66, end: 2.97, scale: 0.238, top: 24 },
  { types: ['cnt_mlrs', 'cnt_sam'], hit: 2.51, end: 4.15, scale: 0.239, top: 19 },
].map((model, kind) => ({ ...model, kind }));
const byArt = new Map(models.flatMap((model) => model.types.map((id) => [id, model] as const)));
export const combatModel = (id: string) => byArt.get(id);
const attackTimes = models.map((model) => model.hit);

export interface CombatFrame {
  motion: CombatMotion;
  elapsed: number;
  target: { x: number; y: number; scale: number };
  defeated: boolean;
}

// 主画布、静态层、头像和轮廓各自复用画笔。只在攻击者身上推进动作时钟。
const brushes = new WeakMap<CanvasRenderingContext2D, ReturnType<typeof createCombatPainter>>();
export function paintCombatModel(
  ctx: CanvasRenderingContext2D,
  opts: AngledUnitPaintOpts,
  pal: TeamClothPalette,
  kind: number,
) {
  let paint = brushes.get(ctx);
  if (!paint) {
    paint = createCombatPainter(ctx);
    brushes.set(ctx, paint);
  }
  paint(opts, pal, kind);
}

function createCombatPainter(g: CanvasRenderingContext2D) {
  let artId = '';
  let red: string[] = [],
    idx = 0,
    aimAngle = 0;
  const { PI, cos, sin, abs, sqrt, min, max, atan2, hypot, round, floor } = Math,
    TAU = PI * 2;
  const clamp = (n: number, a = 0, b = 1) => max(a, min(b, n)),
    mix = (a: number, b: number, f: number) => a + (b - a) * f;
  const ramp = (a: number, b: number, t: number) => clamp((t - a) / (b - a)),
    ease = (t: number) => t * t * (3 - 2 * t),
    s = (a: number, b: number, t: number) => ease(ramp(a, b, t));
  const out = (t: number) => 1 - (1 - t) ** 3,
    bell = (a: number, b: number, t: number) => sin(PI * ramp(a, b, t)),
    fade = (a: number, b: number, c: number, d: number, t: number) => s(a, b, t) * (1 - s(c, d, t));
  const rnd = (i: number) => {
    const k = sin(i * 79.18 + 7.77) * 12537.713;
    return k - floor(k);
  };
  const ink = '#21303a',
    steel = '#91a3a6',
    white = '#fff6cd',
    gold = '#e6ad4b',
    leather = '#82493a';
  function poly(c: string | null, p: number[], b?: string, w = 1, close = true) {
    g.beginPath();
    g.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
    if (close) g.closePath();
    if (c) {
      g.fillStyle = c;
      g.fill();
    }
    if (b) {
      g.strokeStyle = b;
      g.lineWidth = w;
      g.stroke();
    }
  }
  function ln(c: string, w: number, ...p: number[]) {
    poly(null, p, c, w, false);
  }
  function circ(x: number, y: number, r: number, c: string | CanvasGradient | null, b?: string, w = 1, ry = r) {
    g.beginPath();
    g.ellipse(x, y, abs(r), abs(ry), 0, 0, TAU);
    if (c) {
      g.fillStyle = c;
      g.fill();
    }
    if (b) {
      g.strokeStyle = b;
      g.lineWidth = w;
      g.stroke();
    }
  }
  function oval(x: number, y: number, r: number, h: number, c: string | null, b?: string, w?: number) {
    circ(x, y, r, c, b, w, h);
  }
  function box(x: number, y: number, w: number, h: number, c: string | CanvasGradient, r = 0, b?: string, l = 1) {
    g.fillStyle = c;
    if (!r) {
      g.fillRect(x, y, w, h);
      return;
    }
    g.beginPath();
    g.roundRect(x, y, w, h, r);
    g.fill();
    if (b) {
      g.strokeStyle = b;
      g.lineWidth = l;
      g.stroke();
    }
  }
  function save(x = 0, y = 0, a = 0, z = 1, sy = z) {
    g.save();
    g.translate(x, y);
    if (a) g.rotate(a);
    g.scale(z, sy);
  }
  function end() {
    g.restore();
  }
  function grad(x: number, y: number, x1: number, y1: number, ...colors: string[]) {
    const a = g.createLinearGradient(x, y, x1, y1);
    colors.forEach((c, i) => a.addColorStop(i / (colors.length - 1), c));
    return a;
  }
  function glow(x: number, y: number, r: number, c: string) {
    const a = g.createRadialGradient(x, y, 0, x, y, r);
    a.addColorStop(0, c);
    a.addColorStop(1, c.slice(0, 7) + '00');
    circ(x, y, r, a);
  }
  // 坐标以脚底为原点。手脚由两节骨骼连接，武器跟随握点。
  function joint(x: number, y: number, X: number, Y: number, a: number, b: number, side: number) {
    const dx = X - x,
      dy = Y - y,
      d = max(0.001, hypot(dx, dy)),
      m = clamp((d * d + a * a - b * b) / (2 * d), -a, a),
      n = sqrt(max(0, a * a - m * m)) * side;
    return [x + (m * dx - n * dy) / d, y + (m * dy + n * dx) / d];
  }
  function limb(x: number, y: number, X: number, Y: number, r: number, c: string, h: string) {
    save(x, y, atan2(Y - y, X - x));
    let l = hypot(X - x, Y - y);
    poly(c, [-2, -r * 0.74, l, -r * 0.6, l + 2, 0, l, r * 0.69, -2, r * 0.82], ink, 1.7);
    poly(h, [0, -r * 0.6, l, -r * 0.46, l, -r * 0.08, 0, r * 0.02]);
    end();
  }
  function hand(x: number, y: number) {
    circ(x, y, 4.2, leather, ink, 1.4);
    ln('#efbd78', 1.6, x - 2, y - 1, x + 1, y - 2);
  }
  function arm(x: number, y: number, hx: number, hy: number, team: string[], a = 1) {
    const [ex, ey] = joint(x, y, hx, hy, 13, 13, a);
    limb(x, y, ex, ey, 6.2, team[2], team[1]);
    limb(ex, ey, hx, hy, 5.2, '#65717b', '#c5d0c9');
    hand(hx, hy);
  }
  function head(team: string[], hood: boolean, t: number, run: number) {
    save(1, -66, run * 0.1);
    poly('#bf7a51', [-7, -7, 6, -6, 10, 1, 8, 2, 7, 8, -3, 9, -7, 5], ink, 1.4);
    poly('#ffcc8b', [0, -6, 7, -4, 9, 1, 6, 1, 5, 6, 1, 5]);
    ln(ink, 1.6, 3, 0, 6, 0);
    if (hood) {
      poly(team[2], [-13, 6, -11, -9, -3, -14, 7, -10, 10, -5, 1, -4, -4, 6, -1, 11, -13, 9], ink, 1.7);
      poly(team[0], [-12, -7, -4, -13, 7, -9, 9, -6, 0, -8, -8, -2]);
      ln(team[1], 3, -10, 4, -5, -4, 0, -6);
    } else {
      poly(
        team[1],
        [-2, -9, 0, -16, -6, -21, -18, -20, -28, -12 + 2 * sin(t * 6), -16, -12, -9, -15, -6, -10],
        ink,
        1.4,
      );
      ln(team[0], 2, -19, -18, -9, -20, -3, -17, -2, -13);
      poly(
        '#6a7882',
        [-10, 3, -10, -6, -6, -12, 1, -14, 8, -10, 11, -4, 12, -2, 9, -1, 9, 8, 1, 11, -7, 8, -8, 3],
        ink,
        1.7,
      );
      poly('#ccd3cc', [-9, -4, -6, -11, 1, -13, 6, -9, 8, -4]);
      poly('#fffbe5', [-7, -6, -5, -10, -1, -12, -2, -7]);
      poly('#3c4d59', [-9, 0, 1, 1, 9, -1, 8, 7, 0, 10, -6, 6]);
      ln(gold, 2.6, -11, -2, 11, -4);
      ln('#ffdd8b', 1, -10, -3, 10, -5);
      poly('#111d28', [0, -1, 10, -2, 9, 1, 2, 3]);
      poly('#a3b3ba', [0, 3, 9, 2, 8, 7, 2, 9]);
      for (let k = 3; k <= 7; k += 2) ln(ink, 0.9, k, 4, k, 7);
    }
    end();
  }
  function torso(team: string[], t: number, run: number, hood = false) {
    // 披风根部固定，风和惯性只改变下摆。
    const w = sin(t * 6),
      x = -25 - run * 18;
    poly(
      team[2],
      [-5, -54, -15, -51, x + 5, -37 + w * 3, x - 6, -19 - run * 19 + w * 4, -15, -21 - run * 7, -2, -27],
      ink,
      1.6,
    );
    poly(team[1], [-7, -52, -14, -49, x, -31 + w * 3, x - 4, -20 - run * 20 + w * 4, -15, -29 - run * 8]);
    ln(team[0], 1.7, -13, -49, x + 2, -33 + w * 3, x - 3, -23 - run * 20 + w * 4);
    poly(team[1], [-10, -54, 7, -54, 9, -35, 14, -25, 0, -23, -14, -26, -9, -36], ink, 2);
    poly(team[2], [-9, -45, 0, -33, -3, -24, -13, -27]);
    ln(gold, 1.8, -12, -28, 2, -25, 11, -27);
    if (!hood) {
      poly('#6c8089', [-10, -54, 1, -58, 9, -53, 11, -43, 5, -36, -8, -39], ink, 1.6);
      poly('#c3cecb', [-7, -52, 2, -56, 9, -52, 9, -46, 1, -40, -5, -45]);
      poly('#eef1dc', [-3, -51, 4, -55, 8, -51, 4, -50, 1, -46]);
      ln(gold, 1.6, 2, -55, 3, -40);
    } else ln('#533930', 4, -8, -52, 9, -37);
    box(-10, -37, 20, 5, '#50382c', 1, ink);
    box(1, -37, 6, 5, gold, 1, ink);
    head(team, hood, t, run);
    poly(team[1], [-10, -58, 5, -56, 9, -58, 7, -52, -4, -50, -12, -54], ink, 1.4);
    ln(team[0], 1.8, -8, -56, 5, -54);
  }
  function legs(step: number, amp: number, dy: number, stance: number) {
    for (let j = 0; j < 2; j++) {
      const d = j ? 1 : -1,
        b = step + j * PI;
      const x = sin(b) * amp * 15 + d * stance,
        y = -3 - max(0, cos(b)) * amp * 10;
      const [kx, ky] = joint(3 * d, -30 + dy, x, y, 15, 14, -1);
      limb(3 * d, -30 + dy, kx, ky, 6.5, '#3e4e56', '#7a8283');
      limb(kx, ky, x, y, 5.7, '#3a3435', '#905b39');
      circ(kx, ky, 4, '#929c99', ink);
      ln('#dce4d8', 1.5, kx - 3, ky - 2, kx + 1, ky - 3);
      poly('#44322b', [x - 4, y - 5, x + 3, y - 5, x + 5, y - 1, x + 9, y, x + 9, y + 3, x - 5, y + 3], ink, 1.6);
    }
  }
  function sword(x: number, y: number, a: number) {
    save(x, y, a);
    ln(ink, 5, -13, 0, 5, 0);
    ln('#7a422e', 2.5, -13, 0, 5, 0);
    circ(-13, 0, 3, gold, ink);
    poly(artId === 'anc_bronzesword' ? '#e4b86a' : '#e9eee4', [3, -4, 40, -3, 52, 0, 40, 3, 3, 4], ink, 1.5);
    poly(artId === 'anc_bronzesword' ? '#995f31' : '#879caa', [5, 0, 51, 0, 37, 3, 5, 4]);
    ln('#fffde9', 1.5, 5, -3, 42, -2, 49, 0);
    ln(ink, 5, 2, -9, 5, -6, 5, 6, 2, 9);
    ln(gold, 3, 2, -9, 5, -6, 5, 6, 2, 9);
    end();
  }
  function shield(x: number, y: number, team: string[]) {
    save(x, y, -0.09);
    poly(team[2], [-14, -16, 0, -20, 14, -16, 13, 5, 8, 15, 0, 21, -10, 13, -15, 5], ink, 2);
    poly(team[1], [-12, -14, 0, -18, 12, -14, 11, 5, 0, 18, -11, 7], gold, 2.2);
    poly(team[0], [-11, -13, 0, -16, 0, 13, -10, 5]);
    ln(white, 2.1, -8, -5, 0, 2, 8, -5);
    ln(white, 2, -8, 1, 0, 8, 8, 1);
    circ(0, -8, 3, gold, ink);
    end();
  }
  function bladeAngle(t: number) {
    return -0.84 - 1.72 * s(0.64, 1.14, t) + 3.04 * s(1.13, 1.365, t) - 1.37 * s(1.56, 2.22, t);
  }
  function swordsman(team: string[], t: number, run: number, step: number, action: number) {
    const dy = sin(t * 4) * 0.8 - abs(sin(step)) * run * 3 + action * 3,
      tilt = 0.14 * run + 0.24 * action;
    legs(step, run, dy, 10 + action * 5);
    save(0, -30 + dy, tilt);
    g.translate(0, 30);
    torso(team, t, run);
    {
      const a = bladeAngle(t),
        prep = fade(0.69, 1.1, 1.19, 1.33, t);
      const x = 13 - 14 * prep + action * 5,
        y = -42 - 27 * prep - 6 * action;
      arm(3, -52, x - 9 * cos(a), y - 9 * sin(a), team);
      sword(x, y, a);
      arm(-8, -50, x, y, team);
    }
    poly('#82939c', [-15, -49, -12, -55, -6, -56, 0, -51, -2, -46, -12, -44], ink, 1.4);
    ln('#ecdfbf', 1.5, -14, -51, -8, -55, -3, -53);
    end();
  }
  // 同一个搭箭点驱动手指、弓弦和箭尾。脱弦后，手指继续后移，弦独立回弹。
  const shaftLength = 53;
  function bowPose(t: number) {
    const release = fireTime(2),
      dt = t - release;
    const open = fade(0.22, 0.93, release + 0.29, 2.27, t),
      load = s(0.34, 1.03, t);
    const lift = fade(0.1, 0.71, release + 0.35, 2.42, t);
    const snap = s(release, release + 0.052, t);
    const spring = dt > 0 ? Math.exp(-17 * dt) * sin(86 * dt) : 0;
    const a = 0.28 - 0.66 * lift + 0.12 * bell(release, release + 0.31, t);
    const x = 18 + 8 * lift + 8 * open + 1.6 * bell(release, release + 0.22, t),
      y = -36 - 22 * lift - 16.5 * open;
    const draw = load * (1 - snap),
      pull = 10 + 30 * draw + 3 * spring;
    const nock = [x - pull * cos(a), y - pull * sin(a)];
    const V = fade(release, release + 0.095, release + 0.34, 2.26, t);
    return {
      x,
      y,
      a,
      draw,
      open,
      spring,
      nock,
      fingers: [
        mix(nock[0], -4 - 11 * V, snap * (1 - s(1.7, 2.47, t))),
        mix(nock[1], -60 - 3 * V, snap * (1 - s(1.7, 2.47, t))),
      ],
      tip: [nock[0] + shaftLength * cos(a), nock[1] + shaftLength * sin(a)],
    };
  }
  function archer(t: number, run: number, step: number) {
    const {
      x,
      y,
      a,
      draw,
      open,
      spring,
      nock,
      tip,
      fingers: [fx, fy],
    } = bowPose(t);
    const settle = bell(fireTime(2), fireTime(2) + 0.3, t);
    const sway = -4 * open - 2 * settle,
      dy = 0.85 * sin(t * 4) + run * 2 - 1.5 * open;
    legs(step, run, dy, 10 + 6 * open);
    save(sway, dy, -0.04 * open);
    box(-17, -67, 9, 34, leather, 2, ink);
    for (let i = 0; i < 3; i++) {
      ln('#453931', 1.4, -15 + i * 3, -55, -21 + i * 3, -75 + i * 2);
      ln(white, 3, -19 + i * 3, -70 + i * 2, -21 + i * 3, -76 + i * 2);
    }
    torso(red, t, run, true);
    end();
    const sx = sway + 7 + open * 2,
      sy = -50 + dy - open * 5;
    const [ex, ey] = joint(sx, sy, x, y, 17.6 - 1.5 * open, 17.6 - 1.5 * open, 1);
    limb(sx, sy, ex, ey, 5.6, red[2], red[1]);
    limb(ex, ey, x, y, 4.7, '#503323', '#c69358');
    ln('#ffe0a4', 1.4, ex + 1, ey - 2, ex + 4, ey - 4);
    save(x, y, a);
    // 满弓时弓梢后掠，上下弓臂受力弯曲，松弦恢复原有弧度。
    const wing = 10 + 9 * draw + 1.3 * spring,
      h = (artId === 'longbow' ? 46 : 39) - 5 * draw;
    for (const dir of [-1, 1]) {
      const path = [0, 0, 1, dir * 10, -2 - 3 * draw, dir * 20, -wing - 1, dir * (h - 4), -wing, dir * h];
      ln(ink, 5, ...path);
      ln('#c18442', 3.1, ...path);
      ln('#ffdb82', 1.25, ...path);
      ln(gold, 3.5, -wing - 1, dir * (h - 3), -wing, dir * h);
    }
    ln(ink, 4, 0, -5, 0, 5);
    end();
    for (const dir of [-1, 1]) {
      const X = x - wing * cos(a) - dir * h * sin(a),
        Y = y - wing * sin(a) + dir * h * cos(a);
      ln('#543d2c', 1.9, X, Y, ...nock);
      ln('#fff5ce', 0.9, X, Y, ...nock);
    }
    if (t < fireTime(2) || t > 2.53) arrow(tip[0], tip[1], a, 1);
    hand(x, y);
    const rearX = sway - 7,
      rearY = -50 + dy;
    const elbowX = mix(-7, -27, open) - 4 * settle,
      elbowY = mix(-35, -56, open) - 3 * settle;
    limb(rearX, rearY, elbowX, elbowY, 6.3, red[2], red[1]);
    limb(elbowX, elbowY, fx, fy, 5.4, '#62432e', '#bc804c');
    hand(fx, fy);
    ln('#e5b46a', 1.6, elbowX + 3, elbowY - 3, elbowX + 5, elbowY + 1);
  }
  // 踏地、腾空、前蹄接地、收腿由同一段冲刺距离驱动，镜头不预先追赶。
  // 侧视横向疾驰。落点依次为远后、近后、远前、近前，最后四蹄腾空。
  const gallopPath = { cycles: 1.94, start: -0.24, windup: 38 };
  // 棋盘上的冲锋距离由两格投影决定。每一步的支撑段按这段真实位移回扫。
  let strideLength = 0,
    chargeX = 0,
    chargeY = 0;
  function riderPosition(t: number) {
    const m = charge(t);
    const retreat = s(attackTimes[1] + 0.18, attackTimes[1] + 0.65, t);
    return {
      x: (chargeX + gallopPath.windup) * m.travel - gallopPath.windup * s(0, 0.27, t) + m.drift,
      y: chargeY * (m.travel - retreat),
    };
  }
  const horseLegs = [
    { front: -1, side: 0, land: 0, plant: -15, catchAt: 0.095, reset: [0.18, 0.35] },
    { front: -1, side: 1, land: 0.17, plant: -9, catchAt: 0.16, reset: [0.365, 0.58] },
    { front: 1, side: 0, land: 0.4, plant: 44, reset: [0, 0.41] },
    { front: 1, side: 1, land: 0.57, plant: 52, reset: [0.11, 0.65] },
  ];
  function charge(t: number) {
    const hit = attackTimes[1],
      u = ramp(0.27, hit, t),
      p = u * u * (1.85 - 0.85 * u);
    const brace = bell(hit, hit + 0.23, t),
      rise = bell(hit + 0.08, hit + 0.58, t);
    return {
      travel: p,
      drift: 10 * brace - chargeX * s(hit + 0.18, hit + 0.65, t),
      phase: p * gallopPath.cycles + gallopPath.start,
      run: fade(0.23, 0.45, hit, hit + 0.18, t),
      crouch: bell(0.01, 0.42, t),
      brace,
      rise,
      thrust: fade(0.18, 0.77, hit + 0.11, hit + 0.74, t),
    };
  }
  // 相位随实际位移推进。支撑期抵消马身位移，离地后依次后蹬、折腿、前探。
  function hoofPose(leg: (typeof horseLegs)[number], t: number, m: ReturnType<typeof charge>) {
    const { front, side, land, plant, reset } = leg;
    const v = m.phase - land,
      u = v - floor(v),
      rest = front * 29 + (side ? 4 : -4);
    const fore = front > 0,
      stance = 0.22;
    let x = plant - strideLength * min(u, stance),
      lift = 0;
    if (u > stance) {
      const swing = ramp(stance, 1, u),
        back = fore ? -3 : -56,
        reach = plant + (fore ? 11 : 8);
      const tuck = fore ? 0.37 : 0.41;
      if (u < tuck) {
        const f = ramp(stance, tuck, u);
        x = mix(x, back, ease(f)) - strideLength * (tuck - stance) * f * (1 - f) ** 2;
      } else if (u < 0.85) {
        x = mix(back, reach, s(tuck, 0.85, u));
      } else {
        const f = ramp(0.85, 1, u);
        x = mix(reach, plant, ease(f)) + strideLength * 0.15 * f * f * (1 - f);
      }
      lift = (fore ? 18 : 15) * sin(PI * swing);
    }
    const age = t - attackTimes[1];
    if (age <= 0) {
      const blend = fore ? s(0.19 + 0.045 * side, 0.4 + 0.04 * side, t) : s(side ? 0.34 : 0.285, 0.45, t);
      const grounded = rest - m.drift - strideLength * gallopPath.cycles * m.travel;
      return { x: mix(grounded, x, blend), lift: lift * blend };
    }
    // 撞盾后后蹄先接住重量，前蹄依次抬起、退步站定。
    const step = ramp(reset[0], reset[1], age);
    if (!fore && leg.catchAt !== undefined) {
      const catchUp = s(0, leg.catchAt, age);
      x = mix(x, rest + 2, catchUp);
      lift *= 1 - catchUp;
    }
    return {
      x: mix(x, rest - chargeX, ease(step)) - m.drift,
      lift: lift * (1 - step) + (fore ? 17 : 9) * sin(PI * step),
    };
  }
  // 从同一份落蹄表反算触地时间和位置，供蹄下扬尘使用。
  let strikes: { time: number; x: number }[] | undefined;
  function hoofContacts() {
    if (strikes) return strikes;
    strikes = [];
    const hit = attackTimes[1];
    for (let lap = 0; lap < charge(hit).phase; lap++)
      for (const leg of horseLegs) {
        const target = lap + leg.land;
        if (target > charge(hit).phase) break;
        let lo = 0.27,
          hi = hit;
        for (let n = 0; n < 24; n++) {
          const mid = (lo + hi) / 2;
          if (charge(mid).phase < target) lo = mid;
          else hi = mid;
        }
        strikes.push({ time: hi, x: leg.plant });
      }
    return strikes;
  }
  function horse(t: number) {
    const motion = charge(t);
    const { phase, run, crouch, brace, rise, thrust } = motion;
    const hair = '#3d2d2b',
      coat =
        artId === 'hussar'
          ? '#c0b5a3'
          : artId === 'royal-cavalry'
            ? '#4a4341'
            : artId === 'elite-cavalry'
              ? '#78432d'
              : '#a95633',
      lit = artId === 'hussar' ? '#fff1ce' : artId === 'royal-cavalry' ? '#8d8076' : '#d48b4e',
      stride = TAU * phase;
    const bob = 5 * crouch + run * (4 * cos(stride - TAU * 0.38) - 2) + 4 * brace - 4 * rise + 0.65 * sin(5 * t);
    const pitch = 0.09 * crouch - run * 0.11 * cos(stride - TAU * 0.06) - 0.195 * rise + 0.095 * brace;
    function mount() {
      save(0, bob - 39, pitch);
      g.translate(0, 39);
    }
    function pair(side: number) {
      for (const leg of horseLegs) {
        if (leg.side !== side) continue;
        const { front } = leg,
          { x: foot, lift } = hoofPose(leg, t, motion);
        const x = front * 26 * cos(pitch),
          y = -39 + bob + front * 26 * sin(pitch);
        const v = phase - leg.land;
        const support = min(0.22, v - floor(v)) * (1 - s(0.22, 0.36, v - floor(v)));
        const fy = -5 - lift - ((support * chargeY) / gallopPath.cycles) * run,
          fold = lift / 18,
          dx = foot - x;
        const c = side ? coat : '#61352a',
          h = side ? lit : '#975236';
        // 肘和膝反向折叠，前腕向前收，后腿跗关节向后打开。
        const ex = x - front * 7 + 0.3 * dx,
          ey = y + 11 - 3 * fold;
        const ankle = foot - front * fold * 4 - 1;
        const jx = mix(ex, ankle, 0.49) + front * (4 + 9 * fold);
        const jy = mix(ey, fy - 6, 0.48) - fold * 5;
        limb(x, y, ex, ey, front > 0 ? 8 : 10, c, h);
        limb(ex, ey, jx, jy, 5.9, c, h);
        limb(jx, jy, ankle, fy - 6, 4.1, hair, c);
        limb(ankle, fy - 6, foot, fy + 1, 3.5, hair, side ? '#e1ad6e' : '#ad7451');
        save(foot, fy, fold * (front > 0 ? 0.48 : 0.74));
        poly(hair, [-3, 0, 2, 0, 6, 5, -3, 5], ink, 1.1);
        end();
      }
    }
    pair(0);
    mount();
    const tail = -13 + 5 * sin(t * 6) + run * (20 + 4 * sin(stride)),
      tr = -44 - run * 23;
    poly(
      hair,
      [-28, -49, -47, -45, tr - 7, -27 - tail, tr + 4, -29 - tail, tr, -23 - tail, -40, -30, -30, -38],
      ink,
    );
    ln('#75422c', 1.7, -34, -46, -45, -40, tr, -29 - tail);
    oval(-3, -39, 39, 17, coat, ink, 1.8);
    circ(-27, -39, 16, coat);
    oval(24, -40, 15, 17, coat);
    poly(lit, [-40, -43, -35, -51, -20, -54, 18, -52, 29, -55, 21, -48, -28, -45]);
    end();
    pair(1);
    mount();
    save(24, -39, -0.08 + 0.265 * run + 0.115 * run * sin(stride - 0.86) - 0.1 * rise);
    poly(
      coat,
      [-11, -5, 5, -29, 16, -39, 30, -38, 31, -27, 43, -14, 40, -7, 33, -7, 17, -17, 13, 1, 4, 12],
      ink,
      1.6,
    );
    poly(hair, [-13, -6, -13, -22, -9, -19, -2, -36, 3, -32, 13, -44, 22, -41, 16, -33, 8, -28, 0, -12]);
    poly(lit, [6, -20, 17, -36, 24, -36, 26, -31, 16, -24, 11, -7]);
    poly(coat, [18, -35, 15, -49, 24, -38], ink, 1.3);
    poly('#f3d1a4', [25, -36, 30, -33, 33, -25, 43, -14, 40, -10, 36, -13], ink);
    circ(26, -28, 2.4, ink);
    circ(27, -29, 0.85, white);
    ln(hair, 3, 22, -39, 21, -20, 38, -9, 42, -16);
    ln(gold, 2, 32, -10, 40, -19);
    ln('#502f23', 1.6, 36, -10, 8, 0, -16, -16);
    end();
    poly(red[2], [-28, -50, 10, -51, 11, -32, -13, -23, -30, -30], ink, 1.8);
    poly(red[1], [-26, -47, 7, -47, 6, -33, -12, -28, -27, -32], gold, 1.4);
    ln(white, 2, -18, -36, -13, -32, -8, -36);

    const lean = 0.06 + 0.36 * thrust + 0.07 * run * sin(stride - 1.3) - 0.33 * brace - 0.22 * rise;
    save(-6, -50 - run * (3 + 2 * cos(stride - 0.8)), lean, 0.88);
    g.translate(0, 31);
    torso(red, t, run);
    limb(-3, -31, 13, -21, 7, steel, '#d6dccc');
    limb(13, -21, 4, -5, 5, '#394451', steel);
    ln(ink, 6, 4, -4, 10, -3);
    // 右手前递，枪杆在落点前压平，收枪过程跟随身体后仰。
    const drive = fade(0.75, 1.025, 1.075, 1.32, t);
    const gripX = 13 + drive * 12 - 5 * brace,
      gripY = -41 + 5 * drive;
    arm(0, -52, gripX, gripY, red);
    const aim =
      -0.61 + (0.61 + aimAngle) * thrust - 0.08 * run * (1 - drive) + 0.04 * sin(stride) * run - 0.1 * rise;
    save(gripX, gripY, aim - lean - pitch);
    ln(ink, 5, -42, 0, 91, 0);
    ln('#d6a258', 3, -42, 0, 91, 0);
    poly('#dadeca', [87, -5, 111, 0, 88, 5, 83, 0], ink, 1.4);
    poly('#758b9e', [86, 0, 109, 0, 88, 4]);
    poly(red[1], [84, -1, 83, 9, 55, 14 + 3 * sin(t * 16), 64, 8, 51, 7, 70, 3], red[3]);
    end();
    shield(-7, -40, red);
    end();
    end();
  }
  function arrow(x: number, y: number, a: number, sz: number) {
    save(x, y, a, (sz * shaftLength) / 45, sz);
    ln('#382d23', 2, -45, 0, 0, 0);
    ln('#fbe4aa', 0.7, -43, -1, -3, -1);
    poly('#d4ddda', [-9, -4, 2, 0, -9, 4, -6, 0], ink);
    poly('#f5e7b6', [-44, -4, -34, 0, -44, 4, -47, 0], ink);
    end();
  }
  function wheel(x: number, y: number, r: number, a: number, wood = false) {
    save(x, y, a);
    circ(0, 0, r, wood ? '#442e25' : '#19262c', ink, 1.5);
    circ(0, 0, r * 0.84, wood ? '#c68544' : '#6a7767');
    circ(0, 0, r * 0.68, wood ? '#503a26' : '#33413f');
    for (let n = 0; n < 8; n++) {
      g.rotate(PI / 4);
      ln(wood ? '#d69c51' : '#8d9889', wood ? 3 : 1.5, 0, 0, r * 0.8, 0);
    }
    circ(0, 0, r * 0.3, wood ? gold : '#718478', ink);
    circ(0, 0, r * 0.12, '#d6cfb7');
    end();
  }
  function cannon(kick: number, roll: number) {
    wheel(16, -22, 20, roll, true);
    poly('#7f492d', [-56, -8, -25, -24, 17, -31, 24, -19, -49, -1], ink, 2);
    ln('#e0ae63', 3, -53, -8, -6, -27, 21, -28);
    box(-52, -10, 14, 9, '#536265', 1, ink);
    save(-1, -34, -0.55 - 0.1 * kick);
    g.translate(-kick * 11, 0);
    box(-26, -11, 68, 22, grad(0, -11, 0, 11, '#65717a', '#99aaa8', '#44535c', '#1e2930', '#3c4647'), 8, ink, 1.8);
    circ(-27, 0, 4, gold, ink);
    for (const x of [-20, -11, 15, 32]) {
      box(x, -12, 5, 24, grad(0, -12, 0, 12, '#ffdc81', '#b4863d', '#514126'), 1.5, ink, 1);
    }
    box(38, -12, 10, 24, grad(0, -12, 0, 12, '#d9cca1', '#687575', '#313d45', '#172732'), 2, ink, 1.5);
    oval(47, 0, 3.5, 11, '#141b24', '#c5ae80', 1.4);
    end();
    wheel(-6, -22, 22, roll, true);
    save(-36, -16);
    ln('#442618', 3, 2, 9, 2, -23);
    poly(red[1], [2, -22, -24, -24, -17, -16, -24, -9, 2, -11], ink);
    ln(gold, 2, -18, -22, 2, -20);
    end();
  }
  const olive = '#596959',
    oliveLt = '#98a17c',
    oliveDk = '#374840';
  function hull(x: number, y: number, w: number, h: number, c = olive, light = oliveLt) {
    poly(light, [x, y, x + 9, y - 7, x + w + 9, y - 7, x + w, y], ink, 1.5);
    poly(oliveDk, [x + w, y, x + w + 9, y - 7, x + w + 9, y + h - 6, x + w, y + h], ink, 1.5);
    box(x, y, w, h, c, 1, ink, 1.5);
    ln('#ced096', 1, x + 2, y + 1, x + w - 1, y + 1);
  }
  function stripe(x: number, y: number, w: number, h: number) {
    box(x, y, w, h, red[1]);
    box(x, y + 1, w, 1.5, red[0]);
    box(x + w * 0.4, y, 2.6, h, white);
  }
  // 在炮座上建立刚体坐标系。炮管、炮盾、舱盖和天线共用同一转角。
  function bearing(t: number) {
    const slew = s(0.24, 1.14, t),
      settle = 0.034 * bell(1.04, 1.25, t);
    const rest = -0.49;
    return mix(rest, aimAngle, slew * (1 - s(2.04, 2.95, t))) + settle;
  }
  function turret(t: number, kick: number) {
    const yaw = bearing(t);
    const xy = (x: number, y: number, h = 0) => [x * cos(yaw) - y * sin(yaw), x * sin(yaw) + y * cos(yaw) - h];
    const p = (pairs: number[][], h: number) => pairs.map(([x, y]) => xy(x, y, h));
    const rim = [
      [-27, -10],
      [-21, -15],
      [14, -15],
      [24, -9],
      [24, 9],
      [12, 15],
      [-21, 15],
      [-27, 10],
    ];
    const lid = rim.map(([x, y]) => [x * 0.9, y * 0.84]);
    const low = p(rim, -6),
      high = p(lid, 9);
    save(-4, -49);
    oval(0, 9, 25, 9, '#253637', ink, 1.7);
    oval(0, 6, 23, 8, '#7d8664', ink, 1.3);
    const [rx, ry] = xy(-19, -6, 7);
    ln(ink, 1.6, rx, ry, rx - 4 - 3 * kick, ry - 27);
    circ(rx - 4 - 3 * kick, ry - 27, 1.75, red[0]);
    // 炮轴长度固定；只在发射后沿滑轨退入炮盾。
    save(0, 0, yaw);
    g.translate(-kick * 8, 0);
    box(12, -4, 69, 8, grad(0, -4, 0, 4, '#bcc4aa', '#60725e', '#304441'), 1, ink, 1.7);
    box(69, -6, 13, 12, oliveDk, 2, ink, 1.5);
    ln(oliveLt, 2, 71, -4, 80, -4);
    box(78, -3, 3, 6, ink);
    for (const x of [34, 38, 63]) ln(ink, 1.2, x, -4, x, 4);
    end();
    for (let i = 0; i < rim.length; i++) {
      const j = (i + 1) % rim.length;
      if (low[i][0] <= low[j][0]) continue;
      poly(
        i === 5 ? '#4f6452' : i === 3 ? '#394735' : '#384d45',
        [...low[i], ...low[j], ...high[j], ...high[i]],
        ink,
        1.5,
      );
    }
    poly(oliveLt, high.flat(), ink, 1.65);
    save(0, -9, yaw);
    poly('#738568', [-23, -7, -17, -11, 10, -11, 18, -6, 16, 7, 10, 11, -17, 11, -23, 7]);
    ln('#c6c999', 1.2, -23, -7, -17, -11, 11, -11, 18, -6);
    box(-21, -10, 11, 20, red[1], 1);
    box(-17, -10, 3, 20, white);
    box(-8, -9, 16, 16, oliveDk, 3, ink, 1.2);
    circ(0, -2, 6.6, '#8a9675', ink, 1);
    ln('#d2cd98', 1.2, -4, -5, 1, -7);
    ln(ink, 1.5, -2, 0, 2, 0);
    box(10, -7, 4, 11, ink, 1);
    box(11, -5, 2, 6, '#98dfd8');
    for (let i = 0; i < 4; i++) ln('#354740', 1.5, -8 + i * 4, 8, -9 + i * 4, 10);
    end();
    save(0, 0, yaw);
    poly('#506454', [16, -11, 24, -9, 31, -6, 31, 6, 22, 9, 16, 7], ink, 1.5);
    poly('#a7af85', [17, -10, 23, -8, 30, -5, 23, -3, 16, -5]);
    ln(ink, 1.25, 24, -8, 24, 7);
    end();
    end();
  }
  function tank(t: number, kick: number, roll: number) {
    box(-52, -25, 107, 24, '#212e30', 12, ink, 2);
    for (let j = -4; j <= 4; j++) wheel(j * 10.6, -11, 8.5, roll);
    for (let j = 0; j < 19; j++) {
      let x = -46 + ((j * 5 + roll * 5) % 94);
      ln('#8f947f', 2.4, x, -2, x + 2, -2);
    }
    save(-kick * 6, kick * 3);
    hull(-51, -32, 92, 13);
    if (artId === 'cnt_mbt') for (let i = 0; i < 5; i++) box(-49 + i * 18, -34, 16, 9, '#b0a889', 1, ink);
    poly('#83916e', [41, -32, 49, -39, 61, -28, 50, -19], ink, 1.7);
    for (let k = 0; k < 5; k++) box(-50 + 18 * k, -28, 17, 12, k % 2 ? olive : '#74805f', 1, ink, 1);
    for (let k = 0; k < 4; k++) ln(ink, 1.4, -43 + k * 4, -29, -42 + k * 4, -23);
    stripe(7, -27, 8, 10);
    circ(51, -30, 3.4, '#ffe7a1', ink);
    turret(t, kick);
    end();
  }
  function missile(x: number, y: number, a: number, z = 1) {
    save(x, y, a, z);
    poly(steel, [-35, 0, -40, -9, -24, -4, -24, 4, -40, 9], ink);
    box(-36, -4, 27, 8, '#f9f1cd', 1, ink, 1.4);
    box(-24, -4, 5, 8, red[1]);
    poly('#dd5540', [-10, -4, 2, 0, -10, 4], ink);
    ln(white, 1, -8, -3, -3, -1);
    end();
  }
  function rack(t: number) {
    return -0.14 - 0.83 * s(0.32, 1.12, t) + 0.83 * s(2.94, 4.1, t);
  }
  function launcher(t: number, kick: number, roll: number) {
    hull(-66, -24, 120, 13, oliveDk);
    for (const x of [-52, -29, -5, 37]) wheel(x, -11, 11, roll);
    save(0, kick * 2);
    hull(18, -49, 34, 24);
    poly('#293e49', [23, -46, 50, -46, 50, -34, 23, -34], ink);
    ln('#91b9b2', 2, 25, -44, 45, -44);
    ln('#647d7f', 3, 32, -43, 27, -36);
    ln(oliveLt, 3, 36, -47, 36, -34);
    hull(42, -32, 17, 14);
    if (artId === 'cnt_sam') {
      ln(ink, 4, 34, -49, 34, -62);
      oval(34, -64, 14, 5, oliveLt, ink, 2);
    }
    stripe(22, -31, 15, 6);
    box(55, -27, 7, 4, '#ffe590');
    box(-43, -35, 37, 13, olive, 2, ink);
    ln(ink, 6, -5, -31, -15, -54 + 19 * cos(rack(t)));
    save(-33, -32, rack(t));
    for (let j = 0; j < 2; j++) {
      save(j ? -4 : 3, j ? 1 : -14);
      if (t < 1.18 + j * 0.32 || t > 3.6) missile(t < 3.6 ? 66 : 47 + 19 * s(3.6, 4.1, t), 0, 0, 1.3);
      box(-16, -7, 65, 14, grad(0, -7, 0, 7, '#acb891', '#657863', '#3d5148'), 2, ink, 1.7);
      for (const x of [-12, 4, 26, 41]) box(x, -7, 3, 14, '#283938');
      stripe(13, -6, 9, 12);
      oval(49, 0, 2.7, 6, '#152d32', steel);
      end();
    }
    end();
    end();
  }
  function actor(id: number, t: number, walk: number, step: number, kick: number) {
    const wind = fade(0.75, 1.24, 1.5, 1.94, t);
    if (id === 0) swordsman(red, t, walk, step, wind);
    if (id === 1) horse(t);
    if (id === 2) archer(t, walk, step);
    if (id === 3) cannon(kick, kick * 0.18);
    if (id === 4) tank(t, kick, kick * 0.16);
    if (id === 5) launcher(t, kick, kick * 0.16);
  }
  function marks(id: number) {
    const hit = attackTimes[id];
    return id === 5 ? [hit, hit + 0.32] : [hit];
  }
  function fireTime(id: number) {
    return [1.16, 0.93, 1.28, 1.13, 1.43, 1.18][id];
  }
  function shadow(x: number, y: number, width: number) {
    oval(x + width * 0.25, y, width * 1.26, width * 0.28, '#0d222735');
    oval(x, y, width, width * 0.22, '#192c3555');
    oval(x, y, width * 0.79, width * 0.135, '#12212666');
  }
  function dust(x: number, y: number, t: number, n = 14, size = 1, k = 11) {
    if (t < 0 || t > 1) return;
    save(x, y, 0, size);
    for (let i = 0; i < n; i++) {
      const p = t - rnd(k + i) * 0.22;
      if (p <= 0) continue;
      const v = 0.8 + rnd(i * 7 + k),
        f = 1 - p;
      g.globalAlpha = clamp(0.58 * f * f * min(1, p * 19));
      const X = (rnd(i * 55 + k) - 0.5) * 118 * (1 - f * f),
        Y = -p * 42 * v;
      circ(X, Y, 4 + 15 * p * v, i % 2 ? '#eed5a4' : '#bba37e');
    }
    end();
  }
  function flare(x: number, y: number, a: number, t: number, z: number) {
    if (t < 0 || t > 0.25) return;
    save(x, y, a, z);
    g.globalAlpha = (1 - t / 0.25) ** 2;
    g.globalCompositeOperation = 'lighter';
    glow(8, 0, 45, '#ffad3888');
    for (let i = 0; i < 2; i++) {
      save(0, 0, 0, i ? 0.58 : 1);
      poly(
        i ? '#fffce0' : '#ffa526',
        [0, -5, 19, -8, 38, -23, 30, -6, 78, 0, 28, 8, 45, 21, 17, 11, 0, 6, -8, 14, -3, 0, -6, -15],
      );
      end();
    }
    end();
  }
  function burst(x: number, y: number, p: number, k: number, big: boolean) {
    if (p < 0 || p > 1.68) return;
    const radius = big ? [0, 0, 0, 1.02, 0.92, 1.23][idx] : 0.62;
    save(x, y, 0, radius);
    if (big) {
      // 地表冲击波、翻滚的烟球、短寿命火核。
      g.globalAlpha = (1 - s(0.02, 0.5, p)) * 0.83;
      oval(
        0,
        23,
        122 * out(ramp(0, 0.52, p)),
        43 * out(ramp(0, 0.52, p)),
        null,
        '#ffecc4',
        4 * (1 - s(0.04, 0.5, p)),
      );
      g.globalAlpha = 1;
      for (let j = 0; j < 21; j++) {
        const a = TAU * rnd(j + k),
          d = 14 + 44 * rnd(j * 7 + 4),
          u = p - 0.06 * rnd(j + 3);
        if (u <= 0) continue;
        const f = out(min(1, u * 2)),
          X = cos(a) * d * f + u * 16,
          Y = sin(a) * d * 0.7 * f - u * (36 + 35 * rnd(k + j * 6));
        const r = (9 + 17 * rnd(j * 88 + k)) * (f + u * 0.5);
        g.globalAlpha = fade(0, 0.07, 0.36, 1.48, u) * 0.86;
        circ(X, Y, r, j % 3 === 0 ? '#423e3b' : j % 3 === 1 ? '#716251' : '#a8977c');
        circ(X - r * 0.2, Y - r * 0.29, r * 0.72, j % 2 ? '#b7ae9e60' : '#e6d2ad51');
      }
      g.globalAlpha = 1 - s(0.13, 0.72, p);
      glow(0, 0, 96, '#ff8c14ce');
      for (let j = 0; j < 14; j++) {
        const a = TAU * rnd(k + j),
          f = out(min(1, p * 3)),
          d = 43 * f * rnd(j * 8);
        const X = cos(a) * d,
          Y = sin(a) * d - p * 50;
        const r = (10 + 15 * rnd(14 + j)) * (1 + 0.23 * f) * (1 - s(0.12, 0.6, p));
        circ(X, Y, r, '#ef5b1b');
        circ(X, Y + 3, r * 0.84, '#ffb41e');
        circ(X, Y + 5, r * 0.58, '#ffef88');
      }
    }
    g.globalAlpha = 1 - s(0, 0.23, p);
    g.globalCompositeOperation = 'lighter';
    glow(0, 0, 85, '#ffdd75');
    for (let i = 0; i < 11; i++) {
      save(0, 0, i * 2.4);
      poly(i % 3 ? '#ffd04a' : '#fff0ce', [3, -6, 33 + rnd(i + k) * 64, 0, 4, 6]);
      end();
    }
    g.globalCompositeOperation = 'source-over';
    for (let i = 0; i < (big ? 58 : 26); i++) {
      const a = rnd(i * 37 + k) * TAU,
        vel = 84 + rnd(i + 81) * 224,
        u = p - rnd(i * 11 + k) * 0.066;
      if (u < 0 || u > 0.8) continue;
      const vx = cos(a) * vel,
        vy = sin(a) * vel - 86;
      const X = vx * u,
        Y = vy * u + 369 * u * u;
      if (Y > 43) continue;
      g.globalAlpha = 1 - s(0.26, 0.81, u);
      if (big && i % 4 === 0) {
        save(X, Y, u * 11 + i);
        poly('#3d413b', [-4, -3, 4, -1, 4, 2, -5, 4]);
        end();
      } else {
        ln('#e57a26', 3, X, Y, X - vx * 0.062, Y - (vy + 738 * u) * 0.062);
        ln('#fff6b1', 1.7, X, Y, X - vx * 0.039, Y - (vy + 738 * u) * 0.039);
      }
    }
    end();
  }
  function arc(x: number, y: number, t: number) {
    if (t < 1.12 || t > 1.57) return;
    save(x, y);
    g.globalAlpha = 1 - s(1.31, 1.57, t);
    const f = s(1.12, 1.4, t),
      a = -2.42 + 3.36 * f;
    for (let k = 0; k < 3; k++) {
      const p: number[] = [],
        r = [89, 85, 70][k];
      for (let i = 0; i <= 30; i++) {
        let q = i / 30,
          b = a - q * min(2.8, 3.4 * f);
        p.push(cos(b) * r, sin(b) * r);
      }
      for (let i = 30; i >= 0; i--) {
        const q = i / 30,
          b = a - q * min(2.8, 3.4 * f),
          v = r - (1 - q) * (k === 0 ? 3 : 18);
        p.push(cos(b) * v, sin(b) * v);
      }
      poly(['#fff9bb', '#fff6c7e0', '#ffab414f'][k], p);
    }
    end();
  }
  function shot(id: number, a: { x: number; y: number }, b: { x: number; y: number }, u: number, z: number) {
    const rise = [0, 0, 38, 91, 4, 92][id] * z;
    const dx = b.x - a.x,
      dy = b.y - a.y;
    const Y = (v: number) => a.y + dy * v - 4 * rise * v * (1 - v);
    const pos = (v: number): number[] => [a.x + dx * v, Y(v)],
      ang = atan2(dy + 4 * rise * (2 * u - 1), dx);
    // 轨迹结束后尾迹还会向前推进，不再与武器相连。
    const len = id === 5 ? 0.48 : id === 4 ? 0.76 : 0.34;
    {
      for (let i = 0; i < 32; i++) {
        const v = u - (i * len) / 32;
        if (v < 0 || v > 1) continue;
        const q = 1 - i / 32;
        const [x, y] = pos(v);
        save();
        g.globalAlpha = q * (id === 5 ? 0.5 : 0.76);
        if (id === 5 || id === 3) {
          circ(x, y - 2 * rnd(i + 26), z * (3 + (1 - q) * 9), id === 5 ? '#f4f0de' : '#63564884');
          if (id === 5 && i < 9) glow(x, y, 12 * z, '#ff902b');
        }
        ln(
          id === 2 ? '#fff7d0' : id === 3 ? '#ffbe52' : i < 7 ? '#fff9cf' : '#ffbf58',
          q * z * (id === 4 ? 6 : 2.5),
          x,
          y,
          ...pos(max(0, v - len / 31)),
        );
        end();
      }
    }
    if (u < 0 || u >= 1) return;
    const [x, y] = pos(u);
    save(x, y, ang, z);
    if (id === 2) arrow(0, 0, 0, 1);
    if (id === 3) {
      circ(0, 0, 6, '#363538', '#edaa4e', 1.5);
      circ(-2, -2, 1.8, '#f3c385');
    }
    if (id === 4) {
      glow(0, 0, 14, '#ffb429');
      ln('#fffddd', 3, -22, 0, 0, 0);
    }
    if (id === 5) {
      {
        poly('#ff9d28', [-31, -5, -66 - 10 * sin(u * 150), 0, -30, 5]);
        poly('#ffffca', [-31, -3, -57, 0, -30, 3]);
      }
      missile(0, 0, 0, 1);
    }
    end();
  }

  // 局部坐标始终朝右。以真实棋盘投影计算炮塔偏角、出手距离和终点，
  // 弹道及命中只读时钟，不向对局写回任何数值。
  return function paint(opts: AngledUnitPaintOpts, pal: TeamClothPalette, kind: number) {
    artId = opts.typeId;
    idx = kind;
    red = [pal.lit, pal.mid, pal.shade, ink];
    const frame = opts.combat;
    const { scale, hit } = models[idx];
    g.lineJoin = g.lineCap = 'round';
    if (!frame) {
      // 与攻击第 0 帧使用完全相同的骨架、配色和缩放，不启动动画循环。
      aimAngle = chargeX = chargeY = 0;
      strideLength = gallopPath.windup / gallopPath.cycles;
      g.scale(opts.facing * scale, scale);
      actor(idx, 0, 0, 0, 0);
      return;
    }
    const { motion: m, elapsed, target, defeated } = frame;
    const t = elapsed / m.msPerSecond,
      fire = fireTime(idx);
    const melee = idx < 2,
      big = idx >= 3,
      horseman = idx === 1;
    const dir = abs(target.x - opts.x) < 0.01 ? opts.facing : target.x < opts.x ? -1 : 1;
    const z = opts.scale * scale;
    const tx = abs(target.x - opts.x) / z,
      ty = (target.y - opts.y - 11 * target.scale) / z;
    const d = hypot(tx, ty + 43);
    const reach = melee ? clamp(1 - (horseman ? 99 : 59) / max(1, d), 0.18, 0.68) : 0;
    chargeX = tx * reach;
    chargeY = (ty + 43) * reach;
    strideLength = (chargeX + gallopPath.windup) / gallopPath.cycles;
    const lunge = s(0.47, 1.23, t) * (1 - s(hit + 0.13, hit + 0.88, t));
    const { x: ax, y: ay } = horseman ? riderPosition(t) : { x: chargeX * lunge, y: chargeY * lunge };
    aimAngle = atan2(ty - ay + (horseman ? 69 : 49), max(6, tx - ax + (horseman ? -32 : 4)));
    const walk = horseman
      ? charge(t).run
      : melee
        ? fade(0.21, 0.53, 1.21, 1.43, t) + 0.56 * bell(1.44, 2.18, t)
        : 0;
    let kick = 0;
    for (const mark of marks(idx)) {
      kick += fade(0, 0.046, 0.064, 0.38, t - fire - (mark - hit));
    }
    save(0, 0, 0, dir * scale, scale);
    if (horseman)
      for (const { time, x } of hoofContacts()) {
        const q = t - time;
        if (q < 0 || q > 0.45) continue;
        const foot = riderPosition(time);
        dust(foot.x + x, foot.y, q * 2, 5, 0.65, round(time * 100));
      }
    if (!defeated || t < hit) {
      save(ax, ay);
      if (melee && walk > 0) shadow(0, 0, horseman ? 52 : 26);
      actor(idx, t, walk, t * 17, kick);
      if (idx === 0) arc(7, -43, t);
      if (horseman && walk > 0.1) {
        g.globalAlpha = walk * ramp(0.31, 0.88, t);
        for (let i = 0; i < 6; i++) ln('#fff0b8bc', 1.6, -43, -18 - i * 7, -76 - rnd(i) * 35, -15 - i * 7);
      }
      end();
    }
    for (const [j, mark] of marks(idx).entries()) {
      const age = t - mark,
        dt = age + hit - fire;
      const b = { x: tx + (j ? 9 : 0), y: ty };
      if (!melee && dt >= 0) {
        const f = rack(fire + j * 0.32),
          off = j ? 1 : -14;
        const tip = bowPose(fire).tip;
        const a =
          idx === 2
            ? { x: tip[0], y: tip[1] }
            : idx === 3
              ? { x: 40, y: -59 }
              : idx === 4
                ? { x: 82 * cos(aimAngle) - 4, y: 82 * sin(aimAngle) - 49 }
                : {
                    x: -33 + (j ? 62 : 69) * cos(f) - off * sin(f),
                    y: -32 + (j ? 62 : 69) * sin(f) + off * cos(f),
                  };
        const u = dt / (hit - fire);
        if (u <= 1.8) shot(idx, a, b, u, 1);
        if (big) {
          flare(a.x, a.y, idx === 5 ? f + PI : idx === 4 ? aimAngle : -0.55, dt, idx === 5 ? 0.55 : 1);
          dust(a.x, a.y, dt, 12, 0.55);
          dust(0, 0, dt, 9, 0.7);
        }
      }
      if (age >= 0) {
        save(b.x, b.y, 0, 0.72);
        burst(0, 0, age * 1.32, j * 31 + 8, big);
        dust(0, 37, age * 1.38, 13, big ? 1.1 : 0.74);
        end();
      }
    }
    end();
  };
}
