// 战斗层只计算关节、位移和特效。人物、武器和车辆始终由原时代画笔绘制。
import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';
import type { CombatMotion } from './combat-motion.ts';

import { bronzeMoves } from './combat-bronze.ts';
import { ironMoves } from './combat-iron.ts';
import { jointAction, type JointPose, type Missile } from './combat-joints.ts';

import { aimMusket, powderMoves } from './combat-powder.ts';
import { steamMoves, steamAim, spray } from './combat-steam.ts';
import { modernMoves, squadAim } from './combat-modern.ts';
import { infoMoves } from './combat-info.ts';
import { fantasyMoves } from './combat-fantasy.ts';
import { navalMoves } from './combat-naval.ts';
import { airMoves } from './combat-air.ts';
import { spaceMoves } from './combat-space.ts';
import { cultivationMoves } from './combat-cultivation.ts';
import {
  armorE7Moves,
  armorE8Moves,
  armorWeaponMoves,
  cityWorksMoves,
  containmentMoves,
  darkTurmoilMoves,
  godsMoves,
} from './combat-expansions-extra.ts';
const jointMoves = [
  ...bronzeMoves,
  ...ironMoves,
  ...powderMoves,
  ...steamMoves,
  ...modernMoves,
  ...infoMoves,
  ...fantasyMoves,
  ...navalMoves,
  ...airMoves,
  ...spaceMoves,
  ...cultivationMoves,
  ...cityWorksMoves,
  ...containmentMoves,
  ...darkTurmoilMoves,
  ...godsMoves,
  ...armorE7Moves,
  ...armorE8Moves,
  ...armorWeaponMoves,
];
const byJointId = new Map(jointMoves.map((m) => [m.id, m]));
const fixedStructures = new Set([
  'mill',
  'tower',
  'anc_watchtower',
  'camp',
  'watermill',
  'keep',
  'camp2',
  'med_donjon',
  'battery',
  'gp_bastion',
  'factory',
  'camp3',
  'fortress',
  'camp4',
  'arsenal',
  'ind_steelworks',
  'ind_pillbox',
  'ind_wire',
  'bunker',
  'mod_mgbunker',
  'industrialpark',
  'camp5',
  'ct_pillbox',
  'ct_industrial',
  'camp6',
  'cnt_bunker',
  'cnt_hq',
  'goblin-warcamp',
  'station-cannon',
  'moon_mass_driver',
  'cultivation-spirit-field',
  'cultivation-spirit-mine',
  'cultivation-spirit-tower',
  'quarry',
  'reality-anchor',
  'death-gate-door',
  'death-gate-spawn',
  'slumber-site',
  'black-cocoon',
  'funerary-urn',
  'imperial-stele',
  'gate-statue',
  'gate-temple',
  'gate-invoke',
  'gate-send',
  'gate-treasury',
  'gate-ascend',
]);

type Projectile = Exclude<Missile, 'gas' | 'flame'>;
type EnergyBeamMissile = 'railgun' | 'laser' | 'plasma' | 'emp' | 'fusionpulse';
const energyMissiles = new Set<Missile>(['railgun', 'laser', 'plasma', 'emp', 'fusionpulse']);
const missileRise: Record<Exclude<Projectile, 'round' | 'ball' | 'torpedo' | 'qi' | EnergyBeamMissile>, number> = {
  arrow: 24,
  bolt: 4,
  ballista: 4,
  stone: 42,
  javelin: 15,
  boulder: 61,
  shell: 95,
  grenade: 66,
  rocket: 66,
  axe: 38,
  bomb: 14,
  micromissile: 56,
  cryomissile: 50,
};
const explosiveMissiles = new Set<Missile>(['ball', 'shell', 'rocket', 'grenade', 'torpedo', 'bomb', 'micromissile']);

const models = [
  { id: 'anc_bronzesword', hit: 1.3, end: 2.34, scale: 0.3, fire: 1.16, interval: 0 },
  { id: 'knight', hit: 1.04, end: 1.96, scale: 0.218, fire: 0.93, interval: 0 },
  { id: 'archer', hit: 1.79, end: 2.68, scale: 0.29, fire: 1.28, interval: 0.14 },
  { id: 'gp_siegecannon', hit: 1.58, end: 3.44, scale: 0.31, fire: 1.13, interval: 0 },
  { id: 'tank', hit: 1.66, end: 2.97, scale: 0.238, fire: 1.43, interval: 0 },
  { id: 'cnt_mlrs', hit: 2.51, end: 4.15, scale: 0.239, fire: 1.18, interval: 0.32 },
  ...jointMoves,
].map((model, kind) => ({ ...model, kind }));
const byArt = new Map(models.map((model) => [model.id, model]));
export const combatModel = (id: string) => byArt.get(id);
const attackTimes = models.map((model) => model.hit);

export interface CombatFrame {
  motion: CombatMotion;
  elapsed: number;
  target: { x: number; y: number; scale: number };
  defeated: boolean;
}

export interface CombatPose {
  joints?: JointPose;
  side?: number;
  bore?: number;
  rifles?: { turn: number; kick: number }[];
  turn?: number;
  kick?: number;
  fired?: number;
  brace?: number;
  drive?: number;
  step?: number;
  glint?: number;
  horse?: { run: number; bob: number; pitch: number; feet: { x: number; y: number; lift: number }[] };
  bows?: { pull: number; release: number; empty: boolean }[];
}
type BodyPainter = (ctx: CanvasRenderingContext2D, pal: TeamClothPalette, opts: AngledUnitPaintOpts) => void;
const brushes = new WeakMap<CanvasRenderingContext2D, ReturnType<typeof createCombatPainter>>();
export function paintCombatModel(
  ctx: CanvasRenderingContext2D,
  opts: AngledUnitPaintOpts,
  pal: TeamClothPalette,
  kind: number,
  draw: BodyPainter,
) {
  let paint = brushes.get(ctx);
  if (!paint) {
    paint = createCombatPainter(ctx);
    brushes.set(ctx, paint);
  }
  paint(opts, pal, kind, draw);
}

function createCombatPainter(g: CanvasRenderingContext2D) {
  let band = '',
    idx = 0;
  const { PI, cos, sin, abs, min, max, atan2, hypot, round, floor } = Math,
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
    white = '#fff6cd';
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

  function glow(x: number, y: number, r: number, c: string) {
    const a = g.createRadialGradient(x, y, 0, x, y, r);
    a.addColorStop(0, c);
    a.addColorStop(1, c.slice(0, 7) + '00');
    circ(x, y, r, a);
  }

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
        back = fore ? 4 : -56,
        reach = plant + (fore ? 11 : 1);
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

  function arrow(x: number, y: number, a: number, sz: number) {
    save(x, y, a, sz, sz);
    ln('#382d23', 2, -45, 0, 0, 0);
    ln('#fbe4aa', 0.7, -43, -1, -3, -1);
    poly('#dabc7f', [-9, -3, 2, 0, -9, 3, -6, 0], ink);
    poly('#f5e7b6', [-44, -4, -34, 0, -44, 4, -47, 0], ink);
    end();
  }

  function drawMissile(x: number, y: number, a: number, z = 1) {
    save(x, y, a, z);
    poly(steel, [-35, 0, -40, -9, -24, -4, -24, 4, -40, 9], ink);
    box(-36, -4, 27, 8, '#f9f1cd', 1, ink, 1.4);
    box(-24, -4, 5, 8, band);
    poly('#dd5540', [-10, -4, 2, 0, -10, 4], ink);
    ln(white, 1, -8, -3, -3, -1);
    end();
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
      oval(0, 23, 122 * out(ramp(0, 0.52, p)), 43 * out(ramp(0, 0.52, p)), null, '#ffecc4', 4 * (1 - s(0.04, 0.5, p)));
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

  function powderSmoke(x: number, y: number, t: number, size: number, seed: number) {
    if (t < 0 || t > 0.86) return;
    save(x, y);
    for (let i = 0; i < 9; i++) {
      const p = (t - i * 0.009) / 0.77;
      if (p <= 0 || p >= 1) continue;
      const drift = rnd(seed + i);
      g.globalAlpha = 0.51 * (1 - p) ** 2;
      circ(
        size * (2 + drift * 13) * out(p),
        size * ((rnd(seed + i + 9) - 0.55) * 9 * out(p) - 12 * p),
        size * (1.1 + 5.5 * p),
        i % 3 ? '#f4f0da' : '#bfc2b6',
      );
    }
    end();
  }

  // 直射只画枪口到落点之间的一段短曳光，不沿曲线采样，也不在命中后留下拖尾。
  function directShot(x: number, y: number, dx: number, dy: number, u: number, z: number, bullet: boolean) {
    if (u < 0 || u >= 1) return;
    const distance = hypot(dx, dy);
    const tail = min(distance * u, distance * 0.32, (bullet ? 62 : 84) * z);
    save(x + dx * u, y + dy * u, atan2(dy, dx));
    ln('#ff962990', (bullet ? 7 : 9) * z, -tail, 0, 0, 0);
    ln('#fff7c3', (bullet ? 3.2 : 4) * z, -tail * 0.82, 0, 0, 0);
    if (!bullet) circ(0, 0, 6 * z, '#363538', '#edaa4e', 1.5 * z);
    end();
  }

  function bulletHit(x: number, y: number, age: number, seed: number, z: number) {
    if (age >= 0.28) return;
    const p = age / 0.28;
    save(x, y, 0, z);
    g.globalAlpha = (1 - p) ** 2;
    glow(0, 0, 31, '#ffc245');
    for (let i = 0; i < 6; i++) {
      const a = (i * TAU) / 6 + rnd(seed + i) * 0.6;
      const r = (14 + rnd(seed + i + 6) * 16) * out(p);
      ln('#fff4b3', 3.4, r * cos(a), r * sin(a), (r + 12) * cos(a), (r + 12) * sin(a));
    }
    end();
  }

  // 贴海面高速直航鱼雷：长条乳白泡沫尾流 + 气泡带 + 深海金属雷体破浪直刺！
  function torpedoShot(x: number, y: number, dx: number, dy: number, u: number, z: number) {
    if (u < 0 || u > 1.35) return;
    const head = min(1, u);
    const tail = max(0, u - 0.56);
    if (head <= tail) return;
    const sx = x + dx * tail,
      sy = y + dy * tail;
    const ex = x + dx * head,
      ey = y + dy * head;
    const ang = atan2(dy, dx);
    save();
    g.globalAlpha = u > 1 ? max(0, 1 - (u - 1) / 0.35) : 0.9;
    ln('rgba(165, 232, 250, 0.58)', 9.5 * z, sx, sy, ex, ey);
    ln('rgba(238, 252, 255, 0.92)', 4.2 * z, sx + dx * (head - tail) * 0.2, sy + dy * (head - tail) * 0.2, ex, ey);
    for (let i = 0; i < 8; i++) {
      const f = tail + ((head - tail) * (i + 0.5)) / 8;
      const bx = x + dx * f + sin(i * 11.3 + u * 18) * 3.2 * z;
      const by = y + dy * f + cos(i * 7.7 + u * 14) * 2.2 * z;
      circ(bx, by, (2.2 + (1 - i / 8) * 3.6) * z, 'rgba(236, 252, 255, 0.72)');
    }
    if (u < 1) {
      save(ex, ey, ang, z);
      ln('rgba(240, 253, 255, 0.92)', 2.4, 2, 0, -14, -7);
      ln('rgba(240, 253, 255, 0.92)', 2.4, 2, 0, -14, 7);
      ln('#202a32', 6.5, -18, 0, 2, 0);
      ln('#697a88', 3.4, -17, -0.5, 1, -0.5);
      circ(2, 0, 2.6, '#d95436');
      end();
    }
    end();
  }

  // 仙侠修真灵光 & 诸神之门专属神术弹道（剑气/神矛/烈焰/深渊/魂火/月镰/金轮）
  function qiPalette(unitId: string) {
    if (unitId === 'cultivation-artifact-wood') return { outer: '#62e0a8', inner: '#e6fff4', sword: true };
    if (unitId === 'cultivation-artifact-water') return { outer: '#6fd8ff', inner: '#eefcff', sword: false };
    if (unitId === 'cultivation-artifact-fire') return { outer: '#ff7a2e', inner: '#fff3c4', sword: false };
    if (unitId === 'deity-odin') return { outer: '#ffd452', inner: '#fffbe0', sword: true };
    if (unitId === 'deity-agni') return { outer: '#ff8a2e', inner: '#fff3c4', sword: true };
    if (unitId === 'deity-nuada') return { outer: '#7ce8ff', inner: '#f2ffff', sword: true };
    if (unitId === 'deity-proserpina') return { outer: '#eb4d78', inner: '#ffe6ee', sword: true };
    if (unitId === 'deity-yomi') return { outer: '#a86eff', inner: '#f0e6ff', sword: true };
    if (unitId === 'gate-celestial') return { outer: '#f2cf66', inner: '#fffbe6', sword: true };
    if (unitId === 'deity-eris') return { outer: '#4ae0a6', inner: '#dcfff2', sword: false };
    if (unitId === 'deity-forge') return { outer: '#ff9638', inner: '#fff0c2', sword: false };
    if (unitId === 'deity-nephthys') return { outer: '#52e0c4', inner: '#fff4c8', sword: false };
    if (unitId === 'deity-houtu') return { outer: '#78dc86', inner: '#f2ffe8', sword: false };
    if (unitId === 'deity-anubis') return { outer: '#48f0b8', inner: '#e4fff6', sword: false };
    if (unitId === 'deity-vishnu') return { outer: '#ffd95e', inner: '#e6f6ff', sword: false };
    return { outer: '#7de0be', inner: '#ebfff8', sword: false };
  }

  function qiShot(x: number, y: number, dx: number, dy: number, u: number, z: number, unitId: string) {
    if (u < 0 || u > 1.25) return;
    const pal = qiPalette(unitId);
    const head = min(1, u);
    const tail = max(0, u - 0.44);
    if (head <= tail) return;
    const sx = x + dx * tail,
      sy = y + dy * tail;
    const ex = x + dx * head,
      ey = y + dy * head;
    const ang = atan2(dy, dx);
    save();
    g.globalAlpha = u > 1 ? max(0, 1 - (u - 1) / 0.25) : 0.94;
    g.globalCompositeOperation = 'lighter';
    ln(pal.outer + '88', (pal.sword ? 9.5 : 11.5) * z, sx, sy, ex, ey);
    ln(pal.inner, (pal.sword ? 3.8 : 4.8) * z, sx + dx * (head - tail) * 0.25, sy + dy * (head - tail) * 0.25, ex, ey);
    if (u < 1) {
      save(ex, ey, ang, z);
      glow(0, 0, 26, pal.outer + 'cc');
      if (pal.sword) {
        poly(pal.outer, [-24, -4.5, 10, 0, -24, 4.5, -18, 0]);
        poly(pal.inner, [-18, -2.2, 12, 0, -18, 2.2, -13, 0]);
      } else {
        circ(0, 0, 9.5, pal.outer);
        circ(0, 0, 5.2, pal.inner);
      }
      end();
    }
    end();
  }

  function qiHit(x: number, y: number, age: number, seed: number, z: number, unitId: string) {
    if (age >= 0.42) return;
    const p = age / 0.42;
    const pal = qiPalette(unitId);
    save(x, y, 0, z);
    g.globalAlpha = (1 - p) ** 1.6;
    g.globalCompositeOperation = 'lighter';
    glow(0, 0, 38 * (0.6 + 0.7 * p), pal.outer + 'cc');
    oval(0, 0, 28 * out(p), 28 * out(p), null, pal.inner, 3.2 * (1 - p));
    for (let i = 0; i < 8; i++) {
      const a = (i * TAU) / 8 + rnd(seed + i) * 0.45;
      const r = (10 + rnd(seed + i + 8) * 26) * out(p);
      ln(pal.inner, 2.6 * (1 - p * 0.5), r * cos(a), r * sin(a), (r + 11) * cos(a), (r + 11) * sin(a));
    }
    end();
  }

  // ── 时代 7/8 装甲与聚变时代专属科幻弹道 / 能量光束 / 机甲近战命中特效 ──

  /** 电磁轨道炮：超音速青白穿甲电磁光束 + 沿途螺旋马赫激波环 */
  function railgunShot(x: number, y: number, dx: number, dy: number, u: number, z: number) {
    if (u < 0 || u > 1.75) return;
    const head = min(1, u * 1.45);
    const fadeOut = u > 1 ? max(0, 1 - (u - 1) / 0.75) : 1;
    const ex = x + dx * head,
      ey = y + dy * head;
    const ang = atan2(dy, dx);
    const len = hypot(dx, dy);
    save();
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = fadeOut * 0.96;
    ln('#3bf0ff66', 18 * z * (0.65 + 0.35 * fadeOut), x, y, ex, ey);
    ln('#5bf4ff', 8.5 * z * fadeOut, x, y, ex, ey);
    ln('#f2ffff', 3.6 * z * fadeOut, x, y, ex, ey);
    // 沿弹道扩散的 4 道倾斜马赫激波环
    const ringCount = 4;
    for (let i = 0; i < ringCount; i++) {
      const frac = 0.16 + i * 0.22;
      if (head < frac) continue;
      const age = max(0, u - frac * 0.65);
      const rp = clamp(age / 0.85);
      const rx = x + dx * frac,
        ry = y + dy * frac;
      save(rx, ry, ang);
      g.globalAlpha = fadeOut * (1 - rp) * 0.82;
      oval(0, 0, (4 + rp * 11) * z, (12 + rp * 22) * z, null, i % 2 === 0 ? '#9cf8ff' : '#e8ffff', (2.6 - rp * 1.6) * z);
      end();
    }
    // 枪口电磁弧光与超音速弹头
    if (u < 0.75) {
      save(x, y, ang, z);
      g.globalAlpha = (1 - u / 0.75) * 0.92;
      glow(0, 0, 34, '#3bf0ffcc');
      end();
    }
    if (u < 1 && len > 4) {
      save(ex, ey, ang, z);
      glow(0, 0, 26, '#9cfaffdd');
      poly('#ffffff', [-16, -2.5, 10, 0, -16, 2.5]);
      end();
    }
    end();
  }

  function railgunHit(x: number, y: number, age: number, seed: number, z: number) {
    if (age >= 0.56) return;
    const p = age / 0.56;
    save(x, y, 0, z);
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = (1 - p) ** 1.4;
    glow(0, 0, 68 * (0.65 + 0.65 * p), '#3bf0ffcc');
    oval(0, 0, 52 * out(p), 30 * out(p), null, '#b8fcff', 4.6 * (1 - p));
    oval(0, 0, 34 * out(p), 20 * out(p), null, '#ffffff', 2.8 * (1 - p));
    for (let i = 0; i < 12; i++) {
      const a = (i * TAU) / 12 + rnd(seed + i) * 0.35;
      const r = (14 + rnd(seed + i + 12) * 38) * out(p);
      ln(i % 2 === 0 ? '#ffffff' : '#58f2ff', 3.0 * (1 - p * 0.6), r * cos(a), r * sin(a), (r + 18) * cos(a), (r + 18) * sin(a));
    }
    end();
  }

  /** 聚变激光阵列 / 近防激光：瞬间高能相干激光束 + 透镜闪耀 */
  function laserShot(x: number, y: number, dx: number, dy: number, u: number, z: number) {
    if (u < 0 || u > 1.35) return;
    const head = min(1, u * 1.8);
    const fadeOut = u > 0.72 ? max(0, 1 - (u - 0.72) / 0.63) : 1;
    const ex = x + dx * head,
      ey = y + dy * head;
    save();
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = fadeOut * 0.94;
    ln('#3bf0ff55', 11.5 * z, x, y, ex, ey);
    ln('#52f2ff', 5.2 * z, x, y, ex, ey);
    ln('#ffffff', 2.1 * z, x, y, ex, ey);
    if (u < 0.85) {
      save(x, y, 0, z);
      glow(0, 0, 20 * fadeOut, '#52f2ffbb');
      end();
    }
    end();
  }

  function laserHit(x: number, y: number, age: number, seed: number, z: number) {
    if (age >= 0.34) return;
    const p = age / 0.34;
    save(x, y, 0, z);
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = (1 - p) ** 1.5;
    glow(0, 0, 36 * (0.6 + 0.5 * p), '#4cf2ffcc');
    oval(0, 0, 22 * out(p), 22 * out(p), null, '#e8ffff', 2.4 * (1 - p));
    for (let i = 0; i < 8; i++) {
      const a = (i * TAU) / 8 + rnd(seed + i) * 0.5;
      const r = (9 + rnd(seed + i + 8) * 20) * out(p);
      ln(i % 2 ? '#ffd978' : '#e6ffff', 2.4 * (1 - p * 0.5), r * cos(a), r * sin(a), (r + 11) * cos(a), (r + 11) * sin(a));
    }
    end();
  }

  /** 重型等离子加农：炽热橙金/白核等离子球弹道 + 热浪爆裂 */
  function plasmaShot(x: number, y: number, dx: number, dy: number, u: number, z: number) {
    if (u < 0 || u > 1.28) return;
    const head = min(1, u);
    const tail = max(0, u - 0.42);
    if (head <= tail) return;
    const sx = x + dx * tail,
      sy = y + dy * tail;
    const ex = x + dx * head,
      ey = y + dy * head;
    save();
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = u > 1 ? max(0, 1 - (u - 1) / 0.28) : 0.96;
    ln('#ff7e1a77', 16 * z, sx, sy, ex, ey);
    ln('#ffd452', 7.5 * z, sx + dx * (head - tail) * 0.22, sy + dy * (head - tail) * 0.22, ex, ey);
    ln('#fffbe0', 3.4 * z, sx + dx * (head - tail) * 0.45, sy + dy * (head - tail) * 0.45, ex, ey);
    if (u < 1) {
      save(ex, ey, 0, z);
      glow(0, 0, 32, '#ff8f1fdd');
      circ(0, 0, 11.5, '#ffaa28');
      circ(0, 0, 6.4, '#fffce0');
      end();
    }
    end();
  }

  function plasmaHit(x: number, y: number, age: number, seed: number, z: number) {
    if (age >= 0.58) return;
    const p = age / 0.58;
    save(x, y, 0, z);
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = (1 - p) ** 1.35;
    glow(0, 0, 62 * (0.55 + 0.75 * p), '#ff8c18dd');
    oval(0, 0, 52 * out(p), 32 * out(p), null, '#ffd25a', 4.4 * (1 - p));
    oval(0, 0, 30 * out(p), 18 * out(p), null, '#fffce0', 2.8 * (1 - p));
    for (let i = 0; i < 12; i++) {
      const a = (i * TAU) / 12 + rnd(seed + i) * 0.45;
      const r = (12 + rnd(seed + i + 12) * 34) * out(p);
      ln(i % 2 === 0 ? '#fff6bd' : '#ff7b1c', 3.0 * (1 - p * 0.5), r * cos(a), r * sin(a), (r + 14) * cos(a), (r + 14) * sin(a));
    }
    end();
  }

  /** 电磁脉冲炮：跃动紫青折线电弧 + 广域干扰脉冲环 */
  function empShot(x: number, y: number, dx: number, dy: number, u: number, z: number, seed: number) {
    if (u < 0 || u > 1.32) return;
    const head = min(1, u);
    const tail = max(0, u - 0.52);
    if (head <= tail) return;
    const ex = x + dx * head,
      ey = y + dy * head;
    const ang = atan2(dy, dx);
    const perpX = -sin(ang),
      perpY = cos(ang);
    save();
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = u > 1 ? max(0, 1 - (u - 1) / 0.32) : 0.95;
    // 锯齿高频电弧线
    const pts: number[] = [];
    for (let i = 0; i <= 8; i++) {
      const frac = tail + ((head - tail) * i) / 8;
      const jag = i === 0 || i === 8 ? 0 : (rnd(seed + i * 17 + floor(u * 24)) - 0.5) * 14 * z;
      pts.push(x + dx * frac + perpX * jag, y + dy * frac + perpY * jag);
    }
    poly(null, pts, '#b47aff', 5.2 * z, false);
    poly(null, pts, '#d6f8ff', 2.1 * z, false);
    if (u < 1) {
      save(ex, ey, 0, z);
      glow(0, 0, 28, '#b47affdd');
      circ(0, 0, 8.5, '#b47aff');
      circ(0, 0, 4.5, '#e8ffff');
      end();
    }
    end();
  }

  function empHit(x: number, y: number, age: number, seed: number, z: number) {
    if (age >= 0.56) return;
    const p = age / 0.56;
    save(x, y, 0, z);
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = (1 - p) ** 1.3;
    glow(0, 0, 56 * (0.6 + 0.65 * p), '#a86cffcc');
    oval(0, 0, 58 * out(p), 34 * out(p), null, '#c894ff', 4.0 * (1 - p));
    oval(0, 0, 40 * out(p), 23 * out(p), null, '#64f4ff', 2.4 * (1 - p));
    // 6 道扩散锯齿电流弧
    for (let i = 0; i < 6; i++) {
      const a = (i * TAU) / 6 + rnd(seed + i) * 0.4;
      const r1 = (12 + 16 * out(p));
      const r2 = r1 + 18 * out(p);
      const midA = a + (rnd(seed + i + 30 + floor(age * 20)) - 0.5) * 0.45;
      poly(
        null,
        [cos(a) * r1 * 0.4, sin(a) * r1 * 0.4, cos(midA) * r1, sin(midA) * r1, cos(a) * r2, sin(a) * r2],
        i % 2 === 0 ? '#e6ffff' : '#c68eff',
        2.2 * (1 - p * 0.5),
        false,
      );
    }
    end();
  }

  /** 重装无人机 / 聚变脉冲弹道：干脆高能青白脉冲束 */
  function fusionPulseShot(x: number, y: number, dx: number, dy: number, u: number, z: number) {
    if (u < 0 || u >= 1.12) return;
    const head = min(1, u);
    const tail = max(0, u - 0.36);
    if (head <= tail) return;
    const sx = x + dx * tail,
      sy = y + dy * tail;
    const ex = x + dx * head,
      ey = y + dy * head;
    save();
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = u > 1 ? max(0, 1 - (u - 1) / 0.12) : 0.94;
    ln('#3bf0ff99', 8.5 * z, sx, sy, ex, ey);
    ln('#ecffff', 3.4 * z, sx + dx * (head - tail) * 0.25, sy + dy * (head - tail) * 0.25, ex, ey);
    if (u < 1) {
      save(ex, ey, 0, z);
      glow(0, 0, 16, '#58f2ffcc');
      end();
    }
    end();
  }

  /** 缓速弹命中冰青定身冲击环 */
  function cryoHit(x: number, y: number, age: number, seed: number, z: number) {
    if (age >= 0.52) return;
    const p = age / 0.52;
    save(x, y, 0, z);
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = (1 - p) ** 1.4;
    glow(0, 0, 48 * (0.6 + 0.6 * p), '#4ce8ffcc');
    oval(0, 0, 46 * out(p), 28 * out(p), null, '#9ef8ff', 3.4 * (1 - p));
    for (let i = 0; i < 6; i++) {
      const a = (i * TAU) / 6;
      const r = (10 + 26 * out(p));
      ln('#e8ffff', 2.4 * (1 - p * 0.5), 0, 0, cos(a) * r, sin(a) * r * 0.68);
      if (rnd(seed + i) > 0.2) circ(cos(a) * r, sin(a) * r * 0.68, 3.2 * (1 - p), '#b6faff');
    }
    end();
  }

  /** 时代 7/8 机甲近战武器专属命中特效（链锯火花 / 等离子刃弧斩 / 磁力锤电震 / 重力锤塌缩环） */
  function mechaMeleeHit(weapon: string, x: number, y: number, age: number, seed: number, z: number) {
    if (age >= 0.48) return;
    const p = age / 0.48;
    save(x, y, 0, z);
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = (1 - p) ** 1.3;
    if (weapon === 'plasmaedge') {
      // 凌厉高能青白等离子新月大弧斩！
      glow(0, 0, 48 * (1 - p * 0.4), '#3bf0ffcc');
      g.strokeStyle = '#52f2ff';
      g.lineWidth = 8.5 * (1 - p * 0.65);
      g.beginPath();
      g.arc(-10, 4, 34 + p * 12, -1.25 + p * 0.35, 1.05 + p * 0.35);
      g.stroke();
      g.strokeStyle = '#ffffff';
      g.lineWidth = 3.4 * (1 - p * 0.6);
      g.beginPath();
      g.arc(-10, 4, 35 + p * 12, -1.15 + p * 0.35, 0.95 + p * 0.35);
      g.stroke();
    } else if (weapon === 'gravityhammer') {
      // 重力锤紫黑塌缩再爆开冲击波！
      const impl = p < 0.35 ? 1 - p / 0.35 : (p - 0.35) / 0.65;
      glow(0, 0, 56 * (0.5 + 0.6 * impl), '#9c5cffcc');
      oval(0, 0, (18 + 46 * impl) , (11 + 26 * impl), null, '#c98cff', 4.4 * (1 - p * 0.7));
      oval(0, 0, (10 + 28 * impl), (6 + 16 * impl), null, '#ffffff', 2.4 * (1 - p * 0.7));
    } else if (weapon === 'maghammer') {
      // 磁力重锤：金青电磁重击震波
      glow(0, 0, 48 * (0.6 + 0.5 * p), '#5cecffcc');
      oval(0, 0, 44 * out(p), 25 * out(p), null, '#ffe072', 4.0 * (1 - p));
      oval(0, 0, 28 * out(p), 16 * out(p), null, '#80f6ff', 2.5 * (1 - p));
    } else if (weapon === 'chainsaw') {
      // 链锯臂高速切割：喷涌炽烈橙白金属火星雨！
      glow(0, 0, 34 * (1 - p * 0.5), '#ff9d28cc');
      for (let i = 0; i < 14; i++) {
        const a = -0.9 + rnd(seed + i * 7) * 2.2;
        const r = (12 + rnd(seed + i * 13) * 38) * out(p);
        ln(i % 2 === 0 ? '#fff6ba' : '#ff8c24', 2.8 * (1 - p * 0.6), r * cos(a), r * sin(a), (r + 14) * cos(a), (r + 14) * sin(a) + 6 * p);
      }
    } else {
      // 破障铲 / 冲撞：硬核金属碰撞火花
      glow(0, 0, 32 * (1 - p * 0.5), '#ffd068aa');
      oval(0, 0, 32 * out(p), 18 * out(p), null, '#ffe49e', 3.0 * (1 - p));
    }
    end();
  }

  function shot(
    id: number,
    a: { x: number; y: number },
    b: { x: number; y: number },
    u: number,
    z: number,
    missile?: Projectile,
    volleySpread = 0,
  ) {
    const dx = b.x - a.x,
      dy = b.y - a.y;
    if (missile === 'round' || missile === 'ball') return directShot(a.x, a.y, dx, dy, u, z, missile === 'round');
    if (missile === 'torpedo') return torpedoShot(a.x, a.y, dx, dy, u, z);
    if (missile === 'qi') return qiShot(a.x, a.y, dx, dy, u, z, models[idx].id);
    if (missile === 'railgun') return railgunShot(a.x, a.y, dx, dy, u, z);
    if (missile === 'laser') return laserShot(a.x, a.y, dx, dy, u, z);
    if (missile === 'plasma') return plasmaShot(a.x, a.y, dx, dy, u, z);
    if (missile === 'emp') return empShot(a.x, a.y, dx, dy, u, z, id * 19 + idx * 7);
    if (missile === 'fusionpulse') return fusionPulseShot(a.x, a.y, dx, dy, u, z);
    const isMicro = missile === 'micromissile' || missile === 'cryomissile';
    const rise = ((missile ? missileRise[missile] : id === 2 ? 24 : 92) + volleySpread * 24) * z;
    const Y = (v: number) => a.y + dy * v - 4 * rise * v * (1 - v);
    const sway = (v: number) => (isMicro ? volleySpread * 16 * z * sin(PI * v) : 0);
    const pos = (v: number): number[] => [a.x + dx * v + sway(v), Y(v)],
      tangent = atan2(dy + 4 * rise * (2 * u - 1), dx);
    const ang = id === 2 ? mix(-0.15, tangent, s(0, 0.26, u)) : tangent;
    // 轨迹结束后尾迹还会向前推进，不再与武器相连。
    const len = id === 5 || isMicro ? 0.46 : 0.34;
    {
      for (let i = 0; i < 32; i++) {
        const v = u - (i * len) / 32;
        if (v < 0 || v > 1) continue;
        const q = 1 - i / 32;
        const [x, y] = pos(v);
        save();
        g.globalAlpha = q * (id === 5 || isMicro ? 0.58 : 0.76);
        if (id === 5 || id === 3 || isMicro) {
          const smokeCol =
            missile === 'cryomissile' ? '#9bf4ff' : isMicro ? '#e8f4fa' : id === 5 ? '#f4f0de' : '#63564884';
          circ(x, y - 2 * rnd(i + 26), z * (isMicro ? 2.2 + (1 - q) * 5.2 : 3 + (1 - q) * 9), smokeCol);
          if ((id === 5 || isMicro) && i < 8) glow(x, y, (isMicro ? 9 : 12) * z, missile === 'cryomissile' ? '#48ecff' : '#ff902b');
        }
        ln(
          missile === 'cryomissile'
            ? '#b8fbff'
            : isMicro
              ? i < 7
                ? '#fff9cf'
                : '#ffae44'
              : id === 2
                ? '#fff7d0'
                : id === 3
                  ? '#ffbe52'
                  : i < 7
                    ? '#fff9cf'
                    : '#ffbf58',
          q * z * (isMicro ? 2.1 : 2.5),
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
    if (missile === 'micromissile' || missile === 'cryomissile') {
      const cryo = missile === 'cryomissile';
      poly(cryo ? '#56f2ff' : '#ff9d28', [-18, -3.2, -38 - 6 * sin(u * 130), 0, -18, 3.2]);
      poly(cryo ? '#e8ffff' : '#fff8c8', [-18, -1.8, -30, 0, -18, 1.8]);
      ln(ink, 6.2, -19, 0, -2, 0);
      ln(cryo ? '#c6f4ff' : '#dce6ec', 3.6, -18, 0, -2, 0);
      poly(cryo ? '#3bf0ff' : '#e04838', [-4, -3.2, 4.5, 0, -4, 3.2], ink);
    } else if (missile === 'boulder') {
      circ(0, 0, 9, '#947758', ink, 1.6);
      poly('#d6bd8f', [-8, -2, -4, -8, 3, -7, 6, -3, -2, 0]);
    } else if (missile === 'bolt' || missile === 'ballista') {
      const heavy = missile === 'ballista';
      const length = heavy ? 80 : 32;
      ln(ink, heavy ? 7 : 4, -length, 0, 0, 0);
      ln(heavy ? '#c8d6d4' : '#d1ad79', heavy ? 3.6 : 2, -length, 0, 0, 0);
      poly('#e4edf1', [-10, -5, 3, 0, -10, 5, -7, 0], ink);
    } else if (missile === 'stone') {
      circ(0, 0, 6, '#786854', '#45382b', 1.5);
      circ(-1, -2, 3.1, '#c2af8b');
    } else if (missile === 'javelin') {
      ln('#382819', 4.2, -56, 0, 0, 0);
      ln('#d89d54', 2.3, -56, -0.4, 0, -0.4);
      poly('#dbbd7a', [-11, -4, 3, 0, -11, 4, -9, 0], ink);
    } else if (missile === 'axe') {
      // 矮人王回旋黄金符文双刃战斧：高速旋转、炽金光晕与白金符文刃缘！
      g.rotate(u * 26);
      glow(0, 0, 34, '#ffcf48');
      ln('#2f1c0d', 7.5, -22, 0, 22, 0);
      ln('#9e6c38', 4.0, -20, 0, 20, 0);
      // 双面宽阔月牙金斧刃
      g.fillStyle = '#ffd654';
      g.strokeStyle = '#fff9d6';
      g.lineWidth = 2.6;
      g.beginPath();
      g.arc(12, 0, 18, -1.16, 1.16);
      g.lineTo(6, 0);
      g.closePath();
      g.fill();
      g.stroke();
      g.beginPath();
      g.arc(-12, 0, 15.5, PI - 1.12, PI + 1.12);
      g.lineTo(-6, 0);
      g.closePath();
      g.fill();
      g.stroke();
      circ(0, 0, 4.5, '#fff6c8', '#b87a1c', 1.5);
    } else if (id === 2) arrow(0, 0, 0, 1);
    if (missile === 'bomb') {
      // 航空尾翼重型炸弹：流线钢灰弹体 + 黄铜触发引信 + 十字尾翼
      ln('#272b30', 6.4, -14, 0, 5, 0);
      ln('#5e6772', 3.2, -12, -0.8, 3, -0.8);
      poly('#e2b144', [2, -2.2, 8.5, 0, 2, 2.2], ink);
      poly('#40464e', [-18, -5.5, -10, -2.5, -10, 2.5, -18, 5.5], ink);
      ln('#d95436', 2.2, -16.5, -4.2, -16.5, 4.2);
    } else if (id === 3 && missile !== 'grenade') {
      circ(0, 0, 6, '#363538', '#edaa4e', 1.5);
      circ(-2, -2, 1.8, '#f3c385');
    }
    if (missile === 'grenade') {
      g.rotate(9 * u);
      circ(0, 0, 7, '#343537', ink, 1.6);
      ln('#ae8c51', 3, 3, -5, 6, -10);
      glow(6, -10, 6, '#ffa62f');
    } else if (missile === 'rocket') {
      ln('#86532b', 3.3, -105, 0, -20, 0);
      poly('#ffae41', [-29, -5, -68 - 10 * sin(70 * u), 0, -29, 5]);
      ln(ink, 11, -33, 0, -6, 0);
      ln('#d8dadd', 7, -33, 0, -6, 0);
      poly('#dfb755', [-9, -6, 0, 0, -9, 6], ink);
    } else if (id === 5) {
      {
        poly('#ff9d28', [-31, -5, -66 - 10 * sin(u * 150), 0, -30, 5]);
        poly('#ffffca', [-31, -3, -57, 0, -30, 3]);
      }
      drawMissile(0, 0, 0, 1);
    }
    end();
  }

  function rotatedTip(x: number, y: number, px: number, py: number, a: number) {
    return { x: px + (x - px) * cos(a) - (y - py) * sin(a), y: py + (x - px) * sin(a) + (y - py) * cos(a) };
  }

  return function paint(opts: AngledUnitPaintOpts, pal: TeamClothPalette, kind: number, draw: BodyPainter) {
    const frame = opts.combat;
    if (!frame || frame.elapsed <= 0) return draw(g, pal, opts);
    const { motion, elapsed, target, defeated } = frame;
    idx = kind;
    band = pal.mid;
    const { hit, fire, interval, scale: z, end: finish } = models[idx];
    const t = elapsed / motion.msPerSecond;
    if (t >= finish && !opts.reaction) {
      if (!defeated) draw(g, pal, opts);
      return;
    }
    // 画笔使用原棋子坐标，z 只用于换算粒子和马步。目标点为敌方胸口。
    const dir = abs(target.x - opts.x) < 0.01 ? opts.facing : target.x < opts.x ? -1 : 1;
    const tx = abs(target.x - opts.x) / opts.scale,
      ty = (target.y - opts.y - 11 * target.scale) / opts.scale;
    const move = byJointId.get(models[idx].id) ?? byJointId.get(opts.typeId);
    const count = move?.volley ?? (interval ? 2 : 1);
    const offsets = count === 1 ? [0] : Array.from({ length: count }, (_, i) => (i * interval) / (count - 1));
    const pose: CombatPose = {};
    let ax = 0,
      ay = 0,
      angle = 0;
    save(0, 0, 0, dir, 1);
    let muzzles: ReturnType<typeof aimMusket> | undefined;
    if (move) {
      const action = jointAction(move, t, tx, ty);
      pose.joints = action.pose;
      muzzles =
        move.id === 'commando' ? squadAim(pose, tx, ty, t, fire, offsets) : steamAim(move, pose, tx, ty, t, offsets);
      const directMuzzle =
        move.id.startsWith('af_') ||
        move.id.startsWith('armor_') ||
        move.id === 'space_engineer' ||
        move.id === 'space_trooper' ||
        move.id === 'orbital_trooper';
      if (!muzzles && move.missile === 'round' && !fixedStructures.has(move.id) && !directMuzzle)
        muzzles = aimMusket(move, action.pose, tx, ty);
      if (move.id === 'ind_trenchraider') {
        pose.drive = fade(0.24, 0.56, 0.72, 1.36, t);
        pose.brace = fade(0, 0.22, 0.22, 0.49, t);
        pose.fired = Number(t >= 0.56 && t < 1.72);
      }
      pose.side = dir;
      ax = action.x;
      ay = action.y;
      if (action.water) {
        save(ax, ay);
        for (let i = 0; i < 12; i++) {
          const p = (t * 2.8 + rnd(37 + i)) % 1;
          const x = 12 - 26 * p;
          g.globalAlpha = action.pose.pulse * (1 - p);
          ln('#f8ffff', 0.9, x, 2 + sin(i) * 2, x - 2 - p * 3, 2.4 + sin(i) * 2);
        }
        end();
      } else if (action.cart || move.id === 'anc_ram') {
        for (let i = 0; i < 4; i++) dust(ax - 6 - i * 2, ay, (t - 0.34 - i * 0.23) * 1.36, 7, 0.145, i + 9);
      }
    } else if (idx < 2) {
      const rider = idx === 1;
      const reach = clamp(1 - (rider ? 22 : 19) / max(1, hypot(tx, ty + 11)), 0.14, 0.72);
      if (rider) {
        chargeX = (tx * reach) / z;
        chargeY = ((ty + 11) * reach) / z;
        strideLength = (chargeX + gallopPath.windup) / gallopPath.cycles;
        const pos = riderPosition(t);
        ax = pos.x * z;
        ay = pos.y * z;
        const m = charge(t);
        pose.drive = m.thrust;
        pose.brace = m.crouch;
        pose.turn = m.thrust * (0.46 + clamp(atan2(ty - ay + 17, max(6, tx - ax - 4)), -0.7, 1.04));
        const run = fade(0.19, 0.41, hit + 0.48, hit + 0.65, t);
        const feet = horseLegs.map((leg, i) => {
          const foot = hoofPose(leg, t, m);
          const lift = foot.lift * z * run;
          return {
            x: mix([-8.5, -5.6, 7.8, 5.7][i], clamp(foot.x * z, -14, 14), run),
            y: mix([-0.3, 0.9, -2.2, 0.15][i], leg.side ? 0.65 : -0.42, run) - lift,
            lift,
          };
        });
        pose.horse = {
          run,
          feet,
          bob: 1.35 * m.crouch + 1.15 * cos(TAU * (m.phase - 0.4)) * m.run - 0.95 * m.rise,
          pitch: 0.1 * sin(TAU * m.phase) * m.run - 0.13 * m.crouch + 0.12 * m.brace,
        };
        for (const { time, x } of hoofContacts()) {
          const age = t - time;
          if (age < 0 || age > 0.45) continue;
          const foot = riderPosition(time);
          dust((foot.x + x) * z, foot.y * z, age * 2, 5, 0.55 * z, round(time * 100));
        }
      } else {
        const lunge = fade(0.47, 1.23, hit + 0.13, hit + 0.88, t);
        ax = tx * reach * lunge;
        ay = (ty + 11) * reach * lunge;
        pose.drive = fade(0.78, 1.27, 1.42, 2.13, t);
        pose.brace = fade(0.04, 0.46, 0.52, 1.11, t);
        pose.step = lunge;
        pose.glint = 0.89 * bell(0.88, hit + 0.04, t);
        const aim = clamp(atan2(ty - ay + 12, max(5, tx - ax - 8)), -1.1, 1.17);
        pose.turn = (1.01 + aim) * pose.drive - 0.35 * pose.brace;
      }
    } else if (idx === 2) {
      pose.bows = offsets.map((offset) => {
        const local = t - offset;
        const pull = fade(0.04, 1.04, fire + 0.08, 2.22, local);
        const release = fade(fire - 0.065, fire, fire + 0.08, 2.22, local);
        return { pull, release, empty: local >= fire && local < 2.2 };
      });
    } else {
      pose.kick = 0;
      pose.fired = 0;
      for (const offset of offsets) {
        const dt = t - fire - offset;
        pose.kick += fade(0, 0.046, 0.064, 0.38, dt);
        if (dt >= 0 && t < 3.9) pose.fired++;
      }
      if (idx === 3) {
        angle = clamp(atan2(ty + 10, tx + 2) + 0.16, -0.85, 0.65);
        pose.turn = angle * fade(0.05, 1, 1.92, 3.15, t);
        pose.brace = fade(0, 0.8, fire, fire + 0.22, t);
      } else if (idx === 4) {
        angle = atan2(ty + 9, tx) + 0.235;
        pose.turn = angle * fade(0.05, 1.16, 1.98, 2.93, t);
      } else {
        angle = -0.29;
        pose.turn = angle * fade(0.1, 1.1, 2.9, 4.05, t);
      }
    }
    if (!defeated || t < hit || motion.counter) {
      save(ax, ay);
      // 固定建筑保持原来的朝向，只有抛射物跟随目标。
      if (move && fixedStructures.has(move.id)) {
        g.scale(dir, 1);
        draw(g, pal, { ...opts, pose });
      } else draw(g, pal, { ...opts, facing: 1, pose });

      end();
    }
    g.lineJoin = g.lineCap = 'round';
    // 弹道从开火瞬间的弓梢、炮口或对应一排发射管起算，不跟随后坐移动。
    if (move?.id === 'ind_trenchraider' && t >= 0.56) {
      // 后排先投手榴弹，前排随后补枪。两种武器在一次命中时刻汇合。
      shot(3, { x: 8.4, y: -15.4 }, { x: tx, y: ty }, (t - 0.56) / (hit - 0.56), z, 'grenade');
    }
    for (const [j, offset] of offsets.entries()) {
      const age = t - hit - offset,
        dt = t - fire - offset;
      const b = { x: tx + (j && !muzzles ? 2 : 0), y: ty };
      const explosive = move?.missile ? explosiveMissiles.has(move.missile) : !move && idx >= 3;
      if (move) {
        const origin = j && move.second ? move.second : move.origin;
        // 时代 7/8 装甲武器挂点按素体尺寸微调（2×2 塔重炮炮口更前探、母舰更高）
        const armorOrigin =
          origin && move.id.startsWith('armor_w:')
            ? ([
                origin[0] + (opts.typeId === 'armor_tower' ? 7.5 : opts.typeId === 'armor_anvil' ? 1.5 : 0),
                origin[1] + (opts.typeId === 'armor_tower' ? -2.2 : opts.typeId === 'armor_swarm' ? -1.4 : 0),
              ] as [number, number])
            : origin;
        if (move.missile === 'gas' || move.missile === 'flame') {
          const src = muzzles?.[j] ?? (armorOrigin ? { x: armorOrigin[0], y: armorOrigin[1] } : undefined);
          if (src) spray(g, move.missile === 'gas', src, b, dt, hit - fire);
          continue;
        }
        if (armorOrigin && dt >= 0) {
          const u = dt / (hit - fire);
          if (u < 1.75 || dt < 0.86) {
            const { missile, id } = move;
            const x = armorOrigin[0] * (id === 'watermill' || id === 'factory' ? dir : 1);
            const directOrigin =
              id.startsWith('af_') ||
              id.startsWith('armor_') ||
              id === 'space_engineer' ||
              id === 'space_trooper' ||
              id === 'orbital_trooper';
            const a = muzzles?.[j] ?? { x: move.missile === 'round' && !directOrigin ? x * dir : x, y: armorOrigin[1] };
            if (id === 'battery') a.x += (dir - 1) * (j ? -1.2 : 2.4);
            if (id === 'camp3') a.x += (dir - 1) * 8.2;
            const mode = missile === 'round' ? 4 : missile === 'rocket' || missile === 'micromissile' ? 5 : explosive ? 3 : 2;
            const spread = count > 1 ? (j - (count - 1) / 2) * 0.72 : 0;
            if (u < 1.75) shot(mode, a, b, u, z, missile, spread);
            if (missile === 'torpedo') {
              // 鱼雷入水发射气泡团（不画炮口火焰）
              if (dt < 0.45) {
                const bp = dt / 0.45;
                save(a.x, a.y, 0, z);
                g.globalAlpha = (1 - bp) * 0.78;
                for (let k = 0; k < 5; k++) {
                  circ((k - 2) * 5 * bp, -4 * bp - (k % 2) * 3 * bp, (3.2 + k * 1.1) * (1 - bp * 0.4), '#d8f8ff');
                }
                end();
              }
            } else if (missile === 'qi') {
              // 修真法器/散灵台施法灵光环（不画火药烟雾）
              if (dt < 0.3) {
                const bp = dt / 0.3;
                const pal = qiPalette(id);
                save(a.x, a.y, 0, z);
                g.globalAlpha = (1 - bp) * 0.88;
                g.globalCompositeOperation = 'lighter';
                glow(0, 0, 22 * (0.7 + 0.5 * bp), pal.outer + 'cc');
                oval(0, 0, 14 * out(bp), 14 * out(bp), null, pal.inner, 2.2 * (1 - bp));
                end();
              }
            } else if (missile && energyMissiles.has(missile)) {
              // 聚变/电磁武器炮口无火药黑烟，改为高能聚变闪环
              if (dt < 0.28) {
                const bp = dt / 0.28;
                const col = missile === 'plasma' ? '#ffae38' : missile === 'emp' ? '#c28aff' : '#4cf4ff';
                save(a.x, a.y, 0, z);
                g.globalAlpha = (1 - bp) * 0.92;
                g.globalCompositeOperation = 'lighter';
                glow(0, 0, (missile === 'railgun' ? 30 : 20) * (0.7 + 0.45 * bp), col + 'cc');
                oval(0, 0, (missile === 'railgun' ? 20 : 13) * out(bp), (missile === 'railgun' ? 14 : 10) * out(bp), null, '#ffffff', 2.2 * (1 - bp));
                end();
              }
            } else if (missile === 'micromissile' || missile === 'cryomissile') {
              // 微导弹舱发射尾烟爆发
              if (dt < 0.25) {
                const bp = dt / 0.25;
                save(a.x, a.y, 0, z);
                g.globalAlpha = (1 - bp) * 0.72;
                circ(-4 * bp, -3 * bp, 5 + 7 * bp, missile === 'cryomissile' ? '#b8faff' : '#eef4f8');
                end();
              }
            } else if (mode !== 2 && missile !== 'grenade' && missile !== 'bomb') {
              const tilt =
                missile === 'shell' || missile === 'rocket'
                  ? (pose.bore ?? (missile === 'rocket' ? -0.68 : -0.96))
                  : atan2(b.y - a.y, b.x - a.x);
              const size = missile === 'round' ? 0.45 : missile === 'rocket' ? 0.66 : 1;
              flare(a.x, a.y, tilt, dt, z * size * 0.79);
              powderSmoke(a.x, a.y, missile === 'round' ? dt * 1.75 : dt, size, 32 + j * 13);
            }
          }
        }
      } else if (idx >= 2 && dt >= 0) {
        const a =
          idx === 2
            ? j
              ? { x: 23.65, y: -12.8 }
              : { x: 16, y: -20.4 }
            : idx === 3
              ? rotatedTip(11.4, -12.2, -2, -10, angle)
              : idx === 4
                ? rotatedTip(19.6, -13.7, 0, -9, angle)
                : rotatedTip(6.15, -22.18 + j * 2.3, -8, -8, angle);
        const u = dt / (hit - fire);
        if (u <= 1.8) shot(idx, a, b, u, z, idx === 3 || idx === 4 ? 'ball' : undefined);
        if (idx >= 3) {
          flare(a.x, a.y, idx === 5 ? angle - 0.66 : atan2(b.y - a.y, b.x - a.x), dt, z * (idx === 5 ? 0.53 : 0.85));
          dust(a.x, a.y, dt, 12, 0.55 * z);
          dust(0, 0, dt, 9, 0.7 * z);
        }
      }
      if (age >= 0) {
        if (move && !move.missile && move.id.startsWith('armor_w:')) {
          mechaMeleeHit(move.id.slice('armor_w:'.length), b.x, b.y, age, j * 31 + 8, z);
          continue;
        }
        if (move?.missile === 'railgun') {
          railgunHit(b.x, b.y, age, j * 31 + 8, z);
          continue;
        }
        if (move?.missile === 'laser' || move?.missile === 'fusionpulse') {
          laserHit(b.x, b.y, age, j * 31 + 8, z);
          continue;
        }
        if (move?.missile === 'plasma') {
          plasmaHit(b.x, b.y, age, j * 31 + 8, z);
          continue;
        }
        if (move?.missile === 'emp') {
          empHit(b.x, b.y, age, j * 31 + 8, z);
          continue;
        }
        if (move?.missile === 'cryomissile') {
          cryoHit(b.x, b.y, age, j * 31 + 8, z);
          continue;
        }
        if (move?.missile === 'qi') {
          qiHit(b.x, b.y, age, j * 31 + 8, z, move.id);
          continue;
        }
        if (move?.missile === 'round') {
          if (move.id === 'ind_trenchraider') {
            save(b.x, b.y, 0, z);
            burst(0, 0, age * 1.52, 8, false);
            end();
          } else bulletHit(b.x, b.y, age, j * 31 + 8, z);
          continue;
        }
        save(b.x, b.y, 0, (move?.missile === 'boulder' ? 1.28 : move?.missile === 'micromissile' ? 0.56 : 0.72) * z);
        burst(0, 0, age * 1.32, j * 31 + 8, explosive);
        if (motion.surface === 'water' || motion.surface === 'timber') {
          // 从水线扬起的飞沫和桥面飞屑都有重力下落，受击主体仍由棋盘层显示。
          const water = motion.surface === 'water';
          for (let i = 0; i < 16; i++) {
            const p = age * 1.6 - rnd(19 + i) * 0.13;
            if (p <= 0 || p >= 0.95) continue;
            const x = (rnd(78 + i) - 0.5) * 168 * p,
              y = 34 - p * (90 + 135 * rnd(i)) + 204 * p * p;
            if (y > 39) continue;
            save(x, y, i + p * 8);
            g.globalAlpha = 1 - p;
            if (water) oval(0, 0, 3, 6, i % 2 ? '#b0efff' : '#ffffff');
            else ln(i % 2 ? '#976133' : '#e7be80', 3, -6, 0, 6, 0);
            end();
          }
        } else
          dust(
            0,
            37,
            age * 1.38,
            motion.surface === 'earth' ? 24 : 13,
            motion.surface === 'earth' || explosive ? 1.1 : 0.74,
          );
        end();
      }
    }
    end();
  };
}
