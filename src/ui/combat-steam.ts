// 蒸汽时代共用战斗时钟。画笔和弹道从同一个炮耳、肩点和枪口取坐标。
import type { AngledUnitPaintOpts } from './angled-units.ts';
import type { CombatPose } from './combat-art.ts';
import { close, ranged, type JointMove } from './combat-joints.ts';

type Point = [number, number];
interface Mount {
  pivot: Point;
  recoil: number;
  elevation?: number;
  limit: number;
  axis: number;
}
const mounts = new Map<string, Mount>();
export function mounted(move: JointMove, pivot: Point, recoil: number, limit = 0.93, elevation?: number) {
  if (!move.origin) throw new Error('缺少枪炮发射点 ' + move.id);
  const axis = Math.atan2(move.origin[1] - pivot[1], move.origin[0] - pivot[0]);
  mounts.set(move.id, { pivot, recoil, limit, elevation, axis });
  return move;
}
// interval 始终是最后一发的偏移，反击等整串打完再起步。
export function burst(id: string, origin: Point, fire: number, count: number) {
  return { ...ranged(id, 'round', origin, fire, 0.115), interval: (count - 1) * 0.135, volley: count };
}
export const steamMoves: JointMove[] = [
  ranged('rifleman', 'round', [7.82, -15.32], 0.84, 0.115, [15.04, -9.98]),
  mounted(burst('mg', [15.8, -9.3], 0.69, 3), [4.3, -8.3], 0.78, 0.66),
  mounted(burst('armoredcar', [11.4, -15.4], 0.74, 2), [0, -14], 0.65, 0.85),
  mounted(burst('ind_pillbox', [10.8, -5.6], 0.59, 3), [1.6, -6.2], 0.63, 0.5),
  mounted(ranged('ind_trenchraider', 'round', [14.37, -11.73], 0.96, 0.12), [3, -10.75], 1, 1.1),
  mounted(ranged('ind_flamethrower', 'flame', [11.4, -13.8], 0.72, 0.4), [1.2, -13], 0, 1.12),
  mounted(ranged('ind_gas', 'gas', [12.41, -11.73], 0.79, 0.64), [3, -11.14], 0, 1.05),
  mounted(ranged('ironclad', 'ball', [17.8, -10.8], 1.01, 0.36, [17.4, -8.6]), [5.4, -7.3], 1.35, 0.62),
  mounted(ranged('ind_landship', 'ball', [14.8, -8.8], 0.96, 0.29), [2.1, -7.6], 1.5, 0.58),
  mounted(ranged('fortress', 'ball', [14.4, -16.8], 0.94, 0.34), [0, -14], 1.3, 0.62),
  mounted(ranged('ind_railwaygun', 'shell', [17.4, -24.2], 1.24, 1.09), [-3, -13.1], 3.65, 0.6, -0.24),
  mounted(ranged('ind_howitzer', 'shell', [11.4, -18.5], 1.02, 0.87), [-1.5, -10.5], 2.8, 0.6, -0.31),
  mounted(ranged('ind_trenchmortar', 'shell', [7.1, -17.6], 0.91, 1.02), [0, -1], 1.3, 0.6, -0.1),
  ranged('camp4', 'round', [-4, -7.6], 0.66, 0.12),
  ranged('arsenal', 'round', [2, -5.4], 0.74, 0.12),
  ranged('ind_steelworks', 'round', [4, -5.5], 0.76, 0.12),
  close('agribusiness', 14, 1.13, 1.12),
  close('foreman', 10, 1.13, 1.03),
  close('mine-sweeper', 14, 0.97, 0.97),
  close('ind_sapper', 14, 1.14, 1.04),
  close('ind_wire', 0, 0.5, 0.68, 0.16),
];

export function steamAim(move: JointMove, pose: CombatPose, tx: number, ty: number, t: number, offsets: number[]) {
  const mount = mounts.get(move.id);
  if (!mount || !move.origin) return;
  const {
    pivot: [x, y],
    limit,
    axis: base,
  } = mount;
  const origin = move.origin;
  const angle = mount.elevation ?? Math.max(-limit, Math.min(limit, Math.atan2(ty - y, tx - x) - base));
  const clamp = (p: number) => Math.max(0, Math.min(1, p));
  const ease = (p: number) => clamp(p) ** 2 * (3 - 2 * clamp(p));
  const hold = move.missile === 'gas' || move.missile === 'flame' ? move.hit + 0.52 : move.fire + move.interval + 0.15;
  pose.bore = base + angle;
  pose.turn = angle * ease(t / (move.fire * 0.88)) * (1 - ease((t - hold) / (move.end - hold)));
  pose.kick = 0;
  for (const offset of offsets) {
    const age = t - move.fire - offset;
    pose.kick += ease(age / 0.042) * (1 - ease((age - 0.042) / (move.volley ? 0.092 : 0.34)));
  }
  // 击发位置不随复进机往返。双管舰炮共享炮塔，各自保留膛口偏移。
  return offsets.map((_, i) => {
    const [a, b] = (i && move.second) || origin;
    return {
      x: x + (a - x) * Math.cos(angle) - (b - y) * Math.sin(angle),
      y: y + (a - x) * Math.sin(angle) + (b - y) * Math.cos(angle),
    };
  });
}

// 调用处包裹整组炮塔与武器，底盘和炮架不随之转动。
export function trainGun(c: CanvasRenderingContext2D, o: AngledUnitPaintOpts) {
  const mount = mounts.get(o.typeId);
  if (!mount) return;
  const [x, y] = mount.pivot;
  if (
    o.typeId === 'fortress' ||
    o.typeId === 'mod_mgbunker' ||
    o.typeId === 'bunker' ||
    o.typeId === 'ct_pillbox' ||
    o.typeId === 'cnt_bunker'
  )
    c.scale(o.pose?.side ?? 1, 1);
  const turn = o.pose?.turn ?? 0;
  const kick = (o.pose?.kick ?? 0) * mount.recoil;
  c.translate(x, y);
  c.rotate(turn + (o.idle?.sway ?? 0) * 0.038);
  c.translate(-x - kick * Math.cos(mount.axis), -y - kick * Math.sin(mount.axis));
}

export function wheelMark(c: CanvasRenderingContext2D, x: number, y: number, r: number, distance: number) {
  if (!distance) return;
  const a = distance / r;
  c.fillStyle = '#dec48b';
  c.beginPath();
  c.arc(x + 0.56 * r * Math.cos(a), y + 0.56 * r * Math.sin(a), 0.43, 0, Math.PI * 2);
  c.fill();
}

export function steamCloud(c: CanvasRenderingContext2D, o: AngledUnitPaintOpts, x: number, y: number, direction = 1) {
  const phase = o.idle?.smoke ?? (o.march?.travel ?? 0) * 0.035;
  c.save();
  for (let i = 0; i < 4; i++) {
    const p = (phase + i * 0.25 + Math.abs(x) * 0.13) % 1;
    c.fillStyle = 'rgba(243,244,238,' + 0.76 * (1 - p * p) + ')';
    c.beginPath();
    c.arc(x + direction * (6 * p * p + (o.idle?.wind ?? 0) * p), y - 1 - 8 * p, 1.3 + 1.95 * p, 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}

// 火束有发亮的芯和翻卷的外焰，气雾由喷口向外展开，停喷后继续飘散。
export function spray(
  c: CanvasRenderingContext2D,
  gas: boolean,
  a: { x: number; y: number },
  b: { x: number; y: number },
  dt: number,
  flight: number,
) {
  if (dt < 0 || dt > flight + 0.84) return;
  const dx = b.x - a.x,
    dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  const head = Math.min(1, dt / flight),
    tail = Math.max(0, (dt - 0.56) / flight);
  c.save();
  c.translate(a.x, a.y);
  c.rotate(Math.atan2(dy, dx));
  c.lineCap = 'round';
  if (!gas && tail < head) {
    for (const [color, width] of [
      ['#d84417', 4.2],
      ['#ffac24', 2.9],
      ['#fff6a0', 1.25],
    ] as const) {
      c.beginPath();
      c.moveTo(tail * length, 0);
      for (let i = 1; i <= 16; i++) {
        const p = tail + ((head - tail) * i) / 16;
        c.lineTo(length * p, p * 1.35 * Math.sin(32 * p - 40 * dt));
      }
      c.lineWidth = width;
      c.strokeStyle = color;
      c.stroke();
    }
  }
  for (let i = 0; i < 36; i++) {
    const age = dt - i * 0.016,
      p = age / flight;
    if (p < 0 || age > flight + 0.28) continue;
    const u = Math.min(1, p),
      f = Math.max(0, (age - flight) / 0.28);
    const spread = (gas ? 7 : 3.5) * u;
    const x = u * length + Math.cos(i * 5.2) * spread * 0.48;
    const y = spread * Math.sin(i * 6.91 + dt * 4) * (1 + f);
    c.globalAlpha = (gas ? 0.46 : 0.82) * (1 - f);
    c.fillStyle = gas ? ['#759a28', '#b6da48', '#e5f984'][i % 3] : ['#f85313', '#ffac18', '#fff197'][i % 3];
    c.beginPath();
    c.arc(x, y, (0.52 + spread * (0.41 + 0.22 * Math.cos(i))) * (1 + f), 0, Math.PI * 2);
    c.fill();
  }
  c.restore();
}
