/**
 * 修真扩展的**阵师三档**：阵师 / 大阵师 / 天阵师。
 *
 * ── 为什么放在单独一个文件、不和修士混在一起 ────────────────────
 * 他们是 `category: 'builder'`（工匠），不是 `combat`。
 * 修士那五个流派是"打法不同"，阵师是"造阵的人"——身份不一样。
 * 但**身体是同一套**：`parts.ts` 的 `BODY` / `drawLegs` / `drawHead` /
 * `drawRobedBody` 都是公开零件，工人和修士都在用，阵师也用。
 *
 * ── 三档的差异（一份骨架 + 一张色表，见 docs 第 7 条规则）────────
 *
 * | | 袍色 | 冠 | 阵旗 | 脚下阵纹 |
 * |---|---|---|---|---|
 * | 阵师   | 墨青（浅） | 一道布箍 | 小纸旗 + 朱砂符 | 无 |
 * | 大阵师 | 石青（中） | 一片玉 | 玉杆头 + 稍大 | 一圈细纹 |
 * | 天阵师 | 玄青（深）+ 金 | 三片玉 | 旗面带光 + 最大 | 两圈纹 + 光点 |
 *
 * 色系是"由浅到深"——和工人三档同一个道理（白麻 → 青褐细布 → 深青缎面），
 * 档次高的是**更深、更贵**，不是更亮。这一条别搞反。
 *
 * ── 阵师的身份标志是阵旗，不是剑 ────────────────────────────────
 * 剑修已经拿剑了。阵师再拿剑，两个兵种在一格大小下就分不清。
 * 阵旗：一根杆 + 一面小方旗 + 旗上一道符纹折线（一格大小只能画一道）。
 */
import type { AngledUnitPaintOpts } from '../angled-units.ts';
import { cultAnim, drawCultFlash, type CultAnim } from '../combat-cultivation.ts';
import { BODY, poly, seg, shade, drawLegs, drawHead, drawRobedBody } from './parts.ts';
/*
 * 描边统一用修真扩展的 `SPIRIT_EDGE`（不是工人的 `rgba(38,32,26,0.75)`）。
 * 差 0.03 的透明度在棋盘上就是"这批人比那批轻"——见 docs 第 11 条。
 */
import { SPIRIT_EDGE } from './buildings.ts';

const EDGE = SPIRIT_EDGE;
const LEAN = 0.5;
const SKIN_LIT = '#e8d3ba';
const SKIN_SHADE = '#cbb195';

/** 三档的穿着（不是数值，是"看起来贵不贵"） */
interface MasterWear {
  robe: string;
  band: string;          // 腰带
  flag: string;          // 旗面
  flagEdge: string;
  trim: string;          // 滚边 / 金饰
  crown: 'band' | 'jade1' | 'jade3';
  /** 脚下阵纹的圈数：0 无，1 一圈，2 两圈 */
  rings: 0 | 1 | 2;
  /** 旗面要不要发光 */
  flagGlow: boolean;
}

const WEAR: Record<'master1' | 'master2' | 'master3', MasterWear> = {
  /*
   * ⚠️ 三档的袍色**必须拉开明度**，不能只在同一个色系里微调。
   *
   * 第一版是 #6d8b93 / #4f7280 / #3a5a68——都是中低明度的青灰，
   * 在浅绿草地上三件看着一模一样（离三格就分不出谁是谁）。
   *
   * 工人三档给了一个好例子：白麻 → 青褐 → 深青，**明度跨了整个区间**。
   * 现在照这个来：
   *   一档 灰青（偏亮，几乎发白，读成"素布"）
   *   二档 石青（中，标准的青）
   *   三档 玄青（很暗，接近墨）+ 金滚边（金让它在暗里还跳得出来）
   */
  master1: {
    robe: '#8ea6a6', band: '#5f7a76', flag: '#e2d6ae', flagEdge: '#9a8560',
    trim: '#b3c8c4', crown: 'band', rings: 0, flagGlow: false,
  },
  master2: {
    robe: '#5b8592', band: '#3a5a66', flag: '#cfe2dc', flagEdge: '#6f9290',
    trim: '#a9c4c4', crown: 'jade1', rings: 1, flagGlow: false,
  },
  master3: {
    robe: '#2b4252', band: '#18282f', flag: '#c2eee6', flagEdge: '#4f8790',
    trim: '#c9a44e', crown: 'jade3', rings: 2, flagGlow: true,
  },
};

/**
 * 画一个阵师。
 *
 * @param key   master1 / master2 / master3
 */
function paintFormationMaster(
  ctx: CanvasRenderingContext2D,
  opts: AngledUnitPaintOpts,
  key: keyof typeof WEAR,
): void {
  const wear = WEAR[key]!;
  const air = Boolean(opts.airborne);
  const ca = cultAnim(opts);

  /*
   * ⚠️ 自定义画笔必须自己 translate + scale（核心不会替我们摆好位置）。
   * 见 cultivators.ts 同一个坑的说明——少了这两句会画到画布左上角。
   */
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);

  /* ① 脚底阵营环：**核心画**（2026-12-13 起自定义画笔也有环了，这里不要再画） */

  // 朝右画；朝左由 facing 镜像
  ctx.save();
  ctx.scale(opts.facing, 1);

  const breathY = ca.active ? -ca.breath * (air ? 0.65 : 0.3) : 0;
  const bodyLean = LEAN + (ca.active ? ca.sway * 0.14 + ca.moveW * 0.36 + (ca.strike * 0.85 - ca.aim * 0.45) : 0);
  const lift = air ? 5.4 : 0;
  const top = BODY.chest - lift + breathY;
  const waistY = BODY.waist - lift + breathY * 0.7;
  const headY = BODY.headY - lift + breathY;

  /*
   * ② **身边飘的符**（二档起，待机缓慢环绕周身公转，施法加速聚拢）。
   */
  if (wear.rings > 0) {
    const n = wear.rings === 2 ? 3 : 2;
    const orbit = ca.active ? ca.t * 0.72 + ca.strike * 0.9 : 0;
    const radiusScale = ca.active ? 1 + ca.breath * 0.05 + ca.strike * 0.16 : 1;
    for (let i = 0; i < n; i++) {
      // 绕着身子排：静止保持原构图，动起来匀速环绕
      const a = -1.9 + i * 1.35 + orbit;
      const fx = Math.cos(a) * 7.2 * radiusScale;
      const fy = top + 3.4 + Math.sin(a) * 5.2 * radiusScale + (ca.active ? Math.sin(ca.t * 2.1 + i * 2) * 0.45 : 0);
      const sz = 1.15;
      // 一个"符"：一竖两横（和阵法里的飘符同一套语言）
      seg(ctx, fx, fy - sz, fx, fy + sz, `rgba(206, 244, 238, ${0.78})`, 0.8);
      seg(ctx, fx - sz * 0.9, fy - sz * 0.4, fx + sz * 0.9, fy - sz * 0.4,
        `rgba(206, 244, 238, ${0.7})`, 0.65);
      seg(ctx, fx - sz * 0.6, fy + sz * 0.45, fx + sz * 0.6, fy + sz * 0.45,
        `rgba(206, 244, 238, ${0.6})`, 0.6);
      // 符下一点光晕
      ctx.beginPath();
      ctx.ellipse(fx, fy, sz * 1.5, sz * 1.1, 0, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(180, 240, 232, ${(0.14 + (ca.active ? 0.08 * (0.5 + 0.5 * ca.breath) + ca.strike * 0.2 : 0)).toFixed(3)})`;
      ctx.fill();
    }
    // 三档：符外面再套一圈极淡的灵气晕
    if (wear.rings === 2) {
      ctx.beginPath();
      ctx.ellipse(0, top + 3.4, 10.5 * radiusScale, 7.6 * radiusScale, 0, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(150, 216, 210, ${(0.28 + (ca.active ? 0.1 * (0.5 + 0.5 * ca.breath) + ca.strike * 0.25 : 0)).toFixed(3)})`;
      ctx.lineWidth = 0.55;
      ctx.stroke();
    }
  }

  // ③ 落地投影（和修士一致：不投自己的影子靠阵营环，这里只给一小团）
  ctx.fillStyle = 'rgba(26, 22, 16, 0.28)';
  ctx.beginPath();
  ctx.ellipse(1.2, 0.5, 4.4, 1.7, 0.12, 0, Math.PI * 2);
  ctx.fill();

  /* ④ 腿 + 袍身：直接用零件，别自己画 */
  drawLegs(ctx, shade(wear.robe, -0.42), shade(wear.robe, -0.2), EDGE, 1.1, ca.step);
  drawRobedBody(ctx, wear.robe, EDGE, { air, ghost: false, top, lean: bodyLean });

  /*
   * ⑤ 腰带上方的一道**滚边**（三档颜色不同：素布 / 玉 / 金）。
   */
  poly(ctx, [
    [-2.75 + bodyLean * 0.35, waistY - 0.35], [2.75 + bodyLean * 0.35, waistY - 0.35],
    [2.75 + bodyLean * 0.35, waistY + 0.15], [-2.75 + bodyLean * 0.35, waistY + 0.15],
  ], wear.trim, EDGE, 0.4);

  /* ⑥ 头 + 冠 */
  ctx.save();
  ctx.translate(bodyLean * 1.1, 0);
  drawHead(ctx, 0, headY, SKIN_LIT, SKIN_SHADE, EDGE);
  drawMasterCrown(ctx, headY, wear);
  ctx.restore();

  /* ⑦ 手里的阵旗 */
  drawFormationFlag(ctx, { chest: top + 4.0, waist: waistY, wear, ca });

  ctx.restore();
  ctx.restore();
}

/**
 * 阵师的冠。三档三个形制：
 *   一档：一道布箍（和普通修士一样朴素）
 *   二档：一片玉（插在发后）
 *   三档：三片玉（一小排，最贵）
 */
function drawMasterCrown(
  ctx: CanvasRenderingContext2D,
  headY: number,
  wear: MasterWear,
): void {
  // 发（黑）——所有档位都有
  poly(ctx, [
    [-1.9, headY - 1.5], [-1.7, headY - 2.7], [0.2, headY - 3.0],
    [1.75, headY - 2.0], [1.55, headY - 1.0], [-1.85, headY - 0.9],
  ], '#3a3630', EDGE, 0.42);

  // 布箍（三档都有，只是颜色不同）
  poly(ctx, [
    [-1.75, headY - 1.9], [1.6, headY - 1.85],
    [1.6, headY - 1.35], [-1.75, headY - 1.4],
  ], wear.crown === 'band' ? wear.band : wear.trim, EDGE, 0.42);

  if (wear.crown === 'band') {
    // 一档：布箍后面一个小结，没有玉
    poly(ctx, [
      [-1.85, headY - 2.1], [-2.6, headY - 2.4], [-2.45, headY - 1.5], [-1.8, headY - 1.4],
    ], wear.band, EDGE, 0.38);
    return;
  }

  // 二档 / 三档：玉片（插在发后，往上翘出）
  const pieces = wear.crown === 'jade3' ? 3 : 1;
  for (let i = 0; i < pieces; i++) {
    // 三片时中间那片最高
    const off = pieces === 1 ? 0 : (i - 1) * 1.5;
    const h = pieces === 1 ? 2.2 : 2.6 - Math.abs(i - 1) * 0.6;
    poly(ctx, [
      [-0.55 + off, headY - 2.6], [0.55 + off, headY - 2.6],
      [0.4 + off, headY - 2.6 - h], [-0.4 + off, headY - 2.6 - h],
    ], '#8fbfb2', EDGE, 0.4);
    // 玉片受光的一条
    seg(ctx, -0.35 + off, headY - 2.7, -0.28 + off, headY - 2.5 - h, '#c8e8dc', 0.4);
  }
  // 三档再给金托（玉片底下一小条金）
  if (wear.crown === 'jade3') {
    poly(ctx, [
      [-2.3, headY - 2.65], [2.3, headY - 2.6],
      [2.3, headY - 2.2], [-2.3, headY - 2.25],
    ], wear.trim, EDGE, 0.35);
  }
}

/**
 * 手里的阵旗。
 *
 * ⚠️ 第一版旗面 4.6×3.2，是一个挂在杆顶的**硬四边形**——
 * 实机上读成"手里拿了个小牌子/小方锤"，完全不像旗。
 *
 * 令旗的形制要两个东西：**够大** + **边是飘的**。
 * 硬边四边形永远是"牌子"；把前缘做成两道**波浪**，
 * 立刻就是"布在风里"。
 * 另外旗面颜色必须和袍色**强对比**（袍是青的，旗就给米白/亮青），
 * 不然旗子糊在衣服上。
 */
function drawFormationFlag(
  ctx: CanvasRenderingContext2D,
  o: { chest: number; waist: number; wear: MasterWear; ca: CultAnim },
): void {
  const { wear, ca } = o;
  const handX = 4.0 + (ca.active ? ca.strike * 1.1 - ca.aim * 0.45 : 0);
  const handY = o.waist + 0.5;
  const staffTilt = ca.active ? ca.sway * 0.45 + ca.strike * 2.5 - ca.aim * 1.1 : 0;
  const topX = 6.6 + staffTilt;
  const topY = o.chest - 6.6 + (ca.active ? ca.strike * 0.7 : 0);
  const w1 = ca.active ? Math.sin(ca.t * 3.5) * (0.55 + ca.moveW * 0.45) : 0;
  const w2 = ca.active ? Math.sin(ca.t * 3.5 - 1.2) * (0.75 + ca.moveW * 0.55) : 0;

  const fh = 5.0;
  const fw = 6.0;
  const ax = topX - 0.35;
  const ay = topY;
  poly(ctx, [
    [ax, ay],
    [ax + fw * 0.55, ay + fh * 0.10 + w1 * 0.45],
    [ax + fw, ay + fh * 0.26 + w2],
    [ax + fw * 0.9, ay + fh * 0.46 + w2 * 0.9],
    [ax + fw * 0.98, ay + fh * 0.66 + w1],
    [ax + fw * 0.82, ay + fh * 0.86 + w2 * 0.8],
    [ax + 0.15, ay + fh],
  ], wear.flag, wear.flagEdge, 0.5);

  poly(ctx, [
    [ax + 0.2, ay + 0.15], [ax + fw * 0.62, ay + fh * 0.16 + w1 * 0.4],
    [ax + fw * 0.88, ay + fh * 0.34 + w2 * 0.8], [ax + 0.2, ay + fh * 0.42],
  ], shade(wear.flag, 0.16));

  const bx = ax + fw * 0.28;
  const by = ay + fh * 0.3 + w1 * 0.25;
  seg(ctx, bx, by, bx + fw * 0.3, by + fh * 0.12, wear.flagEdge, 0.75);
  seg(ctx, bx + fw * 0.3, by + fh * 0.12, bx + fw * 0.22, by + fh * 0.42, wear.flagEdge, 0.75);
  seg(ctx, bx + fw * 0.12, by + fh * 0.05, bx + fw * 0.12, by + fh * 0.5, wear.flagEdge, 0.55);

  if (wear.flagGlow) {
    const pulse = ca.active ? 0.08 * (0.5 + 0.5 * ca.breath) + ca.strike * 0.22 : 0;
    ctx.beginPath();
    ctx.ellipse(ax + fw * 0.5, ay + fh * 0.5 + w1 * 0.4, fw * 0.85, fh * 0.85, 0.12, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(170, 234, 228, ${(0.2 + pulse).toFixed(3)})`;
    ctx.fill();
    for (const [gx, gy] of [[ax + fw * 0.34, ay + fh * 0.7 + w1 * 0.4], [ax + fw * 0.66, ay + fh * 0.36 + w2 * 0.5]] as const) {
      ctx.beginPath();
      ctx.ellipse(gx, gy, 0.62, 0.45, 0, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(232, 254, 250, 0.9)';
      ctx.fill();
    }
  }

  seg(ctx, handX, handY, topX, topY, '#7a6248', 1.25);
  for (const t of [0.3, 0.58]) {
    const px = handX + (topX - handX) * t;
    const py = handY + (topY - handY) * t;
    seg(ctx, px - 0.55, py + 0.22, px + 0.55, py - 0.12, '#5e4a34', 0.4);
  }
  if (wear.crown === 'band') {
    seg(ctx, topX - 0.35, topY + 0.5, topX + 0.35, topY + 0.28, wear.band, 1.0);
  } else {
    ctx.beginPath();
    ctx.ellipse(topX, topY - 0.4, 0.95, 0.78, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#8fbfb2';
    ctx.fill();
    ctx.strokeStyle = EDGE;
    ctx.lineWidth = 0.35;
    ctx.stroke();
  }

  poly(ctx, [
    [handX - 0.75, handY - 0.65], [handX + 0.75, handY - 0.55],
    [handX + 0.65, handY + 0.75], [handX - 0.65, handY + 0.65],
  ], SKIN_LIT, EDGE, 0.4);
  if (ca.flash > 0.1) drawCultFlash(ctx, topX + fw * 0.45, topY + fh * 0.3, ca, 4.2, 'rgba(148, 232, 220, 0.82)', '#f2fffd');
}

/* ─────────────────────────── 三档入口 ─────────────────────────── */

/** 阵师：墨青布袍，一道箍，小纸旗。时代 3，会建杀伐阵。 */
export function paintFormationMaster1(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  paintFormationMaster(ctx, opts, 'master1');
}

/** 大阵师：石青袍，一片玉，玉杆头，脚下有一圈阵纹。时代 4。 */
export function paintFormationMaster2(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  paintFormationMaster(ctx, opts, 'master2');
}

/** 天阵师：玄青袍 + 金饰，三片玉，旗面发光，脚下两圈纹。时代 5。 */
export function paintFormationMaster3(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  paintFormationMaster(ctx, opts, 'master3');
}
