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
import { paintVoidCloud } from './cloud.ts';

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


/**
 * ═══ **影主身后的光扇**（**原样抄自** `shadows.ts` 553~814 行）═══
 *
 * 作者 2026-12-14：「把**不详身后的光效**以及**影主身后的光效**直接复制过来。」
 *
 * ⚠️ 为什么要抄而不是 import：
 * `shadows.ts` 会拉进 `../angled-units.ts` 的运行时东西（`AngledUnitPaintOpts` 是
 * type，但它还 import 了别的）——跨包 import 会导致 `angled-units.ts`
 * 被复制成两份模块副本，**扩展兵种全部退化成白卡片**（骨系 2026-12-13 踩过）。
 *
 * 而 `shadows.ts` 是**同包**的，技术上 import 是安全的……
 * 但这块光效**已经在实机上调了十几版**（明度秩序、不能取模、360° 底光、
 * 六束互质周期），依赖 `t` 和画笔坐标系。
 * **抄过来最稳**：以后影主那版改了，这边不会被动改变。
 *
 * 这一段里全是血泪注释，**一句都别删**：
 *   · 角度绝对不能取模（会跳变）
 *   · 光扇明度必须低于焦点
 *   · 必须有 360° 静态底（否则"光在扫、底下是空的"）
 *   · 扇形要宽不能窄（窄了玩家会去追踪"一束光"）
 */
function paintShadowBeams(ctx: CanvasRenderingContext2D, t: number, k: number): void {
      const TAU = Math.PI * 2;
      type Beam = {
        /** 中心角基准（弧度，0 = 右侧，正方向顺时针） */
        base: number;
        /** 扫过幅度（弧度）。> π 时单程就过半圈，两端覆盖 > 360° */
        span: number;
        /** 一圈的周期（秒）。三束互质 */
        period: number;
        /** 扇形张角（弧度） */
        fan: number;
        /** 相位（弧度），让三束不同时起步 */
        phase: number;
        rgb: [number, number, number];
        /** 基础亮度 */
        alpha: number;
        /** 亮度起伏（跟扫动同步：扫到中间最亮，到两端稍暗） */
        bloom: number;
        /** 环带半径 rx / ry */
        rx: number;
        ry: number;
        /** 带宽（光有多厚） */
        band: number;
        /**
         * 半径伸缩：半径在 ±这个比例之间缓慢涨缩。
         * 0.10 = 半径变化 ±10%。
         */
        swell: number;
        /** 半径伸缩周期（秒），和上面两个都错开 */
        swellPeriod: number;
      };
  
      /*
       * span 全部取 > π（3.1416）的值：
       *   光束从 base-span 扫到 base+span，覆盖角 = 2·span > 360°，
       *   所以**任何一个角度都会在某段时间里被照到**。
       *
       * base 各自错开，避免三束的"中间位置"撞在一起。
       */
      /*
       * ⚠️ **扇形要宽，不能窄**（2026-12-13 用户纠正）。
       *
       * 我上一轮把 fan 收到 0.95~1.35，理由是"能看见它在移动"——**错**。
       * 用户原话：「宽度不要太窄，这里主要是营造光效的不规律感，
       * 太窄玩家就能定位一束光，反而看不出这种怪异感受了。」
       *
       * 窄 = 有边界 = 玩家会把它当成"一个东西"去追踪（一束光、一道射线）。
       * 宽而重、彼此叠加、分不清谁是谁，才是"影之主身后有什么在动"的那股怪。
       *
       * 现在：**扫幅大（>π，没有照不到的角度）+ 扇形宽（1.95~2.35，每束半圈左右）**，
       * 三束在任意时刻都互相重叠，**看不出边界，也数不清有几束**。
       */
      /*
       * ⚠️ **光扇的明度必须全部低于红眼睛**（2026-12-13 用户：
       *     「现在后面的光效比红色眼睛还红，有些影响关注点，可能是因为光扇变多了叠红了」）。
       *
       * 眼睛的球体是 `#c22a1c` = rgb(194, 42, 28)。上一版有两条光扇
       * 用了 rgb(232,72,48) 和 rgb(205,52,38)——**比眼睛更亮更橙**。
       * 六条一叠加，背景自然比焦点更抓眼，玩家的视线被拉走了。
       *
       * 现在全部压到 **rgb 96~150 的暗红**，alpha 也降到 0.28~0.36。
       * 叠六层最多也就到"暗红一片"，**永远压不过那颗亮红球**。
       *
       * ── 这个包的画面里有一条明度秩序 ─────────────────────────────
       *
       *   眼睛（194,42,28）  ← 唯一的焦点，最亮
       *   骨缝/烟丝（#c22a1c 一带）
       *   光扇（96~150）     ← 背景氛围，永远最暗
       *
       * ── 六束（用户 2026-12-13：「再加几个光扇，速度更慢，宽度更宽」）─────
       *
       * 全部**更慢**（扫动 31~55 秒一个来回）、**更宽**（扇形 2.3~2.9）。
       * 六个数两两互质，同相周期长到没意义——**等于永不重复**。
       *
       * 六个周期的选择：都取质数附近且互不整除的值。
       * 不要用 2 倍关系（如 20/40），那种会读成"大的套小的"。
       */
      const beams: readonly Beam[] = [
        {
          base: 2.30, span: 4.05, period: 34.7, fan: 2.72, phase: 0,
          rgb: [96, 16, 20], alpha: 0.34, bloom: 0.12,
          rx: 8.4, ry: 10.0, band: 3.4,
          swell: 0.11, swellPeriod: 23.9,
        },
        {
          base: 1.45, span: 4.30, period: 26.3, fan: 2.44, phase: 1.9,
          rgb: [124, 24, 22], alpha: 0.36, bloom: 0.14,
          rx: 7.6, ry: 9.2, band: 3.0,
          swell: 0.09, swellPeriod: 31.7,
        },
        {
          base: 0.55, span: 3.85, period: 43.1, fan: 2.86, phase: 3.6,
          rgb: [150, 34, 28], alpha: 0.30, bloom: 0.14,
          rx: 6.9, ry: 8.5, band: 2.7,
          swell: 0.13, swellPeriod: 18.7,
        },
        {
          base: 1.85, span: 4.15, period: 53.9, fan: 2.58, phase: 5.1,
          rgb: [110, 20, 22], alpha: 0.32, bloom: 0.12,
          rx: 8.0, ry: 9.6, band: 3.1,
          swell: 0.10, swellPeriod: 37.1,
        },
        {
          base: 0.95, span: 3.70, period: 31.1, fan: 2.33, phase: 0.8,
          rgb: [136, 26, 24], alpha: 0.34, bloom: 0.14,
          rx: 7.2, ry: 8.8, band: 2.8,
          swell: 0.12, swellPeriod: 27.7,
        },
        {
          base: 2.65, span: 4.40, period: 47.3, fan: 2.66, phase: 2.7,
          rgb: [100, 18, 20], alpha: 0.28, bloom: 0.10,
          rx: 7.8, ry: 9.4, band: 3.2,
          swell: 0.08, swellPeriod: 41.5,
        },
      ];
  
      /*
       * 画一束光：一段**渐隐的环带**（无硬边，见 §十七），
       * 起止角由 `center` 和 `fan` 决定。
       */
      const drawBeam = (b: Beam, center: number, alpha: number, grow: number): void => {
        /*
         * ⚠️ **角度绝对不能取模**（2026-12-13 修跳变）。
         *
         * 上一版这里有一段把 from/to 归一到 [-π, π) 的写法。实测三束光分别有
         * 20% / 34% / 56% 的帧会**跨过 ±π 边界**，一跨过去 `ellipse` 就走了
         * 另一侧（Canvas 按数值大小画，不认"最短弧"），
         * 于是同一个张角一会儿画这边一会儿画那边——**这就是看到的跳变**。
         *
         * 现在用的是**未取模的连续角度**（`ellipse` 接受任意实数，
         * 内部按 2π 循环，跨几圈都没问题）。验证过：相邻帧最大跳变 0.1 弧度，连续。
         */
        const from = center - b.fan / 2;
        const to = center + b.fan / 2;
        const rx = b.rx * grow;
        const ry = b.ry * grow;
        const mid = (rx + ry) / 2;
        const g = ctx.createRadialGradient(0, -10.0, mid - b.band, 0, -10.0, mid + b.band);
        const [r, gg, bb] = b.rgb;
        /* 两端 alpha 0 = 没有硬边；这是 §十七 那条规律的直接复用。 */
        g.addColorStop(0, `rgba(${r},${gg},${bb},0)`);
        g.addColorStop(0.34, `rgba(${r},${gg},${bb},${(alpha * 0.42).toFixed(3)})`);
        g.addColorStop(0.5, `rgba(${r},${gg},${bb},${alpha.toFixed(3)})`);
        g.addColorStop(0.66, `rgba(${r},${gg},${bb},${(alpha * 0.42).toFixed(3)})`);
        g.addColorStop(1, `rgba(${r},${gg},${bb},0)`);
  
        ctx.save();
        ctx.shadowColor = `rgba(${r},${gg},${bb},${(alpha * 0.7).toFixed(3)})`;
        ctx.shadowBlur = (b.band * 10) * k;
        ctx.beginPath();
        ctx.ellipse(0, -10.0, rx, ry, 0, from, to);
        ctx.strokeStyle = g;
        ctx.lineWidth = b.band * 2;
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.restore();
      };
  
      /*
       * ══════════════════════════════════════════════════════════════
       *  ⚠️ **必须有一层"360° 的静态底"**（2026-12-13 修完动画残留之后暴露的）
       * ══════════════════════════════════════════════════════════════
       *
       * 用户：「修掉之前那个 bug 之后现在影主的光效反而看出问题了，
       *       套一圈 360 度的静态光扇来弥补之前静态层还在时意外弥补的颜色深度。」
       *
       * ── 发生了什么 ────────────────────────────────────────────────
       *
       * 修残影之前，影主被画进静态层**一次**（`time = 0` 那一帧），
       * 之后每帧再盖一层动态的上去。于是画面上一直是：
       *
       *     静态层（time=0 的 6 束光，固定不动）+ 当帧的 6 束光 = **12 束**
       *
       * 那多出来的 6 束是"意外"的，但它**客观上补足了一圈的覆盖**——
       * 所以之前无论怎么调暗，整体还是有一层底光，看着"厚"。
       *
       * 静态层那层去掉之后，只剩当帧的 6 束在扫。任意时刻它们的
       * 覆盖是**不均匀**的，某些角度只有 1~2 束扫过 → **整体明显变薄**，
       * 露出了"光只是在扫、底下什么都没有"的空洞感。
       *
       * ── 所以：把那个"底"显式画出来 ────────────────────────────────
       *
       * 一圈 360° 的、很淡的静态光（**不随时间变**）。
       * 它不是装饰，是"影主身后本来就有暗红的光在渗着"这个底，
       * 6 束动态光是在这个底上面扫。
       *
       * ⚠️ 亮度必须**远低于**动的那 6 束（alpha 0.10 一带），
       * 否则光扇的扫动就看不出来了——底光只负责"不空"，不负责"看得见"。
       *
       * ⚠️ 也要**避开血条那一侧**（下方），和动光保持同一个偏向：
       * 用一段 240° 的弧（缺口朝正下方），而不是完整一圈。
       */
      {
        const R = 9.2;
        /*
         * 环形渐变：从环带中心往外渐隐（和内层同样的"没有硬边"做法，
         * 见 §十七——**画光不能用描边**）。
         */
        const mid = R;
        const band = 4.2;
        const g = ctx.createRadialGradient(0, -10.0, mid - band, 0, -10.0, mid + band);
        g.addColorStop(0, 'rgba(108,20,24,0)');
        g.addColorStop(0.32, 'rgba(108,20,24,0.05)');
        g.addColorStop(0.5, 'rgba(122,24,28,0.105)');
        g.addColorStop(0.68, 'rgba(108,20,24,0.05)');
        g.addColorStop(1, 'rgba(108,20,24,0)');
        ctx.save();
        ctx.shadowColor = 'rgba(108,20,24,0.10)';
        ctx.shadowBlur = 26 * k;
        ctx.beginPath();
        /* 正下方（π/2 附近）留缺口：血条在那边，底光不该压过去 */
        ctx.ellipse(0, -10.0, R, R * 1.06, 0, Math.PI * 0.62, Math.PI * 2 + Math.PI * 0.38);
        ctx.strokeStyle = g;
        ctx.lineWidth = band * 2;
        ctx.stroke();
        ctx.restore();
      }
  
      for (const b of beams) {
        /*
         * 扫动：sin 在 -1~1，所以角度在 base±span 之间**来回**。
         * 用 sin 而不是取模：取模转到 2π 会突然跳回 0，光会"闪一下"；
         * sin 到端点自然减速折返，看不出接缝。
         */
        const swing = Math.sin((t / b.period) * TAU + b.phase);
        const center = b.base + b.span * swing;
        /*
         * 亮度跟扫动**反相**：扫到中间（|swing| 小）最亮，
         * 甩到两端时略暗。这么配是因为两端是"背面"，读者不会盯着那里看。
         * 也让三束光的强弱此起彼伏，不整齐。
         */
        const alpha = b.alpha + b.bloom * (1 - Math.abs(swing));
  
        /*
         * ── 翕张（用户 2026-12-13：「再来一些缓慢的翕张」）──────────
         *
         * 扇形**张角**和**带宽**一起缓慢收放，像呼吸。
         *
         * ⚠️ 翕张周期必须和扫动周期**错开**（8.7 / 11.7 / 15.1 vs 19.1 / 13.3 / 23.9），
         * 否则会读成"光在涨缩着转"——那就变成机械的定时器了。
         * 两者频率不同，光的形状每一帧都是新的，这才是"活"。
         *
         * 幅度也不同（0.18 / 0.22 / 0.26），三束不整齐。
         */
        /*
         * ── 翕张已删除（2026-12-13 用户）────────────────────────────────
         *
         * 「算了这个翕张还是去掉吧，看上去效果不好，而且跳变因为这个东西导致还在。」
         *
         * 张角不再随呼吸变化 → 张角是常量 → **角度完全不可能跨边界跳变**，
         * 这是比修 bug 更彻底的处理：让问题不存在。
         */
  
        /*
         * ── 半径伸缩（保留）──────────────────────────────────────────
         * 只改**半径**，不改张角。光圈推远/收近，周期 18.7~41.5 秒。
         */
        const swell = Math.sin((t / b.swellPeriod) * TAU + b.phase * 2.3);
        const grow = 1 + b.swell * swell;
  
        drawBeam(b, center, alpha, grow);
      }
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


/* ═════════════════════ 帝系云的"侵蚀"配色（纯函数）═════════════════════ */

/**
 * 云的一次"活 → 被侵蚀 → 活回来"的周期（秒）。
 *
 * 作者 2026-12-14：「**金色云是仙帝"活着"时候的云色，黑色和红色是被黑暗侵蚀后的云色，
 * 两种颜色来回翻转**，不需要时时刻刻都同时在场，可以有同时在场的时刻，
 * 但不要随时都同时出现。」
 */
export const EMPEROR_CLOUD_PERIOD = 9.0;

/**
 * 某一刻的**侵蚀度**：0 = 纯金（活着），1 = 纯黑红（被吃掉）。
 *
 * 分段（`p` 是 0~1 的相位）：
 *
 *   0.00 ~ 0.35  **0**（纯金，停留得久——它是"帝"，大多数时候还是它）
 *   0.35 ~ 0.50  0 → 1（**翻转**，快）
 *   0.50 ~ 0.70  **1**（纯黑红，停留）
 *   0.70 ~ 1.00  1 → 0（**褪回去**，比翻转慢）
 *
 * 用 `smoothstep` 而不是线性：**两端停留、中间快**，
 * 读成"某个瞬间被黑暗吞了一下"，而不是匀速渐变。
 *
 * @param t   时间（秒）
 * @param off 这一团云的相位偏移（负 = 先变黑）
 */
export function emperorCloudErosion(t: number, off = 0): number {
  const phase = ((t / EMPEROR_CLOUD_PERIOD) % 1 + 1) % 1;
  const p = ((phase + off) % 1 + 1) % 1;
  const sm = (x: number): number => x * x * (3 - 2 * x);
  if (p < 0.35) return 0;
  if (p < 0.50) return sm((p - 0.35) / 0.15);
  if (p < 0.70) return 1;
  return 1 - sm((p - 0.70) / 0.30);
}

/**
 * **暗影特征（暗影条 / 身后光扇）这一刻该有多明显**：0 = 完全透明，1 = 全在。
 *
 * 作者 2026-12-14：「对身上的那些暗影条和背后的那些光效，加一个**透明度周期性变化**
 * 的动效，这个周期和云的颜色翻转周期**一样**，**金色出现时这些暗影特征就全部变透明消失，
 * 金色消失时就出现**。」
 *
 * ── 为什么是"反相"，而且不是简单取反 ────────────────────────────
 *
 * 直接 `1 - e` 会让暗影在**整个褪色期**都半透明地挂着（9 秒里有 6 秒），
 * 读起来是"一直有层雾"，不是"暗影来了一下又走了"。
 *
 * 所以给它一条**更硬的曲线**：`(1 - e)^1.7`
 *
 *   · e = 0（纯金）    → **0**（彻底消失，一点不剩）
 *   · e = 0.5          → 0.30（很淡，只是"有点黑气"）
 *   · e = 1（纯黑红）  → **1**（全在）
 *
 * 指数 1.7 的意思：**越靠近"金色"压得越狠**。
 * 这样云一回到金，暗影几乎立刻消失——**"金色出现时全部变透明"是干净的**。
 *
 * @param t   时间（秒）
 * @param off 相位偏移（和云用同一套，才能"云黑我也黑"）
 */
export function emperorShadowPresence(t: number, off = 0): number {
  const e = emperorCloudErosion(t, off);
  /*
   * ⚠️ **是 e的1.7次方，不是 (1-e)的1.7次方**（2026-12-14 被单测抓到）。
   *
   * e = 侵蚀度：0 = 纯金，1 = 纯黑红。
   * 暗影要"金色时消失、黑红时出现"，所以它**跟 e 同向**：
   *
   *   · e = 0（金）    → 0的1.7次方 = **0**（消失）
   *   · e = 1（黑红）  → 1的1.7次方 = **1**（全在）
   *
   * 我第一版写成 (1-e)的1.7次方，方向整个反了——**金色时暗影最浓**。
   * 如果没写这条断言，这个错误会一直画在屏幕上。
   */
  return Math.pow(e, 1.7);
}

/** 金（活着的颜色） */
const GOLD_RGB = [236, 190, 92] as const;
/** 被侵蚀后压到的黑 */
const DEVOUR_BLACK = [16, 10, 12] as const;
/** 黑里透出的红 */
const DEVOUR_RED = [138, 32, 28] as const;

/**
 * 侵蚀度 → RGB。
 *
 * ⚠️ **在 RGB 里插值，不要在 HSL 里插**：金的色相 42°、红的色相 354°，
 * 在色环上从 42 减到 354 会**绕一圈经过蓝绿**（中途变青），那是错的。
 *
 * 分两段：先"金压成黑"（e 0~0.55），再"黑里透出红"（e 0.55~1）。
 * 这样中间经过的是**暗**，而不是**脏**。
 */
export function emperorCloudRgb(e: number): [number, number, number] {
  const k = Math.max(0, Math.min(1, e));
  const mix = (x: number, y: number, u: number): number => Math.round(x + (y - x) * u);
  if (k < 0.55) {
    const u = k / 0.55;
    return [
      mix(GOLD_RGB[0], DEVOUR_BLACK[0], u),
      mix(GOLD_RGB[1], DEVOUR_BLACK[1], u),
      mix(GOLD_RGB[2], DEVOUR_BLACK[2], u),
    ];
  }
  const u = (k - 0.55) / 0.45;
  return [
    mix(DEVOUR_BLACK[0], DEVOUR_RED[0], u),
    mix(DEVOUR_BLACK[1], DEVOUR_RED[1], u),
    mix(DEVOUR_BLACK[2], DEVOUR_RED[2], u),
  ];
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
     * ══════════════════════════════════════════════════════════════
     *  **金 ↔ 黑红 来回翻转的云**（2026-12-14 第六版）
     *
     *  作者：「9 级修士的云是**动态**的，我的意思也是让仙帝的云是动态的。
     *         **金色云是仙帝"活着"时候的云色，黑色和红色是被黑暗侵蚀后的云色，
     *         两种颜色来回翻转**，不需要时时刻刻都同时在场，
     *         可以有同时在场的时刻，但**不要随时都同时出现**。」
     *
     * ── 这一句给了云一个"剧情"────────────────────────────────────
     *
     * 上一版我把黑红金当成"三个色同时撒在一片云里"——**只是配色**。
     * 作者说的是**两个状态在打架**：
     *
     *   金   = 它还活着的时候（帝的颜色）
     *   黑红 = 被黑暗侵蚀之后（现在的样子）
     *
     * **云在两种状态之间翻转，就是在演"这个帝还在不在"这件事。**
     *
     * ── 所以不是"三个色位"，是**一个会变的插值** ──────────────────
     *
     *   相位 p = (t / period) mod 1
     *   p = 0 / 1  → **纯金**（活着的时刻）
     *   p ≈ 0.5    → **纯黑红**（被吃掉的时刻）
     *   中间       → 两色**交叉淡入淡出**（"同时在场的时刻"就发生在这里）
     *
     * 用 `smoothstep` 而不是线性：**在两端停留得久一点**，
     * 中间翻转得快——这样读成"某个瞬间被黑暗吞了一下"，而不是匀速渐变。
     *
     * ⚠️ **六团不同相**（`i * 0.18`）：整片云不会同时变，
     * 而是"从左边开始黑、一路蔓延到右边"——**侵蚀是有方向的。**
     */

    /*
     * 侵蚀度用模块级的 `emperorCloudErosion`（纯函数，有单测钉着）。
     * 配色用 `emperorCloudRgb`。
     */
    const cloudFill = (e: number, light: number, a: number): string => {
      const [r, g, b] = emperorCloudRgb(e);
      const lift = (v: number): number => Math.max(0, Math.min(255, Math.round(v * light)));
      return `rgba(${lift(r)},${lift(g)},${lift(b)},${a.toFixed(3)})`;
    };
    const erosionOf = (off: number): number => emperorCloudErosion(t, off);

    /*
     * ⚠️ **比 9 级修士的云大一圈**（2026-12-14 作者：「仙帝云的大小和 9 级修士
     * 也不一样，**至少要比 9 级修士的大一些**」）。
     *
     * 修士主团是 **13.0 × 4.4**；这里给 **15.5 × 5.4**（大 19%），
     * 外圈两团从 6.0 提到 **7.4**。它是"黑暗的源头"，云也该更大。
     */
    const cloud: Array<[number, number, number, number, number, number]> = [
      [0.0, 0.9, 15.5, 5.4, 0.30, 0.00],
      [-9.0, 0.5, 7.4, 3.2, 0.26, -0.14],
      [9.2, 0.6, 7.2, 3.1, 0.26, 0.14],
      [-1.6, -0.2, 9.0, 3.2, 0.30, -0.07],
      [4.6, 2.0, 5.6, 2.4, 0.26, 0.21],
      [-5.2, 2.2, 5.4, 2.3, 0.26, -0.21],
    ];
    cloud.forEach(([cx, cy, rx, ry, a, off]) => {
      const e = erosionOf(off);
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = cloudFill(e, 1.0, a);
      ctx.fill();
    });

    /*
     * **实色云**（比主云小一圈，落在内部）——"云里有颜色"。
     * 同样跟着侵蚀度走，但**慢半拍**（`off + 0.05`）——
     * 大面积的云先变，内部小团后变，读成"从里往外渗"。
     */
    const inner: Array<[number, number, number, number, number]> = [
      [0.0, 1.4, 10.4, 3.6, 0.42],
      [-7.0, 0.3, 4.8, 2.2, 0.4],
      [7.4, 0.4, 4.6, 2.1, 0.4],
    ];
    inner.forEach(([cx, cy, rx, ry, a], i) => {
      const e = erosionOf(i * 0.2 - 0.05);
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fillStyle = cloudFill(e, 1.12, a);
      ctx.fill();
    });

    /*
     * **亮芯**（两团）——"不脏"的关键（照 9 级修士的白芯）。
     *
     * ⚠️ 亮芯**永远是亮的**（侵蚀度只到 0.75），因为"芯"是它还没被吃掉的部分。
     * 这样即使整片云黑下去了，脚底仍有一点光——**"还活着"的余烬**。
     */
    const core1 = 0.35 + Math.sin(t * 1.7) * 0.12;
    ctx.beginPath();
    ctx.ellipse(1.8, 1.3, 6.0, 2.3, 0.12, 0, Math.PI * 2);
    ctx.fillStyle = cloudFill(Math.min(0.75, erosionOf(0.1) * core1 + 0.1), 1.28, 0.34);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-4.0, 0.4, 4.0, 1.7, -0.1, 0, Math.PI * 2);
    ctx.fillStyle = cloudFill(Math.min(0.7, erosionOf(-0.1) * core1 + 0.08), 1.36, 0.28);
    ctx.fill();

    /*
     * **往上翻的薄雾**（左右各一）—— 给"托着"的方向感。
     * 相位差得最远（±0.28），所以它们总是和主体反着来：
     * 主体黑的时候雾气是金的，**读成"黑雾里还有金色的气在飘"**。
     */
    ctx.beginPath();
    ctx.ellipse(-8.2, -2.3, 3.0, 4.2, -0.28, 0, Math.PI * 2);
    ctx.fillStyle = cloudFill(erosionOf(-0.30), 1.05, 0.2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(8.4, -2.1, 2.8, 4.0, 0.26, 0, Math.PI * 2);
    ctx.fillStyle = cloudFill(erosionOf(0.30), 1.08, 0.2);
    ctx.fill();

  } else {
    ctx.beginPath();
    ctx.ellipse(0.5, 0.6, 5.6, 2.2, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(30,6,10,0.44)';
    ctx.fill();
  }

  /*
   * ═══ **身后光扇**（照影主/不详复制过来）═══
   *
   * 作者：「把不详身后的光效以及影主身后的光效直接复制过来。」
   * 画在人**之前**，所以人在光里。
   */
  /*
   * ⚠️ **光效的显隐用 `globalAlpha` 包一层**，不改 `paintShadowBeams` 内部：
   * 那个函数是**原样抄来的**（`shadows.ts`），里面的明度秩序、扇角、相位
   * 都已经调好了十几版，**不要再往里加参数**。
   *
   * 用 `globalAlpha` 一次性乘到它画的所有东西上（含 shadowBlur 的光晕），
   * 是唯一"不动它"的做法。
   */
  const shadowPresence = emperorShadowPresence(t);
  ctx.save();
  ctx.globalAlpha *= shadowPresence;
  paintShadowBeams(ctx, t, 0.72);
  ctx.restore();

  /* ═══ 修士的道袍（**原样抄的**）═══
   *
   * 作者 2026-12-14：「仙帝也太暗了，看不出服装细节，**不如直接换成金色服装**，
   * 虽然很突兀，但是正好和身上的**各种黑暗力量形成反差**。」
   *
   * 这条很关键：**金色 = "帝"，而它身上缠的全是黑暗**
   * （暗影条、黑红云、身后的血红光扇）。
   * 一个穿着帝袍的东西正在被黑暗从里往外吃掉——**反差的来源就是这个。**
   */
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
  drawLegs(ctx, shade('#b08a2a', -0.42), shade('#b08a2a', -0.14), EDGE);
  drawRobedBody(ctx, '#b08a2a', EDGE, { air: false, ghost: false, top: BODY.chest, lean: 0.6 });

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
    /*
     * ⚠️ **再淡一档**（2026-12-14）。上一版 0.9/0.84 仍然读成"头是黑的"。
     * 现在 0.8/0.72 —— 脸看不清，但**能看出那里有个头**。
     *
     * 而且暗影外面留一点**金色边缘**（下面补），让头"从金里长出来"。
     */
    g.addColorStop(0, 'rgba(12,5,12,0.8)');
    g.addColorStop(0.5, 'rgba(24,8,16,0.72)');
    g.addColorStop(1, 'rgba(40,14,24,0)');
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
  drawCrown(ctx, 0.1 + 0.6, BODY.headY, '#b08a2a', EDGE, 1);

  /* ═══ 金色符文 ═══ */
  paintRunes(ctx, IMPERIAL_RUNE_SEEDS, t, 'gold');

  /*
   * ═══ **缠在身上的暗影条**（作者：「仙帝身上也复用一些暗影条体现暗影纠缠」）═══
   *
   * 五条，从脚下往上绕——**它正在被暗影从下往上吃掉**。
   * 画在最后（金色符文之后），所以压在袍子上面。
   *
   * > 金色袍 + 暗影条 = 这个单位的全部内容：
   * > **一个"帝"，正在被黑暗从里面长出来。**
   */
  /*
   * ⚠️ **只留 3 条，而且要绕在"外圈"**（2026-12-14 第二版）。
   *
   * 5 条、且大量穿胸而过 → **金袍被盖住了大半**，
   * 反差的"金"没了，只剩一团紫。
   *
   * 现在：3 条，走位**贴着轮廓外沿**（不穿胸口、不盖腰带），
   * alpha 0.5（比之前 0.62 淡一点）。
   *
   * > **"缠"不等于"盖"。** 要读成缠，必须能看到被缠的东西。
   */
  /*
   * ⚠️ **3 条 → 2 条，并且全部走"腰以下 + 腰以上"两条外沿**
   * （2026-12-14 作者：「感觉在仙帝面前**罩了一团暗影雾气**」）。
   *
   * 上一版 3 条，其中一条横穿胸口和头部区域——
   * 视觉上就是"脸上蒙了一层雾"，把刚提亮的金袍和脸全糊了。
   *
   * 现在：
   *   · **只留 2 条**
   *   · **都绕在躯干外沿**（一条腰下、一条腰上），**不经过脸**
   *   · alpha 0.5 → **0.42**（更淡）
   *   · 线宽 1.25 → **1.1**
   *
   * > **暗影是"缠"，不是"罩"。** 一旦它盖住了脸和胸，就变成雾了。
   */
  const emperorStrands: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
    [[-7.4, -2.2], [-7.8, -7.0], [-1.6, -9.6], [6.0, -7.4]],
    [[7.6, -12.0], [5.4, -16.0], [-3.4, -17.0], [-7.2, -13.0]],
  ];
  for (const [i, st] of emperorStrands.entries()) {
    paintShadowStrand(ctx, st, 1.1, 0.42 * shadowPresence, t, (i + 1) * 2.3, 0);
  }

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
  /*
   * ⚠️ **红尘仙直接复用现有的黑云**（2026-12-14 作者：「直接复用现有的黑云就行了，
   * 不用单独画」）。
   *
   * 我上两版给它单独画了一套"慢版流动红云"，是多余的——
   * 公用云（`paintVoidCloud`）本来就是"人形飞行单位"的标准，直接调就行。
   */
  if (opts.airborne) {
    ctx.beginPath();
    ctx.ellipse(0.4, 10.4, 4.0, 1.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(26,10,22,0.2)';
    ctx.fill();
    paintVoidCloud(ctx);
  } else {
    ctx.beginPath();
    ctx.ellipse(0.5, 0.5, 4.6, 1.8, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(30,10,14,0.36)';
    ctx.fill();
  }

  /* 道袍（**原样抄的**），比仙帝多一点红——它还没老透 */
  drawLegs(ctx, shade('#6e2428', -0.34), shade('#6e2428', -0.12), EDGE);
  drawRobedBody(ctx, '#6e2428', EDGE, { air: false, ghost: false, top: BODY.chest, lean: 0.6 });

  /* 脸（**有脸** —— 和仙帝的唯一差别） */
  drawHead(ctx, 0.1 + 0.6, BODY.headY, '#a89286', '#86706a', EDGE);

  /* 眼里一点金（它读过碑——知识留在了眼睛里） */
  ctx.fillStyle = 'rgba(220,178,86,0.8)';
  ctx.fillRect(0.1 + 0.6 + 0.62, BODY.headY + 0.12, 0.26, 0.3);

  /* 头发 + 束髻（`drawCrown` 的 1 级） */
  drawCrown(ctx, 0.1 + 0.6, BODY.headY, '#6e2428', EDGE, 1);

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
