/**
 * 收容扩展 · 第五只「否决，人类」（`chicken-human`）与「卵」（`chicken-egg`）美术 ——
 * 参考 SCP-3199「否决，人类」原作形象重绘。
 *
 * 原作视觉特征：
 * - **否决，人类（SCP-3199）**：
 *   - 身高近 3 米、全身无毛无羽的苍白肉粉色/病态灰白人形禽类畸形体；
 *   - 细长前探且带松弛褶皱的脖颈，类人光头、极大空洞黑眼、无鼻、宽大无唇裂口；
 *   - 膨大下垂的惨白产卵腹部，配细瘦反关节（趾行）鸟爪双腿与三趾利爪；
 *   - 两侧垂落退化无羽的肉翅小臂与骨爪。
 * - **卵（SCP-3199-A 卵）**：
 *   - 橡胶质惨白/灰白钙化巨卵，表面带微弱半透明淡粉脉络与隐约暗影胚胎轮廓，底部浸在一滩粘稠蛋清粘液中。
 *
 * 坐标系约定（见 `containment/index.ts` 的 `wrapContainmentPainter`）：
 * 原点 = 脚底中心，1 倍大小，y 向上为负；朝右画，朝左由 `opts.facing` 镜像；受光西北、投影东南。
 */
import type { AngledUnitPaintOpts } from '../angled-units.ts';
import { poly, strokeSeg } from '../angled-units-era1.ts';

const SCP3199 = {
  skinLit: '#efe2da',      // 病态惨白肉粉（西北受光）
  skinMid: '#d5bfb5',      // 中调无毛肉粉
  skinShade: '#a48b82',    // 背光灰褐肉色
  skinDeep: '#765e57',     // 褶皱与阴影
  bellyLit: '#f3e7e0',     // 膨大垂腹受光
  eye: '#151214',          // 空洞漆黑大眼
  eyeGlint: '#c9c2be',
  mouth: '#4a1b1f',        // 宽大无唇裂口
  claw: '#8a7e6e',         // 角质鸟爪
  eggLit: '#f5efe6',       // 橡胶质白卵受光
  eggMid: '#ded4c5',
  eggShade: '#b4a694',
  eggVein: 'rgba(164, 92, 92, 0.34)',
  mucus: 'rgba(186, 176, 140, 0.45)',
  edge: 'rgba(42, 32, 30, 0.78)',
} as const;

function drawGroundShadow(ctx: CanvasRenderingContext2D, rx: number, ry: number): void {
  ctx.save();
  ctx.fillStyle = 'rgba(28, 22, 20, 0.32)';
  ctx.beginPath();
  ctx.ellipse(1.2, 0.8, rx, ry, 0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** 否决，人类之卵（SCP-3199-A 橡胶质惨白巨卵 + 底部粘液） */
export function paintChickenEgg(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const C = SCP3199;
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 10.2, 3.8);

  // 底部粘稠蛋清/粘液滩
  ctx.fillStyle = C.mucus;
  ctx.beginPath();
  ctx.ellipse(0.4, 0.6, 9.2, 3.0, 0.05, 0, Math.PI * 2);
  ctx.fill();

  const outline = (): void => {
    ctx.beginPath();
    ctx.moveTo(-7.8, -1.0);
    ctx.bezierCurveTo(-9.0, -10.0, -5.2, -19.2, 0.0, -19.8);
    ctx.bezierCurveTo(5.2, -19.2, 9.0, -10.0, 7.8, -1.0);
    ctx.quadraticCurveTo(0.0, 2.2, -7.8, -1.0);
    ctx.closePath();
  };

  outline();
  ctx.fillStyle = C.eggMid;
  ctx.fill();

  ctx.save();
  outline();
  ctx.clip();
  // 西北受光面
  ctx.beginPath();
  ctx.moveTo(-9.5, -20.5);
  ctx.bezierCurveTo(-10.5, -11.5, -7.2, -3.8, -2.6, 1.8);
  ctx.lineTo(-9.5, 2.5);
  ctx.closePath();
  ctx.fillStyle = C.eggLit;
  ctx.fill();
  // 东南背光面
  ctx.beginPath();
  ctx.moveTo(4.0, -19.5);
  ctx.bezierCurveTo(8.5, -11.0, 9.2, -3.0, 7.6, 2.0);
  ctx.lineTo(1.2, 2.2);
  ctx.bezierCurveTo(4.4, -3.4, 5.2, -11.2, 2.6, -18.5);
  ctx.closePath();
  ctx.fillStyle = C.eggShade;
  ctx.fill();
  // 内部隐约可见的暗影胚胎轮廓
  ctx.fillStyle = 'rgba(92, 66, 62, 0.16)';
  ctx.beginPath();
  ctx.ellipse(0.6, -8.8, 3.4, 4.6, 0.2, 0, Math.PI * 2);
  ctx.fill();
  // 蛋壳表面微弱淡粉有机脉络
  strokeSeg(ctx, -3.2, -13.5, -1.0, -9.2, C.eggVein, 0.45);
  strokeSeg(ctx, -1.0, -9.2, 1.8, -6.5, C.eggVein, 0.4);
  strokeSeg(ctx, 2.4, -12.0, 0.8, -8.4, C.eggVein, 0.4);
  // 湿润橡胶质高光弧
  ctx.beginPath();
  ctx.ellipse(-3.6, -12.2, 1.7, 4.0, 0.45, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.62)';
  ctx.fill();
  ctx.restore();

  outline();
  ctx.strokeStyle = C.edge;
  ctx.lineWidth = 0.65;
  ctx.stroke();

  ctx.restore();
}

/** 否决，人类（SCP-3199 本体：无毛肉粉人形禽类畸形体） */
export function paintChickenHuman(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const C = SCP3199;
  ctx.save();
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 6.2, 2.2);

  // ── 1. 远侧反关节鸟腿（细瘦骨感、三趾爪）──
  poly(ctx, [[-1.4, -8.4], [-0.1, -8.4], [-2.2, -4.4], [-3.2, -4.5]], C.skinShade, C.edge, 0.5);
  poly(ctx, [[-3.2, -4.5], [-2.2, -4.4], [-1.0, -0.2], [-1.9, -0.2]], C.skinShade, C.edge, 0.5);
  strokeSeg(ctx, -1.4, -0.2, 0.4, 0.3, C.claw, 0.55);
  strokeSeg(ctx, -1.6, -0.1, -2.8, 0.3, C.claw, 0.5);

  // ── 2. 远侧退化无羽翼臂 ──
  poly(ctx, [[1.8, -14.8], [3.4, -14.2], [4.6, -10.8], [3.4, -10.6]], C.skinShade, C.edge, 0.48);
  strokeSeg(ctx, 4.1, -10.7, 5.0, -9.6, C.claw, 0.45);

  // ── 3. 膨大下垂的产卵躯干（上窄下肥，典型 SCP-3199 轮廓）──
  ctx.beginPath();
  ctx.moveTo(-2.6, -16.4);
  ctx.bezierCurveTo(-4.4, -13.2, -4.8, -8.2, -1.8, -6.8);
  ctx.bezierCurveTo(1.6, -5.4, 4.2, -7.8, 3.6, -11.4);
  ctx.bezierCurveTo(3.2, -13.8, 1.8, -15.8, 0.6, -16.6);
  ctx.closePath();
  ctx.fillStyle = C.skinMid;
  ctx.fill();
  ctx.strokeStyle = C.edge;
  ctx.lineWidth = 0.65;
  ctx.stroke();
  // 西北受光面（饱满垂腹亮面）
  ctx.beginPath();
  ctx.ellipse(-1.4, -10.6, 2.2, 3.4, 0.25, 0, Math.PI * 2);
  ctx.fillStyle = C.bellyLit;
  ctx.fill();
  // 腹部皮肤褶皱阴影
  strokeSeg(ctx, -2.0, -8.0, 2.2, -7.6, C.skinDeep, 0.45);
  strokeSeg(ctx, -1.4, -13.6, 1.6, -13.2, C.skinShade, 0.42);

  // ── 4. 近侧反关节鸟腿（大腿斜后 -> 踝关节折前 -> 三趾利爪）──
  poly(ctx, [[-0.4, -8.2], [1.2, -8.2], [-0.4, -4.2], [-1.6, -4.3]], C.skinMid, C.edge, 0.55);
  poly(ctx, [[-0.4, -8.2], [0.4, -8.2], [-1.0, -4.2], [-1.6, -4.3]], C.skinLit);
  poly(ctx, [[-1.6, -4.3], [-0.4, -4.2], [1.4, -0.1], [0.4, -0.1]], C.skinMid, C.edge, 0.55);
  poly(ctx, [[-1.6, -4.3], [-1.0, -4.3], [0.8, -0.1], [0.4, -0.1]], C.skinLit);
  // 三趾张开的鸟爪
  strokeSeg(ctx, 1.0, -0.1, 3.0, 0.4, C.claw, 0.6);
  strokeSeg(ctx, 0.8, 0.0, 2.4, 0.8, C.claw, 0.55);
  strokeSeg(ctx, 0.5, -0.1, -1.0, 0.4, C.claw, 0.5);

  // ── 5. 细长前探且带褶皱的脖颈 + 类人光头（SCP-3199 核心恐怖点）──
  poly(ctx, [[-1.2, -16.2], [0.8, -16.0], [2.4, -20.2], [0.8, -20.6]], C.skinMid, C.edge, 0.55);
  poly(ctx, [[-1.2, -16.2], [-0.2, -16.1], [1.5, -20.4], [0.8, -20.6]], C.skinLit);
  // 颈部松弛褶皱
  strokeSeg(ctx, 0.0, -17.6, 1.4, -17.2, C.skinDeep, 0.42);
  strokeSeg(ctx, 0.5, -18.9, 1.9, -18.5, C.skinDeep, 0.42);

  // 类人无毛惨白头颅（略微前伸低垂凝视）
  ctx.beginPath();
  ctx.ellipse(2.6, -21.6, 2.3, 2.4, 0.22, 0, Math.PI * 2);
  ctx.fillStyle = C.skinMid;
  ctx.fill();
  ctx.strokeStyle = C.edge;
  ctx.lineWidth = 0.6;
  ctx.stroke();
  // 额顶受光
  ctx.beginPath();
  ctx.ellipse(2.0, -22.7, 1.4, 1.0, -0.2, 0, Math.PI * 2);
  ctx.fillStyle = C.skinLit;
  ctx.fill();
  // 极大空洞漆黑双眼（无鼻）
  ctx.fillStyle = C.eye;
  ctx.beginPath();
  ctx.ellipse(3.3, -21.7, 0.62, 0.55, 0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(4.45, -21.5, 0.42, 0.48, 0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = C.eyeGlint;
  ctx.fillRect(3.15, -21.95, 0.28, 0.25);
  // 宽大无唇裂口
  poly(ctx, [[2.6, -20.3], [4.6, -20.2], [4.2, -19.5], [2.7, -19.6]], C.mouth);

  // ── 6. 近侧退化无羽肉翅小臂（垂在腹侧，末端带小骨爪）──
  poly(ctx, [[-2.4, -15.4], [-1.0, -15.2], [-2.2, -11.2], [-3.4, -11.4]], C.skinMid, C.edge, 0.52);
  poly(ctx, [[-3.4, -11.4], [-2.2, -11.2], [-0.8, -9.2], [-1.8, -9.0]], C.skinLit, C.edge, 0.5);
  strokeSeg(ctx, -1.2, -9.1, -0.3, -8.1, C.claw, 0.5);
  strokeSeg(ctx, -1.6, -9.0, -1.2, -7.8, C.claw, 0.48);

  ctx.restore();
}
