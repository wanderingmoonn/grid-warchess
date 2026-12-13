/**
 * 黑暗动乱扩展 · 骨系三兵。
 *
 * ── 这一套要读成什么 ──────────────────────────────────────────────
 *
 * 设计原文在 `src/core/dark-turmoil-packs.ts`：
 *   骸骨：一具被驱动的骨架。慢、近战、会吞血肉长成尸骸。
 *   尸骸：拼装物。中程、溅射 1、会吞暗影长成不详、死了还掉零件。
 *   不详：残次品。会飞、会跳、杀了东西还要现场拼出一支小队。
 *
 * ⚠️ **原来这里写的是"骨系的读法只有一个字：歪"，2026-12-13 作者否决了**：
 * 「不要歪，就正常站立。」
 *
 * 三件靠**拼装的材料**区分，不靠姿态：
 *   骸骨 = 干净的骨（一具完整骨架）
 *   尸骸 = 骨上挂肉（用血系的特点）
 *   不详 = 骨 + 肉 + 影拼在一起（用影系的特点）
 *
 * 靠姿态区分会变成"三个歪法不同的骷髅"；靠材料区分才是"一具 / 半具挂肉 / 拼坏的一台"。
 *
 * ── 2026-12-13 第二版：比例和姿态**照抄现成的骷髅兵** ──────────────
 *
 * 用户原话：「身体比例相关应该可以直接抄标准人体，其他部分的美术资源
 * 应该有可以直接抄的身体姿态，这些东西应该都不需要自己重新搞一套。」
 *
 * 第一版我自己拍了一套关节高度、按想象画躯干和腿，结果大头、宽胸、短腿，
 * 还得靠 1.35 倍缩放硬撑到和修士一样高。**全删了。**
 *
 * 现在照抄 `angled-units-fantasy-era2a.ts` 的 `drawSkeletonWarrior` 坐标 ——
 * 仓库里本来就有一个骷髅兵（奇幻时代 2 级），那就是标准人体：
 *
 *     脚底   0            胯 -7.8        肩 -14.8      头中心 -17.4
 *     肋骨笼 -14.8 ~ -10.2（**半宽只有 2.2**）
 *     头颅   高 3.4、半宽 1.8，两个眼窝各 0.85×0.75
 *     腿     胯 ±1.3 → 脚 ±2.0（细骨，没有脚掌）
 *
 * 修这一版踩实的两个数字：
 *   · **肋骨笼是 ±2.2，不是 ±3.4**。第一版把三条横骨拉到 ±3.4，
 *     白杠横穿整个身子，读起来是夹板/绷带，不像胸腔。
 *     用户原话：「胸腔用三条横杠就行了，现在的问题是太长了」。
 *   · **不要放大**。那个骷髅兵本来就是标准尺寸，放大就比修士高一头。
 */
import type { AngledUnitPaintOpts } from '../angled-units.ts';
import { BONE, CORRUPT, EDGE, EDGE_SOFT } from './palette.ts';

/**
 * 画一个多边形。
 *
 * ⚠️ **不要 import `cultivation/parts.ts` 的 `poly`**（2026-12-13 踩）。
 *
 * 那个文件会把 `cultivation/*` 整条依赖链（含 `angled-units.ts`）一起拉进来，
 * 打包器因此把 `angled-units.ts` **复制成独立 chunk**——
 * 于是 `registerAngledUnitArt` 注册进 A 副本、`paintAngledUnit` 查 B 副本，
 * 扩展兵种全部退化成白卡片，**一行报错都没有**。
 * （实测：`dist/assets/` 里因此出现 21 个带 `bone-skeleton` 的重复块。）
 *
 * 十行的东西，抄一份比踩一次坑便宜。
 */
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
  /* `'none'` 必须显式判掉：canvas 不接受它，赋值会被静默忽略，沿用上一次的颜色。 */
  if (fill !== undefined && fill !== 'none') {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke !== undefined && stroke !== 'none') {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lw;
    ctx.stroke();
  }
}

/* ───────────────────────────── 标准人体 ───────────────────────────── */

/**
 * 标准人体坐标 —— **逐行照抄 `drawSkeletonWarrior`**（fantasy-era2a.ts:677）。
 *
 * 这几行是"和全场所有兵站在一个水平线上"的唯一保证。
 * 要改身材就改这里，别在各个零件里各自拍数字。
 */
const SK = {
  /** 脚底 */
  foot: 0,
  /** 胯（腿根） */
  hip: -7.8,
  /** 骨盆下沿 */
  pelvisBot: -5.8,
  /** 肩线 */
  chest: -14.8,
  /** 胸腔下沿 */
  ribBot: -10.2,
  /** 头中心 */
  headY: -17.4,
  /** 肋骨笼半宽 —— **±2.2。第一版写成 ±3.4，就成夹板了。** */
  ribHalf: 2.2,
} as const;

/* ───────────────────────────── 骸骨 ───────────────────────────── */

/**
 * 骸骨：一具被驱动的骨架。
 *
 * ── 怎么画才像"骨架"而不是"骷髅兵" ────────────────────────────────
 *
 * 修真包踩过第 8 条：**一格大小别画需要认细节的形态**。骨头缩到 15 像素
 * 就是一坨白，所以不画逐根肋条——**脊柱 + 三条横骨**，横骨之间留缝，
 * 缝才是"空"。横骨不能宽过肋骨笼（±2.2），宽了就是绷带。
 *
 * 三处身份标志，少一个就读成"穿白衣服的人"：
 *   ① **头骨有两个黑洞眼**（不是一条眼线）
 *   ② **手是爪**（三根骨，不是手掌）
 *   ③ **腿只有骨头，没有脚掌**（脚是尖的）
 *
 * 姿态：**歪**。肩膀一高一低、头偏到一侧、左手垂右手伸。
 * 这不是"画歪了"，这是设计——但**歪的是姿态，不是骨架比例**。
 */
export function paintBoneSkeleton(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  ctx.save();
  /* ⚠️ 自定义画笔必须自己做 translate + scale（核心不会替你摆位置）。 */
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  if (opts.dim) ctx.globalAlpha = 0.72;

  ctx.scale(opts.facing, 1);

  /*
   * 整体放大 1.12 倍（用户 2026-12-13：「骨架可以稍微大一些」）。
   *
   * 为什么需要：骨架没有袍子撑宽度，只有关节坐标，站在同一格里
   * 比带袍子的修士小一圈。这是**唯一**允许的缩放——比例仍是照抄的，
   * 只是把整体尺寸抬到和修士同量级。再多就"比修士高一头"了。
   */
  ctx.scale(1.12, 1.12);

  /* 整体微倾 4°。**只倾斜，不缩放**——比例照抄标准人体。 */
  ctx.rotate(-0.07);

  /*
   * ── ⓪ 贴身暗红底光（先画，垫在整个人后面）────────────────────
   *
   * 这是"新鲜"版加的一层：**沿轮廓外面一圈暗红**，
   * 让整个人看起来裹在一团还没散的黑红里。
   *
   * ⚠️ 不能用 `shadowBlur`（修真包那套发光壳）：那是"发光"，
   * 会在草地上铺开一大片暖色，读成"神圣/治疗"。
   * 这里用**几个错开的椭圆**堆出来的"脏"暗红——它不均匀，
   * 像烟贴着人，不像灯照着人。
   */
  ctx.save();
  /*
   * ⚠️ **用径向渐变，不用纯色椭圆**（2026-12-13）。
   *
   * 第一版是三个纯色椭圆叠起来，边缘是硬的——在肩膀和胯那里
   * 留下两圈明显的"圆边"，像贴了三张贴纸。
   *
   * 渐变到 0 才是"烟贴着人"：中心有一点，往外自己散掉，没有边界。
   * 三个渐变错开摆放，互相不重合，合起来是不均匀的一团（"脏"）。
   */
  for (const [cx, cy, rx, ry, a] of [
    [0.2, SK.chest + 3.4, 6.2, 8.8, 0.20],
    [-1.4, SK.chest + 0.6, 4.6, 6.2, 0.15],
    [1.6, SK.hip - 2.4, 4.2, 5.2, 0.13],
  ] as const) {
    const g = ctx.createRadialGradient(cx, cy, 0.5, cx, cy, Math.max(rx, ry));
    g.addColorStop(0, `rgba(158,32,24,${a})`);
    g.addColorStop(0.55, `rgba(140,26,22,${a * 0.55})`);
    g.addColorStop(1, 'rgba(120,20,18,0)');
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
  }
  ctx.restore();

  const bone = BONE.body;
  const boneDark = BONE.dark;
  const boneLit = BONE.light;
  /*
   * 脊柱节之间那几粒——**黑红，不用脏绿**（2026-12-13 改）。
   * 全身只能有一个能量色：绿+红同时出现，读起来是"发霉的骨头"，
   * 不是"被黑暗力量驱使"。绿留给后面的诡异系（`ROT`）。
   */

  /* ── ① 影子（贴地，先画） ───────────────────────────────────── */
  ctx.beginPath();
  ctx.ellipse(0.4, 0.4, 4.6, 1.7, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(22,18,14,0.34)';
  ctx.fill();

  /* ── ② 腿骨 ─────────────────────────────────────────────────
   *
   * **照抄标准人体的一根直线**（`drawSkeletonWarrior` 第 681~684 行）：
   *     胯 -1.3 → 脚 -2.0，一根细骨，没有膝盖、没有脚掌。
   *
   * ⚠️ 第一版把它拆成"大腿 + 小腿 + 膝盖骨"，而且脚拉到 ±3.15——
   * 标准人体的脚只比胯宽 0.7，我宽了 3 倍，两条腿劈成大八字。
   * 用户那句话的意思就是这个：**别自己搞一套，照抄**。
   *
   * 唯一保留的改动：左脚比标准再偏 0.25（完全对称就"端正"了，那不是骨系）。
   */
  /*
   * 腿根给到 ±1.9（骨盆下沿是 ±2.25）——比标准人宽一点点，
   * 因为我们的骨盆下沿压了一道暗边，腿根太细会被它吞掉上半截、
   * 看起来像"腿从骨盆下面断开"（2026-12-13 第三版撞上）。
   */
  poly(ctx, [
    [-1.9, SK.hip + 0.2], [-0.9, SK.hip + 0.2],
    [-2.3, SK.foot - 0.1], [-2.9, SK.foot - 0.5],
  ], bone, EDGE, 0.5);
  poly(ctx, [
    [0.9, SK.hip + 0.2], [1.9, SK.hip + 0.2],
    [2.05, SK.foot - 0.1], [1.35, SK.foot - 0.5],
  ], boneLit, EDGE, 0.5);

  /* ── ③ 骨盆（照抄：±2.2，下沿 -5.8） ──────────────────────────
   *
   * ⚠️ 标准人体在这里填的是 `pal.mid`（**阵营腰布**），不是骨色。
   * 第一版我填成骨白，读起来是"穿了一条白短裤"，把腿从身上切断了。
   * 这个包没有阵营腰布，所以填**中间调的骨**，再压一道下沿的暗边。
   */
  poly(ctx, [[-2.2, SK.hip - 0.8], [2.1, SK.hip - 0.7],
    [2.35, SK.pelvisBot], [-2.25, SK.pelvisBot - 0.2]], bone, EDGE, 0.48);
  /* 骨盆左半亮一档（光源在左上） */
  poly(ctx, [[-2.0, SK.hip - 0.6], [0.1, SK.hip - 0.6],
    [0.0, SK.pelvisBot - 0.2], [-2.05, SK.pelvisBot - 0.3]], boneLit);
  /* 一道下沿暗边，让骨盆有厚度（不是一块贴片） */
  poly(ctx, [[-2.25, SK.pelvisBot - 0.45], [2.35, SK.pelvisBot - 0.25],
    [2.35, SK.pelvisBot], [-2.25, SK.pelvisBot - 0.2]], boneDark);

  /* ── ④ 脊柱：胯 → 肩（照抄：一条实心竖骨，往前倾一点） ────────── */
  const lean = 0.5;
  poly(ctx, [
    [-0.5, SK.hip - 0.6], [0.5, SK.hip - 0.6],
    [lean + 0.55, SK.chest], [lean - 0.55, SK.chest],
  ], boneDark, EDGE, 0.5);
  /* 脊柱上的节：三个小方块，读"一节一节的" */
  for (let i = 0; i < 3; i += 1) {
    const t = i / 2;
    const y = SK.hip - 1.8 - t * 4.6;
    const x = lean * t;
    ctx.fillStyle = CORRUPT.body;
    ctx.fillRect(x - 0.36, y, 0.72, 0.48);
    ctx.fillStyle = CORRUPT.light;
    ctx.fillRect(x - 0.12, y + 0.12, 0.24, 0.22);
  }

  /* ── ⑤ 胸腔：**一整块亮骨 + 两道横缝** ──────────────────────
   *
   * ⚠️ 这一处照抄标准人体（`drawSkeletonWarrior` 第 693~695 行）：
   *     一块 `boneLit` 的梯形（±2.2，上沿 -14.8、下沿 -10.2）
   *     + 两道 `edgeSoft` 的细横线当肋缝
   *
   * 第一版画的是"三条白杠"浮在暗底上，读起来是夹板/绷带——
   * 因为**白杠之间的暗底比骨头还显眼**。正确的做法相反：
   * **骨头是实的、亮的，空隙只是缝**。
   *
   * 用户只要求"三条横杠"，这里给**三条缝**（缝才是肋骨之间的空），
   * 骨头本体是一整块，所以：一块亮骨 + 三道暗缝。
   */
  poly(ctx, [
    [-SK.ribHalf + lean, SK.chest + 0.2], [SK.ribHalf - 0.1 + lean, SK.chest + 0.3],
    [SK.ribHalf - 0.4, SK.ribBot], [-SK.ribHalf + 0.35, SK.ribBot - 0.2],
  ], boneLit, EDGE, 0.5);
  /* 三道肋缝：越往下越宽（胸腔下沿最宽） */
  for (const [y, half] of [[-13.4, 1.7], [-12.0, 1.85], [-10.9, 1.95]] as const) {
    const x = lean * ((y - SK.hip) / (SK.chest - SK.hip));
    ctx.beginPath();
    ctx.moveTo(x - half, y);
    ctx.lineTo(x + half, y);
    ctx.strokeStyle = EDGE_SOFT;
    ctx.lineWidth = 0.55;
    ctx.stroke();
  }
  /* 胸腔右半压暗（光源在左上），否则一整块白板 */
  poly(ctx, [
    [SK.ribHalf * 0.2 + lean, SK.chest + 0.25], [SK.ribHalf - 0.15 + lean, SK.chest + 0.3],
    [SK.ribHalf - 0.5, SK.ribBot], [SK.ribHalf * 0.2, SK.ribBot - 0.1],
  ], bone);

  /* ── ⑥ 锁骨 + 肩（**一高一低**，歪） ─────────────────────────── */
  poly(ctx, [
    [-2.4 + lean, SK.chest + 0.5], [2.5 + lean, SK.chest - 0.7],
    [2.4 + lean, SK.chest + 0.1], [-2.3 + lean, SK.chest + 1.2],
  ], boneLit, EDGE, 0.48);
  /* 肩关节：两个圆疙瘩 */
  ctx.beginPath(); ctx.arc(-2.5 + lean, SK.chest + 0.8, 0.82, 0, Math.PI * 2);
  ctx.fillStyle = boneDark; ctx.fill();
  ctx.strokeStyle = EDGE; ctx.lineWidth = 0.48; ctx.stroke();
  ctx.beginPath(); ctx.arc(2.5 + lean, SK.chest - 0.3, 0.82, 0, Math.PI * 2);
  ctx.fillStyle = bone; ctx.fill();
  ctx.strokeStyle = EDGE; ctx.lineWidth = 0.48; ctx.stroke();

  /* ── ⑦ 左臂：垂着（照抄骷髅兵的骨臂，两截细骨） ──────────────── */
  poly(ctx, [
    [-2.6 + lean, SK.chest + 1.4], [-1.95 + lean, SK.chest + 1.85],
    [-2.3, SK.chest + 5.6], [-2.95, SK.chest + 5.35],
  ], bone, EDGE, 0.45);
  poly(ctx, [
    [-2.95, SK.chest + 5.35], [-2.3, SK.chest + 5.6],
    [-2.85, SK.chest + 9.0], [-3.5, SK.chest + 8.8],
  ], boneDark, EDGE, 0.45);

  /* ── ⑧ 右臂：伸出去抓（进攻姿态，也是和修士"垂手"最大的差别）──── */
  poly(ctx, [
    [2.5 + lean, SK.chest - 0.3], [3.05 + lean, SK.chest + 0.35],
    [5.1, SK.chest + 2.5], [4.45, SK.chest + 3.05],
  ], bone, EDGE, 0.48);
  poly(ctx, [
    [4.45, SK.chest + 3.05], [5.1, SK.chest + 2.5],
    [6.4, SK.chest + 2.15], [6.15, SK.chest + 2.95],
  ], bone, EDGE, 0.48);
  /* 爪：三根骨，散开（不是手掌）。**长度别超过 2.0**，长了像三根筷子。 */
  const clawX = 6.3, clawY = SK.chest + 2.5;
  for (const [dx, dy, len] of [[0.45, -1.05, 1.55], [1.0, -0.05, 1.85], [0.6, 0.9, 1.55]] as const) {
    poly(ctx, [
      [clawX + dx - 0.22, clawY + dy - 0.22],
      [clawX + dx + 0.22, clawY + dy + 0.22],
      [clawX + dx * 1.3 + len * 0.42, clawY + dy * 1.3],
    ], boneLit, EDGE_SOFT, 0.38);
  }

  /* ── ⑨ 头骨（照抄骷髅兵：高 3.4、半宽 1.8） ──────────────────
   * 六边形颅骨 + 两个黑眼窝 + 齿颌。**没有皮肤暗面、没有嘴型**——
   * 骨头上不该有"脸色"。 */
  const hx = lean * 1.1;
  const hy = SK.headY;
  /* 颈骨：一小节，比修士的脖子细 */
  poly(ctx, [[hx - 0.48, hy + 1.55], [hx + 0.48, hy + 1.55],
    [hx + 0.6, SK.chest + 0.4], [hx - 0.6, SK.chest + 0.4]], boneDark, EDGE, 0.42);
  /* 颅骨 */
  poly(ctx, [
    [hx - 1.75, hy - 1.5], [hx + 1.55, hy - 1.5], [hx + 1.85, hy + 0.3],
    [hx + 1.1, hy + 1.9], [hx - 1.0, hy + 1.9], [hx - 1.8, hy + 0.4],
  ], boneLit, EDGE, 0.52);
  /* 右侧暗面（光源左上） */
  poly(ctx, [[hx + 0.42, hy - 1.32], [hx + 1.45, hy - 1.32],
    [hx + 1.75, hy + 0.3], [hx + 1.05, hy + 1.75], [hx + 0.46, hy + 1.75]],
    bone, EDGE_SOFT, 0.32);
  /* 两个眼窝：**整窝烧红**（2026-12-13 第二版，按"刚点化"加强）。
   *
   * 上一版只给一道暗红 + 小亮芯，克制得像"快要熄灭"。
   * 用户澄清骨系是**新鲜**的污染，所以眼窝可以直接读成"里面在烧"：
   * 黑底只留一圈边，红占满，亮芯放到 0.34 宽。
   *
   * 但**仍然不画成"发光的红灯泡"**——外圈必须是黑的，
   * 光是从眼窝里透出来的，不是眼睛本身在发光。 */
  for (const ex of [hx - 0.5, hx + 0.8]) {
    /* 黑框（只是一圈边，宽度 0.85 / 0.78 不动） */
    ctx.fillStyle = '#0a0806';
    ctx.fillRect(ex - 0.42, hy - 0.5, 0.85, 0.78);
    /* 暗红铺满内部 */
    ctx.fillStyle = CORRUPT.core;
    ctx.fillRect(ex - 0.34, hy - 0.42, 0.69, 0.62);
    ctx.fillStyle = CORRUPT.body;
    ctx.fillRect(ex - 0.3, hy - 0.3, 0.61, 0.46);
    /* 亮芯：0.34 宽，比上一版大一半 */
    ctx.fillStyle = CORRUPT.light;
    ctx.fillRect(ex - 0.17, hy - 0.14, 0.34, 0.24);
  }
  /* 齿颌：四道短竖线（横缝会读成"闭着嘴的人"） */
  ctx.strokeStyle = EDGE_SOFT;
  ctx.lineWidth = 0.38;
  for (const dx of [-0.55, -0.1, 0.35, 0.8]) {
    ctx.beginPath();
    ctx.moveTo(hx + dx, hy + 1.25);
    ctx.lineTo(hx + dx, hy + 1.85);
    ctx.stroke();
  }

  /* ── ⑩ 骨缝里渗出的黑红 ──────────────────────────────────────
   *
   * 这是"被黑暗力量驱使"的主表达，四个位置，**全在骨头的缝隙里**：
   *   脊柱节之间 / 胸腔肋缝 / 骨盆两半之间 / 肩关节缝
   *
   * ⚠️ 必须在骨头**之后**画（画在底下会被骨头盖住），而且要贴缝、
   * 不能糊一整片——糊一片就成了"身上有块红斑"。
   */
  /*
   * ⚠️ 第一版这六个散布的缝**糊成了一片红斑**（横在胸腹之间），
   * 读起来是"被捅了一刀"，不是"骨头里在烧"。
   *
   * 只有三条纠正，而且**每条都窄过 0.2**：
   *   ① **一道竖缝**贴脊柱（从上到下一条线，读"中轴里有东西"）
   *   ② 胸腔只留**一条**横缝（不是两道叠）
   *   ③ 骨盆缝（最短的一条）
   *
   * 大忌是"面积"——黑红一有面积就从"裂缝里的光"变成"血迹"。
   */
  const seams: ReadonlyArray<readonly [number, number, number, number]> = [
    /* 脊柱：**断成三小段**，不是一根通到底的棍子。
     * 一整根读起来是"身体里插了一根红管子"，断开的缝才像"火从缝里冒"。
     * 宽度 0.15 → 0.26（"新鲜"版加粗）。 */
    [lean * 0.28 - 0.13, SK.hip - 2.0, 0.26, 1.15],
    [lean * 0.48 - 0.13, SK.hip - 3.9, 0.26, 1.35],
    [lean * 0.68 - 0.13, SK.chest + 4.2, 0.26, 1.25],
    [lean * 0.78, SK.chest + 2.5, 1.35, 0.28],         // 胸腔一条横缝
    [-0.02, SK.hip - 2.75, 0.24, 0.8],                 // 骨盆缝
    [1.55, -3.55, 0.86, 0.24],                         // 右膝缝
  ];
  for (const [x, y, w, h] of seams) {
    /*
     * ⚠️ 上一版外圈只有 0.26 的透明度，几乎看不见。
     * "新鲜"版把外圈放大到 1.7 倍宽、0.5 透明度——那一圈是"光在渗出来"，
     * 没有它，红线看着像"画上去的"。
     */
    ctx.fillStyle = 'rgba(194,42,28,0.50)';
    ctx.fillRect(x - w * 0.4, y - h * 0.14, w * 1.8, h * 1.28);
    /* 芯：缝本身 */
    ctx.fillStyle = CORRUPT.body;
    ctx.fillRect(x, y, w, h);
    /* 最亮的一道：**整条缝的绝大部分**都亮（上一版只有 36%）。 */
    ctx.fillStyle = CORRUPT.light;
    if (h > w) ctx.fillRect(x + w * 0.2, y + h * 0.14, w * 0.6, h * 0.72);
    else ctx.fillRect(x + w * 0.14, y + h * 0.2, w * 0.72, h * 0.6);
  }

  /* ── ⑪ 身外几缕黑红的烟丝（纠缠感） ──────────────────────────
   *
   * ⚠️ **必须是丝，不是雾、不是光环**。
   * 雾会被读成"身上有一层脏"；光环会被读成"带法术 buff"。
   * 只有**几根细的、往上飘的、断开的东西**才读得出"有什么在缠着它"。
   *
   * 三根丝，都从身体内部某个骨缝出发，往上/往外飘一小段就断。
   */
  /*
   * ⚠️ 第一版这三根的方向是错的：从胸口**往里**弯，看起来像"身上的疤"。
   *
   * 烟丝必须**从轮廓往外、往上**走，末端离开身体——
   * 那是"有什么东西从它身上散出去"，才是"纠缠/驱使"。
   * 起点都在骨缝（贴身），终点全在身体轮廓之外。
   */
  /*
   * ⚠️ **起点必须在轮廓外沿，不能在身体中央**（2026-12-13 第二版）。
   *
   * 前两版都把起点放在胸口（身体中间），于是烟丝**必须穿过躯干**才能飘出去，
   * 画出来是"身上有两个红叉"。现在起点贴在最外缘（肩外 2.6、腰外 2.4），
   * 整根丝都在身体外面——烟是"从身上冒出去"的，不是"从身体里穿出来的"。
   */
  const wisps: ReadonlyArray<readonly [number, number, number, number, number]> = [
    // [起点x, 起点y, 终点x, 终点y, 线宽]
    /*
     * "新鲜"版：**五根、更粗、飘得更远**（上一版三根 / 0.34~0.46）。
     * 刚被点化的东西，黑红是活着的、往外冒的，不是几缕残烟。
     */
    [-2.9 + lean, SK.chest + 0.6, -6.2, SK.chest - 4.6, 0.72],   // 左肩外 → 左上（最长）
    [3.1 + lean, SK.chest + 0.4, 6.4, SK.chest - 3.8, 0.66],     // 右肩外 → 右上
    [-2.4, SK.ribBot + 1.4, -5.4, SK.ribBot + 4.8, 0.54],        // 腰左外 → 左下
    [2.3, SK.ribBot + 0.6, 5.0, SK.ribBot + 2.6, 0.44],          // 腰右外 → 右（略上，避开腿）
    [2.6, SK.headY + 0.4, 4.4, SK.headY - 3.4, 0.46],          // 颅骨右外 → 右上
  ];
  for (const [x0, y0, x1, y1, lw] of wisps) {
    const grad = ctx.createLinearGradient(x0, y0, x1, y1);
    grad.addColorStop(0, 'rgba(255,106,60,1)');      // 根部：最亮的那一档
    grad.addColorStop(0.35, 'rgba(194,42,28,0.78)');
    grad.addColorStop(1, 'rgba(58,10,12,0)');        // 末端散掉
    /*
     * 两段贝塞尔，画成 **S 形**：先往外一甩，再往上收尾。
     *
     * 一段二次曲线怎么调都是"一条弯的线"，读起来像刺。
     * S 形（先外后内）才是烟被风带走的样子。
     */
    const out = Math.sign(x1 - x0) || -1;
    const spanX = Math.abs(x1 - x0);
    const spanY = Math.abs(y1 - y0);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.bezierCurveTo(
      x0 + out * spanX * 0.55, y0 + spanY * 0.10,      // ① 先往外、略往下（根部有重量）
      x0 + out * spanX * 0.55, y1 + spanY * 0.30,      // ② 拉直段
      x1, y1,                                          // ③ 末端
    );
    ctx.strokeStyle = grad;
    ctx.lineWidth = lw;
    ctx.lineCap = 'round';
    ctx.stroke();

    /* 根部加一个很淡的"鼓包"：烟从缝里出来时是最粗的，纯线条看不出粗细变化 */
    ctx.beginPath();
    ctx.arc(x0, y0, lw * 0.9, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(255,106,60,0.80)';
    ctx.fill();
  }

  ctx.restore();
}

/* ───────────────────────────── 尸骸 ───────────────────────────── */

/**
 * 尸骸：**拼装物**。中程、溅射 1、会吞暗影长成不详、死了还掉零件。
 *
 * ── 设定依据（`dark-turmoil-packs.ts` §七）──────────────────────────
 *
 * 「尸骸：拼装物。中程、溅射 1、会吞暗影长成不详、死了还掉零件。」
 * 日志（死亡时）：「尸骸散了架——骨头和血又各自站了起来。」
 *
 * 作者 2026-12-13 定：「拼装物就用之前画的血系和影系的特点来体现」+
 * 「不要歪，就正常站立」。
 *
 * ── 核心判断：**同一套骨架，骨上"挂"着血肉** ──────────────────────
 *
 * 姿态和骸骨**完全一样**（照抄 `SK` 那套关节，正常站立）——
 * 这样三件才是一家人。区别只在"骨头上多了什么"。
 *
 * ⚠️ 难点是那个**"挂"**字：
 *
 *   · 画成"罩一层肉"→ 读成"一个胖的人"（血肉那一轮踩过，显胖）
 *   · 画成"肉在外面飘"→ 读成"骨头上贴了贴纸"
 *   · 要的是"**肉从骨头缝里长出来、被骨头撑起来**"
 *
 * 做法：**先画骨，再把肉贴上去，但只贴在几处**——
 * 贴在**骨头凸出来的地方**（肩、胯、肋侧），而且**肉块的边缘要包住骨头**。
 * 露在外面的骨头（小腿骨、前臂骨）一根都不加肉，那是"它还是具骨架"的证据。
 */
export function paintBoneCorpse(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  if (opts.dim) ctx.globalAlpha = 0.72;
  ctx.scale(opts.facing, 1);
  ctx.scale(1.12, 1.12);
  ctx.rotate(-0.07);

  const bone = BONE.body;
  const boneLit = BONE.light;

  /*
   * ══════════════════════════════════════════════════════════════
   *  尸骸 第二版（2026-12-13）
   *
   *  用户三条，第一条我之前看漏了：
   *   「这个站姿和骸骨也不一样啊，再去看看标准站姿是怎么摆的」
   *   「理论上这个尸骸是组装了一整块血肉的，所以除了一个手臂可以留一些
   *     骷髅特征其他部分应该都是'正常'的」
   *   「并且还可以多一些血肉的额外肢体来体现组装了血肉的特征」
   * ══════════════════════════════════════════════════════════════
   *
   * ── ① 站姿：**照抄标准人的腿** ────────────────────────────────
   *
   * 第一版我按骸骨的细骨腿画（腿宽 1.0、脚 ±2.0），那是**骨架**的宽度。
   * 尸骸身上有肉，腿就该是**正常人的腿围**：
   *
   *   `drawSwordsmanSoldier` 的腿（`angled-units-fantasy-era2a.ts` 186~190 行）：
   *     腿根 ±1.8 → 脚 ±3.0（`stride` 再乘 1.0 / 0.78，前后错开）
   *     外加一块脚掌（宽 2.0、从 -2.9 到 -0.9）
   *
   * 所以：**腿根宽 1.8、脚掌分开到 ±3.3、两脚前后错开、有靴子状的脚掌**。
   *
   * ── ② 整体：**除了右臂，其余都是"正常"的 ──────────────────────
   *
   * "组装了一整块血肉" —— 它不是一个"骨上贴了几块肉"的东西，
   * 而是**一具有肉的尸体，只有一条手臂还是干的骨**。
   *
   * 所以画法整个反过来了：
   *   · **身体 = 血肉**（正常人的躯干、头、四肢）
   *   · **只有右臂 = 裸骨**（这是唯一的"骷髅特征"）
   *
   * 这样它和骸骨的区别才成立：**一个几乎全是肉，一个全是骨**。
   * 上一版"半骨半肉"是错的，那是"拼了一半"，不是"组装了一整块血肉"。
   *
   * ── ③ 额外肢体：体现"组装" ────────────────────────────────────
   *
   * 血肉那一套已经验证过：**多手脚、不对称、有肘弯、有手掌**。
   * 尸骸额外长 **两条**（都在躯干上），比血肉少——它是"拼装物"，
   * 不是"长过头"。
   */

  /*
   * ═══ ⓪ 影子 / 黑云 ═══
   *
   * ⚠️ **尸骸也有「腾空」**（2026-12-13 用户：「这个尸骸也有'腾空'能力，
   * 在这里就需要准备腾空相关的美术了」）。
   *
   * 腾空时引擎把整个单位抬高 10 个单位（`lift = heightAt + airborne ? 10 : 0`），
   * 所以画布原点已经在半空了。云要**加回 10** 才留在地面上。
   *
   * 另外腾空时影子要**画小、画淡**——它离地了，
   * 还留一个原来那么大的影子会读成"它其实没飞起来"。
   */
  const AIR_H = 10;
  if (opts.airborne) {
    /* 腾空：地上一个**小而淡**的投影 + 脚下托一朵黑云 */
    ctx.beginPath();
    ctx.ellipse(0.5, AIR_H + 0.6, 4.4, 1.6, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(28,10,16,0.22)';
    ctx.fill();
    /* 云画在人物之前——人是"站在云里"，不是云浮在人后面 */
    paintVoidCloud(ctx);
  } else {
    ctx.beginPath();
    ctx.ellipse(0.5, 0.5, 5.8, 2.1, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(38,12,20,0.4)';
    ctx.fill();
  }

  /* ═══ ① 底光：暗红（比骸骨更沉，它血更多） ═══ */
  for (const [cx, cy, rx, ry, a] of [
    [0.2, SK.chest + 3.6, 7.0, 9.6, 0.26],
    [-1.6, SK.chest + 0.4, 5.0, 6.6, 0.2],
    [1.8, SK.hip - 2.2, 4.8, 5.8, 0.17],
  ] as const) {
    const g = ctx.createRadialGradient(cx, cy, 0.5, cx, cy, Math.max(rx, ry));
    g.addColorStop(0, `rgba(150,28,26,${a})`);
    g.addColorStop(0.55, `rgba(130,22,22,${(a * 0.55).toFixed(3)})`);
    g.addColorStop(1, 'rgba(110,16,18,0)');
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
  }

  /*
   * ═══ ② **腿：标准人的腿围 + 脚掌** ═══
   *
   * 照 `drawSwordsmanSoldier`：腿根 ±1.8 → 脚 ±3.0，前后错开。
   * 颜色用血肉（`BLOOD.body`），不是骨色。
   */
  /* 后腿（暗，往后撤一点） */
  poly(ctx, [
    [-2.2, SK.hip + 0.4], [-0.5, SK.hip + 0.2],
    [-2.3, SK.foot - 0.2], [-3.9, SK.foot - 0.4],
  ], 'rgba(96,28,40,0.98)', EDGE, 0.5);
  /* 后脚掌 */
  poly(ctx, [
    [-4.0, SK.foot - 0.9], [-2.2, SK.foot - 0.7],
    [-2.1, SK.foot + 0.3], [-4.2, SK.foot + 0.2],
  ], 'rgba(72,20,30,0.98)', EDGE, 0.44);

  /* 前腿（亮，往前迈） */
  poly(ctx, [
    [0.4, SK.hip + 0.2], [2.1, SK.hip + 0.4],
    [3.1, SK.foot - 0.1], [1.6, SK.foot - 0.4],
  ], 'rgba(136,44,56,0.98)', EDGE, 0.5);
  /* 前脚掌 */
  poly(ctx, [
    [1.4, SK.foot - 0.7], [3.3, SK.foot - 0.5],
    [3.4, SK.foot + 0.4], [1.2, SK.foot + 0.3],
  ], 'rgba(104,32,44,0.98)', EDGE, 0.44);

  /* 腿上的高光（左前受光，一条竖的碎光） */
  ctx.beginPath();
  ctx.ellipse(1.1, SK.hip - 1.6, 0.5, 1.9, 0.06, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(196,116,120,0.42)';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(-1.4, SK.hip - 1.2, 0.4, 1.6, -0.06, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(160,80,92,0.32)';
  ctx.fill();

  /* ═══ ③ 躯干：**一坨血肉**（不是骨架） ═══ */
  /*
   * 形状：宽肩窄腰的"人形"轮廓，但边**不规则**（肉是软的）。
   * 宽度照标准人：肩 ±2.7、腰 ±2.2。
   */
  ctx.beginPath();
  /* 躯干比尸骸再宽一点（它是 420 金的头，体量要压得住） */
  ctx.moveTo(-3.2, SK.chest + 0.6);
  ctx.bezierCurveTo(-3.8, SK.chest + 3.2, -3.2, SK.ribBot - 1.4, -2.6, SK.ribBot + 0.2);
  ctx.bezierCurveTo(-2.8, SK.hip - 1.8, -2.7, SK.hip - 0.4, -2.5, SK.hip + 0.6);
  ctx.lineTo(2.5, SK.hip + 0.6);
  ctx.bezierCurveTo(2.7, SK.hip - 0.4, 2.9, SK.hip - 1.8, 2.7, SK.ribBot + 0.2);
  ctx.bezierCurveTo(3.3, SK.ribBot - 1.4, 3.9, SK.chest + 3.2, 3.2, SK.chest + 0.6);
  ctx.quadraticCurveTo(0.0, SK.chest - 0.9, -3.2, SK.chest + 0.6);
  ctx.closePath();
  /* 渐变：左上亮、右下暗（肉的圆柱感） */
  {
    const g = ctx.createLinearGradient(-2.8, SK.chest, 2.8, SK.ribBot);
    g.addColorStop(0, 'rgba(150,52,64,0.98)');
    g.addColorStop(0.45, 'rgba(118,34,46,0.98)');
    g.addColorStop(1, 'rgba(78,20,32,0.98)');
    ctx.fillStyle = g;
  }
  ctx.fill();
  ctx.strokeStyle = 'rgba(58,16,24,0.5)';
  ctx.lineWidth = 0.4;
  ctx.stroke();

  /* 躯干上的碎高光（大高光=光滑，碎高光=粗糙） */
  for (const [cx, cy, rx, ry, a] of [
    [-1.9, SK.chest + 1.6, 0.85, 0.6, 0.55],
    [-1.2, SK.chest + 3.2, 0.7, 0.45, 0.45],
    [-2.0, SK.ribBot - 0.6, 0.6, 0.42, 0.35],
    [-1.4, SK.hip - 2.4, 0.55, 0.4, 0.3],
  ] as const) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, -0.2, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(214,140,140,${a})`;
    ctx.fill();
  }
  /* 两处肉瘤（鼓出来的，亮顶+暗底） */
  for (const [cx, cy, r] of [
    [-1.8, SK.chest + 2.4, 1.1],
    [1.4, SK.ribBot - 0.8, 0.9],
  ] as const) {
    blobSoft(ctx, cx, cy + r * 0.42, r * 1.02, r * 0.82, 'rgba(74,18,30,0.9)', 0.6);
    blobSoft(ctx, cx - r * 0.2, cy - r * 0.24, r * 0.74, r * 0.58, 'rgba(186,98,104,0.95)', 0.7);
  }
  /* 一道褶皱（暗线 + 亮沿） */
  ctx.beginPath();
  ctx.moveTo(-2.2, SK.ribBot + 0.4);
  ctx.quadraticCurveTo(-0.6, SK.ribBot - 0.6, 1.2, SK.ribBot + 0.8);
  ctx.strokeStyle = 'rgba(62,14,24,0.5)';
  ctx.lineWidth = 0.5;
  ctx.lineCap = 'round';
  ctx.stroke();

  /*
   * ═══ ④ **唯一露骨的地方：右臂** ═══
   *
   * 「除了一个手臂可以留一些骷髅特征其他部分应该都是'正常'的」
   *
   * 这一条是它和"血肉"的区别所在——**它有一条干骨手臂**，
   * 说明这具身体是拼凑的。位置在近侧（右），最容易被看见。
   */
  /* 上臂骨 */
  poly(ctx, [
    [2.7, SK.chest + 0.8], [3.6, SK.chest + 1.4],
    [4.0, SK.ribBot + 2.6], [3.1, SK.ribBot + 2.2],
  ], boneLit, EDGE, 0.45);
  /* 前臂骨（细一点） */
  poly(ctx, [
    [4.0, SK.ribBot + 2.6], [3.1, SK.ribBot + 2.2],
    [3.7, SK.hip + 0.8], [4.5, SK.hip + 1.2],
  ], bone, EDGE, 0.45);
  /* 骨节（肘/腕两处小圆，让它读成"骨头"不是"白肉"） */
  for (const [jx, jy, jr] of [
    [3.55, SK.ribBot + 2.4, 0.42],
    [4.1, SK.hip + 1.0, 0.36],
  ] as const) {
    ctx.beginPath();
    ctx.ellipse(jx, jy, jr, jr * 0.9, 0, 0, Math.PI * 2);
    ctx.fillStyle = boneLit;
    ctx.fill();
    ctx.strokeStyle = EDGE;
    ctx.lineWidth = 0.35;
    ctx.stroke();
  }

  /* ═══ ⑤ 左臂：**有肉**（正常人的手臂） ═══ */
  poly(ctx, [
    [-2.8, SK.chest + 1.0], [-3.8, SK.chest + 1.6],
    [-4.8, SK.ribBot + 2.2], [-3.5, SK.ribBot + 1.6],
  ], 'rgba(124,36,48,0.98)', EDGE, 0.46);
  poly(ctx, [
    [-4.8, SK.ribBot + 2.2], [-3.5, SK.ribBot + 1.6],
    [-4.2, SK.hip + 0.8], [-5.2, SK.hip + 1.2],
  ], 'rgba(104,30,42,0.98)', EDGE, 0.46);
  /* 左臂高光 */
  ctx.beginPath();
  ctx.ellipse(-4.0, SK.ribBot + 1.4, 0.35, 0.9, -0.24, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(196,116,120,0.4)';
  ctx.fill();

  /*
   * ═══ ⑥ **额外两条肢体**（体现"组装了血肉"） ═══
   *
   * 血肉那套的三条经验全用上：
   *   · **粗短**（宽 1.8~2.4，长 2.6~3.4，约 1.5:1）
   *   · **有肘弯**（两段，中间折）
   *   · **有扁掌 + 3 根短指**
   *
   * 位置：一条从左腰横着长出去（远的、暗的），
   * 一条从右腰往下垂（近的、亮的）。**都不对称。**
   */
  /* 左腰横着长出去的一条（远，暗） */
  drawFleshLimb(ctx, -2.2, SK.ribBot - 0.6, -4.4, SK.ribBot + 0.4, -5.8, SK.ribBot - 0.8, 2.0, 0.32);
  /* 右腰往下垂的一条 */
  drawFleshLimb(ctx, 1.6, SK.hip - 3.4, 3.2, SK.hip - 1.8, 3.6, SK.hip + 0.2, 2.3, 0.7);

  /*
   * ═══ ⑦ 头：**有肉的头**，左半张脸糊着血 ═══
   *
   * 头骨只在一处露出来：**右眼眶边缘**（那是"骷髅特征"的第二处，
   * 和右臂呼应——这两处说明它是拼的）。
   */
  const hy = SK.headY;
  /*
   * ⚠️ **头的肉要亮一些**（2026-12-13 第二版）。
   *
   * 第一版用了 `rgba(126,36,48)` 且只铺一层 `blobSoft`——
   * 那是个**径向渐变**，中心亮、四周暗，叠在一起整个头就成了一团黑。
   * 右眼窝那块"露出来的骨"被暗色吞掉，完全看不见。
   *
   * 现在：**先铺一层实心的深肉**（不用渐变，保证整块都是亮的），
   * 再用渐变补暗部。顺序反了就会"越叠越黑"。
   */
  /* ① 实心底：整块都是肉色（**不是渐变**，否则中心之外全是暗的） */
  ctx.beginPath();
  ctx.moveTo(-2.1, hy - 1.6);
  ctx.bezierCurveTo(-2.3, hy + 0.2, -1.8, hy + 1.8, -0.4, hy + 2.2);
  ctx.bezierCurveTo(1.0, hy + 2.5, 2.2, hy + 1.4, 2.3, hy - 0.2);
  ctx.bezierCurveTo(2.4, hy - 1.6, 1.2, hy - 2.2, 0.0, hy - 2.2);
  ctx.bezierCurveTo(-1.2, hy - 2.2, -2.0, hy - 2.0, -2.1, hy - 1.6);
  ctx.closePath();
  ctx.fillStyle = 'rgba(146,50,60,0.99)';
  ctx.fill();
  /* ② 右下暗部（让头有体积） */
  blobSoft(ctx, 1.2, hy + 1.0, 1.4, 1.3, 'rgba(82,22,34,0.8)', 0.62);
  /* ③ 左上受光（碎的一块，不是整片） */
  ctx.beginPath();
  ctx.ellipse(-1.3, hy - 0.9, 0.75, 0.55, -0.3, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(196,118,120,0.5)';
  ctx.fill();
  /* ④ 左脸糊着血（更红更湿的一块） */
  blobSoft(ctx, -1.15, hy + 0.1, 1.0, 1.3, 'rgba(176,66,72,0.9)', 0.66);
  /* **右眼眶：露出骨**（这是唯一能看见"头骨"的地方） */
  /*
   * **右眼眶：露出骨**——这一块是"骷髅特征"的第二处（第一处是右臂）。
   * 放大到 0.85 并且**不透明**，否则会被周围的暗肉吃掉。
   */
  ctx.beginPath();
  ctx.ellipse(1.0, hy + 0.05, 0.92, 0.78, 0.1, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(236,226,200,1)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(120,100,80,0.6)';
  ctx.lineWidth = 0.4;
  ctx.stroke();
  /* 眼窝本身 */
  ctx.beginPath();
  ctx.ellipse(0.95, hy + 0.12, 0.44, 0.4, 0.1, 0, Math.PI * 2);
  ctx.fillStyle = '#241a16';
  ctx.fill();
  /* 眼窝里一点暗红（它还在动） */
  ctx.beginPath();
  ctx.ellipse(0.95, hy + 0.12, 0.2, 0.18, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(184,52,46,0.95)';
  ctx.fill();
  /* 左眼的暗窝（被肉盖住，只有一个凹陷） */
  ctx.beginPath();
  ctx.ellipse(-0.9, hy + 0.2, 0.5, 0.42, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(64,16,26,0.75)';
  ctx.fill();

  /* ═══ ⑧ 血丝（从肉缝里伸出来） ═══ */
  for (const [x0, y0, cx, cy, x1, y1, w] of [
    [-2.6, SK.chest + 2.4, -4.6, SK.chest + 3.8, -5.8, SK.chest + 2.2, 0.5],
    [2.4, SK.ribBot - 1.6, 4.2, SK.ribBot - 2.8, 5.4, SK.ribBot - 1.2, 0.42],
    [0.4, SK.hip - 2.4, -1.6, SK.hip - 3.6, -2.8, SK.hip - 2.2, 0.38],
  ] as const) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, 'rgba(150,44,56,0.85)');
    g.addColorStop(1, 'rgba(150,44,56,0)');
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(cx, cy, x1, y1);
    ctx.strokeStyle = g;
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * 一条**有血肉的手脚**（尸骸的额外肢体用）。
 *
 * 三条经验（血肉那一轮验证过的，照抄）：
 *   · 粗短（宽 1.8~2.4、长 2.6~3.4，约 1.5:1）
 *   · **有肘弯**（两段，中间折一下）
 *   · **扁掌 + 3 根短指**（掌宽 = 手臂 × 1.55，指长 = 掌宽 × 0.30）
 *
 * 参数从肩 → 肘 → 腕。
 */
function drawFleshLimb(
  ctx: CanvasRenderingContext2D,
  x0: number, y0: number, ex: number, ey: number, x1: number, y1: number,
  w: number, lit: number,
): void {
  const baseCol = lit > 0.5 ? 'rgba(150,50,62,0.98)' : 'rgba(108,30,42,0.98)';
  const darkCol = lit > 0.5 ? 'rgba(96,26,38,0.6)' : 'rgba(70,18,30,0.6)';

  const seg = (ax: number, ay: number, bx: number, by: number, wa: number, wb: number): void => {
    const dx = bx - ax, dy = by - ay;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    poly(ctx, [
      [ax + nx * wa * 0.5, ay + ny * wa * 0.5],
      [bx + nx * wb * 0.5, by + ny * wb * 0.5],
      [bx - nx * wb * 0.5, by - ny * wb * 0.5],
      [ax - nx * wa * 0.5, ay - ny * wa * 0.5],
    ], baseCol, 'rgba(58,16,24,0.45)', 0.4);
    /* 暗面 */
    ctx.beginPath();
    ctx.moveTo(ax + nx * wa * 0.12, ay + ny * wa * 0.12);
    ctx.lineTo(bx + nx * wb * 0.12, by + ny * wb * 0.12);
    ctx.lineTo(bx + nx * wb * 0.48, by + ny * wb * 0.48);
    ctx.lineTo(ax + nx * wa * 0.48, ay + ny * wa * 0.48);
    ctx.closePath();
    ctx.fillStyle = darkCol;
    ctx.fill();
  };

  seg(x0, y0, ex, ey, w, w * 0.92);
  seg(ex, ey, x1, y1, w * 0.88, w * 0.78);

  /* 手掌 + 3 根短指 */
  const dx = x1 - ex, dy = y1 - ey;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len, uy = dy / len;
  const nx = -uy, ny = ux;
  const pw = w * 1.55;
  const ph = w * 0.95;
  poly(ctx, [
    [x1 + nx * pw * 0.5, y1 + ny * pw * 0.5],
    [x1 + ux * ph * 0.5 + nx * pw * 0.34, y1 + uy * ph * 0.5 + ny * pw * 0.34],
    [x1 + ux * ph * 0.5 - nx * pw * 0.34, y1 + uy * ph * 0.5 - ny * pw * 0.34],
    [x1 - nx * pw * 0.5, y1 - ny * pw * 0.5],
  ], baseCol, 'rgba(58,16,24,0.5)', 0.4);
  for (const off of [-0.22, 0, 0.22]) {
    const fx = x1 + ux * ph * 0.36 + nx * pw * off;
    const fy = y1 + uy * ph * 0.36 + ny * pw * off;
    const tx = fx + ux * pw * 0.30;
    const ty = fy + uy * pw * 0.30;
    poly(ctx, [
      [fx - nx * pw * 0.09, fy - ny * pw * 0.09],
      [fx + nx * pw * 0.09, fy + ny * pw * 0.09],
      [tx + nx * pw * 0.045, ty + ny * pw * 0.045],
      [tx - nx * pw * 0.045, ty - ny * pw * 0.045],
    ], baseCol);
  }
}

/** 一团软的东西（径向渐变，无硬边）。血系那套的复刻。 */
function blobSoft(
  ctx: CanvasRenderingContext2D,
  cx: number, cy: number, rx: number, ry: number,
  color: string, alpha: number,
): void {
  const g = ctx.createRadialGradient(cx, cy, 0.3, cx, cy, Math.max(rx, ry));
  const n = parseInt(color.slice(1, 7), 16);
  const r = (n >> 16) & 0xff, gg = (n >> 8) & 0xff, b = n & 0xff;
  g.addColorStop(0, `rgba(${r},${gg},${b},${alpha})`);
  g.addColorStop(0.55, `rgba(${r},${gg},${b},${(alpha * 0.55).toFixed(3)})`);
  g.addColorStop(1, `rgba(${r},${gg},${b},0)`);
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = g;
  ctx.fill();
}

/* ───────────────────────── 腾空的黑色云 ───────────────────────── */

/**
 * **黑云**：骨系「腾空」时**托在脚下**的云。
 *
 * ── 设定 ────────────────────────────────────────────────────────
 *
 * 作者 2026-12-13：「'腾空'要体现，如果飞起来了就仿照修士的御空画法，
 * 脚下加朵'云'，但是云的颜色是黑色的。」
 *
 * ── 照抄修士御空云的**结构**（`cultivation/cultivators.ts` 328~440 行）
 *
 * 五个要点，一个都不能少：
 *
 *   ① **六团错开的椭圆**——同心圆读成"模糊的球"，六团错开才是"云"
 *   ② **外圈最淡最散**——边缘要化开
 *   ③ **往上翻的薄雾**（两侧各一团竖椭圆）——这是"托着"的方向感
 *   ④ **最浓的核心**（修士是"白芯"，黑云换成"最黑的一块"）
 *   ⑤ **画在人物之前**——人是**站在云里**，不是云浮在人后面
 *
 * ── ⚠️ 云在**脚下**，不在地上（2026-12-13 用户纠正）──────────────
 *
 * 用户：「这个腾空的黑云位置不对，修真的御空的脚下云雾是就在脚下的，
 * 现在这个尸骸和不详的云是在地上，不是在脚下。」
 *
 * **我错在哪**：以为是"云留在地面上、人被托起来"，所以加了 `+airH` 把它
 * 推回地面绝对位置。于是云**沉到了地上**，和人之间隔着一大段空。
 *
 * **修士是怎么做的**：`cultivators.ts` 里整个人在画笔内部被抬 `LIFT = 5.4`，
 * 脚因此落在 `footY = -LIFT`；云画在**同一个局部坐标系**的 `footY` 上。
 * 也就是说——**云跟着脚走，脚在哪云就在哪**，云和脚是同一个坐标系里的两块。
 *
 * **引擎那边**已经把整个画布抬高 10 了（`angled-board.ts` 的
 * `lift = heightAt + (airborne ? 10 : 0)`）。所以在画笔的局部坐标里，
 * **脚就在 y≈0**——云画在 y≈0 就正好托住脚。
 * 再加 `airH` 反而把它推回地面。
 *
 * 结论：**这个函数不需要知道 `airH`**。
 *
 * ── 黑云特有的两个难点 ──────────────────────────────────────────
 *
 * ⚠️ **难点一：黑云会和地面投影混在一起。**
 *    白云在草地上天然读得出来；黑云和投影都是暗的，玩家会读成
 *    "这个单位脚下有一大块脏东西"。
 *    → 解法：云要**明显比投影更高、更宽、更散**，
 *      而且投影本身要**画小、画淡**（腾空时它本来就该离地）。
 *
 * ⚠️ **难点二：纯黑不成立。**
 *    用 `#000` 会让云在草地上变成一个"洞"。
 *    → 云要用**带紫的墨黑**（影系的 `#1c1626` 一带），
 *      并且**中心比边缘略亮**——那是"烟"不是"洞"。
 */
function paintVoidCloud(ctx: CanvasRenderingContext2D): void {
  /*
   * 云就在**脚底**（局部 y ≈ 0，引擎已经把整个人抬起来了）。
   * 和修士的 `footY = -LIFT` 是同一个意思——云和脚同一个坐标系。
   */
  const baseY = 0.6;

  /* ① 六团错开的椭圆（同一套坐标，换色） */
  /*
   * ⚠️ **云要够浓**（第一版 alpha 0.26~0.40 太淡，读成"地上的一块脏东西"）。
   *
   * 而且要注意**中心比两侧高**：云是"托"着人的，
   * 中心那个鼓包（`baseY - 0.8`）才是"顶起来"的地方。
   * 全是扁的椭圆会读成"地上一摊"，鼓起来才读成"云在脚下"。
   */
  const cloud: Array<[number, number, number, number, number]> = [
    // [cx, cy, rx, ry, alpha]
    [0.0, baseY + 1.2, 12.2, 4.0, 0.46],
    [-7.0, baseY + 0.4, 5.6, 2.8, 0.40],
    [6.9, baseY + 0.5, 5.4, 2.7, 0.40],
    /* 中心鼓包：比两侧高一截（这是"托"的关键） */
    [-0.8, baseY - 0.9, 6.4, 2.8, 0.52],
    [3.4, baseY + 2.0, 4.3, 1.9, 0.36],
    [-3.8, baseY + 2.2, 4.1, 1.8, 0.36],
  ];
  for (const [cx, cy, rx, ry, a] of cloud) {
    /*
     * 径向渐变（不是纯色）：**中心略亮、边缘到 0**。
     * 这是"烟"和"洞"的区别——纯色椭圆是一块脏斑。
     */
    const g = ctx.createRadialGradient(cx, cy, 0.5, cx, cy, Math.max(rx, ry));
    g.addColorStop(0, `rgba(64,46,88,${a})`);
    g.addColorStop(0.5, `rgba(44,30,62,${(a * 0.82).toFixed(3)})`);
    g.addColorStop(1, 'rgba(26,16,42,0)');
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
  }

  /*
   * ④ 最浓的核心（修士的"白芯"，这里换成**最黑的一块**）
   *
   * 位置在脚底正下方，比其它团更小更实——读成"云最厚的地方"。
   */
  for (const [cx, cy, rx, ry, a] of [
    [0.2, baseY + 0.4, 7.4, 2.6, 0.60],
    [-0.8, baseY - 1.1, 4.6, 1.8, 0.52],
  ] as const) {
    const g = ctx.createRadialGradient(cx, cy, 0.4, cx, cy, Math.max(rx, ry));
    g.addColorStop(0, `rgba(26,20,36,${a})`);
    g.addColorStop(0.6, `rgba(34,26,46,${(a * 0.6).toFixed(3)})`);
    g.addColorStop(1, 'rgba(28,22,38,0)');
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
  }

  /*
   * ③ 往上翻的薄雾（两侧各一团竖椭圆）——**"托着"的方向感全靠这个**
   *
   * 修士那边写的是"云往上翻的几缕薄雾，让'托着'有方向"。
   * 换成黑色之后这一笔更重要：否则云就只是"脚下一片黑"，没有"在托"。
   */
  for (const [cx, cy, rx, ry, rot] of [
    [-5.2, baseY - 1.2, 2.2, 3.4, -0.28],
    [5.3, baseY - 1.0, 2.0, 3.2, 0.26],
  ] as const) {
    const g = ctx.createRadialGradient(cx, cy, 0.4, cx, cy, Math.max(rx, ry));
    g.addColorStop(0, 'rgba(60,44,84,0.34)');
    g.addColorStop(1, 'rgba(32,20,48,0)');
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, rot, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
  }

  /*
   * ⑤ 云里的一点**暗红**（这个包唯一允许的能量色）
   *
   * 纯黑的云在草地上一团死气，加一点暗红才像"被不详的力气托着"。
   * 很淡，只在核心附近，不能铺开（那会变成血云）。
   */
  {
    const g = ctx.createRadialGradient(0.2, baseY + 0.6, 0.4, 0.2, baseY + 0.6, 5.2);
    g.addColorStop(0, 'rgba(140,32,36,0.20)');
    g.addColorStop(0.6, 'rgba(110,24,30,0.08)');
    g.addColorStop(1, 'rgba(90,20,26,0)');
    ctx.beginPath();
    ctx.ellipse(0.2, baseY + 0.6, 5.2, 1.9, 0, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
  }
}

/* ───────────────────────────── 不详 ───────────────────────────── */

/**
 * 不详：**残次品**。会飞、会跳、杀了东西还要现场拼出一支小队。
 *
 * ── 设定依据（`dark-turmoil-packs.ts` §七）──────────────────────────
 *
 * 「不详：残次品。会飞、会跳、杀了东西还要现场拼出一支小队。」
 *
 * ⚠️ 日志「不详散了——它本来就不该拼在一起」在 `onDeath` 里，
 * **是死亡时的文案，不是外形描述**（作者 2026-12-13 指出）。
 * 所以"活着长什么样"只能靠"残次品"这三个字。
 *
 * ── 作者 2026-12-13 定：「不详是尸骸组装了暗影之后变的，所以需要增加暗影的特征」
 *
 * 这一句把结构定死了：**不详 = 尸骸 + 暗影**。
 *
 * 三件的材料递进就完整了：
 *
 *   骸骨 = 骨
 *   尸骸 = 骨 + 血肉        （血肉的肢体、肉瘤、血丝）
 *   不详 = 骨 + 血肉 + **暗影**（再加影系的墨黑、散边、暗影团）
 *
 * ── 怎么加"暗影"才不糊（借影系的三条核心语言）────────────────────
 *
 * 影系（`shadows.ts`）已经验证过三条，直接搬：
 *
 *   ① **墨黑偏紫**（`#1c1626` 一带，不是纯黑）
 *   ② **边缘散开**——不用实线，用几团渐淡的叠层（影系最核心的一条）
 *   ③ **暗影团**——不规则、没有固定形状，浮在身体周围
 *
 * 不详的加法是**"影从肉里渗出来"**：
 *   · 躯干的一侧被影盖住（不是全盖，露一半肉）
 *   · 肩/背有几团浮出来的暗影（**离开轮廓**，这是"它在散"）
 *   · 四肢的末端渐渐失去形状（影化）——这是"残次品"最直接的表达
 *
 * ⚠️ **"残次品"不等于"破碎"**：它还是站着的、有完整躯干。
 * 残的是**末端**（手、脚、脸的一部分在化掉），让玩家觉得"这东西快散架了"。
 */
export function paintBoneUnnamed(ctx: CanvasRenderingContext2D, opts: AngledUnitPaintOpts): void {
  ctx.save();
  ctx.translate(opts.x, opts.y);
  ctx.scale(opts.scale, opts.scale);
  if (opts.dim) ctx.globalAlpha = 0.72;
  ctx.scale(opts.facing, 1);
  /* 比尸骸再大一点（它是骨系的头，420 金） */
  ctx.scale(1.2, 1.2);
  ctx.rotate(-0.05);

  const bone = BONE.body;
  const boneLit = BONE.light;

  const AIR_H = 10;
  const air = opts.airborne;

  /*
   * ══════════════════════════════════════════════════════════════
   *  **动态效果**（2026-12-13 用户：「按照惯例，系列顶点需要有动态效果」）
   * ══════════════════════════════════════════════════════════════
   *
   * 影主是"扫光"，血核是"搏动"——不详要有**自己的第三种语言**，
   * 不能复用前两种（否则三支的头看起来是同一个东西的变体）。
   *
   * 它是**骨 + 肉 + 影**拼起来的，所以动效应该表现**"影在渗"**：
   *
   *   ① **暗影团缓慢漂移**：四团浮在身体外的暗影各自飘，
   *      周期互质（11.3 / 13.7 / 17.9 / 21.1）。这是主角，
   *      因为它最直接地表达"这东西在往外散"。
   *   ② **罩在身上的影在"渗"**：透明度缓慢起伏（0.75~1.0），
   *      周期 8.3 秒——像有东西在皮肤底下流动。
   *   ③ **极轻微的呼吸**：整体 ±2%，周期 6.1 秒。
   *      幅度必须小——它不是在搏动（那是血核），只是"没死透"。
   *
   * ⚠️ **不要给它加"扫光"或"心跳"。**
   * 扫光 = 影主（周围有东西在转），心跳 = 血核（自己有一颗心）。
   * 不详的动因是"**它正在散架**"，所以动的是**外围的影**，不是本体。
   */
  const t = opts.time ?? 0;
  const TAU = Math.PI * 2;
  /** 四团暗影各自的漂移（dx, dy, 缩放），周期互质 */
  const drifts: Array<[number, number, number]> = [11.3, 13.7, 17.9, 21.1].map((period, i) => {
    const ph = i * 1.9;
    const w = Math.sin((t / period) * TAU + ph);
    const w2 = Math.cos((t / (period * 0.77)) * TAU + ph);
    return [w * 1.9, w2 * 1.5, 1 + w * 0.24] as [number, number, number];
  });
  /** 罩在身上的影"渗"的强度（0.75~1.0） */
  const seep = 0.875 + Math.sin((t / 8.3) * TAU + 0.7) * 0.125;
  /** 极轻微的呼吸（±2%，周期 6.1） */
  const breath = 1 + Math.sin((t / 6.1) * TAU + 2.4) * 0.02;

  ctx.save();
  /* 呼吸：绕脚底，所以底部不动 */
  ctx.scale(breath, breath);

  /* ═══ ⓪ 影子 / 黑云 ═══ */
  if (air) {
    ctx.beginPath();
    ctx.ellipse(0.5, AIR_H + 0.6, 4.8, 1.7, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(24,8,18,0.22)';
    ctx.fill();
    paintVoidCloud(ctx);
  } else {
    ctx.beginPath();
    ctx.ellipse(0.5, 0.6, 6.0, 2.2, 0, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(30,10,22,0.42)';
    ctx.fill();
  }

  /*
   * ═══ ① 底光：**墨黑紫**（影系的色），不是暗红
   *
   * 不详的主导是影，不是血。底光用影系的紫黑，
   * 只在最里面保留一点暗红——这样它和尸骸（暗红底光）一眼分开。
   */
  for (const [cx, cy, rx, ry, a] of [
    [0.2, SK.chest + 3.6, 7.4, 10.0, 0.30],
    [-1.8, SK.chest + 0.4, 5.2, 6.8, 0.22],
    [2.0, SK.hip - 2.2, 5.0, 6.0, 0.18],
  ] as const) {
    const g = ctx.createRadialGradient(cx, cy, 0.5, cx, cy, Math.max(rx, ry));
    g.addColorStop(0, `rgba(56,32,86,${a})`);
    g.addColorStop(0.5, `rgba(42,24,68,${(a * 0.65).toFixed(3)})`);
    g.addColorStop(1, 'rgba(28,14,46,0)');
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
  }
  /*
   * ══════════════════════════════════════════════════════════════
   *  ⚠️ **照骸骨那样，加一圈会呼吸的黑红光**（2026-12-13 用户：
   *     「这个不详的动效有些不像前2种那样明显，远处看难以发现。
   *       可以多一些'骸骨'的黑红光。」）
   * ══════════════════════════════════════════════════════════════
   *
   * ── 为什么之前的动效远处看不见 ──────────────────────────────────
   *
   * 之前三样动效都是**局部的**：四团暗影漂移（1~2 个单位）、
   * 身上的影"渗"（只是透明度）、呼吸（±2%）。
   * 一格在远处只有 20 像素，**1 个单位的位移不到 1 像素**——
   * 无论怎么调，远处都是"一张静止的图"。
   *
   * 影主的扫光和血核的搏动为什么远处看得见？因为它们是**大面积**的：
   * 影主的光扇扫过整格，血核的光晕涨缩 ±35%。
   * **动效要在远处可见，动的必须是"大块面积"或"高对比的亮度"。**
   *
   * ── 所以：照骸骨的三团黑红光，让它**呼吸** ─────────────────────
   *
   * 骸骨那一圈暗红光（三团错开渐变）在远处非常显眼——这是这个包
   * 已经验证过的"远看可见"的画法。不详直接用同一套，但：
   *
   *   · 比骸骨**更浓**（它是顶点，420 金）
   *   · 加上**呼吸**：整体 alpha 和半径一起涨缩（周期 4.3 秒）
   *   · **再叠一层更暗的紫**：它是骨+肉+影，光的颜色不能纯红
   *
   * 这样远处看到的是"一团黑红的光在一涨一缩"——不需要看清细节。
   */
  {
    /*
     * 呼吸：**半径和亮度一起动**。
     * 只动亮度远处看不出来（一格只有几十像素），
     * 只动半径会像"缩放贴图"；两者一起才是"光在呼吸"。
     */
    /* 周期 3.1 秒：比暗影漂移快得多，远处靠"明灭频率"被察觉 */
    const glowBeat = 0.5 + 0.5 * Math.sin((t / 3.1) * TAU - 0.6);
    /*
     * ⚠️ 呼吸靠**对比**，不靠浓度（2026-12-13 第二版）。
     * 第一版把光调浓了，暗紫被染成红的，三件区分就没了。
     * 现在浓度降下来，但**亮度在 0.6~1.5 之间大幅起伏**——
     * 远处看到的是"一圈光在明明灭灭"，而不是"一直红着"。
     */
    const glowR = 0.76 + glowBeat * 0.48;
    const glowA = 0.42 + glowBeat * 1.30;

    for (const [cx, cy, rx, ry, a, col] of [
      /* 三团错开（照骸骨），半径比骸骨大一圈 */
      [0.2, SK.chest + 3.6, 7.8, 10.6, 0.2295, [200, 52, 34]],
      [-1.6, SK.chest + 0.4, 5.8, 7.6, 0.1755, [182, 46, 30]],
      [2.0, SK.hip - 2.4, 5.4, 6.4, 0.1485, [160, 40, 26]],
      /* 外圈再压一层暗紫（骨+肉+影，不是纯红）——**这一层要保住** */
      [0.0, SK.chest + 1.2, 9.4, 12.4, 0.20, [72, 40, 108]],
    ] as const) {
      const R = Math.max(rx, ry) * glowR;
      const [r, gg, b] = col;
      const g = ctx.createRadialGradient(cx, cy, 0.5, cx, cy, R);
      g.addColorStop(0, `rgba(${r},${gg},${b},${(a * glowA).toFixed(3)})`);
      g.addColorStop(0.55, `rgba(${r},${gg},${b},${(a * glowA * 0.55).toFixed(3)})`);
      g.addColorStop(1, `rgba(${r},${gg},${b},0)`);
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx * glowR, ry * glowR, 0, 0, Math.PI * 2);
      ctx.fillStyle = g;
      ctx.fill();
    }

    /*
     * **轮廓外的一道亮边**：这是远处能不能看见的关键一笔。
     *
     * 渐变本身是"贴在人身上"的，远处会和身体融成一个色块。
     * 沿轮廓外面**再补薄薄一层更亮的**，远处就有一圈"发亮的边"——
     * 骸骨之所以远看显眼，靠的就是这一圈。
     */
    ctx.save();
    ctx.globalAlpha *= 0.4 + glowBeat * 0.7;
    for (const [cx, cy, rx, ry, a] of [
      [-1.0, SK.chest + 1.0, 5.6, 8.2, 0.20],
      [1.0, SK.hip - 3.0, 4.6, 5.6, 0.16],
    ] as const) {
      const g = ctx.createRadialGradient(cx, cy, rx * 0.55, cx, cy, rx * 1.5);
      g.addColorStop(0, 'rgba(200,52,38,0)');
      g.addColorStop(0.62, `rgba(224,72,44,${a.toFixed(3)})`);
      g.addColorStop(1, 'rgba(200,52,38,0)');
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx * 1.5, ry * 1.5, 0, 0, Math.PI * 2);
      ctx.fillStyle = g;
      ctx.fill();
    }
    ctx.restore();
  }

  /* 最里面一点暗红（唯一还属于"血"的东西） */
  {
    const g = ctx.createRadialGradient(0.0, SK.ribBot - 1.0, 0.4, 0.0, SK.ribBot - 1.0, 4.4);
    g.addColorStop(0, 'rgba(150,32,34,0.22)');
    g.addColorStop(1, 'rgba(110,20,26,0)');
    ctx.beginPath();
    ctx.ellipse(0.0, SK.ribBot - 1.0, 4.4, 3.6, 0, 0, Math.PI * 2);
    ctx.fillStyle = g;
    ctx.fill();
  }

  /* ═══ ② 腿：血肉的腿围（同尸骸），但**左腿末端在化掉** ═══ */
  /* 后腿 */
  poly(ctx, [
    [-2.4, SK.hip + 0.4], [-0.4, SK.hip + 0.2],
    [-2.2, SK.foot - 0.2], [-4.1, SK.foot - 0.4],
  ], 'rgba(88,26,38,0.98)', EDGE, 0.5);
  poly(ctx, [
    [-4.0, SK.foot - 0.9], [-2.2, SK.foot - 0.7],
    [-2.1, SK.foot + 0.3], [-4.2, SK.foot + 0.2],
  ], 'rgba(66,18,28,0.98)', EDGE, 0.44);

  /*
   * 前腿：**完整画完**（⚠️ 2026-12-13 用户纠正：不详"只是吸收了暗影，不是替换了"）
   *
   * 第一版我让前腿只画到小腿一半，剩下用影"续"下去——
   * 那是**影替换了肢体**，读成"腿烂掉了 / 断了"。
   *
   * 正确的：**腿是完整的**（含脚掌），暗影**缠在腿外面**。
   * 这样才读成"它吸收了暗影"，而不是"它被暗影吃掉了一半"。
   */
  poly(ctx, [
    [0.3, SK.hip + 0.2], [2.4, SK.hip + 0.4],
    [3.0, SK.foot - 0.1], [1.4, SK.foot - 0.4],
  ], 'rgba(128,40,52,0.98)', EDGE, 0.5);
  poly(ctx, [
    [1.2, SK.foot - 0.7], [3.2, SK.foot - 0.5],
    [3.3, SK.foot + 0.4], [1.0, SK.foot + 0.3],
  ], 'rgba(96,28,40,0.98)', EDGE, 0.44);
  /* 影缠在小腿上（**比腿宽一点点，包在外面**，不是盖住） */
  for (const [cx, cy, rx, ry, a] of [
    [2.2, SK.foot - 3.4, 1.15, 1.5, 0.34],
    [2.4, SK.foot - 1.8, 1.0, 1.4, 0.26],
  ] as const) {
    blobSoft(ctx, cx, cy, rx, ry, 'rgba(34,18,58,0.95)', a);
  }

  /* ═══ ③ 躯干：血肉 + **右半边被影渗住** ═══ */
  ctx.beginPath();
  /* 躯干比尸骸再宽一点（它是 420 金的头，体量要压得住） */
  ctx.moveTo(-3.2, SK.chest + 0.6);
  ctx.bezierCurveTo(-3.8, SK.chest + 3.2, -3.2, SK.ribBot - 1.4, -2.6, SK.ribBot + 0.2);
  ctx.bezierCurveTo(-2.8, SK.hip - 1.8, -2.7, SK.hip - 0.4, -2.5, SK.hip + 0.6);
  ctx.lineTo(2.5, SK.hip + 0.6);
  ctx.bezierCurveTo(2.7, SK.hip - 0.4, 2.9, SK.hip - 1.8, 2.7, SK.ribBot + 0.2);
  ctx.bezierCurveTo(3.3, SK.ribBot - 1.4, 3.9, SK.chest + 3.2, 3.2, SK.chest + 0.6);
  ctx.quadraticCurveTo(0.0, SK.chest - 0.9, -3.2, SK.chest + 0.6);
  ctx.closePath();
  {
    const g = ctx.createLinearGradient(-2.8, SK.chest, 2.8, SK.ribBot);
    g.addColorStop(0, 'rgba(142,48,60,0.98)');
    g.addColorStop(0.5, 'rgba(112,32,44,0.98)');
    g.addColorStop(1, 'rgba(72,18,30,0.98)');
    ctx.fillStyle = g;
  }
  ctx.fill();
  ctx.strokeStyle = 'rgba(56,14,22,0.5)';
  ctx.lineWidth = 0.4;
  ctx.stroke();

  /*
   * **右半边被影渗住**：几团墨黑压在躯干右侧，边缘化开。
   * 这一层是"暗影"最明显的地方——但**只盖右半边**，左半边还露着肉。
   */
  for (const [cx, cy, rx, ry, a] of [
    [1.9, SK.chest + 2.4, 2.0, 3.2, 0.72],
    [2.3, SK.ribBot - 0.4, 1.8, 2.6, 0.66],
    [1.5, SK.hip - 1.8, 1.9, 2.2, 0.55],
  ] as const) {
    blobSoft(ctx, cx, cy, rx, ry, 'rgba(30,16,52,0.98)', a);
  }

  /* 左半边的碎高光（还活着的肉） */
  for (const [cx, cy, rx, ry, a] of [
    [-1.9, SK.chest + 1.6, 0.8, 0.58, 0.5],
    [-1.3, SK.chest + 3.2, 0.65, 0.44, 0.4],
    [-1.8, SK.ribBot - 0.8, 0.55, 0.4, 0.32],
  ] as const) {
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, -0.2, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(206,132,134,${a})`;
    ctx.fill();
  }

  /* ═══ ④ 左臂：血肉（和尸骸同），**末端化掉** ═══ */
  poly(ctx, [
    [-2.8, SK.chest + 1.0], [-3.8, SK.chest + 1.6],
    [-4.8, SK.ribBot + 2.2], [-3.5, SK.ribBot + 1.6],
  ], 'rgba(120,36,48,0.98)', EDGE, 0.46);
  poly(ctx, [
    [-4.8, SK.ribBot + 2.2], [-3.5, SK.ribBot + 1.6],
    [-4.6, SK.ribBot + 4.2], [-5.6, SK.ribBot + 3.6],
  ], 'rgba(112,34,46,0.98)', EDGE, 0.46);
  /*
   * **手掌要画出来**（2026-12-13 用户：不详不是"替换了"肢体）
   * 第一版这里没有手掌，只有两团影——读成"手没了、只剩黑雾"。
   * 现在补一块扁掌 + 三根短指（和血肉/尸骸同一套），影只是缠在外面。
   */
  poly(ctx, [
    [-6.4, SK.ribBot + 2.6], [-4.6, SK.ribBot + 3.1],
    [-4.4, SK.ribBot + 4.4], [-6.2, SK.ribBot + 4.0],
  ], 'rgba(104,30,42,0.98)', EDGE, 0.42);
  for (const off of [-0.5, 0, 0.5]) {
    poly(ctx, [
      [-6.6 + off, SK.ribBot + 3.5], [-6.2 + off, SK.ribBot + 3.4],
      [-6.4 + off, SK.ribBot + 4.6], [-6.9 + off, SK.ribBot + 4.6],
    ], 'rgba(96,26,38,0.98)');
  }
  /* 影**缠在手掌外**（比手大一圈，包着，不是盖住） */
  for (const [cx, cy, rx, ry, a] of [
    [-5.2, SK.ribBot + 3.9, 1.5, 1.6, 0.26],
    [-5.6, SK.ribBot + 5.4, 1.1, 1.4, 0.16],
  ] as const) {
    blobSoft(ctx, cx, cy, rx, ry, 'rgba(34,18,58,0.95)', a);
  }

  /* ═══ ⑤ 右臂：**露出骨 + 影缠在上面** ═══ */
  poly(ctx, [
    [2.7, SK.chest + 0.8], [3.6, SK.chest + 1.4],
    [4.0, SK.ribBot + 2.6], [3.1, SK.ribBot + 2.2],
  ], boneLit, EDGE, 0.45);
  poly(ctx, [
    [4.0, SK.ribBot + 2.6], [3.1, SK.ribBot + 2.2],
    [3.7, SK.hip + 1.2], [4.5, SK.hip + 1.6],
  ], bone, EDGE, 0.45);
  /* 骨上缠着两道影（影系的血丝写法，换暗紫） */
  for (const [x0, y0, cx, cy, x1, y1, w] of [
    [2.9, SK.chest + 1.2, 4.4, SK.ribBot + 1.4, 4.8, SK.ribBot + 2.6, 0.62],
    [3.6, SK.ribBot + 3.0, 5.0, SK.ribBot + 4.2, 4.6, SK.ribBot + 5.2, 0.52],
  ] as const) {
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, 'rgba(40,28,60,0.9)');
    g.addColorStop(1, 'rgba(40,28,60,0)');
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(cx, cy, x1, y1);
    ctx.strokeStyle = g;
    ctx.lineWidth = w;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  /*
   * ═══ ⑥ **浮在轮廓外的暗影团**（影系最核心的一条） ═══
   *
   * 影系里"边缘散开"是靠**几团渐淡的叠层离开实体**做的。
   * 这里放四团，**离开身体轮廓**，高低不齐、大小不一。
   *
   * ⚠️ 这正是"不详在散"的证据，也是"残次品"的视觉表达——
   *    东西已经开始离开它了。
   */
  for (const [i, [cx, cy, rx, ry, a]] of ([
    [-5.6, SK.chest + 2.0, 2.3, 2.9, 0.62],
    [5.8, SK.chest + 0.4, 2.1, 2.7, 0.56],
    [-4.6, SK.hip - 2.6, 1.9, 2.3, 0.46],
    [4.6, SK.hip - 1.0, 1.7, 2.1, 0.4],
  ] as const).entries()) {
    /* **每团各自漂移 + 各自涨缩**（周期互质，永不同步） */
    const [dx, dy, sc] = drifts[i]!;
    blobSoft(ctx, cx + dx, cy + dy, rx * sc, ry * sc, 'rgba(38,20,68,0.99)', a * seep);
  }

  /* ═══ ⑦ 头：**血肉的脸，左半边在化掉** ═══ */
  const hy = SK.headY;
  /* 实心底（先铺实的，再补暗部——"越叠越黑"那个坑） */
  ctx.beginPath();
  ctx.moveTo(-2.1, hy - 1.6);
  ctx.bezierCurveTo(-2.3, hy + 0.2, -1.8, hy + 1.8, -0.4, hy + 2.2);
  ctx.bezierCurveTo(1.0, hy + 2.5, 2.2, hy + 1.4, 2.3, hy - 0.2);
  ctx.bezierCurveTo(2.4, hy - 1.6, 1.2, hy - 2.2, 0.0, hy - 2.2);
  ctx.bezierCurveTo(-1.2, hy - 2.2, -2.0, hy - 2.0, -2.1, hy - 1.6);
  ctx.closePath();
  ctx.fillStyle = 'rgba(134,46,58,0.99)';
  ctx.fill();
  /* 右下暗部 */
  blobSoft(ctx, 1.2, hy + 1.0, 1.3, 1.2, 'rgba(78,20,32,0.75)', 0.6);
  /*
   * **左脸罩着一层影**（不是"被吃掉"）。
   * 第一版 alpha 0.82 整个盖住，脸都没了——那是"替换"。
   * 现在降到 0.42，**底下还看得见脸的轮廓**，只是暗了一层。
   */
  blobSoft(ctx, -1.6, hy + 0.2, 1.5, 1.9, 'rgba(30,16,52,0.95)', 0.42);
  /* 右眼：**露骨的眼眶**（骷髅特征保留） */
  ctx.beginPath();
  ctx.ellipse(1.0, hy + 0.05, 0.86, 0.72, 0.1, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(232,222,196,1)';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(1.0, hy + 0.08, 0.48, 0.42, 0.1, 0, Math.PI * 2);
  ctx.fillStyle = '#20162a';
  ctx.fill();
  /* 眼窝里一点**暗红**（影系唯一的那点红，和影主一致） */
  ctx.beginPath();
  ctx.ellipse(1.0, hy + 0.08, 0.22, 0.2, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(184,52,46,0.95)';
  ctx.fill();

  ctx.restore();  /* 呼吸 */
  ctx.restore();
}
