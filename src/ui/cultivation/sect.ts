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
import { cultAnim, drawCultWisps, type CultAnim } from '../combat-cultivation.ts';
import { poly, seg, shade } from './parts.ts';
import { getSpiritMat, SPIRIT_EDGE, CELL_HALF_W, CELL_HALF_D, hipRoof } from './buildings.ts';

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
/**
 * 门窗该贴在哪个面上。
 *
 * 建筑有四个立面，但镜头只看得到**南面两个**：
 *   · `left`（西南面）：从西角 `(-hw, y0)` 到南角 `(0, y0+hd)`，斜率 `+hd/hw`，受光
 *   · `right`（东南面）：从南角 `(0, y0+hd)` 到东角 `(hw, y0)`，斜率 `-hd/hw`，背光
 */
type Face = { x0: number; y0: number; dx: number; dy: number };

function leftFace(hw: number, hd: number, y0: number): Face {
  return { x0: -hw, y0, dx: hw, dy: hd };
}
function rightFace(hw: number, hd: number, y0: number): Face {
  return { x0: 0, y0: y0 + hd, dx: hw, dy: -hd };
}

/**
 * 在立面上开一扇门（或窗）。
 *
 * ⚠️ **不能画成正对屏幕的矩形**——这是 2026-12-12 用户指出的核心问题：
 * 「几个门和窗不仅位置错误而且正对玩家，缺少透视」。
 *
 * 墙是沿菱形两条斜边立起来的，门窗必须跟着同一个斜率走：
 * 给出**面的起点 + 方向 + 在这条边上的参数位置（t ∈ 0~1）**，
 * 然后把门框的四个角沿"面的方向"和"竖直方向"分别铺开。
 *
 * @param t     在面上从起点算起的位置（0 = 面的一端，1 = 另一端）
 * @param w     门的宽度（沿面的方向，局部单位）
 * @param h     门的高度（竖直）
 * @param arch  开启高度（< h 时上部收成拱）
 */
function openingOnFace(
  ctx: CanvasRenderingContext2D,
  o: {
    face: Face; t: number; w: number; h: number;
    dark?: string; arch?: number; sill?: number;
  },
): void {
  const { face, t, w, h } = o;
  // 面的单位方向（沿墙）
  const dirLen = Math.hypot(face.dx, face.dy);
  const ux = face.dx / dirLen, uy = face.dy / dirLen;
  // 中心点（沿面走 t 比例）
  const cx = face.x0 + face.dx * t;
  const cy = face.y0 + face.dy * t;
  // 半宽在面上摊开
  const hw = w / 2;
  const ax = cx - ux * hw, ay = cy - uy * hw;   // 面的左端
  const bx = cx + ux * hw, by = cy + uy * hw;   // 面的右端
  const sill = o.sill ?? 0;
  const arch = o.arch ?? h * 0.72;              // 直墙部分的高度
  // 下沿（门槛）
  const p0: [number, number] = [ax, ay - sill];
  const p1: [number, number] = [bx, by - sill];
  // 上沿：直墙段 + 拱顶
  const p2: [number, number] = [bx, by - sill - arch];
  const p3: [number, number] = [cx + ux * hw * 0.45, cy + uy * hw * 0.45 - sill - h];
  const p4: [number, number] = [cx - ux * hw * 0.45, cy - uy * hw * 0.45 - sill - h];
  const p5: [number, number] = [ax, ay - sill - arch];
  poly(ctx, [p0, p5, p4, p3, p2, p1], o.dark ?? '#2b2f2a', EDGE, 0.45);
}

/**
 * 在立面上开一扇**窗**（矩形，同样跟着墙面斜率）。
 *
 * @param t  沿面的位置
 * @param w  窗宽
 * @param h  窗高
 * @param y  窗下沿相对该面的基准高度（负数往上）
 */
function windowOnFace(
  ctx: CanvasRenderingContext2D,
  o: {
    face: Face; t: number; w: number; h: number; y: number;
    dark?: string; glow?: string;
  },
): void {
  const { face, t, w, h } = o;
  const dirLen = Math.hypot(face.dx, face.dy);
  const ux = face.dx / dirLen, uy = face.dy / dirLen;
  const cx = face.x0 + face.dx * t;
  const cy = face.y0 + face.dy * t - o.y;
  const hw = w / 2;
  poly(ctx, [
    [cx - ux * hw, cy - uy * hw], [cx + ux * hw, cy + uy * hw],
    [cx + ux * hw, cy + uy * hw - h], [cx - ux * hw, cy - uy * hw - h],
  ], o.dark ?? '#3a3f38', EDGE, 0.4);
  if (o.glow) {
    const gw = hw * 0.82;
    poly(ctx, [
      [cx - ux * gw, cy - uy * gw - 0.4], [cx + ux * gw, cy + uy * gw - 0.4],
      [cx + ux * gw, cy + uy * gw - h + 0.4], [cx - ux * gw, cy - uy * gw - h + 0.4],
    ], o.glow);
  }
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
  /*
   * 第二层台基（往上再收一圈）。
   *
   * ⚠️ **四个角必须关于原点对称**。上一版写成
   *     [[-p2w, -1.4], [0, p2d - 1.4], [p2w, -1.4], [0, -p2d - p2r]]
   *     ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^ 这一圈的中心在
   *     y = -1.4 + p2d/2 ≈ 9.6，**整整偏到南边 9.6 个单位**。
   * 结果：殿身（以 y0=2.6 为中心）相对台基偏北，整个建筑歪向一角，
   * 用户看到的是「建筑的一角几乎贴着底座的一角，背面那一角错开很远」。
   *
   * 正确写法：菱形四角取 (±p2w, -p2r) 和 (0, -p2r ± p2d)。
   * 也就是说，**高度偏移只作用在 y 上，不改变水平中心**。
   */
  const p2w = CELL2_HALF_W - 5.0, p2d = CELL2_HALF_D - 3.2;
  const p2r = 2.6;
  const p2y = -p2r;                                    // 台面高度（菱形中心）
  // 前左立面（受光）
  poly(ctx, [[-p2w, p2r * 0], [0, p2d], [0, p2d - p2r], [-p2w, -p2r]], m.stoneLit, EDGE, 0.5);
  // 前右立面（背光）
  poly(ctx, [[0, p2d], [p2w, 0], [p2w, -p2r], [0, p2d - p2r]], m.stoneShade, EDGE, 0.5);
  // 台面
  poly(ctx, [[-p2w, p2y], [0, p2d + p2y], [p2w, p2y], [0, -p2d + p2y]], m.stoneMid, EDGE, 0.55);
  poly(ctx, [[-p2w, p2y], [0, p2d + p2y], [0, -p2d + p2y]], m.stoneLit);
  // 台阶（正面三级，从第二层台面往南伸出去）
  for (let i = 0; i < 3; i++) {
    const sw = 9 - i * 1.4;
    const sy = p2d + p2y + i * 0.9;
    poly(ctx, [[-sw, sy], [0, sy + 2.4], [sw, sy], [0, sy - 0.8]],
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
  const wallBase = p2y;                // 从第二层台面起（= -p2r）
  isometricBox(ctx, m, {
    hw: bw, hd: bd, h: bodyH - wallBase, y0: wallBase,
    lit: '#c9c3b2', mid: '#b3ad9c', shade: '#a0998a',
  });
  // 左立面受光的渐变块（贴墙的那片亮）
  poly(ctx, [
    [-bw, wallBase], [-bw * 0.4, bd * 0.62 + wallBase],
    [-bw * 0.4, bd * 0.62 + bodyH], [-bw, bodyH],
  ], '#d6d0be');

  /*
   * 五开间的柱列：**沿左立面的方向排**（顺着菱形那条斜边）。
   *
   * ⚠️ 第一版用 `x = -bw + bw * t` 线性插值算柱子的 x，y 却只按 `bd*(1-t)*0.5`
   * 走——两个方向的比例对不上，柱子的脚**不在墙面线上**，
   * 于是整排柱子看起来是"浮在墙前面的一排竖线"。
   * 现在统一用 `faceAt()`：给定面的起点和方向，t=0 在西角、t=1 在南角。
   */
  const fL = leftFace(bw, bd, wallBase);
  const fR = rightFace(bw, bd, wallBase);
  const facePoint = (f: Face, t: number): [number, number] =>
    [f.x0 + f.dx * t, f.y0 + f.dy * t];
  for (let i = 1; i < 5; i++) {
    const t = i / 5;
    const [px, py] = facePoint(fL, t);
    seg(ctx, px, py, px, py + (bodyH - wallBase), i <= 2 ? m.woodMid : m.woodDark, 0.85);
  }
  for (let i = 1; i < 5; i++) {
    const t = i / 5;
    const [px, py] = facePoint(fR, t);
    seg(ctx, px, py, px, py + (bodyH - wallBase), m.woodDark, 0.8);
  }
  // 额枋（柱头之间那道横梁，沿两面各一条）
  seg(ctx, -bw, bodyH, 0, bodyH + bd, m.woodMid, 1.5);
  seg(ctx, 0, bodyH + bd, bw, bodyH, m.woodDark, 1.5);

  /*
   * 正门：开在**左立面**（受光那面）的中间开间上。
   * 用 `openingOnFace` 而不是直接画矩形，这样门框会跟着墙的斜率倾斜。
   */
  openingOnFace(ctx, { face: fL, t: 0.5, w: 7.4, h: 12.0, arch: 8.6 });
  // 门两侧的窗（各占一个开间）
  windowOnFace(ctx, { face: fL, t: 0.26, w: 5.6, h: 6.0, y: 9.0 });
  windowOnFace(ctx, { face: fL, t: 0.74, w: 5.6, h: 6.0, y: 9.0 });
  // 右立面：两扇窗（背光那面，不开门）
  windowOnFace(ctx, { face: fR, t: 0.3, w: 5.4, h: 5.4, y: 9.0, dark: '#22261f' });
  windowOnFace(ctx, { face: fR, t: 0.7, w: 5.4, h: 5.4, y: 9.0, dark: '#22261f' });

  /* ③ 下檐（重檐的第一层）：比殿身宽一圈 */
  /*
   * 下檐要**比上檐明显宽一圈**（bw+6.5 vs 上层 uw+4.2），
   * 这样重檐才有"大屋顶压着小屋顶"的层次。
   * 第一版两层只差 1，远看是一条檐。
   */
  /*
   * ⚠️ `hd` 不能比 `hw` 小太多，也不能大到"檐口垂到墙面下面"。
   * 等轴测里檐口的南角是 `eaveY + hd`，`hd` 一大会把南角推到殿身以下，
   * 南坡就盖住了门窗（实机第一版就是这样）。
   * 经验值：`hd ≈ hw * 0.62`（这才是等轴测的"正方形"）。
   */
  /*
   * 下檐：`hw` 现在是**屏幕半宽**（函数里除以 2 换成世界半径），
   * 所以要铺满 2×2 的四格，给 `CELL2_HALF_W - 4 = 34`。
   */
  hipRoof(ctx, m, { hw: CELL2_HALF_W - 4, hd: (CELL2_HALF_W - 4) * 0.72, eaveY: bodyH + 1.2, peakY: bodyH - 4.2 });

  /* ④ 上层殿身（重檐中间那一截，比下檐窄） */
  /*
   * ── 上层殿身（重檐的"平坐"）──────────────────────────────────────
   *
   * 高度关系必须**按新屋顶的口径**重算。新 `hipRoof` 的 `eaveY` 是檐口
   * 在屏幕上的 y，南坡最低点约在 `eaveY + hd/2*SIN_P`；屋脊在 `peakY`。
   *
   * 重檐要读得出来，就得在"下檐屋脊"和"上檐檐口"之间**留一截墙**。
   * 所以平坐的底 = 下檐屋脊往下一点点（藏在瓦里），
   * 平坐的顶 = 上檐檐口再往上一点（藏在瓦里）。
   * 两个"藏"是刻意的：建筑上那截墙本来就被瓦压住一部分。
   */
  const lowerPeak = bodyH - 4.2;               // 下檐屋脊高度
  const upBase = lowerPeak + 1.6;              // 平坐底（稍低于下檐脊，被瓦压住）
  const upH = upBase - 9.0;                    // 平坐顶（上檐檐口会盖住它 1 左右）
  const uw = 13.5, ud = 8.6;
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

  /* ⑤ 上檐（第二层，最高那层）：檐口落在平坐顶上 */
/*
   * ⚠️ 上檐的 `eaveY` 必须**小于**平坐顶 `upH`（屏幕 y 越小越高），
   * 否则檐口落在墙下面，整个屋顶被墙挡住——实机就是"一个方盒子"。
   * 给 `upH - 1.2`：檐口正好压住墙顶一点点，符合"瓦压墙"的样子。
   */
/*
   * 上檐**不能贴着平坐**：檐口要给到 `upH - 1.2` 之上一点没意义，
   * 但坡高（`peakY - eaveY`）必须够，否则上檐是张薄片。
   * 现在：檐口压住墙顶 1.2，坡高 7.4，和下层檐（坡高 5.4）差不多陡。
   */
  hipRoof(ctx, m, { hw: uw + 7.0, hd: (uw + 7.0) * 0.72, eaveY: upH - 1.0, peakY: upH - 8.4 });

  /* ⑥ 屋脊上的宝珠（呼应散灵台，待机青玉灵光吐纳并飘散淡淡香火灵气） */
  const ca = cultAnim(opts);
  const orbY = upH - 10.8;
  const orbPulse = ca.active ? 1 + 0.14 * ca.breath : 1;
  ctx.beginPath();
  ctx.arc(0, orbY, 2.6 * orbPulse, 0, Math.PI * 2);
  ctx.fillStyle = `rgba(127, 192, 170, ${(0.22 + (ca.active ? 0.1 * (0.5 + 0.5 * ca.breath) : 0)).toFixed(3)})`;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, orbY, 1.6, 0, Math.PI * 2);
  ctx.fillStyle = m.jadeLit;
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.45;
  ctx.stroke();
  poly(ctx, [[-1.1, orbY + 1.5], [1.1, orbY + 1.5], [0.8, orbY + 3.2], [-0.8, orbY + 3.2]],
    m.jadeMid, EDGE, 0.35);
  if (ca.active) {
    drawCultWisps(ctx, 0, orbY - 2.4, ca, { count: 2, rise: 7.5, spread: 2.2, radius: 1.0, color: '#bfeadd', alpha: 0.34 });
  }
  ctx.restore();
}

/* ═══════════════════════ 2. 藏经阁（1×1，两层楼）═══════════════════════ */

export function paintScripturePavilion(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const m = getSpiritMat(opts.dim);
  const ca = cultAnim(opts);

  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);

  poly(ctx, [[-12, 1.0], [3, -6.0], [22, 1.0], [7, 8.0]], 'rgba(26, 21, 15, 0.30)');

  platform(ctx, m, { halfW: CELL_HALF_W, halfD: CELL_HALF_D, rise: 1.6 });

  const h1Top = -11.0;
  const w1 = 10.4, d1 = 6.8;
  isometricBox(ctx, m, {
    hw: w1, hd: d1, h: h1Top, y0: -1.6,
    lit: '#ccc6b5', mid: '#b5af9e', shade: '#a29b8a',
  });
  const f1L = leftFace(w1, d1, -1.6);
  const f1R = rightFace(w1, d1, -1.6);
  openingOnFace(ctx, { face: f1L, t: 0.5, w: 3.4, h: 7.2, arch: 5.0 });
  windowOnFace(ctx, { face: f1L, t: 0.2, w: 2.4, h: 3.0, y: 5.2 });
  windowOnFace(ctx, { face: f1L, t: 0.8, w: 2.4, h: 3.0, y: 5.2 });
  windowOnFace(ctx, { face: f1R, t: 0.5, w: 2.6, h: 3.0, y: 5.2, dark: '#2b2f28' });

  hipRoof(ctx, m, { hw: w1 + 3.2, hd: (w1 + 3.2) * 0.62, eaveY: h1Top + 0.6, peakY: h1Top - 2.4 });

  const h2Top = h1Top - 12.0;
  const w2 = 9.0, d2 = 5.9;
  isometricBox(ctx, m, {
    hw: w2, hd: d2, h: h2Top - (h1Top - 2.4), y0: h1Top - 2.4,
    lit: '#c6c0af', mid: '#afa998', shade: '#9c9584',
  });
  const f2L = leftFace(w2, d2, h1Top - 2.4);
  const lampAlpha = ca.active ? 0.5 + 0.16 * (0.5 + 0.5 * ca.breath) + 0.04 * ca.flicker : 0.5;
  windowOnFace(ctx, {
    face: f2L, t: 0.5, w: 5.4, h: 5.0, y: 4.0,
    dark: '#3b423c', glow: `rgba(190, 220, 210, ${lampAlpha.toFixed(3)})`,
  });
  const fw = 5.4 / 2, fdir = Math.hypot(f2L.dx, f2L.dy);
  const fux = f2L.dx / fdir, fuy = f2L.dy / fdir;
  const wcx = f2L.x0 + f2L.dx * 0.5, wcy = f2L.y0 + f2L.dy * 0.5 - 4.0;
  seg(ctx, wcx - fux * fw, wcy - fuy * fw - 2.5, wcx + fux * fw, wcy + fuy * fw - 2.5, m.woodMid, 0.4);
  seg(ctx, wcx, wcy, wcx, wcy - 5.0, m.woodMid, 0.4);

  hipRoof(ctx, m, { hw: w2 + 3.8, hd: (w2 + 3.8) * 0.62, eaveY: h2Top + 0.6, peakY: h2Top - 9.0 });
  seg(ctx, 0, h2Top - 8.0, 0, h2Top - 10.6, m.woodLit, 0.9);
  poly(ctx, [[-0.9, h2Top - 10.4], [0, h2Top - 11.4], [0.9, h2Top - 10.4], [0, h2Top - 9.6]],
    m.jadeMid, EDGE, 0.3);
  if (ca.active) {
    ctx.beginPath();
    ctx.arc(0, h2Top - 10.5, 1.8 + 0.35 * ca.breath, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(162, 222, 204, ${(0.18 + 0.08 * ca.breath).toFixed(3)})`;
    ctx.fill();
  }

  ctx.restore();
}

/* ═══════════════════════ 3. 静心阁（1×1，小方亭）═══════════════════════ */

export function paintSilentPavilion(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const m = getSpiritMat(opts.dim);
  const ca = cultAnim(opts);

  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);

  poly(ctx, [[-11, 1.0], [3, -5.4], [20, 1.0], [6, 7.4]], 'rgba(26, 21, 15, 0.30)');

  platform(ctx, m, { halfW: CELL_HALF_W, halfD: CELL_HALF_D, rise: 1.2 });

  const pw = 8.6, pd = 5.6;
  const topY = -15.5;
  const baseY = -1.2;
  const west: [number, number] = [-pw, baseY];
  const south: [number, number] = [0, pd + baseY];
  const east: [number, number] = [pw, baseY];
  const north: [number, number] = [0, -pd + baseY];

  seg(ctx, north[0], north[1], north[0], topY, m.woodDark, 1.5);
  seg(ctx, east[0], east[1], east[0], topY, m.woodDark, 1.6);

  const zx = 0, zy = -0.6;
  ctx.beginPath();
  ctx.ellipse(zx, zy, 2.7, 1.35, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#9a8a70';
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.4;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(zx, zy - 0.4, 2.0, 0.95, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#b5a488';
  ctx.fill();
  // 蒲团上袅袅升起的静心清气
  const qSway = ca.active ? ca.sway * 0.55 : 0;
  seg(ctx, zx, zy - 1.0, zx + qSway, zy - 3.2 - (ca.active ? 0.55 * (0.5 + 0.5 * ca.breath) : 0),
    'rgba(182, 227, 210, 0.45)', 0.7);
  if (ca.active) {
    drawCultWisps(ctx, zx, zy - 2.6, ca, { count: 2, rise: 7.0, spread: 1.4, radius: 0.85, color: '#c4f0e2', alpha: 0.38 });
  }

  seg(ctx, west[0], west[1], west[0], topY, m.woodLit, 1.8);
  seg(ctx, south[0], south[1], south[0], topY, m.woodMid, 1.8);
  for (const [cx, cy] of [west, south, east, north]) {
    poly(ctx, [[cx - 1.2, cy], [cx, cy - 0.6], [cx + 1.2, cy], [cx, cy + 0.6]], m.stoneMid, EDGE, 0.35);
  }

  seg(ctx, -pw, topY, 0, topY + pd, m.woodMid, 1.3);
  seg(ctx, 0, topY + pd, pw, topY, m.woodDark, 1.3);
  seg(ctx, -pw, topY, 0, topY - pd, m.woodMid, 1.1);
  seg(ctx, 0, topY - pd, pw, topY, m.woodDark, 1.1);

  hipRoof(ctx, m, {
    hw: (pw + 2.2) * 2, hd: (pw + 2.2) * 2,
    eaveY: topY - 1.2, peakY: topY - 16.0, ridge: 0,
  });
  poly(ctx, [[-0.7, topY - 6.2], [0, topY - 7.4], [0.7, topY - 6.2], [0, topY - 5.4]],
    m.jadeMid, EDGE, 0.3);

  ctx.restore();
}

/* ═══════════════════════ 4. 炼丹炉（1×1，炉鼎）═══════════════════════ */

export function paintAlchemyFurnace(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const m = getSpiritMat(opts.dim);
  const ca = cultAnim(opts);

  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);

  poly(ctx, [[-11, 1.0], [3, -5.0], [20, 1.0], [6, 7.0]], 'rgba(26, 21, 15, 0.32)');

  const bellyY = -9.0;
  const legs: Array<[number, number]> = [[-5.2, 0.6], [5.2, 0.6], [0, 2.6]];
  for (const [lx, ly] of legs) {
    poly(ctx, [
      [lx - 1.2, ly], [lx + 1.2, ly],
      [lx + 0.7, bellyY + 3.0], [lx - 0.7, bellyY + 3.0],
    ], m.woodMid, EDGE, 0.45);
    poly(ctx, [[lx - 1.0, ly], [lx - 0.2, ly], [lx - 0.2, bellyY + 3.0], [lx - 0.8, bellyY + 3.0]], m.woodLit);
  }

  const rx = 8.2, ry = 6.4;
  ctx.beginPath();
  ctx.ellipse(0, bellyY, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = m.woodMid;
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.6;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(-2.2, bellyY - 1.4, rx * 0.62, ry * 0.66, -0.18, 0, Math.PI * 2);
  ctx.fillStyle = m.woodLit;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, bellyY + 1.6, rx * 0.9, ry * 0.34, 0, 0, Math.PI);
  ctx.strokeStyle = shade(m.woodDark, -0.15);
  ctx.lineWidth = 0.5;
  ctx.stroke();

  const mouthY = bellyY - ry + 1.0;
  ctx.beginPath();
  ctx.ellipse(0, mouthY, rx * 0.8, 2.6, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#4a3324';
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.5;
  ctx.stroke();
  // 炉口丹火随吐纳跃动
  const fScale = ca.active ? 1 + 0.1 * ca.flicker + 0.06 * ca.breath : 1;
  ctx.beginPath();
  ctx.ellipse(0, mouthY + 0.2, rx * 0.56 * fScale, 1.7 * fScale, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(214, 122, 62, 0.9)';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(-0.6, mouthY + 0.1, rx * 0.3 * fScale, 0.9 * fScale, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#f0c070';
  ctx.fill();

  const capH = 6.0;
  const lidBob = ca.active ? Math.max(0, ca.breath) * 0.32 : 0;
  ctx.beginPath();
  ctx.ellipse(0, mouthY - 0.4 - lidBob, rx * 0.94, 1.6, 0, 0, Math.PI * 2);
  ctx.fillStyle = shade(m.woodMid, -0.18);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, mouthY - 0.4 - lidBob, rx * 0.94, capH, 0, Math.PI, Math.PI * 2);
  ctx.fillStyle = m.woodMid;
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.55;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(-1.8, mouthY - 0.4 - lidBob, rx * 0.56, capH * 0.8, 0, Math.PI, Math.PI * 2);
  ctx.fillStyle = m.woodLit;
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, mouthY - capH - 0.6 - lidBob, 1.5, 0, Math.PI * 2);
  ctx.fillStyle = m.jadeMid;
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.4;
  ctx.stroke();
  if (ca.active) {
    drawCultWisps(ctx, 0, mouthY - capH - 1.8, ca, { count: 3, rise: 8.5, spread: 2.4, radius: 1.05, color: '#d8f4e8', alpha: 0.38 });
  }

  ([
    [-3.4, 1.6, 0.5],
    [3.0, 2.0, 0.45],
    [0.4, 2.4, 0.4],
  ] as const).forEach(([ex, ey, er], i) => {
    const ep = ca.active ? 0.62 + 0.38 * Math.sin(ca.t * 3.8 + i * 2.1) : 1;
    ctx.beginPath();
    ctx.arc(ex, ey, er * (0.85 + 0.25 * ep), 0, Math.PI * 2);
    ctx.fillStyle = `rgba(214, 122, 62, ${(0.75 * ep).toFixed(3)})`;
    ctx.fill();
  });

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
  const ca = cultAnim(opts);

  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);

  poly(ctx, [[-11, 1.0], [3, -5.0], [20, 1.0], [6, 7.0]], 'rgba(26, 21, 15, 0.28)');

  const crx = 9.6, cry = 5.6;
  ctx.beginPath();
  ctx.ellipse(0, 0, crx, cry, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#9a9484';
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.6;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, -0.8, crx * 0.86, cry * 0.84, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#b3ad9c';
  ctx.fill();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    const x = Math.cos(a) * crx * 0.93;
    const y = Math.sin(a) * cry * 0.93 - 0.4;
    seg(ctx, x, y, Math.cos(a) * crx * 0.78, Math.sin(a) * cry * 0.8 - 0.8, shade('#9a9484', -0.25), 0.4);
  }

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
  // 泉眼涌出的扩散涟漪
  if (ca.active) {
    for (let i = 0; i < 2; i++) {
      const p = (ca.cycle + i * 0.5) % 1;
      ctx.beginPath();
      ctx.ellipse(-0.6, -0.7, crx * (0.14 + 0.52 * p), cry * (0.14 + 0.5 * p), 0, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(210, 245, 238, ${(0.52 * (1 - p)).toFixed(3)})`;
      ctx.lineWidth = 0.55;
      ctx.stroke();
    }
  }
  // 水面灵光随波微漂
  ([
    [-3.4, -1.0, 0.44],
    [1.6, -0.6, 0.36],
    [-0.6, 1.0, 0.3],
  ] as const).forEach(([mx, my, r], i) => {
    const dx = ca.active ? Math.sin(ca.t * 1.6 + i * 2.1) * 0.55 : 0;
    const dy = ca.active ? Math.cos(ca.t * 1.9 + i * 1.7) * 0.32 : 0;
    ctx.beginPath();
    ctx.arc(mx + dx, my + dy, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(210, 240, 232, 0.95)';
    ctx.fill();
  });

  poly(ctx, [
    [crx * 0.5, cry * 0.42], [crx * 0.98, cry * 0.66],
    [crx * 1.55, cry * 0.5], [crx * 1.35, cry * 0.1], [crx * 0.62, cry * 0.06],
  ], 'rgba(110, 168, 168, 0.85)', EDGE, 0.4);
  poly(ctx, [
    [crx * 0.62, cry * 0.36], [crx * 1.0, cry * 0.56],
    [crx * 1.44, cry * 0.42], [crx * 1.2, cry * 0.2],
  ], 'rgba(150, 200, 200, 0.8)');
  const dropShift = ca.active ? ca.cycle * 1.1 : 0;
  ctx.beginPath();
  ctx.arc(crx * 1.62 + dropShift * 0.6, cry * 0.62 + dropShift * 0.3, 0.6 * (1 - (ca.active ? ca.cycle * 0.35 : 0)), 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(110, 168, 168, 0.6)';
  ctx.fill();

  poly(ctx, [[-crx * 0.95, cry * 0.3], [-crx * 0.7, cry * 0.02], [-crx * 0.42, cry * 0.32], [-crx * 0.72, cry * 0.62]],
    m.stoneShade, EDGE, 0.4);
  poly(ctx, [[crx * 0.2, -cry * 0.9], [crx * 0.5, -cry * 1.18], [crx * 0.78, -cry * 0.86], [crx * 0.45, -cry * 0.66]],
    m.stoneMid, EDGE, 0.38);
  const gSway = ca.active ? ca.sway * 0.6 : 0;
  for (const dx of [-0.5, 0.1, 0.6]) {
    seg(ctx, -crx * 0.55 + dx, -cry * 0.82, -crx * 0.55 + dx * 1.7 + gSway, -cry * 0.82 - 3.0 - Math.abs(dx), '#5f9a70', 0.42);
  }
  if (ca.active) {
    drawCultWisps(ctx, -0.5, -1.6, ca, { count: 2, rise: 6.5, spread: 2.2, radius: 0.95, color: '#d0f6ee', alpha: 0.32 });
  }

  ctx.restore();
}

/* ═══════════════════════ 6. 三档炼器炉 ═══════════════════════ */

const FORGE_FIRE = 'rgba(214, 122, 62, 0.92)';

interface ForgeTier {
  k: number;
  plinths: number;
  ears: boolean;
  jadeBand: boolean;
  runes: boolean;
  ingot: boolean;
}

function forgeCauldron(
  ctx: CanvasRenderingContext2D,
  m: ReturnType<typeof getSpiritMat>,
  tier: ForgeTier,
  dim: boolean,
  glow: number,
  ca?: CultAnim,
): void {
  const k = tier.k;
  const active = Boolean(ca?.active);
  const gPulse = active ? glow * (1 + 0.12 * ca!.breath) : glow;
  const fFlicker = active ? 1 + 0.14 * ca!.flicker : 1;

  const pw = 11.4 * k, pd = 6.8 * k, pr = 1.2 * k;
  poly(ctx, [[-pw, 0], [0, pd], [0, pd - pr], [-pw, -pr]], '#a8a190', EDGE, 0.5);
  poly(ctx, [[0, pd], [pw, 0], [pw, -pr], [0, pd - pr]], '#8e8776', EDGE, 0.5);
  poly(ctx, [[-pw, -pr], [0, pd - pr], [pw, -pr], [0, -pd - pr]], '#bcb5a2', EDGE, 0.55);
  let deckY = -pr;
  let deckW = pw, deckD = pd;
  if (tier.plinths >= 2) {
    const qw = 9.2 * k, qd = 5.6 * k, qy = -pr - 1.4 * k;
    poly(ctx, [[-qw, qy + 1.4 * k], [0, qd + qy + 1.4 * k], [0, qd + qy], [-qw, qy]], '#b4ad9a', EDGE, 0.4);
    poly(ctx, [[0, qd + qy + 1.4 * k], [qw, qy + 1.4 * k], [qw, qy], [0, qd + qy]], '#9d9484', EDGE, 0.4);
    poly(ctx, [[-qw, qy], [0, qd + qy], [qw, qy], [0, -qd + qy]], '#c8c1ad', EDGE, 0.5);
    deckY = qy; deckW = qw; deckD = qd;
  }

  const bellyY = deckY - 8.4 * k;
  const brx = 7.2 * k, bry = 5.4 * k;

  for (const [lx, ly] of [[-4.8, 0.6], [4.8, 0.6], [0, 2.4]] as const) {
    const x = lx * k, y = deckY + ly * k;
    poly(ctx, [
      [x - 1.1 * k, y], [x + 1.1 * k, y],
      [x + 0.65 * k, bellyY + 2.8 * k], [x - 0.65 * k, bellyY + 2.8 * k],
    ], '#8a7350', EDGE, 0.5);
    poly(ctx, [[x - 1.0 * k, y], [x - 0.2 * k, y], [x - 0.2 * k, bellyY + 2.8 * k], [x - 0.8 * k, bellyY + 2.8 * k]],
      '#a08760');
  }

  ctx.beginPath();
  ctx.ellipse(0, bellyY, brx, bry, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#9c8358';
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.6;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(-2.0 * k, bellyY - 1.4 * k, brx * 0.6, bry * 0.66, -0.16, 0, Math.PI * 2);
  ctx.fillStyle = '#b89c6c';
  ctx.fill();

  for (let i = -1; i <= 1; i++) {
    const ox = i * 3.2 * k;
    seg(ctx, ox - 1.1 * k, bellyY + 1.2 * k, ox + 1.1 * k, bellyY + 1.2 * k, '#6f5a3c', 0.4);
    seg(ctx, ox - 1.1 * k, bellyY + 1.2 * k, ox - 1.1 * k, bellyY + 0.2 * k, '#6f5a3c', 0.4);
    seg(ctx, ox + 1.1 * k, bellyY + 1.2 * k, ox + 1.1 * k, bellyY + 0.2 * k, '#6f5a3c', 0.4);
  }

  if (tier.runes) {
    for (let i = -1; i <= 1; i++) {
      const ox = i * 3.0 * k;
      const oy = bellyY - 1.6 * k + (active ? Math.sin(ca!.t * 2.2 + i * 1.4) * 0.35 * k : 0);
      const rp = active ? 0.72 + 0.28 * Math.sin(ca!.t * 2.5 + i * 1.8) : 1;
      seg(ctx, ox - 0.9 * k, oy, ox + 0.9 * k, oy, `rgba(150, 226, 210, ${(0.75 * glow * rp).toFixed(3)})`, 0.55);
      ctx.beginPath();
      ctx.arc(ox, oy - 1.1 * k, 0.45 * k, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(196, 248, 232, ${(0.8 * glow * rp).toFixed(3)})`;
      ctx.fill();
    }
  }

  if (tier.ears) {
    for (const sgn of [-1, 1] as const) {
      poly(ctx, [
        [sgn * brx * 0.72, bellyY - bry * 0.72],
        [sgn * (brx * 0.72 + 1.4 * k), bellyY - bry * 0.94],
        [sgn * (brx * 0.72 + 1.2 * k), bellyY - bry * 0.5],
      ], '#b89c6c', EDGE, 0.4);
    }
  }

  const mouthY = bellyY - bry + 1.2 * k;
  ctx.beginPath();
  ctx.ellipse(0, mouthY, brx * 0.78, 2.2 * k, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#2b1d14';
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.5;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, mouthY + 0.2 * k, brx * 0.52 * fFlicker, 1.3 * k * fFlicker, 0, 0, Math.PI * 2);
  ctx.fillStyle = dim ? 'rgba(160, 96, 52, 0.85)' : FORGE_FIRE;
  ctx.fill();
  ([-0.5, 0.35, 0.9] as const).forEach((dx, i) => {
    const fx = dx * brx * 0.5;
    const tipSway = active ? Math.sin(ca!.t * 6.2 + i * 2.1) * 0.65 * k : 0;
    const tipH = (2.2 + Math.abs(dx) * 1.6) * k * fFlicker;
    seg(ctx, fx, mouthY, fx * 1.3 + tipSway, mouthY - tipH,
      `rgba(242, 200, 116, ${Math.min(1, 0.5 * gPulse).toFixed(3)})`, 0.6);
  });

  if (tier.jadeBand) {
    ctx.beginPath();
    ctx.ellipse(0, mouthY - 0.3 * k, brx * 0.84, 2.4 * k, 0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(120, 176, 162, 0.85)';
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0, mouthY - 0.3 * k, brx * 0.84, 2.4 * k, 0, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(180, 232, 218, ${(0.22 * gPulse).toFixed(3)})`;
    ctx.lineWidth = 2.2;
    ctx.stroke();
  }

  if (tier.ingot) {
    const ingBob = active ? Math.sin(ca!.t * 2.2) * 1.05 * k : 0;
    const ingY = mouthY - 8.2 * k + ingBob;
    const rr = 4.6 * k * (active ? 1 + 0.045 * ca!.flicker : 1);

    ctx.beginPath();
    ctx.arc(0, ingY, rr * 1.85 * (active ? 1 + 0.06 * ca!.breath : 1), 0, Math.PI * 2);
    ctx.fillStyle = `rgba(242, 186, 104, ${(0.16 * gPulse).toFixed(3)})`;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, ingY, rr * 1.32, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(246, 200, 120, ${(0.3 * gPulse).toFixed(3)})`;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, ingY, rr, 0, Math.PI * 2);
    ctx.fillStyle = '#e08a3c';
    ctx.fill();
    ctx.strokeStyle = 'rgba(150, 84, 32, 0.85)';
    ctx.lineWidth = 0.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(-rr * 0.22, ingY - rr * 0.24, rr * 0.56, 0, Math.PI * 2);
    ctx.fillStyle = '#fbe0a0';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(-rr * 0.3, ingY - rr * 0.32, rr * 0.28, 0, Math.PI * 2);
    ctx.fillStyle = '#fffaf0';
    ctx.fill();

    // 四粒火星在动态时环绕火球公转
    ([
      [-rr * 1.5, -rr * 1.1, 0.55], [rr * 1.3, -rr * 1.5, 0.45],
      [rr * 1.6, rr * 0.5, 0.4], [-rr * 1.2, rr * 1.3, 0.35],
    ] as const).forEach(([ax, ay, ar], i) => {
      let sx = ax, sy = ay;
      if (active) {
        const ang = ca!.t * (1.35 + i * 0.22);
        const cs = Math.cos(ang), sn = Math.sin(ang);
        sx = ax * cs - ay * sn;
        sy = ingY + ax * sn + ay * cs;
      }
      ctx.beginPath();
      ctx.arc(sx, sy, ar * k, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(250, 214, 150, ${Math.min(1, 0.65 * gPulse).toFixed(3)})`;
      ctx.fill();
    });
  }

  const auraR = brx * 1.55 * (active ? 1 + 0.05 * ca!.breath : 1);
  ctx.beginPath();
  ctx.ellipse(0, bellyY, auraR, auraR * 0.82, 0, 0, Math.PI * 2);
  ctx.fillStyle = m.jadeMid;
  ctx.globalAlpha = 0.10 * gPulse;
  ctx.fill();
  ctx.globalAlpha = 1;

  const wispTop = mouthY - 14.0 * k;
  ([
    [-0.62, 1.0, 0.85], [0.62, 0.92, 0.8], [-0.2, 0.72, 0.55],
  ] as const).forEach(([dx, len, w], i) => {
    const x0 = dx * brx * 0.66;
    const y0 = mouthY - 1.2 * k;
    const sway = active ? Math.sin(ca!.t * 2.1 + i * 1.8) * 0.9 * k : 0;
    const y1 = mouthY + (wispTop - mouthY) * len * (active ? 0.92 + 0.12 * Math.sin(ca!.t * 1.7 + i) : 1);
    const x1 = x0 + dx * 1.4 * k + sway;
    seg(ctx, x0, y0, x1, y1, `rgba(178, 236, 220, ${(0.42 * gPulse).toFixed(3)})`, w);
    ctx.beginPath();
    ctx.arc(x1, y1, 0.5 * k, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(210, 248, 236, ${(0.5 * gPulse).toFixed(3)})`;
    ctx.fill();
  });

  if (tier.ingot) {
    const ringSc = active ? 1 + 0.05 * ca!.breath : 1;
    ctx.beginPath();
    ctx.ellipse(0, deckY + 0.4 * k, deckW * 0.82 * ringSc, deckD * 0.78 * ringSc, 0, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(146, 216, 204, ${Math.min(1, 0.5 * gPulse).toFixed(3)})`;
    ctx.lineWidth = 0.7;
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(0, deckY + 0.4 * k, deckW * 0.6 * ringSc, deckD * 0.58 * ringSc, 0, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(146, 216, 204, ${(0.28 * gPulse).toFixed(3)})`;
    ctx.lineWidth = 0.5;
    ctx.stroke();
  }
}

/** 一档：**炼器炉**——最小的那座鼎，只有石台和炉火。 */
export function paintForgeBasic(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const m = getSpiritMat(opts.dim);
  const ca = cultAnim(opts);
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  poly(ctx, [[-10, 1.0], [2, -5.0], [18, 1.0], [6, 7.0]], 'rgba(26, 21, 15, 0.28)');
  forgeCauldron(ctx, m, {
    k: 0.82, plinths: 1, ears: false, jadeBand: false,
    runes: false, ingot: false,
  }, opts.dim, 0.85, ca);
  ctx.restore();
}

/** 二档：**地火炉**——鼎大了，有双耳、鼎口玉箍、鼎身浮起的青玉符纹。 */
export function paintForgeEarthfire(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const m = getSpiritMat(opts.dim);
  const ca = cultAnim(opts);
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  poly(ctx, [[-11, 1.0], [2, -5.6], [19, 1.0], [6, 7.6]], 'rgba(26, 21, 15, 0.32)');
  forgeCauldron(ctx, m, {
    k: 0.92, plinths: 2, ears: true, jadeBand: true,
    runes: true, ingot: false,
  }, opts.dim, 1.0, ca);
  ctx.restore();
}

/** 三档：**天工炉**——最大的鼎 + 鼎口上方悬着燃烧的火球与阵光。 */
export function paintForgeHeavenly(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const m = getSpiritMat(opts.dim);
  const ca = cultAnim(opts);
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  poly(ctx, [[-12, 1.0], [2, -6.0], [20, 1.0], [6, 8.0]], 'rgba(26, 21, 15, 0.34)');
  forgeCauldron(ctx, m, {
    k: 1.02, plinths: 2, ears: true, jadeBand: true,
    runes: true, ingot: true,
  }, opts.dim, 1.15, ca);
  ctx.restore();
}
