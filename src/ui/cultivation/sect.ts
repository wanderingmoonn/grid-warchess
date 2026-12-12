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

  /* ⑥ 屋脊上的宝珠（呼应散灵台，也是它在棋盘上的"光"） */
  const orbY = upH - 10.8;  // 宝珠在上檐屋脊（upH-8.6）之上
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
  /*
   * 门窗全部**贴在立面上**（沿墙的斜率），不是正对屏幕的方块。
   * 见 `openingOnFace` 的注释。
   */
  const f1L = leftFace(w1, d1, -1.6);
  const f1R = rightFace(w1, d1, -1.6);
  // 正门（左立面中间）
  openingOnFace(ctx, { face: f1L, t: 0.5, w: 3.4, h: 7.2, arch: 5.0 });
  // 两侧小窗（各占偏两端的位置）
  windowOnFace(ctx, { face: f1L, t: 0.2, w: 2.4, h: 3.0, y: 5.2 });
  windowOnFace(ctx, { face: f1L, t: 0.8, w: 2.4, h: 3.0, y: 5.2 });
  // 右立面一扇小窗（背光）
  windowOnFace(ctx, { face: f1R, t: 0.5, w: 2.6, h: 3.0, y: 5.2, dark: '#2b2f28' });

  /* ③ 腰檐：一圈薄檐（藏经阁的辨识点之一） */
  hipRoof(ctx, m, { hw: w1 + 3.2, hd: (w1 + 3.2) * 0.62, eaveY: h1Top + 0.6, peakY: h1Top - 2.4 });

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
  /*
   * 二楼的大窗：**藏书阁的灯**。窗也贴在立面上，
   * 否则二楼会出现一扇"正对观众的窗"，和斜着的墙对不上。
   */
  const f2L = leftFace(w2, d2, h1Top - 2.4);
  const h2TopY = h1Top - 2.4;
  windowOnFace(ctx, {
    face: f2L, t: 0.5, w: 5.4, h: 5.0, y: 4.0,
    dark: '#3b423c', glow: 'rgba(190, 220, 210, 0.5)',
  });
  // 窗棂：一根横的（沿窗面走）+ 一根竖的
  const fw = 5.4 / 2, fdir = Math.hypot(f2L.dx, f2L.dy);
  const fux = f2L.dx / fdir, fuy = f2L.dy / fdir;
  const wcx = f2L.x0 + f2L.dx * 0.5, wcy = f2L.y0 + f2L.dy * 0.5 - 4.0;
  seg(ctx, wcx - fux * fw, wcy - fuy * fw - 2.5, wcx + fux * fw, wcy + fuy * fw - 2.5, m.woodMid, 0.4);
  seg(ctx, wcx, wcy, wcx, wcy - 5.0, m.woodMid, 0.4);
  void h2TopY;

  /* ⑤ 顶：四坡顶 + 顶上一只小小的经筒 */
  hipRoof(ctx, m, { hw: w2 + 3.8, hd: (w2 + 3.8) * 0.62, eaveY: h2Top + 0.6, peakY: h2Top - 9.0 });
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

  /*
   * ② 四根柱子：**立在菱形的四个角上**（西、南、东、北尖各一根）。
   *
   * ⚠️ 第一版把柱子写成 `[-pw,-1.2] / [0,pd-1.2] / [0,-pd-1.2] / [pw,-1.2]`，
   * 中间两根 x 都是 0——前后柱叠在一条竖线上，看着只有三根柱；
   * 而且蒲团（半径 3.4）画在 `y=-1.2`，直接压到南角柱子的位置、
   * 甚至伸到台基外面去了（用户：「蒲团遮挡关系错了，跑到外面去了」）。
   *
   * 现在：四根柱严格取菱形的四个尖，蒲团缩小并**挪到柱网中心**
   * （菱形中心在原点，柱子围出的中心也在原点）。
   */
  const pw = 8.6, pd = 5.6;     // 柱网的半宽/半深
  const topY = -15.5;           // 柱顶（加高：柱子要露出来才像亭子）
  const baseY = -1.2;           // 柱脚高度（台面上）
  const west: [number, number] = [-pw, baseY];
  const south: [number, number] = [0, pd + baseY];
  const east: [number, number] = [pw, baseY];
  const north: [number, number] = [0, -pd + baseY];

  // 后两根先画（远，北角和东角）
  seg(ctx, north[0], north[1], north[0], topY, m.woodDark, 1.5);
  seg(ctx, east[0], east[1], east[0], topY, m.woodDark, 1.6);

  /*
   * 蒲团：**只有在亭子中央**才不会被柱子挡住。
   * 半径收到 2.6/1.3，中心就在原点——离四根柱都够远，
   * 既不会被柱子切开，也不会伸到台基外面。
   */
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
  // 蒲团上一缕极淡的青气（"静心"的意思，不用画人）
  seg(ctx, zx, zy - 1.0, zx, zy - 3.2, 'rgba(182, 227, 210, 0.45)', 0.7);

  // 前两根柱（近，受光）：西角和南角
  seg(ctx, west[0], west[1], west[0], topY, m.woodLit, 1.8);
  seg(ctx, south[0], south[1], south[0], topY, m.woodMid, 1.8);
  // 柱础（四个小石墩）
  for (const [cx, cy] of [west, south, east, north]) {
    poly(ctx, [[cx - 1.2, cy], [cx, cy - 0.6], [cx + 1.2, cy], [cx, cy + 0.6]], m.stoneMid, EDGE, 0.35);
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
  /*
   * 檐口不能出得太远：原来 `hw + 3.8 / hd + 3.8`，顶把四根柱子全罩住了，
   * 远看是"一个盖子扣在台子上"，读不出"四柱撑顶"。
   * 现在收到 +2.2，柱子露在檐下，亭子才立得住。
   */
/*
   * ⚠️ 亭子是**正方形平面**，所以 `hd` 必须等于 `hw`——
   * 进深给 `hw*0.62` 的话，前后两坡会比左右两坡短，
   * 屋顶看着是"一边大一边小"，不是中心对称（用户 2026-12-12 指出）。
   *
   * 只有房子（大殿、藏经阁）才有"面阔 > 进深"，
   * 亭子和塔这种方形平面的，两个方向必须一样。
   */
/*
   * ⚠️ **亭子是攒尖顶**：四坡收成**一个点**，没有正脊（`ridge: 0`）。
   * 给正脊的话就是庑殿顶（那是殿堂、庙宇的形制），
   * 亭子应该是"尖顶"，从任何角度看都收在中心那一点上
   * —— 用户 2026-12-12：「亭子的屋顶应该收缩成一个点，而不是一条线」。
   */
/*
   * ⚠️ `hw` 是**屏幕半宽**（`hipRoof` 内部除以 2 换成世界半径）。
   * 柱网半宽是 `pw = 8.6`，如果屋顶给 `pw + 1.6 = 10.2`，
   * 世界半径只有 5.1——**比柱网还小**，于是四根柱子直接顶到檐边上，
   * 一点出檐都没有（用户 2026-12-12：「柱子直接支撑屋顶边缘了，需要有屋檐」）。
   *
   * 要给到 `pw * 2 + 出檐`：世界半径 ≈ pw + 1.8（出檐 1.8），
   * 换成屏幕半宽就是 `(pw + 1.8) * 2`。
   * 另外把檐口压低到柱头**之上**一点，让檐下有一段"空"，
   * 那段空就是"屋檐"——柱子戳不到瓦。
   */
  hipRoof(ctx, m, {
    hw: (pw + 2.2) * 2, hd: (pw + 2.2) * 2,
    eaveY: topY - 1.2, peakY: topY - 16.0, ridge: 0,
  });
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

/* ═══════════════════════ 6. 三档炼器炉 ═══════════════════════ */

/**
 * 三档炼器炉：**一套画法带三档**。
 *
 * 规则层（`units.ts`）说：高代炉子**不是数值更高，而是名单更长**——
 * 它不改变旧法器的强度，只是多认一种材料。
 *
 *   炼器炉（木、石）→ 地火炉（+ 寒水镜）→ 天工炉（+ 赤炎珠）
 *
 * 所以视觉上也该是"同一座炉，一级级长出来"，不是三个不同的东西。
 *
 *   ① 炼器炉：**土窑**——圆墩上收、正面拱口透火光、旁边一只风箱。最矮最简陋。
 *   ② 地火炉：土窑换成**圆腹炉**，套一道玉拱券，顶上砌方烟道，
 *      炉下透出**青白色的地火**（"地火"两个字唯一能画出来的地方）。
 *   ③ 天工炉：整座**青铜鼎**（圆腹三足 + 兽面纹 + 双耳），
 *      鼎口上方悬着一件**正在炼的器胚**（发光的小剑）。
 *
 * 三座都**没有台基**（炉子是摆在地上的器物，和炼丹炉同理）；
 * ②③ 有一圈矮石台，那是"宗门给钱了"的差别，不是台基。
 */

const FORGE_FIRE = 'rgba(214, 122, 62, 0.92)';
const FORGE_FIRE_HOT = '#f2c874';

/** 画一坨火：外焰 + 内焰 */
function forgeFlame(
  ctx: CanvasRenderingContext2D,
  cx: number, cy: number, r: number, hot: boolean,
): void {
  ctx.beginPath();
  ctx.ellipse(cx, cy, r, r * 0.62, 0, 0, Math.PI * 2);
  ctx.fillStyle = FORGE_FIRE;
  ctx.fill();
  if (hot) {
    ctx.beginPath();
    ctx.ellipse(cx - r * 0.1, cy, r * 0.5, r * 0.34, 0, 0, Math.PI * 2);
    ctx.fillStyle = FORGE_FIRE_HOT;
    ctx.fill();
  }
}

/**
 * 一档：**炼器炉**（土窑）。
 *
 * ⚠️ 不能画成方盒子——方盒子就是房子，一眼读成"小屋"。
 * 土窑的要害是"**上收下阔的圆墩**"：底下一个大圆，往上收到一个小口。
 */
export function paintForgeBasic(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const m = getSpiritMat(opts.dim);
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);

  poly(ctx, [[-10, 1.0], [2, -5.0], [18, 1.0], [6, 7.0]], 'rgba(26, 21, 15, 0.30)');

  const brx = 8.4, bry = 5.2;      // 底部椭圆
  const tRx = 4.6, tRy = 2.9;      // 顶部椭圆（窑口，收小）
  const h = -12.0;                 // 窑高

  // 窑身：两条侧边 + 上下椭圆之间
  ctx.beginPath();
  ctx.moveTo(-brx, 0);
  ctx.quadraticCurveTo(-brx * 0.86, h * 0.5, -tRx, h);
  ctx.lineTo(tRx, h);
  ctx.quadraticCurveTo(brx * 0.86, h * 0.5, brx, 0);
  ctx.closePath();
  ctx.fillStyle = '#a8846a';
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.6;
  ctx.stroke();
  // 受光左半
  ctx.beginPath();
  ctx.moveTo(-brx, 0);
  ctx.quadraticCurveTo(-brx * 0.86, h * 0.5, -tRx, h);
  ctx.lineTo(-tRx * 0.2, h);
  ctx.quadraticCurveTo(-brx * 0.4, h * 0.5, -brx * 0.35, 0);
  ctx.closePath();
  ctx.fillStyle = '#bd9a7e';
  ctx.fill();

  // 窑口
  ctx.beginPath();
  ctx.ellipse(0, h, tRx, tRy, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#8a6b54';
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.5;
  ctx.stroke();
  // 窑口里透出的火光
  ctx.beginPath();
  ctx.ellipse(0, h + 0.2, tRx * 0.6, tRy * 0.55, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(214, 122, 62, 0.6)';
  ctx.fill();

  // 窑底（坐实在地上）
  ctx.beginPath();
  ctx.ellipse(0, 0, brx, bry, 0, 0, Math.PI);
  ctx.fillStyle = '#96765f';
  ctx.fill();

  // 正面炉膛：拱口 + 火（"这是炉子不是屋子"的关键）
  const dW2 = 3.4;
  poly(ctx, [
    [-dW2, -0.6], [-dW2, h * 0.52],
    [-dW2 * 0.5, h * 0.78], [dW2 * 0.5, h * 0.78], [dW2, h * 0.52], [dW2, -0.6],
  ], '#2b1d14', EDGE, 0.5);
  forgeFlame(ctx, 0, -1.6, 2.7, true);
  seg(ctx, -dW2 - 0.4, h * 0.52, -dW2 * 0.5, h * 0.78, '#c4a488', 0.6);
  seg(ctx, dW2 * 0.5, h * 0.78, dW2 + 0.4, h * 0.52, '#a08670', 0.6);

  // 窑身上的两道箍
  for (const t of [0.34, 0.68]) {
    ctx.beginPath();
    ctx.ellipse(0, h * t, brx * (1 - t * 0.45), bry * (1 - t * 0.44) * 0.26, 0, 0, Math.PI);
    ctx.strokeStyle = 'rgba(90, 68, 52, 0.6)';
    ctx.lineWidth = 0.5;
    ctx.stroke();
  }

  // 风箱：缩在窑身右后（不要伸到格子外面）
  const bx = 6.0, by = -1.0;
  poly(ctx, [[bx - 2.6, by], [bx - 0.8, by - 1.2], [bx + 1.6, by - 1.2], [bx - 0.2, by]],
    m.woodMid, EDGE, 0.45);
  poly(ctx, [[bx - 2.6, by], [bx - 2.6, by - 1.6], [bx - 0.8, by - 2.8], [bx - 0.8, by - 1.2]],
    m.woodDark, EDGE, 0.4);
  poly(ctx, [[bx - 0.8, by - 1.2], [bx + 1.6, by - 1.2], [bx + 1.6, by - 2.8], [bx - 0.8, by - 2.8]],
    m.woodLit, EDGE, 0.4);
  seg(ctx, bx + 1.6, by - 2.0, bx + 3.4, by - 2.8, m.woodDark, 0.7);

  ctx.restore();
}

/**
 * 二档：**地火炉**（圆腹炉 + 玉拱 + 方烟道 + 地火）。
 *
 * 识别点是**地火**：台面正中一道裂缝，从里面透出青白色的光。
 * 画不出这个，"地火炉"就只是个更高的土窑。
 */
export function paintForgeEarthfire(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  const m = getSpiritMat(opts.dim);
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);

  poly(ctx, [[-11, 1.0], [2, -5.6], [19, 1.0], [6, 7.6]], 'rgba(26, 21, 15, 0.32)');

  /* ① 矮石台 */
  const pw = 11.0, pd = 6.6, pr = 1.4;
  poly(ctx, [[-pw, 0], [0, pd], [0, pd - pr], [-pw, -pr]], '#9d9684', EDGE, 0.5);
  poly(ctx, [[0, pd], [pw, 0], [pw, -pr], [0, pd - pr]], '#847d6c', EDGE, 0.5);
  poly(ctx, [[-pw, -pr], [0, pd - pr], [pw, -pr], [0, -pd - pr]], '#b0a996', EDGE, 0.55);

  /* ② 地火：台面正中一道裂缝，青白的光透出来（**二档的命门**） */
  const fy = -pr;
  poly(ctx, [[-4.6, fy + 0.4], [0, fy + 2.6], [4.6, fy + 0.4], [0, fy - 1.6]],
    'rgba(120, 196, 200, 0.5)', 'rgba(150, 220, 215, 0.75)', 0.4);
  poly(ctx, [[-3.0, fy + 0.4], [0, fy + 1.9], [3.0, fy + 0.4], [0, fy - 1.0]],
    'rgba(190, 240, 232, 0.72)');
  for (const dx of [-4.9, 4.9]) {
    seg(ctx, dx, fy + 0.3, dx * 1.15, fy - 2.4, 'rgba(150, 220, 215, 0.3)', 0.5);
  }

  /* ③ 方烟道（短而粗，不是细管子） */
  const chW = 2.4, chTop = fy - 15.0;
  poly(ctx, [[-chW, fy - 9.4], [-chW, chTop], [0, chTop + 0.8], [0, fy - 8.6]],
    '#9c7a60', EDGE, 0.45);
  poly(ctx, [[0, fy - 8.6], [0, chTop + 0.8], [chW, chTop], [chW, fy - 9.4]],
    '#7d5f4a', EDGE, 0.45);
  poly(ctx, [[-chW - 0.9, chTop], [0, chTop + 1.5], [chW + 0.9, chTop], [0, chTop - 1.2]],
    m.stoneMid, EDGE, 0.45);
  seg(ctx, 0, chTop - 1.2, 0.9, chTop - 4.6, 'rgba(200, 195, 185, 0.3)', 1.0);

  /* ④ 炉腹（圆筒） */
  const cy = fy - 5.2;
  const rx = 7.6, ry = 5.6;
  ctx.beginPath();
  ctx.ellipse(0, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#988672';
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.6;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(-1.8, cy - 1.2, rx * 0.6, ry * 0.64, -0.14, 0, Math.PI * 2);
  ctx.fillStyle = '#ae9c85';
  ctx.fill();

  // 炉口的火
  poly(ctx, [
    [-3.0, cy + 1.6], [-3.0, cy - 1.4], [0, cy - 3.0], [3.0, cy - 1.4], [3.0, cy + 1.6],
  ], '#2b1d14', EDGE, 0.45);
  forgeFlame(ctx, 0, cy + 0.2, 2.2, true);
  ctx.beginPath();
  ctx.ellipse(0, cy - 0.9, 1.1, 0.7, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(190, 240, 232, 0.6)';
  ctx.fill();

  /* ⑤ 玉拱券 */
  poly(ctx, [
    [-5.6, cy + 2.6], [-5.6, cy - 1.2], [-3.4, cy - 3.4],
    [3.4, cy - 3.4], [5.6, cy - 1.2], [5.6, cy + 2.6],
    [4.4, cy + 2.6], [4.4, cy - 0.9], [2.8, cy - 2.4],
    [-2.8, cy - 2.4], [-4.4, cy - 0.9], [-4.4, cy + 2.6],
  ], m.jadeMid, EDGE, 0.55);
  poly(ctx, [
    [-5.6, cy + 2.6], [-5.6, cy - 1.2], [-3.4, cy - 3.4], [-2.4, cy - 3.4],
    [-4.6, cy - 1.0], [-4.6, cy + 2.6],
  ], m.jadeLit);

  /* ⑥ 三道铁箍 */
  for (const t of [-0.5, 0.15, 0.72]) {
    ctx.beginPath();
    ctx.ellipse(0, cy + ry * t, rx * 0.99, ry * 0.16, 0, 0, Math.PI);
    ctx.strokeStyle = shade(m.woodDark, -0.1);
    ctx.lineWidth = 0.55;
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * 三档：**天工炉**（青铜鼎 + 悬空器胚）。
 *
 * 最高一档，换成一整座青铜鼎：圆腹、三足、兽面纹、双耳。
 * 鼎口上方**悬着一件正在炼的器胚**——这是"正在造法器"唯一能画出来的样子，
 * 也是三档必须有的东西：一档二档只是"有火"，三档要"有东西在成型"。
 */
export function paintForgeHeavenly(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);

  poly(ctx, [[-11, 1.0], [2, -5.6], [19, 1.0], [6, 7.6]], 'rgba(26, 21, 15, 0.34)');

  /* ① 石台（两层） */
  const pw = 11.4, pd = 6.8, pr = 1.2;
  poly(ctx, [[-pw, 0], [0, pd], [0, pd - pr], [-pw, -pr]], '#a8a190', EDGE, 0.5);
  poly(ctx, [[0, pd], [pw, 0], [pw, -pr], [0, pd - pr]], '#8e8776', EDGE, 0.5);
  poly(ctx, [[-pw, -pr], [0, pd - pr], [pw, -pr], [0, -pd - pr]], '#bcb5a2', EDGE, 0.55);
  // 第二层
  const qw = 9.2, qd = 5.6, qy = -pr - 1.4;
  poly(ctx, [[-qw, qy + 1.4], [0, qd + qy + 1.4], [0, qd + qy], [-qw, qy]], '#b4ad9a', EDGE, 0.4);
  poly(ctx, [[0, qd + qy + 1.4], [qw, qy + 1.4], [qw, qy], [0, qd + qy]], '#9d9484', EDGE, 0.4);
  poly(ctx, [[-qw, qy], [0, qd + qy], [qw, qy], [0, -qd + qy]], '#c8c1ad', EDGE, 0.5);

  /* ② 鼎：三足 + 圆腹 + 兽面纹 + 双耳 */
  const bellyY = qy - 8.4;
  const brx = 7.2, bry = 5.4;

  // 三足
  for (const [lx, ly] of [[-4.8, qy + 0.6], [4.8, qy + 0.6], [0, qy + 2.4]] as const) {
    poly(ctx, [
      [lx - 1.1, ly], [lx + 1.1, ly],
      [lx + 0.65, bellyY + 2.8], [lx - 0.65, bellyY + 2.8],
    ], '#8a7350', EDGE, 0.5);
    poly(ctx, [[lx - 1.0, ly], [lx - 0.2, ly], [lx - 0.2, bellyY + 2.8], [lx - 0.8, bellyY + 2.8]], '#a08760');
  }

  // 鼎腹
  ctx.beginPath();
  ctx.ellipse(0, bellyY, brx, bry, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#9c8358';
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.6;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(-2.0, bellyY - 1.4, brx * 0.6, bry * 0.66, -0.16, 0, Math.PI * 2);
  ctx.fillStyle = '#b89c6c';
  ctx.fill();

  // 兽面纹：腹部一圈回纹
  for (let i = -1; i <= 1; i++) {
    const ox = i * 3.2;
    seg(ctx, ox - 1.1, bellyY + 1.2, ox + 1.1, bellyY + 1.2, '#6f5a3c', 0.4);
    seg(ctx, ox - 1.1, bellyY + 1.2, ox - 1.1, bellyY + 0.2, '#6f5a3c', 0.4);
    seg(ctx, ox + 1.1, bellyY + 1.2, ox + 1.1, bellyY + 0.2, '#6f5a3c', 0.4);
  }

  // 双耳
  for (const sgn of [-1, 1] as const) {
    poly(ctx, [
      [sgn * brx * 0.72, bellyY - bry * 0.72],
      [sgn * (brx * 0.72 + 1.4), bellyY - bry * 0.94],
      [sgn * (brx * 0.72 + 1.2), bellyY - bry * 0.5],
    ], '#b89c6c', EDGE, 0.4);
  }

  // 鼎口 + 火
  const mouthY = bellyY - bry + 1.2;
  ctx.beginPath();
  ctx.ellipse(0, mouthY, brx * 0.78, 2.2, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#2b1d14';
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.5;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(0, mouthY + 0.2, brx * 0.52, 1.3, 0, 0, Math.PI * 2);
  ctx.fillStyle = FORGE_FIRE;
  ctx.fill();

  /* ③ 悬空的器胚：一枚正在成型的小剑（**三档的核心识别点**） */
  const ingY = mouthY - 6.2;
  ctx.beginPath();
  ctx.arc(0, ingY, 5.6, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(150, 220, 215, 0.18)';
  ctx.fill();
  // 剑身
  poly(ctx, [
    [-4.2, ingY + 3.4], [-1.0, ingY - 2.6], [4.2, ingY - 3.4],
    [3.6, ingY - 1.0], [-2.4, ingY + 4.0],
  ], '#d8eef2', 'rgba(90, 150, 160, 0.9)', 0.55);
  seg(ctx, -3.4, ingY + 3.2, 3.6, ingY - 2.6, '#f4fbff', 0.5);
  // 剑格 + 柄
  poly(ctx, [[-3.4, ingY + 4.2], [-1.8, ingY + 5.2], [-0.6, ingY + 4.4], [-2.2, ingY + 3.4]],
    '#9c8358', EDGE, 0.35);

  ctx.restore();
}
