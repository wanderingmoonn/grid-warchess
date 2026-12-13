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
  const pools: ReadonlyArray<readonly [number, number, number, number, number]> = [
    // [cx, cy, rx, ry, alpha]
    [0.0, 0.0, 9.4, 3.6, 0.34],
    [-2.6, 0.8, 5.4, 2.4, 0.52],
    [2.2, -0.6, 4.8, 2.2, 0.48],
    [-0.6, -1.4, 4.2, 1.9, 0.58],
    [1.0, 1.2, 3.6, 1.6, 0.44],
  ];
  for (const [cx, cy, rx, ry, a] of pools) {
    blob(ctx, cx, cy, rx, ry, BLOOD.body, a, 0.62);
  }

  /* ③ 血里更亮的几处（读"还有东西在里面流动"，不是一坨死色） */
  ctx.save();
  ctx.globalAlpha *= 0.8;
  blob(ctx, -1.8, -0.4, 2.4, 1.0, BLOOD.glow, 0.30, 0.5);
  blob(ctx, 1.6, 0.6, 1.8, 0.8, BLOOD.glow, 0.24, 0.5);
  ctx.restore();

  /*
   * ④ **朝向：伸出去的果冻触**
   *
   * 位置在右前方（朝右 = 面朝方向，由 `opts.facing` 镜像）。
   * 三段的形状：
   *   根部（粗、埋进血里）→ 中段（略下垂）→ 圆头（最亮、最透）
   *
   * 微下垂很重要：直挺挺伸出去像"一根棍"，垂一点才是**软的东西被拖出来**。
   */
  /* 中段：一条从血里被拉出来的胶体 */
  const g1 = ctx.createLinearGradient(-0.6, -0.4, 5.6, 1.8);
  g1.addColorStop(0, 'rgba(122,36,48,0.92)');
  g1.addColorStop(0.55, 'rgba(160,66,78,0.86)');
  g1.addColorStop(1, 'rgba(190,104,112,0.80)');
  ctx.beginPath();
  ctx.moveTo(-1.2, -1.2);
  ctx.quadraticCurveTo(2.2, -1.6, 4.6, 0.6);
  ctx.quadraticCurveTo(5.4, 1.6, 4.4, 2.0);
  ctx.quadraticCurveTo(2.4, 1.6, -0.2, 1.6);
  ctx.closePath();
  ctx.fillStyle = g1;
  ctx.fill();

  /* 圆头：果冻的"头"，半透明 + 内反光 */
  blob(ctx, 5.2, 1.4, 1.9, 1.7, BLOOD.light, 0.72, 0.5);
  /* 内部的亮芯：果冻的读法全靠这一块（半透明的东西里面有一点亮的） */
  ctx.save();
  ctx.globalAlpha *= 0.9;
  ctx.beginPath();
  ctx.ellipse(5.0, 1.0, 0.9, 0.72, -0.3, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(226,168,168,0.55)';
  ctx.fill();
  ctx.restore();
  /* 头顶一点高光（这一小点是"湿/胶"的关键） */
  ctx.beginPath();
  ctx.ellipse(4.6, 0.5, 0.42, 0.28, -0.4, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,226,222,0.72)';
  ctx.fill();

  /*
   * ⑤ 触手根部：**必须和那一滩融在一起**
   *
   * 不加这一层，触手就是"插在血上的一根东西"（读成两件物体）。
   * 用两团和主体同色的渐变盖在接缝上，让"液面"在触手根部鼓一下。
   */
  blob(ctx, -0.4, 0.2, 2.6, 1.6, BLOOD.body, 0.62, 0.6);
  blob(ctx, 0.4, 0.6, 1.8, 1.1, BLOOD.body, 0.5, 0.6);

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
  const limbs: ReadonlyArray<{
    /** 起点（在肉块上） */ x0: number; y0: number;
    /** 终点 */ x1: number; y1: number;
    /** 根部宽度 */ w: number;
    /** 是否带手掌 */ hand: boolean;
    /** 亮度：0 = 最暗（远的） */ lit: number;
  }> = [
    /* ——— 远的（暗） ——— */
    // 左后：一只从背后伸出去的短手（只长了一半，没有手掌）
    { x0: -4.0, y0: -10.8, x1: -7.4, y1: -12.6, w: 1.5, hand: false, lit: 0.12 },
    // 右上：往上举的一只
    { x0: 3.4, y0: -11.6, x1: 6.2, y1: -15.4, w: 1.4, hand: true, lit: 0.18 },
    // 左中：横着伸出的一只
    { x0: -4.6, y0: -8.0, x1: -7.8, y1: -6.2, w: 1.6, hand: true, lit: 0.22 },
    /* ——— 近的（亮） ——— */
    // 右肩这只**是"本来那个人"的手**（唯一位置合理的一只，锚点）
    { x0: 4.2, y0: -11.0, x1: 7.0, y1: -6.6, w: 2.0, hand: true, lit: 0.78 },
    // 下方：从腰侧长出来的一只，往下垂
    { x0: 1.6, y0: -5.4, x1: 3.6, y1: -1.4, w: 1.7, hand: true, lit: 0.62 },
    // 左上：一只朝前伸的（和右肩那只**朝同一个方向**——增生不管对称）
    { x0: -3.6, y0: -12.4, x1: -5.6, y1: -8.2, w: 1.3, hand: true, lit: 0.55 },
    // 正前：一截只有上臂、断口的（长到一半停了）
    { x0: 2.4, y0: -9.0, x1: 4.8, y1: -4.2, w: 1.2, hand: false, lit: 0.44 },
  ];

  for (const L of limbs) {
    const dx = L.x1 - L.x0, dy = L.y1 - L.y0;
    const len = Math.hypot(dx, dy) || 1;
    /* 垂直于肢体的方向，用来给根部画宽度 */
    const px = (-dy / len) * L.w * 0.5, py = (dx / len) * L.w * 0.5;
    /*
     * 颜色按 `lit` 在"暗肉 → 亮肉"之间取。
     * 远的（lit 小）用 `BLOOD.dark` 一带，近的接近 `BLOOD.light`。
     */
    const a = Math.min(0.96, 0.55 + L.lit * 0.45);
    lump(ctx, [
      [L.x0 - px, L.y0 - py], [L.x0 + px, L.y0 + py],
      [L.x1 + px * 0.72, L.y1 + py * 0.72], [L.x1 - px * 0.72, L.y1 - py * 0.72],
    ], L.lit > 0.5 ? BLOOD.light : BLOOD.body, 'rgba(58,16,24,0.45)');
    ctx.globalAlpha *= 1;
    void a;

    /* 手掌：一团比手肘宽的肉（手指不做——一格大小下手指数不出来） */
    if (L.hand) {
      blob(ctx, L.x1, L.y1, L.w * 0.85, L.w * 0.72,
        L.lit > 0.5 ? BLOOD.light : BLOOD.body, 0.9, 0.5);
      /* 手掌上一点亮（肉的湿润感） */
      if (L.lit > 0.5) {
        ctx.beginPath();
        ctx.ellipse(L.x1 - L.w * 0.2, L.y1 - L.w * 0.25, L.w * 0.32, L.w * 0.22, 0, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(214,150,152,0.5)';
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
  for (const [cx, cy, r] of [[4.8, -4.2, 0.85], [-7.4, -12.6, 0.62]] as const) {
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

  /* ② 核（先画，等下会被肉壳盖住一部分） */
  ctx.save();
  ctx.translate(0.2, -9.0 + beatLift);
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
  lump(ctx, [
    [-3.2 * shell, -4.4], [-5.8 * shell, -7.4], [-5.2 * shell, -11.6],
    [-4.4 * shell, -13.2], [-2.4 * shell, -15.4], [-0.2, -16.6],
    [2.0 * shell, -16.0], [4.4 * shell, -13.6], [5.6 * shell, -11.0],
    [6.2 * shell, -8.4], [4.6 * shell, -5.4], [3.2 * shell, -2.8], [0.2, -2.4],
  ], BLOOD.body, 'rgba(58,16,24,0.55)');
  /* 三处凸起（像肉瘤）：读"这团肉不平" */
  blob(ctx, -4.6, -12.4, 1.8, 1.6, BLOOD.body, 0.9, 0.5);
  blob(ctx, 4.2, -13.2, 1.5, 1.4, BLOOD.body, 0.85, 0.5);
  blob(ctx, -3.4, -5.8, 1.6, 1.3, BLOOD.body, 0.8, 0.5);

  /* 肉壳的受光（左上） */
  blob(ctx, -3.0, -12.2, 3.0, 2.6, BLOOD.light, 0.5, 0.45);
  blob(ctx, 2.8, -11.0, 2.4, 2.0, BLOOD.light, 0.35, 0.5);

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
  blob(ctx, 0.6, -11.6, 3.8, 1.5, BLOOD.body, 0.92, 0.5);
  /* 下沿压一片（盖掉底部 1/3） */
  blob(ctx, 0.4, -6.6, 4.0, 1.5, BLOOD.body, 0.92, 0.5);

  /*
   * **核的边缘重新勾勒一圈**：这一圈是"嵌"的关键。
   * 它不是发光的，是一道**暗红**——肉和核的交界处。
   * 有了这道暗线，读者才知道"下面这个东西是硬的、有边界的"。
   */
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(0.2, -9.0, 3.05 * beatScale, 2.86 * beatScale, 0, 0, TAU);
  ctx.strokeStyle = 'rgba(58,12,20,0.62)';
  ctx.lineWidth = 0.7;
  ctx.stroke();
  ctx.restore();

  /* 缝里透出的光：一条横向的亮（比核本体更亮，因为它在"漏"） */
  {
    const g = ctx.createRadialGradient(0.2, -9.0, 0.4, 0.2, -9.0, 3.8 * beatScale);
    g.addColorStop(0, `rgba(255,164,150,${(0.62 * pulse).toFixed(3)})`);
    g.addColorStop(0.55, `rgba(230,96,98,${(0.26 * pulse).toFixed(3)})`);
    g.addColorStop(1, 'rgba(190,54,64,0)');
    ctx.beginPath();
    ctx.ellipse(0.2, -9.0, 4.2 * beatScale, 2.1 * beatScale, 0, 0, TAU);
    ctx.fillStyle = g;
    ctx.fill();
  }

  /*
   * ⑤ 缠在肉壳外的血丝（"血肉结晶"的"丝"，也强化"这是个活物"）
   *
   * 三根，从壳的边缘绕出去一点，**起点在壳外**（不能穿壳，骨系踩过）。
   */
  for (const [x0, y0, cx, cy, x1, y1, w] of [
    [-5.0, -12.0, -7.6, -10.0, -7.0, -6.4, 0.7],
    [5.4, -12.6, 8.0, -11.0, 7.2, -7.2, 0.62],
    [-4.2, -5.2, -6.2, -2.6, -4.4, -0.6, 0.5],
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
  blob(ctx, 3.0, -3.0, 2.2, 1.7, BLOOD.light, 0.6, 0.5);
  blob(ctx, 3.4, -2.2, 1.4, 1.0, BLOOD.body, 0.7, 0.55);

  ctx.restore();
}
