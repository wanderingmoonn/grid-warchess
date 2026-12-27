/**
 * 收容扩展 · 瘦长鬼影（`slender-man`）美术 —— 参考 SCP-096「害羞的人」原作形象。
 *
 * 原作视觉特征：
 * - 身高约 2.38 米、极度消瘦无毛、全身缺乏色素的冷苍白皮肤；
 * - 极不合比例的超长细瘦双臂（垂过膝盖），苍白骨节与修长利爪；
 * - 胸腔塌陷、肋骨与锁骨轮廓明显、微微前倾的瘦高体态；
 * - 标志性的夸张裂开下颌（深黑空洞巨口）、空洞无瞳的深陷眼窝，指尖与口缘带极淡血痕。
 *
 * 坐标系约定（见 `containment/index.ts` 的 `wrapContainmentPainter`）：
 * 原点 = 脚底中心，1 倍大小，y 向上为负；朝右画，朝左由 `opts.facing` 镜像；受光西北、投影东南。
 */
import type { AngledUnitPaintOpts } from '../angled-units.ts';
import { poly, strokeSeg } from '../angled-units-era1.ts';

const PALE = {
  lit: '#eef2f5',      // 受光苍白（西北）
  mid: '#d4dce3',      // 冷白中调
  shade: '#9aa5b0',    // 背光冷灰（右下）
  deep: '#68737f',     // 深凹陷（肋间/锁骨下）
  socket: '#1a1d22',   // 空洞眼窝
  mouth: '#120a0d',    // 夸张张开的深黑巨口
  gum: '#5c262b',      // 口腔边缘暗红
  blood: '#7b2226',    // 指尖/颌角淡血迹
  edge: 'rgba(28, 34, 42, 0.78)',
  edgeSoft: 'rgba(42, 48, 58, 0.45)',
} as const;

function drawShadow(ctx: CanvasRenderingContext2D): void {
  ctx.save();
  ctx.fillStyle = 'rgba(20, 24, 30, 0.30)';
  ctx.beginPath();
  ctx.ellipse(1.8, 0.7, 5.2, 1.9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function paintSlenderMan(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const C = PALE;
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawShadow(ctx);

  // ── 1. 远侧超长左臂（垂至小腿，从肩部一路向下前伸）──
  poly(ctx, [[1.4, -18.8], [2.6, -18.5], [4.3, -10.4], [3.3, -10.5]], C.shade, C.edge, 0.5);
  poly(ctx, [[3.3, -10.5], [4.3, -10.4], [5.8, -3.2], [4.8, -3.4]], C.shade, C.edge, 0.5);
  // 远侧长指爪
  strokeSeg(ctx, 5.3, -3.3, 6.6, -1.5, C.shade, 0.55);
  strokeSeg(ctx, 5.6, -3.2, 7.1, -2.0, C.blood, 0.45);
  strokeSeg(ctx, 4.9, -3.4, 5.9, -1.4, C.shade, 0.5);

  // ── 2. 极细双腿（高挑、膝盖微屈）──
  // 远侧腿
  poly(ctx, [[-1.6, -10.2], [-0.4, -10.2], [-0.9, -4.8], [-2.0, -4.9]], C.shade, C.edge, 0.5);
  poly(ctx, [[-2.0, -4.9], [-0.9, -4.8], [-1.3, -0.3], [-2.3, -0.3]], C.shade, C.edge, 0.5);
  poly(ctx, [[-2.4, -0.4], [-0.6, -0.3], [-0.3, 0.4], [-2.5, 0.4]], C.deep);

  // 近侧腿（受光面 + 背光面）
  poly(ctx, [[0.1, -10.1], [1.4, -10.1], [1.9, -4.6], [0.7, -4.7]], C.mid, C.edge, 0.5);
  poly(ctx, [[0.1, -10.1], [0.8, -10.1], [1.2, -4.7], [0.7, -4.7]], C.lit);
  poly(ctx, [[0.7, -4.7], [1.9, -4.6], [2.2, 0.1], [1.1, 0.1]], C.mid, C.edge, 0.5);
  poly(ctx, [[0.7, -4.7], [1.3, -4.7], [1.5, 0.1], [1.1, 0.1]], C.lit);
  poly(ctx, [[1.0, -0.2], [3.0, -0.1], [3.2, 0.5], [1.0, 0.5]], C.shade, C.edge, 0.45);
  // 膝骨突出高光
  poly(ctx, [[1.0, -5.0], [1.8, -4.9], [1.7, -4.3], [0.9, -4.4]], C.lit);

  // ── 3. 消瘦躯干（微微前倾，塌腹、露肋骨、窄肩）──
  // 骨盆与细腰
  poly(ctx, [[-1.9, -11.4], [1.6, -11.3], [1.4, -9.8], [-1.7, -9.9]], C.mid, C.edge, 0.5);
  poly(ctx, [[-1.3, -14.2], [1.5, -14.0], [1.2, -11.2], [-1.4, -11.3]], C.shade, C.edge, 0.5);
  // 胸腔（前倾）
  poly(ctx, [[-2.0, -19.2], [2.1, -18.9], [1.7, -14.0], [-1.5, -14.2]], C.mid, C.edge, 0.6);
  // 西北受光面
  poly(ctx, [[-2.0, -19.2], [0.2, -19.1], [0.0, -14.1], [-1.5, -14.2]], C.lit);
  // 东南背光面
  poly(ctx, [[0.9, -19.0], [2.1, -18.9], [1.7, -14.0], [0.7, -14.1]], C.shade);
  // 明显肋骨阴影
  strokeSeg(ctx, -1.0, -17.6, 1.3, -17.4, C.deep, 0.45);
  strokeSeg(ctx, -0.9, -16.5, 1.2, -16.3, C.deep, 0.45);
  strokeSeg(ctx, -0.8, -15.4, 1.0, -15.2, C.deep, 0.42);
  // 锁骨
  strokeSeg(ctx, -1.4, -18.8, 1.6, -18.5, C.lit, 0.55);

  // ── 4. 细长前探脖颈与标志性 SCP-096 裂口头颅 ──
  poly(ctx, [[-0.2, -20.9], [1.3, -20.8], [1.1, -18.8], [-0.4, -18.9]], C.mid, C.edge, 0.5);
  // 颅骨上部（光头、冷白、略长）
  ctx.beginPath();
  ctx.ellipse(0.9, -23.0, 2.1, 2.3, 0.08, 0, Math.PI * 2);
  ctx.fillStyle = C.mid;
  ctx.fill();
  ctx.strokeStyle = C.edge;
  ctx.lineWidth = 0.55;
  ctx.stroke();
  // 额顶受光
  ctx.beginPath();
  ctx.ellipse(0.2, -23.9, 1.3, 1.1, -0.3, 0, Math.PI * 2);
  ctx.fillStyle = C.lit;
  ctx.fill();

  // 标志性极度张开的下颌（垂到胸口上方）
  poly(ctx, [[0.6, -21.8], [2.8, -21.6], [2.4, -19.2], [0.7, -19.4]], C.mid, C.edge, 0.55);
  // 深黑空洞巨口
  poly(ctx, [[1.0, -21.9], [2.6, -21.7], [2.2, -19.6], [1.0, -19.8]], C.mouth, C.gum, 0.45);
  // 嘴角极淡血痕
  strokeSeg(ctx, 2.4, -21.2, 2.6, -20.1, C.blood, 0.4);
  // 空洞无瞳的深陷眼窝
  ctx.fillStyle = C.socket;
  ctx.beginPath();
  ctx.ellipse(1.6, -23.0, 0.55, 0.45, 0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(2.55, -22.9, 0.38, 0.42, 0.1, 0, Math.PI * 2);
  ctx.fill();

  // ── 5. 近侧超长右臂（极长、垂到脚踝附近、瘦骨嶙峋）──
  // 上臂
  poly(ctx, [[-1.9, -18.8], [-0.7, -18.7], [-2.2, -10.8], [-3.2, -10.9]], C.mid, C.edge, 0.55);
  poly(ctx, [[-1.9, -18.8], [-1.3, -18.8], [-2.7, -10.8], [-3.2, -10.9]], C.lit);
  // 超长前臂（略往前甩）
  poly(ctx, [[-3.2, -10.9], [-2.2, -10.8], [-0.8, -2.8], [-1.8, -2.9]], C.mid, C.edge, 0.55);
  poly(ctx, [[-3.2, -10.9], [-2.7, -10.9], [-1.3, -2.9], [-1.8, -2.9]], C.lit);
  // 手掌与超长骨爪（带微弱血痕）
  poly(ctx, [[-1.8, -3.0], [-0.7, -2.8], [-0.2, -1.6], [-1.4, -1.7]], C.mid, C.edge, 0.45);
  strokeSeg(ctx, -1.2, -1.7, -1.0, 0.2, C.mid, 0.55);
  strokeSeg(ctx, -0.7, -1.7, -0.2, 0.3, C.blood, 0.5);
  strokeSeg(ctx, -0.3, -1.8, 0.5, -0.1, C.blood, 0.45);

  ctx.restore();
}
