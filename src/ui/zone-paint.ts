import { zoneStyles, type ZoneEdge } from './level-zones.ts';

type Point = readonly [number, number];

/** 四条边按地形顶面顺序各取 1、2 或 3 段。只画边界，不新增命中面或遮挡移动格。 */
export function paintObjectiveEdge(ctx: CanvasRenderingContext2D, rim: readonly Point[], mark: ZoneEdge): void {
  const step = rim.length / 4;
  if (!Number.isInteger(step) || !step) return;
  const [x, y] = rim[0]!, [ex, ey] = rim[step]!, [sx, sy] = rim[3 * step]!;
  const scale = (Math.hypot(ex - x, ey - y) + Math.hypot(sx - x, sy - y)) / 2;
  const weight = Math.max(1.5, Math.min(3.6, scale * 0.084));
  const { kind } = mark.zone;
  const { color } = zoneStyles[kind];
  const danger = kind === 'avoid';
  const dashed = danger || kind === 'blast';
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const side of mark.sides) {
    const start = side * step;
    const a = rim[start]!, b = rim[(start + step) % rim.length]!;
    const inner = rim[(start + 3 * step) % rim.length]!;
    const insetX = (inner[0] - a[0]) * 0.065, insetY = (inner[1] - a[1]) * 0.065;
    ctx.moveTo(a[0] + insetX, a[1] + insetY);
    for (let k = 1; k <= step; k++) {
      const p = rim[(start + k) % rim.length]!;
      ctx.lineTo(p[0] + insetX, p[1] + insetY);
    }
    // 斜线只伸进禁停区，旋转后仍可辨认边界的哪一侧不能停。
    if (danger) {
      const dx = b[0] - a[0], dy = b[1] - a[1];
      for (const t of [0.3, 0.79]) {
        ctx.moveTo(a[0] + t * dx + insetX, a[1] + t * dy + insetY);
        ctx.lineTo(a[0] + (t - 0.15) * dx + 3.5 * insetX, a[1] + (t - 0.15) * dy + 3.5 * insetY);
      }
    }
  }
  ctx.lineWidth = weight + 1.7;
  ctx.strokeStyle = '#fffae6';
  ctx.stroke();
  ctx.lineWidth = weight;
  ctx.strokeStyle = color;
  if (dashed) ctx.setLineDash([scale * 0.29, scale * 0.12]);
  ctx.stroke();
  if (mark.badge && kind !== 'blast') {
    // 徽记始终朝向玩家。用路径绘制，避免字体缺字或不同系统把旗帜替换成彩色表情。
    const size = Math.min(20, Math.max(9, scale * 0.53));
    ctx.translate(x + (ex + sx - x * 2) * 0.36, y + (ey + sy - y * 2) * 0.36);
    ctx.scale(size / 20, size / 20);
    ctx.setLineDash([]);
    ctx.lineWidth = 1.5;
    ctx.fillStyle = color;
    ctx.strokeStyle = '#fffbea';
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.fillStyle = '#fffbea';
    if (kind === 'tide') {
      ctx.lineWidth = 1.7;
      for (const dy of [-2, 2]) {
        ctx.moveTo(-6, dy);
        ctx.lineTo(-3, dy - 1.6);
        ctx.lineTo(3, dy + 1.6);
        ctx.lineTo(6, dy);
      }
      ctx.stroke();
    } else if (kind === 'avoid') {
      ctx.lineWidth = 2;
      ctx.arc(0, 0, 6, 0, Math.PI * 2);
      ctx.moveTo(-4, 4);
      ctx.lineTo(4, -4);
      ctx.stroke();
    } else {
      const shape = kind === 'arrive' ? [[-5, 7], [-5, -7], [7, -4], [-3, 1], [-3, 7]]
        : kind === 'guard' ? [[-5, -5], [0, -7], [5, -5], [5, 2], [0, 7], [-5, 2]]
        : [[0, -7], [6, 0], [0, 7], [-6, 0]];
      for (const [px, py] of shape) ctx.lineTo(px!, py!);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
}
