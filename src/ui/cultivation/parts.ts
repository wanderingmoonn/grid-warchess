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
  foot: 0.0,            // 脚底
  knee: -2.6,           // 膝
  hip: -7.8,            // 腿根（胯）
  waist: -9.4,          // 腰
  hemTop: -9.8,         // 下摆上沿
  hemBot: -6.2,         // 下摆下沿
  chest: -15.4,         // 肩线 / 胸
  shoulderEdge: -15.5,  // 肩衬上沿
  shoulderBottom: -14.0,// 肩衬下沿
  headY: -17.9,         // 头中心
  hipHalf: 2.2,         // 胯半宽
  footHalf: 3.2,        // 脚半宽
  headHalf: 1.6,        // 头半宽
} as const;


/* ───────────────────────────── 境界 ───────────────────────────── */

export interface RankTier {
  /** 段名，只给调试用 */
  name: string;
  /** 体量系数：段越高，人越高越瘦 */
  h: number;
  /** 光环颜色 */
  ring: string;
  /**
   * 头顶境界标识的繁简（0 无 / 1 三个光点 / 2 弧+两点 / 3 双弧+四点）。
   * 数值越大元素越多——**要能数清**，不靠颜色。
   */
  mark: 0 | 1 | 2 | 3;
  /** 身周灵光 */
  aura: boolean;
  /** 道冠/发髻的复杂程度 0=无 1=髻 2=髻+飘带 */
  crown: 0 | 1 | 2;

  /* ── 剪影（方向 A）：靠形状而不是靠颜色 ────────────────────────
   *
   * 为什么要有这一组：0 级和 9 级并排放在一格 20px 的棋盘上，
   * 靠"颜色深浅 + 一点灵光"根本分不出来（2026-12-12 实拍确认）。
   * 唯一在小尺寸下可靠的是**轮廓占的像素量**——肩更宽、摆更张、
   * 背后多一个环，这些在缩略图里也认得出。
   */

  /** 肩部额外加宽的格数（0 / 0.5 / 1 / 1.6） */
  padX: number;
  /** 下摆额外外张的格数（0 / 0.3 / 0.7 / 1.2） */
  hemX: number;

}

/**
 * 四段境界。
 *
 * **分段点**：0-1 还没入门、2-3 有法术了、4-6 元婴化神、7-9 返虚以上。
 * 段与段之间是**跳变**的（1→2、3→4、6→7 各跳一次），段内完全一样。
 * 这是刻意的：段内还能再分的话，玩家要记住十种长相，而他要判断的只是
 * "这个人打不打得过我"。
 */
const TIERS: readonly RankTier[] = [
  { name: '凡胎', h: 1.00, ring: '#8a8378', mark: 0, aura: false, crown: 0, padX: 0,   hemX: 0   },
  { name: '入门', h: 1.04, ring: '#3f8f8a', mark: 1, aura: false, crown: 1, padX: 0.5, hemX: 0.3 },
  { name: '超凡', h: 1.09, ring: '#7b5aa6', mark: 2, aura: true,  crown: 2, padX: 1.0, hemX: 0.7 },
  { name: '登仙', h: 1.14, ring: '#c9a84c', mark: 3, aura: true,  crown: 2, padX: 1.6, hemX: 1.2 },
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

/**
 * 头：照抄 `drawHumanHead`（fantasy-era2a.ts）。实心脖子 + 六边形脸 + 右侧暗面。
 * @param hx 头中心 x（前倾时由调用方平移）
 * @param hy 头中心 y
 */
export function drawHead(
  ctx: CanvasRenderingContext2D,
  hx: number,
  hy: number,
  skinLit: string,
  skinShade: string,
  edge: string,
): void {
  /*
   * 脸：比例照 `drawHumanHead`（fantasy-era2a.ts）
   *   脸  hy-1.3（额头）→ hy+2.0（下巴），高 3.3，宽 -1.7 ~ 1.6
   *   脖 hy+1.2 → hy+2.8
   * **脸的上下轮廓不要改**——改了就和旁边所有兵的脸不在一个水平线上。
   */
  // 脖子
  poly(ctx, [
    [hx - 0.9, hy + 1.2], [hx + 0.9, hy + 1.2],
    [hx + 1.0, hy + 2.8], [hx - 1.0, hy + 2.8],
  ], skinShade);
  // 六边形脸
  poly(ctx, [
    [hx - 1.6, hy - 1.3], [hx + 1.5, hy - 1.3], [hx + 1.8, hy + 0.5],
    [hx + 0.9, hy + 2.0], [hx - 1.1, hy + 2.0], [hx - 1.7, hy + 0.5],
  ], skinLit, edge, 0.54);
  // 右侧暗面
  poly(ctx, [
    [hx + 0.2, hy - 1.1], [hx + 1.4, hy - 1.1],
    [hx + 1.6, hy + 0.5], [hx + 0.8, hy + 1.8], [hx + 0.1, hy + 1.8],
  ], skinShade);
  // 眼（一小道，实机上才读得出"有脸"）
  ctx.fillStyle = edge;
  ctx.fillRect(hx + 0.55, hy + 0.05, 0.6, 0.5);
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
  opts: { air: boolean; tier: RankTier; ghost: boolean; top: number; lean: number },
): void {
  const { air, tier, ghost, top, lean } = opts;
  const mid = shade(robe, -0.10);
  const lit = shade(robe, 0.14);
  const dark = shade(robe, -0.30);
  const stroke = ghost ? '#7d97a4' : edge;

  const lift = air ? 5.4 : 0;
  const waistY = BODY.waist - lift;
  const hemTop = BODY.hemTop - lift;
  const hemBot = BODY.hemBot - lift;

  /*
   * ═══ 两段式：这套袍子是全仓库所有带身体的衣服的共同结构 ═══
   *
   * 参照（都在 src/ui/）：
   *   · era2.ts 的 drawLongbowSoldier —— 长摆纹章战袍
   *   · era2.ts 的札甲兵          —— 下裙 + 胸甲
   *   · era2-mod.ts 的剑士        —— 链甲下摆 + 战袍罩衣
   *
   *     ① 下摆  -9.8 → -6.2   短，只到胯下（**腿必须露出来**）
   *     ② 上身  -15.4 → -9.6   独立的衣服块
   *     ③ 腰带  -10.2 → -9.2   横条，压在两段接缝上
   *
   * 2026-12-12 之前我画的是一整块从肩拖到 -6.2 的梯形——**没有分段就没有体态**，
   * 袍子把腿和腰全糊住了，用户说袍子遮住了体态。分段之后，腰线自然出现。
   *
   * 每段都画两块：底块 + 受光块（左上一道斜边）。这是布料而不是色块的最小配方。
   */
  const shHalf = Math.max(3.2, 3.35 / tier.h) + tier.padX;
  const waistHalf = 2.35 + tier.padX * 0.15;   // 腰跟着宽一点点，但远小于肩
  const hemHalf = 2.85 * tier.h + tier.hemX;   // 下摆：境界越高越外张
  const padHalf = shHalf + 0.8;

  if (ghost) ctx.globalAlpha *= 0.80;

  /* ─── ① 下摆（胯下那一段）─── */
  poly(ctx, [
    [-waistHalf, hemTop], [waistHalf * 0.95, hemTop],
    [hemHalf, hemBot], [-hemHalf, hemBot - 0.2],
  ], mid, stroke, 0.6);
  // 受光块（左上）
  poly(ctx, [
    [-waistHalf + 0.15, hemTop - 0.15], [-0.2, hemTop - 0.15],
    [-0.3, hemBot - 0.2], [-hemHalf + 0.45, hemBot - 0.35],
  ], lit);
  // 背光块（右下）
  poly(ctx, [
    [0.9, hemTop - 0.1], [waistHalf * 0.9, hemTop - 0.1],
    [hemHalf - 0.15, hemBot - 0.2], [0.6, hemBot - 0.25],
  ], dark);
  // 下摆开衩：中间一道竖缝（长袍走路时的开衩，是布的标志）
  if (!air) {
    seg(ctx, 0.1, hemTop + 0.4, 0.25, hemBot - 0.1, shade(robe, -0.42), 0.5);
  }

  /* ─── ② 上身（腰以上）─── */
  poly(ctx, [
    [-shHalf + lean * 0.5, top + 0.2],       // 后肩
    [shHalf + lean, top - 0.4],              // 前肩（略高）
    [waistHalf * 0.92 + lean * 0.35, waistY - 0.2],
    [-waistHalf * 0.92 + lean * 0.35, waistY - 0.2],
  ], mid, stroke, 0.62);
  // 受光块：**边界是斜的**（从肩斜到腰），这条斜线就是衣褶
  poly(ctx, [
    [-shHalf + lean * 0.5, top + 0.1], [-0.3 + lean * 0.8, top - 0.3],
    [-0.15 + lean * 0.4, waistY - 0.35], [-waistHalf * 0.9 + lean * 0.35, waistY - 0.35],
  ], lit);
  // 背光块（右肋）
  poly(ctx, [
    [0.9 + lean, top - 0.15], [shHalf + lean, top - 0.35],
    [waistHalf * 0.9 + lean * 0.35, waistY - 0.3], [1.3 + lean * 0.5, waistY - 0.3],
  ], dark);

  /* ─── ②·五 肩：一片压在肩上的斜块（倒三角的来源）─── */
  poly(ctx, [
    [-padHalf + lean * 0.5, top + 0.3], [-shHalf * 0.3 + lean * 0.5, top + 0.1],
    [-shHalf * 0.35, top + 2.4], [-padHalf + lean * 0.5 + 0.15, top + 2.8],
  ], dark, stroke, 0.44);
  poly(ctx, [
    [shHalf * 0.3 + lean, top - 0.5], [padHalf + lean, top - 0.1],
    [padHalf + lean - 0.1, top + 2.2], [shHalf * 0.35 + lean, top + 2.4],
  ], mid, stroke, 0.46);
  poly(ctx, [
    [shHalf * 0.35 + lean, top - 0.35], [padHalf + lean - 0.15, top + 0.05],
    [padHalf + lean - 0.3, top + 1.0], [shHalf * 0.4 + lean, top + 1.1],
  ], lit);

  /* ─── ③ 交领右衽：从后颈斜下到前腰 ─── */
  poly(ctx, [
    [-1.2 + lean * 0.5, top + 0.4], [0.7 + lean, top - 0.1],
    [1.3, waistY - 0.5], [-0.1, waistY - 0.45],
  ], lit, stroke, 0.38);
  seg(ctx, -1.2 + lean * 0.5, top + 0.55, 1.15, waistY - 0.5, shade(robe, -0.45), 0.85);

  /* ─── ④ 腰带：压在两段接缝上 ─── */
  poly(ctx, [
    [-waistHalf - 0.2, hemTop + 0.15], [waistHalf + 0.05, hemTop + 0.15],
    [waistHalf + 0.05, hemTop + 1.15], [-waistHalf - 0.2, hemTop + 1.15],
  ], shade(robe, -0.40), stroke, 0.44);
  // 带结 + 一条垂下的带子
  poly(ctx, [
    [-0.7, hemTop + 1.0], [0.4, hemTop + 1.0],
    [0.1, hemTop + 2.3], [-0.5, hemTop + 2.2],
  ], '#d6b45e', stroke, 0.38);
  poly(ctx, [[-0.45, hemTop + 2.2], [-0.1, hemTop + 2.2], [-0.7, hemBot + 0.3], [-1.2, hemBot + 0.6]], shade(robe, -0.18));

  /* ─── ⑤ 广袖：上缘受光 / 下缘背光 / 袖口翻边 ─── */
  // 后袖（左，露出一角）
  poly(ctx, [
    [-padHalf + lean * 0.5, top + 0.4], [-shHalf * 0.35 + lean * 0.5, top + 0.6],
    [-2.1, waistY + 0.6], [-2.9, waistY + 1.4], [-2.7, waistY - 0.3],
  ], dark, stroke, 0.48);
  // 前袖
  const sleeveX = padHalf + lean + 0.9;
  const sleeveY = waistY + 0.6;
  poly(ctx, [
    [padHalf + lean, top - 0.1], [shHalf * 0.45 + lean, top + 0.1],
    [2.0, waistY - 0.6], [sleeveX, sleeveY], [sleeveX + 0.2, sleeveY - 2.1],
  ], mid, stroke, 0.5);
  poly(ctx, [
    [padHalf + lean - 0.15, top + 0.1], [shHalf * 0.5 + lean, top + 0.3],
    [2.2, waistY - 0.7], [sleeveX - 0.1, sleeveY - 0.3],
  ], lit);
  poly(ctx, [
    [2.1, waistY - 0.4], [sleeveX - 0.05, sleeveY + 0.1],
    [sleeveX + 0.1, sleeveY - 1.0], [2.2, waistY - 1.1],
  ], shade(robe, -0.36));
  // 袖口翻边（画了这个就不像纸片）
  poly(ctx, [
    [sleeveX - 0.1, sleeveY + 0.15], [sleeveX + 0.22, sleeveY - 2.05],
    [sleeveX - 0.05, sleeveY - 2.5], [sleeveX - 0.38, sleeveY - 0.3],
  ], shade(robe, -0.48), stroke, 0.4);

  if (ghost) ctx.globalAlpha /= 0.80;
}


/* ───────────────────────────── 道冠 ───────────────────────────── */

/**
 * 头发 + 道髻。**不戴帽**——这是和牧师（软帽）、女巫（尖帽）最大的区别。
 *
 * ⚠️ `crown === 0` **不是光头**。凡人也是束发的，只是没有发髻和簪子。
 * 第一版这里直接 `return`，结果 0 级修士一个个像和尚（2026-12-11 用户指出）。
 * 现在三档都画完整头发，区别只在"有没有髻、有没有飘带"：
 *   0 凡人  → 头发披到肩（还没束起来）
 *   1 入门起 → 束成髻 + 金簪
 *   2 超凡起 → 髻 + 两条飘带
 *
 * @param crown 0 / 1 / 2，见上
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
  const hairLit = shade(robe, -0.40);

  /*
   * ① 头顶的头发：**只盖额头以上**（`hy-1.3` 是发际线）。
   *
   * 用户 2026-12-12：「头发太多面部太少」。当时头发从 hy-2.2 一路压到 hy+0.6，
   * 脸只剩一条缝。参照剑士的头盔——它只盖到 hy-0.8，脸的下半部整个露出来。
   * 这里发际线定在 hy-1.3（正好是脸的额头线），脸 3.3 的高度全部保留。
   */
  poly(ctx, [
    [hx - 1.85, hy - 1.15],      // 左鬓角（贴着脸的侧沿）
    [hx - 1.55, hy - 2.55],      // 左额角往上
    [hx - 0.1, hy - 3.15],       // 头顶
    [hx + 1.4, hy - 2.6],        // 右额角
    [hx + 1.75, hy - 1.15],      // 右鬓角
  ], hair, edge, 0.46);
  /* 头顶受光的一小块（有高光才看得出是头发，不是一顶黑帽） */
  poly(ctx, [
    [hx - 1.1, hy - 2.3], [hx - 0.1, hy - 2.85], [hx + 0.8, hy - 2.35], [hx - 0.75, hy - 1.95],
  ], hairLit);

  if (crown === 0) {
    /* 凡人：头发还没束，从脑后披到肩上（这样 0 级也有"头发"的轮廓） */
    poly(ctx, [
      [hx - 2.1, hy - 1.0], [hx - 1.4, hy - 1.0],
      [hx - 2.4, hy + 3.6], [hx - 3.2, hy + 3.0],
    ], hair, edge, 0.4);
    poly(ctx, [
      [hx - 2.0, hy - 0.6], [hx - 1.5, hy - 0.6],
      [hx - 2.9, hy + 2.4], [hx - 3.5, hy + 1.9],
    ], hairLit);
    return;
  }

  /* ② 发髻：束到头顶（入门起） */
  const bunY = hy - 3.0;
  const bunR = crown === 2 ? 1.05 : 0.88;
  ctx.beginPath();
  ctx.arc(hx - 0.35, bunY, bunR, 0, Math.PI * 2);
  ctx.fillStyle = hair;
  ctx.fill();
  ctx.strokeStyle = edge;
  ctx.lineWidth = 0.4;
  ctx.stroke();
  /* 束发的带子 */
  poly(ctx, [
    [hx - 1.3, hy - 2.2], [hx + 0.6, hy - 2.2],
    [hx + 0.5, hy - 1.7], [hx - 1.2, hy - 1.7],
  ], shade(robe, -0.2));
  /* 金簪横插 */
  seg(ctx, hx - 1.9, bunY + 0.3, hx + 1.0, bunY - 0.3, '#d6b45e', 0.5);

  /* ③ 垂到肩的散发（两档都有，让侧面轮廓不像光溜溜的球） */
  poly(ctx, [
    [hx - 1.9, hy - 1.2], [hx - 1.35, hy - 1.2],
    [hx - 2.3, hy + 2.6], [hx - 2.9, hy + 2.1],
  ], hair);

  if (crown === 2) {
    /* ④ 飘带：往脑后拖（仙侠的辨识符号）。别挂在脸两侧——会看成两个头。 */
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
  const { top, hemY, lean } = opts;

  /*
   * ⚠️ **脚下不画境界环**（2026-12-12 用户定：阵营优先）。
   *
   * 脚下那圈是阵营标识（红/蓝），它要回答"这是谁的人"——比境界重要得多，
   * 绝不能让半步。之前这里画两圈境界环（`ringN`），实机上看就是
   * 阵营环外面套了一个更淡的圈，两个圆相互干扰，谁也读不清。
   *
   * 境界的表现全部挪到**身体本身和头顶**：
   *   体型（padX/hemX，见 drawRobedBody）、背后灵环（drawBackRing）、
   *   头顶标识（见 drawRankMark）。脚下这块留给阵营。
   */

  if (tier.aura) {
    /*
     * 身周灵光：只到**小腿**，不接触地面。
     *
     * 原来的椭圆是从头包到脚的，底边正好压在阵营环上——那又是在抢地方。
     * 现在只留上半身一圈很淡的气，作为"这人有修为"的氛围，不参与识别。
     */
    ctx.fillStyle = tier.ring + '14';
    ctx.beginPath();
    ctx.ellipse(0.2, (top + hemY) / 2 - 1.2, 5.6, (hemY - top) * 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
    // 肩后飘带往左后拖
    poly(ctx, [
      [-2.6 + lean * 0.5, top + 1.4], [-3.9 + lean * 0.5, top + 2.4],
      [-5.6, -2.0], [-4.4, -1.2], [-2.4, top + 2.4],
    ], tier.ring + '55', tier.ring + '80', 0.35);
  }
}

/**
 * 头顶境界标识。**画在人后面**（back 层），因为它在人头顶上方，不受遮挡。
 *
 * 为什么放头顶（2026-12-12 用户定「阵营优先」之后）：
 *   · 脚下是阵营环的地盘，境界挤不进去；
 *   · **头顶上方是全格唯一没人占的地方**——没有地形、没有阵营色、没有血条。
 *     在 20px 的格子上，这是最容易被看见的位置。
 *
 * 四段的递进（都是一眼能数出来的量，不是靠颜色）：
 *   0 凡胎  没有
 *   1 入门  一圈细光点
 *   2 超凡  一道实心弧 + 两个光点
 *   3 登仙  双弧（大小各一）+ 四个光点
 *
 * 这么设计是因为**数得清**：看到几个点就知道大概几段，
 * 不用记颜色，也不受地形底色的影响。
 */
export function drawRankMark(
  ctx: CanvasRenderingContext2D,
  tier: RankTier,
  opts: { top: number; lean: number },
): void {
  if (tier.mark <= 0) return;
  const { top, lean } = opts;
  // 头顶正中偏前（跟着上身前倾，不然像飘在后面）
  const cx = lean * 0.9;
  /*
   * ⚠️ 这个高度是量出来的，别凭感觉调。
   *
   *   top（肩线）= -15.4
   *   头中心     = -17.9
   *   头顶含发髻 = -21.5 ~ -21.9
   *
   * 第一版写的是 `top - 4.6` = **-20**，正好落在头发里面，整个标识被盖住，
   * 截图上完全看不见（2026-12-12 踩了一次）。
   * 现在给 `top - 7.6` = -23.0，在头顶之上约 1.2 格。
   * 再往上会顶到 `hitTop`（28）的框，所以不能再高。
   */
  const cy = top - 7.6;
  const col = tier.ring;

  if (tier.mark === 1) {
    /* 入门：三个小光点，排成一道浅弧 */
    ctx.fillStyle = col + 'cc';
    for (const dx of [-1.5, 0, 1.5]) {
      ctx.beginPath();
      ctx.arc(cx + dx, cy + Math.abs(dx) * 0.45, 0.62, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }

  if (tier.mark === 2) {
    /* 超凡：一道实心弧 + 两端各一个点 */
    ctx.strokeStyle = col;
    ctx.lineWidth = 0.95;
    ctx.beginPath();
    ctx.arc(cx, cy + 1.6, 2.4, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
    ctx.fillStyle = col;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(cx + s * 2.3, cy + 0.6, 0.7, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }

  /* 登仙：内弧 + 外弧（更大更淡）+ 四点 */
  ctx.strokeStyle = col;
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  ctx.arc(cx, cy + 1.9, 2.5, Math.PI * 1.12, Math.PI * 1.88);
  ctx.stroke();
  ctx.strokeStyle = col + 'aa';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  ctx.arc(cx, cy + 2.6, 3.9, Math.PI * 1.18, Math.PI * 1.82);
  ctx.stroke();
  // 四个点：内弧两端 + 外弧两端
  ctx.fillStyle = col;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(cx + s * 2.4, cy + 0.9, 0.75, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx + s * 3.6, cy + 2.4, 0.55, 0, Math.PI * 2);
    ctx.fill();
  }
}
