/**
 * 收容扩展 · 巨型海鳗（`giant-eel`）美术 —— 参考 SCP-3000「阿难陀舍沙」原作形象。
 *
 * 原作视觉特征：
 * - 栖居深海的巨型裸胸鳝/海鳗形蛇躯收容物，体表暗青黑湿滑鳞皮，伴随淡青微光的 Y-909 粘液雾气；
 * - 占地 3×3（`opts.footprint === 3`），在棋盘上以大尺幅盘踞水面/陆地，头鉴微像头像框内则保持紧凑完整；
 * - 标志性长吻巨口：上下颌布满半透明骨白针状利齿，背脊连绵暗绿背鳍，浑浊惨白的深海无瞳巨眼。
 *
 * 坐标系约定（见 `containment/index.ts` 的 `wrapContainmentPainter`）：
 * 原点 = 脚底中心，1 倍大小，y 向上为负；朝右画，朝左由 `opts.facing` 镜像；受光西北、投影东南。
 */
import type { AngledUnitPaintOpts } from '../angled-units.ts';
import { poly, strokeSeg } from '../angled-units-era1.ts';

const EEL_COL = {
  waterDark: 'rgba(10, 26, 32, 0.58)',
  waterGlow: 'rgba(72, 168, 152, 0.26)',
  mucus: 'rgba(130, 214, 196, 0.42)',
  bodyLit: '#3a5c58',    // 湿滑受光面（西北）
  bodyMid: '#213a3a',    // 深海暗青中调
  bodyShade: '#122224',  // 深渊背光面
  bodyDeep: '#0a1416',   // 最暗褶皱
  belly: '#4e6b64',      // 腹侧淡灰青
  finLit: '#32524c',     // 背鳍受光
  finDark: '#162b2b',    // 背鳍暗部
  mouth: '#2a0f14',      // 口腔深暗红
  mouthDeep: '#120608',  // 咽喉深黑
  tooth: '#e6eadc',      // 骨白针状利齿
  eye: '#d6e4dc',        // 浑浊苍白深海眼
  eyeRing: '#101c1e',
  edge: 'rgba(8, 16, 18, 0.86)',
} as const;

export function paintGiantEel(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const C = EEL_COL;
  const fp = opts.footprint ?? 1;
  // 棋盘上 3×3 占地时放大铺满多格；在属性卡/规则书缩略图（footprint 未传或为 1）保持 1× 紧凑居中
  const boardScale = fp >= 3 ? 2.15 : fp === 2 ? 1.55 : 0.95;

  ctx.save();
  ctx.scale(opts.facing, 1);
  ctx.scale(boardScale, boardScale);

  // ── 1. 深渊水涡与 Y-909 淡青粘液光晕 ──
  ctx.save();
  ctx.fillStyle = C.waterDark;
  ctx.beginPath();
  ctx.ellipse(0.5, 0.8, 13.5, 4.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = C.waterGlow;
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.ellipse(0.2, 0.6, 11.4, 3.8, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // ── 2. 后段盘踞蛇躯（远侧大环，从水涡左侧拱起再潜回右侧）──
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-11.8, -0.4);
  ctx.bezierCurveTo(-12.2, -9.2, -3.5, -12.6, 2.6, -7.8);
  ctx.bezierCurveTo(6.2, -5.0, 9.8, -2.0, 11.4, -0.2);
  ctx.lineTo(7.2, 1.0);
  ctx.bezierCurveTo(4.8, -1.6, 2.0, -3.6, -0.8, -5.4);
  ctx.bezierCurveTo(-4.6, -7.8, -7.8, -5.6, -7.4, 0.4);
  ctx.closePath();
  ctx.fillStyle = C.bodyShade;
  ctx.fill();
  ctx.strokeStyle = C.edge;
  ctx.lineWidth = 0.65;
  ctx.stroke();

  // 后段背鳍（锯齿状暗鳍脊）
  poly(ctx, [
    [-10.8, -5.8], [-9.2, -9.0], [-6.6, -10.8], [-3.2, -11.2], [0.2, -9.8], [2.4, -8.2],
    [0.8, -7.4], [-2.8, -8.8], [-6.0, -8.6], [-8.8, -6.8],
  ], C.finDark, C.edge, 0.45);
  // 后段西北湿滑高光带
  poly(ctx, [[-10.2, -4.6], [-7.6, -8.4], [-3.4, -9.4], [-0.4, -8.0], [-3.4, -8.0], [-7.0, -7.0]], C.bodyLit);
  ctx.restore();

  // ── 3. 前段昂起的巨型颈躯（S 形从水面中央高高昂起，朝右扑击）──
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(-6.2, 1.2);
  ctx.bezierCurveTo(-8.8, -4.0, -6.8, -12.4, -1.4, -15.8);
  ctx.bezierCurveTo(1.6, -17.6, 4.4, -17.4, 6.2, -16.0);
  ctx.lineTo(4.0, -11.4);
  ctx.bezierCurveTo(1.6, -12.6, -0.8, -11.6, -1.8, -8.2);
  ctx.bezierCurveTo(-2.6, -5.0, -1.2, -1.2, 0.8, 1.4);
  ctx.closePath();
  ctx.fillStyle = C.bodyMid;
  ctx.fill();
  ctx.strokeStyle = C.edge;
  ctx.lineWidth = 0.7;
  ctx.stroke();

  // 前段背鳍脊（从水下沿颈背一直延伸到头顶）
  poly(ctx, [
    [-7.4, -4.2], [-8.2, -8.4], [-6.4, -12.8], [-3.0, -16.2], [0.8, -18.0], [3.6, -17.8],
    [1.6, -16.2], [-1.8, -14.8], [-4.8, -11.6], [-6.2, -7.6],
  ], C.finLit, C.edge, 0.45);

  // 前段西北受光湿润高光 + 淡腹侧
  poly(ctx, [[-6.4, -3.4], [-5.8, -9.8], [-2.6, -14.4], [1.4, -16.2], [0.6, -14.8], [-2.2, -13.0], [-4.6, -8.6]], C.bodyLit);
  poly(ctx, [[-2.0, -8.2], [-1.4, -3.2], [0.4, 0.8], [-1.2, 0.8], [-2.8, -3.4], [-3.0, -8.0]], C.belly);
  // 湿滑粘液反光线
  strokeSeg(ctx, -5.2, -7.8, -2.4, -13.0, C.mucus, 0.5);
  ctx.restore();

  // ── 4. 标志性裸胸鳝/海鳗巨首与血盆大口 ──
  // 口腔内部（张开的大嘴）
  poly(ctx, [[3.8, -14.6], [11.6, -14.8], [10.4, -11.2], [4.2, -11.2]], C.mouth, C.edge, 0.5);
  poly(ctx, [[4.2, -14.0], [8.2, -13.8], [7.6, -11.8], [4.4, -11.8]], C.mouthDeep);

  // 上颌（长吻、微拱）
  ctx.beginPath();
  ctx.moveTo(2.4, -17.2);
  ctx.quadraticCurveTo(7.4, -18.2, 12.2, -15.4);
  ctx.lineTo(11.6, -14.2);
  ctx.quadraticCurveTo(7.2, -14.6, 3.6, -14.2);
  ctx.closePath();
  ctx.fillStyle = C.bodyMid;
  ctx.fill();
  ctx.strokeStyle = C.edge;
  ctx.lineWidth = 0.65;
  ctx.stroke();
  // 上颌受光高光
  poly(ctx, [[3.4, -16.8], [7.8, -17.4], [11.2, -15.4], [7.4, -16.0]], C.bodyLit);

  // 下颌（凶猛下张）
  ctx.beginPath();
  ctx.moveTo(3.8, -11.6);
  ctx.quadraticCurveTo(7.8, -11.0, 11.2, -11.6);
  ctx.lineTo(10.6, -10.2);
  ctx.quadraticCurveTo(6.8, -9.4, 3.2, -10.8);
  ctx.closePath();
  ctx.fillStyle = C.bodyShade;
  ctx.fill();
  ctx.strokeStyle = C.edge;
  ctx.lineWidth = 0.6;
  ctx.stroke();

  // 针状骨白利齿（上排 + 下排）
  const upperTeeth: [number, number][] = [[5.4, -14.3], [6.8, -14.4], [8.2, -14.4], [9.6, -14.5], [10.9, -14.5]];
  for (const [tx, ty] of upperTeeth) {
    poly(ctx, [[tx - 0.35, ty], [tx + 0.35, ty], [tx - 0.1, ty + 1.45]], C.tooth);
  }
  const lowerTeeth: [number, number][] = [[5.6, -11.3], [7.0, -11.3], [8.4, -11.4], [9.8, -11.4]];
  for (const [tx, ty] of lowerTeeth) {
    poly(ctx, [[tx - 0.3, ty], [tx + 0.3, ty], [tx + 0.1, ty - 1.25]], C.tooth);
  }

  // 浑浊苍白的深海巨眼（无瞳孔，令人不安的凝视）
  ctx.beginPath();
  ctx.ellipse(6.8, -15.8, 1.15, 0.85, -0.1, 0, Math.PI * 2);
  ctx.fillStyle = C.eyeRing;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(6.8, -15.8, 0.82, 0.58, -0.1, 0, Math.PI * 2);
  ctx.fillStyle = C.eye;
  ctx.fill();

  // ── 5. 前景水面波纹（压住入水处，增强体积与沉水感）──
  strokeSeg(ctx, -11.5, 0.8, -4.5, 1.6, C.mucus, 0.55);
  strokeSeg(ctx, 1.8, 1.7, 9.8, 0.7, C.mucus, 0.55);

  ctx.restore();
}
