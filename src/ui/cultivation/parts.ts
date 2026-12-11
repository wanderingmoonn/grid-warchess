/**
 * 修真扩展的兵种美术 —— 零件层。
 *
 * ── 体态基准（**照抄铁器时代的 `drawIronLegs`，不要自己拍数字**）──────────
 * 这个仓库所有斜俯视兵都站在同一套坐标骨架上，抄 `src/ui/angled-units-era2-mod.ts`
 * 的 `drawIronLegs` / `drawIronFace`：
 *
 *     脚底   -0.2 ~ 0.0
 *     膝     -3.2
 *     腿根   -9.8
 *     腰     -9.8 ~ -10.4
 *     胸     -16.8
 *     肩线   -16.8 ~ -17.0
 *     头中心 -19.0
 *     头顶   -21.5
 *
 * 胯宽 ±2.6 → 脚 ±3.8（外八跨步）。**别改这套数**：改了就和隔壁的兵不同个子，
 * 排队站一起一眼能看出来。第一版我自己发明了一套（肩 -15.8、头 -18.2），
 * 结果整个人矮了一截、又是正面对着镜头，返工了三轮。
 *
 * ── 朝向 ────────────────────────────────────────────────────────────────
 * `paintAngledUnit` 会先 `ctx.scale(opts.facing, 1)`，所以这里**一律画成朝右**，
 * 朝左由外层镜像。朝右的手段（照斥候 / 盗贼 / 女巫）：
 *   ① 双脚一前一后跨开（前脚往右、后脚往左）；
 *   ② 上身往前错位 `LEAN`，腰留在原位；
 *   ③ 袍子后摆往左后拖，手里的东西往右伸。
 *
 * ── 境界（四段式）─────────────────────────────────────────────────────
 * 境界**改的是人本身**，不是加滤镜：段越高越瘦、越高、袍子越长。
 * `tierIndexOf(rank)` 把 0~9 级压成 4 段。为什么不一段一级：
 * 一格只有 20 像素，10 个细节层次画不出来也看不出来（见 `docs/PLAN-ERA-ARMS-ART.md` 5.5-6）。
 *
 * 境界从哪来：`opts.unit`（核心透传的黑盒子）→ `(unit as Unit).custom.rank`。
 * 核心不认识「境界」这个词，见 `AngledUnitPaintOpts.unit` 的注释。
 */
import type { AngledUnitPaintOpts } from '../angled-units.ts';

/* ───────────────────────────── 基础工具 ───────────────────────────── */

export function poly(
  ctx: CanvasRenderingContext2D,
  pts: ReadonlyArray<readonly [number, number]>,
  fill: string,
  stroke?: string,
  lw = 0.55,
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
  x0: number, y0: number, x1: number, y1: number,
  color: string, width: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.stroke();
}

/** 把颜色调亮（k>0）或压暗（k<0）。色板只有三档时用它派生。 */
export function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * (1 + k))));
  return '#' + [f(r), f(g), f(b)].map((v) => v.toString(16).padStart(2, '0')).join('');
}

/* ───────────────────────────── 尺寸常数 ───────────────────────────── */
/*
 * 全部照 drawIronLegs 的读数。名字用中文注释，方便下一个人搜。
 */
export const BODY = {
  foot: 0.0,        // 脚底
  knee: -3.2,       // 膝
  hip: -9.8,        // 腿根（胯）
  waist: -10.4,     // 腰最细处
  chest: -16.8,     // 胸 / 肩线
  headY: -19.0,     // 头中心
  hipHalf: 2.6,     // 胯半宽
  footHalf: 3.8,    // 脚半宽（外八跨步的落点）
  headHalf: 1.6,    // 头半宽
} as const;


/* ───────────────────────────── 境界 ───────────────────────────── */

export interface RankTier {
  /** 段名，只给调试用 */
  name: string;
  /** 体量系数：段越高，人越高越瘦 */
  h: number;
  /** 光环颜色 */
  ring: string;
  /** 光环道数（1 或 2） */
  ringN: 1 | 2;
  /** 身周灵光 */
  aura: boolean;
  /** 道冠/发髻的复杂程度 0=无 1=髻 2=髻+飘带 */
  crown: 0 | 1 | 2;
}

const TIERS: readonly RankTier[] = [
  { name: '凡胎', h: 1.00, ring: '#8a8378', ringN: 1, aura: false, crown: 0 },
  { name: '入门', h: 1.04, ring: '#3f8f8a', ringN: 1, aura: false, crown: 1 },
  { name: '超凡', h: 1.09, ring: '#7b5aa6', ringN: 2, aura: true, crown: 2 },
  { name: '登仙', h: 1.14, ring: '#c9a84c', ringN: 2, aura: true, crown: 2 },
];

/**
 * 境界等级（0~9）压成四段。
 * 分段点是美术判断：0-1 还没入门、2-3 有法术了、4-6 元婴化神、7-9 返虚以上。
 */
export function tierOf(rank: number): RankTier {
  if (rank <= 1) return TIERS[0]!;
  if (rank <= 3) return TIERS[1]!;
  if (rank <= 6) return TIERS[2]!;
  return TIERS[3]!;
}

/**
 * 从 `opts.unit` 读境界。
 *
 * 读不到就是 0 级（凡人）——召唤物、刚造出来的兵都是这样，
 * 这正好是对的：它们本来就是凡人。
 */
export function rankOf(opts: AngledUnitPaintOpts): number {
  const u = opts.unit as { custom?: { rank?: unknown } } | undefined;
  const r = u?.custom?.rank;
  return typeof r === 'number' && Number.isFinite(r) ? Math.max(0, Math.min(9, Math.floor(r))) : 0;
}

/* ───────────────────────────── 腿 ───────────────────────────── */

/**
 * 双腿：照抄 `drawIronLegs`，只是换成道袍下的裤/靴色。
 *
 * @param stride 跨步量。0.9 是铁器的常规值；跑动可以给 1.15。
 */
export function drawLegs(
  ctx: CanvasRenderingContext2D,
  back: string,
  front: string,
  edge: string,
  stride = 0.9,
): void {
  // 后腿（左后，暗）
  poly(ctx, [
    [-BODY.hipHalf, BODY.hip], [-0.4, BODY.hip],
    [-1.8 - stride, BODY.foot - 0.2], [-3.8 - stride, BODY.foot - 0.4],
  ], back, edge, 0.5);
  // 前腿（右前，亮）
  poly(ctx, [
    [0.4, BODY.hip], [BODY.hipHalf, BODY.hip],
    [3.6 + stride, BODY.foot], [1.4 + stride, BODY.foot],
  ], front, edge, 0.5);
}

/** 御空：双腿并拢垂下（脚尖绷直）。y 已经含上浮量。 */
export function drawDanglingLegs(
  ctx: CanvasRenderingContext2D,
  back: string,
  front: string,
  edge: string,
  y: number,
): void {
  poly(ctx, [[-0.9, y], [-0.1, y], [-0.5, y + 3.4], [-1.15, y + 3.7]], back, edge, 0.45);
  poly(ctx, [[0.15, y], [0.9, y], [0.95, y + 3.7], [0.3, y + 3.4]], front, edge, 0.45);
  // 靴尖
  poly(ctx, [[-1.15, y + 3.7], [-0.5, y + 3.4], [-0.55, y + 4.2], [-1.25, y + 4.4]], '#3d332a');
  poly(ctx, [[0.3, y + 3.4], [0.95, y + 3.7], [1.05, y + 4.4], [0.35, y + 4.2]], '#4a3d2f');
}

/* ───────────────────────────── 头 ───────────────────────────── */

/** 头：照抄 `drawIronFace`（实心脖子 + 六边形脸 + 右侧暗面）。hx/hy 是头中心。 */
export function drawHead(
  ctx: CanvasRenderingContext2D,
  hx: number,
  hy: number,
  skinLit: string,
  skinShade: string,
  edge: string,
): void {
  // 实心脖颈（严禁浮空头）
  poly(ctx, [
    [hx - 0.8, hy + 1.2], [hx + 0.8, hy + 1.2],
    [hx + 0.9, hy + 2.6], [hx - 0.9, hy + 2.6],
  ], skinShade);
  // 六边形脸
  poly(ctx, [
    [hx - 1.5, hy - 1.4], [hx + 1.5, hy - 1.4], [hx + 1.6, hy + 0.4],
    [hx + 0.7, hy + 1.8], [hx - 0.7, hy + 1.8], [hx - 1.6, hy + 0.4],
  ], skinLit, edge, 0.46);
  // 右侧暗面
  poly(ctx, [
    [hx + 0.2, hy - 1.2], [hx + 1.4, hy - 1.2],
    [hx + 1.55, hy + 0.4], [hx + 0.7, hy + 1.7], [hx + 0.1, hy + 1.7],
  ], skinShade);
}

/* ───────────────────────────── 一层工具 ───────────────────────────── */

/**
 * 画一个修士的身子（不含头、不含手、不含境界光环）。
 *
 * 顺序很重要（踩过）：
 *   ① 腿 → ② 后摆 → ③ 袍身 → ④ 广袖 → ⑤ 头
 * 袍子必须在腿之后画（盖住腿根），广袖必须在袍身之后（压在袍子上）。
 *
 * @param robe   袍子主色
 * @param ghost  魂修：半透明 + 冷色描边
 */
export function drawRobedBody(
  ctx: CanvasRenderingContext2D,
  robe: string,
  edge: string,
  opts: { air: boolean; tier: RankTier; ghost: boolean; hemY: number; top: number; lean: number },
): void {
  const { air, tier, ghost, hemY, top, lean } = opts;
  const mid = shade(robe, -0.10);
  const lit = shade(robe, 0.14);
  const dark = shade(robe, -0.30);
  const stroke = ghost ? '#7d97a4' : edge;

  const waistY = BODY.waist - (air ? 5.4 : 0);
  // 段越高，袍子越窄越高（"仙气"来自体量，不是花纹）
  const shHalf = 2.75 / tier.h;
  const waistHalf = 1.55 / tier.h;
  const hemHalf = (air ? 4.9 : 4.6) * tier.h;

  if (ghost) ctx.globalAlpha *= 0.80;

  /* ② 后摆：往左后拖一截（侧面的"风"，也是朝向线索） */
  if (!air) {
    poly(ctx, [
      [-waistHalf - 0.2, waistY + 1.0], [-2.6, waistY + 3.8],
      [-4.6, hemY + 1.6], [-3.2, hemY + 2.6], [-1.8, waistY + 3.4],
    ], dark, stroke, 0.46);
  }

  /* ③ 袍身：后肩低 → 前肩高 → 收腰 → 下摆外撇 */
  poly(ctx, [
    [-shHalf + lean * 0.5, top + 1.2],     // 后肩（低、靠后）
    [shHalf + lean, top - 0.4],            // 前肩（高）
    [1.85, waistY - 1.0],
    [waistHalf, waistY],                   // 最细处
    [2.3, waistY + 2.2],
    [hemHalf, hemY + 0.4],
    [-hemHalf + 0.5, hemY + 1.6],
    [-2.1, waistY + 2.0],
    [-waistHalf, waistY],
    [-1.85 + lean * 0.5, waistY - 1.0],
  ], mid, stroke, 0.58);
  /* 受光面（左上） */
  poly(ctx, [
    [-shHalf + lean * 0.5, top + 1.0], [-0.8 + lean * 0.8, top - 0.2],
    [-0.4, waistY], [-1.0, waistY + 1.8], [-hemHalf + 0.8, hemY + 1.4],
  ], lit);
  /* 暗面（右下） */
  poly(ctx, [
    [1.0 + lean, top], [shHalf + lean, top - 0.2],
    [1.85, waistY - 0.6], [waistHalf, waistY],
    [2.3, waistY + 2.0], [hemHalf, hemY + 0.2],
  ], dark);

  /* 交领右衽：从后颈斜下到前腰（斜着才像侧身） */
  poly(ctx, [
    [-1.4 + lean * 0.5, top + 1.4], [0.8 + lean, top],
    [1.65, waistY + 1.0], [0.1, waistY + 1.2],
  ], lit, stroke, 0.38);
  seg(ctx, -1.4 + lean * 0.5, top + 1.6, 1.45, waistY + 1.0, shade(robe, -0.45), 0.85);

  /* 腰带：把腰扎出来 */
  poly(ctx, [
    [-waistHalf - 0.3, waistY - 0.6], [waistHalf + 0.3, waistY - 0.6],
    [waistHalf + 0.2, waistY + 1.0], [-waistHalf - 0.2, waistY + 1.0],
  ], shade(robe, -0.38), stroke, 0.45);
  /* 带结 + 两条往侧后飘的带子 */
  poly(ctx, [
    [-0.75, waistY + 0.8], [0.45, waistY + 0.8],
    [0.1, waistY + 2.0], [-0.5, waistY + 1.9],
  ], '#d6b45e', stroke, 0.38);
  poly(ctx, [[-0.55, waistY + 1.9], [-0.2, waistY + 1.9], [-1.3, hemY - 0.4], [-1.9, hemY]], shade(robe, -0.16));
  poly(ctx, [[0.0, waistY + 1.9], [0.35, waistY + 1.8], [0.15, hemY - 0.2], [-0.4, hemY + 0.2]], shade(robe, -0.30));

  /* ④ 广袖：后袖往左后拖，前袖往右前伸（一前一后） */
  poly(ctx, [
    [-shHalf + lean * 0.5, top + 1.4], [-1.4 + lean * 0.5, top + 1.6],
    [-2.5, waistY + 1.6], [-3.9, waistY + 2.4], [-3.3, waistY + 0.6],
  ], dark, stroke, 0.48);
  poly(ctx, [
    [shHalf + lean, top], [1.55 + lean, top + 0.2],
    [2.3, waistY - 0.2], [4.4, waistY + 1.4], [4.8, waistY - 0.8],
  ], mid, stroke, 0.5);
  poly(ctx, [
    [shHalf + lean - 0.4, top + 0.4], [1.95 + lean, top + 0.6],
    [2.5, waistY - 0.2], [4.2, waistY + 1.2],
  ], lit);
  seg(ctx, 4.4, waistY + 1.2, 4.8, waistY - 0.8, shade(robe, -0.45), 0.7);

  if (ghost) ctx.globalAlpha /= 0.80;
}

/* ───────────────────────────── 道冠 ───────────────────────────── */

/**
 * 头发 + 道髻。**不戴帽**——这是和牧师（软帽）、女巫（尖帽）最大的区别。
 *
 * @param crown 0 只有头发 / 1 加发髻 / 2 加发髻和飘带
 */
export function drawCrown(
  ctx: CanvasRenderingContext2D,
  hx: number,
  hy: number,
  robe: string,
  edge: string,
  crown: 0 | 1 | 2,
): void {
  const hair = shade(robe, -0.52);
  // 后脑头发（侧身看得到后脑，所以这块要够大）
  poly(ctx, [
    [hx - 2.2, hy + 0.4], [hx - 2.4, hy - 1.6], [hx - 0.6, hy - 2.4],
    [hx + 1.4, hy - 1.8], [hx + 1.9, hy - 0.6], [hx + 1.6, hy + 0.4], [hx - 2.0, hy + 0.6],
  ], hair, edge, 0.46);
  // 额头露出来
  poly(ctx, [
    [hx - 0.6, hy - 2.2], [hx + 1.3, hy - 1.7],
    [hx + 1.6, hy - 1.0], [hx - 0.7, hy - 1.2],
  ], '#e6c09a');
  if (crown === 0) return;

  // 发髻 + 金簪
  const bunY = hy - 2.9;
  const bunR = crown === 2 ? 1.05 : 0.88;
  ctx.beginPath();
  ctx.arc(hx - 0.45, bunY, bunR, 0, Math.PI * 2);
  ctx.fillStyle = hair;
  ctx.fill();
  ctx.strokeStyle = edge;
  ctx.lineWidth = 0.4;
  ctx.stroke();
  seg(ctx, hx - 2.0, bunY + 0.3, hx + 1.1, bunY - 0.3, '#d6b45e', 0.5);

  if (crown === 2) {
    // 发带往脑后飘（仙侠的辨识符号）。别挂在脸两侧——会看成两个头。
    poly(ctx, [
      [hx - 1.75, hy - 1.4], [hx - 1.25, hy - 1.2],
      [hx - 2.7, hy + 3.2], [hx - 3.4, hy + 2.8],
    ], shade(robe, -0.24));
    poly(ctx, [
      [hx - 1.85, hy - 1.0], [hx - 1.35, hy - 0.8],
      [hx - 3.2, hy + 2.4], [hx - 3.8, hy + 2.0],
    ], shade(robe, -0.36));
  }
}

/* ───────────────────────────── 境界外挂 ───────────────────────────── */

/**
 * 脚下光环 + 身周灵光 + 肩后飘带。
 *
 * ⚠️ 光环**不能**画在御空时——那时引擎已经在脚下 10.2 处画了虚线定位环，
 * 再叠一层会糊成一坨。
 */
export function drawRankAura(
  ctx: CanvasRenderingContext2D,
  tier: RankTier,
  opts: { air: boolean; top: number; hemY: number; lean: number },
): void {
  const { air, top, hemY, lean } = opts;
  const ringY = 0.4;

  if (!air) {
    ctx.strokeStyle = tier.ring + '5a';
    ctx.lineWidth = 0.55;
    ctx.beginPath();
    ctx.ellipse(0, ringY, 5.0, 1.55, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (tier.ringN >= 2) {
    ctx.strokeStyle = tier.ring + '40';
    ctx.lineWidth = 0.45;
    ctx.beginPath();
    ctx.ellipse(0, ringY + 0.3, 6.6, 2.05, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  if (tier.aura) {
    ctx.fillStyle = tier.ring + '18';
    ctx.beginPath();
    ctx.ellipse(0.2, (top + hemY) / 2, 6.2, (hemY - top) * 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
    // 肩后飘带往左后拖
    poly(ctx, [
      [-2.6 + lean * 0.5, top + 1.4], [-3.9 + lean * 0.5, top + 2.4],
      [-5.6, -2.0], [-4.4, -1.2], [-2.4, top + 2.4],
    ], tier.ring + '55', tier.ring + '80', 0.35);
  }
}
