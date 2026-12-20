/**
 * 收容扩展 · 恐怖老人（`horror-elder`）美术 —— 参考 SCP-106「恐怖老人」原作形象重绘。
 *
 * 原作视觉特征：
 * - 极度衰老、秃顶、消瘦的腐朽人形，浑身浸透并滴落**漆黑油亮的腐蚀性粘液**（非亮绿僵尸）；
 * - 脚下渗出一滩不断侵蚀地面的漆黑腐蚀泥潭；
 * - 深陷漆黑的空洞眼窝中透出微弱惨白凝视，嘴角裂开令人不安的**腐牙诡笑**；
 * - 身披被黑泥浸透撕裂的暗色破烂大衣/裹布，佝偻前倾、伸出一只漆黑滴液的枯爪。
 *
 * 坐标系约定（见 `containment/index.ts` 的 `wrapContainmentPainter`）：
 * 原点 = 脚底中心，1 倍大小，y 向上为负；朝右画，朝左由 `opts.facing` 镜像；受光西北、投影东南。
 */
import type { AngledUnitPaintOpts } from '../angled-units.ts';
import { poly, strokeSeg } from '../angled-units-era1.ts';

const SCP106 = {
  puddle: 'rgba(10, 10, 12, 0.72)',
  puddleRim: 'rgba(38, 36, 32, 0.45)',
  skinLit: '#5b584e',      // 被黑泥浸染的枯灰皮（西北受光）
  skinMid: '#37352f',      // 腐朽黑灰中调
  skinShade: '#1d1c19',    // 背光漆黑
  slime: '#111113',        // 漆黑腐蚀粘液
  slimeGloss: '#6e7278',   // 湿滑黑泥高光
  coatLit: '#46433b',      // 破烂腐蚀大衣（受光）
  coatMid: '#2a2824',
  coatShade: '#161513',
  eyePin: '#d8dcd0',       // 黑眼窝中一点微弱惨白瞳光
  tooth: '#c8be98',        // 泛黄腐牙
  edge: 'rgba(8, 8, 10, 0.88)',
} as const;

function drawCorrosivePuddle(ctx: CanvasRenderingContext2D): void {
  ctx.save();
  // 脚下漆黑腐蚀泥潭（替代普通投影）
  ctx.fillStyle = SCP106.puddle;
  ctx.beginPath();
  ctx.ellipse(1.2, 0.7, 6.8, 2.5, 0.05, 0, Math.PI * 2);
  ctx.fill();
  // 泥潭边缘微弱油亮反光
  ctx.strokeStyle = SCP106.puddleRim;
  ctx.lineWidth = 0.55;
  ctx.beginPath();
  ctx.ellipse(0.6, 0.5, 5.2, 1.7, 0.05, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

export function paintHorrorElder(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const C = SCP106;
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawCorrosivePuddle(ctx);

  // ── 1. 远侧手臂（枯瘦漆黑，垂在身前滴落黑泥）──
  poly(ctx, [[1.2, -15.4], [2.4, -15.0], [3.6, -10.8], [2.5, -10.9]], C.skinShade, C.edge, 0.5);
  poly(ctx, [[2.5, -10.9], [3.6, -10.8], [5.8, -9.8], [5.2, -8.8]], C.slime, C.edge, 0.5);
  // 枯黑手指与滴落的黑泥丝
  strokeSeg(ctx, 5.5, -9.4, 7.0, -9.2, C.slime, 0.55);
  strokeSeg(ctx, 5.4, -9.0, 6.7, -8.3, C.slime, 0.5);
  strokeSeg(ctx, 5.6, -8.8, 5.6, -5.6, C.slime, 0.45);

  // ── 2. 双腿（被黑泥裹覆的瘦腿与破靴）──
  poly(ctx, [[-2.1, -8.0], [-0.5, -8.0], [-1.0, -0.3], [-2.5, -0.3]], C.coatShade, C.edge, 0.5);
  poly(ctx, [[-2.6, -0.4], [-0.5, -0.3], [-0.4, 0.5], [-2.7, 0.4]], C.slime);
  poly(ctx, [[0.1, -8.0], [1.9, -7.9], [2.2, 0.1], [0.6, 0.1]], C.coatMid, C.edge, 0.5);
  poly(ctx, [[0.1, -8.0], [0.9, -8.0], [1.2, 0.1], [0.6, 0.1]], C.coatLit);
  poly(ctx, [[0.5, -0.2], [2.9, -0.1], [3.0, 0.6], [0.5, 0.6]], C.slime);

  // ── 3. 佝偻躯干与被腐蚀的破烂长衣 ──
  const lean = 1.0;
  // 破烂大衣主体（垂至小腿，下摆撕裂并滴落黑泥）
  poly(ctx, [
    [-3.2 + lean * 0.6, -16.0], [2.7 + lean * 0.6, -15.4],
    [3.1, -6.2], [1.9, -7.2], [0.9, -5.2], [-0.5, -7.0], [-1.8, -5.0], [-3.2, -6.4],
  ], C.coatMid, C.edge, 0.65);
  // 大衣受光面（西北）
  poly(ctx, [[-3.2 + lean * 0.6, -16.0], [-0.2 + lean * 0.6, -15.7], [-0.6, -6.6], [-3.2, -6.4]], C.coatLit);
  // 大衣背光面与黑泥浸染
  poly(ctx, [[0.8 + lean * 0.6, -15.5], [2.7 + lean * 0.6, -15.4], [3.1, -6.2], [1.1, -6.5]], C.coatShade);
  // 滴落的漆黑腐蚀粘液条
  strokeSeg(ctx, -2.2, -5.8, -2.2, -2.0, C.slime, 0.55);
  strokeSeg(ctx, 1.0, -5.4, 1.0, -2.4, C.slime, 0.5);
  // 油亮粘液反光点
  strokeSeg(ctx, -1.8, -14.2, -1.2, -11.2, C.slimeGloss, 0.45);

  // ── 4. 秃顶腐朽头颅（SCP-106 标志性深黑眼窝 + 诡异咧嘴腐牙）──
  poly(ctx, [[0.2 + lean, -17.0], [1.9 + lean, -16.8], [1.7 + lean, -15.3], [0.1 + lean, -15.4]], C.skinShade);
  ctx.beginPath();
  ctx.ellipse(1.1 + lean, -18.8, 2.35, 2.65, 0.14, 0, Math.PI * 2);
  ctx.fillStyle = C.skinMid;
  ctx.fill();
  ctx.strokeStyle = C.edge;
  ctx.lineWidth = 0.6;
  ctx.stroke();
  // 秃顶油亮受光（西北）
  ctx.beginPath();
  ctx.ellipse(0.4 + lean, -20.0, 1.45, 1.15, -0.25, 0, Math.PI * 2);
  ctx.fillStyle = C.skinLit;
  ctx.fill();
  // 额头黑泥高光
  ctx.beginPath();
  ctx.ellipse(0.2 + lean, -20.4, 0.55, 0.35, -0.3, 0, Math.PI * 2);
  ctx.fillStyle = C.slimeGloss;
  ctx.fill();

  // 深陷漆黑眼窝 + 微弱惨白凝视
  ctx.fillStyle = C.slime;
  ctx.beginPath();
  ctx.ellipse(1.8 + lean, -18.9, 0.65, 0.52, 0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(2.9 + lean, -18.8, 0.45, 0.46, 0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = C.eyePin;
  ctx.fillRect(1.75 + lean, -19.05, 0.35, 0.35);
  ctx.fillRect(2.8 + lean, -18.95, 0.3, 0.3);

  // 标志性咧嘴腐牙诡笑
  poly(ctx, [[1.3 + lean, -17.4], [3.1 + lean, -17.6], [2.9 + lean, -16.8], [1.4 + lean, -16.7]], C.slime);
  strokeSeg(ctx, 1.6 + lean, -17.1, 2.8 + lean, -17.2, C.tooth, 0.42);

  // ── 5. 近侧枯黑手臂（微微抬起抓握，指尖滴落黑泥）──
  poly(ctx, [[-2.5 + lean * 0.6, -15.4], [-1.1 + lean * 0.6, -15.3], [-1.6, -10.8], [-2.9, -10.9]], C.coatMid, C.edge, 0.55);
  poly(ctx, [[-2.9, -10.9], [-1.6, -10.8], [0.8, -8.8], [0.0, -7.8]], C.skinMid, C.edge, 0.55);
  poly(ctx, [[0.0, -8.8], [1.4, -8.5], [1.5, -7.5], [0.1, -7.7]], C.slime, C.edge, 0.45);
  strokeSeg(ctx, 1.2, -8.4, 2.7, -8.2, C.slime, 0.55);
  strokeSeg(ctx, 1.3, -7.9, 2.5, -7.2, C.slime, 0.5);
  strokeSeg(ctx, 1.5, -7.6, 1.5, -4.6, C.slime, 0.45);

  ctx.restore();
}
