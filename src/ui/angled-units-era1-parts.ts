import { breathe, settle, flutter } from './idle.ts';
import { reactRank } from './combat-reaction.ts';
/**
 * 时代 1（青铜）**共用部件基准**——给"时代军备"扩展包里的青铜新兵种用。
 *
 * ------------------------------------------------------------------
 * 这个文件是干什么的
 * ------------------------------------------------------------------
 * 时代军备（`src/core/era-packs.ts`）在青铜时代还有 14 个兵种没有画法。
 * 如果每个兵都从零写，平均 85 行一个；但如果把"腿、脸、躯干、武器"拆成零件，
 * 第二个兵通常只要一二十行（实测铁器：长矛兵 82 行，弩手 19 行）。
 *
 * 所以这个文件负责两件事：
 *   1. 把原版 era1 里**已经存在的成熟零件**（腿 `drawHumanLegs`、脸 `drawHumanFace`、
 *      投影 `drawGroundShadow`）通过 `bronzeParts` 交给外部调用；
 *   2. 补上原版没写、但新兵种**几乎人人都要用**的零件：
 *      躯干 / 手臂 / 握持 / 膝盾 / 青铜兵器（矛、剑、斧）/ 弓 / 短弓 / 盾 / 弓袋 / 兜鍪 / 绑腿 / 布巾。
 *
 * ------------------------------------------------------------------
 * 新兵种怎么写（照这个抄）
 * ------------------------------------------------------------------
 * ```ts
 * import { bronzeMat, bronzeParts, drawBronzeHoplon } from './angled-units-era1-parts.ts';
 *
 * function paintNewGuy(ctx, pal, opts) {
 *   const m = bronzeMat(opts.dim === true);        // ← 注意 dim 是传给 mat 的
 *   const p = bronzeParts(m);                      // ← 这套零件的"把手"
 *   p.shadow(ctx, 2.0, 0.6, 4.7, 2.0);             // 脚下投影（必须第一个画）
 *   p.legs(ctx, 1.0);                              // 双腿（stride 0.7~1.1，膝盖弯传 true）
 *   p.torso(ctx, pal, { lean: 0.55, cloth: m.leatherMid, clothLit: m.leatherLit });  // 躯干
 *   p.head(ctx, pal, { lean: 0.55 });              // 头（可选 helmet / headband / bare）
 *   p.armTo(ctx, pal, 2.8, -13.7, 6.0, -12.0);     // 手臂指向某个点
 *   p.grip(ctx, 5.2, -9.0);                        // 握东西的手
 *   p.spear(ctx, 0, 1, 2.4, -9.0, 1);              // 长矛（竖向）
 * }
 * ```
 *
 * 坐标约定（和原版完全一致，**别自己发明**）：
 * - 原点 (0,0) 是**双脚站立中心**，y 轴向上为负；一个人总高约 21px（头顶 ≈ -19，脚底 = 0）。
 * - 受光方向是**西北**（左上亮、右下暗），所以每个块面都要有"受光面 + 背光面"两块。
 * - 阵营色只走布巾、披风、肩带、盾牌图案，**不要给整件衣服染阵营色**。
 *
 * ------------------------------------------------------------------
 * 一条纪律：不许改原版
 * ------------------------------------------------------------------
 * 原版 era1 的 12 个兵种（戈兵、弓手、斥候……）的**外观必须一个像素都不变**。
 * 所以这个文件里凡是"原版已经在用"的形状，都用**同一组数字重画一遍**，
 * 而不是去改 `angled-units-era1.ts` 里那几个函数。
 * 将来如果原版要改，两边一起改；在那之前，两边各自独立、互不影响。
 */

import { legPoints, type Step } from './march.ts';
import { hand, hinge, type JointPose } from './combat-joints.ts';
import type { AngledUnitPaintOpts, TeamClothPalette } from './angled-units.ts';
import {
  drawGroundShadow,
  drawHumanFace,
  drawHumanLegs,
  getMat,
  poly,
  strokeSeg,
} from './angled-units-era1.ts';

export type { Era1Mat } from './angled-units-era1.ts';
export type { Era1BodyPainter, Era1UnitSpec } from './angled-units-era1.ts';

/** 取一份青铜时代的材质色板（`dim = true` 是"本回合走过了"的灰化版）。 */
export function bronzeMat(dim: boolean) {
  return getMat(dim);
}

/* ================================================================== */
/* 1. 投在格子上的阴影                                                */
/* ================================================================== */

/**
 * 脚下投影。**必须第一个画**，否则会盖住腿。
 * 方向固定朝东南（右下），和松树、城池、其它兵种一致。
 *
 * @param rx 横向半径，单人大约 4.5~4.8
 * @param ry 纵向半径，单人大约 1.9~2.0
 */
function shadow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
): void {
  drawGroundShadow(ctx, cx, cy, rx, ry);
}

/* ================================================================== */
/* 2. 腿                                                              */
/* ================================================================== */

/**
 * 双腿。
 *
 * @param stride 跨步幅度：站定 0.7，正常 0.9~1.0，大步 1.1
 * @param kneel  是否半跪（弓手架姿、蹲伏）
 */
function legs(
  ctx: CanvasRenderingContext2D,
  m: ReturnType<typeof bronzeMat>,
  stride: number,
  kneel = false,
  step?: Step,
): void {
  drawHumanLegs(ctx, m, stride, kneel, step);
}

/* ================================================================== */
/* 3. 躯干                                                            */
/* ================================================================== */

export interface BronzeTorsoOpts {
  /** 上身前倾量（正数往前倾），0.1 站定 / 0.55 微倾 / 0.8 弓步 */
  lean?: number;
  /** 胸甲/短褐的中间色 */
  cloth?: string;
  /** 受光面（西北） */
  clothLit?: string;
  /** 背光面（东南） */
  clothShade?: string;
  /** 下摆长度类型：短褐到 -9.8，长战裙到 -8.2 */
  hem?: 'short' | 'long';
  /** 是否画阵营肩带（斜跨胸口的那条布带） */
  sash?: boolean;
  /** 是否画腰带 */
  belt?: boolean;
  /** 腰带扣颜色（默认青铜亮） */
  beltBuckle?: string;
}

export interface BronzeTorsoOpts {
  /** 上身前倾量（正数往前倾），0.1 站定 / 0.55 微倾 / 0.8 弓步 */
  lean?: number;
  /** 胸甲/短褐的中间色 */
  cloth?: string;
  /** 受光面（西北） */
  clothLit?: string;
  /** 背光面（东南） */
  clothShade?: string;
  /** 下摆长度类型：短褐到 -9.8，长战裙到 -8.2 */
  hem?: 'short' | 'long';
  /** 是否画阵营肩带（斜跨胸口的那条布带） */
  sash?: boolean;
  /** 是否画腰带 */
  belt?: boolean;
  /** 腰带扣颜色（默认青铜亮） */
  beltBuckle?: string;
  /** 肩宽调整（来自 `bodyPlan().shoulder`，正数加宽、负数收窄） */
  shoulder?: number;
}

/**
 * 躯干：下摆 + 上身 + 受光/背光两块 + 阵营肩带 + 腰带。
 *
 * 画完这些，一个人的"衣服"就齐了；护甲（皮甲、胸板、铜鳞）是**另一层**，
 * 由各兵种自己叠在上面（照原版 `drawGeSoldier` 的写法：先画衣服，再叠胸甲）。
 */
function torso(
  ctx: CanvasRenderingContext2D,
  pal: TeamClothPalette,
  m: ReturnType<typeof bronzeMat>,
  o: BronzeTorsoOpts = {},
): void {
  const lean = o.lean ?? 0.3;
  const cloth = o.cloth ?? m.hempMid;
  const clothLit = o.clothLit ?? m.hempLit;
  const clothShade = o.clothShade ?? m.hempShade;
  const long = o.hem === 'long';

  // 下摆
  if (long) {
    poly(ctx, [[-2.7, -9.8], [2.5, -9.8], [3.1, -8.2], [-3.0, -8.4]], cloth, m.edge, 0.62);
    poly(ctx, [[-2.6, -9.6], [0.2, -9.6], [0.0, -8.3], [-2.8, -8.5]], clothLit);
    poly(ctx, [[0.9, -9.6], [2.4, -9.6], [2.9, -8.3], [1.0, -8.4]], clothShade);
  } else {
    poly(ctx, [[-2.6, -9.8], [2.4, -9.8], [3.0, -6.5], [-2.9, -6.8]], cloth, m.edge, 0.65);
    poly(ctx, [[-2.5, -9.6], [0.3, -9.6], [0.1, -6.7], [-2.7, -6.9]], clothLit);
    poly(ctx, [[0.9, -9.6], [2.3, -9.6], [2.8, -6.6], [1.1, -6.7]], clothShade);
  }

  // 上身（`sw` = 肩宽调整，来自体型）
  const sw = o.shoulder ?? 0;
  poly(ctx, [[-2.7 + lean - sw, -15.4], [2.3 + lean + sw, -15.2], [2.5, -9.6], [-2.5, -9.6]], cloth, m.edge, 0.7);
  poly(ctx, [[-2.5 + lean - sw, -15.2], [0.3 + lean, -15.1], [0.0, -9.8], [-2.3 - sw * 0.6, -9.8]], clothLit);
  poly(ctx, [[0.9 + lean, -15.0], [2.1 + lean + sw, -15.0], [2.3 + sw * 0.6, -9.8], [1.0, -9.8]], clothShade);

  // 阵营肩带
  if (o.sash !== false) {
    poly(ctx, [[-2.4 + lean - sw, -15.3], [-0.4 + lean, -15.3], [2.4, -10.0], [0.8, -9.8]], pal.mid);
    poly(ctx, [[-2.3 + lean - sw, -15.2], [-1.1 + lean, -15.2], [0.9, -11.4], [0.0, -11.4]], pal.lit);
    poly(ctx, [[0.8, -11.4], [1.7, -11.4], [2.3, -10.1], [1.2, -10.0]], pal.shade);
  }

  // 腰带
  if (o.belt !== false) {
    poly(ctx, [[-2.6, -10.2], [2.5, -10.0], [2.5, -9.2], [-2.6, -9.4]], m.leatherDark);
    if (o.beltBuckle) {
      poly(ctx, [[-0.6, -10.2], [0.8, -10.1], [0.8, -9.3], [-0.6, -9.4]], o.beltBuckle);
    }
  }
}

/* ================================================================== */
/* 4. 头                                                              */
/* ================================================================== */

export type BronzeHeadwear =
  /** 光着头（只画头发） */
  | 'bare'
  /** 阵营额巾（细布条 + 脑后飘带） */
  | 'headband'
  /** 束发发髻（朴素，无巾） */
  | 'topknot'
  /** 青铜小兜鍪（原版戈兵那种） */
  | 'cap'
  /** 草笠（原版农民那种宽檐帽） */
  | 'straw'
  /** 不画头饰（已有自己的头盔时用，比如画完再叠） */
  | 'none';

export interface BronzeHeadOpts {
  lean?: number;
  /** 头顶 y（默认 -18） */
  y?: number;
  wear?: BronzeHeadwear;
  /** 头发颜色（默认 m.hairDark） */
  hair?: 'dark' | 'light';
  /** 头的垂直偏移（来自 `bodyPlan().headDrop`：矮壮的头压低、魁梧的头抬高） */
  drop?: number;
}

/** 头 + 可选头饰。返回实际用的 hx / hy，方便调用方把武器/手臂对准。 */
function head(
  ctx: CanvasRenderingContext2D,
  pal: TeamClothPalette,
  m: ReturnType<typeof bronzeMat>,
  o: BronzeHeadOpts = {},
): { hx: number; hy: number } {
  const lean = o.lean ?? 0.3;
  // 头和肩膀一起按 lean 前移，保证脖子落在锁骨中间（否则前倾时头会"脖子悬空"）
  const hx = lean * 1.1;
  const hy = (o.y ?? -18.0) + (o.drop ?? 0);
  drawHumanFace(ctx, m, hx, hy);

  const hairDark = o.hair === 'light' ? m.hairLit : m.hairDark;
  const wear = o.wear ?? 'headband';

  // 头发：除了"青铜兜鍪"以外都先画一层头发打底
  if (wear !== 'cap') {
    poly(ctx, [
      [hx - 2.1, hy - 0.8], [hx - 1.8, hy - 2.6], [hx + 0.5, hy - 3.0],
      [hx + 1.9, hy - 2.0], [hx + 1.7, hy - 0.9], [hx - 0.5, hy - 1.1],
    ], hairDark, m.edge, 0.58);
    poly(ctx, [[hx - 1.7, hy - 2.3], [hx + 0.2, hy - 2.8], [hx + 0.4, hy - 1.8], [hx - 1.6, hy - 1.5]], m.hairLit);
  }

  if (wear === 'headband') {
    poly(ctx, [[hx - 2.0, hy - 1.4], [hx + 1.8, hy - 1.4], [hx + 1.8, hy - 0.4], [hx - 2.0, hy - 0.4]], pal.mid);
    poly(ctx, [[hx - 1.9, hy - 1.3], [hx + 0.2, hy - 1.3], [hx + 0.2, hy - 0.5], [hx - 1.9, hy - 0.5]], pal.lit);
    // 脑后飘带尾端
    poly(ctx, [[hx - 2.1, hy - 1.1], [hx - 3.4, hy - 0.2], [hx - 3.0, hy + 0.5], [hx - 1.9, hy - 0.4]], pal.shade);
  } else if (wear === 'topknot') {
    // 脑后小发髻
    poly(ctx, [[hx - 2.9, hy - 1.8], [hx - 1.8, hy - 2.4], [hx - 1.6, hy - 0.9], [hx - 2.7, hy - 0.7]], hairDark, m.edge, 0.5);
  } else if (wear === 'straw') {
    // 宽檐草笠
    poly(ctx, [[hx - 4.2, hy - 1.0], [hx + 4.0, hy - 1.2], [hx + 2.1, hy - 4.4], [hx - 1.9, hy - 4.4]], m.thatchMid, m.edge, 0.6);
    poly(ctx, [[hx - 3.8, hy - 1.2], [hx - 0.2, hy - 1.4], [hx - 0.4, hy - 4.0], [hx - 1.7, hy - 4.0]], m.thatchLit);
  } else if (wear === 'cap') {
    // 青铜小兜鍪（和原版戈兵完全同一组数字）
    poly(ctx, [
      [hx - 2.3, hy - 0.6], [hx - 2.2, hy - 2.6], [hx - 0.6, hy - 3.6],
      [hx + 1.0, hy - 3.4], [hx + 2.1, hy - 2.2], [hx + 2.0, hy - 0.7],
    ], m.leatherMid, m.edge, 0.62);
    poly(ctx, [[hx - 2.0, hy - 2.4], [hx - 0.6, hy - 3.4], [hx + 0.4, hy - 3.3], [hx + 0.1, hy - 1.3], [hx - 2.0, hy - 1.2]], m.leatherLit);
    poly(ctx, [[hx - 2.3, hy - 1.1], [hx + 2.1, hy - 1.1], [hx + 2.1, hy - 0.3], [hx - 2.3, hy - 0.3]], m.bronzeMid, m.edge, 0.45);
    poly(ctx, [[hx - 2.2, hy - 1.0], [hx + 0.3, hy - 1.0], [hx + 0.3, hy - 0.4], [hx - 2.2, hy - 0.4]], m.bronzeLit);
    poly(ctx, [[hx - 0.5, hy - 3.9], [hx + 0.5, hy - 3.9], [hx + 0.4, hy - 3.2], [hx - 0.4, hy - 3.2]], m.bronzeLit);
  }

  return { hx, hy };
}

/* ================================================================== */
/* 5. 手臂与握持                                                      */
/* ================================================================== */

/**
 * 一条伸向目标点的手臂。
 *
 * @param sx,sy 肩部起点（一般在 -14 ~ -14.8 之间）
 * @param tx,ty 手的位置
 * @param shade 用背光肤色（后手臂）还是受光肤色（前手臂）
 */
function armTo(
  ctx: CanvasRenderingContext2D,
  m: ReturnType<typeof bronzeMat>,
  sx: number,
  sy: number,
  tx: number,
  ty: number,
  shade = false,
): void {
  const skin = shade ? m.skinShade : m.skinLit;
  const wx = (sx + tx) / 2 + (ty > sy ? 0.6 : -0.3);
  const wy = (sy + ty) / 2;
  poly(ctx, [[sx, sy], [sx + 1.4, sy + 0.5], [tx + 0.3, ty + 0.5], [tx - 0.8, ty - 0.6]], skin, m.edge, 0.52);
  poly(ctx, [[sx + 0.1, sy + 0.1], [sx + 0.8, sy + 0.4], [wx, wy], [wx - 0.5, wy - 0.3]], skin);
}

/** 握东西的那只手。
 *
 * **画法很重要**：手要画在武器的**上面**（后画），并且把手指方向画出来
 * （几道短弧斜着包住杆），否则看起来像"武器从背后穿过去"。
 * 单画一个圆点是不够的 —— 试过，杆从圆点正中间穿过时，视觉上像杆在手的后面。
 */
function grip(ctx: CanvasRenderingContext2D, m: ReturnType<typeof bronzeMat>, x: number, y: number, r = 1.05, angle = 0): void {
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  // 掌心
  ctx.fillStyle = m.skinLit;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  // 三道手指：沿杆的垂直方向排开，绕杆"包"过去
  const px = -sa;
  const py = ca;
  for (let i = -1; i <= 1; i++) {
    const ox = x + px * i * r * 0.62;
    const oy = y + py * i * r * 0.62;
    ctx.beginPath();
    ctx.moveTo(ox - ca * r * 0.95, oy - sa * r * 0.95);
    ctx.lineTo(ox + ca * r * 0.95, oy + sa * r * 0.95);
    ctx.strokeStyle = m.skinShade;
    ctx.lineWidth = r * 0.42;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
}

/* ================================================================== */
/* 6. 青铜兵器                                                        */
/* ================================================================== */

/**
 * 长矛 / 戈 / 剑 之类的**杆状兵器**统一入口：先画暗边，再画杆，再画一道受光亮脊。
 *
 * @param ax,ay 杆尾（脚下那头）
 * @param bx,by 杆头
 * @param thick 杆粗（1.0 细矛 / 1.35 长矛 / 1.6 粗杆）
 */
function shaft(
  ctx: CanvasRenderingContext2D,
  m: ReturnType<typeof bronzeMat>,
  ax: number, ay: number,
  bx: number, by: number,
  thick = 1.15,
): void {
  strokeSeg(ctx, ax, ay, bx, by, m.edge, thick + 0.85);
  strokeSeg(ctx, ax, ay, bx, by, m.woodDark, thick);
  strokeSeg(ctx, ax + 0.25, ay - 0.2, bx - 0.2, by - 0.2, m.woodLit, 0.45);
}

/**
 * 矛尖：沿着杆的方向延伸出的三棱铜镞。
 *
 * @param tipX,tipY 杆头坐标
 * @param dx,dy     杆的方向单位向量（指向矛尖）
 * @param len       镞长（3.5 短矛 / 5 长矛）
 */
function spearTip(
  ctx: CanvasRenderingContext2D,
  m: ReturnType<typeof bronzeMat>,
  tipX: number, tipY: number,
  dx: number, dy: number,
  len = 4.4,
): void {
  const px = -dy;
  const py = dx;
  const end: readonly [number, number] = [tipX + dx * len, tipY + dy * len];
  const l: readonly [number, number] = [tipX + dx * 1.0 + px * 1.15, tipY + dy * 1.0 + py * 1.15];
  const r: readonly [number, number] = [tipX + dx * 1.0 - px * 1.15, tipY + dy * 1.0 - py * 1.15];
  poly(ctx, [[tipX - dx * 0.4, tipY - dy * 0.4], l, end, r], m.bronzeShade, m.edge, 0.55);
  poly(ctx, [[tipX - dx * 0.4, tipY - dy * 0.4], l, end], m.bronzeLit);
}

/** 完整的一支青铜长矛（杆 + 麻绳缠扎 + 铜镞）。
 *
 * @param gripAt 0~1，握持点在杆上的位置。给了它就**顺手把手画在这个点上**，
 *   保证"手包在杆外面"、看起来是人握着矛，而不是矛从背后穿过去。
 *   不传则不画手（比如插在地上的旗杆、靠在墙上的矛）。
 */
function spear(
  ctx: CanvasRenderingContext2D,
  m: ReturnType<typeof bronzeMat>,
  ax: number, ay: number,
  bx: number, by: number,
  thick = 1.15,
  tipLen = 4.4,
  gripAt?: number,
): void {
  const dx0 = bx - ax;
  const dy0 = by - ay;
  const len = Math.hypot(dx0, dy0) || 1;
  const ux = dx0 / len;
  const uy = dy0 / len;
  shaft(ctx, m, ax, ay, bx, by, thick);
  // 麻绳缠扎
  const px = -uy;
  const py = ux;
  strokeSeg(ctx, bx - ux * 1.0 + px * 0.9, by - uy * 1.0 + py * 0.9, bx - ux * 1.0 - px * 0.9, by - uy * 1.0 - py * 0.9, m.hempMid, 1.25);
  spearTip(ctx, m, bx, by, ux, uy, tipLen);
  // 手画在杆**之后**，才会盖在杆上面
  if (gripAt !== undefined) {
    grip(ctx, m, ax + dx0 * gripAt, ay + dy0 * gripAt, thick * 0.95, Math.atan2(dy0, dx0));
  }
}

/** 青铜短剑（三段：刃身 + 受光棱 + 护手），默认竖握、刃尖朝上。 */
function sword(
  ctx: CanvasRenderingContext2D,
  m: ReturnType<typeof bronzeMat>,
  hx: number, hy: number,
  angle = -1.15,
  len = 11,
): void {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const px = -dy * 0.95;
  const py = dx * 0.95;
  const base: readonly [number, number] = [hx + dx * 1.6, hy + dy * 1.6];
  const tip: readonly [number, number] = [hx + dx * len, hy + dy * len];
  poly(ctx, [base, [base[0] + px, base[1] + py], tip, [tip[0] - px * 0.15, tip[1] - py * 0.15]], m.bronzeShade, m.edge, 0.5);
  poly(ctx, [base, [base[0] + px * 0.45, base[1] + py * 0.45], [tip[0], tip[1]], [base[0] - px * 0.05, base[1] - py * 0.05]], m.bronzeLit);
  // 护手
  strokeSeg(ctx, hx - 1.3, hy, hx + 1.4, hy - 0.3, m.bronzeMid, 1.5);
  // 手包在柄上（后画，所以盖在剑柄外面）
  grip(ctx, m, hx, hy, 1.0, Math.atan2(dy, dx));
}

/** 青铜战斧（短柄 + 单面斧刃），`angle` 是斧柄方向（-1.4 约等于竖直向上偏左）。
 *
 * 注意：`hx,hy` 是**手的位置**，柄从手往上长到刃、往下只留一小截。
 * 所以柄头就在手上方 len 处；柄尾不到 -2.5，别画太长，否则会拖到地上。
 */
function axe(
  ctx: CanvasRenderingContext2D,
  m: ReturnType<typeof bronzeMat>,
  hx: number, hy: number,
  angle = -1.4,
  len = 11,
): void {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const tipX = hx + dx * len;
  const tipY = hy + dy * len;
  // 柄：手上方到刃、手下只露 1.6（握把在柄中上段，符合挥斧的握法）
  shaft(ctx, m, hx - dx * 1.6, hy - dy * 1.6, tipX, tipY, 1.15);
  const px = -dy;
  const py = dx;
  // 斧刃贴着柄头，朝杆的**右侧**鼓出去；刃背仍与杆相连，不会飘
  poly(ctx, [
    [tipX - px * 0.9 + dx * 0.6, tipY - py * 0.9 + dy * 0.6],
    [tipX + px * 3.2 + dx * 0.2, tipY + py * 3.2 + dy * 0.2],
    [tipX + px * 4.6 - dx * 1.6, tipY + py * 4.6 - dy * 1.6],
    [tipX + px * 4.2 - dx * 4.2, tipY + py * 4.2 - dy * 4.2],
    [tipX + px * 2.4 - dx * 4.6, tipY + py * 2.4 - dy * 4.6],
    [tipX + px * 0.9 - dx * 2.2, tipY + py * 0.9 - dy * 2.2],
  ], m.bronzeMid, m.edge, 0.55);
  // 受光的刃面
  poly(ctx, [
    [tipX + px * 1.0 - dx * 0.4, tipY + py * 1.0 - dy * 0.4],
    [tipX + px * 3.1 - dx * 0.6, tipY + py * 3.1 - dy * 0.6],
    [tipX + px * 4.1 - dx * 2.0, tipY + py * 4.1 - dy * 2.0],
    [tipX + px * 2.6 - dx * 2.6, tipY + py * 2.6 - dy * 2.6],
  ], m.bronzeLit);
  // 柄头小铜箍，把刃和杆在视觉上钉住
  poly(ctx, [
    [tipX - px * 1.2, tipY - py * 1.2],
    [tipX + px * 1.2, tipY + py * 1.2],
    [tipX + px * 1.2 - dx * 1.4, tipY + py * 1.2 - dy * 1.4],
    [tipX - px * 1.2 - dx * 1.4, tipY - py * 1.2 - dy * 1.4],
  ], m.bronzeShade, m.edge, 0.4);
  // 手包在柄上（后画，所以盖在柄外面）
  grip(ctx, m, hx, hy, 1.1, Math.atan2(dy, dx));
}

/* ================================================================== */
/* 7. 弓与箭                                                          */
/* ================================================================== */

/**
 * 反曲大弓（拉满弦 + 搭箭）。
 *
 * @param hx,hy   持弓手位置
 * @param drawX,drawY 拉弦手位置
 * @param scale   弓的大小（1 = 原版弓手那种大弓）
 */
function bow(
  ctx: CanvasRenderingContext2D,
  m: ReturnType<typeof bronzeMat>,
  hx: number, hy: number,
  drawX: number, drawY: number,
  scale = 1,
  empty = false,
): void {
  const s = scale;
  const bowTopX = hx - 0.8 * s;
  const bowTopY = hy - 8.6 * s;
  const bowBotX = hx - 1.6 * s;
  const bowBotY = hy + 7.6 * s;
  const bowMidX = hx + 2.2 * s;

  // 弦
  ctx.beginPath();
  ctx.moveTo(bowTopX, bowTopY);
  ctx.lineTo(drawX, drawY);
  ctx.lineTo(bowBotX, bowBotY);
  ctx.strokeStyle = 'rgba(244, 238, 222, 0.85)';
  ctx.lineWidth = 0.65;
  ctx.stroke();

  // 弓臂：暗边 → 暖木 → 受光脊
  for (const [col, w] of [[m.edge, 1.5], [m.woodMid, 0.95], [m.woodLit, 0.4]] as const) {
    ctx.beginPath();
    ctx.moveTo(bowTopX, bowTopY);
    ctx.quadraticCurveTo(bowMidX + 1.0 * s, hy - 2.8 * s, hx + 1.0 * s, hy);
    ctx.quadraticCurveTo(bowMidX + 0.6 * s, hy + 2.8 * s, bowBotX, bowBotY);
    ctx.strokeStyle = col;
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  // 搭在弦上的箭
  if (empty) return;
  strokeSeg(ctx, drawX, drawY, hx + 1.4 * s, hy - 0.2, m.woodMid, 0.8);
  poly(ctx, [[hx + 1.4 * s, hy - 0.2], [hx + 2.6 * s, hy - 0.9], [hx + 2.4 * s, hy + 0.5]], m.bronzeMid, m.edge, 0.35);
}

/** 背在身后的箭袋（露出三支白羽箭尾）——弓手最有辨识度的一件。 */
function quiver(
  ctx: CanvasRenderingContext2D,
  m: ReturnType<typeof bronzeMat>,
  lean: number,
  scale = 1,
): void {
  const s = scale;
  poly(ctx, [[-4.8 * s + lean, -16.8 * s], [-3.0 * s + lean, -17.4 * s], [-1.2 * s, -10.8 * s], [-3.0 * s, -10.4 * s]], m.leatherDark, m.edge, 0.55);
  poly(ctx, [[-4.6 * s + lean, -16.7 * s], [-3.5 * s + lean, -17.1 * s], [-2.0 * s, -11.0 * s], [-2.9 * s, -10.8 * s]], m.leatherLit);
  strokeSeg(ctx, -4.6 * s + lean, -17.1 * s, -5.6 * s + lean, -19.2 * s, m.woolLit, 1.0 * s);
  strokeSeg(ctx, -3.9 * s + lean, -17.3 * s, -4.7 * s + lean, -19.6 * s, m.woolMid, 1.0 * s);
  strokeSeg(ctx, -3.2 * s + lean, -17.4 * s, -3.8 * s + lean, -19.4 * s, m.woolLit, 0.9 * s);
}

/* ================================================================== */
/* 8. 盾                                                              */
/* ================================================================== */

/**
 * 阵营纹样：一条横带 + 一个色块。用在盾面、披风、旗帜上，提供"这是谁"的远景读数。
 *
 * @param kind 'bar' 横带 / 'patch' 方块 / 'chevron' 人字
 */
export function drawBronzeCrest(
  ctx: CanvasRenderingContext2D,
  pal: TeamClothPalette,
  m: ReturnType<typeof bronzeMat>,
  cx: number, cy: number,
  w: number, h: number,
  kind: 'bar' | 'patch' | 'chevron' = 'bar',
): void {
  if (kind === 'bar') {
    poly(ctx, [[cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2], [cx + w / 2, cy + h / 2], [cx - w / 2, cy + h / 2]], pal.mid, m.edge, 0.35);
    poly(ctx, [[cx - w / 2, cy - h / 2], [cx, cy - h / 2], [cx, cy + h / 2], [cx - w / 2, cy + h / 2]], pal.lit);
  } else if (kind === 'patch') {
    poly(ctx, [[cx - w / 2, cy - h / 2], [cx + w / 2, cy - h / 2], [cx + w / 2, cy + h / 2], [cx - w / 2, cy + h / 2]], pal.mid);
  } else {
    poly(ctx, [
      [cx - w / 2, cy + h / 2], [cx, cy - h / 2], [cx + w / 2, cy + h / 2],
      [cx + w / 4, cy + h / 2], [cx, cy - h / 6], [cx - w / 4, cy + h / 2],
    ], pal.mid);
  }
}

export type BronzeShieldShape = 'round' | 'oval' | 'rect';

/**
 * 盾（青铜包边 + 皮革或木面 + 阵营纹样）。
 *
 * @param shape 'round' 圆盾（希腊式）/ 'oval' 椭圆盾 / 'rect' 方盾（罗马式）
 * @param r     半径或半宽
 */
export function drawBronzeShield(
  ctx: CanvasRenderingContext2D,
  pal: TeamClothPalette,
  m: ReturnType<typeof bronzeMat>,
  cx: number, cy: number,
  r: number,
  shape: BronzeShieldShape = 'round',
  crest: 'bar' | 'patch' | 'chevron' = 'bar',
): void {
  if (shape === 'round') {
    ctx.beginPath();
    ctx.ellipse(cx, cy, r, r * 0.92, 0, 0, Math.PI * 2);
    ctx.fillStyle = m.leatherMid;
    ctx.fill();
    ctx.strokeStyle = m.bronzeMid;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // 受光的一侧弧面
    ctx.beginPath();
    ctx.ellipse(cx - r * 0.18, cy - r * 0.18, r * 0.62, r * 0.56, 0, Math.PI * 0.85, Math.PI * 1.55);
    ctx.strokeStyle = m.bronzeLit;
    ctx.lineWidth = 0.9;
    ctx.stroke();
    drawBronzeCrest(ctx, pal, m, cx, cy, r * 0.9, r * 0.34, crest);
  } else if (shape === 'oval') {
    ctx.beginPath();
    ctx.ellipse(cx, cy, r, r * 1.35, 0, 0, Math.PI * 2);
    ctx.fillStyle = m.leatherMid;
    ctx.fill();
    ctx.strokeStyle = m.bronzeShade;
    ctx.lineWidth = 1.4;
    ctx.stroke();
    drawBronzeCrest(ctx, pal, m, cx, cy, r * 1.1, r * 0.4, crest);
  } else {
    poly(ctx, [[cx - r, cy - r * 1.3], [cx + r, cy - r * 1.3], [cx + r, cy + r * 1.3], [cx - r, cy + r * 1.3]], m.leatherMid, m.bronzeShade, 1.4);
    // 罗马式弧形边
    poly(ctx, [[cx - r, cy - r * 1.3], [cx + r, cy - r * 1.3], [cx + r, cy - r * 1.0], [cx - r, cy - r * 1.0]], m.bronzeMid);
    drawBronzeCrest(ctx, pal, m, cx, cy, r * 1.1, r * 0.42, crest);
  }
}

/* ================================================================== */
/* 9. 护具（叠在躯干之上）                                            */
/* ================================================================== */

/**
 * 胫甲 / 绑腿 / 护肩 这类**叠在已画好的部位上**的小件。
 *
 * @param kind 'greaves' 胫甲（小腿铜板）/ 'bracer' 护腕 / 'pauldron' 护肩
 */
export function drawBronzeArmor(
  ctx: CanvasRenderingContext2D,
  m: ReturnType<typeof bronzeMat>,
  kind: 'greaves' | 'bracer' | 'pauldron',
  x: number, y: number,
  w = 2.4,
): void {
  if (kind === 'greaves') {
    poly(ctx, [[x - w / 2, y - 2.2], [x + w / 2 + 0.2, y - 2.0], [x + w / 2 - 0.2, y + 0.3], [x - w / 2, y + 0.1]], m.bronzeMid, m.edge, 0.4);
    poly(ctx, [[x - w / 2 + 0.2, y - 2.0], [x + 0.1, y - 1.9], [x - 0.1, y + 0.1], [x - w / 2 + 0.2, y + 0.1]], m.bronzeLit);
  } else if (kind === 'bracer') {
    poly(ctx, [[x - w / 2, y - 1.4], [x + w / 2, y - 1.1], [x + w / 2, y + 1.1], [x - w / 2, y + 1.4]], m.bronzeMid, m.edge, 0.4);
    poly(ctx, [[x - w / 2 + 0.2, y - 1.2], [x - 0.1, y - 1.1], [x - 0.1, y + 1.0], [x - w / 2 + 0.2, y + 1.2]], m.bronzeLit);
  } else {
    poly(ctx, [[x - w, y], [x - w * 0.5, y - 1.8], [x + w * 0.7, y - 1.5], [x + w, y + 0.4], [x, y + 1.4], [x - w + 0.3, y + 1.0]], m.bronzeMid, m.edge, 0.45);
    poly(ctx, [[x - w * 0.5, y - 1.5], [x + w * 0.5, y - 1.3], [x + w * 0.1, y - 0.2], [x - w * 0.6, y - 0.1]], m.bronzeLit);
  }
}

/* ================================================================== */
/* 10. 成套把手：一次拿到上面所有零件                                  */
/* ================================================================== */

/**
 * 拿到这套零件。每个新兵种的 `paint` 开头调一次就行。
 *
 * 形状和 `Era2Mat` 那套"m"参数一样：都是第一个参数传色板、后面传几何。
 */
export function bronzeParts(m: ReturnType<typeof bronzeMat>) {
  return {
    mat: m,
    shadow: (ctx: CanvasRenderingContext2D, cx = 2.0, cy = 0.6, rx = 4.7, ry = 2.0) => shadow(ctx, cx, cy, rx, ry),
    legs: (ctx: CanvasRenderingContext2D, stride = 0.9, kneel = false, step?: Step) => legs(ctx, m, stride, kneel, step),
    torso: (ctx: CanvasRenderingContext2D, pal: TeamClothPalette, o: BronzeTorsoOpts = {}) => torso(ctx, pal, m, o),
    head: (ctx: CanvasRenderingContext2D, pal: TeamClothPalette, o: BronzeHeadOpts = {}) => head(ctx, pal, m, o),
    armTo: (ctx: CanvasRenderingContext2D, sx: number, sy: number, tx: number, ty: number, shade = false) => armTo(ctx, m, sx, sy, tx, ty, shade),
    grip: (ctx: CanvasRenderingContext2D, x: number, y: number, r = 1.05, angle = 0) => grip(ctx, m, x, y, r, angle),
    shaft: (ctx: CanvasRenderingContext2D, ax: number, ay: number, bx: number, by: number, thick = 1.15) => shaft(ctx, m, ax, ay, bx, by, thick),
    spear: (ctx: CanvasRenderingContext2D, ax: number, ay: number, bx: number, by: number, thick = 1.15, tipLen = 4.4, gripAt?: number) => spear(ctx, m, ax, ay, bx, by, thick, tipLen, gripAt),
    spearTip: (ctx: CanvasRenderingContext2D, tx: number, ty: number, dx: number, dy: number, len = 4.4) => spearTip(ctx, m, tx, ty, dx, dy, len),
    sword: (ctx: CanvasRenderingContext2D, hx: number, hy: number, angle = -1.15, len = 11) => sword(ctx, m, hx, hy, angle, len),
    axe: (ctx: CanvasRenderingContext2D, hx: number, hy: number, angle = -1.4, len = 13) => axe(ctx, m, hx, hy, angle, len),
    bow: (ctx: CanvasRenderingContext2D, hx: number, hy: number, drawX: number, drawY: number, scale = 1, empty = false) => bow(ctx, m, hx, hy, drawX, drawY, scale, empty),
    quiver: (ctx: CanvasRenderingContext2D, lean = 0.3, scale = 1) => quiver(ctx, m, lean, scale),
    shield: (ctx: CanvasRenderingContext2D, pal: TeamClothPalette, cx: number, cy: number, r: number, shape: BronzeShieldShape = 'round', crest: 'bar' | 'patch' | 'chevron' = 'bar') => drawBronzeShield(ctx, pal, m, cx, cy, r, shape, crest),
    armor: (ctx: CanvasRenderingContext2D, kind: 'greaves' | 'bracer' | 'pauldron', x: number, y: number, w = 2.4) => drawBronzeArmor(ctx, m, kind, x, y, w),
    /** 直接画多边形（兜底用） */
    poly: (ctx: CanvasRenderingContext2D, pts: ReadonlyArray<readonly [number, number]>, fill: string, stroke?: string, lw?: number) => poly(ctx, pts, fill, stroke ?? m.edge, lw),
  };
}

/** 尺寸基准：新兵种登记进 `ERA1_MOD_UNIT_SPECS` 时照这个抄。 */
export const BRONZE_SPEC_BASELINE = {
  /** 单人步兵 */
  infantry: { hitTop: 26, ringRx: 9.8, ringRy: 4.2 },
  /** 拿长兵器的（戈、长矛），头顶更高 */
  polearm: { hitTop: 29, ringRx: 9.8, ringRy: 4.2 },
  /** 持大盾的，光环略宽 */
  shield: { hitTop: 27, ringRx: 10.4, ringRy: 4.4 },
  /** 战车 / 攻城槌这类大件 */
  vehicle: { hitTop: 32, ringRx: 12.2, ringRy: 5.2, barY: 5.6 },
  /** 水面单位（必须 waterUnit: true，否则会画陆地光环） */
  water: { hitTop: 26, waterUnit: true, barY: 6.0 },
  /** 建筑 */
  building: { hitTop: 30, ringRx: 11.6, ringRy: 5.0, barY: 5.8 },
} as const;

/** 这个文件的 `paint` 签名（和 `AngledUnitPainter` 一致，方便直接登记）。 */
export type BronzePartPainter = (ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts) => void;

/* ================================================================== */
/* 11. 身材：同一套零件换比例                                          */
/* ================================================================== */

/**
 * 青铜兵种的身体类型。
 *
 * **为什么要这个**：同一个时代的兵如果都长得一样高，玩家在棋盘上分不清。
 * 原版已经靠"武器"拉开差距了（戈 vs 弓 vs 木矛），但新兵种里有很多
 * "武器也差不多"的（投石兵 / 标枪兵 / 努比亚弓手都是远程），
 * 所以再加一层**体型差**：矮壮的投石兵、纤细的弓手、宽肩的斧手。
 *
 * 每个类型给出的是：整体缩放 + 上身宽度系数 + 头的相对位置。
 * 用法见 `bodyPlan()` 和下面的 `withBody()`。
 */
export type BronzeBodyType =
  /** 标准壮年男子（原版戈兵那种） */
  | 'regular'
  /** 矮壮敦实：个头矮、肩宽、腿短——投石兵、工匠 */
  | 'stocky'
  /** 纤细修长：个头中等、肩窄——弓手、轻装侦察 */
  | 'lithe'
  /** 高大魁梧：个头高、肩极宽——战斧手、重甲 */
  | 'burly';

export interface BronzeBodyPlan {
  /** 整体缩放（1 = 原版比例） */
  scale: number;
  /** 上身横向加宽量（正数变宽、负数变窄），直接加在 x 上 */
  shoulder: number;
  /** 头发/头饰相对基准 y 的偏移（负数更矮的头） */
  headDrop: number;
}

/** 取某个体型的具体数值。 */
export function bodyPlan(type: BronzeBodyType = 'regular'): BronzeBodyPlan {
  switch (type) {
    case 'stocky':
      return { scale: 0.93, shoulder: 0.7, headDrop: 0.6 };
    case 'lithe':
      return { scale: 0.97, shoulder: -0.4, headDrop: 0.2 };
    case 'burly':
      return { scale: 1.06, shoulder: 1.0, headDrop: -0.4 };
    default:
      return { scale: 1, shoulder: 0, headDrop: 0 };
  }
}

/**
 * 把一段"画人"的代码包进某个体型里。
 *
 * ```ts
 * function paintSlinger(ctx, pal, opts) {
 *   withBody(ctx, 'stocky', (plan) => {
 *     const p = bronzeParts(bronzeMat(opts.dim === true));
 *     p.shadow(ctx, 2.0, 0.6, 4.7, 2.0);
 *     p.legs(ctx, 0.95);
 *     p.torso(ctx, pal, { lean: 0.4, shoulder: plan.shoulder });
 *     ...
 *   });
 * }
 * ```
 *
 * 注意：**投影要在 `withBody` 里面画**，这样它才会跟着一起缩放。
 */
export function withBody(
  ctx: CanvasRenderingContext2D,
  type: BronzeBodyType,
  draw: (plan: BronzeBodyPlan) => void,
): void {
  const plan = bodyPlan(type);
  ctx.save();
  ctx.scale(plan.scale, plan.scale);
  draw(plan);
  ctx.restore();
}

/* ================================================================== */
/* 13. 马（战车、旌旗车、轻骑共用）                                    */
/* ================================================================== */

/**
 * 青铜战马的毛色。**单列一组**，因为原版青铜色板里没有马（原版 era1 没有骑兵）。
 *
 * 为什么不用木色顶替：木色偏黄、饱和度低，当了马毛会显得像"木头马"；
 * 这里给的是暖栗棕（受光偏橙、背光偏紫），和青铜的暖铜是同一温度，但不撞色。
 */
export interface BronzeHorseColors {
  lit: string;
  mid: string;
  shade: string;
  /** 鬃毛 / 尾巴 / 蹄 */
  mane: string;
}

export function bronzeHorseColors(dim: boolean, coat: 'bay' | 'chestnut' | 'grey' = 'bay'): BronzeHorseColors {
  if (coat === 'grey') {
    return dim
      ? { lit: '#c9c5bc', mid: '#a49f95', shade: '#7a756d', mane: '#4e4a44' }
      : { lit: '#ece6d8', mid: '#c6bfae', shade: '#98907e', mane: '#57503f' };
  }
  if (coat === 'chestnut') {
    return dim
      ? { lit: '#a08a80', mid: '#82706a', shade: '#61524c', mane: '#4a423c' }
      : { lit: '#c89a72', mid: '#9c704c', shade: '#6d4a2f', mane: '#4a3120' };
  }
  return dim
    ? { lit: '#a89f92', mid: '#877f73', shade: '#615a51', mane: '#45403a' }
    : { lit: '#bd9569', mid: '#93693f', shade: '#63452a', mane: '#3a2818' };
}

export interface BronzeHorseOpts {
nod?: number;
  /** 整体缩放（车旁的马比骑乘马略小） */
  scale?: number;
  /** 毛色 */
  coat?: 'bay' | 'chestnut' | 'grey';
  /** 腿的动作：'gallop' 奔驰（前后腿伸展）/ 'stand' 站定 / 'trot' 小跑 */
  gait?: 'gallop' | 'stand' | 'trot';
  /** 是否画鞍垫（战车马不驮人，但系挽具；骑乘马要鞍） */
  saddle?: boolean;
  /** 挽具（拉车的革带）颜色 */
  harness?: string;
  /**
   * 压暗系数 0~1：0 = 正常，1 = 全暗。用于"两匹马并排"时把**远侧那匹压暗**，
   * 否则两匹马同色同行，四条腿在地面上会糊成一片，看不出是两匹马。
   */
  shadeBoost?: number;
  /** 灰化（"本回合已行动"）：换一套低饱和毛色 */
  dim?: boolean;
  motion?: JointPose;
  offset?: number;
}

/**
 * 一匹侧面的青铜战马，**头朝右**，四蹄落在地面 y=0。
 *
 * 尺寸：马背约 -13、马头最高约 -21，比人（-19~-21）略矮一点，
 * 这样"骑手坐上去"的高度才和步兵差不多，棋盘上不会显得马特别大。
 */
function horse(
  ctx: CanvasRenderingContext2D,
  m: ReturnType<typeof bronzeMat>,
  pal: TeamClothPalette,
  o: BronzeHorseOpts = {},
): void {
  const h = bronzeHorseColors(o.dim === true, o.coat);
  const s = o.scale ?? 1;
  const gait = o.gait ?? 'stand';

  ctx.save();
  ctx.scale(s, s);

  // 落地投影
  drawGroundShadow(ctx, 1.0, 0.8, 9.6 * 1.0, 3.2);

  const legSpread = gait === 'gallop' ? 2.4 : gait === 'trot' ? 1.2 : 0.3;

  // 四个落蹄相位分开。两匹挽马略微错步，侧视时可以辨认各自的前后腿。
  const run = o.motion;
  function leg(front: boolean, near: boolean) {
    if (!run) return;
    const phase = run.stride + (o.offset ?? 0) - (front ? 0.41 : 0) - (near ? 0.17 : 0);
    const u = phase - Math.floor(phase);
    const swing = Math.max(0, (u - 0.24) / 0.76);
    const lift = 3.6 * Math.sin(Math.PI * swing) * run.pulse;
    const hip = (front ? 4.2 : -6.4) + (near ? 1.35 : 0);
    const rest = front ? (near ? 6.2 : 9.1) : (near ? -3.2 : -9.8);
    const sweep = u < 0.24 ? 4.2 - u * 30 : -3 - 2.1 * Math.sin(swing * 2 * Math.PI) + swing * 7.2;
    const x = rest + (hip + sweep - rest) * run.pulse;
    const y = (near ? 0.75 : -0.35) - lift;
    const k = (x + hip) / 2 + (front ? 1 : -1) * (0.8 + 0.7 * lift);
    for (const edge of [true, false]) {
      const color = edge ? m.edge : near ? h.lit : h.shade;
      strokeSeg(ctx, hip, -7.2, k, -3.4 - lift / 2, color, edge ? 2.8 : 1.9);
      strokeSeg(ctx, k, -3.4 - lift / 2, x, y, color, edge ? 2.2 : 1.3);
    }
    strokeSeg(ctx, x - 0.5, y, x + 0.5, y, h.mane, 1.4);
  }
  // ---- 远侧两条腿（先画，颜色压暗） ----
  if (run && run.pulse > 0.04) {
    leg(false, false);
    leg(true, false);
  } else {
    poly(ctx, [[-7.4, -7.0], [-5.4, -7.0], [-6.8 - legSpread, -1.0], [-8.2 - legSpread, -1.2]], h.shade, m.edge, 0.5);
    poly(ctx, [[-8.2 - legSpread, -1.2], [-6.8 - legSpread, -1.0], [-6.7 - legSpread, 0.5], [-8.3 - legSpread, 0.5]], h.mane);
    poly(ctx, [[3.2, -7.2], [5.2, -7.2], [7.4 + legSpread, -1.4], [5.9 + legSpread, -0.6]], h.shade, m.edge, 0.5);
    poly(ctx, [[5.9 + legSpread, -1.0], [7.5 + legSpread, -1.6], [7.7 + legSpread, -0.2], [6.0 + legSpread, 0.2]], h.mane);
  }

  if (run) hinge(ctx, 0, -10, 0.055 * run.swing, 0, 0.7 * run.swing);
  // ---- 尾巴（从臀部后方甩出） ----
  poly(ctx, [
    [-8.6, -12.4], [-11.8, -10.6], [-12.6, -7.0], [-11.0, -6.2], [-10.2, -9.0], [-8.4, -10.4],
  ], h.mane, m.edge, 0.5);

  // ---- 躯干 ----
  poly(ctx, [
    [-8.8, -12.8], [-3.0, -13.6], [4.8, -13.2], [7.6, -10.8],
    [6.8, -6.6], [-7.0, -6.4], [-9.2, -9.2],
  ], h.mid, m.edge, 0.62);
  // 受光背脊
  poly(ctx, [
    [-8.4, -12.6], [-2.8, -13.4], [4.4, -13.0], [6.4, -11.0], [5.2, -9.4], [-7.8, -9.6],
  ], h.lit);
  // 腹部背光
  poly(ctx, [[-6.8, -7.6], [6.2, -7.8], [6.6, -6.6], [-6.8, -6.4]], h.shade);

  // ---- 鞍垫（只有骑乘马需要） ----
  if (o.saddle) {
    poly(ctx, [[-4.4, -13.6], [3.4, -13.4], [3.2, -8.6], [-4.2, -8.8]], pal.mid, m.edge, 0.52);
    poly(ctx, [[-4.2, -13.4], [-0.4, -13.4], [-0.6, -8.9], [-4.0, -9.0]], pal.lit);
    poly(ctx, [[-3.2, -13.8], [2.2, -13.6], [1.8, -11.6], [-3.0, -11.8]], m.leatherDark, m.edge, 0.45);
    strokeSeg(ctx, 0.4, -11.4, 0.2, -6.6, m.leatherDark, 0.85);
  }

  if (run) ctx.restore();
  // ---- 近侧两条腿（受光） ----
  if (run && run.pulse > 0.04) {
    leg(false, true);
    leg(true, true);
  } else {
    poly(ctx, [[-6.0, -6.6], [-3.8, -6.6], [-4.4 + legSpread, 0.6], [-6.4 + legSpread, 0.6]], h.lit, m.edge, 0.55);
    poly(ctx, [[-6.4 + legSpread, 0.2], [-4.4 + legSpread, 0.2], [-4.3 + legSpread, 1.4], [-6.5 + legSpread, 1.4]], h.mane);
    poly(ctx, [[4.0, -6.8], [6.2, -7.0], [8.6 - legSpread, -2.8], [7.0 - legSpread, -1.6], [5.6 - legSpread, 0.4], [4.3 - legSpread, 0.2], [5.6 - legSpread, -3.2]], h.lit, m.edge, 0.55);
    poly(ctx, [[5.4 - legSpread, 0.0], [7.4 - legSpread, -0.4], [7.6 - legSpread, 0.9], [5.5 - legSpread, 1.2]], h.mane);
  }

  if (o.nod) { ctx.save(); settle(ctx, 6, -12, o.nod); }
  if (run) hinge(ctx, 6, -12, 0.2 * run.front.strike + 0.1 * run.swing, 0, 0);
  // ---- 脖子与头（马颈前倾，头朝右下） ----
  poly(ctx, [[3.4, -13.0], [6.6, -19.2], [10.0, -18.4], [8.6, -11.8]], h.lit, m.edge, 0.6);
  // 鬃毛（沿颈背一道深色）
  poly(ctx, [[3.4, -13.0], [6.4, -19.0], [7.8, -18.6], [5.6, -12.6]], h.mane);
  // 头颅
  poly(ctx, [[6.6, -19.2], [10.0, -18.8], [12.0, -15.6], [10.6, -14.6], [7.6, -16.0]], h.mid, m.edge, 0.58);
  poly(ctx, [[7.4, -19.0], [9.9, -18.7], [11.4, -16.2], [9.6, -16.4]], h.lit);
  // 耳朵
  poly(ctx, [[7.4, -19.0], [8.0, -21.0], [8.9, -19.0]], h.lit, m.edge, 0.4);
  // 鼻口与眼
  poly(ctx, [[10.6, -15.4], [12.1, -15.6], [11.9, -14.4], [10.5, -14.5]], h.shade);
  ctx.fillStyle = m.edge;
  ctx.beginPath();
  ctx.arc(9.4, -17.4, 0.5, 0, Math.PI * 2);
  ctx.fill();

  // ---- 挽具 / 缰绳 ----
  const harness = o.harness ?? m.leatherDark;
  strokeSeg(ctx, 8.6, -16.2, 11.2, -15.4, harness, 0.7);
  if (run) ctx.restore();
  if (o.nod) ctx.restore();
  if (!o.saddle) {
    // 拉车的胸带与背带
    strokeSeg(ctx, 5.8, -12.4, 6.6, -8.4, harness, 1.0);
    strokeSeg(ctx, 1.0, -13.2, 1.2, -8.8, harness, 0.9);
  }

  /*
   * 压暗（远侧那匹用）。
   *
   * 不在这里做——马的整套部件已经在上面画完了，再盖色需要混合模式，
   * 而 `source-atop` 会作用到整块画布（背景、地形、别的兵），
   * 现实里会在马周围糊出一个方块（踩过）。所以改成**外面包一层**：
   * `bronzeHorse()` 会把整匹马画进一张离屏画布，压暗后一次贴回来。
   */

  ctx.restore();
}

/** 把手：一个单位多匹马时用它，别再一个个手摆坐标。 */
export function bronzeHorse(
  ctx: CanvasRenderingContext2D,
  m: ReturnType<typeof bronzeMat>,
  pal: TeamClothPalette,
  x: number,
  y: number,
  o: BronzeHorseOpts = {},
): void {
  // 不开压暗：直接画，最简单也最快
  if (!o.shadeBoost) {
    ctx.save();
    ctx.translate(x, y);
    horse(ctx, m, pal, o);
    ctx.restore();
    return;
  }

  /*
   * 要压暗（远侧那匹）：**先画到离屏画布，压暗完再贴回来。**
   *
   * 为什么不直接在主画布上盖一层半透明深色：
   * 那需要 `source-atop` 之类的混合模式，而它们作用于**整块画布上已经画过的
   * 所有像素**——包括地形、背景、别的兵。实测会在马周围糊出一个方块。
   *
   * 离屏画布用**固定的世界坐标窗口**（以马脚 (x,y) 为中心 96×96 世界单位），
   * 与主画布当前的缩放/平移无关。这样调用方在任何缩放下都得到同一匹马，
   * 不会因为"离屏变换抄错"而糊掉（这也是踩过的坑）。
   */
  const S = 4;                       // 超采样倍数，保证贴回来不糊
  const span = 96;                   // 世界坐标窗口边长，足够装下整匹马
  const off = document.createElement('canvas');
  off.width = span * S;
  off.height = span * S;
  const octx = off.getContext('2d');
  if (!octx) {
    ctx.save();
    ctx.translate(x, y);
    horse(ctx, m, pal, { ...o, shadeBoost: 0 });
    ctx.restore();
    return;
  }

  // 离屏坐标系：原点 = (x, y)，1 单位 = S 像素，画面左上角对应世界 (-span/2, -span*0.75)
  octx.setTransform(S, 0, 0, S, (span / 2) * S, (span * 0.75) * S);
  horse(octx, m, pal, { ...o, shadeBoost: 0 });

  const boost = Math.min(1, o.shadeBoost);
  octx.globalCompositeOperation = 'source-atop';
  octx.fillStyle = `rgba(30, 24, 18, ${boost * 0.30})`;
  octx.fillRect(0, 0, off.width, off.height);
  octx.globalCompositeOperation = 'source-over';

  // 贴回主画布：主画布此刻的变换由调用方管（已有 facing/scale），
  // 这里只负责把"(x,y) 为中心的一张图"摆到正确位置。
  ctx.save();
  ctx.translate(x, y);
  ctx.drawImage(off, -span / 2, -span * 0.75, span, span);
  ctx.restore();
}


/* ================================================================== */
/* 12. 动作（同一个人的两种姿态）                                      */
/* ================================================================== */

/**
 * 一个人的**动作**。
 *
 * **为什么必须有这个**：棋盘上一个单位**不是一个人**，在青铜时代大多是
 * "两个人错开站位、动作略有不同"。原版 era1 的每一个步兵都是这么画的：
 * 后排（`back`）往左上挪一点、缩到 0.95；前排（`front`）往右下挪、
 * 保持 1.0 —— 两个人叠出纵深，看起来才像"一队人"而不是"一个图标"。
 *
 * 光靠站位还不够：两个人的**动作**也要有区别，否则就是把同一个人
 * 复制粘贴两遍。所以 `posture` 给出这套数值：
 *
 * | 字段 | back（后排） | front（前排） |
 * |---|---|---|
 * | 站姿跨步 | 小（0.75，站稳） | 大（1.0~1.15，跨步向前） |
 * | 上身倾角 | 小（0.1，挺直） | 大（0.55~0.8，前倾） |
 * | 武器角度 | 高举（竖起） | 低平（前指） |
 * | 整体高低 | 上移（-2.6） | 下移（+1.5） |
 */
export interface BronzePosture {
  /** 这个人是后排还是前排 */
  rank: 'back' | 'front';
  /** 站位偏移（相对格心） */
  dx: number;
  dy: number;
  /** 这个人的整体缩放 */
  scale: number;
  /** 腿部跨步幅度 */
  stride: number;
  /** 上身/头部前倾量 */
  lean: number;
  /** 武器相对基准的角度修正（-1 更竖、+1 更平） */
  aim: number;
  /** 头是否压低（弓手后排抬头，前排伏身） */
  headDrop: number;
}

export const POSTURE_BACK: BronzePosture = {
  rank: 'back', dx: -3.6, dy: -2.7, scale: 0.95,
  stride: 0.75, lean: 0.12, aim: -1, headDrop: 0,
};
export const POSTURE_FRONT: BronzePosture = {
  rank: 'front', dx: 3.3, dy: 1.5, scale: 1.02,
  stride: 1.05, lean: 0.55, aim: 1, headDrop: 0.3,
};

/**
 * 在两种动作里挑一种。`rank` 里写清楚你想要哪个人。
 *
 * ```ts
 * unitPosture(ctx, palette, opts, 'front', (posture) => {
 *
 * });
 * ```
 */
export function unitPosture(
  ctx: CanvasRenderingContext2D,
  rank: 'back' | 'front',
  draw: (posture: BronzePosture) => void,
  /** 想微调站位时传（比如船上的两个人、车上的驭手和载兵） */
  dist?: { dx?: number; dy?: number; scale?: number },
): void {
  const base = rank === 'back' ? POSTURE_BACK : POSTURE_FRONT;
  const posture: BronzePosture = {
    ...base,
    dx: dist?.dx ?? base.dx,
    dy: dist?.dy ?? base.dy,
    scale: dist?.scale ?? base.scale,
  };
  ctx.save();
  ctx.translate(posture.dx, posture.dy);
  ctx.scale(posture.scale, posture.scale);
  draw(posture);
  ctx.restore();
}

/**
 * 一个单位 = 两个人。**绝大多数青铜步兵都该用这个，而不是自己拼。**
 *
 * 它会：① 按 `opts.facing` 翻转朝向；② 先画后排、再画前排；
 * ③ 自动套上"后排左上 + 前排右下"的站位和两种动作。
 *
 * ```ts
 * function paintSlinger(ctx, pal, opts) {
 *   unitPair(ctx, pal, opts, (posture) => {
 *     const m = bronzeMat(opts.dim === true);
 *     const p = bronzeParts(m);
 *     const front = posture.rank === 'front';
 *     p.shadow(ctx);                                   // 每个人自己的投影
 *     p.legs(ctx, posture.stride);
 *     p.torso(ctx, pal, { lean: posture.lean, shoulder: posture.planShoulder });
 *     p.head(ctx, pal, { lean: posture.lean, wear: front ? 'headband' : 'bare' });
 *     // 武器按 posture.aim 决定"高举"还是"前指"
 *   });
 * }
 * ```
 */
export function unitPair(
  ctx: CanvasRenderingContext2D,
  opts: AngledUnitPaintOpts,
  draw: (posture: BronzePosture) => void,
): void {
  ctx.save();
  ctx.scale(opts.facing, 1);
  for (const rank of ['back', 'front'] as const) {
    unitPosture(ctx, rank, posture => {
      reactRank(ctx, opts, rank === 'back');
      breathe(ctx, opts.idle, rank === 'back');
      draw(posture);
    });
  }
  ctx.restore();
}


/* ================================================================== */
/* 14. 车轮与车辕（战车、旌旗车共用）                                  */
/* ================================================================== */

/**
 * 一只青铜车轮：木辐 + 铜箍。**画在侧面**（椭圆，宽 4~5、高 8~9）。
 *
 * @param r 半径（战车约 7.6）
 * @param perspective 侧面压缩比，战棋视角约 0.55
 */
export function bronzeWheel(
  ctx: CanvasRenderingContext2D,
  m: ReturnType<typeof bronzeMat>,
  cx: number,
  cy: number,
  r = 7.4,
  perspective = 0.58,
  dim = false,
  turn = 0,
): void {
  const rx = r * perspective;
  // 轮辐（6 根，从轮心放射）
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 + Math.PI / 12 + turn;
    strokeSeg(
      ctx,
      cx + Math.cos(a) * rx * 0.18, cy + Math.sin(a) * r * 0.18,
      cx + Math.cos(a) * rx * 0.92, cy + Math.sin(a) * r * 0.92,
      m.woodDark, 0.85,
    );
  }
  // 轮辋（外圈木 + 铜箍）
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, r, 0, 0, Math.PI * 2);
  ctx.strokeStyle = m.woodMid;
  ctx.lineWidth = 1.7;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx - 1.0, r - 1.0, 0, 0, Math.PI * 2);
  ctx.strokeStyle = dim ? m.bronzeShade : m.bronzeMid;
  ctx.lineWidth = 0.85;
  ctx.stroke();
  // 轮毂
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx * 0.24, r * 0.16, 0, 0, Math.PI * 2);
  ctx.fillStyle = m.bronzeMid;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.35;
  ctx.stroke();
}

/**
 * 车辕：从车厢前方伸出、连到马身上的两根长木杆（侧视只看到一根）。
 */
export function bronzeDraftPole(
  ctx: CanvasRenderingContext2D,
  m: ReturnType<typeof bronzeMat>,
  x0: number, y0: number,
  x1: number, y1: number,
  thick = 1.5,
): void {
  strokeSeg(ctx, x0, y0, x1, y1, m.edge, thick + 0.9);
  strokeSeg(ctx, x0, y0, x1, y1, m.woodDark, thick);
  strokeSeg(ctx, x0 + 0.3, y0 - 0.3, x1 - 0.3, y1 - 0.3, m.woodLit, 0.5);
}

/**
 * 车厢（半圆形挡板，青铜车常见形制）。
 *
 * @param w 车厢宽（侧视）
 * @param h 挡板高
 */
export function bronzeCarBox(
  ctx: CanvasRenderingContext2D,
  m: ReturnType<typeof bronzeMat>,
  cx: number,
  bottomY: number,
  w = 11,
  h = 7,
  // 布幔由 bronzeCarSeatBack 负责，这里不再用 pal（保留参数以免调用方改动）
): void {
  const bx = cx - w / 2;
  // 车台（底板）
  poly(ctx, [[bx - 1.2, bottomY], [bx + w + 1.2, bottomY], [bx + w + 0.6, bottomY - 2.2], [bx - 0.6, bottomY - 2.2]], m.woodMid, m.edge, 0.55);
  /*
   * 车厢壳：**只画到人腰以下**。
   *
   * 这里踩过一次：原来后挡板画到 `bottomY - h`（和人一样高），
   * 结果它从两个人的中间竖起来，看起来像"两个人站在一个木箱后面"。
   * 车壳的高度应该和观者看到的挡板（`bronzeCarSeatBack` 的 topY）对齐，
   * 不能各画各的高度。
   */
  const shellTop = bottomY - h * 0.5;
  poly(ctx, [[bx, bottomY - 1.8], [bx + 2.4, bottomY - 1.8], [bx + 2.2, shellTop], [bx + 0.2, shellTop + 0.4]], m.woodMid, m.edge, 0.6);
  poly(ctx, [[bx + 2.4, bottomY - 1.8], [bx + w, bottomY - 1.8], [bx + w - 0.4, shellTop + h * 0.1], [bx + 2.2, shellTop]], m.woodDark, m.edge, 0.6);
  // 受光的上沿
  poly(ctx, [[bx + 0.2, shellTop + 0.4], [bx + 2.2, shellTop], [bx + w - 0.4, shellTop + h * 0.1], [bx + w - 1.2, shellTop + h * 0.1 + 0.9]], m.woodLit, m.edge, 0.4);
  // 阵营布幔**不在这里画**：`bronzeCarSeatBack` 后画的那层才是观者看到的挡板，
  // 两边都画会叠成两块红，看着像贴了两张纸（踩过）。这里只留车台和木架。
  // 铜箍
  poly(ctx, [[bx + 1.9, bottomY - 1.9], [bx + 2.6, bottomY - 1.9], [bx + 2.6, shellTop + 0.6], [bx + 1.9, shellTop + 0.8]], m.bronzeShade);
}

/* ================================================================== */
/* 15. 旗（旌旗车用）                                                  */
/* ================================================================== */

/**
 * 车上竖旗：旗杆 + 一面长条阵营旗，旗面朝后飘。
 *
 * @param topY 旗杆顶端的 y
 */
export function bronzeStandard(
  ctx: CanvasRenderingContext2D,
  m: ReturnType<typeof bronzeMat>,
  pal: TeamClothPalette,
  x: number,
  baseY: number,
  topY: number,
  flagW = 8,
  flagH = 6,
): void {
  strokeSeg(ctx, x, baseY, x, topY, m.edge, 1.8);
  strokeSeg(ctx, x, baseY, x, topY, m.woodDark, 1.0);
  // 杆顶铜饰
  poly(ctx, [[x - 1.0, topY], [x + 1.0, topY], [x, topY - 2.4]], m.bronzeLit, m.edge, 0.4);
  // 旗面（挂杆左侧向后飘）
  poly(ctx, [
    [x, topY + 1.0], [x - flagW, topY + 1.8], [x - flagW * 0.78, topY + 1.8 + flagH * 0.55],
    [x - flagW, topY + 1.8 + flagH], [x, topY + 1.8 + flagH],
  ], pal.mid, m.edge, 0.45);
  poly(ctx, [
    [x, topY + 1.2], [x - flagW * 0.45, topY + 1.6], [x - flagW * 0.4, topY + 1.8 + flagH * 0.9], [x, topY + 1.8 + flagH * 0.94],
  ], pal.lit);
  // 横木
  strokeSeg(ctx, x, topY + 1.0, x - flagW, topY + 1.6, m.bronzeShade, 0.9);
}

/* ================================================================== */
/* 16. 战车（1-1）                                                     */
/* ================================================================== */

/**
 * 青铜战车：两匹马拉一辆两轮敞车，车上两人——一个驭手、一个持矛的武士。
 *
 * 为什么是"侧视的一辆"而不是"俯视的一辆"：
 * 棋盘上所有兵种都是侧俯视的微缩模型，马和车必须也能看出**朝哪边走**。
 * 侧视最省事也最像沙盘：马头朝右 = 前进方向，敌人一眼能读出"这车要冲到哪去"。
 *
 * 布局（从右到左）：马头 → 马身 → 车辕 → 车厢 → 车轮。
 * 一个人总高 21px，这辆车整体高约 26px、宽约 30px，所以 `hitTop` 给 30。
 */
export function paintBronzeChariot(
  ctx: CanvasRenderingContext2D,
  pal: TeamClothPalette,
  opts: AngledUnitPaintOpts,
  config: {
    /** 车上有没有人（旌旗车也要人） */
    crew?: 'driver-warrior' | 'driver-only' | 'none';
    /** 旗杆高度；不传则不插旗 */
    standard?: number;
  } = {},
): void {
  const m = bronzeMat(opts.dim === true);
  const p = bronzeParts(m);
  const crew = config.crew ?? 'driver-warrior';

  ctx.save();
  // 灰化交给色板（`bronzeMat(true)` / `bronzeHorseColors(true)`），
  // **不再额外降整体透明度** —— 原版兵种也只用色板灰化，加透明度会让车看起来"虚"。
  // 朝向翻转 + 整体缩到 0.9 / 0.82：这辆车比步兵宽一倍，按 1:1 画会挤满格子、
  // 和旁边的单个人不成比例（棋盘上人和车看起来该是"人牵着车"的大小关系）。
  ctx.scale(opts.facing * 0.9, 0.82);

  /*
   * 分层画的关键：**先画远侧马，再画车厢和车轮，最后画近侧马的一部分**。
   *
   * 第一版把两匹马并排一画，四条腿在地面上缠成一团，分不出是两匹马。
   * 现在靠三件事分开：
   *   ① 远侧马缩到 0.78、整体往左上抬 5px —— 自然形成"后面那匹"；
   *   ② 远侧马画得更暗（用 shade 当主色），近侧用 lit；
   *   ③ 近侧马压在前面，车身盖住两匹马之间的接缝。
   */

  const j = opts.pose?.joints?.front;
  // 整体投影（车 + 马）
  ctx.fillStyle = 'rgba(28, 23, 17, 0.30)';
  ctx.beginPath();
  ctx.ellipse(4.2, 1.4, 18.4, 5.2, 0.14, 0, Math.PI * 2);
  ctx.fill();

  // ---- 1. 远侧马（小一圈、偏左上、毛色压暗） ----
  bronzeHorse(ctx, m, pal, 7.0, -5.0, { nod: opts.idle && 0.11 * opts.idle.back, motion: opts.pose?.joints, offset: 0.12, coat: 'bay', gait: 'gallop', scale: 0.80, shadeBoost: 0.5, dim: opts.dim === true });

  // ---- 2. 近侧马（完整大小，脚落地） ----
  bronzeHorse(ctx, m, pal, 12.8, 0.4, { nod: opts.idle && 0.19 * opts.idle.nod, motion: opts.pose?.joints, offset: 0, coat: 'chestnut', gait: 'gallop', scale: 1.00, dim: opts.dim === true });

  // ---- 3. 车辕（两根木杆从车厢伸到马轭，压在马的肩前） ----
  bronzeDraftPole(ctx, m, -1.0, -11.4, 17.6, -12.6, 1.3);
  bronzeDraftPole(ctx, m, -0.4, -9.8, 16.6, -6.8, 1.1);

  // ---- 4. 车厢（抬高到车轮上方；人站在车厢里，不是站在地上） ----
  bronzeCarBox(ctx, m, -5.4, -9.0, 11.6, 6.0);

  // ---- 5. 车轮（**画在车厢之后**，压在车身下沿；半径要小于车厢底到地面的距离，
  //         否则会从车厢两侧鼓出来，看起来像"车轮比车还大"） ----
  bronzeWheel(ctx, m, -6.0, -5.2, 5.4, 0.56, opts.dim === true, (opts.pose?.joints?.travel ?? 0) / 5);

  // ---- 6. 车上的人 ----
  /*
   * 车上两人的画法（用户 2026-12-05 三次修正，最后一次给了办法）：
   *
   *   "把上面两个人再往下移动一点，然后让车的部分画在人前面遮挡住腰部以下。"
   *
   * 所以顺序是：**先画人（含腿）→ 再画车厢挡板盖住腰以下**。
   * 人往下压到只露胸口以上，挡板多高都无所谓 —— 反正人整块被它盖住一半。
   *
   * 三个坐标是这里唯一的调参点：
   *   BODY_Y  人的脚（相对车台）；越小越往下
   *   PANEL_TOP  挡板上沿；人的腰落在它下面 1~2px
   *   PANEL_BOTTOM 挡板下沿（车台，盖住车轮轴以上）
   */
  const BODY_Y = -6.6;        // 人的脚下位置（越低越往下沉）
  const PANEL_TOP = -12.4;    // 挡板上沿：正好在人的腰
  const PANEL_BOTTOM = -6.4;

  if (crew !== 'none') {
    // ---- 6.1 先画人（此刻腿是露出来的，下一步会被挡板盖掉） ----
    // 驭手：坐在车厢前部，右手攥缰
    ctx.save();
    ctx.translate(-1.4, BODY_Y);
    ctx.scale(0.84, 0.84);
    p.legs(ctx, 0.5);
    breathe(ctx, opts.idle);
    if (j) hinge(ctx, 0, -12, j.lean + (opts.pose?.joints?.swing ?? 0) * 0.1, 0, 0);
    p.torso(ctx, pal, { lean: 0.26, shoulder: -0.2 });
    p.head(ctx, pal, { lean: 0.26, wear: 'headband', y: -17.2 });
    p.armTo(ctx, 2.2, -14.0, 6.4, -13.6);
    p.grip(ctx, 6.4, -13.6, 0.8, 0.05);
    p.armTo(ctx, -2.2, -14.4, -1.4, -11.6, true);
    if (j) ctx.restore();
    ctx.restore();

    if (crew === 'driver-warrior') {
      // 武士：坐在驭手左后方，长矛竖起
      ctx.save();
      ctx.translate(-7.0, BODY_Y + 0.4);
      ctx.scale(0.80, 0.80);
      p.legs(ctx, 0.6);
      if (j) hinge(ctx, 0, -12, j.lean, 0, 0);
      p.torso(ctx, pal, { lean: 0.12, shoulder: 0.3 });
      p.head(ctx, pal, { lean: 0.12, wear: 'cap', y: -17.4 });
      if (j) hand(ctx, j, 3.8, -14.6, 1.47, 0.22, 4);
      p.armTo(ctx, 2.3, -14.2, 3.8, -14.6);
      p.spear(ctx, 2.2, -7.0, 4.2, -24.8, 1.05, 3.4, 0.45);
      if (j) ctx.restore();
      p.armTo(ctx, -2.3, -14.4, -1.6, -11.8, true);
      if (j) ctx.restore();
      ctx.restore();
    }

    // ---- 6.2 再画挡板：**画在人前面**，直接盖住腰以下 ----
    bronzeCarSeatBack(ctx, m, pal, -5.4, PANEL_TOP, 11.6, PANEL_BOTTOM);

    // ---- 6.3 缰绳最后画（要在挡板前面，不能被挡板切掉） ----
    ctx.save();
    ctx.translate(-1.4, BODY_Y);
    ctx.scale(0.84, 0.84);
    // 从驭手的手出发，绕过挡板上沿、伸到马笼头
    reins(ctx, m, 6.4, -13.6, 17.6, -2.4);
    reins(ctx, m, 6.2, -13.0, 16.4, -1.4);
    ctx.restore();
  }

  // ---- 7. 旗 ----
  if (config.standard) {
    if (j) hinge(ctx, -9.4, -11.4, -0.34 * j.strike + 0.17 * (opts.pose?.joints?.swing ?? 0), 0, 0);
    if (opts.idle) { ctx.save(); settle(ctx, -9.4, -11.4, 0.046 * opts.idle.wind); }
    bronzeStandard(ctx, m, pal, -9.4, -11.4, -11.4 - config.standard, 7.4, 5.6);
    if (opts.idle) ctx.restore();
    if (j) ctx.restore();
  }

  ctx.restore();
}

/**
 * 车厢挡板（**后画一遍，用来挡住坐着的人的腰以下**）。
 *
 * 和 `bronzeCarBox` 的区别：这个专门在**画完人之后**再画一次，
 * 上沿高度由 `topY` 给定（人的腰卡在这里），所以人是"坐/站在挡板后面"。
 *
 * 为什么要单独一个函数：`bronzeCarBox` 早就画过了，再画一次整块车厢会把车轮、
 * 阵营布幔都盖掉。这里只补"挡板"这一层。
 *
 * @param topY 挡板上沿的 y（人的腰这一高度）
 */
export function bronzeCarSeatBack(
  ctx: CanvasRenderingContext2D,
  m: ReturnType<typeof bronzeMat>,
  pal: TeamClothPalette,
  cx: number,
  topY: number,
  w = 11,
  bottomY = -6.8,
): void {
  const bx = cx - w / 2;
  const h = bottomY - topY;   // 挡板从 topY 到车台
  if (h <= 0) return;

  // 挡板主体（正面朝观者）
  poly(ctx, [
    [bx, topY], [bx + w, topY],
    [bx + w - 0.3, bottomY], [bx + 0.3, bottomY],
  ], m.woodMid, m.edge, 0.62);
  // 受光的上沿（一道亮边，明确"这里就是车壁的最高点"）
  poly(ctx, [
    [bx - 0.4, topY + 1.0], [bx + w + 0.4, topY + 1.0],
    [bx + w + 0.4, topY - 0.6], [bx - 0.4, topY - 0.6],
  ], m.woodLit, m.edge, 0.45);
  // 竖向木条（挡板的板缝）
  for (let i = 1; i < 5; i++) {
    const x = bx + (w / 5) * i;
    strokeSeg(ctx, x, topY + 0.6, x + 0.2, bottomY - 0.4, m.woodDark, 0.45);
  }
  // 阵营布幔（贴在挡板下部）
  poly(ctx, [
    [bx + 1.4, bottomY - 0.4], [bx + w - 1.4, bottomY - 0.4],
    [bx + w - 1.2, topY + h * 0.52], [bx + 1.2, topY + h * 0.5],
  ], pal.mid, m.edge, 0.4);
  poly(ctx, [
    [bx + 1.4, bottomY - 0.4], [bx + w * 0.45, bottomY - 0.4],
    [bx + w * 0.45, topY + h * 0.51], [bx + 1.2, topY + h * 0.5],
  ], pal.lit);
  // 两颗铜钉
  poly(ctx, [[bx + 1.0, topY + 2.0], [bx + 2.0, topY + 2.0], [bx + 2.0, topY + 3.0], [bx + 1.0, topY + 3.0]], m.bronzeMid);
  poly(ctx, [[bx + w - 2.0, topY + 2.0], [bx + w - 1.0, topY + 2.0], [bx + w - 1.0, topY + 3.0], [bx + w - 2.0, topY + 3.0]], m.bronzeMid);
}

/**
 * 缰绳：从驭手手里拉到马笼头，中间**自然下垂**（三段折线，不是一根直棍）。
 *
 * @param x0,y0 手里那端
 * @param x1,y1 马笼头那端
 */
export function reins(
  ctx: CanvasRenderingContext2D,
  m: ReturnType<typeof bronzeMat>,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): void {
  const midX = (x0 + x1) / 2;
  const sag = 2.6;                       // 下垂量
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.quadraticCurveTo(midX, (y0 + y1) / 2 + sag, x1, y1);
  ctx.strokeStyle = m.leatherDark;
  ctx.lineWidth = 1.0;
  ctx.lineCap = 'round';
  ctx.stroke();
  // 受光的一侧
  ctx.beginPath();
  ctx.moveTo(x0, y0 - 0.3);
  ctx.quadraticCurveTo(midX, (y0 + y1) / 2 + sag - 0.3, x1, y1 - 0.3);
  ctx.strokeStyle = m.leatherMid;
  ctx.lineWidth = 0.45;
  ctx.stroke();
}

/* ================================================================== */
/* 17. 船（1-2 三层桨战船；后面铁器/火器/蒸汽的船都从这里起）          */
/* ================================================================== */

/**
 * 船所在的水面：涟漪 + 船体吃水的暗影。
 *
 * **水面单位必须调用它**，而且要在船体之前画 —— 原版 `drawWaterRipples` 就是这么用的
 * （见 `angled-units-era1.ts` 的 `paintBoat`）。不画这一圈，船会像浮在空气里。
 *
 * @param rx,ry 水圈的半径（椭圆，横大竖小）
 */
export function bronzeWaterRipples(
  ctx: CanvasRenderingContext2D,
  pal: TeamClothPalette,
  selected: boolean,
  target: boolean,
  rx = 13.0,
  ry = 4.8,
): void {
  ctx.save();
  // 外圈涟漪
  ctx.beginPath();
  ctx.ellipse(0, 1.8, rx + 2.4, ry + 1.2, 0, 0, Math.PI * 2);
  ctx.strokeStyle = selected ? '#1f6c96' : target ? '#c4322b' : 'rgba(240, 248, 252, 0.56)';
  ctx.lineWidth = selected || target ? 1.8 : 1.0;
  ctx.stroke();
  // 内圈吃水暗影
  ctx.beginPath();
  ctx.ellipse(0, 1.5, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = selected ? 'rgba(210, 236, 248, 0.48)' : target ? 'rgba(248, 224, 214, 0.48)' : 'rgba(20, 42, 56, 0.34)';
  ctx.fill();
  ctx.strokeStyle = pal.ring;
  ctx.lineWidth = 0.9;
  ctx.stroke();
  ctx.restore();
}

export interface BronzeHullOpts {
  /** 船长（半长，左右各这么多） */
  halfLen?: number;
  /** 船高（从吃水线到舷顶） */
  depth?: number;
  /** 是否画船首撞角（三层桨战船有，商船没有） */
  ram?: boolean;
  /** 舷侧颜色：'plain' 素木 / 'painted' 涂饰（船首眼、装饰线） */
  style?: 'plain' | 'painted';
}

/**
 * 一层桨。**从船体侧面伸出来的长桨**，按行排开，向外下方倾斜。
 *
 * 三层桨战船 = 三层这个。原版舢板只有一根后桨，这里要一次排一整列。
 *
 * @param rows 桨的数量
 * @param y0   桨门所在的 y（从上往下排）
 * @param tier 第几层（0 = 最上层，越大越靠下、越靠外）
 */
export function bronzeOarBank(
  ctx: CanvasRenderingContext2D,
  m: ReturnType<typeof bronzeMat>,
  x0: number,
  y0: number,
  rows = 5,
  tier = 0,
): void {
  /*
   * **三层桨必须一眼能数出来。** 只靠错开高度不够（试过，糊成一团），
   * 三层要同时满足四个差别：
   *   ① 垂直间距 3.6（够大）；
   *   ② 桨的**伸出角度**不同 —— 上层接近水平、下层往水里扎得深；
   *   ③ 桨长不同 —— 上层最长；
   *   ④ 桨粗不同 —— 上层最粗（离观者近）。
   */
  const dy = tier * 3.6;
  const len = 17.5 - tier * 2.6;
  const drop = 3.2 + tier * 2.8;
  const thick = 1.0 - tier * 0.12;
  for (let i = 0; i < rows; i++) {
    const px = x0 - i * 4.7;
    const py = y0 + dy;
    const ex = px - len * 0.44;
    const ey = py + drop;
    strokeSeg(ctx, px + 2.0, py - 0.7, ex, ey, m.edge, thick + 0.75);
    strokeSeg(ctx, px + 2.0, py - 0.7, ex, ey, m.woodMid, thick);
    strokeSeg(ctx, px + 1.8, py - 1.0, ex + 0.4, ey - 0.5, m.woodLit, 0.32);
    // 桨叶（入水段）
    strokeSeg(ctx, ex + 0.6, ey - 0.5, ex - 3.0, ey + 1.2, m.woodDark, 1.35);
    // 桨门铜环
    poly(ctx, [[px + 1.2, py - 1.5], [px + 2.6, py - 1.5], [px + 2.6, py - 0.1], [px + 1.2, py - 0.1]], m.bronzeShade, m.edge, 0.3);
  }
}

/**
 * 船体：一条侧面的木船，船首在右。
 *
 * 结构和原版 `paintBoat` 一致：背舷（暗）→ 前舷（亮）→ 舷线 → 吃水暗部。
 * 这样新船和原版舢板、渡船摆在一起是同一个语汇。
 */
/**
 * 船体的**三个关键高度**。所有坐在船里、从船里伸出来的东西，
 * 都必须按这三个数来摆，否则船就会"散架"（2026-12-05 用户指出过）。
 *
 * 之前的问题：桨按自己的一套坐标画、桨手按另一套、船体又是第三套，
 * 三者互相对不上 —— 于是桨像是插在水里、人像是浮在船上方。
 */
export interface BronzeHullMetrics {
  /** 半长 */
  L: number;
  /** 吃水线 y（水在这条线上） */
  waterY: number;
  /** 舷顶 y（船帮的最高处；桨手坐在这里，肩膀露在它上面） */
  railY: number;
  /** 甲板 y（船员站/坐的地方） */
  deckY: number;
  /** 船底 y */
  keelY: number;
}

/** 算出一艘船的三个高度。**所有人都用这个算出来的数，别自己拍。** */
export function bronzeHullMetrics(halfLen = 13.4, depth = 10.5): BronzeHullMetrics {
  return {
    L: halfLen,
    waterY: 0,
    railY: -depth,              // 舷顶就是最高点
    deckY: -depth + 3.6,        // 甲板在舷顶下方 3.6
    keelY: 2.2,
  };
}

export function bronzeHull(
  ctx: CanvasRenderingContext2D,
  m: ReturnType<typeof bronzeMat>,
  pal: TeamClothPalette,
  o: BronzeHullOpts = {},
): BronzeHullMetrics {
  /*
   * 船体几何（**只有这一份**，别处要用就调 `bronzeHullMetrics`）：
   *
   *   railY = -H      舷顶（船帮最高处）
   *   deckY = -H+3.6  甲板（人在这个高度）
   *   waterY = 0      吃水线
   *   keelY = +2.2    船底
   *
   * 形状：一条细长的船，船首在右且微微上翘，船尾在左方正。
   * 侧视就是"底部一条平线 + 上面一道船帮" —— 越简单越不容易散架。
   */
  const M = bronzeHullMetrics(o.halfLen ?? 13.4, o.depth ?? 10.5);
  const { L, railY, waterY, keelY } = M;
  const painted = o.style === 'painted';
  const bowTop = railY - 1.2;     // 船首上翘
  const sternTop = railY + 1.4;   // 船尾略低

  // ---- 吃水阴影（贴着水线的一道暗） ----
  poly(ctx, [
    [-L * 0.92, waterY - 0.8], [-L * 0.6, keelY * 0.7], [L * 0.5, keelY * 0.75], [L + 0.6, waterY - 0.2],
    [L * 0.4, keelY], [-L * 0.66, keelY - 0.1],
  ], m.woodDark);

  // ---- 船身主面：一头尖一头方的一条船 ----
  poly(ctx, [
    [-L, sternTop], [-L * 0.55, railY], [L * 0.45, railY], [L + 1.4, bowTop], [L + 2.6, bowTop + 3.4],
    [L + 1.2, waterY + 0.4], [-L * 0.9, waterY + 0.6],
  ], m.woodMid, m.edge, 0.85);

  // ---- 受光的一半（船舷上部，西北受光） ----
  poly(ctx, [
    [-L * 0.98, sternTop + 1.6], [-L * 0.55, railY + 1.4], [L * 0.45, railY + 1.4], [L + 1.2, bowTop + 1.8],
    [L + 1.0, bowTop + 4.6], [L * 0.4, railY + 4.4], [-L * 0.55, railY + 4.2], [-L * 0.96, sternTop + 4.2],
  ], m.woodLit);

  // ---- 舷线（阵营色带，整条船一条水平带） ----
  poly(ctx, [
    [-L * 0.98, railY + 3.6], [-L * 0.5, railY + 3.4], [L * 0.4, railY + 3.4], [L + 1.6, bowTop + 4.2],
    [L + 1.6, bowTop + 5.8], [L * 0.4, railY + 5.0], [-L * 0.5, railY + 5.0], [-L * 0.98, railY + 5.2],
  ], pal.mid);
  poly(ctx, [
    [-L * 0.96, railY + 3.7], [-L * 0.5, railY + 3.5], [-L * 0.1, railY + 3.5],
    [-L * 0.1, railY + 4.9], [-L * 0.5, railY + 4.9], [-L * 0.96, railY + 5.1],
  ], pal.lit);

  // ---- 舷顶横木（一条实的亮带，给船一个明确的上沿） ----
  poly(ctx, [
    [-L * 1.0, sternTop - 0.4], [-L * 0.55, railY - 0.9], [L * 0.45, railY - 0.9], [L + 1.6, bowTop - 0.6],
    [L + 1.6, bowTop + 0.8], [L * 0.45, railY + 0.7], [-L * 0.55, railY + 0.7], [-L * 1.0, sternTop + 1.0],
  ], m.woodDark, m.edge, 0.55);

  // ---- 船板横缝 ----
  for (let i = 1; i <= 3; i++) {
    const y = railY + 6.4 + i * 2.4;
    if (y > waterY) break;
    strokeSeg(ctx, -L * 0.94, y, L + 0.8, y + 0.3, m.woodDark, 0.32);
  }

  // ---- 船首撞角（青铜）：从水线附近斜着**向前下方**伸出的一根尖头 ----
  /*
   * 之前画成一块朝上的三角，像个黄布片。撞角的正确形状是：
   * 从船首水线处向前伸出一根**粗的木鼻**，末端包铜、略向上翘。
   */
  if (o.ram) {
    // 木鼻
    poly(ctx, [
      [L + 0.8, waterY - 1.2], [L + 3.0, waterY - 0.4], [L + 3.4, waterY + 1.0], [L + 0.8, waterY + 1.8],
    ], m.woodDark, m.edge, 0.6);
    // 铜包头的尖端
    poly(ctx, [
      [L + 2.6, waterY - 0.5], [L + 4.6, waterY + 0.1], [L + 3.6, waterY + 1.4], [L + 2.4, waterY + 0.8],
    ], m.bronzeMid, m.edge, 0.6);
    poly(ctx, [
      [L + 2.8, waterY - 0.2], [L + 4.4, waterY + 0.2], [L + 3.4, waterY + 1.0], [L + 2.6, waterY + 0.6],
    ], m.bronzeLit);
  }

  // ---- 船首眼睛（涂饰船） ----
  if (painted) {
    const ex = L * 0.72;
    const ey = railY + 6.2;
    ctx.beginPath();
    ctx.ellipse(ex, ey, 1.9, 1.7, 0, 0, Math.PI * 2);
    ctx.fillStyle = m.hempLit;
    ctx.fill();
    ctx.strokeStyle = m.bronzeShade;
    ctx.lineWidth = 0.75;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(ex, ey, 0.85, 0, Math.PI * 2);
    ctx.fillStyle = m.edge;
    ctx.fill();
  }

  return M;
}

/**
 * 一根桅杆 + 横桁 + 方帆。船首在右，帆朝右侧鼓。
 *
 * @param mastH 桅高
 * @param yardW 帆宽
 * @param billow 帆被风吹鼓的幅度
 */
export function bronzeSquareSail(
  ctx: CanvasRenderingContext2D,
  m: ReturnType<typeof bronzeMat>,
  pal: TeamClothPalette,
  x: number,
  deckY: number,
  mastH = 20,
  yardW = 13,
  billow = 2.6,
): void {
  const topY = deckY - mastH;
  // 桅杆
  strokeSeg(ctx, x, deckY, x, topY - 1.4, m.edge, 2.0);
  strokeSeg(ctx, x, deckY, x, topY - 1.4, m.woodMid, 1.1);
  // 横桁
  strokeSeg(ctx, x - yardW / 2, topY, x + yardW / 2, topY - 0.8, m.woodDark, 1.5);
  // 帆（梯形 + 鼓风弧）
  const sailTop = topY + 1.2;
  const sailBot = topY + mastH * 0.62;
  ctx.beginPath();
  ctx.moveTo(x - yardW * 0.46, sailTop);
  ctx.lineTo(x + yardW * 0.46, sailTop - 0.6);
  ctx.quadraticCurveTo(x + yardW * 0.5 + billow, sailBot * 1 + (sailTop - sailBot) * 0.4, x + yardW * 0.42, sailBot);
  ctx.lineTo(x - yardW * 0.44, sailBot);
  ctx.quadraticCurveTo(x - yardW * 0.4, (sailTop + sailBot) / 2, x - yardW * 0.46, sailTop);
  ctx.closePath();
  ctx.fillStyle = m.hempLit;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.55;
  ctx.stroke();
  // 帆上的阵营条纹
  poly(ctx, [
    [x - yardW * 0.44, sailTop + (sailBot - sailTop) * 0.34],
    [x + yardW * 0.44, sailTop + (sailBot - sailTop) * 0.30],
    [x + yardW * 0.44, sailTop + (sailBot - sailTop) * 0.52],
    [x - yardW * 0.44, sailTop + (sailBot - sailTop) * 0.56],
  ], pal.mid);
  // 背光的一侧
  poly(ctx, [
    [x + yardW * 0.1, sailTop + (sailBot - sailTop) * 0.6],
    [x + yardW * 0.43, sailTop + (sailBot - sailTop) * 0.58],
    [x + yardW * 0.42, sailBot],
    [x + yardW * 0.12, sailBot],
  ], 'rgba(90, 74, 52, 0.22)');
}

/* ================================================================== */
/* 18. 三层桨战船（1-2）                                               */
/* ================================================================== */

/**
 * 青铜时代的三层桨战船。
 *
 * 为什么画"侧面的三层桨"而不是俯视的一整条船：
 * 棋盘上所有兵种都是侧俯视微缩模型，船的**识别符号不是船身，而是那一列列桨**。
 * 三层桨（trieres）的名字就来自"桨手分三层坐"，这个特征必须一眼看出来，
 * 否则它和原版的舢板、渡船就只剩大小差别了。
 *
 * 布局（从右到左）：青铜撞角 → 船首 → 甲板上的士兵 → 上层桨 → 中层桨 → 下层桨 → 船尾。
 */
export function paintBronzeTrireme(
  ctx: CanvasRenderingContext2D,
  pal: TeamClothPalette,
  opts: AngledUnitPaintOpts,
): void {
  const m = bronzeMat(opts.dim === true);
  const p = bronzeParts(m);

  bronzeWaterRipples(ctx, pal, opts.selected, opts.target, 16.6, 5.4);

  ctx.save();
  ctx.scale(opts.facing, 1);

  const j = opts.pose?.joints?.front;
  const M = bronzeHullMetrics(15.0, 10.5);
  const { L, railY, waterY } = M;

  /*
   * ================================================================
   * 绘制顺序（用户 2026-12-05 指定，**照这个来，别再改**）
   * ================================================================
   *
   *   桨手 → 甲板人物 → 船体 → 舷墙 → 撞角 → 三层桨
   *
   * 为什么这个顺序成立（想清楚一次，以后不用再试）：
   *
   *   · 桨手和战士**在船体里面**，所以要先画；后画的船体自然把他们的
   *     下半身盖住 —— 人和船永远是一个整体，不会"飘在船上方"。
   *   · 船体在人物之后画，于是船身就成了"人物的遮挡层"，
   *     不需要再单独算"腰在哪"。
   *   · 舷墙再接一层，是船舷内侧那圈挡板。
   *   · 撞角在船体上，跟着船体一起靠前。
   *   · **三层桨最后画**：桨是从船舱里穿过桨门伸出去的，
   *     从观者角度看，桨的柄在船里、桨身露在船外，
   *     所以桨的整条线要压在船体之上才读得通。
   */

  // 人物的关键高度（都以 railY 为基准）
  const wallTop = railY + 6.2;      // 舷墙顶
  const wallBot = railY + 10.4;     // 舷墙底（与船身接）
  /*
   * 桨手的"腰"落在哪。
   * 注意 y 是**向上为负**：人从脚往头是 y 变小。
   * 这里给的是"腰"的位置，画的时候要把它换算成"脚的起点"（见下面的 translate）。
   */
  /*
   * 桨手的腰必须**高于船体上沿**（railY 是 -10.5，船首还到 -11.7）。
   * 算过：人 scale 0.54 时，"腰"到"头顶"占 9 像素左右。
   * 想让头露在船体之上，腰就得给到 railY - 1 附近（即负得更多 = 更靠上）。
   * 之前给 railY+5.0，头顶 -10.4 —— 正好被 -10.5 的舷顶压住，所以完全看不见。
   */
  const rowerWaistY = railY - 1.2;
  const crewDeckY = railY + 4.6;    // 甲板：船首战士的脚

  // ================= ① 桨手（在船里，先画） =================
  /*
   * 左右范围：船身从 -L 到 L+1.4，但两端是尖收的，
   * 能坐人的实际区间只有 [-L*0.76, +L*0.30]。
   * 之前写成 `-0.4 - i*4.3`，第 5 个人落到 -17.6 —— **直接跑出船尾**，
   * 这就是用户说的"左右错位"。现在在这个区间里等距铺开，永远出不去。
   */
  const rowerX0 = L * 0.30;
  const rowerX1 = -L * 0.76;
  for (let i = 0; i < 5; i++) {
    const x = rowerX0 + (rowerX1 - rowerX0) * (i / 4);
    ctx.save();
    /*
     * 换算：`p.torso` / `p.head` 是按"脚在原点"画的（腰大约在 -11）。
     * 所以想让"腰"落在 rowerWaistY，**脚就得放在 rowerWaistY + 11*scale**（往下）。
     * 之前写成 rowerWaistY + 9.6 是正数加法但方向错了 —— 人整个沉到水线以下。
     */
    ctx.translate(x, rowerWaistY + 11 * 0.54);
    ctx.scale(0.54, 0.54);
    if (j) ctx.rotate(0.24 * (opts.pose?.joints?.wave ?? 0));
    p.torso(ctx, pal, { lean: 0.34, shoulder: -0.3, sash: false, belt: false });
    p.head(ctx, pal, { lean: 0.34, wear: i % 2 ? 'bare' : 'headband', y: -17.8 });
    p.armTo(ctx, 2.4, -13.6, 5.6, -11.0);
    p.grip(ctx, 5.6, -11.0, 0.95, 0.3);
    ctx.restore();
  }

  // ================= ② 甲板人物（船首战士） =================
  ctx.save();
  ctx.translate(L * 0.60, crewDeckY);
  ctx.scale(0.74, 0.74);
  p.torso(ctx, pal, { lean: 0.16, shoulder: 0.1 });
  p.head(ctx, pal, { lean: 0.16, wear: 'cap', y: -17.4 });
  if (j) hand(ctx, j, 3.8, -15, 1.36, 0.36, 2.1);
  p.armTo(ctx, 2.3, -14.0, 3.8, -15.0);
  p.spear(ctx, 2.0, -6.4, 4.2, -24.6, 1.05, 3.6, 0.42);
  if (j) ctx.restore();
  p.armTo(ctx, -2.3, -14.4, -3.0, -11.2, true);
  ctx.restore();

  // ================= ③ 船体（盖住人物的腰以下） =================
  bronzeHull(ctx, m, pal, { halfLen: L, depth: 10.5, ram: false, style: 'painted' });

  // ================= ④ 舷墙 =================
  poly(ctx, [
    [-L * 0.92, wallTop + 0.6], [-L * 0.5, wallTop - 0.4], [L * 0.34, wallTop - 0.2], [L * 0.8, wallTop + 1.8],
    [L * 0.78, wallBot], [-L * 0.9, wallBot],
  ], m.woodMid, m.edge, 0.68);
  // 墙顶受光亮边
  poly(ctx, [
    [-L * 0.92, wallTop + 0.6], [-L * 0.5, wallTop - 0.4], [L * 0.34, wallTop - 0.2], [L * 0.8, wallTop + 1.8],
    [L * 0.79, wallTop + 2.5], [-L * 0.5, wallTop + 0.3], [-L * 0.92, wallTop + 1.4],
  ], m.woodLit, m.edge, 0.45);
  // 竖木条：只画在墙的下半段（上半段是看进船舱的视线区）
  for (let i = 1; i < 7; i++) {
    const x = -L * 0.88 + i * ((L * 1.62) / 7);
    strokeSeg(ctx, x, wallTop + 3.4, x + 0.3, wallBot - 0.4, m.woodDark, 0.45);
  }
  strokeSeg(ctx, -L * 0.9, wallTop + 3.2, L * 0.79, wallTop + 4.2, m.woodDark, 0.7);

  // ================= ⑤ 青铜撞角（最后一块大件，谁都挡不住） =================
  const ramX = L + 0.4;
  const ramY = waterY - 1.2;
  poly(ctx, [
    [ramX, ramY - 2.6], [ramX + 5.8, ramY - 0.6], [ramX + 6.6, ramY + 1.8],
    [ramX + 3.2, ramY + 3.4], [ramX, ramY + 2.8],
  ], m.bronzeMid, m.edge, 0.85);
  poly(ctx, [
    [ramX + 0.3, ramY - 2.2], [ramX + 5.6, ramY - 0.4], [ramX + 5.8, ramY + 0.7], [ramX + 0.6, ramY + 0.5],
  ], m.bronzeLit);
  poly(ctx, [[ramX + 5.2, ramY - 0.2], [ramX + 6.5, ramY + 1.6], [ramX + 5.2, ramY + 2.4]], m.bronzeLit);
  poly(ctx, [
    [ramX - 0.8, ramY - 3.0], [ramX + 0.6, ramY - 2.8], [ramX + 0.6, ramY + 3.2], [ramX - 0.8, ramY + 3.0],
  ], m.bronzeShade, m.edge, 0.5);

  // ================= ⑥ 三层桨 =================
  /*
   * 桨"看起来没连上船"和"桨之间叠压不对"，是用户 2026-12-05 指出的两个问题。
   *
   * ① 没连上船：原来的桨里端只到 `portX + 3.2`，而 portY 已经落在船身外壳之外，
   *    于是每支桨都浮在水面上。现在**桨门钉在船身外壳上**（portY 落在船舷厚度内），
   *    里端再往船内伸 4.2 像素，保证真的插进船里。
   *
   * ② 叠压顺序：按用户指定——**从船尾画到船首**（先左后右）、**从下层画到上层**
   *    （先 tier2 再 tier0）。这样后画的（靠船首、靠上层）压在前面。
   *
   *    实现上注意：想要"下层先画"，循环就要从 tier=2 写到 tier=0，
   *    但 `oarDrop` 这些值是按 tier 算的，不能把 tier 当成"画到第几遍"。
   */

  const hullLeft = -L * 0.78;
  const hullRight = L * 0.30;   // 右界再往里收：给船首眼睛和撞角留出位置
  const rowCount = 7;

  // 从下层画到上层：tier 2 → 1 → 0
  for (let tier = 2; tier >= 0; tier--) {
    /*
     * 桨门的三个高度**必须全部落在船身外壳的厚度里**。
     *
     * 实测：船身外壳 y 从 railY(-10.5) 到 waterY+0.6，也就是约 11 像素厚。
     * 三层桨要挤进这 11 像素：间隔给 3.2，三层分别落在
     *   railY+3.4 / railY+6.6 / railY+9.8
     * 上一版写成 railY+12.6 起、间隔 4.2，三层分别落到 +2.1 / +6.3 / +10.5 ——
     * **全部在船底以下**（船底才 +0.6），所以三层都悬在水里，看起来完全没连上船。
     */
    const portBaseY = railY + 3.4 + tier * 3.2;
    const oarLen = 9.6 + tier * 1.3;
    const oarDrop = 4.4 + tier * 1.8;
    const thick = 1.15 - tier * 0.14;

    // 从船尾画到船首：i 从 0（船尾端）递增
    for (let i = 0; i < rowCount; i++) {
      const t = i / (rowCount - 1);
      const portX = hullLeft + t * (hullRight - hullLeft);
      // 桨门沿船身外形走：船首端略高（船身上翘），中段最低
      const portY = portBaseY + (t - 0.5) * 2.4;

      /*
       * 桨的里端（尾端）**必须完全藏在船身内部**，否则观者会看到桨的上端露在船外，
       * 就变成"桨搭在船外面"（用户 2026-12-05 指出）。
       *
       * 两个方向都要收：
       *   · x：往船里收，但不能超过船身右边界（hullRight 之外就没有船了）
       *   · y：压在桨门所在那一层里，别往上冒到船舷外面
       */
      // 里端**停在桨门上**，不外伸进船身，这样画面上看不到"桨尾"
      const inX = portX - 0.4;
      const inY = portY - 0.9;
      const tipX = portX - oarLen + (opts.pose?.joints?.wave ?? 0) * 4.2;
      const tipY = portY + oarDrop + (opts.pose?.joints?.wave ?? 0) * 1.6;

      // 桨杆（先画杆，再画桨门压在上面 —— 这样桨才像"穿过"船侧）
      strokeSeg(ctx, inX, inY, tipX, tipY, m.edge, thick + 0.8);
      strokeSeg(ctx, inX, inY, tipX, tipY, m.woodMid, thick);
      strokeSeg(ctx, inX - 0.4, inY - 0.4, tipX + 0.8, tipY - 0.6, m.woodLit, 0.3);
      // 桨叶
      strokeSeg(ctx, tipX + 1.6, tipY - 0.7, tipX - 1.9, tipY + 1.0, m.woodDark, 1.5);
      /*
       * 桨门画成"一个洞"而不是"一个方块"：
       * 深色的孔 + 上沿一道受光边（船板的厚度）+ 孔里一小截桨。
       * 这样才读得出"桨从孔里穿进去"，而不是"桨贴在船外面"。
       */
      // 孔内的阴影（只在靠外的桨上画孔，靠里的被挡住看不见，画多了像栅栏）
      if (i < 5) poly(ctx, [
        [portX - 1.2, portY - 1.8], [portX + 1.4, portY - 1.8],
        [portX + 1.4, portY + 1.6], [portX - 1.2, portY + 1.6],
      ], '#2a2016');
      // 孔里那一小截桨（证明桨确实进去了）
      if (i < 5) strokeSeg(ctx, portX + 1.2, portY - 1.4, portX - 0.6, portY + 1.0, m.woodDark, thick * 0.9);
      // 孔的上沿受光边（船板厚度）
      if (i < 5) poly(ctx, [
        [portX - 1.4, portY - 2.4], [portX + 1.6, portY - 2.4],
        [portX + 1.6, portY - 1.7], [portX - 1.4, portY - 1.7],
      ], m.woodLit);
      // 铜环
      if (i < 5) poly(ctx, [
        [portX - 1.5, portY - 2.6], [portX + 1.7, portY - 2.6],
        [portX + 1.7, portY - 2.2], [portX - 1.5, portY - 2.2],
      ], m.bronzeMid, m.edge, 0.25);
    }
  }

  // 船首立柱 + 三角旗（最后画，压在桨上面）
  const flagBaseX = L * 0.98;
  strokeSeg(ctx, flagBaseX, railY + 4.2, flagBaseX + 0.4, railY - 8.6, m.edge, 1.7);
  strokeSeg(ctx, flagBaseX, railY + 4.2, flagBaseX + 0.4, railY - 8.6, m.woodLit, 0.95);
  poly(ctx, [[flagBaseX + 0.4, railY - 8.4], [flagBaseX - 5.2, railY - 6.2], [flagBaseX + 0.2, railY - 3.6]], pal.mid, m.edge, 0.5);
  poly(ctx, [[flagBaseX, railY - 8.1], [flagBaseX - 2.4, railY - 6.5], [flagBaseX - 0.1, railY - 4.8]], pal.lit);

  // 船首浪花
  strokeSeg(ctx, -L * 0.6, waterY + 1.4, ramX + 5.2, waterY + 0.4, 'rgba(246, 252, 255, 0.6)', 0.95);

  ctx.restore();
}

/* ================================================================== */
/* 19. 攻城槌（1-3）                                                   */
/* ================================================================== */

/**
 * 攻城槌：一辆**带顶棚的四轮木车**，车底用绳索吊着一根撞木，前端包铜。
 *
 * 为什么是这个形状（攻城槌的识别符号不是"锤子"，而是"棚子"）：
 * 真实的攻城槌必须防箭、防火油，所以外面罩一层皮棚或木板棚。
 * 画成"一把大锤"会被误认成武器道具，画成"带棚的车"才一眼是攻城器械。
 *
 * 结构（从下往上层）：
 *   ① 车轮（4 个，2 前 2 后，侧面看到 2 个）
 *   ② 车架（两侧纵梁）
 *   ③ 撞木（吊在车架下，前端包铜，头上带一个尖）
 *   ④ 吊绳（2 根，从车架悬下来挂在撞木上）
 *   ⑤ 顶棚（木板 + 兽皮，盖住整个车架；**最后画，盖住撞木上半部**）
 *   ⑥ 顶棚上的阵营布条
 */
export function paintBronzeRam(
  ctx: CanvasRenderingContext2D,
  pal: TeamClothPalette,
  opts: AngledUnitPaintOpts,
): void {
  const m = bronzeMat(opts.dim === true);

  ctx.save();
  ctx.scale(opts.facing, 1);

  const j = opts.pose?.joints?.front;
  // 整体投影（车 + 坡顶棚）
  shadow(ctx, 1.2, 1.6, 13.8, 4.4);

  // ============ ① 远侧车架柱与远侧后前轮（营造真实立体车厢深度） ============
  bronzeWheel(ctx, m, -8.8, -4.2, 4.6, 0.56, opts.dim === true, (opts.pose?.joints?.travel ?? 0) / 5);
  bronzeWheel(ctx, m, 6.2, -4.2, 4.6, 0.56, opts.dim === true, (opts.pose?.joints?.travel ?? 0) / 5);

  // 内部暗影木框（让悬吊撞木与吊绳在坡顶棚下清晰可见！）
  poly(ctx, [[-10.4, -14.0], [10.4, -14.0], [10.4, -5.8], [-10.4, -5.8]], '#261d14');

  // ============ ② 中位悬吊粗撞木 + 吊绳 + 羊角青铜重撞头（不再贴地！） ============
  const ramBack = -11.4;
  const ramTip = 12.2;
  const ramY = -9.4;

  const swing = j ? 4.6 * j.strike - 4.2 * j.load : (opts.idle?.sway ?? 0) * 0.86;
  const lift = 5 - Math.sqrt(25 - swing * swing);
  // 两根紧绷悬吊皮绳（自顶梁垂挂至撞木）
  for (const rx of [-5.0, 4.4]) {
    strokeSeg(ctx, rx, -15.6, rx + 0.4 + swing, ramY - 1.8 - lift, m.leatherDark, 1.35);
    strokeSeg(ctx, rx + 0.2, -15.6, rx + 0.6 + swing, ramY - 1.8 - lift, m.leatherLit, 0.55);
  }

  if (j) hinge(ctx, 0, 0, 0, swing, -lift);
  // 粗壮橡木撞木本体
  strokeSeg(ctx, ramBack, ramY, ramTip, ramY + 0.2, m.edge, 5.4);
  strokeSeg(ctx, ramBack, ramY, ramTip, ramY + 0.2, m.woodMid, 3.8);
  strokeSeg(ctx, ramBack + 0.6, ramY - 1.4, ramTip - 0.4, ramY - 1.2, m.woodLit, 1.05);
  strokeSeg(ctx, ramBack + 0.6, ramY + 1.6, ramTip - 0.4, ramY + 1.8, m.woodDark, 0.9);
  // 撞木铜箍
  for (const bx of [ramTip - 2.6, ramTip - 6.0, -4.8]) {
    poly(ctx, [[bx - 0.8, ramY - 2.4], [bx + 0.8, ramY - 2.4], [bx + 0.8, ramY + 2.6], [bx - 0.8, ramY + 2.6]], m.bronzeMid, m.edge, 0.42);
  }

  // 醒目雕塑感青铜羊首/楔形重撞头（宽大受光，在 2.1× 棋盘上一眼辨识！）
  const hx = ramTip;
  poly(ctx, [
    [hx - 1.0, ramY - 3.8], [hx + 4.8, ramY - 2.8], [hx + 7.6, ramY + 0.2],
    [hx + 5.0, ramY + 3.4], [hx - 1.0, ramY + 3.8],
  ], m.bronzeMid, m.edge, 0.85);
  poly(ctx, [
    [hx - 0.6, ramY - 3.4], [hx + 4.6, ramY - 2.4], [hx + 6.8, ramY + 0.1],
    [hx + 3.2, ramY - 0.2], [hx - 0.6, ramY - 1.2],
  ], m.bronzeLit);
  poly(ctx, [
    [hx - 0.8, ramY + 1.2], [hx + 4.8, ramY + 1.6], [hx + 4.6, ramY + 3.1], [hx - 0.8, ramY + 3.5],
  ], m.bronzeShade);
  // 卷曲青铜羊角装饰（古典攻城槌灵魂特征！）
  ctx.beginPath();
  ctx.arc(hx + 1.4, ramY - 1.4, 2.2, -2.5, 0.8);
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.strokeStyle = m.bronzeLit;
  ctx.lineWidth = 0.85;
  ctx.stroke();
  if (j) ctx.restore();

  // ============ ③ 前侧木质底盘纵梁与立柱 ============
  poly(ctx, [[-11.2, -6.6], [11.2, -6.6], [11.2, -4.4], [-11.2, -4.4]], m.woodDark, m.edge, 0.65);
  poly(ctx, [[-11.0, -6.4], [11.0, -6.4], [11.0, -5.4], [-11.0, -5.4]], m.woodLit);
  for (const px of [-9.4, 0.0, 9.4]) {
    poly(ctx, [[px - 1.0, -14.2], [px + 1.0, -14.2], [px + 1.0, -5.4], [px - 1.0, -5.4]], m.woodMid, m.edge, 0.5);
    poly(ctx, [[px - 0.8, -14.0], [px, -14.0], [px, -5.6], [px - 0.8, -5.6]], m.woodLit);
  }
  // 近侧双大木轮（稳稳坐落在底盘下）
  bronzeWheel(ctx, m, -7.2, -3.4, 5.2, 0.60, opts.dim === true, (opts.pose?.joints?.travel ?? 0) / 5);
  bronzeWheel(ctx, m, 7.6, -3.4, 5.2, 0.60, opts.dim === true, (opts.pose?.joints?.travel ?? 0) / 5);

  // ============ ④ 经典人字斜坡顶棚（防火生皮 + 木梁 + 阵营檐布） ============
  // 后坡顶（露出三角形山墙纵深）
  poly(ctx, [[-11.6, -13.6], [-8.4, -22.2], [9.2, -22.2], [11.8, -13.6]], m.thatchMid, m.edge, 0.72);
  // 受光前坡面
  poly(ctx, [[-11.2, -13.8], [-8.2, -21.8], [8.8, -21.8], [9.6, -13.8]], m.thatchLit);
  // 坡顶脊梁粗木
  poly(ctx, [[-9.2, -22.8], [9.8, -22.8], [9.6, -21.2], [-9.0, -21.2]], m.woodDark, m.edge, 0.55);
  poly(ctx, [[-8.8, -22.5], [9.4, -22.5], [9.3, -21.8], [-8.7, -21.8]], m.woodLit);
  // 坡顶披挂防火湿兽皮与横向木肋
  poly(ctx, [[-6.8, -21.2], [5.8, -21.2], [7.0, -15.6], [-7.8, -15.6]], m.leatherMid, m.edge, 0.48);
  poly(ctx, [[-6.5, -21.0], [-0.4, -21.0], [-0.8, -15.8], [-7.4, -15.8]], m.leatherLit);
  strokeSeg(ctx, -10.4, -17.6, 10.6, -17.6, m.woodDark, 0.72);
  // 棚檐厚木条
  poly(ctx, [[-11.8, -14.4], [12.0, -14.4], [12.0, -13.0], [-11.8, -13.0]], m.woodDark, m.edge, 0.52);

  // 棚檐阵营战旗饰带
  for (let i = 0; i < 4; i++) {
    const x = -8.4 + i * 5.0;
    poly(ctx, [[x, -13.2], [x + 3.6, -13.2], [x + 3.0, -10.8], [x + 0.6, -11.2]], pal.mid, m.edge, 0.4);
    poly(ctx, [[x + 0.2, -13.0], [x + 1.8, -13.0], [x + 1.5, -11.0], [x + 0.6, -11.2]], pal.lit);
  }

  // 尾部推杠
  strokeSeg(ctx, -11.0, -6.0, -15.8, -9.6, m.edge, 1.9);
  strokeSeg(ctx, -11.0, -6.0, -15.8, -9.6, m.woodLit, 1.15);

  ctx.restore();
}

/* ================================================================== */
/* 20. 瞭望塔（1-4）                                                   */
/* ================================================================== */

/**
 * 青铜瞭望塔。
 *
 * 它和原版箭塔的区别必须一眼看出来，否则两个塔在棋盘上会混：
 *
 *   箭塔：**矮胖**的木质塔楼，四坡茅草顶，塔身上一排射孔，暗示"打得凶"。
 *   瞭望塔（这个）：**又高又瘦**，塔身上部开一圈**大瞭望窗**（要看得远），
 *     顶上是一个**空顶平台 + 火盆**，没有整块屋顶遮住视线。
 *
 * 数据也支持这个设计：瞭望塔视野 6、射程只有 4 ——
 * 它是"看得远、打得近"的侦察塔，所以把"看"的部件（大窗、空顶、火盆）画足。
 */
export function paintBronzeWatchtower(
  ctx: CanvasRenderingContext2D,
  pal: TeamClothPalette,
  opts: AngledUnitPaintOpts,
): void {
  const m = bronzeMat(opts.dim === true);

  ctx.save();
  ctx.scale(opts.facing, 1);

  // 东南长投影（和原版建筑一致）
  poly(ctx, [[-5.4, 0.6], [6.6, -2.2], [14.8, 1.6], [2.6, 5.0]], 'rgba(26, 21, 15, 0.34)');

  // ============ ① 石砌塔基 ============
  poly(ctx, [[-7.4, 0.2], [0.0, -3.2], [7.4, 0.2], [0.0, 3.6]], m.stoneMid, m.edge, 0.68);
  poly(ctx, [[-7.0, 0.1], [0.0, -3.0], [0.0, 3.3]], m.stoneLit);
  // 基座上的石块分缝
  for (const sx of [-3.6, 0.0, 3.6]) {
    strokeSeg(ctx, sx, 0.4, sx * 0.5, -2.2, m.edge, 0.4);
  }

  // ============ ② 塔身（高瘦的四根立柱 + X 斜撑） ============
  /*
   * "高瘦"是这个塔的关键：塔身高 22（原版箭塔 14），
   * 底部收窄到 ±4.6（原版 ±5.8），这样细长的轮廓才是瞭望塔。
   */
  const towerTop = -24.0;
  // 后面两根（暗）
  strokeSeg(ctx, -4.0, -2.4, -3.2, towerTop + 1.6, m.woodDark, 2.2);
  strokeSeg(ctx, 4.0, -2.4, 3.2, towerTop + 1.6, m.woodDark, 2.2);
  // X 斜撑（三层，营造"高塔"的层数感）
  for (const [y0, y1] of [[-3.0, -10.0], [-10.0, -17.0], [-17.0, -23.2]]) {
    strokeSeg(ctx, -4.4, y0, 4.0, y1, m.woodDark, 1.15);
    strokeSeg(ctx, 4.4, y0, -4.0, y1, m.woodMid, 1.15);
  }
  // 前面两根（受光）
  strokeSeg(ctx, -4.8, 1.4, -3.8, towerTop + 0.8, m.edge, 3.0);
  strokeSeg(ctx, -4.8, 1.4, -3.8, towerTop + 0.8, m.woodLit, 1.9);
  strokeSeg(ctx, 4.8, 1.4, 3.8, towerTop + 0.8, m.edge, 3.0);
  strokeSeg(ctx, 4.8, 1.4, 3.8, towerTop + 0.8, m.woodMid, 1.9);
  // 中柱
  strokeSeg(ctx, 0.0, 3.0, 0.0, towerTop + 2.0, m.edge, 2.2);
  strokeSeg(ctx, 0.0, 3.0, 0.0, towerTop + 2.0, m.woodMid, 1.3);

  // 横梁（每层一根，强化"高塔分层"）
  for (const hy of [-9.6, -16.6]) {
    strokeSeg(ctx, -4.5, hy, 0.0, hy + 1.8, m.woodLit, 1.3);
    strokeSeg(ctx, 0.0, hy + 1.8, 4.5, hy, m.woodDark, 1.3);
  }

  // ============ ③ 瞭望平台（比塔身宽出去一圈） ============
  const deckY = towerTop + 0.6;
  // 平台底板（受光/背光两面）
  poly(ctx, [[-7.2, deckY - 2.2], [0.0, deckY + 0.6], [0.0, deckY - 4.6], [-7.2, deckY - 7.4]], m.woodLit, m.edge, 0.7);
  poly(ctx, [[0.0, deckY + 0.6], [7.2, deckY - 2.2], [7.2, deckY - 7.4], [0.0, deckY - 4.6]], m.woodDark, m.edge, 0.7);
  // 平台板缝
  for (const lx of [-5.4, -3.0, 3.0, 5.4]) {
    strokeSeg(ctx, lx, deckY - 2.6 + Math.abs(lx) * 0.24, lx, deckY - 6.8 + Math.abs(lx) * 0.24, m.woodDark, 0.45);
  }

  // ============ ④ 大瞭望窗（四面开窗，是"看得远"的关键） ============
  /*
   * 这块和原版箭塔最大的差别：箭塔是密实的墙 + 小射孔，
   * 瞭望塔是**四个大窗**，能看出"里面有人往外看"。
   */
  // 左面窗（受光，亮）
  poly(ctx, [[-5.6, deckY - 5.0], [-1.0, deckY - 3.6], [-1.0, deckY - 8.6], [-5.6, deckY - 10.0]], '#2a2016', m.woodDark, 0.6);
  // 右面窗（背光，更暗）
  poly(ctx, [[1.0, deckY - 3.6], [5.6, deckY - 5.0], [5.6, deckY - 10.0], [1.0, deckY - 8.6]], '#1e1610', m.woodDark, 0.6);
  // 窗框（窗洞两侧的立柱，铜钉装饰）
  for (const wx of [-5.8, -0.8, 0.8, 5.8]) {
    const sgn = wx < 0 ? 1 : -1;
    strokeSeg(ctx, wx, deckY - 4.4 + sgn * 0.9, wx, deckY - 9.4 + sgn * 0.9, m.woodLit, 1.2);
  }
  // 窗台横木
  strokeSeg(ctx, -6.0, deckY - 4.0, 6.0, deckY - 4.0, m.woodLit, 1.4);

  const j = opts.pose?.joints?.front;
  // 窗里探出的瞭望兵（只露头和肩，看方向）
  ctx.save();
  ctx.translate(-3.4, deckY - 5.6);
  ctx.scale(0.44, 0.44);
  const p = bronzeParts(m);
  if (j) hinge(ctx, 0, -11, j.lean, j.strike * 2, 0);
  p.torso(ctx, pal, { lean: 0.5, shoulder: 0, sash: false, belt: false });
  p.head(ctx, pal, { lean: 0.5, wear: 'headband', y: -17.8 });
  // 一只手扶窗台
  p.armTo(ctx, 2.2, -14.0, 5.6, -12.6);
  p.grip(ctx, 5.6, -12.6, 0.9, 0.1);
  if (j) ctx.restore();
  ctx.restore();
  if (j && !j.empty) {
    strokeSeg(ctx, 1.3, deckY - 6.9, 4.2 + j.strike * 3.6, deckY - 6.6, m.woodLit, 0.95);
  }

  // ============ ⑤ 空顶 + 火盆（没有大屋顶，才能看得远） ============
  /*
   * 原版箭塔顶上是一整顶茅草屋顶。瞭望塔**不能有顶** ——
   * 有顶就等于"看不见上面"。所以这里画四根角柱撑起的**栏杆** + 中间一个火盆。
   */
  const railBaseY = deckY - 9.0;
  // 四根角柱
  for (const px of [-6.6, -2.4, 2.4, 6.6]) {
    const sgn = px < 0 ? 1 : -1;
    strokeSeg(ctx, px, railBaseY + sgn * 1.4, px, railBaseY - 5.2 + sgn * 1.4, m.woodDark, 1.6);
    strokeSeg(ctx, px, railBaseY + sgn * 1.4, px, railBaseY - 5.2 + sgn * 1.4, m.woodLit, 0.9);
  }
  // 上方栏杆横木（两道）
  strokeSeg(ctx, -6.8, railBaseY - 4.0, 0.0, railBaseY - 2.6, m.woodLit, 1.2);
  strokeSeg(ctx, 0.0, railBaseY - 2.6, 6.8, railBaseY - 4.0, m.woodDark, 1.2);
  strokeSeg(ctx, -6.4, railBaseY - 1.6, 0.0, railBaseY - 0.2, m.woodLit, 1.0);
  strokeSeg(ctx, 0.0, railBaseY - 0.2, 6.4, railBaseY - 1.6, m.woodDark, 1.0);

  // 火盆（铜的三足盆 + 火光）
  const brazierY = railBaseY - 0.6;
  // 三足
  strokeSeg(ctx, -1.8, brazierY, -2.6, brazierY + 3.0, m.bronzeShade, 1.1);
  strokeSeg(ctx, 1.8, brazierY, 2.6, brazierY + 3.0, m.bronzeShade, 1.1);
  strokeSeg(ctx, 0.0, brazierY, 0.0, brazierY + 3.2, m.bronzeShade, 1.1);
  // 盆体
  poly(ctx, [[-2.6, brazierY - 2.6], [2.6, brazierY - 2.6], [1.8, brazierY + 0.2], [-1.8, brazierY + 0.2]], m.bronzeMid, m.edge, 0.65);
  poly(ctx, [[-2.4, brazierY - 2.4], [0.0, brazierY - 2.4], [0.0, brazierY], [-1.6, brazierY]], m.bronzeLit);
  // 火（三层：外焰暗红、中焰橙、芯亮黄）
  const fireY = brazierY - 3.2;
  poly(ctx, [[-2.2, fireY + 2.6], [-1.2, fireY + 0.4], [0.0, fireY - 3.0], [1.4, fireY + 0.2], [2.2, fireY + 2.6]], '#b4552a', m.edge, 0.4);
  poly(ctx, [[-1.4, fireY + 2.4], [-0.6, fireY + 0.8], [0.2, fireY - 1.8], [1.0, fireY + 0.6], [1.4, fireY + 2.4]], '#e08a3c');
  poly(ctx, [[-0.7, fireY + 2.2], [0.0, fireY - 0.4], [0.7, fireY + 2.2]], '#f6d27a');

  // ============ ⑥ 阵营旗（挂在塔身中段，远处速判归属） ============
  poly(ctx, flutter(opts.idle, [[-4.4, -13.4], [-0.8, -12.0], [-0.8, -7.4], [-4.4, -8.8]], true), pal.mid, m.edge, 0.5);
  poly(ctx, flutter(opts.idle, [[-4.2, -13.2], [-2.2, -12.4], [-2.2, -8.0], [-4.2, -8.8]], true), pal.lit);
  poly(ctx, flutter(opts.idle, [[0.8, -12.0], [4.4, -13.4], [4.4, -8.8], [0.8, -7.4]], true), pal.shade, m.edge, 0.5);

  // ============ ⑦ 塔身底部的石砌护墙 ============
  poly(ctx, [[-5.4, -2.0], [0.0, -0.2], [0.0, -3.6], [-5.4, -5.4]], m.stoneMid, m.edge, 0.6);
  poly(ctx, [[0.0, -0.2], [5.4, -2.0], [5.4, -5.4], [0.0, -3.6]], m.stoneShade, m.edge, 0.6);

  ctx.restore();
}

/* ================================================================== */
/* 20. 远程兵：投石兵 / 标枪兵（1-4）                                  */
/* ================================================================== */

/**
 * 投石兵：双手抡一根**石索**，索子在头顶转圈，末端挂一块石头。
 *
 * 识别靠"石索"而不是"石头"：石头在 20px 的棋盘上只是个点，
 * 但**"一条从手里甩出去、末端带球的弧线"**是很独特的剪影，一眼就分得出。
 */
export function paintBronzeSlinger(
  ctx: CanvasRenderingContext2D,
  pal: TeamClothPalette,
  opts: AngledUnitPaintOpts,
): void {
  const m = bronzeMat(opts.dim === true);
  const p = bronzeParts(m);

  unitPair(ctx, opts, (posture) => {
    const front = posture.rank === 'front';
    const j = front ? opts.pose?.joints?.front : opts.pose?.joints?.back;
    p.shadow(ctx, 1.8, 0.6, 4.7, 2.0);
    p.legs(ctx, front ? 1.05 : 0.85, false, front ? opts.march?.front : opts.march?.back);
    if (j) hinge(ctx, 0, -7, j.lean, 0, 0);
    p.torso(ctx, pal, { lean: front ? 0.5 : 0.28, shoulder: front ? 0.3 : -0.1 });
    p.head(ctx, pal, { lean: front ? 0.5 : 0.28, wear: front ? 'headband' : 'bare' });

    /*
     * 石索：从手出发 → 头顶上方绕一个半圈 → 末端一个小球。
     * 前排是"正在甩"（索子已经转到最高点），后排是"刚起手"（索子还在腰边）。
     */
    if (j && (j.load || j.strike || j.empty)) {
      // 皮索先提过肩，再绕腕加速。出手后让空索垂落，石子沿独立弹道飞行。
      const lift = Math.min(1, j.load * 2 + j.strike);
      const hx = (front ? 3.4 : 4.2) + 2.3 * j.strike - j.load;
      const hy = (front ? -17.6 : -10.6) - (front ? 1.2 : 7.5) * lift;
      p.armTo(ctx, 2.2, -13.8, hx, hy);
      p.grip(ctx, hx, hy, 1, -0.5);
      const a = j.spin + (front ? 0.38 : 1.46) - (front ? 1.35 : 2.42) * lift + (j.empty ? j.release * 1.65 : 0);
      const sx = hx + 6.2 * Math.cos(a);
      const sy = hy + 6.2 * Math.sin(a);
      strokeSeg(ctx, hx, hy, sx, sy, m.leatherDark, 0.9);
      if (!j.empty) {
        ctx.beginPath();
        ctx.ellipse(sx, sy, 1.8, 1.55, a, 0, Math.PI * 2);
        ctx.fillStyle = m.stoneMid;
        ctx.fill();
        ctx.strokeStyle = m.edge;
        ctx.lineWidth = 0.48;
        ctx.stroke();
        strokeSeg(ctx, sx - 0.8, sy - 0.6, sx, sy - 0.8, m.stoneLit, 0.75);
      }
    } else if (front) {
      // 抡起来的手臂
      p.armTo(ctx, 2.2, -13.8, 3.4, -17.6);
      p.grip(ctx, 3.4, -17.6, 1.0, -0.5);
      // 索绳：从手里往右上方甩出一个弧
      ctx.beginPath();
      ctx.moveTo(3.4, -17.6);
      ctx.quadraticCurveTo(8.6, -22.4, 9.4, -16.0);
      ctx.strokeStyle = m.leatherDark;
      ctx.lineWidth = 0.85;
      ctx.lineCap = 'round';
      ctx.stroke();
      // 索子末端的石头
      ctx.beginPath();
      ctx.ellipse(9.4, -15.2, 1.9, 1.7, 0.3, 0, Math.PI * 2);
      ctx.fillStyle = m.stoneMid;
      ctx.fill();
      ctx.strokeStyle = m.edge;
      ctx.lineWidth = 0.45;
      ctx.stroke();
      // 石头受光面
      ctx.beginPath();
      ctx.ellipse(9.0, -15.7, 1.0, 0.8, 0.3, 0, Math.PI * 2);
      ctx.fillStyle = m.stoneLit;
      ctx.fill();
    } else {
      // 后排：手在腰侧，索子和石头垂下来
      p.armTo(ctx, 2.2, -13.6, 4.2, -10.6);
      p.grip(ctx, 4.2, -10.6, 0.95, 0.4);
      ctx.beginPath();
      ctx.moveTo(4.2, -10.6);
      ctx.quadraticCurveTo(6.4, -8.0, 5.0, -5.6);
      ctx.strokeStyle = m.leatherDark;
      ctx.lineWidth = 0.8;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(4.8, -4.9, 1.6, 1.4, 0.2, 0, Math.PI * 2);
      ctx.fillStyle = m.stoneMid;
      ctx.fill();
      ctx.strokeStyle = m.edge;
      ctx.lineWidth = 0.4;
      ctx.stroke();
    }
    // 另一只手（空着手，扶着腰）
    p.armTo(ctx, -2.2, -14.0, -2.6, -10.8, true);

    // 腰间的备用石袋（投石兵的身份标记，比石头本身更好认）
    poly(ctx, [
      [1.0, -11.4], [4.4, -11.0], [4.0, -7.4], [1.4, -7.8],
    ], m.leatherMid, m.edge, 0.55);
    poly(ctx, [
      [1.3, -11.2], [2.4, -11.1], [2.2, -7.6], [1.6, -7.7],
    ], m.leatherLit);
    if (j) ctx.restore();
  });
}

/**
 * 标枪兵：一只手举着**一把标枪**（不是一根），另一只手在前指方向。
 *
 * 识别靠"多支"：一支标枪容易和长矛混，**手里攥一把（露出 3 个尖）**就不会错了。
 */
export function paintBronzeJavelineer(
  ctx: CanvasRenderingContext2D,
  pal: TeamClothPalette,
  opts: AngledUnitPaintOpts,
): void {
  const m = bronzeMat(opts.dim === true);
  const p = bronzeParts(m);

  unitPair(ctx, opts, (posture) => {
    const front = posture.rank === 'front';
    const j = front ? opts.pose?.joints?.front : opts.pose?.joints?.back;
    p.shadow(ctx, 1.8, 0.6, 4.7, 2.0);
    p.legs(ctx, front ? 1.1 : 0.85, false, front ? opts.march?.front : opts.march?.back);
    if (j) hinge(ctx, 0, -7, j.lean, 0, 0);
    p.torso(ctx, pal, { lean: front ? 0.45 : 0.22, shoulder: front ? -0.35 : 0.15 });
    p.head(ctx, pal, { lean: front ? 0.45 : 0.22, wear: front ? 'headband' : 'cap' });

    /*
     * 标枪：**每人手里两把**，不做"一人 3 把 + 背后再挂"。
     * 试过 3+1 的堆法，在 20px 的棋盘上直接糊成一簇金色尖头，
     * 反而看不出是标枪。两把 + 前后动作不同，剪影最干净。
     */
    if (front) {
      /*
       * 前排：**标枪举在肩前上方、枪尖朝前**，这是投掷前的一瞬。
       *
       * 用户 2026-12-05："前排标枪位置乱了，看着不像人抓着准备扔。"
       * 放大后看出三个错：
       *   ① 标枪从身体左侧穿过——扎进了后面那个人身上；
       *   ② 握点不在手上（手在右，枪从左边来）；
       *   ③ 枪尖朝上偏后，不是朝前。
       *
       * 正确姿势（侧视、面朝右）：
       *   举枪的手臂从肩往上抬，**握点在肩前上方**（x 为正、y 约 -18）；
       *   标枪从握点**向后下方露一小截枪尾、向前上方伸出一长截枪尖**；
       *   两支平行，只横向错开 1.3。
       *   整支枪都必须在**人的右侧**（x ≥ 0），绝不能跑到身后去。
       */
      if (j) hinge(ctx, 1.4, -14, -0.68 * j.load + 0.27 * j.strike, 2.35 * j.strike - 2.6 * j.load, -j.load);
      const hx = 2.6;       // 握点：肩前上方
      const hy = -18.2;
      // ① 先画两支标枪（平行、穿过握点、枪尖朝前上方，全部在身体右侧）
      for (let i = 0; i < 2; i++) {
        if (i === 1 && j?.empty) continue;
        const off = i * 1.3;
        p.spear(ctx, hx - 2.6 + off, hy + 1.0, hx + 8.4 + off, hy - 2.2, 0.95, 2.8);
      }
      // ② 再画抬起的后手 —— **手压在枪杆之上**，这样才看得出"抓着"
      //    （反过来先画手会被枪杆盖住，看起来像标枪悬在空中）
      p.armTo(ctx, -1.6, -14.4, hx - 0.8, hy + 0.8, true);
      p.grip(ctx, hx, hy, 1.15, -0.55);
      if (j) ctx.restore();
      // 前手前伸瞄准（在标枪下方，不要交叉）
      p.armTo(ctx, 1.8, -13.8, 7.4, -11.8);
      p.grip(ctx, 7.4, -11.8, 0.9, 0.3);
    } else {
      // 后排：标枪竖着拄在地上（不做动作，等口令）—— 和前排一眼分开
      p.armTo(ctx, 2.2, -13.6, 4.4, -11.4);
      p.grip(ctx, 4.4, -11.4, 1.0, 0.2);
      p.spear(ctx, 4.0, 0.6, 4.6, -19.0, 0.95, 2.8);
      p.spear(ctx, 5.4, 0.8, 5.8, -18.6, 0.9, 2.8);
      p.armTo(ctx, -2.2, -14.2, -2.8, -10.8, true);
    }
    if (j) ctx.restore();
  });
}

/* ================================================================== */
/* 21. 近战：战斧手 / 青铜剑士（1-5）                                  */
/* ================================================================== */

/**
 * 战斧手：单人，双手（或单手高举）抡一把**宽刃战斧**。
 *
 * 造型要体现数据（甲 1、血 30、攻 19）：
 *   轻装 —— 不穿胸甲，只有布衣和一条斜肩带；**上身裸露一点**，显得"莽"；
 *   高攻 —— 斧子画得大而宽，刃面朝观者（这是最容易被认出来的第二个剪影）。
 *
 * 和剑士的区别（这是验收标准，一定要拉开）：
 *   斧 = **上宽下窄的扇形刃 + 长柄**，横向展开；站姿大开大合（两腿分开、上身侧转）；
 *   剑 = **细长直条**，斜举在前；站姿收得很紧（盾在前、剑在后）。
 */
function legArmor(ctx: CanvasRenderingContext2D, p: ReturnType<typeof bronzeParts>, step: Step | undefined, x: number, y: number, w: number) {
  if (!step) return p.armor(ctx, 'greaves', x, y, w);
  const leg = legPoints(step, Math.sign(x));
  hinge(ctx, leg.kneeX, leg.kneeY, Math.atan2(leg.kneeX - leg.x, leg.y - leg.kneeY));
  p.armor(ctx, 'greaves', leg.kneeX, leg.kneeY + 1.85, w);
  ctx.restore();
}

export function paintBronzeAxeman(
  ctx: CanvasRenderingContext2D,
  pal: TeamClothPalette,
  opts: AngledUnitPaintOpts,
): void {
  const m = bronzeMat(opts.dim === true);
  const p = bronzeParts(m);

  ctx.save();
  ctx.scale(opts.facing, 1);

  const j = opts.pose?.joints?.front;
  p.shadow(ctx, 1.8, 0.8, 5.4, 2.1);
  // 宽步重心低、双手蓄力前劈的悍勇战姿（彻底告别斧柄挡脸竖成棒棒糖！）
  p.legs(ctx, 1.22, false, opts.march?.front);
  breathe(ctx, opts.idle);
  if (j) hinge(ctx, 0, -7, j.lean, 0, 0);
  p.torso(ctx, pal, { lean: 0.52, shoulder: 0.32, sash: true, belt: true });
  p.head(ctx, pal, { lean: 0.42, wear: 'headband' });
  // 飘扬的脑后阵营头巾尾（增添挥斧动感）
  poly(ctx, [[-1.6, -18.8], [-6.0, -18.0], [-4.8, -16.4], [-1.4, -17.4]], pal.mid, m.edge, 0.42);

  // 斜挎皮带与护小腿绑腿
  poly(ctx, [
    [-2.8, -13.6], [2.6, -14.8], [3.0, -13.2], [-2.4, -12.0],
  ], m.leatherDark, m.edge, 0.48);
  legArmor(ctx, p, opts.march?.front, 0.8, -4.4, 2.8);
  legArmor(ctx, p, opts.march?.front, -1.8, -4.2, 2.6);

  if (j) hand(ctx, j, 1.3, -13.3, 1.04, 0.73, 2.1);
  // ① 先画双手长柄宽月牙青铜战斧（斜举于身前右侧，完全让开头面，2.1× 下宽斧刃清晰凌厉！）
  const bx0 = -3.4;
  const by0 = -8.6;
  const bx1 = 9.4;
  const by1 = -20.8;
  strokeSeg(ctx, bx0, by0, bx1, by1, m.edge, 2.3);
  strokeSeg(ctx, bx0, by0, bx1, by1, m.woodLit, 1.3);
  // 斧柄尾铜箍
  poly(ctx, [[bx0 - 0.8, by0 - 0.8], [bx0 + 0.8, by0 - 0.6], [bx0 + 0.6, by0 + 0.8], [bx0 - 1.0, by0 + 0.6]], m.bronzeMid, m.edge, 0.35);

  // 宽大弯弧双翼/单刃青铜大斧头（位于斧柄右上端，刃口朝前下方劈出！）
  const ax = 7.8;
  const ay = -19.2;
  ctx.beginPath();
  ctx.moveTo(ax - 1.2, ay - 1.0);
  ctx.lineTo(ax + 1.8, ay - 3.2);
  ctx.quadraticCurveTo(ax + 6.4, ay - 0.4, ax + 5.2, ay + 5.4);
  ctx.lineTo(ax + 1.2, ay + 1.8);
  ctx.closePath();
  ctx.fillStyle = m.bronzeMid;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.62;
  ctx.stroke();
  // 亮铜弧形锋刃高光带
  ctx.beginPath();
  ctx.moveTo(ax + 1.4, ay - 2.6);
  ctx.quadraticCurveTo(ax + 5.6, ay - 0.2, ax + 4.7, ay + 4.6);
  ctx.lineTo(ax + 3.2, ay + 3.2);
  ctx.quadraticCurveTo(ax + 3.8, ay + 0.2, ax + 0.8, ay - 1.8);
  ctx.closePath();
  ctx.fillStyle = m.bronzeLit;
  ctx.fill();
  // 斧背小尖刺
  poly(ctx, [[ax - 0.8, ay - 0.8], [ax - 3.0, ay - 3.2], [ax + 0.4, ay - 1.8]], m.bronzeShade, m.edge, 0.42);

  // ② 再画双手实握斧柄（手压在柄上！）
  p.armTo(ctx, -2.0, -14.2, 0.6, -11.8, true);
  p.grip(ctx, 0.6, -11.8, 1.0, -0.75);
  p.armTo(ctx, 2.2, -13.8, 4.6, -15.8);
  p.grip(ctx, 4.6, -15.8, 1.05, -0.75);
  if (j) ctx.restore();
  if (j) ctx.restore();

  ctx.restore();
}

/**
 * 青铜剑士：单人，**盾在前、剑在侧**，站姿收得很紧。
 *
 * 造型要体现数据（甲 2、血 37、攻 20）：
 *   有甲 —— 戴兜鍪、穿胸甲护片；站位端正，像个"扛得住的兵"；
 *   剑 —— **细长直条**斜举，和斧的宽刃形成最直接的对比。
 *
 * 和战斧手的区别：**剑士有一面大盾**（斧手没有）。
 * 这是两者在棋盘上最容易分辨的一处 —— 盾是圆的、占一大块面积。
 */
export function paintBronzeSwordsman(
  ctx: CanvasRenderingContext2D,
  pal: TeamClothPalette,
  opts: AngledUnitPaintOpts,
): void {
  const m = bronzeMat(opts.dim === true);
  const p = bronzeParts(m);

  ctx.save();
  ctx.scale(opts.facing, 1);

  p.shadow(ctx, 2.0, 0.8, 5.0, 2.1);
  // 站姿：步子收得小，重心正 —— 举盾的人的站法
  const { brace = 0, drive = 0, turn = 0, step = 0 } = opts.pose ?? {};
  p.legs(ctx, 0.9 + step * 0.52, false, opts.march?.front);
  ctx.save();
  breathe(ctx, opts.idle);
  ctx.translate(0, -7 + 0.8 * brace);
  ctx.rotate(0.24 * drive - 0.15 * brace);
  ctx.translate(0, 7);
  p.torso(ctx, pal, { lean: 0.26, shoulder: -0.2, sash: false, belt: true });
  // 青铜兜鍪（有甲的身份标记，和斧手的布头巾拉开）
  p.head(ctx, pal, { lean: 0.2, wear: 'cap' });
  // 兜鍪的护颈片（后颈一块垂下来的铜片，让兜鍪更"重"）
  poly(ctx, [
    [-3.2, -17.0], [-1.0, -17.6], [-0.8, -14.6], [-3.0, -14.2],
  ], m.bronzeMid, m.edge, 0.5);
  poly(ctx, [
    [-3.0, -16.8], [-1.4, -17.2], [-1.2, -15.6], [-2.8, -15.2],
  ], m.bronzeLit);

  /*
   * 剑：斜举在身体右前方，**细长直条**，剑尖朝上前方。
   * 举得比斧低很多（剑是"刺"不是"劈"），这一高一低就是最好的区分。
   */
  const hx = 3.4 + 4.5 * drive - 1.6 * brace;
  const hy = -12.2 - 2.1 * drive - 0.8 * brace;
  p.armTo(ctx, 2.4, -13.6, hx, hy);
  p.sword(ctx, hx, hy, -1.25 + turn, 13.0);
  if (opts.pose?.glint) {
    // 剑身在棋盘缩放下只有一像素，突刺时沿剑刃扫过一线反光。
    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(-1.25 + turn);
    ctx.globalAlpha *= opts.pose.glint;
    poly(ctx, [[1, 0.15], [13, -0.2], [12.3, -1.3], [7, -0.48]], '#fff6c4');
    ctx.restore();
  }
  ctx.save();
  ctx.translate(1.8 * brace - 1.1 * drive, -1.5 * brace);
  // 另一手把小圆盾举在胸前
  p.armTo(ctx, -2.4, -13.8, -1.0, -10.4, true);

  // 圆盾（阵营色 + 中脊），盖住左半边身体
  p.shield(ctx, pal, -3.6, -10.4, 5.4, 'round', 'bar');
  // 盾中心铜钉
  ctx.beginPath();
  ctx.arc(-3.6, -10.4, 1.1, 0, Math.PI * 2);
  ctx.fillStyle = m.bronzeLit;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.45;
  ctx.stroke();

  ctx.restore();
  // 胸甲护片（有甲的另一个标记）
  p.armor(ctx, 'pauldron', 1.2, -12.0, 3.2);
  ctx.restore();
  legArmor(ctx, p, opts.march?.front, 0.6, -4.6, 2.8);
  legArmor(ctx, p, opts.march?.front, -1.6, -4.4, 2.6);

  ctx.restore();
}

/* ================================================================== */
/* 22. 轻盾兵 / 努比亚弓手（1-6）                                      */
/* ================================================================== */

/**
 * 轻盾兵（anc_skirmisher · 32 金 · 4甲 / 10攻 / 移速 2）：
 * 双人盾阵步兵，大面积青铜包边圆盾护于身前 + 短青铜刺矛，与青铜剑士（单人高举长剑）清晰区分。
 */
export function paintBronzeSkirmisher(
  ctx: CanvasRenderingContext2D,
  pal: TeamClothPalette,
  opts: AngledUnitPaintOpts,
): void {
  const m = bronzeMat(opts.dim === true);
  const p = bronzeParts(m);

  unitPair(ctx, opts, (posture) => {
    const front = posture.rank === 'front';
    const j = front ? opts.pose?.joints?.front : opts.pose?.joints?.back;
    p.shadow(ctx, 1.8, 0.6, 4.9, 2.0);
    p.legs(ctx, (front ? 0.95 : 0.8) + (j?.strike ?? 0) * 0.46, false, front ? opts.march?.front : opts.march?.back);
    if (j) hinge(ctx, 0, -7, j.lean, 0, 0);
    p.torso(ctx, pal, { lean: front ? 0.32 : 0.18, shoulder: -0.15, sash: true, belt: true });
    p.head(ctx, pal, { lean: front ? 0.32 : 0.18, wear: front ? 'cap' : 'headband' });

    // 右手持青铜短刺矛（低平前指，突出「盾为主、短矛为辅」）
    if (j) hand(ctx, j, front ? 4.4 : 3.6, front ? -12 : -11.6, front ? 0.11 : 1.24, 0.24, 3.1,
      (x, y) => p.armTo(ctx, front ? 2.2 : 2, -13.6, x, y));
    if (front) {
      p.spear(ctx, -1.6, -11.4, 9.6, -12.6, 0.95, 3.0);
      if (!j) p.armTo(ctx, 2.2, -13.6, 4.4, -12.0);
      p.grip(ctx, 4.4, -12.0, 1.0, 0.1);
    } else {
      p.spear(ctx, 1.0, -4.2, 6.2, -19.2, 0.9, 2.8);
      if (!j) p.armTo(ctx, 2.0, -13.6, 3.6, -11.6);
      p.grip(ctx, 3.6, -11.6, 0.95, -0.2);
    }
    if (j) ctx.restore();

    // 左手大圆青铜边盾（高甲 4 的核心视觉辨识！）
    if (j) hinge(ctx, 0, -10, -j.load * 0.23, j.load * 2.2 - j.strike * 0.8, -1.8 * j.load);
    p.armTo(ctx, -2.2, -13.8, -0.4, -10.8, true);
    p.shield(ctx, pal, front ? 1.8 : 0.6, -10.4, front ? 5.6 : 5.0, 'round', 'chevron');
    ctx.beginPath();
    ctx.arc(front ? 1.8 : 0.6, -10.4, 1.15, 0, Math.PI * 2);
    ctx.fillStyle = m.bronzeLit;
    ctx.fill();
    ctx.strokeStyle = m.edge;
    ctx.lineWidth = 0.45;
    ctx.stroke();

    if (j) ctx.restore();
    if (j) ctx.restore();
    legArmor(ctx, p, front ? opts.march?.front : opts.march?.back, 0.5, -4.4, 2.6);
  });
}

/**
 * 努比亚弓手（anc_nubian · 38 金 · 0甲 / 9攻 / 射程 4 / 移速 3 / stealth）：
 * 双人精锐隐匿长弓手：前排半跪潜伏拉满高大反曲长弓、背负箭囊与沙漠头巾，与普通弓手拉开姿态与弓长。
 */
export function paintBronzeNubianArcher(
  ctx: CanvasRenderingContext2D,
  pal: TeamClothPalette,
  opts: AngledUnitPaintOpts,
): void {
  const m = bronzeMat(opts.dim === true);
  const p = bronzeParts(m);

  unitPair(ctx, opts, (posture) => {
    const front = posture.rank === 'front';
    const j = front ? opts.pose?.joints?.front : opts.pose?.joints?.back;
    p.shadow(ctx, 1.8, 0.6, 4.7, 2.0);
    // 前排半跪潜伏射击（呼应 stealth 隐匿与射程 4 狙击！）
    p.legs(ctx, front ? 1.0 : 0.85, front, front ? opts.march?.front : opts.march?.back);
    if (j) hinge(ctx, 0, -7, -0.13 * j.load + 0.06 * j.release, 0, 0);
    p.quiver(ctx, front ? 0.52 : 0.28, 1.05);
    p.torso(ctx, pal, {
      lean: front ? 0.52 : 0.26,
      shoulder: front ? -0.25 : 0.1,
      cloth: m.leatherMid,
      clothLit: m.leatherLit,
      clothShade: m.leatherDark,
      sash: true,
      belt: true,
    });
    p.head(ctx, pal, { lean: front ? 0.52 : 0.26, wear: 'headband' });
    // 努比亚特色双羽毛头饰
    const headY = front ? -18.2 : -18.6;
    strokeSeg(ctx, -0.6, headY - 1.2, -3.4, headY - 4.4, pal.lit, 1.0);
    strokeSeg(ctx, 0.4, headY - 1.4, -1.6, headY - 5.0, m.hempLit, 0.85);

    if (j) {
      const pull = Math.min(1, j.load + j.strike + 0.45 * j.release);
      const bowX = (front ? 6.2 : 5.2) + 2.75 * pull;
      const bowY = (front ? -13.2 : -13.4) - 1.75 * pull;
      const handX = (front ? -0.4 : 2.8) - (front ? 2.6 : 5.8) * pull;
      const drawX = handX + (bowX - 1.4 - handX) * j.release;
      const elbow = -2.0 - 4.2 * pull;
      p.armTo(ctx, -2.0, -13.8, elbow, -14.5, true);
      p.armTo(ctx, elbow, -14.5, handX - j.release, bowY, true);
      p.bow(ctx, bowX, bowY, drawX, bowY, front ? 1.18 : 1.12, j.empty);
      p.armTo(ctx, 2.0, -13.6, bowX, bowY);
      p.grip(ctx, bowX, bowY, 0.95, 0.0);
    } else if (front) {
      // 满弓远射（大反曲长弓）
      p.armTo(ctx, -2.0, -13.8, -0.8, -13.2, true);
      p.bow(ctx, 6.2, -13.2, -0.4, -13.2, 1.18);
      p.armTo(ctx, 2.0, -13.6, 6.2, -13.2);
      p.grip(ctx, 6.2, -13.2, 0.95, 0.0);
    } else {
      // 后排持长弓待命
      p.bow(ctx, 5.2, -13.4, 2.8, -12.6, 1.12);
      p.armTo(ctx, 2.0, -13.8, 5.2, -13.4);
      p.grip(ctx, 5.2, -13.4, 0.9, 0.0);
      p.armTo(ctx, -2.0, -14.0, 1.6, -12.2, true);
    }
    if (j) ctx.restore();
  });
}

/* ================================================================== */
/* 23. 工匠（1-7）                                                     */
/* ================================================================== */

/**
 * 工匠（anc_engineer · 55 金 · 2甲 / 5攻 / 移速 2 · 经济建造单位）：
 * 单人青铜大匠：皮工围裙 + 右手举重铜木锤 + 左手握木工矩尺与工具箱，一眼辨识建造定位。
 */
export function paintBronzeEngineer(
  ctx: CanvasRenderingContext2D,
  pal: TeamClothPalette,
  opts: AngledUnitPaintOpts,
): void {
  const m = bronzeMat(opts.dim === true);
  const p = bronzeParts(m);

  ctx.save();
  ctx.scale(opts.facing, 1);

  const j = opts.pose?.joints?.front;
  p.shadow(ctx, 1.4, 0.8, 6.2, 2.3);

  // 脚边原木料与青铜工具箱（立刻和战斗兵种拉开剪影！）
  poly(ctx, [[-8.6, -4.2], [-3.2, -4.2], [-2.8, 0.4], [-8.8, 0.4]], m.woodMid, m.edge, 0.55);
  poly(ctx, [[-8.4, -4.0], [-5.4, -4.0], [-5.4, 0.2], [-8.6, 0.2]], m.woodLit);
  poly(ctx, [[-8.8, -4.6], [-3.0, -4.6], [-3.0, -3.4], [-8.8, -3.4]], m.bronzeMid, m.edge, 0.45);
  // 工具箱上阵营布带
  poly(ctx, [[-6.8, -3.4], [-5.0, -3.4], [-5.0, 0.2], [-6.8, 0.2]], pal.mid);

  // 工匠本体
  p.legs(ctx, 0.85, false, opts.march?.front);
  breathe(ctx, opts.idle);
  if (j) hinge(ctx, 0, -7, j.lean, 0, 0);
  p.torso(ctx, pal, {
    lean: 0.22,
    cloth: m.hempMid,
    clothLit: m.hempLit,
    clothShade: m.leatherDark,
    sash: true,
    belt: true,
  });
  // 匠人厚皮围裙（覆盖胸腹下垂至膝）
  poly(ctx, [[-2.4, -14.2], [2.4, -14.2], [2.8, -6.2], [-2.6, -6.2]], m.leatherMid, m.edge, 0.48);
  poly(ctx, [[-2.2, -14.0], [0.2, -14.0], [0.0, -6.4], [-2.4, -6.4]], m.leatherLit);

  p.head(ctx, pal, { lean: 0.22, wear: 'headband' });

  if (j) hand(ctx, j, 4.6, -13.6, 1.57, 0.7, 1.8);
  // 右手高举大号青铜包头木锤（核心身份道具！）
  const hx = 4.6;
  const hy = -13.6;
  strokeSeg(ctx, hx - 0.8, hy + 2.6, hx + 2.4, hy - 7.4, m.edge, 2.0);
  strokeSeg(ctx, hx - 0.8, hy + 2.6, hx + 2.4, hy - 7.4, m.woodLit, 1.15);
  // 粗实青铜锤头
  poly(ctx, [
    [hx - 0.6, hy - 9.2], [hx + 5.8, hy - 7.0], [hx + 4.8, hy - 4.0], [hx - 1.6, hy - 6.2],
  ], m.bronzeMid, m.edge, 0.6);
  poly(ctx, [
    [hx - 0.4, hy - 8.9], [hx + 5.4, hy - 6.9], [hx + 4.9, hy - 5.4], [hx - 0.9, hy - 7.4],
  ], m.bronzeLit);
  p.armTo(ctx, 2.2, -13.8, hx, hy);
  p.grip(ctx, hx, hy, 1.05, -0.3);
  if (j) ctx.restore();

  // 左手提木工 L 形角尺与青铜凿
  p.armTo(ctx, -2.2, -13.8, -3.6, -10.2, true);
  p.grip(ctx, -3.6, -10.2, 0.95, 0.2);
  strokeSeg(ctx, -3.6, -10.2, -7.8, -10.2, m.bronzeLit, 1.25);
  strokeSeg(ctx, -3.6, -10.2, -3.6, -6.2, m.bronzeLit, 1.25);
  if (j) ctx.restore();

  ctx.restore();
}

/* ================================================================== */
/* 24. 工事：栅栏 / 夯土城墙（1-8，瞭望塔已在第 20 节）                 */
/* ================================================================== */

/**
 * 栅栏（anc_palisade · 40 金 · 3甲 / 建筑）：
 * 削尖原木排栅防线 + 两道横梁绳缚 + 斜插拒马尖桩 + 阵营小旗，底座宽实。
 */
export function paintBronzePalisade(
  ctx: CanvasRenderingContext2D,
  pal: TeamClothPalette,
  opts: AngledUnitPaintOpts,
): void {
  const m = bronzeMat(opts.dim === true);
  ctx.save();
  ctx.scale(opts.facing, 1);

  // 东南投影
  poly(ctx, [[-11.2, 1.2], [11.6, 0.4], [14.6, 3.8], [-8.4, 4.4]], 'rgba(26, 21, 15, 0.30)');

  // 夯土防堤底基
  poly(ctx, [[-12.2, 1.6], [-9.4, -2.4], [9.6, -2.4], [12.4, 1.6], [0.0, 3.4]], m.stoneShade, m.edge, 0.58);
  poly(ctx, [[-11.6, 1.4], [-9.2, -2.2], [0.0, -2.2], [0.0, 3.0]], m.stoneMid);

  // 七根高低错落的削尖原木桩
  const posts = [-9.6, -6.4, -3.2, 0.0, 3.2, 6.4, 9.6];
  const heights = [15.4, 17.6, 16.4, 18.6, 16.8, 17.4, 15.2];
  posts.forEach((px, i) => {
    const topY = -heights[i]!;
    poly(ctx, [
      [px - 1.5, 0.6], [px - 1.5, topY + 3.2], [px, topY], [px + 1.5, topY + 3.2], [px + 1.5, 0.6],
    ], m.woodMid, m.edge, 0.56);
    poly(ctx, [
      [px - 1.3, 0.4], [px - 1.3, topY + 3.2], [px, topY + 0.4], [px, 0.4],
    ], m.woodLit);
    // 削尖木茬亮面
    poly(ctx, [[px - 1.1, topY + 3.0], [px, topY + 0.5], [px + 0.8, topY + 2.8]], m.hempLit);
  });

  // 两道横木横梁 + 绑扎皮绳结
  for (const by of [-10.8, -4.6]) {
    poly(ctx, [[-11.4, by - 1.1], [11.4, by - 1.1], [11.4, by + 1.0], [-11.4, by + 1.0]], m.woodDark, m.edge, 0.55);
    poly(ctx, [[-11.2, by - 0.9], [11.2, by - 0.9], [11.2, by - 0.1], [-11.2, by - 0.1]], m.woodLit);
    for (const lx of [-6.4, 0.0, 6.4]) {
      strokeSeg(ctx, lx - 1.4, by - 1.4, lx + 1.4, by + 1.4, m.leatherLit, 0.85);
      strokeSeg(ctx, lx + 1.4, by - 1.4, lx - 1.4, by + 1.4, m.leatherLit, 0.85);
    }
  }

  // 前倾拒马尖木桩（三根朝前下方突出，强化防御工事感）
  for (const sx of [-6.6, 0.0, 6.6]) {
    strokeSeg(ctx, sx - 0.6, -4.0, sx + 2.8, 2.2, m.edge, 2.2);
    strokeSeg(ctx, sx - 0.6, -4.0, sx + 2.8, 2.2, m.woodLit, 1.25);
  }

  // 中央主桩挂阵营战旗（速判归属）
  strokeSeg(ctx, 0.0, -18.0, 0.0, -24.4, m.edge, 1.6);
  strokeSeg(ctx, 0.0, -18.0, 0.0, -24.4, m.bronzeLit, 0.85);
  poly(ctx, flutter(opts.idle, [[0.4, -24.0], [6.8, -22.6], [5.4, -20.8], [7.0, -19.2], [0.4, -19.8]]), pal.mid, m.edge, 0.45);
  poly(ctx, flutter(opts.idle, [[0.6, -23.7], [4.6, -22.7], [4.0, -20.0], [0.6, -20.0]]), pal.lit);

  ctx.restore();
}

/**
 * 夯土城墙（anc_rammed_wall · 70 金 · 5甲 / 建筑）：
 * 古典厚重层压夯土墙体（显著厚实于栅栏）：倾斜梯形墙面 + 水平分层夯土纹理 + 穿墙木骨端头 + 顶部垛口与阵营挂旗。
 */
export function paintBronzeRammedWall(
  ctx: CanvasRenderingContext2D,
  pal: TeamClothPalette,
  opts: AngledUnitPaintOpts,
): void {
  const m = bronzeMat(opts.dim === true);
  const earthLit = opts.dim ? '#b3a996' : '#cfb98e';
  const earthMid = opts.dim ? '#948b7c' : '#b2986b';
  const earthDark = opts.dim ? '#6e685d' : '#856e49';
  ctx.save();
  ctx.scale(opts.facing, 1);

  // 东南投影
  poly(ctx, [[-12.2, 1.4], [12.4, 0.6], [16.4, 4.4], [-8.8, 4.8]], 'rgba(26, 21, 15, 0.34)');

  // 1. 厚重收分夯土墙体（正面 + 顶面走道 + 侧面厚度）
  // 侧面暗面（右斜厚墙）
  poly(ctx, [[9.6, -15.4], [12.6, -17.6], [13.2, 0.6], [10.6, 2.2]], earthDark, m.edge, 0.65);
  // 墙顶走道（受光）
  poly(ctx, [[-10.2, -15.4], [-7.4, -17.8], [12.6, -17.6], [9.6, -15.4]], earthLit, m.edge, 0.6);
  // 正面梯形主墙（下宽上收，夯土城墙典型特征）
  poly(ctx, [[-11.8, 2.2], [-10.2, -15.4], [9.6, -15.4], [10.8, 2.2]], earthMid, m.edge, 0.72);
  // 西北受光左半墙面
  poly(ctx, [[-11.4, 1.9], [-9.9, -15.1], [-0.4, -15.1], [-0.8, 1.9]], earthLit);

  // 2. 水平分层夯土层理与穿墙木骨端头（一眼看出是「夯土」不是石砖！）
  for (const ly of [-12.0, -8.6, -5.2, -1.8]) {
    strokeSeg(ctx, -10.6, ly, 9.8, ly, earthDark, 0.75);
  }
  // 夯土版筑留下的圆木拉筋端头
  for (const [bx, by] of [[-7.2, -10.2], [-2.4, -10.2], [3.2, -10.2], [7.2, -10.2], [-6.8, -3.4], [6.6, -3.4]] as const) {
    poly(ctx, [[bx - 0.8, by - 0.8], [bx + 0.8, by - 0.8], [bx + 0.8, by + 0.8], [bx - 0.8, by + 0.8]], m.woodDark, m.edge, 0.36);
  }
  // 墙脚石块防冲刷护基
  poly(ctx, [[-12.2, 2.4], [-11.8, -0.8], [10.8, -0.8], [11.2, 2.4]], m.stoneMid, m.edge, 0.55);
  poly(ctx, [[-12.0, 2.2], [-11.6, -0.6], [-0.6, -0.6], [-0.8, 2.2]], m.stoneLit);

  // 3. 顶部三座夯土厚垛口（锯齿城堞剪影）
  for (const mx of [-8.8, -1.6, 5.4]) {
    poly(ctx, [[mx, -15.4], [mx + 0.4, -20.2], [mx + 4.4, -20.2], [mx + 4.8, -15.4]], earthLit, m.edge, 0.58);
    poly(ctx, [[mx + 3.2, -20.0], [mx + 4.4, -20.0], [mx + 4.7, -15.6], [mx + 3.4, -15.6]], earthMid);
  }

  // 4. 墙面中央垂挂大型阵营战旗（青铜横杆 + 双尾锦旗）
  strokeSeg(ctx, -3.4, -14.8, 3.0, -14.8, m.bronzeLit, 1.35);
  poly(ctx, flutter(opts.idle, [[-2.8, -14.4], [2.4, -14.4], [2.4, -4.4], [-0.2, -6.2], [-2.8, -4.4]], true), pal.mid, m.edge, 0.48);
  poly(ctx, flutter(opts.idle, [[-2.5, -14.2], [-0.2, -14.2], [-0.2, -6.0], [-2.5, -4.8]], true), pal.lit);

  ctx.restore();
}
