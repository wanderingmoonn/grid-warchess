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
): void {
  const ROBE = '#4a3c33';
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
    const gx = 5.0, gy = BODY.waist - 0.6;

    /* 柄（粗一点、短一点——不要"棍子") */
    poly(c, [
      [gx - 0.4, gy + 0.2], [gx + 0.7, gy + 0.7],
      [gx + 0.5, gy + 1.9], [gx - 0.6, gy + 1.4],
    ], '#3a3330', EDGE, 0.38);

    /*
     * 扳手头：**一个开口的环**（C 形）。
     *
     * 画法：先画一个实心的圆，再用背景色"咬"掉一个缺口——
     * 这样留下的就是**一圈厚实的环**，比描边粗得多，一定看得见。
     */
    const hx = gx + 1.35, hy = gy + 0.35;
    c.beginPath();
    c.arc(hx, hy, 1.45, 0, Math.PI * 2);
    c.fillStyle = '#5a5048';
    c.fill();
    c.strokeStyle = EDGE;
    c.lineWidth = 0.4;
    c.stroke();
    /* 咬掉中心（留下环） */
    c.beginPath();
    c.arc(hx, hy, 0.72, 0, Math.PI * 2);
    c.fillStyle = '#4a3c33';   /* 和袍色一样，看起来像"透过"的 */
    c.fill();
    /*
     * **开一个缺口**（扳手的开口朝向剑柄方向，即右下）。
     * 用一个和袍色一样的三角形咬掉一角。
     */
    poly(c, [
      [hx + 0.35, hy + 0.1], [hx + 2.0, hy + 1.7],
      [hx + 1.1, hy + 1.9], [hx - 0.1, hy + 0.55],
    ], '#4a3c33');
    /* 环上一点高光（让它有金属感，不是一块饼） */
    c.beginPath();
    c.arc(hx - 0.35, hy - 0.45, 0.36, 0, Math.PI * 2);
    c.fillStyle = 'rgba(158,146,128,0.7)';
    c.fill();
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
    for (const [bx, by, sc, rot] of [
      [-5.6, BODY.chest + 3.0, 0.85, -0.5],
      [-4.2, BODY.chest - 1.2, 0.65, 0.7],
      [6.4, BODY.chest + 6.4, 0.75, -0.2],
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
    for (const [sx, sy, sr, sa] of [
      [-1.8, BODY.hemTop - 0.2, 0.8, 0.34],
      [0.6, BODY.hemBot + 0.6, 0.62, 0.28],
      [-0.6, BODY.hemBot + 1.2, 0.5, 0.22],
    ] as const) {
      c.beginPath();
      c.ellipse(sx, sy, sr, sr * 0.78, 0.3, 0, Math.PI * 2);
      c.fillStyle = `rgba(150,44,34,${sa + 0.12})`;
      c.fill();
    }
    void shade;
  });
}
