/**
 * 收容扩展 · 第五只「否决，人类」（鸡人）与「卵」（chicken-egg）的美术（2026-12-19）。
 *
 * 本轮**只画卵**（作者：鸡人比较难画，先浏览标准人形画法，先不画）。
 *
 * ── 卵：参考魔龙卵（`angled-units-fantasy-era56.ts` 的 `paintDragonEgg`）——
 *   同一套"厚甲卵"体态：饱满卵形 + 底部压扁撑着地面 + 脚下投影 + 顶部受光；
 *   区别是**蛋是白的**（作者：白色的卵），不是黑曜鳞甲：
 *     · 外壳：奶白受光（左上）→ 暖灰中调 → 右下灰影，走西北受光的 3 阶块面；
 *     · 蛋壳高光：左上一条弧形的亮面反光；
 *     · 蛋底一圈蛋壳压在地面的暗影/接触影（和标准人形 `drawGroundShadow` 同向）；
 *     · 壳面淡淡斑点（蛋壳质感，不抢白）；不画裂纹/魔纹（那是魔龙卵的卖点）。
 *
 * ── 坐标系约定（和 `elder.ts` / `lizard.ts` 一致，见 `containment/index.ts` 的 wrapContainmentPainter）
 *   原点 = 脚底中心，1 倍大小，y 向上为负；**只朝右画**，朝左由 `opts.facing` 镜像。
 *   蛋的尺寸参考魔龙卵（高约 22、宽约 18），比人形略矮胖一点（一格里占满）。
 */
import type { AngledUnitPaintOpts } from '../angled-units.ts';

/** 卵的色板：白壳（受光 / 中调 / 背光 / 最暗接触影） */
export const EGG_COL = {
  shellLit: '#fbf8ef',    // 受光（西北）奶白
  shellMid: '#e9e2d0',    // 中调
  shellShade: '#c2b9a1',  // 背光（右下）暖灰
  shellDeep: '#9a907a',   // 蛋底接触影
  speck: '#b8ad92',       // 壳面淡斑
  speckDark: '#8f8468',
  edge: 'rgba(60, 52, 38, 0.72)',
  edgeSoft: 'rgba(70, 60, 44, 0.4)',
} as const;

function eggShadow(ctx: CanvasRenderingContext2D): void {
  // 脚下投影：朝东南（右下）拖出去，和标准人形一致
  ctx.save();
  ctx.fillStyle = 'rgba(28, 23, 17, 0.34)';
  ctx.beginPath();
  ctx.ellipse(1.4, 1.0, 10.4, 4.0, 0.14, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * 卵：一只白色的蛋（不是建筑，是个站着的"块头"）。
 * 坐标：原点=脚底中心，y 向上为负；朝右画。
 */
export function paintChickenEgg(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const C = EGG_COL;
  ctx.save();
  ctx.scale(opts.facing, 1);

  eggShadow(ctx);

  // ── 1. 卵体轮廓：饱满卵形，尖端朝上（比下边略尖），底部压扁撑地 ──
  //    参考魔龙卵的贝塞尔曲线（宽 ~17.6、高 ~21.6），这里略收一圈。
  const outline = (): void => {
    ctx.beginPath();
    ctx.moveTo(-8.2, -1.2);
    ctx.bezierCurveTo(-9.4, -10.4, -5.4, -20.0, 0.0, -20.4);
    ctx.bezierCurveTo(5.4, -20.0, 9.4, -10.4, 8.2, -1.2);
    ctx.quadraticCurveTo(0.0, 2.2, -8.2, -1.2);
    ctx.closePath();
  };

  // 整体底色（中调）
  outline();
  ctx.fillStyle = C.shellMid;
  ctx.fill();

  // ── 2. 西北受光面：左上大块奶白（沿卵形切一块）──
  ctx.save();
  outline();
  ctx.clip();
  // 受光面（左上）：从顶部到左下的一条宽弧带
  ctx.beginPath();
  ctx.moveTo(-10, -21);
  ctx.bezierCurveTo(-11.2, -12, -8.0, -4.0, -3.2, 1.6);
  ctx.lineTo(-10, 2.6);
  ctx.closePath();
  ctx.fillStyle = C.shellLit;
  ctx.fill();
  // 高光小弧（左上反光，更亮的一道）
  ctx.beginPath();
  ctx.ellipse(-3.9, -12.6, 2.0, 4.6, 0.48, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.globalAlpha = 0.72;
  ctx.fill();
  ctx.globalAlpha = 1;

  // ── 3. 东南背光面：右下暖灰（从腰部到右下）──
  ctx.beginPath();
  ctx.moveTo(1.6, -21.2);
  ctx.bezierCurveTo(3.0, -13.0, 4.0, -5.4, 3.2, 3.0);
  ctx.lineTo(10.4, 2.4);
  ctx.lineTo(10.4, -22);
  ctx.closePath();
  ctx.fillStyle = C.shellShade;
  ctx.fill();

  // ── 4. 蛋底接触影（压在地面的那一圈暗，体现"撑着地"）──
  ctx.beginPath();
  ctx.moveTo(-8.4, -1.6);
  ctx.quadraticCurveTo(0.0, 3.4, 8.4, -1.6);
  ctx.lineTo(8.4, 4.0);
  ctx.lineTo(-8.4, 4.0);
  ctx.closePath();
  ctx.fillStyle = C.shellDeep;
  ctx.globalAlpha = 0.55;
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.restore();

  // ── 5. 蛋壳淡斑（几个小点，壳的质感；不抢白）──
  ctx.save();
  outline();
  ctx.clip();
  const speck = (x: number, y: number, r: number, col: string): void => {
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.8, 0.4, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();
  };
  speck(-1.6, -8.6, 0.9, C.speck);
  speck(2.2, -14.2, 0.7, C.speck);
  speck(4.6, -6.2, 0.8, C.speckDark);
  speck(-4.6, -5.2, 0.6, C.speck);
  speck(0.4, -17.2, 0.5, C.speckDark);
  speck(5.8, -11.0, 0.55, C.speckDark);
  ctx.restore();

  // ── 6. 轮廓暗边 ──
  outline();
  ctx.strokeStyle = C.edge;
  ctx.lineWidth = 0.72;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // 蛋底一圈更深的接触线（和地面/影子接住的位置）
  ctx.beginPath();
  ctx.moveTo(-8.0, -1.0);
  ctx.quadraticCurveTo(0.0, 2.4, 8.0, -1.0);
  ctx.strokeStyle = C.edge;
  ctx.lineWidth = 0.6;
  ctx.stroke();

  ctx.restore();
}

/** 卵（chicken-egg）的 spec（环比人形略宽，蛋个子大） */
export const CHICKEN_EGG_PAINT = paintChickenEgg;
