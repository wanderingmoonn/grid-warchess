/**
 * 收容扩展 · 弹力球（`bouncy-ball`）美术 —— 参考 SCP-018「超级弹力球」原作形象绘制。
 *
 * 原作视觉特征：
 * - 经典高弹性聚丁二烯橡胶超级弹力球（亮朱红/炽橙光泽胶球），表面带清晰模压赤道合模缝线与强镜面高光；
 * - 随 `opts.time` 做富有弹性的高频微跳与底部接触影联动缩放；
 * - 读取 `custom['bouncy-ball']?.speed`：撞击加速后自动增强外围动能残影弧与炽橙冲击光晕。
 *
 * 坐标系约定：原点 = 脚底中心，1 倍大小，y 向上为负，朝右画（`opts.facing` ±1 镜像），西北受光。
 */
import type { AngledUnitPaintOpts } from '../angled-units.ts';

interface BouncyUnitLike {
  custom?: {
    'bouncy-ball'?: {
      speed?: number;
    };
  };
}

export function paintBouncyBall(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const t = opts.time ?? 0;
  const speed = (opts.unit as BouncyUnitLike | undefined)?.custom?.['bouncy-ball']?.speed ?? 2;
  const energy = Math.min(1, Math.max(0, Math.log2(Math.max(2, speed)) / 5));

  // 弹性上下微跳（取 |sin| 模拟重力抛物线触地反弹质感）
  const phase = (t * (2.6 + energy * 1.8)) % Math.PI;
  const bounce = Math.sin(phase);
  const cy = -7.2 - bounce * (3.4 + energy * 1.8);
  const r = 5.4;
  // 触地瞬间轻微压扁拉伸（squash & stretch）
  const squash = bounce < 0.16 ? 1 + (0.16 - bounce) * 0.75 : 1 - bounce * 0.04;
  const stretch = 1 / squash;

  ctx.save();
  ctx.scale(opts.facing, 1);

  // 1. 地面接触阴影（球跳得越高影越淡越小）
  const shadowScale = 1 - bounce * 0.32;
  ctx.fillStyle = `rgba(18, 12, 8, ${(0.42 * shadowScale).toFixed(2)})`;
  ctx.beginPath();
  ctx.ellipse(0.6, 0.5, 5.2 * shadowScale, 1.9 * shadowScale, 0, 0, Math.PI * 2);
  ctx.fill();

  // 2. 高速动能外圈波纹与拖尾残影弧
  ctx.save();
  ctx.strokeStyle = `rgba(249, 115, 22, ${(0.28 + energy * 0.42).toFixed(2)})`;
  ctx.lineWidth = 0.8 + energy * 0.6;
  ctx.beginPath();
  ctx.arc(-1.8 - energy * 1.5, cy + 1.2, r * 0.92, Math.PI * 0.65, Math.PI * 1.38);
  ctx.stroke();

  if (energy > 0.15) {
    ctx.strokeStyle = `rgba(254, 215, 170, ${(0.22 + energy * 0.35).toFixed(2)})`;
    ctx.lineWidth = 0.65;
    ctx.beginPath();
    ctx.arc(-3.2 - energy * 2.2, cy + 2.0, r * 0.78, Math.PI * 0.72, Math.PI * 1.3);
    ctx.stroke();
  }
  ctx.restore();

  // 3. 球体主体（聚丁二烯亮朱红/炽橙橡胶球）
  ctx.save();
  ctx.translate(0, cy);
  ctx.scale(squash, stretch);

  // 球体径向光影（西北高光 → 炽红中调 → 东南深暗红）
  const grad = ctx.createRadialGradient(-r * 0.36, -r * 0.38, r * 0.12, 0, 0, r * 1.05);
  grad.addColorStop(0, '#ffedd5');
  grad.addColorStop(0.18, '#fb923c');
  grad.addColorStop(0.55, '#dc2626');
  grad.addColorStop(0.86, '#991b1b');
  grad.addColorStop(1, '#450a0a');

  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();

  // 模压赤道合模缝线（随时间自转微倾）
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, r - 0.3, 0, Math.PI * 2);
  ctx.clip();

  const spinTilt = -0.35 + Math.sin(t * 2.1) * 0.22;
  ctx.rotate(spinTilt);
  ctx.strokeStyle = 'rgba(255, 237, 213, 0.38)';
  ctx.lineWidth = 0.65;
  ctx.beginPath();
  ctx.ellipse(0, 0.3, r * 1.02, r * 0.34, 0, 0, Math.PI * 2);
  ctx.stroke();

  // 橡胶细腻纹理暗斑点
  ctx.fillStyle = 'rgba(127, 29, 29, 0.32)';
  ctx.beginPath();
  ctx.arc(1.9, 1.5, 1.1, 0, Math.PI * 2);
  ctx.arc(-2.2, 2.1, 0.85, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 强镜面高光（橡胶质感关键）
  ctx.fillStyle = 'rgba(255, 250, 240, 0.82)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.34, -r * 0.38, 1.85, 1.05, -0.58, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.beginPath();
  ctx.arc(-r * 0.42, -r * 0.44, 0.65, 0, Math.PI * 2);
  ctx.fill();

  // 东南环境暖反光
  ctx.strokeStyle = 'rgba(253, 186, 116, 0.45)';
  ctx.lineWidth = 0.65;
  ctx.beginPath();
  ctx.arc(0, 0, r - 0.55, 0.15, 1.25);
  ctx.stroke();

  // 精致外轮廓
  ctx.strokeStyle = 'rgba(38, 12, 8, 0.85)';
  ctx.lineWidth = 0.55;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();
  ctx.restore();
}
