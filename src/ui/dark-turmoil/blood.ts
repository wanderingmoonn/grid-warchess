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

  /* ① 水滴的外形：从钝头（左后）到尖（右前），一路铺过去 */
  ctx.beginPath();
  ctx.moveTo(-7.6, 0.2);
  /* 上沿：从左后往上鼓，再往右前方**逐渐压平**（尖的前面是平的） */
  ctx.bezierCurveTo(-7.0, -2.6, -3.2, -3.4, 1.6, -2.6);
  ctx.bezierCurveTo(5.0, -2.0, 7.6, -1.2, 8.8, -0.2);
  /* 尖：右下收口 */
  ctx.bezierCurveTo(7.6, 0.4, 6.2, 1.0, 4.4, 1.9);
  /* 下沿：往回收到钝头 */
  ctx.bezierCurveTo(0.8, 3.4, -4.2, 2.8, -7.6, 0.2);
  ctx.closePath();
  {
    const g = ctx.createLinearGradient(-7.6, 0.4, 8.8, 0.0);
    g.addColorStop(0, 'rgba(90,26,38,0.10)');
    g.addColorStop(0.35, 'rgba(107,35,48,0.34)');
    g.addColorStop(0.72, 'rgba(90,26,38,0.60)');
    g.addColorStop(1, 'rgba(74,20,32,0.30)');
    ctx.fillStyle = g;
    ctx.fill();
  }

  /* ② 中层：整滩的实体（也按水滴，略小一圈） */
  for (const [cx, cy, rx, ry, a] of [
    [-1.6, 0.4, 6.4, 3.0, 0.40],
    [1.8, 0.0, 5.6, 2.6, 0.52],
    [4.2, 0.4, 4.0, 1.9, 0.48],
  ] as const) {
    blob(ctx, cx, cy, rx, ry, BLOOD.body, a, 0.62);
  }

  /*
   * ③ **厚处**：集中在**右前方**（朝向侧）
   *
   * 四团越来越浓、越来越靠右——这就是"方向"。
   * 左后方不放厚团（那边只有薄血）。
   */
  for (const [cx, cy, rx, ry, a] of [
    [-1.6, 0.6, 3.4, 2.0, 0.84],
    [0.8, 0.2, 3.0, 1.8, 0.90],
    [3.0, 0.6, 2.6, 1.6, 0.94],
    [4.8, 1.0, 2.2, 1.3, 0.88],
  ] as const) {
    blob(ctx, cx, cy, rx, ry, BLOOD.dark, a, 0.52);
  }

  /*
   * ④ **朝向侧的"尖"**：血往那边淌出去的一段
   *
   * 用一个横向拉长的椭圆 + 一段拖尾，让整滩在右前方**收成一个尖**。
   * 尖 = 方向。这是删掉触手之后，唯一能明确指方向的东西。
   */
  blob(ctx, 6.0, 1.2, 2.6, 1.2, BLOOD.dark, 0.82, 0.55);
  blob(ctx, 7.4, 1.4, 1.7, 0.85, BLOOD.body, 0.6, 0.6);
  {
    /* 拖尾：从尖再往外，一道更淡的痕（表示血正在往这边流） */
    const g = ctx.createLinearGradient(7.0, 1.2, 10.0, 1.8);
    g.addColorStop(0, 'rgba(150,50,62,0.45)');
    g.addColorStop(1, 'rgba(150,50,62,0)');
    ctx.beginPath();
    ctx.moveTo(7.0, 0.7);
    ctx.quadraticCurveTo(8.6, 1.1, 10.0, 1.7);
    ctx.quadraticCurveTo(8.6, 2.1, 7.0, 1.9);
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
   * ── 搏动（2026-12-13 第二版：**原来的不明显**）────────────────────
   *
   * 用户：「血核的搏动动画也不明显。」
   *
   * 原因：幅度太小（缩放 ±8%、位移 ±0.35、亮度 0.85~1.0），
   * 在一格 20 像素下，8% 的缩放只有 0.2 个像素——**根本看不见**。
   *
   * 现在全部加大到"能看见但不夸张"：
   *
   *   ① **缩放 ±18%**（原来 ±8%）——核的大小明显一鼓一缩
   *   ② **整体上顶 ±1.0**（原来 ±0.35）——整个穹顶跟着往上顶
   *   ③ **亮度 0.55~1.0**（原来 0.7~1.0）——明暗反差拉开
   *   ④ **光晕半径 ±35%**（原来只乘 pulse）——**这一条最容易被看见**：
   *      一格大小下，"光晕涨缩"比"球体缩放"显眼得多
   *   ⑤ 肉壳也跟着微胀 ±4%（原来 1.5%）
   *
   * ⚠️ 周期保持互质（3.7 / 2.9 / 5.3 秒），但**都加快了约 30%**：
   * 心跳本来就该比"扫光"快——慢的心跳读成"快死了"。
   */
  const beat = Math.sin((t / 2.9) * TAU);
  const beatScale = 1 + beat * 0.18;
  const beatLift = beat * 1.0;
  const pulse = 0.78 + Math.sin((t / 2.2) * TAU + 1.1) * 0.22;
  const shell = 1 + Math.sin((t / 4.1) * TAU + 2.2) * 0.04;

  /* ① 地上的影子（最大的一件，影子也最大） */
  blob(ctx, 0.3, 0.7, 8.0, 2.8, BLOOD.dark, 0.45, 0.5);

  /*
   * ② 核（先画，等下会被肉壳盖住一部分）
   *
   * ⚠️ **血核是地面单位，不能画成浮空的球**（2026-12-13 用户：
   *     「这 3 个东西都是地面单位，不会飞，画成浮空的球体就不对了」）。
   *
   * 第一版把核画在 y = -9.0（半空中），肉壳却铺到 -2.4（接近地面）——
   * 于是核悬在肉壳的上半部，加上一圈外光，
   * **读成一个飘着的球**，完全不像"趴在地上的一团肉"。
   *
   * 现在核下移到 -6.4，肉壳**压扁**（顶部从 -16.6 降到 -13.4），
   * 整件的高度大约只有标准人的 2/3，像一个**蹲踞在地上、中间鼓起一颗核的肉块**。
   */
  ctx.save();
  ctx.translate(0.4, -5.4 + beatLift);
  /* 核外一圈很淡的光：**它自己会发亮**，这是"顶点"的分量 */
  {
    const g = ctx.createRadialGradient(0, 0, 0.6, 0, 0, 6.4 * beatScale * (0.85 + pulse * 0.3));
    g.addColorStop(0, `rgba(240,110,110,${(0.72 * pulse).toFixed(3)})`);
    g.addColorStop(0.5, `rgba(200,60,70,${(0.36 * pulse).toFixed(3)})`);
    g.addColorStop(1, 'rgba(150,32,44,0)');
    ctx.beginPath();
    ctx.ellipse(0, 0, 6.4 * beatScale * (0.85 + pulse * 0.3), 6.4 * beatScale * (0.85 + pulse * 0.3), 0, 0, TAU);
    ctx.fillStyle = g;
    ctx.fill();
  }
  /* 核本体：一颗规整的球（**唯一规整的东西**，和外围的肉形成对比） */
  ctx.beginPath();
  /*
   * 核本体：**用比 BLOOD.glow 更亮的一档**。
   * 它不是"暗红的一颗球"，是"肉里烧着的一颗"——亮了才叫"核"。
   */
  {
    const coreG = ctx.createRadialGradient(-0.8, -0.9, 0.5, 0, 0, 4.2 * beatScale);
    coreG.addColorStop(0, `rgba(255,168,150,${(0.55 + pulse * 0.4).toFixed(3)})`);
    coreG.addColorStop(0.45, `rgba(226,86,80,${(0.7 + pulse * 0.25).toFixed(3)})`);
    coreG.addColorStop(1, 'rgba(150,32,42,0.95)');
    ctx.beginPath();
    ctx.ellipse(0, 0, 3.8 * beatScale, 3.5 * beatScale, 0, 0, TAU);
    ctx.fillStyle = coreG;
    ctx.fill();
  }
  /* 球的暗边：读"这是个球" */
  ctx.beginPath();
  ctx.ellipse(0, 0, 3.8 * beatScale, 3.5 * beatScale, 0, 0, TAU);
  ctx.strokeStyle = 'rgba(90,20,30,0.55)';
  ctx.lineWidth = 0.6;
  ctx.stroke();
  /* 球内：亮芯 + 暗处的血管（核不是一块纯色） */
  ctx.beginPath();
  ctx.ellipse(-0.9, -0.9, 1.9 * beatScale, 1.5 * beatScale, -0.3, 0, TAU);
  ctx.fillStyle = `rgba(255,168,160,${(0.7 * pulse).toFixed(3)})`;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(1.5, 1.1, 1.4 * beatScale, 1.0 * beatScale, 0.4, 0, TAU);
  ctx.fillStyle = 'rgba(110,24,34,0.7)';
  ctx.fill();
  ctx.restore();

  /*
   * ③ 肉壳（盖在核上面，**不盖全**）
   *
   * 用一个大肉块，中间那块**故意留出核**——不是挖洞（挖洞要 evenodd，
   * 而且边缘会太硬），而是用一个不规则的肉块**绕过**核的位置来铺。
   *
   * 画法：先把整个肉壳画完，再用"肉色的几团"把核的**边缘**盖掉一部分，
   * 只留中间一块露出来。这样读成"嵌在肉里"，而不是"肉上贴了个球"。
   */
  /*
   * ── 肉壳：**同样是史莱姆穹顶**（2026-12-13 用户：
   *     「这个血核也和旧版血肉一个问题，现在是个球是不对的」）──────
   *
   * 我上一版虽然是"压扁的椭圆"，但那 12 个点**均匀分布**，
   * 加上核是正圆，合起来仍然读成"一个球"。
   *
   * 史莱姆结构的要点（和血肉同一套）：
   *   ① **底部黏液裙**（扁椭圆，铺在地上，比主体宽）
   *   ② **穹顶**：贝塞尔，从地面往上隆起，**两侧一路收到地面**
   *   ③ 顶不是正圆——**有一个偏的峰**（肉是长出来的，不是吹气球）
   *
   * 血核比血肉更"矮胖"（它是蹲着的核心），峰偏左后方，
   * 右前方留一块**正在剥落**的肉芽（它的机制：生血肉）。
   */

  /* ① 底部黏液裙（比主体宽，铺在地上） */
  ctx.beginPath();
  ctx.ellipse(0.4, 0.9, 9.4, 3.3, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(70,18,30,0.85)';
  ctx.fill();
  /* 裙边溢出（不是完整一圈，有地方淌出去） */
  blob(ctx, -7.6, 1.4, 2.6, 1.2, 'rgba(70,18,30,0.7)', 0.55);
  blob(ctx, 7.0, 0.4, 2.2, 1.0, 'rgba(70,18,30,0.62)', 0.55);

  /* ② 穹顶（两侧落到地面；**峰偏左后**，右前矮下去） */
  ctx.save();
  /* 肉壳微胀：以脚底为原点缩放，所以底部不动、上半身鼓缩 */
  ctx.scale(shell, shell);
  {
    const g = ctx.createRadialGradient(-2.8, -8.4, 1.2, 0.4, -4.8, 12.4);
    g.addColorStop(0, BLOOD.light);
    g.addColorStop(0.5, BLOOD.body);
    g.addColorStop(1, 'rgba(58,16,24,0.95)');
    ctx.beginPath();
    ctx.moveTo(-8.0, 0.5);
    /* 左上：起得陡（峰在左边） */
    ctx.bezierCurveTo(-8.6, -5.0, -6.8, -10.4, -3.0, -11.8);
    /* 峰：偏左，圆过去 */
    ctx.bezierCurveTo(-0.4, -12.8, 2.2, -11.8, 3.8, -9.6);
    /* 右侧：**矮下去**（右前是剥落的地方，没有峰） */
    ctx.bezierCurveTo(5.6, -7.2, 7.2, -4.0, 7.6, -0.4);
    /* 底：着地的肚子 */
    ctx.quadraticCurveTo(0.2, 2.6, -8.0, 0.5);
    ctx.closePath();
    ctx.fillStyle = g;
    ctx.fill();
    /* 软的边（不是硬描边） */
    ctx.strokeStyle = 'rgba(58,16,24,0.5)';
    ctx.lineWidth = 0.5;
    ctx.stroke();
  }
  ctx.restore();

  /* ③ 左上弧形高光（膜感，和史莱姆同一笔） */
  ctx.beginPath();
  ctx.ellipse(-3.6, -9.2, 2.8, 1.25, -0.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(228,166,166,0.46)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(-6.0, -6.4, 0.8, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(238,186,182,0.4)';
  ctx.fill();

  /* 肉壳的受光（左上） */
  blob(ctx, -3.4, -9.0, 3.0, 2.2, BLOOD.light, 0.5, 0.45);
  blob(ctx, 3.0, -8.2, 2.4, 1.8, BLOOD.light, 0.35, 0.5);

  /*
   * ④ **从肉里透出来的那道缝**（这是"嵌"的关键）
   *
   * 核刚才画在 (0.2, -9.0)。这里在肉壳上开两块"薄一点的地方"：
   * 用半透明的肉色盖住核的上下边，只留中间一条横缝。
   * 光就从这条缝里漏出来——比直接画一个球可信得多。
   */
  /*
   * ⚠️ **上一版把核整个盖住了**（2026-12-13 第一版）。
   *
   * 我用了四团 `alpha 0.85 / 0.7` 的肉色压在核的上下左右，
   * 结果核只剩下中间一团模糊的亮，**读不出"肉里嵌着一颗核"**——
   * 而"肉里嵌着核"正是作者原话。盖过头了。
   *
   * 现在改成：只压**上下**（各一片），左右**不压**，让它露成一条**横着的椭圆**。
   * 关键是让核的**球体边缘**有一部分还看得见——
   * 完全看不见边 = 只是一个光斑；看得见一点边 = "有一颗球埋在下面"。
   */
  /* 上沿压一片肉（盖掉核的顶部 1/3） */
  blob(ctx, 0.8, -8.4, 5.0, 1.7, BLOOD.body, 0.82, 0.55);
  /* 下沿压一片（盖掉底部 1/3） */
  blob(ctx, 0.6, -1.8, 5.4, 1.8, BLOOD.body, 0.88, 0.55);

  /*
   * **核的边缘重新勾勒一圈**：这一圈是"嵌"的关键。
   * 它不是发光的，是一道**暗红**——肉和核的交界处。
   * 有了这道暗线，读者才知道"下面这个东西是硬的、有边界的"。
   */
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0.4, -5.4, 3.85 * beatScale, 3.55 * beatScale, 0, 0, TAU);
  ctx.strokeStyle = 'rgba(58,12,20,0.62)';
  ctx.lineWidth = 0.7;
  ctx.stroke();
  ctx.restore();

  /* 缝里透出的光：一条横向的亮（比核本体更亮，因为它在"漏"） */
  {
    const g = ctx.createRadialGradient(0.4, -5.4, 0.4, 0.4, -5.4, 4.8 * beatScale);
    g.addColorStop(0, `rgba(255,176,160,${(0.80 * pulse).toFixed(3)})`);
    g.addColorStop(0.55, `rgba(236,104,104,${(0.34 * pulse).toFixed(3)})`);
    g.addColorStop(1, 'rgba(190,54,64,0)');
    ctx.beginPath();
    ctx.ellipse(0.4, -5.4, 5.0 * beatScale, 2.6 * beatScale, 0, 0, TAU);
    ctx.fillStyle = g;
    ctx.fill();
  }

  /*
   * ④b **光从肉里透出来**（画在穹顶**之上**）
   *
   * ⚠️ 核的光晕本来画在 ②（穹顶之前），结果**被穹顶盖掉了**——
   * 看上去只有一颗暗红的球，不像"肉里有东西在发亮"。
   *
   * 这一层专门补在穹顶后面（因为穹顶已经画完，这里是"叠在肉上面"）：
   * 用一层很淡的、**半径跟着 pulse 涨缩**的红光，
   * 让"这颗核在肉皮底下亮着"这件事成立。
   *
   * 它同时也承担了搏动的可见性——**光晕涨缩比球体缩放显眼得多**。
   */
  {
    const R = 7.0 * beatScale * (0.82 + pulse * 0.34);
    const g = ctx.createRadialGradient(0.4, -5.4 + beatLift, 1.0, 0.4, -5.4 + beatLift, R);
    g.addColorStop(0, `rgba(255,150,130,${(0.34 * pulse).toFixed(3)})`);
    g.addColorStop(0.45, `rgba(220,90,86,${(0.20 * pulse).toFixed(3)})`);
    g.addColorStop(1, 'rgba(190,54,60,0)');
    ctx.beginPath();
    ctx.ellipse(0.4, -5.4 + beatLift, R, R * 0.88, 0, 0, TAU);
    ctx.fillStyle = g;
    ctx.fill();
  }

  /*
   * ⑤ 缠在肉壳外的血丝（"血肉结晶"的"丝"，也强化"这是个活物"）
   *
   * 三根，从壳的边缘绕出去一点，**起点在壳外**（不能穿壳，骨系踩过）。
   */
  for (const [x0, y0, cx, cy, x1, y1, w] of [
    [-5.2, -9.2, -7.8, -7.4, -7.2, -4.0, 0.7],
    [5.6, -9.6, 8.2, -8.0, 7.4, -4.4, 0.62],
    [-4.4, -3.6, -6.4, -1.2, -4.6, 0.6, 0.5],
  ] as const) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, 'rgba(140,40,52,0.85)');
    g.addColorStop(1, 'rgba(140,40,52,0)');
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(cx, cy, x1, y1);
    ctx.strokeStyle = g;
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  /*
   * ⑥ 底部：**血肉从它身上剥落的地方**
   *
   * 设定日志：「血核鼓起一块——血肉从它身上剥了下来。」
   * 在壳底部画一块"正在脱落"的肉芽——这是它的机制在画面上的证据。
   */
  blob(ctx, 3.6, -1.6, 2.2, 1.5, BLOOD.light, 0.6, 0.5);
  blob(ctx, 4.0, -0.8, 1.4, 0.9, BLOOD.body, 0.7, 0.55);

  ctx.restore();
}
