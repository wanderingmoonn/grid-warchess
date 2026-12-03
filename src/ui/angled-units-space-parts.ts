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
}

/** 箭体高度（像素）：档位越高越高，逐级约 1.35 倍。按 2×2 场地（半宽 26）定的 */
const ROCKET_H = { light: 26, mid: 33, heavy: 40, adv: 46 } as const;
const ROCKET_W = { light: 4.2, mid: 5.0, heavy: 6.2, adv: 6.8 } as const;

/**
 * 一枚竖立待发的火箭。
 *
 * 四座火箭井的差别，除了平台大小，就是**这里的三件事**：
 * 箭体多高（`tier`）、有没有助推（`boosters`）、井口是开是合。
 * 颜色一律走钢白 + 警示黄环带 + 青光电——和 era7 的工业语言一致，
 * 不做花哨涂装（那是科幻片，不是战棋沙盘）。
 *
 * 尺寸：默认按 **2×2 的场地**（半宽 26、半高 13）配的——
 * 箭高 33 是场地高度的 2.5 倍，站在场地正中，头几乎顶到屏幕上沿的点击区。
 * 1×1 的井（小型/高级）传 `scale: 0.72`。
 */
export function paintRocket(ctx: CanvasRenderingContext2D, m: SpaceMat, pal: { mid: string; lit: string; shade: string }, o: RocketOpts): void {
  const s = o.scale ?? 1;
  const h = ROCKET_H[o.tier] * s;
  const w = ROCKET_W[o.tier] * s;
  const { x, y } = o;
  const topY = y - h;

  // 尾焰（静止待发：只有一点点底部的暖光，不是喷火）
  ring(ctx, x, y + 0.5 * s, w * 1.6, w * 0.52, 'rgba(255, 190, 90, 0.26)');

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
}

/* =========================================================================
   五、组件 A 的成品：火箭发射井（第一步只画这一个，验收用）
   ========================================================================= */

/**
 * 火箭发射井（`rocket_silo` · 420 金 · 2×2 · 时代 5）。
 *
 * 为什么要画成"一片场地"而不是"一个箱子"：规则里它是 2×2——四格一起挡路、
 * 一起挨打（`silo.ts` 注释原话："发射井是个场地，不是一个箱子"）。
 * 所以画面上就该是一块**铺开的混凝土发射场地**：四个角桩、中间一口井、
 * 一枚竖着的火箭、旁边一台液压升降臂和一间控制厢。
 *
 * ── 尺寸（2026-12-03 第 1 期返工）──
 * 按 **2×2 画满**：台面半宽 26、半高 12.8。渲染层不会帮你放大 2×2，
 * 所以这里必须自己按两格的尺寸画（详见 `paintDigPlatform` 的口径表）。
 * 上一版按 1×1 的 ±13 画，结果只占两格宽度的 46%，实机看着和民兵差不多大。
 */
export function paintRocketSilo(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);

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
  paintRocket(ctx, m, pal, { tier: 'mid', x: 1.0, y: -2.0, boosters: 0 });

  // 左前控制厢（一间低矮的方房，带屏幕光）
  poly(ctx, [[-28.0, -5.0], [-19.0, -9.5], [-19.0, -17.5], [-28.0, -13.0]], m.grnLit, m.edge, 0.6);
  poly(ctx, [[-28.0, -13.0], [-19.0, -17.5], [-19.0, -20.8], [-28.0, -16.3]], m.grnShade, m.edge, 0.6);
  poly(ctx, [[-28.0, -5.0], [-19.0, -9.5], [-19.0, -9.5], [-28.0, -5.0]], m.grnMid);
  // 正面屏幕光 + 阵营门牌
  poly(ctx, [[-26.6, -7.0], [-20.4, -10.0], [-20.4, -11.8], [-26.6, -8.8]], m.cyanGlow);
  poly(ctx, [[-26.6, -11.0], [-20.4, -14.0], [-20.4, -15.0], [-26.6, -12.0]], pal.mid);

  // 右侧液压升降臂（服务塔的一半，斜靠在箭体边）
  const towerX = 14.0;
  seg(ctx, towerX, 4.6, towerX, -21.0, m.steelMid, 2.6);
  seg(ctx, towerX, 4.6, towerX, -21.0, m.steelLit, 0.9);
  seg(ctx, towerX, -20.4, towerX - 6.4, -15.0, m.steelMid, 1.8);
  ring(ctx, towerX, -21.6, 1.9, 0.95, m.amberMid, m.edge, 0.4);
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
  paintDigPlatform(ctx, pal, m, {
    footprint: 1,
    shape: 'round',
    surface: 'concrete',
    hatch: [0, -0.6],
    hatchStyle: 'rocket',
    gantry: false,
    hazardStripes: false,
  });
  paintRocket(ctx, m, pal, { tier: 'light', x: 0.4, y: -1.6, boosters: 0, scale: 0.72 });
  // 贴边一间小控制箱
  poly(ctx, [[-11.6, -2.2], [-7.4, -4.2], [-7.4, -7.4], [-11.6, -5.4]], m.grnLit, m.edge, 0.55);
  poly(ctx, [[-10.8, -3.4], [-8.2, -4.6], [-8.2, -5.6], [-10.8, -4.4]], m.cyanGlow);
}

/**
 * 重型火箭发射井（`rocket_silo_heavy` · 760 金 · **2×2** · 时代 6 · 发 1 · 装 5）。
 *
 * 全家最"重"的一座：两格、军绿装甲板场地、四周立维护桁架、
 * 箭最高最粗、两侧挂四枚助推、前置两只燃料罐。
 * 它和基础井（也 2×2）的区分全靠**桁架 + 助推 + 装甲板**。
 */
export function paintSiloHeavy(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  paintDigPlatform(ctx, pal, m, {
    footprint: 2,
    shape: 'square',
    surface: 'armor',
    hatch: [0, -1.4],
    hatchStyle: 'rocket',
    gantry: true,
    hazardStripes: false,
  });
  paintRocket(ctx, m, pal, { tier: 'heavy', x: 0, y: -3.0, boosters: 4 });
  // 前置两只躺着的燃料罐（暗示"装 5 个人"的运力）
  for (const tx of [-15.0, 13.0] as const) {
    ring(ctx, tx, 5.6, 4.6, 2.4, m.steelMid, m.edge, 0.5);
    ring(ctx, tx, 4.0, 4.6, 2.4, m.steelLit, m.edge, 0.5);
    poly(ctx, [[tx - 4.6, 4.0], [tx + 4.6, 4.0], [tx + 4.6, 5.6], [tx - 4.6, 5.6]], m.steelMid, m.edge, 0.5);
    seg(ctx, tx - 1.4, 4.2, tx + 1.4, 4.2, m.amberMid, 1.4);
  }
  // 前沿黄条纹（重型设备场地，警告意味最强）
  for (let i = 0; i < 4; i++) {
    const t = (i - 1.5) * 5.2;
    seg(ctx, -26 + Math.abs(t) * 0.2 + t * 0.3, 8.2, -21 + Math.abs(t) * 0.2 + t * 0.3, 12.0, m.amberMid, 1.8);
  }
}

/**
 * 高级火箭发射井（`rocket_silo_advanced` · 1150 金 · **1×1** · 时代 7 · 发 3 · 装 6）。
 *
 * 规则特意写"**高级的反而占地小**——高级靠紧凑换运力"（`silo.ts` 注释）。
 * 所以画面上必须体现"挤"：一格之内塞满——装甲板场地 + 最高的箭 + 四角全是设备。
 * **拥挤感本身就是"高级"的语言**，不要给它留白。
 */
export function paintSiloAdvanced(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  paintDigPlatform(ctx, pal, m, {
    footprint: 1,
    shape: 'square',
    surface: 'armor',
    hatch: [0, -0.8],
    hatchStyle: 'rocket',
    // 一格立柱子会顶出去，靠零件补"满满当当"的观感
    gantry: false,
    hazardStripes: false,
  });
  paintRocket(ctx, m, pal, { tier: 'adv', x: 0, y: -1.4, boosters: 2, scale: 0.86 });
  // 四角设备
  ring(ctx, -9.4, 1.2, 1.7, 0.9, m.amberMid, m.edge, 0.4);
  ring(ctx, 9.0, 0.4, 1.7, 0.9, m.amberMid, m.edge, 0.4);
  // 右侧数据塔（细杆 + 青顶灯）
  seg(ctx, 9.6, -1.0, 9.6, -11.0, m.steelMid, 1.1);
  ring(ctx, 9.6, -11.4, 0.9, 0.5, m.cyanGlow);
  // 左侧控制屏
  poly(ctx, [[-11.4, -2.6], [-7.8, -4.4], [-7.8, -6.4], [-11.4, -4.6]], m.cyanGlow, m.edge, 0.4);
}

/**
 * 导弹发射井（`missile_silo` · 380 金 · 1×1 · 时代 6）。
 *
 * 和火箭井共用同一块场地（组件 A），但井口是**冷发射**样式：
 * 洞里全黑、四角撑出冷弹发撑杆。这是"看到就知道是导弹、不是火箭"的唯一线索，
 * 所以那四根撑杆画粗一点、加黄顶。
 */
export function paintMissileSilo(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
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
  // 井边待发的一枚短导弹
  paintRocket(ctx, m, pal, { tier: 'light', x: 7.2, y: -2.2, boosters: 0, scale: 0.62 });
  // 侧面发射控制箱
  poly(ctx, [[-11.8, 0.2], [-8.4, -1.4], [-8.4, -3.6], [-11.8, -2.0]], m.grnLit, m.edge, 0.5);
  poly(ctx, [[-11.2, -0.8], [-9.0, -1.8], [-9.0, -2.6], [-11.2, -1.6]], m.cyanGlow);
}

/* =========================================================================
   九、六个"桁架舱格"模组（组件 C 换参数 + 各挂一件东西）
   ========================================================================= */

/**
 * 太阳能舱（`station-solar` · 240 金 · +12 电）。
 *
 * ── 2026-12-03 返工两次，最后一次是用户定的形状 ──
 *
 * 第一版：方箱子 + 两侧各一片小板 → 箱子抢视线，"在发电"看不出来。
 * 第二版：细桅杆 + 两片板 → 立起来的，用户觉得不对。
 * **最终版（用户原话："就改成铺地上的一整块大电池板吧"）**：
 * 整格就是**一块平铺在甲板上的大电池板**，不立起来、不做方舱。
 *
 * 画法要点：
 * - 板子铺成菱形（跟着甲板的等轴测走），占满一格；
 * - 板面上切 4×3 的电池片格子，格线用淡青——一格格的小方块就是太阳能板的通用形状语言；
 * - 板子四周留一圈**深色边框**（真实太阳能板的铝框），把它从甲板色里托出来；
 * - 只加一样东西：板边一只小接线盒 + 一根短电缆，说明"电从这里送出去"。
 */
export function paintStationSolar(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);

  // 铺在甲板上的薄板：菱形，占满一格（半宽 16.4、半深 9.4 —— 一格是 38×19 的菱形）
  const a = 16.4;
  const b = 9.4;
  // 板子有一点点厚度（很薄，2 像素），不然像贴在甲板上的一张纸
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
  // 方向一：从西北边到东南边（三条平行线）
  for (let i = 1; i <= 3; i++) {
    const t = i / 4;
    // 左上边（-ia,0 → 0,-ib）上的点 → 右下边（0,ib → ia,0）上的点
    const x0 = -ia + ia * t;
    const y0 = -ib * t;
    const x1 = ia * t;
    const y1 = ib - ib * t;
    seg(ctx, x0, y0, x1, y1, m.panelMid, 0.55);
  }
  // 方向二：从东北边到西南边（两条平行线，做出 3 列）
  for (let i = 1; i <= 2; i++) {
    const t = i / 3;
    const x0 = ia * (1 - t);
    const y0 = -ib * (1 - t);
    const x1 = -ia * (1 - t);
    const y1 = ib * (1 - t);
    seg(ctx, x0, y0, x1, y1, m.panelMid, 0.55);
  }

  // 受光的西北半边提亮（每片电池片上一条短高光，做出玻璃反光）
  for (let r = 0; r < 2; r++) {
    for (let c = 0; c < 3; c++) {
      const cx = -ia * 0.5 + ia * 0.34 * c + ia * 0.12;
      const cy = -ib * 0.5 + ib * 0.3 * r + ib * 0.2;
      seg(ctx, cx, cy, cx + 2.4, cy + 1.2, m.cyanGlow, 0.7);
    }
  }

  // 接线盒（板子东南角一只小方盒）+ 电缆
  poly(ctx, [[ia * 0.66, ib * 0.22], [ia * 0.86, ib * 0.12], [ia * 0.86, ib * 0.02], [ia * 0.66, ib * 0.12]], m.steelMid, m.edge, 0.45);
  seg(ctx, ia * 0.76, ib * 0.07, ia * 1.02, ib * 0.22, m.gunDark, 1.2);

  // 阵营色标：西南边一小段铝框刷成阵营色
  seg(ctx, -a * 0.92, b * 0.06, -a * 0.5, b * 0.42, pal.mid, 2.4);
}

/**
 * 维生仓（`station-life-support` · 360 金 · 半径 3 内免疫外空环境）。
 *
 * 它是"密封仓"，所以画成**竖立的圆柱罐**（不是方箱）：
 * 圆罐在方舱群里一眼就能挑出来，这也符合它"最耐打"的定位。
 * 罐身两道黄环 + 顶部一只氧气循环风扇。
 */
export function paintStationLife(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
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

  // 顶部氧气循环风扇（三片叶 + 青光）
  ring(ctx, 0, -h - 2.4, 2.6, 1.3, m.steelMid, m.edge, 0.45);
  for (let i = 0; i < 3; i++) {
    const ang = (i / 3) * Math.PI * 2 + 0.4;
    seg(ctx, 0, -h - 2.4, Math.cos(ang) * 2.2, -h - 2.4 + Math.sin(ang) * 1.1, m.cyanGlow, 0.8);
  }
  // 一根通到甲板的生命保障管
  seg(ctx, 4.8, -3.0, 8.4, -1.0, m.steelMid, 1.1);
}

/**
 * 推进器舱（`station-thruster` · 420 金 · 航速 +1 / 台）。
 *
 * 全站唯一"能看出方向"的模块——规则要求它必须造在核心舱**下半区**，
 * 所以画面上喷口一定要朝**下（东南）**，让人一眼知道"这个是往那边推的"。
 *
 * ── 2026-12-03 返工（用户："推进器喷口不够突出，现在看着还是方壳子是主体"）──
 *
 * 上一版的问题：方壳占满一格、喷口缩在底下两个小喇叭口，
 * 视线自然落在方壳上，读成"一个箱子"。
 *
 * 现在把主次反过来：
 * 1. **方壳缩到上半格**（lift 只到 7.6，半深缩到 5.4），它退成"机座"；
 * 2. **两个喷口放大**（半径 5.4，喇叭口张到 7.2），并且**往下伸到格外**，
 *    占掉整格的下半部分——下面那一半画面全是喷口；
 * 3. **加尾焰**（三层同心：外橘红、中橙黄、内亮白），
 *    虽然模型是静止的，但一点短焰能立刻读出"这是喷口不是箱子"；
 * 4. 喷口之间加一根横梁，把两台连成一组，看起来像"主推力组"。
 */
export function paintStationThruster(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);

  // 机座的一半尺寸（与下面 paintHullBox 的调用保持一致，喷管要对齐它的左侧面）
  const A = 11.6;
  const B = 5.4;
  const H = 7.6;

  // 机座（缩小，只占上半格，退成配角）
  paintHullBox(ctx, m, { lift: H, roof: 'dark', halfW: A, halfD: B, ribs: false });

  // 阵营色带（机座上一条）
  poly(ctx, [[-A, -6.2], [-A, -7.6], [0, -4.4], [0, -3.0]], pal.mid);

  /*
   * ── 主推力组：两个钟形喷管，**从机座的左侧面伸出去、朝外侧** ──
   *
   * 2026-12-03 第四次返工（用户："这个推进器的 2 个喷口的起点之前是方舱的 2 个侧面，
   * 后来放大的时候又跑到了顶面。我们改一下，2 个喷口都从方舱的左侧面连接朝向外侧"）。
   *
   * 前三次都错在**起点挂错了地方**：
   *   · 第一版接在方舱底部（正下方）→ 读作"往下喷"；
   *   · 第三次接在顶面（`neckY = -6.2`，那已经在甲板以上）→ 更不对，像从盖子上长出来的。
   *
   * 现在按用户定的**接在左侧面（西侧那条面）**：
   *
   *   左侧面的四个角（`paintHullBox` 里）：
   *       w  = (-A, -H)     ← 左上（顶面西南角）
   *       s  = ( 0,  B - H) ← 右上（顶面南角）
   *       sb = ( 0,  B)     ← 右下（地面南角）
   *       wb = (-A,  0)     ← 左下（地面西南角）
   *
   * 也就是说这条面是一条**从左上到右下斜着下来的四边形**。
   * 两个喷管就分别挂在它上沿的两个位置上（上口、下口），
   * 轴向朝**左下**（离开方舱、指向画面外侧下方）——这才是"尾部推力"的方向。
   */
  /**
   * 画一枚喷管。起点落在**左侧面**上，轴线平行于**顶面与右侧面的棱**。
   *
   * ── 2026-12-03 第五次返工（用户给出的几何条件）──
   *
   * 用户："这两个喷口看上去要从方舱掉下来了。我认为两个喷口与方舱接触点圆心的连线
   * 应该**平行于顶面与左侧面之间的那个棱**，每个喷口的轴线应该**平行于
   * 顶面与右侧面之间的那个棱的朝向**。"
   *
   * 换成坐标（方舱顶面四角 n(0,-B-H) / e(A,-H) / s(0,B-H) / w(-A,-H)）：
   *
   *   顶面与左侧面的棱 = w → s = (A, B)       → 两个接触点的连线沿这个方向
   *   顶面与右侧面的棱 = s → e = (A, -B)      → 喷管轴线平行这个方向
   *
   * 上一版错在哪：接触点沿"左侧面的中线"排（竖向），轴线朝左下 130°。
   * 这两条线跟方舱的任何一个棱都不平行，喷管看起来是**斜插在面上**的，
   * 所以才有"要掉下来"的感觉。现在接触点贴着棱、轴线贴着另一条棱，它就"长在"方舱上了。
   *
   * ══════════════════════════════════════════════════════════════════
   * 五个参数分别是什么（2026-12-03 用户："我不知道那 5 个参数分别代表什么，
   * 所以都是试探调整"——这里写清楚，以后直接对着改，不用返工）
   * ══════════════════════════════════════════════════════════════════
   *
   * 坐标系：原点在**这一格的中心、脚底**。x 往右为正、y 往**下**为正。
   * 「左侧面」指的是方舱朝**左前（西南）**的那一面，就是屏幕左下那一块。
   *
   * ┌────┬──────────┬────────────────────────────────────────────────┐
   * │ 序 │ 参数     │ 是什么                                          │
   * ├────┼──────────┼────────────────────────────────────────────────┤
   * │ 1  │ `da`     │ **左右分开多少**。左侧面上两喷管的横距。          │
   * │    │          │ 自动关于面心对称：一个 -da、一个 +da。            │
   * │    │          │ 0 = 重合；0.3 已经拉得很开。**推荐 0.15 ~ 0.30**。│
   * ├────┼──────────┼────────────────────────────────────────────────┤
   * │ 2  │ `db`     │ **上下错开多少**。一个偏上、一个偏下。            │
   * │    │          │ 0 = 同一高度。**推荐 0 ~ 0.20**。                 │
   * ├────┼──────────┼────────────────────────────────────────────────┤
   * │ 3  │ `out`    │ **喷管多长**，单位是"格"（1 = 一格边长）。        │
   * │    │          │ 左侧面在 x=1 处，伸出去 0.6 已经很明显。         │
   * │    │          │ **推荐 0.55 ~ 0.75**；超过 0.8 会顶出格子。      │
   * ├────┼──────────┼────────────────────────────────────────────────┤
   * │ 4  │ `rN`     │ **根部半径**（接触点那端），单位是"半格"。        │
   * │    │          │ 0.1 ≈ 一格的十分之一。**推荐 0.08 ~ 0.13**。      │
   * ├────┼──────────┼────────────────────────────────────────────────┤
   * │ 5  │ `rM`     │ **口部半径**，必须比 rN 大。**推荐 0.20 ~ 0.28**。│
   * └────┴──────────┴────────────────────────────────────────────────┘
   *
   * 单位说明：`out` / `rN` / `rM` 现在都是**三维空间里的格数**
   * （因为喷管已经到了三维坐标里算，不再是屏幕像素）。
   * 换算参考：`out` 0.62 大致等于屏幕上的 13 像素。
   *
   * **近大远小是自动的**：两枚喷管在三维里尺寸相同，
   * 但沿 +Y 伸出去之后，离镜头远的那枚投影出来会自然小一圈。
   * **不需要**再手工给它们不同的 rM。
   * ══════════════════════════════════════════════════════════════════
   */
  const nozzle = (da: number, db: number, out: number, rN: number, rM: number) => {
    /*
     * ══ 第七次返工（2026-12-03，用户指出根本问题）══
     *
     * 用户："推进器 2 个喷口的底面不在同一平面上，同时也不平行于左侧面，
     * 导致就算把轴线和连线都搞好了甚至对称也搞了，也一直感觉有问题。
     * 感觉想要达成这个效果或许 2 个喷口还不能一个大小，得有一点点的近大远小。"
     *
     * 这段话把前六版的问题一次说穿了。前六版一直在**屏幕二维坐标**里凑：
     * 取接触点、定轴线、画椭圆口沿——每个零件单看都对，
     * 但它们拼起来不是一个立体的东西，因为**喷口底面根本没有被当成一个平面**。
     *
     * 现在改成**真三维**：给喷管一个真实的三维位置和三维朝向，
     * 再把每个点投影到屏幕。这样三件事自动就对了，不用再一项项凑：
     *   1. 底面是同一个三维平面上的圆 → 投影出来自然"两个口沿在同一个面上"；
     *   2. 轴向沿 -X（左侧面的法线方向）→ 严格垂直于左侧面；
     *   3. 离镜头近的那一枚投影出来更大 → **近大远小自动出现**，
     *      两枚不再需要手工给不同尺寸。
     *
     * 三维基向量（从 `paintHullBox` 的菱形反推，等轴测 2:1）：
     *   X 方向走过 1 单位（一个格边）→ 屏幕 (+A, +B)
     *   Y 方向走过 1 单位           → 屏幕 (-A, +B)
     *   Z 方向向下 1 单位（机身全高）→ 屏幕 (0, +H)
     *
     * 代入方舱顶面四角验证（x,y ∈ [0,1]，z=0 是顶面）：
     *   n(0,0) → (0, -13)      e(1,0) → (11.6, -7.6)
     *   s(1,1) → (0, -2.2)     w(0,1) → (-11.6, -7.6)
     * 与 `paintHullBox` 完全一致，所以这套坐标是可信的。
     *
     * 左侧面是 **y = 1 那一张面**（w 到 s 到 sb 到 wb），它的外法线是 **+Y**。
     * 所以喷管沿 **+Y** 伸出去，天然垂直于左侧面、底面天然是同一个平面。
     */
    const P3 = (x: number, y: number, z: number): [number, number] => [
      A * (x - y),
      B * (x + y) - (B + H) + H * z,
    ];

    /*
     * 接触点（三维）：在 y = 1 这张左侧面上，用 x / z 定位。
     *   x ∈ [0,1] 沿"顶面与左侧面的棱"方向（用户第五次说的那条棱）
     *   z ∈ [0,1] 竖直向下（0 = 顶面，1 = 地面）
     * 两个喷管仍以面心 (0.5, 0.5) 对称。
     */
    const cx3 = 0.5 + da;
    const cz3 = 0.5 + db;
    const p0 = P3(cx3, 1, cz3);

    /*
     * 轴向：三维 (0, 1, 0.3) 归一化 —— 沿 **+Y**（左侧面外法线，严格垂直）
     * 再带一点向下，让喷口略朝下，读作"尾部推力"而不是水平横放。
     */
    const dl = Math.hypot(1, 0.30);
    const dy3 = 1 / dl;
    const dz3 = 0.30 / dl;

    // 垂直于轴向的两个三维单位向量，用来长出圆形截面
    //   e1：沿 x（在面上横向）
    //   e2：垂直于轴向与 e1（约朝上偏外）
    const e1x = 1;
    const e1y = 0;
    const e1z = 0;
    const e2x = 0;
    const e2y = -dz3;
    const e2z = dy3;

    /**
     * 在轴向距离 t 处、绕轴转 theta、半径 r 的三维点 → 屏幕。
     *
     * **近大远小**：`t` 越大 → y 越大 → 三维坐标里 y 越大，
     * 在投影里横向越靠左、越"远"。同时按 t 加一点透视放大，
     * 让近的那枚略大一点——这就是用户说的"得有一点点的近大远小"。
     */
    const ringPt = (t: number, theta: number, r: number): [number, number] => {
      const cs = Math.cos(theta) * r;
      const sn = Math.sin(theta) * r;
      const x = cx3 + e1x * cs + e2x * sn;
      const y = 1 + dy3 * t + e1y * cs + e2y * sn;
      const z = cz3 + dz3 * t + e1z * cs + e2z * sn;
      return P3(x, y, z);
    };

    /*
     * 钟形轮廓：半径沿轴向按 t^1.9 增长。
     * 沿轴向采样 12 段，每段取左右两侧的边缘点（theta = 0 与 PI），
     * 再按三段明暗切带——和之前一样，但每一点都是三维投出来的。
     */
    const steps = 12;
    const N = 16; // 一圈的采样数
    const prof = (t: number) => rN + (rM - rN) * Math.pow(t, 1.9);

    // 先铺外轮廓（深色打底）
    const outline: Array<[number, number]> = [];
    for (let i = 0; i <= steps; i++) {
      const t = (i / steps) * out;
      const r = prof(i / steps);
      outline.push(ringPt(t, Math.PI * 0.5, r));
    }
    for (let i = steps; i >= 0; i--) {
      const t = (i / steps) * out;
      const r = prof(i / steps);
      outline.push(ringPt(t, Math.PI * 1.5, r));
    }
    poly(ctx, outline, m.gunDark, m.edge, 0.7);

    /*
     * 三条明暗带：把圆周切成 3 段（受光 / 中调 / 背光）。
     * 每段是一条"沿轴向铺开的面片"：先沿一侧的弧走上去，再从另一侧走回来。
     */
    const bandFaces: Array<[number, number, string]> = [
      [-Math.PI * 0.5, Math.PI * 0.12, m.hullLit], // 上侧受光（最亮，用舱段白而不是钢白）
      [Math.PI * 0.12, Math.PI * 0.58, m.steelMid], // 中调
      [Math.PI * 0.58, Math.PI * 1.5, m.gunMid], // 下侧背光
    ];
    const arcSteps = 5;
    for (const [a0, a1, col] of bandFaces) {
      const pts: Array<[number, number]> = [];
      for (let i = 0; i <= steps; i++) {
        const t = (i / steps) * out;
        const r = prof(i / steps);
        pts.push(ringPt(t, a0, r));
      }
      for (let k = 1; k <= arcSteps; k++) {
        const th = a0 + (a1 - a0) * (k / arcSteps);
        pts.push(ringPt(out, th, rM));
      }
      for (let i = steps; i >= 0; i--) {
        const t = (i / steps) * out;
        const r = prof(i / steps);
        pts.push(ringPt(t, a1, r));
      }
      for (let k = arcSteps - 1; k >= 1; k--) {
        const th = a0 + (a1 - a0) * (k / arcSteps);
        pts.push(ringPt(0, th, rN));
      }
      poly(ctx, pts, col);
    }

    /*
     * 高光条：真实金属圆筒上一定有一条窄而亮的高光。
     * 这条是"体积感"的最后一块拼图——三段明暗给出大形，
     * 一条高光让人相信它是**反光的圆筒**而不是一块涂了三色的板。
     */
    {
      const hw0 = Math.PI * 0.30;
      const hw1 = Math.PI * 0.42;
      const hp: Array<[number, number]> = [];
      for (let i = 0; i <= steps; i++) {
        const t = (i / steps) * out;
        hp.push(ringPt(t, -hw0, prof(i / steps) * 0.97));
      }
      for (let i = steps; i >= 0; i--) {
        const t = (i / steps) * out;
        hp.push(ringPt(t, -hw1, prof(i / steps) * 0.97));
      }
      poly(ctx, hp, m.hullTop);
    }

    /*
     * 口沿：直接在三维里画一个圆，再投影成多边形。
     * 这一句就是"底面在同一个平面、且垂直于轴向"的保证——
     * 因为圆本来就在垂直于轴的那个平面上。
     */
    const mouth: Array<[number, number]> = [];
    for (let k = 0; k < N; k++) {
      mouth.push(ringPt(out, (k / N) * Math.PI * 2, rM));
    }
    poly(ctx, mouth, m.gunDark, m.edge, 0.7);

    /*
     * ── 口内的深度（2026-12-03 第八次返工）──
     *
     * 用户："体积感有点不行，喷口顶部和底面都几乎一条线了。"
     *
     * 根因不在角度，而在**内壁只缩了 0.04（几乎贴着口沿）**：
     * 口沿看起来就是一块薄片，没有"往里凹进去"的深度，
     * 于是整个口被读成一条线。
     *
     * 现在按真实钟形喷管的做法分三圈往内退：
     *   1. 口沿外圈（深钢）
     *   2. 退进 `depth` 的内壁（暗，能看到筒壁的厚度）
     *   3. 再退进 `depth × 2` 的深处（更暗，后面才是推力光）
     * 三层之间必须有明显的**明暗差**，体积才出得来。
     */
    /*
     * 第三层：最深处（全暗，射流的"隧道"尽头）
     *
     * 进深为什么给到 0.42：这是算出来的，不是猜的。
     * 轴向是 (0, 0.958, 0.287)，投影到屏幕纵向只有 `0.287 × H ≈ 2.2` 像素/格。
     * 进深 0.13 格 → 屏幕上只有 **0.28 像素**，等于看不见，口沿就成了一条线。
     * 给到 0.42 格 → 约 0.9 像素，加上三层明暗差，才读得出"凹进去"。
     */
    const depth = 0.42; // 内壁往里退的深度（格）

    // 第一层：口沿内侧的一圈壁（比 rM 略小，颜色亮一档 = 金属口唇）
    const lip: Array<[number, number]> = [];
    for (let k = 0; k < N; k++) lip.push(ringPt(out - 0.012, (k / N) * Math.PI * 2, rM * 0.93));
    poly(ctx, lip, m.steelMid);

    // 第二层：退进去的中壁（暗）
    const midWall: Array<[number, number]> = [];
    for (let k = 0; k < N; k++) midWall.push(ringPt(out - depth * 0.5, (k / N) * Math.PI * 2, rM * 0.8));
    poly(ctx, midWall, m.panelDark);

    // 第三层：最深处（全暗，射流的"隧道"尽头）
    const deep: Array<[number, number]> = [];
    for (let k = 0; k < N; k++) deep.push(ringPt(out - depth, (k / N) * Math.PI * 2, rM * 0.62));
    poly(ctx, deep, m.voidDark);

    /*
     * 内壁上缘的受光弧，画在最深处到中壁之间——
     * 因为光从西北上方来，只有"上侧"的内壁被照到。
     * 这一条弧是**深度感的关键**：没有它，往里退多少都还是平的。
     */
    const litArc: Array<[number, number]> = [];
    for (let k = 0; k <= 10; k++) {
      const th = Math.PI * 0.08 + (k / 10) * Math.PI * 0.84;
      litArc.push(ringPt(out - depth * 0.2, th, rM * 0.86));
    }
    for (let k = 10; k >= 0; k--) {
      const th = Math.PI * 0.08 + (k / 10) * Math.PI * 0.84;
      litArc.push(ringPt(out - depth * 0.85, th, rM * 0.66));
    }
    poly(ctx, litArc, m.steelLit);

    // 口内透出推力光（两圈，都在最深处，说明"里面在烧"）
    for (const [rf, col] of [[0.42, 'rgba(255, 196, 110, 0.72)'], [0.20, 'rgba(255, 252, 240, 0.94)']] as const) {
      const g: Array<[number, number]> = [];
      for (let k = 0; k < N; k++) g.push(ringPt(out - depth * 1.02, (k / N) * Math.PI * 2, rM * rf));
      poly(ctx, g, col);
    }

    // 根部法兰（贴在左侧面上，说明"接在这里"）
    const f0 = ringPt(0, 0, rN * 1.5);
    const f1 = ringPt(0, Math.PI, rN * 1.5);
    seg(ctx, f0[0], f0[1], f1[0], f1[1], m.panelDark, 1.6);

    // 接触点本身（可选中圈的一部分，标记"长在这里"）
    void p0;
  };

  /*
   * 两枚喷管：以左侧面重心为中心**严格对称**排布（见 nozzle 里关于双参数坐标的说明）。
   *
   *   da/db 是对称偏移：一个往上偏、一个往下偏，两点中点正好落在面的重心上。
   *   两枚尺寸完全相同 —— 不对称的尺寸会破坏稳的感觉，而这台机器要看起来稳。
   *
   * 轴线平行于顶面东棱（s→e），所以它们整整齐齐地贴着左侧面伸出去。
   */
  nozzle(-0.25, -0.01, 0.62, 0.085, 0.27);
  nozzle(0.25, 0.01, 0.68, 0.09, 0.28);

  // 顶部燃料管 + 阀门（机座顶上）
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
  paintHullBox(ctx, m, { lift: 7.6, roof: 'white', halfW: 13.0, halfD: 7.4 });

  // 可俯仰的支架（从箱顶伸出一段，相机筒架在它顶端）
  const pivX = 1.0;
  const pivY = -12.2;
  seg(ctx, pivX - 1.6, -7.6, pivX, pivY, m.steelMid, 2.2);
  seg(ctx, pivX + 1.6, -7.6, pivX, pivY, m.steelMid, 2.2);
  // 俯仰关节
  ring(ctx, pivX, pivY, 2.8, 1.6, m.steelMid, m.edge, 0.55);
  ring(ctx, pivX, pivY - 0.3, 1.4, 0.8, m.amberMid);

  /*
   * 相机筒：从关节往**左上方**伸出，明显上抬。
   * 用一根粗线 + 一条高光表现圆柱，口径比筒身大一圈做出镜筒的喇叭口。
   */
  const ang = -Math.PI * 0.60; // 约 108°，指向左上偏上
  const ux = Math.cos(ang);
  const uy = Math.sin(ang);
  const R = 3.6;
  const tailX = pivX;
  const tailY = pivY;
  const headX = pivX + ux * 10.6;
  const headY = pivY + uy * 10.6;

  // 筒身
  seg(ctx, tailX, tailY, headX, headY, m.gunMid, R * 2);
  // 上缘高光（受光在西/北，所以上侧亮）
  seg(ctx, tailX + R * 0.5 * uy, tailY - R * 0.5 * ux, headX + R * 0.5 * uy, headY - R * 0.5 * ux, m.steelLit, 1.8);
  // 下缘暗线
  seg(ctx, tailX - R * 0.7 * uy, tailY + R * 0.7 * ux, headX - R * 0.7 * uy, headY + R * 0.7 * ux, m.panelDark, 1.2);

  // 筒身两道加强环（沿筒轴等距）
  for (const t of [0.3, 0.62]) {
    const px = tailX + (headX - tailX) * t;
    const py = tailY + (headY - tailY) * t;
    seg(ctx, px + R * 0.95 * uy, py - R * 0.95 * ux, px - R * 0.95 * uy, py + R * 0.95 * ux, m.panelDark, 1.5);
  }

  // 筒口：一圈亮边 + 中间青色镜片（画成椭圆，朝向筒轴）
  ring(ctx, headX, headY, R * 1.16, R * 1.0, m.steelLit, m.edge, 0.65);
  ring(ctx, headX, headY, R * 0.72, R * 0.6, m.cyanGlow, m.panelDark, 0.45);
  // 遮光罩：筒口上沿一小片翘起的挡板（镜头语言，也帮"斜向上"读出来）
  poly(
    ctx,
    [[headX - R * 1.1, headY - R * 0.7], [headX + R * 1.1, headY + R * 0.1], [headX - R * 0.6, headY + R * 0.9], [headX - R * 1.4, headY - R * 0.1]],
    m.gunDark,
    m.edge,
    0.5,
  );

  // 尾部散热鳍（三片，朝右下）
  for (let i = 0; i < 3; i++) {
    const fx = tailX - ux * (2.0 + i * 1.6);
    const fy = tailY - uy * (2.0 + i * 1.6);
    seg(ctx, fx, fy - 2.2, fx - uy * 3.2, fy + ux * 3.2, m.steelMid, 1.0);
  }

  // 阵营色标（箱体侧面一条）
  poly(ctx, [[-13.0, -3.4], [-13.0, -4.8], [0, -1.4], [0, 0]], pal.mid);
}

/**
 * 功耗/研究类模块的公共外形：标准方箱 + 顶面一块斜开的面板。
 *
 * 微重力研究室、材料研究室、通讯模块都长这样，区别只在**面板上画什么**。
 * 这样处理是有意的：它们规则上都是"贴一名航天员才工作"的功能舱，
 * 外形统一反而好认——"看到这种白箱子就知道要派人"。
 */
function paintLabBase(ctx: CanvasRenderingContext2D, m: SpaceMat, pal: { mid: string; lit: string; shade: string }): void {
  paintHullBox(ctx, m, { lift: 10.0, roof: 'white', halfW: 13.0, halfD: 7.4 });
  // 侧面一条任务色带（阵营）
  poly(ctx, [[-10.4, -3.2], [-10.4, -4.6], [0, -1.4], [0, 0]], pal.mid);
  // 顶面设备口（一只小圆盖，暗示"上面接了东西"）
  ring(ctx, -3.0, -10.6, 2.4, 1.2, m.hullMid, m.edge, 0.45);
}

/**
 * 微重力研究室（`station-lab-gravity` · 450 金 · 每座金币 +10%，上限 +40%）。
 *
 * ── 2026-12-03 第 3 期返工（用户："顶面的东西有些小，很难被注意到"）──
 *
 * 上一版的离心机只有半径 5.4，缩到一格大小时糊成一个小圈。现在：
 * - 离心机**几乎占满整个顶面**（半径 9.6），三根辐条也加粗；
 * - 加一个**高出一截的外环**（画成两圈，有筒壁厚度），远看是一台大转盘；
 * - 转盘中心加亮青光，成为这一格最亮的点。
 */
export function paintStationLabGravity(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  paintLabBase(ctx, m, pal);

  const cx = 0.6;
  const cy = -10.6;

  // 外环筒壁：两圈椭圆之间夹一层，做出"有厚度的大转盘"
  ring(ctx, cx, cy, 9.8, 5.0, m.steelMid, m.edge, 0.65);
  ring(ctx, cx, cy - 1.4, 9.8, 4.9, m.steelLit, m.edge, 0.6);
  // 环内的暗面（让转盘看起来是凹的）
  ring(ctx, cx, cy - 1.4, 8.0, 3.9, m.gunMid);

  // 三根粗辐条（从中心到外环）
  for (let i = 0; i < 3; i++) {
    const ang = (i / 3) * Math.PI * 2 + 0.5;
    seg(ctx, cx, cy - 1.4, cx + Math.cos(ang) * 8.6, cy - 1.4 + Math.sin(ang) * 4.0, m.steelLit, 2.0);
  }
  // 中心轴（一亮一暗两层，强调这是"转"的中心）
  ring(ctx, cx, cy - 1.4, 2.2, 1.1, m.cyanGlow, m.panelDark, 0.5);

  // 基座上一次运行指示灯
  ring(ctx, -10.0, -4.2, 1.2, 0.6, m.amberMid, m.edge, 0.4);
}

/**
 * 材料研究室（`station-lab-material` · 450 金 · 每座护甲 +1，上限 +5）。
 *
 * ── 2026-12-03 第 3 期返工（和微重力研究室一起被说"顶面东西太小"）──
 *
 * 既然微重力那台改成了"大转盘"，材料这边就不能也是一块圆的东西。
 * 现在**故意用棱角**做对立面：
 * - 顶面斜靠一块**又大又厚的方形装甲试片**（几乎占满顶面），
 *   上面画三道横纹表示"这是复合层的断面"；
 * - 试片旁边一台**方形的熔炼炉**，正面一个暖色方口；
 * - 再加一根立起来的小钢架，把试片支住。
 *
 * 一眼区分：转盘是圆的、软的；试片是方的、硬的。
 */
export function paintStationLabMaterial(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  paintLabBase(ctx, m, pal);

  // 大试片：一块厚板斜靠在顶面西北侧（占顶面大半）
  poly(ctx, [[-11.6, -11.4], [3.2, -17.6], [12.6, -12.4], [-2.2, -6.2]], m.steelLit, m.edge, 0.7);
  // 板厚（下缘一条暗边，说明它是有厚度的板，不是纸片）
  poly(ctx, [[-11.6, -11.4], [-2.2, -6.2], [-2.2, -4.2], [-11.6, -9.4]], m.gunMid, m.edge, 0.6);
  poly(ctx, [[12.6, -12.4], [-2.2, -6.2], [-2.2, -4.2], [12.6, -10.4]], m.gunDark, m.edge, 0.6);
  // 板面的三道复合层横纹（断面感）
  for (let i = 1; i <= 3; i++) {
    const t = i / 4;
    seg(ctx, -11.6 + 13.4 * t + 2.0, -11.4 + 1.2 * t - 0.4, 3.2 + 9.4 * t + 2.0, -17.6 + 5.2 * t - 0.4, m.panelDark, 0.7);
  }
  // 四角铆钉
  for (const [px, py] of [[-10.4, -11.0], [2.6, -16.8], [11.6, -12.2], [-1.4, -6.8]] as const) {
    ring(ctx, px, py, 1.0, 0.5, m.steelMid, m.panelDark, 0.35);
  }

  // 方形熔炼炉（顶面东南角）
  poly(ctx, [[5.0, -8.6], [5.0, -14.2], [12.4, -10.6], [12.4, -5.0]], m.gunMid, m.edge, 0.6);
  poly(ctx, [[5.0, -14.2], [8.4, -15.8], [12.4, -14.0], [12.4, -10.6]], m.steelMid, m.edge, 0.55);
  // 炉口的暖光（全图唯一一处暖色光，一眼就是"在加热"）
  poly(ctx, [[6.4, -9.6], [6.4, -12.2], [9.0, -11.0], [9.0, -8.4]], 'rgba(255, 176, 88, 0.75)', m.edge, 0.45);

  // 支住试片的小钢架
  seg(ctx, -4.0, -8.0, -4.0, -11.0, m.steelMid, 1.2);
}

/**
 * 通讯模块（`station-comm` · 340 金 · 每座视野 +1，上限 +3）。
 *
 * 强化"通讯"：一根高桅杆 + 三圈逐渐变小的信号弧（画成弧线段，别画成实心圆），
 * 再加一只朝上的小碟。信号弧是这里最要紧的元素——它一眼表达"往外发信号"。
 */
export function paintStationComm(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  paintHullBox(ctx, m, { lift: 9.2, roof: 'white', halfW: 12.4, halfD: 7.0 });
  poly(ctx, [[-9.4, -3.0], [-9.4, -4.4], [0, -1.2], [0, 0.2]], pal.mid);

  // 主桅杆
  const mx = -1.0;
  seg(ctx, mx, -8.2, mx, -16.4, m.steelMid, 1.5);
  seg(ctx, mx, -8.2, mx, -16.4, m.steelLit, 0.5);
  // 顶部小碟
  ring(ctx, mx + 1.6, -16.0, 3.0, 1.4, m.hullLit, m.edge, 0.5);
  ring(ctx, mx + 1.6, -16.0, 1.6, 0.7, m.cyanGlow);

  // 三圈信号弧（自顶部向左上扩散）
  for (let i = 0; i < 3; i++) {
    const r = 3.4 + i * 2.6;
    ctx.beginPath();
    ctx.ellipse(mx + 1.0, -17.0, r, r * 0.5, 0, Math.PI * 1.1, Math.PI * 1.9);
    ctx.strokeStyle = m.cyanGlow;
    ctx.lineWidth = 0.7 - i * 0.12;
    ctx.stroke();
  }
  // 横杆（双极天线）
  seg(ctx, mx - 3.4, -13.0, mx + 3.4, -13.0, m.steelMid, 1.0);
}

/* =========================================================================
   十、第 3 期：核心舱 + 三件特殊设备
   ========================================================================= */

/**
 * 空间站核心舱（`station-core` · 造价 0 · 只能由发射井送上轨道 · 1×1）。
 *
 * **整座站的主体**：它是不动的工人（能盖本站任意一块甲板），也是废墟接管时重生的那个。
 *
 * ── 2026-12-03 返工两次 ──
 *
 * 第一版："更大的方箱子 + 顶上一圈环" → 用户："**看不出来是什么东西，玩家看了会懵**"。
 * 第二版：改成"横躺的大圆筒 + 两端法兰" → 用户："**更加看不出来了**"。
 *   反思：站上其它 15 个模块全是"立在甲板上的方壳子"，
 *   突然来一根横躺的筒，在一堆竖着的方壳里反而是最不协调的那个。
 *
 * **最终版（用户定的思路）**："方壳子还是可以留着……整体上和舱口的设计一样
 * （因为它们有重复的功能），然后再加一些机械臂元素表示能建造，加一个小相机筒表示能看。"
 *
 * 所以这一版就是**舱口 + 三件事**：
 * 1. **和舱口同一套躯体**：立体方壳 + 顶上一个隆起的贯通圆筒对接口
 *    （两者确实都有"接送人和货"的功能，长得像是对的）；
 * 2. **两条小机械臂**（能建造 → 它就是那个"不动的工人"）；
 * 3. **一只小相机筒**（能"看" → 轨道观测技能）。
 *
 * 和舱口的区分靠：**舱口只有那个筒；核心舱是"筒 + 两侧各伸一条臂 + 一只镜头"**，
 * 零件数明显更多、更"忙"——这正是"本体 vs 单一功能模块"的差别。
 */
export function paintStationCore(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);

  // 躯体：和舱口同款方壳（比普通舱格略大一圈，因为它要"镇场"）
  paintHullBox(ctx, m, { lift: 9.4, roof: 'white', halfW: 13.4, halfD: 7.6 });

  /* ── 1. 顶端贯通圆筒对接口（和舱口同一套画法）── */
  const hx = 0.8;
  const hy = -10.8;
  poly(ctx, [[hx - 5.6, hy], [hx + 5.6, hy], [hx + 5.6, hy - 4.4], [hx - 5.6, hy - 4.4]], m.hullMid, m.edge, 0.55);
  ring(ctx, hx, hy, 5.6, 2.8, m.hullShade, m.edge, 0.55);
  ring(ctx, hx, hy - 4.4, 5.6, 2.8, m.hullLit, m.edge, 0.6);
  // 筒口：一半黑（通里面）、一半内壁受光
  ctx.beginPath();
  ctx.ellipse(hx, hy - 4.4, 3.9, 1.95, 0, Math.PI, Math.PI * 2);
  ctx.fillStyle = m.panelDark;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(hx, hy - 4.4, 3.9, 1.95, 0, 0, Math.PI);
  ctx.fillStyle = m.hullMid;
  ctx.fill();
  // 口边的黄黑警示圈
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    seg(ctx, hx + Math.cos(ang) * 4.7, hy - 4.4 + Math.sin(ang) * 2.4, hx + Math.cos(ang) * 5.4, hy - 4.4 + Math.sin(ang) * 2.75, m.amberMid, 1.0);
  }

  /*
   * ── 2. 两条小机械臂（"能建造"）──
   * 一条往东南伸、一条往西南伸，各两节带关节，末端是小夹具。
   * 现在全站只有 `station-cannon` 有机械臂，核心舱这两条画得**小一号、更细**，
   * 表示"干活的手"而不是"攻击的剪"，不会和它混。
   */
  const arm = (
    sx: number, sy: number,
    j1x: number, j1y: number,
    j2x: number, j2y: number,
    side: 1 | -1,
  ) => {
    // 第一节
    seg(ctx, sx, sy, j1x, j1y, m.steelMid, 2.6);
    seg(ctx, sx, sy - 0.5, j1x, j1y - 0.5, m.steelLit, 0.9);
    // 关节
    ring(ctx, j1x, j1y, 1.9, 1.1, m.steelMid, m.edge, 0.5);
    ring(ctx, j1x, j1y - 0.25, 0.95, 0.55, m.amberMid);
    // 第二节
    seg(ctx, j1x, j1y, j2x, j2y, m.steelMid, 2.1);
    seg(ctx, j1x, j1y - 0.4, j2x, j2y - 0.4, m.steelLit, 0.7);
    // 末端小夹具（两片小钳口，张开的）
    poly(ctx, [[j2x, j2y], [j2x + 3.4 * side, j2y - 2.0], [j2x + 4.0 * side, j2y - 0.8], [j2x + 0.8 * side, j2y + 1.2]], m.gunMid, m.edge, 0.5);
    poly(ctx, [[j2x + 0.4 * side, j2y + 0.9], [j2x + 3.8 * side, j2y + 2.6], [j2x + 3.0 * side, j2y + 3.6], [j2x - 0.5 * side, j2y + 2.0]], m.gunDark, m.edge, 0.5);
  };
  // 右臂（往东南，短而收，别伸出格子）
  arm(10.6, -7.2, 14.6, -9.6, 17.4, -8.0, 1);
  // 左臂（往西南，对称但更短）
  arm(-10.6, -7.2, -14.2, -9.4, -16.0, -7.2, -1);

  /*
   * ── 3. 一只小相机筒（"能看" → 轨道观测）──
   * 架在方壳东南侧，斜朝上、筒口对着前方。比遥感模块那只**明显小一号**：
   * 核心舱的相机只是"顺带有个眼睛"，遥感才是"专职的大镜头"。
   */
  const pivX = 8.6;
  const pivY = -6.4;
  seg(ctx, pivX, -0.4, pivX, pivY, m.steelMid, 1.6);
  ring(ctx, pivX, pivY, 2.0, 1.1, m.steelMid, m.edge, 0.5);
  const cAng = -Math.PI * 0.66;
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

  // 方壳正面一条青色观察带（"里面的总控室"，也让整块不至于太素）
  poly(ctx, [[-13.4, -3.6], [-13.4, -5.2], [0, -1.6], [0, 0]], m.cyanGlow);

  // 阵营色标
  poly(ctx, [[-13.4, -6.4], [-13.4, -7.8], [-4.0, -3.4], [-4.0, -2.0]], pal.mid);
}

/**
 * 攻击型机械臂（`station-cannon` · 620 金 · 30 伤害 / 回合）。
 *
 * 名字 2026-12-02 从「轨道炮舱」改成了「攻击型机械臂」，
 * **画法必须跟着改名字走**：不能画成一根炮管，要画成**能伸出去抓/剪的折叠臂**。
 * 否则玩家看到一根炮会觉得"说好的机械臂呢"。
 *
 * 结构：方箱基座 + 两节可折叠臂（带关节圆盘）+ 末端一副液压剪（开口朝外）。
 * 臂朝**东南**伸出去——那是"同一轨道上邻站"的方向感，也符合它向外攻击的定位。
 */
export function paintStationCannon(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  paintHullBox(ctx, m, { lift: 8.6, roof: 'dark', halfW: 12.4, halfD: 7.0, ribs: false });

  // 基座上的回转台（这只机械臂能转方向）
  ring(ctx, 0, -8.6, 5.2, 2.6, m.steelMid, m.edge, 0.55);
  ring(ctx, 0, -9.2, 3.4, 1.7, m.steelLit);

  // 第一节臂：从回转台往东南伸
  const j0: [number, number] = [0, -9.6];
  const j1: [number, number] = [9.6, -4.4];
  seg(ctx, j0[0], j0[1], j1[0], j1[1], m.steelMid, 4.2);
  seg(ctx, j0[0], j0[1] - 0.8, j1[0], j1[1] - 0.8, m.steelLit, 1.6);
  // 第一节上的液压缸（让"能用力"看得出来）
  seg(ctx, 2.2, -8.2, 6.6, -5.8, m.gunMid, 1.6);

  // 关节
  ring(ctx, j1[0], j1[1], 2.6, 1.5, m.steelMid, m.edge, 0.5);
  ring(ctx, j1[0], j1[1] - 0.4, 1.4, 0.8, m.amberMid);

  // 第二节臂：从关节再往上拐一点
  const j2: [number, number] = [15.2, -12.4];
  seg(ctx, j1[0], j1[1], j2[0], j2[1], m.steelMid, 3.6);
  seg(ctx, j1[0], j1[1] - 0.7, j2[0], j2[1] - 0.7, m.steelLit, 1.3);

  // 末端液压剪：两片颚，开口朝右上（外）
  poly(ctx, [[j2[0], j2[1]], [j2[0] + 6.0, j2[1] - 3.4], [j2[0] + 7.0, j2[1] - 1.6], [j2[0] + 1.4, j2[1] + 1.6]], m.gunMid, m.edge, 0.55);
  poly(ctx, [[j2[0] + 0.6, j2[1] + 1.2], [j2[0] + 6.6, j2[1] + 4.2], [j2[0] + 5.4, j2[1] + 5.6], [j2[0] - 0.8, j2[1] + 2.8]], m.gunDark, m.edge, 0.55);
  // 剪刃的高光（只在一侧，体现金属刃口）
  seg(ctx, j2[0] + 1.6, j2[1] - 0.8, j2[0] + 5.4, j2[1] - 2.6, m.steelLit, 0.7);

  // 阵营色标
  poly(ctx, [[-12.4, -4.0], [-12.4, -5.4], [0, -2.0], [0, -0.6]], pal.mid);
}

/**
 * 舱口（`station-hatch` · 350 金 · 一个口进出都用它 · 每回合各一次）。
 *
 * 2026-12-02 把「出舱口」和「入舱口」合并成了一个建筑，所以画法上
 * **千万不要画成一扇单向的门**——它要同时表达"能出"和"能进"。
 *
 * 做法：方箱顶上开一个**圆筒状的对接口**（上下贯通的感觉），
 * 筒口一半是暗的（通里面）、一半有亮边（朝外面），
 * 再加两条小导轨分别指向内和外——一条给人走出去，一条给人走进来。
 */
export function paintStationHatch(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  paintHullBox(ctx, m, { lift: 8.0, roof: 'white', halfW: 12.4, halfD: 7.0 });

  // 舱口主体是个隆起的短圆筒（比顶面高一截，看得出"这里能通人"）
  const hx = 1.0;
  const hy = -9.4;
  poly(ctx, [[hx - 5.2, hy], [hx + 5.2, hy], [hx + 5.2, hy - 4.0], [hx - 5.2, hy - 4.0]], m.hullMid, m.edge, 0.55);
  ring(ctx, hx, hy, 5.2, 2.6, m.hullShade, m.edge, 0.55);
  ring(ctx, hx, hy - 4.0, 5.2, 2.6, m.hullLit, m.edge, 0.6);
  // 筒口：一半黑（通里面）、一半是内壁受光
  ctx.beginPath();
  ctx.ellipse(hx, hy - 4.0, 3.6, 1.8, 0, Math.PI, Math.PI * 2);
  ctx.fillStyle = m.panelDark;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(hx, hy - 4.0, 3.6, 1.8, 0, 0, Math.PI);
  ctx.fillStyle = m.hullMid;
  ctx.fill();

  // 两条导轨：一条朝外（右前）、一条朝内（左后）——出和进
  seg(ctx, hx + 5.4, hy - 1.2, hx + 10.8, hy + 2.0, m.amberMid, 1.8);
  seg(ctx, hx - 5.4, hy - 1.2, hx - 9.6, hy - 4.2, m.cyanGlow, 1.8);

  // 筒边的黄黑警示圈（开口处的标准语言）
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    seg(ctx, hx + Math.cos(ang) * 4.4, hy - 4.0 + Math.sin(ang) * 2.2, hx + Math.cos(ang) * 5.0, hy - 4.0 + Math.sin(ang) * 2.5, m.amberMid, 1.0);
  }

  // 阵营色标
  poly(ctx, [[-12.4, -4.2], [-12.4, -5.6], [0, -2.2], [0, -0.8]], pal.mid);
}

/**
 * 太空装甲（`station-armor` · 300 金 · 生命 180 / 护甲 14 · 不发电）。
 *
 * 规则原话："它的作用很朴素——**它站在那儿**"。所以画法就该是个**墩子**：
 * 又矮又宽又厚的装甲块，看起来谁都不想剪它。
 *
 * 刻意做成**全家最矮的模块**（lift 只有 5.2，普通舱格 10），
 * 而且顶部是一整块厚重的复合装甲板——"矮而厚"就是它的视觉定义。
 * 表面画几道装甲分块缝 + 一条黄警示带，说明"这是个挡板，不是设备"。
 */
export function paintStationArmor(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);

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

  // 两个侧面：用深色钢板，明显比舱段"重"
  poly(ctx, [w, s, sb, wb], m.gunMid, m.edge, 0.62);
  poly(ctx, [e, s, sb, eb], m.gunDark, m.edge, 0.62);
  // 侧面装甲块缝（横向三条，像叠起来的板）
  for (const t of [0.28, 0.56, 0.84]) {
    seg(ctx, -a, -h * t + b, 0, -h * t + b, m.voidDark, 0.6);
    seg(ctx, a, -h * t + b, 0, -h * t + b, m.voidDark, 0.6);
  }

  // 顶面：一整块厚装甲板
  poly(ctx, [n, e, s, w], m.steelMid, m.edge, 0.7);
  poly(ctx, [n, [0, -b * 0.3 - h], [-a * 0.56, -h + b * 0.14], w], m.steelLit);

  // 顶面的装甲分块（四块，靠缝拆开）
  seg(ctx, n[0], n[1], s[0], s[1], m.gunMid, 0.7);
  seg(ctx, w[0], w[1], e[0], e[1], m.gunMid, 0.7);
  // 四角的螺栓
  for (const p of [n, e, s, w]) {
    ring(ctx, p[0] * 0.62, p[1] * 0.62, 1.2, 0.6, m.gunDark, m.edge, 0.4);
  }

  // 黄警示带（横贯顶面，说明"这是挡人的"）
  poly(ctx, [[-a * 0.86, -h - b * 0.1], [a * 0.86, -h - b * 0.1], [a * 0.86, -h - b * 0.1 + 1.8], [-a * 0.86, -h - b * 0.1 + 1.8]], m.amberMid);

  // 阵营色标（一小块，别抢）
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
): void {
  const s = suitMat(dim);
  const k = o.h; // 身高倍率
  const edge = m.edge;

  ctx.save();
  ctx.scale(k, k);

  // ── 落地影（西北受光 → 影子在东南）──
  shadow(ctx, 1.2, 0.5, 4.0, 1.7);

  // ── 腿：两条粗厚的宇航服腿（白色，膝盖处有一道环）──
  poly(ctx, [[-2.3, -8.4], [-0.5, -8.4], [-1.0, -0.4], [-2.9, -0.4]], s.shade, edge, 0.5);
  poly(ctx, [[0.3, -8.4], [2.1, -8.4], [2.3, -0.4], [0.6, -0.4]], s.mid, edge, 0.5);
  // 靴子（深色厚重）
  poly(ctx, [[-3.2, -0.6], [-0.7, -0.6], [-0.6, 0.7], [-3.4, 0.7]], m.gunDark, edge, 0.45);
  poly(ctx, [[0.4, -0.6], [2.6, -0.6], [2.8, 0.7], [0.4, 0.7]], m.gunMid, edge, 0.45);
  // 膝盖加强环
  seg(ctx, -2.4, -4.2, -0.8, -4.2, s.lit, 0.7);
  seg(ctx, 0.5, -4.2, 2.1, -4.2, s.lit, 0.7);

  // ── 躯干：宇航服上身（宽厚，白色）──
  poly(ctx, [[-3.2, -15.2], [3.0, -15.0], [3.2, -8.2], [-3.2, -8.4]], s.mid, edge, 0.6);
  // 受光面（左上）
  poly(ctx, [[-3.0, -15.0], [-0.2, -14.9], [-0.2, -8.5], [-3.0, -8.6]], s.lit);
  // 背光面（右下）
  poly(ctx, [[1.4, -14.8], [3.0, -14.8], [3.1, -8.3], [1.4, -8.4]], s.shade);

  // ── 胸前生命维持控制盒（宇航服最标志性的东西）──
  poly(ctx, [[-1.9, -13.4], [1.5, -13.3], [1.5, -10.4], [-1.9, -10.5]], m.hullShade, edge, 0.5);
  // 两个指示灯
  ring(ctx, -1.0, -12.4, 0.55, 0.5, m.cyanGlow);
  ring(ctx, 0.2, -12.3, 0.55, 0.5, m.amberMid);
  // 控制盒下沿一道槽
  seg(ctx, -1.7, -11.0, 1.3, -10.95, m.panelDark, 0.7);

  // ── 阵营识别：右肩一条色带 + 左臂袖标（面积小，照 era6 的量级）──
  poly(ctx, [[-3.2, -14.6], [-0.4, -14.5], [-0.4, -13.2], [-3.2, -13.3]], pal.mid);
  poly(ctx, [[-2.9, -14.5], [-1.2, -14.45], [-1.2, -13.35], [-2.9, -13.4]], pal.lit);

  // ── 外护甲板（突击队以上才有）──
  if (o.plates) {
    // 胸甲：一块梯形硬板盖在躯干前
    poly(ctx, [[-2.6, -14.4], [2.4, -14.2], [2.6, -9.6], [-2.6, -9.8]], m.grnMid, edge, 0.55);
    poly(ctx, [[-2.4, -14.2], [-0.2, -14.1], [-0.2, -9.7], [-2.4, -9.8]], m.grnLit);
    // 肩甲：两片向外翘的板
    poly(ctx, [[-4.4, -14.8], [-2.6, -15.4], [-2.4, -13.6], [-4.0, -13.2]], m.grnMid, edge, 0.5);
    poly(ctx, [[4.0, -14.6], [2.4, -15.2], [2.6, -13.4], [3.9, -13.0]], m.grnShade, edge, 0.5);
    // 护甲上的阵营小条
    poly(ctx, [[-2.2, -11.6], [1.0, -11.5], [1.0, -10.6], [-2.2, -10.7]], pal.mid);
  }

  // ── 背包 ──
  if (o.pack === 'small') {
    poly(ctx, [[-4.0, -14.6], [-3.0, -14.6], [-3.0, -9.4], [-4.0, -9.4]], m.hullShade, edge, 0.45);
    seg(ctx, -3.6, -13.6, -3.6, -10.2, m.steelMid, 0.6);
  } else if (o.pack === 'big') {
    // 大背包：含两条管路，暗示有推进/维生
    poly(ctx, [[-5.4, -15.4], [-3.0, -15.4], [-3.0, -8.6], [-5.4, -8.6]], m.hullShade, edge, 0.55);
    poly(ctx, [[-5.2, -15.2], [-4.2, -15.2], [-4.2, -8.8], [-5.2, -8.8]], m.hullMid);
    // 顶部两只小喷口（轨道空降师的姿态喷口）
    ring(ctx, -4.6, -15.8, 1.0, 0.5, m.steelMid, edge, 0.4);
    seg(ctx, -3.2, -13.0, -2.4, -11.0, m.steelMid, 0.8);
    seg(ctx, -3.2, -11.6, -2.4, -10.2, m.steelMid, 0.8);
  }

  // ── 手臂与武器 ──
  // 后臂（持握那只，先画）
  poly(ctx, [[1.4, -14.6], [2.7, -14.4], [3.0, -9.8], [1.8, -10.0]], s.shade, edge, 0.5);

  // 前臂 + 武器按类型
  if (o.weapon === 'none') {
    // 无武器：双手垂下（航天员的样子）
    poly(ctx, [[-3.0, -14.4], [-2.0, -14.4], [-2.4, -9.8], [-3.4, -9.9]], s.lit, edge, 0.5);
    poly(ctx, [[1.6, -14.4], [2.6, -14.3], [2.8, -9.9], [1.8, -10.0]], s.mid, edge, 0.5);
  } else if (o.weapon === 'drill' || o.weapon === 'rifle' || o.weapon === 'longrifle' || o.weapon === 'launcher') {
    // 前臂横抱
    poly(ctx, [[-2.6, -14.2], [-1.4, -14.2], [0.6, -11.6], [-0.6, -11.2]], s.lit, edge, 0.5);
  }

  if (o.weapon === 'drill') {
    // 电钻 + 工具腰带（工程师）
    seg(ctx, 0.4, -11.4, 6.2, -9.4, m.gunDark, 1.5);
    ring(ctx, 6.6, -9.2, 1.4, 1.0, m.steelLit, edge, 0.45);
    seg(ctx, 6.6, -9.2, 8.6, -8.5, m.amberMid, 1.0);
    // 腰带上的两只工具
    poly(ctx, [[-2.8, -9.2], [-1.6, -9.2], [-1.6, -7.8], [-2.8, -7.8]], m.gunMid);
    poly(ctx, [[0.6, -9.1], [1.4, -9.1], [1.4, -8.0], [0.6, -8.0]], m.steelMid);
  } else if (o.weapon === 'rifle' || o.weapon === 'longrifle') {
    const L = o.weapon === 'longrifle' ? 12.4 : 9.2;
    // 步枪：一条深色长条 + 弹匣 + 瞄准镜
    seg(ctx, -1.0, -11.2, L, -12.6, edge, 2.4);
    seg(ctx, -1.0, -11.2, L, -12.6, m.gunDark, 1.4);
    seg(ctx, 2.0, -11.6, 2.6, -9.4, m.gunDark, 1.2);
    seg(ctx, 1.2, -12.4, 3.4, -12.7, m.steelMid, 0.8);
    // 长枪加一个青色瞄具
    if (o.weapon === 'longrifle') ring(ctx, 4.4, -12.9, 0.9, 0.5, m.cyanGlow);
  } else if (o.weapon === 'launcher') {
    // 肩部发射器：扛在肩上的一根粗筒
    seg(ctx, -1.6, -16.0, 7.4, -17.2, edge, 3.0);
    seg(ctx, -1.6, -16.0, 7.4, -17.2, m.steelMid, 1.8);
    ring(ctx, 7.8, -17.3, 1.6, 1.0, m.gunDark, edge, 0.45);
    ring(ctx, 7.8, -17.3, 0.8, 0.5, m.cyanGlow);
    // 副手托举
    seg(ctx, 0.4, -13.8, 1.2, -15.8, s.lit, 1.4);
  }

  // ── 头盔 ──
  const hy = -19.2;
  // 颈部
  poly(ctx, [[-1.1, -15.2], [1.1, -15.2], [1.1, -16.4], [-1.1, -16.4]], s.shade, edge, 0.45);

  if (o.helm === 'dome') {
    // 大圆罩：整个人从头盔里透出来，最"航天"的那一种
    ring(ctx, 0.2, hy, 2.9, 2.6, s.lit, edge, 0.6);
    // 面罩（下半部，深青）
    ctx.beginPath();
    ctx.ellipse(0.2, hy + 0.5, 2.3, 2.0, 0, 0, Math.PI);
    ctx.fillStyle = s.visorDark;
    ctx.fill();
    // 面罩上的反光
    seg(ctx, -1.0, hy + 0.2, 0.8, hy - 0.4, s.visor, 0.9);
    // 头顶高光
    ring(ctx, -0.6, hy - 1.1, 1.3, 0.8, s.lit);
  } else if (o.helm === 'winged') {
    // 带短翼的大盔（轨道空降师：空降兵的感觉）
    poly(ctx, [[-2.4, hy - 1.6], [0.2, hy - 3.4], [2.6, hy - 1.6], [2.4, hy + 1.8], [-2.2, hy + 1.8]], s.lit, edge, 0.6);
    // 两片短翼（向两侧后掠）
    poly(ctx, [[-2.4, hy - 1.4], [-4.8, hy - 2.6], [-4.2, hy + 0.2], [-2.3, hy + 0.4]], m.grnMid, edge, 0.5);
    poly(ctx, [[2.6, hy - 1.4], [4.8, hy - 2.4], [4.4, hy + 0.3], [2.5, hy + 0.4]], m.grnShade, edge, 0.5);
    // 面罩
    poly(ctx, [[-1.9, hy - 0.4], [2.1, hy - 0.6], [2.0, hy + 1.6], [-1.8, hy + 1.6]], s.visorDark, edge, 0.45);
    seg(ctx, -1.2, hy + 0.1, 0.9, hy - 0.2, s.visor, 0.9);
  } else {
    // visor：双筒目镜（轨道空天军，最"机械"的一种）
    poly(ctx, [[-2.6, hy - 1.8], [0.2, hy - 3.4], [2.8, hy - 1.8], [2.6, hy + 1.8], [-2.4, hy + 1.8]], o.goldTrim ? m.amberShade : s.lit, edge, 0.6);
    // 两只目镜筒
    ring(ctx, -1.0, hy - 0.2, 1.3, 0.9, m.gunDark, edge, 0.4);
    ring(ctx, 1.3, hy - 0.3, 1.3, 0.9, m.gunDark, edge, 0.4);
    ring(ctx, -1.0, hy - 0.2, 0.7, 0.45, m.cyanGlow);
    ring(ctx, 1.3, hy - 0.3, 0.7, 0.45, m.cyanGlow);
    // 头顶一根短天线
    seg(ctx, 1.8, hy - 2.6, 2.6, hy - 5.0, m.steelMid, 0.7);
  }

  // 金色描边（最高级兵种，只描肩线，不做整身）
  if (o.goldTrim) {
    seg(ctx, -3.2, -14.8, 3.0, -14.6, m.amberLit, 1.1);
    seg(ctx, -2.6, -14.4, -2.6, -9.8, m.amberMid, 0.8);
  }

  ctx.restore();
}

/* =========================================================================
   十二、五个宇航兵（组件 H 换六项参数）
   ========================================================================= */

/**
 * 五个人的参数对照（金额 / 血量 / 护甲 / 攻击 都写在每段注释里，方便对照）。
 *
 * | 兵种 | 金 | 血 | 甲 | 攻 | 高 | 盔 | 背包 | 护甲板 | 武器 | 金边 |
 * |---|---|---|---|---|---|---|---|---|---|---|
 * | 航天员 | 220 | 24 | 2 | 3 | 1.00 | 圆罩 | 小 | 无 | 无 | 无 |
 * | 航天工程师 | 300 | 36 | 4 | 6 | 1.00 | 圆罩 | 小 | 无 | 电钻 | 无 |
 * | 太空突击队 | 380 | 52 | 6 | 34 | 1.10 | 圆罩 | 小 | **有** | 步枪 | 无 |
 * | 轨道空降师 | 480 | 140 | 14 | 50 | 1.18 | **短翼** | **大** | 有 | 长枪 | 无 |
 * | 轨道空天军 | 760 | 340 | 24 | 140 | **1.32** | **双筒目镜** | 大 | 有 | **肩发** | **有** |
 *
 * 设计原则：**递进要能一眼看出来**。所以每一项都往上加一件东西，
 * 而且加到"最高级"的时候连描边颜色都变了（金色），
 * 让 760 金那台在整个屏幕上都是最扎眼的那个人。
 */

/** 航天员（220 金 · 血 24 · 甲 2 · 攻 3 · 射程 1）—— 最朴素的探索者 */
export function paintAstronaut(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  paintSuit(ctx, pal, m, opts.dim, { h: 1.0, helm: 'dome', pack: 'small', plates: false, weapon: 'none', goldTrim: false });
}

/** 航天工程师（300 金 · 血 36 · 甲 4 · 攻 6 · 射程 2）—— 拿电钻，能修舱段 */
export function paintSpaceEngineer(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  paintSuit(ctx, pal, m, opts.dim, { h: 1.0, helm: 'dome', pack: 'small', plates: false, weapon: 'drill', goldTrim: false });
}

/** 太空突击队（380 金 · 血 52 · 甲 6 · 攻 34 · 射程 3）—— 加护甲板 + 步枪，能走虚空 */
export function paintSpaceTrooper(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  paintSuit(ctx, pal, m, opts.dim, { h: 1.1, helm: 'dome', pack: 'small', plates: true, weapon: 'rifle', goldTrim: false });
}

/** 轨道空降师（480 金 · 血 140 · 甲 14 · 攻 50 · 射程 6）—— 短翼盔 + 大背包 + 长枪 */
export function paintOrbitalTrooper(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  paintSuit(ctx, pal, m, opts.dim, { h: 1.18, helm: 'winged', pack: 'big', plates: true, weapon: 'longrifle', goldTrim: false });
}

/** 轨道空天军（760 金 · 血 340 · 甲 24 · 攻 140 · 射程 6）—— 双筒目镜 + 肩部发射器 + 金边 */
export function paintOrbitalGuard(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  paintSuit(ctx, pal, m, opts.dim, { h: 1.32, helm: 'visor', pack: 'big', plates: true, weapon: 'launcher', goldTrim: true });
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
  paintLunarPad(ctx, m, 2);

  // 中央连接枢纽
  ring(ctx, 0, -4.4, 7.0, 3.4, m.hullMid, m.edge, 0.6);
  ring(ctx, 0, -6.4, 7.0, 3.4, m.hullLit, m.edge, 0.6);
  ring(ctx, 0, -6.4, 4.0, 1.9, m.hullMid);

  // 四个圆柱舱段，围成一圈（先画远端两个，近端两个后画）
  const pods: Array<readonly [number, number, number]> = [
    [-11.0, -12.0, 1], // 西北
    [11.0, -12.4, 0.95], // 东北
    [-9.6, -1.0, 0.9], // 西南
    [10.2, -1.8, 0.92], // 东南
  ];
  for (const [px, py, sc] of pods) {
    const rr = 4.6 * sc;
    const hh = 8.6 * sc;
    // 筒身
    poly(ctx, [[px - rr, py], [px, py + rr * 0.5], [px, py + rr * 0.5 - hh], [px - rr, py - hh]], m.hullMid, m.edge, 0.6);
    poly(ctx, [[px + rr, py], [px, py + rr * 0.5], [px, py + rr * 0.5 - hh], [px + rr, py - hh]], m.hullShade, m.edge, 0.6);
    // 顶盖
    ring(ctx, px, py + rr * 0.5 - hh, rr, rr * 0.5, m.hullLit, m.edge, 0.55);
    // 筒身上的舷窗（一点青光，说明里面有人）
    ring(ctx, px - rr * 0.4, py - hh * 0.45, 1.3, 0.9, m.cyanGlow);
  }

  // 连接通道（枢纽到各舱段的管子）
  for (const [px, py] of pods) {
    seg(ctx, 0, -5.4, px, py - 3.0, m.hullMid, 2.0);
  }

  // 穹顶骨架：中央上方一圈半圆拱（只画骨架，不画实心，免得挡住舱段）
  ctx.beginPath();
  ctx.ellipse(0, -6.4, 8.4, 7.2, 0, Math.PI * 1.02, Math.PI * 1.98);
  ctx.strokeStyle = m.steelMid;
  ctx.lineWidth = 1.3;
  ctx.stroke();
  // 拱上的三道肋
  for (const t of [0.3, 0.5, 0.7]) {
    const ang = Math.PI * (1.02 + t * 0.96);
    seg(ctx, 0, -6.4, Math.cos(ang) * 8.4, -6.4 + Math.sin(ang) * 7.2, m.steelMid, 0.9);
  }

  // 顶部信标 + 阵营旗
  seg(ctx, 0, -13.6, 0, -17.4, m.steelMid, 1.1);
  ring(ctx, 0, -17.8, 1.2, 0.7, m.cyanGlow);
  poly(ctx, [[0.4, -17.4], [5.0, -16.2], [4.4, -14.8], [0.4, -15.8]], pal.mid, m.edge, 0.45);

  // 台基上的阵营色带
  poly(ctx, [[-14.0, 1.4], [-9.0, 3.9], [-8.0, 2.8], [-13.0, 0.3]], pal.shade);
}

/**
 * 氦-3 采集站（`moon_helium3` · 380 金 · 1×1 · 血 90 · 每回合 +127 金）。
 *
 * 氦-3 是从**月壤里烤出来**的，所以画法核心是"开采 + 处理"：
 * 一台斜插进地里的**采样钻**（管子从台基插向月壤）、
 * 一只**储罐**、和一段**加热炉管**。
 *
 * 认别关键：**那根斜插的管子**。别的月球建筑都立在地上，只有它是"往地里插"的。
 */
export function paintMoonHelium3(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  paintLunarPad(ctx, m, 1);

  // 斜插进地里的采样管（从台基东南角斜向左上）
  seg(ctx, 9.0, 3.4, -2.0, -8.0, m.gunMid, 2.6);
  seg(ctx, 9.0, 3.4, -2.0, -8.0, m.steelLit, 0.9);
  // 管口的采样头（在台基外沿，正在"插下去"）
  ring(ctx, 9.4, 3.8, 1.6, 0.9, m.amberMid, m.edge, 0.45);

  // 储罐：一只立着的圆柱（氦-3 装在这里）
  const tx = -4.4;
  poly(ctx, [[tx - 4.2, -2.0], [tx, -0.2], [tx, -12.0], [tx - 4.2, -13.8]], m.hullMid, m.edge, 0.6);
  poly(ctx, [[tx + 4.2, -2.0], [tx, -0.2], [tx, -12.0], [tx + 4.2, -13.8]], m.hullShade, m.edge, 0.6);
  ring(ctx, tx, -12.0, 4.2, 2.0, m.hullLit, m.edge, 0.55);
  // 罐身两道黄环 + 液位窗
  for (const yy of [-5.4, -9.0]) {
    poly(ctx, [[tx - 4.2, yy], [tx, yy + 2.0], [tx, yy + 1.0], [tx - 4.2, yy - 1.0]], m.amberMid);
  }
  ring(ctx, tx, -7.2, 1.2, 0.8, m.cyanGlow);

  // 加热炉管（从采样管接到储罐）
  seg(ctx, 3.0, -4.0, tx + 3.0, -6.0, m.steelMid, 1.6);

  // 阵营色带
  poly(ctx, [[-13.6, 1.2], [-9.4, 3.2], [-8.6, 2.2], [-12.8, 0.2]], pal.mid);
}

/**
 * 钛采矿站（`moon_titanium` · 520 金 · 1×1 · **只能建在环形山** · 每回合 +175 金）。
 *
 * 规则把它钉在**环形山**上（钛在陨石坑里），所以画面上要读得出"我在挖坑"：
 * 台基一角画一块**凹陷的坑口**（深色椭圆 + 一圈碎岩），
 * 一台**挖掘机斗**正伸进坑里，旁边堆着矿石。
 *
 * 和氦-3 的区分：氦-3 是"插管 + 储罐"（提炼），钛矿是"挖坑 + 矿斗"（采掘）。
 */
export function paintMoonTitanium(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  paintLunarPad(ctx, m, 1);

  // 坑口（深色椭圆，一圈碎岩）—— 这是"环形山"的暗示
  ring(ctx, -6.6, 2.2, 6.2, 2.9, m.regolithShade, m.edge, 0.6);
  ring(ctx, -6.6, 2.6, 4.8, 2.1, m.voidDark);
  // 坑边碎岩
  for (const [rx, ry] of [[-11.0, 0.4], [-2.6, 0.0], [-10.4, 4.2], [-2.0, 4.4]] as const) {
    ring(ctx, rx, ry, 1.2, 0.6, m.regolithLit, m.edge, 0.35);
  }

  // 挖掘臂：从右侧机身斜伸到坑里，末端一只矿斗
  const baseX = 6.4;
  const baseY = -6.0;
  seg(ctx, baseX, baseY, 0.4, 1.4, m.steelMid, 3.0);
  seg(ctx, baseX, baseY - 0.7, 0.4, 0.7, m.steelLit, 1.2);
  // 矿斗（张开的斗，对着坑）
  poly(ctx, [[0.4, 1.4], [-3.6, 3.4], [-4.6, 1.2], [-0.6, -0.4]], m.gunMid, m.edge, 0.6);
  // 斗里的矿石（暖褐色块，表示挖到了钛）
  poly(ctx, [[-2.6, 2.2], [-1.4, 2.8], [-2.0, 1.6]], m.amberShade);

  // 机身：一台方形选矿舱 + 传输带
  poly(ctx, [[2.0, -4.0], [2.0, -12.4], [11.2, -7.6], [11.2, 0.8]], m.hullMid, m.edge, 0.6);
  poly(ctx, [[2.0, -12.4], [6.0, -14.4], [11.2, -12.0], [11.2, -7.6]], m.hullLit, m.edge, 0.55);
  // 传输带（斜纹）
  for (let i = 0; i < 4; i++) {
    const t = i / 4;
    seg(ctx, 3.0 + t * 7.0, -3.4 + t * 3.0, 3.8 + t * 7.0, -5.0 + t * 3.0, m.panelDark, 0.7);
  }
  // 矿堆（机身旁边）
  poly(ctx, [[7.6, 1.4], [11.8, 1.0], [11.4, -0.6], [8.2, -0.2]], m.amberShade, m.edge, 0.45);

  // 阵营色带
  poly(ctx, [[-13.6, 1.2], [-9.4, 3.2], [-8.6, 2.2], [-12.8, 0.2]], pal.mid);
}

/**
 * 纪念碑（`moon_monument` · 400 金 · 1×1 · 每方 1 座 · **本方所有单位伤害 +10%**）。
 *
 * 它是"全军增益"，所以画法上唯一的要求是**肃穆、像纪念物**：
 * 一根**高而窄的方尖碑** + 一块刻了名字的基座 + 顶上一点青光。
 *
 * 注意**不要画得太花**：它没有机械结构，就是一块石头。
 * 在一堆机器里，那个"什么都不动的高东西"自然就跳出来了。
 */
export function paintMoonMonument(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  paintLunarPad(ctx, m, 1);

  // 双层基座
  poly(ctx, [[0, -4.6], [10.2, 0.6], [0, 5.8], [-10.2, 0.6]], m.regolithMid, m.edge, 0.6);
  poly(ctx, [[0, -6.6], [7.4, -2.8], [0, 1.0], [-7.4, -2.8]], m.regolithLit, m.edge, 0.6);

  // 方尖碑：一根向上收窄的高柱
  poly(ctx, [[-2.6, -2.4], [2.6, -2.4], [1.5, -26.0], [-0.4, -26.6]], m.hullLit, m.edge, 0.7);
  // 受光面（西北）
  poly(ctx, [[-2.6, -2.4], [-0.2, -2.4], [0.2, -26.4], [-0.4, -26.6]], m.hullTop);
  // 背光面（东南）
  poly(ctx, [[1.6, -2.4], [2.6, -2.4], [1.5, -26.0], [0.6, -26.2]], m.hullShade);

  // 碑面上的刻字（三道短横线，不写字，只表示"有铭文"）
  for (let i = 0; i < 3; i++) {
    const yy = -8.0 - i * 3.0;
    seg(ctx, -1.0, yy, 1.0, yy, m.panelDark, 0.9);
  }

  // 碑顶的青光（"这地方在给全军加成"的唯一信号）
  ring(ctx, 0.4, -26.8, 1.5, 0.8, m.cyanGlow, m.edge, 0.4);

  // 基座上的阵营色带 + 一圈黄线
  poly(ctx, [[-10.0, 0.8], [-6.0, 2.8], [-5.4, 2.0], [-9.4, 0.0]], pal.mid);
  seg(ctx, -8.6, 1.2, 8.6, 1.2, m.amberMid, 0.8);
}

/**
 * 质量投射器（`moon_mass_driver` · 900 金 · 1×1 · 攻 320 · 打地球）。
 *
 * 全家最贵的建筑之一，也是**唯一一座"打向另一张图"的武器**：
 * 规则说它向地球任意一格投下一枚载荷，爆心按 320 结算、半径 3 溅射。
 *
 * 所以画法必须一眼看出"这是个巨型炮"，而且是**斜指天空**的：
 * 一根又长又粗的**电磁加速导轨**（两条平行轨 + 中间的电枢），
 * 用桁架撑成大约 45° 仰角，指向天顶。
 * 导轨上画几道亮青的电弧，说明"这是电磁加速，不是火药"。
 */
export function paintMoonMassDriver(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  paintLunarPad(ctx, m, 1);

  // 回转基座（这台炮能调整方位）
  poly(ctx, [[0, -4.0], [9.4, 0.8], [0, 5.6], [-9.4, 0.8]], m.gunMid, m.edge, 0.65);
  ring(ctx, 0, -4.0, 6.2, 3.2, m.steelMid, m.edge, 0.6);
  ring(ctx, 0, -5.2, 4.4, 2.3, m.steelLit);

  /*
   * 加速导轨：从基座斜指**左上**（画面里"朝天"的方向）。
   * 两条平行轨 + 中间的电枢（一条更亮的细线）。
   */
  const x0 = 0;
  const y0 = -6.4;
  const x1 = -8.2;
  const y1 = -27.0;
  const rx = 2.3; // 半轨距

  // 桁架支撑（两侧各两根斜撑，让炮身站得住）
  seg(ctx, -6.4, -0.6, -2.0, -12.0, m.steelMid, 1.4);
  seg(ctx, 5.4, -0.2, -0.6, -12.6, m.steelMid, 1.4);
  seg(ctx, -2.6, -14.0, -5.4, -20.0, m.steelMid, 1.1);

  // 两条导轨（各是一根粗线 + 一条高光）
  for (const off of [-rx, rx]) {
    const ox = off * 0.82;
    const oy = off * 0.57;
    seg(ctx, x0 + ox, y0 + oy, x1 + ox, y1 + oy, m.edge, 3.6);
    seg(ctx, x0 + ox, y0 + oy, x1 + ox, y1 + oy, m.steelMid, 2.4);
    seg(ctx, x0 + ox - 0.4, y0 + oy - 0.4, x1 + ox - 0.4, y1 + oy - 0.4, m.steelLit, 0.7);
  }
  // 导轨之间的电枢（亮青，一段一段 = 正在加速的载荷）
  for (let i = 0; i < 5; i++) {
    const t = 0.28 + i * 0.15;
    const ax = x0 + (x1 - x0) * t;
    const ay = y0 + (y1 - y0) * t;
    seg(ctx, ax - rx * 0.82, ay - rx * 0.57, ax + rx * 0.82, ay + rx * 0.57, i % 2 === 0 ? m.cyanGlow : m.steelLit, 1.1);
  }
  // 炮口（出口端张开，一圈亮环）
  ring(ctx, x1, y1, 3.6, 2.0, m.gunDark, m.edge, 0.6);
  ring(ctx, x1, y1, 2.2, 1.2, m.cyanGlow);

  // 供电柜（导轨底部一台，青色散热格）
  poly(ctx, [[4.2, 0.2], [4.2, -5.6], [9.0, -3.2], [9.0, 2.6]], m.gunDark, m.edge, 0.55);
  for (let i = 0; i < 3; i++) {
    seg(ctx, 5.0, -0.4 + i * 1.6, 8.2, 1.2 + i * 1.6, m.cyanGlow, 0.9);
  }

  // 阵营色带
  poly(ctx, [[-13.6, 1.4], [-9.4, 3.4], [-8.6, 2.4], [-12.8, 0.4]], pal.mid);
}

/**
 * 接驳站（`landing-pad` · 224 金 · **2×2** · 血 100 · 只改降落点）。
 *
 * 规则："不发电、不产金，唯一的作用是**改降落点**——
 * 你这边的部队降落到这颗星球时，落在接驳站旁边那一圈空地上。"
 *
 * 所以画法就是一个**停机坪**：大片平整的台面 + 中央的 H 标线 +
 * 四角的导航灯 + 一台小吊臂（帮忙搬货）。**不要画成建筑**——它是块地。
 */
export function paintLandingPad(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  paintLunarPad(ctx, m, 2);

  // 停机坪的方形标线（四条边）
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

  // 中央 H 标线（两条竖线 + 一横）
  seg(ctx, -4.0, -2.4, -4.0, 1.2, 'rgba(240, 244, 246, 0.9)', 2.2);
  seg(ctx, 4.2, -2.6, 4.2, 1.0, 'rgba(240, 244, 246, 0.9)', 2.2);
  seg(ctx, -4.0, -0.7, 4.2, -0.8, 'rgba(240, 244, 246, 0.9)', 2.0);

  // 四角导航灯（黄，一闪一闪的那种，但这里是静态的暖黄点）
  for (const [px, py] of [[0, -b + 1.2], [a - 1.6, 0], [0, b - 1.2], [-a + 1.6, 0]] as const) {
    ring(ctx, px, py, 1.5, 0.8, m.amberLit, m.edge, 0.4);
  }

  // 东南角一台小吊臂（搬货用）
  seg(ctx, 16.0, 3.0, 16.0, -8.0, m.steelMid, 1.8);
  seg(ctx, 16.0, -7.8, 10.4, -10.4, m.steelMid, 1.3);
  seg(ctx, 10.6, -10.4, 10.6, -6.6, m.steelLit, 0.8);
  poly(ctx, [[9.6, -6.6], [11.6, -6.6], [11.2, -5.4], [10.0, -5.4]], m.amberMid, m.edge, 0.4);

  // 阵营色带（在坪面上）
  poly(ctx, [[-19.0, 2.2], [-13.0, 5.2], [-11.6, 3.8], [-17.6, 0.8]], pal.mid);
}

/**
 * 货箱（`cargo-pod` · 造价 0 · 1×1 · 血 60）。
 *
 * 规则："空投之后落地的是一个货箱——它就是一个建筑：占一格、挡路、有血有甲。
 * **人放完了箱子自己消失**。"
 *
 * 所以画法就是一个**箱子**，而且必须看起来"能装人"：
 * 一个方正的运输箱 + 顶上的投放伞挂钩 + 侧面一个能打开的舱门缝。
 * 加一条黄黑警示带，表明"这是临时落下来的东西"。
 */
export function paintCargoPod(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);

  // 货箱是个立体的方箱（比舱段矮、比装甲窄，一眼是"临时物件"）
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

  // 左右侧面（军绿运输箱那种颜色，比舱段更"土"）
  poly(ctx, [w, s, sb, wb], m.grnMid, m.edge, 0.6);
  poly(ctx, [e, s, sb, eb], m.grnShade, m.edge, 0.6);
  // 顶面
  poly(ctx, [n, e, s, w], m.grnLit, m.edge, 0.65);
  poly(ctx, [n, [0, -b * 0.3 - h], [-a * 0.55, -h + b * 0.12], w], m.grnTop);

  // 侧面：舱门缝（一条竖线 + 一个把手，说明"能开人"）
  seg(ctx, -a * 0.52, -h + b * 0.5, -a * 0.52, 0, m.panelDark, 0.9);
  seg(ctx, -a * 0.48, -h + b * 0.62, -a * 0.36, -h + b * 0.72, m.steelLit, 1.2);

  // 黄黑警示斜带（横过侧面，临时物件的语言）
  for (let i = 0; i < 3; i++) {
    seg(ctx, -a * 0.86 + i * 3.4, -h * 0.3 + b * 0.5, -a * 0.66 + i * 3.4, -h * 0.3 + b * 0.5 - 3.0, m.amberMid, 1.6);
  }

  // 顶部投放挂钩（空投伞具的残留）
  ring(ctx, 0, -b - h, 2.0, 1.0, m.steelMid, m.edge, 0.5);
  seg(ctx, 0, -b - h, 0, -b - h - 4.2, m.steelLit, 1.0);
  ring(ctx, 0, -b - h - 4.6, 1.6, 0.9, m.steelMid, m.edge, 0.45);

  // 阵营色带
  poly(ctx, [[-a * 0.9, -h + b * 0.2], [-a * 0.4, -h + b * 0.5], [-a * 0.4, -h + b * 0.5 + 2.0], [-a * 0.9, -h + b * 0.2 + 2.0]], pal.mid);
}

/* =========================================================================
   十四、四种导弹（组件 B：弹体主干换参数）
   ========================================================================= */

/**
 * 导弹的通用外形。
 *
 * 四种导弹（`missile.ts`）的区别是**射程和打法**，画面上对应三件事：
 *
 * | 导弹 | 射程 | 外观 |
 * |---|---|---|
 * | 集束导弹 | 3 | 短粗弹体 + **侧挂一束小弹**（子母弹） |
 * | 巡航导弹 | 7 | 细长弹体 + **一对长平翼** + 进气口（像飞机） |
 * | 弹道导弹 | 2 | **最粗的蘑菇头锥** + 尾翼 + 助推段（像火箭） |
 * | 拦截弹 | 10 | **最细最长** + 尖头锥 + **一圈小侧推**（追得准） |
 */
export interface MissileOpts {
  /** 弹体长 */
  len: number;
  /** 弹体半径 */
  r: number;
  /** 头锥：尖 / 钝 / 蘑菇 */
  nose: 'sharp' | 'blunt' | 'mushroom';
  /** 尾翼数量（0 = 无尾翼） */
  fins: 0 | 3 | 4;
  /** 外形：无翼（火箭）/ 一对平翼（巡航） */
  wings: 'none' | 'plane';
  /** 侧挂助推 / 子母弹小束 */
  strap: 'none' | 'boosters' | 'cluster';
  /** 弹体主色 */
  body: string;
}

export function paintMissile(
  ctx: CanvasRenderingContext2D,
  m: SpaceMat,
  pal: { mid: string; lit: string; shade: string },
  o: MissileOpts,
): void {
  const { len, r } = o;
  // 弹体斜指右上（飞行方向），尾部燃一点点尾焰
  const ang = -Math.PI * 0.28;
  const ux = Math.cos(ang);
  const uy = Math.sin(ang);
  const nx = -uy;
  const ny = ux;

  // 头部中心（沿轴线末端）
  const hx = ux * len * 0.5;
  const hy = uy * len * 0.5;

  shadow(ctx, 0.6, 2.2, 10.0, 3.6);

  // 尾焰（三层，很短 —— 静止待发/飞行中）
  ring(ctx, -hx * 1.12, -hy * 1.12, r * 1.5, r * 0.9, 'rgba(235, 107, 43, 0.45)');
  ring(ctx, -hx * 1.08, -hy * 1.08, r * 1.0, r * 0.6, 'rgba(255, 210, 98, 0.72)');

  // 弹体（三段明暗做圆柱）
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
    // 蘑菇头：明显比弹体宽一圈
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

  // 平翼（巡航导弹的一对长翼）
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

  // 侧挂
  if (o.strap === 'boosters') {
    for (const side of [1, -1] as const) {
      const bx = -ux * len * 0.1 + nx * r * 1.7 * side;
      const by = -uy * len * 0.1 + ny * r * 1.7 * side;
      seg(ctx, bx - ux * len * 0.12, by - uy * len * 0.12, bx + ux * len * 0.12, by + uy * len * 0.12, m.steelMid, r * 1.1);
      ring(ctx, bx - ux * len * 0.14, by - uy * len * 0.14, r * 0.6, r * 0.4, m.amberMid);
    }
  } else if (o.strap === 'cluster') {
    // 一束小弹插在弹体侧面（集束弹的标志）
    for (let i = 0; i < 3; i++) {
      const bx = -ux * len * 0.08 + nx * r * 1.7;
      const by = -uy * len * 0.08 + ny * r * 1.7 + i * r * 0.7;
      seg(ctx, bx - ux * r * 1.2, by - uy * r * 1.2, bx + ux * r * 2.0, by + uy * r * 2.0, m.steelLit, r * 0.5);
    }
  }

  // 阵营色带（弹体上一小条）
  const bandX = -ux * len * 0.2;
  const bandY = -uy * len * 0.2;
  seg(ctx, bandX + nx * r, bandY + ny * r, bandX - nx * r, bandY - ny * r, pal.mid, 2.0);
}

/** 集束导弹（300 金 · 攻 24 · 射程 3）—— 短粗 + 侧挂一束小弹 */
export function paintMissileCluster(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  paintMissile(ctx, m, pal, { len: 22, r: 3.4, nose: 'blunt', fins: 4, wings: 'none', strap: 'cluster', body: m.steelMid });
}

/** 巡航导弹（360 金 · 攻 90 · 射程 7）—— 细长 + 一对长平翼 */
export function paintMissileCruise(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  paintMissile(ctx, m, pal as never, { len: 27, r: 2.6, nose: 'sharp', fins: 3, wings: 'plane', strap: 'none', body: m.steelLit });
}

/** 弹道导弹（420 金 · 攻 100 · 射程 2）—— 最粗的蘑菇头锥 + 尾翼 + 助推 */
export function paintMissileBallistic(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  paintMissile(ctx, m, pal as never, { len: 25, r: 4.2, nose: 'mushroom', fins: 4, wings: 'none', strap: 'boosters', body: m.steelMid });
}

/** 拦截弹（320 金 · 攻 25 · 射程 10）—— 最细最长 + 尖头锥 */
export function paintMissileIntercept(ctx: CanvasRenderingContext2D, pal: { mid: string; lit: string; shade: string }, opts: AngledUnitPaintOpts): void {
  const m = getSpaceMat(opts.dim);
  paintMissile(ctx, m, pal as never, { len: 29, r: 2.2, nose: 'sharp', fins: 3, wings: 'none', strap: 'none', body: m.hullLit });
}
