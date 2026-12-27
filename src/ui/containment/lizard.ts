/**
 * 收容扩展 · 不灭孽蜥（`immortal-lizard`）美术 —— 参考 SCP-682「不灭孽蜥」原作经典形象重绘。
 *
 * 原作视觉特征：
 * - 四足贴地、低矮魁梧的巨型鳄/蜥蜴形掠食者（头在右、粗尾拖左）；
 * - 最具辨识度的**盐酸池酸蚀露骨头颅**：吻部与颌骨大半腐烂露出惨白颅骨与獠牙；
 * - 经典 SCP-682 轮廓：**从颅后与颈背垂落的大缕杂乱湿黑毛发/腐肉丝状鬃毛**；
 * - 饱经酸蚀与战伤的暗褐/炭绿厚重鳞甲、淡色酸蚀伤疤、锯齿状骨质背脊、粗壮四肢与骨白利爪。
 *
 * 坐标系约定（见 `containment/index.ts` 的 `wrapContainmentPainter`）：
 * 原点 = 脚底中心，1 倍大小，y 向上为负；朝右画，朝左由 `opts.facing` 镜像；受光西北、投影东南。
 */
import type { AngledUnitPaintOpts } from '../angled-units.ts';
import { poly, strokeSeg } from '../angled-units-era1.ts';

export const LIZARD_COL = {
  hideLit: '#5b5e4c',      // 酸蚀暗褐绿厚皮（受光）
  hideMid: '#3c4034',      // 中调暗鳞
  hideShade: '#23261f',    // 背光深炭
  hideScar: '#7a6e5b',     // 酸蚀浅色伤疤
  rotFlesh: '#5a2b26',     // 露骨边缘暗红腐肉
  boneLit: '#e8e2cc',      // 露出的惨白颅骨/颌骨（受光）
  boneMid: '#c9bfa2',      // 颅骨中调
  boneShade: '#8c8369',    // 颅骨阴影
  mane: '#1a1917',         // 经典杂乱湿黑毛发/丝状腐肉鬃
  maneLit: '#36322c',
  eye: '#d6a42e',          // 凶恶琥珀竖瞳
  mouth: '#2a0d0f',
  claw: '#dcd3b6',
  edge: 'rgba(18, 18, 16, 0.84)',
} as const;

function drawShadow(ctx: CanvasRenderingContext2D): void {
  ctx.save();
  ctx.fillStyle = 'rgba(22, 22, 18, 0.34)';
  ctx.beginPath();
  ctx.ellipse(0.6, 0.9, 11.4, 3.1, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function paintImmortalLizard(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const C = LIZARD_COL;

  ctx.save();
  ctx.scale(opts.facing, 1);
  ctx.scale(1.45, 1.45);
  ctx.translate(0, -1.4);

  drawShadow(ctx);

  // ── 1. 粗重长尾（左后拖地、尾尖上翘、背脊带骨刺）──
  ctx.beginPath();
  ctx.moveTo(-4.8, -5.8);
  ctx.quadraticCurveTo(-9.6, -4.6, -11.5, -1.6);
  ctx.quadraticCurveTo(-12.6, 0.3, -10.3, 1.0);
  ctx.quadraticCurveTo(-9.4, -0.2, -8.2, -0.6);
  ctx.quadraticCurveTo(-6.6, -1.2, -4.8, -1.2);
  ctx.lineTo(-4.0, -4.0);
  ctx.closePath();
  ctx.fillStyle = C.hideMid;
  ctx.fill();
  ctx.strokeStyle = C.edge;
  ctx.lineWidth = 0.6;
  ctx.stroke();
  poly(ctx, [[-5.0, -5.4], [-9.0, -4.2], [-10.8, -1.6], [-9.8, -1.2], [-8.0, -2.6], [-5.2, -3.6]], C.hideLit);
  poly(ctx, [[-5.0, -1.4], [-8.2, -0.8], [-10.0, 0.4], [-10.8, 0.1], [-9.2, -0.5], [-5.6, -2.0]], C.hideShade);

  // ── 2. 远侧四肢（后腿 + 前腿）──
  poly(ctx, [[-4.4, -3.6], [-2.8, -3.6], [-3.8, -0.2], [-5.2, -0.2]], C.hideShade, C.edge, 0.5);
  poly(ctx, [[2.0, -3.6], [3.8, -3.6], [4.6, -0.2], [3.0, -0.2]], C.hideShade, C.edge, 0.5);

  // ── 3. 厚重低伏躯干（伤痕累累的暗色装甲背脊）──
  ctx.beginPath();
  ctx.moveTo(-5.4, -5.8);
  ctx.bezierCurveTo(-3.4, -8.6, 1.8, -8.8, 4.8, -6.2);
  ctx.lineTo(4.6, -1.8);
  ctx.bezierCurveTo(1.6, -0.8, -3.2, -0.8, -5.4, -2.0);
  ctx.closePath();
  ctx.fillStyle = C.hideMid;
  ctx.fill();
  ctx.strokeStyle = C.edge;
  ctx.lineWidth = 0.65;
  ctx.stroke();
  // 背部受光面与酸蚀浅疤
  poly(ctx, [[-4.6, -5.8], [-2.0, -7.8], [1.8, -7.8], [4.0, -6.0], [1.8, -6.0], [-2.2, -6.0]], C.hideLit);
  poly(ctx, [[-1.6, -6.2], [0.4, -6.5], [0.8, -5.2], [-1.2, -5.0]], C.hideScar);
  poly(ctx, [[1.4, -5.4], [2.8, -5.6], [2.6, -4.2], [1.2, -4.4]], C.rotFlesh);
  // 腹侧阴影
  poly(ctx, [[-4.8, -2.4], [4.2, -2.2], [4.0, -1.4], [-4.6, -1.4]], C.hideShade);

  // 背脊骨质棘刺（一排锯齿）
  const spines: [number, number, number][] = [
    [-4.2, -6.2, 1.6], [-2.6, -7.4, 2.0], [-0.8, -7.9, 2.2], [1.0, -7.7, 2.0], [2.6, -7.0, 1.7],
  ];
  for (const [sx, sy, sh] of spines) {
    poly(ctx, [[sx - 0.6, sy + 0.2], [sx + 0.6, sy + 0.2], [sx - 0.1, sy - sh]], C.hideShade, C.edge, 0.4);
  }

  // ── 4. 近侧粗壮四肢 + 骨白利爪 ──
  // 近侧后腿
  poly(ctx, [[-4.2, -4.6], [-1.8, -4.6], [-2.4, -0.2], [-4.4, -0.2]], C.hideMid, C.edge, 0.55);
  poly(ctx, [[-4.2, -4.6], [-3.0, -4.6], [-3.4, -0.2], [-4.4, -0.2]], C.hideLit);
  strokeSeg(ctx, -2.6, -0.1, -1.4, 0.5, C.claw, 0.6);
  strokeSeg(ctx, -3.2, 0.0, -2.2, 0.6, C.claw, 0.55);

  // 近侧前腿
  poly(ctx, [[1.4, -4.6], [3.6, -4.6], [4.2, -0.1], [2.2, -0.1]], C.hideMid, C.edge, 0.55);
  poly(ctx, [[1.4, -4.6], [2.5, -4.6], [3.0, -0.1], [2.2, -0.1]], C.hideLit);
  strokeSeg(ctx, 3.8, -0.1, 5.1, 0.4, C.claw, 0.6);
  strokeSeg(ctx, 3.2, 0.0, 4.4, 0.6, C.claw, 0.55);

  // ── 5. 经典 SCP-682 杂乱湿黑鬃毛（从颅后与颈背垂落）──
  poly(ctx, [
    [2.2, -7.6], [4.8, -8.4], [6.4, -7.2], [5.8, -4.2], [4.6, -5.0],
    [3.8, -3.2], [2.8, -4.6], [1.6, -3.6], [1.8, -5.8],
  ], C.mane, C.edge, 0.45);
  strokeSeg(ctx, 3.2, -7.2, 2.2, -4.4, C.maneLit, 0.5);
  strokeSeg(ctx, 4.6, -7.4, 4.0, -4.6, C.maneLit, 0.5);

  // ── 6. 标志性酸蚀露骨头颅（惨白颅骨 + 暗红腐肉边 + 凶恶獠牙）──
  // 口腔深暗
  poly(ctx, [[6.0, -5.4], [11.2, -5.6], [10.4, -3.2], [5.8, -3.4]], C.mouth);
  // 上颅与长吻（惨白露骨！）
  poly(ctx, [[4.6, -7.8], [7.8, -8.2], [11.6, -6.2], [11.2, -5.0], [5.8, -5.0], [4.4, -6.2]], C.boneMid, C.edge, 0.6);
  poly(ctx, [[5.0, -7.6], [7.8, -8.0], [11.0, -6.2], [7.6, -6.6]], C.boneLit);
  // 颅骨后缘暗红腐肉过渡
  poly(ctx, [[4.4, -7.4], [5.8, -7.5], [5.6, -5.2], [4.4, -5.6]], C.rotFlesh);
  // 下颌骨（露骨）
  poly(ctx, [[5.4, -3.8], [10.6, -3.8], [10.2, -2.6], [5.0, -2.8]], C.boneShade, C.edge, 0.55);
  // 参差骨白獠牙
  const teeth: [number, number][] = [[6.8, -5.0], [8.0, -5.1], [9.2, -5.2], [10.4, -5.2]];
  for (const [tx, ty] of teeth) {
    poly(ctx, [[tx - 0.32, ty], [tx + 0.32, ty], [tx, ty + 1.15]], C.boneLit);
  }
  // 深陷眼窝与凶恶琥珀眼
  poly(ctx, [[6.4, -7.2], [7.8, -7.3], [7.6, -6.2], [6.4, -6.3]], C.mane);
  ctx.fillStyle = C.eye;
  ctx.beginPath();
  ctx.ellipse(7.15, -6.75, 0.45, 0.32, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}
