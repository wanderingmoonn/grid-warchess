/**
 * 修真扩展的**建造工人**造型层：仆役（2 代）→ 执事（3 代）→ 管事（4 代）。
 *
 * ── 为什么单独一个文件 ────────────────────────────────────────────────
 * `cultivators.ts` 那五个是**修士**：有境界、有天外挂（清气 / 元神 / 符文）。
 * 工人是**凡人**，一辈子 0 级，画上境界外挂反而错。但他们的骨架、
 * 头、腿必须和修士**完全同一套**，否则同一个棋盘上的人会"两个比例"。
 *
 * 所以共用 `parts.ts` 的 `BODY` / `drawLegs` / `drawHead`，只换衣服和手里家伙。
 *
 * ── 三档怎么区分（用户 2026-12-12：「先做工人」）──────────────────────
 *   仆役：短打、裤腿卷到膝、肩上一条扁担挂着两只筐 —— "干粗活的"
 *   执事：长衫 + 短比甲（背心）、手里一卷册子 + 笔 —— "管事的"
 *   管事：深色直裰、腰束宽带、手里一方玉简（宗门印信）—— "掌印的"
 *
 * 三档是**同一套画法递增**：先画仆役，执事是"加一层外衣 + 换手里东西"，
 * 管事是"再换衣料颜色 + 加腰带"。不重新设计骨架。
 *
 * ── 尺寸口径 ─────────────────────────────────────────────────────────
 * 和修士完全一致（头 -17.9 / 肩 -15.4 / 腰 -9.4 / 脚 0）。
 * 工人比修士**矮一点点**：不戴冠，头顶没有发髻那 2 个单位，
 * 所以 `hitTop` 给 25（修士 27）。
 */
import type { AngledUnitPaintOpts } from '../angled-units.ts';
import { cultAnim, drawCultFlash, type CultAnim } from '../combat-cultivation.ts';
import {
  BODY, poly, seg, shade, drawLegs, drawHead,
} from './parts.ts';

/**
 * 上身前倾量。
 *
 * 和修士一样取 0.5。一度试过 0.7（"工人更弯腰"），结果上身往前错得太多、
 * 腿还留在原位，人看起来像要摔倒——**倾斜量不能单独调**，
 * 它和腿的步幅是一对，改一个另一个要跟着改。
 */
const LEAN = 0.5;

const SKIN_LIT = '#e0b98f';
const SKIN_SHADE = '#b9895f';
const EDGE = 'rgba(38,32,26,0.75)';

/** 一套工人衣服的颜色 */
interface WorkWear {
  /** 主布料（衣） */
  cloth: string;
  /** 裤色（比衣深一档，否则腿和身子糊成一块） */
  trouser: string;
  /** 腰带 */
  belt: string;
  /** 头巾 */
  wrap: string;
}

/**
 * 三档的衣服。
 *
 * 统一用**土黄 / 灰褐**这一族：修真包的宗门是"山里清修"的路子，
 * 工人不该穿得比修士还艳。档位差别在**明度和布料厚度**上：
 * 仆役是粗麻（发白、有磨损），执事是细布（颜色沉一点），
 * 管事是深色缎面（最暗、最整齐），远看三档深浅分明。
 */
const WEAR: Record<string, WorkWear> = {
  // 仆役：粗麻本白，最浅（三档里最亮，一眼分得出"最低那一档"）
  servant: { cloth: '#d3c5a3', trouser: '#8a7857', belt: '#6d5836', wrap: '#c2b28c' },
  // 执事：青褐细布，中等
  deacon: { cloth: '#8b9782', trouser: '#646e5f', belt: '#4a3c28', wrap: '#78856f' },
  // 管事：深青缎面，最深（最暗，档次最高）
  steward: { cloth: '#46565a', trouser: '#333f42', belt: '#b3924a', wrap: '#374347' },
};

/**
 * 画一个工人。
 *
 * @param key    servant / deacon / steward
 * @param tool   手里/肩上的东西
 */
function paintWorker(
  ctx: CanvasRenderingContext2D,
  opts: AngledUnitPaintOpts,
  key: keyof typeof WEAR,
  tool: (c: CanvasRenderingContext2D, y: { chest: number; waist: number; ca: CultAnim }) => void,
): void {
  const wear = WEAR[key]!;
  const ca = cultAnim(opts);
  const lift = 0;   // 工人不会飞

  /*
   * ⚠️ 自定义画笔必须自己 translate + scale（核心不会替我们摆好位置）。
   * 见 cultivators.ts 同一个坑的说明。
   */
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);

  /*
   * 脚底阵营环：**核心画**（2026-12-13 起自定义画笔也有环了，这里不要再画）。
   * 工人不投自己的影子——和修士一致，影子交给核心那个环。
   */

  // 朝右画；朝左由 facing 镜像
  ctx.save();
  ctx.scale(opts.facing, 1);

  const breathY = ca.active ? -ca.breath * 0.28 : 0;
  const bodyLean = LEAN + (ca.active ? ca.sway * 0.14 + ca.moveW * 0.35 + (ca.strike * 1.0 - ca.aim * 0.55) : 0);
  const top = BODY.chest - lift + breathY;
  const waistY = BODY.waist - lift + breathY * 0.65;
  const headY = BODY.headY - lift + breathY;

  // 落地投影
  ctx.fillStyle = 'rgba(26, 22, 16, 0.30)';
  ctx.beginPath();
  ctx.ellipse(1.2, 0.5, 4.6, 1.8, 0.12, 0, Math.PI * 2);
  ctx.fill();

  /* ① 腿：裤腿卷到膝下（露出小腿，一眼看出是干活的人） */
  drawLegs(ctx, shade(wear.trouser, -0.18), wear.trouser, EDGE, 1.2, ca.step);
  // 卷起来的裤脚：在小腿中段画一道横带（比裤色亮）
  const legSw = ca.step ? Math.sin(ca.step.phase) * ca.step.weight * 1.05 : 0;
  poly(ctx, [
    [-1.5 - legSw, BODY.knee + 0.4], [0.2 - legSw, BODY.knee + 0.3],
    [0.3 - legSw, BODY.knee + 1.2], [-1.5 - legSw, BODY.knee + 1.3],
  ], shade(wear.trouser, 0.14), EDGE, 0.38);
  poly(ctx, [
    [0.4 + legSw, BODY.knee + 0.2], [1.9 + legSw, BODY.knee + 0.1],
    [2.0 + legSw, BODY.knee + 1.0], [0.5 + legSw, BODY.knee + 1.1],
  ], shade(wear.trouser, 0.2), EDGE, 0.38);

  /* ② 身子：短打（比修士的袍子短，只到胯上） */
  const cloth = wear.cloth;
  const mid = shade(cloth, -0.08);
  const lit = shade(cloth, 0.15);
  const dark = shade(cloth, -0.24);

  /*
   * 下摆只到胯（-7.8 附近），**不要拖到膝**——工人穿短打，
   * 拖长了和修士的长袍就分不出来，而且腿会看不见。
   */
  const hemY = BODY.hip + 1.6 + breathY * 0.4;   // ≈ -6.2
  poly(ctx, [
    [-2.9, -10.2 + breathY * 0.5], [2.7, -10.2 + breathY * 0.5],
    [3.1, hemY], [-3.2, hemY - 0.3],
  ], mid, EDGE, 0.6);
  poly(ctx, [
    [-2.8, -10.0 + breathY * 0.5], [-0.2, -10.0 + breathY * 0.5],
    [-0.35, hemY - 0.2], [-3.05, hemY - 0.5],
  ], lit);
  poly(ctx, [
    [1.0, -10.1 + breathY * 0.5], [2.6, -10.1 + breathY * 0.5],
    [2.9, hemY - 0.2], [0.9, hemY - 0.3],
  ], dark);

  /* 上身：交领短衣（不是长袍，所以只到腰） */
  const shHalf = 3.6;
  const waistHalf = 2.5;
  poly(ctx, [
    [-shHalf + bodyLean * 0.5, top + 0.3],
    [shHalf + bodyLean, top - 0.3],
    [waistHalf * 0.94 + bodyLean * 0.35, waistY - 0.2],
    [-waistHalf * 0.94 + bodyLean * 0.35, waistY - 0.2],
  ], mid, EDGE, 0.62);
  // 受光块（左上）
  poly(ctx, [
    [-shHalf + 0.2 + bodyLean * 0.5, top + 0.2],
    [-0.25 + bodyLean * 0.8, top - 0.2],
    [-0.1 + bodyLean * 0.4, waistY - 0.35],
    [-waistHalf * 0.9 + bodyLean * 0.35, waistY - 0.35],
  ], lit);
  // 背光块（右肋）
  poly(ctx, [
    [0.85 + bodyLean, top - 0.15], [shHalf + bodyLean, top - 0.3],
    [waistHalf * 0.9 + bodyLean * 0.35, waistY - 0.3],
    [1.2 + bodyLean * 0.5, waistY - 0.3],
  ], dark);
  // 交领（斜襟）：从后颈斜到前腰
  poly(ctx, [
    [-1.1 + bodyLean * 0.5, top + 0.5], [0.65 + bodyLean, top],
    [1.2, waistY - 0.5], [0.0, waistY - 0.45],
  ], lit, EDGE, 0.4);
  seg(ctx, -1.1 + bodyLean * 0.5, top + 0.65, 1.05, waistY - 0.5, shade(cloth, -0.45), 0.75);

  /* 腰带（三档都束，管事那条是亮金色） */
  poly(ctx, [
    [-waistHalf - 0.2, waistY - 0.8], [waistHalf + 0.05, waistY - 0.8],
    [waistHalf + 0.05, waistY + 0.3], [-waistHalf - 0.2, waistY + 0.3],
  ], wear.belt, EDGE, 0.45);
  // 带结（管事多一个玉佩）
  poly(ctx, [[-0.6, waistY - 0.7], [0.4, waistY - 0.7], [0.15, waistY + 0.5], [-0.4, waistY + 0.4]],
    shade(wear.belt, 0.2), EDGE, 0.35);
  if (key === 'steward') {
    // 玉佩：管事身上的印信，一小小块青玉
    poly(ctx, [[-2.3, waistY + 0.2], [-1.5, waistY + 0.2], [-1.45, waistY + 1.1], [-2.25, waistY + 1.1]],
      '#7fae9c', EDGE, 0.35);
    seg(ctx, -1.9, waistY + 0.3, -1.9, waistY - 0.6, '#a98b4a', 0.35);
  }

  /* ③ 广袖（比修士的短、贴身——干活的人袖子不会垂到膝） */
  const sleeveX = shHalf + bodyLean + 0.7;
  const sleeveY = waistY + 0.3;
  poly(ctx, [
    [shHalf + bodyLean, top - 0.08], [shHalf * 0.42 + bodyLean, top + 0.1],
    [1.9, waistY - 0.5], [sleeveX, sleeveY - 0.2],
  ], mid, EDGE, 0.5);
  poly(ctx, [
    [shHalf + bodyLean - 0.12, top + 0.05], [shHalf * 0.48 + bodyLean, top + 0.25],
    [2.05, waistY - 0.6], [sleeveX - 0.08, sleeveY - 0.5],
  ], lit);
  // 袖口翻边
  poly(ctx, [
    [sleeveX - 0.1, sleeveY - 0.15], [sleeveX + 0.18, sleeveY - 0.55],
    [sleeveX - 0.05, sleeveY - 1.0], [sleeveX - 0.35, sleeveY - 0.5],
  ], shade(cloth, -0.4), EDGE, 0.38);

  /* ④ 头 + 头巾（工人不戴道冠，包一条汗巾） */
  ctx.save();
  ctx.translate(bodyLean * 1.1, 0);
  drawHead(ctx, 0, headY, SKIN_LIT, SKIN_SHADE, EDGE);
  // 头巾：从发际线往上一圈，结在后脑
  poly(ctx, [
    [-1.85, headY - 1.2], [-1.55, headY - 2.6], [0.3, headY - 2.9],
    [1.7, headY - 1.9], [1.5, headY - 1.1],
  ], wear.wrap, EDGE, 0.5);
  poly(ctx, [
    [-1.8, headY - 1.5], [1.55, headY - 1.5],
    [1.55, headY - 0.9], [-1.8, headY - 0.95],
  ], shade(wear.wrap, 0.14), EDGE, 0.35);
  // 后脑的巾结（一小块 + 两条短尾）
  poly(ctx, [[-1.9, headY - 2.2], [-2.6, headY - 2.5], [-2.5, headY - 1.5], [-1.85, headY - 1.4]],
    wear.wrap, EDGE, 0.4);
  ctx.restore();

  /* ⑤ 手里 / 肩上的东西 */
  tool(ctx, { chest: top + 4.2, waist: waistY, ca });

  ctx.restore();
  ctx.restore();
}

/* ───────────────────────────── 三档 ───────────────────────────── */

/**
 * 仆役：肩上一条扁担，两头各挂一只竹筐。
 */
export function paintServantWorker(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  paintWorker(ctx, opts, 'servant', (c, y) => {
    const ca = y.ca;
    const barY = y.chest - 3.4;
    const poleShift = ca.active ? ca.strike * 2.2 - ca.aim * 1.0 : 0;
    const poleTilt = ca.active ? Math.sin(ca.stridePhase * 2) * ca.moveW * 0.5 + ca.sway * 0.25 + ca.strike * 0.9 : 0;
    const basketSwing = ca.active ? Math.sin(ca.stridePhase) * ca.moveW * 1.15 + ca.sway * 0.4 + ca.strike * 1.1 : 0;
    const px0 = -7.8 + poleShift, px1 = 7.6 + poleShift;
    // 扁担本体（左低右略高，读成"压在肩上"）
    seg(c, px0, barY + 0.5 - poleTilt, px1, barY - 0.5 + poleTilt, EDGE, 1.4);
    seg(c, px0, barY + 0.5 - poleTilt, px1, barY - 0.5 + poleTilt, '#b79a63', 0.85);

    // 后筐（左，暗；挂在扁担左端，行走时前后轻晃）
    const bx0 = px0 + 0.7, by0 = barY + 0.6 - poleTilt;
    const b0x = bx0 + basketSwing;
    seg(c, bx0, by0, b0x + 0.1, by0 + 1.8, '#7a6440', 0.4);
    poly(c, [
      [b0x - 1.7, by0 + 1.7], [b0x + 1.7, by0 + 1.7],
      [b0x + 1.4, by0 + 3.8], [b0x - 1.45, by0 + 3.8],
    ], '#8a7448', EDGE, 0.48);
    seg(c, b0x - 1.65, by0 + 2.4, b0x + 1.6, by0 + 2.4, '#6b5936', 0.28);
    seg(c, b0x - 1.55, by0 + 3.1, b0x + 1.5, by0 + 3.1, '#6b5936', 0.28);
    // 筐口的灵草（探出筐沿一点）
    poly(c, [[b0x - 1.2, by0 + 1.8], [b0x - 0.4, by0 + 0.7], [b0x + 0.2, by0 + 1.7]], '#6f9b72');
    poly(c, [[b0x - 0.1, by0 + 1.8], [b0x + 0.6, by0 + 0.9], [b0x + 1.2, by0 + 1.7]], '#7fae7f');

    // 前筐（右，亮）
    const bx1 = px1 - 0.6, by1 = barY - 0.4 + poleTilt;
    const b1x = bx1 - basketSwing * 0.85;
    seg(c, bx1, by1, b1x - 0.1, by1 + 1.7, '#8a7448', 0.4);
    poly(c, [
      [b1x - 1.65, by1 + 1.6], [b1x + 1.65, by1 + 1.6],
      [b1x + 1.35, by1 + 3.6], [b1x - 1.4, by1 + 3.6],
    ], '#9a8354', EDGE, 0.48);
    seg(c, b1x - 1.6, by1 + 2.2, b1x + 1.55, by1 + 2.2, '#7a6440', 0.28);
    seg(c, b1x - 1.5, by1 + 2.9, b1x + 1.45, by1 + 2.9, '#7a6440', 0.28);
    poly(c, [[b1x - 1.15, by1 + 1.7], [b1x - 0.35, by1 + 0.6], [b1x + 0.3, by1 + 1.6]], '#7fae7f');
    poly(c, [[b1x - 0.05, by1 + 1.7], [b1x + 0.65, by1 + 0.8], [b1x + 1.25, by1 + 1.6]], '#8fbb8a');

    // 扶着扁担的手（前手，搭在扁担上）
    poly(c, [
      [1.5 + LEAN * 0.8 + poleShift * 0.4, y.chest + 1.4], [2.4 + LEAN * 0.8 + poleShift * 0.4, y.chest + 1.0],
      [2.1 + poleShift * 0.4, y.chest - 0.2], [1.3 + poleShift * 0.4, y.chest + 0.2],
    ], SKIN_LIT, EDGE, 0.45);
    if (ca.flash > 0.1) drawCultFlash(c, px1 + 0.6, barY - 0.4, ca, 3.0, 'rgba(210, 185, 130, 0.72)', '#fff8e2');
  });
}

/**
 * 执事：短比甲（背心）+ 手里一卷册子。
 */
export function paintDeaconWorker(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  paintWorker(ctx, opts, 'deacon', (c, y) => {
    const ca = y.ca;
    poly(c, [
      [-2.7 + LEAN * 0.5, y.chest + 1.0], [2.6 + LEAN, y.chest + 0.6],
      [2.35 + LEAN * 0.3, y.waist - 0.5], [-2.5 + LEAN * 0.3, y.waist - 0.5],
    ], '#6f7a6a', EDGE, 0.55);
    // 比甲的受光块
    poly(c, [
      [-2.55 + LEAN * 0.5, y.chest + 1.0], [-0.4 + LEAN * 0.7, y.chest + 0.8],
      [-0.5 + LEAN * 0.3, y.waist - 0.55], [-2.4 + LEAN * 0.3, y.waist - 0.55],
    ], '#7d8a75');
    // 两粒盘扣
    for (const cy of [y.chest + 2.4, y.chest + 5.0]) {
      c.beginPath();
      c.arc(-0.05 + LEAN * 0.5, cy, 0.42, 0, Math.PI * 2);
      c.fillStyle = '#4c5548';
      c.fill();
    }

    const pushX = ca.active ? ca.strike * 2.0 - ca.aim * 0.75 : 0;
    const brushBob = ca.active ? Math.sin(ca.t * 3.6) * 0.45 : 0;
    const hx = 3.2 + pushX, hy = y.waist - 0.6 - (ca.active ? ca.strike * 0.6 : 0);
    // 手臂
    poly(c, [
      [2.3 + LEAN, y.chest + 1.2], [3.4 + LEAN, y.chest + 1.8],
      [hx + 0.5, hy - 0.2], [hx - 0.4, hy + 0.4],
    ], SKIN_LIT, EDGE, 0.45);
    // 摊开的册子：左页 / 右页 / 中缝
    poly(c, [[hx - 1.5, hy - 1.5], [hx + 0.1, hy - 1.1], [hx + 0.1, hy + 1.1], [hx - 1.4, hy + 1.5]],
      '#e6e0cc', EDGE, 0.4);
    poly(c, [[hx + 0.1, hy - 1.1], [hx + 1.7, hy - 1.5], [hx + 1.6, hy + 1.5], [hx + 0.1, hy + 1.1]],
      '#d9d2ba', EDGE, 0.4);
    seg(c, hx + 0.1, hy - 1.2, hx + 0.1, hy + 1.2, '#9a947e', 0.35);
    // 册上的字（两道淡墨）
    seg(c, hx - 1.1, hy - 0.5, hx - 0.2, hy - 0.35, '#8f8873', 0.28);
    seg(c, hx - 1.05, hy + 0.3, hx - 0.15, hy + 0.45, '#8f8873', 0.28);
    // 笔：斜插在册子边上，待机轻点记账、出击前挥
    seg(c, hx + 1.9, hy - 1.9 + brushBob, hx + 2.6 + ca.strike * 1.1, hy - 3.4 + brushBob, '#4a3d2f', 0.5);
    seg(c, hx + 2.5 + ca.strike * 1.1, hy - 3.2 + brushBob, hx + 2.7 + ca.strike * 1.3, hy - 3.8 + brushBob, '#c9b995', 0.55);
    if (ca.flash > 0.1) drawCultFlash(c, hx + 2.5, hy - 2.2, ca, 3.2, 'rgba(155, 195, 175, 0.72)', '#f2fff8');
  });
}

/**
 * 管事：深色直裰 + 宽腰带 + 一方玉简（宗门的印信）。
 */
export function paintStewardWorker(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  paintWorker(ctx, opts, 'steward', (c, y) => {
    const ca = y.ca;
    poly(c, [
      [-3.0 + LEAN * 0.4, y.chest + 0.6], [2.9 + LEAN, y.chest + 0.2],
      [3.0, BODY.knee - 1.4], [-3.1, BODY.knee - 1.2],
    ], '#42514f', EDGE, 0.62);
    poly(c, [
      [-2.85 + LEAN * 0.4, y.chest + 0.6], [-0.3 + LEAN * 0.7, y.chest + 0.4],
      [-0.45, BODY.knee - 1.4], [-2.95, BODY.knee - 1.25],
    ], '#4f5f63');
    poly(c, [
      [0.6 + LEAN, y.chest + 0.3], [2.75 + LEAN, y.chest + 0.25],
      [2.85, BODY.knee - 1.45], [0.5, BODY.knee - 1.35],
    ], '#37433f');
    // 直裰中缝
    seg(c, -0.05 + LEAN * 0.3, y.chest + 1.2, 0.15, BODY.knee - 1.5, '#2f3a37', 0.45);
    // 领口（交领的两道边）
    poly(c, [
      [-1.3 + LEAN * 0.5, y.chest - 0.3], [-0.4 + LEAN * 0.8, y.chest - 0.6],
      [1.0, y.chest + 3.0], [0.3, y.chest + 3.2],
    ], '#8f9a86', EDGE, 0.4);

    const pushX = ca.active ? ca.strike * 2.1 - ca.aim * 0.7 : 0;
    const liftY = ca.active ? -ca.strike * 1.1 - ca.breath * 0.25 : 0;
    const hx = 3.0 + pushX, hy = y.chest + 3.4 + liftY;
    // 两只手臂一起捧
    poly(c, [
      [2.0 + LEAN, y.chest + 1.6], [3.0 + LEAN, y.chest + 2.2],
      [hx + 0.4, hy + 1.0], [hx - 0.3, hy + 1.5],
    ], SKIN_LIT, EDGE, 0.45);
    // 玉简微光晕（待机脉动）
    if (ca.active) {
      c.beginPath();
      c.ellipse(hx, hy - 1.1, 2.1 + 0.35 * ca.breath, 3.0 + 0.35 * ca.breath, 0, 0, Math.PI * 2);
      c.fillStyle = `rgba(148, 214, 192, ${(0.14 + 0.1 * (0.5 + 0.5 * ca.breath) + ca.strike * 0.24).toFixed(3)})`;
      c.fill();
    }
    // 玉简本体
    poly(c, [[hx - 1.15, hy - 3.4], [hx + 1.05, hy - 3.4], [hx + 1.15, hy + 1.2], [hx - 1.05, hy + 1.2]],
      '#a9cfc0', EDGE, 0.5);
    // 玉简受光面（左半边更亮）
    poly(c, [[hx - 1.0, hy - 3.3], [hx - 0.1, hy - 3.3], [hx - 0.05, hy + 1.1], [hx - 0.95, hy + 1.1]],
      '#c4e0d4');
    // 穿孔（顶上一个小圆）
    c.beginPath();
    c.arc(hx - 0.05, hy - 2.75, 0.34, 0, Math.PI * 2);
    c.fillStyle = '#6f8b80';
    c.fill();
    // 简上刻的两道横线（"上面有字"）
    seg(c, hx - 0.75, hy - 1.6, hx + 0.7, hy - 1.6, '#6f8b80', 0.3);
    seg(c, hx - 0.75, hy - 0.6, hx + 0.7, hy - 0.6, '#6f8b80', 0.3);
    // 系玉简的丝绦
    seg(c, hx - 0.05, hy - 3.3, hx + 0.9 + (ca.active ? ca.sway * 0.35 : 0), hy - 4.2, '#a98b4a', 0.35);
    if (ca.flash > 0.1) drawCultFlash(c, hx + 0.5, hy - 1.1, ca, 3.6, 'rgba(130, 224, 198, 0.78)', '#f0fff9');
  });
}

/** 给外部用的「这套衣服大概什么颜色」——列表/面板里画小色块时用 */
export function workerClothColor(key: keyof typeof WEAR): string {
  return WEAR[key]!.cloth;
}
