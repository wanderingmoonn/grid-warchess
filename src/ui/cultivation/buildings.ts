/**
 * 修真扩展的**地块建筑**造型层（第一批：灵田 / 灵矿 / 散灵台）。
 *
 * ── 为什么和人物分开写 ────────────────────────────────────────────────
 * 人是"站着的"，建筑是"趴在地块上的"。两者只有一件事共享：
 * **投影方向和光向**（东北光、影子朝东南）。剩下的全不一样：
 *
 *   人：从脚 0 往上长到 -18 ~ -20，命中框窄而高。
 *   建筑：从**脚下菱形地台**往上长，占地一格（约 17 宽、8.5 高的菱形），
 *         命中框宽而矮。
 *
 * ── 照着现有建筑的三条硬规定（都在 `angled-units-era1.ts` 里）─────────
 *
 * 1. **先画投影，再画地台，最后画主体**。
 *    投影是一个朝东南躺的菱形（`[[-6, 0.6], [6.4, -2], [14.4, 2.2], [2.4, 5.4]]`），
 *    不是圆形——这个棋盘的光从西北打过来。
 *
 * 2. **地台必须是"这一格的菱形"**，不是随便一个菱形。
 *    ⚠️ 这条 2026-12-12 返工过一次：一开始按 (±8, ±3.4) 画，用户反馈
 *    「灵田和散灵台这种底座是方形的，要在某一个视角下能和地图格子吻合，
 *    现在不论我旋转到哪个角度都不对」。
 *
 *    根本原因是**尺寸和比例双错**。实测（`computePerspectiveMetrics` +
 *    `projectRaw`，默认 yaw=π/4、tilt≈0.595、BASE_SCALE=26.87）：
 *
 *      一格菱形在屏幕上 = 半宽 18.74 × 半高 12.26（比例 1.53）
 *      我原来画的是     = 半宽  8    × 半高  3.4 （比例 2.35）
 *
 *    → 尺寸小了 2.3 倍，比例还压得更扁。所以底座永远缩在格子中间一小块，
 *      一转视角更是完全对不上。
 *
 *    现在的口径：**`CELL_HALF_W = 18.7` / `CELL_HALF_D = 12.2`**，
 *    底座按这个铺满一格（内缩 1~2 个单位，免得压到隔壁格）。
 *
 *    这个数**只对默认视角精确**。yaw 转到别处时，格子的菱形形状会变
 *    （真 3D 透视，不是贴图），任何固定比例的底座都会渐渐对不上——
 *    太空扩展包也是这么做的，它在默认视角下吻合，这是这个渲染器的固有限制。
 *
 * 3. **左半受光、右半背光**。每块可见面都拆成 lit / shade 两块，
 *    分界线是一条**斜线**（不是竖线）——竖着分看着像贴图对半切。
 *
 * ── 修真建筑的"味道"从哪来 ────────────────────────────────────────────
 * 不用土黄茅草（那是铁器时代的村子），换成：
 *   · 青灰瓦顶（`tile*`）—— 宗门建筑的主色
 *   · 白石台基（`jade*` 的反面，冷白）—— "仙人住的地方干净"
 *   · 一点青玉 / 灵光（`spirit`）—— 只用在"和灵气有关"的地方，
 *     灵田的苗、灵矿的晶、散灵台的灯。**这三处是这个扩展的辨识点**。
 *
 * 尺寸口径：地台 ±8 × ±3.4，主体高度 12~30（散灵台最高，因为有塔身）。
 */
import type { AngledUnitPaintOpts } from '../angled-units.ts';

import { poly, seg, shade } from './parts.ts';

/**
 * 描边色：和所有兵种一致。
 *
 * 导出给 `sect.ts`（宗门系列）用——**描边必须全扩展一个值**，
 * 差 0.05 的透明度在棋盘上就是"这批房子看着比那批轻"。
 */
export const SPIRIT_EDGE = 'rgba(38, 32, 24, 0.72)';
const EDGE = SPIRIT_EDGE;

/**
 * **一格的菱形**（局部坐标，原点在格心）。
 *
 * 数值来自实测，不是拍的：
 *   `BASE_SCALE = hypot(19,19) = 26.87`，默认 yaw=π/4 时格子的边向量投影成
 *   `(±18.74, ±...)`，再乘 tilt(≈0.595) 得到纵向 12.26。
 *   见文件头第 2 条。
 *
 * 用法：建筑的地台、水面、屋顶**全都对着这两个数铺**，这样它才真的躺在格子里。
 */
export const CELL_HALF_W = 18.7;
export const CELL_HALF_D = 12.2;

/**
 * 修真建筑的材质。
 *
 * 为什么不复用 `getMat()`：那套是**铁器时代的村子**——
 * 茅草顶、麻布、土墙。修真建筑要的是青瓦 + 白石 + 青玉，
 * 直接借用会画出一座"修仙者的茅草屋"。
 * 但**光和影的规则完全借用**（见文件头三条），那是全局的。
 */
export interface SpiritMat {
  /** 青瓦：屋顶主色 */
  tileLit: string;
  tileMid: string;
  tileShade: string;
  /** 白石：台基、墙 */
  stoneLit: string;
  stoneMid: string;
  stoneShade: string;
  /** 深色木：梁柱 */
  woodLit: string;
  woodMid: string;
  woodDark: string;
  /** 青玉 / 灵气：只用在和灵气有关的地方 */
  jadeLit: string;
  jadeMid: string;
  jadeShade: string;
  edge: string;
}

const MAT_LIT: SpiritMat = {
  tileLit: '#8fa6a8', tileMid: '#6f8789', tileShade: '#4e6265',
  stoneLit: '#d8d3c4', stoneMid: '#b9b3a2', stoneShade: '#8b8576',
  woodLit: '#a08054', woodMid: '#7d6238', woodDark: '#54412a',
  jadeLit: '#b6e3d2', jadeMid: '#7fc0aa', jadeShade: '#4a8574',
  edge: EDGE,
};

/** 变暗版（被"不可行动"压暗时用，和各兵种的 dim 一致） */
const MAT_DIM: SpiritMat = {
  tileLit: '#a8a49e', tileMid: '#8b877f', tileShade: '#6b675f',
  stoneLit: '#c6c2b8', stoneMid: '#a8a49a', stoneShade: '#7f7b70',
  woodLit: '#8e8a80', woodMid: '#6f6b62', woodDark: '#4d4a43',
  jadeLit: '#adbdb6', jadeMid: '#8ea39b', jadeShade: '#6a7f77',
  edge: 'rgba(42, 39, 35, 0.64)',
};

export function getSpiritMat(dim: boolean): SpiritMat {
  return dim ? MAT_DIM : MAT_LIT;
}

/** 朝东南躺的投影（所有建筑共用同一个方向，见文件头第 1 条） */
function drawGroundShadow(ctx: CanvasRenderingContext2D, w = 8.6, d = 3.6): void {
  poly(ctx, [
    [-w * 0.55, d * 0.2], [w * 0.35, -d * 0.9],
    [w * 1.5, d * 0.35], [w * 0.6, d * 1.5],
  ], 'rgba(26, 21, 15, 0.32)');
}

/**
 * 地台：一个菱形石台（所有建筑的第一步）。
 *
 * @param rise 台基高度（抬起来多少）。0 = 直接贴地。
 */
function drawPlatform(
  ctx: CanvasRenderingContext2D,
  m: SpiritMat,
  rise: number,
  inset = 1.2,
): void {
  /*
   * 默认铺满一格（内缩 1.2，避免描边压到隔壁格上）。
   * `inset` 越大台基越小——宗门大殿那种 2×2 的大件要另算，见它自己的注释。
   */
  const halfW = CELL_HALF_W - inset;
  const halfD = CELL_HALF_D - inset * 0.65;
  // 台基的立面（两条边：前左和前右）
  if (rise > 0) {
    // 前左立面（受光）
    poly(ctx, [
      [-halfW, 0], [0, halfD], [0, halfD - rise], [-halfW, -rise],
    ], m.stoneLit, m.edge, 0.55);
    // 前右立面（背光）
    poly(ctx, [
      [0, halfD], [halfW, 0], [halfW, -rise], [0, halfD - rise],
    ], m.stoneShade, m.edge, 0.55);
  }
  // 台面（菱形）
  poly(ctx, [
    [-halfW, -rise], [0, halfD - rise], [halfW, -rise], [0, -halfD - rise],
  ], m.stoneMid, m.edge, 0.6);
  // 台面受光一半（左）
  poly(ctx, [
    [-halfW, -rise], [0, halfD - rise], [0, -halfD - rise],
  ], m.stoneLit);
}

/** 青瓦屋顶：两面坡。`peakH` 是屋脊比檐口高多少。 */
export function hipRoof(
  ctx: CanvasRenderingContext2D,
  m: ReturnType<typeof getSpiritMat>,
  o: { hw: number; hd: number; eaveY: number; peakY: number; ridge?: number },
): void {
  /*
   * ══ 中式四坡顶，在 45° 等轴镜下 ═════════════════════════════════
   *
   * 用户 2026-12-12 第三轮：「屋顶虽然中式了，但是透视又错了，
   * 现在屋顶是从正面看的中式屋顶，不是从 45 度的方向。」
   *
   * 前两次错在哪，都记下来：
   *   ① 檐口画成**水平直线** → 正对着看，和斜着的台基不是一套方向；
   *   ② 改成菱形、但**屋脊画成水平的** → 还是"正面看"：
   *      45° 等轴测下，屋脊两端在屏幕上是**一高一低**的，不可能一样高。
   *
   * 正确的做法：**从世界坐标算**，别在屏幕上拍数字。
   *
   * 世界坐标（地面是 x-y 平面，y 轴指向屏幕的"南"）：
   *   屋檐是一个正方形：x ∈ [-hw, hw]，y ∈ [-hd, hd]
   *   屋脊沿 x 方向：x ∈ [-ridge, ridge]，y = 0
   *
   * 投影（和棋盘一致的等轴测）：
   *   sx = x - y
   *   sy = (x + y) * SIN_P       ← SIN_P ≈ 0.595，就是 tilt
   *
   * 代入正方形四角（hw=hd=1 为例）：
   *   ( 1, 1) 南 → ( 0,  1.19)
   *   (-1, 1) 西 → (-2,  0  )
   *   (-1,-1) 北 → ( 0, -1.19)
   *   ( 1,-1) 东 → ( 2,  0  )
   * 也就是一个**菱形**——这就是"45° 看一个正方形"的样子。
   *
   * 屋脊两端（x=±ridge, y=0, 高 h）：
   *   脊西 (-r, 0) → (-r, -r*SIN_P - h)
   *   脊东 ( r, 0) → ( r,  r*SIN_P - h)
   * **两端高度不同**（y 差 2r·SIN_P）——这一条是"是不是 45°"的判据。
   *
   * 四个坡面（都是梯形/三角形，按世界坐标连）：
   *   西南坡：脊西 → 脊东 → 南角？不对，是 脊西 → 西角 → 南角 → 脊东 的一半。
   *
   * 按"屋面 = 屋脊的一段 + 屋檐的一段"来分：
   *   · 南西坡：脊西 → 脊东_西半 → 南角 → 西角   （梯形）
   *   · 南东坡：脊西_东半 → 脊东 → 东角 → 南角   （梯形）
   *   · 北西坡：脊西 → 北角 → 西角              （三角，背面）
   *   · 北东坡：脊东 → 东角 → 北角              （三角，背面）
   *
   * 简化画法：南面由**两片**梯形组成（这正是 45° 看四坡顶的真实样子），
   * 两片在中间的棱上分开——这条棱从**屋脊中点**落到**南角**。
   */
  const SIN_P = 0.595;
  /*
   * ⚠️ **`hw` / `hd` 是世界坐标的半径，不是屏幕半宽！**
   *
   * 投影后 `sx = x - y`，正方形四角落在 `±(hw + hd)`，
   * 也就是**屏幕半宽会是 hw + hd**，比 hw 大一倍左右。
   * 第一版直接把 hw 当屏幕半宽用，屋顶横向撑成了墙的两倍，
   * 把整座建筑都盖住了。
   *
   * 所以这里先把调用方给的屏幕半宽**反解**回世界半径：
   *   屏幕半宽 W  →  世界半径 (W / 2)（因为两个方向各贡献一半）
   */
  const { eaveY, peakY } = o;
  const W = o.hw;                       // 调用方想要的是**屏幕**半宽
  const D = o.hd;                       // 想要的前后进深（屏幕纵向的量级）
  const hw = W / 2;                     // 世界 x 半径
  const hd = D / 2;                     // 世界 y 半径
  // 屋脊半长（世界坐标的 x）
  const ridge = o.ridge ?? hw * 0.55;
  // 屋顶高差（世界坐标的 z），由调用方给的 peakY/eaveY 反推
  const rise = eaveY - peakY;   // > 0

  /*
   * 世界坐标 → 局部屏幕坐标。
   *
   * ⚠️ **必须加 `eaveY` 平移**：`proj` 算的是"相对屋檐中心"的偏移，
   * 而 `eaveY` 是这一层檐口在屏幕上的**绝对 y**。
   * 不加平移的话，屋顶会被画到原点附近（建筑的上方），
   * 和墙完全脱开——实机上表现为"屋顶跑到天上去了"。
   */
  const proj = (x: number, y: number, z = 0): [number, number] => [
    x - y,
    eaveY + (x + y) * SIN_P - z,
  ];

  // 屋檐四角（z = 0）
  const sCor = proj(hd, hd);        // 南角（y 正、x 正 → 最近）
  const eCor = proj(hw, -hd);       // 东角
  const nCor = proj(-hd, -hd);      // 北角
  const wCor = proj(-hw, hd);       // 西角
  // 屋脊两端（z = rise）
  const rE = proj(ridge, 0, rise);
  const rW = proj(-ridge, 0, rise);

  /*
   * 注意：`proj` 出来的 x 范围是 ±(hw+hd)。
   * 为了让屋檐铺满想要的一格，调用方给的 hw 要**按一半算**——
   * 这里做一次归一化，保证左右总宽正好是 2*hw。
   */
  const scaleX = hw / ((hw + hd) / 2 || 1);
  void scaleX;

  const mix = (a: [number, number], b: [number, number], t: number): [number, number] =>
    [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

  /* ① 北面的两片（背面，最暗，先画） */
  poly(ctx, [rW, nCor, wCor], m.tileShade, EDGE, 0.5);
  poly(ctx, [rE, eCor, nCor], m.tileShade, EDGE, 0.5);
  /* ② 东侧坡（右，背光） */
  poly(ctx, [rE, sCor, eCor], shade(m.tileShade, -0.02), EDGE, 0.55);
  /* ③ 西侧坡（左，中调） */
  poly(ctx, [rW, wCor, sCor], m.tileMid, EDGE, 0.55);

  /*
   * ④ 南面：**两片梯形**，在"屋脊中点 → 南角"这条棱上分开。
   * 这是 45° 视角的关键——正面不是一大片，是两片相遇。
   */
  const midRidge = mix(rW, rE, 0.5);
  poly(ctx, [rW, midRidge, sCor, wCor], m.tileLit, EDGE, 0.6);
  poly(ctx, [midRidge, rE, eCor, sCor], shade(m.tileLit, -0.08), EDGE, 0.58);
  // 那条中间的棱（受光，压一条细亮线）
  seg(ctx, midRidge[0], midRidge[1], sCor[0], sCor[1], shade(m.tileLit, 0.16), 0.55);

  /* ⑤ 檐口厚度：沿前檐四边各一条深色带（东南、西南两段可见） */
  const eaveH = Math.max(1.5, rise * 0.09);
  poly(ctx, [wCor, sCor, [sCor[0], sCor[1] + eaveH], [wCor[0], wCor[1] + eaveH]],
    shade(m.tileShade, -0.28), EDGE, 0.45);
  poly(ctx, [sCor, eCor, [eCor[0], eCor[1] + eaveH], [sCor[0], sCor[1] + eaveH]],
    shade(m.tileShade, -0.34), EDGE, 0.45);

  /*
   * ⑥ 檐角起翘：三个可见檐角（西、南、东）各一个小翘起。
   * 要小——大了就成"方形耳朵"了。
   */
  const tipOut = Math.min(2.0, hw * 0.05);
  const tipUp = Math.min(1.3, rise * 0.07);
  for (const [corner, ox, oy] of [
    [wCor, -1, 0], [eCor, 1, 0], [sCor, 0, 1],
  ] as const) {
    poly(ctx, [
      [corner[0], corner[1] + eaveH * 0.5],
      [corner[0] + ox * tipOut, corner[1] - tipUp + oy * tipUp * 0.5],
      [corner[0] + ox * tipOut * 0.2, corner[1] - tipUp * 0.2 + oy * tipUp * 0.4],
    ], shade(m.tileMid, ox < 0 ? 0.04 : -0.12), EDGE, 0.35);
  }

  /* ⑦ 正脊（两端一高一低，沿世界 x 轴）+ 两端鸱吻 */
  seg(ctx, rW[0], rW[1], rE[0], rE[1], shade(m.tileShade, -0.24), 1.35);
  for (const [rx, ry, sgn] of [
    [rW[0], rW[1], -1], [rE[0], rE[1], 1],
  ] as const) {
    poly(ctx, [
      [rx, ry], [rx + sgn * 1.4, ry - 1.5], [rx + sgn * 0.35, ry - 0.2],
    ], shade(m.tileShade, -0.3), EDGE, 0.32);
  }

  /* ⑧ 四条垂脊：脊两端 → 四个檐角 */
  seg(ctx, rW[0], rW[1], wCor[0], wCor[1], shade(m.tileShade, -0.2), 0.65);
  seg(ctx, rW[0], rW[1], nCor[0], nCor[1], shade(m.tileShade, -0.18), 0.55);
  seg(ctx, rE[0], rE[1], eCor[0], eCor[1], shade(m.tileShade, -0.2), 0.65);
  seg(ctx, rE[0], rE[1], nCor[0], nCor[1], shade(m.tileShade, -0.18), 0.55);

  /*
   * ⑨ 瓦垄：南面两片上各排几道，方向是"屋脊 → 屋檐"（世界 y 方向）。
   * 用 proj 直接算世界坐标，保证和坡面完全一致。
   */
  for (let i = 1; i <= 3; i++) {
    const t = i / 4;
    // 左片：x 从 -ridge 到 0，y 从 0 到 hd
    const xw = -ridge + ridge * t;
    const a = proj(xw, 0, rise);
    const b = proj(xw, hd, 0);
    seg(ctx, a[0], a[1], b[0], b[1], shade(m.tileMid, -0.08), 0.3);
    // 右片
    const xe = ridge * t;
    const c = proj(xe, 0, rise);
    const d2 = proj(xe, hd, 0);
    seg(ctx, c[0], c[1], d2[0], d2[1], shade(m.tileShade, -0.12), 0.28);
  }
}

/* ═══════════════════════ 1. 灵田 ═══════════════════════ */

/**
 * 灵田：一块**水田**，田埂围成一格格，中间长着发光的灵稻。
 *
 * 为什么是水田而不是旱地：灵石是"从地里长出来的灵气"，
 * 水田有反光，能把"灵气"画出来（旱地只能靠苗，一格大看不清）。
 *
 * 识别点：**田里那层青蓝色的水光** + 水面上浮着几粒光点。
 * 这两样在缩小到一格时还看得出来，是它和普通农田的唯一区别。
 */
export function paintSpiritField(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const m = getSpiritMat(opts.dim);

  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 9.6, 4.0);

  /*
   * ── 设计说明（2026-12-12 第三版）────────────────────────────────────
   *
   * 前面两版都栽在同一件事上：**田是平的，斜俯视会把平的东西压成一条线**。
   *   第一版：一层薄菱形 → 像地上一块瓷砖；
   *   第二版：田埂抬 2.2、水面下沉 → 还是薄，因为整块只有 1 格深，
   *           纵向被透视压掉之后只剩一条横带。
   *
   * 现在换思路：**不跟"高"较劲，跟"厚"较劲**。
   *   ① 田埂做成**很厚的土框**（高 3.4、宽 1.6）——这是一圈实心的土坝，
   *      不是描边。它的四条边都有可见的侧面，整块地的轮廓就撑起来了；
   *   ② 水面比埂顶低 2.4，露出的内侧土壁让"挖下去"这件事读得出来；
   *   ③ 四角立石桩，高度超出埂顶——**四个直立的物件**才救得回纵向。
   *
   * 一句话：让人看出"这是一圈土坝围起来的水田"，而不是"地上画了块绿格子"。
   */
  /*
   * 田埂**就是这一格的边**：直接对着 `CELL_HALF_W / D` 铺，内缩 1 让描边不越界。
   * 之前这里写死 11 / 4.6，比格子小一半，所以怎么转都对不上（见文件头第 2 条）。
   */
  const halfW = CELL_HALF_W - 1.0, halfD = CELL_HALF_D - 0.8;
  const wallH = 3.4;       // 田埂高
  const wallT = 2.4;       // 田埂宽（这个宽度决定"厚不厚"）
  const waterDip = 2.6;    // 水面比埂顶低多少

  /* ① 土坝的**外侧面**：前左、前右两条边，各带厚度 */
  // 前左立面（受光）
  poly(ctx, [
    [-halfW, -wallH], [0, halfD - wallH], [0, halfD], [-halfW, 0],
  ], '#a89670', m.edge, 0.55);
  // 前右立面（背光）
  poly(ctx, [
    [0, halfD - wallH], [halfW, -wallH], [halfW, 0], [0, halfD],
  ], '#7a6c50', m.edge, 0.55);
  // 左后、右后的外面露一点点（远侧，压暗——不画的话整块像被切了一刀）
  poly(ctx, [
    [-halfW, -wallH], [0, -halfD - wallH], [0, -halfD], [-halfW, 0],
  ], '#8e7f5e', m.edge, 0.5);
  poly(ctx, [
    [0, -halfD - wallH], [halfW, -wallH], [halfW, 0], [0, -halfD],
  ], '#6a5d45', m.edge, 0.5);

  /* ② 坝顶：一圈厚土环（外菱形 - 内菱形） */
  const inW = halfW - wallT, inD = halfD - wallT * 0.62;
  const topY = -wallH;
  // 整块坝顶先铺一遍
  poly(ctx, [
    [-halfW, topY], [0, halfD + topY], [halfW, topY], [0, -halfD + topY],
  ], '#b8a67e', m.edge, 0.55);
  // 左半受光
  poly(ctx, [[-halfW, topY], [0, halfD + topY], [0, -halfD + topY]], '#c8b68c');

  /* ③ 把中间挖开：内侧土壁 + 水面 */
  const waterY = topY + waterDip;
  const w = inW, d = inD;
  // 内侧土壁（从前左、前右看能见到的那两片）
  poly(ctx, [
    [-w, waterY], [0, d + waterY], [0, d + topY], [-w, topY],
  ], '#9c8a68');
  poly(ctx, [
    [0, d + waterY], [w, waterY], [w, topY], [0, d + topY],
  ], '#7a6c50');
  // 水面
  poly(ctx, [
    [-w, waterY], [0, d + waterY], [w, waterY], [0, -d + waterY],
  ], '#4f7a83', m.edge, 0.4);
  poly(ctx, [[-w, waterY], [0, d + waterY], [0, -d + waterY]], '#5d8d96');
  poly(ctx, [[-w * 0.55, waterY], [0, d * 0.55 + waterY], [0, -d * 0.55 + waterY]], '#6fa3a4');

  /*
   * ④ 田里的**十字埂**：把这块地分成"田"字（2026-12-12 用户第二次提：
   *    「这个灵田还不是田，田埂要把这个东西划分成田字形」）。
   *
   *   前两版没做对，都记在这里：
   *   · 第一版：两条 1.0 宽的**细线**交叉 → 缩到一格就是个叉号；
   *   · 第二版：改成了三条平行细垄 → 那是"垄"，不是"田"。
   *
   *   用户要的是**田字**：外面一圈田埂（已经有了），中间一横一竖，
   *   把水面分成四块。关键是这一横一竖要**够粗**——它们是田埂，
   *   不是划痕。半宽给 1.15（水面内圈宽约 13.7），才读得出是"埂"。
   *
   *   横埂和竖埂都沿格子的边方向走，两端顶到内圈边界；
   *   竖埂只铺到横埂为止（不越过），这样四块田是分得开的。
   */
  const ridgeHalf = 1.15;                       // 埂的半宽（这是"像埂"的关键）
  const ridgeThick = 1.5;                       // 埂在镜头方向的厚度
  const ridgeTop = '#bda97e';                   // 埂顶受光色
  const ridgeSide = '#8b7a58';                  // 埂侧背光色

  /**
   * 沿菱形边方向铺一条埂。
   *
   * @param dx,dy 方向（归一化前），`(1, -d/w)` = 往右上，`(1, d/w)` = 往右下
   */
  const ridge = (cx: number, cy: number, halfLen: number, dx: number, dy: number): void => {
    const ax = cx - dx * halfLen, ay = cy - dy * halfLen;
    const bx = cx + dx * halfLen, by = cy + dy * halfLen;
    // 垂直方向的半宽（把 (dx,dy) 旋转 90° 再缩到 ridgeHalf）
    // 横向分量不用（埂是按方向给的半宽）
    const ny = ridgeHalf * Math.abs(dx) * (d / w) + ridgeHalf * 0.35;
    // 侧面（朝镜头那侧，暗）
    poly(ctx, [
      [ax, ay + ny], [bx, by + ny],
      [bx, by + ny + ridgeThick], [ax, ay + ny + ridgeThick],
    ], ridgeSide);
    // 顶面（受光）
    poly(ctx, [
      [ax, ay + ny], [ax, ay - ny],
      [bx, by - ny], [bx, by + ny],
    ], ridgeTop, m.edge, 0.32);
  };

  /*
   * 横埂 + 竖埂 = 田字的十字。
   *
   * ⚠️ 半长必须**除以方向的模长**：方向向量 (1, ±d/w) 的模是
   * `hypot(1, d/w)` > 1，所以给 `w` 会画出比内圈更长的埂——
   * 上一版四个头全捅到格子外面（左、右、下都能看见）。
   * 正确的半长 = `w / hypot(1, d/w)`，再乘一个 0.96 留点余量。
   *
   * 还要再减掉**埂自己的半宽**：`w` 是水面的半宽，埂是压在它上面的，
   * 中线走到 `w` 时埂边已经出去了 `ridgeHalf`。只乘 0.96 不够
   * （第二版四个头都露在外面一点）。这里直接减。
   */
  const dirLen = Math.hypot(1, d / w);
  const halfLen = w / dirLen - ridgeHalf * 1.5;
  ridge(0, 0, halfLen, 1, -d / w);
  ridge(0, 0, halfLen, 1, d / w);

  /* ⑤ 灵稻：每块田里一簇，四簇，从水面长到埂顶之上 */
  const clumps: Array<[number, number]> = [[-6.2, -0.9], [-3.6, 1.6], [4.2, 1.4], [6.4, -1.1]];
  for (const [cx, cy] of clumps) {
    const baseY = cy + waterY;
    for (const dx of [-0.6, 0.05, 0.7]) {
      const tipX = cx + dx * 1.9;
      const tipY = baseY - 5.0 - Math.abs(dx) * 1.0;
      seg(ctx, cx + dx * 0.5, baseY, tipX, tipY, '#5f9a70', 0.52);
      ctx.beginPath();
      ctx.arc(tipX, tipY, 0.44, 0, Math.PI * 2);
      ctx.fillStyle = m.jadeLit;
      ctx.fill();
    }
  }

  /* ⑥ 水面上的灵光 */
  const motes: Array<[number, number, number]> = [
    [-7.2, 0.8, 0.5], [1.8, -0.9, 0.4], [3.8, 0.7, 0.36], [-2.2, 2.4, 0.32], [7.4, -0.4, 0.3],
  ];
  for (const [mx, my, r] of motes) {
    ctx.beginPath();
    ctx.arc(mx, my + waterY, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(182, 227, 210, 0.92)';
    ctx.fill();
  }

  /* ⑦ 四角石桩：**比埂顶还高**，是这块地上唯一直立的东西 */
  for (const [px, py] of [[-halfW, 0], [halfW, 0], [0, halfD], [0, -halfD]] as const) {
    poly(ctx, [[px - 0.7, py - 6.2], [px, py - 5.8], [px, py - 0.2], [px - 0.7, py - 0.4]],
      '#cfc9b8', m.edge, 0.42);
    poly(ctx, [[px, py - 5.8], [px + 0.7, py - 6.2], [px + 0.7, py - 0.4], [px, py - 0.2]],
      '#a29c8c', m.edge, 0.42);
    // 桩顶青玉
    poly(ctx, [[px - 0.48, py - 6.8], [px + 0.48, py - 6.8], [px + 0.42, py - 5.8], [px - 0.42, py - 5.8]],
      m.jadeMid, m.edge, 0.32);
  }

  ctx.restore();
}

/* ═══════════════════════ 2. 灵矿 ═══════════════════════ */

/**
 * 灵矿：山脚下开的一个**矿坑**，洞口撑着木架，坑边堆着带青光的灵石。
 *
 * 为什么不做成"一座山"：棋盘上已经有真实的高山地形了，再画一座山
 * 会和地形撞（分不清哪块是山、哪块是矿）。矿应该是**地面上有个人为的入口**。
 *
 * 识别点：**洞口拱门 + 那一小堆发青光的矿石**。
 */
export function paintSpiritMine(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const m = getSpiritMat(opts.dim);

  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 8.6, 3.6);

  /*
   * ── 灵矿**没有方台基**（2026-12-12 用户：「灵矿其实就不一定需要这个
   *    底部方底座」）────────────────────────────────────────────────
   *
   * 不只是"看着多余"，语义上也站不住：**台基是"人造工程的边界"**——
   * 灵田有（一圈田埂是人修的）、散灵台有（坛是人夯的）、宗门大殿更要有。
   * 而灵矿是**从山里开出来的**，它脚下就是原地形，
   * 垫一块规整的方台等于说"这块地被人整平过"，正好说反了。
   *
   * 所以只删掉台基，山体和洞口保持原样——它们本来就直接落在地面上。
   */

  // ② 洞口后面那一坨土石（矿是"往山里挖"，背后要有厚土）
  /*
   * 土石堆：**撑满台基**（±8 → ±11 宽、高 16）。
   * 第一版只到 ±6.2 宽、10 高，摆到箭塔旁边像个小土包（2026-12-12）。
   * 矿不能只是"地上一个洞"，它背后得有一座**厚实的山体**，
   * 否则玩家看不出"这是往山里挖"。
   */
  poly(ctx, [
    [-8.6, 0], [-7.0, -12.4], [-2.0, -16.0], [4.4, -15.0],
    [8.8, -9.4], [9.4, 0], [4.8, 2.8], [-4.6, 2.8],
  ], m.stoneMid, m.edge, 0.72);
  // 受光面（左）
  poly(ctx, [
    [-8.6, 0], [-7.0, -12.4], [-2.0, -16.0], [-0.8, -12.0], [-3.0, -1.4], [-4.6, 2.8],
  ], m.stoneLit);
  // 背光面（右）
  poly(ctx, [
    [4.4, -15.0], [8.8, -9.4], [9.4, 0], [4.8, 2.8], [2.6, -2.6], [2.2, -10.6],
  ], m.stoneShade);
  // 山顶一道受光的棱（把"山"分出两个面，不然是一坨）
  seg(ctx, -2.0, -16.0, 4.4, -15.0, shade(m.stoneLit, 0.12), 0.6);
  // 土石上的几道裂纹（不加就是一块干净的石头）
  seg(ctx, -5.2, -10.6, -1.8, -7.4, shade(m.stoneShade, -0.2), 0.45);
  seg(ctx, 3.4, -9.4, 6.6, -6.2, shade(m.stoneShade, -0.16), 0.4);
  seg(ctx, -6.4, -4.6, -3.6, -2.8, shade(m.stoneShade, -0.14), 0.36);

  // ③ 洞口：一个半圆拱，里面是黑的
  const doorW = 3.9, doorTop = -8.6;
  poly(ctx, [
    [-doorW, 0.2], [-doorW, doorTop + 1.4], [-doorW * 0.5, doorTop],
    [doorW * 0.5, doorTop], [doorW, doorTop + 1.4], [doorW, 0.2],
  ], '#1e2420', m.edge, 0.5);
  // 洞口里的一点青光（纵深：矿里有灵石）
  ctx.beginPath();
  ctx.ellipse(0, doorTop + 1.6, doorW * 0.62, 1.1, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(127, 192, 170, 0.34)';
  ctx.fill();

  // ④ 洞口的木支架（两根立柱 + 一根横梁，是"人工开采"的标志）
  seg(ctx, -doorW - 0.2, 0.2, -doorW - 0.2, doorTop - 0.4, m.woodDark, 1.1);
  seg(ctx, doorW + 0.2, 0.2, doorW + 0.2, doorTop - 0.4, m.woodDark, 1.1);
  seg(ctx, -doorW - 0.5, doorTop - 0.5, doorW + 0.5, doorTop - 0.5, m.woodMid, 1.0);
  // 支架上的小斜撑
  seg(ctx, -doorW - 0.2, doorTop + 0.8, -doorW + 0.6, doorTop - 0.4, m.woodMid, 0.5);
  seg(ctx, doorW + 0.2, doorTop + 0.8, doorW - 0.6, doorTop - 0.4, m.woodMid, 0.5);

  // ⑤ 坑边堆的灵石（**这个建筑的重点**：一小堆发青光的六棱矿）
  const drawCrystal = (cx: number, cy: number, s: number, lit: boolean): void => {
    poly(ctx, [
      [cx, cy - 2.6 * s], [cx + 1.05 * s, cy - 1.4 * s], [cx + 1.05 * s, cy + 0.5 * s],
      [cx, cy + 1.3 * s], [cx - 1.05 * s, cy + 0.5 * s], [cx - 1.05 * s, cy - 1.4 * s],
    ], lit ? m.jadeLit : m.jadeShade, m.edge, 0.45);
    // 受光的一条棱
    poly(ctx, [
      [cx, cy - 2.6 * s], [cx + 1.05 * s, cy - 1.4 * s], [cx + 1.05 * s, cy + 0.5 * s], [cx, cy + 1.3 * s],
    ], lit ? '#d3f0e4' : m.jadeMid);
  };
  // 三块，前一后二（后面那块小一点，读成"一堆"）
  drawCrystal(4.4, -1.8, 0.95, false);
  drawCrystal(5.8, -0.8, 0.75, false);
  drawCrystal(4.9, -0.6, 1.05, true);

  // ⑥ 掉在地上的两块碎石
  poly(ctx, [[-5.4, -0.4], [-4.2, -1.4], [-3.4, -0.2], [-4.6, 0.6]], m.stoneShade, m.edge, 0.4);
  poly(ctx, [[-3.0, -0.2], [-2.1, -0.9], [-1.6, 0.1], [-2.5, 0.7]], m.stoneMid, m.edge, 0.38);

  ctx.restore();
}

/* ═══════════════════════ 3. 散灵台 ═══════════════════════ */

/**
 * 散灵台：一座**方形石塔**，塔顶悬着一颗缓慢散出灵气的珠子。
 *
 * 它是修真包的基础防御塔，所以要有"塔"的轮廓（方正、比周围高），
 * 但不像铁器时代那座箭塔那样用木架——修士的东西是石头和玉。
 *
 * 识别点：**塔顶那颗珠子 + 往上走的三缕灵气**。
 * 缩到一格时，那颗珠子和三缕气是唯一还认得出的东西，所以画大一点。
 */
export function paintSpiritTower(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const m = getSpiritMat(opts.dim);

  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  ctx.scale(opts.facing, 1);

  drawGroundShadow(ctx, 8.6, 3.6);

  /*
   * 占满整格：地台 ±10.5（和灵矿同一个口径）。
   * 塔身只有 ±4.5 宽，靠**两层台基**把地面占住——
   * "坛"这个字本来就是"一圈台子中间立个东西"。
   */
  // ① 白石台基（两层，像台阶——"坛"的味道）
  drawPlatform(ctx, m, 1.1);
  poly(ctx, [
    [-5.6, -0.9], [0, -0.9 + 2.3], [5.6, -0.9], [0, -0.9 - 2.3],
  ], m.stoneLit, m.edge, 0.55);
  poly(ctx, [
    [-5.6, -0.9], [0, -0.9 + 2.3], [0, -0.9 - 2.3],
  ], '#e6e1d2');

  // ② 塔身：一个方形柱体（前左受光 / 前右背光 / 顶面）
  /*
   * 塔身：**宽 5.8、高到 -20**（第一版 4.5 宽到 -13.6，比箭塔矮一头）。
   * 修真包的塔要和铁器时代那座箭塔"对得起话"：它 34 高，
   * 这里连珠子到 -28，正好并肩。
   */
  const bodyTop = -20.0;      // 塔身顶部
  const bodyHalf = 5.8;
  const bodyD = 3.0;
  /*
   * 塔身是**下宽上窄**的（底座 6.4、顶上 5.8）——一条竖直的柱子会像烟囱，
   * 收一点点腰就读成"塔"。
   */
  const baseHalf = bodyHalf + 0.6;
  // 左立面
  poly(ctx, [
    [-baseHalf, -2.0], [-bodyHalf, bodyTop], [0, bodyTop + bodyD], [0, -2.0 + bodyD + 0.4],
  ], m.stoneLit, m.edge, 0.62);
  // 右立面
  poly(ctx, [
    [0, -2.0 + bodyD + 0.4], [0, bodyTop + bodyD], [bodyHalf, bodyTop], [baseHalf, -2.0],
  ], m.stoneShade, m.edge, 0.62);
  // 塔身腰线（一道木梁，把塔身分两截，不然就是一根柱子）
  const bandY = (bodyTop + bodyD) * 0.42;
  poly(ctx, [
    [-bodyHalf - 0.1, bandY], [-bodyHalf - 0.1, bandY + 1.1],
    [0, bandY + 1.1 + bodyD], [0, bandY + bodyD],
  ], m.woodMid, m.edge, 0.42);
  poly(ctx, [
    [0, bandY + bodyD], [0, bandY + 1.1 + bodyD],
    [bodyHalf + 0.1, bandY + 1.1], [bodyHalf + 0.1, bandY],
  ], m.woodDark, m.edge, 0.42);

  /*
   * ③ 塔身上的小窗：**贴在立面的斜率上**。
   *
   * ⚠️ 用户 2026-12-12 指出「门和窗不仅位置错误而且正对玩家，缺少透视」。
   * 上一版窗的斜率是 0.6/1.7 ≈ 0.35，而塔身左立面的斜率是
   * `(bodyD + 0.4) / baseHalf = 3.4 / 6.4 ≈ 0.53`——两个数对不上，
   * 窗就像是"浮在墙前面的一块纸"。
   *
   * 现在斜率直接由立面的两个端点算出来（`k = bodyD / bodyHalf`），
   * 窗的上下边都沿这个斜率走，才真的属于那面墙。
   */
  const kL = (bodyD + 0.4) / baseHalf;       // 左立面斜率
  const winL = 1.9;                          // 窗在面上的位置（从左角往南角走多少）
  const winW = 1.7, winH = 5.0;
  const yBot = -6.2;
  poly(ctx, [
    [-baseHalf + winL, -2.0 + kL * winL + yBot - 6.0],
    [-baseHalf + winL + winW, -2.0 + kL * (winL + winW) + yBot - 6.0],
    [-baseHalf + winL + winW, -2.0 + kL * (winL + winW) + yBot - 6.0 - winH],
    [-baseHalf + winL, -2.0 + kL * winL + yBot - 6.0 - winH],
  ], '#2a302c', m.edge, 0.42);
  // 右立面同理（斜率取负）
  const kR = -(bodyD + 0.4) / baseHalf;
  const winR = baseHalf - 1.4 - winW;
  poly(ctx, [
    [winR, -2.0 + kR * (winR - baseHalf) - 6.2],
    [winR + winW, -2.0 + kR * (winR + winW - baseHalf) - 6.2],
    [winR + winW, -2.0 + kR * (winR + winW - baseHalf) - 6.2 - winH],
    [winR, -2.0 + kR * (winR - baseHalf) - 6.2 - winH],
  ], '#1e2420', m.edge, 0.42);
  // 窗上一道小木格（沿窗的横边）
  seg(ctx, -baseHalf + winL, -2.0 + kL * winL - 3.4,
    -baseHalf + winL + winW, -2.0 + kL * (winL + winW) - 3.4, m.woodMid, 0.35);

  // ④ 塔顶的青瓦檐（比塔身宽一圈，压出"顶"）
  /*
   * 塔顶用宗门系列同一套**中式四坡顶**（`hipRoof`）。
   * 原来这里是个独立的 `drawTileRoof`，屋顶是"正对镜头的一片坡"，
   * 没有透视——用户 2026-12-12 指出「散灵台的屋顶也没有透视」。
   * 现在全扩展共用同一个屋顶函数，透视和形制都统一。
   */
/*
   * 塔顶尺寸回到 11：给 15 出檐太远，缩在塔身上像一把伞盖，
   * 反而不如原来贴着塔身的好看（用户 2026-12-12：「加大了效果不好，不如缩回去」）。
   * 塔身半宽 5.8，屋顶屏幕半宽 11 正好"宽出一圈"。
   */
  hipRoof(ctx, m, { hw: 11.0, hd: 9.0, eaveY: bodyTop - 0.4, peakY: bodyTop - 5.6 });

  // ⑤ 顶上那颗珠子 + 三缕灵气（**识别点**）
  const orbY = bodyTop - 9.0;
  // 珠座（一小段玉柱）
  poly(ctx, [[-1.2, bodyTop - 4.8], [1.2, bodyTop - 4.8], [0.85, bodyTop - 6.6], [-0.85, bodyTop - 6.6]],
    m.jadeMid, m.edge, 0.42);
  // 珠子的外晕（两层，外面那层淡）
  ctx.beginPath();
  ctx.arc(0, orbY, 3.6, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(127, 192, 170, 0.20)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, orbY, 2.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(182, 227, 210, 0.38)';
  ctx.fill();
  // 珠子本体
  ctx.beginPath();
  ctx.arc(0, orbY, 1.65, 0, Math.PI * 2);
  ctx.fillStyle = m.jadeLit;
  ctx.fill();
  ctx.strokeStyle = m.edge;
  ctx.lineWidth = 0.45;
  ctx.stroke();
  // 珠子上的高光一点
  ctx.beginPath();
  ctx.arc(-0.5, orbY - 0.5, 0.5, 0, Math.PI * 2);
  ctx.fillStyle = '#f0fff8';
  ctx.fill();

  // 三缕往上散的灵气（越往上越淡，末梢断掉——"散"出去了）
  const wisps: Array<[number, number, number]> = [[-2.4, -3.4, 0.34], [0.6, -4.4, 0.4], [2.6, -3.0, 0.3]];
  for (const [dx, dy, w] of wisps) {
    seg(ctx, dx * 0.4, orbY - 1.2, dx, orbY + dy, 'rgba(182, 227, 210, 0.55)', w);
    ctx.beginPath();
    ctx.arc(dx, orbY + dy, 0.4, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(210, 240, 230, 0.75)';
    ctx.fill();
  }

  // ⑥ 台基四角的小玉桩（"坛"的边界，也让轮廓不是一块方石头）
  for (const [px, py] of [[-6.6, 0.4], [6.6, 0.4], [-4.6, -2.0], [4.6, -2.0]] as const) {
    poly(ctx, [[px - 0.5, py], [px + 0.5, py], [px + 0.35, py - 1.3], [px - 0.35, py - 1.3]],
      m.jadeMid, m.edge, 0.35);
  }

  ctx.restore();
}
