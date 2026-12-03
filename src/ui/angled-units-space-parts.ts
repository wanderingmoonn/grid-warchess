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
