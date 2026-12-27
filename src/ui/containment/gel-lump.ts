/**
 * 收容扩展 · 凝胶团块（`gel-lump`）美术 —— 参考 SCP-001「破晓之时」融化血肉聚合体。
 *
 * 视觉重构：
 * - 去圆蛋/Q 版轮廓：塑造为**扁宽匍匐、不对称坍塌蔓延的熔蜡状血肉聚合巨块**（呼应 300 血 / 100 攻的恐怖体量）；
 * - 呼应「破晓之时」阵营色（暖肉色 `#e8b89a`），层叠熔融肉褶、湿润黏液丝、暗绯红渗血裂隙与拖曳地面胶滩；
 * - 隐约融在肉丘中的数条苍白扭曲半融手臂与深陷空洞的诡异眼裂，克制写实、拒绝卡通大圆眼。
 */
import type { AngledUnitPaintOpts } from '../angled-units.ts';

const GEL = {
  puddleDark: 'rgba(84, 24, 22, 0.66)',
  puddleMid: 'rgba(156, 68, 56, 0.5)',
  fleshLit: '#f3cfb8',     // 西北受光熔蜡肉色
  fleshMid: '#e8b89a',     // 破晓阵营核心肉色
  fleshWarm: '#c87e68',    // 血肉中调
  fleshShade: '#873d36',   // 东南暗血肉
  fleshDeep: '#4a1b1b',    // 褶皱与裂隙深影
  blood: 'rgba(148, 28, 30, 0.72)',
  gloss: 'rgba(255, 244, 236, 0.62)',
  paleBone: '#ead7c5',
  edge: 'rgba(46, 16, 15, 0.86)',
} as const;

export function paintGelLump(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const C = GEL;
  const t = opts.time ?? 0;
  const p1 = Math.sin(t * 1.9);
  const p2 = Math.cos(t * 1.45 + 0.8);

  ctx.save();
  ctx.scale(opts.facing, 1);

  // 1. 地面宽幅蔓延的不规则暗红生物黏液滩
  ctx.fillStyle = C.puddleDark;
  ctx.beginPath();
  ctx.ellipse(0.4, 0.7, 9.8 + p1 * 0.4, 3.4, 0.03, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = C.puddleMid;
  ctx.beginPath();
  ctx.ellipse(-1.2, 0.3, 8.2, 2.5, -0.04, 0, Math.PI * 2);
  ctx.fill();

  // 2. 底层扁宽坍塌的熔融肉基座（不对称左右起伏，彻底打破对称蛋形）
  ctx.save();
  ctx.strokeStyle = C.edge;
  ctx.lineWidth = 0.55;

  const baseGrad = ctx.createLinearGradient(-8, -12, 8, 1);
  baseGrad.addColorStop(0, C.fleshMid);
  baseGrad.addColorStop(0.55, C.fleshWarm);
  baseGrad.addColorStop(1, C.fleshShade);

  ctx.fillStyle = baseGrad;
  ctx.beginPath();
  ctx.moveTo(-9.0, -0.4);
  ctx.bezierCurveTo(-9.4, -3.4, -7.8, -6.2, -5.6, -7.8);
  ctx.bezierCurveTo(-5.0, -11.4 - p1 * 0.5, -2.4, -14.2 - p1 * 0.6, 0.6, -13.4);
  ctx.bezierCurveTo(3.2, -12.6, 4.4, -14.8 + p2 * 0.5, 6.2, -11.6);
  ctx.bezierCurveTo(7.8, -8.8, 7.6, -5.4, 9.2, -2.8 + p2 * 0.3);
  ctx.bezierCurveTo(10.0, -1.2, 8.4, 0.7, 5.2, 1.0);
  ctx.bezierCurveTo(1.2, 1.4, -5.4, 1.4, -9.0, -0.4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 3. 左侧堆叠的半融肩脊与垂落熔蜡肉褶
  const ridgeGrad = ctx.createRadialGradient(-3.6, -11.0, 0.8, -2.6, -7.2, 7.6);
  ridgeGrad.addColorStop(0, C.fleshLit);
  ridgeGrad.addColorStop(0.5, C.fleshMid);
  ridgeGrad.addColorStop(1, C.fleshShade);
  ctx.fillStyle = ridgeGrad;
  ctx.beginPath();
  ctx.moveTo(-7.2, -1.2);
  ctx.bezierCurveTo(-7.8, -5.6, -5.6, -11.6, -2.4, -13.0 - p1 * 0.45);
  ctx.bezierCurveTo(0.8, -14.2, 2.2, -10.2, 2.0, -6.2);
  ctx.bezierCurveTo(1.8, -2.4, -2.4, -0.2, -7.2, -1.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 右后方隆起的畸形肉瘤与倾斜融首轮廓
  ctx.fillStyle = C.fleshWarm;
  ctx.beginPath();
  ctx.moveTo(1.6, -5.4);
  ctx.bezierCurveTo(2.0, -10.8, 4.2, -13.6 + p2 * 0.4, 6.2, -11.2);
  ctx.bezierCurveTo(7.8, -9.0, 7.0, -4.4, 4.8, -2.4);
  ctx.bezierCurveTo(3.0, -1.0, 1.4, -2.8, 1.6, -5.4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 4. 从胶体中挣扎伸出的半融苍白前肢（指向右前方，具生物聚合体恐怖感）
  ctx.fillStyle = C.paleBone;
  ctx.beginPath();
  ctx.moveTo(4.2, -5.8);
  ctx.bezierCurveTo(6.6, -6.6 + p1 * 0.4, 8.6, -5.2 + p1 * 0.5, 9.6, -6.2 + p1 * 0.5);
  ctx.lineTo(9.0, -4.6 + p1 * 0.4);
  ctx.lineTo(9.9, -4.0 + p1 * 0.4);
  ctx.bezierCurveTo(8.2, -3.4, 6.4, -3.8, 4.0, -3.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 左侧匍匐拖曳的熔融肉触手
  ctx.fillStyle = C.fleshMid;
  ctx.beginPath();
  ctx.moveTo(-6.2, -4.2);
  ctx.bezierCurveTo(-8.4, -3.4, -9.8, -1.8, -9.6, -0.4);
  ctx.bezierCurveTo(-8.2, 0.3, -6.6, -0.4, -5.4, -1.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // 5. 暗绯红撕裂肌理、熔滴粘丝与深陷褶皱
  ctx.strokeStyle = C.blood;
  ctx.lineWidth = 0.75;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-4.8, -9.2);
  ctx.quadraticCurveTo(-2.0, -6.6, -3.4, -1.6);
  ctx.moveTo(0.2, -10.8);
  ctx.quadraticCurveTo(2.4, -7.2, 1.2, -1.4);
  ctx.moveTo(4.8, -10.2);
  ctx.quadraticCurveTo(5.6, -6.4, 4.2, -1.8);
  // 下垂熔融黏液丝
  ctx.moveTo(7.4, -4.2);
  ctx.lineTo(7.5, -0.4);
  ctx.moveTo(-6.6, -3.0);
  ctx.lineTo(-6.8, 0.2);
  ctx.stroke();

  // 6. 极克制的深陷歪斜眼裂/融化面痕（细窄暗窝+微弱针点反光，绝不做大圆眼）
  const hollows: ReadonlyArray<[number, number, number, number]> = [
    [-3.1, -9.6 - p1 * 0.2, 1.15, -0.22],
    [-0.9, -9.1 - p1 * 0.2, 0.95, 0.18],
    [4.4, -9.4 + p2 * 0.2, 1.05, 0.28],
    [0.8, -5.2, 1.2, -0.15],
  ];
  for (const [hx, hy, hr, rot] of hollows) {
    ctx.fillStyle = C.fleshDeep;
    ctx.beginPath();
    ctx.ellipse(hx, hy, hr, hr * 0.42, rot, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(246, 232, 220, 0.72)';
    ctx.beginPath();
    ctx.arc(hx - hr * 0.22, hy - 0.05, 0.28, 0, Math.PI * 2);
    ctx.fill();
  }

  // 半融咧开的暗红深缝
  ctx.strokeStyle = C.fleshDeep;
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.moveTo(-3.2, -6.6);
  ctx.quadraticCurveTo(-1.6, -5.8, -0.2, -6.7);
  ctx.stroke();

  // 7. 湿润表层熔蜡高光
  ctx.fillStyle = C.gloss;
  ctx.beginPath();
  ctx.ellipse(-3.2, -11.8 - p1 * 0.35, 1.9, 0.65, -0.45, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(4.5, -11.4 + p2 * 0.3, 1.25, 0.48, 0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(-5.8, -5.8, 1.0, 0.42, -0.35, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
  ctx.restore();
}
