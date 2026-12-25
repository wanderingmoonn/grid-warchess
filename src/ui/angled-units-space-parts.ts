/**
 * 太空扩展包（`space-age`）兵种绘制的**公用零件库**。
 *
 * 为什么单开一个文件：`poly` / `strokeSeg` / `drawShadow` / `getMat` 这四个小工具，
 * 在 era1 ~ era7 每个文件里都各自复制了一份（十七份）。太空再复制就成第十八份了，
 * 以后改一个描边常量要改十八处。这里收成唯一来源。
 *
 * 两条硬约束（踩过）：
 * 1. **不许 import 兵种定义**（`../core/space/*`）——会形成
 *    `rules → expansions → space-age → 本文件 → rules` 的环，
 *    `npm run manual` 直接报 `Cannot access 'EXPANSIONS' before initialization`，
 *    而且测试全绿也发现不了。本文件只 import 类型。
 * 2. **坐标系**：原点在这一格的中心、脚底（y 轴朝上为负）。1×1 的格子按 ±13 来画；
 *    2×2 不用另画一套——渲染时以中心为准整体放大约 1.6 倍。
 *
 * 光源约定（era1 起全仓一致，不许破例）：**西北受光、东南背光**。
 * 所以每个体的三个面永远是：顶面/左上最亮 → 中调 → 右下最暗。
 */

import type { AngledUnitPaintOpts } from './angled-units.ts';
import { drawCryoVent, drawSpaceBeacon, drawSpaceFlash, spaceAnim, type SpaceAnim } from './combat-space.ts';

/* =========================================================================
   一、工具：四个公用小函数（era1~era7 各复制一份，这里是唯一来源）
   ========================================================================= */

export function poly(
  ctx: CanvasRenderingContext2D,
  pts: ReadonlyArray<readonly [number, number]>,
  fill: string,
  stroke?: string,
  lw = 0.62,
): void {
  ctx.beginPath();
  ctx.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i]![0], pts[i]![1]);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
}

export function seg(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: string,
  width: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.stroke();
}

/** 落地投影。方向固定东南（`rotate 0.14`），和松树、城池、所有兵种一致。 */
export function shadow(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
): void {
  ctx.fillStyle = 'rgba(18, 24, 22, 0.36)';
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0.14, 0, Math.PI * 2);
  ctx.fill();
}

/** 椭圆环（井口、罐口、喷口、天线碟都用它） */
export function ring(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  fill: string,
  stroke?: string,
  lw = 0.55,
): void {
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
}

/* =========================================================================
   二、材质：直接借 era7 的军绿 + 警示黄 + 暗钢 + 青光电，不新造色系
   ========================================================================= */

export interface SpaceMat {
  edge: string;
  /** 冷硬军绿复合装甲（与 era7 同源，`getArmorMat` 的 e7 四阶） */
  grnTop: string;
  grnLit: string;
  grnMid: string;
  grnShade: string;
  /** 工业钢 / 武器黑铁 */
  steelLit: string;
  steelMid: string;
  gunMid: string;
  gunDark: string;
  /** 警示黄（标线、危险条纹、吊钩） */
  amberLit: string;
  amberMid: string;
  amberShade: string;
  /** 战术青蓝光电（传感器、屏幕、指示灯）；只做小面积点睛，不发光 */
  cyanGlow: string;
  /** 混凝土 / 场地基坪（发射场地坪用） */
  slabTop: string;
  slabMid: string;
  slabShade: string;
  /** 真空黑：井洞内部、虚空分界。太空独有 */
  voidDark: string;
  /** 月尘灰褐：贴着 `paintRegolithArt` 的月壤色。太空独有 */
  regolithLit: string;
  regolithMid: string;
  regolithShade: string;
  /**
   * 舱段白瓷外壳（空间站模块用）。
   *
   * 为什么要单独一组：**甲板本身就是冷钢灰** `#7c8592`（`paintDeckArt`）。
   * 舱段要是也用钢灰，放在甲板上会糊成一片、看不出"上面有个东西"。
   * 所以空间站模块一律走**比甲板更亮更干净的瓷白**，靠明度拉开层次，
   * 而不是靠加粗描边。这也是真实航天器隔热层的样子。
   */
  hullTop: string;
  hullLit: string;
  hullMid: string;
  hullShade: string;
  /** 舱段上的深色散热片 / 电池板背板 */
  panelDark: string;
  panelMid: string;
}

export function getSpaceMat(dim: boolean): SpaceMat {
  return {
    edge: dim ? 'rgba(34, 38, 36, 0.62)' : 'rgba(24, 30, 28, 0.78)',
    grnTop: dim ? '#9ea49f' : '#b2c0b3',
    grnLit: dim ? '#89918b' : '#9aa89c',
    grnMid: dim ? '#6d7570' : '#748478',
    grnShade: dim ? '#4b524e' : '#4a574f',
    steelLit: dim ? '#bfc5c9' : '#dae3e8',
    steelMid: dim ? '#8e969b' : '#96a5ae',
    gunMid: dim ? '#565c60' : '#4a545b',
    gunDark: dim ? '#373b3d' : '#262d31',
    amberLit: dim ? '#cbbd8f' : '#f1c75b',
    amberMid: dim ? '#b39e68' : '#dfa538',
    amberShade: dim ? '#7d6f49' : '#9e6d1c',
    cyanGlow: dim ? '#94b5bc' : '#6ce5fc',
    slabTop: dim ? '#a8a9a3' : '#c4c5be',
    slabMid: dim ? '#8b8c87' : '#a2a49d',
    slabShade: dim ? '#6a6b67' : '#7c7e79',
    voidDark: dim ? '#0d1012' : '#0a0d0f',
    regolithLit: dim ? '#b9b4a8' : '#d6cfc0',
    regolithMid: dim ? '#9a958a' : '#b6afa0',
    regolithShade: dim ? '#716d65' : '#8b8578',
    // 舱段瓷白：比甲板钢灰（#7c8592）亮两档，靠明度分层而不是靠描边
    hullTop: dim ? '#c9cdcf' : '#eaeff1',
    hullLit: dim ? '#b8bdc0' : '#d6dee2',
    hullMid: dim ? '#9aa0a4' : '#b4bfc5',
    hullShade: dim ? '#787d81' : '#8e9aa1',
    panelDark: dim ? '#2b3440' : '#1f2a35',
    panelMid: dim ? '#404c5a' : '#3a4a58',
  };
}

/* =========================================================================
   三、组件 A · 掘进平台（5 个复用：4 座火箭井 + 导弹井）
   ========================================================================= */

/**
 * 井口样式：决定台面上那个"洞"长什么样。
 * - `rocket`  火箭井：洞里有蓝色反光和一圈井盖环，井盖掀在半边
 * - `cold`    冷发射井（导弹）：洞是黑的，四角有撑出地面的"冷弹发"连杆
 * - `hatch`   封闭井盖（未装填）：一块带十字警示的钢板盖严
 */
export type HatchStyle = 'rocket' | 'cold' | 'hatch';

export interface DigPlatformOpts {
  /** 占地边长（1 或 2）。**决定一切尺寸**：2×2 的井要画满两格 */
  footprint: 1 | 2;
  /** 台面外形：方正的场地坪 / 圆形基坑 / 矩形长坪 */
  shape: 'square' | 'round' | 'long';
  /** 台面材质：混凝土场地 / 军绿装甲板 */
  surface: 'concrete' | 'armor';
  /** 井口位置（相对台心的偏移，已按 footprint 缩放好，直接给局部坐标） */
  hatch?: readonly [number, number];
  /** 井口尺寸倍率，默认 1（1 倍 = 按 1×1 的尺度，2×2 会自动乘 footprint） */
  hatchScale?: number;
  hatchStyle: HatchStyle;
  /** 维护桁架：台面周围立一圈钢架（大型井才用） */
  gantry: boolean;
  /** 台面四周拉警示黄危险条纹（导弹井用，和导弹主题呼应） */
  hazardStripes: boolean;
}

/**
 * 画一整块掘进平台。
 *
 * 这是本文件里复用率最高的一个组件：**五座井的花费差别几乎全在"上面立什么"**，
 * 而"下面这块场子"长得一模一样。差异只靠这几个参数表达——
 *
 *    火箭井  = 平台(方/混凝土) + 火箭井口 + 竖着的火箭
 *    导弹井  = 平台(方/混凝土, 黄条纹) + 冷发射井口
 *    大型井  = 平台(圆或长/装甲板) + 维护桁架 + 火箭井口
 *
 * ── 尺寸口径（2026-12-03 第 1 期返工，用户实机反馈"太小了"）──
 *
 * 先记住一条：**渲染层不会因为 `footprint: 2` 就把模型放大**。
 * `angled-board.ts` 只是把锚点挪到 `unit.x + footprint/2`（两格中心），
 * 画多大完全由画法自己决定。上一版按 1×1 的 ±13 画，
 * 结果井宽 35.2，只占两格菱形宽（76）的 **46%**；
 * 而 era6/era7 的 1×1 建筑都占到 **76%**，所以实机看着和民兵差不多大。
 *
 * 现在的口径：**画满自己那一块地**。
 *
 * | 占地 | 台面半宽 a | 台面半高 b | 换算到像素（一格 26.9） |
 * |---|---|---|---|
 * | 1×1 | 13.4 | 6.6 | 宽 19px（占一格 71%） |
 * | 2×2 | 32.0 | 16.0 | 宽 45px（占两格 84%）——和 1×1 建筑的 76% 同档 |
 *
 * 为什么不取 38（正好两格）：菱形顶角会顶到隔壁格上去，
 * 2×2 的井和相邻格子的建筑会叠在一起。32 是"铺满但不越界"的数。
 */
export function paintDigPlatform(
  ctx: CanvasRenderingContext2D,
  pal: { mid: string; lit: string; shade: string },
  m: SpaceMat,
  o: DigPlatformOpts,
): void {
  const k = o.footprint / 2 + 0.5; // 1×1 → 1.0；2×2 → 1.5
  const a = 21.33 * k; // 菱形横向半宽：1×1 → 13.4；2×2 → 32.0
  const b = 10.67 * k; // 菱形纵向半高：1×1 → 6.6；2×2 → 16.0
  const thick = 2.3 * k; // 台面厚度（侧面竖条）

  const [hx, hy] = o.hatch ?? [0, 0];
  const hs = (o.hatchScale ?? 1) * k;

  shadow(ctx, 1.2 * k, 3.0 * k, 14.2 * k, 4.8 * k);

  // ── 台面本体：三个面 = 顶面亮、两侧面暗 ──
  const top = o.surface === 'armor' ? m.grnLit : m.slabTop;
  const left = o.surface === 'armor' ? m.grnMid : m.slabMid;
  const right = o.surface === 'armor' ? m.grnShade : m.slabShade;

  /** 方场坪：菱形俯视（西北受光，右上最亮、左下最暗） */
  const squareFace = (inset: number, fill: string, stroke?: string) => {
    const ia = a - inset;
    const ib = b - inset * 0.5;
    poly(ctx, [[0, -ib], [ia, 0], [0, ib], [-ia, 0]], fill, stroke);
  };

  if (o.shape === 'square') {
    // 侧面厚度（先画两个侧面，再压上顶面，形成"厚板"感）
    poly(ctx, [[-a, 0], [0, b], [0, b + thick], [-a, thick]], left, m.edge, 0.7);
    poly(ctx, [[a, 0], [0, b], [0, b + thick], [a, thick]], right, m.edge, 0.7);
    squareFace(0, top, m.edge);
  } else if (o.shape === 'round') {
    // 圆形基坑：先把桶身画成一段"厚壁"，再压上顶面圆
    poly(ctx, [[-a, 0], [a, 0], [a * 0.94, thick * 1.5], [-a * 0.94, thick * 1.5]], right, m.edge, 0.7);
    ring(ctx, 0, thick * 0.98, a, b, right, m.edge, 0.7);
    ring(ctx, 0, -thick * 0.26, a, b, top, m.edge, 0.7);
  } else {
    // 矩形长坪（横向铺开，适合 2×2 的宽设备）
    poly(ctx, [[-a * 1.12, 0], [0, b * 1.12], [a * 1.12, 0], [0, -b * 1.12]], top, m.edge, 0.7);
  }

  // ── 台面纹理：装甲板用斜缝，混凝土用伸缩缝 ──
  if (o.surface === 'armor') {
    for (let i = -2; i <= 2; i++) {
      seg(ctx, i * 5.2 * k - 3.8 * k, -1.8 * k + Math.abs(i) * 0.7 * k, i * 5.2 * k + 3.8 * k, 1.8 * k - Math.abs(i) * 0.7 * k, m.grnShade, 0.45);
    }
  } else {
    seg(ctx, -a * 0.68, -1.1 * k, a * 0.68, -1.1 * k, m.slabShade, 0.42);
    seg(ctx, 0, -b * 0.68, 0, b * 0.62, m.slabShade, 0.42);
  }

  // ── 警示黄危险条纹（沿台面两侧斜坡，斜 45°） ──
  if (o.hazardStripes) {
    for (const side of [1, -1] as const) {
      for (let i = 0; i < 5; i++) {
        const t = (i - 2) * 4.0 * k;
        seg(
          ctx,
          side * a * 0.82 + t * 0.28,
          -2.0 * k + Math.abs(t) * 0.10,
          side * a * 0.82 + t * 0.28 + 2.2 * k * side,
          1.1 * k - Math.abs(t) * 0.10,
          m.amberMid,
          1.4 * k,
        );
      }
    }
  }

  // ── 阵营识别：台面一侧一条短色带（面积小，照 era6 坦克的量级） ──
  poly(ctx, [[-a * 0.76, 2.0 * k], [-a * 0.36, 4.0 * k], [-a * 0.25, 2.9 * k], [-a * 0.65, 0.9 * k]], pal.mid);
  poly(ctx, [[-a * 0.74, 1.9 * k], [-a * 0.55, 2.9 * k], [-a * 0.49, 2.2 * k], [-a * 0.68, 1.2 * k]], pal.lit);

  // ── 维护桁架：台面四角立钢柱，顶上连一圈横梁 ──
  if (o.gantry) {
    const posts: Array<readonly [number, number]> = [
      [-a * 0.82, 0.4 * k],
      [-a * 0.30, b * 0.82],
      [a * 0.70, 1.4 * k],
      [a * 0.18, -b * 0.66],
    ];
    const topY = -13.6 * k;
    for (const [px, py] of posts) {
      seg(ctx, px, py, px, topY, m.steelMid, 1.5 * k);
      seg(ctx, px, py, px, topY, m.steelLit, 0.6 * k);
    }
    for (let i = 0; i < posts.length; i++) {
      const p1 = posts[i]!;
      const p2 = posts[(i + 1) % posts.length]!;
      seg(ctx, p1[0], topY, p2[0], topY - (p2[1] - p1[1]) * 0.26, m.steelMid, 1.2 * k);
    }
  }

  // ── 井口（最后画，因为它在台面之上、井上建筑之下） ──
  paintHatch(ctx, m, hx, hy, o.hatchStyle, hs);
}

/**
 * 井口本体。三种样式共用同一个"外环 + 内部"，只改环里塞什么：
 *
 * - `rocket`：环内是浅色井壁 + 一台陷在井里的火箭底部的蓝光，井盖掀到半边
 * - `cold`  ：环内是全黑（深井），四角伸出冷弹发撑杆
 * - `hatch` ：环上一块完整钢盖，画十字
 */
export function paintHatch(
  ctx: CanvasRenderingContext2D,
  m: SpaceMat,
  hx: number,
  hy: number,
  style: HatchStyle,
  scale = 1,
): void {
  const rx = 4.6 * scale;
  const ry = 2.3 * scale;

  // 井口外圈：一圈深色钢板环（三阶：外暗、中调、内亮）——三种样式共用
  ring(ctx, hx, hy, rx + 1.5, ry + 0.8, m.gunMid, m.edge, 0.5);
  ring(ctx, hx, hy, rx + 0.7, ry + 0.36, m.steelMid, m.edge, 0.42);

  if (style === 'cold') {
    // 洞是全黑的：太空里的深井
    ring(ctx, hx, hy, rx, ry, m.voidDark);
    // 冷弹发撑杆（四根，从洞口斜向外撑到台面）
    for (const [dx, dy] of [[-1, -0.55], [1, -0.55], [-1, 0.55], [1, 0.55]] as const) {
      seg(ctx, hx + dx * rx * 0.8, hy + dy * ry * 0.8, hx + dx * (rx + 3.4), hy + dy * (ry + 1.5), m.steelMid, 1.1);
      seg(ctx, hx + dx * (rx + 3.4), hy + dy * (ry + 1.5), hx + dx * (rx + 3.4), hy + dy * (ry + 1.5) - 1.6, m.amberMid, 1.0);
    }
    return;
  }

  if (style === 'hatch') {
    // 盖上：一块略大于洞的钢板，压一道十字警示
    ring(ctx, hx, hy, rx + 0.4, ry + 0.2, m.steelMid, m.edge, 0.55);
    ring(ctx, hx, hy, rx - 0.2, ry - 0.1, m.steelLit);
    seg(ctx, hx - rx + 0.6, hy, hx + rx - 0.6, hy, m.amberMid, 1.0);
    seg(ctx, hx, hy - ry + 0.4, hx, hy + ry - 0.4, m.amberMid, 1.0);
    return;
  }

  // rocket：井内有反光（仰头看进去能看到一点天光的蓝），井盖掀在西北半边
  ring(ctx, hx, hy, rx, ry, m.gunDark);
  ring(ctx, hx, hy - 0.3, rx * 0.72, ry * 0.6, m.cyanGlow);
  // 掀开的井盖：两片，各占一半，向外翻
  poly(
    ctx,
    [[hx - rx, hy - 0.2], [hx - 0.6, hy - ry - 0.4], [hx - 0.2, hy + 0.6], [hx - rx + 1.0, hy + ry * 0.8]],
    m.gunMid,
    m.edge,
    0.5,
  );
  poly(
    ctx,
    [[hx + rx, hy - 0.2], [hx + 0.6, hy - ry - 0.4], [hx + 0.2, hy + 0.6], [hx + rx - 1.0, hy + ry * 0.8]],
    m.steelMid,
    m.edge,
    0.5,
  );
  // 铰链
  for (const dx of [-1, 1] as const) {
    seg(ctx, hx + dx * rx * 0.75, hy - ry * 0.5, hx + dx * rx * 0.9, hy - ry * 0.7, m.steelLit, 0.7);
  }
}

/* =========================================================================
   四、组件 B · 竖立的火箭（4 座火箭井的"高度分级"就靠它）
   ========================================================================= */

export interface RocketOpts {
  /** 高度档：小（轻）/ 中 / 大（重）/ 特大（高级） */
  tier: 'light' | 'mid' | 'heavy' | 'adv';
  /** 底部中心（局部坐标） */
  x: number;
  y: number;
  /** 单发 / 多发的助推器数量（0 = 无助推，只画主箭体） */
  boosters: 0 | 2 | 4;
  /** 整体倍率，默认 1。2×2 的井给 1.5，火箭才会跟着场地一起大 */
  scale?: number;
  /** 动态相位（缺省时 100% 静态原画） */
  sa?: SpaceAnim;
  dim?: boolean;
}

/** 箭体高度（像素）：档位越高越高，逐级约 1.35 倍。按 2×2 场地（半宽 26）定的 */
const ROCKET_H = { light: 26, mid: 33, heavy: 40, adv: 46 } as const;
const ROCKET_W = { light: 4.2, mid: 5.0, heavy: 6.2, adv: 6.8 } as const;

/**
 * 一枚竖立待发的火箭。
 */
export function paintRocket(ctx: CanvasRenderingContext2D, m: SpaceMat, pal: { mid: string; lit: string; shade: string }, o: RocketOpts): void {
  const s = o.scale ?? 1;
  const h = ROCKET_H[o.tier] * s;
  const w = ROCKET_W[o.tier] * s;
  const { x, y, sa } = o;
  const topY = y - h;

  // 低温液氧排气薄雾 + 底部待发暖光脉动
  if (sa?.active) {
    drawCryoVent(ctx, x, y + 0.4 * s, sa, s, o.dim);
    const glow = 0.22 + 0.14 * (0.5 + 0.5 * Math.sin(sa.t * 2.6));
    ring(ctx, x, y + 0.5 * s, w * (1.55 + 0.22 * sa.breath), w * (0.5 + 0.08 * sa.breath), `rgba(255, 190, 90, ${glow.toFixed(2)})`);
  } else {
    // 尾焰（静止待发：只有一点点底部的暖光，不是喷火）
    ring(ctx, x, y + 0.5 * s, w * 1.6, w * 0.52, 'rgba(255, 190, 90, 0.26)');
  }

  // 助推器（先画，被主箭体压住一半）
  if (o.boosters > 0) {
    const n = o.boosters / 2;
    for (let i = 0; i < n; i++) {
      const side = i === 0 ? -1 : 1;
      const bx = x + side * (w + 2.0 * s);
      const bh = h * 0.62;
      poly(ctx, [[bx - 2.1 * s, y], [bx + 2.1 * s, y], [bx + 2.1 * s, y - bh], [bx, y - bh - 3.0 * s], [bx - 2.1 * s, y - bh]], m.steelMid, m.edge, 0.5);
      seg(ctx, bx + side * 0.5 * s, y - bh * 0.72, bx + side * 0.5 * s, y - bh * 0.72 + 1.4 * s, m.amberMid, 1.8 * s);
    }
  }

  // 主箭体：三段（左受光面 / 中间调 / 右背光面），圆柱靠这三条竖带做出来
  poly(ctx, [[x - w, y], [x - w * 0.34, y], [x - w * 0.34, topY + w], [x - w, topY + w * 1.2]], m.steelLit, m.edge, 0.55);
  poly(ctx, [[x - w * 0.34, y], [x + w * 0.36, y], [x + w * 0.36, topY + w], [x - w * 0.34, topY + w]], m.steelMid);
  poly(ctx, [[x + w * 0.36, y], [x + w, y], [x + w, topY + w * 1.2], [x + w * 0.36, topY + w]], m.gunMid, m.edge, 0.5);

  // 尾裙（底部一圈略宽的裙板，让箭站得住）
  poly(ctx, [[x - w * 1.18, y], [x + w * 1.18, y], [x + w * 1.18, y - w * 0.7], [x - w * 1.18, y - w * 0.7]], m.gunMid, m.edge, 0.5);
  poly(ctx, [[x - w * 1.18, y - w * 0.7], [x - w * 0.34, y - w * 0.7], [x - w * 0.34, y - w * 1.1], [x - w * 1.18, y - w * 1.1]], m.steelMid);

  // 头锥
  poly(ctx, [[x - w, topY + w * 1.3], [x - w * 0.3, topY - w * 0.9], [x + w * 0.36, topY - w * 1.0], [x + w, topY + w * 1.3]], m.steelLit, m.edge, 0.55);
  poly(ctx, [[x + w * 0.1, topY + w * 1.2], [x + w * 0.36, topY - w * 1.0], [x + w, topY + w * 1.3]], m.gunMid);

  // 警示黄环带（档位越高越多）
  const bands = o.tier === 'light' ? 1 : o.tier === 'mid' ? 2 : 3;
  for (let i = 0; i < bands; i++) {
    const by = y - h * (0.26 + i * 0.18);
    poly(ctx, [[x - w, by], [x + w, by], [x + w, by - 1.8 * s], [x - w, by - 1.8 * s]], m.amberMid);
  }

  // 阵营色小标（只在箭体中部一条，一小块）
  poly(ctx, [[x - w * 0.3, y - h * 0.52], [x + w * 0.3, y - h * 0.52], [x + w * 0.3, y - h * 0.52 - 2.8 * s], [x - w * 0.3, y - h * 0.52 - 2.8 * s]], pal.mid);

  // 顶部青光电（传感器/信标）
  ring(ctx, x, topY - w * 0.55, w * 0.42, w * 0.3, m.cyanGlow);
  if (sa?.active) drawSpaceBeacon(ctx, x, topY - w * 0.55, w * 0.55, sa, m.cyanGlow, 0.15, o.dim);
}

/* =========================================================================
   五、组件 A 的成品：火箭发射井（第一步只画这一个，验收用）
   ========================================================================= */

export function paintRocketSilo(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  const sa = spaceAnim(opts);

  paintDigPlatform(ctx, pal, m, {
    footprint: 2,
    shape: 'square',
    surface: 'concrete',
    hatch: [1.0, -1.4],
    hatchStyle: 'rocket',
    gantry: false,
    hazardStripes: false,
  });

  // 四角压桩（把"场地"钉在地上，视觉上定住 2×2 的边界）
  for (const [px, py] of [[-25.0, -7.8], [25.0, -7.8], [-7.6, 13.2], [16.4, 12.2]] as const) {
    ring(ctx, px, py, 3.0, 1.45, m.steelMid, m.edge, 0.45);
    ring(ctx, px, py - 0.6, 1.6, 0.72, m.steelLit);
  }

  // 井里那枚火箭（按 2×2 场地配的尺寸，头几乎顶到点击区上沿）
  paintRocket(ctx, m, pal, { tier: 'mid', x: 1.0, y: -2.0, boosters: 0, sa, dim: opts.dim });

  // 左前控制厢（一间低矮的方房，带屏幕光）
  poly(ctx, [[-28.0, -5.0], [-19.0, -9.5], [-19.0, -17.5], [-28.0, -13.0]], m.grnLit, m.edge, 0.6);
  poly(ctx, [[-28.0, -13.0], [-19.0, -17.5], [-19.0, -20.8], [-28.0, -16.3]], m.grnShade, m.edge, 0.6);
  poly(ctx, [[-28.0, -5.0], [-19.0, -9.5], [-19.0, -9.5], [-28.0, -5.0]], m.grnMid);
  // 正面屏幕光 + 阵营门牌
  poly(ctx, [[-26.6, -7.0], [-20.4, -10.0], [-20.4, -11.8], [-26.6, -8.8]], m.cyanGlow);
  if (sa.active) drawSpaceBeacon(ctx, -23.5, -9.4, 2.2, sa, m.cyanGlow, 0.45, opts.dim);
  poly(ctx, [[-26.6, -11.0], [-20.4, -14.0], [-20.4, -15.0], [-26.6, -12.0]], pal.mid);

  // 右侧液压升降臂（服务塔的一半，斜靠在箭体边，待机轻微液压微调 + 塔顶警示灯）
  const towerX = 14.0;
  const armY = sa.active ? sa.breath * 0.55 : 0;
  seg(ctx, towerX, 4.6, towerX, -21.0, m.steelMid, 2.6);
  seg(ctx, towerX, 4.6, towerX, -21.0, m.steelLit, 0.9);
  seg(ctx, towerX, -20.4 + armY, towerX - 6.4, -15.0 + armY, m.steelMid, 1.8);
  ring(ctx, towerX, -21.6, 1.9, 0.95, m.amberMid, m.edge, 0.4);
  if (sa.active) drawSpaceBeacon(ctx, towerX, -21.6, 2.0, sa, m.amberLit, 0.7, opts.dim);
  // 塔底配重块
  poly(ctx, [[towerX - 3.0, 4.4], [towerX + 3.0, 4.4], [towerX + 3.0, 7.0], [towerX - 3.0, 7.0]], m.gunDark, m.edge, 0.5);

  // 场地标线：一条从井口通到东南角的白线（运输车道）
  seg(ctx, 5.0, 3.8, 24.0, 12.0, 'rgba(240, 244, 246, 0.50)', 2.2);
  seg(ctx, 5.0, 5.0, 23.0, 13.0, 'rgba(240, 244, 246, 0.26)', 1.3);
}

/* =========================================================================
   六、组件 C · 舱格骨架（空间站模块的公共底座，6+ 个复用）
   ========================================================================= */

/**
 * 画一个立在甲板上的舱段方箱。返回顶面中心（局部坐标），
 * 方便调用方往上堆天线、太阳能板、喷口这些零件。
 *
 * 为什么是"立体的方箱"而不是"平铺的场地"：
 * 空间站模块的规则是**一格一块甲板**（1×1），四周是虚空。
 * 如果画成摊平的台面，会和平铺的甲板糊成一片、看不出"上面有个东西"。
 * 所以统一用等轴测方箱：顶面菱形 + 左侧面 + 右侧面。
 *
 * 高度（`lift`）按模块分三档，从上往下看也能靠"多高"区分：
 * 低 6.5（贴甲板的扁箱子）/ 中 9.0（标准舱段）/ 高 12.0（大机器）。
 */
export interface HullBoxOpts {
  /** 半宽（横向），默认 11.4 —— 一格的 60%，留出边缝 */
  halfW?: number;
  /** 半深（纵向），默认 6.6 */
  halfD?: number;
  /** 高度（顶面抬起的像素数） */
  lift: number;
  /** 顶面：白色外壳 / 深色散热板 / 带分格线的板底座 */
  roof?: 'white' | 'dark' | 'grid';
  /** 侧面要不要画一圈水平加强筋 */
  ribs?: boolean;
  /** 是否画底部接触阴影 */
  shadowOn?: boolean;
}

export function paintHullBox(
  ctx: CanvasRenderingContext2D,
  m: SpaceMat,
  o: HullBoxOpts,
): readonly [number, number] {
  // 默认尺寸按 1×1 的格宽（38）配：半宽 13.4、半深 7.6 —— 占一格的 70%，
  // 和 era6/era7 的 1×1 建筑（宽 29、占 76%）同一档。
  // 上一版给 11.4，模型只有 22.8 宽（占 60%），站里的舱段看着像小零件。
  const a = o.halfW ?? 13.4;
  const b = o.halfD ?? 7.6;
  const h = o.lift;
  // 顶面四个角（菱形）：北、东、南、西
  const n: [number, number] = [0, -b - h];
  const e: [number, number] = [a, -h];
  const s: [number, number] = [0, b - h];
  const w: [number, number] = [-a, -h];
  // 地面四个角
  const eb: [number, number] = [a, 0];
  const sb: [number, number] = [0, b];
  const wb: [number, number] = [-a, 0];

  if (o.shadowOn !== false) shadow(ctx, 1.0, 2.2, a * 1.16, b * 0.86);

  // 左侧面（西→南，受光较少）
  poly(ctx, [w, s, sb, wb], m.hullMid, m.edge, 0.6);
  // 右侧面（东→南，背光更暗）
  poly(ctx, [e, s, sb, eb], m.hullShade, m.edge, 0.6);

  // 侧面加强筋
  if (o.ribs !== false) {
    for (const t of [0.34, 0.7]) {
      seg(ctx, w[0] * (1 - t), w[1] * (1 - t) + t * wb[1], s[0] * (1 - t) + t * sb[0], s[1] * (1 - t) + t * sb[1], m.hullShade, 0.5);
      seg(ctx, e[0] * (1 - t) + t * eb[0], e[1] * (1 - t), s[0] * (1 - t) + t * sb[0], s[1] * (1 - t) + t * sb[1], m.panelDark, 0.5);
    }
  }

  // 顶面：受光面，最亮
  const roofFill = o.roof === 'dark' ? m.panelMid : o.roof === 'grid' ? m.hullMid : m.hullLit;
  poly(ctx, [n, e, s, w], roofFill, m.edge, 0.66);
  // 顶面高光（西北角一块）
  poly(ctx, [n, [0, -b * 0.3 - h], [-a * 0.55, -h + b * 0.1], w], m.hullTop);

  if (o.roof === 'grid') {
    for (const t of [0.33, 0.66]) {
      seg(
        ctx,
        n[0] + (w[0] - n[0]) * t, n[1] + (w[1] - n[1]) * t,
        s[0] + (e[0] - s[0]) * t, s[1] + (e[1] - s[1]) * t,
        m.panelMid, 0.45,
      );
    }
  }

  return [0, -h];
}

/* =========================================================================
   七、组件 D · 太阳能板 / 散热鳍（太阳能舱 + 各处小天线）
   ========================================================================= */

export interface SolarWingOpts {
  /** 从哪个点伸出（局部坐标） */
  x: number;
  y: number;
  /** 朝哪个方向 */
  dir: 'right' | 'left' | 'up';
  /** 板长 */
  len: number;
  /** 板宽 */
  width: number;
  /** 分几格 */
  cells: number;
  /** 是否画支架 */
  mast?: boolean;
}

/**
 * 一块太阳能板（或散热鳍）。
 *
 * 太空的辨识点几乎全在这些"片"上：一组深蓝近黑的电池片 + 亮青色栅线。
 * 画成平行四边形、跟着等轴测走（向东南压扁），**不要画成正立的矩形**——
 * 立正的板会像一张贴纸贴在格子上。
 */
export function paintSolarWing(ctx: CanvasRenderingContext2D, m: SpaceMat, o: SolarWingOpts): void {
  const { x, y, dir, len, width, cells } = o;
  // 方向向量（等轴测：右下、左下、正上）
  const dv: Record<SolarWingOpts['dir'], readonly [number, number]> = {
    right: [0.86, 0.5],
    left: [-0.86, 0.5],
    up: [0, -1],
  };
  const [dx, dy] = dv[dir];
  const px = -dy;
  const py = dx;

  if (o.mast !== false) seg(ctx, x, y, x + dx * len * 0.18, y + dy * len * 0.18, m.steelMid, 1.2);

  const x0 = x + dx * len * 0.12;
  const y0 = y + dy * len * 0.12;
  const x1 = x + dx * len;
  const y1 = y + dy * len;
  const hw = width / 2;

  // 板身（深色电池片）
  poly(
    ctx,
    [
      [x0 + px * hw, y0 + py * hw],
      [x1 + px * hw, y1 + py * hw],
      [x1 - px * hw, y1 - py * hw],
      [x0 - px * hw, y0 - py * hw],
    ],
    m.panelDark,
    m.edge,
    0.55,
  );

  // 栅格线：沿板长方向切 cells 格
  for (let i = 1; i < cells; i++) {
    const t = i / cells;
    const cx = x0 + (x1 - x0) * t;
    const cy = y0 + (y1 - y0) * t;
    seg(ctx, cx + px * hw, cy + py * hw, cx - px * hw, cy - py * hw, m.panelMid, 0.45);
  }
  // 亮青栅线（受光那条边）
  seg(ctx, x0 + px * hw * 0.62, y0 + py * hw * 0.62, x1 + px * hw * 0.62, y1 + py * hw * 0.62, m.cyanGlow, 0.55);
}

/* =========================================================================
   八、其余三座火箭井 + 导弹井（组件 A / B 换参数）
   ========================================================================= */

/**
 * 小型火箭发射井（`rocket_silo_light` · 340 金 · **1×1** · 时代 6 · 发 1 装 1）。
 *
 * 定位是"紧凑版"：占地一格，场地压成小圆基坑，火箭用最矮一档。
 * 它和高级井（同为 1×1）的区分在**箭的大小 + 有没有桁架/设备**——
 * 一眼看得出哪个更贵。
 */
export function paintSiloLight(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  const sa = spaceAnim(opts);
  paintDigPlatform(ctx, pal, m, {
    footprint: 1,
    shape: 'round',
    surface: 'concrete',
    hatch: [0, -0.6],
    hatchStyle: 'rocket',
    gantry: false,
    hazardStripes: false,
  });
  paintRocket(ctx, m, pal, { tier: 'light', x: 0.4, y: -1.6, boosters: 0, scale: 0.72, sa, dim: opts.dim });
  // 贴边一间小控制箱
  poly(ctx, [[-11.6, -2.2], [-7.4, -4.2], [-7.4, -7.4], [-11.6, -5.4]], m.grnLit, m.edge, 0.55);
  poly(ctx, [[-10.8, -3.4], [-8.2, -4.6], [-8.2, -5.6], [-10.8, -4.4]], m.cyanGlow);
  if (sa.active) drawSpaceBeacon(ctx, -9.5, -4.5, 1.3, sa, m.cyanGlow, 0.35, opts.dim);
}

export function paintSiloHeavy(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  const sa = spaceAnim(opts);
  paintDigPlatform(ctx, pal, m, {
    footprint: 2,
    shape: 'square',
    surface: 'armor',
    hatch: [0, -1.4],
    hatchStyle: 'rocket',
    gantry: true,
    hazardStripes: false,
  });
  paintRocket(ctx, m, pal, { tier: 'heavy', x: 0, y: -3.0, boosters: 4, sa, dim: opts.dim });
  // 前置两只躺着的燃料罐（暗示"装 5 个人"的运力）
  for (const tx of [-15.0, 13.0] as const) {
    ring(ctx, tx, 5.6, 4.6, 2.4, m.steelMid, m.edge, 0.5);
    ring(ctx, tx, 4.0, 4.6, 2.4, m.steelLit, m.edge, 0.5);
    poly(ctx, [[tx - 4.6, 4.0], [tx + 4.6, 4.0], [tx + 4.6, 5.6], [tx - 4.6, 5.6]], m.steelMid, m.edge, 0.5);
    seg(ctx, tx - 1.4, 4.2, tx + 1.4, 4.2, m.amberMid, 1.4);
  }
  if (sa.active) {
    drawCryoVent(ctx, -15.0, 4.4, sa, 0.55, opts.dim);
    drawCryoVent(ctx, 13.0, 4.4, sa, 0.55, opts.dim);
  }
  // 前沿黄条纹（重型设备场地，警告意味最强）
  for (let i = 0; i < 4; i++) {
    const t = (i - 1.5) * 5.2;
    seg(ctx, -26 + Math.abs(t) * 0.2 + t * 0.3, 8.2, -21 + Math.abs(t) * 0.2 + t * 0.3, 12.0, m.amberMid, 1.8);
  }
}

export function paintSiloAdvanced(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  const sa = spaceAnim(opts);
  paintDigPlatform(ctx, pal, m, {
    footprint: 1,
    shape: 'square',
    surface: 'armor',
    hatch: [0, -0.8],
    hatchStyle: 'rocket',
    gantry: false,
    hazardStripes: false,
  });
  paintRocket(ctx, m, pal, { tier: 'adv', x: 0, y: -1.4, boosters: 2, scale: 0.86, sa, dim: opts.dim });
  // 四角设备
  ring(ctx, -9.4, 1.2, 1.7, 0.9, m.amberMid, m.edge, 0.4);
  ring(ctx, 9.0, 0.4, 1.7, 0.9, m.amberMid, m.edge, 0.4);
  // 右侧数据塔（细杆 + 青顶灯脉动）
  seg(ctx, 9.6, -1.0, 9.6, -11.0, m.steelMid, 1.1);
  ring(ctx, 9.6, -11.4, 0.9, 0.5, m.cyanGlow);
  if (sa.active) drawSpaceBeacon(ctx, 9.6, -11.4, 1.4, sa, m.cyanGlow, 0.5, opts.dim);
  // 左侧控制屏
  poly(ctx, [[-11.4, -2.6], [-7.8, -4.4], [-7.8, -6.4], [-11.4, -4.6]], m.cyanGlow, m.edge, 0.4);
  if (sa.active) drawSpaceBeacon(ctx, -9.6, -4.5, 1.3, sa, m.cyanGlow, 0.2, opts.dim);
}

export function paintMissileSilo(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  const sa = spaceAnim(opts);
  paintDigPlatform(ctx, pal, m, {
    footprint: 1,
    shape: 'square',
    surface: 'concrete',
    hatch: [0, -0.8],
    hatchStyle: 'cold',
    hatchScale: 1.15,
    gantry: false,
    hazardStripes: true,
  });
  if (sa.active) {
    drawCryoVent(ctx, 0, -0.6, sa, 0.68, opts.dim);
    drawSpaceBeacon(ctx, -8.5, -2.8, 1.3, sa, m.amberLit, 0.0, opts.dim);
    drawSpaceBeacon(ctx, 8.5, -2.8, 1.3, sa, m.amberLit, 0.5, opts.dim);
  }
  // 井边待发的一枚短导弹
  paintRocket(ctx, m, pal, { tier: 'light', x: 7.2, y: -2.2, boosters: 0, scale: 0.62, sa, dim: opts.dim });
  // 侧面发射控制箱
  poly(ctx, [[-11.8, 0.2], [-8.4, -1.4], [-8.4, -3.6], [-11.8, -2.0]], m.grnLit, m.edge, 0.5);
  poly(ctx, [[-11.2, -0.8], [-9.0, -1.8], [-9.0, -2.6], [-11.2, -1.6]], m.cyanGlow);
}

/* =========================================================================
   九、六个"桁架舱格"模组（组件 C 换参数 + 各挂一件东西）
   ========================================================================= */

export function paintStationSolar(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  const sa = spaceAnim(opts);

  // 铺在甲板上的薄板：菱形，占满一格（半宽 16.4、半深 9.4 —— 一格是 38×19 的菱形）
  const a = 16.4;
  const b = 9.4;
  const th = 2.4;

  // 侧面厚度（薄薄一条，只给东南两边——受光在西边，看不到西侧壁）
  poly(ctx, [[-a, 0], [0, b], [0, b + th], [-a, th]], m.panelMid, m.edge, 0.6);
  poly(ctx, [[a, 0], [0, b], [0, b + th], [a, th]], m.panelDark, m.edge, 0.6);

  // 深色铝边框（比板面大一圈，把板托出来）
  poly(ctx, [[0, -b], [a, 0], [0, b], [-a, 0]], m.steelMid, m.edge, 0.7);
  // 板面（真实太阳能板的深蓝近黑）
  const ia = a - 1.6;
  const ib = b - 1.5;
  poly(ctx, [[0, -ib], [ia, 0], [0, ib], [-ia, 0]], m.panelDark, m.edge, 0.5);

  // 电池片格线：沿两个斜向各切三刀，切出 4×3 的小片
  for (let i = 1; i <= 3; i++) {
    const t = i / 4;
    const x0 = -ia + ia * t;
    const y0 = -ib * t;
    const x1 = ia * t;
    const y1 = ib - ib * t;
    seg(ctx, x0, y0, x1, y1, m.panelMid, 0.55);
  }
  for (let i = 1; i <= 2; i++) {
    const t = i / 3;
    const x0 = ia * (1 - t);
    const y0 = -ib * (1 - t);
    const x1 = -ia * (1 - t);
    const y1 = ib * (1 - t);
    seg(ctx, x0, y0, x1, y1, m.panelMid, 0.55);
  }

  // 受光的西北半边提亮（动态下掠过光伏阵列流动反光波！）
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 3; c++) {
      const cx = -ia * 0.5 + ia * 0.34 * c + ia * 0.12;
      const cy = -ib * 0.5 + ib * 0.3 * r + ib * 0.2;
      if (sa.active) {
        const wave = 0.45 + 0.55 * Math.sin(sa.t * 2.2 - c * 0.9 - r * 0.6);
        ctx.save();
        ctx.globalAlpha = 0.45 + 0.55 * wave;
        seg(ctx, cx, cy, cx + 2.4, cy + 1.2, m.cyanGlow, 0.65 + 0.35 * wave);
        ctx.restore();
      } else {
        seg(ctx, cx, cy, cx + 2.4, cy + 1.2, m.cyanGlow, 0.7);
      }
    }
  }

  // 接线盒（板子东南角一只小方盒）+ 电缆
  poly(ctx, [[ia * 0.66, ib * 0.22], [ia * 0.86, ib * 0.12], [ia * 0.86, ib * 0.02], [ia * 0.66, ib * 0.12]], m.steelMid, m.edge, 0.45);
  seg(ctx, ia * 0.76, ib * 0.07, ia * 1.02, ib * 0.22, m.gunDark, 1.2);
  if (sa.active) drawSpaceBeacon(ctx, ia * 0.76, ib * 0.12, 1.1, sa, m.cyanGlow, 0.1, opts.dim);

  // 阵营色标：西南边一小段铝框刷成阵营色
  seg(ctx, -a * 0.92, b * 0.06, -a * 0.5, b * 0.42, pal.mid, 2.4);
}

export function paintStationLife(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  const sa = spaceAnim(opts);
  shadow(ctx, 1.0, 2.2, 12.4, 5.0);

  const rx = 13.0;
  const ry = 6.6;
  const h = 15.0;

  // 罐身：左右两半（受光/背光）
  poly(ctx, [[-rx, 0], [0, ry], [0, ry - h], [-rx, -h]], m.hullMid, m.edge, 0.62);
  poly(ctx, [[rx, 0], [0, ry], [0, ry - h], [rx, -h]], m.hullShade, m.edge, 0.62);
  // 底口与顶口
  ring(ctx, 0, 0, rx, ry, m.hullShade, m.edge, 0.55);
  ring(ctx, 0, -h, rx, ry, m.hullLit, m.edge, 0.6);
  // 顶面受光高光
  ring(ctx, 0, -h, rx * 0.7, ry * 0.66, m.hullTop);

  // 两道警示黄环（"密封/压力容器"的语言）
  for (const t of [0.32, 0.62]) {
    const yy = -h * t;
    poly(ctx, [[-rx, yy], [0, yy + ry], [0, yy + ry - 2.0], [-rx, yy - 2.0]], m.amberMid);
    poly(ctx, [[rx, yy], [0, yy + ry], [0, yy + ry - 2.0], [rx, yy - 2.0]], m.amberShade);
  }
  // 阵营色带（罐身中部一条）
  poly(ctx, [[-rx, -h * 0.46], [0, -h * 0.46 + ry], [0, -h * 0.46 + ry - 1.8], [-rx, -h * 0.46 - 1.8]], pal.mid);

  // 顶部氧气循环风扇（动态下三叶连续旋转 + 青蓝循环微光！）
  ring(ctx, 0, -h - 2.4, 2.6, 1.3, m.steelMid, m.edge, 0.45);
  const fanRot = sa.active ? sa.t * 4.2 : 0.4;
  for (let i = 0; i < 3; i++) {
    const ang = (i / 3) * Math.PI * 2 + fanRot;
    seg(ctx, 0, -h - 2.4, Math.cos(ang) * 2.2, -h - 2.4 + Math.sin(ang) * 1.1, m.cyanGlow, 0.8);
  }
  if (sa.active) drawSpaceBeacon(ctx, 0, -h - 2.4, 2.2, sa, m.cyanGlow, 0.25, opts.dim);
  // 一根通到甲板的生命保障管
  seg(ctx, 4.8, -3.0, 8.4, -1.0, m.steelMid, 1.1);
}

export function paintStationThruster(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  const sa = spaceAnim(opts);

  const A = 11.6;
  const B = 5.4;
  const H = 7.6;

  // 机座（缩小，只占上半格，退成配角）
  paintHullBox(ctx, m, { lift: H, roof: 'dark', halfW: A, halfD: B, ribs: false });

  // 阵营色带（机座上一条）
  poly(ctx, [[-A, -6.2], [-A, -7.6], [0, -4.4], [0, -3.0]], pal.mid);

  const nozzle = (da: number, db: number, out: number, rN: number, rM: number) => {
    const wPt: [number, number] = [-A, -H];
    const hVec: [number, number] = [A, B];
    const vVec: [number, number] = [0, H];
    const a = 0.5 + da;
    const b = 0.5 + db;
    const sx = wPt[0] + hVec[0] * a + vVec[0] * b;
    const sy = wPt[1] + hVec[1] * a + vVec[1] * b;

    const rr = Math.hypot(A, B);
    const ux = -A / rr;
    const uy = B / rr;
    const nx = -uy;
    const ny = ux;

    const steps = 12;
    const left: Array<[number, number]> = [];
    const right: Array<[number, number]> = [];
    for (let i = 0; i <= steps; i++) {
      const k = i / steps;
      const r = rN + (rM - rN) * Math.pow(k, 1.9);
      const cx = sx + ux * out * k;
      const cy = sy + uy * out * k;
      left.push([cx + nx * r, cy + ny * r]);
      right.push([cx - nx * r, cy - ny * r]);
    }

    const bandPts = (k0: number, k1: number): Array<[number, number]> => {
      const pts: Array<[number, number]> = [];
      for (let i = 0; i <= steps; i++) {
        const dx = left[i]![0] + (right[i]![0] - left[i]![0]) * k0;
        const dy = left[i]![1] + (right[i]![1] - left[i]![1]) * k0;
        pts.push([dx, dy]);
      }
      for (let i = steps; i >= 0; i--) {
        const dx = left[i]![0] + (right[i]![0] - left[i]![0]) * k1;
        const dy = left[i]![1] + (right[i]![1] - left[i]![1]) * k1;
        pts.push([dx, dy]);
      }
      return pts;
    };

    // 外轮廓铺深色打底，保证边缘干净
    poly(ctx, [...left, ...[...right].reverse()], m.gunDark, m.edge, 0.7);
    poly(ctx, bandPts(0.0, 0.34), m.steelLit);
    poly(ctx, bandPts(0.34, 0.68), m.steelMid);
    poly(ctx, bandPts(0.68, 1.0), m.gunMid);

    // 起点处一圈法兰
    const fw = rN * 1.5;
    seg(ctx, sx + nx * fw, sy + ny * fw, sx - nx * fw, sy - ny * fw, m.panelDark, 1.6);

    const mx = sx + ux * out;
    const my = sy + uy * out;
    const rot = Math.atan2(uy, ux) - Math.PI / 2;

    // 口沿外缘（深色厚边）
    ctx.beginPath();
    ctx.ellipse(mx, my, rM, rM * 0.46, rot, 0, Math.PI * 2);
    ctx.fillStyle = m.gunDark;
    ctx.fill();
    ctx.strokeStyle = m.edge;
    ctx.lineWidth = 0.7;
    ctx.stroke();
    // 口内（暗）
    ctx.beginPath();
    ctx.ellipse(mx, my, rM * 0.82, rM * 0.36, rot, 0, Math.PI * 2);
    ctx.fillStyle = m.panelDark;
    ctx.fill();
    // 内壁受光的那一小半
    ctx.beginPath();
    ctx.ellipse(mx, my, rM * 0.82, rM * 0.36, rot, Math.PI * 1.05, Math.PI * 1.95);
    ctx.fillStyle = m.steelMid;
    ctx.fill();
    // 动态推力火焰脉动：喷口高频震颤热焰 + 淡青/橙白喷流锥
    const pulse = sa.active ? 1 + 0.16 * sa.flicker + 0.12 * sa.breath : 1;
    if (sa.active) {
      const plen = (4.8 + 1.8 * sa.flicker) * (rM / 4.8);
      poly(
        ctx,
        [
          [mx + nx * rM * 0.42, my + ny * rM * 0.42],
          [mx + ux * plen, my + uy * plen],
          [mx - nx * rM * 0.42, my - ny * rM * 0.42],
        ],
        'rgba(255, 165, 72, 0.46)',
      );
      poly(
        ctx,
        [
          [mx + nx * rM * 0.22, my + ny * rM * 0.22],
          [mx + ux * plen * 0.62, my + uy * plen * 0.62],
          [mx - nx * rM * 0.22, my - ny * rM * 0.22],
        ],
        'rgba(180, 240, 255, 0.72)',
      );
    }
    ctx.beginPath();
    ctx.ellipse(mx, my, rM * 0.52 * pulse, rM * 0.22 * pulse, rot, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 196, 110, 0.70)';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(mx, my, rM * 0.26 * pulse, rM * 0.11 * pulse, rot, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255, 252, 240, 0.92)';
    ctx.fill();
  };

  nozzle(-0.25, -0.01, 10.0, 1.9, 4.6);
  nozzle(0.25, 0.01, 11.0, 2, 5);

  // 顶部燃料管 + 阀门
  seg(ctx, 0, -H - B, 0, -H - B - 4.0, m.steelMid, 1.8);
  ring(ctx, 0, -H - B - 4.2, 2.2, 1.1, m.amberMid, m.edge, 0.45);
}

/**
 * 遥感模块（`station-remote` · 380 金 · 规则说它暂时不提供加成）。
 *
 * ── 2026-12-03 返工两次 ──
 *
 * 第一版和通讯模块**撞车**：都是"方箱 + 桅杆 + 一只碟"，只有角度不同，缩到一格分不出来。
 * 第二版改成"朝下看"（横躺筒 + 往下打光锥）→ 用户："**往下看还是比较难做，
 * 现在看着像看旁边**"。斜视图里"朝下"本来就没有视觉参照物，确实读不出来。
 *
 * **最终版（用户定的）**：**一具斜向上抬起的相机筒**。
 * 斜向上在斜视角里最清楚——筒口朝天、筒身明显往上翘，
 * 和"通讯那个直立的细桅杆 + 小碟"从**粗细、角度、长度**三方面都不一样。
 *
 * 结构：方箱基座 → 一只可俯仰的支架 → 一根**粗而长**的相机筒，朝左上斜上抬约 40° →
 * 筒口一圈亮边 + 青色镜片，筒身两道加强环，尾部散热鳍。
 */
export function paintStationRemote(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  const sa = spaceAnim(opts);
  paintHullBox(ctx, m, { lift: 7.6, roof: 'white', halfW: 13.0, halfD: 7.4 });

  // 可俯仰的支架（从箱顶伸出一段，相机筒架在它顶端）
  const pivX = 1.0;
  const pivY = -12.2;
  seg(ctx, pivX - 1.6, -7.6, pivX, pivY, m.steelMid, 2.2);
  seg(ctx, pivX + 1.6, -7.6, pivX, pivY, m.steelMid, 2.2);
  // 俯仰关节
  ring(ctx, pivX, pivY, 2.8, 1.6, m.steelMid, m.edge, 0.55);
  ring(ctx, pivX, pivY - 0.3, 1.4, 0.8, m.amberMid);

  // 相机筒：动态下绕关节平滑俯仰巡天扫描！
  const ang = -Math.PI * 0.60 + (sa.active ? sa.sway * 0.14 : 0);
  const ux = Math.cos(ang);
  const uy = Math.sin(ang);
  const R = 3.6;
  const tailX = pivX;
  const tailY = pivY;
  const headX = pivX + ux * 10.6;
  const headY = pivY + uy * 10.6;

  // 筒身
  seg(ctx, tailX, tailY, headX, headY, m.gunMid, R * 2);
  seg(ctx, tailX + R * 0.5 * uy, tailY - R * 0.5 * ux, headX + R * 0.5 * uy, headY - R * 0.5 * ux, m.steelLit, 1.8);
  seg(ctx, tailX - R * 0.7 * uy, tailY + R * 0.7 * ux, headX - R * 0.7 * uy, headY + R * 0.7 * ux, m.panelDark, 1.2);

  // 筒身两道加强环
  for (const t of [0.3, 0.62]) {
    const px = tailX + (headX - tailX) * t;
    const py = tailY + (headY - tailY) * t;
    seg(ctx, px + R * 0.95 * uy, py - R * 0.95 * ux, px - R * 0.95 * uy, py + R * 0.95 * ux, m.panelDark, 1.5);
  }

  // 筒口：一圈亮边 + 中间青色镜片 + 光学扫描微光
  ring(ctx, headX, headY, R * 1.16, R * 1.0, m.steelLit, m.edge, 0.65);
  ring(ctx, headX, headY, R * 0.72, R * 0.6, m.cyanGlow, m.panelDark, 0.45);
  if (sa.active) drawSpaceBeacon(ctx, headX, headY, R * 0.85, sa, m.cyanGlow, 0.2, opts.dim);
  // 遮光罩
  poly(
    ctx,
    [[headX - R * 1.1, headY - R * 0.7], [headX + R * 1.1, headY + R * 0.1], [headX - R * 0.6, headY + R * 0.9], [headX - R * 1.4, headY - R * 0.1]],
    m.gunDark,
    m.edge,
    0.5,
  );

  // 尾部散热鳍
  for (let i = 0; i < 3; i++) {
    const fx = tailX - ux * (2.0 + i * 1.6);
    const fy = tailY - uy * (2.0 + i * 1.6);
    seg(ctx, fx, fy - 2.2, fx - uy * 3.2, fy + ux * 3.2, m.steelMid, 1.0);
  }

  // 阵营色标
  poly(ctx, [[-13.0, -3.4], [-13.0, -4.8], [0, -1.4], [0, 0]], pal.mid);
}

function paintLabBase(ctx: CanvasRenderingContext2D, m: SpaceMat, pal: { mid: string; lit: string; shade: string }): void {
  paintHullBox(ctx, m, { lift: 10.0, roof: 'white', halfW: 13.0, halfD: 7.4 });
  poly(ctx, [[-10.4, -3.2], [-10.4, -4.6], [0, -1.4], [0, 0]], pal.mid);
  ring(ctx, -3.0, -10.6, 2.4, 1.2, m.hullMid, m.edge, 0.45);
}

export function paintStationLabGravity(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  const sa = spaceAnim(opts);
  paintLabBase(ctx, m, pal);

  const cx = 0.6;
  const cy = -10.6;

  // 外环筒壁
  ring(ctx, cx, cy, 9.8, 5.0, m.steelMid, m.edge, 0.65);
  ring(ctx, cx, cy - 1.4, 9.8, 4.9, m.steelLit, m.edge, 0.6);
  ring(ctx, cx, cy - 1.4, 8.0, 3.9, m.gunMid);

  // 三根粗辐条（动态下离心机连续匀速旋转！）
  const spin = sa.active ? sa.t * 2.4 : 0.5;
  for (let i = 0; i < 3; i++) {
    const ang = (i / 3) * Math.PI * 2 + spin;
    seg(ctx, cx, cy - 1.4, cx + Math.cos(ang) * 8.6, cy - 1.4 + Math.sin(ang) * 4.0, m.steelLit, 2.0);
  }
  // 中心轴
  ring(ctx, cx, cy - 1.4, 2.2, 1.1, m.cyanGlow, m.panelDark, 0.5);
  if (sa.active) drawSpaceBeacon(ctx, cx, cy - 1.4, 2.6, sa, m.cyanGlow, 0.3, opts.dim);

  // 基座运行指示灯
  ring(ctx, -10.0, -4.2, 1.2, 0.6, m.amberMid, m.edge, 0.4);
  if (sa.active) drawSpaceBeacon(ctx, -10.0, -4.2, 1.4, sa, m.amberLit, 0.6, opts.dim);
}

export function paintStationLabMaterial(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  const sa = spaceAnim(opts);
  paintLabBase(ctx, m, pal);

  // 大试片
  poly(ctx, [[-11.6, -11.4], [3.2, -17.6], [12.6, -12.4], [-2.2, -6.2]], m.steelLit, m.edge, 0.7);
  poly(ctx, [[-11.6, -11.4], [-2.2, -6.2], [-2.2, -4.2], [-11.6, -9.4]], m.gunMid, m.edge, 0.6);
  poly(ctx, [[12.6, -12.4], [-2.2, -6.2], [-2.2, -4.2], [12.6, -10.4]], m.gunDark, m.edge, 0.6);
  for (let i = 1; i <= 3; i++) {
    const t = i / 4;
    seg(ctx, -11.6 + 13.4 * t + 2.0, -11.4 + 1.2 * t - 0.4, 3.2 + 9.4 * t + 2.0, -17.6 + 5.2 * t - 0.4, m.panelDark, 0.7);
  }
  for (const [px, py] of [[-10.4, -11.0], [2.6, -16.8], [11.6, -12.2], [-1.4, -6.8]] as const) {
    ring(ctx, px, py, 1.0, 0.5, m.steelMid, m.panelDark, 0.35);
  }

  // 方形熔炼炉（顶面东南角）
  poly(ctx, [[5.0, -8.6], [5.0, -14.2], [12.4, -10.6], [12.4, -5.0]], m.gunMid, m.edge, 0.6);
  poly(ctx, [[5.0, -14.2], [8.4, -15.8], [12.4, -14.0], [12.4, -10.6]], m.steelMid, m.edge, 0.55);
  // 炉口熔融暖光脉动 + 升腾微星
  const heatA = sa.active ? 0.65 + 0.25 * (0.5 + 0.5 * sa.flicker) : 0.75;
  poly(ctx, [[6.4, -9.6], [6.4, -12.2], [9.0, -11.0], [9.0, -8.4]], `rgba(255, 176, 88, ${heatA.toFixed(2)})`, m.edge, 0.45);
  if (sa.active) {
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const p = (sa.cycle * 1.4 + i / 3) % 1;
      const sx = 7.6 + Math.sin(p * Math.PI * 2 + i) * 1.4;
      const sy = -11.6 - p * 4.6;
      ctx.globalAlpha = Math.sin(p * Math.PI) * (opts.dim ? 0.45 : 0.85);
      ring(ctx, sx, sy, 0.65, 0.65, '#ffd480');
    }
    ctx.restore();
  }

  // 支住试片的小钢架
  seg(ctx, -4.0, -8.0, -4.0, -11.0, m.steelMid, 1.2);
}

export function paintStationComm(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  const sa = spaceAnim(opts);
  paintHullBox(ctx, m, { lift: 9.2, roof: 'white', halfW: 12.4, halfD: 7.0 });
  poly(ctx, [[-9.4, -3.0], [-9.4, -4.4], [0, -1.2], [0, 0.2]], pal.mid);

  // 主桅杆
  const mx = -1.0;
  seg(ctx, mx, -8.2, mx, -16.4, m.steelMid, 1.5);
  seg(ctx, mx, -8.2, mx, -16.4, m.steelLit, 0.5);
  // 顶部小碟
  ring(ctx, mx + 1.6, -16.0, 3.0, 1.4, m.hullLit, m.edge, 0.5);
  ring(ctx, mx + 1.6, -16.0, 1.6, 0.7, m.cyanGlow);
  if (sa.active) drawSpaceBeacon(ctx, mx + 1.6, -16.0, 1.8, sa, m.cyanGlow, 0.0, opts.dim);

  // 三圈动态向外扩散的通讯信号弧！
  if (sa.active) {
    ctx.save();
    for (let i = 0; i < 3; i++) {
      const p = (sa.cycle + i / 3) % 1;
      const r = 2.6 + p * 8.2;
      ctx.globalAlpha = Math.sin(p * Math.PI) * (opts.dim ? 0.55 : 0.92);
      ctx.beginPath();
      ctx.ellipse(mx + 1.0, -17.0, r, r * 0.5, 0, Math.PI * 1.1, Math.PI * 1.9);
      ctx.strokeStyle = m.cyanGlow;
      ctx.lineWidth = 0.85 - p * 0.4;
      ctx.stroke();
    }
    ctx.restore();
  } else {
    for (let i = 0; i < 3; i++) {
      const r = 3.4 + i * 2.6;
      ctx.beginPath();
      ctx.ellipse(mx + 1.0, -17.0, r, r * 0.5, 0, Math.PI * 1.1, Math.PI * 1.9);
      ctx.strokeStyle = m.cyanGlow;
      ctx.lineWidth = 0.7 - i * 0.12;
      ctx.stroke();
    }
  }
  // 横杆（双极天线）
  seg(ctx, mx - 3.4, -13.0, mx + 3.4, -13.0, m.steelMid, 1.0);
}

/* =========================================================================
   十、第 3 期：核心舱 + 三件特殊设备
   ========================================================================= */

export function paintStationCore(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  const sa = spaceAnim(opts);

  paintHullBox(ctx, m, { lift: 9.4, roof: 'white', halfW: 13.4, halfD: 7.6 });

  /* ── 1. 顶端贯通圆筒对接口 ── */
  const hx = 0.8;
  const hy = -10.8;
  poly(ctx, [[hx - 5.6, hy], [hx + 5.6, hy], [hx + 5.6, hy - 4.4], [hx - 5.6, hy - 4.4]], m.hullMid, m.edge, 0.55);
  ring(ctx, hx, hy, 5.6, 2.8, m.hullShade, m.edge, 0.55);
  ring(ctx, hx, hy - 4.4, 5.6, 2.8, m.hullLit, m.edge, 0.6);
  ctx.beginPath();
  ctx.ellipse(hx, hy - 4.4, 3.9, 1.95, 0, Math.PI, Math.PI * 2);
  ctx.fillStyle = m.panelDark;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(hx, hy - 4.4, 3.9, 1.95, 0, 0, Math.PI);
  ctx.fillStyle = m.hullMid;
  ctx.fill();
  // 口边的黄黑警示圈（动态下顺序巡闪青/黄引导光点）
  const activeIdx = sa.active ? Math.floor(sa.cycle * 6) % 6 : -1;
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    seg(
      ctx,
      hx + Math.cos(ang) * 4.7,
      hy - 4.4 + Math.sin(ang) * 2.4,
      hx + Math.cos(ang) * 5.4,
      hy - 4.4 + Math.sin(ang) * 2.75,
      i === activeIdx ? m.cyanGlow : m.amberMid,
      i === activeIdx ? 1.3 : 1.0,
    );
  }

  /* ── 2. 两条小建造机械臂（动态下柔缓微动作业）── */
  const arm = (
    sx: number, sy: number,
    j1x: number, j1y: number,
    j2x: number, j2y: number,
    side: 1 | -1,
  ) => {
    const flex = sa.active ? Math.sin(sa.t * 1.45 + (side > 0 ? 0 : 1.9)) : 0;
    const e1x = j1x + flex * 0.45 * side;
    const e1y = j1y - flex * 0.55;
    const e2x = j2x + flex * 0.9 * side;
    const e2y = j2y - flex * 0.95;
    seg(ctx, sx, sy, e1x, e1y, m.steelMid, 2.6);
    seg(ctx, sx, sy - 0.5, e1x, e1y - 0.5, m.steelLit, 0.9);
    ring(ctx, e1x, e1y, 1.9, 1.1, m.steelMid, m.edge, 0.5);
    ring(ctx, e1x, e1y - 0.25, 0.95, 0.55, m.amberMid);
    seg(ctx, e1x, e1y, e2x, e2y, m.steelMid, 2.1);
    seg(ctx, e1x, e1y - 0.4, e2x, e2y - 0.4, m.steelLit, 0.7);
    poly(ctx, [[e2x, e2y], [e2x + 3.4 * side, e2y - 2.0], [e2x + 4.0 * side, e2y - 0.8], [e2x + 0.8 * side, e2y + 1.2]], m.gunMid, m.edge, 0.5);
    poly(ctx, [[e2x + 0.4 * side, e2y + 0.9], [e2x + 3.8 * side, e2y + 2.6], [e2x + 3.0 * side, e2y + 3.6], [e2x - 0.5 * side, e2y + 2.0]], m.gunDark, m.edge, 0.5);
  };
  arm(10.6, -7.2, 14.6, -9.6, 17.4, -8.0, 1);
  arm(-10.6, -7.2, -14.2, -9.4, -16.0, -7.2, -1);

  /* ── 3. 小型观测相机筒（动态微幅巡扫）── */
  const pivX = 8.6;
  const pivY = -6.4;
  seg(ctx, pivX, -0.4, pivX, pivY, m.steelMid, 1.6);
  ring(ctx, pivX, pivY, 2.0, 1.1, m.steelMid, m.edge, 0.5);
  const cAng = -Math.PI * 0.66 + (sa.active ? sa.sway * 0.12 : 0);
  const cux = Math.cos(cAng);
  const cuy = Math.sin(cAng);
  const cLen = 6.4;
  const cR = 1.9;
  const cex = pivX + cux * cLen;
  const cey = pivY + cuy * cLen;
  seg(ctx, pivX, pivY, cex, cey, m.gunMid, cR * 2);
  seg(ctx, pivX + cR * 0.5 * cuy, pivY - cR * 0.5 * cux, cex + cR * 0.5 * cuy, cey - cR * 0.5 * cux, m.steelLit, 1.0);
  ring(ctx, cex, cey, cR * 1.2, cR * 1.0, m.steelLit, m.edge, 0.55);
  ring(ctx, cex, cey, cR * 0.68, cR * 0.55, m.cyanGlow);
  if (sa.active) drawSpaceBeacon(ctx, cex, cey, cR * 0.85, sa, m.cyanGlow, 0.55, opts.dim);

  // 方壳正面青色总控室观察带
  poly(ctx, [[-13.4, -3.6], [-13.4, -5.2], [0, -1.6], [0, 0]], m.cyanGlow);

  // 阵营色标
  poly(ctx, [[-13.4, -6.4], [-13.4, -7.8], [-4.0, -3.4], [-4.0, -2.0]], pal.mid);
}

export function paintStationCannon(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  const sa = spaceAnim(opts);
  paintHullBox(ctx, m, { lift: 8.6, roof: 'dark', halfW: 12.4, halfD: 7.0, ribs: false });

  // 基座上的回转台
  ring(ctx, 0, -8.6, 5.2, 2.6, m.steelMid, m.edge, 0.55);
  ring(ctx, 0, -9.2, 3.4, 1.7, m.steelLit);

  // 液压机械臂全关节运动学：待机微伏呼吸，攻击时猛然探出并猛合液压剪爆发电弧火花！
  const idleFlex = sa.active ? sa.breath * 0.7 : 0;
  const lunge = sa.strike * 6.8 - sa.aim * 2.4;
  const lift = -sa.aim * 2.6 + sa.strike * 1.8;
  const j0: [number, number] = [0, -9.6];
  const j1: [number, number] = [9.6 + lunge * 0.45 + idleFlex * 0.5, -4.4 + lift * 0.4 - idleFlex * 0.4];
  seg(ctx, j0[0], j0[1], j1[0], j1[1], m.steelMid, 4.2);
  seg(ctx, j0[0], j0[1] - 0.8, j1[0], j1[1] - 0.8, m.steelLit, 1.6);
  seg(ctx, 2.2, -8.2, 6.6 + lunge * 0.3, -5.8 + lift * 0.25, m.gunMid, 1.6);

  // 关节
  ring(ctx, j1[0], j1[1], 2.6, 1.5, m.steelMid, m.edge, 0.5);
  ring(ctx, j1[0], j1[1] - 0.4, 1.4, 0.8, m.amberMid);

  // 第二节臂
  const j2: [number, number] = [15.2 + lunge + idleFlex, -12.4 + lift - idleFlex * 0.6];
  seg(ctx, j1[0], j1[1], j2[0], j2[1], m.steelMid, 3.6);
  seg(ctx, j1[0], j1[1] - 0.7, j2[0], j2[1] - 0.7, m.steelLit, 1.3);

  // 末端液压剪（蓄力张大、出击瞬间咬合钳断！）
  const jawClamp = sa.active ? sa.strike * 2.1 - sa.aim * 0.9 + Math.sin(sa.t * 2.0) * 0.22 : 0;
  poly(
    ctx,
    [
      [j2[0], j2[1]],
      [j2[0] + 6.0, j2[1] - 3.4 + jawClamp],
      [j2[0] + 7.0, j2[1] - 1.6 + jawClamp],
      [j2[0] + 1.4, j2[1] + 1.6],
    ],
    m.gunMid,
    m.edge,
    0.55,
  );
  poly(
    ctx,
    [
      [j2[0] + 0.6, j2[1] + 1.2],
      [j2[0] + 6.6, j2[1] + 4.2 - jawClamp],
      [j2[0] + 5.4, j2[1] + 5.6 - jawClamp],
      [j2[0] - 0.8, j2[1] + 2.8],
    ],
    m.gunDark,
    m.edge,
    0.55,
  );
  seg(ctx, j2[0] + 1.6, j2[1] - 0.8 + jawClamp * 0.35, j2[0] + 5.4, j2[1] - 2.6 + jawClamp, m.steelLit, 0.7);
  drawSpaceFlash(ctx, j2[0] + 6.2, j2[1] + 1.0, sa, 3.6, '#ff9d36', '#fff9d6');

  // 阵营色标
  poly(ctx, [[-12.4, -4.0], [-12.4, -5.4], [0, -2.0], [0, -0.6]], pal.mid);
}

export function paintStationHatch(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  const sa = spaceAnim(opts);
  paintHullBox(ctx, m, { lift: 8.0, roof: 'white', halfW: 12.4, halfD: 7.0 });

  const hx = 1.0;
  const hy = -9.4;
  poly(ctx, [[hx - 5.2, hy], [hx + 5.2, hy], [hx + 5.2, hy - 4.0], [hx - 5.2, hy - 4.0]], m.hullMid, m.edge, 0.55);
  ring(ctx, hx, hy, 5.2, 2.6, m.hullShade, m.edge, 0.55);
  ring(ctx, hx, hy - 4.0, 5.2, 2.6, m.hullLit, m.edge, 0.6);
  ctx.beginPath();
  ctx.ellipse(hx, hy - 4.0, 3.6, 1.8, 0, Math.PI, Math.PI * 2);
  ctx.fillStyle = m.panelDark;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(hx, hy - 4.0, 3.6, 1.8, 0, 0, Math.PI);
  ctx.fillStyle = m.hullMid;
  ctx.fill();

  // 两条双向导轨（动态下流动出/入引导脉冲光点！）
  seg(ctx, hx + 5.4, hy - 1.2, hx + 10.8, hy + 2.0, m.amberMid, 1.8);
  seg(ctx, hx - 5.4, hy - 1.2, hx - 9.6, hy - 4.2, m.cyanGlow, 1.8);
  if (sa.active) {
    const pOut = sa.cycle;
    const pIn = 1 - sa.cycle;
    ring(ctx, hx + 5.4 + 5.4 * pOut, hy - 1.2 + 3.2 * pOut, 1.05, 0.65, '#fff0b2');
    ring(ctx, hx - 5.4 - 4.2 * pIn, hy - 1.2 - 3.0 * pIn, 1.05, 0.65, '#d8fcff');
  }

  // 筒边黄黑警示圈（动态循环高亮）
  const activeIdx = sa.active ? Math.floor(sa.cycle * 6) % 6 : -1;
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    seg(
      ctx,
      hx + Math.cos(ang) * 4.4,
      hy - 4.0 + Math.sin(ang) * 2.2,
      hx + Math.cos(ang) * 5.0,
      hy - 4.0 + Math.sin(ang) * 2.5,
      i === activeIdx ? m.cyanGlow : m.amberMid,
      i === activeIdx ? 1.3 : 1.0,
    );
  }

  // 阵营色标
  poly(ctx, [[-12.4, -4.2], [-12.4, -5.6], [0, -2.2], [0, -0.8]], pal.mid);
}

export function paintStationArmor(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  const sa = spaceAnim(opts);

  const a = 13.6;
  const b = 7.6;
  const h = 5.4;

  shadow(ctx, 1.0, 2.2, a * 1.16, b * 0.9);

  const n: [number, number] = [0, -b - h];
  const e: [number, number] = [a, -h];
  const s: [number, number] = [0, b - h];
  const w: [number, number] = [-a, -h];
  const eb: [number, number] = [a, 0];
  const sb: [number, number] = [0, b];
  const wb: [number, number] = [-a, 0];

  poly(ctx, [w, s, sb, wb], m.gunMid, m.edge, 0.62);
  poly(ctx, [e, s, sb, eb], m.gunDark, m.edge, 0.62);
  for (const t of [0.28, 0.56, 0.84]) {
    seg(ctx, -a, -h * t + b, 0, -h * t + b, m.voidDark, 0.6);
    seg(ctx, a, -h * t + b, 0, -h * t + b, m.voidDark, 0.6);
  }

  poly(ctx, [n, e, s, w], m.steelMid, m.edge, 0.7);
  poly(ctx, [n, [0, -b * 0.3 - h], [-a * 0.56, -h + b * 0.14], w], m.steelLit);

  seg(ctx, n[0], n[1], s[0], s[1], m.gunMid, 0.7);
  seg(ctx, w[0], w[1], e[0], e[1], m.gunMid, 0.7);
  // 四角螺栓（动态下依次微闪青蓝完整度自检灯，厚重不动如山）
  const corners = [n, e, s, w];
  for (let i = 0; i < corners.length; i++) {
    const p = corners[i]!;
    ring(ctx, p[0] * 0.62, p[1] * 0.62, 1.2, 0.6, m.gunDark, m.edge, 0.4);
    if (sa.active) drawSpaceBeacon(ctx, p[0] * 0.62, p[1] * 0.62, 0.9, sa, m.cyanGlow, i * 0.25, opts.dim);
  }

  poly(ctx, [[-a * 0.86, -h - b * 0.1], [a * 0.86, -h - b * 0.1], [a * 0.86, -h - b * 0.1 + 1.8], [-a * 0.86, -h - b * 0.1 + 1.8]], m.amberMid);
  poly(ctx, [[-a * 0.8, -h + b * 0.3], [-a * 0.5, -h + b * 0.14], [-a * 0.5, -h + b * 0.14 + 1.6], [-a * 0.8, -h + b * 0.3 + 1.6]], pal.mid);
}

/* =========================================================================
   十一、组件 H · 单兵宇航服（5 个人形兵种共用一套骨架）
   ========================================================================= */

/**
 * 宇航服外形参数。五个人靠这六项拉开差距，**骨架完全一样**。
 *
 * 尺寸参考：era6 的现代步兵高约 22，总高 21 像素左右。
 * 这里 `h` 是"总高倍率"，1.0 就对应 era6 那种量级。
 */
export interface SuitOpts {
  /** 整体身高倍率（1.0 ≈ era6 步兵那种大小）。轨道空天军给 1.32 */
  h: number;
  /** 头盔样式：圆罩 / 带短翼的大盔 / 双筒目镜 */
  helm: 'dome' | 'winged' | 'visor';
  /** 背包：小（生命维持）/ 大（含推进器）/ 无 */
  pack: 'small' | 'big' | 'none';
  /** 是否套外护甲板（在宇航服外面加一层硬板） */
  plates: boolean;
  /** 武器：无 / 工具钻 / 步枪 / 长枪 / 肩部发射器 */
  weapon: 'none' | 'drill' | 'rifle' | 'longrifle' | 'launcher';
  /** 是否加金色描边（最高级兵种） */
  goldTrim: boolean;
}

/** 宇航服的白 —— 比舱段更白，因为要站在各种背景上都跳出来 */
function suitMat(dim: boolean) {
  return {
    lit: dim ? '#cdd1d2' : '#f2f6f7',
    mid: dim ? '#b4b9bb' : '#d9e2e5',
    shade: dim ? '#8a8f91' : '#a8b4ba',
    visor: dim ? '#7fa3ad' : '#5fd2e8',
    visorDark: dim ? '#4e6a73' : '#2b7f95',
  };
}

/**
 * 画一名穿宇航服的士兵。原点在**双脚落地中心**。
 *
 * 为什么要参数化：五个人是"同一支部队的五个级别"，
 * 骨架一样才像一支部队；差别全在配件和体量上。
 * 这跟 era6 的 `drawModernTrooper(…, kneel)` 是同一个思路。
 */
export function paintSuit(
  ctx: CanvasRenderingContext2D,
  pal: { mid: string; lit: string; shade: string },
  m: SpaceMat,
  dim: boolean,
  o: SuitOpts,
  opts?: AngledUnitPaintOpts,
): void {
  const s = suitMat(dim);
  const k = o.h; // 身高倍率
  const edge = m.edge;
  const sa = opts ? spaceAnim(opts) : undefined;
  const active = Boolean(sa?.active);
  const facing = opts?.facing ?? 1;
  const march = opts?.march;

  ctx.save();
  if (active && facing !== 1) ctx.scale(facing, 1);
  ctx.scale(k, k);

  // ── 落地影（西北受光 → 影子在东南）──
  shadow(ctx, 1.2, 0.5, 4.0, 1.7);

  // ── 腿：静止原画 / 动态关节迈步（膝盖弯曲 + 宇航靴抬落）──
  if (active && march && march.front.weight > 0.04) {
    const w = march.front.weight;
    const ph = march.front.phase;
    for (const side of [-1, 1] as const) {
      const a = ph + (side > 0 ? Math.PI : 0);
      const lift = Math.max(0, Math.sin(a)) ** 0.85 * w;
      const hx = side < 0 ? -1.4 : 1.2;
      const hy = -8.4;
      const fx = hx - Math.cos(a) * 3.4 * w;
      const fy = -0.4 - lift * 2.2;
      const kx = (hx + fx) * 0.5 + 0.5 + lift * 1.6;
      const ky = (hy + fy) * 0.5 - lift * 0.3;
      const col = side < 0 ? s.shade : s.mid;
      const bootCol = side < 0 ? m.gunDark : m.gunMid;
      seg(ctx, hx, hy, kx, ky, edge, 2.7);
      seg(ctx, kx, ky, fx, fy, edge, 2.5);
      seg(ctx, hx, hy, kx, ky, col, 1.85);
      seg(ctx, kx, ky, fx, fy, col, 1.65);
      // 膝盖加强环
      seg(ctx, kx - 0.8, ky, kx + 0.8, ky, s.lit, 0.72);
      // 厚重宇航靴
      poly(
        ctx,
        [[fx - 1.3, fy - 0.3], [fx + 1.3, fy - 0.3], [fx + 1.5, fy + 0.9], [fx - 1.4, fy + 0.9]],
        bootCol,
        edge,
        0.45,
      );
    }
  } else {
    poly(ctx, [[-2.3, -8.4], [-0.5, -8.4], [-1.0, -0.4], [-2.9, -0.4]], s.shade, edge, 0.5);
    poly(ctx, [[0.3, -8.4], [2.1, -8.4], [2.3, -0.4], [0.6, -0.4]], s.mid, edge, 0.5);
    poly(ctx, [[-3.2, -0.6], [-0.7, -0.6], [-0.6, 0.7], [-3.4, 0.7]], m.gunDark, edge, 0.45);
    poly(ctx, [[0.4, -0.6], [2.6, -0.6], [2.8, 0.7], [0.4, 0.7]], m.gunMid, edge, 0.45);
    seg(ctx, -2.4, -4.2, -0.8, -4.2, s.lit, 0.7);
    seg(ctx, 0.5, -4.2, 2.1, -4.2, s.lit, 0.7);
  }

  // 上身（躯干 + 背包 + 手臂武器 + 头盔）：绕腰部随呼吸/行军低重力起伏与战斗后坐联动
  ctx.save();
  if (active && sa) {
    const bob = -0.35 * sa.breath - (march ? Math.abs(Math.sin(sa.stridePhase)) * 0.75 * sa.moveW : 0);
    const lean =
      0.02 * sa.sway +
      0.075 * sa.moveW +
      (o.weapon === 'none' ? sa.strike * 0.16 - sa.aim * 0.08 : -sa.kick * 0.085 + sa.aim * 0.045);
    ctx.translate(0, -8.4 + bob);
    ctx.rotate(lean);
    ctx.translate(0, 8.4);
  }

  // ── 躯干：宇航服上身（宽厚，白色）──
  poly(ctx, [[-3.2, -15.2], [3.0, -15.0], [3.2, -8.2], [-3.2, -8.4]], s.mid, edge, 0.6);
  poly(ctx, [[-3.0, -15.0], [-0.2, -14.9], [-0.2, -8.5], [-3.0, -8.6]], s.lit);
  poly(ctx, [[1.4, -14.8], [3.0, -14.8], [3.1, -8.3], [1.4, -8.4]], s.shade);

  // ── 胸前生命维持控制盒 ──
  poly(ctx, [[-1.9, -13.4], [1.5, -13.3], [1.5, -10.4], [-1.9, -10.5]], m.hullShade, edge, 0.5);
  ring(ctx, -1.0, -12.4, 0.55, 0.5, m.cyanGlow);
  ring(ctx, 0.2, -12.3, 0.55, 0.5, m.amberMid);
  if (active && sa) drawSpaceBeacon(ctx, -1.0, -12.4, 0.75, sa, m.cyanGlow, 0.2, dim);
  seg(ctx, -1.7, -11.0, 1.3, -10.95, m.panelDark, 0.7);

  // ── 阵营识别 ──
  poly(ctx, [[-3.2, -14.6], [-0.4, -14.5], [-0.4, -13.2], [-3.2, -13.3]], pal.mid);
  poly(ctx, [[-2.9, -14.5], [-1.2, -14.45], [-1.2, -13.35], [-2.9, -13.4]], pal.lit);

  // ── 外护甲板 ──
  if (o.plates) {
    poly(ctx, [[-2.6, -14.4], [2.4, -14.2], [2.6, -9.6], [-2.6, -9.8]], m.grnMid, edge, 0.55);
    poly(ctx, [[-2.4, -14.2], [-0.2, -14.1], [-0.2, -9.7], [-2.4, -9.8]], m.grnLit);
    poly(ctx, [[-4.4, -14.8], [-2.6, -15.4], [-2.4, -13.6], [-4.0, -13.2]], m.grnMid, edge, 0.5);
    poly(ctx, [[4.0, -14.6], [2.4, -15.2], [2.6, -13.4], [3.9, -13.0]], m.grnShade, edge, 0.5);
    poly(ctx, [[-2.2, -11.6], [1.0, -11.5], [1.0, -10.6], [-2.2, -10.7]], pal.mid);
  }

  // ── 背包 + 行进/战斗时 EVA 姿态喷口推进焰 ──
  if (o.pack === 'small') {
    poly(ctx, [[-4.0, -14.6], [-3.0, -14.6], [-3.0, -9.4], [-4.0, -9.4]], m.hullShade, edge, 0.45);
    seg(ctx, -3.6, -13.6, -3.6, -10.2, m.steelMid, 0.6);
    if (active && sa && o.plates && sa.moveW > 0.18) {
      const jp = (2.2 + 1.1 * sa.flicker) * sa.moveW;
      poly(ctx, [[-4.0, -10.2], [-4.0 - jp, -9.2], [-4.0, -8.8]], 'rgba(126, 232, 255, 0.68)');
    }
  } else if (o.pack === 'big') {
    poly(ctx, [[-5.4, -15.4], [-3.0, -15.4], [-3.0, -8.6], [-5.4, -8.6]], m.hullShade, edge, 0.55);
    poly(ctx, [[-5.2, -15.2], [-4.2, -15.2], [-4.2, -8.8], [-5.2, -8.8]], m.hullMid);
    ring(ctx, -4.6, -15.8, 1.0, 0.5, m.steelMid, edge, 0.4);
    seg(ctx, -3.2, -13.0, -2.4, -11.0, m.steelMid, 0.8);
    seg(ctx, -3.2, -11.6, -2.4, -10.2, m.steelMid, 0.8);
    if (active && sa && (sa.moveW > 0.12 || sa.aim > 0.15 || sa.strike > 0.15)) {
      const thrust = Math.max(sa.moveW, sa.aim * 0.7, sa.strike * 0.85);
      const jlen = (3.4 + 1.4 * sa.flicker) * thrust;
      poly(ctx, [[-5.4, -10.6], [-5.4 - jlen, -9.4], [-5.4, -8.8]], 'rgba(108, 229, 252, 0.75)');
      poly(ctx, [[-5.4, -10.1], [-5.4 - jlen * 0.55, -9.4], [-5.4, -9.1]], 'rgba(240, 254, 255, 0.92)');
    }
  }

  // ── 手臂与武器 ──
  poly(ctx, [[1.4, -14.6], [2.7, -14.4], [3.0, -9.8], [1.8, -10.0]], s.shade, edge, 0.5);

  if (o.weapon === 'none') {
    const armSwing = active && sa ? Math.sin(sa.stridePhase) * 1.4 * sa.moveW + sa.strike * 3.2 : 0;
    poly(ctx, [[-3.0, -14.4], [-2.0, -14.4], [-2.4 - armSwing * 0.6, -9.8], [-3.4 - armSwing * 0.6, -9.9]], s.lit, edge, 0.5);
    poly(ctx, [[1.6, -14.4], [2.6, -14.3], [2.8 + armSwing, -9.9 - (sa ? sa.strike * 1.6 : 0)], [1.8 + armSwing, -10.0 - (sa ? sa.strike * 1.6 : 0)]], s.mid, edge, 0.5);
  } else if (o.weapon === 'drill' || o.weapon === 'rifle' || o.weapon === 'longrifle' || o.weapon === 'launcher') {
    const armRec = active && sa ? -sa.kick * 0.9 : 0;
    poly(ctx, [[-2.6, -14.2], [-1.4, -14.2], [0.6 + armRec, -11.6], [-0.6 + armRec, -11.2]], s.lit, edge, 0.5);
  }

  if (o.weapon === 'drill') {
    const ext = active && sa ? sa.aim * 1.2 + sa.strike * 2.1 : 0;
    const vib = active && sa && sa.flash > 0.08 ? sa.flicker * 0.55 : 0;
    seg(ctx, 0.4 + ext * 0.4, -11.4, 6.2 + ext, -9.4 + vib, m.gunDark, 1.5);
    ring(ctx, 6.6 + ext, -9.2 + vib, 1.4, 1.0, m.steelLit, edge, 0.45);
    seg(ctx, 6.6 + ext, -9.2 + vib, 8.6 + ext, -8.5 + vib, m.amberMid, 1.0);
    if (active && sa) drawSpaceFlash(ctx, 9.0 + ext, -8.4, sa, 2.8, '#ffab36', '#d8fcff');
    poly(ctx, [[-2.8, -9.2], [-1.6, -9.2], [-1.6, -7.8], [-2.8, -7.8]], m.gunMid);
    poly(ctx, [[0.6, -9.1], [1.4, -9.1], [1.4, -8.0], [0.6, -8.0]], m.steelMid);
  } else if (o.weapon === 'rifle' || o.weapon === 'longrifle') {
    const L = o.weapon === 'longrifle' ? 12.4 : 9.2;
    const rec = active && sa ? -sa.kick * 1.5 : 0;
    const lift = active && sa ? -sa.aim * 0.5 - sa.kick * 0.6 : 0;
    seg(ctx, -1.0 + rec, -11.2, L + rec, -12.6 + lift, edge, 2.4);
    seg(ctx, -1.0 + rec, -11.2, L + rec, -12.6 + lift, m.gunDark, 1.4);
    seg(ctx, 2.0 + rec, -11.6, 2.6 + rec, -9.4, m.gunDark, 1.2);
    seg(ctx, 1.2 + rec, -12.4, 3.4 + rec, -12.7 + lift * 0.3, m.steelMid, 0.8);
    if (o.weapon === 'longrifle') {
      ring(ctx, 4.4 + rec, -12.9 + lift * 0.3, 0.9, 0.5, m.cyanGlow);
      if (active && sa) drawSpaceBeacon(ctx, 4.4 + rec, -12.9 + lift * 0.3, 1.1, sa, m.cyanGlow, 0.1, dim);
    }
    if (active && sa) {
      drawSpaceFlash(
        ctx,
        L + 0.6 + rec,
        -12.7 + lift,
        sa,
        o.weapon === 'longrifle' ? 3.2 : 2.7,
        o.weapon === 'longrifle' ? '#5ae2ff' : '#ff9d36',
        '#f4feff',
      );
    }
  } else if (o.weapon === 'launcher') {
    const rec = active && sa ? -sa.kick * 1.8 : 0;
    const pitch = active && sa ? -sa.aim * 0.6 - sa.kick * 0.7 : 0;
    seg(ctx, -1.6 + rec, -16.0, 7.4 + rec, -17.2 + pitch, edge, 3.0);
    seg(ctx, -1.6 + rec, -16.0, 7.4 + rec, -17.2 + pitch, m.steelMid, 1.8);
    ring(ctx, 7.8 + rec, -17.3 + pitch, 1.6, 1.0, m.gunDark, edge, 0.45);
    ring(ctx, 7.8 + rec, -17.3 + pitch, 0.8, 0.5, m.cyanGlow);
    if (active && sa) {
      drawSpaceBeacon(ctx, 7.8 + rec, -17.3 + pitch, 1.3, sa, m.cyanGlow, 0.3, dim);
      drawSpaceFlash(ctx, 8.6 + rec, -17.4 + pitch, sa, 3.6, '#ff8e2b', '#e4ffff');
    }
    seg(ctx, 0.4 + rec * 0.5, -13.8, 1.2 + rec * 0.5, -15.8, s.lit, 1.4);
  }

  // ── 头盔 ──
  const hy = -19.2;
  poly(ctx, [[-1.1, -15.2], [1.1, -15.2], [1.1, -16.4], [-1.1, -16.4]], s.shade, edge, 0.45);

  if (o.helm === 'dome') {
    ring(ctx, 0.2, hy, 2.9, 2.6, s.lit, edge, 0.6);
    ctx.beginPath();
    ctx.ellipse(0.2, hy + 0.5, 2.3, 2.0, 0, 0, Math.PI);
    ctx.fillStyle = s.visorDark;
    ctx.fill();
    seg(ctx, -1.0, hy + 0.2, 0.8, hy - 0.4, s.visor, 0.9);
    ring(ctx, -0.6, hy - 1.1, 1.3, 0.8, s.lit);
  } else if (o.helm === 'winged') {
    poly(ctx, [[-2.4, hy - 1.6], [0.2, hy - 3.4], [2.6, hy - 1.6], [2.4, hy + 1.8], [-2.2, hy + 1.8]], s.lit, edge, 0.6);
    poly(ctx, [[-2.4, hy - 1.4], [-4.8, hy - 2.6], [-4.2, hy + 0.2], [-2.3, hy + 0.4]], m.grnMid, edge, 0.5);
    poly(ctx, [[2.6, hy - 1.4], [4.8, hy - 2.4], [4.4, hy + 0.3], [2.5, hy + 0.4]], m.grnShade, edge, 0.5);
    poly(ctx, [[-1.9, hy - 0.4], [2.1, hy - 0.6], [2.0, hy + 1.6], [-1.8, hy + 1.6]], s.visorDark, edge, 0.45);
    seg(ctx, -1.2, hy + 0.1, 0.9, hy - 0.2, s.visor, 0.9);
  } else {
    poly(ctx, [[-2.6, hy - 1.8], [0.2, hy - 3.4], [2.8, hy - 1.8], [2.6, hy + 1.8], [-2.4, hy + 1.8]], o.goldTrim ? m.amberShade : s.lit, edge, 0.6);
    ring(ctx, -1.0, hy - 0.2, 1.3, 0.9, m.gunDark, edge, 0.4);
    ring(ctx, 1.3, hy - 0.3, 1.3, 0.9, m.gunDark, edge, 0.4);
    ring(ctx, -1.0, hy - 0.2, 0.7, 0.45, m.cyanGlow);
    ring(ctx, 1.3, hy - 0.3, 0.7, 0.45, m.cyanGlow);
    if (active && sa) {
      drawSpaceBeacon(ctx, -1.0, hy - 0.2, 0.9, sa, m.cyanGlow, 0.0, dim);
      drawSpaceBeacon(ctx, 1.3, hy - 0.3, 0.9, sa, m.cyanGlow, 0.0, dim);
    }
    seg(ctx, 1.8, hy - 2.6, 2.6, hy - 5.0, m.steelMid, 0.7);
  }

  if (o.goldTrim) {
    seg(ctx, -3.2, -14.8, 3.0, -14.6, m.amberLit, 1.1);
    seg(ctx, -2.6, -14.4, -2.6, -9.8, m.amberMid, 0.8);
  }

  ctx.restore();
  ctx.restore();
}

/* =========================================================================
   十二、五个宇航兵（组件 H 换六项参数）
   ========================================================================= */

/** 航天员（220 金 · 血 24 · 甲 2 · 攻 3 · 射程 1）—— 最朴素的探索者 */
export function paintAstronaut(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  paintSuit(ctx, pal, m, opts.dim, { h: 1.0, helm: 'dome', pack: 'small', plates: false, weapon: 'none', goldTrim: false }, opts);
}

/** 航天工程师（300 金 · 血 36 · 甲 4 · 攻 6 · 射程 2）—— 拿电钻，能修舱段 */
export function paintSpaceEngineer(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  paintSuit(ctx, pal, m, opts.dim, { h: 1.0, helm: 'dome', pack: 'small', plates: false, weapon: 'drill', goldTrim: false }, opts);
}

/** 太空突击队（380 金 · 血 52 · 甲 6 · 攻 34 · 射程 3）—— 加护甲板 + 步枪，能走虚空 */
export function paintSpaceTrooper(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  paintSuit(ctx, pal, m, opts.dim, { h: 1.1, helm: 'dome', pack: 'small', plates: true, weapon: 'rifle', goldTrim: false }, opts);
}

/** 轨道空降师（480 金 · 血 140 · 甲 14 · 攻 50 · 射程 6）—— 短翼盔 + 大背包 + 长枪 */
export function paintOrbitalTrooper(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  paintSuit(ctx, pal, m, opts.dim, { h: 1.18, helm: 'winged', pack: 'big', plates: true, weapon: 'longrifle', goldTrim: false }, opts);
}

/** 轨道空天军（760 金 · 血 340 · 甲 24 · 攻 140 · 射程 6）—— 双筒目镜 + 肩部发射器 + 金边 */
export function paintOrbitalGuard(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  paintSuit(ctx, pal, m, opts.dim, { h: 1.32, helm: 'visor', pack: 'big', plates: true, weapon: 'launcher', goldTrim: true }, opts);
}

/* =========================================================================
   十三、第 5 期：月球七件 + 四种导弹
   ========================================================================= */

/**
 * 月面建筑的地基：一层**月壤色**的浅台基。
 *
 * 为什么月球的建筑要单独一个地基：
 * 它们**只能盖在月壤上**（`buildOn` 或规则限制），而月壤本身是浅灰褐色
 * （`paintRegolithArt`）。如果直接画白色或军绿的建筑，会和地面的浅灰糊在一起。
 * 所以先铺一层比月壤深一点的台基，把建筑托出来——这是"月球系列"的统一语言。
 *
 * @param footprint 占地边长（1 或 2），决定台基大小
 */
function paintLunarPad(ctx: CanvasRenderingContext2D, m: SpaceMat, footprint: 1 | 2): void {
  const k = footprint / 2 + 0.5;
  const a = 14.6 * k;
  const b = 7.4 * k;
  const th = 2.0 * k;

  shadow(ctx, 1.2 * k, 2.6 * k, 15.4 * k, 4.6 * k);
  // 台基侧面
  poly(ctx, [[-a, 0], [0, b], [0, b + th], [-a, th]], m.regolithShade, m.edge, 0.6);
  poly(ctx, [[a, 0], [0, b], [0, b + th], [a, th]], m.regolithShade, m.edge, 0.6);
  // 台基顶面（比月壤亮一档，把建筑从地面上分离出来）
  poly(ctx, [[0, -b], [a, 0], [0, b], [-a, 0]], m.regolithLit, m.edge, 0.65);
  // 顶面里圈（再亮一档，做出"平台"的层次）
  poly(ctx, [[0, -b * 0.78], [a * 0.78, 0], [0, b * 0.78], [-a * 0.78, 0]], m.regolithMid);
}

/**
 * 月球定居点（`moon_settlement` · 380 金 · **2×2** · 血 160 · 甲 12）。
 *
 * 规则说它"落成之后就是**一座真正的城**——能产兵、能升级，但不产金"。
 * 所以画法上要有"城的雏形"：几个圆柱舱段围成一圈，中间一个连接枢纽，
 * 再罩一层半圆的穹顶骨架——这是所有人对"月球基地"的既有印象。
 *
 * 为什么不做成房子：月球上没有空气，房子和穹顶是两回事。
 * 圆筒舱 + 穹顶才能读出"这里是要维持气压的"。
 */
export function paintMoonSettlement(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  const sa = spaceAnim(opts);
  paintLunarPad(ctx, m, 2);

  // 中央连接枢纽
  ring(ctx, 0, -4.4, 7.0, 3.4, m.hullMid, m.edge, 0.6);
  ring(ctx, 0, -6.4, 7.0, 3.4, m.hullLit, m.edge, 0.6);
  ring(ctx, 0, -6.4, 4.0, 1.9, m.hullMid);

  // 四个圆柱舱段
  const pods: Array<readonly [number, number, number]> = [
    [-11.0, -12.0, 1],
    [11.0, -12.4, 0.95],
    [-9.6, -1.0, 0.9],
    [10.2, -1.8, 0.92],
  ];
  for (let i = 0; i < pods.length; i++) {
    const [px, py, sc] = pods[i]!;
    const rr = 4.6 * sc;
    const hh = 8.6 * sc;
    poly(ctx, [[px - rr, py], [px, py + rr * 0.5], [px, py + rr * 0.5 - hh], [px - rr, py - hh]], m.hullMid, m.edge, 0.6);
    poly(ctx, [[px + rr, py], [px, py + rr * 0.5], [px, py + rr * 0.5 - hh], [px + rr, py - hh]], m.hullShade, m.edge, 0.6);
    ring(ctx, px, py + rr * 0.5 - hh, rr, rr * 0.5, m.hullLit, m.edge, 0.55);
    ring(ctx, px - rr * 0.4, py - hh * 0.45, 1.3, 0.9, m.cyanGlow);
    if (sa.active) drawSpaceBeacon(ctx, px - rr * 0.4, py - hh * 0.45, 1.2, sa, m.cyanGlow, i * 0.25, opts.dim);
  }

  for (const [px, py] of pods) {
    seg(ctx, 0, -5.4, px, py - 3.0, m.hullMid, 2.0);
  }

  // 穹顶骨架
  ctx.beginPath();
  ctx.ellipse(0, -6.4, 8.4, 7.2, 0, Math.PI * 1.02, Math.PI * 1.98);
  ctx.strokeStyle = m.steelMid;
  ctx.lineWidth = 1.3;
  ctx.stroke();
  for (const t of [0.3, 0.5, 0.7]) {
    const ang = Math.PI * (1.02 + t * 0.96);
    seg(ctx, 0, -6.4, Math.cos(ang) * 8.4, -6.4 + Math.sin(ang) * 7.2, m.steelMid, 0.9);
  }

  // 顶部信标脉动 + 微微飘动的月面阵营旗
  seg(ctx, 0, -13.6, 0, -17.4, m.steelMid, 1.1);
  ring(ctx, 0, -17.8, 1.2, 0.7, m.cyanGlow);
  if (sa.active) drawSpaceBeacon(ctx, 0, -17.8, 1.8, sa, m.cyanGlow, 0.1, opts.dim);
  const fw = sa.active ? Math.sin(sa.t * 2.4) * 0.45 : 0;
  poly(ctx, [[0.4, -17.4], [5.0, -16.2 + fw], [4.4, -14.8 + fw], [0.4, -15.8]], pal.mid, m.edge, 0.45);

  poly(ctx, [[-14.0, 1.4], [-9.0, 3.9], [-8.0, 2.8], [-13.0, 0.3]], pal.shade);
}

export function paintMoonHelium3(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  const sa = spaceAnim(opts);
  paintLunarPad(ctx, m, 1);

  // 斜插进地里的采样管（动态下高频往复微震钻采！）
  const drillShift = sa.active ? Math.sin(sa.t * 9.5) * 0.55 : 0;
  seg(ctx, 9.0 + drillShift * 0.7, 3.4 + drillShift * 0.7, -2.0 + drillShift * 0.4, -8.0 + drillShift * 0.4, m.gunMid, 2.6);
  seg(ctx, 9.0 + drillShift * 0.7, 3.4 + drillShift * 0.7, -2.0 + drillShift * 0.4, -8.0 + drillShift * 0.4, m.steelLit, 0.9);
  ring(ctx, 9.4 + drillShift * 0.7, 3.8 + drillShift * 0.7, 1.6, 0.9, m.amberMid, m.edge, 0.45);
  if (sa.active) drawSpaceBeacon(ctx, 9.4, 3.8, 1.6, sa, m.amberLit, 0.0, opts.dim);

  // 储罐
  const tx = -4.4;
  poly(ctx, [[tx - 4.2, -2.0], [tx, -0.2], [tx, -12.0], [tx - 4.2, -13.8]], m.hullMid, m.edge, 0.6);
  poly(ctx, [[tx + 4.2, -2.0], [tx, -0.2], [tx, -12.0], [tx + 4.2, -13.8]], m.hullShade, m.edge, 0.6);
  ring(ctx, tx, -12.0, 4.2, 2.0, m.hullLit, m.edge, 0.55);
  for (const yy of [-5.4, -9.0]) {
    poly(ctx, [[tx - 4.2, yy], [tx, yy + 2.0], [tx, yy + 1.0], [tx - 4.2, yy - 1.0]], m.amberMid);
  }
  ring(ctx, tx, -7.2, 1.2, 0.8, m.cyanGlow);
  if (sa.active) drawSpaceBeacon(ctx, tx, -7.2, 1.5, sa, m.cyanGlow, 0.45, opts.dim);

  // 加热炉管（从采样管接到储罐，动态下沿管流向储罐的氦-3 提炼脉冲光点）
  seg(ctx, 3.0, -4.0, tx + 3.0, -6.0, m.steelMid, 1.6);
  if (sa.active) {
    const p = sa.cycle;
    ring(ctx, 3.0 + (tx + 3.0 - 3.0) * p, -4.0 + (-6.0 - -4.0) * p, 0.9, 0.55, m.cyanGlow);
  }

  poly(ctx, [[-13.6, 1.2], [-9.4, 3.2], [-8.6, 2.2], [-12.8, 0.2]], pal.mid);
}

export function paintMoonTitanium(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  const sa = spaceAnim(opts);
  paintLunarPad(ctx, m, 1);

  // 环形山坑口
  ring(ctx, -6.6, 2.2, 6.2, 2.9, m.regolithShade, m.edge, 0.6);
  ring(ctx, -6.6, 2.6, 4.8, 2.1, m.voidDark);
  for (const [rx, ry] of [[-11.0, 0.4], [-2.6, 0.0], [-10.4, 4.2], [-2.0, 4.4]] as const) {
    ring(ctx, rx, ry, 1.2, 0.6, m.regolithLit, m.edge, 0.35);
  }

  // 挖掘臂 + 矿斗（动态下周期性探入坑口铲矿抬升！）
  const baseX = 6.4;
  const baseY = -6.0;
  const dig = sa.active ? Math.sin(sa.t * 1.8) : 0;
  const tipX = 0.4 - dig * 1.2;
  const tipY = 1.4 + dig * 1.3;
  seg(ctx, baseX, baseY, tipX, tipY, m.steelMid, 3.0);
  seg(ctx, baseX, baseY - 0.7, tipX, tipY - 0.7, m.steelLit, 1.2);
  poly(
    ctx,
    [[tipX, tipY], [tipX - 4.0, tipY + 2.0], [tipX - 5.0, tipY - 0.2], [tipX - 1.0, tipY - 1.8]],
    m.gunMid,
    m.edge,
    0.6,
  );
  poly(
    ctx,
    [[tipX - 3.0, tipY + 0.8], [tipX - 1.8, tipY + 1.4], [tipX - 2.4, tipY + 0.2]],
    m.amberShade,
  );

  // 选矿舱 + 动态运行的传输带斜纹
  poly(ctx, [[2.0, -4.0], [2.0, -12.4], [11.2, -7.6], [11.2, 0.8]], m.hullMid, m.edge, 0.6);
  poly(ctx, [[2.0, -12.4], [6.0, -14.4], [11.2, -12.0], [11.2, -7.6]], m.hullLit, m.edge, 0.55);
  const beltShift = sa.active ? sa.cycle : 0;
  for (let i = 0; i < 4; i++) {
    const t = ((i / 4) + beltShift * 0.25) % 1;
    seg(ctx, 3.0 + t * 7.0, -3.4 + t * 3.0, 3.8 + t * 7.0, -5.0 + t * 3.0, m.panelDark, 0.7);
  }
  poly(ctx, [[7.6, 1.4], [11.8, 1.0], [11.4, -0.6], [8.2, -0.2]], m.amberShade, m.edge, 0.45);
  poly(ctx, [[-13.6, 1.2], [-9.4, 3.2], [-8.6, 2.2], [-12.8, 0.2]], pal.mid);
}

export function paintMoonMonument(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  const sa = spaceAnim(opts);
  paintLunarPad(ctx, m, 1);

  poly(ctx, [[0, -4.6], [10.2, 0.6], [0, 5.8], [-10.2, 0.6]], m.regolithMid, m.edge, 0.6);
  poly(ctx, [[0, -6.6], [7.4, -2.8], [0, 1.0], [-7.4, -2.8]], m.regolithLit, m.edge, 0.6);

  poly(ctx, [[-2.6, -2.4], [2.6, -2.4], [1.5, -26.0], [-0.4, -26.6]], m.hullLit, m.edge, 0.7);
  poly(ctx, [[-2.6, -2.4], [-0.2, -2.4], [0.2, -26.4], [-0.4, -26.6]], m.hullTop);
  poly(ctx, [[1.6, -2.4], [2.6, -2.4], [1.5, -26.0], [0.6, -26.2]], m.hullShade);

  for (let i = 0; i < 3; i++) {
    const yy = -8.0 - i * 3.0;
    seg(ctx, -1.0, yy, 1.0, yy, m.panelDark, 0.9);
  }

  // 碑顶肃穆青光 + 动态向外缓缓扩散的全军增益光环
  ring(ctx, 0.4, -26.8, 1.5, 0.8, m.cyanGlow, m.edge, 0.4);
  if (sa.active) {
    drawSpaceBeacon(ctx, 0.4, -26.8, 2.2, sa, m.cyanGlow, 0.0, opts.dim);
    const p = sa.cycle;
    ctx.save();
    ctx.globalAlpha = Math.sin(p * Math.PI) * (opts.dim ? 0.32 : 0.62);
    ctx.strokeStyle = m.cyanGlow;
    ctx.lineWidth = 0.9 - p * 0.45;
    ctx.beginPath();
    ctx.ellipse(0.4, -26.8, 2.2 + p * 6.8, 1.1 + p * 3.4, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  poly(ctx, [[-10.0, 0.8], [-6.0, 2.8], [-5.4, 2.0], [-9.4, 0.0]], pal.mid);
  seg(ctx, -8.6, 1.2, 8.6, 1.2, m.amberMid, 0.8);
}

export function paintMoonMassDriver(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  const sa = spaceAnim(opts);
  paintLunarPad(ctx, m, 1);

  poly(ctx, [[0, -4.0], [9.4, 0.8], [0, 5.6], [-9.4, 0.8]], m.gunMid, m.edge, 0.65);
  ring(ctx, 0, -4.0, 6.2, 3.2, m.steelMid, m.edge, 0.6);
  ring(ctx, 0, -5.2, 4.4, 2.3, m.steelLit);

  // 电磁导轨发射后坐沿轨轴微缩
  const rec = sa.active ? sa.kick * 2.2 : 0;
  const x0 = 0 + rec * 0.37;
  const y0 = -6.4 + rec * 0.93;
  const x1 = -8.2 + rec * 0.37;
  const y1 = -27.0 + rec * 0.93;
  const rx = 2.3;

  seg(ctx, -6.4, -0.6, -2.0 + rec * 0.2, -12.0 + rec * 0.5, m.steelMid, 1.4);
  seg(ctx, 5.4, -0.2, -0.6 + rec * 0.2, -12.6 + rec * 0.5, m.steelMid, 1.4);
  seg(ctx, -2.6 + rec * 0.25, -14.0 + rec * 0.6, -5.4 + rec * 0.3, -20.0 + rec * 0.75, m.steelMid, 1.1);

  for (const off of [-rx, rx]) {
    const ox = off * 0.82;
    const oy = off * 0.57;
    seg(ctx, x0 + ox, y0 + oy, x1 + ox, y1 + oy, m.edge, 3.6);
    seg(ctx, x0 + ox, y0 + oy, x1 + ox, y1 + oy, m.steelMid, 2.4);
    seg(ctx, x0 + ox - 0.4, y0 + oy - 0.4, x1 + ox - 0.4, y1 + oy - 0.4, m.steelLit, 0.7);
  }
  // 导轨电磁加速波：动态下青蓝电枢逐级向炮口高速奔涌充能！
  const chargeIdx = sa.active ? Math.floor(((sa.cycle * (sa.aim > 0.1 ? 3.5 : 1.6)) % 1) * 5) : -1;
  for (let i = 0; i < 5; i++) {
    const t = 0.28 + i * 0.15;
    const ax = x0 + (x1 - x0) * t;
    const ay = y0 + (y1 - y0) * t;
    const lit = sa.active ? i === chargeIdx || sa.aim > 0.35 || sa.flash > 0.1 : i % 2 === 0;
    seg(
      ctx,
      ax - rx * 0.82,
      ay - rx * 0.57,
      ax + rx * 0.82,
      ay + rx * 0.57,
      lit ? m.cyanGlow : m.steelLit,
      lit ? 1.55 : 1.0,
    );
  }
  // 炮口 + 发射瞬间致盲电磁加速青白电弧！
  ring(ctx, x1, y1, 3.6, 2.0, m.gunDark, m.edge, 0.6);
  ring(ctx, x1, y1, 2.2, 1.2, m.cyanGlow);
  if (sa.active) {
    drawSpaceBeacon(ctx, x1, y1, 2.4 + sa.aim * 2.2, sa, m.cyanGlow, 0.2, opts.dim);
    drawSpaceFlash(ctx, x1 - 0.8, y1 - 1.4, sa, 5.2, '#4ce2ff', '#ffffff');
  }

  // 供电柜
  poly(ctx, [[4.2, 0.2], [4.2, -5.6], [9.0, -3.2], [9.0, 2.6]], m.gunDark, m.edge, 0.55);
  for (let i = 0; i < 3; i++) {
    seg(ctx, 5.0, -0.4 + i * 1.6, 8.2, 1.2 + i * 1.6, m.cyanGlow, 0.9);
  }

  poly(ctx, [[-13.6, 1.4], [-9.4, 3.4], [-8.6, 2.4], [-12.8, 0.4]], pal.mid);
}

export function paintLandingPad(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  const sa = spaceAnim(opts);
  paintLunarPad(ctx, m, 2);

  const a = 22.0;
  const b = 11.2;
  ctx.strokeStyle = 'rgba(240, 244, 246, 0.72)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, -b);
  ctx.lineTo(a, 0);
  ctx.lineTo(0, b);
  ctx.lineTo(-a, 0);
  ctx.closePath();
  ctx.stroke();

  seg(ctx, -4.0, -2.4, -4.0, 1.2, 'rgba(240, 244, 246, 0.9)', 2.2);
  seg(ctx, 4.2, -2.6, 4.2, 1.0, 'rgba(240, 244, 246, 0.9)', 2.2);
  seg(ctx, -4.0, -0.7, 4.2, -0.8, 'rgba(240, 244, 246, 0.9)', 2.0);

  // 四角导航灯（动态下按顺时针依次巡闪指引降落！）
  const lights: Array<readonly [number, number]> = [[0, -b + 1.2], [a - 1.6, 0], [0, b - 1.2], [-a + 1.6, 0]];
  for (let i = 0; i < lights.length; i++) {
    const [px, py] = lights[i]!;
    ring(ctx, px, py, 1.5, 0.8, m.amberLit, m.edge, 0.4);
    if (sa.active) drawSpaceBeacon(ctx, px, py, 2.0, sa, m.amberLit, i * 0.25, opts.dim);
  }

  // 东南角小吊臂（动态下吊钩轻轻晃动）
  const hookSwing = sa.active ? sa.sway * 0.7 : 0;
  seg(ctx, 16.0, 3.0, 16.0, -8.0, m.steelMid, 1.8);
  seg(ctx, 16.0, -7.8, 10.4, -10.4, m.steelMid, 1.3);
  seg(ctx, 10.6, -10.4, 10.6 + hookSwing, -6.6, m.steelLit, 0.8);
  poly(
    ctx,
    [[9.6 + hookSwing, -6.6], [11.6 + hookSwing, -6.6], [11.2 + hookSwing, -5.4], [10.0 + hookSwing, -5.4]],
    m.amberMid,
    m.edge,
    0.4,
  );

  poly(ctx, [[-19.0, 2.2], [-13.0, 5.2], [-11.6, 3.8], [-17.6, 0.8]], pal.mid);
}

export function paintCargoPod(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  const sa = spaceAnim(opts);

  const a = 11.4;
  const b = 6.4;
  const h = 7.2;

  shadow(ctx, 1.0, 2.2, a * 1.1, b * 0.9);

  const n: [number, number] = [0, -b - h];
  const e: [number, number] = [a, -h];
  const s: [number, number] = [0, b - h];
  const w: [number, number] = [-a, -h];
  const eb: [number, number] = [a, 0];
  const sb: [number, number] = [0, b];
  const wb: [number, number] = [-a, 0];

  poly(ctx, [w, s, sb, wb], m.grnMid, m.edge, 0.6);
  poly(ctx, [e, s, sb, eb], m.grnShade, m.edge, 0.6);
  poly(ctx, [n, e, s, w], m.grnLit, m.edge, 0.65);
  poly(ctx, [n, [0, -b * 0.3 - h], [-a * 0.55, -h + b * 0.12], w], m.grnTop);

  seg(ctx, -a * 0.52, -h + b * 0.5, -a * 0.52, 0, m.panelDark, 0.9);
  seg(ctx, -a * 0.48, -h + b * 0.62, -a * 0.36, -h + b * 0.72, m.steelLit, 1.2);

  for (let i = 0; i < 3; i++) {
    seg(ctx, -a * 0.86 + i * 3.4, -h * 0.3 + b * 0.5, -a * 0.66 + i * 3.4, -h * 0.3 + b * 0.5 - 3.0, m.amberMid, 1.6);
  }

  // 顶部投放挂钩 + 落点信标闪烁
  ring(ctx, 0, -b - h, 2.0, 1.0, m.steelMid, m.edge, 0.5);
  seg(ctx, 0, -b - h, 0, -b - h - 4.2, m.steelLit, 1.0);
  ring(ctx, 0, -b - h - 4.6, 1.6, 0.9, m.steelMid, m.edge, 0.45);
  if (sa.active) drawSpaceBeacon(ctx, 0, -b - h - 4.6, 1.6, sa, m.amberLit, 0.25, opts.dim);

  poly(ctx, [[-a * 0.9, -h + b * 0.2], [-a * 0.4, -h + b * 0.5], [-a * 0.4, -h + b * 0.5 + 2.0], [-a * 0.9, -h + b * 0.2 + 2.0]], pal.mid);
}

/* =========================================================================
   十四、四种导弹（组件 B：弹体主干换参数）
   ========================================================================= */

export interface MissileOpts {
  len: number;
  r: number;
  nose: 'sharp' | 'blunt' | 'mushroom';
  fins: 0 | 3 | 4;
  wings: 'none' | 'plane';
  strap: 'none' | 'boosters' | 'cluster';
  body: string;
}

export function paintMissile(
  ctx: CanvasRenderingContext2D,
  m: SpaceMat,
  pal: { mid: string; lit: string; shade: string },
  o: MissileOpts,
  opts?: AngledUnitPaintOpts,
): void {
  const { len, r } = o;
  const sa = opts ? spaceAnim(opts) : undefined;
  const active = Boolean(sa?.active);
  const facing = opts?.facing ?? 1;

  const ang = -Math.PI * 0.28 + (active && sa ? (sa.moveW * 0.08 - sa.aim * 0.09 + sa.sway * 0.03) : 0);
  const ux = Math.cos(ang);
  const uy = Math.sin(ang);
  const nx = -uy;
  const ny = ux;

  const hx = ux * len * 0.5;
  const hy = uy * len * 0.5;

  ctx.save();
  if (active && facing !== 1) ctx.scale(facing, 1);

  shadow(ctx, 0.6, 2.2, 10.0, 3.6);

  // 空中悬停起伏 + 飞行姿态推进位移
  if (active && sa) {
    const hoverY = -0.95 * sa.breath - sa.moveW * 1.4;
    const lungeX = sa.strike * 2.2 - sa.aim * 1.0;
    ctx.translate(lungeX, hoverY);
  }

  // 尾焰：静态短焰 / 动态超音速高频脉动烈焰锥（航渡与攻击时猛然加力拉长！）
  if (active && sa) {
    const boost = 1 + sa.moveW * 0.72 + sa.aim * 0.45 + sa.strike * 0.65;
    const flen = (r * 3.8 + r * 1.1 * sa.flicker) * boost;
    const tx = -hx * 0.94;
    const ty = -hy * 0.94;
    poly(
      ctx,
      [
        [tx + nx * r * 0.95, ty + ny * r * 0.95],
        [tx - ux * flen, ty - uy * flen],
        [tx - nx * r * 0.95, ty - ny * r * 0.95],
      ],
      'rgba(235, 107, 43, 0.66)',
    );
    poly(
      ctx,
      [
        [tx + nx * r * 0.55, ty + ny * r * 0.55],
        [tx - ux * flen * 0.64, ty - uy * flen * 0.64],
        [tx - nx * r * 0.55, ty - ny * r * 0.55],
      ],
      'rgba(255, 224, 118, 0.88)',
    );
    ring(ctx, tx, ty, r * 0.72, r * 0.45, 'rgba(255, 252, 236, 0.95)');
  } else {
    ring(ctx, -hx * 1.12, -hy * 1.12, r * 1.5, r * 0.9, 'rgba(235, 107, 43, 0.45)');
    ring(ctx, -hx * 1.08, -hy * 1.08, r * 1.0, r * 0.6, 'rgba(255, 210, 98, 0.72)');
  }

  // 弹体
  const segPts = (off: number, hw: number): Array<[number, number]> => {
    const bx = -ux * len * 0.42 + nx * off;
    const by = -uy * len * 0.42 + ny * off;
    const fx = ux * len * 0.34 + nx * off;
    const fy = uy * len * 0.34 + ny * off;
    return [
      [bx + nx * hw, by + ny * hw],
      [fx + nx * hw, fy + ny * hw],
      [fx - nx * hw, fy - ny * hw],
      [bx - nx * hw, by - ny * hw],
    ];
  };
  poly(ctx, segPts(0, r), m.gunDark, m.edge, 0.6);
  poly(ctx, segPts(r * 0.34, r * 0.62), o.body);
  poly(ctx, segPts(-r * 0.42, r * 0.55), m.gunMid);

  // 头锥
  const noseBaseX = ux * len * 0.34;
  const noseBaseY = uy * len * 0.34;
  if (o.nose === 'sharp') {
    poly(ctx, [
      [noseBaseX + nx * r, noseBaseY + ny * r],
      [hx + ux * r * 2.4, hy + uy * r * 2.4],
      [noseBaseX - nx * r, noseBaseY - ny * r],
    ], m.steelLit, m.edge, 0.55);
  } else if (o.nose === 'blunt') {
    poly(ctx, [
      [noseBaseX + nx * r, noseBaseY + ny * r],
      [hx + ux * r * 1.0 + nx * r * 0.6, hy + uy * r * 1.0 + ny * r * 0.6],
      [hx + ux * r * 1.0 - nx * r * 0.6, hy + uy * r * 1.0 - ny * r * 0.6],
      [noseBaseX - nx * r, noseBaseY - ny * r],
    ], m.steelLit, m.edge, 0.55);
  } else {
    poly(ctx, [
      [noseBaseX + nx * r, noseBaseY + ny * r],
      [noseBaseX + ux * r * 0.8 + nx * r * 1.5, noseBaseY + uy * r * 0.8 + ny * r * 1.5],
      [hx + ux * r * 2.0, hy + uy * r * 2.0],
      [noseBaseX + ux * r * 0.8 - nx * r * 1.5, noseBaseY + uy * r * 0.8 - ny * r * 1.5],
      [noseBaseX - nx * r, noseBaseY - ny * r],
    ], m.steelLit, m.edge, 0.6);
  }

  // 尾翼
  if (o.fins > 0) {
    const fx = -ux * len * 0.4;
    const fy = -uy * len * 0.4;
    for (let i = 0; i < o.fins; i++) {
      const a2 = ang + Math.PI * (0.5 + (i / o.fins) * 1.0);
      const w2 = Math.cos(a2) * r * 2.0;
      const h2 = Math.sin(a2) * r * 1.2;
      poly(ctx, [
        [fx, fy],
        [fx - ux * r * 2.2 + w2, fy - uy * r * 2.2 + h2],
        [fx - ux * r * 1.4, fy - uy * r * 1.4],
      ], m.gunMid, m.edge, 0.45);
    }
  }

  // 平翼
  if (o.wings === 'plane') {
    for (const side of [1, -1] as const) {
      poly(ctx, [
        [ux * len * 0.06, uy * len * 0.06],
        [ux * len * 0.02 + nx * r * 1.2 * side + ux * r * 6.0 * side * 0.1, uy * len * 0.02 + ny * r * 1.2 * side + uy * r * 6.0 * side * 0.1],
        [-ux * len * 0.12 + nx * r * 6.4 * side, -uy * len * 0.12 + ny * r * 6.4 * side],
        [-ux * len * 0.12, -uy * len * 0.12],
      ], m.gunMid, m.edge, 0.5);
    }
  }

  // 侧挂（助推器动态微焰 / 集束子母弹）
  if (o.strap === 'boosters') {
    for (const side of [1, -1] as const) {
      const bx = -ux * len * 0.1 + nx * r * 1.7 * side;
      const by = -uy * len * 0.1 + ny * r * 1.7 * side;
      seg(ctx, bx - ux * len * 0.12, by - uy * len * 0.12, bx + ux * len * 0.12, by + uy * len * 0.12, m.steelMid, r * 1.1);
      ring(ctx, bx - ux * len * 0.14, by - uy * len * 0.14, r * 0.6, r * 0.4, m.amberMid);
      if (active && sa) {
        const bfl = r * (1.8 + 0.6 * sa.flicker) * (1 + sa.moveW * 0.5);
        seg(ctx, bx - ux * len * 0.15, by - uy * len * 0.15, bx - ux * (len * 0.15 + bfl), by - uy * (len * 0.15 + bfl), 'rgba(255, 198, 92, 0.72)', r * 0.55);
      }
    }
  } else if (o.strap === 'cluster') {
    for (let i = 0; i < 3; i++) {
      const bx = -ux * len * 0.08 + nx * r * 1.7;
      const by = -uy * len * 0.08 + ny * r * 1.7 + i * r * 0.7;
      seg(ctx, bx - ux * r * 1.2, by - uy * r * 1.2, bx + ux * r * 2.0, by + uy * r * 2.0, m.steelLit, r * 0.5);
    }
  }

  // 阵营色带
  const bandX = -ux * len * 0.2;
  const bandY = -uy * len * 0.2;
  seg(ctx, bandX + nx * r, bandY + ny * r, bandX - nx * r, bandY - ny * r, pal.mid, 2.0);

  if (active && sa) {
    drawSpaceFlash(ctx, hx + ux * r * 1.8, hy + uy * r * 1.8, sa, r * 1.1, '#ff9830', '#fff8d4');
  }
  ctx.restore();
}

/** 集束导弹（300 金 · 攻 24 · 射程 3）—— 短粗 + 侧挂一束小弹 */
export function paintMissileCluster(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  paintMissile(ctx, m, pal, { len: 22, r: 3.4, nose: 'blunt', fins: 4, wings: 'none', strap: 'cluster', body: m.steelMid }, opts);
}

/** 巡航导弹（360 金 · 攻 90 · 射程 7）—— 细长 + 一对长平翼 */
export function paintMissileCruise(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  paintMissile(ctx, m, pal as never, { len: 27, r: 2.6, nose: 'sharp', fins: 3, wings: 'plane', strap: 'none', body: m.steelLit }, opts);
}

/** 弹道导弹（420 金 · 攻 100 · 射程 2）—— 最粗的蘑菇头锥 + 尾翼 + 助推 */
export function paintMissileBallistic(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  paintMissile(ctx, m, pal as never, { len: 25, r: 4.2, nose: 'mushroom', fins: 4, wings: 'none', strap: 'boosters', body: m.steelMid }, opts);
}

/** 拦截弹（320 金 · 攻 25 · 射程 10）—— 最细最长 + 尖头锥 */
export function paintMissileIntercept(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  paintMissile(ctx, m, pal as never, { len: 29, r: 2.2, nose: 'sharp', fins: 3, wings: 'none', strap: 'none', body: m.hullLit }, opts);
}
