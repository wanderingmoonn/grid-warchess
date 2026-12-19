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
import { poly, strokeSeg } from '../angled-units-era1.ts';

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

/* =========================================================================
   否决，人类（chicken-human）—— 一个"人形的、苍白无毛的"东西（原型照片参照）
   ------------------------------------------------------------------------
   2026-12-19 作者给了原型图后改画（上一版把鸡冠、鸡喙、肉垂、尾羽都画出来
   →「太像鸡了」）。原型图：
     · 一个**苍白、无毛、双足直立的人形**（不是动物化的鸡）——皮肤是灰白/米白；
     · **头能转到背后**（图里头转到了身体后面，脸朝观众）；
     · 脸：大而无神的白眼（黑瞳很小）、没有鼻子、嘴张着、一嘴参差的牙；
     · 身形瘦、肩松、没有衣服（光身）——没有喙、没有冠、没有羽；
     · 身边是**破壳的碎蛋壳**（白壳）、蛋液（红）、溅起的骨；
     · 脚是鸡那样的三趾大爪，踩在东西上。

   ── 标准人形约定（同 era1：原点=脚底中心、y 向上为负、西北受光、投影先画、朝右）─
   ── 画法：3.2~4 头身（比民兵矮壮、头更大，像半个"人"）；苍白灰白皮；深灰褐暗边。
   ========================================================================= */

/** 鸡人的色板：苍白无毛的皮 + 灰白碎蛋壳 + 嘴里的黑 + 三趾爪 */
export const CHICKEN_COL = {
  skinLit: '#efe9df',     // 受光（西北）灰白皮
  skinMid: '#ddd5c7',     // 中调
  skinShade: '#b6ab9a',   // 背光（右下）
  skinDeep: '#8a7f6f',    // 最深（眼窝/腋下/影线）
  skinSpot: '#c9bfae',    // 皮肤斑点（淡）
  eyeWhite: '#fbfaf5',    // 大眼白
  eyePupil: '#1c1a17',
  mouthDark: '#2a201d',   // 张开的口腔
  tooth: '#e9e3d2',       // 参差的牙
  clawLit: '#e7dfcc',     // 三趾爪 受光
  clawShade: '#b3a78f',   // 三趾爪 背光
  shellLit: '#f7f4ea',    // 碎蛋壳 受光
  shellShade: '#b9b2a0',  // 碎蛋壳 背光
  shellEdge: 'rgba(70, 62, 48, 0.75)',
  red: '#c4432f',         // 蛋液红（破壳/淌下来的那点）
  redDark: '#8f2d20',
  edge: 'rgba(60, 52, 44, 0.8)',
  edgeSoft: 'rgba(80, 70, 58, 0.5)',
} as const;

function chickenShadow(ctx: CanvasRenderingContext2D): void {
  // 脚下投影：朝东南（右下），和标准人形一致
  ctx.save();
  ctx.fillStyle = 'rgba(28, 23, 17, 0.32)';
  ctx.beginPath();
  ctx.ellipse(1.8, 0.6, 5.2, 2.1, 0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * 身后破开的蛋壳（原型图：背景是破壳的卵，人被半埋在壳里，蛋液红、牙骨白）。
 * 画成**半埋在蛋里**的样子：壳比人矮一截（只到肩/胸），人的头和上身高出壳外。
 * 左后一大瓣（歪向左上）+ 右后一小瓣 + 中间一块蛋液 + 零星骨片。
 */
function brokenShell(ctx: CanvasRenderingContext2D): void {
  const C = CHICKEN_COL;
  // 左后大瓣：破口锯齿轮廓，壳顶到 ~-13.5（肩的高度，人的头和胸露在外面）
  poly(ctx, [
    [-5.4, -1.0], [-7.4, -3.0], [-6.8, -6.4], [-5.6, -8.2], [-4.6, -6.6],
    [-3.6, -9.6], [-2.6, -6.8], [-1.8, -5.0], [-1.6, -1.2],
  ], C.shellLit, C.shellEdge, 0.55);
  // 受光面（左上）
  poly(ctx, [[-7.0, -3.2], [-6.6, -6.2], [-5.6, -7.8], [-4.6, -6.2], [-4.2, -4.0]], '#ffffff');
  // 背光面（右下）
  poly(ctx, [[-3.4, -6.2], [-2.8, -6.6], [-2.0, -4.6], [-1.8, -1.4], [-4.0, -1.2], [-3.8, -4.2]], C.shellShade);
  // 右后小瓣
  poly(ctx, [
    [1.6, -1.4], [2.0, -4.6], [3.1, -7.6], [3.9, -5.8], [5.0, -8.0], [5.6, -5.0], [6.4, -3.6], [4.6, -1.2],
  ], C.shellLit, C.shellEdge, 0.55);
  poly(ctx, [[3.1, -4.6], [3.2, -6.8], [3.9, -5.6], [4.8, -7.4], [5.2, -4.6]], '#ffffff');
  poly(ctx, [[4.6, -3.4], [5.2, -6.2], [6.0, -4.4], [6.2, -3.6], [4.8, -1.6], [4.4, -1.8]], C.shellShade);
  // 壳上淌的红蛋液
  poly(ctx, [[-3.6, -8.0], [-3.2, -5.4], [-3.6, -5.0], [-4.0, -7.2]], C.red, C.redDark, 0.3);
  poly(ctx, [[4.2, -6.6], [4.6, -4.2], [5.0, -4.8], [4.8, -6.4]], C.red, C.redDark, 0.3);
  // 地上的一小滩红（椭圆，比壳宽）
  ctx.save();
  ctx.fillStyle = C.red;
  ctx.globalAlpha = 0.78;
  ctx.beginPath();
  ctx.ellipse(0.4, 0.6, 6.0, 2.0, 0.05, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // 破壳边上插着的碎骨/壳渣（原型的"骨头"）
  poly(ctx, [[-6.2, -2.4], [-6.6, -4.6], [-5.6, -3.4]], C.shellLit, C.shellEdge, 0.35);
  poly(ctx, [[5.8, -2.2], [6.6, -4.4], [6.4, -2.0]], C.shellLit, C.shellEdge, 0.35);
}

/** 细长的苍白双腿 + 三趾大爪脚（原型图：光身子，脚是爪子） */
function chickenLegs(ctx: CanvasRenderingContext2D): void {
  const C = CHICKEN_COL;
  // 后腿（背光侧，深）：从胯到脚
  poly(ctx, [[-2.4, -7.4], [-0.4, -7.4], [-0.9, -3.8], [-2.5, -4.0]], C.skinShade, C.edge, 0.52);
  poly(ctx, [[-2.5, -4.0], [-0.9, -3.8], [-1.4, -0.4], [-2.8, -0.6]], C.skinShade, C.edge, 0.5);
  // 后爪（三趾大爪，向后/向前岔开）
  poly(ctx, [[-3.2, -0.6], [-1.0, -0.5], [-0.4, 0.5], [-1.0, 0.4], [-1.6, 0.9], [-2.1, 0.4], [-2.7, 0.8], [-3.4, 0.3]], C.clawShade, C.edge, 0.5);
  // 前腿（受光侧，亮）：略往前迈
  poly(ctx, [[0.0, -7.3], [1.9, -7.3], [2.4, -3.4], [0.6, -3.6]], C.skinLit, C.edge, 0.52);
  poly(ctx, [[0.6, -3.6], [2.4, -3.4], [3.0, -0.2], [1.2, -0.3]], C.skinLit, C.edge, 0.5);
  // 前爪
  poly(ctx, [[0.7, -0.4], [3.6, -0.3], [4.2, 0.6], [3.5, 0.5], [3.0, 1.1], [2.4, 0.5], [1.9, 1.1], [1.4, 0.5], [0.8, 0.5]], C.clawLit, C.edge, 0.5);
  // 膝盖骨一点亮 + 淡斑
  poly(ctx, [[0.9, -3.8], [1.9, -3.6], [1.9, -3.0], [0.9, -3.2]], '#ffffff', undefined, 0);
  ctx.fillStyle = C.skinSpot;
  ctx.beginPath(); ctx.arc(1.6, -5.6, 0.28, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(2.0, -2.0, 0.24, 0, Math.PI * 2); ctx.fill();
}

/**
 * 躯干：苍白、无毛、瘦长的人形上身。
 * 原型图：肩松、胸脯光、手臂垂着略往后；没有衣服。腰间不系东西（原型光的）。
 * 背面（躯干后）露一点"头转过去"的回旋余量——我们把头和脖子朝右画。
 */
function chickenTorso(ctx: CanvasRenderingContext2D): void {
  const C = CHICKEN_COL;
  const lean = 0.4; // 微前倾

  // 下摆：胯部（光皮）
  poly(ctx, [[-2.7, -9.8], [2.3, -9.8], [2.8, -6.8], [-2.9, -7.0]], C.skinMid, C.edge, 0.62);
  poly(ctx, [[-2.6, -9.6], [0.2, -9.6], [0.0, -7.0], [-2.7, -7.2]], C.skinLit);
  poly(ctx, [[0.8, -9.6], [2.2, -9.6], [2.6, -6.9], [0.9, -7.0]], C.skinShade);

  // 上身（瘦长、窄肩、松肩）
  poly(ctx, [[-2.6 + lean, -15.2], [2.3 + lean, -15.0], [2.5, -9.4], [-2.5, -9.4]], C.skinMid, C.edge, 0.68);
  // 西北受光面（左胸）
  poly(ctx, [[-2.4 + lean, -15.0], [0.2 + lean, -14.9], [0.0, -9.6], [-2.3, -9.6]], C.skinLit);
  // 东南背光面（右肋）
  poly(ctx, [[0.8 + lean, -14.8], [2.1 + lean, -14.8], [2.3, -9.6], [0.9, -9.6]], C.skinShade);
  // 胸骨线（很淡）+ 两道肋骨弧线
  strokeSeg(ctx, 0.0 + lean, -14.4, 0.1, -10.4, C.skinDeep, 0.3);
  strokeSeg(ctx, -1.4 + lean, -13.4, -0.2, -13.0, C.skinDeep, 0.26);
  strokeSeg(ctx, -1.3 + lean, -12.2, -0.2, -11.9, C.skinDeep, 0.26);
  // 胸口淡斑（原型皮肤上的点）
  ctx.fillStyle = C.skinSpot;
  ctx.beginPath(); ctx.arc(-0.9 + lean, -11.0, 0.3, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(0.7 + lean, -12.4, 0.28, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(-0.2 + lean, -9.4, 0.22, 0, Math.PI * 2); ctx.fill();
  // 腋下/肋下阴影
  poly(ctx, [[-2.3 + lean, -13.6], [-1.6 + lean, -13.2], [-1.2, -10.4], [-2.1, -10.2]], C.skinShade, undefined, 0);
}

/**
 * 头：苍白无毛的人头／鸡头的混合——没有喙、没有冠。
 * 原型图：头转到背后，脸朝观众——大白眼（黑瞳小）、没鼻子、张着嘴、参差的牙。
 * 这里朝右画（侧面偏 3/4）：
 *   · 卵形的头，光秃秃（头顶平滑，无毛无冠）；
 *   · 两只大而圆的白眼（黑瞳很小），有点惊恐/无神；
 *   · 眼下一对小鼻孔；
 *   · 张开的嘴：深色口腔 + 上下两排参差的牙；
 *   · 耳朵（小耳，贴在头后）。
 */
function chickenHead(ctx: CanvasRenderingContext2D): void {
  const C = CHICKEN_COL;
  const hx = 0.8;
  const hy = -17.6;

  // 脖子：细长、略前伸
  poly(ctx, [[-1.1, -15.0], [0.8, -15.0], [1.3, hy + 1.5], [-0.3, hy + 1.5]], C.skinMid, C.edge, 0.55);
  poly(ctx, [[-1.0, -14.8], [0.1, -14.8], [0.5, hy + 1.8], [-0.2, hy + 1.8]], C.skinLit);
  poly(ctx, [[0.4, -14.7], [0.7, -14.7], [1.2, hy + 1.7], [0.8, hy + 1.7]], C.skinShade);

  // 头（光秃的卵形；比标准人形头大一点）
  poly(ctx, [
    [hx - 2.0, hy - 1.6], [hx + 1.2, hy - 2.0], [hx + 2.3, hy - 0.6],
    [hx + 2.2, hy + 1.2], [hx + 1.2, hy + 2.4], [hx - 0.9, hy + 2.5], [hx - 2.2, hy + 0.6],
  ], C.skinLit, C.edge, 0.62);
  // 背光面（右下）
  poly(ctx, [[hx + 0.6, hy - 1.6], [hx + 1.8, hy - 0.8], [hx + 2.0, hy + 0.8], [hx + 1.2, hy + 2.0], [hx + 0.4, hy + 2.2]], C.skinShade);
  // 头顶受光一点
  poly(ctx, [[hx - 1.4, hy - 1.4], [hx + 0.6, hy - 1.7], [hx + 0.8, hy - 0.9], [hx - 1.2, hy - 0.8]], '#ffffff', undefined, 0);

  // 小耳（贴在头后，靠左）
  poly(ctx, [[hx - 2.0, hy + 0.2], [hx - 2.5, hy - 0.2], [hx - 2.4, hy + 0.8], [hx - 2.0, hy + 0.8]], C.skinMid, C.edge, 0.4);

  // 两只大圆眼（黑瞳很小、无神）——3/4 侧脸：一近一大一小
  const eye = (ex: number, ey: number, r: number): void => {
    ctx.fillStyle = C.eyeWhite;
    ctx.beginPath(); ctx.arc(ex, ey, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = C.skinDeep; ctx.lineWidth = 0.3; ctx.stroke();
    ctx.fillStyle = C.eyePupil;
    ctx.beginPath(); ctx.arc(ex + r * 0.18, ey + 0.1, r * 0.38, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(ex + r * 0.05, ey - r * 0.25, r * 0.15, 0, Math.PI * 2); ctx.fill();
  };
  eye(hx + 0.5, hy - 0.2, 0.78);
  eye(hx + 1.7, hy - 0.1, 0.62);

  // 鼻孔：两个小点（没鼻子）
  ctx.fillStyle = C.skinDeep;
  ctx.beginPath(); ctx.arc(hx + 1.2, hy + 0.9, 0.16, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(hx + 1.55, hy + 0.9, 0.16, 0, Math.PI * 2); ctx.fill();

  // 张开的嘴：深色口腔 + 参差的牙（上下一排）
  poly(ctx, [[hx + 0.5, hy + 1.45], [hx + 1.9, hy + 1.35], [hx + 1.8, hy + 2.1], [hx + 0.7, hy + 2.15]], C.mouthDark, C.edge, 0.4);
  // 上牙（几颗大小不一的方齿）
  for (let i = 0; i < 4; i += 1) {
    const tx = hx + 0.62 + i * 0.34;
    poly(ctx, [[tx, hy + 1.45], [tx + 0.26, hy + 1.45], [tx + 0.26, hy + 1.45 + 0.34 + (i % 2) * 0.12], [tx, hy + 1.45 + 0.34 + (i % 2) * 0.12]], C.tooth);
  }
  // 下牙
  for (let i = 0; i < 3; i += 1) {
    const tx = hx + 0.9 + i * 0.34;
    poly(ctx, [[tx, hy + 2.1], [tx + 0.26, hy + 2.1], [tx + 0.26, hy + 1.8], [tx, hy + 1.8]], C.tooth);
  }

  // 后脑勺（原型里"头转到背后"：后脑秃秃一大块）——几道浅浅的褶皱线
  strokeSeg(ctx, hx - 1.4, hy + 0.2, hx - 0.9, hy + 1.8, C.skinShade, 0.28);
  strokeSeg(ctx, hx - 1.0, hy - 1.0, hx - 0.4, hy - 1.2, C.skinShade, 0.26);
}

/** 一条垂着的长臂：肩→肘→手（手是几根细长爪指） */
function chickenArm(ctx: CanvasRenderingContext2D, sx: number, sy: number, tx: number, ty: number, shade = false): void {
  const C = CHICKEN_COL;
  const skin = shade ? C.skinShade : C.skinLit;
  const wx = (sx + tx) / 2 + (shade ? -0.6 : 0.4);
  const wy = (sy + ty) / 2;
  // 上臂
  poly(ctx, [[sx, sy], [sx + 1.2, sy + 0.3], [wx + 0.4, wy + 0.4], [wx - 0.6, wy - 0.5]], skin, C.edge, 0.5);
  // 前臂
  poly(ctx, [[wx - 0.5, wy - 0.5], [wx + 0.5, wy + 0.3], [tx + 0.3, ty + 0.4], [tx - 0.7, ty - 0.5]], skin, C.edge, 0.48);
  // 手：掌心 + 几根细长爪指（向下微弯、张开）
  poly(ctx, [[tx - 0.5, ty - 0.2], [tx + 0.7, ty + 0.1], [tx + 0.3, ty + 0.9], [tx - 0.5, ty + 0.5]], skin, C.edge, 0.42);
  poly(ctx, [[tx + 0.3, ty + 0.3], [tx + 0.9, ty + 1.9], [tx + 0.1, ty + 0.8]], C.clawLit, C.edge, 0.35);
  poly(ctx, [[tx - 0.2, ty + 0.6], [tx - 0.1, ty + 2.1], [tx - 0.7, ty + 0.8]], C.clawShade, C.edge, 0.3);
}

/**
 * 否决，人类 —— 苍白、无毛、双足直立的人形（头能转到背后）。
 * 原点 = 脚底中心，1 倍大小；朝右画。
 */
export function paintChickenHuman(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  ctx.save();
  ctx.scale(opts.facing, 1);

  chickenShadow(ctx);
  brokenShell(ctx);
  chickenLegs(ctx);
  chickenTorso(ctx);
  chickenHead(ctx);

  // 前臂（受光侧）：垂着略往后伸，手是细长爪指
  chickenArm(ctx, 2.9, -14.4, 4.4, -10.4, false);
  // 后臂（背光侧）：垂在身后
  chickenArm(ctx, -2.2, -14.4, -3.8, -10.6, true);

  ctx.restore();
}

/** 鸡人的 spec（高度和标准人形一样） */
export const CHICKEN_HUMAN_PAINT = paintChickenHuman;
