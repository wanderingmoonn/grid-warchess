/**
 * 黑暗动乱扩展 · 仆从三件（傀儡师 / 勾魂使 / 血医）。
 *
 * ── 设定（`dark-turmoil-packs.ts` §十）────────────────────────────
 *
 *   「三只各有各的活，共同点是**听指挥 + 不往人堆里扎**：
 *     敌方成群的时候往后站；但只要有人摸到仙帝（或裔系）旁边，这一条立刻作废。」
 *
 * ── ⚠️ 它们从哪来：**眷属转化而来**（作者 2026-12-14 定）──────────
 *
 *   作者：「这几个都是人，是**眷属最低阶的单位在场上一段时间后转化而来**，
 *         所以完全可以**在眷属的基础上画**，把那些暗影条和手上的剑**去掉**，
 *         拿上自己职业的特征工具。」
 *
 * 代码也印证了这条（`kindred-convert`「归附」）：
 *
 *   > 眷属在场上待够了，就**变成一名仆从**。
 *   > 待多久看"家里有多少仆从"：**仆从越多，越慢**（2 + 仆从数）。
 *   > 变谁看"哪种最少"，所以它会自动补齐短板。
 *
 * **所以三件共用 `paintRobedFigure`（同一副身体、同一件袍），
 * 只换「手上的工具」——`weapon: 'none'` 时右臂垂着，工具由这里叠上去。**
 *
 * ── 三只的分工（代码注释原话）────────────────────────────────────
 *
 *   · 傀儡师　每 3 回合造一个傀儡 —— 它是个**兵工厂**
 *   · 勾魂使　6 格内没动的单位被拽向暗影深处 —— 它是个**控场者**
 *   · 血医　　3 格内不分敌我治疗 —— 它是个**奶妈**（但这个奶会害死人）
 *
 * ── 会飞的人形要黑云（作者 2026-12-14）──────────────────────────
 *
 *   「会飞的人形**一般情况下都要黑云**。」
 *   → 勾魂使 `flight: true`，**挂 `paintVoidCloud`**。
 *   （诡异是唯一的例外：它不是"飞"，是"悬在那儿"，所以连投影都没有。）
 */
import type { AngledUnitPaintOpts } from '../angled-units.ts';
import { EDGE } from './palette.ts';
import { paintVoidCloud } from './cloud.ts';
import { BODY, paintRobedFigure } from './kindred.ts';

/* ───────────────────────────── 工具 ───────────────────────────── */

function poly(
  ctx: CanvasRenderingContext2D,
  pts: ReadonlyArray<readonly [number, number]>,
  fill?: string,
  stroke?: string,
  lw = 0.5,
): void {
  ctx.beginPath();
  ctx.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i]![0], pts[i]![1]);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw; ctx.stroke(); }
}

function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff].map((v) => {
    const x = amt >= 0 ? v + (255 - v) * amt : v * (1 + amt);
    return Math.max(0, Math.min(255, Math.round(x)));
  });
  return `#${ch.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}

/* ────────────────────────── 共用的外框 ────────────────────────── */

/**
 * 三件共用的外壳：影子 / 黑云 + **在眷属基础上画的身体**（不持剑）。
 *
 * 袍色统一用**暗褐**——这是"被收服"的标志：
 *
 *   · 眷属是灰蓝（`#4c5260`），**还没被改造**
 *   · 仆从是**暗褐**（`#4a3c33`），像从土里/灰里捡出来的
 *
 * @param cloud 要不要黑云（勾魂使会飞，要；另外两件不要）
 * @param tool  画工具的钩子（在身体之后调用，所以工具压在最上层）
 */
function paintServant(
  ctx: CanvasRenderingContext2D,
  opts: AngledUnitPaintOpts,
  cloud: boolean,
  tool: (ctx: CanvasRenderingContext2D) => void,
  /** 袍色（默认暗褐；血医用**偏红的暗褐**，因为它的衣服被血浸过） */
  robe = '#4a3c33',
): void {
  const ROBE = robe;
  /* 手的位置（`paintRobedFigure` 里 `weapon: 'none'` 时右手在袖口下沿） */
  const handX = 4.9;
  const handY = BODY.waist + 0.4;

  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  if (opts.dim) ctx.globalAlpha = 0.72;
  ctx.scale(opts.facing, 1);

  /* ═══ 影子 / 黑云 ═══ */
  if (opts.airborne && cloud) {
    ctx.beginPath();
    ctx.ellipse(0.4, 10.4, 4.0, 1.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(26,10,22,0.2)';
    ctx.fill();
    paintVoidCloud(ctx);
  } else {
    ctx.beginPath();
    ctx.ellipse(0.5, 0.5, 5.2, 1.9, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(30,18,22,0.36)';
    ctx.fill();
  }

  /*
   * ═══ **身体：直接复用眷属那套**（`paintRobedFigure`）═══
   *
   * `weapon: 'none'` → 右手垂着（不画剑），工具由 `tool()` 叠上去。
   */
  paintRobedFigure(ctx, ROBE, 'bare', 0, opts.time ?? 0, false, 'none');

  /*
   * ═══ **仆从的标志：颈上一道环**（作者 2026-12-14 的方向）═══
   *
   * 三件都有、另外五组都没有——这是"被收服"的证据。
   *
   * 画法：**脖子上一个暗环 + 一点垂下来的链**。
   * 不能画成项圈（那太"现代"），要画成**一道铁环 + 一小段断链**，
   * 读成"它是被拴住的"。
   */
  {
    const hx = 0.1 + 0.6;      /* 和 heads 的 lean 一致 */
    const ny = BODY.headY + 2.0;
    ctx.beginPath();
    ctx.ellipse(hx, ny, 1.05, 0.42, 0, 0, Math.PI * 2);
    ctx.strokeStyle = '#2a2320';
    ctx.lineWidth = 0.62;
    ctx.stroke();
    /* 环上一点锈色 */
    ctx.beginPath();
    ctx.ellipse(hx, ny, 1.05, 0.42, 0, Math.PI * 0.15, Math.PI * 0.75);
    ctx.strokeStyle = '#8a5a3a';
    ctx.lineWidth = 0.34;
    ctx.stroke();
    /* 一小段断链（垂在左后） */
    for (let i = 0; i < 2; i += 1) {
      ctx.beginPath();
      ctx.ellipse(hx - 1.0, ny + 0.7 + i * 0.75, 0.24, 0.34, 0.3, 0, Math.PI * 2);
      ctx.strokeStyle = '#2a2320';
      ctx.lineWidth = 0.3;
      ctx.stroke();
    }
  }

  /* ═══ 工具（画在最上层）═══ */
  tool(ctx);

  ctx.restore();

  /* 手的位置留给各件参考（避免每件重算） */
  void handX;
  void handY;
}

/* ═════════════════════════════ 傀儡师 ═════════════════════════════ */

/**
 * 傀儡师：**兵工厂**（100 血 / 甲 8 / 移 2 / 射程 2）。
 *
 *   「傀儡制造」：每 3 个自己的回合造一个傀儡（青铜卫 → 暗影卫 → 号卫）。
 *
 * ── 特征工具：**一把钳 + 一卷线** ────────────────────────────────
 *
 * 造傀儡就是"拼"和"绑"，所以工具是**钳子（夹零件）**和**线（固定）**。
 *
 * > 不画锤子。锤子是"砸"，而这个人是"**拼**"——
 * > 一格里读不出工具的具体形状，但**"手上有两根伸出去的东西"**能读出来。
 */
export function paintPuppetMaster(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  paintServant(ctx, opts, false, (c) => {
    /*
     * ═══ **扳手**（2026-12-14 作者改的口径）═══
     *
     *   「傀儡师腰上一卷线完全看不出来，**张开的钳也看不出来，只能看到 2 个棍子**，
     *    不如画成**扳手**，虽然扳手有些和中式不相干，但是就一种也没关系。」
     *
     * ── 为什么"张开的钳"读不出来 ────────────────────────────────────
     *
     * 钳是**两条分开的线**。在一格里，两条线就是"两根棍子"——
     * **没有闭合的形状，就没有"这是一个工具"的读法**。
     *
     * ── 扳手的优势：**一个闭合的环** ───────────────────────────────
     *
     * 扳手头上那个 C 形/环形开口，是**一个封闭的轮廓**。
     * 人眼对"闭合形状"的识别远强于"两条线"——
     * 就算只有 20 像素，那个环也读得出来。
     *
     * > **工具的辨识不靠"像什么"，靠"有没有闭合的形"。**
     */
    /*
     * ═══ **扳手：必须"有长度 + 头上有缺口"**（2026-12-14 第二版）═══
     *
     *   「这个扳手**没有长度**，根本看不出来是扳手，也看不到扳手头那个
     *     **可以拧螺母的东西**，只看到一团。」
     *
     * ── 上一版的两个错 ──────────────────────────────────────────────
     *
     *   ① **柄太短**（1.7），头又大（半径 1.45）→ 头和柄连成一团
     *   ② **缺口被头盖住了**：我用袍色咬掉一角，但那一角**太小太靠里**，
     *      加上环本身只有 0.7 厚，"缺口"读不出来
     *
     * ── 扳手该有的两个特征（缺一不成）────────────────────────────────
     *
     *   ① **一根长柄**（长度至少是头的两倍）—— 这是"扳手"不是"饼"
     *   ② **头上一个明显的 C 形开口**—— 这是"能拧螺母"
     *
     * > 我把"环"当成了扳手的核心，其实**扳手的核心是"长柄 + 开口"**。
     * > 环只是开口的副产品：**开口够大，环就自然成了 C 形。**
     */
    const gx = 4.6, gy = BODY.waist - 0.2;
    const ang = 0.62;              /* 柄的方向（右下） */
    const ux = Math.cos(ang), uy = Math.sin(ang);
    const nx = -uy, ny = ux;
    const L = 4.6;                 /* **柄长 4.6**（头上半径才 1.15） */
    const w = 0.52;                /* 柄宽 */

    /* ── ① 长柄（一条两端齐的粗棍，有明确的"长度"）── */
    poly(c, [
      [gx + nx * w, gy + ny * w],
      [gx + ux * L + nx * w * 0.9, gy + uy * L + ny * w * 0.9],
      [gx + ux * L - nx * w * 0.9, gy + uy * L - ny * w * 0.9],
      [gx - nx * w, gy - ny * w],
    ], '#5a5048', EDGE, 0.4);
    /* 柄上的一道受光 */
    poly(c, [
      [gx + nx * w * 0.6, gy + ny * w * 0.6],
      [gx + ux * L + nx * w * 0.5, gy + uy * L + ny * w * 0.5],
      [gx + ux * L, gy + uy * L],
      [gx, gy],
    ], 'rgba(150,138,120,0.5)');

    /*
     * ── ② 扳手头（在柄的末端，**开口朝外**）──
     *
     * 画法改了：**不是"圆里挖洞"，而是画两个"爪"**——
     * 两个爪之间的缝就是开口，一眼就看得出。
     */
    const hx = gx + ux * L, hy = gy + uy * L;
    const hr = 1.15;
    /* 上爪（沿柄方向往外，再横过去） */
    poly(c, [
      [hx + nx * 0.34, hy + ny * 0.34],
      [hx + ux * 1.15 + nx * hr, hy + uy * 1.15 + ny * hr],
      [hx + ux * 1.85 + nx * hr * 0.85, hy + uy * 1.85 + ny * hr * 0.85],
      [hx + ux * 1.85 + nx * hr * 0.15, hy + uy * 1.85 + ny * hr * 0.15],
      [hx + ux * 1.1 + nx * 0.2, hy + uy * 1.1 + ny * 0.2],
    ], '#6a6058', EDGE, 0.42);
    /* 下爪 */
    poly(c, [
      [hx - nx * 0.34, hy - ny * 0.34],
      [hx + ux * 1.15 - nx * hr, hy + uy * 1.15 - ny * hr],
      [hx + ux * 1.85 - nx * hr * 0.85, hy + uy * 1.85 - ny * hr * 0.85],
      [hx + ux * 1.85 - nx * hr * 0.15, hy + uy * 1.85 - ny * hr * 0.15],
      [hx + ux * 1.1 - nx * 0.2, hy + uy * 1.1 - ny * 0.2],
    ], '#4a423a', EDGE, 0.42);
    /* 头背后的那一块（把两个爪连起来，让它是一整个头） */
    poly(c, [
      [hx + nx * 0.36, hy + ny * 0.36],
      [hx + ux * 1.05 + nx * 1.0, hy + uy * 1.05 + ny * 1.0],
      [hx + ux * 1.05 - nx * 1.0, hy + uy * 1.05 - ny * 1.0],
      [hx - nx * 0.36, hy - ny * 0.36],
    ], '#5a5048', EDGE, 0.42);

  });
}

/* ═════════════════════════════ 勾魂使 ═════════════════════════════ */

/**
 * 勾魂使：**控场者**（80 血 / 甲 8 / **flight: true** / 射程 3）。
 *
 *   「勾魂」：6 格内任何单位在自己回合末若还没移动过，会被**拉向暗影最深处**。
 *   **不分敌我**——你站在它附近，自己的兵也会被拖走。
 *
 * ── 特征工具：**一把钩索**（长柄 + 弯钩 + 一截绳）──────────────────
 *
 * 它的动作是"**拉**"，不是"打"。所以工具必须是**能勾住东西往回拽**的：
 *
 *   一根细长的柄，末端一个**大弯钩**，钩上连着绳。
 *
 * > **钩子是这组里唯一"往回弯"的形状。**
 * > 别的单位所有武器都朝外（剑、号角、爪），只有它**往回勾**——
 * > 在一格里，"有个东西往回弯"是最容易读出来的特征。
 */
export function paintSoulHooker(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  paintServant(ctx, opts, true, (c) => {
    /*
     * ═══ **钩索：更长 + 身侧飘着几把钩**（2026-12-14 作者）═══
     *
     *   「勾魂使的钩索再长一些，**身侧再飘一些钩**。」
     *
     * ── 为什么要更长 ────────────────────────────────────────────────
     *
     * 它的「勾魂」半径是 **6 格**（全包最大的控制范围）。
     * 钩子短就等于"只能拉身边的人"，**和 6 格对不上**。
     * 钩索伸到一格之外，才像"能勾到远处"。
     *
     * ── 为什么身侧要飘钩 ────────────────────────────────────────────
     *
     * 一只手一把钩，读成"一个拿钩子的人"。
     * **身侧再飘几把（没有手握着、悬在空中）**，
     * 就读成"**钩索不止一把，是它召来的**"——这是"勾魂使"该有的样子。
     */
    const gx = 4.4, gy = BODY.waist + 0.4;

    /* ── 主钩索：**更长的柄** ── */
    c.beginPath();
    c.moveTo(gx, gy);
    c.lineTo(gx + 2.9, gy + 6.6);
    c.strokeStyle = '#3a3330';
    c.lineWidth = 0.66;
    c.lineCap = 'round';
    c.stroke();
    c.beginPath();
    c.moveTo(gx, gy);
    c.lineTo(gx + 2.9, gy + 6.6);
    c.strokeStyle = '#6a6058';
    c.lineWidth = 0.32;
    c.stroke();

    /* 末端的大弯钩（**往上弯回来** = 它是"勾"不是"刺"） */
    c.beginPath();
    c.moveTo(gx + 2.9, gy + 6.6);
    c.bezierCurveTo(gx + 4.3, gy + 5.6, gx + 4.8, gy + 3.4, gx + 3.4, gy + 2.5);
    c.strokeStyle = '#4a423a';
    c.lineWidth = 0.78;
    c.stroke();
    /* 钩尖（收细，朝内） */
    c.beginPath();
    c.moveTo(gx + 3.4, gy + 2.5);
    c.lineTo(gx + 2.5, gy + 2.9);
    c.strokeStyle = '#7a7068';
    c.lineWidth = 0.44;
    c.stroke();

    /* 绳：从钩子往身后拖一段 */
    c.beginPath();
    c.moveTo(gx + 3.1, gy + 6.4);
    c.quadraticCurveTo(gx - 1.6, gy + 4.6, gx - 4.6, gy + 1.0);
    c.strokeStyle = '#8a7a62';
    c.lineWidth = 0.3;
    c.stroke();
    c.beginPath();
    c.arc(gx - 2.2, gy + 3.6, 0.3, 0, Math.PI * 2);
    c.fillStyle = '#6a5a48';
    c.fill();

    /*
     * ═══ **身侧飘着的钩**（三把，大小不一、角度不同）═══
     *
     * 它们**没有柄、没有手握着**——只是几个弯钩悬着。
     * 这是"它的钩不止一把"的唯一暗示。
     *
     * 位置绕开身体（左后、左前、右下），这样读成"围着它转"。
     */
    /*
     * ⚠️ **飘钩要和主钩方向差得远、离得远、数量多**（2026-12-14 第三版）。
     *
     * 作者：「飘钩有些和手上的钩子**方向相同，视觉上感觉是画错了**而不是 2 个钩子，
     * 放得**离身体更远**一些，**数量更多**一些，**方向更多**一些。」
     *
     * 三个改动：
     *   ① 距离：从 ±4~6 拉到 **±6~11**（明显在身体轮廓之外）
     *   ② 数量：3 把 → **6 把**
     *   ③ 方向：**每把差 50° 以上**（主钩是 0.62 弧度，飘钩从 -2.0 到 +2.2 铺开）
     *
     * > 判断"两个东西是不是同一个"靠方向：**方向太接近 = 疑心画错了**；
     * > 方向明显不同 = "这是另外几把"。
     */
    for (const [bx, by, sc, rot] of [
      [-7.4, BODY.chest + 5.4, 0.9, -2.0],
      [-8.6, BODY.chest - 1.6, 0.7, -1.1],
      [-5.4, BODY.chest - 4.4, 0.78, 0.15],
      [7.6, BODY.chest - 2.2, 0.82, 2.2],
      [9.4, BODY.chest + 7.2, 0.68, 1.15],
      [3.4, BODY.chest - 5.2, 0.62, -0.55],
    ] as const) {
      c.save();
      c.translate(bx, by);
      c.rotate(rot);
      c.scale(sc, sc);
      /* 一个 C 形的弯钩（和主钩同一个形状逻辑） */
      c.beginPath();
      c.moveTo(0, 1.8);
      c.bezierCurveTo(1.6, 1.2, 1.9, -0.9, 0.6, -1.5);
      c.strokeStyle = '#5a5048';
      c.lineWidth = 0.72;
      c.lineCap = 'round';
      c.stroke();
      c.beginPath();
      c.moveTo(0.6, -1.5);
      c.lineTo(-0.1, -1.0);
      c.strokeStyle = '#8a8078';
      c.lineWidth = 0.4;
      c.stroke();
      c.restore();
    }
  });
}

/* ═════════════════════════════ 血医 ═════════════════════════════ */

/**
 * 血医：**奶妈，但这个奶会害死人**（90 血 / 甲 6 / **攻 10**）。
 *
 *   「增生光环」：3 格内**不分敌我**治疗"已失去血量的一半"（最多 12），
 *   并在被治疗者身上积累等量「**影蚀之血**」——
 *   积过最大生命的**三成**，人就没了，**化成血肉 + 暗影**。
 *
 * ── 特征工具：**一个装血的容器 + 一只手在往外倒** ──────────────────
 *
 * 代码注释：
 *
 *   > 代价是**用受污染的血在治**：治多少，就在那人身上积多少「影蚀之血」。
 *   > 挨打会把这份污染冲淡，所以"**先打一顿再治**"是能救人的。
 *
 * **这不只是数值机制，这是它的形象**：
 * 一个"治疗者"，但**治得越多越接近死**。
 *
 * 所以：
 *   · 容器里的东西**不是药，是血**（暗褐，接近干血）
 *   · 它的手**在往外倒/在摸**（不是在"赐福"）
 *   · **不要十字、不要药箱、不要白袍**——那是"干净的医疗"
 *
 * > 一格里读不出"干血"的质感，所以靠**位置**区分：
 * > 血系的血在**外面**（喷出去的成团）；血医的血在**容器里、布上**。
 */
export function paintBloodMedic(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  /*
   * 袍色：**偏红的暗褐**（不是纯暗褐）。
   *
   * 作者 2026-12-14：「血医的衣服颜色**也多一些红色**，不然现在还是缺乏区分度。」
   *
   * 它的衣服是**被血浸过又干了的**——所以整件袍子应该是"褐里透红"，
   * 而不是"褐 + 几块红斑"。这样它在三个仆从里第一个就能认出来。
   */
  paintServant(ctx, opts, false, (c) => {
    /*
     * ⚠️ 同上：第一版罐子太小、被袖子盖住，**只看到一个暗块**。
     * 现在加大一倍、移到身前右下（一部分在轮廓之外）。
     */
    const gx = 4.8, gy = BODY.waist - 1.0;

    /*
     * 容器：一个**破的陶罐**（不是瓶——瓶太精致，罐是"捡来的"）。
     * 罐口朝上，里面是暗褐的血。
     */
    poly(c, [
      [gx - 0.9, gy + 0.2], [gx + 1.5, gy + 0.2],
      [gx + 1.85, gy + 3.6], [gx + 1.3, gy + 4.6],
      [gx - 0.6, gy + 4.6], [gx - 1.15, gy + 3.4],
    ], '#4e3a34', EDGE, 0.45);
    /* 罐口的血（暗褐，不是亮红——这是干血/脏血） */
    /*
     * 罐口：**更红了**（2026-12-14 作者：「罐子口还是再红一些吧，
     * **和血系怪物的红接近一些也没关系**，因为血医"治死"的人本身就会变成血肉」）。
     *
     * 所以这里直接用血系的亮红一档（`#a82a1e`），不再刻意压成干褐。
     * **"治死的人会变成血肉"——它和血系是同一条链上的东西。**
     */
    poly(c, [
      [gx - 0.8, gy + 0.3], [gx + 1.4, gy + 0.3],
      [gx + 1.35, gy + 1.3], [gx - 0.75, gy + 1.3],
    ], '#a82a1e');
    /* 罐口液面的一道更亮的红（有反光，像真的液体） */
    poly(c, [
      [gx - 0.5, gy + 0.45], [gx + 0.6, gy + 0.45],
      [gx + 0.5, gy + 0.78], [gx - 0.45, gy + 0.78],
    ], '#cf4230');
    /* 罐身上的一道裂纹（它是破的） */
    c.beginPath();
    c.moveTo(gx + 0.4, gy + 1.7);
    c.lineTo(gx + 0.1, gy + 3.0);
    c.lineTo(gx + 0.7, gy + 4.2);
    c.strokeStyle = '#2a231e';
    c.lineWidth = 0.34;
    c.stroke();

    /*
     * 血迹：从罐口**沿罐身流下来**的一条。
     *
     * 这一条是"脏"最直接的证据——**它盛的东西在往外渗**。
     */
    c.beginPath();
    c.moveTo(gx + 1.0, gy + 1.2);
    c.quadraticCurveTo(gx + 1.25, gy + 2.6, gx + 0.9, gy + 3.9);
    c.strokeStyle = 'rgba(178,52,40,0.92)';
    c.lineWidth = 0.44;
    c.stroke();

    /*
     * 空着的那只手：**向前摊开**（在"给"，但不是赐福——是在抹）。
     *
     * 位置在另一侧（左手方向），一小块摊开的手掌。
     */
    poly(c, [
      [-4.3, BODY.waist + 1.0], [-3.4, BODY.waist + 0.6],
      [-2.5, BODY.waist + 1.4], [-3.2, BODY.waist + 2.1],
    ], '#b9a294', EDGE, 0.4);
    /* 掌心上一点血 */
    c.beginPath();
    c.arc(-3.3, BODY.waist + 1.35, 0.42, 0, Math.PI * 2);
    c.fillStyle = 'rgba(122,46,36,0.8)';
    c.fill();

    /* 袍子下半的几块暗渍（渗进布里的干血） */
    /* 袍上的血迹：**多几块、更红**（作者：「衣服颜色也多一些红色」） */
    for (const [sx, sy, sr, sa] of [
      [-1.9, BODY.chest + 1.6, 0.72, 0.42],
      [1.3, BODY.chest + 2.6, 0.6, 0.36],
      [-2.0, BODY.hemTop - 0.2, 0.92, 0.46],
      [0.7, BODY.hemBot + 0.5, 0.72, 0.4],
      [-0.7, BODY.hemBot + 1.3, 0.58, 0.34],
      [1.9, BODY.hemTop + 0.4, 0.5, 0.3],
    ] as const) {
      c.beginPath();
      c.ellipse(sx, sy, sr, sr * 0.78, 0.3, 0, Math.PI * 2);
      c.fillStyle = `rgba(168,48,36,${sa})`;
      c.fill();
    }
    /* 前襟一条从上往下的血道（最像"血浸过"的一笔） */
    c.beginPath();
    c.moveTo(0.6, BODY.chest + 1.2);
    c.quadraticCurveTo(0.2, BODY.waist + 1.0, 0.5, BODY.hemBot + 0.8);
    c.strokeStyle = 'rgba(150,42,32,0.62)';
    c.lineWidth = 0.72;
    c.stroke();
    void shade;
  }, '#5a3a32');
}
