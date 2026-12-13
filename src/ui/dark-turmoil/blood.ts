/**
 * 黑暗动乱扩展 · 血系三兵。
 *
 * ── 设定（`dark-turmoil-packs.ts` §六，1308~1560 行）────────────────
 *
 *   淤血：一滩活着的脓血。中速、中近程、多段、脆但甲高。
 *   血肉：一团活着的死肉。慢、近战、血厚甲高，会吸血。
 *        日志：「尸体鼓胀变形，重新站了起来——血肉。」
 *   血核：血肉结晶。慢、中近程、溅射大、会增生。
 *        日志：「血核鼓起一块——血肉从它身上剥了下来。」
 *
 * ── 作者 2026-12-13 定的三条（这一版直接照这三条画）────────────────
 *
 *   ① 「淤血还是不要有明显边界，可以从一滩瘀血中伸出一个果冻状物表示运动朝向性。」
 *   ② 「血肉可以多画几个手脚，毕竟是从'增生'中诞生的。」
 *   ③ 「血核就画成肉里嵌着核，作为一系的顶点，可以搞点搏动的动效。」
 *
 * ── 三件的形态分工（这一组的判据）──────────────────────────────────
 *
 *   淤血 = **没有形状**（一滩，唯一有形状的是那根伸出去的果冻触）
 *   血肉 = **形状太多**（好几个手脚，读"增生过头了"）
 *   血核 = **形状太少**（一个球，中央嵌一颗核，最规整）
 *
 * 和影系的区别：影系的判据是"有没有轮廓"，血系的判据是
 * **"轮廓多还是少"**——因为三个都有实体，不能靠"有没有形"来分。
 *
 * ⚠️ 这条是我从三条设定推的（淤血没形 / 血肉多手脚 / 血核一颗球），
 * 如果理解错了请指出。
 */
import type { AngledUnitPaintOpts } from '../angled-units.ts';
import { BLOOD } from './palette.ts';

/* ───────────────────────────── 工具 ───────────────────────────── */

/*
 * ⚠️ 这里不 import `cultivation/parts.ts`。
 * 那个文件会把核心 `angled-units.ts` 拖进独立 chunk，导致注册和查询用了
 * 两份模块副本，扩展兵种全部退化成白卡片（2026-12-13 在骨系上踩过）。
 */

/** 一团没有硬边的软体（径向渐变）。血系全是"软的东西"，都用它画。 */
function blob(
  ctx: CanvasRenderingContext2D,
  cx: number, cy: number, rx: number, ry: number,
  color: string, alpha: number,
  /** 渐变的"软硬"：越大越软（颜色更晚才衰减）。默认 0.55 */
  falloff = 0.55,
): void {
  const g = ctx.createRadialGradient(cx, cy, 0.4, cx, cy, Math.max(rx, ry));
  const n = parseInt(color.slice(1), 16);
  const r = (n >> 16) & 0xff, gg = (n >> 8) & 0xff, b = n & 0xff;
  g.addColorStop(0, `rgba(${r},${gg},${b},${alpha})`);
  g.addColorStop(falloff, `rgba(${r},${gg},${b},${alpha * 0.55})`);
  g.addColorStop(1, `rgba(${r},${gg},${b},0)`);
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();
}

/** 一个软的实心块（用于肉块、触手），有极淡的边。 */
function lump(
  ctx: CanvasRenderingContext2D,
  pts: ReadonlyArray<readonly [number, number]>,
  fill: string,
  edge?: string,
): void {
  ctx.beginPath();
  ctx.moveTo(pts[0]![0], pts[0]![1]);
  for (let i = 1; i < pts.length; i += 1) ctx.lineTo(pts[i]![0], pts[i]![1]);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (edge) {
    /*
     * 肉的边**不能是硬描边**——那是石头/金属的读法。
     * 用一条很淡的同色系深线，只够把块和块分开。
     */
    ctx.strokeStyle = edge;
    ctx.lineWidth = 0.34;
    ctx.stroke();
  }
}

/* ───────────────────────────── 淤血 ───────────────────────────── */

/**
 * 淤血：**一滩活着的脓血**。
 *
 * ── 作者要求 ────────────────────────────────────────────────────
 *
 * 「淤血还是不要有明显边界，可以从一滩瘀血中伸出一个果冻状物表示运动朝向性。」
 *
 * ── 这两条是矛盾的，必须解决 ────────────────────────────────────
 *
 * "没有边界"和"看得出朝向"是打架的：
 * 摊得越散越没有边界，但也就越读不出"这滩东西往哪边走"。
 *
 * 解决办法是**分工**：
 *   · **主体**（那一滩）完全没有边界 —— 全靠几层渐变往外化开，
 *     越往外越淡，**没有一圈轮廓线**，读不出"这是个图形"
 *   · **朝向**交给一根从中间伸出去的**果冻状触手**——
 *     它有形状、有高光、微微下垂，是整张图里唯一有"实体感"的部分
 *
 * 于是玩家看到的是："一摊说不清边界的东西，有一根往那边伸"。
 * 边界感归触手，其余全散。
 *
 * ── 为什么触手要"果冻"而不是"手" ────────────────────────────────
 *
 * 画成手就成了"从血里伸出的人手"（那是尸骸的东西）。
 * 果冻= 半透明、圆头、有内反光、边缘略透。这一条是"淤血"和"血肉"的分水岭：
 * 淤血伸出来的是**胶质**，血肉长出来的是**手脚**。
 */
export function paintBloodPool(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  if (opts.dim) ctx.globalAlpha = 0.72;
  ctx.scale(opts.facing, 1);

  /* ① 贴地的深色底（这滩东西压在地上，先铺一层最暗的） */
  blob(ctx, 0.2, 0.6, 8.6, 3.4, BLOOD.dark, 0.55, 0.5);
  blob(ctx, -1.0, 0.4, 6.0, 2.6, BLOOD.dark, 0.7, 0.5);

  /*
   * ② 主体：**完全没有边界**。
   *
   * 五团渐变，位置故意不共线、大小不等（共线会读成"一长条"——
   * 影系那根"斜的条状物"就是共线造成的）。
   * 最外面那团铺到一格以外，让边缘彻底消失在草地上。
   */
  /*
   * ⚠️ **问题不是"淡"，是"太均匀"**（2026-12-13 用户纠正）。
   *
   * 第一版我以为是颜色不够深，实际上：五个椭圆铺开 + 两个亮斑，
   * 结果是**一整片均匀的暗红**——没有厚处、没有薄处、没有流动的方向。
   * 均匀 = 一块红色的地板贴图，不像"一滩活的东西"。
   *
   * 改法四条，都是造"不均匀"：
   *   ① **厚处**：几团 alpha 很高的核心（0.75~0.88），堆在偏左下一带
   *   ② **薄处**：几块 alpha 很低的（0.12~0.2）铺在边缘，像溅出去的水渍
   *   ③ **斑点**：血里凝结的小块（更暗的、边缘清楚的）
   *   ④ **流动**：两三道**方向一致**的亮痕（液体在流才会有纹路）
   *
   * 关键：**alpha 要有跨度**（0.12 ~ 0.88）。全挤在 0.3~0.6 就一定是均匀的。
   */

  /* ① 铺底的薄层（最外圈，很淡——像溅出去没干的水渍） */
  for (const [cx, cy, rx, ry, a] of [
    [-3.4, 1.0, 4.6, 1.9, 0.14],
    [3.2, -0.8, 4.2, 1.8, 0.12],
    [0.4, 1.8, 5.2, 1.6, 0.16],
    [-6.0, -0.2, 2.6, 1.2, 0.10],
  ] as const) {
    blob(ctx, cx, cy, rx, ry, BLOOD.body, a, 0.7);
  }

  /* ② 中层（body，中等浓度） */
  for (const [cx, cy, rx, ry, a] of [
    [-1.8, 0.4, 5.4, 2.7, 0.52],
    [2.0, 0.2, 4.8, 2.5, 0.46],
    [0.0, -1.2, 4.4, 2.0, 0.56],
  ] as const) {
    blob(ctx, cx, cy, rx, ry, BLOOD.body, a, 0.6);
  }

  /* ③ **厚处**：血积在低的地方（偏左下），几团很浓的核 */
  for (const [cx, cy, rx, ry, a] of [
    [-2.8, 0.8, 3.2, 1.9, 0.92],
    [-1.0, -0.2, 2.6, 1.5, 0.86],
    [1.8, 1.0, 2.2, 1.3, 0.80],
    [3.0, -0.6, 1.9, 1.2, 0.72],
  ] as const) {
    blob(ctx, cx, cy, rx, ry, BLOOD.dark, a, 0.5);
  }

  /* ④ 凝结的小块（边缘比周围清楚一点，读"这块已经凝住了"） */
  for (const [cx, cy, r] of [
    [-3.6, -0.6, 0.95],
    [-1.4, 1.2, 0.72],
    [2.2, -0.8, 0.62],
    [0.4, 0.4, 0.55],
  ] as const) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, r, r * 0.72, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(48,12,20,0.62)';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx - r * 0.2, cy - r * 0.22, r * 0.5, r * 0.34, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(122,40,52,0.55)';
    ctx.fill();
  }

  /*
   * ⑤ **流动的纹路**：三道方向一致的亮痕（从厚处往薄处走）。
   *
   * 这一条是"不均匀"最有效的来源：液体有流向，才会有纹路。
   * 三道都朝右前方（和触手同向），读"这滩东西正在往那边淌"。
   */
  for (const [x0, y0, x1, y1, w, a] of [
    [-3.2, 0.2, 2.6, 1.4, 0.55, 0.30],
    [-2.2, -0.8, 3.4, 0.4, 0.42, 0.24],
    [-1.0, 1.2, 2.0, 1.9, 0.36, 0.18],
  ] as const) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, `rgba(180,72,84,${a})`);
    g.addColorStop(1, 'rgba(150,50,62,0)');
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2 - 0.5, x1, y1);
    ctx.strokeStyle = g;
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  /*
   * ④ **方向性：靠浓淡深浅表达**（2026-12-13 用户第四版定）
   *
   * 「算了这个淤血伸出来的触须不要了，直接把下面那滩淤血搞大一些，
   *   通过浓淡深浅表现方向性。」
   *
   * 果冻触删掉。这一版的方向性全靠"血往哪边淌"：
   *
   *   ① **整体加大**：主体铺得更宽（半径从 5.4 加到 7.2 一带）
   *   ② **朝向侧更浓**：右前方（面朝方向）的浓血团更大更实
   *   ③ **背向侧更薄**：左后方的血更薄更散（已经流走了）
   *   ④ **拉长的形状**：整滩是**横向拉长**的，朝向侧有一段"尖"出去
   *
   * ⚠️ 关键是**梯度**必须连续：从最浓（右前，alpha 0.95）一路降到最淡
   * （左后，alpha 0.06），中间不能有台阶。均匀 = 没有方向；有台阶 = 像两块拼的。
   */

  /*
   * ⚠️ **整滩必须是一个"水滴"，不是一个"圆饼"**（2026-12-13 第五版）。
   *
   * 上一版把外层淡血**环绕**铺了一圈——虽然浓处堆在右边，
   * 但外圈是圆对称的，整体读成"一个圆摊子"，方向被抹掉了。
   *
   * 现在整滩的形状本身**横向拉长、左边钝右边尖**：
   *   左后（-7）是钝头，右前（+8.5）收成一个尖。
   * **轮廓的形状比颜色的浓淡更能表达方向**——尤其在一格大小下。
   *
   * 所以顺序改成：先按"水滴"的轮廓铺大形，再在尖那头加压浓度。
   */

  /*
   * ⚠️ **第五版：三个问题一起解决**（2026-12-13 用户）
   *
   * 「淤血还是不明显，一方面不够水滴，另一方面面积不够大，
   *   并且深色的地方不够深，浅色的地方不够浅，大部分地方人眼看过去都是一样的。」
   *
   * 逐条对：
   *
   *   ① **不够水滴** → 上一版轮廓太"圆胖"，尖那头收得不够狠。
   *      水滴要求**长宽比大**（至少 2.5:1）、**钝头很钝、尖很尖**。
   *      现在拉到 x = -11.2 ~ +13.2（跨度 24.4，原来 16.4），高度压到 ±3.6。
   *
   *   ② **面积不够大** → 整体放大，铺到一格半宽。
   *      它本来就是"铺开在格子上"的东西，该比一格宽。
   *
   *   ③ **深浅一样**（最关键的）→ 上一版 alpha 从 0.06 到 0.94，
   *      看起来跨度很大，但**中间是连续渐变**，大面积落在 0.4~0.6，
   *      人眼当然读成"一样"。
   *
   *      → 现在**把中间抽掉**：只留"很浓（0.9+）"和"很淡（0.11~0.22）"两档，
   *        中间的过渡只占很窄一段。读起来是"一块浓血 + 一圈淡渍"，
   *        **两块分得开**。
   *
   *      这就是"深的更深、浅的更浅"——不是整体调亮/调暗，
   *      **而是制造分离的两个色阶**。
   */

  /* ① **最外层：极淡的血渍**（面积最大，几乎读不出"形状"） */
  ctx.beginPath();
  ctx.moveTo(-9.4, 0.2);
  ctx.bezierCurveTo(-8.8, -2.8, -4.6, -3.8, 2.0, -3.4);
  ctx.bezierCurveTo(7.4, -2.8, 10.2, -1.6, 11.6, -0.2);
  /* 尖：右下收口（**收得很狠**，这才像水滴） */
  ctx.bezierCurveTo(9.6, 0.8, 7.4, 1.8, 4.2, 2.6);
  ctx.bezierCurveTo(-1.0, 3.8, -6.6, 3.0, -9.4, 0.2);
  ctx.closePath();
  ctx.fillStyle = 'rgba(96,28,40,0.11)';
  ctx.fill();

  /* ② **第二层淡渍**（小一圈、稍浓一点） */
  ctx.beginPath();
  ctx.moveTo(-8.8, 0.2);
  ctx.bezierCurveTo(-8.2, -2.4, -3.8, -3.2, 2.2, -2.8);
  ctx.bezierCurveTo(7.2, -2.2, 9.8, -1.2, 11.1, -0.1);
  ctx.bezierCurveTo(9.2, 0.7, 6.8, 1.4, 3.6, 2.1);
  ctx.bezierCurveTo(-1.0, 3.2, -6.2, 2.6, -8.8, 0.2);
  ctx.closePath();
  ctx.fillStyle = 'rgba(88,24,36,0.24)';
  ctx.fill();

  /*
   * ③ **浓血主体**：**明显小于**整个血渍（这是关键）
   *
   * 上一版这块画得太大，几乎盖住了全部淡渍，所以整张图只剩"一个浓椭圆"，
   * 深浅层次完全没显出来。
   *
   * 现在：浓血只占**左半**（钝头 -8.6 → 尖 +2.4），
   * 右边 2/3 全留给淡渍。这样"深"和"浅"是**两块分开的**，不是一层渐变。
   *
   * 形状上也**刻意不像椭圆**：上沿中间凹进去一点，下沿鼓出来，
   * 让它读成"一摊摊开的血"，不是"一颗蛋"。
   */
  {
    const g = ctx.createLinearGradient(-8.6, 0.4, 2.4, 0.6);
    g.addColorStop(0, 'rgba(46,10,18,0.96)');
    g.addColorStop(0.55, 'rgba(70,18,28,0.96)');
    g.addColorStop(1, 'rgba(80,22,32,0.55)');
    ctx.beginPath();
    ctx.moveTo(-8.6, 0.4);
    /* 上沿：中间略凹（血摊开时上沿不会是一条弧） */
    ctx.bezierCurveTo(-8.2, -2.6, -4.6, -2.0, -2.2, -2.6);
    ctx.bezierCurveTo(-0.4, -3.0, 1.6, -2.4, 2.6, -1.2);
    /* 右端：收成一个钝尖（不是圆的） */
    ctx.bezierCurveTo(2.2, 0.0, 1.6, 1.0, 0.4, 1.9);
    /* 下沿：往左鼓出去（积得多的地方在左下） */
    ctx.bezierCurveTo(-2.2, 3.2, -6.0, 3.0, -8.6, 0.4);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
  }

  /*
   * ④ **最浓的几团**（0.97~1.0，几乎黑的红）——深的要真深
   *
   * 集中在浓血的**左下**（血积得最厚的地方）。
   * 没有这几团，0.96 的中段还是读成"一片红"。
   */
  for (const [cx, cy, rx, ry] of [
    [-6.2, 0.8, 2.8, 1.9],
    [-3.4, 0.2, 2.6, 1.8],
    [-0.8, 0.6, 2.0, 1.4],
  ] as const) {
    const g = ctx.createRadialGradient(cx - rx * 0.2, cy - ry * 0.3, 0.3, cx, cy, Math.max(rx, ry));
    g.addColorStop(0, 'rgba(26,4,10,1)');
    g.addColorStop(0.6, 'rgba(42,8,16,0.96)');
    g.addColorStop(1, 'rgba(46,10,18,0)');
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
  }


  /* ⑤ **朝向的尖**：浓血往右前拖出去的一段（"方向"最集中的地方） */
  {
    const g = ctx.createLinearGradient(4.4, 0.6, 12.4, 0.9);
    g.addColorStop(0, 'rgba(66,18,28,0.82)');
    g.addColorStop(0.5, 'rgba(56,14,24,0.52)');
    g.addColorStop(1, 'rgba(96,28,40,0)');
    ctx.beginPath();
    ctx.moveTo(4.4, -1.8);
    ctx.quadraticCurveTo(9.0, -1.4, 12.4, 0.2);
    ctx.quadraticCurveTo(8.8, 2.0, 4.4, 2.2);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
  }

  /* ⑤ 凝结的小块（边缘清楚的小暗块，读"这块已经凝住了"） */
  for (const [cx, cy, r] of [
    [-3.0, -0.6, 1.05],
    [0.4, 1.0, 0.85],
    [2.6, -0.6, 0.72],
    [4.4, 1.4, 0.6],
    [-1.2, -1.6, 0.58],
  ] as const) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, r, r * 0.72, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(44,10,18,0.6)';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx - r * 0.2, cy - r * 0.22, r * 0.5, r * 0.32, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(122,40,52,0.5)';
    ctx.fill();
  }

  /*
   * ⑥ **流动的纹路**：四道，全部朝右前（和"尖"同向）。
   *
   * 这一条是"方向感"最有效的补充：液体有流向才有纹路。
   * 纹路**越长越淡**（靠外侧的已经流开了）。
   */
  for (const [x0, y0, x1, y1, w, a] of [
    [-4.2, 0.2, 6.6, 1.6, 0.66, 0.34],
    [-3.0, -1.0, 7.2, 0.6, 0.52, 0.28],
    [-2.0, 1.4, 5.8, 2.2, 0.44, 0.22],
    [-4.6, -0.6, 2.4, 0.2, 0.38, 0.16],
  ] as const) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, `rgba(184,76,88,${a})`);
    g.addColorStop(1, 'rgba(150,50,62,0)');
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2 - 0.6, x1, y1);
    ctx.strokeStyle = g;
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  /* ⑦ 血里两处最亮的（湿的高光，只在厚处上，强化"厚度"） */
  ctx.beginPath();
  ctx.ellipse(-0.6, 0.2, 1.6, 0.55, 0.12, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(206,110,116,0.34)';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(3.2, 0.6, 1.1, 0.4, 0.1, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(206,110,116,0.26)';
  ctx.fill();

  ctx.restore();
}

/* ───────────────────────────── 血肉 ───────────────────────────── */

/**
 * 血肉：**一团活着的死肉**，从"增生"里诞生。
 *
 * ── 作者要求 ────────────────────────────────────────────────────
 *
 * 「血肉可以多画几个手脚，毕竟是从'增生'中诞生的。」
 *
 * ── 关键判断：多手脚 = **长过头**，不是"一个多手怪" ──────────────
 *
 * 设定里血肉的来源是「尸体鼓胀变形，重新站了起来」，
 * 机制是「侵染」（击杀的单位变成血肉）。
 *
 * 所以它**不是"设计出来的六臂怪物"**，是"一具尸体长过头了"：
 *
 *   · 手脚**数量多、大小不一、朝向杂乱**（有两只往同一个方向长的）
 *   · 但**主体还是一团肉**，不是一个人形（人形已经撑散了）
 *   · 永远有**一只手是本来的位置**（右肩往下的那只）——这是"曾经是人"的锚
 *
 * ⚠️ 如果画成"对称的六只手"，就成了阿修罗（另一个物种）。
 * **不对称、不成对、有的只长了一半**，才是"增生失控"。
 */
export function paintFlesh(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  if (opts.dim) ctx.globalAlpha = 0.72;
  ctx.scale(opts.facing, 1);

  /*
   * ── 第二版：照**史莱姆的穹顶结构**重做（2026-12-13）──────────────
   *
   * 用户：「现在看上去是用手脚支撑着的球体，还是怪怪的，可以模仿奇想扩展包
   *        那些各种史莱姆的画法，只不过我们这里颜色、质感和边缘不一样，
   *        上面还有一些肢体或者血核的结晶。」
   *
   * 我去看了 `angled-units-fantasy-era2b.ts` 的 `paintSlime`，结构是：
   *
   *   ① 地面投影
   *   ② **底部黏液裙**（一个扁椭圆，铺在地上，比主体宽）
   *   ③ **胶质穹体**（从地面往上隆起的贝塞尔，**顶部圆润、两侧收到地面**）
   *   ④ 径向渐变（光源偏左上）
   *   ⑤ 内部悬浮物（晶核、骨头、气泡）
   *   ⑥ 左上弧形高光
   *
   * **关键差别**：史莱姆是**从地面长出来的一坨**（下宽上圆，两侧一路收到地），
   * 我上一版画的是**一个球**（上下都圆，悬在中间）。
   * 球 + 手脚 = "手脚撑着的球"；穹顶 + 肢体 = "一摊肉上长出手脚"。
   *
   * 差别全在**下沿**：穹顶的两侧要**落到地面**，中间还要有一片黏液裙。
   */
  const t = opts.time ?? 0;
  void t;

  /* ① 地面投影 */
  blob(ctx, 0.4, 0.6, 8.2, 2.8, BLOOD.dark, 0.4, 0.5);

  /* ② **底部黏液裙**：比主体宽的一圈，铺在地上（史莱姆的标志性结构） */
  ctx.beginPath();
  ctx.ellipse(0.2, 0.8, 9.0, 3.2, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(74,20,32,0.85)';
  ctx.fill();
  /* 裙边的几处溢出（不是完整的一圈，有地方淌出去） */
  blob(ctx, -7.0, 1.2, 2.6, 1.2, 'rgba(74,20,32,0.7)', 0.55);
  blob(ctx, 6.4, 0.4, 2.2, 1.0, 'rgba(74,20,32,0.65)', 0.55);

  /*
   * ③ **胶质穹体**：从地面隆起的贝塞尔。
   *
   * 坐标要点（和史莱姆同构）：
   *   底部两点在 (±7.6, 0.6) —— **落到地面**
   *   两侧的控制点往上收得快，顶部在 (0.2, -12.4) 附近圆过去
   *   底部用一条**下凸的弧**（quadratic）收口，让"这坨东西"有个着地的肚子
   *
   * ⚠️ 上一版用的是多边形（`lump` + 十几个点），出来是**一个多面体**。
   * 穹顶必须用**贝塞尔**——曲线才有"柔软、有表面张力"的读法。
   */
  const grad = ctx.createRadialGradient(-3.4, -9.4, 1.4, 0.4, -5.6, 13.0);
  grad.addColorStop(0, BLOOD.light);
  grad.addColorStop(0.5, BLOOD.body);
  grad.addColorStop(1, 'rgba(58,16,24,0.95)');

  ctx.beginPath();
  ctx.moveTo(-7.6, 0.6);
  /* 左侧：向上隆起，先快后慢（肉是软的，肩膀位置最宽） */
  ctx.bezierCurveTo(-8.2, -5.4, -6.6, -10.6, -2.4, -12.2);
  /* 顶部：圆过去（控制点拉宽，避免尖顶） */
  ctx.bezierCurveTo(0.2, -13.2, 3.6, -12.4, 5.4, -10.0);
  /* 右侧：往下收 */
  ctx.bezierCurveTo(7.2, -7.0, 7.8, -3.4, 7.4, 0.6);
  /* 底：下凸（着地的肚子，不是一条平线） */
  ctx.quadraticCurveTo(0.0, 2.4, -7.6, 0.6);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();
  /*
   * 边缘：**血系的边不是史莱姆那种干净描边**。
   * 史莱姆是 `m.edge` 一条实线（透明胶体，边界清楚）；
   * 血肉是**软组织**，边应该"糊"——用一条半透明的暗，只在受光侧更清楚。
   */
  ctx.strokeStyle = 'rgba(58,16,24,0.55)';
  ctx.lineWidth = 0.5;
  ctx.stroke();

  /*
   * ④ 内部：**这坨肉不透明，所以看不到"晶核"**（那是血核的东西）。
   *
   * 血肉在史莱姆结构里的对应物是：**浅层的暗块 + 血管**。
   * 用几团很淡的暗红斑压在渐变上，模拟"皮下有东西"。
   */
  ctx.save();
  ctx.globalAlpha *= 0.5;
  blob(ctx, -2.6, -8.4, 3.4, 2.6, 'rgba(88,26,38,0.9)', 0.75, 0.5);
  blob(ctx, 2.8, -5.6, 3.0, 2.2, 'rgba(88,26,38,0.85)', 0.6, 0.5);
  ctx.restore();

  /* ⑤ 左上弧形高光（史莱姆的关键一笔：**它让球体有"膜"**） */
  ctx.beginPath();
  ctx.ellipse(-3.2, -9.6, 2.8, 1.3, -0.55, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(230,168,168,0.5)';
  ctx.fill();
  /* 第二点高光（小一点，在更靠外的位置） */
  ctx.beginPath();
  ctx.arc(-5.4, -6.6, 0.85, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(238,186,182,0.42)';
  ctx.fill();

  /*
   * ⑥ **肢体从穹顶上长出来**
   *
   * ⚠️ 上一版的根本问题：手脚是**从外面围着一坨肉**，
   * 像"撑着球"。现在要**从肉的轮廓里往外长**——
   * 所以每只的**起点必须埋在肉体内**（x 在 ±5 之间、y 在 -12~-4 之间），
   * 而不是从肉的外沿接出去。
   *
   * 形状要点（上一版已验证有效，保留）：
   *   粗短（宽 1.8~2.6）、有肘弯、有扁掌 + 3 根短指。
   */
  const limbs: ReadonlyArray<{
    x0: number; y0: number;   // 起点（**埋在肉里**）
    ex: number; ey: number;   // 肘
    x1: number; y1: number;   // 腕
    w: number;
    hand: boolean;
    lit: number;
  }> = [
    /* ——— 远的（暗，先画） ——— */
    // 左后：只长了一只上臂就停（断口）
    { x0: -3.6, y0: -9.4, ex: -6.2, ey: -11.2, x1: -7.6, y1: -12.6, w: 1.9, hand: false, lit: 0.10 },
    // 左中：横着撑出去的
    { x0: -4.4, y0: -6.4, ex: -7.0, ey: -6.0, x1: -8.6, y1: -4.6, w: 2.1, hand: true, lit: 0.20 },
    // 左上：朝前举的
    { x0: -3.2, y0: -10.8, ex: -4.6, ey: -8.4, x1: -6.2, y1: -7.0, w: 1.9, hand: true, lit: 0.34 },

    /* ——— 近的（亮，后画） ——— */
    // **右肩这只 = 本来那个人的手**（唯一位置合理的，锚点）
    { x0: 3.4, y0: -9.8, ex: 5.8, ey: -7.4, x1: 6.6, y1: -4.6, w: 2.6, hand: true, lit: 0.82 },
    // 右前：腰侧长出来往下垂的
    { x0: 1.2, y0: -3.4, ex: 2.8, ey: -1.6, x1: 3.4, y1: -0.4, w: 2.3, hand: true, lit: 0.62 },
    // 右上：往上举（和右肩那只**同向**，增生不管对称）
    { x0: 2.4, y0: -11.0, ex: 4.4, ey: -12.8, x1: 5.6, y1: -14.0, w: 2.0, hand: true, lit: 0.44 },
    // 正前：只长了上臂的一段
    { x0: 1.8, y0: -7.0, ex: 3.6, ey: -5.2, x1: 4.4, y1: -3.8, w: 1.8, hand: false, lit: 0.38 },
  ];

  for (const L of limbs) {
    const bright = L.lit > 0.5;
    const baseCol = bright ? BLOOD.light : BLOOD.body;
    const darkCol = bright ? 'rgba(150,72,84,0.95)' : 'rgba(96,32,44,0.95)';

    const segment = (ax: number, ay: number, bx: number, by: number, wa: number, wb: number): void => {
      const dx = bx - ax, dy = by - ay;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len;
      lump(ctx, [
        [ax + nx * wa * 0.5, ay + ny * wa * 0.5],
        [bx + nx * wb * 0.5, by + ny * wb * 0.5],
        [bx - nx * wb * 0.5, by - ny * wb * 0.5],
        [ax - nx * wa * 0.5, ay - ny * wa * 0.5],
      ], baseCol, 'rgba(58,16,24,0.45)');
      /* 暗面：让肢体圆起来 */
      ctx.beginPath();
      ctx.moveTo(ax + nx * wa * 0.12, ay + ny * wa * 0.12);
      ctx.lineTo(bx + nx * wb * 0.12, by + ny * wb * 0.12);
      ctx.lineTo(bx + nx * wb * 0.48, by + ny * wb * 0.48);
      ctx.lineTo(ax + nx * wa * 0.48, ay + ny * wa * 0.48);
      ctx.closePath();
      ctx.fillStyle = darkCol;
      ctx.globalAlpha *= 0.55;
      ctx.fill();
      ctx.globalAlpha /= 0.55;
    };

    segment(L.x0, L.y0, L.ex, L.ey, L.w, L.w * 0.92);
    segment(L.ex, L.ey, L.x1, L.y1, L.w * 0.88, L.w * 0.78);

    if (L.hand) {
      const dx = L.x1 - L.ex, dy = L.y1 - L.ey;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len, uy = dy / len;
      const nx = -uy, ny = ux;
      const pw = L.w * 1.55;
      const ph = L.w * 0.95;
      lump(ctx, [
        [L.x1 + nx * pw * 0.5, L.y1 + ny * pw * 0.5],
        [L.x1 + ux * ph * 0.5 + nx * pw * 0.34, L.y1 + uy * ph * 0.5 + ny * pw * 0.34],
        [L.x1 + ux * ph * 0.5 - nx * pw * 0.34, L.y1 + uy * ph * 0.5 - ny * pw * 0.34],
        [L.x1 - nx * pw * 0.5, L.y1 - ny * pw * 0.5],
      ], baseCol, 'rgba(58,16,24,0.5)');
      for (const off of [-0.22, 0, 0.22]) {
        const fx = L.x1 + ux * ph * 0.36 + nx * pw * off;
        const fy = L.y1 + uy * ph * 0.36 + ny * pw * off;
        const tx = fx + ux * pw * 0.30;
        const ty = fy + uy * pw * 0.30;
        ctx.beginPath();
        ctx.moveTo(fx - nx * pw * 0.09, fy - ny * pw * 0.09);
        ctx.lineTo(fx + nx * pw * 0.09, fy + ny * pw * 0.09);
        ctx.lineTo(tx + nx * pw * 0.045, ty + ny * pw * 0.045);
        ctx.lineTo(tx - nx * pw * 0.045, ty - ny * pw * 0.045);
        ctx.closePath();
        ctx.fillStyle = baseCol;
        ctx.fill();
      }
    }
  }

  /*
   * ⑦ 断口：两处"长到一半停了"（增生最直白的证据）
   * **必须画在肢体之后**——它是截断面的盖，画在前面会被肢体盖掉。
   */
  for (const [cx, cy, r] of [[4.4, -3.8, 0.78], [-7.6, -12.6, 0.6]] as const) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(74,22,30,0.9)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.55, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(122,36,46,0.92)';
    ctx.fill();
  }

  /*
   * ⑧ 身上三处裂口（"活的死肉"，里面还在动）
   * 位置在穹顶的正面，**不要在正中**（正中读成"一个伤口"）。
   */
  for (const [cx, cy, rx, ry, rot] of [
    [-1.8, -6.4, 1.6, 0.55, 0.25],
    [2.4, -10.2, 1.2, 0.45, -0.4],
    [-2.6, -2.8, 1.0, 0.42, 0.1],
  ] as const) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, rot, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(58,16,24,0.8)';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * 0.66, ry * 0.5, rot, 0, Math.PI * 2);
    ctx.fillStyle = BLOOD.glow;
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * 0.3, ry * 0.28, rot, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(226,120,124,0.85)';
    ctx.fill();
  }

  ctx.restore();
}

/* ───────────────────────────── 血核 ───────────────────────────── */

/**
 * 血核：**肉里嵌着核**，血系顶点。
 *
 * ── 作者要求 ────────────────────────────────────────────────────
 *
 * 「血核就画成肉里嵌着核，作为一系的顶点，可以搞点搏动的动效。」
 *
 * ── 结构 ────────────────────────────────────────────────────────
 *
 * 设定：「血肉结晶」+「血核鼓起一块——血肉从它身上剥了下来」。
 *
 * 所以是**两层**：
 *
 *   外层 = **肉壳**（厚、不规则、边缘是化开的软组织）
 *   内层 = **核**（一颗规整的、发光的球，嵌在肉里，从裂口透出来）
 *
 * ⚠️ **核必须是"嵌在肉里"，不能是"肉上放了一颗球"**。
 * 区别在于：核的边缘要有一部分**被肉盖住**，光从肉的**缝隙**里透出来。
 * 所以顺序是：先画核 → 再画肉壳覆在上面 → 最后在肉壳上开两道缝把核露出来。
 *
 * ── 搏动（2026-12-13）────────────────────────────────────────────
 *
 * 三个周期，互质，都很慢：
 *
 *   ① 核的**缩放**（像心跳）：0.92~1.08，周期 3.7 秒——**这是最明显的**
 *   ② 核的**亮度**：0.7~1.0，周期 2.9 秒（和缩放不同频，所以不是"一鼓一亮"）
 *   ③ 肉壳的**微胀**：±1.5%，周期 5.3 秒（几乎看不出来，但整体在"活")
 *
 * 和影主的区别：影主是"扫光"（有方向、在动），血核是"搏动"（无方向、在鼓）。
 * 两者不能混用——扫光是"有什么在周围转"，搏动是"这个东西自己有心跳"。
 */
export function paintBloodCore(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  if (opts.dim) ctx.globalAlpha = 0.72;
  ctx.scale(opts.facing, 1);

  const t = opts.time ?? 0;
  const TAU = Math.PI * 2;

  /*
   * ══════════════════════════════════════════════════════════════
   *  血核（第三版，2026-12-13）
   *
   *  用户三条：
   *   「核心晶体还是只能看出一个团，直接画成一个有棱角的晶体镶嵌在上面」
   *   「血核大小还是太小了，变大到压着格子边」
   *   「动态看上去只是晶体的光芒变亮变暗，不是在搏动，
   *     搏动应该是整个血核都在搏动」
   * ══════════════════════════════════════════════════════════════
   *
   * ── ① 尺寸：压住格子 ----------────────────────────────────────
   *
   * 一格是 ±10（`ringRx ≈ 11.2`）。上一版穹顶只有 -9.6~8.8（宽 18），
   * 看起来"站在格子中间"。现在铺到 **-11.6 ~ +11.2**（宽 22.8），
   * 两侧压住格子边，黏裙再溢出到 ±13.4。
   *
   * 它是**血系的顶点**（200 血），体量本来就该压住整格。
   *
   * ── ② 晶体：整个露在肉外面 ----------────────────────────────
   *
   * 上一版晶体被肉壳盖掉大半（上沿一块肉、下沿一块肉），
   * 只剩中间一根横缝——**棱全被盖没了**，所以只读成一个"团"。
   *
   * 用户说「直接画成一个有棱角的晶体**镶嵌在上面**」——关键词是"上面"：
   * **晶体不再被肉包住，而是像个镶上去的宝石**。
   *
   * 所以画法反过来：**先画肉壳，再把晶体整个叠在肉壳上**，
   * 晶体自己的八条棱全部可见。
   *
   * ── ③ 搏动：整个血核一起胀缩 ----------──────────────────────
   *
   * （见下面的注释）
   */

  /*
   * ── 心跳波形：不对称（猛胀、慢收）──────────────────────────────
   *
   * 正弦读成"呼吸"，不对称才读成"心跳"：
   *   正值取立方 → 尖峰（快速到顶）
   *   负值只留 1/3 → 回缩平缓
   */
  const theta = (t / 2.3) * TAU;
  const raw = Math.sin(theta);
  const beat = raw > 0 ? Math.pow(raw, 3) : raw * 0.34;

  /** **整个血核**的胀缩（乘在最外层，所有部件同步） */
  const bodyScale = 1 + beat * 0.10;
  /** 晶体胀得少一点（它是硬的，跟着肉一起动但幅度小） */
  const crystalScale = 1 + beat * 0.055;

  /*
   * ── 左右晃动（2026-12-13 用户：「加一些左右晃动，晃动的周期要和搏动的周期互质，
   *     速度要慢」）────────────────────────────────────────────────
   *
   * 两个要点：
   *
   *   ① **周期互质**：搏动 2.6 秒，晃动取 **7.3 秒**（质数，且不是 2.6 的整数倍）。
   *      如果取 5.2（= 2×2.6），晃到最左永远发生在"胀到最大"的那一刻，
   *      两个动作会锁相成"斜着一跳一跳"——机械感立刻出来。
   *      7.3 / 2.6 ≈ 2.81，不成整数比，所以它们的相对相位一直在变。
   *
   *   ② **速度要慢**：7.3 秒一个完整来回，比心跳慢得多。
   *      心跳是"内在的"（快），晃是"被什么推着"（慢）——
   *      **两个不同速度叠在一起，才像活物**；同速就会读成"一个东西在抖"。
   *
   * 幅度：±0.55 个单位（大约 1/18 格）。一格 20~224 像素，
   * 所以屏幕上最多偏 1~6 像素——**刚好能察觉到"在动"，但不会晃到认不出位置**。
   *
   * 另外加一点点**倾斜**（rotate ±0.02 弧度 ≈ 1.1°）：
   * 只平移会很"平移"，带一点转才像被推歪。
   */
  const sway = Math.sin((t / 7.3) * TAU + 1.7);
  const swayDX = sway * 0.55;
  const swayRot = sway * 0.02;

  /*
   * ── 上部左右形变（2026-12-13 用户第二次说）────────────────────
   *
   * 「我说的左右晃动是底部不动只有上部晃动，但是现在这个效果也还行，
   *   那就在现在这个晃动的基础上加一个动效，就是左右形变，
   *   就是底部不变但是上部左右形变晃动，这个的周期也要和前面两种周期互质」
   *
   * 和上面 `sway` 的区别（**两个都要，不是替换**）：
   *
   *   `sway`    = 整个东西**平移 + 倾斜**（像被推了一下）
   *   `bend`    = **底部钉死、上半身侧弯**（像被风吹的树）
   *
   * 侧弯怎么画：用一个**错切（shear）**。
   *   `ctx.transform(1, 0, k, 1, 0, 0)` 的 `k` 是水平方向随 y 变化的量，
   *   因为我们的 y 是负的（往上），所以 k 取负值时**越往上偏得越多**，
   *   而 y=0（脚底）处偏移恒为 0 —— **底部天然不动**。
   *
   *   这比"分成上下两层分别画"简单得多，也不会在接缝处露馅。
   *
   * 幅度：±0.055 的错切系数 = 顶部约偏 0.055 × 16 ≈ 0.9 个单位。
   * 比 `sway` 的 ±0.55 大一点，因为它只在顶部，视觉上更"软"。
   */
  const bendPhase = Math.sin((t / 5.2) * TAU + 4.1);
  /* 错切系数：负数 → 顶部（y 为负）往 +x 偏 */
  const bendK = -bendPhase * 0.055;

  /*
   * ⚠️ **以脚底为原点缩放**：`ctx.scale(s, s)` 是绕 (0,0)（脚底）缩的，
   * 所以底部永远贴地，只有上半身鼓缩——这才是"压在格子上的东西在搏动"，
   * 而不是"整个东西原地放大"。
   */
  ctx.save();
  /*
   * 顺序有讲究（三步各自的作用，颠倒一个就错）：
   *
   *   ① **错切**（bend）：底部钉死、上部侧弯。必须第一个，因为它是
   *      "以脚底为基准"的形变，后面的缩放/平移都建立在它之上。
   *   ② **晃动**（sway）：整体平移 + 轻微倾斜。
   *   ③ **搏动**（bodyScale）：整体缩放（绕脚底）。
   *
   * ①和②是**两个独立的摆动**（周期 11.9 / 7.3），叠加起来，
   * 上部的位移轨迹是一条**不规则的、不会重复的曲线**——
   * 这正是"活物"和"动画片"的区别：动画片是两个周期相同的摆动。
   */
  ctx.transform(1, 0, bendK, 1, 0, 0);
  ctx.translate(swayDX, 0);
  ctx.rotate(swayRot);
  ctx.scale(bodyScale, bodyScale);

  /* ═══ ① 地面投影 ═══ */
  blob(ctx, 0.2, 1.0, 13.6, 4.4, BLOOD.dark, 0.42, 0.5);

  /* ═══ ② 黏液裙（压住格子边，超出部分溢出） ═══ */
  ctx.beginPath();
  ctx.ellipse(0.2, 1.0, 13.0, 4.4, 0, 0, TAU);
  ctx.fillStyle = 'rgba(66,16,28,0.88)';
  ctx.fill();
  /* 四处溢出（不是完整一圈） */
  for (const [cx, cy, rx, ry, a] of [
    [-11.0, 1.6, 3.0, 1.4, 0.68],
    [11.8, 0.6, 2.8, 1.2, 0.62],
    [-4.0, 2.6, 3.6, 1.3, 0.5],
    [6.6, 2.2, 2.6, 1.1, 0.45],
  ] as const) {
    blob(ctx, cx, cy, rx, ry, 'rgba(66,16,28,0.9)', a, 0.55);
  }

  /*
   * ═══ ③ 穹顶（宽 22.8，压住格子两侧） ═══
   *
   * ⚠️ **轮廓不能是平滑的曲线**（2026-12-13 用户：「轮廓还是有些光滑」）。
   *
   * 上一版是 4 段大贝塞尔 + 1 段二次曲线——**整条边一笔画完，
   * 数学上光滑，读起来就是个"软壳/果冻"**。
   *
   * 真实的肉轮廓是**被一个个肉块顶出来的**：一鼓、一凹、再鼓……
   * 所以改成**十几段小贝塞尔首尾相接**，每段都往外顶一下或往里收一下。
   *
   * 幅度不用大（±0.8 左右就够），关键是**每一段的方向都在变**——
   * 这条边没有"光滑的连续曲率"了。
   */
  ctx.beginPath();
  ctx.moveTo(-11.6, 0.6);
  /* 左侧：三个鼓 + 两个凹（往上走） */
  ctx.bezierCurveTo(-12.6, -2.4, -12.8, -4.6, -12.0, -6.2);   // 下段鼓
  ctx.bezierCurveTo(-11.6, -7.2, -11.9, -8.0, -11.2, -8.8);   // 凹进去
  ctx.bezierCurveTo(-10.4, -9.8, -10.8, -10.9, -9.4, -11.6);  // 中段鼓
  ctx.bezierCurveTo(-8.4, -12.2, -8.2, -13.2, -6.8, -13.8);   // 小凹
  ctx.bezierCurveTo(-5.4, -14.6, -4.6, -14.2, -3.2, -14.9);   // 上段鼓
  /* 峰区 */
  ctx.bezierCurveTo(-1.8, -15.6, -0.6, -16.4, 0.8, -16.0);
  ctx.bezierCurveTo(2.0, -15.6, 2.6, -14.6, 3.8, -14.4);      // 一处凹
  ctx.bezierCurveTo(4.8, -14.2, 5.0, -13.4, 5.8, -12.6);
  /* 右侧：矮下去（剥落的地方），同样带鼓凹 */
  ctx.bezierCurveTo(6.8, -11.6, 7.4, -10.6, 8.0, -9.4);
  ctx.bezierCurveTo(8.4, -8.6, 9.2, -8.4, 9.6, -7.2);         // 鼓
  ctx.bezierCurveTo(10.0, -6.0, 10.8, -5.8, 11.0, -4.6);
  ctx.bezierCurveTo(11.4, -3.2, 11.6, -1.8, 11.2, -0.4);
  /* 底：着地的肚子（也带两处小起伏） */
  ctx.quadraticCurveTo(6.0, 2.2, 2.0, 2.8);
  ctx.quadraticCurveTo(-3.0, 3.6, -7.0, 2.6);
  ctx.quadraticCurveTo(-9.8, 1.8, -11.6, 0.6);
  ctx.closePath();
  ctx.fillStyle = 'rgba(88,26,38,0.98)';
  ctx.fill();
  /*
   * **轮廓的光**：沿这条边有一圈很淡的受光（左上是亮的、右下是暗的）。
   * 这一笔让"凹凸"在远处也读得出来——没有它，轮廓的起伏会被底色吃掉。
   */
  ctx.strokeStyle = 'rgba(196,104,110,0.30)';
  ctx.lineWidth = 0.55;
  ctx.stroke();

  /*
   * ═══ ④ 肉壳的质感：肉瘤 + 褶皱 + 碎光 + 毛孔 ═══
   *
   * 用户上一轮说"太光滑，不像血肉核心"。这一整套都保留，
   * 只是坐标跟着放大后的穹顶走。
   */
  /* 肉瘤：亮顶 + 暗底两笔（不是一个渐变） */
  for (const [cx, cy, r, lit] of [
    [-7.4, -10.6, 2.6, 0.9],
    [-2.6, -13.6, 2.2, 0.82],
    [3.4, -10.2, 2.4, 0.78],
    [-9.4, -5.4, 2.0, 0.72],
    [7.6, -4.4, 1.9, 0.62],
    [0.6, -3.2, 1.7, 0.55],
  ] as const) {
    blob(ctx, cx, cy + r * 0.42, r * 1.05, r * 0.85, 'rgba(60,14,26,0.85)', 0.6, 0.5);
    blob(ctx, cx - r * 0.2, cy - r * 0.24, r * 0.78, r * 0.62, BLOOD.light, lit, 0.45);
  }

  /* 碎光：十几个小块（大高光 = 光滑，碎高光 = 粗糙） */
  for (const [cx, cy, r, a] of [
    [-8.8, -8.6, 0.5, 0.75], [-6.4, -12.0, 0.4, 0.6], [-4.6, -7.6, 0.46, 0.7],
    [-3.0, -12.8, 0.36, 0.55], [-1.2, -9.8, 0.52, 0.8], [0.8, -13.8, 0.32, 0.5],
    [2.2, -8.8, 0.44, 0.65], [4.4, -11.8, 0.36, 0.55], [6.2, -6.8, 0.42, 0.6],
    [-7.8, -3.6, 0.36, 0.5], [-3.8, -4.6, 0.32, 0.45], [0.6, -5.6, 0.36, 0.5],
    [6.8, -9.4, 0.3, 0.45], [-10.2, -6.8, 0.3, 0.42],
  ] as const) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, r, r * 0.72, 0, 0, TAU);
    ctx.fillStyle = `rgba(226,158,156,${a})`;
    ctx.fill();
  }

  /* 褶皱：暗线 + 亮沿 */
  for (const [x0, y0, cx, cy, x1, y1, w] of [
    [-9.4, -7.4, -4.4, -5.2, 1.0, -3.6, 0.7],
    [1.6, -13.0, 4.6, -11.0, 6.8, -7.6, 0.55],
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(cx, cy, x1, y1);
    ctx.strokeStyle = 'rgba(46,10,20,0.55)';
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x0, y0 + w * 0.9);
    ctx.quadraticCurveTo(cx, cy + w * 0.9, x1, y1 + w * 0.9);
    ctx.strokeStyle = 'rgba(196,110,116,0.3)';
    ctx.lineWidth = w * 0.55;
    ctx.stroke();
  }

  /* 毛孔：固定的随机小点 */
  for (let i = 0; i < 34; i += 1) {
    const h1 = (i * 37 + 11) % 97;
    const h2 = (i * 53 + 29) % 89;
    const cx = -10.4 + (h1 / 97) * 20.8;
    const cy = -14.0 + (h2 / 89) * 13.0;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 0.18, 0.14, 0, 0, TAU);
    ctx.fillStyle = 'rgba(50,12,22,0.5)';
    ctx.fill();
  }

  /*
   * ═══ ⑤ **晶体：整个叠在肉壳上（不再被肉盖住）** ═══
   *
   * 位置在穹顶的**中上部靠前**（这是"镶嵌在上面"）。
   * 整个八面体完整可见，8 条棱全部画出来。
   */
  ctx.save();
  ctx.translate(0.4, -9.4);
  ctx.scale(crystalScale, crystalScale);
  {
    const CR = 5.6;
    /* 八边形（交替半径 → 不是正八边形，像长出来的结晶） */
    const P: Array<[number, number]> = [];
    for (let i = 0; i < 8; i += 1) {
      const a = -Math.PI / 8 + (i / 8) * Math.PI * 2;
      const rr = CR * (i % 2 === 0 ? 1 : 0.84);
      P.push([Math.cos(a) * rr, Math.sin(a) * rr * 0.96]);
    }
    const tri = (i: number, j: number, fill: string): void => {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(P[i]![0], P[i]![1]);
      ctx.lineTo(P[j]![0], P[j]![1]);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    };

    /* 外轮廓底色（暗，八个面在它上面切） */
    ctx.beginPath();
    ctx.moveTo(P[0]![0], P[0]![1]);
    for (let i = 1; i < 8; i += 1) ctx.lineTo(P[i]![0], P[i]![1]);
    ctx.closePath();
    ctx.fillStyle = 'rgba(92,16,28,0.99)';
    ctx.fill();

    /*
     * 八个面：**明度差拉开**（这是"有棱"的第二个条件）。
     * 右上两块最亮（受光）、左下两块最暗——**明暗差别要大到一眼看出是折面**，
     * 上一版差得太小，所以读成"一个团"。
     */
    tri(0, 1, 'rgba(255,214,196,0.95)');   // 右上：最亮
    tri(1, 2, 'rgba(248,150,132,0.95)');
    tri(2, 3, 'rgba(214,84,84,0.95)');
    tri(3, 4, 'rgba(150,36,50,0.96)');
    tri(4, 5, 'rgba(88,14,26,0.98)');      // 左下：最暗
    tri(5, 6, 'rgba(104,22,34,0.97)');
    tri(6, 7, 'rgba(178,58,64,0.96)');
    tri(7, 0, 'rgba(232,116,104,0.95)');

    /* **8 条外棱**：粗一点、亮一点（没有它就是一坨色块） */
    ctx.beginPath();
    ctx.moveTo(P[0]![0], P[0]![1]);
    for (let i = 1; i < 8; i += 1) ctx.lineTo(P[i]![0], P[i]![1]);
    ctx.closePath();
    ctx.strokeStyle = 'rgba(255,226,210,0.72)';
    ctx.lineWidth = 0.55;
    ctx.lineJoin = 'round';
    ctx.stroke();
    /* **8 条内棱**：从中心到各顶点（分界面的那道棱） */
    ctx.strokeStyle = 'rgba(255,206,190,0.34)';
    ctx.lineWidth = 0.4;
    for (const p of P) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(p[0], p[1]);
      ctx.stroke();
    }

    /* 内部折射线（晶体是透明的） */
    ctx.strokeStyle = `rgba(255,244,236,${(0.5 + beat * 0.3).toFixed(3)})`;
    ctx.lineWidth = 0.42;
    ctx.beginPath();
    ctx.moveTo(-CR * 0.58, -CR * 0.08);
    ctx.lineTo(CR * 0.12, CR * 0.58);
    ctx.moveTo(CR * 0.06, -CR * 0.62);
    ctx.lineTo(CR * 0.54, -CR * 0.04);
    ctx.stroke();

    /* 最亮的一点（中心偏左上） */
    ctx.beginPath();
    ctx.ellipse(-CR * 0.2, -CR * 0.22, CR * 0.3, CR * 0.26, 0, 0, TAU);
    ctx.fillStyle = `rgba(255,250,244,${(0.72 + beat * 0.26).toFixed(3)})`;
    ctx.fill();
  }
  ctx.restore();

  /*
   * ═══ ⑥ 晶体周围的光：**从晶体往外照，不是晶体自己变亮** ═══
   *
   * 这一层让"晶体发亮"变成"晶体照亮了周围的肉"——
   * 后者才读成"一颗在肉里发光的石头"，前者只是"一个亮片"。
   * 半径跟着晶体胀缩（**不是跟着 bodyScale**，因为光属于晶体）。
   */
  {
    const R = 10.0 * crystalScale;
    const g = ctx.createRadialGradient(0.4, -9.4, 1.2, 0.4, -9.4, R);
    g.addColorStop(0, `rgba(255,170,150,${(0.42 + beat * 0.2).toFixed(3)})`);
    g.addColorStop(0.42, `rgba(226,96,92,${(0.24 + beat * 0.14).toFixed(3)})`);
    g.addColorStop(1, 'rgba(190,54,60,0)');
    ctx.beginPath();
    ctx.ellipse(0.4, -9.4, R, R * 0.92, 0, 0, TAU);
    ctx.fillStyle = g;
    ctx.fill();
  }

  /* ═══ ⑦ 缠在壳外的血丝 ═══ */
  for (const [x0, y0, cx, cy, x1, y1, w] of [
    [-11.0, -10.4, -14.0, -8.2, -12.6, -4.0, 0.85],
    [11.0, -8.6, 13.8, -6.6, 12.4, -2.8, 0.75],
    [-9.0, -2.6, -12.0, 0.4, -9.6, 2.4, 0.6],
  ] as const) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, 'rgba(132,38,50,0.88)');
    g.addColorStop(1, 'rgba(132,38,50,0)');
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(cx, cy, x1, y1);
    ctx.strokeStyle = g;
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  /*
   * ═══ ⑧ **肢体：体现"增生"**（2026-12-13 用户：
   *      「没有体现'增生'，把血肉的那些肢体也画过来」）════════════
   *
   * ── 血核的肢体和血肉的肢体**不一样** ────────────────────────────
   *
   * | | 血肉 | 血核 |
   * |---|---|---|
   * | 来源 | 一具尸体**长过头** | 从核心**剥落/新生**出来的 |
   * | 形态 | 大小不一、有肘弯、有手掌 | **短、钝、圆头**，像幼体 |
   * | 朝向 | 杂乱（增生不管对称） | 从壳往外**伸向地面**（在往下掉） |
   *
   * 所以血核的肢体**不画手掌和手指**——那太"成熟"了。
   * 它长出来的是**短钝的肉柱**，末端圆鼓鼓的，像还没分化完的肢芽。
   *
   * ⚠️ 但**不能太细长**（那是触须，血肉那一轮踩过）。
   * 宽度 2.2~3.0、长度 3~5，长宽比约 1.7:1。
   *
   * 位置：从壳的**外侧**长出去，四条（不对称分布），
   * 其中两条**朝下垂**（正在剥落的状态，和「血肉从它身上剥了下来」对应）。
   */
  ctx.save();
  {
    /** 一条肢芽：从 (x0,y0) 长到 (x1,y1)，根部宽 wr、末端宽 wt */
    const bud = (
      x0: number, y0: number, x1: number, y1: number,
      wr: number, wt: number, lit: number,
    ): void => {
      const dx = x1 - x0, dy = y1 - y0;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len;
      const baseCol = lit > 0.5 ? BLOOD.light : BLOOD.body;
      /* 主体：**上粗下细但不收成尖**（末端保持 0.8 倍宽 → 圆钝） */
      ctx.beginPath();
      ctx.moveTo(x0 + nx * wr * 0.5, y0 + ny * wr * 0.5);
      ctx.quadraticCurveTo(
        x0 + dx * 0.55 + nx * wr * 0.46,
        y0 + dy * 0.55 + ny * wr * 0.46,
        x1 + nx * wt * 0.5, y1 + ny * wt * 0.5,
      );
      ctx.lineTo(x1 - nx * wt * 0.5, y1 - ny * wt * 0.5);
      ctx.quadraticCurveTo(
        x0 + dx * 0.55 - nx * wr * 0.46,
        y0 + dy * 0.55 - ny * wr * 0.46,
        x0 - nx * wr * 0.5, y0 - ny * wr * 0.5,
      );
      ctx.closePath();
      ctx.fillStyle = baseCol;
      ctx.fill();
      /* 暗面（圆柱） */
      ctx.beginPath();
      ctx.moveTo(x0 + nx * wr * 0.1, y0 + ny * wr * 0.1);
      ctx.lineTo(x1 + nx * wt * 0.16, y1 + ny * wt * 0.16);
      ctx.lineTo(x1 + nx * wt * 0.5, y1 + ny * wt * 0.5);
      ctx.lineTo(x0 + nx * wr * 0.5, y0 + ny * wr * 0.5);
      ctx.closePath();
      ctx.fillStyle = 'rgba(72,18,30,0.55)';
      ctx.fill();
      /*
       * **末端圆头**：这是"肢芽"和"触须"的分水岭（幼体是圆钝的）。
       * ⚠️ 半径要**大于**末端半宽（wt*0.75 > wt*0.5），否则加了个头还是尖的
       * ——第一版给了 0.62，画出来像"角"。
       */
      blob(ctx, x1, y1, wt * 0.82, wt * 0.78, baseCol, 0.98, 0.45);
      if (lit > 0.5) {
        ctx.beginPath();
        ctx.ellipse(x1 - wt * 0.12, y1 - wt * 0.16, wt * 0.24, wt * 0.17, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(222,158,158,0.5)';
        ctx.fill();
      }
    };

    /* 右前：往下垂（正在剥落）——最亮，最近 */
    bud(9.4, -6.0, 12.4, 1.6, 2.9, 2.6, 0.82);
    /* 右下：一小截，刚冒出来 */
    bud(8.0, -2.4, 10.2, 2.4, 2.3, 2.0, 0.6);
    /* 左前：往下垂（另一条） */
    bud(-10.6, -5.4, -13.4, 1.2, 2.7, 2.4, 0.52);
    /* 左后：往外伸，不往下（还没开始掉） */
    bud(-11.0, -9.2, -14.2, -11.4, 2.4, 2.1, 0.34);
    /* 顶上：一小截朝右上（最不明显的一处） */
    bud(4.2, -13.4, 6.6, -16.0, 2.0, 1.8, 0.28);
  }
  ctx.restore();

  /* ═══ ⑨ 正在剥落的肉芽（机制证据：它会生出血肉） ═══ */
  blob(ctx, 8.2, -1.8, 3.0, 2.1, BLOOD.light, 0.62, 0.5);
  blob(ctx, 8.8, -0.6, 1.9, 1.2, BLOOD.body, 0.72, 0.55);

  ctx.restore();
  ctx.restore();
}
