/**
 * 修真扩展的**宗门系列**建筑：宗门大殿（2×2）、藏经阁、静心阁、炼丹炉、灵泉。
 *
 * ── 和 `buildings.ts` 什么关系 ──────────────────────────────────────
 * `buildings.ts` 装的是"地块设施"（灵田/灵矿/散灵台）——它们是**功能性的**：
 * 一个平的水田、一个土包、一座塔，各自独立。
 *
 * 这里装的是**宗门的一整套房子**：大殿、藏经楼、静室、丹房、泉眼。
 * 它们共用一套建筑语言（青瓦顶 + 白石台基 + 木构），
 * 差别只在体量和屋顶形制——**一看就是同一个门派盖的**。
 *
 * ── 三条硬规定（和 `buildings.ts` 完全一致，别自己发明）───────────────
 * 1. 先投影 → 再台基 → 最后主体
 * 2. 台基必须铺满自己占的那块菱形。1×1 = `CELL_HALF_W/D`；
 *    **2×2 单独一套**：实测半宽 38.0 / 半高 25.2（见 `CELL2_HALF_W`）。
 * 3. 左半受光、右半背光，分界线是**斜线**
 *
 * ── 屋顶形制（宗门系列的辨识点）─────────────────────────────────────
 *   大殿  ：重檐（两层屋檐）+ 正脊 + 垂脊，最高最大
 *   藏经阁：两层楼，腰檐一道
 *   静心阁：单层小方亭，四坡顶
 *   炼丹炉：不是房子，是一座**炉鼎**（圆腹 + 三足 + 炉盖）
 *   灵泉：不是房子，是一口**泉眼**（石圈 + 水面 + 溢流）
 */
import type { AngledUnitPaintOpts } from '../angled-units.ts';
import { poly, seg, shade } from './parts.ts';
import { getSpiritMat, SPIRIT_EDGE, CELL_HALF_W, CELL_HALF_D } from './buildings.ts';

const EDGE = SPIRIT_EDGE;

/**
 * **2×2 的菱形**（实测）。
 *
 * 渲染层不会因为 `footprint: 2` 自动放大模型，它只把锚点挪到四格中心
 * （`angled-board.ts`：`center = footprint / 2`）。画多大完全由画笔决定。
 * 所以 2×2 要自己用这一套数：
 *
 *   1×1 = 半宽 18.74 / 半高 12.26
 *   2×2 = 半宽 38.00 / 半高 25.22   （≈ 1×1 的 2.03 倍）
 */
export const CELL2_HALF_W = 38.0;
export const CELL2_HALF_D = 25.2;

/* ─────────────────────────── 公用零件 ─────────────────────────── */

/**
 * 在局部坐标里画一座**等轴测方箱**（建筑的主体）。
 *
 * 为什么要有这个：宗门系列 5 个建筑里 4 个是"方的房子"，
 * 每个都手写十几个 poly 会各画各的比例。这里统一：
 * 给底面半宽/半深和高度，出来的框子就一定是同一个透视。
 *
 * @param hw 底面半宽（沿 x）
 * @param hd 底面半深（沿 y，通常是 hw * 0.65 左右才是等轴测）
 * @param h  从地面往上多高（负数）
 * @param y0 底面所在的 y（默认 0 = 地面）
 */
function isometricBox(
  ctx: CanvasRenderingContext2D,
  m: ReturnType<typeof getSpiritMat>,
  o: { hw: number; hd: number; h: number; y0?: number; lit?: string; mid?: string; shade?: string },
): void {
  const y0 = o.y0 ?? 0;
  const lit = o.lit ?? m.stoneLit;
  const mid = o.mid ?? m.stoneMid;
  const sh = o.shade ?? m.stoneShade;
  // 底面四角（菱形）
  const s = [0, y0 + o.hd] as const;
  const wPt = [-o.hw, y0] as const;
  const nPt = [0, y0 - o.hd] as const;
  const ePt = [o.hw, y0] as const;
  void nPt;
  // 左立面（西南面，受光）
  poly(ctx, [
    [wPt[0], wPt[1]], [s[0], s[1]],
    [s[0], s[1] + o.h], [wPt[0], wPt[1] + o.h],
  ], lit, EDGE, 0.6);
  // 右立面（东南面，背光）
  poly(ctx, [
    [s[0], s[1]], [ePt[0], ePt[1]],
    [ePt[0], ePt[1] + o.h], [s[0], s[1] + o.h],
  ], sh, EDGE, 0.6);
  // 顶面
  poly(ctx, [
    [wPt[0], wPt[1] + o.h], [s[0], s[1] + o.h],
    [ePt[0], ePt[1] + o.h], [0, y0 - o.hd + o.h],
  ], mid, EDGE, 0.58);
  // 顶面受光的一半（左）
  poly(ctx, [
    [wPt[0], wPt[1] + o.h], [s[0], s[1] + o.h], [0, y0 - o.hd + o.h],
  ], shade(mid, 0.1));
}

/**
 * 青瓦顶：四面坡（四坡顶 / 庑殿顶）。
 *
 * 宗门系列的屋顶形制靠**檐口层数**区分：一层 = 单檐，两层 = 重檐。
 * 每层都画四面坡，坡面分受光/背光。
 *
 * @param hw,hd   檐口半宽/半深
 * @param eaveY   檐口高度（负数，越小越高）
 * @param peakY   屋脊高度
 */
function hipRoof(
  ctx: CanvasRenderingContext2D,
  m: ReturnType<typeof getSpiritMat>,
  o: { hw: number; hd: number; eaveY: number; peakY: number; ridge?: number },
): void {
  const { hw, hd, eaveY, peakY } = o;
  const ridgeHalf = o.ridge ?? hw * 0.34;   // 正脊的长度（两坡的交界线）
  // 后坡（远侧，被前坡压住一半，只画上沿）
  poly(ctx, [
    [-ridgeHalf, peakY], [-hw, eaveY - hd * 0.22],
    [0, eaveY - hd], [hw, eaveY - hd * 0.22], [ridgeHalf, peakY],
  ], m.tileShade, EDGE, 0.58);
  // 前左坡（受光）
  poly(ctx, [
    [-ridgeHalf, peakY], [-hw, eaveY - hd * 0.22],
    [-hw, eaveY + hd * 0.1], [0, eaveY + hd * 0.42], [ridgeHalf, peakY],
  ], m.tileLit, EDGE, 0.6);
  /*
   * 前右坡（背光）：**把前左坡整个镜像过来**。
   *
   * 前一版是手写四个右坡顶点，结果右半边塌下去——手算 x 的符号时漏了
   * 前缘中点那一段。既然左坡的形状是对的，右坡就没必要再算一遍：
   * 换成镜像，两边一定对称（屋顶这种东西，对称比"手画得准"更可靠）。
   */
  poly(ctx, [
    [ridgeHalf, peakY], [hw, eaveY - hd * 0.22],
    [hw, eaveY + hd * 0.1], [0, eaveY + hd * 0.42], [-ridgeHalf, peakY],
  ], m.tileShade, EDGE, 0.6);

  // 正脊（一条压顶的深色梁）
  seg(ctx, -ridgeHalf, peakY, ridgeHalf, peakY, shade(m.tileShade, -0.2), 1.1);
  // 垂脊：从正脊两端下到檐角（四坡顶的骨骼，没有它就是一块塑料布）
  seg(ctx, -ridgeHalf, peakY, -hw, eaveY - hd * 0.22, shade(m.tileShade, -0.16), 0.7);
  seg(ctx, ridgeHalf, peakY, hw, eaveY - hd * 0.22, shade(m.tileShade, -0.16), 0.7);
  seg(ctx, -ridgeHalf, peakY, -hw, eaveY + hd * 0.1, shade(m.tileShade, -0.12), 0.6);
  seg(ctx, ridgeHalf, peakY, hw, eaveY + hd * 0.1, shade(m.tileShade, -0.12), 0.6);
  // 瓦垄（前坡上几道竖线）
  for (let i = 1; i <= 3; i++) {
    const t = i / 4;
    seg(ctx, -ridgeHalf * (1 - t) - hw * t * 0.92, peakY + (eaveY - peakY) * t + hd * 0.12 * t,
      -ridgeHalf * (1 - t) - hw * t * 0.92, peakY + (eaveY - peakY) * t + hd * 0.36 * t,
      shade(m.tileMid, -0.06), 0.3);
    seg(ctx, ridgeHalf * (1 - t) + hw * t * 0.92, peakY + (eaveY - peakY) * t + hd * 0.12 * t,
      ridgeHalf * (1 - t) + hw * t * 0.92, peakY + (eaveY - peakY) * t + hd * 0.34 * t,
      shade(m.tileShade, -0.12), 0.3);
  }
}

/** 台基：铺满自己占的那块菱形（`halfW/halfD` 由调用方给 1×1 还是 2×2） */
function platform(
  ctx: CanvasRenderingContext2D,
  m: ReturnType<typeof getSpiritMat>,
  o: { halfW: number; halfD: number; rise: number; inset?: number },
): void {
  const inset = o.inset ?? 1.2;
  const hw = o.halfW - inset;
  const hd = o.halfD - inset * 0.65;
  const r = o.rise;
  // 前左立面（受光）
  poly(ctx, [[-hw, 0], [0, hd], [0, hd - r], [-hw, -r]], m.stoneLit, EDGE, 0.55);
  // 前右立面（背光）
  poly(ctx, [[0, hd], [hw, 0], [hw, -r], [0, hd - r]], m.stoneShade, EDGE, 0.55);
  // 台面
  poly(ctx, [[-hw, -r], [0, hd - r], [hw, -r], [0, -hd - r]], m.stoneMid, EDGE, 0.6);
  poly(ctx, [[-hw, -r], [0, hd - r], [0, -hd - r]], m.stoneLit);
  // 台面前沿一道压边（踏跺的位置，读成"有台阶")
  seg(ctx, -hw * 0.95, -r + hd * 0.08, 0, hd - r - 0.4, shade(m.stoneShade, -0.14), 0.45);
  seg(ctx, 0, hd - r - 0.4, hw * 0.95, -r + hd * 0.08, shade(m.stoneShade, -0.18), 0.45);
}

/** 门：一扇拱门（在立面上挖一个暗色的开口） */
function door(
  ctx: CanvasRenderingContext2D,
  o: { cx: number; baseY: number; w: number; h: number; dark?: string },
): void {
  const { cx, baseY, w, h } = o;
  poly(ctx, [
    [cx - w, baseY], [cx - w, baseY - h * 0.66],
    [cx - w * 0.5, baseY - h], [cx + w * 0.5, baseY - h],
    [cx + w, baseY - h * 0.66], [cx + w, baseY],
  ], o.dark ?? '#2b2f2a', EDGE, 0.45);
}

/* ═══════════════════════ 1. 宗门大殿（2×2）═══════════════════════ */

/**
 * 宗门大殿：一座**重檐大殿**——这是整条线的视觉地标。
 *
 * 形制（为什么这么定）：
 *   · **重檐**（上下两层屋檐）是中国古建筑里最高一档的屋顶，
 *     宗门大殿就是一个门派的主殿，撑不住重檐就不像"大殿"。
 *   · 台基要**高**（三层台阶）——"殿"和"屋"的区别一半在台基上。
 *   · 正面五开间（柱列），中间开间是门。侧面开小窗。
 *   · 顶上一颗珠子（和散灵台呼应），让它在棋盘上"发光"。
 *
 * 它占 2×2，所以台基用 `CELL2_HALF_W/D`（38 / 25.2），
 * 主体撑到约 ±26 宽——**铺满四格、但四角不越界**。
 */
export function paintSectHall(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const m = getSpiritMat(opts.dim);

  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  // 建筑不镜像：朝左朝右时门还是朝南（正面始终朝镜头）
  // （只有人物需要 facing，因为人物有朝向）

  // 落地投影（2×2 的，往东南躺）
  poly(ctx, [
    [-26, 2.0], [8, -12.0], [52, 2.0], [18, 16.0],
  ], 'rgba(26, 21, 15, 0.30)');

  /* ① 台基：两层（下层大、上层小），每层都带立面 */
  platform(ctx, m, { halfW: CELL2_HALF_W, halfD: CELL2_HALF_D, rise: 1.4 });
  // 第二层台基（往上再收一圈）
  const p2w = CELL2_HALF_W - 5.0, p2d = CELL2_HALF_D - 3.2;
  const p2r = 2.6;
  poly(ctx, [[-p2w, -1.4], [0, p2d - 1.4], [0, p2d - p2r], [-p2w, -p2r]], m.stoneLit, EDGE, 0.5);
  poly(ctx, [[0, p2d - 1.4], [p2w, -1.4], [p2w, -p2r], [0, p2d - p2r]], m.stoneShade, EDGE, 0.5);
  poly(ctx, [[-p2w, -p2r], [0, p2d - p2r], [p2w, -p2r], [0, -p2d - p2r]], m.stoneMid, EDGE, 0.55);
  poly(ctx, [[-p2w, -p2r], [0, p2d - p2r], [0, -p2d - p2r]], m.stoneLit);
  // 台阶（正面三段，下到地面）
  for (let i = 0; i < 3; i++) {
    const sw = 9 - i * 1.4;
    const sy = p2d - p2r + i * 0.85;
    poly(ctx, [[-sw, sy], [0, sy + 2.6], [sw, sy], [0, sy - 0.6]],
      i % 2 ? m.stoneMid : m.stoneLit, EDGE, 0.4);
  }

  /* ② 殿身：一个方的柱子（墙面），五开间 */
  /*
   * ── 比例（重檐的关键在"两檐之间要留够"）──────────────────────────
   * 第一版 `bodyH = -18`、上檐只比下檐高 6.5，结果两顶帽子贴在一起，
   * 像"一个人戴了两顶帽"。重檐之所以好看，是因为**中间那截墙（平坐）
   * 露得出来**。现在：殿身到 -22、下檐脊到 -27、上层再上到 -40 左右。
   */
  const bodyH = -22.0;                 // 墙顶
  const bw = 24.0, bd = 15.6;          // 身宽/身深
  const wallBase = p2r;                // 从第二层台面起
  isometricBox(ctx, m, {
    hw: bw, hd: bd, h: bodyH - wallBase, y0: wallBase,
    lit: '#c9c3b2', mid: '#b3ad9c', shade: '#a0998a',
  });
  // 左立面受光的渐变块（贴墙的那片亮）
  poly(ctx, [
    [-bw, wallBase], [-bw * 0.4, bd * 0.62 + wallBase],
    [-bw * 0.4, bd * 0.62 + bodyH], [-bw, bodyH],
  ], '#d6d0be');

  // 五开间的柱列：正面（沿左立面那条边）五根，柱头到墙顶
  for (let i = 0; i <= 5; i++) {
    const t = i / 5;
    const x = -bw + bw * 2 * t * 0.5;
    const yTop = bd * (1 - t) * 0.5 + bodyH;
    const yBot = bd * (1 - t) * 0.5 + wallBase;
    if (i === 0 || i === 5) continue;   // 两端靠墙，不用柱
    seg(ctx, x, yBot, x, yTop, i <= 2 ? m.woodMid : m.woodDark, 0.85);
  }
  // 正面右半边的柱（背光面）
  for (let i = 1; i < 5; i++) {
    const t = i / 5;
    const x = bw * t;
    const yTop = bd * (1 - t) * 0.5 + bodyH;
    const yBot = bd * (1 - t) * 0.5 + wallBase;
    seg(ctx, x, yBot, x, yTop, m.woodDark, 0.8);
  }
  // 额枋（柱头之间那道横梁，一左一右）
  seg(ctx, -bw, bodyH + bd * 0.5, 0, bodyH + bd, m.woodMid, 1.5);
  seg(ctx, 0, bodyH + bd, bw, bodyH + bd * 0.5, m.woodDark, 1.5);

  // 正门（开在左立面中间偏右——镜头能看到的位置）
  door(ctx, { cx: -bw * 0.42, baseY: bd * 0.72 + wallBase, w: 4.6, h: 11.0 });
  // 门两侧的窗（各一格暗窗）
  for (const [wx, wy] of [[-bw * 0.85, bd * 0.9], [-bw * 0.06, bd * 0.52]] as const) {
    poly(ctx, [
      [wx - 2.4, wy + wallBase], [wx + 2.4, wy + wallBase],
      [wx + 2.4, wy + wallBase - 5.0], [wx - 2.4, wy + wallBase - 5.0],
    ], '#3a3f38', EDGE, 0.4);
    seg(ctx, wx, wy + wallBase, wx, wy + wallBase - 5.0, m.woodMid, 0.35);
  }
  // 右立面一扇侧门（暗一点）
  door(ctx, { cx: bw * 0.5, baseY: bd * 0.3 + wallBase, w: 3.2, h: 8.0, dark: '#1f231f' });

  /* ③ 下檐（重檐的第一层）：比殿身宽一圈 */
  /*
   * 下檐要**比上檐明显宽一圈**（bw+6.5 vs 上层 uw+4.2），
   * 这样重檐才有"大屋顶压着小屋顶"的层次。
   * 第一版两层只差 1，远看是一条檐。
   */
  hipRoof(ctx, m, { hw: bw + 6.5, hd: bd + 4.6, eaveY: bodyH + 1.2, peakY: bodyH - 5.0, ridge: 9 });

  /* ④ 上层殿身（重檐中间那一截，比下檐窄） */
  /*
   * 上层殿身（重檐的"平坐"）：从下檐脊往上再起一截，**高 8**。
   * 这一截露出来，重檐才读得出来；太矮就是两顶帽子叠在一起。
   */
  const upBase = bodyH - 5.0;          // 从下檐脊起
  const upH = upBase - 8.0;            // 上层墙顶
  const uw = 19.5, ud = 12.6;
  isometricBox(ctx, m, {
    hw: uw, hd: ud, h: upH - upBase, y0: upBase,
    lit: '#c1bbaa', mid: '#aba594', shade: '#98917f',
  });
  // 平坐的栏杆（一圈细木栏，重檐建筑都有的那一层）
  seg(ctx, -uw, upBase + ud * 0.5, 0, upBase + ud, m.woodMid, 0.7);
  seg(ctx, 0, upBase + ud, uw, upBase + ud * 0.5, m.woodDark, 0.7);
  for (let i = 1; i < 6; i++) {
    const t = i / 6;
    const x = -uw + uw * t;
    const y = upBase + ud * (1 - t) * 0.5;
    seg(ctx, x, y, x, y - 1.6, m.woodMid, 0.4);
  }
  // 上层的一排小窗（斗拱的暗示）
  for (let i = -2; i <= 2; i++) {
    if (i === 0) continue;
    const x = i * 3.4;
    seg(ctx, x, upH + 1.2, x, upH - 3.4, shade(m.woodMid, -0.1), 0.6);
  }

  /* ⑤ 上檐（第二层，也就是最高那层） */
  hipRoof(ctx, m, { hw: uw + 4.2, hd: ud + 3.4, eaveY: upH + 0.6, peakY: upH - 11.0, ridge: 7.5 });

  /* ⑥ 屋脊上的宝珠（呼应散灵台，也是它在棋盘上的"光"） */
  const orbY = upH - 12.6;
  ctx.beginPath();
  ctx.arc(0, orbY, 2.6, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(127, 192, 170, 0.22)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, orbY, 1.6, 0, Math.PI * 2);
  ctx.fillStyle = m.jadeLit;
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.45;
  ctx.stroke();
  // 宝珠下的小座
  poly(ctx, [[-1.1, orbY + 1.5], [1.1, orbY + 1.5], [0.8, orbY + 3.2], [-0.8, orbY + 3.2]],
    m.jadeMid, EDGE, 0.35);

  /* ⑦ 台基角落两座石灯（"宗门"的仪门感） */
  for (const [lx, ly] of [[-CELL2_HALF_W * 0.72, CELL2_HALF_D * 0.5], [CELL2_HALF_W * 0.72, CELL2_HALF_D * 0.5]] as const) {
    poly(ctx, [[lx - 1.2, ly], [lx, ly - 0.6], [lx + 1.2, ly], [lx, ly + 0.6]], m.stoneMid, EDGE, 0.4);
    seg(ctx, lx, ly, lx, ly - 4.0, m.stoneLit, 0.9);
    poly(ctx, [[lx - 1.0, ly - 4.0], [lx, ly - 4.6], [lx + 1.0, ly - 4.0], [lx, ly - 3.4]],
      m.jadeMid, EDGE, 0.35);
  }

  ctx.restore();
}

/* ═══════════════════════ 2. 藏经阁（1×1，两层楼）═══════════════════════ */

/**
 * 藏经阁：一座**两层的小楼**，二层比一层收一点，腰上有一道檐。
 *
 * 它和大殿的差别在形制：大殿是"重檐"（两层屋顶叠在一个殿身上），
 * 藏经阁是"**腰檐**"（一个屋顶 + 中间一道遮雨的檐）。
 * 这样一眼能分出主次——大宗门的主殿只有一个。
 *
 * 识别点：**书**。二楼开一扇大窗，窗里透出一点光（藏书阁的灯）。
 */
export function paintScripturePavilion(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const m = getSpiritMat(opts.dim);

  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  // 建筑不镜像：正面始终朝镜头

  poly(ctx, [[-12, 1.0], [3, -6.0], [22, 1.0], [7, 8.0]], 'rgba(26, 21, 15, 0.30)');

  /* ① 台基 */
  platform(ctx, m, { halfW: CELL_HALF_W, halfD: CELL_HALF_D, rise: 1.6 });

  /* ② 一层：方身 + 正面门与两扇窗 */
  const h1Top = -11.0;          // 一层墙顶
  const w1 = 10.4, d1 = 6.8;
  isometricBox(ctx, m, {
    hw: w1, hd: d1, h: h1Top, y0: -1.6,
    lit: '#ccc6b5', mid: '#b5af9e', shade: '#a29b8a',
  });
  // 正门
  door(ctx, { cx: -3.0, baseY: d1 * 0.55 - 1.6, w: 2.6, h: 6.2 });
  // 两侧小窗（一左一右）
  for (const wx of [-7.4, 1.6]) {
    poly(ctx, [
      [wx - 1.4, d1 * 0.72 - 1.6], [wx + 1.4, d1 * 0.72 - 1.6],
      [wx + 1.4, d1 * 0.72 - 1.6 - 2.8], [wx - 1.4, d1 * 0.72 - 1.6 - 2.8],
    ], '#3a3f38', EDGE, 0.35);
  }

  /* ③ 腰檐：一圈薄檐（藏经阁的辨识点之一） */
  hipRoof(ctx, m, { hw: w1 + 2.6, hd: d1 + 2.2, eaveY: h1Top + 0.6, peakY: h1Top - 2.4, ridge: 5.5 });

  /* ④ 二层：比一层收一圈 */
  /*
   * 二楼要**够大**：原来 8.2×5.4，比一楼小太多，远看像"盒子上贴了片瓦"。
   * 现在收到 9.0×5.9——还是要收，但不能收这么多（收 1/7 就够了）。
   */
  const h2Top = h1Top - 12.0;
  const w2 = 9.0, d2 = 5.9;
  isometricBox(ctx, m, {
    hw: w2, hd: d2, h: h2Top - (h1Top - 2.4), y0: h1Top - 2.4,
    lit: '#c6c0af', mid: '#afa998', shade: '#9c9584',
  });
  // 二楼的大窗（**藏书阁的灯**：窗里透一点青白的光）
  const winY = h1Top - 2.4 - 2.0;
  poly(ctx, [
    [-6.0, winY], [-1.6, winY], [-1.6, winY - 4.6], [-6.0, winY - 4.6],
  ], '#3b423c', EDGE, 0.4);
  poly(ctx, [
    [-5.6, winY - 0.4], [-2.0, winY - 0.4], [-2.0, winY - 4.2], [-5.6, winY - 4.2],
  ], 'rgba(190, 220, 210, 0.5)');
  // 窗棂（一横两竖）
  seg(ctx, -6.0, winY - 2.3, -1.6, winY - 2.3, m.woodMid, 0.4);
  seg(ctx, -4.5, winY, -4.5, winY - 4.6, m.woodMid, 0.4);
  seg(ctx, -3.1, winY, -3.1, winY - 4.6, m.woodMid, 0.4);

  /* ⑤ 顶：四坡顶 + 顶上一只小小的经筒 */
  hipRoof(ctx, m, { hw: w2 + 3.4, hd: d2 + 3.2, eaveY: h2Top + 0.6, peakY: h2Top - 9.0, ridge: 4.4 });
  // 顶上一个小金顶（很轻的一点，别抢大殿的风头）
  seg(ctx, 0, h2Top - 8.0, 0, h2Top - 10.6, m.woodLit, 0.9);
  poly(ctx, [[-0.9, h2Top - 10.4], [0, h2Top - 11.4], [0.9, h2Top - 10.4], [0, h2Top - 9.6]],
    m.jadeMid, EDGE, 0.3);

  ctx.restore();
}

/* ═══════════════════════ 3. 静心阁（1×1，小方亭）═══════════════════════ */

/**
 * 静心阁：一座**四面敞开的小方亭**，中间一个蒲团。
 *
 * 和藏经阁刻意做成一对：藏经阁是"收"（楼、封闭、有窗有书），
 * 静心阁是"放"（亭、敞开、只有柱子）。修士在这忘掉法术——
 * 所以它该是空的、透的，**看得见里面**。
 *
 * 识别点：**四根柱子顶一个方顶 + 中间那个蒲团**。
 */
export function paintSilentPavilion(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const m = getSpiritMat(opts.dim);

  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);

  poly(ctx, [[-11, 1.0], [3, -5.4], [20, 1.0], [6, 7.4]], 'rgba(26, 21, 15, 0.30)');

  /* ① 台基（矮，亭子用不着高台） */
  platform(ctx, m, { halfW: CELL_HALF_W, halfD: CELL_HALF_D, rise: 1.2 });

  /* ② 四根柱子（四角），中间空着 */
  const pw = 8.6, pd = 5.6;     // 柱网的半宽/半深
  const topY = -13.0;           // 柱顶
  const corners: Array<[number, number]> = [
    [-pw, -1.2], [0, pd - 1.2], [0, -pd - 1.2], [pw, -1.2],
  ];
  // 后两根先画（远）
  seg(ctx, corners[2]![0], corners[2]![1], corners[2]![0], topY, m.woodDark, 1.5);
  seg(ctx, corners[1]![0], corners[1]![1], corners[1]![0], topY, m.woodDark, 1.5);
  // 蒲团（**这个亭子的中心**：一个圆垫 + 边上一点光）——画在柱子后面
  const zx = -1.0, zy = -1.2;
  ctx.beginPath();
  ctx.ellipse(zx, zy, 3.4, 1.7, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#9a8a70';
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.4;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(zx, zy - 0.5, 2.6, 1.2, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#b5a488';
  ctx.fill();
  // 蒲团上一缕极淡的青气（"静心"的意思，不用画人）
  seg(ctx, zx, zy - 1.4, zx, zy - 4.0, 'rgba(182, 227, 210, 0.45)', 0.8);
  // 前两根柱（近，受光）
  seg(ctx, corners[0]![0], corners[0]![1], corners[0]![0], topY, m.woodLit, 1.8);
  seg(ctx, corners[3]![0], corners[3]![1], corners[3]![0], topY, m.woodMid, 1.8);
  // 柱础（四个小石墩）
  for (const [cx, cy] of corners) {
    poly(ctx, [[cx - 1.3, cy], [cx, cy - 0.7], [cx + 1.3, cy], [cx, cy + 0.7]], m.stoneMid, EDGE, 0.35);
  }

  /* ③ 额枋（柱头之间的横梁，四面都画，构成一个"口"） */
  seg(ctx, -pw, topY, 0, topY + pd, m.woodMid, 1.3);
  seg(ctx, 0, topY + pd, pw, topY, m.woodDark, 1.3);
  seg(ctx, -pw, topY, 0, topY - pd, m.woodMid, 1.1);
  seg(ctx, 0, topY - pd, pw, topY, m.woodDark, 1.1);

  /* ④ 方顶：四面坡，檐出得远一点（亭子的顶越大越好看） */
  /*
   * 亭子的顶要"举"起来：`peakY` 比檐口高 9（原来只高 6），
   * 而且 `hd` 不能太小——四坡顶的高度感一半靠深度撑，
   * 深度给窄了就成了"压扁的帽子"（第一版就是这样）。
   */
  hipRoof(ctx, m, { hw: pw + 3.8, hd: pd + 3.8, eaveY: topY + 0.6, peakY: topY - 9.0, ridge: 2.6 });
  // 顶上一个很小的宝顶
  poly(ctx, [[-0.7, topY - 6.2], [0, topY - 7.4], [0.7, topY - 6.2], [0, topY - 5.4]],
    m.jadeMid, EDGE, 0.3);

  ctx.restore();
}

/* ═══════════════════════ 4. 炼丹炉（1×1，炉鼎）═══════════════════════ */

/**
 * 炼丹炉：一座**三足圆鼎**，炉盖上有钮，炉腹下烧着火。
 *
 * 它不是房子，是器物——所以这一座**不要台基**，直接坐在地上
 * （和灵矿同一个道理：炉子是"摆在地上的东西"，不是"人造的地块"）。
 *
 * 识别点：**圆腹 + 三足 + 盖钮 + 炉口那圈红光**。
 * 红光很重要：棋盘上一眼要认出"这是炼丹的地方"，靠的就是这一点火色。
 */
export function paintAlchemyFurnace(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const m = getSpiritMat(opts.dim);

  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);

  poly(ctx, [[-11, 1.0], [3, -5.0], [20, 1.0], [6, 7.0]], 'rgba(26, 21, 15, 0.32)');

  /* ① 三只足（铜色，先画，被炉腹压住上半截） */
  const bellyY = -9.0;          // 炉腹中心高度
  const legs: Array<[number, number]> = [[-5.2, 0.6], [5.2, 0.6], [0, 2.6]];
  for (const [lx, ly] of legs) {
    poly(ctx, [
      [lx - 1.2, ly], [lx + 1.2, ly],
      [lx + 0.7, bellyY + 3.0], [lx - 0.7, bellyY + 3.0],
    ], m.woodMid, EDGE, 0.45);
    // 足跟一点亮
    poly(ctx, [[lx - 1.0, ly], [lx - 0.2, ly], [lx - 0.2, bellyY + 3.0], [lx - 0.8, bellyY + 3.0]], m.woodLit);
  }

  /* ② 炉腹：一个圆鼓（用椭圆画，中间偏左受光） */
  const rx = 8.2, ry = 6.4;
  ctx.beginPath();
  ctx.ellipse(0, bellyY, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = m.woodMid;
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.6;
  ctx.stroke();
  // 受光的那块（左上，小一圈的椭圆）
  ctx.beginPath();
  ctx.ellipse(-2.2, bellyY - 1.4, rx * 0.62, ry * 0.66, -0.18, 0, Math.PI * 2);
  ctx.fillStyle = m.woodLit;
  ctx.fill();
  // 炉腹上的一圈弦纹（铜器的标志）
  ctx.beginPath();
  ctx.ellipse(0, bellyY + 1.6, rx * 0.9, ry * 0.34, 0, 0, Math.PI);
  ctx.strokeStyle = shade(m.woodDark, -0.15);
  ctx.lineWidth = 0.5;
  ctx.stroke();

  /* ③ 炉口（顶部一个椭圆，里面是火） */
  const mouthY = bellyY - ry + 1.0;
  ctx.beginPath();
  ctx.ellipse(0, mouthY, rx * 0.8, 2.6, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#4a3324';
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.5;
  ctx.stroke();
  // 炉火（红黄两团，缩到一格时是唯一的"这是个炉子"的信号）
  ctx.beginPath();
  ctx.ellipse(0, mouthY + 0.2, rx * 0.56, 1.7, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(214, 122, 62, 0.9)';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(-0.6, mouthY + 0.1, rx * 0.3, 0.9, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#f0c070';
  ctx.fill();

  /* ④ 炉盖：一个穹顶 + 顶上的钮 */
  /*
   * 炉盖的高度：原来 4.2，出来像个浅碗。鼎的盖是**穹顶**，
   * 高度至少要有炉腹半径的一半（8.2/2 ≈ 4.1，但视觉上要更高才立得住）。
   */
  const capH = 6.0;
  /*
   * ⚠️ 半椭圆只能画出"上半拱"，**底下是漏的**——不封口的话，
   * 盖子和炉身之间会露出一条背景色的缝，看着像"盖飞在上面"。
   * 先补一块盖底的暗椭圆当封口。
   */
  ctx.beginPath();
  ctx.ellipse(0, mouthY - 0.4, rx * 0.94, 1.6, 0, 0, Math.PI * 2);
  ctx.fillStyle = shade(m.woodMid, -0.18);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, mouthY - 0.4, rx * 0.94, capH, 0, Math.PI, Math.PI * 2);
  ctx.fillStyle = m.woodMid;
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.55;
  ctx.stroke();
  // 盖的左半受光
  ctx.beginPath();
  ctx.ellipse(-1.8, mouthY - 0.4, rx * 0.56, capH * 0.8, 0, Math.PI, Math.PI * 2);
  ctx.fillStyle = m.woodLit;
  ctx.fill();
  // 盖钮（一个小玉珠）
  ctx.beginPath();
  ctx.arc(0, mouthY - capH - 0.6, 1.5, 0, Math.PI * 2);
  ctx.fillStyle = m.jadeMid;
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.4;
  ctx.stroke();

  /* ⑤ 炉下的一点余烬（几粒红点，让它是"活的"） */
  for (const [ex, ey, er] of [[-3.4, 1.6, 0.5], [3.0, 2.0, 0.45], [0.4, 2.4, 0.4]] as const) {
    ctx.beginPath();
    ctx.arc(ex, ey, er, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(214, 122, 62, 0.75)';
    ctx.fill();
  }

  ctx.restore();
}

/* ═══════════════════════ 5. 灵泉（1×1，泉眼）═══════════════════════ */

/**
 * 灵泉：地面上一口**石砌的泉眼**，水从石圈里满出来，往东南流一小段。
 *
 * 也不该有台基：泉是"从地里冒出来的"，那块地本来就在那儿。
 * （和灵矿、炼丹炉同一条道理。）
 *
 * 识别点：**一圈石沿 + 里面的青碧水面 + 溢出去的那道水流**。
 */
export function paintSpiritSpring(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const m = getSpiritMat(opts.dim);

  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);

  poly(ctx, [[-11, 1.0], [3, -5.0], [20, 1.0], [6, 7.0]], 'rgba(26, 21, 15, 0.28)');

  /* ① 泉眼的石圈：一圈不规则的石块（不是正圆，泉眼是天然的） */
  const crx = 9.6, cry = 5.6;
  ctx.beginPath();
  ctx.ellipse(0, 0, crx, cry, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#9a9484';
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.6;
  ctx.stroke();
  // 石圈的立沿（往内一圈，做出"沿"的厚度）
  ctx.beginPath();
  ctx.ellipse(0, -0.8, crx * 0.86, cry * 0.84, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#b3ad9c';
  ctx.fill();
  // 沿上几块分开的石头（竖向的缝，把它读成"砌的"）
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    const x = Math.cos(a) * crx * 0.93;
    const y = Math.sin(a) * cry * 0.93 - 0.4;
    seg(ctx, x, y, Math.cos(a) * crx * 0.78, Math.sin(a) * cry * 0.8 - 0.8, shade('#9a9484', -0.25), 0.4);
  }

  /* ② 水面（青碧，比石沿低一点） */
  ctx.beginPath();
  ctx.ellipse(0, -0.4, crx * 0.72, cry * 0.7, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#5d8f92';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(-1.2, -0.9, crx * 0.52, cry * 0.5, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#74a8a8';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(-1.8, -1.3, crx * 0.3, cry * 0.28, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#8dbdb6';
  ctx.fill();
  // 水面上的三粒灵光
  for (const [mx, my, r] of [[-3.4, -1.0, 0.44], [1.6, -0.6, 0.36], [-0.6, 1.0, 0.3]] as const) {
    ctx.beginPath();
    ctx.arc(mx, my, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(210, 240, 232, 0.95)';
    ctx.fill();
  }

  /* ③ 溢流：从东南侧流出去一小段（泉的"活"就在这） */
  poly(ctx, [
    [crx * 0.5, cry * 0.42], [crx * 0.98, cry * 0.66],
    [crx * 1.55, cry * 0.5], [crx * 1.35, cry * 0.1], [crx * 0.62, cry * 0.06],
  ], 'rgba(110, 168, 168, 0.85)', EDGE, 0.4);
  poly(ctx, [
    [crx * 0.62, cry * 0.36], [crx * 1.0, cry * 0.56],
    [crx * 1.44, cry * 0.42], [crx * 1.2, cry * 0.2],
  ], 'rgba(150, 200, 200, 0.8)');
  // 渗进地里的两滴
  ctx.beginPath();
  ctx.arc(crx * 1.62, cry * 0.62, 0.6, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(110, 168, 168, 0.6)';
  ctx.fill();

  /* ④ 泉边两块石头 + 一小丛灵草 */
  poly(ctx, [[-crx * 0.95, cry * 0.3], [-crx * 0.7, cry * 0.02], [-crx * 0.42, cry * 0.32], [-crx * 0.72, cry * 0.62]],
    m.stoneShade, EDGE, 0.4);
  poly(ctx, [[crx * 0.2, -cry * 0.9], [crx * 0.5, -cry * 1.18], [crx * 0.78, -cry * 0.86], [crx * 0.45, -cry * 0.66]],
    m.stoneMid, EDGE, 0.38);
  for (const dx of [-0.5, 0.1, 0.6]) {
    seg(ctx, -crx * 0.55 + dx, -cry * 0.82, -crx * 0.55 + dx * 1.7, -cry * 0.82 - 3.0 - Math.abs(dx), '#5f9a70', 0.42);
  }

  ctx.restore();
}
