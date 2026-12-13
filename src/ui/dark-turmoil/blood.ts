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
    [-1.8, 0.4, 5.0, 2.4, 0.42],
    [2.0, 0.2, 4.4, 2.2, 0.38],
    [0.0, -1.2, 4.0, 1.8, 0.46],
  ] as const) {
    blob(ctx, cx, cy, rx, ry, BLOOD.body, a, 0.6);
  }

  /* ③ **厚处**：血积在低的地方（偏左下），几团很浓的核 */
  for (const [cx, cy, rx, ry, a] of [
    [-2.4, 0.6, 2.6, 1.5, 0.86],
    [-1.0, -0.4, 2.0, 1.2, 0.78],
    [1.6, 0.8, 1.7, 1.0, 0.72],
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
   * ④ **朝向：伸出去的果冻触**
   *
   * ⚠️ **上一版没有立体感**（2026-12-13 用户：「果冻触须也缺乏立体感」）。
   *
   * 原因：我给的是一个**平涂的梯形**，上面加一个渐变的圆头。
   * 平涂 = 没有体积；而"果冻"这个材质恰恰**全靠体积**——
   * 它要能看出"这是一根圆柱，光从左上来，右下有暗面，里面还有反光"。
   *
   * 重做成**四层**（顺序不能颠倒）：
   *
   *   ① **底色**（暗）：整根胶体的暗面，铺满形状
   *   ② **受光面**（亮）：偏左上的一条，宽度约占 45%——**圆柱的高光带**
   *   ③ **暗面**（更暗）：偏右下的一条，让它圆起来
   *   ④ **内部反光**（最亮的一点）：在末端靠里的位置，**这是果冻的灵魂**
   *
   * 果冻和肉的区别全在 ④：肉不透明，内部不会有反光；果冻半透明，
   * 光会穿进去、在里面聚一点再出来。
   */
  /*
   * 胶体的中心线：从血里（-1.0, 0.0）延伸到 (5.0, 1.5)，**下垂**。
   * 用它算"垂直于中心线"的方向，才能给圆柱分亮暗。
   */
  const gx0 = -1.0, gy0 = 0.0, gx1 = 5.0, gy1 = 1.5;
  const gdx = gx1 - gx0, gdy = gy1 - gy0;
  const glen = Math.hypot(gdx, gdy);
  const gnx = -gdy / glen, gny = gdx / glen;   // 法线（指着"下侧"）
  /** 沿中心线 t，横向偏移 o，返回坐标 */
  const gp = (t: number, o: number): [number, number] => [
    gx0 + gdx * t + gnx * o,
    gy0 + gdy * t + gny * o,
  ];
  /* 根部粗、末端略收（被拉出来的时候会变细一点） */
  const gw = (t: number): number => 1.75 - t * 0.5;

  /* ① 底色：整根（暗） */
  {
    const pts: Array<[number, number]> = [];
    for (let i = 0; i <= 6; i += 1) { const t = i / 6; pts.push(gp(t, -gw(t))); }
    for (let i = 6; i >= 0; i -= 1) { const t = i / 6; pts.push(gp(t, gw(t))); }
    lump(ctx, pts, 'rgba(112,32,44,0.94)');
  }
  /* ② 受光面：偏上侧的一条（圆柱高光带，占宽度约 45%） */
  {
    const pts: Array<[number, number]> = [];
    for (let i = 0; i <= 6; i += 1) { const t = i / 6; pts.push(gp(t, -gw(t) * 0.72)); }
    for (let i = 6; i >= 0; i -= 1) { const t = i / 6; pts.push(gp(t, -gw(t) * 0.10)); }
    lump(ctx, pts, 'rgba(176,78,90,0.88)');
  }
  /* ③ 暗面：下侧（让它圆起来） */
  {
    const pts: Array<[number, number]> = [];
    for (let i = 0; i <= 6; i += 1) { const t = i / 6; pts.push(gp(t, gw(t) * 0.35)); }
    for (let i = 6; i >= 0; i -= 1) { const t = i / 6; pts.push(gp(t, gw(t) * 0.95)); }
    lump(ctx, pts, 'rgba(74,18,30,0.75)');
  }
  /* ④ 末端：圆头（单独画，是一个球不是梯形——球才有体积） */
  {
    /* 球体：底 + 受光 + 暗边，三层 */
    blob(ctx, gx1, gy1, 1.75, 1.7, 'rgba(122,36,48,0.95)', 0.5);
    blob(ctx, gx1 - 0.42, gy1 - 0.42, 1.15, 1.05, 'rgba(190,96,106,0.9)', 0.45);
    /* 内部反光：**果冻的灵魂**（光穿进去在末端聚了一点） */
    ctx.beginPath();
    ctx.ellipse(gx1 - 0.18, gy1 + 0.28, 0.72, 0.5, 0.2, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(236,158,150,0.62)';
    ctx.fill();
    /* 一点镜面高光（左上，很小很亮） */
    ctx.beginPath();
    ctx.ellipse(gx1 - 0.72, gy1 - 0.72, 0.4, 0.26, -0.5, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,236,230,0.85)';
    ctx.fill();
  }

  /*
   * ⑤ 根部和那一滩**融合**
   *
   * 不加这一层，触手就是"插在血上的一根东西"。
   * 用两团和主体同色的渐变盖住接缝，让"液面"在根部鼓一下。
   */
  blob(ctx, -0.6, 0.4, 2.8, 1.7, BLOOD.body, 0.66, 0.6);
  blob(ctx, 0.2, 0.6, 1.9, 1.2, BLOOD.dark, 0.5, 0.6);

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

  /* ① 地上的影子（它很重，压得住） */
  blob(ctx, 0.3, 0.6, 7.6, 2.6, BLOOD.dark, 0.42, 0.5);

  /*
   * ② 主体：**一团肉**（不是人形）。
   *
   * 用三个错开的椭圆叠成"一坨"——比多边形更像肉（肉没有直角）。
   * 高度到 -13 左右，比标准人（-17.4）矮——它是"鼓起来的一坨"，不是站直的人。
   */
  lump(ctx, [
    [-4.4, -6.6], [-5.2, -10.4], [-2.6, -13.4], [1.4, -14.0],
    [4.6, -11.8], [5.2, -7.2], [2.8, -3.4], [-1.8, -3.0],
  ], BLOOD.body, 'rgba(58,16,24,0.5)');
  /* 左上的受光面（肉是高光很重的材质，不给高光就是一块红纸） */
  blob(ctx, -2.2, -10.6, 3.2, 2.8, BLOOD.light, 0.55, 0.45);
  /* 中间更厚的地方（让这一坨有"体积"，不是平涂） */
  blob(ctx, 0.6, -8.4, 4.4, 3.6, BLOOD.light, 0.28, 0.5);

  /*
   * ③ 手脚：**七只，大小不一、方向杂乱、有的只长了一半**
   *
   * 顺序有讲究：**先画远的（暗），再画近的（亮）**，
   * 这样近的那几只压住远的，读起来才是"从肉里长出来的一堆"，
   * 而不是"贴在身上的贴纸"。
   */
  /*
   * ⚠️ **上一版读成"一堆触须"，不是手脚**（2026-12-13 用户：
   *     「血肉的多手脚看上去是多了很多触须，看不出是手脚」）。
   *
   * 三个原因，全在"形状语言"上：
   *
   *   ① **太细**：宽度 1.2~2.0，长度 3~4.5，长宽比超过 2.5:1 —— 那是触须的比例。
   *      人的上臂长宽比大约 3:1，但**在 20 像素的格子里**，
   *      细长的东西一律读成触须/鞭子，读不出"肢体"。
   *      → 现在全部**加粗到 1.8~2.6**，长度压到 2.6~3.6，长宽比降到 ~1.5:1。
   *
   *   ② **没有关节**：一根直条 = 一条须。手必须有**肘**——中段要有一处折。
   *      → 每只都画成两段：上臂 + 前臂，中间折一下。
   *
   *   ③ **末端是圆的**：圆弧收尾 = 一根须的尖。
   *      手必须有**手掌**（一块比手臂宽两倍的扁块）+ 两三根短指。
   *      → 手掌宽度 = 手臂宽 × 1.9，手指只画 3 根、很短。
   *
   * 一句话：**触须靠"细长+圆头"识别，手脚靠"粗短+肘弯+扁掌"识别。**
   * 在一格大小下，能救回"手脚"的只有**粗**和**掌**这两样。
   */
  const limbs: ReadonlyArray<{
    /** 肩（起点） */ x0: number; y0: number;
    /** 肘（折点） */ ex: number; ey: number;
    /** 手腕（终点） */ x1: number; y1: number;
    /** 上臂宽度 */ w: number;
    /** 是否有手掌（断口没有） */ hand: boolean;
    /** 亮度 0~1（远的暗、近的亮） */ lit: number;
  }> = [
    /* ——— 远的（暗，先画） ——— */
    // 左后：从背后伸出去的短臂，**只有上臂**（增生到一半停了）
    { x0: -4.2, y0: -9.8, ex: -6.4, ey: -11.4, x1: -7.6, y1: -12.8, w: 1.9, hand: false, lit: 0.12 },
    // 左上：朝前举的一只（肘往上折）
    { x0: -3.8, y0: -11.4, ex: -4.8, ey: -8.8, x1: -6.4, y1: -7.2, w: 2.0, hand: true, lit: 0.55 },
    // 左中：横着撑出去的一只（肘往下折）
    { x0: -4.6, y0: -7.0, ex: -6.8, ey: -6.2, x1: -8.2, y1: -4.8, w: 2.1, hand: true, lit: 0.22 },

    /* ——— 近的（亮，后画） ——— */
    // **右肩这只 = "本来那个人"的手**（唯一位置合理的一只，是"曾经是人"的锚）
    { x0: 3.8, y0: -10.6, ex: 5.6, ey: -8.2, x1: 6.4, y1: -5.8, w: 2.6, hand: true, lit: 0.80 },
    // 下方：腰侧长出来的一只，往下垂（肘往外折）
    { x0: 1.4, y0: -4.8, ex: 2.8, ey: -2.8, x1: 3.2, y1: -0.8, w: 2.3, hand: true, lit: 0.64 },
    // 右上：往上举的一只（和右肩那只**同一个朝向**——增生不管对称）
    { x0: 2.8, y0: -11.6, ex: 4.4, ey: -13.4, x1: 5.6, y1: -14.8, w: 2.0, hand: true, lit: 0.46 },
    // 正前：一截只有上臂、断口的（和左后那只一对"长到一半"）
    { x0: 2.2, y0: -8.4, ex: 3.8, ey: -6.6, x1: 4.6, y1: -5.2, w: 1.8, hand: false, lit: 0.40 },
  ];

  for (const L of limbs) {
    const bright = L.lit > 0.5;
    const baseCol = bright ? BLOOD.light : BLOOD.body;
    const darkCol = bright ? 'rgba(150,72,84,0.95)' : 'rgba(96,32,44,0.95)';

    /** 画一段肢体（从 a 到 b，宽度 wa→wb） */
    const segment = (
      ax: number, ay: number, bx: number, by: number, wa: number, wb: number,
    ): void => {
      const dx = bx - ax, dy = by - ay;
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len;
      lump(ctx, [
        [ax + nx * wa * 0.5, ay + ny * wa * 0.5],
        [bx + nx * wb * 0.5, by + ny * wb * 0.5],
        [bx - nx * wb * 0.5, by - ny * wb * 0.5],
        [ax - nx * wa * 0.5, ay - ny * wa * 0.5],
      ], baseCol, 'rgba(58,16,24,0.45)');
      /*
       * **暗面**：圆柱的读法靠这一条。
       * 沿"垂直于肢体"的方向偏 30% 宽度，画一条更暗的——肢体立刻圆起来。
       */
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

    /* 上臂：肩 → 肘（略粗） */
    segment(L.x0, L.y0, L.ex, L.ey, L.w, L.w * 0.92);
    /* 前臂：肘 → 腕（略细一点，但**不能细太多**，否则又变触须） */
    segment(L.ex, L.ey, L.x1, L.y1, L.w * 0.88, L.w * 0.78);

    if (L.hand) {
      /*
       * **手掌**：一块**比手臂宽近两倍**的扁块。
       * 这一块是"手"和"须"的分水岭——没有掌，前臂就是一根须。
       */
      const dx = L.x1 - L.ex, dy = L.y1 - L.ey;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len, uy = dy / len;
      const nx = -uy, ny = ux;
      const pw = L.w * 1.55;     // 掌宽（横向）——1.9 太张，像枫叶
      const ph = L.w * 0.95;     // 掌长（沿手臂方向）
      lump(ctx, [
        [L.x1 + nx * pw * 0.5, L.y1 + ny * pw * 0.5],
        [L.x1 + ux * ph * 0.5 + nx * pw * 0.34, L.y1 + uy * ph * 0.5 + ny * pw * 0.34],
        [L.x1 + ux * ph * 0.5 - nx * pw * 0.34, L.y1 + uy * ph * 0.5 - ny * pw * 0.34],
        [L.x1 - nx * pw * 0.5, L.y1 - ny * pw * 0.5],
      ], baseCol, 'rgba(58,16,24,0.5)');

      /*
       * **三根短指**：只画 3 根、长度 = 掌宽的 0.45 倍。
       * 一根大小下五根指头是糊的，三根刚好读成"手指"。
       */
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
   * ④ 断口：**两处"长到一半就停了"**
   *
   * 这一条是"增生"最直白的证据：不是所有地方都长完了。
   * 断口画成一小圈更暗的红（新长出来的肉芽是暗的，不是亮的）。
   */
  for (const [cx, cy, r] of [[4.6, -5.2, 0.8], [-7.6, -12.8, 0.6]] as const) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(74,22,30,0.85)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.55, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(122,36,46,0.9)';
    ctx.fill();
  }

  /*
   * ⑤ 身上几处裂口：**能看到里面的东西**（血肉是"活的死肉"）
   *
   * 裂口给一道更亮的红——这是这个兵种唯一的"发光"，
   * 表示它里面还在动。位置分散，不要在正中（正中读成"伤口"）。
   */
  for (const [cx, cy, rx, ry, rot] of [
    [-1.4, -7.0, 1.7, 0.6, 0.25],
    [2.2, -12.0, 1.3, 0.5, -0.4],
    [-2.8, -4.6, 1.1, 0.45, 0.1],
  ] as const) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, rot, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(58,16,24,0.8)';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * 0.66, ry * 0.5, rot, 0, Math.PI * 2);
    ctx.fillStyle = BLOOD.glow;
    ctx.fill();
    /* 最里面一点更亮（血在里面） */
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
  /* ① 心跳：缩放 + 一点位移（心跳不是原地缩放，是整个往上顶一下） */
  const beat = Math.sin((t / 3.7) * TAU);
  const beatScale = 1 + beat * 0.08;
  const beatLift = beat * 0.35;
  /* ② 亮度：不同频，所以不是"一鼓一亮" */
  const pulse = 0.85 + Math.sin((t / 2.9) * TAU + 1.1) * 0.15;
  /* ③ 肉壳微胀 */
  const shell = 1 + Math.sin((t / 5.3) * TAU + 2.2) * 0.015;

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
  ctx.translate(0.2, -6.4 + beatLift);
  /* 核外一圈很淡的光：**它自己会发亮**，这是"顶点"的分量 */
  {
    const g = ctx.createRadialGradient(0, 0, 0.6, 0, 0, 5.4 * beatScale);
    g.addColorStop(0, `rgba(226,96,100,${(0.55 * pulse).toFixed(3)})`);
    g.addColorStop(0.5, `rgba(190,54,64,${(0.26 * pulse).toFixed(3)})`);
    g.addColorStop(1, 'rgba(150,32,44,0)');
    ctx.beginPath();
    ctx.ellipse(0, 0, 5.4 * beatScale, 5.4 * beatScale, 0, 0, TAU);
    ctx.fillStyle = g;
    ctx.fill();
  }
  /* 核本体：一颗规整的球（**唯一规整的东西**，和外围的肉形成对比） */
  ctx.beginPath();
  ctx.ellipse(0, 0, 3.0 * beatScale, 2.8 * beatScale, 0, 0, TAU);
  ctx.fillStyle = BLOOD.glow;
  ctx.fill();
  /* 球的暗边：读"这是个球" */
  ctx.beginPath();
  ctx.ellipse(0, 0, 3.0 * beatScale, 2.8 * beatScale, 0, 0, TAU);
  ctx.strokeStyle = 'rgba(90,20,30,0.55)';
  ctx.lineWidth = 0.6;
  ctx.stroke();
  /* 球内：亮芯 + 暗处的血管（核不是一块纯色） */
  ctx.beginPath();
  ctx.ellipse(-0.7, -0.7, 1.5 * beatScale, 1.2 * beatScale, -0.3, 0, TAU);
  ctx.fillStyle = `rgba(255,168,160,${(0.7 * pulse).toFixed(3)})`;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(1.2, 0.9, 1.1 * beatScale, 0.8 * beatScale, 0.4, 0, TAU);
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
   * 肉壳的形状：**不能是个蛋**（第一版就是个光滑的红蛋，像果子）。
   * 要给它几处**往外鼓的凸起**和**内凹**——肉是长出来的，不是吹出来的。
   */
  /*
   * 肉壳**压扁贴地**：上沿在 -12 一带（不是 -16.6），下沿一直铺到 -0.6。
   * 宽度保持（它是一团宽的东西），高度砍掉三分之一。
   */
  lump(ctx, [
    [-4.6 * shell, -3.0], [-6.4 * shell, -6.2], [-5.8 * shell, -9.6],
    [-4.2 * shell, -11.6], [-1.6 * shell, -12.6], [1.4 * shell, -12.4],
    [3.8 * shell, -11.0], [5.8 * shell, -8.6], [6.4 * shell, -5.6],
    [5.0 * shell, -2.4], [2.6 * shell, -0.6], [-1.2, -0.4],
  ], BLOOD.body, 'rgba(58,16,24,0.55)');
  /* 三处凸起（像肉瘤）：读"这团肉不平" */
  blob(ctx, -5.0, -9.4, 1.9, 1.5, BLOOD.body, 0.9, 0.5);
  blob(ctx, 4.6, -9.8, 1.6, 1.3, BLOOD.body, 0.85, 0.5);
  blob(ctx, -3.8, -4.2, 1.7, 1.2, BLOOD.body, 0.8, 0.5);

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
  blob(ctx, 0.6, -8.8, 3.8, 1.4, BLOOD.body, 0.92, 0.5);
  /* 下沿压一片（盖掉底部 1/3） */
  blob(ctx, 0.4, -4.0, 4.0, 1.4, BLOOD.body, 0.92, 0.5);

  /*
   * **核的边缘重新勾勒一圈**：这一圈是"嵌"的关键。
   * 它不是发光的，是一道**暗红**——肉和核的交界处。
   * 有了这道暗线，读者才知道"下面这个东西是硬的、有边界的"。
   */
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0.2, -6.4, 3.05 * beatScale, 2.86 * beatScale, 0, 0, TAU);
  ctx.strokeStyle = 'rgba(58,12,20,0.62)';
  ctx.lineWidth = 0.7;
  ctx.stroke();
  ctx.restore();

  /* 缝里透出的光：一条横向的亮（比核本体更亮，因为它在"漏"） */
  {
    const g = ctx.createRadialGradient(0.2, -6.4, 0.4, 0.2, -6.4, 3.8 * beatScale);
    g.addColorStop(0, `rgba(255,164,150,${(0.62 * pulse).toFixed(3)})`);
    g.addColorStop(0.55, `rgba(230,96,98,${(0.26 * pulse).toFixed(3)})`);
    g.addColorStop(1, 'rgba(190,54,64,0)');
    ctx.beginPath();
    ctx.ellipse(0.2, -6.4, 4.2 * beatScale, 2.1 * beatScale, 0, 0, TAU);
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
