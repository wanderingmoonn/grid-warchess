/**
 * 收容扩展 · 不灭孽蜥（`immortal-lizard`）美术（2026-12-17 重画：四足贴地大蜥蜴）。
 *
 * 作者 2026-12-17 实机反馈：「不灭孽蜥被画成了人形，实际上这是个蜥蜴」——
 * 第一版是双足站立的"蜥蜴人"，不对。现在是**四脚着地、贴地爬行的大蜥蜴**：
 *   · 身体矮而长（头在右、尾拖在左）——不走人形；四条腿叉开撑地；
 *   · 背脊一排棘刺、粗尾巴（前粗后细，尾尖上翘）；
 *   · 凶恶的巨蜥头：长吻、琥珀色竖瞳眼、利齿、低棘冠；颈下/腹底骨白腹鳞；
 *   · 暗青绿硬鳞（受光西北、背光右下，同标准人形约定）。
 *
 * ── 坐标系约定（和 `elder.ts` 一致，见 `containment/index.ts` 的 wrapContainmentPainter）─
 * 原点 = 脚底中心，1 倍大小，y 向上为负；**只朝右画**，朝左由 `ctx.scale(opts.facing,1)` 镜像
 * （`facing` 被外面包成 ±1，当镜像用——别把它当缩放倍数）。
 *
 * ── 尺寸 ──
 * 四足身长约 22 单位（-11..+11），背高约 -9、最高棘刺 -11（比 21 高的人形矮一截，是趴着的）。
 * 放大（重生后 `opts.scale`）已由外面乘过，本文件不再做缩放。
 */
import type { AngledUnitPaintOpts } from '../angled-units.ts';
import { poly, strokeSeg } from '../angled-units-era1.ts';

/** 鳞色板（暗青绿硬鳞 / 骨白腹鳞 / 琥珀眼 / 骨爪） */
export const LIZARD_COL = {
  scaleLit: '#6f9a78',   // 受光鳞（西北）
  scaleMid: '#45705a',
  scaleShade: '#2a473a', // 背光鳞（右下）
  scaleDeep: '#1d3329',  // 最暗鳞（鳞纹/背脊暗线）
  belly: '#c9b48a',      // 腹鳞 / 颈下（骨白暖色）
  bellyShade: '#9c8763',
  spine: '#22382e',      // 背脊棘刺
  eye: '#e0b03a',        // 琥珀眼
  eyePupil: '#1a1408',
  claw: '#dcd2b4',       // 利爪（骨白）
  clawShade: '#a39672',
  mouth: '#5a221c',      // 口内
  edge: 'rgba(24, 26, 20, 0.78)',
  edgeSoft: 'rgba(36, 38, 30, 0.5)',
} as const;

function shadow(ctx: CanvasRenderingContext2D): void {
  // 贴地长影：朝东南（右下）拖出去
  ctx.save();
  ctx.fillStyle = 'rgba(28, 28, 20, 0.30)';
  ctx.beginPath();
  ctx.ellipse(0.6, 0.9, 11.2, 3.0, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * 不灭孽蜥：四足贴地的大蜥蜴（头在右、尾拖在左）。
 * 坐标：原点=脚底中心，y 向上为负；朝右画。
 */
export function paintImmortalLizard(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const C = LIZARD_COL;

  ctx.save();
  ctx.scale(opts.facing, 1);
  // 整体放大到有存在感（一格约 29 单位宽，躯干和背棘要占满格子），并略上提离开血条
  ctx.scale(1.45, 1.45);
  ctx.translate(0, -1.4);

  shadow(ctx);

  // ── 1. 粗尾：从胯后拖到左下，前粗后细、尾尖上翘 ──
  ctx.beginPath();
  ctx.moveTo(-5.0, -5.6);
  ctx.quadraticCurveTo(-9.6, -4.6, -11.4, -1.6);
  ctx.quadraticCurveTo(-12.6, 0.3, -10.4, 1.0);   // 尾尖往回勾
  ctx.quadraticCurveTo(-9.6, -0.2, -8.4, -0.6);
  ctx.quadraticCurveTo(-6.8, -1.2, -5.0, -1.2);
  ctx.lineTo(-4.2, -4.0);
  ctx.closePath();
  ctx.fillStyle = C.scaleMid;
  ctx.fill();
  ctx.strokeStyle = C.edge;
  ctx.lineWidth = 0.6;
  ctx.lineJoin = 'round';
  ctx.stroke();
  // 尾的受光面（上缘）
  poly(ctx, [[-5.2, -5.2], [-9.0, -4.2], [-10.8, -1.6], [-10.0, -1.2], [-8.2, -2.6], [-5.4, -3.6]], C.scaleLit);
  // 尾的背光面（下缘）
  poly(ctx, [[-5.0, -1.4], [-8.2, -0.8], [-10.0, 0.4], [-11.0, 0.2], [-9.4, -0.4], [-5.8, -2.0]], C.scaleShade);
  // 尾节纹（几道横线）
  strokeSeg(ctx, -7.4, -4.0, -7.0, -1.6, C.scaleShade, 0.34);
  strokeSeg(ctx, -9.0, -3.2, -8.6, -1.4, C.scaleShade, 0.34);
  strokeSeg(ctx, -10.2, -2.2, -9.8, -0.8, C.scaleShade, 0.3);

  // ── 2. 四条腿（叉开撑地，短而粗壮；远的先画、近的后画）──
  // 远侧后腿（左后，往左后伸）
  poly(ctx, [[-4.6, -4.6], [-2.8, -4.2], [-4.2, -1.0], [-6.2, -0.8]], C.scaleShade, C.edge, 0.5);
  poly(ctx, [[-6.4, -1.0], [-4.0, -1.1], [-3.8, 0.5], [-6.6, 0.5]], C.clawShade, C.edge, 0.42);
  // 远侧前腿（右前，往右前伸）
  poly(ctx, [[4.2, -5.0], [6.0, -4.4], [6.8, -1.0], [5.0, -0.6]], C.scaleShade, C.edge, 0.5);
  poly(ctx, [[5.0, -1.0], [7.2, -1.0], [7.4, 0.5], [5.0, 0.5]], C.clawShade, C.edge, 0.42);

  // ── 3. 躯干：低矮的长筒身（前胸宽厚、后腰略收）──
  poly(ctx, [
    [-5.6, -6.2], [-3.0, -8.6], [1.6, -8.8], [5.2, -7.6], [6.4, -5.4],
    [5.6, -3.0], [1.4, -2.0], [-3.6, -2.0], [-5.4, -3.2],
  ], C.scaleMid, C.edge, 0.66);
  // 受光面（背部西北）
  poly(ctx, [[-4.8, -6.4], [-2.6, -8.2], [1.4, -8.4], [4.6, -7.2], [3.0, -6.6], [0.2, -6.4], [-3.4, -5.2]], C.scaleLit);
  // 背光面（腹底/东侧）
  poly(ctx, [[1.6, -4.4], [5.4, -4.6], [5.0, -2.6], [1.2, -2.4]], C.scaleShade);
  poly(ctx, [[-3.4, -3.6], [-1.0, -3.2], [-0.6, -2.0], [-3.4, -2.0]], C.scaleShade);
  // 腹鳞（贴地一条骨白）
  poly(ctx, [[-3.2, -3.0], [4.4, -3.0], [4.0, -2.2], [-2.8, -2.2]], C.belly);
  poly(ctx, [[0.6, -3.0], [4.4, -3.0], [4.0, -2.2], [0.6, -2.2]], C.bellyShade);

  // ── 4. 背脊棘刺（从颈后沿背脊到臀）──
  poly(ctx, [[-3.0, -8.2], [-4.0, -10.4], [-2.0, -8.6]], C.spine, C.edge, 0.3);
  poly(ctx, [[-0.6, -8.6], [-1.2, -11.2], [0.6, -8.8]], C.spine, C.edge, 0.3);
  poly(ctx, [[2.0, -8.4], [2.0, -10.8], [3.2, -7.8]], C.spine, C.edge, 0.3);
  poly(ctx, [[4.4, -7.6], [5.0, -9.6], [5.4, -6.8]], C.spine, C.edge, 0.3);
  // 背脊暗线（沿着背的弯势）
  strokeSeg(ctx, -3.0, -7.8, 4.6, -7.0, C.scaleDeep, 0.36);

  // ── 5. 颈部：向前伸的低颈（前探、粗，不是人的脖子）──
  poly(ctx, [[5.0, -7.4], [7.6, -6.2], [8.2, -4.4], [6.4, -3.4], [5.2, -4.4]], C.scaleMid, C.edge, 0.56);
  poly(ctx, [[5.4, -6.6], [7.2, -6.0], [7.6, -5.0], [6.2, -5.2]], C.scaleLit);
  // 颈下腹鳞
  poly(ctx, [[5.8, -4.6], [8.0, -4.6], [8.2, -3.8], [6.2, -3.6]], C.belly);

  // ── 6. 头：凶恶的巨蜥头（长吻、黄眼竖瞳、利齿、低棘冠）──
  const hx = 8.4, hy = -6.6;
  // 颅（扁平长头）
  poly(ctx, [
    [hx - 1.4, hy + 0.6], [hx - 0.8, hy - 1.2], [hx + 0.8, hy - 1.4], [hx + 2.6, hy - 0.8],
    [hx + 4.2, hy - 0.2], [hx + 3.8, hy + 0.8], [hx + 2.2, hy + 1.4], [hx + 0.2, hy + 1.4],
  ], C.scaleLit, C.edge, 0.55);
  // 头顶背光
  poly(ctx, [[hx - 1.2, hy + 0.2], [hx - 0.6, hy - 1.0], [hx + 0.8, hy - 1.2], [hx + 2.4, hy - 0.7], [hx + 1.6, hy - 0.2], [hx + 0.2, hy + 0.2]], C.scaleShade);
  // 下颌（微微张开）
  poly(ctx, [[hx + 0.4, hy + 1.2], [hx + 3.6, hy + 1.0], [hx + 3.2, hy + 1.9], [hx + 0.6, hy + 1.9]], C.scaleShade, C.edge, 0.42);
  // 口内
  poly(ctx, [[hx + 0.8, hy + 1.1], [hx + 3.3, hy + 0.7], [hx + 2.9, hy + 1.2], [hx + 0.9, hy + 1.4]], C.mouth);
  // 利齿
  poly(ctx, [[hx + 1.6, hy + 0.7], [hx + 1.8, hy + 1.2], [hx + 2.1, hy + 0.7]], C.claw);
  poly(ctx, [[hx + 2.4, hy + 0.6], [hx + 2.6, hy + 1.1], [hx + 2.9, hy + 0.6]], C.claw);
  // 眼：黄眼 + 竖瞳
  poly(ctx, [[hx + 0.8, hy - 0.9], [hx + 2.0, hy - 0.8], [hx + 1.9, hy + 0.1], [hx + 0.8, hy + 0.01]], C.eye, C.edge, 0.22);
  strokeSeg(ctx, hx + 1.35, hy - 0.8, hx + 1.35, hy - 0.02, C.eyePupil, 0.42);
  // 眉骨（凶恶上挑）
  poly(ctx, [[hx + 0.2, hy - 1.1], [hx + 2.1, hy - 1.0], [hx + 1.8, hy - 0.7], [hx + 0.3, hy - 0.8]], C.scaleShade);
  // 头后的低矮棘冠
  poly(ctx, [[hx - 1.0, hy - 0.8], [hx - 1.9, hy - 1.6], [hx - 0.8, hy - 0.2]], C.spine, C.edge, 0.3);
  poly(ctx, [[hx - 0.8, hy + 0.4], [hx - 1.8, hy + 0.4], [hx - 0.6, hy + 0.9]], C.spine, C.edge, 0.28);
  // 鼻孔
  poly(ctx, [[hx + 3.4, hy - 0.2], [hx + 3.7, hy + 0.05], [hx + 3.4, hy + 0.1]], C.scaleShade);

  // ── 7. 近侧两条腿（受光侧，画在身体前面）──
  // 近侧后腿（左后，往左后伸的粗壮腿）
  poly(ctx, [[-4.2, -4.6], [-2.2, -4.4], [-2.8, -1.4], [-4.6, -0.6]], C.scaleMid, C.edge, 0.52);
  poly(ctx, [[-4.8, -0.8], [-2.6, -0.9], [-2.3, 0.5], [-5.0, 0.5]], C.claw, C.edge, 0.42);
  poly(ctx, [[-5.0, 0.3], [-4.0, 0.2], [-3.8, 0.5], [-5.0, 0.6]], C.clawShade);
  // 近侧前腿（右前，撑地）
  poly(ctx, [[3.6, -4.8], [5.4, -4.2], [5.6, -1.2], [4.0, -0.6]], C.scaleLit, C.edge, 0.52);
  poly(ctx, [[3.8, -0.8], [6.0, -0.9], [6.2, 0.5], [3.8, 0.5]], C.claw, C.edge, 0.42);
  poly(ctx, [[6.0, 0.2], [7.0, 0.15], [6.6, 0.5], [6.0, 0.6]], C.claw, C.clawShade, 0.22);
  // 脚爪小三角（三趾）
  poly(ctx, [[4.0, 0.3], [4.8, 0.5], [4.0, 0.7]], C.clawShade);
  poly(ctx, [[4.9, 0.3], [5.7, 0.5], [4.9, 0.7]], C.clawShade);

  // ── 8. 体侧鳞纹（几道短横纹，让它看起来像鳞片不是光滑板）──
  strokeSeg(ctx, -1.8, -5.4, -0.8, -4.8, C.scaleDeep, 0.34);
  strokeSeg(ctx, 0.6, -5.8, 2.0, -5.2, C.scaleDeep, 0.34);
  strokeSeg(ctx, 2.8, -5.4, 3.8, -4.8, C.scaleDeep, 0.34);

  ctx.restore();
}
