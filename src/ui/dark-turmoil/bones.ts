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

  /* ═══ ⓪ 影子（有肉，比骸骨重） ═══ */
  ctx.beginPath();
  ctx.ellipse(0.5, 0.5, 5.8, 2.1, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(38,12,20,0.4)';
  ctx.fill();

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
  ctx.moveTo(-2.9, SK.chest + 0.6);
  ctx.bezierCurveTo(-3.4, SK.chest + 3.0, -2.9, SK.ribBot - 1.2, -2.4, SK.ribBot + 0.2);
  ctx.bezierCurveTo(-2.6, SK.hip - 1.6, -2.5, SK.hip - 0.4, -2.3, SK.hip + 0.6);
  ctx.lineTo(2.3, SK.hip + 0.6);
  ctx.bezierCurveTo(2.5, SK.hip - 0.4, 2.7, SK.hip - 1.6, 2.5, SK.ribBot + 0.2);
  ctx.bezierCurveTo(3.0, SK.ribBot - 1.2, 3.5, SK.chest + 3.0, 2.9, SK.chest + 0.6);
  ctx.quadraticCurveTo(0.0, SK.chest - 0.8, -2.9, SK.chest + 0.6);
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
