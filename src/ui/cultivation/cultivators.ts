/**
 * 修真扩展的五个修炼流派 —— 造型层。
 *
 * 五个人共用 `parts.ts` 的同一套骨架（腿 / 袍身 / 广袖 / 头 / 道冠），
 * **只在三处不同**：
 *   ① 手中之物（气团 / 剑 / 拳 / 血光 / 魂珠）—— 这是远看最认得出的东西
 *   ② 袍色与描边
 *   ③ 有没有袍子（体修赤膊）
 *
 * ── 为什么只有五个人 ──────────────────────────────────────────────────
 * 一个单位 = 一个人，**不是两个人**。仓库里"两个人错开站位"那套（`unitPair`）
 * 只用在青铜/铁器的廉价步兵上，靠人数表现"炮灰"。法系与精英全是单人
 * （看 `paintPriest` / `paintWitch` / `paintBard`）。修士属于后者。
 *
 * ── 朝向 ─────────────────────────────────────────────────────────────
 * 一律画成朝右，朝左由 `paintAngledUnit` 的 `scale(facing, 1)` 镜像。
 * 见 `parts.ts` 顶部的"朝向"一节。
 */
import type { AngledUnitPaintOpts } from '../angled-units.ts';
import { getAngledUnitTeamPalette } from '../angled-units.ts';
import {
  BODY, poly, seg, shade, drawLegs, drawDanglingLegs, drawHead, drawRobedBody,
  drawCrown, drawRankAura, rankOf, tierOf,
} from './parts.ts';

/** 上身前倾量：和 parts.ts 保持一致（剑士 0.6 / 牧师 0，取 0.5 站得直） */
const LEAN = 0.5;
/** 御空时整人上浮多少 */
const LIFT = 5.4;

const SKIN_LIT = '#e6c09a';
const SKIN_SHADE = '#c1946c';
const EDGE = 'rgba(38,32,26,0.75)';

/** 一套袍色 */
interface RobeColors {
  /** 主色 */
  robe: string;
  /** 描边色（魂修用冷灰） */
  edge: string;
}

const ROBES: Record<string, RobeColors> = {
  qi: { robe: '#7fa8c9', edge: EDGE },       // 炼气士：素青
  sword: { robe: '#c2cfdd', edge: EDGE },    // 剑修：银白
  fist: { robe: '#a8865c', edge: EDGE },     // 体修：土黄（只有腰布）
  blood: { robe: '#8e3040', edge: EDGE },    // 魔修：暗红
  soul: { robe: '#9fb8c4', edge: '#7d97a4' }, // 魂修：灰蓝 + 冷描边
};

/**
 * 画一个修士的完整流程。五个流派都走这里，`hand` 是唯一的差异点。
 *
 * @param key    流派 key（ROBES 的键）
 * @param hand   画"手里之物"的回调，拿到几个关键 y 坐标与上浮量
 * @param bare   赤膊（体修）：不画袍身，只画腰布
 */
function paintCultivator(
  ctx: CanvasRenderingContext2D,
  opts: AngledUnitPaintOpts,
  key: keyof typeof ROBES,
  hand: (c: CanvasRenderingContext2D, y: { chest: number; waist: number; hip: number }) => void,
  bare = false,
): void {
  const rank = rankOf(opts);
  const tier = tierOf(rank);
  const air = opts.airborne;
  const { robe, edge } = ROBES[key]!;
  const ghost = key === 'soul';

  /*
   * ⚠️ **自定义画笔必须自己做 translate + scale。**
   *
   * `paintAngledUnit` 里 `if (custom) return custom(ctx, opts)` 是在
   * `ctx.translate(x, y)` / `ctx.scale(scale, scale)` **之前**返回的
   * （见 `angled-units.ts:476`），所以核心不会替我们摆好位置。
   * 少了这两句，整个兵会画在画布左上角、而且只有 1 倍大——
   * 2026-12-11 在这上面查了三轮（先怀疑注册、再怀疑存档、最后怀疑坐标），
   * 实际上 `drawUnit` 调了 24 次、坐标全对，就是画在了看不见的地方。
   *
   * 参照 `src/prototypes/militia-styles-art.ts` 的自定义画笔，它们都自己 translate。
   */
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);

  /* 阵营/选中/受击的脚底光环。核心只在走内置画笔时画，这里得自己补。 */
  if (!air) {
    const pal = getAngledUnitTeamPalette(opts.owner, opts.dim);
    const rx = opts.selected || opts.target ? 11.0 : 9.8;
    const ry = opts.selected || opts.target ? 4.6 : 4.2;
    ctx.beginPath();
    ctx.ellipse(0, 0.5, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = opts.selected
      ? 'rgba(210, 236, 248, 0.58)'
      : opts.target
        ? 'rgba(248, 224, 214, 0.58)'
        : pal.ringFill;
    ctx.fill();
    ctx.strokeStyle = opts.selected ? '#1f6c96' : opts.target ? '#c4322b' : pal.ring;
    ctx.lineWidth = opts.selected || opts.target ? 1.75 : 1.05;
    ctx.stroke();
  }

  // 朝右画；朝左由 facing 镜像
  ctx.save();
  ctx.scale(opts.facing, 1);

  const lift = air ? LIFT : 0;
  const top = BODY.chest - lift;
  const waistY = BODY.waist - lift;
  const hipY = BODY.hip - lift;
  const headY = BODY.headY - lift;
  const hemY = BODY.hemBot - lift;   // 下摆下沿（照剑士 -6.2）

  /* ① 投影：御空的影子由引擎在脚下 10.2 处画，这里只管落地时 */
  if (!air && !ghost) {
    ctx.fillStyle = 'rgba(26, 22, 16, 0.34)';
    ctx.beginPath();
    ctx.ellipse(1.4, 0.5, 5.2, 2.0, 0.12, 0, Math.PI * 2);
    ctx.fill();
  }

  const mid = shade(robe, -0.10);
  const lite = shade(robe, 0.14);

  /* ② 腿 */
  if (air) {
    if (!bare) drawDanglingLegs(ctx, mid, lite, edge, waistY);
    else drawDanglingLegs(ctx, SKIN_SHADE, SKIN_LIT, edge, waistY);
  } else if (!ghost) {
    // 体修赤腿、别人穿裤
    drawLegs(ctx, bare ? SKIN_SHADE : shade(robe, -0.34),
              bare ? SKIN_LIT : shade(robe, -0.12), edge, bare ? 1.1 : 0.95);
  }

  /* ③ 身子 */
  if (bare) {
    drawBareBody(ctx, tier, lift, waistY, top, air);
  } else {
    drawRobedBody(ctx, robe, edge, { air, tier, ghost, hemY, top, lean: LEAN });
  }

  /* ④ 头 + 道冠 */
  ctx.save();
  ctx.translate(LEAN * 1.1, 0);
  drawHead(ctx, 0, headY, SKIN_LIT, SKIN_SHADE, edge);
  drawCrown(ctx, 0, headY, robe, edge, tier.crown);
  ctx.restore();

  /* ⑤ 手里之物 */
  hand(ctx, { chest: top + 4.2, waist: waistY, hip: hipY });

  /* ⑥ 境界外挂 */
  drawRankAura(ctx, tier, { air, top, hemY, lean: LEAN });

  ctx.restore();
  ctx.restore();
}

/**
 * 体修的上身：赤膊。
 *
 * 轮廓必须"前胸外凸、后背内收、腰收细"，否则就是一块贴上去的板子
 * （第一版就是这么崩的——四个点几乎构成平行四边形）。
 */
function drawBareBody(
  ctx: CanvasRenderingContext2D,
  tier: ReturnType<typeof tierOf>,
  lift: number,
  waistY: number,
  top: number,
  air: boolean,
): void {
  const shHalf = Math.max(3.9, 4.15 / tier.h);   // 体修肩最宽（比袍子兵再宽一档，练的就是身体）
  void air;
  // 侧身轮廓：后肩低 → 后颈 → 前肩高 → 前胸凸 → 收腹 → 后腰
  poly(ctx, [
    [-shHalf + LEAN * 0.55, top + 1.6],   // 后肩
    [0.2 + LEAN * 0.8, top - 0.8],        // 后颈
    [shHalf + LEAN, top + 0.6],           // 前肩
    [3.0 + LEAN, top + 3.6],              // 前胸（外凸）
    [2.0, waistY - 0.8],                  // 前腰
    [-2.2, waistY - 0.8],                 // 后腰
    [-2.0 + LEAN * 0.55, top + 4.8],      // 后背
  ], SKIN_LIT, EDGE, 0.5);
  // 前胸暗面（背光侧）
  poly(ctx, [
    [shHalf + LEAN, top + 0.6], [3.0 + LEAN, top + 3.6],
    [2.0, waistY - 0.8], [0.8 + LEAN, top + 1.4],
  ], SKIN_SHADE);
  // 胸肌下沿
  seg(ctx, -1.8 + LEAN * 0.5, top + 4.0, 1.9 + LEAN * 0.8, top + 3.4, shade(SKIN_LIT, -0.26), 0.42);
  // 腹肌中线
  seg(ctx, 0.2 + LEAN * 0.6, top + 4.8, 0.0, waistY - 1.0, shade(SKIN_LIT, -0.18), 0.34);

  // 腰布：画在躯干之后（盖住腰以下）
  const midC = shade('#a8865c', -0.10);
  poly(ctx, [
    [-2.3, waistY - 0.9], [2.1, waistY - 0.9],
    [2.9, waistY + 3.4], [-2.9, waistY + 3.4],
  ], midC, EDGE, 0.52);
  poly(ctx, [[-2.1, waistY - 0.7], [0.5, waistY - 0.7], [0.1, waistY + 3.2], [-2.7, waistY + 3.2]], shade('#a8865c', 0.12));
  seg(ctx, -2.9, waistY + 3.1, 2.9, waistY + 3.1, '#d6b45e', 0.55);
  void lift;
}

/* ═══════════════════════════ 五个流派 ═══════════════════════════ */

/** 炼气士：单手托一团灵气，伸到轮廓外（最朴素的修士） */
export function paintQiCultivator(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  paintCultivator(ctx, opts, 'qi', (c, y) => {
    const ox = 5.2, oy = y.chest + 1.6;
    // 托掌
    poly(c, [[3.3, oy + 1.0], [4.9, oy + 0.3], [5.3, oy + 2.0], [3.4, oy + 2.4]], SKIN_LIT, EDGE, 0.42);
    // 气团
    c.beginPath();
    c.arc(ox, oy, 1.95, 0, Math.PI * 2);
    c.fillStyle = '#7fa8c9';
    c.fill();
    c.strokeStyle = shade('#7fa8c9', -0.34);
    c.lineWidth = 0.55;
    c.stroke();
    c.beginPath();
    c.arc(ox - 0.2, oy - 0.3, 0.9, 0, Math.PI * 2);
    c.fillStyle = 'rgba(255,255,255,0.7)';
    c.fill();
    // 绕着的灵气颗粒
    c.fillStyle = shade('#7fa8c9', 0.2);
    c.beginPath(); c.arc(ox + 2.2, oy - 1.7, 0.42, 0, Math.PI * 2); c.fill();
    c.beginPath(); c.arc(ox - 1.9, oy - 2.0, 0.35, 0, Math.PI * 2); c.fill();
  });
}

/** 剑修：长剑斜背身后，剑柄从后肩探出（不拿手上） */
export function paintSwordCultivator(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  paintCultivator(ctx, opts, 'sword', (c, y) => {
    const top = y.chest - 4.2;
    // 剑鞘：斜背，从后肩到前腰
    poly(c, [
      [-3.0, top + 1.0], [-2.4, top - 0.3], [3.2, top - 8.4], [3.8, top - 7.8], [-2.3, top + 0.4],
    ], '#7d8b99', '#4e5a66', 0.46);
    // 露出的剑刃（后上方那截）
    poly(c, [
      [2.9, top - 8.0], [3.7, top - 8.6], [5.2, top - 11.2], [4.5, top - 11.6], [2.7, top - 8.4],
    ], '#e4edf5', '#8fa0b2', 0.44);
    // 剑柄（后肩外侧，伸出轮廓）
    poly(c, [
      [-3.4, top + 1.6], [-2.7, top + 0.4], [-4.5, top - 1.8], [-5.1, top - 1.0], [-3.6, top + 1.0],
    ], '#8b6f3c', '#5e4a26', 0.44);
    c.beginPath();
    c.arc(-4.9, top - 1.4, 0.8, 0, Math.PI * 2);
    c.fillStyle = '#c9a35a';
    c.fill();
    c.strokeStyle = '#5e4a26';
    c.lineWidth = 0.4;
    c.stroke();
    seg(c, -2.9, top + 0.8, 2.7, top - 8.0, '#9aa9b7', 0.36);
  });
}

/** 体修：赤膊宽肩，一手在前握拳、一手在后（拳就是它的"武器"） */
export function paintFistCultivator(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  paintCultivator(ctx, opts, 'fist', (c, y) => {
    // 前臂往外下方伸，拳头伸出轮廓
    poly(c, [
      [1.5 + LEAN, y.chest - 0.6], [2.9 + LEAN, y.chest + 0.2],
      [4.3, y.chest + 2.6], [3.1, y.chest + 2.9],
    ], SKIN_SHADE, EDGE, 0.46);
    c.beginPath();
    c.arc(4.1, y.chest + 2.8, 1.35, 0, Math.PI * 2);
    c.fillStyle = SKIN_SHADE;
    c.fill();
    c.strokeStyle = EDGE;
    c.lineWidth = 0.44;
    c.stroke();
    // 后臂往后收
    poly(c, [
      [-2.0 + LEAN * 0.5, y.chest - 0.4], [-3.0 + LEAN * 0.5, y.chest + 0.6],
      [-3.4, y.chest + 2.8], [-2.5, y.chest + 2.4],
    ], shade(SKIN_SHADE, -0.1), EDGE, 0.44);
    c.beginPath();
    c.arc(-3.2, y.chest + 2.6, 1.15, 0, Math.PI * 2);
    c.fillStyle = shade(SKIN_SHADE, -0.08);
    c.fill();
    c.strokeStyle = EDGE;
    c.lineWidth = 0.42;
    c.stroke();
  }, true);
}

/** 魔修：暗红袍，掌心悬一点血光，周身血雾 */
export function paintBloodCultivator(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  paintCultivator(ctx, opts, 'blood', (c, y) => {
    // 掌心血光（伸到轮廓外）
    c.beginPath();
    c.arc(4.9, y.chest + 1.8, 1.25, 0, Math.PI * 2);
    c.fillStyle = 'rgba(210,70,80,0.85)';
    c.fill();
    c.strokeStyle = 'rgba(150,40,55,0.9)';
    c.lineWidth = 0.4;
    c.stroke();
    // 血雾包身
    for (let i = 0; i < 3; i++) {
      c.fillStyle = `rgba(150,40,55,${0.15 - i * 0.045})`;
      c.beginPath();
      c.ellipse(0.5, y.chest + 1.0, 5.0 - i * 0.85, 3.6 - i * 0.7, 0.04, 0, Math.PI * 2);
      c.fill();
    }
  });
}

/** 魂修：半透明广袖，魂珠悬在身前（浮着，不拿手上） */
export function paintSoulCultivator(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  paintCultivator(ctx, opts, 'soul', (c, y) => {
    c.beginPath();
    c.arc(4.4, y.chest + 1.6, 1.05, 0, Math.PI * 2);
    c.fillStyle = '#d4e8f0';
    c.fill();
    c.strokeStyle = '#8fb3c4';
    c.lineWidth = 0.45;
    c.stroke();
    c.fillStyle = 'rgba(212,232,240,0.5)';
    c.beginPath();
    c.arc(3.0, y.chest + 0.2, 0.48, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.arc(5.4, y.chest + 3.0, 0.4, 0, Math.PI * 2);
    c.fill();
  });
}
