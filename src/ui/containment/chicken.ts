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
   否决，人类（chicken-human · 鸡人）—— 拔了毛的双足直立"鸡"
   ------------------------------------------------------------------------
   作者原话（2026-12-19）：「人类是无毛的双足直立的动物」——这只怪物就是
   一只「拔了毛的鸡」，俗称鸡人。

   ── 标准人形约定（参照 `angled-units-era1.ts` / `drawLevySoldier` / `elder.ts`）─
   · 原点 (0,0) = 双脚站立中心，y 向上为负；总高约 21px（头顶 ≈ -19、脚底 0）；
   · **西北受光 / 东南背光**：每个块面都画「受光面（左上亮）+ 背光面（右下暗）」；
   · 脚下投影第一个画，朝东南（右下）；
   · 朝右画（朝左由 opts.facing 镜像）；
   · 阵营色只走小件（脖子上系一条粗布/颈圈），不染整身。

   ── 形象：光秃秃的鸡人 ─────────────────────────────────────────────
   · **头**：鸡头侧面——光秃的粉白肉皮（带鸡皮疙瘩），尖喙 + 红色肉垂/鸡冠（拔了毛还留个肉冠）；
     一只小圆眼（黑瞳）朝右；后颈光秃，能看见"被拔了毛"的一排小羽囊点；
   · **脖子**：细长前伸（鸡脖子），光秃的粉白皮，正面受光、背面阴影；
   · **躯干**：像人一样直立，但瘦长、胸骨像个尖胸脯；光鸡皮，淡粉带灰；
     肋骨/胸骨线用暗线；腰上系一条阵营色布带；
   · **双臂**：拔了毛的"翅膀"——光秃的小臂 + 几根残存硬羽/爪指（像手）；
     前臂往前探（像要抓人），另一条垂下；
   · **腿**：细长、鸡爪脚（三趾）；光秃的粉色腿，膝后一小撮残羽；
   · **残羽**：屁股后被拔秃的地方留几根硬翎（一小撮尾羽），说明"刚被拔完毛"。

   ── 尺寸 ──
   与标准人形同高（约 21 单位）。比老人类更细长、更"光"。
   ========================================================================= */

/** 鸡人的色板：光鸡皮（受光/中调/背光）+ 喙 + 肉冠 + 爪 + 残羽 */
export const CHICKEN_COL = {
  skinLit: '#f1d7c5',     // 受光（西北）粉白肉皮
  skinMid: '#e3c0ab',     // 中调
  skinShade: '#b98f7c',   // 背光（右下）
  skinDeep: '#8b6557',    // 最深（皮褶 / 眼窝 / 阴影线）
  skinSpot: '#c99a86',    // 鸡皮疙瘩/斑点
  beakLit: '#f0c25e',     // 喙受光（暖黄）
  beakShade: '#c9963c',   // 喙背光
  crestLit: '#d8503f',    // 鸡冠/肉垂 受光（红）
  crestShade: '#9e3427',  // 鸡冠背光
  clawLit: '#d9bd7e',     // 爪 受光
  clawShade: '#9c7e47',   // 爪 背光
  eyeWhite: '#f6f1e2',
  eyePupil: '#1f1a14',
  feather: '#c7b9a0',     // 残羽（被拔剩下的硬翎）
  featherShade: '#968a72',
  edge: 'rgba(60, 40, 30, 0.78)',
  edgeSoft: 'rgba(80, 56, 42, 0.5)',
} as const;

function chickenShadow(ctx: CanvasRenderingContext2D): void {
  // 脚下投影：朝东南（右下），和标准人形一致
  ctx.save();
  ctx.fillStyle = 'rgba(28, 23, 17, 0.32)';
  ctx.beginPath();
  ctx.ellipse(1.8, 0.6, 4.8, 2.0, 0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** 细长的鸡腿 + 三趾鸡爪（前/后各一条）；腿光秃，膝后留一小撮残羽 */
function chickenLegs(ctx: CanvasRenderingContext2D): void {
  const C = CHICKEN_COL;
  // 后腿（背光侧，深）
  poly(ctx, [[-1.9, -7.6], [-0.2, -7.6], [-0.9, -3.4], [-2.3, -3.6]], C.skinShade, C.edge, 0.52);
  poly(ctx, [[-2.3, -3.6], [-0.9, -3.4], [-1.4, -0.1], [-2.6, -0.3]], C.skinShade, C.edge, 0.5);
  // 后爪（三趾）
  poly(ctx, [[-3.0, -0.3], [-0.9, -0.2], [-0.5, 0.6], [-1.0, 0.5], [-1.5, 1.0], [-2.0, 0.5], [-2.5, 0.9], [-3.1, 0.4]], C.clawShade, C.edge, 0.5);
  // 前腿（受光侧，亮）
  poly(ctx, [[0.0, -7.5], [1.8, -7.5], [2.2, -3.0], [0.6, -3.2]], C.skinLit, C.edge, 0.52);
  poly(ctx, [[0.6, -3.2], [2.2, -3.0], [2.7, 0.0], [1.0, -0.1]], C.skinLit, C.edge, 0.5);
  // 前爪
  poly(ctx, [[0.5, -0.2], [3.3, -0.1], [3.7, 0.6], [3.1, 0.5], [2.7, 1.1], [2.2, 0.5], [1.8, 1.1], [1.3, 0.5], [0.6, 0.5]], C.clawLit, C.edge, 0.5);
  // 膝盖后一小撮残羽（被拔了毛还剩的一小簇）
  poly(ctx, [[0.4, -3.6], [-0.3, -4.3], [0.2, -4.6], [0.6, -4.1]], C.feather, C.edge, 0.35);
}

/** 躯干：光秃的鸡皮人形身躯——瘦长、胸骨略凸、可见肋骨线；腰间一条阵营色布带 */
function chickenTorso(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }): void {
  const C = CHICKEN_COL;
  const lean = 0.5; // 微前倾（鸡脖子往前探）

  // 腰下的"鸡尾"根部：一小撮被拔剩的硬翎尾巴（在腿后、躯干后）
  poly(ctx, [[-2.4, -9.6], [-4.6, -8.6], [-3.4, -7.0], [-1.8, -7.6]], C.feather, C.edge, 0.45);
  poly(ctx, [[-2.5, -8.9], [-4.2, -8.0], [-3.5, -7.4], [-2.2, -8.0]], C.featherShade, undefined, 0);

  // 下摆（光皮）：胯部往下收窄 → 大腿根
  poly(ctx, [[-2.5, -10.2], [2.2, -10.2], [2.7, -7.0], [-2.7, -7.2]], C.skinMid, C.edge, 0.62);
  poly(ctx, [[-2.4, -10.0], [0.2, -10.0], [0.0, -7.2], [-2.5, -7.4]], C.skinLit);
  poly(ctx, [[0.8, -10.0], [2.1, -10.0], [2.5, -7.1], [0.9, -7.2]], C.skinShade);

  // 上身（瘦长、窄肩）
  poly(ctx, [[-2.5 + lean, -15.6], [2.2 + lean, -15.4], [2.4, -9.8], [-2.4, -9.8]], C.skinMid, C.edge, 0.68);
  // 西北受光面（左胸）
  poly(ctx, [[-2.3 + lean, -15.4], [0.2 + lean, -15.3], [0.0, -10.0], [-2.2, -10.0]], C.skinLit);
  // 东南背光面（右肋）
  poly(ctx, [[0.8 + lean, -15.2], [2.0 + lean, -15.2], [2.2, -10.0], [0.9, -10.0]], C.skinShade);
  // 胸骨（尖胸脯）——中间一条下凹的骨线 + 两侧小肋骨弧线
  strokeSeg(ctx, 0.1 + lean, -15.0, 0.2, -10.6, C.skinDeep, 0.34);
  strokeSeg(ctx, -1.3 + lean, -13.8, -0.1, -13.4, C.skinDeep, 0.3);
  strokeSeg(ctx, -1.2 + lean, -12.6, -0.1, -12.3, C.skinDeep, 0.3);
  strokeSeg(ctx, -1.0 + lean, -11.5, 0.0, -11.2, C.skinDeep, 0.3);
  // 胸口一小片淡黄褐斑（像鸡胸前那块"围兜"色，淡）
  ctx.save();
  ctx.globalAlpha = 0.34;
  poly(ctx, [[-1.7 + lean, -13.4], [0.9 + lean, -13.2], [1.2, -11.2], [-1.4, -11.0]], '#b89a6a');
  ctx.globalAlpha = 1;
  ctx.restore();
  // 胸口的鸡皮疙瘩（几粒小斑）
  ctx.fillStyle = C.skinSpot;
  ctx.beginPath(); ctx.arc(-1.0 + lean, -11.0, 0.3, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(0.6 + lean, -12.0, 0.28, 0, Math.PI * 2); ctx.fill();

  // 腰间：阵营色布带（粗布条，绕腰一圈 + 右边垂一截带尾）
  poly(ctx, [[-2.5, -10.4], [2.3, -10.2], [2.3, -9.3], [-2.5, -9.5]], pal.mid, C.edge, 0.5);
  poly(ctx, [[-2.3, -10.3], [0.2, -10.2], [0.2, -9.4], [-2.3, -9.6]], pal.lit);
  poly(ctx, [[2.0, -9.5], [3.0, -9.0], [2.6, -6.4], [1.8, -6.6]], pal.shade, C.edge, 0.4);

  // 后臂（背光侧）：一条光秃的"翅膀"垂着，末端是爪指
  poly(ctx, [[-2.4 + lean, -15.0], [-1.2 + lean, -14.8], [-1.9, -11.4], [-3.2, -11.8]], C.skinShade, C.edge, 0.52);
  poly(ctx, [[-3.2, -11.8], [-1.9, -11.4], [-2.5, -9.8], [-3.7, -10.0]], C.skinShade, C.edge, 0.5);
  poly(ctx, [[-3.7, -10.0], [-4.6, -8.6], [-3.9, -8.8], [-3.4, -8.2], [-3.0, -9.7]], C.clawShade, C.edge, 0.4);
}

/**
 * 鸡头：侧面朝右的光秃鸡头——
 * 粉白肉皮（鸡皮疙瘩）、尖喙、喙下红肉垂、头顶锯齿红肉冠、一只黑瞳圆眼。
 */
function chickenHead(ctx: CanvasRenderingContext2D): void {
  const C = CHICKEN_COL;
  const hx = 0.9; // 前探（鸡脖子往前伸）
  const hy = -17.4;

  // 脖子：细长，往前伸（从肩到头的斜颈）
  poly(ctx, [[-1.2, -15.4], [0.8, -15.4], [1.8, hy + 1.6], [0.0, hy + 1.6]], C.skinMid, C.edge, 0.55);
  // 脖子受光面
  poly(ctx, [[-1.1, -15.2], [0.1, -15.2], [0.7, hy + 1.8], [-0.1, hy + 1.8]], C.skinLit);
  // 脖子背光面
  poly(ctx, [[0.4, -15.1], [0.8, -15.1], [1.7, hy + 1.7], [1.1, hy + 1.7]], C.skinShade);
  // 脖子上的羽囊小点（拔了毛剩下的小孔）
  ctx.fillStyle = C.skinSpot;
  for (const [px, py] of [[0.0, -14.6], [0.5, -13.8], [0.2, -13.0], [0.8, -12.4]]) {
    ctx.beginPath(); ctx.arc(px, py, 0.22, 0, Math.PI * 2); ctx.fill();
  }

  // 头（光秃的肉蛋形，略大一点：鸡头）
  poly(ctx, [
    [hx - 1.9, hy - 1.3], [hx + 1.4, hy - 1.5], [hx + 2.1, hy + 0.2],
    [hx + 1.5, hy + 1.8], [hx - 0.7, hy + 2.2], [hx - 2.0, hy + 0.6],
  ], C.skinLit, C.edge, 0.62);
  // 背光面（右下）
  poly(ctx, [[hx + 0.5, hy - 1.2], [hx + 1.3, hy - 1.2], [hx + 1.9, hy + 0.3], [hx + 1.3, hy + 1.6], [hx + 0.5, hy + 1.8]], C.skinShade);
  // 头顶鸡皮疙瘩
  ctx.fillStyle = C.skinSpot;
  ctx.beginPath(); ctx.arc(hx - 0.9, hy - 0.7, 0.26, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(hx - 0.1, hy - 1.0, 0.23, 0, Math.PI * 2); ctx.fill();

  // 尖喙（上喙受光黄、下喙背光暗）：比之前更长、更尖
  poly(ctx, [[hx + 1.6, hy + 0.1], [hx + 4.6, hy + 0.5], [hx + 1.8, hy + 0.9]], C.beakLit, C.edge, 0.55);
  poly(ctx, [[hx + 1.7, hy + 0.85], [hx + 3.8, hy + 0.78], [hx + 1.7, hy + 1.35]], C.beakShade, C.edge, 0.45);
  poly(ctx, [[hx + 3.8, hy + 0.45], [hx + 4.6, hy + 0.5], [hx + 3.8, hy + 0.75]], '#a87c2c');

  // 喙下的红色肉垂
  poly(ctx, [[hx + 1.4, hy + 1.1], [hx + 2.0, hy + 1.3], [hx + 1.8, hy + 2.8], [hx + 1.2, hy + 2.3]], C.crestLit, C.edge, 0.42);
  poly(ctx, [[hx + 1.6, hy + 1.4], [hx + 1.95, hy + 1.5], [hx + 1.8, hy + 2.5], [hx + 1.55, hy + 2.1]], C.crestShade);

  // 头顶一排红肉冠（拔了毛还剩的鸡冠，三瓣锯齿）
  poly(ctx, [
    [hx - 1.0, hy - 1.2], [hx - 0.7, hy - 2.5], [hx - 0.1, hy - 1.6],
    [hx + 0.4, hy - 2.8], [hx + 0.8, hy - 1.6], [hx + 1.3, hy - 2.3], [hx + 1.2, hy - 1.1],
  ], C.crestLit, C.edge, 0.5);
  poly(ctx, [[hx - 0.3, hy - 1.5], [hx + 0.35, hy - 2.2], [hx + 0.8, hy - 1.5], [hx + 0.2, hy - 1.2]], C.crestShade);

  // 一只圆眼（侧面只见一只）：白眼圈 + 黑瞳 + 高光
  ctx.fillStyle = C.eyeWhite;
  ctx.beginPath(); ctx.arc(hx + 0.6, hy + 0.15, 0.66, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = C.skinDeep; ctx.lineWidth = 0.28; ctx.stroke();
  ctx.fillStyle = C.eyePupil;
  ctx.beginPath(); ctx.arc(hx + 0.78, hy + 0.18, 0.32, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath(); ctx.arc(hx + 0.67, hy + 0.02, 0.12, 0, Math.PI * 2); ctx.fill();

  // 后脑：拔了毛剩下的残羽（两三根短硬翎往后翘）
  poly(ctx, [[hx - 1.7, hy - 1.2], [hx - 2.8, hy - 2.0], [hx - 1.8, hy - 1.0]], C.feather, C.edge, 0.35);
  poly(ctx, [[hx - 1.8, hy - 0.4], [hx - 2.9, hy - 0.7], [hx - 1.9, hy - 0.1]], C.featherShade, C.edge, 0.3);
}

/** 一条光秃的"翅膀臂"：从肩到肘到爪，爪指是几根尖爪（前爪伸向前方） */
function chickenArm(ctx: CanvasRenderingContext2D, sx: number, sy: number, tx: number, ty: number, shade = false): void {
  const C = CHICKEN_COL;
  const skin = shade ? C.skinShade : C.skinLit;
  const wx = (sx + tx) / 2 + 0.3;
  const wy = (sy + ty) / 2;
  // 上臂
  poly(ctx, [[sx, sy], [sx + 1.3, sy + 0.3], [wx + 0.4, wy + 0.3], [wx - 0.6, wy - 0.5]], skin, C.edge, 0.5);
  // 前臂
  poly(ctx, [[wx - 0.5, wy - 0.5], [wx + 0.5, wy + 0.2], [tx + 0.2, ty + 0.4], [tx - 0.8, ty - 0.5]], skin, C.edge, 0.48);
  // 残羽：肘部后面一小撮
  poly(ctx, [[wx - 0.5, wy - 0.4], [wx - 1.3, wy - 1.3], [wx - 0.9, wy - 0.1]], C.featherShade, C.edge, 0.3);
  // 爪手：掌心 + 三根尖爪（向前抓的姿势）
  poly(ctx, [[tx - 0.5, ty - 0.3], [tx + 0.9, ty], [tx + 0.3, ty + 0.8], [tx - 0.5, ty + 0.4]], skin, C.edge, 0.42);
  poly(ctx, [[tx + 0.5, ty - 0.1], [tx + 2.2, ty - 0.5], [tx + 0.8, ty + 0.2]], C.clawLit, C.edge, 0.35);
  poly(ctx, [[tx + 0.6, ty + 0.3], [tx + 2.4, ty + 0.4], [tx + 0.8, ty + 0.7]], C.clawLit, C.edge, 0.35);
  poly(ctx, [[tx + 0.4, ty + 0.6], [tx + 1.3, ty + 1.5], [tx + 0.1, ty + 0.9]], C.clawShade, C.edge, 0.3);
}

/**
 * 否决，人类（鸡人）—— 一只拔了毛、双足直立的鸡。
 * 原点 = 脚底中心，1 倍大小；朝右画。
 */
export function paintChickenHuman(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const pal = { mid: '#a34a3c', lit: '#c96a56', shade: '#7a3328' }; // 阵营布带的默认红（按阵营色走）

  ctx.save();
  ctx.scale(opts.facing, 1);

  chickenShadow(ctx);
  chickenLegs(ctx);
  chickenTorso(ctx, pal);
  chickenHead(ctx);

  // 前臂（受光侧）：抬起、往前伸（像要抓）
  chickenArm(ctx, 2.9, -14.9, 5.6, -12.8, false);

  // 屁股后面翘起的尾羽（拔了毛还留的几根硬翎，朝后上方翘）——压在最后面
  const C = CHICKEN_COL;
  poly(ctx, [[-2.6, -10.0], [-6.4, -12.2], [-5.8, -11.0], [-2.6, -9.2]], C.feather, C.edge, 0.45);
  poly(ctx, [[-2.6, -9.6], [-5.6, -10.4], [-5.0, -9.4], [-2.4, -8.8]], C.featherShade, C.edge, 0.4);
  poly(ctx, [[-5.8, -11.6], [-7.4, -12.8], [-6.4, -11.2]], C.featherShade, C.edge, 0.3);

  ctx.restore();
}

/** 鸡人的 spec（高度和标准人形一样） */
export const CHICKEN_HUMAN_PAINT = paintChickenHuman;
