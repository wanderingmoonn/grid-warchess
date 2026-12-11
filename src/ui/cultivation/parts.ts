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
  opts: { air: boolean; tier: RankTier; ghost: boolean; hemY: number; top: number; lean: number },
): void {
  const { air, tier, ghost, hemY, top, lean } = opts;
  const mid = shade(robe, -0.10);
  const lit = shade(robe, 0.14);
  const dark = shade(robe, -0.30);
  const stroke = ghost ? '#7d97a4' : edge;

  const waistY = BODY.waist - (air ? 5.4 : 0);
  /*
   * 上身比例**照标准兵种**（铁器 `paintIronManAtArms`）：
   *   胸甲上沿 ±3.4、腰 ±3.0 → 差得不多，但**肩甲横跨 ±4.8**，所以轮廓是倒三角。
   * 第一版我给了肩 2.75 / 腰 1.55，肩只比腰宽 1.2 而且总宽太窄，
   * 远看就是一根柱子（2026-12-11 用户："下身对了，上身不对"）。
   * 现在：肩 ±3.7、腰 ±1.9，肩接近腰的两倍，"肩宽腰细"才立得住。
   * 段越高肩越窄一点点（仙气），但不低于 3.4。
   */
  const shHalf = Math.max(3.4, 3.75 / tier.h);
  const waistHalf = 1.9 / tier.h;
  const hemHalf = (air ? 4.9 : 4.6) * tier.h;
  /** 肩甲的半宽，比袍身再宽一圈（倒三角的关键） */
  const padHalf = shHalf + 0.85;

  if (ghost) ctx.globalAlpha *= 0.80;

  /* ② 后摆：往左后拖一截（侧面的"风"，也是朝向线索） */
  if (!air) {
    poly(ctx, [
      [-waistHalf - 0.2, waistY + 1.0], [-2.6, waistY + 3.8],
      [-4.6, hemY + 1.6], [-3.2, hemY + 2.6], [-1.8, waistY + 3.4],
    ], dark, stroke, 0.46);
  }

  /*
   * ③ 袍身：宽肩 → 收腰 → 下摆外撇。
   *
   * ── 「穿在身上」而不是「贴上去的纸片」──────────────────────────────
   * 用户 2026-12-12：「看上去还是向折叠的纸片，服饰像是仿射变换贴到骨架上」。
   * 看原版步兵（`angled-units.ts` 的 `drawLevySoldier`）就明白差在哪：
   *
   *   它每一层都是 **底色一块 + 受光块 + 背光块**，而且
   *   **亮暗两块的边界是斜的**（从肩斜到腰），不是竖直平行的。
   *   那条斜边界就是「衣褶转折线」——平面靠它读成体积。
   *
   * 我第一版只做「一块底 + 左亮右暗」，边界是竖的，所以像纸片。
   * 现在照它做：底色 → 左侧斜折受光 → 右侧斜折背光 → 再加三道斜褶。
   * 褶子不用多，两道就够（一格 20px，多了糊）。
   */

  /* 3.1 底色（整块） */
  poly(ctx, [
    [-shHalf + lean * 0.5, top + 1.0],     // 后肩（低、靠后）
    [shHalf + lean, top - 0.6],            // 前肩（高）
    [1.9, waistY - 1.2],
    [waistHalf, waistY],                   // 最细处
    [2.4, waistY + 2.2],
    [hemHalf, hemY + 0.4],
    [-hemHalf + 0.5, hemY + 1.6],
    [-2.2, waistY + 2.0],
    [-waistHalf, waistY],
    [-1.9 + lean * 0.5, waistY - 1.2],
  ], mid, stroke, 0.58);

  /* 3.2 左侧受光面：边界是**斜的**（肩点 → 腰点），不是竖直 */
  poly(ctx, [
    [-shHalf + lean * 0.5, top + 0.8],          // 后肩
    [-0.5 + lean * 0.75, top - 0.5],            // 前胸中线偏左（比肩更靠前）
    [-0.35, waistY + 0.6],                      // 斜着收到腰
    [-2.0, waistY + 1.6],                       // 顺着腰往下
    [-hemHalf + 0.6, hemY + 1.4],               // 下摆左角
  ], lit);

  /* 3.3 右侧背光面：边界也是斜的（前肩 → 前腰 → 下摆右角） */
  poly(ctx, [
    [0.7 + lean, top - 0.3],
    [shHalf + lean, top - 0.5],
    [1.85, waistY - 0.9],
    [waistHalf, waistY],
    [2.35, waistY + 2.0],
    [hemHalf, hemY + 0.3],
    [1.3, hemY + 0.5],                          // 斜着回到下摆内侧
  ], dark);

  /* 3.4 衣褶：两道斜线，暗示袍子有厚度（不画则平面） */
  seg(ctx,
    shHalf * 0.45 + lean, top + 1.0,
    1.05, waistY + 1.4,
    shade(robe, -0.24), 0.42);
  seg(ctx,
    -1.4 + lean * 0.6, top + 2.2,
    -0.9, waistY + 2.6,
    shade(robe, -0.16), 0.36);
  /* 下摆的一道横折（袍摆在膝上翻一层，立刻有"布"的感觉） */
  seg(ctx,
    -hemHalf + 0.7, hemY - 1.6,
    hemHalf - 0.2, hemY - 2.0,
    shade(robe, -0.30), 0.5);

  /*
   * 3.5 下摆内侧翻边：底摆不是一条线，是**一层布折过来的厚度**。
   * 画一条比底摆深一档的窄条压在底边上方，下摆立刻从"剪影"变成"布料"。
   * （建筑/船体的檐口就是这么做的，见 era2.ts 的飞檐：底色 + tileLit + tileShade 三层。）
   */
  poly(ctx, [
    [-hemHalf + 0.6, hemY + 1.5], [hemHalf - 0.1, hemY + 0.3],
    [hemHalf - 0.4, hemY - 1.2], [-hemHalf + 1.0, hemY + 0.2],
  ], shade(robe, -0.34));
  /* 底边最下沿的一条更深的边，模拟布料的投影厚度 */
  seg(ctx, -hemHalf + 0.9, hemY + 1.2, hemHalf - 0.35, hemY - 0.1, shade(robe, -0.5), 0.6);

  /*
   * ③·五 肩部块面（倒三角的来源）
   *
   * 照铁器 `ipoly([[-4.8,-17.2],[-1.6,-17.2],[-1.8,-14.4],[-4.6,-14.8]])` 那种
   * "一片压在肩上的斜块"。没有这一块，袍子再宽也只是一个桶。
   * 后肩一片、前肩一片，前肩那片更大（透视近大远小）。
   */
  // 后肩（左）
  poly(ctx, [
    [-padHalf + lean * 0.5, top + 0.2], [-shHalf * 0.4 + lean * 0.5, top + 0.4],
    [-shHalf * 0.45, top + 3.2], [-padHalf + lean * 0.5 + 0.2, top + 3.6],
  ], dark, stroke, 0.44);
  // 前肩（右，更大）
  poly(ctx, [
    [shHalf * 0.35 + lean, top - 0.9], [padHalf + lean, top - 1.4],
    [padHalf + lean - 0.15, top + 2.6], [shHalf * 0.4 + lean, top + 2.8],
  ], mid, stroke, 0.46);
  // 前肩的受光边
  poly(ctx, [
    [shHalf * 0.4 + lean, top - 0.7], [padHalf + lean - 0.2, top - 1.2],
    [padHalf + lean - 0.35, top + 0.4], [shHalf * 0.45 + lean, top + 0.5],
  ], lit);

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

  /*
   * ④ 广袖：**只到腰，不垂到胯**。
   *
   * 第一版广袖从肩一路拖到胯下，把整个上半身的宽度填平了——
   * 肩宽和腰宽的对比被吃掉，人看着还是一个桶（2026-12-11 实机看出来的）。
   * 现在袖子在腰线附近收住，留出"腰"这段最窄的轮廓。
   */
  // 后袖（左，露出一角，往左后拖）
  poly(ctx, [
    [-padHalf + lean * 0.5, top + 0.4], [-padHalf * 0.45 + lean * 0.5, top + 0.8],
    [-2.4, waistY - 1.4], [-3.3, waistY - 0.6], [-3.0, waistY - 2.6],
  ], dark, stroke, 0.48);

  // 前袖（右，往右前伸，在腰线收住）
  // 逐层：底色 → 上缘受光 → 下缘背光 → 袖口翻边。分层才有厚度。
  poly(ctx, [
    [padHalf + lean, top - 1.2], [padHalf * 0.5 + lean, top - 0.8],
    [2.2, waistY - 1.8], [4.3, waistY - 0.4], [4.6, waistY - 2.6],
  ], mid, stroke, 0.5);
  /* 袖子上缘受光（肩到袖口的一条窄边） */
  poly(ctx, [
    [padHalf + lean - 0.15, top - 1.0], [padHalf * 0.55 + lean, top - 0.6],
    [2.4, waistY - 1.9], [4.35, waistY - 0.9], [4.55, waistY - 2.3],
  ], lit);
  /* 袖子下缘背光（袖底暗，因为光从西北来） */
  poly(ctx, [
    [2.3, waistY - 1.7], [4.25, waistY - 0.3],
    [4.4, waistY - 1.0], [2.4, waistY - 2.1],
  ], shade(robe, -0.36));
  /* 袖口翻边：一小段深色，暗示袖口是有厚度的（画了这个就不像纸片） */
  poly(ctx, [
    [4.2, waistY - 0.3], [4.62, waistY - 2.5],
    [4.3, waistY - 3.0], [3.95, waistY - 0.7],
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
