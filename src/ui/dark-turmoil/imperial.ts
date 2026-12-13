/**
 * 黑暗动乱扩展 · 帝系五件（尸骸仙帝 / 红尘仙 / 沉眠地 / 成帝碑 / 骨灰罐）。
 *
 * ── 这一组的核心：讲「老」，不讲「战斗」────────────────────────────
 *
 * 文件头：**「尸骸仙帝……和九级修士不一样，它还会老。」**
 * 平时缩在「沉眠地」苟延残喘，寿元将尽时出山吞噬，然后回去接着睡。
 *
 * 现有 22 件都是"正在做某事"。**帝系是唯一一组"时间"的东西。**
 *
 * ── 五件是一条因果链（代码 3645 行）──────────────────────────────
 *
 *   骨灰罐 → 仙帝      （腐化的来源，也是他一次次回来的地方）
 *   成帝碑 → 知识污染  （谁靠近都会变成诡异，只有修士能"读"它）
 *   红尘仙 → 读过碑、或者熬到寿元将尽的那一类存在
 *   沉眠地 → 他歇脚的地方
 *
 * ── 作者 2026-12-14 定调 ─────────────────────────────────────────
 *
 *   「仙帝和红尘仙**都是人形**……**原先也是修士**，所以
 *     **服装可以直接用修士的**，但是**色调要变到黑红色调**；
 *     金色只用在**符文**上（成帝碑的字、身边飘的符文）。
 *     **仙帝的面部可以被暗影笼罩看不清**。」
 *
 * ── ⚠️ 关于"抄一遍修士的代码"──────────────────────────────────────
 *
 * `cultivation/parts.ts` 会把 `angled-units.ts` 拖进两份模块副本
 * （扩展兵种全部退化成白卡片，骨系 2026-12-13 踩过），**所以不能 import**。
 *
 * 但那个文件**是自包含的**（只有 `import type`），所以本文件
 * **原样抄了 `poly` / `shade` / `tone` / `BODY` / `drawHead` / `drawRobedBody` / `drawCrown`**。
 *
 * ⚠️ 我第一版"重写了一份精简版"，结果**把修士袍的形状丢了**——
 *    画成了直筒，而修士是收腰 + 下摆张开 + 袖子成弧（用户：
 *    "不是说主体直接抄一遍修士的代码吗，现在看着和修士差距也太大了"）。
 *
 * > **"抄"就是抄，不要"精简"。**
 * > 精简掉的那些恰恰是"看起来是同一件袍"的原因。
 */
import type { AngledUnitPaintOpts } from '../angled-units.ts';
import { IMPERIAL_RUNE_SEEDS, paintRunes } from './runes.ts';
import { paintShadowStrand } from './shadow-strand.ts';

const EDGE = '#0d0709';

/* ===== 以下四段**原样抄自** cultivation/parts.ts ===== */

function poly(
  ctx: CanvasRenderingContext2D,
  pts: ReadonlyArray<readonly [number, number]>,
  /**
   * 填充色。**传 `'none'` 或省略 = 不填充**（只描边）。
   */
  fill?: string,
  /**
   * 描边色。**传 `'none'` 或省略 = 不描边**（只填充）。
   */
  stroke?: string,
  lw = 0.55,
): void {
  ctx.beginPath();
  ctx.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i]![0], pts[i]![1]);
  ctx.closePath();

  /*
   * ⚠️ **`'none'` 必须显式判掉，不能只判真假。**
   *
   * `'none'` 在 JS 里是 truthy，所以 `if (stroke)` 对它成立——
   * 于是 `ctx.strokeStyle = 'none'` 被执行。但 canvas 不接受 `'none'`，
   * **这次赋值被静默忽略**，`strokeStyle` 保留**上一次**的颜色，
   * 紧接着的 `stroke()` 就用那个残留色把边画出来了。
   *
   * 填充也一样：`ctx.fillStyle = 'none'` 无效，`fill()` 用残留色填。
   *
   * 后果是双向的，而且两个方向都在本仓库里踩到了（2026-12-13）：
   *   · 写 `poly(..., 'none', 色, 宽)`（想"只描边"）→ 实际被**填了一块残留色**；
   *   · 写 `poly(..., 色, 'none')`（想"只填充"）→ 实际被**描了一圈残留色**。
   * 众妙之门门内那两条"红棕色的竖线"就是这么来的：暗底只想填充不描边，
   * 结果描边用了上一笔残留的暖色。
   *
   * 这种 bug 不会报错、不会崩，只会画出一点说不清的颜色——
   * 所以必须在这里一次修掉，别指望调用方自己记得传 `undefined`。
   */
  const noFill = !fill || fill === 'none';
  if (!noFill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke && stroke !== 'none') {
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

/**
 * 把两个颜色按比例混起来（`t` = 0 全取 a，1 全取 b）。
 *
 * 为什么要它：境界的表现色不能是固定的（原来元婴三角写死紫色、
 * 符文写死境界色），因为**五个流派的袍色差很远**——
 * 魔修的暗红袍旁边挂一个紫三角、魂修的灰蓝袍旁边一串青符，
 * 都读成"粘上去的装饰"而不是这个人的境界（用户 2026-12-12）。
 *
 * 现在做法：境界色 = `mix(流派袍色, 境界色, 0.55)` ——
 * 以流派色为底、掺进境界色，既有流派的底色，又能看出境界的色相。
 */
export function mix(a: string, b: string, t: number): string {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const ar = (pa >> 16) & 255, ag = (pa >> 8) & 255, ab = pa & 255;
  const br = (pb >> 16) & 255, bg = (pb >> 8) & 255, bb = pb & 255;
  const c = (x: number, y: number) => Math.round(x + (y - x) * t);
  return '#' + [c(ar, br), c(ag, bg), c(ab, bb)].map((v) => v.toString(16).padStart(2, '0')).join('');
}

/**
 * 某个境界**在这个流派身上**该用什么表现色。
 *
 * @param robeHue 流派袍色（ROBES 里那个）
 * @param rankHue 境界自身的色相（RANKS 里那个）
 *
 * 比例 0.55 是试出来的：
 *   太小（0.3）= 还是袍色，几个境界看着一样；
 *   太大（0.8）= 变成纯境界色，又跟流派脱节。
 * 另外做一点提亮（shade +0.16）：境界物是"发光的东西"，
 * 压在袍色上不提亮会显得脏。
 */
export function rankTint(robeHue: string, rankHue: string): string {
  return shade(mix(robeHue, rankHue, 0.55), 0.16);
}

/* ───────────────────────────── 尺寸常数 ───────────────────────────── */
/*
 * 全部照 drawIronLegs 的读数。名字用中文注释，方便下一个人搜。
 */

const BODY = {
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


/* ───────────────────────────── 头 ───────────────────────────── */

/**
 * 头：照抄 `drawHumanHead`（fantasy-era2a.ts）。实心脖子 + 六边形脸 + 右侧暗面。
 * @param hx 头中心 x（前倾时由调用方平移）
 * @param hy 头中心 y
 */
function drawHead(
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

function drawRobedBody(
  ctx: CanvasRenderingContext2D,
  robe: string,
  edge: string,
  opts: { air: boolean; ghost: boolean; top: number; lean: number },
): void {
  const { air, ghost, top, lean } = opts;
  const mid = shade(robe, -0.10);
  const lit = shade(robe, 0.14);
  const dark = shade(robe, -0.30);
  const stroke = ghost ? '#7d97a4' : edge;

  /*
   * ⚠️ 这个 5.4 必须和 cultivators.ts 的 LIFT 一致，但两边不能互相 import
   * （parts 是被 cultivators 引用的底层）。改一边记得改另一边，否则袍子
   * 和身体会错开——表现就是"衣服飘在人前面"。
   */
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
  /*
   * 尺寸**不随境界变**（2026-12-12 用户：「不需要有体型差，搞体型差容易崩滑骨架」）。
   *
   * 这一条要守住：斜俯视的投影、遮挡关系、脚下格子全是按固定骨架算的，
   * 身材一变就得整套跟着重算，稍微偏一点人就"飘起来"或者踩进地里。
   * 境界的表现全部放到人物**之外**（清气、头顶物、元神剪影、符文）。
   */
  const shHalf = 3.35;
  const waistHalf = 2.35;
  const hemHalf = 2.85;
  const padHalf = shHalf + 0.8;

  if (ghost) ctx.globalAlpha *= 0.80;

  /* ─── ① 下摆（胯下那一段）─── */
  /*
   * **飞行和地面用同一块下摆**（2026-12-12 用户定的）。
   *
   * 我一度给御空单独画过"衣袂往后飞"的斜下摆——用户否掉了：
   * 「不如不改，就是飞行状态下和地面状态下的贴图都是一样的，
   *   只是飞行状态有个云托底，站在云上，地面就是站在地上。」
   *
   * 这条要守住：**人在空中的区别只有"脚下有没有云"，不是换一套衣服**。
   * 换姿势会带来一整套新问题（腿从哪露、下摆盖到哪、缩小后像不像人），
   * 而且两个状态来回切的时候玩家会看到"人变形了"。
   */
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

/* ───────────────────────────── 腿 ───────────────────────────── */

/**
 * 双腿（**原样抄自** `cultivation/parts.ts` 的 `drawLegs`，281 行）。
 *
 * ⚠️ **`drawRobedBody` 不画腿**——它只画袍子，下摆到 `-6.2` 就结束了。
 * 我第一版漏了这个，结果帝系没有腿（2026-12-14）。
 *
 * @param stride 跨步量。0.9 是常规值。
 */
function drawLegs(
  ctx: CanvasRenderingContext2D,
  back: string,
  front: string,
  edge: string,
  stride = 0.9,
): void {
  /* 后腿（左后，暗） */
  poly(ctx, [
    [-BODY.hipHalf, BODY.hip], [-0.4, BODY.hip],
    [-1.8 - stride, BODY.foot - 0.2], [-3.8 - stride, BODY.foot - 0.4],
  ], back, edge, 0.5);
  /* 前腿（右前，亮） */
  poly(ctx, [
    [0.4, BODY.hip], [BODY.hipHalf, BODY.hip],
    [3.6 + stride, BODY.foot], [1.4 + stride, BODY.foot],
  ], front, edge, 0.5);
}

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
function drawCrown(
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


/* ═════════════════════════════ 尸骸仙帝 ═════════════════════════════ */

/**
 * 尸骸仙帝：**12000 血 / 甲 140 / 攻 340 / 飞 / 投下 8 格暗影**。
 *
 * 作者：「面部可以被暗影笼罩看不清。」
 *
 *   · **袍**：修士那件（**原样抄的 `drawRobedBody`**），黑红（`#3a1418`）
 *   · **脸**：一团暗影（唯一"非人"的地方）
 *   · **符文**：金色，8 道
 *
 * > **脸是一团暗影 → 你没法看着它的眼睛。**
 * > 怪物会瞪你，**帝不看你**。
 */
export function paintCorpseEmperor(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  if (opts.dim) ctx.globalAlpha = 0.72;
  ctx.scale(opts.facing, 1);

  const t = opts.time ?? 0;

  /* ═══ 黑红的云（专用，不用公用的灰紫云）═══
   *
   * ⚠️ **云画在 y≈0（脚底）**：引擎已经把整个人抬起来了（`opts.y += 10`）。
   * 我第一版画在 y=10~12，云跑到了画面外。
   */
  if (opts.airborne) {
    /*
     * ═══ **会流动的黑红云**（2026-12-14 作者：仙帝脚底下的云不会动，
     *     9 级修士的云的颜色都是在变换的）═══
     *
     * 修士 9 级（渡劫）的云是**七彩流动**的：色相跟 `opts.time` 走，
     * 相邻两团差 60°（`cloudFill(i / 6, ...)`），速度 0.35 圈/秒。
     *
     * 仙帝凌驾于 9 级之上，所以**同一套"流动"，只是色相收在黑红里**：
     *
     *   · 色相在 **350°~20°**（红 → 暗红 → 酒红 → 回红）之间转
     *   · 相邻两团差 **30°**（比修士窄，因为只有红系）
     *   · 速度 **0.22 圈/秒**（比修士慢——它是"苟延残喘"的，不是"天地异色"的）
     *
     * > **"会动"本身就是等级的信号。**
     * > 不动的云 = 只是"飞着"；会流动的云 = "这个东西的层级不一样"。
     */
    const hueTurn = (t * 0.22) % 1;
    /** 一团云：色相在红系里走，亮度也轻微起伏 */
    const cloudFill = (offset: number, light: number, a: number): string => {
      const h = 352 + ((hueTurn * 360 + offset) % 42);   /* 352° → 394°(=34°)，全在红系 */
      /*
       * ⚠️ **云要"透"不能"实"**（2026-12-14）。
       * 第一版 alpha 0.4~0.52、亮度 26% —— 读成"脚下一坨橙色的泥"。
       * 云的亮度要**低**（12~18%，是暗的），alpha 也要低（0.2 上下），
       * 这样它读成"雾"而不是"固体"。
       */
      return `hsla(${h.toFixed(0)}, 62%, ${light}%, ${a.toFixed(3)})`;
    };
    /* 底光（一片大范围的暗红，也跟着色相走） */
    {
      const h = 352 + ((hueTurn * 360) % 42);
      const g = ctx.createRadialGradient(0.5, 0.6, 1.0, 0.5, 0.6, 10.0);
      g.addColorStop(0, `hsla(${h.toFixed(0)}, 60%, 17%, 0.5)`);
      g.addColorStop(0.55, `hsla(${h.toFixed(0)}, 56%, 11%, 0.3)`);
      g.addColorStop(1, 'rgba(20,4,8,0)');
      ctx.beginPath();
      ctx.ellipse(0.5, 0.6, 9.0, 3.4, 0, 0, Math.PI * 2);
      ctx.fillStyle = g;
      ctx.fill();
    }
    /* 六团云，相邻差 30°，各自也在变色 */
    const cloud: Array<[number, number, number, number, number]> = [
      [0.0, 0.4, 7.6, 2.5, 0.44],
      [-4.0, 1.0, 4.4, 1.6, 0.38],
      [4.6, 0.8, 4.8, 1.7, 0.36],
      [1.6, -0.8, 3.8, 1.4, 0.33],
      [-2.0, -0.4, 3.2, 1.2, 0.30],
      [3.0, 1.6, 3.0, 1.1, 0.28],
    ];
    cloud.forEach(([cx, cy, rx, ry, a], i) => {
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = cloudFill(i * 7, 19 + i * 2.5, a);
      ctx.fill();
    });
  } else {
    ctx.beginPath();
    ctx.ellipse(0.5, 0.6, 5.6, 2.2, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(30,6,10,0.44)';
    ctx.fill();
  }

  /* ═══ 修士的道袍（**原样抄的**），黑红 ═══ */
  /*
   * ⚠️ **`top` 是"肩的高度"，必须传 `BODY.chest`**（2026-12-14）。
   *
   * 我第一版传了 `top: 0`，以为它是个"偏移量"——
   * 结果整个上身被画到了地面上，**头和袍断成两截**。
   *
   * 修士那边的算法（`cultivators.ts` 447 行）：`const top = BODY.chest - lift;`
   * `lift` 是飞行抬升（air 时 5.4），地面单位就是 0。
   */
  /* 腿（袍子不画腿，要单独画——下摆到 -6.2 就结束了） */
  drawLegs(ctx, shade('#4a161c', -0.34), shade('#4a161c', -0.12), EDGE);
  drawRobedBody(ctx, '#4a161c', EDGE, { air: false, ghost: false, top: BODY.chest, lean: 0.6 });

  /* ═══ 面部：一团暗影笼罩 ═══ */
  {
    const hx = 0.1 + 0.6;
    const g = ctx.createRadialGradient(hx + 0.2, BODY.headY - 0.4, 0.4, hx, BODY.headY + 0.2, 3.2);
    /*
     * ⚠️ **暗影不能是"一块纯黑"**（2026-12-14）。
     * 第一版 alpha 0.98，读成"头被涂黑了"。
     *
     * 现在 0.86~0.92，留一点底下的轮廓——
     * 玩家能看到"那里有个头，但看不清脸"，这才是"笼罩"。
     */
    g.addColorStop(0, 'rgba(10,4,10,0.9)');
    g.addColorStop(0.5, 'rgba(18,6,14,0.84)');
    g.addColorStop(1, 'rgba(30,10,20,0)');
    ctx.beginPath();
    ctx.ellipse(hx, BODY.headY + 0.2, 2.4, 2.6, 0.1, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
    /* 暗影里一点极暗的红（不是眼睛，是"里面还有个东西"） */
    ctx.beginPath();
    ctx.arc(hx + 0.85, BODY.headY + 0.1, 0.32, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(150,30,26,0.5)';
    ctx.fill();
  }

  /* ═══ 道冠（照修士 `drawCrown` 的 1 级：束髻 + 金簪），但暗金 ═══ */
  drawCrown(ctx, 0.1 + 0.6, BODY.headY, '#4a161c', EDGE, 1);

  /* ═══ 金色符文 ═══ */
  paintRunes(ctx, IMPERIAL_RUNE_SEEDS, t, 'gold');

  ctx.restore();
}

/* ═════════════════════════════ 红尘仙 ═════════════════════════════ */

/**
 * 红尘仙：**读过碑、或者熬到寿元将尽的那一类存在**（3948 血 / 攻 153）。
 *
 * ── 和仙帝的关键对比：**它有脸** ────────────────────────────────
 *
 *   · 仙帝：脸是**一团暗影**（已经死了）
 *   · 红尘仙：**有脸**（还活着，只是读过了不该读的东西）
 *
 * > 同一个袍、同一种色调，只有一个差别——**脸还在不在**。
 * > 红尘仙 = 还没死透的仙帝；仙帝 = 已经死了的红尘仙。
 */
export function paintMortalImmortal(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  if (opts.dim) ctx.globalAlpha = 0.72;
  ctx.scale(opts.facing, 1);

  const t = opts.time ?? 0;

  /*
   * ⚠️ **红尘仙也要云**（2026-12-14 作者：「红尘仙脚底下的黑云也没画」）。
   *
   * 它是 `flight: false`（属性表对 8 级修士），但**作者要它有云**——
   * 因为"读过碑的修士"已经和仙帝是同一条路上的东西，
   * **它也该悬空**，只是不飞那么高。
   *
   * 云和仙帝同一套"会流动"，但**慢一半、暗一些**——
   * 它还没到"帝"的层级。
   */
  if (opts.airborne) {
    const hueTurn = (t * 0.14) % 1;
    const cloudFill = (offset: number, light: number, a: number): string => {
      const h = 352 + ((hueTurn * 360 + offset) % 42);
      return `hsla(${h.toFixed(0)}, 55%, ${light}%, ${a.toFixed(3)})`;
    };
    const cloud: Array<[number, number, number, number, number]> = [
      [0.0, 0.4, 6.4, 2.2, 0.40],
      [-3.4, 0.9, 3.8, 1.4, 0.34],
      [4.0, 0.7, 4.0, 1.5, 0.33],
      [1.4, -0.7, 3.2, 1.2, 0.30],
    ];
    cloud.forEach(([cx, cy, rx, ry, a], i) => {
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = cloudFill(i * 8, 16 + i * 2.5, a);
      ctx.fill();
    });
  } else {
    ctx.beginPath();
    ctx.ellipse(0.5, 0.5, 4.6, 1.8, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(30,10,14,0.36)';
    ctx.fill();
  }

  /* 道袍（**原样抄的**），比仙帝多一点红——它还没老透 */
  drawLegs(ctx, shade('#5e2024', -0.34), shade('#5e2024', -0.12), EDGE);
  drawRobedBody(ctx, '#5e2024', EDGE, { air: false, ghost: false, top: BODY.chest, lean: 0.6 });

  /* 脸（**有脸** —— 和仙帝的唯一差别） */
  drawHead(ctx, 0.1 + 0.6, BODY.headY, '#a89286', '#86706a', EDGE);

  /* 眼里一点金（它读过碑——知识留在了眼睛里） */
  ctx.fillStyle = 'rgba(220,178,86,0.8)';
  ctx.fillRect(0.1 + 0.6 + 0.62, BODY.headY + 0.12, 0.26, 0.3);

  /* 头发 + 束髻（`drawCrown` 的 1 级） */
  drawCrown(ctx, 0.1 + 0.6, BODY.headY, '#5e2024', EDGE, 1);

  /* 金色符文（比仙帝疏一些） */
  paintRunes(ctx, IMPERIAL_RUNE_SEEDS.slice(0, 5), t, 'gold');

  ctx.restore();
}

/* ═════════════════════════════ 沉眠地 ═════════════════════════════ */

/**
 * 沉眠地：**他歇脚的地方**（300 血 / 甲 40）。
 *
 * 作者 2026-12-14：「沉眠地就画成"**地上凹陷**"。」
 *
 * `ART-PLAN`：「三件建筑是"**叙事物件**"不是房子」→ **不要墙、不要柱、不要门**。
 * 它就是地面上一个凹下去的地方——比周围低，所以比什么都安静。
 */
export function paintSlumberSite(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  if (opts.dim) ctx.globalAlpha = 0.72;
  ctx.scale(opts.facing, 1);

  const t = opts.time ?? 0;

  /* ═══ ① 外缘：翻起的土（**不规则**）═══
   *
   * ⚠️ 作者 2026-12-14：「沉眠地现在只是**一个圆坑**，画不规则一些。」
   *
   * 椭圆 = 人工挖的坑。而这个地方是"仙帝躺了不知多久"的地方——
   * 它的边缘应该是**塌的、被压变形了的、有几处垮下去的**。
   *
   * 画法：用一串**不等长的半径**（余弦 + 几个随机的尖）绕一圈，
   * 得到一个"凹陷的、边缘不齐的"形状。
   */
  const rimPt = (i: number): [number, number] => {
    const a = (i / 20) * Math.PI * 2;
    /* 基础半径在 0.82~1.0 之间抖，再加两处"垮掉"的大缺口 */
    let r = 0.9 + Math.cos(a * 3 + 0.7) * 0.07 + Math.cos(a * 5 - 1.2) * 0.045;
    if (a > 2.2 && a < 2.9) r -= 0.13;      /* 左下垮一块 */
    if (a > 5.3 && a < 5.9) r -= 0.10;      /* 右上垮一块 */
    return [0.4 + Math.cos(a) * 8.6 * r, 0.6 + Math.sin(a) * 3.7 * r];
  };
  ctx.beginPath();
  const p0 = rimPt(0);
  ctx.moveTo(p0[0], p0[1]);
  for (let i = 1; i <= 20; i += 1) {
    const p = rimPt(i);
    ctx.lineTo(p[0], p[1]);
  }
  ctx.closePath();
  ctx.fillStyle = '#5e4a3a';
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.55;
  ctx.stroke();
  /* 土的不平整（四小块凸起，打破椭圆） */
  for (const [bx, by, br] of [
    [-7.0, 0.2, 1.5], [5.6, 1.9, 1.2], [-1.8, 2.6, 1.3], [3.2, -1.0, 1.0],
  ] as const) {
    ctx.beginPath();
    ctx.ellipse(bx, by, br, br * 0.45, 0.2, 0, Math.PI * 2);
    ctx.fillStyle = '#41332a';
    ctx.fill();
  }

  /* ② 内壁：往下收（暗一档，**也不规则**） */
  const inPt = (i: number): [number, number] => {
    const a = (i / 20) * Math.PI * 2;
    let r = 0.88 + Math.cos(a * 3 - 0.4) * 0.08 + Math.cos(a * 4 + 1.6) * 0.05;
    if (a > 2.2 && a < 2.9) r -= 0.14;
    if (a > 5.3 && a < 5.9) r -= 0.11;
    return [0.4 + Math.cos(a) * 6.6 * r, 1.1 + Math.sin(a) * 2.8 * r];
  };
  ctx.beginPath();
  const q0 = inPt(0);
  ctx.moveTo(q0[0], q0[1]);
  for (let i = 1; i <= 20; i += 1) {
    const q = inPt(i);
    ctx.lineTo(q[0], q[1]);
  }
  ctx.closePath();
  ctx.fillStyle = '#2e2018';
  ctx.fill();
  ctx.strokeStyle = 'rgba(12,8,8,0.7)';
  ctx.lineWidth = 0.5;
  ctx.stroke();

  /* ③ 最深处 */
  {
    const g = ctx.createRadialGradient(0.6, 1.4, 0.6, 0.4, 1.2, 5.2);
    g.addColorStop(0, 'rgba(6,4,6,0.98)');
    g.addColorStop(0.6, 'rgba(12,7,9,0.92)');
    g.addColorStop(1, 'rgba(20,12,14,0.6)');
    ctx.beginPath();
    ctx.ellipse(0.4, 1.2, 5.2, 2.1, 0, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
  }

  /* ④ 凹处里有东西在呼吸（仙帝躺在这里的气息） */
  {
    const breathe = 0.5 + Math.sin(t * 0.9) * 0.5;
    ctx.beginPath();
    ctx.ellipse(0.2, 1.0, 3.4, 1.15 + breathe * 0.28, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(112,20,26,${(0.16 + breathe * 0.14).toFixed(3)})`;
    ctx.fill();
  }

  /* ⑤ 极暗的金（它是"帝"的床） */
  for (const [gx, gy] of [[-5.0, 0.9], [5.2, 1.6]] as const) {
    ctx.beginPath();
    ctx.ellipse(gx, gy, 0.5, 0.22, 0.2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(150,116,52,0.5)';
    ctx.fill();
  }

  ctx.restore();
}

/* ═════════════════════════════ 骨灰罐 ═════════════════════════════ */

/**
 * 骨灰罐：**他最初从这里爬出来**（20000 血 / 甲 2000）。
 *
 * 作者 2026-12-14：「骨灰罐尺寸**其实也不用画很大**。」
 * → **一个和人等高的陶瓮**，不做成巨瓮。
 *
 *   · **罐口是破的、开着的**——他从这里出来（不要盖子）
 *   · 罐身上有裂缝，**有黑的东西渗出来**
 */
export function paintFuneraryUrn(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  if (opts.dim) ctx.globalAlpha = 0.72;
  ctx.scale(opts.facing, 1);

  /* 地面阴影 */
  ctx.beginPath();
  ctx.ellipse(0.6, 0.7, 5.8, 2.2, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(26,16,14,0.44)';
  ctx.fill();

  /* 瓮身（上收下鼓） */
  const g = ctx.createLinearGradient(-4.5, -13, 4.5, 0);
  /*
   * ⚠️ 陶色**提亮 + 加红**（2026-12-14 作者：「这几个东西都太黑了，
   * 只能看到个轮廓，看不出内容来，**让红的部分多一些**」）。
   *
   * 原来 `#5e4a3c → #2e231b` 全是暗褐，在一格里只是个黑陶。
   * 现在偏红褐（陶土本来就是红的），并且把明暗差拉大。
   */
  g.addColorStop(0, '#8a5a44');
  g.addColorStop(0.4, '#6e4030');
  g.addColorStop(1, '#3e2218');
  ctx.beginPath();
  ctx.moveTo(-2.4, -12.6);
  ctx.bezierCurveTo(-4.6, -11.4, -5.6, -8.4, -5.2, -5.6);
  ctx.bezierCurveTo(-4.8, -2.4, -3.4, -0.4, -3.0, 0);
  ctx.lineTo(3.0, 0);
  ctx.bezierCurveTo(3.4, -0.4, 4.8, -2.4, 5.2, -5.6);
  ctx.bezierCurveTo(5.6, -8.4, 4.6, -11.4, 2.6, -12.6);
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.62;
  ctx.stroke();

  /* 罐口：破的、开着的 */
  ctx.beginPath();
  ctx.ellipse(0.1, -12.5, 2.5, 0.95, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#0d0806';
  ctx.fill();
  ctx.strokeStyle = '#6a5442';
  ctx.lineWidth = 0.5;
  ctx.stroke();
  for (const [bx, bw] of [[-2.0, 0.9], [0.3, 1.1], [1.9, 0.7]] as const) {
    poly(ctx, [
      [bx - bw * 0.5, -12.9], [bx + bw * 0.5, -12.9], [bx + bw * 0.15, -12.2],
    ], '#0d0806');
  }

  /* 裂缝 + 渗出的黑 */
  ctx.beginPath();
  ctx.moveTo(-0.4, -12.2);
  ctx.bezierCurveTo(-1.4, -9.6, -0.2, -6.6, -1.0, -3.6);
  ctx.strokeStyle = '#150e0a';
  ctx.lineWidth = 0.62;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-1.0, -3.6);
  ctx.quadraticCurveTo(-1.6, -1.6, -1.2, -0.2);
  ctx.strokeStyle = 'rgba(10,6,8,0.85)';
  ctx.lineWidth = 0.8;
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(2.2, -11.8);
  ctx.quadraticCurveTo(2.8, -8.0, 2.2, -5.0);
  ctx.strokeStyle = 'rgba(20,14,10,0.8)';
  ctx.lineWidth = 0.4;
  ctx.stroke();

  /* 三道箍（陶器的特征） */
  for (const [y, a, w] of [
    [-10.6, 0.5, 0.55], [-7.4, 0.42, 0.48], [-4.0, 0.34, 0.42],
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(-5.0, y);
    ctx.quadraticCurveTo(0.1, y + 0.55, 5.0, y - 0.2);
    ctx.strokeStyle = `rgba(88,70,54,${a})`;
    ctx.lineWidth = w;
    ctx.stroke();
  }

  /* 左上受光 */
  ctx.beginPath();
  ctx.ellipse(-2.6, -8.4, 1.6, 2.6, 0.2, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(150,126,100,0.18)';
  ctx.fill();

  ctx.restore();
}

/* ═════════════════════════════ 成帝碑 ═════════════════════════════ */

/**
 * 成帝碑：**知识污染源**（5000 血 / 甲 200）。
 *
 *   「碑文污染」：影响半径 = **受害者自己的视野 × 0.5**。读过碑 3 回合后死。
 *
 * 作者 2026-12-14：金用在**成帝碑的字**上面。
 *
 * ── 关键：**字要密、要乱、要读不清** ────────────────────────────
 *
 * 靠近它的人会疯，所以那块石头上的内容**不该被读清**。
 * 不写"成帝"两个字（太具体），而是**一整片密密麻麻的刻痕**，
 * 只在其中**嵌进几道金色的**。
 *
 * > "读不清"本身就是它的武器。**看得越远，越容易先读到。**
 */
export function paintImperialStele(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  if (opts.dim) ctx.globalAlpha = 0.72;
  ctx.scale(opts.facing, 1);

  const t = opts.time ?? 0;

  /* 地面阴影 + 土台 */
  ctx.beginPath();
  ctx.ellipse(0.5, 0.6, 5.6, 2.2, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(30,24,20,0.42)';
  ctx.fill();
  poly(ctx, [
    [-4.6, -0.1], [4.8, -0.3], [4.2, -2.0], [-4.0, -1.8],
  ], '#5a4a38', EDGE, 0.5);

  /* 碑身（上窄下宽，顶不平） */
  const g = ctx.createLinearGradient(-3.6, -21, 3.6, -2);
  /* 碑石提亮（原来太暗，字读不出来） */
  g.addColorStop(0, '#8c8074');
  g.addColorStop(0.5, '#6e6458');
  g.addColorStop(1, '#4a423a');
  ctx.beginPath();
  ctx.moveTo(-3.5, -2.0);
  ctx.lineTo(-3.2, -18.6);
  ctx.lineTo(-1.6, -20.4);
  ctx.lineTo(1.4, -20.8);
  ctx.lineTo(3.3, -18.2);
  ctx.lineTo(3.7, -2.2);
  ctx.closePath();
  ctx.fillStyle = g;
  ctx.fill();
  ctx.strokeStyle = EDGE;
  ctx.lineWidth = 0.6;
  ctx.stroke();

  /* 右侧暗面 */
  poly(ctx, [
    [1.0, -20.5], [3.3, -18.2], [3.7, -2.2], [0.9, -2.1],
  ], 'rgba(20,16,14,0.5)');

  /* 碑面上的字：密、乱、读不清 */
  {
    const cols = [-2.7, -2.1, -1.5, -0.95, -0.35, 0.3, 0.9, 1.5, 2.1, 2.7];
    for (const [ci, cx] of cols.entries()) {
      const count = 6 + ((ci * 5) % 5);
      const top = -19.2 + ((ci * 3) % 3) * 0.4;
      const step = 1.55 + ((ci * 7) % 4) * 0.12;
      for (let k = 0; k < count; k += 1) {
        const y = top + k * step;
        if (y > -3.4) break;
        const w = 0.52 + ((ci + k) % 3) * 0.16;
        ctx.beginPath();
        ctx.moveTo(cx - w * 0.5, y);
        ctx.lineTo(cx + w * 0.5, y + ((ci + k) % 2 === 0 ? 0.1 : -0.1));
        /*
         * ⚠️ 刻痕要**比碑面亮**才看得见（2026-12-14 第一版）。
         * 原来用 `rgba(18,14,12,0.72)`（比碑面还暗）——在深灰石头上一片糊。
         * 现在用**浅一档的灰白**，读成"刻进去的字"。
         */
        ctx.strokeStyle = 'rgba(150,140,128,0.55)';
        ctx.lineWidth = 0.3;
        ctx.stroke();
      }
    }
    /* 金色的四道（很暗，只该是"这片字里有一点点金"） */
    const pulse = 0.55 + Math.sin(t * 0.7) * 0.18;
    for (const [gx, gy, gw] of [
      [-1.5, -17.4, 0.85], [0.3, -14.2, 1.0], [-0.9, -10.6, 0.72], [1.5, -7.4, 0.9],
    ] as const) {
      ctx.beginPath();
      ctx.moveTo(gx - gw * 0.5, gy);
      ctx.lineTo(gx + gw * 0.5, gy - 0.12);
      ctx.strokeStyle = `rgba(236,192,92,${(pulse * 0.95).toFixed(3)})`;
      ctx.lineWidth = 0.42;
      ctx.lineCap = 'round';
      ctx.stroke();
    }
  }

  /* 碑底的一道裂 */
  ctx.beginPath();
  ctx.moveTo(-2.2, -2.4);
  ctx.lineTo(-1.4, -6.4);
  ctx.lineTo(-2.0, -9.6);
  ctx.strokeStyle = 'rgba(16,12,10,0.7)';
  ctx.lineWidth = 0.36;
  ctx.stroke();

  /*
   * ═══ ⑤ **缠在碑上的暗影条**（2026-12-14 作者：复用一些暗影条）═══
   *
   * 碑是"知识污染"的源头，但它自己不发光——
   * **它是被暗影缠住的**：读它的人会被暗影吞掉。
   *
   * 三条，从碑底绕到碑顶（"往上爬"的走向，暗示污染在扩散）。
   */
  const strands: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
    [[-5.4, -1.6], [-2.2, -7.4], [2.6, -10.2], [4.6, -6.0]],
    [[-3.8, -12.6], [1.4, -15.4], [-2.4, -18.4], [-4.4, -14.2]],
    [[4.0, -3.2], [1.2, -8.8], [-2.8, -12.0], [-1.2, -16.4]],
  ];
  for (const [i, st] of strands.entries()) {
    paintShadowStrand(ctx, st, 1.2, 0.56, t, (i + 1) * 1.9, 0);
  }

  /*
   * ═══ ⑥ **浮动金色符文**（复用帝系的 `paintRunes`）═══
   *
   * 作者：「成帝碑复用一下浮动金色符文，复用一些暗影条。」
   *
   * 碑面上的金字是"刻着的"（不会动）；**飘在碑周围的金字是"活的"**。
   * 两者都有，才读成"这块石头在往外面吐字"。
   *
   * 用比仙帝**更小、更贴碑**的一组位置（它只是碑，不是帝）。
   */
  paintRunes(ctx, [
    [-6.2, -18.0, 0.8, 0.4, 5.9],
    [6.0, -16.4, 0.75, -0.7, 7.1],
    [-5.8, -12.0, 0.7, 1.0, 6.3],
    [6.4, -10.2, 0.72, 1.7, 8.5],
    [-3.2, -21.0, 0.62, -1.2, 7.7],
  ], t, 'gold');

  ctx.restore();
}
