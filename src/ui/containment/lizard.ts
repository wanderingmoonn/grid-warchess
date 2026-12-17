/**
 * 收容扩展 · 不灭孽蜥（`immortal-lizard`）美术草案（2026-12-17）。
 *
 * 参照奇想包：
 *   · 蛇人（fantasy-era1 的 paintSerpentMan）：爬行类鳞色板 serpLit/SerpMid/SerpShade/SerpBelly
 *     （暗青绿硬鳞 #65967e / #3f6c58 / #264639 + 暖骨腹鳞 #d4c398）、粗壮盘尾、宽颈；
 *   · 西方龙（fantasy-era56 的 paintMagicDragon）：龙爪（drawDragonClaw 的三指利爪）、
 *     S 形长颈、背脊棘刺、腹鳞。
 *
 * 形象：一只**双足站立的爬行类巨蜥**——鳞甲青绿、背脊一排棘刺、粗尾拖地、
 *       利爪、凶恶的爬行类头颅（黄眼、竖瞳、利齿）；颈侧与腹部有**骨白色腹鳞**。
 *
 * ── 增强适应（每个出生个体都靠 `scale` 放大，见下）────────────────
 * 调用方根据 `adapt.hpMul`（每次死亡复活 ×2）把 `opts.scale` 线性放大：
 *   scale = 1 + 0.12 * (hpMul 的 log2 之类) —— 在 `angled-board` 的 paintUnit 里已按 `opts.scale` 应用；
 *   本画笔自己不再缩放（引擎已经 scale 过了）。
 */
import type { AngledUnitPaintOpts } from '../angled-units.ts';
import { poly, strokeSeg } from '../angled-units-era1.ts';

/** 鳞色板（暗青绿硬鳞 / 骨白腹鳞 / 琥珀眼 / 骨爪） */
export const LIZARD_COL = {
  scaleLit: '#6f9a78',   // 受光鳞（西北）
  scaleMid: '#45705a',
  scaleShade: '#2a473a', // 背光鳞（右下）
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
  ctx.save();
  ctx.fillStyle = 'rgba(28, 28, 20, 0.30)';
  ctx.beginPath();
  ctx.ellipse(1.4, 0.8, 6.6, 2.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * 不灭孽蜥：双足站立、前倾的爬行巨蜥。
 * 坐标沿用标准人形（原点=脚心，y 向上为负，总高≈21px，受光西北）。
 */
export function paintImmortalLizard(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  ctx.save();
  ctx.scale(opts.facing, 1);

  shadow(ctx);

  const C = LIZARD_COL;

  // ── 1. 粗尾：从胯后拖到左下（蛇人式的盘绕尾，但更短更粗）──
  ctx.beginPath();
  ctx.moveTo(-2.6, -8.0);
  ctx.quadraticCurveTo(-5.8, -6.4, -6.4, -3.0);
  ctx.quadraticCurveTo(-6.6, -0.4, -4.4, 0.2);
  ctx.quadraticCurveTo(-7.2, 1.2, -8.6, -1.4);   // 尾梢往上翘
  ctx.quadraticCurveTo(-8.0, -6.0, -5.0, -8.6);
  ctx.quadraticCurveTo(-3.8, -9.2, -2.6, -8.4);
  ctx.closePath();
  ctx.fillStyle = C.scaleMid;
  ctx.fill();
  ctx.strokeStyle = C.edge;
  ctx.lineWidth = 0.6;
  ctx.lineJoin = 'round';
  ctx.stroke();
  // 尾的受光面（上缘）
  ctx.beginPath();
  ctx.moveTo(-3.0, -8.2);
  ctx.quadraticCurveTo(-5.6, -6.4, -6.2, -3.0);
  ctx.quadraticCurveTo(-6.4, -1.4, -5.4, -1.0);
  ctx.quadraticCurveTo(-6.0, -3.6, -5.2, -6.0);
  ctx.quadraticCurveTo(-4.4, -7.8, -3.0, -8.2);
  ctx.closePath();
  ctx.fillStyle = C.scaleLit;
  ctx.fill();
  // 尾的背光面（下缘）
  ctx.beginPath();
  ctx.moveTo(-6.4, -2.8);
  ctx.quadraticCurveTo(-6.6, -0.4, -4.4, 0.2);
  ctx.quadraticCurveTo(-7.0, 1.4, -8.4, -1.2);
  ctx.closePath();
  ctx.fillStyle = C.scaleShade;
  ctx.fill();
  // 尾节纹（几道横线）
  strokeSeg(ctx, -5.2, -5.2, -4.8, -3.6, C.scaleShade, 0.34);
  strokeSeg(ctx, -6.0, -3.2, -5.4, -1.8, C.scaleShade, 0.34);

  // ── 2. 双腿：粗壮的爬行类后肢（屈膝、爪足）──
  // 后腿（背光）
  poly(ctx, [[-2.6, -8.2], [-0.8, -8.2], [-1.6, -3.6], [-3.2, -3.2]], C.scaleShade, C.edge, 0.55);
  poly(ctx, [[-3.4, -3.4], [-1.4, -3.8], [-0.6, -0.6], [-3.0, -0.2]], C.scaleShade, C.edge, 0.5);
  // 后脚爪（三趾）
  poly(ctx, [[-3.2, -0.4], [-0.4, -0.6], [-0.2, 0.5], [-3.4, 0.4]], C.clawShade, C.edge, 0.45);
  // 前腿（受光）
  poly(ctx, [[0.4, -8.0], [2.2, -7.8], [2.4, -3.2], [0.6, -3.4]], C.scaleMid, C.edge, 0.55);
  poly(ctx, [[0.6, -3.6], [2.6, -3.2], [3.4, -0.2], [0.8, 0.2]], C.scaleLit, C.edge, 0.5);
  // 前脚爪
  poly(ctx, [[0.6, -0.4], [3.6, -0.2], [3.8, 0.7], [0.6, 0.6]], C.claw, C.edge, 0.45);
  // 爪尖（小三角）
  poly(ctx, [[3.6, -0.1], [4.6, 0.2], [3.7, 0.6]], C.claw, C.clawShade, 0.25);
  poly(ctx, [[1.8, 0.0], [2.8, 0.5], [1.7, 0.8]], C.clawShade, undefined, 0);

  // ── 3. 躯干：前倾的巨蜥上身（胸腔宽、腰窄——收腰让块面像活物）──
  poly(ctx, [[-2.8, -15.6], [2.6, -15.2], [1.8, -11.6], [1.6, -9.8], [-1.8, -9.8], [-1.6, -12.0]], C.scaleMid, C.edge, 0.68);
  // 受光面（西北）
  poly(ctx, [[-2.6, -15.4], [0.2, -15.3], [0.2, -11.8], [0.0, -10.0], [-1.8, -10.0], [-1.6, -12.0]], C.scaleLit);
  // 背光面（右下）
  poly(ctx, [[0.9, -15.1], [2.4, -15.0], [1.8, -11.8], [1.6, -10.0], [1.0, -10.0]], C.scaleShade);
  // 腹鳞（纵向一条暖色）
  poly(ctx, [[-0.6, -14.6], [0.6, -14.5], [0.5, -10.4], [-0.4, -10.4]], C.belly);
  poly(ctx, [[0.2, -14.5], [0.6, -14.5], [0.5, -10.4], [0.2, -10.4]], C.bellyShade);
  // 胸鳞纹（两三道横纹）
  strokeSeg(ctx, -1.6, -13.4, 1.2, -13.2, C.scaleShade, 0.34);
  strokeSeg(ctx, -1.5, -12.2, 1.3, -12.0, C.scaleShade, 0.34);
  strokeSeg(ctx, -1.4, -11.0, 1.4, -10.8, C.scaleShade, 0.34);

  // 胯（接腰与腿，略前倾）
  poly(ctx, [[-1.8, -10.2], [1.6, -10.2], [1.8, -8.4], [-1.7, -8.2]], C.scaleMid, C.edge, 0.55);
  poly(ctx, [[-1.6, -10.1], [0.0, -10.1], [0.0, -8.4], [-1.5, -8.3]], C.scaleLit);
  poly(ctx, [[0.7, -10.0], [1.5, -10.0], [1.7, -8.5], [0.8, -8.5]], C.scaleShade);

  // ── 4. 背脊棘刺（从头后沿背脊到臀）──
  poly(ctx, [[-2.6, -14.8], [-3.6, -15.4], [-2.8, -13.4]], C.spine, C.edge, 0.35);
  poly(ctx, [[-2.9, -12.8], [-3.8, -13.0], [-2.9, -11.6]], C.spine, C.edge, 0.35);
  poly(ctx, [[-3.0, -10.8], [-3.8, -10.8], [-3.0, -9.8]], C.spine, C.edge, 0.35);

  // ── 5. 双臂与利爪（前伸的爬行类手爪）──
  // 后臂（背光）：垂而前探
  poly(ctx, [[-2.2, -15.2], [-3.6, -14.2], [-4.2, -11.4], [-3.0, -11.0]], C.scaleShade, C.edge, 0.5);
  claw(ctx, -4.4, -10.8, 0.6, 1.0, C);
  // 前臂（受光）：前伸
  poly(ctx, [[2.4, -15.0], [4.6, -14.2], [6.0, -11.8], [4.6, -11.0]], C.scaleLit, C.edge, 0.5);
  claw(ctx, 6.4, -11.4, -0.2, 1.05, C);

  // ── 6. 颈部：S 形前探的爬行类长颈 ──
  poly(ctx, [[-1.4, -15.4], [2.4, -15.2], [2.0, -17.4], [-0.6, -17.2]], C.scaleMid, C.edge, 0.58);
  poly(ctx, [[-1.2, -15.5], [0.4, -15.4], [0.2, -17.2], [-0.6, -17.1]], C.scaleLit);
  // 颈下腹鳞
  poly(ctx, [[0.8, -15.6], [2.2, -15.5], [2.0, -17.2], [0.9, -17.2]], C.belly);

  // ── 7. 头：凶恶的爬行类头颅（前探、长吻、黄眼竖瞳、利齿）──
  const hx = 1.9, hy = -17.9;
  ctx.save();
  ctx.translate(hx, hy);
  ctx.scale(0.88, 0.88);
  ctx.translate(-hx, -hy);
  // 颅
  poly(ctx, [
    [hx - 1.6, hy - 0.6], [hx - 0.8, hy - 1.6], [hx + 0.6, hy - 1.5], [hx + 1.6, hy - 1.0],
    [hx + 2.2, hy + 0.2], [hx + 1.4, hy + 0.9], [hx + 0.2, hy + 1.0], [hx - 1.2, hy + 0.6],
  ], C.scaleLit, C.edge, 0.55);
  // 头顶背光
  poly(ctx, [[hx - 1.4, hy - 0.4], [hx - 0.6, hy - 1.5], [hx + 0.6, hy - 1.4], [hx + 1.4, hy - 0.8], [hx + 1.0, hy - 0.4]], C.scaleShade);
  // 下颌（张开的嘴）
  poly(ctx, [[hx + 0.2, hy + 0.9], [hx + 2.0, hy + 0.4], [hx + 1.6, hy + 1.3], [hx + 0.2, hy + 1.3]], C.scaleShade, C.edge, 0.45);
  poly(ctx, [[hx + 0.6, hy + 0.7], [hx + 1.9, hy + 0.3], [hx + 1.5, hy + 0.7], [hx + 0.7, hy + 0.9]], C.mouth);
  // 利齿
  poly(ctx, [[hx + 1.1, hy + 0.2], [hx + 1.3, hy + 0.6], [hx + 1.4, hy + 0.2]], C.claw);
  poly(ctx, [[hx + 1.5, hy + 0.2], [hx + 1.7, hy + 0.5], [hx + 1.8, hy + 0.2]], C.claw);
  // 眼：黄眼 + 竖瞳
  poly(ctx, [[hx + 0.4, hy - 0.9], [hx + 1.3, hy - 0.8], [hx + 1.2, hy - 0.1], [hx + 0.4, hy - 0.2]], C.eye);
  strokeSeg(ctx, hx + 0.85, hy - 0.8, hx + 0.85, hy - 0.15, C.eyePupil, 0.4);
  // 眉骨（凶恶上挑）
  poly(ctx, [[hx + 0.1, hy - 1.1], [hx + 1.5, hy - 1.0], [hx + 1.3, hy - 0.8], [hx + 0.2, hy - 0.9]], C.scaleShade);
  // 头后的低矮棘冠（爬行类，不像龙角）
  poly(ctx, [[hx - 1.4, hy - 0.8], [hx - 2.1, hy - 1.2], [hx - 1.5, hy - 0.3]], C.spine, C.edge, 0.3);
  poly(ctx, [[hx - 1.2, hy + 0.1], [hx - 1.9, hy + 0.2], [hx - 1.1, hy + 0.6]], C.spine, C.edge, 0.28);
  // 鼻尖
  poly(ctx, [[hx + 2.2, hy + 0.1], [hx + 2.5, hy + 0.4], [hx + 2.0, hy + 0.5]], C.scaleShade);
  ctx.restore();

  ctx.restore();
}

/** 利爪（三指，骨白 + 暗节） */
function claw(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, r: number, C: typeof LIZARD_COL): void {
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  ctx.fillStyle = C.scaleLit;
  ctx.beginPath();
  ctx.arc(x, y, r * 0.85, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = C.claw;
  for (let i = -1; i <= 1; i++) {
    const px = -sa * i * r * 0.7;
    const py = ca * i * r * 0.7;
    poly(ctx, [
      [x + px * 0.6, y + py * 0.6],
      [x + px * 1.5 + ca * 1.4, y + py * 1.5 + sa * 1.4],
      [x + px * 1.9 + ca * 0.4, y + py * 1.9 + sa * 0.4],
    ], C.claw, C.clawShade, 0.22);
  }
}
